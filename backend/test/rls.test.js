'use strict';
// Row-level security, exercised directly in SQL as each request role. Every
// case mirrors a Firestore rule (or is stricter); see db/migrations/004_rls.sql.
const test = require('node:test');
const assert = require('node:assert/strict');
const { freshDatabase, adminQuery, claims, Db } = require('./helpers');

const econ = coins => ({ k: 'cu-economy-v1', v: JSON.stringify({ version: 1, coins, owned: ['deck-gold'] }) });
const J = x => JSON.stringify(x);

let database, db;
test.before(async () => { database = await freshDatabase(); db = new Db(database.apiUrl); });
test.after(async () => { await db.end(); await database.drop(); });

const asPlayer = (uid, fn, extra) => db.player(claims(uid, extra), fn);
const rows = (uid, sql, params, extra) => asPlayer(uid, c => c.query(sql, params).then(r => r.rows), extra);

test('runs on PostgreSQL 18', () => { assert.ok(database.version >= 180000, 'server_version_num ' + database.version); });

test('players: owner-only read and write, verified email required', async () => {
  await asPlayer('alice', c => c.query('insert into cu.player_saves(uid, items) values (cu.uid(), $1::jsonb)', [J([econ(500)])]));
  await asPlayer('bob', c => c.query('insert into cu.player_saves(uid, items) values (cu.uid(), $1::jsonb)', [J([econ(20)])]));
  assert.equal((await rows('alice', 'select uid from cu.player_saves')).length, 1);
  assert.deepEqual((await rows('alice', 'select uid from cu.player_saves')).map(r => r.uid), ['alice']);
  // list: never shows other players
  assert.deepEqual((await rows('bob', 'select uid from cu.player_saves')).map(r => r.uid), ['bob']);
  // unverified email: nothing visible, nothing writable
  assert.equal((await rows('alice', 'select uid from cu.player_saves', [], { email_verified: false })).length, 0);
  await assert.rejects(asPlayer('carol', c => c.query("insert into cu.player_saves(uid, items) values ('carol', '[]')"), { email_verified: false }), /row-level security/);
  // anonymous: no access
  await assert.rejects(db.anon(c => c.query('select * from cu.player_saves')), /permission denied/);
  // cannot create or change someone else's save
  await assert.rejects(asPlayer('mallory', c => c.query("insert into cu.player_saves(uid, items) values ('alice', '[]')")), /row-level security/);
  const upd = await asPlayer('mallory', c => c.query("update cu.player_saves set items = '[]' where uid = 'alice'"));
  assert.equal(upd.rowCount, 0);
  // cannot delete (Firestore allowed owner delete; Postgres does not)
  await assert.rejects(asPlayer('alice', c => c.query('delete from cu.player_saves where uid = cu.uid()')), /permission denied/);
});

test('players: server-managed columns, compare-and-swap revision, allowlist, wallet guard', async () => {
  for (const col of ['revision = 99', "last_gift = 'x'", "saved_at = now() - interval '1 day'", 'version = 1']) {
    await assert.rejects(asPlayer('alice', c => c.query(`update cu.player_saves set ${col} where uid = cu.uid()`)), /permission denied/, col);
  }
  await assert.rejects(asPlayer('alice', c => c.query('update cu.player_saves set coin_balance = 1')), /permission denied|generated|only be updated to DEFAULT/);
  await assert.rejects(rows('alice', 'select coin_balance from cu.player_saves'), /permission denied/);
  const before = (await rows('alice', 'select revision from cu.player_saves'))[0].revision;
  const ok = await rows('alice', 'update cu.player_saves set items = $1::jsonb where uid = cu.uid() and revision = $2 returning revision', [J([econ(450), { k: 'cu-profile', v: '{}' }]), before]);
  assert.equal(Number(ok[0].revision), Number(before) + 1);
  const stale = await rows('alice', 'update cu.player_saves set items = $1::jsonb where uid = cu.uid() and revision = $2 returning revision', [J([econ(1)]), before]);
  assert.equal(stale.length, 0, 'a stale revision must not overwrite');
  await assert.rejects(asPlayer('alice', c => c.query('update cu.player_saves set items = $1::jsonb where uid = cu.uid()', [J([econ(1), { k: 'evil-key', v: 'x' }])])), /cu\/invalid-save/);
  await assert.rejects(asPlayer('alice', c => c.query("update cu.player_saves set items = '[]' where uid = cu.uid()")), /cu\/would-reset/);
  await assert.rejects(asPlayer('alice', c => c.query('update cu.player_saves set items = $1::jsonb where uid = cu.uid()', [J([econ(1), econ(2)])])), /check constraint|invalid-save/);
  const big = Array.from({ length: 251 }, (_, i) => ({ k: `card-universe-score-v1:g${i}::2`, v: '1' }));
  await assert.rejects(asPlayer('alice', c => c.query('update cu.player_saves set items = $1::jsonb where uid = cu.uid()', [J(big)])), /check constraint|invalid-save/);
  const mirror = await adminQuery(database.adminUrl, "select coin_balance from cu.player_saves where uid = 'alice'");
  assert.equal(Number(mirror.rows[0].coin_balance), 450);
});

test('publicConfig: anyone reads, only the verified admin writes enumerated values', async () => {
  const set = (uid, extra, daily = 'challenge') => asPlayer(uid, c => c.query(
    `insert into cu.public_config(id, daily, weekly, reward_percent, announcement) values ('game', $1, 'balanced', 125, 'Hello')
     on conflict (id) do update set daily = excluded.daily`, [daily]), extra);
  await assert.rejects(set('alice'), /row-level security/);
  await assert.rejects(set('boss', { email: 'brineplaychannel@gmail.com', email_verified: false }), /row-level security/);
  await set('boss', { email: 'BrinePlayChannel@gmail.com' });
  await assert.rejects(set('boss', { email: 'brineplaychannel@gmail.com' }, 'extreme'), /check constraint/);
  const anon = await db.anon(c => c.query('select daily, reward_percent, announcement from cu.public_config').then(r => r.rows));
  assert.deepEqual(anon, [{ daily: 'challenge', reward_percent: 125, announcement: 'Hello' }]);
  await assert.rejects(db.anon(c => c.query("update cu.public_config set daily = 'relaxed'")), /permission denied/);
  await assert.rejects(asPlayer('boss', c => c.query("update cu.public_config set updated_at = now() - interval '1 year'"), { email: 'brineplaychannel@gmail.com' }), /permission denied/);
  await assert.rejects(asPlayer('boss', c => c.query('delete from cu.public_config'), { email: 'brineplaychannel@gmail.com' }), /permission denied/);
});

test('partyGiftLinks: create own only, get by id within 2 hours, never list', async () => {
  const id = '11111111-1111-4111-8111-111111111111';
  await assert.rejects(asPlayer('alice', c => c.query("insert into cu.party_gift_links(id, uid, room, seat, name) values ($1, 'bob', '12345678', 's', 'B')", [id])), /row-level security/);
  await assert.rejects(asPlayer('alice', c => c.query("insert into cu.party_gift_links(id, uid, room, seat, name) values ($1, cu.uid(), 'abc', 's', 'B')", [id])), /check constraint/);
  await asPlayer('bob', c => c.query("insert into cu.party_gift_links(id, uid, room, seat, name) values ($1, cu.uid(), '12345678', 'seat-b', 'Bobby')", [id]));
  await assert.rejects(rows('alice', 'select * from cu.party_gift_links'), /permission denied/);
  const got = await rows('alice', 'select * from cu.gift_link_get($1)', [id]);
  assert.equal(got[0].room, '12345678');
  assert.match(got[0].to_ref, /^g_[0-9a-f]{32}$/);
  assert.notEqual(got[0].to_ref, 'bob', 'the recipient UID is not revealed');
  await assert.rejects(rows('bob', 'select * from cu.gift_link_get($1)', [id]), /cu\/mismatch/);
  await assert.rejects(rows('alice', 'select * from cu.gift_link_get($1)', [id], { email_verified: false }), /cu\/unauthenticated/);
  await adminQuery(database.adminUrl, "update cu.party_gift_links set created_at = now() - interval '3 hours' where id = $1", [id]);
  await assert.rejects(rows('alice', 'select * from cu.gift_link_get($1)', [id]), /cu\/expired/);
});

test('coinGifts and audit: no direct writes, read only your own gifts', async () => {
  await assert.rejects(asPlayer('alice', c => c.query(
    "insert into cu.coin_gifts(id, from_uid, to_uid, amount, mode, link, room, seat) values ('alice_11111111-1111-4111-8111-111111111111', 'alice', 'bob', 5, 'admin', gen_random_uuid(), '1', '1')")), /permission denied/);
  await adminQuery(database.adminUrl, `insert into cu.coin_gifts(id, from_uid, to_uid, amount, mode, link, room, seat)
    values ('carol_22222222-2222-4222-8222-222222222222', 'carol', 'dave', 5, 'transfer', gen_random_uuid(), '12345678', 's')`);
  assert.equal((await rows('alice', 'select id from cu.coin_gifts')).length, 0);
  assert.equal((await rows('carol', 'select id from cu.coin_gifts')).length, 1);
  assert.equal((await rows('dave', 'select id from cu.coin_gifts')).length, 1);
  await assert.rejects(asPlayer('dave', c => c.query('update cu.coin_gifts set claimed_at = now()')), /permission denied/);
  await assert.rejects(rows('alice', 'select * from cu.economy_audit'), /permission denied/);
  await adminQuery(database.adminUrl, "insert into cu.economy_audit(subject_uid, kind, amount) values ('x', 'test', 1)");
  await assert.rejects(adminQuery(database.adminUrl, 'set role cu_owner; update cu.economy_audit set amount = 2'), /append-only/);
  await assert.rejects(asPlayer('alice', c => c.query("select cu.gift_send('a','b',1,'transfer',gen_random_uuid(),'1','1','x',1)"), { email_verified: false }), /cu\/unauthenticated/);
});

test('Arena: owner reads own player/views/history/score; everything else is server-only', async () => {
  await db.arena(async c => {
    for (const u of ['alice', 'bob']) {
      await c.query('insert into cu.online_players(uid, data) values ($1, $2)', [u, J({ alias: 'P ' + u })]);
      await c.query("insert into cu.online_player_views(uid, match_id, data) values ($1, 'm1', $2)", [u, J({ hand: u })]);
      await c.query("insert into cu.online_history(uid, match_id, data) values ($1, 'm1', $2)", [u, J({ at: 1 })]);
      await c.query("insert into cu.online_season_scores(season, uid, data) values ('2026-12', $1, $2)", [u, J({ points: 1000 })]);
      await c.query("insert into cu.online_season_ranked(season, uid, data) values ('2026-12', $1, $2)", [u, J({ points: 1000 })]);
    }
    await c.query("insert into cu.online_matches(id, data) values ('m1', $1)", [J({ state: 'secret deck' })]);
  });
  for (const t of ['online_players', 'online_player_views', 'online_history', 'online_season_scores']) {
    const r = await rows('alice', `select uid from cu.${t}`);
    assert.deepEqual(r.map(x => x.uid), ['alice'], t);
    await assert.rejects(asPlayer('alice', c => c.query(`update cu.${t} set data = '{}'`)), /permission denied/, t);
    assert.equal((await rows('alice', `select uid from cu.${t}`, [], { email_verified: false })).length, 0, t);
  }
  for (const t of ['online_matches', 'online_queues', 'online_tournaments', 'online_codes', 'online_season_ranked', 'online_rank_limits']) {
    await assert.rejects(rows('alice', `select * from cu.${t}`), /permission denied/, t);
  }
  await assert.rejects(asPlayer('alice', c => c.query("insert into cu.online_players(uid, data) values ('alice', '{}')")), /permission denied/);
  // The Arena engine cannot touch saves, gifts or accounts.
  for (const t of ['cu.player_saves', 'cu.coin_gifts', 'cu_auth.users', 'cu.economy_audit']) {
    await assert.rejects(db.arena(c => c.query(`select * from ${t}`)), /permission denied/, t);
  }
});

test('accounts: no request role but the sign-in service can see cu_auth', async () => {
  await adminQuery(database.adminUrl, "insert into cu_auth.users(id, email) values ('alice', 'alice@example.test')");
  for (const run of [c => db.anon(c), c => asPlayer('alice', c), c => db.arena(c)]) {
    await assert.rejects(run(c => c.query('select * from cu_auth.users')), /permission denied/);
  }
  assert.equal((await db.authService(c => c.query('select id from cu_auth.users'))).rows.length, 1);
  await assert.rejects(db.authService(c => c.query('select * from cu.player_saves')), /permission denied/);
  // cu_api itself has no table privileges without SET ROLE.
  const { Client } = require('pg');
  const raw = new Client({ connectionString: database.apiUrl });
  await raw.connect();
  try { await assert.rejects(raw.query('select * from cu.player_saves'), /permission denied/); }
  finally { await raw.end(); }
});

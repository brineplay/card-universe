'use strict';
// 7.3 monthly championships on PostgreSQL: migration 017 on a copy of the
// 7.2 schema with data in it, row-level security of the championship tables,
// the championship logic suite against the real store, the whole month over
// HTTP (enter, qualifier, close, check-in, final, spectator, rewards once,
// cabinet, history), request limits, the referee endpoints and realtime notices.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Module = require('node:module');
const { Client } = require('pg');
const { freshDatabase, adminQuery, startApi, verifiedUser, claims, Db } = require('./helpers');
const { migrate } = require('../db/migrate');
const { createArenaStore } = require('../src/arena-store');
const { createChampionshipStore } = require('../src/championship-store');
const { signAccessToken } = require('../src/tokens');

const CHAMP_TABLES = ['champ_events', 'champ_entries', 'champ_players', 'champ_limits', 'champ_log', 'champ_disputes'];
const ADMIN = process.env.TEST_ADMIN_URL || 'postgres://postgres@/postgres?host=/tmp/pg18&port=5433';
const withDb = (url, name) => url.replace(/\/postgres(\?|$)/, '/' + name + '$1');

let database, api, db, ann, ben, cy, dot, ref;
// The API runs on a clock the test moves (a February with its qualification ahead).
let clock = Date.UTC(2027, 1, 3, 12);
const MONTH = '2027-02', GAME = 'classic', ID = MONTH + '_' + GAME;

test.before(async () => {
  database = await freshDatabase();
  api = await startApi(database, { env: { ARENA_TEST_MODE: '1' }, now: () => clock });
  db = new Db(database.apiUrl, { max: 20 });
  ann = await verifiedUser(api, 'champ-ann@example.test');
  ben = await verifiedUser(api, 'champ-ben@example.test');
  cy = await verifiedUser(api, 'champ-cy@example.test');
  dot = await verifiedUser(api, 'champ-dot@example.test');
  ref = await verifiedUser(api, 'champ-ref@example.test');
  await adminQuery(database.adminUrl, 'insert into cu.admins(email) values ($1)', ['champ-ref@example.test']);
});
test.after(async () => { await db.end(); await api.close(); await database.drop(); });

// Access tokens signed on the test clock (the sign-in service uses the real one).
const tok = u => signAccessToken({ sub: u.user.uid, email: u.user.email, email_verified: true },
  { secret: api.cfg.auth.jwtSecret, issuer: api.cfg.auth.issuer, audience: api.cfg.auth.audience, ttlSeconds: 900, now: clock }).token;
const step = (ms = 2000) => { clock += ms; };
const arena = (u, op, data = {}) => { step(); return api.call('POST', '/v1/arena', { op, data }, tok(u)); };
const champ = (u, op, data = {}) => { step(); return api.call('POST', '/v1/champ', { op, data: { game: GAME, ...data } }, tok(u)); };
const get = (u, p) => api.call('GET', p, undefined, tok(u));
const ok = (r, what) => { assert.equal(r.status, 200, what + ': ' + JSON.stringify(r.body)); return r.body; };

test('migration 017 applies on a copy of the 7.2 schema with data and keeps every row', async () => {
  const name = 'cu_test_' + crypto.randomBytes(5).toString('hex');
  const admin = new Client({ connectionString: ADMIN });
  await admin.connect();
  await admin.query(`create database ${name}`);
  await admin.end();
  const url = withDb(ADMIN, name);
  try {
    // Build the schema as production has it today: 001–016 only.
    const dir = path.join(__dirname, '../db/migrations');
    const files = fs.readdirSync(dir).filter(f => /^\d{3}_.+\.sql$/.test(f)).sort();
    assert.ok(files.includes('019_championships.sql'));
    const c = new Client({ connectionString: url });
    await c.connect();
    await c.query('create schema if not exists cu_meta');
    await c.query('create table if not exists cu_meta.schema_migrations (name text primary key, sha256 text not null, applied_at timestamptz not null default now())');
    for (const f of files.filter(f => f < '017')) {
      const sql = fs.readFileSync(path.join(dir, f), 'utf8');
      await c.query(sql);
      await c.query('insert into cu_meta.schema_migrations(name, sha256) values ($1, $2)', [f, crypto.createHash('sha256').update(sql).digest('hex')]);
    }
    // Player data that must survive.
    await c.query("set role cu_owner");
    await c.query("insert into cu.player_saves(uid, items, revision) values ('keepme', '[{\"k\":\"cu-economy-v1\",\"v\":\"{\\\"coins\\\":77}\"}]', 3)");
    await c.query("insert into cu.online_players(uid, data) values ('keepme', '{\"alias\":\"Keeper\",\"lifetime\":{\"played\":9}}')");
    await c.query("insert into cu.online_season_scores(season, uid, data) values ('2027-02', 'keepme', '{\"points\":1180}')");
    await c.query('reset role');
    const before = (await c.query("select (select count(*) from cu.player_saves) s, (select count(*) from cu.online_players) p, (select count(*) from cu.online_season_scores) q")).rows[0];
    await c.end();
    const log = [];
    await migrate(url, { log: m => log.push(m) });
    assert.deepEqual(log.filter(m => m.startsWith('applied')), files.filter(f => f >= '017').map(f => 'applied ' + f));
    const after = (await adminQuery(url, "select (select count(*) from cu.player_saves) s, (select count(*) from cu.online_players) p, (select count(*) from cu.online_season_scores) q")).rows[0];
    assert.deepEqual(after, before, 'no player data touched');
    const save = (await adminQuery(url, "select revision, items from cu.player_saves where uid = 'keepme'")).rows[0];
    assert.equal(Number(save.revision), 3);
    assert.match(JSON.stringify(save.items), /coins/);
    const tables = (await adminQuery(url, "select tablename from pg_tables where schemaname = 'cu' and tablename like 'champ_%' order by 1")).rows.map(r => r.tablename);
    assert.deepEqual(tables, [...CHAMP_TABLES].sort());
    const rls = (await adminQuery(url, "select relname, relrowsecurity, relforcerowsecurity from pg_class where relnamespace = 'cu'::regnamespace and relname like 'champ_%' and relkind = 'r'")).rows;
    assert.ok(rls.length === 6 && rls.every(r => r.relrowsecurity && r.relforcerowsecurity), 'row-level security forced on every table');
    // Running again is a no-op.
    const again = [];
    await migrate(url, { log: m => again.push(m) });
    assert.deepEqual(again, []);
  } finally {
    const a = new Client({ connectionString: ADMIN });
    await a.connect();
    await a.query(`drop database if exists ${name} with (force)`);
    await a.end();
  }
});

test('row-level security: players read only their own entries and cabinet; the audit log is append-only', async () => {
  await adminQuery(database.adminUrl, `insert into cu.champ_entries(champ_id, uid, data) values
    ('2027-01_classic', 'alice', '{"division":"gold","points":9}'), ('2027-01_classic', 'bob', '{"division":"gold","points":3}')`);
  await adminQuery(database.adminUrl, `insert into cu.champ_players(uid, data) values ('alice', '{"entered":1}'), ('bob', '{"entered":2}')`);
  const mine = await db.player(claims('alice'), c => c.query('select uid, points from cu.champ_entries'));
  assert.deepEqual(mine.rows, [{ uid: 'alice', points: 9 }]);
  assert.deepEqual((await db.player(claims('alice'), c => c.query('select uid from cu.champ_players'))).rows, [{ uid: 'alice' }]);
  // Unverified accounts see nothing.
  assert.equal((await db.player(claims('alice', { email_verified: false }), c => c.query('select * from cu.champ_entries'))).rows.length, 0);
  for (const t of ['champ_events', 'champ_limits', 'champ_log', 'champ_disputes']) {
    await assert.rejects(db.player(claims('alice'), c => c.query(`select * from cu.${t}`)), /permission denied/, t);
  }
  for (const t of CHAMP_TABLES) await assert.rejects(db.anon(c => c.query(`select * from cu.${t}`)), /permission denied/, t);
  await assert.rejects(db.player(claims('alice'), c => c.query("update cu.champ_entries set data = '{\"points\":99}' where uid = 'alice'")), /permission denied/);
  await assert.rejects(db.player(claims('alice'), c => c.query("insert into cu.champ_players(uid, data) values ('alice2', '{}')")), /permission denied/);
  // The Arena service can add audit rows but never change or remove them.
  const id = crypto.randomUUID();
  await db.arena(c => c.query("insert into cu.champ_log(id, data) values ($1, '{\"champ\":\"2027-01_classic\",\"kind\":\"enter\"}')", [id]));
  await assert.rejects(db.arena(c => c.query("update cu.champ_log set data = '{}' where id = $1", [id])), /./);
  await assert.rejects(db.arena(c => c.query('delete from cu.champ_log where id = $1', [id])), /./);
  // Generated columns follow the document.
  const g = (await adminQuery(database.adminUrl, "select division, points, counted, dq from cu.champ_entries where uid = 'alice'")).rows[0];
  assert.deepEqual(g, { division: 'gold', points: 9, counted: 0, dq: false });
  await adminQuery(database.adminUrl, "delete from cu.champ_entries; delete from cu.champ_players; truncate cu.champ_log");
});

test('championship logic suite passes on PostgreSQL (real store)', async t => {
  const tables = (await adminQuery(database.adminUrl, "select tablename from pg_tables where schemaname = 'cu' and (tablename like 'online_%' or tablename like 'champ_%')")).rows.map(r => 'cu.' + r.tablename);
  const reset = () => adminQuery(database.adminUrl, 'truncate ' + tables.join(', '));
  const file = path.join(__dirname, '../arena/championship.test.cjs');
  let src = fs.readFileSync(file, 'utf8');
  const marker = 'const st = new Store();';
  assert.ok(src.includes(marker), 'championship.test.cjs layout changed');
  src = src.replace(marker, 'const st = globalThis.__cuChampStore();');
  globalThis.__cuChampStore = () => {
    const base = createChampionshipStore(db, createArenaStore(db));
    let ready = reset();
    const after = f => (...a) => { const r = ready.then(() => f(...a)); ready = r.catch(() => {}); return r; };
    const st = { rewards: [] };
    for (const k of Object.keys(base)) st[k] = after(base[k]);
    // Rewards really go through cu.reward_grant; the suite looks at what was granted.
    st.transaction = after(fn => base.transaction(tx => fn({ ...tx, reward: (...a) => { tx.reward(...a); if (!st.rewards.some(x => x[4] === a[4])) st.rewards.push(a); } })));
    // The suite seeds documents directly; here they are written in order before the next read.
    st.docs = { set: (p, v) => { after(() => base.transaction(async tx => { tx.set(p, v); }))(); } };
    st.logRows = after(() => adminQuery(database.adminUrl, 'select data from cu.champ_log order by at').then(r => r.rows.map(x => x.data)));
    const arenaStore = createArenaStore(db);
    st.queues = after(() => arenaStore.queues());
    st.liveMatches = after(n => arenaStore.liveMatches(n));
    st.top = after((p, n) => arenaStore.top(p, n));
    return st;
  };
  const cases = [];
  const m = new Module(file, module);
  m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file));
  const shim = id => (id === 'node:test' ? (name, fn) => cases.push([name, fn]) : m.require(id));
  new Function('require', 'module', 'exports', '__filename', '__dirname', src)(shim, m, m.exports, file, path.dirname(file));
  assert.equal(cases.length, 11);
  for (const [name, fn] of cases) await t.test(name, fn);
  // Every reward of the suite was a real gift row, once per reference.
  const dup = (await adminQuery(database.adminUrl, "select id, count(*) n from cu.coin_gifts where mode = 'reward' group by id having count(*) > 1")).rows;
  assert.deepEqual(dup, []);
});

test('over HTTP: enter, qualify, close, check in, final, delayed spectator, champion paid once, cabinet and history', async () => {
  const tables = (await adminQuery(database.adminUrl, "select tablename from pg_tables where schemaname = 'cu' and (tablename like 'online_%' or tablename like 'champ_%')")).rows.map(r => 'cu.' + r.tablename);
  await adminQuery(database.adminUrl, 'truncate ' + tables.join(', ') + "; delete from cu.coin_gifts where mode = 'reward'");
  assert.equal((await api.call('GET', '/v1/champ/home?game=classic')).status, 401, 'guests are refused');
  assert.equal((await get(ann, '/v1/champ/home?game=nope')).status, 400);
  // Arena first, then the championship.
  assert.equal((await champ(ann, 'enter')).status, 400);
  for (const u of [ann, ben, cy]) ok(await arena(u, 'init'), 'init');
  const home0 = ok(await get(ann, '/v1/champ/home?game=classic'), 'home').data;
  assert.equal(home0.exists, false); assert.equal(home0.champ.phase, 'qualifying'); assert.equal(home0.testing, true);
  for (const u of [ann, ben, cy]) assert.equal(ok(await champ(u, 'enter'), 'enter').division, 'bronze');
  assert.equal(ok(await champ(ann, 'enter'), 'again').already, true);
  // A qualifier: Ann waits, Ben is paired with her, Ben forfeits.
  assert.ok(ok(await arena(ann, 'queue', { mode: 'champ', game: GAME }), 'queue').waiting);
  const paired = ok(await arena(ben, 'queue', { mode: 'champ', game: GAME }), 'queue');
  assert.ok(paired.matched, JSON.stringify(paired));
  const q = paired.id;
  ok(await arena(ben, 'forfeit', { id: q }), 'forfeit');
  const qv = ok(await get(ann, '/v1/arena/views/' + q), 'view').data;
  assert.equal(qv.result.champ.points[qv.seat], 3); assert.equal(qv.result.champ.points[1 - qv.seat], 0);
  const home1 = ok(await get(ann, '/v1/champ/home?game=classic'), 'home').data;
  assert.equal(home1.me.points, 3); assert.equal(home1.me.rank, 1); assert.equal(home1.me.onTrack, true);
  assert.equal(home1.champ.divisions.bronze.entrants, 3);
  assert.equal(JSON.stringify(home1).includes(ann.user.uid), false, 'no account ids');
  const table = ok(await get(cy, `/v1/champ/standings/${ID}/bronze`), 'standings').data;
  assert.equal(table.rows.length, 3, JSON.stringify(table)); assert.equal(table.rows[0].points, 3); assert.equal(table.rows[0].qualified, true);
  assert.equal(table.rows[0].tag.length, 12);
  assert.ok(table.rows.some(r => r.me) || table.mine, 'Cy sees her own row');
  assert.equal(JSON.stringify(table).match(/uid/), null);
  // Qualification closes (testing step); Ann and Ben made the bracket, Cy did not play.
  ok(await champ(ann, 'test', { step: 'close' }), 'close');
  const closed = ok(await get(ann, '/v1/champ/view/' + ID), 'view').data;
  assert.equal(closed.status, 'closed'); assert.equal(closed.phase, 'checkin'); assert.equal(closed.divisions.bronze.qualified, 2);
  assert.equal((await champ(cy, 'checkin')).status, 400, 'not qualified');
  assert.equal((await champ(dot, 'checkin')).status, 400, 'no Arena profile');
  ok(await champ(ann, 'checkin'), 'checkin'); ok(await champ(ben, 'checkin'), 'checkin');
  ok(await champ(ben, 'test', { step: 'finals' }), 'finals');
  const live = ok(await get(cy, '/v1/champ/view/' + ID), 'view').data.divisions.bronze;
  assert.equal(live.status, 'playing'); assert.equal(live.rounds.length, 1);
  const fin = live.rounds[0][0].match;
  assert.match(fin, /^[0-9a-f-]{36}$/, 'spectators get the match to watch');
  const annHome = ok(await get(ann, '/v1/champ/home?game=classic'), 'home').data;
  assert.equal(annHome.active, fin); assert.equal(annHome.champ.divisions.bronze.rounds[0][0].match, null, 'players are not offered their own match');
  assert.equal(annHome.champ.divisions.bronze.rounds[0][0].mine, true);
  // Finalists cannot start other Arena games meanwhile.
  assert.equal((await arena(ann, 'queue', { mode: 'ranked', game: GAME })).status, 400);
  // Play a move, then look as the spectator: the view is the public one and lags behind.
  const views = await Promise.all([ann, ben].map(async u => ok(await get(u, '/v1/arena/views/' + fin), 'view').data));
  const seats = views.map(v => JSON.parse(v.view));
  assert.ok(seats.every(s => Array.isArray(s.hand) && s.hand.length > 0));
  const mover = seats.findIndex((s, i) => s.actor === views[i].seat && s.legal?.length);
  assert.ok(mover >= 0, 'someone is to move');
  const w0 = ok(await get(cy, '/v1/arena/watch/' + fin), 'watch').data;
  assert.equal(w0.delay, 20); assert.equal(w0.champ, true); assert.equal(w0.mine, false);
  const v0 = JSON.parse(w0.view);
  for (const k of ['hand', 'legal', 'partner']) assert.equal(v0[k], undefined, 'no ' + k + ' for spectators');
  for (const s of seats) for (const card of s.hand) assert.equal(JSON.stringify(v0).includes(JSON.stringify(card) + ']'), false);
  ok(await arena([ann, ben][mover], 'move', { id: fin, rev: seats[mover].rev ?? JSON.parse((await get([ann, ben][mover], '/v1/arena/views/' + fin)).body.data.view).rev, action: seats[mover].legal[0] }), 'move');
  const w1 = ok(await get(cy, '/v1/arena/watch/' + fin), 'watch').data;
  assert.equal(w1.updated, w0.updated, 'the move is not shown yet');
  step(25000);
  const w2 = ok(await get(cy, '/v1/arena/watch/' + fin), 'watch').data;
  assert.ok(w2.updated > w0.updated, 'shown after the delay');
  // Players never watch their own match; spectators cannot chat at a live final.
  assert.equal((await get(ann, '/v1/arena/watch/' + fin)).status, 403);
  assert.equal((await api.call('POST', '/v1/arena/chat/' + fin, { text: 'go ann' }, tok(cy))).status, 403);
  const listed = ok(await get(cy, '/v1/arena/live'), 'live').data;
  const row = (listed.live || listed.rows || listed.playing || []).find?.(r => r.id === fin) || JSON.stringify(listed).includes(fin);
  assert.ok(row, 'the final is listed for spectators');
  // A report from a player of the match reaches the referee; a second one is refused.
  ok(await champ(ben, 'report', { match: fin, reason: 'disconnect', note: 'my wifi dropped' }), 'report');
  assert.equal((await champ(ben, 'report', { match: fin, reason: 'disconnect' })).status, 429);
  assert.equal((await champ(cy, 'report', { match: fin, reason: 'abuse' })).status, 403, 'only players of the match');
  // Ben resigns: Ann is the bronze champion.
  ok(await arena(ben, 'forfeit', { id: fin }), 'forfeit');
  const done = ok(await get(cy, '/v1/champ/view/' + ID), 'view').data;
  assert.equal(done.status, 'finished');
  assert.equal(done.divisions.bronze.champion.tag, done.divisions.bronze.rounds[0][0][done.divisions.bronze.rounds[0][0].winner].tag);
  assert.deepEqual(done.divisions.bronze.podium.map(p => p.place), [1, 2]);
  assert.equal((await champ(ann, 'test', { step: 'finals' })).status, 400, 'a finished championship cannot restart');
  // Rewards: one gift each, with the titles; claimed once into the save.
  const gifts = (await adminQuery(database.adminUrl, "select to_uid, amount, items, from_name from cu.coin_gifts where mode = 'reward' order by amount desc")).rows;
  assert.equal(gifts.length, 2);
  assert.deepEqual([gifts[0].to_uid, gifts[0].amount, gifts[0].from_name], [ann.user.uid, 600, 'Bronze championship']);
  assert.deepEqual([...gifts[0].items].sort(), ['title:champ-bronze', 'title:champ-contender', 'title:champ-finalist', 'title:champ-semifinalist']);
  assert.deepEqual([gifts[1].to_uid, gifts[1].amount], [ben.user.uid, 300]);
  await api.call('PUT', '/v1/save', { items: [{ k: 'cu-economy-v1', v: JSON.stringify({ version: 1, coins: 10, owned: [] }) }], expectedRevision: null }, tok(ann));
  const pending = ok(await api.call('GET', '/v1/gifts/pending', undefined, tok(ann)), 'pending').ids;
  assert.equal(pending.length, 1);
  const rev = (await api.call('GET', '/v1/save', undefined, tok(ann))).body.revision;
  const claimed = ok(await api.call('POST', '/v1/gifts/' + encodeURIComponent(pending[0]) + '/claim', { expectedRevision: rev }, tok(ann)), 'claim');
  assert.equal(claimed.received, 600);
  const again = await api.call('POST', '/v1/gifts/' + encodeURIComponent(pending[0]) + '/claim', { expectedRevision: rev + 1 }, tok(ann));
  assert.notEqual(again.body?.received, 600, 'claimed once');
  const save = JSON.parse((await api.call('GET', '/v1/save', undefined, tok(ann))).body.items.find(x => x.k === 'cu-economy-v1').v);
  assert.equal(save.coins, 610);
  assert.ok(save.owned.includes('title:champ-bronze'));
  // Settling again (ticker, reads) never pays twice.
  await require('../arena/championship.cjs').tick(api.app.champStore, clock + 60000, { testing: true });
  ok(await get(ann, '/v1/champ/view/' + ID), 'view');
  assert.equal((await adminQuery(database.adminUrl, "select count(*)::int n from cu.coin_gifts where mode = 'reward'")).rows[0].n, 2);
  // Cabinet: own (through row-level security) and on the public Arena profile.
  const me = ok(await get(ann, '/v1/champ/me'), 'me').data;
  assert.deepEqual(me.trophies.map(t => [t.division, t.place, t.month]), [['bronze', 1, MONTH]]);
  assert.equal(me.entries[0].place, 1); assert.equal(me.titles, 1); assert.equal(me.finals, 1);
  const benMe = ok(await get(ben, '/v1/champ/me'), 'me').data;
  assert.deepEqual(benMe.trophies.map(t => t.place), [2]);
  const prof = ok(await get(cy, '/v1/arena/profile/' + done.divisions.bronze.champion.tag), 'profile').data;
  assert.equal(prof.champ.trophies[0].place, 1);
  assert.equal(JSON.stringify(prof.champ).includes(ann.user.uid), false);
  // History lists the month with its podium.
  const hist = ok(await get(cy, '/v1/champ/history?game=classic'), 'history').data;
  assert.equal(hist.rows[0].id, ID);
  assert.deepEqual(hist.rows[0].divisions.bronze.podium.map(p => [p.tag, p.place]), [[done.divisions.bronze.champion.tag, 1], [done.divisions.bronze.podium[1].tag, 2]]);
});

test('request limits: championship requests per minute and quick repeats', async () => {
  for (const u of [dot]) ok(await arena(u, 'init'), 'init');
  // At most 30 requests a minute per player, whatever they ask.
  const codes = [];
  for (let i = 0; i < 31; i++) codes.push((await champ(dot, 'checkin')).status);
  // (Dot already asked once in the previous test this minute.)
  const first = codes.indexOf(429);
  assert.ok(first >= 28 && codes.slice(0, first).every(c => c === 400) && codes.slice(first).every(c => c === 429), codes.join());
  // Oversized or unknown requests.
  assert.equal((await api.call('POST', '/v1/champ', { op: 'enter', data: { game: GAME, pad: 'x'.repeat(3000) } }, tok(cy))).status, 400);
  assert.equal((await api.call('POST', '/v1/champ', { op: 'boost', data: { game: GAME } }, tok(cy))).status, 400);
});

test('referee endpoints: administrators only; pause, resume, disputes and the audit log', async () => {
  assert.equal((await get(ann, '/v1/champ/admin?month=' + MONTH)).status, 403);
  assert.equal((await api.call('POST', '/v1/champ/admin', { op: 'pause', data: { id: ID } }, tok(ann))).status, 403);
  const view = ok(await get(ref, '/v1/champ/admin?month=' + MONTH), 'admin').data;
  assert.equal(view.champs[0].id, ID);
  assert.equal(view.disputes.length, 1);
  assert.equal(view.disputes[0].by, undefined, 'reports carry no account ids');
  assert.equal(JSON.stringify(view.disputes).includes(ben.user.uid), false);
  assert.equal(view.disputes[0].reason, 'disconnect'); assert.equal(view.disputes[0].note, 'my wifi dropped');
  assert.ok(view.log.some(l => l.kind === 'checkin') && view.log.some(l => l.kind === 'report'));
  // The finished championship cannot be paused; the report is resolved.
  assert.equal((await api.call('POST', '/v1/champ/admin', { op: 'pause', data: { id: ID } }, tok(ref))).status, 400);
  ok(await api.call('POST', '/v1/champ/admin', { op: 'dispute', data: { id: view.disputes[0].id, action: 'dismiss', reason: 'connection issue, no action' } }, tok(ref)), 'dispute');
  const v2 = ok(await get(ref, '/v1/champ/admin?month=' + MONTH), 'admin').data;
  assert.equal(v2.disputes.length, 0); assert.equal(v2.closed.length, 1); assert.equal(v2.closed[0].action, 'dismiss');
  // A new month's championship can be paused and resumed by the referee.
  clock = Date.UTC(2027, 2, 2, 12);
  for (const u of [ann, ben]) ok(await champ(u, 'enter'), 'enter march');
  const march = '2027-03_' + GAME;
  ok(await api.call('POST', '/v1/champ/admin', { op: 'pause', data: { id: march, reason: 'server maintenance' } }, tok(ref)), 'pause');
  assert.equal(ok(await get(ann, '/v1/champ/view/' + march), 'view').data.paused, true);
  const blocked = await arena(ann, 'queue', { mode: 'champ', game: GAME });
  assert.ok(blocked.status !== 200 || !blocked.body.matched, 'no qualifiers while paused');
  ok(await api.call('POST', '/v1/champ/admin', { op: 'resume', data: { id: march } }, tok(ref)), 'resume');
  assert.equal(ok(await get(ann, '/v1/champ/view/' + march), 'view').data.paused, false);
  const v3 = ok(await get(ref, '/v1/champ/admin?month=2027-03'), 'admin').data;
  assert.ok(['pause', 'resume'].every(k => v3.log.some(l => l.kind === k && l.by === 'champ-ref@example.test')));
});

test('realtime: championship changes notify the month topic and the player, sweeps alone do not', async () => {
  const c = new Client({ connectionString: database.adminUrl });
  await c.connect();
  const got = [];
  c.on('notification', n => got.push(JSON.parse(n.payload)));
  await c.query('listen cu_events');
  try {
    await c.query(`insert into cu.champ_events(id, data) values ('2027-04_classic', '{"month":"2027-04","game":"classic","status":"qualifying","sweepAt":1}')`);
    await c.query(`update cu.champ_events set data = jsonb_set(data, '{sweepAt}', '2') where id = '2027-04_classic'`);
    await c.query(`update cu.champ_events set data = jsonb_set(data, '{status}', '"closed"') where id = '2027-04_classic'`);
    await c.query(`insert into cu.champ_entries(champ_id, uid, data) values ('2027-04_classic', 'zed', '{"division":"bronze"}')`);
    await c.query(`insert into cu.champ_players(uid, data) values ('zed', '{"lastOp":1}')`);
    await c.query(`update cu.champ_players set data = '{"lastOp":2}' where uid = 'zed'`);
    await new Promise(r => setTimeout(r, 200));
  } finally { await c.end(); }
  const champNotes = got.filter(n => n.t === 'champ');
  assert.deepEqual(champNotes, [
    { topic: 'champ:2027-04', t: 'champ', id: '2027-04_classic' },
    { topic: 'champ:2027-04', t: 'champ', id: '2027-04_classic' },
    { u: 'zed', t: 'champ', id: '2027-04_classic' },
    { u: 'zed', t: 'champ' },
  ]);
  // The event stream accepts the month topic.
  const res = await fetch(api.base + '/v1/events?topics=champ:2027-04', { headers: { authorization: 'Bearer ' + tok(ann), origin: 'https://play.example.test' } });
  assert.equal(res.status, 200);
  await res.body.cancel();
});

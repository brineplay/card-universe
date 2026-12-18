'use strict';
// Firestore export -> Postgres import, Firebase Auth export -> cu_auth.users,
// then the migrated players sign in with their old passwords and find their data.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { freshDatabase, adminQuery, startApi } = require('./helpers');
const { importFirestore } = require('../scripts/import-firestore');
const { importAuthUsers } = require('../scripts/import-auth-users');

const DATA = path.join(__dirname, 'fixtures/firestore-sample.ndjson');
const USERS = path.join(__dirname, 'fixtures/firebase-auth-sample.json');
const FB = { FIREBASE_SCRYPT_SIGNER_KEY: 'jxspr8Ki0RYycVU8zykbdLGjFQ3McFUH0uiiTvC8pVMXAn210wjLNmdZJzxUECKbm0QsEmYUSDzZvpjeJ9WmXA==', FIREBASE_SCRYPT_SALT_SEPARATOR: 'Bw==', FIREBASE_SCRYPT_ROUNDS: '8', FIREBASE_SCRYPT_MEM_COST: '14' };
const quiet = () => {};
const q = (sql, p) => adminQuery(database.adminUrl, sql, p).then(r => r.rows);

let database;
test.before(async () => { database = await freshDatabase(); });
test.after(async () => { await database.drop(); });

test('dry run changes nothing', async () => {
  const r = await importFirestore({ adminUrl: database.adminUrl, file: DATA, dryRun: true, log: quiet });
  assert.equal(r.counts.player_saves, 3);
  assert.equal((await q('select count(*)::int n from cu.player_saves'))[0].n, 0);
});

test('imports every collection, keeps coins exactly, quarantines what it cannot map', async () => {
  const r = await importFirestore({ adminUrl: database.adminUrl, file: DATA, log: quiet });
  assert.deepEqual(r.counts, {
    player_saves: 3, public_config: 1, party_gift_links: 1, coin_gifts: 2, online_players: 1, online_player_views: 1,
    online_history: 1, online_season_scores: 1, online_season_ranked: 1, online_matches: 1, online_queues: 1,
    online_codes: 1, online_rank_limits: 1, stats_days: 1, stats_visitors: 1,
  });
  const day = (await q("select views, new_visitors, maps from cu.stats_days where day = '2026-12-17'"))[0];
  assert.equal(Number(day.views), 40);
  assert.equal(Number(day.new_visitors), 3);
  assert.deepEqual(day.maps.pages, { index: 20, party: 20 });
  assert.equal(day.maps.k, undefined, 'the rules helper field is not imported');
  const v = (await q("select name, coins, first from cu.stats_visitors where id = 'abcdefghij0123456789'"))[0];
  assert.equal(v.name, 'Restik');
  assert.equal(new Date(v.first).toISOString(), '2026-12-10T10:00:00.000Z');
  assert.equal(r.coin.sourceTotal, 1234 + 77 + 5);
  assert.equal(r.coin.importedTotal, r.coin.sourceTotal);
  assert.deepEqual(r.coin.mismatches, []);
  assert.deepEqual(r.quarantined.map(x => x.path).sort(), ['players/FirebaseUidBroken00000000000', 'somethingNew/doc1']);
  const kept = await q('select path, reason from cu_meta.import_quarantine order by path');
  assert.equal(kept.length, 2, 'unmapped data is kept, not dropped');
  const alice = (await q("select items, saved_at, last_gift, coin_balance from cu.player_saves where uid = 'FirebaseUidAlice0000000000'"))[0];
  assert.equal(Number(alice.coin_balance), 1234);
  assert.equal(new Date(alice.saved_at).toISOString(), '2026-12-10T10:00:00.000Z');
  assert.match(alice.last_gift, /^FirebaseUidBob/);
  assert.equal(JSON.parse(alice.items.find(x => x.k === 'cu-profile').v).name, 'Алиса', 'Unicode survives');
  const econ = JSON.parse(alice.items.find(x => x.k === 'cu-economy-v1').v);
  assert.deepEqual(econ.owned, ['deck-gold', 'table-blue-felt'], 'purchases and cosmetic IDs are unchanged');
  assert.deepEqual(econ.receipts, ['day:2026-12-15:q1'], 'claim-once receipts are unchanged');
  // An older key the current client does not sync is still preserved.
  const old = (await q("select items from cu.player_saves where uid = 'FirebaseUidOldKeys00000000000'"))[0];
  assert.ok(old.items.some(x => x.k === 'uno-universe-legacy-setting'));
  const gifts = await q('select id, claimed_at from cu.coin_gifts order by created_at');
  assert.ok(gifts[0].claimed_at); assert.equal(gifts[1].claimed_at, null, 'a pending gift stays claimable');
  assert.equal((await q('select announcement from cu.public_config'))[0].announcement, 'Poker is here!');
  assert.equal((await q("select points from cu.online_season_ranked"))[0].points, 1050);
});

test('re-running is idempotent and never rolls back a save changed after import', async () => {
  const before = await q('select uid, revision from cu.player_saves order by uid');
  const again = await importFirestore({ adminUrl: database.adminUrl, file: DATA, log: quiet });
  assert.deepEqual(await q('select uid, revision from cu.player_saves order by uid'), before, 'unchanged rows are not rewritten');
  assert.deepEqual(again.coin.mismatches, []);
  // Bob plays on the new backend after cutover...
  await q("set role cu_owner; update cu.player_saves set items = jsonb_set(items, '{0,v}', to_jsonb('{\"version\":1,\"coins\":500}'::text)), saved_at = now() where uid = 'FirebaseUidBob000000000000000'");
  // ...and someone accidentally re-runs the import with the old export.
  const late = await importFirestore({ adminUrl: database.adminUrl, file: DATA, log: quiet });
  assert.deepEqual(late.skippedNewer, ['FirebaseUidBob000000000000000']);
  assert.equal(Number((await q("select coin_balance from cu.player_saves where uid = 'FirebaseUidBob000000000000000'"))[0].coin_balance), 500);
});

test('accounts import keeps UIDs, verification, password hashes and Google links', async () => {
  const r = await importAuthUsers({ adminUrl: database.adminUrl, file: USERS, log: quiet });
  assert.equal(r.imported, 3);
  assert.equal(r.withPassword, 2);
  assert.equal(r.withGoogle, 1);
  assert.deepEqual(r.rejected.map(x => x.id), ['bad/uid']);
  const users = await q('select id, email, email_verified, google_sub, source, left(password_hash, 9) h from cu_auth.users order by id');
  assert.deepEqual(users.map(u => [u.id, u.email, u.email_verified, u.google_sub, u.h]), [
    ['FirebaseUidAlice0000000000', 'alice@example.test', true, null, 'fbscrypt$'],
    ['FirebaseUidBob000000000000000', 'bob@example.test', true, '109876543210', null],
    ['FirebaseUidUnverified00000000', 'late@example.test', false, null, 'fbscrypt$'],
  ]);
  const again = await importAuthUsers({ adminUrl: database.adminUrl, file: USERS, log: quiet });
  assert.equal(again.imported, 3);
});

test('a migrated player signs in with their old password and gets their own save', async () => {
  const api = await startApi(database, { env: FB });
  try {
    const s = await api.call('POST', '/v1/auth/signin', { email: 'alice@example.test', password: 'user1password' });
    assert.equal(s.status, 200);
    assert.equal(s.body.user.uid, 'FirebaseUidAlice0000000000');
    const save = await api.call('GET', '/v1/save', undefined, s.body.accessToken);
    assert.equal(JSON.parse(save.body.items.find(x => x.k === 'cu-economy-v1').v).coins, 1234);
    const pending = await api.call('GET', '/v1/gifts/pending', undefined, s.body.accessToken);
    assert.equal(pending.body.ids.length, 1);
    const arena = await api.call('GET', '/v1/arena/me', undefined, s.body.accessToken);
    assert.equal(arena.body.data.code, '1A2B3C4D5E6F');
  } finally { await api.close(); }
});

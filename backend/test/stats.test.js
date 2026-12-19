'use strict';
// Anonymous statistics: anyone may count up, nobody but the admin reads back.
const test = require('node:test');
const assert = require('node:assert/strict');
const { freshDatabase, adminQuery, startApi, verifiedUser } = require('./helpers');

let database, api, admin, player;
const today = () => new Date().toISOString().slice(0, 10);
const VID = 'abcdefghij0123456789';
test.before(async () => {
  database = await freshDatabase();
  await adminQuery(database.adminUrl, "insert into cu.admins(email) values ('boss@example.test')");
  api = await startApi(database);
  admin = await verifiedUser(api, 'boss@example.test');
  player = await verifiedUser(api, 'pat@example.test');
});
test.after(async () => { await api.close(); await database.drop(); });
const post = body => api.call('POST', '/v1/stats', body);

test('anonymous page views, visits and matches are counted', async () => {
  assert.equal((await post({ kind: 'statsVisitors', id: VID, add: { views: 1, visits: 1, days: 1 }, set: { page: 'index', name: 'Pat', coins: 300, account: false, device: 'phone', app: false, tz: 'Europe/Prague', lang: 'en', playing: '' }, stamp: ['seen', 'first'] })).status, 200);
  assert.equal((await post({ kind: 'statsDays', id: today(), add: { views: 1, visits: 1, visitors: 1, newVisitors: 1 }, bump: { pages: 'index', hours: 'h09', refs: 'direct' } })).status, 200);
  assert.equal((await post({ kind: 'statsDays', id: today(), add: { views: 1 }, bump: { pages: 'party' } })).status, 200);
  assert.equal((await post({ kind: 'statsVisitors', id: VID, add: { matches: 1 }, set: { playing: 'uno' }, stamp: ['seen'] })).status, 200);
  const d = (await adminQuery(database.adminUrl, 'select * from cu.stats_days')).rows[0];
  assert.equal(Number(d.views), 2);
  assert.equal(Number(d.new_visitors), 1);
  assert.deepEqual(d.maps.pages, { index: 1, party: 1 });
  const v = (await adminQuery(database.adminUrl, 'select * from cu.stats_visitors')).rows[0];
  assert.equal(Number(v.matches), 1);
  assert.equal(v.playing, 'uno');
  assert.ok(v.first && v.seen);
});

test('statistics can only be counted up, with known names and sane values', async () => {
  const bad = [
    { kind: 'statsDays', id: today(), add: { views: 1000 } },
    { kind: 'statsDays', id: today(), add: { views: -1 } },
    { kind: 'statsDays', id: today(), add: { hacked: 1 } },
    { kind: 'statsDays', id: '2020-01-01', add: { views: 1 } },
    { kind: 'statsDays', id: today(), bump: { pages: 'x y<script>' } },
    { kind: 'statsDays', id: today(), bump: { secret: 'a' } },
    { kind: 'statsVisitors', id: 'short', add: { views: 1 } },
    { kind: 'statsVisitors', id: VID, set: { email: 'x@y' } },
    { kind: 'statsVisitors', id: VID, stamp: ['seen', 'first', 'other'] },
    { kind: 'players', id: VID },
  ];
  for (const b of bad) assert.equal((await post(b)).status, 400, JSON.stringify(b));
  const d = (await adminQuery(database.adminUrl, 'select views from cu.stats_days')).rows[0];
  assert.equal(Number(d.views), 2);
});

test('only the administrator can read statistics', async () => {
  for (const path of ['/v1/stats/live', '/v1/stats/recent', '/v1/stats/days?from=' + today(), '/v1/stats/totals?midnight=' + Date.now()]) {
    assert.equal((await api.call('GET', path, undefined, player.accessToken)).status, 403, path);
    assert.equal((await api.call('GET', path)).status, 401, path);
  }
  const live = await api.call('GET', '/v1/stats/live', undefined, admin.accessToken);
  assert.equal(live.body.rows.length, 1);
  assert.equal(live.body.rows[0].name, 'Pat');
  const days = await api.call('GET', '/v1/stats/days?from=' + today(), undefined, admin.accessToken);
  assert.equal(days.body.rows[0].id, today());
  assert.equal(days.body.rows[0].newVisitors, 1);
  assert.deepEqual(days.body.rows[0].pages, { index: 1, party: 1 });
  const totals = await api.call('GET', '/v1/stats/totals?midnight=' + new Date(today()).getTime(), undefined, admin.accessToken);
  assert.equal(totals.body.visitors, 1);
  assert.equal(totals.body.today, 1);
  // Players cannot read the tables directly either (row-level security).
  const claims = JSON.stringify({ sub: player.user?.uid || 'x', role: 'cu_player', email: 'pat@example.test', email_verified: true });
  const res = await adminQuery(database.adminUrl, `begin; set local role cu_player; select set_config('request.jwt.claims', '${claims}', true); select count(*)::int n from cu.stats_visitors; select count(*)::int n from cu.stats_days; commit;`);
  assert.equal(res[3].rows[0].n, 0);
  assert.equal(res[4].rows[0].n, 0);
  const bossClaims = JSON.stringify({ sub: 'boss', role: 'cu_player', email: 'boss@example.test', email_verified: true });
  const boss = await adminQuery(database.adminUrl, `begin; set local role cu_player; select set_config('request.jwt.claims', '${bossClaims}', true); select count(*)::int n from cu.stats_visitors; commit;`);
  assert.equal(boss[3].rows[0].n, 1);
});

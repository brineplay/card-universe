'use strict';
// Moving a device's data from the game's old address to the new one: the old
// page stores it once, the new page takes it once. Nobody else can read it.
const test = require('node:test');
const assert = require('node:assert/strict');
const { freshDatabase, adminQuery, startApi } = require('./helpers');

let database, api;
test.before(async () => { database = await freshDatabase(); api = await startApi(database); });
test.after(async () => { await api.close(); await database.drop(); });

const items = [{ k: 'cu-economy-v1', v: '{"version":1,"coins":321}' }, { k: 'cu-stats-vid', v: 'abcdefghij0123456789' }];

test('a move code works once and returns exactly what was stored', async () => {
  const put = await api.call('POST', '/v1/handoff', { items });
  assert.equal(put.status, 200);
  assert.match(put.body.id, /^[0-9a-f]{64}$/);
  const take = await api.call('POST', '/v1/handoff/take', { id: put.body.id });
  assert.equal(take.status, 200);
  assert.deepEqual(take.body.items, items);
  const again = await api.call('POST', '/v1/handoff/take', { id: put.body.id });
  assert.equal(again.status, 404);
  assert.equal((await adminQuery(database.adminUrl, 'select count(*)::int n from cu.handoffs')).rows[0].n, 0);
});

test('an old code expires after an hour; bad input is refused', async () => {
  const put = await api.call('POST', '/v1/handoff', { items });
  await adminQuery(database.adminUrl, "update cu.handoffs set created_at = now() - interval '61 minutes'");
  assert.equal((await api.call('POST', '/v1/handoff/take', { id: put.body.id })).status, 404);
  for (const body of [{ items: [] }, { items: [{ k: 'x' }] }, { items: [{ k: 'x', v: 1 }] }, { items: 'x' }, { items: [{ k: 'x', v: 'y', z: 'w' }] }]) {
    assert.equal((await api.call('POST', '/v1/handoff', body)).status, 400, JSON.stringify(body));
  }
  for (const id of ['', 'abc', 'g'.repeat(64)]) assert.equal((await api.call('POST', '/v1/handoff/take', { id })).status, 400);
  // Request roles cannot read the table directly.
  const leak = await adminQuery(database.adminUrl, 'begin; set local role cu_anon; select * from cu.handoffs; commit;').catch(e => e);
  assert.ok(leak instanceof Error && /permission denied/.test(leak.message));
});

test('a large device save (up to 2 MB) can be moved', async () => {
  const big = [{ k: 'cu-cloud-recovery-v1', v: 'x'.repeat(1_500_000) }, ...items];
  const put = await api.call('POST', '/v1/handoff', { items: big });
  assert.equal(put.status, 200);
  const take = await api.call('POST', '/v1/handoff/take', { id: put.body.id });
  assert.equal(take.body.items[0].v.length, 1_500_000);
});

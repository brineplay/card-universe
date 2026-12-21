'use strict';
// Mystery boxes and card packs: the server rolls, charges once, never gives a duplicate while new items of
// the rolled rarity remain, refunds coins only for a completed rarity, and replays a retried request.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { freshDatabase, adminQuery, claims, startApi, verifiedUser, Db } = require('./helpers');
const { openBox } = require('../src/boxes');
const Boxes = require('../boxes/boxes-data.js');

const J = x => JSON.stringify(x);
const econ = (coins, extra = {}) => ({ k: 'cu-economy-v1', v: J({ version: 1, coins, owned: ['deck:gold-luxury'], equip: { deck: 'original' }, history: [{ id: 'm1' }], ...extra }) });

let database, db, api;
test.before(async () => { database = await freshDatabase(); db = new Db(database.apiUrl); api = await startApi(database); });
test.after(async () => { await api.close(); await db.end(); await database.drop(); });

const as = (uid, fn) => db.player(claims(uid), fn);
async function save(uid, coins, extra) {
  await as(uid, c => c.query('insert into cu.player_saves(uid, items) values (cu.uid(), $1::jsonb)', [J([econ(coins, extra), { k: 'cu-profile', v: '{"name":"' + uid + '"}' }])]));
  return rev(uid);
}
const rev = uid => as(uid, c => c.query('select revision from cu.player_saves where uid = cu.uid()')).then(r => Number(r.rows[0].revision));
const economy = uid => adminQuery(database.adminUrl, 'select items from cu.player_saves where uid = $1', [uid])
  .then(r => JSON.parse(r.rows[0].items.find(x => x.k === 'cu-economy-v1').v));
const open = (uid, box, expectedRevision, opts, id = crypto.randomUUID()) => as(uid, c => openBox(c, { box, id, expectedRevision }, opts));
// A rand() that always takes the first choice: the most common rarity in the box, then the first new item.
const first = { rand: () => 0 };

test('the server copy of the rules is the same file the game shows its odds from', () => {
  const site = fs.readFileSync(path.join(__dirname, '../../boxes-data.js'), 'utf8');
  const server = fs.readFileSync(path.join(__dirname, '../boxes/boxes-data.js'), 'utf8');
  assert.equal(server, site, 'backend/boxes/boxes-data.js must be a byte-for-byte copy of boxes-data.js');
});

test('opening charges the price once, adds one new item and keeps the rest of the save', async () => {
  const r0 = await save('ann', 1000);
  const r = await open('ann', 'mystery', r0, first);
  assert.equal(r.cost, 400);
  assert.equal(r.refund, 0);
  assert.equal(r.results.length, 1);
  assert.equal(r.results[0].rarity, 'common');
  assert.ok(Boxes.POOLS.box.common.includes(r.results[0].id));
  const e = await economy('ann');
  assert.equal(e.coins, 600);
  assert.deepEqual(e.owned, ['deck:gold-luxury', r.results[0].id]);
  assert.deepEqual(e.history, [{ id: 'm1' }], 'match history untouched');
  assert.deepEqual(e.boxes.n, { mystery: 1 });
  assert.equal(r.revision, r0 + 1);
  const items = (await adminQuery(database.adminUrl, 'select items from cu.player_saves where uid = $1', ['ann'])).rows[0].items;
  assert.ok(items.find(x => x.k === 'cu-profile'), 'other keys untouched');
  const audit = await adminQuery(database.adminUrl, "select kind, amount, balance_before, balance_after from cu.economy_audit where subject_uid = 'ann'");
  assert.deepEqual(audit.rows.map(x => [x.kind, Number(x.amount), Number(x.balance_before), Number(x.balance_after)]), [['box-opened', -400, 1000, 600]]);
});

test('a retried request returns the same opening and never pays twice', async () => {
  const r0 = await save('ben', 2000), id = crypto.randomUUID();
  const a = await open('ben', 'royal', r0, undefined, id);
  const b = await open('ben', 'royal', r0, undefined, id);
  assert.equal(b.replayed, true);
  assert.deepEqual(b.results, a.results);
  assert.equal(b.revision, a.revision);
  assert.equal((await economy('ben')).coins, 1000 + a.refund);
  await assert.rejects(open('ben', 'mystery', a.revision, undefined, id), /Invalid request/, 'an id belongs to one box');
});

test('a save changed elsewhere, too few coins or an unknown box changes nothing', async () => {
  const r0 = await save('cat', 500);
  await assert.rejects(open('cat', 'mystery', r0 - 1), e => e.status === 409);
  await assert.rejects(open('cat', 'royal', r0), /Not enough coins/);
  await assert.rejects(open('cat', 'golden', r0), /not available/);
  assert.equal((await economy('cat')).coins, 500);
  assert.equal(await rev('cat'), r0);
  const n = await adminQuery(database.adminUrl, "select count(*)::int n from cu.box_opens where uid = 'cat'");
  assert.equal(n.rows[0].n, 0);
});

test('no duplicates while a rarity has new items; a completed rarity pays coins back', async () => {
  const commons = Boxes.POOLS.box.common;
  // Own every common but one: a common roll must give exactly that one.
  const r0 = await save('dan', 5000, { owned: commons.slice(1) });
  const a = await open('dan', 'mystery', r0, first);
  assert.deepEqual(a.results, [{ id: commons[0], rarity: 'common' }]);
  // Now every common is owned: a common roll pays the common refund instead of a duplicate.
  const b = await open('dan', 'mystery', a.revision, first);
  assert.deepEqual(b.results, [{ rarity: 'common', refund: Boxes.REFUND.common }]);
  assert.equal(b.refund, Boxes.REFUND.common);
  const e = await economy('dan');
  assert.equal(e.coins, 5000 - 400 - 400 + Boxes.REFUND.common);
  assert.equal(new Set(e.owned).size, e.owned.length, 'no item twice');
});

test('a card pack deals three different cards and its third card is Epic or better', async () => {
  const r0 = await save('eve', 3000);
  const r = await open('eve', 'cards', r0);
  assert.equal(r.results.length, 3);
  const ids = r.results.map(x => x.id).filter(Boolean);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.equal(Boxes.BY_ID[id].pool, 'cards');
  assert.ok(['epic', 'legendary', 'mythic'].includes(r.results[2].rarity));
});

test('a box whose whole pool is owned cannot be opened', async () => {
  const r0 = await save('fay', 5000, { owned: Object.values(Boxes.POOLS.cards).flat() });
  await assert.rejects(open('fay', 'cards', r0), /already own everything/);
  assert.equal((await economy('fay')).coins, 5000);
});

test('two openings sent at once on the same revision: exactly one goes through', async () => {
  const r0 = await save('gus', 900);
  const both = await Promise.allSettled([open('gus', 'mystery', r0), open('gus', 'mystery', r0)]);
  assert.equal(both.filter(x => x.status === 'fulfilled').length, 1);
  assert.equal(both.find(x => x.status === 'rejected').reason.status, 409);
  assert.equal((await economy('gus')).coins, 500);
});

test('POST /v1/boxes/open over HTTP: verified players only, server-side roll, retry-safe', async () => {
  const u = await verifiedUser(api, 'boxes@example.test');
  const put = await api.call('PUT', '/v1/save', { items: [econ(1500)], expectedRevision: null }, u.accessToken);
  assert.equal(put.status, 200, J(put.body));
  const id = crypto.randomUUID();
  const r = await api.call('POST', '/v1/boxes/open', { box: 'cards', id, expectedRevision: put.body.revision }, u.accessToken);
  assert.equal(r.status, 200, J(r.body));
  assert.equal(r.body.results.length, 3);
  assert.equal(r.body.revision, put.body.revision + 1);
  const e = JSON.parse(r.body.items.find(x => x.k === 'cu-economy-v1').v);
  assert.equal(e.coins, 900 + r.body.refund);
  const again = await api.call('POST', '/v1/boxes/open', { box: 'cards', id, expectedRevision: put.body.revision }, u.accessToken);
  assert.equal(again.status, 200);
  assert.equal(again.body.replayed, true);
  assert.deepEqual(again.body.results, r.body.results);
  const stale = await api.call('POST', '/v1/boxes/open', { box: 'cards', id: crypto.randomUUID(), expectedRevision: put.body.revision }, u.accessToken);
  assert.equal(stale.status, 409);
  const bad = await api.call('POST', '/v1/boxes/open', { box: 'cards', id: 'nope', expectedRevision: r.body.revision }, u.accessToken);
  assert.equal(bad.status, 400);
  const anon = await api.call('POST', '/v1/boxes/open', { box: 'cards', id: crypto.randomUUID(), expectedRevision: 1 });
  assert.equal(anon.status, 401);
});

test('players read only their own openings and cannot write them directly', async () => {
  await save('hal', 1000);
  await open('hal', 'mystery', await rev('hal'));
  const mine = await as('hal', c => c.query('select count(*)::int n from cu.box_opens'));
  assert.equal(mine.rows[0].n, 1);
  const other = await as('ivy', c => c.query("select count(*)::int n from cu.box_opens where uid = 'hal'"));
  assert.equal(other.rows[0].n, 0);
  await assert.rejects(as('hal', c => c.query("insert into cu.box_opens(uid, id, box, cost, refund, result) values ('hal', $1, 'mystery', 0, 0, '{}')", [crypto.randomUUID()])), /permission denied/);
  await assert.rejects(as('hal', c => c.query("delete from cu.box_opens")), /permission denied/);
});

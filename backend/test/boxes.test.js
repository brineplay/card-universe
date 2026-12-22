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

// ---- 7.5.1 offline openings ---------------------------------------------------------------------------
const { issueDraws, confirmOffline, DRAWS } = require('../src/boxes');
const draws = uid => as(uid, c => issueDraws(c));
const confirm = (uid, o) => as(uid, c => confirmOffline(c, o));
// What a device does offline: open with the next sealed draw of that box, keep the opening id as pending.
function offlineOpen(e, d, rand = () => 0, id = crypto.randomUUID()) {
  const r = Boxes.open(e, d.box, rand, 1700000000000, { rarities: d.rarities, id });
  assert.ok(r.ok, r.message);
  r.state.boxes.pending = [...(r.state.boxes.pending || []), id];
  return { id, state: r.state, entry: { id, draw: d.id, box: d.box, at: 1700000000000, results: r.results } };
}
async function putEconomy(uid, e) {
  const items = (await adminQuery(database.adminUrl, 'select items from cu.player_saves where uid = $1', [uid])).rows[0].items;
  const next = items.filter(x => x.k !== 'cu-economy-v1').concat({ k: 'cu-economy-v1', v: J(e) }).sort((a, b) => (a.k < b.k ? -1 : 1));
  await as(uid, c => c.query('update cu.player_saves set items = $1::jsonb where uid = cu.uid()', [J(next)]));
  return rev(uid);
}

test('sealed draws: the same unused draws every time, topped up to the limit for every box', async () => {
  await save('ola', 1000);
  const a = await draws('ola');
  assert.equal(a.draws.length, DRAWS * Boxes.BOXES.length);
  for (const d of a.draws) assert.ok(Boxes.validDraw(d.box, d.rarities), J(d));
  const b = await draws('ola');
  assert.deepEqual(b.draws, a.draws, 'asking again (a cleared app, another device) gives the same draws, never a re-roll');
  const none = await draws('nosave');
  assert.deepEqual(none.draws, [], 'no draws before the account has a cloud save');
  const other = await as('pip', c => c.query("select count(*)::int n from cu.box_draws where uid = 'ola'"));
  assert.equal(other.rows[0].n, 0, 'players never see another player\'s draws');
  await assert.rejects(as('ola', c => c.query("update cu.box_draws set rarities = '[\"mythic\"]'")), /permission denied/);
});

test('an offline opening already in the save is confirmed once: the draw is used and the opening recorded', async () => {
  const r0 = await save('quin', 2000);
  const d = (await draws('quin')).draws.find(x => x.box === 'cards');
  const o = offlineOpen(await economy('quin'), d);
  const r1 = await putEconomy('quin', o.state); // the device's normal cloud save carries the opening
  assert.equal(r1, r0 + 1);
  const r = await confirm('quin', { ...o.entry, expectedRevision: r1 });
  assert.equal(r.applied, false);
  assert.deepEqual(r.results, o.entry.results);
  const e = await economy('quin');
  assert.equal(e.coins, 2000 - 600 + r.refund, 'paid once');
  assert.equal(e.boxes.pending, undefined, 'the pending mark is cleared');
  for (const x of o.entry.results) if (x.id) assert.equal(e.owned.filter(id => id === x.id).length, 1);
  // Another device that kept the same draw and used it offline too: refused, the draw is used once.
  const twin = offlineOpen(await economy('quin'), d);
  await assert.rejects(confirm('quin', { ...twin.entry, expectedRevision: r.revision }), e => e.status === 400 && e.code === 'cu/draw-used');
  const again = await confirm('quin', { ...o.entry, expectedRevision: r.revision });
  assert.equal(again.replayed, true, 'sending it again changes nothing');
  assert.equal((await economy('quin')).coins, e.coins);
  const used = await adminQuery(database.adminUrl, 'select used_by from cu.box_draws where uid = $1 and id = $2', ['quin', d.id]);
  assert.equal(used.rows[0].used_by, o.id);
  assert.ok(!(await draws('quin')).draws.some(x => x.id === d.id), 'a used draw is replaced by a new one');
  const audit = await adminQuery(database.adminUrl, "select kind, amount from cu.economy_audit where subject_uid = 'quin'");
  assert.deepEqual(audit.rows.map(x => [x.kind, Number(x.amount)]), [['box-opened-offline', r.refund - 600]]);
});

test('an offline opening the cloud save lost (reloaded cloud copy) is applied by the server: no free re-roll', async () => {
  const r0 = await save('rex', 3000, { owned: [Boxes.POOLS.box.rare[0]] });
  const d = (await draws('rex')).draws.find(x => x.box === 'mystery');
  const o = offlineOpen(await economy('rex'), d);
  // The device's copy was replaced by the cloud copy before it synced: the save does not have the opening.
  const r = await confirm('rex', { ...o.entry, expectedRevision: r0 });
  assert.equal(r.applied, true);
  const e = await economy('rex');
  const got = r.results[0];
  assert.equal(e.coins, 3000 - 400 + (got.refund || 0), 'the box is paid');
  if (got.id) assert.ok(e.owned.includes(got.id), 'and the item is in the save');
  assert.equal(e.boxes.n.mystery, 1);
  // An item the player got meanwhile is not given twice: it pays its coins back instead.
  const d2 = (await draws('rex')).draws.find(x => x.box === 'royal');
  const o2 = offlineOpen(await economy('rex'), d2);
  const item = o2.entry.results[0].id;
  const e2 = await economy('rex');
  e2.owned.push(item);
  const r2 = await putEconomy('rex', e2);
  const c2 = await confirm('rex', { ...o2.entry, expectedRevision: r2 });
  assert.deepEqual(c2.results, [{ rarity: o2.entry.results[0].rarity, refund: Boxes.REFUND[o2.entry.results[0].rarity] }]);
  const e3 = await economy('rex');
  assert.equal(e3.owned.filter(x => x === item).length, 1);
  assert.equal(e3.coins, e2.coins - 1000 + c2.refund);
});

test('an offline opening must match its sealed draw, and an old revision changes nothing', async () => {
  const r0 = await save('sam', 5000);
  const all = (await draws('sam')).draws, d = all.find(x => x.box === 'cards');
  const o = offlineOpen(await economy('sam'), d);
  const r1 = await putEconomy('sam', o.state);
  const bad = async (patch, why) => assert.rejects(confirm('sam', { ...o.entry, expectedRevision: r1, ...patch }), e => e.status === 400, why);
  // A rarity other than the one drawn at that place (the draw itself can be mythic), with an item not used elsewhere.
  const other = o.entry.results[2].rarity === 'mythic' ? 'legendary' : 'mythic';
  const used = new Set(o.entry.results.map(x => x.id));
  const swap = { rarity: other, id: Boxes.POOLS.cards[other].find(id => !used.has(id)) };
  await bad({ results: o.entry.results.map((x, i) => (i === 2 ? swap : x)) }, 'other rarities than the draw');
  await bad({ draw: all.find(x => x.box === 'royal').id }, 'the draw of another box');
  await bad({ draw: crypto.randomUUID() }, 'an unknown draw');
  await bad({ results: o.entry.results.map(x => (x.id ? { ...x, id: Boxes.POOLS.box[x.rarity][0] } : x)) }, 'an item from another pool');
  await bad({ results: o.entry.results.map(x => ({ rarity: x.rarity, refund: 9999 })) }, 'wrong coins back');
  await bad({ results: o.entry.results.slice(0, 2) }, 'too few cards');
  const second = all.filter(x => x.box === 'cards')[1], o2 = offlineOpen(await economy('sam'), second);
  await assert.rejects(confirm('sam', { ...o2.entry, expectedRevision: r1 }), e => e.status === 400 && e.code === 'cu/draw-used', 'draws are used in order: one cannot be skipped');
  await assert.rejects(confirm('sam', { ...o.entry, expectedRevision: r0 }), e => e.status === 409);
  assert.equal(await rev('sam'), r1);
  const n = await adminQuery(database.adminUrl, "select count(*)::int n from cu.box_opens where uid = 'sam'");
  assert.equal(n.rows[0].n, 0);
});

test('7.5.2 no limit: an opening the device rolled itself (draw null) is accepted when it is a possible outcome', async () => {
  const r0 = await save('tia', 5000);
  const before = (await draws('tia')).draws;
  // The device rolled the pack itself (its sealed draws ran out): rarities from the box odds, no draw id.
  const own = { id: 'own', box: 'cards', rarities: ['rare', 'rare', 'epic'] };
  const o = offlineOpen(await economy('tia'), own);
  const r1 = await putEconomy('tia', o.state);
  const bad = async (patch, why) => assert.rejects(confirm('tia', { ...o.entry, draw: null, expectedRevision: r1, ...patch }), e => e.status === 400, why);
  await bad({ results: o.entry.results.map((x, i) => (i === 2 ? { rarity: 'common', refund: Boxes.REFUND.common } : x)) }, 'a rarity the pack can never give (third card is Epic or better)');
  await bad({ results: o.entry.results.map(x => (x.id ? { ...x, id: Boxes.POOLS.box[x.rarity][0] } : x)) }, 'an item from another pool');
  await bad({ draw: 'not-a-uuid' }, 'a malformed draw id');
  const r = await confirm('tia', { ...o.entry, draw: null, expectedRevision: r1 });
  assert.equal(r.applied, false);
  assert.equal(r.device, true);
  const e = await economy('tia');
  assert.equal(e.coins, o.state.coins, 'paid once, by the device');
  assert.ok(!(e.boxes.pending || []).includes(o.id));
  const again = await confirm('tia', { ...o.entry, draw: null, expectedRevision: r.revision });
  assert.equal(again.replayed, true, 'sent twice: recorded once');
  const after = (await draws('tia')).draws;
  assert.deepEqual(after, before, 'the sealed draws are not touched');
  // Lost from the save (reloaded cloud copy): the server applies it, paying the price.
  const lost = offlineOpen(await economy('tia'), { id: 'own', box: 'mystery', rarities: ['common'] });
  const c = await confirm('tia', { ...lost.entry, draw: null, expectedRevision: await rev('tia') });
  assert.equal(c.applied, true);
  assert.equal((await economy('tia')).coins, e.coins - 400 + c.refund);
});

test('POST /v1/boxes/draws and /v1/boxes/offline over HTTP', async () => {
  const u = await verifiedUser(api, 'boxes-offline@example.test');
  const put = await api.call('PUT', '/v1/save', { items: [econ(1500)], expectedRevision: null }, u.accessToken);
  const dr = await api.call('POST', '/v1/boxes/draws', {}, u.accessToken);
  assert.equal(dr.status, 200, J(dr.body));
  assert.equal(dr.body.limit, DRAWS);
  const d = dr.body.draws.find(x => x.box === 'mystery');
  const o = offlineOpen(JSON.parse(econ(1500).v), d);
  const r = await api.call('POST', '/v1/boxes/offline', { ...o.entry, expectedRevision: put.body.revision }, u.accessToken);
  assert.equal(r.status, 200, J(r.body));
  assert.equal(r.body.applied, true);
  assert.equal(r.body.revision, put.body.revision + 1);
  const anon = await api.call('POST', '/v1/boxes/draws', {});
  assert.equal(anon.status, 401);
});

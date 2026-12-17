'use strict';
// Party coin gifts: server-computed balances, claim-once, idempotent replays,
// and the coinBalance-minting hole in the Firestore rules (review item B03).
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { freshDatabase, adminQuery, claims, Db } = require('./helpers');

const econ = (coins, extra = {}) => ({ k: 'cu-economy-v1', v: JSON.stringify({ version: 1, coins, owned: ['deck-gold'], receipts: ['q1'], ...extra }) });
const J = x => JSON.stringify(x);
const ADMIN = { email: 'brineplaychannel@gmail.com' };

let database, db;
test.before(async () => { database = await freshDatabase(); db = new Db(database.apiUrl); });
test.after(async () => { await db.end(); await database.drop(); });

const as = (uid, fn, extra) => db.player(claims(uid, extra), fn);
async function save(uid, coins) {
  await as(uid, c => c.query('insert into cu.player_saves(uid, items) values (cu.uid(), $1::jsonb) on conflict do nothing', [J([econ(coins), { k: 'cu-profile', v: '{"name":"' + uid + '"}' }])]));
  return rev(uid);
}
const rev = uid => as(uid, c => c.query('select revision from cu.player_saves where uid = cu.uid()')).then(r => Number(r.rows[0].revision));
const coins = uid => adminQuery(database.adminUrl, 'select coin_balance from cu.player_saves where uid = $1', [uid]).then(r => Number(r.rows[0].coin_balance));
async function link(uid, room = '12345678', seat = 'seat-' + uid) {
  const id = crypto.randomUUID();
  await as(uid, c => c.query('insert into cu.party_gift_links(id, uid, room, seat, name) values ($1, cu.uid(), $2, $3, $4)', [id, room, seat, uid]));
  const ref = (await as('lookup', c => c.query('select to_ref from cu.gift_link_get($1)', [id]))).rows[0].to_ref;
  return { id, room, seat, ref };
}
const send = (uid, l, amount, mode, expected, giftId = uid + '_' + crypto.randomUUID(), extra) =>
  as(uid, c => c.query('select cu.gift_send($1, $2, $3, $4, $5, $6, $7, $8, $9) r', [giftId, l.ref, amount, mode, l.id, l.room, l.seat, uid, expected]).then(r => r.rows[0].r), extra);
const claim = (uid, id, expected) => as(uid, c => c.query('select cu.gift_claim($1, $2) r', [id, expected]).then(r => r.rows[0].r));

test('transfer moves coins atomically and keeps everything else in the save', async () => {
  const ra = await save('ann', 500); await save('ben', 10);
  const l = await link('ben');
  const id = 'ann_' + crypto.randomUUID();
  const r = await send('ann', l, 120, 'transfer', ra, id);
  assert.equal(r.sent, true);
  assert.equal(await coins('ann'), 380);
  const econAfter = JSON.parse(r.items.find(x => x.k === 'cu-economy-v1').v);
  assert.deepEqual(econAfter.owned, ['deck-gold'], 'purchases are untouched');
  assert.deepEqual(econAfter.receipts, ['q1'], 'reward receipts are untouched');
  assert.ok(r.items.find(x => x.k === 'cu-profile'), 'other keys are untouched');
  // The recipient sees it as pending and claims exactly once.
  const pending = await as('ben', c => c.query('select id from cu.coin_gifts where to_uid = cu.uid() and claimed_at is null'));
  assert.deepEqual(pending.rows.map(x => x.id), [id]);
  const got = await claim('ben', id, await rev('ben'));
  assert.equal(got.received, 120);
  assert.equal(await coins('ben'), 130);
  assert.equal(await claim('ben', id, await rev('ben')), null, 'second claim pays nothing');
  assert.equal(await coins('ben'), 130);
  // Replaying the same request does not deduct twice.
  const again = await send('ann', l, 120, 'transfer', await rev('ann'), id);
  assert.equal(again.replayed, true);
  assert.equal(await coins('ann'), 380);
  await assert.rejects(send('ann', l, 999, 'transfer', await rev('ann'), id), /cu\/used/);
  const audit = await adminQuery(database.adminUrl, "select kind, amount, balance_before, balance_after from cu.economy_audit where ref = $1 order by id", [id]);
  assert.deepEqual(audit.rows.map(r => [r.kind, Number(r.amount), Number(r.balance_before), Number(r.balance_after)]),
    [['gift-sent', -120, 500, 380], ['gift-claimed', 120, 10, 130]]);
});

test('B03: balance comes from the save itself, so a forged mirror cannot mint coins', async () => {
  const r = await save('eve', 5); await save('accomplice', 0);
  // In Firestore, eve could set players/eve.coinBalance = 1000000 and then "transfer".
  await assert.rejects(as('eve', c => c.query('update cu.player_saves set coin_balance = 1000000 where uid = cu.uid()')), /DEFAULT|permission denied/);
  const l = await link('accomplice');
  await assert.rejects(send('eve', l, 1000, 'transfer', r), /cu\/insufficient/);
  assert.equal(await coins('eve'), 5);
});

test('rejects stale revisions, wrong links, self gifts, foreign ids and bad amounts', async () => {
  const r = await save('cat', 100); await save('dan', 0);
  const l = await link('dan');
  await assert.rejects(send('cat', l, 10, 'transfer', r - 1), /cu\/conflict/);
  await assert.rejects(send('cat', { ...l, seat: 'other' }, 10, 'transfer', r), /cu\/mismatch/);
  await assert.rejects(send('cat', { ...l, ref: 'g_' + '0'.repeat(32) }, 10, 'transfer', r), /cu\/mismatch/);
  const own = await link('cat');
  await assert.rejects(send('cat', own, 10, 'transfer', r), /cu\/mismatch/);
  await assert.rejects(send('cat', l, 10, 'transfer', r, 'dan_' + crypto.randomUUID()), /cu\/forbidden/);
  for (const bad of [0, -5, 1000001]) await assert.rejects(send('cat', l, bad, 'transfer', r), /cu\/invalid/);
  await assert.rejects(send('cat', l, 10, 'gift', r), /cu\/invalid/);
  await adminQuery(database.adminUrl, "update cu.party_gift_links set created_at = now() - interval '2 hours 1 minute' where id = $1", [l.id]);
  await assert.rejects(send('cat', l, 10, 'transfer', r), /cu\/expired/);
  assert.equal(await coins('cat'), 100);
});

test('admin grants need the verified administrator and do not deduct', async () => {
  const r = await save('boss', 50); await save('fan', 0);
  const l = await link('fan');
  await assert.rejects(send('cat', l, 500, 'admin', 1), /cu\/forbidden/);
  await assert.rejects(send('boss', l, 500, 'admin', r, undefined, { ...ADMIN, email_verified: false }), /cu\/unauthenticated/);
  const id = 'boss_' + crypto.randomUUID();
  await send('boss', l, 500, 'admin', r, id, ADMIN);
  assert.equal(await coins('boss'), 50);
  await claim('fan', id, await rev('fan'));
  assert.equal(await coins('fan'), 500);
});

test('concurrent claims of one gift pay exactly once', async () => {
  const r = await save('gia', 1000); await save('hal', 0);
  const l = await link('hal');
  const id = 'gia_' + crypto.randomUUID();
  await send('gia', l, 77, 'transfer', r, id);
  const expected = await rev('hal');
  const results = await Promise.allSettled(Array.from({ length: 6 }, () => claim('hal', id, expected)));
  const paid = results.filter(x => x.status === 'fulfilled' && x.value && x.value.received === 77);
  assert.equal(paid.length, 1);
  assert.equal(await coins('hal'), 77);
});

test('concurrent sends cannot overdraw a wallet', async () => {
  const r = await save('ivy', 100); await save('jo', 0);
  const l = await link('jo');
  const results = await Promise.allSettled(Array.from({ length: 5 }, () => send('ivy', l, 60, 'transfer', r)));
  assert.equal(results.filter(x => x.status === 'fulfilled').length, 1);
  assert.equal(await coins('ivy'), 40);
});

test('a save without a wallet starts at 300 coins, like economy.js', async () => {
  await as('newbie', c => c.query(`insert into cu.player_saves(uid, items) values (cu.uid(), '[{"k":"cu-profile","v":"{}"}]')`));
  await save('pal', 0);
  const l = await link('pal');
  const r = await send('newbie', l, 50, 'transfer', await rev('newbie'));
  assert.equal(JSON.parse(r.items.find(x => x.k === 'cu-economy-v1').v).coins, 250);
});

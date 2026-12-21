'use strict';
// Mystery boxes and card packs (POST /v1/boxes/open). The roll happens here, on the server, with the same
// rules file the game shows its odds from (../boxes/boxes-data.js is a byte-for-byte copy of the site's
// boxes-data.js). Everything runs in the caller's player transaction:
//   1. lock the save row;
//   2. a request id seen before → return that opening again (a retried request never pays twice);
//   3. the save must still be at the revision the device last synced (409 otherwise, nothing changes);
//   4. roll, write the new coins and items into the save, record the opening and an audit row.
const crypto = require('node:crypto');
const { HttpError } = require('./errors');
const Boxes = require('../boxes/boxes-data.js');

const KEY = 'cu-economy-v1';
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const byKey = (a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0); // same order as cu.with_coins (collate "C")
const randomInt = n => crypto.randomInt(n);

function check(body) {
  const { box, id, expectedRevision } = body || {};
  if (typeof box !== 'string' || !Boxes.BOX[box]) throw new HttpError(400, 'invalid-argument', 'This box is not available.');
  if (typeof id !== 'string' || !ID.test(id)) throw new HttpError(400, 'invalid-argument', 'Invalid request.');
  if (!Number.isSafeInteger(expectedRevision)) throw new HttpError(400, 'invalid-argument', 'Invalid save revision.');
  return { box, id, expectedRevision };
}

// c: a client inside db.player(...). Returns {results, cost, refund, coins, items, revision, replayed?}.
async function openBox(c, body, { rand = randomInt, now = Date.now } = {}) {
  const { box, id, expectedRevision } = check(body);
  const cur = (await c.query('select items, revision from cu.player_saves where uid = cu.uid() for update')).rows[0];
  const seen = (await c.query('select box, cost, refund, result from cu.box_opens where uid = cu.uid() and id = $1', [id])).rows[0];
  if (seen) {
    if (seen.box !== box) throw new HttpError(400, 'invalid-argument', 'Invalid request.');
    return { ...seen.result, cost: seen.cost, refund: seen.refund, replayed: true,
      ...(cur ? { items: cur.items, revision: Number(cur.revision) } : {}) };
  }
  if (!cur || Number(cur.revision) !== expectedRevision) throw new HttpError(409, 'cu/conflict', 'Your account changed on another device. Try again in a moment.');
  const items = Array.isArray(cur.items) ? cur.items : [];
  const entry = items.find(x => x && x.k === KEY);
  let econ;
  try { econ = entry ? JSON.parse(entry.v) : { version: 1, coins: 300, owned: [] }; } catch (_) { econ = null; }
  if (!econ || typeof econ !== 'object' || econ.version !== 1) throw new HttpError(400, 'failed-precondition', 'Your save could not be read.');
  const r = Boxes.open(econ, box, rand, now());
  if (!r.ok) throw new HttpError(400, r.code === 'invalid' ? 'cu/invalid-balance' : 'failed-precondition', r.message);
  const next = items.filter(x => x && x.k !== KEY).concat({ k: KEY, v: JSON.stringify(r.state) }).sort(byKey);
  const row = (await c.query('update cu.player_saves set items = $1::jsonb where uid = cu.uid() and revision = $2 returning revision',
    [JSON.stringify(next), expectedRevision])).rows[0];
  if (!row) throw new HttpError(409, 'cu/conflict', 'Your account changed on another device. Try again in a moment.');
  const result = { box, results: r.results, coins: r.state.coins };
  await c.query('select cu.box_record($1, $2, $3, $4, $5, $6, $7::jsonb)',
    [id, box, r.cost, r.refund, econ.coins, r.state.coins, JSON.stringify(result)]);
  return { ...result, cost: r.cost, refund: r.refund, items: next, revision: Number(row.revision) };
}

// ---- offline openings (7.5.1) -------------------------------------------------------------------------
// A signed-in device keeps DRAWS sealed draws per box (see db/migrations/023_offline_boxes.sql). Asking again
// returns the same unused draws (topped up to DRAWS), so clearing the app never gives a fresh roll.
const DRAWS = 5;
async function issueDraws(c, { rand = randomInt } = {}) {
  // The save row is the player's lock, so two devices asking at once never top up twice.
  const cur = (await c.query('select 1 from cu.player_saves where uid = cu.uid() for update')).rows[0];
  if (!cur) return { draws: [], limit: DRAWS };
  const have = (await c.query('select id, box, rarities from cu.box_draws where uid = cu.uid() and used_at is null order by created_at, id')).rows;
  for (const b of Boxes.BOXES) {
    for (let n = have.filter(x => x.box === b.id).length; n < DRAWS; n++) {
      const row = { id: crypto.randomUUID(), box: b.id, rarities: Boxes.draw(b.id, rand) };
      await c.query('insert into cu.box_draws(uid, id, box, rarities) values (cu.uid(), $1, $2, $3::jsonb)', [row.id, row.box, JSON.stringify(row.rarities)]);
      have.push(row);
    }
  }
  return { draws: have.map(x => ({ id: x.id, box: x.box, rarities: x.rarities })), limit: DRAWS };
}

// The opening a device made offline: {id, draw, box, at, results, expectedRevision}. Its results must be a
// possible outcome of that draw (the draw's rarities, items of the box's pool, the right coins back).
// 7.5.2: draw is null for an opening the device rolled itself after its sealed draws ran out (offline openings
// have no limit). Its rarities must then be a possible outcome of the box (each with a chance above 0).
function checkOffline(body) {
  const { box, id, expectedRevision } = check(body);
  const { draw, at, results } = body;
  const bad = () => { throw new HttpError(400, 'invalid-argument', 'This opening does not match its draw.'); };
  if (draw !== null && (typeof draw !== 'string' || !ID.test(draw))) bad();
  if (!Number.isSafeInteger(at) || at < 0) bad();
  const b = Boxes.BOX[box];
  if (!Array.isArray(results) || results.length !== b.pulls.length) bad();
  const seen = new Set();
  const list = results.map(x => {
    if (!x || typeof x !== 'object' || !Boxes.RARITIES.includes(x.rarity)) bad();
    if (x.id !== undefined) {
      const item = Boxes.BY_ID[x.id];
      if (typeof x.id !== 'string' || !item || item.pool !== b.pool || item.rarity !== x.rarity || seen.has(x.id)) bad();
      seen.add(x.id);
      return { id: x.id, rarity: x.rarity };
    }
    if (x.refund !== Boxes.REFUND[x.rarity]) bad();
    return { rarity: x.rarity, refund: x.refund };
  });
  if (!Boxes.validDraw(box, list.map(x => x.rarity))) bad();
  return { box, id, expectedRevision, draw, at, results: list };
}

// Confirm one offline opening, in the caller's player transaction:
//   1. lock the save; an opening id seen before returns that opening again;
//   2. the save must be at the revision the device last synced (409 otherwise);
//   3. the opening must match its sealed draw (same box, same rarities); one the device rolled itself (draw
//      null, 7.5.2) only has to be a possible outcome of the box;
//   4. if the save already holds the opening (its id is in boxes.pending, synced from the device), only that
//      mark is cleared. If it does not (the device's copy was replaced by the cloud copy before it synced, for
//      example by "Reload cloud progress"), the opening is applied to the save now: the price is paid and the
//      items added, an item owned meanwhile gives its coins back. Either way the box was paid exactly once.
//   5. the draw (if any) is marked used and the opening recorded (cu.box_opens, economy audit
//      'box-opened-offline'; the recorded result says device: true for an opening rolled on the device).
async function confirmOffline(c, body) {
  const o = checkOffline(body);
  const cur = (await c.query('select items, revision from cu.player_saves where uid = cu.uid() for update')).rows[0];
  const seen = (await c.query('select box, cost, refund, result from cu.box_opens where uid = cu.uid() and id = $1', [o.id])).rows[0];
  if (seen) {
    if (seen.box !== o.box) throw new HttpError(400, 'invalid-argument', 'Invalid request.');
    return { ...seen.result, cost: seen.cost, refund: seen.refund, replayed: true,
      ...(cur ? { items: cur.items, revision: Number(cur.revision) } : {}) };
  }
  if (!cur || Number(cur.revision) !== o.expectedRevision) throw new HttpError(409, 'cu/conflict', 'Your account changed on another device. Try again in a moment.');
  if (o.draw !== null) {
    const draw = (await c.query('select box, rarities, used_at from cu.box_draws where uid = cu.uid() and id = $1', [o.draw])).rows[0];
    if (!draw || draw.box !== o.box || JSON.stringify(draw.rarities) !== JSON.stringify(o.results.map(x => x.rarity)))
      throw new HttpError(400, 'invalid-argument', 'This opening does not match its draw.');
    // Each draw is used once and in order: a used draw (another device used it too) or a skipped one is refused.
    const oldest = (await c.query('select id from cu.box_draws where uid = cu.uid() and box = $1 and used_at is null order by created_at, id limit 1', [o.box])).rows[0];
    if (draw.used_at || !oldest || oldest.id !== o.draw) throw new HttpError(400, 'cu/draw-used', 'This offline opening was already used.');
  }
  const items = Array.isArray(cur.items) ? cur.items : [];
  const entry = items.find(x => x && x.k === KEY);
  let econ;
  try { econ = entry ? JSON.parse(entry.v) : null; } catch (_) { econ = null; }
  if (!econ || typeof econ !== 'object' || econ.version !== 1 || !Number.isSafeInteger(econ.coins)) throw new HttpError(400, 'failed-precondition', 'Your save could not be read.');
  const b = Boxes.BOX[o.box];
  const boxes = econ.boxes && typeof econ.boxes === 'object' && !Array.isArray(econ.boxes) ? econ.boxes : {};
  const pending = Array.isArray(boxes.pending) ? boxes.pending : [];
  const inSave = pending.includes(o.id);
  let results = o.results, refund = results.reduce((n, x) => n + (x.refund || 0), 0), next;
  if (inSave) {
    const rest = pending.filter(x => x !== o.id);
    const nb = { ...boxes };
    if (rest.length) nb.pending = rest; else delete nb.pending;
    next = { ...econ, boxes: nb };
  } else {
    const own = new Set(Array.isArray(econ.owned) ? econ.owned : []), added = [];
    results = results.map(x => {
      if (x.id && !own.has(x.id)) { own.add(x.id); added.push(x.id); return x; }
      return { rarity: x.rarity, refund: Boxes.REFUND[x.rarity] };
    });
    refund = results.reduce((n, x) => n + (x.refund || 0), 0);
    const n = boxes.n && typeof boxes.n === 'object' && !Array.isArray(boxes.n) ? { ...boxes.n } : {};
    n[o.box] = (Number.isSafeInteger(n[o.box]) && n[o.box] >= 0 ? n[o.box] : 0) + 1;
    const log = (Array.isArray(boxes.log) ? boxes.log : []).filter(e => e && typeof e === 'object')
      .concat({ b: o.box, t: o.at, r: results.map(x => (x.id ? x.id : '+' + x.refund)), i: o.id })
      .sort((x, y) => (Number(x.t) || 0) - (Number(y.t) || 0)).slice(-12);
    next = { ...econ, coins: Math.max(0, econ.coins - b.price + refund), owned: [...(Array.isArray(econ.owned) ? econ.owned : []), ...added], boxes: { ...boxes, v: 1, n, log } };
  }
  const nextItems = items.filter(x => x && x.k !== KEY).concat({ k: KEY, v: JSON.stringify(next) }).sort(byKey);
  const row = (await c.query('update cu.player_saves set items = $1::jsonb where uid = cu.uid() and revision = $2 returning revision',
    [JSON.stringify(nextItems), o.expectedRevision])).rows[0];
  if (!row) throw new HttpError(409, 'cu/conflict', 'Your account changed on another device. Try again in a moment.');
  if (o.draw !== null) {
    const used = await c.query('update cu.box_draws set used_at = now(), used_by = $2 where uid = cu.uid() and id = $1 and used_at is null', [o.draw, o.id]);
    if (used.rowCount !== 1) throw new HttpError(400, 'cu/draw-used', 'This offline opening was already used.');
  }
  const result = { box: o.box, results, coins: next.coins, offline: true, draw: o.draw, device: o.draw === null, at: o.at, applied: !inSave };
  await c.query('select cu.box_record_offline($1, $2, $3, $4, $5, $6, $7::jsonb)',
    [o.id, o.box, b.price, refund, econ.coins, next.coins, JSON.stringify(result)]);
  return { ...result, cost: b.price, refund, items: nextItems, revision: Number(row.revision) };
}

module.exports = { openBox, check, issueDraws, confirmOffline, checkOffline, DRAWS };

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

module.exports = { openBox, check };

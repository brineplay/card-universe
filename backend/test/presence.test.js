'use strict';
// 7.3 presence in memory: no database needed. A fake db answers the friend-list
// read with a delay we control, to check the notices around page opens.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createPresence, activityOf } = require('../src/presence');

function fakeDb(friendsOf) {
  const gates = [];
  const db = {
    writes: 0,
    hold: false,
    arena: async (fn) => fn({
      query: async (sql, params) => {
        if (/pg_notify/.test(sql)) return { rows: [] };
        if (/insert into cu.social_profiles/.test(sql)) { db.writes++; return { rows: [] }; }
        if (db.hold) await new Promise((r) => gates.push(r));
        const u = params[0];
        return { rows: [{ f: (friendsOf[u] || []).map((uid) => ({ uid })), s: null }] };
      },
    }),
    release() { while (gates.length) gates.shift()(); },
  };
  return db;
}
const hubFor = () => { const sent = []; return { sent, sendTo: (u, t) => sent.push(u + ':' + t) }; };
const tick = () => new Promise((r) => setImmediate(r));

test('activity: only listed pages, quiet pages show nothing', () => {
  assert.deepEqual(activityOf('uno'), { k: 'uno', g: null });
  assert.deepEqual(activityOf('party:hearts'), { k: 'party', g: 'hearts' });
  assert.equal(activityOf('friends'), null);
  assert.equal(activityOf('evil<script>'), null);
  assert.equal(activityOf('secretpage'), null);
});

test('a friend who comes online is announced, also while the friend list is still loading', async () => {
  const db = fakeDb({ ann: ['ben'], ben: ['ann'] });
  const p = createPresence({ db, grace: 20, log: () => {} });
  const hub = hubFor();
  p.attach(hub);
  db.hold = true;
  const a = p.open('ann', 'index'); // Ann's list is being read…
  await tick();
  db.hold = false;
  await p.open('ben', 'uno'); // …when Ben comes online.
  assert.deepEqual(hub.sent, [], 'nothing to send before Ann’s list is known');
  db.release();
  await a;
  assert.ok(hub.sent.includes('ann:presence'), 'Ann hears about it once her list is read');
  assert.deepEqual(p.get('ben'), { on: true, a: { k: 'uno', g: null }, seen: null });
  p.stop();
});

test('appear offline and hidden activity; last seen written once, not per page', async () => {
  const db = fakeDb({ ann: ['ben'], ben: ['ann'] });
  const p = createPresence({ db, grace: 10, log: () => {} });
  p.attach(hubFor());
  await p.open('ben', 'poker');
  p.setSettings('ben', { activity: 'nobody' });
  assert.deepEqual(p.get('ben').a, null);
  p.setSettings('ben', { offline: true });
  assert.equal(p.get('ben').on, false);
  p.setSettings('ben', {});
  p.close('ben');
  await p.open('ben', 'uno'); // a page change inside the grace period
  p.close('ben');
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(p.get('ben').on, false);
  assert.ok(p.get('ben').seen > 0);
  assert.equal(db.writes, 1);
  await p.open('ben', 'uno');
  p.close('ben');
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(db.writes, 1, 'at most one last-seen write per 10 minutes');
  p.stop();
});

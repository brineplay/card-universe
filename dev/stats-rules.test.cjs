// Firestore rules checks for the statistics collections and the admin account count.
// Run inside the Firestore emulator:
//   npx firebase-tools emulators:exec --only firestore --project demo-cu "node stats-rules.test.cjs"
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const F = require('firebase/firestore');

const ADMIN = { email: 'brineplaychannel@gmail.com', email_verified: true };
const day = new Date().toISOString().slice(0, 10);
const old = new Date(Date.now() - 5 * 86400000).toISOString().slice(0, 10);
const vid = 'abcdefghij0123456789';

function visitor(extra = {}) {
  return { seen: F.serverTimestamp(), page: 'index', playing: '', tz: 'Europe/Prague', lang: 'cs', device: 'phone',
    app: false, name: 'Ann', coins: 120, account: false, ...extra };
}

(async () => {
  const env = await initializeTestEnvironment({
    projectId: 'demo-cu',
    firestore: { rules: fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8') },
  });
  const guest = env.unauthenticatedContext().firestore();
  const admin = env.authenticatedContext('admin', ADMIN).firestore();
  const player = env.authenticatedContext('p1', { email: 'p@example.com', email_verified: true }).firestore();
  const set = (db, col, id, data) => F.setDoc(F.doc(db, col, id), data, { merge: true });
  const inc = F.increment(1);
  let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok', name); };

  await t('first page view creates the day', () => assertSucceeds(set(guest, 'statsDays', day,
    { views: inc, visits: inc, visitors: inc, newVisitors: inc, pages: { index: inc }, hours: { h03: inc }, refs: { direct: inc },
      devices: { phone: inc }, apps: { browser: inc }, langs: { cs: inc }, regions: { 'Europe/Prague': inc },
      k: { pages: 'index', hours: 'h03', refs: 'direct', devices: 'phone', apps: 'browser', langs: 'cs', regions: 'Europe/Prague' } })));
  await t('second page view adds one', () => assertSucceeds(set(guest, 'statsDays', day, { views: inc, pages: { party: inc }, hours: { h03: inc }, k: { pages: 'party', hours: 'h03' } })));
  await t('match and game counters', () => assertSucceeds(set(guest, 'statsDays', day, { matches: inc, wins: inc, games: { durak: inc }, k: { games: 'durak' } })));
  await t('game start counter', () => assertSucceeds(set(guest, 'statsDays', day, { starts: { solitaire: inc }, k: { starts: 'solitaire' } })));
  await t('cannot add more than one', () => assertFails(set(guest, 'statsDays', day, { views: F.increment(5) })));
  await t('cannot reset a counter', () => assertFails(set(guest, 'statsDays', day, { views: 0 })));
  await t('cannot bump two pages at once', () => assertFails(set(guest, 'statsDays', day, { pages: { index: inc, poker: inc }, k: { pages: 'poker' } })));
  await t('cannot overwrite a page count', () => assertFails(set(guest, 'statsDays', day, { pages: { index: 99 }, k: { pages: 'index' } })));
  await t('map change must be named in k', () => assertFails(set(guest, 'statsDays', day, { pages: { poker: inc }, k: { pages: 'index' } })));
  await t('stale k entries do not block', () => assertSucceeds(set(guest, 'statsDays', day, { views: inc, pages: { poker: inc }, k: { pages: 'poker' } })));
  await t('k cannot hold unknown maps', () => assertFails(set(guest, 'statsDays', day, { views: inc, k: { evil: 'x' } })));
  await t('cannot add unknown fields', () => assertFails(set(guest, 'statsDays', day, { views: inc, evil: 'x' })));
  await t('cannot use bad map keys', () => assertFails(set(guest, 'statsDays', day, { pages: { 'a b<script>': inc }, k: { pages: 'a b<script>' } })));
  await t('cannot write an old day', () => assertFails(set(guest, 'statsDays', old, { views: inc })));
  await t('cannot write a bad day id', () => assertFails(set(guest, 'statsDays', 'hello', { views: inc })));
  await t('guest cannot read days', () => assertFails(F.getDoc(F.doc(guest, 'statsDays', day))));
  await t('player cannot list days', () => assertFails(F.getDocs(F.collection(player, 'statsDays'))));
  await t('admin reads days', async () => {
    const d = (await assertSucceeds(F.getDoc(F.doc(admin, 'statsDays', day)))).data();
    assert.strictEqual(d.views, 3); assert.strictEqual(d.pages.index, 1); assert.strictEqual(d.pages.poker, 1); assert.strictEqual(d.pages.party, 1); assert.strictEqual(d.hours.h03, 2);
  });
  await t('admin cannot delete days', () => assertFails(F.deleteDoc(F.doc(admin, 'statsDays', day))));

  await t('a full first-of-day write on a busy day stays inside the rules limit', async () => {
    const busy = '2099-01-01'; const big = n => Object.fromEntries(Array.from({ length: n }, (_, i) => ['k' + i, i + 1]));
    const tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
    await env.withSecurityRulesDisabled(c => F.setDoc(F.doc(c.firestore(), 'statsDays', tomorrow), {
      views: 5000, visits: 900, visitors: 700, newVisitors: 100, matches: 3000, wins: 1500,
      pages: big(20), hours: big(24), refs: big(40), devices: big(3), apps: big(2), langs: big(30), regions: big(190), games: big(30), starts: big(30),
      k: { pages: 'k1' } }));
    await assertSucceeds(set(guest, 'statsDays', tomorrow, { views: inc, visits: inc, visitors: inc, newVisitors: inc,
      pages: { k3: inc }, hours: { k5: inc }, refs: { k7: inc }, devices: { k1: inc }, apps: { k0: inc }, langs: { k9: inc }, regions: { 'Pacific/Auckland': inc },
      k: { pages: 'k3', hours: 'k5', refs: 'k7', devices: 'k1', apps: 'k0', langs: 'k9', regions: 'Pacific/Auckland' } }));
    await assertFails(set(guest, 'statsDays', tomorrow, { regions: { 'Too/Many1': inc, x: 1 }, k: { regions: 'Too/Many1' } }));
    void busy;
  });
  await t('new visitor needs first', () => assertFails(set(guest, 'statsVisitors', vid, visitor({ views: inc }))));
  await t('new visitor created', () => assertSucceeds(set(guest, 'statsVisitors', vid, visitor({ first: F.serverTimestamp(), views: inc, visits: inc, days: inc }))));
  await t('heartbeat update', () => assertSucceeds(set(guest, 'statsVisitors', vid, visitor({ playing: 'solitaire' }))));
  await t('page view update', () => assertSucceeds(set(guest, 'statsVisitors', vid, visitor({ views: inc, matches: inc }))));
  await t('first cannot change', () => assertFails(set(guest, 'statsVisitors', vid, visitor({ first: F.serverTimestamp() }))));
  await t('views step only by one', () => assertFails(set(guest, 'statsVisitors', vid, visitor({ views: F.increment(3) }))));
  await t('seen must be server time', () => assertFails(set(guest, 'statsVisitors', vid, visitor({ seen: new Date(0) }))));
  await t('name length limit', () => assertFails(set(guest, 'statsVisitors', vid, visitor({ name: 'x'.repeat(25) }))));
  await t('coins must be a whole number', () => assertFails(set(guest, 'statsVisitors', vid, visitor({ coins: -1 }))));
  await t('device must be known', () => assertFails(set(guest, 'statsVisitors', vid, visitor({ device: 'fridge' }))));
  await t('no extra fields like email', () => assertFails(set(guest, 'statsVisitors', vid, visitor({ email: 'a@b.c' }))));
  await t('bad visitor id', () => assertFails(set(guest, 'statsVisitors', 'UPPER', visitor({ first: F.serverTimestamp() }))));
  await t('guest cannot read visitors', () => assertFails(F.getDoc(F.doc(guest, 'statsVisitors', vid))));
  await t('admin lists and counts visitors', async () => {
    const q = F.query(F.collection(admin, 'statsVisitors'), F.orderBy('seen', 'desc'), F.limit(10));
    const s = await assertSucceeds(F.getDocs(q));
    assert.strictEqual(s.size, 1); const d = s.docs[0].data();
    assert.strictEqual(d.views, 2); assert.strictEqual(d.matches, 1); assert.strictEqual(d.name, 'Ann');
    const c = await assertSucceeds(F.getCountFromServer(F.collection(admin, 'statsVisitors')));
    assert.strictEqual(c.data().count, 1);
  });
  await t('admin counts accounts', async () => {
    await env.withSecurityRulesDisabled(c => F.setDoc(F.doc(c.firestore(), 'players', 'p1'), { version: 1, items: [] }));
    const c = await assertSucceeds(F.getCountFromServer(F.collection(admin, 'players')));
    assert.strictEqual(c.data().count, 1);
  });
  await t('players still cannot list accounts', () => assertFails(F.getDocs(F.collection(player, 'players'))));
  await t('admin deletes a visitor', () => assertSucceeds(F.deleteDoc(F.doc(admin, 'statsVisitors', vid))));
  await env.cleanup();
  console.log(`\n${n} stats rules checks passed`);
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });

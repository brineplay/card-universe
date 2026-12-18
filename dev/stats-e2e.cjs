// Statistics end-to-end test: real pages, real Firebase SDK, local Firebase emulators.
// Two players browse and play, then the admin opens the Statistics page.
// Run from dev/ (needs `npm install` and `npm run serve:stats`, a static server on http://127.0.0.1:8090):
//   npx firebase-tools emulators:exec --only firestore,auth --project demo-cu "node stats-e2e.cjs"
// Firebase SDK files come from node_modules/firebase (no outside network); the emulators come from firebase.json.
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8090';
const FB = path.dirname(require.resolve('firebase/package.json'));
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const PROJECT = 'demo-cu';
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitFor(fn, ms = 20000) { const t = Date.now(); while (Date.now() - t < ms) { const v = await fn().catch(() => null); if (v) return v; await sleep(250); } throw new Error('timeout waiting'); }

const config = `window.CARD_UNIVERSE_FIREBASE={apiKey:'demo-key',authDomain:'${PROJECT}.firebaseapp.com',projectId:'${PROJECT}',appId:'1:1:web:1'};`;
// Point the game's own Firebase setup at the emulators without changing game code.
const wrappers = {
  'firebase-firestore.js': `import * as F from './firebase-firestore.real.js';export * from './firebase-firestore.real.js';
    export function getFirestore(app){const db=F.getFirestore(app);if(!db.__emu){db.__emu=1;F.connectFirestoreEmulator(db,'127.0.0.1',8080)}return db}`,
  'firebase-auth.js': `import * as A from './firebase-auth.real.js';export * from './firebase-auth.real.js';
    export function initializeAuth(app,o){const a=A.initializeAuth(app,o);A.connectAuthEmulator(a,'http://127.0.0.1:9099',{disableWarnings:true});return a}`,
};
async function newPage(browser, label, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 }, ...opts });
  await ctx.route('**/*', route => {
    const u = route.request().url();
    const m = u.match(/^https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/(firebase-[a-z-]+?)(\.real)?\.js$/);
    if (m) {
      const name = m[1] + '.js';
      // One module instance per file: make every internal import use the game's SDK URL version.
      const body = (!m[2] && wrappers[name] ? wrappers[name] : fs.readFileSync(path.join(FB, name), 'utf8'))
        .replace(/https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\//g, 'https://www.gstatic.com/firebasejs/12.0.0/');
      return route.fulfill({ status: 200, contentType: 'application/javascript', body });
    }
    if (u.includes('/account-config.js')) return route.fulfill({ status: 200, contentType: 'application/javascript', body: config });
    if (u.startsWith(BASE) || u.startsWith('http://127.0.0.1:') || u.startsWith('data:') || u.startsWith('blob:')) return route.continue();
    return route.abort();
  });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(label + ' pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/net::|Failed to load resource|PERMISSION_DENIED|offline/i.test(m.text())) page.errors.push(label + ' console: ' + m.text()); });
  return page;
}
async function emulator(pathname, body) {
  const r = await fetch('http://127.0.0.1:9099' + pathname, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer owner' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(pathname + ' ' + r.status + ' ' + await r.text());
  return r.json();
}
async function adminRead(col, id) {
  const r = await fetch(`http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents/${col}/${id}`, { headers: { authorization: 'Bearer owner' } });
  return r.ok ? r.json() : null;
}
const num = f => f ? Number(f.integerValue ?? 0) : 0;

(async () => {
  // Start from empty emulators (the rules test may have run first).
  await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  const browser = await chromium.launch();
  const errors = [];
  const day = new Date().toISOString().slice(0, 10);

  // Player 1: desktop, English, Prague. Home, then Solitaire (counts as playing).
  const p1 = await newPage(browser, 'p1', { timezoneId: 'Europe/Prague', locale: 'en-US' });
  await p1.addInitScript(() => { if (!localStorage.getItem('cu-profile')) localStorage.setItem('cu-profile', JSON.stringify({ name: 'Anna' })) });
  await p1.goto(BASE + '/index.html');
  const vid1 = await waitFor(() => p1.evaluate(() => window.CUStats?.visitor));
  await waitFor(async () => num((await adminRead('statsVisitors', vid1))?.fields?.views));
  await p1.goto(BASE + '/solitaire.html');
  await waitFor(async () => (await adminRead('statsVisitors', vid1))?.fields?.playing?.stringValue === 'solitaire');
  console.log('ok player 1 visits Home then Solitaire and shows as playing');

  // Player 2: phone, Czech, Tokyo time zone. Library, then finishes a match through the economy.
  const p2 = await newPage(browser, 'p2', { ...require('playwright').devices['Pixel 7'], timezoneId: 'Asia/Tokyo', locale: 'cs-CZ' });
  await p2.goto(BASE + '/library.html');
  const vid2 = await waitFor(() => p2.evaluate(() => window.CUStats?.visitor));
  await waitFor(async () => num((await adminRead('statsVisitors', vid2))?.fields?.views));
  await p2.evaluate(() => window.CUEconomy.record('durak-transfer', true, 'e2e-' + Date.now()));
  await waitFor(async () => num((await adminRead('statsVisitors', vid2))?.fields?.matches) === 1);
  const v2 = (await adminRead('statsVisitors', vid2)).fields;
  assert.strictEqual(v2.device.stringValue, 'phone'); assert.strictEqual(v2.tz.stringValue, 'Asia/Tokyo');
  assert.ok(num(v2.coins) >= 25, 'coins reported');
  console.log('ok player 2 on a phone in Tokyo finishes a Durak match');

  const d = (await waitFor(async () => { const x = await adminRead('statsDays', day); return num(x?.fields?.matches) ? x : null })).fields;
  const map = k => Object.fromEntries(Object.entries(d[k]?.mapValue?.fields || {}).map(([a, b]) => [a, num(b)]));
  assert.strictEqual(num(d.views), 3, 'three page views'); assert.strictEqual(num(d.visitors), 2); assert.strictEqual(num(d.newVisitors), 2);
  assert.deepStrictEqual(map('pages'), { index: 1, solitaire: 1, library: 1 });
  assert.deepStrictEqual(map('games'), { durak: 1 }); assert.deepStrictEqual(map('devices'), { desktop: 1, phone: 1 });
  assert.deepStrictEqual(map('regions'), { 'Europe/Prague': 1, 'Asia/Tokyo': 1 });
  assert.strictEqual(map('starts').solitaire, 1);
  console.log('ok day counters: views, visitors, pages, games, devices, regions, starts');

  // Opt-out in Settings stops counting.
  const p3 = await newPage(browser, 'p3');
  await p3.goto(BASE + '/settings.html');
  await waitFor(() => p3.evaluate(() => document.getElementById('cuStatsToggle')?.textContent === 'On'));
  await p3.click('#cuStatsToggle');
  assert.strictEqual(await p3.textContent('#cuStatsToggle'), 'Off');
  await sleep(1500);
  const before = num((await adminRead('statsDays', day)).fields.views);
  await p3.goto(BASE + '/index.html'); await sleep(2500);
  assert.strictEqual(num((await adminRead('statsDays', day)).fields.views), before, 'opted-out view not counted');
  assert.strictEqual(await p3.evaluate(() => window.CUStats.visitor), null);
  console.log('ok opting out in Settings stops counting');

  // Admin: a verified account with the admin email opens Statistics.
  const user = await emulator(`/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key`, { email: 'brineplaychannel@gmail.com', password: 'secret123', returnSecureToken: true });
  await emulator(`/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:update`, { localId: user.localId, emailVerified: true });
  for (const [vp, name] of [[{ width: 1200, height: 900 }, 'desktop'], [{ width: 390, height: 844 }, 'phone']]) {
    const admin = await newPage(browser, 'admin-' + name, { viewport: vp, deviceScaleFactor: 2, timezoneId: 'Europe/Prague' });
    await admin.goto(BASE + '/stats.html');
    await admin.evaluate(async () => { const s = await CUCloud.connection; await s.A.signInWithEmailAndPassword(s.auth, 'brineplaychannel@gmail.com', 'secret123') });
    await waitFor(() => admin.evaluate(() => !document.getElementById('controls').hidden && document.getElementById('tVisitors').textContent !== '—'));
    await waitFor(() => admin.evaluate(() => document.getElementById('liveOnline').textContent !== '—'));
    const got = await admin.evaluate(() => Object.fromEntries(['liveOnline', 'livePlaying', 'tVisitors', 'tAccounts', 'rViews', 'rMatches'].map(i => [i, document.getElementById(i).textContent])));
    if (name === 'desktop') {
      assert.ok(Number(got.liveOnline) >= 2, 'two players online: ' + JSON.stringify(got));
      assert.strictEqual(got.livePlaying, '1', 'one player in Solitaire');
      assert.ok(Number(got.tVisitors) >= 2);
      const live = await admin.$$eval('#liveTable tbody tr', rows => rows.map(r => r.innerText));
      assert.ok(live.some(r => r.includes('Anna') && r.includes('Solitaire') && r.includes('Prague')), 'Anna playing Solitaire in Prague: ' + live.join(' | '));
      assert.ok(live.some(r => r.includes('Tokyo')), 'Tokyo player listed');
      const bars = await admin.$$eval('#bRegions .st-bar', r => r.map(x => x.innerText));
      assert.ok(bars.some(b => b.includes('Tokyo')));
      // Chart tooltip on hover.
      const hits = await admin.$$('#chart rect.hit');
      await hits[hits.length - 1].hover();
      assert.ok(!(await admin.$eval('#tip', t => t.hidden)), 'tooltip shows');
      console.log('ok admin sees live players, totals, regions and chart tooltip', JSON.stringify(got));
      await admin.mouse.move(0, 0);
      const ov = await admin.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
      assert.ok(!ov, 'no horizontal overflow on desktop');
    } else {
      const ov = await admin.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
      assert.ok(!ov, 'no horizontal overflow on phone');
      console.log('ok phone layout has no horizontal overflow');
    }
    await admin.screenshot({ path: path.join(OUT, `stats-${name}.png`), fullPage: true });
    errors.push(...admin.errors);
  }

  // A signed-in player who is not the admin is turned away.
  const other = await emulator(`/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key`, { email: 'someone@example.com', password: 'secret123', returnSecureToken: true });
  await emulator(`/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:update`, { localId: other.localId, emailVerified: true });
  const intruder = await newPage(browser, 'intruder');
  await intruder.goto(BASE + '/stats.html');
  await intruder.evaluate(async () => { const s = await CUCloud.connection; await s.A.signInWithEmailAndPassword(s.auth, 'someone@example.com', 'secret123') });
  await waitFor(() => intruder.evaluate(() => document.getElementById('gateTitle').textContent === 'Access denied'));
  assert.ok(await intruder.evaluate(() => document.getElementById('controls').hidden));
  console.log('ok a non-admin account sees Access denied');

  errors.push(...p1.errors, ...p2.errors, ...p3.errors, ...intruder.errors);
  await browser.close();
  if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
  console.log('\nstats end-to-end passed');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });

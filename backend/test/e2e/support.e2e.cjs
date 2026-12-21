'use strict';
// 7.4 Help & feedback and What's new, end to end in headless Chromium against a
// local API and a fresh database: a guest sends a bug report from a phone, an
// administrator answers it in admin.html, the guest gets the note on Home,
// reads the reply and answers; a signed-in player sends feedback in German;
// the "new in this version" note shows once after an update and opens What's
// new. Set SUPPORT_SHOTS=<dir> to keep phone and desktop screenshots.
// Run: npm run test:e2e
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');
const { freshDatabase, startApi, verifiedUser, adminQuery } = require('../helpers');

const SITE_SRC = path.join(__dirname, '../../..');
const SHOTS = process.env.SUPPORT_SHOTS || '';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain', '.woff2': 'font/woff2' };
let database, api, site, siteUrl, browser, dir;
const phone = { width: 390, height: 844 }, desktop = { width: 1366, height: 900 };

test.before(async () => {
  database = await freshDatabase();
  const port = await new Promise(r => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
  siteUrl = `http://127.0.0.1:${port}/`;
  api = await startApi(database, { env: { ALLOWED_ORIGINS: siteUrl.slice(0, -1), SITE_URL: siteUrl } });
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cu-support-site-'));
  for (const f of fs.readdirSync(SITE_SRC)) if (f !== 'backend' && f !== 'dev' && !f.startsWith('.')) fs.cpSync(path.join(SITE_SRC, f), path.join(dir, f), { recursive: true });
  fs.writeFileSync(path.join(dir, 'account-config.js'), `window.CARD_UNIVERSE_API={"url":${JSON.stringify(api.base)}};`);
  await new Promise(r => { site = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = path.join(dir, p.endsWith('/') ? p + 'index.html' : p);
    if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  }).listen(port, '127.0.0.1', r); });
  browser = await chromium.launch();
});
test.after(async () => {
  await browser?.close();
  await new Promise(r => site.close(r));
  await api.close();
  await database.drop();
  fs.rmSync(dir, { recursive: true, force: true });
});

// A device: optional signed-in session and starting localStorage. The app tour
// is marked as seen so it does not cover the page.
async function device(viewport, { session = null, storage = {} } = {}) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport, deviceScaleFactor: 1, hasTouch: viewport.width < 600, isMobile: viewport.width < 600 });
  const init = { 'cu-app-tour-v1': JSON.stringify({ v: 1, done: '2026-12-01T00:00:00Z' }), ...storage, ...(session ? { 'cu-auth-session-v1': JSON.stringify(session) } : {}) };
  await ctx.addInitScript(items => { if (!sessionStorage.getItem('cu-test-init')) { sessionStorage.setItem('cu-test-init', '1'); for (const [k, v] of Object.entries(items)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); } }, init);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  return { ctx, page, errors };
}
const shot = async (page, name, full = false) => { if (SHOTS) { await page.waitForTimeout(400); fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: full }); } };
// Selects are shown through the app's own picker (polish.js); the native one stays in sync.
const pick = (page, sel, value) => page.evaluate(([s, v]) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, value]);
const latest = () => { const w = {}; new Function('window', fs.readFileSync(path.join(SITE_SRC, 'whats-new-latest.js'), 'utf8'))(w); return w.CU_UPDATE_LATEST; };

test('guest bug report, admin reply, reply note on Home, follow-up; signed-in feedback; What’s new note once', async () => {
  const boss = await verifiedUser(api, 'boss.support@example.test');
  await adminQuery(database.adminUrl, 'insert into cu.admins(email) values ($1) on conflict do nothing', ['boss.support@example.test']);
  const ann = await verifiedUser(api, 'ann.support@example.test');
  const v = latest().v;

  // ---- a guest on a phone, coming from a party room --------------------------------
  const G = await device(phone, { storage: { 'cu-whats-new-seen': v } });
  await G.page.goto(siteUrl + 'party.html');
  await G.page.evaluate(() => { location.href = 'support.html'; });
  await G.page.waitForURL(/support\.html$/);
  await G.page.waitForSelector('#spInfo div');
  const infoText = await G.page.textContent('#spInfo');
  assert.match(infoText, /party\.html/, 'the page the player came from');
  assert.match(infoText, /Phone/);
  // Client checks before anything is sent.
  await G.page.fill('#spText', 'Froze.');
  await G.page.click('#spSend');
  assert.match(await G.page.textContent('#spStatus'), /Choose what it is about/);
  await pick(G.page, '#spCategory', 'games');
  await G.page.click('#spSend');
  assert.match(await G.page.textContent('#spStatus'), /at least 10/);
  await G.page.fill('#spText', 'In Hearts with 3 bots the game froze after I passed three cards. The Pass button stayed grey.');
  await shot(G.page, 'support-form-phone', true);
  // The draft survives a reload.
  await G.page.waitForTimeout(400);
  await G.page.reload();
  assert.match(await G.page.inputValue('#spText'), /Pass button stayed grey/);
  assert.equal(await G.page.$eval('#spCategory', e => e.value), 'games');
  await G.page.click('#spSend');
  await G.page.waitForFunction(() => document.getElementById('spStatus').dataset.kind === 'ok');
  assert.equal(await G.page.inputValue('#spText'), '');
  assert.equal(await G.page.evaluate(() => localStorage.getItem('cu-support-draft')), null);
  const stored = (await adminQuery(database.adminUrl, 'select uid, device, info from cu.support_reports')).rows;
  assert.equal(stored.length, 1); assert.equal(stored[0].uid, null); assert.equal(stored[0].info.page, 'party.html');
  await G.page.click('#spTabMine');
  await G.page.waitForSelector('.sp-report');
  assert.match(await G.page.textContent('.sp-report .sp-chip'), /Waiting for the team/);
  await shot(G.page, 'support-mine-waiting-phone');

  // ---- the administrator answers in admin.html ---------------------------------------
  const A = await device(desktop, { session: boss });
  await A.page.goto(siteUrl + 'admin.html');
  await A.page.waitForSelector('#supportAdmin:not([hidden]) .sa-item');
  assert.match(await A.page.textContent('#supportAdmin .sa-item'), /Hearts with 3 bots/);
  assert.match(await A.page.textContent('#supportAdmin .sa-item'), /Guest/);
  assert.equal(await A.page.textContent('#supportWaiting'), '1');
  await A.page.fill('#supportAdmin .sa-reply textarea', 'Thanks for the clear report! We found it and the fix ships in the next update.');
  await A.page.click('#supportAdmin .sa-reply [data-act=reply]');
  await A.page.waitForFunction(() => /Reply sent/.test(document.getElementById('supportNote').textContent));
  await A.page.click('#supportAdmin [data-view=answered]');
  await A.page.waitForSelector('#supportAdmin .sa-item .sa-thread li.team');
  await A.page.evaluate(() => document.getElementById('supportAdmin').scrollIntoView());
  await shot(A.page, 'admin-support-desktop');

  // ---- the guest opens Home: a note says the team replied ----------------------------
  await G.page.evaluate(() => { const c = JSON.parse(localStorage.getItem('cu-support-unread')); c.at = 0; localStorage.setItem('cu-support-unread', JSON.stringify(c)); });
  await G.page.goto(siteUrl + 'index.html');
  await G.page.waitForSelector('.cu-help-note[data-kind=reply]', { timeout: 15000 });
  assert.match(await G.page.textContent('.cu-help-note'), /The team replied to your report/);
  await shot(G.page, 'home-reply-note-phone');
  // The Menu sheet shows the same count on Help & feedback.
  await G.page.click('#cuBottomNav [data-tab=menu]');
  await G.page.waitForSelector('.cu-menu-tile[href="support.html"] .cu-menu-badge');
  await G.page.click('#cuBottomNav [data-tab=menu]');
  await G.page.waitForSelector('.cu-menu-tile[href="support.html"]', { state: 'hidden' });
  await G.page.click('.cu-help-note .go');
  await G.page.waitForURL(/support\.html#mine$/);
  await G.page.waitForSelector('.sp-report.unread');
  assert.match(await G.page.textContent('.sp-report .sp-chip'), /New reply/);
  await G.page.click('.sp-report-head');
  await G.page.waitForSelector('.sp-msg.team');
  assert.match(await G.page.textContent('.sp-msg.team'), /fix ships in the next update/);
  await G.page.waitForFunction(() => !document.querySelector('.sp-report.unread'));
  await G.page.waitForFunction(() => JSON.parse(localStorage.getItem('cu-support-unread')).n === 0);
  assert.equal((await adminQuery(database.adminUrl, 'select player_unread from cu.support_reports')).rows[0].player_unread, false);
  // (A player's messages are at least 5 seconds apart; the report was sent a moment ago.)
  await adminQuery(database.adminUrl, "update cu.support_messages set at = at - interval '10 seconds'");
  await G.page.fill('.sp-reply textarea', 'Great, thank you! It happened twice today.');
  await G.page.click('.sp-reply button[type=submit]');
  await G.page.waitForSelector('.sp-msg.me:nth-child(3)', { timeout: 8000 }).catch(async e => { throw new Error('reply not shown: ' + (await G.page.textContent('#spList')).replace(/\s+/g, ' ')); });
  assert.match(await G.page.textContent('.sp-report .sp-chip'), /Waiting for the team/);
  await shot(G.page, 'support-conversation-phone', true);
  // Another device (another guest) sees none of it.
  const O = await device(phone);
  await O.page.goto(siteUrl + 'support.html#mine');
  await O.page.waitForSelector('.sp-empty');
  assert.match(await O.page.textContent('#spList'), /No reports yet/);
  await O.ctx.close();

  // ---- a signed-in player sends feedback in German -------------------------------------
  const P = await device(phone, { session: ann, storage: { 'card-universe-app-language': 'de', 'cu-whats-new-seen': v } });
  await P.page.goto(siteUrl + 'settings.html');
  await P.page.waitForSelector('#cuSupportRow');
  assert.equal(await P.page.getAttribute('a[href="whats-new.html"].cu-setting-row', 'href'), 'whats-new.html');
  await P.page.click('#cuSupportRow');
  await P.page.waitForSelector('#spForm');
  await P.page.waitForFunction(() => document.querySelector('h1').textContent.trim() === 'Hilfe & Feedback');
  await P.page.click('label.sp-kind:has(input[value=feedback])');
  await pick(P.page, '#spCategory', 'coach');
  await P.page.fill('#spText', 'Bitte mehr Bridge-Lektionen mit Coach Max, die sind super!');
  await P.page.click('#spSend');
  await P.page.waitForFunction(() => document.getElementById('spStatus').dataset.kind === 'ok');
  await shot(P.page, 'support-sent-de-phone');
  const mine = (await adminQuery(database.adminUrl, "select uid, device, kind, info from cu.support_reports where kind = 'feedback'")).rows[0];
  assert.ok(mine.uid); assert.equal(mine.device, null); assert.equal(mine.info.lang, 'de');
  await P.page.click('#spTabMine');
  await P.page.waitForSelector('.sp-report');
  assert.match(await P.page.textContent('#spWho'), /Konto|account/i);
  // A link that is not ours is refused with the server's reason, translated.
  await P.page.click('#spTabNew');
  await pick(P.page, '#spCategory', 'other');
  await P.page.fill('#spText', 'Free coins at spam-site.xyz for everyone here');
  await P.page.click('#spSend');
  await P.page.waitForFunction(() => document.getElementById('spStatus').dataset.kind === 'error');

  // ---- What's new: the note once after an update, then the page -------------------------
  const U = await device(phone, { storage: { 'cu-whats-new-seen': '7.1.0' } });
  await U.page.goto(siteUrl + 'index.html');
  await U.page.waitForSelector('.cu-help-note[data-kind=update]', { timeout: 15000 });
  const noteText = await U.page.textContent('.cu-help-note');
  assert.ok(noteText.includes('Card Universe ' + v), noteText);
  assert.equal(await U.page.$$eval('.cu-help-note li', l => l.length) > 0, true);
  await shot(U.page, 'home-whats-new-note-phone');
  await U.page.click('.cu-help-note .go');
  await U.page.waitForURL(/whats-new\.html#v/);
  await U.page.waitForSelector('.wn-release[open]');
  assert.equal(await U.page.getAttribute('.wn-release[open]', 'id'), 'v' + v);
  assert.ok(await U.page.$$eval('.wn-release', l => l.length) > 30, 'every release is listed');
  assert.equal(await U.page.$$eval('.wn-body', l => l.some(b => /@|GitHub Pages|firestore\.rules|migration/i.test(b.textContent))), false, 'no install notes or addresses');
  await shot(U.page, 'whats-new-phone');
  await U.page.goto(siteUrl + 'index.html');
  await U.page.waitForTimeout(3500);
  assert.equal(await U.page.$('.cu-help-note'), null, 'only once');
  // A brand-new player gets the app tour, not the note.
  const N = await browser.newContext({ serviceWorkers: 'block', viewport: phone });
  const np = await N.newPage();
  await np.goto(siteUrl + 'index.html');
  await np.waitForTimeout(3000);
  assert.equal(await np.$('.cu-help-note[data-kind=update]'), null);
  assert.equal(await np.evaluate(() => localStorage.getItem('cu-whats-new-seen')), v);
  await N.close();

  // Desktop What's new and support pages.
  const D = await device(desktop);
  await D.page.goto(siteUrl + 'whats-new.html');
  await D.page.waitForSelector('.wn-release[open]');
  await shot(D.page, 'whats-new-desktop');
  await D.page.goto(siteUrl + 'support.html');
  await D.page.waitForSelector('#spInfo div');
  await shot(D.page, 'support-desktop');

  for (const x of [G, A, P, U, D]) { assert.deepEqual(x.errors, [], 'no page errors'); await x.ctx.close(); }
});

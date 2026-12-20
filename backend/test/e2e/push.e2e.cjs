'use strict';
// 7.2 notifications, end to end in headless Chromium against a local API and a
// fresh database: Settings → Notifications (turn on, per-type switches, test
// notification), the friendly prompt on Home, the iPhone "Add to Home Screen"
// version, a guest's Settings, and a message notification opening the conversation.
// Headless Chromium has no push service, so the page gets a stand-in PushManager;
// everything after it (the API, the database, the worker) is real.
// Set PUSH_SHOTS=<dir> to keep phone screenshots. Run: npm run test:e2e
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');
const { freshDatabase, startApi, verifiedUser, adminQuery } = require('../helpers');

const SITE_SRC = path.join(__dirname, '../../..');
const SHOTS = process.env.PUSH_SHOTS || '';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain', '.woff2': 'font/woff2' };
const VAPID = { VAPID_PUBLIC_KEY: 'BPublicKeyForTestsOnly_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', VAPID_PRIVATE_KEY: 'private-test-key' };
const PHONE = { width: 390, height: 844 };
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
let database, api, site, siteUrl, browser, dir, sent = [];

test.before(async () => {
  database = await freshDatabase();
  const port = await new Promise(r => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
  siteUrl = `http://127.0.0.1:${port}/`;
  api = await startApi(database, { env: { ALLOWED_ORIGINS: siteUrl.slice(0, -1), SITE_URL: siteUrl, ...VAPID }, pushSender: async (s, payload) => { sent.push({ endpoint: s.endpoint, ...JSON.parse(payload) }); } });
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cu-push-site-'));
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

// A phone with a stand-in push service. `permission` is what the browser answers.
async function device({ session = null, name = 'phone', permission = 'granted', ios = false, lang = null, seenDaysAgo = 0 } = {}) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: PHONE, deviceScaleFactor: SHOTS ? 2 : 1, ...(ios ? { userAgent: IPHONE_UA, isMobile: true, hasTouch: true } : {}) });
  await ctx.addInitScript(({ session, name, permission, ios, lang, seenDaysAgo }) => {
    if (session && !localStorage.getItem('cu-auth-session-v1')) localStorage.setItem('cu-auth-session-v1', session);
    if (lang && !localStorage.getItem('card-universe-app-language')) { localStorage.setItem('card-universe-app-language', lang); }
    if (!localStorage.getItem('cu-economy-v1')) localStorage.setItem('cu-economy-v1', JSON.stringify({ version: 1, coins: 300, owned: [], tour: { done: '2026-12-01' } }));
    if (seenDaysAgo && !localStorage.getItem('cu-notify-ask')) localStorage.setItem('cu-notify-ask', JSON.stringify({ first: Date.now() - seenDaysAgo * 86400000 }));
    if (ios) { delete window.PushManager; return; }
    const KEY = 'test-push-sub';
    const make = () => ({ endpoint: 'https://push.example.test/' + name, toJSON() { return { endpoint: this.endpoint, keys: { p256dh: 'p256dh-key-of-device-' + name + '-xxxxxxxx', auth: 'auth-secret-' + name } }; }, async unsubscribe() { localStorage.removeItem(KEY); return true; } });
    const pm = { async getSubscription() { return localStorage.getItem(KEY) ? make() : null; }, async subscribe() { localStorage.setItem(KEY, '1'); return make(); } };
    window.PushManager = window.PushManager || function () {};
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { ready: Promise.resolve({ pushManager: pm }), register: async () => ({}), addEventListener() {}, getRegistrations: async () => [], controller: null } });
    let perm = localStorage.getItem('test-perm') || 'default';
    window.Notification = class { static get permission() { return perm; } static async requestPermission() { perm = permission; localStorage.setItem('test-perm', perm); return perm; } };
  }, { session: session && JSON.stringify(session), name, permission, ios, lang, seenDaysAgo });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  return { ctx, page, errors };
}
const shot = async (page, name, full = false) => { if (SHOTS) { await page.waitForTimeout(500); fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: full }); } };
const row = async endpoint => (await adminQuery(database.adminUrl, 'select uid, lang, daily, weekend, topics from cu.push_subscriptions where endpoint = $1', [endpoint])).rows[0];
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return v; await new Promise(r => setTimeout(r, 150)); } };

test('Settings: turn notifications on, choose types, send a test; guest and blocked states', async () => {
  const amy = await verifiedUser(api, 'push-e2e-amy@example.test');
  const A = await device({ session: amy, name: 'amy' });
  await A.page.goto(siteUrl + 'settings.html');
  await A.page.waitForSelector('#cuReminders:not([hidden]) [data-all]');
  await A.page.waitForSelector('#cuReminders [data-k=messages]');
  assert.equal(await A.page.locator('#cuReminders [aria-pressed=true]').count(), 0, 'all off at first');
  await shot(A.page, 'settings-off-phone', true);
  await A.page.click('#cuReminders [data-all]');
  await A.page.waitForSelector('#cuReminders [data-test]');
  let r = await until(() => row('https://push.example.test/amy'));
  assert.ok(r && r.uid, 'linked to the account');
  assert.deepEqual(r.topics, ['challenges', 'club', 'friends', 'messages', 'quests', 'season']);
  assert.equal(r.daily, true); assert.equal(r.weekend, true);
  await shot(A.page, 'settings-on-phone', true);
  // Messages off: only that type changes.
  await A.page.click('#cuReminders [data-k=messages]');
  await A.page.waitForSelector('#cuReminders [data-k=messages][aria-pressed=false]:not([disabled])');
  r = await until(async () => { const x = await row('https://push.example.test/amy'); return x && !x.topics.includes('messages') && x; });
  assert.deepEqual(r.topics, ['challenges', 'club', 'friends', 'quests', 'season']);
  // The test button sends one notification to this device.
  sent = [];
  await A.page.click('#cuReminders [data-test]');
  await A.page.waitForSelector('#cuReminders .cu-reminder-note');
  assert.deepEqual(sent.map(m => [m.endpoint, m.notification.tag]), [['https://push.example.test/amy', 'cu-test']]);
  assert.equal(sent[0].title, 'Notifications are on');
  await A.page.click('#cuReminders [data-test]');
  await A.page.waitForFunction(() => /Wait a minute/.test(document.querySelector('#cuReminders .cu-reminder-note')?.textContent || ''));
  assert.deepEqual(A.errors, []);
  await A.ctx.close();

  // A guest sees a sign-in row instead of the people switches.
  const G = await device({ name: 'guest' });
  await G.page.goto(siteUrl + 'settings.html');
  await G.page.waitForSelector('#cuReminders:not([hidden]) a[href="account.html"]');
  assert.equal(await G.page.locator('#cuReminders [data-k=messages]').count(), 0);
  await shot(G.page, 'settings-guest-phone', true);
  await G.page.click('#cuReminders [data-all]');
  await G.page.waitForSelector('#cuReminders [data-test]');
  r = await until(() => row('https://push.example.test/guest'));
  assert.equal(r.uid, null); assert.deepEqual(r.topics, ['quests', 'season']);
  await G.ctx.close();

  // Blocked in the browser: the switches explain how to allow them.
  const B = await device({ name: 'blocked', permission: 'denied' });
  await B.page.goto(siteUrl + 'settings.html');
  await B.page.waitForSelector('#cuReminders [data-all]');
  await B.page.click('#cuReminders [data-all]');
  await B.page.waitForFunction(() => /blocked/.test(document.querySelector('#cuReminders .cu-reminder-note')?.textContent || ''));
  assert.equal(await row('https://push.example.test/blocked'), undefined);
  await B.ctx.close();
});

test('the friendly prompt on Home, in German; and the iPhone version', async () => {
  const bo = await verifiedUser(api, 'push-e2e-bo@example.test');
  const P = await device({ session: bo, name: 'bo', lang: 'de', seenDaysAgo: 2 });
  await P.page.goto(siteUrl + 'index.html');
  await P.page.waitForSelector('.cu-notify-ask [data-ok]', { timeout: 15000 });
  await P.page.waitForFunction(() => /Verpasse nichts/.test(document.querySelector('.cu-notify-ask h2')?.textContent || ''));
  await shot(P.page, 'prompt-de-phone');
  await P.page.click('.cu-notify-ask [data-ok]');
  await P.page.waitForSelector('.cu-notify-ask', { state: 'detached' });
  const r = await until(() => row('https://push.example.test/bo'));
  assert.equal(r.lang, 'de'); assert.ok(r.uid); assert.equal(r.topics.length, 6);
  // Not asked again once on.
  await P.page.reload();
  await P.page.waitForTimeout(7500);
  assert.equal(await P.page.locator('.cu-notify-ask').count(), 0);
  assert.deepEqual(P.errors, []);
  await P.ctx.close();

  // "Not now" waits two weeks.
  const N = await device({ session: bo, name: 'bo-later', seenDaysAgo: 2 });
  await N.page.goto(siteUrl + 'index.html');
  await N.page.waitForSelector('.cu-notify-ask [data-later]', { timeout: 15000 });
  await shot(N.page, 'prompt-en-phone');
  await N.page.click('.cu-notify-ask [data-later]');
  await N.page.reload();
  await N.page.waitForTimeout(7500);
  assert.equal(await N.page.locator('.cu-notify-ask').count(), 0);
  await N.ctx.close();

  // iPhone in Safari (not on the Home Screen): how to add it.
  const I = await device({ name: 'iphone', ios: true, seenDaysAgo: 2 });
  await I.page.goto(siteUrl + 'index.html');
  await I.page.waitForSelector('.cu-notify-ask [data-ok]', { timeout: 15000 });
  assert.match(await I.page.textContent('.cu-notify-ask'), /Add to Home Screen/);
  await shot(I.page, 'prompt-iphone-phone');
  await I.page.click('.cu-notify-ask [data-ok]');
  await I.page.goto(siteUrl + 'settings.html');
  await I.page.waitForSelector('#cuReminders:not([hidden]) .cu-reminder-note');
  assert.match(await I.page.textContent('#cuReminders .cu-reminder-note'), /Home Screen/);
  await shot(I.page, 'settings-iphone-phone', true);
  await I.ctx.close();
});

test('a message notification opens that conversation', async () => {
  const cy = await verifiedUser(api, 'push-e2e-cy@example.test');
  const dee = await verifiedUser(api, 'push-e2e-dee@example.test');
  const arena = (u, op, data = {}) => api.call('POST', '/v1/arena', { op, data }, u.accessToken);
  await arena(cy, 'init', { name: 'Cy' }); await arena(dee, 'init', { name: 'Dee' });
  const tag = async u => (await api.call('GET', '/v1/arena/me', undefined, u.accessToken)).body.data.tag;
  const [cyTag, deeTag] = [await tag(cy), await tag(dee)];
  await api.call('POST', '/v1/push/subscribe', { subscription: { endpoint: 'https://push.example.test/cy', keys: { p256dh: 'p256dh-key-of-device-cy-xxxxxxxx', auth: 'auth-secret-cy' } }, lang: 'en', tz: 0, topics: ['messages'] }, cy.accessToken);
  assert.equal((await api.call('POST', '/v1/dm/' + cyTag, { text: 'rematch tonight?' }, dee.accessToken)).status, 200);
  await adminQuery(database.adminUrl, 'update cu.push_outbox set due_at = now() where sent_at is null');
  sent = [];
  await api.app.push.social();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].title, 'Dee'); assert.equal(sent[0].body, 'rematch tonight?');
  const url = sent[0].notification.navigate;
  assert.equal(url, siteUrl + 'arena.html?dm=' + deeTag + '#messages');
  const C = await device({ session: cy, name: 'cy' });
  await C.page.goto(url);
  await C.page.waitForSelector('#arDmThread:not([hidden])', { timeout: 15000 });
  await C.page.waitForFunction(() => /rematch tonight/.test(document.getElementById('arDmThread')?.textContent || ''), null, { timeout: 15000 });
  assert.match(await C.page.textContent('#arDmName'), /Dee/);
  assert.equal(new URL(C.page.url()).search, '', 'the link is tidied');
  await shot(C.page, 'message-opened-phone');
  assert.deepEqual(C.errors, []);
  await C.ctx.close();
});

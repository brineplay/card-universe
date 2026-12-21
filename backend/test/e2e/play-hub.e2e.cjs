'use strict';
// 7.4 play hub, end to end: a friend's equipped title and banner show on the
// friends page. Ann and Ben are friends; Ben equips a season title and banner
// (sent with his Arena requests, as arena.js does); Ann's phone shows them on
// Ben's card with the banner's rarity. Run: npm run test:e2e
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');
const { freshDatabase, startApi, verifiedUser, adminQuery } = require('../helpers');

const SITE_SRC = path.join(__dirname, '../../..');
const SHOTS = process.env.SOCIAL_SHOTS || '';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain', '.woff2': 'font/woff2' };
let database, api, site, siteUrl, browser, dir;

test.before(async () => {
  database = await freshDatabase();
  const port = await new Promise(r => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
  siteUrl = `http://127.0.0.1:${port}/`;
  api = await startApi(database, { env: { ALLOWED_ORIGINS: siteUrl.slice(0, -1), SITE_URL: siteUrl }, presenceGrace: 1500 });
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cu-hub-site-'));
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

async function device(session, viewport, name) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport, deviceScaleFactor: 1, isMobile: viewport.width < 500, hasTouch: viewport.width < 500 });
  await ctx.addInitScript(([s, n]) => {
    if (!localStorage.getItem('cu-auth-session-v1')) localStorage.setItem('cu-auth-session-v1', s);
    if (!localStorage.getItem('cu-profile')) localStorage.setItem('cu-profile', JSON.stringify({ name: n }));
  }, [JSON.stringify(session), name]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  return { ctx, page, errors };
}

test('friends page: a friend shows their equipped title and banner (phone)', async () => {
  const ann = await verifiedUser(api, 'ann.hub@example.test');
  const ben = await verifiedUser(api, 'ben.hub@example.test');
  const arena = (s, op, data) => api.call('POST', '/v1/arena', { op, data }, s.accessToken);
  const social = (s, op, data) => api.call('POST', '/v1/social', { op, data }, s.accessToken);
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const calm = async fn => { let r; for (let i = 0; i < 20; i++) { r = await fn(); if (r.status !== 429) break; await pause(200); } return r; };
  assert.equal((await arena(ann, 'init', { name: 'Ann' })).status, 200);
  assert.equal((await arena(ben, 'init', { name: 'Ben' })).status, 200);
  const benTag = (await api.call('GET', '/v1/social/friends', undefined, ben.accessToken)).body.me.tag;
  const annTag = (await api.call('GET', '/v1/social/friends', undefined, ann.accessToken)).body.me.tag;
  assert.equal((await calm(() => social(ann, 'request', { tag: benTag }))).status, 200);
  assert.equal((await calm(() => social(ben, 'answer', { tag: annTag, accept: true }))).status, 200);
  assert.equal((await calm(() => arena(ben, 'init', { name: 'Ben', look: { title: 's3-2', banner: 's3-3' } }))).status, 200);

  const A = await device(ann, { width: 390, height: 844 }, 'Ann');
  await A.page.goto(siteUrl + 'friends.html');
  const card = A.page.locator('#frList .fr-card', { hasText: 'Ben' });
  await card.waitFor({ timeout: 15000 });
  await card.locator('.cu-badge-title .cu-title-chip').waitFor({ timeout: 5000 });
  assert.ok(await card.locator('.cu-badge-banner svg').count() > 0, 'banner art behind the card');
  assert.ok(['common', 'rare', 'epic', 'legendary', 'mythic'].includes(await card.getAttribute('data-banner-rarity')), 'banner rarity');
  assert.match(await card.locator('.cu-badge-title').getAttribute('class'), /cu-badge-title/);
  const overflow = await A.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(overflow <= 1, 'no horizontal overflow on a phone: ' + overflow);
  if (process.env.HUB_SHOTS) await A.page.screenshot({ path: path.join(process.env.HUB_SHOTS, 'friends-badges-phone.png') });

  // Ben takes them off: the card shows neither after a reload.
  assert.equal((await calm(() => arena(ben, 'init', { name: 'Ben', look: null }))).status, 200);
  await A.page.reload();
  await card.waitFor({ timeout: 15000 });
  await A.page.waitForTimeout(300);
  assert.equal(await card.locator('.cu-badge-title, .cu-badge-banner').count(), 0);
  assert.deepEqual(A.errors, []);
  await A.ctx.close();
});

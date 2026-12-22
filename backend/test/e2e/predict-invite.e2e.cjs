'use strict';
// 7.9 predict and win, invite rewards, in headless Chromium against a local API and a fresh database.
// Ann and Ben play a casual Arena match (through the API). Cy, on a phone, finds it in Live with a Predict
// button, picks Ann, and once the match ends sees the result and the coins. Ann opens the Invite tab on
// the Friends page and copies her link; Dan, a brand-new player, opens it and accepts; his Invite tab
// shows the welcome bonus progress; after 5 games Ann's tab shows the reward paid.
// Set PREDICT_SHOTS=<dir> to keep screenshots. Run: npm run test:e2e
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');
const { freshDatabase, startApi, verifiedUser, adminQuery } = require('../helpers');

const SITE_SRC = path.join(__dirname, '../../..');
const SHOTS = process.env.PREDICT_SHOTS || '';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain', '.woff2': 'font/woff2' };
let database, api, site, siteUrl, browser, dir;
const users = {};
const PHONE = { width: 390, height: 844 }, DESK = { width: 1280, height: 900 };

test.before(async () => {
  database = await freshDatabase();
  const port = await new Promise(r => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
  siteUrl = `http://127.0.0.1:${port}/`;
  api = await startApi(database, { env: { ALLOWED_ORIGINS: siteUrl.slice(0, -1), SITE_URL: siteUrl } });
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cu-predict-site-'));
  for (const f of fs.readdirSync(SITE_SRC)) if (f !== 'backend' && f !== 'dev' && !f.startsWith('.')) fs.cpSync(path.join(SITE_SRC, f), path.join(dir, f), { recursive: true });
  fs.writeFileSync(path.join(dir, 'account-config.js'), `window.CARD_UNIVERSE_API={"url":${JSON.stringify(api.base)}};`);
  await new Promise(r => { site = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = path.join(dir, p.endsWith('/') ? p + 'index.html' : p);
    if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  }).listen(port, '127.0.0.1', r); });
  browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  for (const [k, name] of [['ann', 'Ann'], ['ben', 'Ben'], ['cy', 'Cy']]) {
    const u = await verifiedUser(api, 'pe-' + k + '@example.test');
    await arena(u, 'init', { name });
    u.name = name;
    users[k] = u;
  }
});
test.after(async () => {
  await browser?.close();
  await new Promise(r => site.close(r));
  await api.close();
  await database.drop();
  fs.rmSync(dir, { recursive: true, force: true });
});

const get = (u, p) => api.call('GET', p, undefined, u.accessToken);
const arena = (u, op, data = {}) => api.call('POST', '/v1/arena', { op, data }, u.accessToken);
const pause = ms => new Promise(r => setTimeout(r, ms));
async function device(u, viewport) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport, deviceScaleFactor: 1, isMobile: viewport.width < 500, hasTouch: viewport.width < 500 });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: siteUrl.slice(0, -1) });
  const { name, ...session } = u;
  await ctx.addInitScript(([s, n]) => {
    if (!localStorage.getItem('cu-auth-session-v1')) localStorage.setItem('cu-auth-session-v1', s);
    if (!localStorage.getItem('cu-profile')) localStorage.setItem('cu-profile', JSON.stringify({ name: n }));
  }, [JSON.stringify(session), u.name]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  return { ctx, page, errors };
}
const shot = async (page, name, full = false) => { if (SHOTS) { await page.waitForTimeout(400); fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: full }); } };
async function step(id, ...players) {
  for (const u of players) {
    const v = (await get(u, '/v1/arena/views/' + id)).body.data;
    if (v.finished) return false;
    const view = JSON.parse(v.view);
    if (view.actor !== view.seat || !view.legal.length) continue;
    let res = await arena(u, 'move', { id, rev: view.rev, action: view.legal[0] });
    if (res.status === 429) { await pause(1200); res = await arena(u, 'move', { id, rev: view.rev, action: view.legal[0] }); }
    assert.equal(res.status, 200, JSON.stringify(res.body));
    await pause(400);
    return true;
  }
  return true;
}

test('Predict and win: a spectator picks the winner of a live table and gets coins', async () => {
  const { ann, ben, cy } = users;
  assert.equal((await arena(ann, 'queue', { game: 'durak-throw', mode: 'casual' })).status, 200);
  assert.equal((await arena(ben, 'queue', { game: 'durak-throw', mode: 'casual' })).status, 200);
  const id = (await get(ann, '/v1/arena/me')).body.data.active;
  assert.ok(id);
  const C = await device(cy, PHONE);
  await C.page.goto(siteUrl + 'arena.html');
  await C.page.click('.ar-tabs [data-tab="live"]');
  await C.page.waitForSelector('#arLiveList .cu-pr-btn', { timeout: 20000 });
  await shot(C.page, 'predict-live-phone');
  await C.page.click('#arLiveList .cu-pr-btn');
  await C.page.waitForSelector('#arLiveList .cu-pr-name');
  assert.deepEqual(await C.page.$$eval('#arLiveList .cu-pr-name', a => a.map(b => b.textContent)), ['Ann', 'Ben']);
  await shot(C.page, 'predict-row-phone');
  await C.page.click('#arLiveList .cu-pr-link');
  await C.page.waitForSelector('#arPredict .cu-pr-bar.pickable', { timeout: 20000 }).catch(async e => { console.log(await C.page.evaluate(() => (document.getElementById('arPredict')?.outerHTML || 'no panel') + ' | screen ' + document.getElementById('arMatch')?.hidden + ' | ' + document.getElementById('arStatus')?.textContent)); console.log(C.errors); await shot(C.page, 'predict-fail'); throw e; });
  await C.page.locator('#arPredict').scrollIntoViewIfNeeded();
  await shot(C.page, 'predict-pick-phone');
  // Ann's seat: the bar with her name.
  await C.page.locator('#arPredict .cu-pr-bar.pickable', { hasText: 'Ann' }).click();
  await C.page.waitForFunction(() => /Good luck/.test(document.querySelector('#arPredict .cu-pr-msg')?.textContent || ''), null, { timeout: 15000 });
  await shot(C.page, 'predict-picked-phone');
  // A second pick for the same match is refused by the server.
  const again = await arena(cy, 'predict', { id, seat: 1 }).catch(() => null);
  const twice = await api.call('POST', '/v1/social', { op: 'predict', data: { id, seat: 1 } }, cy.accessToken);
  assert.notEqual(twice.status, 200, JSON.stringify(twice.body));
  void again;
  // Ben gives up: Ann wins.
  for (let i = 0; i < 6; i++) await step(id, ann, ben);
  const f = await arena(ben, 'forfeit', { id });
  assert.equal(f.status, 200, JSON.stringify(f.body));
  await C.page.waitForFunction(() => /You were right/.test(document.querySelector('#arPredict .cu-pr-msg')?.textContent || ''), null, { timeout: 30000 });
  await shot(C.page, 'predict-right-phone');
  const gifts = await adminQuery(database.adminUrl, "select amount, from_name from cu.coin_gifts where to_uid = (select uid from cu.arena_players where data->>'name' = 'Cy' limit 1) and mode = 'reward'").catch(e => ({ rows: [], e }));
  const s = (await get(cy, '/v1/social/predict')).body;
  assert.equal(s.right, 1, JSON.stringify(s));
  assert.equal(s.coins, 20);
  void gifts;
  // Back in Live, the summary shows the right pick.
  await C.page.goto(siteUrl + 'arena.html');
  await C.page.click('.ar-tabs [data-tab="live"]');
  await C.page.waitForSelector('#cuPredictSummary', { timeout: 15000 });
  await C.page.locator('#cuPredictSummary').scrollIntoViewIfNeeded();
  await shot(C.page, 'predict-summary-phone');
  assert.match(await C.page.textContent('#cuPredictSummary'), /1 \/ 1/);
  assert.deepEqual(C.errors, []);
  await C.ctx.close();
});

test('Invite rewards: a new player joins with the link, plays 5 games, both are paid', async () => {
  const { ann } = users;
  const A = await device(ann, PHONE);
  await A.page.goto(siteUrl + 'friends.html');
  await A.page.click('[data-tab="invite"]');
  await A.page.waitForSelector('#cuInvCopy:not([disabled])', { timeout: 20000 });
  await shot(A.page, 'invite-empty-phone', true);
  await A.page.click('#cuInvCopy');
  const link = await A.page.evaluate(() => navigator.clipboard.readText());
  assert.match(link, /arena\.html\?friend=/);
  const dan = await verifiedUser(api, 'pe-dan@example.test');
  await arena(dan, 'init', { name: 'Dan' });
  dan.name = 'Dan';
  const D = await device(dan, PHONE);
  await D.page.goto(link);
  await D.page.waitForSelector('#arLinkAccept', { state: 'visible', timeout: 20000 });
  await D.page.click('#arLinkAccept');
  await D.page.waitForFunction(() => /now friends/.test(document.body.textContent), null, { timeout: 15000 });
  await D.page.goto(siteUrl + 'friends.html');
  await D.page.click('[data-tab="invite"]');
  await D.page.waitForSelector('.cu-inv-me', { timeout: 20000 });
  assert.match(await D.page.textContent('.cu-inv-me'), /Ann invited you/);
  await shot(D.page, 'invite-friend-phone');
  // Five games on Dan's phone (bots), reported the way the game pages do; the 2-minute gap is skipped here.
  const unlock = () => adminQuery(database.adminUrl, "update cu.invite_refs set data = jsonb_set(data, '{last}', '0')");
  for (let i = 0; i < 5; i++) {
    await unlock();
    const r = await D.page.evaluate(n => window.CUInvites.report('e2e-game-' + n, 'eights'), i);
    void r;
    await pause(300);
  }
  const st = (await get(dan, '/v1/social/invite')).body;
  assert.equal(st.me.state, 'done', JSON.stringify(st.me));
  await A.page.reload();
  await A.page.click('[data-tab="invite"]');
  await A.page.waitForSelector('.cu-inv-friend.done', { timeout: 20000 });
  assert.match(await A.page.textContent('.cu-inv-friend.done'), /Dan/);
  await shot(A.page, 'invite-paid-phone', true);
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: DESK });
  await ctx.addInitScript(s => localStorage.setItem('cu-auth-session-v1', s), JSON.stringify((({ name, ...s }) => s)(ann)));
  const desk = await ctx.newPage();
  await desk.goto(siteUrl + 'friends.html');
  await desk.click('[data-tab="invite"]');
  await desk.waitForSelector('.cu-inv-friend.done', { timeout: 20000 });
  await shot(desk, 'invite-paid-desktop');
  await ctx.close();
  assert.deepEqual(A.errors, []);
  assert.deepEqual(D.errors, []);
  await A.ctx.close();
  await D.ctx.close();
});

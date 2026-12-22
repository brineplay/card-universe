'use strict';
// 7.6 administrators, end to end: the real pages against a local API and a fresh PostgreSQL 18 database.
// The Admin panel's perks (unlimited coins, unlock everything, the admin items and the admin set), that a regular
// account can't own or show admin items, the Arena admin badge both players see, the administrator's view of
// every hand, watching a table with every hand, the admin chat badge, removing a message and muting a player.
// Run: npm run test:e2e (SHOTS=<folder> also saves phone screenshots).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');
const { freshDatabase, startApi, adminQuery } = require('../helpers');

const SITE_SRC = path.join(__dirname, '../../..');
const ADMIN_EMAIL = 'brineplaychannel@gmail.com';
const shots = process.env.SHOTS;
let database, api, site, siteUrl, browser, dir;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };

test.before(async () => {
  database = await freshDatabase();
  const port = await new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
  siteUrl = `http://127.0.0.1:${port}/`;
  api = await startApi(database, { env: { ALLOWED_ORIGINS: siteUrl.slice(0, -1), SITE_URL: siteUrl } });
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cu-admin-'));
  for (const f of fs.readdirSync(SITE_SRC)) {
    if (f === 'backend' || f === 'dev' || f === 'v' || f.startsWith('.')) continue;
    fs.cpSync(path.join(SITE_SRC, f), path.join(dir, f), { recursive: true });
  }
  fs.writeFileSync(path.join(dir, 'account-config.js'), `window.CARD_UNIVERSE_API={"url":${JSON.stringify(api.base)}};`);
  await new Promise((r) => { site = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = path.join(dir, p.endsWith('/') ? p + 'index.html' : p);
    if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  }).listen(port, '127.0.0.1', r); });
  browser = await chromium.launch();
  await adminQuery(database.adminUrl, 'insert into cu.admins(email) values ($1) on conflict do nothing', [ADMIN_EMAIL]);
});
test.after(async () => {
  await browser?.close();
  await new Promise((r) => site.close(r));
  await api.close();
  await database.drop();
  fs.rmSync(dir, { recursive: true, force: true });
});

async function device(phone = false) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', ...(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : {}) });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  return { ctx, page, errors };
}
async function register(page, email, password) {
  await adminQuery(database.adminUrl, "delete from cu_auth.rate_limits where key like 'signup:%' or key like 'signin:%'");
  await page.goto(siteUrl + 'account.html');
  await page.waitForSelector('#login:not([hidden])');
  await page.fill('#email', email);
  await page.fill('#password', password);
  await page.click('#register');
  await page.waitForSelector('#signed:not([hidden])');
  const mail = api.mailer.sent.filter((m) => m.to === email).at(-1);
  await page.goto(/(http\S+#verify=\S+)/.exec(mail.text)[1]);
  await page.waitForFunction(() => window.CUCloud?.user?.emailVerified === true, null, { timeout: 15000 });
}
const waitCloud = (page) => page.waitForFunction(() => ['saved', 'pending'].includes(window.CUCloud?.state?.kind), null, { timeout: 20000 });
const coinsOnServer = async (page) => {
  const uid = await page.evaluate(() => window.CUCloud.user.uid);
  const r = await adminQuery(database.adminUrl, 'select coin_balance from cu.player_saves where uid = $1', [uid]);
  return r.rows[0] ? Number(r.rows[0].coin_balance) : null;
};
async function until(fn, ms = 15000) { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 200)); } return v; }

let boss, player, third;

test('Admin panel: unlimited coins, unlock everything, admin items and the full admin set', async () => {
  boss = await device(true);
  await register(boss.page, ADMIN_EMAIL, 'e2e boss password');
  await boss.page.goto(siteUrl + 'admin.html');
  await boss.page.waitForSelector('#controls:not([hidden])', { timeout: 20000 });
  await waitCloud(boss.page);
  // Unlimited coins is on by default: the wallet is filled to 10,000,000 by itself, on the server too.
  assert.equal(await boss.page.isChecked('#perkUnlimited'), true);
  assert.equal(await until(async () => (await coinsOnServer(boss.page)) === 10000000 || null, 30000), true, 'coins filled on the server');
  await boss.page.waitForFunction(() => /10,000,000/.test(document.getElementById('perkBalance').textContent), null, { timeout: 10000 });
  // Every admin item is listed with an Equip button; regular items are unlocked in one tap.
  assert.equal(await boss.page.$$eval('#adminItems .admin-item', (x) => x.length), 18);
  await waitCloud(boss.page);
  await boss.page.waitForSelector('#perkUnlock:not([disabled])', { timeout: 15000 });
  const before = await boss.page.evaluate(() => JSON.parse(localStorage.getItem('cu-economy-v1')).owned.length);
  await boss.page.click('#perkUnlock');
  await boss.page.waitForFunction(() => /Unlocked \d+ items/.test(document.getElementById('perkStatus').textContent), null, { timeout: 20000 });
  const after = await boss.page.evaluate(() => {
    const E = window.CUEconomy, s = E.read();
    return { owned: s.owned.length, missing: E.catalog.filter((x) => !x.admin && x.kind !== 'trophy' && !E.owns(s, x.id)).length, admin: s.owned.filter((id) => id.includes('x50')).length };
  });
  assert.ok(after.owned > before + 100, JSON.stringify(after));
  assert.equal(after.missing, 0); assert.equal(after.admin, 0, 'admin items are never stored in the save');
  assert.match(await boss.page.textContent('#perkUnlock'), /All unlocked/);
  // The admin set: card design, back, table, frame, banner, title, crown and UI style.
  await boss.page.click('#wearAdminSet');
  const worn = await boss.page.evaluate(() => ({ equip: window.CUEconomy.read().equip, acc: window.CUEconomy.read().avatar.accessory, ui: document.documentElement.dataset.uiStyle }));
  assert.equal(worn.equip.deck, 'x50'); assert.equal(worn.equip.title, 'x50-4'); assert.equal(worn.equip.banner, 'x50-3');
  assert.equal(worn.equip.table, 'x50-2'); assert.equal(worn.equip.frame, 'x50-3'); assert.equal(worn.acc, 999); assert.equal(worn.ui, 'admin-command');
  await boss.page.waitForFunction(() => document.querySelectorAll('#adminItems button[disabled]').length >= 8);
  if (shots) {
    await boss.page.screenshot({ path: shots + '/admin-panel-phone.png' });
    await boss.page.locator('#adminWardrobe').screenshot({ path: shots + '/admin-items-phone.png' });
  }
  // The admin items show in the normal Inventory with the Admin chip.
  await boss.page.goto(siteUrl + 'club.html#inventory');
  await boss.page.waitForTimeout(1500);
  assert.equal(await boss.page.evaluate(() => window.CUEconomy.owns(window.CUEconomy.read(), 'title:x50-4')), true);
  assert.deepEqual(boss.errors, []);
});

test('A regular account never owns or shows admin items', async () => {
  player = await device(true);
  await register(player.page, 'e2e-player@example.test', 'e2e player password');
  await player.page.goto(siteUrl + 'club.html');
  await waitCloud(player.page);
  const r = await player.page.evaluate(() => {
    const E = window.CUEconomy, s = E.read();
    const okEquip = E.equip('title', 'x50-4');
    return { owns: E.owns(s, 'title:x50-4'), okEquip, listed: E.catalog.filter((x) => x.admin && E.owns(s, x.id)).length, admin: window.CUAdmin.active() };
  });
  assert.deepEqual(r, { owns: false, okEquip: false, listed: 0, admin: false });
  // The admin page stays closed.
  await player.page.goto(siteUrl + 'admin.html');
  await player.page.waitForFunction(() => document.getElementById('gateTitle')?.textContent === 'Access denied', null, { timeout: 15000 });
  // A forged save that equips the admin title is taken off again, and the Arena server would drop it anyway.
  await player.page.evaluate(() => { const k = 'cu-economy-v1', s = JSON.parse(localStorage.getItem(k)); s.equip.title = 'x50-4'; localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem('cu-admin-v1', '1'); });
  await player.page.goto(siteUrl + 'club.html');
  await player.page.waitForFunction(() => !localStorage.getItem('cu-admin-v1') && window.CUEconomy.read().equip.title !== 'x50-4', null, { timeout: 20000 });
  assert.deepEqual(player.errors, []);
});

test('Arena: both players see the admin badge; only the admin sees every hand; chat badge, remove and mute', async () => {
  for (const d of [boss, player]) {
    await d.page.goto(siteUrl + 'arena.html');
    await d.page.waitForSelector('#arHub:not([hidden])', { timeout: 20000 });
  }
  // 7.6.3: "See every hand" is a switch, off by default, only for the administrator.
  assert.equal(await player.page.isVisible('#arAdminSees'), false);
  await boss.page.waitForSelector('#arAdminSees:not([hidden])', { timeout: 10000 });
  assert.equal(await boss.page.isChecked('#arAdminSeesBox'), false);
  // Switch off: the open table shows the plain Admin badge, with nothing about cards.
  await boss.page.click('#arFind');
  await boss.page.waitForFunction(() => /Searching/.test(document.getElementById('arStatus').textContent), null, { timeout: 10000 });
  await player.page.click('[data-tab=live]');
  await player.page.waitForSelector('#arOpenList .cu-admin-badge', { timeout: 15000 });
  assert.doesNotMatch(await player.page.textContent('#arOpenList'), /sees all hands/);
  await boss.page.click('#arCancel');
  await boss.page.waitForSelector('#arAdminSees:not([hidden])', { timeout: 10000 });
  await boss.page.check('#arAdminSeesBox');
  await boss.page.waitForFunction(() => /See every hand is on/.test(document.getElementById('arStatus').textContent), null, { timeout: 10000 });
  await player.page.click('[data-tab=play]');
  // The admin's search shows as an open table with the badge.
  await boss.page.click('#arFind');
  await boss.page.waitForFunction(() => /Searching/.test(document.getElementById('arStatus').textContent), null, { timeout: 10000 });
  await player.page.click('[data-tab=live]');
  await player.page.waitForSelector('#arOpenList .cu-admin-badge', { timeout: 15000 });
  assert.match(await player.page.textContent('#arOpenList'), /Admin · sees all hands/);
  if (shots) await player.page.screenshot({ path: shots + '/arena-open-table-phone.png' });
  await player.page.click('#arOpenList .ar-row button.ar-primary');
  for (const d of [boss, player]) await d.page.waitForSelector('#arMatch:not([hidden])', { timeout: 15000 });
  // The player: badge on the admin's seat and the notice; no other hands.
  await player.page.waitForSelector('#arOppList .cu-admin-badge', { timeout: 10000 });
  assert.match(await player.page.textContent('#arAdminNote'), /is an administrator and can see every hand/);
  assert.equal(await player.page.$$eval('#arOppList .cu-admin-hand', (x) => x.length), 0);
  if (shots) await player.page.screenshot({ path: shots + '/arena-opponent-sees-badge-phone.png' });
  // The admin: own badge, the admin view notice and the opponent's cards face up, matching the server.
  await boss.page.waitForSelector('#arOppList .cu-admin-hand .cu-mini', { timeout: 10000 });
  assert.match(await boss.page.textContent('#arAdminNote'), /Admin view: you can see every hand/);
  const shownCount = await boss.page.$$eval('#arOppList .cu-admin-hand .cu-mini', (x) => x.length);
  const playerHand = await player.page.$$eval('#arHand .ar-card', (x) => x.length);
  assert.equal(shownCount, playerHand);
  assert.ok(await boss.page.$('#arMe .cu-admin-badge'));
  if (shots) await boss.page.screenshot({ path: shots + '/arena-admin-sees-hands-phone.png' });

  // A third account watches; the admin watches someone else's table with every hand.
  third = await device(true);
  await register(third.page, 'e2e-third@example.test', 'e2e third password');
  // End the admin's match so the admin is free (the player leaves before moving: no rank change).
  await player.page.click('#arForfeit');
  await player.page.waitForSelector('#arResult:not([hidden])', { timeout: 15000 });
  await boss.page.waitForSelector('#arResult:not([hidden])', { timeout: 15000 });
  for (const d of [player, third]) { await d.page.goto(siteUrl + 'arena.html'); await d.page.waitForSelector('#arHub:not([hidden])', { timeout: 20000 }); }
  await player.page.click('#arFind');
  await player.page.waitForFunction(() => /Searching/.test(document.getElementById('arStatus').textContent), null, { timeout: 10000 });
  await third.page.click('#arFind');
  for (const d of [player, third]) await d.page.waitForSelector('#arMatch:not([hidden])', { timeout: 15000 });
  await boss.page.goto(siteUrl + 'index.html');
  await boss.page.goto(siteUrl + 'arena.html');
  await boss.page.waitForSelector('#arHub:not([hidden])', { timeout: 20000 });
  await boss.page.click('[data-tab=live]');
  await boss.page.waitForSelector('#arLiveList .ar-row button', { timeout: 15000 });
  assert.match(await boss.page.textContent('#arLiveList'), /Watch · all hands/);
  await boss.page.click('#arLiveList .ar-row button');
  await boss.page.waitForSelector('#arOppList .cu-admin-hand .cu-mini', { timeout: 15000 });
  assert.match(await boss.page.textContent('#arAdminNote'), /every hand is shown/);
  assert.ok(await boss.page.$$eval('#arHand .ar-card', (x) => x.some((e) => /[♠♥♦♣]|\d/.test(e.textContent) || e.querySelector('img'))));
  // The players are told in their table chat.
  await player.page.click('#arTableChat summary');
  await player.page.waitForFunction(() => /administrator is watching this table/.test(document.querySelector('#arTableChatBox .ar-chat-log')?.textContent || ''), null, { timeout: 15000 });
  assert.ok(await player.page.$('#arTableChatBox .cu-admin-badge'));
  if (shots) await boss.page.screenshot({ path: shots + '/arena-admin-watch-phone.png' });

  // Lobby chat: the player writes, the admin sees Remove and Mute; the admin's own messages carry the badge.
  await third.page.click('#arForfeit');
  await third.page.waitForSelector('#arResult:not([hidden])', { timeout: 15000 });
  await player.page.goto(siteUrl + 'index.html');
  await player.page.goto(siteUrl + 'arena.html#chat');
  await player.page.waitForSelector('#arLobbyChat input', { timeout: 20000 });
  await player.page.waitForTimeout(1100);
  await player.page.fill('#arLobbyChat input', 'hello from a player');
  await player.page.click('#arLobbyChat button[type=submit]');
  await player.page.waitForFunction(() => /hello from a player/.test(document.querySelector('#arLobbyChat .ar-chat-log').textContent), null, { timeout: 10000 });
  await boss.page.goto(siteUrl + 'index.html');
  await boss.page.goto(siteUrl + 'arena.html#chat');
  await boss.page.waitForFunction(() => /hello from a player/.test(document.querySelector('#arLobbyChat .ar-chat-log')?.textContent || ''), null, { timeout: 15000 });
  await boss.page.fill('#arLobbyChat input', 'welcome everyone');
  await boss.page.click('#arLobbyChat button[type=submit]');
  await player.page.waitForFunction(() => [...document.querySelectorAll('#arLobbyChat .ar-msg')].some((m) => /welcome everyone/.test(m.textContent) && m.querySelector('.cu-admin-badge')), null, { timeout: 15000 });
  if (shots) await player.page.screenshot({ path: shots + '/arena-chat-admin-badge-phone.png' });
  // Remove the player's message, then mute the player for 24 hours from the chat.
  const row = boss.page.locator('#arLobbyChat .ar-msg', { hasText: 'hello from a player' });
  await row.locator('.cu-chat-tools button', { hasText: 'Remove' }).click();
  await boss.page.waitForFunction(() => !/hello from a player/.test(document.querySelector('#arLobbyChat .ar-chat-log').textContent), null, { timeout: 10000 });
  await player.page.waitForTimeout(1100);
  await player.page.fill('#arLobbyChat input', 'one more');
  await player.page.click('#arLobbyChat button[type=submit]');
  await player.page.waitForFunction(() => /one more/.test(document.querySelector('#arLobbyChat .ar-chat-log').textContent), null, { timeout: 10000 });
  await boss.page.waitForFunction(() => /one more/.test(document.querySelector('#arLobbyChat .ar-chat-log').textContent), null, { timeout: 15000 });
  await boss.page.locator('#arLobbyChat .ar-msg', { hasText: 'one more' }).locator('.cu-chat-tools button', { hasText: 'Mute 24h' }).click();
  await boss.page.waitForFunction(() => /muted in Arena chat for 24 hours/.test(document.getElementById('arStatus').textContent), null, { timeout: 10000 });
  await player.page.waitForTimeout(1100);
  await player.page.fill('#arLobbyChat input', 'can I still talk');
  await player.page.click('#arLobbyChat button[type=submit]');
  await player.page.waitForFunction(() => /administrator muted you/.test(document.getElementById('arStatus').textContent), null, { timeout: 10000 });
  // Unmute from the Admin panel by player ID.
  const theTag = (await adminQuery(database.adminUrl, "select data->>'tag' as tag from cu.online_players where data ? 'muted'")).rows[0].tag;
  await boss.page.goto(siteUrl + 'admin.html#adminModeration');
  await boss.page.waitForSelector('#controls:not([hidden])', { timeout: 20000 });
  await boss.page.fill('#muteTag', theTag);
  await boss.page.click('#unmuteGo');
  await boss.page.waitForFunction(() => /can chat again/.test(document.getElementById('muteStatus').textContent), null, { timeout: 10000 });
  await player.page.waitForTimeout(1100);
  await player.page.fill('#arLobbyChat input', 'thanks admin');
  await player.page.click('#arLobbyChat button[type=submit]');
  await player.page.waitForFunction(() => /thanks admin/.test(document.querySelector('#arLobbyChat .ar-chat-log').textContent), null, { timeout: 10000 });
  assert.deepEqual([...boss.errors, ...player.errors, ...third.errors], []);
  for (const d of [boss, player, third]) await d.ctx.close();
});

test('Party against bots: the administrator can see the bots’ cards; a regular player has no admin tools', async () => {
  async function signIn(page, email, password) {
    await adminQuery(database.adminUrl, "delete from cu_auth.rate_limits where key like 'signin:%'");
    await page.goto(siteUrl + 'account.html');
    await page.waitForSelector('#login:not([hidden])');
    await page.fill('#email', email);
    await page.fill('#password', password);
    await page.click('#loginForm button[type=submit]');
    await page.waitForSelector('#signed:not([hidden])');
  }
  // Opens the solo page's game against bots; skips the coach's first-game offer if it shows up.
  async function startSolo(page) {
    await page.waitForSelector('#directStart:not([hidden])', { timeout: 20000 });
    await page.click('#directStart');
    const end = Date.now() + 20000;
    while (Date.now() < end) {
      if (await page.evaluate(() => !document.getElementById('directStart')?.offsetParent)) return;
      const skip = await page.$('dialog[open] button:not([hidden])');
      if (skip) await skip.click().catch(() => {});
      await new Promise((r) => setTimeout(r, 400));
    }
    throw new Error('the game against bots did not start');
  }
  const admin = await device(true);
  if (api.mailer.sent.some((m) => m.to === ADMIN_EMAIL)) await signIn(admin.page, ADMIN_EMAIL, 'e2e boss password');
  else await register(admin.page, ADMIN_EMAIL, 'e2e boss password');
  await admin.page.goto(siteUrl + 'party.html?game=eights&solo=1');
  await startSolo(admin.page);
  await admin.page.waitForSelector('#sandboxTools:not([hidden])', { timeout: 20000 });
  assert.match(await admin.page.textContent('#sandboxAccessNote'), /Game against bots/);
  assert.match(await admin.page.textContent('#sandboxReveal'), /See bots’ cards/);
  await admin.page.click('#sandboxReveal');
  await admin.page.waitForFunction(() => document.querySelectorAll('#sandboxHands > *').length >= 1, null, { timeout: 10000 });
  assert.match(await admin.page.textContent('#sandboxReveal'), /Hide bots’ cards/);
  assert.equal(await admin.page.isVisible('#sandboxBanner'), false, 'seeing the bots’ cards keeps the game counting as usual');
  if (shots) await admin.page.screenshot({ path: path.join(shots, 'party-bots-admin.png') });
  const regular = await device(true);
  await regular.page.goto(siteUrl + 'party.html?game=eights&solo=1');
  await startSolo(regular.page);
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(await regular.page.isVisible('#sandboxTools'), false);
  assert.deepEqual([...admin.errors, ...regular.errors], []);
  for (const d of [admin, regular]) await d.ctx.close();
});

test('Without internet the Admin panel still works on the administrator’s device; online-only parts say so', async () => {
  const admin = await device(true);
  // "No internet": the API can't be reached and the browser says it is offline (the pages themselves still load,
  // as they do from the app's offline copy).
  await admin.page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'onLine', { configurable: true, get: () => !sessionStorage.getItem('e2e-offline') }));
  const apiHost = new URL(api.base).host, toApi = (u) => u.host === apiHost;
  const offline = async (on) => {
    if (on) await admin.ctx.route(toApi, (r) => r.abort('internetdisconnected'));
    else await admin.ctx.unroute(toApi);
    await admin.page.evaluate((x) => { if (x) sessionStorage.setItem('e2e-offline', '1'); else sessionStorage.removeItem('e2e-offline'); window.dispatchEvent(new Event(x ? 'offline' : 'online')); }, on);
  };
  if (api.mailer.sent.some((m) => m.to === ADMIN_EMAIL)) {
    await adminQuery(database.adminUrl, "delete from cu_auth.rate_limits where key like 'signin:%'");
    await admin.page.goto(siteUrl + 'account.html');
    await admin.page.waitForSelector('#login:not([hidden])');
    await admin.page.fill('#email', ADMIN_EMAIL);
    await admin.page.fill('#password', 'e2e boss password');
    await admin.page.click('#loginForm button[type=submit]');
    await admin.page.waitForSelector('#signed:not([hidden])');
  } else await register(admin.page, ADMIN_EMAIL, 'e2e boss password');
  await admin.page.goto(siteUrl + 'admin.html');
  await admin.page.waitForSelector('#controls:not([hidden])', { timeout: 20000 });
  await waitCloud(admin.page);
  await admin.page.waitForFunction(() => localStorage.getItem('cu-admin-v1') === window.CUCloud.user.uid, null, { timeout: 15000 });
  // Unlimited coins may still be filling the wallet: let it settle on the server first.
  await until(async () => (await coinsOnServer(admin.page)) >= 10000000 || null, 30000);

  await offline(true);
  await admin.page.reload();
  await admin.page.waitForSelector('#controls:not([hidden])', { timeout: 20000 });
  await admin.page.waitForSelector('#adminOffline:not([hidden])');
  assert.equal(await admin.page.isVisible('#gate'), false);
  for (const id of ['adminStats', 'adminModeration', 'adminArena']) assert.equal(await admin.page.$eval('#' + id, (e) => e.classList.contains('admin-needs-net')), true, id + ' says it needs internet');
  assert.equal(await admin.page.isDisabled('#muteGo'), true);
  assert.equal(await admin.page.isDisabled('#savePolicy'), true);
  // Coins and admin items work and are saved on the device.
  await admin.page.waitForSelector('#grantCoins:not([disabled])', { timeout: 10000 });
  const local = await admin.page.evaluate(() => CUEconomy.read().coins);
  await admin.page.fill('#coinAmount', '500');
  await admin.page.click('#grantCoins');
  await admin.page.waitForFunction(() => /No internet: saved on this device/.test(document.getElementById('personalStatus').textContent), null, { timeout: 10000 });
  assert.equal(await admin.page.evaluate(() => CUEconomy.read().coins), local + 500);
  await admin.page.waitForSelector('#wearAdminSet:not([disabled])');
  await admin.page.click('#wearAdminSet');
  assert.equal(await admin.page.evaluate(() => CUAdmin.equipped('title:x50-4')), true);
  if (shots) await admin.page.screenshot({ path: path.join(shots, 'admin-offline-phone.png'), fullPage: true });
  // Games against bots: the tools work offline too.
  await admin.page.goto(siteUrl + 'party.html?game=eights&solo=1');
  await admin.page.waitForSelector('#directStart:not([hidden])', { timeout: 20000 });
  await admin.page.click('#directStart');
  for (let i = 0; i < 40 && await admin.page.evaluate(() => !!document.getElementById('directStart')?.offsetParent); i++) {
    const skip = await admin.page.$('dialog[open] button:not([hidden])');
    if (skip) await skip.click().catch(() => {});
    await new Promise((r) => setTimeout(r, 400));
  }
  await admin.page.waitForSelector('#sandboxTools:not([hidden])', { timeout: 20000 });
  await admin.page.click('#sandboxReveal');
  await admin.page.waitForFunction(() => document.querySelectorAll('#sandboxHands > *').length >= 1, null, { timeout: 10000 });

  // Back online: the panel is complete again and the coins reach the account.
  await offline(false);
  await admin.page.goto(siteUrl + 'admin.html');
  await admin.page.waitForSelector('#controls:not([hidden])', { timeout: 20000 });
  await waitCloud(admin.page);
  assert.equal(await admin.page.isVisible('#adminOffline'), false);
  assert.equal(await until(async () => (await coinsOnServer(admin.page)) === local + 500 || null, 30000), true, 'offline coins synced to the account');
  assert.deepEqual(admin.errors, []);

  // Another account on a device without internet gets no admin panel.
  const other = await device(true);
  await other.page.goto(siteUrl + 'admin.html');
  await other.page.waitForSelector('#gate:not([hidden])');
  await other.page.evaluate(() => { localStorage.setItem('cu-admin-v1', '1'); });
  await other.page.reload();
  await other.page.waitForTimeout(3000);
  assert.equal(await other.page.isVisible('#controls'), false, 'a guest with a forged flag gets no panel');
  for (const d of [admin, other]) await d.ctx.close();
});

test('UNO and the Card games page: the administrator can see the bots’ cards; other players can’t', async () => {
  const admin = await device(true);
  if (api.mailer.sent.some((m) => m.to === ADMIN_EMAIL)) {
    await adminQuery(database.adminUrl, "delete from cu_auth.rate_limits where key like 'signin:%'");
    await admin.page.goto(siteUrl + 'account.html');
    await admin.page.waitForSelector('#login:not([hidden])');
    await admin.page.fill('#email', ADMIN_EMAIL);
    await admin.page.fill('#password', 'e2e boss password');
    await admin.page.click('#loginForm button[type=submit]');
    await admin.page.waitForSelector('#signed:not([hidden])');
  } else await register(admin.page, ADMIN_EMAIL, 'e2e boss password');
  const regular = await device(true);
  const play = async (page, url) => {
    await page.goto(siteUrl + url);
    await page.waitForFunction(() => window.CUCloud?.authReady === true, null, { timeout: 20000 });
    await page.evaluate(() => { if (!/game=/.test(location.search)) document.querySelector('[data-mode]')?.click(); document.getElementById('start').click(); });
    for (let i = 0; i < 30 && !(await page.isVisible('#game')); i++) {
      const skip = await page.$('dialog[open] button:not([hidden])');
      if (skip) await skip.click().catch(() => {});
      await new Promise((r) => setTimeout(r, 400));
    }
    await page.waitForSelector('#game:not([hidden])', { timeout: 10000 });
  };
  for (const url of ['uno.html', 'library.html?game=durak']) {
    await play(admin.page, url);
    await admin.page.waitForSelector('.cu-peek:not([hidden])', { timeout: 15000 });
    await admin.page.click('.cu-peek-btn');
    await admin.page.waitForFunction(() => document.querySelectorAll('.cu-peek-row .cu-peek-card').length >= 2, null, { timeout: 10000 });
    assert.equal(await admin.page.evaluate(() => CUAdminPeek.on), true, url);
    if (shots) await admin.page.screenshot({ path: path.join(shots, 'peek-' + url.replace(/\W.*/, '') + '-admin.png') });
    await play(regular.page, url);
    await new Promise((r) => setTimeout(r, 1500));
    assert.equal(await regular.page.isVisible('.cu-peek'), false, url + ': no tool for a regular player');
  }
  assert.deepEqual([...admin.errors, ...regular.errors], []);
  for (const d of [admin, regular]) await d.ctx.close();
});

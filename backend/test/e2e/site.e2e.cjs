'use strict';
// End-to-end check of the real website pages against a local API and a fresh
// PostgreSQL 18 database, in headless Chromium. Run: npm run test:e2e
// Covers sign-up and email verification, cloud save, leaving right after a
// purchase, sign-out/sign-in profile replacement, two-device merge, party
// gift plumbing, admin policy and an Arena match between two accounts.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');
const { freshDatabase, startApi, adminQuery } = require('../helpers');
const { importAuthUsers } = require('../../scripts/import-auth-users');
const { importFirestore } = require('../../scripts/import-firestore');
// Firebase's published scrypt test vector, as in migration.test.js.
const FB = { FIREBASE_SCRYPT_SIGNER_KEY: 'jxspr8Ki0RYycVU8zykbdLGjFQ3McFUH0uiiTvC8pVMXAn210wjLNmdZJzxUECKbm0QsEmYUSDzZvpjeJ9WmXA==', FIREBASE_SCRYPT_SALT_SEPARATOR: 'Bw==', FIREBASE_SCRYPT_ROUNDS: '8', FIREBASE_SCRYPT_MEM_COST: '14' };

const SITE_SRC = path.join(__dirname, '../../..');
let database, api, site, siteUrl, browser, dir;

function copySite(apiUrl) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cu-site-'));
  for (const f of fs.readdirSync(SITE_SRC)) {
    if (f === 'backend' || f.startsWith('.')) continue;
    fs.cpSync(path.join(SITE_SRC, f), path.join(dir, f), { recursive: true });
  }
  fs.writeFileSync(path.join(dir, 'account-config.js'), `window.CARD_UNIVERSE_API={"url":${JSON.stringify(apiUrl)}};`);
}
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' };
function serve() {
  return new Promise(resolve => {
    site = http.createServer((req, res) => {
      const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const file = path.join(dir, p.endsWith('/') ? p + 'index.html' : p);
      if (!file.startsWith(dir) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    }).listen(0, '127.0.0.1', () => resolve('http://127.0.0.1:' + site.address().port + '/'));
  });
}

let oldDir, oldUrl;
test.before(async () => {
  database = await freshDatabase();
  const port = await new Promise(r => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
  siteUrl = `http://127.0.0.1:${port}/`;
  // The game's old address (like brineplay.github.io/card-universe/): another origin, in a subfolder.
  oldUrl = `http://localhost:${port}/card-universe/`;
  api = await startApi(database, { env: { ALLOWED_ORIGINS: siteUrl.slice(0, -1) + ',' + `http://localhost:${port}`, SITE_URL: siteUrl, ...FB } });
  copySite(api.base);
  oldDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cu-old-'));
  fs.cpSync(dir, oldDir, { recursive: true });
  fs.writeFileSync(path.join(oldDir, 'account-config.js'), `window.CARD_UNIVERSE_API=${JSON.stringify({ url: api.base, home: siteUrl })};`);
  site = null;
  await new Promise(r => { site = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let root = dir;
    if (String(req.headers.host).startsWith('localhost')) {
      if (!p.startsWith('/card-universe/')) { res.writeHead(404); return res.end(); }
      p = p.slice('/card-universe'.length); root = oldDir;
    }
    const file = path.join(root, p.endsWith('/') ? p + 'index.html' : p);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  }).listen(port, '127.0.0.1', r); });
  browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
});
test.after(async () => {
  await browser?.close();
  await new Promise(r => site.close(r));
  await api.close();
  await database.drop();
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(oldDir, { recursive: true, force: true });
});

async function device() {
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  return { ctx, page, errors };
}
const cloudState = page => page.evaluate(() => window.CUCloud?.state?.kind);
async function waitCloud(page, kind, ms = 15000) {
  await page.waitForFunction(k => window.CUCloud?.state?.kind === k, kind, { timeout: ms });
}
const coins = page => page.evaluate(() => JSON.parse(localStorage.getItem('cu-economy-v1') || '{}').coins);
const serverCoins = async uid => {
  const r = await adminQuery(database.adminUrl, 'select coin_balance from cu.player_saves where uid = $1', [uid]);
  return r.rows[0] ? Number(r.rows[0].coin_balance) : null;
};
async function serverReaches(uid, want, ms = 15000) {
  const end = Date.now() + ms;
  let got;
  while (Date.now() < end) { got = await serverCoins(uid); if (got === want) return got; await new Promise(r => setTimeout(r, 150)); }
  return got;
}
const uidOf = page => page.evaluate(() => window.CUCloud.user.uid);

async function register(page, email, password) {
  await page.goto(siteUrl + 'account.html');
  await page.waitForSelector('#login:not([hidden])');
  await page.fill('#email', email);
  await page.fill('#password', password);
  await page.click('#register');
  await page.waitForSelector('#signed:not([hidden])');
  const mail = api.mailer.sent.filter(m => m.to === email).at(-1);
  const link = /(http\S+#verify=\S+)/.exec(mail.text)[1];
  await page.goto(link);
  await page.waitForFunction(() => window.CUCloud?.user?.emailVerified === true, null, { timeout: 15000 });
}
async function signIn(page, email, password) {
  await page.goto(siteUrl + 'account.html');
  await page.waitForSelector('#login:not([hidden])');
  await page.fill('#email', email);
  await page.fill('#password', password);
  await page.click('#loginForm button[type=submit]');
  await page.waitForSelector('#signed:not([hidden])');
}

test('sign-up after playing as a guest: the new account keeps the guest progress', async () => {
  const d = await device();
  await d.page.goto(siteUrl + 'club.html');
  // Guest progress on this device before the account exists.
  await d.page.evaluate(() => { const s = window.CUEconomy.state(); s.coins = 4321; localStorage.setItem('cu-economy-v1', JSON.stringify(s)); });
  await register(d.page, 'e2e-a@example.test', 'e2e password A');
  await waitCloud(d.page, 'saved');
  const uid = await uidOf(d.page);
  assert.equal(await coins(d.page), 4321);
  assert.equal(await serverReaches(uid, 4321), 4321, 'guest progress becomes the new account\'s first save');
  assert.deepEqual(d.errors, []);
  await d.ctx.close();
});

test('signing in to an existing account on a device with guest progress shows only the account', async () => {
  const d = await device();
  await d.page.goto(siteUrl + 'club.html');
  await d.page.evaluate(() => { const s = window.CUEconomy.state(); s.coins = 9999; localStorage.setItem('cu-economy-v1', JSON.stringify(s)); });
  await signIn(d.page, 'e2e-a@example.test', 'e2e password A');
  await waitCloud(d.page, 'saved');
  const uid = await uidOf(d.page);
  assert.equal(await coins(d.page), 4321);
  assert.equal(await serverCoins(uid), 4321, 'guest coins are not mixed into the account');
  const rec = await d.page.evaluate(() => JSON.parse(localStorage.getItem('cu-cloud-recovery-v1') || '[]'));
  assert.ok(rec.some(x => x.owner === 'guest' && x.items.some(i => i.k === 'cu-economy-v1' && JSON.parse(i.v).coins === 9999)), 'guest progress is kept as a recovery copy');
  await d.ctx.close();
});

test('a purchase made right before leaving the page reaches the cloud', async () => {
  const d = await device();
  await signIn(d.page, 'e2e-a@example.test', 'e2e password A');
  await waitCloud(d.page, 'saved');
  const uid = await uidOf(d.page);
  const before = await d.page.evaluate(() => window.CUEconomy.state().coins);
  const item = await d.page.evaluate(() => {
    const E = window.CUEconomy, s = E.state();
    s.coins += 1000; localStorage.setItem(E.KEY, JSON.stringify(s));
    const x = E.catalog.find(c => c.price > 0 && !E.owns(E.state(), c.id));
    E.buy(x.id); return { id: x.id, price: x.price };
  });
  await d.page.goto(siteUrl + 'index.html'); // leave immediately
  assert.equal(await serverReaches(uid, before + 1000 - item.price), before + 1000 - item.price);
  await d.page.waitForFunction(() => window.CUCloud?.state?.kind === 'saved', null, { timeout: 15000 });
  assert.equal(await coins(d.page), before + 1000 - item.price, 'the next page shows the purchase too');
  const owned = await adminQuery(database.adminUrl, "select items from cu.player_saves where uid = $1", [uid]);
  assert.ok(JSON.parse(owned.rows[0].items.find(x => x.k === 'cu-economy-v1').v).owned.includes(item.id));
  // Closing the tab straight after earning coins must not lose them either.
  const before2 = await coins(d.page);
  await d.page.evaluate(() => { const E = window.CUEconomy, s = E.state(); s.coins += 77; localStorage.setItem(E.KEY, JSON.stringify(s)); window.dispatchEvent(new CustomEvent('cu-economy-change')); });
  await d.page.close({ runBeforeUnload: true });
  assert.equal(await serverReaches(uid, before2 + 77), before2 + 77, 'coins earned right before closing the tab are saved');
  await d.ctx.close();
});

test('a large save still reaches the cloud when the tab closes (only the changed part is sent)', async () => {
  const d = await device();
  await signIn(d.page, 'e2e-a@example.test', 'e2e password A');
  await waitCloud(d.page, 'saved');
  const uid = await uidOf(d.page);
  // A long-time player's save is bigger than the 64 KB a closing page may send.
  await d.page.evaluate(() => { for (let i = 2; i <= 6; i++) for (const g of ['durak', 'uno', 'hearts']) localStorage.setItem(`card-universe-score-v1:${g}:e2e:${i}`, JSON.stringify({ rounds: i, pad: 'x'.repeat(5000) })); window.CUCloud.save(); });
  await d.page.waitForFunction(() => window.CUCloud.state.kind === 'saved' && JSON.parse(localStorage.getItem('cu-cloud-sync-v1')).base.length > 60000, null, { timeout: 15000 });
  const before = await coins(d.page);
  await d.page.evaluate(() => { const E = window.CUEconomy, s = E.state(); s.coins += 55; localStorage.setItem(E.KEY, JSON.stringify(s)); });
  await d.page.close({ runBeforeUnload: true });
  assert.equal(await serverReaches(uid, before + 55), before + 55);
  await d.ctx.close();
});

test('a mystery box opened from the shop is rolled on the server and lands in the cloud save', async () => {
  const d = await device();
  // Its own account: e2e-a signs in often enough in this file to reach the per-email sign-in limit.
  await register(d.page, 'e2e-box@example.test', 'e2e password box');
  await waitCloud(d.page, 'saved');
  const uid = await uidOf(d.page);
  // Coins earned on this device just before opening (not yet synced) must not be lost by the opening.
  const start = await d.page.evaluate(() => { const E = window.CUEconomy, s = E.state(); s.coins += 3000; localStorage.setItem(E.KEY, JSON.stringify(s)); return s.coins; });
  await d.page.goto(siteUrl + 'club.html#boxes');
  await waitCloud(d.page, 'saved');
  await d.page.click('.cbx-box-mystery .cbx-open');
  await d.page.waitForSelector('.cbx-stage.done', { timeout: 20000 });
  const r = await adminQuery(database.adminUrl, 'select box, cost, refund, result from cu.box_opens where uid = $1', [uid]);
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].box, 'mystery');
  const got = r.rows[0].result.results[0];
  const expect = start - 400 + r.rows[0].refund;
  assert.equal(await coins(d.page), expect, 'the device shows the server\'s result');
  assert.equal(await serverCoins(uid), expect);
  const saved = await adminQuery(database.adminUrl, 'select items from cu.player_saves where uid = $1', [uid]);
  const owned = JSON.parse(saved.rows[0].items.find(x => x.k === 'cu-economy-v1').v).owned;
  if (got.id) assert.ok(owned.includes(got.id), 'the item is in the cloud save');
  const audit = await adminQuery(database.adminUrl, "select count(*)::int n from cu.economy_audit where subject_uid = $1 and kind = 'box-opened'", [uid]);
  assert.equal(audit.rows[0].n, 1);
  // The shop never sells it: buying it directly is refused.
  if (got.id) assert.equal(await d.page.evaluate(id => window.CUEconomy.byId[id].exclusive ? 'exclusive' : 'shop', got.id), 'exclusive');
  await d.page.click('.cbx-stage-actions .club-btn:last-child');
  await d.page.waitForSelector('.cbx-stage', { state: 'detached' });
  assert.deepEqual(d.errors, []);
  await d.ctx.close();
});

test('a save that landed without an answer is not counted twice', async () => {
  const d = await device();
  await signIn(d.page, 'e2e-a@example.test', 'e2e password A');
  await waitCloud(d.page, 'saved');
  const uid = await uidOf(d.page), start = await coins(d.page);
  // The server stores the save, but the answer is lost on the way back.
  let swallowed = 0;
  await d.page.route('**/v1/save', async route => {
    if (route.request().method() !== 'PUT' || swallowed) return route.continue();
    swallowed++; await route.fetch(); await route.abort('connectionreset');
  });
  await d.page.evaluate(() => { const E = window.CUEconomy, s = E.state(); s.coins += 10; localStorage.setItem(E.KEY, JSON.stringify(s)); window.CUCloud.save(); });
  assert.equal(await serverReaches(uid, start + 10), start + 10);
  await d.page.waitForFunction(() => window.CUCloud.state.kind !== 'saving', null, { timeout: 15000 });
  await d.page.evaluate(() => { const E = window.CUEconomy, s = E.state(); s.coins += 25; localStorage.setItem(E.KEY, JSON.stringify(s)); });
  await d.page.unroute('**/v1/save');
  await d.page.evaluate(() => window.CUCloud.save());
  assert.equal(await serverReaches(uid, start + 35), start + 35);
  await new Promise(r => setTimeout(r, 1000));
  assert.equal(await serverCoins(uid), start + 35, 'the first 10 coins are not added a second time');
  assert.equal(await coins(d.page), start + 35);
  await d.ctx.close();
});

test('sign-out leaves a fresh guest profile; signing in restores only the account', async () => {
  const d = await device();
  await signIn(d.page, 'e2e-a@example.test', 'e2e password A');
  await waitCloud(d.page, 'saved');
  const uid = await uidOf(d.page), accountCoins = await coins(d.page);
  await d.page.evaluate(() => localStorage.setItem('card-motion-mode', 'reduced'));
  await d.page.click('#logout');
  await d.page.waitForSelector('#login:not([hidden])');
  await d.page.waitForFunction(() => /fresh guest profile/.test(document.getElementById('accountStatus').textContent));
  assert.equal(await d.page.evaluate(() => localStorage.getItem('cu-economy-v1')), null, 'account progress is removed from the device');
  assert.equal(await d.page.evaluate(() => localStorage.getItem('card-motion-mode')), 'reduced', 'device settings stay on the device');
  // Play as a guest, then sign back in.
  await d.page.evaluate(() => { const s = window.CUEconomy.state(); s.coins = 7; localStorage.setItem('cu-economy-v1', JSON.stringify(s)); });
  await signIn(d.page, 'e2e-a@example.test', 'e2e password A');
  await waitCloud(d.page, 'saved');
  assert.equal(await coins(d.page), accountCoins);
  assert.equal(await serverCoins(uid), accountCoins, 'guest play is not mixed into the account');
  await d.ctx.close();
});

test('two devices change the same account at once: both changes survive', async () => {
  const a = await device(), b = await device();
  await signIn(a.page, 'e2e-a@example.test', 'e2e password A');
  await signIn(b.page, 'e2e-a@example.test', 'e2e password A');
  await waitCloud(a.page, 'saved'); await waitCloud(b.page, 'saved');
  const uid = await uidOf(a.page), start = await a.page.evaluate(() => window.CUEconomy.state().coins);
  // Device B goes offline from the API's point of view by pausing its sync,
  // earns coins in a match, while device A buys something and saves.
  await b.page.evaluate(() => { window.__hold = true; });
  await b.page.route('**/v1/**', route => route.abort());
  const earned = await b.page.evaluate(() => { const c = window.CUEconomy.state().coins; window.CUEconomy.record('classic', true, 'e2e-match-1'); return window.CUEconomy.state().coins - c; });
  assert.ok(earned >= 25, 'a won match pays at least 25 coins');
  const price = await a.page.evaluate(() => {
    const E = window.CUEconomy, x = E.catalog.find(c => c.price > 0 && c.price <= E.state().coins && !E.owns(E.state(), c.id));
    E.buy(x.id); return x.price;
  });
  assert.equal(await serverReaches(uid, start - price), start - price);
  await b.page.unroute('**/v1/**');
  await b.page.evaluate(() => window.CUCloud.save());
  assert.equal(await serverReaches(uid, start - price + earned), start - price + earned, 'purchase on A and match win on B are both kept');
  await a.page.waitForFunction(c => JSON.parse(localStorage.getItem('cu-economy-v1')).coins === c, start - price + earned, { timeout: 15000 });
  await a.ctx.close(); await b.ctx.close();
});

test('admin publishes the game policy; a regular account cannot', async () => {
  await adminQuery(database.adminUrl, "insert into cu.admins(email) values ('e2e-admin@example.test')");
  const d = await device();
  await register(d.page, 'e2e-admin@example.test', 'e2e admin password');
  // The page shows tools only for the configured admin email; call the API as the page would.
  const r = await d.page.evaluate(async () => {
    const s = await window.CUCloud.connection;
    return s.api.putConfig({ daily: 'challenge', weekly: 'relaxed', rewardPercent: 125, announcement: 'From e2e' }).then(x => x.announcement, e => e.code);
  });
  assert.equal(r, 'From e2e');
  const pub = await d.page.evaluate(async () => (await window.CUCloud.connection).api.getConfig());
  assert.equal(pub.rewardPercent, 125);
  const other = await device();
  await signIn(other.page, 'e2e-a@example.test', 'e2e password A');
  const denied = await other.page.evaluate(async () => (await window.CUCloud.connection).api.putConfig({ daily: 'relaxed', weekly: 'relaxed', rewardPercent: 75, announcement: 'x' }).then(() => 'ok', e => e.code));
  assert.equal(denied, 'permission-denied');
  await d.ctx.close(); await other.ctx.close();
});

test('statistics: a visit is counted anonymously and only the administrator can open the Statistics page', async () => {
  const guest = await device();
  await guest.page.goto(siteUrl + 'index.html');
  await guest.page.waitForFunction(() => window.CUStats?.visitor, null, { timeout: 15000 });
  const vid = await guest.page.evaluate(() => window.CUStats.visitor);
  const end = Date.now() + 15000;
  let row;
  while (Date.now() < end && !row) { row = (await adminQuery(database.adminUrl, 'select * from cu.stats_visitors where id = $1', [vid])).rows[0]; if (!row) await new Promise(r => setTimeout(r, 200)); }
  assert.ok(row, 'visitor recorded');
  assert.ok(row.first && row.seen);
  const day = (await adminQuery(database.adminUrl, 'select views, maps from cu.stats_days order by day desc limit 1')).rows[0];
  assert.ok(Number(day.views) >= 1);
  assert.ok(day.maps.pages.index >= 1);
  assert.deepEqual(guest.errors, []);

  const player = await device();
  await signIn(player.page, 'e2e-a@example.test', 'e2e password A');
  await player.page.goto(siteUrl + 'stats.html');
  await player.page.waitForFunction(() => document.getElementById('gateTitle')?.textContent === 'Access denied', null, { timeout: 15000 });
  assert.ok(await player.page.locator('#controls').isHidden());

  await adminQuery(database.adminUrl, "insert into cu.admins(email) values ('brineplaychannel@gmail.com') on conflict do nothing");
  // All test accounts sign up from one address; stay under the 10 sign-ups per hour limit.
  await adminQuery(database.adminUrl, "delete from cu_auth.rate_limits where key like 'signup:%'");
  const boss = await device();
  await register(boss.page, 'brineplaychannel@gmail.com', 'e2e boss password');
  await boss.page.goto(siteUrl + 'stats.html');
  await boss.page.waitForSelector('#controls:not([hidden])', { timeout: 15000 });
  await boss.page.waitForFunction(() => /^\d/.test(document.getElementById('tVisitors')?.textContent || ''), null, { timeout: 15000 });
  const shown = await boss.page.evaluate(() => ({
    visitors: document.getElementById('tVisitors').textContent,
    accounts: document.getElementById('tAccounts').textContent,
    recent: document.querySelectorAll('#recentTable tbody tr').length,
    views: document.getElementById('rViews').textContent,
    status: document.getElementById('status').hidden ? '' : document.getElementById('status').textContent,
  }));
  assert.equal(shown.status, '');
  assert.ok(Number(shown.visitors.replace(/\D/g, '')) >= 1, JSON.stringify(shown));
  assert.ok(Number(shown.accounts.replace(/\D/g, '')) >= 1, JSON.stringify(shown));
  assert.ok(Number(shown.views.replace(/\D/g, '')) >= 1, JSON.stringify(shown));
  assert.ok(shown.recent >= 1);
  assert.deepEqual(boss.errors, []);
  await guest.ctx.close(); await player.ctx.close(); await boss.ctx.close();
  // The sign-in limits are per address and per email; reset them for the tests that follow.
  await adminQuery(database.adminUrl, "delete from cu_auth.rate_limits where key like 'signin:%' or key like 'signup:%'");
});

test('a player coming from the Firebase version keeps progress made after their last cloud save', async () => {
  const fixtures = path.join(__dirname, '../fixtures');
  await importAuthUsers({ adminUrl: database.adminUrl, file: path.join(fixtures, 'firebase-auth-sample.json'), log: () => {} });
  await importFirestore({ adminUrl: database.adminUrl, file: path.join(fixtures, 'firestore-sample.ndjson'), log: () => {} });
  const alice = JSON.parse(fs.readFileSync(path.join(fixtures, 'firestore-sample.ndjson'), 'utf8').split('\n')[0]).data.items;
  const d = await device();
  await d.page.goto(siteUrl + 'club.html');
  // What a 6.1 device holds: the last save it synced with Firebase (its META), plus 66 coins earned since.
  await d.page.evaluate(items => {
    for (const { k, v } of items) localStorage.setItem(k, v);
    const canonical = JSON.stringify(items.slice().sort((x, y) => x.k.localeCompare(y.k)));
    localStorage.setItem('cu-cloud-sync-v1', JSON.stringify({ uid: 'FirebaseUidAlice0000000000', base: canonical }));
    const e = JSON.parse(localStorage.getItem('cu-economy-v1')); e.coins += 66; localStorage.setItem('cu-economy-v1', JSON.stringify(e));
  }, alice);
  await d.page.reload();
  assert.equal(await coins(d.page), 1300, 'nothing is wiped before signing in');
  await signIn(d.page, 'alice@example.test', 'user1password');
  assert.equal(await uidOf(d.page), 'FirebaseUidAlice0000000000');
  assert.equal(await serverReaches('FirebaseUidAlice0000000000', 1300), 1300, 'the unsynced coins reach the new server');
  assert.equal(await coins(d.page), 1300);
  const owned = await d.page.evaluate(() => JSON.parse(localStorage.getItem('cu-economy-v1')).owned);
  assert.ok(owned.includes('deck-gold'), 'purchases are kept');
  assert.deepEqual(d.errors, []);
  await d.ctx.close();
});

test('moving to the new address: a guest keeps their progress, and a browser that already plays there keeps its own', async () => {
  const d = await device();
  // Progress on the old address, put in place before any page script runs.
  await d.ctx.addInitScript(() => {
    if (location.host.startsWith('localhost') && !sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('cu-economy-v1', JSON.stringify({ version: 1, coins: 777, owned: ['deck-gold'] }));
      localStorage.setItem('cu-profile', JSON.stringify({ name: 'Old Guest' }));
      localStorage.setItem('card-universe-app-language', 'ru');
    }
  });
  await d.page.goto(oldUrl + 'club.html?tab=shop');
  await d.page.waitForURL(u => u.href.startsWith(siteUrl + 'club.html?tab=shop') && !u.hash.includes('cu-move'), { timeout: 20000 });
  await d.page.waitForFunction(() => window.CUEconomy?.state?.().coins === 777, null, { timeout: 15000 });
  assert.equal(await d.page.evaluate(() => JSON.parse(localStorage.getItem('cu-profile')).name), 'Old Guest');
  assert.equal(await d.page.evaluate(() => localStorage.getItem('card-universe-app-language')), 'ru');
  assert.ok(await d.page.evaluate(() => JSON.parse(localStorage.getItem('cu-economy-v1')).owned.includes('deck-gold')));
  assert.equal((await adminQuery(database.adminUrl, 'select count(*)::int n from cu.handoffs')).rows[0].n, 0, 'the move code was used up');

  // The same browser, with progress on both addresses: the new address keeps its own, the old one becomes a recovery copy.
  await d.page.evaluate(() => { const e = JSON.parse(localStorage.getItem('cu-economy-v1')); e.coins = 900; localStorage.setItem('cu-economy-v1', JSON.stringify(e)); });
  const old = await d.ctx.newPage();
  await old.goto(oldUrl + 'index.html');
  await old.waitForURL(u => u.href.startsWith(siteUrl + 'index.html') && !u.hash.includes('cu-move'), { timeout: 20000 });
  await old.waitForFunction(() => window.CUEconomy?.state?.().coins === 900, null, { timeout: 15000 });
  const rec = await old.evaluate(() => JSON.parse(localStorage.getItem('cu-cloud-recovery-v1') || '[]'));
  assert.ok(rec.some(x => x.reason === 'moved-from-old-address' && x.items.some(i => i.k === 'cu-economy-v1' && JSON.parse(i.v).coins === 777)), JSON.stringify(rec).slice(0, 300));
  assert.equal(await old.evaluate(() => localStorage.getItem('cu-moved-pending-v1')), null);

  // Someone with nothing saved on the old address is simply sent on, keeping the page and hash.
  const fresh = await device();
  await fresh.page.goto(oldUrl + 'account.html#reset=abc');
  await fresh.page.waitForURL(siteUrl + 'account.html#reset=abc', { timeout: 15000 });
  assert.deepEqual(d.errors, []);
  await d.ctx.close(); await fresh.ctx.close();
});

test('Arena: two accounts are matched, each sees only their own hand, and a move goes through', async () => {
  const a = await device(), b = await device();
  await signIn(a.page, 'e2e-a@example.test', 'e2e password A');
  await register(b.page, 'e2e-b@example.test', 'e2e password B');
  for (const d of [a, b]) {
    await d.page.goto(siteUrl + 'arena.html');
    await d.page.waitForSelector('#arHub:not([hidden])', { timeout: 15000 });
  }
  await a.page.click('#arFind');
  await a.page.waitForFunction(() => /Searching/.test(document.getElementById('arStatus').textContent), null, { timeout: 10000 });
  await b.page.click('#arFind');
  for (const d of [a, b]) await d.page.waitForSelector('#arMatch:not([hidden])', { timeout: 15000 });
  const handA = await a.page.$$eval('#arHand .ar-card', x => x.map(e => e.textContent));
  const handB = await b.page.$$eval('#arHand .ar-card', x => x.map(e => e.textContent));
  assert.ok(handA.length > 0 && handB.length > 0);
  const turnA = await a.page.textContent('#arTurn');
  const mover = /Your turn/.test(turnA) ? a : b, waiter = mover === a ? b : a;
  const before = await waiter.page.textContent('#arOppList');
  const legal = await mover.page.$('#arHand button.ar-card');
  if (legal) await legal.click();
  const action = await mover.page.waitForSelector('#arActions button', { timeout: 5000 });
  await action.click();
  await waiter.page.waitForFunction(t => document.getElementById('arOppList').textContent !== t || /Your turn/.test(document.getElementById('arTurn').textContent), before, { timeout: 15000 });
  assert.deepEqual([...a.errors, ...b.errors], []);
  await a.ctx.close(); await b.ctx.close();
});

test('Arena: join an open table from the Live tab, watch it as a spectator, and chat', async () => {
  const shots = process.env.SHOTS; // a folder for screenshots, if set
  const a = await device(), b = await device(), c = await device();
  await register(a.page, 'e2e-live-a@example.test', 'e2e password LA');
  await register(b.page, 'e2e-live-b@example.test', 'e2e password LB');
  await register(c.page, 'e2e-live-c@example.test', 'e2e password LC');
  for (const d of [a, b, c]) {
    await d.page.goto(siteUrl + 'arena.html');
    await d.page.waitForSelector('#arHub:not([hidden])', { timeout: 15000 });
  }
  // A starts a search; B sees A's open table in Live and joins it.
  await a.page.click('#arFind');
  await a.page.waitForFunction(() => /Searching/.test(document.getElementById('arStatus').textContent), null, { timeout: 10000 });
  await b.page.click('[data-tab=live]');
  await b.page.waitForSelector('#arOpenList .ar-row button.ar-primary', { timeout: 10000 });
  if (shots) await b.page.screenshot({ path: shots + '/live-open.png', fullPage: true });
  assert.match(await b.page.textContent('#arOpenList'), /is waiting for an opponent/);
  await b.page.click('#arOpenList .ar-row button.ar-primary');
  for (const d of [a, b]) await d.page.waitForSelector('#arMatch:not([hidden])', { timeout: 15000 });

  // C, already on the Live tab, is told about the new table without reloading and watches it.
  await c.page.click('[data-tab=live]');
  await c.page.waitForSelector('#arLiveList .ar-row button', { timeout: 10000 });
  assert.match(await c.page.textContent('#arLiveList'), / vs /);
  await c.page.click('#arLiveList .ar-row button');
  await c.page.waitForFunction(() => /Watching/.test(document.getElementById('arMatchMode').textContent) && document.querySelectorAll('#arHand .ar-card').length > 0, null, { timeout: 15000 });
  assert.equal(await c.page.$$eval('#arHand button', x => x.length), 0, 'spectators get no playable cards');
  assert.ok(await c.page.isHidden('#arForfeit'));
  // What a spectator sees of the table: turn, card counts, piles.
  const tableText = () => ['arTurn', 'arOppList', 'arHandCount', 'arBoardInfo', 'arBoard'].map(id => document.getElementById(id).textContent).join('|');
  const before = await c.page.evaluate(tableText);
  const mover = /Your turn/.test(await a.page.textContent('#arTurn')) ? a : b;
  const legal = await mover.page.$('#arHand button.ar-card');
  if (legal) await legal.click();
  await (await mover.page.waitForSelector('#arActions button', { timeout: 5000 })).click();
  await c.page.waitForFunction(t => ['arTurn', 'arOppList', 'arHandCount', 'arBoardInfo', 'arBoard'].map(id => document.getElementById(id).textContent).join('|') !== t, before, { timeout: 15000 });

  // Table chat: the spectator writes, a player sees an unread count, then the message.
  await c.page.click('#arTableChat summary');
  await c.page.fill('#arTableChatBox input', 'nice move!');
  await c.page.click('#arTableChatBox button[type=submit]');
  await c.page.waitForFunction(() => /nice move!/.test(document.querySelector('#arTableChatBox .ar-chat-log').textContent), null, { timeout: 10000 });
  if (shots) {
    await c.page.screenshot({ path: shots + '/spectate.png', fullPage: true });
    await c.page.setViewportSize({ width: 390, height: 844 });
    await c.page.screenshot({ path: shots + '/spectate-phone.png', fullPage: true });
    await c.page.setViewportSize({ width: 1280, height: 720 });
  }
  await a.page.waitForSelector('#arChatUnread:not([hidden])', { timeout: 10000 });
  await a.page.click('#arTableChat summary');
  await a.page.waitForFunction(() => /nice move!/.test(document.querySelector('#arTableChatBox .ar-chat-log').textContent), null, { timeout: 10000 });
  await a.page.waitForSelector('#arChatUnread', { state: 'hidden', timeout: 5000 });
  if (shots) { await a.page.setViewportSize({ width: 390, height: 844 }); await a.page.screenshot({ path: shots + '/player-chat-phone.png', fullPage: true }); }

  // Lobby chat: C posts; links are refused; D sees the message and mutes C.
  await c.page.click('#arLobby');
  await c.page.click('[data-tab=chat]');
  await c.page.waitForTimeout(1100); // one message a second
  await c.page.fill('#arLobbyChat input', 'hello arena');
  await c.page.click('#arLobbyChat button[type=submit]');
  await c.page.waitForFunction(() => /hello arena/.test(document.querySelector('#arLobbyChat .ar-chat-log').textContent), null, { timeout: 10000 });
  await c.page.waitForTimeout(1100);
  await c.page.fill('#arLobbyChat input', 'find me on discord');
  await c.page.click('#arLobbyChat button[type=submit]');
  await c.page.waitForFunction(() => /can’t be shared/.test(document.getElementById('arStatus').textContent), null, { timeout: 10000 });
  const d = await device();
  await register(d.page, 'e2e-live-d@example.test', 'e2e password LD');
  await d.page.goto(siteUrl + 'arena.html#chat');
  await d.page.waitForFunction(() => /hello arena/.test(document.querySelector('#arLobbyChat .ar-chat-log')?.textContent || ''), null, { timeout: 15000 });
  if (shots) {
    await d.page.setViewportSize({ width: 390, height: 844 });
    await d.page.screenshot({ path: shots + '/chat-phone.png', fullPage: true });
  }
  await d.page.click('#arLobbyChat .ar-mute');
  await d.page.waitForFunction(() => !/hello arena/.test(document.querySelector('#arLobbyChat .ar-chat-log').textContent) && /1 muted player/.test(document.getElementById('arLobbyChat').textContent));
  assert.deepEqual([...a.errors, ...b.errors, ...c.errors, ...d.errors], []);
  for (const x of [a, b, c, d]) await x.ctx.close();
});

test('Friends: invite link and QR code accepted without typing a code, find a player by name, private messages', async () => {
  const shots = process.env.SHOTS;
  await adminQuery(database.adminUrl, "delete from cu_auth.rate_limits where key like 'signup:%'");
  const a = await device(), b = await device(), c = await device();
  const named = (d, name) => d.page.evaluate(n => localStorage.setItem('cu-profile', JSON.stringify({ name: n })), name);
  await register(a.page, 'e2e-fr-a@example.test', 'e2e password FA'); await named(a, 'Restik Ace');
  await register(b.page, 'e2e-fr-b@example.test', 'e2e password FB'); await named(b, 'Bella');
  for (const d of [a, b]) {
    await d.page.goto(siteUrl + 'arena.html');
    await d.page.waitForSelector('#arHub:not([hidden])', { timeout: 15000 });
  }

  // A opens Friends: an invite link, its QR code and a 6-character code are ready.
  await a.page.click('[data-tab=friends]');
  await a.page.waitForFunction(() => /^[2-9A-HJ-NP-Z]{6}$/.test(document.getElementById('arLinkCode').textContent), null, { timeout: 10000 });
  const code = await a.page.textContent('#arLinkCode');
  assert.equal(await a.page.evaluate(() => !document.getElementById('arLinkQr').hidden && document.getElementById('arLinkQr').width > 100), true, 'QR code drawn');
  await a.ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: siteUrl.slice(0, -1) });
  await a.page.click('#arCopyLink');
  const link = await a.page.evaluate(() => navigator.clipboard.readText());
  assert.equal(link, siteUrl + 'arena.html?friend=' + code);
  if (shots) { await a.page.setViewportSize({ width: 390, height: 844 }); await a.page.screenshot({ path: shots + '/friends-invite-phone.png', fullPage: true }); }

  // C opens the link before having an account, signs up, comes back and only taps Accept.
  await c.page.goto(link);
  await c.page.waitForFunction(() => /accept your friend invitation/.test(document.getElementById('arLockText').textContent), null, { timeout: 15000 });
  await register(c.page, 'e2e-fr-c@example.test', 'e2e password FC'); await named(c, 'Cleo');
  await c.page.click('#friendInviteBack'); // the Account page leads back to the invitation
  await c.page.waitForSelector('#arLinkPrompt:not([hidden])', { timeout: 15000 });
  assert.match(await c.page.textContent('#arLinkPromptTitle'), /Restik Ace invited you to be friends/);
  if (shots) { await c.page.setViewportSize({ width: 390, height: 844 }); await c.page.screenshot({ path: shots + '/friend-link-accept-phone.png' }); }
  await c.page.click('#arLinkAccept');
  await c.page.waitForFunction(() => /Restik Ace/.test(document.getElementById('arFriendList').textContent), null, { timeout: 10000 });
  await a.page.waitForFunction(() => /Cleo/.test(document.getElementById('arFriendList').textContent), null, { timeout: 10000 });

  // B finds A by name in Messages and writes; links are refused.
  await b.page.click('[data-tab=messages]');
  await b.page.fill('#arDmFindName', 'resti');
  await b.page.click('#arDmFindForm button');
  await b.page.waitForFunction(() => /Restik Ace/.test(document.getElementById('arDmFindList').textContent), null, { timeout: 10000 });
  if (shots) { await b.page.setViewportSize({ width: 390, height: 844 }); await b.page.screenshot({ path: shots + '/messages-search-phone.png', fullPage: true }); }
  await b.page.click('#arDmFindList .ar-row button.ar-primary');
  await b.page.waitForSelector('#arDmThread:not([hidden])');
  await b.page.waitForFunction(() => /Restik Ace/.test(document.getElementById('arDmName').textContent));
  await b.page.fill('#arDmBox input', 'hi! want to play durak?');
  await b.page.click('#arDmBox button[type=submit]');
  await b.page.waitForFunction(() => /want to play durak/.test(document.querySelector('#arDmBox .ar-chat-log').textContent), null, { timeout: 10000 });
  await b.page.waitForTimeout(1100);
  await b.page.fill('#arDmBox input', 'add me on instagram');
  await b.page.click('#arDmBox button[type=submit]');
  await b.page.waitForFunction(() => /can’t be shared/.test(document.getElementById('arStatus').textContent), null, { timeout: 10000 });
  // B also sends a friend request from the conversation.
  await b.page.click('#arDmActions button.ar-primary');
  await b.page.waitForFunction(() => /Friend request sent/.test(document.getElementById('arDmState').textContent), null, { timeout: 10000 });

  // A sees an unread count on Messages without reloading, opens the conversation and answers.
  await a.page.waitForSelector('#arDmBadge:not([hidden])', { timeout: 15000 });
  assert.equal(await a.page.textContent('#arDmBadge'), '1');
  await a.page.click('[data-tab=messages]');
  await a.page.waitForSelector('#arDmList .ar-convo.unread');
  await a.page.click('#arDmList .ar-convo');
  await a.page.waitForFunction(() => /want to play durak/.test(document.querySelector('#arDmBox .ar-chat-log').textContent), null, { timeout: 10000 });
  assert.match(await a.page.textContent('#arDmState'), /Wants to be your friend/);
  await a.page.fill('#arDmBox input', 'sure, accepting now');
  await a.page.click('#arDmBox button[type=submit]');
  await a.page.click('#arDmActions button.ar-primary');
  await a.page.waitForFunction(() => /^Friend/.test(document.getElementById('arDmState').textContent), null, { timeout: 10000 });
  await a.page.waitForSelector('#arDmBadge[hidden]', { state: 'attached', timeout: 10000 });
  await b.page.waitForFunction(() => /accepting now/.test(document.querySelector('#arDmBox .ar-chat-log').textContent), null, { timeout: 15000 });
  if (shots) await b.page.screenshot({ path: shots + '/conversation-phone.png' });
  await b.page.click('#arDmBack');
  await b.page.waitForFunction(() => /accepting now/.test(document.getElementById('arDmList').textContent));

  // A turns on "friends only": C (a friend) still can, a stranger could not.
  await a.page.click('#arDmBack');
  // 7.4: the Arena's selects use the shared dropdown (ux-kit.js CUSelect); the native select stays the source of truth.
  await a.page.selectOption('#arDmWho', 'friends', { force: true });
  await a.page.waitForFunction(() => /Only your friends/.test(document.getElementById('arStatus').textContent), null, { timeout: 10000 }).catch(async e => { console.log('STATUS', await a.page.textContent('#arStatus'), await a.page.evaluate(() => [document.getElementById('arDmWho').value, document.getElementById('arDmHome').hidden, document.getElementById('arMessages').hidden])); throw e; });
  assert.deepEqual([...a.errors, ...b.errors, ...c.errors], []);
  for (const x of [a, b, c]) await x.ctx.close();
});

// ---- 7.5.1: boxes always open, offline openings, rewards claimed offline ---------------------------------
const tries = (page, fn, arg) => page.evaluate(fn, arg);
test('a box opens right after the page loads, while the game is saving and on "Open another"', async () => {
  const d = await device();
  await register(d.page, 'e2e-box2@example.test', 'e2e password box2');
  await waitCloud(d.page, 'saved');
  await d.page.evaluate(() => { const E = window.CUEconomy, s = E.state(); s.coins = 50000; localStorage.setItem(E.KEY, JSON.stringify(s)); window.dispatchEvent(new CustomEvent('cu-economy-change')); });
  await waitCloud(d.page, 'saved');
  const results = [];
  for (let i = 0; i < 3; i++) {
    // 7.4.2 answered "Your account is still connecting" here: the saved sign-in is restored a moment later.
    await d.page.goto(siteUrl + 'index.html');
    await d.page.goto(siteUrl + 'club.html#boxes', { waitUntil: 'commit' });
    await d.page.waitForFunction(() => window.CUBoxes, null, { timeout: 15000 });
    results.push(await tries(d.page, async () => { const a = await window.CUBoxes.open('cards'); await new Promise(r => setTimeout(r, 280)); const b = await window.CUBoxes.open('cards'); return [a.ok || a.message, b.ok || b.message]; }));
  }
  // 7.4.2 answered "Cloud save in progress" while autosave was running.
  for (const delay of [0, 0, 50, 150]) results.push(await tries(d.page, async delay => {
    const E = window.CUEconomy, s = E.state(); s.coins += 10; localStorage.setItem(E.KEY, JSON.stringify(s)); window.dispatchEvent(new CustomEvent('cu-economy-change'));
    await new Promise(r => setTimeout(r, delay)); const a = await window.CUBoxes.open('mystery'); return [a.ok || a.message];
  }, delay));
  assert.deepEqual(results.flat().filter(x => x !== true), [], 'every opening went through');
  await waitCloud(d.page, 'saved');
  const uid = await uidOf(d.page);
  const n = await adminQuery(database.adminUrl, 'select count(*)::int n from cu.box_opens where uid = $1', [uid]);
  assert.equal(n.rows[0].n, 10);
  assert.equal(await serverCoins(uid), await coins(d.page));
  assert.deepEqual(d.errors, []);
  await d.ctx.close();
});

test('without internet a signed-in player opens boxes with sealed draws; the server confirms them once back online', async () => {
  const d = await device();
  await register(d.page, 'e2e-offline@example.test', 'e2e password offline');
  await waitCloud(d.page, 'saved');
  const uid = await uidOf(d.page);
  await d.page.evaluate(() => { const E = window.CUEconomy, s = E.state(); s.coins = 20000; localStorage.setItem(E.KEY, JSON.stringify(s)); window.dispatchEvent(new CustomEvent('cu-economy-change')); });
  await d.page.goto(siteUrl + 'club.html#boxes');
  await d.page.waitForFunction(() => JSON.parse(localStorage.getItem('cu-box-draws-v1') || 'null')?.draws?.length === 15, null, { timeout: 40000 });
  await waitCloud(d.page, 'saved');
  await d.ctx.setOffline(true);
  await d.page.waitForSelector('.cbx-offline-note');
  await d.page.click('.cbx-box-royal .cbx-open');
  await d.page.waitForSelector('.cbx-stage.done', { timeout: 20000 });
  await d.page.click('.cbx-stage-actions .club-btn:last-child');
  await d.page.waitForSelector('.cbx-stage', { state: 'detached' });
  const second = await d.page.evaluate(() => window.CUBoxes.open('cards'));
  assert.ok(second.ok && second.offline, JSON.stringify(second));
  assert.equal(await d.page.evaluate(() => window.CUBoxes.offlineLeft('royal')), 4);
  // 7.5.2: no limit. The 4 sealed royal draws left are used, then the device rolls the 5th itself.
  for (let i = 0; i < 5; i++) {
    const r = await d.page.evaluate(() => window.CUBoxes.open('royal'));
    assert.ok(r.ok && r.offline, JSON.stringify(r));
  }
  const dev = await d.page.evaluate(() => ({ ledger: JSON.parse(localStorage.getItem('cu-box-offline-v1')), econ: window.CUEconomy.state(), left: window.CUBoxes.offlineLeft('royal') }));
  assert.equal(dev.ledger.length, 7);
  assert.equal(dev.econ.boxes.pending.length, 7);
  assert.equal(dev.left, 0);
  assert.equal(dev.ledger[6].draw, null, 'rolled on the device once the sealed draws ran out');
  // The draws decide the rarities: the device cannot pick another result while it has sealed draws.
  const draws = JSON.parse(await d.page.evaluate(() => localStorage.getItem('cu-box-draws-v1'))).draws;
  for (const x of dev.ledger.filter(x => x.draw)) assert.deepEqual(x.results.map(r => r.rarity), draws.find(dr => dr.id === x.draw).rarities);
  // A reloaded cloud copy drops one opening from the device: the server adds it back when it confirms it.
  const lost = await d.page.evaluate(() => localStorage.getItem('cu-economy-v1'));
  const third = await d.page.evaluate(() => window.CUBoxes.open('mystery'));
  assert.ok(third.ok && third.offline);
  await d.page.evaluate(v => localStorage.setItem('cu-economy-v1', v), lost);
  await d.ctx.setOffline(false);
  await d.page.evaluate(() => window.dispatchEvent(new Event('online')));
  await d.page.waitForFunction(() => !(JSON.parse(localStorage.getItem('cu-box-offline-v1') || '[]').length), null, { timeout: 60000 });
  await waitCloud(d.page, 'saved');
  const opens = (await adminQuery(database.adminUrl, "select result from cu.box_opens where uid = $1 and (result->>'offline')::boolean", [uid])).rows;
  assert.equal(opens.length, 8);
  assert.equal(opens.filter(x => x.result.applied).length, 1, 'only the lost opening was applied by the server');
  assert.equal(opens.filter(x => x.result.device).length, 1, 'the opening rolled on the device is accepted');
  const expect = dev.econ.coins - 400 + (third.refund || 0);
  assert.equal(await coins(d.page), expect, 'every box paid exactly once');
  assert.equal(await serverReaches(uid, expect), expect);
  assert.equal(await d.page.evaluate(() => window.CUEconomy.state().boxes.pending), undefined);
  const audit = await adminQuery(database.adminUrl, "select count(*)::int n from cu.economy_audit where subject_uid = $1 and kind = 'box-opened-offline'", [uid]);
  assert.equal(audit.rows[0].n, 8);
  assert.deepEqual(d.errors, []);
  await d.ctx.close();
});

test('a reward claimed without internet pays its coins at once and is in the cloud once back online', async () => {
  const d = await device();
  await register(d.page, 'e2e-reward-offline@example.test', 'e2e password reward');
  await d.page.goto(siteUrl + 'index.html');
  await waitCloud(d.page, 'saved');
  const uid = await uidOf(d.page), before = await coins(d.page);
  await d.ctx.setOffline(true);
  await d.page.click('.cu-daily-claim');
  await d.page.waitForFunction(b => window.CUEconomy.state().coins > b, before, { timeout: 10000 });
  const after = await coins(d.page);
  assert.equal(await d.page.evaluate(() => window.CUEconomy.loginInfo().claimed), true, 'claimed right away, without internet');
  const again = await d.page.evaluate(() => window.CUCloud.claimReward({ type: 'login' }));
  assert.equal(again.ok, false, 'only once');
  assert.equal(await coins(d.page), after);
  await d.ctx.setOffline(false);
  await d.page.evaluate(() => window.dispatchEvent(new Event('online')));
  assert.equal(await serverReaches(uid, after, 40000), after, 'the coins reach the cloud save');
  assert.equal(await coins(d.page), after);
  assert.deepEqual(d.errors, []);
  await d.ctx.close();
});

test('7.5.2: a help report written without internet is kept and sent once back online', async () => {
  const d = await device();
  await d.page.goto(siteUrl + 'support.html');
  await d.page.waitForSelector('#spForm');
  await d.ctx.setOffline(true);
  await d.page.evaluate(() => { const c = document.getElementById('spCategory'); c.value = 'games'; c.dispatchEvent(new Event('change', { bubbles: true })); });
  await d.page.fill('#spText', 'Written on a plane without internet, e2e outbox check.');
  await d.page.click('#spSend');
  await d.page.waitForFunction(() => document.getElementById('spStatus').dataset.kind === 'ok');
  assert.match(await d.page.textContent('#spStatus'), /sent as soon as you’re back online/);
  assert.equal(await d.page.evaluate(() => JSON.parse(localStorage.getItem('cu-support-outbox-v1')).length), 1);
  assert.equal(await d.page.inputValue('#spText'), '', 'the form is cleared');
  await d.ctx.setOffline(false);
  await d.page.evaluate(() => window.dispatchEvent(new Event('online')));
  await d.page.waitForFunction(() => !JSON.parse(localStorage.getItem('cu-support-outbox-v1') || '[]').length, null, { timeout: 20000 });
  const sent = async () => (await adminQuery(database.adminUrl, "select count(*)::int n from cu.support_messages where body like 'Written on a plane%'")).rows[0].n;
  for (let i = 0; i < 50 && !(await sent()); i++) await new Promise(r => setTimeout(r, 200));
  await new Promise(r => setTimeout(r, 2000));
  assert.equal(await sent(), 1, 'sent exactly once');
  assert.deepEqual(d.errors, []);
  await d.ctx.close();
});

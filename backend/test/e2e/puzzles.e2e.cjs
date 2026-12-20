'use strict';
// Daily puzzles against a local API and a fresh PostgreSQL database, in headless Chromium.
// Run: npm run test:e2e  (or: node --test test/e2e/puzzles.e2e.cjs)
// A signed-in player solves today's puzzle on the real table; the reward reaches the cloud save once.
// A second device of the same account cannot claim it again, and a solve sent while offline is not paid
// twice when the other device already claimed the same puzzle.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');
const { freshDatabase, startApi, adminQuery } = require('../helpers');
const drive = require('../../../dev/puzzles/drive.cjs');

const SITE_SRC = path.join(__dirname, '../../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain', '.woff2': 'font/woff2' };
let database, api, site, siteUrl, browser, dir;

test.before(async () => {
  database = await freshDatabase();
  const port = await new Promise(r => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
  siteUrl = `http://127.0.0.1:${port}/`;
  api = await startApi(database, { env: { ALLOWED_ORIGINS: siteUrl.slice(0, -1), SITE_URL: siteUrl } });
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cu-puzzles-'));
  for (const f of fs.readdirSync(SITE_SRC)) {
    if (f === 'backend' || f === 'dev' || f.startsWith('.')) continue;
    fs.cpSync(path.join(SITE_SRC, f), path.join(dir, f), { recursive: true });
  }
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

async function device() {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1366, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  return { ctx, page, errors };
}
const waitCloud = (page, kind) => page.waitForFunction(k => window.CUCloud?.state?.kind === k, kind, { timeout: 15000 });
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
async function register(page, email, password) {
  await page.goto(siteUrl + 'account.html');
  await page.waitForSelector('#login:not([hidden])');
  await page.fill('#email', email);
  await page.fill('#password', password);
  await page.click('#register');
  await page.waitForSelector('#signed:not([hidden])');
  const mail = api.mailer.sent.filter(m => m.to === email).at(-1);
  await page.goto(/(http\S+#verify=\S+)/.exec(mail.text)[1]);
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
async function openPuzzle(page, date, level) {
  await page.goto(siteUrl + 'puzzles.html');
  await page.waitForSelector('#pzToday .pz-level');
  await page.goto(siteUrl + 'puzzles.html#play=' + date + ':' + level);
  await page.waitForSelector('#pzPlay:not([hidden])');
}

test('signed in: a solved daily puzzle pays once, on every device of the account', async () => {
  const a = await device(), b = await device();
  await register(a.page, 'puzzle@example.test', 'puzzle password 1');
  await waitCloud(a.page, 'saved');
  const uid = await a.page.evaluate(() => window.CUCloud.user.uid);
  const start = await serverCoins(uid);
  const today = await a.page.evaluate(() => { CUPuzzles.useClock(() => Date.now()); return CUPuzzles.today(); });
  const day = drive.dayOf(today);

  // Device A solves today's beginner puzzle on the table.
  await openPuzzle(a.page, today, 'beginner');
  await drive.solveByLine(a.page, day[0]);
  await a.page.waitForFunction(() => /\+20/.test(document.querySelector('.pz-reward-line')?.textContent || ''), null, { timeout: 15000 });
  assert.equal(await serverReaches(uid, start + 20), start + 20, 'the reward reaches the cloud save');
  const again = await a.page.evaluate(d => CUPuzzles.submit({ date: d, level: 'beginner', h: 0, t: 1, ms: 4000 }), today);
  assert.equal(again.ok, false, 'a second claim on the same device is refused');

  // Device B, same account: the puzzle shows as solved and cannot be claimed again.
  await signIn(b.page, 'puzzle@example.test', 'puzzle password 1');
  await waitCloud(b.page, 'saved');
  await b.page.goto(siteUrl + 'puzzles.html');
  await b.page.waitForSelector('#pzToday .pz-level');
  assert.ok(await b.page.evaluate(d => !!CUPuzzles.solved(CUEconomy.state(), d, 'beginner'), today));
  const onB = await b.page.evaluate(d => CUPuzzles.submit({ date: d, level: 'beginner', h: 0, t: 1, ms: 4000 }), today);
  assert.equal(onB.ok, false, 'the other device cannot claim it again');

  // Device B loses its connection and solves the intermediate puzzle; device A solves it too and is paid.
  await b.page.evaluate(() => { window.__hold = true; });
  await b.page.route('**/v1/**', route => route.abort());
  await openPuzzle(b.page, today, 'intermediate');
  await drive.solveByLine(b.page, day[1]);
  await b.page.waitForFunction(() => !/Saving/.test(document.querySelector('.pz-reward-line')?.textContent || ''), null, { timeout: 20000 });
  assert.equal((await b.page.evaluate(() => CUPuzzles.pending())).length, 1, 'the offline solve waits on the device');
  await openPuzzle(a.page, today, 'intermediate');
  await drive.solveByLine(a.page, day[1]);
  assert.equal(await serverReaches(uid, start + 50), start + 50);

  // Device B comes back and sends its waiting solve: it is not paid a second time.
  await b.page.unroute('**/v1/**');
  await b.page.evaluate(() => { window.__hold = false; });
  const retry = await b.page.evaluate(() => CUPuzzles.retryPending());
  assert.equal(retry.length, 1);
  assert.equal(retry[0].ok, false, 'already paid on the other device');
  assert.equal((await b.page.evaluate(() => CUPuzzles.pending())).length, 0, 'nothing is left waiting');
  await b.page.evaluate(() => window.CUCloud.save());
  await new Promise(r => setTimeout(r, 1500));
  assert.equal(await serverCoins(uid), start + 50, 'two solves, paid exactly once each');
  const z = await b.page.evaluate(d => CUEconomy.state().puzzles.days[d], today);
  assert.ok(z.b && z.i, 'both solves are in the save on device B');
  assert.deepEqual(a.errors, []);
  assert.deepEqual(b.errors, []);
  await a.ctx.close(); await b.ctx.close();
});

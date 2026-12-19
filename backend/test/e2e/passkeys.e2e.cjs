'use strict';
// Passkeys on the real Account page, in headless Chromium with a virtual
// platform authenticator (what Face ID, a fingerprint reader or Windows Hello
// look like to the page). WebAuthn needs a domain, so the site runs on
// http://localhost. Run: npm run test:e2e
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');
const { freshDatabase, startApi, adminQuery } = require('../helpers');

const SITE_SRC = path.join(__dirname, '../../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' };
let database, api, site, siteUrl, browser, dir;

test.before(async () => {
  database = await freshDatabase();
  const port = await new Promise(r => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
  siteUrl = `http://localhost:${port}/`;
  api = await startApi(database, { env: { ALLOWED_ORIGINS: `http://localhost:${port}`, SITE_URL: siteUrl } });
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cu-site-'));
  for (const f of fs.readdirSync(SITE_SRC)) if (f !== 'backend' && !f.startsWith('.')) fs.cpSync(path.join(SITE_SRC, f), path.join(dir, f), { recursive: true });
  fs.writeFileSync(path.join(dir, 'account-config.js'), `window.CARD_UNIVERSE_API=${JSON.stringify({ url: api.base })};`);
  await new Promise(r => { site = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = path.join(dir, p.endsWith('/') ? p + 'index.html' : p);
    if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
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
});

// A browser with a built-in authenticator that verifies the user (Face ID / fingerprint).
async function device({ withAuthenticator = true } = {}) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  let authenticatorId = null;
  if (withAuthenticator) {
    ({ authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
      protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true,
    } }));
  }
  return { ctx, page, errors, cdp, authenticatorId };
}
const statusText = page => page.textContent('#accountStatus');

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

test('add a passkey on the Account page, sign out, sign back in with it, remove it', async () => {
  const d = await device();
  await register(d.page, 'pk-e2e@example.test', 'e2e password PK');
  const uid = await d.page.evaluate(() => window.CUCloud.user.uid);
  await d.page.waitForSelector('#passkeys:not([hidden])');
  await d.page.waitForFunction(() => /No passkeys yet/.test(document.getElementById('passkeyNote').textContent));
  await d.page.click('#addPasskey');
  await d.page.waitForSelector('#passkeyList li');
  assert.match(await statusText(d.page), /Passkey added/);
  assert.equal(await d.page.locator('#passkeyList li').count(), 1);
  const { credentials } = await d.cdp.send('WebAuthn.getCredentials', { authenticatorId: d.authenticatorId });
  assert.equal(credentials.length, 1);
  assert.equal(credentials[0].rpId, 'localhost');
  assert.equal(credentials[0].isResidentCredential, true);
  assert.ok(api.mailer.sent.some(m => m.to === 'pk-e2e@example.test' && /passkey was added/.test(m.subject)), 'owner is told by email');
  await d.page.screenshot({ path: path.join(os.tmpdir(), 'cu-passkeys-account.png'), fullPage: true });

  await d.page.click('#logout');
  await d.page.waitForSelector('#login:not([hidden])');
  await d.page.waitForSelector('#passkeySignIn:not([hidden])');
  await d.page.screenshot({ path: path.join(os.tmpdir(), 'cu-passkeys-signin.png'), fullPage: true });
  await d.page.click('#passkeySignIn');
  await d.page.waitForSelector('#signed:not([hidden])');
  assert.equal(await d.page.evaluate(() => window.CUCloud.user.uid), uid);
  assert.match(await statusText(d.page), /Signed in with your passkey/);
  await d.page.waitForFunction(() => window.CUCloud?.state?.kind === 'saved', null, { timeout: 15000 });

  // Reloading keeps the session, like any other sign-in.
  await d.page.reload();
  await d.page.waitForSelector('#signed:not([hidden])');
  await d.page.waitForSelector('#passkeyList li');
  assert.match(await d.page.textContent('#passkeyList'), /last used/);

  await d.page.click('#passkeyList li button');
  await d.page.waitForFunction(() => !document.querySelector('#passkeyList li'));
  assert.match(await statusText(d.page), /Passkey removed/);
  const creds = async () => (await d.cdp.send('WebAuthn.getCredentials', { authenticatorId: d.authenticatorId })).credentials.length;
  assert.equal(await creds(), 0, 'the browser was told to forget the removed passkey');

  // A passkey removed elsewhere (another device) while this device still has it.
  await d.page.click('#addPasskey');
  await d.page.waitForSelector('#passkeyList li');
  assert.equal(await creds(), 1);
  await adminQuery(database.adminUrl, 'delete from cu_auth.passkeys where user_id = $1', [uid]);
  await d.page.click('#logout');
  await d.page.waitForSelector('#login:not([hidden])');
  await d.page.click('#passkeySignIn');
  await d.page.waitForFunction(() => /no longer linked/.test(document.getElementById('accountStatus').textContent));
  assert.equal(await creds(), 0, 'the browser was told this passkey is unknown');
  assert.ok(await d.page.isVisible('#login'), 'still signed out');
  assert.deepEqual(d.errors, []);
  await d.ctx.close();
});

test('a device without a passkey: cancelling explains what to do, and email sign-in still works', async () => {
  const d = await device();
  await d.page.goto(siteUrl + 'account.html');
  await d.page.waitForSelector('#passkeySignIn:not([hidden])');
  assert.equal(await d.page.getAttribute('#email', 'autocomplete'), 'username webauthn', 'passkeys are offered in the email autofill');
  await d.page.click('#passkeySignIn');
  await d.page.waitForFunction(() => /cancelled/.test(document.getElementById('accountStatus').textContent), null, { timeout: 20000 });
  assert.match(await statusText(d.page), /add one under Passkeys/);
  await d.page.fill('#email', 'pk-e2e@example.test');
  await d.page.fill('#password', 'e2e password PK');
  await d.page.click('#loginForm button[type=submit]');
  await d.page.waitForSelector('#signed:not([hidden])');
  assert.deepEqual(d.errors, []);
  await d.ctx.close();
});

test('an unverified account sees why it cannot add a passkey yet', async () => {
  const d = await device();
  await d.page.goto(siteUrl + 'account.html');
  await d.page.waitForSelector('#login:not([hidden])');
  await d.page.fill('#email', 'pk-unverified@example.test');
  await d.page.fill('#password', 'e2e password U');
  await d.page.click('#register');
  await d.page.waitForSelector('#signed:not([hidden])');
  await d.page.waitForSelector('#passkeys:not([hidden])');
  assert.equal(await d.page.isVisible('#addPasskey'), false);
  assert.match(await d.page.textContent('#passkeyNote'), /Verify your email to add a passkey/);
  assert.deepEqual(d.errors, []);
  await d.ctx.close();
});

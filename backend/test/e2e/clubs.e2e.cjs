'use strict';
// 7.0 player clubs, end to end: two verified accounts in headless Chromium
// against a local API and a fresh database. Ann creates a private club, Ben
// asks to join, Ann approves, they chat, Ben finishes a match on another page
// and the club quest moves on Ann's screen, Ben reports a message and an
// administrator removes it from admin.html. Set CLUB_SHOTS=<dir> to keep
// phone and desktop screenshots. Run: npm run test:e2e
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');
const { freshDatabase, startApi, verifiedUser, adminQuery } = require('../helpers');

const SITE_SRC = path.join(__dirname, '../../..');
const SHOTS = process.env.CLUB_SHOTS || '';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain', '.woff2': 'font/woff2' };
let database, api, site, siteUrl, browser, dir;

test.before(async () => {
  database = await freshDatabase();
  const port = await new Promise(r => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
  siteUrl = `http://127.0.0.1:${port}/`;
  api = await startApi(database, { env: { ALLOWED_ORIGINS: siteUrl.slice(0, -1), SITE_URL: siteUrl } });
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cu-clubs-site-'));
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

async function device(session, viewport) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport, deviceScaleFactor: 1 });
  await ctx.addInitScript(s => { if (!localStorage.getItem('cu-auth-session-v1')) localStorage.setItem('cu-auth-session-v1', s); }, JSON.stringify(session));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  return { ctx, page, errors };
}
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(450); fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: false }); } };
const tabOn = (page, name) => page.waitForSelector(`#clTabs [data-tab=${name}].on`);

test('two players: private club, request, approval, chat, match contribution, quest progress, report and admin review', async () => {
  const ann = await verifiedUser(api, 'ann.club@example.test');
  const ben = await verifiedUser(api, 'ben.club@example.test');
  const phone = { width: 390, height: 844 }, desktop = { width: 1366, height: 900 };
  const A = await device(ann, phone), B = await device(ben, desktop);

  // A guest sees what clubs are and a sign-in button.
  const G = await browser.newContext({ serviceWorkers: 'block', viewport: phone, deviceScaleFactor: 1 });
  const g = await G.newPage();
  await g.goto(siteUrl + 'clubs.html');
  await g.waitForSelector('#clGuest:not([hidden])');
  assert.equal(await g.getAttribute('#clSignIn', 'href'), 'account.html');
  await shot(g, 'guest-phone');
  await G.close();

  // Ann creates a private club with the live preview.
  await A.page.goto(siteUrl + 'clubs.html');
  await tabOn(A.page, 'find');
  await shot(A.page, 'find-empty-phone');
  await A.page.click('#clCreate');
  await A.page.fill('#clName', 'Night Owls');
  await A.page.fill('#clDesc', 'Late-night Durak and UNO. Be kind!');
  await A.page.click('[data-public="0"]');
  await A.page.click('[data-emblem="8"]');
  await A.page.click('[data-color="0:12"]').catch(() => {}); // locked at level 1: ignored
  await A.page.click('[data-color="0:3"]');
  await A.page.click('[data-color="1:1"]');
  assert.match(await A.page.textContent('#clPreview'), /Night Owls/);
  assert.equal(await A.page.inputValue('#clName'), 'Night Owls');
  assert.equal(await A.page.inputValue('#clDesc'), 'Late-night Durak and UNO. Be kind!');
  await shot(A.page, 'create-phone');
  await A.page.click('#clSave');
  await tabOn(A.page, 'club');
  await A.page.waitForSelector('#clHero:not([hidden])');
  assert.equal(await A.page.textContent('#clHero h2'), 'Night Owls');
  assert.equal(await A.page.textContent('#clHero .cl-desc'), 'Late-night Durak and UNO. Be kind!');
  await shot(A.page, 'club-phone');

  // Ben finds it and asks to join.
  await B.page.goto(siteUrl + 'clubs.html#find');
  await tabOn(B.page, 'find');
  await B.page.fill('#clFindQ', 'owls');
  await B.page.click('#clFindForm button');
  await B.page.waitForSelector('.cl-club');
  await shot(B.page, 'find-desktop');
  await B.page.click('.cl-club');
  await B.page.waitForSelector('#clJoin');
  assert.match(await B.page.textContent('#clJoin'), /Ask to join/);
  await shot(B.page, 'detail-desktop');
  await B.page.click('#clJoin');
  await B.page.waitForSelector('[data-cancel]');

  // Ann sees the request (realtime), approves it.
  await A.page.waitForFunction(() => !document.getElementById('clMemberBadge').hidden, null, { timeout: 15000 });
  await A.page.click('#clTabs [data-tab=members]');
  await A.page.waitForSelector('[data-accept]');
  await shot(A.page, 'members-request-phone');
  await A.page.click('[data-accept]');
  await A.page.waitForFunction(() => document.querySelectorAll('.cl-members li').length === 2, null, { timeout: 15000 });

  // Ben is now a member: his page switches to the club.
  await B.page.waitForSelector('#clHero:not([hidden])', { timeout: 15000 });
  await B.page.click('#clTabs [data-tab=chat]');
  await B.page.fill('#clChatText', 'Hello owls!');
  await B.page.click('#clChatSend');
  await B.page.waitForFunction(() => /Hello owls!/.test(document.getElementById('clChatList').textContent));
  await A.page.click('#clTabs [data-tab=chat]');
  await A.page.waitForFunction(() => /Hello owls!/.test(document.getElementById('clChatList').textContent), null, { timeout: 15000 });
  await A.page.fill('#clChatText', 'Welcome, Ben! Buy cheap coins here');
  await A.page.click('#clChatSend');
  await B.page.waitForFunction(() => /Welcome, Ben/.test(document.getElementById('clChatList').textContent), null, { timeout: 15000 });
  await shot(A.page, 'chat-phone');
  await shot(B.page, 'chat-desktop');

  // Ben finishes a match on another page: it is queued and sent to the club.
  const L = await B.ctx.newPage();
  await L.goto(siteUrl + 'library.html');
  await L.waitForFunction(() => window.CUClubCore && window.CUEconomy);
  await L.waitForFunction(() => JSON.parse(localStorage.getItem('cu-club-queue-v1') || '{}').club);
  await L.evaluate(() => { CUEconomy.record('durak', true, 'solo:e2e-club-1'); CUEconomy.record('durak', true, 'solo:e2e-club-1'); });
  assert.equal(await L.evaluate(() => CUClubCore.queued()), 1, 'the same match is queued once');
  await L.evaluate(() => CUClubCore.flush());
  await L.waitForFunction(() => CUClubCore.queued() === 0, null, { timeout: 15000 });
  await L.close();
  // Ann's quest list moves without reloading the page.
  await A.page.click('#clTabs [data-tab=quests]');
  await A.page.waitForFunction(() => /1 \/ \d+/.test(document.querySelector('.cl-quest').textContent), null, { timeout: 20000 });
  await shot(A.page, 'quests-phone');
  await B.page.click('#clTabs [data-tab=quests]');
  await B.page.waitForFunction(() => /You: 1/.test(document.querySelector('.cl-quest').textContent), null, { timeout: 15000 });
  await shot(B.page, 'quests-desktop');

  // Ben reports Ann's message.
  await B.page.click('#clTabs [data-tab=chat]');
  await B.page.waitForSelector('.cl-msg:not(.mine) .cl-msg-more');
  await B.page.click('.cl-msg:not(.mine) .cl-msg-more');
  await B.page.click('#clDialogBody [data-i="0"]');
  await B.page.click('input[value=spam]');
  await shot(B.page, 'report-desktop');
  await B.page.click('#clSendReport');
  await B.page.waitForFunction(() => /moderators/.test(document.getElementById('clToast').textContent));

  // Members, ranks and the club page on desktop.
  await B.page.click('#clTabs [data-tab=members]');
  await shot(B.page, 'members-desktop');
  await B.page.click('#clTabs [data-tab=ranks]');
  await B.page.waitForSelector('.cl-board li');
  await shot(B.page, 'ranks-desktop');
  await B.page.click('#clTabs [data-tab=club]');
  await shot(B.page, 'club-desktop');
  await A.page.click('#clTabs [data-tab=ranks]');
  await A.page.waitForSelector('.cl-board li');
  await shot(A.page, 'ranks-phone');

  // The club badge shows on the Arena profile.
  const Q = await A.ctx.newPage();
  await Q.goto(siteUrl + 'arena.html');
  await Q.click('[data-tab=chat]');
  await Q.fill('#arLobbyChat input', 'Hi Arena!');
  await Q.press('#arLobbyChat input', 'Enter');
  await Q.waitForFunction(() => /Hi Arena!/.test(document.getElementById('arLobbyChat').textContent));
  await Q.close();
  const R = await B.ctx.newPage();
  R.on('pageerror', e => B.errors.push(e.message));
  await R.goto(siteUrl + 'arena.html');
  await R.click('[data-tab=chat]');
  await R.click('#arLobbyChat button.ar-name', { timeout: 20000 });
  await R.waitForSelector('#arProfile .ar-profile-club', { timeout: 15000 });
  assert.match(await R.textContent('#arProfile .ar-profile-club'), /Night Owls/);
  await shot(R, 'arena-profile-desktop');
  await R.close();

  // An administrator reviews the report in admin.html and removes the message.
  await adminQuery(database.adminUrl, 'insert into cu.admins(email) values ($1) on conflict do nothing', ['ann.club@example.test']);
  await A.page.goto(siteUrl + 'admin.html');
  await A.page.waitForSelector('#clubReports .cl-report', { timeout: 20000 });
  assert.match(await A.page.textContent('#clubReports'), /Buy cheap coins/);
  await shot(A.page, 'admin-reports-phone');
  await A.page.click('#clubReports [data-act="removeMessage"]');
  await A.page.waitForFunction(() => !document.querySelector('#clubReports .cl-report'), null, { timeout: 15000 });
  const rows = (await api.call('GET', '/v1/clubs/chat', undefined, ben.accessToken)).body.data.rows;
  assert.deepEqual(rows.map(r => r.text), ['Hello owls!']);

  assert.deepEqual(A.errors, []); assert.deepEqual(B.errors, []);
  await A.ctx.close(); await B.ctx.close();
});

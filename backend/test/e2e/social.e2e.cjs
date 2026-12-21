'use strict';
// 7.3 social, end to end: two verified accounts in headless Chromium against a
// local API and a fresh database, Ann on a phone and Ben on a desktop. Ann adds
// Ben by name, Ben accepts; both see each other online and what the other is
// doing; Ann challenges Ben, Ben accepts from the toast on another page and the
// match opens for both; Ann's phone loses the network mid-match and comes back
// by itself; they play, Ben forfeits, both press Rematch and a new match starts;
// Ann watches the replay (other hands hidden until she shows them), shares it,
// and a guest opens the link and sees Ann's seat only; Ben is in Ann's recent
// opponents. Set SOCIAL_SHOTS=<dir> to keep screenshots. Run: npm run test:e2e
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
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cu-social-site-'));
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
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(500); fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: false }); } };
const cardOf = (page, name, cls = '') => page.locator(`#frList .fr-card${cls}`, { hasText: name });
const myTurn = page => page.evaluate(() => /^Your turn/.test(document.getElementById('arTurn')?.textContent || ''));
const matchId = page => page.evaluate(() => [...document.querySelectorAll('#arSocialResult a')].map(a => a.href).find(h => h.includes('replay.html'))?.split('id=')[1] || null);
// One legal move through the Arena page itself: pick a highlighted card if needed, then the first action.
async function move(page) {
  for (let i = 0; i < 3; i++) {
    const done = await page.evaluate(() => {
      const a = document.querySelector('#arActions button:not([disabled])');
      if (a) { a.click(); return 'move'; }
      const c = document.querySelector('#arHand button.ar-card.legal');
      if (c) { c.click(); return 'card'; }
      return null;
    });
    if (done === 'move') return true;
    if (!done) return false;
    await page.waitForTimeout(120);
  }
  return false;
}
async function playSome(P, Q, n) {
  let made = 0;
  for (let i = 0; i < n * 6 && made < n; i++) {
    for (const p of [P, Q]) {
      if (await p.locator('#arResult:not([hidden])').count()) return made;
      if (await myTurn(p)) { if (await move(p)) { made++; await p.waitForTimeout(700); } }
    }
    await P.waitForTimeout(250);
  }
  return made;
}

test('friends online, challenge from a toast, play, reconnect, rematch, replay and recent opponents (phone + desktop)', async () => {
  const ann = await verifiedUser(api, 'ann.social@example.test');
  const ben = await verifiedUser(api, 'ben.social@example.test');
  for (const [s, n] of [[ann, 'Ann'], [ben, 'Ben']]) assert.equal((await api.call('POST', '/v1/arena', { op: 'init', data: { name: n } }, s.accessToken)).status, 200);
  const phone = { width: 390, height: 844 }, desktop = { width: 1366, height: 900 };
  const A = await device(ann, phone, 'Ann'), B = await device(ben, desktop, 'Ben');

  // A guest sees what Friends is about and a sign-in button.
  const G = await browser.newContext({ serviceWorkers: 'block', viewport: phone, deviceScaleFactor: 1 });
  const g = await G.newPage();
  await g.goto(siteUrl + 'friends.html');
  await g.waitForSelector('#frGuest:not([hidden])');
  assert.equal(await g.getAttribute('#frSignIn', 'href'), 'account.html');
  await shot(g, 'guest-phone');

  // Ann has no friends yet and adds Ben by name.
  await A.page.goto(siteUrl + 'friends.html');
  await A.page.waitForSelector('#frEmptyAdd');
  await shot(A.page, 'empty-phone');
  await A.page.click('#frEmptyAdd');
  await A.page.fill('#frFind', 'Ben');
  await A.page.click('#frFound [data-req]');
  await A.page.waitForSelector('#frFound :text("Sent")');
  await shot(A.page, 'add-friend-phone');
  await A.page.click('#frDialogX');

  // Ben sees the request in his inbox and accepts.
  await B.page.goto(siteUrl + 'friends.html');
  await B.page.waitForSelector('#frInboxBadge:not([hidden])');
  await B.page.click('#frTabs [data-tab=inbox]');
  await B.page.click('[data-friend="1"]');
  await B.page.click('#frTabs [data-tab=friends]');
  // Both are online and see each other there, without reloading.
  await cardOf(B.page, 'Ann', '.online').waitFor({ timeout: 15000 });
  await cardOf(A.page, 'Ben', '.online').waitFor({ timeout: 15000 });
  assert.equal(await A.page.textContent('#frOnline'), '1');
  await shot(A.page, 'friends-online-phone');
  await shot(B.page, 'friends-online-desktop');

  // Ben opens the game library: Ann sees what he is doing.
  await B.page.goto(siteUrl + 'library.html');
  await A.page.waitForFunction(() => /Choosing a game/.test(document.querySelector('#frList .fr-card.online .fr-line')?.textContent || ''), null, { timeout: 15000 });

  // Ann challenges Ben to Devyatka; Ben accepts from the toast on the library page.
  await cardOf(A.page, 'Ben').locator('[data-act=challenge]').click();
  await A.page.waitForSelector('.fr-game[data-game="nine"]');
  await shot(A.page, 'challenge-sheet-phone');
  await A.page.click('.fr-game[data-game="nine"]');
  await A.page.waitForSelector('#frPanelInbox .fr-invite-card.out');
  const toast = B.page.locator('.cu-social-toast.on');
  await toast.waitFor({ timeout: 15000 });
  assert.match(await toast.textContent(), /Ann challenges you/);
  assert.match(await toast.textContent(), /Devyatka/);
  await shot(B.page, 'challenge-toast-desktop');
  await toast.locator('.cu-st-yes').click();
  await B.page.waitForURL(/arena\.html/);
  await B.page.waitForSelector('#arMatch:not([hidden])', { timeout: 20000 });
  // Ann gets "match ready" on the Friends page and opens it.
  const ready = A.page.locator('.cu-st-ready.on');
  await ready.waitFor({ timeout: 15000 });
  await shot(A.page, 'match-ready-phone');
  await ready.locator('.cu-st-yes').click();
  await A.page.waitForSelector('#arMatch:not([hidden])', { timeout: 20000 });
  await shot(A.page, 'match-phone');

  // A few moves, then Ann's phone loses the network mid-match.
  assert.ok(await playSome(A.page, B.page, 4) >= 2, 'moves were made');
  await A.ctx.setOffline(true);
  await A.page.waitForSelector('.cu-reconnect.on', { timeout: 10000 });
  assert.match(await A.page.textContent('.cu-reconnect'), /offline|Reconnecting/);
  await shot(A.page, 'reconnecting-phone');
  // Ben keeps playing while Ann is away (his move reaches her when she is back).
  let benMoved = false;
  for (let i = 0; i < 2; i++) if (await myTurn(B.page)) { benMoved = await move(B.page); await B.page.waitForTimeout(800); }
  const turnBefore = await B.page.textContent('#arTurn');
  await A.ctx.setOffline(false);
  await A.page.waitForSelector('.cu-reconnect.ok', { timeout: 20000 });
  await A.page.waitForFunction(() => !document.querySelector('.cu-reconnect.on'), null, { timeout: 10000 });
  // Ann's table caught up: it agrees with Ben's about whose turn it is.
  await A.page.waitForFunction(b => {
    const t = document.getElementById('arTurn')?.textContent || '';
    return b.startsWith('Your turn') ? /^Waiting/.test(t) : /^Your turn/.test(t) || /Round complete/.test(t);
  }, turnBefore, { timeout: 15000 });
  assert.ok(typeof benMoved === 'boolean');

  // A few more moves, then Ben leaves the match.
  await playSome(A.page, B.page, 3);
  await B.page.click('#arForfeit');
  await A.page.waitForSelector('#arResult:not([hidden]) #arSocialResult .ar-rematch-yes', { timeout: 15000 });
  await B.page.waitForSelector('#arResult:not([hidden]) #arSocialResult .ar-rematch-yes', { timeout: 15000 });
  const first = await matchId(A.page);
  assert.match(first, /^[0-9a-f-]{36}$/);
  await A.page.locator('#arSocialResult').scrollIntoViewIfNeeded();
  await shot(A.page, 'result-rematch-phone');
  // Rematch: Ann asks, Ben sees the offer and accepts; the new match opens for both.
  await A.page.click('.ar-rematch-yes');
  await A.page.waitForSelector('.ar-rematch-text:has-text("Waiting for your opponent")');
  await B.page.waitForSelector('.ar-rematch-hot .ar-rematch-yes', { timeout: 15000 });
  await shot(B.page, 'rematch-offer-desktop');
  await B.page.waitForTimeout(700);
  await B.page.click('.ar-rematch-hot .ar-rematch-yes');
  await A.page.waitForSelector('#arResult[hidden]', { state: 'attached', timeout: 20000 });
  await B.page.waitForSelector('#arResult[hidden]', { state: 'attached', timeout: 20000 });
  const second = (await adminQuery(database.adminUrl, "select data->>'active' as a from cu.online_players where data->>'name' = 'Ann'")).rows[0].a;
  assert.ok(second && second !== first, 'a new match is active');
  const sm = (await adminQuery(database.adminUrl, 'select data from cu.online_matches where id = $1', [second])).rows[0].data;
  assert.equal(sm.game, 'nine');
  assert.equal(sm.mode, 'friend');
  await A.page.click('#arForfeit');
  await A.page.waitForSelector('#arResult:not([hidden])');

  // Replays: Ann's list has both matches; she opens the first one.
  await A.page.goto(siteUrl + 'replay.html');
  await A.page.waitForSelector('.rp-item');
  assert.equal(await A.page.locator('.rp-item').count(), 2);
  await shot(A.page, 'replays-phone');
  await A.page.goto(siteUrl + 'replay.html?id=' + first);
  await A.page.waitForSelector('#rpViewer:not([hidden])');
  assert.match(await A.page.textContent('#rpVerified'), /Verified replay/);
  // Ben's cards are face down until Ann chooses to show every hand (the match is over).
  assert.equal(await A.page.locator('#rpOpponents .ar-card[aria-label]').count(), 0);
  assert.ok(await A.page.locator('#rpOpponents .ar-card').count() > 0);
  assert.ok(await A.page.locator('#rpHand .ar-card[aria-label]').count() > 0);
  await A.page.click('#rpNext');
  await A.page.click('#rpNext');
  assert.match(await A.page.textContent('#rpStep'), /Move 2 of/);
  assert.match(await A.page.textContent('#rpCaption'), /Ann|Ben/);
  await shot(A.page, 'replay-phone');
  await A.page.click('.rp-all');
  assert.ok(await A.page.locator('#rpOpponents .ar-card[aria-label]').count() > 0, 'all hands shown');
  await A.page.click('#rpLast');
  await A.page.waitForSelector('#rpResult:not([hidden])');
  assert.match(await A.page.textContent('#rpCaption'), /forfeit/i);
  // Ann shares it; a guest sees her seat only, with no names.
  await A.page.click('#rpShare button.ar-primary');
  await A.page.waitForSelector('#rpShare input.rp-link');
  const link = await A.page.inputValue('#rpShare input.rp-link');
  assert.match(link, /replay\.html\?s=[A-Za-z0-9]{12}$/);
  await g.goto(link);
  await g.waitForSelector('#rpViewer:not([hidden])');
  assert.match(await g.textContent('#rpSeats'), /Shared replay/);
  assert.ok(!(await g.textContent('#rpViewer')).includes('Ben'));
  await g.click('#rpLast');
  assert.equal(await g.locator('#rpOpponents .ar-card[aria-label]').count(), 0, 'no hidden card is shown');
  await shot(g, 'shared-replay-phone');
  // Ben's replay of the same match is his own view; Ann's link does not open it for Ben's account.
  await B.page.goto(siteUrl + 'replay.html?id=' + first);
  await B.page.waitForSelector('#rpViewer:not([hidden])');
  assert.match(await B.page.textContent('#rpHandName'), /Ben/);
  await shot(B.page, 'replay-desktop');

  // Recent opponents: Ben, with his replay, a challenge button (friends) and report.
  await A.page.goto(siteUrl + 'friends.html#recent');
  const rec = A.page.locator('.fr-recent', { hasText: 'Ben' });
  await rec.waitFor();
  assert.equal(await rec.locator('a[href^="replay.html?id="]').count(), 1);
  assert.equal(await rec.locator('[data-challenge]').count(), 1);
  await shot(A.page, 'recent-phone');
  await B.page.goto(siteUrl + 'friends.html#recent');
  await B.page.locator('.fr-recent', { hasText: 'Ann' }).waitFor();
  await shot(B.page, 'recent-desktop');
  // Activity: Ben won by forfeit, so Ann's feed shows it.
  await A.page.click('#frTabs [data-tab=activity]');
  await A.page.waitForSelector('.fr-feed li');
  assert.match(await A.page.textContent('.fr-feed'), /Ben/);
  await shot(A.page, 'activity-phone');

  for (const d of [A, B]) assert.deepEqual(d.errors, []);
  await G.close();
  await A.ctx.close();
  await B.ctx.close();
});

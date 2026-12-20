'use strict';
// 7.3 monthly championships, end to end in headless Chromium against a local
// API (ARENA_TEST_MODE=1) and a fresh database. Ann (phone) and Ben (desktop)
// enter, play a rated qualifier in arena.html, qualification closes, both check
// in, the final starts; Cy watches it from the Watch tab with the delay and
// without anyone's cards; Ben reports a problem, an administrator sees it in
// admin.html; Ben resigns, Ann gets her trophy and titles once, and the
// champions list shows her. Set CHAMP_SHOTS=<dir> to keep screenshots.
// Run: npm run test:e2e
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');
const { freshDatabase, startApi, verifiedUser, adminQuery } = require('../helpers');
const C = require('../../arena/championship.cjs');

const SITE_SRC = path.join(__dirname, '../../..');
const SHOTS = process.env.CHAMP_SHOTS || '';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain', '.woff2': 'font/woff2' };
let database, api, site, siteUrl, browser, dir;
// The API runs a few days into a month's qualification whatever today's date is
// (the sign-in service uses the same clock, so sessions stay valid).
const real = Date.now();
const monthNow = new Date(real).toISOString().slice(0, 7);
const sch = C.schedule(monthNow);
const shift = real > sch.opens + 3600e3 && real < sch.qualEnd - 6 * 3600e3 ? 0 : (() => {
  const d = new Date(real), next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 3, 12);
  return next - real;
})();
const clock = () => Date.now() + shift;
const GAME = 'classic';

test.before(async () => {
  database = await freshDatabase();
  const port = await new Promise(r => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
  siteUrl = `http://127.0.0.1:${port}/`;
  api = await startApi(database, { env: { ALLOWED_ORIGINS: siteUrl.slice(0, -1), SITE_URL: siteUrl, ARENA_TEST_MODE: '1' }, now: clock });
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cu-champ-site-'));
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

const phone = { width: 390, height: 844 }, desktop = { width: 1366, height: 900 };
async function device(session, viewport, lang, name) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport, deviceScaleFactor: 1 });
  await ctx.addInitScript(([s, l, n]) => {
    if (s && !localStorage.getItem('cu-auth-session-v1')) localStorage.setItem('cu-auth-session-v1', s);
    if (l) localStorage.setItem('card-universe-app-language', l);
    try { localStorage.setItem('cu-tour-done', '1'); } catch (_) {}
    if (n && !localStorage.getItem('cu-profile')) localStorage.setItem('cu-profile', JSON.stringify({ name: n }));
  }, [session ? JSON.stringify(session) : '', lang || '', name || '']);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  return { ctx, page, errors };
}
const shot = async (page, name, full = false, at = null) => { if (SHOTS) { if (at) await page.locator(at).first().scrollIntoViewIfNeeded().catch(() => {}); await page.waitForTimeout(500); fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: full }); } };
const tab = async (page, name) => { await page.click(`#chTabs [data-tab=${name}]`); await page.waitForSelector(`#chTabs [data-tab=${name}][aria-pressed=true]`); };
const heroHas = (page, re) => page.waitForFunction(src => new RegExp(src).test(document.getElementById('chHero').textContent), re.source, { timeout: 20000 });

test('championship month: enter, qualify, check in, final, fair spectating, report, trophy once, history', async () => {
  const ann = await verifiedUser(api, 'ann.champ@example.test');
  const ben = await verifiedUser(api, 'ben.champ@example.test');
  const cy = await verifiedUser(api, 'cy.champ@example.test');
  const ref = await verifiedUser(api, 'ref.champ@example.test');
  await adminQuery(database.adminUrl, 'insert into cu.admins(email) values ($1)', ['ref.champ@example.test']);
  for (const u of [ann, ben, cy]) assert.equal((await api.call('POST', '/v1/arena', { op: 'init', data: {} }, u.accessToken)).status, 200);
  // Names everyone sees.
  for (const [u, n] of [[ann, 'Ann'], [ben, 'Ben'], [cy, 'Cy']]) await adminQuery(database.adminUrl, "update cu.online_players set data = jsonb_set(data, '{name}', to_jsonb($2::text)) where uid = $1", [u.user.uid, n]);

  // A guest sees what championships are.
  const G = await device(null, phone);
  await G.page.goto(siteUrl + 'championships.html');
  await G.page.waitForSelector('#chGuest:not([hidden])');
  assert.equal(await G.page.getAttribute('#chSignIn', 'href'), 'account.html');
  await shot(G.page, 'guest-phone');
  await G.ctx.close();

  const A = await device(ann, phone, '', 'Ann'), B = await device(ben, desktop, '', 'Ben'), S = await device(cy, desktop, '', 'Cy');
  // Ann enters from the hero.
  await A.page.goto(siteUrl + 'championships.html');
  await A.page.waitForSelector('#chEnter');
  assert.match(await A.page.textContent('#chHero'), /Bronze division/);
  await shot(A.page, 'hero-enter-phone');
  await A.page.click('#chEnter');
  await A.page.waitForSelector('#chQueue');
  assert.match(await A.page.textContent('#chHero'), /counted qualifiers/);
  await shot(A.page, 'hero-entered-phone');
  await shot(A.page, 'hero-entered-phone-full', true);
  // Ben enters on his computer.
  await B.page.goto(siteUrl + 'championships.html');
  await B.page.click('#chEnter');
  await B.page.waitForSelector('#chQueue');
  await shot(B.page, 'hero-entered-desktop');

  // A qualifier: Ann searches (and lands in the Arena), Ben is paired with her.
  await A.page.click('#chQueue');
  await A.page.waitForURL(/arena\.html/);
  await A.page.waitForFunction(() => /Championship/.test(document.getElementById('arQueueText')?.textContent || '') || !document.getElementById('arMatch').hidden, null, { timeout: 20000 });
  await B.page.click('#chQueue');
  await B.page.waitForURL(/arena\.html/);
  for (const P of [A, B]) await P.page.waitForSelector('#arMatch:not([hidden])', { timeout: 20000 });
  assert.match(await A.page.textContent('#arMatchMode'), /Championship · Qualifier/);
  await shot(A.page, 'qualifier-table-phone');
  await B.page.click('#arForfeit');
  await A.page.waitForSelector('#arResult:not([hidden])', { timeout: 20000 });
  assert.match(await A.page.textContent('#arResultText'), /Qualification points: \+3/);
  assert.equal(await A.page.isVisible('#arChampReport'), true, 'a report link under championship results');
  await shot(A.page, 'qualifier-result-phone', false, '#arResult');

  // Standings: Ann leads with 3 points, on track for the finals.
  await A.page.goto(siteUrl + 'championships.html#standings');
  await A.page.waitForSelector('.ch-srow.me');
  assert.match(await A.page.textContent('.ch-srow.me'), /3/);
  await heroHas(A.page, /On track for the finals/);
  await shot(A.page, 'standings-phone', false, '#chPanelStandings');
  await B.page.goto(siteUrl + 'championships.html#standings');
  await B.page.waitForSelector('.ch-srow.me');
  await shot(B.page, 'standings-desktop', false, '#chTabs');
  await tab(B.page, 'rules');
  await shot(B.page, 'rules-desktop', false, '#chPanelRules');

  // The test server closes qualification at once; both check in.
  await A.page.click('#chTest [data-step=close]');
  await A.page.waitForSelector('#chCheckin', { timeout: 20000 });
  await shot(A.page, 'checkin-phone');
  await A.page.click('#chCheckin');
  await heroHas(A.page, /checked in/);
  await B.page.reload();
  await B.page.waitForSelector('#chCheckin', { timeout: 20000 });
  await B.page.click('#chCheckin');
  await heroHas(B.page, /checked in/);
  await B.page.click('#chTest [data-step=finals]');
  await heroHas(B.page, /Open my finals match|finals match is on/);
  await tab(B.page, 'bracket');
  await B.page.waitForSelector('#chPanelBracket:not([hidden]) .ch-match.is-mine');
  await shot(B.page, 'bracket-live-desktop', false, '#chPanelBracket');

  // Cy watches from the Watch tab: delayed, public view only, no chat for spectators.
  await S.page.goto(siteUrl + 'championships.html#watch');
  await S.page.waitForSelector('.ch-live', { timeout: 20000 });
  await shot(S.page, 'watch-desktop', false, '#chPanelWatch');
  const watched = S.page.waitForResponse(r => /\/v1\/arena\/watch\//.test(r.url()) && r.status() === 200);
  await S.page.click('.ch-live');
  const w = await (await watched).json();
  assert.equal(w.data.delay, 20); assert.equal(w.data.champ, true); assert.equal(w.data.mine, false);
  const v = JSON.parse(w.data.view);
  for (const k of ['hand', 'legal', 'partner']) assert.equal(v[k], undefined, 'no ' + k);
  await S.page.waitForSelector('#arMatch:not([hidden])');
  await S.page.waitForFunction(() => /Watching · Championship · Final/.test(document.getElementById('arMatchMode').textContent), null, { timeout: 20000 });
  assert.match(await S.page.textContent('#arActions'), /hidden/);
  assert.equal(await S.page.$$eval('#arHand .ar-card', cs => cs.every(c => c.textContent === '♠' || !/[0-9AKQJ]/.test(c.textContent))), true, 'only card backs for spectators');
  const chat = await S.page.evaluate(async id => { const s = await window.CUCloud.connection; try { await s.api.call('POST', '/v1/arena/chat/' + id, { text: 'go!' }); return 200; } catch (e) { return e.status; } }, w.data.id);
  assert.equal(chat, 403);
  await shot(S.page, 'spectator-desktop');
  // Players cannot watch their own final.
  const own = await A.page.evaluate(async id => { const s = await window.CUCloud.connection; try { await s.api.call('GET', '/v1/arena/watch/' + id); return 200; } catch (e) { return e.status; } }, w.data.id);
  assert.equal(own, 403);

  // Ben reports a problem from the bracket; the referee sees it in admin.html.
  await B.page.click('#chReportMine');
  await B.page.$eval('#chReason', x => { x.value = 'disconnect'; x.dispatchEvent(new Event('change', { bubbles: true })); });
  await B.page.fill('#chNote', 'My wifi dropped for a minute');
  await shot(B.page, 'report-desktop');
  await B.page.click('#chReportForm button.ch-gold');
  await B.page.waitForFunction(() => /referee will look/.test(document.getElementById('chToast').textContent));
  const R = await device(ref, phone);
  await R.page.goto(siteUrl + 'admin.html');
  await R.page.waitForSelector('#champAdmin:not([hidden]) .ca-row', { timeout: 20000 });
  assert.match(await R.page.textContent('#champAdmin'), /My wifi dropped/);
  await R.page.locator('#champAdmin').scrollIntoViewIfNeeded();
  await shot(R.page, 'admin-phone');

  // Ben resigns the final: Ann is the champion.
  await B.page.goto(siteUrl + 'arena.html');
  await B.page.waitForSelector('#arMatch:not([hidden])', { timeout: 20000 });
  await B.page.click('#arForfeit');
  await B.page.waitForSelector('#arResult:not([hidden])', { timeout: 20000 });
  assert.match(await B.page.textContent('#arResultText'), /championship run ends here/);
  await A.page.goto(siteUrl + 'championships.html#bracket');
  await heroHas(A.page, /Champion/);
  await A.page.waitForSelector('.ch-podium');
  await shot(A.page, 'bracket-done-phone', false, '#chPanelBracket');
  await shot(A.page, 'bracket-done-phone-full', true);

  // The prize arrives once: coins and the titles in Ann's save.
  await A.page.waitForFunction(() => { try { return window.CUEconomy.owns(window.CUEconomy.read(), 'title:champ-bronze'); } catch (_) { return false; } }, null, { timeout: 40000, polling: 1000 }).catch(async () => { await A.page.evaluate(() => window.CUCloud.pollGifts()); });
  await A.page.waitForFunction(() => { try { return window.CUEconomy.owns(window.CUEconomy.read(), 'title:champ-bronze'); } catch (_) { return false; } }, null, { timeout: 30000, polling: 1000 });
  const gifts = (await adminQuery(database.adminUrl, "select to_uid, amount, items, claimed_at from cu.coin_gifts where mode = 'reward' order by amount desc")).rows;
  assert.equal(gifts.length, 2);
  assert.equal(gifts[0].to_uid, ann.user.uid); assert.equal(gifts[0].amount, 600); assert.ok(gifts[0].claimed_at);
  await A.page.evaluate(() => window.CUCloud.pollGifts());
  await A.page.reload();
  await A.page.waitForSelector('#chHero .ch-phase');
  assert.equal((await adminQuery(database.adminUrl, "select count(*)::int n from cu.coin_gifts where mode = 'reward' and to_uid = $1", [ann.user.uid])).rows[0].n, 1, 'paid once');
  const audit = (await adminQuery(database.adminUrl, "select count(*)::int n from cu.economy_audit where subject_uid = $1 and kind like 'reward%'", [ann.user.uid])).rows[0].n;
  assert.ok(audit >= 1);

  // Trophies and champions.
  await tab(A.page, 'trophies');
  await A.page.waitForSelector('.cu-champ-cup');
  assert.match(await A.page.textContent('#chPanelTrophies'), /Champion/);
  assert.match(await A.page.textContent('.ch-title-row.got'), /Owned/);
  await shot(A.page, 'trophies-phone', false, '#chPanelTrophies');
  await shot(A.page, 'trophies-phone-full', true);
  await tab(A.page, 'champions');
  await A.page.waitForSelector('.ch-hist');
  assert.match(await A.page.textContent('.ch-hist'), /Ann/);
  await shot(A.page, 'champions-phone', false, '#chPanelChampions');
  // The cabinet also shows on the own profile page.
  await A.page.goto(siteUrl + 'profile.html');
  await A.page.waitForSelector('#cuChampCabinet:not([hidden]) .cu-champ-cup', { timeout: 20000 });
  await A.page.locator('#cuChampCabinet').scrollIntoViewIfNeeded();
  await shot(A.page, 'profile-cabinet-phone');
  // The Menu lists Championships.
  await B.page.goto(siteUrl + 'championships.html#champions');
  await B.page.waitForSelector('.ch-hist');
  await shot(B.page, 'champions-desktop', false, '#chPanelChampions');

  // The page in Russian, Czech and German.
  for (const lang of ['ru', 'cs', 'de']) {
    const L = await device(ann, phone, lang, 'Ann');
    await L.page.goto(siteUrl + 'championships.html#rules');
    await L.page.waitForSelector('.ch-rules');
    // The account syncs its language across devices: choose this one again after the first sync, then reload.
    await L.page.waitForTimeout(1500);
    await L.page.evaluate(l => localStorage.setItem('card-universe-app-language', l), lang);
    await L.page.waitForTimeout(1500);
    await L.page.reload();
    await L.page.waitForSelector('.ch-rules');
    assert.equal(await L.page.evaluate(() => localStorage.getItem('card-universe-app-language')), lang);
    await L.page.waitForTimeout(800);
    const text = await L.page.textContent('#chMain');
    assert.equal(/How championships work|Qualification ends in|Divisions/.test(text), false, lang + ': untranslated text: ' + (text.match(/How championships work|Qualification ends in|Divisions/) || [])[0]);
    await shot(L.page, 'rules-' + lang + '-phone', false, '#chPanelRules');
    await L.page.goto(siteUrl + 'championships.html#trophies');
    await L.page.waitForSelector('.cu-champ-cup');
    await shot(L.page, 'trophies-' + lang + '-phone', false, '#chPanelTrophies');
    assert.deepEqual(L.errors, []);
    await L.ctx.close();
  }

  for (const P of [A, B, S, R]) assert.deepEqual(P.errors, []);
  for (const P of [A, B, S, R]) await P.ctx.close();
});

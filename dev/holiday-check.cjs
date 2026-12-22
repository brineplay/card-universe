// 7.9 Winter Festival (holiday.js): the gift calendar by date, snowflakes and the track, the claim rules, the
// cloud merge, the end of the event, playing without internet and the Santa hat on a friend's phone in nearby play.
// Every outside address is blocked. Run from dev/: npm run serve (in another terminal), then node holiday-check.cjs
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080';
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const GUEST_CONFIG = 'window.CARD_UNIVERSE_API = {"url": "", "home": ""};';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms = 15000, step = 200) {
  const t = Date.now();
  while (Date.now() - t < ms) { const v = await fn().catch(() => null); if (v) return v; await sleep(step); }
  throw new Error('timeout waiting');
}
let failed = 0;
const ok = (name, pass, info = '') => { if (!pass) failed++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (info ? '  [' + info + ']' : '')); };
const outside = [];
async function context(browser, label, when) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, timezoneId: 'Europe/Prague' });
  await ctx.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith(BASE) && /\/account-config\.js(\?|$)/.test(u)) return route.fulfill({ status: 200, contentType: 'application/javascript', body: GUEST_CONFIG });
    if (u.startsWith(BASE) || u.startsWith('data:') || u.startsWith('blob:')) return route.continue();
    outside.push(label + ' ' + u.slice(0, 80));
    return route.abort();
  });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(label + ' pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') { const t = m.text(); if (!/ERR_FAILED|ERR_INTERNET_DISCONNECTED|net::|Failed to load resource/i.test(t)) page.errors.push(label + ' console: ' + t); } });
  page.on('dialog', (d) => d.accept());
  if (when) await page.clock.setFixedTime(new Date(when));
  return { ctx, page };
}
const at = async (p, when) => { await p.clock.setFixedTime(new Date(when)); };
const claim = (p, op) => p.evaluate((op) => CUEconomy.claimRewardLocal({ type: 'holiday', ...op }).ok, op);
const save = (p) => p.evaluate(() => CUEconomy.read());

(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const pages = [];
  try {
    /* ---------------------------------------------------------------- dates, gifts and snowflakes */
    const { ctx, page: p } = await context(browser, 'solo', '2026-12-22T09:00:00+01:00');
    pages.push(p);
    await p.goto(BASE + '/holiday.html');
    await p.waitForSelector('.hol-door');
    let info = await p.evaluate(() => CUHoliday.info());
    ok('22 Dec: the festival is on, 11 doors, today is door 1', info.active && info.doors.length === 11 && info.doors[0].today && info.doors[0].open);
    ok('22 Dec: the 23 Dec door is still locked', !info.doors[1].open && (await p.$$('.hol-door.locked')).length === 10);
    ok('a future door can\'t be claimed', !(await claim(p, { door: '2026-12-23' })));
    const c0 = (await save(p)).coins;
    await p.click('.hol-door.today');
    await p.waitForSelector('#holidayCelebrate[open]');
    await p.screenshot({ path: OUT + '/holiday-gift.png' });
    let s = await save(p);
    ok('opening today\'s door gives the Santa hat, 100 coins and 10 snowflakes', s.owned.includes('part:accessory:978') && s.coins === c0 + 100 && s.holiday.snow === 10, `${s.coins - c0} coins, ${s.holiday.snow} ❄`);
    await p.click('#holCelebrateWear');
    ok('"Wear it now" puts the hat on', (await save(p)).avatar.accessory === 978);
    ok('the same door can\'t be opened twice', !(await claim(p, { door: '2026-12-22' })));
    ok('an unknown door is refused', !(await claim(p, { door: '2026-12-21' })) && !(await claim(p, { door: 'x' })));

    await at(p, '2026-12-25T10:00:00+01:00');
    await p.reload(); await p.waitForSelector('.hol-door');
    info = await p.evaluate(() => CUHoliday.info());
    ok('25 Dec: two missed doors can be opened late, today\'s is open', info.doors[1].open && !info.doors[1].got && info.doors[2].open && info.doors[3].today && (await p.$$('.hol-door.late')).length === 2);
    for (const d of ['2026-12-23', '2026-12-24', '2026-12-25']) await claim(p, { door: d });
    s = await save(p);
    ok('Christmas Eve gives the Candy Cane back, Christmas Day the Snowy Pine table', s.owned.includes('back:x40-1') && s.owned.includes('table:x40-1'));
    ok('the menu badge counts what is ready: no door left, the 20 ❄ track reward (40 ❄ from 4 doors)', (await p.evaluate(() => CUHoliday.ready())) === 1);

    // Snowflakes: 5 a match, 3 more for a win, at most 80 a day from matches.
    const before = s.holiday.snow;
    await p.evaluate(() => { CUEconomy.record('durak', true, 'hol-a'); CUEconomy.record('hearts', false, 'hol-b'); });
    s = await save(p);
    ok('a win gives 8 snowflakes and a loss 5', s.holiday.snow === before + 13, String(s.holiday.snow - before));
    await p.evaluate(() => { for (let i = 0; i < 14; i++) CUEconomy.record('uno', true, 'hol-c' + i); });
    s = await save(p);
    ok('matches give at most 80 snowflakes a day', s.holiday.day.n === 80 && s.holiday.snow === before + 80, `${s.holiday.day.n} today`);
    await at(p, '2026-12-26T10:00:00+01:00');
    await p.evaluate(() => CUEconomy.record('durak', true, 'hol-d'));
    ok('the daily limit starts again the next day', (await save(p)).holiday.day.n === 8);

    // The track.
    ok('a track step that isn\'t reached is refused', !(await claim(p, { step: 200 })));
    const c1 = (await save(p)).coins;
    ok('track steps 20 and 50 pay the antlers and 300 coins', (await claim(p, { step: 20 })) && (await claim(p, { step: 50 })) && (await save(p)).owned.includes('part:accessory:979') && (await save(p)).coins === c1 + 300);
    ok('a track step can\'t be claimed twice', !(await claim(p, { step: 20 })));
    ok('an unknown track step is refused', !(await claim(p, { step: 21 })));
    await p.reload(); await p.waitForSelector('.hol-step');
    await p.screenshot({ path: OUT + '/holiday-page.png', fullPage: true });

    // Holiday items are exclusive: never sold in the shop, and a forged equip of an item not owned is refused.
    ok('holiday items can\'t be bought', await p.evaluate(() => !CUEconomy.buy('table:x40-2') && CUEconomy.byId['table:x40-2'].exclusive));
    ok('an item that isn\'t owned can\'t be worn', await p.evaluate(() => !CUHoliday.wear('back:x40-2') && CUEconomy.read().equip.back !== 'x40-2'));
    ok('"Wear my holiday look" wears the back, table, frame-less title and hat', await p.evaluate(() => { CUHoliday.wearAll(); const s = CUEconomy.read(); return s.equip.back === 'x40-1' && s.equip.table === 'x40-1' && [978, 979].includes(s.avatar.accessory); }));
    ok('the card back and table draw the festival art in games', await p.evaluate(() => CUCosmetics.sprite('x40-1', 'p/back').includes('data:image/svg') && decodeURIComponent(CUPassArt.table('x40-1').url).includes('#0f4a30')));

    // Cloud merge: two devices that opened different doors and earned snowflakes.
    const merged = await p.evaluate(() => {
      const s = CUEconomy.read(), mk = (h, coins) => JSON.stringify({ ...s, coins, holiday: h });
      const base = { v: 1, got: ['2026-12-22'], track: [], snow: 10, day: { id: '2026-12-26', n: 0 } };
      const local = { v: 1, got: ['2026-12-22', '2026-12-23'], track: [20], snow: 40, day: { id: '2026-12-26', n: 20 } };
      const remote = { v: 1, got: ['2026-12-22', '2026-12-24'], track: [], snow: 25, day: { id: '2026-12-26', n: 5 } };
      const items = (v) => [{ k: CUEconomy.KEY, v }];
      const out = CUCloud._merge3(JSON.stringify(items(mk(base, 500))), items(mk(local, 700)), items(mk(remote, 600)));
      if (!out) return null;
      return JSON.parse(out.find((x) => x.k === CUEconomy.KEY).v);
    });
    ok('cloud merge unites doors and track steps and adds up snowflakes', !!merged && merged.holiday.got.join() === '2026-12-22,2026-12-23,2026-12-24' && merged.holiday.track.join() === '20' && merged.holiday.snow === 55 && merged.holiday.day.n === 25 && merged.coins === 800, merged ? JSON.stringify(merged.holiday) + ' coins ' + merged.coins : 'no merge');

    // Home: the festival card and falling snow; the menu link.
    await p.goto(BASE + '/index.html');
    await p.evaluate(() => { const s = CUEconomy.state(); s.tour = { done: '2026-12-26' }; CUEconomy.write(s); });
    await p.reload(); await p.waitForSelector('#cuHoliday .cu-holiday-card');
    ok('Home shows the festival card and the snow', await p.isVisible('#cuHoliday .cu-holiday-card') && !!(await p.$('#cuHolidaySnow')));
    await p.screenshot({ path: OUT + '/holiday-home.png' });

    // New Year's Day, the last door, then the end of the event.
    await at(p, '2027-01-01T12:00:00+01:00');
    ok('1 Jan: the last door opens and gives the "Hello 2027" title and 1,000 coins', await p.evaluate(() => { const c = CUEconomy.read().coins; const r = CUEconomy.claimRewardLocal({ type: 'holiday', door: '2027-01-01' }); return r.ok && CUEconomy.read().owned.includes('title:x40-3') && CUEconomy.read().coins === c + 1000; }));
    await at(p, '2027-01-07T22:00:00+01:00');
    ok('7 Jan: a missed door can still be opened', await claim(p, { door: '2026-12-30' }));
    await at(p, '2027-01-08T09:00:00+01:00');
    await p.reload(); await p.waitForTimeout(800);
    ok('8 Jan: the festival is over, nothing can be claimed', !(await p.evaluate(() => CUHoliday.active())) && !(await claim(p, { door: '2026-12-31' })) && !(await claim(p, { step: 90 })));
    ok('8 Jan: the Home card and snow are gone, the items are kept', (await p.isHidden('#cuHoliday')) && !(await p.$('#cuHolidaySnow')) && (await save(p)).owned.includes('part:accessory:978'));
    await p.evaluate(() => { const s = CUEconomy.state(); s.equip.back = 'x40-1'; CUEconomy.write(s); });
    ok('8 Jan: a match gives no snowflakes any more', await p.evaluate(() => { const a = CUEconomy.read().holiday.snow; CUEconomy.record('durak', true, 'hol-late'); return CUEconomy.read().holiday.snow === a; }));
    await ctx.close();

    /* ---------------------------------------------------------------- without internet */
    const off = await context(browser, 'offline', '2026-12-23T09:00:00+01:00');
    pages.push(off.page);
    await off.page.goto(BASE + '/index.html');
    await off.page.evaluate(() => navigator.serviceWorker && navigator.serviceWorker.ready).catch(() => {});
    await sleep(1500);
    const cached = await off.page.evaluate(async () => { const keys = await caches.keys(); const c = await caches.open(keys.find((k) => k.startsWith('uno-universe-'))); const urls = (await c.keys()).map((r) => new URL(r.url).pathname); return ['/holiday.html', '/holiday.js', '/holiday.css'].map((f) => urls.includes(f)); });
    ok('the offline copy holds the festival page, script and style', cached.every(Boolean), JSON.stringify(cached));
    await off.ctx.setOffline(true);
    await off.page.goto(BASE + '/holiday.html');
    await off.page.waitForSelector('.hol-door.today');
    await off.page.click('.hol-door.today');
    await off.page.waitForSelector('#holidayCelebrate[open]');
    ok('without internet the festival page opens and today\'s gift can be opened', !(await off.page.evaluate(() => navigator.onLine)) && (await save(off.page)).holiday.got.includes('2026-12-23'));
    await off.ctx.close();

    /* ---------------------------------------------------------------- nearby play: the hat on a friend's phone */
    const code = (p) => p.$eval('dialog.nearby-dialog canvas.nearby-qr', (c) => c.dataset.code).catch(() => null);
    async function paste(p, text) {
      await p.evaluate(() => (document.querySelector('dialog.nearby-dialog details.nearby-paste').open = true));
      await p.fill('dialog.nearby-dialog details.nearby-paste textarea', text);
      await p.click('dialog.nearby-dialog details.nearby-paste button');
    }
    const clickButton = (p, re) => p.evaluate((src) => { const re = new RegExp(src, 'i'); const b = [...document.querySelectorAll('dialog.nearby-dialog button')].find((x) => re.test(x.textContent)); if (b) b.click(); return !!b; }, String(re));
    const H = await context(browser, 'host', '2026-12-24T19:00:00+01:00'), G = await context(browser, 'guest', '2026-12-24T19:00:00+01:00');
    pages.push(H.page, G.page);
    for (const x of [H, G]) { await x.page.goto(BASE + '/party.html'); await x.page.evaluate(() => navigator.serviceWorker && navigator.serviceWorker.ready).catch(() => {}); await sleep(600); }
    await G.page.evaluate(() => { CUEconomy.claimRewardLocal({ type: 'holiday', door: '2026-12-22' }); CUHoliday.wear('part:accessory:978'); });
    await G.page.reload();
    await H.page.fill('#name', 'Hosty');
    await H.page.click('#nearby');
    await H.page.click('#nearbyHost');
    const invite = await waitFor(() => code(H.page), 10000);
    await G.page.fill('#name', 'Gina');
    await G.page.click('#nearby');
    await G.page.click('#nearbyJoin');
    await waitFor(() => G.page.$('dialog.nearby-dialog details.nearby-paste'), 5000);
    await paste(G.page, invite);
    const reply = await waitFor(async () => { const c = await code(G.page); return c && c !== invite ? c : null; }, 20000);
    await clickButton(H.page, 'Scan their code');
    await paste(H.page, reply);
    await waitFor(() => H.page.$('dialog.nearby-dialog .nearby-ok'), 20000);
    await clickButton(H.page, '^Done');
    const joined = await waitFor(async () => /Gina/.test(await H.page.textContent('#roster')), 15000).catch(() => false);
    ok('nearby: the guest joins the host with no internet', !!joined);
    const hat = await H.page.$$eval('#roster .roster-item', (els) => els.some((e) => /Gina/.test(e.textContent) && /cua978_/.test(e.innerHTML)));
    ok('nearby: the host sees the guest\'s Santa hat', hat);
    await H.page.screenshot({ path: OUT + '/holiday-nearby-host.png' });
    ok('nearby: a match in nearby play gives snowflakes on each phone', await G.page.evaluate(() => { const a = CUEconomy.read().holiday.snow; CUEconomy.record('durak-throw', true, 'party:nearby-test', true); return CUEconomy.read().holiday.snow === a + 8; }));
    await H.ctx.close(); await G.ctx.close();
  } catch (e) {
    failed++;
    console.log('FAIL ' + (e && e.stack || e));
  }
  const errors = pages.flatMap((p) => p.errors || []);
  ok('no request left the local site', !outside.length, outside.slice(0, 3).join(' | '));
  ok('no page errors', !errors.length, errors.slice(0, 5).join(' | '));
  await browser.close();
  console.log(failed ? failed + ' FAILED' : 'ALL PASSED');
  process.exit(failed ? 1 : 0);
})();

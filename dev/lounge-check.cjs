// 7.10 Lounge and pets (lounge-core.js, lounge.html). Serve the repo on 127.0.0.1:8080 first (npm run serve).
//   node dev/lounge-check.cjs
// Runs in guest mode with every outside address blocked. Checks: adopting (first pet free), XP from matches, level
// rewards paid once, titles, the daily treat, looks locked by level, lounge slots accept only owned things, lounge
// codes (round trip, junk refused, small enough for a QR code), the cloud merge of two devices (XP adds up, a level
// reward paid on both is paid once), the pet by your cards in a real game, the lounge page and Home card on phone
// and desktop, the page from the offline copy, two phones in a nearby party room (no internet) that see each other's
// pet and open each other's lounge, and a lounge QR code read by a phone camera.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080';
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const GUEST = 'window.CARD_UNIVERSE_API = {"url": "", "home": ""};';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const ok = (cond, msg, info = '') => { if (cond) console.log('  ✓ ' + msg); else { failed++; console.log('  ✗ ' + msg + (info ? '  [' + info + ']' : '')); } };
async function waitFor(fn, ms = 15000, step = 200) { const t = Date.now(); while (Date.now() - t < ms) { const v = await fn().catch(() => null); if (v) return v; await sleep(step); } return null; }

async function context(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['camera'], ...opts });
  await ctx.route('**/*', (r) => {
    const u = r.request().url();
    if (u.startsWith(BASE) && /\/account-config\.js(\?|$)/.test(u)) return r.fulfill({ status: 200, contentType: 'application/javascript', body: GUEST });
    if (u.startsWith(BASE) || u.startsWith('data:') || u.startsWith('blob:')) return r.continue();
    return r.abort();
  });
  return ctx;
}
async function open(ctx, p) {
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/net::|Failed to load resource/.test(m.text())) page.errors.push(m.text()); });
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE + '/' + p);
  await page.waitForFunction(() => window.CUEconomy && window.CULounge);
  return page;
}

(async () => {
  const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'];
  const browser = await chromium.launch({ args });
  const ctx = await context(browser);
  const p = await open(ctx, 'lounge.html');

  console.log('Pets');
  const pets = await p.evaluate(() => {
    const E = CUEconomy, X = CULounge, r = {};
    r.coins0 = E.read().coins;
    r.foxPoor = X.adopt('fox').reason;
    r.first = X.adopt('bunny', '  <b>Snow</b>  ');
    r.coins1 = E.read().coins;
    r.name = X.activePet().name;
    r.second = X.adopt('cat');
    r.coins2 = E.read().coins;
    E.record('durak', true, 'w1'); E.record('uno', false, 'l1');
    r.xp = E.read().pets.list.cat.xp;
    r.activeAfter = E.read().pets.active;
    X.choose('bunny');
    r.treat1 = X.treat().ok; r.treat2 = X.treat().ok; r.bunnyXp = E.read().pets.list.bunny.xp;
    r.lockedWear = X.wear('bunny', 'crown');
    // Level the bunny to 10: coins at 5 and 10, the Pet Pal title.
    let paid = 0;
    const count = (e) => { for (const x of e.detail || []) if (x.period === 'pet') paid += x.reward; };
    addEventListener('cu-quest-completed', count);
    for (const lv of [5, 10]) { const s = E.state(); s.pets.list.bunny.xp = X.xpAt(lv) - 5; E.write(s); E.record('hearts', false, 'l' + lv); }
    const after = E.read();
    r.level = X.levelOf(after.pets.list.bunny.xp).level;
    r.paid = paid;
    r.title = after.owned.includes('title:cu-pet-pal');
    paid = 0;
    E.record('hearts', false, 'l3');
    r.paidAgain = paid;
    removeEventListener('cu-quest-completed', count);
    r.wearCrown = X.wear('bunny', 'crown');
    r.wearScarf = X.wear('bunny', 'scarf');
    r.adopted = E.read().achievements.counts.petsAdopted;
    r.curve = [1, 2, 5, 10, 30].map((n) => X.levelOf(X.xpAt(n)).level);
    return r;
  });
  ok(pets.foxPoor === 'coins', 'a dragon or fox costs coins: refused without them');
  ok(pets.first.ok && pets.first.free && pets.coins1 === pets.coins0, 'the first pet (a starter) is free');
  ok(!/[<>]/.test(pets.name) && /Snow/.test(pets.name), 'the pet name is cleaned', pets.name);
  ok(pets.second.ok && pets.coins2 === pets.coins1 - 300, 'the next pet costs its price (300)');
  ok(pets.xp === 30 && pets.activeAfter === 'cat', 'a win gives 20 XP and a loss 10 to the pet at the table', pets.xp);
  ok(pets.treat1 && !pets.treat2 && pets.bunnyXp === 25, 'one treat a day: +25 XP');
  ok(!pets.lockedWear, 'a look above the pet’s level cannot be worn');
  ok(pets.level === 10 && pets.paid === 300 && pets.title, 'levels 5 and 10 pay 100 + 200 coins and the Pet Pal title', JSON.stringify(pets));
  ok(pets.paidAgain === 0, 'level rewards are paid once');
  ok(!pets.wearCrown && pets.wearScarf, 'the scarf (level 5) can be worn, the crown (15) not yet');
  ok(pets.adopted === 2, 'Animal friend counts adopted pets');
  ok(JSON.stringify(pets.curve) === '[1,2,5,10,30]', 'the level curve is consistent');

  console.log('Lounge');
  const lounge = await p.evaluate(() => {
    const E = CUEconomy, X = CULounge, r = {};
    const s = E.state(); s.coins = 9000; E.write(s);
    r.unownedDecor = X.place('decor', 0, 'piano');
    r.unownedTheme = X.place('theme', 0, 'space');
    r.buy = X.buy('decor:piano') && X.buy('room:space') && E.buy('deck:gold-luxury');
    r.placed = X.place('decor', 0, 'piano') && X.place('theme', 0, 'space') && X.place('wall', 0, 'deck:gold-luxury') && X.place('wall', 1, 'deck:original');
    r.unownedBack = X.place('wall', 2, 'deck:neon-cyber');
    const t = X.trophies();
    r.trophies = t.length;
    r.shelf = t.length ? X.place('shelf', 0, t[0].id) && X.place('shelf', 1, t[0].id) : true;
    r.shelfOnce = E.read().lounge.shelf.filter((x) => x === (t[0] && t[0].id)).length;
    r.fakeTrophy = X.place('shelf', 2, 'not-a-set');
    r.tree = X.festive() ? X.claimTree() && X.place('decor', 1, 'tree') : 'not festival';
    const code = X.encode(), snap = X.decode(code);
    r.codeLen = code.length;
    r.round = snap && snap.t === 'space' && snap.w[0] === 'deck:gold-luxury' && snap.d[0] === 'piano' && snap.p && snap.p[0] === 'bunny' && snap.p[1] === 10;
    r.junk = [X.decode('hello'), X.decode('CUL1.!!!'), X.decode('CUL1.' + btoa('{"v":2}'))].every((x) => x === null);
    const evil = X.cleanSnap({ v: 1, n: '<img src=x onerror=alert(1)>', t: 'nope', w: ['deck:<x>', 'title:fake'], d: ['piano', 'rocket'], p: ['unicorn', 99], s: [['<b>', 9]], b: 'banner:<x>', ti: 'deck:gold-luxury', a: [99999] });
    r.evil = evil.t === 'cabin' && !evil.n.includes('<') && evil.w.every((x) => !x) && evil.d[0] === 'piano' && !evil.d[1] && evil.p === 0 && !evil.s[0] && !evil.b && !evil.ti;
    const html = X.roomHtml(evil);
    r.escaped = !/<img src=x/.test(html);
    r.look = X.cleanLook({ pet: 'bunny.10.scarf', lounge: code }).lounge === code && !X.cleanLook({ pet: 'x.1', lounge: 'javascript:1' }).pet;
    r.items = E.read().achievements.counts.loungeItems;
    return r;
  });
  ok(!lounge.unownedDecor && !lounge.unownedTheme && !lounge.unownedBack, 'furniture, themes and card backs you don’t own can’t be placed');
  ok(lounge.buy && lounge.placed, 'bought furniture, a theme and a card back go into the lounge');
  ok(lounge.trophies > 0 && lounge.shelf && lounge.shelfOnce === 1 && !lounge.fakeTrophy, 'trophies come from achievements, each once on the shelf', JSON.stringify(lounge));
  ok(lounge.tree === 'not festival' || lounge.tree === true, 'the Christmas tree is free during the festival');
  ok(lounge.round && lounge.codeLen < 700, 'a lounge code holds the whole lounge and stays small for a QR code', lounge.codeLen + ' chars');
  ok(lounge.junk && lounge.evil && lounge.escaped, 'junk and unsafe codes are refused or cleaned');
  ok(lounge.look, 'party looks keep only a well-formed pet and lounge');
  ok(lounge.items >= 4, 'Decorator counts things on show', lounge.items);

  console.log('Cloud merge of two devices');
  const merge = await p.evaluate(() => {
    const X = CULounge, base = { pets: { v: 1, active: 'cat', list: { cat: { xp: X.xpAt(4), name: 'A', acc: '', paid: 4 } }, treat: '', treats: 0 }, lounge: { v: 1, theme: 'cabin', wall: ['', '', ''], shelf: ['', '', '', '', ''], decor: ['', '', '', ''], banner: '', title: '', table: '', seen: ['v1'] } };
    const local = JSON.parse(JSON.stringify(base)), cloud = JSON.parse(JSON.stringify(base));
    local.pets.list.cat.xp += 80; local.pets.list.cat.paid = 5; local.lounge.theme = 'casino'; local.lounge.seen.push('v2');
    cloud.pets.list.cat.xp += 70; cloud.pets.list.cat.paid = 5; cloud.lounge.seen.push('v3');
    const m = { ...JSON.parse(JSON.stringify(cloud)), coins: 1000, achievements: { counts: {} } };
    X.merge(base, local, cloud, m);
    return { xp: m.pets.list.cat.xp - X.xpAt(4), coins: m.coins, theme: m.lounge.theme, seen: m.lounge.seen.join() };
  });
  ok(merge.xp === 150, 'XP earned on both devices adds up', merge.xp);
  ok(merge.coins === 900, 'the level 5 reward paid on both devices is paid once', merge.coins);
  ok(merge.theme === 'casino' && merge.seen === 'v1,v3,v2', 'the changed layout wins, visited lounges are united', JSON.stringify(merge));

  console.log('Pages');
  await p.reload(); await p.waitForFunction(() => window.CULounge);
  await p.click('.lg-jump a[data-tab="lounge"]');
  await p.click('#lgEdit');
  await sleep(300);
  await p.screenshot({ path: OUT + '/lounge-phone-edit.png', fullPage: true });
  await p.click('.lg-slot[data-slot="decor"][data-i="2"]');
  ok(await p.$eval('#lgPicker', (d) => d.open && d.querySelectorAll('[data-pick]').length > 1), 'tapping a + opens the picker with your furniture');
  await p.click('#lgPicker [data-pick="piano"]');
  ok(await p.evaluate(() => CUEconomy.read().lounge.decor[2] === 'piano'), 'picking puts it in the lounge');
  await p.click('#lgEdit');
  await p.click('#lgShare');
  ok(await p.$eval('#lgQr', (c) => c.width > 100), 'Invite a friend shows a QR code');
  const qr = await p.$eval('#lgQr', (c) => c.toDataURL('image/png'));
  const myCode = await p.evaluate(() => CULounge.encode());
  await p.screenshot({ path: OUT + '/lounge-phone-qr.png' });
  await p.evaluate(() => document.getElementById('lgShareDlg').close());
  for (const t of ['pet', 'shop', 'visit']) { await p.click(`.lg-jump a[data-tab="${t}"]`); await sleep(200); await p.screenshot({ path: `${OUT}/lounge-phone-${t}.png`, fullPage: true }); }
  const over = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  ok(!over, 'the lounge page fits a 390 px phone without sideways scrolling');
  ok(!p.errors.length, 'no script errors on the lounge page', p.errors.join(' | '));

  const d = await open(ctx, 'lounge.html#lounge');
  await d.setViewportSize({ width: 1280, height: 900 });
  await sleep(300);
  await d.screenshot({ path: OUT + '/lounge-desktop.png' });
  const home = await open(ctx, 'index.html');
  const card = await waitFor(() => home.$('#cuLoungeHome .cu-lg-home-card'), 5000);
  ok(!!card && /Snow/.test(await home.textContent('#cuLoungeHome')), 'Home shows the pet card');
  ok(!home.errors.length && !d.errors.length, 'no script errors on Home and on desktop', [...home.errors, ...d.errors].join(' | '));

  console.log('The pet by your cards');
  const g = await open(ctx, 'library.html?game=durak');
  await g.evaluate(() => document.getElementById('start')?.click());
  await sleep(500);
  await g.evaluate(() => [...document.querySelectorAll('button')].find((b) => /Play now/.test(b.textContent))?.click());
  const seat = await waitFor(() => g.$('#cuSelf + .cu-pet-seat'), 6000);
  ok(!!seat, 'the pet sits next to your name by the hand');
  await g.evaluate(() => window.CardHaptics && CardHaptics.play());
  ok(await g.$eval('.cu-pet-seat', (e) => e.classList.contains('a-hop')), 'your card play makes it hop');
  const xp0 = await g.evaluate(() => CULounge.activePet().xp);
  await g.evaluate(() => CUEconomy.record('durak', true, 'seat-win'));
  await sleep(200);
  ok(await g.$eval('.cu-pet-bubble', (b) => b.classList.contains('on') && /won|Champion|Hooray/.test(b.textContent)), 'a win makes it cheer');
  ok((await g.evaluate(() => CULounge.activePet().xp)) === xp0 + 20, 'and gives it XP');
  await g.screenshot({ path: OUT + '/lounge-pet-at-table.png' });
  ok(!g.errors.length, 'no script errors in the game', g.errors.join(' | '));

  console.log('Without internet');
  const octx = await context(browser);
  const off = await open(octx, 'index.html');
  await off.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 30000 }).catch(() => {});
  await off.reload(); await sleep(3000);
  await octx.setOffline(true);
  await off.goto(BASE + '/lounge.html').catch(() => {});
  await sleep(1500);
  const offOk = await waitFor(() => off.evaluate(() => !navigator.onLine && !!window.CULounge && !!document.querySelector('.lg-room, .lg-pet-hero, .lg-adopt')), 8000);
  ok(!!offOk, 'the lounge page opens from the offline copy');
  await octx.close();

  console.log('A lounge code read by a phone camera');
  const png = path.join(OUT, 'lounge-qr.png'), y4m = path.join(OUT, 'lounge-qr.y4m');
  fs.writeFileSync(png, Buffer.from(qr.split(',')[1], 'base64'));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-loop', '1', '-i', png, '-t', '1', '-r', '10', '-vf', 'scale=480:480:flags=neighbor,pad=640:480:80:0:white', '-pix_fmt', 'yuv420p', y4m]);
  const b2 = await chromium.launch({ args: [...args, '--use-file-for-fake-video-capture=' + y4m] });
  const ctx2 = await context(b2);
  const friend = await open(ctx2, 'lounge.html#visit');
  await friend.click('#lgScan');
  const seen = await waitFor(() => friend.$eval('#lgVisit', (dl) => dl.open && !!dl.querySelector('.lg-room')), 20000);
  ok(!!seen, 'scanning the QR code opens the friend’s lounge');
  if (seen) await friend.screenshot({ path: OUT + '/lounge-visit-phone.png' });
  ok(await friend.evaluate((c) => { const v = JSON.parse(localStorage.getItem('cu-lounge-visits') || '[]'); return v.length === 1 && CULounge.codeKey(CULounge.decode(v[0].code)) === CULounge.codeKey(CULounge.decode(c)); }, myCode), 'the visit is kept on the phone to open again');
  ok(await friend.evaluate(() => CUEconomy.read().achievements.counts.loungeVisits === 1), 'Good guest counts the visit');
  ok(!friend.errors.length, 'no script errors while visiting', friend.errors.join(' | '));
  await b2.close();

  console.log('Nearby party room (no internet): pets and lounges travel with the players');
  const hostCtx = await context(browser), guestCtx = await context(browser);
  const host = await open(hostCtx, 'party.html'), guest = await open(guestCtx, 'party.html');
  await host.evaluate(() => { const s = CUEconomy.state(); s.coins = 5000; CUEconomy.write(s); CULounge.adopt('dragon', 'Ember'); });
  await guest.evaluate(() => { CULounge.adopt('puppy', 'Buddy'); });
  await host.reload(); await guest.reload();
  await host.waitForSelector('#nearby'); await guest.waitForSelector('#nearby');
  const code = (pg) => pg.$eval('dialog.nearby-dialog canvas.nearby-qr', (c) => c.dataset.code).catch(() => null);
  const paste = async (pg, text) => { await pg.evaluate(() => (document.querySelector('dialog.nearby-dialog details.nearby-paste').open = true)); await pg.fill('dialog.nearby-dialog details.nearby-paste textarea', text); await pg.click('dialog.nearby-dialog details.nearby-paste button'); };
  await host.fill('#name', 'Hosty'); await host.click('#nearby'); await host.click('#nearbyHost');
  const invite = await waitFor(() => code(host), 10000);
  await guest.fill('#name', 'Gina'); await guest.click('#nearby'); await guest.click('#nearbyJoin');
  await waitFor(() => guest.$('dialog.nearby-dialog details.nearby-paste'), 5000);
  await paste(guest, invite);
  const reply = await waitFor(() => code(guest), 15000);
  await host.evaluate(() => [...document.querySelectorAll('dialog.nearby-dialog button')].find((x) => /Scan their code/i.test(x.textContent))?.click());
  await sleep(300);
  await paste(host, reply);
  await waitFor(() => host.$('dialog.nearby-dialog .nearby-ok'), 20000);
  await host.evaluate(() => [...document.querySelectorAll('dialog.nearby-dialog button')].find((x) => /^Done/i.test(x.textContent.trim()))?.click());
  const joined = await waitFor(async () => /Hosty/.test(await guest.textContent('#roster')), 15000);
  ok(!!joined, 'the guest joins the nearby room');
  const minis = await waitFor(async () => (await guest.$$eval('#roster .cu-pet-mini svg.pt-dragon', (x) => x.length)) && (await host.$$eval('#roster .cu-pet-mini svg.pt-puppy', (x) => x.length)), 10000);
  ok(!!minis, 'each phone shows the other player’s pet in the room');
  const btn = await guest.$('#roster .cu-lounge-open');
  ok(!!btn, 'a Lounge button next to the other player');
  if (btn) {
    await btn.click();
    const v = await waitFor(() => guest.$eval('#cuLoungeView', (dl) => dl.open && /Hosty/.test(dl.textContent) && !!dl.querySelector('.lg-room .pt-dragon')), 5000);
    ok(!!v, 'it opens the host’s lounge, pet included');
    await guest.screenshot({ path: OUT + '/lounge-party-visit.png' });
  }
  ok(!host.errors.length && !guest.errors.length, 'no script errors in the party room', [...host.errors, ...guest.errors].join(' | '));

  await browser.close();
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll lounge checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

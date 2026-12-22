// 7.6.1 navigation and clarity checks (serve the repo first: npm run serve). Usage: node dev/ux-check.cjs
//  - Back buttons: a page's header back link returns to the page you came from in this tab and says where it
//    goes; the bottom bar's tabs and Home start over; without a previous page a back link keeps its own target.
//  - First visit opens in the device's language when the game has it, English otherwise; a chosen language stays.
//  - Solo game setup shows no "Nearby" button; the Durak for two title is translated; game pages say "All games".
//  - 7.7.1: the poker chip shop can be reached from the Menu, the Shop and a too-short chip wallet; the Shop says
//    how many coins are missing and links to Quests.
'use strict';
const { chromium, newPage, sleep, BASE } = require('./lib');
let failures = 0;
const ok = (name, cond, extra = '') => { if (!cond) failures++; console.log(cond ? 'PASS' : 'FAIL', name, extra); };
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 };
const file = p => new URL(p.url()).pathname.split('/').pop() + new URL(p.url()).hash;
const backText = p => p.$eval('header .cu-back, header .club-back, .cu-back, .club-back, .ar-back, .fr-back', e => e.textContent.trim() + '|' + (e.getAttribute('aria-label') || '')).catch(() => '');
async function menuTo(p, href) {
  await p.click('#cuBottomNav [data-tab=menu]');
  await p.waitForSelector('#cuMenu.open');
  await Promise.all([p.waitForNavigation(), p.click(`#cuMenu a.cu-menu-tile[href="${href}"]`)]);
  await sleep(700);
}
async function back(p) {
  await Promise.all([p.waitForNavigation().catch(() => {}), p.click('.cu-back, .club-back, .ar-back, .fr-back, .ch-back, .cl-back, .pk-back, .backlink')]);
  await sleep(700);
}
(async () => {
  const browser = await chromium.launch();
  for (const lang of ['en', 'ru']) {
    const p = await newPage(browser, lang, phone);
    await p.addInitScript(l => { try { localStorage.setItem('cu-app-tour-v1', '{"v":1}'); localStorage.setItem('card-universe-app-language', l); } catch (e) {} }, lang);
    const say = { en: { arena: 'Arena', settings: 'Settings', home: 'Home', cards: 'Card games' }, ru: { arena: 'Арена', settings: 'Настройки', home: 'Главная', cards: 'Карточные игры' } }[lang];
    await p.goto(BASE + '/index.html'); await sleep(800);
    await Promise.all([p.waitForNavigation(), p.click('#cuBottomNav [data-tab=arena]')]); await sleep(800);
    await menuTo(p, 'settings.html');
    let t = await backText(p);
    ok(lang + ': Settings opened from Arena says it goes back to Arena', t.includes(say.arena), t);
    await menuTo(p, 'support.html');
    t = await backText(p);
    ok(lang + ': Help opened from Settings says Settings', t.includes(say.settings), t);
    await back(p);
    ok(lang + ': Help back returns to Settings', file(p) === 'settings.html', file(p));
    t = await backText(p);
    ok(lang + ': Settings still says Arena after coming back', t.includes(say.arena), t);
    await back(p);
    ok(lang + ': Settings back returns to Arena', file(p) === 'arena.html', file(p));
    // Shop from the Menu on the card games page, then a sub-tab (hash change), then back.
    await Promise.all([p.waitForNavigation(), p.click('#cuBottomNav [data-tab=play]')]); await sleep(800);
    await menuTo(p, 'club.html#shop');
    t = await backText(p);
    ok(lang + ': Shop says it goes back to Card games', t.includes(say.cards), t);
    await p.click('#nav button:nth-child(2)').catch(() => {}); await sleep(500);
    await back(p);
    ok(lang + ': Shop back after switching tabs returns to Card games', file(p) === 'library.html', file(p));
    // Home resets the stack: What’s new opened from Home goes back Home.
    await Promise.all([p.waitForNavigation(), p.click('#cuBottomNav [data-tab=home]')]); await sleep(800);
    await menuTo(p, 'whats-new.html');
    await back(p);
    ok(lang + ': What’s new back returns Home', file(p) === 'index.html' || file(p) === '', file(p));
    ok(lang + ': no page errors', !p.errors.length, p.errors.join(' | '));
    await p.context().close();
  }
  // A page opened directly keeps its own back target.
  const d = await newPage(browser, 'direct', phone);
  await d.addInitScript(() => { try { localStorage.setItem('cu-app-tour-v1', '{"v":1}'); } catch (e) {} });
  await d.goto(BASE + '/settings.html'); await sleep(800);
  const t = await backText(d);
  ok('direct: Settings opened on its own keeps "Profile"', t.includes('Profile'), t);
  await back(d);
  ok('direct: and goes to Profile', file(d) === 'profile.html', file(d));
  await d.context().close();

  // First visit: the device's language.
  for (const [locale, want] of [['de-DE', 'de'], ['ru', 'ru'], ['be-BY', 'ru'], ['ja-JP', 'en'], ['en-GB', 'en']]) {
    const q = await newPage(browser, locale, { ...phone, locale });
    await q.goto(BASE + '/settings.html'); await sleep(600);
    const got = await q.evaluate(() => [document.documentElement.lang, localStorage.getItem('card-universe-app-language')]);
    ok('device language ' + locale + ' opens in ' + want, got[0] === want && (want === 'en' ? got[1] === null : got[1] === want), JSON.stringify(got));
    await q.context().close();
  }
  const chosen = await newPage(browser, 'chosen', { ...phone, locale: 'de-DE' });
  await chosen.addInitScript(() => { if (!sessionStorage.getItem('x')) { sessionStorage.setItem('x', 1); localStorage.setItem('card-universe-app-language', 'en'); } });
  await chosen.goto(BASE + '/settings.html'); await sleep(500);
  ok('a language the player chose stays (English on a German phone)', await chosen.evaluate(() => document.documentElement.lang) === 'en');
  await chosen.context().close();
  // Solo setup, Durak for two, game pages.
  const g = await newPage(browser, 'pages', phone);
  await g.addInitScript(() => { try { localStorage.setItem('cu-app-tour-v1', '{"v":1}'); } catch (e) {} });
  await g.goto(BASE + '/party.html?game=hearts&solo=1'); await sleep(1200);
  ok('solo setup has no Nearby button', !(await g.isVisible('#nearby')));
  ok('solo setup has its Start button', await g.isVisible('#directStart'));
  await g.goto(BASE + '/party.html'); await sleep(1000);
  ok('Play with friends still has the Nearby button', await g.isVisible('#nearby'));
  await g.goto(BASE + '/friend.html'); await sleep(800);
  ok('Durak for two title is in English', (await g.$eval('header b', e => e.textContent)).startsWith('Durak'));
  await g.goto(BASE + '/library.html'); await sleep(800);
  ok('card games: no motion switch in the header', !(await g.$('#motionToggle')));
  ok('card games: leave button says All games', (await g.$eval('#home', e => e.textContent)).includes('All games'));
  await g.goto(BASE + '/uno.html'); await sleep(800);
  ok('UNO: leave button says All games', (await g.$eval('#home', e => e.textContent)).includes('All games'));
  // 7.7.1: the poker chip shop and the other shops are easy to reach, and a short wallet says where to earn more.
  await g.goto(BASE + '/poker.html'); await sleep(1000);
  await g.click('[data-mode="chips"]'); await sleep(300);
  const pk = await g.$eval('#pkStart', e => ({ text: e.textContent, disabled: e.disabled }));
  ok('poker: with too few chips the start button leads to the Chip shop', /Chip shop/.test(pk.text) && !pk.disabled, JSON.stringify(pk));
  await g.click('#pkStart'); await sleep(400);
  ok('poker: that button opens the Chip shop', await g.isVisible('#pkShop'));
  await g.goto(BASE + '/club.html#shop'); await sleep(1500);
  const more = await g.$$eval('.club-more-shops a', x => x.map(a => a.getAttribute('href')));
  ok('shop: links to the poker chip shop and card magic', more.includes('poker.html?shop=1') && more.includes('magic.html'), more.join(' '));
  const earn = await g.$$eval('.cbx-card .club-earn', x => x.map(a => a.textContent + ' ' + a.getAttribute('href')));
  ok('shop: boxes you cannot afford say how many coins are missing and link to Quests', earn.length > 0 && earn.every(t => /You need [\d,]+ more coins/.test(t) && t.endsWith('club.html#quests')), earn.join(' | '));
  await Promise.all([g.waitForFunction(() => location.hash === '#quests'), g.click('.cbx-card .club-earn')]); await sleep(800);
  ok('shop: the Quests link opens Quests', await g.evaluate(() => location.hash === '#quests' && /Quests|quest/i.test(document.querySelector('.club-tabs .on, [aria-selected=true], .club-tab.on')?.textContent || document.body.innerText.slice(0, 400))));
  await g.goto(BASE + '/index.html'); await sleep(800);
  await menuTo(g, 'poker.html?shop=1');
  ok('menu: Poker chips opens the Chip shop', file(g) === 'poker.html' && await g.isVisible('#pkShop'));
  ok('pages: no page errors', !g.errors.length, g.errors.join(' | '));
  await g.context().close();
  await browser.close();
  console.log(failures ? failures + ' failure(s)' : 'all passed');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

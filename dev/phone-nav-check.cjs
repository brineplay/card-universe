// 7.1 phone navigation check: the Menu sheet in the bottom bar reaches every page and section.
// For each phone size and language: opens the menu on every page, taps every tile, and checks
// that each tap lands on the right page and section, the right bottom-bar tab is highlighted,
// nothing at the end of a page hides behind the bottom bar, there is no sideways scrolling and
// no page error. Also checks the sheet itself: 44 px targets, labels that fit, live badges,
// focus trap, Escape / backdrop / swipe-down to close, reduced motion, opening offline, and the
// language picker inside it.
// Run: BASE=http://127.0.0.1:8093 node dev/phone-nav-check.cjs   (ONLY=390-en,360-en to run some setups)
const { chromium, newPage, sleep, BASE } = require('./lib');

const SETUPS = [
  { name: '390-en', viewport: { width: 390, height: 844 }, lang: 'en' },
  { name: '360-en', viewport: { width: 360, height: 740 }, lang: 'en' },
  { name: '390-de', viewport: { width: 390, height: 844 }, lang: 'de' },
  { name: '360-ru', viewport: { width: 360, height: 740 }, lang: 'ru' },
  { name: '360-cs', viewport: { width: 360, height: 740 }, lang: 'cs' },
].filter(s => !process.env.ONLY || process.env.ONLY.split(',').includes(s.name));

// Pages that show the bottom bar, with the tab that should be highlighted there.
const PAGES = [
  ['index.html', 'home'], ['library.html', 'play'], ['uno.html', 'play'], ['poker.html', 'play'], ['party.html', 'play'],
  ['friend.html', 'play'], ['puzzles.html', 'play'], ['tutorial.html', 'play'], ['arena.html', 'arena'],
  ['club.html', 'quests'], ['pass.html', 'quests'], ['clubs.html', 'menu'], ['review.html', 'menu'],
  ['profile.html', 'menu'], ['settings.html', 'menu'], ['account.html', 'menu'], ['friends.html', 'menu'], ['replay.html', 'menu'], ['championships.html', 'arena'],
  ['support.html', 'menu'], ['whats-new.html', 'menu'], ['holiday.html', 'menu'],
  ['custom.html', 'play'], ['magic.html', 'play'], ['career.html', 'play'], ['story.html', 'play'], ['challenges.html', 'quests'], ['lounge.html', 'menu'],
];
// Every tile: where it must land, which tab is then highlighted, and an extra check on the section.
const TILES = {
  'library.html': ['play'], 'uno.html': ['play'], 'poker.html': ['play'], 'solitaire.html': [null],
  'party.html': ['play'], 'custom.html': ['play'], 'friend.html': ['play'], 'arena.html': ['arena'], 'puzzles.html': ['play'],
  'pass.html': ['quests'], 'challenges.html': ['quests'], 'club.html#quests': ['quests', 'quests'], 'index.html#cuDaily': ['home', 'daily'],
  'clubs.html': ['menu'], 'championships.html': ['arena'], 'friends.html': ['menu', 'friendsTab'], 'friends.html#messages': ['menu', 'friendsTab'],
  'tutorial.html': ['play'], 'magic.html': ['play'], 'career.html': ['play'], 'story.html': ['play'], 'history.html': ['menu'], 'review.html': ['menu'], 'library.html#rules': [null, 'rules'], 'index.html?tour=1': [null, 'tour'],
  'club.html#shop': ['menu', 'club'], 'poker.html?shop=1': ['play'], 'club.html#avatar': ['menu', 'club'], 'club.html#inventory': ['menu', 'club'],
  'club.html#achievements': ['menu', 'club'], 'settings.html': ['menu'], 'account.html': ['menu'],
  'profile.html': ['menu'], // the profile card at the top of the sheet
  'support.html': ['menu'], 'whats-new.html': ['menu'], 'holiday.html': ['menu'], 'lounge.html': ['menu'],
};

let failures = 0, checks = 0;
const fail = (where, msg) => { failures++; console.log('  FAIL', where, '-', msg); };
const ok = (cond, where, msg) => { checks++; if (!cond) fail(where, msg); return cond; };

async function openMenu(p) {
  await p.tap('#cuBottomNav [data-tab=menu]');
  await p.waitForFunction(() => document.querySelector('#cuMenu.open') && !document.getElementById('cuMenu').hidden, null, { timeout: 4000 });
  await sleep(320);
}
async function pageState(p) {
  return p.evaluate(() => {
    const dock = document.getElementById('cuBottomNav');
    const out = {
      path: location.pathname.split('/').pop() + location.search + location.hash,
      sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
      dock: !!dock && !dock.hidden, tab: dock?.querySelector('[aria-current=page]')?.dataset.tab || null,
    };
    return out;
  });
}
// The last thing on the page must be fully above the bottom bar once the page is scrolled to the end.
async function bottomClear(p) {
  return p.evaluate(async () => {
    const dock = document.getElementById('cuBottomNav');
    if (!dock || dock.hidden) return { skip: 'no bar' };
    window.scrollTo(0, document.documentElement.scrollHeight);
    await new Promise(r => setTimeout(r, 250));
    const skip = e => e.closest('#cuBottomNav,#cuMenu,.cu-tour,script,style,template,dialog,[hidden],[aria-hidden=true],.cu-sheet-backdrop,#setup,details:not([open]) > :not(summary)');
    const fixedUp = e => { for (let x = e; x && x !== document.body; x = x.parentElement) { const c = getComputedStyle(x); if (c.position === 'fixed' || c.position === 'sticky') return true; } return false; };
    let best = null, bestB = -1;
    for (const e of document.body.querySelectorAll('*')) {
      if (skip(e)) continue;
      const r = e.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;
      const c = getComputedStyle(e);
      if (c.visibility === 'hidden' || +c.opacity === 0) continue;
      const leaf = ![...e.children].some(k => { const q = k.getBoundingClientRect(); return q.width && q.height; });
      if (!leaf) continue;
      if (fixedUp(e)) continue;
      const b = r.bottom + scrollY;
      if (b >= bestB) { bestB = b; best = e; }
    }
    if (!best) return { skip: 'nothing' };
    const r = best.getBoundingClientRect(), top = dock.getBoundingClientRect().top;
    const x = Math.min(Math.max(r.left + Math.min(r.width / 2, 40), 2), innerWidth - 2), y = Math.min(r.bottom - 2, innerHeight - 1);
    const hit = document.elementFromPoint(x, y);
    const name = best.tagName.toLowerCase() + (best.id ? '#' + best.id : '') + (best.className && typeof best.className === 'string' ? '.' + best.className.trim().split(/\s+/)[0] : '') + ' "' + (best.textContent || '').trim().slice(0, 30) + '"';
    return { name, bottom: Math.round(r.bottom), barTop: Math.round(top), clear: r.bottom <= top + 0.5, hit: !!hit && (hit === best || best.contains(hit) || hit.contains(best)), hitName: hit ? hit.tagName + '.' + (hit.className || '') : null };
  });
}
async function sheetChecks(p, where) {
  const s = await p.evaluate(() => {
    const m = document.getElementById('cuMenu'), sheet = m.querySelector('.cu-menu-sheet'), r = sheet.getBoundingClientRect();
    const items = [...m.querySelectorAll('.cu-menu-tile, .cu-menu-profile, .cu-menu-coins, .cu-menu-close')];
    const small = items.filter(e => { const q = e.getBoundingClientRect(); return q.width < 44 || q.height < 44; }).map(e => e.textContent.trim());
    const clipped = [...m.querySelectorAll('.cu-menu-label')].filter(e => {
      if (e.scrollWidth > e.clientWidth + 1) return true;
      const h = e.getBoundingClientRect().height; e.style.webkitLineClamp = 'unset'; e.style.display = 'block';
      const full = e.getBoundingClientRect().height; e.style.webkitLineClamp = ''; e.style.display = '';
      return full > h + 1;
    }).map(e => e.textContent);
    const tileOverflow = [...m.querySelectorAll('.cu-menu-tile')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent);
    const btn = document.querySelector('#cuBottomNav [data-tab=menu]');
    return {
      top: r.top, left: r.left, right: r.right, vw: innerWidth, small, clipped, tileOverflow,
      expanded: btn.getAttribute('aria-expanded'), focusIn: m.contains(document.activeElement),
      role: sheet.getAttribute('role'), modal: sheet.getAttribute('aria-modal'), label: document.getElementById(sheet.getAttribute('aria-labelledby'))?.textContent,
      closeLabel: m.querySelector('.cu-menu-close').getAttribute('aria-label'),
      tiles: [...m.querySelectorAll('a.cu-menu-tile, a.cu-menu-profile')].map(a => a.getAttribute('href')),
      mainInert: !!document.querySelector('main')?.inert,
      scrollable: getComputedStyle(m.querySelector('.cu-menu-body')).overflowY,
    };
  });
  ok(s.top >= 0 && s.left >= -0.5 && s.right <= s.vw + 0.5, where, `sheet outside the screen ${JSON.stringify([s.top, s.left, s.right])}`);
  ok(!s.small.length, where, 'targets under 44px: ' + s.small.join(', '));
  ok(!s.clipped.length, where, 'labels cut off: ' + s.clipped.join(', '));
  ok(!s.tileOverflow.length, where, 'tile content overflows: ' + s.tileOverflow.join(', '));
  ok(s.expanded === 'true' && s.focusIn, where, 'menu button not expanded or focus not inside');
  ok(s.role === 'dialog' && s.modal === 'true' && s.label && s.closeLabel, where, 'dialog semantics missing');
  ok(s.mainInert, where, 'page behind the menu is not inert');
  ok(s.scrollable === 'auto', where, 'menu body does not scroll');
  return s;
}

async function run(browser, setup) {
  console.log(`\n== ${setup.name} (${setup.viewport.width}x${setup.viewport.height}, ${setup.lang})`);
  const p = await newPage(browser, setup.name, { viewport: setup.viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  await p.addInitScript(l => { try { if (!sessionStorage.getItem('pnc')) { sessionStorage.setItem('pnc', '1'); localStorage.setItem('cu-app-tour-v1', '{"v":1}'); localStorage.setItem('cu-story-seen-v1', '{"1-intro":1}'); localStorage.setItem('card-universe-app-language', l); } } catch (e) {} }, setup.lang);
  const errs = () => { const e = p.errors.splice(0); return e; };

  // 1. Open the menu on every page (sheet checks once per page) and check each page's own layout.
  let allTiles = null;
  for (const [pg, tab] of PAGES) {
    const where = `${setup.name} ${pg}`;
    await p.goto(BASE + '/' + pg, { waitUntil: 'load' }); await sleep(700);
    const st = await pageState(p);
    ok(st.dock, where, 'bottom bar hidden');
    ok(st.tab === tab, where, `tab ${st.tab} highlighted, expected ${tab}`);
    ok(st.sw <= st.cw + 1, where, `sideways scroll ${st.sw}>${st.cw}`);
    const bc = await bottomClear(p);
    if (!bc.skip) ok(bc.clear && bc.hit, where, `last element ${bc.name} hidden by the bar (bottom ${bc.bottom}, bar ${bc.barTop}, hit ${bc.hitName})`);
    await p.evaluate(() => window.scrollTo(0, 0));
    await openMenu(p);
    const s = await sheetChecks(p, where);
    allTiles = allTiles || s.tiles;
    // Close it a different way on each page: Escape, backdrop, close button, swipe down, Menu tab.
    const how = PAGES.findIndex(x => x[0] === pg) % 5;
    if (how === 0) await p.keyboard.press('Escape');
    else if (how === 1) await p.mouse.click(setup.viewport.width / 2, 4);
    else if (how === 2) await p.tap('#cuMenu .cu-menu-close');
    else if (how === 3) await p.evaluate(async () => {
      const bar = document.querySelector('#cuMenu .cu-menu-bar'), r = bar.getBoundingClientRect(), x = r.left + r.width / 2;
      const t = y => new Touch({ identifier: 1, target: bar, clientX: x, clientY: y });
      bar.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [t(r.top + 10)], changedTouches: [t(r.top + 10)] }));
      for (let y = 30; y <= 210; y += 30) { bar.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, touches: [t(r.top + 10 + y)], changedTouches: [t(r.top + 10 + y)] })); await new Promise(z => setTimeout(z, 16)); }
      bar.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [t(r.top + 220)] }));
    });
    else await p.tap('#cuBottomNav [data-tab=menu]');
    await sleep(400);
    const closed = await p.evaluate(() => ({ hidden: document.getElementById('cuMenu').hidden, exp: document.querySelector('#cuBottomNav [data-tab=menu]').getAttribute('aria-expanded'), inert: !!document.querySelector('main')?.inert, scroll: getComputedStyle(document.documentElement).overflow }));
    ok(closed.hidden && closed.exp === 'false' && !closed.inert && closed.scroll !== 'hidden', where, `menu did not close (way ${how}) ${JSON.stringify(closed)}`);
    const e = errs(); ok(!e.length, where, 'page errors: ' + e.join(' | '));
  }

  // 2. Tap every tile (from Home, a fresh load each time) and check where it lands.
  const want = Object.keys(TILES);
  ok(want.every(h => allTiles.includes(h)) && allTiles.every(h => want.includes(h)), setup.name, 'tile list differs: ' + allTiles.join(' '));
  for (const href of allTiles) {
    const where = `${setup.name} tile ${href}`;
    const [tab, extra] = TILES[href] || [];
    await p.goto(BASE + '/index.html', { waitUntil: 'load' }); await sleep(500);
    await openMenu(p);
    const sel = href === 'profile.html' ? '#cuMenu a.cu-menu-profile' : `#cuMenu a.cu-menu-tile[href="${href}"]`;
    await p.tap(sel);
    const [path, hash] = href.split('#');
    await p.waitForFunction(([pa, h]) => (location.pathname.endsWith('/' + pa.split('?')[0]) && (!h || location.hash === '#' + h || h === 'rules')), [path, hash], { timeout: 8000 }).catch(() => {});
    await p.waitForLoadState('load'); await sleep(900);
    const st = await pageState(p);
    const landed = st.path.split('#')[0].split('?')[0] === path.split('?')[0] && (!hash || hash === 'rules' || st.path.endsWith('#' + hash));
    ok(landed, where, 'landed on ' + st.path);
    ok(st.sw <= st.cw + 1, where, `sideways scroll ${st.sw}>${st.cw}`);
    const menuGone = await p.evaluate(() => !document.querySelector('#cuMenu.open'));
    ok(menuGone, where, 'menu still open after the tap');
    if (tab) ok(st.tab === tab, where, `tab ${st.tab} highlighted, expected ${tab}`);
    if (extra === 'daily') {
      const v = await p.evaluate(() => { const r = document.getElementById('cuDaily').getBoundingClientRect(); return r.top >= -2 && r.top < innerHeight && r.height > 0; });
      ok(v, where, 'daily reward not scrolled into view');
    } else if (extra === 'rules') {
      const v = await p.evaluate(() => [...document.querySelectorAll('.dialog,#modal,dialog')].some(d => (d.open || (!d.hidden && getComputedStyle(d).display !== 'none')) && d.getBoundingClientRect().height > 0) && location.hash === '');
      ok(v, where, 'rules did not open');
    } else if (extra === 'tour') {
      await sleep(500);
      const v = await p.evaluate(() => !!document.querySelector('.cu-tour:not([hidden]) .cu-tour-card'));
      ok(v, where, 'app tour did not start');
    } else if (extra === 'club') {
      const v = await p.evaluate(() => ({ h: location.hash, on: document.querySelector('.club-tabs .on, .cu-collection-tabs .on')?.textContent || '', title: document.querySelector('h1')?.textContent || '' }));
      const word = { '#shop': /shop|laden|obchod|магазин/i, '#avatar': /avatar|аватар/i, '#inventory': /invent|sammlung|kolekc|sbírk|коллекц/i, '#achievements': /achiev|erfolg|úspěch|достижен/i }[v.h];
      ok(!word || word.test(v.on + ' ' + v.title), where, `section not shown: ${JSON.stringify(v)}`);
    } else if (extra === 'friendsTab') {
      await p.waitForFunction(() => !document.getElementById('frGuest')?.hidden || document.querySelector('#frTabs [aria-selected=true]'), null, { timeout: 6000 }).catch(() => {});
      // Signed out, the page shows its sign-in card; signed in, the section named by the hash.
      const v = await p.evaluate(() => ({ h: location.hash, on: document.querySelector('#frTabs [aria-selected=true]')?.dataset.tab || '', guest: !document.getElementById('frGuest')?.hidden }));
      ok(v.guest || v.on === (hash || 'friends'), where, `friends section not shown: ${JSON.stringify(v)}`);
    } else if (extra === 'arenaTab') {
      const v = await p.evaluate(() => location.hash);
      ok(v === '#' + hash, where, 'arena section hash lost: ' + v);
    }
    if (extra !== 'rules' && extra !== 'tour') {
      const bc = await bottomClear(p);
      if (!bc.skip) ok(bc.clear && bc.hit, where, `last element ${bc.name} hidden by the bar (bottom ${bc.bottom}, bar ${bc.barTop}, hit ${bc.hitName})`);
    }
    const e = errs(); ok(!e.length, where, 'page errors: ' + e.join(' | '));
  }

  // 3. Sheet behaviour on Home: badges, focus trap, offline, reduced motion, language picker.
  const where = setup.name + ' sheet';
  await p.evaluate(() => { localStorage.removeItem('cu-economy-v1'); });
  await p.goto(BASE + '/index.html', { waitUntil: 'load' }); await sleep(600);
  await openMenu(p);
  const b = await p.evaluate(() => ({
    daily: document.querySelector('#cuMenu a[href="index.html#cuDaily"] .cu-menu-badge')?.textContent,
    puzzles: document.querySelector('#cuMenu a[href="puzzles.html"] .cu-menu-badge')?.textContent,
    dot: !document.querySelector('#cuBottomNav [data-tab=menu] .cu-nav-badge').hidden,
    quick: document.querySelector('#cuQuick [data-quick=puzzles]')?.textContent,
  }));
  ok(b.daily === '!' && /^0\/4$/.test(b.puzzles || '') && b.dot, where, 'badges on a fresh save: ' + JSON.stringify(b));
  ok(b.quick === '0/4', where, 'Home quick row puzzle badge: ' + b.quick);
  // Focus stays inside the sheet (plus the Menu button that closes it).
  let escaped = 0;
  for (let i = 0; i < 40; i++) {
    await p.keyboard.press(i % 7 === 6 ? 'Shift+Tab' : 'Tab');
    if (!(await p.evaluate(() => document.getElementById('cuMenu').contains(document.activeElement) || document.activeElement === document.querySelector('#cuBottomNav [data-tab=menu]')))) escaped++;
  }
  ok(!escaped, where, `focus left the menu ${escaped} times`);
  await p.keyboard.press('Escape'); await sleep(350);
  ok(await p.evaluate(() => document.activeElement === document.querySelector('#cuBottomNav [data-tab=menu]')), where, 'focus not returned to the Menu button');
  // Claim the daily reward: the badge and the tab dot go away.
  await p.tap('.cu-daily-claim').catch(() => {}); await sleep(800);
  await openMenu(p);
  // The daily badge goes; the tab dot stays only while another item still has something to claim
  // (claiming the daily reward also gives season pass XP, which can unlock a pass reward).
  const after = await p.evaluate(() => ({ daily: !!document.querySelector('#cuMenu a[href="index.html#cuDaily"] .cu-menu-badge'), dot: !document.querySelector('#cuBottomNav [data-tab=menu] .cu-nav-badge').hidden, other: [...document.querySelectorAll('#cuMenu a:not([href="index.html#cuDaily"]) .cu-menu-badge')].filter(b => /^\d+$/.test(b.textContent.trim())).length }));
  ok(!after.daily && after.dot === after.other > 0, where, 'daily badge still shown after claiming: ' + JSON.stringify(after));
  await p.keyboard.press('Escape'); await sleep(350);
  // Offline: the sheet needs nothing from the network.
  await p.context().setOffline(true);
  const t0 = Date.now(); await openMenu(p); const opened = Date.now() - t0;
  const tiles = await p.evaluate(() => document.querySelectorAll('#cuMenu .cu-menu-tile').length);
  ok(tiles >= 25, where, 'offline menu has ' + tiles + ' tiles');
  console.log(`  menu opened offline in ${opened} ms (tap + 320 ms wait), ${tiles} tiles`);
  await p.keyboard.press('Escape'); await sleep(350);
  await p.context().setOffline(false);
  // Reduced motion: no slide.
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await openMenu(p);
  const dur = await p.evaluate(() => getComputedStyle(document.querySelector('#cuMenu .cu-menu-sheet')).transitionDuration);
  ok(/^0s/.test(dur), where, 'reduced motion still slides: ' + dur);
  // Language picker inside the menu.
  await p.tap('#cuMenu [data-act=lang]'); await sleep(200);
  const langs = await p.evaluate(() => [...document.querySelectorAll('#cuMenuLangs button')].map(b => [b.dataset.lang, b.getBoundingClientRect().height, b.getAttribute('aria-pressed')]));
  ok(langs.length === 10 && langs.every(l => l[1] >= 44) && langs.find(l => l[0] === setup.lang)?.[2] === 'true', where, 'language list: ' + JSON.stringify(langs));
  const other = setup.lang === 'en' ? 'cs' : 'en';
  await Promise.all([p.waitForNavigation({ waitUntil: 'load' }), p.tap(`#cuMenuLangs [data-lang=${other}]`)]); await sleep(600);
  ok(await p.evaluate(o => document.documentElement.lang === o && CardLocales.get() === o, other), where, 'language did not switch to ' + other);
  await p.evaluate(l => localStorage.setItem('card-universe-app-language', l), setup.lang);
  await p.emulateMedia({ reducedMotion: 'no-preference' });
  const e = errs(); ok(!e.length, where, 'page errors: ' + e.join(' | '));
  await p.context().close();
}

(async () => {
  const browser = await chromium.launch();
  for (const s of SETUPS) await run(browser, s);
  await browser.close();
  console.log(`\nphone-nav-check: ${checks} checks, ${failures} failures`);
  process.exit(failures ? 1 : 0);
})();

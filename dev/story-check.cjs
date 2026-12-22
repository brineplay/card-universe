// 7.9 Coach Max's World Tour (story-core.js, story.html): weekly chapters, reward claims, the cloud merge, every lesson
// and duel setup starting on its game page, duels round by round, a real match, Home and Career links, and playing
// without internet. Serve the repo first (BASE, default http://127.0.0.1:8080):
//   node dev/story-check.cjs [chapters|setups|duels|real|offline]   (CHROMIUM_PATH=/path/to/chrome for another browser)
// Screenshots go to dev/out/story-*.png.
'use strict';
const path = require('path');
const { chromium, newPage, sleep, waitFor, BASE, OUT } = require('./lib');
let failures = 0;
const ok = (name, cond, extra = '') => { if (!cond) failures++; console.log(cond ? 'PASS' : 'FAIL', name, extra); };
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 };
const small = { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 };
const desk = { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 };
// Days after Monday 21 December 2026 (local time) for the page's clock; the story's weeks start then.
const DAY = 86400000;
const atDay = (d) => new Date(2026, 11, 21 + Math.floor(d), 12 + Math.round((d % 1) * 24)).getTime();
function setup(clockAt) {
  return (clock) => {
    try {
      const c = JSON.parse(localStorage.getItem('cu-profile') || '{}');
      c.coach = { seen: ['hearts', 'durak-throw', 'durak-transfer', 'durak', 'classic', 'eights', 'fish', 'gin', 'cheat', 'president', 'rummy', 'spades', 'cribbage', 'speed', 'euchre'], completed: [], practiced: [], guidedWins: [] };
      localStorage.setItem('cu-profile', JSON.stringify(c));
      localStorage.setItem('cu-tour-v1', '1');
    } catch (e) {}
    if (clock) {
      // The page's clock: clock.at when the test opened the page, then running on (the same on every page load).
      const D = Date, now = D.now.bind(D), off = clock.at - clock.base;
      class FD extends D { constructor(...a) { super(...(a.length ? a : [now() + off])); } static now() { return now() + off; } }
      window.Date = FD;
    }
  };
}
async function open(browser, label, opts, at = atDay(1)) {
  const p = await newPage(browser, 'story-' + label, opts);
  await p.addInitScript(setup(), { at, base: Date.now() });
  return p;
}
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const claim = (p, ch, step, gold) => p.evaluate(([ch, step, gold]) => window.CUEconomy.claimRewardLocal({ type: 'story', ch, step, gold }), [ch, step, gold]);
const coins = (p) => p.evaluate(() => window.CUEconomy.read().coins);
const story = (p) => p.evaluate(() => window.CUStory.read());
const gameVisible = (p) => p.evaluate(() => {
  document.querySelector('dialog.cu-coach-offer[open] .cu-coach-secondary')?.click();
  const vis = (id) => { const e = document.getElementById(id); return e && !e.hidden && (e.offsetWidth || e.offsetHeight); };
  if (location.pathname.endsWith('party.html')) return document.querySelector('.party-app')?.dataset.screen === 'match';
  return vis('game') && !vis('menu');
});

// Chapters open week by week, in order; claim rules; the page at each stage.
async function chapters(browser) {
  const p = await open(browser, 'chapters', phone);
  await p.goto(BASE + '/story.html');
  await p.waitForSelector('.st-chapter');
  ok('first visit: the chapter 1 story scene opens', !!(await p.waitForSelector('dialog.st-scene[open]', { timeout: 4000 }).catch(() => null)));
  await p.click('dialog.st-scene [data-skip]');
  ok('skip shows every line and the lesson button', (await p.$$eval('dialog.st-scene .st-line:not([hidden])', (a) => a.length)) === 4 && /lesson/i.test(await p.$eval('dialog.st-scene [data-next]', (e) => e.textContent)));
  await p.click('dialog.st-scene [data-close]');
  const pins = await p.$$eval('.st-pin', (a) => a.map((e) => e.className));
  ok('12 cities on the route, only Paris open', pins.length === 12 && pins[0].includes('open') && pins.slice(1).every((c) => c.includes('locked')), JSON.stringify(pins));
  ok('chapter 1: lesson open, duel locked', await p.$eval('#ch-1 .st-step:nth-child(2)', (e) => e.className.includes('open')) && !!(await p.$('#ch-1 .st-duel .st-lock')));
  ok('no sideways scroll (390)', (await overflow(p)) <= 1, String(await overflow(p)));
  await p.screenshot({ path: path.join(OUT, 'story-phone-start.png') });
  const c0 = await coins(p);
  ok('claim: the duel waits for the lesson', !(await claim(p, 1, 'duel')).ok);
  ok('claim: chapter 2 is not open in week 1', !(await claim(p, 2, 'lesson')).ok);
  ok('claim: unknown chapter or step refused', !(await claim(p, 13, 'lesson')).ok && !(await claim(p, 1, 'boss')).ok);
  const r1 = await claim(p, 1, 'lesson');
  ok('claim: lesson pays 25 coins once', r1.ok && (await coins(p)) === c0 + 25 && !(await claim(p, 1, 'lesson')).ok, JSON.stringify(r1));
  const r2 = await claim(p, 1, 'duel', false);
  const owned = await p.evaluate(() => window.CUEconomy.read().owned);
  ok('claim: duel pays 100 coins and the Globetrotter title', r2.ok && (await coins(p)) === c0 + 125 && owned.includes('title:x62-1'), JSON.stringify(r2));
  ok('claim: the same duel pays once', !(await claim(p, 1, 'duel', false)).ok);
  const c1 = await coins(p), r3 = await claim(p, 1, 'duel', true);
  ok('claim: a later flawless duel turns the stamp gold, no coins', r3.ok && (await coins(p)) === c1 && (await story(p)).won[1][1] === 1);
  ok('claim: chapter 2 still waits for Monday 28 December', !(await claim(p, 2, 'lesson')).ok);
  await p.reload();
  await p.waitForSelector('.st-chapter');
  ok('week 1 done: the hero says when chapter 2 opens', /Chapter 2/.test(await p.$eval('.st-hero', (e) => e.textContent)) && !!(await p.$('.st-wait')));
  ok('passport: Paris stamped in gold', await p.$eval('.st-stamp:first-child', (e) => e.className.includes('gold')));
  await p.screenshot({ path: path.join(OUT, 'story-phone-week1-done.png'), fullPage: true });
  // Every reward item exists and draws.
  const items = await p.evaluate(() => window.CUStory.items.map((x) => [x.id, !!window.CUEconomy.byId[x.id], !!(window.CUPassArt.preview(x) || '').length]));
  ok('15 reward items in the catalog, all drawn', items.length === 15 && items.every((x) => x[1] && x[2]), JSON.stringify(items.filter((x) => !x[1] || !x[2])));
  const chs = await p.evaluate(() => window.CUStory.CHAPTERS.map((c) => c.rewards).flat());
  ok('every item is the reward of exactly one chapter', new Set(chs).size === 15 && chs.length === 15);
  ok('no page errors (chapters)', !p.errors.length, p.errors.slice(0, 3).join(' ; '));
  await p.context().close();

  // Week 6, nothing played: only chapter 1 is open (chapters go in order), five are released.
  const q = await open(browser, 'week6', small, atDay(37));
  await q.goto(BASE + '/story.html');
  await q.waitForSelector('.st-chapter');
  let s = await q.evaluate(() => window.CUStory.summary());
  ok('week 6: six chapters out, chapter 1 to play', s.released === 6 && s.current === 1, JSON.stringify(s));
  ok('claim: chapter 2 needs chapter 1 won', !(await claim(q, 2, 'lesson')).ok);
  for (let n = 1; n <= 5; n++) { await claim(q, n, 'lesson'); await claim(q, n, 'duel', n % 2 === 0); }
  s = await q.evaluate(() => window.CUStory.summary());
  ok('week 6: five chapters won in a row, chapter 6 next', s.stamps === 5 && s.gold === 2 && s.current === 6, JSON.stringify(s));
  ok('claim: chapter 6 lesson yes, chapter 7 not out in week 6', (await claim(q, 6, 'lesson')).ok && !(await claim(q, 7, 'lesson')).ok);
  await q.reload();
  await q.waitForSelector('#ch-6');
  ok('no sideways scroll (360)', (await overflow(q)) <= 1, String(await overflow(q)));
  await q.screenshot({ path: path.join(OUT, 'story-360-week6.png'), fullPage: true });
  // Picking a stamp shows its chapter, with its ending to read again.
  await q.click('.st-stamp:nth-child(3) button');
  await q.waitForSelector('#ch-3.won');
  await q.click('#ch-3 [data-scene="outro"]');
  await q.waitForSelector('dialog.st-scene[open]');
  ok('a won chapter: its ending can be read again', /Amira|Crowe/.test(await q.$eval('dialog.st-scene', (e) => e.textContent)));
  await q.click('dialog.st-scene [data-close]');
  ok('no page errors (week 6)', !q.errors.length, q.errors.slice(0, 3).join(' ; '));
  await q.context().close();

  // The last week: everything done, the merge, the Home card and the Career link.
  const w = await open(browser, 'final', desk, atDay(80));
  await w.goto(BASE + '/story.html');
  await w.waitForSelector('.st-chapter');
  for (let n = 1; n <= 12; n++) { await claim(w, n, 'lesson'); await claim(w, n, 'duel', true); }
  s = await w.evaluate(() => window.CUStory.summary());
  const own = await w.evaluate(() => window.CUEconomy.read().owned);
  ok('all 12 chapters: tour complete with the Grand Tour Deck', s.done && s.gold === 12 && own.includes('deck:x62') && own.includes('title:x62-4'), JSON.stringify(s));
  // Merge (cloud-sync calls CUStory.merge(base, local, remote, merged)).
  const m = await w.evaluate(() => {
    const S = window.CUStory, sv = (coins, les, won) => ({ version: 1, coins, owned: [], history: [], story: { v: 1, les, won } });
    const out = [];
    let m = { ...sv(125, [1], { 1: [50, 0] }) };
    S.merge(sv(0, [], {}), sv(125, [1], { 1: [40, 1] }), sv(125, [1], { 1: [50, 0] }), m = sv(250, [1], { 1: [50, 0] }));
    out.push(m.coins, JSON.stringify(m.story));
    m = sv(225, [1, 2], {});
    S.merge(sv(125, [1], { 1: [40, 0] }), sv(250, [1, 2], { 1: [40, 0] }), sv(200, [1], { 1: [40, 0], 2: [60, 0] }), m = sv(325, [1], { 1: [40, 0], 2: [60, 0] }));
    out.push(m.coins, JSON.stringify(m.story));
    m = { version: 1, coins: 50, owned: [], history: [] };
    S.merge({ version: 1, coins: 0 }, sv(25, [1], {}), { version: 1, coins: 25 }, m);
    out.push(m.coins, JSON.stringify(m.story));
    return out;
  });
  ok('merge: lesson and chapter done on both devices paid once, earlier time, gold kept', m[0] === 125 && m[1] === JSON.stringify({ v: 1, les: [1], won: { 1: [40, 1] } }), m.slice(0, 2).join(' '));
  ok('merge: a lesson done here is added to the cloud copy', m[2] === 325 && JSON.parse(m[3]).les.join() === '1,2' && JSON.parse(m[3]).won[2], m.slice(2, 4).join(' '));
  ok('merge: story added to a cloud copy without one', m[4] === 50 && JSON.parse(m[5]).les[0] === 1, m.slice(4).join(' '));
  await w.goto(BASE + '/index.html');
  await w.waitForSelector('.cu-hub-story', { timeout: 8000 }).catch(() => null);
  ok('Home: World Tour card', /complete/i.test(await w.$eval('.cu-hub-story', (e) => e.textContent).catch(() => '')));
  await w.goto(BASE + '/career.html');
  await w.waitForSelector('.cc-story', { timeout: 8000 }).catch(() => null);
  ok('Career page links to the World Tour', !!(await w.$('.cc-story[href="story.html"]')));
  ok('no page errors (final)', !w.errors.length, w.errors.slice(0, 3).join(' ; '));
  await w.context().close();
}

// Every lesson and every duel round setup starts on its game page, and the started match fits it.
async function setups(browser) {
  const p = await open(browser, 'setups', desk, atDay(90));
  await p.goto(BASE + '/story.html');
  await p.waitForSelector('.st-chapter');
  const list = await p.evaluate(() => {
    const S = window.CUStory, C = window.CUCareer, out = [];
    for (const ch of S.CHAPTERS) {
      out.push([ch.n + ' lesson', C.setupLink(ch.lesson, { story: ch.n + '-l' }), ch.lesson]);
      for (const r of [...new Set(ch.rounds)]) out.push([ch.n + ' duel ' + r.game, C.setupLink(r, { story: ch.n + '-d' }), r]);
    }
    return out;
  });
  for (const [name, link, st] of list) {
    await p.goto(BASE + '/' + link);
    const started = await waitFor(() => gameVisible(p), 9000).catch(() => false);
    const fits = started && await p.evaluate((st) => { const r = window.CUPlayHub.recent()[0]; return !!r && window.CUCareer.setupFits(st, { m: 'solo', r: 'w', g: r.g, p: r.p }); }, st);
    ok(`setup ${name}: starts on ${link.split("?")[0]}`, started && fits, link + " started=" + started + " fits=" + fits + (fits ? "" : " recent=" + JSON.stringify(await p.evaluate(() => window.CUPlayHub.recent().slice(0, 2)))));
  }
  ok('no page errors (setups)', !p.errors.length, p.errors.slice(0, 3).join(' ; '));
  await p.context().close();
}

// Duels round by round with forced match results on the game page.
async function duels(browser) {
  const p = await open(browser, 'duels', phone, atDay(80));
  await p.goto(BASE + '/story.html');
  await p.waitForSelector('.st-chapter');
  const slot = (link) => (link.startsWith('uno') ? 'uno' : link.startsWith('library') ? 'lib' : null);
  async function playRound(link, result) {
    await p.goto(BASE + '/' + link);
    await waitFor(() => gameVisible(p), 9000);
    const s = slot(link);
    if (s) await p.evaluate(([s, r]) => window.CUPlayHub.finish(s, { result: r, opponents: [['Bot', 1]] }), [s, result]);
    else throw new Error('no slot for ' + link);
    await p.waitForSelector('dialog.cu-story-pop[open]');
    return p.$eval('dialog.cu-story-pop', (e) => [e.className, e.textContent, e.querySelector('a.main').getAttribute('href')]);
  }
  // Duel before the lesson: not counted, sends to the lesson.
  let pop = await playRound(await p.evaluate(() => window.CUStory.duelLink(1)), 'w');
  ok('a duel round before the lesson sends to the lesson', /lesson comes first/.test(pop[1]) && /story=1-l/.test(pop[2]) && !(await story(p)).won[1], pop[1]);
  // The lesson: a loss counts.
  const c0 = await coins(p);
  pop = await playRound(await p.evaluate(() => window.CUStory.lessonLink(1)), 'l');
  ok('lesson: any result counts, +25 coins, then the duel', /Lesson done/.test(pop[1]) && (await coins(p)) === c0 + 25 && /story=1-d/.test(pop[2]), pop[1]);
  await p.screenshot({ path: path.join(OUT, 'story-lesson-done-phone.png') });
  // Best of three: W, L, W → beaten, normal stamp.
  pop = await playRound(pop[2], 'w');
  ok('round 1 won: 1 : 0', /Round won/.test(pop[1]) && /1 : 0/.test(pop[1]), pop[1]);
  pop = await playRound(pop[2], 'l');
  ok('round 2 lost: 1 : 1', /Round lost/.test(pop[1]) && /1 : 1/.test(pop[1]), pop[1]);
  const c1 = await coins(p);
  pop = await playRound(pop[2], 'w');
  const won = (await story(p)).won[1];
  ok('round 3 won: rival beaten, Paris stamp, +100 coins and the title', /Rival beaten/.test(pop[1]) && /Paris/.test(pop[1]) && /Globetrotter/.test(pop[1]) && won && won[1] === 0 && (await coins(p)) === c1 + 100, pop[1]);
  await p.screenshot({ path: path.join(OUT, 'story-rival-beaten-phone.png') });
  // The ending opens on the story page.
  await p.goto(BASE + '/' + pop[2]);
  await p.waitForSelector('dialog.st-scene[open]');
  ok('"Read the ending" opens the ending scene', /Magnifique/.test(await p.$eval('dialog.st-scene', (e) => e.textContent)));
  await p.click('dialog.st-scene [data-close]');
  // Rematch won 2 : 0: the stamp turns gold, no more coins.
  const c2 = await coins(p);
  await playRound(await p.evaluate(() => window.CUStory.duelLink(1)), 'w');
  pop = await playRound(await p.evaluate(() => window.CUStory.duelLink(1)), 'w');
  ok('rematch won 2 : 0: beaten again, the stamp turns gold, no coins', /beaten again/.test(pop[1]) && /gold now/.test(pop[1]) && (await story(p)).won[1][1] === 1 && (await coins(p)) === c2, pop[1]);
  // Chapter 2 (UNO vs 2 bots): L, L → the rival wins, the duel restarts.
  await claim(p, 2, 'lesson');
  await playRound(await p.evaluate(() => window.CUStory.duelLink(2)), 'l');
  pop = await playRound(await p.evaluate(() => window.CUStory.duelLink(2)), 'l');
  const d2 = await p.evaluate(() => window.CUStory.duel(2));
  ok('two lost rounds: Lucas wins the duel, a new duel starts at 0 : 0', /Lucas wins the duel/.test(pop[1]) && /Rematch/.test(pop[1]) && d2.r.length === 0 && d2.lost === 2, pop[1] + JSON.stringify(d2));
  // A draw does not count; a match with another setup does not count.
  pop = await playRound(await p.evaluate(() => window.CUStory.duelLink(2)), 'd');
  ok('a draw replays the round', /draw/i.test(pop[1]) && (await p.evaluate(() => window.CUStory.duel(2))).r.length === 0, pop[1]);
  await p.goto(BASE + '/uno.html?coachGame=classic&bots=3&level=Normal&replay=1&story=2-d');
  await waitFor(() => gameVisible(p), 9000);
  await p.evaluate(() => window.CUPlayHub.finish('uno', { result: 'w', opponents: [['Bot', 1]] }));
  await sleep(500);
  ok('another setup with the story link does not count', !(await p.$('dialog.cu-story-pop')) && (await p.evaluate(() => window.CUStory.duel(2))).r.length === 0);
  // The final: three different games, a flawless 2 : 0 gives the gold stamp and the deck.
  for (let n = 2; n <= 11; n++) { await claim(p, n, 'lesson'); await claim(p, n, 'duel'); }
  await claim(p, 12, 'lesson');
  pop = await playRound(await p.evaluate(() => window.CUStory.duelLink(12)), 'w');
  ok('final round 1 (UNO) won, next round is Durak', /1 : 0/.test(pop[1]) && /library\.html\?game=durak.*variant=transfer.*story=12-d/.test(pop[2]), pop[2]);
  pop = await playRound(pop[2], 'w');
  ok('final won 2 : 0: tour complete, gold stamp, Grand Tour Deck', /World Tour complete/.test(pop[1]) && /Gold stamp/.test(pop[1]) && /Grand Tour Deck/.test(pop[1]) && (await story(p)).won[12][1] === 1, pop[1]);
  await p.screenshot({ path: path.join(OUT, 'story-final-phone.png') });
  ok('no page errors (duels)', !p.errors.length, p.errors.slice(0, 3).join(' ; '));
  await p.context().close();
}

// Random legal play on the Card games page until the story result shows.
async function playOutLibrary(p, limit = 2500) {
  for (let k = 0; k < limit; k++) {
    const r = await p.evaluate(() => {
      document.querySelector('dialog.cu-coach-offer[open] .cu-coach-secondary')?.click();
      if (document.querySelector('.cu-story-pop')) return 'end';
      const vis = (e) => e && !e.disabled && (e.offsetParent !== null || e.closest('dialog[open]'));
      const pick = (a) => a[Math.floor(Math.random() * a.length)];
      for (const s of ['#modalBody button:not(#again):not(#backMenu)', '#hand button:not([disabled])', '#actions button']) {
        const c = [...document.querySelectorAll(s)].filter(vis);
        if (c.length) { pick(c).click(); return 'go'; }
      }
      return 'go';
    });
    if (r === 'end') return k;
    await sleep(90);
  }
  return -1;
}
// A real lesson match from the story page's Play button to the story result.
async function real(browser) {
  const p = await open(browser, 'real', phone);
  await p.addInitScript(() => { try { localStorage.setItem('cu-story-seen-v1', JSON.stringify({ '1-intro': 1 })); } catch (e) {} });
  await p.goto(BASE + '/story.html');
  await p.waitForSelector('#ch-1 [data-step="lesson"]');
  await p.click('#ch-1 [data-step="lesson"]');
  await p.waitForLoadState('domcontentloaded');
  const n = await playOutLibrary(p);
  ok('a real Crazy Eights lesson match ends with the story result', n >= 0, `(${n} moves)`);
  ok('the lesson is saved', (await story(p)).les.includes(1));
  await p.screenshot({ path: path.join(OUT, 'story-real-lesson-phone.png') });
  ok('no page errors (real match)', !p.errors.length, p.errors.slice(0, 3).join(' ; '));
  await p.context().close();
}

// Without internet: the World Tour page and a lesson open from the offline copy, and the lesson is saved.
async function offline(browser) {
  const p = await open(browser, 'offline', phone);
  await p.addInitScript(() => { try { localStorage.setItem('cu-story-seen-v1', JSON.stringify({ '1-intro': 1 })); } catch (e) {} });
  await p.goto(BASE + '/story.html');
  await p.waitForSelector('.st-chapter');
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.reload();
  await waitFor(() => p.evaluate(() => !!navigator.serviceWorker.controller));
  await waitFor(() => p.evaluate(async () => { const ks = await caches.keys(); const c = await caches.open(ks.find((k) => k.startsWith('uno-universe-'))); return !!(await c.match('./story.html')) && !!(await c.match('./library.html')) && !!(await c.match('./coach-max.png')); }), 30000);
  await p.context().setOffline(true);
  await p.goto(BASE + '/story.html');
  await p.waitForSelector('.st-chapter');
  ok('offline: the World Tour page opens', (await p.$$eval('.st-pin', (a) => a.length)) === 12);
  ok('offline: Max\'s picture shows', await p.$eval('.st-hero .st-max', (e) => e.complete && e.naturalWidth > 0));
  await p.click('#ch-1 [data-step="lesson"]');
  await waitFor(() => p.evaluate(() => location.pathname.endsWith('library.html') && document.getElementById('game') && !document.getElementById('game').hidden).catch(() => false), 10000);
  await p.evaluate(() => window.CUPlayHub.finish('lib', { result: 'w', opponents: [['Bot', 1]] }));
  await p.waitForSelector('dialog.cu-story-pop[open]');
  ok('offline: the lesson is saved', (await story(p)).les.includes(1));
  await p.goto(BASE + '/index.html');
  await waitFor(() => p.$('.cu-hub-story'), 8000).catch(() => null);
  ok('offline: Home shows the World Tour card', !!(await p.$('.cu-hub-story')));
  await p.screenshot({ path: path.join(OUT, 'story-home-offline-phone.png') });
  await p.context().setOffline(false);
  ok('no page errors (offline)', !p.errors.filter((e) => !/Failed to fetch|NetworkError|ERR_INTERNET/.test(e)).length, p.errors.slice(0, 3).join(' ; '));
  await p.context().close();
}

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const only = process.argv.slice(2), run = (k) => !only.length || only.includes(k);
    if (run('chapters')) await chapters(browser);
    if (run('setups')) await setups(browser);
    if (run('duels')) await duels(browser);
    if (run('real')) await real(browser);
    if (run('offline')) await offline(browser);
  } catch (e) {
    failures++;
    console.log('FAIL', e.stack);
  } finally {
    await browser.close();
  }
  console.log(failures ? failures + ' FAILED' : 'ALL PASSED');
  process.exit(failures ? 1 : 0);
})();

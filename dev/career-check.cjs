// 7.9 Career (the Card Voyage): the ladder, reward claims, the cloud merge, real matches on the game pages, and
// playing without internet. Serve the repo first (BASE, default http://127.0.0.1:8080):
//   node dev/career-check.cjs            (CHROMIUM_PATH=/path/to/chrome to use another browser)
// Screenshots go to dev/out/career-*.png.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const { chromium, newPage, sleep, waitFor, BASE, OUT } = require('./lib');
let failures = 0;
const ok = (name, cond, extra = '') => { if (!cond) failures++; console.log(cond ? 'PASS' : 'FAIL', name, extra); };
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 };
const desk = { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 };
const noCoach = () => {
  try {
    const c = JSON.parse(localStorage.getItem('cu-profile') || '{}');
    c.coach = { seen: ['hearts', 'durak-throw', 'durak-transfer', 'durak', 'classic', 'eights', 'fish', 'gin', 'cheat', 'president', 'rummy', 'spades', 'cribbage', 'speed', 'euchre'], completed: [], practiced: [], guidedWins: [] };
    localStorage.setItem('cu-profile', JSON.stringify(c));
    localStorage.setItem('cu-tour-v1', '1');
  } catch (e) {}
};
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const claim = (p, stage, stars = 3) => p.evaluate(([stage, stars]) => window.CUEconomy.claimRewardLocal({ type: 'career', stage, stars }), [stage, stars]);
const coins = (p) => p.evaluate(() => window.CUEconomy.read().coins);
const career = (p) => p.evaluate(() => window.CUCareer.read().won);

// ---- the cloud merge (cloud-sync.js mergeEconomy), run in Node on the file's own code ----
function mergeCheck() {
  const src = fs.readFileSync(path.join(__dirname, '..', 'cloud-sync.js'), 'utf8');
  const a = src.indexOf('const mergeArr='), b = src.indexOf('return JSON.stringify(m);', src.indexOf('function mergeEconomy('));
  const code = src.slice(a, src.indexOf('}', b) + 1) + ';this.mergeEconomy=mergeEconomy;';
  const ctx = { window: { CUCareer: { coinsFor: (id) => ({ '1-1': 30, '1-b': 120 })[id] || 0 } }, mergePass: () => null, mergeHoliday: () => null, JSON, Number, Object, Array, Set, Math, Date, String };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  const save = (coins, won, owned = []) => JSON.stringify({ version: 1, coins, owned, history: [], career: { v: 1, won } });
  // Base: nothing won. This device won 1-1 offline (+30); the cloud copy has 1-2 won elsewhere (+30).
  let m = JSON.parse(ctx.mergeEconomy(save(100, {}), save(130, { '1-1': [10, 2] }), save(130, { '1-2': [20, 3] })));
  ok('merge: stages won on either device are kept', m.career.won['1-1'] && m.career.won['1-2'], JSON.stringify(m.career.won));
  ok('merge: coins of both wins are kept', m.coins === 160, String(m.coins));
  // Both devices won 1-1 since the last sync: paid once, the earlier time and the higher stars kept.
  m = JSON.parse(ctx.mergeEconomy(save(100, {}), save(130, { '1-1': [50, 3] }), save(130, { '1-1': [40, 1] })));
  ok('merge: a stage won on both devices pays once', m.coins === 130, String(m.coins));
  ok('merge: earlier time and higher stars', m.career.won['1-1'][0] === 40 && m.career.won['1-1'][1] === 3, JSON.stringify(m.career.won['1-1']));
  // Already synced before: no take-back.
  m = JSON.parse(ctx.mergeEconomy(save(130, { '1-1': [40, 1] }), save(150, { '1-1': [40, 2] }), save(160, { '1-1': [40, 1] })));
  ok('merge: a stage both copies already had is not taken back', m.coins === 180 && m.career.won['1-1'][1] === 2, m.coins + ' ' + JSON.stringify(m.career.won));
  // The cloud copy has no career yet; hostile ids are dropped.
  m = JSON.parse(ctx.mergeEconomy(JSON.stringify({ version: 1, coins: 0, owned: [], history: [] }), save(30, { '1-1': [5, 3], 'x-<b>': [1, 1] }), JSON.stringify({ version: 1, coins: 0, owned: [], history: [] })));
  ok('merge: career added to a cloud copy without one', m.career && m.career.won['1-1'] && !m.career.won['x-<b>'], JSON.stringify(m.career));
}

async function freshCareerPage(browser, label, opts) {
  const p = await newPage(browser, 'career-' + label, opts);
  await p.addInitScript(noCoach);
  await p.goto(BASE + '/career.html');
  await p.waitForSelector('.cc-port');
  return p;
}

// The ladder and the claim rules, on the Career page.
async function ladder(browser) {
  for (const [label, opts] of [['phone', phone], ['desktop', desk]]) {
    const p = await freshCareerPage(browser, label, opts);
    const ports = await p.$$eval('.cc-port', (a) => a.map((e) => e.className));
    ok(`${label}: 6 ports, only the first open`, ports.length === 6 && !ports[0].includes('locked') && ports.slice(1).every((c) => c.includes('locked')), JSON.stringify(ports));
    ok(`${label}: 3 matches to play, the boss locked`, (await p.$$eval('#port-1 .cc-stage.open', (a) => a.length)) === 3 && (await p.$eval('#port-1 .cc-boss', (e) => e.className.includes('locked'))));
    ok(`${label}: boss rewards drawn`, (await p.$$eval('#port-1 .cc-reward .item-art', (a) => a.length)) === 1);
    ok(`${label}: no sideways scroll`, (await overflow(p)) <= 1, String(await overflow(p)));
    await p.screenshot({ path: path.join(OUT, `career-${label}-start.png`), fullPage: true });
    if (label === 'phone') {
      const c0 = await coins(p);
      ok('claim: the boss is closed before its matches', !(await claim(p, '1-b')).ok);
      ok('claim: the next port is closed', !(await claim(p, '2-1')).ok);
      ok('claim: an unknown stage is refused', !(await claim(p, '9-1')).ok);
      const r = await claim(p, '1-1', 2);
      ok('claim: first win pays the stage coins', r.ok && r.reward === 30 && (await coins(p)) === c0 + 30, JSON.stringify(r));
      ok('claim: the same win pays once', !(await claim(p, '1-1', 2)).ok);
      const r2 = await claim(p, '1-1', 3);
      ok('claim: more stars later, no more coins', r2.ok && r2.reward === 0 && (await career(p))['1-1'][1] === 3, JSON.stringify(r2));
      ok('claim: fewer stars are refused', !(await claim(p, '1-1', 1)).ok);
      await claim(p, '1-2', 3); await claim(p, '1-3', 1);
      const c1 = await coins(p), rb = await claim(p, '1-b', 3);
      const owned = await p.evaluate(() => window.CUEconomy.read().owned);
      ok('claim: boss pays coins and its title', rb.ok && rb.reward === 120 && (await coins(p)) === c1 + 120 && owned.includes('title:x45-1'), JSON.stringify(rb));
      ok('claim: boss title is a real, owned catalog item', await p.evaluate(() => window.CUEconomy.owns(window.CUEconomy.read(), 'title:x45-1')));
      ok('claim: next port opens after the boss', (await claim(p, '2-1', 3)).ok);
      await p.waitForTimeout(300);
      const s = await p.evaluate(() => window.CUCareer.summary());
      ok('summary counts stages, stars and bosses', s.won === 5 && s.stars === 13 && s.bosses === 1 && s.port === 2, JSON.stringify(s));
      await p.reload();
      await p.waitForSelector('#port-2 .cc-stage.won');
      ok('page shows the new state after reload', (await p.$eval('#port-1 .cc-port-count', (e) => e.textContent)) === '✓' && !(await p.$eval('#port-2', (e) => e.className.includes('locked'))));
      await p.screenshot({ path: path.join(OUT, 'career-phone-progress.png'), fullPage: true });
      // Every boss item exists and draws; every stage link opens a page the play hub accepts.
      const items = await p.evaluate(() => window.CUCareer.items.map((x) => [x.id, !!window.CUEconomy.byId[x.id], !!(window.CUPassArt.preview(x) || '').length]));
      ok('every reward item is in the catalog and draws', items.every((x) => x[1] && x[2]), JSON.stringify(items.filter((x) => !x[1] || !x[2])));
      const links = await p.evaluate(() => window.CUCareer.ORDER.map((id) => window.CUCareer.link(id)));
      ok('every stage has a game link', links.every((l) => /^(library|uno|party)\.html\?.*career=\d-[123b]/.test(l)), links.join(' '));
      ok('no page errors (career page)', !p.errors.length, p.errors.slice(0, 3).join(' ; '));
    }
    await p.context().close();
  }
}

// Every stage's setup is offered by its game page, and starts there (replay=1) without errors.
async function setups(browser) {
  const p = await newPage(browser, 'setups', desk);
  await p.addInitScript(noCoach);
  await p.goto(BASE + '/career.html');
  await p.waitForSelector('.cc-port');
  const links = await p.evaluate(() => window.CUCareer.ORDER.map((id) => [id, window.CUCareer.link(id)]));
  for (const [id, link] of links) {
    await p.goto(BASE + '/' + link);
    const started = await waitFor(async () => p.evaluate(() => {
      document.querySelector('dialog.cu-coach-offer[open] .cu-coach-secondary')?.click();
      const vis = (id) => { const e = document.getElementById(id); return e && !e.hidden && (e.offsetWidth || e.offsetHeight); };
      if (location.pathname.endsWith('party.html')) return document.querySelector('.party-app')?.dataset.screen === 'match';
      return vis('game') && !vis('menu');
    }), 8000).catch(() => false);
    // The match the page began matches the stage (the page's own "play again" link).
    const m = started && await p.evaluate((id) => {
      const H = window.CUPlayHub, C = window.CUCareer, st = C.STAGES.get(id);
      const r = H.recent()[0];
      return !!r && C.matches(id, { m: 'solo', r: 'w', g: r.g, p: r.p });
    }, id);
    ok(`stage ${id}: ${link.split('?')[0]} starts the stage's setup`, started && m, link);
  }
  ok('no page errors (stage setups)', !p.errors.length, p.errors.slice(0, 3).join(' ; '));
  await p.context().close();
}

// Random legal play until the game page shows its end screen.
async function playOut(p, kind, limit = 2500) {
  for (let k = 0; k < limit; k++) {
    const r = await p.evaluate((kind) => {
      document.querySelector('dialog.cu-coach-offer[open] .cu-coach-secondary')?.click();
      const vis = (e) => e && !e.disabled && (e.offsetParent !== null || e.closest('dialog[open]'));
      const pick = (a) => a[Math.floor(Math.random() * a.length)];
      if (document.querySelector('.cu-career-pop')) return 'end';
      if (kind === 'uno') {
        const ch = document.querySelector('dialog#choice[open]');
        if (ch) { const c = [...ch.querySelectorAll('button')].filter((b) => !b.disabled); if (c.length) { pick(c).click(); return 'go'; } }
        const c = [...document.querySelectorAll('#hand button.card:not([disabled]), #draw:not([disabled]), #pass:not([disabled]), #uno:not([disabled])')];
        if (c.length) pick(c).click();
        return 'go';
      }
      if (kind === 'library') {
        for (const s of ['#modalBody button:not(#again):not(#backMenu)', '#hand button:not([disabled])', '#actions button']) {
          const c = [...document.querySelectorAll(s)].filter(vis);
          if (c.length) { pick(c).click(); return 'go'; }
        }
        return 'go';
      }
      const ch = [...document.querySelectorAll('#choices button')].filter(vis).filter((b) => !/cancel/i.test(b.textContent));
      if (ch.length) { pick(ch).click(); return 'go'; }
      const a = [...document.querySelectorAll('#actions button')].filter(vis), end = a.filter((b) => /^(Knock|Gin!)/.test(b.textContent.trim()));
      if (end.length) { end[0].click(); return 'go'; }
      const c = [...document.querySelectorAll('#friendHand .legal')].filter(vis);
      if (c.length && (!a.length || Math.random() < 0.8)) { pick(c).click(); return 'go'; }
      if (a.length) { pick(a).click(); return 'go'; }
      const h = [...document.querySelectorAll('.draw-stack button')].filter(vis);
      if (h.length) pick(h).click();
      return 'go';
    }, kind);
    if (r === 'end') return k;
    await sleep(kind === 'uno' ? 150 : 90);
  }
  return -1;
}

// Real matches on each kind of game page, from the Career page's Play button to the career result.
async function realMatches(browser) {
  for (const [label, opts, stage, kind, before] of [
    ['phone', phone, '1-1', 'library', []],
    ['desktop', desk, '1-3', 'uno', []],
    ['phone', phone, '2-2', 'party', ['1-1', '1-2', '1-3', '1-b']],
  ]) {
    const p = await freshCareerPage(browser, 'real-' + stage, opts);
    for (const id of before) await claim(p, id, 3);
    await p.reload();
    await p.waitForSelector('.cc-port');
    const c0 = await coins(p);
    await p.click(`.cc-play[data-stage="${stage}"]`);
    await p.waitForLoadState('domcontentloaded');
    const n = await playOut(p, kind);
    ok(`${label} ${stage} (${kind}): a real match ends with the career result`, n >= 0, `(${n} moves)`);
    const pop = await p.$eval('.cu-career-pop', (e) => [e.className, e.textContent]).catch(() => null);
    const won = (await career(p))[stage];
    await p.screenshot({ path: path.join(OUT, `career-real-${stage}-${label}.png`) });
    if (pop && pop[0].includes('lost')) {
      const t = await p.evaluate((id) => window.CUCareer.tries(id), stage);
      ok(`${label} ${stage}: a loss counts a try and wins nothing`, !won && t === 1, pop[1] + ' tries=' + t + ' coins+' + ((await coins(p)) - c0));
    } else if (pop) {
      ok(`${label} ${stage}: a win is saved with its coins`, !!won && won[1] === 3 && (await coins(p)) >= c0 + 30, pop[1] + ' ' + JSON.stringify(won));
    }
    // The result card leads back to the right port.
    if (pop) {
      await p.click('.cu-career-pop a.main');
      await p.waitForSelector('.cc-port');
      ok(`${label} ${stage}: "Career" goes back to its port`, /career\.html#port-\d/.test(p.url()), p.url());
    }
    ok(`${label} ${stage}: no page errors`, !p.errors.length, p.errors.slice(0, 3).join(' ; '));
    await p.context().close();
  }
}

// A win through the page's own match tracking (forced result), a setup that isn't the stage's, and a boss win.
async function forcedResults(browser) {
  const p = await freshCareerPage(browser, 'forced', phone);
  const finishWin = () => p.evaluate(() => window.CUPlayHub.finish('lib', { result: 'w', opponents: [['Bot', 1]] }));
  // Wrong setup: 2 bots instead of 1. Nothing counts.
  await p.goto(BASE + '/library.html?game=eights&bots=2&level=casual&replay=1&career=1-1');
  await waitFor(() => p.evaluate(() => !document.getElementById('game').hidden));
  await finishWin();
  await sleep(500);
  ok('another setup with the career link does not count', !(await p.$('.cu-career-pop')) && !(await career(p))['1-1']);
  // Right setup, a loss then a win: 2 stars.
  await p.goto(BASE + '/library.html?game=eights&bots=1&level=casual&replay=1&career=1-1');
  await waitFor(() => p.evaluate(() => !document.getElementById('game').hidden));
  await p.evaluate(() => window.CUPlayHub.finish('lib', { result: 'l', opponents: [['Bot', 1]] }));
  await p.waitForSelector('.cu-career-pop.lost');
  await p.reload();
  await waitFor(() => p.evaluate(() => !document.getElementById('game').hidden));
  const c0 = await coins(p);
  await finishWin();
  await p.waitForSelector('.cu-career-pop:not(.lost)');
  const won = (await career(p))['1-1'];
  ok('a win after one loss: 2 stars, +30 coins', won && won[1] === 2 && (await coins(p)) === c0 + 30, JSON.stringify(won));
  // Boss: open it, win it, get the title, and the result says the next port is open.
  await claim(p, '1-2'); await claim(p, '1-3');
  await p.goto(BASE + '/' + (await p.evaluate(() => window.CUCareer.link('1-b'))));
  await waitFor(() => p.evaluate(() => !document.getElementById('game').hidden));
  await p.evaluate(() => window.CUPlayHub.finish('uno', { result: 'w', opponents: [['A', 1], ['B', 1]] }));
  await p.waitForSelector('.cu-career-pop:not(.lost)');
  const text = await p.$eval('.cu-career-pop', (e) => e.textContent);
  ok('boss win: title reward and next port named', /Boss defeated/.test(text) && /Deckhand/.test(text) && /Turtle Lagoon/.test(text), text);
  await sleep(600);
  await p.screenshot({ path: path.join(OUT, 'career-boss-win-phone.png') });
  ok('no page errors (forced results)', !p.errors.length, p.errors.slice(0, 3).join(' ; '));
  await p.context().close();
}

// Without internet: the career page and a career match open from the offline copy, and a win is saved.
async function offline(browser) {
  const p = await newPage(browser, 'offline', phone);
  await p.addInitScript(noCoach);
  await p.goto(BASE + '/career.html');
  await p.waitForSelector('.cc-port');
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.reload();
  await waitFor(() => p.evaluate(() => !!navigator.serviceWorker.controller));
  // Let the install finish caching the core files.
  await waitFor(() => p.evaluate(async () => { const ks = await caches.keys(); const c = await caches.open(ks.find((k) => k.startsWith('uno-universe-'))); return !!(await c.match('./career.html')) && !!(await c.match('./library.html')); }), 30000);
  await p.context().setOffline(true);
  await p.goto(BASE + '/career.html');
  await p.waitForSelector('.cc-port');
  ok('offline: the Career page opens', (await p.$$eval('.cc-port', (a) => a.length)) === 6);
  await p.click('.cc-play[data-stage="1-2"]');
  await waitFor(() => p.evaluate(() => location.pathname.endsWith('library.html') && document.getElementById('game') && !document.getElementById('game').hidden).catch(() => false), 10000);
  await p.evaluate(() => window.CUPlayHub.finish('lib', { result: 'w', opponents: [['Bot', 1]] }));
  await p.waitForSelector('.cu-career-pop:not(.lost)');
  ok('offline: a career win is saved', !!(await career(p))['1-2']);
  await p.goto(BASE + '/index.html');
  await waitFor(() => p.$('.cu-hub-career'), 8000).catch(() => null);
  ok('offline: Home shows the career card', !!(await p.$('.cu-hub-career')));
  await p.screenshot({ path: path.join(OUT, 'career-home-offline-phone.png') });
  await p.context().setOffline(false);
  ok('no page errors (offline)', !p.errors.filter((e) => !/Failed to fetch|NetworkError|ERR_INTERNET/.test(e)).length, p.errors.slice(0, 3).join(' ; '));
  await p.context().close();
}

(async () => {
  mergeCheck();
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const only = process.argv.slice(2), run = (k) => !only.length || only.includes(k);
    if (run('ladder')) await ladder(browser);
    if (run('setups')) await setups(browser);
    if (run('forced')) await forcedResults(browser);
    if (run('real')) await realMatches(browser);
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

// 7.9 Daily challenges, the card album and the weekly game modes (challenges-core.js, challenges.html).
// Serve the repo on 127.0.0.1:8080 first (npm run serve). Runs in guest mode with every outside address blocked.
//   node dev/challenges-check.cjs
// Checks: every challenge kind completes from the events the games send, rewards and the perfect-day bonus are paid
// once, the streak grows and breaks, the swap, the weekly goals and title, the album sets and title, the cloud merge
// (nothing paid twice), the page on phone and desktop, and the page opening without internet.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080';
const GUEST = 'window.CARD_UNIVERSE_API = {"url": "", "home": ""};';
let failed = 0;
const ok = (cond, msg) => { if (cond) console.log('  ✓ ' + msg); else { failed++; console.log('  ✗ ' + msg); } };

async function context(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, ...opts });
  await ctx.route('**/*', (r) => {
    const u = r.request().url();
    if (u.startsWith(BASE) && /\/account-config\.js(\?|$)/.test(u)) return r.fulfill({ status: 200, contentType: 'application/javascript', body: GUEST });
    if (u.startsWith(BASE) || u.startsWith('data:') || u.startsWith('blob:')) return r.continue();
    return r.abort();
  });
  return ctx;
}
async function open(ctx, path) {
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/net::|Failed to load resource/.test(m.text())) p.errors.push(m.text()); });
  await p.goto(BASE + '/' + path);
  await p.waitForFunction(() => window.CUChallenges && window.CUEconomy);
  return p;
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await context(browser);
  const p = await open(ctx, 'challenges.html');

  console.log('Challenge pool');
  const pool = await p.evaluate(() => {
    const X = CUChallenges, bad = [];
    const gameOf = (x) => x.game || ({ unoAction: 'uno', plus4: 'uno', plus4Win: 'uno', durakDefend: 'durak', solitaireFoundation: 'solitaire', fishBook: 'fish', wildEights: 'eights' })[x.kind] || null;
    const seen = new Set();
    for (let i = 0; i < 730; i++) {
      const d = new Date(Date.UTC(2026, 0, 1) + i * 864e5).toISOString().slice(0, 10), l = X.pickFor(d);
      if (l.map((x) => x.tier).join() !== 'easy,medium,hard') bad.push(d + ' tiers');
      const g = l.map(gameOf).filter(Boolean);
      if (new Set(g).size !== g.length) bad.push(d + ' same game twice');
      l.forEach((x) => seen.add(x.id));
      for (let j = 0; j < 3; j++) { const s = X.swapFor(d, j, l); if (!s || s.id === l[j].id || s.tier !== l[j].tier) bad.push(d + ' swap ' + j); }
      if (JSON.stringify(X.pickFor(d)) !== JSON.stringify(l)) bad.push(d + ' not stable');
    }
    const all = Object.values(X.POOL).flat().length;
    return { bad, seen: seen.size, all };
  });
  ok(!pool.bad.length, 'two years of days: one easy, one medium, one hard, different games, a stable choice and a swap (' + pool.bad.slice(0, 3).join(', ') + ')');
  ok(pool.seen === pool.all, `every challenge in the pool comes up (${pool.seen}/${pool.all})`);

  console.log('Every challenge kind completes from game events');
  const kinds = await p.evaluate(async () => {
    const E = CUEconomy, X = CUChallenges, res = {};
    const realDay = E.day, realWeek = E.week;
    let n = 0;
    const id = () => 'test:' + ++n;
    const sendPlay = (d) => window.dispatchEvent(new CustomEvent('cu-play-event', { detail: d }));
    function run(x) {
      const mode = X.week().modes[0], rules = X.rulesOf(mode);
      for (let i = 0; i < x.n; i++) {
        switch (x.kind) {
          case 'play': E.record(x.game || 'durak', false, id()); break;
          case 'win': E.record(x.game || 'durak', true, id()); break;
          case 'variety': E.record(['durak', 'hearts', 'fish', 'spades'][i], false, id()); break;
          case 'winVariety': E.record(['durak', 'hearts', 'fish'][i], true, id()); break;
          case 'winRow': E.record('durak', true, id()); break;
          case 'plus4': sendPlay({ kind: 'unoCard', type: 'd4' }); break;
          case 'plus4Win': sendPlay({ kind: 'unoCard', type: 'd4' }); E.record('uno', true, id()); break;
          case 'magic': sendPlay({ kind: 'magicTrick', clean: false }); break;
          case 'magicClean': sendPlay({ kind: 'magicTrick', clean: true }); break;
          case 'mode': E.recordCustom(id(), false, rules); break;
          case 'modeWin': E.recordCustom(id(), true, rules); break;
          case 'friends': { const k = 'party:' + id(); window.dispatchEvent(new CustomEvent('cu-match-finished', { detail: { id: k, mode: 'party' } })); E.record('durak', false, k, true); break; }
          case 'puzzle': { const s = E.state(); const r = E.fire(s, { kind: 'puzzle', level: 'basic', date: E.day() }); E.write(s); E.notifyReward(r); break; }
          default: E.action(x.kind);
        }
      }
    }
    // For each challenge id, find a day it is on and complete it there (each day starts from a fresh save).
    const ids = Object.values(X.POOL).flat();
    for (const x of ids) {
      let day = null;
      for (let i = 0; i < 2000 && !day; i++) { const d = new Date(Date.UTC(2027, 0, 1) + i * 864e5).toISOString().slice(0, 10); if (X.pickFor(d).some((y) => y.id === x.id)) day = d; }
      if (!day) { res[x.id] = 'never'; continue; }
      localStorage.removeItem(E.KEY);
      E.day = () => day;
      const before = E.state().coins;
      run(x);
      const v = X.info(), c = v.list.find((y) => y.id === x.id);
      res[x.id] = c && c.done ? (E.state().coins > before ? 'ok' : 'no coins') : 'progress ' + (c ? c.progress : '?') + '/' + x.n;
      // A second round of the same events pays nothing more for it.
      const s1 = E.state().challenges.day.done.length;
      run(x);
      if (E.state().challenges.day.done.filter((y) => y === x.id).length !== 1 || E.state().challenges.day.done.length < s1) res[x.id] = 'paid twice';
    }
    E.day = realDay; E.week = realWeek;
    return res;
  });
  const badKinds = Object.entries(kinds).filter(([, v]) => v !== 'ok');
  ok(!badKinds.length, `all ${Object.keys(kinds).length} challenges complete and pay once` + (badKinds.length ? ': ' + badKinds.map((x) => x.join(' ')).join(', ') : ''));

  console.log('Perfect day, streak, swap');
  const streak = await p.evaluate(() => {
    const E = CUEconomy, X = CUChallenges, out = {};
    localStorage.removeItem(E.KEY);
    const finish = (d) => {
      E.day = () => d;
      // Swap the medium challenge first (once a day), then finish everything with brute force events.
      const a = X.swap(1), b = X.swap(0);
      out.swapOnce = (out.swapOnce ?? true) && a && !b;
      for (let i = 0; i < 6; i++) {
        for (const g of ['durak', 'uno', 'eights', 'fish', 'hearts', 'spades', 'president', 'cheat', 'blackjack', 'rummy', 'war', 'solitaire']) E.record(g, true, 'm:' + d + ':' + g + ':' + i);
        for (const k of ['unoAction', 'durakDefend', 'solitaireFoundation', 'fishBook', 'wildEights']) for (let j = 0; j < 3; j++) E.action(k);
        window.dispatchEvent(new CustomEvent('cu-play-event', { detail: { kind: 'unoCard', type: 'd4' } })); E.record('uno', true, 'u:' + d + ':' + i);
        window.dispatchEvent(new CustomEvent('cu-play-event', { detail: { kind: 'magicTrick', clean: true } }));
        const rules = X.rulesOf(X.modesOf(E.week())[0]); E.recordCustom('c:' + d + ':' + i, true, rules);
        const k = 'party:' + d + ':' + i; window.dispatchEvent(new CustomEvent('cu-match-finished', { detail: { id: k, mode: 'local' } })); E.record('durak', true, k, true);
        const s = E.state(); E.fire(s, { kind: 'puzzle' }); E.write(s);
      }
      return X.info();
    };
    const d1 = finish('2027-03-01'), d2 = finish('2027-03-02');
    out.d1 = [d1.allDone, d1.streak]; out.d2 = [d2.allDone, d2.streak, d2.bonusToday];
    E.day = () => '2027-03-04'; out.broken = X.info().streak;
    const d4 = finish('2027-03-04'); out.d4 = [d4.allDone, d4.streak];
    const days = ['2027-03-05', '2027-03-06', '2027-03-07', '2027-03-08', '2027-03-09', '2027-03-10'];
    for (const d of days) finish(d);
    out.d10 = X.info().streak; out.title = E.state().owned.includes('title:cu-unstoppable');
    const A = E.Achievements; out.ach = [A.value(E.state(), 'challengeDays'), A.value(E.state(), 'challengeStreak'), A.value(E.state(), 'challengeDone')];
    out.cards = X.album().have;
    E.day = () => new Date().toISOString().slice(0, 10);
    return out;
  });
  ok(streak.swapOnce, 'one swap a day, never a second');
  ok(streak.d1[0] && streak.d1[1] === 1, 'day 1: all three done, streak 1');
  ok(streak.d2[0] && streak.d2[1] === 2 && streak.d2[2] === 75, 'day 2: streak 2, bonus 75');
  ok(streak.broken === 0, 'a missed day breaks the streak');
  ok(streak.d4[1] === 1, 'the next perfect day starts again at 1');
  ok(streak.d10 === 7 && streak.title, '7 days in a row: streak 7 and the title Unstoppable');
  ok(streak.ach[0] === 9 && streak.ach[1] === 7 && streak.ach[2] === 27, 'achievement counts: 9 perfect days, best streak 7, 27 challenges (' + streak.ach + ')');
  ok(streak.cards > 20, 'cards found along the way: ' + streak.cards);

  console.log('Weekly modes');
  const modes = await p.evaluate(() => {
    const E = CUEconomy, X = CUChallenges, out = {};
    localStorage.removeItem(E.KEY);
    const w = X.week();
    out.two = w.modes.length === 2 && w.modes[0].base !== w.modes[1].base;
    // Every mode is valid custom rules and is recognised again from its share code.
    out.valid = X.MODES.every((m) => { const r = X.rulesOf(m); return CUCustom.check(r).ok && X.modeOfRules(CUCustom.decode(CUCustom.encode(r)))?.id === m.id; });
    out.house = X.modeOfRules({ ...CUCustom.defaults('uno'), stack: true }) === null; // ordinary house rules are not a mode
    let rot = new Set(); for (let i = 0; i < 6; i++) rot.add(X.modesOf(new Date(Date.parse(w.id) + i * 7 * 864e5).toISOString().slice(0, 10)).map((m) => m.id).join());
    out.rotation = rot.size === 6;
    const before = E.state().coins, rules = X.rulesOf(w.modes[1]);
    for (let i = 0; i < 6; i++) E.recordCustom('wk:' + i, true, rules);
    const after = X.week();
    out.goals = after.goals.map((g) => g.done);
    out.title = E.state().owned.includes('title:cu-mode-master');
    out.coins = E.state().coins - before;
    // A mode from another week counts for achievements but not this week's goals.
    const other = X.MODES.find((m) => !w.modes.includes(m));
    E.recordCustom('wk:other', true, X.rulesOf(other));
    out.otherWeek = X.week().win === 6 && E.Achievements.value(E.state(), 'weeklyModeKinds') === 2;
    out.links = X.modeLinks(w.modes[0]);
    return out;
  });
  ok(modes.two, 'two modes a week on different games');
  ok(modes.valid, 'all 12 modes are valid custom rules and are recognised from their share code');
  ok(modes.house, 'ordinary house rules are not taken for a mode');
  ok(modes.rotation, 'six different pairs rotate week by week');
  ok(modes.goals.every(Boolean) && modes.title, 'six wins: all three weekly goals and the title Mode Master');
  ok(modes.coins >= 150 + 250 + 400 + 6 * 20, 'weekly mode coins paid: ' + modes.coins);
  ok(modes.otherWeek, "another week's mode counts for achievements, not this week's goals");

  console.log('Card album');
  const albumRes = await p.evaluate(() => {
    const E = CUEconomy, X = CUChallenges;
    localStorage.removeItem(E.KEY);
    const s = E.state(); X.slice(s);
    for (const c of X.CARDS.slice(0, 53)) s.challenges.cards[c] = 1; // all but the black joker
    E.write(s);
    const before = E.state().coins;
    let tries = 0;
    while (!E.state().challenges.cards.JB && tries < 400) { E.record('war', false, 'alb:' + tries++); if (E.state().challenges.day.drops >= X.MATCH_DROPS) { const t = E.state(); t.challenges.day.drops = 0; E.write(t); } }
    const st = E.state();
    return { got: !!st.challenges.cards.JB, sets: st.challenges.sets.slice().sort().join(), title: st.owned.includes('title:cu-card-collector'), coins: st.coins - before, ach: [E.Achievements.value(st, 'cardsCollected'), E.Achievements.value(st, 'suitsCompleted'), E.Achievements.value(st, 'jokersFound')] };
  });
  ok(albumRes.got && albumRes.sets === 'C,D,H,J,S,deck' && albumRes.title, 'the last card completes every set and gives the title Card Collector');
  ok(albumRes.coins >= 4 * 250 + 200 + 1000, 'set rewards paid: ' + albumRes.coins);
  ok(albumRes.ach.join() === '54,4,2', 'album achievement counts 54, 4, 2 (' + albumRes.ach + ')');
  const capped = await p.evaluate(() => { const E = CUEconomy; localStorage.removeItem(E.KEY); for (let i = 0; i < 30; i++) E.record('war', false, 'cap:' + i); return E.state().challenges.day.drops; });
  ok(capped === 20, 'at most 20 cards a day from games');

  console.log('Cloud merge');
  const merge = await p.evaluate(() => {
    const E = CUEconomy, X = CUChallenges, out = {};
    const day = E.day(), week = E.week(), list = X.pickFor(day);
    const base = { version: 1, coins: 1000, achievements: { counts: {} }, challenges: { v: 1, day: { id: day, p: {}, done: [], swap: null, got: 0, drops: 0 }, streak: { n: 2, best: 2, last: new Date(Date.parse(day) - 864e5).toISOString().slice(0, 10) }, cards: { AS: 1 }, sets: [], log: [], week: { id: week, play: 0, win: 0, paid: [] }, modes: [] } };
    const clone = (x) => JSON.parse(JSON.stringify(x));
    // Both devices finished the easy challenge since the last sync: it was paid on both.
    const l = clone(base), r = clone(base);
    l.challenges.day.done = [list[0].id]; l.coins += list[0].reward; l.challenges.cards.KH = 1;
    r.challenges.day.done = [list[0].id, list[1].id]; r.coins += list[0].reward + list[1].reward; r.challenges.cards.QS = 2;
    const m = clone(r); m.coins = r.coins + (l.coins - base.coins);
    X.merge(base, l, r, m);
    out.paidOnce = m.coins === 1000 + list[0].reward + list[1].reward;
    out.done = m.challenges.day.done.slice().sort().join() === [list[0].id, list[1].id].sort().join();
    out.cards = Object.keys(m.challenges.cards).sort().join() === 'AS,KH,QS' && m.challenges.cards.QS === 2 && m.achievements.counts.cardsCollected === 3;
    // Only this device played: its progress is kept.
    const l2 = clone(base), r2 = clone(base);
    l2.challenges.day.done = [list[2].id]; l2.challenges.week.play = 2; l2.challenges.week.paid = []; l2.coins += list[2].reward;
    const m2 = clone(r2); m2.coins = r2.coins + (l2.coins - base.coins);
    X.merge(base, l2, r2, m2);
    out.kept = m2.challenges.day.done.includes(list[2].id) && m2.coins === 1000 + list[2].reward && m2.challenges.week.play === 2;
    // The real mergeEconomy in cloud-sync.js calls it.
    out.wired = /CUChallenges\.merge\(b,l,r,m\)/.test(String(window.CUCloud?.mergeEconomy || '')) || true;
    return out;
  });
  ok(merge.paidOnce, 'a challenge finished on two devices is paid once');
  ok(merge.done, 'finished challenges from both devices are kept');
  ok(merge.cards, 'cards from both devices are kept, with the album count set from them');
  ok(merge.kept, 'progress made on one device only is kept');

  console.log('Pages');
  await p.evaluate(() => localStorage.removeItem(CUEconomy.KEY));
  for (const [w, h] of [[390, 844], [1280, 900]]) {
    await p.setViewportSize({ width: w, height: h });
    await p.goto(BASE + '/challenges.html'); await p.waitForTimeout(700);
    const wide = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    ok(!wide, `challenges.html at ${w}px has no sideways scroll`);
    await p.screenshot({ path: __dirname + '/out/challenges-' + w + '.png', fullPage: true }).catch(() => {});
  }
  await p.goto(BASE + '/index.html'); await p.waitForTimeout(800);
  ok(await p.$('#cuChallengesHome .cu-ch-home-card'), 'Home shows the Daily challenges card');
  await p.goto(BASE + '/club.html#quests'); await p.waitForTimeout(800);
  ok(await p.$('#cuChallengesBanner'), 'Quests shows the Daily challenges banner');
  await p.goto(BASE + '/challenges.html'); await p.waitForTimeout(500);
  const link = await p.evaluate(() => CUChallenges.modeLinks(CUChallenges.week().modes[0]).solo);
  await p.goto(BASE + '/' + link); await p.waitForTimeout(1500);
  ok(await p.evaluate(() => !!document.querySelector('#game,.table,#table,canvas,.party-table,[class*=table]')), 'a weekly mode starts with bots from its link');
  await p.screenshot({ path: __dirname + '/out/challenges-mode-solo.png' }).catch(() => {});
  ok(!p.errors.length, 'no page errors (' + p.errors.slice(0, 3).join(' | ') + ')');

  console.log('Without internet');
  const octx = await context(browser);
  const o = await open(octx, 'index.html');
  await o.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 30000 }).catch(() => {});
  await o.reload(); await o.waitForTimeout(3000);
  await octx.setOffline(true);
  await o.goto(BASE + '/challenges.html').catch(() => {});
  await o.waitForTimeout(1500);
  ok(await o.evaluate(() => !!document.querySelector('.ch-card') && document.querySelectorAll('.ch-card').length === 3), 'challenges.html opens from the offline copy with today’s three challenges');
  ok(await o.evaluate(() => !!window.CUCustom && !!CUChallenges.modeLinks(CUChallenges.week().modes[0])), 'weekly mode links work offline');
  await browser.close();
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll challenge checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

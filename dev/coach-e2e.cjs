// Coach Max 2.0 end to end (7.1): match → review → Coach Max dashboard → practice plan → drill, on a phone
// (390x844) and a desktop (1366x900), plus save compatibility and the cloud merge of cu-profile.mastery.
//   BASE=http://127.0.0.1:8094 node dev/coach-e2e.cjs
// Browser part:
//   1. play a full solo match from library.html (Durak on desktop, Go Fish on the phone) and finish it;
//   2. "Review with Coach Max": the review is stored once and CUMastery records it exactly once (also after
//      closing and reopening the review);
//   3. tutorial.html: the dashboard shows the game's mastery level and the recent review, whose link opens that
//      review on review.html?id=…;
//   4. weak spots are the review's mistake tags (CUMastery.weaknesses order), the practice plan offers drills for
//      exactly those skills, and one drill is solved (CUMastery.lessonDone);
//   5. everything is still there after a reload; the review and the drill pay no coins, quests, season XP or
//      achievements; no page errors;
//   6. Solitaire and Poker weak spots get their own drills in the plan; one of each is solved in the page.
//   7. a 6.10 save (written by dev/fixtures/economy-6.10.0.js) opens on Coach Max's page and the library;
//   8. free practice asks CUCoachAnalyzer.rateMove with a copy of the state before the move.
// Node part (sandbox like dev/compat-check.cjs):
//   9. cloud-sync's three-way merge of cu-profile with mastery from two devices keeps both devices' games,
//      reviews and finished drills; a client without CUMastery (older app or a page that does not load it) keeps
//      the mastery intact; the 6.10 economy keeps cu-profile.mastery when it records a match.
'use strict';
const { chromium, newPage, sleep, BASE } = require('./lib');
const fs = require('fs'), vm = require('vm'), path = require('path');
const ROOT = path.join(__dirname, '..');
const SHOTS = process.env.SHOTS || path.join(__dirname, 'out', 'coach-e2e');
fs.mkdirSync(SHOTS, { recursive: true });
const DESKTOP = { viewport: { width: 1366, height: 900 } };
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
let failures = 0;
const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) failures++; return ok; };
const shot = (p, name) => p.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: false });

// Everything a review or a drill must never change in the economy save.
const rewards = () => {
  const s = JSON.parse(localStorage.getItem('cu-economy-v1') || '{}');
  return JSON.stringify({ coins: s.coins, day: s.day, week: s.week, chain: s.chain, ach: s.achievements, pass: s.pass, history: (s.history || []).length, receipts: s.rewardReceipts });
};

async function playLibraryMatch(p, game) {
  await p.goto(BASE + '/library.html');
  await p.click(`.tile[data-game="${game}"]`);
  await p.click('#botOptions [data-bots="1"]');
  await p.click('#start');
  await sleep(500);
  for (let k = 0; k < 900; k++) {
    const state = await p.evaluate(() => {
      document.querySelector('dialog.cu-coach-offer[open] .cu-coach-secondary')?.click();
      if (/Match complete/.test(document.querySelector('#modalTitle')?.textContent || '') && !document.querySelector('#modal')?.hidden) return 'end';
      const vis = (e) => e.offsetParent !== null;
      for (const s of ['#modal:not([hidden]) #modalBody button:not(#again):not(#backMenu):not(.cu-review-btn)', '#hand button', '#actions button']) {
        const c = [...document.querySelectorAll(s)].filter((e) => !e.disabled && vis(e));
        if (c.length) { c[Math.floor(Math.random() * c.length)].click(); return 'move'; }
      }
      return 'wait';
    });
    if (state === 'end') return k;
    await sleep(state === 'move' ? 230 : 330);
  }
  return -1;
}

async function reviewOnce(p, label) {
  await p.waitForSelector('#modal .cu-review-btn', { timeout: 20000 });
  await sleep(600); // let the match's own economy writes settle
  const before = await p.evaluate(() => ({ r: window.CUMastery.read().r.length }));
  const eco0 = await p.evaluate(rewards);
  await p.click('#modal .cu-review-btn');
  await p.waitForSelector('.crv-overlay .crv-ring', { timeout: 120000 });
  await sleep(700);
  await shot(p, label + '-1-review');
  const info = await p.evaluate(() => {
    const id = decodeURIComponent(document.querySelector('.crv-overlay a[href^="review.html?id="]')?.getAttribute('href').split('=')[1] || '');
    const r = window.CUCoachAnalyzer.getReview(id), m = window.CUMastery.read();
    const toast = document.querySelector('.cu-quest-toast'), close = document.querySelector('.crv-overlay .crv-close');
    const overlap = (a, b) => { if (!a || !b) return false; const x = a.getBoundingClientRect(), y = b.getBoundingClientRect(); return !(x.right <= y.left || y.right <= x.left || x.bottom <= y.top || y.bottom <= x.top); };
    return { id, g: r?.g, tags: r?.tags || {}, acc: r?.acc, n: m.r.filter((x) => x.id === id).length, total: m.r.length, game: m.g[r?.g]?.n || 0,
      toastOverClose: overlap(toast, close), toast: !!toast };
  });
  check(!!info.id && !!info.g, `${label}: review stored (${info.g}, accuracy ${info.acc}%, tags ${JSON.stringify(info.tags)})`);
  check(info.n === 1 && info.total === before.r + 1, `${label}: mastery recorded exactly once`);
  check(!info.toastOverClose, `${label}: no toast over the review's close button` + (info.toast ? ' (a toast is shown)' : ''));
  await p.keyboard.press('Escape');
  await sleep(200);
  await p.click('#modal .cu-review-btn');
  await p.waitForSelector('.crv-overlay .crv-ring', { timeout: 20000 });
  const again = await p.evaluate((id) => window.CUMastery.read().r.filter((x) => x.id === id).length, info.id);
  check(again === 1, `${label}: reopening the review does not record it again`);
  await p.keyboard.press('Escape');
  check((await p.evaluate(rewards)) === eco0, `${label}: the review paid no coins, quests, season XP or achievements`);
  return info;
}

async function mainFlow(browser, label, device, game) {
  const p = await newPage(browser, label, device);
  // 1–2: matches until one review has mistake tags (a perfect match has no weak spots to practise).
  let info = null;
  for (let i = 0; i < 3 && !(info && Object.keys(info.tags).length); i++) {
    const t = Date.now(), n = await playLibraryMatch(p, game);
    check(n >= 0, `${label}: ${game} match ${i + 1} finished (${n} moves, ${((Date.now() - t) / 1000).toFixed(0)}s)`);
    if (n < 0) break;
    info = await reviewOnce(p, label + '-m' + (i + 1));
  }
  const ecoAfterMatch = await p.evaluate(rewards);
  const mastery0 = await p.evaluate(() => window.CUMastery.read());
  const masteryKey = info.g;
  check(mastery0.g[masteryKey]?.n === mastery0.r.length, `${label}: one analysed match per review for ${masteryKey}`);

  // 3: Coach Max dashboard
  await p.goto(BASE + '/tutorial.html');
  await p.waitForSelector('#academy .ca-hero', { timeout: 15000 });
  await sleep(500);
  await shot(p, label + '-2-dashboard');
  const dash = await p.evaluate((id) => {
    const M = window.CUMastery, card = [...document.querySelectorAll('.ca-game')][0];
    const links = [...document.querySelectorAll('.ca-review-link')].map((a) => a.getAttribute('href'));
    return {
      gameTitle: card?.querySelector('h4')?.textContent, chip: card?.querySelector('.ca-level-chip')?.textContent,
      level: M.game(Object.keys(M.read().g)[0])?.level.name, link: links.find((h) => h.endsWith('id=' + encodeURIComponent(id))), links: links.length, reviews: document.querySelectorAll('.ca-review').length,
      weakDom: [...document.querySelectorAll('.ca-weak-item h4')].map((e) => e.textContent), weak: M.weaknesses(null, 3).map((w) => [w.tag, w.title]),
    };
  }, info.id);
  check(!!dash.gameTitle && dash.chip === dash.level, `${label}: dashboard shows ${dash.gameTitle} at level ${dash.chip}`);
  check(!!dash.link && dash.links === dash.reviews, `${label}: every recent review has an "Open review" link (${dash.links}/${dash.reviews})`);
  // 4: weak spots come from the reviews' tags
  const reviewTags = await p.evaluate(() => { const t = {}; for (const r of window.CUCoachAnalyzer.loadReviews()) for (const [k, n] of Object.entries(r.tags || {})) t[k] = (t[k] || 0) + n; return t; });
  check(dash.weak.length > 0 && dash.weak.every(([tag]) => reviewTags[tag] > 0), `${label}: weak spots ${JSON.stringify(dash.weak.map((w) => w[0]))} come from the review tags ${JSON.stringify(reviewTags)}`);
  check(JSON.stringify(dash.weakDom) === JSON.stringify(dash.weak.map((w) => w[1])), `${label}: dashboard lists the weak spots in order`);
  // practice plan
  await p.click('#academy .ca-cta button.primary');
  await p.waitForSelector('#planArea:not([hidden]) .ca-plan-card', { timeout: 10000 });
  await sleep(300);
  await shot(p, label + '-3-plan');
  const plan = await p.evaluate(() => {
    const M = window.CUMastery, D = window.CUCoachDrills, m = M.read();
    const weak = M.weaknesses(null, 3).filter((w) => D.forTag(w.tag).length);
    const want = D.plan(weak, { done: m.l.done, games: Object.keys(m.g) });
    return { cards: [...document.querySelectorAll('.ca-plan-card h3')].map((e) => e.textContent), want: want.map((x) => ({ tag: x.tag, title: M.TAGS[x.tag].title, drills: x.drills })),
      tagsOk: want.every((x) => x.drills.length >= 2 && x.drills.every((id) => D.byId[id].tag === x.tag)) };
  });
  check(JSON.stringify(plan.cards) === JSON.stringify(plan.want.map((x) => x.title)) && plan.tagsOk, `${label}: practice plan offers drills for each weak spot: ${plan.cards.join(', ')}`);
  // solve the first drill of the first weak spot
  await p.click('.ca-plan-card .ca-small');
  await p.waitForSelector('#drillArea:not([hidden]) #drillBody .coach-options button', { timeout: 10000 });
  const drillId = plan.want[0].drills[0];
  const good = await p.evaluate((id) => { const d = window.CUCoachDrills.byId[id]; return d.good < 0 ? 0 : d.good; }, drillId);
  await shot(p, label + '-4-drill');
  await p.locator('#drillBody .coach-options button').nth(good).click();
  await sleep(300);
  const solved = await p.evaluate((id) => ({ speech: document.querySelector('#drillSpeech').textContent, done: window.CUMastery.read().l.done.includes(id), next: !document.querySelector('#drillNext').disabled }), drillId);
  check(solved.speech.startsWith('Exactly!') && solved.done && solved.next, `${label}: drill ${drillId} solved and saved`);
  await shot(p, label + '-5-solved');
  check((await p.evaluate(rewards)) === ecoAfterMatch, `${label}: practice paid no coins, quests, season XP or achievements`);

  // 5: reload, everything persists; the link opens the right review
  await p.reload();
  await p.waitForSelector('#academy .ca-hero', { timeout: 15000 });
  const after = await p.evaluate((id) => ({
    drills: [...document.querySelectorAll('.ca-stat')].find((s) => /Drills done/.test(s.textContent))?.querySelector('strong')?.textContent,
    games: document.querySelectorAll('.ca-game').length, link: !!document.querySelector(`.ca-review-link[href$="id=${encodeURIComponent(id)}"]`),
    mastery: JSON.stringify(window.CUMastery.read().g), recorded: window.CUMastery.read().r.filter((x) => x.id === id).length,
  }), info.id);
  check(after.drills === '1' && after.games >= 1 && after.link && after.recorded === 1, `${label}: after a reload: ${after.games} game(s), drills done ${after.drills}, review link kept`);
  check(after.mastery === JSON.stringify((await p.evaluate(() => window.CUMastery.read())).g) && JSON.stringify(mastery0.g) === after.mastery, `${label}: mastery unchanged by practice and reload`);
  await p.click(`.ca-review-link[href$="id=${encodeURIComponent(info.id)}"]`);
  await p.waitForURL(/review\.html\?id=/, { timeout: 10000 });
  await p.waitForSelector('.crv-ring', { timeout: 15000 });
  await sleep(500);
  await shot(p, label + '-6-review-page');
  const page = await p.evaluate(() => ({ id: new URLSearchParams(location.search).get('id'), text: document.body.textContent, n: window.CUMastery.read().r.length }));
  const name = await p.evaluate((g) => window.CUCoachAnalyzer.NAMES[g], info.g);
  check(page.id === info.id && page.text.includes(name) && page.n === mastery0.r.length, `${label}: the dashboard link opens the review of ${name} (not recorded again)`);
  check(p.errors.length === 0, `${label}: no page errors` + (p.errors.length ? ': ' + p.errors.slice(0, 4).join(' | ') : ''));
  await p.context().close();
}

// 6: Solitaire and Poker weak spots get their own drills; solve one of each in the page.
async function ownDrills(browser, label, device) {
  const p = await newPage(browser, label, device);
  await p.goto(BASE + '/tutorial.html');
  await p.evaluate(() => {
    const M = window.CUMastery;
    M.record('solitaire', { id: 'sol-e2e', acc: 61, mv: 40, best: 28, good: 4, inacc: 4, mist: 4, blun: 0, tags: { 'reveal-cards': 5, 'foundation-timing': 3 }, won: false });
    M.record('poker-draw', { id: 'pk-e2e', acc: 70, mv: 9, best: 5, good: 1, inacc: 2, mist: 1, blun: 0, tags: { 'draw-choice': 4, 'pot-odds': 1 }, won: true });
  });
  await p.reload();
  await p.waitForSelector('#academy .ca-hero', { timeout: 15000 });
  const games = await p.evaluate(() => [...document.querySelectorAll('.ca-game h4')].map((e) => e.textContent));
  check(games.includes('Klondike Solitaire') && games.includes('Five-Card Draw'), `${label}: mastery cards for ${games.join(', ')}`);
  await p.click('#academy .ca-cta button.primary');
  await p.waitForSelector('#planArea:not([hidden]) .ca-plan-card');
  const cards = await p.evaluate(() => [...document.querySelectorAll('.ca-plan-card h3')].map((e) => e.textContent));
  check(JSON.stringify(cards) === JSON.stringify(['Uncovering hidden cards', 'Choosing cards to exchange', 'Building the home piles']), `${label}: plan for Solitaire/Poker weak spots: ${cards.join(', ')}`);
  await shot(p, label + '-1-plan');
  for (const [i, kind] of [[0, 'solitaire'], [1, 'poker']]) {
    await p.locator('.ca-plan-card .ca-small').nth(i).click();
    await p.waitForSelector('#drillArea:not([hidden]) #drillBody .coach-options button');
    const d = await p.evaluate(() => {
      const D = window.CUCoachDrills, ask = document.querySelector('#drillSpeech').textContent;
      const d = D.drills.find((x) => x.ask === ask);
      return d && { id: d.id, kind: d.kind, good: d.good, n: d.options.length, cols: document.querySelectorAll('.ca-sol-col').length, hand: document.querySelectorAll('#drillBody .coach-table-group .coach-card').length };
    });
    check(d && d.kind === kind && (kind === 'solitaire' ? d.cols === 7 : d.hand >= 5), `${label}: ${kind} drill ${d?.id} shows its cards`);
    await shot(p, label + '-2-' + kind);
    // a wrong answer first: Max re-explains, nothing is saved
    await p.locator('#drillBody .coach-options button').nth(d.good === 0 ? 1 : 0).click();
    const wrong = await p.evaluate((id) => ({ speech: document.querySelector('#drillSpeech').textContent, done: window.CUMastery.read().l.done.includes(id) }), d.id);
    check(/not the best choice/.test(wrong.speech) && !wrong.done, `${label}: a wrong ${kind} answer gets a simpler explanation`);
    await p.locator('#drillBody .coach-options button').nth(d.good).click();
    const ok = await p.evaluate((id) => ({ speech: document.querySelector('#drillSpeech').textContent, done: window.CUMastery.read().l.done.includes(id) }), d.id);
    check(ok.speech.startsWith('Exactly!') && ok.done, `${label}: ${kind} drill solved and saved`);
    await shot(p, label + '-3-' + kind + '-solved');
    await p.click('#drillActions button:last-child'); // End practice
    await p.click('#drillActions button.primary'); // ← My progress
    await p.waitForSelector('#academy .ca-hero');
    await p.click('#academy .ca-cta button.primary');
    await p.waitForSelector('#planArea:not([hidden]) .ca-plan-card');
  }
  check(p.errors.length === 0, `${label}: no page errors` + (p.errors.length ? ': ' + p.errors.slice(0, 4).join(' | ') : ''));
  await p.context().close();
}

// Practice "Undo and explain": tutorial.js asks the post-match analyser with a copy of the real state before the
// move (CUCoachAnalyzer.rateMove(gameId, view, legal, action, {state, seat, seen, samples}) → {grade, best, tag, why}).
async function practiceRating(browser, label, device) {
  const p = await newPage(browser, label, device);
  await p.goto(BASE + '/tutorial.html?game=durak-throw');
  await p.evaluate(() => {
    const A = window.CUCoachAnalyzer, real = A.rateMove;
    window.__rated = [];
    A.rateMove = function (id, v, legal, a, opts) {
      const before = JSON.stringify(window.CUTutorial.practice);
      const r = real.apply(this, arguments);
      window.__rated.push({ id, a, hasState: !!opts?.state, copy: opts?.state !== window.CUTutorial.practice, viewMatches: JSON.stringify(window.PartyEngine.view(opts.state, 0)) === JSON.stringify(v),
        statePre: JSON.stringify(opts.state) !== before, seat: opts.seat, seen: Array.isArray(opts.seen), r });
      return r;
    };
    window.CUTutorial.open('durak-throw', 'free');
  });
  // Until at least two moves are rated and one of them had a real choice (a forced move is not rolled out).
  for (let k = 0; k < 40 && !(await p.evaluate(() => window.__rated.length >= 2 && window.__rated.some((x) => x.r.method !== 'forced'))); k++) {
    await p.waitForFunction(() => { const s = CUTutorial.practice; return !s || s.phase === 'end' || (s.actor === 0 && document.getElementById('undoBox').hidden); }, null, { timeout: 20000 });
    const moved = await p.evaluate(() => {
      const T = window.CUTutorial, s = T.practice;
      if (!s || s.phase === 'end') { document.getElementById('restartPractice').click(); return false; }
      const v = PartyEngine.view(s, 0), a = CUCoachHints.recommend(T.game, v);
      const i = a.id === undefined ? -1 : v.hand.findIndex((c) => c.id === a.id);
      if (i >= 0) document.querySelectorAll('#practiceHand .coach-card')[i].click();
      const opts = [...document.querySelectorAll('#practiceOptions button')].filter((b) => b.textContent === T.labelAction(a, v));
      if (opts.length && (i < 0 || v.legal.filter((x) => x.id === a.id).length > 1)) opts[0].click();
      return true;
    });
    await sleep(moved ? 400 : 600);
    if (await p.evaluate(() => !document.getElementById('undoBox').hidden)) await p.click('#keepBtn');
  }
  const rated = await p.evaluate(() => window.__rated);
  const real = rated.filter((x) => x.r.method !== 'forced');
  check(rated.length >= 1 && rated.every((x) => x.hasState && x.copy && x.viewMatches && x.statePre && x.seat === 0 && x.seen), `${label}: practice rates the player's moves with a copy of the state before the move (${rated.length} moves)`);
  check(real.length >= 1 && real.every((x) => x.r.method === 'rollout' && ['best', 'good', 'inacc', 'mist', 'blun'].includes(x.r.grade) && 'best' in x.r && 'tag' in x.r && typeof x.r.why === 'string'),
    `${label}: rateMove answers synchronously with {grade, best, tag, why} from re-dealt rollouts (${real.map((x) => x.r.grade).join(', ')})`);
  check(p.errors.length === 0, `${label}: no page errors` + (p.errors.length ? ': ' + p.errors.slice(0, 4).join(' | ') : ''));
  await p.context().close();
}

/* ---------------- Node sandboxes (as dev/compat-check.cjs) ---------------- */
function sandbox({ store = new Map(), files = ['economy.js', 'puzzle-core.js', 'pass-core.js', 'club-core.js', 'coach-mastery.js', 'cloud-sync.js'] } = {}) {
  const ctx = {
    console, Math, JSON, Intl, Promise, Map, Set, URL, Date, encodeURIComponent, decodeURIComponent, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, queueMicrotask,
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } },
    sessionStorage: { getItem: () => null, setItem() {} },
    CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o && o.detail; } }, Event: class { constructor(type) { this.type = type; } },
    document: { readyState: 'complete', visibilityState: 'visible', addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ style: {}, setAttribute() {}, append() {} }), documentElement: { lang: 'en', dataset: {}, style: { setProperty() {} } }, head: { append() {} }, body: null },
    navigator: {}, location: { href: 'http://x/', hostname: 'x', pathname: '/', search: '', hash: '' }, matchMedia: () => ({ matches: false }),
    fetch: () => Promise.reject(new Error('offline')), dispatchEvent: () => true, addEventListener() {}, removeEventListener() {},
  };
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  for (const f of files) vm.runInContext(fs.readFileSync(path.isAbsolute(f) ? f : path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  ctx.store = store;
  return ctx;
}
const OLD = path.join(__dirname, 'fixtures', 'economy-6.10.0.js');
const summary = (id, tags, acc = 70) => ({ id, acc, mv: 12, best: 8, good: 2, inacc: 1, mist: 1, blun: 0, tags, won: true });

function nodeChecks() {
  // 9a. Two devices with CUMastery: both sides' games, reviews and drills survive the merge, in either order.
  const base = sandbox(), M = base.CUMastery;
  base.localStorage.setItem('cu-profile', JSON.stringify({ games: 3, wins: 1, coach: { seen: ['classic'] } }));
  M.record('eights', summary('rev-base', { 'hand-size': 1 }));
  const B = base.store.get('cu-profile');
  const a = sandbox({ store: new Map(base.store) }), b = sandbox({ store: new Map(base.store) });
  a.CUMastery.record('eights', summary('rev-a', { 'suit-switch': 2 }, 80));
  a.CUMastery.lessonDone('dr-ss-eights1');
  b.CUMastery.record('solitaire', summary('rev-b', { 'reveal-cards': 3 }, 55));
  b.CUMastery.lessonDone('dr-rc-sol1');
  { const p = JSON.parse(b.store.get('cu-profile')); p.games = 5; b.store.set('cu-profile', JSON.stringify(p)); }
  const items = (w) => [{ k: 'cu-profile', v: w.store.get('cu-profile') }];
  const merged = (w, local, remote) => JSON.parse(w.CUCloud._merge3(JSON.stringify([{ k: 'cu-profile', v: B }]), items(local), items(remote)).find((x) => x.k === 'cu-profile').v);
  const ab = merged(a, a, b), ba = merged(b, b, a);
  const ids = (m) => m.mastery.r.map((r) => r.id).sort().join();
  check(ids(ab) === 'rev-a,rev-b,rev-base' && ids(ba) === ids(ab), 'merge: reviews of both devices kept (' + ids(ab) + ')');
  check(ab.mastery.g.eights.n === 2 && ab.mastery.g.solitaire.n === 1 && JSON.stringify(ab.mastery.g) === JSON.stringify(ba.mastery.g), 'merge: per-game records from both devices (eights 2, solitaire 1), same in both directions');
  check(['dr-ss-eights1', 'dr-rc-sol1'].every((id) => ab.mastery.l.done.includes(id) && ba.mastery.l.done.includes(id)), 'merge: finished drills from both devices');
  check(ab.games === 5 && ab.coach.seen.includes('classic'), 'merge: the rest of cu-profile merges as before');
  // A device that applies the merged save sees both weak spots.
  const c = sandbox();
  c.store.set('cu-profile', JSON.stringify(ab));
  check(c.CUMastery.weaknesses(null, 3).map((w) => w.tag).join() === 'reveal-cards,suit-switch,hand-size', 'merge: weak spots from both devices');
  // 9b. A client without CUMastery keeps mastery intact (local unchanged → remote's mastery; never dropped).
  const old = sandbox({ store: new Map(base.store), files: ['economy.js', 'puzzle-core.js', 'pass-core.js', 'club-core.js', 'cloud-sync.js'] });
  check(!old.CUMastery, 'older client: CUMastery not loaded');
  { const p = JSON.parse(old.store.get('cu-profile')); p.games = 4; p.name = 'x'; old.store.set('cu-profile', JSON.stringify(p)); }
  const om = merged(old, old, a);
  check(JSON.stringify(om.mastery) === JSON.stringify(JSON.parse(a.store.get('cu-profile')).mastery), 'older client: remote mastery kept whole when it merges its own profile change');
  const om2 = merged(old, a, old);
  check(JSON.stringify(om2.mastery) === JSON.stringify(JSON.parse(a.store.get('cu-profile')).mastery), 'older client: a newer local mastery is not lost either');
  // 9c. The 6.10 economy writes cu-profile games/wins and leaves mastery alone.
  const o610 = sandbox({ store: new Map(a.store), files: [OLD] });
  const m0 = JSON.parse(o610.store.get('cu-profile')).mastery;
  o610.CUEconomy.record('durak', true, 'solo:610');
  const p610 = JSON.parse(o610.store.get('cu-profile'));
  check(JSON.stringify(p610.mastery) === JSON.stringify(m0) && p610.games === 4, '6.10 economy: records a match and keeps cu-profile.mastery');
  // 6.10 save for the browser check: a 6.10 device that played a few matches (no mastery yet).
  const s610 = sandbox({ files: [OLD] });
  s610.CUEconomy.record('durak', true, 'solo:a'); s610.CUEconomy.record('eights', false, 'solo:b');
  return Object.fromEntries(s610.store);
}

async function oldSave(browser, label, device, store) {
  const p = await newPage(browser, label, device);
  await p.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); sessionStorage.setItem('seeded', '1'); } }, store);
  const coins = JSON.parse(store['cu-economy-v1']).coins;
  await p.goto(BASE + '/tutorial.html');
  await p.waitForSelector('#academy .ca-hero-empty', { timeout: 15000 });
  const t = await p.evaluate(() => ({ coins: JSON.parse(localStorage.getItem('cu-economy-v1') || '{}').coins, mastery: JSON.stringify(window.CUMastery.read()), profile: JSON.parse(localStorage.getItem('cu-profile') || '{}') }));
  check(t.coins === coins && t.mastery === JSON.stringify({ v: 1, g: {}, r: [], l: { done: [], at: {} } }) && t.profile.games === 2, `${label}: a 6.10 save opens on Coach Max (coins ${t.coins}, empty mastery, profile kept)`);
  await shot(p, label + '-tutorial');
  await p.goto(BASE + '/library.html');
  await sleep(600);
  check((await p.evaluate(() => window.CUEconomy?.state().coins)) === coins, `${label}: the library opens the same 6.10 save`);
  check(p.errors.length === 0, `${label}: no page errors` + (p.errors.length ? ': ' + p.errors.slice(0, 4).join(' | ') : ''));
  await p.context().close();
}

(async () => {
  const only = process.env.ONLY || ''; // e.g. ONLY=practice to run one part while working on it
  const store610 = nodeChecks();
  const browser = await chromium.launch();
  if (!only || only === 'flow') await mainFlow(browser, 'desktop', DESKTOP, 'durak');
  if (!only || only === 'flow') await mainFlow(browser, 'phone', PHONE, 'fish');
  if (!only || only === 'own') await ownDrills(browser, 'phone-own', PHONE);
  if (!only || only === 'own') await ownDrills(browser, 'desktop-own', DESKTOP);
  if (!only || only === 'save') await oldSave(browser, 'phone-610', PHONE, store610);
  if (!only || only === 'practice') await practiceRating(browser, 'desktop-practice', DESKTOP);
  await browser.close();
  console.log(failures ? failures + ' check(s) failed' : 'all checks passed');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

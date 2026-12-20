// Node unit tests for Coach Max post-match analysis (coach-analyzer.js).
// Run: node dev/coach-analyzer-test.js
"use strict";
const assert = require("assert");
const W = __dirname + "/../";
const store = new Map();
global.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
global.CustomEvent = class { constructor(t) { this.type = t; } };
global.dispatchEvent = () => true;
global.CUPokerEngine = require(W + "poker-engine.js");
global.PartyEngine = require(W + "party-engine.js");
require(W + "coach-mastery.js");
const A = require(W + "coach-analyzer.js");
const E = global.PartyEngine;
const clone = (x) => JSON.parse(JSON.stringify(x));
let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log("ok   " + name);
  } catch (e) {
    console.log("FAIL " + name + "\n     " + (e.stack || e).toString().split("\n").slice(0, 4).join("\n     "));
    process.exitCode = 1;
  }
}
const isCard = (o) => o && typeof o === "object" && !Array.isArray(o) && typeof o.id === "number" && ((typeof o.r === "string" && typeof o.s === "string") || (typeof o.c === "string" && typeof o.t === "string"));
function cardRefs(s, skipTop) {
  const out = [];
  (function walk(x, top) {
    const keys = Array.isArray(x) ? [...x.keys()] : Object.keys(x);
    for (const k of keys) {
      const t = top === null ? k : top;
      const o = x[k];
      if (isCard(o)) {
        if (!skipTop.has(t)) out.push([x, k, o]);
      } else if (o && typeof o === "object") walk(o, t);
    }
  })(s, null);
  return out;
}
// A different hidden reality that the player cannot tell apart from the real one:
// permute every card the player cannot see among the hidden places.
function permuteHidden(state, seat, seed) {
  const s = clone(state);
  const fixed = A.visibleIds(E.view(state, seat));
  const pub = new Set(A.plugins[state.id]?.public || ["discard"]);
  const refs = cardRefs(s, pub).filter(([, , o]) => !fixed.has(o.id));
  const ids = [...new Set(refs.map(([, , o]) => o.id))];
  const objs = Object.fromEntries(refs.map(([, , o]) => [o.id, clone(o)]));
  const rand = A.rng(seed),
    perm = ids.slice();
  for (let i = perm.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  const map = Object.fromEntries(ids.map((id, i) => [id, perm[i]]));
  for (const [x, k, o] of refs) x[k] = clone(objs[map[o.id]]);
  // Poker keeps the ids of exchanged cards per player; remap them the same way.
  if (Array.isArray(s.drawn)) s.drawn = s.drawn.map((a, i) => (i === seat ? a : a.map((id) => map[id] ?? id)));
  return { s, hidden: ids.length };
}
function positions(id, n, seeds = 6) {
  const out = [];
  for (let k = 0; k < seeds; k++) {
    const s = E.trainingCreate(id, n, 1000 + k * 77);
    let steps = 0;
    while (s.phase !== "end" && steps < 600) {
      if (s.actor === 0 && E.legal(s, 0).length > 1 && (steps % 3 === k % 3 || out.length < k)) out.push(clone(s));
      const p = s.actor,
        a = E.trainingBot(s, p);
      if (!a) break;
      E.trainingApply(s, p, a);
      steps++;
    }
  }
  return out.slice(0, 14);
}
const seatCount = (id) => (["hearts", "spades"].includes(id) ? 4 : id === "teams" ? 4 : [3, 2, 4].find((n) => E.compatible(id, n)));

test("determinisation never leaks hidden cards (all engine games incl. poker)", () => {
  let checked = 0;
  for (const [id] of E.catalog) {
    for (const st of positions(id, seatCount(id))) {
      const fixed = A.visibleIds(E.view(st, 0));
      const m1 = A.mask(st, 0, { fixed });
      const alt = permuteHidden(st, 0, 99);
      const m2 = A.mask(alt.s, 0, { fixed: A.visibleIds(E.view(alt.s, 0)) });
      assert.strictEqual(JSON.stringify(m1), JSON.stringify(m2), id + ": masked data depends on where hidden cards are");
      // No hidden card is left in place inside the stored state; the pool is sorted by id.
      const hiddenLeft = cardRefs(m1.s, new Set(A.plugins[id]?.public || ["discard"])).filter(([, , o]) => !fixed.has(o.id));
      assert.strictEqual(hiddenLeft.length, 0, id + ": hidden card left in place");
      assert.deepStrictEqual(m1.pool.map((c) => c.id), m1.pool.map((c) => c.id).slice().sort((a, b) => a - b));
      assert.ok(!("trainingRng" in m1.s), id + ": future randomness stored");
      // A re-deal keeps the shape: same legal options for the player.
      const f = A.fill(m1, A.rng(5));
      assert.strictEqual(JSON.stringify(E.legal(f, 0)), JSON.stringify(E.legal(st, 0)), id + ": legal options changed");
      assert.deepStrictEqual(f.h.map((h) => h.length), st.h.map((h) => h.length));
      checked++;
    }
  }
  assert.ok(checked > 150, "too few positions: " + checked);
});

test("re-deals do not favour the true hidden cards", () => {
  const st = positions("durak-throw", 3)[0];
  const m = A.mask(st, 0, { fixed: A.visibleIds(E.view(st, 0)) });
  const trueFirst = st.h[1][0].id;
  let hits = 0;
  const rand = A.rng(42);
  for (let i = 0; i < 2000; i++) if (A.fill(m, rand).h[1][0].id === trueFirst) hits++;
  const expect = 2000 / m.pool.length;
  assert.ok(hits < expect * 2 + 20, "true card dealt " + hits + " times, expected about " + expect);
});

function playLog(id, n, seed, policy) {
  const s = E.trainingCreate(id, n, seed);
  A.begin(id, { id: "t-" + id + "-" + seed, names: ["You", "Ann", "Bob", "Cid"] });
  let k = 0;
  while (s.phase !== "end" && k < 3000) {
    const p = s.actor,
      a = p === 0 && policy ? policy(s) : E.trainingBot(s, p);
    if (p === 0) A.note(s, 0, a);
    E.trainingApply(s, p, a);
    k++;
  }
  return A.end({ won: s.winners.includes(0) });
}

test("ratings are deterministic for a seed (same match -> same review)", () => {
  for (const [id, n] of [["durak-transfer", 3], ["classic", 3], ["hearts", 4], ["fish", 3]]) {
    const log = playLog(id, n, 777);
    const a = A.analyzeSync(clone(log), { budget: 200000 }),
      b = A.analyzeSync(clone(log), { budget: 200000 });
    assert.strictEqual(JSON.stringify(a), JSON.stringify(b), id);
    assert.ok(a.moves.length > 0, id + " has moves");
  }
});

test("the stored log holds only the player's view and masked states", () => {
  const log = playLog("durak-throw", 3, 31);
  for (const d of log.decisions) {
    const vis = new Set(d.view.hand.map((c) => c.id));
    for (const c of d.view.hand) assert.ok(vis.has(c.id));
    const left = cardRefs(d.m.s, new Set(["discard"])).map(([, , o]) => o.id);
    // Every card left in place was visible to the player at some point (memory) or is public.
    const seen = new Set();
    for (const x of log.decisions.slice(0, log.decisions.indexOf(d) + 1)) A.visibleIds(x.view, seen);
    for (const id of left) assert.ok(seen.has(id), "card " + id + " kept in place but never seen");
  }
});

// Hand-made positions: helper that moves named cards into hands.
function rigged(id, n, hands, extra = {}) {
  const s = E.create(id, n, 4242);
  const all = [...s.deck, ...s.h.flat(), ...s.discard];
  const pick = (r, su) => {
    const i = all.findIndex((c) => c.r === r && c.s === su);
    assert.ok(i >= 0, "card " + r + su);
    return all.splice(i, 1)[0];
  };
  s.h = hands.map((h) => h.map(([r, su]) => pick(r, su)));
  s.deck = all;
  s.discard = [];
  Object.assign(s, extra(s, pick, all) || {});
  return s;
}
function rateIn(state, action) {
  const v = E.view(state, 0);
  return A.rateMove(state.id, v, v.legal, action, { state, samples: 40, seed: 9 });
}

test("blunder: Blackjack, taking a card on 20", () => {
  const s = rigged("blackjack", 3, [[["K", "♠"], ["Q", "♥"]], [["9", "♣"], ["7", "♦"]], [["10", "♣"], ["6", "♦"]]], () => ({ stood: [false, false, false], actor: 0 }));
  const hit = rateIn(s, { type: "hit" }),
    stand = rateIn(s, { type: "stand" });
  assert.strictEqual(hit.grade, "blun", JSON.stringify(hit));
  assert.strictEqual(hit.best.type, "stand");
  assert.strictEqual(hit.tag, "risky-draw");
  assert.strictEqual(stand.grade, "best");
  assert.ok(/20 points/.test(hit.why), hit.why);
});

test("blunder: Russian Twenty-One, taking a card on 20", () => {
  const s = rigged("ochko", 2, [[["10", "♠"], ["10", "♥"]], [["9", "♣"], ["8", "♦"]]], () => ({ stood: [false, false], actor: 0 }));
  const r = rateIn(s, { type: "hit" });
  assert.strictEqual(r.grade, "blun", JSON.stringify(r));
  assert.strictEqual(rateIn(s, { type: "stand" }).grade, "best");
});

test("blunder: Durak, taking the cards when covering wins the game", () => {
  // Stock empty, you defend with your last card which beats the attack; Max still holds three cards.
  const s = rigged("durak-throw", 2, [[["Q", "♥"]], [["8", "♣"], ["9", "♣"], ["J", "♦"]]], (s, pick, all) => {
    const atk = pick("10", "♥");
    const trumpCard = all.find((c) => c.s === "♠");
    return { deck: [], discard: all.splice(0), trump: "♠", trumpCard, pairs: [{ a: atk, b: null }], defender: 0, lead: 1, cap: 1, phase: "defend", actor: 0 };
  });
  const v = E.view(s, 0);
  const beat = v.legal.find((a) => a.type === "beat");
  assert.ok(beat, "beat is legal");
  const take = rateIn(s, { type: "take" });
  assert.strictEqual(take.grade, "blun", JSON.stringify(take));
  assert.strictEqual(take.best.type, "beat");
  assert.strictEqual(take.tag, "take-or-defend");
  assert.strictEqual(rateIn(s, beat).grade, "best");
});

test("blunder: UNO, drawing instead of playing your last card when Max has one card left", () => {
  const s = E.create("classic", 2, 5);
  const red3 = s.deck.findIndex((c) => c.c === "red" && c.t === "3");
  const red5 = s.deck.findIndex((c) => c.c === "red" && c.t === "5" && s.deck.indexOf(c) !== red3);
  const top = s.deck[red3],
    mine = s.deck[red5];
  s.deck = s.deck.filter((c) => c !== top && c !== mine);
  s.deck.push(...s.h[0], ...s.discard, ...s.h[1].slice(1));
  // Max is down to one card too: if you do not go out now, Max often does.
  s.h[1] = s.h[1].slice(0, 1);
  s.h[0] = [mine];
  s.discard = [top];
  s.active = "red";
  s.actor = 0;
  const draw = rateIn(s, { type: "draw" });
  assert.strictEqual(draw.grade, "blun", JSON.stringify(draw));
  assert.strictEqual(draw.best.type, "play");
  assert.strictEqual(draw.tag, "hand-size");
  assert.strictEqual(rateIn(s, { type: "play", id: mine.id, color: null, target: null }).grade, "best");
});

test("blunder: Spades, promising 13 with a weak hand", () => {
  const weak = [["2", "♥"], ["3", "♥"], ["4", "♥"], ["5", "♥"], ["2", "♦"], ["3", "♦"], ["4", "♦"], ["5", "♦"], ["2", "♣"], ["3", "♣"], ["4", "♣"], ["5", "♣"], ["6", "♣"]];
  const s = rigged("spades", 4, [weak, [], [], []], (s, pick, all) => {
    const h = [[], [], []];
    all.forEach((c, i) => h[i % 3].push(c));
    return { h: [s.h[0], ...h], deck: [], phase: "bid", actor: 0, bids: [null, null, null, null] };
  });
  const r = rateIn(s, { type: "bid", bid: 13 });
  assert.strictEqual(r.grade, "blun", JSON.stringify(r));
  assert.strictEqual(r.tag, "bid-accuracy");
});

test("analysis summary feeds CUMastery correctly (once per review)", () => {
  store.clear();
  const log = playLog("durak-throw", 3, 99);
  const review = A.analyzeSync(log, { budget: 150000 });
  const sum = A.masterySummary(review);
  const c = review.counts;
  assert.strictEqual(sum.mv, c.best + c.good + c.inacc + c.mist + c.blun);
  assert.strictEqual(sum.mv, review.moves.filter((m) => m.g !== "forced").length);
  for (const t of Object.keys(sum.tags)) assert.ok(CUMastery.TAGS[t], "unknown tag " + t);
  assert.ok(sum.acc >= 0 && sum.acc <= 100);
  const rec = CUMastery.record("durak-throw", sum);
  assert.ok(rec, "recorded");
  assert.strictEqual(rec.n, 1);
  assert.strictEqual(rec.mv, sum.mv);
  assert.strictEqual(rec.blun, sum.blun);
  assert.deepStrictEqual(rec.acc, [sum.acc]);
  assert.ok(rec.xp > 0 && rec.level && rec.level.name);
  assert.strictEqual(CUMastery.record("durak-throw", sum), null, "duplicate refused");
  const m = CUMastery.read();
  assert.strictEqual(m.r[0].id, review.id);
  assert.strictEqual(m.g["durak-throw"].n, 1);
});

test("reviews are stored locally, newest first, at most 10", () => {
  store.clear();
  for (let i = 0; i < 12; i++) A.saveReview({ id: "r" + i, g: "fish", at: 1000 + i, moves: [], counts: {} });
  const list = A.loadReviews();
  assert.strictEqual(list.length, 10);
  assert.strictEqual(list[0].id, "r11");
  assert.ok(A.getReview("r5"));
  assert.strictEqual(A.getReview("r0"), null);
});

test("library (games.js) and UNO page adapters record legal engine decisions", () => {
  const card = (r, s) => ({ r, s, v: ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"].indexOf(r), id: s + r });
  A.begin("durak-throw", { id: "lib-test" });
  const H = [[card("6", "♥"), card("A", "♠")], [card("7", "♣"), card("8", "♣")], [card("9", "♦")]];
  const g = { mode: "durak", variant: "throw", N: 3, H, D: [card("K", "♠"), card("Q", "♦")], discard: [], phase: "attack", pickup: false,
    pairs: [], trump: "♠", firstTrump: card("K", "♠"), lead: 0, def: 1, cap: 2, attacker: 0, passed: 0 };
  assert.ok(A.fromGames(g, { type: "attack", id: "♥6" }), "durak attack recorded");
  const log = A.end({ won: true });
  assert.strictEqual(log.decisions.length, 1);
  assert.strictEqual(log.decisions[0].a.type, "attack");
  A.begin("blackjack", { id: "lib-bj" });
  const g2 = { mode: "blackjack", N: 2, H: [[card("10", "♠"), card("9", "♥")], [card("5", "♣"), card("K", "♦")]], D: [card("2", "♠")], discard: [] };
  assert.ok(A.fromGames(g2, { type: "stand" }));
  const l2 = A.end({ won: false });
  assert.ok(l2.decisions[0].b.h.length === 2);
  // Bot's first card is face up in the library version, so it stays in place.
  assert.ok(JSON.stringify(l2.decisions[0].m.s.h[1][0]).includes('"r":"5"'));
  const u = PartyEngine.create("classic", 2, 3);
  A.begin("classic", { id: "uno-test" });
  const uv = E.view(u, 0);
  const play = uv.legal.find((a) => a.type === "play") || uv.legal[0];
  assert.ok(A.fromUno({ mode: "classic", N: 2, H: u.h, D: u.deck, P: u.discard, turn: 0, dir: 1, active: u.active, side: 0, pen: 0, min: 0, forced: null, power: [true, true], alive: [true, true], linked: [], pileStart: -1 }, play));
  assert.strictEqual(A.end({}).decisions.length, 1);
});

test("Solitaire uses honest game-specific checks", () => {
  A.begin("solitaire", { id: "sol-test" });
  const up = (s, v) => ({ s, v, up: true }),
    dn = (s, v) => ({ s, v, up: false });
  const pos = { cols: [[dn("♠", 9), up("♥", 7)], [up("♣", 8)], [], [], [], [], []], waste: [up("♦", 12)], stock: [dn("♣", 2)], found: [[], [], [], []] };
  A.noteSolitaire(pos, { type: "draw" });
  A.noteSolitaire(pos, { type: "col", from: { type: "col", i: 0, j: 1 }, to: 1 });
  const r = A.analyzeSync(A.end({ won: false }));
  assert.strictEqual(r.method, "checks");
  assert.strictEqual(r.moves[0].g, "mist");
  assert.strictEqual(r.moves[0].t, "reveal-cards");
  assert.strictEqual(r.moves[1].g, "best");
  assert.ok(/7 of hearts/.test(A.explain(r.moves[0]).join(" ")), A.explain(r.moves[0]).join(" "));
});

test("War and Akulina are skipped (no real choices)", () => {
  for (const id of ["war", "akulina"]) {
    const log = playLog(id, 3, 5);
    assert.strictEqual(A.reviewable(log), false, id);
  }
});

test("a new PartyEngine-style game gets a review automatically", () => {
  // Toy engine: take 1 or 2 counters; whoever takes the last counter wins.
  const toy = {
    legal: (s, p) => (s.phase === "end" || s.actor !== p ? [] : [1, 2].filter((k) => k <= s.left).map((k) => ({ type: "take", n: k }))),
    apply(s, p, a) {
      if (!toy.legal(s, p).some((x) => x.n === a.n)) return false;
      s.left -= a.n;
      s.rev++;
      if (!s.left) Object.assign(s, { phase: "end", winners: [p], actor: -1 });
      else s.actor = 1 - p;
      return true;
    },
    botAction: (s, p) => toy.legal(s, p)[0],
    view: (s, p) => ({ id: s.id, kind: "toy", n: 2, seat: p, actor: s.actor, phase: s.phase, rev: s.rev, counts: [0, 0], legal: toy.legal(s, p), left: s.left }),
  };
  A.register("toy-nim", { engine: toy });
  const s = { id: "toy-nim", n: 2, h: [[], []], left: 2, actor: 0, phase: "play", rev: 0, winners: [] };
  const r = A.rateMove("toy-nim", toy.view(s, 0), toy.legal(s, 0), { type: "take", n: 1 }, { state: s, samples: 8 });
  assert.strictEqual(r.grade, "blun");
  assert.strictEqual(r.best.n, 2);
  A.begin("toy-nim", { id: "toy" });
  A.note(s, 0, { type: "take", n: 1 });
  const rev = A.analyzeSync(A.end({ won: false }));
  assert.strictEqual(rev.moves[0].g, "blun");
});

test("rateMove with a state uses only what the player can see (hidden cards are re-dealt)", () => {
  // Coach Max's practice page passes the real state before the move. Two states that differ only in the cards the
  // player cannot see (other hands and the draw pile) must give exactly the same rating, so the true hidden cards
  // never matter. Cards seen earlier stay in place only for games with memory, as in the post-match review.
  let tried = 0;
  for (const [id, n, seed] of [["durak-throw", 3, 11], ["hearts", 4, 5], ["classic", 3, 3], ["rummy", 3, 8], ["fish", 3, 21]]) {
    let s = E.create(id, n, seed), steps = 0;
    while (s.phase !== "end" && steps++ < 400 && !(s.actor === 0 && E.legal(s, 0).length > 2)) E.apply(s, s.actor, E.botAction(s, s.actor) || E.legal(s, s.actor)[0]);
    if (s.actor !== 0) continue;
    const v = E.view(s, 0), mine = A.visibleIds(v);
    // Shuffle every card the player does not see between the other hands and the draw pile.
    const t = clone(s), slots = [];
    for (let p = 1; p < t.n; p++) t.h[p].forEach((c, i) => !mine.has(c.id) && slots.push([t.h[p], i]));
    t.deck.forEach((c, i) => !mine.has(c.id) && slots.push([t.deck, i]));
    const cards = slots.map(([a, i]) => a[i]).reverse();
    slots.forEach(([a, i], k) => (a[i] = cards[k]));
    assert.deepStrictEqual(E.view(t, 0), v, id + ": same view for the player");
    for (const a of v.legal.slice(0, 3)) {
      const r1 = A.rateMove(id, v, v.legal, a, { state: s, seat: 0, samples: 10 });
      const r2 = A.rateMove(id, v, v.legal, a, { state: t, seat: 0, samples: 10 });
      assert.deepStrictEqual(r2, r1, id + ": rating must not depend on hidden cards " + JSON.stringify(a));
      assert.ok(["best", "good", "inacc", "mist", "blun"].includes(r1.grade) && "best" in r1 && "tag" in r1 && typeof r1.why === "string", "shape {grade, best, tag, why}");
      assert.strictEqual(r1.method === "rollout" || r1.method === "forced", true);
    }
    // A misleading caller view cannot add knowledge: the analyser builds the player's view itself.
    const peek = { ...v, hand: [...v.hand, ...t.h[1]] };
    assert.deepStrictEqual(A.rateMove(id, peek, v.legal, v.legal[0], { state: t, seat: 0, samples: 10 }), A.rateMove(id, v, v.legal, v.legal[0], { state: s, seat: 0, samples: 10 }), id + ": caller view ignored");
    // "seen" cards are kept in place only in games with memory.
    const hidden = t.h[1].map((c) => c.id);
    const withSeen = A.rateMove(id, v, v.legal, v.legal[0], { state: s, seat: 0, samples: 10, seen: hidden });
    const withSeenT = A.rateMove(id, v, v.legal, v.legal[0], { state: t, seat: 0, samples: 10, seen: hidden });
    if (!A.plugins[id]?.memory) assert.deepStrictEqual(withSeen, withSeenT, id + ": seen ignored without memory");
    tried++;
  }
  assert.ok(tried >= 4, "positions with a real choice found: " + tried);
});

test("rateMove without a state uses quick rule checks", () => {
  const v = { id: "blackjack", total: 20, hand: [], legal: [{ type: "hit" }, { type: "stand" }] };
  const r = A.rateMove("blackjack", v, v.legal, { type: "hit" });
  assert.strictEqual(r.grade, "blun");
  assert.strictEqual(r.method, "rules");
  assert.ok(r.why.length > 10);
});

test("explanations name cards in plain words", () => {
  const m = { g: "mist", t: "trump-waste", a: { k: "beat", c: "A♠", c2: "7♥" }, b: { k: "beat", c: "9♥", c2: "7♥" }, ev: {} };
  const t = A.explain(m).join(" ");
  assert.ok(/Ace of spades \(♠\)/.test(t) && /9 of hearts/.test(t), t);
});

console.log(passed + " passed" + (process.exitCode ? ", some FAILED" : ""));

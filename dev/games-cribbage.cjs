// Run: node --test dev/games-cribbage.cjs        (CRIB_N=3000 for the long bot run; default 1000 matches)
// 7.2 Cribbage (party-games/cribbage.js): hand counting, pegging, the deal and the cut, the end of the game and
// skunks, what each seat can see, bots (all levels and personas, determinism, strength, time per move), Coach Max
// lessons, drills and the review plugin, and the achievement counters in games-meta.js.
"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const E = require(path.join(ROOT, "party-engine.js"));
const CUGames = require(path.join(ROOT, "games-meta.js"));
const B = require(path.join(ROOT, "party-games", "bots.js"));
const M = E.module("cribbage");
const L = M.lib;
const N = +process.env.CRIB_N || 1000;

const card = (code) => {
  const id = L.idOf(code);
  assert.ok(id >= 0 && id < 52 && L.label(L.cardOfId(id)) === code, "bad card " + code);
  return L.cardOfId(id);
};
const cards = (str) => str.split(/\s+/).filter(Boolean).map(card);
const total = (hand, starter, crib = false) => L.scoreHand(cards(hand), card(starter), crib).total;

/* ---------------- the show ---------------- */
test("hand counting: classic hands", () => {
  assert.equal(total("5♠ 5♥ 5♦ J♣", "5♣"), 29, "the perfect 29");
  assert.equal(total("5♠ 5♥ 5♦ 5♣", "J♣"), 28, "four fives and a jack starter (no nobs)");
  assert.equal(total("2♠ 4♥ 6♦ 8♣", "K♠"), 0, "a nineteen hand");
  assert.equal(total("4♠ 5♥ 5♦ 6♣", "6♠"), 24, "double double run");
  assert.equal(total("5♠ 5♥ 5♦ 10♣", "K♠"), 20, "seven fifteens and a pair royal");
  assert.equal(total("3♠ 3♥ 4♦ 5♣", "6♠"), 14, "double run of four, two fifteens");
  assert.equal(total("A♠ 2♥ 3♦ 4♣", "5♠"), 7, "run of five and a fifteen");
  assert.equal(total("A♠ 2♥ 4♦ 8♣", "J♠"), 4, "a jack starter is not nobs");
  assert.equal(total("J♠ 2♥ 4♦ 8♣", "K♠"), 1, "nobs");
  assert.equal(total("7♠ 8♥ 7♦ 8♣", "A♠"), 14, "two pairs, four 7-8 fifteens and 7-7-A");
});
test("hand counting: flushes in the hand and in the crib", () => {
  assert.equal(total("2♥ 4♥ 6♥ 8♥", "K♠"), 4, "four-card flush in the hand");
  assert.equal(total("2♥ 4♥ 6♥ 8♥", "K♥"), 5, "five-card flush");
  assert.equal(total("2♥ 4♥ 6♥ 8♥", "K♠", true), 0, "the crib needs all five");
  assert.equal(total("2♥ 4♥ 6♥ 8♥", "K♥", true), 5, "crib flush with the starter");
  assert.equal(total("2♥ 4♥ 6♥ 8♠", "K♥"), 0, "three of a suit plus the starter is no flush");
});
test("hand counting: the breakdown adds up and the bots' quick count agrees (6000 random hands)", () => {
  const r = B.rng(12345);
  for (let i = 0; i < 6000; i++) {
    const d = Array.from({ length: 52 }, (_, k) => L.cardOfId(k));
    for (let j = d.length - 1; j > 0; j--) {
      const k = Math.floor(r() * (j + 1));
      [d[j], d[k]] = [d[k], d[j]];
    }
    const crib = i % 3 === 0;
    const full = L.scoreHand(d.slice(0, 4), d[4], crib);
    assert.equal(full.items.reduce((t, x) => t + x.pts, 0), full.total);
    assert.equal(L.quick(d.slice(0, 4), d[4], crib), full.total, "quick count " + d.slice(0, 5).map(L.label).join(" "));
    assert.ok(full.total <= 29 && full.total !== 19 && full.total !== 25 && full.total !== 26 && full.total !== 27);
  }
});

/* ---------------- the play ---------------- */
const peg = (seq) => {
  const c = cards(seq);
  return L.pegPoints(c, c.reduce((t, x) => t + L.pips(x), 0));
};
test("pegging points for the card just laid", () => {
  assert.equal(peg("7♠ 8♥"), 2, "fifteen");
  assert.equal(peg("K♠ Q♥ 8♦ 3♣"), 2, "thirty-one");
  assert.equal(peg("9♠ 9♥"), 2, "pair");
  assert.equal(peg("3♠ 3♥ 3♦"), 6, "pair royal");
  assert.equal(peg("2♠ 2♥ 2♦ 2♣"), 12, "double pair royal");
  assert.equal(peg("4♠ 6♥ 5♦"), 5, "run out of order and fifteen");
  assert.equal(peg("4♠ 5♥ 4♦ 6♣"), 3, "only the last cards make the run");
  assert.equal(peg("4♠ 5♥ 5♦"), 2, "a pair breaks the run");
  assert.equal(peg("2♠ 4♥ 3♦ A♣"), 4, "run of four after a run of three");
  assert.equal(peg("Q♠ K♥ A♦"), 0, "no K-A wrap in cribbage");
  assert.equal(peg("5♠ 10♥"), 2, "a ten makes fifteen with a five");
});

// A two-player hand in the play: dealer 0, seat 1 leads. hands = the cards still to play.
function pegState(spec) {
  const s = E.trainingCreate("cribbage", spec.n || 2, 1);
  const n = s.n;
  s.dealer = spec.dealer ?? 0;
  s.h = spec.hands.map(cards);
  s.kept = spec.kept ? spec.kept.map(cards) : s.h.map((h) => h.slice());
  s.crib = cards(spec.crib || "A♣ 2♣ 3♣ 9♣");
  s.starter = card(spec.starter || "K♦");
  s.played = Array.from({ length: n }, () => []);
  s.discard = [];
  s.seq = [];
  s.count = 0;
  s.go = Array(n).fill(false);
  s.lastPlayed = -1;
  s.score = (spec.score || Array(n).fill(0)).slice();
  s.handPts = Array(n).fill(0);
  s.pegPts = Array(n).fill(0);
  s.phase = "peg";
  s.actor = (s.dealer + 1) % n;
  return s;
}
const play = (s, p, code) => assert.ok(E.trainingApply(s, p, { type: "play", id: L.idOf(code) }), "play " + code + " by " + p);
test("the play: go, last card, 31 and the count restarting", () => {
  // 31 scores 2 and the count restarts with the next player
  let s = pegState({ hands: ["K♥ 2♠", "10♠ A♣"] });
  play(s, 1, "10♠");
  play(s, 0, "K♥");
  play(s, 1, "A♣");
  assert.equal(s.count, 21);
  assert.ok(!E.trainingApply(s, 0, { type: "go" }), "no Go while a card fits");
  play(s, 0, "2♠"); // 23: no run (no K-A-2 in cribbage), just the last card
  assert.deepEqual(s.pegPts, [1, 0]);
  s = pegState({ hands: ["K♥ 10♦", "10♠ A♣"] });
  play(s, 1, "10♠");
  play(s, 0, "K♥");
  play(s, 1, "A♣");
  play(s, 0, "10♦"); // 31
  assert.equal(s.pegPts[0], 2);
  // all cards gone at 31: 2 only, no extra point for the last card; then the show
  assert.notEqual(s.phase, "peg");
  // go: the last player to lay a card scores 1, the count restarts, the last card scores 1
  s = pegState({ hands: ["Q♥ 8♦", "K♠ 9♥"] });
  play(s, 1, "K♠");
  play(s, 0, "Q♥");
  play(s, 1, "9♥"); // 29
  assert.deepEqual(E.legal(s, 0), [{ type: "go" }]);
  assert.ok(!E.trainingApply(s, 0, { type: "play", id: L.idOf("8♦") }), "no card over 31");
  assert.ok(E.trainingApply(s, 0, { type: "go" }));
  assert.equal(s.pegPts[1], 1, "go for seat 1");
  assert.equal(s.count, 0);
  assert.equal(s.actor, 0);
  play(s, 0, "8♦");
  assert.equal(s.pegPts[0], 1, "last card for seat 0");
  // the show followed: phase is show (or end in a hand-only match)
  assert.ok(s.phase === "show" || s.phase === "end");
});
test("three players: the go passes on, the last player to lay a card scores", () => {
  const s = pegState({ n: 3, dealer: 2, hands: ["K♠ 5♠", "Q♥ 4♦", "J♦ 9♣"], crib: "A♣ 2♣ 3♣ 6♣", starter: "7♥" });
  assert.equal(s.actor, 0);
  play(s, 0, "K♠"); // 10
  play(s, 1, "Q♥"); // 20
  play(s, 2, "9♣"); // 29
  assert.ok(E.trainingApply(s, 0, { type: "go" }));
  assert.ok(E.trainingApply(s, 1, { type: "go" }));
  // seat 2 still has J♦ but 39 is too much: its Go ends the count, seat 2 laid the last card
  assert.deepEqual(E.legal(s, 2), [{ type: "go" }]);
  assert.ok(E.trainingApply(s, 2, { type: "go" }));
  assert.equal(s.pegPts[2], 1);
  assert.equal(s.count, 0);
  assert.equal(s.actor, 0, "the player after the last to play starts the new count");
});
test("the deal: six cards for two players, five plus one to the crib for three; the pone cuts", () => {
  for (const seed of [1, 2, 3]) {
    const s = E.trainingCreate("cribbage", 2, seed);
    assert.deepEqual(s.h.map((x) => x.length), [6, 6]);
    assert.equal(s.crib.length, 0);
    assert.equal(s.actor, (s.dealer + 1) % 2);
    const t = E.trainingCreate("cribbage", 3, seed);
    assert.deepEqual(t.h.map((x) => x.length), [5, 5, 5]);
    assert.equal(t.crib.length, 1);
    // everyone discards, then the player on the dealer's right cuts
    while (t.phase === "discard") assert.ok(E.trainingApply(t, t.actor, E.trainingBot(t, t.actor)));
    assert.equal(t.crib.length, 4);
    assert.deepEqual(t.kept.map((x) => x.length), [4, 4, 4]);
    assert.equal(t.phase, "cut");
    assert.equal(t.actor, (t.dealer + 2) % 3);
    const all = new Set([...t.h.flat(), ...t.crib, ...t.deck].map((c) => c.id));
    assert.equal(all.size, 52);
  }
  // discards: two at once for two players (id < pair), one for three
  const s = E.trainingCreate("cribbage", 2, 4),
    h = s.h[s.actor];
  const [lo, hi] = [h[0].id, h[1].id].sort((a, b) => a - b);
  assert.ok(!E.trainingApply(s, s.actor, { type: "discard", id: hi, pair: lo }));
  assert.ok(!E.trainingApply(s, s.actor, { type: "discard", id: lo }));
  assert.ok(!E.trainingApply(s, 1 - s.actor, { type: "discard", id: s.h[1 - s.actor][0].id, pair: s.h[1 - s.actor][1].id }));
  assert.ok(E.trainingApply(s, s.actor, { type: "discard", id: lo, pair: hi }));
});
test("his heels: a jack starter gives the dealer 2", () => {
  let found = 0;
  for (let seed = 1; seed < 400 && found < 3; seed++) {
    const s = E.trainingCreate("cribbage", 2, seed);
    while (s.phase === "discard") E.trainingApply(s, s.actor, E.trainingBot(s, s.actor));
    const d = s.dealer,
      before = s.score[d];
    assert.ok(E.trainingApply(s, s.actor, { type: "cut" }));
    if (s.starter.r === "J") {
      found++;
      assert.equal(s.score[d] - before, 2);
      assert.equal(s.pegPts[d], 2);
    } else assert.equal(s.score[d], before);
  }
  assert.ok(found >= 1);
});
test("121 ends the game at once; skunks and double skunks; the board stops at 121", () => {
  let s = pegState({ hands: ["7♠ 2♦", "8♥ 3♣"], score: [120, 80] });
  play(s, 1, "8♥");
  play(s, 0, "7♠"); // fifteen: 2 points, game over
  assert.equal(s.phase, "end");
  assert.deepEqual(s.winners, [0]);
  assert.equal(s.score[0], 121, "capped at 121");
  assert.equal(s.final.skunk, "single");
  assert.equal(s.reason, "skunk");
  s = pegState({ hands: ["7♠ 2♦", "8♥ 3♣"], score: [119, 50] });
  play(s, 1, "8♥");
  play(s, 0, "7♠");
  assert.equal(s.final.skunk, "double");
  s = pegState({ hands: ["7♠ 2♦", "8♥ 3♣"], score: [120, 95] });
  play(s, 1, "8♥");
  play(s, 0, "7♠");
  assert.equal(s.final.skunk, "");
  assert.equal(s.reason, "121");
  // the last hand is in the history even when the game ends in the play
  assert.equal(s.history.at(-1).hand, s.handNo);
  const st = CUGames.get("cribbage").stats(E.view(s, 0), 0);
  assert.equal(st.cribSkunk, 0);
  const st2 = CUGames.get("cribbage").stats({ final: { winner: 0, skunk: "single" }, stats: { big: [2, 0], peg15: [5, 1] } }, 0);
  assert.deepEqual(st2, { cribBigHand: 2, cribFifteen: 5, cribSkunk: 1 });
});
test("the show counts from the dealer's left, then the crib; the next hand passes the deal", () => {
  const s = pegState({ hands: ["A♠", "A♥"], kept: ["5♠ 5♥ 5♦ J♣", "2♠ 4♥ 6♦ 8♣"], crib: "4♣ 4♦ 6♣ 6♠", starter: "5♣" });
  s.handOnly = false;
  play(s, 1, "A♥");
  play(s, 0, "A♠"); // pair 2 and the last card 1
  assert.equal(s.pegPts[0], 3);
  assert.equal(s.phase, "show");
  const pone = L.scoreHand(cards("2♠ 4♥ 6♦ 8♣"), card("5♣")).total,
    crib = L.scoreHand(cards("4♣ 4♦ 6♣ 6♠"), card("5♣"), true).total;
  assert.equal(pone, 7);
  assert.equal(crib, 24);
  assert.deepEqual(s.show.shows.map((x) => [x.p, x.kind, x.total]), [[1, "hand", pone], [0, "hand", 29], [0, "crib", crib]]);
  assert.equal(s.score[0], 3 + 29 + s.show.shows[2].total);
  assert.deepEqual(E.legal(s, 1), [{ type: "next" }], "any seat starts the next hand");
  assert.ok(E.trainingApply(s, 1, { type: "next" }));
  assert.equal(s.dealer, 1);
  assert.equal(s.phase, "discard");
  assert.equal(s.history.at(-1).points[0], 3 + 29 + s.show.shows[2].total);
  assert.equal(CUGames.get("cribbage").stats(E.view(s, 0), 0).cribBigHand, 2, "the 29 and the 24 crib are big hands");
});

/* ---------------- privacy ---------------- */
function cardIdsIn(x, out = new Set(), key = "") {
  if (!x || typeof x !== "object") return out;
  if (Array.isArray(x)) {
    x.forEach((y) => cardIdsIn(y, out, key));
    return out;
  }
  if (typeof x.id === "number" && typeof x.s === "string" && typeof x.r === "string") out.add(x.id);
  for (const [k, v] of Object.entries(x)) cardIdsIn(v, out, k);
  return out;
}
test("a seat sees its own cards, cards played and shown, and nothing hidden", () => {
  for (const n of [2, 3])
    for (let seed = 1; seed <= 40; seed++) {
      const s = E.trainingCreate("cribbage", n, seed);
      s.ai = Array.from({ length: n }, (_, i) => ({ level: ["casual", "normal", "expert"][(seed + i) % 3] }));
      let k = 0;
      while (s.phase !== "end" && k++ < 400) {
        for (let p = 0; p < n; p++) {
          const v = E.view(s, p);
          assert.ok(!("h" in v) && !("deck" in v) && !("crib" in v) && !("mine" in v));
          const vis = { ...v };
          delete vis.cutForDeal; // the cut for the first deal is a separate shuffle
          if (!v.show || v.show.hand !== s.handNo) delete vis.show; // last hand's show is public
          const seen = cardIdsIn(vis);
          const hidden = new Set(s.deck.map((c) => c.id));
          for (let q = 0; q < n; q++) if (q !== p) s.h[q].forEach((c) => hidden.add(c.id));
          // the crib until the show (other seats' kept cards are their hand plus cards already played)
          if (s.phase !== "show" && s.phase !== "end") s.crib.forEach((c) => hidden.add(c.id));
          for (const id of seen) assert.ok(!hidden.has(id), `seat ${p} sees hidden card ${id} in ${s.phase}`);
          assert.deepEqual(v.hand.map((c) => c.id), s.h[p].map((c) => c.id));
        }
        const p = s.actor < 0 ? k % n : s.actor;
        assert.ok(E.trainingApply(s, p, E.trainingBot(s, p)));
      }
    }
});

/* ---------------- bots ---------------- */
function playMatch(seed, n, ai, handOnly = false) {
  const s = E.trainingCreate("cribbage", n, seed);
  s.ai = ai;
  s.handOnly = handOnly;
  let k = 0;
  const log = [];
  while (s.phase !== "end") {
    if (++k > 6000) throw Error("stall at seed " + seed);
    const p = s.actor < 0 ? k % n : s.actor;
    const before = s.score.slice();
    const a = E.trainingBot(s, p);
    if (!a || !E.trainingApply(s, p, a)) throw Error("bad bot move " + JSON.stringify(a) + " at seed " + seed + " in " + s.phase);
    s.score.forEach((x, i) => assert.ok(x >= before[i] && x <= 121));
    assert.ok(s.count === undefined || s.count <= 31);
    log.push(p + JSON.stringify(a));
  }
  return { s, log };
}
test("bots: " + N + " full matches with two and three players, every level and persona, no errors or stalls", () => {
  const levels = ["casual", "normal", "expert"],
    personas = B.ORDER;
  let hands = 0,
    skunks = 0,
    full = 0;
  const t0 = Date.now();
  for (let i = 0; i < N; i++) {
    const n = i % 4 === 3 ? 3 : 2;
    const ai = Array.from({ length: n }, (_, k) => ({ level: levels[(i + k) % 3], persona: personas[(i * 3 + k) % 4] }));
    const handOnly = ai.some((x) => x.level === "expert") && i % 3 !== 0;
    const { s } = playMatch(1000 + i, n, ai, handOnly);
    hands += s.handNo;
    if (handOnly) continue;
    full++;
    assert.equal(s.winners.length, 1);
    assert.equal(s.score[s.winners[0]], 121);
    assert.ok(s.score.every((x, q) => q === s.winners[0] || x < 121));
    if (s.final.skunk) skunks++;
    // the history adds up to the final scores
    const sum = Array(n).fill(0);
    for (const h of s.history) h.points.forEach((x, q) => (sum[q] += x));
    assert.deepEqual(sum, s.score);
  }
  console.log(`  ${N} matches (${full} to 121), ${hands} hands, ${skunks} skunks in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  assert.ok(skunks > 0);
});
test("bots: the same seed plays the same match (determinism)", () => {
  for (const seed of [3, 17, 99]) {
    const ai = [{ level: "expert", persona: "tricky" }, { level: "casual", persona: "bold" }];
    const a = playMatch(seed, 2, ai),
      b = playMatch(seed, 2, ai);
    assert.deepEqual(a.log, b.log);
    assert.deepEqual(a.s.score, b.s.score);
  }
});
test("bots: stronger levels win more (paired deals, full matches)", () => {
  const P = +process.env.CRIB_PAIRS || 80;
  const duel = (lvA, lvB) => {
    let wins = 0,
      margin = 0;
    for (let i = 0; i < P; i++)
      for (const flip of [0, 1]) {
        const ai = flip ? [{ level: lvB }, { level: lvA }] : [{ level: lvA }, { level: lvB }];
        const { s } = playMatch(7000 + i, 2, ai);
        const me = flip ? 1 : 0;
        if (s.winners[0] === me) wins++;
        margin += s.score[me] - s.score[1 - me];
      }
    return { rate: wins / (2 * P), margin: margin / (2 * P) };
  };
  const nc = duel("normal", "casual"),
    ec = duel("expert", "casual"),
    en = duel("expert", "normal");
  const f = (x) => `${(x.rate * 100).toFixed(0)}% wins, ${x.margin.toFixed(1)} points a game`;
  console.log(`  normal vs casual ${f(nc)}; expert vs casual ${f(ec)}; expert vs normal ${f(en)} (dev run over 400 games: 54%, +1.8)`);
  assert.ok(nc.rate > 0.55, "normal beats casual");
  assert.ok(ec.rate > 0.62, "expert beats casual");
  assert.ok(en.margin > -4, "expert is not weaker than normal");
});
test("bots: expert decisions stay inside a phone time budget", () => {
  let worst = 0,
    sum = 0,
    k = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const s = E.trainingCreate("cribbage", seed % 4 ? 2 : 3, seed);
    s.ai = Array.from({ length: s.n }, () => ({ level: "expert" }));
    s.handOnly = true;
    while (s.phase !== "end") {
      const p = s.actor < 0 ? 0 : s.actor;
      const t = process.hrtime.bigint();
      const a = E.trainingBot(s, p);
      const ms = Number(process.hrtime.bigint() - t) / 1e6;
      worst = Math.max(worst, ms);
      sum += ms;
      k++;
      E.trainingApply(s, p, a);
    }
  }
  console.log(`  expert move: mean ${(sum / k).toFixed(2)} ms, worst ${worst.toFixed(1)} ms`);
  assert.ok(worst < 400);
});
test("bots: the expert keeps 5-5-5-J and throws the rest", () => {
  const s = E.trainingCreate("cribbage", 2, 3);
  s.ai = [{ level: "expert" }, { level: "expert" }];
  const p = s.actor;
  s.h[p] = cards("5♠ 5♥ 5♦ J♣ 9♠ K♥");
  const a = E.trainingBot(s, p);
  assert.deepEqual([a.id, a.pair].map((id) => L.label(L.cardOfId(id))).sort(), ["9♠", "K♥"].sort());
});

/* ---------------- Coach Max ---------------- */
test("Coach Max: lessons are legal and the answer is what Max recommends; drills; review plugin", () => {
  globalThis.CUGames = CUGames;
  const CL = require(path.join(ROOT, "coach-lessons.js"));
  const xs = CL.exercises.cribbage;
  assert.ok(xs.length >= 4);
  for (const x of xs) {
    const s = x.build();
    assert.equal(s.actor, 0, x.title);
    assert.ok(x.options.every((o) => CL.legalOption(s, o)), x.title + ": every option is a legal move");
    assert.ok(CL.checkLesson("cribbage", x, x.good, s), x.title + ": answer legal");
    const rec = M.coach.recommend(E.view(s, 0));
    assert.deepEqual(rec, CL.legalOption(s, x.options[x.good]), x.title + ": Max recommends the answer");
    assert.ok(M.coach.why(E.view(s, 0), rec).length > 20);
  }
  const ds = M.coach.drills({ option: (label, type, c = null, extra = {}) => ({ label, type, card: c, ...extra }) });
  const tags = new Set(ds.map((d) => d.tag));
  assert.ok(tags.has("crib-discard") && tags.has("pegging"));
  assert.equal(M.analyzer.score({ phase: "end", final: { winner: 0 } }, 0), 1);
  assert.equal(M.analyzer.score({ phase: "end", final: null, handPts: [10, 4] }, 0), 0.7);
  assert.equal(M.analyzer.tag({ a: { type: "discard", id: 1, pair: 2 } }), "crib-discard");
  assert.equal(M.analyzer.tag({ a: { type: "play", id: 1 } }), "pegging");
  // practice labels: the learner (seat 0) sees its own discard; Max's discard is face down
  let seed = 1;
  while (E.trainingCreate("cribbage", 2, seed).actor !== 0) seed++;
  const s = E.trainingCreate("cribbage", 2, seed);
  const v = E.view(s, 0);
  assert.match(M.coach.label(v.legal[0], v, false), /^Put .+ and .+ in the crib$/);
  assert.equal(M.coach.label(v.legal[0], v, true), "Put cards in the crib");
  E.trainingApply(s, 0, v.legal[0]);
  const w = E.view(s, 1);
  assert.equal(M.coach.label(w.legal[0], w, false), "Put cards in the crib", "Max's discard is not named");
});
test("registry entry: seats, rules, achievements and Coach tags", () => {
  const g = CUGames.get("cribbage");
  assert.equal(g.players.min, 2);
  assert.equal(g.players.max, 3);
  assert.ok(M.compatible(2) && M.compatible(3) && !M.compatible(4));
  assert.ok(g.rules.length >= 6);
  assert.deepEqual(g.ach.extra.map((x) => x.metric).sort(), ["cribBigHand", "cribFifteen", "cribSkunk"]);
  assert.deepEqual(g.coach.tags, ["crib-discard", "pegging"]);
});

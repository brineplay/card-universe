// Run: node --test dev/games-ratscrew.cjs        (RATSCREW_N=4000 for the long bot run; default 1200 matches)
// Egyptian Ratscrew (party-games/ratscrew.js): dealing, flips and challenges, slaps (double, sandwich, wrong slaps,
// slapping back in), the end of the match, private views, real-time arbitration, bots and Coach Max content.
"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const E = require(path.join(ROOT, "party-engine.js"));
const CUGames = require(path.join(ROOT, "games-meta.js"));
const B = require(path.join(ROOT, "party-games", "bots.js"));
const M = E.module("ratscrew");
const L = M.lib;
const N = +process.env.RATSCREW_N || 1200;

const C = (x) => ({ r: x.slice(0, -1), s: x.slice(-1) });
const cards = (str) => str.split(/\s+/).filter(Boolean).map((x, i) => ({ ...C(x), v: L.R.indexOf(C(x).r), id: 100 + i }));
// A hand-made table: stacks (top first) and pile (top last) given as card codes.
function table(stacks, pile = "", extra = {}) {
  const s = E.create("ratscrew", stacks.length, 1);
  let id = 0;
  const mk = (str) => cards(str).map((c) => ({ ...c, id: id++ }));
  s.h = stacks.map(mk);
  s.pile = mk(pile);
  s.react = L.slapReason(s.pile) ? "slap" : "";
  return Object.assign(s, extra);
}
const act = (s, p, type) => assert.ok(E.apply(s, p, { type }), "seat " + p + " " + type);
const total = (s) => s.h.reduce((a, h) => a + h.length, 0) + s.pile.length;

/* ---------------- rules ---------------- */
test("registry entry and the deal: 52 cards, as even as possible, face down", () => {
  const g = CUGames.get("ratscrew");
  assert.ok(g && g.realtime && g.players.min === 2 && g.players.max === 4 && g.rules.length >= 5);
  assert.ok(M.realtime && typeof M.stale === "function");
  const sizes = { 2: [26, 26], 3: [18, 17, 17], 4: [13, 13, 13, 13] };
  for (const n of [2, 3, 4]) {
    const s = E.create("ratscrew", n, 5);
    assert.deepEqual(s.h.map((h) => h.length).sort((a, b) => b - a), sizes[n]);
    assert.equal(new Set(s.h.flat().map((c) => c.id)).size, 52);
    assert.equal(s.pile.length, 0);
    assert.deepEqual(E.legal(s, s.actor), [{ type: "flip" }], "nothing to slap on an empty pile");
    for (let q = 0; q < n; q++) if (q !== s.actor) assert.deepEqual(E.legal(s, q), []);
  }
  assert.deepEqual(L.CHANCES, { J: 1, Q: 2, K: 3, A: 4 });
  assert.equal(L.slapReason(cards("4♠ 9♦ 9♣")), "double");
  assert.equal(L.slapReason(cards("9♦ 4♠ 9♣")), "sandwich");
  assert.equal(L.slapReason(cards("9♦ 4♠ 8♣")), "");
  assert.equal(L.slapReason(cards("9♦ 4♠ 8♣ 9♠")), "", "only the top three cards count");
});

test("flips pass the turn; face cards start a challenge with 1 to 4 chances", () => {
  let s = table(["5♠ 6♠", "7♦ 8♦"], "", { actor: 0 });
  act(s, 0, "flip");
  assert.equal(s.actor, 1);
  assert.ok(!E.apply(s, 0, { type: "flip" }), "not seat 0's turn");
  act(s, 1, "flip");
  assert.equal(s.actor, 0);
  assert.equal(s.flips, 2);
  // a king: seat 1 gets three chances; none is a face card, so seat 0 collects
  s = table(["K♠ 6♠", "3♦ 4♦ 5♦ 9♣"], "", { actor: 0 });
  act(s, 0, "flip");
  assert.deepEqual(s.challenge, { by: 0, left: 3, face: "K" });
  assert.equal(s.actor, 1);
  act(s, 1, "flip");
  act(s, 1, "flip");
  assert.equal(s.actor, 1, "the answering player keeps flipping");
  act(s, 1, "flip");
  assert.equal(s.phase, "collect");
  assert.equal(s.collector, 0);
  assert.deepEqual(E.legal(s, 0).map((a) => a.type).sort(), ["collect", "slap"]);
  assert.deepEqual(E.legal(s, 1), [{ type: "slap" }], "others can still slap, but not collect");
  act(s, 0, "collect");
  assert.equal(s.h[0].length, 1 + 4);
  assert.equal(s.pile.length, 0);
  assert.equal(s.actor, 0, "the winner of a pile flips next");
  assert.equal(s.stats.challenges[0], 1);
  // answering with a face card passes the challenge on
  s = table(["Q♠ 6♠", "3♦ J♦ 5♦"], "", { actor: 0 });
  act(s, 0, "flip");
  act(s, 1, "flip");
  act(s, 1, "flip");
  assert.deepEqual(s.challenge, { by: 1, left: 1, face: "J" });
  assert.equal(s.actor, 0);
  act(s, 0, "flip");
  assert.equal(s.phase, "collect");
  assert.equal(s.collector, 1);
});

test("slaps: double and sandwich win the pile, a wrong slap costs a card, an empty hand slaps back in", () => {
  let s = table(["5♠ 6♠", "7♦ 8♦"], "2♣ 9♦ 9♣", { actor: 0 });
  assert.equal(s.react, "slap");
  act(s, 1, "slap");
  assert.equal(s.h[1].length, 5);
  assert.equal(s.pile.length, 0);
  assert.equal(s.actor, 1, "the slapper flips next");
  assert.equal(s.lastSlap.ok, true);
  assert.equal(s.lastSlap.why, "double");
  assert.equal(s.stats.slaps[1], 1);
  // a sandwich, slapped during a challenge, also wins
  s = table(["5♠ 6♠", "7♦ 8♦"], "9♦ K♣ 9♣", { actor: 1, challenge: { by: 0, left: 2, face: "K" } });
  act(s, 0, "slap");
  assert.equal(s.lastSlap.why, "sandwich");
  assert.equal(s.challenge, null);
  // wrong slap: the top card of the stack goes under the pile
  s = table(["5♠ 6♠", "7♦ 8♦"], "2♣ 9♦", { actor: 0 });
  act(s, 1, "slap");
  assert.deepEqual(s.h[1].map((c) => c.r), ["8"]);
  assert.equal(s.pile[0].r, "7");
  assert.equal(s.lastSlap.ok, false);
  assert.equal(s.stats.misses[1], 1);
  assert.equal(total(s), 6);
  // no cards: still in while you slap right...
  s = table(["5♠ 6♠", ""], "2♣ 9♦ 9♣", { actor: 0 });
  assert.deepEqual(E.legal(s, 1), [{ type: "slap" }]);
  act(s, 1, "slap");
  assert.equal(s.h[1].length, 3);
  assert.equal(s.stats.comeback[1], 1);
  // ...and out after a wrong slap; the last player holding cards takes the pile and wins
  s = table(["5♠ 6♠", "", "7♦"], "2♣ 9♦", { actor: 0 });
  act(s, 1, "slap");
  assert.ok(s.out[1]);
  assert.deepEqual(E.legal(s, 1), []);
  assert.equal(s.phase, "play");
});

test("the match ends when one player holds every card, or at the flip limit with the most cards", () => {
  // seat 1 has no cards; seat 0 flips into a challenge nobody can answer and collects everything
  let s = table(["A♠ 6♠", ""], "4♣ 7♦", { actor: 0 });
  act(s, 0, "flip");
  assert.equal(s.phase, "collect");
  act(s, 0, "collect");
  assert.equal(s.phase, "end");
  assert.deepEqual(s.winners, [0]);
  assert.equal(s.reason, "all");
  assert.deepEqual(E.legal(s, 0), []);
  // the flip limit
  s = table(["5♠ 6♠ 7♠", "7♦ 8♦"], "", { actor: 0, limit: 3 });
  act(s, 0, "flip");
  act(s, 1, "flip");
  assert.equal(s.phase, "play");
  act(s, 0, "flip");
  assert.equal(s.phase, "end");
  assert.equal(s.reason, "limit");
  assert.deepEqual(s.winners, [0, 1], "a tie at the limit shares the win");
});

test("real time: the first slap wins, a slap against a changed pile is too late, a flip still stands", () => {
  const s = table(["5♠ 6♠", "7♦ 8♦", "9♠ 10♠"], "2♣ 9♦ 9♣", { actor: 0 });
  s.rev = 4;
  let r = B.arbitrate(E, s, [
    { p: 2, a: { type: "slap" }, rev: 4, at: 210, seq: 0 },
    { p: 1, a: { type: "slap" }, rev: 4, at: 180, seq: 1 },
  ], M);
  assert.deepEqual(r.applied.map((x) => x.p), [1]);
  assert.deepEqual(r.late.map((x) => x.p), [2]);
  assert.equal(s.h[1].length, 5);
  assert.equal(s.h[2].length, 2, "a late slap costs nothing");
  // seat 1 won the pile and flips next; a flip sent against the older pile still stands
  assert.equal(s.actor, 1);
  assert.equal(M.stale(s, 1, { type: "flip" }, 4), true);
  assert.equal(M.stale(s, 0, { type: "flip" }, 4), false);
  assert.equal(M.stale(s, 1, { type: "slap" }, 4), false);
  r = B.arbitrate(E, s, [{ p: 1, a: { type: "flip" }, rev: 4, at: 300, seq: 2 }], M);
  assert.equal(r.applied.length, 1);
});

test("a player's view shows no face-down card", () => {
  const find = (x, out = []) => {
    if (x && typeof x === "object") {
      if (typeof x.r === "string" && typeof x.s === "string") out.push(x);
      for (const k of Object.keys(x)) find(x[k], out);
    }
    return out;
  };
  for (const n of [2, 3, 4])
    for (let seed = 1; seed <= 8; seed++) {
      const s = E.create("ratscrew", n, seed);
      s.ai = Array.from({ length: n }, () => ({ level: "expert" }));
      let k = 0;
      while (s.phase !== "end" && k++ < 400) {
        for (let q = 0; q < n; q++) {
          const v = E.view(s, q);
          assert.deepEqual(v.hand, []);
          assert.deepEqual(v.counts, s.h.map((h) => h.length));
          const faceUp = new Set(s.pile.slice(-4).map((c) => c.id));
          if (s.lastSlap && s.lastSlap.burn) faceUp.add(s.lastSlap.burn.id);
          for (const c of find(v)) assert.ok(faceUp.has(c.id), "seat " + q + " sees " + c.r + c.s);
        }
        const p = s.actor >= 0 ? s.actor : 0;
        const a = E.botAction(s, p);
        assert.ok(a && E.apply(s, p, a));
      }
    }
});

/* ---------------- bots ---------------- */
// A real-time match the way party.js runs it: every bot answers at its own reaction time, the earliest goes first.
function rtMatch(levels, seed, personas) {
  const n = levels.length;
  const s = E.create("ratscrew", n, seed);
  s.ai = levels.map((level, i) => ({ level, persona: personas ? personas[i] : "steady" }));
  const r = B.rng(seed * 77 + 1);
  const next = levels.map((_, p) => B.reaction(B.config(s, p), r, s.react));
  let t = 0,
    k = 0;
  const log = [];
  while (s.phase !== "end") {
    if (++k > 200000) throw Error("stall at seed " + seed);
    let p = 0;
    for (let q = 1; q < n; q++) if (next[q] < next[p]) p = q;
    t = next[p];
    const a = E.legal(s, p).length ? E.botAction(s, p) : null;
    if (a) {
      assert.ok(E.apply(s, p, a), "bot move " + JSON.stringify(a));
      log.push(p + a.type);
      assert.equal(total(s), 52, "no card lost or duplicated");
    }
    next[p] = t + B.reaction(B.config(s, p), r, s.react);
  }
  return { s, t, log };
}
test("bots: " + N + " real-time matches across levels, personas and 2 to 4 players", () => {
  const levels = ["casual", "normal", "expert"];
  let flips = 0,
    slaps = 0,
    misses = 0,
    limit = 0,
    minutes = 0;
  const t0 = Date.now();
  for (let i = 0; i < N; i++) {
    const n = 2 + (i % 3);
    const lv = Array.from({ length: n }, (_, k) => levels[(i + k) % 3]);
    const { s, t } = rtMatch(lv, 100 + i, lv.map((_, k) => B.ORDER[(i + k) % 4]));
    assert.ok(s.winners.length >= 1);
    flips += s.flips;
    slaps += s.stats.slaps.reduce((a, b) => a + b, 0);
    misses += s.stats.misses.reduce((a, b) => a + b, 0);
    limit += s.reason === "limit" ? 1 : 0;
    minutes += t / 60000;
  }
  console.log(`  ${N} matches: ${(flips / N).toFixed(0)} flips, ${(slaps / N).toFixed(1)} good and ${(misses / N).toFixed(1)} wrong slaps, ${(minutes / N).toFixed(1)} min on average; flip limit ${limit} — ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  assert.ok(slaps > misses * 3);
  assert.ok(limit < N * 0.1, "few matches reach the flip limit");
});
test("bots: turn-based stepping (Coach Max, the review) never gets stuck", () => {
  for (let seed = 1; seed <= 150; seed++) {
    const n = 2 + (seed % 3);
    const s = E.trainingCreate("ratscrew", n, seed);
    s.ai = Array.from({ length: n }, () => ({ level: "rollout" }));
    let k = 0;
    while (s.phase !== "end") {
      assert.ok(++k < 30000, "stall at seed " + seed);
      const a = E.trainingBot(s, s.actor);
      assert.ok(a && E.trainingApply(s, s.actor, a), "seed " + seed);
    }
  }
});
test("bots: the same seed plays the same match (determinism)", () => {
  for (const seed of [3, 17, 99]) {
    const a = rtMatch(["expert", "casual", "normal"], seed),
      b = rtMatch(["expert", "casual", "normal"], seed);
    assert.deepEqual(a.log, b.log);
    assert.deepEqual(a.s.winners, b.s.winners);
  }
});
test("bots: stronger levels win more often (seats swapped every match)", () => {
  const rate = (A, Bv, n) => {
    let w = 0,
      g = 0;
    for (let i = 0; i < n; i++) {
      const flip = i % 2;
      const { s } = rtMatch(flip ? [Bv, A] : [A, Bv], 5000 + i);
      if (s.winners.length !== 1) continue;
      g++;
      if (s.winners[0] === (flip ? 1 : 0)) w++;
    }
    return w / g;
  };
  const ec = rate("expert", "casual", 120),
    en = rate("expert", "normal", 160),
    nc = rate("normal", "casual", 160);
  console.log(`  expert beats casual ${(ec * 100).toFixed(0)}%, expert beats normal ${(en * 100).toFixed(0)}%, normal beats casual ${(nc * 100).toFixed(0)}%`);
  assert.ok(ec > 0.8 && en > 0.6 && nc > 0.6);
});
test("bots: a bot that is not flipping notices a pile before it slaps; misses are fixed per pile", () => {
  const mk = (ai, salt) => table(["5♠ 6♠", "7♦ 8♦"], "2♣ 9♦ 9♣", { actor: 0, rev: 9, salt, ai });
  // a rollout bot slaps at once
  assert.deepEqual(M.bot(mk([{ level: "rollout" }, { level: "rollout" }], 1), 1, [{ type: "slap" }], {}), { type: "slap" });
  let actorSlaps = 0,
    first = 0,
    second = 0;
  for (let salt = 1; salt <= 300; salt++) {
    // the player whose turn it is slaps at once, or flips when it misses the pile: never nothing
    const s = mk([{ level: "expert" }, { level: "expert" }], salt);
    const a0 = M.bot(s, 0, E.legal(s, 0), {});
    assert.ok(a0 && (a0.type === "slap" || a0.type === "flip"));
    if (a0.type === "slap") actorSlaps++;
    // the other player needs a first look (no move), then slaps; asking again gives the same answer
    const a1 = M.bot(s, 1, E.legal(s, 1), {});
    if (a1) first++;
    const a2 = M.bot(s, 1, E.legal(s, 1), {});
    if (a2 && a2.type === "slap") second++;
  }
  assert.equal(first, 0, "the first look never slaps");
  assert.ok(actorSlaps > 270 && second > 270, "an expert rarely misses a pile: " + actorSlaps + ", " + second);
  // casual players miss far more often
  let casual = 0;
  for (let salt = 1; salt <= 300; salt++) {
    const s = mk([{ level: "rollout" }, { level: "casual" }], salt);
    M.bot(s, 1, E.legal(s, 1), {});
    if ((M.bot(s, 1, E.legal(s, 1), {}) || {}).type === "slap") casual++;
  }
  assert.ok(casual < second - 40, "casual " + casual + " vs expert " + second);
  // nothing to slap and not the actor: no move
  const u = table(["5♠ 6♠", "7♦ 8♦"], "2♣ 9♦ 4♣", { actor: 0, rev: 3, salt: 1, ai: [{ level: "rollout" }, { level: "casual" }] });
  assert.equal(M.bot(u, 1, E.legal(u, 1), {}), null);
});

/* ---------------- Coach Max ---------------- */
test("Coach Max: lessons are legal and match what Max recommends; drills and review plugin", () => {
  const CL = require(path.join(ROOT, "coach-lessons.js"));
  const xs = CL.exercises.ratscrew;
  assert.ok(xs && xs.length >= 4);
  for (const x of xs) {
    const s = x.build();
    assert.ok(E.legal(s, 0).length, x.title + ": the learner has a move");
    assert.ok(CL.checkLesson("ratscrew", x, x.good, s), x.title + ": answer legal");
    const want = CL.legalOption(s, x.options[x.good]);
    if (want) assert.deepEqual(M.coach.recommend(E.view(s, 0)), want, x.title + ": Max recommends the answer");
    assert.ok(M.coach.why(E.view(s, 0), want || { type: "wait" }).length > 20);
  }
  const ds = M.coach.drills({ option: (label, type, card = null, extra = {}) => ({ label, type, card, ...extra }) });
  assert.ok(ds.length >= 2 && ds.every((d) => d.tag === "slap-timing" && d.build().actor === 0));
  const A = M.analyzer;
  assert.equal(A.score({ phase: "end", reason: "all", winners: [0], h: [[1], []], pile: [] }, 0), 1);
  assert.equal(A.score({ phase: "play", h: [Array(13).fill(0), Array(39).fill(0)], pile: [], collector: -1 }, 0), 0.25);
  assert.equal(A.tag({ a: { type: "flip" }, b: { type: "slap" } }), "slap-timing");
  assert.equal(M.coach.judge(E.view(table(["5♠", "7♦"], "2♣ 9♦ 4♣", { actor: 0 }), 0), { type: "slap" }).good, false);
});

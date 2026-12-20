// Unit tests for the daily puzzle solver, generator and Coach Max texts. Run: node --test dev/puzzles/test.cjs
// (the whole bank is re-proved by dev/puzzles/verify.cjs).
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("./lib.cjs");
const G = require("./generate.cjs");
const S = L.S;
const C = require("../../puzzle-coach.js");
const BANK = require("../../puzzle-bank.js");

// A plain game-tree search with no memo and no shortcuts, to check the solver's memo key and pruning.
function naive(p, s, depth = 0) {
  if (depth > 80) throw Error("too deep");
  if (s.phase === "end") return S.success(p, s);
  if (p.g === "spades" && S.team(s) >= p.need) return true;
  const me = S.mine(p, s);
  const results = S.E.legal(s, s.actor).map((a) => naive(p, S.play(s, a), depth + 1));
  return me ? results.some(Boolean) : results.every(Boolean);
}

test("card codes and move codes round-trip", () => {
  for (const code of ["AS", "TH", "6D", "2C", "QH"]) assert.equal(S.code(S.card(code)), code);
  assert.throws(() => S.card("1X"));
  const p = BANK.days[0][0];
  const s = S.build(p);
  for (const a of S.E.legal(s, s.actor)) assert.ok(S.same(S.findMove(s, S.moveCode(s, a)), a));
});

test("solver agrees with a plain search on small positions of every game", () => {
  const rnd = L.rng("unit-test");
  let checked = 0;
  for (const game of L.GAMES)
    for (let i = 0; i < 25; i++) {
      const p = G.candidate(game, 0, rnd);
      if (game === "spades") p.need = Math.ceil(p.h[0].split(" ").length / 2);
      const s = S.build(p);
      const sol = S.Solver(p);
      assert.equal(sol.wins(s), naive(p, s), game + " " + JSON.stringify(p));
      for (const m of sol.moves(s)) assert.equal(m.win, naive(p, m.t));
      checked++;
    }
  assert.equal(checked, 75);
});

test("goals: durak may not end holding cards, eights needs an empty hand, spades counts team tricks", () => {
  // Durak: you attack with the last trump ace; Max cannot cover it, so you are out and win.
  const durak = { g: "durak", tr: "S", h: ["AS", "6H"] };
  assert.equal(S.Solver(durak).wins(S.build(durak)), true);
  // Durak: your 6♥ is covered by Max's 7♥ and you both run out — a draw counts as solved.
  const draw = { g: "durak", tr: "S", h: ["6H", "7H"] };
  assert.equal(S.Solver(draw).wins(S.build(draw)), true);
  // Durak: Max covers either card with a trump, the other card cannot be added (its rank is not on the
  // table), then Max attacks with his last trump: you must pick it up and are left holding cards.
  const lose = { g: "durak", tr: "S", h: ["6H 9C", "7S 8S"] };
  assert.equal(S.Solver(lose).wins(S.build(lose)), false);
  // Eights: one matching card goes out at once.
  const eights = { g: "eights", top: "9H", h: ["4H", "KC QC"], st: "" };
  assert.equal(S.Solver(eights).wins(S.build(eights)), true);
  // Eights: nothing matches and the draw pile is empty, so you cannot get rid of your card.
  const stuck = { g: "eights", top: "9H", h: ["4C", "KH QH"], st: "" };
  assert.equal(S.Solver(stuck).wins(S.build(stuck)), false);
});

test("generator is deterministic: the first day of the bank comes out the same again", () => {
  const used = new Set(),
    date = BANK.start;
  for (let level = 0; level < 4; level++) {
    const p = G.make(date, level, used);
    delete p.tries;
    assert.deepEqual(p, BANK.days[0][level], "level " + level);
  }
});

test("bank covers 400 days from launch with the same four games rotation", () => {
  assert.equal(BANK.start, L.START);
  assert.ok(BANK.days.length >= 400 + G.dayIndex(L.LAUNCH));
  BANK.days.forEach((day, i) => {
    assert.equal(day.length, 4);
    day.forEach((p, level) => assert.equal(p.g, L.gameFor(i, level)));
  });
});

test("Coach Max: hints, failures and solutions are complete sentences for every game and level", () => {
  const bad = /undefined|NaN|\{\d\}|null|\[object/;
  for (let d = 30; d < 42; d++)
    for (let level = 0; level < 4; level++) {
      const p = BANK.days[d][level];
      const s = S.build(p);
      const sol = S.Solver(p);
      const line = p.line.map(String);
      const hints = C.hints(p, s, sol, S.findMove(s, line[0]));
      assert.equal(hints.length, 3);
      for (const h of hints) assert.ok(h.length > 10 && !bad.test(h), h);
      const best = C.bestMove(p, s, sol, S.findMove(s, line[0]));
      assert.ok(best && sol.moves(s).find((m) => S.same(m.a, best.a)).win, "the suggested move must win");
      const losing = sol.moves(s).find((m) => !m.win);
      assert.ok(losing, "every puzzle has a losing first move");
      const f = C.failure(p, s, losing.a, sol);
      assert.ok(f.title && f.steps.length && !bad.test(JSON.stringify(f)), JSON.stringify(f));
      const steps = C.solution(p, sol);
      assert.ok(steps.length >= 2 && !bad.test(JSON.stringify(steps)));
      const g = C.goal(p);
      assert.ok(g.title && g.text);
    }
});

test("every position is small enough to prove instantly", () => {
  let max = 0;
  for (let d = 0; d < BANK.days.length; d += 7)
    for (const p of BANK.days[d]) {
      const t0 = process.hrtime.bigint();
      const sol = S.Solver(p);
      sol.moves(S.build(p));
      const ms = Number(process.hrtime.bigint() - t0) / 1e6;
      max = Math.max(max, ms);
      assert.ok(sol.size <= L.NODE_CAP, "positions " + sol.size);
    }
  assert.ok(max < 400, "slowest " + max.toFixed(0) + " ms");
});

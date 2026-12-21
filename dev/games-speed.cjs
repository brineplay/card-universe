// Run: node --test dev/games-speed.cjs        (SPEED_N=3000 for the long race run; default 1000 races)
// 7.2 Speed (party-games/speed.js), a real-time game: the K–A–2 neighbour rule, the deal, drawing back to five,
// turning new cards only when both players agree, reshuffling the side piles, the end of the race, what each seat
// can see, simultaneous presses through CUBots.arbitrate (the same path party.js uses for an online room with
// humans and bots), turn mode for Coach Max, bots, lessons, drills and the review plugin, and the stats hooks.
"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const E = require(path.join(ROOT, "party-engine.js"));
const CUGames = require(path.join(ROOT, "games-meta.js"));
const B = require(path.join(ROOT, "party-games", "bots.js"));
const M = E.module("speed");
const L = M.lib;
const N = +process.env.SPEED_N || 1000;

const card = (code) => L.cardOfId(L.idOf(code));
const cards = (str) => str.split(/\s+/).filter(Boolean).map(card);
const total = (s) => s.h[0].length + s.h[1].length + s.piles[0].length + s.piles[1].length + s.side[0].length + s.side[1].length + s.center[0].length + s.center[1].length;
function invariants(s) {
  assert.equal(total(s), 52, "52 cards on the table");
  const ids = new Set([...s.h.flat(), ...s.piles.flat(), ...s.side.flat(), ...s.center.flat()].map((c) => c.id));
  assert.equal(ids.size, 52, "no card twice");
  for (const p of [0, 1]) {
    assert.ok(s.h[p].length <= L.HAND, "never more than five in hand");
    if (s.phase === "play") assert.ok(s.h[p].length === L.HAND || !s.piles[p].length, "hand drawn back up to five");
  }
}
// A table set by hand: hands, draw piles, side piles and center tops.
function table(spec) {
  const s = E.trainingCreate("speed", 2, spec.seed || 1);
  const used = new Set();
  const take = (str) => cards(str || "").map((c) => (used.add(c.id), c));
  s.h = [take(spec.hands[0]), take(spec.hands[1])];
  s.center = [take(spec.center[0]), take(spec.center[1])];
  s.side = [take(spec.side ? spec.side[0] : ""), take(spec.side ? spec.side[1] : "")];
  const rest = Array.from({ length: 52 }, (_, i) => L.cardOfId(i)).filter((c) => !used.has(c.id));
  const want = spec.piles || [0, 0];
  s.piles = [rest.splice(0, want[0]), rest.splice(0, want[1])];
  // anything left over sits under the center piles so the 52 cards stay together
  s.center[0].unshift(...rest);
  s.stuck = false;
  s.ready = [false, false];
  s.phase = "play";
  s.winners = [];
  return s;
}
const play = (code, target) => ({ type: "play", id: L.idOf(code), target });

/* ---------------- rules ---------------- */
test("neighbours: one rank up or down in any suit, ace next to both king and two", () => {
  assert.ok(L.fits(card("A♠"), card("K♥")) && L.fits(card("K♥"), card("A♠")));
  assert.ok(L.fits(card("2♣"), card("A♦")) && L.fits(card("A♦"), card("2♣")));
  assert.ok(L.fits(card("10♠"), card("J♠")) && L.fits(card("J♥"), card("10♣")));
  assert.ok(!L.fits(card("3♠"), card("A♥")) && !L.fits(card("Q♠"), card("A♥")));
  assert.ok(!L.fits(card("5♠"), card("5♥")), "same rank does not fit");
  assert.ok(!L.fits(card("5♠"), null), "an empty pile takes nothing");
});
test("the deal: 20-card draw piles, five in hand, six-card side piles, one card turned on each center pile", () => {
  for (const seed of [1, 2, 3, 4]) {
    const s = E.trainingCreate("speed", 2, seed);
    invariants(s);
    assert.deepEqual(s.h.map((x) => x.length), [5, 5]);
    assert.deepEqual(s.piles.map((x) => x.length), [15, 15]);
    assert.equal(s.side[0].length + s.side[1].length, 10);
    assert.deepEqual(s.center.map((x) => x.length), [1, 1]);
    assert.ok(!s.alt && s.actor === -1, "no turns in a live race");
  }
  assert.ok(M.compatible(2) && !M.compatible(3) && M.realtime);
});
test("playing a card draws back up to five; illegal plays are refused", () => {
  const s = table({ hands: ["6♥ 9♣ 2♦ J♠ Q♠", "3♠ 3♦ 3♥ 3♣ 9♦"], center: ["5♣", "K♦"], side: ["7♠ 8♠", "7♦ 8♦"], piles: [6, 6] });
  assert.ok(!E.trainingApply(s, 0, play("9♣", 0)), "9 does not fit 5");
  assert.ok(!E.trainingApply(s, 0, play("6♥", 2)), "no third pile");
  assert.ok(!E.trainingApply(s, 0, { type: "play", id: L.idOf("6♥"), target: 0, extra: 1 }), "no extra keys");
  assert.ok(!E.trainingApply(s, 0, play("3♠", 0)), "not your card");
  assert.ok(E.trainingApply(s, 0, play("6♥", 0)));
  assert.equal(L.label(s.center[0].at(-1)), "6♥");
  assert.equal(s.h[0].length, 5);
  assert.equal(s.piles[0].length, 5);
  assert.ok(E.trainingApply(s, 0, play("Q♠", 1)), "queen on the king");
  assert.equal(s.plays[0], 2);
  invariants(s);
});
test("when nobody can play, both must agree to turn new cards", () => {
  const s = table({ hands: ["2♠", "2♥"], center: ["9♣", "9♦"], side: ["5♠ 7♠", "5♦ 7♦"], piles: [0, 0] });
  const f0 = s.flips;
  assert.ok(!E.trainingApply(s, 0, { type: "flip" }), "not stuck yet: refused");
  // recompute stuck the way the engine does after any change
  s.stuck = !L.moves(s, 0).length && !L.moves(s, 1).length;
  assert.ok(s.stuck);
  assert.deepEqual(E.legal(s, 0), [{ type: "flip" }]);
  assert.ok(!E.trainingApply(s, 0, play("2♠", 0)), "no plays while stuck");
  assert.ok(E.trainingApply(s, 0, { type: "flip" }));
  assert.deepEqual(s.ready, [true, false]);
  assert.deepEqual(E.legal(s, 0), [], "waiting for the other player");
  assert.ok(!E.trainingApply(s, 0, { type: "flip" }), "one vote each");
  assert.ok(E.trainingApply(s, 1, { type: "flip" }));
  assert.deepEqual(s.center.map((x) => L.label(x.at(-1))), ["7♠", "7♦"]);
  assert.deepEqual(s.ready, [false, false]);
  assert.equal(s.flips, f0 + 1);
  invariants(s);
});
test("empty side piles: the center piles (but their top cards) are shuffled into new side piles", () => {
  const s = table({ hands: ["2♠", "2♥"], center: ["5♣ 6♣ 9♣", "5♦ 6♦ 9♦"], side: ["", ""], piles: [0, 0] });
  s.stuck = true;
  const f0 = s.flips,
    r0 = s.reshuffles;
  E.trainingApply(s, 0, { type: "flip" });
  E.trainingApply(s, 1, { type: "flip" });
  assert.equal(s.reshuffles, r0 + 1);
  assert.equal(s.flips, f0 + 1);
  assert.deepEqual(s.center.map((x) => x.length), [2, 2], "old tops stay, new cards on them");
  invariants(s);
  // nothing left to turn and nobody can play: the race is blocked; fewer cards wins
  const t = table({ hands: ["2♠", "2♥ 2♦"], center: ["9♣", "9♦"], side: ["", ""], piles: [0, 0] });
  t.center[0].splice(0, t.center[0].length - 1);
  t.center[1].splice(0, t.center[1].length - 1);
  t.stuck = true;
  E.trainingApply(t, 0, { type: "flip" });
  E.trainingApply(t, 1, { type: "flip" });
  assert.equal(t.phase, "end");
  assert.equal(t.reason, "blocked");
  assert.deepEqual(t.winners, [0]);
});
test("the first player out of cards wins at once", () => {
  const s = table({ hands: ["6♥", "3♠ 3♦"], center: ["5♣", "K♦"], side: ["7♠", "7♦"], piles: [0, 0] });
  assert.ok(E.trainingApply(s, 0, play("6♥", 0)));
  assert.equal(s.phase, "end");
  assert.equal(s.reason, "out");
  assert.deepEqual(s.winners, [0]);
  assert.ok(!E.trainingApply(s, 1, play("3♠", 1)), "no moves after the end");
  const st = CUGames.get("speed").stats(E.view(s, 0), 0);
  assert.deepEqual(st, { speedCards: 1, speedRout: 0 });
  assert.deepEqual(CUGames.get("speed").stats({ phase: "end", winners: [1], plays: [3, 20], left: [12, 0] }, 1), { speedCards: 20, speedRout: 1 });
});

/* ---------------- real time ---------------- */
test("simultaneous presses: the earlier press wins; a later one still counts only if the card still fits", () => {
  // both press against rev r: seat 0 plays 6♥ on 5♣ at t=100, seat 1 plays 4♠ on 5♣ at t=101 -> too late
  let s = table({ hands: ["6♥ 9♣", "4♠ 9♦"], center: ["5♣", "K♦"], side: ["7♠", "7♦"], piles: [0, 0] });
  let r = B.arbitrate(E, s, [
    { p: 1, a: play("4♠", 0), rev: s.rev, at: 101, seq: 0 },
    { p: 0, a: play("6♥", 0), rev: s.rev, at: 100, seq: 1 },
  ], M);
  assert.deepEqual(r.applied.map((x) => x.p), [0]);
  assert.deepEqual(r.late.map((x) => x.p), [1]);
  // ...but 7♠ on the new 6♥ still fits, so the older press is accepted (stale() says yes)
  s = table({ hands: ["6♥ 9♣", "7♠ 9♦"], center: ["5♣", "K♦"], side: ["8♠", "8♦"], piles: [0, 0] });
  const rev = s.rev;
  r = B.arbitrate(E, s, [
    { p: 0, a: play("6♥", 0), rev, at: 100, seq: 0 },
    { p: 1, a: play("7♠", 0), rev, at: 102, seq: 1 },
  ], M);
  assert.deepEqual(r.applied.map((x) => x.p), [0, 1]);
  assert.equal(L.label(s.center[0].at(-1)), "7♠");
  // two presses on different piles both go through
  s = table({ hands: ["6♥ 9♣", "Q♠ 9♦"], center: ["5♣", "K♦"], side: ["8♠", "8♦"], piles: [0, 0] });
  r = B.arbitrate(E, s, [
    { p: 1, a: play("Q♠", 1), rev: s.rev, at: 100, seq: 0 },
    { p: 0, a: play("6♥", 0), rev: s.rev, at: 100, seq: 1 },
  ], M);
  assert.equal(r.applied.length, 2);
});
// A live race: each seat presses after its bot reaction time, both against the state it saw when it decided,
// and the host settles the presses with CUBots.arbitrate. Optionally a "human" seat that presses fast.
function race(seed, levels) {
  const s = E.trainingCreate("speed", 2, seed);
  s.ai = levels.map((level, i) => ({ level, persona: B.ORDER[(seed + i) % 4] }));
  const rand = B.rng(seed * 31 + 7);
  const cfg = [0, 1].map((p) => B.config(s, p));
  const due = [0, 1].map((p) => B.reaction(cfg[p], rand));
  let now = 0,
    seq = 0,
    late = 0,
    steps = 0;
  while (s.phase !== "end") {
    if (++steps > 20000) throw Error("race stalled at seed " + seed);
    now = Math.min(due[0], due[1]);
    const queue = [];
    for (const p of [0, 1])
      if (due[p] <= now + 40) {
        // presses within 40 ms reach the host together, decided on the same state
        const a = E.legal(s, p).length ? E.trainingBot(s, p) : null;
        if (a) queue.push({ p, a, rev: s.rev, at: due[p], seq: seq++ });
        due[p] = due[p] + B.reaction(cfg[p], rand);
      }
    if (!queue.length) continue;
    const r = B.arbitrate(E, s, queue, M);
    late += r.late.length;
    invariants(s);
  }
  return { s, late, ms: now };
}
test("races: " + N + " bot races in real time, every level and persona, cards conserved, all end", () => {
  const levels = ["casual", "normal", "expert"];
  const reasons = {};
  let late = 0,
    ms = 0,
    flips = 0;
  const t0 = Date.now();
  for (let i = 0; i < N; i++) {
    const { s, late: l, ms: m } = race(100 + i, [levels[i % 3], levels[(i + 1 + (i >> 2)) % 3]]);
    reasons[s.reason] = (reasons[s.reason] || 0) + 1;
    late += l;
    ms += m;
    flips += s.flips;
    if (s.reason === "out") assert.equal(L.left(s, s.winners[0]), 0);
    assert.ok(s.winners.length <= 1);
  }
  console.log(`  ${N} races in ${((Date.now() - t0) / 1000).toFixed(1)}s: ${JSON.stringify(reasons)}, ${(ms / N / 1000).toFixed(0)} s of play a race, ${(flips / N).toFixed(1)} flips, ${late} late presses`);
  assert.ok((reasons.out || 0) > N * 0.95, "almost every race ends with a player out of cards");
  assert.ok(late > 0, "simultaneous presses happen and are refused");
});
test("races: faster levels win more", () => {
  const duel = (a, b, n) => {
    let w = 0;
    for (let i = 0; i < n; i++) for (const flip of [0, 1]) w += race(9000 + i, flip ? [b, a] : [a, b]).s.winners[0] === flip ? 1 : 0;
    return w / (2 * n);
  };
  const ec = duel("expert", "casual", 150),
    nc = duel("normal", "casual", 150);
  console.log(`  expert vs casual ${(ec * 100).toFixed(0)}%, normal vs casual ${(nc * 100).toFixed(0)}%`);
  assert.ok(ec > 0.7 && nc > 0.6);
});
test("races: the same seed plays the same race", () => {
  const a = race(42, ["expert", "normal"]).s,
    b = race(42, ["expert", "normal"]).s;
  assert.deepEqual(a.center, b.center);
  assert.deepEqual(a.plays, b.plays);
});
test("a seat sees its own hand and the center piles, never the other hand or any pile", () => {
  for (let seed = 1; seed <= 30; seed++) {
    const s = E.trainingCreate("speed", 2, seed);
    s.ai = [{ level: "normal" }, { level: "expert" }];
    for (let k = 0; k < 400 && s.phase !== "end"; k++) {
      for (const p of [0, 1]) {
        const v = E.view(s, p);
        assert.ok(!("h" in v) && !("piles" in v) && v.side.every((x) => typeof x === "number"));
        const seen = [];
        (function walk(x) {
          if (!x || typeof x !== "object") return;
          if (typeof x.id === "number" && typeof x.s === "string") seen.push(x.id);
          Object.values(x).forEach(walk);
        })(v);
        const ok = new Set([...s.h[p], ...s.center.flat()].map((c) => c.id));
        for (const id of seen) assert.ok(ok.has(id), "seat " + p + " sees card " + id);
        assert.equal(v.oppHand, s.h[1 - p].length);
        assert.equal(v.draw, s.piles[p].length);
      }
      const p = k % 2;
      const a = E.legal(s, p).length ? E.trainingBot(s, p) : null;
      if (a) E.trainingApply(s, p, a);
      else if (!E.legal(s, 1 - p).length && s.stuck) break;
    }
  }
});

/* ---------------- turn mode and Coach Max ---------------- */
test("turn mode (Coach Max): players alternate; wait when only the other can play; races end", () => {
  const s = table({ hands: ["9♣", "6♥"], center: ["5♣", "K♦"], side: ["8♠ 2♠", "8♦ 2♦"], piles: [0, 0] });
  s.alt = true;
  s.actor = 0;
  assert.deepEqual(E.legal(s, 1), [], "not your turn");
  assert.deepEqual(E.legal(s, 0), [{ type: "wait" }]);
  assert.ok(E.trainingApply(s, 0, { type: "wait" }));
  assert.equal(s.actor, 1);
  assert.ok(E.trainingApply(s, 1, play("6♥", 0)));
  assert.equal(s.phase, "end");
  let ends = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const t = E.trainingCreate("speed", 2, seed);
    t.alt = true;
    t.actor = 0;
    t.ai = [{ level: "rollout" }, { level: "rollout" }];
    for (let k = 0; k < 5000 && t.phase !== "end"; k++) assert.ok(E.trainingApply(t, t.actor, E.trainingBot(t, t.actor)));
    if (t.phase === "end") ends++;
    invariants(t);
  }
  assert.equal(ends, 200);
});
test("Coach Max: lessons are legal and the answer is what Max recommends; drills; review plugin", () => {
  globalThis.CUGames = CUGames;
  const CL = require(path.join(ROOT, "coach-lessons.js"));
  const xs = CL.exercises.speed;
  assert.ok(xs.length >= 4);
  for (const x of xs) {
    const s = x.build();
    assert.equal(s.actor, 0, x.title);
    assert.ok(x.options.every((o) => CL.legalOption(s, o)), x.title + ": every option is a legal move");
    assert.ok(CL.checkLesson("speed", x, x.good, s), x.title + ": answer legal");
    const rec = M.coach.recommend(E.view(s, 0));
    assert.deepEqual(rec, CL.legalOption(s, x.options[x.good]), x.title + ": Max recommends the answer");
    assert.ok(M.coach.why(E.view(s, 0), rec).length > 20);
  }
  const ds = M.coach.drills({ option: (label, type, c = null, extra = {}) => ({ label, type, card: c, ...extra }) });
  assert.ok(ds.length >= 2 && ds.every((d) => d.tag === "speed-chains"));
  assert.equal(M.analyzer.score({ phase: "end", winners: [0] }, 0), 1);
  assert.equal(M.analyzer.score({ phase: "end", winners: [] }, 0), 0.5);
  assert.equal(M.analyzer.tag({}), "speed-chains");
  const s = E.trainingCreate("speed", 2, 3);
  M.analyzer.scrub(s, 1);
  assert.ok(s.alt && s.actor === 1);
  const v = E.view(s, 1);
  const a = v.legal.find((x) => x.type === "play");
  if (a) assert.match(M.coach.label(a, v, false), / on the (left|right) pile$/);
});
test("registry entry: two players, real time, rules, achievements and Coach tags", () => {
  const g = CUGames.get("speed");
  assert.equal(g.players.min, 2);
  assert.equal(g.players.max, 2);
  assert.ok(g.realtime);
  assert.ok(g.rules.length >= 6);
  assert.deepEqual(g.ach.extra.map((x) => x.metric).sort(), ["speedCards", "speedRout"]);
  assert.deepEqual(g.coach.tags, ["speed-chains"]);
});

// Card Universe 7.0 — re-solves every puzzle in puzzle-bank.js from scratch and checks it.
// Usage: node dev/puzzles/verify.cjs [bank file]
// Checks per puzzle: the position is legal (no duplicate or missing cards), the player can force the goal,
// the stored counts of winning / all first moves match, not every first move wins, the search fits the
// phone budget, every recorded move is legal, each player move keeps the win, each opponent move is the
// reply the page itself will choose, and the line reaches the goal. Coach Max's texts are built for every
// position on the line (hints, explanations, failure notes) so a broken text never ships.
const path = require("path");
const L = require("./lib.cjs");
const { S } = L;
global.CUCoachBeginner = require(path.join(L.ROOT, "coach-beginner.js"));
const C = require(path.join(L.ROOT, "puzzle-coach.js"));
const file = process.argv[2] || path.join(L.ROOT, "puzzle-bank.js");
const B = require(file);

const errors = [];
let count = 0,
  maxNodes = 0,
  maxMs = 0;
const seen = new Set();
const fail = (where, msg) => errors.push(where + ": " + msg);

if (B.start !== L.START) fail("bank", "start " + B.start + " != " + L.START);
const last = L.addDays(B.start, B.days.length - 1);
if (last < L.addDays(L.LAUNCH, 400)) fail("bank", "ends " + last + ", needs 400 days after " + L.LAUNCH);

B.days.forEach((day, i) => {
  const date = L.addDays(B.start, i);
  if (!Array.isArray(day) || day.length !== 4) return fail(date, "needs four puzzles");
  day.forEach((p, level) => {
    const where = date + " " + L.LEVELS[level] + " " + p.g;
    count++;
    try {
      if (p.g !== L.gameFor(i, level)) fail(where, "game rotation");
      const sig = JSON.stringify({ ...p, line: undefined, w: undefined, n: undefined });
      if (seen.has(sig)) fail(where, "duplicate position");
      seen.add(sig);
      const s0 = S.build(p);
      const ids = [...s0.h.flat(), ...s0.deck, ...s0.discard, ...(s0.pairs || []).map((x) => x.a)].map((c) => c.id);
      if (new Set(ids).size !== ids.length) fail(where, "duplicate card");
      if (p.g === "durak" && ids.length !== 36) fail(where, "durak needs the 36-card deck");
      const t0 = Date.now(),
        sol = S.Solver(p),
        list = sol.moves(s0),
        ms = Date.now() - t0;
      maxMs = Math.max(maxMs, ms);
      maxNodes = Math.max(maxNodes, sol.size);
      if (!sol.wins(s0)) fail(where, "not solvable");
      const w = list.filter((x) => x.win).length;
      if (w !== p.w || list.length !== p.n) fail(where, "first-move counts " + w + "/" + list.length + " vs " + p.w + "/" + p.n);
      if (w === list.length) fail(where, "every first move wins");
      if (sol.size > L.NODE_CAP) fail(where, "too big for phones: " + sol.size);
      if (p.g === "spades") {
        const k = p.h[0].split(" ").length;
        if (!(p.need >= Math.ceil(k / 2) && p.need <= k)) fail(where, "trick goal " + p.need);
        const harder = S.Solver({ ...p, need: p.need + 1 });
        if (p.need < k && harder.wins(S.build({ ...p, need: p.need + 1 }))) fail(where, "goal is not the best possible");
      }
      C.hints(p, s0, sol);
      for (const x of list) if (!x.win) C.failure(p, s0, x.a, sol);
      let s = s0;
      for (const mc of p.line) {
        if (s.phase === "end") {
          fail(where, "line continues after the end");
          break;
        }
        const a = S.findMove(s, mc);
        if (!a) {
          fail(where, "illegal line move " + mc);
          break;
        }
        if (S.mine(p, s)) {
          if (!sol.wins(S.play(s, a))) fail(where, "line move loses: " + mc);
          C.hints(p, s, sol, a);
        } else if (!S.same(sol.reply(s).a, a)) fail(where, "opponent move " + mc + " is not the page's reply");
        s = S.play(s, a);
      }
      if (s.phase !== "end" && !(p.g === "spades" && S.team(s) >= p.need)) fail(where, "line stops early");
      if (!S.success(p, s) && !(p.g === "spades" && S.team(s) >= p.need)) fail(where, "line misses the goal");
      C.solution(p, sol);
    } catch (e) {
      fail(where, e.stack || e.message);
    }
  });
});
console.log("puzzles", count, "days", B.days.length, "until", last, "max positions", maxNodes, "max ms", maxMs);
if (errors.length) {
  console.log(errors.length + " problems:\n" + errors.slice(0, 30).join("\n"));
  process.exit(1);
}
console.log("bank OK");

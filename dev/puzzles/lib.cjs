// Shared helpers for the daily puzzle generator, the bank verification and the tests.
const path = require("path");
const ROOT = path.join(__dirname, "..", "..");
const S = require(path.join(ROOT, "puzzle-solver.js"));

const LEVELS = ["beginner", "intermediate", "advanced", "expert"];
const GAMES = ["durak", "eights", "spades"];
// The bank starts 30 days before launch so the history calendar is full on day one.
const START = "2026-11-21";
const LAUNCH = "2026-12-21";
const DAYS = 431; // 2026-11-21 … 2028-01-25: launch day plus 400 days, and the 30 days before launch
// A position is accepted only if the browser can solve it instantly: at most this many positions searched.
const NODE_CAP = 12000;

function addDays(date, n) {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
// Same game rotation in the generator and the page: each level cycles through the three games.
const gameFor = (dayIndex, level) => GAMES[(dayIndex + level) % 3];

// Deterministic random numbers (mulberry32) seeded by a string.
function rng(text) {
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let x = h >>> 0;
  return () => {
    x = (x + 0x6d2b79f5) >>> 0;
    let t = Math.imul(x ^ (x >>> 15), x | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Solve a puzzle record and return everything the bank and the checks need.
function analyse(p) {
  const s0 = S.build(p),
    sol = S.Solver(p, { limit: NODE_CAP * 4 });
  const list = sol.moves(s0);
  const w = list.filter((x) => x.win).length;
  const out = { s0, sol, list, w, n: list.length, nodes: sol.size, root: sol.wins(s0) };
  return out;
}

module.exports = { ROOT, S, LEVELS, GAMES, START, LAUNCH, DAYS, NODE_CAP, addDays, gameFor, rng, analyse };

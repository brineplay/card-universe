// Card Universe 7.0 — daily puzzle bank generator.
// Usage: node dev/puzzles/generate.cjs [--days N] [--out file]
// Deterministic: the same code always writes the same puzzle-bank.js. Every puzzle is a real engine position
// proven by the exact solver: the player can force the goal, not every first move works, and the recorded
// line is the shortest win against the opponents' best defence (the same reply policy the page uses).
const fs = require("fs");
const path = require("path");
const L = require("./lib.cjs");
const { S } = L;

const args = process.argv.slice(2);
const opt = (name, d) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : d;
};
const DAYS = Number(opt("--days", L.DAYS));
const OUT = opt("--out", path.join(L.ROOT, "puzzle-bank.js"));

const RANK36 = "6789TJQKA",
  RANK52 = "23456789TJQKA",
  SUITS = "SHDC";
function deck(ranks) {
  const out = [];
  for (const s of SUITS) for (const r of ranks) out.push(r + s);
  return out;
}
function shuffle(a, rnd) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const pick = (list, rnd) => list[Math.floor(rnd() * list.length)];
const sortHand = (h) =>
  h
    .map(S.card)
    .sort((a, b) => S.SUITS.indexOf(a.s) - S.SUITS.indexOf(b.s) || a.v - b.v)
    .map(S.code)
    .join(" ");

// Hand sizes and stock sizes grow with the level.
const SIZE = {
  durak: [
    [[2, 3], [2, 3]],
    [[3, 4], [3, 4]],
    [[4], [4, 5]],
    [[5], [4, 5]],
  ],
  eights: [
    [[2, 3], [2, 3], [0]],
    [[3, 4], [3, 4], [0, 1]],
    [[4, 5], [4, 5], [1, 2]],
    [[5, 6], [5, 6], [2, 3]],
  ],
  spades: [2, 3, 4, 5],
};

function candidate(game, level, rnd) {
  if (game === "durak") {
    const d = shuffle(deck(RANK36), rnd),
      [a, b] = SIZE.durak[level];
    const k0 = pick(a, rnd),
      k1 = pick(b, rnd),
      defend = rnd() < 0.3;
    const p = { g: "durak", tr: pick(SUITS, rnd), h: [sortHand(d.slice(0, k0)), sortHand(d.slice(k0, k0 + k1))] };
    if (defend) p.at = d[k0 + k1];
    return p;
  }
  if (game === "eights") {
    const d = shuffle(deck(RANK52), rnd),
      [a, b, st] = SIZE.eights[level];
    const k0 = pick(a, rnd),
      k1 = pick(b, rnd),
      n = pick(st, rnd);
    const top = d[k0 + k1];
    const p = { g: "eights", h: [sortHand(d.slice(0, k0)), sortHand(d.slice(k0, k0 + k1))], top };
    if (top[0] === "8") p.act = pick(SUITS, rnd);
    if (n) p.st = d.slice(k0 + k1 + 1, k0 + k1 + 1 + n);
    return p;
  }
  const d = shuffle(deck(RANK52), rnd),
    k = SIZE.spades[level];
  return { g: "spades", h: [0, 1, 2, 3].map((i) => sortHand(d.slice(i * k, i * k + k))), br: rnd() < 0.5, need: 0 };
}

// Most tricks the partnership can force (spades), or null when the search is too big.
function bestNeed(p) {
  const k = p.h[0].split(" ").length;
  for (let need = k; need >= 1; need--) {
    const q = { ...p, need },
      sol = S.Solver(q, { limit: L.NODE_CAP * 4 });
    if (sol.wins(S.build(q))) return need;
  }
  return 0;
}

// Proof plus the numbers the level rules look at.
function study(p) {
  let a;
  try {
    a = L.analyse(p);
  } catch (e) {
    return null; // too big for a phone
  }
  if (!a.root || a.nodes > L.NODE_CAP || a.n < 2 || a.w === a.n) return null;
  const nat = a.sol.natural(a.s0),
    natural = a.list.find((x) => S.same(x.a, nat));
  const line = a.sol.fastest(a.s0);
  if (!line) return null;
  let s = a.s0,
    mine = 0,
    critical = 0,
    narrow = 0;
  for (const step of line) {
    if (S.mine(p, s)) {
      mine++;
      const list = a.sol.moves(s),
        good = list.filter((x) => x.win).length;
      if (good < list.length) critical++;
      if (good === 1 && list.length > 1) narrow++;
    }
    s = S.play(s, step.a);
  }
  if (!S.success(p, s)) throw Error("line does not reach the goal");
  if (a.sol.size > L.NODE_CAP) return null;
  return { a, line, mine, critical, narrow, naturalLoses: !!natural && !natural.win };
}

function accept(level, x) {
  const { a, mine, critical, narrow, naturalLoses } = x;
  if (level === 0) return a.w * 2 <= a.n && mine <= 3 && critical >= 1;
  if (level === 1) return a.w * 2 <= a.n && mine >= 2 && mine <= 5 && (naturalLoses || critical >= 2);
  if (level === 2) return naturalLoses && a.w <= 2 && critical >= 2 && mine >= 3;
  return naturalLoses && a.w === 1 && critical >= 2 && narrow >= 2 && mine >= 4 && a.n >= 3;
}

function encodeLine(p, s, line) {
  const out = [];
  for (const step of line) {
    out.push(S.moveCode(s, step.a));
    s = S.play(s, step.a);
  }
  return out;
}

function make(date, level, used) {
  const game = L.gameFor(dayIndex(date), level);
  const rnd = L.rng("cu-puzzle:" + date + ":" + level);
  for (let tries = 0; tries < 60000; tries++) {
    const p = candidate(game, level, rnd);
    if (game === "spades") {
      try {
        p.need = bestNeed(p);
      } catch (e) {
        continue;
      }
      if (p.need < Math.ceil(SIZE.spades[level] / 2)) continue;
    }
    const sig = JSON.stringify(p);
    if (used.has(sig)) continue;
    let x = null;
    try {
      x = study(p);
    } catch (e) {
      if (!/node limit/.test(e.message)) throw e;
    }
    if (!x || !accept(level, x)) continue;
    used.add(sig);
    return { ...p, line: encodeLine(p, x.a.s0, x.line), w: x.a.w, n: x.a.n, tries };
  }
  throw Error("No puzzle found for " + date + " level " + level);
}
const dayIndex = (date) => Math.round((Date.parse(date) - Date.parse(L.START)) / 86400000);

if (require.main === module) {
  const used = new Set(),
    days = [],
    t0 = Date.now();
  const stats = {};
  for (let i = 0; i < DAYS; i++) {
    const date = L.addDays(L.START, i),
      day = [];
    for (let level = 0; level < 4; level++) {
      const p = make(date, level, used);
      const k = p.g + level;
      stats[k] = stats[k] || { n: 0, tries: 0 };
      stats[k].n++;
      stats[k].tries += p.tries;
      delete p.tries;
      day.push(p);
    }
    days.push(day);
    if (i % 25 === 0) process.stderr.write(date + " " + ((Date.now() - t0) / 1000).toFixed(1) + "s\n");
  }
  const body =
    "/* Card Universe 7.0 — daily puzzle bank. Generated by dev/puzzles/generate.cjs; do not edit by hand.\n" +
    "   Checked by dev/puzzles/verify.cjs. One entry per UTC day from `start`, four levels per day. */\n" +
    "(function(root){root.CUPuzzleBank={v:1,start:" + JSON.stringify(L.START) + ",days:[\n" +
    days.map((d) => JSON.stringify(d)).join(",\n") +
    "\n]};if(typeof module!=='undefined')module.exports=root.CUPuzzleBank})(typeof window==='undefined'?globalThis:window);\n";
  fs.writeFileSync(OUT, body);
  console.log("wrote", OUT, days.length, "days", (body.length / 1024).toFixed(1) + " KB", ((Date.now() - t0) / 1000).toFixed(1) + "s");
  for (const [k, v] of Object.entries(stats)) console.log(k, "puzzles", v.n, "avg candidates", (v.tries / v.n).toFixed(1));
}

module.exports = { candidate, study, accept, make, bestNeed, dayIndex };

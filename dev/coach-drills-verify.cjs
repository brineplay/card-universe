// Engine verification of Coach Max practice drills (coach-drills.js).
// Usage: node dev/coach-drills-verify.cjs [--verbose]   (also run from dev/engine-check.js and dev/coach-academy.test.cjs)
// For every drill:
//   1. the position builds the same way twice, every option names cards that are really in the hand, and options differ;
//   2. the answer is legal in PartyEngine (same check as the lessons: CUCoachLessons.checkLesson);
//   3. the answer is at least as good as every other legal option:
//      - "exact": full search of the rest of the deal (seat 0 picks its best move, other seats any legal move with
//        equal chance), on small positions with an empty draw pile;
//      - "rollout": many seeded playouts with the engine bots; the cards the player cannot see (other hands and
//        the draw pile, except cards the drill marks as known) are shuffled for every playout, the same way for
//        every option, so options are compared on identical deals;
//      - when only the answer is legal among the options, the rules alone prove it ("rule").
//      The answer must also be strictly better than at least one other legal option, so the lesson is real.
"use strict";
const fs = require("fs"), vm = require("vm"), path = require("path");
const ROOT = path.join(__dirname, "..");
function load(root = ROOT, files = ["poker-engine.js", "party-engine.js", "coach-lessons.js", "coach-beginner.js", "coach-mastery.js", "coach-drills.js"]) {
  const ctx = { console, Math, JSON, Date, crypto: require("crypto").webcrypto };
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), ctx, { filename: f });
  return ctx;
}
const clone = (x) => JSON.parse(JSON.stringify(x));
const eq = (a, b) => !!a && !!b && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => a[k] === b[k]);
const TEAM = { spades: [0, 2] };
function value(s) {
  const mine = TEAM[s.id] || [0];
  const win = (s.winners || []).some((w) => mine.includes(w)) ? 1 : 0;
  let metric = 0;
  if (s.id === "hearts") metric = -s.points[0];
  else if (s.id === "spades") metric = s.points[0] + s.points[2];
  else if (s.id === "thousand") metric = s.points[0] - Math.max(...s.points.slice(1));
  return { win, metric };
}
const score = (v) => v.win * 1000 + v.metric;
function rng(seed) {
  let x = seed >>> 0;
  return () => { x = (x + 0x6d2b79f5) >>> 0; let t = Math.imul(x ^ (x >>> 15), x | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// Exact: search of the whole rest of the deal. Seat 0 always picks its best move; the other seats either play
// their best replies against the player ("min") or any legal move with equal chance ("avg").
function exact(E, s, mode, limit = 600000) {
  let nodes = 0;
  const memo = new Map();
  const key = (st) => JSON.stringify(st, (k, v) => (k === "rev" || k === "last" || k === "lastPlayer" || k === "trainingRng" || k === "lastTrick" ? undefined : v));
  const rec = (st) => {
    if (st.phase === "end") return score(value(st));
    const k = key(st);
    if (memo.has(k)) return memo.get(k);
    if (++nodes > limit) throw Error("search limit");
    const p = st.actor, acts = E.legal(st, p);
    if (!acts.length) throw Error("no legal move for seat " + p);
    const vals = acts.map((a) => { const t = clone(st); t.trainingRng = 12345; if (!E.trainingApply(t, p, a)) throw Error("apply failed"); return rec(t); });
    const mine = p === 0 || (TEAM[st.id] || []).includes(p) && mode === "min";
    const v = mine ? Math.max(...vals) : mode === "min" ? Math.min(...vals) : vals.reduce((a, b) => a + b, 0) / vals.length;
    memo.set(k, v);
    return v;
  };
  return { value: rec, nodes: () => nodes };
}
// Spades bid check: count the cards that win for sure (Aces, plus the next spades below an Ace of spades held).
function sureTricks(hand) {
  let n = hand.filter((c) => c.r === "A").length;
  const sp = new Set(hand.filter((c) => c.s === "♠").map((c) => c.r));
  for (const r of ["K", "Q", "J"]) { if (sp.has("A") && [..."KQJ".slice(0, "KQJ".indexOf(r))].every((x) => sp.has(x)) && sp.has(r)) n++; else break; }
  return n;
}
// Shuffle every card the player cannot see, keeping hand sizes (and known cards in place).
function determinize(s, r, known) {
  const keep = new Set((known || []).map((k) => k.id));
  const trumpId = s.kind === "durak" && s.trumpCard ? s.trumpCard.id : null;
  const slots = [];
  for (let p = 1; p < s.n; p++) s.h[p].forEach((c, i) => { if (!keep.has(c.id)) slots.push([s.h[p], i]); });
  s.deck.forEach((c, i) => { if (c.id !== trumpId) slots.push([s.deck, i]); });
  const cards = slots.map(([a, i]) => a[i]);
  for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
  slots.forEach(([a, i], k) => (a[i] = cards[k]));
}
function rollouts(E, s0, actions, known, n = 240) {
  const sum = actions.map(() => 0);
  for (let k = 0; k < n; k++) {
    actions.forEach((a, i) => {
      const s = clone(s0);
      determinize(s, rng(9001 + k * 7919), known);
      s.trainingRng = (77 + k * 2654435761) >>> 0;
      if (!E.trainingApply(s, 0, a)) throw Error("apply failed");
      let g = 0;
      while (s.phase !== "end" && g++ < 4000) {
        const p = s.actor, b = E.trainingBot(s, p) || E.legal(s, p)[0];
        if (!b || !E.trainingApply(s, p, b)) throw Error("stuck at rev " + s.rev);
      }
      sum[i] += value(s).win;
    });
  }
  return sum.map((x) => x / n);
}
function verify(ctx, d, opts = {}) {
  const E = ctx.PartyEngine, L = ctx.CUCoachLessons, M = ctx.CUMastery;
  const out = { id: d.id, tag: d.tag, game: d.game, ok: true, problems: [], mode: d.check };
  const fail = (m) => { out.ok = false; out.problems.push(m); };
  if (!M.TAGS[d.tag]) fail("unknown tag " + d.tag);
  if (!L.entries[d.game]) fail("unknown game " + d.game);
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(d.id)) fail("id not storable by CUMastery.lessonDone");
  for (const k of ["ask", "explain"]) if (!d[k] || d[k].length > 260) fail("text " + k + " missing or too long");
  let s;
  try { s = d.build(); } catch (e) { fail("build: " + e.message); return out; }
  if (JSON.stringify(d.build()) !== JSON.stringify(s)) fail("build is not deterministic");
  if (s.actor !== 0) fail("not the player's turn");
  const acts = d.options.map((o) => L.cardAction(s, o));
  d.options.forEach((o, i) => { if (o.card && !acts[i]) fail("option " + i + " card not in hand"); });
  for (let i = 0; i < acts.length; i++) for (let j = i + 1; j < acts.length; j++) if (acts[i] && eq(acts[i], acts[j])) fail("options " + i + " and " + j + " are the same move");
  if (!L.checkLesson(d.game, d, d.good, s)) { fail("answer is not legal"); return out; }
  const legalIdx = d.options.map((o, i) => (L.legalOption(s, o) ? i : -1)).filter((i) => i >= 0);
  out.legal = legalIdx.length;
  if (legalIdx.length === 1) { out.mode = "rule"; return out; }
  const others = legalIdx.filter((i) => i !== d.good);
  try {
    if (d.check === "exact") {
      if (s.deck.length) fail("exact drills need an empty draw pile");
      out.values = {};
      let strict = false;
      for (const mode of ["min", "avg"]) {
        const X = exact(E, s, mode), vals = {};
        for (const i of legalIdx) { const t = clone(s); t.trainingRng = 12345; E.trainingApply(t, 0, L.legalOption(s, d.options[i])); vals[i] = +X.value(t).toFixed(2); }
        out.values[mode] = vals;
        out.nodes = (out.nodes || 0) + X.nodes();
        if (others.some((i) => vals[i] > vals[d.good] + 1e-9)) fail("another option scores higher against " + mode + " replies " + JSON.stringify(vals));
        if (others.some((i) => vals[i] < vals[d.good] - 1e-9)) strict = true;
      }
      if (!strict) fail("answer is not better than any other option " + JSON.stringify(out.values));
    } else if (d.check === "count") {
      const sure = sureTricks(s.h[0]), bid = d.options[d.good].bid;
      out.values = { sure, bid };
      if (sure !== bid) fail("answer bid " + bid + " but the hand has " + sure + " sure winners");
      if (others.some((i) => Math.abs(d.options[i].bid - sure) < 2)) fail("a wrong option is too close to the right bid");
    } else {
      const known = (d.known || []).map(([p, q]) => s.h[p].find((c) => Object.entries(q).every(([k, v]) => c[k] === v)));
      if (known.some((c) => !c)) fail("known card missing");
      const rates = rollouts(E, s, legalIdx.map((i) => L.legalOption(s, d.options[i])), known, opts.n || 600);
      const vals = Object.fromEntries(legalIdx.map((i, k) => [i, +rates[k].toFixed(3)]));
      out.values = vals;
      const g = vals[d.good];
      if (others.some((i) => vals[i] > g + 0.02)) fail("another option wins more often " + JSON.stringify(vals));
      if (!others.some((i) => vals[i] < g - 0.02)) fail("answer does not win clearly more often than any other option " + JSON.stringify(vals));
    }
  } catch (e) { fail(d.check + ": " + e.message); }
  return out;
}
function verifyAll(ctx = load(), opts = {}) {
  const D = ctx.CUCoachDrills;
  return D.drills.map((d) => verify(ctx, d, opts));
}
module.exports = { load, verify, verifyAll, value, determinize, sureTricks };
if (require.main === module) {
  const t = Date.now(), ctx = load(), res = verifyAll(ctx, { n: +process.env.N || 600 });
  const verbose = process.argv.includes("--verbose");
  for (const r of res) if (verbose || !r.ok) console.log((r.ok ? "ok  " : "BAD ") + r.id.padEnd(20) + " " + r.mode.padEnd(7) + " " + JSON.stringify(r.values || {}) + (r.ok ? "" : "  " + r.problems.join("; ")));
  const tags = Object.keys(ctx.CUMastery.TAGS), count = Object.fromEntries(tags.map((k) => [k, res.filter((r) => r.tag === k && r.ok).length]));
  const thin = tags.filter((k) => count[k] < 2);
  const modes = res.reduce((m, r) => ((m[r.mode] = (m[r.mode] || 0) + 1), m), {});
  console.log("drills", res.length, "verified", res.filter((r) => r.ok).length, "modes", JSON.stringify(modes), "tags with <2 drills", thin.length ? thin.join(",") : "none", ((Date.now() - t) / 1000).toFixed(1) + "s");
  process.exitCode = res.every((r) => r.ok) && !thin.length ? 0 : 1;
}

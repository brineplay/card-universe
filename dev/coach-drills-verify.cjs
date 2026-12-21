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
//   Drills for games with their own engines (d.kind):
//      - "solitaire": every option is a legal Klondike move (rules written here), the position has 52 cards, the
//        post-match review's Solitaire checks call the answer best and every other option a mistake of the drill's skill;
//      - "poker": a real CUPokerEngine table is built (pot and bet must match the text, every option is legal and
//        its label names the real amount); pot odds: call only if the hand wins clearly more often than the price
//        (chips to add / pot after calling), fold only if clearly less; value bets: bet or raise with a hand that
//        wins at least 75% against an unknown hand; exchanges: the answer wins clearly more showdowns.
"use strict";
const fs = require("fs"), vm = require("vm"), path = require("path");
const ROOT = path.join(__dirname, "..");
// 7.2 game modules (games-meta.js registry: bots.js + every engine file) load right after party-engine.js.
const GAME_FILES = ["games-meta.js", ...require(path.join(ROOT, "games-meta.js")).files("engine")];
function load(root = ROOT, files = ["poker-engine.js", "party-engine.js", ...GAME_FILES, "coach-lessons.js", "coach-beginner.js", "coach-mastery.js", "coach-drills.js"]) {
  const ctx = { console, Math, JSON, Date, crypto: require("crypto").webcrypto };
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  // Pages that load party-engine.js also load the registry and the game modules (party.html, tutorial.html).
  const at = files.indexOf("party-engine.js");
  if (at >= 0 && !files.some((f) => GAME_FILES.includes(f))) files = [...files.slice(0, at + 1), ...GAME_FILES, ...files.slice(at + 1)];
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), ctx, { filename: f });
  return ctx;
}
const clone = (x) => JSON.parse(JSON.stringify(x));
const eq = (a, b) => !!a && !!b && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => a[k] === b[k]);
const TEAM = { spades: [0, 2], bridge: [0, 2] };
function value(s) {
  const mine = TEAM[s.id] || [0];
  const win = (s.winners || []).some((w) => mine.includes(w)) ? 1 : 0;
  let metric = 0;
  if (s.id === "hearts") metric = -s.points[0];
  else if (s.id === "spades") metric = s.points[0] + s.points[2];
  else if (s.id === "thousand") metric = s.points[0] - Math.max(...s.points.slice(1));
  else if (s.id === "cribbage" && s.handPts) metric = s.handPts[0] - s.handPts[1];
  else if (s.id === "gin" && s.result && s.result.winner !== null && s.result.winner !== undefined) metric = s.result.winner === 0 ? s.result.points : -s.result.points;
  else if (s.id === "bridge") metric = s.totals[0] - s.totals[1];
  // partnership modules (Euchre, Pinochle): the hand result's team points, seat 0's team first
  else if (s.result && Array.isArray(s.result.points) && s.result.points.length === 2) metric = s.result.points[0] - s.result.points[1];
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
  // cards face up on the table stay put: Durak's trump under the deck, Euchre's turned card on the kitty
  const trumpId = s.kind === "durak" && s.trumpCard ? s.trumpCard.id : s.kind === "euchre" && s.up ? s.up.id : null;
  const slots = [];
  for (let p = 1; p < s.n; p++) s.h[p].forEach((c, i) => { if (!keep.has(c.id)) slots.push([s.h[p], i]); });
  s.deck.forEach((c, i) => { if (c.id !== trumpId) slots.push([s.deck, i]); });
  const cards = slots.map(([a, i]) => a[i]);
  for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
  slots.forEach(([a, i], k) => (a[i] = cards[k]));
}
// measure "points": average points margin of the deal (value().metric) instead of the share of deals won.
function rollouts(E, s0, actions, known, n = 240, measure = "win") {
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
      sum[i] += measure === "points" ? value(s).metric : value(s).win;
    });
  }
  return sum.map((x) => x / n);
}
// ---------- drills for games with their own engines (Klondike Solitaire, Poker) ----------
const SU = ["♠", "♥", "♦", "♣"], SOL_R = ["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const solCard = (code) => ({ s: code.slice(-1), v: SOL_R.indexOf(code.slice(0, -1)) });
const red = (c) => c.s === "♥" || c.s === "♦";
// The drill's compact position as solitaire.js keeps it (hidden cards are anonymous: only their number matters).
function solPos(p) {
  const hidden = () => ({ s: "?", v: 0, up: false });
  return {
    cols: p.cols.map(([d, ...u]) => [...Array.from({ length: d }, hidden), ...u.map((c) => ({ ...solCard(c), up: true }))]),
    waste: Array.from({ length: p.wn }, (_, i) => (i === p.wn - 1 && p.w ? { ...solCard(p.w), up: true } : { s: "?", v: 0, up: true })),
    stock: Array.from({ length: p.st }, hidden),
    found: p.f.map((n, i) => Array.from({ length: n }, (_, k) => ({ s: SU[i], v: k + 1, up: true }))),
  };
}
// Klondike rules, written independently of solitaire.js and the analyser.
function solLegal(p, m) {
  const top = (col) => (col.length > 1 ? solCard(col.at(-1)) : null);
  const card = (from) => {
    if (from.type === "waste") return p.w ? [solCard(p.w)] : null;
    const col = p.cols[from.i], k = from.j - col[0];
    return col && k >= 0 && k < col.length - 1 ? col.slice(1 + k).map(solCard) : null;
  };
  if (m.type === "draw") return p.st > 0;
  const run = card(m.from);
  if (!run) return false;
  for (let i = 1; i < run.length; i++) if (red(run[i]) === red(run[i - 1]) || run[i].v !== run[i - 1].v - 1) return false;
  if (m.type === "found") return run.length === 1 && run[0].v === p.f[SU.indexOf(run[0].s)] + 1;
  if (m.type !== "col" || m.to === m.from.i || !p.cols[m.to]) return false;
  const dst = p.cols[m.to], t = top(dst);
  return t ? red(t) !== red(run[0]) && run[0].v === t.v - 1 : dst[0] === 0 && run[0].v === 13;
}
function verifySolitaire(ctx, d, out, fail) {
  const p = d.sol, A = ctx.CUCoachAnalyzer;
  const seen = [...p.cols.flatMap((c) => c.slice(1)), ...(p.w ? [p.w] : [])];
  if (new Set(seen).size !== seen.length) fail("a card appears twice");
  for (const c of seen) { const x = solCard(c); if (!SU.includes(x.s) || x.v < 1 || x.v > p.f[SU.indexOf(x.s)] && false) fail("bad card " + c); if (x.v <= p.f[SU.indexOf(x.s)]) fail(c + " is already on its home pile"); }
  const total = p.cols.reduce((n, c) => n + c[0] + c.length - 1, 0) + p.wn + p.st + p.f.reduce((a, b) => a + b, 0);
  if (total !== 52) fail("position has " + total + " cards, not 52");
  if (p.cols.length !== 7) fail("Klondike has 7 columns");
  d.options.forEach((o, i) => { if (!solLegal(p, o.move)) fail("option " + i + " is not a legal Klondike move"); });
  // Grade every option with the same checks as the post-match review of a Solitaire deal.
  A.begin("solitaire", { id: "drill-" + d.id });
  for (const o of d.options) A.noteSolitaire(solPos(p), o.move);
  const r = A.analyzeSync(A.end({ won: false }));
  out.values = Object.fromEntries(r.moves.map((m, i) => [i, m.g + (m.t ? ":" + m.t : "")]));
  if (r.moves[d.good]?.g !== "best") fail("the review would not call the answer the best move " + JSON.stringify(out.values));
  r.moves.forEach((m, i) => {
    if (i === d.good) return;
    if (!["inacc", "mist", "blun"].includes(m.g) || m.t !== d.tag) fail("option " + i + " is not a " + d.tag + " mistake in the review " + JSON.stringify(out.values));
  });
}
const pcard = (P, code) => P.card(code.slice(-1), code.slice(0, -1));
// A real two-player CUPokerEngine table at the drill's moment. seed shuffles the cards the player cannot see.
function pokerState(P, x, seed) {
  const s = P.create(x.variant, 2, 200, seed, false);
  const hero = x.hand.map((c) => pcard(P, c)), board = (x.board || []).map((c) => pcard(P, c));
  const used = new Set([...hero, ...board].map((c) => c.id));
  const rest = P.deck(seed).filter((c) => !used.has(c.id));
  Object.assign(s, { h: [hero, rest.splice(0, hero.length)], board, deck: rest, discard: [], dealer: 1, folded: [false, false], drawCount: [0, 0], drawn: [[], []], winners: [], rev: 20, pending: [0, 1], actor: 0 });
  if (x.phase === "draw") {
    Object.assign(s, { street: 1, phase: "draw", streetBet: [0, 0], toCall: 0, raises: 0, total: [x.pot / 2, x.pot / 2] });
  } else {
    const before = (x.pot - x.call) / 2;
    Object.assign(s, { street: x.street, phase: "bet", streetBet: [0, x.call], toCall: x.call, raises: x.call ? 1 : 0, total: [before, before + x.call] });
  }
  s.stacks = s.total.map((t) => 200 - t);
  return s;
}
// Share of the pot the hand wins against one unknown hand (ties count half), with the shared cards completed.
// Exact on the river, otherwise seeded sampling.
function equity(P, x, n = 6000) {
  const hero = x.hand.map((c) => pcard(P, c)), board = (x.board || []).map((c) => pcard(P, c));
  const used = new Set([...hero, ...board].map((c) => c.id));
  const unseen = P.deck(1).filter((c) => !used.has(c.id)).sort((a, b) => a.id - b.id);
  const k = x.variant === "holdem" ? 2 : 5, need = x.variant === "holdem" ? 5 - board.length : 0;
  const duel = (opp, b) => {
    const me = P.best(x.variant === "holdem" ? [...hero, ...b] : hero), them = P.best(x.variant === "holdem" ? [...opp, ...b] : opp);
    const c = P.compare(me, them);
    return c > 0 ? 1 : c === 0 ? 0.5 : 0;
  };
  let sum = 0, cnt = 0;
  if (k === 2 && !need) {
    for (let i = 0; i < unseen.length; i++) for (let j = i + 1; j < unseen.length; j++) { sum += duel([unseen[i], unseen[j]], board); cnt++; }
  } else {
    const r = rng(4242);
    for (let t = 0; t < n; t++) {
      const a = unseen.slice();
      for (let i = 0; i < k + need; i++) { const j = i + Math.floor(r() * (a.length - i)); [a[i], a[j]] = [a[j], a[i]]; }
      sum += duel(a.slice(0, k), [...board, ...a.slice(k, k + need)]); cnt++;
    }
  }
  return sum / cnt;
}
// Five-Card Draw exchange: the share of showdowns won after the exchange, against an unknown hand that then
// exchanges cards the way the table bots do. Every option is compared on the same shuffled deals.
function drawEquity(P, x, cards, n = 4000) {
  let sum = 0;
  for (let t = 0; t < n; t++) {
    const s = pokerState(P, x, 9001 + t * 7919);
    for (const c of cards) if (!P.apply(s, 0, { type: "replace", id: pcard(P, c).id })) throw Error("replace refused");
    if (cards.length < 3 && !P.apply(s, 0, { type: "doneDraw" })) throw Error("doneDraw refused");
    let g = 0;
    while (s.phase === "draw" && g++ < 10) P.apply(s, s.actor, P.botAction(s, s.actor));
    const c = P.compare(P.best(s.h[0]), P.best(s.h[1]));
    sum += c > 0 ? 1 : c === 0 ? 0.5 : 0;
  }
  return sum / n;
}
function verifyPoker(ctx, d, out, fail) {
  const P = ctx.CUPokerEngine, x = d.poker, M = ctx.CUMastery;
  if (!M.TAGS[d.tag].games.includes(d.game) || d.game !== (x.variant === "holdem" ? "poker-holdem" : "poker-draw")) fail("game does not match the skill or variant");
  const s = pokerState(P, x, 77);
  const cards = [...x.hand, ...(x.board || [])];
  if (new Set(cards).size !== cards.length) fail("a card appears twice");
  if (x.hand.length !== (x.variant === "holdem" ? 2 : 5)) fail("wrong number of cards in hand");
  const legal = P.legal(s, 0);
  const view = P.view(s, 0);
  if (view.pot !== x.pot || (x.phase !== "draw" && view.toCall !== x.call)) fail("pot or bet does not match the table " + view.pot + "/" + view.toCall);
  // Numbers the question names must be the table's numbers.
  const potText = d.ask.match(/pot is now (\d+)/), betText = d.ask.match(/bets (\d+) chips/);
  if (potText && +potText[1] !== view.pot) fail("the text says the pot is " + potText[1] + ", the table has " + view.pot);
  if (x.call && (!betText || +betText[1] !== view.toCall)) fail("the text must name the bet of " + view.toCall + " chips");
  if (!x.call && betText) fail("the text names a bet but there is none");
  // Every option is a legal move at this table and its label names the real amount.
  d.options.forEach((o, i) => {
    if (o.swap) {
      if (s.phase !== "draw" || o.swap.length > 3 || o.swap.some((c) => !x.hand.includes(c))) fail("option " + i + " is not a legal exchange");
      return;
    }
    const a = legal.find((l) => l.type === o.act);
    if (!a) return fail("option " + i + " (" + o.act + ") is not legal here");
    const num = +(o.label.match(/\d+/) || [0])[0];
    if ((a.amount || 0) !== num) fail("option " + i + " label says " + num + " but the table needs " + (a.amount || 0));
  });
  if (d.tag === "draw-choice") {
    const eq = d.options.map((o) => +drawEquity(P, x, o.swap).toFixed(3));
    out.values = Object.fromEntries(eq.map((v, i) => [i, v]));
    if (d.options.some((o, i) => i !== d.good && eq[i] > eq[d.good] - 0.04)) fail("the answer does not win clearly more showdowns " + JSON.stringify(out.values));
    return;
  }
  const eq = +equity(P, x).toFixed(3), price = x.call ? +(x.call / (x.pot + x.call)).toFixed(3) : 0, act = d.options[d.good].act;
  out.values = { equity: eq, price };
  if (d.tag === "pot-odds") {
    const want = eq >= price + 0.08 ? "call" : eq <= price - 0.08 ? "fold" : null;
    if (!want) fail("too close to call: equity " + eq + " vs price " + price);
    else if (act !== want) fail("pot odds say " + want + ", the drill says " + act);
    if (!d.options.some((o, i) => i !== d.good && ["call", "fold"].includes(o.act))) fail("no wrong option to compare");
    if (x.outs) {
      // The text counts the cards that complete the hand on the next card: check the count, and that those
      // cards alone already pay for the call.
      const hero = x.hand.map((c) => pcard(P, c)), board = x.board.map((c) => pcard(P, c)), used = new Set([...hero, ...board].map((c) => c.id));
      const unseen = P.deck(1).filter((c) => !used.has(c.id)), made = P.names.indexOf(x.outs.made);
      const n = unseen.filter((c) => P.best([...hero, ...board, c])[0] >= made).length;
      out.values.outs = n + "/" + unseen.length;
      if (made < 0 || n !== x.outs.n) fail("the text counts " + x.outs.n + " cards for a " + x.outs.made + ", the deck has " + n);
      if (act === "call" && n / unseen.length <= price) fail("the counted cards alone do not pay for the call");
    }
  } else if (d.tag === "value-bet") {
    if (act !== "raise") fail("a value-bet answer must bet or raise");
    if (eq < 0.75) fail("hand is not strong enough for a value bet: equity " + eq);
    if (!d.options.some((o) => ["fold", "check"].includes(o.act))) fail("no passive option to compare");
  } else fail("no check for skill " + d.tag);
}
function verifyOwn(ctx, d, out, fail) {
  if (!ctx.CUCoachAnalyzer) vm.runInContext(fs.readFileSync(path.join(ROOT, "coach-analyzer.js"), "utf8"), ctx, { filename: "coach-analyzer.js" });
  if (!ctx.CUMastery.TAGS[d.tag]?.games.includes(d.game)) fail("skill " + d.tag + " is not trained in " + d.game);
  if (d.options.length < 2 || d.good < 0 || d.good >= d.options.length) fail("needs at least 2 options and a valid answer");
  if (new Set(d.options.map((o) => o.label)).size !== d.options.length) fail("two options have the same label");
  const t = ctx.CUCoachDrills.table(d);
  if (!t || (d.kind === "poker" && !t.hand.length)) fail("nothing to show");
  try {
    if (d.kind === "solitaire") verifySolitaire(ctx, d, out, fail);
    else if (d.kind === "poker") verifyPoker(ctx, d, out, fail);
    else fail("unknown kind " + d.kind);
  } catch (e) { fail(d.kind + ": " + e.message); }
  return out;
}
function verify(ctx, d, opts = {}) {
  if (d.kind) {
    const out = { id: d.id, tag: d.tag, game: d.game, ok: true, problems: [], mode: d.kind };
    if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(d.id)) { out.ok = false; out.problems.push("id not storable by CUMastery.lessonDone"); }
    for (const k of ["ask", "explain"]) if (!d[k] || d[k].length > 260) { out.ok = false; out.problems.push("text " + k + " missing or too long"); }
    return verifyOwn(ctx, d, out, (m) => { out.ok = false; out.problems.push(m); });
  }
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
      const pts = d.measure === "points", eps = pts ? 0.5 : 0.02;
      const rates = rollouts(E, s, legalIdx.map((i) => L.legalOption(s, d.options[i])), known, opts.n || 600, pts ? "points" : "win");
      const vals = Object.fromEntries(legalIdx.map((i, k) => [i, +rates[k].toFixed(3)]));
      out.values = vals;
      if (pts) out.mode = "points";
      const g = vals[d.good];
      if (others.some((i) => vals[i] > g + eps)) fail("another option " + (pts ? "scores more points" : "wins more often") + " " + JSON.stringify(vals));
      if (!others.some((i) => vals[i] < g - eps)) fail("answer does not " + (pts ? "score clearly more" : "win clearly more often") + " than any other option " + JSON.stringify(vals));
    }
  } catch (e) { fail(d.check + ": " + e.message); }
  return out;
}
function verifyAll(ctx = load(), opts = {}) {
  const D = ctx.CUCoachDrills;
  return D.drills.map((d) => verify(ctx, d, opts));
}
module.exports = { load, verify, verifyAll, value, determinize, sureTricks, solLegal, solPos, pokerState, equity, drawEquity };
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

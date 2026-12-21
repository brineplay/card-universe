// Run: node --test dev/bots-classic.cjs        (BOTS_N=4 for a longer strength run; default 1)
// 7.2 smarter bots for the pre-7.2 games (party-games/classic-bots.js, CUBots.classic):
//   - every game, player count, level and persona plays legal moves to the end
//   - the new bots beat the old engine bots (normal) and search makes them stronger still (expert)
//   - casual < normal < expert
//   - fair play: a bot's choice never depends on where the hidden cards really are
//   - the page adapters (uno.html, games.js) give states the engine accepts
//   - adaptive level follows results; humans who time out still get the plain engine move; Arena untouched
"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict");
const fs = require("fs"),
  path = require("path");
const ROOT = path.join(__dirname, "..");
const E = require(path.join(ROOT, "party-engine.js"));
const B = require(path.join(ROOT, "party-games", "bots.js"));
const C = require(path.join(ROOT, "party-games", "classic-bots.js"));
const SCALE = +process.env.BOTS_N || 1;

function rng(seed) {
  let x = seed >>> 0;
  return () => {
    x = (x + 0x6d2b79f5) >>> 0;
    let t = Math.imul(x ^ (x >>> 15), x | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const GAMES = E.catalog.map((x) => x[0]).filter((id) => C.supports(id) && !E.module(id));
const seatsFor = (id) => [2, 3, 4, 5, 6].filter((n) => E.compatible(id, n));
const clone = (x) => JSON.parse(JSON.stringify(x));

// One match: `smart` seats use CUBots.classic at their s.ai level, the rest use the old engine bot.
function play(id, n, seed, smart, opts = {}) {
  const s = E.trainingCreate(id, n, seed);
  s.ai = Array.from({ length: n }, (_, i) => (smart.includes(i) ? { level: opts.level || "normal", persona: opts.persona || B.ORDER[(seed + i) % 4] } : null));
  const r = rng(seed * 7 + 1);
  let steps = 0;
  while (s.phase !== "end" && steps++ < 6000) {
    const p = s.actor;
    const a = smart.includes(p) ? C.act(E, s, p, { rand: r, budget: 1e9, worlds: opts.worlds || 10 }) : E.trainingBot(s, p);
    assert.ok(a, id + "/" + n + ": no move for seat " + p + " at rev " + s.rev);
    assert.ok(
      E.legal(s, p).some((x) => C.sameAction(x, a)),
      id + "/" + n + ": illegal move " + JSON.stringify(a),
    );
    assert.ok(E.trainingApply(s, p, a), id + ": engine refused " + JSON.stringify(a));
  }
  assert.equal(s.phase, "end", id + "/" + n + " did not finish");
  return s;
}
// Share of a match the seat won (a shared win counts in part, durak/devyatka/akulina: everyone but the loser wins).
function won(s, seat) {
  const w = s.winners || [];
  if (!w.includes(seat)) return 0;
  return s.kind === "durak" || ["nine", "akulina", "spades", "teams"].includes(s.id) ? 1 : 1 / w.length;
}
function rate(id, n, matches, level, seed0 = 1000) {
  let sum = 0;
  for (let g = 0; g < matches; g++) {
    const seat = g % n;
    const s = level === "old" ? play(id, n, seed0 + g, []) : play(id, n, seed0 + g, [seat], { level, worlds: 10 });
    sum += won(s, seat);
  }
  return sum / matches;
}

test("every classic game plays to the end at every level, persona and player count", () => {
  let matches = 0;
  for (const id of GAMES)
    for (const n of seatsFor(id))
      for (const level of B.LEVELS)
        for (let k = 0; k < (level === "expert" ? 1 : 2); k++) {
          const persona = B.ORDER[(k + n) % 4];
          play(id, n, 31 * n + k + level.length, Array.from({ length: n }, (_, i) => i), { level, persona, worlds: 3 });
          matches++;
        }
  assert.ok(matches > 300, "matches " + matches);
});

test("the new bots beat the old engine bots, and expert search beats normal", () => {
  // [game, players, matches, normal must beat old by, expert must beat old by]
  const cases = [
    ["durak-throw", 3, 400, 0.04, 0.1],
    ["durak-transfer", 3, 400, 0.04, 0.1],
    ["durak-throw", 2, 400, 0.06, 0.15],
    ["classic", 3, 400, 0.04, 0.03],
    ["mercy", 3, 400, 0.05, 0.05],
    ["101", 3, 400, 0.04, 0.04],
    ["fish", 3, 400, 0.03, 0.03],
    ["nine", 3, 400, 0.03, 0.1],
    ["cheat", 3, 200, 0.3, 0.3],
    ["president", 4, 400, 0.15, 0.2],
    ["hearts", 4, 400, 0.12, 0.15],
    ["spades", 4, 400, 0.08, 0.15],
    ["thousand", 3, 400, 0.15, 0.2],
    ["rummy", 3, 300, -0.03, 0.04],
  ];
  const report = [];
  for (const [id, n, m0, dn, dx] of cases) {
    const m = Math.round(m0 * SCALE);
    const old = rate(id, n, m, "old"),
      normal = rate(id, n, m, "normal"),
      expert = rate(id, n, Math.max(80, Math.round(m / (id === "classic" || id === "mercy" ? 2 : 4))), "expert");
    report.push(id + "/" + n + " old " + old.toFixed(2) + " normal " + normal.toFixed(2) + " expert " + expert.toFixed(2));
    assert.ok(normal >= old + dn, id + "/" + n + ": normal " + normal.toFixed(3) + " vs old " + old.toFixed(3));
    assert.ok(expert >= old + dx, id + "/" + n + ": expert " + expert.toFixed(3) + " vs old " + old.toFixed(3));
  }
  console.log(report.join("\n"));
});

test("casual is easier than normal, and normal is easier than expert", () => {
  for (const [id, n] of [
    ["durak-throw", 3],
    ["hearts", 4],
  ]) {
    const m = Math.round(240 * SCALE);
    const casual = rate(id, n, m, "casual", 5000),
      normal = rate(id, n, m, "normal", 5000),
      expert = rate(id, n, Math.round(m / 2), "expert", 5000);
    assert.ok(casual < normal, id + " casual " + casual + " normal " + normal);
    assert.ok(normal < expert, id + " normal " + normal + " expert " + expert);
  }
});

test("personas play differently but every one of them plays well", () => {
  const byPersona = {};
  for (const persona of B.ORDER) {
    let sum = 0;
    for (let g = 0; g < 160; g++) sum += won(play("durak-throw", 3, 9000 + g, [g % 3], { persona }), g % 3);
    byPersona[persona] = sum / 160;
  }
  const old = rate("durak-throw", 3, 160, "old", 9000);
  for (const p of B.ORDER) assert.ok(byPersona[p] > old, p + " " + byPersona[p] + " vs old " + old);
  // The same position, different personas: at least sometimes a different choice (styles are real).
  let differ = 0,
    total = 0;
  for (let g = 0; g < 60; g++) {
    const s = E.trainingCreate("classic", 3, 700 + g);
    const picks = B.ORDER.map((persona) => JSON.stringify(C.act(E, s, s.actor, { persona, level: "normal", rand: rng(g) })));
    total++;
    if (new Set(picks).size > 1) differ++;
  }
  assert.ok(differ > 0 && differ < total, "persona differences " + differ + "/" + total);
});

test("fair play: a bot's choice never depends on where the hidden cards are", () => {
  let checked = 0;
  for (const id of GAMES) {
    const n = seatsFor(id).includes(3) ? 3 : seatsFor(id)[0];
    for (let g = 0; g < 3; g++) {
      const s = E.trainingCreate(id, n, 400 + g);
      // play into the middle of the game
      for (let k = 0; k < 6 + g * 7 && s.phase !== "end"; k++) E.trainingApply(s, s.actor, E.trainingBot(s, s.actor));
      if (s.phase === "end") continue;
      const p = s.actor;
      // Same seat, same view, hidden cards re-dealt at random.
      const other = C.worlds(s, p, rng(99 + g));
      other.trainingRng = s.trainingRng;
      assert.deepEqual(E.view(other, p), E.view(s, p), id + ": the re-dealt world looks the same to the seat");
      for (const level of B.LEVELS) {
        s.ai = other.ai = Array.from({ length: n }, () => ({ level, persona: "steady" }));
        const a = C.act(E, s, p, { rand: rng(5 + g), budget: 1e9, worlds: 6 }),
          b = C.act(E, other, p, { rand: rng(5 + g), budget: 1e9, worlds: 6 });
        assert.deepEqual(a, b, id + "/" + level + ": choice changed with hidden cards");
        checked++;
      }
    }
  }
  assert.ok(checked > 150, "positions " + checked);
});

test("a determinised world keeps every card exactly once and the seat's own view", () => {
  for (const id of GAMES) {
    const n = seatsFor(id)[0];
    const s = E.trainingCreate(id, n, 77);
    for (let k = 0; k < 9 && s.phase !== "end"; k++) E.trainingApply(s, s.actor, E.trainingBot(s, s.actor));
    if (s.phase === "end") continue;
    const ids = (x) => {
      const out = [];
      (function walk(o) {
        if (Array.isArray(o)) o.forEach(walk);
        else if (o && typeof o === "object") {
          if (typeof o.id === "number" && ((o.r && o.s) || (o.c && o.t))) out.push(o.id);
          for (const k of Object.keys(o)) if (k !== "alt") walk(o[k]);
        }
      })(x);
      return [...new Set(out)].sort((a, b) => a - b);
    };
    const w = C.worlds(s, s.actor, rng(3));
    // Every card exactly once (a card shown in two places, like Cheat's last claim, stays one card).
    assert.deepEqual(ids(w), ids(clone(s)), id + ": same cards");
    assert.deepEqual(E.view(w, s.actor), E.view(s, s.actor), id + ": same view");
  }
});

test("uno.html and games.js adapters give states the engine plays", () => {
  // uno.html keeps the same card objects as the engine's UNO modes.
  for (const mode of ["classic", "mercy", "flip", "wild", "attack", "flex", "go", "junior", "party", "teams", "chaos"]) {
    const n = mode === "teams" ? 4 : 3;
    for (let g = 0; g < 4; g++) {
      const s = E.trainingCreate(mode, n, 60 + g);
      for (let k = 0; k < 5 + g * 3 && s.phase === "play"; k++) E.trainingApply(s, s.actor, E.trainingBot(s, s.actor));
      if (s.phase !== "play" || s.actor === 0) continue;
      const page = {
        mode, N: n, H: s.h, D: s.deck, P: s.discard, dir: s.dir, active: s.active, side: s.side, pen: s.pen, min: s.min,
        forced: s.forced === null ? null : s.h[s.actor].find((c) => c.id === s.forced), power: s.power, alive: s.alive,
        linked: s.linked, pileStart: s.pile === null ? -1 : s.pile,
      };
      const st = C.fromUnoPage(page, s.actor, { level: "expert", persona: "bold" });
      const a = C.act(E, st, s.actor, { rand: rng(g), worlds: 4, budget: 1e9 });
      assert.ok(E.legal(st, s.actor).some((x) => C.sameAction(x, a)), mode + " " + JSON.stringify(a));
      assert.deepEqual(E.legal(st, s.actor), E.legal(s, s.actor), mode + ": same legal moves as the engine state");
    }
  }
  // games.js cards are {s, r, v, id: suit+rank}.
  const lib = (c) => (c ? { s: c.s, r: c.r, v: c.v, id: c.s + c.r } : c);
  for (const id of ["durak-throw", "durak-transfer", "eights", "fish", "ochko", "blackjack", "nine"]) {
    for (let g = 0; g < 6; g++) {
      const n = 3,
        s = E.trainingCreate(id, n, 90 + g);
      for (let k = 0; k < 4 + g * 2 && s.phase !== "end"; k++) E.trainingApply(s, s.actor, E.trainingBot(s, s.actor));
      if (s.phase === "end" || s.actor === 0) continue;
      const mode = id.startsWith("durak") ? "durak" : id;
      const page = {
        mode, variant: id === "durak-throw" ? "throw" : "transfer", N: n, H: s.h.map((h) => h.map(lib)), D: s.deck.map(lib),
        discard: (id === "eights" ? s.discard.slice(0, -1) : s.discard).map(lib), phase: s.phase === "pickup" ? "attack" : s.phase,
        pairs: (s.pairs || []).map((x) => ({ a: lib(x.a), b: lib(x.b) })), trump: s.trump, firstTrump: lib(s.trumpCard),
        lead: s.lead, def: s.defender, cap: s.cap, passed: s.passes, pickup: s.phase === "pickup", top: lib(s.discard.at(-1)),
        active: s.active, books: s.books, rows: s.rows,
      };
      const st = C.fromLibraryPage(page, s.actor, { level: "normal", persona: "steady" });
      const a = C.act(E, st, s.actor, { rand: rng(g) });
      assert.ok(a && E.legal(st, s.actor).some((x) => C.sameAction(x, a)), id + " " + JSON.stringify(a));
      if (a.id !== undefined) assert.ok(page.H[s.actor].some((c) => SU_ID(c) === a.id), id + ": card in the page hand");
    }
  }
});
const SU_ID = (c) => ["♠", "♥", "♦", "♣"].indexOf(c.s) * 13 + ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"].indexOf(c.r);

test("adaptive level: easier after losses, stronger after wins, and only between matches", () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  require(path.join(ROOT, "coach-adapt.js"));
  const L = (t) => B.LEVELS.indexOf(t.level);
  // A new player starts where their Coach Max mastery puts them (no mastery: casual, the beginner-friendly floor).
  globalThis.CUMastery = { game: (id) => ({ level: { index: id === "hearts" ? 2 : 0 } }) };
  const t0 = C.table("hearts", 4, "adaptive", 1);
  assert.equal(t0.level, "normal", "mastery 2: normal");
  assert.equal(C.table("spades", 4, "adaptive").level, "casual", "no mastery: casual");
  assert.equal(t0.seats[0], null);
  assert.ok(t0.seats.slice(1).every((x) => x.level === "normal" && B.PERSONAS[x.persona]));
  assert.equal(new Set(t0.seats.slice(1).map((x) => x.persona)).size, 3, "three bots, three personas");
  assert.ok(C.finish(t0, "L"));
  assert.ok(L(C.table("hearts", 4, "adaptive")) < L(t0), "a loss: easier");
  assert.equal(C.table("spades", 4, "adaptive").level, "casual", "other games keep their own level");
  for (let i = 0; i < 4; i++) C.finish(C.table("hearts", 4, "adaptive"), "W");
  assert.equal(C.table("hearts", 4, "adaptive").level, "expert", "a winning run: stronger");
  delete globalThis.CUMastery;
  // A fixed level never records anything.
  const fixed = C.table("hearts", 4, "casual");
  assert.equal(fixed.level, "casual");
  assert.equal(C.finish(fixed, "L"), false);
  C.setPref("expert");
  assert.equal(C.pref(), "expert");
  delete globalThis.localStorage;
});

test("humans keep the plain engine move; the Arena engine is untouched", () => {
  const party = fs.readFileSync(path.join(ROOT, "party.js"), "utf8");
  // the smart move is only for bot seats; a human who times out gets E.botAction
  assert.match(party, /let a=player\.bot&&gmClassic\(room\.game\)\?CUBots\.classic\.act\(E,state,p\):E\.botAction\(state,p\)/);
  assert.equal(fs.readFileSync(path.join(ROOT, "party-engine.js"), "utf8"), fs.readFileSync(path.join(ROOT, "backend/arena/party-engine.js"), "utf8"));
  assert.ok(!/classic-bots|CUBots/.test(fs.readFileSync(path.join(ROOT, "backend/arena/service.cjs"), "utf8")));
  const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  assert.ok(sw.includes("./party-games/classic-bots.js?v="), "cached for offline play");
  for (const page of ["uno.html", "library.html"]) {
    const html = fs.readFileSync(path.join(ROOT, page), "utf8");
    for (const f of ["party-engine.js", "coach-adapt.js", "party-games/bots.js", "party-games/classic-bots.js"]) assert.ok(html.includes('src="./' + f + "?v="), page + " loads " + f);
  }
});

test("an expert move stays quick", () => {
  let worst = 0;
  for (const id of ["durak-throw", "classic", "hearts", "rummy", "thousand"]) {
    const n = seatsFor(id).includes(3) ? 3 : 4;
    const s = E.trainingCreate(id, n, 5);
    s.ai = Array(n).fill({ level: "expert", persona: "steady" });
    for (let k = 0; k < 20 && s.phase !== "end"; k++) {
      const t = Date.now();
      const a = C.act(E, s, s.actor, { budget: 40 });
      worst = Math.max(worst, Date.now() - t);
      E.trainingApply(s, s.actor, a);
    }
  }
  assert.ok(worst < 400, "slowest expert move " + worst + " ms");
});

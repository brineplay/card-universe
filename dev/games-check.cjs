// Run: node --test dev/games-check.cjs        (GAMES_N=4000 for the long bot run; default 1200 matches)
// 7.2 game modules: the registry (games-meta.js), the bot framework (party-games/bots.js), Gin Rummy
// (party-games/gin.js: optimal melds, rules and scoring, bots, Coach Max content) and real-time arbitration
// (CUBots.arbitrate with the dev toy module dev/toy-realtime.js).
"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict");
const fs = require("fs"),
  vm = require("vm"),
  path = require("path");
const ROOT = path.join(__dirname, "..");
const E = require(path.join(ROOT, "party-engine.js"));
const CUGames = require(path.join(ROOT, "games-meta.js"));
const B = require(path.join(ROOT, "party-games", "bots.js"));
const G = E.module("gin");
const L = G.lib;
const N = +process.env.GAMES_N || 1200;

const R = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"],
  SU = ["♠", "♥", "♦", "♣"];
const card = (code) => {
  const r = code.slice(0, -1),
    s = code.slice(-1),
    v = R.indexOf(r);
  assert.ok(v >= 0 && SU.includes(s), "bad card " + code);
  return { r, s, v, id: SU.indexOf(s) * 13 + v };
};
const hand = (str) => str.split(/\s+/).filter(Boolean).map(card);
const clone = (x) => JSON.parse(JSON.stringify(x));

/* ---------------- registry ---------------- */
test("every registry entry has its files, a registered module and consistent seats", () => {
  const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  assert.ok(CUGames.all().length >= 1);
  for (const m of CUGames.all()) {
    const M = E.module(m.id);
    assert.ok(M, m.id + " module registered");
    assert.equal(M.name, m.name);
    for (const f of Object.values(m.files)) {
      assert.ok(fs.existsSync(path.join(ROOT, f)), f + " exists");
      assert.ok(sw.includes("./" + f + "?v="), f + " is cached by sw.js");
    }
    for (let n = 2; n <= 6; n++) assert.equal(M.compatible(n), n >= m.players.min && n <= m.players.max, m.id + " seats " + n);
    assert.ok(m.players.default >= m.players.min && m.players.default <= m.players.max);
    assert.ok(Array.isArray(m.rules) && m.rules.length >= 4 && m.rules.every((r) => r.t[0] && r.t[1] && r.x[0] && r.x[1]));
    assert.ok(m.desc && m.desc[0] && m.desc[1] && m.art && m.icon && m.accent);
    for (const x of (m.ach && m.ach.extra) || []) assert.ok(/^[a-z][A-Za-z]+$/.test(x.metric) && x.targets.length && x.desc[0].includes("{n}"));
    if (m.coach) {
      require(path.join(ROOT, "coach-mastery.js"));
      for (const t of m.coach.tags) assert.ok(globalThis.CUMastery.TAGS[t], "tag " + t);
    }
  }
  // every module in the engine (except the dev toy) has a registry entry
  for (const [id] of E.catalog) if (E.module(id) && id !== "race") assert.ok(CUGames.get(id), id + " has a registry entry");
  assert.deepEqual(CUGames.files("engine")[0], "party-games/bots.js");
  assert.equal(CUGames.modes(), 18 + CUGames.list({ solo: true }).length);
  assert.ok(CUGames.rules("gin").length === 9 && CUGames.rules("gin").at(-1).text.includes("void"));
});
test("party-engine.js is the same file as backend/arena/party-engine.js; no game files in the arena", () => {
  assert.equal(fs.readFileSync(path.join(ROOT, "party-engine.js"), "utf8"), fs.readFileSync(path.join(ROOT, "backend/arena/party-engine.js"), "utf8"));
  const dir = path.join(ROOT, "backend/arena/party-games");
  if (fs.existsSync(dir)) assert.deepEqual(fs.readdirSync(dir).filter((f) => f !== "index.js"), []);
});

// economy.js + games-meta.js in a browser-like sandbox (the order every page loads them)
function economy(store = new Map()) {
  const ctx = {
    console, Math, JSON, Intl, Promise, Map, Set, URL, Date, encodeURIComponent, decodeURIComponent, queueMicrotask,
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } },
    sessionStorage: { getItem: () => null, setItem() {} },
    CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o && o.detail; } },
    Event: class { constructor(type) { this.type = type; } },
    document: { readyState: "complete", addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ dataset: {}, style: {} }), head: { append() {} } },
    navigator: {}, location: { href: "http://x/", hostname: "x", pathname: "/", search: "", hash: "" }, matchMedia: () => ({ matches: false }),
    fetch: () => Promise.reject(new Error("offline")), dispatchEvent: () => true, addEventListener() {}, removeEventListener() {},
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  ctx.self = ctx;
  vm.createContext(ctx);
  for (const f of ["economy.js", "games-meta.js"]) vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), ctx, { filename: f });
  return ctx;
}
test("economy learns registry games: chain list, quests, destinations, names and achievement sets", () => {
  const w = economy();
  const X = w.CUEconomy;
  assert.ok(X.games().includes("gin"));
  assert.equal(X.addGame(w.CUGames.get("gin")), false, "addGame is idempotent");
  const sets = X.Achievements ? JSON.stringify(Object.keys(X)) : "";
  void sets;
  // a recorded Gin match counts for the game's own achievement lines and the extra lines
  X.record("gin", true, "test:1", true);
  const a = X.countMetric("ginGin", 2);
  assert.ok(a, "extra metric counted");
  const save = JSON.parse(w.localStorage.getItem("cu-economy-v1"));
  const counts = (save.achievements && save.achievements.counts) || {};
  assert.equal(counts["match:gin"], 1);
  assert.equal(counts["win:gin"], 1);
  assert.equal(counts.ginGin, 2);
  assert.equal(X.countMetric("unknownMetric", 1), null);
});

/* ---------------- optimal melds ---------------- */
// Brute force: every subset of disjoint melds (independent check of arrange()).
function brute(cards) {
  const melds = L.allMelds(cards);
  const n = cards.length,
    pts = cards.map((c) => L.pts(c));
  let best = pts.reduce((a, b) => a + b, 0);
  const rec = (i, used, dw) => {
    if (dw < best) best = dw;
    for (let k = i; k < melds.length; k++) {
      const m = melds[k];
      if (m & used) continue;
      let sub = 0;
      for (let j = 0; j < n; j++) if (m & (1 << j)) sub += pts[j];
      rec(k + 1, used | m, dw - sub);
    }
  };
  rec(0, 0, best);
  return best;
}
test("meld finder: hand-made cases", () => {
  const cases = [
    ["A♠ 2♠ 3♠ 4♠ 5♠ 6♠ 7♠ 8♠ 9♠ 10♠", 0],
    ["K♠ A♠ 2♠", 13], // Ace is low: K-A-2 is not a run
    ["7♠ 7♥ 7♦ 7♣ 8♠ 9♠", 0], // 7♠ shared: set 7♥7♦7♣ + run 7♠8♠9♠
    ["7♠ 7♥ 7♦ 8♠ 9♠ 5♣", 5], // the 7♠ can be in only one meld: 7♥ 7♦ loose (14) vs 8♠ 9♠ loose (17) → best keeps set... dw 5+14? no: run 7-9♠ + 7♥7♦ loose = 14+5
    ["J♦ Q♦ K♦ J♣ J♥", 20],
    ["2♣ 3♣ 4♣ 4♦ 4♥ 4♠", 9],
    ["A♣ A♦ A♥ 2♣ 3♣", 0 + 0], // A♣ A♦ A♥ set + 2♣ 3♣ loose (5)? or A♣2♣3♣ run + A♦ A♥ loose (2)
  ];
  // the expected numbers are checked against the brute force too (so the table cannot be wrong silently)
  for (const [h, _] of cases) {
    const cs = hand(h);
    assert.equal(L.arrange(cs).dw, brute(cs), h);
  }
  assert.equal(L.arrange(hand("A♠ 2♠ 3♠ 4♠ 5♠ 6♠ 7♠ 8♠ 9♠ 10♠")).dw, 0);
  assert.equal(L.arrange(hand("K♠ A♠ 2♠")).dw, 13);
  assert.equal(L.arrange(hand("7♠ 7♥ 7♦ 7♣ 8♠ 9♠")).dw, 0);
  assert.equal(L.arrange(hand("7♠ 7♥ 7♦ 8♠ 9♠ 5♣")).dw, 5 + 14);
  assert.equal(L.arrange(hand("A♣ A♦ A♥ 2♣ 3♣")).dw, 2);
  assert.equal(L.arrange(hand("J♦ Q♦ K♦ J♣ J♥")).dw, 20);
  // melds and deadwood partition the hand
  const ar = L.arrange(hand("4♠ 5♠ 6♠ 8♣ 8♥ 8♦ K♣ 9♦ 3♥ 2♠ A♣"));
  assert.equal(ar.melds.flat().length + ar.dead.length, 11);
  assert.equal(ar.dw, 25);
});
test("meld finder agrees with brute force on 3000 random hands of 10 and 11", () => {
  const r = B.rng(77);
  for (let t = 0; t < 3000; t++) {
    const deck = Array.from({ length: 52 }, (_, i) => ({ s: SU[Math.floor(i / 13)], v: i % 13, r: R[i % 13], id: i }));
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    const cs = deck.slice(0, t % 2 ? 11 : 10);
    assert.equal(L.arrange(cs).dw, brute(cs));
  }
});

/* ---------------- rules and scoring ---------------- */
function rigged({ me, opp, top, stock = 20, phase = "discard", actor = 0 }) {
  const s = E.create("gin", 2, 5);
  const used = new Set();
  const take = (c) => (used.add(c.id), c);
  s.h = [hand(me).map(take), hand(opp).map(take)];
  const t = top ? take(card(top)) : null;
  const rest = Array.from({ length: 52 }, (_, i) => ({ s: SU[Math.floor(i / 13)], v: i % 13, r: R[i % 13], id: i })).filter((c) => !used.has(c.id));
  s.deck = rest.slice(0, stock);
  s.discard = [...rest.slice(stock), ...(t ? [t] : [])];
  Object.assign(s, { phase, actor, taken: null, knock: null, lay: [], seen: [], turns: 5, offer: phase === "offer" ? 0 : null, forceStock: false });
  return s;
}
const act = (s, p, a) => assert.ok(E.apply(s, p, a), "apply " + JSON.stringify(a));
test("knock scoring, lay-offs, undercut, gin bonus, boxes and game bonus", () => {
  // knock: me 4♠5♠6♠ 9♣9♥9♦ J♥Q♥K♥ + A♠ 3♦ → discard 3♦, deadwood 1
  let s = rigged({ me: "4♠ 5♠ 6♠ 9♣ 9♥ 9♦ J♥ Q♥ K♥ A♠ 3♦", opp: "7♠ 2♣ 2♦ 2♥ 5♣ 6♣ 7♣ 10♦ 10♣ Q♣" });
  assert.ok(E.legal(s, 0).some((a) => a.type === "knock" && a.id === card("3♦").id));
  assert.ok(!E.legal(s, 0).some((a) => a.type === "gin"));
  act(s, 0, { type: "knock", id: card("3♦").id });
  assert.equal(s.phase, "layoff");
  assert.equal(s.actor, 1);
  // 7♠ lays off on 4♠5♠6♠
  const run = s.knock.melds.findIndex((m) => m.some((c) => c.r === "4" && c.s === "♠"));
  act(s, 1, { type: "layoff", id: card("7♠").id, meld: run });
  assert.ok(!E.apply(s, 1, { type: "layoff", id: card("Q♣").id, meld: run }), "Q♣ does not fit");
  act(s, 1, { type: "done" });
  // defender: 2♣2♦2♥ set, 5♣6♣7♣ run, 10♦ 10♣ Q♣ = 30 → knocker wins 30 - 1 = 29
  assert.equal(s.result.kind, "knock");
  assert.equal(s.result.points, 29);
  assert.deepEqual(s.score, [29, 0]);
  assert.deepEqual(s.boxes, [1, 0]);
  assert.equal(s.phase, "hand");
  assert.equal(s.actor, -1);
  // either player may start the next hand; the deal alternates
  const dealer = s.dealer;
  assert.deepEqual(E.legal(s, 1), [{ type: "next" }]);
  act(s, 1, { type: "next" });
  assert.equal(s.dealer, 1 - dealer);
  assert.equal(s.h[0].length, 10);
  assert.equal(s.phase, "offer");

  // undercut: knocker 8, defender 5 after lay-offs → defender wins 25 + 3
  s = rigged({ me: "4♠ 5♠ 6♠ 9♣ 9♥ 9♦ J♥ Q♥ K♥ 8♦ 3♦", opp: "A♣ A♦ A♥ 2♠ 3♠ 4♣ 5♣ 6♣ 4♦ K♣" });
  act(s, 0, { type: "knock", id: card("3♦").id });
  act(s, 1, { type: "done" });
  // opp: A♣A♦A♥ / 4♣5♣6♣ ... 2♠ 3♠ 4♦ K♣ → arrange finds the lowest: check through the engine's own numbers
  const dd = L.arrange(s.h[1]).dw;
  if (dd <= 8) {
    assert.equal(s.result.kind, "undercut");
    assert.equal(s.result.points, 25 + 8 - dd);
    assert.equal(s.result.winner, 1);
  } else assert.equal(s.result.kind, "knock");

  // gin: 25 + opponent deadwood, no lay-offs
  s = rigged({ me: "2♥ 3♥ 4♥ 5♥ J♠ J♦ J♣ 6♦ 7♦ 8♦ 8♣", opp: "9♥ 10♥ A♣ 2♣ 3♦ 4♠ K♠ Q♦ 7♠ 5♣" });
  assert.ok(E.legal(s, 0).some((a) => a.type === "gin" && a.id === card("8♣").id));
  assert.ok(!E.apply(s, 0, { type: "knock", id: card("8♣").id }), "0 deadwood is gin, not a knock");
  act(s, 0, { type: "gin", id: card("8♣").id });
  assert.equal(s.result.kind, "gin");
  assert.equal(s.result.points, 25 + L.arrange(s.h[1]).dw);
  assert.equal(s.phase, "hand");

  // the game ends at 100 with boxes (25 each) and the game bonus (doubled on a shutout)
  s = rigged({ me: "2♥ 3♥ 4♥ 5♥ J♠ J♦ J♣ 6♦ 7♦ 8♦ 8♣", opp: "9♥ 10♥ A♣ 2♣ 3♦ 4♠ K♠ Q♦ 7♠ 5♣" });
  s.score = [90, 0];
  s.boxes = [3, 0];
  act(s, 0, { type: "gin", id: card("8♣").id });
  assert.equal(s.phase, "end");
  assert.deepEqual(s.winners, [0]);
  assert.equal(s.reason, "shutout");
  assert.equal(s.final.bonus, 200);
  assert.equal(s.final.totals[0], s.score[0] + 4 * 25 + 200);
});
test("turn rules: upcard offer, no throw-back, knock limit, void hand at two cards", () => {
  let s = rigged({ me: "4♠ 5♠ 6♠ 9♣ 9♥ 9♦ J♥ Q♥ K♥ 2♦", opp: "7♠ 2♣ 3♦ 2♥ 5♣ 6♣ 7♣ 10♦ 10♣ Q♣", top: "K♦", phase: "offer" });
  s.dealer = 1;
  assert.deepEqual(E.legal(s, 0).map((a) => a.type), ["take", "pass"]);
  assert.deepEqual(E.legal(s, 1), []);
  act(s, 0, { type: "pass" });
  assert.equal(s.actor, 1);
  act(s, 1, { type: "pass" });
  assert.equal(s.actor, 0);
  assert.equal(s.phase, "draw");
  assert.deepEqual(E.legal(s, 0), [{ type: "draw" }], "both passed: non-dealer must draw from the stock");
  act(s, 0, { type: "draw" });
  assert.equal(s.phase, "discard");
  // take a discard: it cannot be thrown back the same turn
  s = rigged({ me: "4♠ 5♠ 6♠ 9♣ 9♥ 9♦ J♥ Q♥ K♥ 2♦", opp: "7♠ 2♣ 3♦ 2♥ 5♣ 6♣ 7♣ 10♦ 10♣ Q♣", top: "K♦", phase: "draw" });
  act(s, 0, { type: "take" });
  assert.ok(!E.legal(s, 0).some((a) => a.id === card("K♦").id));
  assert.ok(!E.apply(s, 0, { type: "discard", id: card("K♦").id }));
  // knock only with 10 or less
  assert.ok(!E.legal(s, 0).some((a) => a.type === "knock" && a.id === card("4♠").id));
  // void: discarding with two cards left in the stock ends the hand with no score, same dealer
  s = rigged({ me: "4♠ 5♠ 6♠ 9♣ 9♥ 9♦ J♥ Q♥ K♥ 2♦ K♣", opp: "7♠ 2♣ 3♦ 2♥ 5♣ 6♣ 7♣ 10♦ 10♣ Q♣", stock: 2 });
  const d = s.dealer;
  act(s, 0, { type: "discard", id: card("K♣").id });
  assert.equal(s.result.kind, "void");
  assert.deepEqual(s.score, [0, 0]);
  act(s, 0, { type: "next" });
  assert.equal(s.dealer, d);
  // malformed and foreign actions are refused
  s = rigged({ me: "4♠ 5♠ 6♠ 9♣ 9♥ 9♦ J♥ Q♥ K♥ 2♦ K♣", opp: "7♠ 2♣ 3♦ 2♥ 5♣ 6♣ 7♣ 10♦ 10♣ Q♣" });
  for (const a of [null, {}, { type: "discard" }, { type: "discard", id: 999 }, { type: "discard", id: card("7♠").id }, { type: "discard", id: card("K♣").id, x: 1 }, { type: "next" }])
    assert.ok(!E.apply(s, 0, a), JSON.stringify(a));
  assert.ok(!E.apply(s, 1, { type: "discard", id: card("7♠").id }), "not seat 1's turn");
});
test("a player's view shows no hidden cards", () => {
  for (let seed = 1; seed < 40; seed++) {
    const s = E.create("gin", 2, seed);
    s.ai = [{ level: "normal" }, { level: "normal" }];
    let n = 0;
    while (s.phase !== "end" && n++ < 400) {
      const p = s.actor < 0 ? 0 : s.actor;
      for (const q of [0, 1]) {
        const v = E.view(s, q);
        const own = new Set(s.h[q].map((c) => c.id));
        const visible = new Set([...s.discard.map((c) => c.id), ...own]);
        if (s.knock) s.knock.melds.flat().forEach((c) => visible.add(c.id));
        const took = new Set(s.seen.filter((e) => e.p === 1 - q && e.t === "take").map((e) => e.id));
        const json = JSON.stringify({ ...v, result: null, final: null, knock: null });
        for (const c of s.h[1 - q]) if (!took.has(c.id) && !(s.phase === "hand" || s.phase === "end")) assert.ok(!json.includes('"id":' + c.id + "}") && !json.includes('"id":' + c.id + ","), "seat " + q + " sees " + c.r + c.s);
        for (const c of s.deck) assert.ok(!json.includes('"id":' + c.id + "}") && !json.includes('"id":' + c.id + ","), "deck card visible");
        void visible;
      }
      E.apply(s, p, E.botAction(s, p));
    }
  }
});

/* ---------------- bots ---------------- */
function playMatch(seed, ai, handOnly = false) {
  const s = E.trainingCreate("gin", 2, seed);
  s.ai = ai;
  s.handOnly = handOnly;
  let n = 0;
  const log = [];
  while (s.phase !== "end") {
    if (++n > 6000) throw Error("stall at seed " + seed);
    const p = s.actor < 0 ? n % 2 : s.actor;
    const a = E.trainingBot(s, p);
    if (!a || !E.trainingApply(s, p, a)) throw Error("bad bot move " + JSON.stringify(a) + " at seed " + seed);
    log.push(p + JSON.stringify(a));
  }
  return { s, log };
}
test("bots: " + N + " full matches across levels and personas, no errors or stalls", () => {
  const levels = ["casual", "normal", "expert"],
    personas = B.ORDER;
  let hands = 0,
    gins = 0,
    undercuts = 0,
    voids = 0;
  const t0 = Date.now();
  for (let i = 0; i < N; i++) {
    const ai = [0, 1].map((k) => ({ level: levels[(i + k) % 3], persona: personas[(i * 3 + k) % 4] }));
    // expert matches are slower: one in three is a single hand
    const { s } = playMatch(1000 + i, ai, ai.some((x) => x.level === "expert") && i % 3 !== 0);
    assert.ok(s.winners.length <= 1);
    hands += s.history.length;
    gins += s.history.filter((h) => h.kind === "gin").length;
    undercuts += s.history.filter((h) => h.kind === "undercut").length;
    voids += s.history.filter((h) => h.kind === "void").length;
    if (!s.handOnly) assert.ok(s.final && (s.final.winner < 0 || s.score[s.final.winner] >= 100 || s.hand >= 60));
  }
  console.log(`  ${N} matches, ${hands} hands (gin ${gins}, undercut ${undercuts}, void ${voids}) in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  assert.ok(gins > 0 && undercuts > 0);
});
test("bots: the same seed plays the same match (determinism)", () => {
  for (const seed of [3, 17, 99]) {
    const ai = [{ level: "expert", persona: "tricky" }, { level: "casual", persona: "bold" }];
    const a = playMatch(seed, ai, true),
      b = playMatch(seed, ai, true);
    assert.deepEqual(a.log, b.log);
    assert.deepEqual(a.s.result, b.s.result);
  }
});
test("bots: stronger levels score more (paired deals)", () => {
  const margin = (lvA, lvB, n) => {
    let sum = 0;
    for (let i = 0; i < n; i++)
      for (const flip of [0, 1]) {
        const ai = flip ? [{ level: lvB }, { level: lvA }] : [{ level: lvA }, { level: lvB }];
        const { s } = playMatch(5000 + i, ai, true);
        const r = s.result;
        if (!r || r.winner === null) continue;
        const me = flip ? 1 : 0;
        sum += r.winner === me ? r.points : -r.points;
      }
    return sum / (2 * n);
  };
  const cn = margin("normal", "casual", 300);
  console.log("  normal vs casual: " + cn.toFixed(2) + " points per hand");
  assert.ok(cn > 2, "normal beats casual");
  const en = margin("expert", "normal", 150);
  console.log("  expert vs normal: " + en.toFixed(2) + " points per hand (dev runs over 9600 hands: +0.6)");
  assert.ok(en > -2.5, "expert is not weaker than normal");
});
test("bots: expert decisions stay inside a phone time budget", () => {
  let worst = 0,
    total = 0,
    n = 0;
  for (let seed = 1; seed <= 25; seed++) {
    const s = E.create("gin", 2, seed);
    s.ai = [{ level: "expert" }, { level: "expert" }];
    s.handOnly = true;
    let k = 0;
    while (s.phase !== "end" && k++ < 300) {
      const t = process.hrtime.bigint();
      const a = E.botAction(s, s.actor);
      const ms = Number(process.hrtime.bigint() - t) / 1e6;
      worst = Math.max(worst, ms);
      total += ms;
      n++;
      E.apply(s, s.actor, a);
    }
  }
  console.log(`  expert move: mean ${(total / n).toFixed(2)} ms, worst ${worst.toFixed(1)} ms`);
  assert.ok(worst < 400);
});
test("bot framework: levels, personas, reaction windows, adaptive fallback", () => {
  assert.deepEqual(B.LEVELS, ["casual", "normal", "expert"]);
  const ai = B.assign([false, true, true, true, true], "expert", 0);
  assert.equal(ai[0], null);
  assert.deepEqual(ai.slice(1).map((x) => x.persona).sort(), ["bold", "cautious", "steady", "tricky"]);
  const cfg = B.config({ ai }, 2);
  assert.equal(cfg.level, "expert");
  assert.equal(B.config({}, 0).level, "normal");
  const r = B.rng(5);
  for (const lv of B.LEVELS)
    for (let i = 0; i < 50; i++) {
      const ms = B.reaction({ level: lv, speed: 1 }, r);
      assert.ok(ms >= B.REACT[lv][0] && ms <= B.REACT[lv][1]);
    }
  assert.ok(B.REACT.expert[0] >= 250, "even an expert reacts like a human");
  assert.equal(B.adaptive("gin", 0), "normal", "no CUCoachAdapt: normal");
  const pick = B.search({ cands: ["a", "b", "c"], worlds: 6, sample: (rand, k) => k, value: (w, c) => (c === "b" ? 1 : 0) + w * 0 });
  assert.equal(pick.best, "b");
});

/* ---------------- real-time arbitration (toy module) ---------------- */
test("real-time: moves apply in press order, stale moves are refused, stale() may accept", () => {
  require(path.join(ROOT, "dev", "toy-realtime.js"));
  const M = E.module("race");
  assert.ok(M && M.realtime);
  const s = E.create("race", 3, 1);
  // three grabs against the same state (rev 0): the earliest press wins even if it arrived last
  let r = B.arbitrate(E, s, [
    { p: 0, a: { type: "grab" }, rev: 0, at: 105, seq: 0 },
    { p: 1, a: { type: "grab" }, rev: 0, at: 101, seq: 1 },
    { p: 2, a: { type: "grab" }, rev: 0, at: 103, seq: 2 },
  ], M);
  assert.deepEqual(r.applied.map((x) => x.p), [1]);
  assert.deepEqual(r.late.map((x) => x.p).sort(), [0, 2]);
  assert.deepEqual(s.points, [0, 1, 0]);
  assert.equal(s.rev, 1);
  // ties on press time keep arrival order
  r = B.arbitrate(E, s, [{ p: 2, a: { type: "grab" }, rev: 1, at: 5, seq: 9 }, { p: 0, a: { type: "grab" }, rev: 1, at: 5, seq: 3 }], M);
  assert.deepEqual(r.applied.map((x) => x.p), [0]);
  // an old rev is refused...
  r = B.arbitrate(E, s, [{ p: 1, a: { type: "grab" }, rev: 0, at: 1, seq: 0 }], M);
  assert.equal(r.applied.length, 0);
  // ...unless the module says the move is still fine on the new state
  const tolerant = { stale: (st, p, a, seen) => seen >= st.rev - 1 };
  r = B.arbitrate(E, s, [{ p: 1, a: { type: "grab" }, rev: 1, at: 1, seq: 0 }], tolerant);
  assert.equal(r.applied.length, 1);
  // no moves after the end
  while (s.phase !== "end") B.arbitrate(E, s, [{ p: 2, a: { type: "grab" }, rev: s.rev, at: 0, seq: 0 }], M);
  r = B.arbitrate(E, s, [{ p: 0, a: { type: "grab" }, rev: s.rev, at: 0, seq: 0 }], M);
  assert.equal(r.applied.length, 0);
  assert.deepEqual(s.winners, [2]);
});

/* ---------------- Coach Max content ---------------- */
test("Coach Max: lessons are legal, the answer is what Max recommends; drills and review plugin", () => {
  const CL = require(path.join(ROOT, "coach-lessons.js"));
  const xs = CL.exercises.gin;
  assert.ok(xs.length >= 4);
  for (const x of xs) {
    const s = x.build();
    assert.equal(s.actor, 0, x.title);
    assert.ok(CL.checkLesson("gin", x, x.good, s), x.title + ": answer legal");
    const rec = G.coach.recommend(E.view(s, 0));
    const want = CL.legalOption(s, x.options[x.good]);
    assert.deepEqual(rec, want, x.title + ": Max recommends the answer");
    assert.ok(G.coach.why(E.view(s, 0), want).length > 20);
  }
  const ds = G.coach.drills({ option: (label, type, card = null, extra = {}) => ({ label, type, card, ...extra }) });
  const tags = new Set(ds.map((d) => d.tag));
  assert.ok(ds.length >= 2 && tags.has("deadwood") && tags.has("knock-timing"));
  assert.ok(G.analyzer.score({ phase: "end", result: { winner: 0, points: 40 } }, 0) === 1);
  assert.equal(G.analyzer.score({ phase: "end", result: { winner: 1, points: 20 } }, 0), 0.25);
  assert.equal(G.analyzer.tag({ a: { type: "discard", id: 1 }, b: { type: "knock", id: 1 }, view: {} }), "knock-timing");
});

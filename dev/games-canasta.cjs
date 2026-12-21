// Run: node --test dev/games-canasta.cjs        (CANASTA_N=4000 for the long bot run; default 1000 matches)
// Canasta (party-games/canasta.js): deck and card values, meld rules, the discard pile (frozen, blocked,
// first-meld minimum), going out, scoring, private views, bots at every level and Coach Max content.
"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const E = require(path.join(ROOT, "party-engine.js"));
const CUGames = require(path.join(ROOT, "games-meta.js"));
const B = require(path.join(ROOT, "party-games", "bots.js"));
const M = E.module("canasta");
const L = M.lib;
const N = +process.env.CANASTA_N || 1000;

const pos = (spec) => M.coach.position({ seed: 7, ...spec })();
const idOf = (s, p, code, skip = []) => {
  const r = code === "JK" ? "JK" : code.slice(0, -1),
    su = code.slice(-1);
  const c = s.h[p].find((x) => !skip.includes(x.id) && (r === "JK" ? x.r === "JK" : x.r === r && x.s === su));
  assert.ok(c, "seat " + p + " holds " + code);
  return c.id;
};
// ids of several cards; the same card twice (two decks) gives both copies
const ids = (s, p, codes) => codes.reduce((out, c) => [...out, idOf(s, p, c, out)], []);
const err = (s, p, a) => L.actionError(s, p, a);
const allCards = (s) => [...s.h.flat(), ...s.deck, ...s.discard, ...s.melds.flat().flatMap((m) => m.cards), ...s.red3.flat()];

/* ---------------- deck and rules ---------------- */
test("registry entry, deck of 108 and card values", () => {
  const g = CUGames.get("canasta");
  assert.ok(g && g.players.min === 2 && g.players.max === 4 && g.rules.length >= 6);
  assert.deepEqual([2, 3, 4, 5].map((n) => M.compatible(n)), [true, true, true, false]);
  const d = L.makeDeck();
  assert.equal(d.length, 108);
  assert.equal(new Set(d.map((c) => c.id)).size, 108);
  assert.equal(d.filter((c) => c.r === "JK").length, 4);
  const v = (r, s = "♠") => L.value({ r, s });
  assert.deepEqual([v("JK", "★"), v("2"), v("A"), v("K"), v("8"), v("7"), v("4"), v("3", "♠"), v("3", "♥")], [50, 20, 20, 10, 10, 5, 5, 5, 0]);
  for (const n of [2, 3, 4]) {
    const s = E.create("canasta", n, 11);
    assert.equal(allCards(s).length, 108);
    assert.ok(s.h.every((h) => h.length === (n === 2 ? 15 : n === 3 ? 13 : 11)), n + " players: deal size");
    assert.ok(s.h.every((h) => !h.some(L.isRed3)), "red threes go down at once");
    assert.ok(!L.isWild(s.discard[0]) && !L.isRed3(s.discard[0]), "upcard is never a wild card or red three");
  }
  assert.deepEqual([-10, 0, 1499, 1500, 2999, 3000].map(L.minimumFor), [15, 50, 50, 90, 90, 120]);
});

test("meld rules: same rank, two naturals, at most three wild cards, threes", () => {
  const C = (x) => (x === "JK" ? { r: "JK", s: "★" } : { r: x.slice(0, -1), s: x.slice(-1) });
  const e = (xs, o) => L.meldError(xs.split(" ").map(C), o);
  assert.equal(e("7♠ 7♥ 7♦"), "");
  assert.equal(e("7♠ 7♥ 2♣"), "");
  assert.equal(e("7♠ 7♥ 2♣ JK 2♦"), "");
  assert.match(e("7♠ 7♥ 2♣ JK 2♦ 2♠"), /at most three wild/);
  assert.match(e("7♠ 2♥ 2♣"), /two natural/);
  assert.match(e("2♠ 2♥ JK"), /natural cards/);
  assert.match(e("7♠ 8♥ 7♦"), /same rank/);
  assert.match(e("7♠ 7♥"), /three cards/);
  assert.match(e("3♥ 3♦ 3♥"), /Red threes/);
  assert.match(e("3♠ 3♣ 3♠"), /when you go out/);
  assert.equal(e("3♠ 3♣ 3♠", { black3: true }), "");
  assert.match(e("3♠ 3♣ 2♠", { black3: true }), /without wild/);
});

test("the discard pile: blocked, frozen, natural pairs and the first-meld minimum", () => {
  // black three on top blocks the pile
  let s = pos({ phase: "draw", hand: ["9♠", "9♦", "K♠", "K♦", "5♣", "6♣", "7♣"], melds: [["A♠", "A♥", "A♣"]], pile: ["4♣", "3♠"] });
  assert.match(err(s, 0, { type: "pickup" }), /black three/);
  // a wild card on top: cannot take
  s = pos({ phase: "draw", hand: ["9♠", "9♦", "K♠", "K♦", "5♣", "6♣", "7♣"], melds: [["A♠", "A♥", "A♣"]], pile: ["4♣", "2♥"] });
  assert.match(err(s, 0, { type: "pickup" }), /wild card/);
  assert.ok(s.frozen, "a wild card in the pile freezes it");
  // after melding, an unfrozen pile can be taken onto a matching meld or with one natural + a wild
  s = pos({ phase: "draw", hand: ["9♠", "JK", "K♠", "K♦", "5♣", "6♣", "7♣"], melds: [["A♠", "A♥", "A♣"]], pile: ["4♣", "8♦", "A♦"] });
  assert.equal(err(s, 0, { type: "pickup", to: 0 }), "");
  assert.ok(E.legal(s, 0).some((a) => a.type === "pickup"));
  s = pos({ phase: "draw", hand: ["9♠", "JK", "K♠", "K♦", "5♣", "6♣", "7♣"], melds: [["A♠", "A♥", "A♣"]], pile: ["4♣", "8♦", "9♦"] });
  assert.equal(err(s, 0, { type: "pickup", ids: ids(s, 0, ["9♠", "JK"]) }), "");
  // frozen pile: needs a natural pair, a meld of that rank is not enough
  s = pos({ phase: "draw", frozen: true, hand: ["9♠", "JK", "K♠", "K♦", "5♣", "6♣", "7♣"], melds: [["A♠", "A♥", "A♣"], ["9♣", "9♥", "9♣"]], pile: ["4♣", "8♦", "9♦"] });
  assert.match(err(s, 0, { type: "pickup", ids: ids(s, 0, ["9♠", "JK"]) }), /frozen/);
  s = pos({ phase: "draw", frozen: true, hand: ["9♠", "9♦", "K♠", "K♦", "5♣", "6♣", "7♣"], melds: [["A♠", "A♥", "A♣"]], pile: ["4♣", "8♦", "9♥"] });
  assert.equal(err(s, 0, { type: "pickup", ids: ids(s, 0, ["9♠", "9♦"]) }), "");
  const before = s.discard.length;
  assert.ok(E.apply(s, 0, { type: "pickup", ids: ids(s, 0, ["9♠", "9♦"]) }));
  assert.equal(s.discard.length, 0);
  assert.ok(!s.frozen, "taking the pile unfreezes it");
  assert.equal(s.h[0].length, 7 - 2 + before - 1);
  assert.ok(s.melds[0].some((m) => m.r === "9" && m.cards.length === 3));
  // before the first meld: the pickup must reach the minimum together with other new melds
  s = pos({ phase: "draw", hand: ["8♠", "8♦", "K♠", "K♦", "K♣", "6♣", "7♣"], pile: ["4♣", "5♦", "8♥"] });
  assert.match(err(s, 0, { type: "pickup", ids: ids(s, 0, ["8♠", "8♦"]) }), /at least 50 points \(this is 30\)/);
  assert.equal(err(s, 0, { type: "pickup", ids: ids(s, 0, ["8♠", "8♦"]), melds: [ids(s, 0, ["K♠", "K♦", "K♣"])] }), "");
  // drawing then discarding passes the turn
  s = pos({ phase: "draw", hand: ["5♠", "5♦", "K♠", "K♦", "K♣", "6♣", "7♣"], pile: ["4♣", "8♦", "5♥"] });
  assert.ok(E.apply(s, 0, { type: "draw" }));
  assert.equal(s.phase, "play");
  assert.ok(!E.apply(s, 1, { type: "discard", id: s.h[1][0].id }), "not seat 1's turn");
  assert.ok(E.apply(s, 0, { type: "discard", id: idOf(s, 0, "6♣") }));
  assert.equal(s.actor, 1);
  assert.equal(s.phase, "draw");
});

test("first meld minimum, adding to melds, wild cards and canastas", () => {
  let s = pos({ phase: "play", hand: ["5♠", "5♦", "5♣", "K♠", "K♦", "2♣", "7♣", "8♦"] });
  assert.match(err(s, 0, { type: "meld", melds: [ids(s, 0, ["5♠", "5♦", "5♣"])], adds: [] }), /at least 50.*this is 15/);
  assert.equal(err(s, 0, { type: "meld", melds: [ids(s, 0, ["5♠", "5♦", "5♣"]), ids(s, 0, ["K♠", "K♦", "2♣"])], adds: [] }), "");
  assert.ok(E.apply(s, 0, { type: "meld", melds: [ids(s, 0, ["5♠", "5♦", "5♣"]), ids(s, 0, ["K♠", "K♦", "2♣"])], adds: [] }));
  assert.ok(s.initial[0]);
  // after that, small melds are fine; a fourth wild card is not
  s = pos({ phase: "play", hand: ["2♠", "JK", "7♣", "7♦", "7♥", "8♦", "9♠"], melds: [["K♠", "K♦", "2♣", "JK", "2♥"]] });
  assert.equal(err(s, 0, { type: "meld", melds: [ids(s, 0, ["7♣", "7♦", "7♥"])], adds: [] }), "");
  assert.match(err(s, 0, { type: "add", meld: 0, id: idOf(s, 0, "2♠") }), /at most three wild/);
  // seven cards make a canasta: natural 500, mixed 300
  s = pos({ phase: "play", hand: ["K♣", "Q♠", "Q♦", "Q♣", "8♦", "9♠", "4♠"], melds: [["K♠", "K♦", "K♥", "K♠", "K♦", "K♥"]] });
  assert.ok(E.apply(s, 0, { type: "add", meld: 0, id: idOf(s, 0, "K♣") }));
  const row = L.scoreHand(s, -1, "")[0];
  assert.equal(row.natural, 1);
  assert.equal(row.canastas, 500);
});

test("going out: two canastas with two players, one for a side of three or four; concealed bonus", () => {
  // two players, one canasta: may not discard the last card
  let s = pos({ phase: "play", hand: ["9♠"], melds: [["K♠", "K♦", "K♥", "K♠", "K♦", "K♥", "K♣"], ["Q♠", "Q♦", "Q♥"]] });
  assert.match(err(s, 0, { type: "discard", id: idOf(s, 0, "9♠") }), /two canastas/);
  assert.ok(!E.legal(s, 0).some((a) => a.type === "discard"));
  s = pos({ phase: "play", hand: ["9♠"], melds: [["K♠", "K♦", "K♥", "K♠", "K♦", "K♥", "K♣"], ["Q♠", "Q♦", "Q♥", "Q♠", "Q♦", "Q♥", "2♣"]] });
  assert.equal(err(s, 0, { type: "discard", id: idOf(s, 0, "9♠") }), "");
  assert.ok(E.apply(s, 0, { type: "discard", id: idOf(s, 0, "9♠") }));
  assert.equal(s.phase, "end", "a hand-only position ends with the hand");
  assert.equal(s.result.outBy, 0);
  assert.equal(s.result.rows[0].out, 100);
  assert.equal(s.result.rows[0].canastas, 800);
  // a side of four needs one canasta
  s = pos({ n: 4, phase: "play", hand: ["9♠"], melds: [["K♠", "K♦", "K♥", "K♠", "K♦", "K♥", "K♣"]] });
  assert.equal(err(s, 0, { type: "discard", id: idOf(s, 0, "9♠") }), "");
  // concealed: a whole hand melded at once, including a canasta, with no earlier meld
  const four = pos({ n: 4, phase: "play", hand: ["8♠", "8♦", "8♥", "8♠", "8♦", "8♥", "8♣", "6♠", "6♦", "6♣", "4♥"] });
  const melds = [ids(four, 0, ["8♠", "8♦", "8♥", "8♠", "8♦", "8♥", "8♣"]), ids(four, 0, ["6♠", "6♦", "6♣"])];
  assert.equal(err(four, 0, { type: "meld", melds, adds: [], discard: idOf(four, 0, "4♥") }), "");
  assert.ok(E.apply(four, 0, { type: "meld", melds, adds: [], discard: idOf(four, 0, "4♥") }));
  assert.equal(four.result.how, "concealed");
  assert.equal(four.result.rows[0].out, 200);
  assert.equal(four.stats.concealed[0], 1);
});

test("scoring: red threes, 800 for all four, minus when the side never melded", () => {
  const s = pos({ phase: "play", hand: ["9♠", "4♣"], melds: [["K♠", "K♦", "K♥"]], red3: ["3♥", "3♦"] });
  let r = L.scoreHand(s, -1, "");
  assert.equal(r[0].red3, 200);
  assert.equal(r[0].melds, 30);
  assert.equal(r[0].hand, -15);
  assert.equal(r[0].total, 200 + 30 - 15);
  s.red3[0].push({ r: "3", s: "♥", id: "x1" }, { r: "3", s: "♦", id: "x2" });
  assert.equal(L.scoreHand(s, -1, "")[0].red3, 800);
  s.melds[0] = [];
  r = L.scoreHand(s, -1, "");
  assert.equal(r[0].red3, -800, "red threes count against a side that never melded");
});

test("the stock runs out: draw from the pile while it fits a meld, otherwise the hand ends", () => {
  const s = pos({ phase: "draw", stock: 0, hand: ["9♠", "4♣", "7♠"], melds: [["K♠", "K♦", "K♥"]], pile: ["5♣", "K♣"] });
  // a matching meld forces the pickup
  assert.deepEqual(E.legal(s, 0).map((a) => a.type), ["pickup"]);
  const t = pos({ phase: "draw", stock: 0, hand: ["9♠", "4♣", "7♠"], melds: [["K♠", "K♦", "K♥"]], pile: ["5♣", "Q♣"] });
  assert.deepEqual(E.legal(t, 0).map((a) => a.type), ["stop"]);
  assert.ok(E.apply(t, 0, { type: "stop" }));
  assert.equal(t.phase, "end");
  assert.equal(t.result.outBy, -1);
});

test("a player's view shows only their own hand and cards seen going into a hand", () => {
  for (const n of [2, 3, 4])
    for (let seed = 1; seed <= 6; seed++) {
      const s = E.create("canasta", n, seed);
      s.ai = Array.from({ length: n }, () => ({ level: "normal" }));
      let k = 0;
      while (s.phase !== "end" && k++ < 3000) {
        if (s.phase === "draw" || s.phase === "play")
          for (let q = 0; q < n; q++) {
            const v = E.view(s, q),
              txt = JSON.stringify(v);
            assert.equal(v.hand.length, s.h[q].length);
            const known = new Set(v.known.flat().map((c) => c.id));
            for (let o = 0; o < n; o++) if (o !== q) for (const c of s.h[o]) if (!known.has(c.id) && !s.discard.some((d) => d.id === c.id)) assert.ok(!txt.includes('"' + c.id + '"'), "seat " + q + " sees " + c.id);
            for (const c of s.deck) assert.ok(!txt.includes('"' + c.id + '"'), "stock card " + c.id + " visible");
            assert.equal(v.stock, s.deck.length);
          }
        const p = s.actor >= 0 ? s.actor : 0;
        const a = E.botAction(s, p);
        assert.ok(a && E.apply(s, p, a), "bot move at seed " + seed);
      }
    }
});

test("the table sends only moves the engine lists (party.js refuses any other)", () => {
  require(path.join(ROOT, "party-games", "canasta-ui.js"));
  const U = globalThis.CUPartyGames.canastaUI;
  const s = pos({ phase: "play", hand: ["2♠", "JK", "7♣", "7♦", "7♥", "Q♠", "Q♦", "9♠", "9♠"], melds: [["K♠", "K♦", "K♥"]] });
  const v = E.view(s, 0);
  const H = (code) => v.hand.filter((c) => (code === "JK" ? c.r === "JK" : c.r + c.s === code));
  const inLegal = (a) => v.legal.some((x) => JSON.stringify(x) === JSON.stringify(a));
  let m = U.selMove(v, [H("7♣")[0], H("7♦")[0]]);
  assert.deepEqual(m.a, { type: "meld", rank: "7" });
  assert.equal(m.n, 3, "every natural seven goes down");
  assert.ok(inLegal(m.a));
  m = U.selMove(v, [H("Q♠")[0], H("Q♦")[0]]);
  assert.ok(inLegal(m.a) && m.n === 3, "two naturals take the cheapest wild card");
  assert.match(U.selMove(v, [H("Q♠")[0], H("7♦")[0]]).why, /one rank/);
  assert.match(U.selMove(v, [H("2♠")[0]]).why, /Tap one of your melds/);
  m = U.selMove(v, [H("JK")[0]], 0);
  assert.ok(inLegal(m.a), "a wild card can go onto a three-card meld");
  assert.match(U.selMove(v, [H("7♣")[0]], 0).why, /different rank/);
  // the second copy of a card is discarded through the first copy's listed move
  const [a, b] = H("9♠");
  assert.ok(a && b && a.id !== b.id);
  assert.deepEqual(U.listed(v, { type: "discard", id: b.id }), U.listed(v, { type: "discard", id: a.id }));
  assert.ok(inLegal(U.listed(v, { type: "discard", id: b.id })));
  // before the first meld the selection turns into the automatic first meld
  const f = pos({ phase: "play", hand: ["K♠", "K♦", "K♣", "A♠", "A♦", "A♥", "5♣", "9♠"] });
  const fm = U.selMove(E.view(f, 0), E.view(f, 0).hand.slice(0, 2));
  assert.ok(fm.first && fm.a.type === "initial");
  // every move the table can build for random selections is a listed move
  for (let seed = 1; seed <= 40; seed++) {
    const g = E.create("canasta", 2, seed);
    g.ai = [{ level: "normal" }, { level: "normal" }];
    for (let k = 0; k < 400 && g.phase !== "end"; k++) {
      if (g.phase === "play" && g.actor === 0 && g.initial[0]) {
        const w = E.view(g, 0);
        for (let i = 0; i + 1 < w.hand.length; i++) {
          const r = U.selMove(w, w.hand.slice(i, i + 2));
          if (r.a) assert.ok(w.legal.some((x) => JSON.stringify(x) === JSON.stringify(r.a)), JSON.stringify(r.a));
          for (let t = 0; t < w.melds[0].length; t++) {
            const q = U.selMove(w, [w.hand[i]], t);
            if (q.a) assert.ok(w.legal.some((x) => JSON.stringify(x) === JSON.stringify(q.a)));
          }
        }
      }
      const p = g.actor >= 0 ? g.actor : 0;
      E.apply(g, p, E.botAction(g, p));
    }
  }
});

/* ---------------- bots ---------------- */
function playMatch(seed, n, ai, handOnly = true) {
  const s = E.trainingCreate("canasta", n, seed);
  s.ai = ai;
  s.handOnly = handOnly;
  let k = 0;
  const log = [];
  while (s.phase !== "end") {
    if (++k > 20000) throw Error("stall at seed " + seed);
    const p = s.actor < 0 ? k % n : s.actor;
    const a = E.trainingBot(s, p);
    if (!a || !E.trainingApply(s, p, a)) throw Error("bad bot move " + JSON.stringify(a) + " at seed " + seed);
    log.push(p + JSON.stringify(a));
  }
  return { s, log };
}
test("bots: " + N + " matches across levels, personas and 2 to 4 players, no errors or stalls", () => {
  const levels = ["casual", "normal", "expert"];
  let hands = 0,
    outs = 0,
    canastas = 0,
    concealed = 0;
  const t0 = Date.now();
  for (let i = 0; i < N; i++) {
    const n = 2 + (i % 3);
    const ai = Array.from({ length: n }, (_, k) => ({ level: levels[(i + k) % 3], persona: B.ORDER[(i * 3 + k) % 4] }));
    // one match in twenty is played to 5,000; the rest are single hands
    const full = i % 20 === 0 && !ai.some((x) => x.level === "expert");
    const { s } = playMatch(9000 + i, n, ai, !full);
    assert.equal(allCards(s).length, 108, "no card lost or duplicated");
    hands += s.history.length;
    outs += s.history.filter((h) => h.outBy >= 0).length;
    concealed += s.history.filter((h) => h.how === "concealed").length;
    canastas += s.stats.canastas.reduce((a, b) => a + b, 0);
    if (full) assert.ok(Math.max(...s.totals) >= 5000);
  }
  console.log(`  ${N} matches, ${hands} hands (went out ${outs}, concealed ${concealed}, canastas ${canastas}) in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  assert.ok(outs > hands * 0.6, "most hands end with someone going out");
  assert.ok(canastas > hands);
});
test("bots: the same seed plays the same match (determinism)", () => {
  for (const seed of [3, 17]) {
    const ai = [{ level: "expert", persona: "tricky" }, { level: "casual", persona: "bold" }];
    const a = playMatch(seed, 2, ai),
      b = playMatch(seed, 2, ai);
    assert.deepEqual(a.log, b.log);
    assert.deepEqual(a.s.result.rows, b.s.result.rows);
  }
});
test("bots: stronger levels score more (paired deals)", () => {
  const margin = (lvA, lvB, n) => {
    let sum = 0;
    for (let i = 0; i < n; i++)
      for (const flip of [0, 1]) {
        const ai = flip ? [{ level: lvB }, { level: lvA }] : [{ level: lvA }, { level: lvB }];
        const { s } = playMatch(7000 + i, 2, ai);
        const r = s.result.rows,
          me = flip ? 1 : 0;
        sum += r[me].total - r[1 - me].total;
      }
    return sum / (2 * n);
  };
  const nc = margin("normal", "casual", 60);
  console.log("  normal vs casual: " + nc.toFixed(0) + " points per hand");
  assert.ok(nc > 50, "normal beats casual");
  const en = margin("expert", "normal", 30);
  console.log("  expert vs normal: " + en.toFixed(0) + " points per hand");
  assert.ok(en > 0, "expert beats normal");
});
test("bots: expert decisions stay inside a phone time budget", () => {
  let worst = 0,
    total = 0,
    n = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const s = E.create("canasta", 2 + (seed % 3), seed);
    s.ai = Array.from({ length: s.n }, () => ({ level: "expert" }));
    s.handOnly = true;
    let k = 0;
    while (s.phase !== "end" && k++ < 600) {
      const t = process.hrtime.bigint();
      const a = E.botAction(s, s.actor);
      const ms = Number(process.hrtime.bigint() - t) / 1e6;
      worst = Math.max(worst, ms);
      total += ms;
      n++;
      E.apply(s, s.actor, a);
    }
  }
  console.log(`  expert move: mean ${(total / n).toFixed(1)} ms, worst ${worst.toFixed(0)} ms`);
  assert.ok(worst < 600);
});

/* ---------------- Coach Max ---------------- */
test("Coach Max: lessons are legal and match what Max recommends; drills and review plugin", () => {
  const CL = require(path.join(ROOT, "coach-lessons.js"));
  const xs = CL.exercises.canasta;
  assert.ok(xs && xs.length >= 4);
  for (const x of xs) {
    const s = x.build();
    assert.equal(s.actor, 0, x.title);
    assert.ok(CL.checkLesson("canasta", x, x.good, s), x.title + ": answer legal");
    const want = CL.legalOption(s, x.options[x.good]);
    assert.deepEqual(M.coach.recommend(E.view(s, 0)), want, x.title + ": Max recommends the answer");
    assert.ok(M.coach.why(E.view(s, 0), want).length > 20);
  }
  const ds = M.coach.drills({ option: (label, type, card = null, extra = {}) => ({ label, type, card, ...extra }) });
  const tags = new Set(ds.map((d) => d.tag));
  for (const t of CUGames.get("canasta").coach.tags) assert.ok(tags.has(t), "drill for " + t);
  for (const d of ds) assert.equal(d.build().actor, 0, d.id);
  const A = M.analyzer;
  assert.equal(A.score({ phase: "end", result: null }, 0), 0.5);
  assert.ok(A.score({ n: 2, result: { rows: [{ total: 900 }, { total: 100 }] } }, 0) > 0.9);
  assert.equal(A.tag({ a: { type: "draw" }, b: { type: "pickup" } }), "pile-control");
  assert.equal(A.tag({ a: { type: "discard" }, b: { type: "goout" }, view: {} }), "meld-timing");
});

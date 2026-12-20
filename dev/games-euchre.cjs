// Run: node --test dev/games-euchre.cjs        (GAMES_N=4000 for the long bot run; default 1200 matches)
// 7.2 Euchre (party-games/euchre.js): registry entry, rules and scoring, trick winner against an independent
// ranking, view privacy, bots (levels, personas, determinism, strength, time per move) and Coach Max content.
"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict");
const fs = require("fs"),
  path = require("path");
const ROOT = path.join(__dirname, "..");
const E = require(path.join(ROOT, "party-engine.js"));
const CUGames = require(path.join(ROOT, "games-meta.js"));
const B = require(path.join(ROOT, "party-games", "bots.js"));
const { loadUI, renderAll } = require("./games-ep-table.cjs");
const G = E.module("euchre");
const L = G.lib;
const N = +process.env.GAMES_N || 1200;

const R = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"],
  SU = ["♠", "♥", "♦", "♣"];
const card = (code) => {
  const r = code.slice(0, -1),
    s = code.slice(-1),
    v = R.indexOf(r);
  assert.ok(v >= 7 && SU.includes(s), "bad card " + code);
  return { r, s, v, id: SU.indexOf(s) * 13 + v };
};
const hand = (str) => str.split(/\s+/).filter(Boolean).map(card);
const ids = (cs) => cs.map((c) => c.id).sort((a, b) => a - b);

// Plays bot moves (seat 0 for the 'hand' phase) until the predicate holds.
function botUntil(s, stop, cap = 400) {
  for (let n = 0; n < cap && !stop(s); n++) {
    const p = s.actor < 0 ? 0 : s.actor;
    assert.ok(E.apply(s, p, E.botAction(s, p)), "bot move refused in " + s.phase);
  }
  assert.ok(stop(s), "state never reached");
}
const fresh = (seed, ai) => {
  const s = E.create("euchre", 4, seed);
  s.ai = ai || [0, 1, 2, 3].map(() => ({ level: "normal" }));
  return s;
};

/* ---------------- registry ---------------- */
test("registry: Euchre entry, files, rules, achievements, stats and service worker", () => {
  const m = CUGames.get("euchre");
  assert.ok(m, "games-meta.js defines euchre");
  assert.equal(m.name, "Euchre");
  assert.deepEqual([m.players.min, m.players.max], [4, 4]);
  assert.equal(m.files.engine, "party-games/euchre.js");
  assert.equal(m.files.ui, "party-games/euchre-pinochle-ui.js");
  for (const f of Object.values(m.files)) assert.ok(fs.existsSync(path.join(ROOT, f)), f);
  const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  for (const f of ["euchre.js", "euchre-pinochle-ui.js"]) assert.ok(sw.includes("./party-games/" + f + "?v="), "sw.js caches " + f);
  assert.ok(fs.readFileSync(path.join(ROOT, "party-games", "index.js"), "utf8").includes("euchre.js"));
  const rules = CUGames.rules("euchre");
  assert.ok(rules.length >= 6 && rules.every((r) => r.title && r.text && r.text.length > 40));
  assert.ok(/bower/i.test(JSON.stringify(rules)) && /alone/i.test(JSON.stringify(rules)));
  // achievement metrics come from the module's public stats
  const s = fresh(5);
  s.history = [
    { hand: 1, kind: "march", maker: 0, alone: false },
    { hand: 2, kind: "alone-march", maker: 2, alone: true },
    { hand: 3, kind: "euchred", maker: 1, alone: false },
  ];
  const st = m.stats(E.view(s, 2), 2);
  assert.deepEqual(st, { euchreMarch: 2, euchreAlone: 1, euchreEuchre: 1 });
  assert.deepEqual(m.stats(E.view(s, 1), 1), { euchreMarch: 0, euchreAlone: 0, euchreEuchre: 0 });
});

/* ---------------- cards and tricks ---------------- */
test("bowers: the jack of trump, then the other jack of the same color, both count as trump", () => {
  const t = "♥";
  assert.equal(L.suitOf(card("J♦"), t), "♥");
  assert.equal(L.suitOf(card("J♠"), t), "♠");
  assert.ok(L.isTrump(card("J♦"), t) && !L.isTrump(card("J♣"), t));
  const order = hand("J♥ J♦ A♥ K♥ Q♥ 10♥ 9♥");
  for (let i = 0; i + 1 < order.length; i++) assert.ok(L.beats(order[i], order[i + 1], "♥", t), order[i].r + order[i].s + " beats " + order[i + 1].r + order[i + 1].s);
  // the 9 of trump beats the ace of the suit led; an off-suit ace never wins
  assert.ok(L.beats(card("9♥"), card("A♠"), "♠", t));
  assert.ok(!L.beats(card("A♣"), card("9♠"), "♠", t));
  // spades trump: J♣ is the left bower
  assert.equal(L.winnerOf([{ p: 0, card: card("A♠") }, { p: 1, card: card("J♣") }, { p: 2, card: card("K♠") }, { p: 3, card: card("Q♠") }], "♠"), 1);
});
test("trick winner agrees with an independent ranking on 5000 random tricks", () => {
  const all = L.allCards();
  const r = B.rng(91);
  const same = { "♠": "♣", "♣": "♠", "♥": "♦", "♦": "♥" };
  const rank = { 9: 0, 10: 1, J: 2, Q: 3, K: 4, A: 5 };
  const key = (c, t, led) => {
    if (c.r === "J" && c.s === t) return 300;
    if (c.r === "J" && c.s === same[t]) return 299;
    if (c.s === t) return 200 + rank[c.r];
    if (c.s === led) return 100 + rank[c.r];
    return 0;
  };
  for (let k = 0; k < 5000; k++) {
    const t = SU[Math.floor(r() * 4)];
    const pool = all.slice();
    const n = 3 + (k % 2);
    const trick = [];
    for (let i = 0; i < n; i++) trick.push({ p: (k + i) % 4, card: pool.splice(Math.floor(r() * pool.length), 1)[0] });
    const lc = trick[0].card,
      led = lc.r === "J" && lc.s === same[t] ? t : lc.s;
    let best = trick[0];
    for (const x of trick) if (key(x.card, t, led) > key(best.card, t, led)) best = x;
    assert.equal(L.winnerOf(trick, t), best.p);
  }
});
test("follow suit: the left bower belongs to trump, not to its printed suit", () => {
  const s = fresh(3);
  Object.assign(s, { phase: "play", trump: "♥", maker: 1, actor: 0, trick: [{ p: 3, card: card("K♦") }] });
  s.h[0] = hand("J♦ 9♣ A♠");
  assert.deepEqual(ids(L.playable(s, 0)), ids(hand("J♦ 9♣ A♠")), "no real diamond: any card");
  s.h[0] = hand("J♦ 10♦ 9♣");
  assert.deepEqual(ids(L.playable(s, 0)), ids(hand("10♦")), "must follow with the 10♦, the J♦ is a heart");
  s.trick = [{ p: 3, card: card("9♥") }];
  assert.deepEqual(ids(L.playable(s, 0)), ids(hand("J♦")), "a heart lead: the left bower must follow");
  s.trick = [{ p: 3, card: card("J♦") }]; // leading the left bower leads trump
  s.h[0] = hand("A♥ 10♦");
  assert.deepEqual(ids(L.playable(s, 0)), ids(hand("A♥")));
  assert.equal(E.apply(s, 0, { type: "play", id: card("10♦").id }), false, "renege refused");
});

/* ---------------- bidding ---------------- */
test("bidding: order up, the dealer buries a card, play starts left of the dealer", () => {
  const s = fresh(11);
  const d = s.dealer,
    up = s.up;
  assert.equal(s.phase, "bid1");
  assert.equal(s.actor, (d + 1) % 4);
  assert.equal(E.apply(s, d, { type: "order" }), false, "out of turn");
  assert.equal(E.apply(s, s.actor, { type: "order", extra: 1 }), false, "extra keys refused");
  assert.ok(E.apply(s, s.actor, { type: "order" }));
  assert.equal(s.trump, up.s);
  assert.equal(s.maker, (d + 1) % 4);
  assert.equal(s.phase, "discard");
  assert.equal(s.actor, d);
  assert.equal(s.h[d].length, 6);
  assert.ok(s.h[d].some((c) => c.id === up.id), "the dealer holds the upcard");
  const bury = s.h[d].find((c) => c.id !== up.id);
  assert.equal(E.apply(s, d, { type: "discard", id: 999 }), false);
  assert.ok(E.apply(s, d, { type: "discard", id: bury.id }));
  assert.equal(s.h[d].length, 5);
  assert.deepEqual(E.view(s, d).buried.map((c) => c.id), [bury.id], "the dealer sees the buried card");
  for (const q of [0, 1, 2, 3].filter((q) => q !== d)) assert.deepEqual(E.view(s, q).buried, [], "seat " + q + " does not");
  assert.equal(s.phase, "play");
  assert.equal(s.actor, (d + 1) % 4);
});
test("bidding: round two turns the card down, its suit cannot be named, stick the dealer", () => {
  const s = fresh(12);
  const d = s.dealer,
    turned = s.up.s;
  for (let i = 0; i < 4; i++) assert.ok(E.apply(s, s.actor, { type: "pass" }));
  assert.equal(s.phase, "bid2");
  assert.equal(s.turnedDown, turned);
  assert.equal(s.actor, (d + 1) % 4);
  assert.equal(E.apply(s, s.actor, { type: "call", color: turned }), false, "the turned-down suit is refused");
  assert.ok(!E.legal(s, s.actor).some((a) => a.color === turned));
  for (let i = 0; i < 3; i++) assert.ok(E.apply(s, s.actor, { type: "pass" }));
  assert.equal(s.actor, d);
  assert.ok(!E.legal(s, d).some((a) => a.type === "pass"), "the dealer must name a suit");
  assert.equal(E.apply(s, d, { type: "pass" }), false);
  const other = SU.find((x) => x !== turned);
  assert.ok(E.apply(s, d, { type: "call", color: other }));
  assert.equal(s.trump, other);
  assert.equal(s.phase, "play");
  assert.ok(s.h.every((h) => h.length === 5), "nobody picks up in round two");
});
test("going alone: the partner sits out, tricks have three cards, the dealer's partner alone skips the pickup", () => {
  let s = fresh(13);
  const d = s.dealer,
    caller = (d + 1) % 4;
  assert.ok(E.apply(s, caller, { type: "alone" }));
  assert.equal(s.out, (caller + 2) % 4);
  assert.ok(E.apply(s, d, { type: "discard", id: s.h[d][0].id }));
  const seen = new Set();
  botUntil(s, (x) => x.trick.length === 3 || x.lastTrick, 20);
  for (const x of s.lastTrick ? s.lastTrick.cards : s.trick) seen.add(x.p);
  assert.ok(!seen.has(s.out), "the partner never plays");
  if (s.lastTrick) assert.equal(s.lastTrick.cards.length, 3);
  // the dealer's partner goes alone: the dealer sits out and nobody picks up the card
  s = fresh(14);
  const dd = s.dealer;
  while (s.actor !== (dd + 2) % 4) assert.ok(E.apply(s, s.actor, { type: "pass" }));
  assert.ok(E.apply(s, s.actor, { type: "alone" }));
  assert.equal(s.out, dd);
  assert.equal(s.phase, "play");
  assert.equal(s.upTaken, false);
  assert.equal(s.h[dd].length, 5);
  assert.notEqual(s.actor, dd);
});

/* ---------------- scoring ---------------- */
test("scoring: 3-4 tricks 1, march 2, alone march 4, euchred 2 to the defenders; game to 10", () => {
  assert.deepEqual(L.handPoints(3, false), { kind: "made", makers: 1, defenders: 0 });
  assert.deepEqual(L.handPoints(4, true), { kind: "made", makers: 1, defenders: 0 });
  assert.deepEqual(L.handPoints(5, false), { kind: "march", makers: 2, defenders: 0 });
  assert.deepEqual(L.handPoints(5, true), { kind: "alone-march", makers: 4, defenders: 0 });
  assert.deepEqual(L.handPoints(2, false), { kind: "euchred", makers: 0, defenders: 2 });
  assert.deepEqual(L.handPoints(0, true), { kind: "euchred", makers: 0, defenders: 2 });
  // play real hands and check the books against the tricks taken
  for (let seed = 1; seed <= 60; seed++) {
    const s = fresh(seed);
    s.score = [9, 9];
    botUntil(s, (x) => x.phase === "hand" || x.phase === "end");
    const r = s.result;
    const made = r.tricks[r.maker] + r.tricks[(r.maker + 2) % 4];
    assert.equal(r.tricks.reduce((a, b) => a + b, 0), 5);
    assert.equal(made, r.makerTricks);
    const hp = L.handPoints(made, r.alone);
    const mt = r.maker % 2;
    assert.equal(r.points[mt], hp.makers);
    assert.equal(r.points[1 - mt], hp.defenders);
    assert.deepEqual(s.score, [9 + r.points[0], 9 + r.points[1]]);
    assert.equal(s.phase, "end", "someone reached 10");
    const w = s.final.winner;
    assert.ok(s.score[w] >= 10 && s.score[w] > s.score[1 - w]);
    assert.deepEqual(s.winners, [w, w + 2]);
    assert.equal(s.final.shutout, false);
  }
});
test("next hand: any seat may start it, the deal passes to the left, a hand-only game ends after one hand", () => {
  const s = fresh(21);
  const d = s.dealer;
  botUntil(s, (x) => x.phase === "hand");
  assert.deepEqual(E.legal(s, (d + 3) % 4), [{ type: "next" }]);
  assert.ok(E.apply(s, (d + 3) % 4, { type: "next" }));
  assert.equal(s.dealer, (d + 1) % 4);
  assert.equal(s.hand, 2);
  assert.ok(s.h.every((h) => h.length === 5) && s.deck.length === 4);
  const t = fresh(22);
  t.handOnly = true;
  botUntil(t, (x) => x.phase === "end");
  assert.equal(t.winners.length, 2);
});

/* ---------------- privacy ---------------- */
test("a player's view shows no hidden cards: other hands, the kitty, the buried card", () => {
  for (let seed = 1; seed < 50; seed++) {
    const s = fresh(seed);
    s.handOnly = seed % 2 === 0;
    let n = 0;
    while (s.phase !== "end" && n++ < 400) {
      const hidden = (q) => {
        const out = [];
        for (let o = 0; o < 4; o++) if (o !== q) out.push(...s.h[o]);
        out.push(...s.deck.filter((c) => c.id !== s.up.id));
        if (q !== s.dealer) out.push(...s.discard);
        return out;
      };
      for (let q = 0; q < 4; q++) {
        const v = E.view(s, q);
        assert.deepEqual(ids(v.hand), ids(s.h[q]));
        const json = JSON.stringify(v);
        for (const c of hidden(q)) {
          // the upcard picked up by the dealer is public knowledge
          if (s.upTaken && c.id === s.up.id) continue;
          assert.ok(!new RegExp('"id":' + c.id + "[,}]").test(json), "seat " + q + " sees " + c.r + c.s + " in " + s.phase);
        }
      }
      const p = s.actor < 0 ? 0 : s.actor;
      E.apply(s, p, E.botAction(s, p));
    }
  }
});

/* ---------------- bots ---------------- */
function playMatch(seed, ai, handOnly = false) {
  const s = E.trainingCreate("euchre", 4, seed);
  s.ai = ai;
  s.handOnly = handOnly;
  let n = 0;
  const log = [];
  while (s.phase !== "end") {
    if (++n > 6000) throw Error("stall at seed " + seed);
    const p = s.actor < 0 ? n % 4 : s.actor;
    const a = E.trainingBot(s, p);
    if (!a || !E.trainingApply(s, p, a)) throw Error("bad bot move " + JSON.stringify(a) + " at seed " + seed);
    log.push(p + JSON.stringify(a));
  }
  return { s, log };
}
test("bots: " + N + " matches across levels and personas, no errors or stalls", () => {
  const levels = ["casual", "normal", "expert"],
    personas = B.ORDER;
  const kinds = { made: 0, march: 0, "alone-march": 0, euchred: 0 };
  let hands = 0,
    alone = 0,
    stick = 0;
  const t0 = Date.now();
  for (let i = 0; i < N; i++) {
    const ai = [0, 1, 2, 3].map((k) => ({ level: levels[(i + k) % 3], persona: personas[(i + k * 3) % 4] }));
    // a full match in one of four; the rest are single hands (expert play searches and is slower)
    const { s } = playMatch(3000 + i, ai, i % 4 !== 0);
    for (const h of s.history) {
      kinds[h.kind]++;
      if (h.alone) alone++;
    }
    hands += s.history.length;
    stick += s.calls.filter((c) => c.round === 2 && c.p === s.dealer && c.t !== "pass").length;
    if (i % 4 === 0) assert.ok(s.final && (s.final.winner < 0 || s.score[s.final.winner] >= 10 || s.hand >= 80));
    assert.ok(s.winners.length === 0 || s.winners.length === 2);
  }
  console.log(`  ${N} matches, ${hands} hands ${JSON.stringify(kinds)}, alone ${alone}, dealer named trump in round two ${stick} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  assert.ok(kinds.made && kinds.march && kinds.euchred && kinds["alone-march"] && alone && stick);
});
test("bots: the same seed plays the same match (determinism)", () => {
  for (const seed of [3, 17, 99]) {
    const ai = [{ level: "expert", persona: "tricky" }, { level: "casual", persona: "bold" }, { level: "normal", persona: "steady" }, { level: "expert", persona: "cautious" }];
    const a = playMatch(seed, ai, true),
      b = playMatch(seed, ai, true);
    assert.deepEqual(a.log, b.log);
    assert.deepEqual(a.s.result, b.s.result);
  }
});
test("bots: stronger levels score more (paired deals, each side plays both seats)", () => {
  const margin = (lvA, lvB, n) => {
    let sum = 0;
    for (let i = 0; i < n; i++)
      for (const side of [0, 1]) {
        const ai = [0, 1, 2, 3].map((p) => ({ level: p % 2 === side ? lvA : lvB, persona: "steady" }));
        const { s } = playMatch(7000 + i, ai, true);
        sum += s.result.points[side] - s.result.points[1 - side];
      }
    return sum / (2 * n);
  };
  const nc = margin("normal", "casual", 400);
  console.log("  normal vs casual: " + nc.toFixed(3) + " points per hand");
  assert.ok(nc > 0.05, "normal beats casual");
  const en = margin("expert", "normal", 250);
  console.log("  expert vs normal: " + en.toFixed(3) + " points per hand");
  assert.ok(en > -0.05, "expert is not weaker than normal");
});
test("bots: expert decisions stay inside a phone time budget", () => {
  let worst = 0,
    total = 0,
    n = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const s = fresh(seed, [0, 1, 2, 3].map(() => ({ level: "expert" })));
    s.handOnly = true;
    while (s.phase !== "end") {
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

/* ---------------- Coach Max ---------------- */
test("Coach Max: lessons are legal and Max recommends the answer; drills, topics and review rules", () => {
  const CL = require(path.join(ROOT, "coach-lessons.js"));
  const xs = CL.exercises.euchre;
  assert.ok(xs && xs.length >= 4, "lessons registered");
  for (const x of xs) {
    const s = x.build();
    assert.equal(s.actor, 0, x.title);
    assert.ok(CL.checkLesson("euchre", x, x.good, s), x.title + ": answer legal");
    const want = CL.legalOption(s, x.options[x.good]);
    assert.deepEqual(G.coach.recommend(E.view(s, 0)), want, x.title + ": Max recommends the answer");
    assert.ok(G.coach.why(E.view(s, 0), want).length > 20);
  }
  const ds = G.coach.drills({ option: (label, type, card = null, extra = {}) => ({ label, type, card, ...extra }) });
  assert.ok(ds.length >= 6);
  const tags = new Set(ds.map((d) => d.tag));
  for (const t of CUGames.get("euchre").coach.tags) assert.ok(tags.has(t), "a drill for " + t);
  assert.ok(G.coach.topics.length >= 3 && G.coach.goal.length > 20);
  assert.ok(G.analyzer && typeof G.analyzer.score === "function" && typeof G.analyzer.tag === "function");
});

/* ---------------- table (UI plugin) ---------------- */
test("table plugin: registers both games and renders every phase without throwing", () => {
  const ui = loadUI();
  assert.ok(ui.euchre && ui.pinochle);
  for (let seed = 1; seed <= 6; seed++) {
    const s = fresh(seed);
    let n = 0;
    while (s.phase !== "end" && n++ < 200) {
      const v = E.view(s, 0);
      renderAll(ui.euchre, v);
      const p = s.actor < 0 ? 0 : s.actor;
      E.apply(s, p, E.botAction(s, p));
    }
    renderAll(ui.euchre, E.view(s, 0), true);
  }
});

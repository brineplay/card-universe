// Run: node --test dev/games-bridge.cjs        (BRIDGE_N=3000 for a longer bot run; default 1000 matches)
// Contract Bridge (party-games/bridge.js): scoring table, Chicago vulnerability, the auction, declarer and dummy,
// the play, the match, what each seat may see, the bots (rules, speed, strength), Coach Max content and the
// registry entry.
"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict");
const fs = require("fs"),
  path = require("path");
const ROOT = path.join(__dirname, "..");
const E = require(path.join(ROOT, "party-engine.js"));
const CUGames = require(path.join(ROOT, "games-meta.js"));
require(path.join(ROOT, "party-games", "bots.js"));
require(path.join(ROOT, "party-games", "bridge.js"));
const M = E.module("bridge");
const L = M.lib;
const N = +process.env.BRIDGE_N || 1000;

const R = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"],
  SU = { S: "♠", H: "♥", D: "♦", C: "♣" };
const card = (code) => {
  const r = code.slice(0, -1),
    s = SU[code.slice(-1)],
    v = R.indexOf(r);
  assert.ok(v >= 0 && s, "bad card " + code);
  return { r, s, v, id: "♠♥♦♣".indexOf(s) * 13 + v };
};
const idOf = (code) => card(code).id;
const act = (s, p, a) => assert.ok(E.apply(s, p, a), "refused " + JSON.stringify(a) + " by seat " + p);
const call = (x) => (x === "P" ? { type: "pass" } : x === "X" ? { type: "double" } : x === "XX" ? { type: "redouble" } : { type: "bid", bid: x });
const calls = (s, list) => list.forEach((x) => act(s, s.actor, call(x)));
const play = (s, code) => act(s, s.actor, { type: "play", id: idOf(code) });
// A deal with every hand given: South all spades, West all hearts, North all diamonds, East all clubs, unless
// other hands are named.
const SOLID = { 0: R.map((r) => r + "S").join(" "), 1: R.map((r) => r + "H").join(" "), 2: R.map((r) => r + "D").join(" "), 3: R.map((r) => r + "C").join(" ") };
const deal = (spec) => {
  const s = L.position(Object.assign({ seed: 7, dealer: 0, hands: SOLID }, spec))();
  s.handOnly = false;
  s.deals = 4;
  return s;
};

/* ---------------- registry ---------------- */
test("registry: entry, files, service worker, seats and achievements", () => {
  const m = CUGames.get("bridge");
  assert.ok(m, "games-meta entry");
  assert.equal(M.name, m.name);
  assert.deepEqual(m.players, { min: 4, max: 4, default: 4 });
  const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  for (const f of Object.values(m.files)) {
    assert.ok(fs.existsSync(path.join(ROOT, f)), f);
    assert.ok(sw.includes("./" + f + "?v="), f + " in sw.js ASSETS");
  }
  for (let n = 2; n <= 6; n++) assert.equal(M.compatible(n), n === 4);
  assert.ok(m.rules.length >= 6 && m.rules.every((r) => r.t[0] && r.x[0] && r.x[1]));
  for (const x of m.ach.extra) assert.ok(x.desc[0].includes("{n}") && x.desc[1].includes("{n}"), x.metric);
  const st = m.stats({ stats: { declared: [3, 0, 0, 0], made: [2, 0, 0, 0], games: [1, 0, 1, 0], slams: [1, 0, 1, 0], sets: [0, 4, 0, 4] } }, 0);
  assert.deepEqual(st, { bridgeMade: 2, bridgeGames: 1, bridgeSlams: 1, bridgeSets: 0 });
  assert.deepEqual(m.stats(null, 1), { bridgeMade: 0, bridgeGames: 0, bridgeSlams: 0, bridgeSets: 0 });
});

/* ---------------- scoring ---------------- */
const sc = (l, st, d, v, tk) => L.contractScore({ level: l, strain: st, doubled: d }, v, tk);
test("scoring: contracts made", () => {
  assert.equal(sc(1, "N", 0, false, 7), 90);
  assert.equal(sc(2, "S", 0, false, 9), 140);
  assert.equal(sc(3, "N", 0, false, 9), 400);
  assert.equal(sc(3, "N", 0, true, 10), 630);
  assert.equal(sc(4, "H", 0, false, 10), 420);
  assert.equal(sc(4, "S", 0, true, 11), 650);
  assert.equal(sc(5, "D", 0, false, 11), 400);
  assert.equal(sc(3, "D", 0, false, 10), 130);
  assert.equal(sc(6, "C", 0, false, 12), 920);
  assert.equal(sc(6, "S", 0, true, 12), 1430);
  assert.equal(sc(7, "N", 0, true, 13), 2220);
  assert.equal(sc(7, "H", 0, false, 13), 1510);
});
test("scoring: doubled and redoubled contracts made", () => {
  assert.equal(sc(2, "H", 1, false, 8), 470); // doubled into game
  assert.equal(sc(2, "S", 1, true, 9), 870);
  assert.equal(sc(1, "N", 1, false, 8), 280);
  assert.equal(sc(1, "C", 2, false, 7), 230);
  assert.equal(sc(4, "S", 1, false, 10), 590);
  assert.equal(sc(4, "S", 2, true, 10), 1080);
});
test("scoring: undertricks", () => {
  assert.equal(sc(3, "N", 0, false, 7), -100);
  assert.equal(sc(3, "N", 0, true, 7), -200);
  assert.equal(sc(4, "H", 1, false, 9), -100);
  assert.equal(sc(4, "H", 1, false, 8), -300);
  assert.equal(sc(4, "H", 1, false, 7), -500);
  assert.equal(sc(4, "H", 1, false, 6), -800);
  assert.equal(sc(4, "H", 1, false, 5), -1100);
  assert.equal(sc(4, "H", 1, true, 9), -200);
  assert.equal(sc(4, "H", 1, true, 8), -500);
  assert.equal(sc(4, "H", 1, true, 7), -800);
  assert.equal(sc(4, "H", 2, true, 9), -400);
  assert.equal(sc(4, "H", 2, false, 8), -600);
});
test("vulnerability: the Chicago cycle, the dealer moves left each deal", () => {
  assert.deepEqual(L.vulnerabilityFor(0, 0), [false, false]);
  assert.deepEqual(L.vulnerabilityFor(1, 1), [false, true]);
  assert.deepEqual(L.vulnerabilityFor(2, 2), [true, false]);
  assert.deepEqual(L.vulnerabilityFor(3, 3), [true, true]);
  const s = E.create("bridge", 4, 11);
  const d0 = s.dealer;
  assert.deepEqual(s.vul, [false, false]);
  calls(s, ["P", "P", "P", "P"]);
  assert.equal(s.phase, "hand");
  act(s, 0, { type: "next" });
  assert.equal(s.dealer, (d0 + 1) % 4);
  assert.equal(s.vul[s.dealer % 2], true);
  assert.equal(s.vul[1 - (s.dealer % 2)], false);
});

/* ---------------- the deal and the auction ---------------- */
test("deal: 13 cards each, 52 different cards, the dealer calls first", () => {
  for (let seed = 1; seed < 30; seed++) {
    const s = E.create("bridge", 4, seed);
    assert.ok(s.h.every((h) => h.length === 13));
    assert.equal(new Set(s.h.flat().map((c) => c.id)).size, 52);
    assert.equal(s.actor, s.dealer);
    assert.equal(s.phase, "auction");
  }
});
test("auction: bids go up, double only the other side's bid, redouble only their double", () => {
  const s = deal({});
  assert.equal(s.actor, 0);
  calls(s, ["1S"]);
  const w = E.legal(s, 1);
  assert.ok(w.some((a) => a.type === "double") && !w.some((a) => a.type === "redouble"));
  assert.ok(!w.some((a) => a.type === "bid" && a.bid === "1H"), "1♥ is lower than 1♠");
  assert.ok(w.some((a) => a.type === "bid" && a.bid === "1N"));
  assert.ok(!E.apply(s, 1, call("1H")));
  assert.ok(!E.apply(s, 2, call("P")), "out of turn");
  assert.ok(!E.apply(s, 1, { type: "bid", bid: "8S" }) && !E.apply(s, 1, { type: "bid", bid: "1Z" }) && !E.apply(s, 1, { type: "bid", bid: "2S", x: 1 }));
  calls(s, ["X"]);
  assert.ok(!E.legal(s, 2).some((a) => a.type === "double"), "no double of a double");
  assert.ok(E.legal(s, 2).some((a) => a.type === "redouble"));
  calls(s, ["XX"]);
  assert.ok(!E.legal(s, 3).some((a) => a.type === "double" || a.type === "redouble"));
  calls(s, ["P", "P", "P"]);
  assert.equal(s.phase, "play");
  assert.deepEqual({ ...s.contract }, { level: 1, strain: "S", declarer: 0, doubled: 2 });
  // partner may not double partner
  const t = deal({});
  calls(t, ["1S", "P"]);
  assert.ok(!E.legal(t, 2).some((a) => a.type === "double"));
});
test("auction: four passes throw the deal in with no score", () => {
  const s = deal({});
  calls(s, ["P", "P", "P", "P"]);
  assert.equal(s.phase, "hand");
  assert.equal(s.result.contract, null);
  assert.deepEqual(s.result.score, [0, 0]);
  assert.deepEqual(s.totals, [0, 0]);
  assert.deepEqual(E.legal(s, 3), [{ type: "next" }]);
});
test("declarer: the first of the winning side to name the strain; left of declarer leads; dummy shows after the lead", () => {
  const s = deal({});
  // South bids spades first, North raises: South declares even though North made the last bid
  calls(s, ["1S", "P", "3S", "P", "4S", "P", "P", "P"]);
  assert.equal(s.declarer, 0);
  assert.equal(s.dummy, 2);
  assert.equal(s.seatToPlay, 1, "West leads");
  const v1 = E.view(s, 1);
  assert.deepEqual(v1.visible, {}, "dummy is hidden before the opening lead");
  play(s, "AH");
  for (const p of [0, 1, 3]) assert.deepEqual(Object.keys(E.view(s, p).visible), ["2"], "seat " + p + " sees dummy");
  assert.equal(E.view(s, 2).hand.length, 13, "dummy sees its own hand");
  // North names notrump first, South raises notrump: North declares
  const t = deal({});
  calls(t, ["1C", "P", "1N", "P", "3N", "P", "P", "P"]);
  assert.equal(t.declarer, 2);
  assert.equal(t.seatToPlay, 3);
});
test("play: follow suit when you can; trumps win; otherwise the highest card of the suit led", () => {
  const s = deal({
    hands: { 0: "AS KS QS 2S AH 2H 3H 4H 5H 6H 7H 8H 9H", 1: "JS 10S 9S 8S 7S 6S 5S 4S 3S KH QH JH 10H", 2: "AD KD QD JD 10D 9D 8D 7D 6D 5D 4D 3D 2D", 3: R.map((r) => r + "C").join(" ") },
  });
  calls(s, ["1S", "P", "P", "P"]);
  assert.equal(s.seatToPlay, 1);
  play(s, "KH");
  // North (dummy) has no hearts: anything goes; South controls dummy
  assert.equal(s.actor, 0);
  assert.equal(E.legal(s, 0).length, 13);
  play(s, "2D");
  assert.equal(s.actor, 3);
  play(s, "2C");
  // South must follow hearts
  assert.ok(E.legal(s, 0).every((a) => s.h[0].find((c) => c.id === a.id).s === "♥"));
  assert.ok(!E.apply(s, 0, { type: "play", id: idOf("AS") }));
  play(s, "AH");
  assert.equal(s.tricks[0], 1, "South's ace wins");
  assert.equal(s.seatToPlay, 0);
  // a ruff: South leads a heart, West follows, North and East discard
  play(s, "2H");
  play(s, "QH");
  play(s, "3D");
  play(s, "3C");
  assert.equal(s.tricks[1], 1, "West's queen wins");
  play(s, "3S"); // West leads a trump
  play(s, "4D");
  play(s, "4C");
  play(s, "QS");
  assert.equal(s.tricks[0], 2);
  assert.equal(L.trickWinner([{ p: 0, card: card("2H") }, { p: 1, card: card("AC") }, { p: 2, card: card("3S") }, { p: 3, card: card("KH") }], "♠"), 2);
  assert.equal(L.trickWinner([{ p: 0, card: card("2H") }, { p: 1, card: card("AC") }, { p: 2, card: card("3S") }, { p: 3, card: card("KH") }], null), 3);
});
test("a full deal is scored and the next deal starts with the next dealer", () => {
  const s = deal({});
  calls(s, ["7S", "P", "P", "P"]); // South holds all the spades: 13 tricks
  while (s.phase === "play") act(s, s.actor, E.legal(s, s.actor)[0]);
  assert.equal(s.phase, "hand");
  assert.equal(s.result.tricks, 13);
  assert.equal(s.result.result, 0);
  assert.equal(s.result.score[0], 1510);
  assert.deepEqual(s.totals, [1510, 0]);
  assert.equal(E.view(s, 1).result.hands.length, 4, "after the deal all hands are shown");
  act(s, 2, { type: "next" });
  assert.equal(s.phase, "auction");
  assert.equal(s.dealer, 1);
  assert.equal(s.dealNo, 1);
});
test("match: four deals, the side with more points wins", () => {
  const s = E.create("bridge", 4, 3);
  s.ai = [null, { level: "casual" }, { level: "casual" }, { level: "casual" }];
  let n = 0;
  while (s.phase !== "end" && n++ < 2000) {
    const p = s.phase === "hand" ? 0 : s.actor;
    act(s, p, s.phase === "hand" ? { type: "next" } : E.botAction(s, p));
  }
  assert.equal(s.phase, "end");
  assert.equal(s.history.length, 4);
  const [ns, ew] = s.totals;
  assert.deepEqual(s.final.totals, [ns, ew]);
  assert.deepEqual(s.winners, ns === ew ? [] : ns > ew ? [0, 2] : [1, 3]);
  assert.equal(ns, s.history.reduce((a, h) => a + h.score[0], 0));
});

/* ---------------- who plays which hand ---------------- */
test("a human dummy with a bot declarer plays both hands; otherwise the declarer plays dummy", () => {
  const s = deal({});
  s.ai = [null, { level: "normal" }, { level: "normal" }, { level: "normal" }];
  calls(s, ["P", "P", "1D", "P", "P", "P"]); // North (a bot) declares diamonds
  assert.equal(s.declarer, 2);
  play(s, "AC"); // East leads
  assert.equal(s.seatToPlay, 0);
  assert.equal(s.actor, 0, "South plays its own cards");
  play(s, "2S");
  play(s, "2H");
  assert.equal(s.seatToPlay, 2);
  assert.equal(s.actor, 0, "and North's");
  assert.equal(E.view(s, 0).visible[2].length, 13);
  // two humans: the declarer plays dummy
  const t = deal({});
  t.ai = [null, null, null, null];
  calls(t, ["P", "P", "1D", "P", "P", "P"]);
  play(t, "AC");
  assert.equal(t.actor, 2, "North plays South's cards");
});

/* ---------------- hidden information ---------------- */
test("a player's view shows only their own cards, dummy after the lead and finished deals", () => {
  for (let seed = 1; seed <= 25; seed++) {
    const s = E.create("bridge", 4, seed);
    s.ai = [0, 1, 2, 3].map(() => ({ level: "casual" }));
    let n = 0;
    while (s.phase !== "end" && n++ < 2000) {
      if (s.phase !== "hand") {
        for (let q = 0; q < 4; q++) {
          const v = E.view(s, q);
          const allowed = new Set(s.h[q].map((c) => c.id));
          s.played.forEach((x) => allowed.add(x.card.id));
          if (s.phase === "play" && s.played.length) s.h[s.dummy].forEach((c) => allowed.add(c.id));
          const json = JSON.stringify({ ...v, history: null });
          for (let p = 0; p < 4; p++)
            for (const c of s.original[p])
              if (!allowed.has(c.id)) assert.ok(!json.includes('"id":' + c.id + "}") && !json.includes('"id":' + c.id + ","), `seed ${seed}: seat ${q} sees ${c.r}${c.s} of seat ${p}`);
          assert.ok(v.history.every((h) => h.hands !== undefined));
          assert.equal(v.result, null, "no deal result while a deal is on");
        }
      }
      const p = s.phase === "hand" ? 0 : s.actor;
      act(s, p, s.phase === "hand" ? { type: "next" } : E.botAction(s, p));
    }
  }
});

/* ---------------- bots ---------------- */
const LEVELS = ["casual", "normal", "expert", "rollout"],
  PERSONAS = ["cautious", "bold", "tricky", "steady"];
function playMatch(seed, ai, handOnly = false) {
  const s = E.trainingCreate("bridge", 4, seed);
  s.ai = ai;
  s.handOnly = handOnly;
  let n = 0,
    slow = 0;
  const log = [];
  while (s.phase !== "end") {
    if (++n > 4000) throw Error("stall at seed " + seed);
    const p = s.phase === "hand" ? n % 4 : s.actor;
    const t = Date.now();
    const a = E.trainingBot(s, p);
    slow = Math.max(slow, Date.now() - t);
    if (!a || !E.trainingApply(s, p, a)) throw Error("bad bot move " + JSON.stringify(a) + " at seed " + seed);
    log.push(p + JSON.stringify(a));
  }
  return { s, log, slow };
}
test("bots: " + N + " full matches across levels and personas, no errors or stalls", () => {
  const t0 = Date.now();
  let deals = 0,
    contracts = 0,
    made = 0,
    passed = 0,
    doubled = 0,
    slams = 0;
  for (let i = 0; i < N; i++) {
    // casual and rollout bots are quick; every 25th match is normal, every 100th expert (one deal)
    const lv = i % 100 === 0 ? "expert" : i % 25 === 0 ? "normal" : ["casual", "rollout"][i % 2];
    const ai = [0, 1, 2, 3].map((k) => ({ level: lv, persona: PERSONAS[(i + k) % 4] }));
    const { s } = playMatch(2000 + i, ai, lv === "expert");
    deals += s.history.length;
    for (const h of s.history) {
      if (!h.contract) passed++;
      else {
        contracts++;
        if (h.result >= 0) made++;
        if (h.contract.doubled) doubled++;
        if (h.contract.level >= 6) slams++;
        assert.ok(h.result >= -(6 + h.contract.level) && h.result <= 7 - h.contract.level);
      }
    }
    assert.ok(s.winners.length === 0 || s.winners.length === 2);
  }
  console.log(`  ${N} matches, ${deals} deals: ${contracts} contracts (${made} made, ${doubled} doubled, ${slams} slams), ${passed} passed out, ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  assert.ok(contracts > deals * 0.85, "most deals are played");
  assert.ok(made > contracts * 0.4 && made < contracts * 0.85);
  assert.ok(doubled > 0 && slams > 0);
});
test("bots: the same seed and settings replay the same match", () => {
  for (const lv of ["casual", "normal"]) {
    const ai = [0, 1, 2, 3].map((k) => ({ level: lv, persona: PERSONAS[k] }));
    const a = playMatch(77, ai, true).log,
      b = playMatch(77, ai, true).log;
    assert.deepEqual(a, b, lv);
  }
});
test("bots: every opening and response follows the bots' system on clear hands", () => {
  const open = (hand) => {
    const s = L.position({ seed: 3, dealer: 0, hands: { 0: hand } })();
    s.ai = [0, 1, 2, 3].map(() => ({ level: "normal", persona: "steady" }));
    return E.botAction(s, 0);
  };
  assert.deepEqual(open("KS QS 4S AH JH 7H 3H KD 10D 5D QC 6C 2C"), { type: "bid", bid: "1N" }, "15 balanced: 1NT");
  assert.deepEqual(open("AS KS 9S 7S 4S KH 6H QD 8D 3D JC 5C 2C"), { type: "bid", bid: "1S" }, "13 with five spades: 1♠");
  assert.deepEqual(open("AS KS QS JS 4S AH KH QH AD KD 3D AC 2C"), { type: "bid", bid: "2C" }, "28: 2♣");
  assert.deepEqual(open("9S 7S 4S QH 8H 5H JD 6D 3D 2D KC 7C 4C"), { type: "pass" }, "6 points: pass");
  assert.deepEqual(open("5S 4S KH QH 10H 9H 8H 3H 7D 6D 2D 3C 2C"), { type: "bid", bid: "2H" }, "weak two");
  // Partner opened 1NT, responder has 10 balanced: 3NT
  const s = L.position({ seed: 44, dealer: 2, hands: { 0: "QS 7S 3S KH JH 5H AD 9D 6D 2D 8C 4C 3C", 2: "AS JS 5S AH 9H 4H KD QD 3D KC 9C 7C 2C" }, calls: ["1N", "P"] })();
  s.ai = [0, 1, 2, 3].map(() => ({ level: "normal", persona: "steady" }));
  assert.deepEqual(E.botAction(s, 0), { type: "bid", bid: "3N" });
});
test("bots: the auction explanation names what a call showed", () => {
  const auction = [{ p: 0, call: { type: "bid", level: 1, strain: "N" } }];
  const x = L.explain(auction, 0);
  assert.equal(x.min, 15);
  assert.equal(x.max, 17);
  assert.ok(x.bal);
});
test("bots: expert beats normal on the same deals with the seats swapped", () => {
  // Each deal is played twice: expert North-South against normal East-West, then the other way round.
  const DEALS = +process.env.BRIDGE_PAIRS || 120;
  let adv = 0,
    wins = 0,
    losses = 0,
    slow = 0;
  const one = (seed, ns, ew) => {
    const r = playMatch(seed, [0, 1, 2, 3].map((p) => ({ level: p % 2 ? ew : ns, persona: "steady" })), true);
    slow = Math.max(slow, r.slow);
    return r.s.totals[0] - r.s.totals[1];
  };
  for (let i = 0; i < DEALS; i++) {
    const d = one(9000 + i, "expert", "normal") - one(9000 + i, "normal", "expert");
    adv += d;
    if (d > 0) wins++;
    if (d < 0) losses++;
  }
  console.log(`  expert vs normal over ${DEALS} deal pairs: ${(adv / DEALS).toFixed(1)} points a deal, ${wins} better, ${losses} worse; slowest move ${slow} ms`);
  assert.ok(adv > 0 && wins > losses, "expert is stronger");
  assert.ok(slow < 1500, "an expert move takes at most 1.5 s");
});

/* ---------------- Coach Max ---------------- */
test("Coach Max: lessons are legal and Max recommends the answer; drills build; review plugin", () => {
  const CL = require(path.join(ROOT, "coach-lessons.js"));
  const xs = CL.exercises.bridge;
  assert.ok(xs.length >= 6);
  for (const x of xs) {
    const s = x.build();
    assert.equal(s.actor, 0, x.title);
    assert.ok(CL.checkLesson("bridge", x, x.good, s), x.title + ": answer legal");
    x.options.forEach((o, i) => assert.ok(CL.legalOption(s, o), x.title + ": option " + i + " legal"));
    const want = CL.legalOption(s, x.options[x.good]);
    assert.deepEqual(M.coach.recommend(E.view(s, 0)), want, x.title + ": Max recommends the answer");
    assert.ok(M.coach.why(E.view(s, 0), want).length > 20);
  }
  const ds = M.coach.drills({ option: (label, type, card = null, extra = {}) => ({ label, type, card, ...extra }) });
  assert.equal(ds.length, 6);
  for (const d of ds) {
    const s = d.build();
    assert.equal(s.actor, 0, d.id);
    assert.equal(JSON.stringify(d.build()), JSON.stringify(s), d.id + " deterministic");
    assert.ok(CL.legalOption(s, d.options[d.good]), d.id);
  }
  assert.equal(M.analyzer.score({ phase: "play" }, 0), 0.5);
  assert.ok(Math.abs(M.analyzer.score({ phase: "end", result: { score: [420, 0] } }, 0) - 0.92) < 1e-9);
  assert.ok(Math.abs(M.analyzer.score({ phase: "end", result: { score: [420, 0] } }, 1) - 0.08) < 1e-9);
  assert.equal(M.coach.topics.length, 4);
});

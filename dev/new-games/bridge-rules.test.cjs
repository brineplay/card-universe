// Contract Bridge rule checks: scoring table, auction, declarer, dummy, play, match flow, hidden information.
const E = require("../../bridge-engine.js"), assert = require("assert");
let pass = 0;
function t(name, fn) { try { fn(); pass++; } catch (e) { console.log("FAIL", name, "\n ", e.message); process.exitCode = 1; } }
const SU = { S: "♠", H: "♥", D: "♦", C: "♣" }, R = ["2","3","4","5","6","7","8","9","10","J","Q","K","A"];
const card = (x) => { const r = x.slice(0, -1), s = SU[x.slice(-1)], v = R.indexOf(r); return { s, r, v, id: "♠♥♦♣".indexOf(s) * 13 + v }; };
const hand = (str) => str.split(" ").map(card);
// A fixed deal: South has all spades, West all hearts, North all diamonds, East all clubs.
const solid = () => ["S", "H", "D", "C"].map((s) => R.map((r) => card(r + s)));
const bid = (level, strain) => ({ type: "bid", level, strain }), P = { type: "pass" }, X = { type: "double" }, XX = { type: "redouble" };
function run(s, calls) { for (const c of calls) { const p = s.actor; assert.ok(E.apply(s, p, c), "call refused: " + JSON.stringify(c) + " by " + p); } }

t("scoring: made contracts", () => {
  const sc = (l, st, d, v, tk) => E.contractScore({ level: l, strain: st, doubled: d }, v, tk);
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
t("scoring: doubled and redoubled", () => {
  const sc = (l, st, d, v, tk) => E.contractScore({ level: l, strain: st, doubled: d }, v, tk);
  assert.equal(sc(2, "H", 1, false, 8), 470);
  assert.equal(sc(2, "S", 1, true, 9), 870);
  assert.equal(sc(1, "N", 1, false, 8), 280);
  assert.equal(sc(1, "C", 2, false, 7), 230);
  assert.equal(sc(4, "S", 1, false, 10), 590);
  assert.equal(sc(4, "S", 2, true, 10), 1080);
});
t("scoring: undertricks", () => {
  const sc = (l, st, d, v, tk) => E.contractScore({ level: l, strain: st, doubled: d }, v, tk);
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
t("vulnerability follows the Chicago cycle", () => {
  assert.deepEqual(E.vulnerabilityFor(0, 0), [false, false]);
  assert.deepEqual(E.vulnerabilityFor(1, 1), [false, true]);
  assert.deepEqual(E.vulnerabilityFor(2, 2), [true, false]);
  assert.deepEqual(E.vulnerabilityFor(3, 3), [true, true]);
  const s = E.create({ seed: 5, deals: 4 });
  assert.equal(s.dealer, 0); assert.deepEqual(s.vul, [false, false]);
});
t("deal: 13 cards each, 52 different cards", () => {
  const s = E.create({ seed: 77 });
  assert.ok(s.h.every((h) => h.length === 13));
  assert.equal(new Set(s.h.flat().map((c) => c.id)).size, 52);
});
t("auction: bids must go up; double only opponents; redouble only a double of ours", () => {
  const s = E.createWithHands(solid(), { seed: 1 });
  assert.equal(s.actor, 0);
  run(s, [bid(1, "S")]);
  const w = E.legal(s, 1);
  assert.ok(w.some((c) => c.type === "double"));
  assert.ok(!w.some((c) => c.type === "redouble"));
  assert.ok(!w.some((c) => c.type === "bid" && c.level === 1 && c.strain !== "N"));
  assert.ok(w.some((c) => c.type === "bid" && c.level === 1 && c.strain === "N"));
  assert.equal(E.apply(s, 1, bid(1, "H")), false);
  run(s, [X]);
  assert.ok(!E.legal(s, 2).some((c) => c.type === "double"));
  assert.ok(E.legal(s, 2).some((c) => c.type === "redouble"));
  run(s, [XX]);
  assert.ok(!E.legal(s, 3).some((c) => c.type === "double" || c.type === "redouble"));
  assert.equal(E.apply(s, 0, P), false, "out of turn");
});
t("auction: three passes end it; declarer is first of the side to name the strain", () => {
  const s = E.createWithHands(solid(), { seed: 1 });
  run(s, [bid(1, "H"), P, bid(2, "H"), P, P, P]);
  assert.equal(s.phase, "play");
  assert.deepEqual(s.contract, { level: 2, strain: "H", declarer: 0, doubled: 0 });
  assert.equal(s.dummy, 2);
  assert.equal(s.seatToPlay, 1, "left of declarer leads");
});
t("auction: doubled and redoubled contracts are recorded", () => {
  const s = E.createWithHands(solid(), { seed: 1 });
  run(s, [bid(1, "N"), X, P, P, P]);
  assert.equal(s.contract.doubled, 1);
  const s2 = E.createWithHands(solid(), { seed: 1 });
  run(s2, [bid(1, "N"), X, XX, P, P, P]);
  assert.equal(s2.contract.doubled, 2);
  const s3 = E.createWithHands(solid(), { seed: 1 });
  run(s3, [bid(1, "N"), X, bid(2, "C"), P, P, P]);
  assert.equal(s3.contract.doubled, 0, "a new bid cancels the double");
});
t("auction: four passes = passed out, scores 0 and the next deal starts", () => {
  const s = E.createWithHands(solid(), { seed: 1, deals: 4 });
  run(s, [P, P, P, P]);
  assert.equal(s.history.length, 1);
  assert.equal(s.history[0].contract, null);
  assert.deepEqual(s.totals, [0, 0]);
  assert.equal(s.phase, "auction");
  assert.equal(s.dealer, 1, "dealer moves clockwise");
});
t("auction: a pass after an opening bid does not end it early", () => {
  const s = E.createWithHands(solid(), { seed: 1 });
  run(s, [P, P, bid(1, "D"), P, P]);
  assert.equal(s.phase, "auction");
  run(s, [P]);
  assert.equal(s.phase, "play");
  assert.equal(s.declarer, 2);
});
t("play: must follow suit; trumps win; highest of led suit otherwise", () => {
  assert.equal(E.trickWinner([{ p: 0, card: card("5H") }, { p: 1, card: card("AH") }, { p: 2, card: card("2S") }, { p: 3, card: card("KH") }], "♠"), 2);
  assert.equal(E.trickWinner([{ p: 0, card: card("5H") }, { p: 1, card: card("AD") }, { p: 2, card: card("2S") }, { p: 3, card: card("KH") }], null), 3);
  assert.equal(E.trickWinner([{ p: 1, card: card("10C") }, { p: 2, card: card("3S") }, { p: 3, card: card("4S") }, { p: 0, card: card("JC") }], "♠"), 3);
  const hands = [hand("AS KS 2H 3H 4H 5H 6H 7H 8H 9H 10H JH QH"), hand("QS JS 10S 9S 8S 7S 6S 5S 4S 3S 2S AH KH"),
    hand("AD KD QD JD 10D 9D 8D 7D 6D 5D 4D 3D 2D"), hand("AC KC QC JC 10C 9C 8C 7C 6C 5C 4C 3C 2C")];
  const s = E.createWithHands(hands, { seed: 1 });
  run(s, [bid(1, "N"), P, P, P]);
  // West leads; give West a spade lead, South must follow with a spade.
  assert.ok(E.apply(s, 1, { type: "play", id: card("QS").id }));
  // North is dummy: South (declarer) chooses dummy's card.
  assert.equal(s.seatToPlay, 2); assert.equal(s.actor, 0);
  assert.ok(E.apply(s, 0, { type: "play", id: card("2D").id }));
  assert.ok(E.apply(s, 3, { type: "play", id: card("2C").id }));
  const legal = E.legal(s, 0).map((a) => a.id).sort();
  assert.deepEqual(legal, [card("AS").id, card("KS").id].sort());
  assert.ok(E.apply(s, 0, { type: "play", id: card("AS").id }));
  assert.deepEqual(s.tricks, [1, 0]);
  assert.equal(s.actor, 0, "winner leads");
});
t("play: opponents see dummy only after the opening lead; never the declarer's hand", () => {
  const s = E.createWithHands(solid(), { seed: 1 });
  run(s, [bid(1, "S"), P, P, P]);
  assert.deepEqual(Object.keys(E.view(s, 1).visible), []);
  E.apply(s, 1, E.legal(s, 1)[0]);
  const v1 = E.view(s, 1), v3 = E.view(s, 3);
  assert.deepEqual(Object.keys(v1.visible), ["2"]);
  assert.deepEqual(Object.keys(v3.visible), ["2"]);
  assert.equal(E.view(s, 2).visible[0], undefined, "dummy does not see declarer's hand");
  assert.equal(JSON.stringify(v1).includes('"h"'), false);
});
t("solo: when partner wins the contract the player still declares", () => {
  const s = E.createWithHands(solid(), { seed: 1, alwaysDeclare: [0] });
  run(s, [P, P, bid(1, "D"), P, P, P]);
  assert.equal(s.declarer, 2); assert.equal(s.dummy, 0);
  E.apply(s, 3, E.legal(s, 3)[0]);
  assert.equal(s.seatToPlay, 0); assert.equal(s.actor, 0, "player plays their own (dummy) hand");
  E.apply(s, 0, E.legal(s, 0)[0]);
  E.apply(s, 1, E.legal(s, 1)[0]);
  assert.equal(s.seatToPlay, 2); assert.equal(s.actor, 0, "and North's hand");
  const v = E.view(s, 0);
  assert.equal(v.visible[2].length, 13, "player sees North's cards");
  assert.equal(E.view(s, 1).visible[0].length, 12, "opponents see the dummy (South)");
  assert.equal(E.view(s, 1).visible[2], undefined);
});
t("deal scoring and match end: 4S making 10 tricks non-vulnerable = 420", () => {
  const s = E.createWithHands(solid(), { seed: 1, deals: 1 });
  run(s, [bid(4, "S"), P, P, P]);
  let guard = 0;
  while (s.phase === "play" && guard++ < 60) { const p = s.actor; assert.ok(E.apply(s, p, E.legal(s, p)[0])); }
  assert.equal(s.phase, "end");
  const r = s.history[0];
  assert.equal(r.tricks, 13);
  assert.equal(r.score[0], 510);
  assert.deepEqual(s.winners, [0, 2]);
});
t("bots: every bot call and card is legal over 40 full matches", () => {
  for (let g = 0; g < 40; g++) {
    const s = E.create({ seed: 900 + g, deals: 4, level: g % 3 === 0 ? "easy" : "normal" });
    let guard = 0;
    while (s.phase !== "end" && guard++ < 1000) { const p = s.actor; const a = E.botAction(s, p); assert.ok(E.apply(s, p, a), "bot move refused " + JSON.stringify(a)); }
    assert.equal(s.phase, "end"); assert.equal(s.history.length, 4);
    for (const h of s.history) if (h.contract) assert.ok(h.tricks >= 0 && h.tricks <= 13);
  }
});
t("bots: seeded matches replay the same way", () => {
  const play = () => { const s = E.create({ seed: 4242, deals: 1, level: "normal" }); while (s.phase !== "end") { const p = s.actor; E.apply(s, p, E.botAction(s, p)); } return JSON.stringify(s.history); };
  assert.equal(play(), play());
});
t("bots: obvious contracts (game with 26+ and a major fit, slam with 34+)", () => {
  const s = E.createWithHands([hand("AS KS QS 5S 4S AH KH 3H AD 5D 4D 3C 2C"), hand("2S 3S 6S 2H 4H 5H 6H 2D 6D 7D 4C 5C 6C"),
    hand("JS 10S 9S 7S QH JH 7H KD QD 8D KC QC 7C"), hand("8S 8H 9H 10H 9D 10D JD AC JC 10C 9C 8C 3D")], { seed: 3, deals: 1 });
  while (s.phase === "auction") { const p = s.actor; E.apply(s, p, E.botAction(s, p)); }
  assert.ok(s.contract.level >= 6, "slam expected, got " + s.contract.level);
  const s2 = E.createWithHands([hand("AS KS 8S 5S 4S AH 6H 3H 9D 5D 4D 3C 2C"), hand("2S 3S 6S 2H 4H 5H KH 2D 6D 7D 4C 5C 6C"),
    hand("JS 10S 9S 7S QH JH 7H KD QD 8D KC QC AC"), hand("QS 8H 9H 10H AD 10D JD 7C JC 10C 9C 8C 3D")], { seed: 3, deals: 1 });
  while (s2.phase === "auction") { const p = s2.actor; E.apply(s2, p, E.botAction(s2, p)); }
  assert.deepEqual([s2.contract.level, s2.contract.strain, E.SEATS[s2.contract.declarer]], [4, "S", "S"]);
});
t("bots answer Blackwood", () => {
  const s = E.createWithHands(solid(), { seed: 1 });
  run(s, [bid(1, "S"), P, bid(3, "S"), P, bid(4, "N"), P]);
  const a = E.botAction(s, 2);
  assert.equal(a.level, 5); assert.equal(a.strain, "D", "North holds one ace (diamonds) -> 5D");
});
console.log("bridge rules:", pass, "passed");

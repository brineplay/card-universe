// Run: node --test dev/games-pinochle.cjs        (GAMES_N=2000 for the long bot run; default 600 matches)
// 7.2 Pinochle (party-games/pinochle.js): registry entry, meld values, trick rules against an independent
// implementation, auction and passing, scoring, view privacy, bots (levels, personas, determinism, strength, time per
// move), Coach Max content and the table plugin.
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
const G = E.module("pinochle");
const L = G.lib;
const N = +process.env.GAMES_N || 600;

const SU = ["♠", "♥", "♦", "♣"];
const V52 = { 9: 7, 10: 8, J: 9, Q: 10, K: 11, A: 12 };
// "Q♠" or "Q♠2" (the second copy)
const card = (code) => {
  const copy = code.endsWith("2") && code.length > 2 && SU.includes(code.at(-2)) ? 1 : 0;
  const c = copy ? code.slice(0, -1) : code;
  const r = c.slice(0, -1),
    s = c.slice(-1);
  assert.ok(r in V52 && SU.includes(s), "bad card " + code);
  return { r, s, v: V52[r], id: copy * 52 + SU.indexOf(s) * 13 + V52[r] };
};
const hand = (str) => str.split(/\s+/).filter(Boolean).map(card);
const ids = (cs) => cs.map((c) => c.id).sort((a, b) => a - b);
const meldOf = (str, t) => L.meld(hand(str), t);
const names = (m) => m.items.map((x) => x.name + " " + x.value).sort();

function botUntil(s, stop, cap = 2000) {
  for (let n = 0; n < cap && !stop(s); n++) {
    const p = s.actor < 0 ? 0 : s.actor;
    assert.ok(E.apply(s, p, E.botAction(s, p)), "bot move refused in " + s.phase);
  }
  assert.ok(stop(s), "state never reached");
}
const fresh = (seed, ai) => {
  const s = E.create("pinochle", 4, seed);
  s.ai = ai || [0, 1, 2, 3].map(() => ({ level: "normal" }));
  return s;
};

/* ---------------- registry ---------------- */
test("registry: Pinochle entry, files, rules, achievements, stats and service worker", () => {
  const m = CUGames.get("pinochle");
  assert.ok(m);
  assert.equal(m.name, "Pinochle");
  assert.deepEqual([m.players.min, m.players.max], [4, 4]);
  assert.equal(m.files.engine, "party-games/pinochle.js");
  assert.equal(m.files.ui, "party-games/euchre-pinochle-ui.js");
  const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  assert.ok(sw.includes("./party-games/pinochle.js?v="));
  assert.ok(fs.readFileSync(path.join(ROOT, "party-games", "index.js"), "utf8").includes("pinochle.js"));
  const rules = JSON.stringify(CUGames.rules("pinochle"));
  for (const w of ["250", "1500", "Dix", "pinochle", "counter", "pass"]) assert.ok(rules.toLowerCase().includes(w.toLowerCase()), "rules mention " + w);
  const s = fresh(5);
  s.history = [
    { hand: 1, bidder: 0, made: true, kind: "made", bestBy: [120, 40, 60, 10] },
    { hand: 2, bidder: 1, made: false, kind: "set", bestBy: [40, 300, 60, 0] },
    { hand: 3, bidder: 2, made: true, kind: "made", bestBy: [150, 40, 20, 10] },
  ];
  assert.deepEqual(m.stats(E.view(s, 0), 0), { pinochleMade: 1, pinochleMeld: 2, pinochleSet: 1 });
  assert.deepEqual(m.stats(E.view(s, 1), 1), { pinochleMade: 0, pinochleMeld: 1, pinochleSet: 0 });
});

/* ---------------- meld ---------------- */
test("meld values: runs, marriages, dix, pinochle, arounds and their doubles", () => {
  assert.deepEqual(names(meldOf("A♥ 10♥ K♥ Q♥ J♥", "♥")), ["Run 150"]);
  assert.equal(meldOf("A♥ 10♥ K♥ Q♥ J♥", "♠").total, 20, "not trump: only a marriage");
  assert.deepEqual(names(meldOf("A♥ 10♥ K♥ Q♥ J♥ K♥2 Q♥2", "♥")), ["Royal marriage 40", "Run 150"], "the run's K and Q do not also count");
  assert.equal(meldOf("A♥ 10♥ K♥ Q♥ J♥ A♥2 10♥2 K♥2 Q♥2 J♥2", "♥").total, 1500);
  assert.deepEqual(names(meldOf("K♣ Q♣ K♦ Q♦ 9♠ 9♠2", "♠")), ["Dix 10", "Dix 10", "Marriage 20", "Marriage 20"]);
  assert.deepEqual(names(meldOf("Q♠ J♦", "♥")), ["Pinochle 40"]);
  assert.deepEqual(names(meldOf("Q♠ J♦ Q♠2 J♦2", "♥")), ["Double pinochle 300"]);
  assert.equal(meldOf("A♠ A♥ A♦ A♣", "♥").total, 100);
  assert.equal(meldOf("A♠ A♥ A♦ A♣ A♠2 A♥2 A♦2 A♣2", "♥").total, 1000);
  assert.equal(meldOf("K♠ K♥ K♦ K♣", null).total, 80);
  assert.equal(meldOf("Q♠ Q♥ Q♦ Q♣", null).total, 60);
  assert.equal(meldOf("J♠ J♥ J♦ J♣", null).total, 40);
  assert.equal(meldOf("J♠ J♥ J♦ J♣ J♠2 J♥2 J♦2 J♣2", null).total, 400);
  // a card may count in different kinds of meld: K♠ Q♠ marriage, Q♠ J♦ pinochle, queens around
  const m = meldOf("K♠ Q♠ J♦ Q♥ Q♦ Q♣", "♥");
  assert.deepEqual(names(m), ["Marriage 20", "Pinochle 40", "Queens around 60"]);
  assert.equal(m.total, 120);
});

/* ---------------- tricks ---------------- */
// Independent statement of the play rules: follow suit and head the trick if you can; void: trump, over-trumping
// if you can; otherwise anything. The first of two identical cards stays ahead.
function refWinner(trick, t) {
  const order = ["9", "J", "Q", "K", "10", "A"];
  const key = (c, led) => (c.s === t ? 200 : c.s === led ? 100 : 0) + (c.s === t || c.s === led ? order.indexOf(c.r) : 0);
  let b = 0;
  trick.forEach((x, i) => {
    if (key(x.card, trick[0].card.s) > key(trick[b].card, trick[0].card.s)) b = i;
  });
  return b;
}
function refLegal(h, trick, t) {
  if (!trick.length) return h;
  const order = ["9", "J", "Q", "K", "10", "A"];
  const led = trick[0].card.s,
    best = trick[refWinner(trick, t)].card;
  const higher = (cs) => cs.filter((c) => (best.s === c.s ? order.indexOf(c.r) > order.indexOf(best.r) : c.s === t));
  const follow = h.filter((c) => c.s === led);
  if (follow.length) {
    if (best.s !== led) return follow; // trumped already: follow suit, no need to head it
    return higher(follow).length ? higher(follow) : follow;
  }
  const tr = h.filter((c) => c.s === t);
  if (tr.length) return higher(tr).length ? higher(tr) : tr;
  return h;
}
test("trick rules agree with an independent implementation on 6000 random positions", () => {
  const r = B.rng(53);
  for (let k = 0; k < 6000; k++) {
    const pool = L.allCards();
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const t = SU[k % 4];
    const trick = [];
    for (let i = 0; i < k % 4; i++) trick.push({ p: i, card: pool.pop() });
    const h = pool.splice(0, 1 + (k % 12));
    if (trick.length) assert.equal(L.bestIndex(trick, t), refWinner(trick, t));
    assert.deepEqual(ids(L.playableFrom(h, trick, t)), ids(refLegal(h, trick, t)));
  }
  // identical cards: the first one played wins
  assert.equal(L.bestIndex([{ p: 0, card: card("A♥") }, { p: 1, card: card("A♥2") }, { p: 2, card: card("10♥") }, { p: 3, card: card("9♥") }], "♠"), 0);
  // void in hearts with trump: must trump, and over-trump the trump already played
  assert.deepEqual(ids(L.playableFrom(hand("9♠ A♠ K♣"), [{ p: 0, card: card("A♥") }, { p: 1, card: card("J♠") }], "♠")), ids(hand("A♠")));
});

/* ---------------- auction and passing ---------------- */
test("auction: minimum 250 in steps of 10, a pass is final, the dealer must bid when three pass", () => {
  const s = fresh(31);
  const d = s.dealer;
  assert.equal(s.actor, (d + 1) % 4);
  assert.equal(E.apply(s, s.actor, { type: "bid", bid: 240 }), false);
  assert.equal(E.apply(s, s.actor, { type: "bid", bid: 255 }), false);
  assert.equal(E.apply(s, s.actor, { type: "bid", bid: 600 }), false, "jumps above min + 300 refused");
  const first = s.actor;
  assert.ok(E.apply(s, first, { type: "bid", bid: 250 }));
  assert.equal(E.apply(s, s.actor, { type: "bid", bid: 250 }), false, "must raise");
  assert.ok(E.apply(s, s.actor, { type: "pass" }));
  assert.ok(E.apply(s, s.actor, { type: "bid", bid: 300 }));
  assert.ok(E.apply(s, s.actor, { type: "pass" }));
  // the first bidder again (the passed seat is skipped)
  assert.equal(s.actor, first);
  assert.ok(E.apply(s, first, { type: "pass" }));
  assert.equal(s.phase, "trump");
  assert.equal(s.bid, 300);
  assert.equal(s.bidder, (d + 3) % 4);
  // stick the dealer
  const t = fresh(32);
  for (let i = 0; i < 3; i++) assert.ok(E.apply(t, t.actor, { type: "pass" }));
  assert.equal(t.actor, t.dealer);
  assert.ok(!E.legal(t, t.dealer).some((a) => a.type === "pass"));
  assert.equal(E.apply(t, t.dealer, { type: "pass" }), false);
  assert.ok(E.apply(t, t.dealer, { type: "bid", bid: 250 }));
  assert.equal(t.phase, "trump");
});
test("trump and passing: partner passes four to the bidder, the bidder four back; only partners see them", () => {
  const s = fresh(33);
  botUntil(s, (x) => x.phase === "trump");
  const b = s.bidder,
    pt = (b + 2) % 4;
  assert.equal(E.apply(s, b, { type: "trump", color: "x" }), false);
  assert.ok(E.apply(s, b, { type: "trump", color: "♦" }));
  assert.equal(s.phase, "pass");
  assert.equal(s.actor, pt);
  const given = s.h[pt].slice(0, 4);
  for (const c of given) assert.ok(E.apply(s, pt, { type: "give", id: c.id }));
  assert.equal(s.h[b].length, 16);
  assert.equal(s.actor, b);
  const back = s.h[b].filter((c) => !given.includes(c)).slice(0, 4);
  for (const c of back) assert.ok(E.apply(s, b, { type: "give", id: c.id }));
  assert.equal(s.phase, "play");
  assert.ok(s.h.every((h) => h.length === 12));
  assert.equal(s.actor, b, "the bidder leads");
  assert.deepEqual(ids(E.view(s, b).got.map((id) => ({ id }))), ids(given));
  assert.deepEqual(ids(E.view(s, pt).got.map((id) => ({ id }))), ids(back));
  for (const q of [(b + 1) % 4, (b + 3) % 4]) assert.ok(E.view(s, q).gave === null && E.view(s, q).got === null, "opponents do not see passed cards");
  // meld is made public at the start of play
  for (let q = 0; q < 4; q++) assert.deepEqual(E.view(s, 0).melds[q], L.meld(s.h[q], "♦"));
});

/* ---------------- scoring ---------------- */
test("scoring: 250 counters a hand, meld kept only with a trick, made or set, both over 1500: the bidders win", () => {
  for (let seed = 1; seed <= 25; seed++) {
    const s = fresh(seed);
    s.score = [1400, 1450];
    botUntil(s, (x) => x.phase === "hand" || x.phase === "end");
    const r = s.result;
    assert.equal(r.counters[0] + r.counters[1], 250);
    assert.equal(r.tricks[0] + r.tricks[1], 12);
    for (const t of [0, 1]) assert.equal(r.kept[t], r.tricks[t] ? r.meld[t] : 0);
    const bt = r.bidder % 2;
    const total = r.kept[bt] + r.counters[bt];
    assert.equal(r.made, total >= r.bid);
    assert.equal(r.points[bt], r.made ? total : -r.bid);
    assert.equal(r.points[1 - bt], r.kept[1 - bt] + r.counters[1 - bt]);
    assert.deepEqual(s.score, [1400 + r.points[0], 1450 + r.points[1]]);
    if (s.phase === "end") {
      const over = [0, 1].filter((t) => s.score[t] >= 1500);
      const want = over.length === 2 ? bt : over[0];
      assert.equal(s.final.winner, want);
      assert.deepEqual(s.winners, [want, want + 2]);
    } else assert.ok(s.score.every((x) => x < 1500));
  }
});

/* ---------------- privacy ---------------- */
test("a player's view shows no hidden cards (meld and passed cards only where the rules show them)", () => {
  for (let seed = 1; seed < 16; seed++) {
    const s = fresh(seed);
    s.handOnly = true;
    let n = 0;
    while (s.phase !== "end" && n++ < 600) {
      for (let q = 0; q < 4; q++) {
        const v = E.view(s, q);
        assert.deepEqual(ids(v.hand), ids(s.h[q]));
        if (s.phase === "bid" || s.phase === "trump" || s.phase === "pass") assert.equal(v.melds, null, "no meld before play");
        const json = JSON.stringify({ ...v, melds: null });
        for (let o = 0; o < 4; o++) {
          if (o === q) continue;
          for (const c of s.h[o]) assert.ok(!new RegExp('"id":' + c.id + "[,}]").test(json), "seat " + q + " sees " + c.r + c.s);
        }
        if (v.gave || v.got) assert.ok(q === s.bidder || q === (s.bidder + 2) % 4);
      }
      const p = s.actor < 0 ? 0 : s.actor;
      E.apply(s, p, E.botAction(s, p));
    }
  }
});

/* ---------------- bots ---------------- */
function playMatch(seed, ai, handOnly = false) {
  const s = E.trainingCreate("pinochle", 4, seed);
  s.ai = ai;
  s.handOnly = handOnly;
  let n = 0;
  const log = [];
  while (s.phase !== "end") {
    if (++n > 20000) throw Error("stall at seed " + seed);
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
  let hands = 0,
    made = 0,
    best = 0;
  const t0 = Date.now();
  for (let i = 0; i < N; i++) {
    const ai = [0, 1, 2, 3].map((k) => ({ level: levels[(i + k) % 3], persona: personas[(i + k * 3) % 4] }));
    // one full match in twenty (a match is about a dozen hands); the rest are single hands
    const full = i % 20 === 0;
    const { s } = playMatch(4000 + i, ai, !full);
    for (const h of s.history) {
      made += h.made ? 1 : 0;
      best = Math.max(best, h.best);
    }
    hands += s.history.length;
    if (full) assert.ok(s.final && (s.final.winner < 0 || s.score[s.final.winner] >= 1500 || s.hand >= 60));
  }
  console.log(`  ${N} matches, ${hands} hands, bids made ${((100 * made) / hands).toFixed(0)}%, best meld ${best}, in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  assert.ok(made > hands * 0.4 && made < hands, "bots make most bids, but not all");
});
test("bots: the same seed plays the same match (determinism)", () => {
  for (const seed of [3, 17]) {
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
        const { s } = playMatch(8000 + i, ai, true);
        sum += s.result.points[side] - s.result.points[1 - side];
      }
    return sum / (2 * n);
  };
  const nc = margin("normal", "casual", 120);
  console.log("  normal vs casual: " + nc.toFixed(1) + " points per hand");
  assert.ok(nc > 10, "normal beats casual");
  const en = margin("expert", "normal", 60);
  console.log("  expert vs normal: " + en.toFixed(1) + " points per hand");
  assert.ok(en > 0, "expert beats normal");
});
test("bots: expert decisions stay inside a phone time budget", () => {
  let worst = 0,
    total = 0,
    n = 0;
  for (let seed = 1; seed <= 8; seed++) {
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
  const xs = CL.exercises.pinochle;
  assert.ok(xs && xs.length >= 4);
  for (const x of xs) {
    const s = x.build();
    assert.equal(s.actor, 0, x.title);
    assert.ok(CL.checkLesson("pinochle", x, x.good, s), x.title + ": answer legal");
    const want = CL.legalOption(s, x.options[x.good]);
    assert.deepEqual(G.coach.recommend(E.view(s, 0)), want, x.title + ": Max recommends the answer");
    assert.ok(G.coach.why(E.view(s, 0), want).length > 20);
  }
  const ds = G.coach.drills({ option: (label, type, card = null, extra = {}) => ({ label, type, card, ...extra }) });
  assert.ok(ds.length >= 6);
  const tags = CUGames.get("pinochle").coach.tags;
  for (const d of ds) assert.ok(tags.includes(d.tag), "drill tag " + d.tag + " is listed");
  assert.equal(G.analyzer.tag({ a: { type: "give", id: 1 }, b: { type: "give", id: 2 }, view: {} }), "card-memory");
});

/* ---------------- table (UI plugin) ---------------- */
test("table plugin: renders every Pinochle phase without throwing", () => {
  const ui = loadUI();
  for (let seed = 1; seed <= 3; seed++) {
    const s = fresh(seed);
    s.handOnly = seed !== 1;
    let n = 0;
    while (s.phase !== "end" && n++ < 900) {
      for (const q of [0, 1]) renderAll(ui.pinochle, E.view(s, q));
      const p = s.actor < 0 ? 0 : s.actor;
      E.apply(s, p, E.botAction(s, p));
    }
    renderAll(ui.pinochle, E.view(s, 0), true);
  }
});

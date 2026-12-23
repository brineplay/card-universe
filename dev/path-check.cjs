// Learn step by step (7.11.0): checks the lesson path in coach-path.js without a browser.
//  - every step (5 levels x 4) of every game builds its full lesson, and the answer marked right is accepted
//  - wrong answers exist and are refused, and the feedback says so
//  - lessons are the same every time (seeded), and a retry gives other questions
//  - the saved progress (cu-profile.learn): normalize, finish, stars, unlocking, jump test, streak, daily goal
//  - the cloud merge keeps the best of both devices
//  - lessons build up (7.11.1): Beginner asks only about the cards and moves its pages showed, and no question
//    uses a game word (knock, trick, trump…) before a page taught it, unless it explains the word right there
// Run: node --test dev/path-check.cjs        (only one game: PATH_GAME=durak-throw node --test dev/path-check.cjs)
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const V = require("./coach-drills-verify.cjs");

const ctx = V.load(undefined, ["poker-engine.js", "party-engine.js", "coach-lessons.js", "coach-beginner.js", "coach-hints.js", "coach-drills.js", "coach-path.js"]);
const { CUPath: P, PartyEngine: E } = ctx;
const store = {};
ctx.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
const plain = (x) => JSON.parse(JSON.stringify(x));
const games = process.env.PATH_GAME ? [process.env.PATH_GAME] : P.games();

// The answers a question offers, and which of them are right.
function answers(q) {
  if (q.kind === "cards") return q.cards.map((c) => c.id);
  if (q.kind === "hand") return E.view(q.state, 0).hand.map((c) => c.id);
  if (q.kind === "read") return [];
  const list = q.kind === "actions" ? q.actions : q.kind === "lesson" ? q.x.options : q.kind === "drill" ? q.d.options : q.options;
  return (list || []).map((_, i) => i);
}

test("the path has 5 levels of 3 lessons and a test", () => {
  assert.equal(P.UNITS.length, 5);
  assert.equal(P.STEPS, 20);
  assert.equal(P.PER_UNIT, 4);
  for (let s = 0; s < P.STEPS; s++) assert.equal(P.stepInfo(s).test, s % 4 === 3, "step " + s);
  assert.ok(games.length >= 38 || process.env.PATH_GAME, "all games have a path: " + games.length);
});

for (const id of games) {
  test("lessons of " + id + ": every step builds and the right answers are accepted", () => {
    let total = 0;
    for (let step = 0; step < P.STEPS; step++) {
      const les = P.build(id, step, 0);
      const want = P.stepInfo(step).slots.length;
      assert.equal(les.questions.length, want, id + " step " + step + " has all its questions");
      assert.equal(les.test, P.stepInfo(step).test);
      const keys = new Set();
      for (const q of les.questions) {
        total++;
        if (q.kind === "read") { assert.ok(q.lines && q.lines.length, id + " " + step + ": a lesson page has text"); continue; }
        assert.ok(q.prompt && typeof q.prompt === "string", id + " " + step + " " + q.type + " has a question");
        const key = JSON.stringify([q.kind, q.prompt, q.cards || q.groups || null, q.options || null, q.actions || null, q.state ? E.view(q.state, 0).hand.map((c) => c.id) : null, q.state ? q.state.rev : null]);
        assert.ok(!keys.has(key), id + " step " + step + ": the same question twice: " + q.prompt);
        keys.add(key);
        const all = answers(q);
        const good = Array.isArray(q.good) ? q.good : [q.good];
        assert.ok(good.length && good.every((g) => all.includes(g)), id + " " + step + " " + q.type + ": the right answer is offered");
        assert.ok(P.check(q, good[0]), id + " " + step + " " + q.type + ": right answer accepted: " + q.prompt);
        assert.equal(P.feedback(q, good[0]).ok, true);
        const wrong = all.filter((a) => !good.includes(a));
        if (q.kind === "cards" || q.kind === "hand" || q.kind === "choice" || q.kind === "actions") {
          assert.ok(wrong.length, id + " " + step + " " + q.type + ": has a wrong answer to choose: " + q.prompt);
        }
        for (const w of wrong) {
          assert.equal(P.check(q, w), false, id + " " + step + " " + q.type + ": wrong answer refused: " + q.prompt);
          const fb = P.feedback(q, w);
          assert.equal(fb.ok, false);
          assert.ok(fb.lines.length, "a wrong answer is explained");
        }
      }
    }
    assert.ok(total >= P.STEPS * 5, id + ": " + total + " questions");
  });
}

test("Beginner lessons only ask about what their pages just showed", () => {
  for (const id of games) {
    for (let step = 0; step < 4; step++) for (let a = 0; a < 6; a++) {
      const qs = P.build(id, step, a).questions;
      for (const q of qs) {
        assert.ok(["read", "basic", "page", "legal"].includes(q.type), id + " step " + step + ": " + q.type + " " + q.prompt);
        if (q.type === "legal") assert.ok(step >= 2, id + " step " + step + ": a move question before the moves page");
        assert.ok(!q.words, id + " step " + step + ": a word no page taught: " + q.prompt);
      }
      if (step === 0) assert.deepEqual(plain(qs.map((q) => q.type).filter((t) => t !== "basic")), ["read"], id + " lesson 1 is a page and easy card questions");
    }
  }
});

test("no question uses a game word before it is taught, unless it explains it", () => {
  const glossed = new Set();
  for (const id of games) {
    for (let step = 0; step < P.STEPS; step++) for (let a = 0; a < 3; a++) {
      for (const q of P.build(id, step, a).questions) {
        if (q.kind === "read") continue;
        const v = P.vet(id, q, step);
        assert.ok(v.ok, id + " step " + step + " uses an untaught word: " + q.prompt);
        assert.deepEqual(plain(q.words || []), plain(v.words), id + " step " + step + ": the words shown");
        (q.words || []).forEach((w) => glossed.add(w));
      }
    }
  }
  if (!process.env.PATH_GAME) assert.ok(glossed.size >= 3, "some lessons explain a new word: " + glossed.size);
  // Gin, the example from a player: lesson 1 never talks about knocking.
  for (let a = 0; a < 20; a++) for (const q of P.build("gin", 0, a).questions) assert.ok(!/knock|deadwood|discard|stock/i.test(q.kind === "read" ? "" : P.textOf(q)), q.prompt);
});

test("a page question shows the cards of one example and its sentence is the right answer", () => {
  const q = P.build("gin", 1, 0).questions.find((x) => x.type === "page");
  assert.ok(q, "gin lesson 2 has a page question");
  assert.ok(P.check(q, q.good));
  assert.ok(q.options.length >= 2);
  for (let i = 0; i < q.options.length; i++) if (i !== q.good) assert.ok(!P.check(q, i));
});

test("a lesson is the same every time, a retry brings other questions", () => {
  for (const id of games.slice(0, 6)) {
    const a = plain(P.build(id, 5, 0).questions.map((q) => q.prompt));
    const b = plain(P.build(id, 5, 0).questions.map((q) => q.prompt));
    assert.deepEqual(a, b, id + " is seeded");
  }
  const id = games.includes("classic") ? "classic" : games[0];
  const one = P.build(id, 9, 0).questions.map((q) => JSON.stringify([q.prompt, q.cards && q.cards.map((c) => c.id)]));
  const two = P.build(id, 9, 1).questions.map((q) => JSON.stringify([q.prompt, q.cards && q.cards.map((c) => c.id)]));
  assert.notDeepEqual(one, two, "attempt 1 differs from attempt 0");
});

test("progress: normalize drops junk and keeps the small shape", () => {
  const o = P.normalize({ v: 3, g: { classic: "3210", war: "3x", "bad id!": "3", durak: 5 }, days: { "2026-12-01": 30, nope: 4, "2026-12-02": -3 }, goal: 999, last: "classic", junk: [1] });
  assert.equal(o.v, 1);
  assert.equal(o.g.classic, "3210");
  assert.ok(!("war" in o.g) && !("bad id!" in o.g) && !("durak" in o.g));
  assert.deepEqual(plain(o.days), { "2026-12-01": 30 });
  assert.equal(o.goal, 20, "an unknown goal falls back to Regular");
  assert.ok(!("junk" in o));
  assert.deepEqual(plain(P.normalize(null).g), {});
});

test("progress: finishing lessons gives stars and XP, opens the next step, and the test can be taken early", () => {
  for (const k of Object.keys(store)) delete store[k];
  const now = Date.UTC(2026, 11, 23, 12);
  assert.equal(P.unlocked(P.read(), "classic"), 0);
  const r = P.finish("classic", 0, 0, now);
  assert.equal(r.stars, 3);
  assert.equal(r.xp, P.XP.lesson + P.XP.perfect);
  assert.equal(P.starsOf(P.read(), "classic")[0], 3);
  assert.equal(P.unlocked(P.read(), "classic"), 1);
  P.finish("classic", 0, 5, now);
  assert.equal(P.starsOf(P.read(), "classic")[0], 3, "a worse retry keeps the best stars");
  // jump: pass the Easy test (step 7) straight away
  P.finish("classic", 7, 1, now);
  const st = P.starsOf(P.read(), "classic");
  for (let i = 0; i <= 7; i++) assert.ok(st[i] >= 1, "step " + i + " counts as done after the jump");
  assert.equal(st[7], 2);
  assert.equal(P.unlocked(P.read(), "classic"), 8);
  assert.equal(P.todayXp(P.read(), now), 15 + 10 + 20);
  assert.ok(JSON.stringify(P.read()).length < 400, "compact");
});

test("progress: streak counts days in a row and survives until the end of the next day", () => {
  for (const k of Object.keys(store)) delete store[k];
  const day = (d) => Date.UTC(2026, 11, d, 12);
  P.finish("war", 0, 0, day(20));
  P.finish("war", 1, 0, day(21));
  P.finish("war", 2, 0, day(22));
  const o = P.read();
  assert.equal(P.streak(o, day(22)), 3);
  assert.equal(P.streak(o, day(23)), 3, "not played yet today: the streak is still there");
  assert.equal(P.streak(o, day(24)), 0, "a missed day ends it");
  assert.equal(P.setGoal(30), 30);
  assert.equal(P.setGoal(31), 30, "only the offered goals");
});

test("progress is saved inside cu-profile without touching the rest of it", () => {
  store["cu-profile"] = JSON.stringify({ name: "Kid", coins: 5 });
  P.finish("uno", 0, 1, Date.now());
  const saved = JSON.parse(store["cu-profile"]);
  assert.equal(saved.name, "Kid");
  assert.equal(saved.coins, 5);
  assert.equal(P.read().g.uno, "2");
});

test("cloud merge keeps the best stars and the most XP of each day from both devices", () => {
  const base = P.normalize({ g: { classic: "3" }, days: { "2026-12-20": 10 } });
  const phone = P.normalize({ g: { classic: "31", war: "2" }, days: { "2026-12-20": 10, "2026-12-21": 20 } });
  const tablet = P.normalize({ g: { classic: "13", durak: "1" }, days: { "2026-12-20": 30 }, goal: 50 });
  const m = P.merge(base, phone, tablet);
  assert.equal(m.g.classic.slice(0, 2), "33");
  assert.equal(m.g.war, "2");
  assert.equal(m.g.durak, "1");
  assert.equal(m.days["2026-12-20"], 30);
  assert.equal(m.days["2026-12-21"], 20);
});

test("infinite hearts: bought once for 100,000 coins, kept in the owned list", () => {
  let saved = { version: 1, coins: 99999, owned: ["deck:x"] };
  ctx.CUEconomy = { state: () => JSON.parse(JSON.stringify(saved)), write: (s) => { saved = JSON.parse(JSON.stringify(s)); } };
  assert.equal(P.HEARTS_PRICE, 100000);
  assert.equal(P.infiniteHearts(), false);
  const no = P.buyHearts();
  assert.equal(no.ok, false);
  assert.equal(no.need, 1);
  assert.equal(saved.coins, 99999, "nothing taken when there are not enough coins");
  saved.coins = 150000;
  assert.equal(P.buyHearts().ok, true);
  assert.equal(saved.coins, 50000);
  assert.deepEqual(saved.owned, ["deck:x", P.HEARTS_ID]);
  assert.equal(P.infiniteHearts(), true);
  assert.equal(P.buyHearts().already, true, "a second tap does not pay again");
  assert.equal(saved.coins, 50000);
  delete ctx.CUEconomy;
  assert.equal(P.infiniteHearts(), false, "no shop money on the page: no perk");
});

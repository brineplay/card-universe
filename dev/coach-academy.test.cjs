// Coach Max 2.0 (7.1) unit tests: adaptive teaching (coach-adapt.js), practice plan and drill selection
// (coach-drills.js), engine verification of every drill (coach-drills-verify.cjs) and the practice hint rules
// (coach-hints.js). Run: node --test dev/coach-academy.test.cjs
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const V = require("./coach-drills-verify.cjs");

const ctx = V.load(undefined, ["poker-engine.js", "party-engine.js", "coach-lessons.js", "coach-beginner.js", "coach-mastery.js", "coach-hints.js", "coach-adapt.js", "coach-drills.js"]);
const { PartyEngine: E, CUCoachAdapt: AD, CUCoachDrills: D, CUCoachHints: H, CUMastery: M, CUCoachLessons: L } = ctx;
// Objects made inside the vm context have that context's prototypes: compare them as plain data.
const plain = (x) => JSON.parse(JSON.stringify(x));
const store = {};
ctx.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };

test("adaptive state: normalize keeps the small shape and drops junk", () => {
  const st = AD.normalize({ v: 9, g: { durak: { r: "WWXLLDWLWLW", q: "3", m: -2, junk: 1 }, "bad key!": { r: "W" } }, t: { "trump-waste": { ok: 2, miss: "x" } }, extra: [1, 2] });
  assert.deepEqual(plain(st), { v: 1, g: { durak: { r: "LLDWLWLW", q: 3, m: 0 } }, t: { "trump-waste": { ok: 2, miss: 0 } } });
  assert.deepEqual(plain(AD.normalize(null)), { v: 1, g: {}, t: {} });
  assert.equal(AD.normalize({ g: { x: { r: "WLWLWLWLWLWL" } } }).g.x.r.length, 8, "keeps only the last 8 results");
});

test("adaptive state: read/write round trip in the device-only key", () => {
  const st = AD.read();
  AD.answer(st, "classic", { correct: true, ms: 2000 });
  assert.ok(AD.write(st));
  assert.ok(store[AD.KEY], "stored under " + AD.KEY);
  assert.equal(AD.read().g.classic.q, 1);
  assert.ok(JSON.stringify(AD.read()).length < 200, "compact");
});

test("adaptive answers: wrong → re-explain, helped → extra example, quick streak → skip ahead", () => {
  const st = AD.normalize({});
  assert.deepEqual(plain(AD.answer(st, "durak-throw", { correct: false })), { reexplain: true, extra: false, skip: false });
  assert.deepEqual(plain(AD.answer(st, "durak-throw", { correct: true, ms: 3000, tries: 1, tag: "trump-waste" })), { reexplain: false, extra: true, skip: false });
  assert.equal(st.g["durak-throw"].m, 1);
  assert.deepEqual(plain(st.t["trump-waste"]), { ok: 0, miss: 1 });
  assert.equal(AD.answer(st, "durak-throw", { correct: true, ms: 3000 }).skip, false, "one quick answer is not enough");
  assert.equal(AD.answer(st, "durak-throw", { correct: true, ms: 4000 }).skip, true, "two quick answers in a row");
  assert.equal(AD.answer(st, "durak-throw", { correct: true, ms: AD.QUICK_MS + 1 }).skip, false, "a slow answer resets the streak");
  assert.equal(st.g["durak-throw"].q, 0);
  AD.answer(st, "durak-throw", { correct: true, ms: 1000 });
  AD.answer(st, "durak-throw", { correct: false });
  assert.equal(st.g["durak-throw"].q, 0, "a miss resets the streak");
});

test("bot level follows mastery and recent results, never below Casual", () => {
  const st = AD.normalize({});
  assert.equal(AD.botLevel(st, "hearts", 0), 0, "newcomer starts Casual");
  assert.equal(AD.botLevel(st, "hearts", 1), 1, "learner starts Normal");
  assert.equal(AD.botLevel(st, "hearts", 3), 2, "advanced starts Expert");
  AD.result(st, "hearts", "W");
  assert.equal(AD.botLevel(st, "hearts", 1), 1, "one win keeps the level");
  AD.result(st, "hearts", "W");
  assert.equal(AD.botLevel(st, "hearts", 1), 2, "two wins in a row: stronger");
  AD.result(st, "hearts", "L");
  assert.equal(AD.botLevel(st, "hearts", 1), 0, "a loss: easier");
  AD.result(st, "hearts", "L"); AD.result(st, "hearts", "L");
  assert.equal(AD.botLevel(st, "hearts", 0), 0, "floor is Casual");
  assert.equal(AD.botLevel(st, "hearts", 5), 0, "three losses: two steps easier even for experts");
  for (let i = 0; i < 6; i++) AD.result(st, "hearts", "W");
  assert.equal(AD.botLevel(st, "hearts", 5), 2, "ceiling is Expert");
  assert.equal(AD.result(st, "hearts", "?").r.length, 8, "unknown outcomes ignored");
});

test("practice bots at every level only make legal moves; Casual blackjack still stands on high totals", () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const id of ["durak-throw", "classic", "eights", "hearts", "spades", "rummy", "president", "fish", "cheat", "blackjack", "thousand"]) {
    for (const level of [0, 1, 2]) {
      let s = L.make(id, 4242 + level), steps = 0;
      while (s.phase !== "end" && steps++ < 400) {
        const p = s.actor;
        const a = p === 0 ? E.botAction(s, 0) || E.legal(s, 0)[0] : AD.pickBot(E, s, p, level, rnd, (v) => H.recommend(id, v));
        assert.ok(a, id + " level " + level + " has a move");
        assert.ok(E.legal(s, p).some((x) => JSON.stringify(x) === JSON.stringify(a)), id + " level " + level + " move is legal");
        assert.ok(E.apply(s, p, a));
      }
    }
  }
  const s = L.make("blackjack", 1);
  const p = s.actor;
  const v = E.view(s, p);
  const a = AD.pickBot(E, s, p, 0, () => 0);
  if (v.total >= 14) assert.equal(a.type, "stand");
});

test("drill registry: shapes, unique ids valid for CUMastery.lessonDone, known skills", () => {
  const ids = new Set();
  for (const d of D.drills) {
    assert.ok(/^[a-z0-9][a-z0-9-]{0,39}$/i.test(d.id), d.id);
    assert.ok(!ids.has(d.id), "duplicate " + d.id);
    ids.add(d.id);
    assert.ok(M.TAGS[d.tag], d.id + " tag " + d.tag);
    assert.ok(L.entries[d.game] && E.catalog.some((c) => c[0] === d.game), d.id + " game " + d.game);
    assert.ok(d.ask && d.explain && d.options.length >= 2, d.id);
    assert.ok(D.STEPS[d.tag], "simple re-explanation for " + d.tag);
  }
  for (const t of Object.keys(M.TAGS)) assert.ok(D.forTag(t).length >= 2, t + " has at least 2 drills");
});

test("practice plan: weak spots in order, unfinished first, games you play first, starter plan without data", () => {
  const plan = D.plan([{ tag: "defence-cost" }, "points-dump"], { done: [] });
  assert.deepEqual(plain(plan.map((p) => p.tag)), ["defence-cost", "points-dump"]);
  assert.ok(plan.every((p) => p.drills.length === Math.min(3, D.forTag(p.tag).length)));
  const all = D.forTag("defence-cost").map((d) => d.id);
  const done = all.slice(0, 2);
  assert.ok(D.plan(["defence-cost"], { done })[0].drills.every((id) => !done.includes(id) || all.length - done.length < 3), "finished drills go last");
  const tw = D.forTag("trump-waste");
  const uno = tw.find((d) => d.game === "classic");
  assert.equal(D.plan(["trump-waste"], { games: ["classic"], per: 1 })[0].drills[0], uno.id, "a game you play comes first");
  const starter = D.plan(null, {});
  assert.deepEqual(plain(starter.map((p) => p.tag)), plain(D.STARTER));
  assert.ok(starter.every((p) => p.starter));
  assert.equal(D.plan(["no-such-skill"]).length, 0, "unknown skills are skipped");
});

test("similar example: same skill and game first, never repeats", () => {
  const d = D.byId["dr-dc-durak1"];
  const sim = D.similar(d, [d.id]);
  assert.equal(sim.tag, d.tag);
  const used = [d.id];
  for (let i = 0; i < 40; i++) { const s = D.similar(d, used); if (!s) break; assert.ok(!used.includes(s.id)); used.push(s.id); }
  const byGame = D.similar({ game: "mercy" }, []);
  assert.equal(byGame.game, "classic", "UNO variants borrow classic UNO examples");
  assert.equal(D.similar({ game: "war" }, []), null, "no unrelated examples");
});

test("every drill is engine-verified (exact search, seeded rollouts, sure-winner count or rules)", () => {
  // 600 playouts as in dev/engine-check.js, and again with 2400 so a rollout result is not a lucky sample.
  for (const n of [600, 2400]) {
    const res = V.verifyAll(ctx, { n });
    const bad = res.filter((r) => !r.ok);
    assert.deepEqual(plain(bad.map((r) => [r.id, r.problems])), [], n + " playouts");
    assert.equal(res.length, D.drills.length);
  }
});

test("practice hints: recommendations are legal, nudges and judgements are friendly text", () => {
  for (const id of ["durak-throw", "durak-transfer", "classic", "eights", "101", "hearts", "spades", "thousand", "rummy", "fish", "cheat", "president", "nine", "blackjack", "ochko"]) {
    for (let seed = 1; seed <= 6; seed++) {
      const s = L.make(id, seed * 97);
      let steps = 0;
      while (s.phase !== "end" && steps++ < 120) {
        const p = s.actor, v = E.view(s, p);
        if (p === 0) {
          const a = H.recommend(id, v);
          assert.ok(a && v.legal.some((x) => JSON.stringify(x) === JSON.stringify(a)), id + " recommend legal");
          const n = H.nudge(id, v, a);
          assert.ok(typeof n === "string" && n.length > 10 && n.length < 220, id + " nudge: " + n);
          for (const b of v.legal.slice(0, 4)) {
            const j = H.judge(id, v, b);
            if (j) {
              assert.ok(M.TAGS[j.tag] || j.tag === null, id + " judge tag " + j.tag);
              assert.ok(v.legal.some((x) => JSON.stringify(x) === JSON.stringify(j.better)), id + " better move legal");
              assert.notEqual(JSON.stringify(j.better), JSON.stringify(b));
            }
          }
        }
        assert.ok(E.apply(s, p, E.botAction(s, p) || E.legal(s, p)[0]));
      }
    }
  }
});

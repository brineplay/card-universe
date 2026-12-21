// Run: node --test dev/custom-check.cjs        (CUSTOM_N=300 bot games per base game; default 120)
// 7.4 custom games: the rules model (custom-rules.js), share codes, saved presets and their account merge, and the
// engine side (party-engine.js, party-games/gin.js, party-games/speed.js, party-games/classic-bots.js):
//  - every option the editor offers changes how the game plays (no option is ignored by the engine)
//  - games with random valid rules always finish with the engine bots and the classic bots
//  - the 7.4 engine copy for the Arena server stays byte-identical
"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict");
const fs = require("fs"),
  path = require("path");
const ROOT = path.join(__dirname, "..");

// a tiny localStorage for the preset store
const mem = new Map();
global.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const E = require(path.join(ROOT, "party-engine.js"));
require(path.join(ROOT, "party-games", "bots.js"));
require(path.join(ROOT, "party-games", "classic-bots.js"));
const C = require(path.join(ROOT, "custom-rules.js"));
const CB = globalThis.CUBots;
const N = +process.env.CUSTOM_N || 120;

// Deterministic Math.random for the bots, so two runs differ only by their rules.
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Plays one game with bots and returns the finished state (or the state after the step limit).
function play(rules, n, seed, opts = {}) {
  const r = C.normalize(rules),
    id = C.engineId(r);
  const realRandom = Math.random;
  Math.random = seeded(seed * 7919 + 1);
  try {
    const s = E.create(id, n, seed, C.engineRules(r));
    const rt = !!(E.module(id) && E.module(id).realtime);
    const trace = [];
    let steps = 0;
    while (s.phase !== "end" && steps < (opts.limit || 20000)) {
      let moved = false;
      if (rt) {
        for (let p = 0; p < n && !moved; p++) {
          if (!E.legal(s, p).length) continue;
          const a = E.botAction(s, p);
          if (a && E.apply(s, p, a)) moved = true;
        }
      } else {
        const p = s.actor;
        const a = opts.classic && CB.classic.supports(id) && !E.module(id) ? CB.classic.act(E, s, p, { level: opts.level || "normal" }) : E.botAction(s, p);
        assert.ok(a, `${r.base}: no bot action in phase ${s.phase}`);
        assert.ok(E.apply(s, p, a), `${r.base}: illegal bot action ${JSON.stringify(a)}`);
        moved = true;
      }
      if (!moved) break;
      if (opts.trace && steps < 400) {
        const v = E.view(s, 0);
        delete v.rules;
        delete v.rev;
        trace.push(JSON.stringify(v));
      }
      steps++;
    }
    s.trace = trace;
    s.steps = steps;
    return s;
  } finally {
    Math.random = realRandom;
  }
}
const fingerprint = (s) => JSON.stringify([s.trace, s.winners, s.reason, s.totals, s.scores, s.steps]);

test("validation: impossible and contradictory rules are errors, odd ones are warnings", () => {
  const errs = (r) => C.check(r).errors.map((e) => e.key);
  const warns = (r) => C.check(r).warnings.map((e) => e.key);
  assert.deepEqual(errs({ base: "durak" }), []);
  assert.deepEqual(errs({ base: "durak", min: 5, max: 3 }), ["min"]);
  assert.deepEqual(errs({ base: "durak", hand: 10, max: 6 }), ["hand"], "60 cards from a 36-card deck");
  assert.deepEqual(errs({ base: "durak", hand: 10, max: 5, deck: 52 }), [], "50 cards fit in 52");
  assert.deepEqual(errs({ base: "eights", wild: "8", skip: "8" }), ["skip"], "one rank, two effects");
  assert.deepEqual(errs({ base: "eights", deck: 36, wild: "2" }), ["wild"], "no 2s in a 36-card deck");
  assert.deepEqual(errs({ base: "eights", stack: true }), ["stack"], "stacking without a draw card");
  assert.deepEqual(errs({ base: "eights", stack: true, draw2: "2" }), []);
  assert.deepEqual(errs({ base: "eights", stack: true, deck: 54, jokerDraw: 4 }), [], "drawing jokers can be stacked");
  assert.deepEqual(errs({ base: "speed", hand: 7, stock: 10, side: 6 }), [], "34 cards");
  assert.deepEqual(errs({ base: "speed", stock: 20, side: 6 }), [], "exactly 52 cards");
  assert.deepEqual(errs({ base: "speed", hand: 7, stock: 6 }), [], "a stock below 10 isn't offered (falls back to the default)");
  assert.deepEqual(warns({ base: "durak", attackers: "neighbors", max: 3 }), ["attackers"]);
  assert.deepEqual(warns({ base: "hearts", pass: "across", min: 3, max: 5 }), ["pass"]);
  assert.deepEqual(warns({ base: "hearts", moon: true, queen: false }), ["moon"]);
  assert.deepEqual(warns({ base: "gin", knock: 0 }), ["knock"]);
  assert.deepEqual(warns({ base: "speed", wrap: false, same: false }), ["wrap"]);
  assert.equal(C.message(C.check({ base: "durak", hand: 10, max: 6 }).errors[0]), "Too many cards: 6 players with 10 cards each need 60 cards, but the deck has 36.");
  assert.equal(C.message(C.check({ base: "eights", wild: "J", skip: "J" }).errors[0]), "The J can't be both the wild card and the skip card.");
  // a rules object that fails validation can't be played
  assert.equal(C.fits({ base: "eights", stack: true }, 3), false);
  assert.equal(C.fits({ base: "eights", stack: true, draw2: "2" }, 3), true);
  assert.equal(C.fits({ base: "eights", min: 3, max: 4 }, 2), false);
});

test("normalize: unknown fields and values fall back to the defaults", () => {
  const r = C.normalize({ base: "uno", hand: 99, stack: "yes", evil: "<script>", name: "  a\u0000b<i>  c " });
  assert.equal(r.hand, 7);
  assert.equal(r.stack, false);
  assert.equal(r.evil, undefined);
  assert.equal(r.name, "ab i c".replace(" i", "i"));
  assert.equal(C.normalize({ base: "nope" }).base, "durak");
  assert.equal(C.normalize({ base: "gin", name: "x".repeat(50) }).name.length, 32);
  assert.equal(C.normalize({ base: "hearts" }).min, 4, "Hearts starts at the usual 4 players");
  assert.equal(C.normalize({ base: "hearts", min: 3 }).min, 3);
  assert.equal(C.normalize({ base: "gin", min: 3, max: 6 }).max, 2, "Gin Rummy is for two");
});

test("share codes: round trip, links, short codes and broken input", () => {
  const rnd = seeded(5);
  for (const base of C.BASE_IDS) {
    for (let k = 0; k < 200; k++) {
      const raw = { base, name: k % 3 ? "Игра " + k + " ♠ 🃏" : "" };
      for (const o of C.optionsOf(base)) {
        const v = C.valuesOf(base, o);
        raw[o.key] = v[Math.floor(rnd() * v.length)];
      }
      const r = C.normalize(raw),
        code = C.encode(r);
      assert.match(code, /^[A-Z]1[0-9a-z]+\.[A-Za-z0-9_-]*$/);
      assert.deepEqual(C.decode(code), r);
      assert.deepEqual(C.decode("https://carduniverse.app/custom.html#play=" + code), r);
      assert.deepEqual(C.decode("https://carduniverse.app/party.html?solo=1&custom=" + code), r);
      const short = C.shortCode(r),
        bare = C.decode(short);
      assert.ok(bare, short);
      for (const o of C.optionsOf(base)) assert.equal(bare[o.key], r[o.key], short + " " + o.key);
    }
  }
  for (const bad of ["", "hello", "X1abc", "D1", "D1zzzzzzzz", "D2" + C.encode({ base: "durak" }).slice(2), "U1" + "0".repeat(40)]) assert.equal(C.decode(bad), null, bad);
  assert.ok(C.link({ base: "durak" }).endsWith("custom.html#play=" + C.encode({ base: "durak" })));
});

test("summary and description name only what applies", () => {
  assert.equal(C.summary({ base: "durak" }), "Standard rules");
  assert.equal(C.summary({ base: "durak", hand: 8, transfer: true }), "Starting hand: 8 cards · Transfers: On");
  assert.ok(!C.describe({ base: "eights", deck: 52 }).some((x) => x.key === "jokerDraw"), "jokers only with the joker deck");
  assert.ok(C.describe({ base: "eights", deck: 54 }).some((x) => x.key === "jokerDraw"));
  assert.ok(!C.describe({ base: "speed" }).some((x) => x.key === "timer"), "no turn timer in a real-time game");
});

test("presets: save, rename, copy limit, delete and the account merge", () => {
  mem.clear();
  const a = C.save({ base: "durak", name: "Mine", hand: 8 });
  const b = C.save({ base: "gin", name: "Quick", target: 50 });
  assert.equal(C.list().length, 2);
  assert.equal(C.get(a).rules.hand, 8);
  C.rename(a, "Renamed");
  assert.equal(C.get(a).rules.name, "Renamed");
  assert.equal(C.get(a).rules.hand, 8, "rename keeps the rules");
  C.remove(b);
  assert.deepEqual(C.list().map((x) => x.id), [a]);
  const stored = JSON.parse(localStorage.getItem("cu-profile")).customGames;
  assert.ok(stored.some((x) => x.id === b && x.d === true && !x.c), "a deleted preset stays as a small marker");
  // other profile keys survive
  const p = JSON.parse(localStorage.getItem("cu-profile"));
  p.mastery = { x: 1 };
  localStorage.setItem("cu-profile", JSON.stringify(p));
  C.save({ base: "uno", name: "U" });
  assert.deepEqual(JSON.parse(localStorage.getItem("cu-profile")).mastery, { x: 1 });
  // the limit
  for (let i = C.list().length; i < C.LIMIT; i++) assert.ok(C.save({ base: "uno", name: "n" + i }));
  assert.equal(C.save({ base: "uno", name: "one too many" }), null);
  // merge: newest edit wins per preset, a delete on one device beats an older edit on another
  const t = Date.now();
  const x1 = { id: "aaaaaa01", c: C.encode({ base: "durak", name: "old" }), u: t - 5000 };
  const x1new = { id: "aaaaaa01", c: C.encode({ base: "durak", name: "new" }), u: t - 1000 };
  const x2 = { id: "bbbbbb02", c: C.encode({ base: "uno", name: "kept" }), u: t - 4000 };
  const x2del = { id: "bbbbbb02", d: true, u: t - 2000 };
  const oldDel = { id: "cccccc03", d: true, u: t - 61 * 86400000 };
  const m = C.merge([], [x1, x2del, oldDel], [x1new, x2, { id: "bad id", c: "x", u: 1 }]);
  assert.deepEqual(
    m.map((x) => [x.id, x.d ? "deleted" : C.decode(x.c).name]),
    [
      ["bbbbbb02", "deleted"],
      ["aaaaaa01", "new"],
    ]
  );
});

test("the engine: custom rules change the deal and the room sizes", () => {
  const deal = (rules, n) => E.create(C.engineId(rules), n, 42, C.engineRules(C.normalize(rules)));
  assert.equal(C.engineId({ base: "durak", transfer: true }), "durak-transfer");
  assert.equal(C.engineId({ base: "durak" }), "durak-throw");
  let s = deal({ base: "durak", deck: 52, hand: 9 }, 4);
  assert.ok(s.h.every((h) => h.length === 9));
  assert.equal(s.h.flat().length + s.deck.length, 52, "52-card deck");
  assert.equal(deal({ base: "durak" }, 4).h.flat().length + deal({ base: "durak" }, 4).deck.length, 36, "36-card deck");
  s = deal({ base: "uno", hand: 3 }, 5);
  assert.ok(s.h.every((h) => h.length === 3));
  s = deal({ base: "eights", hand: 9, deck: 54 }, 2);
  assert.ok(s.h.every((h) => h.length === 9));
  assert.equal([...s.h.flat(), ...s.deck, ...s.discard].filter((c) => c.r === "JK").length, 2, "two jokers in the deck");
  s = deal({ base: "eights", deck: 36 }, 2);
  assert.equal([...s.h.flat(), ...s.deck, ...s.discard].length, 36);
  s = deal({ base: "hearts", min: 3, max: 6 }, 5);
  assert.ok(s.h.every((h) => h.length === 10), "5 players: 50 cards, 10 each");
  s = deal({ base: "gin", hand: 7 }, 2);
  assert.ok(s.h.every((h) => h.length === 7));
  s = deal({ base: "speed", hand: 3, stock: 12, side: 4 }, 2);
  const v = E.view(s, 0);
  assert.equal(v.hand.length, 3);
  assert.equal(v.draw, 9);
  // compatible() follows the custom player limits
  const r = C.engineRules(C.normalize({ base: "uno", min: 3, max: 4 }));
  assert.equal(E.compatible("classic", 2, r), false);
  assert.equal(E.compatible("classic", 3, r), true);
  assert.equal(E.compatible("classic", 5, r), false);
  // the view tells every player the rules, and the scores only in games to a target
  assert.equal(E.view(deal({ base: "uno", target: 100 }, 3), 1).rules.target, 100);
  assert.ok(Array.isArray(E.view(deal({ base: "uno", target: 100 }, 3), 1).totals));
  assert.equal(E.view(deal({ base: "uno" }, 3), 1).totals, undefined);
});

// Every option the editor shows must make a difference: the same seeds played by the same deterministic bots
// give a different game when only that option changes.
const PREREQ = {
  eights: { jokerDraw: { deck: 54 }, stack: { draw2: "2" } },
};
const PLAYERS = { durak: 4, eights: 4, uno: 4, hearts: 4, gin: 2, speed: 2 };
for (const base of C.BASE_IDS) {
  test(`every ${C.BASES[base].name} option changes the game`, () => {
    for (const o of C.optionsOf(base)) {
      if (["min", "max", "timer"].includes(o.key)) continue; // room settings, checked in the browser tests
      const pre = (PREREQ[base] && PREREQ[base][o.key]) || {};
      const ref = C.normalize(Object.assign({ base }, pre));
      for (const v of C.valuesOf(base, o)) {
        if (v === ref[o.key]) continue;
        const alt = C.normalize(Object.assign({ base }, pre, { [o.key]: v }));
        if (!C.check(alt).ok) continue; // e.g. a rank already used by another effect
        let n = PLAYERS[base];
        if (o.key === "attackers") n = 5; // neighbors only matter with 4+ players around the table
        if (base === "hearts" && o.key === "pass" && v === "across") n = 4;
        let differs = false;
        for (let seed = 1; seed <= 30 && !differs; seed++) {
          const a = play(ref, n, seed, { trace: true }),
            b = play(alt, n, seed, { trace: true });
          if (fingerprint(a) !== fingerprint(b)) differs = true;
        }
        assert.ok(differs, `${base}: ${o.key} = ${JSON.stringify(v)} plays exactly like ${JSON.stringify(ref[o.key])}`);
      }
    }
  });
}

test(`random valid rules: ${N} bot games per base game all finish`, () => {
  const rnd = seeded(11);
  for (const base of C.BASE_IDS) {
    let played = 0;
    for (let k = 0; played < N && k < N * 4; k++) {
      const raw = { base };
      for (const o of C.optionsOf(base)) {
        const v = C.valuesOf(base, o);
        raw[o.key] = v[Math.floor(rnd() * v.length)];
      }
      if (raw.min > raw.max) [raw.min, raw.max] = [raw.max, raw.min];
      const r = C.normalize(raw);
      if (!C.check(r).ok) continue;
      const n = r.min + Math.floor(rnd() * (r.max - r.min + 1));
      const s = play(r, n, k + 1, { classic: k % 2 === 1, level: ["casual", "normal", "expert"][k % 3], limit: 30000 });
      assert.equal(s.phase, "end", `${base} ${JSON.stringify(r)} with ${n} players did not finish (${s.steps} steps)`);
      played++;
    }
    assert.ok(played >= N, base + " played " + played);
  }
});

test("standard games are unchanged: no rules object means the old engine path", () => {
  for (const id of ["durak-throw", "durak-transfer", "classic", "eights", "hearts", "gin", "speed"]) {
    const s = E.create(id, id === "gin" || id === "speed" ? 2 : 4, 9);
    assert.equal(s.rules, undefined, id);
    assert.equal(E.view(s, 0).rules, undefined, id);
  }
});

test("the Arena server's engine copy is identical", () => {
  assert.ok(fs.readFileSync(path.join(ROOT, "party-engine.js")).equals(fs.readFileSync(path.join(ROOT, "backend", "arena", "party-engine.js"))));
});

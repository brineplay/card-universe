/* Card Universe 7.2 — shared bot framework for PartyEngine game modules (window.CUBots, also require()-able).
   Every new game (Gin Rummy, Cribbage, Speed, Euchre, Canasta, Bridge, Egyptian Ratscrew, Pinochle) uses it so
   difficulty, personalities, reaction times and search behave the same everywhere.

   Seat configuration lives in the engine state: s.ai[p] = {level, persona} (host-only; views never show it).
   party.js fills it when a match starts, tutorial practice and the analyser set it as they need.
     level   'casual' | 'normal' | 'expert'  (UI also offers 'adaptive', resolved to one of these before the match)
             'rollout' is internal: a very fast policy for search and post-match analysis playouts.
     persona 'cautious' | 'bold' | 'tricky' | 'steady' — name, avatar line and small play differences (traits).

   API
     config(s, p)                -> {level, L (0..2, rollout -1), persona, risk, bluff, patience, speed}
     assign(seats, level, seed)  -> [{level, persona}|null] personas rotate so two bots rarely share one
     choose(items, score, cfg, rand) -> item. Expert: the best. Normal: best, small chance of the second best.
                                    Casual: often a random item from the better half (plausible, simple).
     think(cfg)                  -> ms a turn-based bot waits before acting (human-like pace)
     reaction(cfg, rand, kind)   -> ms a real-time bot needs to react (slap, play to a pile); by level and persona
     search({cands, worlds, sample, value, rand, budget, min}) -> {best, index, scores, worlds}
                                    determinised Monte Carlo: every candidate is scored on the same sampled worlds
                                    (common random numbers); stops after `worlds` samples or `budget` ms (at least
                                    `min` samples). value(world, cand, rand) returns a number (higher is better).
     unknown(all, known)         -> cards of `all` whose id is not in `known` (helper for sampling hidden hands)
     adaptive(gameId, masteryIndex) / result(gameId, 'W'|'L'|'D')  solo difficulty that follows recent results,
                                    stored by CUCoachAdapt (coach-adapt.js) under the scope "solo:<gameId>".
     text(level|persona, lang)   -> display strings; LEVELS, PERSONAS, ORDER constants. */
(function (root) {
  "use strict";
  const LEVELS = ["casual", "normal", "expert"];
  const LEVEL_TEXT = {
    casual: ["Casual", "Лёгкий"],
    normal: ["Normal", "Средний"],
    expert: ["Expert", "Эксперт"],
    adaptive: ["Adaptive", "Адаптивный"],
  };
  const PERSONAS = {
    cautious: {
      id: "cautious",
      icon: "🛡️",
      name: ["Cautious", "Осторожный"],
      line: ["Plays it safe and takes few risks.", "Играет надёжно и почти не рискует."],
      risk: -0.6,
      bluff: 0.05,
      patience: 0.25,
      speed: 1.15,
    },
    bold: {
      id: "bold",
      icon: "🔥",
      name: ["Bold", "Смелый"],
      line: ["Goes for the big win.", "Играет на крупную победу."],
      risk: 0.7,
      bluff: 0.25,
      patience: 0.85,
      speed: 0.9,
    },
    tricky: {
      id: "tricky",
      icon: "🎭",
      name: ["Tricky", "Хитрый"],
      line: ["Sets traps and hides plans.", "Ставит ловушки и скрывает планы."],
      risk: 0.2,
      bluff: 0.7,
      patience: 0.55,
      speed: 1,
    },
    steady: {
      id: "steady",
      icon: "⚖️",
      name: ["Steady", "Уравновешенный"],
      line: ["Calm, balanced and hard to rattle.", "Спокойный, ровный, его трудно выбить из колеи."],
      risk: 0,
      bluff: 0.1,
      patience: 0.5,
      speed: 1,
    },
  };
  const ORDER = ["steady", "bold", "cautious", "tricky"];
  const THINK = { casual: 900, normal: 720, expert: 620, rollout: 0 };
  // Real-time reaction windows [min, max] in ms: a casual bot is beatable by a quick human, an expert is quick but
  // still human (never under ~0.25 s), so a fast player can win races.
  const REACT = { casual: [780, 1350], normal: [470, 820], expert: [260, 470], rollout: [0, 0] };

  function config(s, p) {
    const a = (s && s.ai && s.ai[p]) || null;
    const level = a && (LEVELS.includes(a.level) || a.level === "rollout") ? a.level : "normal";
    const persona = a && PERSONAS[a.persona] ? a.persona : "steady";
    const t = PERSONAS[persona];
    return {
      level,
      L: level === "rollout" ? -1 : LEVELS.indexOf(level),
      persona,
      risk: t.risk,
      bluff: t.bluff,
      patience: t.patience,
      speed: t.speed,
    };
  }
  function assign(seats, level = "normal", seed = 0) {
    let k = Math.abs(seed | 0) % ORDER.length;
    return seats.map((isBot) => (isBot ? { level, persona: ORDER[k++ % ORDER.length] } : null));
  }
  function choose(items, score, cfg = {}, rand = Math.random) {
    if (!items.length) return null;
    if (items.length === 1) return items[0];
    const ranked = items.map((x, i) => ({ x, v: score(x), i })).sort((a, b) => b.v - a.v || a.i - b.i);
    const level = cfg.level || "normal";
    if (level === "expert" || level === "rollout") return ranked[0].x;
    if (level === "normal") return rand() < 0.08 && ranked[1].v > ranked[0].v - 4 ? ranked[1].x : ranked[0].x;
    // casual: a plausible but simple choice
    if (rand() < 0.4) {
      const half = ranked.slice(0, Math.max(1, Math.ceil(ranked.length / 2)));
      return half[Math.floor(rand() * half.length)].x;
    }
    return ranked[0].x;
  }
  function think(cfg = {}) {
    return Math.round((THINK[cfg.level] ?? 720) * (cfg.speed || 1));
  }
  function reaction(cfg = {}, rand = Math.random, kind = "") {
    const [lo, hi] = REACT[cfg.level] || REACT.normal;
    const slap = kind === "slap" ? 0.92 : 1;
    return Math.round((lo + (hi - lo) * rand()) * (cfg.speed || 1) * slap);
  }
  function now() {
    return typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
  }
  function search(o) {
    const cands = o.cands || [];
    if (cands.length <= 1) return { best: cands[0] ?? null, index: 0, scores: [0], worlds: 0 };
    const rand = o.rand || Math.random,
      max = o.worlds || 8,
      min = Math.min(max, o.min || 2),
      budget = o.budget || 150,
      t0 = now();
    const sum = cands.map(() => 0);
    let k = 0;
    for (; k < max; k++) {
      if (k >= min && now() - t0 > budget) break;
      const w = o.sample(rand, k);
      for (let i = 0; i < cands.length; i++) sum[i] += o.value(o.clone ? o.clone(w) : w, cands[i], rand);
    }
    const scores = sum.map((x) => x / Math.max(1, k));
    let b = 0;
    for (let i = 1; i < cands.length; i++) if (scores[i] > scores[b] + 1e-9) b = i;
    return { best: cands[b], index: b, scores, worlds: k };
  }
  function unknown(all, known) {
    const ids = new Set(known.map((c) => (typeof c === "number" ? c : c.id)));
    return all.filter((c) => !ids.has(c.id));
  }
  // Solo adaptive difficulty: reuses Coach Max's adaptive state (coach-adapt.js) under its own scope.
  const scope = (id) => "solo:" + id;
  function adaptive(gameId, masteryIndex = 0) {
    const AD = root.CUCoachAdapt;
    if (!AD) return "normal";
    try {
      return LEVELS[AD.botLevel(AD.read(), scope(gameId), masteryIndex)] || "normal";
    } catch (e) {
      return "normal";
    }
  }
  function result(gameId, outcome) {
    const AD = root.CUCoachAdapt;
    if (!AD || !/^[WLD]$/.test(outcome)) return false;
    try {
      const st = AD.read();
      AD.result(st, scope(gameId), outcome);
      return AD.write(st);
    } catch (e) {
      return false;
    }
  }
  // Real-time arbitration (party.js host, unit-tested in dev/games-check.cjs). queue: [{p, a, rev, at, seq}] where
  // at = estimated press time (arrival minus half the measured round trip). Moves are applied in press order; a move
  // made against an older state (rev) is refused unless the module's stale(s, p, a, seenRev) accepts it.
  function arbitrate(E, s, queue, M) {
    const q = queue.slice().sort((a, b) => a.at - b.at || a.seq - b.seq),
      applied = [],
      late = [];
    for (const x of q) {
      const fresh = x.rev === s.rev || !!(M && M.stale && M.stale(s, x.p, x.a, x.rev) === true);
      if (s.phase !== "end" && fresh && E.apply(s, x.p, x.a)) applied.push(x);
      else late.push(x);
    }
    return { applied, late };
  }
  function text(key, lang = "en") {
    const x = LEVEL_TEXT[key] || PERSONAS[key]?.name;
    return x ? x[lang === "ru" ? 1 : 0] : String(key);
  }
  function rng(seed) {
    let x = seed >>> 0;
    return () => {
      x = (x + 0x6d2b79f5) >>> 0;
      let t = Math.imul(x ^ (x >>> 15), x | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const api = {
    LEVELS,
    LEVEL_TEXT,
    PERSONAS,
    ORDER,
    REACT,
    config,
    assign,
    choose,
    think,
    reaction,
    search,
    unknown,
    adaptive,
    result,
    arbitrate,
    text,
    rng,
  };
  root.CUBots = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window === "undefined" ? globalThis : window);

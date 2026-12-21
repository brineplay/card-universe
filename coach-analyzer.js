/* Coach Max 2.0 — post-match analysis (Card Universe 7.1).

   Fair-play design
   - During a match the recorder only stores the LOCAL player's decisions: the player's own view, the legal
     options and the chosen action. The engine state is stored MASKED: every card the player could not see is
     removed from its place (the place keeps an anonymous slot) and put into one pool sorted by card id, so
     the stored data cannot tell where any hidden card really was. Nothing is analysed during a match.
   - After the match the analyser re-deals the pool into the hidden slots at random (seeded), many times
     ("determinisation"), plays every candidate move out to the end with the engine's own bots, and compares
     the results. The true hidden cards are never used.
   - Works for every PartyEngine game (catalog, legal, apply, view, botAction, trainingApply/trainingBot), so a
     new engine module gets reviews automatically. Game-specific mistake tags, scores and hidden-information
     rules plug in with CUCoachAnalyzer.register(gameId, {tag(ctx), score(s, seat, start), memory, public,
     scrub(s, seat), skip, analyze(log), engine}).
   - Runs inside a Web Worker (this same file, importScripts of the engines) or, without workers, in short
     main-thread slices. A deterministic step budget (not wall-clock time) sets the number of replays, so the
     same match always gives the same review.
   Exposes window.CUCoachAnalyzer (also usable from Node and inside the worker). */
(function (root) {
  "use strict";
  const SU = ["♠", "♥", "♦", "♣"],
    RK = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
  const GRADES = ["best", "good", "inacc", "mist", "blun"];
  const UNO = ["classic", "mercy", "flip", "wild", "attack", "flex", "go", "junior", "party", "teams", "chaos"];
  const DURAK = ["durak-throw", "durak-transfer", "durak-combined"];
  const NAMES = {
    "durak-throw": "Durak · Throw-in", "durak-transfer": "Durak · Transfer", "durak-combined": "Durak · Combined",
    classic: "Classic UNO", mercy: "UNO No Mercy", flip: "UNO Flip!", wild: "UNO All Wild!", attack: "UNO Attack",
    flex: "UNO Flex!", go: "UNO Go! / Mini", junior: "UNO Junior", party: "UNO Party!", teams: "UNO Teams",
    chaos: "Ultimate Chaos", eights: "Crazy Eights", fish: "Go Fish", war: "War", ochko: "Russian Twenty-One",
    blackjack: "Blackjack", nine: "Devyatka", akulina: "Akulina", 101: "101", cheat: "Cheat", president: "President",
    hearts: "Hearts", spades: "Spades", rummy: "Rummy", thousand: "1000", solitaire: "Solitaire",
    "poker-holdem": "Texas Hold’em", "poker-draw": "Five-Card Draw",
  };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const isObj = (x) => x && typeof x === "object" && !Array.isArray(x);
  // 7.2 game modules carry their review rules (module.analyzer) and register on first use, so a module loaded
  // before or after this file, in a page, the worker or Node, is reviewed the same way.
  const modEngine = () => {
    if (root.PartyEngine) return root.PartyEngine;
    try {
      return typeof require === "function" ? (root.PartyEngine = require("./party-engine.js")) : null;
    } catch (e) {
      return null;
    }
  };
  const plugins = new Proxy({}, {
    get(t, k) {
      if (typeof k === "string" && !(k in t)) {
        const E = modEngine(), M = E && E.module && E.module(k);
        if (M && M.analyzer) t[k] = Object.assign({}, M.analyzer);
      }
      return t[k];
    },
  });
  if (root.CUGames && root.CUGames.all) for (const m of root.CUGames.all()) if (!NAMES[m.id]) NAMES[m.id] = m.name;
  const engine = (id) =>
    plugins[id]?.engine ||
    root.PartyEngine ||
    (typeof require === "function" ? (root.PartyEngine = require("./party-engine.js")) : null);

  /* ---------- seeded randomness ---------- */
  function hash(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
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
  function shuffle(a, rand) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /* ---------- cards ---------- */
  const isCard = (o) =>
    isObj(o) &&
    typeof o.id === "number" &&
    ((typeof o.r === "string" && typeof o.s === "string") || (typeof o.c === "string" && typeof o.t === "string"));
  const code = (c) => (!c ? "?" : c.t !== undefined ? "u:" + c.c + ":" + c.t : c.r + c.s);
  function visibleIds(view, out = new Set()) {
    (function walk(x) {
      if (Array.isArray(x)) x.forEach(walk);
      else if (isObj(x)) {
        if (isCard(x)) out.add(x.id);
        for (const k in x) if (k !== "legal") walk(x[k]);
      }
    })(view);
    return out;
  }

  /* ---------- masking and determinisation ---------- */
  // Fields that may hold future randomness; never stored.
  const SCRUB = ["trainingRng", "seed", "rng", "rngState"];
  function mask(state, seat, opts = {}) {
    const plugin = plugins[state.id] || {};
    const fixed = opts.fixed || new Set();
    const pub = new Set(opts.public || plugin.public || ["discard"]);
    const s = clone(state);
    for (const k of SCRUB) delete s[k];
    if (plugin.scrub) plugin.scrub(s, seat);
    const groups = new Map(),
      pool = [];
    (function walk(x, top) {
      const visit = (parent, key, t) => {
        const o = parent[key];
        if (isCard(o)) {
          if (fixed.has(o.id) || pub.has(t)) return;
          let g = groups.get(o.id);
          if (g === undefined) {
            g = groups.size;
            groups.set(o.id, g);
            pool.push(o);
          }
          parent[key] = { "?": g };
        } else if (o && typeof o === "object") walk(o, t);
      };
      if (Array.isArray(x)) for (let i = 0; i < x.length; i++) visit(x, i, top);
      else for (const k of Object.keys(x)) visit(x, k, top === null ? k : top);
    })(s, null);
    pool.sort((a, b) => a.id - b.id);
    return { s, pool };
  }
  // Re-deal the pool into the anonymous slots. Same rand sequence -> same deal.
  function fill(m, rand) {
    const pool = shuffle(m.pool.slice(), rand);
    const s = clone(m.s);
    (function walk(x) {
      const keys = Array.isArray(x) ? x.keys() : Object.keys(x);
      for (const k of keys) {
        const o = x[k];
        if (isObj(o) && o["?"] !== undefined && Object.keys(o).length === 1) x[k] = clone(pool[o["?"]]);
        else if (o && typeof o === "object") walk(o);
      }
    })(s);
    return s;
  }

  /* ---------- engine helpers ---------- */
  function same(a, b) {
    if (!a || !b) return false;
    const ka = Object.keys(a).filter((k) => a[k] !== undefined),
      kb = Object.keys(b).filter((k) => b[k] !== undefined);
    return ka.length === kb.length && ka.every((k) => a[k] === b[k]);
  }
  // Exact match first; then a looser match on the fields the caller knew (a target chosen later, etc.).
  function match(legal, a) {
    if (!a) return null;
    let x = legal.find((l) => same(l, a));
    if (x) return x;
    const keys = Object.keys(a).filter((k) => a[k] !== undefined && a[k] !== null);
    return legal.find((l) => keys.every((k) => l[k] === a[k])) || null;
  }
  function applyIn(E, s, p, a) {
    return E.trainingApply ? E.trainingApply(s, p, a) : E.apply(s, p, a);
  }
  function botIn(E, s, p) {
    return E.trainingBot ? E.trainingBot(s, p) : E.botAction(s, p);
  }
  function rollout(E, s, cap) {
    let steps = 0;
    while (s.phase !== "end" && steps < cap) {
      const p = s.actor;
      if (!(p >= 0)) break;
      const a = botIn(E, s, p);
      if (!a || !applyIn(E, s, p, a)) break;
      steps++;
    }
    return steps;
  }
  function score(plugin, s, seat, start) {
    if (plugin.score) return plugin.score(s, seat, start);
    if (s.phase !== "end") return 0.5;
    const w = s.winners || [];
    return w.includes(seat) ? 1 : w.length ? 0 : 0.5;
  }
  function candidates(E, s0, seat, legal, chosen, max, seed) {
    const out = [],
      keys = new Set(),
      key = (a) => JSON.stringify(a);
    const add = (a) => {
      if (!a || out.length >= max) return;
      const k = key(a);
      if (!keys.has(k)) {
        keys.add(k);
        out.push(a);
      }
    };
    add(chosen);
    // The engine bot's own idea for this position (seeded, so it is the same every time).
    const t = clone(s0);
    t.trainingRng = seed;
    add(match(legal, botIn(E, t, seat)));
    // Other colours/targets of the same card, then one option per card, then the rest.
    if (chosen.id !== undefined) legal.filter((a) => a.type === chosen.type && a.id === chosen.id).forEach(add);
    const per = new Set();
    for (const a of legal) {
      const k = a.type + ":" + (a.id ?? a.rank ?? a.bid ?? a.index ?? "");
      if (!per.has(k)) {
        per.add(k);
        add(a);
      }
    }
    legal.forEach(add);
    return out;
  }

  /* ---------- grading ---------- */
  const T_BEST = 0.02,
    T_GOOD = 0.06,
    T_INACC = 0.12,
    T_MIST = 0.22;
  function gradeOf(loss, se, isBest) {
    if (isBest || loss <= T_BEST) return "best";
    if (loss < T_GOOD || loss < 2 * se) return "good";
    if (loss < T_INACC) return "inacc";
    if (loss < T_MIST) return "mist";
    return "blun";
  }
  function moveAccuracy(grade, loss) {
    if (grade === "best") return 100;
    const f = Math.round(100 * Math.pow(Math.max(0, 1 - loss / 0.4), 1.3));
    return grade === "good" ? Math.max(82, Math.min(98, f)) : Math.min(f, 79);
  }
  const ACC_BY_GRADE = { best: 100, good: 86, inacc: 66, mist: 42, blun: 15 };

  /* ---------- one decision ---------- */
  function* evalDecision(gameId, d, seat, seed, K, cap, counter) {
    const E = engine(gameId),
      plugin = plugins[gameId] || {};
    const rand = rng(seed);
    const s0 = fill(d.m, rand);
    const legal = E.legal(s0, seat);
    if (legal.length < 2) return { forced: true };
    const chosen = match(legal, d.a);
    if (!chosen) return { skip: true };
    const cands = candidates(E, s0, seat, legal, chosen, 8, (seed ^ 0x51ed27) >>> 0);
    const S = cands.map(() => []);
    for (let k = 0; k < K; k++) {
      const sk = k === 0 ? s0 : fill(d.m, rand);
      const rs = (seed ^ Math.imul(k + 1, 0x9e3779b1)) >>> 0;
      for (let i = 0; i < cands.length; i++) {
        const s = clone(sk);
        s.trainingRng = rs;
        if (!applyIn(E, s, seat, cands[i])) {
          S[i].push(NaN);
          continue;
        }
        counter.steps += 1 + rollout(E, s, cap);
        S[i].push(score(plugin, s, seat, sk));
      }
      counter.done++;
      yield;
    }
    const mean = (a) => {
      const v = a.filter((x) => !Number.isNaN(x));
      return v.length ? v.reduce((p, q) => p + q, 0) / v.length : -1;
    };
    const means = S.map(mean);
    let b = 0;
    for (let i = 1; i < cands.length; i++) if (means[i] > means[b] + 1e-9) b = i;
    if (means[0] >= means[b] - 1e-9) b = 0;
    const diffs = S[b].map((x, k) => x - S[0][k]).filter((x) => !Number.isNaN(x));
    const loss = Math.max(0, mean(diffs));
    const sd = diffs.length > 1 ? Math.sqrt(diffs.reduce((p, x) => p + (x - loss) ** 2, 0) / (diffs.length - 1)) : 0;
    const se = diffs.length ? sd / Math.sqrt(diffs.length) : 1;
    const grade = gradeOf(loss, se, b === 0);
    return {
      grade,
      loss: +loss.toFixed(4),
      se: +se.toFixed(4),
      chosen,
      best: b === 0 ? null : cands[b],
      better: diffs.filter((x) => x > 1e-9).length,
      worse: diffs.filter((x) => x < -1e-9).length,
      k: diffs.length,
      pa: +means[0].toFixed(3),
      pb: +means[b].toFixed(3),
      legal: legal.length,
      tried: cands.length,
    };
  }

  /* ---------- mistake tags ---------- */
  function tagsKnown() {
    return root.CUMastery?.TAGS || null;
  }
  function validTag(t) {
    const all = tagsKnown();
    return t && (!all || all[t]) ? t : "tempo";
  }
  function cardOf(view, id) {
    return (view.hand || []).find((c) => c.id === id) || null;
  }
  const unoAction = (c) => c && !/^\d$/.test(c.t);
  const FAMILY = {
    durak(x) {
      const { a, b, view } = x,
        ca = cardOf(view, a.id),
        cb = b && cardOf(view, b.id),
        tr = view.trump;
      if (a.type === "take" || (b && b.type === "take")) return "take-or-defend";
      if (a.type === "beat") return ca?.s === tr && cb && cb.s !== tr ? "trump-waste" : "defence-cost";
      if (a.type === "transfer" || b?.type === "transfer") return "defence-cost";
      if (a.type === "attack" && ca?.s === tr && !(cb && cb.s === tr)) return "trump-waste";
      return "attack-choice";
    },
    uno(x) {
      const { a, b, view } = x,
        ca = cardOf(view, a.id),
        cb = b && cardOf(view, b.id);
      if (a.type === "draw" && b?.type === "play") return "hand-size";
      if (a.type === "play" && b?.type === "play" && a.id === b.id) return "suit-switch";
      if (a.type === "roulette") return "suit-switch";
      if (ca?.c === "wild" && cb && cb.c !== "wild") return "trump-waste";
      if (unoAction(ca) || unoAction(cb)) return "action-timing";
      return "hand-size";
    },
    eights(x) {
      const { a, b, view } = x,
        wild = view.id === "101" ? "Q" : "8",
        ca = cardOf(view, a.id),
        cb = b && cardOf(view, b.id);
      if (a.type === "play" && b?.type === "play" && a.id === b.id) return "suit-switch";
      if (ca?.r === wild && cb && cb.r !== wild) return "trump-waste";
      if (view.id === "101" && [ca, cb].some((c) => c && ["6", "7", "A"].includes(c.r))) return "action-timing";
      return "hand-size";
    },
    twenty(x) {
      return x.a.type === "hit" ? "risky-draw" : "stand-early";
    },
    fish() {
      return "ask-choice";
    },
    tricks(x) {
      const { a, b, view } = x,
        id = view.id,
        ca = cardOf(view, a.id),
        cb = b && cardOf(view, b.id);
      if (a.type === "bid" || (view.phase === "bid" && a.type === "pass")) return "bid-accuracy";
      if (!ca || !cb) return "card-memory";
      if (id === "hearts") {
        const pen = (c) => c.s === "♥" || (c.s === "♠" && c.r === "Q");
        if (pen(cb) && !pen(ca)) return "points-dump";
        return ca.v > cb.v ? "high-card-loss" : "cheap-win";
      }
      const trump = id === "spades" ? "♠" : view.trump;
      if (id === "spades" && view.trick?.length) {
        const partner = (view.seat + 2) % 4,
          lead = view.trick[0].card.s,
          w = (c) => c.v + (c.s === "♠" ? 100 : c.s === lead ? 50 : 0);
        const top = view.trick.reduce((p, q) => (w(q.card) > w(p.card) ? q : p));
        if (top.p === partner && w(ca) > w(top.card)) return "partner-overtake";
      }
      if (trump && ca.s === trump && cb.s !== trump) return "trump-waste";
      return ca.v > cb.v ? "high-card-loss" : "cheap-win";
    },
    cheat(x) {
      return x.a.type === "play" ? "hand-size" : "bluff-call";
    },
    president(x) {
      const { a, b, view } = x,
        ca = cardOf(view, a.id),
        cb = b && cardOf(view, b.id);
      if (a.type === "pass" || b?.type === "pass") return "tempo";
      return ca && cb && ca.r === "2" && cb.r !== "2" ? "trump-waste" : "hand-size";
    },
    rummy(x) {
      const { a, b } = x;
      if (["draw", "drawDiscard"].includes(a.type)) return "card-memory";
      if ([a.type, b?.type].some((t) => t === "meld" || t === "layoff")) return "meld-timing";
      return "hand-size";
    },
    poker(x) {
      const { a, b } = x;
      if (a.type === "replace" || a.type === "doneDraw") return "draw-choice";
      if (a.type === "fold") return "value-bet";
      if (b?.type === "fold") return "pot-odds";
      if (b?.type === "raise") return "value-bet";
      return "pot-odds";
    },
  };
  const familyOf = (id) =>
    DURAK.includes(id)
      ? "durak"
      : UNO.includes(id)
        ? "uno"
        : ["eights", "101"].includes(id)
          ? "eights"
          : ["ochko", "blackjack"].includes(id)
            ? "twenty"
            : ["hearts", "spades", "thousand"].includes(id)
              ? "tricks"
              : String(id).startsWith("poker-")
                ? "poker"
                : FAMILY[id]
                  ? id
                  : null;
  function tagFor(gameId, ctx) {
    const p = plugins[gameId];
    let t = p?.tag ? p.tag(ctx) : null;
    if (!t) {
      const f = familyOf(gameId);
      t = f ? FAMILY[f](ctx) : null;
    }
    return validTag(t);
  }

  /* ---------- descriptions (structured, phrased on the main thread) ---------- */
  function describe(a, view) {
    if (!a) return null;
    const d = { k: a.type };
    const c = a.id !== undefined ? cardOf(view, a.id) : null;
    if (c) d.c = code(c);
    if (a.type === "beat") d.c2 = code(view.pairs?.[a.pair]?.a);
    if (a.type === "meld") d.cs = [a.id, a.b, a.c].map((i) => code(cardOf(view, i)));
    if (a.type === "drawDiscard") d.c = code(view.top?.at(-1));
    if (a.type === "take" && view.kind !== "durak" && view.top?.length) {
      d.k = "drawDiscard";
      d.c = code(view.top.at(-1));
    }
    if (a.color) d.x = a.color;
    if (a.rank !== undefined) d.x = a.rank;
    if (a.bid !== undefined) d.x = a.bid;
    if (a.amount !== undefined) d.x = a.amount;
    if (a.index !== undefined) d.x = a.index + 1;
    if (a.target !== undefined && a.target !== null) d.n = a.target;
    if (a.type === "pass") d.ctx = view.kind === "durak" ? "durak" : view.phase === "bid" ? "bid" : "";
    if (a.type === "draw" && view.pen) d.x = view.pen;
    if (a.type === "play" && view.kind === "durak") d.k = "attack";
    // 7.2 game modules: remember the game so their own move names are used (Euchre "call" is not a poker call).
    const ME = view.id ? modEngine() : null;
    if (ME && ME.module && ME.module(view.id)) {
      d.g = view.id;
      const SYM = { C: "♣", D: "♦", H: "♥", S: "♠", N: " NT", NT: " NT" };
      if (a.level !== undefined && a.strain) d.x = a.level + (SYM[a.strain] || a.strain);
      else if (view.id === "bridge" && typeof a.bid === "string") d.x = a.bid.replace(/^(\d)(NT|[CDHSN])$/, (_, l, st) => l + SYM[st]);
      if (a.pair !== undefined) d.c2 = code(cardOf(view, a.pair));
      if (a.type === "play" && view.id === "speed" && a.target !== undefined) (d.n = undefined), (d.x = a.target + 1);
      if (a.type === "add" && a.meld !== undefined) d.n = undefined;
    }
    return d;
  }
  // Names for the moves of the 7.2 game modules; null falls back to the shared names below.
  function modPhrase(d, c) {
    switch (d.g + ":" + d.k) {
      case "bridge:bid":
        return fill0("bid {0}", d.x);
      case "bridge:double":
        return "double the contract";
      case "bridge:redouble":
        return "redouble";
      case "bridge:pass":
      case "euchre:pass":
      case "pinochle:pass":
        return "pass";
      case "pinochle:bid":
        return fill0("bid {0}", d.x);
      case "pinochle:trump":
      case "euchre:call":
        return fill0("name {0} as trump", suitName(d.x));
      case "euchre:callAlone":
        return fill0("name {0} as trump and go alone", suitName(d.x));
      case "euchre:order":
        return "order up the turned card as trump";
      case "euchre:alone":
        return "order up the turned card and go alone";
      case "euchre:discard":
        return fill0("bury the {0}", c);
      case "pinochle:give":
        return fill0("pass the {0} to your partner", c);
      case "cribbage:discard":
        return d.c2 ? fill0("put the {0} and the {1} in the crib", c, cardName(d.c2)) : fill0("put the {0} in the crib", c);
      case "cribbage:go":
        return "say go";
      case "cribbage:cut":
        return "cut the deck";
      case "speed:play":
        return d.x ? fill0("play the {0} on pile {1}", c, d.x) : fill0("play the {0}", c);
      case "speed:flip":
        return "turn new side cards";
      case "speed:wait":
        return "wait";
      case "canasta:draw":
        return "draw from the stock";
      case "canasta:pickup":
        return "take the discard pile";
      case "canasta:initial":
        return "make your first meld";
      case "canasta:meld":
        return d.x !== undefined ? fill0("meld your {0} cards", rankName(d.x)) : "put down melds";
      case "canasta:add":
        return fill0("add the {0} to a meld", c);
      case "canasta:goout":
        return "go out";
      case "canasta:stop":
        return "end the hand";
      case "ratscrew:slap":
        return "slap the pile";
      case "ratscrew:flip":
        return "flip your top card";
      case "ratscrew:collect":
        return "collect the pile";
      default:
        return null;
    }
  }
  // Compact picture of what the player saw: hand, table groups, facts, opponents' card counts.
  function board(v) {
    const g = [],
      info = [];
    const add = (l, cards, extra) => {
      if (Array.isArray(cards) && cards.length) g.push(Object.assign({ l, c: cards.map(code) }, extra || {}));
    };
    const used = new Set(["hand", "legal", "partner", "reveal", "revealed"]);
    if (v.kind === "durak") {
      used.add("pairs").add("trumpCard");
      g.push({ l: "Table", p: (v.pairs || []).map((x) => [code(x.a), x.b ? code(x.b) : null]) });
      info.push(["trump", v.trump]);
      if (v.trumpCard) info.push(["trumpCard", code(v.trumpCard)]);
    } else if (v.kind === "uno") {
      used.add("top");
      add("Pile", (v.top || []).slice(-3));
      info.push(["color", v.active]);
      if (v.pen) info.push(["pen", v.pen]);
      if (v.partner?.hand) add("Teammate", v.partner.hand.slice(0, 12));
    } else if (v.kind === "poker") {
      used.add("board");
      add("Board", v.board);
      info.push(["pot", v.pot]);
      if (v.toCall) info.push(["toCall", v.toCall]);
      if (v.stacks) info.push(["chips", v.stacks[v.seat]]);
    } else {
      if (v.top) {
        used.add("top");
        add("Pile", v.top.slice(-3));
      }
      if (v.active) info.push(["suit", v.active]);
      if (v.trick) {
        used.add("trick");
        if (v.trick.length) g.push({ l: "Trick", c: v.trick.map((x) => code(x.card)), w: v.trick.map((x) => x.p) });
      }
      used.add("lastTrick");
      if (v.rows) {
        used.add("rows");
        for (const s of SU)
          if (v.rows[s]?.length) {
            const lo = Math.min(...v.rows[s]),
              hi = Math.max(...v.rows[s]);
            g.push({ l: "Row", c: lo === hi ? [RK[lo] + s] : [RK[lo] + s, RK[hi] + s], r: 1 });
          }
      }
      if (v.melds) {
        used.add("melds");
        v.melds.slice(-4).forEach((m) => add("Group", m.cards));
      }
      if (v.reveals) used.add("reveals");
      if (v.books) info.push(["books", v.books[v.seat]]);
      if (typeof v.total === "number") info.push(["total", v.total]);
      if (v.claim) info.push(["claim", v.claim]);
      if (v.trump) info.push(["trump", v.trump]);
      if (Array.isArray(v.bids) && v.bids[v.seat] !== null && v.bids[v.seat] !== undefined && v.id !== "thousand")
        info.push(["bid", v.bids[v.seat]]);
      if (v.id === "thousand" && v.bid) info.push(["bid", v.bid]);
      if (Array.isArray(v.points)) info.push(["points", v.points[v.seat]]);
      // Unknown future games: any other list of face-up cards in the view.
      for (const [k, val] of Object.entries(v))
        if (!used.has(k) && Array.isArray(val) && val.length && val.every(isCard)) add((plugins[v.id] && plugins[v.id].labels && plugins[v.id].labels[k]) || k, val.slice(-6));
    }
    if (v.stock && !["euchre", "bridge", "pinochle"].includes(v.id)) info.push(["stock", v.stock]);
    const o = (v.counts || []).map((n, i) => [i, n]).filter(([i]) => i !== v.seat);
    return { h: (v.hand || []).map(code), g, i: info, o, s: v.seat };
  }
  // Keep only what explanations need from the view.
  function slim(v) {
    const keep = ["id", "kind", "n", "seat", "phase", "hand", "pairs", "trump", "trumpCard", "top", "active", "pen", "trick", "total",
      "claim", "bids", "bid", "points", "toCall", "pot", "board", "stacks", "counts", "rows", "books"];
    const out = {};
    for (const k of keep) if (v[k] !== undefined) out[k] = v[k];
    return clone(out);
  }

  /* ---------- the recorder (runs during the match, never analyses) ---------- */
  let current = null,
    finished = null;
  const listeners = new Set();
  function newId(game) {
    const r =
      root.crypto?.randomUUID?.() || Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
    return (String(game).replace(/[^a-z0-9-]/gi, "").slice(0, 14) + "-" + r.replace(/[^a-z0-9]/gi, "").slice(0, 16))
      .toLowerCase()
      .slice(0, 40);
  }
  function begin(game, meta = {}) {
    current = {
      v: 1,
      id: meta.id || newId(game),
      game,
      source: meta.source || "",
      seat: meta.seat ?? 0,
      names: Array.isArray(meta.names) ? meta.names.map((x) => String(x || "").slice(0, 24)) : [],
      key: meta.key || null,
      at: Date.now(),
      decisions: [],
      seen: new Set(),
      done: false,
    };
    if (game !== "solitaire") ensureEngine();
    listeners.forEach((f) => f("begin"));
    return current.id;
  }
  // state: full engine state (the device has it as host); seat: local player's seat; action: chosen action.
  function note(state, seat, action, opts = {}) {
    try {
      const game = opts.game || state?.id;
      if (!state || !game) return false;
      if (opts.key && (!current || current.key !== opts.key || current.done))
        begin(game, { key: opts.key, seat, names: opts.names, source: opts.source });
      if (!current || current.done || current.game !== game || plugins[game]?.skip) return false;
      if (plugins[game]?.analyze) return false;
      const E = engine(game),
        legal = E.legal(state, seat),
        chosen = match(legal, action);
      if (!chosen) return false;
      const view = E.view(state, seat);
      const vis = visibleIds(view);
      (opts.visible || []).forEach((id) => vis.add(id));
      vis.forEach((id) => current.seen.add(id));
      const fixed = new Set(vis);
      if (plugins[game]?.memory) current.seen.forEach((id) => fixed.add(id));
      const last = current.decisions.at(-1);
      if (last && last.rev === state.rev && state.rev !== undefined) current.decisions.pop();
      if (current.decisions.length >= 400) return false;
      current.decisions.push({
        rev: state.rev,
        m: mask(state, seat, { fixed }),
        view: slim(view),
        a: chosen,
        n: legal.length,
        b: board(view),
      });
      listeners.forEach((f) => f("note"));
      return true;
    } catch (e) {
      return false;
    }
  }
  function drop() {
    if (current) current.decisions.pop();
  }
  // Forget the running and the last finished match (used when a match cannot be reviewed).
  function abort() {
    current = finished = null;
  }
  function end(result = {}) {
    if (!current || current.done) return null;
    current.done = true;
    current.won = !!result.won;
    current.result = result.result || (result.won ? "won" : result.draw ? "draw" : "lost");
    current.end = Date.now();
    delete current.seen;
    finished = current;
    current = null;
    listeners.forEach((f) => f("end"));
    return finished;
  }
  function reviewable(log) {
    if (!log || !log.done) return false;
    const p = plugins[log.game];
    if (p?.skip) return false;
    return log.decisions.some((d) => (d.n ?? 2) > 1);
  }

  /* ---------- adapters for pages with their own engines ---------- */
  const pc = (c) => (c ? { s: c.s, r: c.r, v: RK.indexOf(c.r), id: SU.indexOf(c.s) * 13 + RK.indexOf(c.r) } : c);
  const pcs = (a) => (a || []).map(pc);
  let fakeRev = 0;
  // games.js (library): durak, eights, fish, ochko, blackjack, nine. Returns true when recorded.
  function fromGames(g, a) {
    try {
      const N = g.N,
        base = {
          n: N, h: g.H.map(pcs), deck: pcs(g.D), discard: pcs(g.discard), rev: ++fakeRev, winners: [], reason: "",
          last: "", lastPlayer: -1, passes: 0, actor: 0, phase: "play",
        };
      let s, act = { ...a };
      if (g.mode === "durak") {
        const id = g.variant === "throw" ? "durak-throw" : g.variant === "combined" ? "durak-combined" : "durak-transfer";
        s = Object.assign(base, {
          id, kind: "durak", trumpCard: pc(g.firstTrump), trump: g.trump,
          pairs: g.pairs.map((x) => ({ a: pc(x.a), b: x.b ? pc(x.b) : null })),
          defender: g.def, lead: g.lead, cap: Number.isFinite(g.cap) ? g.cap : 99, passes: g.passed,
          phase: g.phase === "defend" ? "defend" : g.pickup ? "pickup" : "attack",
          actor: g.phase === "defend" ? g.def : g.attacker,
        });
      } else if (g.mode === "eights") {
        s = Object.assign(base, {
          id: "eights", kind: "eights", discard: [...pcs(g.discard), pc(g.top)], active: g.active,
          forced: g.forced ? pc(g.forced).id : null, actor: g.turn,
        });
      } else if (g.mode === "fish") s = Object.assign(base, { id: "fish", kind: "fish", books: g.books.slice(), actor: g.turn });
      else if (g.mode === "ochko" || g.mode === "blackjack")
        s = Object.assign(base, { id: g.mode, kind: g.mode, stood: Array(N).fill(false), actor: 0 });
      else if (g.mode === "nine") {
        const rows = {},
          played = [];
        for (const su of SU) {
          rows[su] = (g.rows[su] || []).slice();
          for (const v of rows[su]) played.push({ s: su, r: RK[v], v, id: SU.indexOf(su) * 13 + v });
        }
        s = Object.assign(base, { id: "nine", kind: "nine", rows, discard: played, actor: g.turn });
      } else return false;
      if (act.id !== undefined && typeof act.id === "string") act.id = SU.indexOf(act.id[0]) * 13 + RK.indexOf(act.id.slice(1));
      // Bots' first cards are face up in games.js twenty-one.
      const visible = s.kind === "ochko" || s.kind === "blackjack" ? s.h.slice(1).map((h) => h[0]?.id).filter((x) => x !== undefined) : [];
      return note(s, 0, act, { game: s.id, visible });
    } catch (e) {
      return false;
    }
  }
  // uno.html: same card objects and rules as the engine's UNO modes.
  function fromUno(u, a) {
    try {
      const s = {
        id: u.mode, n: u.N, kind: "uno", h: clone(u.H), deck: clone(u.D), discard: clone(u.P), actor: u.turn,
        phase: u.roulette ? "roulette" : "play", rev: ++fakeRev, winners: [], reason: "", last: "", lastPlayer: -1,
        passes: 0, dir: u.dir, active: u.active, side: u.side, pen: u.pen, min: u.min,
        forced: u.forced ? u.forced.id : null, power: u.power.slice(), alive: u.alive.slice(), linked: u.linked.slice(),
        pile: u.pileStart >= 0 ? u.pileStart : null, pending: null,
      };
      return note(s, 0, a, { game: u.mode });
    } catch (e) {
      return false;
    }
  }
  // friend.js host: two-player Durak engine (ranks 6..A, ids 0..35) -> PartyEngine Durak.
  function fromFriend(f, a, key) {
    try {
      const fc = (c) => (c ? { s: c.s, r: c.r, v: c.v + 4, id: SU.indexOf(c.s) * 13 + c.v + 4 } : c);
      const id = f.variant === "throw" ? "durak-throw" : f.variant === "combined" ? "durak-combined" : "durak-transfer";
      const actor = f.phase === "defend" ? f.defender : f.attacker;
      const s = {
        id, n: 2, kind: "durak", h: f.hands.map((h) => h.map(fc)), deck: f.deck.map(fc), discard: f.discard.map(fc),
        actor, phase: f.phase, rev: f.rev, winners: [], reason: "", last: "", lastPlayer: -1, passes: 0,
        trumpCard: fc(f.trumpCard), trump: f.trump, pairs: f.pairs.map((x) => ({ a: fc(x.a), b: x.b ? fc(x.b) : null })),
        defender: f.defender, lead: f.attacker, cap: f.cap,
      };
      const act = { type: a.type === "done" ? "pass" : a.type };
      if (a.id !== undefined) {
        const c = f.hands[0].find((x) => x.id === a.id);
        act.id = fc(c).id;
      }
      if (a.pair !== undefined) act.pair = a.pair;
      return note(s, 0, act, { game: id, key, names: f.names });
    } catch (e) {
      return false;
    }
  }
  // solitaire.js: only the visible layout and the move (game-specific checks, no hidden cards needed).
  function noteSolitaire(pos, move) {
    try {
      if (!current || current.game !== "solitaire" || current.done) return false;
      const c = (x) => ({ s: x.s, v: x.v });
      const p = {
        cols: pos.cols.map((a) => ({ d: a.filter((x) => !x.up).length, u: a.filter((x) => x.up).map(c) })),
        w: pos.waste.length ? c(pos.waste.at(-1)) : null,
        wn: pos.waste.length,
        st: pos.stock.length,
        f: pos.found.map((a) => a.length),
      };
      if (current.decisions.length >= 400) return false;
      current.decisions.push({ p, a: clone(move), n: 2 });
      listeners.forEach((f) => f("note"));
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ---------- solitaire checks ---------- */
  const SOL_R = ["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
  const solCode = (c) => (c ? SOL_R[c.v] + c.s : "?");
  const red = (c) => "♥♦".includes(c.s);
  function solOptions(p) {
    const out = [],
      fits = (c, col) => {
        const t = col.u.at(-1);
        return t ? red(c) !== red(t) && c.v === t.v - 1 : !col.d && c.v === 13;
      };
    const toFound = (c) => c && c.v === p.f[SU.indexOf(c.s)] + 1;
    if (toFound(p.w)) out.push({ type: "found", from: { type: "waste" }, c: p.w });
    p.cols.forEach((col, i) => {
      const t = col.u.at(-1);
      if (toFound(t)) out.push({ type: "found", from: { type: "col", i, j: col.d + col.u.length - 1 }, c: t, reveal: col.u.length === 1 && col.d > 0 });
      col.u.forEach((c, k) =>
        p.cols.forEach((dst, j) => {
          if (j !== i && fits(c, dst))
            out.push({ type: "col", from: { type: "col", i, j: col.d + k }, to: j, c, reveal: k === 0 && col.d > 0, king: c.v === 13 && k === 0 && !col.d });
        }),
      );
      if (p.w && fits(p.w, col)) out.push({ type: "col", from: { type: "waste" }, to: i, c: p.w });
    });
    return out;
  }
  function solSafe(o, p) {
    const v = o.c.v;
    if (v <= 2) return true;
    const opp = SU.filter((s) => red({ s }) !== red(o.c)).map((s) => p.f[SU.indexOf(s)]);
    return opp.every((x) => x >= v - 1);
  }
  function solDescribe(m, p) {
    if (m.type === "draw") return { k: "solDraw" };
    if (m.type === "recycle") return { k: "solRecycle" };
    const src = m.from.type === "waste" ? p.w : m.from.type === "found" ? { s: SU[m.from.i], v: p.f[m.from.i] } : (() => {
      const col = p.cols[m.from.i];
      return col.u[m.from.j - col.d];
    })();
    if (m.type === "found") return { k: "solFound", c: solCode(src) };
    if (m.from.type === "found") return { k: "solBack", c: solCode(src) };
    const dst = p.cols[m.to]?.u.at(-1);
    return dst ? { k: "solOnto", c: solCode(src), c2: solCode(dst) } : { k: "solEmpty", c: solCode(src) };
  }
  function solBoard(p) {
    return {
      h: [],
      g: [
        { l: "Home piles", c: p.f.map((n, i) => (n ? SOL_R[n] + SU[i] : "·" + SU[i])) },
        { l: "Pile", c: p.w ? [solCode(p.w)] : [] },
        { l: "Columns", c: p.cols.map((c) => (c.u.length ? solCode(c.u[0]) + (c.u.length > 1 ? "+" : "") : c.d ? "?" : "·")), d: p.cols.map((c) => c.d) },
      ],
      i: [["stock", p.st]],
      o: [],
    };
  }
  function* solAnalyze(log) {
    const moves = [];
    let i = 0;
    for (const d of log.decisions) {
      const p = d.p,
        m = d.a,
        opts = solOptions(p);
      const reveal = opts.find((o) => o.reveal),
        safe = opts.find((o) => o.type === "found" && solSafe(o, p));
      let grade = "good",
        best = null,
        tag = null,
        why = "";
      if (m.type === "draw" || m.type === "recycle") {
        if (reveal) {
          grade = "mist";
          best = reveal;
          tag = "reveal-cards";
          why = "reveal";
        } else if (safe) {
          grade = "inacc";
          best = safe;
          tag = "foundation-timing";
          why = "found";
        } else grade = "best";
      } else if (m.type === "found") grade = "best";
      else if (m.from.type === "col") {
        const col = p.cols[m.from.i],
          k = m.from.j - col.d;
        const dst = p.cols[m.to];
        if (k === 0 && col.d > 0) grade = "best";
        else if (k === 0 && !col.d && col.u[0]?.v === 13 && dst && !dst.u.length && !dst.d) {
          grade = "inacc";
          tag = "tempo";
          why = "king";
          best = reveal || safe || null;
        } else if (reveal) {
          grade = "inacc";
          tag = "reveal-cards";
          best = reveal;
          why = "reveal";
        }
      } else if (m.from.type === "waste") grade = reveal ? "good" : "best";
      const bestMove = best ? { type: best.type === "found" ? "found" : "col", from: best.from, to: best.to } : null;
      moves.push({
        i, n: i + 1, g: validGrade(grade), acc: ACC_BY_GRADE[grade], l: 0, t: tag ? validTag(tag) : null,
        a: solDescribe(m, p), b: bestMove ? solDescribe(bestMove, p) : null, ev: { why }, bd: solBoard(p),
      });
      i++;
      if (i % 40 === 0) yield { done: i, total: log.decisions.length };
    }
    return { moves, method: "checks", samples: 0 };
  }
  const validGrade = (g) => (GRADES.includes(g) ? g : "good");

  /* ---------- analysis of a whole match ---------- */
  const BUDGET = 1200000,
    STEP_CAP = 1200;
  function* analyzeGen(log, opts = {}) {
    if (!log || !log.done) throw Error("The match is not finished.");
    const plugin = plugins[log.game] || {};
    let body;
    if (plugin.analyze) body = yield* plugin.analyze(log, opts);
    else {
      const E = engine(log.game),
        seat = log.seat || 0;
      const graded = log.decisions.filter((d) => (d.n ?? 2) > 1);
      // Deterministic cost estimate: one pilot playout from the first decision.
      let L = 60;
      if (graded.length) {
        const s = fill(graded[0].m, rng(hash(log.id + ":pilot")));
        s.trainingRng = hash(log.id);
        L = Math.max(4, rollout(E, s, STEP_CAP));
      }
      const avgC = graded.reduce((n, d) => n + Math.min(8, d.n), 0) / Math.max(1, graded.length);
      const K = Math.max(4, Math.min(opts.maxSamples || plugin.maxSamples || 32, Math.floor((opts.budget || BUDGET) / Math.max(1, graded.length * avgC * L))));
      const counter = { steps: 0, done: 0 },
        total = graded.length * K;
      const moves = [];
      let n = 0;
      for (let i = 0; i < log.decisions.length; i++) {
        const d = log.decisions[i];
        n++;
        let r = { forced: true };
        if ((d.n ?? 2) > 1) r = yield* withProgress(evalDecision(log.game, d, seat, hash(log.id + ":" + i), K, STEP_CAP, counter), counter, total);
        if (r.skip) continue;
        if (r.forced) {
          moves.push({ i, n, g: "forced", acc: null, a: describe(d.a, d.view), b: null, bd: d.b });
          continue;
        }
        const ctx = { gameId: log.game, view: d.view, a: r.chosen, b: r.best, loss: r.loss, grade: r.grade };
        moves.push({
          i, n, g: r.grade, acc: moveAccuracy(r.grade, r.loss), l: r.loss, se: r.se,
          t: ["inacc", "mist", "blun"].includes(r.grade) ? tagFor(log.game, ctx) : null,
          a: describe(r.chosen, d.view), b: r.best ? describe(r.best, d.view) : null,
          ev: { k: r.k, better: r.better, worse: r.worse, pa: r.pa, pb: r.pb, tried: r.tried, legal: r.legal, ctx: plugin.score ? "score" : "win", total: d.view.total },
          bd: d.b,
        });
      }
      body = { moves, method: "rollout", samples: K, steps: counter.steps };
    }
    return summarize(log, body);
  }
  function* withProgress(gen, counter, total) {
    let r;
    while (!(r = gen.next()).done) yield { done: counter.done, total };
    return r.value;
  }
  function summarize(log, body) {
    const counts = { best: 0, good: 0, inacc: 0, mist: 0, blun: 0, forced: 0 },
      tags = {};
    let accSum = 0,
      graded = 0;
    for (const m of body.moves) {
      counts[m.g === "forced" ? "forced" : m.g]++;
      if (m.g === "forced") continue;
      graded++;
      accSum += m.acc;
      if (m.t) tags[m.t] = (tags[m.t] || 0) + 1;
    }
    const acc = graded ? Math.round(accSum / graded) : 0;
    const key = body.moves
      .filter((m) => ["inacc", "mist", "blun"].includes(m.g))
      .sort((a, b) => GRADES.indexOf(b.g) - GRADES.indexOf(a.g) || (b.l || 0) - (a.l || 0) || a.i - b.i)
      .slice(0, 3)
      .map((m) => m.i);
    return {
      v: 1, id: log.id, g: log.game, src: log.source || "", at: log.end || log.at, won: !!log.won, result: log.result || (log.won ? "won" : "lost"),
      names: log.names || [], seat: log.seat || 0, method: body.method, samples: body.samples, acc, counts, tags, key,
      moves: body.moves,
    };
  }
  // The summary CUMastery.record expects.
  function masterySummary(review) {
    const c = review.counts;
    return {
      id: review.id, acc: review.acc, mv: c.best + c.good + c.inacc + c.mist + c.blun, best: c.best, good: c.good,
      inacc: c.inacc, mist: c.mist, blun: c.blun, tags: { ...review.tags }, won: !!review.won,
    };
  }
  function analyzeSync(log, opts) {
    const g = analyzeGen(log, opts);
    let r;
    while (!(r = g.next()).done) opts?.onProgress?.(r.value);
    return r.value;
  }
  // Browser driver: Web Worker when possible, otherwise short idle slices on the main thread.
  function analyze(log, opts = {}) {
    if (!reviewable(log)) return Promise.reject(Error("Nothing to review."));
    const data = { ...log };
    delete data.seen;
    const useWorker = typeof Worker === "function" && !opts.noWorker && root.location && /^https?:/.test(root.location.protocol) && SELF_URL;
    const ctl = opts.control || {};
    if (useWorker)
      return new Promise((resolve, reject) => {
        let w;
        try {
          w = new Worker(SELF_URL + (SELF_URL.includes("?") ? "&" : "?") + "worker=1");
        } catch (e) {
          return resolve(analyzeSliced(data, opts));
        }
        ctl.cancel = () => {
          w.terminate();
          reject(Error("cancelled"));
        };
        const fallback = () => {
          w.terminate();
          resolve(analyzeSliced(data, opts));
        };
        w.onmessage = (e) => {
          const m = e.data || {};
          if (m.type === "progress") opts.onProgress?.(m);
          else if (m.type === "done") {
            w.terminate();
            resolve(m.result);
          } else if (m.type === "error") fallback();
        };
        w.onerror = (e) => {
          e.preventDefault?.();
          fallback();
        };
        w.postMessage({ type: "analyze", log: data, opts: { budget: opts.budget } });
      });
    return analyzeSliced(data, opts);
  }
  function analyzeSliced(log, opts) {
    return new Promise((resolve, reject) => {
      let gen;
      try {
        gen = analyzeGen(log, opts);
      } catch (e) {
        return reject(e);
      }
      const idle = root.requestIdleCallback ? (f) => root.requestIdleCallback(f, { timeout: 60 }) : (f) => setTimeout(f, 0);
      let stopped = false;
      if (opts.control)
        opts.control.cancel = () => {
          stopped = true;
          reject(Error("cancelled"));
        };
      const step = () => {
        if (stopped) return;
        const t = Date.now();
        try {
          while (Date.now() - t < 12) {
            const r = gen.next();
            if (r.done) return resolve(r.value);
            if (r.value) opts.onProgress?.(r.value);
          }
        } catch (e) {
          return reject(e);
        }
        idle(step);
      };
      idle(step);
    });
  }

  /* ---------- single move rating (for in-practice feedback) ---------- */
  // rateMove(gameId, view, legal, action, opts) -> {grade, best, tag, why, loss, method}   (synchronous)
  // opts.state: the engine state BEFORE the move. Only what the player could see is kept: the player's own view
  // is computed here from the state and seat, every card it does not show is masked and re-dealt at random
  // (determinisation), exactly as in the post-match review. opts.seen: ids of cards the player saw earlier
  // in the match; like the review, they stay in place only for games whose plugin has memory (Durak, Fish,
  // Hearts...). opts.samples (default 16) sets the number of re-deals. Without a state, quick rule checks are used.
  function rateMove(gameId, view, legal, action, opts = {}) {
    const plugin = plugins[gameId] || {},
      seat = opts.seat ?? view?.seat ?? 0;
    const chosen = match(legal || view?.legal || [], action) || action;
    if ((legal || view?.legal || []).length < 2) return { grade: "best", best: null, tag: null, why: "", loss: 0, method: "forced" };
    if (opts.state && !plugin.skip && !plugin.analyze) {
      const own = engine(gameId).view(opts.state, seat);
      const fixed = visibleIds(own);
      if (plugin.memory) (opts.seen || []).forEach((id) => fixed.add(id));
      const d = { m: mask(opts.state, seat, { fixed }), a: chosen, view: slim(own) };
      const g = evalDecision(gameId, d, seat, opts.seed ?? hash(gameId + ":" + (view?.rev ?? 0)), opts.samples || 16, STEP_CAP, { steps: 0, done: 0 });
      let r;
      while (!(r = g.next()).done);
      r = r.value;
      if (r.forced || r.skip) return { grade: "best", best: null, tag: null, why: "", loss: 0, method: "forced" };
      const tag = ["inacc", "mist", "blun"].includes(r.grade) ? tagFor(gameId, { gameId, view: d.view, a: r.chosen, b: r.best, loss: r.loss }) : null;
      const move = { g: r.grade, l: r.loss, t: tag, a: describe(r.chosen, d.view), b: r.best ? describe(r.best, d.view) : null, ev: { k: r.k, better: r.better, worse: r.worse, pa: r.pa, pb: r.pb, ctx: plugin.score ? "score" : "win", total: d.view.total } };
      return { grade: r.grade, best: r.best, tag, why: explain(move, { names: opts.names }).join(" "), loss: r.loss, method: "rollout" };
    }
    const q = quickRules(gameId, view || {}, legal || view?.legal || [], chosen);
    const move = { g: q.grade, t: q.tag, a: describe(chosen, view || {}), b: q.best ? describe(q.best, view || {}) : null, ev: { why: q.why, total: view?.total } };
    return { grade: q.grade, best: q.best, tag: q.tag, why: q.grade === "best" || q.grade === "good" ? "" : explain(move, { names: opts.names }).join(" "), loss: null, method: "rules" };
  }
  function quickRules(id, v, legal, a) {
    const ok = { grade: "good", best: null, tag: null };
    const c = cardOf(v, a.id);
    const fam = familyOf(id);
    if (fam === "twenty" && typeof v.total === "number") {
      if (a.type === "hit" && v.total >= 20) return { grade: "blun", best: legal.find((x) => x.type === "stand"), tag: "risky-draw" };
      if (a.type === "hit" && v.total === 19) return { grade: "mist", best: legal.find((x) => x.type === "stand"), tag: "risky-draw" };
      if (a.type === "stand" && v.total <= 11) return { grade: "mist", best: legal.find((x) => x.type === "hit"), tag: "stand-early" };
      return ok;
    }
    if (fam === "durak" && a.type === "beat" && c) {
      const alts = legal.filter((x) => x.type === "beat" && x.pair === a.pair).map((x) => ({ x, c: cardOf(v, x.id) })).filter((o) => o.c);
      if (c.s === v.trump) {
        const plain = alts.find((o) => o.c.s !== v.trump);
        if (plain) return { grade: "mist", best: plain.x, tag: "trump-waste" };
      }
      const lower = alts.filter((o) => o.c.s === c.s && o.c.v < c.v).sort((p, q) => p.c.v - q.c.v)[0];
      if (lower) return { grade: "inacc", best: lower.x, tag: "defence-cost" };
      return ok;
    }
    if (fam === "durak" && a.type === "attack" && c && c.s === v.trump && !(v.pairs || []).length) {
      const plain = legal.find((x) => x.type === "attack" && cardOf(v, x.id)?.s !== v.trump);
      if (plain) return { grade: "inacc", best: plain, tag: "attack-choice" };
      return ok;
    }
    if (fam === "uno" || fam === "eights") {
      const plays = legal.filter((x) => x.type === "play");
      if (a.type === "draw" && plays.length && !v.pen) return { grade: "mist", best: plays[0], tag: "hand-size" };
      const wild = (x) => (fam === "uno" ? x?.c === "wild" : x?.r === (id === "101" ? "Q" : "8"));
      if (a.type === "play" && wild(c) && (v.hand || []).length > 2) {
        const plain = plays.find((x) => !wild(cardOf(v, x.id)));
        if (plain) return { grade: "inacc", best: plain, tag: "trump-waste" };
      }
      return ok;
    }
    if (id === "hearts" && a.type === "play" && c && v.trick?.length) {
      const lead = v.trick[0].card.s;
      const q = legal.find((x) => {
        const k = cardOf(v, x.id);
        return k && k.s === "♠" && k.r === "Q";
      });
      if (c.s !== lead && q && !(c.s === "♠" && c.r === "Q")) return { grade: "mist", best: q, tag: "points-dump" };
    }
    return ok;
  }

  /* ---------- plain-language explanations (English keys; the page translator localises them) ---------- */
  const COLORS = { red: "Red", yellow: "Yellow", green: "Green", blue: "Blue", pink: "Pink", teal: "Teal", orange: "Orange", purple: "Purple", wild: "Wild" };
  const SUITN = { "♠": "spades", "♥": "hearts", "♦": "diamonds", "♣": "clubs" };
  const LET = { A: "Ace", J: "Jack", Q: "Queen", K: "King" };
  function parseCode(x) {
    if (!x || x === "?") return null;
    if (x.startsWith("u:")) {
      const [, c, t] = x.split(":");
      return { c, t };
    }
    return { r: x.slice(0, -1), s: x.slice(-1) };
  }
  function cardName(x) {
    const c = typeof x === "string" ? parseCode(x) : x;
    if (!c) return "a hidden card";
    if (root.CUCoachBeginner?.card) return root.CUCoachBeginner.card(c);
    if (c.t !== undefined) return (c.c === "wild" ? "Wild" : COLORS[c.c] || c.c) + " " + (c.t === "wild" ? "card" : c.t);
    if (c.r === "JK" || !SUITN[c.s]) return "Joker";
    return (LET[c.r] || c.r) + " of " + SUITN[c.s] + " (" + c.s + ")";
  }
  const suitName = (s) => (SUITN[s] ? SUITN[s] + " (" + s + ")" : COLORS[s] || s);
  const rankName = (r) => LET[r] || String(r);
  function fill0(t, ...a) {
    return t.replace(/\{(\d)\}/g, (_, i) => a[+i]);
  }
  function phrase(d, names = []) {
    if (!d) return "";
    const nm = (i) => names[i] || "Player " + (i + 1);
    const c = d.c ? cardName(d.c) : "";
    if (d.g) {
      const t = modPhrase(d, c);
      if (t) return t;
    }
    switch (d.k) {
      case "play":
        if (d.x && d.n !== undefined) return fill0("play the {0} and choose {1} for {2}", c, suitName(d.x), nm(d.n));
        if (d.x) return fill0("play the {0} and choose {1}", c, suitName(d.x));
        if (d.n !== undefined) return fill0("play the {0} against {1}", c, nm(d.n));
        return fill0("play the {0}", c);
      case "attack":
        return fill0("attack with the {0}", c);
      case "beat":
        return fill0("cover the {0} with the {1}", cardName(d.c2), c);
      case "transfer":
        return fill0("pass the attack on with the {0}", c);
      case "take":
        return "take the cards";
      case "pass":
        return d.ctx === "durak" ? "stop adding cards" : d.ctx === "bid" ? "pass without bidding" : "pass";
      case "draw":
        return d.x ? fill0("pick up the {0} extra cards", d.x) : "draw a card";
      case "drawDiscard":
        return fill0("take the {0} from the pile", c);
      case "hit":
        return "take another card";
      case "stand":
        return "stop and keep your cards";
      case "ask":
        return fill0("ask {0} for {1} cards", nm(d.n), rankName(d.x));
      case "bid":
        return fill0("promise {0}", d.x);
      case "give":
        return fill0("give the {0} to {1}", c, nm(d.n));
      case "marriage":
        return fill0("play the {0} and show your King and Queen", c);
      case "challenge":
        return "check the card";
      case "accept":
        return "believe the claim";
      case "meld":
        return fill0("put down {0}, {1} and {2}", ...(d.cs || []).map(cardName));
      case "layoff":
        return fill0("add the {0} to a group on the table", c);
      case "discard":
        return fill0("discard the {0}", c);
      case "knock":
        return fill0("knock and discard the {0}", c);
      case "gin":
        return fill0("go gin and discard the {0}", c);
      case "done":
        return "finish laying off";
      case "next":
        return "start the next hand";
      case "roulette":
        return fill0("choose {0}", suitName(d.x));
      case "point":
        return fill0("vote for {0}", nm(d.n));
      case "pick":
        return fill0("pick hidden card {0}", d.x);
      case "reveal":
        return "turn over a card";
      case "replace":
        return fill0("exchange the {0}", c);
      case "doneDraw":
        return "keep the rest of your cards";
      case "fold":
        return "fold";
      case "check":
        return "check";
      case "call":
        return fill0("call {0} chips", d.x);
      case "raise":
        return fill0("raise with {0} chips", d.x);
      case "solDraw":
        return "turn a new card from the pile";
      case "solRecycle":
        return "turn the pile over";
      case "solFound":
        return fill0("move the {0} to its home pile", c);
      case "solBack":
        return fill0("move the {0} back to the columns", c);
      case "solOnto":
        return fill0("move the {0} onto the {1}", c, cardName(d.c2));
      case "solEmpty":
        return fill0("move the {0} to the empty column", c);
      default:
        return d.k;
    }
  }
  const capital = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
  // Sentences that explain one graded move. Each sentence is its own translation key or {0} pattern.
  function why(m) {
    const t = m.t,
      a = m.a || {},
      b = m.b || {};
    if (m.ev?.why === "reveal") return "Moving a card that uncovers a face-down card gives you more choices than turning a new card.";
    if (m.ev?.why === "found") return "That card was safe to move to its home pile, which frees space in the columns.";
    if (m.ev?.why === "king") return "Moving a King from one empty spot to another does not uncover anything new.";
    switch (t) {
      case "trump-waste": {
        if (!a.c) return null;
        const pc0 = parseCode(a.c),
          trump = (m.bd?.i || []).find((x) => x[0] === "trump")?.[1];
        if (pc0?.t !== undefined) return fill0("The {0} can be played on anything. Keep it for a moment when nothing else works.", cardName(a.c));
        if (trump && pc0?.s === trump) return fill0("The {0} is a trump card, and trumps beat every other suit. Keep it for a moment when nothing else works.", cardName(a.c));
        return fill0("The {0} is one of your strongest cards. Keep it for a moment when nothing else works.", cardName(a.c));
      }
      case "defence-cost":
        return b.c && a.k === "beat" && b.k === "beat" ? fill0("The {0} was enough to cover it, so your stronger card could stay in your hand.", cardName(b.c)) : null;
      case "take-or-defend":
        return a.k === "take" ? "You could cover the cards and keep your hand small." : b.k === "take" ? "Taking the cards now was cheaper than giving away your best cards." : null;
      case "risky-draw":
        return typeof m.ev?.total === "number" ? fill0("With {0} points, most cards would take you over 21.", m.ev.total) : null;
      case "stand-early":
        return typeof m.ev?.total === "number" ? fill0("With only {0} points, one more card was quite safe.", m.ev.total) : null;
      case "hand-size":
        return a.k === "draw" && b.k === "play" ? "You could play a card instead of taking more." : null;
      case "suit-switch":
        return b.x ? fill0("Choosing {0} would make your next turns easier.", suitName(b.x)) : null;
      default:
        return null;
    }
  }
  function explain(m, opts = {}) {
    const names = opts.names || [],
      out = [];
    if (!m) return out;
    out.push(fill0("You chose: {0}.", phrase(m.a, names)));
    if (m.b) out.push(fill0("Better: {0}.", phrase(m.b, names)));
    const reason = why(m) || (m.t && tagsKnown()?.[m.t]?.tip);
    if (reason) out.push(reason);
    return out.map(capital);
  }
  // Short evidence line for rollouts ("Max replayed this moment 24 times…").
  function evidence(m) {
    const e = m.ev;
    if (!e || !e.k) return [];
    const out = [fill0("Max replayed this moment {0} times with the hidden cards shuffled.", e.k)];
    if (m.b) {
      out.push(fill0("In {0} of those replays the better move came out ahead; yours came out ahead in {1}.", e.better, e.worse));
      if (e.ctx === "win") out.push(fill0("Chance to win: {0}% with your move, {1}% with the better move.", Math.round(e.pa * 100), Math.round(e.pb * 100)));
    }
    return out;
  }
  const VERDICTS = [
    [92, "Brilliant play! You found the strongest move almost every time."],
    [82, "Great game! Just a few moments to polish."],
    [68, "Good effort. Let’s look at the moments that cost you the most."],
    [50, "Every expert started here. Fix the key moments below and you will improve fast."],
    [0, "Tough match, but that is how we learn. Start with the first key moment."],
  ];
  const verdict = (acc) => VERDICTS.find(([n]) => acc >= n)[1];

  /* ---------- built-in game rules ---------- */
  function register(id, p) {
    plugins[id] = Object.assign(plugins[id] || {}, p || {});
    return plugins[id];
  }
  for (const id of DURAK) register(id, { memory: true });
  for (const id of ["fish", "hearts", "spades", "thousand"]) register(id, { memory: true });
  register("war", { skip: "War has no choices: every card is turned over in order." });
  register("akulina", { skip: "In Akulina you pick hidden cards, so every choice is luck." });
  register("hearts", {
    score(s, seat) {
      if (s.phase !== "end") return 0.5;
      const pts = s.points?.[seat] ?? 13;
      return (s.winners.includes(seat) ? 0.6 : 0) + 0.4 * Math.max(0, 1 - pts / 26);
    },
  });
  const pokerScrub = {
    public: [],
    scrub(s, seat) {
      if (Array.isArray(s.drawn)) s.drawn = s.drawn.map((x, i) => (i === seat ? x : []));
      delete s.ranks;
      delete s.payouts;
    },
    score(s, seat, start) {
      const was = start?.stacks?.[seat] ?? s.startStack;
      return Math.max(0, Math.min(1, 0.5 + ((s.stacks?.[seat] ?? was) - was) / 200));
    },
  };
  register("poker-holdem", pokerScrub);
  register("poker-draw", pokerScrub);
  register("solitaire", { analyze: solAnalyze });

  /* ---------- review storage (local only, never synced) ---------- */
  const STORE = "cu-coach-reviews-v1",
    MAX_REVIEWS = 10,
    MAX_CHARS = 420000;
  function loadReviews() {
    try {
      const x = JSON.parse(root.localStorage?.getItem(STORE) || "null");
      return x && x.v === 1 && Array.isArray(x.list) ? x.list.filter((r) => r && typeof r.id === "string") : [];
    } catch (e) {
      return [];
    }
  }
  function saveReview(r) {
    let list = loadReviews().filter((x) => x.id !== r.id);
    list.unshift(r);
    list = list.sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, MAX_REVIEWS);
    let json = JSON.stringify({ v: 1, list });
    while (json.length > MAX_CHARS && list.length > 1) {
      list.pop();
      json = JSON.stringify({ v: 1, list });
    }
    if (json.length > MAX_CHARS) {
      list[0] = { ...list[0], moves: list[0].moves.slice(0, 120) };
      json = JSON.stringify({ v: 1, list });
    }
    try {
      root.localStorage.setItem(STORE, json);
      return true;
    } catch (e) {
      return false;
    }
  }
  const getReview = (id) => loadReviews().find((r) => r.id === id) || null;

  /* ---------- end-of-match button (lazy-loads the review screen) ---------- */
  const SELF_URL = (() => {
    try {
      const s = root.document?.currentScript?.src;
      return s && /coach-analyzer\.js/.test(s) ? s : null;
    } catch (e) {
      return null;
    }
  })();
  const VERSION = (() => {
    const m = SELF_URL && SELF_URL.match(/[?&]v=([^&]+)/);
    return m ? m[1] : "";
  })();
  const asset = (f) => "./" + f + (VERSION ? "?v=" + VERSION : "");
  let uiPromise = null;
  function loadUI() {
    if (root.CUReview) return Promise.resolve(root.CUReview);
    if (uiPromise) return uiPromise;
    const doc = root.document;
    const js = (f) =>
      new Promise((res, rej) => {
        const s = doc.createElement("script");
        s.src = asset(f);
        s.onload = res;
        s.onerror = () => rej(Error("load " + f));
        doc.head.append(s);
      });
    if (!doc.querySelector('link[href*="review.css"]')) {
      const l = doc.createElement("link");
      l.rel = "stylesheet";
      l.href = asset("review.css");
      doc.head.append(l);
    }
    // Engines are needed when no Web Worker is available (main-thread fallback).
    uiPromise = (root.CUPokerEngine ? Promise.resolve() : js("poker-engine.js"))
      .then(() => (root.PartyEngine ? null : js("party-engine.js")))
      .then(() => (root.CUCoachBeginner ? null : js("coach-beginner.js")))
      .then(() => js("review.js"))
      .then(() => root.CUReview)
      .catch((e) => {
        uiPromise = null;
        throw e;
      });
    return uiPromise;
  }
  function offer(container, opts = {}) {
    if (!container || !root.document) return null;
    const log = opts.log || finished;
    let btn = container.querySelector(".cu-review-btn");
    if (!reviewable(log)) {
      btn?.remove();
      return null;
    }
    if (!btn) {
      btn = root.document.createElement("button");
      btn.type = "button";
      btn.className = "cu-review-btn " + (opts.className || "");
      btn.textContent = "📊 Review with Coach Max";
      container.append(btn);
    }
    btn.dataset.review = log.id;
    btn.onclick = () => {
      btn.disabled = true;
      loadUI()
        .then((ui) => {
          // A results <dialog> sits in the top layer: close it while the review is open, then bring it back.
          const dlg = btn.closest("dialog");
          const reopen = dlg && dlg.open;
          if (reopen) dlg.close();
          ui.open(log, {
            onClose() {
              if (reopen && dlg.isConnected && !dlg.open) {
                try {
                  dlg.showModal();
                } catch (e) {}
              }
            },
          });
        })
        .catch(() => {})
        .finally(() => (btn.disabled = false));
    };
    return btn;
  }
  // Pages with their own game code (library, UNO) record through the shared engine: load it quietly.
  let enginePromise = null;
  function ensureEngine() {
    const doc = root.document;
    if (root.PartyEngine || !doc || enginePromise) return enginePromise;
    const add = (f) =>
      new Promise((res, rej) => {
        const s = doc.createElement("script");
        s.src = asset(f);
        s.onload = res;
        s.onerror = rej;
        doc.head.append(s);
      });
    enginePromise = (root.CUPokerEngine ? Promise.resolve() : add("poker-engine.js"))
      .then(() => (root.PartyEngine ? null : add("party-engine.js")))
      .catch(() => (enginePromise = null));
    return enginePromise;
  }
  if (root.document && !root.PartyEngine) {
    const idle = root.requestIdleCallback || ((f) => setTimeout(f, 1500));
    if (root.document.readyState === "complete") idle(ensureEngine);
    else root.addEventListener("load", () => idle(ensureEngine));
  }
  // A new match hides buttons of the previous one (so nothing is offered while a match is running).
  listeners.add((kind) => {
    if (kind === "note" && root.document) root.document.querySelectorAll(".cu-review-btn").forEach((b) => b.remove());
  });

  const api = {
    version: 1, GRADES, NAMES, register, plugins,
    // recording
    begin, note, drop, abort, end, fromGames, fromUno, fromFriend, noteSolitaire,
    current: () => current, finished: () => finished, reviewable,
    // analysis
    mask, fill, visibleIds, analyze, analyzeSync, analyzeGen, rateMove, masterySummary, board, describe, code,
    // text
    phrase, explain, evidence, verdict, cardName, parseCode,
    // storage + UI
    STORE, loadReviews, saveReview, getReview, offer, loadUI, hash, rng,
  };
  root.CUCoachAnalyzer = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;

  /* ---------- worker mode ---------- */
  if (typeof importScripts === "function" && typeof document === "undefined" && /[?&]worker=1/.test(root.location?.search || "")) {
    const v = (root.location.search.match(/[?&]v=([^&]+)/) || [])[1];
    const q = v ? "?v=" + v : "";
    importScripts("poker-engine.js" + q, "party-engine.js" + q, "coach-mastery.js" + q);
    // 7.2 game modules: the registry names the engine files (bots.js first).
    try {
      importScripts("games-meta.js" + q);
      if (root.CUGames) importScripts(...root.CUGames.files("engine").map((f) => f + q));
    } catch (e) {}
    root.onmessage = (e) => {
      const m = e.data || {};
      if (m.type !== "analyze") return;
      try {
        const g = analyzeGen(m.log, m.opts || {});
        let r,
          last = 0;
        while (!(r = g.next()).done) {
          const now = Date.now();
          if (r.value && now - last > 80) {
            last = now;
            root.postMessage({ type: "progress", done: r.value.done, total: r.value.total });
          }
        }
        root.postMessage({ type: "done", result: r.value });
      } catch (err) {
        root.postMessage({ type: "error", message: String(err && err.message) });
      }
    };
  }
})(typeof self !== "undefined" ? self : typeof window !== "undefined" ? window : globalThis);

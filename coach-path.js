/* Card Universe 7.11 — lesson path ("Learn step by step", Duolingo style) for every game.
   Each game has 5 levels (Beginner, Easy, Medium, Hard, Expert). Each level has 3 short lessons and a test.
   A lesson is 5–6 small questions. Questions come from:
   - the hand-written lesson pages and exercises (coach-lessons.js, 7.10.3 plain words),
   - Max's checked practice drills (coach-drills.js),
   - real deals of the shared game engine: bots play a deal, and when it is your turn Max asks about it
     ("Tap a card you can play", "How many of your cards can you play?", "What is the best move?").
     Whether a card can be played comes from the engine's own legal moves, the best move from Max's hints
     (coach-hints.js recommend) with other moves that Max's judge() calls clearly weaker,
   - small exact quizzes (card symbols, numbers, pairs, higher card, points, Solitaire and Poker rules).
   This file has no DOM code (Node tests load it); coach-path-ui.js draws the path on tutorial.html.
   Practice only: lessons give XP for the path, the streak and the daily goal, never coins, quests, season XP,
   ranking points or achievements, like every other Coach Max practice.

   Save slice (synced): cu-profile.learn = { v:1,
     g:    { <gameId>: "3210…" }   stars per path step (0 = not done, 1–3 stars), 20 steps per game
     days: { 'YYYY-MM-DD': xp }    XP earned per day (last 60 days kept)
     old:  <int>                   XP of days trimmed out of `days`
     goal: 10 | 20 | 30 | 50       daily XP goal
     last: <gameId>                game shown on the path }
   Merge (cloud-sync mergeProfile): stars per step and XP per day keep the higher value, old the higher value,
   goal and last follow the newer local change. */
(function (root) {
  "use strict";
  const KEY = "cu-profile";
  const SU = ["♠", "♥", "♦", "♣"];
  const RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
  const SUIT_NAME = { "♠": "spades", "♥": "hearts", "♦": "diamonds", "♣": "clubs" };
  const LETTER = { A: "Ace", K: "King", Q: "Queen", J: "Jack" };
  const UNO_COLORS = ["red", "blue", "green", "yellow"];
  const GOALS = [10, 20, 30, 50];
  const KEEP_DAYS = 60;

  // ---------------- path layout ----------------
  // t = question slots; a slot names the question type it wants, and falls back (FALLBACK) when a game has none.
  const UNITS = [
    { key: "beginner", name: "Beginner", title: "First steps", icon: "🌱", hearts: 3,
      about: "What the cards are and how to win.",
      lessons: [
        { name: "How to win", t: ["read0", "basic", "basic", "basic", "basic"] },
        { name: "The cards", t: ["read1", "page", "basic", "page", "basic"] },
        { name: "On your turn", t: ["read2", "legal", "page", "legal", "basic"] },
      ],
      test: ["basic", "legal", "page", "basic", "legal", "basic"] },
    { key: "easy", name: "Easy", title: "Play your cards", icon: "🙂", hearts: 3,
      about: "Find the cards you are allowed to play.",
      lessons: [
        { name: "Which card fits?", t: ["legal", "legal", "basic", "legal", "ex", "legal"] },
        { name: "Count your moves", t: ["count", "legal", "basic", "count", "legal", "legal"] },
        { name: "Look at the table", t: ["ex", "legal", "count", "legal", "basic", "legal"] },
      ],
      test: ["legal", "count", "ex", "legal", "basic", "legal"] },
    { key: "medium", name: "Medium", title: "Smart moves", icon: "🧠", hearts: 3,
      about: "Pick good moves, like Max does.",
      lessons: [
        { name: "Max’s tips", t: ["read3", "best2", "legal", "best2", "notlegal", "best2"] },
        { name: "Not that one!", t: ["notlegal", "best2", "count", "drill", "notlegal", "best2"] },
        { name: "Think first", t: ["drill", "best2", "notlegal", "best2", "legal", "best2"] },
      ],
      test: ["best2", "notlegal", "drill", "best2", "count", "best2"] },
    { key: "hard", name: "Hard", title: "Tricky spots", icon: "🔥", hearts: 3,
      about: "Harder choices with more cards.",
      lessons: [
        { name: "Choose wisely", t: ["best3", "drill", "notlegal", "best3", "best2", "best3"] },
        { name: "Save your best cards", t: ["drill", "best3", "count", "best3", "notlegal", "best3"] },
        { name: "Plan ahead", t: ["best3", "notlegal", "drill", "best3", "best3", "count"] },
      ],
      test: ["best3", "drill", "notlegal", "best3", "best3", "drill"] },
    { key: "expert", name: "Expert", title: "Master", icon: "👑", hearts: 2,
      about: "Play like a master. Only two mistakes in the test!",
      lessons: [
        { name: "Master moves", t: ["drill", "best3", "best3", "notlegal", "best3", "drill"] },
        { name: "No easy cards", t: ["best3", "count", "best3", "drill", "best3", "notlegal"] },
        { name: "Like a champion", t: ["drill", "best3", "notlegal", "best3", "drill", "best3"] },
      ],
      test: ["best3", "drill", "best3", "notlegal", "best3", "drill", "best3"] },
  ];
  const PER_UNIT = 4; // 3 lessons + test
  const STEPS = UNITS.length * PER_UNIT;
  const FALLBACK = {
    best3: ["best2", "drill", "notlegal", "legal", "basic"],
    best2: ["drill", "best3", "notlegal", "legal", "basic"],
    drill: ["best2", "best3", "ex", "notlegal", "legal", "basic"],
    notlegal: ["count", "legal", "best2", "basic"],
    count: ["legal", "notlegal", "basic"],
    legal: ["count", "ex", "basic"],
    ex: ["drill", "legal", "basic"],
    basic: ["legal", "ex"],
    page: ["legal", "basic"],
  };
  // The Beginner unit only asks about what its pages just showed: no strategy questions yet.
  const BEGINNER_TYPES = ["basic", "page", "legal"];
  const XP = { lesson: 10, test: 20, perfect: 5 };

  // ---------------- small helpers ----------------
  function rng(seed) {
    let x = seed >>> 0 || 1;
    return () => {
      x = (x + 0x6d2b79f5) >>> 0;
      let t = Math.imul(x ^ (x >>> 15), x | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const shuffle = (a, r) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pickOne = (a, r) => a[Math.floor(r() * a.length)];
  const hash = (s) => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const std = (c) => c && SU.includes(c.s) && RANKS.includes(String(c.r));
  const rankIndex = (c) => RANKS.indexOf(String(c.r));
  const nameOf = (p) => (p === 0 ? "You" : p === 1 ? "Max" : "Training bot " + p);
  const isUnoCard = (c) => c && c.c !== undefined && c.t !== undefined;
  const UNO_ACTS = { skip: "Tap a Skip card.", reverse: "Tap a Reverse card.", d2: "Tap a Draw two (+2) card.", d4: "Tap a Draw four (+4) card.", wild: "Tap a Wild card." };
  const UNO_IDS = ["classic", "mercy", "flip", "wild", "attack", "flex", "go", "junior", "party", "teams", "chaos"];

  function deps() {
    return { E: root.PartyEngine, L: root.CUCoachLessons, B: root.CUCoachBeginner, H: root.CUCoachHints, D: root.CUCoachDrills, P: root.CUPokerEngine };
  }
  function games() {
    const { L } = deps();
    return L ? Object.keys(L.entries).filter((k) => k !== "durak-combined") : [];
  }
  function gameName(id) {
    const { L } = deps();
    return (L && L.entries[id] && L.entries[id].name) || id;
  }

  // ---------------- read pages ----------------
  const POKER_PAGES = [
    ["Make the best hand of five cards, or make everyone else give up.", "Everyone puts chips in the middle. That is the pot. The winner takes the pot."],
    ["Some hands are stronger than others.", "A pair is two cards with the same number. Three of a kind is three of them.", "A flush is five cards with the same symbol. A straight is five numbers in a row, like 5 6 7 8 9."],
    ["On your turn you can fold, call or raise.", "Fold: you give up this hand. Call: you put in as many chips as the others. Raise: you put in more chips."],
    ["Do not play every hand. Fold weak cards early, and keep your chips for good hands.", "With a very strong hand, raise. Then the pot gets bigger for you."],
  ];
  const POKER_EXAMPLES = { 1: [{ label: "A pair", cards: ["K♠", "K♥"] }, { label: "A flush", cards: ["2♥", "6♥", "9♥", "J♥", "K♥"] }, { label: "A straight", cards: ["5♣", "6♦", "7♠", "8♥", "9♣"] }] };
  const TOPIC_TITLES = ["How to win", "What the cards mean", "What you can do", "Tips to win"];
  function readPage(id, n) {
    const { L, B } = deps();
    const poker = id.startsWith("poker-");
    let text;
    if (poker) text = POKER_PAGES[n].join("\n");
    else if (n === 0) text = (B && B.goals[id]) || (L.entries[id].topics && L.entries[id].topics[0]) || "";
    else text = (L.entries[id].topics && L.entries[id].topics[n]) || "";
    const lines = String(text).split("\n").map((s) => s.trim()).filter(Boolean);
    if (!lines.length) return null;
    const ex = poker ? POKER_EXAMPLES[n] : ((L.modCoach && L.modCoach(id) && L.modCoach(id).examples) || (L.deckExamples && L.deckExamples[id]) || {})[n];
    const examples = (ex || []).map((g) => ({ label: g.label, cards: g.cards.map((x) => ({ r: x.slice(0, -1), s: x.slice(-1) })) }));
    return { kind: "read", type: "read", title: TOPIC_TITLES[n], lines, examples };
  }

  // ---------------- engine positions ----------------
  // Bots play a real deal for every seat. Every time seat 0 has a real choice we keep a copy of the table.
  const cache = new Map();
  function positions(id, seed) {
    const k = id + "|" + seed;
    if (cache.has(k)) return cache.get(k);
    const { E, L } = deps();
    const out = [];
    if (!E || !L || id === "solitaire" || id.startsWith("poker-")) return out;
    const oldRandom = Math.random;
    Math.random = rng(seed ^ 0x9e3779b9); // bots pick with Math.random: same seed, same deals
    try {
      for (let g = 0; g < 3 && out.length < 30; g++) {
        let s;
        try { s = L.make(id, (seed + g * 7919) >>> 0); } catch (_) { break; }
        for (let t = 0; t < 400 && s.phase !== "end"; t++) {
          const p = s.actor;
          if (p === null || p === undefined) break;
          if (p === 0) {
            let lg = [];
            try { lg = E.legal(s, 0); } catch (_) {}
            if (lg.length > 1 && out.length < 40 && (t % 2 === 0 || out.length < 10)) out.push({ s: clone(s), t });
          }
          let a = null;
          try { a = E.botAction(s, p); } catch (_) {}
          if (!a) break;
          let ok = false;
          try { ok = E.apply(s, p, a); } catch (_) {}
          if (!ok) break;
        }
      }
    } finally {
      Math.random = oldRandom;
    }
    if (cache.size > 40) cache.clear();
    cache.set(k, out);
    return out;
  }
  const CARD_ACTIONS = ["play", "beat", "attack", "transfer"];
  function cardSets(s) {
    const { E } = deps();
    const v = E.view(s, 0);
    const legal = v.legal || [];
    const hand = v.hand || [];
    const cardActs = legal.filter((a) => a.id !== undefined && CARD_ACTIONS.includes(a.type));
    // Only positions where every card choice is one of the simple card moves (so "can you play it?" is clear).
    const odd = legal.some((a) => a.id !== undefined && !CARD_ACTIONS.includes(a.type));
    const ok = new Set(cardActs.map((a) => a.id));
    return { v, hand, legal, cardActs, odd, ok, playable: hand.filter((c) => ok.has(c.id)), blocked: hand.filter((c) => !ok.has(c.id)) };
  }
  function cardPrompt(cardActs, not) {
    const types = new Set(cardActs.map((a) => a.type));
    if (not) return types.has("beat") && !types.has("play") ? "Tap a card that can NOT cover the attack." : "Tap a card you can NOT play now.";
    if (types.has("beat") && !types.has("play")) return "Tap a card that can cover the attack.";
    if (types.has("attack") && !types.has("play")) return "Tap a card you can add to the attack.";
    return "Tap a card you can play now.";
  }
  function whyText(id, v, a) {
    const { B } = deps();
    try { return B ? B.why(id, v, a, nameOf) : ""; } catch (_) { return ""; }
  }
  function nudgeText(id, v, a) {
    const { H } = deps();
    try { return H ? H.nudge(id, v, a) : ""; } catch (_) { return ""; }
  }
  function judgeText(id, v, a) {
    const { H, D } = deps();
    let j = null;
    try { j = H.judge(id, v, a); } catch (_) { return null; }
    if (!j) return null;
    if (a.type === "draw" && (v.legal || []).some((x) => x.type === "play")) return "A card in your hand fits. Play it instead of taking a new card.";
    if (typeof j === "string") return j;
    if (j.good === true) return null;
    if (j.text) return j.text;
    if (j.tag && D && D.STEPS[j.tag]) return D.STEPS[j.tag];
    return j.tag ? "Max has a better move here." : null;
  }
  const sameAction = (a, b) => !!a && !!b && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => a[k] === b[k]);

  function qLegal(id, pos, r) {
    const x = cardSets(pos.s);
    if (x.odd || x.playable.length < 1 || x.blocked.length < 2) return null;
    const a = x.cardActs.find((y) => y.id === x.playable[0].id);
    return { kind: "hand", type: "legal", game: id, state: pos.s, prompt: cardPrompt(x.cardActs, false),
      good: x.playable.map((c) => c.id), right: ["Yes! That card fits."], wrong: ["That card does not fit here.", nudgeText(id, x.v, a)] };
  }
  function qNotLegal(id, pos) {
    const x = cardSets(pos.s);
    if (x.odd || x.playable.length < 2 || x.blocked.length < 1) return null;
    const a = x.cardActs[0];
    return { kind: "hand", type: "notlegal", game: id, state: pos.s, prompt: cardPrompt(x.cardActs, true),
      good: x.blocked.map((c) => c.id), right: ["Right! That card does not fit here."], wrong: ["That card fits, so you could play it. Find one that does not fit."], after: nudgeText(id, x.v, a) };
  }
  function qCount(id, pos, r) {
    const x = cardSets(pos.s);
    if (x.odd || !x.cardActs.length || x.hand.length < 3 || x.hand.length > 12 || x.blocked.length < 1) return null;
    const n = x.playable.length;
    const opts = new Set([n]);
    for (const d of shuffle([-2, -1, 1, 2, 3], r)) { if (opts.size >= 3) break; if (n + d >= 0 && n + d <= x.hand.length) opts.add(n + d); }
    const list = [...opts].sort((a, b) => a - b);
    return { kind: "choice", type: "count", game: id, state: pos.s, showHand: true, prompt: "How many of your cards can you play now?",
      options: list.map(String), good: list.indexOf(n), right: ["Yes! You counted right."], wrong: ["Count again. The cards that fit are now marked."],
      fits: x.playable.map((c) => c.id) };
  }
  function qBest(id, pos, r, want) {
    const { E, H } = deps();
    const v = E.view(pos.s, 0);
    let rec = null;
    try { rec = H.recommend(id, v); } catch (_) {}
    if (!rec) return null;
    const legal = v.legal || [];
    if (!legal.some((a) => sameAction(a, rec))) return null;
    const bad = [];
    const seen = new Set([actionKey(rec)]);
    for (const a of shuffle(legal, r)) {
      if (sameAction(a, rec) || seen.has(actionKey(a))) continue;
      const t = judgeText(id, v, a);
      if (t) { bad.push({ a, t }); seen.add(actionKey(a)); }
      if (bad.length >= want - 1) break;
    }
    if (bad.length < want - 1) return null;
    const list = shuffle([{ a: rec, t: null }, ...bad], r);
    return { kind: "actions", type: want >= 3 ? "best3" : "best2", game: id, state: pos.s, prompt: "What is the best move here?",
      actions: list.map((x) => x.a), good: list.findIndex((x) => x.t === null), wrong: list.map((x) => (x.t ? [x.t] : null)),
      right: ["Great move!"], after: whyText(id, v, rec), best: rec };
  }
  // Two choices that would read the same (for example one card with two possible colors) count as one.
  const actionKey = (a) => [a.type, a.id, a.target, a.rank, a.bid, a.pair].join("|");

  // ---------------- hand-written exercises and drills ----------------
  // Only the hand-written exercises of games whose lessons are in plain words (coach.plain, 7.10.3): the older
  // exercises of the classic games use harder words and are not translated, so those games use drills instead.
  const plainGame = (id) => { const { L } = deps(); return !!(L.modCoach && L.modCoach(id) && L.modCoach(id).plain); };
  function qExercise(id, n) {
    const { L } = deps();
    if (!plainGame(id)) return null;
    const list = (L.exercises[id] || []).filter(Boolean);
    if (!list.length) return null;
    const x = list[n % list.length];
    let state = null;
    if (!x.solitaire) { try { state = x.build(); } catch (_) { return null; } }
    return { kind: "lesson", type: "ex", game: id, x, state, prompt: x.ask, title: x.title, good: x.good < 0 ? 0 : x.good };
  }
  function qDrill(id, n) {
    const { D } = deps();
    if (!D) return null;
    const list = D.forGame(id) || [];
    if (!list.length) return null;
    const d = list[n % list.length];
    let state = null;
    if (!d.kind) { try { state = d.build(); } catch (_) { return null; } }
    return { kind: "drill", type: "drill", game: d.game, d, state, prompt: d.ask, good: d.good < 0 ? 0 : d.good };
  }

  // A question about the card examples of a page the player has already read (pages 1 and 2):
  // show the cards of one example, and ask which of the page's sentences fits them.
  function pageExamples(id, step) {
    const out = [];
    for (let n = 1; n <= Math.min(2, step); n++) {
      const pg = readPage(id, n);
      if (pg) for (const e of pg.examples) if (e.label && e.cards.length && !out.some((o) => o.label === e.label)) out.push(e);
    }
    return out.length >= 2 ? out : [];
  }
  function qPage(id, step, n, r) {
    const ex = pageExamples(id, step);
    if (!ex.length) return null;
    const e = ex[n % ex.length];
    const others = ex.filter((o) => o !== e);
    const opts = [e, ...others.sort(() => r() - 0.5).slice(0, 2)].sort(() => r() - 0.5);
    return { kind: "choice", type: "page", game: id, prompt: "Look at these cards. Which sentence is right?", cards: e.cards.map((c, i) => ({ r: c.r, s: c.s, id: "p" + i })),
      options: opts.map((o) => o.label), good: opts.indexOf(e), right: ["Yes! You remembered.", e.label], wrong: ["Look at the cards again. Max showed them with this sentence:", e.label] };
  }

  // ---------------- small exact quizzes ----------------
  function deckOf(id, seed) {
    const { L } = deps();
    if (id === "solitaire" || id.startsWith("poker-")) return SU.flatMap((s, i) => RANKS.map((r, j) => ({ s, r, v: j, id: i * 13 + j })));
    try {
      const s = L.make(id, seed);
      const pool = [...(s.deck || []), ...(s.h || []).flat(), ...(s.discard || [])];
      if (s.trumpCard) pool.push(s.trumpCard);
      const seen = new Set();
      return pool.filter((c) => c && c.id !== undefined && !seen.has(c.id) && seen.add(c.id));
    } catch (_) { return []; }
  }
  // A hand of `size` cards where `match` holds for at least one card and fails for at least two.
  function handWith(pool, size, match, r) {
    const yes = shuffle(pool.filter(match), r), no = shuffle(pool.filter((c) => !match(c)), r);
    if (!yes.length || no.length < 2) return null;
    const k = 1 + Math.floor(r() * Math.min(2, yes.length));
    return shuffle([...yes.slice(0, k), ...no.slice(0, size - k)], r);
  }
  const HIGHER = new Set(["war", "durak-throw", "durak-transfer", "durak-combined", "hearts", "spades", "bridge"]);
  const PAIRS = new Set(["fish", "akulina", "rummy", "gin", "canasta", "cheat", "president", "war", "ratscrew", "speed", "cribbage"]);
  function basicKinds(id) {
    if (id === "solitaire") return ["sol-start", "sol-column", "sol-home", "sol-empty", "suit"];
    if (id.startsWith("poker-")) return ["poker-name", "poker-win", "pair", "suit"];
    if (id === "wild") return ["unoact"];
    if (UNO_IDS.includes(id)) return ["color", "unonum", "unoact", "color", "unonum"];
    const k = ["suit", "rank"];
    if (HIGHER.has(id)) k.push("higher", "higher");
    if (id === "war") k.push("battle", "battle", "battle");
    if (PAIRS.has(id)) k.push("pair", "pair");
    if (id === "blackjack" || id === "ochko") k.push("points", "points", "points");
    return k;
  }
  function qBasic(id, kind, seed, r) {
    const pool = deckOf(id, seed).filter((c) => std(c) || isUnoCard(c));
    const stdPool = pool.filter(std);
    if (kind === "suit") {
      if (stdPool.length < 6) return null;
      const s = pickOne(SU.filter((x) => stdPool.some((c) => c.s === x)), r);
      const hand = handWith(stdPool, 5, (c) => c.s === s, r);
      if (!hand) return null;
      return { kind: "cards", type: "basic", game: id, prompt: "Tap a card with " + SUIT_NAME[s] + " (" + s + ").", cards: hand, good: hand.filter((c) => c.s === s).map((c) => c.id),
        right: ["Yes! That is " + SUIT_NAME[s] + "."], wrong: ["Look at the little symbol in the corner of the card."] };
    }
    if (kind === "rank") {
      if (stdPool.length < 6) return null;
      const rk = pickOne([...new Set(stdPool.map((c) => String(c.r)))], r);
      const hand = handWith(stdPool, 5, (c) => String(c.r) === rk, r);
      if (!hand) return null;
      const prompt = LETTER[rk] ? "Tap " + (rk === "A" ? "an " : "a ") + LETTER[rk] + " (" + rk + ")." : "Tap a card with the number " + rk + ".";
      return { kind: "cards", type: "basic", game: id, prompt, cards: hand, good: hand.filter((c) => String(c.r) === rk).map((c) => c.id),
        right: ["Yes! Well done."], wrong: [LETTER[rk] ? "Look for the letter " + rk + " on the card." : "Look for the number on the card."] };
    }
    if (kind === "pair") {
      if (stdPool.length < 6) return null;
      const target = pickOne(stdPool, r);
      const hand = handWith(stdPool.filter((c) => c.id !== target.id), 4, (c) => String(c.r) === String(target.r), r);
      if (!hand) return null;
      return { kind: "cards", type: "basic", game: id, prompt: "Which card has the same number or letter as this card?", show: [target], cards: hand,
        good: hand.filter((c) => String(c.r) === String(target.r)).map((c) => c.id), right: ["Yes! Two cards with the same number make a pair."],
        wrong: ["Look only at the number or letter, not at the symbol."] };
    }
    if (kind === "higher") {
      const two = shuffle(stdPool, r);
      const a = two[0], b = two.find((c) => rankIndex(c) !== rankIndex(a));
      if (!a || !b) return null;
      const cards = [a, b];
      const hi = rankIndex(a) > rankIndex(b) ? a : b;
      return { kind: "cards", type: "basic", game: id, prompt: "Which card is higher?", cards, good: [hi.id], right: ["Yes! The higher card wins."],
        wrong: ["From low to high: 2, 3, 4, 5, 6, 7, 8, 9, 10, Jack, Queen, King, Ace."] };
    }
    if (kind === "color") {
      const uno = pool.filter((c) => isUnoCard(c) && UNO_COLORS.includes(c.c));
      if (uno.length < 6) return null;
      const col = pickOne(UNO_COLORS.filter((x) => uno.some((c) => c.c === x)), r);
      const hand = handWith(uno, 5, (c) => c.c === col, r);
      if (!hand) return null;
      return { kind: "cards", type: "basic", game: id, prompt: "Tap a " + col + " card.", cards: hand, good: hand.filter((c) => c.c === col).map((c) => c.id),
        right: ["Yes! That card is " + col + "."], wrong: ["Look at the color of the card."] };
    }
    if (kind === "unonum") {
      const uno = pool.filter((c) => isUnoCard(c) && /^\d$/.test(String(c.t)));
      if (uno.length < 6) return null;
      const n = pickOne([...new Set(uno.map((c) => String(c.t)))], r);
      const hand = handWith(uno, 5, (c) => String(c.t) === n, r);
      if (!hand) return null;
      return { kind: "cards", type: "basic", game: id, prompt: "Tap a card with the number " + n + ".", cards: hand, good: hand.filter((c) => String(c.t) === n).map((c) => c.id),
        right: ["Yes! Well done."], wrong: ["Look for the number in the middle of the card."] };
    }
    if (kind === "unoact") {
      const uno = pool.filter((c) => isUnoCard(c) && UNO_ACTS[c.t]);
      const t = pickOne([...new Set(uno.map((c) => c.t))], r);
      if (!t) return null;
      const hand = handWith(pool.filter(isUnoCard), 5, (c) => c.t === t, r);
      if (!hand) return null;
      return { kind: "cards", type: "basic", game: id, prompt: UNO_ACTS[t], cards: hand, good: hand.filter((c) => c.t === t).map((c) => c.id),
        right: ["Yes! Well done."], wrong: ["Look at the picture in the middle of the card."] };
    }
    if (kind === "battle") {
      const mine = pickOne(stdPool, r);
      const tie = r() < 0.25;
      const his = pickOne(stdPool.filter((c) => c.id !== mine.id && (tie ? rankIndex(c) === rankIndex(mine) : rankIndex(c) !== rankIndex(mine))), r);
      if (!his) return null;
      const d = rankIndex(mine) - rankIndex(his);
      return { kind: "choice", type: "basic", game: id, prompt: "Who wins this battle?", groups: [{ label: "You", cards: [mine] }, { label: "Max", cards: [his] }],
        options: ["You", "Max", "Nobody. It is a tie!"], good: d > 0 ? 0 : d < 0 ? 1 : 2,
        right: [d ? "Yes! The higher card wins both cards." : "Yes! Same number: that starts a battle."], wrong: ["Look at the numbers. The higher card wins. The same number means a battle."] };
    }
    if (kind === "points") return qPoints(id, seed, r);
    if (kind.startsWith("sol-")) return qSolitaire(kind, r);
    if (kind.startsWith("poker-")) return qPoker(id, kind, r);
    return null;
  }
  function qPoints(id, seed) {
    const ps = positions(id, seed);
    const { E } = deps();
    for (const pos of ps) {
      const v = E.view(pos.s, 0);
      if (typeof v.total !== "number" || !(v.hand || []).length) continue;
      const n = v.total;
      const r = rng(seed + pos.t);
      const opts = new Set([n]);
      for (const d of shuffle([-3, -2, -1, 1, 2, 3, 4], r)) { if (opts.size >= 3) break; if (n + d > 1) opts.add(n + d); }
      const list = [...opts].sort((a, b) => a - b);
      return { kind: "choice", type: "basic", game: id, prompt: "How many points do your cards make?", cards: v.hand, options: list.map(String), good: list.indexOf(n),
        right: ["Yes! You have " + n + " points."], wrong: ["Add the points of every card. Look at the lesson page again if you need help."] };
    }
    return null;
  }
  // Klondike rules, asked directly (the same rules the Solitaire page uses).
  function qSolitaire(kind, r) {
    const card = (rank, s, id) => ({ r: rank, s, v: RANKS.indexOf(rank), id });
    const SOL = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
    const red = (s) => s === "♥" || s === "♦";
    let id = 0;
    const mk = (rank, s) => card(rank, s, id++);
    if (kind === "sol-start") {
      const s = pickOne(SU, r);
      const cards = shuffle([mk("A", s), mk(pickOne(["2", "5", "K"], r), pickOne(SU, r)), mk(pickOne(["3", "Q", "7"], r), pickOne(SU, r))], r);
      return { kind: "cards", type: "basic", game: "solitaire", prompt: "Which card starts a home pile?", cards, good: cards.filter((c) => c.r === "A").map((c) => c.id),
        right: ["Yes! Every home pile starts with an Ace."], wrong: ["Home piles start with the Ace, then 2, 3 and so on."] };
    }
    if (kind === "sol-home") {
      const s = pickOne(SU, r), i = 1 + Math.floor(r() * 10);
      const top = mk(SOL[i], s);
      const other = pickOne(SU.filter((x) => x !== s), r);
      const cards = shuffle([mk(SOL[i + 1], s), mk(SOL[i + 1], other), mk(SOL[Math.min(12, i + 2)], s)], r);
      return { kind: "cards", type: "basic", game: "solitaire", prompt: "Which card can go on this home pile?", show: [top], cards,
        good: cards.filter((c) => c.s === s && c.r === SOL[i + 1]).map((c) => c.id), right: ["Yes! Same symbol, one number higher."],
        wrong: ["A home pile keeps one symbol and goes up by one: Ace, 2, 3, 4…"] };
    }
    if (kind === "sol-column") {
      const i = 2 + Math.floor(r() * 11);
      const s = pickOne(SU, r);
      const top = mk(SOL[i], s);
      const opp = SU.filter((x) => red(x) !== red(s)), same = SU.filter((x) => red(x) === red(s));
      const cards = shuffle([mk(SOL[i - 1], pickOne(opp, r)), mk(SOL[i - 1], pickOne(same, r)), mk(SOL[Math.min(12, i + 1)], pickOne(opp, r))], r);
      return { kind: "cards", type: "basic", game: "solitaire", prompt: "Which card can go on this card in a column?", show: [top], cards,
        good: cards.filter((c) => c.r === SOL[i - 1] && red(c.s) !== red(s)).map((c) => c.id), right: ["Yes! One number lower and the other color."],
        wrong: ["In a column, put a card one number lower and the other color, like a black 7 on a red 8."] };
    }
    if (kind === "sol-empty") {
      const cards = shuffle([mk("K", pickOne(SU, r)), mk(pickOne(["Q", "J", "10"], r), pickOne(SU, r)), mk(pickOne(["A", "2", "5"], r), pickOne(SU, r))], r);
      return { kind: "cards", type: "basic", game: "solitaire", prompt: "Which card can move into an empty column?", cards, good: cards.filter((c) => c.r === "K").map((c) => c.id),
        right: ["Yes! Only a King can go in an empty column."], wrong: ["Only a King can go in an empty column."] };
    }
    return null;
  }
  // Poker hands: built on purpose, then checked with the Poker engine's own hand ranking.
  const HAND_NAMES = ["High card", "One pair", "Two pair", "Three of a kind", "Straight", "Flush", "Full house", "Four of a kind", "Straight flush"];
  function pokerHand(cat, r) {
    const { P } = deps();
    const deck = shuffle(SU.flatMap((s, i) => RANKS.map((rk, j) => ({ s, r: rk, v: j + 2, id: i * 13 + j }))), r);
    for (let tries = 0; tries < 400; tries++) {
      let hand;
      if (cat === 4) { const lo = 2 + Math.floor(r() * 9); hand = [0, 1, 2, 3, 4].map((k) => pickOne(deck.filter((c) => c.v === lo + k), r)); }
      else if (cat === 5) { const s = pickOne(SU, r); hand = shuffle(deck.filter((c) => c.s === s), r).slice(0, 5); }
      else {
        const pattern = { 0: [1, 1, 1, 1, 1], 1: [2, 1, 1, 1], 2: [2, 2, 1], 3: [3, 1, 1], 6: [3, 2], 7: [4, 1] }[cat];
        if (!pattern) return null;
        const vals = shuffle([...Array(13).keys()].map((k) => k + 2), r).slice(0, pattern.length);
        hand = [];
        pattern.forEach((n, i) => hand.push(...shuffle(deck.filter((c) => c.v === vals[i]), r).slice(0, n)));
      }
      hand = hand.filter(Boolean);
      if (hand.length !== 5 || new Set(hand.map((c) => c.id)).size !== 5) continue;
      if (P && P.rank5(hand)[0] === cat) return hand.sort((a, b) => a.v - b.v);
    }
    return null;
  }
  function qPoker(id, kind, r) {
    const { P } = deps();
    if (!P) return null;
    if (kind === "poker-name") {
      const cat = pickOne([1, 2, 3, 4, 5, 6, 7, 0], r);
      const hand = pokerHand(cat, r);
      if (!hand) return null;
      const others = shuffle([0, 1, 2, 3, 4, 5, 6, 7].filter((x) => x !== cat), r).slice(0, 2);
      const opts = shuffle([cat, ...others], r);
      return { kind: "choice", type: "basic", game: id, prompt: "What is this hand called?", cards: hand, options: opts.map((x) => HAND_NAMES[x]), good: opts.indexOf(cat),
        right: ["Yes! Well done.", HAND_NAMES[cat]], wrong: ["Look for cards with the same number, the same symbol, or numbers in a row."] };
    }
    if (kind === "poker-win") {
      const [c1, c2] = shuffle([0, 1, 2, 3, 4, 5, 6, 7], r).slice(0, 2);
      const h1 = pokerHand(c1, r), h2 = pokerHand(c2, r);
      if (!h1 || !h2 || h1.some((c) => h2.some((d) => d.id === c.id))) return null;
      const cmp = P.compare(P.rank5(h1), P.rank5(h2));
      if (!cmp) return null;
      return { kind: "choice", type: "basic", game: id, prompt: "Which hand wins?", groups: [{ label: "Hand A", cards: h1 }, { label: "Hand B", cards: h2 }], options: ["Hand A", "Hand B"],
        good: cmp > 0 ? 0 : 1, right: ["Yes! Well done."], after: "Hand A: " + HAND_NAMES[c1] + " · Hand B: " + HAND_NAMES[c2],
        wrong: ["From weak to strong: high card, pair, two pair, three of a kind, straight, flush, full house, four of a kind, straight flush."] };
    }
    return null;
  }

  // ---------------- game words (7.11.1) ----------------
  // A lesson may only use a game word after a lesson page has taught it, so the path builds up step by step.
  // `re` finds the word in a question, `g` lists the games where it is a game word (null: every game), and
  // `gloss` explains it in one plain sentence when no page of that game does. A word a page teaches counts as
  // taught from the step that shows that page (PAGE_STEP); a word only a gloss explains is shown with its
  // gloss ("New word") every time it comes up.
  const TRICK = ["hearts", "spades", "bridge", "euchre", "pinochle", "thousand", "nine", "president", "akulina"];
  const DURAK = ["durak-throw", "durak-transfer", "durak-combined"];
  const POKER = ["poker-holdem", "poker-draw"];
  const TERMS = [
    { k: "deadwood", re: /\bdeadwood\b/i, g: ["gin"] },
    { k: "knock", re: /\bknock(s|ed|ing)?\b/i, g: ["gin"] },
    { k: "gin", re: /\b(go gin|had gin|for gin|big gin|gin (is|means|always))\b/i, g: ["gin"] },
    { k: "layoff", re: /\b(lay(ing)? off|add (it|them|this card|your card|his cards|their cards) to (Max['’]s|his|your|their) group)/i, g: ["gin", "rummy"],
      gloss: "You may also add a card to a group that is already on the table, even to Max's group." },
    { k: "meld", re: /\bmelds?\b/i, g: ["gin", "rummy", "canasta", "pinochle", "thousand"], gloss: "A meld is a group of cards you put down on the table." },
    { k: "canasta", re: /\bcanastas?\b/i, g: ["canasta"] },
    { k: "frozen", re: /\bfrozen\b/i, g: ["canasta"] },
    { k: "joker", re: /\bjokers?\b/i, g: ["canasta"] },
    { k: "crib", re: /\bcrib\b/i, g: ["cribbage"] },
    { k: "fifteen", re: /\b(fifteen|make 15|makes 15)\b/i, g: ["cribbage"] },
    { k: "dealer", re: /\bdealer\b/i, g: ["cribbage", "euchre", "pinochle", "bridge"], gloss: "The dealer is the player who gives out the cards." },
    { k: "dummy", re: /\bdummy\b/i, g: ["bridge"] },
    { k: "declarer", re: /\bdeclarer\b/i, g: ["bridge"] },
    { k: "bid", re: /\bbid(s|ding)?\b/i, g: ["bridge", "spades", "euchre", "pinochle", "thousand"], gloss: "To bid means to say how many points or sets of cards you think you can win." },
    { k: "trick", re: /\btricks?\b/i, g: TRICK, gloss: "A trick is one set of cards: everyone plays one card, and the strongest card wins them all." },
    { k: "trump", re: /\btrumps?\b/i, g: null, gloss: "Trump is the strongest symbol. A trump card beats any card of another symbol." },
    { k: "lead", re: /\b(lead|leads|to lead)\b/i, g: TRICK, gloss: "To lead means to play the first card of a set. The others must follow your symbol if they can." },
    { k: "marriage", re: /\bmarriages?\b/i, g: ["pinochle", "thousand"], gloss: "A marriage is the King and the Queen of the same symbol." },
    { k: "partner", re: /\bpartner/i, g: ["spades", "bridge", "euchre", "pinochle", "teams"], gloss: "Your partner sits across from you. You play together as a team." },
    { k: "stock", re: /\bstock\b/i, g: ["gin", "rummy", "canasta", "solitaire"], gloss: "The stock is the face-down pile you take new cards from." },
    { k: "discard", re: /\bdiscard pile\b/i, g: ["gin", "rummy", "canasta"], gloss: "The discard pile is the face-up pile where players throw cards away." },
    { k: "pot", re: /\bpot\b/i, g: POKER, gloss: "The pot is all the chips in the middle. The winner takes the pot." },
    { k: "bet", re: /\bbet(s|ting)?\b/i, g: POKER, gloss: "To bet means to put chips in the middle." },
    { k: "fold", re: /\bfold(s|ing)?\b/i, g: POKER, gloss: "Fold means you give up this hand." },
    { k: "call", re: /\bcall(s|ing)?\b/i, g: POKER, gloss: "Call means you put in as many chips as the others." },
    { k: "raise", re: /\braise(s|d)?\b/i, g: POKER, gloss: "Raise means you put in more chips than the others." },
    { k: "check", re: /\bcheck(s)?\b/i, g: POKER, gloss: "Check means you put in no chips and let the next player go." },
    { k: "pokerhands", re: /\b(straight|flush|full house|three of a kind|four of a kind|two pair)\b/i, g: POKER,
      gloss: "From weak to strong: high card, pair, two pair, three of a kind, straight, flush, full house, four of a kind, straight flush." },
    { k: "attack", re: /\battack(s|ed|ing)?\b/i, g: DURAK, gloss: "To attack means to put down a card that the other player has to beat." },
    { k: "defend", re: /\bdefend(s|ing)?\b/i, g: DURAK, gloss: "To defend means to beat the cards someone put down against you." },
    { k: "cover", re: /\bcover(s|ed|ing)?\b/i, g: DURAK, gloss: "To cover a card means to beat it: put a stronger card on top of it." },
    { k: "hit", re: /\bhit\b/i, g: ["ochko", "blackjack"], gloss: "Hit means: take one more card." },
    { k: "stand", re: /\bstand\b/i, g: ["ochko", "blackjack"], gloss: "Stand means: stop and keep the cards you have." },
    { k: "slap", re: /\bslap/i, g: ["ratscrew"] },
    { k: "run", re: /\bruns?\b/i, g: ["cribbage"] },
    { k: "chips", re: /\bchips?\b/i, g: POKER, gloss: "Chips are the little play coins you use instead of money." },
    { k: "battle", re: /\bbattle\b/i, g: ["war"] },
    { k: "wild", re: /\bwild\b/i, g: [...UNO_IDS, "eights", "canasta"], gloss: "A Wild card can go on any card. Then you choose the next color." },
    { k: "pass", re: /\bpass(es|ing)?\b/i, g: ["nine", "bridge", "euchre", "pinochle", "thousand"], gloss: "Pass means you do not want to do it this time, and the next player goes." },
  ];
  const PAGE_STEP = [0, 1, 2, 8]; // the step that shows page n
  const wordCache = new Map();
  function wordsFor(id) {
    if (wordCache.has(id)) return wordCache.get(id);
    const pages = [0, 1, 2, 3].map((n) => { const r = readPage(id, n); return r ? r.lines.join(" ") : ""; });
    const out = [];
    for (const t of TERMS) {
      if (t.g && !t.g.includes(id)) continue;
      const p = pages.findIndex((x) => t.re.test(x));
      out.push({ k: t.k, re: t.re, step: p < 0 ? null : PAGE_STEP[p], gloss: t.gloss || null });
    }
    wordCache.set(id, out);
    return out;
  }
  // Every piece of text of a question (prompt, answers, Max's explanations), not the cards or the table.
  function textOf(q) {
    const out = [];
    const walk = (x, k) => {
      if (k === "words" || k === "game" || k === "kind" || k === "type" || k === "slot" || k === "id" || k === "state" || k === "cards" || k === "groups" || k === "actions" || k === "best" || k === "fits" || typeof x === "function") return;
      if (typeof x === "string") { if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(x)) out.push(x); } // ids like "trump-waste" are not text
      else if (Array.isArray(x)) x.forEach((y) => walk(y));
      else if (x && typeof x === "object") for (const [kk, v] of Object.entries(x)) walk(v, kk);
    };
    walk(q);
    return out.join("\n");
  }
  // ok: every game word in the question is taught by this step (by a page, or by a gloss from Easy on).
  // words: the glosses to show with it, for words no page has taught yet.
  function vet(id, q, step) {
    const text = textOf(q);
    let ok = true;
    const words = [];
    for (const w of wordsFor(id)) {
      if (!w.re.test(text)) continue;
      if (w.step !== null && w.step <= step) continue;
      if (w.step === null && w.gloss && step >= PER_UNIT) { words.push(w.gloss); continue; }
      ok = false;
      if (w.gloss) words.push(w.gloss);
    }
    return { ok, words: [...new Set(words)] };
  }

  // ---------------- building a lesson ----------------
  function stepInfo(step) {
    const u = Math.floor(step / PER_UNIT), k = step % PER_UNIT;
    const unit = UNITS[u];
    const test = k === PER_UNIT - 1;
    return { unit: u, index: k, test, def: unit, name: test ? unit.name + " test" : unit.lessons[k].name, slots: test ? unit.test : unit.lessons[k].t };
  }
  // Which question types a game can offer (decided on a few real deals, cached per game).
  const typeCache = new Map();
  function typesFor(id) {
    if (typeCache.has(id)) return typeCache.get(id);
    const { L, D } = deps();
    const ok = new Set(["basic"]);
    if (plainGame(id) && (L.exercises[id] || []).length) ok.add("ex");
    if (pageExamples(id, 2).length) ok.add("page");
    if (D && (D.forGame(id) || []).length) ok.add("drill");
    const ps = positions(id, hash(id) % 100000);
    const r = rng(7);
    for (const pos of ps) {
      if (!ok.has("legal") && qLegal(id, pos, r)) ok.add("legal");
      if (!ok.has("notlegal") && qNotLegal(id, pos)) ok.add("notlegal");
      if (!ok.has("count") && qCount(id, pos, r)) ok.add("count");
      if (!ok.has("best2") && qBest(id, pos, r, 2)) ok.add("best2");
      if (!ok.has("best3") && qBest(id, pos, r, 3)) ok.add("best3");
    }
    typeCache.set(id, ok);
    return ok;
  }
  function resolveType(id, want) {
    const ok = typesFor(id);
    if (want.startsWith("read")) return want;
    if (ok.has(want)) return want;
    for (const f of FALLBACK[want] || []) if (ok.has(f)) return f;
    return "basic";
  }
  // Questions for one step of the path. `attempt` changes the deals, so a retry is not the same lesson again.
  function build(id, step, attempt = 0) {
    const info = stepInfo(step);
    const { L, D } = deps();
    const seed = (hash(id + ":" + step) + attempt * 104729) >>> 0;
    const r = rng(seed);
    const out = [];
    const used = new Set();
    const ps = positions(id, seed % 1000000);
    let pi = Math.floor(r() * Math.max(1, ps.length));
    let exN = step * 2 + attempt, drN = step + attempt * 3, bN = Math.floor(r() * 7), pN = Math.floor(r() * 7);
    const kinds = basicKinds(id);
    const fromPositions = (fn) => {
      for (let k = 0; k < ps.length; k++) {
        const pos = ps[(pi + k) % ps.length];
        const key = pos.t + ":" + pos.s.rev + ":" + (pos.s.h && pos.s.h[0] ? pos.s.h[0].length : 0) + ":" + fn.name;
        if (used.has(key)) continue;
        const q = fn(pos);
        if (q && fits(q)) { used.add(key); pi = (pi + k + 3) % ps.length; return q; }
      }
      return null;
    };
    const seenX = new Set();
    const once = (q) => { if (!q) return null; const k = q.x ? "x:" + q.x.title : q.d ? "d:" + q.d.id : null; if (k && seenX.has(k)) return null; if (k) seenX.add(k); return q; };
    // strict: only questions whose game words are already taught (see vet); the second pass takes any.
    let strict = true;
    const fits = (q) => !strict || vet(id, q, step).ok;
    const seen = (q) => { const k = q.x ? "x:" + q.x.title : q.d ? "d:" + q.d.id : null; return !!k && seenX.has(k); };
    const make = (type) => {
      if (type.startsWith("read")) return readPage(id, Number(type.slice(4)));
      if (type === "basic") { for (let k = 0; k < kinds.length * 2; k++) { const q = qBasic(id, kinds[bN++ % kinds.length], seed + bN, r); const key = q && "b:" + q.prompt + JSON.stringify((q.cards || []).concat(...(q.groups || []).map((g) => g.cards)).map((c) => c.id)); if (q && !used.has(key) && fits(q)) { used.add(key); return q; } } return null; }
      if (type === "ex") { const n = (L.exercises[id] || []).length; for (let k = 0; k < n; k++) { const q = qExercise(id, exN + k); if (q && !seen(q) && fits(q)) { exN += k + 1; return once(q); } } return null; }
      if (type === "drill") { const n = D ? (D.forGame(id) || []).length : 0; for (let k = 0; k < n; k++) { const q = qDrill(id, drN + k); if (q && !seen(q) && fits(q)) { drN += k + 1; return once(q); } } return null; }
      if (type === "page") { for (let k = 0; k < 4; k++) { const q = qPage(id, step, pN++, r); const key = q && "p:" + q.options[q.good]; if (q && !used.has(key) && fits(q)) { used.add(key); return q; } } return null; }
      if (type === "legal") return fromPositions(function legal(p) { return qLegal(id, p, r); });
      if (type === "notlegal") return fromPositions(function notlegal(p) { return qNotLegal(id, p); });
      if (type === "count") return fromPositions(function count(p) { return qCount(id, p, r); });
      if (type === "best2") return fromPositions(function best2(p) { return qBest(id, p, r, 2); });
      if (type === "best3") return fromPositions(function best3(p) { return qBest(id, p, r, 3); });
      return null;
    };
    for (const slot of info.slots) {
      const first = resolveType(id, slot);
      let chain = [first, ...(first.startsWith("read") ? [] : (FALLBACK[first] || []).filter((f) => typesFor(id).has(f))), "basic"];
      // Moves come on the "On your turn" page (step 2), so the first two lessons ask only about the cards.
      if (info.unit === 0) chain = chain.filter((t) => t.startsWith("read") || (BEGINNER_TYPES.includes(t) && (t !== "legal" || step >= 2)));
      let q = null;
      strict = true;
      for (const type of chain) { q = make(type); if (q) break; }
      if (!q) { strict = false; for (const type of info.unit === 0 ? ["basic"] : chain) { q = make(type); if (q) break; } }
      if (q) {
        q.slot = slot;
        if (q.kind !== "read") { const w = vet(id, q, step).words; if (w.length) q.words = w; }
        out.push(q);
      }
    }
    return { id, step, test: info.test, unit: info.unit, name: info.name, hearts: info.test ? info.def.hearts : 0, questions: out };
  }

  // ---------------- answers ----------------
  // Returns true when answer `i` (option index, or a card id for card questions) is right.
  function check(q, i) {
    const { L } = deps();
    if (q.kind === "cards" || q.kind === "hand") return q.good.includes(i);
    if (q.kind === "choice" || q.kind === "actions") return i === q.good;
    if (q.kind === "lesson") {
      const x = q.x;
      if (x.solitaire) return i === x.good;
      try { return L.checkLesson(q.game, x, i, clone(q.state)); } catch (_) { return false; }
    }
    if (q.kind === "drill") {
      const d = q.d;
      if (d.kind) return i === q.good;
      try { return L.checkLesson(d.game, d, i, clone(q.state)); } catch (_) { return false; }
    }
    return true;
  }

  // What Max says after an answer: {ok, lines}. Card answers are card ids, the rest option indexes.
  function feedback(q, i) {
    const { E, L, D, H } = deps();
    const ok = check(q, i);
    const flat = (...a) => a.flat(3).filter((x) => typeof x === "string" && x.trim());
    if (q.kind === "hand") {
      const v = E.view(q.state, 0);
      if (q.type === "legal" && ok) {
        const acts = (v.legal || []).filter((a) => a.id === i && CARD_ACTIONS.includes(a.type));
        let rec = null;
        try { rec = H.recommend(q.game, v); } catch (_) {}
        const a = acts.find((x) => sameAction(x, rec)) || acts[0];
        return { ok, lines: flat(q.right, a ? whyText(q.game, v, a) : "") };
      }
      return { ok, lines: flat(ok ? q.right : q.wrong, ok ? q.after : "") };
    }
    if (q.kind === "actions") return { ok, lines: flat(ok ? q.right : q.wrong[i] || "Max has a better move here.", q.after) };
    if (q.kind === "cards" || q.kind === "choice") return { ok, lines: flat(ok ? q.right : q.wrong, q.after || "") };
    if (q.kind === "lesson") {
      const x = q.x;
      if (ok) return { ok, lines: flat("Yes! That's right.", x.explain) };
      let legal = true;
      if (!x.solitaire) { try { legal = !!L.legalOption(clone(q.state), x.options[i]); } catch (_) { legal = false; } }
      return { ok, lines: flat(x.solitaire ? "Not quite." : legal ? "That move is allowed, but it does not solve this challenge." : "That move is not allowed here.", x.explain) };
    }
    if (q.kind === "drill") {
      const d = q.d;
      if (ok) return { ok, lines: flat("Yes! That's right.", d.explain) };
      let legal = true;
      if (!d.kind) { try { legal = !!L.legalOption(clone(q.state), d.options[i]); } catch (_) { legal = false; } }
      return { ok, lines: flat(legal ? "That move is allowed, but it is not the best choice here." : "That move is not allowed here.", d.explain) };
    }
    return { ok, lines: [] };
  }

  // ---------------- progress (cu-profile.learn) ----------------
  const DATE = /^\d{4}-\d{2}-\d{2}$/;
  const dayId = (t) => new Date(t).toISOString().slice(0, 10);
  function addDays(d, n) { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
  function normalize(x) {
    const o = x && typeof x === "object" ? x : {};
    const out = { v: 1, g: {}, days: {}, old: Number.isSafeInteger(o.old) && o.old > 0 ? o.old : 0, goal: GOALS.includes(o.goal) ? o.goal : 20 };
    if (o.g && typeof o.g === "object") for (const [k, s] of Object.entries(o.g)) if (/^[a-z0-9-]{1,24}$/.test(k) && typeof s === "string" && /^[0-3]{1,40}$/.test(s)) out.g[k] = s.slice(0, STEPS);
    if (o.days && typeof o.days === "object") for (const [d, n] of Object.entries(o.days)) if (DATE.test(d) && Number.isSafeInteger(n) && n > 0 && n < 100000) out.days[d] = n;
    if (typeof o.last === "string" && /^[a-z0-9-]{1,24}$/.test(o.last)) out.last = o.last;
    return out;
  }
  function trim(o, today) {
    const cut = addDays(today, -KEEP_DAYS);
    for (const d of Object.keys(o.days)) if (d < cut) { o.old += o.days[d]; delete o.days[d]; }
    return o;
  }
  function read() {
    try { const p = JSON.parse(root.localStorage.getItem(KEY) || "{}"); return normalize(p.learn); } catch (_) { return normalize(null); }
  }
  function write(o) {
    let p = {};
    try { p = JSON.parse(root.localStorage.getItem(KEY) || "{}") || {}; } catch (_) { p = {}; }
    p.learn = normalize(o);
    root.localStorage.setItem(KEY, JSON.stringify(p));
    try { root.dispatchEvent && root.dispatchEvent(new root.CustomEvent("cu-learn-changed")); } catch (_) {}
    return p.learn;
  }
  const starsOf = (o, id) => { const s = (o.g[id] || "").padEnd(STEPS, "0"); return [...s].map(Number); };
  function unlocked(o, id) { const st = starsOf(o, id); const i = st.findIndex((x) => !x); return i < 0 ? STEPS : i; }
  function totalXp(o) { return o.old + Object.values(o.days).reduce((a, b) => a + b, 0); }
  function todayXp(o, now = Date.now()) { return o.days[dayId(now)] || 0; }
  function streak(o, now = Date.now()) {
    let d = dayId(now);
    if (!o.days[d]) d = addDays(d, -1);
    let n = 0;
    while (o.days[d]) { n++; d = addDays(d, -1); }
    return n;
  }
  function starsFor(mistakes) { return mistakes === 0 ? 3 : mistakes <= 2 ? 2 : 1; }
  // Records a finished step. Returns {xp, stars, before}. Passing a test (or a jump test) also fills the
  // steps before it with at least one star, so a player who already knows a game can skip ahead.
  function finish(id, step, mistakes, now = Date.now()) {
    const o = read();
    const st = starsOf(o, id);
    const info = stepInfo(step);
    const stars = starsFor(mistakes);
    const before = st[step];
    st[step] = Math.max(st[step], stars);
    if (info.test) for (let k = 0; k < step; k++) if (!st[k]) st[k] = 1;
    o.g[id] = st.join("").replace(/0+$/, "") || "0";
    const xp = (info.test ? XP.test : XP.lesson) + (mistakes === 0 ? XP.perfect : 0);
    const d = dayId(now);
    o.days[d] = (o.days[d] || 0) + xp;
    o.last = id;
    trim(o, d);
    write(o);
    return { xp, stars, before };
  }
  function setGoal(n) { const o = read(); if (GOALS.includes(n)) { o.goal = n; write(o); } return o.goal; }
  function setLast(id) { const o = read(); if (o.last !== id) { o.last = id; write(o); } }
  // Three-way merge for cloud-sync (b = last synced, l = local, r = remote). Never loses stars or XP.
  function merge(b, l, r) {
    const B = normalize(b), Lc = normalize(l), R = normalize(r);
    const m = normalize(R);
    const ids = new Set([...Object.keys(Lc.g), ...Object.keys(R.g)]);
    for (const k of ids) {
      const a = (Lc.g[k] || "").padEnd(STEPS, "0"), c = (R.g[k] || "").padEnd(STEPS, "0");
      m.g[k] = [...a].map((x, i) => String(Math.max(+x, +c[i]))).join("").replace(/0+$/, "") || "0";
    }
    for (const [d, n] of Object.entries(Lc.days)) m.days[d] = Math.max(n, m.days[d] || 0);
    m.old = Math.max(Lc.old, R.old);
    if (Lc.goal !== B.goal) m.goal = Lc.goal;
    if (Lc.last && Lc.last !== B.last) m.last = Lc.last;
    return m;
  }

  // ---------------- infinite hearts (7.11.0) ----------------
  // Bought once with coins in the shop money (cu-economy-v1): the perk is kept in the owned list like any
  // purchase, so it is synced and merged with the rest of the save. With it a test never runs out of hearts
  // (mistakes still cost stars).
  const HEARTS_ID = "perk:lesson-hearts", HEARTS_PRICE = 100000;
  const econ = () => (root.CUEconomy && typeof root.CUEconomy.state === "function" && typeof root.CUEconomy.write === "function" ? root.CUEconomy : null);
  function infiniteHearts() {
    try { const E = econ(); return !!E && (E.state().owned || []).includes(HEARTS_ID); } catch (_) { return false; }
  }
  function coins() {
    try { const E = econ(); return E ? Math.max(0, Number(E.state().coins) || 0) : 0; } catch (_) { return 0; }
  }
  function buyHearts() {
    const E = econ();
    if (!E) return { ok: false, reason: "unavailable" };
    const s = E.state();
    if (!Array.isArray(s.owned)) s.owned = [];
    if (s.owned.includes(HEARTS_ID)) return { ok: true, already: true };
    if (!(s.coins >= HEARTS_PRICE)) return { ok: false, reason: "coins", need: HEARTS_PRICE - (Number(s.coins) || 0) };
    s.coins -= HEARTS_PRICE;
    s.owned.push(HEARTS_ID);
    E.write(s);
    return { ok: true };
  }

  root.CUPath = { feedback, UNITS, STEPS, PER_UNIT, GOALS, XP, HAND_NAMES, games, gameName, stepInfo, typesFor, build, check, positions, readPage,
    HEARTS_ID, HEARTS_PRICE, infiniteHearts, coins, buyHearts, TERMS, wordsFor, vet, textOf,
    read, write, normalize, merge, finish, setGoal, setLast, starsOf, unlocked, totalXp, todayXp, streak, starsFor, dayId, nameOf, sameAction };
  if (typeof module !== "undefined") module.exports = root.CUPath;
})(typeof window === "undefined" ? globalThis : window);

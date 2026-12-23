/* Card Universe 7.2 — Speed (PartyEngine module, real-time).
   Two players race at the same time, with no turns: any card one rank above or below the top of either center pile
   may be played, ace and king connect (K–A–2). After each card the player draws back up to five from their own pile.
   When neither player can play, both turn a card from the side piles onto the center piles (both must agree: the
   table sends 'flip' for a human automatically). When the side piles run out, the center piles except their top
   cards are shuffled into new side piles. The first player out of cards wins; if nothing can be turned over and
   nobody can play, fewer cards left wins.
   Actions: {type:'play', id, target: 0|1}  {type:'flip'}  and, in turn mode only, {type:'wait'}.
   Turn mode (s.alt, used by Coach Max lessons, drills and the post-match review): players alternate one action at a
   time, so the engine's rollouts can play a race out; the actor plays a card, waits when only the other player can
   play, or turns new cards at once when nobody can. Live matches never use it. */
(function (root) {
  "use strict";
  const ENGINE = () => root.PartyEngine || (typeof require === "function" ? require("../party-engine.js") : null);
  const B = root.CUBots || (typeof require === "function" ? require("./bots.js") : null);
  const HAND = 5,
    STOCK = 20,
    SIDE = 6,
    IDLE_LIMIT = 60;
  const R = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"],
    SU = ["♠", "♥", "♦", "♣"];
  const label = (c) => (c ? c.r + c.s : "");
  const cardOfId = (id) => ({ s: SU[Math.floor(id / 13)], r: R[id % 13], v: id % 13, id });
  const idOf = (code) => SU.indexOf(code.slice(-1)) * 13 + R.indexOf(code.slice(0, -1));
  /* 7.4 custom games: s.rules (custom-rules.js) may set the hand size, the cards in each draw pile and each side pile,
     whether king and ace connect (wrap) and whether a card of the same rank also plays (same). Every entry point below
     sets RU from the state or view it gets, so fits() always follows the rules of the match at hand. */
  let RU = null;
  const use = (x) => (RU = (x && x.rules) || null);
  const rule = (r, k, d) => (r && r[k] != null ? r[k] : d);
  // One rank up or down; ace (v 12) and king (v 11) are neighbours, and so are ace and two (v 0): K–A–2.
  function fits(c, top) {
    if (!c || !top) return false;
    if (RU && RU.same && c.v === top.v) return true;
    const d = Math.abs(c.v - top.v);
    return d === 1 || (d === 12 && !(RU && RU.wrap === false));
  }
  const top = (s, i) => s.center[i][s.center[i].length - 1] || null;
  const left = (s, p) => s.h[p].length + s.piles[p].length;

  function create(n, H, rules) {
    use({ rules });
    const d = H.deck52(),
      stock = rule(rules, "stock", STOCK),
      side = rule(rules, "side", SIDE);
    const s = {
      kind: "speed",
      h: [[], []],
      deck: [],
      discard: [],
      piles: [d.splice(0, stock), d.splice(0, stock)],
      side: [d.splice(0, side), d.splice(0, side)],
      center: [[], []],
      phase: "play",
      actor: -1,
      winners: [],
      reason: "",
      stuck: false,
      ready: [false, false],
      flips: 0,
      idle: 0,
      reshuffles: 0,
      plays: [0, 0],
      lastPile: -1,
      lastCard: null,
      alt: false,
      ai: null,
    };
    if (rules) s.rules = rules;
    for (let p = 0; p < 2; p++) refill(s, p);
    flip(s, H);
    return s;
  }
  function refill(s, p) {
    while (s.h[p].length < rule(s.rules, "hand", HAND) && s.piles[p].length) s.h[p].push(s.piles[p].pop());
  }
  function moves(s, p) {
    const out = [];
    for (const c of s.h[p]) for (let i = 0; i < 2; i++) if (fits(c, top(s, i))) out.push({ type: "play", id: c.id, target: i });
    return out;
  }
  const canMove = (s, p) => s.h[p].some((c) => fits(c, top(s, 0)) || fits(c, top(s, 1)));
  function shuffleIn(a, H) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(H.rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  // Both players turn a card from the side piles onto the center piles at the same moment.
  function flip(s, H) {
    if (!s.side[0].length || !s.side[1].length) {
      const pool = [];
      for (let i = 0; i < 2; i++) {
        const t = s.center[i].pop();
        pool.push(...s.center[i]);
        s.center[i] = t ? [t] : [];
      }
      pool.push(...s.side[0], ...s.side[1]);
      s.side = [[], []];
      shuffleIn(pool, H).forEach((c, i) => s.side[i % 2].push(c));
      s.reshuffles++;
      if (!s.side[0].length || !s.side[1].length) return endRace(s, "blocked");
    }
    for (let i = 0; i < 2; i++) s.center[i].push(s.side[i].pop());
    s.flips++;
    s.ready = [false, false];
    s.lastPile = -1;
    s.lastCard = null; // it may now be face down in a side pile
    check(s);
  }
  function endRace(s, reason) {
    const a = left(s, 0),
      b = left(s, 1);
    s.phase = "end";
    s.actor = -1;
    s.stuck = false;
    s.reason = reason;
    s.winners = a === b ? [] : [a < b ? 0 : 1];
  }
  function check(s) {
    for (let p = 0; p < 2; p++)
      if (!left(s, p)) {
        s.phase = "end";
        s.actor = -1;
        s.stuck = false;
        s.winners = [p];
        s.reason = "out";
        return;
      }
    s.stuck = !canMove(s, 0) && !canMove(s, 1);
    if (s.stuck && ++s.idle > IDLE_LIMIT) endRace(s, "blocked");
  }
  function legal(s, p) {
    if (s.phase !== "play" || !(p === 0 || p === 1)) return [];
    if (s.alt) {
      if (p !== s.actor) return [];
      if (s.stuck) return [{ type: "flip" }];
      const m = moves(s, p);
      return m.length ? m : [{ type: "wait" }];
    }
    if (s.stuck) return s.ready[p] ? [] : [{ type: "flip" }];
    return moves(s, p);
  }
  function valid(s, p, a) {
    if (!a || s.phase !== "play" || !(p === 0 || p === 1)) return false;
    if (s.alt && p !== s.actor) return false;
    if (a.type === "play") {
      if (s.stuck || !(a.target === 0 || a.target === 1)) return false;
      const c = s.h[p].find((x) => x.id === a.id);
      return !!c && fits(c, top(s, a.target)) && Object.keys(a).length === 3;
    }
    if (a.type === "flip") return s.stuck && (s.alt || !s.ready[p]) && Object.keys(a).length === 1;
    if (a.type === "wait") return !!s.alt && !s.stuck && !canMove(s, p) && Object.keys(a).length === 1;
    return false;
  }
  function apply(s, p, a, H) {
    if (a.type === "play") {
      const i = s.h[p].findIndex((c) => c.id === a.id),
        c = s.h[p].splice(i, 1)[0];
      s.center[a.target].push(c);
      s.plays[p]++;
      s.idle = 0;
      s.lastPile = a.target;
      s.lastCard = c;
      refill(s, p);
      check(s);
    } else if (a.type === "flip") {
      s.ready[p] = true;
      if (s.alt || (s.ready[0] && s.ready[1])) flip(s, H);
    }
    if (s.alt && s.phase === "play") s.actor = 1 - p;
  }
  // Real-time: a move sent against an older state still counts if it is legal now (the card still fits).
  function stale(s, p, a) {
    return valid(s, p, a);
  }
  function view(s, p) {
    const o = 1 - p;
    return {
      draw: s.piles[p] ? s.piles[p].length : 0,
      oppHand: s.h[o] ? s.h[o].length : 0,
      oppDraw: s.piles[o] ? s.piles[o].length : 0,
      left: [left(s, 0), left(s, 1)],
      side: s.side.map((x) => x.length),
      center: s.center.map((x) => x.slice(-3)),
      centerCount: s.center.map((x) => x.length),
      tops: [top(s, 0), top(s, 1)],
      stuck: s.stuck,
      ready: s.ready.slice(),
      flips: s.flips,
      reshuffles: s.reshuffles,
      plays: s.plays.slice(),
      lastPile: s.lastPile,
      lastCard: s.lastCard,
      alt: !!s.alt,
    };
  }

  /* ---------- bots ---------- */
  // Longest run of own cards that can follow on the two piles (small depth-first search, at most five cards).
  function chain(hand, tops, depth = 0) {
    if (depth >= 5) return 0;
    let best = 0;
    for (let k = 0; k < hand.length; k++)
      for (let i = 0; i < 2; i++)
        if (fits(hand[k], tops[i])) {
          const t = tops.slice();
          t[i] = hand[k];
          const r = 1 + chain(hand.slice(0, k).concat(hand.slice(k + 1)), t, depth + 1);
          if (r > best) best = r;
          if (best >= hand.length) return best;
        }
    return best;
  }
  // Value of a play from what the player can see: the chain it opens and how many cards fit right after it.
  function rate(hand, tops, a) {
    const c = hand.find((x) => x.id === a.id),
      rest = hand.filter((x) => x.id !== a.id),
      t = tops.slice();
    t[a.target] = c;
    let follow = 0;
    for (const k of rest) if (fits(k, t[0]) || fits(k, t[1])) follow++;
    return chain(rest, t) + follow * 0.5;
  }
  // The expert also counts the opponent's spots the play takes away (it reads the table, not their hand: a card
  // next to the opponent's last plays is a likely spot).
  function bot(s, p, legalMoves, H) {
    if (legalMoves[0].type !== "play") return legalMoves[0];
    const cfg = B.config(s, p),
      rand = H.rand,
      hand = s.h[p],
      tops = [top(s, 0), top(s, 1)];
    if (cfg.level === "rollout") {
      let best = legalMoves[0],
        bv = -1;
      for (const a of legalMoves) {
        const v = rate(hand, tops, a);
        if (v > bv) (bv = v), (best = a);
      }
      return best;
    }
    const score = (a) => {
      let v = cfg.level === "casual" ? 0 : rate(hand, tops, a);
      if (cfg.level === "expert") {
        // Keep the pile the opponent just used busy: playing there cuts their run short.
        if (s.lastPile === a.target && s.lastCard && s.center[a.target].length) v += 0.4 + cfg.bluff * 0.5;
        // Prefer emptying cards that fit nowhere else later (an ace or king is easier to place than a middle card).
        const c = hand.find((x) => x.id === a.id);
        if (c && (c.v === 11 || c.v === 12 || c.v === 0)) v -= 0.1;
      }
      // Bold players take the longer chain, cautious ones keep options (both piles playable).
      if (cfg.risk > 0) v += cfg.risk * 0.2 * chain(hand.filter((x) => x.id !== a.id), tops.map((t, i) => (i === a.target ? hand.find((x) => x.id === a.id) : t)));
      return v + rand() * 0.05;
    };
    return B.choose(legalMoves, score, cfg, rand);
  }

  /* ---------- Coach Max ---------- */
  const cardIn = (v, id) => (v.hand || []).find((c) => c.id === id) || null;
  function recommend(v) {
    const L = (v && v.legal) || [];
    if (!L.length) return null;
    if (L[0].type !== "play") return L[0];
    let best = L[0],
      bv = -1;
    for (const a of L) {
      const x = rate(v.hand || [], v.tops || [], a);
      if (x > bv + 1e-9) (bv = x), (best = a);
    }
    return best;
  }
  const pileName = (v, i) => (i === 0 ? "the left pile" : "the right pile") + (v.tops && v.tops[i] ? " (" + label(v.tops[i]) + ")" : "");
  function why(v, a) {
    if (!a) return "";
    if (a.type === "flip") return "Nobody can play, so turn new cards onto the middle piles.";
    if (a.type === "wait") return "None of your cards fits. Wait for a new card on the piles.";
    const c = cardIn(v, a.id);
    const t = (v.tops || []).slice();
    t[a.target] = c;
    const rest = (v.hand || []).filter((x) => x.id !== a.id);
    const n = chain(rest, t);
    return "Play the " + label(c) + " on " + pileName(v, a.target) + "." + (n === 1 ? " Then 1 more card follows from your hand." : n ? " Then " + n + " more cards follow from your hand." : "");
  }
  function nudge(v) {
    if (v.stuck) return "Nobody can play: turn new cards.";
    return "Look for a card one higher or one lower than a top card. Ace and King go together. Pick the one that lets your next card follow.";
  }
  function judge(v, a) {
    const rec = recommend(v);
    if (!rec || !a || a.type !== "play" || rec.type !== "play" || (rec.id === a.id && rec.target === a.target)) return null;
    const hand = v.hand || [],
      tops = v.tops || [];
    const mine = rate(hand, tops, a),
      best = rate(hand, tops, rec);
    if (best - mine < 1) return null;
    return "The " + label(cardIn(v, rec.id)) + " on " + pileName(v, rec.target) + " lets more of your cards follow.";
  }
  // Positions: spec {seed, hand:[codes], tops:[code, code], opp:[codes], draw, oppHand, oppDraw, side}
  function position(spec) {
    return () => {
      const E = ENGINE();
      const s = E.create("speed", 2, spec.seed || 2026);
      const pool = [];
      for (let id = 0; id < 52; id++) pool.push(cardOfId(id));
      const pick = (code) => {
        const i = pool.findIndex((c) => c.id === idOf(code));
        if (i < 0) throw Error("Speed position: card unavailable " + code);
        return pool.splice(i, 1)[0];
      };
      const hand = spec.hand.map(pick),
        tops = spec.tops.map(pick),
        fixedOpp = (spec.opp || []).map(pick);
      const r = B.rng(spec.seed || 2026);
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      const take = (k) => pool.splice(0, Math.max(0, Math.min(k, pool.length)));
      const draw = take(spec.draw ?? 10),
        oppHand = fixedOpp.concat(take((spec.oppHand ?? 5) - fixedOpp.length)),
        oppDraw = take(spec.oppDraw ?? 10),
        sideN = spec.side ?? 4,
        side = [take(sideN), take(sideN)];
      Object.assign(s, {
        h: [hand, oppHand],
        piles: [draw, oppDraw],
        side,
        center: [pool.splice(0, 2).concat([tops[0]]), pool.splice(0, 2).concat([tops[1]])],
        phase: "play",
        winners: [],
        reason: "",
        ready: [false, false],
        idle: 0,
        flips: 1,
        reshuffles: 0,
        plays: [0, 0],
        lastPile: -1,
        lastCard: null,
        rev: 0,
        last: "",
        lastPlayer: -1,
        alt: true,
        actor: 0,
      });
      check(s);
      return s;
    };
  }
  const TOPICS = [
    "Speed is a race! Be the first to get rid of all your cards.\nThere are no turns. Both players play at the same time, as fast as they can.",
    "You hold 5 cards in your hand.\nEvery time you play a card, take a new one from your own pile, so you have 5 again.\nIn the middle there are two piles. You can play on either one.",
    "You can play a card that is one number higher or one number lower than a middle card. The suit does not matter.\nAce and King go together: K, A, 2.\nIf nobody can play, both players turn over new cards onto the middle piles.",
    "Before you play, look one card ahead.\nPick the card that lets another card from your hand follow, like 6, then 7, then 8.",
  ];
  const GOAL_TEXT = "Be the first to get rid of all your cards. Play fast, and pick cards that let your next card follow.";
  const EXAMPLES = {
    2: [
      { label: "On a 5 you can play a 4 or a 6", cards: ["4♥", "5♣", "6♠"] },
      { label: "Ace and King go together", cards: ["K♠", "A♦", "2♣"] },
    ],
  };
  function lessons(K) {
    const { q, option } = K;
    const C = (x) => ({ r: x.slice(0, -1), s: x.slice(-1) });
    const on = (labelText, code, target) => option(labelText, "play", C(code), { target });
    return [
      q(
        "One up or one down",
        "The middle cards are 5♣ and J♦. You have 6♥ 7♠ 8♦ Q♣ 2♠. Which play lets the most cards follow?",
        "Put 6♥ on 5♣. Then 7♠ and 8♦ can follow on the same pile, and Q♣ still fits on J♦. If you play Q♣ first, fewer cards can follow.",
        position({ seed: 61, hand: ["6♥", "7♠", "8♦", "Q♣", "2♠"], tops: ["5♣", "J♦"] }),
        [on("Q♣ → J♦", "Q♣", 1), on("6♥ → 5♣", "6♥", 0)],
        1,
      ),
      q(
        "Ace and King go together",
        "The middle cards are K♠ and 9♥. You have A♦ 4♣ 4♥ 8♣ 2♠. Which play is best?",
        "An Ace can go on a King (K, A, 2). Then your 2♠ can follow on the Ace, and 8♣ still fits on 9♥.",
        position({ seed: 62, hand: ["A♦", "4♣", "4♥", "8♣", "2♠"], tops: ["K♠", "9♥"] }),
        [on("8♣ → 9♥", "8♣", 1), on("A♦ → K♠", "A♦", 0)],
        1,
      ),
      q(
        "Keep both piles working",
        "The middle cards are 4♠ and 10♦. You have 5♥ 3♣ J♠ Q♦ 6♣. Which play is best?",
        "Put J♠ on 10♦, and Q♦ can follow there. 5♥ or 3♣ still fit on 4♠. Every card in your hand can still be played.",
        position({ seed: 63, hand: ["5♥", "3♣", "J♠", "Q♦", "6♣"], tops: ["4♠", "10♦"] }),
        [on("3♣ → 4♠", "3♣", 0), on("5♥ → 4♠", "5♥", 0), on("J♠ → 10♦", "J♠", 1)],
        2,
      ),
      q(
        "Pick the pile",
        "The middle cards are 6♠ and 8♥. You have 7♦ 9♣ 10♠ 2♣ 2♥. Which play is best?",
        "Put 9♣ on 8♥, and 10♠ can follow. 7♦ still fits on 6♠. If you put 7♦ on 8♥, the 9♣ and 10♠ have nowhere to go.",
        position({ seed: 64, hand: ["7♦", "9♣", "10♠", "2♣", "2♥"], tops: ["6♠", "8♥"] }),
        [on("7♦ → 8♥", "7♦", 1), on("7♦ → 6♠", "7♦", 0), on("9♣ → 8♥", "9♣", 1)],
        2,
      ),
    ].map((x) => Object.assign(x, { tag: "speed-chains" }));
  }
  // Drills: the last cards of a race; the wrong play leaves you stuck while the opponent keeps going.
  function drills(K) {
    const { option } = K;
    const C = (x) => ({ r: x.slice(0, -1), s: x.slice(-1) });
    const on = (labelText, code, target) => option(labelText, "play", C(code), { target });
    return [
      {
        id: "dr-sc-speed1",
        tag: "speed-chains",
        game: "speed",
        ask: "Your last three cards: 6♥ 4♣ 3♠. Max has two cards left. The middle cards are 5♣ and 2♦. Which play wins the race?",
        explain: "Put 6♥ on 5♣. Then 3♠ goes on 2♦, and 4♣ goes on 3♠: all three are gone! If you put 4♣ on 5♣ first, the 6♥ has nowhere to go.",
        build: position({ seed: 71, hand: ["6♥", "4♣", "3♠"], tops: ["5♣", "2♦"], opp: ["9♣", "10♥"], draw: 0, oppHand: 2, oppDraw: 0 }),
        options: [on("4♣ → 5♣", "4♣", 0), on("6♥ → 5♣", "6♥", 0)],
        good: 1,
        check: "rollout",
      },
      {
        id: "dr-sc-speed2",
        tag: "speed-chains",
        game: "speed",
        ask: "Your last two cards: 7♦ 9♣. Max has two cards left. The middle cards are 6♠ and 8♥. Where does 7♦ go?",
        explain: "Put 7♦ on 6♠, so 8♥ stays open for your 9♣. If you put it on 8♥, the 9 has no place, and Max can finish first.",
        build: position({ seed: 72, hand: ["7♦", "9♣"], tops: ["6♠", "8♥"], opp: ["5♣", "4♥"], draw: 0, oppHand: 2, oppDraw: 0 }),
        options: [on("7♦ → 8♥", "7♦", 1), on("7♦ → 6♠", "7♦", 0)],
        good: 1,
        check: "rollout",
      },
    ];
  }
  // Post-match review: the race is played out in turn mode by the rollout bots.
  const analyzer = {
    memory: false,
    public: ["center"],
    maxSamples: 12,
    scrub(s, seat) {
      s.alt = true;
      s.ready = [false, false];
      s.actor = seat >= 0 ? seat : 0;
      s.ai = [{ level: "rollout" }, { level: "rollout" }];
    },
    score(s, seat) {
      if (s.phase === "end") return s.winners.includes(seat) ? 1 : s.winners.length ? 0 : 0.5;
      const me = left(s, seat),
        them = left(s, 1 - seat);
      return Math.max(0, Math.min(1, 0.5 + (them - me) / 40));
    },
    tag: () => "speed-chains",
  };
  function practiceBoard(v, node, K) {
    const m = K.el("div", "coach-metrics");
    K.pill(m, "Your cards left: " + v.left[v.seat]);
    K.pill(m, "Max's cards left: " + v.left[1 - v.seat]);
    node.append(m);
    K.row(node, "Middle piles", (v.tops || []).filter(Boolean));
  }
  function actionLabel(a, v, hide) {
    if (a.type === "flip") return "Turn new cards";
    if (a.type === "wait") return "Wait";
    if (a.type === "play") return hide ? "Play a card" : "Play the " + label(cardIn(v, a.id) || cardOfId(a.id)) + " on the " + (a.target === 0 ? "left" : "right") + " pile";
    return "";
  }
  const coach = {
    seats: 2,
    board: practiceBoard,
    label: actionLabel,
    topics: TOPICS,
    goal: GOAL_TEXT,
    plain: true,
    examples: EXAMPLES,
    prepare(s) {
      s.alt = true;
      s.ready = [false, false];
      s.actor = 0;
    },
    lessons,
    drills,
    recommend,
    why,
    nudge,
    judge,
    position,
  };

  // Entry points set the rules first (see RU above).
  const withRules = (fn) => (x, ...rest) => (use(x), fn(x, ...rest));
  for (const k of ["recommend", "why", "nudge", "judge"]) if (typeof coach[k] === "function") coach[k] = withRules(coach[k]);
  const mod = {
    id: "speed",
    name: "Speed",
    nameRu: "Скорость",
    realtime: true,
    compatible: (n) => n === 2,
    create,
    legal: withRules(legal),
    apply: withRules(apply),
    view: withRules(view),
    bot: withRules(bot),
    valid: withRules(valid),
    stale: withRules(stale),
    coach,
    analyzer,
    lib: { fits, chain, rate, label, idOf, cardOfId, moves, left, HAND, STOCK, SIDE },
  };
  root.CUSpeed = mod;
  if (root.CUCoachAnalyzer && root.CUCoachAnalyzer.register) root.CUCoachAnalyzer.register("speed", analyzer);
  const E = ENGINE();
  if (E && E.register && !(E.module && E.module("speed"))) E.register(mod);
  if (typeof module !== "undefined" && module.exports) module.exports = mod;
})(typeof window === "undefined" ? globalThis : window);

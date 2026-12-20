/* Card Universe 7.2 — Euchre, a PartyEngine game module (rules, bots, Coach Max content, review rules).
   Loaded after party-engine.js and party-games/bots.js (browser: games-meta.js loader; Node: party-games/index.js).

   Rules (shown in the rules modal, games-meta.js):
   - 4 players in two partnerships (seats 0+2 and 1+3), 24 cards (9 to A), five each dealt 3-2; the next card of the
     kitty is turned up.
   - Round 1, from the dealer's left: order the dealer to pick up the card (its suit becomes trump) or pass. The dealer
     who picks it up discards one card face down. Round 2: the card is turned down; name any other suit or pass. Stick
     the dealer: the dealer must name a suit when the other three pass.
   - The maker may go alone: the partner sits out. If the dealer's partner goes alone, the dealer does not pick up.
   - Jack of trump (right bower), jack of the same colour (left bower, a trump), then A K Q 10 9 of trump. Follow the
     suit led if you can (the left bower belongs to trump).
   - Makers: 3-4 tricks 1 point, 5 tricks 2, alone 5 tricks 4. Fewer than 3: euchred, defenders 2. Game to 10.

   State: {kind:'euchre', h[4], deck (the kitty, hidden), discard (the dealer's buried card), up, upTaken, turnedDown,
   dealer, actor, phase 'bid1'|'discard'|'bid2'|'play'|'hand'|'end', trump, maker, alone, out, trick:[{p,card}],
   lastTrick:{cards,winner}, played (cards of finished tricks, public), voids[4] (suits a seat showed out of, public),
   tricks[4], score[2], target, hand, history, calls, result, final, handOnly, ai, winners}. */
(function (root) {
  "use strict";
  const req = (f) => (typeof require === "function" ? require(f) : null);
  const B = root.CUBots || req("./bots.js");
  const ENGINE = () => root.PartyEngine || req("../party-engine.js");

  /* ---------- cards ---------- */
  const SU = ["♠", "♥", "♦", "♣"];
  const SAME = { "♠": "♣", "♣": "♠", "♥": "♦", "♦": "♥" };
  const SUIT_NAME = { "♠": "spades", "♥": "hearts", "♦": "diamonds", "♣": "clubs" };
  const RANKS = ["9", "10", "J", "Q", "K", "A"];
  const ri = (c) => c.v - 7; // 9 → 0 … A → 5 (party-engine deck52 values)
  const label = (c) => (c ? c.r + c.s : "?");
  const team = (p) => p % 2;
  const partner = (p) => (p + 2) % 4;
  const suitOf = (c, t) => (t && c.r === "J" && c.s === SAME[t] ? t : c.s);
  const isTrump = (c, t) => !!t && suitOf(c, t) === t;
  // Strength inside the card's effective suit: right bower 20, left bower 19, then A K Q 10 9 (5..0).
  const power = (c, t) => (t && c.r === "J" ? (c.s === t ? 20 : c.s === SAME[t] ? 19 : ri(c)) : ri(c));
  function beats(a, b, led, t) {
    const ta = isTrump(a, t),
      tb = isTrump(b, t);
    if (ta !== tb) return ta;
    if (ta) return power(a, t) > power(b, t);
    const sa = suitOf(a, t),
      sb = suitOf(b, t);
    if (sa !== sb) return sa === led;
    return power(a, t) > power(b, t);
  }
  function winnerOf(trick, t) {
    const led = suitOf(trick[0].card, t);
    let best = trick[0];
    for (const x of trick.slice(1)) if (beats(x.card, best.card, led, t)) best = x;
    return best.p;
  }
  const byHand = (t) => (a, b) => {
    const order = t ? [t, ...SU.filter((s) => s !== t)] : SU;
    return order.indexOf(t ? suitOf(a, t) : a.s) - order.indexOf(t ? suitOf(b, t) : b.s) || power(b, t) - power(a, t);
  };
  const allCards = () => SU.flatMap((s, i) => RANKS.map((r, k) => ({ s, r, v: k + 7, id: i * 13 + k + 7 })));

  /* ---------- rules ---------- */
  function finish(s, winners, reason) {
    s.phase = "end";
    s.winners = winners;
    s.reason = reason;
    s.actor = -1;
  }
  function seatAfter(s, p) {
    for (let i = 0; i < 4; i++) {
      p = (p + 1) % 4;
      if (p !== s.out) return p;
    }
    return p;
  }
  function deal(s, H) {
    s.hand++;
    const d = H.deck52().filter((c) => c.v >= 7);
    s.h = [[], [], [], []];
    for (const k of [3, 2]) for (let i = 1; i <= 4; i++) for (let j = 0; j < k; j++) s.h[(s.dealer + i) % 4].push(d.pop());
    s.deck = d;
    s.up = d[d.length - 1];
    s.upTaken = false;
    s.turnedDown = null;
    s.discard = [];
    s.trump = null;
    s.maker = -1;
    s.alone = false;
    s.out = -1;
    s.trick = [];
    s.lastTrick = null;
    s.played = [];
    s.voids = [[], [], [], []];
    s.tricks = [0, 0, 0, 0];
    s.calls = [];
    s.result = null;
    s.phase = "bid1";
    s.actor = (s.dealer + 1) % 4;
  }
  function create(n, H) {
    const s = {
      kind: "euchre",
      h: [[], [], [], []],
      deck: [],
      discard: [],
      actor: 0,
      phase: "bid1",
      winners: [],
      reason: "",
      last: "",
      lastPlayer: -1,
      dealer: Math.floor(H.rand() * 4),
      score: [0, 0],
      target: 10,
      hand: 0,
      history: [],
      final: null,
      handOnly: false,
      ai: null,
    };
    deal(s, H);
    return s;
  }
  function playable(s, p) {
    const h = s.h[p];
    if (!s.trick.length) return h.slice();
    const led = suitOf(s.trick[0].card, s.trump),
      f = h.filter((c) => suitOf(c, s.trump) === led);
    return f.length ? f : h.slice();
  }
  function legal(s, p) {
    if (s.phase === "hand") return [{ type: "next" }];
    if (p !== s.actor) return [];
    if (s.phase === "bid1") return [{ type: "pass" }, { type: "order" }, { type: "alone" }];
    if (s.phase === "discard") return s.h[p].map((c) => ({ type: "discard", id: c.id }));
    if (s.phase === "bid2") {
      const a = p === s.dealer ? [] : [{ type: "pass" }];
      for (const c of SU) if (c !== s.turnedDown) a.push({ type: "call", color: c }, { type: "callAlone", color: c });
      return a;
    }
    if (s.phase === "play") return playable(s, p).map((c) => ({ type: "play", id: c.id }));
    return [];
  }
  function valid(s, p, a) {
    if (!a || typeof a.type !== "string") return false;
    const keys = Object.keys(a).filter((k) => a[k] !== undefined);
    const only = (...k) => keys.length === k.length && k.every((x) => keys.includes(x));
    if (s.phase === "hand") return a.type === "next" && only("type");
    if (p !== s.actor) return false;
    if (s.phase === "bid1") return ["pass", "order", "alone"].includes(a.type) && only("type");
    if (s.phase === "bid2") {
      if (a.type === "pass") return only("type") && p !== s.dealer;
      return (a.type === "call" || a.type === "callAlone") && only("type", "color") && SU.includes(a.color) && a.color !== s.turnedDown;
    }
    const has = (id) => Number.isInteger(id) && s.h[p].some((c) => c.id === id);
    if (s.phase === "discard") return a.type === "discard" && only("type", "id") && has(a.id);
    if (s.phase === "play") return a.type === "play" && only("type", "id") && playable(s, p).some((c) => c.id === a.id);
    return false;
  }
  const takeCard = (s, p, id) => s.h[p].splice(s.h[p].findIndex((c) => c.id === id), 1)[0];
  function makeTrump(s, p, suit, alone) {
    s.trump = suit;
    s.maker = p;
    s.alone = !!alone;
    s.out = alone ? partner(p) : -1;
  }
  function startPlay(s) {
    s.phase = "play";
    s.trick = [];
    s.actor = seatAfter(s, s.dealer);
  }
  function act(s, p, a, H) {
    const t = a.type;
    if (t === "next") return deal(s, H);
    if (s.phase === "bid1") {
      if (t === "pass") {
        s.calls.push({ p, t: "pass", round: 1 });
        if (p === s.dealer) {
          s.phase = "bid2";
          s.turnedDown = s.up.s;
          s.actor = (s.dealer + 1) % 4;
        } else s.actor = (p + 1) % 4;
        return;
      }
      s.calls.push({ p, t: t === "alone" ? "alone" : "order", round: 1, suit: s.up.s });
      makeTrump(s, p, s.up.s, t === "alone");
      if (s.out === s.dealer) return startPlay(s); // the dealer sits out: no exchange
      s.h[s.dealer].push(s.deck.pop());
      s.upTaken = true;
      s.phase = "discard";
      s.actor = s.dealer;
      return;
    }
    if (s.phase === "discard") {
      s.discard.push(takeCard(s, p, a.id));
      return startPlay(s);
    }
    if (s.phase === "bid2") {
      if (t === "pass") {
        s.calls.push({ p, t: "pass", round: 2 });
        s.actor = (p + 1) % 4;
        return;
      }
      s.calls.push({ p, t: t === "callAlone" ? "alone" : "call", round: 2, suit: a.color });
      makeTrump(s, p, a.color, t === "callAlone");
      return startPlay(s);
    }
    if (s.phase === "play") {
      const c = takeCard(s, p, a.id);
      if (s.trick.length) {
        const led = suitOf(s.trick[0].card, s.trump);
        if (suitOf(c, s.trump) !== led && !s.voids[p].includes(led)) s.voids[p].push(led);
      }
      s.trick.push({ p, card: c });
      const need = s.out >= 0 ? 3 : 4;
      if (s.trick.length < need) {
        s.actor = seatAfter(s, p);
        return;
      }
      const w = winnerOf(s.trick, s.trump);
      s.tricks[w]++;
      s.lastTrick = { cards: s.trick, winner: w };
      s.played.push(...s.trick.map((x) => x.card));
      s.trick = [];
      if (s.h.every((h, q) => q === s.out || !h.length)) return scoreHand(s);
      s.actor = w;
    }
  }
  function handPoints(tricksMade, alone) {
    if (tricksMade === 5) return { kind: alone ? "alone-march" : "march", makers: alone ? 4 : 2, defenders: 0 };
    if (tricksMade >= 3) return { kind: "made", makers: 1, defenders: 0 };
    return { kind: "euchred", makers: 0, defenders: 2 };
  }
  function scoreHand(s) {
    const mt = team(s.maker),
      made = s.tricks[s.maker] + s.tricks[partner(s.maker)],
      hp = handPoints(made, s.alone),
      pts = [0, 0];
    pts[mt] = hp.makers;
    pts[1 - mt] = hp.defenders;
    s.score[0] += pts[0];
    s.score[1] += pts[1];
    s.result = { hand: s.hand, kind: hp.kind, maker: s.maker, trump: s.trump, alone: s.alone, makerTricks: made, points: pts, tricks: s.tricks.slice() };
    s.history.push({ hand: s.hand, kind: hp.kind, maker: s.maker, trump: s.trump, alone: s.alone, makerTricks: made, points: pts, score: s.score.slice() });
    const won = pts[0] ? 0 : 1;
    if (s.handOnly) return finish(s, [won, won + 2], hp.kind);
    if (s.score[won] >= s.target || s.hand >= 80) {
      const g = s.score[0] === s.score[1] ? -1 : s.score[0] > s.score[1] ? 0 : 1;
      s.final = { winner: g, score: s.score.slice(), hands: s.hand, shutout: g >= 0 && s.score[1 - g] === 0 };
      return finish(s, g >= 0 ? [g, g + 2] : [], s.score[won] >= s.target ? "game" : "hand limit");
    }
    s.phase = "hand";
    s.actor = -1;
  }
  function apply(s, p, a, H) {
    if (a.type === "next") s.dealer = (s.dealer + 1) % 4;
    act(s, p, a, H);
  }

  /* ---------- what each player sees ---------- */
  function view(s, p) {
    const open = s.phase === "hand" || s.phase === "end";
    return {
      dealer: s.dealer,
      handNo: s.hand,
      up: s.up,
      upTaken: s.upTaken,
      turnedDown: s.turnedDown,
      trump: s.trump,
      maker: s.maker,
      alone: s.alone,
      out: s.out,
      trick: s.trick.slice(),
      lastTrick: s.lastTrick,
      played: s.played.slice(),
      voids: s.voids.map((x) => x.slice()),
      tricks: s.tricks.slice(),
      teamTricks: [s.tricks[0] + s.tricks[2], s.tricks[1] + s.tricks[3]],
      score: s.score.slice(),
      targetScore: s.target,
      calls: s.calls.slice(),
      buried: p === s.dealer ? s.discard.slice() : [],
      result: open ? s.result : null,
      history: s.history.slice(-12),
      stats: statsOf(s),
      final: s.final || null,
    };
  }
  function statsOf(s) {
    const h = s.history;
    return {
      march: [0, 1].map((t) => h.filter((x) => team(x.maker) === t && (x.kind === "march" || x.kind === "alone-march")).length),
      alone: [0, 1, 2, 3].map((p) => h.filter((x) => x.maker === p && x.kind === "alone-march").length),
      euchre: [0, 1].map((t) => h.filter((x) => team(x.maker) !== t && x.kind === "euchred").length),
    };
  }

  /* ---------- bots ---------- */
  // Knowledge a seat may use: from the state (bots) or from a view (Coach Max hints). Never hidden cards.
  function know(s, p) {
    return {
      seat: p,
      phase: s.phase,
      hand: s.h[p].slice(),
      trump: s.trump,
      maker: s.maker,
      alone: s.alone,
      out: s.out,
      dealer: s.dealer,
      up: s.up,
      upTaken: s.upTaken,
      turnedDown: s.turnedDown,
      trick: s.trick.slice(),
      played: s.played.slice(),
      voids: s.voids,
      score: s.score,
      target: s.target,
      buried: p === s.dealer ? s.discard.slice() : [],
      counts: s.h.map((h) => h.length),
    };
  }
  function knowView(v) {
    return {
      seat: v.seat,
      phase: v.phase,
      hand: (v.hand || []).slice(),
      trump: v.trump,
      maker: v.maker,
      alone: v.alone,
      out: v.out,
      dealer: v.dealer,
      up: v.up,
      upTaken: v.upTaken,
      turnedDown: v.turnedDown,
      trick: (v.trick || []).slice(),
      played: (v.played || []).slice(),
      voids: v.voids || [[], [], [], []],
      score: v.score || [0, 0],
      target: v.targetScore || 10,
      buried: v.buried || [],
      counts: v.counts || [5, 5, 5, 5],
    };
  }
  // Hand strength for a trump suit, about three units per expected trick.
  function strength(hand, t) {
    let v = 0,
      trumps = 0;
    const side = new Set();
    for (const c of hand) {
      if (isTrump(c, t)) {
        trumps++;
        const pw = power(c, t);
        v += pw === 20 ? 4.2 : pw === 19 ? 3.2 : [1.6, 1.8, 0, 2.2, 2.6, 3][pw];
      } else {
        side.add(c.s);
        if (c.r === "A") v += 1.4;
        else if (c.r === "K") v += 0.5;
      }
    }
    if (trumps >= 2) v += (3 - side.size) * 0.9;
    if (trumps >= 3) v += 0.8;
    return { v, trumps };
  }
  function bestDiscard(hand, t) {
    const off = hand.filter((c) => !isTrump(c, t));
    if (!off.length) return hand.slice().sort((a, b) => power(a, t) - power(b, t))[0];
    const n = (s) => off.filter((c) => c.s === s).length;
    return off.slice().sort((a, b) => (a.r === "A") - (b.r === "A") || n(a.s) - n(b.s) || ri(a) - ri(b))[0];
  }
  const lowest = (cards, t) =>
    cards.reduce((a, b) => {
      const ta = isTrump(a, t),
        tb = isTrump(b, t);
      if (ta !== tb) return ta ? b : a;
      return power(a, t) <= power(b, t) ? a : b;
    });
  const highest = (cards, t) =>
    cards.reduce((a, b) => {
      const ta = isTrump(a, t),
        tb = isTrump(b, t);
      if (ta !== tb) return ta ? a : b;
      return power(a, t) >= power(b, t) ? a : b;
    });
  // Bidding judgement (normal level). risk: persona (bold > 0 bids lighter, cautious < 0 heavier).
  function bidValue(K, suit) {
    const p = K.seat,
      round1 = K.phase === "bid1",
      mine = p === K.dealer,
      friend = partner(p) === K.dealer;
    let h = K.hand;
    if (round1 && mine) {
      h = h.concat([K.up]);
      const d = bestDiscard(h, suit);
      h = h.filter((c) => c !== d);
    }
    let { v, trumps } = strength(h, suit);
    if (round1) {
      if (friend) v += K.up.r === "J" ? 2.5 : 1;
      else if (!mine) v -= K.up.r === "J" ? 2.5 : 0.8;
    }
    return { v, trumps };
  }
  function bidPlan(K, cfg) {
    const risk = (cfg && cfg.risk) || 0;
    if (K.phase === "bid1") {
      const x = bidValue(K, K.up.s),
        need = (K.seat === K.dealer ? 8.6 : 9.4) - risk * 0.9;
      if (x.v >= need) return x.v >= 15 - risk && x.trumps >= 4 ? { type: "alone" } : { type: "order" };
      return { type: "pass" };
    }
    let best = null;
    for (const suit of SU)
      if (suit !== K.turnedDown) {
        const x = bidValue(K, suit);
        if (!best || x.v > best.v) best = { suit, ...x };
      }
    const stuck = K.seat === K.dealer;
    if (best && (best.v >= 9 - risk * 0.9 || stuck))
      return best.v >= 15 - risk && best.trumps >= 4 ? { type: "callAlone", color: best.suit } : { type: "call", color: best.suit };
    return { type: "pass" };
  }
  // Card play (normal level), from knowledge K. Returns a card.
  function playPlan(K) {
    const t = K.trump,
      p = K.seat,
      hand = K.hand;
    const cards = !K.trick.length
      ? hand.slice()
      : (() => {
          const led = suitOf(K.trick[0].card, t),
            f = hand.filter((c) => suitOf(c, t) === led);
          return f.length ? f : hand.slice();
        })();
    if (cards.length === 1) return cards[0];
    const makers = team(p) === team(K.maker);
    const n = K.out >= 0 ? 3 : 4;
    if (!K.trick.length) {
      const trumps = cards.filter((c) => isTrump(c, t)),
        right = trumps.find((c) => power(c, t) === 20);
      // Highest trump still out: is ours the boss?
      const gone = new Set(K.played.map((c) => c.id));
      const out = allCards().filter((c) => isTrump(c, t) && !gone.has(c.id) && !hand.some((h) => h.id === c.id));
      const boss = trumps.length && (!out.length || power(highest(trumps, t), t) > Math.max(...out.map((c) => power(c, t))));
      if (makers && right && trumps.length >= 2) return right;
      if (makers && p === K.maker && trumps.length >= 3) return highest(trumps, t);
      if (makers && boss && out.length) return highest(trumps, t);
      const aces = cards.filter((c) => !isTrump(c, t) && c.r === "A");
      if (aces.length) return aces[0];
      const off = cards.filter((c) => !isTrump(c, t));
      if (partner(p) === K.maker && trumps.length && !K.alone) return highest(trumps, t); // lead trump to the maker
      // Lead toward a suit partner is void in (they can ruff), else the lowest side card.
      const ruff = off.filter((c) => K.voids[partner(p)].includes(c.s) && !K.voids[partner(p)].includes(t));
      if (ruff.length && !makers) return lowest(ruff, t);
      return lowest(off.length ? off : cards, t);
    }
    const w = winnerOf(K.trick, t),
      win = K.trick.find((x) => x.p === w).card,
      led = suitOf(K.trick[0].card, t),
      last = K.trick.length === n - 1;
    const winners = cards.filter((c) => beats(c, win, led, t));
    if (team(w) === team(p)) {
      const weak = !isTrump(win, t) && win.r !== "A" && !(win.r === "K" && K.played.some((c) => c.s === win.s && c.r === "A"));
      if (!last && weak && winners.length) return lowest(winners, t);
      return lowest(cards, t);
    }
    if (winners.length) {
      if (!last && K.trick.length === 1 && !isTrump(K.trick[0].card, t)) {
        const ace = winners.find((c) => c.r === "A" && !isTrump(c, t));
        if (ace) return ace;
      }
      return lowest(winners, t);
    }
    return lowest(cards, t);
  }
  function policyK(K, cfg) {
    if (K.phase === "bid1" || K.phase === "bid2") return bidPlan(K, cfg);
    if (K.phase === "discard") return { type: "discard", id: bestDiscard(K.hand, K.trump).id };
    if (K.phase === "play") return { type: "play", id: playPlan(K).id };
    return { type: "next" };
  }
  const find = (legal, a) => legal.find((x) => x.type === a.type && x.id === a.id && x.color === a.color) || null;
  // Casual: noisy choices between plausible moves (never illegal).
  function casual(s, p, legal, cfg) {
    const K = know(s, p);
    // Casual bidding is the normal judgement with a wobble, so casual bots sometimes overbid or miss a good hand.
    if (s.phase === "bid1" || s.phase === "bid2") return find(legal, bidPlan(K, { risk: cfg.risk + (cfg.rand() - 0.5) * 2.4 })) || legal[0];
    const plan = policyK(K, cfg);
    const score = (a) => {
      if (find([a], plan)) return 10;
      if (a.type === "play" || a.type === "discard") {
        const c = s.h[p].find((x) => x.id === a.id);
        return a.type === "discard" ? -power(c, s.trump) - (isTrump(c, s.trump) ? 10 : 0) : 5 - power(c, s.trump) * 0.2;
      }
      if (a.type === "alone" || a.type === "callAlone") return -20;
      return a.type === "pass" ? 4 : 2;
    };
    return B.choose(legal, score, cfg, cfg.rand);
  }

  /* ---------- expert: determinised search ---------- */
  const ROLL_H = { rand: Math.random, deck52: () => [] };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  // Deal the cards seat p cannot see to the other seats, honouring the suits they showed out of.
  function sampleWorld(s, p, rand) {
    const w = clone(s);
    const known = new Set([...s.h[p], ...s.played, ...s.trick.map((x) => x.card)].map((c) => c.id));
    if (p === s.dealer) s.discard.forEach((c) => known.add(c.id));
    // The picked-up card stays with the dealer in every world unless it was played.
    const fixedUp = s.upTaken && p !== s.dealer && !known.has(s.up.id) ? s.up : null;
    if (fixedUp) known.add(fixedUp.id);
    if (!s.upTaken && s.turnedDown) known.add(s.up.id);
    const pool = allCards().filter((c) => !known.has(c.id));
    const seats = [0, 1, 2, 3].filter((q) => q !== p);
    const need = {};
    for (const q of seats) need[q] = s.h[q].length - (fixedUp && q === s.dealer ? 1 : 0);
    for (let tries = 0; tries < 30; tries++) {
      const bag = pool.slice();
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      const hands = {};
      let ok = true;
      for (const q of seats.slice().sort((a, b) => s.voids[b].length - s.voids[a].length)) {
        hands[q] = [];
        for (let i = 0; i < bag.length && hands[q].length < need[q]; ) {
          if (tries < 29 && s.trump && s.voids[q].includes(suitOf(bag[i], s.trump))) {
            i++;
            continue;
          }
          hands[q].push(bag.splice(i, 1)[0]);
        }
        if (hands[q].length < need[q]) ok = false;
      }
      if (!ok) continue;
      for (const q of seats) w.h[q] = [...hands[q], ...(fixedUp && q === s.dealer ? [clone(fixedUp)] : [])];
      w.deck = bag;
      break;
    }
    w.handOnly = true;
    w.ai = [0, 1, 2, 3].map(() => ({ level: "rollout" }));
    return w;
  }
  function rolloutMove(w, q) {
    return policyK(know(w, q), { risk: 0 });
  }
  function playout(w, cap = 60) {
    let n = 0;
    while (w.phase !== "end" && w.phase !== "hand" && n++ < cap) act(w, w.actor, rolloutMove(w, w.actor), ROLL_H);
  }
  // Points of the hand for seat p's side minus the other side (euchre scale: -4..4).
  function margin(w, p) {
    const r = w.result;
    if (!r) return 0;
    return r.points[team(p)] - r.points[1 - team(p)];
  }
  function expertPlay(s, p, legal, cfg, H) {
    const cands = legal.filter((a) => a.type === "play");
    if (cands.length <= 1) return cands[0] || legal[0];
    const r = B.search({
      cands,
      worlds: 40,
      min: 8,
      budget: 45,
      rand: H.rand,
      sample: (rand) => sampleWorld(s, p, rand),
      clone,
      value: (w, a) => {
        act(w, p, a, ROLL_H);
        playout(w);
        // Tricks matter beyond the final points (a third trick, a march), so add a small trick bonus.
        const mine = w.tricks[p] + w.tricks[partner(p)];
        return margin(w, p) + mine * 0.3;
      },
    });
    return r.best;
  }
  // Bidding: every option, passing included, is played out on the same sampled deals; after a pass the other seats
  // bid with the normal judgement, so the value of passing is what really happens next, not zero.
  function expertBid(s, p, legal, cfg, H) {
    const K = know(s, p),
      normal = bidPlan(K, cfg);
    const cands = legal.filter((a) => a.type === "pass" || a.type === "order" || a.type === "call");
    if (normal.type === "alone" || normal.type === "callAlone") cands.push(find(legal, normal));
    const r = B.search({
      cands,
      worlds: 32,
      min: 10,
      budget: 60,
      rand: H.rand,
      sample: (rand) => sampleWorld(s, p, rand),
      clone,
      value: (w, a) => {
        act(w, p, a, ROLL_H);
        playout(w, 80);
        return margin(w, p);
      },
    });
    // Persona: a bold bot takes a close call, a cautious one passes it.
    const passI = cands.findIndex((a) => a.type === "pass");
    if (passI >= 0 && r.index !== passI && r.scores[r.index] - r.scores[passI] < -0.3 * cfg.risk) return cands[passI];
    return r.best;
  }
  function bot(s, p, legal, H) {
    if (s.phase === "hand" || !(p >= 0 && p < 4)) return legal.find((a) => a.type === "next") || legal[0];
    const cfg = B.config(s, p);
    cfg.rand = H.rand;
    if (cfg.level === "rollout") return find(legal, rolloutMove(s, p)) || legal[0];
    if (cfg.level === "casual") return casual(s, p, legal, cfg);
    if (cfg.level === "expert") {
      if (s.phase === "play") return expertPlay(s, p, legal, cfg, H);
      if ((s.phase === "bid1" || s.phase === "bid2")) return find(legal, expertBid(s, p, legal, cfg, H)) || legal[0];
    }
    return find(legal, policyK(know(s, p), cfg)) || legal[0];
  }

  /* ---------- Coach Max ---------- */
  function recommendView(v) {
    const legal = (v && v.legal) || [];
    if (!legal.length) return null;
    if (v.phase === "hand") return legal[0];
    return find(legal, policyK(knowView(v), { risk: 0 })) || legal[0];
  }
  const cardIn = (v, id) => (v.hand || []).find((c) => c.id === id) || null;
  const suitWord = (x) => SUIT_NAME[x] || x;
  function why(v, a) {
    if (!a) return "";
    const K = knowView(v),
      c = a.id !== undefined ? cardIn(v, a.id) : null;
    switch (a.type) {
      case "order": {
        const x = bidValue(K, v.up.s);
        return (v.dealer === v.seat ? "Pick up the " : "Order up the ") + label(v.up) + ". With " + v.up.s + " as trump you hold " + x.trumps + " trump cards, enough to expect three tricks with your partner.";
      }
      case "alone":
        return "Go alone: with " + v.up.s + " as trump your hand can take all five tricks without help, which scores 4 points.";
      case "pass":
        return v.phase === "bid1"
          ? "Pass. With " + v.up.s + " as trump your hand is too weak to be sure of three tricks."
          : "Pass. None of the remaining suits gives you enough trump cards.";
      case "call":
      case "callAlone":
        return "Name " + a.color + " as trump. You hold the most strength in " + suitWord(a.color) + ", especially the jacks, which become the two best cards.";
      case "discard":
        return "Discard the " + label(c) + ". It is your weakest card, and giving up a short suit lets you trump that suit later.";
      case "play": {
        if (!v.trick.length) {
          if (isTrump(c, v.trump)) return "Lead the " + label(c) + ". Leading trump pulls the opponents' trumps out so your other winners are safe.";
          if (c.r === "A") return "Lead the " + label(c) + ". An ace of a side suit usually wins the trick at once.";
          return "Lead the " + label(c) + ", a low card. Keep your strong cards for later tricks.";
        }
        const w = winnerOf(v.trick, v.trump);
        if (team(w) === team(v.seat)) return "Your partner is winning this trick, so play your lowest card, the " + label(c) + ", and keep the strong ones.";
        const led = suitOf(v.trick[0].card, v.trump);
        if (beats(c, v.trick.find((x) => x.p === w).card, led, v.trump))
          return "Win the trick with the " + label(c) + ". It is the cheapest card that beats everything played so far.";
        return "You cannot win this trick, so throw your least useful card, the " + label(c) + ".";
      }
      case "next":
        return "Start the next hand.";
    }
    return "";
  }
  function nudge(v, a) {
    if (!a) return "Count your trump cards, and remember that both jacks of the trump colour are trumps.";
    if (["order", "alone", "pass", "call", "callAlone"].includes(a.type)) return "If this suit were trump, how many tricks could you and your partner take? You need three.";
    if (a.type === "discard") return "Which card is least likely to win a trick? Throwing a lone card of a suit also lets you trump it later.";
    return "Who is winning the trick right now? If it is your partner, you can save your good cards.";
  }
  function judge(v, a) {
    const rec = recommendView(v);
    if (!rec || !a || (rec.type === a.type && rec.id === a.id && rec.color === a.color)) return null;
    if (a.type === "pass" && (rec.type === "order" || rec.type === "call")) return "Your hand was strong enough to choose trump here.";
    if ((a.type === "order" || a.type === "call") && rec.type === "pass") return "That trump suit was risky: without three good trump cards the opponents may euchre you.";
    if (a.type === "play" && rec.type === "play" && v.trick.length) {
      const w = winnerOf(v.trick, v.trump),
        c = cardIn(v, a.id);
      if (team(w) === team(v.seat) && power(c, v.trump) > power(cardIn(v, rec.id), v.trump)) return "Your partner was already winning: a lower card would have done.";
      const led = suitOf(v.trick[0].card, v.trump);
      const ca = beats(c, v.trick.find((x) => x.p === w).card, led, v.trump),
        cb = beats(cardIn(v, rec.id), v.trick.find((x) => x.p === w).card, led, v.trump);
      if (ca && cb) return "A cheaper card would have won the trick too.";
      if (!ca && cb) return "You could have won this trick.";
      if (ca && !cb) return null;
      return "That card could not win the trick; a lower one was enough.";
    }
    return null;
  }
  // Positions for lessons and drills: exact cards for seat 0 (and optionally the trick), the rest dealt from a seeded
  // shuffle, so a position is the same every time. spec: {seed, phase, hand, up, dealer, trump, maker, trick:[[p,code]], lead}
  const CODE = (x) => ({ r: x.slice(0, -1), s: x.slice(-1) });
  function position(spec) {
    return () => {
      const E = ENGINE();
      const s = E.create("euchre", 4, spec.seed || 2026);
      const pool = allCards().map((c) => ({ ...c }));
      const pick = (code) => {
        const q = CODE(code),
          i = pool.findIndex((c) => c.r === q.r && c.s === q.s);
        if (i < 0) throw Error("Euchre position: card unavailable " + code);
        return pool.splice(i, 1)[0];
      };
      const mine = spec.hand.map(pick),
        up = spec.up ? pick(spec.up) : null,
        trick = (spec.trick || []).map(([p, code]) => ({ p, card: pick(code) })),
        others = {};
      for (const [q, codes] of Object.entries(spec.others || {})) others[q] = codes.map(pick);
      const r = B.rng(spec.seed || 2026);
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      const n = mine.length;
      const h = [mine, [], [], []];
      for (let q = 1; q < 4; q++) {
        h[q] = others[q] || [];
        const want = n - (trick.some((x) => x.p === q) ? 1 : 0);
        while (h[q].length < want) h[q].push(pool.pop());
      }
      const dealer = spec.dealer === undefined ? 3 : spec.dealer;
      Object.assign(s, {
        h,
        deck: up ? [...pool.splice(0, 3), up] : pool.splice(0, 4),
        discard: [],
        up: up || pool[0],
        upTaken: false,
        turnedDown: spec.phase === "bid2" ? (up ? up.s : null) : null,
        dealer,
        phase: spec.phase,
        actor: 0,
        trump: spec.trump || null,
        maker: spec.maker === undefined ? -1 : spec.maker,
        alone: false,
        out: -1,
        trick,
        lastTrick: null,
        played: [],
        voids: [[], [], [], []],
        tricks: [0, 0, 0, 0],
        calls: [],
        result: null,
        handOnly: true,
        hand: 1,
        rev: 0,
        winners: [],
        last: "",
        lastPlayer: -1,
      });
      if (spec.phase === "play") {
        // Earlier tricks of the hand: spread so every hand has the same size again.
        // Earlier tricks of the hand (n cards left): alternately won by your side and the opponents.
        for (let k = 0; k < 5 - n; k++) {
          s.tricks[k % 2]++;
          for (let q = 0; q < 4; q++) s.played.push(pool.pop());
        }
        s.up = s.deck[s.deck.length - 1];
      }
      return s;
    };
  }
  const TOPICS = [
    "Win the game by reaching 10 points with your partner, who sits across the table. Each hand you try to take at least three of the five tricks.",
    "Only 24 cards are used: nine, ten, jack, queen, king and ace. One suit becomes trump. The jack of trump is the best card, the other jack of the same colour is second best and counts as trump, then ace, king, queen, ten and nine.",
    "First everyone may order up the turned card to make its suit trump. If all pass, anyone may name another suit. You may go alone for extra points. Then follow the suit led if you can; the highest trump, or the highest card of the suit led, wins.",
    "Choose trump only with three good trump cards or two plus a side ace. Lead trump when your side chose it. When your partner is winning, play low; when you must win, win cheaply.",
  ];
  const GOAL = "Take at least three of five tricks when your side chooses trump, and reach 10 points first.";
  function lessons(K) {
    const { q, option } = K;
    const TAGS = ["bid-accuracy", "bid-accuracy", "partner-overtake", "cheap-win", "trump-waste"];
    return [
      q(
        "Order up a strong hand",
        "The turned card is 9♥ and the dealer sits on your right. You hold J♥, J♦, A♥, K♣ and 10♠. Order up or pass?",
        "With hearts as trump you hold the right bower J♥, the left bower J♦ and the ace: the three best trumps. That is plenty for three tricks.",
        position({ seed: 41, phase: "bid1", hand: ["J♥", "J♦", "A♥", "K♣", "10♠"], up: "9♥" }),
        [option("Order up", "order"), option("Pass", "pass")],
        0,
      ),
      q(
        "Pass a weak hand",
        "The turned card is A♠. You hold 9♠, 10♥, Q♦, K♣ and 9♣. Order up or pass?",
        "With spades as trump you would hold only the nine, and the opponent dealing would pick up the ace. Pass and wait.",
        position({ seed: 42, phase: "bid1", hand: ["9♠", "10♥", "Q♦", "K♣", "9♣"], up: "A♠", dealer: 1 }),
        [option("Order up", "order"), option("Pass", "pass")],
        1,
      ),
      q(
        "Let your partner win",
        "Clubs are trump. Your partner led A♦ and it is winning. You hold K♦ and 9♦ and must follow diamonds. Which card?",
        "Your partner's ace already wins the trick. Play the 9♦ and keep the K♦, which is now the best diamond.",
        position({ seed: 43, phase: "play", trump: "♣", maker: 2, hand: ["K♦", "9♦", "Q♠"], trick: [[2, "A♦"], [3, "10♦"]], dealer: 1 }),
        [option("Play K♦", "play", CODE("K♦")), option("Play 9♦", "play", CODE("9♦"))],
        1,
      ),
      q(
        "Win cheaply",
        "Spades are trump. An opponent led Q♥ and you are last to play. You hold A♥ and K♥. Which card?",
        "Both cards win the trick. The K♥ is enough, so keep the A♥ for later.",
        position({ seed: 44, phase: "play", trump: "♠", maker: 0, hand: ["A♥", "K♥", "10♣"], trick: [[1, "Q♥"], [2, "9♥"], [3, "10♥"]], dealer: 0 }),
        [option("Play A♥", "play", CODE("A♥")), option("Play K♥", "play", CODE("K♥"))],
        1,
      ),
      q(
        "Trump when you are out of a suit",
        "Hearts are trump. An opponent led A♣ and you have no clubs. You hold 9♥, J♥ and K♠. What do you play?",
        "You may play any card. The 9♥, your lowest trump, wins the trick; the J♥ is too valuable to spend on it.",
        position({ seed: 45, phase: "play", trump: "♥", maker: 0, hand: ["9♥", "J♥", "K♠"], trick: [[3, "A♣"]], dealer: 2 }),
        [option("Play J♥", "play", CODE("J♥")), option("Play 9♥", "play", CODE("9♥")), option("Play K♠", "play", CODE("K♠"))],
        1,
      ),
    ].map((x, i) => Object.assign(x, { tag: TAGS[i] }));
  }
  function drills(K) {
    const { option } = K;
    return [
      {
        id: "dr-bid-euchre1",
        tag: "bid-accuracy",
        game: "euchre",
        measure: "points",
        ask: "The turned card is 10♣. You hold J♣, J♠, A♣, K♣ and A♦. Order up or pass?",
        explain: "Both bowers and the ace and king of clubs: you hold the four best trumps. Ordering up wins the hand almost every time.",
        build: position({ seed: 51, phase: "bid1", hand: ["J♣", "J♠", "A♣", "K♣", "A♦"], up: "10♣" }),
        options: [option("Pass", "pass"), option("Order up", "order")],
        good: 1,
        check: "rollout",
      },
      {
        id: "dr-bid-euchre2",
        tag: "bid-accuracy",
        game: "euchre",
        measure: "points",
        ask: "The turned card is J♦ and an opponent is dealing. You hold 9♦, 10♠, Q♠, 9♣ and K♥. Order up or pass?",
        explain: "Ordering up gives the dealer the right bower, and you hold almost no diamonds. Pass.",
        build: position({ seed: 52, phase: "bid1", hand: ["9♦", "10♠", "Q♠", "9♣", "K♥"], up: "J♦", dealer: 3 }),
        options: [option("Order up", "order"), option("Pass", "pass")],
        good: 1,
        check: "rollout",
      },
      {
        id: "dr-po-euchre1",
        tag: "partner-overtake",
        game: "euchre",
        measure: "points",
        ask: "Diamonds are trump. Your partner's A♠ is winning and you are last. You hold K♠ and 9♠. Which card?",
        explain: "The trick is already yours. Play the 9♠ and keep the K♠, now the best spade.",
        build: position({ seed: 53, phase: "play", trump: "♦", maker: 0, hand: ["K♠", "9♠", "Q♣"], trick: [[1, "10♠"], [2, "A♠"], [3, "Q♠"]], dealer: 0 }),
        options: [option("Play K♠", "play", CODE("K♠")), option("Play 9♠", "play", CODE("9♠"))],
        good: 1,
        check: "rollout",
      },
      {
        id: "dr-po-euchre2",
        tag: "partner-overtake",
        game: "euchre",
        measure: "points",
        ask: "Spades are trump. Your partner's J♠ (the right bower) is winning and you are last. You hold A♠ and 9♠. Which trump do you play?",
        explain: "Nothing beats the right bower. Save the A♠ and play the 9♠.",
        build: position({ seed: 54, phase: "play", trump: "♠", maker: 2, hand: ["A♠", "9♠", "K♥"], trick: [[1, "10♠"], [2, "J♠"], [3, "Q♠"]], dealer: 0 }),
        options: [option("Play A♠", "play", CODE("A♠")), option("Play 9♠", "play", CODE("9♠"))],
        good: 1,
        check: "rollout",
      },
      {
        id: "dr-cw-euchre1",
        tag: "cheap-win",
        game: "euchre",
        measure: "points",
        ask: "Hearts are trump. You are last to play and nobody followed with a heart: the trick holds Q♣, 10♣ and 9♣. You have no clubs. Which trump wins it best?",
        explain: "Any trump wins. Use the 9♥ and keep the J♥ and A♥ for the tricks that matter.",
        build: position({ seed: 55, phase: "play", trump: "♥", maker: 0, hand: ["J♥", "A♥", "9♥"], trick: [[1, "Q♣"], [2, "10♣"], [3, "9♣"]], dealer: 0 }),
        options: [option("Play J♥", "play", CODE("J♥")), option("Play 9♥", "play", CODE("9♥")), option("Play A♥", "play", CODE("A♥"))],
        good: 1,
        check: "rollout",
      },
      {
        id: "dr-cw-euchre2",
        tag: "cheap-win",
        game: "euchre",
        measure: "points",
        ask: "Clubs are trump. You are last and have no diamonds; the best card in the trick is K♦. You hold J♣ (the right bower), 9♣ and A♠. Which trump?",
        explain: "The 9♣ wins the trick just as well. Spending the right bower on it would waste your best card.",
        build: position({ seed: 56, phase: "play", trump: "♣", maker: 0, hand: ["J♣", "9♣", "A♠"], trick: [[1, "K♦"], [2, "9♦"], [3, "10♦"]], dealer: 0 }),
        options: [option("Play J♣", "play", CODE("J♣")), option("Play 9♣", "play", CODE("9♣"))],
        good: 1,
        check: "rollout",
      },
      {
        id: "dr-tw-euchre1",
        tag: "trump-waste",
        game: "euchre",
        measure: "points",
        ask: "Diamonds are trump. Your partner's A♣ is winning and you have no clubs. You hold J♦, 10♦ and 9♠. What do you play?",
        explain: "Your partner already wins. Throw the 9♠ and keep both trumps.",
        build: position({ seed: 57, phase: "play", trump: "♦", maker: 0, hand: ["J♦", "10♦", "9♠"], trick: [[1, "9♣"], [2, "A♣"], [3, "10♣"]], dealer: 0 }),
        options: [option("Play J♦", "play", CODE("J♦")), option("Play 10♦", "play", CODE("10♦")), option("Play 9♠", "play", CODE("9♠"))],
        good: 2,
        check: "rollout",
      },
      {
        id: "dr-tw-euchre2",
        tag: "trump-waste",
        game: "euchre",
        measure: "points",
        ask: "Spades are trump. An opponent led K♣ and the next opponent trumped it with J♠, the right bower. You have no clubs: A♠, K♥ and 9♦. Which card?",
        explain: "Nothing beats the right bower. Keep the A♠ for a later trick and throw the 9♦.",
        build: position({ seed: 58, phase: "play", trump: "♠", maker: 1, hand: ["A♠", "K♥", "9♦"], trick: [[1, "K♣"], [2, "9♣"], [3, "J♠"]], dealer: 0 }),
        options: [option("Play A♠", "play", CODE("A♠")), option("Play 9♦", "play", CODE("9♦"))],
        good: 1,
        check: "rollout",
      },
    ];
  }
  const analyzer = {
    labels: { played: "Cards played", up: "Turned card" },
    memory: true,
    public: ["trick", "lastTrick", "played", "up"],
    maxSamples: 16,
    scrub(s) {
      s.handOnly = true;
      s.ai = [0, 1, 2, 3].map(() => ({ level: "rollout" }));
    },
    score(s, seat) {
      const r = s.result;
      if (s.phase !== "end" || !r) return 0.5;
      const m = r.points[team(seat)] - r.points[1 - team(seat)];
      return Math.max(0, Math.min(1, 0.5 + m / 8));
    },
    tag(ctx) {
      const a = ctx.a || {},
        b = ctx.b || {},
        v = ctx.view || {};
      if (["pass", "order", "alone", "call", "callAlone"].includes(a.type)) return "bid-accuracy";
      if (a.type === "discard") return "trump-waste";
      if (a.type === "play" && b.type === "play" && v.trick && v.hand) {
        const ca = cardIn(v, a.id),
          cb = cardIn(v, b.id);
        if (!ca || !cb) return "card-memory";
        if (v.trick.length && team(winnerOf(v.trick, v.trump)) === team(v.seat)) return "partner-overtake";
        if (isTrump(ca, v.trump) && (!isTrump(cb, v.trump) || power(ca, v.trump) > power(cb, v.trump))) return "trump-waste";
        return "cheap-win";
      }
      return "card-memory";
    },
  };
  function practiceBoard(v, node, K) {
    const m = K.el("div", "coach-metrics");
    if (v.trump) K.pill(m, "Trump: " + v.trump);
    else if (v.phase === "bid2") K.pill(m, "Turned down: " + v.turnedDown);
    K.pill(m, "Dealer: " + K.nameOf(v.dealer));
    if (v.phase === "play") K.pill(m, "Your tricks: " + (v.teamTricks ? v.teamTricks[team(v.seat)] : 0));
    node.append(m);
    if (v.phase === "bid1" && v.up) K.row(node, "Turned card", [v.up]);
    if (v.trick && v.trick.length) K.row(node, "Cards in this trick", v.trick.map((x) => x.card));
  }
  function actionLabel(a, v, hide) {
    const c = a.id !== undefined ? cardIn(v, a.id) : null;
    switch (a.type) {
      case "pass":
        return "Pass";
      case "order":
        return v.dealer === v.seat ? "Pick it up" : "Order up";
      case "alone":
        return v.dealer === v.seat ? "Pick it up and go alone" : "Order up and go alone";
      case "call":
        return "Name " + a.color + " trump";
      case "callAlone":
        return "Name " + a.color + " trump and go alone";
      case "discard":
        return "Discard " + (hide ? "a card" : label(c));
      case "play":
        return "Play " + label(c);
      case "next":
        return "Next hand";
    }
    return "";
  }
  const coach = {
    seats: 4,
    board: practiceBoard,
    label: actionLabel,
    topics: TOPICS,
    goal: GOAL,
    prepare(s) {
      s.handOnly = true;
    },
    lessons,
    drills,
    recommend: recommendView,
    why,
    nudge,
    judge,
    position,
  };

  const mod = {
    id: "euchre",
    name: "Euchre",
    nameRu: "Юкер",
    compatible: (n) => n === 4,
    create,
    legal,
    apply,
    view,
    bot,
    valid,
    coach,
    analyzer,
    lib: { SU, SAME, label, suitOf, isTrump, power, beats, winnerOf, playable, strength, bestDiscard, bidPlan, playPlan, policyK, know, knowView, sampleWorld, playout, handPoints, act, byHand, allCards, team, partner },
  };
  root.CUEuchre = mod;
  if (root.CUCoachAnalyzer && root.CUCoachAnalyzer.register) root.CUCoachAnalyzer.register("euchre", analyzer);
  const E = ENGINE();
  if (E && E.register && !(E.module && E.module("euchre"))) E.register(mod);
  if (typeof module !== "undefined" && module.exports) module.exports = mod;
})(typeof window === "undefined" ? globalThis : window);

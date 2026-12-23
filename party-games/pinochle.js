/* Card Universe 7.2 — Pinochle (partnership auction), a PartyEngine game module (rules, meld, bots, Coach Max).
   Loaded after party-engine.js and party-games/bots.js (browser: games-meta.js loader; Node: party-games/index.js).

   Rules (shown in the rules modal, games-meta.js):
   - 4 players in two partnerships (seats 0+2 and 1+3). 48 cards: two each of A 10 K Q J 9 in every suit, ranking
     A > 10 > K > Q > J > 9. 12 cards each, dealt in threes.
   - Auction from the dealer's left, minimum 250, steps of 10; a pass is final; if the first three pass the dealer must
     bid 250. The high bidder names trump.
   - Passing: the bidder's partner passes 4 cards to the bidder, then the bidder passes 4 back (one card at a time).
   - Meld (shown to everyone): run A-10-K-Q-J of trump 150 (double 1500), royal marriage K-Q of trump 40, marriage 20,
     dix (9 of trump) 10, pinochle Q♠ J♦ 40 (double 300), aces around 100 (1000), kings 80 (800), queens 60 (600),
     jacks 40 (400). A run's king and queen do not also count as a royal marriage.
   - Play: the bidder leads. Follow suit and beat the best card if you can; if void, trump (and overtrump) if you can;
     otherwise anything. Of identical cards the first played wins.
   - Counters: A, 10, K = 10 points each, last trick 10 (250 a hand). A side keeps its meld only if it takes a trick.
     The bidding side scores meld + counters if that reaches the bid, otherwise loses the bid. The other side scores
     what it makes. First to 1500 wins; if both reach it in one hand, the bidding side wins.

   State: {kind:'pinochle', h[4], deck:[], discard:[], dealer, actor, phase 'bid'|'trump'|'pass'|'play'|'hand'|'end',
   bid, bidder, bids[4] (number | 'pass' | null), passed[4], trump, giving:{from,to,ids}, melds[4] (public), trick,
   lastTrick, played (public), voids[4] (public), won[2] (tricks), counters[2], score[2], target, hand, history,
   result, final, handOnly, ai, winners}. */
(function (root) {
  "use strict";
  const req = (f) => (typeof require === "function" ? require(f) : null);
  const B = root.CUBots || req("./bots.js");
  const ENGINE = () => root.PartyEngine || req("../party-engine.js");

  /* ---------- cards ---------- */
  const SU = ["♠", "♥", "♦", "♣"];
  const RANKS = ["9", "J", "Q", "K", "10", "A"]; // low → high
  const V52 = { 9: 7, 10: 8, J: 9, Q: 10, K: 11, A: 12 };
  const pr = (c) => RANKS.indexOf(c.r);
  const label = (c) => (c ? c.r + c.s : "?");
  const team = (p) => p % 2;
  const partner = (p) => (p + 2) % 4;
  const COUNT = { A: 10, 10: 10, K: 10 };
  const points = (c) => COUNT[c.r] || 0;
  const MIN_BID = 250,
    STEP = 10,
    PASS_N = 4,
    LAST = 10;
  const allCards = () => {
    const out = [];
    for (let copy = 0; copy < 2; copy++)
      SU.forEach((s, i) => RANKS.forEach((r) => out.push({ s, r, v: V52[r], id: copy * 52 + i * 13 + V52[r] })));
    return out;
  };
  const byHand = (t) => (a, b) => {
    const order = t ? [t, ...SU.filter((s) => s !== t)] : SU;
    return order.indexOf(a.s) - order.indexOf(b.s) || pr(b) - pr(a) || a.id - b.id;
  };

  /* ---------- meld ---------- */
  const AROUND = { A: [100, 1000, "Aces around"], K: [80, 800, "Kings around"], Q: [60, 600, "Queens around"], J: [40, 400, "Jacks around"] };
  function meld(hand, t) {
    const n = (s, r) => hand.filter((c) => c.s === s && c.r === r).length,
      items = [];
    const ids = (s, r, k) => hand.filter((c) => c.s === s && c.r === r).slice(0, k).map((c) => c.id);
    const add = (name, value, cards) => items.push({ name, value, cards });
    const run = ["A", "10", "K", "Q", "J"];
    let runs = 0;
    if (t) {
      runs = Math.min(...run.map((r) => n(t, r)));
      if (runs === 2) add("Double run", 1500, run.flatMap((r) => ids(t, r, 2)));
      else if (runs === 1) add("Run", 150, run.flatMap((r) => ids(t, r, 1)));
      const royal = Math.min(n(t, "K"), n(t, "Q")) - runs;
      for (let i = 0; i < royal; i++) add("Royal marriage", 40, [hand.filter((c) => c.s === t && c.r === "K")[runs + i].id, hand.filter((c) => c.s === t && c.r === "Q")[runs + i].id]);
      hand.filter((c) => c.s === t && c.r === "9").forEach((c) => add("Dix", 10, [c.id]));
    }
    for (const s of SU)
      if (s !== t) {
        const m = Math.min(n(s, "K"), n(s, "Q"));
        for (let i = 0; i < m; i++) add("Marriage", 20, [hand.filter((c) => c.s === s && c.r === "K")[i].id, hand.filter((c) => c.s === s && c.r === "Q")[i].id]);
      }
    for (const r of ["A", "K", "Q", "J"]) {
      const m = Math.min(...SU.map((s) => n(s, r)));
      if (m) add(m === 2 ? "Double " + AROUND[r][2].toLowerCase() : AROUND[r][2], AROUND[r][m - 1], SU.flatMap((s) => ids(s, r, m)));
    }
    const pin = Math.min(n("♠", "Q"), n("♦", "J"));
    if (pin === 2) add("Double pinochle", 300, [...ids("♠", "Q", 2), ...ids("♦", "J", 2)]);
    else if (pin === 1) add("Pinochle", 40, [...ids("♠", "Q", 1), ...ids("♦", "J", 1)]);
    return { total: items.reduce((a, m) => a + m.value, 0), items };
  }

  /* ---------- tricks ---------- */
  function beats(a, b, t) {
    // a was played after b; identical cards: the first one stays ahead
    const ta = a.s === t,
      tb = b.s === t;
    if (ta !== tb) return ta;
    if (a.s !== b.s) return false;
    return pr(a) > pr(b);
  }
  function bestIndex(trick, t) {
    let b = 0;
    for (let i = 1; i < trick.length; i++) if (beats(trick[i].card, trick[b].card, t)) b = i;
    return b;
  }
  function playableFrom(hand, trick, t) {
    if (!trick.length) return hand.slice();
    const led = trick[0].card.s,
      best = trick[bestIndex(trick, t)].card;
    const follow = hand.filter((c) => c.s === led);
    if (follow.length) {
      if (best.s !== led) return follow;
      const up = follow.filter((c) => pr(c) > pr(best));
      return up.length ? up : follow;
    }
    const trumps = hand.filter((c) => c.s === t);
    if (trumps.length) {
      if (best.s === t) {
        const up = trumps.filter((c) => pr(c) > pr(best));
        return up.length ? up : trumps;
      }
      return trumps;
    }
    return hand.slice();
  }
  const playable = (s, p) => playableFrom(s.h[p], s.trick, s.trump);

  /* ---------- rules ---------- */
  function finish(s, winners, reason) {
    s.phase = "end";
    s.winners = winners;
    s.reason = reason;
    s.actor = -1;
  }
  function deal(s, H) {
    s.hand++;
    const d = H.shuffle(allCards());
    s.h = [[], [], [], []];
    for (let round = 0; round < 4; round++) for (let i = 1; i <= 4; i++) for (let j = 0; j < 3; j++) s.h[(s.dealer + i) % 4].push(d.pop());
    s.deck = [];
    s.discard = [];
    s.phase = "bid";
    s.actor = (s.dealer + 1) % 4;
    s.bid = 0;
    s.bidder = -1;
    s.bids = [null, null, null, null];
    s.passed = [false, false, false, false];
    s.trump = null;
    s.giving = null;
    s.gave = null;
    s.melds = null;
    s.trick = [];
    s.lastTrick = null;
    s.played = [];
    s.voids = [[], [], [], []];
    s.won = [0, 0];
    s.counters = [0, 0];
    s.result = null;
  }
  function create(n, H) {
    const s = {
      kind: "pinochle",
      h: [[], [], [], []],
      deck: [],
      discard: [],
      actor: 0,
      phase: "bid",
      winners: [],
      reason: "",
      last: "",
      lastPlayer: -1,
      dealer: Math.floor(H.rand() * 4),
      score: [0, 0],
      target: 1500,
      hand: 0,
      history: [],
      final: null,
      handOnly: false,
      ai: null,
    };
    deal(s, H);
    return s;
  }
  const minNext = (s) => (s.bid ? s.bid + STEP : MIN_BID);
  const forcedDealer = (s, p) => !s.bid && p === s.dealer && s.passed.filter(Boolean).length === 3;
  function legal(s, p) {
    if (s.phase === "hand") return [{ type: "next" }];
    if (p !== s.actor) return [];
    if (s.phase === "bid") {
      const a = forcedDealer(s, p) ? [] : [{ type: "pass" }];
      const lo = minNext(s);
      for (let b = lo; b <= Math.min(lo + 300, 2000); b += STEP) a.push({ type: "bid", bid: b });
      return a;
    }
    if (s.phase === "trump") return SU.map((c) => ({ type: "trump", color: c }));
    if (s.phase === "pass") return s.h[p].map((c) => ({ type: "give", id: c.id }));
    if (s.phase === "play") return playable(s, p).map((c) => ({ type: "play", id: c.id }));
    return [];
  }
  function valid(s, p, a) {
    if (!a || typeof a.type !== "string") return false;
    const keys = Object.keys(a).filter((k) => a[k] !== undefined);
    const only = (...k) => keys.length === k.length && k.every((x) => keys.includes(x));
    if (s.phase === "hand") return a.type === "next" && only("type");
    if (p !== s.actor) return false;
    if (s.phase === "bid") {
      if (a.type === "pass") return only("type") && !forcedDealer(s, p);
      return a.type === "bid" && only("type", "bid") && Number.isInteger(a.bid) && a.bid >= minNext(s) && a.bid <= Math.min(minNext(s) + 300, 2000) && a.bid % STEP === 0;
    }
    if (s.phase === "trump") return a.type === "trump" && only("type", "color") && SU.includes(a.color);
    const has = (id) => Number.isInteger(id) && s.h[p].some((c) => c.id === id);
    if (s.phase === "pass") return a.type === "give" && only("type", "id") && has(a.id);
    if (s.phase === "play") return a.type === "play" && only("type", "id") && playable(s, p).some((c) => c.id === a.id);
    return false;
  }
  const takeCard = (s, p, id) => s.h[p].splice(s.h[p].findIndex((c) => c.id === id), 1)[0];
  function nextBidder(s, p) {
    for (let i = 0; i < 4; i++) {
      p = (p + 1) % 4;
      if (!s.passed[p]) return p;
    }
    return p;
  }
  function startPlay(s) {
    s.melds = s.h.map((h) => meld(h, s.trump));
    s.giving = null;
    s.phase = "play";
    s.trick = [];
    s.actor = s.bidder;
  }
  function act(s, p, a, H) {
    const t = a.type;
    if (t === "next") return deal(s, H);
    if (s.phase === "bid") {
      if (t === "pass") {
        s.passed[p] = true;
        s.bids[p] = "pass";
      } else {
        s.bid = a.bid;
        s.bidder = p;
        s.bids[p] = a.bid;
      }
      if (s.bid && s.passed.filter((x) => !x).length === 1) {
        s.phase = "trump";
        s.actor = s.bidder;
        return;
      }
      s.actor = nextBidder(s, p);
      return;
    }
    if (s.phase === "trump") {
      s.trump = a.color;
      s.phase = "pass";
      s.giving = { from: partner(s.bidder), to: s.bidder, ids: [] };
      s.gave = { [partner(s.bidder)]: [], [s.bidder]: [] };
      s.actor = s.giving.from;
      return;
    }
    if (s.phase === "pass") {
      const c = takeCard(s, p, a.id),
        g = s.giving;
      s.h[g.to].push(c);
      g.ids.push(c.id);
      s.gave[p].push(c.id);
      if (g.ids.length < PASS_N) return;
      if (g.from !== s.bidder) {
        s.giving = { from: s.bidder, to: partner(s.bidder), ids: [] };
        s.actor = s.bidder;
        return;
      }
      return startPlay(s);
    }
    if (s.phase === "play") {
      const c = takeCard(s, p, a.id);
      if (s.trick.length) {
        const led = s.trick[0].card.s;
        if (c.s !== led && !s.voids[p].includes(led)) s.voids[p].push(led);
        // void in the suit led and no trump played: void in trump too
        if (c.s !== led && c.s !== s.trump && !s.voids[p].includes(s.trump)) s.voids[p].push(s.trump);
      }
      s.trick.push({ p, card: c });
      if (s.trick.length < 4) {
        s.actor = (p + 1) % 4;
        return;
      }
      const w = s.trick[bestIndex(s.trick, s.trump)].p,
        tw = team(w);
      s.won[tw]++;
      s.counters[tw] += s.trick.reduce((x, y) => x + points(y.card), 0);
      s.lastTrick = { cards: s.trick, winner: w };
      s.played.push(...s.trick.map((x) => x.card));
      s.trick = [];
      if (s.h.every((h) => !h.length)) {
        s.counters[tw] += LAST;
        return scoreHand(s);
      }
      s.actor = w;
    }
  }
  function handScore(s) {
    const bt = team(s.bidder),
      meldT = [0, 1].map((t) => s.melds[t].total + s.melds[t + 2].total),
      pts = [0, 0],
      kept = [0, 1].map((t) => (s.won[t] ? meldT[t] : 0));
    let made = false;
    for (const t of [0, 1]) {
      const total = kept[t] + s.counters[t];
      if (t === bt) {
        made = total >= s.bid;
        pts[t] = made ? total : -s.bid;
      } else pts[t] = total;
    }
    return { bt, meldT, kept, pts, made };
  }
  function scoreHand(s) {
    const x = handScore(s);
    s.score[0] += x.pts[0];
    s.score[1] += x.pts[1];
    s.result = {
      hand: s.hand,
      bidder: s.bidder,
      bid: s.bid,
      trump: s.trump,
      meld: x.meldT,
      kept: x.kept,
      counters: s.counters.slice(),
      tricks: s.won.slice(),
      points: x.pts,
      made: x.made,
      kind: x.made ? "made" : "set",
    };
    s.history.push({ hand: s.hand, bidder: s.bidder, bid: s.bid, trump: s.trump, made: x.made, kind: s.result.kind, points: x.pts, meld: x.meldT, best: Math.max(...s.melds.map((m) => m.total)), bestBy: s.melds.map((m) => m.total), score: s.score.slice() });
    if (s.handOnly) {
      const w = x.made ? x.bt : 1 - x.bt;
      return finish(s, [w, w + 2], s.result.kind);
    }
    const over = [0, 1].filter((t) => s.score[t] >= s.target);
    if (over.length || s.hand >= 60) {
      const g = over.length === 2 ? x.bt : over.length === 1 ? over[0] : s.score[0] === s.score[1] ? -1 : s.score[0] > s.score[1] ? 0 : 1;
      s.final = { winner: g, score: s.score.slice(), hands: s.hand };
      return finish(s, g >= 0 ? [g, g + 2] : [], over.length ? "game" : "hand limit");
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
    // Passed cards: the two partners each know what they gave and got; others only see that cards moved.
    let gave = null,
      got = null;
    if (s.gave && (p === s.bidder || p === partner(s.bidder))) {
      gave = (s.gave[p] || []).slice();
      got = (s.gave[partner(p)] || []).slice();
    }
    return {
      dealer: s.dealer,
      handNo: s.hand,
      bid: s.bid,
      bidder: s.bidder,
      bids: s.bids.slice(),
      passed: s.passed.slice(),
      minBid: MIN_BID,
      trump: s.trump,
      giving: s.giving ? { from: s.giving.from, to: s.giving.to, count: s.giving.ids.length, need: PASS_N } : null,
      gave,
      got,
      melds: s.melds,
      myMeld: s.trump ? meld(s.h[p], s.trump).total : null,
      meldPreview: s.phase === "bid" || s.phase === "trump" ? SU.map((t) => meld(s.h[p], t).total) : null,
      trick: s.trick.slice(),
      lastTrick: s.lastTrick,
      played: s.played.slice(),
      voids: s.voids.map((x) => x.slice()),
      won: s.won.slice(),
      counters: s.counters.slice(),
      score: s.score.slice(),
      targetScore: s.target,
      result: open ? s.result : null,
      history: s.history.slice(-12),
      stats: statsOf(s),
      final: s.final || null,
    };
  }
  function statsOf(s) {
    const h = s.history;
    return {
      made: [0, 1, 2, 3].map((p) => h.filter((x) => x.bidder === p && x.made).length),
      bestMeld: [0, 1, 2, 3].map((p) => Math.max(0, ...h.map((x) => (x.bestBy ? x.bestBy[p] : 0)))),
      set: [0, 1].map((t) => h.filter((x) => team(x.bidder) !== t && !x.made).length),
      big: [0, 1, 2, 3].map((p) => h.filter((x) => x.bestBy && x.bestBy[p] >= 100).length),
    };
  }

  /* ---------- bots ---------- */
  function know(s, p) {
    return {
      seat: p,
      phase: s.phase,
      hand: s.h[p].slice(),
      trump: s.trump,
      bid: s.bid,
      bidder: s.bidder,
      dealer: s.dealer,
      passed: s.passed,
      trick: s.trick.slice(),
      played: s.played.slice(),
      voids: s.voids,
      melds: s.melds,
      score: s.score,
    };
  }
  function knowView(v) {
    return {
      seat: v.seat,
      phase: v.phase,
      hand: (v.hand || []).slice(),
      trump: v.trump,
      bid: v.bid,
      bidder: v.bidder,
      dealer: v.dealer,
      passed: v.passed || [false, false, false, false],
      trick: (v.trick || []).slice(),
      played: (v.played || []).slice(),
      voids: v.voids || [[], [], [], []],
      melds: v.melds,
      score: v.score || [0, 0],
    };
  }
  // Expected take for naming suit t: own meld plus an estimate of the trick points (partner included).
  function suitPlan(hand, t) {
    const m = meld(hand, t).total,
      tr = hand.filter((c) => c.s === t),
      aces = hand.filter((c) => c.r === "A" && c.s !== t).length;
    const trumpPower = tr.reduce((x, c) => x + [3, 4, 5, 6, 8, 10][pr(c)], 0);
    const play = 60 + trumpPower * 1.6 + aces * 14 + Math.max(0, tr.length - 4) * 14;
    return { suit: t, meld: m, est: m + play + 35, len: tr.length };
  }
  const bestPlan = (hand) => SU.map((t) => suitPlan(hand, t)).sort((a, b) => b.est - a.est || b.len - a.len)[0];
  function bidPlan(K, cfg, legal) {
    const plan = bestPlan(K.hand),
      bids = legal.filter((a) => a.type === "bid");
    // Bid under the expected take so most contracts are made; the passed cards add about 90 on average.
    let max = Math.floor((plan.est + 60 + 25 * ((cfg && cfg.risk) || 0)) / 10) * 10;
    if (K.bidder === partner(K.seat) && K.bid >= max - 40) max = 0; // do not overcall a partner who is already in
    const next = bids[0];
    if (next && next.bid <= max) return next;
    return legal.find((a) => a.type === "pass") || next;
  }
  function givePlan(K) {
    const hand = K.hand,
      t = K.trump,
      p = K.seat;
    const keepMeld = (c) => meld(hand, t).total - meld(hand.filter((x) => x !== c), t).total;
    const score = (c) => {
      if (p !== K.bidder) return (c.s === t ? 100 + pr(c) * 3 : 0) + (c.r === "A" ? 60 : 0) + (c.r === "10" && c.s !== t ? 12 : 0) - pr(c) * 0.1;
      // The bidder returns side cards that are not in meld, never trump or aces; counters go to the partner.
      return -(c.s === t ? 300 : 0) - keepMeld(c) * 3 - (c.r === "A" ? 80 : 0) + points(c) * 0.5 - pr(c) * 0.2;
    };
    return hand.slice().sort((a, b) => score(b) - score(a) || a.id - b.id)[0];
  }
  function playPlan(K) {
    const t = K.trump,
      p = K.seat,
      cards = playableFrom(K.hand, K.trick, t);
    if (cards.length === 1) return cards[0];
    const value = (c) => (c.s === t ? 20 : 0) + pr(c);
    const low = (list) => list.slice().sort((x, y) => points(x) - points(y) || value(x) - value(y))[0];
    const cheapest = (list) => list.slice().sort((x, y) => value(x) - value(y))[0];
    const bidding = team(p) === team(K.bidder);
    // How many copies of a card are still unseen by me (in other hands)?
    const seen = (c) => K.played.filter((x) => x.s === c.s && x.r === c.r).length + K.hand.filter((x) => x.s === c.s && x.r === c.r).length;
    const boss = (c) => {
      // c cannot be beaten in its suit: no unseen higher card of the suit
      for (let r = pr(c) + 1; r < RANKS.length; r++) if (seen({ s: c.s, r: RANKS[r] }) < 2) return false;
      return true;
    };
    if (!K.trick.length) {
      const sideBoss = cards.filter((c) => c.s !== t && boss(c) && !K.voids[(p + 1) % 4].includes(c.s) && !K.voids[(p + 3) % 4].includes(c.s));
      const aces = sideBoss.filter((c) => c.r === "A");
      if (aces.length) return aces[0];
      const trumps = cards.filter((c) => c.s === t);
      if (bidding && p === K.bidder && trumps.length >= 5) {
        const top = trumps.filter((c) => boss(c));
        return top.length ? top[0] : low(trumps);
      }
      if (sideBoss.length) return sideBoss.sort((a, b) => pr(b) - pr(a))[0];
      const off = cards.filter((c) => c.s !== t);
      if (off.length) {
        const n = (x) => off.filter((c) => c.s === x.s).length;
        return off.slice().sort((x, y) => points(x) - points(y) || n(x) - n(y) || pr(x) - pr(y))[0];
      }
      return low(cards);
    }
    const bi = bestIndex(K.trick, t),
      w = K.trick[bi].p,
      best = K.trick[bi].card;
    const last = K.trick.length === 3;
    const winners = cards.filter((c) => beats(c, best, t));
    const safe = (c) => (c.s === t ? boss(c) : boss(c) && !K.trick.some((x) => x.card.s === t) && !K.voids[(p + 1) % 4].includes(c.s));
    if (team(w) === team(p)) {
      // Partner is winning: if it holds, add counters ("smear"), otherwise give little.
      if (last || safe(best)) {
        const counters = cards.filter((c) => points(c) && !(c.s === t && c.r === "A"));
        if (counters.length) return counters.sort((x, y) => value(x) - value(y))[0];
      }
      return low(cards);
    }
    if (winners.length) {
      if (last) return cheapest(winners);
      const sure = winners.filter((c) => safe(c));
      if (sure.length) return cheapest(sure);
      const worth = K.trick.reduce((x, y) => x + points(y.card), 0);
      if (worth >= 10 || winners.some((c) => c.s === t && best.s !== t)) return cheapest(winners);
    }
    return low(cards);
  }
  function policyK(K, cfg, legal) {
    if (K.phase === "bid") return bidPlan(K, cfg, legal);
    if (K.phase === "trump") return { type: "trump", color: bestPlan(K.hand).suit };
    if (K.phase === "pass") return { type: "give", id: givePlan(K).id };
    if (K.phase === "play") return { type: "play", id: playPlan(K).id };
    return { type: "next" };
  }
  const find = (legal, a) => (a ? legal.find((x) => x.type === a.type && x.id === a.id && x.color === a.color && x.bid === a.bid) || null : null);
  function casual(s, p, legal, cfg) {
    const K = know(s, p);
    if (s.phase === "bid") return bidPlan(K, { risk: cfg.risk + (cfg.rand() - 0.5) * 3 }, legal);
    const plan = policyK(K, cfg, legal);
    if (s.phase !== "play") return find(legal, plan) || legal[0];
    const score = (a) => {
      if (find([a], plan)) return 10;
      const c = s.h[p].find((x) => x.id === a.id);
      return 5 - points(c) * 0.2 - (c.s === s.trump ? 2 : 0);
    };
    return B.choose(legal, score, cfg, cfg.rand);
  }

  /* ---------- expert: determinised search ---------- */
  const ROLL_H = { rand: Math.random, deck52: () => [], shuffle: (a) => a };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  // Cards seat p cannot see go to the other seats, honoring shown voids, cards shown in meld and passed cards.
  function sampleWorld(s, p, rand) {
    const w = clone(s);
    const mine = new Set(s.h[p].map((c) => c.id));
    const fixed = { 0: [], 1: [], 2: [], 3: [] };
    const used = new Set([...mine, ...s.played.map((c) => c.id), ...s.trick.map((x) => x.card.id)]);
    // cards I passed to my partner (or got from them and gave back) are known to be with them if not yet played
    if (s.gave && (p === s.bidder || p === partner(s.bidder)))
      for (const id of s.gave[p] || []) if (!used.has(id)) (fixed[partner(p)].push(id), used.add(id));
    // meld cards are public: they stay with their owner until played
    if (s.melds)
      for (let q = 0; q < 4; q++)
        if (q !== p)
          for (const m of s.melds[q].items)
            for (const id of m.cards) if (!used.has(id) && s.h[q].some((c) => c.id === id)) (fixed[q].push(id), used.add(id));
    const all = allCards(),
      byId = new Map(all.map((c) => [c.id, c]));
    const pool = all.filter((c) => !used.has(c.id));
    const seats = [0, 1, 2, 3].filter((q) => q !== p);
    for (let tries = 0; tries < 30; tries++) {
      const bag = pool.slice();
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      const hands = {};
      let ok = true;
      for (const q of seats.slice().sort((a, b) => s.voids[b].length - s.voids[a].length)) {
        hands[q] = fixed[q].map((id) => ({ ...byId.get(id) }));
        const need = s.h[q].length;
        for (let i = 0; i < bag.length && hands[q].length < need; ) {
          if (tries < 29 && s.voids[q].includes(bag[i].s)) {
            i++;
            continue;
          }
          hands[q].push(bag.splice(i, 1)[0]);
        }
        if (hands[q].length < need) ok = false;
      }
      if (!ok) continue;
      for (const q of seats) w.h[q] = hands[q];
      break;
    }
    w.handOnly = true;
    w.ai = [0, 1, 2, 3].map(() => ({ level: "rollout" }));
    return w;
  }
  function rolloutMove(w, q) {
    const K = know(w, q);
    if (w.phase === "bid") return bidPlan(K, { risk: 0 }, legal(w, q));
    return policyK(K, { risk: 0 }, null);
  }
  function playout(w, cap = 120) {
    let n = 0;
    while (w.phase !== "end" && w.phase !== "hand" && n++ < cap) act(w, w.actor, rolloutMove(w, w.actor), ROLL_H);
  }
  function margin(w, p) {
    const r = w.result;
    if (!r) return 0;
    return (r.points[team(p)] - r.points[1 - team(p)]) / 10;
  }
  function expertPlay(s, p, legal, cfg, H) {
    // identical cards are the same move: search one copy of each
    const seen = new Set(),
      cands = [];
    for (const a of legal) {
      const c = s.h[p].find((x) => x.id === a.id),
        k = c.s + c.r;
      if (!seen.has(k)) (seen.add(k), cands.push(a));
    }
    if (cands.length <= 1) return cands[0] || legal[0];
    const r = B.search({
      cands,
      worlds: 30,
      min: 6,
      budget: 50,
      rand: H.rand,
      sample: (rand) => sampleWorld(s, p, rand),
      clone,
      value: (w, a) => {
        act(w, p, a, ROLL_H);
        playout(w);
        return margin(w, p) + w.counters[team(p)] * 0.02;
      },
    });
    return r.best;
  }
  function bot(s, p, legal, H) {
    if (s.phase === "hand" || !(p >= 0 && p < 4)) return legal.find((a) => a.type === "next") || legal[0];
    const cfg = B.config(s, p);
    cfg.rand = H.rand;
    if (cfg.level === "rollout") return find(legal, rolloutMove(s, p)) || legal[0];
    if (cfg.level === "casual") return find(legal, casual(s, p, legal, cfg)) || legal[0];
    if (cfg.level === "expert" && s.phase === "play") return expertPlay(s, p, legal, cfg, H);
    return find(legal, policyK(know(s, p), cfg, legal)) || legal[0];
  }

  /* ---------- Coach Max ---------- */
  function recommendView(v) {
    const legal = (v && v.legal) || [];
    if (!legal.length) return null;
    if (v.phase === "hand") return legal[0];
    return find(legal, policyK(knowView(v), { risk: 0 }, legal)) || legal[0];
  }
  const cardIn = (v, id) => (v.hand || []).find((c) => c.id === id) || null;
  function why(v, a) {
    if (!a) return "";
    const c = a.id !== undefined ? cardIn(v, a.id) : null;
    switch (a.type) {
      case "bid": {
        const plan = bestPlan(v.hand || []);
        return "Bid " + a.bid + ". With " + plan.suit + " as trump, your meld is worth " + plan.meld + ". Your trumps and Aces should also win many of the 250 trick points with your partner's help.";
      }
      case "pass":
        return "Pass. Your meld and trumps are not strong enough for a higher bid.";
      case "trump": {
        const m = meld(v.hand || [], a.color).total;
        return "Make " + a.color + " trump. It gives you " + m + " meld points and your longest, strongest trump suit.";
      }
      case "give":
        return v.seat === v.bidder
          ? "Pass back the " + label(c) + ". It is not part of your meld, and it is not a trump or an Ace."
          : "Pass the " + label(c) + " to the bidder. Trumps and Aces help the bidder most.";
      case "play": {
        if (!v.trick.length) {
          if (c.r === "A") return "Play the " + label(c) + " first. An Ace that nobody can beat wins the trick and its points.";
          return "Play the " + label(c) + " first. You can spare it, so your high cards stay for later.";
        }
        const bi = bestIndex(v.trick, v.trump),
          w = v.trick[bi].p;
        if (team(w) === team(v.seat)) return points(c) ? "Your partner is winning, so give a point card: the " + label(c) + " is worth 10 points." : "Your partner is winning. Play the " + label(c) + " and keep your stronger cards.";
        if (beats(c, v.trick[bi].card, v.trump)) return "Win the trick with the " + label(c) + ", the smallest card that takes it.";
        return "You cannot win this trick, so play the " + label(c) + " and give away as few points as you can.";
      }
      case "next":
        return "Start the next round.";
    }
    return "";
  }
  function nudge(v, a) {
    if (!a) return "Add up your meld. Then think: how many tricks can your trumps and Aces win?";
    if (a.type === "bid" || a.type === "pass") return "Count your meld for your best trump suit and add about 100 for the tricks. Is that more than the bid?";
    if (a.type === "trump") return "Which suit gives you the most meld and the most trump cards?";
    if (a.type === "give") return v.seat === v.bidder ? "Keep your trumps, Aces and meld. Which other card is least useful?" : "What helps the bidder most? Trumps and Aces.";
    return "Who is winning the trick? If it is your partner, give a point card. If not, give away as few points as you can.";
  }
  function judge(v, a) {
    const rec = recommendView(v);
    if (!rec || !a || (rec.type === a.type && rec.id === a.id && rec.color === a.color && rec.bid === a.bid)) return null;
    if (a.type === "play" && rec.type === "play" && v.trick.length) {
      const ca = cardIn(v, a.id),
        cb = cardIn(v, rec.id);
      if (ca && cb && ca.s === cb.s && ca.r === cb.r) return null;
      const bi = bestIndex(v.trick, v.trump),
        w = v.trick[bi].p;
      if (team(w) === team(v.seat) && points(cb) > points(ca)) return "Your partner was winning. A point card would have added 10 points.";
      if (team(w) !== team(v.seat) && points(ca) > points(cb) && !beats(ca, v.trick[bi].card, v.trump)) return "That gave the other team a point card in a trick you could not win.";
      if (beats(ca, v.trick[bi].card, v.trump) && beats(cb, v.trick[bi].card, v.trump)) return "A smaller card would have won the trick too.";
    }
    if (a.type === "trump" && rec.type === "trump") return "Another suit gave you more meld or more trumps.";
    if (a.type === "bid" && rec.type === "pass") return "That bid is higher than your hand can get.";
    return null;
  }
  // Positions for lessons and drills: spec {seed, phase, hand, trump, bidder, bid, dealer, trick:[[p,code]], others}
  const CODE = (x) => ({ r: x.slice(0, -1), s: x.slice(-1) });
  function position(spec) {
    return () => {
      const E = ENGINE();
      const s = E.create("pinochle", 4, spec.seed || 2026);
      const pool = allCards().map((c) => ({ ...c }));
      const pick = (code) => {
        const q = CODE(code),
          i = pool.findIndex((c) => c.r === q.r && c.s === q.s);
        if (i < 0) throw Error("Pinochle position: card unavailable " + code);
        return pool.splice(i, 1)[0];
      };
      const mine = spec.hand.map(pick),
        trick = (spec.trick || []).map(([p, code]) => ({ p, card: pick(code) }));
      const r = B.rng(spec.seed || 2026);
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      const n = mine.length,
        h = [mine, [], [], []];
      for (let q = 1; q < 4; q++) while (h[q].length < n - (trick.some((x) => x.p === q) ? 1 : 0)) h[q].push(pool.pop());
      const played = pool.splice(0, pool.length);
      const done = 12 - n;
      Object.assign(s, {
        h,
        deck: [],
        discard: [],
        dealer: spec.dealer === undefined ? 3 : spec.dealer,
        phase: spec.phase,
        actor: 0,
        bid: spec.bid || 0,
        bidder: spec.bidder === undefined ? -1 : spec.bidder,
        bids: [null, null, null, null],
        passed: [false, false, false, false],
        trump: spec.trump || null,
        giving: null,
        gave: null,
        melds: null,
        trick,
        lastTrick: null,
        played,
        voids: [[], [], [], []],
        won: [Math.ceil(done / 2), Math.floor(done / 2)],
        counters: [0, 0],
        result: null,
        handOnly: true,
        hand: 1,
        rev: 0,
        winners: [],
        last: "",
        lastPlayer: -1,
      });
      // trick points of the earlier tricks, split as the tricks were
      for (let k = 0; k < played.length; k++) s.counters[Math.floor(k / 4) % 2] += points(played[k]);
      for (const [q, b] of spec.bids || []) {
        s.bids[q] = b;
        if (b === "pass") s.passed[q] = true;
        else {
          s.bid = b;
          s.bidder = q;
        }
      }
      if (spec.phase === "play") s.melds = s.h.map((x, q) => (q === 0 ? meld(x, s.trump) : { total: 0, items: [] }));
      if (spec.phase === "play" && spec.meldTotals) spec.meldTotals.forEach((m, q) => (s.melds[q] = { total: m, items: [] }));
      return s;
    };
  }
  const TOPICS = [
    "You and your partner (across the table) are a team.\nYou get points two ways: by showing special groups of cards, called meld, and by winning tricks with point cards.\nThe first team to get 1,500 points wins.",
    "There are 48 cards: two of each A, 10, K, Q, J and 9 in every suit.\nThe order, from best to worst: A, 10, K, Q, J, 9. Yes, the 10 beats the King!\nA trick: everyone puts down one card, and the best card wins all four.\nAces, 10s and Kings are point cards. Each one is worth 10 points. The last trick is worth 10 points too.\nMeld is a special group of cards you show for points. A King and Queen of the same suit (a marriage) is worth 20. A, 10, K, Q and J of trump (a run) is worth 150. One Ace of each suit is worth 100.",
    "First you bid: you say how many points your team will get. The lowest bid is 250.\nThe player who bids the most chooses the trump suit. A trump beats every card of the other suits.\nThe bidder's partner passes 4 cards to the bidder, and the bidder passes 4 cards back.\nThen everyone shows their meld, and the bidder plays the first card.\nIf you have a card of the suit that was played first, you must play it, and beat the best card if you can. If you do not, play a trump.",
    "Choose the suit where you have the most cards and the most meld as trump.\nIf your partner is winning the trick, give them a point card (A, 10 or K).\nIf you cannot win the trick, play a card with no points (Q, J or 9).",
  ];
  const GOAL = "You and your partner are a team. Get the points you bid with meld and tricks, and be the first to reach 1,500 points.";
  const EXAMPLES = {
    1: [
      { label: "A marriage: 20 points", cards: ["K♣", "Q♣"] },
      { label: "A run in trump: 150 points", cards: ["A♥", "10♥", "K♥", "Q♥", "J♥"] },
      { label: "Point cards: 10 points each", cards: ["A♠", "10♦", "K♥"] },
    ],
  };
  function lessons(K) {
    const { q, option } = K;
    const TAGS = ["bid-accuracy", "bid-accuracy", "cheap-win", "high-card-loss", "cheap-win"];
    return [
      q(
        "Choose trump",
        "You won the bidding. Your hearts are A, 10, K, Q, J and 9. You also have one King and one Queen of clubs. Which suit do you make trump?",
        "With hearts as trump, you get a run (150 points), the 9 of trump (10 points) and six trumps. Clubs would only give a marriage in trump (40 points).",
        position({ seed: 61, phase: "trump", bidder: 0, bid: 250, hand: ["A♥", "10♥", "K♥", "Q♥", "J♥", "9♥", "K♣", "Q♣", "A♠", "10♦", "J♠", "9♦"] }),
        [option("Hearts", "trump", null, { color: "♥" }), option("Clubs", "trump", null, { color: "♣" }), option("Spades", "trump", null, { color: "♠" })],
        0,
      ),
      q(
        "Bid on a strong hand",
        "Nobody has bid yet. You have a run in spades and one Ace of every suit. Do you start the bidding at 250?",
        "Your meld alone is 250 or more (run 150, one Ace of each suit 100, and more). So 250 is a safe bid.",
        position({ seed: 62, phase: "bid", hand: ["A♠", "10♠", "K♠", "Q♠", "J♠", "9♠", "A♥", "A♦", "A♣", "K♦", "10♣", "Q♥"], dealer: 3 }),
        [option("Bid 250", "bid", null, { bid: 250 }), option("Pass", "pass")],
        0,
      ),
      q(
        "Give your partner points",
        "Diamonds are trump. Your partner played A♠, and nobody can beat it. You play last and must play a spade: 10♠ or 9♠?",
        "The trick is your team's. The 10♠ is a point card worth 10 points. The 9♠ is worth nothing.",
        position({ seed: 63, phase: "play", trump: "♦", bidder: 2, bid: 250, hand: ["10♠", "9♠", "K♣", "Q♥"], trick: [[1, "9♠"], [2, "A♠"], [3, "J♠"]], dealer: 3 }),
        [option("Play 10♠", "play", CODE("10♠")), option("Play 9♠", "play", CODE("9♠"))],
        0,
      ),
      q(
        "Do not give away points",
        "Clubs are trump. The other team's A♥ is winning, and you cannot beat it. You have K♥ and 9♥. Which card?",
        "The other team wins this trick. The K♥ would give them 10 more points, so play the 9♥.",
        position({ seed: 64, phase: "play", trump: "♣", bidder: 0, bid: 250, hand: ["K♥", "9♥", "A♠", "Q♦"], trick: [[1, "A♥"]], dealer: 2 }),
        [option("Play K♥", "play", CODE("K♥")), option("Play 9♥", "play", CODE("9♥"))],
        1,
      ),
      q(
        "Trump when you have none of the suit",
        "Spades are trump, and you have no diamonds. You play last. The trick has 10♦, 9♦ and K♦. You have 9♠, A♠ and K♣. Which trump?",
        "You play last, so any trump wins the trick. The 9♠ is enough. Keep the A♠, the best trump, for later.",
        position({ seed: 65, phase: "play", trump: "♠", bidder: 0, bid: 250, hand: ["9♠", "A♠", "K♣", "Q♣"], trick: [[1, "10♦"], [2, "9♦"], [3, "K♦"]], dealer: 0 }),
        [option("Play A♠", "play", CODE("A♠")), option("Play 9♠", "play", CODE("9♠"))],
        1,
      ),
    ].map((x, i) => Object.assign(x, { tag: TAGS[i] }));
  }
  function drills(K) {
    const { option } = K;
    return [
      {
        id: "dr-bid-pinochle1",
        tag: "bid-accuracy",
        game: "pinochle",
        measure: "points",
        ask: "You won the bidding. Your spades are A, A, 10, K, Q, J and 9, and you have Q♣ and K♣. Which suit is trump?",
        explain: "Spades give a run, the 9 of trump and seven trumps. Clubs give only a marriage and two trumps.",
        build: position({ seed: 71, phase: "trump", bidder: 0, bid: 260, hand: ["A♠", "A♠", "10♠", "K♠", "Q♠", "J♠", "9♠", "K♣", "Q♣", "A♥", "10♥", "J♦"] }),
        options: [option("Clubs", "trump", null, { color: "♣" }), option("Spades", "trump", null, { color: "♠" })],
        good: 1,
        check: "rollout",
      },
      {
        id: "dr-bid-pinochle2",
        tag: "bid-accuracy",
        game: "pinochle",
        measure: "points",
        ask: "You won the bidding. You have A, 10, K, Q and J of diamonds and four 9s in other suits. Hearts would give you only a marriage. Which suit is trump?",
        explain: "Diamonds give a run and five trumps. Hearts would leave you with almost no trumps.",
        build: position({ seed: 72, phase: "trump", bidder: 0, bid: 250, hand: ["A♦", "10♦", "K♦", "Q♦", "J♦", "9♠", "9♣", "9♥", "K♥", "Q♥", "J♣", "A♣"] }),
        options: [option("Hearts", "trump", null, { color: "♥" }), option("Diamonds", "trump", null, { color: "♦" })],
        good: 1,
        check: "rollout",
      },
      {
        id: "dr-cw-pinochle1",
        tag: "cheap-win",
        game: "pinochle",
        measure: "points",
        ask: "Hearts are trump. You play last and have no clubs. The trick has three clubs. You have 9♥ and A♥. Which trump?",
        explain: "Both win. The 9♥ is enough, and you keep the A♥ for a trick that needs it.",
        build: position({ seed: 73, phase: "play", trump: "♥", bidder: 0, bid: 250, hand: ["9♥", "A♥", "Q♠", "J♦"], trick: [[1, "10♣"], [2, "Q♣"], [3, "J♣"]], dealer: 0 }),
        options: [option("Play A♥", "play", CODE("A♥")), option("Play 9♥", "play", CODE("9♥"))],
        good: 1,
        check: "rollout",
      },
      {
        id: "dr-cw-pinochle2",
        tag: "cheap-win",
        game: "pinochle",
        measure: "points",
        ask: "Spades are trump, and you have no hearts. You play last. The trick has A♥, 9♥ and 10♥. You have A♠ and J♠. Which trump?",
        explain: "Any trump wins the trick and its points. The J♠ is enough, and you keep the A♠, your best trump, for later.",
        build: position({ seed: 74, phase: "play", trump: "♠", bidder: 0, bid: 250, hand: ["A♠", "J♠", "K♦", "Q♣"], trick: [[1, "A♥"], [2, "9♥"], [3, "10♥"]], dealer: 0 }),
        options: [option("Play A♠", "play", CODE("A♠")), option("Play J♠", "play", CODE("J♠"))],
        good: 1,
        check: "rollout",
      },
      {
        id: "dr-hl-pinochle1",
        tag: "high-card-loss",
        game: "pinochle",
        measure: "points",
        ask: "Diamonds are trump. The other team played a trump on the spade, and you have no diamonds left. You have 10♠, 9♠ and K♥. Which spade?",
        explain: "This trick is lost. The 9♠ costs nothing. The 10♠ would give away 10 points.",
        build: position({ seed: 75, phase: "play", trump: "♦", bidder: 0, bid: 250, hand: ["10♠", "9♠", "K♥", "Q♣"], trick: [[2, "J♠"], [3, "9♦"]], dealer: 1 }),
        options: [option("Play 10♠", "play", CODE("10♠")), option("Play 9♠", "play", CODE("9♠"))],
        good: 1,
        check: "rollout",
      },
      {
        id: "dr-hl-pinochle2",
        tag: "high-card-loss",
        game: "pinochle",
        measure: "points",
        ask: "Clubs are trump. The other team plays A♦, and you cannot beat it. You have K♦ and J♦. Which card?",
        explain: "The Ace wins. Keep your King, a point card, and play the Jack, which is worth nothing.",
        build: position({ seed: 76, phase: "play", trump: "♣", bidder: 0, bid: 250, hand: ["K♦", "J♦", "Q♠", "10♥"], trick: [[3, "A♦"]], dealer: 2 }),
        options: [option("Play K♦", "play", CODE("K♦")), option("Play J♦", "play", CODE("J♦"))],
        good: 1,
        check: "rollout",
      },
    ];
  }
  const analyzer = {
    labels: { played: "Cards played" },
    memory: true,
    public: ["trick", "lastTrick", "played", "melds"],
    maxSamples: 10,
    scrub(s) {
      s.handOnly = true;
      s.ai = [0, 1, 2, 3].map(() => ({ level: "rollout" }));
    },
    score(s, seat) {
      const r = s.result;
      if (s.phase !== "end" || !r) return 0.5;
      const m = r.points[team(seat)] - r.points[1 - team(seat)];
      return Math.max(0, Math.min(1, 0.5 + m / 600));
    },
    tag(ctx) {
      const a = ctx.a || {},
        b = ctx.b || {},
        v = ctx.view || {};
      if (a.type === "bid" || a.type === "pass" || a.type === "trump") return "bid-accuracy";
      if (a.type === "give") return "card-memory";
      if (a.type === "play" && b.type === "play" && v.trick && v.hand) {
        const ca = cardIn(v, a.id),
          cb = cardIn(v, b.id);
        if (!ca || !cb) return "card-memory";
        if (v.trick.length) {
          const bi = bestIndex(v.trick, v.trump);
          const winA = beats(ca, v.trick[bi].card, v.trump);
          if (!winA && points(ca) > points(cb)) return "high-card-loss";
          if (winA) return "cheap-win";
        }
      }
      return "card-memory";
    },
  };
  function practiceBoard(v, node, K) {
    const m = K.el("div", "coach-metrics");
    if (v.trump) K.pill(m, "Trump: " + v.trump);
    if (v.bid) K.pill(m, "Bid: " + v.bid + " (" + K.nameOf(v.bidder) + ")");
    if (v.myMeld !== null && v.myMeld !== undefined) K.pill(m, "Your meld points: " + v.myMeld);
    if (v.phase === "play") K.pill(m, "Your team's trick points: " + (v.counters ? v.counters[team(v.seat)] : 0));
    node.append(m);
    if (v.trick && v.trick.length) K.row(node, "Cards in this trick", v.trick.map((x) => x.card));
  }
  function actionLabel(a, v, hide) {
    const c = a.id !== undefined ? cardIn(v, a.id) : null;
    switch (a.type) {
      case "pass":
        return "Pass";
      case "bid":
        return "Bid " + a.bid;
      case "trump":
        return "Make " + a.color + " trump";
      case "give":
        return "Give " + (hide ? "a card" : label(c));
      case "play":
        return "Play " + label(c);
      case "next":
        return "Next round";
    }
    return "";
  }
  const coach = {
    seats: 4,
    board: practiceBoard,
    label: actionLabel,
    topics: TOPICS,
    goal: GOAL,
    plain: true,
    examples: EXAMPLES,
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
    id: "pinochle",
    name: "Pinochle",
    nameRu: "Пинокль",
    compatible: (n) => n === 4,
    create,
    legal,
    apply,
    view,
    bot,
    valid,
    coach,
    analyzer,
    lib: { SU, RANKS, label, pr, points, meld, beats, bestIndex, playableFrom, playable, suitPlan, bestPlan, bidPlan, givePlan, playPlan, policyK, know, knowView, sampleWorld, playout, handScore, act, byHand, allCards, team, partner, MIN_BID, PASS_N },
  };
  root.CUPinochle = mod;
  if (root.CUCoachAnalyzer && root.CUCoachAnalyzer.register) root.CUCoachAnalyzer.register("pinochle", analyzer);
  const E = ENGINE();
  if (E && E.register && !(E.module && E.module("pinochle"))) E.register(mod);
  if (typeof module !== "undefined" && module.exports) module.exports = mod;
})(typeof window === "undefined" ? globalThis : window);

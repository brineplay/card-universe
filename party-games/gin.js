/* Card Universe 7.2 — Gin Rummy, a PartyEngine game module (rules, optimal melds, bots, Coach Max content).
   Loaded after party-engine.js and party-games/bots.js (browser: party-games/load.js; Node: party-games/index.js).

   Rules (house variant shown in the rules modal, games-meta.js):
   - 2 players, 52 cards, 10 each; one upcard starts the discard pile. Non-dealer may take the upcard or pass, then
     the dealer; if both pass the non-dealer draws from the stock. The deal alternates between hands.
   - Turn: draw from the stock or take the top discard, then discard one card (not the discard just taken).
   - Melds: sets of 3-4 of a rank, runs of 3+ in one suit (Ace low: A-2-3, never K-A-2). Deadwood: unmatched cards,
     Ace 1, 2-10 face value, J Q K 10. The engine always arranges melds for the lowest deadwood.
   - Knock: discard with 10 or less deadwood. Gin: 0 deadwood (bonus 25, no lay-offs). The defender lays off cards on
     the knocker's melds, then scores the rest. Knocker wins the difference; if the defender has equal or less
     deadwood it is an undercut (defender wins the difference + 25).
   - If the stock falls to two cards and the last discard is not a knock, the hand is void and the same dealer deals.
   - Game to 100. Each hand won is a box worth 25 at the end; game bonus 100 (200 if the loser scored nothing).

   State: {kind:'gin', h, deck, discard, dealer, score:[a,b], boxes:[a,b], hand (deal number), target, phase:
   'offer'|'draw'|'discard'|'layoff'|'hand'|'end', taken (id taken from the discard this turn), offer (passes),
   forceStock, knock:{p,gin,melds,dead,dw}|null, lay:[{id,meld}], result, history, seen:[{p,t,id}] (public events:
   take / discard / decline), final, handOnly (training & analysis: the match ends with the hand), ai (bot seats)}. */
(function (root) {
  "use strict";
  const req = (f) => (typeof require === "function" ? require(f) : null);
  const B = root.CUBots || req("./bots.js");
  const ENGINE = () => root.PartyEngine || req("../party-engine.js");

  /* ---------- cards ---------- */
  const SU = ["♠", "♥", "♦", "♣"];
  const rank = (c) => (c.v === 12 ? 1 : c.v + 2); // A=1 .. K=13
  const pts = (c) => Math.min(10, rank(c));
  const RN = ["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
  const label = (c) => (c ? c.r + c.s : "?");
  const byOrder = (a, b) => SU.indexOf(a.s) - SU.indexOf(b.s) || rank(a) - rank(b);
  /* 7.4 custom games: s.rules (custom-rules.js) may set the hand size, the knock limit (0 = gin only), the gin and
     undercut bonuses, the target score and whether box and game bonuses count. Without s.rules: 10, 10, 25, 25, 100, on. */
  const R_ = (s, k, d) => (s && s.rules && s.rules[k] != null ? s.rules[k] : d);
  const KNOCK = (s) => R_(s, "knock", 10);

  /* ---------- optimal melds ---------- */
  // Every possible meld as a bitmask over the hand: sets of 3 and 4 (and each 3-subset of a 4-set), every run of 3+.
  function allMelds(cards) {
    const out = [],
      byRank = new Map(),
      bySuit = new Map();
    cards.forEach((c, i) => {
      const r = rank(c);
      if (!byRank.has(r)) byRank.set(r, []);
      byRank.get(r).push(i);
      if (!bySuit.has(c.s)) bySuit.set(c.s, []);
      bySuit.get(c.s).push(i);
    });
    const mask = (ix) => ix.reduce((m, i) => m | (1 << i), 0);
    for (const g of byRank.values())
      if (g.length >= 3) {
        out.push(mask(g));
        if (g.length === 4) for (let k = 0; k < 4; k++) out.push(mask(g.filter((_, j) => j !== k)));
      }
    for (const g of bySuit.values()) {
      if (g.length < 3) continue;
      const s = g.slice().sort((a, b) => rank(cards[a]) - rank(cards[b]));
      let chain = [s[0]];
      const flush = () => {
        for (let a = 0; a < chain.length; a++)
          for (let b = a + 2; b < chain.length; b++) out.push(mask(chain.slice(a, b + 1)));
      };
      for (let k = 1; k < s.length; k++) {
        if (rank(cards[s[k]]) === rank(cards[s[k - 1]]) + 1) chain.push(s[k]);
        else {
          flush();
          chain = [s[k]];
        }
      }
      flush();
    }
    return out;
  }
  const cache = new Map();
  // arrange(cards) -> {dw, melds:[[cards]], dead:[cards]} with the lowest possible deadwood (exact search).
  function arrange(cards) {
    const key = cards
      .map((c) => c.id)
      .sort((a, b) => a - b)
      .join(",");
    let hit = cache.get(key);
    if (!hit) {
      hit = solve(cards);
      if (cache.size > 30000) cache.clear();
      cache.set(key, hit);
    }
    // Map the cached answer (ids) back to this hand's card objects.
    const by = new Map(cards.map((c) => [c.id, c]));
    return {
      dw: hit.dw,
      melds: hit.melds.map((m) => m.map((id) => by.get(id))),
      dead: hit.dead.map((id) => by.get(id)),
    };
  }
  function solve(cards) {
    const n = cards.length;
    if (!n) return { dw: 0, melds: [], dead: [] };
    const P = cards.map(pts),
      M = allMelds(cards),
      byCard = Array.from({ length: n }, () => []);
    for (const m of M) for (let i = 0; i < n; i++) if (m & (1 << i)) byCard[i].push(m);
    const memo = new Int16Array(1 << n).fill(-1),
      pick = new Int32Array(1 << n);
    const go = (mask) => {
      if (!mask) return 0;
      if (memo[mask] >= 0) return memo[mask];
      const i = 31 - Math.clz32(mask & -mask);
      let best = P[i] + go(mask & ~(1 << i)),
        choice = 0;
      for (const m of byCard[i])
        if ((m & mask) === m) {
          const v = go(mask & ~m);
          if (v < best) {
            best = v;
            choice = m;
          }
        }
      memo[mask] = best;
      pick[mask] = choice;
      return best;
    };
    const full = (1 << n) - 1,
      dw = go(full);
    const melds = [],
      dead = [];
    let mask = full;
    while (mask) {
      const i = 31 - Math.clz32(mask & -mask),
        m = pick[mask];
      if (m) {
        const ids = [];
        for (let j = 0; j < n; j++) if (m & (1 << j)) ids.push(cards[j]);
        melds.push(ids.sort(byOrder).map((c) => c.id));
        mask &= ~m;
      } else {
        dead.push(cards[i].id);
        mask &= ~(1 << i);
      }
    }
    const order = new Map(cards.map((c) => [c.id, c]));
    dead.sort((a, b) => pts(order.get(b)) - pts(order.get(a)) || byOrder(order.get(a), order.get(b)));
    return { dw, melds, dead };
  }
  const deadwood = (cards) => arrange(cards).dw;
  const isSet = (m) => m.length > 0 && m.every((c) => rank(c) === rank(m[0]));
  function fits(card, meld) {
    if (!meld.length) return false;
    if (isSet(meld) && meld.length >= 3) return meld.length < 4 && rank(card) === rank(meld[0]);
    if (card.s !== meld[0].s) return false;
    const rs = meld.map(rank);
    return rank(card) === Math.min(...rs) - 1 || rank(card) === Math.max(...rs) + 1;
  }
  // Best lay-off sequence for the defender: the order of lay-offs that leaves the least deadwood (exact on small hands).
  function bestLayoff(hand, melds) {
    let best = { dw: deadwood(hand), seq: [] },
      nodes = 0;
    const rec = (h, ms, seq) => {
      if (++nodes > 4000) return;
      for (const c of h)
        for (let j = 0; j < ms.length; j++)
          if (fits(c, ms[j])) {
            const h2 = h.filter((x) => x.id !== c.id),
              ms2 = ms.map((m, k) => (k === j ? [...m, c].sort(byOrder) : m)),
              s2 = [...seq, { id: c.id, meld: j }],
              dw = deadwood(h2);
            if (dw < best.dw || (dw === best.dw && s2.length < best.seq.length)) best = { dw, seq: s2 };
            rec(h2, ms2, s2);
          }
    };
    rec(hand, melds, []);
    return best;
  }

  /* ---------- rules ---------- */
  function finish(s, winners, reason) {
    s.phase = "end";
    s.winners = winners;
    s.reason = reason;
    s.actor = -1;
  }
  function deal(s, H) {
    s.hand++;
    s.deck = H.deck52();
    s.h = [[], []];
    s.discard = [];
    for (let i = 0, n = R_(s, "hand", 10); i < n; i++) for (let p = 0; p < 2; p++) s.h[p].push(s.deck.pop());
    s.discard.push(s.deck.pop());
    s.phase = "offer";
    s.offer = 0;
    s.forceStock = false;
    s.actor = 1 - s.dealer;
    s.taken = null;
    s.knock = null;
    s.lay = [];
    s.seen = [];
    s.turns = 0;
    s.result = null;
  }
  function create(n, H, rules) {
    const s = {
      kind: "gin",
      h: [[], []],
      deck: [],
      discard: [],
      actor: 0,
      phase: "offer",
      winners: [],
      reason: "",
      last: "",
      lastPlayer: -1,
      dealer: Math.floor(H.rand() * 2),
      score: [0, 0],
      boxes: [0, 0],
      hand: 0,
      target: R_({ rules }, "target", 100),
      history: [],
      final: null,
      handOnly: false,
      ai: null,
    };
    if (rules) s.rules = rules;
    deal(s, H);
    return s;
  }
  function knockOptions(hand, c) {
    const rest = hand.filter((x) => x.id !== c.id);
    return arrange(rest).dw;
  }
  function legal(s, p) {
    if (s.phase === "hand") return [{ type: "next" }];
    if (p !== s.actor) return [];
    const hand = s.h[p];
    if (s.phase === "offer") return [{ type: "take" }, { type: "pass" }];
    if (s.phase === "draw") {
      const a = [];
      if (s.deck.length) a.push({ type: "draw" });
      if (!s.forceStock && s.discard.length) a.push({ type: "take" });
      return a;
    }
    if (s.phase === "discard") {
      const a = [];
      for (const c of hand) {
        if (c.id === s.taken) continue;
        a.push({ type: "discard", id: c.id });
        const dw = knockOptions(hand, c);
        if (dw === 0) a.push({ type: "gin", id: c.id });
        else if (dw <= KNOCK(s)) a.push({ type: "knock", id: c.id });
      }
      return a;
    }
    if (s.phase === "layoff") {
      const a = [];
      for (const c of hand)
        s.knock.melds.forEach((m, j) => {
          if (fits(c, m)) a.push({ type: "layoff", id: c.id, meld: j });
        });
      a.push({ type: "done" });
      return a;
    }
    return [];
  }
  // Fast validation (apply() uses it instead of enumerating legal()).
  function valid(s, p, a) {
    if (!a || typeof a.type !== "string") return false;
    const keys = Object.keys(a).filter((k) => a[k] !== undefined);
    const only = (...k) => keys.length === k.length && k.every((x) => keys.includes(x));
    if (s.phase === "hand") return a.type === "next" && only("type");
    if (p !== s.actor) return false;
    const has = (id) => Number.isInteger(id) && s.h[p].some((c) => c.id === id);
    if (s.phase === "offer") return (a.type === "take" || a.type === "pass") && only("type");
    if (s.phase === "draw")
      return only("type") && ((a.type === "draw" && s.deck.length > 0) || (a.type === "take" && !s.forceStock && s.discard.length > 0));
    if (s.phase === "discard") {
      if (!["discard", "knock", "gin"].includes(a.type) || !only("type", "id") || !has(a.id) || a.id === s.taken) return false;
      if (a.type === "discard") return true;
      const dw = knockOptions(s.h[p], s.h[p].find((c) => c.id === a.id));
      return a.type === "gin" ? dw === 0 : dw > 0 && dw <= KNOCK(s);
    }
    if (s.phase === "layoff") {
      if (a.type === "done") return only("type");
      return (
        a.type === "layoff" && only("type", "id", "meld") && has(a.id) && Number.isInteger(a.meld) &&
        !!s.knock.melds[a.meld] && fits(s.h[p].find((c) => c.id === a.id), s.knock.melds[a.meld])
      );
    }
    return false;
  }
  const takeCard = (s, p, id) => s.h[p].splice(s.h[p].findIndex((c) => c.id === id), 1)[0];
  function act(s, p, a, H) {
    const t = a.type;
    if (t === "next") return deal(s, H) || undefined;
    if (s.phase === "offer") {
      if (t === "take") {
        const c = s.discard.pop();
        s.h[p].push(c);
        s.taken = c.id;
        s.seen.push({ p, t: "take", id: c.id });
        s.phase = "discard";
        return;
      }
      s.seen.push({ p, t: "decline", id: s.discard.at(-1).id });
      s.offer++;
      if (s.offer === 1) s.actor = s.dealer;
      else {
        s.actor = 1 - s.dealer;
        s.phase = "draw";
        s.forceStock = true;
      }
      return;
    }
    if (s.phase === "draw") {
      if (t === "take") {
        const c = s.discard.pop();
        s.h[p].push(c);
        s.taken = c.id;
        s.seen.push({ p, t: "take", id: c.id });
      } else {
        if (s.discard.length) s.seen.push({ p, t: "decline", id: s.discard.at(-1).id });
        s.h[p].push(s.deck.pop());
        s.taken = null;
      }
      s.forceStock = false;
      s.phase = "discard";
      return;
    }
    if (s.phase === "discard") {
      const c = takeCard(s, p, a.id);
      s.discard.push(c);
      s.taken = null;
      s.turns++;
      if (t === "discard") {
        s.seen.push({ p, t: "discard", id: c.id });
        if (s.deck.length <= 2) return voidHand(s);
        s.actor = 1 - p;
        s.phase = "draw";
        return;
      }
      const ar = arrange(s.h[p]);
      s.knock = { p, gin: t === "gin", melds: ar.melds, dead: ar.dead, dw: ar.dw };
      s.lay = [];
      if (t === "gin") return scoreHand(s);
      s.phase = "layoff";
      s.actor = 1 - p;
      return;
    }
    if (s.phase === "layoff") {
      if (t === "layoff") {
        const c = takeCard(s, p, a.id);
        s.knock.melds[a.meld] = [...s.knock.melds[a.meld], c].sort(byOrder);
        s.lay.push({ id: c.id, meld: a.meld, card: c });
        return;
      }
      return scoreHand(s);
    }
  }
  function voidHand(s) {
    s.result = { hand: s.hand, kind: "void", winner: null, points: 0 };
    s.history.push({ hand: s.hand, kind: "void", winner: null, points: 0 });
    s.nextDealer = s.dealer;
    return endHand(s, null);
  }
  function scoreHand(s) {
    const k = s.knock,
      kp = k.p,
      dp = 1 - kp,
      def = arrange(s.h[dp]),
      kd = k.dw,
      dd = def.dw;
    let winner, points, kind;
    if (k.gin) {
      winner = kp;
      points = R_(s, "ginBonus", 25) + dd;
      kind = "gin";
    } else if (dd <= kd) {
      winner = dp;
      points = R_(s, "undercut", 25) + (kd - dd);
      kind = "undercut";
    } else {
      winner = kp;
      points = dd - kd;
      kind = "knock";
    }
    s.score[winner] += points;
    s.boxes[winner]++;
    s.result = {
      hand: s.hand,
      kind,
      knocker: kp,
      winner,
      points,
      kd,
      dd,
      knockMelds: k.melds,
      knockDead: k.dead,
      defMelds: def.melds,
      defDead: def.dead,
      lay: s.lay.map((x) => x.id),
    };
    s.history.push({ hand: s.hand, kind, winner, points, knocker: kp });
    s.nextDealer = 1 - s.dealer;
    return endHand(s, winner);
  }
  function endHand(s, winner) {
    if (s.handOnly) return finish(s, winner === null ? [] : [winner], s.result.kind);
    const w = winner !== null && s.score[winner] >= s.target ? winner : -1;
    if (w >= 0 || s.hand >= 60) {
      const g = w >= 0 ? w : s.score[0] === s.score[1] ? -1 : s.score[0] > s.score[1] ? 0 : 1;
      const shut = g >= 0 && s.score[1 - g] === 0;
      const box = R_(s, "boxes", true) ? 25 : 0,
        bonus = g >= 0 && box ? (shut ? 200 : 100) : 0;
      s.final = {
        winner: g,
        shutout: shut,
        bonus,
        points: s.score.slice(),
        boxes: s.boxes.map((b) => b * box),
        totals: s.score.map((x, i) => x + s.boxes[i] * box + (i === g ? bonus : 0)),
      };
      return finish(s, g >= 0 ? [g] : [], w >= 0 ? (shut ? "shutout" : "game") : "hand limit");
    }
    s.phase = "hand";
    s.actor = -1;
  }
  function apply(s, p, a, H) {
    if (a.type === "next") s.dealer = s.nextDealer ?? 1 - s.dealer;
    act(s, p, a, H);
  }

  /* ---------- what each player sees ---------- */
  function knownOpp(s, p) {
    const q = 1 - p,
      took = new Set(s.seen.filter((e) => e.p === q && e.t === "take").map((e) => e.id));
    return s.h[q].filter((c) => took.has(c.id));
  }
  function view(s, p) {
    const hand = s.h[p] || [],
      ar = arrange(hand),
      open = s.phase === "hand" || s.phase === "end";
    const v = {
      top: s.discard.slice(-1),
      dealer: s.dealer,
      score: s.score.slice(),
      boxes: s.boxes.slice(),
      handNo: s.hand,
      targetScore: s.target,
      taken: s.actor === p ? s.taken : null,
      forceStock: !!s.forceStock,
      offer: s.phase === "offer" ? s.offer : null,
      deadwood: ar.dw,
      mine: { melds: ar.melds.map((m) => m.map((c) => c.id)), dead: ar.dead.map((c) => c.id) },
      oppKnown: s.phase === "end" ? [] : knownOpp(s, p),
      knock:
        s.knock && (s.phase === "layoff" || open)
          ? { p: s.knock.p, gin: s.knock.gin, dw: s.knock.dw, melds: s.knock.melds, lay: s.lay.map((x) => x.id) }
          : null,
      result: open ? s.result : null,
      lastHand: s.history.length ? s.history[s.history.length - 1] : null,
      history: s.history.slice(-12),
      stats: {
        gin: [0, 1].map((i) => s.history.filter((x) => x.kind === "gin" && x.winner === i).length),
        undercut: [0, 1].map((i) => s.history.filter((x) => x.kind === "undercut" && x.winner === i).length),
      },
      final: s.final || null,
    };
    return v;
  }

  /* ---------- bots ---------- */
  // Public knowledge for seat p: dead cards (discard pile), what the opponent took, threw and declined.
  function knowledge(s, p) {
    const q = 1 - p,
      opp = knownOpp(s, p);
    const threw = s.seen.filter((e) => e.p === q && (e.t === "discard" || e.t === "decline")).map((e) => e.id);
    return { opp, oppIds: new Set(opp.map((c) => c.id)), threw: new Set(threw), pile: new Set(s.discard.map((c) => c.id)) };
  }
  const cardOfId = (id) => ({ s: SU[Math.floor(id / 13)], v: id % 13, id });
  // How much the opponent probably wants card c (positive = dangerous to discard).
  function danger(c, K) {
    let d = 0;
    const r = rank(c);
    for (const o of K.opp) {
      if (rank(o) === r) d += 3;
      else if (o.s === c.s && Math.abs(rank(o) - r) === 1) d += 2.2;
      else if (o.s === c.s && Math.abs(rank(o) - r) === 2) d += 1;
    }
    for (const id of K.threw) {
      const o = cardOfId(id);
      if (rank(o) === r) d -= 1.4;
      else if (o.s === c.s && Math.abs(rank(o) - r) <= 1) d -= 0.6;
    }
    return d;
  }
  // How useful card c is to keep (pairs and near-runs whose missing cards are still live).
  function potential(c, hand, K) {
    let v = 0;
    const r = rank(c);
    const live = (rr, ss) => {
      if (rr < 1 || rr > 13) return 0;
      const id = SU.indexOf(ss) * 13 + (rr === 1 ? 12 : rr - 2);
      return K && K.pile.has(id) ? 0 : 1;
    };
    for (const o of hand) {
      if (o.id === c.id) continue;
      if (rank(o) === r) v += 1.2 * Math.max(0.3, SU.filter((x) => x !== c.s && x !== o.s && live(r, x)).length / 2);
      else if (o.s === c.s) {
        const g = Math.abs(rank(o) - r);
        if (g === 1) v += 0.7 * (live(Math.min(r, rank(o)) - 1, c.s) + live(Math.max(r, rank(o)) + 1, c.s));
        else if (g === 2) v += 0.8 * live((r + rank(o)) / 2, c.s);
      }
    }
    return v;
  }
  function discardPlan(s, p, cfg, K) {
    const hand = s.h[p],
      opts = hand.filter((c) => c.id !== s.taken);
    if (cfg.L <= 0) {
      // casual and normal: the highest unmatched card (casual sometimes another unmatched card)
      const ar = arrange(hand),
        dead = ar.dead.filter((c) => c.id !== s.taken);
      let c = dead[0] || opts.slice().sort((a, b) => pts(b) - pts(a))[0];
      if (cfg.level === "casual" && dead.length > 1 && cfg.rand() < 0.3) c = dead[Math.floor(cfg.rand() * dead.length)];
      return [{ c, dw: c && dead.length ? ar.dw - pts(c) : knockOptions(hand, c), score: 0 }];
    }
    const wd = cfg.L >= 2 ? 0.9 - 0.3 * cfg.risk : 0,
      wp = cfg.L >= 2 ? 0.85 : 0.6;
    return opts
      .map((c) => {
        const rest = hand.filter((x) => x.id !== c.id),
          dw = arrange(rest).dw;
        return { c, dw, score: -dw - wp * potential(c, rest, K) - wd * Math.max(0, danger(c, K)) + pts(c) * 0.02 };
      })
      .sort((a, b) => b.score - a.score);
  }
  // Knock with dw (after the planned discard)? Persona and level change the waiting game a little.
  function wantKnock(s, p, dw, cfg) {
    if (dw === 0) return true;
    if (dw > KNOCK(s)) return false;
    if (cfg.L <= 0) return true;
    const stock = s.deck.length;
    if (cfg.persona === "bold" && dw > 4 && stock > 14 && s.turns < 10) return false;
    if (cfg.persona === "cautious") return true;
    if (cfg.persona === "tricky" && dw > 7 && stock > 18) return false;
    return true;
  }
  function policy(s, p, legal, cfg, H) {
    const hand = s.h[p],
      K = knowledge(s, p);
    if (s.phase === "hand") return legal[0];
    if (s.phase === "offer" || s.phase === "draw") {
      const top = s.discard.at(-1),
        takeOk = legal.some((a) => a.type === "take"),
        other = legal.find((a) => a.type !== "take");
      if (!takeOk || !top) return other;
      const now = cfg.L <= 0 ? arrange(hand) : null,
        with11 = arrange([...hand, top]),
        melded = with11.melds.some((m) => m.some((c) => c.id === top.id));
      if (cfg.L <= 0) {
        if (melded && (cfg.level !== "casual" || cfg.rand() < 0.8)) return legal.find((a) => a.type === "take");
        return other;
      }
      // normal: take when the card joins a meld and lowers deadwood after the best discard
      const after = Math.min(
        ...hand.map((c) => arrange([...hand.filter((x) => x.id !== c.id), top]).dw),
      );
      const cur = arrange(hand).dw;
      if (melded && after < cur) return legal.find((a) => a.type === "take");
      if (cfg.L >= 2 && pts(top) <= 2 && after <= cur - 6) return legal.find((a) => a.type === "take");
      void now;
      return other;
    }
    if (s.phase === "discard") {
      const plan = discardPlan(s, p, cfg, K),
        best = cfg.level === "casual" ? plan[0] : plan[0];
      const c = best.c;
      if (wantKnock(s, p, best.dw, cfg)) {
        const t = best.dw === 0 ? "gin" : "knock";
        const a = legal.find((x) => x.type === t && x.id === c.id);
        if (a) return a;
      }
      // a different discard may allow a knock (normal and above look for it)
      if (cfg.L >= 1) {
        const k = legal
          .filter((x) => x.type === "gin" || x.type === "knock")
          .map((x) => ({ x, dw: knockOptions(hand, hand.find((c) => c.id === x.id)) }))
          .sort((a, b) => a.dw - b.dw)[0];
        if (k && wantKnock(s, p, k.dw, cfg)) return k.x;
      }
      return legal.find((x) => x.type === "discard" && x.id === c.id) || legal[0];
    }
    if (s.phase === "layoff") {
      const done = legal.find((a) => a.type === "done");
      if (cfg.level === "casual") return legal.find((a) => a.type === "layoff") || done;
      const b = bestLayoff(hand, s.knock.melds);
      if (!b.seq.length) return done;
      const f = b.seq[0];
      return legal.find((a) => a.type === "layoff" && a.id === f.id && a.meld === f.meld) || done;
    }
    return legal[0];
  }
  // Determinised world for seat p: the opponent's unknown cards and the stock are re-dealt from the unseen cards.
  function sampleWorld(s, p, rand) {
    const q = 1 - p,
      K = knowledge(s, p);
    const all = [];
    for (let i = 0; i < 52; i++) all.push(cardOfId(i));
    const known = new Set([...s.h[p].map((c) => c.id), ...s.discard.map((c) => c.id), ...K.oppIds]);
    const real = new Map([...s.h[q], ...s.deck].map((c) => [c.id, c]));
    const pool = all.filter((c) => !known.has(c.id)).map((c) => ({ ...(real.get(c.id) || c) }));
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const w = clone(s);
    const need = s.h[q].length - K.opp.length;
    w.h[q] = [...K.opp.map((c) => ({ ...c })), ...pool.splice(0, need)];
    w.deck = pool.splice(0, s.deck.length);
    w.handOnly = true;
    w.ai = [{ level: "rollout" }, { level: "rollout" }];
    return w;
  }
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const ROLL_H = { deck52: () => [], rand: Math.random };
  // Very fast policy for playouts (search and post-match analysis): no legal() enumeration.
  function quick(w, p) {
    const hand = w.h[p],
      top = w.discard[w.discard.length - 1];
    if (w.phase === "offer" || w.phase === "draw") {
      const ok = top && !(w.phase === "draw" && w.forceStock);
      if (ok && arrange([...hand, top]).melds.some((m) => m.some((c) => c.id === top.id))) return { type: "take" };
      return { type: w.phase === "offer" ? "pass" : "draw" };
    }
    if (w.phase === "discard") {
      const ar = arrange(hand),
        dead = ar.dead.filter((c) => c.id !== w.taken);
      let c = dead[0],
        dw;
      if (c) dw = ar.dw - pts(c);
      else {
        let best = null;
        for (const x of hand)
          if (x.id !== w.taken) {
            const d = knockOptions(hand, x);
            if (!best || d < best.d) best = { x, d };
          }
        c = best.x;
        dw = best.d;
      }
      return { type: dw === 0 ? "gin" : dw <= KNOCK(w) ? "knock" : "discard", id: c.id };
    }
    if (w.phase === "layoff") {
      for (const c of arrange(hand).dead)
        for (let j = 0; j < w.knock.melds.length; j++) if (fits(c, w.knock.melds[j])) return { type: "layoff", id: c.id, meld: j };
      return { type: "done" };
    }
    return { type: "next" };
  }
  function playout(w, me, cap = 90) {
    let n = 0;
    while (w.phase !== "end" && w.phase !== "hand" && n++ < cap) act(w, w.actor, quick(w, w.actor), ROLL_H);
    if (w.phase !== "end" && w.phase !== "hand") return (deadwood(w.h[1 - me]) - deadwood(w.h[me])) * 0.4;
    const r = w.result;
    if (!r || r.winner === null) return 0;
    return r.winner === me ? r.points : -r.points;
  }
  // Expert: exact one-draw lookahead over every card it has not seen, opponent modelling from public picks and
  // discards, and a determinised check of the knock (opponent hands sampled from unseen cards, best lay-offs).
  function unseen(s, p) {
    const K = knowledge(s, p),
      known = new Set([...s.h[p].map((c) => c.id), ...s.discard.map((c) => c.id), ...K.oppIds]);
    const out = [];
    for (let i = 0; i < 52; i++) if (!known.has(i)) out.push(cardOfId(i));
    return out;
  }
  // Expected best deadwood after drawing one unseen card and discarding the best card.
  function lookahead(hand10, pool, limit = 10) {
    let sum = 0,
      knock = 0;
    for (const u of pool) {
      const h = [...hand10, u],
        ar = arrange(h);
      // best discard of 11: the highest unmatched card (exact when one exists), else the best melded card
      let d = ar.dead.length ? ar.dw - pts(ar.dead[0]) : Math.min(...h.map((x) => knockOptions(h, x)));
      sum += d;
      if (d <= limit) knock++;
    }
    return { dw: sum / Math.max(1, pool.length), knock: knock / Math.max(1, pool.length) };
  }
  function knockValue(s, p, cardId, H, n = 24) {
    const hand = s.h[p].filter((c) => c.id !== cardId),
      ar = arrange(hand),
      q = 1 - p,
      K = knowledge(s, p);
    const pool = unseen(s, p).filter((c) => c.id !== cardId),
      need = s.h[q].length - K.opp.length;
    let total = 0,
      under = 0;
    for (let k = 0; k < n; k++) {
      const bag = pool.slice();
      for (let i = 0; i < need; i++) {
        const j = i + Math.floor(H.rand() * (bag.length - i));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      const opp = [...K.opp, ...bag.slice(0, need)];
      const dd = ar.dw === 0 ? deadwood(opp) : bestLayoff(opp, ar.melds.map((m) => m.slice())).dw;
      if (ar.dw === 0) total += R_(s, "ginBonus", 25) + dd;
      else if (dd <= ar.dw) {
        total -= R_(s, "undercut", 25) + ar.dw - dd;
        under++;
      } else total += dd - ar.dw;
    }
    return { ev: total / n, under: under / n };
  }
  function expert(s, p, legal, cfg, H) {
    const hand = s.h[p],
      K = knowledge(s, p),
      pool = unseen(s, p);
    if (s.phase === "offer" || s.phase === "draw") {
      const takeA = legal.find((a) => a.type === "take"),
        other = legal.find((a) => a.type !== "take");
      if (!takeA) return other;
      const top = s.discard[s.discard.length - 1],
        withTop = [...hand, top];
      const vTake = Math.min(...hand.map((x) => arrange(withTop.filter((c) => c.id !== x.id)).dw));
      // drawing from the stock: average over unseen cards of the best result
      let vStock = 0;
      for (const u of pool) {
        const h = [...hand, u],
          ar = arrange(h);
        vStock += ar.dead.length ? ar.dw - pts(ar.dead[0]) : 0;
      }
      vStock /= Math.max(1, pool.length);
      const melded = arrange(withTop).melds.some((m) => m.some((c) => c.id === top.id));
      const leak = melded ? 0.6 : 1.6; // taking a card tells the opponent what you collect
      return vTake + leak < vStock ? takeA : other;
    }
    if (s.phase === "discard") {
      const opts = hand.filter((c) => c.id !== s.taken);
      const wd = 0.9 - 0.35 * cfg.risk;
      const scored = opts
        .map((c) => {
          const rest = hand.filter((x) => x.id !== c.id);
          return { c, rest, dw: arrange(rest).dw };
        })
        .sort((a, b) => a.dw - b.dw)
        .slice(0, 5)
        .map((x) => {
          const la = lookahead(x.rest, pool.filter((u) => u.id !== x.c.id), KNOCK(s));
          return { ...x, la, score: -la.dw + 8 * la.knock - 1.3 * wd * Math.max(0, danger(x.c, K)) - 0.15 * x.dw };
        })
        .sort((a, b) => b.score - a.score);
      const best = scored[0];
      // knock / gin with the best knocking discard if it pays
      const knocks = opts
        .map((c) => ({ c, dw: knockOptions(hand, c) }))
        .filter((x) => x.dw <= KNOCK(s))
        .sort((a, b) => a.dw - b.dw);
      if (knocks.length) {
        const k = knocks[0];
        if (k.dw === 0) return legal.find((a) => a.type === "gin" && a.id === k.c.id);
        const kv = knockValue(s, p, k.c.id, H);
        const late = s.deck.length < 10;
        const patience = cfg.persona === "bold" ? 6 : cfg.persona === "cautious" ? -4 : 0;
        if (kv.ev > patience && (kv.under < 0.35 || late || kv.ev > 8))
          return legal.find((a) => a.type === "knock" && a.id === k.c.id);
      }
      return legal.find((a) => a.type === "discard" && a.id === best.c.id) || policy(s, p, legal, cfg, H);
    }
    return policy(s, p, legal, cfg, H);
  }
  function bot(s, p, legal, H) {
    // between hands any seat (or a driver with no seat, actor -1) may start the next hand
    if (s.phase === "hand" || !(p >= 0 && p < 2)) return legal.find((a) => a.type === "next") || legal[0];
    const cfg = B.config(s, p);
    cfg.rand = H.rand;
    if (cfg.level === "rollout") {
      const q = quick(s, p);
      return legal.find((a) => a.type === q.type && a.id === q.id && a.meld === q.meld) || policy(s, p, legal, cfg, H);
    }
    if (cfg.level === "expert") return expert(s, p, legal, cfg, H);
    return policy(s, p, legal, cfg, H);
  }


  /* ---------- Coach Max (tutorial lessons, practice hints, drills, post-match review) ---------- */
  // Hints from what the player can see (view), never from hidden cards.
  function recommendView(v) {
    const legal = (v && v.legal) || [];
    if (!legal.length) return null;
    const hand = v.hand || [];
    const K = { opp: v.oppKnown || [], oppIds: new Set(), threw: new Set(), pile: new Set() };
    const find = (t, id, meld) => legal.find((a) => a.type === t && (id === undefined || a.id === id) && (meld === undefined || a.meld === meld));
    if (v.phase === "hand") return legal[0];
    if (v.phase === "offer" || v.phase === "draw") {
      const top = v.top && v.top[0],
        take = find("take"),
        other = legal.find((a) => a.type !== "take");
      if (!take || !top) return other || legal[0];
      const cur = arrange(hand).dw,
        after = Math.min(...hand.map((c) => arrange([...hand.filter((x) => x.id !== c.id), top]).dw));
      const melded = arrange([...hand, top]).melds.some((m) => m.some((c) => c.id === top.id));
      return melded && after < cur ? take : other || take;
    }
    if (v.phase === "discard") {
      const opts = hand.filter((c) => c.id !== v.taken);
      const scored = opts
        .map((c) => {
          const rest = hand.filter((x) => x.id !== c.id);
          return { c, dw: arrange(rest).dw, score: -arrange(rest).dw - 0.85 * potential(c, rest, K) - 0.6 * Math.max(0, danger(c, K)) + pts(c) * 0.02 };
        })
        .sort((a, b) => b.score - a.score);
      const g = scored.filter((x) => x.dw === 0)[0];
      if (g) return find("gin", g.c.id);
      const k = scored.filter((x) => x.dw <= 10).sort((a, b) => a.dw - b.dw)[0];
      if (k) return find("knock", k.c.id);
      return find("discard", scored[0].c.id) || legal[0];
    }
    if (v.phase === "layoff" && v.knock) {
      const b = bestLayoff(hand, v.knock.melds.map((m) => m.slice()));
      const f = b.seq[0];
      return (f && find("layoff", f.id, f.meld)) || find("done");
    }
    return legal[0];
  }
  const cardIn = (v, id) => (v.hand || []).find((c) => c.id === id) || null;
  function why(v, a) {
    if (!a) return "";
    const c = a.id !== undefined ? cardIn(v, a.id) : null,
      top = v.top && v.top[0];
    const rest = c ? (v.hand || []).filter((x) => x.id !== c.id) : null;
    switch (a.type) {
      case "take":
        return "Take the " + label(top) + ". It joins cards you already hold in a meld, so your deadwood goes down.";
      case "draw":
        return "Draw from the stock. The " + label(top) + " does not fit with your cards, and taking it would show Max what you collect.";
      case "pass":
        return "Pass. The " + label(top) + " does not join a meld in your hand.";
      case "discard":
        return "Throw away the " + label(c) + ". It is not part of a meld and it costs " + pts(c) + " points. Your deadwood becomes " + arrange(rest).dw + ".";
      case "knock":
        return "Knock and discard the " + label(c) + ". Your deadwood is then " + arrange(rest).dw + ", which is 10 or less, so you can end the hand before Max improves.";
      case "gin":
        return "Go gin: discard the " + label(c) + " and every other card is in a meld. Gin earns 25 extra points and Max cannot lay off.";
      case "layoff":
        return "Lay off the " + label(c) + " on Max's meld. It fits there, so it no longer counts against you.";
      case "done":
        return "None of your other cards fit on Max's melds. Tap Done to score the hand.";
      case "next":
        return "Start the next hand.";
    }
    return "";
  }
  function nudge(v, a) {
    if (!a) return "Count your deadwood: the points of the cards that are not in a meld.";
    if (a.type === "take" || a.type === "draw" || a.type === "pass")
      return "Look at the top card of the discard pile. Does it make a set or a run with cards you hold?";
    if (a.type === "knock") return "Count your deadwood after a discard. Is it 10 or less?";
    if (a.type === "gin") return "Can you discard a card and have every other card in a meld?";
    if (a.type === "layoff" || a.type === "done") return "Look at Max's melds. Does one of your loose cards extend a set or a run?";
    return "Keep your melds together. Which loose card costs you the most points?";
  }
  function judge(v, a) {
    const rec = recommendView(v);
    if (!rec || !a || (rec.type === a.type && rec.id === a.id && rec.meld === a.meld)) return null;
    if (a.type === "discard" && rec.type === "knock") return "You could have knocked here: your deadwood was low enough.";
    if (a.type === "discard" && rec.type === "gin") return "You had gin! Every card but one was in a meld.";
    if (a.type === "discard" && rec.type === "discard") {
      const c = cardIn(v, a.id),
        b = cardIn(v, rec.id);
      const dwA = arrange(v.hand.filter((x) => x.id !== a.id)).dw,
        dwB = arrange(v.hand.filter((x) => x.id !== rec.id)).dw;
      if (dwA > dwB) return "Throwing the " + label(c) + " keeps more deadwood than throwing the " + label(b) + ".";
      return null;
    }
    if (a.type === "draw" && rec.type === "take") return "The discard would have joined a meld in your hand.";
    if (a.type === "done" && rec.type === "layoff") return "One of your cards still fitted on Max's melds.";
    return null;
  }
  // Positions for lessons and drills: exact cards for the player, the upcard, optional known opponent cards;
  // everything else is dealt from a seeded shuffle, so a position is the same every time.
  const CODE = (x) => ({ r: x.slice(0, -1), s: x.slice(-1) });
  function position(spec) {
    return () => {
      const E = ENGINE();
      const s = E.create("gin", 2, spec.seed || 2026);
      const pool = [...s.deck, ...s.h[0], ...s.h[1], ...s.discard].sort((a, b) => a.id - b.id);
      const pick = (code) => {
        const q = CODE(code),
          i = pool.findIndex((c) => c.r === q.r && c.s === q.s);
        if (i < 0) throw Error("Gin position: card unavailable " + code);
        return pool.splice(i, 1)[0];
      };
      const mine = spec.hand.map(pick),
        opp = (spec.opp || []).map(pick),
        top = spec.top ? pick(spec.top) : null,
        under = (spec.under || []).map(pick);
      const r = B.rng(spec.seed || 2026);
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      while (opp.length < (spec.oppCount || 10)) opp.push(pool.pop());
      const stock = spec.stock === undefined ? 31 - under.length : spec.stock;
      const deck = pool.splice(0, Math.min(stock, pool.length));
      Object.assign(s, {
        h: [mine, opp],
        deck,
        discard: [...pool, ...under, ...(top ? [top] : [])],
        phase: spec.phase,
        actor: 0,
        dealer: spec.dealer === undefined ? 1 : spec.dealer,
        offer: spec.phase === "offer" ? 0 : null,
        forceStock: false,
        taken: spec.taken ? mine.find((c) => c.r === CODE(spec.taken).r && c.s === CODE(spec.taken).s).id : null,
        knock: null,
        lay: [],
        seen: (spec.seen || []).map(([p, t, code]) => ({ p, t, id: [...mine, ...opp, ...under, top].find((c) => c && c.r === CODE(code).r && c.s === CODE(code).s).id })),
        turns: spec.turns || 4,
        result: null,
        handOnly: true,
        hand: 1,
        rev: 0,
        winners: [],
        last: "",
        lastPlayer: -1,
      });
      if (spec.knock) {
        // the opponent knocked: their melds (exact cards) and deadwood cards are in opp
        const ar = arrange(opp);
        s.knock = { p: 1, gin: false, melds: ar.melds, dead: ar.dead, dw: ar.dw };
      }
      return s;
    };
  }
  const TOPICS = [
    "Reach 100 points before your opponent. You win a hand by knocking with less deadwood than your opponent, or by going gin.",
    "52 cards, ten each. A meld is three or four cards of one rank, or three or more cards in a row of one suit. Ace is low. Cards outside melds are deadwood: Ace 1, number cards their value, J, Q and K 10.",
    "Each turn draw one card, from the stock or the top of the discard pile, then discard one. With 10 or less deadwood you may knock; with none you go gin. After a knock the other player lays off cards on the knocker's melds.",
    "Throw away high unmatched cards early. Watch which cards your opponent picks up and do not feed them. Knock as soon as your deadwood is low, unless you are close to gin.",
  ];
  const GOAL = "Win hands by knocking with low deadwood or by going gin, and reach 100 points first.";
  const LAY = { hand: ["8♥", "K♣", "Q♠", "2♦", "2♥", "9♠", "J♠", "4♣", "A♦", "10♣"], opp: ["5♥", "6♥", "7♥", "3♠", "3♦", "3♣", "10♦", "J♦", "Q♦", "A♣"] };
  const LAY_SPEC = { seed: 16, phase: "layoff", knock: true, hand: LAY.hand, opp: LAY.opp };
  const layMeld = () => position(LAY_SPEC)().knock.melds.findIndex((m) => m.some((c) => c.r === "7" && c.s === "♥"));
  function lessons(K) {
    const { q, option } = K;
    const C = (x) => CODE(x);
    const TAGS = ["meld-timing", "meld-timing", "deadwood", "knock-timing", "knock-timing", "deadwood"];
    return [
      q(
        "Take the upcard or pass",
        "The deal is done and the upcard is 7♥. You hold 7♣ and 7♦. Take the upcard or pass?",
        "7♥ makes a set with 7♣ and 7♦, so taking it turns three loose cards into a meld.",
        position({ seed: 11, phase: "offer", hand: ["7♣", "7♦", "K♠", "Q♥", "9♣", "4♠", "2♦", "J♦", "5♣", "8♥"], top: "7♥" }),
        [option("Take 7♥", "take"), option("Pass", "pass")],
        0,
      ),
      q(
        "Draw or take the discard",
        "You hold 5♠ 6♠ and the discard pile shows 4♠. Take the 4♠ or draw from the stock?",
        "4♠ completes the run 4♠ 5♠ 6♠. A card that finishes a meld is worth taking from the discard pile.",
        position({ seed: 12, phase: "draw", hand: ["5♠", "6♠", "K♣", "Q♦", "9♥", "J♠", "2♣", "8♦", "10♥", "3♥"], top: "4♠" }),
        [option("Draw from the stock", "draw"), option("Take 4♠", "take")],
        1,
      ),
      q(
        "Throw your highest loose card",
        "You have two melds and five loose cards: K♣, 9♦, 3♥, 2♠ and A♣. Which card should you discard?",
        "K♣ is not in a meld and costs 10 points, the most of your loose cards. Throwing it lowers your deadwood the most.",
        position({ seed: 13, phase: "discard", hand: ["4♠", "5♠", "6♠", "8♣", "8♥", "8♦", "K♣", "9♦", "3♥", "2♠", "A♣"] }),
        [option("Discard 2♠", "discard", C("2♠")), option("Discard K♣", "discard", C("K♣")), option("Discard 8♣", "discard", C("8♣"))],
        1,
      ),
      q(
        "Knock with 10 or less",
        "After you discard K♦ your loose cards are 3♣, 2♥ and A♠: 6 points. What is the strongest move?",
        "With 6 deadwood (10 or less) you may knock: discard K♦ face down and end the hand while Max still holds many points.",
        position({ seed: 14, phase: "discard", hand: ["4♠", "5♠", "6♠", "7♠", "9♣", "9♥", "9♦", "K♦", "3♣", "2♥", "A♠"] }),
        [option("Discard K♦ and keep playing", "discard", C("K♦")), option("Knock, discarding K♦", "knock", C("K♦")), option("Gin with K♦", "gin", C("K♦"))],
        1,
      ),
      q(
        "Go gin",
        "Discard 8♣ and every other card is in a meld. What do you do?",
        "No deadwood at all is gin. Gin scores 25 extra points plus Max's deadwood, and Max cannot lay off.",
        position({ seed: 15, phase: "discard", hand: ["2♥", "3♥", "4♥", "5♥", "J♠", "J♦", "J♣", "6♦", "7♦", "8♦", "8♣"] }),
        [option("Knock, discarding 8♣", "knock", C("8♣")), option("Go gin, discarding 8♣", "gin", C("8♣")), option("Discard 8♣", "discard", C("8♣"))],
        1,
      ),
      q(
        "Lay off after a knock",
        "Max knocked with the run 5♥ 6♥ 7♥ among his melds. You hold 8♥. What should you do with it?",
        "8♥ extends Max's run 5♥ 6♥ 7♥. Laying it off removes 8 points from your deadwood.",
        position(LAY_SPEC),
        [option("Lay off 8♥ on the run", "layoff", C("8♥"), { meld: layMeld() }), option("Done: keep 8♥", "done")],
        0,
      ),
    ].map((x, i) => Object.assign(x, { tag: TAGS[i] }));
  }
  // Practice drills (dev/coach-drills-verify.cjs plays every option out many times with the cards Max cannot see
  // shuffled: the answer must win the hand more often).
  function drills(K) {
    const { option } = K;
    const C = (x) => CODE(x);
    return [
      {
        id: "dr-dw-gin1",
        tag: "deadwood",
        game: "gin",
        ask: "You hold two melds and five loose cards: K♥, 9♠, 6♥, 2♦ and A♥. Which card do you discard?",
        explain: "K♥ is the loose card that costs the most. Throwing it cuts your deadwood by 10 and brings a knock closer.",
        build: position({ seed: 31, phase: "discard", turns: 3, hand: ["3♣", "4♣", "5♣", "Q♠", "Q♥", "Q♦", "K♥", "9♠", "6♥", "2♦", "A♥"] }),
        options: [option("Discard 2♦", "discard", C("2♦")), option("Discard K♥", "discard", C("K♥")), option("Discard Q♠", "discard", C("Q♠"))],
        good: 1,
        check: "rollout",
      },
      {
        id: "dr-dw-gin2",
        tag: "deadwood",
        game: "gin",
        ask: "Your run 7♦ 8♦ 9♦ 10♦ is complete. Which card do you discard: K♠, 10♦ or J♣?",
        explain: "Keep the run together and throw K♠, the highest loose card. Breaking the run or the pair of jacks leaves more deadwood.",
        build: position({ seed: 32, phase: "discard", turns: 3, hand: ["7♦", "8♦", "9♦", "10♦", "J♣", "J♥", "5♠", "K♠", "4♥", "3♣", "A♠"] }),
        options: [option("Discard 10♦", "discard", C("10♦")), option("Discard J♣", "discard", C("J♣")), option("Discard K♠", "discard", C("K♠"))],
        good: 2,
        check: "rollout",
      },
      {
        id: "dr-kt-gin1",
        measure: "points",
        tag: "knock-timing",
        game: "gin",
        ask: "Discarding K♠ leaves every other card in a meld. Discarding 4♣ lets you knock with 10. Which is better?",
        explain: "Gin can never be undercut and scores 25 extra. A knock with 10 deadwood can lose to an undercut.",
        build: position({ seed: 33, phase: "discard", turns: 5, hand: ["A♣", "2♣", "3♣", "4♣", "7♠", "7♥", "7♦", "9♥", "10♥", "J♥", "K♠"] }),
        options: [option("Knock, discarding 4♣", "knock", C("4♣")), option("Go gin, discarding K♠", "gin", C("K♠"))],
        good: 1,
        check: "rollout",
      },
      {
        id: "dr-kt-gin2",
        measure: "points",
        tag: "knock-timing",
        game: "gin",
        ask: "Only 3 cards are left in the stock. Discard K♣ and only A♥ is outside your melds. Knock now, or keep playing for gin?",
        explain: "You will not draw again: after Max's turn only two cards are left and the hand is void. Knock now with 1 deadwood and take the points.",
        build: position({ seed: 34, phase: "discard", turns: 12, stock: 3, hand: ["5♠", "6♠", "7♠", "Q♣", "Q♦", "Q♥", "8♦", "9♦", "10♦", "A♥", "K♣"] }),
        options: [option("Discard K♣ and keep playing", "discard", C("K♣")), option("Knock, discarding K♣", "knock", C("K♣"))],
        good: 1,
        check: "rollout",
      },
      {
        id: "dr-mt-gin1",
        tag: "meld-timing",
        game: "gin",
        ask: "The discard pile shows 9♣. You hold 9♥ and 9♠. Take the 9♣ or draw from the stock?",
        explain: "9♣ completes a set of nines at once. A card from the stock only helps you sometimes.",
        build: position({ seed: 35, phase: "draw", turns: 2, hand: ["9♥", "9♠", "K♦", "Q♣", "J♠", "2♥", "3♦", "6♣", "7♥", "4♠"], top: "9♣" }),
        options: [option("Draw from the stock", "draw"), option("Take 9♣", "take")],
        good: 1,
        check: "rollout",
      },
    ];
  }
  // Post-match review: each hand is played out to its end; score = 0.5 + points margin / 80 (clamped).
  const analyzer = {
    labels: { oppKnown: "Opponent took from the discard" },
    memory: true,
    public: ["discard"],
    maxSamples: 16,
    scrub(s) {
      s.handOnly = true;
      s.ai = [{ level: "rollout" }, { level: "rollout" }];
    },
    score(s, seat) {
      const r = s.result;
      if (s.phase !== "end" || !r || r.winner === null || r.winner === undefined) return 0.5;
      const m = r.winner === seat ? r.points : -r.points;
      return Math.max(0, Math.min(1, 0.5 + m / 80));
    },
    tag(ctx) {
      const a = ctx.a || {},
        b = ctx.b || {},
        v = ctx.view || {};
      const k = (x) => x.type === "knock" || x.type === "gin";
      if (k(a) || k(b)) return "knock-timing";
      if (["take", "draw", "pass"].includes(a.type)) return "meld-timing";
      if (a.type === "layoff" || a.type === "done") return "deadwood";
      if (a.type === "discard" && b.type === "discard" && v.hand) {
        const dw = (id) => arrange(v.hand.filter((c) => c.id !== id)).dw;
        return dw(a.id) > dw(b.id) ? "deadwood" : "card-memory";
      }
      return "deadwood";
    },
  };
  // Coach Max practice table (tutorial.html): K = {row, pill, el, nameOf}
  function practiceBoard(v, node, K) {
    const m = K.el("div", "coach-metrics");
    K.pill(m, "Cards to draw: " + v.stock);
    K.pill(m, "Your deadwood: " + v.deadwood);
    K.pill(m, "Your melds: " + v.mine.melds.length);
    node.append(m);
    if (v.knock && v.phase === "layoff") v.knock.melds.forEach((mm, i) => K.row(node, "Max's meld " + (i + 1), mm));
    K.row(node, v.phase === "offer" ? "Upcard" : "Discard pile", v.top);
    if (v.oppKnown && v.oppKnown.length) K.row(node, "Max holds (taken from the discard)", v.oppKnown);
    if (v.mine.melds.length) {
      const byId = new Map(v.hand.map((c) => [c.id, c]));
      v.mine.melds.forEach((ids, i) => K.row(node, "Your meld " + (i + 1), ids.map((id) => byId.get(id))));
    }
  }
  function actionLabel(a, v, hide) {
    const c = a.id !== undefined ? cardIn(v, a.id) : null,
      top = v.top && v.top[0];
    switch (a.type) {
      case "take":
        return "Take " + label(top) + " from the discard pile";
      case "draw":
        return "Draw from the stock";
      case "pass":
        return "Pass";
      case "discard":
        return "Discard " + (hide ? "a card" : label(c));
      case "knock":
        return "Knock, discarding " + label(c);
      case "gin":
        return "Go gin, discarding " + label(c);
      case "layoff":
        return "Lay off " + label(c) + " on meld " + (a.meld + 1);
      case "done":
        return "Done laying off";
      case "next":
        return "Next hand";
    }
    return "";
  }
  const coach = {
    seats: 2,
    board: practiceBoard,
    label: actionLabel,
    topics: TOPICS,
    goal: GOAL,
    // practice and lessons: one hand is one match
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
    id: "gin",
    name: "Gin Rummy",
    nameRu: "Джин рамми",
    compatible: (n) => n === 2,
    create,
    legal,
    apply,
    view,
    bot,
    valid,
    coach,
    analyzer,
    lib: { rank, pts, label, arrange, solve, deadwood, allMelds, fits, isSet, bestLayoff, knowledge, danger, potential, sampleWorld, playout, policy, quick, act },
  };
  root.CUGin = mod;
  if (root.CUCoachAnalyzer && root.CUCoachAnalyzer.register) root.CUCoachAnalyzer.register("gin", analyzer);
  const E = ENGINE();
  if (E && E.register && !(E.module && E.module("gin"))) E.register(mod);
  if (typeof module !== "undefined" && module.exports) module.exports = mod;
})(typeof window === "undefined" ? globalThis : window);

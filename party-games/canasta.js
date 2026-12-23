/* Card Universe 7.2 — Canasta, a PartyEngine game module (classic rules, bots, Coach Max content).
   Loaded after party-engine.js and party-games/bots.js (browser: games-meta.js loader; Node: party-games/index.js).

   Rules (classic Canasta, shown in the rules modal from games-meta.js):
   - Two 52-card decks and four jokers (108 cards). Jokers and twos are wild. Red threes are bonus cards, black threes
     stop the pile. 2 players: 15 cards each, draw 2, two canastas to go out. 3 players: 13 cards. 4 players: 11
     cards, partners sit opposite (seats 0+2 against 1+3) and share melds.
   - Turn: draw from the stock or take the whole discard pile (its top card must go into a meld at once), meld, then
     discard one card. Melds are 3+ cards of one rank (4 to A) with at least 2 natural cards and at most 3 wild cards;
     one meld per rank per side. 7+ cards make a canasta: 500 natural, 300 mixed.
   - First meld minimum by the side's score: below 0 → 15, 0 → 50, 1500 → 90, 3000 → 120.
   - The pile is frozen while it holds a wild card and for a side that has not melded: then only a natural pair that
     matches the top card takes it. A black three or a wild card on top cannot be taken; neither can a one-card pile
     by a player holding one card.
   - Going out needs a canasta (two with 2 players): 100, or 200 when the whole hand is melded in one turn by a player
     who had not melded before (concealed). The hand also ends when the stock runs out and the next player does not
     take the pile.
   - Score: melded cards + canastas + red threes (100 each, 800 for all four, negative without a meld) + going out,
     minus the cards left in hand. First side to 5,000 wins.

   Moves. Simple moves (what legal() lists; lessons and bots use them):
     {type:'draw'} · {type:'pickup'} (the engine finds the cards) · {type:'stop'} (empty stock: end the hand)
     {type:'meld', rank} (all natural cards of that rank, plus wild cards only if needed) · {type:'initial'} (the
     cheapest first meld that meets the minimum) · {type:'add', id, meld} · {type:'goout'} · {type:'discard', id}
     {type:'next'} (between hands, any seat)
   Detailed moves (the table's own card selection; checked by valid()):
     {type:'pickup', ids?, to?, melds?, adds?} · {type:'meld', melds:[[ids]], adds:[{meld, ids}], discard?}
     {type:'add', ids:[...], meld}

   State: {kind:'canasta', h, deck, discard, frozen, melds[team]:[{r, cards}], red3[team], totals[team], minimum,
   initial[team], meldedBy[p], phase:'draw'|'play'|'hand'|'end', actor, dealer, hand, target, history, result,
   seen (public: cards each player took with the pile, discards), stats, handOnly, ai}. */
(function (root) {
  "use strict";
  const req = (f) => (typeof require === "function" ? require(f) : null);
  const B = root.CUBots || req("./bots.js");
  const ENGINE = () => root.PartyEngine || req("../party-engine.js");

  /* ---------- cards ---------- */
  const SU = ["♠", "♥", "♦", "♣"],
    R = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
  const ORDER = ["3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A", "2", "JK"];
  function makeDeck() {
    const a = [];
    for (const d of ["a", "b"]) {
      for (const s of SU) for (const r of R) a.push({ s, r, v: R.indexOf(r), id: r + s + d });
      a.push({ s: "★", r: "JK", v: 13, id: "JK1" + d }, { s: "★", r: "JK", v: 13, id: "JK2" + d });
    }
    return a;
  }
  const isWild = (c) => c.r === "2" || c.r === "JK";
  const isRed = (c) => c.s === "♥" || c.s === "♦";
  const isRed3 = (c) => c.r === "3" && isRed(c);
  const isBlack3 = (c) => c.r === "3" && !isRed(c);
  function value(c) {
    if (c.r === "JK") return 50;
    if (c.r === "2" || c.r === "A") return 20;
    if (["8", "9", "10", "J", "Q", "K"].includes(c.r)) return 10;
    return isRed3(c) ? 0 : 5;
  }
  const sum = (cards) => cards.reduce((t, c) => t + value(c), 0);
  const label = (c) => (!c ? "?" : c.r === "JK" ? "Joker" : c.r + c.s);
  const minimumFor = (t) => (t < 0 ? 15 : t < 1500 ? 50 : t < 3000 ? 90 : 120);
  const teamOf = (s, p) => (s.n === 4 ? p % 2 : p);
  const teamSeats = (s, t) => (s.n === 4 ? [t, t + 2] : [t]);
  const goOutNeed = (s) => (s.n === 2 ? 2 : 1);
  const meldRank = (cards) => (cards.find((c) => !isWild(c)) || {}).r || null;
  const isCanasta = (m) => m.cards.length >= 7;
  const isNatural = (m) => m.cards.every((c) => !isWild(c));
  const canastaCount = (s, t) => s.melds[t].filter(isCanasta).length;
  const top = (s) => s.discard[s.discard.length - 1] || null;
  const byOrder = (a, b) => ORDER.indexOf(a.r) - ORDER.indexOf(b.r) || SU.indexOf(a.s) - SU.indexOf(b.s);

  function meldError(cards, o = {}) {
    if (cards.length < 3) return "A meld needs at least three cards.";
    if (cards.some(isRed3)) return "Red threes are never melded.";
    const nat = cards.filter((c) => !isWild(c)),
      wild = cards.length - nat.length;
    if (!nat.length) return "A meld needs natural cards, not only wild cards.";
    const r = nat[0].r;
    if (nat.some((c) => c.r !== r)) return "All natural cards in a meld must be the same rank.";
    if (r === "3") {
      if (!o.black3) return "Black threes can only be melded when you go out.";
      if (wild) return "Black threes are melded without wild cards.";
      return "";
    }
    if (nat.length < 2) return "A meld needs at least two natural cards.";
    if (wild > 3) return "A meld can hold at most three wild cards.";
    return "";
  }

  /* ---------- deal ---------- */
  function finish(s, winners, reason) {
    s.phase = "end";
    s.winners = winners;
    s.reason = reason || "";
    s.actor = -1;
  }
  function layRed3(s, p) {
    const t = teamOf(s, p);
    for (let guard = 0; guard < 12; guard++) {
      const i = s.h[p].findIndex(isRed3);
      if (i < 0) return;
      s.red3[t].push(s.h[p].splice(i, 1)[0]);
      const x = s.deck.pop();
      if (x) s.h[p].push(x);
    }
  }
  function deal(s, H) {
    s.hand++;
    s.dealer = (s.dealer + 1) % s.n;
    const T = s.teams;
    s.deck = H.shuffle(makeDeck());
    s.h = Array.from({ length: s.n }, () => []);
    s.discard = [];
    s.frozen = false;
    s.melds = Array.from({ length: T }, () => []);
    s.red3 = Array.from({ length: T }, () => []);
    s.meldedBy = Array(s.n).fill(false);
    s.initial = Array(T).fill(false);
    s.minimum = s.totals.map(minimumFor);
    s.result = null;
    s.tookPile = false;
    s.justDrawn = [];
    s.seen = [];
    s.turns = 0;
    const size = s.n === 2 ? 15 : s.n === 3 ? 13 : 11;
    for (let i = 0; i < size; i++) for (let k = 1; k <= s.n; k++) s.h[(s.dealer + k) % s.n].push(s.deck.pop());
    let up = s.deck.pop();
    s.discard.push(up);
    while (isWild(up) || isRed3(up)) {
      s.frozen = true;
      up = s.deck.pop();
      s.discard.push(up);
    }
    for (let k = 1; k <= s.n; k++) layRed3(s, (s.dealer + k) % s.n);
    s.actor = (s.dealer + 1) % s.n;
    s.phase = "draw";
  }
  function create(n, H) {
    const T = n === 4 ? 2 : n;
    const s = {
      kind: "canasta",
      n,
      h: [],
      deck: [],
      discard: [],
      actor: 0,
      phase: "draw",
      winners: [],
      reason: "",
      last: "",
      lastPlayer: -1,
      teams: T,
      totals: Array(T).fill(0),
      dealer: Math.floor(H.rand() * n) - 1,
      hand: 0,
      target: 5000,
      history: [],
      final: null,
      handOnly: false,
      stats: { canastas: Array(T).fill(0), natural: Array(T).fill(0), out: Array(n).fill(0), concealed: Array(n).fill(0), piles: Array(n).fill(0), bigPile: Array(n).fill(0) },
      ai: null,
    };
    if (s.dealer < 0) s.dealer = n - 1;
    deal(s, H);
    return s;
  }

  /* ---------- rules ---------- */
  const pileFrozenFor = (s, p) => s.frozen || !s.initial[teamOf(s, p)];
  const blocked = (s) => {
    const c = top(s);
    return !c || isBlack3(c) || isWild(c);
  };
  function findCards(h, ids) {
    const out = [],
      seen = new Set();
    for (const id of ids || []) {
      if (seen.has(id)) return null;
      seen.add(id);
      const c = h.find((x) => x.id === id);
      if (!c) return null;
      out.push(c);
    }
    return out;
  }
  // New melds and additions made together as one move.
  function checkMelds(s, p, newMelds, adds, withPickup) {
    const t = teamOf(s, p),
      h = s.h[p],
      used = new Set(),
      res = { error: "", groups: [], adds: [], value: 0 };
    const ranksNow = new Set(s.melds[t].map((m) => m.r));
    for (const ids of newMelds || []) {
      const cards = findCards(h, ids);
      if (!cards || cards.some((c) => used.has(c.id))) return { error: "Those cards are not all in your hand." };
      cards.forEach((c) => used.add(c.id));
      res.groups.push(cards);
    }
    const addBy = {};
    for (const a of adds || []) {
      if (!s.melds[t][a.meld]) return { error: "That meld does not exist." };
      const cards = findCards(h, a.ids);
      if (!cards || !cards.length || cards.some((c) => used.has(c.id))) return { error: "Those cards are not all in your hand." };
      cards.forEach((c) => used.add(c.id));
      addBy[a.meld] = (addBy[a.meld] || []).concat(cards);
    }
    const left = h.length - used.size;
    const canastas = s.melds[t].filter((m, i) => m.cards.length + (addBy[i] ? addBy[i].length : 0) >= 7).length + res.groups.filter((g) => g.length >= 7).length;
    const canGoOut = canastas >= goOutNeed(s);
    const newRanks = new Set();
    for (const g of res.groups) {
      const e = meldError(g, { black3: canGoOut && left <= 1 && !withPickup });
      if (e) return { error: e };
      const r = meldRank(g);
      if (r !== "3" && (ranksNow.has(r) || newRanks.has(r))) return { error: "Your side already has a meld of that rank: add to it instead." };
      newRanks.add(r);
      res.value += sum(g);
    }
    for (const [i, cards] of Object.entries(addBy)) {
      const m = s.melds[t][i];
      if (m.r === "3") return { error: "Black threes cannot be added to." };
      const e = meldError(m.cards.concat(cards));
      if (e) return { error: e };
      res.value += sum(cards);
    }
    if (!withPickup && left === 0 && !canGoOut) return { error: s.n === 2 ? "You need two canastas before you can go out." : "Your side needs a canasta before you can go out." };
    if (!withPickup && left === 1 && !canGoOut)
      return { error: s.n === 2 ? "Keep at least two cards: you need two canastas before you can go out." : "Keep at least two cards: your side needs a canasta before you can go out." };
    res.used = used;
    res.left = left;
    res.canGoOut = canGoOut;
    return res;
  }
  function pickupError(s, p, a) {
    const c = top(s),
      t = teamOf(s, p),
      h = s.h[p];
    if (!c) return "The discard pile is empty.";
    if (isBlack3(c)) return "A black three on top blocks the pile this turn.";
    if (isWild(c)) return "You cannot take the pile when a wild card is on top.";
    const frozen = pileFrozenFor(s, p);
    let base = null;
    const mi = s.melds[t].findIndex((m) => m.r === c.r);
    if (a.to !== undefined && a.to !== null) {
      if (frozen) return "The pile is frozen: you need a natural pair that matches the top card.";
      const m = s.melds[t][a.to];
      if (!m || m.r !== c.r) return "The top card does not match that meld.";
    } else {
      const cards = findCards(h, a.ids || []);
      if (!cards) return "Those cards are not all in your hand.";
      if (cards.filter((x) => !isWild(x)).some((x) => x.r !== c.r)) return "Choose cards that match the top card.";
      if (frozen && cards.filter((x) => !isWild(x)).length < 2)
        return s.initial[t] ? "The pile is frozen: you need a natural pair that matches the top card." : "Until your side has melded, you need a natural pair that matches the top card.";
      if (mi >= 0) return "Your side already has that meld: take the pile onto it.";
      const e = meldError(cards.concat([c]));
      if (e) return e;
      base = cards;
    }
    const res = checkMelds(s, p, a.melds || [], a.adds || [], true);
    if (res.error) return res.error;
    if (base) for (const x of base) if (res.used.has(x.id)) return "A card is used twice.";
    const used = (base ? base.length : 0) + res.used.size,
      after = h.length - used + s.discard.length - 1;
    if (after <= 1) {
      const canastas = canastaCount(s, t) + (a.to != null && s.melds[t][a.to].cards.length === 6 ? 1 : 0) + (base && base.length + 1 >= 7 ? 1 : 0);
      if (after === 1 && canastas < goOutNeed(s)) return "Holding one card, you cannot take a pile of one card.";
      if (after === 0 && canastas < goOutNeed(s)) return "You cannot go out yet.";
    }
    if (!s.initial[t]) {
      const v = (base ? sum(base) : 0) + value(c) + res.value;
      if (v < s.minimum[t]) return "Your first meld must be worth at least " + s.minimum[t] + " points (this is " + v + ").";
    }
    return "";
  }
  // The cheapest set of new melds worth at least `need` from cards (first melds; wild cards are kept when possible).
  function bestInitial(s, p, cards, need, skip, afterPickup) {
    const t = teamOf(s, p),
      groups = {};
    for (const c of cards) if (!isWild(c) && !isRed3(c) && !isBlack3(c)) (groups[c.r] = groups[c.r] || []).push(c);
    const wild = cards.filter(isWild).sort((a, b) => value(a) - value(b));
    const have = new Set(s.melds[t].map((m) => m.r));
    for (const r of skip || []) have.add(r);
    let list = Object.keys(groups).filter((r) => !have.has(r) && groups[r].length >= 2);
    if (list.length > 10) list = list.sort((a, b) => groups[b].length - groups[a].length).slice(0, 10);
    let best = null,
      bestScore = -1e9;
    for (let mask = 1; mask < 1 << list.length; mask++) {
      const melds = [];
      let need2 = 0,
        v = 0;
      for (let i = 0; i < list.length; i++)
        if (mask & (1 << i)) {
          const g = groups[list[i]];
          if (g.length < 3) need2++;
          melds.push(g.slice());
          v += sum(g);
        }
      if (need2 > wild.length) continue;
      const w = wild.slice();
      for (const m of melds) if (m.length < 3) {
        const x = w.shift();
        m.push(x);
        v += value(x);
      }
      while (v < need && w.length) {
        const m = melds.find((m) => m.filter(isWild).length < Math.min(3, m.filter((x) => !isWild(x)).length));
        if (!m) break;
        const x = w.shift();
        m.push(x);
        v += value(x);
      }
      if (v < need) continue;
      const usedN = melds.reduce((a, m) => a + m.length, 0),
        left = cards.length - usedN;
      if (!afterPickup && left < 2) continue;
      const wildsUsed = melds.reduce((a, m) => a + m.filter(isWild).length, 0);
      const score = -wildsUsed * 40 - (v - need) * 0.2 + usedN;
      if (score > bestScore) {
        bestScore = score;
        best = melds.map((m) => m.map((c) => c.id));
      }
    }
    return best;
  }
  // The automatic "Take the pile": the cards that take it (natural pair first, or onto your meld).
  function autoPickup(s, p) {
    if (s.phase !== "draw" || s.actor !== p || blocked(s)) return null;
    const c = top(s),
      t = teamOf(s, p),
      h = s.h[p];
    const mi = s.melds[t].findIndex((m) => m.r === c.r);
    if (mi >= 0) {
      const a = { type: "pickup", to: mi };
      return pickupError(s, p, a) ? null : a;
    }
    const nat = h.filter((x) => x.r === c.r && !isWild(x)),
      wild = h.filter(isWild).sort((a, b) => value(a) - value(b));
    const tries = [];
    if (nat.length >= 2) tries.push(nat.map((x) => x.id));
    if (nat.length >= 2) tries.push(nat.slice(0, 2).map((x) => x.id));
    if (!pileFrozenFor(s, p) && nat.length === 1 && wild.length) tries.push([nat[0].id, wild[0].id]);
    for (const ids of tries) {
      const a = { type: "pickup", ids };
      if (!s.initial[t]) {
        const base = sum(findCards(h, ids)) + value(c);
        if (base < s.minimum[t]) {
          const rest = h.filter((x) => !ids.includes(x.id));
          const extra = bestInitial(s, p, rest, s.minimum[t] - base, [c.r], true);
          if (!extra) {
            // more naturals/wilds on the base meld can also reach the minimum
            continue;
          }
          a.melds = extra;
        }
      }
      if (!pickupError(s, p, a)) return a;
    }
    return null;
  }
  // "Meld <rank>": every natural card of that rank, onto your meld or as a new meld (wild cards only if needed).
  function rankMove(s, p, r) {
    const t = teamOf(s, p),
      h = s.h[p],
      nat = h.filter((c) => c.r === r && !isWild(c) && !isRed3(c));
    if (!nat.length) return null;
    const mi = s.melds[t].findIndex((m) => m.r === r);
    if (mi >= 0 && r !== "3") return { type: "meld", melds: [], adds: [{ meld: mi, ids: nat.map((c) => c.id) }] };
    const ids = nat.map((c) => c.id);
    if (ids.length < 3) {
      const w = h.filter(isWild).sort((a, b) => value(a) - value(b));
      while (ids.length < 3 && w.length && r !== "3") ids.push(w.shift().id);
    }
    return { type: "meld", melds: [ids], adds: [] };
  }
  function goOutPlan(s, p) {
    const t = teamOf(s, p),
      h = s.h[p];
    if (s.phase !== "play" || s.actor !== p) return null;
    const adds = [],
      melds = [],
      left = [];
    const mine = new Map(s.melds[t].map((m, i) => [m.r, i]));
    const groups = {};
    for (const c of h) if (!isWild(c)) (groups[c.r] = groups[c.r] || []).push(c);
    const wilds = h.filter(isWild);
    for (const [r, g] of Object.entries(groups)) {
      if (mine.has(r) && r !== "3") adds.push({ meld: mine.get(r), ids: g.map((c) => c.id) });
      else if (g.length >= 3) melds.push(g.map((c) => c.id));
      else if (g.length === 2 && wilds.length && r !== "3") melds.push(g.map((c) => c.id).concat([wilds.shift().id]));
      else left.push(...g);
    }
    const wildOf = (id) => isWild(h.find((x) => x.id === id) || { r: "" });
    for (const w of wilds.slice()) {
      let placed = false;
      for (const [i, m] of s.melds[t].entries()) {
        if (m.r === "3") continue;
        const ad = adds.find((x) => x.meld === i);
        const wc = m.cards.filter(isWild).length + (ad ? ad.ids.filter(wildOf).length : 0);
        if (wc < 3) {
          if (ad) ad.ids.push(w.id);
          else adds.push({ meld: i, ids: [w.id] });
          placed = true;
          break;
        }
      }
      if (!placed) {
        const m = melds.find((ids) => {
          const cs = ids.map((id) => h.find((c) => c.id === id));
          return cs[0].r !== "3" && cs.filter(isWild).length < 3;
        });
        if (m) m.push(w.id), (placed = true);
      }
      if (placed) wilds.splice(wilds.indexOf(w), 1);
    }
    left.push(...wilds);
    if (left.length > 1 || (!melds.length && !adds.length)) return null;
    const x = { type: "meld", melds, adds };
    if (left.length === 1) x.discard = left[0].id;
    return actionError(s, p, x) ? null : x;
  }
  function mustTake(s, p) {
    const c = top(s),
      t = teamOf(s, p);
    return !!(c && !blocked(s) && !pileFrozenFor(s, p) && s.melds[t].some((m) => m.r === c.r) && !pickupError(s, p, { type: "pickup", to: s.melds[t].findIndex((m) => m.r === c.r) }));
  }

  // Expand a simple move into the detailed form apply() runs.
  function expand(s, p, a) {
    if (!a) return null;
    const t = teamOf(s, p);
    if (a.type === "pickup" && a.ids === undefined && a.to === undefined) return autoPickup(s, p);
    if (a.type === "meld" && a.rank !== undefined) return rankMove(s, p, a.rank);
    if (a.type === "initial") {
      const best = !s.initial[t] && s.phase === "play" ? bestInitial(s, p, s.h[p], s.minimum[t]) : null;
      return best ? { type: "meld", melds: best, adds: [] } : null;
    }
    if (a.type === "goout") return goOutPlan(s, p);
    if (a.type === "add" && a.id !== undefined) return { type: "meld", melds: [], adds: [{ meld: a.meld, ids: [a.id] }] };
    if (a.type === "add" && Array.isArray(a.ids)) return { type: "meld", melds: [], adds: [{ meld: a.meld, ids: a.ids }] };
    return a;
  }
  function actionError(s, p, a0) {
    if (!a0 || typeof a0 !== "object") return "Unknown move.";
    if (a0.type === "next") return s.phase === "hand" ? "" : "The hand is not over.";
    if (s.phase === "end") return "The match is over.";
    if (s.actor !== p) return "It is not your turn.";
    const a = expand(s, p, a0);
    if (!a) return a0.type === "pickup" ? pileWhy(s, p) : a0.type === "goout" ? "You cannot go out yet." : "That move is not possible now.";
    const t = teamOf(s, p);
    if (s.phase === "draw") {
      if (a.type === "draw") return s.deck.length ? "" : "The stock is empty.";
      if (a.type === "pickup") return pickupError(s, p, a);
      if (a.type === "stop") return !s.deck.length && !mustTake(s, p) ? "" : "You must play on.";
      return "Draw from the stock or take the discard pile first.";
    }
    if (s.phase !== "play") return "Wait for the next hand.";
    if (a.type === "meld") {
      const melds = a.melds || [],
        adds = a.adds || [];
      if (!melds.length && !adds.length) return "Choose cards to meld.";
      const res = checkMelds(s, p, melds, adds, false);
      if (res.error) return res.error;
      if (!s.initial[t]) {
        const concealedOut = res.left === 0 || (a.discard && res.left === 1);
        if (res.value < s.minimum[t] && !(concealedOut && !s.meldedBy[p] && !s.tookPile))
          return "Your first meld must be worth at least " + s.minimum[t] + " points (this is " + res.value + ").";
      }
      if (a.discard) {
        if (res.left !== 1) return "Meld everything except the card you discard.";
        if (res.used.has(a.discard) || !s.h[p].some((c) => c.id === a.discard)) return "Choose a card to discard.";
        if (!res.canGoOut) return "You cannot go out yet.";
      }
      return "";
    }
    if (a.type === "discard") {
      if (!s.h[p].some((x) => x.id === a.id)) return "Choose a card from your hand.";
      if (s.h[p].length === 1 && canastaCount(s, t) < goOutNeed(s))
        return s.n === 2 ? "You need two canastas before you can go out." : "Your side needs a canasta before you can go out.";
      return "";
    }
    return "Unknown move.";
  }
  function pileWhy(s, p) {
    const c = top(s),
      t = teamOf(s, p);
    if (!c) return "The discard pile is empty.";
    if (isBlack3(c)) return "A black three on top blocks the pile this turn.";
    if (isWild(c)) return "You cannot take the pile when a wild card is on top.";
    const nat = s.h[p].filter((x) => x.r === c.r && !isWild(x)).length;
    if (pileFrozenFor(s, p) && nat < 2) return s.frozen ? "The pile is frozen: you need a natural pair that matches the top card." : "Until your side has melded, you need a natural pair that matches the top card.";
    if (!s.initial[t]) return "Taking the pile must also make your first meld of at least " + s.minimum[t] + " points.";
    return "You need cards that match the top card to take the pile.";
  }
  const valid = (s, p, a) => !actionError(s, p, a);

  function legal(s, p) {
    if (s.phase === "hand") return [{ type: "next" }];
    if (s.phase === "end" || s.actor !== p) return [];
    const t = teamOf(s, p),
      h = s.h[p],
      a = [];
    if (s.phase === "draw") {
      if (s.deck.length) a.push({ type: "draw" });
      if (autoPickup(s, p)) a.push({ type: "pickup" });
      if (!s.deck.length && !mustTake(s, p)) a.push({ type: "stop" });
      return a;
    }
    if (s.phase !== "play") return a;
    const ranks = [...new Set(h.filter((c) => !isWild(c) && !isRed3(c)).map((c) => c.r))];
    if (!s.initial[t]) {
      if (bestInitial(s, p, h, s.minimum[t])) a.push({ type: "initial" });
    } else {
      for (const r of ranks) if (!actionError(s, p, { type: "meld", rank: r })) a.push({ type: "meld", rank: r });
      for (const c of h.filter(isWild)) s.melds[t].forEach((m, i) => {
        const x = { type: "add", id: c.id, meld: i };
        if (!actionError(s, p, x)) a.push(x);
      });
    }
    if (goOutPlan(s, p)) a.push({ type: "goout" });
    const done = new Set();
    for (const c of h) {
      const k = c.r + c.s;
      if (done.has(k)) continue;
      done.add(k);
      const x = { type: "discard", id: c.id };
      if (!actionError(s, p, x)) a.push(x);
    }
    return a;
  }

  /* ---------- playing a move ---------- */
  const take = (s, p, id) => s.h[p].splice(s.h[p].findIndex((c) => c.id === id), 1)[0];
  function sortMelds(s, t) {
    const o = (r) => (r === "3" ? -1 : ORDER.indexOf(r));
    s.melds[t].sort((a, b) => o(b.r) - o(a.r));
  }
  function place(s, p, melds, adds) {
    const t = teamOf(s, p),
      before = s.melds[t].map((m) => m.cards.length >= 7);
    for (const ids of melds || []) {
      const cards = ids.map((id) => take(s, p, id));
      s.melds[t].push({ r: meldRank(cards), cards });
    }
    for (const a of adds || []) s.melds[t][a.meld].cards.push(...a.ids.map((id) => take(s, p, id)));
    if ((melds && melds.length) || (adds && adds.length)) {
      s.initial[t] = true;
      s.meldedBy[p] = true;
    }
    s.melds[t].forEach((m, i) => {
      if (m.cards.length >= 7 && !before[i]) s.seen.push({ p, t: "canasta", r: m.r, natural: isNatural(m) });
    });
    sortMelds(s, t);
  }
  function stuck(s, p) {
    if (s.phase === "play" && s.h[p].length <= 1 && canastaCount(s, teamOf(s, p)) < goOutNeed(s)) return endHand(s, -1, "stock"), true;
    if (s.phase === "play" && !s.h[p].length) return endHand(s, p, "out"), true;
    return false;
  }
  function act(s, p, a0, H) {
    if (a0.type === "next") return deal(s, H);
    const a = expand(s, p, a0),
      t = teamOf(s, p);
    s.last = a0.type;
    if (a.type === "stop") return endHand(s, -1, "stock");
    if (a.type === "draw") {
      s.justDrawn = [];
      const k = s.n === 2 ? 2 : 1;
      for (let i = 0; i < k && s.deck.length; i++) {
        let c = s.deck.pop();
        while (c && isRed3(c)) {
          s.red3[t].push(c);
          s.seen.push({ p, t: "red3" });
          c = s.deck.pop();
        }
        if (c) s.h[p].push(c), s.justDrawn.push(c.id);
      }
      s.phase = "play";
      stuck(s, p);
      return;
    }
    if (a.type === "pickup") {
      const c = s.discard.pop(),
        n = s.discard.length + 1;
      if (a.to !== undefined && a.to !== null) s.melds[t][a.to].cards.push(c);
      else s.melds[t].push({ r: c.r, cards: a.ids.map((id) => take(s, p, id)).concat([c]) });
      place(s, p, a.melds || [], a.adds || []);
      s.initial[t] = true;
      s.meldedBy[p] = true;
      sortMelds(s, t);
      s.seen.push({ p, t: "pile", ids: s.discard.map((x) => x.id), n });
      s.justDrawn = s.discard.map((x) => x.id);
      s.h[p].push(...s.discard);
      s.discard = [];
      s.frozen = false;
      s.tookPile = true;
      s.stats.piles[p]++;
      if (n >= 10) s.stats.bigPile[p]++;
      s.phase = "play";
      stuck(s, p);
      return;
    }
    if (a.type === "meld") {
      const concealed = !s.meldedBy[p] && !s.tookPile;
      place(s, p, a.melds, a.adds);
      if (a.discard) {
        const c = take(s, p, a.discard);
        s.discard.push(c);
        if (isWild(c)) s.frozen = true;
        s.seen.push({ p, t: "discard", r: c.r });
      }
      if (!s.h[p].length) endHand(s, p, concealed ? "concealed" : "out");
      return;
    }
    if (a.type === "discard") {
      const c = take(s, p, a.id);
      s.discard.push(c);
      if (isWild(c)) s.frozen = true;
      s.seen.push({ p, t: "discard", r: c.r });
      s.turns++;
      if (!s.h[p].length) return endHand(s, p, "out");
      s.actor = (p + 1) % s.n;
      s.phase = "draw";
      s.tookPile = false;
      s.justDrawn = [];
      // empty stock: the next player must take the pile if it fits their meld, may take it with a pair, else the hand ends
      if (!s.deck.length && !autoPickup(s, s.actor)) endHand(s, -1, "stock");
    }
  }
  function scoreHand(s, outBy, how) {
    const rows = [];
    for (let t = 0; t < s.teams; t++) {
      const cards = sum(s.melds[t].flatMap((m) => m.cards));
      const nat = s.melds[t].filter((m) => isCanasta(m) && isNatural(m)).length,
        mixed = s.melds[t].filter((m) => isCanasta(m) && !isNatural(m)).length;
      const r3 = s.red3[t].length;
      let red3 = r3 === 4 ? 800 : r3 * 100;
      if (!s.melds[t].length) red3 = -red3;
      const hand = -teamSeats(s, t).reduce((a, q) => a + sum(s.h[q]), 0);
      const out = outBy >= 0 && teamOf(s, outBy) === t ? (how === "concealed" ? 200 : 100) : 0;
      rows.push({ team: t, melds: cards, canastas: nat * 500 + mixed * 300, natural: nat, mixed, red3, hand, out, total: cards + nat * 500 + mixed * 300 + red3 + hand + out });
    }
    return rows;
  }
  function endHand(s, outBy, how) {
    const rows = scoreHand(s, outBy, how);
    rows.forEach((r, t) => {
      s.totals[t] += r.total;
      s.stats.canastas[t] += r.natural + r.mixed;
      s.stats.natural[t] += r.natural;
    });
    if (outBy >= 0) {
      s.stats.out[outBy]++;
      if (how === "concealed") s.stats.concealed[outBy]++;
    }
    s.result = { outBy, how, rows, totals: s.totals.slice(), hands: s.h.map((h) => h.slice().sort(byOrder)) };
    s.history.push({ hand: s.hand, outBy, how, rows: rows.map((r) => r.total) });
    s.actor = -1;
    const max = Math.max(...s.totals);
    if (s.handOnly) {
      const best = Math.max(...rows.map((r) => r.total)),
        w = rows.filter((r) => r.total === best).map((r) => r.team);
      s.final = { totals: s.totals.slice(), winners: w };
      return finish(s, w.length === s.teams ? [] : w.flatMap((t) => teamSeats(s, t)), how);
    }
    if (max >= s.target) {
      const w = s.totals.map((v, t) => (v === max ? t : -1)).filter((t) => t >= 0);
      s.final = { totals: s.totals.slice(), winners: w };
      return finish(s, w.flatMap((t) => teamSeats(s, t)), how);
    }
    s.phase = "hand";
  }
  function apply(s, p, a, H) {
    act(s, p, a, H);
  }

  /* ---------- what each player sees ---------- */
  // Cards a player is known to hold: what they took with the pile and have not played since.
  function knownIn(s, q) {
    const ids = new Set(s.seen.filter((e) => e.p === q && e.t === "pile").flatMap((e) => e.ids));
    return s.h[q].filter((c) => ids.has(c.id));
  }
  function view(s, p) {
    const me = p >= 0 && p < s.n,
      t = me ? teamOf(s, p) : 0,
      open = s.phase === "hand" || s.phase === "end";
    return {
      hand: me ? s.h[p].slice().sort(byOrder) : [],
      team: t,
      teams: s.teams,
      partner: s.n === 4 && me ? (p + 2) % 4 : -1,
      top: s.discard.slice(-3),
      pileCount: s.discard.length,
      frozen: s.frozen,
      frozenForMe: me ? pileFrozenFor(s, p) : true,
      blocked: blocked(s),
      melds: s.melds.map((ms) => ms.map((m) => ({ r: m.r, cards: m.cards.slice(), canasta: isCanasta(m), natural: isNatural(m) }))),
      red3: s.red3.map((x) => x.slice()),
      totals: s.totals.slice(),
      minimum: s.minimum.slice(),
      initial: s.initial.slice(),
      targetScore: s.target,
      handNo: s.hand,
      dealer: s.dealer,
      drawn: s.actor === p ? (s.justDrawn || []).slice() : [],
      goOutNeed: goOutNeed(s),
      known: me ? s.h.map((_, q) => (q === p ? [] : knownIn(s, q))) : [],
      lastDiscards: s.seen.filter((e) => e.t === "discard").slice(-6).map((e) => ({ p: e.p, r: e.r })),
      result: open ? s.result : null,
      history: s.history.slice(-12),
      stats: JSON.parse(JSON.stringify(s.stats)),
      final: s.final || null,
    };
  }

  /* ---------- bots ---------- */
  // Rank score of a card for keeping (pairs and sets in hand, melds of my side) — higher means keep.
  function keepScore(s, p, c, cfg, K) {
    const t = teamOf(s, p),
      h = s.h[p];
    const nextP = (p + 1) % s.n,
      nt = teamOf(s, nextP);
    const same = h.filter((x) => x !== c && x.r === c.r).length;
    let x = same * 25 + value(c) * (cfg.L >= 2 ? 0.25 : 0.5);
    if (isWild(c)) x += 220;
    if (isBlack3(c)) x -= s.discard.length >= 4 ? 70 : 25;
    if (s.melds[t].some((m) => m.r === c.r)) x += 80;
    const unfrozen = !s.frozen && s.initial[nt];
    if (unfrozen && s.melds[nt].some((m) => m.r === c.r)) x += 130; // it would hand them the pile
    const safe = s.seen.filter((e) => e.t === "discard" && e.p === nextP).map((e) => e.r);
    if (safe.includes(c.r)) x -= 25;
    if (cfg.L >= 1 && K) {
      const kn = K[nextP] || [],
        nat = kn.filter((y) => y.r === c.r && !isWild(y)).length;
      if (nat >= 2 || (unfrozen && nat >= 1 && kn.some(isWild))) x += 150;
    }
    if (s.n === 4 && s.discard.length >= 6) x += (cfg.risk || 0) * -10;
    return x;
  }
  function knownMap(s, p) {
    return s.h.map((_, q) => (q === p ? [] : knownIn(s, q)));
  }
  function chooseDiscard(s, p, legal, cfg, H) {
    const ds = legal.filter((a) => a.type === "discard");
    if (!ds.length) return null;
    const K = knownMap(s, p);
    const sc = (a) => -keepScore(s, p, s.h[p].find((c) => c.id === a.id), cfg, K);
    return B.choose(ds, sc, cfg, H.rand);
  }
  // Melds a normal bot makes this turn: everything natural it can, then wild cards that finish a canasta.
  function meldPlan(s, p, cfg) {
    const t = teamOf(s, p),
      h = s.h[p];
    if (!s.initial[t]) {
      const best = bestInitial(s, p, h, s.minimum[t]);
      return best ? { type: "meld", melds: best, adds: [] } : null;
    }
    const groups = {};
    for (const c of h) if (!isWild(c) && !isRed3(c) && !isBlack3(c)) (groups[c.r] = groups[c.r] || []).push(c);
    const mine = new Map(s.melds[t].map((m, i) => [m.r, i]));
    const adds = [],
      melds = [];
    for (const [r, g] of Object.entries(groups)) {
      if (mine.has(r)) adds.push({ meld: mine.get(r), ids: g.map((c) => c.id) });
      else if (g.length >= 3) melds.push(g.map((c) => c.id));
    }
    // a cautious player keeps a pair or two in hand to take the pile later
    let x = { type: "meld", melds, adds };
    while ((melds.length || adds.length) && actionError(s, p, x)) adds.length ? adds.pop() : melds.pop();
    if (melds.length || adds.length) return x;
    if (cfg.L >= 1) {
      for (const w of h.filter(isWild)) {
        const i = s.melds[t].findIndex((m) => m.r !== "3" && m.cards.length >= 5 && m.cards.length < 7 && m.cards.filter(isWild).length < 3);
        if (i >= 0 && h.length > 2) {
          const a = { type: "meld", melds: [], adds: [{ meld: i, ids: [w.id] }] };
          if (!actionError(s, p, a)) return a;
        }
      }
    }
    return null;
  }
  function wantPile(s, p, cfg, H) {
    const n = s.discard.length;
    if (!s.deck.length) return true;
    const onto = s.melds[teamOf(s, p)].some((m) => m.r === (top(s) || {}).r);
    if (cfg.level === "rollout") return n >= 3 || onto;
    if (cfg.L === 0) return n >= 5 && H.rand() < 0.6;
    return n >= 3 - (cfg.risk > 0 ? 1 : 0) || onto;
  }
  function goOutNow(s, p, cfg) {
    if (cfg.L < 2) return true;
    const t = teamOf(s, p),
      rows = scoreHand(s, p, "out"),
      mine = rows[t].total,
      best = Math.max(...rows.filter((_, i) => i !== t).map((x) => x.total));
    const threat = s.h.some((h, q) => teamOf(s, q) !== t && h.length <= 4) || s.deck.length < 12;
    const growing = s.melds[t].some((m) => m.cards.length >= 5 && m.cards.length < 7);
    return threat || mine >= best + 100 + (cfg.patience || 0.5) * 100 || !growing;
  }
  function policy(s, p, legal, cfg, H) {
    if (s.phase === "draw") {
      if (legal.some((a) => a.type === "pickup") && wantPile(s, p, cfg, H)) return { type: "pickup" };
      return legal.find((a) => a.type === "draw") || legal.find((a) => a.type === "pickup") || legal[0];
    }
    if (legal.some((a) => a.type === "goout") && (cfg.L > 0 || H.rand() < 0.6) && goOutNow(s, p, cfg)) return { type: "goout" };
    if (cfg.L > 0 || H.rand() < 0.7) {
      const m = meldPlan(s, p, cfg);
      if (m) return m;
    }
    return chooseDiscard(s, p, legal, cfg, H) || legal[0];
  }
  // Expert: the melding part follows the policy; the discard (and draw or pile) is chosen by sampling the hidden
  // cards and playing a few rounds ahead with fast bots, on the same sampled worlds for every candidate.
  const clone = (x) => JSON.parse(JSON.stringify(x));
  function sampleWorld(s, p, rand) {
    const w = clone(s);
    const keep = new Set();
    for (let q = 0; q < s.n; q++) if (q !== p) for (const c of knownIn(s, q)) keep.add(c.id);
    const slots = [];
    for (let q = 0; q < s.n; q++) if (q !== p) w.h[q].forEach((c, i) => !keep.has(c.id) && slots.push([w.h[q], i]));
    w.deck.forEach((c, i) => slots.push([w.deck, i]));
    const cards = slots.map(([a, i]) => a[i]);
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    slots.forEach(([a, i], k) => (a[i] = cards[k]));
    w.ai = Array.from({ length: s.n }, () => ({ level: "rollout" }));
    w.handOnly = true;
    return w;
  }
  function evalFor(w, p) {
    const t = teamOf(w, p);
    if (w.result) {
      const r = w.result.rows;
      return r[t].total - Math.max(...r.filter((_, i) => i !== t).map((x) => x.total));
    }
    const rows = scoreHand(w, -1, "stock");
    // a big pile in hand is worth something: those cards become melds later
    return rows[t].total - Math.max(...rows.filter((_, i) => i !== t).map((x) => x.total));
  }
  function playAhead(w, p, a, rand, plies) {
    const H = { rand, shuffle: (x) => x };
    if (!valid(w, p, a)) return -1e6;
    act(w, p, a, H);
    for (let k = 0; k < plies && w.phase !== "end" && w.phase !== "hand"; k++) {
      const q = w.actor,
        L = legal(w, q);
      if (!L.length) break;
      const b = policy(w, q, L, { level: "rollout", L: 1, risk: 0, patience: 0.5 }, H);
      if (!b || !valid(w, q, b)) break;
      act(w, q, b, H);
    }
    return evalFor(w, p);
  }
  function expert(s, p, legal, cfg, H) {
    let cands;
    if (s.phase === "draw") {
      cands = legal.filter((a) => a.type === "draw" || a.type === "pickup");
      if (cands.length < 2) return policy(s, p, legal, cfg, H);
    } else {
      const base = policy(s, p, legal, cfg, H);
      if (base.type !== "discard") return base;
      const K = knownMap(s, p);
      cands = legal
        .filter((a) => a.type === "discard")
        .map((a) => ({ a, k: keepScore(s, p, s.h[p].find((c) => c.id === a.id), cfg, K) }))
        .sort((x, y) => x.k - y.k)
        .slice(0, 4)
        .map((x) => x.a);
      if (cands.length < 2) return cands[0] || base;
    }
    const plies = s.n * 2 + 1;
    const r = B.search({
      cands,
      worlds: 10,
      min: 3,
      budget: 45,
      rand: H.rand,
      sample: (rand) => sampleWorld(s, p, rand),
      clone,
      value: (w, a, rand) => playAhead(w, p, a, rand, plies),
    });
    return r.best || cands[0];
  }
  function bot(s, p, legal, H) {
    if (s.phase === "hand" || !(p >= 0 && p < s.n)) return legal.find((a) => a.type === "next") || legal[0];
    const cfg = B.config(s, p);
    if (cfg.level === "expert") return expert(s, p, legal, cfg, H);
    return policy(s, p, legal, cfg, H);
  }

  /* ---------- Coach Max ---------- */
  // A playable state from what a seat sees: unknown cards are placeholders, so hints never use hidden cards.
  function fromView(v) {
    const n = v.counts.length,
      blank = (i) => ({ s: "?", r: "?", v: -1, id: "x" + i });
    let k = 0;
    const s = {
      kind: "canasta",
      n,
      teams: v.teams,
      h: v.counts.map((c, q) => (q === v.seat ? v.hand.slice() : Array.from({ length: c }, () => blank(k++)))),
      deck: Array.from({ length: v.stock }, () => blank(k++)),
      discard: [...Array.from({ length: Math.max(0, v.pileCount - v.top.length) }, () => blank(k++)), ...v.top],
      frozen: v.frozen,
      melds: v.melds.map((ms) => ms.map((m) => ({ r: m.r, cards: m.cards.slice() }))),
      red3: v.red3,
      totals: v.totals,
      minimum: v.minimum,
      initial: v.initial,
      meldedBy: Array(n).fill(false),
      phase: v.phase,
      actor: v.actor,
      seen: (v.lastDiscards || []).map((e) => ({ p: e.p, t: "discard", r: e.r })),
      tookPile: false,
      stats: { canastas: [], natural: [], out: [], concealed: [], piles: [], bigPile: [] },
    };
    return s;
  }
  function recommendView(v) {
    const L = (v && v.legal) || [];
    if (!L.length) return null;
    if (v.phase === "hand") return L[0];
    const s = fromView(v),
      p = v.seat,
      cfg = { level: "normal", L: 1, risk: 0, patience: 0.5 },
      H = { rand: () => 0.5 };
    if (v.phase === "draw") {
      const pick = L.find((a) => a.type === "pickup");
      if (pick && (v.pileCount >= 3 || mustTake(s, p) || !v.stock)) return pick;
      return L.find((a) => a.type === "draw") || L[0];
    }
    if (L.some((a) => a.type === "goout")) return { type: "goout" };
    if (L.some((a) => a.type === "initial")) return { type: "initial" };
    const m = L.filter((a) => a.type === "meld");
    if (m.length) {
      // the rank with the most cards first
      const cnt = (r) => v.hand.filter((c) => c.r === r).length;
      return m.sort((a, b) => cnt(b.rank) - cnt(a.rank))[0];
    }
    const ds = L.filter((a) => a.type === "discard");
    if (!ds.length) return L[0];
    // cards seen going into the other hands with the pile count too (v.known is indexed by seat)
    const K = Array.isArray(v.known) && v.known.length ? v.known : null;
    const sc = (a) => -keepScore(s, p, v.hand.find((c) => c.id === a.id), cfg, K);
    return ds.slice().sort((a, b) => sc(b) - sc(a))[0];
  }
  const cardIn = (v, id) => (v.hand || []).find((c) => c.id === id) || null;
  function why(v, a) {
    if (!a) return "";
    const c = a.id !== undefined ? cardIn(v, a.id) : null,
      t = v.top && v.top[v.top.length - 1];
    switch (a.type) {
      case "draw":
        return "Take a card from the stock, the face-down pile. The top card of the discard pile does not help you right now, or the pile is too small to bother.";
      case "pickup":
        return "Take the pile! The " + label(t) + " matches your cards, and you get all " + v.pileCount + " cards. More cards means more melds and canastas.";
      case "stop":
        return "The stock is empty and the pile does not help you, so the round ends here.";
      case "initial":
        return "Put down your first meld now. It is worth at least " + v.minimum[v.team] + " points, and after it the pile is easier to take.";
      case "meld":
        return "Put down your " + a.rank + "s as a meld. Cards on the table win you points. Cards left in your hand cost you points at the end.";
      case "add":
        return "Add the " + label(c) + " to your meld. When a meld has 7 cards, it is a canasta.";
      case "goout":
        return "Go out! You have the canastas you need. Every card Max still holds costs him points.";
      case "discard":
        return "Throw away the " + label(c) + ". It does not help your melds, and Max probably cannot use it to take the pile.";
      case "next":
        return "Start the next round.";
    }
    return "";
  }
  function nudge(v, a) {
    if (!a) return "Look at the top card of the discard pile. Do you have two cards with the same number?";
    if (a.type === "draw" || a.type === "pickup") return "Look at the top card of the discard pile. Do you have two cards with that number, or a meld of it?";
    if (a.type === "initial" || a.type === "meld" || a.type === "add") return "Which of your cards can make a meld right now?";
    if (a.type === "goout") return "You have enough canastas. Can all your cards but one go into melds?";
    return "Which card does not help you, and does not help Max either?";
  }
  function judge(v, a) {
    const rec = recommendView(v);
    if (!rec || !a || (rec.type === a.type && rec.id === a.id && rec.rank === a.rank)) return null;
    if (rec.type === "pickup" && a.type === "draw") return "You could have taken the pile with " + v.pileCount + " cards in it.";
    if (rec.type === "goout") return "You could have gone out here and won the round.";
    if (rec.type === "initial") return "You had enough points for your first meld.";
    if (a.type === "discard" && rec.type === "discard") {
      const c = cardIn(v, a.id);
      if (c && isWild(c)) return "Throwing away a wild card blocks the pile, but you also lose a card worth 20 or 50 points.";
      if (c && v.hand.filter((x) => x.r === c.r).length >= 2) return "The " + label(c) + " was part of a pair. Pairs let you take the pile.";
      const nt = (v.seat + 1) % v.counts.length;
      const nteam = v.counts.length === 4 ? nt % 2 : nt;
      if (c && !v.frozen && v.initial[nteam] && v.melds[nteam].some((m) => m.r === c.r)) return "Max has a meld of " + c.r + "s. That card let him take the pile.";
    }
    return null;
  }
  const CODE = (x) => ({ r: x.slice(0, -1), s: x.slice(-1) });
  // Lessons and drills: exact cards for seat 0 (and the pile), the rest dealt from a seeded shuffle.
  function position(spec) {
    return () => {
      const E = ENGINE();
      const n = spec.n || 2;
      const s = E.create("canasta", n, spec.seed || 2026);
      const pool = makeDeck();
      const pick = (code) => {
        if (code === "JK") code = "JK★";
        const q = CODE(code),
          i = pool.findIndex((c) => (q.r === "JK" ? c.r === "JK" : c.r === q.r && c.s === q.s));
        if (i < 0) throw Error("Canasta position: card unavailable " + code);
        return pool.splice(i, 1)[0];
      };
      const mine = spec.hand.map(pick);
      const meldsMine = (spec.melds || []).map((m) => ({ r: null, cards: m.map(pick) }));
      const meldsOpp = (spec.oppMelds || []).map((m) => ({ r: null, cards: m.map(pick) }));
      const pile = (spec.pile || []).map(pick);
      const known = (spec.oppKnown || []).map(pick);
      const red3 = (spec.red3 || []).map(pick);
      const r = B.rng(spec.seed || 2026);
      // no red threes in hidden hands or the stock: they would be laid out at once
      const rest = pool.filter((c) => !isRed3(c));
      for (let i = rest.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [rest[i], rest[j]] = [rest[j], rest[i]];
      }
      const opp = known.slice();
      while (opp.length < (spec.oppCount || 11)) opp.push(rest.pop());
      const hands = [mine, opp];
      for (let q = 2; q < n; q++) hands.push(rest.splice(0, spec.oppCount || 11));
      [...meldsMine, ...meldsOpp].forEach((m) => (m.r = meldRank(m.cards)));
      Object.assign(s, {
        h: hands,
        deck: rest.slice(0, spec.stock === undefined ? 40 : spec.stock),
        discard: pile,
        frozen: !!spec.frozen || pile.some(isWild),
        melds: s.teams === 2 && n === 4 ? [meldsMine, meldsOpp] : [meldsMine, meldsOpp, ...Array(Math.max(0, s.teams - 2)).fill(0).map(() => [])],
        red3: Array.from({ length: s.teams }, (_, t) => (t === 0 ? red3 : [])),
        totals: (spec.totals || [0, 0, 0]).slice(0, s.teams),
        initial: [meldsMine.length > 0, meldsOpp.length > 0, false].slice(0, s.teams),
        meldedBy: Array(n).fill(false).map((_, q) => q === 0 && meldsMine.length > 0),
        phase: spec.phase || "draw",
        actor: 0,
        justDrawn: [],
        tookPile: false,
        seen: known.length ? [{ p: 1, t: "pile", ids: known.map((c) => c.id), n: known.length }] : [],
        handOnly: true,
        hand: 1,
        rev: 0,
        winners: [],
        result: null,
      });
      s.minimum = s.totals.map(minimumFor);
      for (let t = 0; t < s.teams; t++) sortMelds(s, t);
      return s;
    };
  }
  // 7.10.3: Coach Max's words in plain language (every game word is explained the first time it appears).
  const TOPICS = [
    "Make groups of cards with the same number. A group of 7 cards is a canasta, and canastas win lots of points. The first side to 5,000 points wins.",
    "You play with two decks and four jokers.\nA meld is a group of 3 or more cards with the same number, like 9♥ 9♦ 9♣. Kings, Queens and other letters work the same way.\nA meld with 7 cards is a canasta. Canastas win lots of points.\nJokers and 2s are wild: they can stand in for any card. A meld needs at least 2 real cards, and it may have up to 3 wild cards.\nRed 3s are bonus cards. Black 3s block the discard pile.\nCard points: joker = 50, Ace and 2 = 20, K to 8 = 10, 7 to 4 = 5.",
    "Your turn has three parts.\n1. Take a hidden card from the stock (the face-down pile), or take the whole discard pile.\n2. Put down melds if you can.\n3. Throw one card onto the discard pile.\nTo take the discard pile, you must put its top card into a meld right away.\nYour very first meld must be worth enough points. The table shows how many.\nIf a wild card is in the discard pile, the pile is frozen. Then you need two real cards with the same number as the top card to take it.\nWhen you have 2 canastas, you may go out: put down all your cards but one and end the round.",
    "Keep pairs of the same number. A pair lets you take the discard pile.\nDo not throw away a number that Max already has a meld of. He would take the whole pile.\nBlack 3s are safe to throw away.\nGo out when you have your canastas and Max still holds lots of cards.",
  ];
  const GOAL = "Make groups of cards with the same number. A group of 7 cards is a canasta, and it wins lots of points. Take big piles of cards, and be the first to play out all your cards. The first side to 5,000 points wins.";
  const EXAMPLES = {
    1: [
      { label: "A meld: three 9s", cards: ["9♥", "9♦", "9♣"] },
      { label: "Wild cards: 2s (jokers too)", cards: ["2♠", "2♥"] },
      { label: "Red 3: bonus · Black 3: blocks the pile", cards: ["3♥", "3♣"] },
    ],
  };
  function lessons(K) {
    const { q, option } = K;
    const C = (x) => CODE(x);
    const TAGS = ["meld-timing", "pile-control", "meld-timing", "pile-control", "card-memory", "meld-timing"];
    return [
      q(
        "Take a big pile",
        "You already have a meld on the table. The discard pile has 8 cards, and the top card is 9♣. You have 9♥ and 9♦. Do you take a card from the stock, or the whole pile?",
        "Take the pile! With your two 9s, the 9♣ makes a meld right away. And you get 7 more cards too.",
        position({ seed: 41, phase: "draw", hand: ["9♥", "9♦", "K♠", "6♣", "4♦", "J♥", "Q♣", "7♠", "8♦"], melds: [["A♠", "A♥", "A♣"]], oppMelds: [["5♠", "5♥", "5♦"]], pile: ["4♣", "6♥", "10♠", "J♦", "8♣", "K♥", "Q♦", "9♣"] }),
        [option("Take a hidden card from the stock", "draw"), option("Take the whole discard pile", "pickup")],
        1,
      ),
      q(
        "The black three",
        "The top card of the discard pile is 3♣, a black 3. You have 3♠ and another 3♣. Can you take the pile?",
        "No! A black 3 on top blocks the pile for this turn, even if you have more 3s. Take a card from the stock.",
        position({ seed: 42, phase: "draw", hand: ["3♠", "3♣", "K♠", "6♣", "4♦", "J♥", "Q♣", "7♠", "8♦"], melds: [["A♠", "A♥", "A♣"]], pile: ["4♣", "6♥", "10♠", "3♣"] }),
        [option("Take the whole discard pile", "pickup"), option("Take a hidden card from the stock", "draw")],
        1,
      ),
      q(
        "Your first meld",
        "You have no melds yet. Your first meld must be worth 50 points. You have K♠ K♥ K♦ and A♣ A♦ and a joker. What do you do?",
        "Put them down! Three Kings are 30 points. Two Aces and a joker are 90 more (20, 20 and 50). That makes 120, much more than 50. Now it is also easier to take the pile.",
        position({ seed: 43, phase: "play", hand: ["K♠", "K♥", "K♦", "A♣", "A♦", "JK", "6♣", "4♦", "J♥", "8♣", "7♠"] }),
        [option("Put down your first meld", "initial"), option("Throw away 4♦", "discard", C("4♦"))],
        0,
      ),
      q(
        "Do not give Max the pile",
        "Max has a meld of Jacks. Which card do you throw away: J♣, 3♠ or 6♦?",
        "The 3♠! A Jack would let Max put it on his meld and take the whole pile. A black 3 blocks the pile, so it is the safest card to throw away.",
        position({ seed: 44, phase: "play", hand: ["J♣", "3♠", "6♦", "K♥", "K♣", "9♠", "9♦", "A♥"], melds: [["Q♠", "Q♥", "Q♣"]], oppMelds: [["J♥", "J♦", "J♠"]], pile: ["4♣", "6♥", "10♠", "8♦", "7♣"] }),
        [option("Throw away J♣", "discard", C("J♣")), option("Throw away 3♠", "discard", C("3♠")), option("Throw away 6♦", "discard", C("6♦"))],
        1,
      ),
      q(
        "Remember what Max took",
        "Max took the pile, and you saw two 7s go into his hand. Do you throw away the 7♥ or the 5♣?",
        "Throw away the 5♣. Max has two 7s, so a 7 would let him take the pile again, even a frozen pile. Keep your 7.",
        position({ seed: 45, phase: "play", hand: ["7♥", "5♣", "K♥", "K♣", "9♠", "9♦", "A♥"], melds: [["Q♠", "Q♥", "Q♣"]], oppMelds: [["4♥", "4♦", "4♠"]], oppKnown: ["7♠", "7♦"], pile: ["10♠", "8♦"] }),
        [option("Throw away 7♥", "discard", C("7♥")), option("Throw away 5♣", "discard", C("5♣"))],
        1,
      ),
      q(
        "Going out",
        "You have two canastas. You can put down all your cards except one. Go out now, or throw a card away and wait?",
        "Go out! Going out wins 100 points. And every card Max still holds costs him points.",
        position({ seed: 46, phase: "play", hand: ["8♠", "8♦", "8♣", "K♦", "5♥"], melds: [["A♠", "A♥", "A♣", "A♦", "A♠", "A♥", "A♣"], ["K♠", "K♥", "K♣", "K♠", "K♥", "K♣", "2♣"]] }),
        [option("Go out", "goout"), option("Throw away 5♥", "discard", C("5♥"))],
        0,
      ),
    ].map((x, i) => Object.assign(x, { tag: TAGS[i] }));
  }
  function drills(K) {
    const { option } = K;
    const C = (x) => CODE(x);
    const D = (id, tag, ask, explain, spec, options, good, extra = {}) => ({ id, tag, game: "canasta", ask, explain, build: position(spec), options, good, check: "rollout", ...extra });
    return [
      D(
        "dr-pc-can1",
        "pile-control",
        "The discard pile has 9 cards, and the top card is Q♦. You have Q♠ and Q♣. Do you take the pile, or a card from the stock?",
        "Take the pile! 9 cards is a big pile. They help you make melds for the rest of the round.",
        { seed: 51, phase: "draw", hand: ["Q♠", "Q♣", "6♣", "4♦", "J♥", "7♠", "8♦", "5♠", "10♥"], melds: [["A♠", "A♥", "A♣"]], oppMelds: [["5♥", "5♦", "5♣"]], pile: ["4♣", "6♥", "10♠", "J♦", "8♣", "K♥", "9♣", "7♦", "Q♦"] },
        [option("Take a hidden card from the stock", "draw"), option("Take the whole discard pile", "pickup")],
        1,
      ),
      D(
        "dr-pc-can2",
        "pile-control",
        "Max has a meld of 6s. Do you throw away the 6♣ or the 4♦?",
        "Throw away the 4♦. A 6 would give Max the whole pile. The 4♦ is safe.",
        { seed: 52, phase: "play", hand: ["6♣", "4♦", "K♥", "K♣", "9♠", "9♦", "J♠", "J♣"], melds: [["A♠", "A♥", "A♣"]], oppMelds: [["6♥", "6♦", "6♠"]], pile: ["10♠", "8♦", "7♣", "Q♥", "5♠", "10♦", "K♠"] },
        [option("Throw away 6♣", "discard", C("6♣")), option("Throw away 4♦", "discard", C("4♦"))],
        1,
      ),
      D(
        "dr-mt-can1",
        "meld-timing",
        "You have two canastas and can go out now. Or you can throw away the 5♥ and keep playing. What is better?",
        "Go out! Max still holds lots of points. Going out wins you a bonus, and his cards cost him points.",
        { seed: 53, phase: "play", hand: ["8♠", "8♦", "8♣", "K♦", "5♥"], melds: [["A♠", "A♥", "A♣", "A♦", "A♠", "A♥", "A♣"], ["K♠", "K♥", "K♣", "K♠", "K♥", "K♣", "2♣"]] },
        [option("Go out", "goout"), option("Throw away 5♥", "discard", C("5♥"))],
        0,
      ),
      D(
        "dr-mt-can2",
        "meld-timing",
        "Only 3 cards are left in the stock. You have a first meld in your hand. Put it down now, or throw a card away and wait?",
        "Put it down now! The round is almost over. Cards still in your hand cost you points, so put the meld down while you can.",
        { seed: 54, phase: "play", stock: 3, hand: ["K♠", "K♥", "K♦", "A♣", "A♦", "JK", "6♣", "4♦", "J♥", "8♣", "7♠"], oppMelds: [["9♠", "9♥", "9♦", "9♣"]] },
        [option("Put down your first meld", "initial"), option("Throw away 4♦", "discard", C("4♦"))],
        0,
      ),
      D(
        "dr-cm-can1",
        "card-memory",
        "Max took the pile, and you saw two 10s go into his hand. Do you throw away the 10♥ or the 4♠?",
        "Throw away the 4♠. Max has two 10s, so a 10 would let him take the pile.",
        { seed: 55, phase: "play", hand: ["10♥", "4♠", "K♥", "K♣", "9♠", "9♦", "A♥", "Q♥"], melds: [["J♠", "J♥", "J♣"]], oppMelds: [["5♥", "5♦", "5♠"]], oppKnown: ["10♠", "10♦"], pile: ["7♣", "8♦", "6♥", "Q♠", "J♦", "8♣"] },
        [option("Throw away 10♥", "discard", C("10♥")), option("Throw away 4♠", "discard", C("4♠"))],
        1,
        { known: [[1, { r: "10", s: "♠" }], [1, { r: "10", s: "♦" }]] },
      ),
      D(
        "dr-cm-can2",
        "card-memory",
        "Max took the pile, and you saw two Kings go into his hand. Now the pile has 8 cards again. Do you throw away the K♦ or the 7♣?",
        "Throw away the 7♣. Max still has two Kings, so a King would give him all 8 cards. The 7♣ gives him nothing.",
        { seed: 56, phase: "play", hand: ["K♦", "7♣", "Q♠", "Q♦", "9♠", "9♦", "A♥", "J♥"], melds: [["J♠", "J♣", "J♦"]], oppMelds: [["5♥", "5♦", "5♠"]], oppKnown: ["K♠", "K♥"], pile: ["4♣", "6♥", "10♠", "8♦", "6♣", "Q♥", "10♦", "8♣"] },
        [option("Throw away K♦", "discard", C("K♦")), option("Throw away 7♣", "discard", C("7♣"))],
        1,
        { known: [[1, { r: "K", s: "♠" }], [1, { r: "K", s: "♥" }]] },
      ),
    ];
  }
  const analyzer = {
    labels: { known: "Cards seen going into a hand with the pile" },
    memory: true,
    public: ["discard", "pickup", "meld", "goout", "initial", "add"],
    maxSamples: 10,
    scrub(s) {
      s.handOnly = true;
      s.ai = Array.from({ length: s.n }, () => ({ level: "rollout" }));
    },
    score(s, seat) {
      const r = s.result;
      if (!r) return 0.5;
      const t = teamOf(s, seat),
        rows = r.rows,
        m = rows[t].total - Math.max(...rows.filter((_, i) => i !== t).map((x) => x.total));
      return Math.max(0, Math.min(1, 0.5 + m / 1500));
    },
    tag(ctx) {
      const a = ctx.a || {},
        b = ctx.b || {};
      if (a.type === "draw" || a.type === "pickup" || b.type === "pickup") return "pile-control";
      if (["initial", "meld", "add", "goout"].includes(a.type) || ["initial", "meld", "goout"].includes(b.type)) return "meld-timing";
      if (a.type === "discard") return ctx.view && ctx.view.known && ctx.view.known.some((k) => k.length) ? "card-memory" : "pile-control";
      return "meld-timing";
    },
  };
  function practiceBoard(v, node, K) {
    const m = K.el("div", "coach-metrics");
    K.pill(m, "Stock: " + v.stock);
    K.pill(m, "Discard pile: " + v.pileCount + (v.frozen ? " (frozen)" : ""));
    K.pill(m, "First meld: " + (v.initial[v.team] ? "done" : v.minimum[v.team] + "+"));
    node.append(m);
    K.row(node, "Top of the discard pile", v.top.slice(-1));
    v.melds[v.team].forEach((mm) => K.row(node, "Your meld of " + mm.r + "s", mm.cards));
    v.melds.forEach((ms, t) => t !== v.team && ms.forEach((mm) => K.row(node, "Max's meld of " + mm.r + "s", mm.cards)));
    (v.known || []).forEach((k) => k.length && K.row(node, "Max holds (taken with the pile)", k));
  }
  function actionLabel(a, v, hide) {
    const c = a.id !== undefined ? cardIn(v, a.id) : null;
    switch (a.type) {
      case "draw":
        return "Take a hidden card from the stock";
      case "pickup":
        return "Take the whole discard pile";
      case "stop":
        return "End the round";
      case "initial":
        return "Put down your first meld";
      case "meld":
        return a.rank ? "Put down your " + a.rank + "s" : "Put down a meld";
      case "add":
        return "Add " + label(c) + " to a meld";
      case "goout":
        return "Go out";
      case "discard":
        return "Throw away " + (hide ? "a card" : label(c));
      case "next":
        return "Next round";
    }
    return "";
  }
  const coach = {
    seats: 2,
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
    id: "canasta",
    name: "Canasta",
    nameRu: "Канаста",
    compatible: (n) => n >= 2 && n <= 4,
    create,
    legal,
    apply,
    view,
    bot,
    valid,
    coach,
    analyzer,
    lib: { makeDeck, isWild, isRed3, isBlack3, value, sum, label, minimumFor, meldError, teamOf, teamSeats, scoreHand, canastaCount, top, actionError, expand, autoPickup, goOutPlan, bestInitial, policy, pileWhy, byOrder, fromView },
  };
  root.CUCanasta = mod;
  if (root.CUCoachAnalyzer && root.CUCoachAnalyzer.register) root.CUCoachAnalyzer.register("canasta", analyzer);
  const E = ENGINE();
  if (E && E.register && !(E.module && E.module("canasta"))) E.register(mod);
  if (typeof module !== "undefined" && module.exports) module.exports = mod;
})(typeof window === "undefined" ? globalThis : window);

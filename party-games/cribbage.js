/* Card Universe 7.2 — Cribbage, a PartyEngine game module (rules, scoring, bots, Coach Max content).
   Loaded after party-engine.js and party-games/bots.js (browser: games-meta.js loader; Node: party-games/index.js).

   Rules (standard six-card Cribbage, shown in the rules modal from games-meta.js):
   - 2 or 3 players, 52 cards, game to 121. Lowest cut deals first (ace low); the deal passes to the left.
   - Two players: six cards each, two to the dealer's crib. Three players: five each, one to the crib, plus one card
     from the deck. The player on the dealer's right cuts; a jack turned up scores 2 for the dealer (his heels).
   - The play (pegging), starting left of the dealer: the count may not pass 31. 15 = 2, 31 = 2, pair 2, three of a
     kind 6, four of a kind 12, a run of 3+ in any order 1 per card. A player who cannot play says Go; the last to
     lay a card scores 1 (2 at 31) and the count restarts. The last card of the play scores 1.
   - The show, from the dealer's left round to the dealer, then the crib: fifteens 2, pairs 2, runs 1 per card,
     flush 4 in hand (5 with the starter; the crib only with five), nobs (jack of the starter's suit) 1.
   - Reaching 121 ends the game at once, also in the middle of the play. Under 91 for a loser is a skunk, under 61
     a double skunk (shown and counted for achievements; the match result is a normal win).

   State: {kind:'cribbage', n, h, deck, discard (cards played this hand), dealer, score[], prev[] (back pegs),
   handNo, crib[], starter, kept[][] (cards kept for the show), played[][] (ids), seq[] (cards of the current
   count), count, go[], lastPlayed, discarded[], events[] (public scoring events {n,p,pts,why,items}), evn,
   show (last hand's counting), history[] (per hand), target, phase: 'discard'|'cut'|'peg'|'show'|'end',
   handOnly (Coach practice & analysis: the match ends after one hand), result, skunk, ai (bot seats)}.
   Actions: {type:'discard', id, pair?} (two-player discards are a pair with id < pair), {type:'cut'},
   {type:'play', id}, {type:'go'}, {type:'next'} (after the show: any seat starts the next hand). */
(function (root) {
  "use strict";
  const req = (f) => (typeof require === "function" ? require(f) : null);
  const B = root.CUBots || req("./bots.js");
  const ENGINE = () => root.PartyEngine || req("../party-engine.js");

  /* ---------- cards ---------- */
  const SU = ["♠", "♥", "♦", "♣"],
    RR = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
  const rank = (c) => (c.v === 12 ? 1 : c.v + 2); // A=1 .. K=13
  const pips = (c) => Math.min(10, rank(c));
  const label = (c) => (c ? c.r + c.s : "?");
  const cardOfId = (id) => ({ s: SU[Math.floor(id / 13)], r: RR[id % 13], v: id % 13, id });
  const idOf = (code) => SU.indexOf(code.slice(-1)) * 13 + RR.indexOf(code.slice(0, -1));
  const byRank = (a, b) => rank(a) - rank(b) || SU.indexOf(a.s) - SU.indexOf(b.s);
  const GOAL = 121,
    SKUNK = 91,
    DOUBLE = 61;

  /* ---------- scoring ---------- */
  function isRun(ranks) {
    const r = ranks.slice().sort((a, b) => a - b);
    for (let i = 1; i < r.length; i++) if (r[i] !== r[i - 1] + 1) return false;
    return r.length >= 3;
  }
  // The show: four cards (hand or crib) with the starter. Returns {total, items:[{kind, pts, cards:[ids]}]}.
  function scoreHand(hand, starter, isCrib = false) {
    const all = starter ? hand.concat([starter]) : hand.slice(),
      n = all.length,
      items = [];
    const pick = (m) => all.filter((_, i) => m & (1 << i));
    let runLen = 0;
    const runs = [];
    for (let m = 1; m < 1 << n; m++) {
      let sum = 0,
        k = 0;
      for (let i = 0; i < n; i++)
        if (m & (1 << i)) {
          sum += pips(all[i]);
          k++;
        }
      if (k >= 2 && sum === 15) items.push({ kind: "fifteen", pts: 2, cards: pick(m).map((c) => c.id) });
      if (k >= 3 && k >= runLen && isRun(pick(m).map(rank))) {
        if (k > runLen) {
          runLen = k;
          runs.length = 0;
        }
        runs.push(m);
      }
    }
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) if (rank(all[i]) === rank(all[j])) items.push({ kind: "pair", pts: 2, cards: [all[i].id, all[j].id] });
    for (const m of runs) items.push({ kind: "run", pts: runLen, cards: pick(m).sort(byRank).map((c) => c.id) });
    if (hand.length >= 4 && hand.every((c) => c.s === hand[0].s)) {
      if (starter && starter.s === hand[0].s) items.push({ kind: "flush", pts: hand.length + 1, cards: all.map((c) => c.id) });
      else if (!isCrib) items.push({ kind: "flush", pts: hand.length, cards: hand.map((c) => c.id) });
    }
    if (starter) for (const c of hand) if (c.r === "J" && c.s === starter.s) items.push({ kind: "nobs", pts: 1, cards: [c.id] });
    return { total: items.reduce((t, x) => t + x.pts, 0), items };
  }
  // Same count without the breakdown (bots): four cards plus the starter.
  function quick(hand, st, isCrib = false) {
    const pv = [pips(hand[0]), pips(hand[1]), pips(hand[2]), pips(hand[3]), pips(st)],
      rk = [rank(hand[0]), rank(hand[1]), rank(hand[2]), rank(hand[3]), rank(st)];
    let t = 0;
    for (let m = 3; m < 32; m++) {
      let sum = 0;
      for (let i = 0; i < 5; i++) if (m & (1 << i)) sum += pv[i];
      if (sum === 15) t += 2;
    }
    for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) if (rk[i] === rk[j]) t += 2;
    const cnt = new Array(15).fill(0);
    for (const r of rk) cnt[r]++;
    for (let lo = 1; lo <= 13; ) {
      if (!cnt[lo]) {
        lo++;
        continue;
      }
      let hi = lo,
        mult = 1;
      while (cnt[hi]) mult *= cnt[hi++];
      if (hi - lo >= 3) t += (hi - lo) * mult;
      lo = hi;
    }
    const s0 = hand[0].s;
    if (hand[1].s === s0 && hand[2].s === s0 && hand[3].s === s0) t += st.s === s0 ? 5 : isCrib ? 0 : 4;
    for (let i = 0; i < 4; i++) if (hand[i].r === "J" && hand[i].s === st.s) t++;
    return t;
  }
  // The play: points for the card just laid (seq ends with it, count includes it).
  function pegItems(seq, count) {
    const items = [],
      last = seq[seq.length - 1];
    if (count === 15) items.push({ kind: "fifteen", pts: 2 });
    if (count === 31) items.push({ kind: "thirtyone", pts: 2 });
    let same = 1;
    for (let i = seq.length - 2; i >= 0 && rank(seq[i]) === rank(last); i--) same++;
    if (same >= 2) items.push({ kind: same === 2 ? "pair" : same === 3 ? "pairRoyal" : "doublePairRoyal", pts: [0, 0, 2, 6, 12][same] });
    for (let k = seq.length; k >= 3; k--)
      if (isRun(seq.slice(-k).map(rank))) {
        items.push({ kind: "run", pts: k });
        break;
      }
    return items;
  }
  const pegPoints = (seq, count) => pegItems(seq, count).reduce((t, x) => t + x.pts, 0);

  /* ---------- flow ---------- */
  const next = (s, p) => (p + 1) % s.n;
  const cribSize = (n) => (n === 3 ? 1 : 2);
  function finish(s, winners, reason) {
    s.phase = "end";
    s.winners = winners;
    s.reason = reason;
    s.actor = -1;
  }
  function endGame(s, w) {
    const low = Math.min(...s.score.filter((_, i) => i !== w));
    s.skunk = low < DOUBLE ? "double" : low < SKUNK ? "single" : "";
    s.final = { winner: w, score: s.score.slice(), skunk: s.skunk, hands: s.handNo };
    history(s); // the last hand, also when the game is won in the play or on the cut
    finish(s, [w], s.skunk ? (s.skunk === "double" ? "double skunk" : "skunk") : "121");
  }
  // Scores points for seat p; true when that ends the game (121, or the end of a practice hand).
  function award(s, p, items, why) {
    const pts = items.reduce((t, x) => t + x.pts, 0);
    if (!pts) return false;
    const add = Math.min(pts, s.target - s.score[p]); // the board stops at 121
    s.prev[p] = s.score[p];
    s.score[p] += add;
    s.handPts[p] += add;
    if (why === "peg" || why === "cut") s.pegPts[p] += add;
    const t = s.tally;
    if (why === "peg" && items.some((x) => x.kind === "fifteen")) t.peg15[p]++;
    if (items.some((x) => x.kind === "thirtyone")) t.peg31[p]++;
    if (why === "hand") t.best[p] = Math.max(t.best[p], pts);
    if (why === "crib") t.crib[p] = Math.max(t.crib[p], pts);
    if ((why === "hand" || why === "crib") && pts >= 12) {
      t.big = t.big || Array(s.n).fill(0);
      t.big[p]++;
    }
    s.events.push({ n: ++s.evn, p, pts, why, items: items.map((x) => x.kind), hand: s.handNo });
    if (s.events.length > 30) s.events.shift();
    if (s.score[p] >= s.target) {
      endGame(s, p);
      return true;
    }
    return false;
  }
  function deal(s, H) {
    s.handNo++;
    s.deck = H.deck52();
    s.h = Array.from({ length: s.n }, () => []);
    s.discard = [];
    s.kept = Array.from({ length: s.n }, () => []);
    s.played = Array.from({ length: s.n }, () => []);
    s.crib = [];
    s.starter = null;
    s.seq = [];
    s.count = 0;
    s.go = Array(s.n).fill(false);
    s.lastPlayed = -1;
    s.discarded = Array(s.n).fill(false);
    s.handPts = Array(s.n).fill(0);
    s.pegPts = Array(s.n).fill(0);
    s.mine = Array.from({ length: s.n }, () => []);
    const k = s.n === 3 ? 5 : 6;
    for (let i = 0; i < k; i++) for (let j = 1; j <= s.n; j++) s.h[(s.dealer + j) % s.n].push(s.deck.pop());
    if (s.n === 3) s.crib.push(s.deck.pop());
    s.phase = "discard";
    s.actor = next(s, s.dealer);
  }
  function create(n, H) {
    const s = {
      kind: "cribbage",
      n,
      h: [],
      deck: [],
      discard: [],
      actor: 0,
      phase: "discard",
      winners: [],
      reason: "",
      last: "",
      lastPlayer: -1,
      dealer: 0,
      score: Array(n).fill(0),
      prev: Array(n).fill(0),
      handNo: 0,
      target: GOAL,
      events: [],
      evn: 0,
      show: null,
      history: [],
      cutForDeal: [],
      tally: { peg15: Array(n).fill(0), peg31: Array(n).fill(0), best: Array(n).fill(0), crib: Array(n).fill(0), big: Array(n).fill(0) },
      skunk: "",
      final: null,
      result: null,
      handOnly: false,
      ai: null,
    };
    // Cut for the first deal: the lowest card deals (ace low); ties cut again.
    for (let t = 0; t < 20; t++) {
      const d = H.deck52(),
        cuts = Array.from({ length: n }, (_, i) => d[i * 9]),
        lo = Math.min(...cuts.map(rank));
      s.cutForDeal = cuts;
      if (cuts.filter((c) => rank(c) === lo).length === 1) {
        s.dealer = cuts.findIndex((c) => rank(c) === lo);
        break;
      }
    }
    deal(s, H);
    return s;
  }
  function legal(s, p) {
    if (s.phase === "end" || !(p >= 0 && p < s.n)) return [];
    if (s.phase === "show") return [{ type: "next" }];
    if (p !== s.actor) return [];
    const hand = s.h[p];
    if (s.phase === "discard") {
      if (s.n === 3) return hand.map((c) => ({ type: "discard", id: c.id }));
      const a = [];
      for (let i = 0; i < hand.length; i++)
        for (let j = 0; j < hand.length; j++)
          if (hand[i].id < hand[j].id) a.push({ type: "discard", id: hand[i].id, pair: hand[j].id });
      return a;
    }
    if (s.phase === "cut") return [{ type: "cut" }];
    if (s.phase === "peg") {
      const a = hand.filter((c) => s.count + pips(c) <= 31).map((c) => ({ type: "play", id: c.id }));
      return a.length ? a : [{ type: "go" }];
    }
    return [];
  }
  // Fast validation (apply() uses it instead of enumerating legal()).
  function valid(s, p, a) {
    if (!a || typeof a !== "object" || s.phase === "end") return false;
    if (s.phase === "show") return a.type === "next" && p >= 0 && p < s.n;
    if (p !== s.actor) return false;
    const has = (id) => Number.isInteger(id) && s.h[p].some((c) => c.id === id);
    if (s.phase === "discard") {
      if (a.type !== "discard" || !has(a.id)) return false;
      if (s.n === 3) return a.pair === undefined && Object.keys(a).length === 2;
      return has(a.pair) && a.id < a.pair && Object.keys(a).length === 3;
    }
    if (s.phase === "cut") return a.type === "cut" && Object.keys(a).length === 1;
    if (s.phase === "peg") {
      if (a.type === "go") return Object.keys(a).length === 1 && !s.h[p].some((c) => s.count + pips(c) <= 31);
      if (a.type !== "play" || !has(a.id) || Object.keys(a).length !== 2) return false;
      return s.count + pips(s.h[p].find((c) => c.id === a.id)) <= 31;
    }
    return false;
  }
  const take = (s, p, id) => s.h[p].splice(s.h[p].findIndex((c) => c.id === id), 1)[0];
  function startPeg(s) {
    s.phase = "peg";
    s.count = 0;
    s.seq = [];
    s.go = Array(s.n).fill(false);
    s.lastPlayed = -1;
    s.actor = next(s, s.dealer);
  }
  function resetCount(s, from) {
    s.count = 0;
    s.seq = [];
    s.go = Array(s.n).fill(false);
    s.lastPlayed = -1;
    let q = from;
    for (let i = 0; i < s.n; i++) {
      q = next(s, q);
      if (s.h[q].length) return (s.actor = q);
    }
  }
  // Next to act in the play, scoring the go and the last card when nobody can continue.
  function pegAdvance(s, from) {
    if (!s.h.some((h) => h.length)) {
      if (s.count > 0 && s.lastPlayed >= 0 && award(s, s.lastPlayed, [{ kind: "lastCard", pts: 1 }], "peg")) return;
      return show(s);
    }
    let p = from;
    for (let i = 0; i < s.n; i++) {
      p = next(s, p);
      if (s.h[p].length && !s.go[p]) return (s.actor = p);
    }
    const lp = s.lastPlayed >= 0 ? s.lastPlayed : from;
    if (s.count > 0 && s.lastPlayed >= 0 && award(s, s.lastPlayed, [{ kind: "go", pts: 1 }], "peg")) return;
    resetCount(s, lp);
  }
  function show(s) {
    // Counting order: from the dealer's left round to the dealer, then the crib. 121 can be reached mid-count
    // (endGame then records the hand's history).
    const shows = [];
    s.show = { hand: s.handNo, dealer: s.dealer, starter: s.starter, shows };
    for (let j = 1; j <= s.n; j++) {
      const p = (s.dealer + j) % s.n,
        sc = scoreHand(s.kept[p], s.starter);
      shows.push({ p, kind: "hand", cards: s.kept[p].slice(), total: sc.total, items: sc.items });
      if (award(s, p, sc.items, "hand")) return;
    }
    const cc = scoreHand(s.crib, s.starter, true);
    shows.push({ p: s.dealer, kind: "crib", cards: s.crib.slice(), total: cc.total, items: cc.items });
    if (award(s, s.dealer, cc.items, "crib")) return;
    history(s);
    if (s.handOnly) {
      // Coach practice and analysis: one hand is one match; the higher hand total wins it.
      const m = Math.max(...s.handPts),
        w = s.handPts.map((x, i) => (x === m ? i : -1)).filter((i) => i >= 0);
      s.result = { hand: s.handNo, points: s.handPts.slice(), winner: w.length === 1 ? w[0] : null };
      return finish(s, w.length === 1 ? w : [], "hand");
    }
    s.phase = "show";
    s.actor = -1;
  }
  function history(s) {
    s.history.push({
      hand: s.handNo,
      dealer: s.dealer,
      starter: s.starter && s.starter.id,
      peg: s.pegPts.slice(),
      hands: (s.show && s.show.hand === s.handNo ? s.show.shows : []).map((x) => ({ p: x.p, kind: x.kind, total: x.total })),
      points: s.handPts.slice(),
    });
    if (s.history.length > 40) s.history.shift();
  }
  function apply(s, p, a, H) {
    if (a.type === "next") {
      // the last show stays in s.show (visible) until the next one
      s.dealer = next(s, s.dealer);
      return deal(s, H);
    }
    if (a.type === "discard") {
      for (const id of a.pair === undefined ? [a.id] : [a.id, a.pair]) s.crib.push(take(s, p, id)), s.mine[p].push(id);
      s.discarded[p] = true;
      s.kept[p] = s.h[p].slice().sort(byRank);
      let q = p;
      for (let i = 0; i < s.n; i++) {
        q = next(s, q);
        if (!s.discarded[q]) return (s.actor = q);
      }
      s.phase = "cut";
      s.actor = (s.dealer + s.n - 1) % s.n; // the player on the dealer's right cuts
      return;
    }
    if (a.type === "cut") {
      // The pone cuts: the starter is a random card from the middle of the pack. A jack scores his heels.
      const i = 4 + Math.floor(H.rand() * Math.max(1, s.deck.length - 8));
      s.starter = s.deck.splice(i, 1)[0];
      if (s.starter.r === "J" && award(s, s.dealer, [{ kind: "heels", pts: 2 }], "cut")) return;
      return startPeg(s);
    }
    if (a.type === "go") {
      s.go[p] = true;
      return pegAdvance(s, p);
    }
    if (a.type === "play") {
      const c = take(s, p, a.id);
      s.played[p].push(c.id);
      s.discard.push(c);
      s.seq.push(c);
      s.count += pips(c);
      s.lastPlayed = p;
      if (award(s, p, pegItems(s.seq, s.count), "peg")) return;
      if (s.count === 31) {
        if (!s.h.some((h) => h.length)) return show(s);
        return resetCount(s, p);
      }
      return pegAdvance(s, p);
    }
  }

  /* ---------- what each player sees ---------- */
  function view(s, p) {
    const open = s.phase === "show" || s.phase === "end";
    return {
      dealer: s.dealer,
      score: s.score.slice(),
      prev: s.prev.slice(),
      target: s.target,
      handNo: s.handNo,
      starter: s.starter,
      count: s.count,
      seq: s.seq.slice(),
      seqBy: s.seq.map((c) => s.played.findIndex((x) => x.includes(c.id))),
      played: s.played.map((x) => x.map(cardOfId)),
      go: s.go.slice(),
      discarded: s.discarded.slice(),
      cribCount: s.crib.length,
      kept: (s.kept[p] || []).slice(),
      events: s.events.slice(-10),
      show: s.show,
      showOpen: open,
      history: s.history.slice(-12),
      handPts: s.handPts.slice(),
      pegPts: s.pegPts.slice(),
      skunk: s.skunk,
      final: s.final,
      result: s.result,
      cutForDeal: s.handNo <= 1 ? s.cutForDeal.slice() : [],
      stats: stats(s),
    };
  }
  // Per-seat counts for achievements (games-meta stats): best hand and crib, hands of 12+, fifteens and 31s in the play.
  function stats(s) {
    const t = s.tally || {};
    return { best: (t.best || []).slice(), crib: (t.crib || []).slice(), peg15: (t.peg15 || []).slice(), peg31: (t.peg31 || []).slice(), big: (t.big || []).slice() };
  }

  /* ---------- bots ---------- */
  // Unseen cards for seat p: everything but its own hand, its own crib cards, the starter and cards played.
  function unseen(s, p) {
    const known = new Set([...(s.h[p] || []), ...s.discard].map((c) => c.id));
    for (const id of (s.mine && s.mine[p]) || []) known.add(id);
    if (s.starter) known.add(s.starter.id);
    const out = [];
    for (let id = 0; id < 52; id++) if (!known.has(id)) out.push(cardOfId(id));
    return out;
  }
  // Two-card crib value estimate (dealer adds it, the pone gives it away).
  function cribGuess(a, b) {
    const x = rank(a),
      y = rank(b),
      lo = Math.min(x, y),
      hi = Math.max(x, y);
    let v = 4.2;
    if (pips(a) + pips(b) === 15) v += 2;
    if (x === y) v += 2.2;
    if (x === 5 || y === 5) v += 1.4;
    if (hi - lo === 1) v += 1;
    else if (hi - lo === 2) v += 0.5;
    if (a.s === b.s) v += 0.2;
    if (a.r === "J" || b.r === "J") v += 0.25;
    if (hi >= 11 && lo >= 11 && x !== y) v -= 0.3;
    return v;
  }
  // Expected crib value for two thrown ranks (Monte Carlo over the other two crib cards and the starter, fixed
  // seed, built once on first use: 91 rank pairs × 320 deals, about 30 ms). Suits are ignored (flushes are rare).
  let CRIB = null;
  function cribTable(a, b) {
    if (!CRIB) {
      CRIB = new Float32Array(14 * 14);
      let x = 0x2545f491;
      const rnd = () => {
        x ^= x << 13;
        x ^= x >>> 17;
        x ^= x << 5;
        return (x >>> 0) / 4294967296;
      };
      for (let ra = 0; ra < 13; ra++)
        for (let rb = ra; rb < 13; rb++) {
          const c1 = cardOfId(ra),
            c2 = cardOfId(13 + rb),
            rest = [];
          for (let id = 0; id < 52; id++) if (id !== c1.id && id !== c2.id) rest.push(cardOfId(id));
          let sum = 0;
          const N = 320;
          for (let k = 0; k < N; k++) {
            const i = Math.floor(rnd() * 50);
            let j = Math.floor(rnd() * 49);
            if (j >= i) j++;
            let t = Math.floor(rnd() * 48);
            for (const q of [Math.min(i, j), Math.max(i, j)]) if (t >= q) t++;
            sum += quick([c1, c2, rest[i], rest[j]], rest[t], true);
          }
          CRIB[rank(c1) * 14 + rank(c2)] = CRIB[rank(c2) * 14 + rank(c1)] = sum / N;
        }
    }
    return CRIB[rank(a) * 14 + rank(b)];
  }
  // Every discard option of seat p with its expected hand value over the starters and a crib estimate.
  function discardOptions(s, p, cfg, rand) {
    const hand = s.h[p],
      mine = s.dealer === p,
      seen = new Set(hand.map((c) => c.id)),
      starters = [];
    for (let id = 0; id < 52; id++) if (!seen.has(id)) starters.push(cardOfId(id));
    const out = [];
    const opts = legal(s, p);
    for (const a of opts) {
      const ids = a.pair === undefined ? [a.id] : [a.id, a.pair],
        keep = hand.filter((c) => !ids.includes(c.id)),
        thrown = hand.filter((c) => ids.includes(c.id));
      let sum = 0;
      for (const st of starters) sum += keep.length === 4 ? quick(keep, st) : scoreHand(keep, st).total;
      const handEV = sum / starters.length;
      let crib = thrown.length === 2 ? cribGuess(thrown[0], thrown[1]) : rank(thrown[0]) === 5 ? 5.2 : 4.4;
      if (cfg.level === "expert" && thrown.length === 2) crib = cribTable(thrown[0], thrown[1]) + (thrown[0].s === thrown[1].s ? 0.05 : 0);
      // Keeping low cards and pairs helps in the play (expert only weighs it).
      const pegBonus = cfg.level === "expert" ? keep.filter((c) => pips(c) <= 4).length * 0.12 + (keep.some((c, i) => keep.some((d, j) => j > i && rank(d) === rank(c))) ? 0.25 : 0) : 0;
      // Personas: bold keeps bigger hands, cautious weighs the crib more carefully.
      const w = 1 + (cfg.risk < 0 ? 0.1 : 0);
      const cw = cfg.level === "casual" ? 0.3 : cfg.level === "normal" ? 0.7 * w : w;
      const v = handEV * (1 + Math.max(0, cfg.risk) * 0.05) + (mine ? crib : -crib) * cw + pegBonus;
      out.push({ a, v, handEV, crib });
    }
    return out;
  }
  // Heuristic value of laying card c now (points now, minus what it offers the next player).
  function pegScore(s, p, c, cfg) {
    const seq = s.seq.concat([c]),
      count = s.count + pips(c);
    let v = pegPoints(seq, count) * 10;
    if (cfg.level === "casual") return v + pips(c) * 0.05;
    const last = s.seq[s.seq.length - 1];
    if (count === 5 || count === 21) v -= 4 * (1 + Math.max(0, -cfg.risk) * 0.5);
    if (count < 15 && count + 10 >= 15 && count !== 5) v -= 0.6;
    if (last && Math.abs(rank(c) - rank(last)) <= 2 && rank(c) !== rank(last) && count + 1 <= 31) v -= 1.2 * (1 - Math.max(0, cfg.risk) * 0.5);
    if (!s.seq.length && pips(c) === 5) v -= 3;
    if (!s.seq.length && pips(c) < 5) v += 1.5;
    const rest = s.h[p].filter((k) => k.id !== c.id);
    // Deeper ideas only the expert (and the playout policy) uses: a pair trap (answer a pair with three) and
    // setting up 31 with a card still in hand.
    if (cfg.level !== "normal") {
      if (!s.seq.length && rest.some((k) => rank(k) === rank(c))) v += 0.8 + cfg.bluff;
      if (count >= 22 && count <= 30 && rest.some((k) => count + pips(k) === 31)) v += 2;
    }
    if (pips(c) <= 3 && count < 20) v -= 0.6;
    return v + pips(c) * 0.05;
  }
  // Quick deterministic pegging policy for playouts: the heuristic without noise.
  function pegPolicy(s, p) {
    const playable = s.h[p].filter((c) => s.count + pips(c) <= 31);
    if (!playable.length) return { type: "go" };
    const cfg = { level: "rollout", risk: 0, bluff: 0 };
    let best = playable[0],
      bv = -1e9;
    for (const c of playable) {
      const v = pegScore(s, p, c, cfg);
      if (v > bv) {
        bv = v;
        best = c;
      }
    }
    return { type: "play", id: best.id };
  }
  const clone = (x) => JSON.parse(JSON.stringify(x));
  // Plays out the rest of the pegging only (no show), returning the pegging margin for seat p.
  function pegPlayout(w, p) {
    const start = w.score.slice();
    let g = 0;
    while (w.phase === "peg" && g++ < 60) {
      const q = w.actor,
        a = pegPolicy(w, q);
      if (!valid(w, q, a)) break;
      w.rev++;
      apply(w, q, a, NOH);
    }
    let mine = w.score[p] - start[p],
      theirs = 0;
    for (let q = 0; q < w.n; q++) if (q !== p) theirs = Math.max(theirs, w.score[q] - start[q]);
    if (w.phase === "end") return w.winners.includes(p) ? 100 : -100;
    return mine - theirs;
  }
  const NOH = { rand: () => 0.5, deck52: () => [] };
  // Determinised world for seat p in the play: other hands re-dealt from the unseen cards (sizes kept).
  function sampleWorld(s, p, rand) {
    // Lean copy: the logs are not needed inside a playout.
    const w = clone({ ...s, events: [], history: [], show: null, ai: null });
    const pool = unseen(s, p);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    for (let q = 0; q < w.n; q++) if (q !== p) w.h[q] = pool.splice(0, w.h[q].length);
    w.handOnly = true; // never deal again inside a playout
    w.ai = null;
    return w;
  }
  function expertPeg(s, p, legalMoves, cfg, H) {
    const plays = legalMoves.filter((a) => a.type === "play");
    if (plays.length <= 1) return legalMoves[0];
    // Same-rank cards play the same: search only one card of each rank.
    const byR = new Map();
    for (const a of plays) {
      const c = s.h[p].find((k) => k.id === a.id),
        key = c.r;
      if (!byR.has(key)) byR.set(key, a);
    }
    if (byR.size === 1) return plays[0];
    const r = B.search({
      cands: [...byR.values()],
      worlds: 18,
      min: 6,
      budget: 12,
      rand: H.rand,
      sample: (rand) => sampleWorld(s, p, rand),
      clone,
      value: (w, a) => {
        w.rev++;
        apply(w, p, a, NOH);
        // near the end of the game, reaching 121 is everything
        return pegPlayout(w, p) + pegScore(s, p, s.h[p].find((c) => c.id === a.id), cfg) * 0.02;
      },
    });
    return r.best;
  }
  function bot(s, p, legalMoves, H) {
    if (s.phase === "show" || !(p >= 0 && p < s.n)) return legalMoves.find((a) => a.type === "next") || legalMoves[0];
    const cfg = B.config(s, p);
    const rand = H.rand;
    if (s.phase === "discard") {
      if (cfg.level === "rollout") {
        // fast: the four cards with the best count against six sampled starters (no crib model)
        const pool = unseen(s, p),
          st = Array.from({ length: 6 }, () => pool[Math.floor(rand() * pool.length)]);
        let best = legalMoves[0],
          bv = -1;
        for (const a of legalMoves) {
          const ids = a.pair === undefined ? [a.id] : [a.id, a.pair],
            keep = s.h[p].filter((c) => !ids.includes(c.id));
          let v = 0;
          if (keep.length === 4) for (const x of st) v += quick(keep, x);
          if (v > bv) (bv = v), (best = a);
        }
        return best;
      }
      const opts = discardOptions(s, p, cfg, rand);
      return B.choose(opts, (x) => x.v, cfg, rand).a;
    }
    if (s.phase === "peg") {
      if (legalMoves[0].type === "go") return legalMoves[0];
      if (cfg.level === "rollout") return legalMoves.find((a) => a.id === pegPolicy(s, p).id) || legalMoves[0];
      if (cfg.level === "expert") return expertPeg(s, p, legalMoves, cfg, H);
      return B.choose(legalMoves, (a) => pegScore(s, p, s.h[p].find((c) => c.id === a.id), cfg), cfg, rand);
    }
    return legalMoves[0];
  }

  /* ---------- Coach Max (lessons, practice hints, drills, post-match review) ---------- */
  const cardIn = (v, id) => (v.hand || []).find((c) => c.id === id) || null;
  // Best discard from the player's own view (expected hand value over the starters ± a crib estimate).
  function bestDiscardView(v) {
    const hand = v.hand || [],
      mine = v.dealer === v.seat,
      seen = new Set(hand.map((c) => c.id)),
      starters = [];
    for (let id = 0; id < 52; id++) if (!seen.has(id)) starters.push(cardOfId(id));
    let best = null;
    for (const a of v.legal || []) {
      if (a.type !== "discard") continue;
      const ids = a.pair === undefined ? [a.id] : [a.id, a.pair],
        keep = hand.filter((c) => !ids.includes(c.id)),
        out = hand.filter((c) => ids.includes(c.id));
      let sum = 0;
      for (const st of starters) sum += keep.length === 4 ? quick(keep, st) : scoreHand(keep, st).total;
      const ev = sum / starters.length,
        crib = out.length === 2 ? cribTable(out[0], out[1]) : rank(out[0]) === 5 ? 5.2 : 4.4;
      const val = ev + (mine ? crib : -crib);
      if (!best || val > best.val + 1e-9) best = { a, val, ev, crib, keep, out };
    }
    return best;
  }
  function bestPegView(v) {
    const plays = (v.legal || []).filter((a) => a.type === "play");
    if (!plays.length) return null;
    const fake = { seq: v.seq || [], count: v.count || 0, h: [] };
    fake.h[v.seat] = v.hand;
    const cfg = { level: "normal", risk: 0, bluff: 0 };
    let best = null;
    for (const a of plays) {
      const c = cardIn(v, a.id),
        val = pegScore(fake, v.seat, c, cfg),
        now = pegPoints((v.seq || []).concat([c]), v.count + pips(c));
      if (!best || val > best.val) best = { a, c, val, now };
    }
    return best;
  }
  function recommendView(v) {
    const legalMoves = (v && v.legal) || [];
    if (!legalMoves.length) return null;
    if (v.phase === "discard") return (bestDiscardView(v) || {}).a || legalMoves[0];
    if (v.phase === "peg") {
      const b = bestPegView(v);
      return b ? b.a : legalMoves[0];
    }
    return legalMoves[0];
  }
  const names = (ids, v) => ids.map((id) => label(cardIn(v, id) || cardOfId(id))).join(" and ");
  function why(v, a) {
    if (!a) return "";
    switch (a.type) {
      case "discard": {
        const ids = a.pair === undefined ? [a.id] : [a.id, a.pair],
          keep = (v.hand || []).filter((c) => !ids.includes(c.id));
        const mine = v.dealer === v.seat;
        return (
          "Put " + names(ids, v) + " in the crib. The four cards you keep (" + keep.map(label).join(" ") + ") get points together." +
          (mine ? " The crib is yours this round, so those two cards still count for you." : " And these two cards will not help Max's crib.")
        );
      }
      case "cut":
        return "Cut the deck. This turns up the starter card, and everyone may count it with their cards.";
      case "go":
        return "Say Go. Every card in your hand would make the count go over 31.";
      case "play": {
        const c = cardIn(v, a.id),
          count = (v.count || 0) + pips(c),
          now = pegPoints((v.seq || []).concat([c]), count);
        if (now) return "Play the " + label(c) + ". The count becomes " + count + ", and you get " + now + (now === 1 ? " point" : " points") + " right away.";
        if (!(v.seq || []).length) return "Start with the " + label(c) + ". After a card under 5, Max cannot make 15 with just one card.";
        return "Play the " + label(c) + ". The count becomes " + count + ". That does not give Max an easy 15 or 31.";
      }
      case "next":
        return "Start the next round.";
    }
    return "";
  }
  function nudge(v, a) {
    if (v.phase === "discard") return "Keep the four cards that make 15s, pairs and runs together.";
    if (v.phase === "peg") return "Add up: which of your cards makes 15, 31, a pair or a run with the cards on the table?";
    if (v.phase === "cut") return "Cut the deck to turn up the starter card.";
    return "Count your hand with the starter card: 15s, pairs and runs.";
  }
  function judge(v, a) {
    const rec = recommendView(v);
    if (!rec || !a || (rec.type === a.type && rec.id === a.id && rec.pair === a.pair)) return null;
    if (v.phase === "discard" && a.type === "discard") {
      const b = bestDiscardView(v);
      const ids = a.pair === undefined ? [a.id] : [a.id, a.pair],
        keep = (v.hand || []).filter((c) => !ids.includes(c.id));
      let sum = 0,
        n = 0;
      const seen = new Set(v.hand.map((c) => c.id));
      for (let id = 0; id < 52; id++)
        if (!seen.has(id)) {
          sum += keep.length === 4 ? quick(keep, cardOfId(id)) : 0;
          n++;
        }
      if (b && b.ev - sum / n >= 1) return "Keeping " + b.keep.map(label).join(" ") + " usually gets more points than the cards you kept.";
      if (b && v.dealer !== v.seat && b.crib < 5) return "That gave Max's crib good cards. Do not give away 5s, pairs or cards that make 15.";
      return null;
    }
    if (v.phase === "peg" && a.type === "play" && rec.type === "play") {
      const mine = cardIn(v, a.id),
        best = cardIn(v, rec.id);
      const pa = pegPoints((v.seq || []).concat([mine]), v.count + pips(mine)),
        pb = pegPoints((v.seq || []).concat([best]), v.count + pips(best));
      if (pb > pa) return "The " + label(best) + " would have got " + pb + (pb === 1 ? " point" : " points") + " here.";
      const cnt = v.count + pips(mine);
      if (cnt === 5 || cnt === 21) return "With the count at " + cnt + ", Max can make " + (cnt === 5 ? 15 : 31) + " with a 10, J, Q or K.";
      return null;
    }
    return null;
  }
  // Positions for lessons and drills: exact cards for every seat that matters; the rest from a seeded shuffle.
  // spec: {seed, phase:'discard'|'peg', dealer, hand:[codes], opp:[codes], starter, seq:[[seat, code]...], score:[a,b]}
  function position(spec) {
    return () => {
      const E = ENGINE();
      const s = E.create("cribbage", 2, spec.seed || 2026);
      const pool = [];
      for (let id = 0; id < 52; id++) pool.push(cardOfId(id));
      const pick = (code) => {
        const i = pool.findIndex((c) => c.id === idOf(code));
        if (i < 0) throw Error("Cribbage position: card unavailable " + code);
        return pool.splice(i, 1)[0];
      };
      const mine = spec.hand.map(pick),
        opp = (spec.opp || []).map(pick),
        starter = spec.starter ? pick(spec.starter) : null,
        seq = (spec.seq || []).map(([p, code]) => ({ p, c: pick(code) })),
        crib = (spec.crib || []).map(pick),
        oldCount = (spec.before || []).map(([p, code]) => ({ p, c: pick(code) }));
      const r = B.rng(spec.seed || 2026);
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      const oppSize = spec.oppCount !== undefined ? spec.oppCount : spec.phase === "discard" ? 6 : 4 - seq.filter((x) => x.p === 1).length - oldCount.filter((x) => x.p === 1).length;
      while (opp.length < oppSize) opp.push(pool.pop());
      while (crib.length < (spec.phase === "discard" ? 0 : 4)) crib.push(pool.pop());
      const dealer = spec.dealer === undefined ? 1 : spec.dealer;
      Object.assign(s, {
        h: [mine, opp],
        deck: pool,
        discard: [...oldCount.map((x) => x.c), ...seq.map((x) => x.c)],
        dealer,
        phase: spec.phase,
        actor: 0,
        crib: spec.phase === "discard" ? [] : crib,
        starter,
        seq: seq.map((x) => x.c),
        count: seq.reduce((t, x) => t + pips(x.c), 0),
        go: [false, false],
        lastPlayed: seq.length ? seq[seq.length - 1].p : -1,
        discarded: spec.phase === "discard" ? [false, false] : [true, true],
        played: [0, 1].map((p) => [...oldCount, ...seq].filter((x) => x.p === p).map((x) => x.c.id)),
        kept: spec.phase === "discard" ? [[], []] : [spec.keep ? spec.keep.map((c) => cardOfId(idOf(c))) : mine.concat([...oldCount, ...seq].filter((x) => x.p === 0).map((x) => x.c)).sort(byRank), opp.concat([...oldCount, ...seq].filter((x) => x.p === 1).map((x) => x.c)).sort(byRank)],
        score: spec.score ? spec.score.slice() : [0, 0],
        prev: spec.score ? spec.score.slice() : [0, 0],
        handPts: [0, 0],
        pegPts: [0, 0],
        mine: [[], []],
        handNo: 1,
        events: [],
        evn: 0,
        show: null,
        history: [],
        handOnly: true,
        result: null,
        rev: 0,
        winners: [],
        last: "",
        lastPlayer: -1,
      });
      return s;
    };
  }
  // 7.10.3: Coach Max's words in plain language (every game word is explained the first time it appears).
  const TOPICS = [
    "Be the first to reach 121 points. You get points while you play your cards, and again when you count your hand.",
    "You and Max get 6 cards each.\nYou each put 2 cards face down in a small extra pile called the crib. The crib belongs to the dealer, the player who gave out the cards.\nThen one card from the deck is turned face up. It is called the starter card. Everyone may count it with their own cards.\nCard values: an Ace is 1, number cards are their number, and J, Q and K are 10.",
    "Now you take turns putting down one card each, and you add them up. This sum is called the count. It can never go over 31.\nYou get points right away when the count is 15 or 31 (2 points), when your card has the same number as the last card, a pair (2 points), or when you finish a run like 3 4 5 (1 point for each card).\nIf every card in your hand would make the count go over 31, you say Go.\nAt the end, you count your 4 cards together with the starter card. Every group of cards that adds up to 15 gets 2 points. Every pair gets 2 points. Every run of 3 or more cards in a row gets 1 point for each card. The dealer also counts the crib.",
    "Keep cards that add up to 15, like 5 and 10, or 7 and 8.\nKeep pairs and cards in a row, like 6 7 8.\nWhen Max deals, do not put 5s or pairs in his crib.\nWhen you start, put down a card under 5. Then Max cannot make 15 with just one card.",
  ];
  const GOAL_TEXT = "Be the first to reach 121 points. You get points by making 15, pairs and runs with your cards.";
  const EXAMPLES = {
    2: [
      { label: "15: 2 points", cards: ["7♥", "8♣"] },
      { label: "A pair: 2 points", cards: ["6♠", "6♥"] },
      { label: "A run: 3 points", cards: ["3♦", "4♣", "5♥"] },
    ],
  };
  const D = (a, b) => ({ type: "discard", a, b });
  function lessons(K) {
    const { q, option } = K;
    const C = (x) => ({ r: x.slice(0, -1), s: x.slice(-1) });
    const disc = (x, y) => {
      const [i, j] = [idOf(x), idOf(y)].sort((m, n) => m - n);
      return option("Put " + x + " and " + y + " in the crib", "discard", C(cardOfId(i).r + cardOfId(i).s), { pair: j });
    };
    const TAGS = ["crib-discard", "crib-discard", "pegging", "pegging", "pegging", "crib-discard"];
    return [
      q(
        "Keep the cards that score together",
        "You are the dealer, so the crib is yours. Your six cards: 5♥ 5♣ J♠ 10♦ K♣ 2♠. Which two do you put in the crib?",
        "Put K♣ and 2♠ in the crib. 5♥ 5♣ J♠ 10♦ make 15 four times (each 5 with each 10-card), and the two 5s are a pair. That is already 10 points! K♣ and 2♠ do not help, and the crib is yours anyway.",
        position({ seed: 41, phase: "discard", dealer: 0, hand: ["5♥", "5♣", "J♠", "10♦", "K♣", "2♠"] }),
        [disc("K♣", "2♠"), disc("5♥", "5♣"), disc("J♠", "10♦")],
        0,
      ),
      q(
        "Do not help Max's crib",
        "Max deals, so the crib is his. You have 7♠ 8♥ 9♦ K♣ 5♦ 2♣. Which two do you give to his crib?",
        "Give him K♣ and 2♣. You keep 7♠ 8♥ 9♦ 5♦: a run (7 8 9) and a 15 (7 and 8). And your 5 does not go to Max. K♣ and 2♣ are bad cards for his crib.",
        position({ seed: 42, phase: "discard", dealer: 1, hand: ["7♠", "8♥", "9♦", "K♣", "5♦", "2♣"] }),
        [disc("5♦", "K♣"), disc("K♣", "2♣"), disc("7♠", "8♥")],
        1,
      ),
      q(
        "Make fifteen",
        "Max plays 8♣. You have 7♥, 4♠, K♦ and A♣. Which card do you play?",
        "The 7♥! 8 and 7 make 15, so you get 2 points right away.",
        position({ seed: 43, phase: "peg", dealer: 0, hand: ["7♥", "4♠", "K♦", "A♣"], starter: "3♦", seq: [[1, "8♣"]] }),
        [option("Play the K♦", "play", C("K♦")), option("Play the 7♥", "play", C("7♥")), option("Play the 4♠", "play", C("4♠"))],
        1,
      ),
      q(
        "Make a pair",
        "Max plays 6♠. You have 6♥, Q♦, 2♣ and A♦. Which card gets points now?",
        "The 6♥! Two 6s one after the other are a pair: 2 points. Your other cards get nothing.",
        position({ seed: 44, phase: "peg", dealer: 0, hand: ["6♥", "Q♦", "2♣", "A♦"], starter: "K♠", seq: [[1, "6♠"]] }),
        [option("Play the Q♦", "play", C("Q♦")), option("Play the 6♥", "play", C("6♥")), option("Play the A♦", "play", C("A♦"))],
        1,
      ),
      q(
        "Start with a small card",
        "You go first. You have 3♣, 5♥, 10♠ and K♦. Which card is the safest to start with?",
        "The 3♣! Then the count is 3, and no single card can make 15. If you start with the 5♥, Max can play a 10 to make 15. If you start with the 10♠, a 5 makes 15.",
        position({ seed: 45, phase: "peg", dealer: 1, hand: ["3♣", "5♥", "10♠", "K♦"], starter: "8♥" }),
        [option("Start with the 5♥", "play", C("5♥")), option("Start with the 10♠", "play", C("10♠")), option("Start with the 3♣", "play", C("3♣"))],
        2,
      ),
      q(
        "Make 31",
        "The count is 24. You have 7♦, 2♣ and 4♥. Which card do you play?",
        "The 7♦! 24 and 7 make 31. You get 2 points, and the count starts again from 0. The 2♣ makes 26, and that gets nothing.",
        position({ seed: 46, phase: "peg", dealer: 0, hand: ["7♦", "2♣", "4♥"], starter: "9♣", seq: [[1, "K♥"], [0, "Q♠"], [1, "4♦"]] }),
        [option("Play the 2♣", "play", C("2♣")), option("Play the 7♦", "play", C("7♦"))],
        1,
      ),
    ].map((x, i) => Object.assign(x, { tag: TAGS[i] }));
  }
  // Drills (dev/coach-drills-verify.cjs plays every option out with the hidden cards reshuffled; the answer must win
  // more often). They are set at the end of a game, so one decision decides the match.
  function drills(K) {
    const { option } = K;
    const C = (x) => ({ r: x.slice(0, -1), s: x.slice(-1) });
    const disc = (x, y) => {
      const [i, j] = [idOf(x), idOf(y)].sort((m, n) => m - n);
      return option("Put " + x + " and " + y + " in the crib", "discard", C(cardOfId(i).r + cardOfId(i).s), { pair: j });
    };
    return [
      {
        id: "dr-pg-crib1",
        tag: "pegging",
        game: "cribbage",
        ask: "You need just 2 more points to win. Max plays 8♣. You have 7♥, 4♠, K♦ and A♣. Which card do you play?",
        explain: "The 7♥! 8 and 7 make 15. That is 2 points, and you win the game right away.",
        build: position({ seed: 51, phase: "peg", dealer: 0, score: [119, 110], hand: ["7♥", "4♠", "K♦", "A♣"], starter: "3♦", seq: [[1, "8♣"]] }),
        options: [option("Play the K♦", "play", C("K♦")), option("Play the 7♥", "play", C("7♥")), option("Play the 4♠", "play", C("4♠"))],
        good: 1,
        check: "rollout",
      },
      {
        id: "dr-pg-crib2",
        tag: "pegging",
        game: "cribbage",
        ask: "You need just 2 more points to win. The count is 24. You have 7♦, 2♣ and 4♥. Which card do you play?",
        explain: "The 7♦! 24 and 7 make 31. That is 2 points, and you win. The 2♣ makes 26, and that gets nothing.",
        build: position({ seed: 52, phase: "peg", dealer: 0, score: [119, 116], hand: ["7♦", "2♣", "4♥"], starter: "9♣", seq: [[1, "K♥"], [0, "Q♠"], [1, "4♦"]] }),
        options: [option("Play the 2♣", "play", C("2♣")), option("Play the 7♦", "play", C("7♦"))],
        good: 1,
        check: "rollout",
      },
      {
        id: "dr-cd-crib1",
        tag: "crib-discard",
        game: "cribbage",
        measure: "points",
        ask: "You are the dealer. Your six cards: 5♥ 5♣ J♠ 10♦ K♣ 2♠. Which two go in your crib?",
        explain: "Keep 5♥ 5♣ J♠ 10♦: four 15s and a pair. K♣ and 2♠ do not help.",
        build: position({ seed: 53, phase: "discard", dealer: 0, hand: ["5♥", "5♣", "J♠", "10♦", "K♣", "2♠"] }),
        options: [disc("K♣", "2♠"), disc("5♥", "5♣"), disc("J♠", "10♦")],
        good: 0,
        check: "rollout",
      },
      {
        id: "dr-cd-crib2",
        tag: "crib-discard",
        game: "cribbage",
        measure: "points",
        ask: "You are the dealer. You have 4♠ 5♦ 6♣ 6♥ K♠ 9♦. Which two go in your crib?",
        explain: "Keep 4 5 6 6. That is two runs (4 5 6 twice), a pair and two 15s: 12 points. K♠ and 9♦ go in your own crib.",
        build: position({ seed: 54, phase: "discard", dealer: 0, hand: ["4♠", "5♦", "6♣", "6♥", "K♠", "9♦"] }),
        options: [disc("6♣", "6♥"), disc("K♠", "9♦"), disc("4♠", "K♠")],
        good: 1,
        check: "rollout",
      },
    ];
  }
  // Post-match review: each hand is played out to its end; score = 0.5 + hand points margin / 30 (clamped).
  const analyzer = {
    memory: true,
    public: ["play"],
    maxSamples: 16,
    scrub(s) {
      s.handOnly = true;
      s.ai = Array.from({ length: s.n }, () => ({ level: "rollout" }));
    },
    score(s, seat) {
      if (s.phase !== "end") return 0.5;
      if (s.final) return s.final.winner === seat ? 1 : 0;
      const pts = s.handPts || [];
      const mine = pts[seat] || 0,
        other = Math.max(0, ...pts.filter((_, i) => i !== seat));
      return Math.max(0, Math.min(1, 0.5 + (mine - other) / 30));
    },
    tag(ctx) {
      const a = ctx.a || {};
      if (a.type === "discard") return "crib-discard";
      if (a.type === "play" || a.type === "go") return "pegging";
      return "pegging";
    },
  };
  // Coach Max practice table (tutorial.html): K = {row, pill, el, nameOf}
  function practiceBoard(v, node, K) {
    const m = K.el("div", "coach-metrics");
    K.pill(m, "Your points: " + v.score[v.seat]);
    K.pill(m, "Max's points: " + v.score[1 - v.seat]);
    K.pill(m, v.dealer === v.seat ? "The crib is yours" : "The crib is Max's");
    if (v.phase === "peg") K.pill(m, "Count: " + v.count);
    node.append(m);
    if (v.starter) K.row(node, "Starter card", [v.starter]);
    if (v.seq && v.seq.length) K.row(node, "Cards added up so far", v.seq);
  }
  function actionLabel(a, v, hide) {
    switch (a.type) {
      case "discard":
        // Discards are face down: Coach Max's own discard (any seat but the learner's seat 0) is never named.
        return "Put " + (hide || (v && v.seat > 0) ? "cards" : names(a.pair === undefined ? [a.id] : [a.id, a.pair], v)) + " in the crib";
      case "cut":
        return "Cut the deck";
      case "play":
        return hide ? "Play a card" : "Play the " + label(cardIn(v, a.id) || cardOfId(a.id));
      case "go":
        return "Say Go";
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
    goal: GOAL_TEXT,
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
    id: "cribbage",
    name: "Cribbage",
    nameRu: "Криббедж",
    compatible: (n) => n === 2 || n === 3,
    create,
    legal,
    apply,
    view,
    bot,
    valid,
    coach,
    analyzer,
    lib: { rank, pips, label, idOf, cardOfId, scoreHand, quick, pegItems, pegPoints, discardOptions, cribTable, pegScore, sampleWorld, unseen, GOAL, SKUNK, DOUBLE },
  };
  root.CUCribbage = mod;
  if (root.CUCoachAnalyzer && root.CUCoachAnalyzer.register) root.CUCoachAnalyzer.register("cribbage", analyzer);
  const E = ENGINE();
  if (E && E.register && !(E.module && E.module("cribbage"))) E.register(mod);
  if (typeof module !== "undefined" && module.exports) module.exports = mod;
})(typeof window === "undefined" ? globalThis : window);

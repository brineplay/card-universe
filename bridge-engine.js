/* Contract Bridge engine (Card Universe 7.2).
   Pure game logic with no DOM: deal, auction, play, duplicate-style scoring over a short match, bots.
   Seats 0..3 go clockwise: 0 South, 1 West, 2 North, 3 East. Partners sit opposite (p and p+2), so side 0 is
   North-South (seats 0 and 2) and side 1 is East-West (seats 1 and 3). In solo play the player sits South.
   The whole state is plain JSON (it can be cloned, saved and sent to guests); randomness comes from a seeded
   generator kept inside the state, so a seed replays the same match.
   Interface (same shape as PartyEngine): create(opts), legal(s, p), apply(s, p, action), view(s, p), botAction(s, p).
   Actions: {type:'bid', level, strain} | {type:'pass'} | {type:'double'} | {type:'redouble'} | {type:'play', id}.
   During play, s.actor is the seat that decides (the declarer also plays dummy's cards) and s.seatToPlay is the hand
   the card comes from. */
(function (root) {
  "use strict";
  const SU = ["♠", "♥", "♦", "♣"],
    R = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
  const STRAINS = ["C", "D", "H", "S", "N"];
  const SUIT_OF = { C: "♣", D: "♦", H: "♥", S: "♠", N: null };
  const STRAIN_OF = { "♣": "C", "♦": "D", "♥": "H", "♠": "S" };
  const SUITS4 = ["C", "D", "H", "S"];
  const COMPASS = ["S", "W", "N", "E"];
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const side = (p) => p % 2;
  const partnerOf = (p) => (p + 2) % 4;
  const nextSeat = (p) => (p + 1) % 4;
  const isMajor = (st) => st === "H" || st === "S";
  const isMinor = (st) => st === "C" || st === "D";
  const bidRank = (level, strain) => (level - 1) * 5 + STRAINS.indexOf(strain);
  const strainName = { C: "♣", D: "♦", H: "♥", S: "♠", N: "NT" };
  const callText = (c) =>
    c.type === "bid" ? c.level + strainName[c.strain] : c.type === "pass" ? "Pass" : c.type === "double" ? "X" : "XX";

  /* ---------- seeded randomness kept in the state ---------- */
  function rand(s) {
    let x = (s.rng = (s.rng + 0x6d2b79f5) >>> 0);
    let t = Math.imul(x ^ (x >>> 15), x | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function shuffleWith(s, a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand(s) * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  function deck52() {
    return SU.flatMap((s, i) => R.map((r, v) => ({ s, r, v, id: i * 13 + v })));
  }
  function sortHand(h) {
    // Alternate colours on screen: spades, hearts, clubs, diamonds; high to low inside a suit.
    const order = { "♠": 0, "♥": 1, "♣": 2, "♦": 3 };
    return h.slice().sort((a, b) => order[a.s] - order[b.s] || b.v - a.v);
  }

  /* ---------- match setup ---------- */
  const DEAL_COUNTS = [1, 4, 8];
  function vulnerabilityFor(dealNo, dealer) {
    // Chicago cycle: none, dealer's side, dealer's side, both. Dealer moves clockwise every deal.
    const k = dealNo % 4;
    if (k === 0) return [false, false];
    if (k === 3) return [true, true];
    const v = [false, false];
    v[side(dealer)] = true;
    return v;
  }
  function create(opts = {}) {
    const deals = DEAL_COUNTS.includes(+opts.deals) ? +opts.deals : 4;
    const seed = opts.seed === undefined ? Math.floor(Math.random() * 4294967296) : Number(opts.seed) >>> 0;
    const s = {
      id: "bridge",
      kind: "bridge",
      n: 4,
      rev: 0,
      rng: seed,
      opts: {
        deals,
        // Seats listed here take over the declarer's job when their partner wins the contract, so a solo player
        // always plays both hands when their side declares (as in most bridge apps).
        alwaysDeclare: Array.isArray(opts.alwaysDeclare) ? opts.alwaysDeclare.filter((p) => p >= 0 && p < 4) : [],
        level: ["easy", "normal", "hard"].includes(opts.level) ? opts.level : "normal",
      },
      firstDealer: Number.isInteger(opts.dealer) && opts.dealer >= 0 && opts.dealer < 4 ? opts.dealer : 0,
      dealNo: 0,
      totals: [0, 0],
      history: [],
      lastResult: null,
      winners: [],
      reason: "",
      last: null,
      lastPlayer: -1,
    };
    startDeal(s);
    return s;
  }
  function startDeal(s, hands) {
    s.dealer = (s.firstDealer + s.dealNo) % 4;
    s.vul = vulnerabilityFor(s.dealNo, s.dealer);
    if (hands) s.h = hands.map((h) => sortHand(h));
    else {
      const d = shuffleWith(s, deck52());
      s.h = [0, 1, 2, 3].map((p) => sortHand(d.slice(p * 13, p * 13 + 13)));
    }
    s.original = clone(s.h);
    s.phase = "auction";
    s.auction = [];
    s.contract = null;
    s.declarer = -1;
    s.dummy = -1;
    s.trick = [];
    s.lastTrick = null;
    s.tricks = [0, 0];
    s.played = [];
    s.voids = [0, 1, 2, 3].map(() => ({ C: false, D: false, H: false, S: false }));
    s.actor = s.dealer;
    s.seatToPlay = s.dealer;
  }

  /* ---------- auction ---------- */
  function lastBidOf(auction) {
    for (let i = auction.length - 1; i >= 0; i--) if (auction[i].call.type === "bid") return auction[i];
    return null;
  }
  function doubleState(auction) {
    // 0 undoubled, 1 doubled, 2 redoubled, for the current last bid.
    let d = 0;
    for (let i = auction.length - 1; i >= 0; i--) {
      const t = auction[i].call.type;
      if (t === "bid") break;
      if (t === "double") d = Math.max(d, 1);
      if (t === "redouble") d = 2;
    }
    return d;
  }
  function lastNonPass(auction) {
    for (let i = auction.length - 1; i >= 0; i--) if (auction[i].call.type !== "pass") return auction[i];
    return null;
  }
  function auctionOver(auction) {
    if (auction.length >= 4 && auction.slice(0, 4).every((x) => x.call.type === "pass") && !lastBidOf(auction)) return true;
    if (!lastBidOf(auction)) return false;
    const n = auction.length;
    return n >= 4 && auction.slice(n - 3).every((x) => x.call.type === "pass");
  }
  function auctionCalls(auction, p) {
    const out = [{ type: "pass" }];
    const lb = lastBidOf(auction);
    const from = lb ? bidRank(lb.call.level, lb.call.strain) + 1 : 0;
    const ln = lastNonPass(auction);
    if (ln && ln.call.type === "bid" && side(ln.p) !== side(p)) out.push({ type: "double" });
    if (ln && ln.call.type === "double" && side(ln.p) !== side(p)) out.push({ type: "redouble" });
    for (let r = from; r < 35; r++) out.push({ type: "bid", level: Math.floor(r / 5) + 1, strain: STRAINS[r % 5] });
    return out;
  }
  function finishAuction(s) {
    const lb = lastBidOf(s.auction);
    if (!lb) {
      // Passed out: the deal scores nothing and the match moves on.
      recordDeal(s, null, 0);
      return;
    }
    const strain = lb.call.strain,
      sd = side(lb.p);
    const declarer = s.auction.find((x) => x.call.type === "bid" && x.call.strain === strain && side(x.p) === sd).p;
    s.contract = { level: lb.call.level, strain, declarer, doubled: doubleState(s.auction) };
    s.declarer = declarer;
    s.dummy = partnerOf(declarer);
    s.phase = "play";
    s.seatToPlay = nextSeat(declarer);
    s.actor = controllerOf(s, s.seatToPlay);
  }
  function controllerOf(s, seat) {
    if (s.phase !== "play") return seat;
    if (seat !== s.declarer && seat !== s.dummy) return seat;
    return s.opts.alwaysDeclare.includes(s.dummy) && !s.opts.alwaysDeclare.includes(s.declarer) ? s.dummy : s.declarer;
  }

  /* ---------- play ---------- */
  function trumpSuit(s) {
    return s.contract ? SUIT_OF[s.contract.strain] : null;
  }
  function trickWinner(trick, trump) {
    const led = trick[0].card.s;
    let best = trick[0];
    for (const x of trick.slice(1)) {
      const c = x.card,
        b = best.card;
      if (c.s === b.s ? c.v > b.v : c.s === trump) best = x;
      else if (c.s !== b.s && b.s !== trump && c.s === led) best = x;
    }
    return best.p;
  }
  function playLegal(s) {
    const h = s.h[s.seatToPlay];
    if (!s.trick.length) return h;
    const led = s.trick[0].card.s,
      follow = h.filter((c) => c.s === led);
    return follow.length ? follow : h;
  }

  /* ---------- scoring (duplicate scale, per deal) ---------- */
  function contractScore(c, vul, taken) {
    // Score for the declaring side: positive when made, negative when set.
    const need = 6 + c.level,
      over = taken - need,
      minor = isMinor(c.strain);
    if (over >= 0) {
      const mult = [1, 2, 4][c.doubled];
      const trickPts = (c.strain === "N" ? 40 + 30 * (c.level - 1) : (minor ? 20 : 30) * c.level) * mult;
      let score = trickPts + (trickPts >= 100 ? (vul ? 500 : 300) : 50);
      if (c.level === 6) score += vul ? 750 : 500;
      if (c.level === 7) score += vul ? 1500 : 1000;
      if (c.doubled === 1) score += 50;
      if (c.doubled === 2) score += 100;
      if (c.doubled === 0) score += over * (minor ? 20 : 30);
      else score += over * (vul ? 200 : 100) * (c.doubled === 2 ? 2 : 1);
      return score;
    }
    const down = -over;
    if (c.doubled === 0) return -down * (vul ? 100 : 50);
    let pen = 0;
    for (let i = 1; i <= down; i++) pen += vul ? (i === 1 ? 200 : 300) : i === 1 ? 100 : i <= 3 ? 200 : 300;
    return -pen * (c.doubled === 2 ? 2 : 1);
  }
  function recordDeal(s, contract, taken) {
    const score = [0, 0];
    let points = 0;
    if (contract) {
      const ds = side(contract.declarer);
      points = contractScore(contract, s.vul[ds], taken);
      if (points >= 0) score[ds] = points;
      else score[1 - ds] = -points;
    }
    s.totals[0] += score[0];
    s.totals[1] += score[1];
    const entry = {
      dealNo: s.dealNo,
      dealer: s.dealer,
      vul: s.vul.slice(),
      contract: contract ? { ...contract } : null,
      tricks: contract ? taken : 0,
      result: contract ? taken - (6 + contract.level) : 0,
      score,
      auction: s.auction.map((x) => ({ p: x.p, call: { ...x.call } })),
      hands: clone(s.original),
    };
    s.history.push(entry);
    s.lastResult = entry;
    s.dealNo++;
    if (s.dealNo >= s.opts.deals) {
      s.phase = "end";
      s.actor = -1;
      s.seatToPlay = -1;
      s.winners = s.totals[0] === s.totals[1] ? [] : s.totals[0] > s.totals[1] ? [0, 2] : [1, 3];
      s.reason = s.winners.length ? "" : "draw";
      return;
    }
    startDeal(s);
  }

  /* ---------- public rules interface ---------- */
  function legal(s, p) {
    if (s.phase === "end" || s.actor !== p) return [];
    if (s.phase === "auction") return auctionCalls(s.auction, p);
    return playLegal(s).map((c) => ({ type: "play", id: c.id }));
  }
  function same(a, b) {
    return a && b && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => a[k] === b[k]);
  }
  function apply(s, p, a) {
    if (!a || !legal(s, p).some((x) => same(x, a))) return false;
    s.rev++;
    s.last = a.type;
    s.lastPlayer = p;
    if (s.phase === "auction") {
      s.auction.push({ p, call: { ...a } });
      if (auctionOver(s.auction)) finishAuction(s);
      else s.actor = s.seatToPlay = nextSeat(p);
      return true;
    }
    const seat = s.seatToPlay,
      hand = s.h[seat],
      i = hand.findIndex((c) => c.id === a.id);
    const card = hand.splice(i, 1)[0];
    if (s.trick.length && card.s !== s.trick[0].card.s) s.voids[seat][STRAIN_OF[s.trick[0].card.s]] = true;
    s.trick.push({ p: seat, card });
    s.played.push({ p: seat, card });
    s.lastPlayer = seat;
    if (s.trick.length < 4) {
      s.seatToPlay = nextSeat(seat);
      s.actor = controllerOf(s, s.seatToPlay);
      return true;
    }
    const w = trickWinner(s.trick, trumpSuit(s));
    s.tricks[side(w)]++;
    s.lastTrick = { cards: s.trick, winner: w };
    s.trick = [];
    if (s.tricks[0] + s.tricks[1] === 13) {
      recordDeal(s, s.contract, s.tricks[side(s.declarer)]);
      return true;
    }
    s.seatToPlay = w;
    s.actor = controllerOf(s, w);
    return true;
  }
  function dummyVisible(s) {
    return s.phase === "play" && s.played.length > 0;
  }
  function view(s, p) {
    const visible = {};
    if (s.phase === "play") {
      if (dummyVisible(s) && s.dummy !== p) visible[s.dummy] = sortHand(s.h[s.dummy]);
      const ctl = controllerOf(s, s.declarer);
      if (ctl === p && p === s.dummy) visible[s.declarer] = sortHand(s.h[s.declarer]);
    }
    const v = {
      id: s.id,
      kind: s.kind,
      n: 4,
      seat: p,
      phase: s.phase,
      actor: s.actor,
      seatToPlay: s.seatToPlay,
      rev: s.rev,
      dealNo: s.dealNo,
      deals: s.opts.deals,
      dealer: s.dealer,
      vul: s.vul,
      auction: s.auction,
      contract: s.contract,
      declarer: s.declarer,
      dummy: s.dummy,
      hand: s.phase === "end" ? [] : sortHand(s.h[p]),
      visible,
      counts: s.h.map((h) => h.length),
      trick: s.trick,
      lastTrick: s.lastTrick,
      tricks: s.tricks,
      totals: s.totals,
      history: s.history,
      lastResult: s.lastResult,
      winners: s.winners,
      reason: s.reason,
      last: s.last,
      lastPlayer: s.lastPlayer,
      legal: legal(s, p),
    };
    return clone(v);
  }

  /* =====================================================================================
     BOTS
     Bidding: a small natural system that the rules page explains, so a human partner can read it.
       Openings: 1NT 15-17 balanced, 2NT 20-21 balanced, 2♣ 22+ (artificial, 2♦ waiting reply),
       one of a suit 12-21 (five-card majors, better minor), weak twos 2♦/2♥/2♠ (6 cards, 5-10),
       three-level preempts (7 cards, 5-10).
       Replies: raises 6-9 / 10-12 (limit) / 13-15 (game); new suits forcing; 1NT 6-10; 2NT 11-12; 3NT 13-15.
       Over 1NT: 2♦/2♥/2♠ to play, 2NT invites, 3♥/3♠ five cards game forcing, 3NT / 4♥ / 4♠ to play, 4NT invites 6NT.
       Competition: overcalls (5+ cards), 1NT overcall 15-18, takeout doubles, weak jump overcalls.
       Slams: Blackwood 4NT (5♣ 0 or 4 aces, 5♦ 1, 5♥ 2, 5♠ 3).
     Card play: sensible rules (second hand low, third hand high, cover, cash winners, ruff, draw trumps) plus,
     on Normal and Hard, a look-ahead that deals the unseen cards many times (only from what this seat may know:
     its hand, dummy, cards played, shown voids and the bidding) and picks the card that wins the most tricks.
     ===================================================================================== */

  function features(h) {
    const len = { C: 0, D: 0, H: 0, S: 0 },
      hcpBy = { C: 0, D: 0, H: 0, S: 0 },
      cards = { C: [], D: [], H: [], S: [] };
    let hcp = 0,
      aces = 0;
    for (const c of h) {
      const st = STRAIN_OF[c.s],
        pts = c.v >= 9 ? c.v - 8 : 0;
      len[st]++;
      hcpBy[st] += pts;
      hcp += pts;
      cards[st].push(c.v);
      if (c.v === 12) aces++;
    }
    const shape = SUITS4.map((x) => len[x]).sort((a, b) => b - a);
    const bal = shape[3] >= 2 && shape[2] >= 2 && !(shape[2] === 2 && shape[3] === 2) && shape[0] <= 5;
    const lengthPts = SUITS4.reduce((n, x) => n + Math.max(0, len[x] - 4), 0);
    const stop = {};
    for (const x of SUITS4) {
      const v = cards[x];
      stop[x] = v.includes(12) || (v.includes(11) && len[x] >= 2) || (v.includes(10) && len[x] >= 3) || (v.includes(9) && len[x] >= 4);
    }
    return { len, hcpBy, hcp, aces, bal, lengthPts, stop, shape, cards };
  }
  function shortPts(f, trump) {
    return SUITS4.filter((x) => x !== trump).reduce((n, x) => n + [5, 3, 1][f.len[x]] || n, 0);
  }

  /* Auction context for the player about to call. */
  function context(auction, me) {
    const partner = partnerOf(me);
    const calls = auction;
    const bids = calls.filter((x) => x.call.type === "bid");
    const opening = bids[0] || null;
    const mine = calls.filter((x) => x.p === me);
    const pcalls = calls.filter((x) => x.p === partner);
    const myBids = mine.filter((x) => x.call.type === "bid");
    const pBids = pcalls.filter((x) => x.call.type === "bid");
    const oppBids = bids.filter((x) => side(x.p) !== side(me));
    const pActive = pcalls.filter((x) => x.call.type !== "pass");
    const lastBid = lastBidOf(calls);
    const rho = calls.length ? calls[calls.length - 1] : null;
    let situation = "other";
    if (!opening) situation = "open";
    else if (side(opening.p) === side(me)) {
      if (opening.p === me) {
        const myAfter = calls.slice(calls.indexOf(opening) + 1).filter((x) => x.p === me);
        situation = myAfter.length ? "later" : pActive.length ? "openerRebid" : "openerAlone";
      }
      else if (!myBids.length && !mine.some((x) => x.call.type === "double")) {
        const o = opening.call;
        situation =
          o.level === 1 && o.strain === "N"
            ? "respond1NT"
            : o.level === 2 && o.strain === "N"
              ? "respond2NT"
              : o.level === 2 && o.strain === "C"
                ? "respond2C"
                : o.level === 1
                  ? "respond1"
                  : "respondPreempt";
      } else situation = "later";
    } else {
      const ourActive = calls.filter((x) => side(x.p) === side(me) && x.call.type !== "pass");
      if (!ourActive.length) situation = "overcall";
      else if (!mine.some((x) => x.call.type !== "pass")) {
        const first = ourActive[0];
        situation = first.call.type === "double" ? "advanceDouble" : first.call.strain === "N" && first.call.level === 1 ? "advance1NT" : "advanceOvercall";
      } else situation = "later";
    }
    // Blackwood: partner just asked with 4NT that is not a natural notrump raise.
    const pLast = pcalls.length ? pcalls[pcalls.length - 1].call : null;
    if (pLast && pLast.type === "bid" && pLast.level === 4 && pLast.strain === "N" && lastBid && lastBid.p === partner && isBlackwood(calls, partner))
      situation = "blackwoodReply";
    return { me, partner, calls, bids, opening, mine, pcalls, myBids, pBids, oppBids, lastBid, rho, situation, pLast };
  }
  function isBlackwood(calls, asker) {
    // 4NT is natural (quantitative) straight after partner's notrump bid; otherwise it asks for aces.
    const i = calls.findIndex((x) => x.p === asker && x.call.type === "bid" && x.call.level === 4 && x.call.strain === "N");
    if (i < 0) return false;
    const before = calls.slice(0, i).filter((x) => x.call.type === "bid");
    const ourSuitBid = before.some((x) => side(x.p) === side(asker) && x.call.strain !== "N");
    const prevPartner = calls.slice(0, i).filter((x) => x.p === partnerOf(asker) && x.call.type === "bid").pop();
    if (prevPartner && prevPartner.call.strain === "N") return false;
    return ourSuitBid;
  }

  /* What each player has shown so far (HCP range, minimum suit lengths, aces). */
  function blankInfo() {
    return { min: 0, max: 37, len: { C: 0, D: 0, H: 0, S: 0 }, maxLen: { C: 13, D: 13, H: 13, S: 13 }, bal: false, aces: null, asked: false, captainDone: false };
  }
  function infer(auction) {
    const info = [0, 1, 2, 3].map(blankInfo);
    for (let i = 0; i < auction.length; i++) {
      const { p, call } = auction[i];
      const ctx = context(auction.slice(0, i), p);
      const m = meaning(ctx, call, info);
      const inf = info[p];
      if (m.min !== undefined) inf.min = Math.max(inf.min, m.min);
      if (m.max !== undefined) inf.max = Math.min(inf.max, m.max);
      if (inf.max < inf.min) inf.max = inf.min;
      if (m.len) for (const k in m.len) inf.len[k] = Math.max(inf.len[k], m.len[k]);
      if (m.maxLen) for (const k in m.maxLen) inf.maxLen[k] = Math.min(inf.maxLen[k], m.maxLen[k]);
      if (m.bal) inf.bal = true;
      if (m.aces !== undefined) inf.aces = m.aces;
      if (m.asked) inf.asked = true;
    }
    return info;
  }
  function meaning(ctx, call, info) {
    const t = call.type,
      L = call.level,
      st = call.strain;
    const lenOf = (k, n) => ({ len: { [k]: n } });
    switch (ctx.situation) {
      case "open":
        if (t === "pass") return { max: 11 };
        if (t !== "bid") return {};
        if (st === "N") return L === 1 ? { min: 15, max: 17, bal: true } : L === 2 ? { min: 20, max: 21, bal: true } : { min: 25, max: 27, bal: true };
        if (L === 2 && st === "C") return { min: 22 };
        if (L === 2) return { min: 5, max: 10, ...lenOf(st, 6) };
        if (L >= 3) return { min: 5, max: 10, ...lenOf(st, 7) };
        return { min: 11, max: 21, ...lenOf(st, isMajor(st) ? 5 : 3) };
      case "respond1": {
        const os = ctx.opening.call.strain;
        if (t === "pass") return ctx.rho && ctx.rho.call.type === "pass" ? { max: 5 } : { max: 9 };
        if (t !== "bid") return { min: 10 };
        if (st === os) return L === 2 ? { min: 6, max: 9, ...lenOf(st, 3) } : L === 3 ? { min: 10, max: 12, ...lenOf(st, 3) } : { min: 13, max: 15, ...lenOf(st, 3) };
        if (st === "N") return L === 1 ? { min: 6, max: 10 } : L === 2 ? { min: 11, max: 12, bal: true } : { min: 13, max: 15, bal: true };
        return L === 1 ? { min: 6, ...lenOf(st, 4) } : { min: 10, ...lenOf(st, 4) };
      }
      case "respond1NT":
      case "advance1NT":
        if (t === "pass") return { max: 7 };
        if (t !== "bid") return { min: 8 };
        if (st === "N") return L === 2 ? { min: 8, max: 9 } : L === 3 ? { min: 10, max: 15 } : L === 4 ? { min: 16, max: 17 } : L === 6 ? { min: 18, max: 19 } : { min: 20 };
        if (L === 2) return { max: 7, ...lenOf(st, 5) };
        if (L === 3) return isMajor(st) ? { min: 10, ...lenOf(st, 5) } : { max: 7, ...lenOf(st, 6) };
        if (L === 4) return { min: 10, max: 15, ...lenOf(st, 6) };
        return {};
      case "respond2NT":
        if (t === "pass") return { max: 3 };
        if (t !== "bid") return {};
        if (st === "N") return L === 3 ? { min: 4, max: 10 } : L === 4 ? { min: 11, max: 12 } : { min: 13 };
        return isMajor(st) && L === 3 ? { min: 4, ...lenOf(st, 5) } : { min: 4, ...lenOf(st, 6) };
      case "respond2C":
        return {};
      case "respondPreempt":
        if (t === "pass") return { max: 15 };
        return { min: 15 };
      case "openerRebid": {
        if (t !== "bid") return {};
        const os = ctx.opening.call.strain;
        if (ctx.opening.call.strain === "N" || (ctx.opening.call.level === 2 && os === "C")) {
          if (os === "C" && ctx.opening.call.level === 2) return st === "N" && L === 2 ? { min: 22, max: 24, bal: true } : st === "N" && L === 3 ? { min: 25, max: 27, bal: true } : lenOf(st, 5);
          return {};
        }
        const pb = ctx.pBids[ctx.pBids.length - 1];
        const ps = pb ? pb.call.strain : null;
        const cheap = cheapestLevel(ctx.calls, st);
        if (ps && st === ps && ps !== os) return L === cheap ? { max: 15, ...lenOf(st, 4) } : L === cheap + 1 ? { min: 16, max: 18, ...lenOf(st, 4) } : { min: 19, ...lenOf(st, 4) };
        if (st === "N") return L === 1 ? { min: 12, max: 14, bal: true } : L === 2 && cheap === 1 ? { min: 18, max: 19, bal: true } : {};
        if (st === os) return L === cheap ? { max: 15, ...lenOf(st, 6) } : { min: 16, ...lenOf(st, 6) };
        if (STRAINS.indexOf(st) > STRAINS.indexOf(os) && L === 2) return { min: 17, ...lenOf(st, 4) };
        return lenOf(st, 4);
      }
      case "overcall": {
        if (t === "pass") return {};
        if (t === "double") return { min: 12 };
        if (t !== "bid") return {};
        if (st === "N" && L === 1) return { min: 15, max: 18, bal: true };
        const cheap = cheapestLevel(ctx.calls, st);
        if (L > cheap) return { min: 6, max: 10, ...lenOf(st, 6) };
        return L === 1 ? { min: 8, max: 16, ...lenOf(st, 5) } : { min: 11, max: 16, ...lenOf(st, 5) };
      }
      case "advanceOvercall": {
        if (t !== "bid") return t === "pass" ? { max: 7 } : {};
        const os = ctx.pBids[0] && ctx.pBids[0].call.strain;
        if (st === os) return { min: 6, ...lenOf(st, 3) };
        if (st === "N") return { min: 8 };
        return { min: 8, ...lenOf(st, 5) };
      }
      case "advanceDouble":
        if (t !== "bid") return {};
        return st === "N" ? { min: 6 } : { ...lenOf(st, 4), ...(L > cheapestLevel(ctx.calls, st) ? { min: 9 } : { max: 11 }) };
      case "blackwoodReply":
        if (t === "bid" && L === 5 && st !== "N") return { aces: ["C", "D", "H", "S"].indexOf(st) };
        return {};
      default: {
        if (t === "bid" && L === 4 && st === "N" && isBlackwood([...ctx.calls, { p: ctx.me, call }], ctx.me)) return { asked: true };
        if (t !== "bid") return {};
        // Uncontested later bids say how high this player wants to go: read them back with the same thresholds
        // the bots use (23 to invite, 25 for game, 33 for slam), counting partner's known strength.
        const strength = {};
        const contested = ctx.calls.slice(-1).some((x) => x.call.type === "bid" && side(x.p) !== side(ctx.me));
        if (info && !contested) {
          const pe = partnerExpect(info[ctx.partner]),
            g = gameLevel(st);
          if (L >= 6) strength.min = Math.round(31 - pe);
          else if (L === g) strength.min = Math.round(24 - pe);
          else if (L === g - 1 && L >= 2) Object.assign(strength, { min: Math.round(22 - pe), max: Math.round(26 - pe) });
        }
        if (st === "N") return strength;
        const ourBefore = ctx.calls.filter((x) => side(x.p) === side(ctx.me) && x.call.type === "bid" && x.call.strain === st);
        if (ourBefore.some((x) => x.p === ctx.me)) return { ...strength, ...lenOf(st, Math.min(6, (info ? info[ctx.me].len[st] : 4) + 1)) };
        if (ourBefore.length) return { ...strength, ...lenOf(st, 3) };
        return { ...strength, ...lenOf(st, 4) };
      }
    }
  }
  function cheapestLevel(calls, strain) {
    const lb = lastBidOf(calls);
    if (!lb) return 1;
    const r = bidRank(lb.call.level, lb.call.strain);
    for (let L = 1; L <= 7; L++) if (bidRank(L, strain) > r) return L;
    return 8;
  }
  function canBid(calls, level, strain) {
    if (level < 1 || level > 7) return false;
    const lb = lastBidOf(calls);
    return !lb || bidRank(level, strain) > bidRank(lb.call.level, lb.call.strain);
  }
  const BID = (level, strain) => ({ type: "bid", level, strain });
  const PASS = { type: "pass" };

  function longestSuit(f, among = SUITS4, prefer = "high") {
    let best = null;
    for (const x of among) {
      if (best === null || f.len[x] > f.len[best] || (f.len[x] === f.len[best] && (prefer === "high" ? STRAINS.indexOf(x) > STRAINS.indexOf(best) : false)))
        best = x;
    }
    return best;
  }
  function chooseOpening(f, seatNo) {
    const h = f.hcp;
    if (h >= 22) return BID(2, "C");
    if (f.bal && h >= 25 && h <= 27) return BID(3, "N");
    if (f.bal && h >= 20 && h <= 21) return BID(2, "N");
    if (f.bal && h >= 15 && h <= 17) return BID(1, "N");
    const ruleOf20 = h + f.shape[0] + f.shape[1] >= 20 && h >= 10;
    const fourth = seatNo === 4 && h + f.len.S < 15 && h < 12;
    if ((h >= 12 || ruleOf20) && !fourth) {
      if (f.len.S >= 5 || f.len.H >= 5) return BID(1, f.len.S >= f.len.H ? "S" : "H");
      if (f.len.D >= 4 && f.len.D >= f.len.C) return BID(1, f.len.D === 4 && f.len.C >= 5 ? "C" : "D");
      if (f.len.C >= 3) return BID(1, "C");
      return BID(1, "D");
    }
    if (seatNo < 4 && h >= 5 && h <= 10) {
      for (const x of ["S", "H", "D"]) if (f.len[x] === 6 && f.hcpBy[x] >= 4) return BID(2, x);
      for (const x of ["S", "H", "D", "C"]) if (f.len[x] >= 7 && f.hcpBy[x] >= 3) return BID(3, x);
    }
    return PASS;
  }

  function partnerExpect(pi) {
    const span = pi.max - pi.min;
    return span > 12 ? pi.min + 3 : pi.min + span * 0.4;
  }
  function bestFit(f, pi) {
    let best = null,
      total = 0;
    for (const x of ["S", "H", "D", "C"]) {
      const t = f.len[x] + pi.len[x];
      if (pi.len[x] >= 3 && t >= 8 && (best === null || t > total + (isMajor(best) && !isMajor(x) ? 1 : 0) || (isMajor(x) && !isMajor(best) && t >= 8)))
        if (!(best && isMajor(best) && !isMajor(x))) {
          best = x;
          total = t;
        }
    }
    return best ? { strain: best, total } : null;
  }
  function gameLevel(strain) {
    return strain === "N" ? 3 : isMajor(strain) ? 4 : 5;
  }

  function chooseCall(s, me) {
    const ctx = context(s.auction, me);
    const f = features(s.h[me]);
    const info = infer(s.auction);
    let c = decide(ctx, f, info, s);
    // A planned bid can be crowded out by the opponents: fall back to placing the contract.
    if (c && c.type === "bid" && !canBid(s.auction, c.level, c.strain) && ctx.situation !== "later") c = placement(ctx, f, info, s);
    if (!c || (c.type === "bid" && !canBid(s.auction, c.level, c.strain))) c = PASS;
    const ok = auctionCalls(s.auction, me);
    return ok.some((x) => same(x, c)) ? c : PASS;
  }

  function decide(ctx, f, info, s) {
    const calls = ctx.calls,
      h = f.hcp,
      pi = info[ctx.partner];
    const seatNo = calls.length + 1;
    switch (ctx.situation) {
      case "open":
        return chooseOpening(f, seatNo);
      case "openerAlone":
        return compete(ctx, f, info, s);
      case "respond1":
        return respondOne(ctx, f, info);
      case "respond1NT":
      case "advance1NT":
        return respondNT(ctx, f, ctx.situation === "advance1NT" ? 15 : 15, 1);
      case "respond2NT":
        return respondNT(ctx, f, 20, 2);
      case "respond2C":
        if (ctx.rho && ctx.rho.call.type !== "pass") return h >= 6 ? placement(ctx, f, info, s) : PASS;
        return BID(2, "D");
      case "respondPreempt": {
        const o = ctx.opening.call;
        if (isMajor(o.strain) && f.len[o.strain] >= 3 && h >= (o.level === 2 ? 16 : 15)) return BID(4, o.strain);
        if (f.bal && h >= 17 && oppStops(ctx, f)) return BID(3, "N");
        return PASS;
      }
      case "openerRebid":
        return openerRebid(ctx, f, info, s);
      case "overcall":
        return overcall(ctx, f, s);
      case "advanceOvercall":
        return advanceOvercall(ctx, f, info, s);
      case "advanceDouble":
        return advanceDouble(ctx, f, info, s);
      case "blackwoodReply": {
        const n = f.aces % 4;
        return BID(5, ["C", "D", "H", "S"][n]);
      }
      default:
        return placement(ctx, f, info, s);
    }
  }
  function oppStops(ctx, f) {
    const opp = new Set(ctx.oppBids.filter((x) => x.call.strain !== "N").map((x) => x.call.strain));
    return [...opp].every((x) => f.stop[x]);
  }
  function respondOne(ctx, f, info) {
    const o = ctx.opening.call.strain,
      h = f.hcp,
      calls = ctx.calls;
    const interfered = ctx.rho && ctx.rho.call.type !== "pass";
    const support = isMajor(o) ? f.len[o] >= 3 : f.len[o] >= (o === "C" ? 5 : 4);
    const dp = h + (support ? shortPts(f, o) : f.lengthPts);
    if (interfered && ctx.rho.call.type === "bid") {
      const os = ctx.rho.call.strain;
      if (support && dp >= 6) {
        const L = dp >= 13 && isMajor(o) ? 4 : dp >= 10 ? Math.max(3, cheapestLevel(calls, o)) : cheapestLevel(calls, o);
        if (L <= (dp >= 13 ? 4 : 3)) return BID(L, o);
      }
      if (os !== "N" && f.len[os] >= 4 && f.hcpBy[os] >= 4 && h >= 10 && ctx.rho.call.level >= 2) return { type: "double" };
      for (const x of ["S", "H", "D", "C"]) {
        const L = cheapestLevel(calls, x);
        if (x !== os && f.len[x] >= 5 && ((L === 1 && h >= 6) || (L === 2 && h >= 10))) return BID(L, x);
      }
      if (os !== "N" && f.stop[os]) {
        const L = cheapestLevel(calls, "N");
        if (L === 1 && h >= 8 && h <= 10) return BID(1, "N");
        if (L <= 2 && h >= 11 && h <= 12) return BID(2, "N");
        if (L <= 3 && h >= 13) return BID(3, "N");
      }
      return PASS;
    }
    if (h < 6) return PASS;
    if (support && isMajor(o)) {
      if (dp <= 9) return BID(2, o);
      if (dp <= 12) return BID(3, o);
      if (dp <= 15) return BID(4, o);
    }
    // New suit at the one level (up the line with four-card suits, longest first with five or more).
    const oneLevel = ["D", "H", "S"].filter((x) => STRAINS.indexOf(x) > STRAINS.indexOf(o) && f.len[x] >= 4);
    if (oneLevel.length && !(support && isMajor(o) && h <= 15)) {
      const long = oneLevel.filter((x) => f.len[x] >= 5);
      const pick = long.length ? long.sort((a, b) => f.len[b] - f.len[a] || STRAINS.indexOf(b) - STRAINS.indexOf(a))[0] : oneLevel.filter((x) => x !== "D" || !oneLevel.some(isMajor))[0];
      if (pick) return BID(1, pick);
    }
    if (support && isMinor(o)) {
      if (dp <= 9 && !f.bal) return BID(2, o);
      if (dp >= 10 && dp <= 12) return BID(3, o);
    }
    if (h <= 10) return BID(1, "N");
    // Two-level new suit (10+), lower-ranking than the opening suit.
    const two = ["C", "D", "H"].filter((x) => STRAINS.indexOf(x) < STRAINS.indexOf(o) && f.len[x] >= (x === "H" ? 5 : 4));
    if (two.length) return BID(2, two.sort((a, b) => f.len[b] - f.len[a])[0]);
    if (f.bal || true) {
      if (h <= 12) return BID(2, "N");
      if (h <= 15) return BID(3, "N");
    }
    const lg = longestSuit(f);
    return BID(cheapestLevel(ctx.calls, lg), lg);
  }
  function respondNT(ctx, f, base, level) {
    const h = f.hcp,
      calls = ctx.calls;
    if (ctx.rho && ctx.rho.call.type !== "pass") {
      for (const x of ["S", "H"]) if (f.len[x] >= 5 && h >= 10 && canBid(calls, 4, x)) return BID(4, x);
      if (h + base >= 25 && canBid(calls, 3, "N") && oppStops(ctx, f)) return BID(3, "N");
      for (const x of ["S", "H", "D", "C"]) {
        const L = cheapestLevel(calls, x);
        if (f.len[x] >= 5 && L <= 2) return BID(L, x);
      }
      if (ctx.rho.call.type === "bid" && h >= 8) return { type: "double" };
      return PASS;
    }
    if (level === 2) {
      if (h <= 3) return PASS;
      for (const x of ["S", "H"]) if (f.len[x] >= 6 && h <= 10) return BID(4, x);
      for (const x of ["S", "H"]) if (f.len[x] >= 5 && h <= 10) return BID(3, x);
      if (h <= 10) return BID(3, "N");
      if (h <= 12) return BID(4, "N");
      if (h <= 15) return BID(6, "N");
      return BID(7, "N");
    }
    // Over 1NT.
    if (h <= 7) {
      for (const x of ["S", "H", "D"]) if (f.len[x] >= 5) return BID(2, x);
      if (f.len.C >= 6) return BID(3, "C");
      return PASS;
    }
    if (h <= 9) {
      for (const x of ["S", "H"]) if (f.len[x] >= 6) return BID(2, x);
      return BID(2, "N");
    }
    if (h <= 15) {
      for (const x of ["S", "H"]) if (f.len[x] >= 6) return BID(4, x);
      for (const x of ["S", "H"]) if (f.len[x] >= 5) return BID(3, x);
      return BID(3, "N");
    }
    if (h <= 17) return BID(4, "N");
    if (h <= 19) return BID(6, "N");
    return BID(7, "N");
  }
  function openerRebid(ctx, f, info, s) {
    const o = ctx.opening.call,
      h = f.hcp,
      calls = ctx.calls;
    const pb = ctx.pBids[ctx.pBids.length - 1],
      pl = ctx.pcalls[ctx.pcalls.length - 1].call;
    // Partner doubled the opponents (penalty) or passed: compete or pass.
    if (!pb) return pl.type === "double" ? PASS : compete(ctx, f, info, s);
    const ps = pb.call.strain,
      pL = pb.call.level;
    if (o.strain === "N" && o.level <= 2) {
      // Partner answered our notrump opening.
      const bonus = o.level === 1 ? h - 15 : h - 20;
      if (ps === "N") {
        if (pL === 2) return bonus >= 1 ? BID(3, "N") : PASS;
        if (pL === 4) return bonus >= 2 || (o.level === 2 && bonus >= 1) ? BID(6, "N") : PASS;
        return PASS;
      }
      if (pL === 3 && isMajor(ps)) return f.len[ps] >= 3 ? BID(4, ps) : BID(3, "N");
      return PASS;
    }
    if (o.level === 2 && o.strain === "C") {
      // 2♣ - 2♦: show the hand.
      if (f.bal && h <= 24) return BID(2, "N");
      if (f.bal && h <= 27) return BID(3, "N");
      const lg = longestSuit(f);
      return BID(cheapestLevel(calls, lg), lg);
    }
    if (o.level >= 2) return placement(ctx, f, info, s);
    const os = o.strain;
    if (ps === os || ps === "N") return placement(ctx, f, info, s);
    // Partner named a new suit: forcing for one round.
    const support = f.len[ps] >= 4 || (isMajor(ps) && f.len[ps] >= 3 && pL === 2);
    const tp = h + (support ? shortPts(f, ps) : f.lengthPts);
    if (pL === 1) {
      if (support && f.len[ps] >= 4) {
        if (tp >= 19) return isMajor(ps) ? BID(4, ps) : BID(3, "N");
        if (tp >= 16) return BID(3, ps);
        return BID(2, ps);
      }
      const oneUp = ["H", "S"].filter((x) => x !== os && STRAINS.indexOf(x) > STRAINS.indexOf(ps) && f.len[x] >= 4);
      if (oneUp.length && h <= 18) return BID(1, oneUp[oneUp.length - 1] === "S" && oneUp.includes("H") && f.len.H > f.len.S ? "H" : oneUp[0]);
      if (f.bal && h <= 14) return BID(1, "N");
      if (f.bal && h >= 18 && h <= 19) return BID(2, "N");
      if (f.len[os] >= 6) return BID(h >= 16 ? 3 : 2, os);
      const second = SUITS4.filter((x) => x !== os && x !== ps && f.len[x] >= 4);
      const lower = second.filter((x) => STRAINS.indexOf(x) < STRAINS.indexOf(os));
      if (lower.length) return BID(cheapestLevel(calls, lower[0]), lower[0]);
      if (second.length && h >= 17) return BID(cheapestLevel(calls, second[0]), second[0]);
      if (f.bal || h <= 14) return BID(cheapestLevel(calls, "N"), "N");
      return BID(cheapestLevel(calls, os), os);
    }
    // Two-level reply (10+).
    if (support) return tp >= 15 ? (isMajor(ps) ? BID(4, ps) : BID(3, "N")) : BID(3, ps);
    if (f.len[os] >= 6) return BID(cheapestLevel(calls, os), os);
    if (f.bal) return h <= 14 ? BID(2, "N") : BID(3, "N");
    const second = SUITS4.filter((x) => x !== os && x !== ps && f.len[x] >= 4);
    if (second.length && cheapestLevel(calls, second[0]) <= 2) return BID(2, second[0]);
    return BID(cheapestLevel(calls, os), os);
  }
  function overcall(ctx, f, s) {
    const h = f.hcp,
      calls = ctx.calls;
    const oppSuits = [...new Set(ctx.oppBids.map((x) => x.call.strain))].filter((x) => x !== "N");
    const lb = ctx.lastBid;
    const balancing = calls.length >= 3 && calls.slice(-2).every((x) => x.call.type === "pass") && lb.call.level <= 2;
    const adj = balancing ? 3 : 0;
    if (lb.call.level >= 4) return h >= 16 && oppSuits.every((x) => f.len[x] <= 1) ? { type: "double" } : PASS;
    if (lb.call.level === 1 && lb.call.strain !== "N" && f.bal && h >= 15 - adj && h <= 18 && oppStops(ctx, f)) return BID(1, "N");
    // Weak jump overcall.
    if (!balancing && h >= 6 && h <= 10)
      for (const x of ["S", "H", "D", "C"]) {
        const L = cheapestLevel(calls, x) + 1;
        if (!oppSuits.includes(x) && f.len[x] >= 6 && f.hcpBy[x] >= 4 && L <= 3) return BID(L, x);
      }
    // Simple overcall.
    for (const x of ["S", "H", "D", "C"].sort((a, b) => f.len[b] - f.len[a])) {
      if (oppSuits.includes(x) || f.len[x] < 5) continue;
      const L = cheapestLevel(calls, x);
      const quality = f.hcpBy[x] >= 3 || f.len[x] >= 6;
      if (L === 1 && h >= 8 - adj && h <= 16 && quality) return BID(1, x);
      if (L === 2 && h >= 11 - adj && h <= 16 && quality && (f.len[x] >= 6 || f.hcpBy[x] >= 5)) return BID(2, x);
      if (L === 3 && h >= 13 && f.len[x] >= 6) return BID(3, x);
    }
    // Takeout double: short in their suits, something in the others; or a strong hand.
    if (lb.call.strain !== "N") {
      const others = SUITS4.filter((x) => !oppSuits.includes(x));
      const shortTheirs = oppSuits.every((x) => f.len[x] <= 2);
      const okOthers = others.filter((x) => f.len[x] >= 3).length >= others.length - (others.length > 2 ? 1 : 0);
      if (h >= 12 - adj && shortTheirs && okOthers) return { type: "double" };
      if (h >= 17) return { type: "double" };
    }
    if (lb.call.strain === "N" && h >= 15) return { type: "double" };
    return PASS;
  }
  function advanceOvercall(ctx, f, info, s) {
    const h = f.hcp,
      calls = ctx.calls;
    const pb = ctx.pBids[0];
    if (!pb) return placement(ctx, f, info, s);
    const ps = pb.call.strain;
    if (ps !== "N" && f.len[ps] >= 3) {
      const dp = h + shortPts(f, ps);
      const c = cheapestLevel(calls, ps);
      if (dp >= 13 && isMajor(ps) && c <= 4) return BID(4, ps);
      if (dp >= 10 && c + 1 <= 3) return BID(c + 1, ps);
      if (dp >= 6 && c <= 3 && (f.len[ps] >= 4 || c <= 2)) return BID(c, ps);
      return PASS;
    }
    const oppSuits = [...new Set(ctx.oppBids.map((x) => x.call.strain))].filter((x) => x !== "N");
    if (oppSuits.every((x) => f.stop[x])) {
      const L = cheapestLevel(calls, "N");
      if (h >= 13 && L <= 3) return BID(3, "N");
      if (h >= 8 && L <= 2 && h <= 12) return BID(L, "N");
    }
    for (const x of ["S", "H", "D", "C"]) {
      const L = cheapestLevel(calls, x);
      if (!oppSuits.includes(x) && x !== ps && f.len[x] >= 5 && h >= 8 && L <= 2) return BID(L, x);
    }
    return PASS;
  }
  function advanceDouble(ctx, f, info, s) {
    const h = f.hcp,
      calls = ctx.calls;
    const oppSuits = [...new Set(ctx.oppBids.map((x) => x.call.strain))].filter((x) => x !== "N");
    const freeBid = ctx.rho && ctx.rho.call.type !== "pass";
    // Convert to penalties with a strong holding in their suit.
    if (!freeBid && oppSuits.length === 1 && f.len[oppSuits[0]] >= 5 && f.hcpBy[oppSuits[0]] >= 5 && h >= 8) return PASS;
    if (freeBid && h < 6) return PASS;
    const pool = SUITS4.filter((x) => !oppSuits.includes(x));
    const pick = pool.slice().sort((a, b) => f.len[b] + (isMajor(b) ? 0.5 : 0) - (f.len[a] + (isMajor(a) ? 0.5 : 0)))[0];
    const L = cheapestLevel(calls, pick);
    if (h >= 12) {
      if (isMajor(pick) && f.len[pick] >= 4 && canBid(calls, 4, pick)) return BID(4, pick);
      if (oppSuits.every((x) => f.stop[x]) && canBid(calls, 3, "N")) return BID(3, "N");
      return BID(Math.min(7, L + 1), pick);
    }
    if (h >= 9 && L + 1 <= 3) return BID(L + 1, pick);
    if (!freeBid && h >= 6 && h <= 10 && oppSuits.every((x) => f.stop[x]) && f.len[pick] < 4 && cheapestLevel(calls, "N") === 1) return BID(1, "N");
    return L <= 3 || !freeBid ? BID(L, pick) : PASS;
  }
  function compete(ctx, f, info, s) {
    // Our side has bid, opponents came in. Raise with a fit up to the safe level, double when they are too high.
    const pi = info[ctx.partner],
      calls = ctx.calls,
      lb = ctx.lastBid;
    if (lb && side(lb.p) !== side(ctx.me)) {
      const dbl = penaltyDouble(ctx, f, info);
      if (dbl) return dbl;
    }
    const ourSuits = [...new Set(ctx.calls.filter((x) => side(x.p) === side(ctx.me) && x.call.type === "bid" && x.call.strain !== "N").map((x) => x.call.strain))];
    for (const x of ourSuits) {
      const total = f.len[x] + Math.max(pi.len[x], info[ctx.me].len[x] && x !== ctx.opening?.call.strain ? 0 : 0);
      const fitTotal = f.len[x] + pi.len[x];
      const myLen = f.len[x];
      const L = cheapestLevel(calls, x);
      if (lb && side(lb.p) === side(ctx.me)) return PASS;
      if (fitTotal >= 8 && L <= Math.min(3, fitTotal - 6) && f.hcp + partnerExpect(pi) >= 18) return BID(L, x);
      if (myLen >= 6 && pi.len[x] === 0 && L <= 2 && f.hcp >= 12) return BID(L, x);
      void total;
    }
    if (ctx.situation === "openerAlone" && lb && side(lb.p) !== side(ctx.me)) {
      const os = ctx.opening.call.strain;
      if (f.hcp >= 16 && os !== "N") {
        const others = SUITS4.filter((x) => x !== os && !ctx.oppBids.some((b) => b.call.strain === x));
        const sec = others.find((x) => f.len[x] >= 4 && cheapestLevel(calls, x) <= 2);
        if (sec) return BID(cheapestLevel(calls, sec), sec);
      }
    }
    return PASS;
  }
  function penaltyDouble(ctx, f, info) {
    const lb = ctx.lastBid;
    if (!lb || side(lb.p) === side(ctx.me) || doubleState(ctx.calls) || lb.call.level < 2) return null;
    const pi = info[ctx.partner],
      st = lb.call.strain;
    const need = 6 + lb.call.level;
    let mine = 0;
    for (const x of SUITS4) {
      const v = f.cards[x];
      if (v.includes(12)) mine += 1;
      if (v.includes(11) && f.len[x] >= 2) mine += x === st || f.len[x] <= 5 ? 0.8 : 0.5;
      if (v.includes(10) && f.len[x] >= 3) mine += 0.4;
    }
    if (st !== "N" && f.len[st] >= 4) mine += (f.len[st] - 3) * 0.7 + (f.hcpBy[st] >= 3 ? 0.5 : 0);
    const theirs = 13 - (mine + partnerExpect(pi) / 4);
    const fitSelf = st !== "N" && f.len[st] <= 1;
    if (mine >= 2 && !fitSelf && theirs <= need - 2.2) return { type: "double" };
    return null;
  }
  function placement(ctx, f, info, s) {
    const calls = ctx.calls,
      pi = info[ctx.partner],
      me = info[ctx.me],
      lb = ctx.lastBid;
    const ours = lb && side(lb.p) === side(ctx.me);
    // Blackwood: the asker places the contract, the replier then passes.
    if (me.asked && pi.aces !== null && ctx.pLast && ctx.pLast.type === "bid" && ctx.pLast.level === 5) return afterBlackwood(ctx, f, info);
    if (pi.asked) return PASS;
    if (!ours && lb) {
      const dbl = penaltyDouble(ctx, f, info);
      if (dbl) return dbl;
    }
    const fit = bestFit(f, pi);
    const myPts = f.hcp + (fit && f.len[fit.strain] <= pi.len[fit.strain] ? shortPts(f, fit.strain) : f.lengthPts);
    const combined = myPts + partnerExpect(pi);
    const combinedMin = f.hcp + pi.min;
    const oppSuits = [...new Set(ctx.oppBids.map((x) => x.call.strain))].filter((x) => x !== "N");
    const stops = oppSuits.every((x) => f.stop[x]) || pi.bal;
    let strain;
    if (fit && isMajor(fit.strain)) strain = fit.strain;
    else if ((f.bal || pi.bal) && stops) strain = "N";
    else if (fit) strain = combined >= 29 || !stops ? fit.strain : "N";
    else {
      const own = SUITS4.filter((x) => f.len[x] >= 6 && !oppSuits.includes(x)).sort((a, b) => f.len[b] - f.len[a])[0];
      strain = own && (isMajor(own) || !stops) ? own : "N";
    }
    let level;
    if (combined >= 37 && combinedMin >= 33) level = 7;
    else if (combined >= 33 && combinedMin >= 30) level = 6;
    else if (combined >= 25) level = gameLevel(strain);
    else if (combined >= 23) level = gameLevel(strain) - 1;
    else level = 0;
    // Five of a minor needs real extra strength; otherwise prefer 3NT or a partscore.
    if (isMinor(strain) && level === 5 && combined < 28) level = stops ? ((strain = "N"), 3) : 0;
    if (isMinor(strain) && level === 4) level = 0;
    const gameForced = gameForcing(ctx);
    if (gameForced && level < gameLevel(strain)) level = gameLevel(strain);
    // Slam: ask for aces first in a suit; bid notrump slams directly.
    if (level >= 6 && strain !== "N" && !me.asked && canBid(calls, 4, "N")) return BID(4, "N");
    if (level >= 1) {
      if (canBid(calls, level, strain)) return BID(level, strain);
      // Already at or past the target.
      if (ours) return forcedOrPass(ctx, f, info);
      return competeOrPass(ctx, f, info, s, fit);
    }
    // Partscore: keep partner's contract if it fits, otherwise improve it cheaply.
    if (ours && lb.p === ctx.partner) {
      const ps = lb.call.strain;
      if (forcing(ctx)) return forcedOrPass(ctx, f, info);
      if (ps === "N" && !f.bal) {
        const own = SUITS4.filter((x) => f.len[x] >= 6).sort((a, b) => f.len[b] - f.len[a])[0];
        if (own && canBid(calls, 2, own) && cheapestLevel(calls, own) <= 2) return BID(cheapestLevel(calls, own), own);
      }
      if (ps !== "N" && f.len[ps] <= 1 && pi.len[ps] <= 5) {
        const own = SUITS4.filter((x) => f.len[x] >= 6 && x !== ps)[0];
        if (own && cheapestLevel(calls, own) <= 2) return BID(cheapestLevel(calls, own), own);
      }
      return PASS;
    }
    if (ours) return PASS;
    return competeOrPass(ctx, f, info, s, fit);
  }
  function gameForcing(ctx) {
    // After 2♣ (unless opener rebid 2NT) our side must reach game.
    const o = ctx.opening;
    if (!o || side(o.p) !== side(ctx.me) || o.call.level !== 2 || o.call.strain !== "C") return false;
    const openerBids = ctx.calls.filter((x) => x.p === o.p && x.call.type === "bid");
    return !(openerBids[1] && openerBids[1].call.level === 2 && openerBids[1].call.strain === "N");
  }
  function forcing(ctx) {
    // A new suit by responder (or opener's reverse/jump) asks for one more bid.
    const lb = ctx.lastBid;
    if (!lb || lb.p !== ctx.partner || lb.call.strain === "N") return gameForcing(ctx) && lb && lb.call.level < 4;
    if (gameForcing(ctx)) return bidRank(lb.call.level, lb.call.strain) < bidRank(gameLevel(lb.call.strain), lb.call.strain);
    const o = ctx.opening;
    if (!o || side(o.p) !== side(ctx.me)) return false;
    const st = lb.call.strain;
    const earlier = ctx.calls.slice(0, -1).some((x) => side(x.p) === side(ctx.me) && x.call.type === "bid" && x.call.strain === st);
    if (earlier) return false;
    if (lb.call.level >= gameLevel(st)) return false;
    return o.p === ctx.me; // partner (the responder) bid a new suit
  }
  function forcedOrPass(ctx, f, info) {
    if (!forcing(ctx)) return PASS;
    const calls = ctx.calls,
      lb = ctx.lastBid,
      ps = lb.call.strain;
    if (ps !== "N" && f.len[ps] >= 3 && canBid(calls, cheapestLevel(calls, ps), ps)) return BID(cheapestLevel(calls, ps), ps);
    const own = SUITS4.filter((x) => f.len[x] >= 5).sort((a, b) => f.len[b] - f.len[a])[0];
    if (own && cheapestLevel(calls, own) <= 4) return BID(cheapestLevel(calls, own), own);
    const L = cheapestLevel(calls, "N");
    return L <= 4 ? BID(L, "N") : PASS;
  }
  function competeOrPass(ctx, f, info, s, fit) {
    const calls = ctx.calls,
      pi = info[ctx.partner],
      lb = ctx.lastBid;
    if (!lb || side(lb.p) === side(ctx.me)) return PASS;
    if (fit) {
      const L = cheapestLevel(calls, fit.strain);
      if (L <= Math.min(fit.total - 6, 4) && f.hcp + partnerExpect(pi) >= 17 + (L - 2) * 2) return BID(L, fit.strain);
    }
    return PASS;
  }
  function afterBlackwood(ctx, f, info) {
    const pi = info[ctx.partner],
      calls = ctx.calls;
    let theirAces = pi.aces;
    if (theirAces === 0 && f.aces === 0) theirAces = 4;
    const total = f.aces + theirAces;
    const fit = bestFit(f, pi);
    const strain = fit ? fit.strain : "N";
    const combined = f.hcp + partnerExpect(pi);
    const level = total <= 2 ? 5 : total === 3 ? 6 : combined >= 36 ? 7 : 6;
    if (canBid(calls, level, strain)) return BID(level, strain);
    if (level >= 6 && canBid(calls, 6, strain)) return BID(6, strain);
    return PASS;
  }

  /* ---------------- card play ---------------- */
  // Knowledge of one seat: the cards it can see, cards still unseen, and seats' remaining counts and voids.
  function playKnowledge(s, seat) {
    const ctl = s.actor;
    const known = {};
    known[ctl] = s.h[ctl].slice();
    if (dummyVisible(s) || ctl === s.declarer || ctl === s.dummy) {
      if (ctl === s.declarer || ctl === s.dummy) {
        known[s.declarer] = s.h[s.declarer].slice();
        known[s.dummy] = s.h[s.dummy].slice();
      } else if (dummyVisible(s)) known[s.dummy] = s.h[s.dummy].slice();
    }
    known[seat] = s.h[seat].slice();
    return known;
  }
  function sampleWorld(s, known, info, tries = 30) {
    const unknownSeats = [0, 1, 2, 3].filter((p) => !known[p]);
    const pool = [];
    const seen = new Set();
    for (const p in known) for (const c of known[p]) seen.add(c.id);
    for (const p of unknownSeats) for (const c of s.h[p]) pool.push(c);
    let fallback = null;
    for (let t = 0; t < tries; t++) {
      const cards = shuffleWith(s, pool.slice());
      const hands = {};
      for (const p of unknownSeats) hands[p] = [];
      let ok = true;
      // Place cards honouring shown voids.
      cards.sort((a, b) => voidCount(s, unknownSeats, b) - voidCount(s, unknownSeats, a));
      for (const c of cards) {
        const st = STRAIN_OF[c.s];
        const open = unknownSeats.filter((p) => hands[p].length < s.h[p].length && !s.voids[p][st]);
        if (!open.length) {
          ok = false;
          break;
        }
        hands[open[Math.floor(rand(s) * open.length)]].push(c);
      }
      if (!ok) continue;
      const world = [0, 1, 2, 3].map((p) => (known[p] ? known[p].slice() : hands[p]));
      if (!fallback) fallback = world;
      if (info && !fitsBidding(s, world, info)) continue;
      return world;
    }
    return fallback || [0, 1, 2, 3].map((p) => s.h[p].slice());
  }
  function voidCount(s, seats, c) {
    const st = STRAIN_OF[c.s];
    return seats.filter((p) => s.voids[p][st]).length;
  }
  function fitsBidding(s, world, info) {
    // Rough check that a sampled layout agrees with what the bidding showed (points and suit lengths).
    for (let p = 0; p < 4; p++) {
      const all = world[p].concat(s.played.filter((x) => x.p === p).map((x) => x.card));
      const f = features(all);
      const inf = info[p];
      if (f.hcp < inf.min - 2 || f.hcp > inf.max + 2) return false;
      for (const k of SUITS4) if (f.len[k] < inf.len[k] - 1) return false;
    }
    return true;
  }

  // Fast rule-of-thumb play used by easy bots and inside the look-ahead.
  function heuristicCard(hand, trick, trump, playedIds, seat, ctx) {
    const led = trick.length ? trick[0].card.s : null;
    const follow = led ? hand.filter((c) => c.s === led) : [];
    const options = led && follow.length ? follow : hand;
    const low = (a) => a.reduce((x, y) => (y.v < x.v ? y : x));
    const high = (a) => a.reduce((x, y) => (y.v > x.v ? y : x));
    const isMaster = (c) => {
      for (let v = c.v + 1; v <= 12; v++) {
        const id = SU.indexOf(c.s) * 13 + v;
        if (!playedIds.has(id) && !hand.some((x) => x.id === id)) return false;
      }
      return true;
    };
    if (!trick.length) {
      // Lead.
      const declaring = ctx && ctx.declaringSide === side(seat);
      if (trump && declaring && ctx.oppTrumps > 0) {
        const tr = hand.filter((c) => c.s === trump);
        if (tr.length) {
          const m = tr.filter(isMaster);
          return m.length ? high(m) : low(tr);
        }
      }
      const masters = hand.filter((c) => isMaster(c) && c.s !== trump);
      if (masters.length && (declaring || ctx?.tricksLeft <= 6)) return high(masters);
      const bySuit = {};
      for (const c of hand) (bySuit[c.s] = bySuit[c.s] || []).push(c);
      let bestSuit = null,
        bestScore = -1e9;
      for (const st in bySuit) {
        const cs = bySuit[st].sort((a, b) => b.v - a.v);
        let sc = cs.length * 2;
        if (st === trump) sc -= declaring ? 0 : 6;
        if (ctx && ctx.partnerSuit === st) sc += 8;
        if (cs[0].v === 12 && !(cs[1] && cs[1].v === 11) && trump) sc -= 4;
        if (cs[0].v >= 10 && cs[1] && cs[1].v === cs[0].v - 1) sc += 5;
        if (trump && !declaring && cs.length === 1 && st !== trump && ctx && ctx.myTrumps > 0) sc += 4;
        if (sc > bestScore) {
          bestScore = sc;
          bestSuit = st;
        }
      }
      const cs = bySuit[bestSuit].sort((a, b) => b.v - a.v);
      if (cs.length >= 2 && cs[0].v >= 9 && cs[1].v === cs[0].v - 1) return cs[0];
      if (cs.length >= 4) return cs[3];
      return cs[cs.length - 1];
    }
    // Who is winning so far.
    const winnerNow = trickWinner(trick, trump);
    const winCard = trick.find((x) => x.p === winnerNow).card;
    const partnerWinning = side(winnerNow) === side(seat);
    const beats = (c) => (c.s === winCard.s ? c.v > winCard.v : c.s === trump);
    const last = trick.length === 3;
    if (follow.length) {
      if (partnerWinning && (last || isMaster(winCard) || (trick.length === 2 && winCard.v >= 10))) return low(follow);
      const winners = follow.filter(beats);
      if (!winners.length) return low(follow);
      if (trick.length === 1 && !(winCard.v >= 9)) {
        // Second hand low, unless we can win cheaply with a master card.
        const m = winners.filter(isMaster);
        return m.length && ctx && ctx.tricksLeft <= 4 ? low(m) : low(follow);
      }
      return low(winners);
    }
    // Cannot follow.
    const trumps = trump ? hand.filter((c) => c.s === trump) : [];
    if (!partnerWinning || (!last && !isMaster(winCard))) {
      const ruffs = trumps.filter(beats);
      if (ruffs.length && !partnerWinning) return low(ruffs);
    }
    const discards = hand.filter((c) => c.s !== trump);
    const pool = discards.length ? discards : hand;
    // Throw from the weakest suit, keeping winners.
    const losers = pool.filter((c) => !isMaster(c));
    return low(losers.length ? losers : pool);
  }
  function playContext(s, seat, hands) {
    const trump = trumpSuit(s);
    const declaringSide = side(s.declarer);
    const opp = [0, 1, 2, 3].filter((p) => side(p) !== side(seat));
    const partnerCalls = s.auction.filter((x) => x.p === partnerOf(seat) && x.call.type === "bid" && x.call.strain !== "N");
    return {
      declaringSide,
      oppTrumps: trump && hands ? opp.reduce((n, p) => n + hands[p].filter((c) => c.s === trump).length, 0) : 1,
      myTrumps: trump ? s.h[seat].filter((c) => c.s === trump).length : 0,
      partnerSuit: partnerCalls.length ? SUIT_OF[partnerCalls[0].call.strain] : null,
      tricksLeft: 13 - s.tricks[0] - s.tricks[1],
    };
  }
  function rollout(s, world, firstCard) {
    // Play the rest of the deal with heuristic play for every seat; returns tricks won by each side from now on.
    const hands = world.map((h) => h.slice());
    const trump = trumpSuit(s);
    const playedIds = new Set(s.played.map((x) => x.card.id));
    let trick = s.trick.map((x) => ({ p: x.p, card: x.card }));
    let seat = s.seatToPlay;
    const won = [0, 0];
    let first = true;
    const total = 13 - s.tricks[0] - s.tricks[1];
    const baseCtx = { declaringSide: side(s.declarer), oppTrumps: 1, myTrumps: 1, partnerSuit: null, tricksLeft: total };
    let done = 0;
    while (done < total) {
      const hand = hands[seat];
      let card;
      if (first) {
        card = hand.find((c) => c.id === firstCard.id);
        first = false;
      } else {
        baseCtx.tricksLeft = total - done;
        if (trump) {
          const opp = [0, 1, 2, 3].filter((p) => side(p) !== side(seat));
          baseCtx.oppTrumps = opp.reduce((n, p) => n + hands[p].filter((c) => c.s === trump).length, 0);
        }
        card = heuristicCard(hand, trick, trump, playedIds, seat, baseCtx);
      }
      hand.splice(hand.indexOf(card), 1);
      playedIds.add(card.id);
      trick.push({ p: seat, card });
      if (trick.length === 4) {
        const w = trickWinner(trick, trump);
        won[side(w)]++;
        trick = [];
        seat = w;
        done++;
      } else seat = nextSeat(seat);
    }
    return won;
  }
  function distinctCandidates(s, hand, options) {
    // Cards next to each other in rank (nothing unplayed between them outside this hand) play the same way.
    const playedIds = new Set(s.played.map((x) => x.card.id));
    const out = [];
    const bySuit = {};
    for (const c of options) (bySuit[c.s] = bySuit[c.s] || []).push(c);
    for (const st in bySuit) {
      const cs = bySuit[st].sort((a, b) => a.v - b.v);
      let prev = null;
      for (const c of cs) {
        if (prev) {
          let gap = false;
          for (let v = prev.v + 1; v < c.v; v++) {
            const id = SU.indexOf(st) * 13 + v;
            if (!playedIds.has(id) && !hand.some((x) => x.id === id)) gap = true;
          }
          if (!gap) {
            prev = c;
            continue;
          }
        }
        out.push(c);
        prev = c;
      }
    }
    return out;
  }
  function choosePlay(s) {
    const seat = s.seatToPlay,
      hand = s.h[seat];
    const options = playLegal(s);
    if (options.length === 1) return options[0];
    const level = s.opts.level;
    const known = playKnowledge(s, seat);
    const playedIds = new Set(s.played.map((x) => x.card.id));
    if (level === "easy") {
      const hands = [0, 1, 2, 3].map((p) => known[p] || s.h[p]);
      return heuristicCard(hand, s.trick, trumpSuit(s), playedIds, seat, playContext(s, seat, hands));
    }
    const cands = distinctCandidates(s, hand, options);
    if (cands.length === 1) return cands[0];
    const worlds = level === "hard" ? 60 : 24;
    const info = infer(s.auction);
    const score = new Map(cands.map((c) => [c.id, 0]));
    const mySide = side(seat);
    for (let w = 0; w < worlds; w++) {
      const world = sampleWorld(s, known, info);
      for (const c of cands) score.set(c.id, score.get(c.id) + rollout(s, world, c)[mySide]);
    }
    // Prefer the lowest card among equals (keeps honors).
    let best = null,
      bestScore = -1;
    for (const c of cands.sort((a, b) => a.v - b.v)) {
      const v = score.get(c.id);
      if (v > bestScore + 1e-9) {
        best = c;
        bestScore = v;
      }
    }
    return best;
  }

  function botAction(s, p) {
    const a = legal(s, p);
    if (!a.length) return null;
    if (s.phase === "auction") return chooseCall(s, p);
    const c = choosePlay(s);
    return { type: "play", id: c.id };
  }

  /* What a call shows in the bots' system (for the "what does this bid mean?" help on the table). */
  function explain(auction, i) {
    const x = auction[i];
    if (!x) return null;
    const before = auction.slice(0, i);
    const ctx = context(before, x.p);
    const m = meaning(ctx, x.call, infer(before));
    const out = { min: m.min ?? null, max: m.max ?? null, len: {}, bal: !!m.bal, aces: m.aces ?? null, asksAces: !!m.asked, artificial: false };
    if (m.len) for (const k in m.len) if (m.len[k] > 0) out.len[SUIT_OF[k]] = m.len[k];
    if (ctx.situation === "open" && x.call.type === "bid" && x.call.level === 2 && x.call.strain === "C") out.artificial = true;
    if (ctx.situation === "respond2C" && x.call.type === "bid" && x.call.level === 2 && x.call.strain === "D") out.artificial = true;
    if (ctx.situation === "blackwoodReply") out.artificial = true;
    if (x.call.type === "double") out.takeout = ctx.situation === "overcall";
    return out;
  }
  function hcp(h) {
    return features(h).hcp;
  }

  /* Seeded training helpers: replay a deal with given hands (puzzles, tests). */
  function createWithHands(hands, opts = {}) {
    const s = create(opts);
    s.dealNo = 0;
    s.history = [];
    s.totals = [0, 0];
    startDeal(s, hands);
    return s;
  }

  const api = {
    SEATS: COMPASS,
    STRAINS,
    SUIT_OF,
    create,
    createWithHands,
    legal,
    apply,
    view,
    botAction,
    contractScore,
    trickWinner,
    callText,
    features,
    infer,
    vulnerabilityFor,
    auctionOver,
    sortHand,
    explain,
    hcp,
  };
  root.BridgeEngine = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window === "undefined" ? globalThis : window);

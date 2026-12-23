/* Card Universe 7.2 — Contract Bridge, a PartyEngine game module (rules, scoring, bidding and card-play bots,
   Coach Max content). Loaded after party-engine.js and party-games/bots.js (browser: games-meta.js load; Node:
   party-games/index.js).

   Rules (house variant shown in the rules modal, games-meta.js):
   - 4 players in two partnerships: seats 0 and 2 against 1 and 3 (seat 0 sits South, 1 West, 2 North, 3 East).
     52 cards, 13 each. The dealer calls first, then the auction goes clockwise.
   - Calls: a bid (level 1-7 and a strain: ♣ < ♦ < ♥ < ♠ < NT), Pass, Double (an opponent's last bid) or Redouble (an
     opponent's double of your side's bid). Every bid must be higher than the last. Three passes after a bid end the
     auction; four passes at the start mean the deal is passed out (no score).
   - The declarer is the player of the winning side who first named the final strain. The player to the declarer's
     left leads, then the declarer's partner (dummy) lays their hand face up and the declarer plays both hands.
   - Follow suit if you can. The highest trump wins a trick, otherwise the highest card of the suit led.
   - Duplicate scoring per deal; a match is four deals with Chicago vulnerability (none, dealer's side, dealer's side,
     both); the side with more points after four deals wins.
   - When a bot partner wins the contract and the dummy is a human player, the human plays both hands (as declarer
     in most bridge apps). With no bots in that partnership the real declarer plays.

   State: {kind:'bridge', h, deck:[], discard:[], dealer, vul:[ns,ew], dealNo, deals, phase:'auction'|'play'|'hand'|
   'end', auction:[{p, call:{type, level, strain}}], contract:{level, strain, declarer, doubled}|null, declarer,
   dummy, seatToPlay, actor (who decides: the declarer also decides for dummy), trick:[{p,card}], lastTrick,
   tricks:[ns,ew], played:[{p,card}], voids, original (the deal), totals, history, result (last deal), final,
   handOnly (training & analysis: one deal is the match), ai (bot seats)}.
   Moves: {type:'bid', bid:'1S'} | {type:'pass'} | {type:'double'} | {type:'redouble'} | {type:'play', id} |
   {type:'next'} (start the next deal; any seat). */
(function (root) {
  "use strict";
  const req = (f) => (typeof require === "function" ? require(f) : null);
  const B = root.CUBots || req("./bots.js");
  const ENGINE = () => root.PartyEngine || req("../party-engine.js");

  const SU = ["♠", "♥", "♦", "♣"],
    R = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
  const STRAINS = ["C", "D", "H", "S", "N"];
  const SUIT_OF = { C: "♣", D: "♦", H: "♥", S: "♠", N: null };
  const STRAIN_OF = { "♣": "C", "♦": "D", "♥": "H", "♠": "S" };
  const SUITS4 = ["C", "D", "H", "S"];
  const COMPASS = ["S", "W", "N", "E"];
  const DEALS = 4;
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const side = (p) => p % 2;
  const partnerOf = (p) => (p + 2) % 4;
  const nextSeat = (p) => (p + 1) % 4;
  const isMajor = (st) => st === "H" || st === "S";
  const isMinor = (st) => st === "C" || st === "D";
  const bidRank = (level, strain) => (level - 1) * 5 + STRAINS.indexOf(strain);
  const strainName = { C: "♣", D: "♦", H: "♥", S: "♠", N: "NT" };
  const callText = (c) =>
    c.type === "bid" ? c.level + strainName[c.strain] : c.type === "pass" ? "Pass" : c.type === "double" ? "Double" : c.type === "redouble" ? "Redouble" : "";
  const label = (c) => (c ? c.r + c.s : "?");
  const same = (a, b) => a && b && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => a[k] === b[k]);
  // Moves name a bid as a short code ("1S", "3N"); the auction keeps {type, level, strain}.
  const toMove = (c) => (c.type === "bid" ? { type: "bid", bid: c.level + c.strain } : { type: c.type });
  function fromMove(a) {
    if (!a || a.type !== "bid") return a ? { type: a.type } : null;
    const m = /^([1-7])([CDHSN])$/.exec(String(a.bid || ""));
    return m ? { type: "bid", level: +m[1], strain: m[2] } : null;
  }
  function sortHand(h) {
    // Alternate colours on screen: spades, hearts, clubs, diamonds; high to low inside a suit.
    const order = { "♠": 0, "♥": 1, "♣": 2, "♦": 3 };
    return h.slice().sort((a, b) => order[a.s] - order[b.s] || b.v - a.v);
  }

  /* ---------- match setup ---------- */
  function vulnerabilityFor(dealNo, dealer) {
    // Chicago cycle: none, dealer's side, dealer's side, both. The dealer moves clockwise every deal.
    const k = dealNo % 4;
    if (k === 0) return [false, false];
    if (k === 3) return [true, true];
    const v = [false, false];
    v[side(dealer)] = true;
    return v;
  }
  function create(n, H) {
    const s = {
      kind: "bridge",
      h: [[], [], [], []],
      deck: [],
      discard: [],
      actor: 0,
      phase: "auction",
      winners: [],
      reason: "",
      last: "",
      lastPlayer: -1,
      firstDealer: Math.floor(H.rand() * 4),
      dealNo: 0,
      deals: DEALS,
      totals: [0, 0],
      history: [],
      result: null,
      final: null,
      handOnly: false,
      ai: null,
    };
    startDeal(s, H);
    return s;
  }
  function startDeal(s, H, hands) {
    s.dealer = (s.firstDealer + s.dealNo) % 4;
    s.vul = vulnerabilityFor(s.dealNo, s.dealer);
    if (hands) s.h = hands.map((h) => sortHand(h));
    else {
      const d = H.deck52();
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
    s.discard = [];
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
    if (!lastBidOf(auction)) return auction.length >= 4;
    const n = auction.length;
    return n >= 4 && auction.slice(n - 3).every((x) => x.call.type === "pass");
  }
  // Calls in internal form ({type, level, strain}).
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
      // Passed out: the deal scores nothing.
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
  // Who decides for a hand during play. The declarer plays dummy's cards; a human dummy whose partner is a bot
  // plays both hands instead (a solo player always declares for the partnership).
  function controllerOf(s, seat) {
    if (s.phase !== "play") return seat;
    if (seat !== s.declarer && seat !== s.dummy) return seat;
    const bot = (p) => !!(s.ai && s.ai[p]);
    return bot(s.declarer) && !bot(s.dummy) ? s.dummy : s.declarer;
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
  function trickPoints(c) {
    // Contract trick points (no overtricks or bonuses); 100 or more is a game.
    const base = c.strain === "N" ? 40 + 30 * (c.level - 1) : (isMinor(c.strain) ? 20 : 30) * c.level;
    return base * [1, 2, 4][c.doubled];
  }
  function contractScore(c, vul, taken) {
    // Score for the declaring side: positive when made, negative when set.
    const need = 6 + c.level,
      over = taken - need,
      minor = isMinor(c.strain);
    if (over >= 0) {
      const trickPts = trickPoints(c);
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
  function finish(s, winners, reason) {
    s.phase = "end";
    s.winners = winners;
    s.reason = reason;
    s.actor = -1;
    s.seatToPlay = -1;
  }
  function recordDeal(s, contract, taken) {
    const score = [0, 0];
    if (contract) {
      const ds = side(contract.declarer);
      const points = contractScore(contract, s.vul[ds], taken);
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
    s.result = entry;
    s.dealNo++;
    s.actor = -1;
    s.seatToPlay = -1;
    if (s.handOnly || s.dealNo >= s.deals) {
      const w = s.totals[0] === s.totals[1] ? -1 : s.totals[0] > s.totals[1] ? 0 : 1;
      s.final = { winner: w, totals: s.totals.slice(), deals: s.history.length };
      return finish(s, w < 0 ? [] : w === 0 ? [0, 2] : [1, 3], w < 0 ? "draw" : "deals");
    }
    s.phase = "hand";
  }

  /* ---------- PartyEngine interface ---------- */
  function legal(s, p) {
    if (s.phase === "hand") return [{ type: "next" }];
    if (s.phase === "end" || s.actor !== p) return [];
    if (s.phase === "auction") return auctionCalls(s.auction, p).map(toMove);
    return playLegal(s).map((c) => ({ type: "play", id: c.id }));
  }
  // Fast validation (apply() uses it instead of enumerating legal()).
  function valid(s, p, a) {
    if (!a || typeof a.type !== "string") return false;
    const keys = Object.keys(a).filter((k) => a[k] !== undefined);
    const only = (...k) => keys.length === k.length && k.every((x) => keys.includes(x));
    if (s.phase === "hand") return a.type === "next" && only("type");
    if (s.phase === "end" || p !== s.actor) return false;
    if (s.phase === "auction") {
      if (a.type === "bid") {
        const c = fromMove(a);
        if (!c || !only("type", "bid")) return false;
        const lb = lastBidOf(s.auction);
        return !lb || bidRank(c.level, c.strain) > bidRank(lb.call.level, lb.call.strain);
      }
      if (!only("type")) return false;
      return auctionCalls(s.auction, p).some((x) => x.type === a.type);
    }
    if (a.type !== "play" || !only("type", "id")) return false;
    return playLegal(s).some((c) => c.id === a.id);
  }
  function act(s, p, a, H) {
    if (a.type === "next") {
      startDeal(s, H);
      return;
    }
    if (s.phase === "auction") {
      s.auction.push({ p, call: fromMove(a) });
      if (auctionOver(s.auction)) finishAuction(s);
      else s.actor = s.seatToPlay = nextSeat(p);
      return;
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
      return;
    }
    const w = trickWinner(s.trick, trumpSuit(s));
    s.tricks[side(w)]++;
    s.lastTrick = { cards: s.trick, winner: w };
    s.discard.push(...s.trick.map((x) => x.card));
    s.trick = [];
    if (s.tricks[0] + s.tricks[1] === 13) {
      recordDeal(s, s.contract, s.tricks[side(s.declarer)]);
      return;
    }
    s.seatToPlay = w;
    s.actor = controllerOf(s, w);
  }
  function apply(s, p, a, H) {
    act(s, p, a, H);
  }
  function dummyVisible(s) {
    return s.phase === "play" && s.played.length > 0;
  }
  // Only what seat p may see: its own hand, dummy after the opening lead, and the declarer's hand when p plays it.
  function view(s, p) {
    const visible = {};
    if (s.phase === "play") {
      if (dummyVisible(s) && s.dummy !== p) visible[s.dummy] = sortHand(s.h[s.dummy]);
      if (controllerOf(s, s.declarer) === p && p === s.dummy) visible[s.declarer] = sortHand(s.h[s.declarer]);
    }
    const open = s.phase === "hand" || s.phase === "end";
    return clone({
      hand: sortHand(s.h[p] || []),
      dealer: s.dealer,
      vul: s.vul,
      dealNo: s.dealNo,
      deals: s.handOnly ? 1 : s.deals,
      auction: s.auction,
      contract: s.contract,
      declarer: s.declarer,
      dummy: s.dummy,
      seatToPlay: s.seatToPlay,
      visible,
      trick: s.trick,
      played: s.played,
      lastTrick: s.lastTrick,
      tricks: s.tricks,
      sideScore: s.totals,
      hcp: p >= 0 && p < 4 && s.original ? features(s.original[p]).hcp : 0,
      result: open ? s.result : null,
      history: open ? s.history : s.history.map((x) => ({ ...x, hands: null })),
      final: s.final || null,
      stats: statsOf(s),
    });
  }
  // Per-seat counters for achievements (games-meta.js stats()).
  function statsOf(s) {
    // declared: contracts this seat played as declarer (or for a bot partner); made: of those, made;
    // games / slams: game or slam contracts made by this seat's side; sets: doubled contracts this seat's side defeated.
    const out = { declared: [0, 0, 0, 0], made: [0, 0, 0, 0], games: [0, 0, 0, 0], slams: [0, 0, 0, 0], sets: [0, 0, 0, 0] };
    for (const h of s.history) {
      if (!h.contract) continue;
      const d = h.contract.declarer,
        made = h.result >= 0;
      const ctl = controllerOf({ phase: "play", ai: s.ai, declarer: d, dummy: partnerOf(d) }, d);
      out.declared[ctl]++;
      if (made) out.made[ctl]++;
      for (const p of [0, 1, 2, 3]) {
        if (side(p) === side(d) && made) {
          if (trickPoints(h.contract) >= 100) out.games[p]++;
          if (h.contract.level >= 6) out.slams[p]++;
        }
        if (side(p) !== side(d) && !made && h.contract.doubled) out.sets[p]++;
      }
    }
    return out;
  }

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

  function chooseCall(s, me, cfg = {}, rnd = Math.random) {
    const ctx = context(s.auction, me);
    ctx.risk = cfg.risk || 0;
    const f = features(s.h[me]);
    // A casual bot misjudges its hand a little.
    if (cfg.level === "casual") f.hcp = Math.max(0, f.hcp + Math.round((rnd() - 0.5) * 4));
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
    // Persona: a bold bot stretches for game, a cautious one wants a little more.
    const r = ctx.risk || 0;
    if (combined >= 37 && combinedMin >= 33) level = 7;
    else if (combined >= 33 - r * 0.5 && combinedMin >= 30) level = 6;
    else if (combined >= 25 - r) level = gameLevel(strain);
    else if (combined >= 23 - r) level = gameLevel(strain) - 1;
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
  function sampleWorld(s, known, info, rnd, tries = 30) {
    const unknownSeats = [0, 1, 2, 3].filter((p) => !known[p]);
    const pool = [];
    const seen = new Set();
    for (const p in known) for (const c of known[p]) seen.add(c.id);
    for (const p of unknownSeats) for (const c of s.h[p]) pool.push(c);
    let fallback = null;
    for (let t = 0; t < tries; t++) {
      const cards = pool.slice();
      for (let i = cards.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [cards[i], cards[j]] = [cards[j], cards[i]];
      }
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
        hands[open[Math.floor(rnd() * open.length)]].push(c);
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
    // A card is "ours" when it is in this hand, already played, or in partner's hand when this seat can see it.
    const friendly = (ctx && ctx.friendly) || null;
    const ours = (id) => playedIds.has(id) || hand.some((x) => x.id === id) || (!!friendly && friendly.has(id));
    const isMaster = (c) => {
      for (let v = c.v + 1; v <= 12; v++) if (!ours(SU.indexOf(c.s) * 13 + v)) return false;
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
        if (st === trump) sc -= declaring ? (ctx && ctx.oppTrumps === 0 ? 10 : 0) : 6;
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
      if (trick.length === 2 && !(trump && winCard.s === trump && led !== trump)) {
        // Third hand: the last player can still overtake, so beating the card on the table is not enough.
        // Take a sure winner as cheaply as possible, else play high: the lowest of the cards equal to our top card.
        const m = winners.filter(isMaster);
        if (m.length) return low(m);
        const top = follow.slice().sort((x, y) => y.v - x.v);
        let pick = top[0];
        for (let i = 1; i < top.length; i++) {
          let gap = false;
          for (let v = top[i].v + 1; v < pick.v; v++) {
            if (!ours(SU.indexOf(led) * 13 + v)) gap = true;
          }
          if (gap) break;
          pick = top[i];
        }
        return beats(pick) ? pick : low(winners);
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
  function playContext(s, seat, known) {
    const trump = trumpSuit(s);
    const declaringSide = side(s.declarer);
    // Trumps the other side may still hold: all 13 minus those this seat can see and those already played.
    let oppTrumps = 1;
    if (trump) {
      const seen = new Set();
      for (const p of [seat, partnerOf(seat)]) if (known && known[p]) known[p].forEach((c) => c.s === trump && seen.add(c.id));
      s.played.forEach((x) => x.card.s === trump && seen.add(x.card.id));
      oppTrumps = known && known[partnerOf(seat)] ? 13 - seen.size : Math.max(1, 13 - seen.size - 3);
    }
    const partnerCalls = s.auction.filter((x) => x.p === partnerOf(seat) && x.call.type === "bid" && x.call.strain !== "N");
    return {
      declaringSide,
      oppTrumps,
      myTrumps: trump ? s.h[seat].filter((c) => c.s === trump).length : 0,
      partnerSuit: partnerCalls.length ? SUIT_OF[partnerCalls[0].call.strain] : null,
      tricksLeft: 13 - s.tricks[0] - s.tricks[1],
      friendly: known && known[partnerOf(seat)] ? new Set(known[partnerOf(seat)].map((c) => c.id)) : null,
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
        baseCtx.friendly = new Set(hands[partnerOf(seat)].map((c) => c.id));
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
  // Card play by level. casual: the rule of thumb (heuristicCard), with another sensible card 30% of the time.
  // normal: 8 deals of the hidden cards sampled at random, each played out by the rule of thumb; the card with the
  // most tricks on average. expert: 40 to 60 sampled deals (400 ms budget) that also agree with the bidding.
  // rollout (Coach Max play-outs and review): the rule of thumb alone.
  function choosePlay(s, cfg, rnd) {
    const seat = s.seatToPlay,
      hand = s.h[seat];
    const options = playLegal(s);
    if (options.length === 1) return options[0];
    const known = playKnowledge(s, seat);
    const playedIds = new Set(s.played.map((x) => x.card.id));
    const hands = [0, 1, 2, 3].map((p) => known[p] || s.h[p].map(() => null));
    const quick = () => heuristicCard(hand, s.trick, trumpSuit(s), playedIds, seat, playContext(s, seat, known));
    if (cfg.level === "rollout") return quick();
    if (cfg.level === "casual") {
      // Plausible but simple: usually the rule of thumb, sometimes another sensible card.
      if (rnd() < 0.3) {
        const c = distinctCandidates(s, hand, options);
        return c[Math.floor(rnd() * c.length)];
      }
      return quick();
    }
    const cands = distinctCandidates(s, hand, options);
    if (cands.length === 1) return cands[0];
    const info = infer(s.auction);
    const mySide = side(seat);
    const r = B.search({
      cands,
      worlds: cfg.level === "expert" ? 60 : 8,
      min: cfg.level === "expert" ? 40 : 8,
      budget: 400,
      rand: rnd,
      sample: (rand) => sampleWorld(s, known, cfg.level === "expert" ? info : null, rand),
      value: (world, c) => rollout(s, world, c)[mySide],
    });
    // Equal scores: the lowest card keeps honors.
    let best = r.best,
      bestScore = r.scores[r.index];
    cands.forEach((c, i) => {
      if (r.scores[i] >= bestScore - 1e-9 && (c.s !== best.s ? false : c.v < best.v)) best = c;
    });
    void hands;
    return best;
  }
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

  /* ---------- bot entry (CUBots levels and personas) ---------- */
  function bot(s, p, legal, H) {
    // Between deals any seat (or a driver with no seat) starts the next deal.
    if (s.phase === "hand" || !(p >= 0 && p < 4)) return legal.find((a) => a.type === "next") || legal[0];
    const cfg = B.config(s, p);
    const rnd = H && H.rand ? H.rand : Math.random;
    if (s.phase === "auction") {
      const c = toMove(chooseCall(s, p, cfg, rnd));
      return legal.find((a) => a.type === c.type && a.bid === c.bid) || legal.find((a) => a.type === "pass");
    }
    const c = choosePlay(s, cfg, rnd);
    return legal.find((a) => a.id === c.id) || legal[0];
  }

  /* ---------- Coach Max (lessons, practice hints, drills, post-match review) ---------- */
  // A state-like object rebuilt from what the player can see (view): the hand, the auction, dummy and played cards.
  function fromView(v) {
    const me = v.seat;
    const h = [[], [], [], []];
    h[me] = v.hand || [];
    for (const k in v.visible || {}) h[+k] = v.visible[k];
    return {
      h,
      auction: v.auction || [],
      phase: v.phase,
      contract: v.contract,
      declarer: v.declarer,
      dummy: v.dummy,
      seatToPlay: v.seatToPlay,
      actor: v.actor,
      trick: v.trick || [],
      tricks: v.tricks || [0, 0],
      played: (v.played || []).map((x) => ({ p: x.p, card: x.card })),
    };
  }
  function recommendView(v) {
    const legal = (v && v.legal) || [];
    if (!legal.length) return null;
    if (v.phase === "hand") return legal[0];
    const s = fromView(v);
    if (v.phase === "auction") {
      const c = toMove(chooseCall(s, v.seat, { level: "normal", risk: 0 }));
      return legal.find((a) => a.type === c.type && a.bid === c.bid) || legal.find((a) => a.type === "pass");
    }
    const seat = v.seatToPlay,
      hand = s.h[seat] || [];
    const known = {};
    for (let p = 0; p < 4; p++) if (s.h[p].length) known[p] = s.h[p];
    const playedIds = new Set(s.played.map((x) => x.card.id));
    const c = heuristicCard(hand, s.trick, trumpSuit(s), playedIds, seat, playContext(s, seat, known));
    return legal.find((a) => a.id === c.id) || legal[0];
  }
  const cardOf = (v, id) => {
    for (const c of v.hand || []) if (c.id === id) return c;
    for (const k in v.visible || {}) for (const c of v.visible[k]) if (c.id === id) return c;
    return null;
  };
  const bidName = (a) => {
    const c = fromMove(a);
    return c ? callText(c) : "";
  };
  function why(v, a) {
    if (!a) return "";
    if (a.type === "next") return "Start the next round.";
    if (v.phase === "auction") {
      const f = features(v.hand || []);
      const c = fromMove(a);
      if (c.type === "pass") return "Pass. With " + f.hcp + " points you have nothing better to say, and passing tells your partner your hand is not strong.";
      if (c.type === "double") return "Double. Either they bid too high for your team's points, or you ask your partner to pick a suit.";
      if (c.type === "redouble") return "Redouble. You think your team will keep its promise, so the points double again.";
      if (c.strain === "N") return "Bid " + bidName(a) + ". You have " + f.hcp + " points and good cards in every suit, so NT (no trumps) fits your hand.";
      return "Bid " + bidName(a) + ". With " + f.hcp + " points and " + f.len[c.strain] + " cards in " + SUIT_OF[c.strain] + ", this tells your partner about your hand.";
    }
    const c = cardOf(v, a.id);
    if (!c) return "";
    if (!v.trick.length) return "Play the " + label(c) + " first. Starting with your strongest or longest suit helps your team win tricks.";
    const lead = v.trick[0].card.s;
    if (c.s !== lead) {
      const trump = v.contract && SUIT_OF[v.contract.strain];
      return c.s === trump ? "Play the " + label(c) + ", a trump. You have no " + lead + " left, and a trump wins the trick." : "Throw away the " + label(c) + ". You have no card of the first suit, and this card helps you the least.";
    }
    return "Play the " + label(c) + ". It is the smallest card that does the job. Win the trick if you can, and play a small card if your partner is already winning.";
  }
  function nudge(v, a) {
    if (v.phase === "auction") return "Count your points (Ace 4, King 3, Queen 2, Jack 1) and find your longest suit. What do you want to tell your partner?";
    if (!v.trick || !v.trick.length) return "Which suit can win your team the most tricks? Start with your longest suit, or with high cards in a row like K Q J.";
    return "Who is winning this trick right now? If it is your partner, play a small card. If not, can you win it with a small card?";
  }
  function judge(v, a) {
    const rec = recommendView(v);
    if (!rec || !a || (rec.type === a.type && rec.id === a.id && rec.bid === a.bid)) return null;
    if (v.phase === "auction") {
      if (rec.type === "bid" && a.type === "pass") return "Your hand was good enough to bid: " + bidName(rec) + ".";
      if (rec.type === "pass" && a.type === "bid") return "Passing was enough here. Bidding again could go too high.";
      if (rec.type === "bid" && a.type === "bid") {
        const r = fromMove(rec),
          x = fromMove(a);
        if (x.level > r.level) return bidName(a) + " goes higher than your hand needs. " + bidName(rec) + " was enough.";
        if (x.level < r.level) return "Your team has enough points for more: " + bidName(rec) + ".";
      }
      return null;
    }
    const c = cardOf(v, a.id),
      b = cardOf(v, rec.id);
    if (!c || !b || !v.trick.length) return null;
    const win = trickWinner(v.trick, v.contract && SUIT_OF[v.contract.strain]);
    if (side(win) === side(v.seatToPlay) && c.v > b.v && c.s === b.s) return "Your partner was already winning. Play the " + label(b) + " and save your " + label(c) + ".";
    if (c.s === b.s && c.v > b.v) return "The " + label(b) + " was enough. Keep your higher cards for later tricks.";
    return null;
  }
  // Positions for lessons and drills: exact cards for seat 0 and (optionally) partner, the rest dealt from a seeded
  // shuffle, then the given calls and plays. The same spec always builds the same state.
  const CODE = (x) => ({ r: x.slice(0, -1), s: x.slice(-1) });
  const SUITCODE = { S: "♠", H: "♥", D: "♦", C: "♣" };
  const parseCard = (x) => CODE(x.replace(/[SHDC]$/, (m) => SUITCODE[m]));
  function position(spec) {
    return () => {
      const E = ENGINE();
      const s = E.create("bridge", 4, spec.seed || 2026);
      s.firstDealer = spec.dealer || 0;
      s.dealNo = 0;
      const pool = [];
      for (const S of SU) for (let v = 0; v < 13; v++) pool.push({ s: S, r: R[v], v, id: SU.indexOf(S) * 13 + v });
      const pick = (code) => {
        const q = parseCard(code),
          i = pool.findIndex((c) => c.r === q.r && c.s === q.s);
        if (i < 0) throw Error("Bridge position: card unavailable " + code);
        return pool.splice(i, 1)[0];
      };
      // A hand may name fewer than 13 cards: the rest come from the seeded deck.
      const hands = [0, 1, 2, 3].map((p) => (spec.hands[p] ? spec.hands[p].split(/\s+/).filter(Boolean).map(pick) : []));
      const r = B.rng(spec.seed || 2026);
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      for (let p = 0; p < 4; p++) {
        if (hands[p].length > 13) throw Error("Bridge position: more than 13 cards for seat " + p);
        hands[p] = hands[p].concat(pool.splice(0, 13 - hands[p].length));
      }
      const H = { rand: r };
      startDeal(s, H, hands);
      Object.assign(s, { handOnly: true, ai: [0, 1, 2, 3].map(() => ({ level: "rollout", persona: "steady" })), rev: 0, totals: [0, 0], history: [] });
      for (const x of spec.calls || []) {
        const a = x === "P" ? { type: "pass" } : x === "X" ? { type: "double" } : x === "XX" ? { type: "redouble" } : { type: "bid", bid: x };
        if (!valid(s, s.actor, a)) throw Error("Bridge position: call refused " + x);
        act(s, s.actor, a, H);
      }
      for (const x of spec.plays || []) {
        const q = parseCard(x),
          c = s.h[s.seatToPlay].find((y) => y.r === q.r && y.s === q.s);
        if (!c || !valid(s, s.actor, { type: "play", id: c.id })) throw Error("Bridge position: play refused " + x);
        act(s, s.actor, { type: "play", id: c.id }, H);
      }
      if (spec.ai === "human") s.ai = [null, { level: "rollout" }, { level: "rollout" }, { level: "rollout" }];
      return s;
    };
  }
  const TOPICS = [
    "You and your partner (North) are a team. You play against East and West.\nFirst you say how many tricks your team will win. Then you try to win at least that many.",
    "There are 52 cards, and everyone gets 13.\nA trick: everyone puts down one card, and the best card wins all four.\nCount your points: Ace = 4, King = 3, Queen = 2, Jack = 1. More points means a stronger hand.\nFirst comes the bidding. You take turns. You can pass, or make a bid like 1♠.\nThe number in a bid is how many tricks over 6 you will win. 1♠ means 7 tricks, and 4♠ means 10 tricks.\nThe suit in the bid becomes the trump suit. A trump beats every card of the other suits. NT means no trumps.\nThe last bid is the contract. It is your team's promise.",
    "The player who made the last bid is called the declarer.\nThe player on the declarer's left puts down the first card.\nThen the declarer's partner puts all their cards face up. These cards are called the dummy, and the declarer plays them too.\nIf you have a card of the suit that was played first, you must play it. If you do not, you can play a trump or any other card.\nThe highest trump wins the trick. With no trump, the highest card of the first suit wins.",
    "Start the bidding when you have 12 points or more.\nIf your partner bids a suit and you have 3 or 4 cards of it, bid that suit too.\nWhen you and your partner have 25 points together, bid high: 3NT, 4♥ or 4♠. That gives lots of points.\nWhen you play, win a trick with your smallest card that is still good enough.\nIf your partner is already winning the trick, play a small card.",
  ];
  const GOAL = "You and your partner are a team. Say how many tricks your team can win, then win at least that many.";
  const EXAMPLES = {
    1: [
      { label: "Points: 4, 3, 2 and 1", cards: ["A♠", "K♥", "Q♦", "J♣"] },
      { label: "A trick: the A♠ wins all four", cards: ["5♠", "K♠", "A♠", "9♠"] },
    ],
  };
  function lessons(K) {
    const { q, option } = K;
    const B_ = (label, bid) => option(label, "bid", null, { bid });
    const TAGS = ["bid-accuracy", "bid-accuracy", "bid-accuracy", "bid-accuracy", "cheap-win", "partner-overtake"];
    return [
      q(
        "Start the bidding",
        "You start the bidding. You have ♠A K 9 7 4 ♥K 6 ♦Q 8 3 ♣J 5 2. That is 13 points and five spades. What do you say?",
        "With 12 points or more, you start the bidding. You have five spades, so say spades: 1♠.",
        position({ seed: 41, dealer: 0, hands: { 0: "AS KS 9S 7S 4S KH 6H QD 8D 3D JC 5C 2C" } }),
        [option("Pass", "pass"), B_("1♠", "1S"), B_("1NT", "1N")],
        1,
      ),
      q(
        "Bid 1NT",
        "You start the bidding. You have ♠K Q 4 ♥A J 7 3 ♦K 10 5 ♣Q 6 2. That is 15 points, and you have cards in every suit. What do you say?",
        "With 15, 16 or 17 points and cards in every suit, say 1NT. That one bid tells your partner a lot about your hand.",
        position({ seed: 42, dealer: 0, hands: { 0: "KS QS 4S AH JH 7H 3H KD 10D 5D QC 6C 2C" } }),
        [B_("1♥", "1H"), B_("1NT", "1N"), B_("2NT", "2N")],
        1,
      ),
      q(
        "Help your partner's suit",
        "Your partner said 1♥. You have ♠8 5 ♥K 9 7 2 ♦A 6 4 3 ♣10 8 2. That is 7 points and four hearts. What do you say?",
        "You have four hearts and 6 to 9 points, so say 2♥. Now your partner knows you like hearts too.",
        position({ seed: 43, dealer: 2, hands: { 0: "8S 5S KH 9H 7H 2H AD 6D 4D 3D 10C 8C 2C", 2: "AS QS 4S AH QH JH 8H 3H KD 7D 5D 4C 3C" }, calls: ["1H", "P"] }),
        [option("Pass", "pass"), B_("2♥", "2H"), B_("4♥", "4H")],
        1,
      ),
      q(
        "Bid high with enough points",
        "Your partner said 1NT. That means 15 to 17 points. You have ♠Q 7 3 ♥K J 5 ♦A 9 6 2 ♣8 4 3: 10 points. What do you say?",
        "Your 10 points and your partner's 15 to 17 make at least 25 together. That is enough to bid high: say 3NT.",
        position({ seed: 44, dealer: 2, hands: { 0: "QS 7S 3S KH JH 5H AD 9D 6D 2D 8C 4C 3C", 2: "AS JS 5S AH 9H 4H KD QD 3D KC 9C 7C 2C" }, calls: ["1N", "P"] }),
        [option("Pass", "pass"), B_("2NT", "2N"), B_("3NT", "3N")],
        2,
      ),
      q(
        "Win with a smaller card",
        "You won the bidding with 1NT. West plays ♦4, the dummy plays ♦2 and East plays ♦10. You play last. You have ♦A J 3. Which card do you play?",
        "Both the Ace and the Jack beat the 10. Use the smaller one, ♦J. Keep your Ace to win another trick later.",
        position({
          seed: 45,
          dealer: 0,
          hands: { 0: "AD JD 3D KS QS 5S AH 9H 2H KC 6C 4C 3C", 1: "4D", 2: "2D", 3: "10D" },
          calls: ["1N", "P", "P", "P"],
          plays: ["4D", "2D", "10D"],
        }),
        [option("Play ♦A", "play", CODE("A♦")), option("Play ♦J", "play", CODE("J♦")), option("Play ♦3", "play", CODE("3♦"))],
        1,
      ),
      q(
        "Do not beat your partner",
        "West won the bidding with 1♦. Your partner (North) plays ♣A, and East plays ♣4. You have ♣K 8 5. Which card do you play?",
        "Your partner's Ace already wins this trick. Play a small card (♣5) and keep your King. It can win its own trick later.",
        position({
          seed: 46,
          dealer: 1,
          hands: { 0: "KC 8C 5C KS 9S 6S 4S QH 10H 2H 8D 6D 2D", 2: "AC JC 7C 2C AS QS 3S 9H 8H 5H KD 9D 3D", 3: "4C" },
          calls: ["1D", "P", "P", "P"],
          plays: ["AC", "4C"],
        }),
        [option("Play ♣K", "play", CODE("K♣")), option("Play ♣5", "play", CODE("5♣"))],
        1,
      ),
    ].map((x, i) => Object.assign(x, { tag: TAGS[i] }));
  }
  // Practice drills: dev/coach-drills-verify.cjs plays every option out many times with East's and West's cards
  // reshuffled (partner's and dummy's cards are known); the answer must score more points on average.
  function drills(K) {
    const { option } = K;
    const B_ = (label, bid) => option(label, "bid", null, { bid });
    const knownOf = (build, seats) => {
      const s = build();
      return seats.flatMap((p) => s.h[p].map((c) => [p, { r: c.r, s: c.s }]));
    };
    const list = [
      {
        id: "dr-bid-br1",
        tag: "bid-accuracy",
        ask: "Your partner said 1♠. You have four spades and 14 points: ♠K 9 6 3 ♥A K 7 4 ♦A 7 2 ♣8 4. What do you say?",
        explain: "Together you have at least 26 points and lots of spades. So bid high: 4♠. If you say 2♠, your partner might stop too low.",
        spec: { seed: 51, dealer: 2, hands: { 0: "KS 9S 6S 3S AH KH 7H 4H AD 7D 2D 8C 4C", 2: "AS QS JS 8S 4S QH 3H KD 9D 5D 6C 3C 2C" }, calls: ["1S", "P"] },
        options: [B_("2♠", "2S"), B_("4♠", "4S"), option("Pass", "pass")],
        good: 1,
        known: [2],
      },
      {
        id: "dr-bid-br2",
        tag: "bid-accuracy",
        ask: "Your partner said 1NT (15 to 17 points). You have only 5 points and no long suit: ♠9 7 4 ♥Q 8 5 ♦J 6 3 2 ♣K 7 4. What do you say?",
        explain: "Even at best, your team has only 22 points. That is not enough to go higher. Pass: 1NT is just right.",
        spec: { seed: 52, dealer: 2, hands: { 0: "9S 7S 4S QH 8H 5H JD 6D 3D 2D KC 7C 4C", 2: "AS QS 3S AH JH 4H AD QD 5D QC 9C 3C 2C" }, calls: ["1N", "P"] },
        options: [option("Pass", "pass"), B_("3NT", "3N"), B_("2NT", "2N")],
        good: 0,
        known: [2],
      },
      {
        id: "dr-cw-br1",
        tag: "cheap-win",
        ask: "You won the bidding with 4♠. West plays ♥8, the dummy plays ♥2 and East plays ♥9. You play last. You have ♥A 10 3. Which card do you play?",
        explain: "Your ♥10 already beats the 9. Do not waste your Ace. Keep it to win another heart trick later.",
        spec: {
          seed: 53,
          dealer: 0,
          hands: { 0: "AH 10H 3H AS QS JS 9S 4S KD 9D 5D KC 4C", 1: "8H", 2: "2H KS 10S 7S 3S", 3: "9H" },
          calls: ["1S", "P", "3S", "P", "4S", "P", "P", "P"],
          plays: ["8H", "2H", "9H"],
        },
        options: [option("Play ♥A", "play", CODE("A♥")), option("Play ♥10", "play", CODE("10♥")), option("Play ♥3", "play", CODE("3♥"))],
        good: 1,
        known: [2],
      },
      {
        id: "dr-cw-br2",
        tag: "cheap-win",
        ask: "You won the bidding with 4♠, and you have no clubs. West plays ♣5, the dummy plays ♣2, and East's ♣K is winning. Your trumps are ♠A J 9 4 2. How do you win the trick?",
        explain: "Any trump wins this trick, so use your smallest one, ♠2. Your Ace and Jack can still win tricks later.",
        spec: {
          seed: 54,
          dealer: 0,
          hands: { 0: "AS JS 9S 4S 2S AH KH 8H KD QD 9D 5D 2D", 1: "5C", 2: "KS 10S 7S 3S 2C", 3: "KC" },
          calls: ["1S", "P", "3S", "P", "4S", "P", "P", "P"],
          plays: ["5C", "2C", "KC"],
        },
        options: [option("Trump with ♠A", "play", CODE("A♠")), option("Trump with ♠2", "play", CODE("2♠")), option("Throw away ♦2", "play", CODE("2♦"))],
        good: 1,
        known: [2],
      },
      {
        id: "dr-po-br1",
        tag: "partner-overtake",
        ask: "West won the bidding with 4♥. Your partner (North) plays ♠K, and East plays ♠8. You have ♠A 6. Which card do you play?",
        explain: "Your partner's King is already winning. Play ♠6 and keep your Ace. It can win a spade trick of its own later.",
        spec: {
          seed: 55,
          dealer: 1,
          hands: { 0: "AS 6S JH 9H QD 8D 5D 4D 2D KC 10C 3C 7H", 2: "KS QS JS 10S 4S 5H 3H KD 7D 9C 8C 6C 2C", 3: "8S" },
          calls: ["1H", "P", "4H", "P", "P", "P"],
          plays: ["KS", "8S"],
        },
        options: [option("Play ♠A", "play", CODE("A♠")), option("Play ♠6", "play", CODE("6♠"))],
        good: 1,
        known: [2],
      },
      {
        id: "dr-po-br2",
        tag: "partner-overtake",
        ask: "West won the bidding with 2♠. Your partner (North) plays ♦A, and East plays ♦7. You have ♦K Q 5. Which card do you play?",
        explain: "Your partner already wins the trick. Play ♦5 and keep your King and Queen. Now that the Ace is gone, they can win tricks later.",
        spec: {
          seed: 56,
          dealer: 1,
          hands: { 0: "KD QD 5D 9S 7S 3S 10H 8H 4H QC 9C 6C 2C", 2: "AD 9D 8D 4D 2D AS 6S 2S 7H 6H 3H KC 4C", 3: "7D" },
          calls: ["1S", "P", "2S", "P", "P", "P"],
          plays: ["AD", "7D"],
        },
        options: [option("Play ♦K", "play", CODE("K♦")), option("Play ♦5", "play", CODE("5♦"))],
        good: 1,
        known: [2],
      },
    ];
    return list.map((d) => {
      const build = position(d.spec);
      return { id: d.id, tag: d.tag, game: "bridge", ask: d.ask, explain: d.explain, build, options: d.options, good: d.good, check: "rollout", measure: "points", known: knownOf(build, d.known) };
    });
  }
  // Post-match review: each deal is played out to its end; score = 0.5 + points margin of the deal / 1000.
  const analyzer = {
    labels: { visible: "Dummy", played: "Cards played" },
    memory: true,
    public: ["played", "trick", "lastTrick", "discard"],
    maxSamples: 12,
    scrub(s) {
      s.handOnly = true;
      s.ai = [0, 1, 2, 3].map(() => ({ level: "rollout" }));
      s.history = (s.history || []).map((h) => ({ ...h, hands: null }));
    },
    score(s, seat) {
      const r = s.result;
      if (s.phase !== "end" || !r) return 0.5;
      const m = r.score[side(seat)] - r.score[1 - side(seat)];
      return Math.max(0, Math.min(1, 0.5 + m / 1000));
    },
    tag(ctx) {
      const a = ctx.a || {},
        v = ctx.view || {};
      if (["bid", "pass", "double", "redouble"].includes(a.type)) return "bid-accuracy";
      if (a.type === "play" && v.trick && v.trick.length) {
        const win = trickWinner(v.trick, v.contract && SUIT_OF[v.contract.strain]);
        if (side(win) === side(v.seatToPlay)) return "partner-overtake";
        return "cheap-win";
      }
      return "card-memory";
    },
  };
  // Coach Max practice table (tutorial.html): K = {row, pill, el, nameOf}
  function practiceBoard(v, node, K) {
    const m = K.el("div", "coach-metrics");
    if (v.contract) {
      K.pill(m, "Contract: {0} by {1}".replace("{0}", callText({ type: "bid", level: v.contract.level, strain: v.contract.strain }) + ["", " X", " XX"][v.contract.doubled]).replace("{1}", K.nameOf(v.contract.declarer)));
      K.pill(m, "Tricks: your team {0}, theirs {1}".replace("{0}", v.tricks[side(v.seat)]).replace("{1}", v.tricks[1 - side(v.seat)]));
    } else K.pill(m, "Your points: " + v.hcp);
    if (v.phase === "auction")
      K.pill(m, v.auction.length ? "Bidding: {0}".replace("{0}", v.auction.map((x) => K.nameOf(x.p) + " " + callText(x.call)).join(", ")) : "Bidding: you start");
    node.append(m);
    for (const k in v.visible || {}) K.row(node, (+k === v.dummy ? "Dummy: {0}" : "Partner's hand: {0}").replace("{0}", K.nameOf(+k)), v.visible[k]);
    if (v.phase === "play") K.row(node, "This trick", (v.trick || []).map((x) => x.card));
  }
  function actionLabel(a, v, hide) {
    if (a.type === "bid") return "Bid " + bidName(a);
    if (a.type === "pass") return "Pass";
    if (a.type === "double") return "Double";
    if (a.type === "redouble") return "Redouble";
    if (a.type === "next") return "Next round";
    if (a.type === "play") {
      const c = cardOf(v, a.id);
      // the declarer also plays the dummy's cards, which are not in v.hand
      if (!hide && !(v.hand || []).some((h) => h.id === a.id)) return "Play {0} from your partner’s hand".replace("{0}", label(c));
      return "Play " + (hide ? "a card" : label(c));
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
    // practice and lessons: one deal is one match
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
    id: "bridge",
    name: "Bridge",
    nameRu: "Бридж",
    compatible: (n) => n === 4,
    create,
    legal,
    apply,
    view,
    bot,
    valid,
    coach,
    analyzer,
    lib: { SEATS: COMPASS, STRAINS, SUIT_OF, contractScore, trickWinner, callText, features, infer, explain, vulnerabilityFor, auctionOver, sortHand, fromMove, toMove, chooseCall, heuristicCard, controllerOf, position, label },
  };
  root.CUBridge = mod;
  if (root.CUCoachAnalyzer && root.CUCoachAnalyzer.register) root.CUCoachAnalyzer.register("bridge", analyzer);
  const E = ENGINE();
  if (E && E.register && !(E.module && E.module("bridge"))) E.register(mod);
  if (typeof module !== "undefined" && module.exports) module.exports = mod;
})(typeof window === "undefined" ? globalThis : window);

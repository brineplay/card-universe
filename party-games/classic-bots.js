/* Card Universe 7.2 — smarter bots for the games that existed before 7.2 (window.CUBots.classic).
   Extends the shared bot framework (party-games/bots.js): same levels (casual, normal, expert, plus adaptive
   resolved before a match), same personas (cautious, bold, tricky, steady) and the same seat config in s.ai[p].

   Used by every page that has bots in the pre-7.2 games:
     party.html     bot seats in solo and party matches (party.js), every PartyEngine game except the 7.2 modules
     uno.html       UNO bots (the page state is converted to a PartyEngine UNO state for the bot's own seat)
     library.html   Durak, Crazy Eights, Go Fish, Twenty-One, Blackjack, Devyatka bots (games.js, converted the same way)
   Never used for a human seat: a human who times out or drops still gets the plain engine move
   (PartyEngine.botAction), so leaving a game can never hand you a stronger player. The Arena has no bots.

   Fair play, by construction
   - Every decision starts from the seat's own view, E.view(s, p): own hand, public table, card counts.
   - Expert search re-deals every card the seat cannot see (other hands, the stock, face-down piles) at random for
     each sampled "world", so the true position of hidden cards is never used. dev/bots-classic.cjs checks this by
     shuffling the hidden cards and asserting the expert's choice does not change.
   - Bots remember cards that were played face up (the discard pile), as an attentive player would.

   API (all on CUBots.classic)
     act(E, s, p, opts?)   -> legal action for seat p. opts: {level, persona, rand, budget, worlds} override s.ai[p].
     rank(view, cfg)       -> [{a, v}] every legal action with its heuristic value (best first). cfg = CUBots.config().
     supports(id)          -> true when the game has a classic strategy (all pre-7.2 PartyEngine games but poker).
     worlds(s, p, rand)    -> one determinised copy of s for seat p (hidden cards re-dealt).
     score(s, p)           -> 0..1 how good a finished (or cut-off) game is for seat p (used by the search).
   Levels: casual (simple, often picks a plausible but weaker move), normal (the strategy below, small variety),
   expert (strategy + determinised Monte Carlo search over the best candidates, 30–70 ms a move). */
(function (root) {
  "use strict";
  const B = root.CUBots || (typeof require === "function" ? require("./bots.js") : null);
  if (!B) return;
  const SU = ["♠", "♥", "♦", "♣"];
  const RANK = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
  const UNO_IDS = ["classic", "mercy", "flip", "wild", "attack", "flex", "go", "junior", "party", "teams", "chaos"];
  const SUPPORTED = new Set([
    "durak-throw", "durak-transfer", "durak-combined", ...UNO_IDS, "eights", "fish", "war", "ochko", "blackjack",
    "nine", "akulina", "101", "cheat", "president", "hearts", "spades", "rummy", "thousand",
  ]);
  // Games where search adds nothing: no real choices (war), or pure luck (akulina picks a face-down card).
  const NO_SEARCH = new Set(["war", "akulina"]);
  const UNO_DRAW = { d1: 1, d2: 2, d4: 4, d5: 5, r4: 4, d6: 6, d10: 10 };
  const UNO_HIT = ["skip", "skip2", "all", "d1", "d2", "d4", "d5", "d6", "d10", "r4", "hit", "attack"];
  const K1000 = { A: 11, 10: 10, K: 4, Q: 3, J: 2, 9: 0 };
  const W1000 = { A: 6, 10: 5, K: 4, Q: 3, J: 2, 9: 1 };
  const MARRIAGE = { "♥": 100, "♦": 80, "♣": 60, "♠": 40 };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const isObj = (x) => x && typeof x === "object" && !Array.isArray(x);
  const isCard = (o) =>
    isObj(o) && typeof o.id === "number" && ((typeof o.r === "string" && typeof o.s === "string") || (typeof o.c === "string" && typeof o.t === "string"));
  const count = (list, f) => list.reduce((n, x) => n + (f(x) ? 1 : 0), 0);
  const isDurak = (id) => String(id).startsWith("durak-");
  const now = () => (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now());

  /* ---------------- seats ---------------- */
  // Next seat that still plays, in the given direction (counts > 0 stands in for "alive", which views do not show).
  function nextSeat(v, from, dir = 1) {
    for (let i = 1; i < v.n; i++) {
      const q = (((from + dir * i) % v.n) + v.n) % v.n;
      if (v.counts[q] > 0) return q;
    }
    return from;
  }
  const opponents = (v, partner = -1) => v.counts.map((_, i) => i).filter((i) => i !== v.seat && i !== partner && v.counts[i] > 0);

  /* ---------------- Durak ---------------- */
  function durak(v, cfg) {
    const T = v.trump,
      hand = v.hand,
      card = (a) => hand.find((c) => c.id === a.id);
    const late = v.stock === 0,
      cost = (c) => (c.s === T ? 14 + c.v + (late ? 0 : 6) : c.v);
    const out = [];
    if (v.phase === "defend") {
      const open = v.pairs.map((x, i) => ({ x, i })).filter((o) => !o.x.b);
      const beats = (c, a) => (c.s === a.s && c.v > a.v) || (c.s === T && a.s !== T);
      // Cheapest way to cover every open attack card (hardest card first, cheapest answer each time).
      const plan = new Map();
      let planCost = 0,
        feasible = true;
      const used = new Set();
      for (const o of open.slice().sort((p, q) => count(hand, (c) => beats(c, p.x.a)) - count(hand, (c) => beats(c, q.x.a)) || cost(q.x.a) - cost(p.x.a))) {
        const c = hand.filter((c) => !used.has(c.id) && beats(c, o.x.a)).sort((p, q) => cost(p) - cost(q))[0];
        if (!c) {
          feasible = false;
          break;
        }
        used.add(c.id);
        plan.set(o.i, c.id);
        planCost += cost(c);
      }
      const table = v.pairs.reduce((n, x) => n + (x.b ? 2 : 1), 0);
      const spare = hand.length - open.length;
      // Taking is the better deal when covering costs strong cards early, or when more cards can still come.
      const limit = (late ? 120 : 22) + table * 7 + cfg.risk * 8 + (spare <= 1 && !late ? -6 : 0);
      const defend = feasible && planCost <= limit;
      for (const a of v.legal) {
        let val = 0;
        if (a.type === "take") val = defend ? -20 : 40 - (late ? 10 : 0);
        else if (a.type === "transfer") {
          const c = card(a);
          val = 60 - cost(c) - (v.counts[a.target] <= 2 ? 8 : 0) + cfg.risk * 4;
          if (late && c.s === T) val -= 10;
        } else if (a.type === "beat") {
          const c = card(a);
          if (defend && plan.get(a.pair) === a.id) val = 50 - cost(c) * 0.2 + (count(hand, (x) => beats(x, v.pairs[a.pair].a)) === 1 ? 2 : 0);
          else val = (defend ? 10 : -30) - cost(c);
        }
        out.push({ a, v: val });
      }
      return out;
    }
    const lead = !v.pairs.length;
    const ranks = new Set(v.pairs.flatMap((x) => (x.b ? [x.a.r, x.b.r] : [x.a.r])));
    const defCount = v.counts[v.defender];
    for (const a of v.legal) {
      if (a.type === "pass") {
        out.push({ a, v: 0 });
        continue;
      }
      const c = card(a),
        twin = count(hand, (x) => x.r === c.r) - 1;
      let val;
      if (lead) {
        // Lead with a cheap card, better with a rank you hold twice (more to throw in).
        val = 30 - cost(c) + twin * (2.5 + cfg.risk) + (late ? twin * 2 : 0);
        if (late && hand.length <= 2) val += c.s === T ? 3 : 0;
      } else if (v.phase === "pickup") {
        // The defender takes everything: unload cards you do not want, never strong trumps early.
        val = c.s === T ? (late ? 2 - c.v * 0.3 : -20) : 9 - c.v * 0.9 + (late ? 6 : 0);
      } else {
        // Throw-in while the defender still covers: cheap cards press, expensive ones are kept.
        val = c.s === T ? (late && hand.length <= 3 ? 1 : -18) : 6 - c.v * 0.7 + cfg.risk * 3 + (late ? 5 : 0) + (defCount <= 2 ? 4 : 0);
        if (!ranks.has(c.r)) val -= 50;
      }
      out.push({ a, v: val });
    }
    return out;
  }

  /* ---------------- UNO family ---------------- */
  function uno(v, cfg) {
    const hand = v.hand,
      card = (a) => hand.find((c) => c.id === a.id);
    const partner = v.partner ? v.partner.seat : -1;
    const dir = v.dir || 1;
    const nx = nextSeat(v, v.seat, dir),
      prev = nextSeat(v, v.seat, -dir);
    const foe = (q) => q !== partner && q !== v.seat;
    const nextCount = v.counts[nx] ?? 7;
    const opp = opponents(v, partner);
    const minOpp = opp.length ? Math.min(...opp.map((i) => v.counts[i])) : 7;
    const palette = v.side ? ["pink", "teal", "orange", "purple"] : ["red", "yellow", "green", "blue"];
    const colorCount = (list, col) => count(list, (c) => c.c === col);
    const out = [];
    const urgent = nextCount <= 2 && foe(nx);
    if (v.phase === "roulette") {
      // You draw until this colour shows: choose the colour with the most cards you cannot see.
      const seen = [...hand, ...(v.top || [])];
      for (const a of v.legal) out.push({ a, v: -colorCount(seen, a.color) });
      return out;
    }
    if (v.phase === "vote") {
      for (const a of v.legal) out.push({ a, v: (a.target === partner ? -50 : 0) - v.counts[a.target] });
      return out;
    }
    for (const a of v.legal) {
      if (a.type === "draw") {
        out.push({ a, v: v.pen ? -v.pen * 3 : -25 });
        continue;
      }
      if (a.type === "pass") {
        out.push({ a, v: 0 });
        continue;
      }
      const c = card(a);
      const after = hand.filter((x) => x.id !== c.id);
      if (!after.length) {
        out.push({ a, v: 1000 });
        continue;
      }
      let val = 10;
      const wild = c.c === "wild";
      const col = a.color || (wild ? null : c.c);
      if (v.pen) {
        // Stacking: pass the penalty on with the smallest card that still stacks.
        val = 60 - (UNO_DRAW[c.t] || 0) + (foe(nx) ? 0 : -45);
      } else {
        if (wild) val -= urgent || after.length <= 2 ? 0 : 7 + cfg.patience * 4;
        if (col) val += 2.2 * colorCount(after, col) + (wild && col === bestColor(after, palette) ? 2 : 0);
        if (!wild) val += 0.15 * (+c.t || 0);
        // Two cards left and one of them wild: play the other one, the wild finishes.
        if (after.length === 1 && after[0].c === "wild" && !wild) val += 6;
        if (UNO_HIT.includes(c.t)) {
          const hits = c.t === "all" ? opp.length : 1;
          if (foe(nx) || c.t === "all") val += (urgent ? 26 : 3 + 3 * cfg.risk + (nextCount <= 4 ? 4 : 0)) * hits;
          else val -= 30;
          val += (UNO_DRAW[c.t] || 0) * (urgent ? 2 : 0.5);
        }
        if (c.t === "reverse" && v.n > 2) {
          const pc = v.counts[prev] ?? 7;
          val += (urgent ? 14 : 0) + (pc > nextCount ? 2 : -2) + (foe(prev) ? 0 : -6);
        }
        if (c.t === "discard") val += 4 * colorCount(after, c.c);
        if (c.t === "swap" || ((v.id === "mercy" || v.id === "chaos") && c.t === "7")) {
          if (a.target != null) val += 5 * (after.length - v.counts[a.target]) + (a.target === partner ? -40 : 0);
        }
        if ((v.id === "mercy" || v.id === "chaos") && c.t === "0") val += 4 * (after.length - (v.counts[prev] ?? 7));
        if (c.t === "target" && a.target != null) val += 6 + (a.target === partner ? -60 : 0) - 0.6 * v.counts[a.target] + (v.counts[a.target] <= 2 ? 10 : 0);
        if (c.t === "link" && a.target != null) val += 2 - 0.3 * v.counts[a.target] + (a.target === partner ? -10 : 0);
        if (c.t === "roulette") val += 8 + (urgent ? 12 : 0) + cfg.risk * 3;
        if (c.t === "flip") val += 1;
        if (c.t === "power" || c.t === "powerall") val += 1;
        if (c.t === "point") val += 4;
        if (c.t === "pile") val += 3;
        if (c.t === "team" && v.partner) val += v.partner.hand.length < after.length ? 4 : -2;
        if (c.t === "partner" && v.partner) val += count(v.partner.hand, (x) => x.c === c.c) ? 8 : -1;
        if (v.partner && col) val += 0.8 * colorCount(v.partner.hand, col);
        if (minOpp <= 1 && !wild && !UNO_HIT.includes(c.t)) val -= 2;
      }
      out.push({ a, v: val });
    }
    return out;
  }
  function bestColor(list, palette) {
    let b = palette[0],
      n = -1;
    for (const col of palette) {
      const k = count(list, (c) => c.c === col);
      if (k > n) {
        n = k;
        b = col;
      }
    }
    return b;
  }

  /* ---------------- Crazy Eights and 101 ---------------- */
  function shedding(v, cfg) {
    const hand = v.hand,
      card = (a) => hand.find((c) => c.id === a.id);
    // Custom Crazy Eights (7.4): the wild rank, jokers and action cards come from v.rules.
    const R = v.id === "eights" && v.rules ? v.rules : null;
    const wildRank = R ? R.wild || "-" : v.id === "eights" ? "8" : "Q";
    const isWild = (c) => c.r === wildRank || c.r === "JK";
    const action = (c) => (!R ? "" : c.r === "JK" ? (R.jokerDraw ? "draw" : "") : c.r === R.skip ? "skip" : c.r === R.reverse ? "reverse" : c.r === R.draw2 ? "draw" : c.r === R.again ? "again" : "");
    const nx = nextSeat(v, v.seat, R ? v.dir || 1 : 1);
    const nextCount = v.counts[nx] ?? 5;
    const out = [];
    for (const a of v.legal) {
      if (a.type !== "play") {
        out.push({ a, v: a.type === "pass" ? -1 : -30 });
        continue;
      }
      const c = card(a),
        after = hand.filter((x) => x.id !== c.id);
      if (!after.length) {
        out.push({ a, v: 1000 });
        continue;
      }
      let val = 10;
      const wild = isWild(c);
      const suit = a.color || c.s;
      if (wild) val -= nextCount <= 2 || after.length <= 2 ? 0 : 7 + cfg.patience * 4;
      val += 2.2 * count(after, (x) => x.s === suit && !isWild(x)) + 0.6 * count(after, (x) => x.r === c.r && !isWild(x));
      if (after.length === 1 && isWild(after[0]) && !wild) val += 6;
      const act = action(c);
      // Attack cards hurt most when the next player is close to going out; "play again" keeps the turn.
      if (act === "draw") val += v.pen ? 40 : nextCount <= 2 ? 12 : 3 + cfg.risk * 2;
      else if (act === "skip" || act === "reverse") val += nextCount <= 2 ? 9 : 2;
      else if (act === "again") val += 4 + count(after, (x) => x.s === suit || isWild(x));
      if (v.id === "101") {
        const hit = c.r === "7" ? 2 : c.r === "6" ? 1.5 : c.r === "A" ? 1 : 0;
        if (hit) val += nextCount <= 2 ? 18 * hit : (2 + 2 * cfg.risk) * hit;
      }
      val += 0.1 * c.v;
      out.push({ a, v: val });
    }
    return out;
  }

  /* ---------------- Go Fish ---------------- */
  // Ask where a hit is most likely: the fewer copies you hold, the more are out there to find. Bigger hands hold more.
  function fish(v, cfg, rand) {
    const unknown = v.counts.reduce((n, x, i) => n + (i === v.seat ? 0 : x), 0) + (v.stock || 0);
    const out = [];
    for (const a of v.legal) {
      if (a.type !== "ask") {
        out.push({ a, v: 0 });
        continue;
      }
      const mine = count(v.hand, (c) => c.r === a.rank),
        left = 4 - mine,
        h = v.counts[a.target];
      let none = 1;
      for (let i = 0; i < h; i++) none *= Math.max(0, unknown - left - i) / Math.max(1, unknown - i);
      const hit = 1 - none;
      // Two players: a big hand only feeds the other player's questions, so go for singles, then near-books.
      const two = [0, 3, 1, 2][mine] || 0;
      out.push({ a, v: v.n === 2 ? two + 0.5 * hit : 10 * hit } );
      if (cfg.level === "casual") out[out.length - 1].v += rand() * 3;
    }
    return out;
  }

  /* ---------------- Twenty-One and Blackjack ---------------- */
  function twenty(v, cfg) {
    const ochko = v.id === "ochko";
    const val = (c) => (c.r === "A" ? 11 : ["J", "Q", "K"].includes(c.r) ? (ochko ? { J: 2, Q: 3, K: 4 }[c.r] : 10) : +c.r);
    const deck = [];
    for (let s = 0; s < 4; s++) for (let i = ochko ? 4 : 0; i < 13; i++) deck.push({ r: RANK[i], id: s * 13 + i });
    const mine = new Set(v.hand.map((c) => c.id));
    const unseen = deck.filter((c) => !mine.has(c.id));
    // Is an ace still counted as 11 in the current total (a "soft" hand)?
    const raw = v.hand.reduce((n, c) => n + val(c), 0);
    const soft = count(v.hand, (c) => c.r === "A") > Math.round((raw - v.total) / 10) && v.total <= 21 && !(ochko && v.total === 21);
    let bust = 0;
    for (const c of unseen) {
      let t = v.total + (c.r === "A" ? (v.total + 11 <= 21 ? 11 : 1) : val(c));
      if (t > 21 && soft) t -= 10;
      if (t > 21) bust++;
    }
    const pBust = unseen.length ? bust / unseen.length : 1;
    // Everyone plays against everyone: 21 or the highest total under it wins, so a low stand rarely wins.
    const want = 17 + (cfg.risk > 0.3 ? 1 : 0);
    const thr = 0.55 + 0.12 * cfg.risk;
    const hit = v.total <= 11 || (v.total < want && pBust < thr) || (v.total < want + 2 && pBust < thr * 0.5);
    return v.legal.map((a) => ({ a, v: a.type === (hit ? "hit" : "stand") ? 10 : 0 }));
  }

  /* ---------------- Devyatka ---------------- */
  function nine(v) {
    const hand = v.hand,
      card = (a) => hand.find((c) => c.id === a.id),
      has = (s, x) => hand.some((c) => c.s === s && c.v === x);
    const out = [];
    for (const a of v.legal) {
      if (a.type !== "play") {
        out.push({ a, v: -100 });
        continue;
      }
      const c = card(a),
        row = v.rows[c.s] || [];
      // Which way this card opens the row, and how many of your own cards wait behind it.
      let val = 0;
      const dirs = !row.length ? [1, -1] : c.v > Math.max(...row) ? [1] : [-1];
      for (const d of dirs) {
        let mine = 0,
          gap = 0;
        for (let x = c.v + d; x >= 4 && x <= 12; x += d) {
          if (has(c.s, x)) mine += 1 / (1 + gap * 0.25);
          else gap++;
        }
        val += 3 * mine - (has(c.s, c.v + d) ? 0 : 1.2);
      }
      if (!row.length) val += 1;
      out.push({ a, v: val });
    }
    return out;
  }

  /* ---------------- Cheat ---------------- */
  function cheat(v, cfg) {
    const hand = v.hand,
      card = (a) => hand.find((c) => c.id === a.id);
    const out = [];
    if (v.phase === "challenge") {
      const c = v.claimed;
      const mine = count(hand, (x) => x.r === c.rank);
      const left = 4 - mine;
      const theirs = v.counts[c.p] + 1;
      const unknown = Math.max(theirs, v.counts.reduce((n, x, i) => n + (i === v.seat ? 0 : x), 0) + (v.pileCount || 0));
      // Chance the claimer really held the rank: 1 - C(unknown-left, theirs) / C(unknown, theirs).
      let none = 1;
      for (let i = 0; i < theirs; i++) none *= Math.max(0, unknown - left - i) / Math.max(1, unknown - i);
      const truth = left <= 0 ? 0 : 1 - none;
      const pile = v.pileCount || 1;
      const thr = 0.5 + 0.18 * cfg.bluff - 0.1 * cfg.patience - (pile > 8 ? 0.08 : 0);
      let challenge = truth < thr || v.counts[c.p] === 0 || (v.counts[c.p] <= 1 && truth < 0.85);
      for (const a of v.legal) out.push({ a, v: a.type === (challenge ? "challenge" : "accept") ? 10 : 0 });
      return out;
    }
    const claim = v.claim;
    const ci = RANK.indexOf(claim);
    // Ranks you will be asked to claim on your next turns (the claim moves one rank each turn).
    const soon = (r) => {
      const k = RANK.indexOf(r);
      for (let t = 1; t <= 6; t++) if ((ci + v.n * t) % 13 === k) return t;
      return 9;
    };
    for (const a of v.legal) {
      const c = card(a);
      let val;
      if (c.r === claim) val = 100 - count(hand, (x) => x.r === claim) * 0.1;
      else {
        // A lie: give up the card you need last, and keep pairs for later honest claims.
        val = 10 + soon(c.r) * 2 - count(hand, (x) => x.r === c.r) * 1.5;
        if (hand.length === 1) val += 50;
      }
      out.push({ a, v: val });
    }
    return out;
  }

  /* ---------------- President ---------------- */
  function president(v, cfg) {
    const hand = v.hand,
      card = (a) => hand.find((c) => c.id === a.id),
      P = (c) => (c.v + 12) % 13;
    const out = [];
    const lowestBeat = v.legal.filter((a) => a.type === "play").map((a) => P(card(a))).sort((x, y) => x - y)[0];
    const leading = !v.legal.some((a) => a.type === "pass");
    for (const a of v.legal) {
      if (a.type === "pass") {
        // Keep the 2s and aces for later unless the hand is short.
        out.push({ a, v: lowestBeat >= 11 && hand.length > 3 ? 5 + cfg.patience * 4 : -6 });
        continue;
      }
      const c = card(a);
      let val = 20 - P(c);
      if (hand.length === 1) val += 100;
      if (!leading && hand.length <= 3) val += P(c) * 0.5;
      val -= count(hand, (x) => x.r === c.r) > 1 && P(c) > 8 ? 2 : 0;
      out.push({ a, v: val });
    }
    return out;
  }

  /* ---------------- trick games: Hearts, Spades, 1000 ---------------- */
  function trickWinner(id, trick, trump) {
    if (!trick.length) return null;
    const lead = trick[0].card.s;
    const w = (c) => (id === "thousand" ? W1000[c.r] || 0 : c.v) + (c.s === trump ? 100 : c.s === lead ? 50 : 0);
    return trick.reduce((x, y) => (w(x.card) >= w(y.card) ? x : y));
  }
  function beatsTrick(id, c, best, trump, lead) {
    const w = (x) => (id === "thousand" ? W1000[x.r] || 0 : x.v) + (x.s === trump ? 100 : x.s === lead ? 50 : 0);
    return w(c) > w(best.card);
  }
  function hearts(v, cfg) {
    const hand = v.hand,
      card = (a) => hand.find((c) => c.id === a.id);
    const trick = v.trick || [];
    // Custom Hearts (7.4) may score the queen of spades as 0.
    const queen = !(v.rules && v.rules.queen === false);
    const isQ = (c) => queen && c.s === "♠" && c.r === "Q";
    const pts = (c) => (c.s === "♥" ? 1 : isQ(c) ? 13 : 0);
    const out = [];
    const haveQ = hand.some(isQ);
    if (v.phase === "pass") {
      // Pass the cards that take points: the queen and high spades first, then high hearts, then other high cards.
      for (const a of v.legal) {
        const c = card(a);
        out.push({ a, v: c.v + (isQ(c) ? 60 : 0) + (queen && c.s === "♠" && c.v >= 11 ? 30 : 0) + (c.s === "♥" ? 12 : 0) });
      }
      return out;
    }
    if (!trick.length) {
      for (const a of v.legal) {
        const c = card(a),
          len = count(hand, (x) => x.s === c.s);
        let val = 20 - c.v - (c.s === "♥" ? 6 : 0) + (len <= 2 && c.s !== "♠" ? 2 : 0);
        if (c.s === "♠") val += haveQ ? -12 : c.v < 10 ? 4 : -8;
        if (isQ(c)) val -= 30;
        out.push({ a, v: val });
      }
      return out;
    }
    const lead = trick[0].card.s,
      best = trickWinner("hearts", trick, null);
    const last = trick.length === v.n - 1;
    const onTable = trick.reduce((n, x) => n + pts(x.card), 0);
    const follow = hand.some((c) => c.s === lead);
    for (const a of v.legal) {
      const c = card(a);
      let val = 0;
      if (follow) {
        const wins = c.v > best.card.v;
        if (!wins) val = 40 + c.v + (isQ(c) ? 60 : 0);
        else if (last && onTable === 0) val = 30 + c.v - (isQ(c) ? 80 : 0);
        else val = 10 - c.v - pts(c) * 3;
        if (lead === "♠" && !wins && (c.r === "K" || c.r === "A")) val += 5;
        if (lead === "♠" && wins && (c.r === "K" || c.r === "A") && !haveQ) val -= 25;
      } else {
        // Void: dump the queen of spades, then high spades, then high hearts, then the highest card.
        val = c.v + (isQ(c) ? 200 : 0) + (c.s === "♠" && c.v > 10 ? 40 : 0) + (c.s === "♥" ? 25 : 0);
      }
      out.push({ a, v: val });
    }
    return out;
  }
  function spadesBid(hand, partnerBid, cfg) {
    let est = 0;
    const by = (s) => hand.filter((c) => c.s === s);
    for (const s of SU) {
      const cs = by(s),
        len = cs.length,
        has = (r) => cs.some((c) => c.r === r);
      if (s === "♠") {
        est += (has("A") ? 1 : 0) + (has("K") && len >= 2 ? 0.9 : 0) + (has("Q") && len >= 3 ? 0.7 : 0) + (has("J") && len >= 4 ? 0.4 : 0);
        est += Math.max(0, len - 3) * 0.8;
      } else {
        est += (has("A") ? (len <= 5 ? 1 : 0.7) : 0) + (has("K") && len >= 2 && len <= 5 ? 0.75 : 0) + (has("Q") && len >= 3 && len <= 4 ? 0.3 : 0);
        const sp = by("♠").length;
        if (sp >= 3 && len === 0) est += 0.9;
        else if (sp >= 3 && len === 1) est += 0.45;
      }
    }
    let bid = Math.round(est * (1 + 0.12 * cfg.risk));
    if (partnerBid != null) bid = Math.min(bid, 13 - partnerBid);
    return Math.max(1, Math.min(13, bid));
  }
  function spades(v, cfg) {
    const hand = v.hand,
      card = (a) => hand.find((c) => c.id === a.id);
    const partner = (v.seat + 2) % 4;
    const out = [];
    if (v.phase === "bid") {
      const want = spadesBid(hand, v.bids ? v.bids[partner] : null, cfg);
      for (const a of v.legal) out.push({ a, v: -Math.abs(a.bid - want) });
      return out;
    }
    const trick = v.trick || [];
    if (!trick.length) {
      for (const a of v.legal) {
        const c = card(a),
          len = count(hand, (x) => x.s === c.s);
        let val = c.s === "♠" ? (c.v >= 11 ? 6 + c.v * 0.5 : -6 - c.v * 0.2) : c.v === 12 ? 25 : c.v === 11 && hand.some((x) => x.s === c.s && x.v === 12) ? 18 : 8 - c.v * 0.6 + (len >= 4 ? 2 : 0);
        out.push({ a, v: val });
      }
      return out;
    }
    const lead = trick[0].card.s,
      best = trickWinner("spades", trick, "♠");
    const last = trick.length === v.n - 1;
    const partnerWins = best.p === partner && (last || (best.card.s === "♠" ? best.card.v >= 11 : best.card.v >= 11));
    const follow = hand.some((c) => c.s === lead);
    for (const a of v.legal) {
      const c = card(a);
      const wins = beatsTrick("spades", c, best, "♠", lead);
      let val;
      if (partnerWins) val = 20 - c.v - (c.s === "♠" ? 15 : 0);
      else if (wins) {
        val = 30 - (c.s === "♠" && !follow ? 2 : 0) - c.v * (last ? 1 : 0.3) + (!last && c.v >= 11 ? 3 : 0);
        if (!follow && c.s === "♠") val += 4;
      } else val = 10 - c.v - (c.s === "♠" ? 12 : 0);
      out.push({ a, v: val });
    }
    return out;
  }
  function thousandEstimate(hand) {
    let est = 0;
    for (const s of SU) {
      const cs = hand.filter((c) => c.s === s),
        has = (r) => cs.some((c) => c.r === r);
      if (has("K") && has("Q")) est += MARRIAGE[s];
      if (has("A")) est += 11 + (has("10") ? 10 : 0);
      else if (has("10") && cs.length >= 3) est += 5;
    }
    return est + 22 + hand.length * 2;
  }
  function thousand(v, cfg) {
    const hand = v.hand,
      card = (a) => hand.find((c) => c.id === a.id);
    const out = [];
    const inMarriage = (c) => (c.r === "K" || c.r === "Q") && hand.some((x) => x.s === c.s && x.r === (c.r === "K" ? "Q" : "K"));
    if (v.phase === "bid") {
      const est = thousandEstimate(hand) * (1 + 0.12 * cfg.risk);
      for (const a of v.legal) out.push({ a, v: a.type === "bid" ? (a.bid <= est - 5 ? 10 : -10) : 0 });
      return out;
    }
    if (v.phase === "exchange") {
      for (const a of v.legal) {
        const c = card(a);
        out.push({ a, v: -(K1000[c.r] || 0) - (inMarriage(c) ? 60 : 0) - (c.r === "A" ? 30 : 0) - (c.s === v.trump ? 5 : 0) });
      }
      return out;
    }
    const trick = v.trick || [];
    const trump = v.trump;
    if (!trick.length) {
      for (const a of v.legal) {
        const c = card(a);
        let val;
        if (a.type === "marriage") val = 200 + MARRIAGE[c.s];
        else {
          val = c.r === "A" ? 30 : c.r === "10" && hand.some((x) => x.s === c.s && x.r === "A") ? 5 : 10 - (K1000[c.r] || 0);
          if (inMarriage(c)) val -= 40;
          if (c.s === trump && c.r !== "A") val -= 6;
        }
        out.push({ a, v: val });
      }
      return out;
    }
    const lead = trick[0].card.s,
      best = trickWinner("thousand", trick, trump);
    const onTable = trick.reduce((n, x) => n + (K1000[x.card.r] || 0), 0);
    const last = trick.length === v.n - 1;
    for (const a of v.legal) {
      const c = card(a);
      const wins = beatsTrick("thousand", c, best, trump, lead);
      let val;
      if (wins && (last || W1000[c.r] >= 5 || c.s === trump)) val = 20 + onTable + (K1000[c.r] || 0) - (c.s === trump && c.s !== lead ? 4 : 0);
      else if (wins) val = 8 + onTable * 0.5 - (K1000[c.r] || 0) * 0.5;
      else val = 10 - (K1000[c.r] || 0) - (c.s === trump ? 5 : 0);
      if (inMarriage(c)) val -= 25;
      out.push({ a, v: val });
    }
    return out;
  }

  /* ---------------- Rummy ---------------- */
  function rummy(v) {
    const hand = v.hand,
      card = (id) => hand.find((c) => c.id === id);
    const top = v.top ? v.top.at(-1) : null;
    const melds = v.melds || [];
    const fitsMeld = (c) =>
      melds.some(
        (m) =>
          m.cards.every((x) => x.r === c.r) ||
          (m.cards.every((x) => x.s === c.s) && [Math.min(...m.cards.map((x) => x.v)) - 1, Math.max(...m.cards.map((x) => x.v)) + 1].includes(c.v)),
      );
    const links = (c, list) => count(list, (x) => x.id !== c.id && (x.r === c.r || (x.s === c.s && Math.abs(x.v - c.v) <= 2)));
    const out = [];
    for (const a of v.legal) {
      let val = 0;
      if (a.type === "draw") val = 0;
      else if (a.type === "drawDiscard") {
        const t = top;
        const pairs = t ? count(hand, (x) => x.r === t.r) >= 2 || hand.some((x) => x.s === t.s && Math.abs(x.v - t.v) === 1 && hand.some((y) => y.s === t.s && y.id !== x.id && Math.abs(y.v - t.v) <= 2 && y.v !== x.v)) : false;
        val = t && (pairs || fitsMeld(t)) ? 10 : t && links(t, hand) >= 2 ? 1 : -2;
      } else if (a.type === "meld") val = 100 + (card(a.id)?.v || 0) * 0.1;
      else if (a.type === "layoff") val = 90;
      else if (a.type === "play") {
        const c = card(a.id);
        // Discard the loosest card; never hand the next player a card that fits a table meld.
        val = 20 - links(c, hand) * 6 + c.v * 0.3 - (fitsMeld(c) ? 12 : 0);
        if (hand.length === 1) val += 100;
      }
      out.push({ a, v: val });
    }
    return out;
  }

  /* ---------------- dispatcher ---------------- */
  function rank(v, cfg, rand = Math.random) {
    const legal = v.legal || [];
    if (!legal.length) return [];
    let list;
    if (isDurak(v.id)) list = durak(v, cfg);
    else if (v.kind === "uno") list = uno(v, cfg);
    else if (v.id === "eights" || v.id === "101") list = shedding(v, cfg);
    else if (v.id === "fish") list = fish(v, cfg, rand);
    else if (v.id === "ochko" || v.id === "blackjack") list = twenty(v, cfg);
    else if (v.id === "nine") list = nine(v, cfg);
    else if (v.id === "cheat") list = cheat(v, cfg);
    else if (v.id === "president") list = president(v, cfg);
    else if (v.id === "hearts") list = hearts(v, cfg);
    else if (v.id === "spades") list = spades(v, cfg);
    else if (v.id === "thousand") list = thousand(v, cfg);
    else if (v.id === "rummy") list = rummy(v, cfg);
    else list = legal.map((a) => ({ a, v: rand() }));
    // Personas: the tricky bot varies its play a little, so it is harder to read.
    const jitter = cfg.persona === "tricky" ? 1.2 : 0.15;
    return list.map((x, i) => ({ a: x.a, v: x.v + (rand() - 0.5) * jitter, i })).sort((x, y) => y.v - x.v || x.i - y.i);
  }

  /* ---------------- determinised worlds (expert search) ---------------- */
  // Containers whose cards everyone saw face up. Bots may remember them, like an attentive player.
  const PUBLIC = new Set(["discard", "trick", "lastTrick", "melds", "rows", "reveals", "pairs", "trumpCard"]);
  const SKIP = new Set(["ai", "trainingRng", "seed", "rng", "rngState"]);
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
  // Mask once per decision: every card the seat cannot see becomes an anonymous slot and goes to one pool.
  function mask(s, p, view) {
    const fixed = visibleIds(view);
    const pub = s.id === "cheat" ? new Set(["discard"]) : PUBLIC;
    const m = clone(s);
    for (const k of SKIP) delete m[k];
    const hidden = new Map();
    const each = (fn) =>
      (function walk(x, top) {
        const keys = Array.isArray(x) ? [...x.keys()] : Object.keys(x);
        for (const k of keys) {
          if (top && (SKIP.has(k) || pub.has(k))) continue;
          const o = x[k];
          if (isCard(o)) {
            if (!fixed.has(o.id)) fn(x, k, o);
          } else if (o && typeof o === "object") walk(o, false);
        }
      })(m, true);
    // Slots are numbered in the order they appear (a card shown in two places keeps one slot) and the pool is
    // sorted by id, so neither tells which hidden card sits where.
    const slot = new Map();
    each((x, k, o) => {
      hidden.set(o.id, o);
      if (!slot.has(o.id)) slot.set(o.id, slot.size);
      x[k] = { "?": slot.get(o.id) };
    });
    const pool = [...hidden.values()].sort((a, b) => a.id - b.id);
    return { m, pool };
  }
  function fill(mk, rand) {
    const pool = mk.pool.slice();
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const s = clone(mk.m);
    (function walk(x) {
      const keys = Array.isArray(x) ? [...x.keys()] : Object.keys(x);
      for (const k of keys) {
        const o = x[k];
        if (isObj(o) && o["?"] !== undefined && Object.keys(o).length === 1) x[k] = clone(pool[o["?"]]);
        else if (o && typeof o === "object") walk(o);
      }
    })(s);
    return s;
  }
  function worlds(s, p, rand = Math.random, E = root.PartyEngine) {
    return fill(mask(s, p, E.view(s, p)), rand);
  }
  // How good the end (or a cut-off) of a playout is for seat p, 0..1.
  function score(s, p) {
    if (s.phase === "end") {
      const w = s.winners || [];
      let base = w.includes(p) ? 1 / Math.max(1, s.id === "spades" ? 1 : w.length > 1 && s.kind !== "durak" && s.id !== "nine" && s.id !== "akulina" ? w.length : 1) : w.length ? 0 : 0.5;
      if (s.id === "hearts" && s.points) base = 0.6 * base + 0.4 * (1 - Math.min(26, s.points[p]) / 26);
      if (s.id === "thousand" && s.points) {
        const best = Math.max(...s.points.filter((_, i) => i !== p));
        base = 0.7 * base + 0.3 * Math.max(0, Math.min(1, 0.5 + (s.points[p] - best) / 240));
      }
      if (s.id === "spades" && s.points && s.bids) {
        const t = (i) => {
          const b = s.bids[i] + s.bids[i + 2],
            got = s.points[i] + s.points[i + 2];
          return got >= b ? 10 * b + got - b : -10 * b;
        };
        const mine = t(p % 2),
          theirs = t(1 - (p % 2));
        base = 0.6 * base + 0.4 * Math.max(0, Math.min(1, 0.5 + (mine - theirs) / 200));
      }
      return base;
    }
    // Cut off before the end: fewer cards than the others is better in the shedding games.
    const h = s.h || [];
    if (!h.length || s.id === "fish") return 0.5;
    if (s.id === "teams") {
      const mine = h[p].length + h[(p + s.n / 2) % s.n].length,
        theirs = h.reduce((n, x, i) => n + (i === p || i === (p + s.n / 2) % s.n ? 0 : x.length), 0);
      return Math.max(0.05, Math.min(0.95, 0.5 + (theirs - mine) / (2 * Math.max(8, theirs + mine))));
    }
    const others = h.filter((_, i) => i !== p).map((x) => x.length);
    const avg = others.reduce((a, b) => a + b, 0) / Math.max(1, others.length);
    return Math.max(0.05, Math.min(0.95, 0.5 + (avg - h[p].length) / (2 * Math.max(4, avg + h[p].length))));
  }
  function rollout(E, s, cap) {
    let steps = 0;
    while (s.phase !== "end" && steps < cap) {
      const q = s.actor;
      if (!(q >= 0)) break;
      const a = E.trainingBot ? E.trainingBot(s, q) : E.botAction(s, q);
      if (!a || !(E.trainingApply ? E.trainingApply(s, q, a) : E.apply(s, q, a))) break;
      steps++;
    }
  }
  const sameAction = (a, b) => a && b && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => a[k] === b[k]);

  /* ---------------- the move ---------------- */
  const BUDGET = { casual: 0, normal: 0, expert: 55 };
  function act(E, s, p, opts = {}) {
    if (!E || !s || s.phase === "end") return null;
    const base = B.config(s, p);
    const persona = opts.persona && B.PERSONAS[opts.persona] ? opts.persona : base.persona;
    const P = B.PERSONAS[persona];
    const cfg = Object.assign({}, base, { persona, risk: P.risk, bluff: P.bluff, patience: P.patience, speed: P.speed });
    if (opts.level && (B.LEVELS.includes(opts.level) || opts.level === "rollout")) {
      cfg.level = opts.level;
      cfg.L = opts.level === "rollout" ? -1 : B.LEVELS.indexOf(opts.level);
    }
    const rand = opts.rand || Math.random;
    if (!SUPPORTED.has(s.id) || s.kind === "poker") return E.botAction(s, p);
    const v = E.view(s, p);
    if (!v.legal || !v.legal.length) return null;
    if (v.legal.length === 1) return v.legal[0];
    const ranked = rank(v, cfg, rand);
    if (cfg.level === "casual") {
      // Casual: the right idea most of the time, but often a simpler (random) legal move, never a pointless draw.
      const sensible = ranked.filter((x) => x.v > -20);
      if (rand() < 0.45 && sensible.length > 1) return sensible[Math.floor(rand() * sensible.length)].a;
      return ranked[0].a;
    }
    if (cfg.level !== "expert" || NO_SEARCH.has(s.id)) {
      if (cfg.level === "normal" && ranked.length > 1 && ranked[1].v > ranked[0].v - 3 && rand() < 0.12) return ranked[1].a;
      return ranked[0].a;
    }
    // Expert: determinised Monte Carlo over the strongest candidates (moves the strategy rates as clearly bad, like
    // a voluntary draw, are not considered). Every candidate is played out in the same sampled worlds, and the
    // search only overrides the strategy's favourite when its advantage is clear (not noise from a few samples).
    const top = ranked
      .filter((x, i) => i === 0 || x.v > ranked[0].v - 30)
      .slice(0, opts.cands || 6)
      .map((x) => x.a);
    if (top.length < 2) return ranked[0].a;
    const mk = mask(s, p, v);
    const cap = s.kind === "uno" ? 60 : isDurak(s.id) ? 500 : 900;
    const maxW = opts.worlds || 48,
      minW = Math.min(maxW, opts.min || 10),
      budget = opts.budget ?? BUDGET.expert,
      t0 = now();
    const diffs = top.map(() => []);
    let seed = Math.floor(rand() * 4294967296) >>> 0;
    for (let k = 0; k < maxW; k++) {
      if (k >= minW && now() - t0 > budget) break;
      const w = fill(mk, rand);
      seed = (seed + 0x9e3779b1) >>> 0;
      const vals = top.map((a) => {
        const t = clone(w);
        t.trainingRng = seed;
        if (!(E.trainingApply ? E.trainingApply(t, p, a) : E.apply(t, p, a))) return -1;
        rollout(E, t, cap);
        return score(t, p);
      });
      for (let i = 0; i < top.length; i++) diffs[i].push(vals[i] - vals[0]);
    }
    let best = 0,
      bestGain = 0;
    for (let i = 1; i < top.length; i++) {
      const d = diffs[i],
        k = d.length,
        mean = d.reduce((x, y) => x + y, 0) / k,
        sd = Math.sqrt(d.reduce((x, y) => x + (y - mean) ** 2, 0) / Math.max(1, k - 1)),
        se = sd / Math.sqrt(k);
      if (mean > Math.max(0.02, 2 * se) && mean > bestGain) {
        best = i;
        bestGain = mean;
      }
    }
    return top[best];
  }

  /* ---------------- pages with their own engines (uno.html, games.js) ---------------- */
  // Both pages keep their own game code; for a bot's turn they build a PartyEngine state for that seat, ask act(),
  // and check the answer against their own rules before playing it (anything unexpected falls back to the old bot).
  const PK = (c) => (c ? { s: c.s, r: c.r, v: RANK.indexOf(c.r), id: SU.indexOf(c.s) * 13 + RANK.indexOf(c.r) } : c);
  const PKS = (a) => (a || []).map(PK);
  // uno.html state -> PartyEngine UNO state for seat p (same card objects and rules as the engine's UNO modes).
  function fromUnoPage(u, p, seat) {
    return {
      id: u.mode, n: u.N, kind: "uno", h: clone(u.H), deck: clone(u.D), discard: clone(u.P), actor: p, phase: "play",
      rev: 1, winners: [], reason: "", last: "", lastPlayer: -1, passes: 0, dir: u.dir, active: u.active, side: u.side,
      pen: u.pen, min: u.min, forced: u.forced ? u.forced.id : null, power: u.power.slice(), alive: u.alive.slice(),
      linked: (u.linked || []).slice(), pile: u.pileStart >= 0 ? u.pileStart : null, pending: null, ai: seatAi(u.N, p, seat),
    };
  }
  // games.js (library) state -> PartyEngine state for seat p: durak, eights, fish, ochko, blackjack, nine.
  function fromLibraryPage(g, p, seat) {
    const N = g.N;
    const base = {
      n: N, h: g.H.map(PKS), deck: PKS(g.D), discard: PKS(g.discard), rev: 1, winners: [], reason: "", last: "",
      lastPlayer: -1, passes: 0, actor: p, phase: "play", ai: seatAi(N, p, seat),
    };
    if (g.mode === "durak") {
      const id = g.variant === "throw" ? "durak-throw" : g.variant === "combined" ? "durak-combined" : "durak-transfer";
      return Object.assign(base, {
        id, kind: "durak", trumpCard: PK(g.firstTrump), trump: g.trump,
        pairs: g.pairs.map((x) => ({ a: PK(x.a), b: x.b ? PK(x.b) : null })), defender: g.def, lead: g.lead,
        cap: Number.isFinite(g.cap) ? g.cap : 99, passes: g.passed,
        phase: g.phase === "defend" ? "defend" : g.pickup ? "pickup" : "attack",
      });
    }
    if (g.mode === "eights")
      return Object.assign(base, { id: "eights", kind: "eights", discard: [...PKS(g.discard), PK(g.top)], active: g.active, forced: null });
    if (g.mode === "fish") return Object.assign(base, { id: "fish", kind: "fish", books: g.books.slice() });
    if (g.mode === "ochko" || g.mode === "blackjack")
      return Object.assign(base, { id: g.mode, kind: g.mode, stood: Array.from({ length: N }, (_, i) => i < p) });
    if (g.mode === "nine") {
      const rows = {},
        played = [];
      for (const su of SU) {
        rows[su] = (g.rows[su] || []).slice();
        for (const x of rows[su]) played.push({ s: su, r: RANK[x], v: x, id: SU.indexOf(su) * 13 + x });
      }
      return Object.assign(base, { id: "nine", kind: "nine", rows, discard: played });
    }
    return null;
  }
  const libraryId = (c) => (c ? c.s + c.r : null); // games.js card ids are suit + rank
  function seatAi(n, p, seat) {
    const ai = Array(n).fill(null);
    ai[p] = seat && typeof seat === "object" ? { level: seat.level, persona: seat.persona } : null;
    return ai;
  }

  /* ---------------- solo tables: level choice, personas, adaptive results ---------------- */
  const PREF = "cu-bot-level";
  const CHOICES = ["adaptive", "casual", "normal", "expert"];
  function pref(fallback = "normal") {
    try {
      const v = root.localStorage && root.localStorage.getItem(PREF);
      return CHOICES.includes(v) ? v : fallback;
    } catch (e) {
      return fallback;
    }
  }
  function setPref(v) {
    try {
      if (CHOICES.includes(v)) root.localStorage.setItem(PREF, v);
    } catch (e) {}
  }
  // One solo match against bots: resolves 'adaptive' once (it never changes during a match) and gives every bot
  // seat (1..n-1) its own persona. gameId is the PartyEngine id, so a game shares its adaptive level across pages.
  function table(gameId, n, choice = pref(), seed = Date.now()) {
    let level = CHOICES.includes(choice) ? choice : "normal";
    const adaptive = level === "adaptive";
    if (adaptive) {
      const g = root.CUMastery && root.CUMastery.game ? root.CUMastery.game(gameId) : null;
      level = B.adaptive(gameId, (g && g.level && g.level.index) || 0);
    }
    const seats = B.assign(Array.from({ length: n }, (_, i) => i > 0), level, seed);
    return { gameId, choice: adaptive ? "adaptive" : level, level, adaptive, seats };
  }
  function finish(t, outcome) {
    return !!(t && t.adaptive && B.result(t.gameId, outcome));
  }
  function label(seat, lang = "en", showLevel = true) {
    const P = seat && B.PERSONAS[seat.persona];
    if (!P) return "";
    const ru = lang === "ru";
    return P.icon + " " + P.name[ru ? 1 : 0] + (showLevel && seat.level ? " · " + B.text(seat.level, lang) : "");
  }

  const classic = {
    act, rank, supports: (id) => SUPPORTED.has(id), worlds, mask, fill, score, visibleIds, spadesBid, thousandEstimate,
    sameAction, fromUnoPage, fromLibraryPage, libraryId, table, finish, label, pref, setPref, CHOICES, PREF,
  };
  B.classic = classic;
  root.CUBots = B;
  if (typeof module !== "undefined" && module.exports) module.exports = classic;
})(typeof window === "undefined" ? globalThis : window);

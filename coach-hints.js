/* Coach Max 2.0: practice-only move advice (Coach Max page, tutorial.html, only).
   recommend(id, view) picks a sensible move from the player's own view (public table + own hand, never hidden
   cards). nudge() is the gentle first hint, judge() spots a clearly weaker move so Max can offer "Undo and
   explain" in practice matches. Nothing here is loaded by real games, the party, UNO or Arena pages. */
(function (root) {
  "use strict";
  const PRES = (c) => (c.v + 12) % 13; // President order: 3 lowest … 2 highest
  const K1000 = { A: 6, 10: 5, K: 4, Q: 3, J: 2, 9: 1 };
  const same = (a, b) => !!a && !!b && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => a[k] === b[k]);
  const count = (list, f) => list.filter(f).length;
  const most = (hand, key, skip) => {
    const n = {};
    for (const c of hand) if (!skip || !skip(c)) n[c[key]] = (n[c[key]] || 0) + 1;
    return Object.keys(n).sort((a, b) => n[b] - n[a])[0];
  };
  const isDurak = (id) => String(id).startsWith("durak-");
  const isUno = (v) => v.kind === "uno";
  const UNO_ACTION = ["skip", "reverse", "d2", "d4", "d1", "d5", "d6", "d10", "r4", "all", "skip2", "target", "hit", "attack"];
  function trickInfo(id, v) {
    const t = v.trick || [];
    if (!t.length) return null;
    const lead = t[0].card.s,
      trump = id === "spades" ? "♠" : v.trump || null;
    const w = (c) => (id === "thousand" ? K1000[c.r] || 0 : c.v) + (c.s === trump ? 100 : c.s === lead ? 50 : 0);
    const best = t.reduce((a, b) => (w(a.card) >= w(b.card) ? a : b));
    return { lead, trump, w, best, last: t.length === v.n - 1 };
  }
  // ---------- recommendation ----------
  // 7.2 game modules bring their own hints (module.coach.recommend / nudge / judge), from the player's view only.
  const modCoach = (id) => root.PartyEngine && root.PartyEngine.module && root.PartyEngine.module(id) && root.PartyEngine.module(id).coach || null;
  function recommend(id, v) {
    if (modCoach(id) && modCoach(id).recommend) return modCoach(id).recommend(v);
    const a = v.legal || [];
    if (!a.length) return null;
    const hand = v.hand || [],
      cardOf = (x) => hand.find((c) => c.id === x.id),
      plays = a.filter((x) => x.type === "play");
    const nextSeat = (v.seat + (v.dir === -1 ? v.n - 1 : 1)) % v.n;
    if (["blackjack", "ochko"].includes(id)) return a.find((x) => x.type === (v.total >= 17 ? "stand" : "hit")) || a[0];
    if (isDurak(id)) {
      const trump = v.trump,
        cost = (c) => (c.s === trump ? 100 : 0) + c.v;
      const beats = a.filter((x) => x.type === "beat").sort((x, y) => cost(cardOf(x)) - cost(cardOf(y)));
      const transfer = a.find((x) => x.type === "transfer" && cardOf(x).s !== trump);
      if (beats.length || a.some((x) => x.type === "take")) {
        if (beats.length && cardOf(beats[0]).s !== trump) return beats[0];
        if (transfer) return transfer;
        if (beats.length && (cardOf(beats[0]).v <= 9 || !v.stock)) return beats[0];
        if (beats.length && v.pairs?.filter((p) => !p.b).length > 1) return beats[0];
        return a.find((x) => x.type === "take") || beats[0] || a[0];
      }
      const attacks = a.filter((x) => x.type === "attack");
      if (!attacks.length) return a.find((x) => x.type === "pass") || a[0];
      const twice = (c) => count(hand, (x) => x.r === c.r) > 1;
      const score = (x) => { const c = cardOf(x); return cost(c) - (twice(c) ? 3 : 0); };
      const pick = attacks.slice().sort((x, y) => score(x) - score(y))[0];
      if (v.pairs?.length) {
        const c = cardOf(pick);
        if (c.s === trump || (c.v > 8 && v.stock > 0)) return a.find((x) => x.type === "pass") || pick;
      }
      return pick;
    }
    if (isUno(v)) {
      if (v.pen) return plays[0] || a[0];
      if (!plays.length) return a.find((x) => x.type === "draw") || a[0];
      const fav = most(hand, "c", (c) => c.c === "wild");
      const next = v.counts?.[nextSeat] ?? 9;
      const scored = plays.map((x) => {
        const c = cardOf(x);
        let sc = 0;
        if (c.c === "wild") sc += 20;
        if (next <= 2 && UNO_ACTION.includes(c.t)) sc -= 30;
        if (c.c !== "wild" && c.c === fav) sc -= 3;
        if (x.color && x.color !== fav) sc += 5;
        if (x.target != null && v.counts && x.target !== v.counts.indexOf(Math.min(...v.counts.filter((_, i) => i !== v.seat)))) sc += 1;
        return { x, sc };
      });
      return scored.sort((p, q) => p.sc - q.sc)[0].x;
    }
    if (id === "eights" || id === "101") {
      if (!plays.length) return a[0];
      const wildRank = id === "eights" ? "8" : "Q";
      const fav = most(hand, "s", (c) => c.r === wildRank);
      const next = v.counts?.[(v.seat + 1) % v.n] ?? 9;
      const scored = plays.map((x) => {
        const c = cardOf(x);
        let sc = c.r === wildRank ? 20 : 0;
        if (c.r === wildRank && x.color && x.color !== fav) sc += 5;
        if (id === "101" && next <= 2 && ["7", "6", "A"].includes(c.r)) sc -= 30;
        if (c.r !== wildRank && c.s === fav) sc -= 2;
        return { x, sc };
      });
      return scored.sort((p, q) => p.sc - q.sc)[0].x;
    }
    if (["hearts", "spades", "thousand"].includes(id)) {
      if (v.phase === "bid") {
        if (id === "spades") {
          const sure = Math.max(1, count(hand, (c) => c.r === "A") + (hand.some((c) => c.s === "♠" && c.r === "A") && hand.some((c) => c.s === "♠" && c.r === "K") ? 1 : 0));
          return a.find((x) => x.bid === sure) || a[0];
        }
        const pts = hand.reduce((n, c) => n + ({ A: 11, 10: 10, K: 4, Q: 3, J: 2 }[c.r] || 0), 0);
        const mar = ["♥", "♦", "♣", "♠"].some((s) => hand.some((c) => c.s === s && c.r === "K") && hand.some((c) => c.s === s && c.r === "Q"));
        return pts + (mar ? 60 : 0) >= 75 ? a.find((x) => x.type === "bid") || a[0] : a.find((x) => x.type === "pass") || a[0];
      }
      if (v.phase === "exchange") return a.slice().sort((x, y) => (K1000[cardOf(x).r] || 0) - (K1000[cardOf(y).r] || 0))[0];
      const val = (c) => (id === "thousand" ? K1000[c.r] || 0 : c.v);
      const pc = plays.map((x) => ({ x, c: cardOf(x) })).filter((p) => p.c);
      if (!pc.length) return a[0];
      const low = (list) => list.slice().sort((p, q) => val(p.c) - val(q.c))[0].x;
      const high = (list) => list.slice().sort((p, q) => val(q.c) - val(p.c))[0].x;
      const info = trickInfo(id, v);
      if (!info) {
        const mar = a.find((x) => x.type === "marriage");
        if (mar) return mar;
        if (id === "hearts") return low(pc.filter((p) => p.c.s !== "♥" && !(p.c.s === "♠" && p.c.r === "Q")).length ? pc.filter((p) => p.c.s !== "♥" && !(p.c.s === "♠" && p.c.r === "Q")) : pc);
        const aces = pc.filter((p) => p.c.r === "A" && p.c.s !== "♠");
        if (aces.length) return aces[0].x;
        const plain = pc.filter((p) => p.c.s !== "♠" || id !== "spades");
        return low(plain.length ? plain : pc);
      }
      const winning = pc.filter((p) => info.w(p.c) > info.w(info.best.card));
      if (id === "hearts") {
        const follow = pc.some((p) => p.c.s === info.lead);
        if (!follow) {
          const q = pc.find((p) => p.c.s === "♠" && p.c.r === "Q");
          if (q) return q.x;
          const hearts = pc.filter((p) => p.c.s === "♥");
          return high(hearts.length ? hearts : pc);
        }
        const duck = pc.filter((p) => !winning.includes(p));
        return duck.length ? high(duck) : info.last && !info.best.card.s.includes("♥") ? high(pc) : low(pc);
      }
      if (id === "spades" && info.best.p === (v.seat + 2) % 4) return low(pc);
      if (winning.length) return low(winning);
      return low(pc);
    }
    if (id === "fish") {
      const asks = a.filter((x) => x.type === "ask");
      if (!asks.length) return a[0];
      const held = (r) => count(hand, (c) => c.r === r);
      return asks.slice().sort((x, y) => held(y.rank) - held(x.rank) || (v.counts[y.target] || 0) - (v.counts[x.target] || 0))[0];
    }
    if (id === "cheat") {
      if (v.phase === "challenge") return a.find((x) => x.type === (count(hand, (c) => c.r === v.claimed?.rank) >= 4 ? "challenge" : "accept")) || a[0];
      return plays.find((x) => cardOf(x)?.r === v.claim) || plays.slice().sort((x, y) => count(hand, (c) => c.r === cardOf(x).r) - count(hand, (c) => c.r === cardOf(y).r))[0] || a[0];
    }
    if (id === "president") {
      if (!plays.length) return a[0];
      return plays.slice().sort((x, y) => PRES(cardOf(x)) - PRES(cardOf(y)))[0];
    }
    if (id === "rummy") {
      const meld = a.find((x) => x.type === "meld" || x.type === "layoff");
      if (meld) return meld;
      if (a.some((x) => x.type === "drawDiscard")) {
        const top = v.top?.at(-1);
        const fits = top && hand.filter((c) => c.r === top.r).length >= 2 || top && hand.filter((c) => c.s === top.s && Math.abs(c.v - top.v) <= 2).length >= 2;
        return a.find((x) => x.type === (fits ? "drawDiscard" : "draw")) || a[0];
      }
      const link = (c) => count(hand, (x) => x !== c && (x.r === c.r || (x.s === c.s && Math.abs(x.v - c.v) <= 2)));
      return plays.slice().sort((x, y) => link(cardOf(x)) - link(cardOf(y)) || cardOf(y).v - cardOf(x).v)[0] || a[0];
    }
    if (id === "nine") {
      if (!plays.length) return a[0];
      const opens = (c) => count(hand, (x) => x.s === c.s && x !== c);
      return plays.slice().sort((x, y) => opens(cardOf(y)) - opens(cardOf(x)))[0];
    }
    return a.find((x) => ["play", "attack", "marriage"].includes(x.type)) || a[0];
  }
  // ---------- gentle first hint (no card named) ----------
  function nudge(id, v, a) {
    if (modCoach(id) && modCoach(id).nudge) return modCoach(id).nudge(v, a);
    if (!a) return "Look at the cards on the table and in your hand. Which move brings you closer to winning?";
    if (["blackjack", "ochko"].includes(id)) return "Count your points first. How far are you from 21?";
    if (isDurak(id)) {
      if (a.type === "beat") return "Look for the smallest card that can cover the attack. Keep your stronger symbol for later.";
      if (a.type === "transfer") return "Do you hold a card with the same number as the attack? You can pass the attack on.";
      if (a.type === "take") return "Covering would cost you strong cards. Sometimes taking the cards is cheaper.";
      if (a.type === "pass") return "You do not have to add more cards. Keep your good cards for later.";
      return "Attack with a small card, best one you hold twice.";
    }
    if (isUno(v)) {
      if (a.type === "draw") return "Can any card in your hand match the color, number or picture? If not, draw.";
      return "Look for a card with the same color or number as the table. Keep Wild cards for when nothing else fits.";
    }
    if (id === "eights" || id === "101") return "Match the symbol or the number on the table. Keep your special card for when you are stuck.";
    if (["hearts", "spades", "thousand"].includes(id)) {
      if (v.phase === "bid") return "Count the cards that will surely win, like Aces. Promise about that many.";
      if (v.trick?.length) return "Check the symbol of the first card. You must follow it if you can. Then ask: can you win this set, and do you want to?";
      return "You start this set. Pick a card that is safe to lead.";
    }
    if (id === "fish") return "Ask for a number you already hold several of.";
    if (id === "cheat") return v.phase === "challenge" ? "Count how many of that card you hold yourself. Could Max really have one?" : "Do you have a card that matches the number you must say?";
    if (id === "rummy") return "Look for three cards that belong together: the same number, or three in a row with the same symbol.";
    if (id === "president") return "Play your lowest card that is allowed. Save the 2 for later.";
    if (id === "nine") return "Which card fits next to a card already in a line?";
    return "Look at the cards on the table and in your hand. Which move brings you closer to winning?";
  }
  // ---------- weak move detection (fallback when the post-match analyser is not loaded) ----------
  function judge(id, v, a) {
    if (modCoach(id) && modCoach(id).judge) return modCoach(id).judge(v, a);
    const rec = recommend(id, v);
    if (!rec || !a || same(rec, a)) return null;
    const hand = v.hand || [],
      cardOf = (x) => hand.find((c) => c.id === x.id),
      c = a.id !== undefined ? cardOf(a) : null,
      legal = v.legal || [];
    const out = (tag) => ({ tag, better: rec });
    if (["blackjack", "ochko"].includes(id)) {
      if (a.type === "hit" && v.total >= 17) return out("risky-draw");
      if (a.type === "stand" && v.total <= 11) return out("stand-early");
      return null;
    }
    if (isDurak(id)) {
      const trump = v.trump;
      const beats = legal.filter((x) => x.type === "beat").map(cardOf);
      if (a.type === "beat" && c.s === trump && beats.some((b) => b.s !== trump)) return out("trump-waste");
      if (a.type === "beat" && beats.some((b) => b.s === c.s && b.v < c.v && (c.v - b.v >= 2 || c.s === trump))) return out("defence-cost");
      if (a.type === "take" && beats.some((b) => b.s !== trump && b.v <= 10)) return out("take-or-defend");
      if (a.type === "attack" && !v.pairs?.length) {
        const plain = legal.filter((x) => x.type === "attack").map(cardOf).filter((x) => x.s !== trump);
        if (c.s === trump && plain.length) return out("attack-choice");
        if (c.v >= 10 && plain.some((x) => x.v <= 8)) return out("attack-choice");
      }
      return null;
    }
    if (isUno(v)) {
      const plays = legal.filter((x) => x.type === "play").map((x) => ({ x, c: cardOf(x) }));
      if (a.type === "draw" && plays.length && !v.pen) return out("hand-size");
      if (c && c.c === "wild" && plays.some((p) => p.c.c !== "wild")) return out("trump-waste");
      const next = v.counts?.[(v.seat + (v.dir === -1 ? v.n - 1 : 1)) % v.n] ?? 9;
      if (c && next === 1 && !UNO_ACTION.includes(c.t) && plays.some((p) => UNO_ACTION.includes(p.c.t))) return out("action-timing");
      if (a.color && rec.color && rec.id === a.id && a.color !== rec.color) return out("suit-switch");
      return null;
    }
    if (id === "eights" || id === "101") {
      const wr = id === "eights" ? "8" : "Q";
      const plays = legal.filter((x) => x.type === "play").map(cardOf);
      if (c && c.r === wr && plays.some((p) => p.r !== wr)) return out("trump-waste");
      if (c && c.r === wr && rec.id === a.id && rec.color !== a.color) return out("suit-switch");
      if (id === "101" && c && (v.counts?.[(v.seat + 1) % v.n] ?? 9) === 1 && !["6", "7", "A"].includes(c.r) && plays.some((p) => ["6", "7"].includes(p.r))) return out("action-timing");
      return null;
    }
    if (["hearts", "spades", "thousand"].includes(id)) {
      if (v.phase === "bid" && id === "spades" && Math.abs((a.bid ?? 0) - (rec.bid ?? 0)) >= 3) return out("bid-accuracy");
      const info = trickInfo(id, v);
      if (!c || !info) return null;
      const val = (x) => (id === "thousand" ? K1000[x.r] || 0 : x.v);
      const plays = legal.filter((x) => x.type === "play").map(cardOf);
      const wins = (x) => info.w(x) > info.w(info.best.card);
      if (id === "hearts") {
        const q = plays.find((x) => x.s === "♠" && x.r === "Q");
        if (q && c !== q && info.lead !== "♠" && !plays.some((x) => x.s === info.lead) && !wins(q)) return out("points-dump");
        if (wins(c) && plays.some((x) => !wins(x)) && (info.best.card.s === "♥" || (v.trick || []).some((t) => t.card.s === "♥" || (t.card.s === "♠" && t.card.r === "Q")))) return out("points-dump");
        return null;
      }
      if (id === "spades" && info.best.p === (v.seat + 2) % 4 && wins(c) && plays.some((x) => !wins(x))) return out("partner-overtake");
      if (wins(c) && plays.some((x) => wins(x) && val(x) < val(c) && x.s === c.s)) return out("cheap-win");
      if (!wins(c) && plays.some((x) => !wins(x) && val(x) < val(c)) && val(c) >= (id === "thousand" ? 4 : 9)) return out("high-card-loss");
      return null;
    }
    if (id === "fish" && a.type === "ask") {
      const held = (r) => count(hand, (x) => x.r === r);
      if (held(a.rank) < held(rec.rank)) return out("ask-choice");
      return null;
    }
    if (id === "cheat" && a.type === "accept" && count(hand, (x) => x.r === v.claimed?.rank) >= 4) return out("bluff-call");
    if (id === "rummy") {
      if (a.type === "play" && legal.some((x) => x.type === "meld" || x.type === "layoff")) return out("meld-timing");
      if (a.type === "draw" && rec.type === "drawDiscard") return out("tempo");
      return null;
    }
    if (id === "president" && c && c.r === "2" && hand.length > 2 && legal.some((x) => x.type === "play" && PRES(cardOf(x)) < 6)) return out("hand-size");
    return null;
  }
  root.CUCoachHints = { recommend, nudge, judge, same };
  if (typeof module !== "undefined") module.exports = root.CUCoachHints;
})(typeof window === "undefined" ? globalThis : window);

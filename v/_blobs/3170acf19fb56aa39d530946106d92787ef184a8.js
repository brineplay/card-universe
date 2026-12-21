/* Card Universe 7.0 — daily puzzle positions and their exact solver.
   Shared by the browser (puzzles.html) and the Node tools (dev/puzzles/generate.cjs, verify.cjs).

   Every position is a real PartyEngine state: moves come from PartyEngine.legal() and are played with
   PartyEngine.apply(), so a puzzle follows exactly the same rules as a normal game in the app.

   Puzzle record (puzzle-bank.js, one array of four per day, index = level 0..3):
     { g: 'durak' | 'eights' | 'spades', h: [hands as card codes], tr?: trump suit, at?: Max has attacked
       (durak), top?/act?/st?: discard top, suit to match and stock top-first (eights), br?: spades broken,
       need?: tricks the partnership must take (spades), line: [expected move codes], w: winning first
       moves, n: all first moves }
   Cards are written as two letters: rank (2-9, T, J, Q, K, A) + suit (S H D C).

   The solver is an exact game-tree search with memo over the engine: wins(s) is true when the player
   (seat 0, or seats 0 and 2 in Spades) reaches the goal against every defence. It stops at the first
   winning player move or the first refuting opponent reply, and the memo key treats the same cards in a
   different order on the table as one position. Goals: durak — do not end holding cards (a draw counts);
   eights — empty your hand; spades — the partnership takes at least `need` tricks.
   A node limit guards every search; the generator keeps only positions well below it. */
(function (root) {
  "use strict";
  const E = root.PartyEngine || (typeof require === "function" ? require("./party-engine.js") : null);
  const SUITS = ["♠", "♥", "♦", "♣"],
    LETTER = { S: "♠", H: "♥", D: "♦", C: "♣" },
    BACK = { "♠": "S", "♥": "H", "♦": "D", "♣": "C" },
    RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];

  function card(code) {
    const r = code[0] === "T" ? "10" : code[0],
      s = LETTER[code[1]],
      v = RANKS.indexOf(r);
    if (v < 0 || !s) throw Error("Bad card " + code);
    return { s, r, v, id: SUITS.indexOf(s) * 13 + v };
  }
  const code = (c) => (c.r === "10" ? "T" : c.r) + BACK[c.s];
  const cards = (list) => (Array.isArray(list) ? list : String(list || "").split(" ").filter(Boolean)).map(card);

  // ---------- building engine states from a puzzle ----------
  function template(id, n) {
    return E.create(id, n, 7);
  }
  function build(p) {
    let s;
    if (p.g === "durak") {
      s = template("durak-throw", 2);
      const h = [cards(p.h[0]), cards(p.h[1])],
        used = new Set(h.flat().map((c) => c.id));
      let attack = p.at ? card(p.at) : null;
      if (attack) used.add(attack.id);
      s.h = h;
      s.deck = [];
      s.trump = LETTER[p.tr];
      s.trumpCard = null;
      s.discard = [];
      for (const su of SUITS)
        for (let v = 4; v < 13; v++) if (!used.has(SUITS.indexOf(su) * 13 + v)) s.discard.push({ s: su, r: RANKS[v], v, id: SUITS.indexOf(su) * 13 + v });
      s.passes = 0;
      s.winners = [];
      s.reason = "";
      s.rev = 0;
      s.last = "";
      s.lastPlayer = -1;
      if (attack) {
        s.lead = 1;
        s.defender = 0;
        s.pairs = [{ a: attack, b: null }];
        s.cap = h[0].length;
        s.phase = "defend";
      } else {
        s.lead = 0;
        s.defender = 1;
        s.pairs = [];
        s.cap = h[1].length;
        s.phase = "attack";
      }
      s.actor = 0;
    } else if (p.g === "eights") {
      s = template("eights", 2);
      s.h = [cards(p.h[0]), cards(p.h[1])];
      // p.st lists the stock from the top: the first card is drawn first (the engine draws with pop()).
      s.deck = cards(p.st || []).reverse();
      s.discard = [card(p.top)];
      s.active = LETTER[p.act || p.top[1]];
      s.forced = null;
      s.passes = 0;
      s.actor = 0;
      s.phase = "play";
      s.winners = [];
      s.rev = 0;
      s.last = "";
      s.lastPlayer = -1;
    } else if (p.g === "spades") {
      s = template("spades", 4);
      s.h = p.h.map(cards);
      s.deck = [];
      s.discard = [];
      s.phase = "play";
      s.bids = [0, 0, 0, 0];
      s.points = [0, 0, 0, 0];
      s.trick = [];
      s.lastTrick = undefined;
      s.broken = !!p.br;
      s.actor = 0;
      s.winners = [];
      s.rev = 0;
      s.last = "";
      s.lastPlayer = -1;
    } else throw Error("Unknown puzzle game " + p.g);
    return s;
  }

  // ---------- fast copies (the engine mutates the state it is given) ----------
  function copy(s) {
    const t = Object.assign({}, s);
    t.h = s.h.map((x) => x.slice());
    t.deck = s.deck.slice();
    t.discard = s.discard.slice();
    t.winners = s.winners.slice();
    if (s.pairs) t.pairs = s.pairs.map((x) => ({ a: x.a, b: x.b }));
    if (s.trick) t.trick = s.trick.slice();
    if (s.points) t.points = s.points.slice();
    if (s.bids) t.bids = s.bids.slice();
    return t;
  }
  function play(s, a) {
    const t = copy(s);
    if (!E.apply(t, s.actor, a)) throw Error("Illegal puzzle move " + JSON.stringify(a));
    return t;
  }
  const mine = (p, s) => (p.g === "spades" ? s.actor === 0 || s.actor === 2 : s.actor === 0);
  const team = (s) => (s.points ? s.points[0] + s.points[2] : 0);
  const ids = (h) => h.map((c) => c.id).sort((a, b) => a - b).join(",");

  // Memo key. Durak table cards are kept as a sorted set: their order never changes what can happen next.
  function key(p, s) {
    if (p.g === "durak")
      return (
        ids(s.h[0]) + "/" + ids(s.h[1]) + "/" + s.pairs.map((x) => x.a.id + (x.b ? "." + x.b.id : "")).sort().join(",") +
        "/" + s.phase + s.actor + s.defender + s.lead + s.passes + "/" + s.cap
      );
    if (p.g === "eights")
      return ids(s.h[0]) + "/" + ids(s.h[1]) + "/" + s.deck.length + "/" + s.discard[s.discard.length - 1].id + s.active + "/" + s.forced + "/" + s.passes + s.actor;
    return s.h.map(ids).join("/") + "/" + s.trick.map((x) => x.card.id).join(",") + "/" + s.actor + (s.broken ? 1 : 0) + "/" + team(s);
  }

  // Did the player reach the goal at the end of the game?
  function success(p, s) {
    if (p.g === "durak") return s.winners.includes(0) || s.reason === "draw";
    if (p.g === "eights") return s.h[0].length === 0;
    return team(s) >= p.need;
  }

  // ---------- the solver ----------
  // wins(s): can the player still reach the goal against every defence? Exact, memoised, and it stops
  // looking as soon as the answer is known (one winning move for the player, one refutation for the
  // opponents). Spades keys include the tricks already taken, so a key always has one answer.
  function Solver(p, opt = {}) {
    const memo = new Map();
    let nodes = 0;
    const limit = opt.limit || Infinity;
    function wins(s) {
      if (s.phase === "end") return success(p, s);
      if (p.g === "spades" && team(s) >= p.need) return true;
      const k = key(p, s);
      const known = memo.get(k);
      if (known !== undefined) return known;
      if (++nodes > limit) throw Error("node limit");
      const me = mine(p, s);
      let result = !me;
      for (const a of E.legal(s, s.actor))
        if (wins(play(s, a)) === me) {
          result = me;
          break;
        }
      memo.set(k, result);
      return result;
    }
    // Every legal move with the position after it and whether the player still wins.
    function moves(s) {
      return E.legal(s, s.actor).map((a) => {
        const t = play(s, a);
        return { a, t, win: wins(t) };
      });
    }
    const natural = (s) => naturalMove(p, s);
    // How many of the player's moves still win at the player's next decision (forced replies are skipped).
    function options(t) {
      for (let i = 0; i < 40 && t.phase !== "end"; i++) {
        const list = E.legal(t, t.actor);
        if (mine(p, t) && list.length > 1) return list.filter((a) => wins(play(t, a))).length;
        if (list.length !== 1) return 99;
        t = play(t, list[0]);
      }
      return 0;
    }
    // The opponents' reply: a refutation when there is one (their natural move first), otherwise the
    // reply that leaves the player the fewest good choices; ties go to the natural move, then legal order.
    function reply(s, list = moves(s)) {
      const bot = natural(s),
        pick = (xs) => xs.find((x) => same(x.a, bot)) || xs[0];
      const refute = list.filter((x) => !x.win);
      if (refute.length) return pick(refute);
      let best = Infinity,
        top = [];
      for (const x of list) {
        const n = options(x.t);
        if (n < best) (best = n), (top = [x]);
        else if (n === best) top.push(x);
      }
      return pick(top);
    }
    // Shortest win for the player against the reply() policy, searched by iterative deepening.
    function fastest(s, max = 60) {
      const seen = new Map();
      function within(s, d) {
        if (s.phase === "end" || (p.g === "spades" && team(s) >= p.need)) return wins(s) ? [] : null;
        if (d <= 0 || !wins(s)) return null;
        const k = key(p, s) + "#" + d;
        if (seen.has(k)) return seen.get(k);
        let out = null;
        if (mine(p, s)) {
          for (const x of moves(s)) {
            if (!x.win) continue;
            const rest = within(x.t, d - 1);
            if (rest) {
              out = [{ p: s.actor, a: x.a }, ...rest];
              break;
            }
          }
        } else {
          const x = reply(s),
            rest = within(x.t, d - 1);
          if (rest) out = [{ p: s.actor, a: x.a }, ...rest];
        }
        seen.set(k, out);
        return out;
      }
      for (let d = 1; d <= max; d++) {
        const r = within(s, d);
        if (r) return r;
      }
      return null;
    }
    return {
      wins,
      moves,
      reply,
      natural,
      options,
      fastest,
      get nodes() {
        return nodes;
      },
      get size() {
        return memo.size;
      },
    };
  }

  // The move a typical player would make without thinking ahead (deterministic, simple habits):
  // Durak: cover with the cheapest card, attack with the lowest card, keep the stronger symbol for last.
  // Crazy Eights: play an ordinary card (highest first) and keep 8s; an 8 names the symbol you hold most.
  // Spades: win the trick cheaply when you can and your partner is not already winning, otherwise play low.
  function naturalMove(p, s) {
    const list = E.legal(s, s.actor),
      h = s.h[s.actor],
      c = (a) => h.find((x) => x.id === a.id);
    if (!list.length) return null;
    if (p.g === "durak") {
      const cost = (a) => (c(a).s === s.trump ? 100 : 0) + c(a).v;
      const by = (type) => list.filter((a) => a.type === type).sort((a, b) => cost(a) - cost(b))[0];
      return by("beat") || by("attack") || list[0];
    }
    if (p.g === "eights") {
      const plays = list.filter((a) => a.type === "play");
      const plain = plays.filter((a) => c(a).r !== "8").sort((a, b) => c(b).v - c(a).v || a.id - b.id)[0];
      if (plain) return plain;
      if (plays.length) {
        const count = (su) => h.filter((x) => x.s === su && x.r !== "8").length;
        return plays.slice().sort((a, b) => count(b.color) - count(a.color))[0];
      }
      return list[0];
    }
    const cards = list.filter((a) => a.type === "play").map((a) => ({ a, x: c(a) }));
    const low = (xs) => xs.slice().sort((a, b) => (a.x.s === "♠") - (b.x.s === "♠") || a.x.v - b.x.v)[0];
    if (!s.trick.length) return cards.slice().sort((a, b) => (a.x.s === "♠") - (b.x.s === "♠") || b.x.v - a.x.v)[0].a;
    const lead = s.trick[0].card.s,
      weight = (x) => x.v + (x.s === "♠" ? 100 : x.s === lead ? 50 : 0);
    const top = s.trick.reduce((m, t) => (weight(t.card) > weight(m.card) ? t : m));
    const partnerWins = (top.p + 2) % 4 === s.actor;
    const winners = cards.filter((y) => weight(y.x) > weight(top.card)).sort((a, b) => weight(a.x) - weight(b.x));
    if (!partnerWins && winners.length) return winners[0].a;
    return low(cards).a;
  }

  function same(a, b) {
    if (!a || !b) return false;
    const ka = Object.keys(a).filter((k) => a[k] !== undefined),
      kb = Object.keys(b).filter((k) => b[k] !== undefined);
    return ka.length === kb.length && ka.every((k) => a[k] === b[k]);
  }

  // Compact move codes for the bank: "a:7H" attack, "b:9H@0" beat pair 0, "take", "pass",
  // "p:8S=H" play (with a new suit), "draw".
  function moveCode(s, a) {
    const c = a.id !== undefined ? s.h[s.actor].find((x) => x.id === a.id) : null;
    if (a.type === "attack") return "a:" + code(c);
    if (a.type === "beat") return "b:" + code(c) + "@" + a.pair;
    if (a.type === "play") return "p:" + code(c) + (a.color ? "=" + BACK[a.color] : "");
    return a.type;
  }
  function findMove(s, mc) {
    return E.legal(s, s.actor).find((a) => moveCode(s, a) === mc) || null;
  }

  const api = { E, card, code, cards, build, copy, play, Solver, same, success, team, mine, key, moveCode, findMove, naturalMove, SUITS, LETTER, BACK };
  root.CUPuzzleSolver = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window === "undefined" ? globalThis : window);

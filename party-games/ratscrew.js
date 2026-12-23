/* Card Universe 7.2 — Egyptian Ratscrew, a real-time PartyEngine game module (rules, bots, Coach Max content).
   Loaded after party-engine.js and party-games/bots.js (browser: games-meta.js loader; Node: party-games/index.js).

   Rules (shown in the rules modal from games-meta.js):
   - 2 to 4 players. The 52 cards are dealt face down as evenly as possible; nobody looks at their stack.
   - In turn, each player flips the top card of their stack onto the centre pile.
   - A face card or ace starts a challenge: the next player must flip until they turn up a face card or ace of their
     own (then the challenge passes on), or they run out of chances (J 1, Q 2, K 3, A 4) and the challenger collects
     the pile.
   - Anyone may slap the pile at any time. A slap on a double (the top two cards have the same rank) or a sandwich
     (the top card matches the card two below it) wins the pile. A wrong slap puts the slapper's top card under the
     pile. The first slap the host receives wins; a slap made against a pile that has changed is too late.
   - With no cards left you can still slap a correct pile to get back in. A wrong slap with no cards puts you out.
     The player who ends up with all the cards wins. After 2,000 flips the player with the most cards wins.

   Real time: legal(s,p) lists the moves seat p may make right now: {type:'flip'} for the player whose turn it is,
   {type:'collect'} for a challenger who won, and {type:'slap'} for everyone still in while the pile has cards.
   s.actor is the player who flips (or collects), so turn-based tools (tests, Coach Max, the review) can step it.
   s.react is 'slap' while a correct slap is on the table (party.js times bot reactions with it).

   State: {kind:'ratscrew', n, h (face-down stacks, top = index 0), pile (top = last), challenge {by, left, face},
   collector, phase:'play'|'collect'|'end', actor, out[p], flips, limit, lastSlap, lastWon, stats, salt, ai}. */
(function (root) {
  "use strict";
  const req = (f) => (typeof require === "function" ? require(f) : null);
  const B = root.CUBots || req("./bots.js");
  const ENGINE = () => root.PartyEngine || req("../party-engine.js");

  const CHANCES = { J: 1, Q: 2, K: 3, A: 4 };
  const FLIP_LIMIT = 2000;
  const top = (s, k = 1) => s.pile[s.pile.length - k] || null;

  // Which slap rule the pile shows right now, or '' if a slap would be wrong.
  function slapReason(pile) {
    const L = pile.length;
    if (L < 2) return "";
    if (pile[L - 1].r === pile[L - 2].r) return "double";
    if (L >= 3 && pile[L - 1].r === pile[L - 3].r) return "sandwich";
    return "";
  }
  const hasCards = (s, p) => s.h[p].length > 0;
  function nextWithCards(s, p) {
    for (let i = 1; i <= s.n; i++) {
      const q = (p + i) % s.n;
      if (hasCards(s, q) && !s.out[q]) return q;
    }
    return -1;
  }
  const canSlap = (s, p) => s.phase !== "end" && s.pile.length > 0 && !s.out[p];

  function finish(s, winners, reason) {
    s.phase = "end";
    s.winners = winners;
    s.reason = reason || "";
    s.actor = -1;
    s.collector = -1;
    s.react = "";
  }
  // Bots that are not flipping "notice" a slappable pile before they slap it: salt:seat -> pile revision.
  const seen = new Map();
  function create(n, H) {
    const deck = H.deck52();
    const salt = Math.floor(H.rand() * 4294967296) >>> 0;
    // a replay of the same seed must not inherit what a bot "noticed" in an earlier run
    for (let p = 0; p < n; p++) seen.delete(salt + ":" + p);
    const h = Array.from({ length: n }, () => []);
    for (let i = 0; deck.length; i = (i + 1) % n) h[i].push(deck.pop());
    return {
      kind: "ratscrew",
      n,
      h,
      deck: [],
      discard: [],
      pile: [],
      actor: 0,
      phase: "play",
      challenge: null,
      collector: -1,
      out: Array(n).fill(false),
      flips: 0,
      limit: FLIP_LIMIT,
      lastSlap: null,
      lastWon: null,
      react: "",
      salt,
      winners: [],
      reason: "",
      stats: { slaps: Array(n).fill(0), misses: Array(n).fill(0), piles: Array(n).fill(0), challenges: Array(n).fill(0), comeback: Array(n).fill(0) },
    };
  }
  function legal(s, p) {
    if (s.phase === "end") return [];
    const a = [];
    if (s.phase === "play" && s.actor === p && hasCards(s, p)) a.push({ type: "flip" });
    if (s.phase === "collect" && s.collector === p) a.push({ type: "collect" });
    if (canSlap(s, p)) a.push({ type: "slap" });
    return a;
  }
  function actionError(s, p, a) {
    if (!a) return "Unknown move.";
    if (s.phase === "end") return "The match is over.";
    if (a.type === "flip") return s.phase === "play" && s.actor === p && hasCards(s, p) ? "" : "It is not your turn to flip.";
    if (a.type === "collect") return s.phase === "collect" && s.collector === p ? "" : "This pile is not yours to collect.";
    if (a.type === "slap") return canSlap(s, p) ? "" : "You cannot slap now.";
    return "Unknown move.";
  }
  function checkEnd(s) {
    const holders = s.h.map((h, i) => (h.length && !s.out[i] ? i : -1)).filter((i) => i >= 0);
    if (!s.pile.length && holders.length === 1) {
      finish(s, [holders[0]], "all");
      return true;
    }
    if (s.flips >= s.limit && s.phase === "play") {
      const m = Math.max(...s.h.map((h) => h.length));
      finish(s, s.h.map((h, i) => (h.length === m ? i : -1)).filter((i) => i >= 0), "limit");
      return true;
    }
    return false;
  }
  function givePile(s, p) {
    const was = s.h[p].length;
    s.h[p].push(...s.pile);
    s.lastWon = { p, count: s.pile.length, rev: s.rev };
    if (!was) s.stats.comeback[p]++;
    s.stats.piles[p]++;
    s.pile = [];
    s.challenge = null;
    s.collector = -1;
    s.phase = "play";
    s.actor = p;
    checkEnd(s);
  }
  // The pile waits for player c to collect it (others may still slap it first). An out player cannot collect: the
  // next player still in does.
  function toCollect(s, c) {
    if (c >= 0 && s.out[c]) c = nextWithCards(s, c);
    if (c < 0) {
      const m = Math.max(...s.h.map((h) => h.length));
      finish(s, s.h.map((h, i) => (h.length === m && !s.out[i] ? i : -1)).filter((i) => i >= 0), "all");
      return;
    }
    s.phase = "collect";
    s.collector = c;
    s.actor = c;
  }
  function passTurn(s, p) {
    const q = nextWithCards(s, p);
    if (q < 0 || q === p) {
      // nobody else can flip: the challenger, or else the player who flipped last, takes the pile
      if (s.pile.length) toCollect(s, s.challenge ? s.challenge.by : p);
      else if (q === p) s.actor = p;
      else checkEnd(s);
    } else s.actor = q;
  }
  function apply(s, p, a) {
    if (a.type === "slap") {
      const why = slapReason(s.pile);
      if (why) {
        s.stats.slaps[p]++;
        s.lastSlap = { p, ok: true, why, count: s.pile.length, rev: s.rev };
        givePile(s, p);
      } else {
        s.stats.misses[p]++;
        if (hasCards(s, p)) {
          const c = s.h[p].shift();
          s.pile.unshift(c);
          s.lastSlap = { p, ok: false, burn: c, rev: s.rev };
        } else {
          s.out[p] = true;
          s.lastSlap = { p, ok: false, out: true, rev: s.rev };
        }
        if (s.phase === "play" && s.actor === p && !hasCards(s, p)) passTurn(s, p);
        if (s.phase === "collect" && s.out[s.collector]) toCollect(s, s.collector);
        if (s.phase !== "end") checkEnd(s);
      }
    } else if (a.type === "collect") {
      if (s.challenge) s.stats.challenges[p]++;
      givePile(s, p);
    } else {
      const c = s.h[p].shift();
      s.pile.push(c);
      s.flips++;
      if (CHANCES[c.r]) {
        s.challenge = { by: p, left: CHANCES[c.r], face: c.r };
        const q = nextWithCards(s, p);
        if (q < 0 || q === p) toCollect(s, p);
        else s.actor = q;
      } else if (s.challenge) {
        s.challenge.left--;
        if (s.challenge.left <= 0) toCollect(s, s.challenge.by);
        else if (!hasCards(s, p)) {
          // ran out while answering: the next player with cards answers with the chances left
          const q = nextWithCards(s, p);
          if (q < 0 || q === s.challenge.by) toCollect(s, s.challenge.by);
          else s.actor = q;
        }
      } else passTurn(s, p);
      if (s.phase === "play") checkEnd(s);
    }
    s.react = s.phase !== "end" && slapReason(s.pile) ? "slap" : "";
  }
  // A flip or a collect made a moment before someone else's move is still the same choice, so it stands
  // if it is still legal. A slap is about the pile the player saw: once the pile changed it is too late.
  function stale(s, p, a) {
    if (!a || a.type === "slap") return false;
    return legal(s, p).some((x) => x.type === a.type);
  }
  function view(s, p) {
    return {
      hand: [],
      pile: s.pile.slice(-4),
      pileCount: s.pile.length,
      challenge: s.challenge ? { ...s.challenge } : null,
      collector: s.collector,
      out: s.out.slice(),
      flips: s.flips,
      limit: s.limit,
      lastSlap: s.lastSlap ? { ...s.lastSlap } : null,
      lastWon: s.lastWon ? { ...s.lastWon } : null,
      stats: JSON.parse(JSON.stringify(s.stats)),
      me: p,
    };
  }

  /* ---------- bots ----------
     A bot is asked again and again while the game runs (party.js re-arms it after every answer, at its reaction
     time). It slaps a correct pile unless it "misses" it; whether it misses is fixed per pile (a hash of the match
     salt, the pile revision and the seat), so asking twice gives the same answer. A bot that is not flipping first
     notices the pile (one reaction time), then slaps (another): humans get a fair window. Now and then a bot slaps a
     pile that only looks right (two neighbouring ranks), and pays a card. */
  const LEVEL = {
    casual: { miss: 0.34, wrong: 0.06 },
    normal: { miss: 0.13, wrong: 0.025 },
    expert: { miss: 0.03, wrong: 0.006 },
    rollout: { miss: 0, wrong: 0 },
  };
  function roll(s, p, salt) {
    const r = B.rng(((s.salt >>> 0) ^ Math.imul(s.rev + 1, 2654435761) ^ Math.imul(p + 1, 40503) ^ Math.imul(salt, 97)) >>> 0);
    r();
    return r();
  }
  const RV = { A: 14, K: 13, Q: 12, J: 11, 10: 10, 9: 9, 8: 8, 7: 7, 6: 6, 5: 5, 4: 4, 3: 3, 2: 2 };
  function looksRight(pile) {
    const L = pile.length;
    if (L < 2) return false;
    const a = RV[pile[L - 1].r],
      b = RV[pile[L - 2].r],
      c = L >= 3 ? RV[pile[L - 3].r] : 99;
    return Math.abs(a - b) === 1 || Math.abs(a - c) === 1;
  }
  function bot(s, p, legal) {
    const cfg = B.config(s, p),
      lv = LEVEL[cfg.level] || LEVEL.normal;
    const has = (t) => legal.some((a) => a.type === t);
    const mine = s.actor === p;
    // Bold players slap more readily (fewer misses, more wrong slaps); cautious ones the other way round.
    const risk = cfg.risk || 0;
    const miss = Math.max(0, Math.min(0.9, lv.miss * (1 - 0.35 * risk))),
      wrong = Math.max(0, lv.wrong * (1 + 0.8 * risk));
    if (has("slap") && slapReason(s.pile)) {
      if (cfg.level === "rollout" || roll(s, p, 1) >= miss) {
        if (mine || cfg.level === "rollout") return { type: "slap" };
        const key = s.salt + ":" + p;
        if (seen.get(key) === s.rev) {
          seen.delete(key);
          return { type: "slap" };
        }
        if (seen.size > 256) seen.clear(); // old matches; a cleared entry only costs one more look
        seen.set(key, s.rev);
        return null;
      }
    }
    if (has("collect")) return { type: "collect" };
    if (has("flip")) return { type: "flip" };
    if (has("slap") && !mine && looksRight(s.pile) && roll(s, p, 2) < wrong) return { type: "slap" };
    return null;
  }

  /* ---------- Coach Max ---------- */
  const SU = ["♠", "♥", "♦", "♣"],
    R = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
  const CODE = (x) => {
    const r = x.slice(0, -1),
      s = x.slice(-1);
    return { r, s };
  };
  // A seeded practice position (returns its builder). spec: {seed, n, pile:[codes], mine:n, opp:n|[n..], actor, challenge:{by, face, left}}
  function position(spec = {}) {
    return () => build(spec);
  }
  function build(spec) {
    const n = spec.n || 2;
    const E = ENGINE();
    const s = E.create("ratscrew", n, spec.seed || 1);
    const all = [...s.h.flat()];
    const take = (q) => {
      const i = all.findIndex((c) => c.r === q.r && c.s === q.s);
      if (i < 0) throw Error("card unavailable " + JSON.stringify(q));
      return all.splice(i, 1)[0];
    };
    s.pile = (spec.pile || []).map((x) => take(CODE(x)));
    const counts = [spec.mine === undefined ? 10 : spec.mine, ...[].concat(spec.opp === undefined ? 10 : spec.opp)];
    while (counts.length < n) counts.push(counts[counts.length - 1]);
    const rest = all;
    s.h = Array.from({ length: n }, () => []);
    for (let p = 0; p < n; p++) for (let k = 0; k < counts[p] && rest.length; k++) s.h[p].push(rest.shift());
    // the cards left over sit at the bottom of the pile, face down for the lesson
    s.pile.unshift(...rest.splice(0));
    s.actor = spec.actor === undefined ? 0 : spec.actor;
    s.challenge = spec.challenge ? { ...spec.challenge } : null;
    s.phase = spec.collect ? "collect" : "play";
    s.collector = spec.collect ? s.actor : -1;
    s.react = slapReason(s.pile) ? "slap" : "";
    s.handOnly = true;
    return s;
  }
  function recommendView(v) {
    const L = (v && v.legal) || [];
    if (!L.length) return null;
    if (L.some((a) => a.type === "slap") && slapReason(v.pile || [])) return { type: "slap" };
    return L.find((a) => a.type === "collect") || L.find((a) => a.type === "flip") || null;
  }
  function why(v, a) {
    const r = slapReason(v.pile || []);
    if (a && a.type === "slap" && r === "double") return "The top two cards have the same number. That is a double! Slap first, and the whole pile is yours.";
    if (a && a.type === "slap" && r === "sandwich") return "The top card has the same number as the card two below it. That is a sandwich! Slap first, and the pile is yours.";
    if (a && a.type === "collect") return "Your special card worked, so the pile is yours. Take it before anyone slaps it.";
    if (a && a.type === "flip" && v.challenge && v.actor === v.me) return "You must answer the special card. Turn over up to " + v.challenge.left + " more cards and hope for a J, Q, K or A.";
    if (a && a.type === "flip") return "There is nothing to slap. Turn over your top card and watch the pile.";
    return "Watch the top three cards. Anyone can slap a double or a sandwich.";
  }
  function nudge(v) {
    if (slapReason(v.pile || [])) return "Look at the top cards of the pile. Is there a pair, right on top or with one card between?";
    if (v.phase === "collect" && v.collector === v.me) return "Your special card worked. What do you do with the pile?";
    return "No pair on the pile. What happens if you slap now?";
  }
  function judge(v, a) {
    const best = recommendView(v);
    if (!best || !a) return { good: true };
    if (a.type === best.type) return { good: true, text: why(v, a) };
    if (a.type === "slap" && !slapReason(v.pile || [])) return { good: false, text: "There is no double or sandwich, so slapping is wrong. Your top card goes under the pile." };
    return { good: false, text: why(v, best) };
  }
  const TOPICS = [
    "Win all 52 cards.\nYou each have a face-down stack. Take turns: turn over your top card and put it on the middle pile.",
    "J, Q, K and A are special cards.\nWhen someone plays one, the next player must play a J, Q, K or A too. They get 4 tries after an Ace, 3 after a King, 2 after a Queen and 1 after a Jack.\nIf they do not find one, the player who played the special card takes the whole pile.",
    "Two cards with the same number on top make a double, like 7 and 7.\nA sandwich is two cards with the same number and one card between them, like 5, 10, 5.\nWhen you see a double or a sandwich, slap the pile fast! The first player to slap wins the whole pile.",
    "Only slap when you really see a double or a sandwich. A wrong slap costs you a card.\nIf you run out of cards, you are still in the game. Slap a right pile and you get cards again.",
  ];
  const GOAL = "Win all the cards. Take turns putting your top card on the pile, and slap the pile when you see a pair.";
  const EXAMPLES = {
    2: [
      { label: "A double: slap!", cards: ["7♣", "7♥"] },
      { label: "A sandwich: slap!", cards: ["5♠", "10♦", "5♥"] },
      { label: "No pair: do not slap", cards: ["3♠", "6♣", "8♦"] },
    ],
  };
  function lessons(K) {
    const { q, option } = K;
    return [
      q(
        "A double!",
        "The other player just put 7♥ on 7♣. Do you turn over your next card, or slap the pile?",
        "Two 7s on top make a double. The first player to slap wins the whole pile, even when it is not their turn.",
        position({ seed: 11, pile: ["4♦", "9♠", "7♣", "7♥"], mine: 14, opp: 20 }),
        [option("Turn over your card", "flip"), option("Slap the pile", "slap")],
        1,
      ),
      q(
        "A sandwich",
        "The pile shows 5♠, then 10♦, then 5♥ on top. Turn over a card, or slap?",
        "Two 5s with one card between them make a sandwich. It wins the pile, just like a double.",
        position({ seed: 12, pile: ["8♣", "5♠", "10♦", "5♥"], mine: 15, opp: 18 }),
        [option("Slap the pile", "slap"), option("Turn over your card", "flip")],
        0,
      ),
      q(
        "Nothing to slap",
        "The top cards are 6♣ and 8♦, with 3♠ below. It is your turn. Turn over a card, or slap?",
        "There is no pair on top, so slapping is wrong and costs you a card. Turn over your top card.",
        position({ seed: 13, pile: ["3♠", "6♣", "8♦"], mine: 16, opp: 16 }),
        [option("Slap the pile", "slap"), option("Turn over your card", "flip")],
        1,
      ),
      q(
        "Answer the King",
        "The other player played a King. You get 3 tries to turn over a J, Q, K or A. What now?",
        "A King gives you 3 tries. If you turn over a J, Q, K or A, now the other player must answer you. If not, the other player takes the pile.",
        position({ seed: 14, pile: ["2♣", "9♦", "K♠"], mine: 12, opp: 18, challenge: { by: 1, face: "K", left: 3 } }),
        [option("Turn over your card", "flip"), option("Slap the pile", "slap")],
        0,
      ),
      q(
        "Your special card worked",
        "You played a Queen, and the other player turned over 4♦ and 9♣. The pile is yours. What do you do?",
        "Take the pile now. Until you do, anyone who sees a double or a sandwich can still slap it away from you.",
        position({ seed: 15, pile: ["6♥", "Q♦", "4♦", "9♣"], mine: 12, opp: 14, collect: true, challenge: { by: 0, face: "Q", left: 0 } }),
        [option("Take the whole pile", "collect"), option("Slap the pile", "slap")],
        0,
      ),
      q(
        "Slap back in",
        "You have no cards left, but the pile shows J♥ on J♠. Can you still win it?",
        "Yes! With no cards you are still in the game, as long as you can slap a right pile. A double wins you the whole pile and puts you back in the game.",
        position({ seed: 16, pile: ["2♦", "J♠", "J♥"], mine: 0, opp: 30, actor: 1 }),
        [option("Slap the pile", "slap"), option("Wait", "wait")],
        0,
      ),
    ].map((x) => Object.assign(x, { tag: "slap-timing" }));
  }
  function drills(K) {
    const { option } = K;
    return [
      {
        id: "dr-st-rat1",
        tag: "slap-timing",
        game: "ratscrew",
        ask: "You have only 6 cards left, and it is your turn. The pile has 20 cards and shows 9♠ on 9♦. Turn over a card, or slap?",
        explain: "A double wins all 20 cards. If you turn over a card first, the double is covered and the chance is gone.",
        build: position({ seed: 21, pile: ["4♣", "J♦", "6♠", "2♥", "9♦", "9♠"], mine: 6, opp: 26 }),
        options: [option("Turn over your card", "flip"), option("Slap the pile", "slap")],
        good: 1,
        check: "rollout",
      },
      {
        id: "dr-st-rat2",
        tag: "slap-timing",
        game: "ratscrew",
        ask: "The pile shows 3♥, then K♣, then 3♦ on top. It is your turn. Turn over a card, or slap?",
        explain: "Two 3s with one card between them make a sandwich. Slap it, and the pile is yours.",
        build: position({ seed: 22, pile: ["7♣", "3♥", "K♣", "3♦"], mine: 8, opp: 24 }),
        options: [option("Slap the pile", "slap"), option("Turn over your card", "flip")],
        good: 0,
        check: "rollout",
      },
    ];
  }
  // Review: rollouts stop after 30 more flips and compare the share of the cards.
  const analyzer = {
    labels: {},
    memory: false,
    public: ["pile"],
    maxSamples: 8,
    scrub(s) {
      s.ai = Array.from({ length: s.n }, () => ({ level: "rollout" }));
      s.limit = Math.min(s.limit || FLIP_LIMIT, (s.flips || 0) + 30);
    },
    score(s, seat) {
      if (s.phase === "end" && s.reason === "all") return s.winners.includes(seat) ? 1 : 0;
      const mine = s.h[seat].length + (s.collector === seat ? s.pile.length : 0);
      return Math.max(0, Math.min(1, mine / 52));
    },
    tag() {
      return "slap-timing";
    },
  };
  function practiceBoard(v, node, K) {
    const m = K.el("div", "coach-metrics");
    K.pill(m, "Your cards: " + v.counts[v.seat]);
    K.pill(m, "Pile: " + v.pileCount);
    if (v.challenge) K.pill(m, "Tries left: " + v.challenge.left);
    node.append(m);
    K.row(node, "Top of the pile", (v.pile || []).slice(-3));
  }
  function actionLabel(a) {
    if (!a) return "";
    return { flip: "Turn over your card", slap: "Slap the pile", collect: "Take the whole pile", wait: "Wait" }[a.type] || a.type;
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
    id: "ratscrew",
    name: "Egyptian Ratscrew",
    nameRu: "Египетская война",
    realtime: true,
    compatible: (n) => n >= 2 && n <= 4,
    create,
    legal,
    apply,
    view,
    bot,
    stale,
    coach,
    analyzer,
    lib: { CHANCES, FLIP_LIMIT, slapReason, looksRight, actionError, nextWithCards, recommendView, position, LEVEL, top, SU, R },
  };
  root.CURatscrew = mod;
  if (root.CUCoachAnalyzer && root.CUCoachAnalyzer.register) root.CUCoachAnalyzer.register("ratscrew", analyzer);
  const E = ENGINE();
  if (E && E.register && !(E.module && E.module("ratscrew"))) E.register(mod);
  if (typeof module !== "undefined" && module.exports) module.exports = mod;
})(typeof window === "undefined" ? globalThis : window);

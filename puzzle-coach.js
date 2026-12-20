/* Card Universe 7.0 — Coach Max for daily puzzles: goals, hints, move descriptions and explanations.
   Every sentence is built from the position and the solver's proof, so it is always true for the puzzle.
   English is the key; tr(pattern, ...args) translates the pattern and fills {0}, {1}… with already
   translated pieces (card names come from CUCoachBeginner and the language packs). Works in Node too. */
(function (root) {
  "use strict";
  const S = root.CUPuzzleSolver || (typeof require === "function" ? require("./puzzle-solver.js") : null);
  const B = root.CUCoachBeginner || (typeof require === "function" ? require("./coach-beginner.js") : null);
  const t = (x) => (root.CardLocales && root.CardLocales.t ? root.CardLocales.t(x) : x);
  // Fill {0}, {1}… and plural forms {0|one:# card|other:# cards} (the same syntax as the language packs).
  function plural(n) {
    try {
      const lang = (root.CardLocales && root.CardLocales.get && root.CardLocales.get()) || "en";
      return new Intl.PluralRules(lang).select(n);
    } catch (_) {
      return n === 1 ? "one" : "other";
    }
  }
  const tr = (key, ...args) =>
    String(t(key)).replace(/\{(\d+)(?:\|([^}]*))?\}/g, (_, i, forms) => {
      const a = args[+i] === undefined ? "" : args[+i];
      if (!forms) return a;
      const map = {};
      for (const f of forms.split("|")) {
        const j = f.indexOf(":");
        if (j > 0) map[f.slice(0, j)] = f.slice(j + 1);
      }
      return (map[plural(Number(a))] ?? map.other ?? "").replace(/#/g, a);
    });
  const RANK = { A: "Ace", K: "King", Q: "Queen", J: "Jack" };
  const SUIT = { "♠": "spades", "♥": "hearts", "♦": "diamonds", "♣": "clubs" };
  // "Queen of hearts (♥)" in the player's language.
  const cardName = (c) => (c ? tr("{0} of {1} ({2})", t(RANK[c.r] || c.r), t(SUIT[c.s]), c.s) : "");
  const suitName = (s) => t(SUIT[s]) + " (" + s + ")";
  const short = (c) => (c ? c.r + c.s : "");
  const findCard = (s, id) => s.h.flat().find((c) => c.id === id) || null;

  // ---------- names ----------
  const LEVELS = ["beginner", "intermediate", "advanced", "expert"];
  const LEVEL_NAMES = ["Beginner", "Intermediate", "Advanced", "Expert"];
  const GAME_NAMES = { durak: "Durak", eights: "Crazy Eights", spades: "Spades" };
  function seat(p, i) {
    if (p.g !== "spades") return i === 0 ? t("You") : "Max";
    return [t("You"), t("Left opponent"), t("Your partner"), t("Right opponent")][i];
  }

  // ---------- goal and rules ----------
  function goal(p) {
    if (p.g === "durak")
      return {
        title: t("Win from here"),
        text: t("Get rid of all your cards. Whoever is left holding cards at the end loses."),
      };
    if (p.g === "eights")
      return { title: t("Go out first"), text: t("Play all your cards before Max plays all of his.") };
    const k = p.h[0].split(" ").length;
    return {
      title: tr("Take {0} of the last {1} tricks", p.need, k),
      text: t("You play your own cards and your partner’s cards. A trick is one card from each player; the highest card of the first card’s symbol wins it, unless someone plays a spade (♠)."),
    };
  }
  function rules(p, s) {
    const out = [];
    if (p.g === "durak") {
      out.push(tr("Stronger symbol (trump): {0}", suitName(s.trump)));
      out.push(t("No cards left to draw"));
      out.push(t("All cards are face up"));
    } else if (p.g === "eights") {
      out.push(t("Match the symbol or the number"));
      out.push(t("An 8 can be played on anything"));
      out.push(s.deck.length ? tr("Draw pile: {0} cards, shown in order", s.deck.length) : t("No cards left to draw"));
    } else {
      out.push(t("Follow the first card’s symbol if you can"));
      out.push(t("Spades (♠) beat other symbols"));
      if (!s.broken) out.push(t("Spades cannot be led until one has been played"));
    }
    return out;
  }

  // ---------- describing moves ----------
  // What happened (third person for opponents, "You" for the player).
  function describe(p, s, a, after) {
    const me = s.actor === 0,
      c = a.id !== undefined ? findCard(s, a.id) : null,
      name = cardName(c);
    if (p.g === "durak") {
      if (a.type === "attack") {
        if (s.phase === "pickup") return me ? tr("You add {0} to the cards Max must pick up.", name) : tr("Max adds {0} to the cards you must pick up.", name);
        if (s.pairs.length) return me ? tr("You add {0} to the attack.", name) : tr("Max adds {0} to the attack.", name);
        return me ? tr("You attack with {0}.", name) : tr("Max attacks with {0}.", name);
      }
      if (a.type === "beat") {
        const x = cardName(s.pairs[a.pair].a);
        return me ? tr("You cover {0} with {1}.", x, name) : tr("Max covers {0} with {1}.", x, name);
      }
      if (a.type === "take") return me ? t("You pick up the cards from the table.") : t("Max picks up the cards from the table.");
      if (a.type === "pass") {
        if (s.phase === "pickup") return me ? t("You stop adding cards.") : t("Max stops adding cards.");
        return me ? t("You end the attack. The covered cards leave the table.") : t("Max ends the attack. The covered cards leave the table.");
      }
    }
    if (p.g === "eights") {
      if (a.type === "play")
        return a.color
          ? me
            ? tr("You play {0} and choose {1}.", name, suitName(a.color))
            : tr("Max plays {0} and chooses {1}.", name, suitName(a.color))
          : me
            ? tr("You play {0}.", name)
            : tr("Max plays {0}.", name);
      if (a.type === "draw") {
        if (s.deck.length) {
          const d = cardName(s.deck[s.deck.length - 1]);
          return me ? tr("You draw {0}.", d) : tr("Max draws {0}.", d);
        }
        return me ? t("You cannot play and there is nothing to draw, so you pass.") : t("Max cannot play and there is nothing to draw, so he passes.");
      }
      if (a.type === "pass") return me ? t("You keep the card you drew.") : t("Max keeps the card he drew.");
    }
    if (p.g === "spades" && a.type === "play") {
      const line = [t("You play {0}."), t("The left opponent plays {0}."), t("Your partner plays {0}."), t("The right opponent plays {0}.")][s.actor].replace("{0}", name);
      if (after && s.trick.length === 3) {
        const w = [0, 1, 2, 3].find((i) => after.points[i] > s.points[i]);
        return line + " " + [t("You win the trick."), t("The left opponent wins the trick."), t("Your partner wins the trick."), t("The right opponent wins the trick.")][w];
      }
      return line;
    }
    return t("Max makes a move.");
  }
  // The move as an instruction ("Attack with …").
  function instruct(p, s, a) {
    const c = a.id !== undefined ? findCard(s, a.id) : null,
      name = cardName(c);
    if (p.g === "durak") {
      if (a.type === "attack") return s.phase === "pickup" ? tr("Give Max {0} as well", name) : s.pairs.length ? tr("Add {0} to the attack", name) : tr("Attack with {0}", name);
      if (a.type === "beat") return tr("Cover {0} with {1}", cardName(s.pairs[a.pair].a), name);
      if (a.type === "take") return t("Pick up the cards");
      if (a.type === "pass") return s.phase === "pickup" ? t("Stop adding cards") : t("End the attack");
    }
    if (p.g === "eights") {
      if (a.type === "play") return a.color ? tr("Play {0} and choose {1}", name, suitName(a.color)) : tr("Play {0}", name);
      if (a.type === "draw") return s.deck.length ? t("Draw a card") : t("Pass");
      if (a.type === "pass") return t("Keep the card you drew");
    }
    if (p.g === "spades") return s.actor === 2 ? tr("Play {0} from your partner’s hand", name) : tr("Play {0}", name);
    return t("Make a move");
  }

  // ---------- key ideas ----------
  const canBeat = (s, x, cards) => cards.filter((c) => (c.s === x.s && c.v > x.v) || (c.s === s.trump && x.s !== s.trump));
  // Facts about a winning move: [{idea (general hint), fact (concrete reason)}], most specific first.
  function themes(p, s, a) {
    const out = [],
      h = s.h[s.actor],
      c = a.id !== undefined ? h.find((x) => x.id === a.id) : null;
    if (p.g === "durak") {
      const opp = s.h[1 - s.actor];
      if (a.type === "attack" && s.phase !== "pickup") {
        const answers = canBeat(s, c, opp);
        if (!answers.length) out.push({ id: "unbeatable", idea: t("Find an attack that Max cannot cover."), fact: tr("Max has no card that can cover {0}.", cardName(c)) });
        else if (answers.every((x) => x.s === s.trump) && c.s !== s.trump)
          out.push({ id: "trumpOnly", idea: t("Make Max use up his cards of the stronger symbol."), fact: tr("Max can only cover {0} with a card of the stronger symbol.", cardName(c)) });
        if (h.some((x) => x.id !== c.id && x.r === c.r))
          out.push({ id: "pair", idea: t("Cards with the same number or letter can go into the same attack."), fact: tr("You hold another {0}, so you can add it to this attack.", t(RANK[c.r] || c.r)) });
      }
      if (a.type === "attack" && s.phase === "pickup")
        out.push({ id: "throw", idea: t("When Max picks up, you can give him more cards with matching numbers."), fact: tr("Max is picking up anyway, so {0} goes to him and leaves your hand.", cardName(c)) });
      if (a.type === "pass" && s.phase === "pickup")
        out.push({ id: "keep", idea: t("When Max picks up, think about which cards you want to keep."), fact: t("Keep your remaining cards: giving them to Max now would help him later.") });
      if (a.type === "beat") {
        const x = s.pairs[a.pair].a,
          others = canBeat(s, x, h);
        if (c.s !== s.trump && others.some((y) => y.s === s.trump))
          out.push({ id: "saveTrump", idea: t("Keep your cards of the stronger symbol for later."), fact: t("You cover with an ordinary card and keep your stronger cards for later.") });
        const t2 = S.play(s, a),
          ranks = new Set(t2.pairs.flatMap((y) => (y.b ? [y.a.r, y.b.r] : [y.a.r]))),
          attacker = t2.h[t2.lead];
        if (t2.phase !== "end" && !attacker.some((y) => ranks.has(y.r)))
          out.push({ id: "noAdd", idea: t("Cover in a way that leaves Max nothing to add."), fact: t("After this, Max has no card with a matching number or letter to add.") });
      }
      if (a.type === "take") out.push({ id: "take", idea: t("Picking up the cards can be the winning move."), fact: t("Picking up is right here: covering now would leave you without good answers later.") });
      if (a.type === "pass" && s.phase !== "pickup")
        out.push({ id: "stop", idea: t("You do not have to add every card you can."), fact: t("End the attack now and keep your other cards for later.") });
      out.push({ id: "order", idea: t("The order of your attacks matters. Think a few moves ahead."), fact: "" });
      return out;
    }
    if (p.g === "eights") {
      const opp = s.h[1];
      const lacks = (su) => !opp.some((x) => x.s === su && x.r !== "8");
      if (a.type === "play" && c.r === "8") {
        if (lacks(a.color))
          out.push({
            id: "eightSwitch",
            idea: t("An 8 can switch to a symbol Max does not have."),
            fact: opp.some((x) => x.r === "8") ? tr("Apart from his 8, Max has no {0}.", suitName(a.color)) : tr("Max has no {0}.", suitName(a.color)),
          });
      } else if (a.type === "play") {
        const top = s.discard[s.discard.length - 1];
        if (h.some((x) => x.r === "8" && x.id !== c.id))
          out.push({ id: "saveEight", idea: t("Save your 8 for when you really need it."), fact: t("You keep your 8 for later: it can be played on any card.") });
        if (c.s !== s.active && c.r === top.r && lacks(c.s))
          out.push({ id: "switch", idea: t("A card with the same number can change the symbol."), fact: tr("Max has no {0}, so he cannot follow with that symbol.", suitName(c.s)) });
        else if (lacks(c.s)) out.push({ id: "lacks", idea: t("Look for a symbol Max does not have."), fact: tr("Max has no {0}, so he cannot follow with that symbol.", suitName(c.s)) });
      }
      if (a.type === "draw" && s.deck.length)
        out.push({ id: "draw", idea: t("Look at the next card in the draw pile."), fact: tr("The next card to draw is {0}.", cardName(s.deck[s.deck.length - 1])) });
      if (a.type === "pass") out.push({ id: "keepDrawn", idea: t("You do not have to play the card you drew."), fact: t("Keeping the card you drew is better here.") });
      out.push({ id: "order", idea: t("Plan the order of your cards so that your last card can always be played."), fact: "" });
      return out;
    }
    // Spades
    const all = s.h.flat();
    if (a.type === "play") {
      const lead = s.trick.length ? s.trick[0].card.s : null;
      const weight = (x) => x.v + (x.s === "♠" ? 100 : x.s === lead ? 50 : 0);
      const top = s.trick.length ? s.trick.reduce((m, y) => (weight(y.card) > weight(m.card) ? y : m)) : null;
      const highest = !all.some((x) => x.s === c.s && x.v > c.v) && !(s.trick.some((y) => y.card.s === c.s && y.card.v > c.v));
      if (lead && c.s === "♠" && lead !== "♠")
        out.push({ id: "ruff", idea: t("When you have no cards of the first symbol, a spade (♠) can win the trick."), fact: tr("You have no {0}, so you can play a spade, and spades beat other symbols.", suitName(lead)) });
      if (top && (top.p + 2) % 4 === s.actor && weight(c) < weight(top.card))
        out.push({ id: "partner", idea: t("Do not waste a high card when your partner is already winning."), fact: t("Your partner is already winning this trick, so you save your high cards.") });
      else if (top && weight(c) < weight(top.card) && h.some((x) => weight(x) > weight(top.card)))
        out.push({ id: "duck", idea: t("Sometimes it is better to let a trick go and win later."), fact: t("You could win this trick, but your high card is worth more later.") });
      if (highest) out.push({ id: "cash", idea: t("Count the high cards that are left in each symbol."), fact: tr("{0} is the highest {1} card still in play.", cardName(c), t(SUIT[c.s])) });
      if (!s.trick.length) out.push({ id: "lead", idea: t("Think about which hand should start the next trick."), fact: "" });
    }
    out.push({ id: "order", idea: t("Count the high cards that are left in each symbol."), fact: "" });
    return out;
  }

  // ---------- hints ----------
  // The winning move Max suggests: the puzzle's own line when the player is still on it.
  function bestMove(p, s, sol, expected) {
    const list = sol.moves(s),
      good = list.filter((x) => x.win);
    if (expected) {
      const x = good.find((y) => S.same(y.a, expected));
      if (x) return x;
    }
    const nat = S.naturalMove(p, s);
    return good.find((x) => S.same(x.a, nat)) || good[0] || null;
  }
  function hints(p, s, sol, expected) {
    const best = bestMove(p, s, sol, expected);
    if (!best) return [];
    const th = themes(p, s, best.a)[0];
    const look =
      p.g === "durak"
        ? tr("Look at Max’s cards. Which of your cards can he cover, and does he still have cards of the stronger symbol ({0})?", s.trump)
        : p.g === "eights"
          ? s.deck.length
            ? t("Look at which symbols Max is missing, and check the next cards in the draw pile.")
            : t("Look at which symbols Max is missing. Which of your cards can he not answer?")
          : t("Look at all four hands. Who can still win a trick in each symbol, and who has run out of a symbol?");
    return [look, th.idea, tr("Max suggests: {0}.", instruct(p, s, best.a))];
  }

  // ---------- explanations ----------
  function outcomeLost(p) {
    if (p.g === "durak") return t("From here Max can always leave you holding cards.");
    if (p.g === "eights") return t("From here Max can always play all his cards before you.");
    return tr("From here your team can no longer take {0} tricks.", p.need);
  }
  // The opponents' best play after a mistake, described move by move. The player's own moves in between
  // are the natural ones (in a lost position every move loses). Spades: until the trick is decided.
  function refutation(p, s, sol, max) {
    const out = [];
    for (let i = 0; i < 8 && s.phase !== "end"; i++) {
      if (p.g !== "spades" && out.length >= max) break;
      const a = S.mine(p, s) ? S.naturalMove(p, s) : sol.reply(s).a,
        n = S.play(s, a);
      out.push(describe(p, s, a, n));
      const closed = p.g === "spades" && s.trick.length === 3;
      s = n;
      if (closed) break;
    }
    return out;
  }
  // Why a losing move fails: the opponents' refutation and what it leads to.
  function failure(p, s, a, sol) {
    const t1 = S.play(s, a);
    return {
      title: tr("“{0}” lets the opponents escape.", instruct(p, s, a)),
      steps: refutation(p, t1, sol, 4),
      end: outcomeLost(p),
    };
  }
  // One step of the solution, with the reason for the player's moves.
  function step(p, s, a, sol) {
    const after = S.play(s, a),
      text = describe(p, s, a, after);
    if (!S.mine(p, s)) return { who: s.actor, text, why: "" };
    const list = sol.moves(s),
      good = list.filter((x) => x.win);
    if (list.length === 1) return { who: s.actor, text, why: t("This is the only possible move.") };
    if (good.length === list.length) return { who: s.actor, text, why: t("Any move works here.") };
    const facts = themes(p, s, a).filter((x) => x.fact),
      nat = S.naturalMove(p, s),
      bad = list.find((x) => !x.win && S.same(x.a, nat)) || list.find((x) => !x.win);
    const why = [];
    if (facts.length) why.push(facts[0].fact);
    if (bad) {
      why.push(tr("Careful: “{0}” would lose.", instruct(p, s, bad.a)));
      const then = refutation(p, bad.t, sol, 2);
      if (then.length) why.push(tr("Then: {0}", then.join(" ")));
    }
    return { who: s.actor, text, why: why.join(" "), key: true };
  }
  function solution(p, sol) {
    let s = S.build(p);
    const out = [];
    for (const mc of p.line) {
      const a = S.findMove(s, mc);
      if (!a) throw Error("Bad line move " + mc);
      out.push(step(p, s, a, sol));
      s = S.play(s, a);
    }
    out.push({ who: -1, text: finale(p, s), why: "" });
    return out;
  }
  function finale(p, s) {
    if (p.g === "durak") return s.reason === "draw" ? t("You both run out of cards at the same time, so nobody loses. Puzzle solved!") : t("Max is left holding cards. You win!");
    if (p.g === "eights") return t("You played all your cards first. You win!");
    const k = p.h[0].split(" ").length;
    return tr("Your team took {0} of the {1} tricks. Goal reached!", S.team(s), k);
  }

  const api = { LEVELS, LEVEL_NAMES, GAME_NAMES, tr, t, cardName, suitName, short, seat, goal, rules, describe, instruct, themes, hints, bestMove, failure, refutation, step, solution, finale, outcomeLost };
  root.CUPuzzleCoach = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window === "undefined" ? globalThis : window);

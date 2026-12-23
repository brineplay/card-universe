/* Coach Max 2.0: targeted practice drills ("Practice plan from Max").
   Every drill is a real PartyEngine position built with CUCoachLessons.rig() plus a few extra placements,
   in the same {title, ask, explain, build, options, good} format as the lessons, and trains one CUMastery tag.
   dev/coach-drills-verify.cjs checks every drill with the engine: the answer is legal, every option exists,
   and the answer does at least as well as every other legal choice (exact search to the end of the deal on
   small positions, otherwise many seeded playouts with the cards Max cannot see shuffled).
   Data-driven: a new game only needs drills (and, optionally, a family entry) added here. */
(function (root) {
  "use strict";
  const E = root.PartyEngine,
    L = root.CUCoachLessons;
  if (!E || !L) return;
  const { C, U, rig } = L,
    SU = ["♠", "♥", "♦", "♣"];
  const is = (c, q) => Object.entries(q).every(([k, v]) => c[k] === v);
  // Games without their own drills borrow examples from a game with the same basic rules.
  const FAMILY = {
    "durak-combined": "durak-transfer",
    mercy: "classic", flip: "classic", wild: "classic", attack: "classic", flex: "classic", go: "classic",
    junior: "classic", party: "classic", teams: "classic", chaos: "classic",
  };
  // Simple, step-by-step re-explanations per skill, used after a wrong answer.
  const STEPS = {
    "trump-waste": "Your strongest cards are like a spare key. Use an ordinary card when it works, and keep the strong card for an emergency.",
    "partner-overtake": "Your partner is already winning this set of cards. Play a small card and let your partner win it.",
    "high-card-loss": "You cannot win this set of cards. So give away your smallest card and keep the big one for later.",
    "cheap-win": "Several of your cards can win here. Win with the smallest one and keep the biggest for later.",
    "points-dump": "Penalty cards hurt the player who wins them. Give yours away when someone else is sure to win.",
    "suit-switch": "When you choose the next color or symbol, pick the one you hold most of.",
    "action-timing": "Special cards are strongest when an opponent is about to win. Use them to slow that player down.",
    "hand-size": "Get rid of the cards that are hard to play later. Keep the cards that fit with each other.",
    "risky-draw": "Add up your points first. With a high total, one more card will often take you over 21.",
    "stand-early": "Add up your points first. With a low total, no card can take you over 21, so take one.",
    "defence-cost": "Cover an attack with the smallest card that can beat it. Save big cards and the stronger symbol for later.",
    "take-or-defend": "Ask yourself: what does it cost to cover these cards? If it costs your best cards, taking them can be cheaper.",
    "attack-choice": "Attack with your smallest cards, and with numbers you hold twice so you can add the second one.",
    "card-memory": "Think about the cards that have already been played. They cannot be in anyone's hand any more.",
    "ask-choice": "Ask for the number you hold most of. One more card can complete a group of four.",
    "bluff-call": "Count the cards you hold yourself. If the other player's claim is impossible, check it.",
    "meld-timing": "Put down a finished group as soon as you have it. Cards left in your hand only slow you down.",
    "bid-accuracy": "Count the cards that will surely win, like Aces and high cards of the stronger symbol. Promise about that many.",
    "tempo": "Choose the move that brings you closer to winning right now, not just a safe one.",
    "reveal-cards": "Look for a move that turns over a face-down card. Make that move before you turn a new card from the pile.",
    "foundation-timing": "Aces and twos can always go home. Other cards can go home once no card still needs them in the columns.",
    "pot-odds": "Compare what you must add with what you can win. A weak hand that rarely wins is not worth the chips.",
    "value-bet": "When your hand is very strong, add chips. A bigger pot means a bigger win.",
    "draw-choice": "Keep the cards that already work together, like pairs. Swap the single cards that do not help.",
    deadwood: "Add up the cards that are not in a group. Throw away the one worth the most points. Never break up a group you already finished.",
    "knock-timing": "Pretend you throw one card away, then add up your loose cards. 10 or less: knock now! 0: that is gin, which is even better.",
    "crib-discard": "Count what your four kept cards are worth together: 15s, pairs and runs. Then think: whose crib gets the other two?",
    pegging: "Add your card to the count. 15 or 31 gets 2 points, and so does a pair with the last card. Try not to leave the count at 5 or 21.",
    "speed-chains": "Before you play, look one card ahead: pick the play that lets another card from your hand follow.",
    // Canasta and Egyptian Ratscrew (7.2)
    "pile-control": "Take a big pile when its top card fits your cards. Do not throw away cards that fit the other player's melds.",
    "slap-timing": "Look at the top three cards. Two of a kind on top, or with one card between them: slap! Anything else: keep your hands still.",
  };
  // ---------- building positions ----------
  // spec: { opp: {seat: [cards]}, oppCount: n | {seat:n}, trick: [[seat, card]...], played: [cards],
  //         deck: n (cards left in the draw pile), deckCards: [exact draw pile], deckTop: [first draw, ...],
  //         melds: [{p, cards}], set(s) }
  function arrange(s, spec = {}) {
    let pool = [...s.h.slice(1).flat(), ...s.deck];
    const keepTrump = s.kind === "durak" && s.trumpCard && spec.deck !== 0 ? s.trumpCard : null;
    if (keepTrump) pool = pool.filter((c) => c.id !== keepTrump.id);
    const pick = (q) => {
      const i = pool.findIndex((c) => is(c, q));
      if (i < 0) throw Error("Drill card unavailable: " + s.id + " " + JSON.stringify(q));
      return pool.splice(i, 1)[0];
    };
    const seats = Array.from({ length: s.n - 1 }, (_, i) => i + 1);
    const fixed = Object.fromEntries(seats.map((p) => [p, (spec.opp?.[p] || []).map(pick)]));
    const trick = (spec.trick || []).map(([p, q]) => ({ p, card: pick(q) }));
    const played = (spec.played || []).map(pick);
    const melds = (spec.melds || []).map((m) => ({ p: m.p, cards: m.cards.map(pick) }));
    const top = (spec.deckTop || []).map(pick);
    for (const p of seats) {
      const want = typeof spec.oppCount === "object" ? spec.oppCount[p] : spec.oppCount;
      const n = want ?? (spec.opp?.[p] ? fixed[p].length : s.h[p].length);
      while (fixed[p].length < n && pool.length) fixed[p].push(pool.shift());
      s.h[p] = fixed[p];
    }
    let deck = pool;
    // deckCards: exactly these cards stay in the draw pile; everything else is left out of the example.
    if (spec.deckCards) deck = spec.deckCards.map(pick);
    else if (spec.deck !== undefined) {
      const out = deck.slice(0, Math.max(0, deck.length - spec.deck));
      deck = deck.slice(out.length);
      // Cards taken out of the example: in trick games they count as played earlier; games that reshuffle
      // their pile of played cards simply leave them out, so the example has no hidden draws.
      if (s.kind === "durak") s.discard.unshift(...out);
      else if (s.kind !== "uno" && !["eights", "101", "rummy", "fish", "president", "nine", "cheat"].includes(s.id)) played.push(...out);
    }
    s.deck = [...(keepTrump ? [keepTrump] : []), ...deck, ...top.reverse()];
    if (played.length) s.discard.unshift(...played);
    if (trick.length) s.trick = trick;
    if (melds.length) s.melds = melds;
    if (spec.set) spec.set(s);
    return s;
  }
  const build = (game, opt, spec) => () => arrange(rig(game, opt), spec);
  const opt = (label, type, card = null, extra = {}) => ({ label, type, card, ...extra });
  const play = (c, extra = {}) => opt(c.t !== undefined ? unoLabel(c) : c.r + c.s, "play", c, extra);
  const beat = (c) => opt(c.r + c.s, "beat", c, { pair: 0 });
  const attack = (c) => opt(c.r + c.s, "attack", c);
  const uno = (c, t) => U(c, t);
  const unoPlay = (c, extra = {}) => opt(unoLabel(c), "play", c, { color: null, target: null, ...extra });
  function unoLabel(c) {
    const names = { skip: "Skip", reverse: "Reverse", d2: "+2", d4: "+4", wild: "Wild" };
    const col = c.c === "wild" ? "Wild" : c.c[0].toUpperCase() + c.c.slice(1);
    return c.c === "wild" ? (c.t === "wild" ? "Wild" : "Wild " + (names[c.t] || c.t)) : col + " " + (names[c.t] || c.t);
  }
  const drills = [];
  // check: "exact" = full search of the rest of the deal (small positions, everything known to the engine);
  // "rollout" = seeded playouts with hidden cards shuffled; known: cards Max is known to hold.
  function add(id, tag, game, ask, explain, make, options, good, check = "rollout", extra = {}) {
    drills.push({ id, tag, game, ask, explain, build: make, options, good, check, ...extra });
  }

  // ===== Saving your strongest cards (trump-waste) =====
  add("dr-tw-durak1", "trump-waste", "durak-throw",
    "No cards are left to draw. Max attacks with 7♣. Spades (♠) are the stronger symbol. Cover the attack without spending your spade.",
    "9♣ is a higher club, so it beats 7♣. Keep 6♠: Max has no spades, so it will beat anything later.",
    build("durak-throw", { hand: [C(9, "♣"), C(6, "♠"), C("K", "♥")], attack: C(7, "♣"), trump: "♠" }, { opp: { 1: [C(8, "♥"), C("A", "♥"), C(10, "♣")] }, deck: 0 }),
    [beat(C(9, "♣")), beat(C(6, "♠"))], 0, "exact");
  add("dr-tw-durak2", "trump-waste", "durak-transfer",
    "No cards are left to draw. Max attacks with J♦. Hearts (♥) are the stronger symbol. Which card covers J♦ and keeps your hearts?",
    "Q♦ is one step higher than J♦, with the same symbol. Your hearts stay in your hand for harder attacks.",
    build("durak-transfer", { hand: [C("Q", "♦"), C(7, "♥"), C("A", "♥")], attack: C("J", "♦"), trump: "♥" }, { opp: { 1: [C(6, "♥"), C("J", "♣"), C(7, "♣")] }, deck: 0 }),
    [beat(C(7, "♥")), beat(C("Q", "♦")), beat(C("A", "♥"))], 1, "exact");
  add("dr-tw-uno1", "trump-waste", "classic",
    "The card on the table is red 5. You hold red 9, a Wild card and blue 2. Which card should you play now?",
    "Red 9 matches the red color. Keep the Wild card for a turn when nothing else fits.",
    build("classic", { hand: [uno("red", 9), uno("wild", "wild"), uno("blue", 2)], top: uno("red", 5) }),
    [unoPlay(uno("wild", "wild"), { color: "red" }), unoPlay(uno("red", 9)), unoPlay(uno("blue", 2))], 1);
  add("dr-tw-eights1", "trump-waste", "eights",
    "The card on the table is 7♥. You hold 9♥, 8♣ and K♠. Which card should you play?",
    "9♥ matches the hearts. The 8 can change the symbol at any time, so keep it for when you are stuck.",
    build("eights", { hand: [C(9, "♥"), C(8, "♣"), C("K", "♠")], top: C(7, "♥") }),
    [play(C(8, "♣"), { color: "♥" }), play(C(9, "♥"), { color: null })], 1);
  add("dr-tw-101", "trump-waste", "101",
    "The card on the table is 10♣. You hold J♣, Q♥ and 8♦. Which card should you play?",
    "J♣ matches the clubs. A Queen can change the symbol, so save it for a turn when nothing else fits.",
    build("101", { hand: [C("J", "♣"), C("Q", "♥"), C(8, "♦")], top: C(10, "♣") }),
    [play(C("Q", "♥"), { color: "♣" }), play(C("J", "♣"), { color: "♣" })], 1);

  // ===== Helping your partner (partner-overtake), Spades: your partner sits opposite (seat 3 of 4) =====
  add("dr-po-spades1", "partner-overtake", "spades",
    "Your partner started with K♥ and the next player added 7♥. You hold A♥ and 4♥. Which heart should you play?",
    "Your partner's K♥ is already winning. Play 4♥ and keep A♥ to win a later set of cards.",
    build("spades", { hand: [C("A", "♥"), C(4, "♥"), C(9, "♣")] }, {
      trick: [[2, C("K", "♥")], [3, C(7, "♥")]],
      opp: { 1: [C(2, "♥"), C(5, "♥"), C(3, "♣")], 2: [C(6, "♣"), C(7, "♣")], 3: [C(8, "♥"), C(2, "♣")] },
      deck: 0, set: (s) => { s.broken = true; } }),
    [play(C("A", "♥")), play(C(4, "♥"))], 1, "exact");
  add("dr-po-spades2", "partner-overtake", "spades",
    "Your partner started with A♦. You have no diamonds, only 5♠ and 3♣. What should you play?",
    "A♦ already wins unless someone uses a spade. Play 3♣ and save your spade for later.",
    build("spades", { hand: [C(5, "♠"), C(3, "♣")] }, {
      trick: [[2, C("A", "♦")], [3, C(4, "♦")]],
      opp: { 1: [C(9, "♦"), C(6, "♦")], 2: [C(2, "♦")], 3: [C(9, "♣")] },
      deck: 0, set: (s) => { s.broken = true; } }),
    [play(C(5, "♠")), play(C(3, "♣"))], 1, "exact");

  // ===== Losing high cards (high-card-loss) =====
  add("dr-hc-spades1", "high-card-loss", "spades",
    "Max started with A♣. You must play a club: K♣ or 4♣. Which one?",
    "A♣ beats every other club, so this set is lost anyway. Play 4♣; your K♣ can win later, once the Ace is gone.",
    build("spades", { hand: [C("K", "♣"), C(4, "♣"), C(7, "♦")] }, {
      trick: [[1, C("A", "♣")], [2, C(5, "♣")], [3, C(9, "♣")]],
      opp: { 1: [C(2, "♣"), C(8, "♦")], 2: [C(3, "♦"), C(6, "♣")], 3: [C(10, "♦"), C(7, "♣")] },
      deck: 0, set: (s) => { s.broken = true; } }),
    [play(C("K", "♣")), play(C(4, "♣"))], 1, "exact");
  add("dr-hc-thousand1", "high-card-loss", "thousand",
    "Max started with A♠. You must play a spade: 10♠ or 9♠. Which one?",
    "Max's Ace wins this set. The 10 is worth 10 points and the 9 is worth nothing, so give away 9♠.",
    build("thousand", { hand: [C(10, "♠"), C(9, "♠"), C("K", "♦")] }, {
      trick: [[1, C("A", "♠")], [2, C("J", "♠")]],
      opp: { 1: [C(10, "♦"), C(9, "♦")], 2: [C("A", "♦"), C("Q", "♦")] },
      deck: 0 }),
    [play(C(10, "♠")), play(C(9, "♠"))], 1, "exact");
  add("dr-hc-thousand2", "high-card-loss", "thousand",
    "Max started with A♥ and the other player added 9♥. You hold 10♥ and J♥. Which heart should you play?",
    "You cannot beat the Ace. J♥ costs you only 2 points instead of 10.",
    build("thousand", { hand: [C(10, "♥"), C("J", "♥"), C("A", "♣")] }, {
      trick: [[1, C("A", "♥")], [2, C(9, "♥")]],
      opp: { 1: [C("K", "♣"), C(9, "♣")], 2: [C("Q", "♣"), C(10, "♣")] },
      deck: 0 }),
    [play(C(10, "♥")), play(C("J", "♥"))], 1, "exact");

  // ===== Winning cheaply (cheap-win) =====
  add("dr-cw-spades1", "cheap-win", "spades",
    "You play last. The highest heart so far is J♥. You hold Q♥ and A♥. Which one wins the set and keeps more power?",
    "Q♥ already beats J♥. Keep A♥: it can win another set later.",
    build("spades", { hand: [C("Q", "♥"), C("A", "♥"), C(6, "♣")] }, {
      trick: [[1, C(9, "♥")], [2, C(3, "♥")], [3, C("J", "♥")]],
      opp: { 1: [C("K", "♥"), C(2, "♣")], 2: [C(4, "♣"), C(5, "♣")], 3: [C(10, "♥"), C(7, "♣")] },
      deck: 0, set: (s) => { s.broken = true; } }),
    [play(C("A", "♥")), play(C("Q", "♥"))], 1, "exact");
  add("dr-cw-thousand1", "cheap-win", "thousand",
    "You play last. Max started with Q♦ and the other player added 9♦. You hold A♦ and K♦. Which card wins more cheaply?",
    "K♦ already beats Q♦. Keep A♦: it can still beat the 10♦ later.",
    build("thousand", { hand: [C("A", "♦"), C("K", "♦"), C(9, "♠")] }, {
      trick: [[1, C("Q", "♦")], [2, C(9, "♦")]],
      opp: { 1: [C(10, "♦"), C("A", "♠")], 2: [C("J", "♦"), C("J", "♠")] },
      deck: 0 }),
    [play(C("A", "♦")), play(C("K", "♦"))], 1, "exact");
  add("dr-cw-durak1", "cheap-win", "durak-throw",
    "No cards are left to draw. Max attacks with 10♣. Diamonds (♦) are the stronger symbol. You hold J♣, A♣ and 7♦. Which card should cover?",
    "J♣ is the smallest club that beats 10♣. Keep A♣ for Max's K♣, and your diamond for later.",
    build("durak-throw", { hand: [C("J", "♣"), C("A", "♣"), C(7, "♦")], attack: C(10, "♣"), trump: "♦" }, { opp: { 1: [C(9, "♦"), C("K", "♣"), C(8, "♣")] }, deck: 0 }),
    [beat(C("A", "♣")), beat(C("J", "♣")), beat(C(7, "♦"))], 1, "exact");

  // ===== Avoiding penalty cards (points-dump), Hearts =====
  add("dr-pd-hearts1", "points-dump", "hearts",
    "Max started with K♦. You have no diamonds. You hold Q♠, A♣ and K♣. What should you play?",
    "You cannot follow diamonds, so you may play any card. Give away the Queen of spades (13 points) now, while Max's K♦ wins this set.",
    build("hearts", { hand: [C("Q", "♠"), C("A", "♣"), C("K", "♣")] }, {
      trick: [[1, C("K", "♦")], [2, C(5, "♦")], [3, C(9, "♦")]],
      opp: { 1: [C(2, "♦"), C(3, "♣")], 2: [C(6, "♦"), C(5, "♣")], 3: [C(8, "♦"), C(9, "♣")] },
      played: [C(2, "♣")], deck: 0 }),
    [play(C("Q", "♠")), play(C("A", "♣"))], 0, "exact");
  add("dr-pd-hearts2", "points-dump", "hearts",
    "Max started with 10♣. You have no clubs. You hold A♥ and 2♦. What should you play?",
    "A♥ is a penalty card that could win a set for you later. Give it away now, while Max's 10♣ wins this set.",
    build("hearts", { hand: [C("A", "♥"), C(2, "♦")] }, {
      trick: [[1, C(10, "♣")], [2, C(4, "♣")], [3, C(6, "♣")]],
      opp: { 1: [C(3, "♥")], 2: [C(5, "♥")], 3: [C(7, "♥")] },
      played: [C(2, "♣")], deck: 0, set: (s) => { s.broken = true; } }),
    [play(C(2, "♦")), play(C("A", "♥"))], 1, "exact");
  add("dr-pd-hearts3", "points-dump", "hearts",
    "Max started with K♠. You hold Q♠ and 5♠. Which spade should you play?",
    "K♠ is higher than your Queen. Put Q♠ under it now, so the 13 points go to someone else.",
    build("hearts", { hand: [C("Q", "♠"), C(5, "♠"), C(3, "♦")] }, {
      trick: [[1, C("K", "♠")], [2, C(2, "♠")], [3, C(7, "♠")]],
      opp: { 1: [C(4, "♠"), C(6, "♦")], 2: [C(8, "♦"), C(3, "♠")], 3: [C(9, "♦"), C(10, "♦")] },
      played: [C(2, "♣")], deck: 0 }),
    [play(C(5, "♠")), play(C("Q", "♠"))], 1, "exact");

  // ===== Changing the suit at the right time (suit-switch) =====
  add("dr-ss-eights1", "suit-switch", "eights",
    "No cards are left to draw. The card on the table is 5♣ and you have no clubs. You will play your 8. Which symbol should you choose?",
    "You hold two diamonds, so choose diamonds. Then you have more cards that fit next time.",
    build("eights", { hand: [C(8, "♠"), C("K", "♦"), C(4, "♦"), C(9, "♥")], top: C(5, "♣") }, { opp: { 1: [C("Q", "♥"), C(7, "♥"), C(2, "♣")] }, deck: 0 }),
    [play(C(8, "♠"), { color: "♥" }), play(C(8, "♠"), { color: "♦" }), play(C(8, "♠"), { color: "♣" })], 1, "exact");
  add("dr-ss-uno1", "suit-switch", "classic",
    "The color on the table is green and you have no green cards. You play your Wild card. Which color should you choose?",
    "You hold three blue cards, so choose blue. Your next turns become easier.",
    build("classic", { hand: [uno("wild", "wild"), uno("blue", 2), uno("blue", 5), uno("blue", 8), uno("red", 9)], top: uno("green", 7) }),
    [unoPlay(uno("wild", "wild"), { color: "blue" }), unoPlay(uno("wild", "wild"), { color: "yellow" }), unoPlay(uno("wild", "wild"), { color: "green" })], 0);
  add("dr-ss-101", "suit-switch", "101",
    "No cards are left to draw. The card on the table is 6♦ and you have no diamonds. Play your Queen and choose a symbol.",
    "You hold two hearts, so choose hearts. Max has no hearts and must pass.",
    build("101", { hand: [C("Q", "♠"), C(9, "♥"), C(10, "♥"), C(7, "♣")], top: C(6, "♦") }, { opp: { 1: [C(8, "♣"), C(9, "♣"), C("K", "♠")] }, deck: 0 }),
    [play(C("Q", "♠"), { color: "♠" }), play(C("Q", "♠"), { color: "♥" }), play(C("Q", "♠"), { color: "♣" })], 1, "exact");

  // ===== Timing action cards (action-timing) =====
  add("dr-at-uno1", "action-timing", "classic",
    "Max has only one card left. The table shows red 6. You hold red 3, red +2 and blue 5. Which card should you play?",
    "Red +2 makes Max pick up two cards and miss a turn, so Max cannot win right away.",
    build("classic", { hand: [uno("red", 3), uno("red", "d2"), uno("blue", 5)], top: uno("red", 6), opponentCount: 1 }),
    [unoPlay(uno("red", 3)), unoPlay(uno("red", "d2"))], 1);
  add("dr-at-uno2", "action-timing", "classic",
    "Max has one card left. The table shows blue 8. You hold blue Skip and blue 4. Which card should you play?",
    "The Skip makes Max miss a turn, and you get another go. Max cannot play his last card.",
    build("classic", { hand: [uno("blue", "skip"), uno("blue", 4), uno("yellow", 1)], top: uno("blue", 8), opponentCount: 1 }),
    [unoPlay(uno("blue", 4)), unoPlay(uno("blue", "skip"))], 1);
  add("dr-at-101", "action-timing", "101",
    "Max has one card left. The table shows K♥. You hold 9♥ and 7♥. Which card should you play?",
    "In 101 a 7 makes the next player pick up two cards and miss a turn. That stops Max from finishing.",
    build("101", { hand: [C(9, "♥"), C(7, "♥"), C(10, "♣")], top: C("K", "♥"), opponentCount: 1 }),
    [play(C(9, "♥"), { color: "♥" }), play(C(7, "♥"), { color: "♥" })], 1);

  // ===== Emptying your hand (hand-size) =====
  add("dr-hs-president1", "hand-size", "president",
    "You start a new round. You hold 3♣, 9♦ and 2♠. Which card should you play first?",
    "The 3 is the lowest card and the hardest to get rid of later. Play it now and keep your 2, the highest card, to win back the lead.",
    build("president", { hand: [C(3, "♣"), C(9, "♦"), C(2, "♠")] }, { opp: { 1: [C(5, "♥"), C(10, "♣"), C("K", "♦")], 2: [C(4, "♠"), C(8, "♥"), C("A", "♣")] }, deck: 0 }),
    [play(C(2, "♠")), play(C(9, "♦")), play(C(3, "♣"))], 2, "exact");
  add("dr-hs-rummy1", "hand-size", "rummy",
    "You have already drawn. You hold 5♦, 6♦, K♠ and 9♣. Which card should you put down to end your turn?",
    "5♦ and 6♦ belong together and can become a row of three. K♠ fits nothing, so let it go.",
    build("rummy", { hand: [C(5, "♦"), C(6, "♦"), C("K", "♠"), C(9, "♣")], top: C(2, "♥"), drawn: true, opponentCount: 4 }),
    [play(C(6, "♦")), play(C("K", "♠")), play(C(5, "♦"))], 1);
  add("dr-hs-uno1", "hand-size", "classic",
    "The table shows yellow 3. You hold yellow 7 and a Wild card. You may also draw. What should you do?",
    "Play yellow 7. Drawing a card makes your hand bigger and gives Max time.",
    build("classic", { hand: [uno("yellow", 7), uno("wild", "wild"), uno("green", 1)], top: uno("yellow", 3) }),
    [opt("Draw a card", "draw"), unoPlay(uno("yellow", 7))], 1);

  // ===== Drawing too much (risky-draw) =====
  add("dr-rd-blackjack1", "risky-draw", "blackjack",
    "You have 10♠ and 8♥, that is 18 points. Should you take another card?",
    "Most cards would take you over 21. Keep your 18.",
    build("blackjack", { hand: [C(10, "♠"), C(8, "♥")], opponentCount: 2 }),
    [opt("Hit", "hit"), opt("Stand", "stand")], 1);
  add("dr-rd-ochko1", "risky-draw", "ochko",
    "You have 10♠ and 9♦, that is 19 points. Should you take another card?",
    "Only a Jack (2) can keep you at 21 or less. Stop now and keep 19.",
    build("ochko", { hand: [C(10, "♠"), C(9, "♦")], opponentCount: 2 }),
    [opt("Hit", "hit"), opt("Stand", "stand")], 1);
  add("dr-rd-blackjack2", "risky-draw", "blackjack",
    "You have K♣, 3♦ and 5♠, that is 18 points. Should you take another card?",
    "Only an Ace, 2 or 3 keeps you at 21 or less. Keep your 18.",
    build("blackjack", { hand: [C("K", "♣"), C(3, "♦"), C(5, "♠")], opponentCount: 2 }),
    [opt("Hit", "hit"), opt("Stand", "stand")], 1);

  // ===== Stopping too early (stand-early) =====
  add("dr-se-blackjack1", "stand-early", "blackjack",
    "You have 6♣ and 5♥, that is 11 points. Should you take another card?",
    "With 11 points, no card can take you over 21. Take one more.",
    build("blackjack", { hand: [C(6, "♣"), C(5, "♥")], opponentCount: 2 }),
    [opt("Hit", "hit"), opt("Stand", "stand")], 0);
  add("dr-se-ochko1", "stand-early", "ochko",
    "You have 7♠ and J♥. In this game a Jack is 2, so you have 9 points. Should you take another card?",
    "The highest card is an Ace (11), so you would have 20 at most. Taking a card is safe.",
    build("ochko", { hand: [C(7, "♠"), C("J", "♥")], opponentCount: 2 }),
    [opt("Hit", "hit"), opt("Stand", "stand")], 0);

  // ===== Defending efficiently (defence-cost), Durak =====
  add("dr-dc-durak1", "defence-cost", "durak-throw",
    "No cards are left to draw. Max attacks with 6♦. Spades (♠) are the stronger symbol. You hold 7♦, K♦ and 9♠. Which card should cover?",
    "7♦ is the smallest card that beats 6♦. Keep K♦ to beat Max's Q♦ later, and keep your spade.",
    build("durak-throw", { hand: [C(7, "♦"), C("K", "♦"), C(9, "♠")], attack: C(6, "♦"), trump: "♠" }, { opp: { 1: [C("A", "♠"), C("Q", "♦"), C("K", "♣")] }, deck: 0 }),
    [beat(C("K", "♦")), beat(C(9, "♠")), beat(C(7, "♦"))], 2, "exact");
  add("dr-dc-durak2", "defence-cost", "durak-transfer",
    "No cards are left to draw. Max attacks with 9♥. Clubs (♣) are the stronger symbol and you have no higher hearts. Which club should cover?",
    "Both clubs beat 9♥. Use 6♣, the smaller one. Your A♣ can still beat Max's K♣ later.",
    build("durak-transfer", { hand: [C(6, "♣"), C("A", "♣"), C(7, "♥")], attack: C(9, "♥"), trump: "♣" }, { opp: { 1: [C("K", "♣"), C(10, "♥"), C(8, "♦")] }, deck: 0 }),
    [beat(C("A", "♣")), beat(C(6, "♣"))], 1, "exact");
  add("dr-dc-durak3", "defence-cost", "durak-transfer",
    "No cards are left to draw. Max attacks with 8♠. Spades (♠) are the stronger symbol here. You hold 10♠, A♠ and Q♥. Which card should cover?",
    "Only a higher spade can beat a spade. 10♠ does the job and keeps your Ace.",
    build("durak-transfer", { hand: [C(10, "♠"), C("A", "♠"), C("Q", "♥")], attack: C(8, "♠"), trump: "♠" }, { opp: { 1: [C("J", "♠"), C("K", "♥"), C(9, "♦")] }, deck: 0 }),
    [beat(C("A", "♠")), beat(C(10, "♠"))], 1, "exact");
  add("dr-dc-durak4", "defence-cost", "durak-throw",
    "No cards are left to draw. Max attacks with J♥. Diamonds (♦) are the stronger symbol. You hold Q♥, A♥ and 6♦. Which card should cover?",
    "Q♥ is just high enough. Keep A♥ to beat Max's K♥ later, and keep your diamond.",
    build("durak-throw", { hand: [C("Q", "♥"), C("A", "♥"), C(6, "♦")], attack: C("J", "♥"), trump: "♦" }, { opp: { 1: [C(8, "♦"), C(8, "♣"), C("K", "♥")] }, deck: 0 }),
    [beat(C("A", "♥")), beat(C(6, "♦")), beat(C("Q", "♥"))], 2, "exact");

  // ===== When to take the cards (take-or-defend) =====
  add("dr-td-durak1", "take-or-defend", "durak-throw",
    "There are no cards left to draw. Max attacks with 10♥. Your only card is J♥. Cover or take?",
    "Cover with J♥. Then you have no cards left and you are out of the game safely.",
    build("durak-throw", { hand: [C("J", "♥")], attack: C(10, "♥"), trump: "♠" }, { oppCount: 3, deck: 0 }),
    [beat(C("J", "♥")), opt("Take the cards", "take")], 0, "exact");
  add("dr-td-durak2", "take-or-defend", "durak-throw",
    "No cards are left to draw. Max attacks with 6♥. You can only beat it with A♠, your strongest card (spades are stronger). What should you do?",
    "Taking one small 6♥ is cheap. If you spend A♠ now, Max's K♠ becomes the strongest card left.",
    build("durak-throw", { hand: [C("A", "♠"), C(7, "♣"), C(8, "♣")], attack: C(6, "♥"), trump: "♠" }, { opp: { 1: [C("K", "♠"), C(9, "♣"), C(10, "♣")] }, deck: 0 }),
    [beat(C("A", "♠")), opt("Take the cards", "take")], 1, "exact");

  // ===== Choosing an attack (attack-choice) =====
  add("dr-ac-durak1", "attack-choice", "durak-throw",
    "No cards are left to draw and you attack first. Spades (♠) are the stronger symbol. You hold 6♣, 6♥, K♦ and A♠. Which card should you attack with?",
    "Attack with a low card you hold twice. If Max covers 6♣, you can add 6♥ too.",
    build("durak-throw", { hand: [C(6, "♣"), C(6, "♥"), C("K", "♦"), C("A", "♠")], trump: "♠" }, { opp: { 1: [C(7, "♣"), C(8, "♥"), C("Q", "♦"), C(10, "♠")] }, deck: 0 }),
    [attack(C("A", "♠")), attack(C("K", "♦")), attack(C(6, "♣"))], 2, "exact");
  add("dr-ac-durak2", "attack-choice", "durak-transfer",
    "No cards are left to draw and you attack first. Hearts (♥) are the stronger symbol. You hold 7♠, 8♥ and A♦. Which card should you attack with?",
    "7♠ is your smallest ordinary card. Keep high cards and your heart for defending.",
    build("durak-transfer", { hand: [C(7, "♠"), C(8, "♥"), C("A", "♦")], trump: "♥" }, { opp: { 1: [C("A", "♥"), C(8, "♣"), C(6, "♣")] }, deck: 0 }),
    [attack(C(8, "♥")), attack(C(7, "♠")), attack(C("A", "♦"))], 1, "exact");
  add("dr-ac-durak3", "attack-choice", "durak-throw",
    "No cards are left to draw and you attack first. Clubs (♣) are the stronger symbol. You hold 8♦, 8♠ and K♥. Which card should you attack with?",
    "Attack with an 8. Max must cover it, and then you can add your second 8.",
    build("durak-throw", { hand: [C(8, "♦"), C(8, "♠"), C("K", "♥")], trump: "♣" }, { opp: { 1: [C(7, "♦"), C("A", "♥"), C(10, "♠")] }, deck: 0 }),
    [attack(C("K", "♥")), attack(C(8, "♦"))], 1, "exact");

  // ===== Remembering cards (card-memory) =====
  add("dr-cm-thousand1", "card-memory", "thousand",
    "You start this set. A♣ was played earlier, so it is gone. You hold 10♣, 9♦ and J♥. Which card should you play?",
    "With A♣ gone, your 10♣ is the highest club left. It wins the set and its 10 points.",
    build("thousand", { hand: [C(10, "♣"), C(9, "♦"), C("J", "♥")] }, {
      opp: { 1: [C("K", "♣"), C(10, "♥"), C(9, "♣")], 2: [C("A", "♦"), C("A", "♥"), C("Q", "♦")] },
      played: [C("A", "♣")], deck: 0 }),
    [play(C(9, "♦")), play(C(10, "♣")), play(C("J", "♥"))], 1, "exact");
  add("dr-cm-spades1", "card-memory", "spades",
    "You start this set. A♥ and K♥ were played earlier. You hold Q♥, 3♦ and 4♣. Which card should you play?",
    "The two higher hearts are gone, so Q♥ is now the highest heart left. It wins this set for your team.",
    build("spades", { hand: [C("Q", "♥"), C(3, "♦"), C(4, "♣")] }, {
      opp: { 1: [C(5, "♥"), C(6, "♣"), C(2, "♦")], 2: [C("K", "♦"), C(9, "♦"), C(2, "♣")], 3: [C(7, "♥"), C("J", "♥"), C(9, "♣")] },
      played: [C("A", "♥"), C("K", "♥")], deck: 0, set: (s) => { s.broken = true; } }),
    [play(C(3, "♦")), play(C("Q", "♥")), play(C(4, "♣"))], 1, "exact");
  add("dr-cm-fish1", "card-memory", "fish",
    "Earlier, Max asked you for 7s, so Max holds at least one 7. You hold 7♣, 4♥ and 10♠. What should you ask for?",
    "Max told you he has a 7 when he asked for it. Ask Max for 7s.",
    build("fish", { hand: [C(7, "♣"), C(4, "♥"), C(10, "♠")] }, { opp: { 1: [C(7, "♦"), C(4, "♣"), C(10, "♦")] }, deckCards: [C(7, "♥"), C(7, "♠"), C(4, "♦"), C(4, "♠"), C(10, "♥"), C(10, "♣")] }),
    [opt("Ask Max for 4s", "ask", null, { rank: "4", target: 1 }), opt("Ask Max for 7s", "ask", null, { rank: "7", target: 1 }), opt("Ask Max for 10s", "ask", null, { rank: "10", target: 1 })], 1,
    "rollout", { known: [[1, C(7, "♦")]] });

  // ===== Asking smart questions (ask-choice), Go Fish =====
  add("dr-ak-fish1", "ask-choice", "fish",
    "You hold three 8s and one 4. Which number should you ask Max for?",
    "One more 8 would complete a group of four. Ask for the number you hold most of.",
    build("fish", { hand: [C(8, "♣"), C(8, "♥"), C(8, "♦"), C(4, "♠")] }, { opp: { 1: [C(8, "♠"), C(4, "♥"), C("K", "♣")] }, deckCards: [C(4, "♦"), C(4, "♣"), C("K", "♥"), C("K", "♦"), C("K", "♠")] }),
    [opt("Ask Max for 4s", "ask", null, { rank: "4", target: 1 }), opt("Ask Max for 8s", "ask", null, { rank: "8", target: 1 })], 1);
  add("dr-ak-fish2", "ask-choice", "fish",
    "You hold three Queens, a 2 and a 6. Which number should you ask Max for?",
    "One more Queen completes a group of four. Ask for the number you hold most of.",
    build("fish", { hand: [C("Q", "♣"), C("Q", "♥"), C("Q", "♦"), C(2, "♠"), C(6, "♦")] }, { opp: { 1: [C("Q", "♠"), C(2, "♥"), C(6, "♣")] }, deckCards: [C(2, "♦"), C(2, "♣"), C(6, "♥"), C(6, "♠")] }),
    [opt("Ask Max for 2s", "ask", null, { rank: "2", target: 1 }), opt("Ask Max for Qs", "ask", null, { rank: "Q", target: 1 }), opt("Ask Max for 6s", "ask", null, { rank: "6", target: 1 })], 1);

  // ===== Calling bluffs (bluff-call), Cheat =====
  const cheatClaim = (rank, claim) => () => {
    const s = rig("cheat", { hand: SU.map((x) => C(rank, x)).concat([C(3, "♦"), C(10, "♣")]), claim });
    const c = s.h[1].pop();
    s.pile = [c];
    s.claimed = { p: 1, rank: String(rank), card: c };
    s.phase = "challenge";
    return s;
  };
  add("dr-bc-cheat1", "bluff-call", "cheat",
    "Max puts a card face down and says it is a King. You hold all four Kings. What should you do?",
    "There are only four Kings and you hold them all. Max cannot be telling the truth, so check the card.",
    cheatClaim("K", 11), [opt("Believe Max", "accept"), opt("Check the card", "challenge")], 1);
  add("dr-bc-cheat2", "bluff-call", "cheat",
    "Max says his face-down card is a 9. Look at your hand: you hold 9♠, 9♥, 9♦ and 9♣. What should you do?",
    "All four 9s are in your hand, so Max's card cannot be a 9. Check it and Max takes the pile.",
    cheatClaim(9, 7), [opt("Believe Max", "accept"), opt("Check the card", "challenge")], 1);

  // ===== Laying down sets (meld-timing), Rummy =====
  add("dr-mt-rummy1", "meld-timing", "rummy",
    "You have drawn a card. You hold 5♦, 6♦, 7♦ and K♠. What should you do first?",
    "5♦, 6♦ and 7♦ make a row of three. Put them down now, then put down K♠ and your hand is empty.",
    build("rummy", { hand: [C(5, "♦"), C(6, "♦"), C(7, "♦"), C("K", "♠")], top: C(9, "♥"), drawn: true, opponentCount: 5 }),
    [opt("Put down K♠", "play", C("K", "♠")), opt("Group 5♦ 6♦ 7♦", "meld", C(5, "♦"), { b: C(6, "♦"), c: C(7, "♦") }), opt("Put down 5♦", "play", C(5, "♦"))], 1);
  add("dr-mt-rummy2", "meld-timing", "rummy",
    "Max has put down 9♣, 10♣ and J♣. You have drawn and hold Q♣ and 4♥. What should you do?",
    "Q♣ fits after J♣. Add it to Max's group, then put down 4♥ and your hand is empty.",
    build("rummy", { hand: [C("Q", "♣"), C(4, "♥")], top: C(2, "♦"), drawn: true, opponentCount: 4 }, {
      melds: [{ p: 1, cards: [C(9, "♣"), C(10, "♣"), C("J", "♣")] }] }),
    [opt("Put down Q♣", "play", C("Q", "♣")), opt("Add Q♣ to group 1", "layoff", C("Q", "♣"), { meld: 0 }), opt("Put down 4♥", "play", C(4, "♥"))], 1);

  // ===== Bidding well (bid-accuracy) =====
  add("dr-ba-spades1", "bid-accuracy", "spades",
    "Time to promise how many sets you will win. You hold A♠, K♠, A♥ and A♦ and only small cards besides. What should you promise?",
    "Your three Aces and K♠ are very likely to win. Promise 4.",
    () => {
      const s = rig("spades", { hand: [C("A", "♠"), C("K", "♠"), C("A", "♥"), C("A", "♦"), C(2, "♣"), C(3, "♣"), C(4, "♦"), C(5, "♥"), C(3, "♥"), C(2, "♦"), C(4, "♣"), C(6, "♦"), C(5, "♣")], opponentCount: 13 });
      s.phase = "bid"; s.bids = [null, null, null, null]; s.deck = [];
      return s;
    },
    [opt("Promise 1", "bid", null, { bid: 1 }), opt("Promise 4", "bid", null, { bid: 4 }), opt("Promise 8", "bid", null, { bid: 8 })], 1,
    "count", { count: "sure" });
  add("dr-ba-thousand1", "bid-accuracy", "thousand",
    "You may promise to collect at least 105 points. Your hand is weak: 9♠, 9♣, J♦, J♣, Q♥, 10♠ and K♣. What should you do?",
    "You have no Aces and no King and Queen of the same symbol. Pass and let someone else take the risk.",
    () => {
      const s = rig("thousand", { hand: [C(9, "♠"), C(9, "♣"), C("J", "♦"), C("J", "♣"), C("Q", "♥"), C(10, "♠"), C("K", "♣")], opponentCount: 7 });
      s.kitty = s.deck.splice(0, 3); s.deck = [];
      Object.assign(s, { phase: "bid", bids: [0, 0, 0], bid: 100, bidder: 1, out: [], trump: null, points: [0, 0, 0] });
      return s;
    },
    [opt("Promise 105", "bid", null, { bid: 105 }), opt("Pass", "pass")], 1);

  // ===== Making progress every turn (tempo) =====
  add("dr-tp-rummy1", "tempo", "rummy",
    "You hold 9♠ and 10♠. The last card put down is J♠. How should you start your turn?",
    "J♠ completes a row 9, 10, J of spades. Take it instead of a random card from the face-down pile.",
    build("rummy", { hand: [C(9, "♠"), C(10, "♠"), C(3, "♦"), C(6, "♣")], top: C("J", "♠"), opponentCount: 4 }),
    [opt("Draw a card", "draw"), opt("Take last played card", "drawDiscard")], 1);
  add("dr-tp-nine1", "tempo", "nine",
    "The diamond line has 9♦. You hold 10♦, J♦ and 6♣. Which card makes progress?",
    "10♦ fits right next to 9♦, and then your J♦ can follow on your next turn.",
    build("nine", { hand: [C(10, "♦"), C("J", "♦"), C(6, "♣")], opponentCount: 40 }, { played: [C(9, "♦")], set: (s) => { s.rows["♦"] = [7]; } }),
    [play(C("J", "♦")), play(C(10, "♦")), opt("Pass", "pass")], 1);

  // ===== Games with their own engines: Klondike Solitaire and Poker =====
  // These drills carry a small description of the position instead of a PartyEngine state. The page shows it
  // as cards; dev/coach-drills-verify.cjs checks every move against the Klondike rules and the post-match
  // review's Solitaire checks, and builds a real CUPokerEngine table for every Poker drill to check that each
  // option is legal and that the answer is right by hand-strength and pot-odds arithmetic.
  // sol: { cols: [[face-down count, face-up cards...]], w: top of the turned-over pile, wn: its size,
  //        st: cards left to turn, f: cards on the home piles in the order ♠ ♥ ♦ ♣ }
  // poker: { variant, street, hand, board, pot (chips in the middle now), call (chips you must add),
  //          outs: { n, made } when the text counts the cards that complete a hand }
  //        or { variant: "draw", phase: "draw", hand, pot }
  const solDraw = { label: "Turn a new card from the pile", move: { type: "draw" } };
  const solMove = (from, k, to, label, sol) => ({ label, move: { type: "col", from: { type: "col", i: from, j: sol.cols[from][0] + k }, to } });
  const pk = (label, act) => ({ label, act });
  const swap = (cards) => ({ label: cards.length ? "Exchange " + cards.join(" ") : "Keep my cards", swap: cards });
  function addOwn(id, tag, game, ask, explain, kind, spec, options, good) {
    add(id, tag, game, ask, explain, null, options, good, kind, { kind, [kind === "solitaire" ? "sol" : "poker"]: spec });
  }
  // Uncovering hidden cards (reveal-cards)
  const SOL_RC1 = { cols: [[2, "7♣"], [0, "8♥"], [1, "K♦"], [3, "4♠"], [1, "J♥"], [2, "10♦"], [5, "3♠"]], w: "5♣", wn: 7, st: 24, f: [0, 0, 0, 0] };
  addOwn("dr-rc-sol1", "reveal-cards", "solitaire",
    "Two face-down cards lie under 7♣. You can move 7♣ onto 8♥, or turn a new card from the pile. What should you do?",
    "Moving 7♣ uncovers a face-down card, and every uncovered card gives you new moves. Turn the pile only when nothing better is left.",
    "solitaire", SOL_RC1, [solDraw, solMove(0, 0, 1, "Move 7♣ onto 8♥", SOL_RC1)], 1);
  const SOL_RC2 = { cols: [[2, "9♣"], [0, "10♥"], [0, "9♠"], [1, "10♦"], [2, "K♣"], [3, "5♥"], [4, "2♠"]], w: "J♦", wn: 13, st: 20, f: [0, 0, 0, 0] };
  addOwn("dr-rc-sol2", "reveal-cards", "solitaire",
    "Both 9♠ and 9♣ can go onto a red 10. Which move helps you most?",
    "9♣ lies on two face-down cards, so moving it uncovers one. Nothing is hidden under 9♠, so moving it uncovers nothing.",
    "solitaire", SOL_RC2, [solMove(2, 0, 1, "Move 9♠ onto 10♥", SOL_RC2), solMove(0, 0, 3, "Move 9♣ onto 10♦", SOL_RC2), solDraw], 1);
  // Building the home piles (foundation-timing)
  const SOL_FT1 = { cols: [[3, "Q♥"], [0, "K♥"], [2, "6♣"], [1, "9♥"], [4, "4♦"], [2, "J♦"], [5, "7♠"]], w: "A♦", wn: 10, st: 18, f: [0, 0, 0, 0] };
  addOwn("dr-ft-sol1", "foundation-timing", "solitaire",
    "You just turned A♦ from the pile. No column move uncovers a card. What should you do?",
    "An Ace can always go home at once: no other card can ever be placed on it in the columns.",
    "solitaire", SOL_FT1, [solDraw, { label: "Move A♦ to its home pile", move: { type: "found", from: { type: "waste" } } }], 1);
  const SOL_FT2 = { cols: [[0, "3♠"], [2, "K♣"], [3, "8♦"], [1, "J♥"], [4, "5♣"], [2, "6♠"], [3, "10♥"]], w: "9♦", wn: 8, st: 15, f: [2, 2, 2, 1] };
  addOwn("dr-ft-sol2", "foundation-timing", "solitaire",
    "The spade home pile has A♠ and 2♠, and both red 2s are already home. What should you do with 3♠?",
    "No red 2 is left in the game, so no card will need 3♠ to land on. It is safe to move it home, and its column becomes free for a King.",
    "solitaire", SOL_FT2, [solDraw, { label: "Move 3♠ to its home pile", move: { type: "found", from: { type: "col", i: 0, j: 0 } } }], 1);
  // Calling the right bets (pot-odds)
  addOwn("dr-po-holdem1", "pot-odds", "poker-holdem",
    "All five shared cards are out. You have only 7 high, no pair. Max bets 20 chips and the pot is now 60. What should you do?",
    "You must add 20 chips to win 80, so you need to win at least 1 time in 4. Seven high almost never wins at the end, so fold and keep your chips.",
    "poker", { variant: "holdem", street: 3, hand: ["7♣", "2♦"], board: ["K♠", "Q♥", "9♦", "5♣", "3♥"], pot: 60, call: 20 },
    [pk("Fold", "fold"), pk("Call 20", "call")], 0);
  addOwn("dr-po-holdem2", "pot-odds", "poker-holdem",
    "You hold A♥ 8♥ and two hearts are on the table. One more heart makes a flush. Max bets 20 chips and the pot is now 120. What should you do?",
    "Nine hearts are left, so the last card gives you a flush about 1 time in 5. You only need to win 1 time in 7 (20 chips to win 140), so calling pays off.",
    "poker", { variant: "holdem", street: 2, hand: ["A♥", "8♥"], board: ["K♥", "7♥", "2♣", "4♠"], pot: 120, call: 20, outs: { n: 9, made: "Flush" } },
    [pk("Fold", "fold"), pk("Call 20", "call")], 1);
  // Playing strong hands (value-bet)
  addOwn("dr-vb-holdem1", "value-bet", "poker-holdem",
    "You have three Aces and a pair of 7s: a full house. Nobody has bet yet and it is your turn. What should you do?",
    "A full house almost always wins here. Bet so the pot grows. If you check, Max sees the end for free.",
    "poker", { variant: "holdem", street: 3, hand: ["A♠", "A♦"], board: ["A♣", "K♦", "7♠", "7♥", "2♣"], pot: 60, call: 0 },
    [pk("Check", "check"), pk("Bet 20", "raise")], 1);
  addOwn("dr-vb-draw1", "value-bet", "poker-draw",
    "After the exchange you hold three 6s and two Jacks: a full house. Max bets 20 chips. What should you do?",
    "A full house is very strong. Raise so more chips go into a pot you will probably win. Folding would throw that pot away.",
    "poker", { variant: "draw", street: 2, hand: ["6♠", "6♥", "6♦", "J♣", "J♠"], board: [], pot: 60, call: 20 },
    [pk("Fold", "fold"), pk("Call 20", "call"), pk("Raise · 40", "raise")], 2);
  // Choosing cards to exchange (draw-choice), Five-Card Draw
  addOwn("dr-dc-draw1", "draw-choice", "poker-draw",
    "Time to exchange cards. You hold K♠ K♥ 9♦ 6♣ 3♠. Which cards should you swap?",
    "Keep the pair of Kings and swap the three lonely cards. Each new card could bring a third King or a second pair.",
    "poker", { variant: "draw", phase: "draw", hand: ["K♠", "K♥", "9♦", "6♣", "3♠"], pot: 20 },
    [swap(["9♦", "6♣", "3♠"]), swap(["K♠", "K♥"]), swap([])], 0);
  addOwn("dr-dc-draw2", "draw-choice", "poker-draw",
    "You hold two pairs, J♥ J♣ and 4♠ 4♦, plus K♣. Which cards should you swap?",
    "Two pairs already beat most hands. Keep both pairs and swap only K♣: the new card could even give you a full house.",
    "poker", { variant: "draw", phase: "draw", hand: ["J♥", "J♣", "4♠", "4♦", "K♣"], pot: 20 },
    [swap(["K♣"]), swap(["4♠", "4♦", "K♣"])], 0);
  // Cards shown on the page for these drills: [{label, cards, backs, note}], card = {r, s} or null (face down).
  const parse = (code) => ({ r: code.slice(0, -1), s: code.slice(-1) });
  const SOL_RANKS = ["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
  function table(d) {
    if (d.kind === "solitaire") {
      const p = d.sol;
      return {
        groups: [
          { label: "Home piles", cards: p.f.map((n, i) => (n ? { r: SOL_RANKS[n], s: SU[i] } : null)), empty: p.f.map((n) => !n) },
          { label: "Pile", cards: [null, p.w ? parse(p.w) : null].filter((c, i) => i || p.st), note: "Face-down cards left: " + p.st },
        ],
        columns: p.cols.map(([down, ...up]) => ({ down, up: up.map(parse) })),
        hand: [],
      };
    }
    const x = d.poker;
    const groups = [];
    if (x.board?.length) groups.push({ label: "Shared cards", cards: x.board.map(parse) });
    const info = ["Pot " + x.pot];
    if (x.phase === "draw") info.push("Exchange up to 3 cards");
    else info.push(x.call ? "To call: " + x.call : "Nobody has bet yet");
    return { groups, hand: x.hand.map(parse), info: info.join(" · ") };
  }

  // ---------- registry ----------
  // 7.2 game modules: drills come with the module (module.coach.drills), in the same format.
  for (const [id] of E.catalog) {
    const M = E.module && E.module(id);
    if (M && M.coach && M.coach.drills) for (const d of M.coach.drills({ option: (label, type, card = null, extra = {}) => ({ label, type, card, ...extra }), C })) drills.push(d);
  }
  const byId = Object.fromEntries(drills.map((d) => [d.id, d]));
  const TAGS = () => root.CUMastery?.TAGS || {};
  const forTag = (tag) => drills.filter((d) => d.tag === tag);
  const family = (game) => FAMILY[game] || game;
  const forGame = (game) => drills.filter((d) => d.game === game || d.game === family(game));
  // A similar example for a drill or a lesson: same skill first, then same game, never one already used.
  function similar(ref, used = []) {
    const skip = new Set(used),
      tag = ref.tag,
      game = ref.game ? family(ref.game) : null;
    const pool = drills.filter((d) => !skip.has(d.id) && d.id !== ref.id);
    return (
      pool.find((d) => tag && d.tag === tag && d.game === ref.game) ||
      pool.find((d) => tag && d.tag === tag && d.game === game) ||
      pool.find((d) => tag && d.tag === tag) ||
      pool.find((d) => game && d.game === game) ||
      null
    );
  }
  // Practice plan: for each weak spot (CUMastery.weaknesses order), up to `per` drills. Unfinished drills first,
  // then those for games the player actually plays, then the rest. Without weak spots, a starter plan.
  const STARTER = ["hand-size", "defence-cost", "suit-switch"];
  function plan(weak, opts = {}) {
    const done = new Set(opts.done || []),
      per = opts.per || 3,
      games = opts.games || [];
    const tags = (weak && weak.length ? weak.map((w) => (typeof w === "string" ? w : w.tag)) : opts.tags || STARTER).filter((t) =>
      forTag(t).length,
    );
    return tags.map((tag) => {
      const list = forTag(tag)
        .map((d, i) => ({ d, i, score: (done.has(d.id) ? 100 : 0) + (games.includes(d.game) || games.includes(family(d.game)) ? 0 : 10) + i }))
        .sort((a, b) => a.score - b.score)
        .slice(0, per)
        .map((x) => x.d.id);
      return { tag, drills: list, starter: !(weak && weak.length) };
    });
  }
  function title(d) {
    return TAGS()[d.tag]?.title || d.tag;
  }
  root.CUCoachDrills = { drills, byId, forTag, forGame, family, similar, plan, title, table, STEPS, FAMILY, STARTER, arrange };
  if (typeof module !== "undefined") module.exports = root.CUCoachDrills;
})(typeof window === "undefined" ? globalThis : window);

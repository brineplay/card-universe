/* Card Universe 7.7 · Card magic with Coach Max: the 100 tricks.
   Every trick runs on the real deck simulation in magic-engine.js. Fields:
     id, n (name), r (rarity: common/rare/epic/legendary/mythic), fx (what Max sees), how (the secret),
     need: setup lines [{t, test(deck)}] (empty = no setup, any deck), arrange(plainDeck) -> the set-up deck
     (how Max's method sets it up; used for the demonstration and the check), steps (see the engine),
     goal(S) -> did the trick work, tip (optional: one more line from Max).
   Step fields: op, solve (Max's method for a choice), check(S, choice) (when several choices are right),
     why (the secret behind this step, shown in the lesson and as a hint), t (custom text), when(S) (skip if false).
   dev/magic-check.cjs performs every trick hundreds of times to prove it works and that it needs its setup. */
(function (root) {
  'use strict';
  const E = root.CUMagicEngine || (typeof require === 'function' ? require('./magic-engine.js') : null);
  const { parse, label, same, red, mate, plainIndex, siNext, siStack, ekStack, ekNext, mk, plain, WORD, spelled } = E;
  const L = (id) => label(parse(id));
  // ---------- deck helpers (setups)
  function put(d, id, pos) { const i = d.findIndex((x) => x.id === id); const [c] = d.splice(i, 1); if (pos < 0) d.splice(d.length + 1 + pos, 0, c); else d.splice(pos - 1, 0, c); return d; }
  // Put several cards at fixed places: take them all out first, then insert from the top down.
  function placeAll(d, list) { for (const [id] of list) { const i = d.findIndex((x) => x.id === id); d.splice(i, 1); } list.slice().sort((a, b) => a[1] - b[1]).forEach(([id, pos]) => d.splice(pos - 1, 0, parse(id))); return d; }
  function onTop(d, ids) { ids.slice().reverse().forEach((id) => put(d, id, 1)); return d; }
  function onBottom(d, ids) { ids.forEach((id) => put(d, id, -1)); return d; }
  const ids = (d) => d.map((x) => x.id);
  // ---------- setup lines
  const N = {
    at(id, pos) { return { t: pos === 1 ? `The ${L(id)} is on top of the deck.` : pos === -1 ? `The ${L(id)} is on the bottom of the deck.` : `The ${L(id)} is card number ${pos} from the top.`, test: (d) => (pos < 0 ? d[d.length + pos] : d[pos - 1])?.id === id }; },
    none: { t: 'No setup: any deck will do. Max shuffles it himself.', test: () => true },
    plain: { t: 'A plain deck in its box order: ♠ A to K, then ♥ A to K, ♣ A to K and ♦ A to K. Don’t shuffle it.', test: (d) => d.length === 52 && d.every((c, i) => plainIndex(c) === i) },
    plainCycle: { t: 'A plain deck in box order (♠ A to K, then ♥, ♣, ♦). Cutting it is fine.', test: (d) => d.length === 52 && d.every((c, i) => (plainIndex(d[(i + 1) % 52]) - plainIndex(c) + 52) % 52 === 1) },
    full: { t: 'All 52 cards, all face down.', test: (d) => d.length === 52 && d.every((c) => !c.up) },
  };
  const ok52 = (d) => d.length === 52;
  // ---------- helpers for Max's method
  const idx = (S, c) => S.deck.findIndex((x) => x.id === c.id);
  const after = (S, c, k = 1) => S.deck[((idx(S, c) + k) % S.deck.length + S.deck.length) % S.deck.length];
  const before = (S, c) => after(S, c, -1);
  const keyAfter = (S) => after(S, S.you.key).id;
  const gotIt = (S) => same(S.you.answer, S.max.card);
  const outIsPred = (S) => same(S.out, S.you.pred);
  const middle = (S) => { const m = S.max.pile, o = [0, 1, 2].filter((x) => x !== m); return [o[0], m, o[1]]; };
  const inMiddle = (S, c) => c[1] === S.max.pile;
  const anyOrder = (S) => S.piles.map((_, i) => i);
  const placeAt = (S, slot) => { const m = S.max.pile, o = S.piles.map((_, i) => i).filter((x) => x !== m); o.splice(slot, 0, m); return o; };
  const plainNext = (c, k = 1) => { const j = ((plainIndex(c) + k) % 52 + 52) % 52; return mk(j % 13 + 1, E.SUITS[Math.floor(j / 13)]); };
  const tapPile = (S) => { const P = S.points || [], a = P[P.length - 2] || [], b = P[P.length - 1] || []; return a.find((x) => b.includes(x)); };
  const survivor = (n, first) => { let d = Array.from({ length: n }, (_, i) => i), under = first === 'under'; while (d.length > 1) { const c = d.shift(); if (under) d.push(c); under = !under; } return d[0] + 1; };
  const josephus = (n, w) => { let d = Array.from({ length: n }, (_, i) => i); while (d.length > 1) { for (let i = 0; i < w; i++) d.push(d.shift()); d.shift(); } return d[0] + 1; };
  const halvingPos = (n) => { let d = Array.from({ length: n }, (_, i) => i); while (d.length > 1) { const Rr = []; d.forEach((c, i) => { if (i % 2) Rr.unshift(c); }); d = Rr; } return d[0] + 1; };
  const siPos = (from, to) => { for (let k = 0; k < 52; k++) if (siNext(from, k).id === to.id) return k; return 0; };
  const colorsAlternate = (d, n = d.length, redFirst) => d.slice(0, n).every((c, i) => i === 0 ? (redFirst === undefined || red(c) === redFirst) : red(c) !== red(d[i - 1]));
  const interleaveColors = (d, redFirst = true) => { const R = d.filter(red), B = d.filter((c) => !red(c)), out = []; for (let i = 0; i < 26; i++) out.push(...(redFirst ? [R[i], B[i]] : [B[i], R[i]])); return out; };
  const pairsOK = (S) => S.piles.length > 0 && S.piles.every((p) => p.length === 2 && red(p[0]) !== red(p[1]));
  // Spelling Bee order: worked out by playing the spelling backwards.
  const beeOrder = (() => { const pos = Array.from({ length: 13 }, (_, i) => i), d = pos.slice(), at = Array(13); for (let r = 1; r <= 13; r++) { const w = WORD[r]; for (let i = 0; i < w.length - 1; i++) d.push(d.shift()); at[d.shift()] = r; } return at; })();
  const SPELL_POS = (r) => { let p = 0; return ['C', 'H', 'S', 'D'].map((s) => (p += (WORD[r] + 'OF' + E.SWORD[s]).length)); };
  const SQUARE = (() => { const a = [0, 3, 6, 9], b = [1, 2, 3, 4]; return a.map((x) => b.map((y) => x + y)); })();

  const T = [];
  const add = (t) => { T.push(t); return t; };

  /* =============================================================== COMMON */
  add({ id: 'key-card', n: 'The Key Card', r: 'common', free: true,
    fx: 'Max picks any card and loses it in the deck. He cuts the deck twice, and you still find his card.',
    how: 'Before Max picks, you secretly look at the bottom card: your key card. His card goes back on top, so when the deck is cut your key card lands right above it. Cutting never separates them.',
    need: [N.none], steps: [
      { op: 'mshuffle' },
      { op: 'glimpse', where: 'bottom', why: 'This is your key card. Remember it!' },
      { op: 'mpick', a: 15, b: 38 },
      { op: 'yreturn', opts: ['top', 'bottom', 'middle'], solve: 0, why: 'On top: then any cut puts your key card right above Max’s card.' },
      { op: 'mcut' }, { op: 'mcut' },
      { op: 'tap', src: 'deck', solve: keyAfter, why: 'Find your key card. Max’s card is the one right after it.' }],
    goal: gotIt });

  add({ id: 'sucker-bet', n: 'The Sucker Bet', r: 'common',
    fx: 'You deal through the deck and seem to go right past Max’s card. Then you bet that the next card you turn over is his. You win.',
    how: 'A key card trick. You know Max’s card the moment it’s dealt (it comes right after your key), but you keep dealing a few more. Then you “turn over” his card already on the table.',
    need: [N.none], steps: [
      { op: 'mshuffle' },
      { op: 'glimpse', where: 'bottom', why: 'Your key card. Max’s card will come right after it.' },
      { op: 'mpick', a: 15, b: 38 },
      { op: 'yreturn', opts: ['top', 'bottom', 'middle'], solve: 0, why: 'On top, under your key after a cut.' },
      { op: 'mcut' },
      { op: 'dealrow', solve: (S) => Math.min(S.deck.length, idx(S, after(S, S.you.key)) + 4), check: (S, c) => c > idx(S, after(S, S.you.key)) && c <= S.deck.length, why: 'Deal past his card (it’s right after your key) by a few cards, as if you missed it.' },
      { op: 'tap', src: 'row', solve: (S) => S.row[S.row.findIndex((x) => same(x, S.you.key)) + 1]?.id, why: 'Now bet the next card you turn over is his, and turn over his card in the row.' }],
    goal: (S) => gotIt(S) && S.row.findIndex((x) => same(x, S.max.card)) < S.row.length - 1 });

  add({ id: 'stop-on-it', n: 'Stop!', r: 'common',
    fx: 'Max deals the deck face up, one card at a time. You shout “stop!” exactly on his card.',
    how: 'Key card again. Your key card goes right above Max’s card. When you see your key card dealt, the very next card is his: stop on it.',
    need: [N.none], steps: [
      { op: 'mshuffle' },
      { op: 'glimpse', where: 'bottom', why: 'Your key card.' },
      { op: 'mpick', a: 15, b: 38 },
      { op: 'yreturn', opts: ['top', 'bottom', 'middle'], solve: 0, why: 'On top.' },
      { op: 'mcut' }, { op: 'mcut' },
      { op: 'stopdeal', solve: (S) => idx(S, after(S, S.you.key)) + 1, why: 'Watch for your key card. Stop on the card right after it.' }],
    goal: gotIt });

  add({ id: 'key-top', n: 'Key on Top', r: 'common',
    fx: 'Max’s card goes to the bottom, Max cuts twice, and you find it.',
    how: 'This time you glimpse the top card. Max’s card goes on the bottom, so after a cut it sits right above your key card.',
    need: [N.none], steps: [
      { op: 'mshuffle' },
      { op: 'glimpse', where: 'top', why: 'Your key card is the top card this time.' },
      { op: 'mpick', a: 15, b: 38 },
      { op: 'yreturn', opts: ['top', 'bottom', 'middle'], solve: 1, why: 'On the bottom: a cut brings it right above your key card.' },
      { op: 'mcut' }, { op: 'mcut' },
      { op: 'tap', src: 'deck', solve: (S) => before(S, S.you.key).id, why: 'Max’s card is the one right before your key card.' }],
    goal: gotIt });

  add({ id: 'jack-sandwich', n: 'Jack Sandwich', r: 'common',
    fx: 'Max loses his card in the deck. When you spread it, the two black Jacks have caught his card between them.',
    how: 'One black Jack is on top and the other on the bottom. Max’s card goes on top, so after a cut it lands between the bottom Jack and the top Jack.',
    need: [N.at('JS', 1), N.at('JC', -1)], arrange: (d) => onBottom(onTop(d, ['JS']), ['JC']),
    steps: [
      { op: 'mpick', a: 10, b: 40 },
      { op: 'yreturn', opts: ['top', 'bottom', 'middle'], solve: 0, why: 'On top, above the J♠. The J♣ on the bottom closes the sandwich when Max cuts.' },
      { op: 'mcut' },
      { op: 'tap', src: 'deck', solve: (S) => after(S, parse('JC')).id, why: 'Max’s card is between the two black Jacks.' }],
    goal: (S) => gotIt(S) && same(before(S, S.max.card), parse('JC')) && same(after(S, S.max.card), parse('JS')) });

  add({ id: 'color-clash', n: 'Color Clash', r: 'common',
    fx: 'Max takes a card from one half of the deck and pushes it into the other half. You find it at once.',
    how: 'All the reds are in the top half and all the blacks in the bottom half. Max takes a red card and puts it among the blacks, so it’s the only red card surrounded by blacks.',
    need: [{ t: 'The top 26 cards are all red; the bottom 26 are all black.', test: (d) => ok52(d) && d.slice(0, 26).every(red) && d.slice(26).every((c) => !red(c)) }],
    arrange: (d) => d.filter(red).concat(d.filter((c) => !red(c))),
    steps: [
      { op: 'mpick', a: 1, b: 26, t2: 'You spread the top half for Max. He takes a card and remembers it.' },
      { op: 'yreturn', opts: ['tophalf', 'bothalf'], solve: 1, why: 'Into the other half: the black half.' },
      { op: 'mcut' },
      { op: 'tap', src: 'deck', solve: (S) => S.deck.find((c, i) => red(c) && !red(after(S, c)) && !red(before(S, c)))?.id, why: 'Look for the one red card with black cards on both sides.' }],
    goal: gotIt });

  add({ id: 'fresh-deck', n: 'Fresh Deck Mind Reader', r: 'common',
    fx: 'Max cuts a brand-new deck and takes the top card. You name it without ever seeing it.',
    how: 'A new deck is in order. After a cut, the bottom card is the one just before Max’s card in that order. Glimpse the bottom card and name the next card in order.',
    need: [N.plainCycle], steps: [
      { op: 'mcut' }, { op: 'mtake' },
      { op: 'glimpse', where: 'bottom', why: 'In a plain deck Max’s card comes right after this one.' },
      { op: 'name', solve: (S) => plainNext(S.you.key).id, why: 'Same suit, one higher. After a King comes the Ace of the next suit (♠ → ♥ → ♣ → ♦ → ♠).' }],
    goal: gotIt });

  add({ id: 'count-cut', n: 'Count the Cut', r: 'common',
    fx: 'Max cuts off a packet and hides it. You tell him exactly how many cards he’s holding.',
    how: 'The deck is in plain order from the A♠. Glimpse the top card of what’s left: its place in the order tells you how many cards are above it.',
    need: [N.plain], steps: [
      { op: 'mlift', a: 5, b: 20 },
      { op: 'glimpse', where: 'top', why: 'In plain order A♠ is card 1, K♠ is 13, A♥ is 14 and so on.' },
      { op: 'number', a: 1, b: 52, t2: 'Tell Max how many cards he cut off.', solve: (S) => plainIndex(S.you.key), why: 'He holds one card fewer than the position of the card you saw: A♥ (14th) means 13 cards.' }],
    goal: (S) => S.you.num === S.max.n });

  add({ id: 'missing-card', n: 'The Missing Card', r: 'common',
    fx: 'Max secretly pockets one card and cuts the deck. You glance through it and name the missing card.',
    how: 'The deck is in plain order. When you look through it, there’s a gap where Max’s card was.',
    need: [N.plainCycle], steps: [
      { op: 'mpick', a: 1, b: 52, secret: true },
      { op: 'mcut' },
      { op: 'name', look: true, t2: 'Look through the deck and name the missing card.', solve: (S) => { const d = S.deck; for (let i = 0; i < d.length; i++) { const a = d[i], b = d[(i + 1) % d.length]; if ((plainIndex(b) - plainIndex(a) + 52) % 52 !== 1) return plainNext(a).id; } return d[0].id; }, why: 'Look for the place where the order skips a card.' }],
    goal: gotIt });

  add({ id: 'perfect-pairs', n: 'Perfect Pairs', r: 'common',
    fx: 'Max cuts a new deck as many times as he likes. You cut it into two halves and turn the cards over two at a time: every pair is a perfect match.',
    how: 'In a plain deck every card has its mate (same value, same colour) exactly 26 cards further on: the A♠ and the A♣, the 7♥ and the 7♦. Complete cuts never change that distance, so the two halves line up.',
    need: [N.plainCycle], steps: [
      { op: 'mcut' }, { op: 'mcut' }, { op: 'mcut' },
      { op: 'halves', solve: 0, why: 'Cut it in half without changing the order. Dealing would reverse one half.' },
      { op: 'pairs' }],
    goal: (S) => S.piles.length === 26 && S.piles.every(([a, b]) => mate(a, b)) });

  const twentyOne = (id, n, r, last, extra) => add(Object.assign({ id, n, r, need: [N.none],
    steps: [
      { op: 'mshuffle' },
      { op: 'deal', piles: 3, n: 21, up: true, aside: true },
      { op: 'mthink' }, { op: 'mpoint' },
      { op: 'gather', solve: middle, check: inMiddle, why: 'Max’s pile always goes in the middle.' },
      { op: 'deal', piles: 3, up: true }, { op: 'mpoint' },
      { op: 'gather', solve: middle, check: inMiddle, why: 'In the middle again.' },
      { op: 'deal', piles: 3, up: true }, { op: 'mpoint' },
      { op: 'gather', solve: middle, check: inMiddle, why: 'And in the middle a third time. Now his card is 11th from the top.' },
      ...last] }, extra));
  twentyOne('twenty-one', 'Twenty-One Cards', 'common', [
    { op: 'countoff', a: 1, b: 21, solve: 10, why: 'Deal 10 cards. His card is the 11th.' }, { op: 'turn' }], {
    fx: 'Max thinks of one of 21 cards. You deal them into three piles three times, he only says which pile holds his card, and you count straight to it.',
    how: 'Each time his pile goes in the middle of the other two, his card moves closer to the centre. After three rounds it is always the 11th card.',
    goal: (S) => same(S.out, S.max.card) });

  const grid = (id, n, r, k) => add({ id, n, r, need: [N.none],
    fx: `Max thinks of one of ${k * k} cards. He tells you twice which column it’s in, and you point to his card.`,
    how: 'Remember the column he points to first. When you pick up the columns and deal them out again, that column turns into a row, so his card is where the old column and the new column meet.',
    steps: [
      { op: 'mshuffle' },
      { op: 'deal', piles: k, n: k * k, up: true, aside: true, layout: 'cols' },
      { op: 'mthink' }, { op: 'mpoint', why: 'Remember the cards in this column.' },
      { op: 'gather', solve: anyOrder, check: () => true, why: 'Any order works. Just remember his column.' },
      { op: 'deal', piles: k, up: true, layout: 'cols' }, { op: 'mpoint' },
      { op: 'tap', src: 'piles', solve: tapPile, why: 'His card is in this column and in the column he chose before: only one card is in both.' }],
    goal: gotIt });
  grid('three-by-three', 'Three by Three', 'common', 3);
  grid('four-by-four', 'Sixteen Square', 'common', 4);

  add({ id: 'cross-cut', n: 'The Cross-Cut Force', r: 'common',
    fx: 'You write a prediction. Max cuts the deck wherever he likes and takes the card he cut to. It’s your prediction.',
    how: 'Your prediction card starts on top. Max cuts and puts the bottom part crosswise on top. After a little chat, he lifts the top part and takes the card below it: it’s the original top card.',
    need: [N.at('7D', 1)], arrange: (d) => onTop(d, ['7D']),
    steps: [
      { op: 'predict', solve: '7D', why: 'Predict the card you put on top: the 7♦.' },
      { op: 'mcrosscut', why: 'The talk in between makes Max forget which part was which.' },
      { op: 'mshowhand' }],
    goal: outIsPred });

  add({ id: 'cut-deeper', n: 'Cut Deeper', r: 'common',
    fx: 'Max cuts and turns over some cards, then cuts deeper and turns those over too. The first face-down card is your prediction.',
    how: 'Your prediction is on top. Turning two packets over, the second one deeper, leaves the original top card as the first face-down card.',
    need: [N.at('QC', 1)], arrange: (d) => onTop(d, ['QC']),
    steps: [
      { op: 'predict', solve: 'QC', why: 'The card on top: the Q♣.' },
      { op: 'mcutturn' }, { op: 'mcutturn', deeper: true },
      { op: 'tap', src: 'deck', t2: 'Spread the deck and tap the first face-down card.', solve: (S) => S.deck.find((c) => !c.up).id, why: 'Skip the face-up cards: the first face-down card is the original top card.' }],
    goal: (S) => same(S.you.answer, S.you.pred) && same(S.you.answer, S.deck.find((c) => !c.up)) });

  add({ id: 'demo-force', n: 'Show Me How', r: 'common',
    fx: 'Max picks a number. You show him how to deal that many cards, then he deals them himself. The last card he deals is your prediction.',
    how: 'The prediction starts on top. Your “demonstration” deal reverses the cards and puts the top card at Max’s number. When he deals, it’s his last card.',
    need: [N.at('3H', 1)], arrange: (d) => onTop(d, ['3H']),
    steps: [
      { op: 'predict', solve: '3H', why: 'The card on top: the 3♥.' },
      { op: 'mnumber', a: 5, b: 15 },
      { op: 'countoff', a: 1, b: 20, solve: (S) => S.max.n, why: 'Deal exactly his number, “to show him how”.' },
      { op: 'restack', why: 'Put the dealt cards back on top. Your card is now at his number.' },
      { op: 'mcountoff', n: 'n' }, { op: 'mturn', from: 'dealt' }],
    goal: outIsPred });

  const nineForce = (id, n, r, a, b, pos, card) => add({ id, n, r,
    fx: `Max picks any number from ${a} to ${b}, deals that many cards, adds the digits of his number and deals again. The card he arrives at is your prediction.`,
    how: `A number from ${a} to ${b} minus its two digits is always ${pos}. So Max always arrives at the card that started ${pos}th from the top.`,
    need: [N.at(card, pos)], arrange: (d) => put(d, card, pos),
    steps: [
      { op: 'predict', solve: card, why: `The card you put at number ${pos}: the ${L(card)}.` },
      { op: 'mnumber', a, b }, { op: 'mcountoff', n: 'n' }, { op: 'mcountoff', n: 'digits', from: 'pile' }, { op: 'mturn', from: 'pile' }],
    goal: outIsPred });
  nineForce('nine-force', 'The Magic Nine', 'common', 10, 19, 9, '9C');

  add({ id: 'stop-anywhere', n: 'Stop Anywhere', r: 'common',
    fx: 'Max deals cards and stops whenever he likes. The card he stopped at is the one you predicted.',
    how: 'You predict the bottom card. When Max drops the rest of the deck onto his dealt pile, the old bottom card lands exactly at the place where he stopped.',
    need: [N.none], steps: [
      { op: 'mshuffle' },
      { op: 'glimpse', where: 'bottom', why: 'Your prediction is this bottom card.' },
      { op: 'predict', solve: (S) => S.you.key.id, why: 'Write down the bottom card you just saw.' },
      { op: 'mstopdeal' }, { op: 'mdroponpile' },
      { op: 'reveal', t2: 'Max turns over the card where he stopped (the bottom card of the cards he dropped).' }],
    goal: (S) => same(S.max.card, S.you.pred) });

  add({ id: 'stop-mate', n: 'Mates Meet', r: 'common',
    fx: 'You put a card face up on the table. Max deals, stops anywhere, and drops it in. The card next to it is its perfect mate.',
    how: 'Glimpse the bottom card and put its mate (same value, same colour) face up. When Max drops the rest of the deck on top, the bottom card lands right above your face-up card.',
    need: [N.none], steps: [
      { op: 'mshuffle' },
      { op: 'glimpse', where: 'bottom', why: 'Remember the bottom card.' },
      { op: 'takeout', t2: 'Take out the mate of the bottom card (same value, same colour) and lay it face up.', solve: (S) => S.deck.find((c) => mate(c, S.you.key)).id, why: 'Bottom card 8♥? Take out the 8♦.' },
      { op: 'mstopdeal' }, { op: 'mmarker' },
      { op: 'tap', src: 'deck', t2: 'Spread the deck and tap the card just above your face-up card.', solve: (S) => before(S, S.deck.find((c) => c.up)).id, why: 'The card above the face-up one is the old bottom card: its mate.' }],
    goal: (S) => { const m = S.deck.find((c) => c.up); return !!m && mate(S.you.answer, m) && same(before(S, m), S.you.answer); } });

  add({ id: 'color-balance', n: 'Color Balance', r: 'common',
    fx: 'Max shuffles and deals the deck into two piles. Before anyone looks, you tell him how the colours will balance out.',
    how: 'Each pile has 26 cards and the deck has 26 reds. So the reds Max is missing in his pile are in yours: his reds always equal your blacks.',
    need: [N.none], steps: [
      { op: 'mshuffle' }, { op: 'msplit' },
      { op: 'option', t2: 'Make your prediction.', opts: ['Max’s pile will have more reds', 'Your pile will have more blacks', 'Max’s reds will equal your blacks'], solve: 2, why: 'It’s simple arithmetic: 26 reds, 26 cards per pile.' },
      { op: 'turnpiles' }],
    goal: (S) => S.you.opt === 2 && S.piles[0].filter(red).length === S.piles[1].filter((c) => !red(c)).length });

  add({ id: 'family-reunion', n: 'Family Reunion', r: 'common',
    fx: 'Sixteen court cards and Aces, cut again and again by Max. You deal them into piles: each pile is four of a kind.',
    how: 'The 16 cards repeat A, K, Q, J four times. Cuts only move the start of that cycle, and dealing into four piles collects every fourth card: always the same value.',
    need: [{ t: 'The top 16 cards repeat A, K, Q, J four times (suits don’t matter).', test: (d) => d.slice(0, 16).every((c, i) => c.r === [1, 13, 12, 11][i % 4]) }],
    arrange: (d) => { const top = []; for (let k = 0; k < 4; k++) for (const r of [1, 13, 12, 11]) top.push(d.find((c) => c.r === r && !top.includes(c))); return top.concat(d.filter((c) => !top.includes(c))); },
    steps: [
      { op: 'take', n: 16 }, { op: 'mcut' }, { op: 'mcut' }, { op: 'mcut' },
      { op: 'deal', choose: [2, 6], solve: 4, why: 'Four piles: one for each value in the cycle.' },
      { op: 'turnpiles' }],
    goal: (S) => S.piles.length === 4 && S.piles.every((p) => p.every((c) => c.r === p[0].r)) });

  add({ id: 'suit-yourself', n: 'Suit Yourself', r: 'common',
    fx: 'Max cuts a packet of 16 cards as often as he likes. You deal four piles: each pile is a single suit.',
    how: 'The suits repeat ♣ ♥ ♠ ♦ through the packet. Cutting doesn’t break the cycle, and every fourth card is the same suit.',
    need: [{ t: 'The top 16 cards repeat the suits ♣ ♥ ♠ ♦ four times (values don’t matter).', test: (d) => d.slice(0, 16).every((c, i) => c.s === ['C', 'H', 'S', 'D'][i % 4]) }],
    arrange: (d) => { const top = []; for (let k = 0; k < 4; k++) for (const s of ['C', 'H', 'S', 'D']) top.push(d.find((c) => c.s === s && !top.includes(c))); return top.concat(d.filter((c) => !top.includes(c))); },
    steps: [
      { op: 'take', n: 16 }, { op: 'mcut' }, { op: 'mcut' }, { op: 'mcut' },
      { op: 'deal', choose: [2, 6], solve: 4, why: 'Four piles, one per suit.' },
      { op: 'turnpiles' }],
    goal: (S) => S.piles.length === 4 && S.piles.every((p) => p.every((c) => c.s === p[0].s)) });

  add({ id: 'magician-choice', n: 'The Magician’s Choice', r: 'common',
    fx: 'Three cards face down. Max points freely, and the card he ends up with is your prediction.',
    how: 'The magician’s choice: you decide what his pointing means. If he points to your card, he keeps it. If not, that card is thrown away. Either way he ends with your card.',
    need: [N.at('KH', 2)], arrange: (d) => put(d, 'KH', 2),
    steps: [
      { op: 'predict', solve: 'KH', why: 'The K♥, second from the top.' },
      { op: 'rowdown', n: 3, why: 'Your card is the middle one.' },
      { op: 'mpointrow' },
      { op: 'equi', solve: (S) => (same(S.row[S.max.pt], S.you.pred) ? 0 : 1), why: 'If he points to your card, he keeps it. If not, it’s thrown away.' },
      { op: 'mpointrow', when: (S) => S.row.length > 1 },
      { op: 'equi', when: (S) => S.row.length > 1, solve: (S) => (same(S.row[S.max.pt], S.you.pred) ? 0 : 1), why: 'Same rule again.' },
      { op: 'fliprow' }],
    goal: outIsPred });

  add({ id: 'odd-even-cut', n: 'Odd or Even', r: 'common',
    fx: 'Max cuts off a packet without counting. You tell him whether he cut an odd or an even number of cards.',
    how: 'The colours alternate red, black, red, black from the top. The top card of what’s left tells you: red means he took an even number, black means odd.',
    need: [{ t: 'The colours alternate through the whole deck, starting with a red card on top.', test: (d) => ok52(d) && colorsAlternate(d, 52, true) }],
    arrange: (d) => interleaveColors(d, true),
    steps: [
      { op: 'mlift', a: 5, b: 25 },
      { op: 'glimpse', where: 'top' },
      { op: 'option', t2: 'Tell Max what he cut.', opts: ['He cut an even number of cards', 'He cut an odd number of cards'], solve: (S) => (red(S.you.key) ? 0 : 1), why: 'Red on top: even. Black on top: odd.' }],
    goal: (S) => S.you.opt === S.max.n % 2 });

  add({ id: 'card-on-top', n: 'Card on Top', r: 'common',
    fx: 'Max’s card goes on top, you shuffle the deck twice, and his card is still on top.',
    how: 'Your first sleight: the overhand shuffle control. Run the top card into your hand first and shuffle the rest on top of it, then shuffle it back. Here it’s one choice: keep the top card in place.',
    need: [N.none], steps: [
      { op: 'mshuffle' }, { op: 'mpick', a: 10, b: 40 },
      { op: 'yreturn', opts: ['top', 'bottom', 'middle'], solve: 0 },
      { op: 'overhand', solve: 1, why: 'Control the top card: it stays on top.' },
      { op: 'overhand', solve: 1, why: 'And once more.' },
      { op: 'turn' }],
    goal: (S) => same(S.out, S.max.card) });

  add({ id: 'hindu-force', n: 'Hindu Force', r: 'common',
    fx: 'You pull small packets off the deck. Max says stop anywhere, and the card he sees is your prediction.',
    how: 'In a Hindu shuffle the bottom card of the packet in your right hand never changes. Your prediction is that bottom card.',
    need: [N.at('5S', -1)], arrange: (d) => onBottom(d, ['5S']),
    steps: [
      { op: 'predict', solve: '5S', why: 'The bottom card: the 5♠.' },
      { op: 'mhindu', solve: 0, why: 'Show him the bottom of the right-hand packet: it’s always the same card.' }],
    goal: (S) => same(S.max.card, S.you.pred) });

  add({ id: 'changing-card', n: 'The Changing Card', r: 'common',
    fx: 'You show Max the top card. He holds it under his hand, you snap your fingers, and it has changed.',
    how: 'The double lift: you turn over the top two cards as if they were one, so Max sees the second card. Turn them down again and he takes the real top card.',
    need: [N.none], steps: [
      { op: 'mshuffle' },
      { op: 'show', solve: 1, why: 'Double lift: he sees the second card.' },
      { op: 'mtakeTop' }, { op: 'mshowhand' }],
    goal: (S) => !!S.shown && !same(S.shown, S.out) });

  add({ id: 'slip-cut', n: 'Slip Cut Force', r: 'common',
    fx: 'You riffle the deck, Max says stop anywhere, and the card at that place is your prediction.',
    how: 'As you lift the top half, your left fingers hold back the top card so it slides onto the lower half: it becomes the card “at the cut”.',
    need: [N.at('2D', 1)], arrange: (d) => onTop(d, ['2D']),
    steps: [
      { op: 'predict', solve: '2D', why: 'The top card: the 2♦.' },
      { op: 'mslip', solve: 1, why: 'Slip the top card onto the lower half as you lift.' }],
    goal: (S) => same(S.max.card, S.you.pred) });

  add({ id: 'math-1089', n: 'The 1089 Prediction', r: 'common',
    fx: 'Max makes a three-digit number from three cards and does some sums of his own. The answer is the number you wrote down first.',
    how: 'Reverse a three-digit number, subtract the smaller from the larger, then add that answer to its own reverse: the result is always 1089.',
    need: [N.none], steps: [
      { op: 'number', a: 1, b: 2000, t2: 'Write a number as your prediction.', solve: 1089, why: 'It’s always 1089.' },
      { op: 'mshuffle' }, { op: 'math1089' }],
    goal: (S) => S.you.num === S.max.n });

  add({ id: 'secret-shift', n: 'Secret Shift', r: 'common',
    fx: 'While you look away, Max moves some cards from the top of a new deck to the bottom. You glance at the deck and tell him how many.',
    how: 'The deck is in plain order from the A♠. The bottom card after his shift is the last card he moved, and its place in the order is the number.',
    need: [N.plain], steps: [
      { op: 'mnumber', a: 1, b: 12, secret: true }, { op: 'mtoptobottom' },
      { op: 'glimpse', where: 'bottom' },
      { op: 'number', a: 1, b: 52, t2: 'Tell Max how many cards he moved.', solve: (S) => plainIndex(S.you.key) + 1, why: 'A♠ = 1, 2♠ = 2 … K♠ = 13.' }],
    goal: (S) => S.you.num === S.max.n });

  add({ id: 'flip-two', n: 'Flip Two', r: 'common',
    fx: 'Ten cards face down. Max turns cards over two at a time while you look away, then covers one. You tell him whether it’s face up or face down.',
    how: 'Turning two cards changes the number of face-up cards by 0 or 2, so it always stays even. Count the face-up cards you can see: odd means the hidden card is face up.',
    need: [N.none], steps: [
      { op: 'mshuffle' }, { op: 'rowdown', n: 10 }, { op: 'flipany' },
      { op: 'option', t2: 'Is the covered card face up or face down?', opts: ['Face up', 'Face down'], solve: (S) => (S.row.filter((c, i) => i !== S.max.cover && c.up).length % 2 ? 0 : 1), why: 'Count the visible face-up cards. Odd: his card is face up. Even: face down.' }],
    goal: (S) => S.you.opt === (S.row[S.max.cover].up ? 0 : 1) });

  add({ id: 'plain-fours', n: 'Fours from a New Deck', r: 'common',
    fx: 'Max cuts a new deck as often as he likes. You count it into four piles of 13. The top cards are four of a kind.',
    how: 'In a plain deck the same value comes back every 13 cards. Cutting only moves the starting point.',
    need: [N.plainCycle], steps: [
      { op: 'mcut' }, { op: 'mcut' }, { op: 'mcut' },
      { op: 'deal13', why: 'Count exactly 13 into each pile without changing the order.' }, { op: 'turntops' }],
    goal: (S) => S.piles.length === 4 && S.piles.every((p) => p[0].r === S.piles[0][0].r) });

  add({ id: 'two-piles', n: 'Two Piles', r: 'common',
    fx: 'Max cuts the deck into two piles, moves a card from one pile to the other, and you put the piles together. You still find his card.',
    how: 'As you square the left pile, glimpse its bottom card. Max’s card goes on the right pile, and the left pile goes on top of it: your key card lands right above his card.',
    need: [N.none], steps: [
      { op: 'mshuffle' },
      { op: 'msplitcut' },
      { op: 'glimpse', where: 'pile0bottom', why: 'Glimpse the bottom card of the left pile: your key.' },
      { op: 'mpickpile' },
      { op: 'stackpiles', solve: 0, why: 'The left pile goes on top, so your key lands on his card.' },
      { op: 'mcut' },
      { op: 'tap', src: 'deck', solve: keyAfter, why: 'His card is right after your key card.' }],
    goal: gotIt });

  add({ id: 'glide-change', n: 'The Glide', r: 'common',
    fx: 'You show Max the bottom card and deal it face down. When he turns it over, it’s a different card.',
    how: 'The glide: your fingers pull the bottom card back a little, so you deal the card above it instead.',
    need: [N.none], steps: [{ op: 'mshuffle' }, { op: 'glide', solve: 0, why: 'Pull the bottom card back and deal the one above it.' }, { op: 'mturntabled' }],
    goal: (S) => !!S.shown && !same(S.shown, S.out) });

  add({ id: 'universe-spell', n: 'Card Universe', r: 'common',
    fx: 'Max shuffles the top part of the deck himself. Then he spells C-A-R-D U-N-I-V-E-R-S-E and turns up your prediction.',
    how: 'CARD UNIVERSE has 12 letters, so the card that’s 12th from the top always turns up. Max can shuffle the 11 cards above it as much as he likes.',
    need: [N.at('10S', 12)], arrange: (d) => put(d, '10S', 12),
    steps: [
      { op: 'predict', solve: '10S', why: 'The 12th card: the 10♠.' },
      { op: 'mshuffle', n: 11 },
      { op: 'spell', words: ['CARD UNIVERSE'] }],
    goal: outIsPred });

  /* =============================================================== RARE */
  add({ id: 'double-trouble', n: 'Double Trouble', r: 'rare',
    fx: 'Max takes two cards. They go back into the deck one at a time, with a cut after each, and you find both.',
    how: 'Two key cards. Glimpse the bottom card before each card goes back on top. Each of his cards ends up right after one of your keys.',
    need: [N.none], steps: [
      { op: 'mshuffle' },
      { op: 'glimpse', where: 'bottom', why: 'First key card. Remember it.' },
      { op: 'mpick', a: 10, b: 40 },
      { op: 'mpick', a: 10, b: 40, second: true, t2: 'Max takes a second card and remembers it too.' },
      { op: 'yreturn', opts: ['top', 'bottom', 'middle'], solve: 0, why: 'One card on top, under your first key.' },
      { op: 'mcut' },
      { op: 'glimpse', where: 'bottom', why: 'Second key card. Remember this one too.', key2: true },
      { op: 'yreturn', opts: ['top', 'bottom', 'middle'], solve: 0, why: 'The other card on top, under your second key.' },
      { op: 'mcut' },
      { op: 'tap', src: 'deck', k: 2, solve: (S) => [after(S, S.you.key1).id, after(S, S.you.key).id], check: (S, c) => new Set([].concat(c)).size === 2 && [].concat(c).every((x) => [after(S, S.you.key1).id, after(S, S.you.key).id].includes(x)), why: 'One card after each key card.' }],
    goal: (S) => (S.you.answers || []).length === 2 && [S.max.card, S.max.card2].every((m) => S.you.answers.some((a) => same(a, m))) });

  twentyOne('abracadabra', 'Abracadabra', 'rare', [{ op: 'spell', words: ['ABRACADABRA'], why: 'ABRACADABRA has 11 letters, and his card is 11th.' }], {
    fx: 'Max thinks of one of 21 cards. After three deals you spell the magic word, and his card appears on the last letter.',
    how: 'The 21-card trick: his pile always goes in the middle, so his card ends up 11th. A-B-R-A-C-A-D-A-B-R-A has exactly 11 letters.',
    goal: (S) => same(S.out, S.max.card) });

  add({ id: 'sum-ten', n: 'The Sum Force', r: 'rare',
    fx: 'Max shuffles, deals three piles counting up from random cards, adds up their values and counts down. He lands on your prediction.',
    how: 'However the values fall, the piles and the count always use up exactly 33 cards. Max always turns up the card that started 34th from the top, and his shuffle only mixes the cards above it.',
    need: [N.at('JD', 34)], arrange: (d) => put(d, 'JD', 34),
    steps: [
      { op: 'predict', solve: 'JD', why: 'The 34th card: the J♦.' },
      { op: 'mshuffle', n: 30 }, { op: 'maccum' },
      { op: 'mcountoff', n: 'sum', t2: 'Max adds up the three face-up values and deals that many cards.' },
      { op: 'mturn' }],
    goal: outIsPred });

  add({ id: 'thirteen-sum', n: 'Lucky Thirteen', r: 'rare',
    fx: 'Max makes two piles counting up to 13, adds their values and counts down to your prediction.',
    how: 'Each pile uses 14 minus its value. Two piles plus the count always use 28 cards, so Max lands on the 29th card.',
    need: [N.at('6H', 29)], arrange: (d) => put(d, '6H', 29),
    steps: [
      { op: 'predict', solve: '6H', why: 'The 29th card: the 6♥.' },
      { op: 'mshuffle', n: 20 }, { op: 'maccum', piles: 2, to: 13 },
      { op: 'mcountoff', n: 'sum', t2: 'Max adds up the two face-up values and deals that many cards.' }, { op: 'mturn' }],
    goal: outIsPred });

  add({ id: 'clock', n: 'The Clock', r: 'rare',
    fx: 'Max secretly takes some cards, one for each hour of a time he thinks of. You lay a clock of cards, and at his hour lies your prediction.',
    how: 'Your prediction starts 13th from the top. After Max removes his hour’s worth of cards, dealing 12 cards and laying them round the clock puts it exactly at his hour.',
    need: [N.at('4C', 13)], arrange: (d) => put(d, '4C', 13),
    steps: [
      { op: 'predict', solve: '4C', why: 'The 13th card: the 4♣.' },
      { op: 'mnumber', a: 1, b: 12, secret: true }, { op: 'mpocket' },
      { op: 'clock', why: 'Deal 12 cards first: this reverses them, which is what makes it work.' }, { op: 'mclock' }],
    goal: outIsPred });

  add({ id: 'secret-number', n: 'Max’s Secret Number', r: 'rare',
    fx: 'Max moves some cards from the bottom to the top while you look away. You deal and turn one card: its value is his secret number.',
    how: 'The top 13 cards run K, Q, J, 10 … A. His secret cards push them down, so the card you turn up 14th always shows how many he moved.',
    need: [{ t: 'The top 13 cards are K, Q, J, 10, 9 … 2, A from the top (any suits).', test: (d) => d.slice(0, 13).every((c, i) => c.r === 13 - i) }],
    arrange: (d) => { const top = []; for (let r = 13; r >= 1; r--) top.push(d.find((c) => c.r === r)); return top.concat(d.filter((c) => !top.includes(c))); },
    steps: [
      { op: 'mnumber', a: 1, b: 13, secret: true }, { op: 'mbottomtop' },
      { op: 'countoff', a: 1, b: 30, solve: 13, why: 'Deal 13 cards.' }, { op: 'turn' },
      { op: 'number', a: 1, b: 13, t2: 'Tell Max his number.', solve: (S) => S.out.r, why: 'The value of the card you turned is his number.' }],
    goal: (S) => S.you.num === S.max.n });

  add({ id: 'ace-assembly', n: 'Max Cuts to the Aces', r: 'rare',
    fx: 'Max cuts the deck into four piles and mixes cards between them by your instructions. Every pile ends with an Ace on top.',
    how: 'The four Aces start on top, so they end up on the right-hand pile. Process that pile last: its moves and deals put one Ace on every pile.',
    need: [{ t: 'The four Aces are the top four cards.', test: (d) => d.slice(0, 4).every((c) => c.r === 1) }], arrange: (d) => onTop(d, ['AS', 'AH', 'AC', 'AD']),
    steps: [
      { op: 'mcut4' },
      { op: 'process4', solve: [0, 1, 2, 3], check: (S, c) => c[3] === 3 && new Set(c).size === 4, why: 'Do the pile with the Aces (on the right) last.' }],
    goal: (S) => S.piles.every((p) => p[0].r === 1) });

  add({ id: 'royal-marriages', n: 'Royal Marriages', r: 'rare',
    fx: 'Four Kings and four Queens, cut by Max as often as he likes. Every King finds his Queen of the same suit.',
    how: 'Kings first, then Queens, both in the same suit order. Every card’s partner is 4 places further on, and cuts never change that. Cut the packet in half and pair the halves.',
    need: [{ t: 'Top 8 cards: K♠ K♥ K♣ K♦ Q♠ Q♥ Q♣ Q♦.', test: (d) => ids(d.slice(0, 8)).join() === 'KS,KH,KC,KD,QS,QH,QC,QD' }],
    arrange: (d) => onTop(d, ['KS', 'KH', 'KC', 'KD', 'QS', 'QH', 'QC', 'QD']),
    steps: [
      { op: 'take', n: 8 }, { op: 'mcut' }, { op: 'mcut' }, { op: 'mcut' },
      { op: 'halves', solve: 0, why: 'Cut, don’t deal: dealing reverses the cards.' }, { op: 'pairs' }],
    goal: (S) => S.piles.length === 4 && S.piles.every(([a, b]) => a.s === b.s && new Set([a.r, b.r]).size === 2 && [a.r, b.r].every((r) => r === 12 || r === 13)) });

  add({ id: 'spell-aces', n: 'Spelling the Aces', r: 'rare',
    fx: 'You spell each Ace by name, one card per letter, and each Ace turns up on its last letter.',
    how: 'A-C-E-O-F-C-L-U-B-S has 10 letters, so the A♣ goes 10th. Then add 11 for HEARTS, 11 for SPADES and 13 for DIAMONDS: 21st, 32nd and 45th.',
    need: SPELL_POS(1).map((p, i) => N.at(['AC', 'AH', 'AS', 'AD'][i], p)), arrange: (d) => placeAll(d, SPELL_POS(1).map((p, i) => [['AC', 'AH', 'AS', 'AD'][i], p])),
    steps: [{ op: 'spellaces', r: 1 }], goal: (S) => S.bee && S.bee.every(Boolean) });

  add({ id: 'spell-kings', n: 'Spelling the Kings', r: 'rare',
    fx: 'You spell each King by name, and every King appears on the last letter of its name.',
    how: 'KING OF CLUBS has 11 letters, HEARTS and SPADES add 12 each, DIAMONDS adds 14: the Kings go 11th, 23rd, 35th and 49th.',
    need: SPELL_POS(13).map((p, i) => N.at(['KC', 'KH', 'KS', 'KD'][i], p)), arrange: (d) => placeAll(d, SPELL_POS(13).map((p, i) => [['KC', 'KH', 'KS', 'KD'][i], p])),
    steps: [{ op: 'spellaces', r: 13 }], goal: (S) => S.bee && S.bee.every(Boolean) });

  add({ id: 'down-under', n: 'Down Under', r: 'rare',
    fx: 'Max deals a packet “down, under” until a single card is left. It’s your prediction.',
    how: 'With 16 cards and the first card dealt down, the last card left is always the 16th. It’s the Josephus count, a puzzle from ancient Rome.',
    need: [N.at('QH', 16)], arrange: (d) => put(d, 'QH', 16),
    steps: [
      { op: 'predict', solve: 'QH', why: 'The 16th card: the Q♥.' },
      { op: 'take', choose: true, solve: 16, why: 'Take 16 cards. With a power of two (8, 16, 32) the survivor is the last card.' }, { op: 'mdownunder', first: 'down' }],
    goal: outIsPred });

  add({ id: 'under-down', n: 'Under Down Ten', r: 'rare',
    fx: 'Max takes ten cards and deals them “under, down”. The one card that survives is your prediction.',
    how: `With 10 cards and the first card going under, the survivor is always card number ${survivor(10, 'under')} from the top.`,
    need: [N.at('KC', survivor(10, 'under'))], arrange: (d) => put(d, 'KC', survivor(10, 'under')),
    steps: [
      { op: 'predict', solve: 'KC', why: 'The K♣.' },
      { op: 'take', n: 10 }, { op: 'mdownunder', first: 'under' }],
    goal: outIsPred });

  add({ id: 'magic-elimination', n: 'Magic Elimination', r: 'rare',
    fx: 'Ten cards. Max spells M-A-G-I-C again and again, throwing away a card each time. The last card standing is your prediction.',
    how: `Spelling MAGIC moves five cards under, then one is dealt away. With ten cards that always leaves card number ${josephus(10, 5)}.`,
    need: [N.at('9H', josephus(10, 5))], arrange: (d) => put(d, '9H', josephus(10, 5)),
    steps: [
      { op: 'predict', solve: '9H', why: 'The 9♥.' },
      { op: 'take', n: 10 }, { op: 'eliminate', word: 'MAGIC' }],
    goal: outIsPred });

  add({ id: 'keep-halving', n: 'Keep Halving', r: 'rare',
    fx: 'Max deals a packet into two piles, throws one away, and repeats. The last card is your prediction.',
    how: `Dealing into two piles and keeping the right one is a fixed path: with 16 cards the survivor is always card number ${halvingPos(16)} from the top.`,
    need: [N.at('3S', halvingPos(16))], arrange: (d) => put(d, '3S', halvingPos(16)),
    steps: [{ op: 'predict', solve: '3S', why: 'The 3♠.' }, { op: 'take', n: 16 }, { op: 'halving' }],
    goal: outIsPred });

  add({ id: 'princess', n: 'The Princess Card', r: 'rare',
    fx: 'Max thinks of one of five court cards. You pocket one card without asking. When he looks again, his card is gone.',
    how: 'You don’t take his card at all. You hand back four different court cards. Max only remembered his own card, so the rest look the same to him.',
    need: [{ t: 'The top five cards are court cards (J, Q or K).', test: (d) => d.slice(0, 5).every((c) => c.r >= 11) }],
    arrange: (d) => onTop(d, ['KS', 'QH', 'JC', 'KD', 'QS']),
    steps: [
      { op: 'row', n: 5 }, { op: 'mprincess' },
      { op: 'princess', solve: (S) => S.deck.filter((c) => c.r >= 11 && !S.row.some((x) => same(x, c))).slice(0, 4).map((c) => c.id), check: (S, c) => c.length === 4 && c.every((id) => parse(id).r >= 11 && !S.row.some((x) => x.id === id)), why: 'Show him four other court cards, none of the five he saw.' }],
    goal: (S) => S.row.every((c) => c.r >= 11) && (S.you.shown || []).length === 4 && S.you.shown.every((c) => c.r >= 11 && !S.row.some((x) => same(x, c))) });

  add({ id: 'reversed', n: 'Reversed!', r: 'rare',
    fx: 'Max pushes his card into the deck. When you spread it, his card is the only one face up.',
    how: 'The bottom card is secretly face up. Turn the deck over while Max looks at his card, so it looks face down. He pushes his card into a deck that is upside down, and you turn it back.',
    need: [{ t: 'The bottom card is turned face up; all the others are face down.', test: (d) => d.length === 52 && d[51].up && d.slice(0, 51).every((c) => !c.up) }],
    arrange: (d) => { d[51].up = true; return d; },
    steps: [
      { op: 'mpick', a: 10, b: 40 },
      { op: 'flipdeck', solve: 0, why: 'Turn the deck over now. The face-up bottom card hides the rest.' },
      { op: 'mreturn', to: 'mid' },
      { op: 'flipdeck', t2: 'Put the deck behind your back for a second…', solve: 0, why: 'Turn it over again: now only his card is reversed.' },
      { op: 'fixbottom', solve: 0, why: 'Turn your bottom card back the right way.' },
      { op: 'spreadup', t2: 'Spread the deck on the table.' }],
    goal: (S) => { const u = S.deck.filter((c) => c.up); return u.length === 1 && same(u[0], S.max.card); } });

  add({ id: 'next-card', n: 'What Comes Next', r: 'rare',
    fx: 'Max cuts the deck and deals cards face up one by one. Before each card turns over, you name it.',
    how: 'The Si Stebbins stack: each card is 3 higher than the one before, with suits in the order ♣ ♥ ♠ ♦ (CHaSeD). Glimpse the bottom card after the cut and keep adding 3.',
    need: [{ t: 'The top 20 cards are a Si Stebbins run: each card 3 higher than the last (J=11, Q=12, K=13, then round to A), suits ♣ ♥ ♠ ♦ repeating.', test: (d) => d.slice(0, 20).every((c, i) => i === 0 || siNext(d[i - 1]).id === c.id) }],
    arrange: (d) => onTop(d, ids(siStack(20, 'AC'))),
    steps: [
      { op: 'mcut', a: 3, b: 12, t2: 'Max cuts off a few cards from the top and puts them underneath.' },
      { op: 'glimpse', where: 'bottom', why: 'The next card in the stack is on top.' },
      { op: 'names', solve: (S) => siNext(S.row.length ? S.row[S.row.length - 1] : S.you.key).id, why: '3 higher, next suit in ♣ ♥ ♠ ♦.' },
      { op: 'names', solve: (S) => siNext(S.row[S.row.length - 1]).id },
      { op: 'names', solve: (S) => siNext(S.row[S.row.length - 1]).id }],
    goal: (S) => (S.you.answers || []).length === 3 && S.you.answers.every(Boolean) });

  add({ id: 'royal-flush', n: 'Royal Flush', r: 'rare',
    fx: 'You deal four hands of poker. The last hand, yours, is a royal flush.',
    how: 'With four players your cards are every fourth card: 4th, 8th, 12th, 16th and 20th. Put the 10, J, Q, K and A of one suit there.',
    need: [4, 8, 12, 16, 20].map((p, i) => N.at(['10S', 'JS', 'QS', 'KS', 'AS'][i], p)), arrange: (d) => placeAll(d, [4, 8, 12, 16, 20].map((p, i) => [['10S', 'JS', 'QS', 'KS', 'AS'][i], p])),
    steps: [{ op: 'dealhands', hands: 4, each: 5 }],
    goal: (S) => { const h = S.piles[3]; return h.length === 5 && h.every((c) => c.s === h[0].s) && h.map((c) => c.r).sort((a, b) => a - b).join() === '1,10,11,12,13'; } });

  add({ id: 'lucky-twelve', n: 'Lucky Twelve', r: 'rare',
    fx: 'Max decides how many people play: 2, 3 or 4. Whatever he chooses, you deal yourself the A♠.',
    how: 'Your card comes every 2nd, 3rd or 4th card. 12 is a multiple of all three, so put the A♠ 12th and deal 12 cards.',
    need: [N.at('AS', 12)], arrange: (d) => put(d, 'AS', 12),
    steps: [{ op: 'mnumber', a: 2, b: 4 }, { op: 'dealhands', hands: 'n', each: { total: 12 } }],
    goal: (S) => S.piles[S.piles.length - 1].some((c) => c.id === 'AS') });

  add({ id: 'pick-a-pile', n: 'Pick a Pile', r: 'rare',
    fx: 'Four piles. Max points to piles as he likes, and the pile he ends up with has your prediction at the bottom.',
    how: 'The magician’s choice with piles: when he points to your pile he keeps it, otherwise that pile goes away. Your card is the first card dealt, at the bottom of the first pile.',
    need: [N.at('10H', 1)], arrange: (d) => onTop(d, ['10H']),
    steps: [
      { op: 'predict', solve: '10H', why: 'The top card: the 10♥.' },
      { op: 'deal', piles: 4, n: 20, aside: true, why: 'The first card dealt ends up at the bottom of the first pile.' },
      ...[0, 1, 2].flatMap(() => [
        { op: 'mpointpile', when: (S) => S.piles.length > 1 },
        { op: 'equipile', when: (S) => S.piles.length > 1, solve: (S) => (S.piles[S.max.pt].some((c) => same(c, S.you.pred)) ? 0 : 1), why: 'If he points to your pile he keeps it; if not, it goes away.' }]),
      { op: 'flipbottom' }],
    goal: outIsPred });

  add({ id: 'gemini-twins', n: 'Gemini Twins', r: 'rare',
    fx: 'You lay out two cards face up. Max deals and stops twice, dropping one card in each time. Next to each of them is its twin.',
    how: 'The twins wait on the top and bottom of the deck. The first drop puts the bottom card next to your first card; the second puts the old top card next to the second.',
    need: [N.at('9C', 1), N.at('5H', -1)], arrange: (d) => onBottom(onTop(d, ['9C']), ['5H']),
    steps: [
      { op: 'takeout', t2: 'Take out the mate of the bottom card and lay it face up.', solve: '5D', why: 'The 5♥ is on the bottom: take out the 5♦.' },
      { op: 'mstopdeal', a: 8, b: 25 }, { op: 'mmarker' },
      { op: 'takeout', t2: 'Take out the mate of the old top card and lay it face up.', solve: '9S', why: 'The 9♣ was on top: take out the 9♠.' },
      { op: 'mstopdeal', a: 5, b: 15 }, { op: 'mmarker' },
      { op: 'tap', src: 'deck', k: 2, t2: 'Tap the card above each face-up card.', solve: (S) => S.deck.filter((c) => c.up).map((m) => before(S, m).id), check: (S, c) => { const want = S.deck.filter((x) => x.up).map((m) => before(S, m).id); return [].concat(c).length === 2 && want.every((w) => [].concat(c).includes(w)); }, why: 'Each twin is right above a face-up card.' }],
    goal: (S) => { const ups = S.deck.filter((c) => c.up); return ups.length === 2 && ups.every((m) => mate(before(S, m), m) && (S.you.answers || []).some((a) => same(a, before(S, m)))); } });

  add({ id: 'hindu-glimpse', n: 'The Hindu Glimpse', r: 'rare',
    fx: 'Max stops your Hindu shuffle and looks at a card. You shuffle on, and name his card.',
    how: 'When you show him the card, tilt the packet just enough to glimpse it yourself.',
    need: [N.none], steps: [
      { op: 'mshuffle' },
      { op: 'hinduglimpse', solve: 0, why: 'Tilt and glimpse while he looks.' },
      { op: 'name', solve: (S) => S.you.key?.id || 'AS', why: 'Name the card you glimpsed.' }],
    goal: gotIt });

  nineForce('twenties', 'The Twenties', 'rare', 20, 29, 18, '6S');

  add({ id: 'odds-evens', n: 'Odds and Evens', r: 'rare',
    fx: 'Max takes a card from the top part of the deck and pushes it into the bottom part. You spot it at once.',
    how: 'The even cards (2, 4, 6, 8, 10, Q) are on top and the odd cards (A, 3, 5, 7, 9, J, K) below. His even card is the only even card among the odd ones.',
    need: [{ t: 'The top 24 cards are the even values (2, 4, 6, 8, 10, Q); the 28 odd values (A, 3, 5, 7, 9, J, K) are below.', test: (d) => ok52(d) && d.slice(0, 24).every((c) => c.r % 2 === 0) && d.slice(24).every((c) => c.r % 2 === 1) }],
    arrange: (d) => d.filter((c) => c.r % 2 === 0).concat(d.filter((c) => c.r % 2 === 1)),
    steps: [
      { op: 'mpick', a: 1, b: 24, t2: 'You spread the top part for Max. He takes a card and remembers it.' },
      { op: 'yreturn', opts: ['tophalf', 'bothalf'], solve: 1, why: 'Into the bottom part, among the odd cards.' },
      { op: 'mcut' },
      { op: 'tap', src: 'deck', solve: (S) => S.deck.find((c) => c.r % 2 === 0 && after(S, c).r % 2 === 1 && before(S, c).r % 2 === 1)?.id, why: 'Look for an even card with odd cards on both sides.' }],
    goal: gotIt });

  const binaryPiles = (id, n, r, size, rounds) => add({ id, n, r, need: [N.none],
    fx: `Max names a number from 1 to ${size} and thinks of one of ${size} cards. He only tells you which pile his card is in, ${rounds} times, and then finds it himself at his number.`,
    how: `Each time, you put his pile in the place that matches his number in binary (top = 0, bottom = 1), starting with the last digit. Write the number minus 1 in binary first: with ${rounds} deals his card ends exactly at his number.`,
    steps: [
      { op: 'mnumber', a: 1, b: size }, { op: 'mshuffle' },
      { op: 'deal', piles: 2, n: size, up: true, aside: true },
      { op: 'mthink' },
      ...Array.from({ length: rounds }, (_, k) => [
        { op: 'mpoint' },
        { op: 'gather', solve: (S) => placeAt(S, ((S.max.n - 1) >> (S.gathers || 0)) & 1), check: (S, c) => c[((S.max.n - 1) >> (S.gathers || 0)) & 1] === S.max.pile, why: 'Digit 0 (from the right): his pile on top. Digit 1: his pile underneath.' },
        ...(k < rounds - 1 ? [{ op: 'deal', piles: 2, up: true }] : [])]).flat(),
      { op: 'mcountto' }],
    goal: (S) => same(S.out, S.max.card) });
  binaryPiles('yes-no', 'Yes or No', 'rare', 16, 4);

  add({ id: 'mental-monte', n: 'Mental Monte', r: 'rare',
    fx: 'Three cards. Max thinks of one, swaps the other two in secret, then swaps cards as much as he likes, telling you which places. You still know his card.',
    how: 'Follow where the cards should be if there had been no secret swap. His card is the only one in the place you expect: the other two were swapped behind your back.',
    need: [N.none], steps: [
      { op: 'mshuffle' }, { op: 'row', n: 3, why: 'Remember the three cards from left to right.' }, { op: 'rowfacedown' },
      { op: 'mthink' }, { op: 'mswapsecret' }, { op: 'mswaps', why: 'Track his announced swaps on the order you remember.' }, { op: 'turnrow' },
      { op: 'tap', src: 'row', solve: (S) => { const exp = S.row0.slice(); for (const [a, b] of S.swaps) [exp[a], exp[b]] = [exp[b], exp[a]]; return S.row.find((c, i) => c.id === exp[i])?.id; }, why: 'His card is the one that is where you expected it.' }],
    goal: gotIt });

  add({ id: 'love-ritual', n: 'Torn Lovers', r: 'rare',
    fx: 'Max tears four cards in half and mixes the halves himself. He keeps one half hidden; the bottom half is its perfect match.',
    how: 'The eight halves repeat: every half’s partner is four places further on. Spelling only cuts them. Putting the top three into the middle makes the new top and the bottom half a matching pair.',
    need: [N.none], steps: [
      { op: 'mshuffle' }, { op: 'tear' }, { op: 'mspellname' }, { op: 'mspellword', word: 'MAGIC' },
      { op: 'top3mid', solve: 0, why: 'Into the middle, not to the bottom.' },
      { op: 'hidetop' }, { op: 'showlast' }],
    goal: (S) => S.row.length === 2 && same(S.row[0], S.row[1]) && S.row[0].half !== S.row[1].half });

  add({ id: 'remainders', n: 'Remainder Mind Reader', r: 'rare',
    fx: 'Max secretly takes up to 60 cards’ worth of a number in his head, deals into piles of 3, 4 and 5, and only tells you what’s left over. You tell him his number.',
    how: 'The left-overs for 3, 4 and 5 pin down every number up to 60. Find the number that leaves the same remainders.',
    need: [N.none], steps: [
      { op: 'mnumber', a: 1, b: 52, secret: true }, { op: 'mtakecards' }, { op: 'mremainders' },
      { op: 'number', a: 1, b: 60, t2: 'Tell Max his number.', solve: (S) => { for (let n = 1; n <= 60; n++) if (n % 3 === S.rems[0] && n % 4 === S.rems[1] && n % 5 === S.rems[2]) return n; return 1; }, why: 'Count through the numbers that leave his remainder for 5, and check them against 3 and 4.' }],
    goal: (S) => S.you.num === S.max.n });

  add({ id: 'think-number', n: 'Think of a Number', r: 'rare',
    fx: 'Max secretly looks at the card at a number he thinks of. You deal a few cards, and he counts straight to it.',
    how: 'Dealing 10 cards and putting them back reverses them, so his card moves from his number to 11 minus his number. Counting from his number up to 10 lands on it.',
    need: [N.none], steps: [
      { op: 'mshuffle' }, { op: 'mnumber', a: 1, b: 10, secret: true }, { op: 'mlook' },
      { op: 'countoff', a: 1, b: 20, solve: 10, why: 'Deal exactly 10 cards.' }, { op: 'restack' }, { op: 'mcountup' }],
    goal: (S) => same(S.out, S.max.card) });

  add({ id: 'last-card', n: 'The Last Card Wins', r: 'rare',
    fx: 'You and Max take turns removing 1, 2 or 3 of 21 cards. Whoever takes the last card wins, and Max never wins.',
    how: 'Always leave a multiple of 4. Start by taking 1 (leaving 20); after that, take 4 minus whatever Max took.',
    need: [N.none], steps: [
      { op: 'mshuffle' }, { op: 'nimstart' },
      ...Array.from({ length: 11 }, () => [
        { op: 'nimyou', when: (S) => S.nim > 0 && S.nimLast !== 'you', solve: (S) => S.nim % 4 || 1, why: 'Leave a multiple of 4.' },
        { op: 'nimmax', when: (S) => S.nim > 0 && S.nimLast === 'you' }]).flat()],
    goal: (S) => S.nim === 0 && S.nimLast === 'you' });

  add({ id: 'perfect-mix', n: 'Perfect Mix', r: 'rare',
    fx: 'Max sees that the reds and blacks are separated. You give the deck a single shuffle and deal pairs: every pair is one red and one black.',
    how: 'A perfect faro shuffle weaves the two halves together card by card, so a red half and a black half alternate perfectly.',
    need: [{ t: 'The top 26 cards are all red; the bottom 26 are all black.', test: (d) => ok52(d) && d.slice(0, 26).every(red) && d.slice(26).every((c) => !red(c)) }],
    arrange: (d) => d.filter(red).concat(d.filter((c) => !red(c))),
    steps: [
      { op: 'faro', solve: 0, check: () => true, why: 'Either faro works: both alternate the colours.' },
      { op: 'groups', k: 2 }],
    goal: pairsOK });

  /* =============================================================== EPIC */
  add({ id: 'countdown', n: 'Countdown', r: 'epic',
    fx: 'Max deals four piles, counting down from 10 and stopping when a card matches the count. He adds up the stopping cards and counts down to your prediction.',
    how: 'Every pile uses 11 cards minus its stopping value. Four piles plus the final count always use 44 cards, so Max always arrives at the 45th card.',
    need: [N.at('7C', 45)], arrange: (d) => put(d, '7C', 45),
    steps: [
      { op: 'predict', solve: '7C', why: 'The 45th card: the 7♣ (8th from the bottom).' },
      { op: 'mshuffle', n: 40 }, { op: 'mcountdown' },
      { op: 'mcountoff', n: 'sum', t2: 'Max adds up the stopping values and deals that many cards.' }, { op: 'mturn' }],
    goal: outIsPred });

  add({ id: 'thirteen-piles', n: 'Thirteen Piles', r: 'epic',
    fx: 'Max deals piles counting up to 13, keeps three of them and hands you the rest. You tell him the total of his three hidden bottom cards.',
    how: 'Each pile has 14 minus its bottom value. Three piles leave you 10 cards plus the total, so count your cards and subtract 10.',
    need: [N.none], steps: [
      { op: 'mshuffle' }, { op: 'mpiles13' },
      { op: 'number', a: 0, b: 60, t2: 'Count your cards and tell Max the total of his three bottom cards.', solve: (S) => S.deck.length - 10, why: 'Your cards minus 10.' }],
    goal: (S) => S.you.num === S.max.sum });

  add({ id: 'gilbreath-pairs', n: 'Red and Black Pairs', r: 'epic',
    fx: 'Max deals half the deck into a pile and riffle shuffles it into the rest himself. Yet every pair of cards from the top is one red and one black.',
    how: 'The Gilbreath principle: if the colours alternate and the deck is dealt into a pile (which reverses it) and then riffled, every pair still holds one of each colour.',
    need: [{ t: 'The colours alternate through the whole deck: red, black, red, black…', test: (d) => ok52(d) && colorsAlternate(d) }], arrange: (d) => interleaveColors(d),
    steps: [{ op: 'mstopdeal', a: 18, b: 34, t2: 'Max deals about half the deck into a pile.' }, { op: 'mriffle' }, { op: 'groups', k: 2 }],
    goal: pairsOK });

  add({ id: 'color-psychic', n: 'Colour Psychic', r: 'epic',
    fx: 'After Max riffle shuffles, he turns cards over one at a time. Every second card, you call its colour before he turns it.',
    how: 'Gilbreath again: after the deal and riffle, every pair from the top is one red and one black. Once you see the first card of a pair, you know the second.',
    need: [{ t: 'The colours alternate through the whole deck: red, black, red, black…', test: (d) => ok52(d) && colorsAlternate(d) }], arrange: (d) => interleaveColors(d),
    steps: [{ op: 'mstopdeal', a: 18, b: 34, t2: 'Max deals about half the deck into a pile.' }, { op: 'mriffle' },
      ...Array.from({ length: 5 }, () => [{ op: 'mturnone' }, { op: 'callcolor', solve: (S) => (red(S.row[S.row.length - 1]) ? 1 : 0), why: 'The opposite colour of the card Max just turned.' }]).flat()],
    goal: (S) => (S.you.answers || []).length === 5 && S.you.answers.every(Boolean) });

  add({ id: 'rising-sequences', n: 'One Riffle Too Many', r: 'epic',
    fx: 'Max riffle shuffles a new deck once, then pushes the top card into the middle. You spread the deck and find it.',
    how: 'One riffle leaves two runs of cards still in order, woven together. Max’s card doesn’t fit either run, so it stands out.',
    need: [N.plain], steps: [
      { op: 'mriffle1' }, { op: 'mtake' },
      { op: 'mreturn', to: 'mid', a: 10, b: 40 },
      { op: 'tap', src: 'deck', solve: (S) => { const d = S.deck; for (const c of d) { const rest = d.filter((x) => x !== c); const runs = []; for (const x of rest) { const r = runs.find((q) => plainIndex(q[q.length - 1]) === plainIndex(x) - 1); if (r) r.push(x); else runs.push([x]); } if (runs.length <= 2) return c.id; } return d[0].id; }, why: 'Follow the two runs (A♠, 2♠, 3♠… and the second half’s run). The card that fits neither is his.' }],
    goal: gotIt });

  add({ id: 'si-name', n: 'Si Stebbins Mind Reader', r: 'epic',
    fx: 'Max cuts off a packet and looks at its bottom card. You glance at the deck and name his card.',
    how: 'In the Si Stebbins stack every card is 3 higher than the one before, suits ♣ ♥ ♠ ♦. The card under his packet is one step after his card, so go back one step: 3 lower, previous suit.',
    need: [{ t: 'The top 20 cards are a Si Stebbins run (each card 3 higher, suits ♣ ♥ ♠ ♦).', test: (d) => d.slice(0, 20).every((c, i) => i === 0 || siNext(d[i - 1]).id === c.id) }],
    arrange: (d) => onTop(d, ids(siStack(20, 'AC'))),
    steps: [
      { op: 'mlift', a: 3, b: 15 },
      { op: 'glimpse', where: 'top' },
      { op: 'name', solve: (S) => siNext(S.you.key, -1).id, why: '3 lower and the previous suit (♣ ← ♥ ← ♠ ← ♦ ← ♣).' }],
    goal: gotIt });

  add({ id: 'spelling-bee', n: 'Spelling Bee', r: 'epic',
    fx: 'Thirteen cards. You spell A-C-E and the Ace appears, then T-W-O and the Two, all the way to K-I-N-G.',
    how: 'The 13 cards are set in a special order, worked out backwards from the spelling. For each letter one card goes under; the card on the last letter is the value you spelled.',
    need: [{ t: 'The top 13 cards, from the top: ' + beeOrder.map((r) => E.RN[r]).join(', ') + ' (any suits).', test: (d) => d.slice(0, 13).every((c, i) => c.r === beeOrder[i]) }],
    arrange: (d) => { const top = beeOrder.map((r) => d.find((c) => c.r === r && c.s === 'H')); return top.concat(d.filter((c) => !top.includes(c))); },
    steps: [{ op: 'take', n: 13 }, { op: 'spellbee' }], goal: (S) => S.bee && S.bee.length === 13 && S.bee.every(Boolean) });

  add({ id: 'australian', n: 'Australian Survivor', r: 'epic',
    fx: 'Max chooses how many cards to deal “down, under”. Whatever he says, the last card left is the one he picked earlier.',
    how: 'For n cards, the survivor of a down-under deal sits at 2 × (n − the biggest power of 2 not above n). If n is a power of 2 it’s the last card. Put his card there.',
    need: [N.none], steps: [
      { op: 'mshuffle' }, { op: 'mpick', a: 20, b: 45 },
      { op: 'mnumber', a: 10, b: 20 },
      { op: 'take', choose: true, solve: (S) => S.max.n - 1, why: 'One card fewer than his number: his card makes it complete.' },
      { op: 'place', max: 20, solve: (S) => survivor(S.max.n, 'down'), why: 'Work out the survivor position for his number.' },
      { op: 'mdownunder', first: 'down' }],
    goal: (S) => same(S.out, S.max.card) });

  add({ id: 'ambitious', n: 'Ambitious Card', r: 'epic',
    fx: 'Max’s card is pushed into the middle of the deck, and it jumps right back to the top.',
    how: 'Control his card to the top, then put one card above it. A double lift shows his card “on top”; you push the real top card into the middle, and his card really is on top.',
    need: [N.none], steps: [
      { op: 'mshuffle' }, { op: 'mpick', a: 10, b: 40 }, { op: 'mreturn', to: 'mid' },
      { op: 'control', solve: 0, why: 'Cut at your break: his card goes to the top.' },
      { op: 'runone', solve: 0, why: 'One card on top of his.' },
      { op: 'show', solve: 1, t2: 'Show Max his card on top.', why: 'Double lift: you show the second card, his.' },
      { op: 'insert' }, { op: 'turn' }],
    goal: (S) => same(S.shown, S.max.card) && same(S.out, S.max.card) && S.dbl });

  add({ id: 'your-number', n: 'Your Card at Your Number', r: 'epic',
    fx: 'Max loses his card in the deck and names any number. He counts down, and his card is right there.',
    how: 'Find his card with your key card while you “look through” the deck, then cut so that it lands at his number: the card that many minus one places above his card goes on top.',
    need: [N.none], steps: [
      { op: 'mshuffle' }, { op: 'glimpse', where: 'bottom' }, { op: 'mpick', a: 15, b: 38 },
      { op: 'yreturn', opts: ['top', 'bottom', 'middle'], solve: 0 }, { op: 'mcut' },
      { op: 'mnumber', a: 5, b: 20 },
      { op: 'secretcut', solve: (S) => after(S, S.you.key, 1 - (S.max.n - 1)).id, why: 'His card is after your key. Count back (his number − 1) cards and cut that card to the top.' },
      { op: 'mcountto' }],
    goal: (S) => same(S.out, S.max.card) });

  add({ id: 'mirror-mates', n: 'Mirror Mates', r: 'epic',
    fx: 'You give the deck perfect shuffles. Then you deal from the top and the bottom at the same time: every pair is a perfect match.',
    how: 'A stay-stack: the bottom half mirrors the top half (card 1 and card 52 are mates, 2 and 51…). Perfect faro shuffles, in or out, never break the mirror.',
    need: [{ t: 'The deck is mirrored: the bottom card is the mate of the top card, the second from the bottom is the mate of the second card, and so on.', test: (d) => ok52(d) && d.every((c, i) => mate(c, d[51 - i])) }],
    arrange: (d) => { const top = d.filter((c) => c.s === 'S' || c.s === 'H'); return top.concat(top.slice().reverse().map((c) => d.find((x) => mate(x, c)))); },
    steps: [{ op: 'faro', check: () => true, solve: 0 }, { op: 'faro', check: () => true, solve: 1 }, { op: 'faro', check: () => true, solve: 0 }, { op: 'mirror' }],
    goal: (S) => S.piles.length === 26 && S.piles.every(([a, b]) => mate(a, b)) });

  add({ id: 'fourteen', n: 'Fourteen', r: 'epic',
    fx: 'Perfect shuffles, then pairs from both ends of the deck. Every single pair adds up to 14.',
    how: 'The bottom half mirrors the top half with values that add to 14: A with K, 2 with Q, 3 with J… 7 with 7. Faro shuffles keep the mirror.',
    need: [{ t: 'The deck is mirrored so that the top and bottom cards add to 14 (A=1 up to K=13), then the second and second-from-bottom, and so on.', test: (d) => ok52(d) && d.every((c, i) => c.r + d[51 - i].r === 14) }],
    arrange: (d) => { const top = [], used = new Set(); for (const c of d) { if (used.has(c.id)) continue; const m = d.find((x) => !used.has(x.id) && x !== c && x.r + c.r === 14); if (!m) continue; used.add(c.id); used.add(m.id); top.push([c, m]); } return top.map((p) => p[0]).concat(top.map((p) => p[1]).reverse()); },
    steps: [{ op: 'faro', check: () => true, solve: 0 }, { op: 'faro', check: () => true, solve: 0 }, { op: 'mirror' }],
    goal: (S) => S.piles.length === 26 && S.piles.every(([a, b]) => a.r + b.r === 14) });

  add({ id: 'four-kind-si', n: 'Four of a Kind', r: 'epic',
    fx: 'Max cuts the deck as often as he wants. You count it into four piles of 13, and the top cards are four of a kind.',
    how: 'In a full Si Stebbins stack the same value comes back every 13 cards. Complete cuts don’t change that.',
    need: [{ t: 'The whole deck is a Si Stebbins stack (each card 3 higher than the one above, suits ♣ ♥ ♠ ♦).', test: (d) => ok52(d) && d.every((c, i) => siNext(c).id === d[(i + 1) % 52].id) }],
    arrange: () => siStack(52, 'AC'),
    steps: [{ op: 'mcut' }, { op: 'mcut' }, { op: 'mcut' }, { op: 'deal13' }, { op: 'turntops' }],
    goal: (S) => S.piles.every((p) => p[0].r === S.piles[0][0].r) });

  add({ id: 'si-flush', n: 'Flush Royale', r: 'epic',
    fx: 'Max cuts the deck, and you deal four hands of poker. Every single hand is a flush.',
    how: 'The Si Stebbins suits repeat ♣ ♥ ♠ ♦, so every fourth card has the same suit. Each player gets every fourth card.',
    need: [{ t: 'The whole deck is a Si Stebbins stack (each card 3 higher than the one above, suits ♣ ♥ ♠ ♦).', test: (d) => ok52(d) && d.every((c, i) => siNext(c).id === d[(i + 1) % 52].id) }],
    arrange: () => siStack(52, 'AC'),
    steps: [{ op: 'mcut' }, { op: 'mcut' }, { op: 'dealhands', hands: 4, each: 5 }],
    goal: (S) => S.piles.every((h) => h.every((c) => c.s === h[0].s)) });

  binaryPiles('yes-no-32', 'Thirty-Two Questions', 'epic', 32, 5);

  add({ id: 'stack-count', n: 'How Many? (Si Stebbins)', r: 'epic',
    fx: 'Max cuts off a packet from a deck that looks shuffled. You glance at the next card and tell him how many cards he holds.',
    how: 'The deck is a Si Stebbins stack starting with the A♣. From the card you see, work out how many steps it is from the A♣: the suit gives the step count modulo 4, the value (×3) modulo 13.',
    need: [{ t: 'The whole deck is a Si Stebbins stack starting with the A♣ on top.', test: (d) => ok52(d) && d.every((c, i) => c.id === siStack(52, 'AC')[i].id) }],
    arrange: () => siStack(52, 'AC'),
    steps: [{ op: 'mlift', a: 5, b: 30 }, { op: 'glimpse', where: 'top' },
      { op: 'number', a: 1, b: 52, t2: 'Tell Max how many cards he cut off.', solve: (S) => siPos(parse('AC'), S.you.key), why: 'Count the Si Stebbins steps from the A♣ to the card you saw.' }],
    goal: (S) => S.you.num === S.max.n });

  add({ id: 'magic-square', n: 'Magic Square', r: 'epic',
    fx: 'Sixteen cards in a square. Max picks four, one from every row and column, any way he likes. Their total is your prediction.',
    how: 'Every value in the square is a row number plus a column number. Picking one card per row and column always adds the same row numbers and column numbers: 28.',
    need: [{ t: 'The top 16 cards, row by row, have the values: ' + SQUARE.map((r) => r.join(' ')).join(' / ') + '.', test: (d) => d.slice(0, 16).every((c, i) => c.r === SQUARE[Math.floor(i / 4)][i % 4]) }],
    arrange: (d) => { const top = []; for (const v of SQUARE.flat()) top.push(d.find((c) => c.r === v && !top.includes(c))); return top.concat(d.filter((c) => !top.includes(c))); },
    steps: [{ op: 'number', a: 1, b: 60, t2: 'Write a number as your prediction.', solve: 28, why: 'It’s always 28.' }, { op: 'square' }, { op: 'msquare' }],
    goal: (S) => S.you.num === S.max.sum });

  add({ id: 'bottom-deal', n: 'The Gambler’s Bottom Deal', r: 'epic',
    fx: 'You deal four hands of poker and take all four Aces for yourself.',
    how: 'The four Aces wait on the bottom. Every time you reach your own card, deal it from the bottom.',
    need: [{ t: 'The four Aces are the bottom four cards.', test: (d) => d.slice(-4).every((c) => c.r === 1) }], arrange: (d) => onBottom(d, ['AS', 'AH', 'AC', 'AD']),
    steps: [{ op: 'mshuffle', n: 40 }, ...Array.from({ length: 4 }, () => ({ op: 'bottomdeal', solve: 0, why: 'Your own card comes from the bottom.' }))],
    goal: (S) => S.piles[3].length === 4 && S.piles[3].every((c) => c.r === 1) });

  add({ id: 'ace-magnet', n: 'Ace Magnet', r: 'epic',
    fx: 'Max chooses 2, 3 or 4 players. You deal out most of the deck, and the four Aces all come to you.',
    how: 'Your cards are every 2nd, 3rd or 4th card. 12, 24, 36 and 48 are multiples of all three, so put the Aces there and deal 48 cards.',
    need: [12, 24, 36, 48].map((p, i) => N.at(['AS', 'AH', 'AC', 'AD'][i], p)), arrange: (d) => placeAll(d, [12, 24, 36, 48].map((p, i) => [['AS', 'AH', 'AC', 'AD'][i], p])),
    steps: [{ op: 'mnumber', a: 2, b: 4 }, { op: 'dealhands', hands: 'n', each: { total: 48 } }],
    goal: (S) => S.piles[S.piles.length - 1].filter((c) => c.r === 1).length === 4 });

  /* =============================================================== LEGENDARY */
  add({ id: 'twenty-seven', n: 'The 27-Card Trick', r: 'legendary', need: [N.none],
    fx: 'Max names a number from 1 to 27 and thinks of a card. Three deals later, he counts to his number and finds his own card.',
    how: 'Write his number minus 1 in base 3 (three digits). Each round, put his pile on top for 0, in the middle for 1, at the bottom for 2: the last digit first, the first digit last.',
    steps: [
      { op: 'mnumber', a: 1, b: 27 }, { op: 'mshuffle' },
      { op: 'deal', piles: 3, n: 27, up: true, aside: true }, { op: 'mthink' },
      ...[0, 1, 2].flatMap((k) => [{ op: 'mpoint' },
        { op: 'gather', solve: (S) => placeAt(S, Math.floor((S.max.n - 1) / 3 ** (S.gathers || 0)) % 3), check: (S, c) => c[Math.floor((S.max.n - 1) / 3 ** (S.gathers || 0)) % 3] === S.max.pile, why: 'Digit 0: his pile on top. 1: in the middle. 2: at the bottom.' },
        ...(k < 2 ? [{ op: 'deal', piles: 3, up: true }] : [])]),
      { op: 'mcountto' }],
    goal: (S) => same(S.out, S.max.card) });

  add({ id: 'mutus', n: 'Mutus Nomen', r: 'legendary', need: [N.none],
    fx: 'Max memorises one of ten pairs. You lay out all twenty cards, he tells you which rows hold his two cards, and you point to both.',
    how: 'The four secret words MUTUS NOMEN DEDIT COCIS use ten letters, each exactly twice. Each pair goes on one letter. Two rows share just one letter; a single row has one double letter.',
    steps: [
      { op: 'mshuffle' }, { op: 'dealpairs' }, { op: 'mpairs' }, { op: 'mutus' }, { op: 'mpoint2' },
      { op: 'tap', src: 'piles', k: 2, solve: (S) => { const W = ['MUTUS', 'NOMEN', 'DEDIT', 'COCIS'], [a, b] = S.max.rows; let ch; if (a === b) ch = W[a].split('').find((x, i, arr) => arr.indexOf(x) !== i); else ch = W[a].split('').find((x) => W[b].includes(x)); const out = []; W.forEach((w, r) => w.split('').forEach((x, col) => { if (x === ch) out.push(S.piles[r][col].id); })); return out; },
        check: (S, c) => [].concat(c).length === 2 && [S.max.card, S.max.card2].every((m) => [].concat(c).includes(m.id)), why: 'Find the letter that both rows share (or the double letter of one row).' }],
    goal: (S) => (S.you.answers || []).length === 2 && [S.max.card, S.max.card2].every((m) => S.you.answers.some((a) => same(a, m))) });

  const gilbreathK = (id, n, k, key, fx, how, need, arrange) => add({ id, n, r: 'legendary', fx, how, need, arrange,
    steps: [{ op: 'mstopdeal', a: 18, b: 34, t2: 'Max deals about half the deck into a pile.' }, { op: 'mriffle' }, { op: 'groups', k }],
    goal: (S) => S.piles.length === 52 / k && S.piles.every((g) => new Set(g.map(key)).size === k) });
  gilbreathK('gilbreath-suits', 'Four-Suit Shuffle', 4, (c) => c.s,
    'Max deals and riffle shuffles the deck himself. You deal it into groups of four: every group has one card of each suit.',
    'Gilbreath’s second principle: if the suits repeat in a fixed cycle, a deal and one riffle keep every group of four complete.',
    [{ t: 'The suits repeat ♣ ♥ ♠ ♦ through the whole deck.', test: (d) => ok52(d) && d.every((c, i) => c.s === ['C', 'H', 'S', 'D'][i % 4]) }],
    (d) => siStack(52, 'AC'));
  gilbreathK('gilbreath-ranks', 'The Perfect Run', 13, (c) => c.r,
    'Max riffle shuffles the deck himself. You split it into four groups of 13: every group holds exactly one card of every value, Ace to King.',
    'Gilbreath’s principle with values: the deck repeats A to K four times. After a deal and one riffle, every 13 cards still contain all 13 values.',
    [{ t: 'The values repeat A, 2, 3 up to K four times through the deck.', test: (d) => ok52(d) && d.every((c, i) => c.r === (i % 13) + 1) }],
    (d) => { const out = []; for (const s of E.SUITS) for (let r = 1; r <= 13; r++) out.push(mk(r, s)); return out; });

  add({ id: 'cato', n: 'Cut and Turn Over', r: 'legendary',
    fx: 'Max mixes ten cards face up and face down in a crazy way. You make one quick adjustment: all the reds are face up and all the blacks face down.',
    how: 'Bob Hummer’s principle. If the colours alternate, cutting and turning the top two cards over never changes one hidden fact. Turning over every second card brings it out: one colour all faces one way.',
    need: [{ t: 'The top 10 cards alternate red, black, red, black…', test: (d) => colorsAlternate(d, 10) }], arrange: (d) => interleaveColors(d),
    steps: [{ op: 'take', n: 10 }, { op: 'mcato' }, { op: 'everyother', solve: 0, why: 'Turn over every second card.' }, { op: 'spreadup' }],
    goal: (S) => { const r = S.deck.filter(red), b = S.deck.filter((c) => !red(c)); return r.every((c) => c.up === r[0].up) && b.every((c) => c.up === !r[0].up); } });

  add({ id: 'hummer-mystery', n: 'Hummer’s Mystery Card', r: 'legendary',
    fx: 'Max secretly turns one card over and then mixes the packet his way. After one adjustment, his card is the only one facing the wrong way.',
    how: 'Hummer’s principle: after you turn over every second card, the reds face one way and the blacks the other, except the card Max reversed.',
    need: [{ t: 'The top 10 cards alternate red, black, red, black…', test: (d) => colorsAlternate(d, 10) }], arrange: (d) => interleaveColors(d),
    steps: [{ op: 'take', n: 10 }, { op: 'mreverse' }, { op: 'mcato' }, { op: 'everyother', solve: 0, why: 'Turn over every second card.' },
      { op: 'tap', src: 'deck', solve: (S) => { const r = S.deck.filter(red), b = S.deck.filter((c) => !red(c)); const odd = (g) => g.find((c) => g.filter((x) => x.up === c.up).length === 1); return (r.length > 2 && odd(r) || b.length > 2 && odd(b) || S.deck[0]).id; }, why: 'The reds all face one way and the blacks the other, except one card: his.' }],
    goal: gotIt });

  add({ id: 'eight-kings', n: 'Eight Kings', r: 'legendary',
    fx: 'Max cuts, then deals five cards face up one at a time. You name every card before it’s turned.',
    how: 'The Eight Kings stack: “Eight kings threatened to save ninety-five queens for one sick knave” gives 8 K 3 10 2 7 9 5 Q 4 A 6 J, with suits ♣ ♥ ♠ ♦. Glimpse the bottom card and recite.',
    need: [{ t: 'The top 26 cards follow the Eight Kings stack: 8♣ K♥ 3♠ 10♦ 2♣ 7♥ 9♠ 5♦ Q♣ 4♥ A♠ 6♦ J♣ 8♥ K♠ …', test: (d) => d.slice(0, 26).every((c, i) => c.id === ekStack(26)[i].id) }],
    arrange: (d) => onTop(d, ids(ekStack(26))),
    steps: [{ op: 'mcut', a: 3, b: 15, t2: 'Max cuts a few cards from the top to the bottom.' }, { op: 'glimpse', where: 'bottom' },
      ...Array.from({ length: 5 }, () => ({ op: 'names', solve: (S) => ekNext(S.row.length ? S.row[S.row.length - 1] : S.you.key).id, why: 'Next word of the sentence, next suit.' }))],
    goal: (S) => (S.you.answers || []).length === 5 && S.you.answers.every(Boolean) });

  add({ id: 'spell-your-card', n: 'Spell Your Card', r: 'legendary',
    fx: 'Max loses his card in the deck. He names it aloud, spells it card by card, and it turns up on the very last letter.',
    how: 'Find his card with a key card while you look through the deck, then cut so that it sits at the number of letters in its name (SEVEN OF HEARTS = 13).',
    need: [N.none], steps: [
      { op: 'mshuffle' }, { op: 'glimpse', where: 'bottom' }, { op: 'mpick', a: 15, b: 38 },
      { op: 'yreturn', opts: ['top', 'bottom', 'middle'], solve: 0 }, { op: 'mcut' },
      { op: 'secretcut', solve: (S) => { const m = after(S, S.you.key), Ln = spelled(m).length; return after(S, m, 1 - Ln).id; }, why: 'Count the letters of his card’s name. Cut so his card is that many from the top.' },
      { op: 'spellcard' }],
    goal: (S) => same(S.out, S.max.card) });

  add({ id: 'faro-aces', n: 'Shuffled to the Aces', r: 'legendary',
    fx: 'Two perfect shuffles, then four hands of poker. Max’s hand holds all four Aces.',
    how: 'Two out-faros spread the top four cards to every fourth place, exactly the cards the first player gets.',
    need: [{ t: 'The four Aces are the top four cards.', test: (d) => d.slice(0, 4).every((c) => c.r === 1) }], arrange: (d) => onTop(d, ['AS', 'AH', 'AC', 'AD']),
    steps: [{ op: 'faro', solve: 0, why: 'Out-faro: the top card stays on top.' }, { op: 'faro', solve: 0, why: 'Out-faro again.' }, { op: 'dealhands', hands: 4, each: 5, first: true }],
    goal: (S) => S.piles[0].filter((c) => c.r === 1).length === 4 });

  add({ id: 'bridge-deal', n: 'The Bridge Deal', r: 'legendary',
    fx: 'A brand-new deck. Two perfect shuffles, then four bridge hands of 13: every player gets a complete suit.',
    how: 'Two out-faros turn the box order ♠ ♥ ♣ ♦ into a repeating ♠ ♥ ♣ ♦ cycle, so each player gets every fourth card: a whole suit.',
    need: [N.plain], steps: [{ op: 'faro', solve: 0 }, { op: 'faro', solve: 0 }, { op: 'dealhands', hands: 4, each: 13, first: true }],
    goal: (S) => S.piles.length === 4 && S.piles.every((h) => h.length === 13 && h.every((c) => c.s === h[0].s)) });

  /* =============================================================== MYTHIC */
  add({ id: 'faro-8', n: 'Eight Perfect Shuffles', r: 'mythic',
    fx: 'You riffle a new deck eight times, perfectly. Max watches it turn back into exactly the box order.',
    how: 'Eight perfect out-faros return a 52-card deck to its starting order. One in-faro anywhere ruins it.',
    need: [N.plain], steps: Array.from({ length: 8 }, (_, i) => ({ op: 'faro', solve: 0, why: i ? 'Out-faro.' : 'Only out-faros: eight of them bring the deck home.' })).concat([{ op: 'spreadup', t2: 'Spread the deck face up.' }]),
    goal: (S) => S.deck.every((c, i) => plainIndex(c) === i) });

  add({ id: 'elmsley', n: 'Binary Control', r: 'mythic',
    fx: 'Max’s card goes on top and he names any number. Six perfect shuffles later, he counts to his number and finds his card.',
    how: 'Alex Elmsley’s discovery: write his number minus 1 in binary (six digits). Do an in-faro for every 1 and an out-faro for every 0, from left to right.',
    need: [N.none], steps: [
      { op: 'mshuffle' }, { op: 'mpick', a: 10, b: 40 }, { op: 'yreturn', opts: ['top', 'bottom', 'middle'], solve: 0 },
      { op: 'mnumber', a: 1, b: 52 },
      ...[5, 4, 3, 2, 1, 0].map((bit) => ({ op: 'faro', solve: (S) => ((S.max.n - 1) >> bit) & 1, why: 'Binary digit 1: in-faro. 0: out-faro.' })),
      { op: 'mcountto' }],
    goal: (S) => same(S.out, S.max.card) });

  add({ id: 'fitch-cheney', n: 'The Five-Card Trick', r: 'mythic',
    fx: 'Max hands you five random cards. You hide one and hand him the other four, and he names the hidden card.',
    how: 'Fitch Cheney’s code. Two of the five share a suit: hide the one that is 1 to 6 steps above the other (counting round from K to A). Show that other card first; order the last three low, middle, high to add 1–6 (LMH 1, LHM 2, MLH 3, MHL 4, HLM 5, HML 6). Ties in value go by suit: ♣ ♦ ♥ ♠.',
    need: [N.none], steps: [{ op: 'mgive5' }, { op: 'fitch', solve: (S) => E.fcSolve(S.row), check: (S, c) => c.length === 5 && new Set(c).size === 5 && c.every((id) => S.row.some((x) => x.id === id)) && same(E.fcDecode(c.slice(1).map(parse)), parse(c[0])), why: 'Hide one of the two same-suit cards; first card tells the suit and the start.' }],
    goal: (S) => same(S.max.guess, S.max.card) && (S.you.fitch || []).length === 5 && new Set(S.you.fitch).size === 5 && S.you.fitch.every((id) => S.row.some((x) => x.id === id)) });

  add({ id: 'mem-acaan', n: 'Any Card at Any Number', r: 'mythic',
    fx: 'Max names any card and any number. Without looking through the deck, you cut it once. He counts down: his card is at his number.',
    how: 'The deck is a Si Stebbins stack from the A♣. Work out how many steps his card is from the A♣ (its position), then cut so that it lands at his number.',
    need: [{ t: 'The whole deck is a Si Stebbins stack starting with the A♣ on top.', test: (d) => ok52(d) && d.every((c, i) => c.id === siStack(52, 'AC')[i].id) }],
    arrange: () => siStack(52, 'AC'),
    steps: [{ op: 'mnameask' },
      { op: 'cut', solve: (S) => ((siPos(parse('AC'), S.max.card) - (S.max.n - 1)) % 52 + 52) % 52 || 52, check: (S, c) => (c % 52) === (((siPos(parse('AC'), S.max.card) - (S.max.n - 1)) % 52 + 52) % 52), why: 'His card’s position minus (his number − 1): cut that many cards to the bottom.' },
      { op: 'mcountto' }],
    goal: (S) => same(S.out, S.max.card) });

  add({ id: 'poker-mind', n: 'Poker Mind Reader', r: 'mythic',
    fx: 'Max cuts, deals four poker hands and keeps the first one. Without seeing any of them, you name all five of his cards.',
    how: 'A full Si Stebbins stack. Glimpse the bottom card after his cut: his hand is the 1st, 5th, 9th, 13th and 17th cards after it, so step 1, then 4 more steps each time.',
    need: [{ t: 'The whole deck is a Si Stebbins stack (each card 3 higher than the one above, suits ♣ ♥ ♠ ♦).', test: (d) => ok52(d) && d.every((c, i) => siNext(c).id === d[(i + 1) % 52].id) }],
    arrange: () => siStack(52, 'AC'),
    steps: [{ op: 'mcut' }, { op: 'glimpse', where: 'bottom' }, { op: 'dealhands', hands: 4, each: 5, first: true },
      ...[0, 1, 2, 3, 4].map((j) => ({ op: 'namein', solve: (S) => siNext(S.you.key, 1 + 4 * j).id, check: (S, c) => S.piles[0].some((x) => x.id === c) && !(S.you.answers || []).includes(c), why: 'Step 1, 5, 9, 13 and 17 from the bottom card.' }))],
    goal: (S) => { const a = S.you.answers || []; return a.length === 5 && new Set(a).size === 5 && a.every((id) => S.piles[0].some((x) => x.id === id)); } });

  const out = { list: T, byId: Object.fromEntries(T.map((t) => [t.id, t])), PRICES: { common: 120, rare: 300, epic: 600, legendary: 1000, mythic: 1600 } };
  if (typeof module === 'object' && module.exports) module.exports = out; else root.CUMagicTricks = out;
})(typeof window !== 'undefined' ? window : globalThis);

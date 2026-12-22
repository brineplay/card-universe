/* Card Universe 7.7 · Card magic with Coach Max: the trick engine.
   A real deck simulation, shared by the game page (magic.js) and the trick check (dev/magic-check.cjs).
   Deck: an array of cards, index 0 = the top card. A card is {r: 1..13, s: 'S'|'H'|'C'|'D', id: 'QH', up: false}.
   `up` is true when the card faces the other way from the deck (face up in a face-down deck).
   A trick (magic-tricks.js) is a list of steps; each step names an operation from OPS below. Max's steps
   are random (he is the spectator); your steps may ask you for a choice. Nothing is faked: whether a trick
   works depends only on how the deck was set up and on the choices made, exactly as with real cards.
   Each step that asks for a choice also knows Max's method (solve), used for the lesson's demonstration,
   the hint, the mistake report after a failed try, and by dev/magic-check.cjs, which performs every trick
   hundreds of times with random spectators to prove it always works. */
(function (root) {
  'use strict';
  const SUITS = ['S', 'H', 'C', 'D'], SYM = { S: '♠', H: '♥', C: '♣', D: '♦' };
  const RN = [null, 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const WORD = [null, 'ACE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN', 'JACK', 'QUEEN', 'KING'];
  const SWORD = { S: 'SPADES', H: 'HEARTS', C: 'CLUBS', D: 'DIAMONDS' };
  const mk = (r, s, up = false) => ({ r, s, id: RN[r] + s, up });
  const parse = (id) => { const s = id.slice(-1), r = RN.indexOf(id.slice(0, -1)); if (r < 1 || !SYM[s]) throw new Error('bad card ' + id); return mk(r, s); };
  const plain = () => { const d = []; for (const s of SUITS) for (let r = 1; r <= 13; r++) d.push(mk(r, s)); return d; };
  const label = (c) => (c ? RN[c.r] + SYM[c.s] : '');
  const red = (c) => c.s === 'H' || c.s === 'D';
  const same = (a, b) => !!a && !!b && a.id === b.id;
  const mate = (a, b) => !!a && !!b && a.r === b.r && red(a) === red(b) && a.s !== b.s;
  const spelled = (c) => WORD[c.r] + 'OF' + SWORD[c.s];
  const cl = (c) => ({ ...c });
  const clone = (d) => d.map(cl);
  const val10 = (c) => Math.min(10, c.r);
  // Plain deck order (a new deck): ♠ A–K, then ♥, ♣, ♦. Its index 0..51.
  const plainIndex = (c) => SUITS.indexOf(c.s) * 13 + c.r - 1;
  // Si Stebbins stack: every card is 3 higher than the one above it, suits in the order ♣ ♥ ♠ ♦ (CHaSeD).
  const SI = ['C', 'H', 'S', 'D'];
  const siNext = (c, k = 1) => mk(((c.r - 1 + 3 * k) % 13 + 13) % 13 + 1, SI[((SI.indexOf(c.s) + k) % 4 + 4) % 4]);
  const siStack = (n = 52, first = 'AC') => { let c = parse(first); const out = [c]; while (out.length < n) { c = siNext(c); out.push(c); } return out; };
  // Eight Kings stack: "Eight kings threatened to save ninety-five queens for one sick knave", suits ♣ ♥ ♠ ♦.
  const EK = [8, 13, 3, 10, 2, 7, 9, 5, 12, 4, 1, 6, 11];
  const ekStack = (n = 52) => Array.from({ length: n }, (_, i) => mk(EK[i % 13], SI[i % 4]));
  const ekNext = (c) => mk(EK[(EK.indexOf(c.r) + 1) % 13], SI[(SI.indexOf(c.s) + 1) % 4]);

  function rng(seed) {
    let a = seed >>> 0 || 1;
    const f = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    f.int = (lo, hi) => lo + Math.floor(f() * (hi - lo + 1));
    f.pick = (arr) => arr[Math.floor(f() * arr.length)];
    f.shuffle = (arr) => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(f() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };
    return f;
  }
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const cutRange = (n, p) => [clamp(p.a ?? Math.max(1, Math.round(n * 0.2)), 1, n - 1), clamp(p.b ?? Math.round(n * 0.8), 1, n - 1)];
  const cutAt = (d, k) => d.slice(k).concat(d.slice(0, k));
  const flipBlock = (cards) => cards.reverse().map((c) => ({ ...c, up: !c.up }));
  // Face-down piles: the last card dealt is on top. Face-up columns keep the order they were dealt in (like
  // overlapping columns on the table that are picked up and turned over in one go).
  function dealInto(cards, n, up) { const piles = Array.from({ length: n }, () => []); cards.forEach((c, i) => { if (up) piles[i % n].push({ ...c, up }); else piles[i % n].unshift({ ...c, up }); }); return piles; }
  const words = (s) => s.replace(/[^A-Z]/gi, '').toUpperCase();
  const where = (S, c) => S.deck.findIndex((x) => same(x, c));
  const binary = (p, bits) => Array.from({ length: bits }, (_, i) => (p >> (bits - 1 - i)) & 1);
  // A picture of the table, for the page's slow-motion replay of steps that move many cards one at a time.
  // Only the page asks for them (S.rec = []); the trick check never does, so the tricks run exactly the same.
  function view(S, patch) {
    const v = { deck: clone(S.deck), piles: S.piles.map(clone), row: clone(S.row), hand: clone(S.hand), aside: clone(S.aside), rest: clone(S.rest),
      marker: S.marker ? cl(S.marker) : null, layout: S.layout, mark: S.mark, max: { ...S.max }, done: false };
    if (patch) for (const k in patch) { const x = patch[k]; v[k] = !Array.isArray(x) ? x : k === 'piles' ? x.map(clone) : clone(x); }
    return v;
  }
  const F = (S, patch) => { if (S.rec) S.rec.push(view(S, patch)); };

  // Fitch Cheney's five-card trick: from 5 cards the assistant hides one and orders the other 4 so the
  // partner names the hidden card. First card: same suit as the hidden one; the order of the other three
  // (low/middle/high by value, then suit ♣<♦<♥<♠) adds 1–6 counting up from the first card, round the corner.
  const FC_SUIT = ['C', 'D', 'H', 'S'], fcKey = (c) => c.r * 4 + FC_SUIT.indexOf(c.s);
  const FC_PERM = ['LMH', 'LHM', 'MLH', 'MHL', 'HLM', 'HML'];
  function fcDecode(four) {
    const [first, ...rest] = four, sorted = rest.slice().sort((a, b) => fcKey(a) - fcKey(b));
    const code = rest.map((c) => 'LMH'[sorted.indexOf(c)]).join(''), add = FC_PERM.indexOf(code) + 1;
    return mk(((first.r - 1 + add) % 13) + 1, first.s);
  }
  function fcSolve(five) {
    for (const h of five) for (const f of five) {
      if (f === h || f.s !== h.s) continue;
      const d = ((h.r - f.r) % 13 + 13) % 13; if (d < 1 || d > 6) continue;
      const rest = five.filter((x) => x !== h && x !== f).sort((a, b) => fcKey(a) - fcKey(b)), code = FC_PERM[d - 1];
      return [h, f, ...code.split('').map((ch) => rest['LMH'.indexOf(ch)])].map((c) => c.id);
    }
    return null;
  }

  /* ------------------------------------------------------------------ operations
     who: 'max' (automatic, random) or 'you'. ask: the kind of choice the page shows (null = just a button).
     run(S, p, choice, R) changes the state. solve(S, p) = Max's method (the right choice).
     text(p, S) = what happens, in English (the page translator translates it). */
  const OPS = {};
  const op = (name, def) => { OPS[name] = Object.assign({ who: 'you', ask: null }, def); };
  const top = (S) => S.deck[0];
  const handCard = (S) => S.hand[S.hand.length - 1];

  // ---------- Max (the spectator)
  op('mshuffle', { who: 'max', text: (p) => p.n ? `Max shuffles the top ${p.n} cards.` : 'Max shuffles the deck.',
    run(S, p, c, R) { if (p.n) S.deck = R.shuffle(S.deck.slice(0, p.n)).concat(S.deck.slice(p.n)); else R.shuffle(S.deck); } });
  op('mpick', { who: 'max', text: (p) => p.t2 || (p.secret ? 'Max secretly takes a card and hides it in his pocket.' : 'Max takes a card from the deck, looks at it and remembers it.'),
    run(S, p, c, R) { const n = S.deck.length, i = R.int(clamp((p.a || 1) - 1, 0, n - 1), clamp((p.b || n) - 1, 0, n - 1)); const [card] = S.deck.splice(i, 1);
      if (p.secret) { S.aside.push(card); S.max.card = card; return; } S.hand.push(card); if (S.max.card && p.second) S.max.card2 = card; else S.max.card = card; } });
  op('mtake', { who: 'max', text: () => 'Max takes the top card and looks at it.', run(S) { const card = S.deck.shift(); S.hand.push(card); S.max.card = card; } });
  op('mreturn', { who: 'max', text: (p) => p.to === 'top' ? 'Max puts his card back on top of the deck.' : p.to === 'bottom' ? 'Max puts his card on the bottom of the deck.' : 'Max pushes his card back into the middle of the deck.',
    run(S, p, c, R) { const card = S.hand.pop(); if (!card) return; if (p.to === 'top') S.deck.unshift(card); else if (p.to === 'bottom') S.deck.push(card); else { const n = S.deck.length; S.deck.splice(R.int(Math.min(n, p.a || Math.max(1, Math.round(n * 0.25))), Math.min(n, p.b || Math.round(n * 0.75))), 0, card); } } });
  op('mcut', { who: 'max', text: (p) => p.t2 || 'Max cuts the deck (a complete cut).', run(S, p, c, R) { const [a, b] = cutRange(S.deck.length, p); S.deck = cutAt(S.deck, R.int(a, b)); } });
  op('mthink', { who: 'max', text: (p) => p.n ? `Max looks at the top ${p.n} cards and thinks of one of them.` : 'Max thinks of one of the cards and tells no one.',
    run(S, p, c, R) { const pool = p.n ? S.deck.slice(0, p.n) : S.row.length ? S.row : S.piles.flat(); S.max.card = R.pick(pool); } });
  op('mpoint', { who: 'max', text: () => 'Max points to the pile that holds his card.',
    run(S) { S.max.pile = S.piles.findIndex((pl) => pl.some((x) => same(x, S.max.card))); S.mark = { pile: S.max.pile }; (S.points = S.points || []).push(S.piles[S.max.pile].map((x) => x.id)); } });
  op('mpoint2', { who: 'max', text: () => 'Max points to the rows that hold his two cards.',
    run(S) { const rows = [S.max.card, S.max.card2].map((m) => S.piles.findIndex((pl) => pl.some((x) => same(x, m)))); S.max.rows = rows; S.mark = { piles: [...new Set(rows)] }; } });
  op('mnumber', { who: 'max', text: (p, S) => p.secret ? `Max secretly thinks of a number from ${p.a} to ${p.b}.` : `Max chooses a number from ${p.a} to ${p.b}: he picks ${S && S.max.n != null ? S.max.n : '…'}.`,
    run(S, p, c, R) { S.max.n = R.int(p.a, p.b); } });
  op('mpocket', { who: 'max', text: () => 'While you look away, Max takes that many cards from the top and pockets them.', run(S) { S.aside.push(...S.deck.splice(0, S.max.n)); } });
  op('mbottomtop', { who: 'max', text: () => 'While you look away, Max moves that many cards, one at a time, from the bottom of the deck to the top.',
    run(S) { const n = S.max.n; for (let i = 0; i < n; i++) { S.deck.unshift(S.deck.pop()); F(S, { say: String(i + 1) }); } } });
  op('mtoptobottom', { who: 'max', text: () => 'While you look away, Max moves that many cards, one at a time, from the top of the deck to the bottom.',
    run(S) { for (let i = 0; i < S.max.n; i++) { S.deck.push(S.deck.shift()); F(S, { say: String(i + 1) }); } } });
  op('mcountoff', { who: 'max', text: (p) => p.n === 'digits' ? 'Max adds the two digits of his number and deals that many cards from his pile onto a new pile.' : p.from === 'pile' ? 'Max deals that many cards from the pile onto a new pile.' : 'Max deals that many cards, one at a time, onto the table.',
    run(S, p) { const n = p.n === 'digits' ? String(S.max.n).split('').reduce((a, b) => a + +b, 0) : p.n === 'sum' ? S.vals.reduce((a, b) => a + b, 0) : p.n === 'n' || p.n == null ? S.max.n : p.n;
      if (p.from === 'pile') { const src = S.piles[0], dst = []; S.piles.push(dst); for (let i = 0; i < n; i++) { dst.unshift(src.shift()); F(S, { say: String(i + 1) }); } }
      else { const dst = []; S.piles.push(dst); for (let i = 0; i < n; i++) { dst.unshift(S.deck.shift()); F(S, { say: String(i + 1) }); } } } });
  op('mturn', { who: 'max', text: (p) => p.from === 'pile' ? 'Max turns over the top card of the pile in his hand.' : p.from === 'dealt' ? 'Max turns over the last card he dealt.' : 'Max turns over the top card of the deck.',
    run(S, p) { const src = p.from === 'pile' ? S.piles[0] : p.from === 'dealt' ? S.piles[S.piles.length - 1] : S.deck; const card = src[0]; card.up = true; S.out = card; S.max.card = S.max.card || card; S.reveal = card; } });
  op('mriffle', { who: 'max', text: () => 'Max riffle shuffles the two halves together.',
    run(S, p, c, R) { const a = S.piles[0] || [], b = S.deck, out = []; let i = 0, j = 0;
      // A real riffle: cards fall from the bottoms of both halves in random clumps.
      if (!S.piles.length) F(S); const A = a.slice().reverse(), B = b.slice().reverse();
      while (i < A.length || j < B.length) { const takeA = j >= B.length || (i < A.length && R() < (A.length - i) / (A.length - i + B.length - j)); out.push(takeA ? A[i++] : B[j++]); }
      S.deck = out.reverse().map((x) => ({ ...x, up: false })); S.piles = []; } });
  op('mriffle1', { who: 'max', text: () => 'Max cuts the deck about in half and riffle shuffles it once.',
    run(S, p, c, R) { const k = R.int(22, 30); S.piles = [S.deck.slice(0, k)]; S.deck = S.deck.slice(k); F(S); OPS.mriffle.run(S, p, c, R); } });
  op('mcato', { who: 'max', text: () => 'Max mixes the packet his way, as many times as he likes: either he cuts it, or he turns the top two cards over together.',
    run(S, p, c, R) { const n = p.k || R.int(8, 16); for (let i = 0; i < n; i++) { if (R() < 0.5) S.deck = cutAt(S.deck, R.int(1, S.deck.length - 1)); else S.deck = flipBlock(S.deck.slice(0, 2)).concat(S.deck.slice(2)); F(S); } } });
  op('mreverse', { who: 'max', text: () => 'While you look away, Max thinks of one card in the packet and turns just that card over, in its place.',
    run(S, p, c, R) { const i = R.int(0, S.deck.length - 1); S.deck[i].up = !S.deck[i].up; S.max.card = S.deck[i]; } });
  op('mcrosscut', { who: 'max', text: () => 'Max cuts the deck and puts the bottom part crosswise on top. You talk for a moment. Then he lifts the top part and takes the card under it.',
    run(S, p, c, R) { const k = R.int(12, 40), X = S.deck.slice(0, k), Y = S.deck.slice(k); const card = X.shift(); S.hand.push(card); S.max.card = card; S.deck = Y.concat(X); } });
  op('mcutturn', { who: 'max', text: (p) => p.deeper ? 'Max cuts deeper this time, turns that whole packet over and puts it back.' : 'Max cuts off some cards, turns them face up and puts them back on the deck.',
    run(S, p, c, R) { const n = S.deck.length, k = p.deeper ? R.int(Math.min(n - 2, (S.lastCut || 10) + 4), Math.min(n - 1, (S.lastCut || 10) + 18)) : R.int(6, 16); S.lastCut = k; S.deck = flipBlock(S.deck.slice(0, k)).concat(S.deck.slice(k)); } });
  op('mcut4', { who: 'max', text: () => 'Max cuts the deck into four piles, from left to right: the top part of the deck ends up on the right.',
    run(S, p, c, R) { const n = S.deck.length, a = R.int(9, 15), b = R.int(9, 15), d = R.int(9, 15), sizes = [a, b, d, n - a - b - d], parts = []; let i = 0;
      for (const s of sizes) { parts.push(S.deck.slice(i, i + s)); i += s; } S.piles = parts.reverse(); S.deck = []; } });
  op('msplit', { who: 'max', text: () => 'Max deals the deck into two piles of 26: one for him, one for you.',
    run(S) { const [a, b] = dealInto(S.deck, 2, false); S.piles = [a, b]; S.deck = []; } });
  op('mdeal', { who: 'max', text: (p) => `Max deals ${p.n || 'the'} cards into ${p.piles} piles.`, run(S, p) { OPS.deal.run(S, p); } });
  op('mdownunder', { who: 'max', text: (p) => p.first === 'under' ? 'Max deals the packet “under, down”: the top card goes under the packet, the next one onto the table, and so on until one card is left.' : 'Max deals the packet “down, under”: the top card onto the table, the next one under the packet, and so on until one card is left.',
    run(S, p) { let d = S.deck.slice(), under = p.first === 'under'; const table = []; while (d.length > 1) { const c = d.shift(); if (under) d.push(c); else table.unshift(c); under = !under; F(S, { deck: d, piles: [table] }); } S.piles = [table]; S.deck = d; S.out = d[0]; d[0].up = true; S.reveal = d[0]; } });
  op('mpairs', { who: 'max', text: () => 'Max looks at the ten pairs on the table and remembers one pair.',
    run(S, p, c, R) { const i = R.int(0, 9); S.max.card = S.deck[2 * i]; S.max.card2 = S.deck[2 * i + 1]; } });
  op('mpiles13', { who: 'max', text: () => 'Max turns over a card and deals cards onto it, counting up from its value to 13 (J = 11, Q = 12, K = 13). He makes as many piles as he can and turns them face down. Then he keeps any three piles and gives you the rest of the cards.',
    run(S, p, c, R) { const piles = []; while (S.deck.length) { const v = S.deck[0].r, need = 14 - v; if (S.deck.length < need) break; piles.push(S.deck.splice(0, need).reverse()); F(S, { piles: piles.map((pl) => pl.map((x, j) => ({ ...x, up: j === pl.length - 1 }))) }); }
      const keep = R.shuffle(piles.map((_, i) => i)).slice(0, 3).sort((a, b) => a - b); const rest = piles.filter((_, i) => !keep.includes(i)).flat();
      S.max.sum = keep.reduce((a, i) => a + piles[i][piles[i].length - 1].r, 0); S.piles = keep.map((i) => piles[i]); S.deck = S.deck.concat(rest); } });
  op('maccum', { who: 'max', text: (p) => (p.to || 10) === 13 ? `Max turns over the top card and deals cards onto it, counting up from its value to 13 (J = 11, Q = 12, K = 13). He does this ${p.piles || 3} times.` : `Max turns over the top card and deals cards onto it, counting up from its value to 10 (J, Q and K count 10). He does this ${p.piles || 3} times.`,
    run(S, p) { const piles = [], to = p.to || 10; S.vals = []; for (let k = 0; k < (p.piles || 3); k++) { const base = S.deck.shift(); base.up = true; const v = to === 13 ? base.r : val10(base); const pile = [base]; piles.push(pile); F(S, { piles, say: String(v) }); for (let i = v; i < to; i++) { pile.unshift(S.deck.shift()); F(S, { piles, say: String(i + 1) }); } S.vals.push(v); } S.piles = piles; } });
  op('mcountdown', { who: 'max', text: () => 'Max deals four piles, counting down from 10 to 1 as he deals each card face up. When the count matches the card, he stops that pile. If he reaches 1 without a match, he covers the pile with one more card face down.',
    run(S) { const piles = []; S.vals = []; for (let k = 0; k < 4; k++) { const pile = []; let hit = 0; piles.push(pile); for (let cnt = 10; cnt >= 1; cnt--) { const c = S.deck.shift(); c.up = true; pile.unshift(c); F(S, { piles, say: String(cnt) }); if (c.r === cnt) { hit = cnt; break; } }
      if (!hit) { const x = S.deck.shift(); pile.unshift(x); F(S, { piles }); } S.vals.push(hit); } S.piles = piles; } });
  op('mhindu', { who: 'you', ask: 'option', options: () => ['Show him the bottom card of the packet in your right hand', 'Show him the top card of the cards in your left hand'],
    text: () => 'Hindu shuffle: pull small packets off the top of the deck into your left hand. Max says “stop!” whenever he likes. Show him a card.',
    run(S, p, c, R) { const k = R.int(8, 40); S.max.stopAt = k; const left = []; let i = 0; while (i < k) { const m = Math.min(k - i, R.int(2, 5)); left.unshift(...S.deck.slice(i, i + m)); i += m; F(S, { deck: S.deck.slice(i), piles: [left] }); }
      const right = S.deck.slice(k); S.max.card = c === 0 ? right[right.length - 1] : left[0]; S.reveal = S.max.card; S.deck = left.concat(right); } });
  op('mslip', { who: 'you', ask: 'option', options: () => ['Cut at the place where Max said stop', 'Slip cut: slide the top card onto the lower half as you lift'],
    text: () => 'Riffle down the corner of the deck. Max says “stop!”. Lift the cards above that point and offer him the card at the cut.',
    run(S, p, c, R) { const k = R.int(10, 40); if (c === 1) { const t = S.deck.shift(); const upper = S.deck.slice(0, k - 1), lower = S.deck.slice(k - 1); S.max.card = t; S.deck = upper.concat(lower); }
      else { S.max.card = S.deck[k]; S.deck = S.deck.slice(0, k).concat(S.deck.slice(k + 1)); } S.hand.push(S.max.card); S.reveal = S.max.card; } });
  op('mstopdeal', { who: 'max', text: () => 'Max deals cards one at a time onto the table and stops whenever he likes.',
    run(S, p, c, R) { const k = R.int(p.a || 8, p.b || 30); const pile = []; S.piles = [pile]; for (let i = 0; i < k; i++) { pile.unshift(S.deck.shift()); if (i % 2 || i === k - 1) F(S); } } });
  op('mmarker', { who: 'max', text: () => 'Max puts your face-up card on the dealt pile and drops the rest of the deck on top.',
    run(S) { const m = S.marker; m.up = true; S.deck = S.deck.concat([m], S.piles[0]); S.piles = []; S.marker = null; } });
  op('mdroponpile', { who: 'max', text: () => 'Max drops the rest of the deck on top of the cards he dealt.',
    run(S) { S.max.card = S.deck[S.deck.length - 1]; S.deck = S.deck.concat(S.piles[0]); S.piles = []; } });
  op('mlift', { who: 'max', text: () => 'Max cuts off a packet from the top and hides it in his hand.',
    run(S, p, c, R) { const k = R.int(p.a || 5, p.b || 20); S.max.n = k; S.max.packet = S.deck.splice(0, k); S.max.card = S.max.packet[S.max.packet.length - 1]; } });
  op('mpointrow', { who: 'max', text: () => 'Max points to one of the cards on the table.', run(S, p, c, R) { S.max.pt = R.int(0, S.row.length - 1); S.mark = { row: S.max.pt }; } });
  op('mpointpile', { who: 'max', text: () => 'Max points to one of the piles.', run(S, p, c, R) { S.max.pt = R.int(0, S.piles.length - 1); S.mark = { pile: S.max.pt }; } });
  op('mgive5', { who: 'max', text: () => 'Max shuffles, deals five cards, and hands them to you.', run(S, p, c, R) { R.shuffle(S.deck); S.row = S.deck.splice(0, 5).map((x) => ({ ...x, up: true })); } });
  op('mprincess', { who: 'max', text: () => 'You show Max five court cards. He thinks of one of them.', run(S, p, c, R) { S.max.card = R.pick(S.row); } });
  op('mshowhand', { who: 'max', text: () => 'Max turns over the card in his hand.', run(S) { const card = handCard(S); if (card) { card.up = true; S.out = card; S.reveal = card; } } });
  op('mnameask', { who: 'max', text: (p, S) => `Max names a card and a number: ${S && S.max.card ? label(S.max.card) : '…'} at ${S && S.max.n ? S.max.n : '…'}.`,
    run(S, p, c, R) { S.max.card = R.pick(S.deck); S.max.n = R.int(p.a || 1, p.b || 52); } });
  op('mcountto', { who: 'max', text: () => 'Max deals cards one at a time, counting up to his number, and turns over the card at his number.',
    run(S) { const card = S.deck[S.max.n - 1]; card.up = true; S.out = card; S.reveal = card; } });
  op('mdealrowup', { who: 'max', text: () => 'Max deals cards face up one at a time from the top of the deck.', run() {} });

  // ---------- You (the magician)
  op('glimpse', { text: (p) => p.where === 'pile0bottom' ? 'As you square the left pile, secretly glimpse its bottom card and remember it.' : p.where === 'top' ? 'Secretly look at the top card of the deck and remember it.' : p.where === 'pos' ? `Secretly look at the card ${p.pos}th from the top and remember it.` : 'Secretly look at the bottom card of the deck and remember it.',
    run(S, p) { const c = p.where === 'top' ? S.deck[0] : p.where === 'pos' ? S.deck[p.pos - 1] : p.where === 'pile0bottom' ? S.piles[0][S.piles[0].length - 1] : S.deck[S.deck.length - 1]; if (p.key2) S.you.key1 = S.you.key; S.you.key = c; S.glimpse = c; } });
  op('yreturn', { ask: 'option', options: (p) => p.opts.map((o) => ({ top: 'On top of the deck', bottom: 'On the bottom of the deck', middle: 'Anywhere in the middle', tophalf: 'Into the top half', bothalf: 'Into the bottom half' })[o]),
    text: () => 'Tell Max where to put his card back.',
    run(S, p, c, R) { const w = p.opts[c], card = S.hand.pop(), n = S.deck.length;
      if (w === 'top') S.deck.unshift(card); else if (w === 'bottom') S.deck.push(card);
      else if (w === 'tophalf') S.deck.splice(R.int(1, Math.floor(n / 2) - 1), 0, card);
      else if (w === 'bothalf') S.deck.splice(R.int(Math.ceil(n / 2) + 1, n - 1), 0, card);
      else S.deck.splice(R.int(Math.round(n * 0.25), Math.round(n * 0.75)), 0, card); } });
  op('cut', { ask: 'number', range: (S) => [0, S.deck.length - 1], text: () => 'Cut the deck: choose how many cards to move from the top to the bottom.', run(S, p, c) { S.deck = cutAt(S.deck, c); } });
  op('deal', { ask: (p) => (p.choose ? 'number' : null), range: (S, p) => p.choose, text: (p) => p.choose ? 'Deal the packet into piles: how many piles?' : `Deal ${p.n ? p.n + ' cards' : 'the cards'} ${p.up ? 'face up ' : ''}into ${p.piles} piles, one card at a time from left to right.`,
    run(S, p, c) { const n = p.n || S.deck.length, k = p.choose ? c : p.piles; const cards = S.deck.slice(0, n); if (p.aside) S.rest = S.rest.concat(S.deck.slice(n)); S.deck = p.aside ? [] : S.deck.slice(n); S.piles = dealInto(cards, k, !!p.up); S.layout = p.layout || (p.up ? 'cols' : 'stacks'); } });
  op('gather', { ask: 'order', text: () => 'Pick up the piles: tap them in order. The first pile you tap ends up on top.',
    run(S, p, c) { S.gathers = (S.gathers || 0) + 1; const order = c; S.deck = order.flatMap((i) => S.piles[i]).map((x) => ({ ...x, up: false })).concat(S.deck); S.piles = []; S.mark = null; } });
  op('countoff', { ask: 'number', range: (S, p) => [p.a || 1, p.b || (p.from === 'pile' ? S.piles[0].length : S.deck.length)],
    text: (p) => p.from === 'pile' ? 'How many cards do you deal from the pile?' : 'Deal cards one at a time onto the table: how many?',
    run(S, p, c) { if (p.from === 'pile') { const src = S.piles[0], dst = []; S.piles.push(dst); for (let i = 0; i < c; i++) { dst.unshift(src.shift()); F(S, { say: String(i + 1) }); } } else { const dst = []; S.piles = [dst]; for (let i = 0; i < c; i++) { dst.unshift(S.deck.shift()); F(S, { say: String(i + 1) }); } } } });
  op('restack', { text: () => 'Put the dealt pile back on top of the deck.', run(S) { S.deck = S.piles[0].concat(S.deck); S.piles = []; } });
  op('turn', { text: (p) => p.from === 'pile' ? 'Turn over the top card of the pile.' : 'Turn over the top card of the deck.',
    run(S, p) { const src = p.from === 'pile' ? S.piles[0] : S.deck; const card = src[0]; card.up = true; S.out = card; S.reveal = card; } });
  op('spell', { ask: (p) => (p.words.length > 1 ? 'option' : null), options: (p) => p.words.map((w) => 'Spell ' + w.split(' ').map((x) => x.split('').join('-')).join(' ')),
    text: (p) => p.words.length > 1 ? 'Spell a word, dealing one card for each letter.' : p.mode === 'under' ? `Spell ${p.words[0].split(' ').map((x) => x.split('').join('-')).join(' ')}: for each letter move the top card to the bottom, and turn over the card on the last letter.` : `Spell ${p.words[0].split(' ').map((x) => x.split('').join('-')).join(' ')}, dealing one card onto the table for each letter. Turn over the card on the last letter.`,
    run(S, p, c) { const w = words(p.words[c || 0]); if (p.mode === 'under') { for (let i = 0; i < w.length - 1; i++) { S.deck.push(S.deck.shift()); F(S, { say: w[i] }); } const card = S.deck.shift(); card.up = true; S.row.push(card); S.out = card; S.reveal = card; return; }
      const pile = S.piles[0] && p.keep ? S.piles[0] : []; S.piles = [pile]; for (let i = 0; i < w.length; i++) { pile.unshift(S.deck.shift()); F(S, { say: w[i] }); } pile[0].up = true; S.out = pile[0]; S.reveal = pile[0]; S.piles = [pile]; } });
  op('spellbee', { text: () => 'Spell every value from A-C-E to K-I-N-G. For each letter move the top card to the bottom; turn over the card on the last letter and put it on the table.',
    run(S) { S.bee = []; for (let r = 1; r <= 13 && S.deck.length; r++) { const w = WORD[r]; for (let i = 0; i < w.length - 1; i++) { S.deck.push(S.deck.shift()); F(S, { say: w[i] }); } const c = S.deck.shift(); c.up = true; S.row.push(c); S.bee.push(c.r === r); F(S, { say: w[w.length - 1] }); } } });
  op('spellaces', { text: (p) => p.r === 13 ? 'Spell each King in turn: K-I-N-G O-F C-L-U-B-S, then H-E-A-R-T-S, S-P-A-D-E-S and D-I-A-M-O-N-D-S, dealing one card per letter and turning over the card on the last letter.' : 'Spell each Ace in turn: A-C-E O-F C-L-U-B-S, then H-E-A-R-T-S, S-P-A-D-E-S and D-I-A-M-O-N-D-S, dealing one card per letter and turning over the card on the last letter.',
    run(S, p) { const R0 = p.r || 1; S.bee = []; for (const s of ['C', 'H', 'S', 'D']) { const w = WORD[R0] + 'OF' + SWORD[s]; let card = null; for (let i = 0; i < w.length; i++) { card = S.deck.shift(); if (i < w.length - 1) { S.aside.push(card); F(S, { say: w[i] }); } } card.up = true; S.row.push(card); F(S, { say: w[w.length - 1] }); S.bee.push(card.r === R0 && card.s === s); } } });
  op('flipdeck', { ask: 'option', options: (p) => [p.yes || 'Secretly turn the whole deck over now', p.no || 'Leave the deck as it is'], text: (p) => p.t2 || 'While Max is busy looking at his card…',
    run(S, p, c) { if (c === 0) S.deck = flipBlock(S.deck.slice()); } });
  op('fixbottom', { ask: 'option', options: () => ['Turn the bottom card the right way round', 'Leave it'], text: () => 'Square up the deck. Anything to tidy up?', run(S, p, c) { if (c === 0) { const b = S.deck[S.deck.length - 1]; b.up = !b.up; } } });
  op('faro', { ask: 'option', options: () => ['Out-faro (top card stays on top)', 'In-faro (top card goes second)'], text: () => 'Cut exactly 26 cards and do a perfect faro shuffle.',
    run(S, p, c) { const n = S.deck.length, h = n / 2, A = S.deck.slice(0, h), B = S.deck.slice(h), out = []; F(S, { deck: [], piles: [A, B] }); for (let i = 0; i < h; i++) { if (c === 0) out.push(A[i], B[i]); else out.push(B[i], A[i]); } S.deck = out; S.faros = (S.faros || 0) + 1; } });
  op('take', { ask: (p) => (p.n ? null : 'number'), range: () => [2, 52], text: (p) => p.n ? `Take the top ${p.n} cards and put the rest of the deck aside.` : 'Take some cards from the top and put the rest aside: how many?',
    run(S, p, c) { const n = p.n || c; S.rest = S.rest.concat(S.deck.slice(n)); S.deck = S.deck.slice(0, n); } });
  op('everyother', { ask: 'option', options: () => ['Turn over the 2nd, 4th, 6th… cards', 'Turn over every card', 'Turn over nothing'], text: () => 'Deal through the packet and turn some cards over.',
    run(S, p, c) { S.deck.forEach((x, i) => { if (c === 1 || (c === 0 && i % 2 === 1)) x.up = !x.up; }); } });
  op('process4', { ask: 'order', text: () => 'Work through the four piles one at a time, in the order you tap them. For each pile: move 3 cards from its top to its bottom, then deal one card from its top onto each of the other piles.',
    run(S, p, c) { for (const i of c) { const pl = S.piles[i]; for (let k = 0; k < 3; k++) { pl.push(pl.shift()); F(S, { mark: { pile: i } }); } for (let j = 0; j < 4; j++) if (j !== i) { S.piles[j].unshift(pl.shift()); F(S, { mark: { pile: i } }); } } S.piles.forEach((pl) => { pl[0].up = true; }); } });
  op('predict', { ask: 'card', text: () => 'Write your prediction: choose a card.', run(S, p, c) { S.you.pred = parse(c); } });
  op('name', { ask: 'card', text: (p) => p.t2 || 'Name Max’s card.', run(S, p, c) { S.you.answer = parse(c); } });
  op('names', { ask: 'card', text: () => 'Name the next card before Max turns it over.', run(S, p, c) { const card = S.deck.shift(); card.up = true; S.row.push(card); (S.you.answers = S.you.answers || []).push(c === card.id); } });
  op('number', { ask: 'number', range: (S, p) => [p.a || 1, p.b || 52], text: (p) => p.t2 || 'Tell Max the number.', run(S, p, c) { S.you.num = c; } });
  op('tap', { ask: 'tap', text: (p) => p.k === 2 ? 'Find Max’s two cards: tap them.' : p.src === 'row' ? 'Tap Max’s card in the row.' : p.src === 'piles' ? 'Tap Max’s card on the table.' : 'Spread the deck face up and tap Max’s card.',
    run(S, p, c) { const ids = [].concat(c); const pool = p.src === 'row' ? S.row : p.src === 'piles' ? S.piles.flat() : S.deck; const cards = ids.map((id) => pool.find((x) => x.id === id) || parse(id)); S.you.answer = cards[0]; S.you.answers = cards; cards.forEach((x) => { S.reveal = x; }); } });
  op('dealrow', { ask: 'dealrow', text: () => 'Deal cards face up one at a time into a row. Stop when you like.',
    run(S, p, c) { for (let i = 0; i < c && S.deck.length; i++) { const card = S.deck.shift(); card.up = true; S.row.push(card); } } });
  op('stopdeal', { ask: 'dealrow', stop: true, text: () => 'Max deals cards face up one at a time. Say “stop” on his card.',
    run(S, p, c) { for (let i = 0; i < c && S.deck.length; i++) { const card = S.deck.shift(); card.up = true; S.row.push(card); } S.you.answer = S.row[S.row.length - 1]; } });
  op('row', { text: (p) => `Deal the top ${p.n} cards face up in a row.`, run(S, p) { S.row = S.deck.splice(0, p.n).map((x) => ({ ...x, up: true })); } });
  op('mutus', { text: () => 'Lay out the pairs, using the four secret words: MUTUS, NOMEN, DEDIT, COCIS. Each pair goes on the two places with the same letter.',
    run(S) { const W = ['MUTUS', 'NOMEN', 'DEDIT', 'COCIS'], grid = W.map(() => Array(5)), pairs = []; for (let i = 0; i < 10; i++) pairs.push([S.deck[2 * i], S.deck[2 * i + 1]]);
      const letters = []; for (const w of W) for (const ch of w) if (!letters.includes(ch)) letters.push(ch);
      letters.forEach((ch, k) => { const pos = []; W.forEach((w, r) => w.split('').forEach((x, col) => { if (x === ch) pos.push([r, col]); })); pos.forEach(([r, col], j) => { grid[r][col] = { ...pairs[k][j], up: true }; }); });
      S.rest = S.rest.concat(S.deck.slice(20)); S.deck = []; S.piles = grid; S.layout = 'rows'; } });
  op('clock', { text: () => 'Deal 12 cards face down onto the table, then lay them out like a clock: the top card at 1 o’clock, the next at 2 o’clock, and so on to 12.',
    run(S) { const pile = []; S.piles = [pile]; for (let i = 0; i < 12; i++) { pile.unshift(S.deck.shift()); F(S); } S.piles = pile.map((x) => [x]); S.layout = 'clock'; } });
  op('mclock', { who: 'max', text: () => 'Max turns over the card at his hour.', run(S) { const c = S.piles[S.max.n - 1][0]; c.up = true; S.out = c; S.reveal = c; } });
  op('option', { ask: 'option', options: (p) => p.opts, text: (p) => p.t2 || 'Make your call.', run(S, p, c) { S.you.opt = c; } });
  op('equi', { ask: 'option', options: () => ['Max keeps the card he pointed to', 'That card is thrown away'], text: () => 'Tell Max what happens to the card he pointed to.',
    run(S, p, c) { const i = S.max.pt; if (c === 0) { S.max.card = S.row[i]; S.row = [S.row[i]]; } else { S.row.splice(i, 1); if (S.row.length === 1) S.max.card = S.row[0]; } S.mark = null; } });
  op('equipile', { ask: 'option', options: () => ['Max keeps the pile he pointed to', 'That pile is set aside'], text: () => 'Tell Max what happens to the pile he pointed to.',
    run(S, p, c) { const i = S.max.pt; if (c === 0) { S.piles = [S.piles[i]]; } else S.piles.splice(i, 1); S.mark = null; } });
  op('dealhands', { text: (p) => `Deal ${p.hands === 'n' ? 'the hands for that many players' : p.hands + ' hands'}${p.each === 'all' ? ', all the way through' : typeof p.each === 'number' ? ' of ' + p.each + ' cards' : ''}, one card at a time. ${p.first ? 'The first hand is Max’s.' : 'The last hand is yours.'}`,
    run(S, p) { const h = p.hands === 'n' ? S.max.n : p.hands, each = p.each === 'all' ? Math.floor((p.total || S.deck.length) / h) : typeof p.each === 'number' ? p.each : Math.floor(p.each.total / h);
      const hands = Array.from({ length: h }, () => []); S.layout = 'rows'; for (let k = 0; k < each; k++) for (let j = 0; j < h; j++) { hands[j].push(S.deck.shift()); F(S, { piles: hands.map((x) => x.map((c) => ({ ...c, up: true }))) }); }
      S.piles = hands.map((x) => x.map((c) => ({ ...c, up: true }))); S.layout = 'rows'; } });
  op('place', { ask: 'number', range: (S, p) => [1, p.max || 20], text: (p) => p.t2 || 'Put Max’s card into the packet: at which position from the top?',
    run(S, p, c) { const card = S.hand.pop(); S.deck.splice(c - 1, 0, card); } });
  op('secretcut', { ask: 'tap', text: (p) => p.t2 || 'Look through the deck and cut it: tap the card that should become the top card.',
    run(S, p, c) { const i = S.deck.findIndex((x) => x.id === c); if (i > 0) S.deck = cutAt(S.deck, i); } });
  op('show', { ask: 'option', options: () => ['Turn over the top card', 'Double lift: turn over the top two cards as one'], text: (p) => p.t2 || 'Show Max the top card.',
    run(S, p, c) { S.shown = S.deck[c === 1 ? 1 : 0]; S.reveal = S.shown; S.dbl = c === 1; } });
  op('insert', { text: () => 'Turn the card face down again, take the top card and push it into the middle of the deck.',
    run(S, p, c, R) { const card = S.deck.shift(); S.deck.splice(R.int(15, 35), 0, card); } });
  op('mtakeTop', { who: 'max', text: () => 'Max takes the top card and holds it face down under his hand.', run(S) { const card = S.deck.shift(); S.hand.push(card); S.max.card = card; } });
  op('overhand', { ask: 'option', options: () => ['Shuffle normally', 'Overhand shuffle, keeping the top card on top'], text: () => 'Give the deck an overhand shuffle.',
    run(S, p, c, R) { if (c === 1) { const t = S.deck.shift(); R.shuffle(S.deck); S.deck.unshift(t); } else R.shuffle(S.deck); } });
  op('control', { ask: 'option', options: () => ['Hold a break above his card and cut there', 'Just square the deck'], text: () => 'Max pushes his card into the middle. Your little finger is ready…',
    run(S, p, c) { if (c === 0) { const i = where(S, S.max.card); if (i > 0) S.deck = cutAt(S.deck, i); } } });
  op('runone', { ask: 'option', options: () => ['Run one card on top of it', 'Leave the deck'], text: () => 'Give the deck a quick overhand shuffle.',
    run(S, p, c, R) { if (c === 0) { const t = S.deck.shift(); const rest = S.deck; const i = R.int(10, rest.length - 1); const x = rest.splice(i, 1)[0]; S.deck = [x, t].concat(rest); } } });
  op('takeout', { ask: 'card', text: (p) => p.t2 || 'Take a card out of the deck and put it face up on the table.', run(S, p, c) { const i = S.deck.findIndex((x) => x.id === c); if (i >= 0) { S.marker = S.deck.splice(i, 1)[0]; } else S.marker = parse(c); } });
  op('fitch', { ask: 'order5', text: () => 'Hide one card. Hand Max the other four in the right order: tap the card to hide first, then the four cards in the order Max should see them.',
    run(S, p, c) { S.you.fitch = c; S.max.card = parse(c[0]); S.max.guess = fcDecode(c.slice(1).map(parse)); } });
  op('princess', { ask: 'cards4', text: () => 'Take the five cards back, turn away and pocket one. Hand back the rest. Which four do you show him?',
    run(S, p, c) { S.you.shown = c.map(parse); } });
  op('mirror', { text: () => 'Deal the cards from both ends at once: one from the top and one from the bottom, in pairs.',
    run(S) { const pairs = []; const d = S.deck.slice(); while (d.length > 1) pairs.push([d.shift(), d.pop()].map((x) => ({ ...x, up: true }))); S.piles = pairs; S.layout = 'rows'; S.deck = []; } });
  op('halves', { ask: 'option', options: () => ['Cut the packet in half and put the halves side by side', 'Deal half of the packet one card at a time onto the table'], text: () => 'Split the packet into two halves.',
    run(S, p, c) { const n = S.deck.length / 2; if (c === 0) S.piles = [S.deck.slice(0, n), S.deck.slice(n)]; else { const a = []; for (let i = 0; i < n; i++) a.unshift(S.deck[i]); S.piles = [a, S.deck.slice(n)]; } S.deck = []; } });
  op('pairs', { text: () => 'Turn over the top cards of the two piles together, pair after pair.', run(S) { const [a, b] = S.piles; S.piles = a.map((x, i) => [{ ...x, up: true }, { ...b[i], up: true }]); S.layout = 'rows'; } });
  op('turnpiles', { text: () => 'Turn all the piles face up.', run(S) { S.piles.forEach((pl) => pl.forEach((x) => { x.up = true; })); S.layout = 'cols'; } });
  op('turntops', { text: () => 'Turn over the top card of every pile.', run(S) { S.piles.forEach((pl) => { if (pl[0]) pl[0].up = true; }); } });
  op('spreadup', { text: (p) => p.t2 || 'Spread the packet on the table.', run(S) { S.layout = 'spread'; } });
  op('dealpairs', { text: () => 'Deal the top 20 cards face up in ten pairs. Gather the pairs, one on top of another.', run(S) { S.rest = S.rest.concat(S.deck.slice(20)); S.deck = S.deck.slice(0, 20);
    const pairs = []; for (let i = 0; i < 10; i++) { pairs.push(S.deck.slice(2 * i, 2 * i + 2).map((x) => ({ ...x, up: true }))); F(S, { deck: S.deck.slice(2 * i + 2), piles: pairs, layout: 'rows' }); } } });
  op('math1089', { who: 'max', text: () => 'Max deals three cards with different values from 1 to 9 and makes a three-digit number. He reverses it, takes the smaller from the larger, then adds that answer to its own reverse.',
    run(S, p, c, R) { const pool = S.deck.filter((x) => x.r <= 9); const vals = []; const used = []; while (vals.length < 3) { const x = R.pick(pool); if (!vals.includes(x.r) && (vals.length < 2 || Math.abs(x.r - vals[0]) >= 2)) { vals.push(x.r); used.push(x); } }
      const a = vals[0] * 100 + vals[1] * 10 + vals[2], b = vals[2] * 100 + vals[1] * 10 + vals[0]; let d = Math.abs(a - b); const rev = +String(d).padStart(3, '0').split('').reverse().join(''); S.max.n = d + rev; S.row = used.map((x) => ({ ...x, up: true })); } });
  op('countto', { ask: 'number', range: (S) => [1, S.deck.length], text: (p) => p.t2 || 'Count down to a card: which position?', run(S, p, c) { const card = S.deck[c - 1]; card.up = true; S.out = card; S.reveal = card; S.you.num = c; } });

  op('rowdown', { text: (p) => `Deal the top ${p.n} cards face down in a row.`, run(S, p) { S.row = S.deck.splice(0, p.n).map((x) => ({ ...x, up: false })); } });
  op('fliprow', { text: () => 'Turn over the card that is left.', run(S) { const c = S.row[0]; c.up = true; S.out = c; S.reveal = c; } });
  op('flipbottom', { text: () => 'Turn the last pile over and show its bottom card.', run(S) { const pl = S.piles[0], c = pl[pl.length - 1]; c.up = true; S.out = c; S.reveal = c; } });
  op('eliminate', { text: (p) => `Spell ${p.word.split('').join('-')}: for each letter move the top card to the bottom, then deal the next card onto the table. Repeat until one card is left.`,
    run(S, p) { const w = p.word.length; let d = S.deck.slice(); const gone = []; while (d.length > 1) { for (let i = 0; i < w; i++) { d.push(d.shift()); F(S, { deck: d, piles: [gone], say: p.word[i] }); } gone.unshift(d.shift()); F(S, { deck: d, piles: [gone] }); } S.piles = [gone]; S.deck = d; d[0].up = true; S.out = d[0]; S.reveal = d[0]; } });
  op('mswapsecret', { who: 'max', text: () => 'While you look away, Max swaps the two cards he did NOT think of.',
    run(S) { S.row0 = S.row.map((x) => x.id); const i = S.row.findIndex((x) => same(x, S.max.card)); const o = [0, 1, 2].filter((k) => k !== i); [S.row[o[0]], S.row[o[1]]] = [S.row[o[1]], S.row[o[0]]]; } });
  op('mswaps', { who: 'max', text: (p, S) => S && S.swaps ? 'Max swaps cards and tells you which places: ' + S.swaps.map(([a, b]) => ['left', 'middle', 'right'][a] + ' ↔ ' + ['left', 'middle', 'right'][b]).join(', ') + '.' : 'Max swaps pairs of cards several times, telling you which places he swaps each time.',
    run(S, p, c, R) { S.swaps = []; const n = R.int(3, 6); for (let k = 0; k < n; k++) { const a = R.int(0, 2); let b = R.int(0, 1); if (b >= a) b++; const x = Math.min(a, b), y = Math.max(a, b); S.swaps.push([x, y]); [S.row[x], S.row[y]] = [S.row[y], S.row[x]]; F(S); } } });
  op('turnrow', { text: () => 'Turn all the cards face up.', run(S) { S.row.forEach((x) => { x.up = true; }); } });
  op('deal13', { text: () => 'Count the deck into four piles of exactly 13 cards, from left to right, without changing the order.', run(S) { S.piles = [0, 1, 2, 3].map((k) => S.deck.slice(13 * k, 13 * k + 13)); S.deck = []; } });
  op('tear', { text: () => 'Max tears each of the four cards in half. Put one set of halves on top of the other, in the same order.',
    run(S) { const four = S.deck.splice(0, 4); const L = four.map((x) => ({ ...x, half: 'top' })), Rr = four.map((x) => ({ ...x, half: 'bottom' })); S.rest = S.rest.concat(S.deck); S.deck = L.concat(Rr); } });
  op('mspellname', { who: 'max', text: () => 'Max spells his name, M-A-X, moving one piece from the top to the bottom for each letter.', run(S) { S.deck = cutAt(S.deck, 3); } });
  op('mspellword', { who: 'max', text: (p) => `Max spells ${p.word.split('').join('-')}, moving one piece from the top to the bottom for each letter.`, run(S, p) { S.deck = cutAt(S.deck, p.word.length % S.deck.length); } });
  op('top3mid', { ask: 'option', options: () => ['Push the top three pieces into the middle', 'Push the top three pieces to the bottom'], text: () => 'Take the top three pieces together…',
    run(S, p, c, R) { const t3 = S.deck.splice(0, 3); if (c === 0) S.deck.splice(R.int(1, S.deck.length - 1), 0, ...t3); else S.deck.push(...t3); } });
  op('hidetop', { text: () => 'Max hides the top piece under the table without looking at it.', run(S) { S.max.card = S.deck.shift(); S.aside.push(S.max.card); } });
  op('showlast', { text: () => 'Max takes the hidden piece out; you turn over the bottom piece.', run(S) { const a = S.max.card, b = S.deck[S.deck.length - 1]; a.up = b.up = true; S.out = b; S.reveal = b; S.row = [a, b]; } });
  op('hinduglimpse', { ask: 'option', options: () => ['Tilt the packet a little and glimpse its bottom card while Max looks at it', 'Keep the packet level and look away'],
    text: () => 'Hindu shuffle the deck. Max says “stop!” and you show him the bottom card of the packet in your right hand.',
    run(S, p, c, R) { const k = R.int(8, 40); S.max.card = S.deck[S.deck.length - 1]; if (c === 0) S.you.key = S.max.card; S.deck = R.shuffle(S.deck.slice(0, -1)).concat(S.deck.slice(-1)); R.shuffle(S.deck); } });

  op('mlook', { who: 'max', text: () => 'Max counts down to his number and secretly looks at the card there. He leaves the deck as it was.', run(S) { S.max.card = S.deck[S.max.n - 1]; } });
  op('mcountup', { who: 'max', text: () => 'Max deals cards onto the table, counting from his number up to 10, and turns over the card on “10”.',
    run(S) { const k = 11 - S.max.n; const pile = []; for (let i = 0; i < k; i++) pile.unshift(S.deck.shift()); pile[0].up = true; S.out = pile[0]; S.reveal = pile[0]; S.piles = [pile]; } });
  op('mremainders', { who: 'max', text: (p, S) => S && S.rems ? `Max deals his cards into 3 piles: ${S.rems[0]} left over. Into 4 piles: ${S.rems[1]} left over. Into 5 piles: ${S.rems[2]} left over.` : 'Max deals his secret cards into 3 piles, then 4 piles, then 5 piles, and tells you how many are left over each time.',
    run(S) { const n = S.max.n; S.rems = [n % 3, n % 4, n % 5]; } });
  op('mtakecards', { who: 'max', text: () => 'Max secretly takes that many cards.', run(S) { S.aside.push(...S.deck.splice(0, S.max.n)); } });
  op('nimstart', { text: () => 'Deal 21 cards in a row. You and Max take turns: each time you take 1, 2 or 3 cards. Whoever takes the last card wins. You go first.', run(S) { S.nim = 21; S.row = S.deck.splice(0, 21).map((x) => ({ ...x, up: true })); S.nimLast = null; } });
  op('nimyou', { ask: 'number', range: (S) => [1, Math.min(3, S.nim)], text: (p, S) => `${S && S.nim != null ? S.nim : 21} cards left. How many do you take?`,
    run(S, p, c) { S.nim -= c; S.row.splice(0, c); S.nimLast = 'you'; } });
  op('nimmax', { who: 'max', text: (p, S) => 'Max takes his cards.', run(S, p, c, R) { const k = Math.min(S.nim, S.nim % 4 || R.int(1, 3)); S.maxTook = k; S.nim -= k; S.row.splice(0, k); S.nimLast = 'max'; } });
  op('glide', { ask: 'option', options: () => ['Glide: pull back the bottom card and deal the one above it', 'Deal the bottom card'], text: () => 'Show Max the bottom card of the deck, turn the deck face down again and deal “that card” onto the table.',
    run(S, p, c) { S.shown = S.deck[S.deck.length - 1]; const i = c === 0 ? S.deck.length - 2 : S.deck.length - 1; S.tabled = S.deck.splice(i, 1)[0]; S.piles = [[S.tabled]]; } });
  op('mturntabled', { who: 'max', text: () => 'Max snaps his fingers and turns over the card on the table.', run(S) { S.tabled.up = true; S.out = S.tabled; S.reveal = S.tabled; } });
  op('square', { text: () => 'Lay the top 16 cards face up in a square of 4 rows and 4 columns, row by row.', run(S) { S.piles = [0, 1, 2, 3].map((r) => S.deck.slice(4 * r, 4 * r + 4).map((x) => ({ ...x, up: true }))); S.rest = S.rest.concat(S.deck.slice(16)); S.deck = []; S.layout = 'rows'; } });
  op('msquare', { who: 'max', text: () => 'Max picks a card, and removes the other cards in its row and column. He does this four times, until he holds four cards.',
    run(S, p, c, R) { const cols = R.shuffle([0, 1, 2, 3]); S.max.cards = cols.map((col, r) => S.piles[r][col]); S.max.sum = S.max.cards.reduce((a, x) => a + x.r, 0); S.mark = { cells: cols.map((col, r) => [r, col]) }; } });
  op('bottomdeal', { ask: 'option', options: () => ['Deal yourself the bottom card', 'Deal yourself the top card'], text: () => 'Deal one round of four hands. When you get to your own card…',
    run(S, p, c) { if (!S.piles.length || S.layout !== 'rows') { S.piles = [[], [], [], []]; S.layout = 'rows'; } for (let j = 0; j < 3; j++) S.piles[j].push({ ...S.deck.shift(), up: true }); S.piles[3].push({ ...(c === 0 ? S.deck.pop() : S.deck.shift()), up: true }); } });
  op('halving', { text: () => 'Deal the packet into two piles, left and right, one card at a time. Throw away the left pile and pick up the right one. Repeat until one card is left.',
    run(S) { let d = S.deck.slice(); while (d.length > 1) { const L = [], Rr = []; d.forEach((c, i) => { (i % 2 ? Rr : L).unshift(c); F(S, { deck: d.slice(i + 1), piles: [L, Rr] }); }); d = Rr; F(S, { deck: d, piles: [] }); } S.deck = d; d[0].up = true; S.out = d[0]; S.reveal = d[0]; } });
  op('groups', { text: (p) => `Deal the deck face up in groups of ${p.k}.`, run(S, p) { const g = []; for (let i = 0; i < S.deck.length; i += p.k) g.push(S.deck.slice(i, i + p.k).map((x) => ({ ...x, up: true }))); S.piles = g; S.deck = []; S.layout = 'rows'; } });
  op('mturnone', { who: 'max', text: () => 'Max turns over the next card.', run(S) { const c = S.deck.shift(); c.up = true; S.row.push(c); } });
  op('callcolor', { ask: 'option', options: () => ['Red', 'Black'], text: () => 'Call the colour of the next card before Max turns it over.',
    run(S, p, c) { const card = S.deck.shift(); card.up = true; S.row.push(card); (S.you.answers = S.you.answers || []).push((c === 0) === red(card)); } });
  op('namein', { ask: 'card', text: () => 'Name one of the cards in Max’s hand.', run(S, p, c) { (S.you.answers = S.you.answers || []).push(c); } });
  op('spellcard', { text: (p, S) => 'Max names his card. Spell it, dealing one card onto the table for each letter, and turn over the card on the last letter.',
    run(S) { const w = spelled(S.max.card); const pile = []; S.piles = [pile]; for (let i = 0; i < w.length; i++) { pile.unshift(S.deck.shift()); F(S, { say: w[i] }); } pile[0].up = true; S.out = pile[0]; S.reveal = pile[0]; S.piles = [pile]; } });
  op('flipany', { who: 'max', text: () => 'While you look away, Max turns over any two cards at a time, as often as he likes. Then he covers one card with his hand.',
    run(S, p, c, R) { const n = R.int(3, 9); for (let k = 0; k < n; k++) { const a = R.int(0, S.row.length - 1); let b = R.int(0, S.row.length - 2); if (b >= a) b++; S.row[a].up = !S.row[a].up; S.row[b].up = !S.row[b].up; } S.max.cover = R.int(0, S.row.length - 1); S.mark = { row: S.max.cover }; } });
  op('rowfacedown', { text: () => 'Turn the cards face down in a row.', run(S) { S.row.forEach((x) => { x.up = false; }); } });

  op('msplitcut', { who: 'max', text: () => 'Max cuts the deck into two piles side by side: the top part on the left.', run(S, p, c, R) { const k = R.int(20, 32); S.piles = [S.deck.slice(0, k), S.deck.slice(k)]; S.deck = []; } });
  op('mpickpile', { who: 'max', text: () => 'Max takes a card from the middle of the left pile, looks at it, and puts it on top of the right pile.',
    run(S, p, c, R) { const A = S.piles[0]; const [card] = A.splice(R.int(3, A.length - 4), 1); S.max.card = card; S.piles[1].unshift(card); } });
  op('stackpiles', { ask: 'option', options: () => ['Put the left pile on top of the right pile', 'Put the right pile on top of the left pile'], text: () => 'Put the two piles together.',
    run(S, p, c) { const [A, B] = S.piles; S.deck = c === 0 ? A.concat(B) : B.concat(A); S.piles = []; } });
  op('reveal', { text: (p) => p.t2 || 'The reveal!', run() {} });

  /* ------------------------------------------------------------------ running a trick */
  function begin(trick, deck, seed) {
    return { trick: trick.id, i: 0, deck: clone(deck), start: clone(deck), piles: [], row: [], aside: [], rest: [], hand: [], max: {}, you: {}, mark: null, layout: 'stacks',
      seed: seed >>> 0, R: rng(seed), mistakes: [], hints: 0, done: false, ok: null, log: [] };
  }
  const steps = (T) => T.steps;
  // Skip steps whose `when` says they are not needed now (e.g. the second half of an equivoque).
  function settle(T, S) { while (S.i < T.steps.length && T.steps[S.i].when && !T.steps[S.i].when(S)) S.i++; if (S.i >= T.steps.length && !S.done) { S.done = true; S.ok = !!safe(() => T.goal(S)); } return S; }
  function safe(f) { try { return f(); } catch (e) { return false; } }
  function pending(T, S) { settle(T, S); if (S.done) return null; const st = T.steps[S.i], o = OPS[st.op]; if (!o) throw new Error('unknown op ' + st.op);
    const ask = typeof o.ask === 'function' ? o.ask(st) : o.ask; return { step: st, op: o, who: o.who, ask, index: S.i }; }
  function solve(T, S) { const pd = pending(T, S); if (!pd || !pd.ask) return undefined; const st = pd.step; return st.solve !== undefined ? (typeof st.solve === 'function' ? st.solve(S, st) : st.solve) : pd.op.solve ? pd.op.solve(S, st) : undefined; }
  function judge(st, S, choice, right) { if (right === undefined) return true; if (st.check) return !!safe(() => st.check(S, choice)); return JSON.stringify(choice) === JSON.stringify(right); }
  function act(T, S, choice) {
    const pd = pending(T, S); if (!pd) return S; const st = pd.step;
    if (pd.ask) { const right = solve(T, S); if (!judge(st, S, choice, right)) S.mistakes.push({ i: S.i, choice, right }); }
    pd.op.run(S, st, choice, S.R); S.log.push({ i: S.i, op: st.op, choice }); S.i++; return settle(T, S);
  }
  // Perform a trick with Max's method for every choice. Returns the final state.
  function simulate(T, deck, seed, policy) {
    const S = begin(T, deck, seed); let guard = 0;
    while (!S.done && guard++ < 400) { const pd = pending(T, S); if (!pd) break; act(T, S, pd.ask ? (policy ? policy(T, S, pd) : solve(T, S)) : undefined); }
    return S;
  }
  // Max checks a setup by performing the trick in his head with many different spectators.
  function works(T, deck, tries = 60) { for (let k = 1; k <= tries; k++) { const S = simulate(T, deck, 7919 * k + 13); if (!S.ok) return false; } return true; }
  function arranged(T) { return T.arrange ? T.arrange(plain()) : plain(); }

  const API = { SUITS, SYM, RN, WORD, SWORD, mk, parse, plain, label, red, same, mate, spelled, val10, plainIndex, siNext, siStack, ekStack, ekNext, EK, SI, rng, clone, cutAt, flipBlock,
    dealInto, words, binary, view, fcSolve, fcDecode, OPS, begin, pending, solve, act, simulate, works, arranged, settle, where };
  if (typeof module === 'object' && module.exports) module.exports = API; else root.CUMagicEngine = API;
})(typeof window !== 'undefined' ? window : globalThis);

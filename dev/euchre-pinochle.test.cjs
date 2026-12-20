// Euchre and Pinochle engine checks (7.2). No browser. Run: node dev/euchre-pinochle.test.cjs
'use strict';
const assert = require('node:assert');
const path = require('node:path');
const E = require(path.join(__dirname, '..', 'euchre-engine.js'));
const P = require(path.join(__dirname, '..', 'pinochle-engine.js'));

let passed = 0;
function test(name, fn) { fn(); passed++; console.log('ok  ' + name); }
const ecard = id => ({ s: id[0], r: id.slice(1), v: E.R.indexOf(id.slice(1)), id });
const pcard = (id, k = 'a') => ({ s: id[0], r: id.slice(1), v: P.R.indexOf(id.slice(1)), id: id + k });
const hand = (mk, ...ids) => ids.map(x => mk(x));

function playOut(Engine, opts, onStep) {
  const s = Engine.create(opts); let steps = 0;
  while (s.phase !== 'end') {
    if (++steps > 200000) throw new Error('game did not finish');
    if (s.phase === 'score') { onStep && onStep(s, 'score'); assert(Engine.apply(s, 0, { type: 'continue' })); continue; }
    if (s.phase === 'meld') { for (let p = 0; p < 4; p++) if (!s.meldReady[p]) assert(Engine.apply(s, p, { type: 'ready' })); continue; }
    const p = s.actor, a = Engine.botAction(s, p);
    onStep && onStep(s, 'before', p, a);
    assert(Engine.apply(s, p, a), 'bot move must be legal: ' + JSON.stringify(a) + ' in ' + s.phase);
  }
  return s;
}

/* ---------------- Euchre ---------------- */
test('euchre: deck is 24 cards, five each, four in the kitty, up card on top', () => {
  const s = E.create({ seed: 5, dealer: 3 });
  assert.deepStrictEqual(s.h.map(h => h.length), [5, 5, 5, 5]);
  assert.strictEqual(s.kitty.length, 4);
  const all = new Set([...s.h.flat(), ...s.kitty].map(c => c.id));
  assert.strictEqual(all.size, 24);
  assert.strictEqual(s.up, s.kitty[3]);
  assert.strictEqual(s.actor, 0, 'left of the dealer bids first');
});
test('euchre: bowers rank above the ace and the left bower is a trump', () => {
  const t = '♥';
  assert.strictEqual(E.suitOf(ecard('♦J'), t), '♥');
  assert.strictEqual(E.suitOf(ecard('♣J'), t), '♣');
  const trick = [{ p: 0, card: ecard('♥A') }, { p: 1, card: ecard('♦J') }, { p: 2, card: ecard('♥J') }, { p: 3, card: ecard('♥K') }];
  assert.strictEqual(E.trickWinner(trick, t), 2);
  assert.strictEqual(E.trickWinner(trick.slice(0, 2), t), 1);
  // Off-suit card that is not led never wins.
  assert.strictEqual(E.trickWinner([{ p: 0, card: ecard('♠9') }, { p: 1, card: ecard('♣A') }], t), 0);
});
test('euchre: left bower must follow trump, and cannot follow its printed suit', () => {
  const s = E.create({ seed: 1, dealer: 3 });
  s.phase = 'play'; s.trump = '♥'; s.maker = 0; s.actor = 1;
  s.h[1] = hand(ecard, '♦J', '♦A', '♠9');
  s.trick = [{ p: 0, card: ecard('♥9') }];
  assert.deepStrictEqual(E.playable(s, 1).map(c => c.id), ['♦J']);
  s.trick = [{ p: 0, card: ecard('♦9') }];
  assert.deepStrictEqual(E.playable(s, 1).map(c => c.id), ['♦A']);
});
test('euchre: ordering up gives the dealer the card and a discard', () => {
  const s = E.create({ seed: 9, dealer: 3 });
  const up = s.up;
  assert(E.apply(s, 0, { type: 'order' }));
  assert.strictEqual(s.phase, 'discard'); assert.strictEqual(s.actor, 3);
  assert(s.h[3].some(c => c.id === up.id)); assert.strictEqual(s.h[3].length, 6);
  assert(E.apply(s, 3, { type: 'discard', id: s.h[3][0].id }));
  assert.strictEqual(s.h[3].length, 5); assert.strictEqual(s.phase, 'play'); assert.strictEqual(s.actor, 0);
  assert.strictEqual(s.trump, up.s); assert.strictEqual(s.maker, 0);
});
test('euchre: second round cannot name the turned-down suit; stick the dealer', () => {
  const s = E.create({ seed: 11, dealer: 3 });
  for (const p of [0, 1, 2, 3]) assert(E.apply(s, p, { type: 'pass' }));
  assert.strictEqual(s.phase, 'bid2');
  assert(!E.legal(s, 0).some(a => a.suit === s.turnedDown));
  for (const p of [0, 1, 2]) assert(E.apply(s, p, { type: 'pass' }));
  assert(!E.legal(s, 3).some(a => a.type === 'pass'), 'dealer is stuck');
  const s2 = E.create({ seed: 11, dealer: 3, stickDealer: false });
  for (const p of [0, 1, 2, 3, 0, 1, 2]) E.apply(s2, p, { type: 'pass' });
  assert(E.apply(s2, 3, { type: 'pass' }));
  assert.strictEqual(s2.dealer, 0); assert.strictEqual(s2.hand, 2); assert.strictEqual(s2.phase, 'bid1');
});
test('euchre: going alone sits the partner out; partner of dealer alone means no pickup', () => {
  const s = E.create({ seed: 3, dealer: 3 });
  assert(E.apply(s, 0, { type: 'pass' }));
  assert(E.apply(s, 1, { type: 'order', alone: true }));
  assert.strictEqual(s.out, 3); assert.strictEqual(s.phase, 'play'); assert.strictEqual(s.h[3].length, 5);
  assert.strictEqual(s.actor, 0);
  // Three cards make a trick.
  for (let i = 0; i < 3; i++) { const p = s.actor; E.apply(s, p, E.botAction(s, p)); }
  assert.strictEqual(s.tricks.reduce((a, b) => a + b), 1);
});
test('euchre: scoring — 1 for three tricks, 2 for a march, 4 alone, 2 for a euchre', () => {
  let kinds = new Set();
  for (let g = 0; g < 80; g++) playOut(E, { seed: 100 + g }, (s, k) => {
    if (k !== 'score') return;
    const r = s.result; kinds.add(r.kind);
    const mt = r.maker % 2, expect = [0, 0];
    if (r.makerTricks === 5) expect[mt] = r.alone ? 4 : 2; else if (r.makerTricks >= 3) expect[mt] = 1; else expect[1 - mt] = 2;
    assert.deepStrictEqual(r.points, expect);
  });
  assert(kinds.has('made') && kinds.has('march') && kinds.has('euchred'));
});
test('euchre: 200 bot games finish with a winner at the target, and every hand has five tricks', () => {
  for (let g = 0; g < 200; g++) {
    const s = playOut(E, { seed: g + 1, target: [5, 10][g % 2] }, (s, k) => {
      if (k === 'score') assert.strictEqual(s.tricks.reduce((a, b) => a + b), 5);
    });
    assert(s.score[s.winner] >= s.options.target);
    assert(s.score[1 - s.winner] < s.options.target);
  }
});
test('euchre: view hides other hands and the up card after it is turned down', () => {
  const s = E.create({ seed: 4, dealer: 3 });
  const v = E.view(s, 0);
  assert.strictEqual(v.me.length, 5); assert(!('h' in v)); assert.deepStrictEqual(v.counts, [5, 5, 5, 5]);
  assert(v.up);
  for (const p of [0, 1, 2, 3]) E.apply(s, p, { type: 'pass' });
  assert.strictEqual(E.view(s, 0).up, null);
});
test('euchre: illegal moves are refused', () => {
  const s = E.create({ seed: 4, dealer: 3 });
  assert(!E.apply(s, 2, { type: 'pass' }), 'not your turn');
  assert(!E.apply(s, 0, { type: 'call', suit: '♠' }), 'no calls in round one');
  assert(E.apply(s, 0, { type: 'order' }));
  assert(!E.apply(s, 3, { type: 'discard', id: 'nope' }));
});

/* ---------------- Pinochle ---------------- */
test('pinochle: 48-card deck, twelve each, two of every card', () => {
  const s = P.create({ seed: 1, dealer: 3 });
  assert.deepStrictEqual(s.h.map(h => h.length), [12, 12, 12, 12]);
  const ids = s.h.flat().map(c => c.id);
  assert.strictEqual(new Set(ids).size, 48);
  const kinds = {}; s.h.flat().forEach(c => kinds[c.s + c.r] = (kinds[c.s + c.r] || 0) + 1);
  assert(Object.values(kinds).every(n => n === 2)); assert.strictEqual(Object.keys(kinds).length, 24);
});
test('pinochle: meld values', () => {
  const m = (ids, t) => P.meld(ids.map((x, i) => pcard(x, 'ab'[i % 2] + i)), t);
  assert.strictEqual(m(['♠A', '♠10', '♠K', '♠Q', '♠J'], '♠').total, 150);
  assert.strictEqual(m(['♠A', '♠10', '♠K', '♠Q', '♠J', '♠K', '♠Q'], '♠').total, 190, 'run plus a second royal marriage');
  assert.strictEqual(m(['♠A', '♠10', '♠K', '♠Q', '♠J', '♠A', '♠10', '♠K', '♠Q', '♠J'], '♠').total, 1500 + 0);
  assert.strictEqual(m(['♥K', '♥Q'], '♠').total, 20);
  assert.strictEqual(m(['♥K', '♥Q'], '♥').total, 40);
  assert.strictEqual(m(['♥9', '♥9'], '♥').total, 20);
  assert.strictEqual(m(['♠Q', '♦J'], '♣').total, 40);
  assert.strictEqual(m(['♠Q', '♦J', '♠Q', '♦J'], '♣').total, 300);
  assert.strictEqual(m(['♠A', '♥A', '♦A', '♣A'], '♣').total, 100);
  assert.strictEqual(m(['♠A', '♥A', '♦A', '♣A', '♠A', '♥A', '♦A', '♣A'], '♣').total, 1000);
  assert.strictEqual(m(['♠K', '♥K', '♦K', '♣K'], null).total, 80);
  assert.strictEqual(m(['♠Q', '♥Q', '♦Q', '♣Q'], null).total, 60);
  assert.strictEqual(m(['♠J', '♥J', '♦J', '♣J'], null).total, 40);
  // Kings around plus queens around plus four marriages plus pinochle.
  assert.strictEqual(m(['♠K', '♥K', '♦K', '♣K', '♠Q', '♥Q', '♦Q', '♣Q', '♦J'], '♣').total, 80 + 60 + 20 * 3 + 40 + 40);
});
test('pinochle: must follow and head the trick; must trump and overtrump when void', () => {
  const s = P.create({ seed: 1, dealer: 3 });
  s.phase = 'play'; s.trump = '♥'; s.actor = 1;
  s.h[1] = [pcard('♠9'), pcard('♠K'), pcard('♠A'), pcard('♥9'), pcard('♥A')];
  s.trick = [{ p: 0, card: pcard('♠10') }];
  assert.deepStrictEqual(P.playable(s, 1).map(c => c.id), ['♠Aa'], 'must beat the ten with the ace');
  s.trick = [{ p: 0, card: pcard('♠A', 'b') }];
  assert.deepStrictEqual(P.playable(s, 1).map(c => c.id).sort(), ['♠9a', '♠Aa', '♠Ka'].sort(), 'cannot beat: any spade');
  s.trick = [{ p: 0, card: pcard('♠9', 'b') }, { p: 3, card: pcard('♥K') }].map((x, i) => ({ ...x, p: [3, 0][i] }));
  assert.deepStrictEqual(P.playable(s, 1).map(c => c.id).sort(), ['♠9a', '♠Aa', '♠Ka'].sort(), 'trumped already: any spade');
  s.h[1] = [pcard('♦9'), pcard('♥9'), pcard('♥A')];
  s.trick = [{ p: 0, card: pcard('♣9') }];
  assert.deepStrictEqual(P.playable(s, 1).map(c => c.id).sort(), ['♥9a', '♥Aa'].sort(), 'void: must trump');
  s.trick = [{ p: 3, card: pcard('♣9') }, { p: 0, card: pcard('♥10') }];
  assert.deepStrictEqual(P.playable(s, 1).map(c => c.id), ['♥Aa'], 'must overtrump');
  s.h[1] = [pcard('♦9'), pcard('♦A')];
  assert.strictEqual(P.playable(s, 1).length, 2, 'no suit, no trump: anything');
});
test('pinochle: of two identical cards the first one played wins', () => {
  const trick = [{ p: 0, card: pcard('♠A') }, { p: 1, card: pcard('♠A', 'b') }, { p: 2, card: pcard('♠10') }, { p: 3, card: pcard('♠9') }];
  assert.strictEqual(P.winnerIndex(trick, '♥'), 0);
  assert.strictEqual(P.winnerIndex([{ p: 0, card: pcard('♠A') }, { p: 1, card: pcard('♥9') }], '♥'), 1);
});
test('pinochle: bidding — minimum, steps of 10, dealer stuck when three pass', () => {
  const s = P.create({ seed: 2, dealer: 3, pass: false });
  const first = P.legal(s, 0).filter(a => a.type === 'bid')[0];
  assert.strictEqual(first.amount, 250);
  for (const p of [0, 1, 2]) assert(P.apply(s, p, { type: 'pass' }));
  assert(!P.legal(s, 3).some(a => a.type === 'pass'));
  assert(P.apply(s, 3, { type: 'bid', amount: 250 }));
  assert.strictEqual(s.phase, 'trump'); assert.strictEqual(s.bidder, 3);
  const t = P.create({ seed: 2, dealer: 3 });
  assert(P.apply(t, 0, { type: 'bid', amount: 250 }));
  assert(!P.apply(t, 1, { type: 'bid', amount: 255 }));
  assert(!P.apply(t, 1, { type: 'bid', amount: 250 }));
  assert(P.apply(t, 1, { type: 'bid', amount: 300 }));
  assert(P.apply(t, 2, { type: 'pass' })); assert(P.apply(t, 3, { type: 'pass' }));
  assert.strictEqual(t.actor, 0);
  assert(P.apply(t, 0, { type: 'pass' }));
  assert.strictEqual(t.phase, 'trump'); assert.strictEqual(t.bidder, 1); assert.strictEqual(t.bid, 300);
});
test('pinochle: passing four cards each way', () => {
  const s = P.create({ seed: 3, dealer: 3, pass: true });
  P.apply(s, 0, { type: 'bid', amount: 250 }); for (const p of [1, 2, 3]) P.apply(s, p, { type: 'pass' });
  assert(P.apply(s, 0, { type: 'trump', suit: '♣' }));
  assert.strictEqual(s.phase, 'passPartner'); assert.strictEqual(s.actor, 2);
  assert(!P.apply(s, 2, { type: 'pass-cards', ids: s.h[2].slice(0, 3).map(c => c.id) }), 'exactly four');
  assert(!P.apply(s, 2, { type: 'pass-cards', ids: s.h[0].slice(0, 4).map(c => c.id) }), 'your own cards');
  const give = s.h[2].slice(0, 4).map(c => c.id);
  assert(P.apply(s, 2, { type: 'pass-cards', ids: give }));
  assert.strictEqual(s.h[0].length, 16); assert.strictEqual(s.h[2].length, 8);
  assert(give.every(id => s.h[0].some(c => c.id === id)));
  assert(P.apply(s, 0, P.botAction(s, 0)));
  assert.deepStrictEqual(s.h.map(h => h.length), [12, 12, 12, 12]);
  assert.strictEqual(s.phase, 'meld');
});
test('pinochle: 150 bot games — 250 points per hand, scoring follows the bid', () => {
  for (const pass of [true, false]) for (let g = 0; g < 75; g++) {
    const s = playOut(P, { seed: 500 + g, pass }, (s, k) => {
      if (k !== 'score') return;
      const r = s.result, bt = r.bidder % 2;
      assert.strictEqual(r.counters[0] + r.counters[1], 250);
      assert.strictEqual(r.tricks[0] + r.tricks[1], 12);
      for (const t of [0, 1]) {
        const total = (r.tricks[t] ? r.meld[t] : 0) + r.counters[t];
        assert.strictEqual(r.points[t], t === bt ? (total >= r.bid ? total : -r.bid) : total);
      }
    });
    assert(s.score[s.winner] >= s.options.target);
  }
});
test('pinochle: view hides other hands', () => {
  const s = P.create({ seed: 4 });
  const v = P.view(s, 1);
  assert.strictEqual(v.me.length, 12); assert(!('h' in v));
});

console.log('\n' + passed + ' checks passed');

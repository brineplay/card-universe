// 7.4 play hub, without a browser: favorites, recently played, match history caps and cleaning (play-hub.js),
// and the cloud merge of the synced part (cloud-sync.js mergeHub). Run: node --test dev/play-hub-check.cjs
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');

function hub() {
  const store = new Map();
  const g = {
    localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
    addEventListener() {}, dispatchEvent() {}, CustomEvent: class { constructor(t) { this.type = t; } },
    setTimeout: (f) => f(),
  };
  g.window = g;
  new Function('window', 'globalThis', 'localStorage', 'setTimeout', 'CustomEvent', fs.readFileSync(path.join(ROOT, 'play-hub.js'), 'utf8'))(g, g, g.localStorage, g.setTimeout, g.CustomEvent);
  return { H: g.CUPlayHub, store, g };
}
function mergeHub() {
  const src = fs.readFileSync(path.join(ROOT, 'cloud-sync.js'), 'utf8');
  const m = /function mergeHub\(b,l,r\)\{[\s\S]*?\n/.exec(src);
  assert.ok(m, 'mergeHub is in cloud-sync.js');
  const mergeArr = x => (Array.isArray(x) ? x : []);
  return new Function('mergeArr', m[0] + ';return mergeHub')(mergeArr);
}

test('favorites: star, unstar, order, game ids of variants', () => {
  const { H } = hub();
  assert.deepEqual(H.favorites(), []);
  H.setFav('hearts', true); H.setFav('durak-transfer', true); H.setFav('mercy', true);
  assert.deepEqual(H.favorites(), ['hearts', 'durak', 'uno']);
  assert.equal(H.isFav('durak-throw'), true);
  H.toggleFav('hearts');
  assert.deepEqual(H.favorites(), ['durak', 'uno']);
  assert.equal(H.setFav('../evil', true), false);
  assert.equal(H.gameOf('poker-holdem'), 'poker');
});

test('matches: begin and finish, duration, recent game with replay link, duplicates ignored, bad links dropped', () => {
  const { H, store } = hub();
  H.begin('lib', { key: 'k1', game: 'durak', label: 'Durak · Transfer', href: 'library.html?game=durak&bots=2&replay=1', mode: 'solo' });
  assert.equal(H.recent()[0].p, 'library.html?game=durak&bots=2&replay=1');
  const e = H.finish('lib', { id: 'm1', result: 'w', opponents: [['James', 1], ['Michael', 1]], score: 'You 1 · James 0 · Michael 0' });
  assert.equal(e.g, 'durak'); assert.equal(e.m, 'solo'); assert.equal(e.r, 'w'); assert.equal(e.n, 'Durak · Transfer');
  assert.deepEqual(e.o, [['James', 1], ['Michael', 1]]);
  assert.equal(H.finish('lib', { id: 'm1', game: 'durak', result: 'l' }), null, 'the same match is recorded once');
  assert.equal(H.history().length, 1);
  assert.equal(H.finish('x', { id: 'm2', game: 'hearts', result: 'w', href: 'https://evil.example/' }).p, '', 'outside links are dropped');
  assert.equal(H.finish('x', { id: 'm3', game: 'hearts', result: 'maybe' }), null, 'unknown results are refused');
  assert.equal(H.history({ game: 'hearts' }).length, 1);
  const prof = JSON.parse(store.get('cu-profile'));
  assert.equal(prof.hub.h.length, 2); assert.equal(prof.hub.h[0].rv, undefined, 'review ids stay on the device');
});

test('caps: device history, synced history and recent games', () => {
  const { H, store } = hub();
  for (let i = 0; i < 180; i++) H.finish('s', { id: 'id' + i, game: i % 2 ? 'hearts' : 'spades', label: 'Game ' + (i % 12), result: 'l', href: 'party.html?game=hearts&solo=1' });
  assert.equal(JSON.parse(store.get('cu-play-hub-v1')).h.length, H.MAX_LOCAL);
  assert.equal(JSON.parse(store.get('cu-profile')).hub.h.length, H.MAX_SYNC);
  assert.ok(H.recent().length <= H.MAX_RECENT);
  assert.equal(H.all()[0].i, 'id179', 'newest first');
  H.clearHistory();
  assert.equal(H.all().length, 0);
  assert.ok(JSON.parse(store.get('cu-profile')).hub.c > 0, 'the clear time syncs');
});

test('existing profile keys stay untouched', () => {
  const { H, store } = hub();
  store.set('cu-profile', JSON.stringify({ name: 'Ann', games: 4, wins: 2, mastery: { x: 1 } }));
  H.setFav('gin', true);
  const p = JSON.parse(store.get('cu-profile'));
  assert.equal(p.name, 'Ann'); assert.equal(p.games, 4); assert.deepEqual(p.mastery, { x: 1 }); assert.deepEqual(Object.keys(p.hub.f), ['gin']);
});

test('cloud merge: newest favorite change wins, matches joined by id, capped, cleared history stays cleared', () => {
  const merge = mergeHub();
  const l = { f: { hearts: 100, gin: -300 }, r: [{ g: 'hearts', n: 'Hearts', p: 'party.html?game=hearts&solo=1', m: 'solo', t: 50 }], h: [{ i: 'a', t: 10 }, { i: 'b', t: 30 }] };
  const r = { f: { hearts: -200, gin: 250, uno: 5 }, r: [{ g: 'uno', n: 'Classic UNO', p: 'uno.html', m: 'solo', t: 60 }], h: [{ i: 'b', t: 30 }, { i: 'c', t: 20 }] };
  const m = merge(undefined, l, r);
  assert.deepEqual(m.f, { hearts: -200, gin: -300, uno: 5 });
  assert.deepEqual(m.h.map(x => x.i), ['b', 'c', 'a']);
  assert.deepEqual(m.r.map(x => x.g), ['uno', 'hearts']);
  const many = { h: Array.from({ length: 40 }, (_, i) => ({ i: 'x' + i, t: i })) };
  assert.equal(merge(undefined, many, {}).h.length, 25);
  const cleared = merge(undefined, { c: 25, h: [] }, { h: [{ i: 'old', t: 20 }, { i: 'new', t: 30 }] });
  assert.deepEqual(cleared.h.map(x => x.i), ['new']); assert.equal(cleared.c, 25);
});

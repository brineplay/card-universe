// Usage: node dev/pass-check.js [repoRoot]
// Season pass logic: level curve, season boundaries and rollover (also across an offline gap),
// XP sources and caps, challenges, claim idempotency, the 7-day claim window, ownership after the
// season ends, the two-device cloud merge, and that every season item renders.
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const ROOT = process.argv[2] || path.join(__dirname, '..');
let failures = 0, passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('ok   ' + name); } catch (e) { failures++; console.log('FAIL ' + name + '\n     ' + (e && e.stack || e).split('\n').slice(0, 3).join('\n     ')); }
}
const same = (a, b, m) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), m);
const D = (s) => Date.parse(s + (s.length === 10 ? 'T00:00:00Z' : ''));

// A browser-like sandbox with economy.js, pass-core.js, avatar-art.js, cosmetics.js and cloud-sync.js.
function sandbox(start) {
  const store = new Map();
  let t = start;
  const ctx = {
    console, Math, JSON, Intl, Promise, Map, Set, URL, encodeURIComponent, decodeURIComponent, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, queueMicrotask() {},
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } },
    sessionStorage: { getItem: () => null, setItem() {} },
    CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o && o.detail; } }, Event: class { constructor(type) { this.type = type; } },
    document: { readyState: 'complete', visibilityState: 'visible', addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ style: {}, setAttribute() {}, append() {} }), documentElement: { dataset: {}, style: { setProperty() {} } }, head: { append() {} }, body: null },
    navigator: {}, location: { href: 'http://x/', hostname: 'x', pathname: '/', search: '', hash: '' }, matchMedia: () => ({ matches: false }),
    fetch: () => Promise.reject(new Error('offline')),
  };
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
  ctx.events = [];
  ctx.dispatchEvent = (e) => { ctx.events.push(e); return true; };
  ctx.addEventListener = () => {}; ctx.removeEventListener = () => {};
  const RealDate = Date;
  ctx.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [t])); } static now() { return t; } };
  vm.createContext(ctx);
  for (const f of ['economy.js', 'pass-core.js', 'cosmetic-assets.js', 'avatar-art.js', 'cosmetics.js', 'cloud-sync.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  ctx.setNow = (v) => { t = v; };
  ctx.E = ctx.CUEconomy; ctx.P = ctx.CUPass; ctx.A = ctx.CUPassArt;
  return ctx;
}
const mid1 = D('2027-01-10T12:00:00Z');

test('level curve', () => {
  const { P } = sandbox(mid1);
  assert.strictEqual(P.need(0), 0); assert.strictEqual(P.need(1), 20); assert.strictEqual(P.need(2), 300);
  assert.strictEqual(P.need(10), 2756); assert.strictEqual(P.need(25), 8396); assert.strictEqual(P.need(50), 20796);
  assert.strictEqual(P.levelOf(0), 0); assert.strictEqual(P.levelOf(19), 0); assert.strictEqual(P.levelOf(20), 1);
  assert.strictEqual(P.levelOf(299), 1); assert.strictEqual(P.levelOf(300), 2); assert.strictEqual(P.levelOf(20795), 49);
  assert.strictEqual(P.levelOf(20796), 50); assert.strictEqual(P.levelOf(1e9), 50);
  for (let L = 2; L <= 50; L++) assert.ok(P.need(L) - P.need(L - 1) >= 280, 'steps grow');
  // ~20 minutes a day: 5 matches (half won), daily reward, 3 daily quests, a weekly quest every other day,
  // 1–2 puzzles, challenges spread over the season.
  const daily = 5 * 25 + 2.5 * 15 + 40 + 3 * 30 + 60 + 50 + 3400 / 50;
  const days = P.need(50) / daily;
  assert.ok(days >= 40 && days <= 50, 'level 50 in 6–7 weeks, got ' + days.toFixed(1) + ' days');
});

test('season boundaries', () => {
  const { P } = sandbox(mid1);
  assert.strictEqual(P.seasonAt(D('2026-12-20T23:59:59Z')), 0);
  assert.strictEqual(P.seasonAt(D('2026-12-21')), 1);
  assert.strictEqual(P.seasonAt(D('2027-02-28T23:59:59.999Z')), 1);
  assert.strictEqual(P.seasonAt(D('2027-03-01')), 2);
  assert.strictEqual(P.seasonAt(D('2027-04-30T23:59:59Z')), 2);
  assert.strictEqual(P.seasonAt(D('2027-05-01')), 3);
  assert.strictEqual(P.seasonAt(D('2027-11-01')), 6);
  assert.strictEqual(P.seasonAt(D('2027-12-31T23:59:59Z')), 6);
  assert.strictEqual(P.seasonAt(D('2028-01-01')), 7);
  assert.strictEqual(P.seasonAt(D('2031-07-15')), 2 + Math.floor(((2031 - 2027) * 12 + 6 - 2) / 2));
  assert.strictEqual(P.startOf(1), D('2026-12-21')); assert.strictEqual(P.endOf(1), D('2027-03-01'));
  assert.strictEqual(P.endOf(2), D('2027-05-01')); assert.strictEqual(P.startOf(7), D('2028-01-01'));
  for (let n = 1; n < 40; n++) { assert.strictEqual(P.seasonAt(P.startOf(n)), n); assert.strictEqual(P.seasonAt(P.endOf(n) - 1), n); }
});

test('themes: 6 hand-made seasons, generated ones are stable and complete', () => {
  const { P } = sandbox(mid1);
  const names = new Set();
  for (let n = 1; n <= 6; n++) { const t = P.theme(n); assert.ok(!t.generated); names.add(t.name[0]); assert.strictEqual(t.ch.length, 8); assert.strictEqual(t.title.length, 4); assert.strictEqual(t.banner.length, 3); }
  assert.strictEqual(names.size, 6);
  const a = JSON.stringify(sandbox(mid1).P.theme(11)), b = JSON.stringify(sandbox(D('2030-01-01')).P.theme(11));
  assert.strictEqual(a, b, 'generated theme does not depend on the clock');
  for (let n = 1; n <= 60; n++) {
    const r = P.rewards(n), items = r.flatMap((x) => (x ? x.items : []));
    assert.strictEqual(r.length, 51);
    assert.strictEqual(items.length, 17, 'season ' + n + ' has 17 items');
    const kinds = items.reduce((o, x) => ((o[x.slot] = (o[x.slot] || 0) + 1), o), {});
    same(kinds, { title: 4, banner: 3, frame: 3, back: 2, acc: 2, table: 2, deck: 1 });
    for (const x of items) { assert.ok(x.exclusive && x.price === 0 && ['common', 'rare', 'epic', 'legendary', 'mythic'].includes(x.rarity)); assert.ok(x.name && x.ru); }
    for (let L = 1; L <= 50; L++) assert.ok(r[L].coins > 0 || r[L].items.length, 'level ' + L + ' pays something');
    for (const L of [10, 20, 30, 40, 50]) assert.ok(r[L].milestone && r[L].coins >= 250);
    const ch = P.theme(n).ch; assert.strictEqual(new Set(ch.map((c) => c.id)).size, 8);
    for (const c of ch) assert.ok(c.target > 0 && c.xp > 0 && ['win', 'play', 'days', 'games', 'puzzle', 'hard', 'quest', 'weekly', 'login'].includes(c.kind));
  }
});

test('XP from matches, with the War rule and the daily soft and hard caps', () => {
  const w = sandbox(mid1), { E, P } = w;
  E.record('durak-transfer', true, 'solo:1');
  let s = E.read();
  assert.strictEqual(s.pass.v, 1); assert.strictEqual(s.pass.season, 1); assert.strictEqual(s.pass.xp, 40);
  assert.strictEqual(P.info().level, 1);
  E.record('uno-classic', false, 'solo:2'); // "uno-classic" is not grouped, still counts as a match
  assert.strictEqual(E.read().pass.xp, 65);
  E.record('durak', true, 'solo:1'); // duplicate id: record() ignores it
  assert.strictEqual(E.read().pass.xp, 65);
  for (let i = 0; i < 7; i++) E.record('war', true, 'war:' + i);
  s = E.read();
  assert.strictEqual(s.pass.xp, 65 + 5 * 12, 'War: ×0.3 and only 5 a day');
  assert.strictEqual(s.pass.day.g.war, 7);
  for (let i = 0; i < 30; i++) E.record('durak', true, 'cap:' + i);
  s = E.read();
  assert.strictEqual(s.pass.day.m, 450, 'hard cap');
  const before = s.pass.xp;
  w.setNow(mid1 + 86400000);
  E.record('durak', true, 'next-day');
  assert.strictEqual(E.read().pass.xp, before + 40, 'cap resets the next UTC day');
});

test('soft cap: a quarter after 300 match XP', () => {
  const w = sandbox(mid1), { E } = w;
  for (let i = 0; i < 7; i++) E.record('durak', true, 'a' + i); // 280
  E.record('durak', true, 'b'); // 280 → 320 (full, cap reached during this match)
  E.record('durak', true, 'c'); // quarter: 10
  const s = E.read();
  assert.strictEqual(s.pass.day.m, 330); assert.strictEqual(s.pass.xp, 330);
});

test('XP from the daily reward, quests and puzzles; nothing before season 1', () => {
  const pre = sandbox(D('2026-12-20T10:00:00Z'));
  pre.E.record('durak', true, 'pre');
  assert.ok(!pre.E.read().pass, 'no XP before the season starts');
  assert.strictEqual(pre.P.info().preseason, true);
  const w = sandbox(mid1), { E } = w;
  assert.ok(E.claimRewardLocal({ type: 'login' }).ok);
  assert.strictEqual(E.read().pass.xp, 40);
  E.record('durak', true, 'q1');
  const s = E.state(), q = s.day.quests.find((q) => q.id === 'd1');
  assert.ok(E.claimRewardLocal({ type: 'quest', period: 'day', periodId: s.day.id, id: 'd1' }).ok, 'quest claim');
  assert.strictEqual(E.read().pass.xp, 40 + 40 + 30);
  const x = E.state(); E.fire(x, { kind: 'puzzle', level: 'expert', date: E.day() }); E.write(x);
  assert.strictEqual(E.read().pass.xp, 170);
  const y = E.state(); E.fire(y, { kind: 'something-else' }); E.write(y);
  assert.strictEqual(E.read().pass.xp, 170);
});

test('season challenges complete once and add their XP', () => {
  const w = sandbox(mid1), { E, P } = w;
  // Season 1 challenge c4: play 6 different games (300 XP); c3: matches on 25 different days.
  const games = ['durak', 'eights', 'fish', 'nine', 'hearts', 'spades'];
  games.forEach((g, i) => E.record(g, false, 'g' + i));
  const v = P.info();
  const c4 = v.challenges.find((c) => c.id === 'c4');
  assert.ok(c4.done); assert.strictEqual(v.xp, 6 * 25 + 300);
  E.record('cheat', false, 'g7');
  assert.strictEqual(P.info().xp, 7 * 25 + 300, 'no second payment');
  assert.strictEqual(P.info().challenges.find((c) => c.id === 'c3').value, 1);
  // durak wins challenge (c1: 15 wins)
  for (let i = 0; i < 15; i++) { w.setNow(mid1 + (i + 1) * 86400000); E.record('durak', true, 'w' + i); }
  const v2 = P.info();
  assert.ok(v2.challenges.find((c) => c.id === 'c1').done);
  assert.strictEqual(v2.challenges.find((c) => c.id === 'c3').value, 16);
  assert.strictEqual(v2.xp, E.read().pass.xp + 300 + 500);
});

test('level rewards: claim once, only reached levels, items owned', () => {
  const w = sandbox(mid1), { E, P } = w;
  assert.ok(!E.claimRewardLocal({ type: 'pass', season: 1, level: 1 }).ok, 'level not reached');
  E.record('durak', true, 'm1');
  let r = E.claimRewardLocal({ type: 'pass', season: 1, level: 1 });
  assert.ok(r.ok, 'level 1'); assert.strictEqual(r.reward, 0);
  assert.ok(E.read().owned.includes('title:s1-1'));
  assert.ok(!E.claimRewardLocal({ type: 'pass', season: 1, level: 1 }).ok, 'no second claim');
  assert.ok(!E.claimRewardLocal({ type: 'pass', season: 1, level: 2 }).ok);
  assert.ok(!E.claimRewardLocal({ type: 'pass', season: 2, level: 1 }).ok, 'future season');
  assert.ok(!E.claimRewardLocal({ type: 'pass', season: 1, level: 1.5 }).ok);
  assert.ok(!E.claimRewardLocal({ type: 'pass', season: '1', level: 1 }).ok);
  // reach level 12 by puzzle XP
  const s = E.state(); s.pass.xp = P.need(12); E.write(s);
  const coins = E.read().coins;
  r = E.claimRewardLocal({ type: 'pass', season: 1, all: true });
  assert.ok(r.ok); assert.strictEqual(r.count, 11);
  const rw = P.rewards(1), expect = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].reduce((n, L) => n + rw[L].coins, 0);
  assert.strictEqual(E.read().coins - coins, expect);
  const own = E.read().owned;
  for (const id of ['title:s1-1', 'banner:s1-1', 'frame:s1-1', 'back:s1-1', 'part:accessory:40', 'title:s1-2']) assert.ok(own.includes(id), id);
  assert.ok(!E.claimRewardLocal({ type: 'pass', season: 1, all: true }).ok, 'claim all twice');
  same(E.read().pass.claimed, Array.from({ length: 12 }, (_, i) => i + 1));
  // equip the new kinds
  assert.ok(E.equip('banner', 's1-1')); assert.ok(E.equip('title', 's1-2')); assert.ok(E.equip('back', 's1-1')); assert.ok(E.equip('frame', 's1-1'));
  assert.ok(!E.equip('banner', 's1-2'), 'not owned'); assert.ok(!E.equip('title', 's1-4'));
  assert.ok(!E.buy('title:s1-3'), 'season items cannot be bought');
  const a = { ...E.read().avatar, accessory: 40 };
  assert.ok(E.saveAvatar(a)); assert.strictEqual(E.read().avatar.accessory, 40);
  assert.ok(!E.saveAvatar({ ...a, accessory: 41 }), 'second accessory not owned');
  const ach = E.read().achievements.counts;
  assert.strictEqual(ach.passLevels, 1, 'level-ups are counted when XP is earned (here: the first match)');
});

test('passComplete at level 50, once', () => {
  const w = sandbox(mid1), { E, P } = w;
  const s = E.state(); s.pass = { v: 1, season: 1, xp: P.need(50) - 10, claimed: [] }; E.write(s);
  E.record('durak', true, 'x');
  assert.strictEqual(P.info().level, 50);
  assert.strictEqual(E.read().achievements.counts.passComplete, 1);
  E.record('durak', true, 'y');
  assert.strictEqual(E.read().achievements.counts.passComplete, 1);
  assert.ok(E.claimRewardLocal({ type: 'pass', season: 1, level: 50 }).ok);
  assert.ok(E.read().owned.includes('deck:s1') && E.read().owned.includes('title:s1-4'));
  assert.ok(E.equip('deck', 's1'));
});

test('rollover, the 7-day claim window and ownership after the season', () => {
  const w = sandbox(mid1), { E, P } = w;
  const s = E.state(); s.pass = { v: 1, season: 1, xp: P.need(5), claimed: [1] }; E.write(s);
  assert.ok(E.claimRewardLocal({ type: 'pass', season: 1, level: 3 }).ok);
  w.setNow(D('2027-03-02T08:00:00Z'));
  assert.strictEqual(P.info().season, 2);
  assert.strictEqual(P.info().past[0].season, 1); same(P.info().past[0].claimable, [2, 4, 5]);
  E.record('durak', true, 'new-season');
  let q = E.read().pass;
  assert.strictEqual(q.season, 2); assert.strictEqual(q.xp, 40); same(q.past['1'].claimed, [1, 3]); assert.strictEqual(q.past['1'].xp, P.need(5));
  assert.ok(E.claimRewardLocal({ type: 'pass', season: 1, level: 5 }).ok, 'old season inside the window');
  assert.ok(E.read().owned.includes('frame:s1-1'));
  assert.ok(!E.claimRewardLocal({ type: 'pass', season: 1, level: 5 }).ok);
  assert.ok(E.claimRewardLocal({ type: 'pass', season: 2, level: 1 }).ok, 'new season level 1');
  w.setNow(D('2027-03-08T00:00:00Z'));
  assert.ok(!E.claimRewardLocal({ type: 'pass', season: 1, level: 2 }).ok, 'window closed after 7 days');
  same(P.info().past[0].claimable, []);
  w.setNow(D('2027-09-15'));
  E.record('durak', true, 'later');
  q = E.read().pass;
  assert.strictEqual(q.season, 5); assert.ok(q.past['1'] && q.past['2']);
  for (const id of ['banner:s1-1', 'frame:s1-1', 'title:s2-1']) assert.ok(E.owns(E.read(), id), 'still owned ' + id);
  assert.ok(E.equip('frame', 's1-1') && E.equip('title', 's2-1'), 'old season items stay usable');
});

test('a device that skipped a whole season rolls straight to the current one', () => {
  const w = sandbox(mid1), { E, P } = w;
  E.record('durak', true, 'a');
  w.setNow(D('2027-06-10'));
  E.record('durak', true, 'b');
  const q = E.read().pass;
  assert.strictEqual(q.season, 3); assert.strictEqual(q.past['1'].xp, 40); assert.ok(!q.past['2']);
  assert.ok(!E.claimRewardLocal({ type: 'pass', season: 1, level: 1 }).ok, 'season 1 window long closed');
});

test('cloud merge: same season, two devices', () => {
  const w = sandbox(mid1), { E, P } = w, M = w.CUCloud._merge3;
  E.record('durak', true, 'base'); const base = E.read();
  const L = JSON.parse(JSON.stringify(base)), R = JSON.parse(JSON.stringify(base));
  // device L: +2 matches, claims level 1; device R: +1 match, finished a puzzle, claimed level 1 too
  const play = (s, n, id, g = 'durak') => { for (let i = 0; i < n; i++) { E.fire(s, { kind: 'match', game: g, won: true, date: E.day(), id: id + i }); } };
  play(L, 2, 'l'); E.CUPassClaimTest = null;
  play(R, 1, 'r', 'eights'); E.fire(R, { kind: 'puzzle', level: 'beginner' });
  L.pass.claimed = [1]; R.pass.claimed = [1];
  const items = (s) => [{ k: E.KEY, v: JSON.stringify(s) }];
  const out = M(JSON.stringify(items(base)), items(L), items(R));
  const m = JSON.parse(out.find((x) => x.k === E.KEY).v).pass;
  assert.strictEqual(m.xp, 40 + 80 + 40 + 20);
  same(m.claimed, [1]);
  assert.strictEqual(m.day.m, 40 + 80 + 40);
  same(m.prog.c4.sort(), ['durak', 'eights']);
  assert.strictEqual(m.prog.c1, 1 + 2, 'durak wins add up');
  assert.strictEqual(m.prog.c2, 1, 'puzzle');
});

test('cloud merge: challenge done on both devices pays once; claims unite', () => {
  const w = sandbox(mid1), { E, P } = w, M = w.CUCloud._merge3;
  const games = ['durak', 'eights', 'fish', 'nine', 'hearts'];
  games.forEach((g, i) => E.record(g, false, 'g' + i));
  const s0 = E.state(); s0.pass.xp = P.need(6); E.write(s0);
  const base = E.read(), L = JSON.parse(JSON.stringify(base)), R = JSON.parse(JSON.stringify(base));
  E.fire(L, { kind: 'match', game: 'spades', won: false, date: E.day(), id: 'x' });
  E.fire(R, { kind: 'match', game: 'cheat', won: false, date: E.day(), id: 'y' });
  assert.ok(L.pass.done.includes('c4') && R.pass.done.includes('c4'));
  L.pass.claimed = [1, 2]; R.pass.claimed = [1, 3];
  const items = (s) => [{ k: E.KEY, v: JSON.stringify(s) }];
  const m = JSON.parse(M(JSON.stringify(items(base)), items(L), items(R)).find((x) => x.k === E.KEY).v).pass;
  same(m.done, ['c4']);
  same(m.claimed, [1, 2, 3]);
  const v = P.info({ ...base, pass: m });
  assert.strictEqual(v.xp, m.xp + 300);
});

test('cloud merge: a device that was offline across the season boundary', () => {
  const w = sandbox(D('2027-02-27T10:00:00Z')), { E, P } = w, M = w.CUCloud._merge3;
  E.record('durak', true, 'base'); // 40 in season 1
  { const s = E.state(); s.pass.xp += 400; E.write(s); } // 440: level 2
  const base = E.read();
  // device L, offline: one more season-1 match, then plays on 2 March (season 2)
  const L = JSON.parse(JSON.stringify(base));
  E.fire(L, { kind: 'match', game: 'durak', won: true, date: '2027-02-27', id: 'l1' });
  w.setNow(D('2027-03-02T09:00:00Z'));
  E.fire(L, { kind: 'match', game: 'uno', won: false, date: '2027-03-02', id: 'l2' });
  assert.strictEqual(L.pass.season, 2); assert.strictEqual(L.pass.past['1'].xp, 480);
  // device R (still season 1 on the server): 2 matches on 28 February, claimed level 1
  w.setNow(D('2027-02-28T09:00:00Z'));
  const R = JSON.parse(JSON.stringify(base));
  E.fire(R, { kind: 'match', game: 'durak', won: true, date: '2027-02-28', id: 'r1' });
  E.fire(R, { kind: 'match', game: 'durak', won: true, date: '2027-02-28', id: 'r2' });
  R.pass.claimed = [1];
  const items = (s) => [{ k: E.KEY, v: JSON.stringify(s) }];
  w.setNow(D('2027-03-02T10:00:00Z')); // the merge runs now (a merge never adopts a season later than its clock)
  const m = JSON.parse(M(JSON.stringify(items(base)), items(L), items(R)).find((x) => x.k === E.KEY).v).pass;
  assert.strictEqual(m.season, 2); assert.strictEqual(m.xp, 25);
  assert.strictEqual(m.past['1'].xp, 440 + 40 + 80, 'both devices\' season-1 XP kept');
  same(m.past['1'].claimed, [1]);
  // and the reverse direction (the server already rolled over)
  const m2 = JSON.parse(M(JSON.stringify(items(base)), items(R), items(L)).find((x) => x.k === E.KEY).v).pass;
  assert.strictEqual(m2.season, 2); assert.strictEqual(m2.past['1'].xp, 560); assert.strictEqual(m2.xp, 25);
  // after the merge the old season is still claimable inside the window
  w.setNow(D('2027-03-03'));
  const s = E.read(); s.pass = m; s.coins = 500; E.write(s);
  assert.ok(E.claimRewardLocal({ type: 'pass', season: 1, level: 2 }).ok);
});

test('merge keeps the remote copy when the local slice is missing or broken', () => {
  const w = sandbox(mid1), { E } = w, M = w.CUCloud._merge3;
  E.record('durak', true, 'a'); const base = E.read();
  const R = JSON.parse(JSON.stringify(base)); E.fire(R, { kind: 'match', game: 'durak', won: true, date: E.day(), id: 'r' });
  const L = JSON.parse(JSON.stringify(base)); L.coins += 5; delete L.pass;
  const items = (s) => [{ k: E.KEY, v: JSON.stringify(s) }];
  const m = JSON.parse(M(JSON.stringify(items(base)), items(L), items(R)).find((x) => x.k === E.KEY).v).pass;
  assert.strictEqual(m.xp, 80);
});

test('every season item renders (cards, backs incl. UNO backs, tables, frames, banners, titles, accessories)', () => {
  const w = sandbox(mid1), { E, P, A } = w;
  const wellFormed = (svg, what) => {
    assert.ok(svg && svg.length > 200, what + ' empty');
    const stack = [];
    for (const m of svg.matchAll(/<(\/?)([a-zA-Z][\w:-]*)[^>]*?(\/?)>/g)) {
      if (m[3]) continue; if (m[1]) { assert.strictEqual(stack.pop(), m[2], what + ' tag mismatch'); } else stack.push(m[2]);
    }
    assert.strictEqual(stack.length, 0, what + ' unclosed ' + stack.join(','));
    assert.ok(!/NaN|undefined/.test(svg), what + ' has NaN/undefined');
  };
  const decode = (html) => decodeURIComponent(/src="data:image\/svg\+xml,([^"]+)"/.exec(html)[1]);
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 13]) {
    P.register(n);
    for (const r of ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']) for (const s of 'SHDC') wellFormed(decode(A.sprite('s' + n, 'p/' + r + s)), 's' + n + ' ' + r + s);
    for (const st of ['s' + n, 's' + n + '-1', 's' + n + '-2']) for (const k of ['p/back', 'u/back', 'u/back-flip-dark']) wellFormed(decode(A.sprite(st, k)), st + ' ' + k);
    assert.strictEqual(A.sprite('s' + n, 'u/red-5'), '', 'UNO faces fall back');
    assert.strictEqual(A.sprite('s' + n + '-1', 'p/AS'), '', 'a back has no faces');
    for (const v of [1, 2]) { const t = A.table('s' + n + '-' + v); assert.ok(t && /^#[0-9a-f]{6}$/.test(t.base)); wellFormed(decodeURIComponent(t.url.slice(5 + 'data:image/svg+xml,'.length, -2)), 'table'); }
    for (const v of [1, 2, 3]) { wellFormed(decode(A.frame('s' + n + '-' + v)), 'frame'); wellFormed(A.banner('s' + n + '-' + v), 'banner'); assert.ok(A.titleHtml('s' + n + '-' + v).includes('cu-title-chip')); }
    for (const j of [0, 1]) { const idx = 40 + 2 * (n - 1) + j; wellFormed('<svg>' + A.accessory(idx) + '</svg>', 'accessory'); wellFormed(w.CUAvatar.art({ ...E.read().avatar, accessory: idx }), 'avatar'); }
  }
  assert.ok(w.CUCosmetics.sprite('s1', 'p/AS').includes('cu-season-img'), 'cosmetics delegates to season art');
  assert.ok(w.CUCosmetics.sprite('gold-luxury', 'p/AS').includes('cu-atlas'), 'atlas decks unchanged');
  assert.ok(w.CUCosmetics.frame('s1-2').includes('cu-season-frame'));
  assert.ok(w.CUCosmetics.frame(3).includes('background-position'));
  assert.strictEqual(w.CUCosmetics.material('s1-1').key, 's1-1');
  assert.strictEqual(w.CUCosmetics.material('green-felt').key, 'green-felt');
  assert.strictEqual(w.CUCosmetics.material('s99-1').key, 'green-felt', 'unknown season table falls back');
  assert.ok(w.CUAvatar.portrait(E.read().avatar, 's1-3').includes('cu-season-frame'));
  assert.ok(w.CUAvatar.portrait(E.read().avatar, '4').includes('background-position'));
  assert.ok(A.preview(E.byId['deck:s1']).includes('cu-season-img'));
});

test('an avatar with a season accessory survives a page that has not loaded pass-core yet', () => {
  const w = sandbox(mid1), { E } = w;
  const s = E.state(); s.owned.push('part:accessory:41'); s.avatar.accessory = 41; E.write(s);
  const raw = w.localStorage.getItem(E.KEY);
  // economy.js alone (as on a page without pass-core) must keep the index
  const only = { console, JSON, Math, localStorage: { getItem: () => raw, setItem() {}, key: () => null, length: 0 }, dispatchEvent() {}, addEventListener() {}, CustomEvent: class {}, navigator: {}, document: { addEventListener() {} } };
  only.window = only; vm.createContext(only); vm.runInContext(fs.readFileSync(path.join(ROOT, 'economy.js'), 'utf8'), only);
  assert.strictEqual(only.CUEconomy.read().avatar.accessory, 41);
});

console.log(`\n${passed} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);

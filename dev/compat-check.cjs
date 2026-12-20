// Run: node --test dev/compat-check.cjs
// 7.0 save compatibility and clock regressions (review of 7.0):
//  - a 6.10 app (dev/fixtures/economy-6.10.0.js = economy.js of 6.10.0) that opens a 7.0 save drops the claims
//    of the new achievement sets; 7.0 must not pay them again (rewardReceipts.ext + cloud merge union);
//  - a device clock set ahead must not move the account into a later season for good (pass-core fold, merge);
//  - pass and puzzle days follow the server-corrected clock (CUEconomy.now) on every page;
//  - 6.10 resets a season avatar accessory; 7.0 puts it back unless the player changed it.
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), vm = require('vm'), path = require('path');
const ROOT = path.join(__dirname, '..'), OLD = path.join(__dirname, 'fixtures', 'economy-6.10.0.js');
const KEY = 'cu-economy-v1', DAY = 86400000, YEAR = 365 * DAY;
const D = (s) => Date.parse(s);

// A browser-like sandbox. `clock` is the device clock (ms); files are loaded in page order.
function sandbox({ store = new Map(), clock = D('2027-01-10T12:00:00Z'), files = ['economy.js', 'puzzle-core.js', 'pass-core.js', 'club-core.js', 'cloud-sync.js'], old = false } = {}) {
  let t = clock;
  const ctx = {
    console, Math, JSON, Intl, Promise, Map, Set, URL, encodeURIComponent, decodeURIComponent, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, queueMicrotask,
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } },
    sessionStorage: { getItem: () => null, setItem() {} },
    CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o && o.detail; } }, Event: class { constructor(type) { this.type = type; } },
    document: { readyState: 'complete', visibilityState: 'visible', addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ style: {}, setAttribute() {}, append() {} }), documentElement: { lang: 'en', dataset: {}, style: { setProperty() {} } }, head: { append() {} }, body: null },
    navigator: {}, location: { href: 'http://x/', hostname: 'x', pathname: '/', search: '', hash: '' }, matchMedia: () => ({ matches: false }),
    fetch: () => Promise.reject(new Error('offline')),
    dispatchEvent: () => true, addEventListener() {}, removeEventListener() {},
  };
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
  const RealDate = Date;
  ctx.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [t])); } static now() { return t; } };
  vm.createContext(ctx);
  for (const f of old ? [OLD] : files.map((f) => path.join(ROOT, f))) vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
  ctx.setNow = (v) => { t = v; };
  ctx.store = store;
  return ctx;
}
const copyStore = (w) => new Map(w.store);
const saved = (w) => JSON.parse(w.store.get(KEY));
const items = (s) => [{ k: KEY, v: JSON.stringify(s) }];
const plain = (x) => JSON.parse(JSON.stringify(x));
const merge = (w, base, local, remote) => JSON.parse(w.CUCloud._merge3(JSON.stringify(items(base)), items(local), items(remote)).find((x) => x.k === KEY).v);

/* ------------------------------------------------------------------ 1. claims survive a 6.10 device */
test('a 6.10 device that opens a 7.0 save does not make 7.0 pay new-set badges or collections again', () => {
  const a = sandbox(), E = a.CUEconomy, P = a.CUPuzzles;
  assert.equal(E.claimRewardLocal({ type: 'puzzle', date: P.today(), level: 'beginner', h: 0, t: 1, ms: 5000 }).ok, true);
  assert.equal(E.claimRewardLocal({ type: 'badge', setId: 'puzzles' }).ok, true);
  // a collection receipt of a new set (stage 1) and a future app's receipts must survive too
  { const s = E.state(); s.achievements.collections.puzzles = { stage: 1, progress: 0 }; s.rewardReceipts.ext = { badges: ['future-1'], collections: { future: { stage: 2, progress: 0 } } }; E.write(s); }
  const before = saved(a);
  const claimed = before.achievements.claimed.filter((id) => id.startsWith('puzzles-'));
  assert.ok(claimed.length >= 2);
  assert.deepEqual(before.rewardReceipts.ext.badges.filter((id) => id.startsWith('puzzles-')), claimed.sort());
  assert.deepEqual(before.rewardReceipts.ext.collections.puzzles, { stage: 1, progress: 0 });
  // 6.10 opens the save, plays a match and writes it back: the new ids leave claimed / collections
  const b = sandbox({ store: copyStore(a), old: true });
  b.CUEconomy.record('durak', true, 'solo:old');
  const mid = saved(b);
  assert.equal(mid.achievements.claimed.filter((id) => id.startsWith('puzzles-')).length, 0, '6.10 really drops them');
  assert.equal(mid.achievements.collections.puzzles, undefined);
  assert.deepEqual(mid.rewardReceipts.ext, before.rewardReceipts.ext, '6.10 keeps rewardReceipts.ext untouched');
  // back on 7.0: nothing is paid twice, everything is claimed again, the future receipts stay
  const c = sandbox({ store: copyStore(b) }), E2 = c.CUEconomy;
  const coins = E2.state().coins;
  assert.equal(E2.claimRewardLocal({ type: 'badge', setId: 'puzzles' }).ok, false);
  assert.equal(E2.claimRewardLocal({ type: 'collection', id: 'puzzles' }).ok, false);
  assert.equal(E2.state().coins, coins);
  const s = E2.state();
  for (const id of claimed) assert.ok(s.achievements.claimed.includes(id), id + ' claimed again');
  assert.deepEqual(plain(s.achievements.collections.puzzles), { stage: 1, progress: 0 });
  E2.write(s);
  const after = saved(c);
  assert.ok(after.rewardReceipts.ext.badges.includes('future-1'));
  assert.deepEqual(after.rewardReceipts.ext.collections.future, { stage: 2, progress: 0 });
});

test('cloud merge unites claimed badges and keeps the higher collection stage', () => {
  const w = sandbox(), E = w.CUEconomy;
  const base = E.state(); E.write(base);
  const L = JSON.parse(JSON.stringify(base)), R = JSON.parse(JSON.stringify(base));
  L.achievements.claimed = [...L.achievements.claimed, 'puzzles-1']; L.achievements.collections.puzzles = { stage: 2, progress: 0 };
  L.rewardReceipts.ext = { badges: ['puzzles-1', 'future-9'], collections: {} };
  R.achievements.claimed = [...R.achievements.claimed, 'legacy-1']; R.achievements.collections.puzzles = { stage: 1, progress: 3 };
  for (const [l, r] of [[L, R], [R, L]]) {
    const m = merge(w, base, l, r);
    assert.ok(m.achievements.claimed.includes('puzzles-1') && m.achievements.claimed.includes('legacy-1'));
    assert.equal(m.achievements.collections.puzzles.stage, 2);
  }
  assert.ok(merge(w, base, L, R).rewardReceipts.ext.badges.includes('future-9'));
});

/* ------------------------------------------------------------------ 2. clocks */
test('a season from a clock set ahead is folded back into the current season, nothing lost', () => {
  const now = D('2027-01-10T12:00:00Z');
  const a = sandbox({ clock: now + YEAR });
  { const s = a.CUEconomy.state(); s.pass = { v: 1, season: 1, xp: 5000, done: [], prog: {}, claimed: [1, 2], day: null, log: [], past: {} }; a.CUEconomy.write(s); }
  a.CUEconomy.record('durak', true, 'solo:ahead');
  const ahead = saved(a).pass;
  assert.equal(ahead.season, 7, 'the device ahead rolled forward');
  assert.equal(ahead.past['1'].xp, 5000);
  // the cloud copy reaches a device with the right clock
  const b = sandbox({ store: copyStore(a), clock: now }), E = b.CUEconomy, P = b.CUPass;
  const v = P.info();
  assert.equal(v.season, 1);
  assert.equal(v.xp, 5000 + 40);
  E.record('durak', true, 'solo:right');
  const q = saved(b).pass;
  assert.equal(q.season, 1); assert.equal(q.xp, 5000 + 40 + 40); assert.deepEqual(q.claimed, [1, 2]);
  assert.deepEqual(Object.keys(q.past), []);
  // a claimed future level stays claimed; the next level of the current season still pays
  { const s = E.state(); s.pass.claimed = [1, 2, 3]; s.pass.past = { 7: { xp: 10, done: [], claimed: [4] } }; s.pass.season = 8; E.write(s); }
  E.record('durak', false, 'solo:again');
  assert.deepEqual(saved(b).pass.claimed, [1, 2, 3, 4]);
  assert.equal(E.claimRewardLocal({ type: 'pass', season: 8, level: 1 }).ok, false, 'no claims for a future season');
  assert.equal(E.claimRewardLocal({ type: 'pass', season: 1, level: 5 }).ok, true);
});

test('the cloud merge never adopts a later season and does not count folded XP twice', () => {
  const now = D('2027-01-10T12:00:00Z');
  const w = sandbox({ clock: now }), E = w.CUEconomy;
  const pass = (season, xp, past = {}, claimed = []) => ({ v: 1, season, xp, done: [], prog: {}, claimed, day: null, log: [], past });
  const s0 = E.state(); s0.pass = pass(1, 1000); E.write(s0);
  const good = E.read();
  // a device ahead synced season 7 (season 1 in past) to the cloud: that is the base now
  const base = { ...good, pass: pass(7, 300, { 1: { xp: 1000, done: [], claimed: [] } }) };
  // this device folded it (1000 + 300) and played 40 more; the cloud got 50 more season-7 XP from the device ahead
  const local = { ...good, pass: pass(1, 1340, {}, [1]) };
  const remote = { ...good, pass: pass(7, 350, { 1: { xp: 1000, done: [], claimed: [] } }) };
  for (const [l, r] of [[local, remote], [remote, local]]) {
    const m = merge(w, base, l, r).pass;
    assert.equal(m.season, 1, 'no season later than the clock');
    assert.equal(m.xp, 1390, 'folded XP once, plus the 50 the cloud added');
    assert.deepEqual(m.claimed, [1]);
    assert.deepEqual(Object.keys(m.past), []);
  }
  // a merge between two normal saves still works as before (later season by the clock is kept)
  const b2 = { ...good, pass: pass(1, 1000) }, l2 = { ...good, pass: pass(1, 1100) }, r2 = { ...good, pass: pass(1, 1050) };
  assert.equal(merge(w, b2, l2, r2).pass.xp, 1150);
});

test('pass and puzzle days use the server-corrected clock on every page', async () => {
  const right = D('2027-01-10T12:00:00Z');
  const w = sandbox({ clock: right + YEAR });
  // cloud-sync.js is loaded; give it a connection whose api.now is the server's time
  Object.defineProperty(w.CUCloud, 'connection', { get: () => Promise.resolve({ api: { now: () => right } }) });
  w.dispatchEvent = () => true;
  assert.equal(w.CUPuzzles.today(), new Date(right + YEAR).toISOString().slice(0, 10), 'device clock before the connection');
  w.CUEconomy.now(); // binds lazily
  await new Promise((r) => setImmediate(r));
  assert.equal(w.CUEconomy.now(), right);
  assert.equal(w.CUPuzzles.today(), '2027-01-10');
  assert.equal(w.CUPass.now(), right);
  // tomorrow's (device) puzzle does not pay; today's does
  const E = w.CUEconomy;
  assert.equal(E.claimRewardLocal({ type: 'puzzle', date: new Date(right + YEAR).toISOString().slice(0, 10), level: 'beginner', h: 0, t: 1, ms: 5000 }).ok, false);
  assert.equal(E.claimRewardLocal({ type: 'puzzle', date: '2027-01-10', level: 'beginner', h: 0, t: 1, ms: 5000 }).ok, true);
  E.record('durak', true, 'solo:1');
  assert.equal(saved(w).pass.season, 1, 'no roll into the device clock\'s season');
});

/* ------------------------------------------------------------------ 3. season accessory */
test('a season accessory reset by 6.10 comes back, unless the player changed it', () => {
  const a = sandbox(), E = a.CUEconomy;
  { const s = E.state(); s.owned.push('part:accessory:41'); E.write(s); }
  assert.ok(E.saveAvatar({ ...E.read().avatar, accessory: 41 }));
  assert.deepEqual(saved(a).avatarKeep, { accessory: 41 });
  const b = sandbox({ store: copyStore(a), old: true });
  b.CUEconomy.record('durak', true, 'solo:old');
  assert.equal(saved(b).avatar.accessory, 0, '6.10 resets it');
  const c = sandbox({ store: copyStore(b) });
  assert.equal(c.CUEconomy.read().avatar.accessory, 41, '7.0 puts it back');
  // a deliberate change in 7.0 is kept
  assert.ok(c.CUEconomy.saveAvatar({ ...c.CUEconomy.read().avatar, accessory: 0 }));
  assert.equal(saved(c).avatarKeep, undefined);
  const d = sandbox({ store: copyStore(c) });
  assert.equal(d.CUEconomy.read().avatar.accessory, 0);
  // another accessory picked in 6.10 is kept too
  assert.ok(d.CUEconomy.saveAvatar({ ...d.CUEconomy.read().avatar, accessory: 41 }));
  const e = sandbox({ store: copyStore(d), old: true });
  e.CUEconomy.record('durak', true, 'solo:old2');
  { const x = saved(e); assert.equal(x.avatar.accessory, 0); x.avatar.accessory = 2; e.store.set(KEY, JSON.stringify(x)); } // picked in 6.10
  const f = sandbox({ store: copyStore(e) });
  assert.equal(f.CUEconomy.read().avatar.accessory, 2);
  const s = f.CUEconomy.state(); f.CUEconomy.write(s);
  assert.equal(saved(f).avatarKeep, undefined);
  // not owned any more: not put back
  const g = sandbox({ store: copyStore(b) });
  { const x = JSON.parse(g.store.get(KEY)); x.owned = x.owned.filter((id) => id !== 'part:accessory:41'); g.store.set(KEY, JSON.stringify(x)); }
  assert.equal(g.CUEconomy.read().avatar.accessory, 0);
});

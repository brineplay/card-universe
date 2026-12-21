// Run: node --test dev/rarity-check.cjs
// 7.3 cosmetic rarities:
//  - every catalog item (shop, Arena rewards, season pass items of many seasons, items other modules register) has a
//    valid rarity, and the documented rule picks it;
//  - rarity changes no id, price, kind, exclusivity or ownership (compared with 7.1.1, dev/fixtures/economy-7.1.1.js);
//  - saves of 6.10, 7.0 and 7.1 load with every owned and equipped item, the same coins, and no rarity in the save;
//  - the Collector achievements count owned items per tier and survive a cloud merge, also when an older app
//    (7.1.1) opened the save in between (no reward is paid twice, no claim is lost).
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), vm = require('vm'), path = require('path');
const ROOT = path.join(__dirname, '..'), FIX = path.join(__dirname, 'fixtures');
const KEY = 'cu-economy-v1', TIERS = ['common', 'rare', 'epic', 'legendary', 'mythic'];
const NOW = Date.parse('2027-01-10T12:00:00Z');
const NEW = ['economy.js', 'rarity.js', 'puzzle-core.js', 'pass-core.js', 'club-core.js', 'cloud-sync.js'].map((f) => path.join(ROOT, f));
const OLD = [path.join(FIX, 'economy-7.1.1.js'), path.join(ROOT, 'puzzle-core.js'), path.join(FIX, 'pass-core-7.1.1.js'), path.join(ROOT, 'club-core.js'), path.join(ROOT, 'cloud-sync.js')];
const OLD610 = [path.join(FIX, 'economy-6.10.0.js')];

function sandbox({ store = new Map(), files = NEW } = {}) {
  const events = [];
  const ctx = {
    console, Math, JSON, Intl, Promise, Map, Set, URL, encodeURIComponent, decodeURIComponent, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, queueMicrotask,
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } },
    sessionStorage: { getItem: () => null, setItem() {} },
    CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o && o.detail; } }, Event: class { constructor(type) { this.type = type; } },
    document: { readyState: 'complete', visibilityState: 'visible', addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ style: {}, setAttribute() {}, append() {} }), documentElement: { lang: 'en', dataset: {}, style: { setProperty() {} } }, head: { append() {} }, body: null },
    navigator: {}, location: { href: 'http://x/', hostname: 'x', pathname: '/', search: '', hash: '' }, matchMedia: () => ({ matches: false }),
    fetch: () => Promise.reject(new Error('offline')),
    dispatchEvent: (e) => { events.push(e); return true; }, addEventListener() {}, removeEventListener() {},
  };
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
  const RealDate = Date;
  ctx.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [NOW])); } static now() { return NOW; } };
  vm.createContext(ctx);
  for (const f of files) vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
  ctx.store = store; ctx.events = events;
  return ctx;
}
const copy = (w) => new Map(w.store);
const saved = (w) => JSON.parse(w.store.get(KEY));
const plain = (x) => JSON.parse(JSON.stringify(x));
const items = (s) => [{ k: KEY, v: JSON.stringify(s) }];
const merge = (w, base, local, remote) => JSON.parse(w.CUCloud._merge3(JSON.stringify(items(base)), items(local), items(remote)).find((x) => x.k === KEY).v);
const withSave = (s) => new Map([[KEY, JSON.stringify(s)]]);

/* ------------------------------------------------------------------ 1. every item has a rarity */
test('every catalog item has a valid rarity, season items of many seasons included', () => {
  const w = sandbox(), E = w.CUEconomy;
  for (let n = 1; n <= 40; n++) w.CUPass.register(n);
  assert.ok(E.catalog.length > 600, 'catalog with 40 seasons: ' + E.catalog.length);
  const bad = E.catalog.filter((x) => !TIERS.includes(x.rarity));
  assert.deepEqual(plain(bad.map((x) => x.id)), []);
  for (const x of E.catalog) assert.equal(w.CURarity.of(x), x.rarity, x.id);
  // every tier exists for every kind the owner listed, across shop + pass + Arena
  const kinds = { deck: new Set(), back: new Set(), table: new Set(), frame: new Set(), part: new Set(), banner: new Set(), title: new Set() };
  for (const x of E.catalog) kinds[x.id.split(':')[0]]?.add(x.rarity);
  for (const k of ['deck', 'table', 'frame']) assert.deepEqual([...kinds[k]].sort(), [...TIERS].sort(), k + ' has all five tiers');
  assert.ok(kinds.banner.has('mythic') && kinds.title.has('mythic') && kinds.part.has('legendary') && kinds.back.has('epic'));
});

test('the rarity rule: explicit rarity, exclusive = epic, otherwise by price', () => {
  const w = sandbox(), E = w.CUEconomy, R = w.CURarity;
  const r = (id) => E.byId[id].rarity;
  assert.equal(r('deck:classic-casino'), 'common');
  assert.equal(r('deck:matte-black'), 'rare');
  assert.equal(r('deck:neon-cyber'), 'epic');
  assert.equal(r('deck:dark-marble'), 'legendary');
  assert.equal(r('deck:gold-luxury'), 'mythic');
  assert.equal(r('frame:0'), 'common');
  assert.equal(r('frame:11'), 'mythic');
  assert.equal(r('table:platinum-arena'), 'legendary');
  assert.equal(r('table:diamond-arena'), 'mythic');
  assert.equal(r('title:s1-4'), 'mythic');
  assert.equal(r('banner:s1-1'), 'common');
  assert.equal(r('part:accessory:41'), 'legendary');
  for (const x of E.catalog.filter((x) => !x.exclusive && !x.season)) {
    const p = x.price, want = p >= 1300 ? 'mythic' : p >= 900 ? 'legendary' : p >= 600 ? 'epic' : p >= 300 ? 'rare' : 'common';
    assert.equal(x.rarity, want, x.id + ' at ' + p);
  }
  // equip slot lookups (backs come from decks or back: items)
  assert.equal(R.slot('back', 'gold-luxury'), 'mythic');
  assert.equal(R.slot('back', 's1-2'), 'epic');
  assert.equal(R.slot('back', 'original'), 'common');
  assert.equal(R.slot('frame', '11'), 'mythic');
  assert.equal(R.slot('frame', 's1-3'), 'legendary');
  assert.equal(R.slot('table', 'nope'), 'common');
  assert.equal(R.of('nope:nothing'), 'common');
  assert.deepEqual(plain(R.sort(['deck:classic-casino', 'deck:gold-luxury', 'deck:neon-cyber'], 'desc')), ['deck:gold-luxury', 'deck:neon-cyber', 'deck:classic-casino']);
  assert.deepEqual(plain(R.sort(['deck:gold-luxury', 'deck:classic-casino', 'deck:neon-cyber'], 'asc')), ['deck:classic-casino', 'deck:neon-cyber', 'deck:gold-luxury']);
  assert.match(R.badge('deck:gold-luxury'), /cu-rar-spark.*Mythic/);
  assert.match(R.frameClass('frame:11'), /cu-rarity-mythic/);
  assert.match(R.frameClass('s1-3'), /cu-rarity-legendary/);
});

test('items from other modules (championships) register with their own rarity, or the rule', () => {
  const w = sandbox(), E = w.CUEconomy, R = w.CURarity;
  const before = E.catalog.length;
  const out = R.register([
    { id: 'trophy:cup-2027-01', kind: 'trophy', name: 'January Cup', ru: 'Январский кубок', price: 0, exclusive: ['Championship', 'Чемпионат'], rarity: 'legendary' },
    { id: 'frame:champ-gold', kind: 'frame', name: 'Champion', ru: 'Чемпион', price: 0, exclusive: ['Championship', 'Чемпионат'] },
    { id: 'title:champ-x', kind: 'title', name: 'X', ru: 'X', price: 0, exclusive: ['Championship', 'Чемпионат'], rarity: 'shiny' },
  ], { art: () => '<i class="champ-art"></i>' });
  assert.equal(E.catalog.length, before + 3);
  assert.deepEqual(out.map((x) => x.rarity), ['legendary', 'epic', 'epic']);
  assert.equal(R.of('trophy:cup-2027-01'), 'legendary');
  assert.equal(R.art('trophy:cup-2027-01'), '<i class="champ-art"></i>');
  // the same id again does not replace the item
  R.register([{ id: 'trophy:cup-2027-01', kind: 'trophy', name: 'Other', price: 0, exclusive: ['x', 'x'], rarity: 'common' }]);
  assert.equal(R.of('trophy:cup-2027-01'), 'legendary');
});

/* ------------------------------------------------------------------ 2. ids, prices and ownership unchanged */
test('rarity changes no id, kind, price, exclusivity or ownership (7.1.1 catalog)', () => {
  const now = sandbox(), old = sandbox({ files: OLD });
  for (let n = 1; n <= 12; n++) { now.CUPass.register(n); old.CUPass.register(n); }
  const pick = (x) => ({ id: x.id, kind: x.kind, price: x.price, exclusive: x.exclusive || null, part: x.part ?? null, index: x.index ?? null, name: x.name });
  // Items added since (7.3 championship titles) are new; every older item must be unchanged and in the same order.
  const a = old.CUEconomy.catalog.map(pick), had = new Set(a.map((x) => x.id)), b = now.CUEconomy.catalog.map(pick).filter((x) => had.has(x.id));
  assert.deepEqual(plain(b), plain(a));
  const s = { version: 1, coins: 777, owned: ['deck:gold-luxury', 'table:diamond-arena', 'frame:11', 'title:s1-4', 'part:accessory:41', 'ui:neon-cyber', 'part:hair:9'], equip: { deck: 'gold-luxury', back: 'gold-luxury', table: 'diamond-arena', frame: '11', ui: 'neon-cyber', title: 's1-4' } };
  for (const x of now.CUEconomy.catalog) assert.equal(now.CUEconomy.owns(s, x.id), old.CUEconomy.owns(s, x.id), x.id);
});

/* ------------------------------------------------------------------ 3. old saves */
const SAVE_610 = { version: 1, coins: 1234, owned: ['deck:gold-luxury', 'deck:neon-cyber', 'table:emerald-casino', 'table:platinum-arena', 'frame:5', 'frame:11', 'ui:aurora-prism', 'part:hair:7', 'part:accessory:4'],
  equip: { deck: 'gold-luxury', back: 'neon-cyber', table: 'platinum-arena', frame: '11', ui: 'aurora-prism' },
  avatar: { face: 0, hair: 7, hairColor: 0, eyes: 0, skin: 0, clothes: 0, accessory: 4, background: 0, brows: 0, nose: 0, lips: 0, facialHair: 0, clothesColor: 0, details: 0 },
  history: [], achievements: { schema: 1, counts: { matches: 12, wins: 5 }, claimed: ['legacy-1'], collections: {}, streaks: {} } };
const SAVE_70 = { ...plain(SAVE_610), coins: 4321, owned: [...SAVE_610.owned, 'title:s1-4', 'banner:s1-3', 'frame:s1-3', 'part:accessory:41', 'back:s1-2', 'table:s1-1', 'deck:s1'],
  equip: { deck: 's1', back: 's1-2', table: 's1-1', frame: 's1-3', ui: 'aurora-prism', banner: 's1-3', title: 's1-4' },
  avatar: { ...SAVE_610.avatar, accessory: 41 }, avatarKeep: { accessory: 41 }, pass: { v: 1, season: 1, xp: 5000, done: [], prog: {}, claimed: [1, 3, 5, 7, 10], day: null, log: [], past: {} } };

for (const [name, raw] of [['6.10', SAVE_610], ['7.0', SAVE_70]]) {
  test(`a ${name} save loads with every owned and equipped item, the same coins and no stored rarity`, () => {
    const w = sandbox({ store: withSave(raw) }), E = w.CUEconomy;
    const s = E.state();
    assert.equal(s.coins, raw.coins);
    for (const id of raw.owned) { assert.ok(s.owned.includes(id), id + ' kept'); assert.ok(E.owns(s, id), id + ' owned'); }
    for (const [k, v] of Object.entries(raw.equip)) assert.equal(s.equip[k], v, 'equip ' + k);
    assert.equal(s.avatar.accessory, raw.avatar.accessory);
    E.write(s);
    const after = saved(w);
    assert.equal(after.coins, raw.coins, 'nothing charged');
    assert.deepEqual([...after.owned].sort(), [...raw.owned].sort(), 'nothing lost or added');
    assert.ok(!/rarity/.test(w.store.get(KEY)), 'rarity is never stored');
    // and the 7.1.1 app still reads what 7.3 wrote
    const o = sandbox({ store: copy(w), files: OLD }).CUEconomy.state();
    assert.deepEqual([...o.owned].sort(), [...raw.owned].sort());
    for (const [k, v] of Object.entries(raw.equip)) assert.equal(o.equip[k], v, 'old app equip ' + k);
  });
}
test('a 6.10 app opening a 7.3 save keeps every purchase', () => {
  const w = sandbox({ store: withSave(SAVE_610) }); w.CUEconomy.write(w.CUEconomy.state());
  const o = sandbox({ store: copy(w), files: OLD610 }), s = o.CUEconomy.state();
  for (const id of SAVE_610.owned) assert.ok(s.owned.includes(id), id);
  assert.equal(s.coins, SAVE_610.coins);
});

/* ------------------------------------------------------------------ 4. collector achievements */
test('collector achievements count owned items per tier, notify on purchase and pay once', () => {
  const w = sandbox({ store: withSave({ version: 1, coins: 20000, owned: [] }) }), E = w.CUEconomy, A = E.Achievements;
  const set = A.sets.find((x) => x.id === 'collector');
  assert.ok(set, 'collector set exists');
  assert.deepEqual([...new Set(set.badges.map((b) => b.metric))], ['owned:rarity-common', 'owned:rarity-rare', 'owned:rarity-epic', 'owned:rarity-legendary', 'owned:rarity-mythic', 'owned:rarity-set']);
  let s = E.state();
  for (const t of TIERS) assert.equal(A.value(s, 'owned:rarity-' + t), 0);
  // free starter items do not count: only items you got
  w.events.length = 0;
  assert.equal(E.buy('deck:gold-luxury'), true);
  const unlocked = w.events.filter((e) => e.type === 'cu-achievement-unlocked').flatMap((e) => e.detail.map((b) => b.id));
  assert.ok(unlocked.includes('collector-' + (set.badges.findIndex((b) => b.metric === 'owned:rarity-mythic') + 1)), 'Mythic collector 1 unlocked on purchase');
  for (const id of ['deck:matte-black', 'deck:neon-cyber', 'deck:dark-marble', 'part:hair:3', 'table:blue-felt']) assert.equal(E.buy(id), true, id);
  s = E.state();
  assert.deepEqual(TIERS.map((t) => A.value(s, 'owned:rarity-' + t)), [1, 2, 1, 1, 1]);
  assert.equal(A.value(s, 'owned:rarity-set'), 5);
  const coins = s.coins;
  const r = E.claimRewardLocal({ type: 'badge', setId: 'collector' });
  assert.equal(r.ok, true);
  const s2 = E.state(), got = s2.achievements.claimed.filter((id) => id.startsWith('collector-'));
  // common 1, rare 1, epic 1, legendary 1, mythic 1, full spectrum = 6 badges
  assert.equal(got.length, 6);
  assert.equal(s2.coins, coins + got.reduce((n, id) => n + set.badges.find((b) => b.id === id).reward, 0));
  assert.equal(E.claimRewardLocal({ type: 'badge', setId: 'collector' }).ok, false, 'not twice');
  assert.deepEqual(saved(w).rewardReceipts.ext.badges.filter((id) => id.startsWith('collector-')), [...got].sort(), 'mirrored for older apps');
});

test('collector progress and claims merge across devices, also after an older app wrote the save', () => {
  const start = { version: 1, coins: 10000, owned: ['deck:matte-black'], equip: { deck: 'matte-black', back: 'original', table: 'original', frame: '0', ui: 'original' } };
  const a = sandbox({ store: withSave(start) });
  a.CUEconomy.write(a.CUEconomy.state());
  const base = saved(a);
  // device A buys an Epic deck and claims its collector badges; device B (another phone) buys a Legendary table
  const b = sandbox({ store: copy(a) });
  assert.equal(a.CUEconomy.buy('deck:neon-cyber'), true);
  assert.equal(a.CUEconomy.claimRewardLocal({ type: 'badge', setId: 'collector' }).ok, true);
  const claimedA = saved(a).achievements.claimed.filter((id) => id.startsWith('collector-'));
  assert.ok(claimedA.length >= 2);
  assert.equal(b.CUEconomy.buy('table:emerald-casino'), true);
  const local = saved(a), remote = saved(b);
  const m = merge(a, base, local, remote);
  assert.deepEqual([...m.owned].sort(), ['deck:matte-black', 'deck:neon-cyber', 'table:emerald-casino']);
  assert.equal(m.coins, 10000 - 850 - 1000 + (local.coins - (base.coins - 850)), 'coins: both purchases and A\'s reward');
  for (const id of claimedA) assert.ok(m.achievements.claimed.includes(id) || m.rewardReceipts.ext.badges.includes(id), id + ' kept by the merge');
  // an older app (7.1.1) opens the merged save, plays a match and writes it back: it drops the unknown claims
  const old = sandbox({ store: withSave(m), files: OLD });
  old.CUEconomy.record('durak', true, 'solo:old-1');
  const mid = saved(old);
  assert.equal(mid.achievements.claimed.filter((id) => id.startsWith('collector-')).length, 0, '7.1.1 really drops them');
  assert.deepEqual([...mid.owned].sort(), [...m.owned].sort(), '7.1.1 keeps every item');
  // the older app's save merges with a 7.3 device that bought a Mythic frame meanwhile
  const c = sandbox({ store: withSave(m) });
  assert.equal(c.CUEconomy.buy('frame:11'), true);
  const m2 = merge(c, m, saved(c), mid);
  // back on 7.3: claims are restored from rewardReceipts.ext, nothing is paid twice, counts include all devices
  const d = sandbox({ store: withSave(m2) }), E = d.CUEconomy, A = E.Achievements;
  const s = E.state();
  for (const id of claimedA) assert.ok(s.achievements.claimed.includes(id), id + ' claimed again');
  assert.deepEqual(['rare', 'epic', 'legendary', 'mythic'].map((t) => A.value(s, 'owned:rarity-' + t)), [1, 1, 1, 1]);
  const coins = s.coins, again = E.claimRewardLocal({ type: 'badge', setId: 'collector' });
  const paid = again.ok ? E.state().achievements.claimed.filter((id) => id.startsWith('collector-') && !claimedA.includes(id)) : [];
  const set = A.sets.find((x) => x.id === 'collector');
  assert.equal(E.state().coins, coins + paid.reduce((n, id) => n + set.badges.find((b) => b.id === id).reward, 0), 'only new badges are paid');
  for (const id of paid) assert.ok(!claimedA.includes(id));
});

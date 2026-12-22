// Usage: node dev/avatar-slots-check.cjs [repoRoot]
// 7.7.2 avatars: three saved avatars (create, name, switch), new parts priced and drawn, an older app that
// resets a new part to 0 gets it put back, and the two-device cloud merge keeps slot changes.
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const ROOT = process.argv[2] || path.join(__dirname, '..');
let failures = 0, passed = 0;
function test(name, fn) { try { fn(); passed++; console.log('ok   ' + name); } catch (e) { failures++; console.log('FAIL ' + name + '\n     ' + String(e && e.stack || e).split('\n').slice(0, 3).join('\n     ')); } }
function sandbox(store = new Map()) {
  const ctx = {
    console, Math, JSON, Intl, Promise, Map, Set, URL, Date, encodeURIComponent, decodeURIComponent, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, queueMicrotask() {},
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } },
    sessionStorage: { getItem: () => null, setItem() {} },
    CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o && o.detail; } }, Event: class { constructor(type) { this.type = type; } },
    document: { readyState: 'complete', visibilityState: 'visible', addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ style: {}, setAttribute() {}, append() {} }), documentElement: { dataset: {}, style: { setProperty() {} } }, head: { append() {} }, body: null },
    navigator: {}, location: { href: 'http://x/', hostname: 'x', pathname: '/', search: '', hash: '' }, matchMedia: () => ({ matches: false }),
    fetch: () => Promise.reject(new Error('offline')),
  };
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx; ctx.dispatchEvent = () => true; ctx.addEventListener = () => {}; ctx.removeEventListener = () => {};
  vm.createContext(ctx);
  for (const f of ['economy.js', 'pass-core.js', 'cosmetic-assets.js', 'avatar-art.js', 'cosmetics.js', 'cloud-sync.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  ctx.E = ctx.CUEconomy; ctx.store = store;
  return ctx;
}
const ownAll = (E) => { const s = E.state(); s.coins = 99999; for (const x of E.catalog) if (x.kind === 'part' && !x.exclusive && !s.owned.includes(x.id)) s.owned.push(x.id); E.write(s); };

test('new parts are in the catalog with stable old indices, prices and art', () => {
  const { E, CUAvatar } = sandbox();
  assert.strictEqual(E.parts.hair[15], 'Shaved'); assert.strictEqual(E.parts.hair[16], 'Textured fringe'); assert.strictEqual(E.parts.hair.length, 24);
  assert.strictEqual(E.parts.hairColor.length, 15); assert.strictEqual(E.parts.facialHair.length, 8);
  for (const [k, from] of [['hair', 16], ['hairColor', 12], ['facialHair', 6]]) for (let i = from; i < E.parts[k].length; i++) {
    const x = E.byId['part:' + k + ':' + i]; assert.ok(x && x.price > 0 && x.ru, k + i);
    const svg = CUAvatar.art({ ...E.read().avatar, [k]: i }); assert.ok(!/NaN|undefined/.test(svg), k + i + ' draws');
    assert.notStrictEqual(svg.replace(/av\d+/g, ''), CUAvatar.art({ ...E.read().avatar, [k]: 0 }).replace(/av\d+/g, ''), k + i + ' looks different');
  }
});

test('three slots: create, name, switch, apply', () => {
  const { E, store } = sandbox(); ownAll(E);
  assert.ok(E.saveAvatar({ ...E.read().avatar, hair: 16 }));
  let L = E.avatarSlots(); assert.strictEqual(L.active, 0); assert.strictEqual(L.list[0].look.hair, 16); assert.strictEqual(L.list[1], null);
  assert.ok(E.nameAvatarSlot(0, '  Main <b>  ')); assert.strictEqual(E.avatarSlots().list[0].name, 'Main b');
  assert.ok(E.useAvatarSlot(1, { ...E.read().avatar, hair: 21 })); // a new slot starts from the editor's look
  assert.strictEqual(E.read().avatar.hair, 21); assert.ok(E.saveAvatar({ ...E.read().avatar, facialHair: 7 }));
  L = E.avatarSlots(); assert.strictEqual(L.active, 1); assert.strictEqual(L.list[1].look.facialHair, 7); assert.strictEqual(L.list[0].look.hair, 16);
  assert.ok(E.useAvatarSlot(0)); assert.strictEqual(E.read().avatar.hair, 16); assert.strictEqual(E.read().avatar.facialHair, 0);
  assert.ok(E.useAvatarSlot(1)); assert.strictEqual(E.read().avatar.facialHair, 7);
  assert.ok(!E.useAvatarSlot(3)); assert.ok(!E.nameAvatarSlot(2, 'x'), 'empty slot has no name');
  assert.ok(E.clearAvatarSlot(0)); assert.ok(!E.clearAvatarSlot(1), 'the slot in use stays');
});

test('a slot never uses a part the player does not own', () => {
  const { E, store } = sandbox();
  assert.ok(E.useAvatarSlot(1, { ...E.read().avatar, hair: 20, skin: 4 }));
  assert.strictEqual(E.read().avatar.hair, 0); assert.strictEqual(E.read().avatar.skin, 4);
});

test('an older app that resets a new part to 0 gets it back; its other edits stay', () => {
  const { E, store } = sandbox(); ownAll(E);
  assert.ok(E.saveAvatar({ ...E.read().avatar, hair: 18, hairColor: 13, facialHair: 6 }));
  const raw = JSON.parse(store.get(E.KEY)); Object.assign(raw.avatar, { hair: 0, hairColor: 0, facialHair: 0, clothes: 4 }); store.set(E.KEY, JSON.stringify(raw));
  const s = E.read(); assert.strictEqual(s.avatar.hair, 18); assert.strictEqual(s.avatar.hairColor, 13); assert.strictEqual(s.avatar.facialHair, 6); assert.strictEqual(s.avatar.clothes, 4);
  assert.strictEqual(s.avatarSlots.list[0].look.clothes, 4);
});

test('a broken or hostile avatarSlots value is cleaned, not trusted', () => {
  const { E, store } = sandbox();
  const raw = JSON.parse(store.get(E.KEY) || JSON.stringify(E.state())); raw.avatarSlots = { v: 1, active: 9, list: [{ name: 5, look: { hair: 999 } }, 'x', { name: 'A'.repeat(60), look: { hair: 2 } }, { look: {} }] };
  store.set(E.KEY, JSON.stringify(raw));
  const s = E.read(); assert.strictEqual(s.avatarSlots.active, 0); assert.strictEqual(s.avatarSlots.list.length, 3);
  assert.strictEqual(s.avatarSlots.list[1], null); assert.strictEqual(s.avatarSlots.list[2].name.length, 18); assert.strictEqual(s.avatarSlots.list[2].look.hair, 2);
  raw.avatarSlots = [1, 2]; store.set(E.KEY, JSON.stringify(raw)); assert.strictEqual(E.read().avatarSlots, undefined);
});

test('cloud merge keeps slots changed on this device and coins from both', () => {
  const ctx = sandbox(); const { E, store } = ctx; ownAll(E);
  const base = store.get(E.KEY);
  assert.ok(E.useAvatarSlot(1, { ...E.read().avatar, hair: 22 })); E.nameAvatarSlot(1, 'Locs');
  const local = store.get(E.KEY);
  const r = JSON.parse(base); r.coins += 50; const remote = JSON.stringify(r);
  const k = E.KEY, items = (v) => [{ k, v }];
  const merged = ctx.CUCloud._merge3(JSON.stringify(items(base)), items(local), items(remote));
  const m = JSON.parse(merged.find((x) => x.k === k).v);
  assert.strictEqual(m.coins, JSON.parse(local).coins + 50); assert.strictEqual(m.avatarSlots.active, 1); assert.strictEqual(m.avatarSlots.list[1].name, 'Locs'); assert.strictEqual(m.avatar.hair, 22);
});

console.log(`\n${passed} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);

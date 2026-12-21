// Usage: node dev/boxes-check.js [repoRoot]
// Mystery boxes and card packs on the device: every collection item is in the catalog as exclusive (the shop
// refuses it), renders as well-formed art in every place it shows up, equips into the right slot, and local
// opening (guests) charges once, never gives a duplicate, refunds coins when everything of a rarity is owned
// and refuses a complete box. The server side is covered by backend/test/boxes.test.js.
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const ROOT = process.argv[2] || path.join(__dirname, '..');
let failures = 0, passed = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

function sandbox() {
  const store = new Map();
  let seed = 12345;
  const ctx = {
    console, Math, JSON, Intl, Promise, Map, Set, URL, Date, Uint32Array, encodeURIComponent, decodeURIComponent, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, queueMicrotask() {},
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } },
    sessionStorage: { getItem: () => null, setItem() {} },
    CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o && o.detail; } }, Event: class { constructor(type) { this.type = type; } },
    document: { readyState: 'complete', visibilityState: 'visible', addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ style: {}, setAttribute() {}, append() {} }), documentElement: { dataset: {}, style: { setProperty() {} } }, head: { append() {} }, body: null },
    navigator: {}, location: { href: 'http://x/', hostname: 'x', pathname: '/', search: '', hash: '' }, matchMedia: () => ({ matches: false }),
    fetch: () => Promise.reject(new Error('offline')),
    // deterministic "crypto" so the run is reproducible
    crypto: { getRandomValues: (a) => { for (let i = 0; i < a.length; i++) { seed = (seed * 1103515245 + 12345) >>> 0; a[i] = seed; } return a; } },
  };
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
  ctx.dispatchEvent = () => true; ctx.addEventListener = () => {}; ctx.removeEventListener = () => {};
  vm.createContext(ctx);
  for (const f of ['economy.js', 'pass-core.js', 'boxes-data.js', 'boxes-core.js', 'cosmetic-assets.js', 'avatar-art.js', 'cosmetics.js', 'cloud-sync.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  ctx.E = ctx.CUEconomy; ctx.A = ctx.CUPassArt; ctx.B = ctx.CUBoxes; ctx.Dt = ctx.CUBoxData;
  return ctx;
}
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

test('server copy of the rules is identical', () => {
  assert.strictEqual(fs.readFileSync(path.join(ROOT, 'boxes-data.js'), 'utf8'), fs.readFileSync(path.join(ROOT, 'backend/boxes/boxes-data.js'), 'utf8'));
});

test('catalog: 136 exclusive items, unique ids, shop refuses them, odds add up', () => {
  const { E, B, Dt } = sandbox();
  assert.strictEqual(B.items.length, 136);
  assert.strictEqual(new Set(B.items.map((x) => x.id)).size, 136);
  const s = E.state(); s.coins = 1e6; E.write(s);
  for (const x of B.items) {
    assert.ok(E.byId[x.id] && E.byId[x.id].exclusive, x.id + ' exclusive');
    assert.ok(Dt.RARITIES.includes(x.rarity), x.id + ' rarity');
    const r = E.buy(x.id);
    assert.ok(!r || r.ok === false, x.id + ' cannot be bought');
  }
  assert.strictEqual(E.read().coins, 1e6, 'no coins spent in the shop');
  for (const b of Dt.BOXES) b.pulls.forEach((w, i) => {
    assert.strictEqual(Dt.RARITIES.reduce((a, r) => a + w[r], 0), 10000, b.id + ' pull ' + i + ' weights add up to 10 000');
    const o = Dt.odds(b.id, i); assert.ok(Math.abs(Object.values(o).reduce((a, v) => a + v, 0) - 1) < 1e-9);
  });
});

test('every collection item renders (cards, backs, tables, frames, banners, titles, accessories)', () => {
  const w = sandbox(), { E, A, B } = w;
  for (const c of B.data.COLLECTIONS) {
    const k = c.key;
    for (const r of ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']) for (const s of 'SHDC') wellFormed(decode(A.sprite(k, 'p/' + r + s)), k + ' ' + r + s);
    for (const st of [k, k + '-1', k + '-2']) for (const kk of ['p/back', 'u/back', 'u/back-flip-dark']) wellFormed(decode(A.sprite(st, kk)), st + ' ' + kk);
    for (const v of [1, 2]) { const t = A.table(k + '-' + v); assert.ok(t && /^#[0-9a-f]{6}$/.test(t.base), k + ' table'); wellFormed(decodeURIComponent(t.url.slice(5 + 'data:image/svg+xml,'.length, -2)), 'table'); }
    for (const v of [1, 2, 3]) { wellFormed(decode(A.frame(k + '-' + v)), 'frame'); wellFormed(A.banner(k + '-' + v), 'banner'); assert.ok(A.titleHtml(k + '-' + v).includes('cu-title-chip')); }
  }
  for (const x of B.items.filter((x) => x.part === 'accessory')) {
    wellFormed('<svg>' + A.accessory(x.index) + '</svg>', 'accessory ' + x.index);
    wellFormed(w.CUAvatar.art({ ...E.read().avatar, accessory: x.index }), 'avatar ' + x.index);
  }
  for (const x of B.items) assert.ok(A.preview(E.byId[x.id]) || x.kind === 'title' || x.kind === 'part', x.id + ' preview');
  assert.ok(w.CUCosmetics.sprite('x1', 'p/AS').includes('cu-season-img'));
  assert.ok(w.CUCosmetics.frame('x2-1').includes('cu-season-frame'));
  assert.strictEqual(w.CUCosmetics.material('x3-1').key, 'x3-1');
  assert.ok(w.CUAvatar.portrait(E.read().avatar, 'x4-2').includes('cu-season-frame'));
  // Other players see box titles and banners too (party seats, Arena rows).
  const lk = w.CUCosmetics.cleanLook({ title: 'x3-4', banner: 'x8-1' });
  assert.ok(lk && lk.title === 'x3-4' && lk.banner === 'x8-1', 'box look is kept');
  assert.ok(w.CUCosmetics.titleChip('x3-4').includes('cu-title-chip'));
  wellFormed(w.CUCosmetics.bannerArt('x8-1'), 'look banner');
});

test('local opening: charges once, no duplicates, rarity refunds, complete box refused', async () => {
  const { E, B, Dt } = sandbox();
  const s = E.state(); s.coins = 1e7; E.write(s);
  const r1 = await B.open('mystery');
  assert.ok(r1.ok && !r1.cloud, 'opened locally');
  assert.strictEqual(E.read().coins, 1e7 - 400 + r1.refund);
  let n = 0;
  while (!B.progress('mystery').complete && n < 5000) { const r = await B.open('mystery'); assert.ok(r.ok, r.message); n++; }
  const owned = E.read().owned;
  assert.strictEqual(owned.length, new Set(owned).size, 'no duplicate ids');
  const done = await B.open('mystery');
  assert.ok(!done.ok, 'complete box refused');
  // card packs: three different cards, third Epic or better
  for (let i = 0; i < 5; i++) {
    const r = await B.open('cards'); if (!r.ok) break;
    assert.strictEqual(r.results.length, 3);
    const ids = r.results.filter((x) => x.id).map((x) => x.id); assert.strictEqual(ids.length, new Set(ids).size);
    assert.ok(['epic', 'legendary', 'mythic'].includes(r.results[2].rarity), '3rd card epic+');
  }
  const poor = E.state(); poor.coins = 10; E.write(poor);
  const no = await B.open('royal'); assert.ok(!no.ok, 'not enough coins');
  assert.strictEqual(E.read().coins, 10);
});

test('equip puts each kind into its slot', () => {
  const { E, B } = sandbox();
  const s = E.state(); for (const x of B.items) s.owned.push(x.id); E.write(s);
  for (const id of ['deck:x1', 'back:x2-1', 'table:x3-2', 'frame:x4-3', 'banner:x5-1', 'title:x6-4', 'part:accessory:905']) {
    assert.ok(B.equip(id), 'equip ' + id); assert.ok(B.equipped(id), 'equipped ' + id);
  }
  assert.strictEqual(E.read().avatar.accessory, 905);
  const t = E.state(); t.owned = t.owned.filter((x) => x !== 'deck:x7'); E.write(t);
  assert.ok(!B.equip('deck:x7'), 'cannot equip unowned');
});

test('7.5.1 sealed draws: open() uses the draw\'s rarities, draw() only possible rarities', () => {
  const { E, Dt } = sandbox();
  for (const b of Dt.BOXES) for (let i = 0; i < 200; i++) assert.ok(Dt.validDraw(b.id, Dt.draw(b.id, (n) => Math.floor(Math.random() * n))), b.id);
  assert.ok(!Dt.validDraw('royal', ['common']), 'a royal box has no commons');
  assert.ok(!Dt.validDraw('cards', ['rare', 'rare', 'rare']), 'the third card is Epic or better');
  const s = E.state(); s.coins = 5000;
  const r = Dt.open(s, 'cards', (n) => 0, 1, { rarities: ['mythic', 'legendary', 'epic'], id: 'o1' });
  assert.strictEqual(r.results.map((x) => x.rarity).join(), 'mythic,legendary,epic');
  assert.strictEqual(r.state.boxes.log.at(-1).i, 'o1');
  assert.strictEqual(Dt.open(s, 'royal', (n) => 0, 1, { rarities: ['common'] }).ok, false, 'an impossible draw is refused');
});

test('7.5.1 cloud merge keeps a box opened offline on this device (coins, item, pending mark, log)', () => {
  const w = sandbox(), { E, Dt } = w;
  const base = E.state(); base.coins = 3000; base.history = [{ id: 'h1', date: '2099-01-01' }];
  const local = Dt.open(base, 'mystery', (n) => 0, 5, { rarities: ['rare'], id: 'off-1' }).state;
  local.boxes.pending = ['off-1'];
  const remote = JSON.parse(JSON.stringify(base)); remote.coins += 100; remote.boxes = { v: 1, n: { royal: 1 }, log: [{ b: 'royal', t: 3, r: ['+100'] }], pending: ['other-device'] };
  const items = (e) => [{ k: E.KEY, v: JSON.stringify(e) }];
  const merged = w.CUCloud._merge3(JSON.stringify(items(base)), items(local), items(remote));
  assert.ok(merged, 'merge succeeds');
  const m = JSON.parse(merged.find((x) => x.k === E.KEY).v);
  assert.strictEqual(m.coins, 3000 + 100 - 400, 'the box is paid once on top of the cloud copy');
  assert.ok(m.owned.includes(local.owned.at(-1)), 'the item is kept');
  assert.strictEqual(m.boxes.pending.sort().join(), 'off-1,other-device');
  assert.strictEqual(JSON.stringify(m.boxes.n), JSON.stringify({ royal: 1, mystery: 1 }));
  assert.strictEqual(m.boxes.log.map((e) => e.b).join(), 'royal,mystery');
  // Confirmed by the server (mark gone from the cloud copy) after this device synced: it does not come back.
  const synced = JSON.parse(JSON.stringify(local)), cloud = JSON.parse(JSON.stringify(local)); delete cloud.boxes.pending;
  const again = w.CUCloud._merge3(JSON.stringify(items(synced)), items(synced), items(cloud));
  const m2 = again ? JSON.parse(again.find((x) => x.k === E.KEY).v) : cloud;
  assert.strictEqual(m2.boxes.pending, undefined);
});

test('7.5.2 rewards claimed without internet: paid once when another device claimed them too, and never claimable again', () => {
  const w = sandbox(), { E } = w;
  const items = (e) => [{ k: E.KEY, v: JSON.stringify(e) }];
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const base = E.state(); base.coins = 1000; base.history = [{ id: 'h1', date: '2099-01-01' }];
  const raw = JSON.stringify(base);
  // Daily reward claimed on this device (offline) and on another one (online): paid once.
  const here = E.prepareRewardClaim({ type: 'login' }, raw), there = E.prepareRewardClaim({ type: 'login' }, raw);
  assert.ok(here.ok && there.ok && here.reward > 0);
  assert.strictEqual(here.state.login.got, here.reward, 'the claim keeps its amount');
  const both = JSON.parse(w.CUCloud._merge3(raw ? JSON.stringify(items(base)) : null, items(here.state), items(there.state)).find((x) => x.k === E.KEY).v);
  assert.strictEqual(both.coins, 1000 + there.reward, 'the daily reward is paid once');
  // Only here: kept.
  const other = clone(base); other.coins += 7; other.history.push({ id: 'h2', date: '2099-01-02' });
  const one = JSON.parse(w.CUCloud._merge3(JSON.stringify(items(base)), items(here.state), items(other)).find((x) => x.k === E.KEY).v);
  assert.strictEqual(one.coins, 1000 + 7 + here.reward, 'a reward claimed only here is kept');
  assert.strictEqual(one.login.last, here.state.login.last);
  // A quest claimed here is claimed in the merged save, so it can't be claimed again online.
  const q = base.day.quests[0], done = clone(base);
  done.coins += q.reward; done.day.quests[0].claimed = true;
  const merged = JSON.parse(w.CUCloud._merge3(JSON.stringify(items(base)), items(done), items(other)).find((x) => x.k === E.KEY).v);
  assert.strictEqual(merged.coins, 1000 + 7 + q.reward);
  assert.strictEqual(merged.day.quests[0].claimed, true, 'the quest stays claimed');
  const twice = clone(other); twice.coins += q.reward; twice.day.quests[0].claimed = true;
  const m2 = JSON.parse(w.CUCloud._merge3(JSON.stringify(items(base)), items(done), items(twice)).find((x) => x.k === E.KEY).v);
  assert.strictEqual(m2.coins, 1000 + 7 + q.reward, 'a quest claimed on both devices is paid once');
});

(async () => {
  for (const [name, fn] of tests) {
    try { await fn(); passed++; console.log('ok   ' + name); } catch (e) { failures++; console.log('FAIL ' + name + '\n     ' + (e && e.stack || e).split('\n').slice(0, 3).join('\n     ')); }
  }
  console.log(`\n${passed} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
})();

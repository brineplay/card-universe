// Card Universe — mystery boxes and card packs in the game (rules and items: boxes-data.js).
// Loaded on every page right after pass-core.js, so every page knows the collection items: it adds the eight
// collection themes to the shared procedural art (CUPassArt.defineTheme) and their 136 items to the catalog
// (CUEconomy.extend). Every item is exclusive: the shop never sells it, and a player owns it only after finding
// it in a box or pack. The shop's Boxes tab (boxes-ui.js) opens them through CUBoxes.open().
//
// Opening: signed in with a verified account, the account server rolls and stores the result in the cloud save
// in one step (CUCloud.openBox → POST /v1/boxes/open), so a box cannot be re-rolled, paid twice or opened on
// top of an out-of-date save. Guests and not yet verified accounts (whose save stays on the device) open
// locally with the same rules and a cryptographic random source.
(() => {
  'use strict';
  const E = window.CUEconomy, A = window.CUPassArt, D = window.CUBoxData;
  if (!E || !E.extend || !D) return;

  const label = { box: ['Mystery boxes', 'Таинственные шкатулки'], cards: ['Card packs', 'Наборы карт'] };
  if (A && A.defineTheme) for (const c of D.COLLECTIONS) A.defineTheme(c.key, c);
  const items = D.ITEMS.map((x) => {
    const col = D.COLLECTIONS.find((c) => c.key === x.collection);
    return { ...x, box: true, exclusive: [label[x.pool][0] + ' · ' + col.name[0], label[x.pool][1] + ' · ' + col.name[1]] };
  });
  // Avatar accessories keep their names at their index in the accessory list (like the season ones).
  const acc = E.parts.accessory;
  for (const x of items) if (x.part === 'accessory') { while (acc.length <= x.index) acc.push(''); acc[x.index] = x.name; }
  E.extend({ items });

  const rand = (n) => {
    // Uniform whole number 0…n−1 from the browser's cryptographic source (rejection sampling, no modulo bias).
    const c = window.crypto;
    if (!c || !c.getRandomValues) return Math.floor(Math.random() * n);
    const lim = Math.floor(0x100000000 / n) * n, a = new Uint32Array(1);
    do c.getRandomValues(a); while (a[0] >= lim);
    return a[0] % n;
  };
  function local(boxId) {
    const s = E.state(), r = D.open(s, boxId, rand, Date.now());
    if (!r.ok) return { ok: false, code: r.code, message: E.T(r.message) };
    E.write(r.state);
    return { ok: true, cloud: false, results: r.results, cost: r.cost, refund: r.refund };
  }
  let busy = false;
  async function open(boxId) {
    if (busy) return { ok: false, message: E.T('A box is already opening.') };
    busy = true;
    try {
      const C = window.CUCloud;
      if (C && C.openBox) {
        const r = await C.openBox(boxId);
        if (!r || !r.local) return r || { ok: false, message: E.T('Could not open the box. Try again.') };
      }
      return local(boxId);
    } catch (e) {
      return { ok: false, message: (e && e.message) || E.T('Could not open the box. Try again.') };
    } finally { busy = false; }
  }
  // Which equip slot an item goes into, and equipping it ('accessory' changes the avatar).
  function equip(id) {
    const x = E.byId[id];
    if (!x || !x.box) return false;
    const s = E.read();
    if (!E.owns(s, id)) return false;
    if (x.kind === 'part') return E.saveAvatar({ ...s.avatar, accessory: x.index });
    return E.equip(x.kind, id.slice(id.indexOf(':') + 1));
  }
  function equipped(id) {
    const x = E.byId[id], s = E.read();
    if (!x) return false;
    if (x.kind === 'part') return s.avatar && s.avatar.accessory === x.index;
    return (s.equip || {})[x.kind] === id.slice(id.indexOf(':') + 1);
  }
  window.CUBoxes = {
    data: D, boxes: D.BOXES, items, rarities: D.RARITIES, refund: D.REFUND,
    progress: (boxId, s) => D.progress(s || E.read(), boxId), odds: D.odds, open, equip, equipped,
    pool: (boxId) => { const b = D.BOX[boxId]; return b ? items.filter((x) => x.pool === b.pool) : []; },
  };
})();

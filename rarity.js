// Card Universe 7.3 — cosmetic rarities (window.CURarity). Loaded on every page right after economy.js.
//
// Five tiers, lowest first: common (gray), rare (blue), epic (purple), legendary (gold), mythic (animated red /
// multicolour). Every catalog item has `rarity` (economy.js rarityOf: an item that names its rarity keeps it, an
// exclusive without one is Epic, every other item goes by price: <300 Common, 300+ Rare, 600+ Epic, 900+ Legendary,
// 1300+ Mythic). Rarity is derived from the catalog and never stored in the save.
//
// For other modules (championships, clubs, friends lists):
//   CURarity.of(itemOrId)         -> 'common' | 'rare' | 'epic' | 'legendary' | 'mythic'  (unknown -> 'common')
//   CURarity.slot(kind, value)    -> rarity of an equip value, e.g. slot('back', s.equip.back), slot('frame', '3')
//   CURarity.rank(x), label(x), compare(a, b), sort(list, 'desc'|'asc')
//   CURarity.badge(x, {short})    -> HTML chip: shape icon + translated label (not colour alone)
//   CURarity.cls(x)               -> 'cu-rarity-<tier>' (colour tokens --rar / --rar2)
//   CURarity.cardClass(x)         -> classes for an item tile (border, glow, sheen, foil, aurora by tier)
//   CURarity.fx(x)                -> extra HTML to put inside a tile (sparkles / particles for Legendary and Mythic)
//   CURarity.frameClass(x)        -> classes for a wrapper around a portrait (aura ring by tier)
//   CURarity.register(items, {art}) -> adds items with a rarity to the catalog (CUEconomy.extend); art(x) draws them
//   CURarity.art(x, {animate})    -> preview HTML for any item kind
//   CURarity.counts(s, filter)    -> {common: {owned, total}, ...}
//   CURarity.legend()             -> HTML legend of the five tiers
//   CURarity.reveal(items)        -> unboxing reveal (skippable, reduced-motion aware); new Legendary and Mythic
//                                    items get it automatically, CURarity.ack(ids) marks items as already shown.
(() => {
  'use strict';
  const E = window.CUEconomy;
  if (!E || window.CURarity) return;
  const TIERS = Array.isArray(E.RARITIES) ? E.RARITIES.slice() : ['common', 'rare', 'epic', 'legendary', 'mythic'];
  const INFO = {
    common: { label: ['Common', 'Обычный'], color: '#b9c1c4', deep: '#454e52', shape: 'circle' },
    rare: { label: ['Rare', 'Редкий'], color: '#5aaaff', deep: '#17457f', shape: 'diamond' },
    epic: { label: ['Epic', 'Эпический'], color: '#b77dff', deep: '#4f2389', shape: 'hexagon' },
    legendary: { label: ['Legendary', 'Легендарный'], color: '#f5cf6a', deep: '#7c5413', shape: 'star' },
    mythic: { label: ['Mythic', 'Мифический'], color: '#ff5874', deep: '#7d1233', shape: 'spark' },
  };
  const NOTE = {
    common: ['Starter and low-cost items.', 'Стартовые и недорогие предметы.'],
    rare: ['Shop items from 300 coins and early season rewards.', 'Предметы магазина от 300 монет и первые награды сезона.'],
    epic: ['Shop items from 600 coins and exclusive rewards.', 'Предметы магазина от 600 монет и эксклюзивные награды.'],
    legendary: ['Shop items from 900 coins, top season and Arena rewards.', 'Предметы магазина от 900 монет, лучшие награды сезона и Арены.'],
    mythic: ['The rarest: flagship items, season finales and Diamond Arena.', 'Самые редкие: флагманские предметы, финалы сезонов и Бриллиантовая арена.'],
  };
  const KIND = { deck: ['Card design', 'Дизайн карт'], back: ['Card back', 'Рубашка'], table: ['Table', 'Стол'], frame: ['Avatar frame', 'Рамка аватара'],
    banner: ['Profile banner', 'Баннер профиля'], title: ['Profile title', 'Титул профиля'], part: ['Avatar item', 'Деталь аватара'], ui: ['UI style', 'Стиль интерфейса'] };
  const T = (en, ru) => (E.T ? E.T(en, ru || en) : en);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const isTier = (t) => TIERS.includes(t);
  const arts = new Map(); // id prefix or id -> art(x, opts) for items registered by other modules

  /* ------------------------------------------------------------------ lookups */
  function item(x) {
    if (!x) return null;
    if (typeof x === 'string') return E.byId[x] || null;
    return typeof x === 'object' ? x : null;
  }
  function of(x) {
    if (typeof x === 'string' && isTier(x)) return x;
    const it = item(x);
    if (it) return E.rarityOf ? E.rarityOf(it) : isTier(it.rarity) ? it.rarity : 'common';
    if (x && typeof x === 'object' && isTier(x.rarity)) return x.rarity;
    return 'common';
  }
  // Rarity of a value in an equip slot (s.equip[kind]); 'original' and unknown values are common.
  function slot(kind, value) {
    if (value === undefined || value === null || value === 'original') return 'common';
    const v = String(value);
    if (kind === 'back') return of(E.byId['deck:' + v] || E.byId['back:' + v]);
    if (kind === 'accessory' || kind === 'part') return of(E.byId['part:accessory:' + v]);
    return of(E.byId[kind + ':' + v]);
  }
  const rank = (x) => Math.max(0, TIERS.indexOf(of(x)));
  const label = (x) => T(...INFO[of(x)].label);
  const cls = (x) => 'cu-rarity-' + of(x);
  function compare(a, b) {
    return rank(b) - rank(a) || (Number(item(b)?.price) || 0) - (Number(item(a)?.price) || 0);
  }
  function sort(list, dir = 'desc') {
    const out = [...(list || [])].map((x, i) => [x, i]);
    out.sort((p, q) => (dir === 'asc' ? -1 : 1) * (rank(q[0]) - rank(p[0])) || p[1] - q[1]);
    return out.map((p) => p[0]);
  }
  const gem = (t) => `<i class="cu-rar-gem cu-rar-${INFO[t].shape}" aria-hidden="true"></i>`;
  function badge(x, opts = {}) {
    const t = of(x), text = label(t);
    return `<span class="cu-rarity-badge cu-rar-chip cu-rarity-${t}${opts.short ? ' short' : ''}" data-rarity="${t}"${opts.short ? ` title="${esc(text)}" aria-label="${esc(T('Rarity', 'Редкость'))}: ${esc(text)}"` : ''}>${gem(t)}${opts.short ? '' : `<span>${esc(text)}</span>`}</span>`;
  }
  const cardClass = (x) => 'cu-rar cu-rarity-' + of(x);
  const fx = (x) => {
    const t = of(x);
    return t === 'legendary' || t === 'mythic' ? `<i class="cu-rar-fx" aria-hidden="true"><b></b><b></b><b></b><b></b><b></b><b></b></i>` : '';
  };
  const frameClass = (x) => 'cu-rar-frame cu-rarity-' + (typeof x === 'string' && !E.byId[x] && /^(s\d+-\d|x\d{1,3}-\d|\d+)$/.test(x) ? slot('frame', x) : of(x));
  // Add tile classes and the sparkle layer to an existing element (other modules' item tiles).
  function decorate(el, x) {
    if (!el || !el.classList) return el;
    for (const t of TIERS) el.classList.remove('cu-rarity-' + t);
    el.classList.add('cu-rar', 'cu-rarity-' + of(x));
    el.querySelector(':scope > .cu-rar-fx')?.remove();
    const f = fx(x);
    if (f) el.insertAdjacentHTML('beforeend', f);
    return el;
  }

  /* ------------------------------------------------------------------ registration for other modules */
  // CURarity.register([{id:'trophy:cup-2027-01', kind:'trophy', name, ru, price:0, exclusive:[en, ru], rarity:'legendary'}], {art})
  // Items join the economy catalog (CUEconomy.extend); a missing or unknown rarity falls back to the price rule.
  // art(x, {animate}) returns preview HTML (used by the reveal and by CURarity.art). Ownership still lives in `owned`.
  function register(items, opts = {}) {
    const list = (Array.isArray(items) ? items : [items]).filter((x) => x && typeof x.id === 'string' && x.id.includes(':'));
    E.extend({ items: list });
    if (typeof opts.art === 'function') for (const x of list) arts.set(x.id, opts.art);
    if (typeof opts.artPrefix === 'string' && typeof opts.art === 'function') arts.set(opts.artPrefix, opts.art);
    return list.map((x) => E.byId[x.id]);
  }

  /* ------------------------------------------------------------------ previews */
  function art(x, opts = {}) {
    x = item(x);
    if (!x) return '';
    const ext = arts.get(x.id) || arts.get(x.id.slice(0, x.id.indexOf(':') + 1));
    if (ext) { try { const h = ext(x, opts); if (h) return h; } catch (_) {} }
    const C = window.CUCosmetics, V = window.CUAvatar, P = window.CUPassArt;
    const kind = x.id.slice(0, x.id.indexOf(':')), id = x.id.slice(x.id.indexOf(':') + 1);
    if (x.season && P && kind !== 'frame') { const h = P.preview(x, opts); if (h) return h; }
    const avatar = E.read().avatar;
    const card = (st, k) => `<span class="cu-preview-card">${C ? C.sprite(st, k, '') : ''}</span>`;
    if (kind === 'deck') return opts.back ? `<div class="item-art cu-rar-cards">${card(id, 'p/back')}</div>` : `<div class="item-art cu-rar-cards">${card(id, 'p/AS') + card(id, 'p/KH') + card(id, 'p/back')}</div>`;
    if (kind === 'back') return `<div class="item-art cu-rar-cards">${card(id, 'p/back')}</div>`;
    if (kind === 'table' && C) return C.tablePreview(id);
    if (kind === 'frame' && V) return `<div class="item-art cu-rar-portrait">${V.portrait(avatar, /^\d+$/.test(id) ? +id : id)}</div>`;
    if (kind === 'ui') return `<div class="item-art ui-preview" data-preview="${esc(id)}" aria-hidden="true"><i class="uip-bar"></i><i class="uip-hero"><b></b><s></s></i><i class="uip-row"><u></u><u></u></i><i class="uip-btn"></i></div>`;
    if (kind === 'banner' && P) return `<div class="item-art cu-pass-banner">${P.banner(id, { animate: opts.animate })}</div>`;
    if (kind === 'title' && P) return `<div class="item-art cu-pass-title">${P.titleHtml(id)}</div>`;
    if (kind === 'part' && V) return `<div class="item-art">${V.art({ ...avatar, [x.part]: x.index })}</div>`;
    return `<div class="item-art cu-rar-generic">${gem(of(x))}</div>`;
  }
  const kindLabel = (x) => {
    const k = x.id.slice(0, x.id.indexOf(':'));
    return KIND[k] ? T(...KIND[k]) : '';
  };

  /* ------------------------------------------------------------------ counts and legend */
  // owned / total per tier for the items a filter accepts. Total = items you can get now: shop items, the current
  // season's pass rewards and exclusives you own (older seasons' rewards count once you own them).
  function counts(s, filter = () => true) {
    s = s || E.read();
    const cur = window.CUPass ? (() => { try { return window.CUPass.seasonAt(window.CUPass.now()); } catch (_) { return 0; } })() : 0;
    const out = Object.fromEntries(TIERS.map((t) => [t, { owned: 0, total: 0 }]));
    for (const x of E.catalog) {
      if (!filter(x)) continue;
      const owned = E.owns(s, x.id);
      if (x.exclusive && !owned && !(x.season && x.season === cur)) continue;
      const c = out[of(x)];
      c.total++;
      if (owned) c.owned++;
    }
    return out;
  }
  function countsHtml(c) {
    return `<div class="cu-rar-counts"><small>${esc(T('Collected', 'Собрано'))}</small><span role="list" class="cu-rar-count-list">${TIERS.filter((t) => c[t].total).map((t) => `<span class="cu-rar-count cu-rarity-${t}${c[t].owned >= c[t].total ? ' full' : ''}" role="listitem">${gem(t)}<span>${esc(label(t))}</span> <b>${c[t].owned}/${c[t].total}</b></span>`).join('')}</span></div>`;
  }
  function legend(open = false) {
    return `<details class="cu-rar-legend"${open ? ' open' : ''}><summary><span aria-hidden="true">${gem('common')}${gem('rare')}${gem('epic')}${gem('legendary')}${gem('mythic')}</span> ${esc(T('Rarity guide', 'Редкость предметов'))}</summary><ol>${TIERS.slice().reverse().map((t) => `<li class="cu-rarity-${t}"><span class="cu-rar-legend-swatch cu-rar cu-rarity-${t}" aria-hidden="true">${fx(t)}</span>${badge(t)}<small>${esc(T(...NOTE[t]))}</small></li>`).join('')}</ol><p class="quiet">${esc(T('Rarity never changes what you own. Higher rarities have richer effects.', 'Редкость не меняет то, что у вас есть. Чем выше редкость, тем богаче эффекты.'))}</p></details>`;
  }

  /* ------------------------------------------------------------------ motion */
  const reduced = () => {
    try { return document.documentElement.dataset.cardMotion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; }
  };

  /* ------------------------------------------------------------------ unboxing reveal */
  let queue = [], showing = null;
  function reveal(items, opts = {}) {
    const list = (Array.isArray(items) ? items : [items]).map(item).filter(Boolean);
    if (!list.length || !document.body) return;
    ack(list.map((x) => x.id));
    queue.push(...list.map((x) => ({ x, opts })));
    if (!showing) next();
  }
  function equipTarget(x) {
    const k = x.id.slice(0, x.id.indexOf(':')), id = x.id.slice(x.id.indexOf(':') + 1);
    if (k === 'part') return x.part ? { part: x.part, index: x.index } : null;
    return ['deck', 'back', 'table', 'frame', 'ui', 'banner', 'title'].includes(k) ? { kind: k, id } : null;
  }
  function isOn(x) {
    const s = E.read(), q = equipTarget(x);
    if (!q) return false;
    return q.part ? s.avatar && s.avatar[q.part] === q.index : s.equip && s.equip[q.kind] === q.id;
  }
  function doEquip(x) {
    const s = E.read(), q = equipTarget(x);
    if (!q || !E.owns(s, x.id)) return false;
    return q.part ? E.saveAvatar({ ...s.avatar, [q.part]: q.index }) : E.equip(q.kind, q.id);
  }
  function next() {
    // Wait for another open dialog (a purchase confirmation, the season pass celebration) to close first.
    if (queue.length && [...document.querySelectorAll('dialog[open]')].some((d) => !d.classList.contains('cu-reveal'))) { showing = true; setTimeout(next, 400); return; }
    const job = queue.shift();
    if (!job) { showing = null; return; }
    const { x } = job, t = of(x), still = reduced(), total = queue.length;
    const d = document.createElement('dialog');
    d.className = `cu-reveal cu-rarity-${t}${still ? ' still' : ''}${total ? ' multi' : ''}`;
    d.setAttribute('aria-labelledby', 'cuRevealName');
    const sparks = still ? '' : Array.from({ length: t === 'mythic' ? 26 : 18 }, (_, i) => `<i style="--a:${(i * 137) % 360}deg;--d:${(0.55 + ((i * 7) % 10) / 14).toFixed(2)};--s:${(0.6 + ((i * 5) % 7) / 8).toFixed(2)}"></i>`).join('');
    const can = !!equipTarget(x) && E.owns(E.read(), x.id);
    d.innerHTML = `<div class="cu-reveal-scene" aria-hidden="true"><i class="cu-reveal-rays"></i><i class="cu-reveal-glow"></i><div class="cu-reveal-sparks">${sparks}</div></div>
      <div class="cu-reveal-body">
        <small class="cu-reveal-kicker">${esc(T('New in your collection', 'Новое в коллекции'))}${total ? ` · 1/${total + 1}` : ''}</small>
        <div class="cu-reveal-stage"><div class="cu-reveal-card"><div class="cu-reveal-face cu-reveal-front">${gem(t)}</div><div class="cu-reveal-face cu-reveal-back cu-rar cu-rarity-${t}">${art(x, { animate: !still })}${fx(x)}</div></div></div>
        <div class="cu-reveal-info"><h2 id="cuRevealName">${esc(T(x.name, x.ru || x.name))}</h2><div class="cu-reveal-meta">${badge(x)}<span>${esc(kindLabel(x))}</span></div></div>
        <div class="cu-reveal-actions">${can ? `<button type="button" class="club-btn cu-reveal-equip"></button>` : ''}<button type="button" class="club-gold cu-reveal-close">${esc(T('Awesome!', 'Отлично!'))}</button></div>
      </div>
      <button type="button" class="cu-reveal-skip">${esc(total ? T('Close all', 'Закрыть все') : T('Skip animation', 'Пропустить анимацию'))}</button>`;
    const eq = d.querySelector('.cu-reveal-equip');
    const syncEq = () => { if (!eq) return; const on = isOn(x); eq.textContent = on ? '✓ ' + T('Equipped', 'Выбрано') : T('Equip', 'Выбрать'); eq.disabled = on; };
    syncEq();
    if (eq) eq.onclick = () => { doEquip(x); syncEq(); };
    let finished = still;
    const finish = () => { if (finished) return; finished = true; d.classList.add('done'); };
    const close = (all) => {
      if (all) queue = [];
      try { d.close(); } catch (_) {}
      d.remove();
      setTimeout(next, 60);
    };
    d.querySelector('.cu-reveal-close').onclick = () => close(false);
    d.querySelector('.cu-reveal-skip').onclick = () => (finished ? close(true) : (finish(), total ? close(true) : 0));
    d.addEventListener('click', (e) => { if (!finished && !e.target.closest('button')) finish(); });
    d.addEventListener('cancel', (e) => { e.preventDefault(); if (!finished) finish(); else close(false); });
    if (!still) setTimeout(finish, 2600);
    document.body.append(d);
    showing = d;
    try { d.showModal(); } catch (_) { d.setAttribute('open', ''); }
    (d.querySelector('.cu-reveal-close') || d).focus({ preventScroll: true });
  }

  /* ------------------------------------------------------------------ new Legendary / Mythic items */
  // Device-only bookkeeping (not in the cloud save): which Legendary and Mythic items this device already showed.
  const SEEN = 'cu-rarity-seen';
  const owner = () => { try { return (JSON.parse(localStorage.getItem('cu-cloud-sync-v1') || 'null') || {}).uid || 'guest'; } catch (_) { return 'guest'; } };
  const high = (s) => [...new Set((s && Array.isArray(s.owned) ? s.owned : []).filter((id) => E.byId[id] && rank(id) >= 3))];
  function seenGet() { try { const v = JSON.parse(localStorage.getItem(SEEN) || 'null'); return v && typeof v === 'object' && Array.isArray(v.ids) ? v : null; } catch (_) { return null; } }
  function seenSet(o, ids) { try { localStorage.setItem(SEEN, JSON.stringify({ o, ids: [...new Set(ids)].slice(-400) })); } catch (_) {} }
  function ack(ids) {
    const v = seenGet(), o = owner();
    seenSet(o, [...(v && v.o === o ? v.ids : high(E.read())), ...(ids || [])]);
  }
  // Game pages keep new items for the next calm page, so a reveal never interrupts a match.
  const gamePage = () => !!document.querySelector('.cu-table-surface');
  let checkTimer = 0;
  function check(fromCloud) {
    const s = E.read(), o = owner(), now = high(s), v = seenGet();
    if (!v || v.o !== o) { seenSet(o, now); return; }
    const known = new Set(v.ids), fresh = now.filter((id) => !known.has(id));
    if (!fresh.length) return;
    // A whole collection arriving at once (another device's save, a restored backup) is not "new": no show.
    if (fresh.length > 3 && fromCloud) { seenSet(o, [...v.ids, ...fresh]); return; }
    if (gamePage() || !document.body) return;
    reveal(sort(fresh, 'desc'));
  }
  const later = (fromCloud) => { clearTimeout(checkTimer); checkTimer = setTimeout(() => check(fromCloud), 450); };
  window.addEventListener('cu-economy-change', () => later(false));
  window.addEventListener('cu-cloud-applied', () => later(true));
  window.addEventListener('storage', (e) => { if (e.key === E.KEY) { const v = seenGet(), o = owner(); if (v && v.o === o) seenSet(o, [...v.ids, ...high(E.read())]); } });
  // Server rewards (Arena seasons, championships) arrive as gifts with items.
  window.addEventListener('cu-coin-gift', (e) => {
    const ids = (e.detail && Array.isArray(e.detail.items) ? e.detail.items : []).filter((id) => E.byId[id] && rank(id) >= 3);
    if (ids.length && !gamePage()) setTimeout(() => reveal(sort(ids, 'desc')), 900);
  });
  const boot = () => later(false);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else setTimeout(boot, 0);

  window.CURarity = {
    TIERS, INFO, of, slot, rank, label, cls, compare, sort, badge, gem, cardClass, fx, frameClass, decorate, register, art,
    kindLabel, counts, countsHtml, legend, reveal, ack, reduced, check: () => check(false),
  };
})();

// Card Universe 7.6 — administrators' own items and perks (window.CUAdmin).
// Loaded on every page right after boxes-core.js. It adds the "Admin Command" collection: a card design, two card
// backs, two tables, three profile frames, three banners, four titles, two avatar crowns and a UI style. They are
// drawn by pass-core.js's procedural art (collection key 'x50', crowned-shield motif) and carry a red-and-gold
// "Admin" chip instead of a rarity, so everyone can tell them apart.
//
// Ownership: these items are never stored in the save. economy.js owns() asks CUAdmin.active(), which is true only
// while the signed-in account is a verified administrator (the same list as cloud-sync.js and the server's
// cu.admins). Everybody else never sees them in the shop or inventory (exclusive items show only when owned), and the
// Arena server shows an admin title or banner only for an administrator account (service.cjs cleanLook).
//
// Perks for the administrator on every page:
//   - Unlimited coins: whenever the wallet drops under 1,000,000 it is filled back to 10,000,000 (on by default;
//     switch in admin.html). Saved to the account through CUCloud.adminOwnChange like the other admin grants.
//   - If the account is signed out or isn't an administrator, admin items that are still equipped are taken off.
(() => {
  'use strict';
  const E = window.CUEconomy, A = window.CUPassArt;
  if (!E || !E.extend || window.CUAdmin) return;
  const KEY = 'x50', FLAG = 'cu-admin-v1', UNLIMITED = 'cu-admin-unlimited';
  const ADMIN_EMAILS = ['brineplaychannel@gmail.com'];
  const LOW = 1000000;
  const N = (en, ru) => [en, ru];
  const T = (en, ru) => (E.T ? E.T(en, ru) : en);
  const THEME = {
    key: KEY, motif: 'shield', name: N('Admin Command', 'Командование администратора'),
    // bg, bg2, main, soft, acc (metal), hot, red, ink, paper — same meaning as the box collections.
    c: { bg: '#100308', bg2: '#3d0a17', main: '#e8364f', soft: '#ffe2e6', acc: '#f3c766', hot: '#ff9a3c', red: '#cf1f3a', ink: '#1b080d', paper: '#fff9f2' },
    deck: N('Admin Command', 'Командование'),
    back: [N('Crimson Seal', 'Алая печать'), N('Royal Decree', 'Королевский указ')],
    table: [N('Command Table', 'Стол командования'), N('Throne Room', 'Тронный зал')],
    acc: [N('Admin Circlet', 'Обруч администратора'), N('Crown of Command', 'Корона командования')],
    frame: [N('Shield Ring', 'Кольцо щита'), N('Crimson Guard', 'Алая стража'), N('Supreme Crest', 'Высший герб')],
    banner: [N('Control Room', 'Пункт управления'), N('Crimson Citadel', 'Алая цитадель'), N('Throne of Cards', 'Карточный трон')],
    title: [N('Admin', 'Администратор'), N('Game Master', 'Мастер игры'), N('Keeper of the Rules', 'Хранитель правил'), N('Creator of Card Universe', 'Создатель Card Universe')],
  };
  if (A && A.defineTheme) A.defineTheme(KEY, THEME);
  const ACC = 900 + 2 * (Number(KEY.slice(1)) - 1); // collection accessories: 900 + 2(k−1) + i (pass-core.js)
  const exclusive = ['Administrators only', 'Только для администраторов'];
  const item = (id, kind, nm, extra = {}) => ({ id, kind, name: nm[0], ru: nm[1], price: 0, rarity: 'mythic', admin: true, exclusive, ...extra });
  const items = [item('deck:' + KEY, 'deck', THEME.deck)];
  THEME.back.forEach((nm, i) => items.push(item('back:' + KEY + '-' + (i + 1), 'back', nm)));
  THEME.table.forEach((nm, i) => items.push(item('table:' + KEY + '-' + (i + 1), 'table', nm)));
  THEME.frame.forEach((nm, i) => items.push(item('frame:' + KEY + '-' + (i + 1), 'frame', nm)));
  THEME.banner.forEach((nm, i) => items.push(item('banner:' + KEY + '-' + (i + 1), 'banner', nm)));
  THEME.title.forEach((nm, i) => items.push(item('title:' + KEY + '-' + (i + 1), 'title', nm)));
  THEME.acc.forEach((nm, i) => items.push(item('part:accessory:' + (ACC + i), 'part', nm, { part: 'accessory', index: ACC + i })));
  items.push(item('ui:admin-command', 'ui', N('Admin Command', 'Командование администратора')));
  const acc = E.parts && E.parts.accessory;
  if (acc) for (const x of items) if (x.part === 'accessory') { while (acc.length <= x.index) acc.push(''); acc[x.index] = x.name; }
  E.extend({ items });
  const ids = new Set(items.map((x) => x.id));
  const isAdminItem = (id) => ids.has(id);

  // Is the signed-in account an administrator? Before sign-in has finished on this page, the last known answer
  // for this device (FLAG) is used, so equipped admin items don't flicker.
  function live() {
    const C = window.CUCloud;
    if (!C || !C.authReady) return null;
    const u = C.user;
    return !!(u && u.emailVerified && ADMIN_EMAILS.includes(String(u.email || '').toLowerCase()));
  }
  // No internet, on the device where this administrator last signed in: the Admin panel keeps working offline.
  const offline = () => !!(window.CUCloud && window.CUCloud.adminOffline && window.CUCloud.adminOffline());
  function active() {
    const x = live();
    if (x === null) { try { return !!localStorage.getItem(FLAG); } catch (_) { return false; } }
    return x;
  }

  // Look: a red-and-gold "Admin" chip in place of the rarity chip, and an admin glow on tiles.
  const chip = (short) => `<span class="cu-rarity-badge cu-rar-chip cu-admin-chip${short ? ' short' : ''}" data-rarity="admin"${short ? ` title="${T('Admin exclusive', 'Только для администратора')}"` : ''}><i aria-hidden="true">🛡️</i>${short ? '' : `<span>${T('Admin', 'Админ')}</span>`}</span>`;
  const R = window.CURarity;
  const itemOf = (x) => (typeof x === 'string' ? E.byId[x] : x && x.id ? E.byId[x.id] || x : null);
  if (R) {
    const badge = R.badge, cardClass = R.cardClass, decorate = R.decorate;
    if (badge) R.badge = (x, opts = {}) => (itemOf(x)?.admin ? chip(opts.short) : badge(x, opts));
    if (cardClass) R.cardClass = (x) => cardClass(x) + (itemOf(x)?.admin ? ' cu-admin-item' : '');
    if (decorate) R.decorate = (el, x) => { const r = decorate(el, x); if (r && r.classList) r.classList.toggle('cu-admin-item', !!itemOf(x)?.admin); return r; };
  }
  // Admin titles get the red-and-gold chip wherever titles are drawn (profile, seats, Arena, friends).
  if (A && A.titleHtml) {
    const titleHtml = A.titleHtml;
    A.titleHtml = (id, cls = '') => titleHtml(id, String(id || '').startsWith(KEY + '-') ? (cls + ' cu-admin-title').trim() : cls);
  }
  // The stylesheet is added here so every page that loads this file gets it.
  if (document.head && !document.querySelector('link[data-cu-admin]')) {
    const l = document.createElement('link');
    l.rel = 'stylesheet'; l.href = './admin-items.css?v=7101'; l.dataset.cuAdmin = '1';
    document.head.append(l);
  }

  // Equip any admin item (accessories change the avatar).
  function equip(id) {
    const x = E.byId[id];
    if (!x || !x.admin || !active()) return false;
    const s = E.read();
    if (x.kind === 'part') return E.saveAvatar({ ...s.avatar, accessory: x.index });
    return E.equip(x.kind, id.slice(id.indexOf(':') + 1));
  }
  function equipped(id) {
    const x = E.byId[id], s = E.read();
    if (!x) return false;
    if (x.kind === 'part') return !!s.avatar && s.avatar.accessory === x.index;
    return (s.equip || {})[x.kind] === id.slice(id.indexOf(':') + 1);
  }
  // The full admin look in one tap: card design, back, table, frame, banner, title, crown and UI style.
  function equipSet() {
    if (!active()) return false;
    const best = ['deck:' + KEY, 'back:' + KEY + '-2', 'table:' + KEY + '-2', 'frame:' + KEY + '-3', 'banner:' + KEY + '-3', 'title:' + KEY + '-4', 'part:accessory:' + (ACC + 1), 'ui:admin-command'];
    let ok = true;
    for (const id of best) ok = equip(id) !== false && ok;
    window.CUUiStyle?.apply();
    return ok;
  }
  // Take admin items off when the account isn't an administrator (signed out, or another account).
  function unequipAll() {
    const s = E.read(), eq = s.equip || {};
    let changed = false;
    for (const kind of Object.keys(eq)) if (isAdminItem(kind + ':' + eq[kind])) { eq[kind] = kind === 'frame' ? '0' : kind === 'banner' || kind === 'title' ? '' : 'original'; changed = true; }
    const av = s.avatar && s.avatar.accessory;
    if (changed) { s.equip = eq; E.write(s); }
    if (av === ACC || av === ACC + 1) E.saveAvatar({ ...E.read().avatar, accessory: 0 });
    if (changed) window.CUUiStyle?.apply();
  }

  // Unlimited coins for the administrator: fill up when low, at most once every two minutes.
  // A failed try (for example while the account is still saving) is tried again after 5 seconds.
  let topping = false, nextTry = 0, retry = 0;
  const later = (ms) => { if (!retry) retry = setTimeout(() => { retry = 0; topUp(); }, ms); };
  const unlimited = () => { try { return localStorage.getItem(UNLIMITED) !== 'off'; } catch (_) { return true; } };
  async function topUp(force = false) {
    const C = window.CUCloud;
    const off = offline();
    if (topping || !active() || (live() !== true && !off) || !C || !C.adminOwnChange) return null;
    if (!force && (!unlimited() || Date.now() < nextTry)) return null;
    const s = E.read();
    if (!force && s.coins >= LOW) return null;
    if (!off && !['saved', 'pending'].includes(C.state && C.state.kind)) { if (!force) later(3000); return null; }
    topping = true;
    let r = null;
    try { r = await C.adminOwnChange({ type: 'topup' }); } catch (e) { r = { ok: false, message: e.message }; } finally { topping = false; }
    nextTry = Date.now() + (r && r.ok ? 60000 : 5000);
    if (!force && !(r && r.ok)) later(5200);
    return r;
  }

  let last = null;
  function check() {
    const x = live();
    if (x === null) { if (offline()) topUp(); return; }
    // The account's id, so the Admin panel can also work on this device without internet (cloud-sync.js adminOffline).
    try { if (x) localStorage.setItem(FLAG, (window.CUCloud.user && window.CUCloud.user.uid) || '1'); else localStorage.removeItem(FLAG); } catch (_) {}
    if (x !== last) {
      last = x;
      document.documentElement.classList.toggle('cu-is-admin', x);
      if (!x) unequipAll();
      window.CUUiStyle?.apply();
      window.dispatchEvent(new CustomEvent('cu-admin-change', { detail: { admin: x } }));
    }
    if (x) topUp();
  }
  window.addEventListener('cu-cloud-status', check);
  window.addEventListener('cu-economy-change', () => { if (last || offline()) topUp(); });
  setInterval(check, 15000);
  window.addEventListener('online', check);
  window.addEventListener('offline', () => { if (active()) topUp(); });
  setTimeout(check, 1500);
  if (active()) document.documentElement.classList.add('cu-is-admin');

  window.CUAdmin = {
    KEY, EMAILS: ADMIN_EMAILS, items, ids, theme: THEME, ACC,
    active, live, offline, isAdminItem, equip, equipped, equipSet, topUp, unlimited,
    setUnlimited: (on) => { try { localStorage.setItem(UNLIMITED, on ? 'on' : 'off'); } catch (_) {} if (on) topUp(true); },
    LOW, TARGET: E.ADMIN_COINS || 10000000,
    // HTML for the admin badge other players see next to an administrator (Arena seats, lists, chat).
    badge: (opts = {}) => `<span class="cu-admin-badge${opts.small ? ' small' : ''}" title="${opts.sees ? T('Administrator: can see every hand in casual and ranked Arena matches', 'Администратор: видит все карты в обычных и рейтинговых матчах Арены') : T('Administrator', 'Администратор')}"><i aria-hidden="true">🛡️</i>${T('Admin', 'Админ')}${opts.sees ? ' · ' + T('sees all hands', 'видит все карты') : ''}</span>`,
  };
})();

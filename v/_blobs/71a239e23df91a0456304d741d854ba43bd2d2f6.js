// Card Universe 7.6 — the Admin panel's perks, admin items and moderation (admin.html).
// admin.js shows #controls only after it has checked the verified administrator account; this file fills the
// sections added in 7.6 inside it. Every change to the administrator's save goes through CUCloud.adminOwnChange
// (economy.js prepareAdminChange 'topup' and 'unlockAll'), the same checked path as the existing coin grants.
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const E = window.CUEconomy, A = window.CUAdmin, R = window.CURarity;
  if (!E || !A || !$('adminPerks')) return;
  // English text: locales.js translates the page as it changes.
  const T = (en) => en;
  const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
  let busy = false;
  const status = (id, text) => { const s = $(id); if (s) s.textContent = text || ''; };
  const ready = () => !!window.CUCloud && ((['saved', 'pending'].includes(window.CUCloud.state?.kind) && A.live() === true) || A.offline());
  // 7.6.1: without internet the perks change this device's save, which reaches the account once back online.
  const SAVED_HERE = T('No internet: saved on this device. It goes to your account when you’re back online.');
  const missing = () => { const s = E.read(); return E.catalog.filter((x) => !x.admin && x.kind !== 'trophy' && !E.owns(s, x.id)).length; };

  function drawPerks() {
    const s = E.read(), n = missing();
    $('perkBalance').textContent = '🪙 ' + Number(s.coins || 0).toLocaleString();
    $('perkUnlimited').checked = A.unlimited();
    $('perkFill').disabled = busy || !ready() || s.coins >= A.TARGET;
    $('perkUnlock').disabled = busy || !ready() || !n;
    $('perkUnlock').textContent = n ? T('Unlock all') + ' (' + n.toLocaleString() + ')' : T('All unlocked ✓');
    const waiting = [T('Sign in with the administrator account.'), T('Waiting for your account to sync…')];
    if (!ready() && !busy) status('perkStatus', A.live() === false ? waiting[0] : waiting[1]);
    else if (waiting.includes($('perkStatus').textContent)) status('perkStatus', '');
  }
  async function run(op, done) {
    if (busy || !ready()) return;
    busy = true; drawPerks(); status('perkStatus', T('Saving to your administrator account…'));
    try {
      const r = await window.CUCloud.adminOwnChange(op);
      status('perkStatus', r.ok ? (r.message || done(r)) + (r.offline ? ' ' + SAVED_HERE : '') : (r.message || T('Could not confirm the save. Check Account before retrying.')));
    } catch (e) { status('perkStatus', e.message || T('Could not confirm the save. Check Account before retrying.')); }
    finally { busy = false; drawPerks(); drawItems(); }
  }
  $('perkUnlimited').onchange = (e) => {
    A.setUnlimited(e.target.checked);
    status('perkStatus', e.target.checked ? T('Unlimited coins are on.') : T('Unlimited coins are off. Your coins stay as they are.'));
    drawPerks();
  };
  $('perkFill').onclick = () => run({ type: 'topup' }, () => T('Your coins are filled up to 10,000,000.'));
  $('perkUnlock').onclick = () => {
    const n = missing();
    if (!n || !confirm(T('Add every item in the game to your collection?') + ' (' + n.toLocaleString() + ')')) return;
    run({ type: 'unlockAll' }, (r) => r.label + '. ' + T('Find them in Inventory.'));
  };

  // Admin items with a preview and an Equip button each.
  const KIND = { deck: 'Card design', back: 'Card back', table: 'Table', frame: 'Profile frame', banner: 'Profile banner', title: 'Title', part: 'Crown', ui: 'UI style' };
  function art(x) {
    if (x.kind === 'ui') return '<div class="item-art ui-preview" data-preview="admin-command" aria-hidden="true"><i class="uip-bar"></i><i class="uip-hero"><b></b><s></s></i><i class="uip-row"><u></u><u></u></i><i class="uip-btn"></i></div>';
    try { return R && R.art ? R.art(x, { animate: false }) : ''; } catch (_) { return ''; }
  }
  function drawItems() {
    const box = $('adminItems');
    if (!box) return;
    box.replaceChildren();
    const on = A.active();
    for (const x of A.items) {
      const card = el('div', undefined, 'admin-item cu-admin-item');
      const pic = el('div'); pic.innerHTML = art(x);
      const name = el('strong', E.T ? E.T(x.name, x.ru) : x.name);
      const kind = el('small', T(KIND[x.kind] || x.kind));
      const worn = A.equipped(x.id);
      const b = el('button', worn ? T('Equipped ✓') : T('Equip'), worn ? 'club-btn' : 'club-btn club-gold');
      b.type = 'button'; b.disabled = worn || !on;
      b.onclick = () => { if (A.equip(x.id) === false) status('perkStatus', T('Sign in with the administrator account.')); window.CUUiStyle?.apply(); drawItems(); };
      card.append(pic, name, kind, b);
      box.append(card);
    }
    $('wearAdminSet').disabled = !on;
  }
  $('wearAdminSet').onclick = () => { A.equipSet(); drawItems(); status('perkStatus', T('You are wearing the full admin set.')); };

  // Moderation: mute or unmute a player in Arena chat by their player ID.
  async function mute(hours) {
    const tag = String($('muteTag').value || '').trim().toLowerCase().replace(/[^0-9a-f]/g, '');
    if (!/^[0-9a-f]{12}$/.test(tag)) { status('muteStatus', T('Enter the 12-character player ID.')); return; }
    $('muteGo').disabled = $('unmuteGo').disabled = true;
    status('muteStatus', T('Saving…'));
    try {
      const sdk = await window.CUCloud.connection;
      if (!sdk || !sdk.api || !sdk.api.arena) throw Error(T('Connection unavailable. Try again when online.'));
      const r = await sdk.api.arena('adminMute', { tag, hours });
      const d = r || {};
      status('muteStatus', hours ? d.name + ' ' + T('is muted in Arena chat until') + ' ' + new Date(d.until).toLocaleString() + '.' : d.name + ' ' + T('can chat again.'));
    } catch (e) { status('muteStatus', (e && e.message) || T('Could not save. Try again.')); }
    finally { $('muteGo').disabled = $('unmuteGo').disabled = false; }
  }
  $('muteForm').onsubmit = (e) => { e.preventDefault(); mute(Number($('muteHours').value)); };
  $('unmuteGo').onclick = () => mute(0);

  const redraw = () => { drawPerks(); drawItems(); };
  for (const ev of ['cu-cloud-status', 'cu-economy-change', 'cu-admin-change']) window.addEventListener(ev, redraw);
  redraw();
  setInterval(drawPerks, 5000);
})();

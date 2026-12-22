// Card Universe 7.6.3 — the administrator can see the bots' cards in solo games (UNO and the Card games page),
// like the tool in Party games against bots. Only shown on an administrator account (CUAdmin.active).
// The game still counts as usual: a win gives the usual rewards.
// A page calls CUAdminPeek.mount({ hands }) once, update() after drawing and reset() when a new game starts.
(() => {
  'use strict';
  const T = (en) => en; // locales.js translates the text on the page
  let box = null, btn = null, list = null, on = false, opts = null;
  const admin = () => !!(window.CUAdmin && window.CUAdmin.active && window.CUAdmin.active());
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

  function mount(o) {
    opts = o || {};
    const game = document.getElementById('game');
    const head = game && game.querySelector('.row');
    if (!head || box) return;
    box = el('div', 'cu-peek'); box.hidden = true;
    const bar = el('div', 'cu-peek-bar');
    btn = el('button', 'cu-peek-btn'); btn.type = 'button';
    bar.append(btn);
    list = el('div', 'cu-peek-hands');
    box.append(bar, list);
    head.after(box);
    btn.onclick = () => { on = !on; update(); };
    window.addEventListener('cu-admin-change', update);
    update();
  }
  function update() {
    if (!box) return;
    const show = admin();
    box.hidden = !show;
    if (!show) on = false;
    btn.textContent = on ? T('Hide bots’ cards') : '👁 ' + T('See bots’ cards');
    btn.setAttribute('aria-pressed', String(on));
    list.replaceChildren();
    list.hidden = !on;
    if (!on) return;
    let hands = [];
    try { hands = (opts.hands && opts.hands()) || []; } catch (_) { hands = []; }
    for (const h of hands) {
      const row = el('div', 'cu-peek-row');
      // The name stays as it is; "6 cards" is translated by locales.js as a whole.
      const name = el('strong', ''), who = el('span', '', h.name + ' · '), count = el('span', '', h.cards.length + ' ' + (h.cards.length === 1 ? T('card') : T('cards')));
      who.dataset.noTranslate = ''; name.append(who, count);
      const cards = el('div', 'cu-peek-cards');
      cards.setAttribute('data-no-translate', '');
      for (const c of h.cards) {
        const chip = el('span', 'cu-peek-card' + (c.red ? ' red' : '') + (c.color ? ' colored' : ''), c.text);
        if (c.color) chip.style.setProperty('--peek', c.color);
        if (c.label) chip.title = c.label;
        cards.append(chip);
      }
      if (!h.cards.length) cards.append(el('span', 'cu-peek-empty', '—'));
      row.append(name, cards);
      list.append(row);
    }
  }
  // A new game starts with the bots' cards hidden.
  function reset() { on = false; update(); }
  window.CUAdminPeek = { mount, update, reset, get on() { return on; } };
})();

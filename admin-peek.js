// Card Universe 7.6.3 — the administrator can see the bots' cards in solo games (UNO and the Card games page),
// like the tool in Party games against bots. Only shown on an administrator account (CUAdmin.active).
// The game still counts as usual: a win gives the usual rewards.
// A page calls CUAdminPeek.mount({ hands }) once, update() after drawing and reset() when a new game starts.
// 7.12: the tool is a small 👁 button next to the game's title instead of a big panel, and the bots' cards are drawn
// as real (small) cards in the player's own card design, sorted like a sorted hand. A page passes each card as
// { html, text, red, color, label }: html is the page's own card markup; text is the fallback chip. The open view
// follows the game by itself (it redraws when a bot's hand changes).
// 7.12.1: the open view floats over the top of the table instead of pushing the table and your hand down, so the
// screen keeps its size and layout whether the bots' cards are shown or not.
(() => {
  'use strict';
  const T = (en) => en; // locales.js translates the text on the page
  let box = null, btn = null, label = null, list = null, on = false, opts = null, sig = '', timer = 0;
  const admin = () => !!(window.CUAdmin && window.CUAdmin.active && window.CUAdmin.active());
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

  function mount(o) {
    opts = o || {};
    const game = document.getElementById('game');
    const head = game && game.querySelector('.row');
    if (!head || box) return;
    btn = el('button', 'cu-peek-btn cu-peek-icon'); btn.type = 'button';
    const icon = el('span', 'cu-peek-eye', '👁'); icon.setAttribute('aria-hidden', 'true');
    label = el('span', 'cu-sr');
    btn.append(icon, label);
    btn.hidden = true;
    // The button sits in the title row, just before "All games".
    const home = head.querySelector('#home');
    if (home) home.before(btn); else head.append(btn);
    head.classList.add('cu-peek-head');
    box = el('div', 'cu-peek'); box.hidden = true;
    list = el('div', 'cu-peek-hands');
    box.append(list);
    head.after(box);
    btn.onclick = () => { on = !on; update(); };
    window.addEventListener('cu-admin-change', update);
    update();
  }
  function hands() {
    try { return (opts.hands && opts.hands()) || []; } catch (_) { return []; }
  }
  function draw(all) {
    list.replaceChildren();
    for (const h of all) {
      const row = el('div', 'cu-peek-row');
      // The name stays as it is; "6 cards" is translated by locales.js as a whole.
      const name = el('strong', ''), who = el('span', 'cu-peek-who', h.name), count = el('span', 'cu-peek-count', h.cards.length + ' ' + (h.cards.length === 1 ? T('card') : T('cards')));
      who.dataset.noTranslate = ''; name.append(who, count);
      const cards = el('div', 'cu-peek-cards');
      cards.setAttribute('data-no-translate', '');
      for (const c of h.cards) {
        let chip;
        if (c.html) {
          chip = el('span', 'cu-peek-face');
          chip.innerHTML = c.html;
          // Small copies are only for looking: nothing inside can be pressed or moved by the motion layer.
          chip.querySelectorAll('[data-motion],[data-id],[data-cid]').forEach((x) => { x.removeAttribute('data-motion'); x.removeAttribute('data-id'); x.removeAttribute('data-cid'); });
          chip.querySelectorAll('button').forEach((b) => { b.disabled = true; b.tabIndex = -1; });
        } else {
          chip = el('span', 'cu-peek-card' + (c.red ? ' red' : '') + (c.color ? ' colored' : ''), c.text);
          if (c.color) chip.style.setProperty('--peek', c.color);
        }
        if (c.label || c.text) chip.title = c.label || c.text;
        cards.append(chip);
      }
      if (!h.cards.length) cards.append(el('span', 'cu-peek-empty', '—'));
      row.append(name, cards);
      list.append(row);
    }
  }
  function signature(all) {
    return all.map((h) => h.name + ':' + h.cards.map((c) => c.label || c.text || '').join(',')).join('|');
  }
  function tick() {
    if (!on || !box || box.hidden) return;
    const all = hands(), s = signature(all);
    if (s !== sig) { sig = s; draw(all); }
    place();
  }
  // The view is laid over the table: it starts where the table starts and never takes room of its own.
  function place() {
    const game = document.getElementById('game');
    const board = game && game.querySelector('.board,#board');
    if (!box || !game) return;
    const top = board ? board.offsetTop : (box.previousElementSibling ? box.previousElementSibling.offsetTop + box.previousElementSibling.offsetHeight : 0);
    box.style.top = Math.max(0, top) + 'px';
    if (board) box.style.maxHeight = Math.max(120, Math.round(board.offsetHeight * 0.7)) + 'px';
  }
  function update() {
    if (!box) return;
    const show = admin();
    btn.hidden = !show;
    if (!show) on = false;
    const text = on ? T('Hide bots’ cards') : T('See bots’ cards');
    label.textContent = text;
    btn.title = text;
    btn.setAttribute('aria-pressed', String(on));
    box.hidden = !on;
    clearInterval(timer); timer = 0;
    if (!on) { list.replaceChildren(); sig = ''; return; }
    const all = hands();
    sig = signature(all);
    draw(all);
    place();
    // The view follows the game while it is open: a bot that plays or draws is shown at once.
    timer = setInterval(tick, 500);
  }
  // A new game starts with the bots' cards hidden.
  function reset() { on = false; update(); }
  window.CUAdminPeek = { mount, update, reset, get on() { return on; } };
})();

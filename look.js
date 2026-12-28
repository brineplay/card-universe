/* Card Universe 7.13 — small helpers for the new look (look.css).
   - Card games page and UNO: "Play with friends" right under "Start match", for the game you picked. It opens the
     party page with that game chosen (online room, nearby or one device), so you never go back to Home for it. */
(() => {
  'use strict';
  const PAGE = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  const ru = () => (document.documentElement.lang || '').startsWith('ru');
  const PARTY = new Set(['durak-throw', 'durak-transfer', 'classic', 'mercy', 'flip', 'wild', 'attack', 'flex', 'go', 'junior', 'party', 'teams', 'chaos', 'eights', 'fish', 'war', 'ochko', 'blackjack', 'nine', 'akulina']);
  let last = null;
  document.addEventListener('click', (e) => { const t = e.target.closest?.('.tile[data-game],.tile[data-mode]'); if (t) last = t; }, true);
  function chosen() {
    // UNO marks the picked edition with .selected; the Card games page outlines the picked game.
    const t = document.querySelector('.tile.selected[data-game],.tile.selected[data-mode]') || last || document.querySelector('.tile[data-game][style*="outline"]');
    if (!t) return null;
    let id = t.dataset.game || t.dataset.mode;
    if (id === 'durak') id = document.getElementById('variant')?.value === 'transfer' ? 'durak-transfer' : 'durak-throw';
    return PARTY.has(id) ? id : null;
  }
  function friendsButton() {
    if (PAGE !== 'library.html' && PAGE !== 'uno.html') return;
    const start = document.getElementById('start');
    if (!start || document.getElementById('cuFriendsStart')) return;
    const a = document.createElement('a');
    a.id = 'cuFriendsStart';
    a.className = 'cu-friends-start';
    a.href = 'party.html';
    a.setAttribute('data-no-translate', '');
    const label = () => { a.innerHTML = '<span aria-hidden="true">👥</span> ' + (ru() ? 'Играть с друзьями' : 'Play with friends'); };
    const sync = () => { const id = chosen(); a.hidden = !id; a.href = id ? 'party.html?game=' + encodeURIComponent(id) : 'party.html'; };
    label(); sync();
    start.after(a);
    a.addEventListener('pointerdown', sync);
    a.addEventListener('focus', sync);
    document.addEventListener('click', () => setTimeout(sync, 0), true);
    document.getElementById('variant')?.addEventListener('change', sync);
    new MutationObserver(label).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  }
  // Party page: the room code (digits only) is shown spaced out like a code; a label like "Play with bots" is not.
  function roomCode() {
    const e = document.getElementById('roomCode');
    if (!e) return;
    const mark = () => e.classList.toggle('cu-code-digits', /^\d{4,}$/.test((e.textContent || '').trim()));
    mark();
    new MutationObserver(mark).observe(e, { childList: true, characterData: true, subtree: true });
  }
  function start() { friendsButton(); roomCode(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();

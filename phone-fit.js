// Card Universe 7.12.2 — every screen where you play is one phone screen.
// On a phone held upright, while you play (a daily puzzle, a lesson or practice hand with Coach Max, a card trick,
// poker, solitaire, a replay or Coach Max's review of a match, an arena match) that screen fills the phone and the
// page itself never scrolls: the rest of the page steps aside (the bottom bar too; each of these screens has its own
// back button) and, when the screen holds more than fits, everything on it is drawn a little smaller so it all stays
// in view. Only when it would get too small to read (a long text) does the screen scroll inside itself.
// The Card games page, UNO and the party table have their own layout for this (phone-compact.css, hand-layout.js).
// Each page lists the parts of it that are a "play screen"; the first one that is showing is fitted.
(() => {
  'use strict';
  const PAGE = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  const SCREENS = {
    'puzzles.html': ['#pzPlay'],
    'tutorial.html': ['#practiceArea', '#lessonArea', '#drillArea', '#pathPlay'],
    'magic.html': ['main:has(.mg-runner)'],
    'poker.html': ['#pkGame'],
    'solitaire.html': ['main'],
    'replay.html': ['#rpViewer'],
    'review.html': ['#crvRoot:has(.crv-table)'],
    'arena.html': ['#arMatch'],
  }[PAGE];
  if (!SCREENS || !window.matchMedia) return;
  const MIN = 0.62;
  const phone = () => matchMedia('(max-width:700px) and (orientation:portrait)').matches;
  const KEEP = new Set(['SCRIPT', 'STYLE', 'LINK', 'META', 'DIALOG', 'TEMPLATE', 'NOSCRIPT']);
  let root = null, off = [], raf = 0, back = null;
  // A screen with no way out of its own gets a small ← that does what the page's own back link does.
  const OWN_BACK = '.cu-back,.club-back,[id$="Back"],[id$="back"],[id^="exit"],[id^="close"],[id$="Close"],[id$="Leave"],[id$="leave"],[id$="Lobby"],.lp-close,[aria-label="Close"]';
  const PAGE_BACK = 'a.cu-back,a.club-back,header a[href],#back';

  function release() {
    off.forEach((e) => e.classList.remove('cu-fit-off'));
    off = [];
    if (root) { root.classList.remove('cu-fit-root', 'cu-fit-scroll', 'cu-fit-hasback'); root.style.removeProperty('--cu-fit-zoom'); }
    if (back) back.classList.remove('on');
    root = null;
    document.documentElement.classList.remove('cu-fit-on');
  }
  function showing(e) { return !!e && !e.closest('[hidden]') && e.getClientRects().length > 0; }
  function pick() {
    for (const s of SCREENS) {
      let e = null;
      try { e = document.querySelector(s); } catch (_) { e = null; }
      if (showing(e)) return e;
    }
    return null;
  }
  // Everything beside the screen (and beside each of its parents) steps aside; floating things (toasts, dialogs,
  // the snow) stay as they are.
  function apply(e) {
    root = e;
    document.documentElement.classList.add('cu-fit-on');
    for (let x = e; x && x.parentElement && x !== document.body; x = x.parentElement) {
      for (const s of x.parentElement.children) {
        if (s === x || KEEP.has(s.tagName) || s.classList.contains('cu-fit-off')) continue;
        const pos = getComputedStyle(s).position;
        if (pos === 'fixed' && !s.classList.contains('cu-bottom-nav')) continue;
        s.classList.add('cu-fit-off'); off.push(s);
      }
    }
    e.classList.add('cu-fit-root');
    const own = [...e.querySelectorAll(OWN_BACK)].some((b) => b.getClientRects().length);
    const page = own ? null : document.querySelector(PAGE_BACK);
    if (page && back) { back.classList.add('on'); back.onclick = () => page.click(); back.title = (page.textContent || '').trim() || 'Back'; e.classList.add('cu-fit-hasback'); }
    fit();
  }
  // The screen is drawn smaller until all of it fits (each pass measures again: smaller text wraps less).
  function fit() {
    if (!root) return;
    root.classList.remove('cu-fit-scroll');
    root.style.setProperty('--cu-fit-zoom', '1');
    let z = 1;
    for (let i = 0; i < 5; i++) {
      const room = root.clientHeight, need = root.scrollHeight;
      if (!room || need <= room + 1) break;
      const next = Math.max(MIN, Math.min(z - 0.01, (z * room) / need));
      if (next >= z) break;
      z = next;
      root.style.setProperty('--cu-fit-zoom', z.toFixed(3));
      if (z <= MIN) break;
    }
    if (root.scrollHeight > root.clientHeight + 1) root.classList.add('cu-fit-scroll');
  }
  function update() {
    raf = 0;
    const was = root;
    release();
    if (!phone()) return;
    const e = pick();
    if (!e) return;
    apply(e);
    if (e !== was) { try { window.scrollTo(0, 0); } catch (_) {} }
  }
  const soon = () => { if (!raf) raf = requestAnimationFrame(update); };
  function start() {
    back = document.createElement('button');
    back.type = 'button'; back.className = 'cu-fit-back'; back.setAttribute('aria-label', 'Back');
    back.innerHTML = '<span aria-hidden="true">←</span>';
    document.body.append(back);
    if (typeof MutationObserver === 'function') new MutationObserver((list) => { if (list.some((m) => m.target !== back && !(m.type === 'childList' && [...m.addedNodes, ...m.removedNodes].every((n) => n === back)))) soon(); }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
    window.addEventListener('resize', soon);
    window.addEventListener('orientationchange', soon);
    soon();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.CUPhoneFit = { refresh: soon };
})();

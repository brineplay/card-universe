// Card Universe 7.12.2 (7.12.4) — every screen where you play is one phone screen.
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
  const MIN = 0.62, MIN_SHORT = 0.5;
  // A phone held sideways has little height: its screen may shrink further before it scrolls.
  const floor = () => (innerHeight < 500 ? MIN_SHORT : MIN);
  // 7.13: every device, not only phones held upright (an iPad, a phone held sideways, a computer).
  const phone = () => true;
  const KEEP = new Set(['SCRIPT', 'STYLE', 'LINK', 'META', 'DIALOG', 'TEMPLATE', 'NOSCRIPT']);
  let root = null, off = [], raf = 0, back = null;
  // A screen with no way out of its own gets a small ← that does what the page's own back link does.
  // 7.12.4: only real ways out count. Coach Max's "Rules & examples" (#exitPractice) is not one: it opens the lesson
  // inside the same page, which itself had no way out, so the guided match and the lesson trapped you.
  const OWN_BACK = '.cu-back,.club-back,[id$="Back"],[id$="back"],[id^="close"],[id$="Close"],[id$="Leave"],[id$="leave"],[id$="Lobby"],#pkPause,.lp-close,[aria-label="Close"]';
  // Where the ← goes. On the Coach Max page it goes back to the lessons (the path and the list of games), where the
  // page's own "← Game library" link is; elsewhere it does what the page's own back link does.
  const PAGE_BACK = { 'tutorial.html': '#catalogBtn' }[PAGE] || 'a.cu-back,a.club-back,header a[href],#back';

  function release() {
    off.forEach((e) => e.classList.remove('cu-fit-off'));
    off = [];
    if (root) { root.classList.remove('cu-fit-root', 'cu-fit-scroll', 'cu-fit-hasback'); root.style.removeProperty('--cu-fit-zoom'); root.style.removeProperty('padding-bottom'); }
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
        // The ← itself is one of the body's children: it must never step aside (7.12.2 hid it, so it never showed).
        if (s === x || s === back || KEEP.has(s.tagName) || s.classList.contains('cu-fit-off')) continue;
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
  // A bar fixed to the bottom of the phone inside the screen (the lesson's Check / Continue bar with Max's answer)
  // covers the end of the screen. Keep that much room free at the bottom, so nothing is hidden under it and, when the
  // screen scrolls, its last part can still be scrolled up above the bar. Measured in the screen's own (zoomed) units.
  function reserve() {
    root.style.removeProperty('padding-bottom');
    const vh = window.innerHeight, vw = window.innerWidth;
    const box = root.getBoundingClientRect(), scale = root.clientHeight ? box.height / root.clientHeight : 1;
    let bar = 0;
    for (const x of root.querySelectorAll('*')) {
      const r = x.getBoundingClientRect();
      if (r.width < vw * 0.5 || r.bottom < vh - 6 || r.bottom > vh + 6 || r.top < vh * 0.35 || getComputedStyle(x).position !== 'fixed') continue;
      bar = Math.max(bar, vh - r.top);
    }
    if (bar > 0 && scale > 0) root.style.setProperty('padding-bottom', Math.ceil(bar / scale + 8) + 'px', 'important');
  }
  // The screen is drawn smaller until all of it fits (each pass measures again: smaller text wraps less).
  function fit() {
    if (!root) return;
    root.classList.remove('cu-fit-scroll');
    root.style.setProperty('--cu-fit-zoom', '1');
    reserve();
    let z = 1;
    for (let i = 0; i < 5; i++) {
      const room = root.clientHeight, need = root.scrollHeight;
      if (!room || need <= room + 1) break;
      const next = Math.max(floor(), Math.min(z - 0.01, (z * room) / need));
      if (next >= z) break;
      z = next;
      root.style.setProperty('--cu-fit-zoom', z.toFixed(3));
      reserve();
      if (z <= floor()) break;
    }
    if (z === 1) grow();
    if (root.scrollHeight > root.clientHeight + 1) root.classList.add('cu-fit-scroll');
  }
  // 7.13: on an iPad or a computer a screen with room to spare is drawn bigger (up to about 1.4×), so its cards and
  // text are not small in the middle of a big empty screen. A phone keeps its size.
  const growMax = () => Math.max(1, Math.min(1.45, window.innerWidth / 600, window.innerHeight / 760));
  function natural() {
    const r = root.getBoundingClientRect(), scale = root.clientHeight ? r.height / root.clientHeight : 1;
    let bottom = r.top;
    for (const c of root.children) { if (!c.getClientRects().length || getComputedStyle(c).position === 'fixed') continue; bottom = Math.max(bottom, c.getBoundingClientRect().bottom); }
    return (bottom - r.top) / (scale || 1) + parseFloat(getComputedStyle(root).paddingBottom || 0);
  }
  function grow() {
    const max = growMax();
    if (max <= 1.02) return;
    let z = Math.min(max, root.clientHeight / Math.max(1, natural()));
    if (z <= 1.03) return;
    for (let i = 0; i < 4; i++) {
      root.style.setProperty('--cu-fit-zoom', z.toFixed(3));
      reserve();
      if (root.scrollHeight <= root.clientHeight + 1) return;
      z = Math.max(1, z * 0.94);
      if (z <= 1.03) { root.style.setProperty('--cu-fit-zoom', '1'); reserve(); return; }
    }
  }
  function update() {
    raf = 0;
    const was = root, top = root ? root.scrollTop : 0;
    release();
    if (!phone()) return;
    const e = pick();
    if (!e) return;
    apply(e);
    // The same screen measured again (a card played, Max's answer shown) keeps where you had scrolled it to.
    if (e === was) { if (top) e.scrollTop = top; } else { try { window.scrollTo(0, 0); } catch (_) {} }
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

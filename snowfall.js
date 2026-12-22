// 7.9.5 Winter Festival snow on every page (22 Dec 2026 – 7 Jan 2027, by the device's own date).
// Stand-alone, so it also runs on pages without the economy (the tutorial, the offline page) and works
// without internet. The snow never takes a tap (pointer-events:none) and sits under the bottom bar and the
// menu. On game tables it is lighter, so cards stay easy to read.
//   - Falling snow while animations are on. When the device or Settings → Animations asks for reduced motion,
//     the flakes stay still instead of disappearing, so the festive look remains without movement.
//   - Switch: localStorage 'cu-holiday-snow' = 'off' (the switch on the festival page). window.CUSnow.refresh().
// No CSS variables inside @keyframes: older iPhone Safari ignored them and the flakes never moved into view.
(() => {
  'use strict';
  if (window.CUSnow) return;
  const START = '2026-12-22', END = '2027-01-07', PREF = 'cu-holiday-snow', ID = 'cuHolidaySnow';
  const GAMES = ['uno.html', 'poker.html', 'solitaire.html', 'party.html', 'tutorial.html', 'replay.html', 'puzzles.html', 'magic.html', 'review.html'];
  const page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  const game = GAMES.includes(page);
  const pad = (n) => String(n).padStart(2, '0');
  const today = () => {
    let t = Date.now();
    try { const e = window.CUEconomy && window.CUEconomy.now && Number(window.CUEconomy.now()); if (Number.isFinite(e) && e > 0) t = e; } catch (_) {}
    const d = new Date(t);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  };
  const active = () => { const t = today(); return t >= START && t <= END; };
  const on = () => { try { return localStorage.getItem(PREF) !== 'off'; } catch (_) { return true; } };
  const still = () => {
    const m = document.documentElement.dataset.cardMotion;
    if (m) return m === 'reduced';
    try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; }
  };
  const f1 = (n) => Math.round(n * 10) / 10;
  function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  const CSS = '.cu-holiday-snow{position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:60;contain:strict}'
    + '.cu-holiday-snow i{position:absolute;top:-24px;display:block;pointer-events:none;-webkit-transform:translate3d(0,0,0);transform:translate3d(0,0,0);-webkit-animation-timing-function:linear;animation-timing-function:linear;-webkit-animation-iteration-count:infinite;animation-iteration-count:infinite;will-change:transform}'
    + '.cu-holiday-snow i.d{border-radius:50%;background:radial-gradient(circle at 40% 40%,#fff 0,#fff 50%,rgba(255,255,255,.35) 72%,rgba(255,255,255,0) 74%);box-shadow:0 0 6px rgba(255,255,255,.55)}'
    + '.cu-holiday-snow i.f svg{display:block;width:100%;height:100%;filter:drop-shadow(0 0 3px rgba(255,255,255,.6))}'
    + '.cu-holiday-snow.still i{-webkit-animation:none!important;animation:none!important}'
    + [-36, -14, 14, 36].map((x, k) => `@-webkit-keyframes cuSnow${k}{0%{-webkit-transform:translate3d(0,0,0) rotate(0)}50%{-webkit-transform:translate3d(${x / 2}px,55vh,0) rotate(90deg)}100%{-webkit-transform:translate3d(${x}px,110vh,0) rotate(180deg)}}@keyframes cuSnow${k}{0%{transform:translate3d(0,0,0) rotate(0)}50%{transform:translate3d(${x / 2}px,55vh,0) rotate(90deg)}100%{transform:translate3d(${x}px,110vh,0) rotate(180deg)}}`).join('');
  const ARM = '<path d="M0-10V10M0-6l-3-3M0-6l3-3M0 6l-3 3M0 6l3 3"/>';
  const FLAKE = '<svg viewBox="-12 -12 24 24" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round">' + ARM + '<g transform="rotate(60)">' + ARM + '</g><g transform="rotate(120)">' + ARM + '</g></svg>';

  function style() {
    if (document.getElementById('cuSnowStyle')) return;
    const s = document.createElement('style');
    s.id = 'cuSnowStyle'; s.textContent = CSS;
    (document.head || document.documentElement).append(s);
  }
  function build(box) {
    const r = rng(77), n = game ? 16 : 34, calm = still();
    let html = '';
    for (let i = 0; i < n; i++) {
      const flake = r() < 0.32, size = flake ? 11 + r() * 8 : 4 + r() * 5;
      const dur = (game ? 14 : 10) + r() * 12, delay = -r() * dur, left = r() * 100, k = Math.floor(r() * 4);
      const op = (game ? 0.45 : 0.6) + r() * (game ? 0.25 : 0.35);
      const pos = calm ? `top:${f1(4 + r() * 88)}%;` : '';
      html += `<i class="${flake ? 'f' : 'd'}" style="${pos}left:${f1(left)}%;width:${f1(size)}px;height:${f1(size)}px;opacity:${f1(op)};-webkit-animation-name:cuSnow${k};animation-name:cuSnow${k};-webkit-animation-duration:${f1(dur)}s;animation-duration:${f1(dur)}s;-webkit-animation-delay:${f1(delay)}s;animation-delay:${f1(delay)}s">${flake ? FLAKE : ''}</i>`;
    }
    box.className = 'cu-holiday-snow' + (calm ? ' still' : '') + (game ? ' game' : '');
    box.dataset.still = calm ? '1' : '0';
    box.innerHTML = html;
  }
  function refresh() {
    const old = document.getElementById(ID);
    if (!active() || !on()) { if (old) old.remove(); return; }
    if (!document.body) return;
    style();
    if (old) { if (old.dataset.still !== (still() ? '1' : '0')) build(old); return; }
    const box = document.createElement('div');
    box.id = ID; box.setAttribute('aria-hidden', 'true');
    build(box);
    document.body.append(box);
  }

  window.CUSnow = { refresh, active, on, still };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refresh, { once: true });
  else refresh();
  // Settings → Animations, the festival switch in another tab, and midnight on 7/8 January.
  try { new MutationObserver(refresh).observe(document.documentElement, { attributes: true, attributeFilter: ['data-card-motion'] }); } catch (_) {}
  window.addEventListener('storage', (e) => { if (!e.key || e.key === PREF || e.key === 'card-motion-mode') refresh(); });
  window.addEventListener('pageshow', refresh);
  setInterval(refresh, 60000);
})();

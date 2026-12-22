/* Card Universe 7.5.2: Settings → Without internet → "Keep everything on this device".
   The game already works without internet (sw.js keeps every page, the icons and the deck you play with). Card
   designs you haven't seen yet and other languages are kept only once they have shown. This row asks the
   service worker to keep all of them at once ('cu-keep-all' in sw.js), about 38 MB, and shows how far it got. */
(function () {
  'use strict';
  const T = (en) => (window.CardLocales && window.CardLocales.t ? window.CardLocales.t(en) : en);
  const sw = () => ('serviceWorker' in navigator && window.isSecureContext ? navigator.serviceWorker : null);
  function mount() {
    const help = [...document.querySelectorAll('.cu-settings-group h2')].find((h) => h.textContent.trim() === T('Help') || h.textContent.trim() === 'Help');
    const before = help ? help.closest('section') : null;
    if (!before || document.getElementById('cuOfflineGroup')) return;
    const sec = document.createElement('section');
    sec.id = 'cuOfflineGroup';
    sec.className = 'cu-settings-group';
    sec.setAttribute('aria-labelledby', 'cuOfflineTitle');
    sec.innerHTML = '<h2 id="cuOfflineTitle"></h2><div class="cu-setting-row"><span class="cu-setting-icon">📴</span><div class="cu-setting-copy"><strong></strong><small id="cuOfflineState" role="status"></small></div><button id="cuOfflineKeep" type="button"></button></div>';
    sec.querySelector('h2').textContent = T('Without internet');
    sec.querySelector('strong').textContent = T('Keep everything on this device');
    const state = sec.querySelector('#cuOfflineState'), btn = sec.querySelector('#cuOfflineKeep');
    state.textContent = T('Every card design and every language, so nothing is missing without internet (about 38 MB).');
    btn.textContent = T('Keep');
    before.before(sec);
    const w = sw();
    if (!w) { btn.disabled = true; state.textContent = T('Not available in this browser.'); return; }
    w.addEventListener('message', (e) => {
      const d = e.data;
      if (!d || d.type !== 'cu-keep-all-progress') return;
      const pct = d.total ? Math.floor((d.done / d.total) * 100) : 0;
      if (d.busy) { btn.disabled = true; state.textContent = T('Saving on this device…') + ' ' + pct + '%'; }
      else if (d.done >= d.total) { btn.disabled = false; btn.dataset.done = '1'; btn.setAttribute('aria-disabled', 'true'); btn.textContent = '✓'; btn.style.color = '#8be0a4'; btn.setAttribute('aria-label', T('Everything is kept on this device. The whole game works without internet.')); state.textContent = T('Everything is kept on this device. The whole game works without internet.'); }
      else if (d.done > 0 && btn.dataset.asked) { btn.disabled = false; state.textContent = T('Some files could not be saved. Connect to the internet and try again.') + ' ' + pct + '%'; }
    });
    const ask = (type) => w.ready.then((r) => { if (r.active) r.active.postMessage({ type }); }).catch(() => {});
    btn.addEventListener('click', () => {
      if (btn.dataset.done) return;
      if (navigator.onLine === false) { state.textContent = T('Connect to the internet to save everything on this device.'); return; }
      btn.dataset.asked = '1'; btn.disabled = true; state.textContent = T('Saving on this device…');
      ask('cu-keep-all');
    });
    ask('cu-keep-all-status');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();

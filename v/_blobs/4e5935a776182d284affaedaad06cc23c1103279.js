// Card Universe 7.3 — Arena additions kept out of arena.js (arena.js only calls
// window.CUSocialArena.draw(match) after drawing a match):
//  • at the end of a casual, ranked or friend match: Rematch (both players press
//    within 60 seconds; the new match opens by itself) and Watch replay;
//  • a "Reconnecting…" banner while the realtime stream is down. The server
//    keeps the seat for the whole turn timer, and every view re-reads on reconnect.
(() => {
  'use strict';
  if (window.CUSocialArena) return;
  const doc = document;
  const t = s => (window.CardLocales?.t ? window.CardLocales.t(s) : s);
  const fmt = (s, ...a) => t(s).replace(/\{(\d)\}/g, (_, i) => a[i]);
  let sdk = null, last = null, busy = false, tick = 0, note = '';
  const now = () => sdk?.api?.now?.() ?? Date.now();
  (async () => { try { sdk = await window.CUCloud?.connection; } catch (_) {} if (sdk) watchLink(); })();
  window.addEventListener('cu-auth-connection', async () => { if (sdk) return; try { sdk = await window.CUCloud?.connection; } catch (_) {} if (sdk) watchLink(); });

  function el(tag, cls, text) { const e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = t(text); return e; }
  function box() {
    let b = doc.getElementById('arSocialResult');
    const res = doc.getElementById('arResult');
    if (!b && res) { b = el('div', 'ar-social-result'); b.id = 'arSocialResult'; res.insertBefore(b, doc.getElementById('arResultBack')); }
    return b;
  }
  let shown = '';
  async function rematch(id, accept) {
    if (busy || !sdk) return;
    busy = true; note = ''; draw(last);
    try {
      const r = await sdk.api.call('POST', '/v1/social', { op: 'rematch', data: accept === false ? { id, accept: false } : { id } });
      note = r?.matched ? 'Rematch starting…' : '';
    } catch (e) { note = e?.message || 'Something went wrong. Try again.'; }
    busy = false; draw(last);
  }
  // Called by arena.js after every redraw of the player's match.
  function draw(m) {
    last = m;
    clearTimeout(tick);
    const b = box();
    if (!b) return;
    b.replaceChildren();
    if (!m || !m.finished || !m.id) return;
    const r = m.rematch, left = r ? r.until - now() : 0;
    if (r && !r.next && !r.declined && left > 0) {
      const secs = Math.ceil(left / 1000), clock = Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0');
      const row = el('div', 'ar-rematch' + (r.theirs && !r.mine ? ' ar-rematch-hot' : ''));
      if (r.mine) {
        row.append(el('span', 'ar-rematch-text', fmt('Waiting for your opponent… {0}', clock)));
        const c = el('button', 'ar-rematch-no', 'Cancel'); c.type = 'button'; c.disabled = busy; c.onclick = () => rematch(m.id, false); row.append(c);
      } else {
        if (r.theirs) row.append(el('span', 'ar-rematch-text', fmt('Your opponent wants a rematch! {0}', clock)));
        const y = el('button', 'ar-primary ar-rematch-yes', r.theirs ? 'Accept rematch' : 'Rematch'); y.type = 'button'; y.disabled = busy;
        y.onclick = () => rematch(m.id, true);
        if (!r.theirs) y.append(el('small', '', ' · ' + clock));
        row.append(y);
        if (r.theirs) { const n = el('button', 'ar-rematch-no', 'Decline'); n.type = 'button'; n.disabled = busy; n.onclick = () => rematch(m.id, false); row.append(n); }
      }
      b.append(row);
      // The first time the opponent's offer shows, bring it into view (the result sits below the hand on phones).
      if (r.theirs && !r.mine && shown !== m.id) { shown = m.id; requestAnimationFrame(() => row.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })); }
      tick = setTimeout(() => draw(last), 1000 - (left % 1000) + 20);
    } else if (r?.next) b.append(el('p', 'ar-muted', 'Rematch starting…'));
    else if (r?.declined) b.append(el('p', 'ar-muted', 'No rematch this time.'));
    if (note) b.append(el('p', 'ar-muted', note));
    const a = el('a', 'ar-btn ar-replay-link', '🎬 Watch replay');
    a.href = 'replay.html?id=' + encodeURIComponent(m.id);
    b.append(a);
  }

  // ---- reconnecting banner ------------------------------------------------------------------
  let banner = null, showTimer = 0, down = false;
  function bannerEl() {
    if (!banner) { banner = el('div', 'cu-reconnect'); banner.setAttribute('role', 'status'); banner.setAttribute('aria-live', 'polite'); doc.body.append(banner); }
    return banner;
  }
  function lost() {
    if (down) return;
    down = true;
    clearTimeout(showTimer);
    // A short blip (a topic switch, a token refresh) shows nothing.
    showTimer = setTimeout(() => {
      if (!down) return;
      const b = bannerEl();
      b.classList.remove('ok');
      b.textContent = navigator.onLine === false ? t('You’re offline. Reconnecting when the internet is back — your seat is kept for the turn timer.') : t('Reconnecting… Your seat is kept for the turn timer.');
      b.classList.add('on');
    }, navigator.onLine === false ? 300 : 1800);
  }
  function back() {
    if (!down) return;
    down = false;
    clearTimeout(showTimer);
    if (!banner?.classList.contains('on')) return;
    banner.classList.add('ok');
    banner.textContent = t('Back online');
    showTimer = setTimeout(() => banner.classList.remove('on', 'ok'), 1600);
  }
  function watchLink() {
    sdk.api.events.subscribe(ev => { if (ev.t === 'offline') lost(); else if (ev.t === 'resync') back(); });
  }
  window.addEventListener('offline', lost);
  window.CUSocialArena = { draw };
})();

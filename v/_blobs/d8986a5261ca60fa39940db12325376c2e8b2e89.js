// Card Universe 7.4: two short notes on Home.
//
// 1. "New in this version": once after an update, the latest release's title
//    and up to three highlights (whats-new-latest.js), with a link to the full
//    What's new page. New players never see it (they get the app tour); the
//    version they started on counts as seen. Remembered on the device only
//    (cu-whats-new-seen): it is about this device's app, not the account.
// 2. "The team replied": when a report the player sent from Help & feedback has
//    an unread reply. Checked at most every 30 minutes, and only on devices
//    that have sent a report (cu-support-unread), so Home adds no server load
//    for everyone else.
// Never on top of the app tour or the notifications prompt.
(() => {
  'use strict';
  const SEEN = 'cu-whats-new-seen', UNREAD = 'cu-support-unread', DEVICE = 'cu-support-device', TOUR = 'cu-app-tour-v1';
  const CHECK_EVERY = 30 * 60 * 1000;
  const doc = document, root = doc.documentElement;
  const t = s => (window.CardLocales && window.CardLocales.t ? window.CardLocales.t(s) : s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const get = k => { try { return localStorage.getItem(k); } catch (_) { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };
  const vkey = v => String(v || '0').split('.').map(Number).concat([0, 0, 0]).slice(0, 3);
  const newer = (a, b) => { const x = vkey(a), y = vkey(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
  const latest = window.CU_UPDATE_LATEST;

  function busy() {
    return /[?&]tour=1\b/.test(location.search) || root.classList.contains('cu-tour-open') || doc.querySelector('.cu-tour, .cu-notify-ask, .cu-help-note');
  }

  const STYLE = `.cu-help-note{position:fixed;z-index:60;left:max(12px,env(safe-area-inset-left));right:max(12px,env(safe-area-inset-right));bottom:calc(env(safe-area-inset-bottom) + 86px);max-width:460px;margin:0 auto;box-sizing:border-box;padding:15px 15px 13px;border-radius:18px;
background:linear-gradient(160deg,var(--ui-surface-2,#22352a),var(--ui-surface,#192b22));border:1px solid var(--ui-accent-line,#e5c58288);color:var(--ui-text,#f6efdf);box-shadow:0 18px 44px #000a;animation:cuHelpIn .22s ease-out}
.cu-help-note h2{margin:0 34px 6px 0;font-size:16px;line-height:1.3;color:var(--ui-text,#f6efdf);letter-spacing:0;text-transform:none}
.cu-help-note .k{display:block;font-size:11.5px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--ui-accent,#e5c582);margin-bottom:4px}
.cu-help-note ul{margin:6px 0 4px;padding-left:18px}.cu-help-note li,.cu-help-note p{font-size:13.5px;line-height:1.45;color:var(--ui-muted,#c9d6c9);margin:3px 0}
.cu-help-note .a{display:flex;gap:8px;margin-top:10px}.cu-help-note .a>*{flex:1;min-height:44px;border-radius:12px;display:inline-flex;align-items:center;justify-content:center;font-weight:750;font-size:14px;text-decoration:none;box-sizing:border-box}
.cu-help-note .go{background:var(--ui-accent,#e5c582);color:var(--ui-accent-ink,#1b1405)!important;border:1px solid var(--ui-accent,#e5c582)}
.cu-help-note .x{position:absolute;top:8px;right:8px;width:40px;height:40px;min-height:0;border-radius:50%;padding:0;font-size:20px;line-height:1;background:transparent;border:0;color:var(--ui-muted,#c9d6c9)}
@media (min-width:900px){.cu-help-note{left:auto;right:24px;bottom:24px}}
@keyframes cuHelpIn{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.cu-help-note{animation:none}}html[data-card-motion=reduced] .cu-help-note{animation:none}`;

  function note({ kind, label, title, items, text, href, go, onClose }) {
    if (!doc.getElementById('cuHelpNoteCss')) { const s = doc.createElement('style'); s.id = 'cuHelpNoteCss'; s.textContent = STYLE; doc.head.append(s); }
    const box = doc.createElement('section');
    box.className = 'cu-help-note'; box.dataset.kind = kind;
    box.setAttribute('role', 'region'); box.setAttribute('aria-labelledby', 'cuHelpNoteTitle');
    box.innerHTML = `<span class="k">${esc(t(label))}</span><h2 id="cuHelpNoteTitle"${kind === 'update' ? ' data-no-translate lang="en"' : ''}>${esc(title)}</h2>`
      + (items && items.length ? `<ul data-no-translate lang="en">${items.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '')
      + (text ? `<p>${esc(t(text))}</p>` : '')
      + `<div class="a"><a class="go" href="${esc(href)}">${esc(t(go))}</a><button type="button" class="later">${esc(t(kind === 'update' ? 'Got it' : 'Later'))}</button></div>`
      + `<button type="button" class="x" aria-label="${esc(t('Close'))}">×</button>`;
    const close = () => { box.remove(); doc.removeEventListener('keydown', esc_); onClose && onClose(); };
    const esc_ = e => { if (e.key === 'Escape') close(); };
    box.querySelector('.later').addEventListener('click', close);
    box.querySelector('.x').addEventListener('click', close);
    box.querySelector('.go').addEventListener('click', () => onClose && onClose());
    doc.addEventListener('keydown', esc_);
    doc.body.append(box);
    return box;
  }

  // ---- 1. new in this version -----------------------------------------------------
  function updateNote() {
    if (!latest || !latest.v) return false;
    const seen = get(SEEN);
    if (!seen) {
      // No record yet: a player who already used the app before this version
      // (the tour was shown on this device) gets the note; a new player does not.
      if (!get(TOUR)) { set(SEEN, latest.v); return false; }
    } else if (!newer(latest.v, seen)) return false;
    if (busy()) return null; // try again in a moment
    set(SEEN, latest.v);
    note({
      kind: 'update', label: 'New in this version', title: 'Card Universe ' + latest.v + (latest.t ? ' · ' + latest.t : ''),
      items: (latest.h || []).slice(0, 3), href: 'whats-new.html#v' + latest.v, go: 'See what’s new',
    });
    return true;
  }

  // ---- 2. a reply from the team ------------------------------------------------------
  const cache = () => { try { return JSON.parse(get(UNREAD) || 'null') || {}; } catch (_) { return {}; } };
  function replyNote(n) {
    if (!n || busy()) return;
    const c = cache();
    if (c.shown === n && Date.now() - (c.shownAt || 0) < 24 * 3600 * 1000) return; // once a day for the same count
    set(UNREAD, JSON.stringify({ ...c, shown: n, shownAt: Date.now() }));
    note({ kind: 'reply', label: 'Help & feedback', title: t(n > 1 ? 'The team replied to your reports' : 'The team replied to your report'),
      text: 'Open My reports to read it.', href: 'support.html#mine', go: 'Read' });
  }
  async function checkReplies() {
    const c = cache();
    if (!c.has || !(window.CARD_UNIVERSE_API && window.CARD_UNIVERSE_API.url) || !navigator.onLine) return;
    if (Date.now() - (c.at || 0) < CHECK_EVERY) { replyNote(c.n || 0); return; }
    let sdk = null;
    try { sdk = await window.CUCloud?.connection; } catch (_) { sdk = null; }
    if (!sdk || !sdk.api || !sdk.api.send) return;
    const key = get(DEVICE);
    if (!window.CUCloud?.user && !/^[0-9a-f]{64}$/.test(key || '')) return;
    try {
      const r = await sdk.api.send('POST', '/v1/support/unread', { device: /^[0-9a-f]{64}$/.test(key || '') ? key : undefined });
      const n = Number(r && r.unread) || 0;
      set(UNREAD, JSON.stringify({ ...cache(), n, at: Date.now() }));
      replyNote(n);
    } catch (_) { /* offline or server busy: try on a later visit */ }
  }

  // ---- 3. reports written without internet (7.5.2, support.js outbox) --------------------
  const OUTBOX = 'cu-support-outbox-v1';
  let sending = false;
  async function sendOutbox() {
    let list; try { list = JSON.parse(get(OUTBOX) || '[]'); } catch (_) { list = []; }
    if (sending || !Array.isArray(list) || !list.length || !navigator.onLine || !(window.CARD_UNIVERSE_API && window.CARD_UNIVERSE_API.url)) return;
    sending = true;
    try {
      let sdk = null;
      try { sdk = await window.CUCloud?.connection; } catch (_) { sdk = null; }
      if (!sdk || !sdk.api || !sdk.api.send || window.CUCloud?.state?.kind === 'loading') return;
      for (const r of list.filter(x => x && typeof x.text === 'string')) {
        let now; try { now = JSON.parse(get(OUTBOX) || '[]'); } catch (_) { now = []; }
        set(OUTBOX, JSON.stringify(now.filter(x => x && x.at !== r.at)));
        let key = get(DEVICE);
        if (!window.CUCloud?.user && !/^[0-9a-f]{64}$/.test(key || '')) { key = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join(''); set(DEVICE, key); }
        try {
          await sdk.api.send('POST', '/v1/support/reports', { kind: r.kind, category: r.category, text: r.text, website: r.website || '', info: r.info, device: window.CUCloud?.user ? undefined : key });
          set(UNREAD, JSON.stringify({ ...cache(), has: true, at: Date.now() }));
        } catch (err) {
          if (!err || err.code === 'unavailable' || err.status === 429 || err.status >= 500) { let back; try { back = JSON.parse(get(OUTBOX) || '[]'); } catch (_) { back = []; } set(OUTBOX, JSON.stringify([r, ...back])); return; }
        }
      }
    } finally { sending = false; }
  }
  addEventListener('online', () => setTimeout(sendOutbox, 2000));
  window.addEventListener('cu-cloud-status', e => { if (e.detail && e.detail.kind !== 'loading') setTimeout(sendOutbox, 800); });

  function start() {
    setTimeout(sendOutbox, 3000);
    let tries = 0;
    const run = () => {
      const shown = updateNote();
      if (shown === null && ++tries < 8) { setTimeout(run, 4000); return; }
      if (!shown) checkReplies();
    };
    setTimeout(run, 1500);
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
  window.CUHelpNotes = { updateNote, checkReplies };
})();

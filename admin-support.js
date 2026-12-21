// Card Universe 7.4 — Help & feedback for administrators (admin.html).
// Like the club reports, the server decides who may see it (cu.admins via
// cu.is_admin()): the section appears for every listed administrator and stays
// hidden for everyone else after one GET (403).
// Reads GET /v1/support/admin?view=waiting|answered|closed,
// writes POST /v1/support/admin/<id> { action: reply|close|reopen|delete, text }.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const box = $('supportAdmin'), list = $('supportList'), note = $('supportNote');
  if (!box) return;
  const t = s => (window.CardLocales && window.CardLocales.t ? window.CardLocales.t(s) : s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const CATEGORY = { games: 'Games & bots', online: 'Online play, Arena & friends', account: 'Account & cloud save', shop: 'Coins, shop & rewards', coach: 'Coach Max & lessons', app: 'Screen, sound & settings', other: 'Something else' };
  const INFO = { app: 'App version', browser: 'Browser', os: 'System', device: 'Device', screen: 'Screen', page: 'Page', lang: 'Language', mode: 'Opened in' };
  let sdk = null, view = 'waiting', rows = null, busy = false, epoch = 0;
  const drafts = new Map(); // replies being typed survive redraws

  const style = document.createElement('style');
  style.textContent = `#supportAdmin .sa-seg{display:flex;gap:6px;margin:6px 0 10px}#supportAdmin .sa-seg button{flex:1;min-height:40px}#supportAdmin .sa-seg button[aria-pressed=true]{border-color:#f6d990;color:#f6d990}
#supportAdmin .sa-seg b{font-weight:800;margin-left:4px}
.sa-item{padding:12px 0;border-top:1px solid #9bb59b38}.sa-item:first-child{border-top:0}.sa-item>strong{overflow-wrap:anywhere}.sa-item small{display:block;color:#c0d1bf;margin-top:3px;line-height:1.4;overflow-wrap:anywhere}
.sa-thread{list-style:none;margin:8px 0 0;padding:0;display:grid;gap:6px}.sa-thread li{padding:8px 10px;border-radius:10px;background:#13261e;border-left:3px solid #9bb59b;white-space:pre-wrap;overflow-wrap:anywhere}
.sa-thread li.team{border-left-color:#e6cf92;background:#2a2716}.sa-thread li small{margin:0 0 3px}
.sa-reply{display:grid;gap:6px;margin-top:8px}.sa-reply textarea{width:100%;box-sizing:border-box;min-height:70px;border-radius:10px;padding:8px 10px;font:inherit;background:#0f1915;color:#f6efdf;border:1px solid #425a48}
.sa-acts{display:flex;flex-wrap:wrap;gap:6px}.sa-acts button{flex:1 1 auto;min-height:40px;font-size:13px}.sa-acts .sa-danger{border-color:#c46a5a;color:#ffb3a5}#supportAdmin button:disabled{opacity:.55}`;
  document.head.append(style);

  const when = ms => { try { return new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); } catch (_) { return ''; } };
  function draw() {
    box.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
    if (!rows) { list.innerHTML = `<p class="quiet">${esc(t('Loading…'))}</p>`; return; }
    if (!rows.length) { list.innerHTML = `<p class="quiet">${esc(view === 'waiting' ? t('Nothing waiting for a reply.') + ' 🎉' : view === 'answered' ? t('No answered reports waiting for the player.') : t('No closed reports yet.'))}</p>`; return; }
    list.innerHTML = rows.map(r => {
      const who = r.reporter.signedIn ? t('Signed-in player') + (r.reporter.tag ? ' #' + r.reporter.tag : '') : t('Guest');
      const meta = [t(r.kind === 'bug' ? '🐞 Bug report' : '💡 Feedback'), who, r.reporter.reports > 1 ? t('{0} reports from this player').replace('{0}', r.reporter.reports) : '', when(r.createdAt)].filter(Boolean).map(esc).join(' · ');
      const info = Object.entries(r.info || {}).map(([k, v]) => esc(t(INFO[k] || k)) + ': <span data-user-text>' + esc(v) + '</span>').join(' · ');
      const thread = r.messages.map(m => `<li class="${m.team ? 'team' : ''}"><small>${esc(t(m.team ? 'Team' : 'Player'))}${m.team && m.admin ? ' (' + esc(m.admin) + ')' : ''} · ${esc(when(m.at))}</small><span data-user-text>${esc(m.text)}</span></li>`).join('');
      const d = busy ? ' disabled' : '';
      const acts = r.status === 'open'
        ? `<form class="sa-reply" data-id="${r.id}"><textarea maxlength="2000" aria-label="${esc(t('Reply to the player'))}" placeholder="${esc(t('Write a reply…'))}"></textarea><div class="sa-acts"><button type="submit" class="club-gold" data-act="reply"${d}>${esc(t('Send reply'))}</button><button type="button" class="club-btn" data-act="close" data-id="${r.id}"${d}>${esc(t('✓ Close'))}</button><button type="button" class="club-btn sa-danger" data-act="delete" data-id="${r.id}"${d}>${esc(t('🗑️ Delete as spam'))}</button></div></form>`
        : `<div class="sa-acts" style="margin-top:8px"><button type="button" class="club-btn" data-act="reopen" data-id="${r.id}"${d}>${esc(t('↩ Reopen'))}</button><button type="button" class="club-btn sa-danger" data-act="delete" data-id="${r.id}"${d}>${esc(t('🗑️ Delete'))}</button></div>`;
      return `<article class="sa-item" id="sa-${r.id}"><strong>#${r.id} · ${esc(t(CATEGORY[r.category] || r.category))}</strong><small>${meta}</small>${info ? `<small>${info}</small>` : ''}<ol class="sa-thread">${thread}</ol>${acts}</article>`;
    }).join('');
    list.querySelectorAll('.sa-reply').forEach(f => { const v = drafts.get(f.dataset.id); if (v) f.querySelector('textarea').value = v; });
  }
  async function load() {
    const g = ++epoch;
    if (!sdk) return;
    rows = null; draw();
    try {
      const r = await sdk.api.call('GET', '/v1/support/admin?view=' + view);
      if (g !== epoch) return;
      box.hidden = false; rows = r.rows || [];
      $('supportWaiting').textContent = r.totals && r.totals.waiting ? String(r.totals.waiting) : '';
      $('supportAnswered').textContent = r.totals && r.totals.answered ? String(r.totals.answered) : '';
      draw();
    } catch (e) {
      if (g !== epoch) return;
      if (e.status === 403 || e.status === 401 || e.status === 404 || e.code === 'unauthenticated') { box.hidden = true; return; }
      box.hidden = false; rows = []; draw(); note.textContent = e.message || t('Could not load reports.');
    }
  }
  async function act(id, action, text) {
    if (busy) return;
    if (action === 'reply' && !(text || '').trim()) { note.textContent = t('Write a reply first.'); return; }
    if (action === 'delete' && !confirm(t('Delete this report and its messages for good?'))) return;
    busy = true; draw(); note.textContent = t('Saving…');
    try {
      await sdk.api.call('POST', '/v1/support/admin/' + id, { action, text: text || undefined });
      drafts.delete(String(id));
      note.textContent = '✓ ' + t(action === 'reply' ? 'Reply sent.' : action === 'close' ? 'Closed.' : action === 'reopen' ? 'Reopened.' : 'Deleted.');
    } catch (e) { note.textContent = e.message || t('Could not save. Try again.'); }
    busy = false; load();
  }
  box.addEventListener('click', e => {
    const v = e.target.closest('[data-view]');
    if (v) { view = v.dataset.view; note.textContent = ''; load(); return; }
    const b = e.target.closest('button[data-act]');
    if (!b || b.type === 'submit') return;
    const id = Number(b.dataset.id);
    // Closing an open report can carry a last message typed in its box.
    const text = b.dataset.act === 'close' ? b.closest('form')?.querySelector('textarea')?.value : '';
    act(id, b.dataset.act, text);
  });
  box.addEventListener('submit', e => {
    const f = e.target.closest('.sa-reply');
    if (!f) return;
    e.preventDefault();
    act(Number(f.dataset.id), 'reply', f.querySelector('textarea').value);
  });
  list.addEventListener('input', e => { const f = e.target.closest('.sa-reply'); if (f) drafts.set(f.dataset.id, e.target.value); });
  $('supportReload')?.addEventListener('click', () => { note.textContent = ''; load(); });

  let connected = false;
  async function connect() {
    if (connected) return;
    let s = null;
    try { s = await window.CUCloud?.connection; } catch (_) { s = null; }
    if (!s || connected) return;
    connected = true; sdk = s;
    sdk.A.onAuthStateChanged(sdk.auth, u => { if (u) load(); else { epoch++; box.hidden = true; } });
  }
  window.addEventListener('cu-auth-connection', connect);
  connect();
})();

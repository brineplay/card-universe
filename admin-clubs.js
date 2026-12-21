// Card Universe 7.0 — club reports for administrators (admin.html).
// Separate from admin.js on purpose: the server decides who may see it
// (cu.admins via cu.is_admin()), so the section appears for every listed
// administrator, and stays hidden for everyone else after one GET (403).
// Reads GET /v1/clubs/reports?status=open|closed, writes POST /v1/clubs/reports/<id>.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const box = $('clubReports'), list = $('clubReportsList'), note = $('clubReportsNote');
  if (!box) return;
  const t = s => (window.CardLocales && window.CardLocales.t ? window.CardLocales.t(s) : s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const user = s => `<span data-user-text>${esc(s)}</span>`;
  const REASON = { offensive: 'Offensive name or words', spam: 'Spam or advertising', cheating: 'Cheating', harassment: 'Bullying or harassment', other: 'Something else' };
  const KIND = { club: '🏰 Club', member: '👤 Member', message: '💬 Message', player: '🚩 Player' };
  const ACTION = { dismiss: 'Dismissed', clearDesc: 'Description cleared', rename: 'Renamed', removeMessage: 'Message removed', disband: 'Club closed', kick: 'Member removed' };
  let sdk = null, status = 'open', rows = null, busy = false, epoch = 0;

  const style = document.createElement('style');
  style.textContent = `#clubReports .cr-seg{display:flex;gap:6px;margin:6px 0 10px}#clubReports .cr-seg button{flex:1;min-height:40px}#clubReports .cr-seg button[aria-pressed=true]{border-color:#f6d990;color:#f6d990}
.cl-report{display:grid;grid-template-columns:44px minmax(0,1fr);gap:10px;padding:12px 0;border-top:1px solid #9bb59b38}.cl-report:first-child{border-top:0}
.cl-report .cr-emb{width:44px;height:50px}.cl-report strong{overflow-wrap:anywhere}.cl-report small{display:block;color:#c0d1bf;margin-top:3px;line-height:1.4;overflow-wrap:anywhere}
.cl-report blockquote{margin:8px 0 0;padding:8px 10px;border-left:3px solid #e6cf92;background:#13261e;border-radius:0 10px 10px 0;overflow-wrap:anywhere;white-space:pre-wrap}
.cl-report .cr-acts{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:6px}.cl-report .cr-acts button{flex:1 1 auto;min-height:40px;font-size:13px}
.cl-report .cr-acts .cr-danger{border-color:#c46a5a;color:#ffb3a5}.cl-report button:disabled{opacity:.55}`;
  document.head.append(style);

  const when = ms => { try { return new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); } catch (_) { return ''; } };
  function draw() {
    box.querySelectorAll('[data-status]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.status === status)));
    if (!rows) { list.innerHTML = `<p class="quiet">${esc(t('Loading…'))}</p>`; return; }
    if (!rows.length) { list.innerHTML = `<p class="quiet">${esc(status === 'open' ? t('No open reports.') + ' 🎉' : t('No closed reports yet.'))}</p>`; return; }
    list.innerHTML = rows.map(r => {
      const c = r.club, gone = !c || c.status !== 'active';
      const emb = c && window.CUClubEmblem ? `<span class="cr-emb">${window.CUClubEmblem.svg(c.emblem, c.colors, { size: 44 })}</span>` : '<span class="cr-emb"></span>';
      const head = `<strong>${esc(t(KIND[r.kind] || r.kind))} · ${c ? user(c.name) : esc(t(r.kind === 'player' ? 'Arena opponent' : 'Closed club'))}</strong>`;
      const meta = [t(REASON[r.reason] || r.reason), when(r.at), c ? t('{0} members').replace('{0}', c.count) : ''].filter(Boolean).map(esc).join(' · ');
      const target = r.target ? `<small>${esc(t('Player'))}: ${user(r.target.name)} <span class="quiet">#${esc(r.target.tag)}</span></small>` : '';
      const desc = r.kind === 'club' && c && c.desc ? `<blockquote>${user(c.desc)}</blockquote>` : '';
      const quote = r.excerpt ? `<blockquote>${user(r.excerpt)}</blockquote>` : '';
      const noteTxt = r.note ? `<small>${esc(t('Note'))}: ${user(r.note)}</small>` : '';
      let acts = '';
      if (r.status === 'open') {
        const a = [['dismiss', '✓ Dismiss', '']];
        if (r.kind === 'message' && r.message) a.push(['removeMessage', '🗑️ Remove message', '']);
        if (!gone && r.kind === 'member' && r.target) a.push(['kick', '🚪 Remove member', 'cr-danger']);
        if (!gone && c.desc) a.push(['clearDesc', '🧹 Clear description', '']);
        if (!gone) a.push(['rename', '✏️ Rename club', ''], ['disband', '⛔ Close club', 'cr-danger']);
        acts = `<div class="cr-acts">${a.map(([k, l, cls]) => `<button type="button" class="club-btn ${cls}" data-act="${k}" data-id="${r.id}"${busy ? ' disabled' : ''}>${esc(t(l))}</button>`).join('')}</div>`;
      } else acts = `<small class="cr-acts">${esc(t(r.status === 'dismissed' ? 'Dismissed' : ACTION[r.action] || 'Closed'))}</small>`;
      return `<article class="cl-report">${emb}<div>${head}<small>${meta}</small>${target}${quote}${desc}${noteTxt}</div>${acts}</article>`;
    }).join('');
  }
  async function load() {
    const g = ++epoch;
    if (!sdk) return;
    rows = null; draw();
    try {
      const r = await sdk.api.call('GET', '/v1/clubs/reports?status=' + status);
      if (g !== epoch) return;
      box.hidden = false; rows = r.rows || []; note.textContent = ''; draw();
    } catch (e) {
      if (g !== epoch) return;
      if (e.status === 403 || e.status === 401 || e.code === 'unauthenticated') { box.hidden = true; return; }
      box.hidden = false; rows = []; draw(); note.textContent = e.message || t('Could not load reports.');
    }
  }
  async function act(id, action) {
    const r = rows && rows.find(x => x.id === id);
    if (!r || busy) return;
    const body = { action };
    if (action === 'rename') {
      const name = prompt(t('New club name (3–24 characters)'), r.club ? r.club.name : '');
      if (name === null) return;
      body.name = name.trim();
    }
    if (action === 'disband' && !confirm(t('Close this club for everyone? Members keep their own rewards.'))) return;
    if (action === 'kick' && !confirm(t('Remove this player from the club?'))) return;
    busy = true; draw(); note.textContent = t('Saving…');
    try {
      await sdk.api.call('POST', '/v1/clubs/reports/' + id, body);
      note.textContent = '✓ ' + t(ACTION[action] || 'Saved.');
    } catch (e) { note.textContent = e.message || t('Could not save. Try again.'); }
    busy = false; load();
  }
  box.addEventListener('click', e => {
    const s = e.target.closest('[data-status]');
    if (s) { status = s.dataset.status; load(); return; }
    const b = e.target.closest('[data-act]');
    if (b) act(Number(b.dataset.id), b.dataset.act);
  });
  $('clubReportsReload')?.addEventListener('click', load);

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

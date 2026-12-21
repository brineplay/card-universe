// Card Universe 7.3 — championship referee tools for administrators (admin.html).
// The server decides who may see it (cu.admins via cu.is_admin()): the section
// appears for listed administrators and stays hidden after one GET (403).
// Reads GET /v1/champ/admin?month=YYYY-MM; writes POST /v1/champ/admin {op, data}.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const box = $('champAdmin'), list = $('champAdminList'), note = $('champAdminNote'), monthInput = $('champAdminMonth');
  if (!box) return;
  const t = s => (window.CardLocales && window.CardLocales.t ? window.CardLocales.t(s) : s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const user = s => `<span data-user-text>${esc(s)}</span>`;
  // Fill in English, then translate the whole sentence: translations are patterns with plural forms.
  const fmt = (s, ...a) => t(s.replace(/\{(\d)\}/g, (_, i) => a[i]));
  const A = window.CUChampArt;
  const DIVS = ['bronze', 'silver', 'gold', 'champion'];
  const SHORT = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold', champion: 'Champion' };
  const REASON = { cheating: 'Cheating or collusion', disconnect: 'Connection problem', abuse: 'Abusive behaviour', bug: 'Game error', other: 'Something else' };
  const KIND = { enter: 'Entered', checkin: 'Checked in', qualifier: 'Qualifier', final: 'Finals match', replay: 'Replay', award: 'Match awarded', dq: 'Disqualified', pause: 'Paused', resume: 'Resumed', cancel: 'Cancelled', dispute: 'Report closed', report: 'Report', close: 'Qualification closed', finals: 'Finals started', finish: 'Finished', reward: 'Prize paid' };
  const GAME = { 'durak-throw': 'Throw-in Durak', 'durak-transfer': 'Transfer Durak', classic: 'Classic UNO', eights: 'Crazy Eights', fish: 'Go Fish', nine: 'Devyatka', 101: '101', rummy: 'Rummy' };
  let sdk = null, data = null, busy = false, epoch = 0;
  monthInput.value = new Date().toISOString().slice(0, 7);

  const style = document.createElement('style');
  style.textContent = `#champAdmin .ca-month{font:inherit;color:#fff;background:#13261e;border:1px solid #587461;border-radius:10px;padding:10px;margin:4px 0 10px;width:100%;max-width:220px}
#champAdmin .ca-champ{border-top:1px solid #9bb59b38;padding:12px 0;display:grid;gap:8px}#champAdmin .ca-champ:first-child{border-top:0}
#champAdmin .ca-head{display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap}#champAdmin .ca-head strong{font-size:16px}
#champAdmin .ca-pill{font-size:12px;font-weight:800;padding:3px 9px;border-radius:999px;border:1px solid #e6cf92;color:#e6cf92}#champAdmin .ca-pill.paused{border-color:#ffb3a5;color:#ffb3a5}
#champAdmin .ca-divs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}#champAdmin .ca-divs span{background:#13261e;border-radius:10px;padding:6px;text-align:center;font-size:12px;display:grid;justify-items:center;gap:2px}
#champAdmin .ca-acts{display:flex;flex-wrap:wrap;gap:6px}#champAdmin .ca-acts button{flex:1 1 auto;min-height:40px;font-size:13px}#champAdmin .ca-danger{border-color:#c46a5a!important;color:#ffb3a5!important}
#champAdmin .ca-row{display:grid;gap:6px;padding:10px;border-radius:12px;background:#13261e;border:1px solid #9bb59b38}#champAdmin .ca-row small{color:#c0d1bf;line-height:1.4;overflow-wrap:anywhere}
#champAdmin blockquote{margin:0;padding:6px 10px;border-left:3px solid #e6cf92;background:#0e1d16;border-radius:0 10px 10px 0;overflow-wrap:anywhere;white-space:pre-wrap}
#champAdmin details{margin-top:8px}#champAdmin summary{cursor:pointer;font-weight:800;color:#e6cf92;padding:6px 0}
#champAdmin .ca-log{font-size:12px;color:#c0d1bf;display:grid;gap:3px;max-height:320px;overflow:auto}#champAdmin .ca-log div{padding:4px 0;border-top:1px solid #9bb59b24;overflow-wrap:anywhere}
#champAdmin button:disabled{opacity:.55}@media(max-width:420px){#champAdmin .ca-divs{grid-template-columns:repeat(2,minmax(0,1fr))}}`;
  document.head.append(style);

  const when = ms => { try { return new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); } catch (_) { return ''; } };
  const btn = (op, label, attrs, cls = '') => `<button type="button" class="club-btn ${cls}" data-op="${op}" ${attrs}${busy ? ' disabled' : ''}>${esc(t(label))}</button>`;
  function draw() {
    if (!data) { list.innerHTML = `<p class="quiet">${esc(t('Loading…'))}</p>`; return; }
    const live = new Map();
    let html = '';
    for (const c of data.champs) {
      for (const r of c.refs) live.set(r.match, { ...r, champ: c.id });
      const st = c.paused ? `<span class="ca-pill paused">⏸ ${esc(t('Paused'))}</span>` : `<span class="ca-pill">${esc(t(c.phase))}</span>`;
      const divs = DIVS.map(d => `<span>${A ? A.crest(d, 22) : ''}<b>${esc(t(SHORT[d]))}</b>${esc(String(c.entrants[d] || 0))} · ${esc(c.divisions[d].status)}</span>`).join('');
      const open = !['finished', 'cancelled'].includes(c.status);
      const acts = open ? `<div class="ca-acts">${c.paused ? btn('resume', '▶ Resume', `data-id="${esc(c.id)}"`) : btn('pause', '⏸ Pause', `data-id="${esc(c.id)}"`)}${btn('dq', '🚫 Disqualify a player', `data-id="${esc(c.id)}"`)}${btn('cancel', '⛔ Cancel championship', `data-id="${esc(c.id)}"`, 'ca-danger')}</div>` : '';
      const refs = c.refs.map(r => `<div class="ca-row"><strong>${esc(t(SHORT[r.division]))} · ${esc(t(r.stage))}</strong><small>${user(r.a?.name)} #${esc(r.a?.tag)} vs ${user(r.b?.name)} #${esc(r.b?.tag)}</small><div class="ca-acts">${btn('award', fmt('Award to {0}', r.a?.name || 'A'), `data-id="${esc(c.id)}" data-div="${r.division}" data-match="${r.match}" data-winner="a"`)}${btn('award', fmt('Award to {0}', r.b?.name || 'B'), `data-id="${esc(c.id)}" data-div="${r.division}" data-match="${r.match}" data-winner="b"`)}${btn('replay', '↻ Replay', `data-id="${esc(c.id)}" data-div="${r.division}" data-match="${r.match}"`)}</div></div>`).join('');
      html += `<article class="ca-champ"><div class="ca-head"><strong>${esc(t(GAME[c.game] || c.game))} · ${esc(c.month)}</strong>${st}</div><small class="quiet">${esc(t('Finals'))}: ${esc(when(c.schedule.finalsStart))}${c.paused?.reason ? ' · ' + user(c.paused.reason) : ''}${c.cancelled ? ' · ' + esc(t('Cancelled')) + ': ' + user(c.cancelled.reason) : ''}</small><div class="ca-divs">${divs}</div>${acts}${refs ? `<h3 style="margin:6px 0 0;font-size:14px;color:#e6cf92">${esc(t('Live finals matches'))}</h3>${refs}` : ''}</article>`;
    }
    if (!data.champs.length) html += `<p class="quiet">${esc(t('No championships this month yet.'))}</p>`;
    const report = (r, closed) => {
      const m = live.get(r.match);
      const quick = !closed && m ? btn('award', fmt('Award to {0}', m.a?.name || 'A'), `data-id="${esc(m.champ)}" data-div="${m.division}" data-match="${m.match}" data-winner="a"`) + btn('award', fmt('Award to {0}', m.b?.name || 'B'), `data-id="${esc(m.champ)}" data-div="${m.division}" data-match="${m.match}" data-winner="b"`) + btn('replay', '↻ Replay', `data-id="${esc(m.champ)}" data-div="${m.division}" data-match="${m.match}"`) : '';
      const acts = closed ? `<small>${esc(t(r.action === 'dismiss' ? 'Dismissed' : 'Resolved'))}${r.answer ? ': ' + user(r.answer) : ''}</small>` : `<div class="ca-acts">${btn('dismiss', '✓ Dismiss', `data-report="${r.id}"`)}${btn('resolved', '✔ Mark resolved', `data-report="${r.id}"`)}${quick}${btn('dq', '🚫 Disqualify reported player', `data-id="${esc(r.champ)}" data-tag="${esc(r.against)}"`, 'ca-danger')}</div>`;
      return `<div class="ca-row"><strong>${esc(t(REASON[r.reason] || r.reason))} · ${esc(t(SHORT[r.division] || r.division))} · ${esc(t(r.stage || ''))}</strong><small>${user(r.byName)} #${esc(r.byTag)} → ${user(r.againstName)} #${esc(r.against)} · ${esc(when(r.at))}${r.finished ? '' : ' · ' + esc(t('match still running'))}</small>${r.note ? `<blockquote>${user(r.note)}</blockquote>` : ''}${acts}</div>`;
    };
    html += `<h3 style="margin:14px 0 6px;font-size:15px;color:#e6cf92">🚩 ${esc(t('Player reports'))} (${data.disputes.length})</h3>` + (data.disputes.length ? data.disputes.map(r => report(r, false)).join('') : `<p class="quiet">${esc(t('No open reports.'))} 🎉</p>`);
    if (data.closed.length) html += `<details><summary>${esc(t('Closed reports'))} (${data.closed.length})</summary>${data.closed.map(r => report(r, true)).join('')}</details>`;
    if (data.log.length) html += `<details><summary>${esc(t('Audit log'))} (${data.log.length})</summary><div class="ca-log">${data.log.map(l => `<div>${esc(when(l.at))} · <b>${esc(t(KIND[l.kind] || l.kind))}</b>${l.division ? ' · ' + esc(t(SHORT[l.division] || l.division)) : ''}${l.player ? ' · #' + esc(l.player) : ''}${l.winner ? ' · ' + esc(t('winner')) + ' #' + esc(l.winner) : ''}${l.by ? ' · ' + esc(l.by) : ''}${l.note ? ' · ' + user(l.note) : ''}</div>`).join('')}</div></details>`;
    list.innerHTML = html;
  }
  async function load() {
    const g = ++epoch;
    if (!sdk) return;
    data = null; draw();
    try {
      const r = await sdk.api.call('GET', '/v1/champ/admin?month=' + encodeURIComponent(monthInput.value || new Date().toISOString().slice(0, 7)));
      if (g !== epoch) return;
      box.hidden = false; data = r.data; note.textContent = ''; draw();
    } catch (e) {
      if (g !== epoch) return;
      if (e.status === 403 || e.status === 401 || e.status === 404 || e.code === 'unauthenticated') { box.hidden = true; return; }
      box.hidden = false; data = { champs: [], disputes: [], closed: [], log: [] }; draw(); note.textContent = e.message || t('Could not load championships.');
    }
  }
  async function act(b) {
    if (busy) return;
    const op = b.dataset.op, d = { id: b.dataset.id };
    let path = '/v1/champ/admin', body;
    if (op === 'dismiss' || op === 'resolved') {
      const answer = prompt(t('Note for the log (optional)'), '');
      if (answer === null) return;
      body = { op: 'dispute', data: { id: b.dataset.report, action: op, reason: answer } };
    } else {
      if (op === 'dq') {
        const tag = b.dataset.tag || (prompt(t('Player tag to disqualify (12 characters, from their profile)'), '') || '').trim().replace(/^#/, '');
        if (!tag) return;
        const why = prompt(t('Reason (shown in the log)'), '');
        if (why === null || !confirm(t('Disqualify this player from the championship? Their matches are lost.'))) return;
        Object.assign(d, { tag, reason: why });
      } else if (op === 'cancel') {
        const why = prompt(t('Why is the championship cancelled? Players see this.'), '');
        if (why === null || !confirm(t('Cancel this championship for everyone? No prizes are paid.'))) return;
        d.reason = why;
      } else if (op === 'pause') {
        const why = prompt(t('Why is the championship paused? Players see this.'), '');
        if (why === null) return;
        d.reason = why;
      } else if (op === 'award' || op === 'replay') {
        if (!confirm(t(op === 'award' ? 'End this match and award the win?' : 'End this match as a draw and replay it?'))) return;
        Object.assign(d, { division: b.dataset.div, match: b.dataset.match, winner: b.dataset.winner, reason: '' });
      }
      body = { op, data: d };
    }
    busy = true; draw(); note.textContent = t('Saving…');
    try { await sdk.api.call('POST', path, body); note.textContent = '✓ ' + t('Saved.'); }
    catch (e) { note.textContent = e.message || t('Could not save. Try again.'); }
    busy = false; load();
  }
  list.addEventListener('click', e => { const b = e.target.closest('[data-op]'); if (b) act(b); });
  $('champAdminReload')?.addEventListener('click', load);
  monthInput.addEventListener('change', load);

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

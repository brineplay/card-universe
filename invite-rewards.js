// Card Universe — invite rewards (loaded on every page by nav.js; the page is Friends → 🎁 Invite).
//   CUInvites.device()          a random id for this browser, sent with your invite link and when you accept one,
//                               so the same phone can't invite itself (the server keeps only a salted hash)
//   CUInvites.joined(name)      after accepting a friend's invite link: tells the new player about their bonus
//   CUInvites.render(panel)     the Invite tab: your link, the friends who joined and how far they are
// A new player who joined with a link counts games: Arena matches are counted by the server itself; games on
// this device (bots, party rooms, nearby, one device) are reported here after each game ('cu-match-finished'),
// at most one every 2 minutes. At 5 games the inviter gets 300 coins and the new player 150 (server:
// backend/src/invites.js). Needs internet; a game finished offline is reported when the app is back online.
(() => {
  'use strict';
  if (window.CUInvites) return;
  const doc = document;
  const t = s => (window.CardLocales?.t ? window.CardLocales.t(s) : s);
  const fmt = (s, ...a) => t(s).replace(/\{(\d)\}/g, (_, i) => a[i]);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const DEV = 'cu-device-id', ME = 'cu-invite-me-v1', PENDING = 'cu-invite-pending-v1';
  let sdk = null, page = null, busy = false, link = null;
  const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (_) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} } };

  function device() {
    let d = null;
    try { d = localStorage.getItem(DEV); } catch (_) {}
    if (!d || !/^[A-Za-z0-9_-]{16,80}$/.test(d)) {
      const a = new Uint8Array(18); crypto.getRandomValues(a);
      d = Array.from(a, b => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'[b & 63]).join('');
      try { localStorage.setItem(DEV, d); } catch (_) {}
    }
    return d;
  }
  const connect = async () => { if (sdk) return sdk; try { sdk = await window.CUCloud?.connection; } catch (_) { sdk = null; } return sdk; };
  const verified = s => !!s?.auth?.currentUser?.emailVerified;

  async function status() {
    const s = await connect();
    if (!verified(s)) return null;
    page = await s.api.call('GET', '/v1/social/invite');
    store.set(ME, page.me ? { state: page.me.state, games: page.me.games, at: Date.now() } : { state: null, at: Date.now() });
    return page;
  }

  // ---- counting games on this device -------------------------------------------------------------
  async function report(id, game) {
    const me = store.get(ME, null);
    if (me && me.state !== 'counting' && Date.now() - me.at < 6 * 3600000) return;
    const s = await connect();
    if (!verified(s)) return;
    if (!navigator.onLine) { store.set(PENDING, { id, game, at: Date.now() }); return; }
    try {
      const r = await s.api.call('POST', '/v1/social', { op: 'invitePlayed', data: { id, game } });
      store.set(PENDING, null);
      if (r?.me) {
        store.set(ME, { state: r.me.state, games: r.me.games, at: Date.now() });
        if (r.counted && r.me.state === 'counting') toast(fmt('Invite bonus: {0} of {1} games played', r.me.games, r.me.need));
        if (r.me.state === 'done' || r.me.state === 'capped') toast(fmt('Welcome bonus: {0} coins are on their way!', r.me.bonus));
      } else store.set(ME, { state: null, at: Date.now() });
    } catch (_) { store.set(PENDING, { id, game, at: Date.now() }); }
  }
  window.addEventListener('cu-match-finished', e => {
    const d = e?.detail;
    if (!d || !d.id || d.mode === 'arena' || d.mode === 'ranked' || d.mode === 'cup' || d.mode === 'practice') return; // Arena matches: counted by the server
    report(String(d.id).slice(0, 80), /^[a-z0-9-]{2,32}$/.test(d.game || '') ? d.game : undefined);
  });
  window.addEventListener('online', () => { const p = store.get(PENDING, null); if (p && Date.now() - p.at < 86400000) report(p.id, p.game); });

  function toast(text) {
    if (window.CUUx?.toast) { window.CUUx.toast(text); return; }
    const n = doc.createElement('div'); n.className = 'cu-inv-toast'; n.setAttribute('role', 'status'); n.textContent = text;
    doc.body.append(n); setTimeout(() => n.remove(), 4200);
  }
  async function joined(name) {
    try {
      const p = await status();
      if (p?.me?.state === 'counting') toast(fmt('You joined with {0}’s invite. Play {1} games and you get {2} coins ({0} gets coins too).', name, p.need, p.bonus));
    } catch (_) {}
  }

  // ---- the Invite tab ------------------------------------------------------------------------------
  const STATES = {
    counting: ['⏳', 'Playing'], done: ['✓', 'Reward paid'], capped: ['✓', 'Joined · monthly limit reached'],
    old: ['👋', 'Already had an account'], refused: ['✖', 'Doesn’t count'],
  };
  const WHY = { same: 'Same person or the same device as you', network: 'Too many friends from your own network', disabled: 'This account is closed' };
  const inviteUrl = code => { const u = new URL('arena.html', location.href); u.search = '?friend=' + code; u.hash = ''; return u.href; };

  async function render(panel) {
    if (!panel) return;
    if (!panel.dataset.ready) panel.innerHTML = `<p class="fr-muted">${esc(t('Loading…'))}</p>`;
    panel.dataset.ready = '1';
    let p = null, err = '';
    try { p = await status(); } catch (e) { err = e?.message || t('Something went wrong. Try again.'); }
    if (!navigator.onLine && !p) err = t('Invite rewards need internet. Your link and rewards are waiting when you’re back online.');
    if (!p) { panel.innerHTML = `<div class="cu-inv-hero"><h3>🎁 ${esc(t('Invite friends, win coins'))}</h3><p class="fr-muted">${esc(err || t('Sign in with a verified account to invite friends.'))}</p></div>`; return; }
    const me = p.me && p.me.state === 'counting' ? `<div class="cu-inv-me"><b>🎉 ${esc(fmt('{0} invited you!', p.me.by?.name || t('A friend')))}</b><p>${esc(fmt('Play {0} games and you get {1} coins. Games with bots, friends, nearby and in the Arena all count.', p.need, p.bonus))}</p>${bar(p.me.games, p.need)}</div>` : p.me && (p.me.state === 'done' || p.me.state === 'capped') ? `<div class="cu-inv-me done"><b>✓ ${esc(fmt('Welcome bonus paid: {0} coins', p.bonus))}</b></div>` : '';
    const rows = p.friends.map(f => {
      const [icon, label] = STATES[f.state] || ['•', f.state];
      const detail = f.state === 'counting' ? fmt('{0} of {1} games', f.games, f.need) : f.state === 'refused' ? t(WHY[f.why] || 'Doesn’t count') : f.state === 'done' ? fmt('+{0} coins', p.reward) : f.state === 'old' ? t('Friends now, but only new players count') : '';
      return `<article class="cu-inv-friend ${esc(f.state)}"><span class="cu-inv-icon" aria-hidden="true">${icon}</span><div class="cu-inv-grow"><b data-user-text>${esc(f.name)}</b><small>${esc(t(label))}${detail ? ' · ' + esc(detail) : ''}</small>${f.state === 'counting' ? bar(f.games, f.need) : ''}</div></article>`;
    }).join('');
    panel.innerHTML = `
      ${me}
      <div class="cu-inv-hero">
        <span class="fr-overline">${esc(t('INVITE REWARDS'))}</span>
        <h3>🎁 ${esc(t('Invite friends, win coins'))}</h3>
        <p>${esc(fmt('Get {0} coins for every friend who joins with your link and plays {1} games. Your friend gets {2} coins too.', p.reward, p.need, p.bonus))}</p>
        <div class="cu-inv-actions"><button type="button" class="fr-btn fr-gold" id="cuInvShare">🔗 ${esc(t('Share invite link'))}</button><button type="button" class="fr-btn" id="cuInvCopy">${esc(t('Copy link'))}</button></div>
        <canvas id="cuInvQr" class="fr-qr cu-inv-qr" width="140" height="140" hidden aria-label="${esc(t('Invite QR code'))}"></canvas>
        <small class="fr-muted" id="cuInvNote"></small>
      </div>
      <div class="cu-inv-stats">
        <div><b>${p.friends.length}</b><small>${esc(t('Friends joined'))}</small></div>
        <div><b>${p.paid}</b><small>${esc(t('Rewards'))}</small></div>
        <div><b>${(p.coins || 0).toLocaleString()}</b><small>${esc(t('Coins earned'))}</small></div>
        <div><b>${p.month} / ${p.monthly}</b><small>${esc(t('This month'))}</small></div>
      </div>
      <h4>${esc(t('Friends you invited'))}</h4>
      ${rows || `<p class="fr-muted">${esc(t('Nobody has joined with your link yet. Share it with a friend who doesn’t play Card Universe yet.'))}</p>`}
      <details class="cu-inv-rules"><summary>${esc(t('Fair play rules'))}</summary><ul>
        <li>${esc(fmt('Only new players count: their account must be made at most {0} days before they open your link.', p.newDays))}</li>
        <li>${esc(t('Your friend needs a verified email. A second account of your own, or the same phone, doesn’t count.'))}</li>
        <li>${esc(t('Friends at home on your own internet connection count, up to 2.'))}</li>
        <li>${esc(fmt('Games with bots and friends count one every 2 minutes. Arena matches count, but friend matches don’t, and at most 2 against you.'))}</li>
        <li>${esc(fmt('Up to {0} rewards a month. Each friend counts for one invite only: the first link they accept.', p.monthly))}</li>
      </ul></details>`;
    const share = panel.querySelector('#cuInvShare'), copy = panel.querySelector('#cuInvCopy'), note = panel.querySelector('#cuInvNote');
    share.disabled = copy.disabled = true;
    try {
      if (!link || link.expires <= Date.now()) { const s = await connect(); const r = await s.api.arena('friendLink', { device: device() }); link = r?.data?.code ? r.data : r; }
      if (!link?.code) throw Error('');
      share.disabled = copy.disabled = false;
      note.textContent = fmt('Works until {0}. Share it only with people you know.', new Date(link.expires).toLocaleDateString(window.CardLocales?.get?.() || undefined, { month: 'short', day: 'numeric' }));
      const cv = panel.querySelector('#cuInvQr');
      if (window.drawInviteQR) { window.drawInviteQR(cv, inviteUrl(link.code)); cv.hidden = false; }
    } catch (_) { note.textContent = t('Your invite link isn’t available right now.'); }
    const url = () => inviteUrl(link.code);
    share.onclick = async () => {
      const text = fmt('Play cards with me in Card Universe! Join with my link and we both get coins.');
      if (navigator.share) { try { await navigator.share({ title: 'Card Universe', text, url: url() }); return; } catch (e) { if (e?.name === 'AbortError') return; } }
      copy.click();
    };
    copy.onclick = async () => { try { await navigator.clipboard.writeText(url()); toast(t('Invite link copied. Paste it in a message to your friend.')); } catch (_) { prompt(t('Copy your invite link'), url()); } };
  }
  function bar(n, need) { const pct = Math.round(Math.min(need, n) * 100 / need); return `<div class="cu-inv-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${need}" aria-valuenow="${n}"><i style="width:${pct}%"></i></div>`; }

  window.CUInvites = { device, joined, render, status, report };
  if (!doc.querySelector('link[href^="invite-rewards.css"]')) { const l = doc.createElement('link'); l.rel = 'stylesheet'; l.href = 'invite-rewards.css?v=7100'; doc.head.append(l); }
  // A game finished while offline is reported once the page opens online again.
  setTimeout(() => { const p = store.get(PENDING, null); if (p && navigator.onLine && Date.now() - p.at < 86400000) report(p.id, p.game); }, 4000);
})();

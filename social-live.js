// Card Universe 7.3 — social features that live on every page (loaded by nav.js):
//  • challenge toasts: a friend's Arena challenge or party room invitation pops up
//    on any page with Accept / Decline and a countdown (GET /v1/social/inbox,
//    re-read when the player's Arena document changes or the stream reconnects);
//  • friends' activity: local wins and unlocked achievements are reported once
//    an hour per game/achievement (POST /v1/social {op:'feed'}), never more;
//  • party rooms: "Invite a friend" next to the room code, auto-join after
//    accepting an invitation, presence names the party game, and a visible
//    "Reconnecting…" banner (party.js dispatches 'cu-party-link').
// Nothing here runs for guests or unverified accounts; nothing is written per heartbeat.
(() => {
  'use strict';
  if (window.CUSocialLive) return;
  const doc = document, page = (location.pathname.split('/').pop() || 'index.html').replace(/\.html$/, '') || 'index';
  const t = s => (window.CardLocales?.t ? window.CardLocales.t(s) : s);
  const fmt = (s, ...a) => t(s).replace(/\{(\d)\}/g, (_, i) => a[i]);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const FEED_KEY = 'cu-social-feed-v1', JOIN_KEY = 'cu-social-join', SEEN_KEY = 'cu-social-seen-v1';
  let sdk = null, user = null, off = null, timer = 0, lastLoad = 0, loading = false;
  const shown = new Map(); // key -> element

  if (!doc.querySelector('link[href^="social-live.css"]')) {
    const l = doc.createElement('link'); l.rel = 'stylesheet'; l.href = 'social-live.css?v=7103'; doc.head.append(l);
  }
  // Friends see "In a party · <game>" rather than just "In a party".
  if (page === 'party') {
    const g = new URLSearchParams(location.search).get('game');
    window.CUPresencePage = 'party' + (/^[a-z0-9-]{2,24}$/.test(g || '') ? ':' + g : '');
  }

  // Arena games by their Arena names; other games by the engine catalogue when the page has it.
  const NAMES = { 'durak-throw': ['🛡️', 'Throw-in Durak'], 'durak-transfer': ['🔁', 'Transfer Durak'], 'durak-combined': ['🛡️', 'Combined Durak'], classic: ['🌈', 'Classic UNO'], eights: ['8️⃣', 'Crazy Eights'], fish: ['🐟', 'Go Fish'], nine: ['9️⃣', 'Devyatka'], '101': ['♦', '101'], rummy: ['🃏', 'Rummy'],
    durak: ['🛡️', 'Durak'], uno: ['🌈', 'UNO'], solitaire: ['🂡', 'Solitaire'], poker: ['♠', 'Poker'], hearts: ['♥', 'Hearts'], spades: ['♠', 'Spades'], president: ['👑', 'President'], cheat: ['🤥', 'Cheat'], war: ['⚔️', 'War'], blackjack: ['🂫', 'Blackjack'], ochko: ['🂫', 'Ochko'], thousand: ['🎯', 'Thousand'], akulina: ['♛', 'Akulina'], gin: ['🃏', 'Gin Rummy'] };
  const gameName = id => {
    if (NAMES[id]) return t(NAMES[id][1]);
    const c = window.PartyEngine?.catalog?.find(x => x[0] === id);
    if (c) return (window.CardLocales?.get?.() === 'ru' && c[2]) || c[1];
    return id ? id[0].toUpperCase() + id.slice(1).replace(/-/g, ' ') : '';
  };
  const gameIcon = id => NAMES[id]?.[0] || '🃏';
  const post = (op, data) => sdk.api.call('POST', '/v1/social', { op, data });

  // ---- toasts ---------------------------------------------------------------------------------
  function stack() {
    let s = doc.getElementById('cuSocialToasts');
    if (!s) { s = doc.createElement('div'); s.id = 'cuSocialToasts'; s.className = 'cu-social-toasts'; s.setAttribute('role', 'region'); s.setAttribute('aria-label', t('Invitations')); doc.body.append(s); }
    return s;
  }
  const keyOf = x => x.kind + ':' + x.tag + ':' + x.expires;
  function seen() { try { return JSON.parse(sessionStorage.getItem(SEEN_KEY) || '{}'); } catch (_) { return {}; } }
  function remember(k) { try { const s = seen(); s[k] = Date.now(); for (const [a, b] of Object.entries(s)) if (Date.now() - b > 600000) delete s[a]; sessionStorage.setItem(SEEN_KEY, JSON.stringify(s)); } catch (_) {} }
  function render(rows, now, ready) {
    const want = new Set();
    const dismissed = seen();
    // A match that just started somewhere else (the friend accepted, a rematch): open it from any page.
    if (ready && page !== 'arena') {
      const k = 'ready:' + ready.id;
      if (!dismissed[k]) {
        want.add(k);
        if (!shown.has(k)) {
          const el = doc.createElement('div');
          el.className = 'cu-social-toast cu-st-ready';
          el.setAttribute('role', 'alertdialog');
          el.innerHTML = `<div class="cu-st-ring" aria-hidden="true"><b>${gameIcon(ready.game)}</b></div><div class="cu-st-copy"><small>${esc(t('MATCH READY'))}</small><strong>${esc(fmt('{0} in the Arena', gameName(ready.game)))}</strong><span>${esc(t('vs'))} ${(ready.vs || []).map(n => `<span data-user-text>${esc(n)}</span>`).join(', ')}</span></div><div class="cu-st-actions"><a class="cu-st-yes" href="arena.html#play">${esc(t('Play now'))}</a><button type="button" class="cu-st-no">${esc(t('Later'))}</button></div>`;
          el.querySelector('.cu-st-yes').onclick = () => remember(k);
          el.querySelector('.cu-st-no').onclick = () => { remember(k); close(k); };
          stack().append(el);
          requestAnimationFrame(() => el.classList.add('on'));
          shown.set(k, el);
          try { if (navigator.vibrate && doc.documentElement.dataset.cardMotion !== 'reduced') navigator.vibrate([18, 40, 18]); } catch (_) {}
        }
      }
    }
    for (const x of rows.slice(0, 3)) {
      const k = keyOf(x);
      if (dismissed[k]) continue;
      want.add(k);
      if (shown.has(k)) continue;
      const el = doc.createElement('div');
      el.className = 'cu-social-toast';
      el.dataset.kind = x.kind;
      el.setAttribute('role', 'alertdialog');
      el.setAttribute('aria-live', 'assertive');
      const what = x.kind === 'party' ? (x.game ? fmt('Party room · {0}', gameName(x.game)) : t('Party room')) : x.kind === 'table' ? fmt('Private table · {0}', gameName(x.game)) : fmt('Arena match · {0}', gameName(x.game));
      el.innerHTML = `<div class="cu-st-ring" aria-hidden="true"><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="17"/><circle class="cu-st-left" cx="20" cy="20" r="17"/></svg><b>${x.kind === 'party' ? '🎉' : '⚔️'}</b></div>
        <div class="cu-st-copy"><small>${esc(x.kind === 'party' ? t('INVITATION') : t('CHALLENGE'))}</small><strong><span data-user-text>${esc(x.name || 'Player')}</span> ${esc(x.kind === 'party' ? t('invites you') : t('challenges you'))}</strong><span>${esc(what)} · <span class="cu-st-time"></span></span></div>
        <div class="cu-st-actions"><button type="button" class="cu-st-yes">${esc(t('Accept'))}</button><button type="button" class="cu-st-no">${esc(t('Decline'))}</button></div>`;
      const skew = Date.now() - now, total = Math.max(1, x.expires - (x.at || x.expires - 300000));
      const tick = () => {
        const left = x.expires - (Date.now() - skew);
        if (left <= 0) { close(k); return; }
        const s = Math.ceil(left / 1000);
        el.querySelector('.cu-st-time').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
        el.querySelector('.cu-st-left').style.strokeDashoffset = String(106.8 * (1 - Math.min(1, left / total)));
      };
      el._tick = setInterval(tick, 1000); tick();
      el.querySelector('.cu-st-yes').onclick = () => answer(x, true, el);
      el.querySelector('.cu-st-no').onclick = () => answer(x, false, el);
      stack().append(el);
      requestAnimationFrame(() => el.classList.add('on'));
      shown.set(k, el);
      try { if (navigator.vibrate && doc.documentElement.dataset.cardMotion !== 'reduced') navigator.vibrate([18, 40, 18]); } catch (_) {}
    }
    for (const k of [...shown.keys()]) if (!want.has(k)) close(k);
  }
  function close(k) {
    const el = shown.get(k); if (!el) return;
    shown.delete(k); clearInterval(el._tick); el.classList.remove('on');
    setTimeout(() => el.remove(), 260);
  }
  async function answer(x, yes, el) {
    for (const b of el.querySelectorAll('button')) b.disabled = true;
    const k = keyOf(x);
    try {
      const r = await post('respond', { tag: x.tag, kind: x.kind, accept: yes });
      remember(k); close(k);
      if (!yes) return;
      if (x.kind === 'party' && r?.party) {
        try { sessionStorage.setItem(JOIN_KEY, r.party); } catch (_) {}
        location.href = 'party.html?join=' + r.party + (r.game ? '&game=' + encodeURIComponent(r.game) : '');
      } else if (page !== 'arena') location.href = 'arena.html#play';
    } catch (e) {
      el.querySelector('.cu-st-copy span:last-child').textContent = t(e?.message || 'Something went wrong. Try again.');
      el.classList.add('bad');
      setTimeout(() => { remember(k); close(k); }, 3500);
    }
  }
  async function load() {
    if (!sdk || !user || loading) return;
    loading = true; lastLoad = Date.now();
    try { const r = await sdk.api.call('GET', '/v1/social/inbox'); render(window.CUFriendsPage ? [] : r.rows || [], r.now || Date.now(), r.ready); }
    catch (_) {} finally { loading = false; }
  }
  // Arena notices come in bursts (a match ending writes several documents): read at most every 2.5 s.
  function schedule(ms) { if (timer) return; timer = setTimeout(() => { timer = 0; load(); }, Math.max(ms, 2500 - (Date.now() - lastLoad))); }

  // ---- friends' activity ------------------------------------------------------------------------
  function feed(k, val) {
    if (!sdk || !user) return;
    const key = k + ':' + val;
    let log = {};
    try { log = JSON.parse(localStorage.getItem(FEED_KEY) || '{}'); } catch (_) {}
    if (Date.now() - (log[key] || 0) < 3600000) return;
    log[key] = Date.now();
    for (const [a, b] of Object.entries(log)) if (Date.now() - b > 3600000) delete log[a];
    try { localStorage.setItem(FEED_KEY, JSON.stringify(log)); } catch (_) {}
    post('feed', k === 'win' ? { k, g: val } : { k, x: val }).catch(() => {});
  }
  function hookEconomy() {
    if (hookEconomy.done || !window.CUEconomy?.extend) return;
    hookEconomy.done = true;
    window.CUEconomy.extend({ hook: (s, ev) => { if (ev?.kind === 'match' && ev.won && /^[a-z0-9-]{2,24}$/.test(ev.game || '')) setTimeout(() => feed('win', ev.game), 0); } });
  }
  window.addEventListener('cu-achievement-unlocked', e => {
    for (const a of Array.isArray(e.detail) ? e.detail.slice(0, 3) : []) if (/^[A-Za-z0-9:_.-]{1,48}$/.test(a?.id || '')) feed('ach', a.id);
  });

  // ---- party rooms ----------------------------------------------------------------------------------
  function partyPage() {
    const $ = id => doc.getElementById(id);
    // Back from an accepted invitation: join the room straight away.
    const join = new URLSearchParams(location.search).get('join');
    let want = null; try { want = sessionStorage.getItem(JOIN_KEY); } catch (_) {}
    if (join && want === join) {
      try { sessionStorage.removeItem(JOIN_KEY); } catch (_) {}
      const go = () => { const b = $('connect'); if (b && $('code')?.value === join) b.click(); };
      setTimeout(go, 400);
    }
    // From the Friends page ("Invite to a party room"): open a room, then send its code to that friend.
    const q = new URLSearchParams(location.search), to = q.get('cuInvite'), toName = String(q.get('n') || '').slice(0, 24);
    if (/^[0-9a-f]{12}$/.test(to || '')) {
      const clean = () => { q.delete('cuInvite'); q.delete('n'); history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash); };
      setTimeout(() => { const c = $('create'); if (c && !c.hidden && !$('entry')?.hidden) c.click(); }, 700);
      const until = Date.now() + 60000;
      const wait = setInterval(async () => {
        const code = ($('roomCode')?.textContent || '').trim();
        if (Date.now() > until) { clearInterval(wait); clean(); return; }
        if (!user || !/^\d{8}$/.test(code) || $('inviteQR')?.hidden) return;
        clearInterval(wait); clean();
        const g = q.get('game');
        try { await post('challenge', { tag: to, kind: 'party', code, game: /^[a-z0-9-]{2,24}$/.test(g || '') ? g : null }); flash(fmt('Invitation sent to {0}. They have 5 minutes to join.', toName || t('your friend')), true); }
        catch (e) { flash(t(e?.message || 'Could not send the invitation.'), false); }
      }, 500);
    }
    // "Invite a friend" beside the room code while the room waits for players.
    const qr = $('inviteQR'), copy = $('copy');
    if (qr && copy && !$('cuInviteFriend')) {
      const b = doc.createElement('button');
      b.id = 'cuInviteFriend'; b.type = 'button'; b.className = copy.className || ''; b.textContent = '👫 ' + t('Invite a friend');
      b.hidden = true;
      copy.after(b);
      const sync = () => { b.hidden = qr.hidden || !user; };
      new MutationObserver(sync).observe(qr, { attributes: true, attributeFilter: ['hidden'] });
      window.addEventListener('cu-social-user', sync);
      sync();
      b.onclick = () => inviteSheet(($('roomCode')?.textContent || '').trim());
    }
    // A visible banner while a guest reconnects to the room.
    let banner = null;
    window.addEventListener('cu-party-link', e => {
      const st = e.detail?.state;
      if (st === 'ok' && !banner) return;
      if (!banner) { banner = doc.createElement('div'); banner.className = 'cu-reconnect'; banner.setAttribute('role', 'status'); doc.body.append(banner); }
      if (st === 'ok') { banner.classList.remove('on'); return; }
      banner.textContent = st === 'offline' ? t('You’re offline. We’ll reconnect as soon as the internet is back. Your seat is reserved.') : t('Reconnecting… Your seat is reserved.');
      banner.classList.add('on');
    });
  }
  function flash(text, good) {
    const b = doc.createElement('div');
    b.className = 'cu-reconnect cu-flash ' + (good ? 'ok' : 'bad'); b.setAttribute('role', 'status'); b.textContent = text;
    doc.body.append(b);
    requestAnimationFrame(() => b.classList.add('on'));
    setTimeout(() => { b.classList.remove('on'); setTimeout(() => b.remove(), 400); }, 4200);
  }
  async function inviteSheet(code) {
    if (!/^\d{8}$/.test(code)) return;
    let d = doc.getElementById('cuInviteSheet');
    if (!d) { d = doc.createElement('dialog'); d.id = 'cuInviteSheet'; d.className = 'cu-social-sheet'; doc.body.append(d); d.addEventListener('click', e => { if (e.target === d) d.close(); }); }
    d.innerHTML = `<button class="cu-ss-x" type="button" aria-label="${esc(t('Close'))}">×</button><h2>${esc(t('Invite a friend'))}</h2><p class="cu-ss-muted">${esc(fmt('They get a notification with room {0}. Invitations expire in 5 minutes.', code))}</p><div class="cu-ss-list"><p class="cu-ss-muted">${esc(t('Loading friends…'))}</p></div>`;
    d.querySelector('.cu-ss-x').onclick = () => d.close();
    if (!d.open) d.showModal();
    const list = d.querySelector('.cu-ss-list');
    try {
      const r = await sdk.api.call('GET', '/v1/social/friends');
      const order = { playing: 0, online: 0, offline: 1 };
      const fr = (r.friends || []).slice().sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name));
      if (!fr.length) { list.innerHTML = `<p class="cu-ss-muted">${esc(t('Add friends in Arena or on the Friends page to invite them here.'))}</p><a class="cu-ss-link" href="friends.html">${esc(t('Open Friends'))}</a>`; return; }
      list.replaceChildren(...fr.map(f => {
        const row = doc.createElement('div'); row.className = 'cu-ss-row';
        row.innerHTML = `<i class="cu-dot ${f.status}"></i><span><b data-user-text>${esc(f.name)}</b><small>${esc(f.status === 'offline' ? t('Offline') : f.status === 'playing' ? t('In a game') : t('Online'))}</small></span><button type="button">${esc(t('Invite'))}</button>`;
        const b = row.querySelector('button');
        b.onclick = async () => {
          b.disabled = true;
          const g = new URLSearchParams(location.search).get('game');
          try { await post('challenge', { tag: f.tag, kind: 'party', code, game: /^[a-z0-9-]{2,24}$/.test(g || '') ? g : null }); b.textContent = '✓ ' + t('Sent'); }
          catch (e) { b.textContent = t(e?.message || 'Try again'); setTimeout(() => { b.disabled = false; b.textContent = t('Invite'); }, 2500); }
        };
        return row;
      }));
    } catch (e) { list.innerHTML = `<p class="cu-ss-muted">${esc(t(e?.message || 'Can’t reach your account right now.'))}</p>`; }
  }

  // ---- start ---------------------------------------------------------------------------------------
  let started = false, connecting = false;
  function start() {
    if (started) return;
    started = true;
    hookEconomy();
    if (page === 'party') partyPage();
    connect();
  }
  async function connect() {
    if (sdk || connecting || !window.CUCloud || !window.CARD_UNIVERSE_API?.url) return;
    connecting = true;
    let s = null;
    try { s = await window.CUCloud.connection; } catch (_) {}
    connecting = false;
    if (!s?.api?.events || sdk) return;
    sdk = s;
    if (window.CUPresencePage) sdk.api.events.context?.();
    sdk.A.onAuthStateChanged(sdk.auth, u => {
      off?.(); off = null;
      user = u && u.emailVerified ? u : null;
      window.dispatchEvent(new Event('cu-social-user'));
      for (const k of [...shown.keys()]) close(k);
      if (!user) return;
      off = sdk.api.events.subscribe(ev => { if (ev.t === 'resync') schedule(0); else if (ev.t === 'arena') schedule(600); });
      schedule(0);
    });
  }
  window.addEventListener('cu-auth-connection', connect);
  window.CUSocialLive = { refresh: () => schedule(0), gameName, gameIcon, feed };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
})();

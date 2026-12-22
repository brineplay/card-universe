// Card Universe 7.3 — Friends (friends.html): one screen for friends, presence,
// invitations, messages, recent opponents, friends' activity and the club week.
// Reads: GET /v1/social/friends (everything for the list in one request),
// /v1/social/recent, /v1/social/club, /v1/dm, /v1/dm/<tag>, /v1/arena/players.
// Writes: POST /v1/social {op, data}; a few Arena ops (friend codes and invite
// links, message settings, first-time Arena set-up) through /v1/arena.
// Realtime: 'presence' (a friend came online, went offline or started playing),
// 'arena' (requests, invitations, matches), 'dm' and 'resync' on the shared
// change stream; a slow safety poll while the page is visible.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  window.CUFriendsPage = true; // social-live.js: this page shows invitations itself
  const t = s => (window.CardLocales && window.CardLocales.t ? window.CardLocales.t(s) : s);
  const fmt = (s, ...a) => t(s).replace(/\{(\d)\}/g, (_, i) => a[i]);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const user = (s, cls = '') => `<span data-user-text class="${cls}">${esc(s)}</span>`;
  const num = n => Number(n || 0).toLocaleString(window.CardLocales?.get?.() || undefined);
  const L = () => window.CUSocialLive || { gameName: x => x, gameIcon: () => '🃏' };
  const gname = id => L().gameName(id), gicon = id => L().gameIcon(id);
  const M = window.CUClubEmblem;
  const REASONS = [['offensive', 'Offensive name or words'], ['spam', 'Spam or advertising'], ['cheating', 'Cheating'], ['harassment', 'Bullying or harassment'], ['other', 'Something else']];
  const TABS = { friends: 'frPanelFriends', inbox: 'frPanelInbox', messages: 'frPanelMessages', recent: 'frPanelRecent', activity: 'frPanelActivity', invite: 'frPanelInvite' };
  let sdk = null, uid = null, data = null, recent = null, club = null, dms = null, tab = 'friends', dmTag = null, dmPeer = null;
  let authOff = null, eventsOff = null, timer = 0, lastLoad = 0, loading = false, dmTimer = 0, inviteLink = null;

  // ---- plumbing -----------------------------------------------------------------------
  const now = () => sdk?.api?.now?.() ?? Date.now();
  const call = (m, p, b) => sdk.api.call(m, p, b);
  const op = (o, d = {}) => call('POST', '/v1/social', { op: o, data: d });
  const myName = () => { try { return window.CUCosmetics?.profileName?.('') || ''; } catch (_) { return ''; } };
  const arena = (o, d = {}) => sdk.api.arena(o, myName() ? { ...d, name: myName() } : d);
  const errText = e => (e && e.message) || 'Something went wrong. Try again.';
  function status(text) { $('frStatus').textContent = text ? t(text) : ''; }
  let toastTimer = 0;
  function toast(text, good = true) {
    const x = $('frToast'); x.textContent = t(text); x.className = 'fr-toast on' + (good ? '' : ' bad');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { x.className = 'fr-toast'; }, 3400);
  }
  async function act(fn, ok, reload = true) {
    try { const r = await fn(); if (ok) toast(typeof ok === 'function' ? ok(r) : ok); if (reload) await load(); return r; }
    catch (e) { toast(errText(e), false); return null; }
  }
  const lang = () => window.CardLocales?.get?.() || 'en';
  function ago(at) {
    if (!at) return '';
    const s = Math.max(0, (now() - at) / 1000);
    try {
      const f = new Intl.RelativeTimeFormat(lang(), { numeric: 'auto', style: 'short' });
      if (s < 60) return t('just now');
      if (s < 3600) return f.format(-Math.floor(s / 60), 'minute');
      if (s < 86400) return f.format(-Math.floor(s / 3600), 'hour');
      if (s < 86400 * 30) return f.format(-Math.floor(s / 86400), 'day');
      return new Date(at).toLocaleDateString(lang(), { month: 'short', day: 'numeric' });
    } catch (_) { return new Date(at).toLocaleString(); }
  }
  function clock(ms) { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  function left(ms) {
    const s = Math.max(0, Math.floor(ms / 1000)), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
    const u = (n, k) => { try { return new Intl.NumberFormat(lang(), { style: 'unit', unit: k, unitDisplay: 'narrow' }).format(n); } catch (_) { return n + k[0]; } };
    return d ? u(d, 'day') + ' ' + u(h, 'hour') : h ? u(h, 'hour') + ' ' + u(m, 'minute') : u(Math.max(1, m), 'minute');
  }
  const initial = n => esc((Array.from(String(n || '?').trim())[0] || '?').toUpperCase());
  const hue = tag => parseInt(String(tag || '0').slice(0, 4), 16) % 360;
  const face = (f, size = '') => `<span class="fr-face ${size} ${f.status || ''}" style="--h:${hue(f.tag)}" aria-hidden="true">${initial(f.name)}</span>`;

  // ---- dialogs -----------------------------------------------------------------------------
  const dlg = $('frDialog');
  function openDialog(html, bind) { $('frDialogBody').innerHTML = html; if (!dlg.open) dlg.showModal(); bind && bind($('frDialogBody')); }
  const closeDialog = () => dlg.open && dlg.close();
  $('frDialogX').onclick = closeDialog;
  dlg.addEventListener('click', e => { if (e.target === dlg) closeDialog(); });

  // ---- sign-in ----------------------------------------------------------------------------------
  function guest(text, retry = false) {
    $('frLoading').hidden = true; $('frApp').hidden = true; $('frGuest').hidden = false; $('frMe').hidden = true;
    if (text) $('frGuestText').textContent = t(text);
    $('frSignIn').hidden = retry; $('frRetry').hidden = !retry;
    status('');
  }
  $('frRetry').onclick = () => start();
  async function start() {
    if (!window.CARD_UNIVERSE_API?.url || !window.CUCloud) return guest('Friends need the Card Universe account server.', true);
    status('Connecting to your account…');
    try { sdk = await (window.CUCloud.ensureConnection?.() || window.CUCloud.connection); } catch (_) { sdk = null; }
    if (!sdk) return guest('Can’t reach your account right now. Check your internet and try again.', true);
    authOff?.();
    authOff = sdk.A.onAuthStateChanged(sdk.auth, u => {
      eventsOff?.(); eventsOff = null;
      if (!u) { uid = null; return guest('Sign in to see which friends are online, challenge them and watch your replays.'); }
      if (!u.emailVerified) { uid = null; guest('Verify your email to use friends. Open the link we sent you, then come back.'); $('frSignIn').textContent = t('Open account'); return; }
      uid = u.uid; data = null; recent = null; club = null; dms = null;
      $('frGuest').hidden = true;
      eventsOff = sdk.api.events.subscribe(ev => {
        if (ev.t === 'resync') schedule(0, true);
        else if (ev.t === 'presence' || ev.t === 'arena') schedule(ev.t === 'presence' ? 300 : 800);
        else if (ev.t === 'history' && tab === 'recent') schedule(1500, true);
        else if (ev.t === 'dm') dmChanged();
      });
      load(true);
    });
  }
  function schedule(delay, all = false) {
    if (all) schedule.all = true;
    if (timer) return;
    const wait = Math.max(delay, 2500 - (Date.now() - lastLoad));
    timer = setTimeout(() => { timer = 0; const a = schedule.all; schedule.all = false; load(false, a); }, Math.max(0, wait));
  }
  setInterval(() => { if (uid && document.visibilityState !== 'hidden' && Date.now() - lastLoad > 59000) load(false, true); else if (data) tickTimes(); }, 15000);
  window.addEventListener('online', () => uid && schedule(0, true));
  async function load(first = false, all = first) {
    if (!sdk || !uid || loading) return;
    loading = true; lastLoad = Date.now();
    try {
      let r = await call('GET', '/v1/social/friends');
      if (r.missing) { await arena('init'); r = await call('GET', '/v1/social/friends'); }
      data = r;
      if (all || first || tab === 'recent') loadRecent();
      if (all || first) { loadClub(); loadDms(); }
      status('');
      render(first);
    } catch (e) {
      if (!data) guest(errText(e), true); else status(errText(e));
    } finally { loading = false; }
  }
  async function loadRecent() { try { recent = await call('GET', '/v1/social/recent'); if (tab === 'recent') renderRecent(); } catch (_) {} }
  async function loadClub() { try { club = await call('GET', '/v1/social/club'); renderClub(); } catch (_) {} }
  async function loadDms() { try { dms = await call('GET', '/v1/dm'); badges(); if (tab === 'messages' && !dmTag) renderDmHome(); } catch (_) {} }
  function dmChanged() {
    clearTimeout(dmTimer);
    dmTimer = setTimeout(() => { loadDms(); if (dmTag && tab === 'messages') loadThread(); }, 400);
  }

  // ---- layout ------------------------------------------------------------------------------------
  function setTab(name, push = true) {
    if (!TABS[name]) name = 'friends';
    tab = name;
    for (const b of $('frTabs').querySelectorAll('button')) { const on = b.dataset.tab === name; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); }
    for (const [k, id] of Object.entries(TABS)) $(id).hidden = k !== name;
    if (push && location.hash !== '#' + name) history.replaceState(null, '', name === 'friends' ? location.pathname + location.search : '#' + name);
    if (name === 'recent') { if (!recent) loadRecent(); renderRecent(); }
    if (name === 'messages') { if (!dmTag) renderDmHome(); }
    if (name === 'inbox') renderInbox();
    if (name === 'activity') renderActivity();
    if (name === 'invite') window.CUInvites?.render($('frPanelInvite'));
  }
  $('frTabs').addEventListener('click', e => { const b = e.target.closest('button[data-tab]'); if (b) { if (b.dataset.tab === 'messages') closeThread(); setTab(b.dataset.tab); } });
  window.addEventListener('hashchange', () => setTab(location.hash.slice(1) || 'friends', false));
  function render(first) {
    $('frLoading').hidden = true; $('frApp').hidden = false;
    renderMe();
    if (first) setTab(location.hash.slice(1) || 'friends', false);
    renderFriends();
    if (tab === 'inbox') renderInbox();
    if (tab === 'activity') renderActivity();
    if (tab === 'recent') renderRecent();
    badges();
  }
  function badges() {
    if (!data) return;
    const inbox = data.challenges.length + data.requests.length, online = data.friends.filter(f => f.status !== 'offline').length;
    const b = $('frInboxBadge'); b.hidden = !inbox; b.textContent = inbox;
    const o = $('frOnline'); o.hidden = !online; o.textContent = online;
    const d = $('frDmBadge'), n = dms?.unread || 0; d.hidden = !n; d.textContent = n > 99 ? '99+' : n;
  }
  function renderMe() {
    const s = data.me.settings, b = $('frMe');
    b.hidden = false;
    $('frMeDot').className = 'cu-dot ' + (s.offline ? 'offline' : 'online');
    $('frMeText').textContent = s.offline ? t('Appear offline') : t('Online');
  }
  // Countdowns and "last seen" text move without a reload.
  function tickTimes() {
    for (const e of document.querySelectorAll('[data-until]')) e.textContent = clock(Number(e.dataset.until) - now());
    for (const e of document.querySelectorAll('[data-ago]')) e.textContent = ago(Number(e.dataset.ago));
  }
  setInterval(() => { if (document.visibilityState !== 'hidden' && document.querySelector('[data-until]')) { tickTimes(); const gone = [...document.querySelectorAll('[data-until]')].some(e => Number(e.dataset.until) <= now()); if (gone) schedule(0); } }, 1000);

  // ---- club week ------------------------------------------------------------------------------------
  function renderClub() {
    const box = $('frClub');
    if (!club) { box.hidden = true; return; }
    box.hidden = false;
    if (!club.club) {
      box.className = 'fr-club fr-club-empty';
      box.innerHTML = `<div><span class="fr-overline">${esc(t('CLUB COMPETITION'))}</span><strong>${esc(t('Join a club and climb the weekly ranking together'))}</strong></div><a class="fr-btn fr-gold" href="clubs.html">🛡️ ${esc(t('Find a club'))}</a>`;
      return;
    }
    const c = club.club, a = M?.PALETTE?.[c.colors?.[0]] || '#2f8f5b', b = M?.PALETTE?.[c.colors?.[1]] || '#e5c582';
    const gapPct = club.above ? Math.max(6, Math.min(100, Math.round(100 * club.weekXp / Math.max(1, club.above.weekXp)))) : 100;
    const medal = ['🥇', '🥈', '🥉'];
    box.className = 'fr-club';
    box.style.setProperty('--cl-a', a); box.style.setProperty('--cl-b', b);
    box.innerHTML = `<a class="fr-club-link" href="clubs.html" aria-label="${esc(t('Open your club'))}"></a>
      <div class="fr-club-emblem">${M ? M.svg(c.emblem, c.colors, { level: c.level, size: 64 }) : '🛡️'}</div>
      <div class="fr-club-copy"><span class="fr-overline">${esc(t('YOUR CLUB THIS WEEK'))}</span><strong>${user(c.name)}</strong>
        <div class="fr-club-stats"><span class="fr-place">${club.place ? (medal[club.place - 1] || '#' + club.place) : '—'}<small>${esc(t('place'))}</small></span><span><b>${num(club.weekXp)}</b> XP</span><span>${esc(fmt('You: {0} XP', num(club.myXp)))}</span><span>⏳ ${esc(left(club.weekEnds - now()))}</span></div>
        <div class="fr-club-race"><i style="width:${gapPct}%"></i></div>
        <small class="fr-muted">${club.above ? '🎯 ' + user(club.above.name) + ' · ' + esc(fmt('{0} XP ahead of your club', num(club.above.gap))) : club.place === 1 ? esc(t('Your club leads this week!')) : esc(t('Finish matches and quests to score XP for your club.'))}</small></div>
      <ol class="fr-club-top">${(club.top || []).map((x, i) => `<li class="${x.id === c.id ? 'me' : ''}"><span>${medal[i]}</span>${user(x.name)}<b>${num(x.weekXp)}</b></li>`).join('')}</ol>`;
  }

  // ---- friends ------------------------------------------------------------------------------------------
  // What a friend is doing, from the page their app shows (an allow-list kept by the server).
  const SOLO = { uno: 'uno', solitaire: 'solitaire', poker: 'poker' };
  function statusLine(f) {
    const a = f.activity || {};
    if (f.status === 'playing') {
      if (a.k === 'puzzles') return '🧩 ' + t('Solving puzzles');
      if (a.k === 'tutorial') return '🎓 ' + t('Learning a game');
      const g = a.g || SOLO[a.k] || null;
      const where = a.k === 'arena' ? (a.mode === 'ranked' ? t('Ranked Arena') : a.mode === 'tournament' || a.mode === 'weekend' ? t('Arena cup') : t('Arena')) : a.k === 'party' ? t('Party room') : '';
      return '🎮 ' + (g ? fmt('Playing {0}', gname(g)) : t('In a game')) + (where ? ' · ' + where : '');
    }
    if (f.status === 'online') {
      const PL = { arena: 'In the Arena lobby', clubs: 'Looking at clubs', library: 'Choosing a game', review: 'Reviewing a match' };
      return PL[a.k] ? t(PL[a.k]) : t('Online');
    }
    return f.lastSeen ? `<span>${esc(t('Last seen'))}</span> <span data-ago="${f.lastSeen}">${esc(ago(f.lastSeen))}</span>` : esc(t('Offline'));
  }
  function friendCard(f) {
    const chips = [];
    if (f.favorite) chips.push(`<span class="fr-chip">${gicon(f.favorite)} ${esc(gname(f.favorite))}</span>`);
    if (f.club) chips.push(`<span class="fr-chip">${M ? M.svg(f.club.emblem, f.club.colors, { level: f.club.level, size: 18 }) : '🛡️'} ${user(f.club.name)}</span>`);
    if (f.played) chips.push(`<span class="fr-chip fr-chip-dim">${esc(fmt('{0} Arena matches', num(f.played)))}</span>`);
    const line = f.status === 'offline' ? statusLine(f) : esc(statusLine(f));
    // 7.4: the friend's equipped title under the name and banner behind the card (cosmetics.js).
    const C = window.CUCosmetics, look = C?.cleanLook?.(f.look);
    const title = look && C.titleChip ? C.titleChip(look.title, 'cu-badge-chip') : '';
    const banner = look && C.bannerArt ? C.bannerArt(look.banner) : '';
    const rarity = banner && window.CURarity ? ` data-banner-rarity="${esc(window.CURarity.of('banner:' + look.banner))}"` : '';
    return `<article class="fr-card ${f.status}${banner ? ' cu-has-banner' : ''}" data-tag="${esc(f.tag)}"${rarity}>${banner ? `<span class="cu-badge-banner" aria-hidden="true">${banner}</span>` : ''}${face(f)}
      <div class="fr-card-copy"><strong>${user(f.name)}${f.pinned ? ' <span class="fr-pin" title="' + esc(t('Pinned')) + '">📌</span>' : ''}</strong>${title ? `<span class="cu-badge-title">${title}</span>` : ''}<small class="fr-line">${line}</small>${chips.length ? `<div class="fr-chips">${chips.join('')}</div>` : ''}</div>
      <div class="fr-card-actions"><button type="button" class="fr-btn fr-gold" data-act="challenge">⚔️ <span>${esc(t('Challenge'))}</span></button><a class="fr-btn fr-icon" href="lounge.html?visit=${encodeURIComponent(f.tag)}" aria-label="${esc(fmt('Visit {0}’s lounge', f.name))}" title="${esc(t('Visit lounge'))}">🏠</a><button type="button" class="fr-btn fr-icon" data-act="more" aria-label="${esc(fmt('More for {0}', f.name))}">⋯</button></div></article>`;
  }
  function renderFriends() {
    const box = $('frList'), q = $('frSearch').value.trim().toLowerCase();
    const list = data.friends.filter(f => !q || f.name.toLowerCase().includes(q));
    if (!data.friends.length) {
      box.innerHTML = `<div class="fr-empty"><div class="fr-empty-art" aria-hidden="true">👫</div><h3>${esc(t('No friends yet'))}</h3><p class="fr-muted">${esc(t('Add players by name or friend code, or share your invite link. Friends see when you are online and can challenge you.'))}</p><button type="button" class="fr-btn fr-gold" id="frEmptyAdd">➕ ${esc(t('Add friend'))}</button></div>`;
      $('frEmptyAdd').onclick = addFriend;
      return;
    }
    const by = s => list.filter(f => !f.pinned && f.status === s).sort((a, b) => a.name.localeCompare(b.name));
    const pinned = list.filter(f => f.pinned);
    const offline = by('offline').sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0));
    const sec = (title, icon, items) => items.length ? `<h4>${icon} ${esc(t(title))} <small>${items.length}</small></h4><div class="fr-cards">${items.map(friendCard).join('')}</div>` : '';
    box.innerHTML = (list.length ? '' : `<p class="fr-muted fr-empty-line">${esc(t('No friend matches your search.'))}</p>`) +
      sec('Pinned', '📌', pinned) + sec('Online', '🟢', by('online')) + sec('In a game', '🎮', by('playing')) + sec('Offline', '⚫', offline);
  }
  $('frSearch').oninput = () => data && renderFriends();
  $('frList').addEventListener('click', e => {
    const b = e.target.closest('button[data-act]'), card = e.target.closest('.fr-card');
    if (!b || !card) return;
    const f = data.friends.find(x => x.tag === card.dataset.tag);
    if (!f) return;
    if (b.dataset.act === 'challenge') challengeSheet(f);
    else moreSheet(f);
  });
  $('frAdd').onclick = () => addFriend();

  function moreSheet(f) {
    openDialog(`<div class="fr-sheet-head">${face(f, 'big')}<div><h2>${user(f.name)}</h2><small class="fr-muted">${f.status === 'offline' ? statusLine(f) : esc(statusLine(f))}</small></div></div>
      <div class="fr-sheet-actions">
        <button type="button" class="fr-btn fr-gold" data-x="challenge">⚔️ ${esc(t('Challenge to a match'))}</button>
        <button type="button" class="fr-btn" data-x="party">🎉 ${esc(t('Invite to a party room'))}</button>
        <button type="button" class="fr-btn" data-x="dm">💬 ${esc(t('Message'))}</button>
        <a class="fr-btn" href="arena.html?profile=${esc(f.tag)}">👤 ${esc(t('View profile'))}</a>
        <button type="button" class="fr-btn" data-x="pin">${f.pinned ? '📌 ' + esc(t('Unpin')) : '📌 ' + esc(t('Pin to the top'))}</button>
        <button type="button" class="fr-btn fr-danger" data-x="remove">✖ ${esc(t('Remove friend'))}</button>
        <button type="button" class="fr-btn fr-danger" data-x="block">⛔ ${esc(t('Block'))}</button>
      </div>`, root => {
      root.onclick = async e => {
        const x = e.target.closest('[data-x]')?.dataset.x;
        if (!x) return;
        if (x === 'challenge') return challengeSheet(f);
        if (x === 'party') { closeDialog(); location.href = 'party.html?cuInvite=' + f.tag + '&n=' + encodeURIComponent(f.name); return; }
        if (x === 'dm') { closeDialog(); setTab('messages'); openThread(f.tag, f.name); return; }
        if (x === 'pin') { closeDialog(); return act(() => op('pin', { tag: f.tag, on: !f.pinned }), f.pinned ? 'Unpinned.' : 'Pinned to the top.'); }
        if (x === 'remove') { if (!confirm(fmt('Remove {0} from your friends?', f.name))) return; closeDialog(); return act(() => op('remove', { tag: f.tag }), 'Friend removed.'); }
        if (x === 'block') { if (!confirm(fmt('Block {0}? You will no longer be friends, and they can’t message, challenge or invite you.', f.name))) return; closeDialog(); return act(() => op('block', { tag: f.tag }), 'Player blocked.'); }
      };
    });
  }
  function challengeSheet(f) {
    const games = data.games || [];
    const busy = data.me.busy;
    openDialog(`<div class="fr-sheet-head">${face(f, 'big')}<div><span class="fr-overline">${esc(t('CHALLENGE'))}</span><h2>${user(f.name)}</h2><small class="fr-muted">${esc(fmt('Your friend has {0} to answer.', left(data.challengeTtl)))}</small></div></div>
      <h4>${esc(t('Arena duel'))}</h4>${busy ? `<p class="fr-note">${esc(t('Finish your current Arena match or search first.'))}</p>` : ''}
      <div class="fr-games">${games.map(g => `<button type="button" class="fr-game" data-game="${esc(g)}" ${busy ? 'disabled' : ''}><span>${gicon(g)}</span>${esc(gname(g))}</button>`).join('')}</div>
      <h4>${esc(t('Party room'))}</h4><p class="fr-muted">${esc(t('Opens a private room with every party game, up to 6 players. Your friend gets the room code.'))}</p>
      <button type="button" class="fr-btn fr-wide" data-party="1">🎉 ${esc(t('Open a room and invite'))}</button><p class="fr-error" role="alert"></p>`, root => {
      root.onclick = async e => {
        const g = e.target.closest('[data-game]'), p = e.target.closest('[data-party]');
        if (p) { location.href = 'party.html?cuInvite=' + f.tag + '&n=' + encodeURIComponent(f.name); return; }
        if (!g || g.disabled) return;
        for (const b of root.querySelectorAll('button')) b.disabled = true;
        try {
          await op('challenge', { tag: f.tag, kind: 'arena', game: g.dataset.game });
          closeDialog(); toast(fmt('Challenge sent to {0}.', f.name)); setTab('inbox'); load();
        } catch (err) { root.querySelector('.fr-error').textContent = t(errText(err)); for (const b of root.querySelectorAll('button')) b.disabled = busy && !!b.dataset.game; }
      };
    });
  }

  // ---- add friends -----------------------------------------------------------------------------------------
  const inviteUrl = code => { const u = new URL('arena.html', location.href); u.search = '?friend=' + code; u.hash = ''; return u.href; };
  function addFriend() {
    openDialog(`<h2>${esc(t('Add friend'))}</h2>
      <label class="fr-field"><span>${esc(t('Find a player by name'))}</span><input id="frFind" type="search" maxlength="24" autocomplete="off" placeholder="${esc(t('At least 2 letters'))}"></label><div id="frFound" class="fr-found"></div>
      <label class="fr-field"><span>${esc(t('Or enter their friend code'))}</span><div class="fr-row"><input id="frCode" maxlength="12" autocomplete="off" placeholder="A1B2C3D4E5F6" class="fr-mono"><button type="button" class="fr-btn fr-gold" id="frCodeSend">${esc(t('Send'))}</button></div></label>
      <div class="fr-invite"><div><span class="fr-overline">${esc(t('YOUR INVITE'))}</span><p class="fr-muted">${esc(t('Friends who open your link or scan the code are added right away.'))}</p><p>${esc(t('Friend code'))}: <b class="fr-mono" id="frMyCode">${esc(data.me.code || '—')}</b></p><div class="fr-row"><button type="button" class="fr-btn fr-gold" id="frShare">🔗 ${esc(t('Share invite link'))}</button></div><small class="fr-muted" id="frLinkNote"></small></div><canvas id="frQr" class="fr-qr" width="120" height="120" hidden aria-label="${esc(t('Invite QR code'))}"></canvas></div>
      <p class="fr-error" role="alert" id="frAddErr"></p>`, root => {
      const err = root.querySelector('#frAddErr');
      let q = 0;
      root.querySelector('#frFind').oninput = e => {
        clearTimeout(q);
        const v = e.target.value.trim();
        const box = root.querySelector('#frFound');
        if (v.length < 2) { box.innerHTML = ''; return; }
        q = setTimeout(async () => {
          try {
            const r = await sdk.api.findPlayers(v);
            const rows = (r.rows || []).filter(p => !p.blocked).slice(0, 8);
            box.innerHTML = rows.length ? rows.map(p => `<div class="fr-found-row"><span class="fr-face small" style="--h:${hue(p.tag)}">${initial(p.name)}</span>${user(p.name, 'fr-grow')}${p.friend ? `<small class="fr-muted">${esc(t('Friend'))}</small>` : p.requested ? `<small class="fr-muted">${esc(t('Request sent'))}</small>` : `<button type="button" class="fr-btn" data-req="${esc(p.tag)}">${esc(t('Add'))}</button>`}</div>`).join('') : `<p class="fr-muted">${esc(t('No players found.'))}</p>`;
          } catch (x) { box.innerHTML = `<p class="fr-muted">${esc(t(errText(x)))}</p>`; }
        }, 350);
      };
      root.querySelector('#frFound').onclick = async e => {
        const b = e.target.closest('[data-req]'); if (!b) return;
        b.disabled = true;
        try { const r = await op('request', { tag: b.dataset.req }); b.textContent = r.friends ? '✓ ' + t('Friends') : '✓ ' + t('Sent'); load(); }
        catch (x) { b.disabled = false; err.textContent = t(errText(x)); }
      };
      root.querySelector('#frCodeSend').onclick = async () => {
        const c = root.querySelector('#frCode').value.toUpperCase().replace(/[^0-9A-F]/g, '');
        if (c.length !== 12) { err.textContent = t('Enter a valid 12-character friend code.'); return; }
        try { const r = await arena('friendRequest', { code: c }); toast(r?.data?.friends || r?.friends ? 'You are now friends!' : 'Friend request sent.'); closeDialog(); load(); }
        catch (x) { err.textContent = t(errText(x)); }
      };
      const share = root.querySelector('#frShare');
      share.disabled = true;
      (async () => {
        try {
          const r = inviteLink && inviteLink.expires > now() ? inviteLink : await arena('friendLink', { device: window.CUInvites?.device?.() });
          const l = r?.data?.code ? r.data : r;
          if (!l?.code) throw Error('');
          inviteLink = l; share.disabled = false;
          root.querySelector('#frLinkNote').textContent = fmt('Works until {0}. Share it only with people you know.', new Date(l.expires).toLocaleDateString(lang(), { weekday: 'short', month: 'short', day: 'numeric' }));
          const cv = root.querySelector('#frQr');
          if (window.drawInviteQR) { window.drawInviteQR(cv, inviteUrl(l.code)); cv.hidden = false; }
        } catch (_) { root.querySelector('#frLinkNote').textContent = t('Your invite link isn’t available right now.'); }
      })();
      share.onclick = async () => {
        if (!inviteLink) return;
        const url = inviteUrl(inviteLink.code), text = fmt('{0} invited you to be friends in Card Universe.', myName() || data.me.name || t('A friend'));
        if (navigator.share) { try { await navigator.share({ title: 'Card Universe', text, url }); return; } catch (e) { if (e?.name === 'AbortError') return; } }
        try { await navigator.clipboard.writeText(url); toast('Invite link copied. Paste it in a message to your friend.'); } catch (_) { prompt(t('Copy your invite link'), url); }
      };
      root.querySelector('#frFind').focus();
    });
  }

  // ---- inbox ----------------------------------------------------------------------------------------------
  function renderInbox() {
    if (!data) return;
    const box = $('frPanelInbox'), parts = [];
    const ch = data.challenges, out = data.outgoing, rq = data.requests, sent = data.sent;
    const what = x => x.kind === 'party' ? (x.game ? fmt('Party room · {0}', gname(x.game)) : t('Party room')) : x.kind === 'table' ? fmt('Private table · {0}', gname(x.game)) : fmt('Arena duel · {0}', gname(x.game));
    if (ch.length) parts.push(`<h4>⚔️ ${esc(t('Challenges'))}</h4>` + ch.map(x => `<article class="fr-invite-card" data-tag="${esc(x.tag)}" data-kind="${esc(x.kind)}"><span class="fr-invite-icon">${x.kind === 'party' ? '🎉' : gicon(x.game)}</span><div class="fr-grow"><strong>${user(x.name)}</strong><small>${esc(what(x))} · ⏳ <span data-until="${x.expires}">${clock(x.expires - now())}</span></small></div><div class="fr-row"><button type="button" class="fr-btn fr-gold" data-ans="1">${esc(t('Accept'))}</button><button type="button" class="fr-btn" data-ans="0">${esc(t('Decline'))}</button></div></article>`).join(''));
    if (out.length) parts.push(`<h4>📤 ${esc(t('Sent challenges'))}</h4>` + out.map(x => { const f = data.friends.find(y => y.tag === x.tag); return `<article class="fr-invite-card out" data-tag="${esc(x.tag)}"><span class="fr-invite-icon">${x.kind === 'party' ? '🎉' : gicon(x.game)}</span><div class="fr-grow"><strong>${user(f?.name || 'Player')}</strong><small>${esc(what(x))} · ${esc(t('waiting'))} <span data-until="${x.expires}">${clock(x.expires - now())}</span></small></div><button type="button" class="fr-btn" data-withdraw="1">${esc(t('Withdraw'))}</button></article>`; }).join(''));
    if (rq.length) parts.push(`<h4>🤝 ${esc(t('Friend requests'))}</h4>` + rq.map(x => `<article class="fr-invite-card" data-tag="${esc(x.tag)}"><span class="fr-face small" style="--h:${hue(x.tag)}">${initial(x.name)}</span><div class="fr-grow"><strong>${user(x.name)}</strong>${x.at ? `<small data-ago="${x.at}">${esc(ago(x.at))}</small>` : ''}</div><div class="fr-row"><button type="button" class="fr-btn fr-gold" data-friend="1">${esc(t('Accept'))}</button><button type="button" class="fr-btn" data-friend="0">${esc(t('Decline'))}</button><button type="button" class="fr-btn fr-icon fr-danger" data-blockreq="1" aria-label="${esc(t('Block'))}">⛔</button></div></article>`).join(''));
    if (sent.length) parts.push(`<h4>📨 ${esc(t('Requests you sent'))}</h4>` + sent.map(x => `<article class="fr-invite-card out" data-tag="${esc(x.tag)}"><span class="fr-face small" style="--h:${hue(x.tag)}">${initial(x.name)}</span><div class="fr-grow"><strong>${user(x.name)}</strong><small data-ago="${x.at}">${esc(ago(x.at))}</small></div><button type="button" class="fr-btn" data-cancel="1">${esc(t('Cancel'))}</button></article>`).join(''));
    if (data.blocked.length) parts.push(`<details class="fr-blocked"><summary>⛔ ${esc(fmt('Blocked players ({0})', data.blocked.length))}</summary>${data.blocked.map(x => `<div class="fr-found-row" data-tag="${esc(x.tag)}">${user(x.name, 'fr-grow')}<button type="button" class="fr-btn" data-unblock="1">${esc(t('Unblock'))}</button></div>`).join('')}</details>`);
    box.innerHTML = parts.join('') || `<div class="fr-empty"><div class="fr-empty-art" aria-hidden="true">📭</div><h3>${esc(t('Nothing waiting'))}</h3><p class="fr-muted">${esc(t('Challenges, party invitations and friend requests appear here. Challenges expire after 5 minutes.'))}</p></div>`;
  }
  $('frPanelInbox').addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    const row = b.closest('[data-tag]'), tag = row?.dataset.tag; if (!tag) return;
    b.disabled = true;
    if (b.dataset.ans !== undefined) {
      const kind = row.dataset.kind, yes = b.dataset.ans === '1';
      const r = await act(() => op('respond', { tag, kind, accept: yes }), yes ? null : 'Declined.', !yes);
      if (!r || !yes) return;
      if (kind === 'party' && r.party) { try { sessionStorage.setItem('cu-social-join', r.party); } catch (_) {} location.href = 'party.html?join=' + r.party + (r.game ? '&game=' + encodeURIComponent(r.game) : ''); }
      else location.href = 'arena.html#play';
      return;
    }
    if (b.dataset.withdraw) return act(() => op('withdraw', { tag }), 'Challenge withdrawn.');
    if (b.dataset.friend !== undefined) return act(() => op('answer', { tag, accept: b.dataset.friend === '1' }), b.dataset.friend === '1' ? 'You are now friends!' : 'Request declined.');
    if (b.dataset.blockreq) { if (!confirm(t('Block this player? They can’t send you requests or messages.'))) { b.disabled = false; return; } return act(() => op('block', { tag }), 'Player blocked.'); }
    if (b.dataset.cancel) return act(() => op('cancel', { tag }), 'Request cancelled.');
    if (b.dataset.unblock) return act(() => op('unblock', { tag }), 'Player unblocked.');
  });

  // ---- messages ---------------------------------------------------------------------------------------------
  function renderDmHome() {
    const box = $('frDmHome');
    $('frDmThread').hidden = true; box.hidden = false;
    if (!dms) { box.innerHTML = `<p class="fr-muted">${esc(t('Loading messages…'))}</p>`; return; }
    const online = new Map((data?.friends || []).map(f => [f.tag, f.status]));
    const rows = dms.rows || [];
    box.innerHTML = `<p class="fr-muted fr-small">${esc(t('Private messages with players. Links, emails and phone numbers can’t be sent. Messages are kept for 30 days.'))}</p>` + (rows.length ? `<div class="fr-dm-list">${rows.map(r => `<button type="button" class="fr-dm-row ${r.unread ? 'unread' : ''}" data-tag="${esc(r.tag)}" data-name="${esc(r.name)}">${face({ tag: r.tag, name: r.name, status: online.get(r.tag) || '' })}<span class="fr-grow"><strong>${user(r.name)}</strong><small>${r.last ? (r.last.mine ? esc(t('You')) + ': ' : '') + user(r.last.text) : ''}</small></span><span class="fr-dm-meta"><small data-ago="${r.last?.at || 0}">${esc(ago(r.last?.at))}</small>${r.unread ? `<b class="fr-badge">${r.unread}</b>` : ''}</span></button>`).join('')}</div>` :
      `<div class="fr-empty"><div class="fr-empty-art" aria-hidden="true">💬</div><h3>${esc(t('No messages yet'))}</h3><p class="fr-muted">${esc(t('Open a friend and choose Message to start a conversation.'))}</p></div>`);
  }
  $('frDmHome').addEventListener('click', e => { const b = e.target.closest('[data-tag]'); if (b) openThread(b.dataset.tag, b.dataset.name); });
  function openThread(tag, name) {
    dmTag = tag; dmPeer = null;
    $('frDmHome').hidden = true; $('frDmThread').hidden = false;
    $('frDmName').textContent = name || t('Player'); $('frDmState').textContent = '';
    $('frDmLog').innerHTML = `<p class="fr-muted">${esc(t('Loading messages…'))}</p>`;
    $('frDmNote').hidden = true; $('frDmForm').hidden = false;
    loadThread();
  }
  function closeThread() { dmTag = null; dmPeer = null; renderDmHome(); }
  $('frDmBack').onclick = () => { closeThread(); loadDms(); };
  async function loadThread() {
    const tag = dmTag;
    if (!tag) return;
    try {
      const r = await call('GET', '/v1/dm/' + tag);
      if (dmTag !== tag) return;
      const d = r.data || r;
      dmPeer = d.peer;
      $('frDmName').textContent = d.peer.name;
      const f = data?.friends.find(x => x.tag === tag);
      $('frDmState').textContent = f ? (f.status === 'offline' ? t('Offline') : f.status === 'playing' ? t('In a game') : t('Online')) : d.peer.friend ? t('Friend') : '';
      const log = $('frDmLog'), atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
      log.innerHTML = d.rows.length ? d.rows.map(m => `<div class="fr-msg ${m.mine ? 'mine' : ''}"><p data-user-text>${esc(m.text)}</p><small>${esc(new Date(m.at).toLocaleTimeString(lang(), { hour: '2-digit', minute: '2-digit' }))}</small></div>`).join('') : `<p class="fr-muted fr-center">${esc(t('Say hello!'))}</p>`;
      if (atEnd || !log.dataset.loaded) log.scrollTop = log.scrollHeight;
      log.dataset.loaded = '1';
      $('frDmForm').hidden = !d.peer.canSend;
      $('frDmNote').hidden = d.peer.canSend; $('frDmNote').textContent = d.peer.reason ? t(d.peer.reason) : '';
      loadDms();
    } catch (e) { $('frDmLog').innerHTML = `<p class="fr-muted">${esc(t(errText(e)))}</p>`; }
  }
  $('frDmForm').onsubmit = async e => {
    e.preventDefault();
    const input = $('frDmText'), text = input.value.trim();
    if (!text || !dmTag) return;
    $('frDmSend').disabled = true;
    try { await sdk.api.sendMessage(dmTag, text); input.value = ''; await loadThread(); }
    catch (x) { toast(errText(x), false); }
    finally { $('frDmSend').disabled = false; input.focus(); }
  };
  $('frDmMore').onclick = () => {
    if (!dmTag) return;
    const f = data?.friends.find(x => x.tag === dmTag);
    if (f) return moreSheet(f);
    const name = dmPeer?.name || $('frDmName').textContent;
    openDialog(`<h2>${user(name)}</h2><div class="fr-sheet-actions"><a class="fr-btn" href="arena.html?profile=${esc(dmTag)}">👤 ${esc(t('View profile'))}</a>${dmPeer && !dmPeer.friend && !dmPeer.asked && !dmPeer.blocked ? `<button type="button" class="fr-btn fr-gold" data-x="add">➕ ${esc(t('Add friend'))}</button>` : ''}${dmPeer?.blocked ? `<button type="button" class="fr-btn" data-x="unblock">${esc(t('Unblock'))}</button>` : `<button type="button" class="fr-btn fr-danger" data-x="block">⛔ ${esc(t('Block'))}</button>`}</div>`, root => {
      root.onclick = e => {
        const x = e.target.closest('[data-x]')?.dataset.x; if (!x) return;
        closeDialog();
        const tag = dmTag;
        if (x === 'add') act(() => op('request', { tag }), 'Friend request sent.').then(loadThread);
        if (x === 'block') act(() => op('block', { tag }), 'Player blocked.').then(loadThread);
        if (x === 'unblock') act(() => op('unblock', { tag }), 'Player unblocked.').then(loadThread);
      };
    });
  };

  // ---- recent opponents -----------------------------------------------------------------------------------------
  function localGames() {
    try {
      const x = JSON.parse(localStorage.getItem('cu-coach-reviews-v1') || 'null');
      const list = x && x.v === 1 && Array.isArray(x.list) ? x.list : [];
      return list.filter(r => r && typeof r.id === 'string' && Array.isArray(r.names) && r.names.length > 1).slice(0, 10);
    } catch (_) { return []; }
  }
  function renderRecent() {
    const box = $('frPanelRecent');
    const OUT = { win: ['🏆', 'Won'], loss: ['✖', 'Lost'], draw: ['🤝', 'Draw'] };
    const rows = recent?.rows || [];
    let html = `<div class="fr-recent-head"><p class="fr-muted">${esc(t('Players from your latest Arena matches. Rematch within a minute of the end, add them as friends or report bad behaviour.'))}</p><a class="fr-btn" href="replay.html">🎬 ${esc(t('My replays'))}</a></div>`;
    if (!recent) html += `<p class="fr-muted">${esc(t('Loading…'))}</p>`;
    else if (!rows.length) html += `<div class="fr-empty"><div class="fr-empty-art" aria-hidden="true">⚔️</div><h3>${esc(t('No recent opponents'))}</h3><p class="fr-muted">${esc(t('Play an Arena match and your opponents appear here.'))}</p><a class="fr-btn fr-gold" href="arena.html">${esc(t('Open Arena'))}</a></div>`;
    else html += `<div class="fr-cards">${rows.map(r => {
      const o = OUT[r.outcome] || ['•', ''];
      const rm = r.rematch && r.rematch.until > now() ? r.rematch : null;
      const acts = [];
      if (rm) acts.push(`<button type="button" class="fr-btn fr-gold" data-rematch="${esc(r.match)}">${rm.mine ? '⏳ ' + esc(t('Waiting')) : '🔁 ' + esc(t('Rematch'))} <small data-until="${rm.until}">${clock(rm.until - now())}</small></button>`);
      if (r.friend) acts.push(`<button type="button" class="fr-btn" data-challenge="1">⚔️ ${esc(t('Challenge'))}</button>`);
      else if (!r.blocked) acts.push(r.requested ? `<span class="fr-chip fr-chip-dim">✓ ${esc(t('Request sent'))}</span>` : `<button type="button" class="fr-btn" data-addfriend="1">➕ ${esc(t('Add friend'))}</button>`);
      if (r.replay) acts.push(`<a class="fr-btn" href="replay.html?id=${esc(r.match)}">🎬 ${esc(t('Replay'))}</a>`);
      acts.push(`<button type="button" class="fr-btn fr-icon" data-report="1" aria-label="${esc(t('Report'))}" title="${esc(t('Report'))}">⚑</button>`);
      return `<article class="fr-card fr-recent ${esc(r.outcome)}" data-tag="${esc(r.tag)}" data-name="${esc(r.name)}" data-match="${esc(r.match)}">${face(r)}<div class="fr-card-copy"><strong>${user(r.name)}</strong><small class="fr-line"><span class="fr-outcome">${o[0]} ${esc(t(o[1]))}</span> · ${gicon(r.game)} ${esc(gname(r.game))} · <span data-ago="${r.at}">${esc(ago(r.at))}</span></small></div><div class="fr-card-actions fr-wrap">${acts.join('')}</div></article>`;
    }).join('')}</div>`;
    const local = localGames();
    if (local.length) html += `<h4>🎉 ${esc(t('Party and local games on this device'))}</h4><div class="fr-cards">${local.map(r => {
      const opp = r.names.filter((_, i) => i !== (r.seat || 0)).slice(0, 5);
      return `<a class="fr-card fr-local" href="review.html?id=${encodeURIComponent(r.id)}"><span class="fr-face" style="--h:${hue(r.id.replace(/[^0-9a-f]/g, '').slice(0, 4) || '0')}">${gicon(r.g)}</span><div class="fr-card-copy"><strong>${esc(gname(r.g))} · ${r.won ? '🏆 ' + esc(t('Won')) : esc(t('Played'))}</strong><small class="fr-line">${esc(t('With'))} ${opp.map(n => user(n)).join(', ')} · <span data-ago="${r.at}">${esc(ago(r.at))}</span></small></div><span class="fr-btn">📊 ${esc(t('Review'))}</span></a>`;
    }).join('')}</div>`;
    box.innerHTML = html;
  }
  $('frPanelRecent').addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    const row = b.closest('[data-tag]'); if (!row) return;
    const tag = row.dataset.tag, name = row.dataset.name;
    if (b.dataset.rematch) {
      b.disabled = true;
      try {
        const r = await op('rematch', { id: b.dataset.rematch });
        if (r.matched) { location.href = 'arena.html#play'; return; }
        toast('Rematch offered. It starts when your opponent accepts.'); loadRecent();
      } catch (x) { toast(errText(x), false); b.disabled = false; loadRecent(); }
      return;
    }
    if (b.dataset.challenge) { const f = data.friends.find(x => x.tag === tag); if (f) challengeSheet(f); return; }
    if (b.dataset.addfriend) { b.disabled = true; await act(() => op('request', { tag }), r => r?.friends ? 'You are now friends!' : 'Friend request sent.'); loadRecent(); return; }
    if (b.dataset.report) reportSheet(tag, name);
  });
  function reportSheet(tag, name) {
    openDialog(`<h2>${esc(t('Report player'))}</h2><p><b data-user-text>${esc(name)}</b></p><p class="fr-muted">${esc(t('Tell the moderators what happened. They see the game and time of your last match together. The player is not told who reported them.'))}</p>
      <div class="fr-reasons">${REASONS.map(([k, v], i) => `<label class="fr-radio"><input type="radio" name="frReason" value="${k}" ${i === 0 ? 'checked' : ''}><span>${esc(t(v))}</span></label>`).join('')}</div>
      <label class="fr-field"><span>${esc(t('Details (optional)'))}</span><textarea id="frReportNote" maxlength="200" rows="2" data-user-text></textarea></label>
      <p class="fr-error" role="alert"></p><button type="button" class="fr-btn fr-danger fr-wide" id="frReportSend">⚑ ${esc(t('Send report'))}</button>`, root => {
      root.querySelector('#frReportSend').onclick = async () => {
        const reason = root.querySelector('input[name=frReason]:checked')?.value, note = root.querySelector('#frReportNote').value;
        root.querySelector('#frReportSend').disabled = true;
        try { const r = await op('report', { tag, reason, note }); closeDialog(); toast(r.duplicate ? 'You already reported this player. Moderators will look at it.' : 'Thank you. Moderators will look at your report.'); }
        catch (x) { root.querySelector('.fr-error').textContent = t(errText(x)); root.querySelector('#frReportSend').disabled = false; }
      };
    });
  }

  // ---- activity -------------------------------------------------------------------------------------------------
  function achName(id) {
    const b = window.CUEconomy?.Achievements?.badges?.find(x => x.id === id);
    if (!b) return null;
    const n = window.CUEconomy.T ? window.CUEconomy.T(b.name, b.ru) : b.name;
    return (b.icon ? b.icon + ' ' : '') + n;
  }
  function renderActivity() {
    if (!data) return;
    const box = $('frPanelActivity'), feed = data.feed || [];
    const line = x => {
      if (x.k === 'arena') return ['🏆', fmt('won a {0} match in the Arena', gname(x.g))];
      if (x.k === 'win') return [gicon(x.g), fmt('won a game of {0}', gname(x.g))];
      if (x.k === 'ach') { const n = achName(x.x); return ['🏅', n ? fmt('unlocked “{0}”', n) : t('unlocked an achievement')]; }
      if (x.k === 'club') return ['🛡️', t('joined the club')];
      return ['✨', ''];
    };
    box.innerHTML = `<p class="fr-muted fr-small">${esc(data.me.settings.activity === 'nobody' ? t('Your activity is hidden. Friends don’t see your wins and achievements.') : t('What your friends did this week. Your friends see your wins and achievements too; you can hide them in your status settings.'))}</p>` +
      (feed.length ? `<ol class="fr-feed">${feed.map(x => { const [i, s] = line(x); return `<li><span class="fr-feed-icon">${i}</span><div><strong>${user(x.name)}</strong> ${esc(s)}${x.k === 'club' && x.club ? ' ' + user(x.club.name, 'fr-gold-text') : ''}<small data-ago="${x.at}">${esc(ago(x.at))}</small></div></li>`; }).join('')}</ol>` :
      `<div class="fr-empty"><div class="fr-empty-art" aria-hidden="true">✨</div><h3>${esc(t('All quiet for now'))}</h3><p class="fr-muted">${esc(t('When friends win matches, join clubs or unlock achievements, you’ll see it here.'))}</p></div>`);
  }

  // ---- my status and privacy ------------------------------------------------------------------------------------
  $('frMe').onclick = () => {
    if (!data) return;
    const s = data.me.settings;
    const seg = (name, opts, cur) => `<div class="fr-segments" data-seg="${name}">${opts.map(([v, l]) => `<button type="button" data-v="${v}" class="${String(cur) === v ? 'on' : ''}">${esc(t(l))}</button>`).join('')}</div>`;
    openDialog(`<h2>${esc(t('Your status'))}</h2><p class="fr-muted">${esc(t('Only your friends ever see your status. Blocked players and other players never do.'))}</p>
      <div class="fr-field"><span>${esc(t('Online status'))}</span>${seg('offline', [['false', '🟢 Show when I’m online'], ['true', '⚫ Appear offline']], s.offline)}</div>
      <div class="fr-field"><span>${esc(t('Activity'))}</span>${seg('activity', [['friends', 'Friends see what I play'], ['nobody', 'Hide my activity']], s.activity)}</div>
      <div class="fr-field"><span>${esc(t('Challenge notifications'))}</span>${seg('push', [['true', '🔔 On'], ['false', '🔕 Off']], s.push)}<small class="fr-muted">${esc(t('Notifications reach this device when push notifications are switched on in Settings.'))}</small></div>
      <div class="fr-field"><span>${esc(t('Who can message me'))}</span>${seg('dm', [['everyone', 'Everyone'], ['friends', 'Friends only']], data.me.dm)}</div>
      <p class="fr-muted fr-small">${esc(t('Your friend code'))}: <b class="fr-mono">${esc(data.me.code || '—')}</b></p><p class="fr-error" role="alert"></p>`, root => {
      root.onclick = async e => {
        const b = e.target.closest('[data-v]'); if (!b) return;
        const seg = b.closest('[data-seg]').dataset.seg, v = b.dataset.v;
        for (const x of b.parentNode.children) x.classList.toggle('on', x === b);
        try {
          if (seg === 'dm') { await arena('dmSetting', { who: v }); data.me.dm = v; }
          else { const r = await op('settings', { [seg]: v === 'true' ? true : v === 'false' ? false : v }); data.me.settings = r.settings; renderMe(); if (tab === 'activity') renderActivity(); }
        } catch (x) { root.querySelector('.fr-error').textContent = t(errText(x)); }
      };
    });
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();

// Card Universe 7.0 — player clubs page (clubs.html).
// Not to be confused with club.html/club.js, the personal Quests/Shop hub.
// Reads: GET /v1/clubs/home (everything for "my club" in one request),
// /v1/clubs/chat, /v1/clubs/board, /v1/clubs/list, /v1/clubs/view/<id>,
// /v1/clubs/players. Writes: POST /v1/clubs {op, data}. Realtime: the change
// feed ('club' for my club document and topic club:<id>, 'chat' for the club
// chat) plus a 30-second safety poll while the page is visible.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const E = window.CUEconomy, M = window.CUClubEmblem;
  const t = s => (window.CardLocales && window.CardLocales.t ? window.CardLocales.t(s) : s);
  const fmt = (s, ...a) => t(s).replace(/\{(\d)\}/g, (_, i) => a[i]);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const user = (s, cls = '') => `<span data-user-text class="${cls}">${esc(s)}</span>`;
  const num = n => Number(n || 0).toLocaleString();
  const emblem = (c, size, level) => M ? M.svg(c.emblem, c.colors, { level: level || c.level || 1, size }) : '';
  const ROLE = { owner: ['👑', 'Owner'], moderator: ['🛡️', 'Moderator'], member: ['', 'Member'] };
  const ACH = {
    level5: ['⭐', 'Rising club', 'Reach club level 5'], level10: ['🌟', 'Famous club', 'Reach club level 10'], level20: ['👑', 'Legendary club', 'Reach club level 20'],
    quests10: ['⚑', 'Quest crew', 'Complete 10 club quests'], quests50: ['🎯', 'Quest masters', 'Complete 50 club quests'], quests200: ['🏅', 'Quest legends', 'Complete 200 club quests'],
    matches100: ['🃏', 'Hundred hands', 'Members finish 100 matches'], matches1000: ['🎴', 'Thousand tables', 'Members finish 1,000 matches'], matches10000: ['🏛️', 'Card dynasty', 'Members finish 10,000 matches'],
    puzzles50: ['🧩', 'Puzzle club', 'Members solve 50 daily puzzles'], full: ['🏟️', 'Full roster', 'Have 30 members'],
    podium: ['🥉', 'On the podium', 'Finish a weekly competition in the top 3'], champion: ['🏆', 'Champions', 'Win a weekly competition'],
  };
  const QUEST = {
    matches: ['🃏', 'Finish {0} matches together'], wins: ['🏆', 'Win {0} matches together'], game: ['🎴', 'Finish {0} matches together'],
    gameWins: ['🥇', 'Win {0} matches together'], puzzles: ['🧩', 'Solve {0} daily puzzles together'], variety: ['🌈', 'Play {0} different games together'],
    arena: ['⚔️', 'Finish {0} Arena matches together'],
  };
  const PERKS = [[2, 'Room for 12 members'], [3, '3 new colours'], [5, '4 new emblems · bronze frame'], [7, '3 new colours'], [10, '4 new emblems · gold frame'], [11, 'Room for 30 members'], [15, 'Platinum frame'], [20, 'Animated mythic frame']];
  const REASONS = [['offensive', 'Offensive name or words'], ['spam', 'Spam or advertising'], ['cheating', 'Cheating'], ['harassment', 'Bullying or harassment'], ['other', 'Something else']];
  let sdk = null, uid = null, home = null, tab = null, chat = null, board = null, boardKind = 'weekly', found = null, friends = null, inviteList = null;
  let releaseTopic = null, topicClub = null, loadTimer = 0, lastLoad = 0, loading = false, chatUnread = 0, chatLoading = false, authOff = null, eventsOff = null;

  // ---- plumbing ---------------------------------------------------------------------
  const now = () => sdk?.api?.now?.() ?? Date.now();
  const myName = () => { try { return window.CUCosmetics?.profileName?.('') || ''; } catch (_) { return ''; } };
  const call = (m, p, b) => sdk.api.call(m, p, b);
  const op = (o, d = {}) => call('POST', '/v1/clubs', { op: o, data: { ...d, me: myName() } });
  function status(text) { const s = $('clStatus'); s.textContent = text ? t(text) : ''; }
  let toastTimer = 0;
  function toast(text, good = true) {
    const x = $('clToast'); x.textContent = t(text); x.className = 'cl-toast on' + (good ? '' : ' bad');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { x.className = 'cl-toast'; }, 3600);
    try { if (good && navigator.vibrate && document.documentElement.dataset.cardMotion !== 'reduced') navigator.vibrate(12); } catch (_) {}
  }
  const errText = e => (e && e.message) || 'Something went wrong. Try again.';
  async function act(fn, ok) {
    try { const r = await fn(); if (ok) toast(typeof ok === 'function' ? ok(r) : ok); await load(true); return r; }
    catch (e) { toast(errText(e), false); return null; }
  }
  function left(ms) {
    const s = Math.max(0, Math.floor(ms / 1000)), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
    return d ? unit(d, 'day') + ' ' + unit(h, 'hour') : h ? unit(h, 'hour') + ' ' + unit(m, 'minute') : unit(Math.max(1, m), 'minute');
  }
  // "2d 5h" / "2 д 5 ч" / "2 T. 5 Std.": the browser knows the short unit names of every language.
  function unit(n, u) {
    try { return new Intl.NumberFormat(window.CardLocales?.get?.() || 'en', { style: 'unit', unit: u, unitDisplay: 'narrow' }).format(n); }
    catch (_) { return n + u[0]; }
  }
  function wallet() { try { $('clWallet').textContent = '🪙 ' + num(E.state().coins); } catch (_) {} }

  // ---- dialogs ------------------------------------------------------------------------
  const dlg = $('clDialog');
  function openDialog(html, bind) {
    $('clDialogBody').innerHTML = html;
    if (!dlg.open) dlg.showModal();
    bind && bind($('clDialogBody'));
  }
  const closeDialog = () => dlg.open && dlg.close();
  $('clDialogX').onclick = closeDialog;
  dlg.addEventListener('click', e => { if (e.target === dlg) closeDialog(); });

  // ---- sign-in ----------------------------------------------------------------------------
  function guest(text, retry = false) {
    $('clLoading').hidden = true; $('clApp').hidden = true; $('clGuest').hidden = false;
    $('clGuestArt').innerHTML = M ? [[0, [3, 1], 12], [4, [0, 1], 20], [7, [2, 4], 8]].map(([e, c, l]) => M.svg(e, c, { level: l, size: 74 })).join('') : '';
    if (text) $('clGuestText').textContent = t(text);
    $('clSignIn').hidden = retry; $('clRetry').hidden = !retry;
    status('');
  }
  $('clRetry').onclick = () => start();
  async function start() {
    wallet();
    if (!window.CARD_UNIVERSE_API?.url || !window.CUCloud) return guest('Clubs need the Card Universe account server.', true);
    status('Connecting to your account…');
    try { sdk = await (window.CUCloud.ensureConnection?.() || window.CUCloud.connection); } catch (_) { sdk = null; }
    if (!sdk) return guest('Can’t reach your account right now. Check your internet and try again.', true);
    authOff?.();
    authOff = sdk.A.onAuthStateChanged(sdk.auth, u => {
      stopFeed();
      if (!u) return guest('Sign in with a verified account to create or join a club.');
      if (!u.emailVerified) { guest('Verify your email to use clubs. Open the link we sent you, then come back.'); $('clSignIn').textContent = t('Open account'); return; }
      uid = u.uid; home = null; chat = null; board = null;
      $('clGuest').hidden = true;
      startFeed();
      load(true);
    });
  }

  // ---- loading and realtime ------------------------------------------------------------------
  function startFeed() {
    eventsOff = sdk.api.events.subscribe(ev => {
      if (ev.t === 'resync') schedule(0);
      else if (ev.t === 'club') schedule(ev.id ? 4000 : 600);
      else if (ev.t === 'chat' && home?.club && ev.id === 'club:' + home.club.id) { if (tab === 'chat') loadChat(); else { chatUnread++; badges(); } }
    });
  }
  function stopFeed() { eventsOff?.(); eventsOff = null; releaseTopic?.(); releaseTopic = null; topicClub = null; }
  // Many members can change the club at once; reload at most every few seconds.
  function schedule(delay) {
    if (loadTimer) return;
    const wait = Math.max(delay, 3000 - (Date.now() - lastLoad));
    loadTimer = setTimeout(() => { loadTimer = 0; load(false); }, Math.max(0, wait));
  }
  setInterval(() => { if (uid && document.visibilityState !== 'hidden' && Date.now() - lastLoad > 29000) load(false); }, 10000);
  window.addEventListener('online', () => uid && load(false));
  window.addEventListener('cu-economy-change', wallet);
  window.addEventListener('cu-club-sent', e => { if (e.detail?.counted) schedule(0); });
  async function load(first) {
    if (!sdk || !uid || loading) return;
    loading = true; lastLoad = Date.now();
    try {
      const r = await call('GET', '/v1/clubs/home');
      const was = home?.club?.id || null;
      home = r.data;
      window.CUClubCore?.setClub(home.club?.id || null, home.stats, home.club ? { name: home.club.name, emblem: home.club.emblem, colors: home.club.colors, level: home.club.level, members: Array.isArray(home.club.members) ? home.club.members.length : undefined } : null);
      const id = home.club?.id || null;
      if (id !== topicClub) { releaseTopic?.(); releaseTopic = id ? sdk.api.events.topic('club:' + id) : null; topicClub = id; }
      if (id !== was) { chat = null; chatUnread = 0; inviteList = null; }
      status('');
      render(first);
    } catch (e) {
      if (!home) guest(errText(e), true); else status(errText(e));
    } finally { loading = false; }
  }

  // ---- layout ---------------------------------------------------------------------------------------
  const TABS = { club: 'clPanelClub', quests: 'clPanelQuests', chat: 'clPanelChat', members: 'clPanelMembers', ranks: 'clPanelRanks', find: 'clPanelFind' };
  function render(first) {
    $('clLoading').hidden = true; $('clApp').hidden = false;
    const inClub = !!home.club;
    for (const b of document.querySelectorAll('#clTabs [data-tab]')) b.hidden = !inClub && !['ranks', 'find'].includes(b.dataset.tab);
    const want = first ? (location.hash.slice(1) || (inClub ? 'club' : 'find')) : tab;
    setTab(TABS[want] && (inClub || want === 'ranks' || want === 'find') ? want : inClub ? 'club' : 'find', true);
    hero();
    badges();
  }
  function badges() {
    const c = home?.club;
    const show = (id, n) => { const b = $(id); b.hidden = !n; b.textContent = n > 9 ? '9+' : String(n); };
    show('clQuestBadge', c ? [...c.quests.day, ...c.quests.week].filter(q => q.claimable).length : 0);
    show('clChatBadge', c ? chatUnread : 0);
    show('clMemberBadge', c ? c.requests.length : 0);
    show('clInviteBadge', home ? home.invites.length + (home.podium && home.podium.place && !home.podium.claimed && !c ? 1 : 0) : 0);
  }
  function setTab(name, quiet) {
    // A background refresh redraws the open tab without fetching its list again or moving the focus.
    const same = quiet && name === tab;
    tab = name;
    for (const b of document.querySelectorAll('#clTabs [data-tab]')) { const on = b.dataset.tab === name; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); }
    for (const [k, id] of Object.entries(TABS)) $(id).hidden = k !== name;
    if (!quiet || location.hash.slice(1) !== name) history.replaceState(null, '', '#' + name);
    if (same && name === 'chat') drawChat();
    else if (same && name === 'ranks') drawRanks();
    else ({ club: drawClub, quests: drawQuests, chat: openChat, members: drawMembers, ranks: openRanks, find: openFind })[name]();
    badges();
  }
  // Typed text survives a redraw of the panel (realtime updates and the 30-second refresh).
  function keepTyping(p, draw) {
    const saved = [...p.querySelectorAll('input[id]')].map(e => [e.id, e.value, document.activeElement === e, e.selectionStart]);
    draw();
    for (const [id, v, focused, at] of saved) {
      const e = p.querySelector('#' + id);
      if (!e) continue;
      e.value = v;
      if (focused) { e.focus({ preventScroll: true }); try { e.setSelectionRange(at, at); } catch (_) {} }
    }
  }
  for (const b of document.querySelectorAll('#clTabs [data-tab]')) b.onclick = () => { setTab(b.dataset.tab); b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); };

  function levelBar(c) {
    const at = c.levelAt, next = c.levelNext, pct = next ? Math.min(100, Math.round((c.xp - at) / (next - at) * 100)) : 100;
    return `<div class="cl-level"><span>${fmt('Level {0}', c.level)}</span><div class="cl-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div><small>${next ? num(c.xp - at) + ' / ' + num(next - at) + ' XP' : t('Top level')}</small></div>`;
  }
  function hero() {
    const c = home.club, h = $('clHero');
    h.hidden = !c;
    if (!c) return;
    const [a, b] = c.colors.map(i => M?.PALETTE[i] || '#2f8f5b');
    h.style.setProperty('--cl-a', a); h.style.setProperty('--cl-b', b);
    // Keep the emblem node between refreshes so its entrance animation plays once.
    const key = [c.id, c.emblem, c.colors, c.level].join('|'), keep = h.dataset.key === key ? h.querySelector('.cl-hero-emblem') : null;
    h.dataset.key = key;
    h.innerHTML = `<div class="cl-hero-emblem">${keep ? '' : emblem(c, 92)}</div><div class="cl-hero-copy"><span class="cl-overline">${c.public ? '🌍 ' + t('Open club') : '🔒 ' + t('Private club')} · ${ROLE[c.role][0]} ${t(ROLE[c.role][1])}</span>
      <h2>${user(c.name)}</h2>${c.desc ? `<p class="cl-desc">${user(c.desc)}</p>` : ''}${levelBar(c)}
      <div class="cl-hero-stats"><span><b>${c.count}</b>/${c.slots} ${t('members')}</span><span><b>${num(c.weekXp)}</b> ${t('XP this week')}</span><span><b>${num(c.stats.quests)}</b> ${t('quests done')}</span></div></div>`;
    if (keep) h.querySelector('.cl-hero-emblem').replaceWith(keep);
  }

  // ---- Club tab ------------------------------------------------------------------------------------------
  function podiumCard() {
    const p = home.podium;
    if (!p || !p.top.length) return '';
    const medal = ['🥇', '🥈', '🥉'];
    const rows = p.top.map(x => `<li class="${x.id === home.club?.id ? 'mine' : ''}"><b>${medal[x.place - 1]}</b>${emblem(x, 34)}${user(x.name, 'cl-name')}<small>${num(x.xp)} XP</small></li>`).join('');
    const claim = p.place ? (p.claimed ? `<p class="cl-claimed">✓ ${t('Prize claimed')}</p>` : `<button class="cl-btn cl-gold cl-wide" id="clClaimPodium">🏆 ${fmt('Claim {0} coins', num(p.coins))}</button>`) : '';
    return `<div class="cl-card cl-podium"><h3>${t('Last week’s podium')}</h3><ol class="cl-podium-list">${rows}</ol>${claim}</div>`;
  }
  function bindPodium(root) {
    const b = root.querySelector('#clClaimPodium');
    if (b) b.onclick = async () => { b.disabled = true; await act(() => op('claimPodium', { week: home.podium.week }), r => fmt('Prize on its way: +{0} coins', num(r.coins))); window.CUCloud?.pollGifts?.(); };
  }
  function drawClub() {
    const c = home.club, p = $('clPanelClub');
    if (!c) return;
    const ends = home.weekEnds - now();
    const ach = c.achievements.map(a => { const [icon, name, desc] = ACH[a.id] || ['★', a.id, '']; const pct = Math.round(a.value / a.target * 100);
      return `<li class="cl-ach ${a.done ? 'done' : ''}" title="${esc(t(desc))}"><b>${icon}</b><span><strong>${t(name)}</strong><small>${t(desc)}</small><i class="cl-mini"><i style="width:${pct}%"></i></i></span></li>`; }).join('');
    const perks = PERKS.map(([l, text]) => `<li class="${c.level >= l ? 'done' : ''}"><b>${fmt('Level {0}', l)}</b><span>${t(text)}</span></li>`).join('');
    const mod = c.role === 'owner' || c.role === 'moderator';
    p.innerHTML = `<div class="cl-card cl-compete"><div><span class="cl-overline">${t('WEEKLY COMPETITION')}</span><h3>${fmt('Ends in {0}', left(ends))}</h3><p class="cl-muted">${t('Every match, puzzle and quest earns club XP. The top 3 clubs of the week win coins for every member who earned club XP that week.')}</p></div>
      <div class="cl-compete-xp"><b>${num(c.weekXp)}</b><small>XP</small></div><button class="cl-btn" data-go="ranks">${t('See the ranking')} →</button></div>
      ${podiumCard()}
      <div class="cl-card"><h3>${t('Club achievements')}</h3><ul class="cl-achs">${ach}</ul></div>
      <div class="cl-card"><h3>${t('Level rewards')}</h3><ul class="cl-perks-list">${perks}</ul><p class="cl-muted cl-small">${t('Every level adds 2 member slots, up to 30.')}</p></div>
      <div class="cl-card"><h3>${t('Settings')}</h3><div class="cl-actions">
        ${c.role === 'owner' ? `<button class="cl-btn cl-primary" id="clEdit">✏️ ${t('Edit club')}</button>` : mod ? `<button class="cl-btn" id="clEditDesc">✏️ ${t('Edit description')}</button>` : ''}
        <button class="cl-btn" id="clReportClub">🚩 ${t('Report club')}</button>
        ${c.role === 'owner' ? (c.count > 1 ? `<button class="cl-btn cl-danger" id="clDisband">${t('Close club')}</button>` : `<button class="cl-btn cl-danger" id="clLeave">${t('Close club')}</button>`) : `<button class="cl-btn cl-danger" id="clLeave">${t('Leave club')}</button>`}
      </div>${c.role === 'owner' && c.count > 1 ? `<p class="cl-muted cl-small">${t('To leave, first make another member the owner in Members.')}</p>` : ''}</div>`;
    p.querySelector('[data-go]').onclick = () => setTab('ranks');
    bindPodium(p);
    const on = (id, f) => { const b = p.querySelector('#' + id); if (b) b.onclick = f; };
    on('clEdit', () => editor(c));
    on('clEditDesc', () => descEditor(c));
    on('clReportClub', () => reportDialog({ kind: 'club', club: c.id }, c.name));
    on('clLeave', async () => {
      if (!confirm(t(c.role === 'owner' ? 'Close the club? You are its only member.' : 'Leave this club? Your quest rewards that are ready stay claimable only while you are a member.'))) return;
      await act(() => op('leave'), 'You left the club.'); setTab('find');
    });
    on('clDisband', () => openDialog(`<h2>${t('Close club')}</h2><p class="cl-muted">${t('Everyone leaves the club and its name becomes free. This can’t be undone.')}</p>
      <label class="cl-field"><span>${t('Type the club name to confirm')}</span><input id="clConfirmName" autocomplete="off" data-user-text></label><button class="cl-btn cl-danger cl-wide" id="clConfirmClose">${t('Close club')}</button>`, root => {
      root.querySelector('#clConfirmClose').onclick = async () => { const r = await act(() => op('disband', { confirm: root.querySelector('#clConfirmName').value }), 'The club was closed.'); if (r) { closeDialog(); setTab('find'); } };
    }));
  }

  // ---- Quests tab -------------------------------------------------------------------------------------------
  function questRow(q) {
    const [icon, text] = QUEST[q.metric] || ['⚑', '{0}'], pct = Math.round(q.progress / q.target * 100);
    const game = q.game ? `<span class="cl-chip">${esc(E?.pretty ? E.pretty(q.game) : q.game)}</span>` : '';
    const btn = q.claimable ? `<button class="cl-btn cl-gold" data-claim="${q.period}:${q.id}">${fmt('Claim {0}', num(q.coins))} 🪙</button>`
      : q.claimed ? `<span class="cl-claimed">✓ ${t('Claimed')}</span>` : q.done ? `<span class="cl-muted cl-small">${t('Help with the next one to earn its reward')}</span>`
      : `<span class="cl-reward">+${num(q.coins)} 🪙 · +${num(q.xp)} XP</span>`;
    return `<li class="cl-quest ${q.done ? 'done' : ''}"><b class="cl-quest-icon">${q.done ? '✓' : icon}</b><div class="cl-quest-body"><strong>${fmt(text, q.target)}</strong>${game}
      <div class="cl-track"><i style="width:${pct}%"></i></div><small>${q.progress} / ${q.target} · ${fmt('You: {0}', q.mine)} · ${fmt('Helpers: {0}', q.helpers)}</small></div><div class="cl-quest-end">${btn}</div></li>`;
  }
  function drawQuests() {
    const c = home.club, p = $('clPanelQuests');
    if (!c) return;
    p.innerHTML = `<div class="cl-card"><div class="cl-row"><h3>📅 ${t('Daily club quests')}</h3><small class="cl-muted">${fmt('New in {0}', left(c.dayEnds - now()))}</small></div><ul class="cl-quests">${c.quests.day.map(questRow).join('')}</ul></div>
      <div class="cl-card"><div class="cl-row"><h3>🗓️ ${t('Weekly club quests')}</h3><small class="cl-muted">${fmt('New in {0}', left(c.weekEnds - now()))}</small></div><ul class="cl-quests">${c.quests.week.map(questRow).join('')}</ul></div>
      <div class="cl-card cl-note"><h3>${t('How it works')}</h3><ul class="cl-howto"><li>${t('Your finished matches and solved daily puzzles count for the whole club, in every game mode. Arena matches count automatically.')}</li>
      <li>${t('Everyone who helped before a quest was finished can claim its coins once.')}</li><li>${fmt('Fair play: each player adds at most {0} matches, {1} wins and {2} puzzles a day. War wins don’t count as wins.', home.caps.m, home.caps.w, home.caps.p)}</li></ul>
      <a class="cl-btn cl-primary cl-wide" href="library.html">🃏 ${t('Play a match')}</a></div>`;
    for (const b of p.querySelectorAll('[data-claim]')) b.onclick = async () => {
      const [period, id] = b.dataset.claim.split(':');
      b.disabled = true;
      await act(() => op('claimQuest', { period, id }), r => fmt('Reward on its way: +{0} coins', num(r.coins)));
      window.CUCloud?.pollGifts?.();
    };
  }

  // ---- Chat tab ---------------------------------------------------------------------------------------------
  function openChat() {
    chatUnread = 0; badges(); drawChat(); loadChat();
    // On phones the keyboard would cover the messages; focus the box only with a mouse or trackpad.
    if (matchMedia('(pointer: fine)').matches) setTimeout(() => $('clChatText').focus({ preventScroll: true }), 50);
  }
  async function loadChat() {
    if (chatLoading || !home?.club) return;
    chatLoading = true;
    try { chat = (await call('GET', '/v1/clubs/chat')).data; drawChat(); } catch (e) { $('clChatNote').textContent = errText(e); } finally { chatLoading = false; }
  }
  function drawChat() {
    const box = $('clChatList');
    const muted = home.club?.muted > now();
    $('clChatText').disabled = muted; $('clChatSend').disabled = muted;
    $('clChatNote').textContent = muted ? fmt('A club leader muted you for {0}.', left(home.club.muted - now())) : '';
    if (!chat) { box.innerHTML = `<p class="cl-muted cl-empty">${t('Loading…')}</p>`; return; }
    const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
    box.innerHTML = chat.rows.length ? chat.rows.map(m => `<div class="cl-msg ${m.mine ? 'mine' : ''}" data-id="${m.id}"><div class="cl-msg-head">${user(m.name, 'cl-name')}${m.role && m.role !== 'member' ? `<span class="cl-role-mini">${ROLE[m.role][0]}</span>` : ''}<time>${new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time><button class="cl-msg-more" aria-label="${esc(t('Message options'))}">⋯</button></div><p>${user(m.text)}</p></div>`).join('')
      : `<p class="cl-muted cl-empty">${t('No messages yet. Say hello to your club!')}</p>`;
    for (const el of box.querySelectorAll('.cl-msg')) el.querySelector('.cl-msg-more').onclick = () => messageMenu(chat.rows.find(x => String(x.id) === el.dataset.id));
    if (stick || !box.dataset.ready) box.scrollTop = box.scrollHeight;
    box.dataset.ready = '1';
  }
  $('clChatForm').onsubmit = async e => {
    e.preventDefault();
    const input = $('clChatText'), text = input.value.trim();
    if (!text) return;
    $('clChatSend').disabled = true;
    try { await op('chat', { text }); input.value = ''; await loadChat(); }
    catch (err) { toast(errText(err), false); }
    finally { $('clChatSend').disabled = home.club?.muted > now(); }
  };
  function messageMenu(m) {
    if (!m) return;
    const mod = chat?.mod, c = home.club;
    const items = [];
    if (m.mine || mod) items.push(['🗑️', 'Delete message', async () => { await act(() => op('chatDelete', { id: m.id }), 'Message deleted.'); loadChat(); }]);
    if (!m.mine) {
      items.push(['🚩', 'Report message', () => reportDialog({ kind: 'message', club: c.id, id: m.id }, m.text)]);
      items.push(['🚫', 'Block player', () => block(m.tag, m.name)]);
      if (mod && m.role !== 'owner') items.push(['🔇', 'Mute in club chat', () => muteDialog({ tag: m.tag, name: m.name })]);
    }
    sheet(m.name, items);
  }
  function sheet(title, items) {
    openDialog(`<h2>${user(title)}</h2><div class="cl-sheet">${items.map((x, i) => `<button class="cl-btn" data-i="${i}">${x[0]} ${t(x[1])}</button>`).join('')}</div>`, root => {
      for (const b of root.querySelectorAll('[data-i]')) b.onclick = () => { closeDialog(); items[b.dataset.i][2](); };
    });
  }
  async function block(tag, name) {
    if (!confirm(fmt('Block {0}? You won’t see their club messages or invitations, and they can’t message you in the Arena.', name))) return;
    try { await call('POST', '/v1/arena', { op: 'block', data: { tag, name: myName() } }); toast('Player blocked.'); chat = null; loadChat(); load(false); }
    catch (e) { toast(errText(e), false); }
  }
  function muteDialog(m) {
    openDialog(`<h2>${t('Mute in club chat')}</h2><p>${user(m.name)}</p><div class="cl-sheet">${[[10, '10 minutes'], [60, '1 hour'], [1440, '1 day'], [0, 'Unmute']].map(([n, l]) => `<button class="cl-btn" data-m="${n}">${t(l)}</button>`).join('')}</div>`, root => {
      for (const b of root.querySelectorAll('[data-m]')) b.onclick = async () => { closeDialog(); await act(() => op('mute', { tag: m.tag, minutes: Number(b.dataset.m) }), Number(b.dataset.m) ? 'Member muted.' : 'Member can chat again.'); };
    });
  }
  function reportDialog(target, label) {
    openDialog(`<h2>🚩 ${t('Report')}</h2><p class="cl-report-target">${user(String(label).slice(0, 160))}</p><fieldset class="cl-reasons"><legend>${t('What is wrong?')}</legend>
      ${REASONS.map(([v, l], i) => `<label><input type="radio" name="clReason" value="${v}" ${i ? '' : 'checked'}><span>${t(l)}</span></label>`).join('')}</fieldset>
      <label class="cl-field"><span>${t('Anything else we should know? (optional)')}</span><textarea id="clReportNote" maxlength="200" rows="2"></textarea></label>
      <p class="cl-muted cl-small">${t('Reports are private. Our moderators review them and can rename or close clubs and remove messages.')}</p><button class="cl-btn cl-primary cl-wide" id="clSendReport">${t('Send report')}</button>`, root => {
      root.querySelector('#clSendReport').onclick = async () => {
        const reason = root.querySelector('input[name=clReason]:checked').value;
        try { const r = await op('report', { ...target, reason, note: root.querySelector('#clReportNote').value }); closeDialog(); toast(r.already ? 'You already reported this. Thank you.' : 'Thank you. Our moderators will take a look.'); }
        catch (e) { toast(errText(e), false); }
      };
    });
  }

  // ---- Members tab --------------------------------------------------------------------------------------------
  function initials(n) { return esc(String(n || '?').trim().split(/\s+/).map(x => x[0]).join('').slice(0, 2).toUpperCase()); }
  function drawMembers() {
    const p = $('clPanelMembers');
    if (home.club) keepTyping(p, () => drawMembersNow(p));
  }
  function drawMembersNow(p) {
    const c = home.club;
    const mod = c.role === 'owner' || c.role === 'moderator';
    const requests = mod && c.requests.length ? `<div class="cl-card cl-requests"><h3>✋ ${t('Join requests')} <span class="cl-count">${c.requests.length}</span></h3><ul class="cl-people">${c.requests.map(r => `<li><span class="cl-ava">${initials(r.name)}</span>${user(r.name, 'cl-name')}<span class="cl-req-acts"><button class="cl-btn cl-primary" data-accept="${r.tag}">${t('Accept')}</button><button class="cl-btn" data-decline="${r.tag}">${t('Decline')}</button></span></li>`).join('')}</ul></div>` : '';
    const invite = mod ? `<div class="cl-card"><h3>✉️ ${t('Invite players')}</h3><form class="cl-search" id="clInviteForm"><input id="clInviteQ" maxlength="40" placeholder="Search a player name" aria-label="Search a player name"><button class="cl-btn">${t('Search')}</button></form><div id="clInviteResults"></div>
      <button class="cl-btn cl-link-btn" id="clFriends">👥 ${t('Invite Arena friends')}</button>
      ${c.invites.length ? `<h4>${t('Open invitations')}</h4><ul class="cl-people">${c.invites.map(x => `<li><span class="cl-ava">${initials(x.name)}</span>${user(x.name, 'cl-name')}<small class="cl-muted">${fmt('{0} left', left(x.expires - now()))}</small><span class="cl-grow"></span><button class="cl-btn" data-uninvite="${x.tag}">${t('Cancel')}</button></li>`).join('')}</ul>` : ''}</div>` : '';
    const members = c.members.map(x => `<li class="${x.tag === home.tag ? 'me' : ''}"><span class="cl-ava">${initials(x.name)}</span><div class="cl-person"><span>${user(x.name, 'cl-name')}${x.tag === home.tag ? ` <small class="cl-you">${t('you')}</small>` : ''}</span><small class="cl-muted">${ROLE[x.role][0]} ${t(ROLE[x.role][1])}</small></div><span class="cl-grow"></span><span class="cl-xp">${num(x.weekXp)} XP</span>${x.tag === home.tag ? '' : `<button class="cl-btn cl-more" data-member="${x.tag}" aria-label="${esc(t('Member options'))}">⋯</button>`}</li>`).join('');
    const bans = mod && c.bans.length ? `<div class="cl-card"><h3>⛔ ${t('Banned players')}</h3><ul class="cl-people">${c.bans.map(x => `<li><span class="cl-ava">${initials(x.name)}</span>${user(x.name, 'cl-name')}<span class="cl-grow"></span><button class="cl-btn" data-unban="${x.tag}">${t('Unban')}</button></li>`).join('')}</ul></div>` : '';
    p.innerHTML = requests + invite + `<div class="cl-card"><div class="cl-row"><h3>👥 ${t('Members')}</h3><small class="cl-muted">${c.count} / ${c.slots}</small></div><p class="cl-muted cl-small">${t('XP this week')}</p><ul class="cl-people cl-members">${members}</ul></div>` + bans;
    for (const b of p.querySelectorAll('[data-accept]')) b.onclick = () => act(() => op('respond', { tag: b.dataset.accept, accept: true }), r => r.joined ? 'Welcome to the club!' : 'This player already joined another club.');
    for (const b of p.querySelectorAll('[data-decline]')) b.onclick = () => act(() => op('respond', { tag: b.dataset.decline, accept: false }), 'Request declined.');
    for (const b of p.querySelectorAll('[data-uninvite]')) b.onclick = () => act(() => op('cancelInvite', { tag: b.dataset.uninvite }), 'Invitation cancelled.');
    for (const b of p.querySelectorAll('[data-unban]')) b.onclick = () => act(() => op('unban', { tag: b.dataset.unban }), 'Player unbanned.');
    for (const b of p.querySelectorAll('[data-member]')) b.onclick = () => memberMenu(c.members.find(x => x.tag === b.dataset.member));
    const f = p.querySelector('#clInviteForm');
    if (f) {
      f.onsubmit = async e => {
        e.preventDefault();
        const q = p.querySelector('#clInviteQ').value.trim(), out = p.querySelector('#clInviteResults');
        if (q.length < 2) { out.innerHTML = `<p class="cl-muted cl-small">${t('Type at least 2 letters of a name.')}</p>`; return; }
        out.innerHTML = `<p class="cl-muted cl-small">${t('Searching…')}</p>`;
        try { const r = (await call('GET', '/v1/clubs/players?q=' + encodeURIComponent(q))).data.rows; invitees(out, r); }
        catch (err) { out.innerHTML = `<p class="cl-muted cl-small">${esc(errText(err))}</p>`; }
      };
      if (inviteList) invitees(p.querySelector('#clInviteResults'), ...inviteList);
      p.querySelector('#clFriends').onclick = async () => {
        const out = p.querySelector('#clInviteResults');
        try {
          if (!friends) { const r = await call('GET', '/v1/arena/me'); friends = (r.data?.friends || []).map(x => ({ tag: x.tag, name: x.alias, inClub: false })); }
          invitees(out, friends, 'No Arena friends yet. Add friends in Arena › Friends.');
        } catch (err) { out.innerHTML = `<p class="cl-muted cl-small">${esc(errText(err))}</p>`; }
      };
    }
  }
  function invitees(out, rows, empty = 'No players found.') {
    inviteList = [rows, empty];
    const c = home.club, members = new Set(c.members.map(x => x.tag)), invited = new Set(c.invites.map(x => x.tag));
    const list = rows.filter(r => r.tag && r.tag !== home.tag);
    out.innerHTML = list.length ? `<ul class="cl-people">${list.map(r => `<li><span class="cl-ava">${initials(r.name)}</span><div class="cl-person">${user(r.name, 'cl-name')}${r.inClub ? `<small class="cl-muted">${t('In a club')}</small>` : ''}</div><span class="cl-grow"></span>${members.has(r.tag) ? `<small class="cl-muted">${t('Member')}</small>` : invited.has(r.tag) ? `<small class="cl-muted">${t('Invited')}</small>` : `<button class="cl-btn cl-primary" data-invite="${r.tag}">${t('Invite')}</button>`}</li>`).join('')}</ul>` : `<p class="cl-muted cl-small">${t(empty)}</p>`;
    for (const b of out.querySelectorAll('[data-invite]')) b.onclick = async () => { b.disabled = true; await act(() => op('invite', { tag: b.dataset.invite }), 'Invitation sent.'); };
  }
  function memberMenu(x) {
    if (!x) return;
    const c = home.club, owner = c.role === 'owner', mod = owner || c.role === 'moderator';
    const items = [];
    if (owner && x.role === 'member') items.push(['🛡️', 'Make moderator', () => act(() => op('role', { tag: x.tag, role: 'moderator' }), 'Role changed.')]);
    if (owner && x.role === 'moderator') items.push(['⬇️', 'Make member', () => act(() => op('role', { tag: x.tag, role: 'member' }), 'Role changed.')]);
    if (owner) items.push(['👑', 'Make owner', () => { if (confirm(fmt('Make {0} the owner? You become a moderator.', x.name))) act(() => op('transfer', { tag: x.tag }), 'The club has a new owner.'); }]);
    const canManage = owner ? x.role !== 'owner' : mod && x.role === 'member';
    if (canManage) {
      items.push(['🔇', 'Mute in club chat', () => muteDialog(x)]);
      items.push(['🚪', 'Remove from club', () => { if (confirm(fmt('Remove {0} from the club?', x.name))) act(() => op('kick', { tag: x.tag }), 'Member removed.'); }]);
      items.push(['⛔', 'Ban from club', () => { if (confirm(fmt('Ban {0}? They are removed and can’t join again until unbanned.', x.name))) act(() => op('ban', { tag: x.tag }), 'Player banned.'); }]);
    }
    items.push(['🚩', 'Report player', () => reportDialog({ kind: 'member', club: c.id, tag: x.tag }, x.name)]);
    items.push(['🚫', 'Block player', () => block(x.tag, x.name)]);
    sheet(x.name, items);
  }

  // ---- Ranks tab --------------------------------------------------------------------------------------------------
  async function openRanks() {
    drawRanks();
    try { board = (await call('GET', '/v1/clubs/board')).data; drawRanks(); } catch (e) { $('clPanelRanks').querySelector('.cl-board-list').innerHTML = `<p class="cl-muted">${esc(errText(e))}</p>`; }
  }
  function drawRanks() {
    const p = $('clPanelRanks'), rows = board ? (boardKind === 'weekly' ? board.weekly : board.all) : null, mine = home?.club?.id;
    const list = !rows ? `<p class="cl-muted cl-empty">${t('Loading…')}</p>` : rows.length ? `<ol class="cl-board">${rows.map((c, i) => `<li class="${c.id === mine ? 'mine' : ''}" data-club="${c.id}"><b class="cl-rank">${i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1}</b>${emblem(c, 38)}<div class="cl-person">${user(c.name, 'cl-name')}<small class="cl-muted">${fmt('Level {0}', c.level)} · ${c.count} ${t('members')}</small></div><span class="cl-grow"></span><span class="cl-xp">${num(boardKind === 'weekly' ? c.weekXp : c.xp)} XP</span></li>`).join('')}</ol>`
      : `<p class="cl-muted cl-empty">${t(boardKind === 'weekly' ? 'No club has earned XP this week yet. Be the first!' : 'No clubs yet.')}</p>`;
    p.innerHTML = `${home?.podium && home.podium.place && !home.podium.claimed && !home.club ? podiumCard() : ''}<div class="cl-card"><div class="cl-row"><h3>🏆 ${t('Club ranking')}</h3>${board ? `<small class="cl-muted">${fmt('Week ends in {0}', left(board.weekEnds - now()))}</small>` : ''}</div>
      <div class="cl-segments" role="tablist"><button data-kind="weekly" class="${boardKind === 'weekly' ? 'on' : ''}">${t('This week')}</button><button data-kind="all" class="${boardKind === 'all' ? 'on' : ''}">${t('All time')}</button></div>
      <div class="cl-board-list">${list}</div><p class="cl-muted cl-small">${t('Weekly ranking by XP earned since Monday 00:00 UTC. Top 50 clubs.')}</p></div>`;
    bindPodium(p);
    for (const b of p.querySelectorAll('[data-kind]')) b.onclick = () => { boardKind = b.dataset.kind; drawRanks(); };
    for (const li of p.querySelectorAll('[data-club]')) li.onclick = () => clubDialog(li.dataset.club);
  }

  // ---- Find tab --------------------------------------------------------------------------------------------------------
  let findQ = '', findF = '';
  function openFind() { drawFind(); if (!found) search(); }
  async function search() {
    try { found = (await call('GET', '/v1/clubs/list?q=' + encodeURIComponent(findQ) + '&f=' + findF)).data.rows; } catch (e) { found = []; toast(errText(e), false); }
    drawFind();
  }
  function clubCard(c) {
    return `<li class="cl-club" data-club="${c.id}">${emblem(c, 54)}<div class="cl-club-copy"><strong>${user(c.name)}</strong>${c.desc ? `<p>${user(c.desc)}</p>` : ''}<small class="cl-muted">${c.public ? '🌍 ' + t('Open') : '🔒 ' + t('Approval needed')} · ${fmt('Level {0}', c.level)} · ${c.count}/${c.slots} ${t('members')}</small></div><span class="cl-go">›</span></li>`;
  }
  function drawFind() { const p = $('clPanelFind'); keepTyping(p, () => drawFindNow(p)); }
  function drawFindNow(p) {
    const inClub = !!home?.club;
    const invites = home.invites.length ? `<div class="cl-card cl-invites"><h3>✉️ ${t('Invitations')}</h3><ul class="cl-list">${home.invites.map(x => `<li>${emblem(x.club, 44)}<div class="cl-person">${user(x.club.name, 'cl-name')}<small class="cl-muted">${t('Invited by')} ${user(x.by)} · ${fmt('{0} left', left(x.expires - now()))}</small></div><span class="cl-grow"></span><button class="cl-btn cl-primary" data-yes="${x.club.id}" ${inClub ? 'disabled' : ''}>${t('Join')}</button><button class="cl-btn" data-no="${x.club.id}">${t('Decline')}</button></li>`).join('')}</ul>${inClub ? `<p class="cl-muted cl-small">${t('Leave your club to accept an invitation.')}</p>` : ''}</div>` : '';
    const requests = home.requests.length ? `<div class="cl-card"><h3>⏳ ${t('Waiting for an answer')}</h3><ul class="cl-list">${home.requests.map(x => `<li>${emblem(x.club, 40)}<div class="cl-person">${user(x.club.name, 'cl-name')}<small class="cl-muted">${fmt('{0} left', left(x.expires - now()))}</small></div><span class="cl-grow"></span><button class="cl-btn" data-cancel="${x.club.id}">${t('Cancel')}</button></li>`).join('')}</ul></div>` : '';
    const create = inClub ? '' : `<div class="cl-card cl-create"><div class="cl-create-art">${M ? M.svg(4, [12, 1], { level: 10, size: 64 }) : ''}</div><div><h3>${t('Start your own club')}</h3><p class="cl-muted">${t('Pick a name, an emblem and colours. Invite friends and lead the club to the top.')}</p></div><button class="cl-btn cl-gold" id="clCreate">＋ ${t('Create a club')}</button></div>`;
    const results = !found ? `<p class="cl-muted cl-empty">${t('Loading…')}</p>` : found.length ? `<ul class="cl-clubs">${found.map(clubCard).join('')}</ul>` : `<p class="cl-muted cl-empty">${t('No clubs match. Try another name, or create your own!')}</p>`;
    p.innerHTML = (home.podium && home.podium.place && !home.podium.claimed && !inClub ? podiumCard() : '') + invites + requests + create +
      `<div class="cl-card"><h3>🔎 ${t('Find a club')}</h3><form class="cl-search" id="clFindForm"><input id="clFindQ" maxlength="24" placeholder="Club name" aria-label="Club name" value="${esc(findQ)}"><select id="clFindF" aria-label="Filter"><option value="">${t('All clubs')}</option><option value="open" ${findF === 'open' ? 'selected' : ''}>${t('Open to join')}</option></select><button class="cl-btn">${t('Search')}</button></form>${results}</div>`;
    bindPodium(p);
    for (const b of p.querySelectorAll('[data-yes]')) b.onclick = async () => { const r = await act(() => op('answerInvite', { id: b.dataset.yes, accept: true }), r => r.joined ? 'Welcome to your new club!' : 'This club no longer exists.'); if (r?.joined) setTab('club'); };
    for (const b of p.querySelectorAll('[data-no]')) b.onclick = () => act(() => op('answerInvite', { id: b.dataset.no, accept: false }), 'Invitation declined.');
    for (const b of p.querySelectorAll('[data-cancel]')) b.onclick = () => act(() => op('cancelRequest', { id: b.dataset.cancel }), 'Request cancelled.');
    for (const li of p.querySelectorAll('[data-club]')) li.onclick = () => clubDialog(li.dataset.club);
    const c = p.querySelector('#clCreate'); if (c) c.onclick = () => editor(null);
    p.querySelector('#clFindForm').onsubmit = e => { e.preventDefault(); findQ = p.querySelector('#clFindQ').value.trim(); findF = p.querySelector('#clFindF').value; found = null; drawFind(); search(); };
    p.querySelector('#clFindF').onchange = () => p.querySelector('#clFindForm').requestSubmit();
  }
  async function clubDialog(id) {
    openDialog(`<p class="cl-muted">${t('Loading…')}</p>`);
    let c;
    try { c = (await call('GET', '/v1/clubs/view/' + id)).data; } catch (e) { openDialog(`<p>${esc(errText(e))}</p>`); return; }
    const inClub = !!home.club;
    const action = c.mine ? `<button class="cl-btn cl-primary cl-wide" data-close>${t('This is your club')}</button>`
      : c.banned ? `<p class="cl-muted">${t('You can’t join this club.')}</p>`
      : inClub ? `<p class="cl-muted cl-small">${t('Leave your club to join another one.')}</p>`
      : c.invited ? `<button class="cl-btn cl-primary cl-wide" id="clJoin">${t('Accept invitation')}</button>`
      : c.requested ? `<p class="cl-claimed">⏳ ${t('Request sent. The club’s leaders will answer soon.')}</p>`
      : c.count >= c.slots ? `<p class="cl-muted">${t('This club is full.')}</p>`
      : `<button class="cl-btn cl-primary cl-wide" id="clJoin">${c.public ? t('Join club') : t('Ask to join')}</button>`;
    const [a, b] = c.colors.map(i => M?.PALETTE[i] || '#2f8f5b');
    openDialog(`<div class="cl-detail" style="--cl-a:${a};--cl-b:${b}"><div class="cl-detail-head">${emblem(c, 96)}<div><span class="cl-overline">${c.public ? '🌍 ' + t('Open club') : '🔒 ' + t('Private club')}</span><h2>${user(c.name)}</h2>${levelBar(c)}</div></div>
      ${c.desc ? `<p class="cl-desc">${user(c.desc)}</p>` : ''}<div class="cl-hero-stats"><span><b>${c.count}</b>/${c.slots} ${t('members')}</span><span><b>${num(c.weekXp)}</b> ${t('XP this week')}</span><span><b>${num(c.stats.quests)}</b> ${t('quests done')}</span></div>
      <ul class="cl-people cl-compact">${c.members.slice(0, 30).map(x => `<li><span class="cl-ava">${initials(x.name)}</span>${user(x.name, 'cl-name')}<small class="cl-muted">${ROLE[x.role][0]}</small></li>`).join('')}</ul>
      ${action}<button class="cl-btn cl-link-btn" id="clReportThis">🚩 ${t('Report club')}</button></div>`, root => {
      const j = root.querySelector('#clJoin');
      if (j) j.onclick = async () => {
        j.disabled = true;
        const r = await act(() => c.invited ? op('answerInvite', { id: c.id, accept: true }) : op('join', { id: c.id }), r => r.joined ? 'Welcome to the club!' : r.requested ? 'Request sent. The club’s leaders will answer soon.' : 'Done.');
        if (r) { closeDialog(); if (r.joined) setTab('club'); else { found = null; drawFind(); search(); } } else j.disabled = false;
      };
      const x = root.querySelector('[data-close]'); if (x) x.onclick = () => { closeDialog(); setTab('club'); };
      root.querySelector('#clReportThis').onclick = () => reportDialog({ kind: 'club', club: c.id }, c.name + (c.desc ? ' — ' + c.desc : ''));
    });
  }

  // ---- Create / edit ----------------------------------------------------------------------------------------------------
  function descEditor(c) {
    openDialog(`<h2>${t('Edit description')}</h2><label class="cl-field"><span>${t('Description')} <small id="clDescN"></small></span><textarea id="clDesc" maxlength="160" rows="3" data-user-text>${esc(c.desc)}</textarea></label><button class="cl-btn cl-primary cl-wide" id="clSaveDesc">${t('Save')}</button>`, root => {
      const d = root.querySelector('#clDesc'), n = () => { root.querySelector('#clDescN').textContent = d.value.length + ' / 160'; };
      d.oninput = n; n();
      root.querySelector('#clSaveDesc').onclick = async () => { const r = await act(() => op('edit', { desc: d.value }), 'Saved.'); if (r) closeDialog(); };
    });
  }
  function editor(c) {
    const level = c ? c.level : 1;
    const st = c ? { name: c.name, desc: c.desc, emblem: c.emblem, colors: [...c.colors], public: c.public } : { name: '', desc: '', emblem: Math.floor(Math.random() * 24), colors: [Math.floor(Math.random() * 10), 1], public: true };
    if (st.colors[0] === st.colors[1]) st.colors[1] = (st.colors[0] + 1) % 10;
    const emb = M ? Array.from({ length: M.COUNT }, (_, i) => { const need = M.emblemLevel(i), locked = need > level;
      return `<button type="button" class="cl-pick ${locked ? 'locked' : ''}" data-emblem="${i}" ${locked ? 'disabled' : ''} aria-label="${esc(t(M.NAMES[i]))}${locked ? ' · ' + esc(fmt('Level {0}', need)) : ''}">${M.svg(i, [9, 13], { size: 40 })}${locked ? `<small>🔒 ${need}</small>` : ''}</button>`; }).join('') : '';
    const sw = k => M.PALETTE.map((hex, i) => { const need = M.colorLevel(i), locked = need > level;
      return `<button type="button" class="cl-swatch ${locked ? 'locked' : ''}" data-color="${k}:${i}" style="--sw:${hex}" ${locked ? 'disabled' : ''} aria-label="${esc(t(M.COLOR_NAMES[i]))}${locked ? ' · ' + esc(fmt('Level {0}', need)) : ''}">${locked ? '🔒' : ''}</button>`; }).join('');
    openDialog(`<h2>${c ? t('Edit club') : t('Create a club')}</h2><div class="cl-editor"><div class="cl-preview" id="clPreview"></div><div class="cl-form">
      <label class="cl-field"><span>${t('Club name')} <small id="clNameN"></small></span><input id="clName" maxlength="24" autocomplete="off" data-user-text value="${esc(st.name)}" placeholder="${esc(t('3 to 24 letters'))}"></label>
      <label class="cl-field"><span>${t('Description')} <small id="clDescN"></small></span><textarea id="clDesc" maxlength="160" rows="2" data-user-text placeholder="${esc(t('What is your club about?'))}">${esc(st.desc)}</textarea></label>
      <div class="cl-field"><span>${t('Who can join')}</span><div class="cl-segments"><button type="button" data-public="1">🌍 ${t('Everyone')}</button><button type="button" data-public="0">🔒 ${t('With approval')}</button></div></div>
      <div class="cl-field"><span>${t('Emblem')}</span><div class="cl-emblems">${emb}</div></div>
      <div class="cl-field"><span>${t('Shield colour')}</span><div class="cl-swatches">${sw(0)}</div></div>
      <div class="cl-field"><span>${t('Emblem colour')}</span><div class="cl-swatches">${sw(1)}</div></div>
      <p class="cl-muted cl-small">${t('More emblems and colours unlock as your club levels up. Names and descriptions must be friendly: no links or contact details.')}</p>
      <p class="cl-error" id="clEditError" role="alert"></p><button class="cl-btn cl-gold cl-wide" id="clSave">${c ? t('Save changes') : t('Create club')}</button></div></div>`, root => {
      const name = root.querySelector('#clName'), desc = root.querySelector('#clDesc');
      const paint = () => {
        st.name = name.value; st.desc = desc.value;
        root.querySelector('#clNameN').textContent = name.value.trim().length + ' / 24';
        root.querySelector('#clDescN').textContent = desc.value.length + ' / 160';
        const [a, b] = st.colors.map(i => M.PALETTE[i]);
        root.querySelector('#clPreview').innerHTML = `<div class="cl-preview-card" style="--cl-a:${a};--cl-b:${b}">${M.svg(st.emblem, st.colors, { level, size: 108 })}<strong>${user(st.name.trim() || t('Your club'))}</strong><small>${st.public ? '🌍 ' + t('Open club') : '🔒 ' + t('Private club')} · ${fmt('Level {0}', level)}</small>${st.desc.trim() ? `<p>${user(st.desc.trim())}</p>` : ''}</div>`;
        // The chosen emblem shows the chosen colours; the others stay neutral.
        for (const b of root.querySelectorAll('[data-emblem]')) {
          const i = Number(b.dataset.emblem), on = i === st.emblem, key = on ? st.colors.join(':') : '';
          b.classList.toggle('on', on);
          if (b.dataset.tint !== key && !b.classList.contains('locked')) { b.dataset.tint = key; b.querySelector('.cu-emblem')?.replaceWith(Object.assign(document.createElement('i'), { innerHTML: M.svg(i, on ? st.colors : [9, 13], { size: 40 }) }).firstElementChild); }
        }
        for (const b of root.querySelectorAll('[data-color]')) { const [k, i] = b.dataset.color.split(':').map(Number); b.classList.toggle('on', st.colors[k] === i); }
        for (const b of root.querySelectorAll('[data-public]')) b.classList.toggle('on', (b.dataset.public === '1') === st.public);
      };
      name.oninput = paint; desc.oninput = paint;
      for (const b of root.querySelectorAll('[data-emblem]')) b.onclick = () => { st.emblem = Number(b.dataset.emblem); paint(); };
      for (const b of root.querySelectorAll('[data-color]')) b.onclick = () => { const [k, i] = b.dataset.color.split(':').map(Number); st.colors[k] = i; paint(); };
      for (const b of root.querySelectorAll('[data-public]')) b.onclick = () => { st.public = b.dataset.public === '1'; paint(); };
      root.querySelector('#clSave').onclick = async () => {
        const err = root.querySelector('#clEditError'), save = root.querySelector('#clSave');
        err.textContent = '';
        const n = name.value.trim();
        if (n.length < 3) { err.textContent = t('Club names are 3 to 24 characters long.'); return; }
        save.disabled = true;
        try {
          const data = { name: n, desc: desc.value, emblem: st.emblem, colors: st.colors, public: st.public };
          await op(c ? 'edit' : 'create', data);
          closeDialog(); toast(c ? 'Saved.' : 'Your club is ready! Invite your friends.');
          await load(false); setTab('club');
        } catch (e) { err.textContent = t(errText(e)); save.disabled = false; }
      };
      paint();
      if (!c) name.focus(); // at once: a late focus could steal typing from the description
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();

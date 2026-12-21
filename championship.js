// Card Universe 7.3 — monthly championships page (championships.html).
// Reads: GET /v1/champ/home?game= (everything for the hero, bracket and watch
// list in one request), /v1/champ/standings/<id>/<division>, /v1/champ/history,
// /v1/champ/me. Writes: POST /v1/champ {op: enter | checkin | report | test}
// and the Arena's own queue (mode 'champ'); matches are played in arena.html.
// Realtime: topic champ:<YYYY-MM> plus the player's own 'champ' and 'arena'
// notices, with a 30-second safety poll while the page is visible.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const A = window.CUChampArt, E = window.CUEconomy;
  const t = s => (window.CardLocales && window.CardLocales.t ? window.CardLocales.t(s) : s);
  // Fill in English, then translate the whole sentence: translations are patterns with plural forms.
  const fmt = (s, ...a) => t(s.replace(/\{(\d)\}/g, (_, i) => a[i]));
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const user = (s, cls = '') => `<span data-user-text class="${cls}">${esc(s)}</span>`;
  const num = n => Number(n || 0).toLocaleString(window.CardLocales?.get?.() || undefined);
  // English plural: one key for 1, another for every other number (translations carry their own plural forms).
  const pl = (n, one, many) => Number(n) === 1 ? fmt(one, num(n)) : fmt(many, num(n));
  const lang = () => window.CardLocales?.get?.() || undefined;
  const GAMES = [['classic', '🌈', 'Classic UNO'], ['durak-throw', '🛡️', 'Throw-in Durak'], ['durak-transfer', '🔁', 'Transfer Durak'], ['eights', '8️⃣', 'Crazy Eights'], ['fish', '🐟', 'Go Fish'], ['nine', '9️⃣', 'Devyatka'], ['101', '♦', '101'], ['rummy', '🃏', 'Rummy']];
  const gameName = g => t((GAMES.find(x => x[0] === g) || [, , g])[2]);
  const gameIcon = g => (GAMES.find(x => x[0] === g) || [, '🃏'])[1];
  const DIVS = ['bronze', 'silver', 'gold', 'champion'];
  const DIV = { bronze: 'Bronze division', silver: 'Silver division', gold: 'Gold division', champion: 'Champion division' };
  const SHORT = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold', champion: 'Champion' };
  const PHASE = { qualifying: 'Qualifying', closing: 'Qualification ended', closed: 'Finals ahead', checkin: 'Check-in open', starting: 'Finals starting', finals: 'Finals live', finished: 'Final results', cancelled: 'Cancelled' };
  const STAGE = { round: 'Round of 16', quarter: 'Quarterfinal', semi: 'Semifinal', final: 'Final' };
  const BY = { bye: 'Bye', forfeit: 'Forfeit', timeout: 'No-show', dq: 'Disqualified', referee: 'Referee decision', play: '' };
  const REASONS = [['cheating', 'Cheating or collusion'], ['disconnect', 'Connection problem'], ['abuse', 'Abusive behaviour'], ['bug', 'Game error'], ['other', 'Something else']];
  const TITLES = [['title:champ-contender', 'Contender', 'Reach the finals'], ['title:champ-semifinalist', 'Semifinalist', 'Reach the semifinals'], ['title:champ-finalist', 'Finalist', 'Play in a final'], ['title:champ-bronze', 'Bronze Champion', 'Win the Bronze division'], ['title:champ-silver', 'Silver Champion', 'Win the Silver division'], ['title:champ-gold', 'Gold Champion', 'Win the Gold division'], ['title:champ-grand', 'Grand Champion', 'Win the Champion division']];
  let sdk = null, uid = null, game = null, home = null, tab = null, div = null, standings = null, pastChamps = null, mine = null;
  let releaseTopic = null, topicName = null, eventsOff = null, authOff = null, loadTimer = 0, lastLoad = 0, loading = false, busy = false, standTimer = 0;
  try { game = localStorage.getItem('cu-champ-game'); } catch (_) { game = null; }
  if (!GAMES.some(g => g[0] === game)) game = 'classic';

  // ---- plumbing ---------------------------------------------------------------------
  const now = () => sdk?.api?.now?.() ?? Date.now();
  const call = (m, p, b) => sdk.api.call(m, p, b);
  function status(text) { $('chStatus').textContent = text ? t(text) : ''; }
  let toastTimer = 0;
  function toast(text, good = true) {
    const x = $('chToast'); x.textContent = t(text); x.className = 'ch-toast on' + (good ? '' : ' bad');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { x.className = 'ch-toast'; }, 3800);
  }
  const errText = e => (e && e.message) || 'Something went wrong. Try again.';
  function unit(n, u) {
    try { return new Intl.NumberFormat(lang() || 'en', { style: 'unit', unit: u, unitDisplay: 'narrow' }).format(n); }
    catch (_) { return n + u[0]; }
  }
  function left(ms) {
    const s = Math.max(0, Math.floor(ms / 1000)), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), sec = s % 60;
    if (d) return unit(d, 'day') + ' ' + unit(h, 'hour') + ' ' + unit(m, 'minute');
    if (h) return unit(h, 'hour') + ' ' + unit(m, 'minute');
    return unit(m, 'minute') + ' ' + unit(sec, 'second');
  }
  const when = ms => { try { return new Date(ms).toLocaleString(lang(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (_) { return new Date(ms).toISOString(); } };
  const dateOnly = ms => { try { return new Date(ms).toLocaleDateString(lang(), { day: 'numeric', month: 'long' }); } catch (_) { return ''; } };
  async function act(fn, ok) {
    if (busy) return null;
    busy = true; drawHero();
    try { const r = await fn(); if (ok) toast(typeof ok === 'function' ? ok(r) : ok); busy = false; await load(true); return r; }
    catch (e) { busy = false; drawHero(); toast(errText(e), false); return null; }
  }

  // ---- dialogs ----------------------------------------------------------------------
  const dlg = $('chDialog');
  function openDialog(html, bind) { $('chDialogBody').innerHTML = html; if (!dlg.open) dlg.showModal(); bind && bind($('chDialogBody')); }
  const closeDialog = () => dlg.open && dlg.close();
  $('chDialogX').onclick = closeDialog;
  dlg.addEventListener('click', e => { if (e.target === dlg) closeDialog(); });

  // ---- sign-in ----------------------------------------------------------------------
  function guest(text, retry = false) {
    $('chLoading').hidden = true; $('chApp').hidden = true; $('chGuest').hidden = false;
    $('chGuestArt').innerHTML = A ? A.trophy('silver', 2, 70) + A.trophy('champion', 1, 104) + A.trophy('gold', 3, 70) : '';
    if (text) $('chGuestText').textContent = t(text);
    $('chSignIn').hidden = retry; $('chRetry').hidden = !retry;
    status('');
  }
  $('chRetry').onclick = () => start();
  async function start() {
    if (!window.CARD_UNIVERSE_API?.url || !window.CUCloud) return guest('Championships need the Card Universe account server.', true);
    status('Connecting to your account…');
    try { sdk = await (window.CUCloud.ensureConnection?.() || window.CUCloud.connection); } catch (_) { sdk = null; }
    if (!sdk) return guest('Can’t reach your account right now. Check your internet and try again.', true);
    authOff?.();
    authOff = sdk.A.onAuthStateChanged(sdk.auth, u => {
      stopFeed();
      if (!u) return guest('Sign in with a verified account to enter the monthly championships.');
      if (!u.emailVerified) { guest('Verify your email to compete. Open the link we sent you, then come back.'); $('chSignIn').textContent = t('Open account'); return; }
      uid = u.uid; home = null; standings = null; pastChamps = null; mine = null;
      $('chGuest').hidden = true;
      startFeed();
      load(true);
    });
  }

  // ---- loading and realtime ----------------------------------------------------------------
  function startFeed() {
    eventsOff = sdk.api.events.subscribe(ev => {
      if (ev.t === 'resync') schedule(0);
      // My own entry, cabinet or Arena state: soon. The month topic: spread out a little.
      else if (ev.t === 'champ') { if (!ev.topic) { mine = null; schedule(400); } else schedule(1500 + Math.random() * 2500); }
      else if (ev.t === 'arena') schedule(600);
    });
  }
  function stopFeed() { eventsOff?.(); eventsOff = null; releaseTopic?.(); releaseTopic = null; topicName = null; }
  function watchTopic(month) {
    const name = 'champ:' + month;
    if (topicName === name) return;
    releaseTopic?.(); topicName = name; releaseTopic = sdk.api.events.topic(name);
  }
  function schedule(delay) {
    if (loadTimer) return;
    const wait = Math.max(delay, 2500 - (Date.now() - lastLoad));
    loadTimer = setTimeout(() => { loadTimer = 0; load(false); }, Math.max(0, wait));
  }
  setInterval(() => { if (uid && document.visibilityState !== 'hidden' && Date.now() - lastLoad > 29500) load(false); }, 10000);
  window.addEventListener('online', () => uid && load(false));
  async function load(first) {
    if (!sdk || !uid || loading) return;
    loading = true; lastLoad = Date.now();
    const owner = uid, g = game;
    try {
      const r = await call('GET', '/v1/champ/home?game=' + encodeURIComponent(g));
      if (owner !== uid || g !== game) return;
      const prevMonth = home?.month;
      home = r.data;
      if (prevMonth && prevMonth !== home.month) { standings = null; pastChamps = null; }
      watchTopic(home.month);
      if (!div || first) div = home.me?.division || home.eligible?.division || 'bronze';
      $('chLoading').hidden = true; $('chApp').hidden = false; status('');
      render();
    } catch (e) {
      if (owner !== uid) return;
      if (!home) { $('chLoading').hidden = true; guest(errText(e), true); }
      else status(errText(e));
    } finally { loading = false; }
  }

  // ---- rendering ---------------------------------------------------------------------
  function render() {
    drawGames(); drawHero(); drawTest(); drawDivs(); drawTabs();
    if (tab === 'standings') drawStandings(false);
    if (tab === 'bracket') drawBracket();
    if (tab === 'watch') drawWatch();
    if (tab === 'champions') drawChampions(false);
    if (tab === 'trophies') drawTrophies(false);
    if (tab === 'rules') drawRules();
    const live = liveMatches().length;
    $('chLiveBadge').hidden = !live; $('chLiveBadge').textContent = live ? String(live) : '';
  }
  function drawGames() {
    const nav = $('chGames');
    const entered = new Set((home?.games || []).filter(x => x.entered).map(x => x.game));
    nav.innerHTML = GAMES.map(([g, icon, name]) => `<button data-game="${g}" aria-pressed="${g === game}"><span aria-hidden="true">${icon}</span>${esc(t(name))}${entered.has(g) ? '<i class="ch-dot" aria-label="' + esc(t('Entered')) + '"></i>' : ''}</button>`).join('');
  }
  $('chGames').addEventListener('click', e => {
    const b = e.target.closest('[data-game]');
    if (!b || b.dataset.game === game) return;
    game = b.dataset.game; try { localStorage.setItem('cu-champ-game', game); } catch (_) {}
    home = null; standings = null; pastChamps = null; div = null;
    $('chHero').innerHTML = '<div class="ch-skeleton"><i></i></div>';
    load(true);
  });

  // The next moment the page counts down to.
  function target(c) {
    const s = c.schedule, ph = c.phase;
    if (ph === 'qualifying') return [s.qualEnd, 'Qualification ends in'];
    if (ph === 'closed') return [s.checkin, 'Check-in opens in'];
    if (ph === 'checkin') return [s.finalsStart, 'Finals start in'];
    if (ph === 'finished' || ph === 'cancelled') return [s.next, 'Next championship opens in'];
    return [0, ''];
  }
  function prizeFor(d) { const p = home?.rules?.prizes?.[d]; return p ? p[0] : 0; }
  function heroText(c, me, el) {
    const ph = c.phase, d = me?.division || el?.division || 'bronze', dd = c.divisions[d];
    if (c.paused) return t('The referee paused this championship. Timers are stopped and nothing is lost. It continues soon.');
    if (ph === 'qualifying') {
      if (!el?.ok) return pl(Math.max(1, el.need - el.played), 'Play {0} more Arena match to enter. Every finished match counts.', 'Play {0} more Arena matches to enter. Every finished match counts.');
      if (!me) return fmt('You would play in the {0}. Enter for free, then play rated qualifier matches against players of your division.', t(DIV[d]));
      if (me.dq) return t('A referee removed you from this championship.');
      return me.onTrack ? fmt('You are in the top {0} with {1} points. Keep playing to stay above the line.', home.rules.qualify, num(me.points)) : me.counted < home.rules.minQual ? pl(home.rules.minQual - me.counted, 'Play {0} more counted qualifier to be ranked for the finals.', 'Play {0} more counted qualifiers to be ranked for the finals.') : fmt('The top {0} of your division reach the finals. Win qualifiers to climb.', home.rules.qualify);
    }
    if (ph === 'closing') return t('Qualification has ended. The final standings and brackets are being drawn.');
    if (ph === 'closed' || ph === 'checkin' || ph === 'starting') {
      if (me?.qualified) return me.checkedIn ? t('You are checked in. Stay in Card Universe: your first match opens on its own when the finals start.') : ph === 'closed' ? fmt('You qualified as seed {0}! Check in during the hour before the finals.', me.seed || '—') : fmt('You qualified as seed {0}! Check in now or you lose your place.', me.seed || '—');
      return fmt('The finals start on {0}. Watch them live here.', when(c.schedule.finalsStart));
    }
    if (ph === 'finals') {
      if (home.active && home.finalsBusy) return t('Your finals match is on. Open it now: the clock is running.');
      if (me?.place) return fmt('Your championship is over. Your result: {0}.', placeText(me.place));
      return dd.status === 'playing' ? t('The finals are being played. Watch any match with a 20-second delay.') : t('The finals are being played.');
    }
    if (ph === 'finished') {
      const ch = dd.champion;
      if (me?.place === 1) return fmt('You won the {0}! Your trophy is in the cabinet.', t(DIV[d]));
      if (me?.place) return fmt('Your result in the {0}: {1}.', t(DIV[d]), placeText(me.place));
      return ch ? fmt('{0} is the champion of the {1}.', ch.name, t(DIV[d])) : t('This championship has finished.');
    }
    if (ph === 'cancelled') return t('This championship was cancelled by the referee. No results count.') + (c.cancelled?.reason ? ' ' + c.cancelled.reason : '');
    return '';
  }
  const placeText = p => p === 1 ? t('Champion') : p === 2 ? t('Runner-up') : p <= 4 ? t('Semifinalist') : p <= 8 ? t('Quarterfinalist') : t('Top 16');
  function drawHero() {
    const el = $('chHero');
    if (!home) return;
    const c = home.champ, me = home.me, elig = home.eligible, ph = c.phase;
    const d = me?.division || elig?.division || 'bronze', dd = c.divisions[d];
    const [at, label] = target(c);
    let cta = '', progress = '';
    const btn = (id, text, cls = 'ch-gold', extra = '') => `<button class="ch-btn ${cls}" id="${id}"${busy ? ' disabled' : ''}${extra}>${esc(t(text))}</button>`;
    const link = (href, text, cls = 'ch-gold') => `<a class="ch-btn ${cls}" href="${href}">${esc(t(text))}</a>`;
    if (home.active) cta = link('arena.html', home.finalsBusy ? '⚔️ Open my finals match' : '⚔️ Open my match');
    else if (c.paused) cta = '';
    else if (ph === 'qualifying') {
      if (!elig.ok) cta = link('arena.html', '⚔️ Play in the Arena');
      else if (!me) cta = btn('chEnter', '🏆 Enter the championship');
      else if (me.dq) cta = '';
      else if (home.queue) cta = link('arena.html', '🔎 Searching… open Arena') + btn('chCancel', 'Cancel search', '');
      else {
        const capped = me.today >= home.rules.cap, locked = me.abandonsToday >= home.rules.abandon;
        cta = btn('chQueue', '⚔️ Play a qualifier', 'ch-gold', capped || locked ? ' disabled' : '');
        if (capped) cta += `<p class="ch-note">${esc(fmt('You played {0} counted qualifiers today. More tomorrow (UTC).', home.rules.cap))}</p>`;
        else if (locked) cta += `<p class="ch-note">${esc(t('You left too many qualifiers today. The queue opens again tomorrow (UTC).'))}</p>`;
      }
    } else if (ph === 'checkin' && me?.qualified && !me.checkedIn && !me.dq) cta = btn('chCheckin', '✅ Check in now');
    else if ((ph === 'finals' || ph === 'starting' || ph === 'checkin' || ph === 'closed') && liveMatches().length) cta = btn('chWatchTab', '📺 Watch the finals', '');
    if (me && !me.dq && (ph === 'qualifying' || ph === 'closing')) {
      const min = home.rules.minQual, line = home.rules.qualify, ent = dd.entrants || 0;
      const pct = me.counted < min ? me.counted / min * 50 : me.rank <= line ? 100 : Math.max(50, 100 - (me.rank - line) / Math.max(1, ent - line) * 50);
      progress = `<div class="ch-progress"><div class="ch-stats"><span><b>${me.rank ? '#' + num(me.rank) : '—'}</b><small>${esc(fmt('of {0}', num(ent)))}</small></span><span><b>${num(me.points)}</b><small>${esc(t('Points'))}</small></span><span><b>${me.wins}-${me.draws}-${me.losses}</b><small>${esc(t('W-D-L'))}</small></span><span><b>${me.today}/${home.rules.cap}</b><small>${esc(t('Today'))}</small></span></div>`
        + `<div class="ch-track" role="progressbar" aria-label="${esc(t('Qualification progress'))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}"><i style="width:${pct.toFixed(1)}%"></i><s style="left:50%"></s></div>`
        + `<p class="ch-muted ch-small">${esc(me.onTrack ? t('✓ On track for the finals') : me.counted < min ? fmt('{0} / {1} counted qualifiers', me.counted, min) : fmt('Reach the top {0} to qualify', line))}</p></div>`;
    } else if (me?.qualified && !me.place && ph !== 'cancelled') {
      progress = `<div class="ch-progress"><div class="ch-stats"><span><b>${me.seed ? '#' + me.seed : '—'}</b><small>${esc(t('Seed'))}</small></span><span><b>${num(me.points)}</b><small>${esc(t('Points'))}</small></span><span><b>${esc(me.checkedIn ? '✓' : '—')}</b><small>${esc(t('Checked in'))}</small></span></div></div>`;
    }
    const pill = c.paused ? `<span class="ch-phase ch-phase-paused">⏸ ${esc(t('Paused'))}</span>` : `<span class="ch-phase ch-phase-${ph}">${ph === 'finals' ? '<i class="ch-live-dot"></i>' : ''}${esc(t(PHASE[ph] || ph))}</span>`;
    const prize = prizeFor(d);
    el.dataset.div = d;
    el.innerHTML = `<div class="ch-hero-glow" aria-hidden="true"></div><div class="ch-hero-top"><span class="ch-overline">${gameIcon(game)} ${esc(gameName(game))} · ${esc(A ? A.month(home.month) : home.month)}</span>${pill}</div>`
      + `<div class="ch-hero-main"><div class="ch-hero-crest">${A ? A.crest(d, 74) : ''}</div><div class="ch-hero-copy"><small>${esc(me ? t('Your division') : t('Your division would be'))}</small><h2>${esc(t(DIV[d]))}</h2><p>${esc(heroText(c, me, elig))}</p></div><div class="ch-hero-cup" aria-hidden="true">${A ? A.trophy(d, 1, 92) : ''}</div></div>`
      + (at ? `<div class="ch-countdown"><small>${esc(t(label))}</small><b id="chCount" data-at="${at}">${esc(left(at - now()))}</b><span class="ch-muted ch-small">${esc(when(at))}</span></div>` : '')
      + progress
      + (cta ? `<div class="ch-cta">${cta}</div>` : '')
      + `<p class="ch-prize">🏆 ${esc(fmt('Champion: {0} coins and the {1} title', num(prize), t((TITLES.find(x => x[0] === 'title:champ-' + (d === 'champion' ? 'grand' : d)) || [])[1] || '')))}</p>`;
    $('chEnter') && ($('chEnter').onclick = () => act(() => call('POST', '/v1/champ', { op: 'enter', data: { game } }), r => fmt('You entered the {0}. Good luck!', t(DIV[r.division]))));
    $('chCheckin') && ($('chCheckin').onclick = () => act(() => call('POST', '/v1/champ', { op: 'checkin', data: { game } }), 'Checked in. See you at the finals!'));
    $('chQueue') && ($('chQueue').onclick = async () => {
      const r = await act(() => call('POST', '/v1/arena', { op: 'queue', data: { mode: 'champ', game } }));
      if (r && (r.waiting || r.matched)) { toast(r.matched ? 'Match found! Opening your table…' : 'Searching for an opponent of your division…'); setTimeout(() => { location.href = 'arena.html'; }, 500); }
      else if (r && r.closed) toast('Qualification is closed.', false);
    });
    $('chCancel') && ($('chCancel').onclick = () => act(() => call('POST', '/v1/arena', { op: 'cancel', data: {} }), 'Search cancelled.'));
    $('chWatchTab') && ($('chWatchTab').onclick = () => setTab('watch'));
  }
  setInterval(() => {
    const x = $('chCount');
    if (!x) return;
    const ms = Number(x.dataset.at) - now();
    x.textContent = left(ms);
    if (ms <= 0 && uid && Date.now() - lastLoad > 4000) schedule(500);
  }, 1000);
  function drawTest() {
    const show = !!home?.testing && ['qualifying', 'closing', 'closed', 'checkin', 'starting'].includes(home.champ.phase) && home.exists;
    $('chTest').hidden = !show;
  }
  $('chTest').addEventListener('click', e => {
    const b = e.target.closest('[data-step]');
    if (b) act(() => call('POST', '/v1/champ', { op: 'test', data: { game, step: b.dataset.step } }), 'Done.');
  });
  function drawDivs() {
    const box = $('chDivs');
    box.hidden = !['standings', 'bracket'].includes(tab);
    if (!home) return;
    box.innerHTML = DIVS.map(d => {
      const x = home.champ.divisions[d];
      const count = home.champ.status === 'qualifying' ? pl(x.entrants || 0, '{0} player', '{0} players') : x.status === 'playing' ? t('Live') : x.status === 'done' ? t('Final results') : fmt('{0} qualified', num(x.qualified));
      return `<button data-div="${d}" aria-pressed="${d === div}" class="ch-div-${d}">${A ? A.crest(d, 26) : ''}<span><b>${esc(t(SHORT[d]))}</b><small>${esc(count)}</small></span></button>`;
    }).join('');
  }
  $('chDivs').addEventListener('click', e => {
    const b = e.target.closest('[data-div]');
    if (!b) return;
    div = b.dataset.div; standings = null; drawDivs();
    if (tab === 'standings') drawStandings(true); else drawBracket();
  });

  // ---- tabs -------------------------------------------------------------------------
  const PANELS = { standings: 'chPanelStandings', bracket: 'chPanelBracket', watch: 'chPanelWatch', champions: 'chPanelChampions', trophies: 'chPanelTrophies', rules: 'chPanelRules' };
  function defaultTab() {
    const ph = home?.champ?.phase;
    return ph === 'finals' || ph === 'finished' || ph === 'starting' || ph === 'checkin' ? 'bracket' : 'standings';
  }
  function drawTabs() {
    if (!tab) {
      const h = location.hash.slice(1);
      tab = PANELS[h] ? h : defaultTab();
      if (/^report=/.test(h)) setTimeout(() => report(h.slice(7)), 0);
    }
    $('chTabs').querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tab === tab)));
    for (const [k, id] of Object.entries(PANELS)) $(id).hidden = k !== tab;
  }
  function setTab(k) {
    tab = k; drawTabs(); drawDivs();
    try { history.replaceState?.(null, '', '#' + k); } catch (_) {}
    render();
  }
  $('chTabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab); });
  $('chCabLink').addEventListener('click', e => { e.preventDefault(); if (home) { setTab('trophies'); $('chTabs').scrollIntoView({ behavior: 'smooth', block: 'start' }); } });
  window.addEventListener('hashchange', () => {
    const h = location.hash.slice(1);
    if (PANELS[h] && h !== tab && home) setTab(h);
    else if (/^report=/.test(h)) report(h.slice(7));
  });

  // ---- standings --------------------------------------------------------------------
  async function drawStandings(force) {
    const p = $('chPanelStandings');
    if (!home) return;
    const id = home.champ.id, key = id + '/' + div;
    if (!home.exists) { p.innerHTML = `<h2>${esc(t('Standings'))}</h2><p class="ch-empty">${esc(t('Nobody has entered this month’s championship yet. Be the first!'))}</p>`; return; }
    const fresh = standings && standings.key === key && Date.now() - standings.at < 30000;
    if (fresh && !force) return paintStandings();
    if (!standings || standings.key !== key) p.innerHTML = `<h2>${esc(t('Standings'))}</h2><div class="ch-skeleton"><i></i><i></i></div>`;
    try {
      const r = await call('GET', `/v1/champ/standings/${encodeURIComponent(id)}/${div}`);
      if (!home || home.champ.id !== id) return;
      standings = { key, at: Date.now(), data: r.data };
      paintStandings();
    } catch (e) { p.innerHTML = `<h2>${esc(t('Standings'))}</h2><p class="ch-empty">${esc(errText(e))}</p>`; }
  }
  function paintStandings() {
    const p = $('chPanelStandings'), s = standings.data;
    const row = r => `<li class="ch-srow${r.me ? ' me' : ''}${r.qualified ? ' q' : ''}"><span class="ch-rank">${r.rank <= 3 ? ['🥇', '🥈', '🥉'][r.rank - 1] : num(r.rank)}</span><span class="ch-who">${user(r.name)}${r.me ? ` <em>${esc(t('you'))}</em>` : ''}<small>${r.wins}-${r.draws}-${r.losses} · ${esc(fmt('{0} counted', r.counted))}</small></span><b class="ch-pts">${num(r.points)}</b></li>`;
    let list = '';
    s.rows.forEach((r, i) => { list += row(r); if (i === s.line - 1 && s.rows.length > s.line) list += `<li class="ch-line" aria-hidden="true"><span>${esc(fmt('Qualification line · top {0}', s.line))}</span></li>`; });
    if (s.mine) list += `<li class="ch-gap" aria-hidden="true">⋯</li>` + row(s.mine);
    p.innerHTML = `<div class="ch-panel-head"><div><h2>${esc(t(DIV[div]))}</h2><p class="ch-muted">${esc(s.closed ? t('Final qualification standings. Qualified players are marked.') : fmt('Win 3 · draw 1 · loss 0. At least {0} counted qualifiers to be ranked for the finals.', s.minQual))}</p></div><button class="ch-btn" id="chStandRefresh" aria-label="${esc(t('Refresh'))}">↻</button></div>`
      + (s.rows.length ? `<ol class="ch-standings">${list}</ol>` : `<p class="ch-empty">${esc(t('No qualifiers played in this division yet.'))}</p>`)
      + `<p class="ch-muted ch-small">${esc(fmt('Updated {0}', new Date(s.at).toLocaleTimeString(lang(), { hour: '2-digit', minute: '2-digit' })))}</p>`;
    $('chStandRefresh').onclick = () => drawStandings(true);
  }
  // Standings change with every qualifier; refresh them at most once a minute while they are open.
  clearInterval(standTimer);
  standTimer = setInterval(() => { if (tab === 'standings' && home?.exists && document.visibilityState !== 'hidden' && standings && Date.now() - standings.at > 60000) drawStandings(true); }, 15000);

  // ---- bracket ----------------------------------------------------------------------
  function slotHtml(x) {
    const pl = (who, side) => {
      const won = x.winner === side, lost = x.winner && x.winner !== side;
      if (!who) return `<div class="ch-pl empty"><span class="ch-seed"></span><span class="ch-name">${esc(x.a || x.b ? (x.by === 'bye' ? t('Bye') : t('To be decided')) : t('To be decided'))}</span></div>`;
      return `<div class="ch-pl${won ? ' won' : ''}${lost ? ' lost' : ''}${who.me ? ' me' : ''}"><span class="ch-seed">${who.seed || ''}</span><span class="ch-name">${user(who.name)}</span>${won ? '<b aria-label="' + esc(t('Winner')) + '">✓</b>' : ''}</div>`;
    };
    let foot = '';
    if (x.live && x.mine) foot = `<a class="ch-btn ch-gold ch-mini" href="arena.html">${esc(t('Open my match'))}</a>`;
    else if (x.live && x.match) foot = `<a class="ch-btn ch-mini" href="arena.html#watch=${esc(x.match)}">📺 ${esc(t('Watch'))}</a>`;
    else if (x.live) foot = `<span class="ch-tag live"><i class="ch-live-dot"></i>${esc(t('Live'))}</span>`;
    else if (x.by && BY[x.by]) foot = `<span class="ch-tag">${esc(t(BY[x.by]))}</span>`;
    return `<div class="ch-match${x.live ? ' is-live' : ''}${x.mine ? ' is-mine' : ''}">${pl(x.a, 'a')}${pl(x.b, 'b')}${foot ? `<div class="ch-match-foot">${foot}</div>` : ''}</div>`;
  }
  function drawBracket() {
    const p = $('chPanelBracket');
    if (!home) return;
    const c = home.champ, x = c.divisions[div];
    const head = `<div class="ch-panel-head"><div><h2>${esc(t(DIV[div]))}</h2><p class="ch-muted">${esc(fmt('{0} qualified · {1} checked in', num(x.qualified), num(x.checked)))}</p></div></div>`;
    if (!x.rounds.length) {
      const why = x.status === 'none' ? t('Fewer than two qualified players checked in, so there is no final in this division this month.')
        : c.status === 'qualifying' ? fmt('The bracket is drawn when qualification ends on {0}. The top {1} of each division go through; the best seeds get byes when the bracket is not full.', when(c.schedule.qualEnd), home.rules.qualify)
        : c.status === 'cancelled' ? t('This championship was cancelled.')
        : fmt('Qualified players check in from {0}. The bracket is seeded from the check-ins when the finals start at {1}.', when(c.schedule.checkin), when(c.schedule.finalsStart));
      p.innerHTML = head + `<div class="ch-bracket-empty">${A ? A.trophy(div, 1, 80) : ''}<p>${esc(why)}</p></div>`;
      return;
    }
    const cols = x.rounds.map((round, r) => `<div class="ch-round" style="--n:${round.length}"><h3>${esc(t(STAGE[round[0]?.stage] || 'Round'))}</h3><div class="ch-round-list">${round.map(slotHtml).join('')}</div></div>`).join('');
    const champ = x.champion ? `<div class="ch-round ch-round-champ"><h3>${esc(t('Champion'))}</h3><div class="ch-round-list"><div class="ch-champ-card">${A ? A.trophy(div, 1, 70) : ''}<b>${user(x.champion.name)}</b></div></div></div>` : '';
    const podium = x.podium?.length ? `<div class="ch-podium">${x.podium.map(w => `<div class="ch-pod ch-pod-${w.place}">${A ? A.trophy(div, w.place, w.place === 1 ? 64 : 50) : ''}<b>${user(w.name)}</b><small>${esc(placeText(w.place))}</small></div>`).join('')}</div>` : '';
    const mineRow = x.rounds.flat().find(s => s.mine);
    const reportBtn = home.active && mineRow ? `<button class="ch-btn ch-link" id="chReportMine">🚩 ${esc(t('Report a problem with my match'))}</button>` : '';
    p.innerHTML = head + podium + `<div class="ch-bracket" tabindex="0" aria-label="${esc(t('Bracket'))}">${cols}${champ}</div><p class="ch-muted ch-small">${esc(t('Swipe sideways to see every round. A player who doesn’t make a first move within 5 minutes loses the match.'))}</p>` + reportBtn;
    $('chReportMine') && ($('chReportMine').onclick = () => report(home.active));
  }

  // ---- watch ------------------------------------------------------------------------
  function liveMatches() {
    if (!home) return [];
    const out = [];
    for (const d of DIVS) for (const round of home.champ.divisions[d].rounds) for (const s of round) if (s.live && s.match) out.push({ ...s, div: d });
    return out;
  }
  function drawWatch() {
    const p = $('chPanelWatch'), list = liveMatches(), c = home.champ;
    const rows = list.map(m => `<a class="ch-live" href="arena.html#watch=${esc(m.match)}">${A ? A.crest(m.div, 30) : ''}<span><b>${user(m.a?.name)} <i>vs</i> ${user(m.b?.name)}</b><small>${esc(t(SHORT[m.div]))} · ${esc(t(STAGE[m.stage] || 'Round'))}</small></span><span class="ch-tag live"><i class="ch-live-dot"></i>${esc(t('Watch'))}</span></a>`).join('');
    const none = c.phase === 'finished' ? t('The finals are over. See the champions and replays of the results in the bracket.') : fmt('No finals matches are being played right now. The finals start on {0}.', when(c.schedule.finalsStart));
    p.innerHTML = `<h2>${esc(t('Watch the finals'))}</h2><div class="ch-fair"><b>🛡️ ${esc(t('Fair spectating'))}</b><p class="ch-muted">${esc(fmt('Spectators see each table {0} seconds late and never see anyone’s cards. Players can’t watch their own match, and spectator chat is closed during finals matches.', home.rules.delay))}</p></div>`
      + (rows ? `<div class="ch-live-list">${rows}</div>` : `<p class="ch-empty">${esc(none)}</p>`)
      + `<p class="ch-muted ch-small">${esc(t('Qualifier matches are listed in Arena › Live with the same delay.'))} <a href="arena.html#live">${esc(t('Open Live'))} →</a></p>`;
  }

  // ---- champions (history) ------------------------------------------------------------
  async function drawChampions(force) {
    const p = $('chPanelChampions');
    if (!pastChamps || pastChamps.game !== game || force) {
      p.innerHTML = `<h2>${esc(t('Past champions'))}</h2><div class="ch-skeleton"><i></i></div>`;
      try { pastChamps = (await call('GET', '/v1/champ/history?game=' + encodeURIComponent(game))).data; }
      catch (e) { p.innerHTML = `<h2>${esc(t('Past champions'))}</h2><p class="ch-empty">${esc(errText(e))}</p>`; return; }
      if (tab !== 'champions') return;
    }
    const rows = pastChamps.rows.map(h => `<article class="ch-hist"><header><b>${esc(A ? A.month(h.month) : h.month)}</b>${h.status === 'cancelled' ? `<span class="ch-tag">${esc(t('Cancelled'))}</span>` : ''}</header><div class="ch-hist-grid">${DIVS.map(d => {
      const x = h.divisions[d], first = x.podium.find(w => w.place === 1), second = x.podium.find(w => w.place === 2);
      return `<div class="ch-hist-div">${A ? A.crest(d, 28) : ''}<span><small>${esc(t(SHORT[d]))}</small>${first ? `<b>👑 ${user(first.name)}${first.me ? ` <em>${esc(t('you'))}</em>` : ''}</b>${second ? `<small>${esc(t('Runner-up'))}: ${user(second.name)}</small>` : ''}` : `<small class="ch-muted">${esc(x.status === 'none' ? t('No final') : t('—'))}</small>`}</span></div>`;
    }).join('')}</div></article>`).join('');
    p.innerHTML = `<h2>${esc(t('Past champions'))}</h2><p class="ch-muted">${esc(fmt('Every month’s winners of {0}.', gameName(game)))}</p>` + (rows || `<p class="ch-empty">${esc(fmt('The first champions will be crowned on {0}.', when(home.champ.schedule.finalsStart)))}</p>`);
  }

  // ---- trophies ---------------------------------------------------------------------
  async function drawTrophies(force) {
    const p = $('chPanelTrophies');
    if (!mine || force) {
      p.innerHTML = `<h2>${esc(t('Trophy cabinet'))}</h2><div class="ch-skeleton"><i></i></div>`;
      try { mine = (await call('GET', '/v1/champ/me')).data; }
      catch (e) { p.innerHTML = `<h2>${esc(t('Trophy cabinet'))}</h2><p class="ch-empty">${esc(errText(e))}</p>`; return; }
      if (tab !== 'trophies') return;
    }
    let s = null; try { s = E?.read?.(); } catch (_) { s = null; }
    const owns = id => { try { return !!(s && E.owns(s, id)); } catch (_) { return false; } };
    const titles = TITLES.map(([id, name, how]) => {
      const x = E?.byId?.[id], has = owns(id);
      return `<li class="ch-title-row${has ? ' got' : ''}"><span class="ch-title-art">${window.CUPassArt?.titleHtml && x ? window.CUPassArt.titleHtml(id.slice(6)) : esc(t(name))}</span><small>${esc(t(how))}${x && window.CURarity ? ' ' + window.CURarity.badge(x, { short: true }) : ''}</small><b>${has ? '✓ ' + esc(t('Owned')) : '🔒'}</b></li>`;
    }).join('');
    const entries = (mine.entries || []).slice(0, 12).map(e => {
      const [m, g] = [e.champ.slice(0, 7), e.champ.slice(8)];
      return `<li class="ch-entry"><span>${gameIcon(g)}</span><span><b>${esc(gameName(g))} · ${esc(A ? A.month(m) : m)}</b><small>${esc(t(DIV[e.division] || e.division))} · ${esc(pl(e.points, '{0} point', '{0} points'))} · ${e.wins}-${e.draws}-${e.losses}</small></span><b>${esc(e.dq ? t('Removed') : e.place ? placeText(e.place) : e.qualified ? t('Qualified') : '—')}</b></li>`;
    }).join('');
    p.innerHTML = `<h2>${esc(t('Trophy cabinet'))}</h2>${A ? A.cabinet(mine, { self: true }) : ''}<h3>${esc(t('Championship titles'))}</h3><p class="ch-muted">${esc(t('Exclusive titles arrive with your prize as a gift. Equip them in Inventory › Titles.'))}</p><ul class="ch-titles">${titles}</ul><a class="ch-btn" href="club.html#inventory">${esc(t('Open inventory'))} →</a>`
      + (entries ? `<h3>${esc(t('My championships'))}</h3><ul class="ch-entries">${entries}</ul>` : '');
  }

  // ---- rules ------------------------------------------------------------------------
  function drawRules() {
    const p = $('chPanelRules'), r = home.rules;
    const prize = d => r.prizes[d].map(n => num(n));
    p.innerHTML = `<h2>${esc(t('How championships work'))}</h2><ol class="ch-rules">`
      + `<li><b>${esc(t('Divisions'))}</b><span>${esc(fmt('Your division is set when you enter, from your best Arena rating this season or last: Bronze below {0}, Silver from {0}, Gold from {1}, Champion from {2}.', num(r.from.silver), num(r.from.gold), num(r.from.champion)))}</span></li>`
      + `<li><b>${esc(t('Qualification'))}</b><span>${esc(fmt('From the 1st until the last Saturday of the month, play rated qualifier matches against players of your division. Win 3 points, draw 1, loss 0. Up to {0} qualifiers count each day (UTC).', r.cap) + ' ' + fmt('Counted qualifiers needed for the finals: {0}.', r.minQual))}</span></li>`
      + `<li><b>${esc(t('Fair play'))}</b><span>${esc(fmt('The same two players count at most {0} times a day and {1} times a month. Leaving a match or running out of time costs a point; after {2} in a day the queue closes until tomorrow.', r.pairDay, r.pairTotal, r.abandon) + (r.minPlayed ? ' ' + fmt('Accounts need {0} finished Arena matches to enter.', r.minPlayed) : ''))}</span></li>`
      + `<li><b>${esc(t('Finals weekend'))}</b><span>${esc(fmt('The top {0} of each division qualify. Check in during the hour before the finals (last Saturday, 15:00 UTC). The bracket is seeded by the standings; the best seeds get byes. A player who doesn’t move within {1} minutes loses that match; a draw is replayed.', r.qualify, r.show))}</span></li>`
      + `<li><b>${esc(t('Results'))}</b><span>${esc(t('The server checks every move and decides every result. Referees can pause a championship, replay or award a match and remove cheaters. Report a problem from the bracket or the match screen.'))}</span></li></ol>`
      + `<h3>${esc(t('Prizes'))}</h3><div class="ch-prize-table" role="table"><div role="row" class="ch-ph"><span role="columnheader">${esc(t('Division'))}</span><span role="columnheader">1</span><span role="columnheader">2</span><span role="columnheader">3–4</span><span role="columnheader">5–8</span><span role="columnheader">9–16</span></div>`
      + DIVS.map(d => `<div role="row"><span role="cell">${A ? A.crest(d, 20) : ''} ${esc(t(SHORT[d]))}</span>${prize(d).map(n => `<span role="cell">${n}</span>`).join('')}</div>`).join('')
      + `</div><p class="ch-muted ch-small">${esc(t('Coins in 🪙. Every finalist also gets exclusive titles; the top 3 get a trophy in their cabinet. Prizes arrive as a gift once and never twice.'))}</p>`;
  }

  // ---- reports ----------------------------------------------------------------------
  function report(match) {
    if (!/^[0-9a-f-]{36}$/.test(match || '')) return;
    openDialog(`<h2>🚩 ${esc(t('Report a problem'))}</h2><p class="ch-muted">${esc(t('A referee reviews every report. Reports are open for 24 hours after a match. Only the players of a match can report it.'))}</p><form id="chReportForm" class="ch-form"><label for="chReason">${esc(t('What happened?'))}</label><select id="chReason" required>${REASONS.map(([k, l]) => `<option value="${k}">${esc(t(l))}</option>`).join('')}</select><label for="chNote">${esc(t('Details (optional)'))}</label><textarea id="chNote" maxlength="200" rows="3" placeholder="${esc(t('No links, emails or phone numbers.'))}"></textarea><button class="ch-btn ch-gold ch-wide">${esc(t('Send report'))}</button></form>`, box => {
      box.querySelector('#chReportForm').onsubmit = async e => {
        e.preventDefault();
        const b = box.querySelector('button.ch-gold'); b.disabled = true;
        try {
          await call('POST', '/v1/champ', { op: 'report', data: { match, reason: box.querySelector('#chReason').value, note: box.querySelector('#chNote').value.trim() } });
          closeDialog(); toast('Thank you. A referee will look at it.');
          if (/^#report=/.test(location.hash)) try { history.replaceState?.(null, '', '#' + (tab || 'standings')); } catch (_) {}
        } catch (err) { b.disabled = false; toast(errText(err), false); }
      };
    });
  }

  window.addEventListener('app-language', () => { if (home) render(); });
  start();
})();

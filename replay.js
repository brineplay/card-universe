// Card Universe 7.3 — Arena replays (replay.html).
//  replay.html            the player's last 20 Arena matches (GET /v1/social/replays)
//  replay.html?id=<match> one of them: the match is rebuilt here, move by move, with the
//                         same engine as the server (party-engine.js), from the dealing
//                         seed and the logged moves; a hash of the final position proves
//                         the rebuild is exact. Players of the match may show every hand.
//  replay.html?s=<token>  a replay a player chose to share: the server sends only that
//                         player's own view after each move (no other hand, no names).
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const E = window.PartyEngine, C = window.CUCosmetics;
  const t = s => (window.CardLocales && window.CardLocales.t ? window.CardLocales.t(s) : s);
  const fmt = (s, ...a) => t(s).replace(/\{(\d)\}/g, (_, i) => a[i]);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const gname = id => window.CUSocialLive?.gameName?.(id) || id;
  const gicon = id => window.CUSocialLive?.gameIcon?.(id) || '🃏';
  const lang = () => window.CardLocales?.get?.() || 'en';
  const MODES = { casual: 'Quick match', ranked: 'Ranked duel', friend: 'Friend match', room: 'Private table', tournament: 'Cup match', weekend: 'Weekend cup' };
  const q = new URLSearchParams(location.search), ID = q.get('id'), SHARE = q.get('s');
  let sdk = null, rep = null, frames = [], at = 0, seat = 0, all = false, playing = false, speed = 1, playTimer = 0, shared = false;

  const status = s => { $('rpStatus').textContent = s ? t(s) : ''; };
  function node(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  const userText = (tag, cls, text) => { const e = node(tag, cls, text); e.setAttribute('data-user-text', ''); return e; };

  // ---- the engine rebuild (the same steps as backend/arena/social.cjs reconstruct) ----------
  const rt = x => JSON.parse(JSON.stringify(x));
  async function hash(s) {
    if (!crypto?.subtle) return null;
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(s)));
    return Array.from(new Uint8Array(d), b => b.toString(16).padStart(2, '0')).join('').slice(0, 24);
  }
  async function rebuild(r) {
    const states = [];
    let s = rt(E.create(r.game, r.n, r.seed)), ok = true;
    states.push(rt(s));
    for (const [p, action, rng] of r.moves) {
      s.trainingRng = Number.isInteger(rng) ? rng : 0;
      const applied = E.trainingApply(s, p, action);
      delete s.trainingRng;
      if (!applied) { ok = false; break; }
      s = rt(s);
      states.push(rt(s));
    }
    if (ok && s.phase !== 'end') {
      s.phase = 'end'; s.actor = -1; s.winners = r.end.winners.slice(); s.reason = r.end.reason; s.rev++;
      states.push(rt(s));
    }
    const h = ok ? await hash(s) : null;
    return { states, ok: ok && (h === null || h === r.hash), checked: h !== null };
  }

  // ---- cards and the table (as in the Arena) ---------------------------------------------------------
  const colors = { red: '#bd243e', yellow: '#cb981e', green: '#287c4c', blue: '#2869a9', wild: '#26312d' }, faces = { skip: '⊘', reverse: '⇄', d2: '+2', d4: '+4', wild: '✦' };
  function card(c, small = false) {
    const e = node('div', 'ar-card' + (c?.c ? ' uno' : ['♥', '♦'].includes(c?.s) ? ' red' : '') + (small ? ' rp-small' : ''), c ? (c.c ? faces[c.t] || c.t : c.r + c.s) : '♠');
    if (c?.c) e.style.setProperty('--ar-color', colors[c.c] || '#39463c');
    if (c) e.setAttribute('aria-label', c.c ? c.c + ' ' + c.t : c.r + ' ' + c.s);
    C?.append?.(e, c || null, { mode: rep?.game, uno: frameView(at, seat)?.kind === 'uno' });
    return e;
  }
  const SUITS = ['♠', '♥', '♣', '♦'], UNO_ORDER = ['red', 'yellow', 'green', 'blue', 'wild'];
  const face = c => Number.isFinite(c.v) ? c.v : ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'].indexOf(c.r);
  function sorted(v, hand) {
    const h = hand.slice(), unoRank = c => /^\d+$/.test(c.t) ? Number(c.t) : ({ skip: 20, reverse: 21, d2: 22, wild: 30, d4: 31 }[c.t] ?? 25);
    if (v.kind === 'uno') return h.sort((a, b) => UNO_ORDER.indexOf(a.c) - UNO_ORDER.indexOf(b.c) || unoRank(a) - unoRank(b) || a.id - b.id);
    if (v.kind === 'durak') return h.sort((a, b) => Number(a.s === v.trump) - Number(b.s === v.trump) || face(a) - face(b) || SUITS.indexOf(a.s) - SUITS.indexOf(b.s));
    return h.sort((a, b) => SUITS.indexOf(a.s) - SUITS.indexOf(b.s) || face(a) - face(b));
  }
  function drawBoard(v, me) {
    C?.setContext?.(v.kind === 'uno', !!v.side);
    const board = $('rpBoard'), info = $('rpInfo');
    board.replaceChildren(); info.replaceChildren();
    const opp = (me + 1) % (rep.n || 2);
    if (v.stock !== undefined) info.append(node('span', '', t('Stock') + ': ' + v.stock));
    if (v.discardCount !== undefined) info.append(node('span', '', t('Discard') + ': ' + v.discardCount));
    if (v.trump) info.append(node('span', '', t('Trump') + ': ' + v.trump));
    if (v.active) info.append(node('span', '', t('Active') + ': ' + v.active));
    if (v.pen) info.append(node('span', '', t('Draw penalty') + ': ' + v.pen));
    if (v.books) info.append(node('span', '', t('Sets') + ': ' + v.books[me] + ' – ' + v.books[opp]));
    if (v.pairs) v.pairs.forEach((p, i) => { const g = node('div', 'ar-group'); g.append(node('small', '', fmt('Pair {0}', i + 1)), card(p.a)); if (p.b) g.append(card(p.b)); board.append(g); });
    if (v.top?.length) { const g = node('div', 'ar-group'); g.append(node('small', '', t('Discard pile')), card(v.top.at(-1))); board.append(g); }
    if (v.rows) for (const [s, values] of Object.entries(v.rows)) { const g = node('div', 'ar-group'); g.append(node('small', '', s), node('b', '', values.length ? values.map(n => ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'][n] || n).join(' ') : '—')); board.append(g); }
    if (v.melds) v.melds.forEach((m, i) => { const g = node('div', 'ar-group'); g.append(node('small', '', fmt('Set {0}', i + 1)), ...m.cards.map(c => card(c))); board.append(g); });
    if (!board.children.length) board.append(node('p', 'ar-muted', t('The table is ready.')));
  }
  // Which card a move used: the player's hand just before it, or the table just after it.
  function findCard(id, ...views) {
    let found = null;
    const walk = x => { if (found || !x || typeof x !== 'object') return; if (x.id === id && (x.s || x.c)) { found = x; return; } for (const k in x) if (k !== 'legal') walk(x[k]); };
    for (const v of views) walk(v);
    return found;
  }
  function actionText(a, ...views) {
    const name = c => c ? (c.c ? c.c + ' ' + (faces[c.t] || c.t) : c.r + c.s) : t('a card');
    const c = a.id !== undefined ? findCard(a.id, ...views) : null;
    const type = t({ attack: 'Attack', beat: 'Defend', transfer: 'Transfer', take: 'Take pile', pass: 'Pass', draw: 'Draw card', drawDiscard: 'Draw discard', play: rep.game === 'rummy' ? 'Discard' : 'Play', ask: 'Ask for card', meld: 'Lay down set', layoff: 'Add to set', roulette: 'Choose color' }[a.type] || a.type || '');
    if (a.type === 'meld') return type + ' ' + [a.id, a.b, a.c].map(x => name(findCard(x, ...views))).join(' / ');
    return type + (a.id !== undefined ? ' ' + name(c) : '') + (a.rank ? ' ' + a.rank : '') + (a.color ? ' · ' + a.color : '') + (a.pair !== undefined ? ' ' + fmt('on pair {0}', a.pair + 1) : '') + (a.meld !== undefined ? ' ' + fmt('on set {0}', a.meld + 1) : '');
  }

  // ---- frames: one per position --------------------------------------------------------------------------
  // Participant: states rebuilt here, any seat; shared link: the server's views of the sharer's seat.
  function frameView(i, p) {
    if (shared) return frames[i]?.v || null;
    const s = frames[i];
    if (!s) return null;
    const v = E.view(s, p); delete v.legal; return v;
  }
  function moveOf(i) {
    if (i <= 0) return null;
    if (shared) return frames[i]?.m || null;
    const mv = rep.moves[i - 1];
    return mv ? [mv[0], mv[1]] : null;
  }
  function draw() {
    const v = frameView(at, seat);
    if (!v) return;
    const n = rep.n, names = rep.names;
    // Opponents: card backs, or their cards when a player of the match shows every hand.
    const box = $('rpOpponents');
    box.replaceChildren();
    for (let k = 1; k < n; k++) {
      const p = (seat + k) % n;
      const row = node('div', 'ar-seat rp-opp' + (v.actor === p ? ' rp-turn' : '') + (v.phase === 'end' && rep.winners.includes(p) ? ' rp-won' : ''));
      const who = node('div', 'rp-who');
      who.append(node('span', 'ar-seat-icon', v.actor === p ? '⏳' : rep.winners.includes(p) && v.phase === 'end' ? '🏆' : '👤'));
      const lbl = node('div', '');
      lbl.append(userText('strong', '', names[p] || t('Opponent')), node('small', '', fmt('{0} cards', v.counts?.[p] ?? 0)));
      who.append(lbl);
      row.append(who);
      const cards = node('div', 'rp-opp-cards');
      if (all && !shared) for (const c of sorted(v, frameView(at, p).hand)) cards.append(card(c, true));
      else for (let j = 0; j < Math.min(v.counts?.[p] ?? 0, 20); j++) cards.append(node('div', 'ar-card rp-small rp-back'));
      cards.classList.toggle('rp-fan', !(all && !shared));
      cards.style.setProperty('--n', String(cards.children.length || 1));
      row.append(cards);
      box.append(row);
    }
    drawBoard(v, seat);
    // My hand (the chosen seat).
    $('rpHandName').textContent = names[seat] || t('Player');
    $('rpHandName').setAttribute('data-user-text', '');
    $('rpHandCount').textContent = fmt('{0} cards', v.hand.length);
    const hand = $('rpHand');
    hand.replaceChildren(...sorted(v, v.hand).map(c => card(c)));
    if (!v.hand.length) hand.append(node('p', 'ar-muted', v.phase === 'end' ? t('No cards left') : '—'));
    // What just happened.
    const m = moveOf(at), cap = $('rpCaption');
    cap.replaceChildren();
    if (at === 0) cap.append(node('span', '', t('Cards dealt. Press play to watch the match.')));
    else if (!m) cap.append(node('b', '', '🏁 ' + t(rep.reason || 'Match over')));
    else {
      const prev = shared ? (m[0] === rep.seat ? frames[at - 1]?.v : null) : frameView(at - 1, m[0]);
      cap.append(userText('b', '', names[m[0]] || t('Opponent')), node('span', '', ' · ' + actionText(m[1], prev, v)));
    }
    cap.classList.remove('flash'); void cap.offsetWidth; cap.classList.add('flash');
    $('rpScrub').value = at;
    $('rpStep').textContent = at === 0 ? t('Deal') : fmt('Move {0} of {1}', Math.min(at, rep.moves.length || frames.length - 1), rep.moves.length || frames.length - 1);
    $('rpPrev').disabled = $('rpFirst').disabled = at === 0;
    $('rpNext').disabled = $('rpLast').disabled = at >= frames.length - 1;
    $('rpResult').hidden = at < frames.length - 1;
  }
  function go(i) { at = Math.max(0, Math.min(frames.length - 1, i)); draw(); if (at >= frames.length - 1) stop(); }
  function stop() { playing = false; clearTimeout(playTimer); $('rpPlay').textContent = '▶'; $('rpPlay').setAttribute('aria-label', t('Play')); }
  function play() {
    if (at >= frames.length - 1) at = 0;
    playing = true; $('rpPlay').textContent = '⏸'; $('rpPlay').setAttribute('aria-label', t('Pause'));
    const step = () => { if (!playing) return; go(at + 1); if (playing) playTimer = setTimeout(step, 1100 / speed); };
    playTimer = setTimeout(step, 500 / speed);
  }
  $('rpPlay').onclick = () => playing ? stop() : play();
  $('rpPrev').onclick = () => { stop(); go(at - 1); };
  $('rpNext').onclick = () => { stop(); go(at + 1); };
  $('rpFirst').onclick = () => { stop(); go(0); };
  $('rpLast').onclick = () => { stop(); go(frames.length - 1); };
  $('rpScrub').oninput = e => { stop(); go(Number(e.target.value)); };
  $('rpSpeed').onclick = () => { const s = [0.5, 1, 2, 4]; speed = s[(s.indexOf(speed) + 1) % s.length]; $('rpSpeed').textContent = speed + '×'; };
  document.addEventListener('keydown', e => {
    if ($('rpViewer').hidden || /input|textarea/i.test(e.target.tagName) && e.target.type !== 'range') return;
    if (e.key === ' ') { e.preventDefault(); playing ? stop() : play(); }
    else if (e.key === 'ArrowRight') { stop(); go(at + 1); }
    else if (e.key === 'ArrowLeft') { stop(); go(at - 1); }
  });

  // ---- the viewer ---------------------------------------------------------------------------------------
  function seats() {
    const box = $('rpSeats');
    box.replaceChildren();
    if (shared) { box.append(node('span', 'ar-muted', t('Shared replay: you see the cards of the player who shared it. Other hands stay hidden.'))); return; }
    rep.names.forEach((n, p) => {
      const b = node('button', p === seat ? 'on' : '');
      b.type = 'button';
      b.append(node('span', '', p === rep.seat ? '🙂 ' : '👤 '), userText('span', '', n));
      b.setAttribute('aria-pressed', p === seat ? 'true' : 'false');
      b.onclick = () => { seat = p; seats(); draw(); };
      box.append(b);
    });
    const a = node('button', 'rp-all' + (all ? ' on' : ''), (all ? '🙈 ' : '👁 ') + t(all ? 'Hide other hands' : 'Show all hands'));
    a.type = 'button'; a.setAttribute('aria-pressed', all ? 'true' : 'false');
    a.onclick = () => { all = !all; seats(); draw(); };
    box.append(a);
  }
  function header() {
    $('rpTitle').textContent = t('Replay');
    $('rpGame').textContent = gicon(rep.game) + ' ' + gname(rep.game);
    $('rpMode').textContent = t(MODES[rep.mode] || 'Arena');
    $('rpWhen').textContent = new Date(rep.at).toLocaleString(lang(), { dateStyle: 'medium', timeStyle: 'short' });
    const res = $('rpResult');
    res.replaceChildren();
    const won = rep.winners || [];
    const title = won.length === 1 ? '🏆 ' + (rep.names[won[0]] || t('Opponent')) : won.length > 1 ? '🤝 ' + t('Draw') : t('Round finished');
    const h = node('h3', '', title); if (won.length === 1) h.setAttribute('data-user-text', '');
    res.append(h, node('p', 'ar-muted', t(rep.reason || '')));
  }
  async function openReplay() {
    status('Loading replay…');
    try {
      if (SHARE) {
        if (!/^[A-Za-z0-9]{12}$/.test(SHARE)) throw Error(t('This replay link is not valid.'));
        const base = window.CARD_UNIVERSE_API?.url;
        if (!base) throw Error(t('Replays need the Card Universe account server.'));
        const res = await fetch(base.replace(/\/$/, '') + '/v1/replay/' + SHARE, { cache: 'no-store' });
        const body = await res.json().catch(() => null);
        if (!res.ok) throw Error(body?.message || t('This replay link is no longer available.'));
        shared = true; rep = { ...body, moves: [] }; frames = body.frames; seat = body.seat;
        $('rpBack').href = 'index.html';
        verified(body.ok, true);
      } else {
        sdk = await connect();
        if (!sdk) return;
        rep = await sdk.api.call('GET', '/v1/social/replays/' + encodeURIComponent(ID));
        if (!E?.create) throw Error(t('The game engine could not load.'));
        const r = await rebuild(rep);
        frames = r.states; seat = rep.seat;
        verified(r.ok, r.checked);
        shareBox();
      }
      header(); seats();
      $('rpScrub').max = frames.length - 1;
      $('rpViewer').hidden = false; status('');
      go(0);
    } catch (e) { status(e?.message || 'This replay is not available.'); listLink(); }
  }
  function verified(ok, checked) {
    const v = $('rpVerified');
    v.hidden = false;
    v.className = 'rp-verified' + (ok ? '' : ' bad');
    v.textContent = ok ? (checked ? '✓ ' + t('Verified replay') : '✓ ' + t('Replay')) : '⚠ ' + t('This replay may not match the match exactly.');
    v.title = ok ? t('Rebuilt from the dealing seed and every move; the final position matches the server’s.') : '';
  }
  function listLink() {
    const a = node('a', 'ar-btn rp-all-link', '🎬 ' + t('All my replays'));
    a.href = 'replay.html';
    $('rpStatus').after(a);
  }
  function shareBox() {
    const box = $('rpShare');
    box.hidden = false; box.replaceChildren();
    const head = node('div', 'rp-share-head');
    head.append(node('strong', '', '🔗 ' + t('Share this replay')), node('small', 'ar-muted', t('Anyone with the link sees the match from your seat only: other hands and names stay hidden. You can stop sharing at any time.')));
    box.append(head);
    const row = node('div', 'rp-share-row');
    if (rep.share) {
      const url = new URL('replay.html?s=' + rep.share, location.href).href;
      const input = node('input', 'rp-link'); input.readOnly = true; input.value = url; input.setAttribute('aria-label', t('Replay link'));
      const copy = node('button', 'ar-primary', t('Copy link')); copy.type = 'button';
      copy.onclick = async () => {
        if (navigator.share) { try { await navigator.share({ title: 'Card Universe', url }); return; } catch (e) { if (e?.name === 'AbortError') return; } }
        try { await navigator.clipboard.writeText(url); copy.textContent = '✓ ' + t('Copied'); } catch (_) { input.select(); }
      };
      const off = node('button', '', t('Stop sharing')); off.type = 'button';
      off.onclick = () => toggleShare(false, off);
      row.append(input, copy, off);
    } else {
      const on = node('button', 'ar-primary', '🔗 ' + t('Create a share link')); on.type = 'button';
      on.onclick = () => toggleShare(true, on);
      row.append(on);
    }
    box.append(row);
  }
  async function toggleShare(on, b) {
    b.disabled = true;
    try { const r = await sdk.api.call('POST', '/v1/social', { op: 'share', data: { id: rep.id, on } }); rep.share = r.share; shareBox(); }
    catch (e) { b.disabled = false; status(e?.message || 'Something went wrong. Try again.'); }
  }

  // ---- the list -------------------------------------------------------------------------------------------
  async function openList() {
    sdk = await connect();
    if (!sdk) return;
    status('Loading replays…');
    try {
      const r = await sdk.api.call('GET', '/v1/social/replays');
      const box = $('rpList');
      box.hidden = false; box.replaceChildren();
      box.append(node('p', 'ar-muted', fmt('Your last {0} Arena matches are kept as replays. Party and solo games keep a move review on this device.', r.cap || 20)));
      const local = node('a', 'ar-btn rp-local', '📊 ' + t('Reviews on this device')); local.href = 'review.html';
      box.append(local);
      if (!r.rows.length) { box.append(node('p', 'ar-empty', t('No replays yet. Finish an Arena match and it appears here.'))); status(''); return; }
      const list = node('div', 'rp-items');
      for (const x of r.rows) {
        const won = x.winners?.includes(x.seat), draw = (x.winners?.length || 0) !== 1;
        const a = node('a', 'rp-item ' + (draw ? 'draw' : won ? 'win' : 'loss'));
        a.href = 'replay.html?id=' + encodeURIComponent(x.id);
        a.append(node('span', 'rp-item-icon', gicon(x.game)));
        const mid = node('div', 'rp-item-copy');
        const opp = x.names.filter((_, i) => i !== x.seat);
        const line = node('small', '');
        line.append(node('span', '', t(MODES[x.mode] || 'Arena') + ' · ' + t('vs') + ' '));
        opp.forEach((n, i) => { if (i) line.append(node('span', '', ', ')); line.append(userText('span', '', n)); });
        line.append(node('span', '', ' · ' + new Date(x.at).toLocaleDateString(lang(), { month: 'short', day: 'numeric' })));
        mid.append(node('strong', '', gname(x.game)), line);
        a.append(mid, node('span', 'rp-item-out', draw ? '🤝' : won ? '🏆' : '✖'));
        if (x.shared) a.append(node('span', 'rp-item-shared', '🔗'));
        list.append(a);
      }
      box.append(list);
      status('');
    } catch (e) { status(e?.message || 'Could not load replays.'); }
  }
  async function connect() {
    if (!window.CARD_UNIVERSE_API?.url || !window.CUCloud) { status('Replays need the Card Universe account server.'); return null; }
    let s = null;
    try { s = await (window.CUCloud.ensureConnection?.() || window.CUCloud.connection); } catch (_) {}
    if (!s) { status('Can’t reach your account right now. Check your internet and try again.'); return null; }
    await s.auth.authStateReady?.();
    const u = s.auth.currentUser;
    if (!u || !u.emailVerified) {
      status('Sign in with a verified account to watch your replays.');
      const a = node('a', 'ar-btn ar-primary rp-all-link', t('Sign in')); a.href = 'account.html'; $('rpStatus').after(a);
      return null;
    }
    return s;
  }
  function start() { if (ID || SHARE) { if (ID && !/^[0-9a-f-]{36}$/.test(ID)) { status('This replay is not available.'); return; } openReplay(); } else openList(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();

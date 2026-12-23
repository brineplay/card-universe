// Card Universe — replays of games played on this device: with bots, with friends in a party room, nearby
// without internet, or on one device. Works fully offline.
//
// Recording (party.html; party.js calls four hooks):
//   seed()                       a random deal seed; party.js deals with PartyEngine.create(game, n, seed[, rules])
//   begin(state, info)           a round starts on the host (or the only device): remember the deal
//   end(state, info) -> record   the round is over: the record ({seed, moves, end, names…}), sent to the guests too
//   received(record)             a guest got the host's record over the party link (online room or nearby)
//   finished(snapshot)           the result screen of any player: "🎬 Save replay" (and "Comeback win!")
// Every move the host applies to the live table goes through PartyEngine.trainingApply with a fresh random number
// that is logged when the move used it (exactly like the Arena server, backend/arena/social.cjs), so any copy of
// the engine rebuilds every position of the round. Moves other code makes on copies (bots thinking ahead, hints)
// are not recorded.
//
// Saved replays live in this browser only ('cu-replays-v1', the newest 30). Each has kind 'comeback' (you won
// after holding the most cards, 3 or more ahead of the leader; the replay starts at that moment), 'best' (you marked a moment) or 'game'.
// Sharing: link(record) gives replay.html#r=… with the whole replay inside the link (works without internet and
// without a server); online, upload(record) gives a short link and send(record, friendTag) a replay message.
// Shared copies keep the names of bots and of the player who shares; other players become "Player 2" and so on.
(() => {
  'use strict';
  if (window.CUReplays) return;
  const KEY = 'cu-replays-v1', CAP = 30, MAX_MOVES = 1500;
  const E = () => window.PartyEngine;
  const t = s => (window.CardLocales?.t ? window.CardLocales.t(s) : s);
  const fmt = (s, ...a) => t(s).replace(/\{(\d)\}/g, (_, i) => a[i]);
  const rt = x => JSON.parse(JSON.stringify(x));
  const rand32 = () => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0]; };
  const newId = () => Date.now().toString(36) + '-' + rand32().toString(36);
  let rec = null, last = null, lastSaved = null;
  const hashed = new WeakMap();

  // ---- recording -------------------------------------------------------------------------------------
  // Wrap PartyEngine.apply once: a move on the recorded live table gets logged randomness.
  function wrap() {
    const P = E();
    if (!P || P.__cuReplayWrap) return;
    const raw = P.apply;
    P.apply = function (s, p, a) {
      if (!rec || s !== rec.state || rec.off) return raw.call(this, s, p, a);
      const rng = rand32();
      s.trainingRng = rng;
      let ok = false, used = false;
      try { ok = P.trainingApply(s, p, a); } finally { used = s.trainingRng !== rng; delete s.trainingRng; }
      if (ok) {
        if (rec.moves.length < MAX_MOVES) rec.moves.push(used ? [p, rt(a), rng] : [p, rt(a)]);
        else rec.off = true;
        track(s);
      }
      return ok;
    };
    P.__cuReplayWrap = true;
  }
  const seed = () => rand32();
  // info: {game, seed, rules, names, bots, seat, mode}
  function begin(state, info) {
    wrap();
    rec = null; last = null; drawButton();
    if (!state || !info || !Number.isInteger(info.seed) || state.kind === 'poker' || info.sandbox) return;
    // What the table added after dealing (bot levels and personas): the replay sets it the same way.
    let patch;
    try {
      const base = E().create(info.game, state.n, info.seed >>> 0, info.rules || undefined);
      for (const k of Object.keys(state)) if (k !== 'trainingRng' && JSON.stringify(state[k]) !== JSON.stringify(base[k])) (patch = patch || {})[k] = rt(state[k]);
    } catch (_) { return; }
    rec = { state, id: newId(), game: info.game, n: state.n, seed: info.seed >>> 0, rules: info.rules ? rt(info.rules) : undefined, patch,
      moves: [], names: info.names.slice(0, state.n), bots: (info.bots || []).slice(0, state.n), seat: info.seat || 0, mode: info.mode || 'solo',
      started: Date.now(), worst: null, off: false };
    track(state);
  }
  // Comeback detection for games where fewer cards in hand is better: the moment the player held the most
  // cards with the largest gap to the leader.
  const SHED = new Set(['uno', 'durak', 'eights', '101', 'president', 'cheat', 'nine', 'akulina']);
  function track(s) {
    if (!rec || !Array.isArray(s.h) || !(SHED.has(s.kind) || SHED.has(s.id))) return;
    const counts = s.h.map(h => h.length), mine = counts[rec.seat];
    const gap = mine - Math.min(...counts.filter((_, i) => i !== rec.seat));
    if (rec.moves.length >= 2 && gap >= 3 && mine === Math.max(...counts) && (!rec.worst || gap > rec.worst.gap)) rec.worst = { gap, at: rec.moves.length };
  }
  async function hash(s) {
    if (!crypto?.subtle) return null;
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(s)));
    return Array.from(new Uint8Array(d), b => b.toString(16).padStart(2, '0')).join('').slice(0, 24);
  }
  // The round is over (host or the only device). Returns the record, or null when it can't be replayed.
  function end(state, info = {}) {
    if (!rec || rec.state !== state || rec.off || !rec.moves.length) { rec = null; return null; }
    const r = rec;
    rec = null;
    const winners = Array.isArray(state.winners) ? state.winners.slice() : [];
    const out = {
      v: 1, id: r.id, game: r.game, n: r.n, seed: r.seed, ...(r.rules ? { rules: r.rules } : {}), ...(r.patch ? { patch: r.patch } : {}), moves: r.moves,
      end: { winners, reason: String(state.reason || '') }, names: r.names, bots: r.bots, seat: r.seat, mode: r.mode,
      at: Date.now(), dur: Math.round((Date.now() - r.started) / 1000), hash: null, start: 0, kind: 'game',
      ...(info.custom ? { custom: String(info.custom).slice(0, 40) } : {}),
    };
    if (r.worst && winners.length === 1 && winners[0] === r.seat) { out.kind = 'comeback'; out.start = Math.max(0, r.worst.at - 1); }
    last = out;
    lastSaved = null;
    hashed.set(out, hash(state).then(h => { out.hash = h; return out; }).catch(() => out));
    return out;
  }
  // A guest's copy, from the host: the same record, seen from the guest's seat.
  function received(r) {
    if (!r || r.v !== 1 || !Array.isArray(r.moves) || !Number.isInteger(r.seat) || r.seat < 0 || r.seat >= r.n) return;
    const mine = { ...r, id: newId(), at: Date.now(), kind: 'game', start: 0 };
    const c = comeback(mine);
    if (c !== null) { mine.kind = 'comeback'; mine.start = c; }
    last = mine;
    lastSaved = null;
    drawButton();
  }

  // Rebuild every position of a record: {states, ok}. The same steps as the Arena replays.
  function rebuild(r) {
    const P = E(), states = [];
    let s = rt(P.create(r.game, r.n, r.seed, r.rules || undefined)), ok = true;
    if (r.patch && typeof r.patch === 'object') Object.assign(s, rt(r.patch));
    states.push(rt(s));
    for (const [p, action, rng] of r.moves) {
      s.trainingRng = Number.isInteger(rng) ? rng : 0;
      const applied = P.trainingApply(s, p, action);
      delete s.trainingRng;
      if (!applied) { ok = false; break; }
      states.push(rt(s));
    }
    return { states, ok, final: s };
  }
  // The moment a winner of a shedding game was furthest behind, or null.
  function comeback(r) {
    const w = r.end?.winners || [];
    if (w.length !== 1 || w[0] !== r.seat) return null;
    let best = null;
    try {
      const { states } = rebuild(r);
      states.forEach((s, i) => {
        if (i < 2 || !Array.isArray(s.h) || !(SHED.has(s.kind) || SHED.has(s.id))) return;
        const counts = s.h.map(h => h.length), mine = counts[r.seat], gap = mine - Math.min(...counts.filter((_, j) => j !== r.seat));
        if (gap >= 3 && mine === Math.max(...counts) && (!best || gap > best.gap)) best = { gap, at: i };
      });
    } catch (_) { return null; }
    return best ? Math.max(0, best.at - 1) : null;
  }

  // ---- saved replays ------------------------------------------------------------------------------------
  const list = () => { try { const x = JSON.parse(localStorage.getItem(KEY) || 'null'); return x && x.v === 1 && Array.isArray(x.list) ? x.list : []; } catch (_) { return []; } };
  function write(items) {
    let a = items.slice(0, CAP);
    for (;;) {
      try { localStorage.setItem(KEY, JSON.stringify({ v: 1, list: a })); return true; }
      catch (_) { if (a.length <= 1) return false; a = a.slice(0, -1); }
    }
  }
  function save(r) {
    if (!r) return false;
    const items = list().filter(x => x.id !== r.id);
    return write([r, ...items]);
  }
  const get = id => list().find(x => x.id === id) || null;
  function update(id, fn) { const items = list(); const i = items.findIndex(x => x.id === id); if (i < 0) return null; items[i] = fn({ ...items[i] }) || items[i]; write(items); return items[i]; }
  function remove(id) { write(list().filter(x => x.id !== id)); }

  // ---- sharing ---------------------------------------------------------------------------------------------
  // A copy to show others: bots and the sharer keep their names, other players are numbered.
  function forShare(r) {
    const names = r.names.map((n, i) => (i === r.seat || r.bots?.[i] ? n : fmt('Player {0}', i + 1)));
    const { id, ...rest } = r;
    return { ...rest, names };
  }
  const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unb64 = s => { const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/')); const a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a; };
  async function pipe(bytes, stream) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()); }
  async function encode(r) {
    const raw = new TextEncoder().encode(JSON.stringify(forShare(r)));
    if (typeof CompressionStream === 'function') { try { return 'z' + b64(await pipe(raw, new CompressionStream('deflate-raw'))); } catch (_) {} }
    return 'j' + b64(raw);
  }
  async function decode(s) {
    if (typeof s !== 'string' || s.length < 10 || s.length > 200000) throw Error('bad');
    const body = unb64(s.slice(1));
    const bytes = s[0] === 'z' ? await pipe(body, new DecompressionStream('deflate-raw')) : body;
    const r = JSON.parse(new TextDecoder().decode(bytes));
    if (!r || r.v !== 1 || !Array.isArray(r.moves)) throw Error('bad');
    return r;
  }
  async function link(r) { return new URL('replay.html#r=' + (await encode(r)), location.href).href; }
  async function api() { try { const s = await window.CUCloud?.connection; return s?.auth?.currentUser?.emailVerified ? s : null; } catch (_) { return null; } }
  async function upload(r) {
    const s = await api();
    if (!s) throw Error(t('Sign in with a verified account to send replays to friends.'));
    if (r.share) return r.share;
    const res = await s.api.call('POST', '/v1/social', { op: 'replayUpload', data: { rec: forShare(r) } });
    if (r.id) update(r.id, x => ({ ...x, share: res.share }));
    return res.share;
  }
  async function send(r, tag) {
    const s = await api();
    if (!s) throw Error(t('Sign in with a verified account to send replays to friends.'));
    const share = await upload(r);
    await s.api.call('POST', '/v1/social', { op: 'replaySend', data: { tag, share, kind: r.kind || 'game' } });
    return share;
  }

  // ---- the result screen ("🎬 Save replay") -----------------------------------------------------------------
  let shownFor = '';
  function finished(x) {
    if (!x || x.room?.phase !== 'end') { if (x?.room && x.room.phase === 'match' && last) { last = null; shownFor = ''; drawButton(); } return; }
    const key = (x.room.code || 'local') + ':' + x.room.round + ':' + x.room.created;
    if (shownFor !== key) { shownFor = key; setTimeout(drawButton, 30); }
  }
  function slot() {
    let b = document.getElementById('cuReplaySave');
    const anchor = document.getElementById('resultActions');
    if (!b && anchor) { b = document.createElement('div'); b.id = 'cuReplaySave'; b.className = 'cu-rp-save'; anchor.before(b); }
    return b;
  }
  function drawButton() {
    const b = slot();
    if (!b) return;
    b.replaceChildren();
    if (!last) { b.hidden = true; return; }
    b.hidden = false;
    const won = last.end?.winners?.length === 1 && last.end.winners[0] === last.seat;
    const head = document.createElement('div'); head.className = 'cu-rp-save-head';
    const title = document.createElement('strong'); title.textContent = last.kind === 'comeback' ? '🔥 ' + t('Comeback win!') : '🎬 ' + t('Replay');
    const sub = document.createElement('small'); sub.textContent = last.kind === 'comeback' ? t('You were furthest behind and still won. Save it and show your friends.') : won ? t('Save this game to watch it again or share it with friends.') : t('Save this game to watch it again, find the turning point, or share it.');
    head.append(title, sub);
    const row = document.createElement('div'); row.className = 'cu-rp-save-row';
    const mk = (text, cls, fn) => { const x = document.createElement('button'); x.type = 'button'; x.className = cls; x.textContent = text; x.onclick = fn; return x; };
    if (lastSaved === last.id) {
      const a = document.createElement('a'); a.className = 'cu-rp-btn gold'; a.href = 'replay.html?local=' + encodeURIComponent(last.id); a.textContent = '▶ ' + t('Watch and share');
      row.append(Object.assign(document.createElement('span'), { className: 'cu-rp-ok', textContent: '✓ ' + t('Saved on this device') }), a);
    } else row.append(mk('🎬 ' + t('Save replay'), 'cu-rp-btn gold', () => { if (save(last)) { lastSaved = last.id; window.CUHaptics?.tap?.(); } drawButton(); }));
    b.append(head, row);
  }

  // The record once its final-position check is ready (the host sends it to the guests then).
  const ready = r => hashed.get(r) || Promise.resolve(r);

  if (typeof document !== 'undefined' && !document.querySelector('link[href^="replay-local.css"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'replay-local.css?v=7111'; document.head.append(l); }
  window.CUReplays = { ready, rebuild, comeback, hash, seed, begin, end, received, finished, list, get, save, update, remove, encode, decode, link, upload, send, forShare, SHED, get last() { return last; } };
})();

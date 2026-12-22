/* Card Universe 7.9 · Party night (party.html).
   Several different games back to back in one room, with a running scoreboard between games and a trophy
   screen at the end. Works in every kind of room: online, nearby without internet (QR codes) and same device.
   The host keeps the night in room.night, which travels to every phone with the room like the rest of it:
     {id, games:[game ids], i (index of the game being played), scores:{playerId: points}, wins:{playerId: n},
      results:[{game, winners:[ids], pts:{id: points}, ranks:{id: rank after this game}}], extras:[{label, pts}],
      done, started}
   Points: a win is 3 points and playing a game is 1. The magic show (magic-show.js) can add points too.
   party.js calls CUNight.host() for commands, CUNight.settled() when a game ends and CUNight.render() after
   it draws the room. Nothing else in party.js changes. */
(function () {
  'use strict';
  const A = () => window.CUPartyAPI;
  const $ = (id) => document.getElementById(id);
  const T = (s) => (window.CardLocales ? CardLocales.t(s) : s);
  // A translated pattern is filled in directly. One with plural forms ("{0|one:# очко|few:# очка|…}") is left
  // to the language pack: fill in the English first and translate the whole line, so it picks the right form.
  const fill = (s, a) => s.replace(/\{(\d+)\}/g, (m, i) => (a[+i] ?? ''));
  const F = (s, ...a) => { const p = T(s); if (p !== s && !/\{\d+\|/.test(p)) return fill(p, a); const en = fill(s, a), t = T(en); return t !== en ? t : fill(p, a); };
  const WIN = 3, PLAY = 1, SAVE = 'cu-party-nights-v1';
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(3)) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  }
  const btn = (text, fn, cls) => h('button', { type: 'button', class: cls || '', onclick: fn }, text);
  // A player's name is their own text: never translated.
  const who = (name) => h('span', { 'data-user-text': '', 'data-no-translate': '' }, name);

  /* ---------------------------------------------------------------- game mixes */
  const QUICK = ['classic', 'eights', 'durak-throw', 'durak-transfer', 'cheat', 'blackjack', 'ochko', 'fish', 'president', 'mercy', 'flip', 'wild', 'attack', 'party', 'chaos', 'speed', 'ratscrew', '101', 'nine', 'akulina', 'go', 'flex', 'war'];
  const CLASSICS = ['hearts', 'spades', 'rummy', 'gin', 'cribbage', 'euchre', 'bridge', 'canasta', 'pinochle', 'thousand', 'poker-holdem', 'poker-draw', 'president', 'durak-transfer', '101', 'cheat', 'eights'];
  const UNO = ['classic', 'mercy', 'flip', 'wild', 'attack', 'flex', 'go', 'junior', 'party', 'teams', 'chaos'];
  const family = (id) => (UNO.includes(id) ? 'uno' : id.startsWith('durak') ? 'durak' : id.startsWith('poker') ? 'poker' : id);
  const MIXES = [['quick', 'Quick & fun'], ['classics', 'Big classics'], ['any', 'Surprise me']];
  const ICON = (id) => (family(id) === 'uno' ? '🌈' : family(id) === 'durak' ? '🃏' : family(id) === 'poker' ? '♠' : ['hearts', 'spades', 'bridge', 'euchre', 'pinochle', 'thousand'].includes(id) ? '🤝' : ['speed', 'ratscrew'].includes(id) ? '⚡' : '🎴');
  let plan = { count: 4, mix: 'quick', games: [], n: 0 };
  function pool(mix, n) {
    const api = A(), ok = (id) => api.gameAllowed(id, n);
    const all = api.catalog.map((x) => x[0]).filter(ok);
    const base = mix === 'quick' ? QUICK.filter(ok) : mix === 'classics' ? CLASSICS.filter(ok) : all;
    return base.length >= 2 ? base : all;
  }
  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  // Different games from different families first (no two UNO variants unless the mix runs out).
  function pickGames(mix, count, n, keep) {
    const list = shuffle(pool(mix, n).slice()), out = keep ? keep.slice() : [];
    const fams = new Set(out.map(family));
    for (const id of list) { if (out.length >= count) break; if (!out.includes(id) && !fams.has(family(id))) { out.push(id); fams.add(family(id)); } }
    for (const id of list) { if (out.length >= count) break; if (!out.includes(id)) out.push(id); }
    return out.slice(0, count);
  }
  function freshPlan(n) {
    if (plan.n !== n || !plan.games.length || plan.games.some((g) => !A().gameAllowed(g, n)) || plan.games.length !== plan.count) {
      plan.games = pickGames(plan.mix, plan.count, n, plan.games.filter((g) => A().gameAllowed(g, n)).slice(0, plan.count));
      plan.n = n;
    }
  }
  function swapOne(k, n) {
    const others = plan.games.filter((_, i) => i !== k), fams = new Set(others.map(family));
    const opts = pool(plan.mix, n).filter((id) => !plan.games.includes(id));
    const nice = opts.filter((id) => !fams.has(family(id)));
    const from = nice.length ? nice : opts;
    if (from.length) plan.games[k] = from[Math.floor(Math.random() * from.length)];
  }

  /* ---------------------------------------------------------------- scoring (host) */
  const night = () => A()?.room?.night || null;
  const active = (r) => !!(r && r.night && !r.night.done);
  function ranks(r) {
    const N = r.night, order = r.players.slice().sort((a, b) => (N.scores[b.id] || 0) - (N.scores[a.id] || 0) || (N.wins[b.id] || 0) - (N.wins[a.id] || 0));
    const out = {}; let last = null, place = 0;
    order.forEach((p, i) => { const key = (N.scores[p.id] || 0) + ':' + (N.wins[p.id] || 0); if (key !== last) { place = i + 1; last = key; } out[p.id] = place; });
    return out;
  }
  function settled(state) {
    const api = A(), r = api.room; if (!active(r) || !state) return;
    const N = r.night, w = (state.winners || []).map((i) => r.players[i]?.id).filter(Boolean), pts = {};
    r.players.forEach((p) => { pts[p.id] = w.includes(p.id) ? WIN : PLAY; N.scores[p.id] = (N.scores[p.id] || 0) + pts[p.id]; if (w.includes(p.id)) N.wins[p.id] = (N.wins[p.id] || 0) + 1; });
    N.results.push({ game: r.game, winners: w, pts, ranks: ranks(r) });
    if (N.i >= N.games.length - 1) N.done = true;
  }
  // Extra points from the magic show, between games of a running party night.
  function award(pts, label, mag) {
    const r = A()?.room; if (!active(r)) return false;
    const N = r.night, clean = {};
    for (const [id, v] of Object.entries(pts || {})) if (r.players.some((p) => p.id === id) && Number.isInteger(v) && v > 0 && v <= 10) { clean[id] = v; N.scores[id] = (N.scores[id] || 0) + v; }
    if (!Object.keys(clean).length) return false;
    N.extras = N.extras || []; N.extras.push({ label: String(label || '').slice(0, 40), pts: clean, after: N.results.length, mag: typeof mag === 'string' ? mag : null });
    return true;
  }
  function host(id, p, m) {
    const api = A(), r = api.room; if (!r || !m || typeof m.type !== 'string') return false;
    const isHost = p === 0, N = r.night;
    if (m.type === 'nightStart') {
      if (!isHost || r.phase !== 'lobby' || r.screen !== 'waiting' || active(r)) return true;
      if (!api.canStart()) { api.notice(T('Waiting for every player to be connected and ready.')); return true; }
      const n = r.players.length, games = Array.isArray(m.games) ? m.games.filter((g, i, a) => typeof g === 'string' && a.indexOf(g) === i && api.gameAllowed(g, n)) : [];
      if (games.length < 2 || games.length > 8) return true;
      r.night = { id: Date.now().toString(36), games, i: 0, scores: {}, wins: {}, results: [], extras: [], done: false, started: Date.now() };
      r.tournament = 0; r.tournamentDone = 0; r.tournamentScores = {}; r.custom = null; r.game = games[0];
      api.begin(); return true;
    }
    if (m.type === 'nightNext') {
      if (!isHost || !active(r) || r.phase !== 'end') return true;
      if (!api.canStart()) { api.notice(T('Waiting for every player to be connected and ready.')); return true; }
      const n = r.players.length;
      let k = N.i + 1;
      while (k < N.games.length && !api.gameAllowed(N.games[k], n)) k++;
      if (k >= N.games.length) { N.done = true; api.broadcast(); return true; }
      N.i = k; r.game = N.games[k]; r.custom = null; api.begin(); return true;
    }
    if (m.type === 'nightFinish') { if (isHost && active(r) && r.phase === 'end') { N.done = true; N.cut = true; api.broadcast(); } return true; }
    if (m.type === 'nightCancel') { if (isHost && N && r.phase === 'lobby') { delete r.night; api.broadcast(); } return true; }
    // During a night the usual "Play again" and "Choose new game" are replaced by the next game of the night.
    if ((m.type === 'again' || m.type === 'new') && active(r)) return true;
    if (m.type === 'lobby' && isHost && N && r.phase === 'end') { if (!N.done) N.done = N.cut = true; delete r.night; return false; }
    return false;
  }

  /* ---------------------------------------------------------------- saved on this phone */
  function remember(r, me) {
    const N = r.night; if (!N || !N.done) return;
    try {
      const x = JSON.parse(localStorage.getItem(SAVE) || '{}') || {};
      x.seen = Array.isArray(x.seen) ? x.seen : [];
      if (x.seen.includes(N.id)) return;
      x.seen = x.seen.concat(N.id).slice(-30);
      const rk = ranks(r), mine = r.players[me];
      x.nights = (x.nights | 0) + 1;
      if (mine && rk[mine.id] === 1) x.champion = (x.champion | 0) + 1;
      localStorage.setItem(SAVE, JSON.stringify(x));
    } catch (_) {}
  }
  function record() { try { const x = JSON.parse(localStorage.getItem(SAVE) || '{}') || {}; return { nights: x.nights | 0, champion: x.champion | 0 }; } catch (_) { return { nights: 0, champion: 0 }; } }

  /* ---------------------------------------------------------------- drawing */
  function avatar(r, i) { const api = A(); try { return api.avatarFor(r.players[i], i); } catch (_) { return h('span', { class: 'lobby-avatar' }, '🙂'); } }
  const pts = (n) => (n === 1 ? T('1 point') : F('{0} points', n));
  function place(n) { return n === 1 ? '🥇' : n === 2 ? '🥈' : n === 3 ? '🥉' : String(n); }
  function board(r, opts = {}) {
    const N = r.night, rk = ranks(r), last = N.results[N.results.length - 1], prev = N.results.length > 1 ? N.results[N.results.length - 2].ranks : null;
    const order = r.players.map((p, i) => ({ p, i })).sort((a, b) => rk[a.p.id] - rk[b.p.id]);
    const top = Math.max(1, ...r.players.map((p) => N.scores[p.id] || 0));
    const list = h('ol', { class: 'cu-night-board' });
    for (const { p, i } of order) {
      const pts = N.scores[p.id] || 0, gain = opts.gain && last ? last.pts[p.id] || 0 : 0, extra = opts.gain ? (N.extras || []).filter((x) => x.after === N.results.length).reduce((a, x) => a + (x.pts[p.id] || 0), 0) : 0;
      const move = prev && opts.gain ? prev[p.id] - rk[p.id] : 0;
      const row = h('li', { class: 'cu-night-row' + (rk[p.id] === 1 ? ' lead' : '') + (i === A().me ? ' me' : '') },
        h('span', { class: 'cu-night-place' }, place(rk[p.id])), avatar(r, i),
        h('span', { class: 'cu-night-name' }, who(p.name), p.bot ? ' 🤖' : '', move > 0 ? h('small', { class: 'up', title: T('Moved up') }, '▲' + move) : move < 0 ? h('small', { class: 'down', title: T('Moved down') }, '▼' + -move) : null),
        h('span', { class: 'cu-night-bar' }, h('i', { style: `width:${Math.round((pts / top) * 100)}%` })),
        h('b', { class: 'cu-night-pts' }, String(pts)),
        gain || extra ? h('small', { class: 'cu-night-gain' }, '+' + (gain + extra)) : null);
      list.append(row);
    }
    return list;
  }
  function gamesStrip(r) {
    const N = r.night, api = A();
    return h('ol', { class: 'cu-night-games' }, N.games.map((g, k) => {
      const res = N.results[k], now = k === N.i && !N.done && r.phase === 'match';
      const wn = res ? res.winners.map((id) => r.players.find((p) => p.id === id)?.name).filter(Boolean) : [];
      return h('li', { class: (res ? 'played' : '') + (now ? ' now' : '') + (k === N.i + 1 && r.phase === 'end' && !N.done ? ' next' : '') },
        h('span', { class: 'cu-night-gicon', 'aria-hidden': 'true' }, res ? '✓' : ICON(g)), h('span', null, api.nameOf(g)),
        wn.length ? h('small', null, '🏆 ', who(wn.join(', '))) : res ? h('small', null, T('Draw')) : null);
    }));
  }
  function awards(r) {
    const N = r.night, rk = ranks(r), out = [], name = (id) => r.players.find((p) => p.id === id)?.name || '';
    const ids = r.players.map((p) => p.id);
    // Hot streak: most games won in a row (2 or more).
    let best = null;
    for (const id of ids) { let run = 0, top = 0; for (const x of N.results) { run = x.winners.includes(id) ? run + 1 : 0; top = Math.max(top, run); } if (top >= 2 && (!best || top > best.n)) best = { id, n: top }; }
    if (best) out.push(['🔥', 'Hot streak', F('{0} games won in a row', best.n), best.id]);
    // Comeback: the biggest climb from a player's worst place to where they finished.
    let back = null;
    for (const id of ids) { const worst = Math.max(...N.results.map((x) => x.ranks[id] || 1)); const up = worst - rk[id]; if (up >= 2 && (!back || up > back.n)) back = { id, n: up }; }
    if (back) out.push(['📈', 'Comeback', F('Climbed {0} places', back.n), back.id]);
    // Most wins (if that isn't also the champion's only line).
    const wins = ids.map((id) => [id, N.wins[id] || 0]).sort((a, b) => b[1] - a[1]);
    if (wins[0] && wins[0][1] > 1 && (!wins[1] || wins[1][1] < wins[0][1]) && rk[wins[0][0]] !== 1) out.push(['🎯', 'Most wins', F('{0} wins', wins[0][1]), wins[0][0]]);
    // Magic show points.
    const magic = {};
    for (const x of N.extras || []) if (x.mag && x.pts[x.mag]) magic[x.mag] = (magic[x.mag] || 0) + x.pts[x.mag];
    const mg = Object.entries(magic).sort((a, b) => b[1] - a[1])[0];
    if (mg) out.push(['🎩', 'Showstopper', mg[1] === 1 ? 'Fooled a friend with a magic trick' : F('Fooled friends {0} times with magic tricks', mg[1]), mg[0]]);
    // Sharp eye: spotted the secret of a trick.
    const eye = {};
    for (const x of N.extras || []) for (const [id, v] of Object.entries(x.pts)) if (id !== x.mag) eye[id] = (eye[id] || 0) + v;
    const se = Object.entries(eye).sort((a, b) => b[1] - a[1])[0];
    if (se && !out.some((x) => x[3] === se[0])) out.push(['🧐', 'Sharp eye', 'Spotted the secret of a magic trick', se[0]]);
    // Good sport: last place but played every game.
    const lastId = ids.slice().sort((a, b) => rk[b] - rk[a])[0];
    if (ids.length >= 3 && N.results.length >= 2 && rk[lastId] > 1 && !out.some((x) => x[3] === lastId)) out.push(['😇', 'Good sport', 'Played every game with a smile', lastId]);
    return out.filter((x) => name(x[3]));
  }
  function trophies(r) {
    const N = r.night, rk = ranks(r), api = A();
    const order = r.players.map((p, i) => ({ p, i })).sort((a, b) => rk[a.p.id] - rk[b.p.id]);
    const champs = order.filter((x) => rk[x.p.id] === 1);
    const box = h('section', { class: 'cu-night-trophy', id: 'nightTrophy' });
    box.append(h('div', { class: 'cu-night-confetti', 'aria-hidden': 'true' }, Array.from({ length: 18 }, (_, k) => h('i', { style: `--k:${k}` }))));
    box.append(h('div', { class: 'kicker' }, '🎉 ', T('PARTY NIGHT')), h('h2', null, champs.length > 1 ? T('Shared victory!') : T('Party night champion')),
      h('p', { class: 'cu-night-champ' }, '🏆 ', who(champs.map((x) => x.p.name).join(' & ')), champs.some((x) => x.p.bot) ? ' 🤖' : ''));
    const pod = h('div', { class: 'cu-night-podium' });
    const top3 = order.slice(0, 3), slots = top3.length === 3 ? [top3[1], top3[0], top3[2]] : top3.length === 2 ? [top3[1], top3[0]] : top3;
    for (const x of slots) {
      const n = rk[x.p.id];
      pod.append(h('div', { class: 'cu-night-step p' + Math.min(3, n) }, avatar(r, x.i), h('b', null, who(x.p.name)), h('small', null, pts(N.scores[x.p.id] || 0)), h('div', { class: 'cu-night-block' }, place(n))));
    }
    box.append(pod);
    const aw = awards(r);
    if (aw.length) box.append(h('ul', { class: 'cu-night-awards' }, aw.map(([icon, title, line, id]) => h('li', null, h('span', { class: 'cu-night-aicon', 'aria-hidden': 'true' }, icon), h('div', null, h('b', null, T(title)), ' · ', who(r.players.find((p) => p.id === id).name), h('small', null, T(line)))))));
    box.append(h('h3', null, T('Final scoreboard')), board(r, {}), h('h3', null, N.cut ? T('Games played (ended early)') : T('Games played')), gamesStrip(r));
    box.append(h('p', { class: 'quiet' }, T('A win is 3 points, playing a game is 1.')));
    const rec = record();
    if (rec.nights) box.append(h('p', { class: 'quiet' }, F('Party nights on this phone: {0} · Champion: {1}', rec.nights, rec.champion)));
    if (api.role !== 'guest') box.append(h('div', { class: 'party-grid' }, btn('🎉 ' + T('Plan another party night'), () => { plan.games = []; api.command({ type: 'lobby' }); }, 'primary'), btn(T('Back to lobby'), () => api.command({ type: 'lobby' }))));
    else box.append(h('p', { class: 'quiet' }, T('The host takes everyone back to the lobby.')));
    return box;
  }

  function lobbyPanel(x) {
    const api = A(), r = x.room, n = r.players.length, isHost = api.role !== 'guest';
    let box = $('nightPanel');
    if (!box) { box = h('div', { id: 'nightPanel', class: 'party-panel cu-night-panel' }); $('lobbyPanel').after(box); }
    box.hidden = false;
    const head = [h('div', { class: 'kicker' }, '🎉 ', T('PARTY NIGHT')), h('h2', null, T('Party night')),
      h('p', { class: 'quiet' }, T('Play several games back to back. Everyone collects points: 3 for a win, 1 for playing. A scoreboard shows after every game, and trophies at the end.'))];
    if (!isHost) { box.replaceChildren(...head, h('p', { class: 'quiet' }, T('The host can start a party night for everyone in the room.'))); return; }
    freshPlan(n);
    const count = h('select', { 'aria-label': T('Number of games'), onchange: (e) => { plan.count = +e.target.value; plan.games = plan.games.slice(0, plan.count); freshPlan(n); api.rerender(); } },
      [3, 4, 5, 6].map((k) => h('option', { value: k, selected: plan.count === k }, F('{0} games', k))));
    const mix = h('div', { class: 'segments cu-night-mix', role: 'group', 'aria-label': T('Game mix') }, MIXES.map(([k, label]) => btn(T(label), () => { plan.mix = k; plan.games = []; freshPlan(n); api.rerender(); }, plan.mix === k ? 'on' : '')));
    mix.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(plan.mix === MIXES[i][0])));
    const list = h('ol', { class: 'cu-night-plan' }, plan.games.map((g, k) => h('li', null, h('span', { 'aria-hidden': 'true' }, ICON(g)), h('span', { class: 'cu-night-gname' }, api.nameOf(g)),
      btn('↻', () => { swapOne(k, n); api.rerender(); }, 'mini-control cu-night-swap'))));
    list.querySelectorAll('.cu-night-swap').forEach((b) => { b.setAttribute('aria-label', T('Swap this game')); b.title = T('Swap this game'); });
    const ready = n >= 2 && api.canStart();
    const start = btn('🎉 ' + T('Start party night'), () => api.command({ type: 'nightStart', games: plan.games.slice() }), 'primary wide');
    start.disabled = !ready || plan.games.length < 2;
    box.replaceChildren(...head, h('div', { class: 'cu-night-controls' }, h('label', null, h('span', null, T('Games')), count), mix), list,
      h('div', { class: 'cu-night-actions' }, btn('🔀 ' + T('Shuffle the games'), () => { plan.games = []; freshPlan(n); api.rerender(); }, 'mini-control'), start),
      ...(!ready ? [h('p', { class: 'quiet' }, n < 2 ? T('Add a friend or a computer player first.') : T('Waiting for every player to be connected and ready.'))] : []));
  }

  function render(x) {
    const api = A(); if (!api || !x || !x.room) return;
    const r = x.room, N = r.night;
    const panel = $('nightPanel'), chip = $('nightChip'), nb = $('nightResult'), tr = $('nightTrophy');
    const screen = r.phase === 'lobby' ? (r.screen === 'select' ? 'select' : 'waiting') : r.phase;
    // Lobby: the planner (or what guests see).
    if (screen === 'waiting' && !N) lobbyPanel(x); else if (panel) panel.hidden = true;
    // During a game: "Party night · Game 2 of 5" and the leader.
    if (N && r.phase === 'match') {
      let c = chip; if (!c) { c = h('div', { id: 'nightChip', class: 'cu-night-chip' }); $('gameTitle').after(c); }
      const rk = ranks(r), lead = r.players.filter((p) => rk[p.id] === 1 && (N.scores[p.id] || 0) > 0);
      c.hidden = false;
      c.replaceChildren(h('span', null, '🎉 ', F('Party night · Game {0} of {1}', N.i + 1, N.games.length)), ...(lead.length ? [h('small', null, ' · ', T('Leader:'), ' ', who(lead.map((p) => p.name).join(', ')), ' ', String(N.scores[lead[0].id] || 0))] : []));
    } else if (chip) chip.hidden = true;
    // After a game: the scoreboard and the next game, or the trophies after the last one.
    if (N && r.phase === 'end') {
      for (const id of ['again', 'newGame', 'resultLobby']) { const b = $(id); if (b) b.hidden = true; }
      if (N.done) {
        if (nb) nb.remove();
        remember(r, x.seat);
        const t = trophies(r);
        if (tr) tr.replaceWith(t); else $('result').before(t);
        if (api.role === 'guest') { const hp = $('resultHelp'); if (hp) hp.textContent = T('The party night is over!'); }
        $('result').classList.add('cu-night-over');
        if (!tr) { try { window.CUSound?.play('win'); } catch (_) {} t.scrollIntoView?.({ block: 'start' }); }
      } else {
        if (tr) tr.remove();
        $('result').classList.remove('cu-night-over');
        const next = N.games[N.i + 1], isHost = api.role !== 'guest';
        const box = h('div', { id: 'nightResult', class: 'cu-night-result' },
          h('div', { class: 'kicker' }, '🎉 ', F('PARTY NIGHT · AFTER GAME {0} OF {1}', N.i + 1, N.games.length)),
          board(r, { gain: true }),
          h('p', { class: 'cu-night-next' }, T('Up next:'), ' ', h('b', null, ICON(next), ' ', api.nameOf(next))),
          isHost ? h('div', { class: 'party-grid' }, btn('▶ ' + T('Next game'), () => api.command({ type: 'nightNext' }), 'primary'), btn('🏁 ' + T('End party night'), () => api.command({ type: 'nightFinish' })))
            : h('p', { class: 'quiet' }, T('Waiting for the host to start the next game.')),
          h('details', { class: 'cu-night-more' }, h('summary', null, T('All games tonight')), gamesStrip(r)));
        if (nb) nb.replaceWith(box); else $('resultActions').before(box);
        if (x.room.phase === 'end' && api.role === 'guest') { const hp = $('resultHelp'); if (hp) hp.textContent = T('Party night: the host starts the next game.'); }
      }
    } else {
      if (nb) nb.remove();
      if (tr) tr.remove();
      $('result')?.classList.remove('cu-night-over');
    }
  }

  window.CUNight = { host, settled, render, award, active: () => active(A()?.room), ranks, _test: { pickGames, plan } };
})();

/* Card Universe 7.9 — Career: the Card Voyage (window.CUCareer).
   A ladder of bot matches across the games, six ports long. Every port has three matches and a boss; the bots get
   tougher port by port (casual, normal, expert, more opponents). Beating a port's three matches opens its boss, and
   beating the boss opens the next port. Everything runs on this device, so the whole career works without internet.

   Loaded on every page right after pass-core.js, so the boss rewards (the "Card Voyage" collection, key x45, drawn
   by pass-core's procedural art) and the 'career' reward claim are known everywhere.

   Save slice (inside cu-economy-v1, merged by cloud-sync.js mergeEconomy):
     career: { v:1, won: { '<port>-<1|2|3|b>': [seconds won, stars 1-3] } }
   Reward claim: {type:'career', stage, stars} through CUCloud.claimReward (signed in; queued like other rewards when
   offline) or CUEconomy.claimRewardLocal (guest). The first win of a stage pays its coins (and a boss its items);
   a later win with more stars only raises the stars. A stage pays only once it is open, so the ladder can't be skipped.

   Matches are played on the games' own pages (library.html, uno.html, party.html) through their "play again" links
   (?bots, level, replay=1) plus ?career=<stage>. On those pages this file watches CUPlayHub.finish: a solo match with
   the stage's exact setup counts. A win claims the reward, a loss counts a try (device only: fewer tries, more stars).
   The games still record the match as usual (quests, achievements, history). */
(() => {
  'use strict';
  const E = window.CUEconomy, A = window.CUPassArt;
  if (!E || !E.extend || window.CUCareer) return;
  const KEY = 'x45', TRIES = 'cu-career-tries-v1', PENDING = 'cu-career-pending-v1', SEEN = 'cu-career-seen-v1';
  const N = (en, ru) => [en, ru];
  const T = (en) => (window.CardLocales && window.CardLocales.t ? window.CardLocales.t(en) : en);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  /* ---------------------------------------------------------------- the reward collection */
  const THEME = {
    key: KEY, motif: 'compass', name: N('Card Voyage', 'Карточное плавание'),
    c: { bg: '#04101f', bg2: '#0d3150', main: '#38b6d8', soft: '#e3f7ff', acc: '#f0c96a', hot: '#ff8a5c', red: '#d13b48', ink: '#0b1a2a', paper: '#fbfdff' },
    deck: N('Captain\'s Deck', 'Капитанская колода'),
    back: [N('Ship\'s Wheel', 'Штурвал'), N('Open Sea', 'Открытое море')],
    table: [N('Deck Planks', 'Палуба'), N('Captain\'s Cabin', 'Каюта капитана')],
    acc: [N('Sailor\'s Band', 'Матросская лента'), N('Captain\'s Crown', 'Корона капитана')],
    frame: [N('Porthole', 'Иллюминатор'), N('Lighthouse Ring', 'Кольцо маяка'), N('Admiral\'s Crest', 'Герб адмирала')],
    banner: [N('Harbor Dawn', 'Рассвет в гавани'), N('Coral Reef', 'Коралловый риф'), N('Storm at Sea', 'Шторм в море')],
    title: [N('Deckhand', 'Юнга'), N('First Mate', 'Старпом'), N('Sea Captain', 'Морской капитан'), N('Admiral of Cards', 'Адмирал карт')],
  };
  if (A && A.defineTheme) A.defineTheme(KEY, THEME);
  const RAR = { title: ['common', 'rare', 'epic', 'mythic'], banner: ['common', 'rare', 'mythic'], frame: ['rare', 'epic', 'legendary'], back: ['rare', 'epic'], table: ['rare', 'epic'] };
  const exclusive = ['Career · Card Voyage boss reward', 'Карьера · награда за босса'];
  const items = [{ id: 'deck:' + KEY, kind: 'deck', name: THEME.deck[0], ru: THEME.deck[1], price: 0, rarity: 'legendary', exclusive, career: true }];
  for (const kind of ['back', 'table', 'frame', 'banner', 'title'])
    THEME[kind].forEach((nm, i) => items.push({ id: kind + ':' + KEY + '-' + (i + 1), kind, name: nm[0], ru: nm[1], price: 0, rarity: RAR[kind][i], exclusive, career: true }));

  /* ---------------------------------------------------------------- the ladder */
  // A match: [game, bots, level, extra]. game is the play hub's game id; extra.mode is the UNO edition, extra.variant
  // the Durak variant. level is casual | normal | expert. Every setup was checked to be one the game page offers.
  const M = (game, bots, level, extra = {}) => ({ game, bots, level, ...extra });
  const PORTS = [
    {
      n: 1, icon: '⚓', name: 'Sunny Harbor', sea: ['#0f5f7a', '#0a2c47'], coins: 30, bossCoins: 120,
      text: 'Friendly bots who are still learning. A gentle start.',
      matches: [M('eights', 1, 'casual'), M('fish', 1, 'casual'), M('uno', 1, 'casual', { mode: 'classic' })],
      boss: { ...M('uno', 2, 'normal', { mode: 'classic' }), name: 'Deckhand Dot', face: '🧑🏻‍✈️', line: 'Two of my crew and me. Last card wins the harbor!' },
      rewards: ['title:' + KEY + '-1'],
    },
    {
      n: 2, icon: '🐢', name: 'Turtle Lagoon', sea: ['#127a6b', '#08343a'], coins: 40, bossCoins: 160,
      text: 'Calm water, but the bots start to think.',
      matches: [M('durak', 1, 'casual', { variant: 'throw' }), M('gin', 1, 'casual'), M('hearts', 3, 'casual')],
      boss: { ...M('durak', 1, 'normal', { variant: 'throw' }), name: 'Lagoon Lou', face: '🐢', line: 'Slow and steady. Try not to end up the Durak.' },
      rewards: ['back:' + KEY + '-1'],
    },
    {
      n: 3, icon: '🪸', name: 'Coral Coast', sea: ['#b4584a', '#3b1530'], coins: 50, bossCoins: 200,
      text: 'Normal bots. They remember what was played.',
      matches: [M('president', 3, 'normal'), M('cheat', 2, 'normal'), M('rummy', 1, 'normal')],
      boss: { ...M('hearts', 3, 'normal'), name: 'Queen Cora', face: '👸🏽', line: 'Three sharks at my table. Dodge the Queen of Spades if you can.' },
      rewards: ['title:' + KEY + '-2', 'banner:' + KEY + '-2'],
    },
    {
      n: 4, icon: '🗼', name: 'Lighthouse Cape', sea: ['#3a5f9e', '#121c3f'], coins: 60, bossCoins: 240,
      text: 'Partners, pegging and pure speed.',
      matches: [M('spades', 3, 'normal'), M('cribbage', 1, 'normal'), M('speed', 1, 'normal')],
      boss: { ...M('gin', 1, 'expert'), name: 'Keeper Quinn', face: '🧔🏻', line: 'I count every card that passes my light. Knock if you dare.' },
      rewards: ['frame:' + KEY + '-2'],
    },
    {
      n: 5, icon: '🌩️', name: 'Storm Sea', sea: ['#4b3f7a', '#120f2c'], coins: 75, bossCoins: 300,
      text: 'Expert bots. Every mistake is punished.',
      matches: [M('hearts', 3, 'expert'), M('cribbage', 1, 'expert'), M('uno', 3, 'expert', { mode: 'classic' })],
      boss: { ...M('euchre', 3, 'expert'), name: 'Storm Witch Wren', face: '🧙🏼‍♀️', line: 'Thunder calls trumps. You and your partner against my storm.' },
      rewards: ['title:' + KEY + '-3', 'table:' + KEY + '-2'],
    },
    {
      n: 6, icon: '🏴‍☠️', name: 'Captain\'s Table', sea: ['#7a5a1c', '#24130a'], coins: 90, bossCoins: 500,
      text: 'The best players on the seven seas. Beat them all.',
      matches: [M('spades', 3, 'expert'), M('president', 3, 'expert'), M('durak', 1, 'expert', { variant: 'throw' })],
      boss: { ...M('durak', 1, 'expert', { variant: 'transfer' }), name: 'Captain Ace', face: '🦜', line: 'Transfer Durak, one on one. Nobody has left my table a winner.' },
      rewards: ['deck:' + KEY, 'title:' + KEY + '-4', 'frame:' + KEY + '-3'],
    },
  ];
  // Every stage by id: '<port>-1'…'<port>-3' and '<port>-b' (the boss).
  const STAGES = new Map();
  for (const p of PORTS) {
    p.matches.forEach((m, i) => STAGES.set(p.n + '-' + (i + 1), { ...m, id: p.n + '-' + (i + 1), port: p.n, boss: false, coins: p.coins, items: [] }));
    STAGES.set(p.n + '-b', { ...p.boss, id: p.n + '-b', port: p.n, boss: true, coins: p.bossCoins, items: p.rewards.slice() });
  }
  const ORDER = [...STAGES.keys()];
  const portOf = (n) => PORTS.find((p) => p.n === n) || null;

  /* ---------------------------------------------------------------- the save slice */
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  function clean(c) {
    const won = {};
    if (isObj(c) && c.v === 1 && isObj(c.won))
      for (const [id, x] of Object.entries(c.won))
        if (STAGES.has(id) && Array.isArray(x) && Number.isSafeInteger(x[0]) && x[0] >= 0) won[id] = [x[0], Math.min(3, Math.max(1, Number.isInteger(x[1]) ? x[1] : 1))];
    return { v: 1, won };
  }
  const slice = (s) => clean(s && s.career);
  const read = () => slice(E.read());
  const isWon = (c, id) => !!c.won[id];
  // A port is open when it is the first one or the boss before it is beaten; a boss when its port's matches are won.
  function portOpen(c, n) {
    return n === 1 || isWon(c, n - 1 + '-b');
  }
  function open(c, id) {
    const st = STAGES.get(id);
    if (!st || !portOpen(c, st.port)) return false;
    return !st.boss || [1, 2, 3].every((i) => isWon(c, st.port + '-' + i));
  }
  function summary(s) {
    const c = slice(s === undefined ? E.read() : s);
    const won = ORDER.filter((id) => isWon(c, id));
    const stars = won.reduce((n, id) => n + c.won[id][1], 0);
    const next = ORDER.find((id) => !isWon(c, id) && open(c, id)) || null;
    const port = next ? STAGES.get(next).port : PORTS.length;
    return { won: won.length, total: ORDER.length, stars, maxStars: ORDER.length * 3, next, port, done: won.length === ORDER.length, bosses: PORTS.filter((p) => isWon(c, p.n + '-b')).length };
  }

  /* ---------------------------------------------------------------- the reward claim */
  function claim(s, op, api) {
    if (!op || typeof op.stage !== 'string' || !STAGES.has(op.stage)) return null;
    const st = STAGES.get(op.stage), c = slice(s), stars = Number.isInteger(op.stars) ? Math.min(3, Math.max(1, op.stars)) : 1;
    if (!open(c, st.id)) return null;
    const old = c.won[st.id];
    if (old) {
      if (stars <= old[1]) return null;
      old[1] = stars;
      s.career = c;
      return { count: 1 };
    }
    c.won[st.id] = [Math.floor(Date.now() / 1000), stars];
    s.career = c;
    s.coins += st.coins;
    if (!Array.isArray(s.owned)) s.owned = [];
    for (const id of st.items) if (!s.owned.includes(id)) s.owned.push(id);
    try { if (api && api.fire) api.fire(s, { kind: 'career', stage: st.id, boss: st.boss, game: st.game }); } catch (_) {}
    return { count: 1 };
  }
  E.extend({ items, claims: { career: claim } });
  // What a stage pays the first time (cloud-sync.js takes it back when two devices both claimed it offline).
  const coinsFor = (id) => (STAGES.get(id) ? STAGES.get(id).coins : 0);

  /* ---------------------------------------------------------------- tries (device only) */
  function readJSON(k) {
    try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v && typeof v === 'object' ? v : null; } catch (_) { return null; }
  }
  function writeJSON(k, v) {
    try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (_) {}
  }
  const tries = (id) => { const t = readJSON(TRIES) || {}; return Number.isSafeInteger(t[id]) && t[id] > 0 ? t[id] : 0; };
  function setTries(id, n) {
    const t = readJSON(TRIES) || {};
    if (n > 0) t[id] = Math.min(n, 999); else delete t[id];
    writeJSON(TRIES, t);
  }
  // Stars for a win after this many lost tries: first try 3, after one or two losses 2, otherwise 1.
  const starsFor = (lost) => (lost <= 0 ? 3 : lost <= 2 ? 2 : 1);

  /* ---------------------------------------------------------------- links and matching */
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  // 7.9: the link and the match check work on any setup {game, bots, level, mode?, variant?}, so Coach Max's World
  // Tour (story-core.js) starts its matches the same way. tag is the page's own parameter (career, story).
  function setupLink(st, tag) {
    let q;
    if (st.game === 'uno') q = 'uno.html?' + new URLSearchParams({ coachGame: st.mode || 'classic', bots: st.bots, level: cap(st.level), replay: '1', ...tag });
    else if (['durak', 'eights', 'fish', 'war', 'ochko', 'blackjack', 'nine', 'akulina'].includes(st.game)) {
      const p = { game: st.game, bots: st.bots, level: st.level };
      if (st.game === 'durak') Object.assign(p, { variant: st.variant || 'throw', pickup: '1' });
      q = 'library.html?' + new URLSearchParams({ ...p, replay: '1', ...tag });
    } else q = 'party.html?' + new URLSearchParams({ game: st.game, solo: '1', bots: st.bots, level: st.level, replay: '1', ...tag });
    return q;
  }
  function link(id) {
    const st = STAGES.get(id);
    return st ? setupLink(st, { career: id }) : 'career.html';
  }
  // Does a finished match (a CUPlayHub match entry) have this setup?
  function setupFits(st, e) {
    if (!st || !e || e.m !== 'solo' || !['w', 'l', 'd'].includes(e.r) || typeof e.p !== 'string') return false;
    const i = e.p.indexOf('?'), q = new URLSearchParams(i >= 0 ? e.p.slice(i + 1) : '');
    if (String(q.get('level') || '').toLowerCase() !== st.level || Number(q.get('bots')) !== st.bots) return false;
    if (st.game === 'uno') return e.g === 'uno' && q.get('coachGame') === (st.mode || 'classic');
    if (e.g !== st.game || q.get('game') !== st.game) return false;
    return st.game !== 'durak' || (q.get('variant') || 'throw') === (st.variant || 'throw');
  }
  const matches = (id, e) => setupFits(STAGES.get(id), e);

  /* ---------------------------------------------------------------- names */
  const LEVEL = { casual: 'Casual', normal: 'Normal', expert: 'Expert' };
  function gameName(st) {
    const H = window.CUPlayHub;
    if (st.game === 'durak') return T(st.variant === 'transfer' ? 'Transfer Durak' : 'Throw-in Durak');
    return H && H.gameName ? H.gameName(st.game) : st.game;
  }
  function setupText(st) {
    return T(st.bots === 1 ? 'vs 1 bot' : 'vs {0} bots').replace('{0}', st.bots) + ' · ' + T(LEVEL[st.level]);
  }
  const portName = (p) => T(p.name);

  /* ---------------------------------------------------------------- claiming */
  const pending = () => { const a = readJSON(PENDING); return Array.isArray(a) ? a.filter((x) => x && STAGES.has(x.stage)) : []; };
  async function submit(op) {
    op = { type: 'career', stage: op.stage, stars: op.stars };
    let r;
    try {
      r = window.CUCloud && window.CUCloud.claimReward ? await window.CUCloud.claimReward(op) : E.claimRewardLocal(op);
    } catch (e) {
      r = { ok: false, message: (e && e.message) || 'The reward could not be saved.' };
    }
    r = r || { ok: false };
    // Keep a win that could not be saved yet (account still connecting) and send it again later.
    const c = read(), list = pending().filter((x) => x.stage !== op.stage);
    const kept = c.won[op.stage] && c.won[op.stage][1] >= op.stars;
    if (!r.ok && !kept) list.push(op);
    writeJSON(PENDING, list.length ? list.slice(-12) : null);
    if (r.ok) window.dispatchEvent(new CustomEvent('cu-career-change', { detail: { stage: op.stage } }));
    return r;
  }
  async function retryPending() {
    const out = [];
    for (const op of pending()) out.push(await submit(op));
    return out;
  }

  /* ---------------------------------------------------------------- after a career match (game pages) */
  const here = (() => {
    try { const id = new URLSearchParams(location.search).get('career'); return id && STAGES.has(id) ? id : null; } catch (_) { return null; }
  })();
  function css() {
    if (document.getElementById('cuCareerCss')) return;
    const st = document.createElement('style');
    st.id = 'cuCareerCss';
    st.textContent = 'dialog.cu-career-pop[open]{position:fixed;left:50%;right:auto;bottom:auto;top:calc(env(safe-area-inset-top,0px) + 10px);margin:0;max-width:none;max-height:none;overflow:visible;transform:translateX(-50%);z-index:2147483640;width:min(440px,calc(100% - 20px));box-sizing:border-box;padding:14px 14px 12px;border-radius:18px;border:1px solid #f0c96a;background:linear-gradient(140deg,#0d3150,#04101f);color:#f4fbff;box-shadow:0 12px 36px #000b;font:14px/1.4 system-ui,sans-serif;animation:cuCareerIn .35s ease-out}dialog.cu-career-pop.lost{border-color:#7f93a8}dialog.cu-career-pop .row{display:flex;gap:12px;align-items:center;text-align:left}dialog.cu-career-pop .row>span:last-child{flex:1;min-width:0}dialog.cu-career-pop p{margin:0}dialog.cu-career-pop .face{flex:none;display:grid;place-items:center;width:46px;height:46px;border-radius:50%;font-size:25px;background:radial-gradient(circle at 35% 30%,#fff7da,#f0c96a 62%,#8b6a28)}dialog.cu-career-pop.lost .face{background:radial-gradient(circle at 35% 30%,#eef6ff,#9fb3c8 62%,#4b5d70)}dialog.cu-career-pop strong{display:block;font-size:16px;color:#ffe3a1}dialog.cu-career-pop.lost strong{color:#dfeaf5}dialog.cu-career-pop small{display:block;opacity:.86}dialog.cu-career-pop .stars{letter-spacing:2px;color:#ffd35c;font-size:17px}dialog.cu-career-pop .stars i{font-style:normal;color:#ffffff40}dialog.cu-career-pop .acts{display:flex;gap:8px;margin-top:11px}dialog.cu-career-pop .acts a,dialog.cu-career-pop .acts button{flex:1;min-height:42px;border-radius:12px;border:1px solid #ffffff38;background:#ffffff14;color:inherit;font:700 14px system-ui,sans-serif;display:grid;place-items:center;text-decoration:none;cursor:pointer}dialog.cu-career-pop .acts a.main{background:linear-gradient(180deg,#f6d98a,#d6a845);color:#1d1404;border-color:#f6d98a}dialog.cu-career-pop .acts button{flex:0 0 46px}dialog.cu-career-pop::backdrop{background:#0006;backdrop-filter:none}@keyframes cuCareerIn{from{opacity:0;transform:translate(-50%,-14px)}}@media (prefers-reduced-motion:reduce){dialog.cu-career-pop{animation:none}}html[data-card-motion=reduced] dialog.cu-career-pop{animation:none}.cu-career-lib{display:flex;align-items:center;gap:12px;margin:12px 0 4px;padding:12px 14px;min-height:60px;box-sizing:border-box;border-radius:16px;border:1px solid #f0c96a77;background:radial-gradient(120% 140% at 100% 0%,#38b6d855,transparent 60%),linear-gradient(150deg,#0d3150,#04101f);color:#eef6fb;text-decoration:none;box-shadow:0 8px 22px #0005}.cu-career-lib .ic{font-size:28px}.cu-career-lib span{flex:1;min-width:0}.cu-career-lib strong{display:block;color:#ffe3a1;font-size:15px}.cu-career-lib small{display:block;opacity:.85;font-size:13px}.cu-career-lib b{font-size:22px;color:#f0c96a}.cu-career-lib:focus-visible{outline:3px solid #ffe08a;outline-offset:2px}';
    document.head.append(st);
  }
  const starRow = (n) => '<span class="stars" aria-label="' + esc(T('{0} of 3 stars').replace('{0}', n)) + '">' + '★'.repeat(n) + '<i>' + '★'.repeat(3 - n) + '</i></span>';
  function pop(html, lost) {
    css();
    document.querySelectorAll('.cu-career-pop').forEach((e) => e.remove());
    // A <dialog> opened with showModal() goes on top of the game's own end dialog (UNO's is modal too, which would
    // otherwise make this card impossible to tap). Closing it leaves the game's result as it was.
    const d = document.createElement('dialog');
    d.className = 'cu-career-pop' + (lost ? ' lost' : '');
    d.setAttribute('aria-live', 'polite');
    d.innerHTML = html;
    document.body.append(d);
    const close = () => { try { d.close(); } catch (_) {} d.remove(); };
    d.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    d.addEventListener('click', (e) => { if (e.target === d) { const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close(); } });
    const x = d.querySelector('[data-close]');
    if (x) x.onclick = close;
    try { d.showModal(); } catch (_) { d.setAttribute('open', ''); }
    return d;
  }
  function itemName(id) {
    const x = E.byId[id];
    return x ? T(x.name) : id;
  }
  async function onFinish(e) {
    if (!here || !matches(here, e)) return;
    const st = STAGES.get(here), p = portOf(st.port), back = 'career.html#port-' + st.port;
    const face = st.boss ? esc(st.face) : esc(p.icon);
    if (e.r !== 'w') {
      setTries(here, tries(here) + 1);
      pop(`<div class="row"><span class="face" aria-hidden="true">${face}</span><span><strong>${esc(T(st.boss ? 'The boss wins this time' : 'Not this time'))}</strong><small>${esc(T('Play again to beat this stage. Fewer tries earn more stars.'))}</small></span></div><div class="acts"><a class="main" href="${esc(back)}">${esc(T('Career'))} ›</a><button type="button" data-close aria-label="${esc(T('Close'))}">✕</button></div>`, true);
      return;
    }
    const c = read(), first = !c.won[here], stars = starsFor(tries(here));
    const r = await submit({ stage: here, stars });
    setTries(here, 0);
    const after = read(), got = after.won[here] ? after.won[here][1] : stars;
    let title = st.boss ? T('Boss defeated!') : T('Stage won!');
    const lines = [];
    if (first && r.ok) {
      lines.push(T('+{0} coins').replace('{0}', st.coins));
      for (const id of st.items) lines.push(T('New reward') + ': ' + itemName(id));
      const nx = summary(E.read());
      if (st.boss && st.port < PORTS.length) lines.push(T('Next port open') + ': ' + portName(portOf(st.port + 1)));
      else if (st.boss) title = T('Career complete!');
      else if (nx.next && STAGES.get(nx.next).boss && STAGES.get(nx.next).port === st.port) lines.push(T('The boss is waiting for you'));
    } else if (!r.ok && !after.won[here]) lines.push(T('Your win is kept on this device and will be saved soon.'));
    pop(`<div class="row"><span class="face" aria-hidden="true">${face}</span><span><strong>${esc(title)}</strong>${starRow(got)}${lines.map((l) => `<small>${esc(l)}</small>`).join('')}</span></div><div class="acts"><a class="main" href="${esc(back)}">${esc(T('Career'))} ›</a><button type="button" data-close aria-label="${esc(T('Close'))}">✕</button></div>`, false);
  }
  function hook() {
    const H = window.CUPlayHub;
    if (!H || typeof H.finish !== 'function' || H.finish.cuCareer) return !!H;
    const orig = H.finish;
    const wrapped = function (slot, info) {
      const e = orig.apply(this, arguments);
      if (e) setTimeout(() => onFinish(e).catch(() => {}), 0);
      return e;
    };
    wrapped.cuCareer = true;
    H.finish = wrapped;
    return true;
  }
  if (here) {
    if (!hook()) {
      document.addEventListener('DOMContentLoaded', hook);
      window.addEventListener('load', hook);
    }
  }
  // Wins that could not be saved earlier are sent again once the account is ready.
  if (pending().length) {
    const again = () => { if (pending().length) retryPending().catch(() => {}); };
    window.addEventListener('cu-cloud-status', () => setTimeout(again, 500));
    setTimeout(again, 3000);
  }

  // Card games (library.html): a link to the career above the game tiles.
  function libraryLink() {
    const menu = document.getElementById('menu'), hero = menu && menu.querySelector('.hero');
    if (!hero || document.getElementById('cuCareerLib')) return;
    css();
    const sum = summary(), nx = sum.next ? STAGES.get(sum.next) : null;
    const a = document.createElement('a');
    a.id = 'cuCareerLib';
    a.className = 'cu-career-lib';
    a.href = 'career.html';
    a.innerHTML = `<span class="ic" aria-hidden="true">🧭</span><span><strong>${esc(T('Career'))} · ${esc(T('The Card Voyage'))}</strong><small>${esc(sum.done ? T('Career complete!') : sum.won ? T('{0} of {1} stages').replace('{0}', sum.won).replace('{1}', sum.total) + (nx ? ' · ' + T('Next') + ': ' + gameName(nx) : '') : T('Six ports, six bosses. Bots get tougher on the way.'))}</small></span><b aria-hidden="true">›</b>`;
    hero.after(a);
  }
  if (/\/library\.html$/.test(location.pathname) && !here) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', libraryLink); else libraryLink();
  }

  window.CUCareer = {
    KEY, PORTS, STAGES, ORDER, items, THEME,
    read, slice, clean, open, portOpen, isWon, summary, coinsFor, link, matches, setupLink, setupFits,
    gameName, setupText, portName, starsFor, tries, setTries, submit, retryPending, pending, starRow, here: () => here,
    seen: () => readJSON(SEEN) || {}, markSeen: (v) => writeJSON(SEEN, v),
  };
})();
// 7.9: Coach Max's World Tour (story-core.js) follows the career on every page, like games-meta.js follows economy.js.
(() => {
  try {
    if (window.CUStory || !window.CUCareer) return;
    const d = document, c = d.currentScript;
    if (!c || !c.src || !/career-core\.js/.test(c.src)) return;
    const src = c.src.replace(/career-core\.js/, 'story-core.js');
    if (d.readyState === 'loading') d.write('<script src="' + src + '"><\/script>');
    else { const x = d.createElement('script'); x.src = src; d.head.append(x); }
  } catch (_) {}
})();

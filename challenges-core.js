/* Card Universe 7.9: daily challenges, the card album and this week's game modes (window.CUChallenges).

   Everything runs on the device: the challenges of a day and the modes of a week are worked out from the date, and
   progress lives in the economy save (cu-economy-v1), so it all works without internet and syncs with the account.
   economy.js loads this file right after itself on every page; it registers a hook (CUEconomy.extend) that sees every
   finished match, custom game, skill action (UNO action cards, beaten Durak cards...) and daily puzzle, and it listens
   for 'cu-play-event' (a Wild Draw Four played, a card trick performed for Max) and 'cu-match-finished' (play-hub.js:
   a game with friends).

   Save slice s.challenges = {v:1,
     day:   {id (UTC date), p:{<challenge id>: n | [games]}, done:[ids], swap:{i, id}|null, got (perfect-day bonus paid,
             0 = not yet), drops (match cards given today)},
     streak:{n, best, last (the last date all three were done)},
     cards: {<card code>: count}       AS 10H QC ... and JR/JB (red and black joker)
     sets:  [set ids paid]             S H D C (suits), J (both jokers), deck (all 54)
     log:   [{c, t}]                   the newest cards found (8)
     week:  {id (Monday), play, win, paid:[goal ids]},
     modes: [mode ids ever played]}
   Rewards are paid at once (like the endless quest), so nothing has to be claimed online. cloud-sync.js merges the slice
   with CUChallenges.merge (a reward paid on two devices since the last sync is paid once). */
(() => {
  'use strict';
  const E = window.CUEconomy;
  if (!E || !E.extend || window.CUChallenges) return;
  const L = (s) => (window.CardLocales && CardLocales.t ? CardLocales.t(String(s)) : String(s));
  const fill = (s, ...a) => a.reduce((t, v, i) => t.split('{' + i + '}').join(String(v)), s);
  const tr = (s, ...a) => L(fill(s, ...a));
  const today = () => E.day();
  const thisWeek = () => E.week();
  const DAY = 86400000;
  const shiftDay = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);

  /* ---------- seeded choice ---------- */
  function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { let a = hash(seed); return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  /* ---------- the challenge pool ----------
     kind: play | win (a game, or any game when game is null), variety, winVariety, winRow, an action kind from
     economy.js (unoAction durakDefend solitaireFoundation fishBook wildEights), puzzle, plus4 (Wild Draw Four played),
     plus4Win (UNO won after playing one), magic, magicClean, mode, modeWin, friends. */
  const REWARD = { easy: 60, medium: 90, hard: 130 };
  const PLAY_GAMES = ['durak', 'uno', 'eights', 'fish', 'hearts', 'spades', 'president', 'cheat', 'blackjack', 'rummy', 'war'];
  const WIN_GAMES = ['durak', 'uno', 'eights', 'fish', 'hearts', 'president', 'cheat', 'blackjack', 'spades'];
  const POOL = { easy: [], medium: [], hard: [] };
  const add = (tier, x) => { x.tier = tier; x.reward = REWARD[tier]; POOL[tier].push(x); BY_ID[x.id] = x; };
  const BY_ID = {};
  for (const g of PLAY_GAMES) add('easy', { id: 'play2-' + g, kind: 'play', game: g, n: 2 });
  add('easy', { id: 'any3', kind: 'play', game: null, n: 3 });
  add('easy', { id: 'uno-action6', kind: 'unoAction', n: 6 });
  add('easy', { id: 'durak-defend8', kind: 'durakDefend', n: 8 });
  add('easy', { id: 'foundation15', kind: 'solitaireFoundation', n: 15 });
  add('easy', { id: 'puzzle1', kind: 'puzzle', n: 1 });
  for (const g of WIN_GAMES) add('medium', { id: 'win1-' + g, kind: 'win', game: g, n: 1 });
  add('medium', { id: 'variety3', kind: 'variety', n: 3 });
  add('medium', { id: 'fish-book3', kind: 'fishBook', n: 3 });
  add('medium', { id: 'wild-eights3', kind: 'wildEights', n: 3 });
  add('medium', { id: 'plus4x2', kind: 'plus4', n: 2 });
  add('medium', { id: 'magic1', kind: 'magic', n: 1 });
  add('medium', { id: 'mode1', kind: 'mode', n: 1 });
  add('medium', { id: 'friends1', kind: 'friends', n: 1 });
  add('hard', { id: 'plus4-win2', kind: 'plus4Win', n: 2 });
  add('hard', { id: 'win-row2', kind: 'winRow', n: 2 });
  add('hard', { id: 'win3', kind: 'win', game: null, n: 3 });
  add('hard', { id: 'solitaire-win', kind: 'win', game: 'solitaire', n: 1 });
  add('hard', { id: 'win-variety2', kind: 'winVariety', n: 2 });
  add('hard', { id: 'mode-win', kind: 'modeWin', n: 1 });
  add('hard', { id: 'magic-clean', kind: 'magicClean', n: 1 });
  const TIERS = ['easy', 'medium', 'hard'];
  const gameOf = (x) => x.game || ({ unoAction: 'uno', plus4: 'uno', plus4Win: 'uno', durakDefend: 'durak', solitaireFoundation: 'solitaire', fishBook: 'fish', wildEights: 'eights' })[x.kind] || null;
  // The three challenges of a day: one easy, one medium, one hard, each about a different game where it names one.
  function pickFor(date) {
    const r = rng('cu-challenges:' + date), out = [], games = new Set();
    for (const tier of TIERS) {
      const list = POOL[tier].filter((x) => !gameOf(x) || !games.has(gameOf(x)));
      const x = list[Math.floor(r() * list.length)];
      out.push(x);
      if (gameOf(x)) games.add(gameOf(x));
    }
    return out;
  }
  // The one free swap of a day: another challenge of the same tier that isn't already today's.
  function swapFor(date, i, current) {
    const tier = TIERS[i], have = new Set(current.map((x) => x.id)), games = new Set(current.filter((_, j) => j !== i).map(gameOf).filter(Boolean));
    const list = POOL[tier].filter((x) => !have.has(x.id) && (!gameOf(x) || !games.has(gameOf(x))));
    const r = rng('cu-challenges-swap:' + date + ':' + i);
    return list[Math.floor(r() * list.length)] || null;
  }

  /* ---------- this week's game modes (custom rules played with bots or friends, see custom-rules.js) ---------- */
  const MODES = [
    { id: 'stack-attack', base: 'uno', icon: '⚡', name: 'Stack Attack', rules: { stack: true, wild4Any: true }, twist: ['Stack Draw Two and Wild Draw Four cards to pass the pain on.', 'Wild Draw Four can be played any time.'] },
    { id: 'swap-shop', base: 'uno', icon: '🔄', name: 'Swap Shop', rules: { sevenZero: true, stack: true }, twist: ['Play a 7 to swap hands with another player.', 'A 0 passes every hand around the table.'] },
    { id: 'uno-blitz', base: 'uno', icon: '⏱️', name: 'UNO Blitz', rules: { hand: 5, timer: 15 }, twist: ['Double speed: only 5 cards each.', '15 seconds a turn, then the app plays for you.'] },
    { id: 'mega-hand', base: 'uno', icon: '🖐️', name: 'Mega Hand', rules: { hand: 10, draw: 'until' }, twist: ['Start with 10 cards.', 'Draw until you can play.'] },
    { id: 'wild-eights', base: 'eights', icon: '🃏', name: 'Wild Eights', rules: { deck: 54, jokerDraw: 4, stack: true, draw2: '2', skip: 'Q', reverse: 'K' }, twist: ['Two jokers join the deck: wild, and the next player draws 4.', 'Twos make the next player draw 2, queens skip, kings reverse.', 'Stack draw cards to pass them on.'] },
    { id: 'eights-frenzy', base: 'eights', icon: '💨', name: 'Eights Frenzy', rules: { hand: 4, again: '7', skip: 'J', timer: 15 }, twist: ['Double speed: only 4 cards each and 15 seconds a turn.', 'Play a 7 and go again; jacks skip the next player.'] },
    { id: 'big-deck-durak', base: 'durak', icon: '🛡️', name: 'Big Deck Durak', rules: { deck: 52, hand: 8 }, twist: ['All 52 cards in play.', 'Start with 8 cards and refill to 8.'] },
    { id: 'durak-blitz', base: 'durak', icon: '⏱️', name: 'Durak Blitz', rules: { transfer: true, hand: 5, timer: 15 }, twist: ['Double speed: 5 cards each and 15 seconds a turn.', 'Transfers are on: pass the attack on with the same rank.'] },
    { id: 'jack-attack', base: 'hearts', icon: '♦️', name: 'Jack Attack Hearts', rules: { jack: true, pass: 'rotate' }, twist: ['Take the jack of diamonds for −10 points.', 'Pass three cards left, right, across, then keep.'] },
    { id: 'hearts-blitz', base: 'hearts', icon: '⏱️', name: 'Hearts Blitz', rules: { pass: 'none', timer: 15 }, twist: ['Double speed: no passing and 15 seconds a turn.', 'Shoot the moon to give everyone 26.'] },
    { id: 'speed-frenzy', base: 'speed', icon: '💥', name: 'Speed Frenzy', rules: { hand: 7, stock: 12, side: 3, same: true }, twist: ['7 cards in hand and short draw piles.', 'Same rank also plays: the fastest game of the week.'] },
    { id: 'gin-sprint', base: 'gin', icon: '🏁', name: 'Gin Sprint', rules: { target: 50, hand: 7 }, twist: ['Only 7 cards each.', 'The first to 50 points wins.'] },
  ];
  const MODE_BY_ID = Object.fromEntries(MODES.map((m) => [m.id, m]));
  // Six weekly pairs: one UNO or Crazy Eights twist and one twist on another game, then the rotation starts again.
  const PAIRS = [['stack-attack', 'big-deck-durak'], ['wild-eights', 'hearts-blitz'], ['uno-blitz', 'speed-frenzy'], ['swap-shop', 'durak-blitz'], ['eights-frenzy', 'gin-sprint'], ['mega-hand', 'jack-attack']];
  const weekIndex = (w) => Math.floor(Date.parse(w + 'T00:00:00Z') / (7 * DAY));
  const modesOf = (w) => PAIRS[((weekIndex(w) % PAIRS.length) + PAIRS.length) % PAIRS.length].map((id) => MODE_BY_ID[id]);
  function rulesOf(m) {
    const C = window.CUCustom, base = { v: 1, base: m.base, name: L(m.name), timer: 0, ...m.rules };
    if (!C) return base;
    const r = C.normalize({ ...C.defaults(m.base), ...base });
    return r;
  }
  // Which weekly mode a custom game's rules are (any week's), or null. The name is the player's own text and ignored.
  function modeOfRules(r) {
    if (!r || typeof r !== 'object') return null;
    for (const m of MODES) {
      if (r.base !== m.base) continue;
      if ((Number(r.timer) || 0) !== (m.rules.timer || 0)) continue;
      if (Object.entries(m.rules).every(([k, v]) => k === 'timer' || r[k] === v)) {
        // Every other option must be the base game's standard value.
        const C = window.CUCustom;
        if (C) { const d = C.defaults(m.base); if (Object.keys(d).some((k) => !['v', 'base', 'name', 'timer', 'min', 'max', ...Object.keys(m.rules)].includes(k) && r[k] !== undefined && r[k] !== d[k])) continue; }
        return m;
      }
    }
    return null;
  }
  const WEEK_GOALS = [
    { id: 'play3', kind: 'play', n: 3, reward: 150, cards: 1 },
    { id: 'win2', kind: 'win', n: 2, reward: 250, cards: 2 },
    { id: 'win5', kind: 'win', n: 5, reward: 400, cards: 3, title: 'title:cu-mode-master' },
  ];

  /* ---------- the card album ---------- */
  const SUITS = ['S', 'H', 'D', 'C'], RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const CARDS = [...SUITS.flatMap((s) => RANKS.map((r) => r + s)), 'JR', 'JB'];
  const SETS = [
    { id: 'S', cards: RANKS.map((r) => r + 'S'), reward: 250, name: 'Spades' },
    { id: 'H', cards: RANKS.map((r) => r + 'H'), reward: 250, name: 'Hearts' },
    { id: 'D', cards: RANKS.map((r) => r + 'D'), reward: 250, name: 'Diamonds' },
    { id: 'C', cards: RANKS.map((r) => r + 'C'), reward: 250, name: 'Clubs' },
    { id: 'J', cards: ['JR', 'JB'], reward: 200, name: 'Jokers' },
    { id: 'deck', cards: CARDS, reward: 1000, name: 'The whole deck', title: 'title:cu-card-collector' },
  ];
  const SET_BY_ID = Object.fromEntries(SETS.map((x) => [x.id, x]));
  const SUIT_SIGN = { S: '♠', H: '♥', D: '♦', C: '♣' };
  const cardName = (c) => (c === 'JR' ? L('Red joker') : c === 'JB' ? L('Black joker') : c.slice(0, -1) + SUIT_SIGN[c.slice(-1)]);
  const MATCH_DROPS = 20; // cards from finished games per day; challenges, packs and goals always give theirs
  const DUPE_COINS = 5;

  /* ---------- streak bonus ---------- */
  const STREAK_BONUS = [50, 75, 100, 125, 150, 200, 300];
  const bonusFor = (n) => STREAK_BONUS[(Math.max(1, n) - 1) % 7];
  const packFor = (n) => (n % 7 === 0 ? 5 : 3);

  /* ---------- titles (never sold) ---------- */
  E.extend({
    items: [
      { id: 'title:cu-card-collector', kind: 'title', name: 'Card Collector', ru: 'Коллекционер карт', price: 0, exclusive: ['Card album reward · the whole deck', 'Награда альбома · вся колода'], rarity: 'legendary' },
      { id: 'title:cu-unstoppable', kind: 'title', name: 'Unstoppable', ru: 'Неудержимый', price: 0, exclusive: ['Daily challenges · 7-day streak', 'Испытания дня · серия 7 дней'], rarity: 'epic' },
      { id: 'title:cu-mode-master', kind: 'title', name: 'Mode Master', ru: 'Мастер режимов', price: 0, exclusive: ['Weekly modes · 5 wins in one week', 'Режимы недели · 5 побед за неделю'], rarity: 'epic' },
    ],
  });

  /* ---------- achievements ---------- */
  const GROUP = ['Challenges & album', 'Испытания и альбом'];
  E.addAchievements?.({ id: 'daily-challenges', category: 'challenges', group: GROUP, icon: '🔥', name: 'Challenge champion', ru: 'Чемпион испытаний',
    steps: [{ metric: 'challengeDone', target: 5 }, { metric: 'challengeDays', target: 2 }, { metric: 'challengeDone', target: 12 }],
    lines: [
      { metric: 'challengeDone', targets: [1, 5, 15, 30, 60, 100, 200, 365], name: 'Challenger', ru: 'Испытатель', icon: '🎯', desc: ['Complete {n} daily challenges.', 'Выполните ежедневные испытания: {n}.'] },
      { metric: 'challengeDays', targets: [1, 3, 7, 15, 30, 60, 100], name: 'Perfect day', ru: 'Идеальный день', icon: '☀️', desc: ['Complete all three daily challenges on {n} days.', 'Выполните все три испытания дня. Дней: {n}.'] },
      { metric: 'challengeStreak', targets: [2, 3, 5, 7, 14, 30], name: 'Streak keeper', ru: 'Хранитель серии', icon: '🔥', desc: ['Complete all daily challenges {n} days in a row.', 'Выполняйте все испытания дня подряд. Дней: {n}.'] },
    ] });
  E.addAchievements?.({ id: 'card-album', category: 'challenges', group: GROUP, icon: '🃏', name: 'Card album', ru: 'Альбом карт',
    steps: [{ metric: 'matches', target: 5 }, { metric: 'wins', target: 5 }, { metric: 'matches', target: 12 }],
    lines: [
      { metric: 'cardsCollected', targets: [5, 13, 26, 39, 52, 54], name: 'Album filler', ru: 'Собиратель альбома', icon: '🃏', desc: ['Collect {n} different cards in the card album.', 'Соберите разные карты в альбоме: {n}.'] },
      { metric: 'suitsCompleted', targets: [1, 2, 3, 4], name: 'Suit master', ru: 'Мастер мастей', icon: '♠️', desc: ['Complete {n} suits in the card album.', 'Соберите масти в альбоме: {n}.'] },
      { metric: 'jokersFound', targets: [1, 2], name: 'Joker hunter', ru: 'Охотник за джокерами', icon: '🤡', desc: ['Find {n} jokers for the card album.', 'Найдите джокеров для альбома: {n}.'] },
    ] });
  E.addAchievements?.({ id: 'weekly-modes', category: 'challenges', group: GROUP, icon: '🎲', name: 'Mode explorer', ru: 'Исследователь режимов',
    steps: [{ metric: 'weeklyModePlay', target: 3 }, { metric: 'weeklyModeWin', target: 2 }, { metric: 'weeklyModePlay', target: 8 }],
    lines: [
      { metric: 'weeklyModePlay', targets: [1, 5, 15, 30, 60, 100], name: 'Twist taster', ru: 'Любитель новинок', icon: '🎲', desc: ['Finish {n} games in the weekly game modes.', 'Завершите игры в режимах недели: {n}.'] },
      { metric: 'weeklyModeWin', targets: [1, 3, 10, 25, 50], name: 'Twist winner', ru: 'Победитель режимов', icon: '🏆', desc: ['Win {n} games in the weekly game modes.', 'Выиграйте игры в режимах недели: {n}.'] },
      { metric: 'weeklyModeKinds', targets: [2, 4, 8, 12], name: 'Mode collector', ru: 'Коллекционер режимов', icon: '🌀', desc: ['Play {n} different weekly game modes.', 'Сыграйте в разных режимах недели: {n}.'] },
    ] });

  /* ---------- the save slice ---------- */
  const nat = (v) => (Number.isSafeInteger(v) && v >= 0 ? Math.min(v, 1e9) : 0);
  const isDate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
  const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
  const strs = (a, ok) => (Array.isArray(a) ? [...new Set(a.filter((v) => typeof v === 'string' && (!ok || ok(v))))] : []);
  function newDay(id) { return { id, p: {}, done: [], swap: null, got: 0, drops: 0 }; }
  function newWeek(id) { return { id, play: 0, win: 0, paid: [] }; }
  // A clean copy of a stored slice (or null when there is none). Unknown ids are kept: a later app may add challenges.
  function clean(c) {
    if (!c || typeof c !== 'object' || c.v !== 1) return null;
    const d = obj(c.day), w = obj(c.week), st = obj(c.streak), p = {};
    for (const [k, v] of Object.entries(obj(d.p))) if (/^[a-z0-9-]{1,32}$/.test(k)) p[k] = Array.isArray(v) ? strs(v).slice(0, 12) : nat(v);
    const sw = d.swap && Number.isInteger(d.swap.i) && d.swap.i >= 0 && d.swap.i < 3 && typeof d.swap.id === 'string' ? { i: d.swap.i, id: d.swap.id } : null;
    const cards = {};
    for (const [k, v] of Object.entries(obj(c.cards))) if (CARDS.includes(k) && nat(v) > 0) cards[k] = nat(v);
    return {
      v: 1,
      day: isDate(d.id) ? { id: d.id, p, done: strs(d.done, (x) => /^[a-z0-9-]{1,32}$/.test(x)), swap: sw, got: nat(d.got), drops: nat(d.drops) } : newDay(today()),
      streak: { n: nat(st.n), best: Math.max(nat(st.best), nat(st.n)), last: isDate(st.last) ? st.last : null },
      cards,
      sets: strs(c.sets, (x) => /^[a-z0-9-]{1,16}$/i.test(x)),
      log: (Array.isArray(c.log) ? c.log : []).filter((e) => e && CARDS.includes(e.c) && Number.isFinite(e.t)).slice(-8).map((e) => ({ c: e.c, t: e.t, n: !!e.n })),
      week: isDate(w.id) ? { id: w.id, play: nat(w.play), win: nat(w.win), paid: strs(w.paid) } : newWeek(thisWeek()),
      modes: strs(c.modes, (x) => /^[a-z0-9-]{1,32}$/.test(x)).slice(0, 64),
    };
  }
  // The slice for today: a new day and a new week start fresh; a streak that missed a day is broken.
  function slice(s) {
    let c = clean(s.challenges) || { v: 1, day: newDay(today()), streak: { n: 0, best: 0, last: null }, cards: {}, sets: [], log: [], week: newWeek(thisWeek()), modes: [] };
    const t = today();
    if (c.day.id !== t && c.day.id < t) c.day = newDay(t);
    if (c.week.id !== thisWeek() && c.week.id < thisWeek()) c.week = newWeek(thisWeek());
    if (c.streak.last && c.streak.last < shiftDay(t, -1)) c.streak.n = 0;
    s.challenges = c;
    return c;
  }
  function todays(c) {
    const list = pickFor(c.day.id);
    if (c.day.swap) { const x = BY_ID[c.day.swap.id]; if (x && x.tier === TIERS[c.day.swap.i]) list[c.day.swap.i] = x; }
    return list;
  }
  const progressOf = (c, x) => { const v = c.day.p[x.id]; return Math.min(x.n, Array.isArray(v) ? v.length : nat(v)); };

  /* ---------- texts ---------- */
  const gameName = (g) => (g ? E.pretty(g) : '');
  function text(x) {
    const n = x.n, g = gameName(x.game);
    switch (x.kind) {
      case 'play': return x.game ? tr('Play {0} games of {1}', n, g) : tr('Finish {0} matches in any game', n);
      case 'win': return x.game === 'solitaire' ? L('Win a game of Solitaire') : x.game ? (n === 1 ? tr('Win a game of {0}', g) : tr('Win {0} games of {1}', n, g)) : tr('Win {0} games of any kind', n);
      case 'variety': return tr('Play {0} different games', n);
      case 'winVariety': return tr('Win in {0} different games', n);
      case 'winRow': return tr('Win {0} games in a row', n);
      case 'unoAction': return tr('Play {0} UNO action cards', n);
      case 'durakDefend': return tr('Beat {0} cards in Durak', n);
      case 'solitaireFoundation': return tr('Move {0} cards to the Solitaire foundations', n);
      case 'fishBook': return tr('Collect {0} sets of four in Go Fish', n);
      case 'wildEights': return tr('Play {0} wild eights in Crazy Eights', n);
      case 'plus4': return tr('Play {0} Wild Draw Four cards in UNO', n);
      case 'plus4Win': return tr('Win {0} UNO games with a Wild Draw Four', n);
      case 'puzzle': return L('Solve a daily puzzle');
      case 'magic': return L('Perform a card trick for Max');
      case 'magicClean': return L('Fool Max: perform a trick with no hints');
      case 'mode': return L('Play a game in this week’s modes');
      case 'modeWin': return L('Win a game in this week’s modes');
      case 'friends': return L('Play a game with friends');
    }
    return x.id;
  }
  function hint(x) {
    return L(({
      play: x.game ? 'Wins and losses both count.' : 'Any game counts, with bots or friends.',
      win: x.game === 'solitaire' ? 'Klondike: move every card to the foundations.' : x.game ? 'With bots or with friends.' : 'Any game, with bots or friends.',
      variety: 'Each different game counts once.',
      winVariety: 'Win once in each of two different games.',
      winRow: 'Any games. A loss starts the count again.',
      unoAction: 'Skip, Reverse, Draw Two and Wild cards count.',
      durakDefend: 'Each attacking card you beat counts.',
      solitaireFoundation: 'Every card you put on a foundation counts.',
      fishBook: 'Collect four cards of the same rank.',
      wildEights: 'Play an eight and choose a suit.',
      plus4: 'Play UNO with bots or friends.',
      plus4Win: 'Play a Wild Draw Four, then win that game.',
      puzzle: 'Any of the four daily puzzles.',
      magic: 'Card magic: perform any trick you own. The Key Card is free.',
      magicClean: 'Perform a trick for Max without hints or help.',
      mode: 'With bots, or with friends nearby without internet.',
      modeWin: 'With bots, or with friends nearby without internet.',
      friends: 'Nearby without internet, online, or on the same device.',
    })[x.kind] || '');
  }
  function href(x) {
    const strip = (h) => h.replace(/([?&])quest=[^&#]*&?/, '$1').replace(/[?&](#|$)/, '$1');
    const g = gameOf(x);
    if (x.kind === 'puzzle') return 'puzzles.html';
    if (x.kind === 'magic' || x.kind === 'magicClean') return 'magic.html';
    if (x.kind === 'mode' || x.kind === 'modeWin') return 'challenges.html#modes';
    if (x.kind === 'friends') return 'party.html';
    if (!g) return 'library.html';
    try { return strip(E.questDestination(E.read(), { metric: 'matches', game: g, id: 'c' }, 'day').href); } catch (_) { return 'library.html'; }
  }
  const ICON = { play: '🎯', win: '🏆', variety: '🌍', winVariety: '🏅', winRow: '🔥', unoAction: '⚡', durakDefend: '🛡️', solitaireFoundation: '♠️', fishBook: '🐟', wildEights: '8️⃣', plus4: '🌈', plus4Win: '🌈', puzzle: '🧩', magic: '🎩', magicClean: '🎩', mode: '🎲', modeWin: '🎲', friends: '👥' };

  /* ---------- cards ---------- */
  let pending = []; // notifications to send after the save is written
  function draw(c) {
    const pick = () => (Math.random() < 0.035 ? (Math.random() < 0.5 ? 'JR' : 'JB') : CARDS[Math.floor(Math.random() * 52)]);
    let card = pick();
    // A card you already have is drawn again, up to twice, so the album fills up in a sensible time.
    for (let i = 0; i < 2 && c.cards[card]; i++) card = pick();
    return card;
  }
  // Gives n cards; returns {cards:[{c, fresh}], coins, done:[set ids just completed]}.
  function giveCards(s, c, n, out) {
    for (let i = 0; i < n; i++) {
      const card = draw(c), fresh = !c.cards[card];
      c.cards[card] = nat(c.cards[card]) + 1;
      c.log.push({ c: card, t: Date.now(), n: fresh });
      if (c.log.length > 8) c.log.splice(0, c.log.length - 8);
      if (fresh) {
        out.completed.push({ period: 'card', label: 'Card album', title: 'New card!', id: 'card-' + card, text: cardName(card) + ' · ' + Object.keys(c.cards).length + '/' + CARDS.length, reward: 0, auto: true });
      } else s.coins += DUPE_COINS;
    }
    // Finished sets pay once.
    for (const x of SETS) {
      if (c.sets.includes(x.id) || !x.cards.every((k) => c.cards[k])) continue;
      c.sets.push(x.id);
      s.coins += x.reward;
      if (x.title && !s.owned.includes(x.title)) s.owned.push(x.title);
      out.completed.push({ period: 'card', label: 'Card album', title: 'Set complete!', id: 'set-' + x.id, text: L(x.name) + (x.title ? ' · ' + L('New title') + ': ' + L(E.byId[x.title]?.name || '') : ''), reward: x.reward, auto: true });
    }
    countAlbum(s, c, out);
  }
  function countAlbum(s, c, out) {
    const have = Object.keys(c.cards).length;
    const suits = SETS.filter((x) => SUITS.includes(x.id) && x.cards.every((k) => c.cards[k])).length;
    const jokers = ['JR', 'JB'].filter((k) => c.cards[k]).length;
    for (const [metric, value] of [['cardsCollected', have], ['suitsCompleted', suits], ['jokersFound', jokers]]) merge2(out, E.achEvent(s, { kind: 'max', metric, value }));
  }
  const merge2 = (out, r) => { if (r) { out.completed.push(...(r.completed || [])); out.unlocked.push(...(r.unlocked || [])); } };

  /* ---------- progress ---------- */
  let plus4Match = false; // a Wild Draw Four played in the UNO game on this page
  const friendGames = new Set(); // ids of games finished with friends (cu-match-finished)
  function bump(c, x, by = 1) { c.day.p[x.id] = Math.min(x.n, nat(c.day.p[x.id]) + by); }
  function seen(c, x, g) { const a = Array.isArray(c.day.p[x.id]) ? c.day.p[x.id] : []; if (g && !a.includes(g)) a.push(g); c.day.p[x.id] = a.slice(0, x.n); }
  // Applies one event to today's challenges and this week's modes. Pays what completes. Returns {completed, unlocked}.
  function apply(s, ev) {
    const out = { completed: [], unlocked: [] }, c = slice(s), list = todays(c);
    const t = today();
    if (c.day.id !== t) return out; // a save from a later day (clock moved back): leave it alone
    let mode = null, cardsForMatch = 0;
    if (ev.kind === 'custom') {
      mode = modeOfRules(ev.rules);
      if (!mode) return out;
      const live = modesOf(c.week.id).includes(mode);
      // A weekly mode pays like a standard game on top of the flat custom-game coins.
      s.coins += ev.won ? 20 : 5;
      if (!c.modes.includes(mode.id)) c.modes.push(mode.id);
      merge2(out, E.achEvent(s, { kind: 'add', metric: 'weeklyModePlay', n: 1 }));
      if (ev.won) merge2(out, E.achEvent(s, { kind: 'add', metric: 'weeklyModeWin', n: 1 }));
      merge2(out, E.achEvent(s, { kind: 'max', metric: 'weeklyModeKinds', value: c.modes.length }));
      if (live) {
        c.week.play++;
        if (ev.won) c.week.win++;
        for (const goal of WEEK_GOALS) {
          if (c.week.paid.includes(goal.id) || (goal.kind === 'win' ? c.week.win : c.week.play) < goal.n) continue;
          c.week.paid.push(goal.id);
          s.coins += goal.reward;
          let txt = goal.kind === 'win' ? tr('Win {0} games in this week’s modes', goal.n) : tr('Play {0} games in this week’s modes', goal.n);
          if (goal.title && !s.owned.includes(goal.title)) { s.owned.push(goal.title); txt += ' · ' + L('New title') + ': ' + L(E.byId[goal.title]?.name || ''); }
          out.completed.push({ period: 'challenge', label: 'Weekly modes', title: 'Weekly goal reached!', id: 'week-' + goal.id, text: txt, reward: goal.reward, auto: true });
          giveCards(s, c, goal.cards, out);
        }
      }
      cardsForMatch = 1;
    } else if (ev.kind === 'match') cardsForMatch = 1;
    const g = ev.game, won = !!ev.won, isMatch = ev.kind === 'match' || ev.kind === 'custom';
    for (const x of list) {
      if (c.day.done.includes(x.id)) continue;
      const before = progressOf(c, x);
      switch (x.kind) {
        case 'play': if (isMatch && (!x.game || (ev.kind === 'match' && x.game === g))) bump(c, x); break;
        case 'win': if (isMatch && won && (!x.game || (ev.kind === 'match' && x.game === g))) bump(c, x); break;
        case 'variety': if (ev.kind === 'match') seen(c, x, g); break;
        case 'winVariety': if (ev.kind === 'match' && won) seen(c, x, g); break;
        case 'winRow': if (isMatch) c.day.p[x.id] = won ? Math.min(x.n, nat(c.day.p[x.id]) + 1) : 0; break;
        case 'plus4Win': if (ev.kind === 'match' && g === 'uno' && won && plus4Match) bump(c, x); break;
        case 'plus4': if (ev.kind === 'unoCard' && /^(d4|wild4|draw4|\+4)$/i.test(String(ev.type))) bump(c, x); break;
        case 'magic': if (ev.kind === 'magicTrick') bump(c, x); break;
        case 'magicClean': if (ev.kind === 'magicTrick' && ev.clean) bump(c, x); break;
        case 'mode': if (mode && modesOf(c.week.id).includes(mode)) bump(c, x); break;
        case 'modeWin': if (mode && won && modesOf(c.week.id).includes(mode)) bump(c, x); break;
        case 'friends': if (ev.kind === 'match' && friendGames.has(String(ev.id))) bump(c, x); break;
        case 'puzzle': if (ev.kind === 'puzzle') bump(c, x); break;
        default: if (ev.kind === x.kind) bump(c, x);
      }
      if (before < x.n && progressOf(c, x) >= x.n) {
        c.day.done.push(x.id);
        s.coins += x.reward;
        out.completed.push({ period: 'challenge', label: 'Daily challenge', title: 'Challenge complete!', id: 'challenge-' + x.id, text: text(x), reward: x.reward, auto: true });
        merge2(out, E.achEvent(s, { kind: 'add', metric: 'challengeDone', n: 1 }));
        giveCards(s, c, 1, out);
      }
    }
    if (ev.kind === 'match' && g === 'uno') plus4Match = false;
    // All three done: the streak grows and the perfect-day bonus and card pack are paid.
    if (!c.day.got && list.every((x) => c.day.done.includes(x.id))) {
      const n = c.streak.last === shiftDay(t, -1) ? c.streak.n + 1 : c.streak.last === t ? c.streak.n : 1;
      c.streak = { n, best: Math.max(c.streak.best, n), last: t };
      const bonus = bonusFor(n);
      c.day.got = bonus;
      s.coins += bonus;
      let txt = tr('All three done · 🔥 {0}-day streak', n);
      if (n >= 7 && !s.owned.includes('title:cu-unstoppable')) { s.owned.push('title:cu-unstoppable'); txt += ' · ' + L('New title') + ': ' + L('Unstoppable'); }
      out.completed.push({ period: 'challenge', label: 'Daily challenges', title: 'Perfect day!', id: 'perfect-' + t, text: txt, reward: bonus, auto: true });
      merge2(out, E.achEvent(s, { kind: 'add', metric: 'challengeDays', n: 1 }));
      merge2(out, E.achEvent(s, { kind: 'max', metric: 'challengeStreak', value: n }));
      giveCards(s, c, packFor(n), out);
    }
    if (cardsForMatch && c.day.drops < MATCH_DROPS) { c.day.drops++; giveCards(s, c, 1, out); }
    return out;
  }
  E.extend({ hook: (s, ev) => (ev && ['match', 'custom', 'puzzle', 'unoAction', 'durakDefend', 'solitaireFoundation', 'fishBook', 'wildEights'].includes(ev.kind) ? apply(s, ev) : null) });

  // Events that economy.js does not see: a card played, a trick performed, a game with friends.
  function signal(ev) {
    if (ev.kind === 'unoCard' && /^(d4|wild4|draw4|\+4)$/i.test(String(ev.type))) plus4Match = true;
    const s = E.state(), out = apply(s, ev);
    E.write(s);
    E.notifyReward?.(out);
  }
  window.addEventListener('cu-play-event', (e) => { const d = e && e.detail; if (d && (d.kind === 'unoCard' || d.kind === 'magicTrick')) try { signal(d); } catch (err) { console.error(err); } });
  window.addEventListener('cu-match-finished', (e) => { const d = e && e.detail; if (d && (d.mode === 'party' || d.mode === 'local') && d.id) friendGames.add(String(d.id)); });

  /* ---------- actions ---------- */
  function swap(i) {
    const s = E.state(), c = slice(s), list = todays(c);
    if (c.day.swap || !Number.isInteger(i) || i < 0 || i > 2 || c.day.done.includes(list[i].id)) return false;
    const x = swapFor(c.day.id, i, list);
    if (!x) return false;
    c.day.swap = { i, id: x.id };
    E.write(s);
    return true;
  }

  /* ---------- views for the pages ---------- */
  function info(s = E.read()) {
    const c = slice(JSON.parse(JSON.stringify(s))), list = todays(c), t = today();
    const alive = c.streak.last === t || c.streak.last === shiftDay(t, -1);
    const streak = alive ? c.streak.n : 0;
    const allDone = list.every((x) => c.day.done.includes(x.id));
    const next = allDone ? streak + 1 : (c.streak.last === shiftDay(t, -1) ? streak + 1 : 1);
    return {
      day: c.day.id,
      resetsAt: Date.parse(c.day.id + 'T00:00:00Z') + DAY,
      list: list.map((x, i) => ({ ...x, index: i, text: text(x), hint: hint(x), href: href(x), icon: ICON[x.kind] || '🎯', progress: progressOf(c, x), done: c.day.done.includes(x.id) })),
      swapped: !!c.day.swap,
      swapIndex: c.day.swap ? c.day.swap.i : -1,
      allDone,
      streak, best: c.streak.best,
      bonusToday: c.day.got || bonusFor(allDone ? streak : next),
      packToday: packFor(allDone ? streak : next),
      nextStreak: allDone ? streak : next,
      bonuses: STREAK_BONUS.slice(),
    };
  }
  function album(s = E.read()) {
    const c = slice(JSON.parse(JSON.stringify(s)));
    return {
      cards: CARDS.map((k) => ({ code: k, count: nat(c.cards[k]), name: cardName(k), suit: k.length === 2 && k[0] === 'J' && (k[1] === 'R' || k[1] === 'B') ? 'J' : k.slice(-1), rank: k === 'JR' || k === 'JB' ? '★' : k.slice(0, -1) })),
      have: Object.keys(c.cards).length, total: CARDS.length,
      sets: SETS.map((x) => ({ id: x.id, name: x.name, reward: x.reward, title: x.title || null, have: x.cards.filter((k) => c.cards[k]).length, total: x.cards.length, done: c.sets.includes(x.id) })),
      log: c.log.slice().reverse(),
      dropsToday: c.day.drops, dropsMax: MATCH_DROPS,
    };
  }
  function week(s = E.read()) {
    const c = slice(JSON.parse(JSON.stringify(s))), w = c.week.id, nextW = shiftDay(w, 7);
    return {
      id: w, endsAt: Date.parse(nextW + 'T00:00:00Z'),
      modes: modesOf(w).map((m) => ({ ...m, played: c.modes.includes(m.id) })),
      next: modesOf(nextW),
      play: c.week.play, win: c.week.win,
      goals: WEEK_GOALS.map((g) => ({ ...g, progress: Math.min(g.n, g.kind === 'win' ? c.week.win : c.week.play), done: c.week.paid.includes(g.id) })),
      tried: c.modes.length, totalModes: MODES.length,
    };
  }
  // Links that start a weekly mode with bots, or open the party page with it chosen (online, nearby or same device).
  function modeLinks(m) {
    const C = window.CUCustom;
    if (!C) return null;
    const code = C.encode(rulesOf(m));
    return { solo: 'party.html?solo=1&custom=' + encodeURIComponent(code), party: 'party.html?custom=' + encodeURIComponent(code), code };
  }

  /* ---------- cloud merge (called by cloud-sync.js mergeEconomy) ----------
     b: the last synced copy, l: this device, r: the cloud copy, m: the merged save being built from r (coins already
     summed). Days and weeks: finished challenges and paid goals are united; one paid on both sides since b was paid twice,
     so this device's coins for it are taken back. Cards keep the higher count, sets are united, the later streak wins. */
  function merge(b, l, r, m) {
    try {
      const L0 = clean(l && l.challenges);
      if (!L0) return;
      const R0 = clean(m && m.challenges);
      if (!R0) { m.challenges = L0; fixCounts(m, L0); return; }
      const B0 = clean(b && b.challenges), take = (n) => { if (Number.isSafeInteger(n) && n > 0) m.coins = Math.max(0, m.coins - n); };
      const out = JSON.parse(JSON.stringify(R0));
      if (L0.day.id === R0.day.id) {
        const was = new Set(B0 && B0.day.id === L0.day.id ? B0.day.done : []);
        for (const id of L0.day.done) { if (was.has(id)) continue; if (R0.day.done.includes(id)) take(BY_ID[id] && BY_ID[id].reward); else out.day.done.push(id); }
        for (const [k, v] of Object.entries(L0.day.p)) { const o = out.day.p[k]; out.day.p[k] = Array.isArray(v) || Array.isArray(o) ? [...new Set([...(Array.isArray(o) ? o : []), ...(Array.isArray(v) ? v : [])])] : Math.max(nat(o), nat(v)); }
        const bGot = B0 && B0.day.id === L0.day.id ? B0.day.got : 0;
        if (L0.day.got && !bGot) { if (R0.day.got) take(L0.day.got); else out.day.got = L0.day.got; }
        if (!out.day.swap && L0.day.swap) out.day.swap = L0.day.swap;
        out.day.drops = Math.max(out.day.drops, L0.day.drops);
      } else if (L0.day.id > R0.day.id) out.day = L0.day;
      if (L0.week.id === R0.week.id) {
        const was = new Set(B0 && B0.week.id === L0.week.id ? B0.week.paid : []);
        for (const id of L0.week.paid) { if (was.has(id)) continue; if (R0.week.paid.includes(id)) take((WEEK_GOALS.find((g) => g.id === id) || {}).reward); else out.week.paid.push(id); }
        const bw = B0 && B0.week.id === L0.week.id ? B0.week : { play: 0, win: 0 };
        out.week.play = R0.week.play + Math.max(0, L0.week.play - bw.play);
        out.week.win = R0.week.win + Math.max(0, L0.week.win - bw.win);
      } else if (L0.week.id > R0.week.id) out.week = L0.week;
      const ls = L0.streak, rs = R0.streak;
      if ((ls.last || '') > (rs.last || '') || (ls.last === rs.last && ls.n > rs.n)) out.streak = { ...ls };
      out.streak.best = Math.max(ls.best, rs.best, out.streak.n);
      for (const [k, v] of Object.entries(L0.cards)) out.cards[k] = Math.max(nat(out.cards[k]), v);
      const bSets = new Set(B0 ? B0.sets : []);
      for (const id of L0.sets) { if (bSets.has(id)) continue; if (R0.sets.includes(id)) take(SET_BY_ID[id] && SET_BY_ID[id].reward); else out.sets.push(id); }
      const keys = new Set(out.log.map((e) => e.c + '|' + e.t));
      out.log = [...out.log, ...L0.log.filter((e) => !keys.has(e.c + '|' + e.t))].sort((x, y) => x.t - y.t).slice(-8);
      out.modes = [...new Set([...out.modes, ...L0.modes])].slice(0, 64);
      m.challenges = out;
      fixCounts(m, out);
    } catch (e) { console.error(e); }
  }
  // Achievement counters that are a fact of the album or the streak are set from the merged slice, not added up.
  function fixCounts(m, c) {
    const a = m.achievements && m.achievements.counts && typeof m.achievements.counts === 'object' ? m.achievements.counts : null;
    if (!a) return;
    a.cardsCollected = Object.keys(c.cards).length;
    a.suitsCompleted = SETS.filter((x) => SUITS.includes(x.id) && x.cards.every((k) => c.cards[k])).length;
    a.jokersFound = ['JR', 'JB'].filter((k) => c.cards[k]).length;
    a.weeklyModeKinds = c.modes.length;
    a.challengeStreak = Math.max(nat(a.challengeStreak), c.streak.best);
  }

  window.CUChallenges = { version: 1, info, album, week, swap, modeLinks, rulesOf, modeOfRules, MODES, PAIRS, modesOf, CARDS, SETS, POOL, pickFor, swapFor, text, merge, apply, slice, STREAK_BONUS, WEEK_GOALS, MATCH_DROPS };

  /* ---------- Home card and the Quests banner (index.html, club.html) ---------- */
  function css() {
    if (document.getElementById('cuChallengesCss')) return;
    const src = [...document.scripts].map((x) => x.src).find((x) => /challenges-core\.js/.test(x)) || '';
    const l = document.createElement('link');
    l.id = 'cuChallengesCss'; l.rel = 'stylesheet'; l.href = src.replace(/challenges-core\.js/, 'challenges.css');
    document.head.append(l);
  }
  const esc = (v) => String(v).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  function homeCard() {
    const anchor = document.getElementById('cuSeasonHub') || document.getElementById('cuDaily');
    if (!anchor) return;
    let box = document.getElementById('cuChallengesHome');
    if (!box) { css(); box = document.createElement('section'); box.id = 'cuChallengesHome'; box.className = 'cu-ch-home'; box.setAttribute('aria-label', L('Daily challenges')); anchor.after(box); }
    let v, w;
    try { v = info(); w = week(); } catch (e) { return; }
    const n = v.list.filter((x) => x.done).length;
    box.innerHTML = `<a class="cu-ch-home-card" href="challenges.html">
      <span class="cu-ch-home-flame" aria-hidden="true">🔥<b>${v.streak}</b></span>
      <span class="cu-ch-home-copy"><small>${esc(L('Daily challenges'))}</small><strong>${esc(v.allDone ? L('All three done today!') : tr('{0} of 3 done today', n))}</strong>
      <span class="cu-ch-home-dots" aria-hidden="true">${v.list.map((x) => `<i class="${x.done ? 'on' : ''}"></i>`).join('')}</span>
      <small class="cu-ch-home-meta">🎲 ${esc(L('This week'))}: ${w.modes.map((m) => esc(L(m.name))).join(' · ')}</small></span>
      <span class="cu-ch-home-go" aria-hidden="true">›</span></a>`;
  }
  function questsBanner() {
    if (!/club\.html$/.test(location.pathname) || document.getElementById('cuChallengesBanner')) return;
    const shell = document.querySelector('.club-shell') || document.querySelector('main');
    const header = shell && shell.querySelector('.club-header');
    if (!header) return;
    css();
    const a = document.createElement('a');
    a.id = 'cuChallengesBanner'; a.className = 'cu-ch-banner'; a.href = 'challenges.html';
    const paint = () => { let v; try { v = info(); } catch (_) { return; } a.innerHTML = `<span aria-hidden="true">🔥</span><span>${esc(L('Daily challenges'))} · ${esc(tr('{0} of 3 done today', v.list.filter((x) => x.done).length))}</span><b aria-hidden="true">›</b>`; };
    paint();
    header.after(a);
    for (const ev of ['cu-economy-change', 'app-language', 'pageshow']) window.addEventListener(ev, paint);
  }
  function mount() {
    if (document.getElementById('cuSeasonHub') || document.getElementById('cuDaily')) {
      homeCard();
      for (const ev of ['cu-economy-change', 'app-language', 'pageshow', 'cu-cloud-applied']) window.addEventListener(ev, homeCard);
    }
    questsBanner();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();

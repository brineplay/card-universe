/* Card Universe 7.9 — Coach Max's World Tour (window.CUStory). A story campaign: Max travels round the world to the
   Grand Table in Monte Carlo, where his old rival Silas Crowe waits. Twelve chapters, one city each; a new chapter
   opens every Monday (on this device's clock, so it works without internet) and every chapter brings a new rival.

   A chapter: the story scene (Max arrives and meets the rival), Max's lesson (a tip and one practice match, any
   result), the duel with the rival (best of three rounds for quick games, one match for long ones, three different
   games in the final) and the ending scene. Beating the rival stamps Max's passport: a gold stamp when no round was
   lost. Different from the Card Voyage (career-core.js), which is a ladder of single matches with stars; the story
   is told in scenes, opens week by week and its rivals play duels. Captain Ace from the Card Voyage lends Max his ship.

   Loaded on every page by career-core.js (right after pass-core.js), so the reward collection (key x62, "World Tour",
   drawn by pass-core's procedural art) and the 'story' reward claim are known everywhere.

   Save slice (inside cu-economy-v1, merged by cloud-sync.js through CUStory.merge):
     story: { v:1, les:[chapters whose lesson is done], won:{ '<chapter>': [seconds won, gold 0|1] } }
   Reward claim: {type:'story', ch, step:'lesson'} pays LESSON_COINS once; {type:'story', ch, step:'duel', gold} pays
   the chapter's coins and items once and can later turn the stamp gold. A claim is refused before its chapter opens
   (date and the chapter before won) and a duel before its lesson. Duel rounds are kept on this device only
   (cu-story-duel-v1), like the career's tries.

   Matches are played on the games' own pages through CUCareer.setupLink with ?story=<chapter>-l (lesson) or
   <chapter>-d (duel). On those pages this file watches CUPlayHub.finish like the career does. */
(() => {
  'use strict';
  const E = window.CUEconomy, A = window.CUPassArt, C = window.CUCareer;
  if (!E || !E.extend || !C || !C.setupLink || window.CUStory) return;
  const KEY = 'x62', DUEL = 'cu-story-duel-v1', PENDING = 'cu-story-pending-v1', SEEN = 'cu-story-seen-v1';
  const LESSON_COINS = 25;
  const N = (en, ru) => [en, ru];
  const T = (en) => (window.CardLocales && window.CardLocales.t ? window.CardLocales.t(en) : en);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  /* ---------------------------------------------------------------- the reward collection */
  const THEME = {
    key: KEY, motif: 'globe', name: N('World Tour', 'Кругосветка'),
    c: { bg: '#170d2b', bg2: '#3b1d4f', main: '#e9a23b', soft: '#fff1d6', acc: '#57c7bd', hot: '#ff6f59', red: '#c93549', ink: '#221630', paper: '#fffaf0' },
    deck: N('Grand Tour Deck', 'Колода кругосветки'),
    back: [N('Old World Map', 'Старая карта мира'), N('Golden Passport', 'Золотой паспорт')],
    table: [N('Travel Trunk', 'Дорожный сундук'), N('The Grand Table', 'Большой стол')],
    acc: [N('Traveler\'s Cap', 'Кепка путешественника'), N('Pilot Goggles', 'Очки пилота')],
    frame: [N('Passport Stamp', 'Штамп в паспорте'), N('Postcard Frame', 'Рамка-открытка'), N('Golden Globe', 'Золотой глобус')],
    banner: [N('Carnival Night', 'Ночь карнавала'), N('City Lights', 'Огни большого города'), N('Northern Lights', 'Северное сияние')],
    title: [N('Globetrotter', 'Путешественник'), N('World Traveler', 'Странник'), N('Jet Setter', 'Покоритель столиц'), N('Legend of the Grand Table', 'Легенда Большого стола')],
  };
  if (A && A.defineTheme) A.defineTheme(KEY, THEME);
  const RAR = { title: ['common', 'rare', 'epic', 'mythic'], banner: ['common', 'rare', 'mythic'], frame: ['rare', 'epic', 'legendary'], back: ['rare', 'epic'], table: ['rare', 'epic'] };
  const exclusive = ['Story · Coach Max\'s World Tour', 'Сюжет · Кругосветка тренера Макса'];
  const items = [{ id: 'deck:' + KEY, kind: 'deck', name: THEME.deck[0], ru: THEME.deck[1], price: 0, rarity: 'legendary', exclusive, story: true }];
  for (const kind of ['back', 'table', 'frame', 'banner', 'title'])
    THEME[kind].forEach((nm, i) => items.push({ id: kind + ':' + KEY + '-' + (i + 1), kind, name: nm[0], ru: nm[1], price: 0, rarity: RAR[kind][i], exclusive, story: true }));
  const I = (kind, n) => kind + ':' + KEY + (n ? '-' + n : '');

  /* ---------------------------------------------------------------- the chapters */
  // A setup: {game, bots, level, mode?, variant?} as in career-core.js. Every setup is one the Card Voyage already
  // uses or one its game page offers (dev/story-check.cjs starts each of them).
  const M = (game, bots, level, extra = {}) => ({ game, bots, level, ...extra });
  const SPEAKERS = { max: { name: 'Coach Max' }, crowe: { name: 'Silas Crowe', face: '🐦' }, ace: { name: 'Captain Ace', face: '🦜' } };
  // intro/outro: [speaker, line]. 'rival' is the chapter's rival. Lines are English keys for the language packs.
  const CHAPTERS = [
    {
      n: 1, city: 'Paris', flag: '🇫🇷', title: 'The invitation', sky: ['#5b6fb5', '#221a45'],
      rival: { name: 'Colette', face: '👩‍🎨', role: 'The painter of Montmartre' },
      intro: [
        ['max', 'A letter for me? "Come to the Grand Table in Monte Carlo. Bring twelve stamps. Silas Crowe."'],
        ['max', 'Silas Crowe, my oldest rival! Twelve stamps means twelve champions, all around the world.'],
        ['ace', 'You need a ship, Max? Take mine. I learned that on the Card Voyage. Fair winds!'],
        ['rival', 'Bonjour! I am Colette. In Paris we paint with eights. Beat me and my stamp is yours.'],
      ],
      tip: 'Save your eights. They change the suit when you are stuck.',
      lesson: M('eights', 1, 'casual'), rounds: [M('eights', 1, 'normal')], bestOf: 3,
      outro: [['rival', 'Magnifique! Here is the Paris stamp.'], ['max', 'One down, eleven to go. Next stop: Rio!']],
      coins: 100, rewards: [I('title', 1)],
    },
    {
      n: 2, city: 'Rio de Janeiro', flag: '🇧🇷', title: 'Carnival of colors', sky: ['#1f9a6b', '#0f2f3d'],
      rival: { name: 'Lucas', face: '🥁', role: 'The carnival drummer' },
      intro: [
        ['max', 'Rio! The whole city is dancing.'],
        ['rival', 'Welcome to the carnival, Coach! My band plays UNO all night long.'],
        ['max', 'A note in my pocket: "Too slow, Max. Crowe." He was here before me!'],
      ],
      tip: 'Play your action cards when the next player is close to winning.',
      lesson: M('uno', 1, 'casual', { mode: 'classic' }), rounds: [M('uno', 2, 'normal', { mode: 'classic' })], bestOf: 3,
      outro: [['rival', 'You\'ve got rhythm, Coach! The Rio stamp is yours.'], ['max', 'Crowe is ahead of me. To Cairo!']],
      coins: 110, rewards: [I('banner', 1)],
    },
    {
      n: 3, city: 'Cairo', flag: '🇪🇬', title: 'The riddle of the pyramids', sky: ['#d08a3c', '#3d2014'],
      rival: { name: 'Professor Amira', face: '👩🏽‍🏫', role: 'The puzzle keeper' },
      intro: [
        ['max', 'The pyramids! Professor Amira guards the Cairo stamp.'],
        ['rival', 'Every card tells a story, Coach. But is it true? Let us play Cheat.'],
      ],
      tip: 'Call Cheat when someone plays more cards of a rank than could be left.',
      lesson: M('cheat', 2, 'casual'), rounds: [M('cheat', 2, 'normal')], bestOf: 3,
      outro: [['rival', 'You read faces like old scrolls. The stamp is yours.'], ['max', 'Amira says Crowe lost to her last year. So he can be beaten!']],
      coins: 120, rewards: [I('back', 1)],
    },
    {
      n: 4, city: 'Moscow', flag: '🇷🇺', title: 'Tea with Babushka', sky: ['#8aa6c9', '#1d2944'],
      rival: { name: 'Babushka Vera', face: '👵', role: 'Max\'s first teacher' },
      intro: [
        ['max', 'Snow on Red Square, and hot tea in every café.'],
        ['rival', 'Sit, sit! Nobody leaves my kitchen without a game of Durak.'],
        ['max', 'Vera taught me Durak when I was small. This will be hard.'],
      ],
      tip: 'Keep your trumps for the end. They save you when the attack gets big.',
      lesson: M('durak', 1, 'casual', { variant: 'throw' }), rounds: [M('durak', 1, 'normal', { variant: 'throw' })], bestOf: 3,
      outro: [['rival', 'My little Max is all grown up! Here is your stamp.'], ['max', 'Thank you, Vera. Now, to Tokyo!']],
      coins: 130, rewards: [I('frame', 1)],
    },
    {
      n: 5, city: 'Tokyo', flag: '🇯🇵', title: 'Faster than light', sky: ['#d9467a', '#1c1035'],
      rival: { name: 'Kenji', face: '🧑🏻‍🎤', role: 'The fastest hands in Japan' },
      intro: [
        ['max', 'Tokyo never sleeps, and neither does Kenji.'],
        ['rival', 'I have the fastest hands in Japan. Blink and you lose!'],
      ],
      tip: 'Watch both piles at once. A card one higher or lower always fits.',
      lesson: M('speed', 1, 'casual'), rounds: [M('speed', 1, 'normal')], bestOf: 3,
      outro: [['rival', 'Whoa! Your hands are faster than the bullet train.'], ['max', 'Five stamps! Across the ocean to New York.']],
      coins: 140, rewards: [I('title', 2)],
    },
    {
      n: 6, city: 'New York', flag: '🇺🇸', title: 'Lights of Broadway', sky: ['#e0a63a', '#1b1830'],
      rival: { name: 'Bella', face: '💃', role: 'The star of Broadway' },
      intro: [
        ['max', 'Broadway! Bella sings every night and plays gin every morning.'],
        ['rival', 'Darling, the show must go on. Let\'s see if you can knock before I do.'],
        ['max', 'A note on the theater door: "Halfway there, Max. I am waiting. Crowe."'],
      ],
      tip: 'Knock early when your deadwood is low. Waiting gives your rival time.',
      lesson: M('gin', 1, 'casual'), rounds: [M('gin', 1, 'normal')], bestOf: 1,
      outro: [['rival', 'Bravo! Take a bow, and take the stamp.'], ['max', 'Six to go. London is calling!']],
      coins: 160, rewards: [I('banner', 2)],
    },
    {
      n: 7, city: 'London', flag: '🇬🇧', title: 'A very proper game', sky: ['#6f7f93', '#1b2130'],
      rival: { name: 'Lord Pembroke', face: '🤵', role: 'The gentleman of Hearts' },
      intro: [
        ['max', 'Rainy London. Lord Pembroke invited me for tea, and for Hearts.'],
        ['rival', 'Jolly good. Mind the Queen of Spades, old chap. She bites.'],
      ],
      tip: 'Get rid of your high spades early, so the Queen can\'t land on you.',
      lesson: M('hearts', 3, 'casual'), rounds: [M('hearts', 3, 'normal')], bestOf: 1,
      outro: [['rival', 'Splendid game! The London stamp is yours.'], ['max', 'To Mumbai, city of the stars!']],
      coins: 170, rewards: [I('table', 1)],
    },
    {
      n: 8, city: 'Mumbai', flag: '🇮🇳', title: 'Star of the show', sky: ['#e2734a', '#3a1230'],
      rival: { name: 'Priya', face: '👩🏽‍🎤', role: 'Movie star and rummy champion' },
      intro: [
        ['max', 'Mumbai! Priya is a movie star and a rummy champion.'],
        ['rival', 'Lights, camera, cards! In my films the hero always wins. Today the hero is me.'],
      ],
      tip: 'Watch what your rival takes from the discard pile. It shows what they collect.',
      lesson: M('rummy', 1, 'casual'), rounds: [M('rummy', 1, 'normal')], bestOf: 1,
      outro: [['rival', 'What a twist! You deserve the Mumbai stamp.'], ['max', 'Another note: "Sydney is mine. Crowe." Not if I get there first!']],
      coins: 180, rewards: [I('frame', 2)],
    },
    {
      n: 9, city: 'Sydney', flag: '🇦🇺', title: 'Riding the wave', sky: ['#2fa3c9', '#10304a'],
      rival: { name: 'Surfer Sam', face: '🏄', role: 'King of the beach' },
      intro: [
        ['max', 'Sydney! Sun, surf and Sam.'],
        ['rival', 'G\'day, Coach! At my beach the winner is President and the loser fetches ice cream.'],
      ],
      tip: 'Lead your low cards first. Save twos and aces to take control later.',
      lesson: M('president', 3, 'normal'), rounds: [M('president', 3, 'expert')], bestOf: 1,
      outro: [['rival', 'Mate, you\'re the President of the beach! Here\'s the stamp.'], ['max', 'Nine stamps. Next: Mexico City!']],
      coins: 200, rewards: [I('back', 2)],
    },
    {
      n: 10, city: 'Mexico City', flag: '🇲🇽', title: 'The masked champion', sky: ['#c4385a', '#2a1240'],
      rival: { name: 'El Gran Leo', face: '🦸🏽', role: 'The masked champion' },
      intro: [
        ['max', 'Mexico City! El Gran Leo has never lost with a partner.'],
        ['rival', 'Hola, Coach! Bid wisely, play as a team, and never take off the mask!'],
      ],
      tip: 'Count your sure tricks before you bid. Your partner trusts your bid.',
      lesson: M('spades', 3, 'normal'), rounds: [M('spades', 3, 'expert')], bestOf: 1,
      outro: [['rival', '¡Increíble! You are a true champion.'], ['max', 'Only two stamps left. To the far north!']],
      coins: 220, rewards: [I('title', 3)],
    },
    {
      n: 11, city: 'Reykjavik', flag: '🇮🇸', title: 'Northern lights', sky: ['#2fbf9a', '#0b1e33'],
      rival: { name: 'Ingrid', face: '👩🏼‍🦳', role: 'Sixty winters of cribbage' },
      intro: [
        ['max', 'Iceland. The northern lights dance over Ingrid\'s cabin.'],
        ['rival', 'I have played cribbage for sixty winters. Fifteen two, fifteen four, and you are out.'],
        ['max', 'Crowe\'s last note: "Monte Carlo. Midnight. Bring your stamps."'],
      ],
      tip: 'Keep fives and cards that add up to fifteen. They score the most.',
      lesson: M('cribbage', 1, 'normal'), rounds: [M('cribbage', 1, 'expert')], bestOf: 1,
      outro: [['rival', 'You count like a snowstorm, quick and quiet. Take my stamp.'], ['max', 'Eleven stamps. Monte Carlo, here I come!']],
      coins: 250, rewards: [I('banner', 3)],
    },
    {
      n: 12, city: 'Monte Carlo', flag: '🇲🇨', title: 'The Grand Table', sky: ['#c9a24a', '#160f24'],
      rival: { name: 'Silas Crowe', face: '🐦', role: 'Max\'s oldest rival' },
      intro: [
        ['crowe', 'Twelve cities, Max. I didn\'t think you would make it.'],
        ['max', 'I made friends in every one of them, Silas. They taught me well.'],
        ['crowe', 'Three games decide it: UNO, Durak and Crazy Eights. Win two and the Grand Table is yours.'],
      ],
      tip: 'Stay calm and play your own game. You learned from the best on this trip.',
      lesson: M('uno', 2, 'normal', { mode: 'classic' }),
      rounds: [M('uno', 3, 'expert', { mode: 'classic' }), M('durak', 1, 'expert', { variant: 'transfer' }), M('eights', 1, 'expert')], bestOf: 3,
      outro: [['crowe', 'Well played, Max. You really are the best coach in the world.'], ['max', 'Thanks, Silas. Next year you travel with me!']],
      coins: 500, rewards: [I('deck'), I('title', 4), I('frame', 3), I('table', 2)],
    },
  ];
  // A duel: three rounds of the same game, first to two wins (bestOf 3), or one match; the final has three games.
  for (const ch of CHAPTERS) {
    if (ch.rounds.length === 1 && ch.bestOf === 3) ch.rounds = [ch.rounds[0], ch.rounds[0], ch.rounds[0]];
    ch.need = Math.floor(ch.rounds.length / 2) + 1;
    ch.quote = (ch.intro.find((x) => x[0] === 'rival' || (ch.n === 12 && x[0] === 'crowe')) || ['', ''])[1];
  }
  const TOTAL = CHAPTERS.length;
  const byN = (n) => CHAPTERS.find((c) => c.n === Number(n)) || null;

  /* ---------------------------------------------------------------- weeks */
  // Chapter 1 opens in the week of Monday 21 December 2026; every later chapter on the Monday after, at midnight on
  // this device. A chapter missed stays open; chapters are played in order.
  const opensAt = (n) => new Date(2026, 11, 21 + 7 * (n - 1)).getTime();
  const now = () => { try { const t = E.now ? Number(E.now()) : NaN; return Number.isFinite(t) ? t : Date.now(); } catch (_) { return Date.now(); } };
  const released = (n, t = now()) => t >= opensAt(n);

  /* ---------------------------------------------------------------- the save slice */
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  function clean(c) {
    const out = { v: 1, les: [], won: {} };
    if (!isObj(c) || c.v !== 1) return out;
    if (Array.isArray(c.les)) out.les = [...new Set(c.les.filter((n) => Number.isInteger(n) && byN(n)))].sort((a, b) => a - b);
    if (isObj(c.won))
      for (const [k, x] of Object.entries(c.won))
        if (byN(k) && String(byN(k).n) === k && Array.isArray(x) && Number.isSafeInteger(x[0]) && x[0] >= 0) out.won[k] = [x[0], x[1] ? 1 : 0];
    return out;
  }
  const slice = (s) => clean(s && s.story);
  const read = () => slice(E.read());
  const isWon = (c, n) => !!c.won[n];
  const lessonDone = (c, n) => c.les.includes(Number(n));
  // A chapter is open once its Monday has come and the chapter before it is won.
  const open = (c, n, t) => !!byN(n) && released(n, t) && (Number(n) === 1 || isWon(c, Number(n) - 1));
  const duelOpen = (c, n, t) => open(c, n, t) && lessonDone(c, n);
  function summary(s) {
    const c = slice(s === undefined ? E.read() : s), t = now();
    const stamps = CHAPTERS.filter((ch) => isWon(c, ch.n)).length, gold = CHAPTERS.filter((ch) => c.won[ch.n] && c.won[ch.n][1]).length;
    const current = CHAPTERS.find((ch) => !isWon(c, ch.n) && open(c, ch.n, t)) || null;
    const nextRelease = CHAPTERS.find((ch) => !released(ch.n, t)) || null;
    const step = current ? (lessonDone(c, current.n) ? 'duel' : 'lesson') : null;
    return { stamps, gold, total: TOTAL, current: current ? current.n : null, step, done: stamps === TOTAL, nextRelease: nextRelease ? nextRelease.n : null, nextAt: nextRelease ? opensAt(nextRelease.n) : null, released: CHAPTERS.filter((ch) => released(ch.n, t)).length };
  }

  /* ---------------------------------------------------------------- the reward claim */
  function claim(s, op, api) {
    const ch = op && byN(op.ch);
    if (!ch || Number(op.ch) !== ch.n || !['lesson', 'duel'].includes(op.step)) return null;
    const c = slice(s);
    if (op.step === 'lesson') {
      if (!open(c, ch.n) || lessonDone(c, ch.n)) return null;
      c.les.push(ch.n);
      c.les.sort((a, b) => a - b);
      s.story = c;
      s.coins += LESSON_COINS;
      try { if (api && api.fire) api.fire(s, { kind: 'story', ch: ch.n, step: 'lesson', game: ch.lesson.game }); } catch (_) {}
      return { count: 1 };
    }
    if (!duelOpen(c, ch.n)) return null;
    const old = c.won[ch.n], gold = op.gold ? 1 : 0;
    if (old) {
      if (!gold || old[1]) return null;
      old[1] = 1;
      s.story = c;
      return { count: 1 };
    }
    c.won[ch.n] = [Math.floor(Date.now() / 1000), gold];
    s.story = c;
    s.coins += ch.coins;
    if (!Array.isArray(s.owned)) s.owned = [];
    for (const id of ch.rewards) if (!s.owned.includes(id)) s.owned.push(id);
    try { if (api && api.fire) api.fire(s, { kind: 'story', ch: ch.n, step: 'duel', game: ch.rounds[0].game }); } catch (_) {}
    return { count: 1 };
  }
  E.extend({ items, claims: { story: claim } });

  // The cloud merge (called by cloud-sync.js mergeEconomy with the base, this device's, the cloud's and the merged
  // save): a lesson or a chapter done on either device stays done, a gold stamp stays gold, and coins paid on both
  // devices since the last sync for the same lesson or chapter are taken back once (items are owned once anyway).
  function merge(b, l, r, m) {
    try {
      if (!l || !isObj(l.story)) return;
      const L = slice(l), B = slice(b), R = slice(m);
      const take = (n) => { if (Number.isSafeInteger(n) && n > 0) m.coins = Math.max(0, m.coins - n); };
      for (const n of L.les) {
        if (R.les.includes(n)) { if (!B.les.includes(n)) take(LESSON_COINS); } else R.les.push(n);
      }
      R.les.sort((a, b2) => a - b2);
      for (const [k, x] of Object.entries(L.won)) {
        const y = R.won[k];
        if (y) { if (!B.won[k]) take(byN(k).coins); R.won[k] = [Math.min(x[0], y[0]), x[1] || y[1] ? 1 : 0]; } else R.won[k] = x.slice();
      }
      m.story = R;
    } catch (_) {}
  }

  /* ---------------------------------------------------------------- duel rounds (device only) */
  function readJSON(k) {
    try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v && typeof v === 'object' ? v : null; } catch (_) { return null; }
  }
  function writeJSON(k, v) {
    try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (_) {}
  }
  // {'<chapter>': {r: ['w'|'l', …] this duel's rounds, lost: rounds lost in this chapter's duels so far (shown nowhere yet)}}
  function duel(n) {
    const all = readJSON(DUEL) || {}, d = all[n], ch = byN(n);
    const r = d && Array.isArray(d.r) ? d.r.filter((x) => x === 'w' || x === 'l').slice(0, ch ? ch.rounds.length : 3) : [];
    return { r, lost: d && Number.isSafeInteger(d.lost) && d.lost > 0 ? d.lost : 0, wins: r.filter((x) => x === 'w').length, losses: r.filter((x) => x === 'l').length };
  }
  function setDuel(n, d) {
    const all = readJSON(DUEL) || {};
    if (d) all[n] = { r: d.r, lost: d.lost }; else delete all[n];
    writeJSON(DUEL, all);
  }
  // The setup of the round to play now.
  const roundOf = (ch, d) => ch.rounds[Math.min(d.r.length, ch.rounds.length - 1)];

  /* ---------------------------------------------------------------- links and names */
  const lessonLink = (n) => { const ch = byN(n); return ch ? C.setupLink(ch.lesson, { story: ch.n + '-l' }) : 'story.html'; };
  const duelLink = (n) => { const ch = byN(n); return ch ? C.setupLink(roundOf(ch, duel(ch.n)), { story: ch.n + '-d' }) : 'story.html'; };
  const gameName = (st) => C.gameName(st);
  const setupText = (st) => C.setupText(st);
  const cityName = (ch) => T(ch.city);
  const speaker = (ch, who) => (who === 'rival' ? { name: ch.rival.name, face: ch.rival.face } : SPEAKERS[who] || SPEAKERS.max);

  /* ---------------------------------------------------------------- claiming */
  const pending = () => { const a = readJSON(PENDING); return Array.isArray(a) ? a.filter((x) => x && byN(x.ch) && ['lesson', 'duel'].includes(x.step)) : []; };
  async function submit(op) {
    op = { type: 'story', ch: op.ch, step: op.step, gold: !!op.gold };
    let r;
    try {
      r = window.CUCloud && window.CUCloud.claimReward ? await window.CUCloud.claimReward(op) : E.claimRewardLocal(op);
    } catch (e) {
      r = { ok: false, message: (e && e.message) || 'The reward could not be saved.' };
    }
    r = r || { ok: false };
    // Keep a step that could not be saved yet (account still connecting) and send it again later.
    const c = read(), list = pending().filter((x) => !(x.ch === op.ch && x.step === op.step));
    const kept = op.step === 'lesson' ? lessonDone(c, op.ch) : c.won[op.ch] && (c.won[op.ch][1] || !op.gold);
    if (!r.ok && !kept) list.push(op);
    writeJSON(PENDING, list.length ? list.slice(-12) : null);
    if (r.ok) window.dispatchEvent(new CustomEvent('cu-story-change', { detail: { ch: op.ch, step: op.step } }));
    return r;
  }
  async function retryPending() {
    const out = [];
    for (const op of pending()) out.push(await submit(op));
    return out;
  }

  /* ---------------------------------------------------------------- after a story match (game pages) */
  const here = (() => {
    try {
      const m = /^(\d{1,2})-([ld])$/.exec(new URLSearchParams(location.search).get('story') || '');
      return m && byN(m[1]) ? { n: Number(m[1]), step: m[2] === 'l' ? 'lesson' : 'duel' } : null;
    } catch (_) { return null; }
  })();
  function css() {
    if (document.getElementById('cuStoryCss')) return;
    const st = document.createElement('style');
    st.id = 'cuStoryCss';
    st.textContent = 'dialog.cu-story-pop[open]{position:fixed;left:50%;right:auto;bottom:auto;top:calc(env(safe-area-inset-top,0px) + 10px);margin:0;max-width:none;max-height:none;overflow:visible;transform:translateX(-50%);z-index:2147483640;width:min(440px,calc(100% - 20px));box-sizing:border-box;padding:14px 14px 12px;border-radius:18px;border:1px solid #e9a23b;background:linear-gradient(150deg,#3b1d4f,#170d2b);color:#fff6e6;box-shadow:0 12px 36px #000b;font:14px/1.4 system-ui,sans-serif;animation:cuStoryIn .35s ease-out}dialog.cu-story-pop.lost{border-color:#9b8fb0}dialog.cu-story-pop .row{display:flex;gap:12px;align-items:center;text-align:left}dialog.cu-story-pop .row>span:last-child{flex:1;min-width:0}dialog.cu-story-pop .face{flex:none;display:grid;place-items:center;width:48px;height:48px;border-radius:50%;font-size:26px;background:radial-gradient(circle at 35% 30%,#fff3da,#e9a23b 62%,#7a4a14);overflow:hidden}dialog.cu-story-pop .face img{width:100%;height:100%;object-fit:cover}dialog.cu-story-pop.lost .face{background:radial-gradient(circle at 35% 30%,#f3eefc,#a99bc4 62%,#4c3f66)}dialog.cu-story-pop strong{display:block;font-size:16px;color:#ffd98f}dialog.cu-story-pop.lost strong{color:#efe7fb}dialog.cu-story-pop small{display:block;opacity:.9}dialog.cu-story-pop .score{display:inline-block;margin:3px 0 2px;padding:2px 10px;border-radius:99px;background:#ffffff1c;font-weight:800;font-size:14px;letter-spacing:.02em}dialog.cu-story-pop .acts{display:flex;gap:8px;margin-top:11px}dialog.cu-story-pop .acts a,dialog.cu-story-pop .acts button{flex:1;min-height:42px;border-radius:12px;border:1px solid #ffffff38;background:#ffffff14;color:inherit;font:700 14px system-ui,sans-serif;display:grid;place-items:center;text-decoration:none;cursor:pointer;padding:0 8px;text-align:center}dialog.cu-story-pop .acts a.main{background:linear-gradient(180deg,#ffd27a,#e39a2f);color:#2a1503;border-color:#ffd27a}dialog.cu-story-pop .acts button{flex:0 0 46px}dialog.cu-story-pop::backdrop{background:#0006;backdrop-filter:none}@keyframes cuStoryIn{from{opacity:0;transform:translate(-50%,-14px)}}@media (prefers-reduced-motion:reduce){dialog.cu-story-pop{animation:none}}html[data-card-motion=reduced] dialog.cu-story-pop{animation:none}';
    document.head.append(st);
  }
  function pop(html, lost) {
    css();
    document.querySelectorAll('.cu-story-pop').forEach((e) => e.remove());
    // A modal <dialog> goes on top of the game's own end dialog, like the career's result card.
    const d = document.createElement('dialog');
    d.className = 'cu-story-pop' + (lost ? ' lost' : '');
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
  const maxFace = '<span class="face" aria-hidden="true"><img src="./coach-max.png" alt="" width="48" height="48"></span>';
  const face = (f) => `<span class="face" aria-hidden="true">${esc(f)}</span>`;
  function card(faceHtml, title, lines, main, mainHref, lost) {
    return pop(`<div class="row">${faceHtml}<span><strong>${esc(title)}</strong>${lines.join('')}</span></div><div class="acts"><a class="main" href="${esc(mainHref)}">${esc(main)}</a><a href="story.html#ch-${here.n}">${esc(T('World Tour'))}</a><button type="button" data-close aria-label="${esc(T('Close'))}">✕</button></div>`, lost);
  }
  const small = (t) => `<small>${esc(t)}</small>`;
  const scoreLine = (ch, d) => `<span class="score">${esc(T('You'))} ${d.wins} : ${d.losses} <span data-no-translate>${esc(ch.rival.name)}</span></span>`;
  function itemName(id) {
    const x = E.byId[id];
    return x ? T(x.name) : id;
  }
  async function onFinish(e) {
    if (!here) return;
    const ch = byN(here.n);
    const c0 = read();
    if (!open(c0, ch.n)) {
      if (C.setupFits(ch.lesson, e) || C.setupFits(roundOf(ch, duel(ch.n)), e)) card(maxFace, T('This chapter is not open yet'), [small(T('A new chapter opens every Monday.'))], T('World Tour') + ' ›', 'story.html');
      return;
    }
    if (here.step === 'duel' && !lessonDone(c0, ch.n)) {
      if (C.setupFits(roundOf(ch, duel(ch.n)), e)) card(maxFace, T('Max\'s lesson comes first'), [small(T(ch.tip))], T('Lesson') + ' ▶', lessonLink(ch.n));
      return;
    }
    if (here.step === 'lesson') {
      if (!C.setupFits(ch.lesson, e)) return;
      const c = read();
      if (lessonDone(c, ch.n)) {
        card(maxFace, T('Good practice!'), [small(T('Now duel {0}.').replace('{0}', ch.rival.name))], T('Duel') + ' ▶', duelLink(ch.n));
        return;
      }
      const r = await submit({ ch: ch.n, step: 'lesson' });
      const lines = r.ok ? [small(T('+{0} coins').replace('{0}', LESSON_COINS)), small(T('Now duel {0}.').replace('{0}', ch.rival.name))] : [small(T('Your progress is kept on this device and will be saved soon.'))];
      card(maxFace, T('Lesson done!'), lines, T('Duel') + ' ▶', r.ok ? duelLink(ch.n) : 'story.html#ch-' + ch.n);
      return;
    }
    // A duel round: it counts when the match has the setup of the round being played.
    let d = duel(ch.n);
    if (!C.setupFits(roundOf(ch, d), e)) return;
    if (e.r === 'd') {
      card(face(ch.rival.face), T('A draw'), [scoreLine(ch, d), small(T('Play this round again.'))], T('Play again') + ' ▶', duelLink(ch.n), true);
      return;
    }
    d.r.push(e.r);
    if (e.r === 'l') d.lost++;
    d = { ...d, wins: d.r.filter((x) => x === 'w').length, losses: d.r.filter((x) => x === 'l').length };
    const left = ch.rounds.length - d.r.length;
    if (d.wins < ch.need && d.wins + left >= ch.need) {
      setDuel(ch.n, d);
      const won = e.r === 'w', next = roundOf(ch, d);
      const lines = [scoreLine(ch, d), small(T('Wins needed: {0}').replace('{0}', ch.need - d.wins)), small(T('Next round') + ': ' + gameName(next))];
      card(won ? maxFace : face(ch.rival.face), T(won ? 'Round won!' : 'Round lost'), lines, T('Next round') + ' ▶', duelLink(ch.n), !won);
      return;
    }
    if (d.wins < ch.need) {
      // The rival won the duel: the next duel starts again from 0 : 0.
      setDuel(ch.n, { r: [], lost: d.lost });
      card(face(ch.rival.face), T('{0} wins the duel').replace('{0}', ch.rival.name), [scoreLine(ch, d), small(T('A new duel starts from 0 : 0. Max believes in you!'))], T('Rematch') + ' ▶', duelLink(ch.n), true);
      return;
    }
    // Duel won.
    const before = read(), first = !before.won[ch.n], gold = d.losses === 0;
    const r = await submit({ ch: ch.n, step: 'duel', gold });
    setDuel(ch.n, null);
    const after = read(), stamp = after.won[ch.n], isGold = !!(stamp && stamp[1]);
    const lines = [scoreLine(ch, d)];
    if (stamp) lines.push(small((isGold ? T('Gold stamp') : T('Passport stamp')) + ': ' + cityName(ch) + ' ' + ch.flag));
    if (first && r.ok) {
      lines.push(small(T('+{0} coins').replace('{0}', ch.coins)));
      for (const id of ch.rewards) lines.push(small(T('New reward') + ': ' + itemName(id)));
    } else if (!first && r.ok && gold) lines.push(small(T('Your stamp is gold now!')));
    else if (!r.ok && !stamp) lines.push(small(T('Your progress is kept on this device and will be saved soon.')));
    const title = ch.n === TOTAL && stamp ? T('World Tour complete!') : first ? T('Rival beaten!') : T('Rival beaten again!');
    card(maxFace, title, lines, T('Read the ending') + ' ›', 'story.html?ending=' + ch.n + '#ch-' + ch.n);
  }
  function hook() {
    const H = window.CUPlayHub;
    if (!H || typeof H.finish !== 'function' || H.finish.cuStory) return !!H;
    const orig = H.finish;
    const wrapped = function () {
      const e = orig.apply(this, arguments);
      if (e) setTimeout(() => onFinish(e).catch(() => {}), 0);
      return e;
    };
    wrapped.cuStory = true;
    // Keep the career's marker so career-core.js does not wrap twice.
    if (orig.cuCareer) wrapped.cuCareer = true;
    H.finish = wrapped;
    return true;
  }
  if (here) {
    if (!hook()) {
      document.addEventListener('DOMContentLoaded', hook);
      window.addEventListener('load', hook);
    }
  }
  if (pending().length) {
    const again = () => { if (pending().length) retryPending().catch(() => {}); };
    window.addEventListener('cu-cloud-status', () => setTimeout(again, 500));
    setTimeout(again, 3000);
  }

  window.CUStory = {
    KEY, CHAPTERS, TOTAL, items, THEME, SPEAKERS, LESSON_COINS,
    read, slice, clean, open, duelOpen, isWon, lessonDone, released, opensAt, summary, merge, byN,
    duel, setDuel, roundOf, lessonLink, duelLink, gameName, setupText, cityName, speaker,
    submit, retryPending, pending, here: () => here,
    seen: () => readJSON(SEEN) || {}, markSeen: (key) => { const s = readJSON(SEEN) || {}; s[key] = 1; writeJSON(SEEN, s); },
  };
})();

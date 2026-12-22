// Card Universe 7.0 — free season pass: seasons, XP, challenges, level rewards and the season art.
// Loaded on every page right after economy.js (after puzzle-core.js) so XP from matches, quests,
// logins and puzzles is added inside the same save write, and so every page can draw season items.
//
// Seasons (UTC): season 1 runs 2026-12-21 00:00 → 2027-03-01 00:00 ("ends 28 February"); after that
// every season is two calendar months (Mar–Apr = 2, May–Jun = 3, …). Seasons 1–6 have hand-made
// themes (THEMES); later seasons get a deterministic generated theme so the track is never empty.
//
// Save slice (inside cu-economy-v1, merged by cloud-sync.js mergeEconomy → mergePass):
//   pass: { v:1,
//     season:  <int>            current season of this save (0 = before season 1)
//     xp:      <int>            activity XP earned this season (matches, quests, logins, puzzles)
//     done:    [challengeId]    season challenges completed; their XP is added on top of xp (derived,
//                               so a challenge can never pay twice, even when two devices merge)
//     prog:    {challengeId: n | [dates|games]}   progress of open challenges
//     claimed: [levels]         level rewards already paid this season
//     day:     {id:'YYYY-MM-DD', m:<match XP today>, g:{war:n}}   daily soft cap bookkeeping
//     log:     [{k, g?, w?, x, t}]                last 12 XP gains (shown on the pass page)
//     past:    { <season>: { xp, done, claimed } } finished seasons (history + 7-day claim window) }
// Rolling into a new season moves {xp, done, claimed} of the old one into past (ensure()).
//
// Reward claim: CUCloud.claimReward({type:'pass', season, level}) or {type:'pass', season, all:true}
// (signed in), CUEconomy.claimRewardLocal(op) (guest). A level pays once (claimed list); only the
// current season pays, and a finished season's reached levels stay claimable for 7 days after it ends.
// Items go into `owned` forever (never removed when a season ends).
//
// XP and level curve. XP to reach level L: need(L) = 20 + 280·(L−1) + 3·(L−1)·(L−2) (need(1) = 20,
// need(10) = 2 756, need(25) = 8 396, need(50) = 20 796). Steps grow from 280 to 568 XP per level.
// Sources: finished match +25, win +15 more (War ×0.3 and only its first 5 matches a day count,
// Blackjack and 21 ×0.5); match XP is full up to 300 a day, then a quarter, never more than 450 a day.
// Daily reward +40, daily quest +30, weekly quest +120, daily puzzle +20/+30/+45/+60 by difficulty,
// season challenges +250…+600 each (8 per season, about 3 400 XP in total).
// A player who plays about 20 minutes a day (≈5 matches, half of them won, the daily reward, the 3
// daily quests, a weekly quest every other day, 1–2 puzzles) earns ≈390 XP a day plus ≈70 a day from
// challenges ≈ 460 XP/day → level 50 after ≈45 days (6½ weeks) of a ~60-day season.
(() => {
  'use strict';
  const E = window.CUEconomy;
  if (!E || !E.extend) return;

  /* ---------------------------------------------------------------- time and seasons */
  const DAY = 86400000, MAX = 50, GRACE = 7 * DAY, ACC_BASE = 40;
  const S1 = Date.UTC(2026, 11, 21), S2 = Date.UTC(2027, 2, 1);
  // Server-corrected clock on every page (CUEconomy.now, see economy.js); pass.js may also hand one over.
  let clock = () => (E.now ? E.now() : Date.now());
  const now = () => { const t = Number(clock()); return Number.isFinite(t) ? t : Date.now(); };
  function seasonAt(t) {
    if (t < S1) return 0;
    if (t < S2) return 1;
    const d = new Date(t);
    return 2 + Math.floor(((d.getUTCFullYear() - 2027) * 12 + d.getUTCMonth() - 2) / 2);
  }
  const startOf = (n) => (n <= 1 ? S1 : Date.UTC(2027, 2 + 2 * (n - 2), 1));
  const endOf = (n) => startOf(n + 1);
  const dayId = (t) => new Date(t).toISOString().slice(0, 10);

  /* ---------------------------------------------------------------- level curve and XP */
  const need = (L) => (L <= 0 ? 0 : 20 + 280 * (L - 1) + 3 * (L - 1) * (L - 2));
  function levelOf(xp) { let L = 0; while (L < MAX && xp >= need(L + 1)) L++; return L; }
  const XP = {
    finish: 25, win: 15, login: 40, questDay: 30, questWeek: 120,
    puzzle: { beginner: 20, intermediate: 30, advanced: 45, expert: 60 },
    soft: 300, hard: 450, weight: { war: 0.3, blackjack: 0.5, ochko: 0.5 }, perDay: { war: 5 },
  };

  /* ---------------------------------------------------------------- themes */
  // c: bg/bg2 backgrounds, main theme colour, soft light tint, acc metal accent, hot second accent,
  // red/ink suit colours, paper card paper.
  const C = (bg, bg2, main, soft, acc, hot, red, ink, paper) => ({ bg, bg2, main, soft, acc, hot, red, ink, paper });
  const N = (en, ru) => [en, ru];
  const THEMES = [
    null,
    { key: 'winter', motif: 'snowflake', name: N('Winter Crown', 'Зимняя корона'),
      tag: N('Ice, starlight and a crown for the bold.', 'Лёд, звёздный свет и корона для смелых.'),
      c: C('#0a1830', '#16406a', '#6cc8f5', '#dff4ff', '#f2d27c', '#b9a2ff', '#cf3d5b', '#152a46', '#f4f9ff'),
      deck: N('Frost Court', 'Ледяной двор'), back: [N('Glacier Lace', 'Ледяное кружево'), N('Aurora Veil', 'Вуаль сияния')],
      table: [N('Frozen Lake', 'Замёрзшее озеро'), N('Polar Night', 'Полярная ночь')],
      acc: [N('Frost Circlet', 'Морозный обруч'), N('Ice Crown', 'Ледяная корона')],
      frame: [N('Hoarfrost', 'Иней'), N('Crystal Halo', 'Кристальный ореол'), N('Winter Throne', 'Зимний трон')],
      banner: [N('First Snow', 'Первый снег'), N('Northern Lights', 'Северное сияние'), N('Crown of Winter', 'Венец зимы')],
      title: [N('Snow Wanderer', 'Снежный странник'), N('Frost Tactician', 'Ледяной тактик'), N('Blizzard Master', 'Повелитель метели'), N('Winter Monarch', 'Зимний монарх')],
      ch: [['win', 15, 500, 'durak'], ['puzzle', 20, 500], ['days', 25, 600], ['games', 6, 300], ['quest', 30, 400], ['win', 10, 400, 'uno'], ['login', 20, 300], ['hard', 5, 400]] },
    { key: 'blossom', motif: 'petal', name: N('Blossom Court', 'Цветущий двор'),
      tag: N('Petals, lanterns and the first warm wind.', 'Лепестки, фонарики и первый тёплый ветер.'),
      c: C('#24112b', '#4a2448', '#f28dbb', '#ffe6f0', '#f0cf8a', '#8fdcb0', '#c42b5c', '#2c1a33', '#fff7f9'),
      deck: N('Sakura Court', 'Двор сакуры'), back: [N('Petal Rain', 'Дождь лепестков'), N('Jade Garden', 'Нефритовый сад')],
      table: [N('Spring Meadow', 'Весенний луг'), N('Moonlit Pond', 'Лунный пруд')],
      acc: [N('Blossom Circlet', 'Цветочный обруч'), N('Flower Crown', 'Венок из цветов')],
      frame: [N('Budding Vine', 'Молодая лоза'), N('Sakura Ring', 'Кольцо сакуры'), N('Court of Petals', 'Лепестковый двор')],
      banner: [N('Morning Petals', 'Утренние лепестки'), N('Lantern Garden', 'Сад фонариков'), N('Eternal Bloom', 'Вечное цветение')],
      title: [N('Spring Sprout', 'Весенний росток'), N('Petal Dancer', 'Танцующий лепесток'), N('Garden Keeper', 'Хранитель сада'), N('Blossom Sovereign', 'Властелин цветения')],
      ch: [['win', 12, 400, 'eights'], ['win', 40, 500], ['puzzle', 20, 500], ['days', 25, 600], ['games', 7, 350], ['weekly', 6, 400], ['play', 12, 350, 'solitaire'], ['hard', 6, 400]] },
    { key: 'tides', motif: 'wave', name: N('Coral Tides', 'Коралловые приливы'),
      tag: N('Sea glass, pearls and the pull of the tide.', 'Морское стекло, жемчуг и сила прилива.'),
      c: C('#041f2a', '#0b5160', '#33cfc1', '#d8fbf6', '#f6d58f', '#ff8467', '#e0434d', '#0d2d3a', '#f5fdfb'),
      deck: N('Tidecaller', 'Зов прилива'), back: [N('Sea Glass', 'Морское стекло'), N('Pearl Current', 'Жемчужное течение')],
      table: [N('Lagoon', 'Лагуна'), N('Deep Reef', 'Глубокий риф')],
      acc: [N('Pearl Circlet', 'Жемчужный обруч'), N('Coral Tiara', 'Коралловая тиара')],
      frame: [N('Driftwood', 'Морская коряга'), N('Coral Ring', 'Коралловое кольцо'), N('Tidal Crown', 'Корона прилива')],
      banner: [N('Shoreline', 'Берег'), N('Coral Reef', 'Коралловый риф'), N('Leviathan Deep', 'Бездна левиафана')],
      title: [N('Beachcomber', 'Собиратель ракушек'), N('Wave Rider', 'Покоритель волн'), N('Reef Guardian', 'Страж рифа'), N('Lord of Tides', 'Повелитель приливов')],
      ch: [['win', 10, 400, 'fish'], ['play', 12, 400, 'rummy'], ['puzzle', 20, 500], ['days', 25, 600], ['games', 6, 300], ['quest', 30, 400], ['login', 20, 300], ['hard', 6, 400]] },
    { key: 'solar', motif: 'sun', name: N('Solar Flare', 'Солнечная вспышка'),
      tag: N('Golden dunes, burning skies and bold plays.', 'Золотые дюны, пылающее небо и смелые ходы.'),
      c: C('#250c07', '#5a200d', '#ffad33', '#fff0cf', '#ffd677', '#ff5733', '#cc2a24', '#3a1a0e', '#fffaf0'),
      deck: N('Sunforged', 'Солнечная ковка'), back: [N('Desert Mirage', 'Мираж пустыни'), N('Solar Wind', 'Солнечный ветер')],
      table: [N('Golden Dunes', 'Золотые дюны'), N('Ember Sands', 'Тлеющие пески')],
      acc: [N('Sunstone Circlet', 'Обруч солнечного камня'), N('Solar Crown', 'Солнечная корона')],
      frame: [N('Sunburst', 'Солнечный луч'), N('Flare Ring', 'Кольцо вспышки'), N('Corona', 'Корона солнца')],
      banner: [N('High Noon', 'Полдень'), N('Mirage', 'Мираж'), N('Heart of the Sun', 'Сердце солнца')],
      title: [N('Sun Chaser', 'Охотник за солнцем'), N('Heat Wave', 'Знойная волна'), N('Flame Tactician', 'Огненный тактик'), N('Solar Sovereign', 'Солнечный властелин')],
      ch: [['win', 10, 400, 'president'], ['win', 45, 500], ['puzzle', 22, 500], ['days', 26, 600], ['games', 8, 350], ['weekly', 6, 400], ['play', 12, 350, 'solitaire'], ['hard', 7, 400]] },
    { key: 'harvest', motif: 'leaf', name: N('Harvest Moon', 'Урожайная луна'),
      tag: N('Amber leaves, lantern nights and a moon to win by.', 'Янтарные листья, ночи с фонарями и луна для побед.'),
      c: C('#1a1024', '#3d2135', '#e88a3c', '#fbe6c8', '#eac46a', '#a77be0', '#b5372b', '#2d1d24', '#fffaf2'),
      deck: N('Moonlit Harvest', 'Лунный урожай'), back: [N('Maple Weave', 'Кленовое плетение'), N('Twilight Orchard', 'Сумеречный сад')],
      table: [N('Autumn Oak', 'Осенний дуб'), N('Plum Velvet', 'Сливовый бархат')],
      acc: [N('Maple Circlet', 'Кленовый обруч'), N('Harvest Crown', 'Корона урожая')],
      frame: [N('Falling Leaves', 'Листопад'), N('Amber Wreath', 'Янтарный венок'), N('Moon Throne', 'Лунный трон')],
      banner: [N('Golden Fields', 'Золотые поля'), N('Lantern Night', 'Ночь фонарей'), N('Blood Moon', 'Кровавая луна')],
      title: [N('Leaf Gatherer', 'Собиратель листьев'), N('Orchard Keeper', 'Хозяин сада'), N('Moon Watcher', 'Лунный дозорный'), N('Harvest Lord', 'Властелин урожая')],
      ch: [['win', 10, 400, 'nine'], ['win', 18, 500, 'durak'], ['puzzle', 22, 500], ['days', 26, 600], ['games', 7, 350], ['quest', 32, 400], ['login', 22, 300], ['hard', 7, 400]] },
    { key: 'gala', motif: 'star', name: N('Starfall Gala', 'Звездопадный бал'),
      tag: N('Midnight velvet, golden stars and the grand finale.', 'Полночный бархат, золотые звёзды и большой финал.'),
      c: C('#080a22', '#221a52', '#a99bff', '#ece8ff', '#ffd56b', '#ff7ac8', '#d63e6c', '#1a1838', '#f8f7ff'),
      deck: N('Midnight Gala', 'Полночный бал'), back: [N('Constellation', 'Созвездие'), N('Gilded Night', 'Позолоченная ночь')],
      table: [N('Midnight Velvet', 'Полночный бархат'), N('Starlit Marble', 'Звёздный мрамор')],
      acc: [N('Star Circlet', 'Звёздный обруч'), N('Gala Tiara', 'Бальная тиара')],
      frame: [N('Starlight', 'Звёздный свет'), N('Comet Ring', 'Кольцо кометы'), N('Celestial Crown', 'Небесная корона')],
      banner: [N('Night Sky', 'Ночное небо'), N('Starfall', 'Звездопад'), N('Galaxy Ballroom', 'Галактический бал')],
      title: [N('Stargazer', 'Звездочёт'), N('Night Owl', 'Ночная сова'), N('Comet Chaser', 'Охотник за кометами'), N('Star Sovereign', 'Звёздный властелин')],
      ch: [['win', 8, 400, 'spades'], ['win', 15, 500, 'uno'], ['puzzle', 24, 500], ['days', 28, 600], ['games', 8, 350], ['weekly', 7, 400], ['play', 10, 350, 'cheat'], ['hard', 8, 400]] },
  ];
  // Seasons after the hand-made ones: names, palettes, motifs and titles come from fixed pools,
  // chosen by the season number, so every device generates the same season.
  const GEN_PALETTES = [
    C('#06201a', '#0f4a3a', '#3ddc97', '#dcfff0', '#f2d27c', '#7fd3ff', '#d23c4e', '#123128', '#f5fffa'),
    C('#1c0608', '#4a0f17', '#ff4d5e', '#ffe0e3', '#f5c86a', '#ffb347', '#c8202e', '#2a1013', '#fff8f8'),
    C('#060f2a', '#12286a', '#4f8dff', '#e0ebff', '#f0d283', '#7ff0ff', '#d23c5c', '#121e40', '#f6f9ff'),
    C('#1e1404', '#4d340b', '#ffc93c', '#fff3cc', '#ffe08a', '#ff8a3d', '#c8322a', '#2e2210', '#fffbef'),
    C('#140828', '#3a1663', '#b06bff', '#f1e3ff', '#f2cf7a', '#ff6fd8', '#d1345e', '#24133d', '#fbf7ff'),
    C('#08090c', '#22252e', '#9aa6b8', '#eef1f6', '#e6c47a', '#7cc7ff', '#cf3a4a', '#16181e', '#f7f8fa'),
    C('#04201c', '#0d4a43', '#4fd1b5', '#dcfff7', '#f0d58a', '#b4f05a', '#d6404e', '#0f2e2a', '#f4fffc'),
    C('#221004', '#5a2e08', '#ff9a3c', '#ffe9cf', '#ffd27a', '#ff5f8f', '#c73526', '#33200e', '#fffaf2'),
    C('#22091a', '#561a3e', '#ff7eb6', '#ffe3f0', '#f3cf86', '#b18cff', '#cc2d5a', '#2e1224', '#fff7fb'),
  ];
  // [name, palette, motif]: twelve generated seasons, then the cycle repeats with new item ids.
  const GEN = [[N('Emerald Tide', 'Изумрудный прилив'), 0, 'wave'], [N('Crimson Eclipse', 'Багровое затмение'), 1, 'flame'], [N('Sapphire Dream', 'Сапфировый сон'), 2, 'star'], [N('Golden Dawn', 'Золотой рассвет'), 3, 'sun'], [N('Violet Storm', 'Фиолетовая буря'), 4, 'diamond'], [N('Obsidian Night', 'Обсидиановая ночь'), 5, 'star'], [N('Jade Mountain', 'Нефритовая гора'), 6, 'leaf'], [N('Amber Sky', 'Янтарное небо'), 7, 'sun'], [N('Ruby Comet', 'Рубиновая комета'), 1, 'star'], [N('Silver Mist', 'Серебряный туман'), 5, 'snowflake'], [N('Cobalt Wave', 'Кобальтовая волна'), 2, 'wave'], [N('Rose Nebula', 'Розовая туманность'), 8, 'petal']];
  const GEN_TITLES = [N('Card Sage', 'Карточный мудрец'), N('Table Legend', 'Легенда стола'), N('Lucky Star', 'Счастливая звезда'), N('Grand Strategist', 'Великий стратег'), N('Trick Master', 'Мастер взяток'), N('Deck Whisperer', 'Заклинатель колоды'), N('Ace Hunter', 'Охотник за тузами'), N('Bold Bluffer', 'Смелый блефующий'), N('Quiet Genius', 'Тихий гений'), N('Night Dealer', 'Ночной сдающий'), N('Silver Tongue', 'Серебряный язык'), N('Iron Nerves', 'Стальные нервы'), N('Golden Touch', 'Золотое касание'), N('Wild Card', 'Джокер'), N('Comeback Kid', 'Мастер камбэков'), N('Steady Hand', 'Твёрдая рука'), N('Sharp Eye', 'Зоркий глаз'), N('Fearless', 'Бесстрашный'), N('Mastermind', 'Вдохновитель'), N('Trailblazer', 'Первопроходец'), N('Champion of Seasons', 'Чемпион сезонов'), N('Card Virtuoso', 'Виртуоз карт'), N('Shuffle Star', 'Звезда тасовки'), N('Table Ruler', 'Владыка стола')];
  const GEN_GAMES = ['durak', 'uno', 'eights', 'fish', 'hearts', 'spades', 'president', 'rummy', 'nine', 'cheat'];
  const GEN_LABEL = {
    deck: N('Cards', 'Карты'), back: [N('Card back I', 'Рубашка I'), N('Card back II', 'Рубашка II')], table: [N('Table I', 'Стол I'), N('Table II', 'Стол II')],
    acc: [N('Circlet', 'Обруч'), N('Crown', 'Корона')], frame: [N('Frame I', 'Рамка I'), N('Frame II', 'Рамка II'), N('Frame III', 'Рамка III')],
    banner: [N('Banner I', 'Баннер I'), N('Banner II', 'Баннер II'), N('Banner III', 'Баннер III')],
  };
  const themeCache = new Map();
  // Collections from mystery boxes and card packs (boxes-core.js) use the same art, keyed 'x<k>' instead of a
  // season number: defineTheme('x1', {...}) adds one; their item ids are deck:x1, back:x1-1, table:x1-2, frame:x1-3,
  // banner:x1-1, title:x1-4 and avatar accessories from COLL_ACC (900+).
  const COLL_ACC = 900, collections = new Map();
  const isColl = (n) => typeof n === 'string' && collections.has(n);
  // A numeric seed for the art's random details (a season's number, or a collection's seed).
  const seedOf = (n) => (isColl(n) ? collections.get(n).seed : n);
  // 's12' → 12 (a season), 'x3' → 'x3' (a collection), anything else → null.
  const keyOf = (k) => { const m = /^(?:s(\d{1,4})|(x\d{1,3}))$/.exec(String(k || '')); return m ? (m[1] ? +m[1] : m[2]) : null; };
  function defineTheme(key, t) {
    if (!/^x\d{1,3}$/.test(key) || collections.has(key)) return;
    const x = { ...t, key, n: key, seed: 5000 + 37 * +key.slice(1), ch: [] };
    collections.set(key, x); registered.add(key);
  }
  function theme(n) {
    if (isColl(n)) return collections.get(n);
    n = Math.max(1, Math.floor(Number(n) || 1));
    if (themeCache.has(n)) return themeCache.get(n);
    let t;
    if (THEMES[n]) t = { ...THEMES[n], n };
    else {
      const [name, pal, mot] = GEN[(n - 7) % GEN.length], both = (l) => [name[0] + ' · ' + l[0], name[1] + ' · ' + l[1]];
      const g1 = GEN_GAMES[(n * 3) % GEN_GAMES.length], g2 = GEN_GAMES[(n * 7 + 4) % GEN_GAMES.length] === g1 ? GEN_GAMES[(n * 7 + 5) % GEN_GAMES.length] : GEN_GAMES[(n * 7 + 4) % GEN_GAMES.length];
      t = { n, key: 'gen' + n, motif: mot, name, generated: true,
        tag: N('A brand-new season of free rewards.', 'Новый сезон бесплатных наград.'),
        c: GEN_PALETTES[pal],
        deck: both(GEN_LABEL.deck), back: GEN_LABEL.back.map(both), table: GEN_LABEL.table.map(both), acc: GEN_LABEL.acc.map(both),
        frame: GEN_LABEL.frame.map(both), banner: GEN_LABEL.banner.map(both),
        title: [0, 1, 2, 3].map((i) => GEN_TITLES[(n * 7 + i * 5) % GEN_TITLES.length]),
        ch: [['win', 10 + (n % 3) * 2, 400, g1], ['win', 40 + (n % 2) * 5, 500], ['puzzle', 20 + (n % 3) * 2, 500], ['days', 25 + (n % 4), 600], ['games', 6 + (n % 3), 350], [n % 2 ? 'weekly' : 'quest', n % 2 ? 6 : 30, 400], ['play', 12, 350, g2], ['hard', 5 + (n % 3), 400]] };
    }
    t.ch = t.ch.map((x, i) => (Array.isArray(x) ? { id: 'c' + (i + 1), kind: x[0], target: x[1], xp: x[2], game: x[3] || null } : x));
    themeCache.set(n, t);
    return t;
  }

  /* ---------------------------------------------------------------- rewards and catalog items */
  // level → [slot, index]; every other level pays coins. Milestones every 10 levels pay extra coins.
  const SLOTS = { 1: [['title', 0]], 3: [['banner', 0]], 5: [['frame', 0]], 7: [['back', 0]], 10: [['acc', 0]], 12: [['title', 1]], 14: [['banner', 1]], 17: [['table', 0]], 20: [['frame', 1]], 23: [['back', 1]], 25: [['title', 2]], 28: [['table', 1]], 30: [['acc', 1]], 40: [['frame', 2]], 45: [['banner', 2]], 50: [['deck', 0], ['title', 3]] };
  const RARITY = { title: ['common', 'rare', 'epic', 'mythic'], banner: ['common', 'rare', 'mythic'], frame: ['rare', 'epic', 'legendary'], back: ['rare', 'epic'], table: ['rare', 'epic'], acc: ['epic', 'legendary'], deck: ['legendary'] };
  // 7.3: the tiers, their colours and labels live in rarity.js (window.CURarity); RARITY above only picks each slot's tier.
  const RARITIES = (window.CURarity && window.CURarity.TIERS) || E.RARITIES || ['common', 'rare', 'epic', 'legendary', 'mythic'];
  const MILESTONE = { 10: 250, 20: 350, 30: 450, 40: 600, 50: 1000 };
  const KIND = { title: 'title', banner: 'banner', frame: 'frame', back: 'back', table: 'table', acc: 'part', deck: 'deck' };
  function itemId(n, slot, i) {
    return slot === 'deck' ? 'deck:s' + n : slot === 'acc' ? 'part:accessory:' + (ACC_BASE + 2 * (n - 1) + i) : slot + ':s' + n + '-' + (i + 1);
  }
  function makeItem(n, slot, i, level) {
    const t = theme(n), nm = slot === 'deck' ? t.deck : t[slot][i], id = itemId(n, slot, i);
    const x = { id, kind: KIND[slot], name: nm[0], ru: nm[1], price: 0, exclusive: ['Season pass · ' + t.name[0], 'Сезонный пропуск · ' + t.name[1]], rarity: RARITY[slot][i], season: n, level, slot };
    if (slot === 'acc') { x.part = 'accessory'; x.index = ACC_BASE + 2 * (n - 1) + i; }
    return x;
  }
  const rewardCache = new Map();
  function rewards(n) {
    if (rewardCache.has(n)) return rewardCache.get(n);
    const list = [null];
    for (let L = 1; L <= MAX; L++) {
      const slots = SLOTS[L] || [], items = slots.map(([slot, i]) => makeItem(n, slot, i, L));
      const coins = (MILESTONE[L] || 0) + (slots.length ? 0 : 50 + 10 * Math.floor(L / 5));
      list.push({ level: L, coins, items, milestone: !!MILESTONE[L] });
    }
    rewardCache.set(n, list);
    return list;
  }
  const registered = new Set();
  function register(n) {
    if (!(n >= 1) || registered.has(n)) return;
    registered.add(n);
    const items = rewards(n).flatMap((r) => (r ? r.items : []));
    const acc = E.parts.accessory;
    while (acc.length < ACC_BASE) acc.push('');
    for (const x of items) if (x.part === 'accessory') { while (acc.length <= x.index) acc.push(''); acc[x.index] = x.name; }
    E.extend({ items });
  }
  function seasonOfId(id) {
    let m = /^(?:deck|back|table|frame|banner|title):s(\d{1,4})(?:-\d)?$/.exec(id);
    if (m) return +m[1];
    m = /^part:accessory:(\d+)$/.exec(id);
    return m && +m[1] >= ACC_BASE && +m[1] < COLL_ACC ? 1 + Math.floor((+m[1] - ACC_BASE) / 2) : 0;
  }
  function registerFor(s) {
    const top = Math.max(6, seasonAt(now()) + 1);
    for (let n = 1; n <= top; n++) register(n);
    for (const id of s && Array.isArray(s.owned) ? s.owned : []) { const n = seasonOfId(String(id)); if (n > 0 && n < 1000) register(n); }
    const q = s && s.pass;
    if (q && q.v === 1 && Number.isSafeInteger(q.season) && q.season < 1000) for (let n = 1; n <= q.season; n++) register(n);
  }

  /* ---------------------------------------------------------------- the save slice */
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const num = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : 0);
  const levels = (a) => [...new Set((Array.isArray(a) ? a : []).filter((x) => Number.isSafeInteger(x) && x >= 1 && x <= MAX))].sort((x, y) => x - y);
  const words = (a, cap = 80) => [...new Set((Array.isArray(a) ? a : []).filter((x) => typeof x === 'string' && x.length <= 24))].slice(-cap);
  const fresh = (season, past = {}) => ({ v: 1, season, xp: 0, done: [], prog: {}, claimed: [], day: null, log: [], past });
  function clean(q) {
    if (!isObj(q) || q.v !== 1 || !Number.isSafeInteger(q.season) || q.season < 0) return null;
    q.xp = num(q.xp); q.claimed = levels(q.claimed); q.done = words(q.done, 32);
    const prog = {};
    for (const [k, v] of Object.entries(isObj(q.prog) ? q.prog : {})) if (/^c\d{1,2}$/.test(k)) prog[k] = Array.isArray(v) ? words(v, 70) : num(v);
    q.prog = prog;
    if (isObj(q.day) && /^\d{4}-\d{2}-\d{2}$/.test(q.day.id)) {
      const g = {};
      for (const [k, v] of Object.entries(isObj(q.day.g) ? q.day.g : {})) if (/^[a-z0-9-]{1,16}$/.test(k)) g[k] = num(v);
      q.day = { id: q.day.id, m: num(q.day.m), g };
    } else q.day = null;
    q.log = (Array.isArray(q.log) ? q.log : []).filter((e) => isObj(e) && typeof e.k === 'string' && Number.isSafeInteger(e.x) && Number.isSafeInteger(e.t)).slice(-12);
    const past = {};
    for (const [k, v] of Object.entries(isObj(q.past) ? q.past : {}))
      if (/^\d{1,4}$/.test(k) && +k > 0 && +k !== q.season && isObj(v)) past[k] = { xp: num(v.xp), done: words(v.done, 32), claimed: levels(v.claimed) };
    const keep = Object.keys(past).map(Number).sort((a, b) => b - a).slice(0, 24);
    q.past = Object.fromEntries(keep.sort((a, b) => a - b).map((k) => [k, past[k]]));
    return q;
  }
  // A save never holds a season later than the clock allows. A device whose clock ran ahead may have moved it
  // into a later season (and synced that to the cloud); fold() puts every such season back into the current
  // one: its XP (with the XP of its finished challenges) is added, its claimed levels stay claimed (they were
  // paid) and its items stay owned. A clock up to an hour ahead is tolerated at a season boundary.
  const SKEW = 3600000;
  const capOf = (t) => Math.max(1, seasonAt(t), seasonAt(t + SKEW));
  function fold(q, t) {
    const n = Math.max(1, seasonAt(t)), into = isObj(q.past[n]) ? q.past[n] : { xp: 0, done: [], claimed: [] };
    let xp = num(into.xp);
    const claimed = new Set(levels(into.claimed));
    const later = [[q.season, q], ...Object.entries(q.past).map(([k, e]) => [+k, e])].filter(([k]) => k > n);
    for (const [k, e] of later) { xp += totalOf(k, e); for (const L of levels(e.claimed)) claimed.add(L); }
    const past = Object.fromEntries(Object.entries(q.past).filter(([k]) => +k < n));
    const out = clean({ ...fresh(n, past), xp: Math.min(xp, Number.MAX_SAFE_INTEGER), done: words(into.done, 32), claimed: [...claimed], day: q.day, log: q.log });
    return out;
  }
  // For the cloud merge (cloud-sync.js mergePass): the slice with any season later than the clock folded back.
  function foldSlice(q, t = now()) {
    if (!isObj(q) || !Number.isSafeInteger(q.season) || q.season <= capOf(t)) return q;
    const c = clean(JSON.parse(JSON.stringify(q)));
    return c ? fold(c, t) : q;
  }
  // Make s.pass valid and current: a new season moves the old one into past.
  function ensure(s, t = now()) {
    const n = seasonAt(t);
    let q = clean(s.pass);
    if (!q) q = fresh(n);
    else if (q.season > capOf(t)) q = fold(q, t);
    else if (n > q.season) {
      const past = { ...q.past };
      if (q.season > 0 && (q.xp || q.done.length || q.claimed.length)) past[q.season] = { xp: q.xp, done: q.done, claimed: q.claimed };
      q = clean(fresh(n, past));
    }
    s.pass = q;
    return q;
  }
  function bonus(n, done) { const t = theme(n); let x = 0; for (const id of done || []) { const c = t.ch.find((c) => c.id === id); if (c) x += c.xp; } return x; }
  const totalOf = (n, e) => num(e && e.xp) + bonus(n, e && e.done);
  function value(q, c) { const v = q.prog[c.id]; return q.done.includes(c.id) ? c.target : Array.isArray(v) ? v.length : num(v); }

  function matchXp(q, ev, today) {
    const g = String(ev.game || '');
    let x = Math.round((XP.finish + (ev.won ? XP.win : 0)) * (XP.weight[g] ?? 1));
    if (!q.day || q.day.id !== today) q.day = { id: today, m: 0, g: {} };
    if (XP.perDay[g] !== undefined) { const c = num(q.day.g[g]); q.day.g[g] = c + 1; if (c >= XP.perDay[g]) x = 0; }
    if (q.day.m >= XP.soft) x = Math.round(x / 4);
    x = Math.max(0, Math.min(x, XP.hard - q.day.m));
    q.day.m += x;
    return x;
  }
  function advance(q, ev) {
    const t = theme(q.season), done = [];
    for (const c of t.ch) {
      if (q.done.includes(c.id)) continue;
      let step = 0, item = null;
      if (ev.kind === 'match') {
        if (c.kind === 'win' && ev.won && (!c.game || c.game === ev.game)) step = 1;
        else if (c.kind === 'play' && (!c.game || c.game === ev.game)) step = 1;
        else if (c.kind === 'days') item = ev.date;
        else if (c.kind === 'games') item = String(ev.game || '');
      } else if (ev.kind === 'puzzle') {
        if (c.kind === 'puzzle') step = 1;
        else if (c.kind === 'hard' && (ev.level === 'advanced' || ev.level === 'expert')) step = 1;
      } else if (ev.kind === 'quest') {
        if (c.kind === (ev.period === 'week' ? 'weekly' : 'quest')) step = 1;
      } else if (ev.kind === 'login' && c.kind === 'login') step = 1;
      if (item) { const a = Array.isArray(q.prog[c.id]) ? q.prog[c.id] : []; if (!a.includes(item)) q.prog[c.id] = [...a, item].slice(-70); }
      else if (step) q.prog[c.id] = num(q.prog[c.id]) + step;
      else continue;
      if (value(q, c) >= c.target) { q.done.push(c.id); delete q.prog[c.id]; done.push(c); }
    }
    return done;
  }
  // Runs inside the save write of every match / quest claim / login claim / puzzle claim.
  function hook(s, ev) {
    if (!ev || !['match', 'quest', 'login', 'puzzle'].includes(ev.kind)) return null;
    const t = now();
    if (!seasonAt(t)) { if (isObj(s.pass) && Number.isSafeInteger(s.pass.season) && s.pass.season > capOf(t)) ensure(s, t); return null; }
    const q = ensure(s, t), before = levelOf(totalOf(q.season, q));
    let x = 0;
    if (ev.kind === 'match') x = matchXp(q, { ...ev, game: String(ev.game || ''), date: ev.date || dayId(t) }, dayId(t));
    else if (ev.kind === 'quest') x = ev.period === 'week' ? XP.questWeek : XP.questDay;
    else if (ev.kind === 'login') x = XP.login;
    else x = XP.puzzle[ev.level] || XP.puzzle.beginner;
    q.xp += x;
    const done = advance(q, { ...ev, game: String(ev.game || ''), date: ev.date || dayId(t) });
    const gain = x + done.reduce((n, c) => n + c.xp, 0);
    if (gain) q.log = [...q.log, { k: ev.kind, g: ev.kind === 'match' ? String(ev.game || '') : ev.kind === 'puzzle' ? String(ev.level || '') : ev.kind === 'quest' ? String(ev.period || '') : '', w: ev.won ? 1 : 0, x: gain, t }].slice(-12);
    const after = levelOf(totalOf(q.season, q)), out = { completed: [], unlocked: [] };
    const add = (r) => { if (r) { out.completed.push(...(r.completed || [])); out.unlocked.push(...(r.unlocked || [])); } };
    if (after > before) {
      add(E.achEvent(s, { kind: 'add', metric: 'passLevels', n: after - before }));
      if (before < MAX && after >= MAX) add(E.achEvent(s, { kind: 'passComplete' }));
    }
    return out;
  }
  // Level rewards. op = {type:'pass', season, level} or {type:'pass', season, all:true}.
  function claim(s, op, api) {
    const t = now(), q = ensure(s, t), n = op && op.season;
    if (!Number.isSafeInteger(n) || n < 1) return null;
    let entry;
    if (n === q.season) entry = q;
    else if (n < q.season && t < endOf(n) + GRACE && q.past[n]) entry = q.past[n];
    else return null;
    register(n);
    const reached = levelOf(totalOf(n, entry)), claimed = new Set(entry.claimed);
    const want = op.all ? Array.from({ length: reached }, (_, i) => i + 1).filter((L) => !claimed.has(L)) : [op.level];
    if (!want.length || want.some((L) => !Number.isSafeInteger(L) || L < 1 || L > reached || claimed.has(L))) return null;
    const list = rewards(n);
    for (const L of want) {
      const r = list[L];
      s.coins += r.coins;
      for (const x of r.items) if (api.byId[x.id] && !s.owned.includes(x.id)) s.owned.push(x.id);
      claimed.add(L);
    }
    entry.claimed = [...claimed].sort((a, b) => a - b);
    return { count: want.length, achievement: null };
  }

  /* ---------------------------------------------------------------- read-only views for pages */
  function info(raw, t = now()) {
    const s = raw && raw.version === 1 ? JSON.parse(JSON.stringify(raw)) : E.read();
    registerFor(s);
    const n = seasonAt(t), q = ensure(s, t), season = Math.max(1, q.season || n || 1), th = theme(season);
    const xp = totalOf(season, q), level = levelOf(xp), claimed = new Set(q.season === season ? q.claimed : []);
    const claimable = q.season === season && n ? Array.from({ length: level }, (_, i) => i + 1).filter((L) => !claimed.has(L)) : [];
    const past = Object.entries(q.past).map(([k, e]) => {
      const pn = +k, pxp = totalOf(pn, e), pl = levelOf(pxp), open = t < endOf(pn) + GRACE;
      return { season: pn, theme: theme(pn), xp: pxp, level: pl, claimed: e.claimed, done: e.done, open, until: endOf(pn) + GRACE,
        claimable: open ? Array.from({ length: pl }, (_, i) => i + 1).filter((L) => !e.claimed.includes(L)) : [] };
    }).sort((a, b) => b.season - a.season);
    return { now: t, preseason: !n, season, theme: th, start: startOf(season), end: endOf(season), xp, level, max: MAX,
      floor: need(level), next: level < MAX ? need(level + 1) : need(MAX), claimed: [...claimed], claimable,
      challenges: th.ch.map((c) => ({ ...c, value: Math.min(c.target, value(q, c)), done: q.done.includes(c.id) })),
      day: q.day && q.day.id === dayId(t) ? q.day : { id: dayId(t), m: 0, g: {} }, log: q.log.slice().reverse(), past, rewards: rewards(season) };
  }
  // Signed in: the claim is committed to the cloud save first; guests and offline-only devices claim locally.
  async function claimOp(op) {
    try { return window.CUCloud && window.CUCloud.claimReward ? await window.CUCloud.claimReward(op) : E.claimRewardLocal(op); }
    catch (e) { return { ok: false, message: e && e.message }; }
  }

  const T = (en, ru) => (window.CardLocales && CardLocales.get && CardLocales.get() === 'ru' && ru ? ru : window.CardLocales ? CardLocales.t(en) : en);
  const nameOf = (pair) => T(pair[0], pair[1]);
  function challengeText(c) {
    const n = c.target;
    const text = { win: c.game ? 'Win {0} matches' : 'Win {0} matches in any game', play: 'Finish {0} matches', days: 'Finish a match on {0} different days',
      games: 'Play {0} different games', puzzle: 'Solve {0} daily puzzles', hard: 'Solve {0} advanced or expert puzzles', quest: 'Claim {0} daily quests',
      weekly: 'Claim {0} weekly quests', login: 'Collect the daily reward {0} times' }[c.kind] || '{0}';
    return T(text.replace('{0}', n));
  }
  const gameName = (g) => (g ? T(E.pretty(g)) : '');

  /* ================================================================ season art (procedural SVG) */
  const hexRgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const mix = (a, b, t) => '#' + hexRgb(a).map((v, i) => Math.round(v * (1 - t) + hexRgb(b)[i] * t).toString(16).padStart(2, '0')).join('');
  const lite = (c, t) => mix(c, '#ffffff', t), deep = (c, t) => mix(c, '#000000', t);
  const f1 = (v) => Math.round(v * 10) / 10;
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const SUIT = {
    H: 'M0 15C-3 11-17 3-17-6C-17-12-12-16-7-16C-3-16-1-13 0-10C1-13 3-16 7-16C12-16 17-12 17-6C17 3 3 11 0 15Z',
    D: 'M0-18C4-11 9-5 14 0C9 5 4 11 0 18C-4 11-9 5-14 0C-9-5-4-11 0-18Z',
    S: 'M0-17C-4-10-16-4-16 4C-16 10-11 13-6 12C-4 11.5-2.5 10.5-1.5 9C-2 12.5-3.5 15.5-7 17.5H7C3.5 15.5 2 12.5 1.5 9C2.5 10.5 4 11.5 6 12C11 13 16 10 16 4C16-4 4-10 0-17Z',
    C: 'M0-16C-5-16-8.5-12-8.5-7.5C-8.5-5.5-7.8-3.7-6.6-2.4C-7.6-2.8-8.6-3-9.7-3C-14.3-3-17 0-17 4C-17 8.5-14 11.5-9.7 11.5C-6.3 11.5-3.6 9.8-2 7.2C-2.3 11.5-4 14.8-7 17.5H7C4 14.8 2.3 11.5 2 7.2C3.6 9.8 6.3 11.5 9.7 11.5C14 11.5 17 8.5 17 4C17 0 14.3-3 9.7-3C8.6-3 7.6-2.8 6.6-2.4C7.8-3.7 8.5-5.5 8.5-7.5C8.5-12 5-16 0-16Z',
  };
  // Motif shapes, drawn around (0,0) with a radius of about 10.
  function motifShape(m, col, hi) {
    const rot = (k, d) => Array.from({ length: k }, (_, i) => `<g transform="rotate(${(360 / k) * i})">${d}</g>`).join('');
    switch (m) {
      case 'snowflake': return `<g fill="none" stroke="${col}" stroke-width="1.5" stroke-linecap="round">${rot(6, '<path d="M0 0V-10M0-5.6L-3-8.4M0-5.6L3-8.4M0-2.6L-2-4.3M0-2.6L2-4.3"/>')}</g><circle r="1.6" fill="${hi || col}"/>`;
      case 'petal': return `<g fill="${col}">${rot(5, '<path d="M0-1.5C-3.6-3.5-4.4-8-2-10.6L0-9.1L2-10.6C4.4-8 3.6-3.5 0-1.5Z"/>')}</g><circle r="2" fill="${hi || '#fff6c8'}"/>`;
      case 'wave': return `<g fill="none" stroke="${col}" stroke-width="1.8" stroke-linecap="round"><path d="M-10 4C-7.5-5 2-8.5 7-3.5C9.2-1.2 9-2.2 7.5 3C5.5 5.4 2 4.6 1.8 1.8C1.6-0.4 3.4-1.6 5-0.8"/><path d="M-10 8.5C-5 6.2 0 8.6 10 6.4" stroke-width="1.3"/></g>`;
      case 'sun': return `<g fill="${col}">${rot(8, '<path d="M-1.6-6.4L0-10.8L1.6-6.4Z"/>')}<circle r="4.8"/></g><circle r="2.4" fill="${hi || '#fff3c4'}"/>`;
      case 'leaf': return `<path d="M0-10.5C5-7.5 7.5-2.5 6.5 2C5.5 6 2.5 8.5 0 10.5C-2.5 8.5-5.5 6-6.5 2C-7.5-2.5-5-7.5 0-10.5Z" fill="${col}"/><path d="M0-8V10M0 0L3.2-3M0 3.6L-3.2 0.4" stroke="${hi || deep(col, 0.35)}" stroke-width="0.9" fill="none" stroke-linecap="round"/>`;
      case 'star': return `<path d="M0-10.5L2.6-3.4L10-3.2L4.1 1.4L6.2 8.6L0 4.4L-6.2 8.6L-4.1 1.4L-10-3.2L-2.6-3.4Z" fill="${col}"/><circle r="1.6" fill="${hi || '#fffbe6'}"/>`;
      case 'diamond': return `<path d="M0-10.5L7.5 0L0 10.5L-7.5 0Z" fill="${col}"/><path d="M-7.5 0H7.5M0-10.5L-2.5 0L0 10.5L2.5 0Z" fill="none" stroke="${hi || lite(col, 0.5)}" stroke-width="0.7"/>`;
      case 'flame': return `<path d="M0-10.5C4.5-5.5 7.5-1 6.3 4C5.3 8.3 2.4 10.5 0 10.5C-2.4 10.5-5.6 8.4-6.4 4C-7.2-0.2-3.6-2.5-2.5-6.5C-1.2-3.2 0.2-2.4 1.2-2.2C2-4.5 1.3-7.6 0-10.5Z" fill="${col}"/><path d="M0 9C-2 9-3.3 7.4-3.1 5.4C-2.9 3.3-1 2-0.5 0C0.9 1.6 3.4 3.4 3 5.8C2.7 7.8 1.5 9 0 9Z" fill="${hi || lite(col, 0.55)}"/>`;
      // Motifs of the mystery box and card pack collections
      case 'clover': return `<g fill="${col}" transform="rotate(45)">${rot(4, '<path d="M0-0.8C-1.6-3.2-6.2-4.4-6.2-7.6C-6.2-10.2-3-11.2 0-8.6C3-11.2 6.2-10.2 6.2-7.6C6.2-4.4 1.6-3.2 0-0.8Z"/>')}</g><circle r="1.6" fill="${hi || lite(col, 0.55)}"/>`;
      case 'gear': return `<g fill="${col}">${rot(8, '<rect x="-1.9" y="-10.6" width="3.8" height="4.6" rx=".7"/>')}<circle r="7.4"/></g><circle r="3" fill="${hi || deep(col, 0.45)}"/><circle r="5.4" fill="none" stroke="${hi || lite(col, 0.4)}" stroke-width=".8" opacity=".7"/>`;
      case 'bolt': return `<path d="M2.4-10.6L-6.2 1.2H-0.6L-2.8 10.6L6.4-1.8H0.8L2.4-10.6Z" fill="${col}" stroke="${hi || lite(col, 0.5)}" stroke-width=".8" stroke-linejoin="round"/>`;
      case 'moon': return `<path d="M2-9.8A10 10 0 1 0 2 9.8A10 10 0 0 1 2-9.8Z" fill="${col}"/><circle cx="6" cy="-4.5" r="1.4" fill="${hi || lite(col, 0.6)}"/><circle cx="7.6" cy="2.6" r=".9" fill="${hi || lite(col, 0.6)}"/>`;
      case 'heart': return `<path d="${SUIT.H}" transform="translate(0 .8) scale(.64)" fill="${col}"/><path d="M-6.2-6.4C-5-8.2-2.6-8.4-1.6-6.8" fill="none" stroke="${hi || lite(col, 0.6)}" stroke-width="1.3" stroke-linecap="round"/>`;
      case 'feather': return `<path d="M7.2-10.4C0.6-9.4-6.4-3.4-6.2 5.2L-7.6 10.6L-4.8 8.2C3.6 8.2 8.6 0 7.2-10.4Z" fill="${col}"/><path d="M-5.6 8.6C-1.4 2.4 2.8-3.8 6.6-9.6M-2 3.4L2.6 3.6M0 0L4.6-0.6M2.2-3.6L5.8-4.6" fill="none" stroke="${hi || deep(col, 0.35)}" stroke-width=".9" stroke-linecap="round"/>`;
      case 'crystal': return `<path d="M0-10.6L5.6-4.2L3.8 9.4H-3.8L-5.6-4.2Z" fill="${col}"/><path d="M0-10.6L1.6-4.2L0 9.4M-5.6-4.2L1.6-4.2L5.6-4.2M1.6-4.2L3.8 9.4" fill="none" stroke="${hi || lite(col, 0.55)}" stroke-width=".7" stroke-linejoin="round"/>`;
      // 7.9: Coach Max's World Tour (story-core.js): a globe with its meridians and a travel route.
      case 'globe': return `<circle r="9.6" fill="${col}"/><g fill="none" stroke="${hi || lite(col, 0.55)}" stroke-width="1.1"><ellipse rx="4.4" ry="9.6"/><path d="M-9.6 0H9.6M-8.3-4.8H8.3M-8.3 4.8H8.3M0-9.6V9.6"/></g><path d="M-6.8 6.2C-2 1 2.6 -1.4 7.4-6.4" fill="none" stroke="${hi || lite(col, 0.75)}" stroke-width="1.3" stroke-dasharray="1.6 1.4"/>`;
      case 'compass': return `<circle r="6.6" fill="none" stroke="${col}" stroke-width="1.1"/><path d="M0-10.6L2.2-2.2L10.6 0L2.2 2.2L0 10.6L-2.2 2.2L-10.6 0L-2.2-2.2Z" fill="${col}"/><path d="M0-10.6L2.2-2.2L0 0Z M10.6 0L2.2 2.2L0 0Z M0 10.6L-2.2 2.2L0 0Z M-10.6 0L-2.2-2.2L0 0Z" fill="${hi || lite(col, 0.5)}"/><circle r="1.3" fill="${hi || lite(col, 0.6)}"/>`;
      // 7.6: the administrators' collection (admin-items.js): a crowned shield.
      // 7.9: the Christmas event (holiday.js): a small decorated fir tree with a star.
      case 'tree': return `<path d="M0-10.6L4.2-4.4H2.2L6.4 1.4H3.8L8.4 7.4H-8.4L-3.8 1.4H-6.4L-2.2-4.4H-4.2Z" fill="${col}"/><rect x="-1.4" y="7.4" width="2.8" height="3.2" fill="${hi || deep(col, 0.45)}"/><circle cx="-2.6" cy="3.6" r="1" fill="${hi || '#fff3c4'}"/><circle cx="2.4" cy="-1.2" r=".9" fill="${hi || '#fff3c4'}"/><circle cx="3.2" cy="5.2" r=".9" fill="${hi || '#fff3c4'}"/>`;
      case 'shield': return `<path d="M0-8.6L7.8-5.6V0.6C7.8 5.4 4.2 8.8 0 10.8C-4.2 8.8-7.8 5.4-7.8 0.6V-5.6Z" fill="${col}"/><path d="M0-6.2L5.6-4V0.8C5.6 4.2 3 6.8 0 8.4Z" fill="${hi || lite(col, 0.45)}" opacity=".55"/><path d="M-4.6-9.2L-2.6-11.4L0-9.6L2.6-11.4L4.6-9.2L3.6-7.2H-3.6Z" fill="${hi || lite(col, 0.6)}"/>`;
      default: return `<circle r="8" fill="${col}"/>`;
    }
  }
  const motif = (m, x, y, s, col, hi, r = 0, extra = '') => `<g transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(r)}) scale(${f1(s * 100) / 100})"${extra}>${motifShape(m, col, hi)}</g>`;
  const uri = (svg) => 'data:image/svg+xml,' + encodeURIComponent(svg);
  const imgCache = new Map();
  const cached = (key, make) => { let v = imgCache.get(key); if (!v) { v = uri(make()); if (imgCache.size > 400) imgCache.clear(); imgCache.set(key, v); } return v; };
  const metal = (id, c, x2 = '1', y2 = '1') => `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${lite(c, 0.45)}"/><stop offset=".35" stop-color="${c}"/><stop offset=".55" stop-color="${deep(c, 0.32)}"/><stop offset=".8" stop-color="${lite(c, 0.2)}"/><stop offset="1" stop-color="${deep(c, 0.18)}"/></linearGradient>`;

  /* --- playing cards (deck:s<n>) and backs (back:s<n>-<i>, and the deck's own back) --- */
  const W = 192, H = 282, CX = 96, CY = 141;
  const PIPS = { 2: [[1, 0], [1, 1]], 3: [[1, 0], [1, 0.5], [1, 1]], 4: [[0, 0], [2, 0], [0, 1], [2, 1]], 5: [[0, 0], [2, 0], [1, 0.5], [0, 1], [2, 1]],
    6: [[0, 0], [2, 0], [0, 0.5], [2, 0.5], [0, 1], [2, 1]], 7: [[0, 0], [2, 0], [1, 0.25], [0, 0.5], [2, 0.5], [0, 1], [2, 1]],
    8: [[0, 0], [2, 0], [1, 0.25], [0, 0.5], [2, 0.5], [1, 0.75], [0, 1], [2, 1]], 9: [[0, 0], [2, 0], [0, 1 / 3], [2, 1 / 3], [1, 0.5], [0, 2 / 3], [2, 2 / 3], [0, 1], [2, 1]],
    10: [[0, 0], [2, 0], [1, 1 / 6], [0, 1 / 3], [2, 1 / 3], [0, 2 / 3], [2, 2 / 3], [1, 5 / 6], [0, 1], [2, 1]] };
  const GLYPH = {
    K: '<path d="M-24 12L-28-12L-13 0L0-19L13 0L28-12L24 12Z" fill="url(#gd)" stroke="#0003" stroke-width="1"/><rect x="-25" y="12" width="50" height="7" rx="2" fill="url(#gd)"/><circle cx="0" cy="3" r="4" fill="R"/><circle cx="-14" cy="6" r="2.6" fill="M"/><circle cx="14" cy="6" r="2.6" fill="M"/><circle cx="0" cy="-21" r="3" fill="url(#gd)"/><circle cx="-28" cy="-14" r="2.4" fill="url(#gd)"/><circle cx="28" cy="-14" r="2.4" fill="url(#gd)"/>',
    Q: '<path d="M-26 14Q0-2 26 14L22 19Q0 8-22 19Z" fill="url(#gd)"/><path d="M-18 8L-20-6L-10 4L0-14L10 4L20-6L18 8Q0 0-18 8Z" fill="url(#gd)" stroke="#0003" stroke-width="1"/><circle cx="0" cy="-16" r="3.4" fill="#fff" stroke="url(#gd)" stroke-width="1.4"/><circle cx="-20" cy="-8" r="2.4" fill="#fff"/><circle cx="20" cy="-8" r="2.4" fill="#fff"/><circle cx="0" cy="6" r="3.6" fill="R"/>',
    J: '<path d="M-22 16C-24 2-14-8 2-9C16-10 24 0 24 16Z" fill="M"/><path d="M-22 16H24V21H-22Z" fill="url(#gd)"/><path d="M6-9C2-22 12-30 26-30C18-26 16-20 18-12C14-17 10-14 6-9Z" fill="url(#gd)"/><path d="M8-10C10-18 16-24 24-27" stroke="#fff8" stroke-width="1" fill="none"/><circle cx="0" cy="6" r="3.4" fill="R"/>',
  };
  function cardDefs(t, extra = '') {
    const c = t.c;
    return `<defs><linearGradient id="pg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.paper}"/><stop offset="1" stop-color="${mix(c.paper, c.soft, 0.7)}"/></linearGradient>${metal('gd', c.acc)}<radialGradient id="md" cx=".5" cy=".42" r=".6"><stop offset="0" stop-color="#fff"/><stop offset=".7" stop-color="${mix(c.soft, c.paper, 0.4)}"/><stop offset="1" stop-color="${mix(c.soft, c.main, 0.35)}"/></radialGradient><linearGradient id="ct" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${lite(c.main, 0.55)}"/><stop offset=".5" stop-color="${lite(c.main, 0.25)}"/><stop offset="1" stop-color="${mix(c.main, c.bg2, 0.25)}"/></linearGradient>${Object.entries(SUIT).map(([k, d]) => `<path id="s${k}" d="${d}"/>`).join('')}${extra}</defs>`;
  }
  function cardFace(n, rank, su) {
    const t = theme(n), c = t.c, col = su === 'H' || su === 'D' ? c.red : c.ink, m = t.motif;
    let wm = '';
    const r = rng(seedOf(n) * 97 + rank.charCodeAt(0) * 7 + su.charCodeAt(0));
    for (let i = 0; i < 7; i++) wm += motif(m, 30 + r() * 132, 40 + r() * 202, 0.9 + r() * 0.8, c.main, null, r() * 60);
    const index = (x, y, rot) => `<g transform="translate(${x} ${y}) rotate(${rot})"><text x="0" y="0" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-weight="700" font-size="${rank === '10' ? 25 : 30}" fill="${col}" ${rank === '10' ? 'letter-spacing="-2"' : ''}>${rank}</text><use href="#s${su}" transform="translate(0 20) scale(.48)" fill="${col}"/></g>`;
    let center = '';
    if (PIPS[rank]) {
      const k = +rank, sc = k <= 3 ? 0.92 : k >= 9 ? 0.68 : 0.76, xs = [62, 96, 130], top = 68, span = 146;
      center = PIPS[rank].map(([xi, fy]) => `<use href="#s${su}" fill="${col}" transform="translate(${xs[xi]} ${f1(top + fy * span)}) rotate(${fy > 0.5 ? 180 : 0}) scale(${sc})"/>`).join('');
    } else if (rank === 'A') {
      let ring = '';
      for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; ring += motif(m, CX + Math.sin(a) * 56, CY - Math.cos(a) * 56, 0.55, i % 2 ? c.main : c.acc, null, (i * 30) % 360); }
      center = `<circle cx="${CX}" cy="${CY}" r="47" fill="url(#md)" stroke="url(#gd)" stroke-width="3"/><circle cx="${CX}" cy="${CY}" r="41" fill="none" stroke="${c.main}" stroke-opacity=".5" stroke-width="1"/>${ring}<use href="#s${su}" fill="${deep(col, 0.25)}" opacity=".25" transform="translate(${CX + 2} ${CY + 3}) scale(2.05)"/><use href="#s${su}" fill="${col}" transform="translate(${CX} ${CY}) scale(2.05)"/><path d="M${CX - 14} ${CY - 22}q8-6 16-3" stroke="#fff" stroke-opacity=".55" stroke-width="3" fill="none" stroke-linecap="round"/>`;
    } else {
      const glyph = GLYPH[rank].replace(/fill="R"/g, `fill="${c.red}"`).replace(/fill="M"/g, `fill="${c.main}"`);
      const half = `<g transform="translate(${CX} 84) scale(1.05)">${glyph}</g><text x="${CX}" y="134" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-weight="700" font-size="38" fill="${col}">${rank}</text>`;
      let band = '';
      for (let i = 0; i < 5; i++) band += motif(m, 58 + i * 19, CY, 0.42, i % 2 ? c.acc : c.main, null, i * 20);
      let pane = '';
      for (let y = 66; y < 230; y += 22) for (let x = 52 + ((y / 22) % 2) * 11; x < 150; x += 22) pane += motif(m, x, y, 0.32, '#ffffff', null, 0);
      center = `<rect x="40" y="52" width="112" height="178" rx="11" fill="url(#ct)" stroke="url(#gd)" stroke-width="2.5"/><g opacity=".22">${pane}</g><circle cx="${CX}" cy="86" r="30" fill="url(#md)" opacity=".75"/><circle cx="${CX}" cy="196" r="30" fill="url(#md)" opacity=".75"/><rect x="45" y="57" width="102" height="168" rx="8" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="1"/><clipPath id="ch"><rect x="40" y="52" width="112" height="${CY - 52}"/></clipPath><g clip-path="url(#ch)">${half}</g><g transform="rotate(180 ${CX} ${CY})" clip-path="url(#ch)">${half}</g><rect x="40" y="${CY - 7}" width="112" height="14" fill="${deep(c.main, 0.15)}" opacity=".35"/>${band}<use href="#s${su}" fill="${col}" transform="translate(54 70) scale(.42)"/><use href="#s${su}" fill="${col}" transform="translate(138 212) rotate(180) scale(.42)"/>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${cardDefs(t)}<rect width="${W}" height="${H}" rx="14" fill="url(#pg)"/><g opacity=".07">${wm}</g><rect x="6.5" y="6.5" width="179" height="269" rx="10" fill="none" stroke="url(#gd)" stroke-width="3"/><rect x="11.5" y="11.5" width="169" height="259" rx="7" fill="none" stroke="${c.main}" stroke-opacity=".45"/>${motif(m, 168, 26, 0.75, c.acc, null, 15)}${motif(m, 24, 256, 0.75, c.acc, null, 195)}${center}${index(24, 40, 0)}${index(168, 242, 180)}</svg>`;
  }
  function cardBack(n, v, dark) {
    // A collection can draw its own backs (holiday.js): draw.back(v, dark) returns a whole 192×282 SVG or ''.
    const own = theme(n).draw;
    if (own && own.back) { const svg = own.back(v, dark); if (svg) return svg; }
    const t = theme(n), c = t.c, m = t.motif, r = rng(seedOf(n) * 131 + (v === 'deck' ? 9 : +v) * 17);
    const lvl = v === 'deck' ? 3 : +v; // 1 rare, 2 epic, 3 legendary
    const bgA = lvl === 1 ? mix(c.bg2, c.main, 0.25) : lvl === 2 ? c.bg2 : deep(c.bg2, 0.15), bgB = lvl === 1 ? c.bg2 : c.bg;
    let pat = '';
    if (lvl === 1) pat = `<pattern id="pt" width="24" height="24" patternUnits="userSpaceOnUse">${motif(m, 12, 12, 0.6, lite(c.main, 0.35), null, 0)}<circle cx="0" cy="0" r="1.4" fill="${c.acc}"/><circle cx="24" cy="0" r="1.4" fill="${c.acc}"/><circle cx="0" cy="24" r="1.4" fill="${c.acc}"/><circle cx="24" cy="24" r="1.4" fill="${c.acc}"/></pattern>`;
    else if (lvl === 2) pat = `<pattern id="pt" width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(45 96 141)"><path d="M0 14H28M14 0V28" stroke="${c.main}" stroke-opacity=".35" stroke-width="1"/>${motif(m, 14, 14, 0.42, c.acc, null, 0)}<circle cx="0" cy="0" r="1.5" fill="${c.soft}" opacity=".6"/></pattern>`;
    else pat = `<pattern id="pt" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M16 0L32 16L16 32L0 16Z" fill="none" stroke="url(#gd)" stroke-width="1.1" opacity=".7"/>${motif(m, 16, 16, 0.5, c.main, null, 0)}<circle cx="0" cy="0" r="2" fill="url(#gd)"/></pattern>`;
    let ring = '';
    const rr = lvl === 3 ? 44 : 38, cnt = lvl === 3 ? 16 : 10;
    if (lvl >= 2) for (let i = 0; i < cnt; i++) { const a = (i / cnt) * Math.PI * 2; ring += motif(m, CX + Math.sin(a) * rr, CY - Math.cos(a) * rr, lvl === 3 ? 0.5 : 0.45, i % 2 ? c.acc : c.soft, null, (i * 360) / cnt); }
    let spark = '';
    for (let i = 0; i < (lvl === 3 ? 14 : 6); i++) spark += `<circle cx="${f1(24 + r() * 144)}" cy="${f1(24 + r() * 234)}" r="${f1(0.6 + r() * 1.3)}" fill="${c.soft}" opacity="${f1(0.3 + r() * 0.5)}"/>`;
    const corner = (x, y, rot) => `<g transform="translate(${x} ${y}) rotate(${rot})"><path d="M0 0C10 0 20 4 26 14M0 0C0 10 4 20 14 26" stroke="url(#gd)" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M6 6C14 6 18 10 20 16M6 6C6 14 10 18 16 20" stroke="${c.soft}" stroke-opacity=".5" stroke-width="1" fill="none"/>${motif(m, 8, 8, 0.45, c.acc, null, 0)}</g>`;
    const med = lvl === 1
      ? `<circle cx="${CX}" cy="${CY}" r="24" fill="${c.bg}" stroke="url(#gd)" stroke-width="2.5"/>${motif(m, CX, CY, 1.35, c.soft, c.acc)}`
      : `<circle cx="${CX}" cy="${CY}" r="${lvl === 3 ? 33 : 28}" fill="url(#rg)" stroke="url(#gd)" stroke-width="${lvl === 3 ? 3.5 : 2.5}"/><circle cx="${CX}" cy="${CY}" r="${lvl === 3 ? 27 : 23}" fill="none" stroke="${c.soft}" stroke-opacity=".45"/>${ring}${motif(m, CX, CY, lvl === 3 ? 1.9 : 1.6, lite(c.main, 0.5), c.acc)}`;
    const defs = `<defs>${metal('gd', c.acc)}<radialGradient id="bg" cx=".5" cy=".45" r=".75"><stop offset="0" stop-color="${bgA}"/><stop offset="1" stop-color="${bgB}"/></radialGradient><radialGradient id="rg" cx=".5" cy=".4" r=".7"><stop offset="0" stop-color="${lite(c.main, 0.15)}"/><stop offset="1" stop-color="${deep(c.bg2, 0.2)}"/></radialGradient><linearGradient id="sh" x1="0" y1="0" x2="1" y2="1"><stop offset=".3" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity="${lvl === 1 ? 0.05 : 0.12}"/><stop offset=".7" stop-color="#fff" stop-opacity="0"/></linearGradient>${pat}</defs>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${defs}<rect width="${W}" height="${H}" rx="14" fill="url(#bg)"/><rect x="14" y="14" width="164" height="254" rx="8" fill="url(#pt)"/>${spark}<rect x="6.5" y="6.5" width="179" height="269" rx="10" fill="none" stroke="url(#gd)" stroke-width="${lvl === 3 ? 4 : 3}"/><rect x="13.5" y="13.5" width="165" height="255" rx="7" fill="none" stroke="${lvl === 1 ? c.soft : c.acc}" stroke-opacity=".6" stroke-width="${lvl === 1 ? 1 : 1.5}"/>${lvl === 3 ? corner(18, 18, 0) + corner(174, 18, 90) + corner(174, 264, 180) + corner(18, 264, 270) : ''}${med}<rect width="${W}" height="${H}" rx="14" fill="url(#sh)"/>${dark ? `<rect width="${W}" height="${H}" rx="14" fill="#05040a" opacity=".42"/>` : ''}</svg>`;
  }
  function parseStyle(style) {
    const m = /^(s\d{1,4}|x\d{1,3})(?:-([12]))?$/.exec(String(style || ''));
    return m ? { n: keyOf(m[1]), back: m[2] || null } : null;
  }
  const has = (style) => { const p = parseStyle(style); return !!p && registered.has(p.n); };
  function cardImage(style, key) {
    const p = parseStyle(style);
    if (!p || !registered.has(p.n)) return '';
    if (key === 'p/back' || key === 'u/back' || key === 'u/back-flip-dark') return cached(style + '|' + key, () => cardBack(p.n, p.back || 'deck', key === 'u/back-flip-dark'));
    if (p.back) return '';
    const m = /^p\/(10|[2-9AJQK])([SHDC])$/.exec(key || '');
    return m ? cached(style + '|' + key, () => cardFace(p.n, m[1], m[2])) : '';
  }
  // Same markup contract as CUCosmetics.sprite(); UNO faces (u/…, f/…, m/…) return '' so UNO keeps its own look.
  function sprite(style, key, alt = '') {
    const src = cardImage(style, key);
    return src ? `<span class="cu-card-art cu-season-art" role="img" aria-label="${esc(alt || key)}" data-cu-art="${esc(key)}"><img class="cu-season-img" src="${src}" alt="" aria-hidden="true" draggable="false" style="position:absolute;left:0;top:0;width:100%;height:100%;max-width:none;display:block;border:0;margin:0;padding:0"></span>` : '';
  }

  /* --- tables (table:s<n>-<i>): seamless 256 px felt tiles --- */
  function tableTile(n, v) {
    const own = theme(n).draw;
    if (own && own.table) { const svg = own.table(v); if (svg) return svg; }
    const t = theme(n), c = t.c, m = t.motif;
    const base = v === 1 ? mix(deep(c.main, 0.55), c.bg2, 0.45) : mix(c.bg2, c.hot, 0.18);
    let deco = '';
    if (v === 2) for (const [x, y, s, a] of [[64, 64, 1.5, 0], [192, 192, 1.5, 30], [192, 64, 0.8, 15], [64, 192, 0.8, 45]]) deco += motif(m, x, y, s, lite(base, 0.5), null, a);
    else for (const [x, y] of [[0, 0], [256, 0], [0, 256], [256, 256], [128, 128]]) deco += motif(m, x, y, 0.7, lite(base, 0.4), null, 0);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><defs><filter id="f" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="${v === 1 ? 0.85 : 0.65}" numOctaves="3" seed="${seedOf(n) * 11 + v}" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 ${v === 1 ? 1 : 0.9} 0 0 0 0 1 0 0 0 0 1 0 0 0 ${v === 1 ? 0.34 : 0.28} 0"/></filter><filter id="g" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".012" numOctaves="2" seed="${seedOf(n) * 5 + v}" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .32 0"/></filter></defs><rect width="256" height="256" fill="${base}"/><rect width="256" height="256" filter="url(#g)"/><rect width="256" height="256" filter="url(#f)" opacity=".55"/><g opacity="${v === 2 ? 0.1 : 0.06}">${deco}</g></svg>`;
  }
  function table(id) {
    const m = /^(s\d{1,4}|x\d{1,3})-([12])$/.exec(String(id || ''));
    if (!m || !registered.has(keyOf(m[1]))) return null;
    const n = keyOf(m[1]), v = +m[2], c = theme(n).c, own = theme(n).draw && theme(n).draw.tableLook ? theme(n).draw.tableLook(v) : null, base = own ? own.base : v === 1 ? mix(deep(c.main, 0.55), c.bg2, 0.45) : mix(c.bg2, c.hot, 0.18);
    if (own) return { key: (isColl(n) ? n : 's' + n) + '-' + v, base, edge: own.edge, shade: 0, url: 'url("' + cached('table|' + id, () => tableTile(n, v)) + '")' };
    return { key: (isColl(n) ? n : 's' + n) + '-' + v, base, edge: v === 1 ? lite(c.main, 0.25) : c.acc, shade: 0, url: 'url("' + cached('table|' + id, () => tableTile(n, v)) + '")' };
  }

  /* --- profile frames (frame:s<n>-<i>): ring around the round avatar (centre 50,47; radius 34) --- */
  function frameSvg(n, v) {
    const t = theme(n), c = t.c, m = t.motif, cx = 50, cy = 47;
    const ringW = [4, 4.5, 5.5][v - 1], R = 36.5;
    let orn = '';
    if (v === 1) for (const a of [45, 135, 225, 315]) orn += motif(m, cx + Math.sin((a * Math.PI) / 180) * R, cy - Math.cos((a * Math.PI) / 180) * R, 0.42, c.soft, c.acc, a);
    if (v >= 2) for (let i = 0; i < 12; i++) { const a = i * 30; if (a === 0 || a === 180) continue; orn += `<circle cx="${f1(cx + Math.sin((a * Math.PI) / 180) * R)}" cy="${f1(cy - Math.cos((a * Math.PI) / 180) * R)}" r="${i % 3 === 0 ? 1.9 : 1.2}" fill="${i % 3 === 0 ? c.soft : c.acc}"/>`; }
    const crest = v === 1 ? '' : v === 2
      ? `<g transform="translate(${cx} ${cy - R - 1})"><circle r="7.5" fill="${c.bg}" stroke="url(#gd)" stroke-width="1.6"/>${motifShape(m, lite(c.main, 0.4), c.acc).replace(/^/, '<g transform="scale(.55)">') + '</g>'}</g>`
      : `<g transform="translate(${cx} ${cy - R - 2})"><path d="M-15 4L-17-9L-8-2L0-13L8-2L17-9L15 4Z" fill="url(#gd)" stroke="${deep(c.acc, 0.4)}" stroke-width=".6"/><rect x="-15" y="3" width="30" height="4" rx="1" fill="url(#gd)"/><circle cy="-1" r="2.4" fill="${c.red}"/><circle cx="-8" cy="1" r="1.5" fill="${c.main}"/><circle cx="8" cy="1" r="1.5" fill="${c.main}"/></g>`;
    const wings = v === 3 ? [1, -1].map((d) => `<g transform="translate(${cx} ${cy}) scale(${d} 1)"><path d="M33 8C42 4 47-6 46-16C43-10 39-7 35-6C40-11 41-18 39-24C36-16 33-13 30-12" fill="url(#gd)" stroke="${deep(c.acc, 0.45)}" stroke-width=".5"/>${motif(m, 41, 12, 0.38, c.soft, c.acc, 20)}</g>`).join('') : '';
    const shield = `<g transform="translate(${cx} ${cy + R + 1})"><path d="M-8-5H8V1C8 5 4 8 0 9C-4 8-8 5-8 1Z" fill="${c.bg}" stroke="url(#gd)" stroke-width="1.4"/><g transform="scale(.42)">${motifShape(m, c.soft, c.acc)}</g></g>`;
    const glow = v === 1 ? '' : `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${c.main}" stroke-width="${v === 3 ? 9 : 7}" opacity=".45" filter="url(#bl)"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs>${metal('gd', c.acc)}<linearGradient id="rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${lite(c.main, 0.55)}"/><stop offset=".5" stop-color="${c.main}"/><stop offset="1" stop-color="${deep(c.main, 0.35)}"/></linearGradient><filter id="bl" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.4"/></filter></defs>${glow}${wings}<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${v === 3 ? 'url(#gd)' : 'url(#rg)'}" stroke-width="${ringW}"/><circle cx="${cx}" cy="${cy}" r="${R - ringW / 2 - 0.6}" fill="none" stroke="${v === 3 ? c.main : c.acc}" stroke-width=".9"/>${v >= 2 ? `<circle cx="${cx}" cy="${cy}" r="${R + ringW / 2 + 0.8}" fill="none" stroke="${c.acc}" stroke-width=".7" opacity=".8"/>` : ''}${orn}${crest}${shield}</svg>`;
  }
  function frame(id) {
    const m = /^(s\d{1,4}|x\d{1,3})-([123])$/.exec(String(id || ''));
    if (!m || !registered.has(keyOf(m[1]))) return '';
    return `<span class="cu-frame-art cu-season-frame" style="background:none"><img src="${cached('frame|' + id, () => frameSvg(keyOf(m[1]), +m[2]))}" alt="" aria-hidden="true" draggable="false" style="position:absolute;inset:0;width:100%;height:100%;max-width:none;display:block"></span>`;
  }

  /* --- banners (banner:s<n>-<i>): wide scenes, inline SVG so the page can animate mythic ones --- */
  let bannerSerial = 0;
  function bannerSvg(n, v, opts = {}) {
    const t = theme(n), c = t.c, m = t.motif, id = 'cub' + ++bannerSerial + '_', r = rng(seedOf(n) * 1009 + v * 71);
    const Wd = 720, Hd = 240, anim = v === 3 && opts.animate !== false;
    const u = (k) => `url(#${id}${k})`;
    let sky = '', terrain = '', parts = '', fx = '';
    // celestial body / sky effects
    if (v >= 2 || m === 'sun') {
      if (m === 'snowflake' || m === 'star' || m === 'diamond') {
        for (let i = 0; i < (v === 3 ? 3 : 2); i++) {
          const y = 50 + i * 26;
          sky += `<path class="${anim ? 'cu-aurora' : ''}" style="animation-delay:${-i * 2.3}s" d="M-40 ${y + 40}C120 ${y - 30} 240 ${y + 50} 380 ${y}S600 ${y - 40} 780 ${y + 20}" fill="none" stroke="${u(i % 2 ? 'a2' : 'a1')}" stroke-width="${26 - i * 6}" opacity="${0.55 - i * 0.12}" filter="${u('blur')}"/>`;
        }
      } else if (m === 'sun' || m === 'flame') {
        sky += `<g opacity=".55">${Array.from({ length: 18 }, (_, i) => `<path d="M520 150L${f1(520 + Math.cos((i / 18) * Math.PI * 2) * 420)} ${f1(150 + Math.sin((i / 18) * Math.PI * 2) * 420)}L${f1(520 + Math.cos(((i + 0.45) / 18) * Math.PI * 2) * 420)} ${f1(150 + Math.sin(((i + 0.45) / 18) * Math.PI * 2) * 420)}Z" fill="${c.soft}" opacity=".12"/>`).join('')}</g><circle cx="520" cy="150" r="70" fill="${u('sun')}"/>`;
      } else if (m === 'leaf') {
        sky += `<circle cx="560" cy="80" r="56" fill="${u('moon')}"/><circle cx="545" cy="70" r="9" fill="${deep(c.acc, 0.2)}" opacity=".25"/><circle cx="578" cy="98" r="6" fill="${deep(c.acc, 0.2)}" opacity=".2"/><circle cx="560" cy="80" r="80" fill="${c.acc}" opacity=".12" filter="${u('blur')}"/>`;
      } else {
        sky += `<circle cx="540" cy="165" r="62" fill="${u('sun')}" opacity=".9"/><circle cx="540" cy="165" r="95" fill="${c.soft}" opacity=".12" filter="${u('blur')}"/>`;
      }
    }
    // stars / sparkles
    for (let i = 0; i < [14, 34, 60][v - 1]; i++) {
      const x = r() * Wd, y = r() * Hd * 0.62, s = 0.5 + r() * (v === 3 ? 1.8 : 1.2);
      sky += `<circle class="${anim && i % 3 === 0 ? 'cu-twinkle' : ''}" style="animation-delay:${f1(-r() * 4)}s" cx="${f1(x)}" cy="${f1(y)}" r="${f1(s)}" fill="${i % 5 ? c.soft : c.acc}" opacity="${f1(0.35 + r() * 0.55)}"/>`;
    }
    if (m === 'star' && v >= 2) {
      const pts = Array.from({ length: 6 }, (_, i) => [90 + i * 46 + r() * 20, 40 + r() * 70]);
      sky += `<polyline points="${pts.map((p) => p.map(f1).join(',')).join(' ')}" fill="none" stroke="${c.soft}" stroke-opacity=".45" stroke-width="1"/>` + pts.map((p) => motif('star', p[0], p[1], 0.45, c.acc)).join('');
    }
    // terrain, back to front
    const layer = (k, yBase, amp, col, op) => {
      let d;
      if (m === 'snowflake' || m === 'diamond') {
        d = `M0 ${Hd}V${yBase}`; let x = 0;
        while (x < Wd) { const w = 40 + r() * 70, h = amp * (0.4 + r()); d += `L${f1(x + w / 2)} ${f1(yBase - h)}L${f1(x + w)} ${f1(yBase - r() * amp * 0.3)}`; x += w; }
        d += `L${Wd} ${Hd}Z`;
      } else if (m === 'wave') {
        d = `M0 ${Hd}V${yBase}`; for (let x = 0; x <= Wd; x += 60) d += `Q${x + 30} ${f1(yBase - amp * (0.6 + r() * 0.5))} ${x + 60} ${yBase}`; d += `V${Hd}Z`;
      } else {
        d = `M0 ${Hd}V${yBase}`; let x = 0;
        while (x < Wd) { const w = 140 + r() * 160; d += `Q${f1(x + w / 2)} ${f1(yBase - amp * (0.5 + r() * 0.7))} ${f1(x + w)} ${f1(yBase - r() * amp * 0.2)}`; x += w; }
        d += `V${Hd}Z`;
      }
      return `<path d="${d}" fill="${col}" opacity="${op}"/>`;
    };
    const L1 = mix(c.bg2, c.main, 0.35), L2 = mix(c.bg2, c.bg, 0.35), L3 = deep(c.bg, 0.25);
    terrain += layer(0, 170, m === 'wave' ? 18 : 60, L1, 0.55) + layer(1, 196, m === 'wave' ? 14 : 44, L2, 0.85) + layer(2, 222, m === 'wave' ? 10 : 26, L3, 1);
    if (m === 'snowflake') terrain += layer(3, 170, 60, '#ffffff', 0.08);
    if (m === 'petal' && v >= 2) {
      terrain += `<path d="M-10 18C70 30 120 60 170 52C220 44 250 70 300 66" stroke="${deep(c.bg2, 0.35)}" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M120 50C130 30 150 22 170 24M210 54C220 72 240 80 262 78" stroke="${deep(c.bg2, 0.35)}" stroke-width="4" fill="none" stroke-linecap="round"/>`;
      for (let i = 0; i < 14; i++) terrain += motif('petal', 20 + r() * 270, 20 + r() * 70, 0.7 + r() * 0.6, i % 3 ? c.main : lite(c.main, 0.5), c.acc, r() * 70);
    }
    if (m === 'leaf' && v >= 2) for (let i = 0; i < 5; i++) { const x = 40 + i * 140 + r() * 40, y = 190 - r() * 10; terrain += `<path d="M${f1(x)} ${f1(y)}v-30" stroke="${L3}" stroke-width="4"/><circle cx="${f1(x)}" cy="${f1(y - 38)}" r="${f1(14 + r() * 8)}" fill="${L3}"/>`; }
    // falling / floating motif particles
    const pc = [8, 16, 26][v - 1], pm = m === 'wave' ? 'circle' : m;
    for (let i = 0; i < pc; i++) {
      const x = r() * Wd, y = r() * Hd, s = 0.45 + r() * (v === 3 ? 1.1 : 0.8), col = i % 4 === 0 ? c.acc : i % 2 ? c.soft : c.main;
      const shape = pm === 'circle' ? `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(2 + s * 3)}" fill="none" stroke="${c.soft}" stroke-opacity=".6"/>` : motif(pm, x, y, s, col, null, r() * 360, ' opacity=".75"');
      parts += anim && i % 2 === 0 ? `<g class="cu-drift" style="animation-delay:${f1(-r() * 9)}s;animation-duration:${f1(8 + r() * 6)}s">${shape}</g>` : shape;
    }
    if (v === 3) fx = `<rect width="${Wd}" height="${Hd}" fill="${u('sheen')}" class="${anim ? 'cu-sheen' : ''}"/><rect x="1" y="1" width="${Wd - 2}" height="${Hd - 2}" fill="none" stroke="${u('gd')}" stroke-width="2" opacity=".7"/>`;
    const defs = `<defs>${metal(id + 'gd', c.acc)}<linearGradient id="${id}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.bg}"/><stop offset=".55" stop-color="${c.bg2}"/><stop offset="1" stop-color="${mix(c.bg2, c.main, v === 1 ? 0.2 : 0.38)}"/></linearGradient><radialGradient id="${id}glow" cx=".72" cy=".35" r=".6"><stop offset="0" stop-color="${c.main}" stop-opacity="${[0.22, 0.38, 0.5][v - 1]}"/><stop offset="1" stop-color="${c.main}" stop-opacity="0"/></radialGradient><linearGradient id="${id}a1" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${c.main}" stop-opacity="0"/><stop offset=".4" stop-color="${c.main}"/><stop offset=".75" stop-color="${c.hot}"/><stop offset="1" stop-color="${c.hot}" stop-opacity="0"/></linearGradient><linearGradient id="${id}a2" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${c.hot}" stop-opacity="0"/><stop offset=".5" stop-color="${lite(c.main, 0.4)}"/><stop offset="1" stop-color="${c.main}" stop-opacity="0"/></linearGradient><radialGradient id="${id}sun"><stop offset="0" stop-color="#fffbe8"/><stop offset=".55" stop-color="${lite(c.main, 0.35)}"/><stop offset="1" stop-color="${c.main}" stop-opacity=".85"/></radialGradient><radialGradient id="${id}moon" cx=".4" cy=".35"><stop offset="0" stop-color="#fff8e6"/><stop offset="1" stop-color="${lite(c.acc, 0.2)}"/></radialGradient><linearGradient id="${id}sheen" x1="0" y1="0" x2="1" y2=".3"><stop offset=".35" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".13"/><stop offset=".65" stop-color="#fff" stop-opacity="0"/></linearGradient><filter id="${id}blur" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="9"/></filter><linearGradient id="${id}fade" x1="0" y1="0" x2="0" y2="1"><stop offset=".45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></linearGradient></defs>`;
    return `<svg class="cu-banner-svg${anim ? ' cu-banner-anim' : ''}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Wd} ${Hd}" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">${defs}<rect width="${Wd}" height="${Hd}" fill="${u('sky')}"/><rect width="${Wd}" height="${Hd}" fill="${u('glow')}"/>${sky}${terrain}${parts}<rect width="${Wd}" height="${Hd}" fill="${u('fade')}"/>${fx}</svg>`;
  }
  function banner(id, opts) {
    const m = /^(s\d{1,4}|x\d{1,3})-([123])$/.exec(String(id || ''));
    if (!m || !registered.has(keyOf(m[1]))) return '';
    return bannerSvg(keyOf(m[1]), +m[2], opts);
  }
  // A season's hero art for the pass page (its rarest banner, animated where allowed).
  const hero = (n, opts) => { register(n); return bannerSvg(n, 3, opts); };

  /* --- titles (title:s<n>-<i>) --- */
  function title(id) {
    const x = E.byId['title:' + id];
    return x ? { text: T(x.name, x.ru), rarity: window.CURarity ? window.CURarity.of(x) : x.rarity || 'common' } : null;
  }
  function titleHtml(id, cls = '') {
    const t = title(id);
    return t ? `<span class="cu-title-chip cu-rarity-${t.rarity} ${cls}"><span>${esc(t.text)}</span></span>` : '';
  }

  /* --- avatar accessories (part:accessory:40+): drawn inside avatar-art.js's 200×200 portrait --- */
  let accSerial = 0;
  function accessory(index) {
    if (!(index >= ACC_BASE)) return '';
    const coll = index >= COLL_ACC && index < 1000;
    const n = coll ? 'x' + (1 + Math.floor((index - COLL_ACC) / 2)) : 1 + Math.floor((index - ACC_BASE) / 2), j = (index - (coll ? COLL_ACC : ACC_BASE)) % 2;
    if (!registered.has(n)) return '';
    const t = theme(n), c = t.c, m = t.motif, g = 'cua' + index + '_' + ++accSerial;
    if (t.draw && t.draw.acc) { const svg = t.draw.acc(j, g); if (svg) return svg; }
    const defs = `<defs>${metal(g, c.acc)}<radialGradient id="${g}j"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="${lite(c.main, 0.35)}"/><stop offset="1" stop-color="${deep(c.main, 0.3)}"/></radialGradient></defs>`;
    if (j === 0) {
      // Circlet: a thin band along the hairline with a jewel in the middle and two small motifs.
      return `<g>${defs}<path d="M42 62Q100 38 158 62" fill="none" stroke="url(#${g})" stroke-width="4.2" stroke-linecap="round"/><path d="M44 59Q100 36 156 59" fill="none" stroke="${lite(c.acc, 0.6)}" stroke-width="1" stroke-linecap="round" opacity=".7"/>${motif(m, 70, 50.5, 0.62, c.soft, c.acc, -18)}${motif(m, 130, 50.5, 0.62, c.soft, c.acc, 18)}<path d="M100 37L109 47L100 58L91 47Z" fill="url(#${g}j)" stroke="url(#${g})" stroke-width="1.8"/><circle cx="97" cy="44" r="1.6" fill="#fff" opacity=".85"/></g>`;
    }
    // Crown: motif points above the head, gems, a glow.
    let tips = '';
    const xs = [-40, -20, 0, 20, 40];
    xs.forEach((x, i) => { const h = i === 2 ? 30 : i % 2 ? 22 : 16; tips += `<path d="M${100 + x - 8} 40L${100 + x} ${40 - h}L${100 + x + 8} 40Z" fill="url(#${g})" stroke="${deep(c.acc, 0.45)}" stroke-width=".8"/>` + motif(m, 100 + x, 40 - h - 4, i === 2 ? 0.7 : 0.48, i === 2 ? c.soft : lite(c.main, 0.3), c.acc, 0); });
    return `<g>${defs}<ellipse cx="100" cy="30" rx="58" ry="22" fill="${c.main}" opacity=".18"/>${tips}<path d="M50 40Q100 30 150 40L148 50Q100 40 52 50Z" fill="url(#${g})" stroke="${deep(c.acc, 0.45)}" stroke-width=".8"/>${[62, 81, 100, 119, 138].map((x, i) => `<circle cx="${x}" cy="${f1(44 - Math.abs(x - 100) * 0.03)}" r="${i === 2 ? 3.6 : 2.4}" fill="${i === 2 ? c.red : i % 2 ? `url(#${g}j)` : c.soft}" stroke="${deep(c.acc, 0.3)}" stroke-width=".5"/>`).join('')}</g>`;
  }

  /* --- one preview for any season item (pass page, inventory, dialogs) --- */
  function preview(x, opts = {}) {
    if (!x) return '';
    const [kind, id] = [x.id.slice(0, x.id.indexOf(':')), x.id.slice(x.id.indexOf(':') + 1)];
    const card = (st, k) => `<span class="cu-preview-card">${sprite(st, k, '')}</span>`;
    if (kind === 'deck') return `<div class="item-art cu-pass-cards">${card(id, 'p/AS') + card(id, 'p/KH') + card(id, 'p/QD') + card(id, 'p/back')}</div>`;
    if (kind === 'back') return `<div class="item-art cu-pass-cards">${card(id, 'p/back')}</div>`;
    if (kind === 'table') { const tb = table(id); return tb ? `<div class="item-art table cu-material-swatch" style="background-color:${tb.base};background-image:${esc(tb.url)};background-size:256px 256px;border-color:${tb.edge}"></div>` : ''; }
    if (kind === 'frame') return `<div class="item-art cu-pass-frame">${window.CUAvatar ? window.CUAvatar.portrait(E.read().avatar, id, true) : frame(id)}</div>`;
    if (kind === 'banner') return `<div class="item-art cu-pass-banner">${banner(id, { animate: opts.animate })}</div>`;
    if (kind === 'title') return `<div class="item-art cu-pass-title">${titleHtml(id)}</div>`;
    if (kind === 'part' && window.CUAvatar) return `<div class="item-art">${window.CUAvatar.art({ ...E.read().avatar, accessory: x.index })}</div>`;
    return '';
  }

  /* ---------------------------------------------------------------- level-up toast on other pages */
  const SEEN = 'cu-pass-seen';
  let toastQueue = [], toastBusy = false;
  function toastCss() {
    if (document.getElementById('cuPassToastCss')) return;
    const st = document.createElement('style');
    st.id = 'cuPassToastCss';
    st.textContent = '.cu-pass-toast{position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 12px);transform:translateX(-50%);z-index:2147483645;display:flex;align-items:center;gap:12px;width:min(420px,calc(100% - 22px));box-sizing:border-box;padding:12px 14px;border-radius:17px;border:1px solid var(--pt-acc,#e7cd86);background:linear-gradient(135deg,var(--pt-a,#16406a),var(--pt-b,#0a1830));color:#fff8e6;box-shadow:0 10px 34px #000a;font:14px/1.35 system-ui,sans-serif;text-decoration:none;animation:cuPassToastIn .35s ease-out}.cu-pass-toast b.lv{flex:none;display:grid;place-items:center;width:44px;height:44px;border-radius:50%;font-size:18px;color:#1b1406;background:radial-gradient(circle at 35% 30%,#fff6d6,var(--pt-acc,#e7cd86) 60%,#9a7a35);box-shadow:0 0 0 2px #fff3,0 0 18px var(--pt-acc,#e7cd86)}.cu-pass-toast strong{display:block;color:var(--pt-acc,#f3d98f)}.cu-pass-toast small{display:block;opacity:.85}@keyframes cuPassToastIn{from{opacity:0;transform:translate(-50%,-14px)}}@media (prefers-reduced-motion:reduce){.cu-pass-toast{animation:none}}html[data-card-motion=reduced] .cu-pass-toast{animation:none}';
    document.head.append(st);
  }
  function showToast(item) {
    toastQueue.push(item);
    if (toastBusy) return;
    const next = () => {
      const x = toastQueue.shift();
      if (!x) { toastBusy = false; return; }
      toastBusy = true;
      let waited = 0;
      const go = () => {
        if (document.querySelector('.cu-quest-toast') && waited < 20000) { waited += 500; setTimeout(go, 500); return; }
        toastCss();
        const c = theme(x.season).c, a = document.createElement('a');
        a.className = 'cu-pass-toast';
        a.href = 'pass.html';
        a.setAttribute('role', 'status');
        a.setAttribute('aria-live', 'polite');
        a.style.setProperty('--pt-a', c.bg2); a.style.setProperty('--pt-b', c.bg); a.style.setProperty('--pt-acc', c.acc);
        a.innerHTML = `<b class="lv">${x.icon}</b><span><strong>${esc(x.title)}</strong><small>${esc(x.text)}</small></span>`;
        document.body.append(a);
        setTimeout(() => { a.remove(); next(); }, 4800);
      };
      go();
    };
    next();
  }
  function watch() {
    if (!document.body || document.body.classList.contains('pass-page')) return;
    const check = () => {
      let v;
      try { v = info(); } catch (_) { return; }
      if (v.preseason) return;
      let seen = null;
      try { seen = JSON.parse(localStorage.getItem(SEEN) || 'null'); } catch (_) {}
      const cur = { s: v.season, l: v.level, d: v.challenges.filter((c) => c.done).length };
      if (seen && seen.s === cur.s) {
        if (cur.l > seen.l) showToast({ season: v.season, icon: cur.l, title: T('Season pass level ' + cur.l + '!'), text: v.claimable.length ? T('A new reward is ready to claim.') : T('Keep playing to reach the next level.') });
        if (cur.d > seen.d) for (const c of v.challenges.filter((c) => c.done).slice(seen.d)) showToast({ season: v.season, icon: '✓', title: T('Season challenge complete'), text: challengeText(c) + ' · +' + c.xp + ' XP' });
      } else if (seen && seen.s < cur.s) showToast({ season: v.season, icon: '★', title: T('A new season has begun'), text: nameOf(v.theme.name) });
      if (!seen || seen.s !== cur.s || seen.l !== cur.l || seen.d !== cur.d) try { localStorage.setItem(SEEN, JSON.stringify(cur)); } catch (_) {}
    };
    let pending = false;
    const later = () => { if (pending) return; pending = true; setTimeout(() => { pending = false; check(); }, 120); };
    window.addEventListener('cu-economy-change', later);
    window.addEventListener('cu-cloud-applied', later);
    check();
  }

  /* ---------------------------------------------------------------- registration */
  registerFor(E.read());
  E.extend({ slots: ['banner', 'title'], claims: { pass: claim }, hook });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch, { once: true });
  else setTimeout(watch, 0);
  try { if (!document.documentElement.dataset.cardMotion && localStorage.getItem('card-motion-mode') === 'reduced') document.documentElement.dataset.cardMotion = 'reduced'; } catch (_) {}

  window.CUPassArt = { has, sprite, table, frame, banner, hero, title, titleHtml, accessory, preview, theme, motif, defineTheme, COLL_ACC };
  window.CUPass = {
    MAX, XP, GRACE, RARITIES, ACC_BASE, need, levelOf, seasonAt, startOf, endOf, theme, rewards, register, registerFor, info, ensure, fold: foldSlice, hook, claim: claimOp,
    claimHandler: claim, challengeText, gameName, nameOf, itemId, seasonOfId, now,
    setClock(fn) { if (typeof fn === 'function') clock = fn; },
  };
})();

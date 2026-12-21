// Card Universe — mystery boxes and card packs: the shared rules.
// This one file is used by the game (window.CUBoxData, boxes-core.js) and, byte for byte, by the account
// server (backend/boxes/boxes-data.js, required by backend/src/boxes.js), so the odds, the item pools and the
// duplicate rule shown to players are exactly the ones the server rolls with. dev/boxes-check.cjs and
// backend/test/boxes.test.js check that the two copies are identical.
//
// Collections: eight new themes ('x1'…'x8'). Each has 17 items drawn by pass-core.js's procedural art:
//   deck:x<k>               card design            card pack
//   back:x<k>-1, -2         card backs             card pack   (rare, epic)
//   table:x<k>-1, -2        tables                 boxes       (rare, epic)
//   frame:x<k>-1..3         profile frames         boxes       (rare, epic, legendary)
//   banner:x<k>-1..3        profile banners        boxes       (common, rare, mythic: animated)
//   title:x<k>-1..4         titles                 boxes       (common, rare, epic, mythic: animated)
//   part:accessory:<900+2(k-1)+j>  avatar accessories  boxes  (epic circlet, legendary crown)
// Every item is exclusive: never sold in the shop, only found in boxes and packs, and owned for good.
//
// Opening (open()): pay the price, then for each pull roll a rarity with the box's odds (weights out of
// 10 000). The item is picked at random among the items of that rarity the player does NOT own yet, so a box
// never gives a duplicate while that rarity still has new items. Only when every item of the rolled rarity is
// already owned does the pull pay coins back instead (REFUND). A box whose whole pool is owned cannot be opened.
//
// Offline (7.4.3): draw() rolls only the rarities of one future opening. The account server hands a signed-in
// device a few of these sealed draws while it is online; an opening made without a connection must use the
// next one (open(..., {rarities})), so going offline can never re-roll a box. The server checks the opening
// against its draw when the device is back online.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CUBoxData = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const RARITIES = ['common', 'rare', 'epic', 'legendary', 'mythic'];
  const N = (en, ru) => [en, ru];
  const C = (bg, bg2, main, soft, acc, hot, red, ink, paper) => ({ bg, bg2, main, soft, acc, hot, red, ink, paper });
  // c: bg/bg2 backgrounds, main theme colour, soft light tint, acc metal accent, hot second accent,
  // red/ink suit colours, paper card paper (same meaning as the season themes in pass-core.js).
  const COLLECTIONS = [
    { key: 'x1', motif: 'clover', name: N('Lucky Clover', 'Счастливый клевер'), deckRarity: 'epic',
      c: C('#04170f', '#0c3b26', '#3fcf7f', '#e2ffe9', '#f3d27a', '#b8f06b', '#c8323f', '#10261b', '#f6fff8'),
      deck: N('Four-Leaf', 'Четырёхлистник'), back: [N('Clover Lattice', 'Клеверная решётка'), N('Shamrock Glow', 'Сияние трилистника')],
      table: [N('Meadow Felt', 'Луговой фетр'), N('Lucky Velvet', 'Счастливый бархат')],
      acc: [N('Clover Circlet', 'Клеверный обруч'), N('Shamrock Crown', 'Корона трилистника')],
      frame: [N('Clover Ring', 'Клеверное кольцо'), N('Lucky Charm', 'Талисман удачи'), N('Fortune Crown', 'Корона фортуны')],
      banner: [N('Green Hills', 'Зелёные холмы'), N('Rainbow’s End', 'Конец радуги'), N('Pot of Gold', 'Горшочек золота')],
      title: [N('Lucky Draw', 'Удачная сдача'), N('Charmed Player', 'Везунчик'), N('Fortune Finder', 'Искатель удачи'), N('Luck Incarnate', 'Удача во плоти')] },
    { key: 'x2', motif: 'gear', name: N('Clockwork', 'Часовой механизм'), deckRarity: 'legendary',
      c: C('#0d1414', '#1f3a38', '#d9a25a', '#fbe9cf', '#e8c07a', '#5fd1c2', '#b8432f', '#1d1a14', '#fbf6ec'),
      deck: N('Brass Works', 'Латунная мастерская'), back: [N('Cogwheel', 'Шестерёнка'), N('Chronometer', 'Хронометр')],
      table: [N('Copper Plate', 'Медная пластина'), N('Workshop Teal', 'Бирюзовая мастерская')],
      acc: [N('Goggle Band', 'Лента с очками'), N('Gearwork Crown', 'Корона из шестерёнок')],
      frame: [N('Brass Ring', 'Латунное кольцо'), N('Clock Face', 'Циферблат'), N('Grand Mechanism', 'Великий механизм')],
      banner: [N('Workshop', 'Мастерская'), N('Clock Tower', 'Часовая башня'), N('Perpetual Engine', 'Вечный двигатель')],
      title: [N('Tinkerer', 'Умелец'), N('Gear Turner', 'Крутильщик шестерёнок'), N('Master Inventor', 'Великий изобретатель'), N('Keeper of Time', 'Хранитель времени')] },
    { key: 'x3', motif: 'bolt', name: N('Thunder Rush', 'Громовой рывок'), deckRarity: 'epic',
      c: C('#0b0a24', '#26206a', '#ffd23f', '#fff6c9', '#9fe6ff', '#b36bff', '#e0344f', '#17163a', '#fbfbff'),
      deck: N('Stormcaller', 'Повелитель бурь'), back: [N('Static Grid', 'Статическая сетка'), N('Lightning Strike', 'Удар молнии')],
      table: [N('Storm Cloud', 'Грозовая туча'), N('Voltage', 'Напряжение')],
      acc: [N('Spark Circlet', 'Обруч искр'), N('Thunder Crown', 'Громовая корона')],
      frame: [N('Spark Ring', 'Кольцо искр'), N('Storm Halo', 'Грозовой ореол'), N('Thunder Throne', 'Громовой трон')],
      banner: [N('Gathering Storm', 'Надвигающаяся буря'), N('Lightning Plains', 'Равнина молний'), N('Eye of the Storm', 'Око бури')],
      title: [N('Quick Draw', 'Быстрая рука'), N('Spark Starter', 'Искра'), N('Storm Chaser', 'Охотник за бурями'), N('Thunder Sovereign', 'Властелин грома')] },
    { key: 'x4', motif: 'moon', name: N('Moonlit Masquerade', 'Лунный маскарад'), deckRarity: 'legendary',
      c: C('#0e0718', '#2d1747', '#b593ff', '#efe6ff', '#d9dde8', '#ff8ad8', '#c42f63', '#1f1530', '#fbf8ff'),
      deck: N('Masquerade', 'Маскарад'), back: [N('Velvet Mask', 'Бархатная маска'), N('Crescent Lace', 'Кружево полумесяца')],
      table: [N('Midnight Ballroom', 'Полночный бальный зал'), N('Silver Mist', 'Серебристая дымка')],
      acc: [N('Moon Circlet', 'Лунный обруч'), N('Masked Tiara', 'Тиара маскарада')],
      frame: [N('Crescent Ring', 'Кольцо полумесяца'), N('Moonlit Veil', 'Лунная вуаль'), N('Night Court', 'Ночной двор')],
      banner: [N('Night Garden', 'Ночной сад'), N('Masked Ball', 'Бал-маскарад'), N('Blue Moon', 'Голубая луна')],
      title: [N('Night Guest', 'Ночной гость'), N('Masked Stranger', 'Незнакомец в маске'), N('Moon Dancer', 'Лунный танцор'), N('Ruler of the Night', 'Властелин ночи')] },
    { key: 'x5', motif: 'heart', name: N('Royal Hearts', 'Королевские червы'), deckRarity: 'legendary',
      c: C('#1a0509', '#4c0f1d', '#ff5a7a', '#ffe3e9', '#f2c768', '#ff9f6b', '#d0213f', '#2b0d14', '#fff8f9'),
      deck: N('Crimson Court', 'Багряный двор'), back: [N('Heart Lattice', 'Решётка сердец'), N('Ruby Rose', 'Рубиновая роза')],
      table: [N('Rose Velvet', 'Розовый бархат'), N('Crimson Silk', 'Багряный шёлк')],
      acc: [N('Heart Circlet', 'Обруч сердец'), N('Ruby Crown', 'Рубиновая корона')],
      frame: [N('Heart Ring', 'Кольцо сердец'), N('Rose Wreath', 'Венок из роз'), N('Crimson Throne', 'Багряный трон')],
      banner: [N('Rose Garden', 'Розовый сад'), N('Hall of Hearts', 'Зал сердец'), N('Heart of Fire', 'Огненное сердце')],
      title: [N('Kind Heart', 'Доброе сердце'), N('Heart Collector', 'Коллекционер сердец'), N('Heartbreaker', 'Сердцеед'), N('Crimson Royal', 'Багряная особа')] },
    { key: 'x6', motif: 'feather', name: N('Phoenix Plume', 'Перо феникса'), deckRarity: 'mythic',
      c: C('#1c0704', '#521608', '#ff7a2e', '#ffe6cf', '#ffd36b', '#ff3d5e', '#c9261d', '#2c120a', '#fffaf3'),
      deck: N('Phoenix', 'Феникс'), back: [N('Ember Plume', 'Тлеющее перо'), N('Firebird', 'Жар-птица')],
      table: [N('Ash Velvet', 'Пепельный бархат'), N('Phoenix Nest', 'Гнездо феникса')],
      acc: [N('Plume Circlet', 'Обруч с перьями'), N('Phoenix Crown', 'Корона феникса')],
      frame: [N('Feather Ring', 'Кольцо перьев'), N('Flame Wreath', 'Пламенный венок'), N('Rebirth', 'Возрождение')],
      banner: [N('Ember Sky', 'Тлеющее небо'), N('Firebird Flight', 'Полёт жар-птицы'), N('Phoenix Rising', 'Восход феникса')],
      title: [N('Spark', 'Искорка'), N('Rising Flame', 'Восходящее пламя'), N('Unbreakable', 'Несгибаемый'), N('Eternal Phoenix', 'Вечный феникс')] },
    { key: 'x7', motif: 'crystal', name: N('Crystal Cavern', 'Хрустальная пещера'), deckRarity: 'legendary',
      c: C('#041619', '#0d3d44', '#5ff0e0', '#e0fffb', '#c9a6ff', '#7f8cff', '#d33a5b', '#0d2629', '#f4fffe'),
      deck: N('Geode', 'Жеода'), back: [N('Prism Shard', 'Осколок призмы'), N('Amethyst Vein', 'Аметистовая жила')],
      table: [N('Cavern Stone', 'Пещерный камень'), N('Glowing Pool', 'Светящееся озеро')],
      acc: [N('Crystal Circlet', 'Хрустальный обруч'), N('Geode Crown', 'Корона из жеоды')],
      frame: [N('Shard Ring', 'Кольцо осколков'), N('Prism Halo', 'Призматический ореол'), N('Crystal Heart', 'Хрустальное сердце')],
      banner: [N('Cave Mouth', 'Вход в пещеру'), N('Glowing Grotto', 'Сияющий грот'), N('Heart of the Mountain', 'Сердце горы')],
      title: [N('Rock Hound', 'Собиратель камней'), N('Gem Cutter', 'Огранщик'), N('Crystal Seer', 'Хрустальный провидец'), N('Diamond Mind', 'Алмазный разум')] },
    { key: 'x8', motif: 'compass', name: N('Starlit Compass', 'Звёздный компас'), deckRarity: 'mythic',
      c: C('#050b1c', '#112a52', '#5aa8ff', '#e3efff', '#f2c25a', '#6fe3c4', '#cc3346', '#0f1a33', '#f7faff'),
      deck: N('Navigator', 'Штурман'), back: [N('Sea Chart', 'Морская карта'), N('Compass Rose', 'Роза ветров')],
      table: [N('Captain’s Map', 'Карта капитана'), N('Night Voyage', 'Ночное плавание')],
      acc: [N('Explorer Band', 'Повязка исследователя'), N('Navigator Crown', 'Корона штурмана')],
      frame: [N('Compass Ring', 'Кольцо компаса'), N('Astrolabe', 'Астролябия'), N('North Star', 'Полярная звезда')],
      banner: [N('Open Sea', 'Открытое море'), N('Charted Stars', 'Звёздная карта'), N('Edge of the World', 'Край света')],
      title: [N('Deckhand', 'Юнга'), N('Explorer', 'Исследователь'), N('Pathfinder', 'Первопроходец'), N('Legendary Navigator', 'Легендарный штурман')] },
  ];
  const ACC_BASE = 900;
  // Rarity of each slot's items, by index (the deck's rarity is set per collection).
  const SLOT_RARITY = { back: ['rare', 'epic'], table: ['rare', 'epic'], acc: ['epic', 'legendary'], frame: ['rare', 'epic', 'legendary'], banner: ['common', 'rare', 'mythic'], title: ['common', 'rare', 'epic', 'mythic'] };
  const SLOT_KIND = { deck: 'deck', back: 'back', table: 'table', acc: 'part', frame: 'frame', banner: 'banner', title: 'title' };
  const CARD_SLOTS = ['deck', 'back'], BOX_SLOTS = ['table', 'frame', 'banner', 'title', 'acc'];

  function makeItems() {
    const out = [];
    COLLECTIONS.forEach((col, ci) => {
      const k = ci + 1;
      const add = (slot, i, nm, rarity) => {
        const x = { id: '', kind: SLOT_KIND[slot], name: nm[0], ru: nm[1], price: 0, rarity, collection: col.key, slot, pool: CARD_SLOTS.includes(slot) ? 'cards' : 'box' };
        if (slot === 'deck') x.id = 'deck:' + col.key;
        else if (slot === 'acc') { x.index = ACC_BASE + 2 * (k - 1) + i; x.part = 'accessory'; x.id = 'part:accessory:' + x.index; }
        else x.id = slot + ':' + col.key + '-' + (i + 1);
        out.push(x);
      };
      add('deck', 0, col.deck, col.deckRarity);
      for (const slot of ['back', ...BOX_SLOTS]) col[slot].forEach((nm, i) => add(slot, i, nm, SLOT_RARITY[slot][i]));
    });
    return out;
  }
  const ITEMS = makeItems();
  const BY_ID = Object.fromEntries(ITEMS.map((x) => [x.id, x]));
  const POOLS = {};
  for (const x of ITEMS) {
    const p = (POOLS[x.pool] = POOLS[x.pool] || Object.fromEntries(RARITIES.map((r) => [r, []])));
    p[x.rarity].push(x.id);
  }

  // Weights out of 10 000 for each pull. A card pack deals three cards; its third card is always Epic or better.
  const W = (common, rare, epic, legendary, mythic) => ({ common, rare, epic, legendary, mythic });
  const BOXES = [
    { id: 'mystery', pool: 'box', price: 400, name: N('Mystery Box', 'Таинственная шкатулка'),
      text: N('One exclusive item: a table, frame, banner, title or avatar accessory.', 'Один эксклюзивный предмет: стол, рамка, баннер, титул или аксессуар аватара.'),
      pulls: [W(4500, 3300, 1500, 550, 150)] },
    { id: 'royal', pool: 'box', price: 1000, name: N('Royal Box', 'Королевская шкатулка'),
      text: N('One exclusive item, always Rare or better, with much better odds for Legendary and Mythic.', 'Один эксклюзивный предмет, всегда не ниже редкого, с гораздо лучшими шансами на легендарный и мифический.'),
      pulls: [W(0, 4000, 3800, 1500, 700)] },
    { id: 'cards', pool: 'cards', price: 600, name: N('Card Pack', 'Набор карт'),
      text: N('Three cards: new card designs and card backs. The third card is always Epic or better.', 'Три карты: новые дизайны карт и рубашки. Третья карта — всегда эпическая или лучше.'),
      pulls: [W(0, 6000, 2800, 900, 300), W(0, 6000, 2800, 900, 300), W(0, 0, 7000, 2250, 750)] },
  ];
  const BOX = Object.fromEntries(BOXES.map((b) => [b.id, b]));
  // Coins back for a pull whose rarity you already own completely.
  const REFUND = { common: 60, rare: 100, epic: 200, legendary: 300, mythic: 500 };
  const LOG = 12;

  const ownedSet = (s) => new Set(s && Array.isArray(s.owned) ? s.owned.filter((x) => typeof x === 'string') : []);
  // Collection progress of a box's pool: {have, total, rarity: {common: {have, total}, …}, complete}.
  function progress(s, boxId) {
    const b = BOX[boxId];
    if (!b) return null;
    const own = ownedSet(s), pool = POOLS[b.pool], rarity = {};
    let have = 0, total = 0;
    for (const r of RARITIES) {
      const ids = pool[r], h = ids.filter((id) => own.has(id)).length;
      rarity[r] = { have: h, total: ids.length };
      have += h; total += ids.length;
    }
    return { have, total, rarity, complete: have >= total };
  }
  // Chance (0…1) of each rarity for one pull, for the odds sheet.
  function odds(boxId, pull = 0) {
    const b = BOX[boxId], w = b && b.pulls[pull];
    if (!w) return null;
    const sum = RARITIES.reduce((n, r) => n + w[r], 0);
    return Object.fromEntries(RARITIES.map((r) => [r, w[r] / sum]));
  }
  function pick(weights, rand) {
    const sum = RARITIES.reduce((n, r) => n + weights[r], 0);
    let x = rand(sum);
    for (const r of RARITIES) { if (x < weights[r]) return r; x -= weights[r]; }
    return RARITIES[RARITIES.length - 1];
  }
  // The rarities of one opening of a box, one per pull, rolled with the box's odds (a sealed offline draw).
  function draw(boxId, rand) {
    const b = BOX[boxId];
    return b ? b.pulls.map((w) => pick(w, rand)) : null;
  }
  // Whether rarities is a possible draw of the box: one known rarity per pull, each with a chance above 0.
  function validDraw(boxId, rarities) {
    const b = BOX[boxId];
    return !!b && Array.isArray(rarities) && rarities.length === b.pulls.length && rarities.every((r, i) => RARITIES.includes(r) && b.pulls[i][r] > 0);
  }
  // Open one box on the economy save s (the parsed cu-economy-v1 object; not changed). rand(n) must return a
  // uniformly random whole number from 0 to n−1. Returns {ok:true, state, results, cost, refund} where state is
  // the new save and results lists each pull as {id, rarity} (a new item) or {rarity, refund} (coins back);
  // or {ok:false, code, message}. opts.rarities: use these rarities (a sealed draw) instead of rolling them;
  // opts.id: the opening's id, kept in the log entry.
  function open(s, boxId, rand, now = 0, opts = {}) {
    const b = BOX[boxId];
    const fail = (code, message) => ({ ok: false, code, message });
    if (!b) return fail('unknown', 'This box is not available.');
    const forced = opts && opts.rarities;
    if (forced && !validDraw(boxId, forced)) return fail('unknown', 'This box is not available.');
    if (!s || typeof s !== 'object' || s.version !== 1) return fail('invalid', 'Your save could not be read.');
    const coins = s.coins;
    if (!Number.isSafeInteger(coins) || coins < 0) return fail('invalid', 'Invalid coin balance. Check your account save.');
    const own = ownedSet(s);
    if (progress(s, boxId).complete) return fail('complete', 'You already own everything from this box.');
    if (coins < b.price) return fail('coins', 'Not enough coins.');
    const results = [], added = [];
    let refund = 0;
    for (const [i, w] of b.pulls.entries()) {
      const rarity = forced ? forced[i] : pick(w, rand), fresh = POOLS[b.pool][rarity].filter((id) => !own.has(id));
      if (fresh.length) {
        const id = fresh[rand(fresh.length)];
        own.add(id); added.push(id); results.push({ id, rarity });
      } else {
        refund += REFUND[rarity]; results.push({ rarity, refund: REFUND[rarity] });
      }
    }
    const next = { ...s, coins: coins - b.price + refund, owned: [...(Array.isArray(s.owned) ? s.owned : []), ...added] };
    const old = s.boxes && typeof s.boxes === 'object' && !Array.isArray(s.boxes) ? s.boxes : {};
    const n = old.n && typeof old.n === 'object' && !Array.isArray(old.n) ? { ...old.n } : {};
    n[boxId] = (Number.isSafeInteger(n[boxId]) && n[boxId] >= 0 ? n[boxId] : 0) + 1;
    const log = (Array.isArray(old.log) ? old.log : []).filter((e) => e && typeof e === 'object').slice(-(LOG - 1));
    log.push({ b: boxId, t: Number.isSafeInteger(now) ? now : 0, r: results.map((x) => (x.id ? x.id : '+' + x.refund)), ...(opts && typeof opts.id === 'string' ? { i: opts.id } : {}) });
    next.boxes = { ...old, v: 1, n, log };
    return { ok: true, state: next, results, cost: b.price, refund };
  }
  return { RARITIES, COLLECTIONS, ITEMS, BY_ID, POOLS, BOXES, BOX, REFUND, ACC_BASE, progress, odds, open, draw, validDraw };
});

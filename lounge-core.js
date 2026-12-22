/* Card Universe 7.10: your own lounge and pets at the table (window.CULounge).

   Pets: a small companion (cat, puppy, bunny, fox, penguin, panda, owl or dragon) sits by your cards on the game pages,
   reacts to your plays and to the end of every match, and levels up as you play (XP from finished matches, custom
   games and daily puzzles, plus one treat a day). Levels unlock tricks, accessories, coins and two titles.

   Lounge: a room each player decorates with a room theme, furniture, three framed card backs, a trophy shelf
   (achievement sets), a banner, a title plaque and a table. Friends visit it: by a QR code or a pasted code (no internet:
   the whole lounge is in the code), in a party room (online or nearby, the lounge travels with the player's look), or
   from the Friends page (online: the account server keeps the latest copy, see backend/src/social-api.js).

   Everything is in the economy save (cu-economy-v1), so it works without internet and goes with the account:
     s.pets   = {v:1, active:<pet id>|'', list:{<pet id>:{xp, name, acc, paid}}, treat:<date>, treats:n}
                paid = the highest level whose reward was paid; acc = the accessory worn ('' = none)
     s.lounge = {v:1, theme, wall:[3 ids], shelf:[5 set ids], decor:[4 ids], banner, title, table, seen:[codes]}
   Pets, room themes and furniture are catalog items (pet:<id>, room:<id>, decor:<id>) bought with coins, so ownership
   and coins merge like any purchase. cloud-sync.js calls CULounge.merge for the two slices.
   economy.js loads this file right after itself on every page. */
(() => {
  'use strict';
  const E = window.CUEconomy;
  if (!E || !E.extend || window.CULounge) return;
  const L = (s) => (window.CardLocales && CardLocales.t ? CardLocales.t(String(s)) : String(s));
  const fill = (s, ...a) => a.reduce((t, v, i) => t.split('{' + i + '}').join(String(v)), s);
  const tr = (s, ...a) => L(fill(s, ...a));
  const esc = (v) => String(v).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const today = () => E.day();
  const nat = (v) => (Number.isSafeInteger(v) && v >= 0 ? Math.min(v, 1e9) : 0);
  const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
  const cleanName = (v, max = 14) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f<>&"'`\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '');

  /* ---------- pets ---------- */
  // c: colours [body, belly, dark detail, ear inside / accent]
  const PETS = [
    { id: 'cat', name: 'Cat', price: 300, rarity: 'common', pet: 'Mittens', c: ['#f2a65a', '#fff1df', '#c4682b', '#ffb3c1'] },
    { id: 'puppy', name: 'Puppy', price: 300, rarity: 'common', pet: 'Buddy', c: ['#c98b55', '#f6e2c8', '#6b4226', '#8a5a36'] },
    { id: 'bunny', name: 'Bunny', price: 300, rarity: 'common', pet: 'Clover', c: ['#f4f1ee', '#ffffff', '#b9aea6', '#ffb3c6'] },
    { id: 'fox', name: 'Fox', price: 600, rarity: 'rare', pet: 'Rusty', c: ['#ee7a35', '#fff5ea', '#3b2a22', '#ffd2b5'] },
    { id: 'penguin', name: 'Penguin', price: 800, rarity: 'rare', pet: 'Pebble', c: ['#2e3647', '#ffffff', '#1b2130', '#ffa23a'] },
    { id: 'panda', name: 'Panda', price: 900, rarity: 'legendary', pet: 'Bamboo', c: ['#ffffff', '#ffffff', '#24262c', '#24262c'] },
    { id: 'owl', name: 'Owl', price: 1000, rarity: 'legendary', pet: 'Hoot', c: ['#9a7350', '#efdcbc', '#5c4130', '#ffb23f'] },
    { id: 'dragon', name: 'Dragon', price: 1500, rarity: 'mythic', pet: 'Ember', c: ['#4fb873', '#f8eaa6', '#2c7a4b', '#f5c851'] },
  ];
  const PET = Object.fromEntries(PETS.map((p) => [p.id, p]));
  const STARTERS = ['cat', 'puppy', 'bunny'];
  const MAX_LEVEL = 30;
  // XP to go from level n to n+1.
  const stepXp = (n) => 50 + 25 * (n - 1);
  const levelOf = (xp) => { let n = 1, left = nat(xp); while (n < MAX_LEVEL && left >= stepXp(n)) { left -= stepXp(n); n++; } return { level: n, into: left, need: n < MAX_LEVEL ? stepXp(n) : 0 }; };
  const xpAt = (level) => { let t = 0; for (let n = 1; n < level; n++) t += stepXp(n); return t; };
  const XP = { match: 10, win: 10, puzzle: 5, treat: 25 };
  // Accessories, tricks and coins by level. The dragon, the owl and every pet share the same path.
  const ACCESSORIES = [
    { id: 'bow', level: 3, name: 'Bow' },
    { id: 'scarf', level: 5, name: 'Scarf' },
    { id: 'party', level: 8, name: 'Party hat' },
    { id: 'shades', level: 12, name: 'Sunglasses' },
    { id: 'crown', level: 15, name: 'Crown' },
    { id: 'star', level: 20, name: 'Star glow' },
    { id: 'rainbow', level: 30, name: 'Rainbow glow' },
  ];
  const FESTIVE = { id: 'santa', name: 'Santa hat' };
  const TRICKS = [
    { id: 'hop', level: 1, name: 'Hop' },
    { id: 'spin', level: 2, name: 'Spin' },
    { id: 'jump', level: 4, name: 'Big jump' },
    { id: 'dance', level: 7, name: 'Dance' },
    { id: 'flip', level: 10, name: 'Backflip' },
  ];
  const LEVEL_COINS = { 5: 100, 10: 200, 15: 300, 20: 500, 25: 600, 30: 1000 };
  const TITLES = { 10: 'title:cu-pet-pal', 30: 'title:cu-pet-whisperer' };
  const festive = (d = today()) => { const md = d.slice(5); return md >= '12-22' || md <= '01-07'; };

  /* ---------- lounge ---------- */
  const THEMES = [
    { id: 'cabin', name: 'Cozy Cabin', price: 0, rarity: 'common' },
    { id: 'garden', name: 'Garden Terrace', price: 400, rarity: 'rare' },
    { id: 'casino', name: 'Casino Night', price: 500, rarity: 'rare' },
    { id: 'winter', name: 'Winter Lodge', price: 600, rarity: 'epic' },
    { id: 'cruise', name: 'Ocean Liner', price: 700, rarity: 'epic' },
    { id: 'arcade', name: 'Neon Arcade', price: 900, rarity: 'legendary' },
    { id: 'royal', name: 'Royal Hall', price: 1000, rarity: 'legendary' },
    { id: 'space', name: 'Starship', price: 1400, rarity: 'mythic' },
  ];
  const THEME = Object.fromEntries(THEMES.map((t) => [t.id, t]));
  const DECOR = [
    { id: 'plant', icon: '🪴', name: 'Potted plant', price: 150 },
    { id: 'candles', icon: '🕯️', name: 'Candles', price: 150 },
    { id: 'teddy', icon: '🧸', name: 'Teddy bear', price: 200 },
    { id: 'vase', icon: '🏺', name: 'Vase', price: 250 },
    { id: 'globe', icon: '🌍', name: 'Globe', price: 300 },
    { id: 'books', icon: '📚', name: 'Book stack', price: 300 },
    { id: 'sofa', icon: '🛋️', name: 'Sofa', price: 350 },
    { id: 'easel', icon: '🎨', name: 'Easel', price: 350 },
    { id: 'guitar', icon: '🎸', name: 'Guitar', price: 400 },
    { id: 'snowman', icon: '☃️', name: 'Snowman', price: 400 },
    { id: 'clock', icon: '🕰️', name: 'Mantel clock', price: 450 },
    { id: 'ship', icon: '⛵', name: 'Ship model', price: 500 },
    { id: 'aquarium', icon: '🐠', name: 'Aquarium', price: 600 },
    { id: 'disco', icon: '🪩', name: 'Disco ball', price: 650 },
    { id: 'piano', icon: '🎹', name: 'Piano', price: 700 },
    { id: 'slots', icon: '🎰', name: 'Slot machine', price: 800 },
    { id: 'statue', icon: '🗿', name: 'Stone statue', price: 900 },
    { id: 'tree', icon: '🎄', name: 'Christmas tree', price: 0, festive: true, rarity: 'epic' },
  ];
  const DECOR_BY = Object.fromEntries(DECOR.map((d) => [d.id, d]));
  const WALL = 3, SHELF = 5, SPOTS = 4;

  E.extend({
    items: [
      ...PETS.map((p) => ({ id: 'pet:' + p.id, kind: 'pet', name: p.name, price: p.price, rarity: p.rarity })),
      ...THEMES.filter((t) => t.price).map((t) => ({ id: 'room:' + t.id, kind: 'room', name: t.name, price: t.price, rarity: t.rarity })),
      ...DECOR.map((d) => (d.festive
        ? { id: 'decor:' + d.id, kind: 'decor', name: d.name, price: 0, exclusive: ['Winter Festival · free in your lounge', 'Зимний фестиваль · бесплатно в гостиной'], rarity: d.rarity }
        : { id: 'decor:' + d.id, kind: 'decor', name: d.name, price: d.price })),
      { id: 'title:cu-pet-pal', kind: 'title', name: 'Pet Pal', ru: 'Друг питомцев', price: 0, exclusive: ['Pets · a pet at level 10', 'Питомцы · питомец 10-го уровня'], rarity: 'epic' },
      { id: 'title:cu-pet-whisperer', kind: 'title', name: 'Pet Whisperer', ru: 'Заклинатель питомцев', price: 0, exclusive: ['Pets · a pet at level 30', 'Питомцы · питомец 30-го уровня'], rarity: 'mythic' },
    ],
  });

  /* ---------- achievements ---------- */
  E.addAchievements?.({ id: 'pets-lounge', category: 'lounge', group: ['Lounge & pets', 'Гостиная и питомцы'], icon: '🐾', name: 'Pets & lounge', ru: 'Питомцы и гостиная',
    steps: [{ metric: 'petLevel', target: 3 }, { metric: 'petTreats', target: 3 }, { metric: 'loungeItems', target: 5 }],
    lines: [
      { metric: 'petLevel', targets: [2, 5, 10, 15, 20, 25, 30], name: 'Pet trainer', ru: 'Дрессировщик', icon: '🐾', desc: ['Raise a pet to level {n}.', 'Вырастите питомца до уровня {n}.'] },
      { metric: 'petsAdopted', targets: [1, 2, 4, 6, 8], name: 'Animal friend', ru: 'Друг животных', icon: '🐱', desc: ['Adopt {n} pets.', 'Заведите питомцев: {n}.'] },
      { metric: 'petTreats', targets: [1, 7, 30, 100], name: 'Treat giver', ru: 'Угощающий', icon: '🍪', desc: ['Give your pet a treat on {n} days.', 'Угостите питомца. Дней: {n}.'] },
      { metric: 'loungeItems', targets: [3, 8, 14], name: 'Decorator', ru: 'Декоратор', icon: '🛋️', desc: ['Show {n} things in your lounge.', 'Покажите в гостиной предметы: {n}.'] },
      { metric: 'loungeVisits', targets: [1, 3, 10, 25], name: 'Good guest', ru: 'Хороший гость', icon: '🏠', desc: ['Visit {n} friends’ lounges.', 'Побывайте в гостиных друзей: {n}.'] },
    ] });

  /* ---------- the save slices ---------- */
  const idOk = (v) => typeof v === 'string' && /^[a-z]+:[a-z0-9:-]{1,40}$/.test(v);
  function cleanPets(p) {
    if (!p || typeof p !== 'object' || p.v !== 1) return null;
    const list = {};
    for (const [k, x] of Object.entries(obj(p.list))) {
      if (!PET[k] || !x || typeof x !== 'object') continue;
      list[k] = { xp: nat(x.xp), name: cleanName(x.name), acc: typeof x.acc === 'string' && /^[a-z]{0,10}$/.test(x.acc) ? x.acc : '', paid: Math.min(MAX_LEVEL, nat(x.paid)) };
    }
    return { v: 1, active: PET[p.active] && list[p.active] ? p.active : Object.keys(list)[0] || '', list, treat: typeof p.treat === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.treat) ? p.treat : '', treats: nat(p.treats) };
  }
  const emptyPets = () => ({ v: 1, active: '', list: {}, treat: '', treats: 0 });
  function pets(s) { const p = cleanPets(s.pets) || emptyPets(); s.pets = p; return p; }
  function cleanLounge(x) {
    if (!x || typeof x !== 'object' || x.v !== 1) return null;
    const list = (a, n, ok) => Array.from({ length: n }, (_, i) => (Array.isArray(a) && typeof a[i] === 'string' && ok(a[i]) ? a[i] : ''));
    return {
      v: 1,
      theme: THEME[x.theme] ? x.theme : 'cabin',
      wall: list(x.wall, WALL, idOk),
      shelf: list(x.shelf, SHELF, (v) => /^[a-z0-9-]{2,40}$/.test(v)),
      decor: list(x.decor, SPOTS, (v) => !!DECOR_BY[v]),
      banner: idOk(x.banner) ? x.banner : '',
      title: idOk(x.title) ? x.title : '',
      table: idOk(x.table) ? x.table : '',
      seen: Array.isArray(x.seen) ? x.seen.filter((v) => typeof v === 'string' && /^[A-Za-z0-9_-]{2,40}$/.test(v)).slice(-40) : [],
    };
  }
  function lounge(s) {
    const x = cleanLounge(s.lounge) || { v: 1, theme: 'cabin', wall: ['', '', ''], shelf: ['', '', '', '', ''], decor: ['', '', '', ''], banner: '', title: '', table: '', seen: [] };
    s.lounge = x;
    return x;
  }

  /* ---------- pet progress ---------- */
  let queue = []; // reactions for the table pet after the save is written
  function react(kind, detail) { queue.push({ kind, ...detail }); clearTimeout(react.t); react.t = setTimeout(flush, 0); }
  function flush() { const q = queue; queue = []; for (const x of q) try { window.dispatchEvent(new CustomEvent('cu-pet-react', { detail: x })); } catch (_) {} }
  const merge2 = (out, r) => { if (r) { out.completed.push(...(r.completed || [])); out.unlocked.push(...(r.unlocked || [])); } };
  // Adds XP to the active pet and pays what its new levels give. Returns {completed, unlocked}.
  function addXp(s, amount, why) {
    const out = { completed: [], unlocked: [] }, p = pets(s), id = p.active, x = id && p.list[id];
    if (!x || !(amount > 0)) return out;
    const before = levelOf(x.xp).level;
    x.xp = Math.min(xpAt(MAX_LEVEL), x.xp + amount);
    const after = levelOf(x.xp).level;
    for (let n = Math.max(before, x.paid) + 1; n <= after; n++) {
      x.paid = n;
      const coins = LEVEL_COINS[n] || 0, title = TITLES[n], acc = ACCESSORIES.find((a) => a.level === n), trick = TRICKS.find((t) => t.level === n);
      if (coins) s.coins += coins;
      const bits = [];
      if (acc) bits.push(tr('New look: {0}', L(acc.name)));
      if (trick) bits.push(tr('New trick: {0}', L(trick.name)));
      if (title && !s.owned.includes(title)) { s.owned.push(title); bits.push(L('New title') + ': ' + L(E.byId[title]?.name || '')); }
      out.completed.push({ period: 'pet', label: 'Your pet', title: 'Level up!', id: 'pet-' + id + '-' + n, text: tr('{0} is now level {1}', petName(id, x), n) + (bits.length ? ' · ' + bits.join(' · ') : ''), reward: coins, auto: true });
    }
    merge2(out, E.achEvent(s, { kind: 'max', metric: 'petLevel', value: Math.max(...Object.values(p.list).map((v) => levelOf(v.xp).level)) }));
    react(why, { xp: amount, level: after, up: after > before });
    return out;
  }
  E.extend({
    hook: (s, ev) => {
      if (!ev) return null;
      if (ev.kind === 'match' || ev.kind === 'custom') return addXp(s, XP.match + (ev.won ? XP.win : 0), ev.won ? 'win' : 'loss');
      if (ev.kind === 'puzzle') return addXp(s, XP.puzzle, 'puzzle');
      return null;
    },
  });
  const petName = (id, x) => (x && x.name) || PET[id]?.pet || L(PET[id]?.name || '');
  // Adopts a pet: the first starter is free, any other costs its price (a catalog item, so coins merge like a purchase).
  function adopt(id, name) {
    const def = PET[id];
    if (!def) return { ok: false, reason: 'unknown' };
    const s = E.state(), p = pets(s), own = s.owned.includes('pet:' + id);
    const free = !Object.keys(p.list).length && !s.owned.some((x) => x.startsWith('pet:')) && STARTERS.includes(id);
    if (!own && !free) {
      if (s.coins < def.price) return { ok: false, reason: 'coins', need: def.price - s.coins };
      s.coins -= def.price;
    }
    if (!own) s.owned.push('pet:' + id);
    if (!p.list[id]) p.list[id] = { xp: 0, name: cleanName(name) || def.pet, acc: '', paid: 1 };
    p.active = id;
    const out = { completed: [], unlocked: [] };
    merge2(out, E.achEvent(s, { kind: 'max', metric: 'petsAdopted', value: Object.keys(p.list).length }));
    E.write(s);
    E.notifyReward?.(out);
    return { ok: true, free };
  }
  function choose(id) { const s = E.state(), p = pets(s); if (!p.list[id]) return false; p.active = id; E.write(s); return true; }
  function rename(id, name) { const s = E.state(), p = pets(s), n = cleanName(name); if (!p.list[id] || !n) return false; p.list[id].name = n; E.write(s); return true; }
  function wear(id, acc) {
    const s = E.state(), p = pets(s), x = p.list[id];
    if (!x) return false;
    if (acc && !accessories(x.xp).some((a) => a.id === acc)) return false;
    x.acc = acc || '';
    E.write(s);
    return true;
  }
  const accessories = (xp) => { const lv = levelOf(xp).level; return [...ACCESSORIES.filter((a) => a.level <= lv), ...(festive() ? [FESTIVE] : [])]; };
  const tricks = (xp) => TRICKS.filter((t) => t.level <= levelOf(xp).level);
  function treat() {
    const s = E.state(), p = pets(s);
    if (!p.active || p.treat === today()) return { ok: false };
    p.treat = today();
    p.treats++;
    const out = addXp(s, XP.treat, 'treat');
    merge2(out, E.achEvent(s, { kind: 'add', metric: 'petTreats', n: 1 }));
    E.write(s);
    E.notifyReward?.(out);
    return { ok: true };
  }
  function petInfo(s = E.read()) {
    const p = cleanPets(s.pets) || emptyPets();
    const list = Object.entries(p.list).map(([id, x]) => ({ id, ...x, name: petName(id, x), def: PET[id], ...levelOf(x.xp), accessories: accessories(x.xp), tricks: tricks(x.xp) }));
    const owned = new Set(s.owned || []);
    return {
      active: p.active, list, treatReady: !!p.active && p.treat !== today(), treats: p.treats,
      firstFree: !list.length && !(s.owned || []).some((x) => x.startsWith('pet:')),
      shop: PETS.map((d) => ({ ...d, owned: owned.has('pet:' + d.id) || !!p.list[d.id] })),
    };
  }
  const activePet = (s = E.read()) => { const i = petInfo(s); return i.list.find((x) => x.id === i.active) || null; };

  /* ---------- pet art ----------
     One SVG per pet (viewBox 0 0 120 120): ears, tail and wings behind, body, head, face, then the accessory. CSS in
     lounge.css animates the classes (pt-eye blinks, pt-tail wags, the whole pet breathes, hops and spins). */
  function petSvg(kind, opts = {}) {
    const d = PET[kind] || PET.cat, [B, W, D, A] = d.c, acc = opts.acc || '', lv = opts.level || 1;
    const k = kind;
    let back = '', ears = '', face = '', extra = '';
    // Tails and wings (behind the body).
    if (k === 'cat') back += `<path class="pt-tail" d="M84 96c16 2 22-10 18-22-2-6 4-8 6-3 6 16-4 34-24 31z" fill="${B}"/><path class="pt-tail" d="M101 77c2-5 7-5 7 1" stroke="${D}" stroke-width="3" fill="none" opacity=".5"/>`;
    if (k === 'puppy') back += `<path class="pt-tail" d="M84 92c10-4 14-14 12-22 3 0 7 4 6 10-1 10-8 16-17 16z" fill="${B}"/>`;
    if (k === 'bunny') back += `<circle class="pt-tail" cx="87" cy="98" r="8" fill="${W}" stroke="#e9e2dc"/>`;
    if (k === 'fox') back += `<path class="pt-tail" d="M82 98c22 4 34-14 26-30-6 2-6 10-14 14-6 3-12 8-12 16z" fill="${B}"/><path class="pt-tail" d="M104 70c5 4 6 9 4 13-3-1-6-4-6-8z" fill="${W}"/>`;
    if (k === 'panda') back += `<circle class="pt-tail" cx="86" cy="100" r="5" fill="${D}"/>`;
    if (k === 'dragon') back += `<path class="pt-wing" d="M40 76C22 60 10 64 8 74c8-2 12 2 14 8 4-4 10-2 12 4z" fill="${A}" stroke="${D}" stroke-width="1.5"/><path class="pt-wing pt-wing-r" d="M80 76c18-16 30-12 32-2-8-2-12 2-14 8-4-4-10-2-12 4z" fill="${A}" stroke="${D}" stroke-width="1.5"/><path class="pt-tail" d="M84 100c14 2 22-4 24-14l6 2-4-8-6 4 2 2c-2 8-10 12-22 10z" fill="${B}"/>`;
    if (k === 'owl') back += `<ellipse cx="34" cy="86" rx="9" ry="16" fill="${D}" transform="rotate(14 34 86)"/><ellipse cx="86" cy="86" rx="9" ry="16" fill="${D}" transform="rotate(-14 86 86)"/>`;
    if (k === 'penguin') back += `<ellipse cx="33" cy="84" rx="7" ry="15" fill="${D}" transform="rotate(22 33 84)"/><ellipse cx="87" cy="84" rx="7" ry="15" fill="${D}" transform="rotate(-22 87 84)"/>`;
    // Ears (behind the head).
    if (k === 'cat') ears = `<path d="M36 40 38 14 58 30z" fill="${B}"/><path d="M84 40 82 14 62 30z" fill="${B}"/><path d="M40 34 41 21 51 30z" fill="${A}"/><path d="M80 34 79 21 69 30z" fill="${A}"/>`;
    if (k === 'puppy') ears = `<ellipse class="pt-ear" cx="35" cy="48" rx="9" ry="17" fill="${A}" transform="rotate(18 35 48)"/><ellipse class="pt-ear pt-ear-r" cx="85" cy="48" rx="9" ry="17" fill="${A}" transform="rotate(-18 85 48)"/>`;
    if (k === 'bunny') ears = `<ellipse class="pt-ear" cx="47" cy="16" rx="8" ry="22" fill="${B}" transform="rotate(-8 47 16)" stroke="#e7ded6"/><ellipse cx="47" cy="17" rx="4" ry="15" fill="${A}" transform="rotate(-8 47 17)"/><ellipse class="pt-ear pt-ear-r" cx="73" cy="16" rx="8" ry="22" fill="${B}" transform="rotate(8 73 16)" stroke="#e7ded6"/><ellipse cx="73" cy="17" rx="4" ry="15" fill="${A}" transform="rotate(8 73 17)"/>`;
    if (k === 'fox') ears = `<path d="M33 42 34 10 58 30z" fill="${B}"/><path d="M87 42 86 10 62 30z" fill="${B}"/><path d="M37 35 38 18 50 30z" fill="${D}"/><path d="M83 35 82 18 70 30z" fill="${D}"/>`;
    if (k === 'panda') ears = `<circle cx="38" cy="30" r="9" fill="${D}"/><circle cx="82" cy="30" r="9" fill="${D}"/>`;
    if (k === 'owl') ears = `<path d="M36 34 34 16 50 28z" fill="${D}"/><path d="M84 34 86 16 70 28z" fill="${D}"/>`;
    if (k === 'dragon') ears = `<path d="M44 32 40 10 52 28z" fill="${A}" stroke="${D}" stroke-width="1"/><path d="M76 32 80 10 68 28z" fill="${A}" stroke="${D}" stroke-width="1"/><path d="M60 26 56 18 60 12 64 18z" fill="${D}"/>`;
    // Body, belly and feet.
    const body = `<ellipse cx="60" cy="88" rx="28" ry="22" fill="${B}"/>` +
      (k === 'panda' ? `<ellipse cx="60" cy="90" rx="28" ry="12" fill="${D}" opacity=".9"/><ellipse cx="60" cy="86" rx="16" ry="12" fill="${W}"/>` : `<ellipse cx="60" cy="92" rx="17" ry="14" fill="${W}"/>`) +
      (k === 'dragon' ? `<path d="M47 86h26M46 93h28M48 100h24" stroke="${A}" stroke-width="2" opacity=".7"/>` : '') +
      `<ellipse cx="46" cy="107" rx="9" ry="5" fill="${k === 'penguin' || k === 'owl' ? A : k === 'panda' ? D : B}" stroke="rgba(0,0,0,.12)"/><ellipse cx="74" cy="107" rx="9" ry="5" fill="${k === 'penguin' || k === 'owl' ? A : k === 'panda' ? D : B}" stroke="rgba(0,0,0,.12)"/>` +
      (k === 'penguin' || k === 'owl' ? '' : `<ellipse cx="37" cy="88" rx="6" ry="9" fill="${k === 'panda' ? D : B}" stroke="rgba(0,0,0,.08)" transform="rotate(20 37 88)"/><ellipse cx="83" cy="88" rx="6" ry="9" fill="${k === 'panda' ? D : B}" stroke="rgba(0,0,0,.08)" transform="rotate(-20 83 88)"/>`);
    // Head.
    let head = `<circle cx="60" cy="52" r="27" fill="${B}"/>`;
    if (k === 'penguin') head += `<path d="M60 34c-14 0-22 10-22 20 0 10 10 16 22 16s22-6 22-16c0-10-8-20-22-20z" fill="${W}"/>`;
    if (k === 'fox') head += `<path d="M34 58c8 12 18 16 26 16s18-4 26-16c-8 4-16 2-26-4-10 6-18 8-26 4z" fill="${W}"/>`;
    if (k === 'cat') head += `<path d="M52 27l2 7M60 25v8M68 27l-2 7" stroke="${D}" stroke-width="2.4" stroke-linecap="round" opacity=".55"/>`;
    if (k === 'owl') head += `<path d="M60 40c-6-8-20-8-24 2 6-2 14 0 24 8 10-8 18-10 24-8-4-10-18-10-24-2z" fill="${W}" opacity=".7"/>`;
    // Eyes.
    const eye = (x) => (k === 'owl'
      ? `<circle cx="${x}" cy="53" r="10" fill="#fff" stroke="${D}" stroke-width="2"/><g class="pt-eye"><circle cx="${x}" cy="54" r="5.2" fill="#1d1d24"/><circle cx="${x + 1.6}" cy="52" r="1.7" fill="#fff"/></g>`
      : (k === 'panda' ? `<ellipse cx="${x}" cy="55" rx="8" ry="10" fill="${D}" transform="rotate(${x < 60 ? 25 : -25} ${x} 55)"/>` : '') +
        `<g class="pt-eye"><ellipse cx="${x}" cy="54" rx="4.4" ry="5.4" fill="${k === 'panda' ? '#fff' : '#1d1d24'}"/>${k === 'panda' ? `<circle cx="${x}" cy="54.5" r="2.6" fill="#1d1d24"/>` : ''}<circle cx="${x + 1.5}" cy="52.2" r="1.5" fill="#fff"/></g>`);
    face += eye(49) + eye(71);
    face += `<ellipse cx="42" cy="63" rx="5" ry="3" fill="#ff8fa3" opacity="${k === 'penguin' || k === 'panda' ? 0.45 : 0.55}"/><ellipse cx="78" cy="63" rx="5" ry="3" fill="#ff8fa3" opacity="${k === 'penguin' || k === 'panda' ? 0.45 : 0.55}"/>`;
    // Nose and mouth.
    if (k === 'penguin' || k === 'owl') face += `<path class="pt-mouth" d="M55 61h10l-5 7z" fill="${A}"/>`;
    else if (k === 'dragon') face += `<circle cx="56" cy="61" r="1.2" fill="${D}"/><circle cx="64" cy="61" r="1.2" fill="${D}"/><path class="pt-mouth" d="M53 65q7 5 14 0" stroke="${D}" stroke-width="2" fill="none" stroke-linecap="round"/>`;
    else face += `<path d="M57 60h6l-3 3z" fill="${k === 'cat' || k === 'bunny' ? '#ff8fa3' : '#2a2023'}"/><path class="pt-mouth" d="M54 64q3 3 6 0q3 3 6 0" stroke="#2a2023" stroke-width="1.6" fill="none" stroke-linecap="round"/>` +
      (k === 'cat' ? `<path d="M36 60h-9M36 64l-8 2M84 60h9M84 64l8 2" stroke="${D}" stroke-width="1" opacity=".5"/>` : '');
    // Accessory.
    let top = '';
    if (acc === 'bow') top = `<g transform="translate(80 30) rotate(18)"><path d="M0 0-11-7v14zM0 0 11-7v14z" fill="#e63950"/><circle r="3.4" fill="#c21d38"/></g>`;
    if (acc === 'scarf') top = `<path d="M37 70q23 10 46 0v7q-23 10-46 0z" fill="#2aa198"/><path d="M73 74l4 16 7-2-3-14z" fill="#2aa198"/><path d="M41 73q19 8 38 0" stroke="#fff" stroke-width="1.4" stroke-dasharray="3 3" opacity=".7"/>`;
    if (acc === 'party') top = `<g transform="translate(60 26) rotate(-10)"><path d="M-10 4 0-22 10 4z" fill="#7c4dff"/><path d="M-6-6 6-2M-3-14 4-11" stroke="#ffd54f" stroke-width="2.4"/><circle cy="-23" r="3.6" fill="#ff5c8a"/></g>`;
    if (acc === 'shades') top = `<path d="M38 50h20v6c0 4-3 6-10 6s-10-2-10-6zM62 50h20v6c0 4-3 6-10 6s-10-2-10-6z" fill="#111" opacity=".92"/><path d="M58 52h4" stroke="#111" stroke-width="2"/><path d="M42 52l5 0" stroke="#fff" stroke-width="1.4" opacity=".6"/>`;
    if (acc === 'crown') top = `<g transform="translate(60 25)"><path d="M-14 6-14-8-7-1 0-12 7-1 14-8 14 6z" fill="#f5c542" stroke="#c99410" stroke-width="1.2"/><circle cx="0" cy="-3" r="2.2" fill="#e63950"/><circle cx="-8" cy="1" r="1.6" fill="#3fa9f5"/><circle cx="8" cy="1" r="1.6" fill="#3fa9f5"/></g>`;
    if (acc === 'santa') top = `<g transform="translate(62 26) rotate(12)"><path d="M-18 6C-16-12 6-20 18-4l4 12z" fill="#d7263d"/><rect x="-20" y="2" width="42" height="7" rx="3.5" fill="#fff"/><circle cx="22" cy="8" r="4.5" fill="#fff"/></g>`;
    if (acc === 'star' || acc === 'rainbow') extra = `<g class="pt-aura">${[[16, 30], [104, 34], [12, 82], [108, 80], [60, 6]].map(([x, y], i) => `<path class="pt-spark pt-spark-${i}" d="M${x} ${y - 6}l1.6 4.4 4.4 1.6-4.4 1.6-1.6 4.4-1.6-4.4-4.4-1.6 4.4-1.6z" fill="${acc === 'rainbow' ? ['#ff5c8a', '#ffd54f', '#5ce1e6', '#8c7cff', '#6ee27a'][i] : '#ffd54f'}"/>`).join('')}</g>`;
    const glow = acc === 'rainbow' ? `<defs><radialGradient id="ptg-${k}" r=".5"><stop offset="0" stop-color="#fff59d" stop-opacity=".55"/><stop offset="1" stop-color="#fff59d" stop-opacity="0"/></radialGradient></defs><circle cx="60" cy="70" r="56" fill="url(#ptg-${k})"/>` : '';
    const scale = lv < 5 ? 0.86 : lv < 12 ? 0.93 : 1;
    const label = opts.label ? ` role="img" aria-label="${esc(opts.label)}"` : ' aria-hidden="true"';
    return `<svg class="cu-pet-svg pt-${k}" viewBox="0 0 120 120" width="100%" height="100%"${label} focusable="false">${glow}<ellipse cx="60" cy="113" rx="30" ry="5" fill="rgba(0,0,0,.18)"/><g class="pt-all" transform="translate(60 113) scale(${scale}) translate(-60 -113)"><g class="pt-bob">${back}${body}<g class="pt-head">${ears}${head}${face}</g>${top}</g></g>${extra}</svg>`;
  }

  /* ---------- trophies (achievement sets: the highest tier reached in each) ---------- */
  const TIER_NAMES = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Legend'];
  const TIER_COLORS = ['#c9814a', '#c4ccd6', '#f3c443', '#9fe3e0', '#8fd3ff', '#ff7ad9'];
  function trophies(s = E.read()) {
    const A = E.Achievements;
    if (!A || !Array.isArray(A.sets)) return [];
    const out = [];
    for (const set of A.sets) {
      let tier = -1, got = 0;
      for (const b of set.badges || []) {
        let v = 0;
        try { v = A.value(s, b.metric); } catch (_) {}
        if (v >= b.target) { got++; tier = Math.max(tier, b.tier); }
      }
      if (tier >= 0) out.push({ id: set.id, icon: set.icon, name: L(E.T ? E.T(set.name, set.ru || set.name) : set.name), tier, got, total: (set.badges || []).length });
    }
    return out.sort((a, b) => b.tier - a.tier || b.got - a.got);
  }
  function trophySvg(tier, icon, label) {
    const c = TIER_COLORS[Math.max(0, Math.min(5, tier))];
    return `<span class="lg-trophy" role="img" aria-label="${esc(label || '')}"><svg viewBox="0 0 60 70" aria-hidden="true"><path d="M14 6h32v14c0 12-7 20-16 20S14 32 14 20z" fill="${c}" stroke="rgba(0,0,0,.25)"/><path d="M14 10H6c0 10 4 15 10 16M46 10h8c0 10-4 15-10 16" stroke="${c}" stroke-width="4" fill="none"/><rect x="26" y="39" width="8" height="10" fill="${c}"/><rect x="17" y="49" width="26" height="8" rx="2" fill="#5b3b23"/><rect x="13" y="57" width="34" height="9" rx="2" fill="#3f2816"/><path d="M19 9h6v12c0 5-2 8-4 9" stroke="#fff" stroke-width="2.4" fill="none" opacity=".45"/></svg><i>${esc(icon || '🏆')}</i></span>`;
  }

  /* ---------- what a lounge shows (mine, or from a code) ---------- */
  const T2 = (en, ru) => (E.T ? E.T(en, ru) : en);
  function choices(s = E.read()) {
    const own = (id) => E.owns(s, id), C = E.catalog;
    const backs = [{ id: 'deck:original', name: 'Original' }, ...C.filter((x) => (x.kind === 'deck' || x.kind === 'back') && own(x.id))].map((x) => ({ id: x.id, name: L(x.name || 'Original'), rarity: x.rarity || 'common' }));
    return {
      backs,
      tables: [{ id: 'table:original', name: L('Original') }, ...C.filter((x) => x.kind === 'table' && own(x.id))].map((x) => ({ id: x.id, name: L(x.name), rarity: x.rarity || 'common' })),
      banners: C.filter((x) => x.kind === 'banner' && own(x.id)).map((x) => ({ id: x.id, name: L(x.name), rarity: x.rarity })),
      titles: C.filter((x) => x.kind === 'title' && own(x.id)).map((x) => ({ id: x.id, name: L(T2(x.name, x.ru || x.name)), rarity: x.rarity })),
      decor: DECOR.filter((d) => own('decor:' + d.id)).map((d) => ({ ...d, name: L(d.name) })),
      themes: THEMES.filter((t) => !t.price || own('room:' + t.id)).map((t) => ({ ...t, name: L(t.name) })),
      trophies: trophies(s),
    };
  }
  // The data a visitor needs to draw my lounge. Kept small: it travels in a QR code and in party looks.
  function snapshot(s = E.read()) {
    const x = cleanLounge(s.lounge) || lounge(JSON.parse(JSON.stringify(s))), pet = activePet(s), tr2 = trophies(s), byId = Object.fromEntries(tr2.map((t) => [t.id, t]));
    const own = (id) => !id || id === 'deck:original' || id === 'table:original' || E.owns(s, id);
    let name = '';
    try { name = window.CUCosmetics?.profileName?.('') || ''; } catch (_) {}
    if (!name) try { name = JSON.parse(localStorage.getItem('cu-profile') || '{}').name || ''; } catch (_) {}
    const a = s.avatar && typeof s.avatar === 'object' ? Object.keys(E.parts || {}).map((k) => nat(s.avatar[k])) : [];
    return {
      v: 1,
      n: cleanName(name, 24),
      t: THEME[x.theme] && (!THEME[x.theme].price || E.owns(s, 'room:' + x.theme)) ? x.theme : 'cabin',
      w: x.wall.map((id) => (own(id) ? id : '')),
      s: x.shelf.map((id) => (byId[id] ? [id, byId[id].tier] : 0)),
      d: x.decor.map((id) => (id && E.owns(s, 'decor:' + id) ? id : '')),
      b: x.banner && E.owns(s, x.banner) ? x.banner : '',
      ti: x.title && E.owns(s, x.title) ? x.title : '',
      tb: x.table && own(x.table) ? x.table : '',
      p: pet ? [pet.id, pet.level, pet.name, pet.acc || ''] : 0,
      a, f: String(s.equip?.frame ?? '0').slice(0, 8),
      g: nat(s.achievements?.counts?.matches),
    };
  }
  // A lounge received from someone else: only well-formed parts survive, unknown items are left out.
  function cleanSnap(o) {
    if (!o || typeof o !== 'object' || o.v !== 1) return null;
    const known = (id) => typeof id === 'string' && (id === 'deck:original' || id === 'table:original' || (idOk(id) && !!E.byId[id]));
    const arr = (a, n, f) => Array.from({ length: n }, (_, i) => (Array.isArray(a) ? f(a[i]) : ''));
    const p = Array.isArray(o.p) && PET[o.p[0]] ? [o.p[0], Math.max(1, Math.min(MAX_LEVEL, nat(o.p[1]) || 1)), cleanName(o.p[2]) || PET[o.p[0]].pet, typeof o.p[3] === 'string' && (ACCESSORIES.some((a) => a.id === o.p[3]) || o.p[3] === 'santa') ? o.p[3] : ''] : 0;
    const parts = Object.keys(E.parts || {}), a = {};
    // The avatar travels as a list in parts order; a cleaned lounge keeps it by name.
    const av = Array.isArray(o.a) ? (k, i) => o.a[i] : o.a && typeof o.a === 'object' ? (k) => o.a[k] : null;
    if (av) parts.forEach((k, i) => { const v = av(k, i), list = E.parts[k]; a[k] = Number.isInteger(v) && v >= 0 && (v < list.length || (k === 'accessory' && v >= 40 && v < 1000)) ? v : 0; });
    return {
      v: 1, n: cleanName(o.n, 24) || L('Player'), t: THEME[o.t] ? o.t : 'cabin',
      w: arr(o.w, WALL, (id) => (known(id) ? id : '')),
      s: arr(o.s, SHELF, (t) => (Array.isArray(t) && typeof t[0] === 'string' && /^[a-z0-9-]{2,40}$/.test(t[0]) ? [t[0], Math.max(0, Math.min(5, nat(t[1])))] : 0)),
      d: arr(o.d, SPOTS, (id) => (DECOR_BY[id] ? id : '')),
      b: known(o.b) && o.b.startsWith('banner:') ? o.b : '', ti: known(o.ti) && o.ti.startsWith('title:') ? o.ti : '', tb: known(o.tb) && o.tb.startsWith('table:') ? o.tb : '',
      p, a: parts.length && av ? a : null, f: typeof o.f === 'string' && /^(?:\d{1,2}|(?:s\d{1,4}|x\d{1,3})-[123])$/.test(o.f) ? o.f : '0', g: nat(o.g),
    };
  }
  /* Codes: "CUL1." + base64url(UTF-8 JSON). The whole lounge, so a QR code or a pasted code works without internet. */
  const MAGIC = 'CUL1.';
  function b64(str) { const bytes = new TextEncoder().encode(str); let bin = ''; for (const b of bytes) bin += String.fromCharCode(b); return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function unb64(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const bin = atob(s), out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return new TextDecoder().decode(out); }
  function encode(snap = snapshot()) {
    // Trailing empty slots and zero values are dropped to keep the QR code small.
    const o = { ...snap };
    for (const k of ['w', 's', 'd']) { const a = o[k].slice(); while (a.length && !a[a.length - 1]) a.pop(); o[k] = a; }
    for (const k of Object.keys(o)) if (o[k] === '' || o[k] === 0 || (Array.isArray(o[k]) && !o[k].length)) delete o[k];
    o.v = 1;
    return MAGIC + b64(JSON.stringify(o));
  }
  function decode(text) {
    if (typeof text !== 'string') return null;
    const i = text.indexOf(MAGIC);
    if (i < 0) return null;
    const m = /^[A-Za-z0-9_-]{8,3000}/.exec(text.slice(i + MAGIC.length));
    if (!m) return null;
    try { return cleanSnap(JSON.parse(unb64(m[0]))); } catch (_) { return null; }
  }
  // A short, stable key for a lounge (a cleaned snapshot): who it belongs to, without keeping the whole code.
  const codeKey = (snap) => { let h = 2166136261; const t = (snap.n || '') + '|' + (snap.a ? JSON.stringify(snap.a) : '') + '|' + (snap.p ? snap.p[0] + snap.p[2] : ''); for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return 'v' + (h >>> 0).toString(36); };
  // Counts a visit once per lounge (Good guest achievement). Visiting your own lounge does not count.
  function visited(snap) {
    if (!snap) return false;
    const key = codeKey(snap), mine = codeKey(cleanSnap(snapshot()));
    if (key === mine) return false;
    const s = E.state(), x = lounge(s);
    if (x.seen.includes(key)) return false;
    x.seen.push(key);
    if (x.seen.length > 40) x.seen.splice(0, x.seen.length - 40);
    const out = E.achEvent(s, { kind: 'max', metric: 'loungeVisits', value: x.seen.length });
    E.write(s);
    E.notifyReward?.(out);
    return true;
  }

  /* ---------- drawing a lounge (my page and visits use the same art) ---------- */
  function backArt(id) {
    const C = window.CUCosmetics, P = window.CUPassArt;
    if (!id) return '';
    const [kind, key] = id.split(':');
    if (kind === 'deck' && key === 'original') return '<span class="lg-back-plain" aria-hidden="true"></span>';
    if (P && P.has && P.has(key)) return P.sprite(key, 'p/back') || '';
    if (kind === 'deck' && C) return C.sprite(key, 'p/back') || '';
    return '';
  }
  function tableStyle(id) {
    const C = window.CUCosmetics;
    if (!C || !C.material) return '';
    try { const t = C.material(id ? id.replace(/^table:/, '') : 'original'); return `background-color:${t.base};background-image:${t.layer};background-size:${t.size};border-color:${t.edge}`; } catch (_) { return ''; }
  }
  // html for a lounge: snap = snapshot() or a decoded code. opts.edit adds data-slot buttons.
  function roomHtml(snap, opts = {}) {
    const C = window.CUCosmetics, edit = !!opts.edit;
    const slot = (name, i, inner, cls, label) => (edit
      ? `<button type="button" class="lg-slot ${cls}${inner ? ' filled' : ' empty'}" data-slot="${name}" data-i="${i}" aria-label="${esc(label)}">${inner || '<span class="lg-plus" aria-hidden="true">+</span>'}</button>`
      : inner ? `<span class="lg-slot ${cls} filled">${inner}</span>` : '');
    const frames = snap.w.map((id, i) => slot('wall', i, id ? `<span class="lg-frame-card">${backArt(id)}</span>` : '', 'lg-wall lg-wall-' + i, L('Card back on the wall') + ' ' + (i + 1))).join('');
    const shelf = snap.s.map((t, i) => {
      const set = t && E.Achievements?.sets?.find((x) => x.id === t[0]);
      const name = set ? L(E.T ? E.T(set.name, set.ru || set.name) : set.name) + ' · ' + L(TIER_NAMES[t[1]]) : '';
      return slot('shelf', i, t ? trophySvg(t[1], set ? set.icon : '🏆', name) : '', 'lg-shelf-spot lg-shelf-' + i, L('Trophy') + ' ' + (i + 1));
    }).join('');
    const decor = snap.d.map((id, i) => slot('decor', i, id ? `<span class="lg-decor-art lg-decor-${id}" role="img" aria-label="${esc(L(DECOR_BY[id].name))}">${id === 'aquarium' ? '<i>🐠</i><i>🐟</i>' : DECOR_BY[id].icon}</span>` : '', 'lg-spot lg-spot-' + i, L('Furniture') + ' ' + (i + 1))).join('');
    const banner = snap.b && C ? C.bannerArt(snap.b.replace(/^banner:/, '')) : '';
    const tid = snap.ti ? snap.ti.replace(/^title:/, '') : '';
    const chip = tid && C ? C.titleChip(tid) : '';
    const titleItem = snap.ti ? E.byId[snap.ti] : null;
    const titleHtml = chip || (titleItem ? `<span class="lg-plaque-text">${esc(L(T2(titleItem.name, titleItem.ru || titleItem.name)))}</span>` : '');
    const portrait = snap.a && window.CUAvatar ? window.CUAvatar.portrait(snap.a, /^\d+$/.test(snap.f) ? +snap.f : snap.f, false) : '';
    const pet = snap.p ? `<span class="lg-pet cu-pet" data-pet="${esc(snap.p[0])}">${petSvg(snap.p[0], { level: snap.p[1], acc: snap.p[3], label: tr('{0}, level {1}', snap.p[2], snap.p[1]) })}<span class="lg-pet-tag"><b data-user-text>${esc(snap.p[2])}</b> · ${esc(L('Lv.'))} ${snap.p[1]}</span></span>` : '';
    const win = snap.t === 'cruise' ? '<span class="lg-porthole"></span><span class="lg-porthole lg-porthole-2"></span>' : `<span class="lg-window${festive() && ['cabin', 'winter', 'garden'].includes(snap.t) ? ' snowy' : ''}"><i></i></span>`;
    return `<div class="lg-room lg-theme-${esc(snap.t)}${edit ? ' lg-editing' : ''}">
      <div class="lg-wallpaper" aria-hidden="true"></div>${win}
      ${snap.t === 'winter' || snap.t === 'cabin' ? '<span class="lg-fire" aria-hidden="true"><i></i></span>' : ''}
      <div class="lg-banner${banner ? '' : ' none'}">${edit ? `<button type="button" class="lg-slot lg-banner-slot${banner ? ' filled' : ' empty'}" data-slot="banner" data-i="0" aria-label="${esc(L('Banner'))}">${banner || '<span class="lg-plus" aria-hidden="true">+</span>'}</button>` : banner}</div>
      <div class="lg-frames">${frames}${portrait ? `<span class="lg-portrait">${portrait}</span>` : ''}</div>
      <div class="lg-plaque${titleHtml ? '' : ' none'}">${edit ? `<button type="button" class="lg-slot lg-title-slot${titleHtml ? ' filled' : ' empty'}" data-slot="title" data-i="0" aria-label="${esc(L('Title plaque'))}">${titleHtml || `<span class="lg-plus" aria-hidden="true">+</span> <small>${esc(L('Title'))}</small>`}</button>` : titleHtml}</div>
      <div class="lg-shelf"><div class="lg-shelf-row">${shelf}</div><i class="lg-shelf-board" aria-hidden="true"></i></div>
      <div class="lg-floor" aria-hidden="true"></div>
      <div class="lg-table-wrap">${edit ? `<button type="button" class="lg-slot lg-table-slot filled" data-slot="table" data-i="0" aria-label="${esc(L('Table'))}"><span class="lg-table" style="${esc(tableStyle(snap.tb))}"></span></button>` : `<span class="lg-table" style="${esc(tableStyle(snap.tb))}"></span>`}<span class="lg-table-cards" aria-hidden="true"><i></i><i></i><i></i></span></div>
      ${decor}
      ${pet}
    </div>`;
  }
  function count(snap) { return snap.w.filter(Boolean).length + snap.s.filter(Boolean).length + snap.d.filter(Boolean).length + (snap.b ? 1 : 0) + (snap.ti ? 1 : 0) + (snap.tb ? 1 : 0); }

  /* ---------- changing my lounge ---------- */
  function place(slotName, i, value) {
    const s = E.state(), x = lounge(s);
    value = typeof value === 'string' ? value : '';
    if (slotName === 'theme') { if (!THEME[value] || (THEME[value].price && !E.owns(s, 'room:' + value))) return false; x.theme = value; }
    else if (slotName === 'wall') { if (!(i >= 0 && i < WALL)) return false; if (value && value !== 'deck:original' && !E.owns(s, value)) return false; x.wall[i] = value; }
    else if (slotName === 'shelf') { if (!(i >= 0 && i < SHELF)) return false; if (value && !trophies(s).some((t) => t.id === value)) return false; x.shelf = x.shelf.map((v, j) => (j === i ? value : v === value ? '' : v)); }
    else if (slotName === 'decor') { if (!(i >= 0 && i < SPOTS)) return false; if (value && !E.owns(s, 'decor:' + value)) return false; x.decor[i] = value; }
    else if (slotName === 'banner') { if (value && !E.owns(s, value)) return false; x.banner = value; }
    else if (slotName === 'title') { if (value && !E.owns(s, value)) return false; x.title = value; }
    else if (slotName === 'table') { if (value && value !== 'table:original' && !E.owns(s, value)) return false; x.table = value; }
    else return false;
    const out = E.achEvent(s, { kind: 'max', metric: 'loungeItems', value: count(snapshot(s)) });
    E.write(s);
    E.notifyReward?.(out);
    return true;
  }
  function buy(id) { return E.buy(id); }
  function claimTree() {
    if (!festive()) return false;
    const s = E.state();
    if (s.owned.includes('decor:tree')) return false;
    s.owned.push('decor:tree');
    E.write(s);
    return true;
  }

  /* ---------- party rooms: the part of the lounge other players see with my look ---------- */
  function look() {
    try {
      const s = E.read(), p = activePet(s), out = {};
      if (p) out.pet = p.id + '.' + p.level + (p.acc ? '.' + p.acc : '');
      out.lounge = encode(snapshot(s));
      return out;
    } catch (_) { return {}; }
  }
  // A look received from another player: {pet, lounge} kept only when well-formed.
  function cleanLook(a) {
    const out = {};
    if (!a || typeof a !== 'object') return out;
    if (typeof a.pet === 'string' && /^[a-z]{2,10}\.\d{1,2}(\.[a-z]{1,10})?$/.test(a.pet) && PET[a.pet.split('.')[0]]) out.pet = a.pet;
    if (typeof a.lounge === 'string' && a.lounge.length <= 1800 && a.lounge.startsWith(MAGIC) && /^[A-Za-z0-9_.-]+$/.test(a.lounge)) out.lounge = a.lounge;
    return out;
  }
  // A small pet for a seat (party roster and table seats).
  function petMini(petLook) {
    if (typeof petLook !== 'string') return '';
    const [k, lv, acc] = petLook.split('.');
    if (!PET[k]) return '';
    css();
    return `<span class="cu-pet-mini cu-pet" style="width:24px;height:24px" title="${esc(L(PET[k].name))} · ${esc(L('Lv.'))} ${esc(lv)}">${petSvg(k, { level: +lv || 1, acc: acc || '' })}</span>`;
  }

  // A friend's lounge in a dialog on any page (the party lobby: tap 🏠 next to a player). Works offline: the code is the lounge.
  function view(code, name) {
    const snap = typeof code === 'string' ? decode(code) : code;
    if (!snap) return false;
    // In a party room the player's room name is the one everybody knows.
    if (typeof name === 'string' && cleanName(name, 24)) snap.n = cleanName(name, 24);
    css();
    let d = document.getElementById('cuLoungeView');
    if (!d) { d = document.createElement('dialog'); d.id = 'cuLoungeView'; d.className = 'lg-dialog lg-visit'; d.addEventListener('click', (e) => { if (e.target === d) d.close(); }); document.body.append(d); }
    visited(snap);
    const pet = snap.p ? `🐾 ${esc(L(PET[snap.p[0]].name))} <span data-user-text>${esc(snap.p[2])}</span> · ${esc(L('Lv.'))} ${snap.p[1]} · ` : '';
    d.innerHTML = `<div class="lg-visit-box"><header class="lg-visit-head"><div><small>${esc(L('Visiting'))}</small><h2><span data-user-text>${esc(snap.n || L('Player'))}</span>${esc(L('’s lounge'))}</h2></div><button type="button" class="lg-x" aria-label="${esc(L('Close'))}">✕</button></header><div class="lg-room-box">${roomHtml(snap)}</div><p class="lg-meta">${pet}🃏 ${esc(tr('{0} games played', snap.g))}</p><button type="button" class="lg-close-wide">${esc(L('Back'))}</button></div>`;
    d.querySelectorAll('.lg-x,.lg-close-wide').forEach((b) => (b.onclick = () => d.close()));
    try { d.showModal(); } catch (_) { d.setAttribute('open', ''); }
    setTimeout(() => d.querySelector('.lg-pet')?.classList.add('a-hop'), 400);
    return true;
  }

  /* ---------- cloud merge (called by cloud-sync.js mergeEconomy) ----------
     Pets: XP earned on this device since the base is added to the cloud value; a level reward paid on both devices
     since the base was paid twice, so this device's coins for it are taken back. The later treat day wins and treats add
     up. Names, accessories and the active pet follow this device (the last change made). Lounge: this device's layout
     wins when it changed since the base, otherwise the cloud's; visited lounges are united. */
  function merge(b, l, r, m) {
    try {
      const LP = cleanPets(l && l.pets);
      if (LP) {
        const RP = cleanPets(m && m.pets), BP = cleanPets(b && b.pets) || emptyPets();
        if (!RP) m.pets = LP;
        else {
          const out = JSON.parse(JSON.stringify(RP));
          for (const [id, x] of Object.entries(LP.list)) {
            const y = out.list[id], bx = BP.list[id];
            if (!y) { out.list[id] = { ...x }; continue; }
            y.xp = Math.min(xpAt(MAX_LEVEL), y.xp + Math.max(0, x.xp - (bx ? bx.xp : 0)));
            const base = bx ? bx.paid : 1;
            for (let n = base + 1; n <= Math.min(x.paid, y.paid); n++) if (LEVEL_COINS[n]) m.coins = Math.max(0, m.coins - LEVEL_COINS[n]);
            y.paid = Math.max(x.paid, y.paid);
            if (!bx || x.name !== bx.name) y.name = x.name;
            if (!bx || x.acc !== bx.acc) y.acc = x.acc;
          }
          if (LP.active && LP.active !== BP.active) out.active = LP.active;
          if (LP.treat > out.treat) out.treat = LP.treat;
          out.treats = out.treats + Math.max(0, LP.treats - BP.treats);
          m.pets = out;
        }
      }
      const LL = cleanLounge(l && l.lounge);
      if (LL) {
        const RL = cleanLounge(m && m.lounge), BL = cleanLounge(b && b.lounge);
        if (!RL) m.lounge = LL;
        else {
          const strip = (x) => (x ? JSON.stringify({ ...x, seen: [] }) : '');
          const out = strip(LL) !== strip(BL) ? { ...LL } : { ...RL };
          out.seen = [...new Set([...RL.seen, ...LL.seen])].slice(-40);
          m.lounge = out;
        }
      }
      const a = m.achievements && m.achievements.counts && typeof m.achievements.counts === 'object' ? m.achievements.counts : null;
      if (a && m.pets) a.petsAdopted = Math.max(nat(a.petsAdopted), Object.keys(m.pets.list || {}).length);
      if (a && m.lounge) a.loungeVisits = Math.max(nat(a.loungeVisits), m.lounge.seen.length);
    } catch (e) { console.error(e); }
  }

  /* ---------- styles (lounge.css) for pages other than the lounge ---------- */
  function css() {
    if (document.getElementById('cuLoungeCss') || document.querySelector('link[href*="lounge.css"]')) return;
    const src = [...document.scripts].map((x) => x.src).find((x) => /lounge-core\.js/.test(x)) || '';
    if (!src) return;
    const l = document.createElement('link');
    l.id = 'cuLoungeCss'; l.rel = 'stylesheet'; l.href = src.replace(/lounge-core\.js/, 'lounge.css');
    document.head.append(l);
  }

  /* ---------- the pet at the table ----------
     On game pages the pet sits next to your name by your hand (#cuSelf, drawn by CUCosmetics.identity). It hops when
     you play a card (CardHaptics.play is called for your own plays only), cheers or comforts you when a match ends,
     and shows its new level. Tap it for a trick. */
  const reduced = () => { try { return document.documentElement.dataset.cardMotion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; } };
  const SAY = {
    play: ['Nice!', 'Good one!', 'Ooh!', 'Go, go!', 'Clever!', '♥'],
    win: ['We won!', 'Champion!', 'Hooray!'],
    loss: ['Next time!', 'Good try!', 'Chin up!'],
    treat: ['Yummy!', 'Thank you!'],
    pet: ['Purr…', 'Hi!', 'Let’s play!', '♥'],
  };
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  let seat = null, bubbleTimer = 0, animTimer = 0, lastSay = 0, seatKey = '';
  function seatHtml(p) { return `${petSvg(p.id, { level: p.level, acc: p.acc })}<span class="cu-pet-bubble" aria-hidden="true"></span>`; }
  function mountSeat() {
    const self = document.getElementById('cuSelf');
    const p = activePet();
    if (!self || !p) { if (seat && !p) { seat.remove(); seat = null; } return; }
    const key = JSON.stringify([p.id, p.level, p.acc]);
    if (!seat || !seat.isConnected) {
      css();
      seat = document.createElement('button');
      seat.type = 'button';
      seat.className = 'cu-pet-seat cu-pet';
      seat.style.cssText = 'max-width:44px;max-height:44px;padding:0;border:0;background:none';
      seat.addEventListener('click', (e) => { e.stopPropagation(); trick(); });
      seatKey = '';
    }
    if (seat.previousElementSibling !== self) self.after(seat);
    if (seatKey !== key) { seatKey = key; seat.innerHTML = seatHtml(p); seat.dataset.pet = p.id; }
    seat.setAttribute('aria-label', tr('Your pet {0}, level {1}. Tap for a trick.', p.name, p.level));
  }
  function say(text, ms = 1800) {
    if (!seat || !seat.isConnected) return;
    const b = seat.querySelector('.cu-pet-bubble');
    if (!b) return;
    b.textContent = L(text);
    b.classList.add('on');
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => b.classList.remove('on'), ms);
    lastSay = Date.now();
  }
  function anim(name, ms = 900) {
    if (!seat || !seat.isConnected || reduced()) return;
    seat.classList.remove('a-hop', 'a-spin', 'a-jump', 'a-dance', 'a-flip', 'a-sad', 'a-cheer');
    void seat.offsetWidth;
    seat.classList.add('a-' + name);
    clearTimeout(animTimer);
    animTimer = setTimeout(() => seat && seat.classList.remove('a-' + name), ms);
  }
  function trick() {
    const p = activePet();
    if (!p) return;
    const t = pick(p.tricks);
    anim(t.id, 1100);
    say(Math.random() < 0.5 ? pick(SAY.pet) : tr('{0}, level {1}', p.name, p.level) + ' · ' + L(t.name), 2000);
  }
  window.addEventListener('cu-pet-react', (e) => {
    mountSeat();
    const d = (e && e.detail) || {};
    if (d.kind === 'play') { anim('hop', 500); if (Date.now() - lastSay > 6000 && Math.random() < 0.3) say(pick(SAY.play), 1400); return; }
    if (d.kind === 'win') { anim('cheer', 1400); say(L(pick(SAY.win)) + (d.xp ? ' +' + d.xp + ' XP' : ''), 2600); }
    else if (d.kind === 'loss') { anim('sad', 1400); say(L(pick(SAY.loss)) + (d.xp ? ' +' + d.xp + ' XP' : ''), 2600); }
    else if (d.kind === 'treat') { anim('jump', 1000); say(pick(SAY.treat), 1800); }
    if (d.up) setTimeout(() => { anim('flip', 1200); say(tr('Level {0}!', d.level), 2400); }, 1500);
  });
  // My card plays: every game calls CardHaptics.play() for the player's own plays.
  function wrapHaptics() {
    const H = window.CardHaptics;
    if (!H || typeof H.play !== 'function' || H.play.__pet) return;
    const orig = H.play;
    const wrapped = function (...a) { try { if (seat && seat.isConnected) window.dispatchEvent(new CustomEvent('cu-pet-react', { detail: { kind: 'play' } })); } catch (_) {} return orig.apply(this, a); };
    wrapped.__pet = true;
    H.play = wrapped;
  }

  /* ---------- Home card ---------- */
  function homeCard() {
    const anchor = document.getElementById('cuChallengesHome') || document.getElementById('cuSeasonHub') || document.getElementById('cuDaily');
    if (!anchor) return;
    let box = document.getElementById('cuLoungeHome');
    if (!box) { css(); box = document.createElement('section'); box.id = 'cuLoungeHome'; box.className = 'cu-lg-home'; anchor.after(box); }
    else if (box.previousElementSibling !== anchor) anchor.after(box);
    let info;
    try { info = petInfo(); } catch (_) { return; }
    const p = info.list.find((x) => x.id === info.active);
    box.setAttribute('aria-label', L('My lounge'));
    box.innerHTML = `<a class="cu-lg-home-card" href="lounge.html">
      <span class="cu-lg-home-pet cu-pet" aria-hidden="true">${p ? petSvg(p.id, { level: p.level, acc: p.acc }) : '🏠'}</span>
      <span class="cu-lg-home-copy"><small>${esc(L('My lounge & pet'))}</small>
      <strong>${p ? `<span data-user-text>${esc(p.name)}</span> · ${esc(L('Lv.'))} ${p.level}` : esc(L('Adopt a pet and decorate your lounge'))}</strong>
      ${p ? `<span class="cu-lg-home-bar" aria-hidden="true"><i style="width:${p.need ? Math.round((p.into / p.need) * 100) : 100}%"></i></span>` : ''}
      <small class="cu-lg-home-meta">${p ? esc(info.treatReady ? '🍪 ' + L('A treat is ready') : '🏠 ' + L('Invite friends to your lounge')) : esc('🐱 🐶 🐰 · ' + L('Your first pet is free'))}</small></span>
      <span class="cu-lg-home-go" aria-hidden="true">›</span></a>`;
  }

  window.CULounge = {
    version: 1, PETS, PET, STARTERS, THEMES, DECOR, ACCESSORIES, TRICKS, LEVEL_COINS, MAX_LEVEL, XP, TIER_NAMES, WALL, SHELF, SPOTS,
    levelOf, xpAt, stepXp, petInfo, activePet, adopt, choose, rename, wear, treat, petSvg, trophies, trophySvg, choices,
    snapshot, encode, decode, cleanSnap, roomHtml, view, count, place, buy, claimTree, festive, look, cleanLook, petMini, visited,
    codeKey, merge, slices: { pets, lounge }, MAGIC, mountSeat, homeCard,
  };

  /* ---------- boot ---------- */
  function boot() {
    wrapHaptics();
    mountSeat();
    if (/(^|\/)(index\.html)?$/.test(location.pathname)) homeCard();
    const mo = new MutationObserver(() => { if (document.getElementById('cuSelf') && (!seat || !seat.isConnected || seat.previousElementSibling !== document.getElementById('cuSelf'))) mountSeat(); });
    if (document.body) mo.observe(document.body, { childList: true, subtree: true });
    for (const ev of ['cu-economy-change', 'cu-cloud-applied', 'app-language']) window.addEventListener(ev, () => { mountSeat(); if (document.getElementById('cuLoungeHome')) homeCard(); });
    window.addEventListener('pageshow', () => { if (document.getElementById('cuLoungeHome')) homeCard(); });
    // Haptics may load after this file on some pages.
    setTimeout(wrapHaptics, 1500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();

// Card Universe 7.9 — Winter Festival (the Christmas event), window.CUHoliday.
// Loaded on every page right after admin-items.js. Everything here works without internet: the dates come from the
// device's own calendar, gifts are claimed into the save on the device and go to the account with the next sync.
//
// What it adds
//   - A limited "Winter Festival" collection (key x40, drawn here and in pass-core.js): the Candy Cane and Starlit
//     Tree card backs, the Snowy Pine and Fireside Tartan tables, a Santa hat and reindeer antlers for the avatar,
//     the Holly Wreath frame, the Silent Night banner and three titles. They can't be bought; they come only from
//     the event and are kept forever.
//   - The gift calendar: one door a day from 22 December to 1 January (coins and the items above). A door that was
//     missed can still be opened until 7 January, so nobody loses a gift because they had no time (or no signal).
//   - Snowflakes ❄: every finished match during the event (solo, bots, Party, nearby play without internet) gives
//     5 ❄, a win 3 more, and opening a door 10 ❄ (at most 80 ❄ from matches a day). Snowflakes unlock the
//     snowflake track: reindeer antlers, coins, a second table, a second card back and a title.
//   - Falling snow on Home (off in Settings for reduced motion, and switchable on the festival page), a festival
//     card on Home, a Menu link with a badge when a gift is waiting, and a small "+8 ❄" note after a match.
//
// Save slice (inside cu-economy-v1, merged by cloud-sync.js mergeHoliday):
//   holiday: { v:1, got:['YYYY-MM-DD' doors opened], snow:<int>, track:[steps claimed], day:{id, n} }
// Claims go through CUCloud.claimReward({type:'holiday', door:'2026-12-24'} | {type:'holiday', step:20}) when
// signed in (queued without internet) and CUEconomy.claimRewardLocal(op) for guests.
(() => {
  'use strict';
  const E = window.CUEconomy, A = window.CUPassArt;
  if (!E || !E.extend || window.CUHoliday) return;
  const KEY = 'x40', ACC = 900 + 2 * (40 - 1); // 978 Santa hat, 979 reindeer antlers (pass-core.js COLL_ACC)
  const START = '2026-12-22', LAST_DOOR = '2027-01-01', END = '2027-01-07';
  const SNOW_WIN = 3, SNOW_MATCH = 5, SNOW_DOOR = 10, SNOW_DAY_CAP = 80;
  const SNOW_PREF = 'cu-holiday-snow';
  const N = (en, ru) => [en, ru];
  const T = (en, ru) => (E.T ? E.T(en, ru) : en);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fmt = (n) => Number(n || 0).toLocaleString();

  /* ------------------------------------------------------------------ dates (the device's own calendar) */
  const pad = (n) => String(n).padStart(2, '0');
  const dayOf = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const nowMs = () => { try { const t = Number(E.now && E.now()); if (Number.isFinite(t) && t > 0) return t; } catch (_) {} return Date.now(); };
  const today = () => dayOf(new Date(nowMs()));
  const addDays = (id, k) => { const [y, m, d] = id.split('-').map(Number); return dayOf(new Date(y, m - 1, d + k, 12)); };
  const daysBetween = (a, b) => { const p = (id) => { const [y, m, d] = id.split('-').map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((p(b) - p(a)) / 86400000); };
  const active = (t = today()) => t >= START && t <= END;
  const giftsOn = (t = today()) => t >= START && t <= LAST_DOOR;

  /* ------------------------------------------------------------------ the collection */
  const THEME = {
    key: KEY, motif: 'tree', name: N('Winter Festival', 'Зимний фестиваль'),
    c: { bg: '#06140e', bg2: '#0f3a26', main: '#c8233a', soft: '#fff5e8', acc: '#e8c063', hot: '#ff7a45', red: '#c8233a', ink: '#120806', paper: '#fffaf0' },
    deck: N('Winter Festival', 'Зимний фестиваль'),
    back: [N('Candy Cane', 'Леденец'), N('Starlit Tree', 'Звёздная ёлка')],
    table: [N('Snowy Pine', 'Снежная хвоя'), N('Fireside Tartan', 'Тартан у камина')],
    acc: [N('Santa hat', 'Шапка Санты'), N('Reindeer antlers', 'Оленьи рога')],
    frame: [N('Holly Wreath', 'Венок из остролиста')],
    banner: [N('Silent Night', 'Тихая ночь')],
    title: [N("Santa's Helper", 'Помощник Санты'), N('Snow Champion', 'Снежный чемпион'), N('Hello 2027', 'Привет, 2027')],
    draw: null, // set below (custom art)
  };
  const tag = ['Winter Festival 2026', 'Зимний фестиваль 2026'];
  const item = (id, kind, nm, rarity, extra = {}) => ({ id, kind, name: nm[0], ru: nm[1], price: 0, rarity, exclusive: tag, holiday: true, ...extra });
  const ITEMS = [
    item('part:accessory:' + ACC, 'part', THEME.acc[0], 'legendary', { part: 'accessory', index: ACC }),
    item('part:accessory:' + (ACC + 1), 'part', THEME.acc[1], 'epic', { part: 'accessory', index: ACC + 1 }),
    item('back:' + KEY + '-1', 'back', THEME.back[0], 'epic'),
    item('back:' + KEY + '-2', 'back', THEME.back[1], 'legendary'),
    item('table:' + KEY + '-1', 'table', THEME.table[0], 'epic'),
    item('table:' + KEY + '-2', 'table', THEME.table[1], 'legendary'),
    item('frame:' + KEY + '-1', 'frame', THEME.frame[0], 'epic'),
    item('banner:' + KEY + '-1', 'banner', THEME.banner[0], 'rare'),
    item('title:' + KEY + '-1', 'title', THEME.title[0], 'rare'),
    item('title:' + KEY + '-2', 'title', THEME.title[1], 'legendary'),
    item('title:' + KEY + '-3', 'title', THEME.title[2], 'epic'),
  ];
  const HAT = ITEMS[0].id, ANTLERS = ITEMS[1].id;

  // The gift calendar: door i opens on START + i. The big gifts sit on Christmas Eve, Christmas Day and New Year.
  const DOORS = [
    { coins: 100, item: HAT },
    { coins: 200 },
    { item: 'back:' + KEY + '-1' },
    { coins: 500, item: 'table:' + KEY + '-1' },
    { coins: 250 },
    { item: 'frame:' + KEY + '-1' },
    { coins: 300 },
    { item: 'banner:' + KEY + '-1' },
    { coins: 350 },
    { coins: 400, item: 'title:' + KEY + '-1' },
    { coins: 1000, item: 'title:' + KEY + '-3' },
  ].map((x, i) => ({ ...x, day: addDays(START, i), i }));
  const DOOR_BY_DAY = Object.fromEntries(DOORS.map((d) => [d.day, d]));
  // The snowflake track.
  const TRACK = [
    { at: 20, item: ANTLERS },
    { at: 50, coins: 300 },
    { at: 90, item: 'table:' + KEY + '-2' },
    { at: 140, item: 'back:' + KEY + '-2' },
    { at: 200, coins: 500, item: 'title:' + KEY + '-2' },
  ];
  const STEP_BY_AT = Object.fromEntries(TRACK.map((x) => [x.at, x]));

  /* ------------------------------------------------------------------ custom art */
  const W = 192, H = 282, CX = 96, CY = 141;
  const rng = (seed) => () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const f1 = (n) => Math.round(n * 10) / 10;
  const svg = (body, w = W, h = H, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"${extra}>${body}</svg>`;
  const gold = (id) => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff0b8"/><stop offset=".35" stop-color="#e2b65a"/><stop offset=".55" stop-color="#9c7124"/><stop offset=".8" stop-color="#f3d27c"/><stop offset="1" stop-color="#8a6420"/></linearGradient>`;
  const flake = (x, y, s, col, op = 1, sw = 1.4) => `<g transform="translate(${f1(x)} ${f1(y)}) scale(${f1(s * 100) / 100})" opacity="${op}"><g fill="none" stroke="${col}" stroke-width="${sw}" stroke-linecap="round">${[0, 60, 120, 180, 240, 300].map((a) => `<path transform="rotate(${a})" d="M0 0V-10M0-5.6L-3-8.4M0-5.6L3-8.4M0-2.6L-2-4.3M0-2.6L2-4.3"/>`).join('')}</g></g>`;
  const holly = (x, y, r, s = 1) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})"><path d="M0 0C-4-3-9-2-12-6C-14-3-17-2-20-3C-18 0-19 3-22 5C-18 6-16 9-15 12C-12 9-8 9-5 10C-6 7-4 3 0 0Z" fill="#1f7a43" stroke="#0e4a27" stroke-width=".8"/><path d="M0 0C4-3 9-2 12-6C14-3 17-2 20-3C18 0 19 3 22 5C18 6 16 9 15 12C12 9 8 9 5 10C6 7 4 3 0 0Z" fill="#2a9152" stroke="#0e4a27" stroke-width=".8"/><path d="M-1 1L-16 6M1 1L16 6" stroke="#0e4a27" stroke-width=".7" fill="none"/><circle cx="-3" cy="-3" r="3.6" fill="#d21f3c"/><circle cx="3.4" cy="-2.6" r="3.4" fill="#b8162f"/><circle cx="0" cy="2.6" r="3.4" fill="#e02a45"/><circle cx="-4" cy="-4.2" r="1" fill="#fff" opacity=".8"/><circle cx="-1" cy="1.6" r=".9" fill="#fff" opacity=".7"/></g>`;

  function candyBack() {
    // Red and white candy-cane stripes, a holly wreath with a bow and a snowflake, gold rims.
    const leaves = Array.from({ length: 22 }, (_, i) => {
      const a = (i / 22) * 360, rr = 31;
      return `<ellipse cx="${f1(CX + Math.sin((a * Math.PI) / 180) * rr)}" cy="${f1(CY - Math.cos((a * Math.PI) / 180) * rr)}" rx="5.2" ry="10.5" transform="rotate(${f1(a + 35)} ${f1(CX + Math.sin((a * Math.PI) / 180) * rr)} ${f1(CY - Math.cos((a * Math.PI) / 180) * rr)})" fill="${i % 3 ? '#1f7a43' : '#2f9a58'}" stroke="#0c4424" stroke-width=".7"/>`;
    }).join('');
    const berries = Array.from({ length: 9 }, (_, i) => { const a = (i / 9) * Math.PI * 2 + 0.3; return `<circle cx="${f1(CX + Math.sin(a) * 35)}" cy="${f1(CY - Math.cos(a) * 35)}" r="2.6" fill="#e0263f" stroke="#7d0e1f" stroke-width=".5"/>`; }).join('');
    const bow = `<g transform="translate(${CX} ${CY + 34})"><path d="M0 0C-8-10-22-12-22-3C-22 5-8 5 0 0Z" fill="#d21f3c" stroke="#7d0e1f" stroke-width="1"/><path d="M0 0C8-10 22-12 22-3C22 5 8 5 0 0Z" fill="#d21f3c" stroke="#7d0e1f" stroke-width="1"/><path d="M-2 1L-12 20L-6 18L-3 23ZM2 1L12 20L6 18L3 23Z" fill="#b8162f" stroke="#7d0e1f" stroke-width=".8"/><circle r="4.2" fill="#e8394f" stroke="#7d0e1f" stroke-width="1"/></g>`;
    const defs = `<defs>${gold('cg')}<pattern id="cs" width="34" height="34" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><rect width="34" height="34" fill="#b9142d"/><rect x="0" width="13" height="34" fill="#fff6ee"/><rect x="15.5" width="2.6" height="34" fill="#fff6ee" opacity=".85"/><rect x="13" width="1.2" height="34" fill="#e8b4ba" opacity=".7"/></pattern><radialGradient id="cv" cx=".5" cy=".45" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#3a0610" stop-opacity=".55"/></radialGradient><radialGradient id="cw" cx=".5" cy=".42" r=".7"><stop offset="0" stop-color="#1d5a3a"/><stop offset="1" stop-color="#062417"/></radialGradient><linearGradient id="cl" x1="0" y1="0" x2="1" y2="1"><stop offset=".3" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".16"/><stop offset=".7" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>`;
    return svg(`${defs}<rect width="${W}" height="${H}" rx="14" fill="#9e1027"/><rect x="12" y="12" width="168" height="258" rx="8" fill="url(#cs)"/><rect x="12" y="12" width="168" height="258" rx="8" fill="url(#cv)"/>`
      + `<rect x="6.5" y="6.5" width="179" height="269" rx="10" fill="none" stroke="url(#cg)" stroke-width="4"/><rect x="12.5" y="12.5" width="167" height="257" rx="7" fill="none" stroke="#fff6ee" stroke-width="1.6" opacity=".9"/>`
      + `<circle cx="${CX}" cy="${CY}" r="47" fill="url(#cw)" stroke="url(#cg)" stroke-width="3.5"/><circle cx="${CX}" cy="${CY}" r="42" fill="none" stroke="#fff6ee" stroke-opacity=".35"/>${leaves}${berries}${flake(CX, CY - 2, 1.65, '#fff6ee', 0.95, 1.5)}<circle cx="${CX}" cy="${CY - 2}" r="2.6" fill="#e8c063"/>${bow}`
      + holly(30, 30, -35, 0.8) + holly(162, 30, 35, 0.8) + holly(30, 252, -145, 0.8) + holly(162, 252, 145, 0.8)
      + `<rect width="${W}" height="${H}" rx="14" fill="url(#cl)"/>`);
  }

  function starlitBack() {
    // A golden fir with coloured lights under a starry winter night, snow hills and falling snow.
    const r = rng(4071);
    let stars = '', snow = '';
    for (let i = 0; i < 26; i++) stars += `<circle cx="${f1(18 + r() * 156)}" cy="${f1(18 + r() * 140)}" r="${f1(0.5 + r() * 1.1)}" fill="#fff8de" opacity="${f1(0.35 + r() * 0.6)}"/>`;
    for (let i = 0; i < 34; i++) snow += `<circle cx="${f1(16 + r() * 160)}" cy="${f1(16 + r() * 250)}" r="${f1(0.8 + r() * 1.6)}" fill="#fff" opacity="${f1(0.35 + r() * 0.5)}"/>`;
    const tiers = [[60, 98, 30], [84, 128, 44], [112, 160, 58], [142, 196, 70]];
    let tree = '';
    tiers.forEach(([top, bottom, half], i) => {
      const y0 = top - 22;
      tree += `<path d="M${CX} ${y0}C${CX + half * 0.35} ${y0 + (bottom - y0) * 0.45} ${CX + half * 0.7} ${bottom - 8} ${CX + half} ${bottom}Q${CX} ${bottom + 9} ${CX - half} ${bottom}C${CX - half * 0.7} ${bottom - 8} ${CX - half * 0.35} ${y0 + (bottom - y0) * 0.45} ${CX} ${y0}Z" fill="url(#tg)" stroke="#0a3a22" stroke-width="1"/>`;
      tree += `<path d="M${CX - half * 0.92} ${bottom - 2}Q${CX} ${bottom + 8} ${CX + half * 0.92} ${bottom - 2}" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" opacity=".85"/>`;
      tree += `<path d="M${CX - half * 0.8} ${bottom - 14 - i}Q${CX} ${bottom - 4 - i} ${CX + half * 0.8} ${bottom - 18 - i}" fill="none" stroke="url(#sg)" stroke-width="1.6" opacity=".95"/>`;
      const cols = ['#ff4d5e', '#ffd24a', '#5ec8ff', '#ff8ad8', '#8affa1'];
      for (let k = 0; k < 3 + i; k++) {
        const t = (k + 0.5) / (3 + i), x = CX - half * 0.78 + t * half * 1.56, y = bottom - 14 - i + Math.sin(t * Math.PI) * 9 - (t - 0.5) * 4;
        tree += `<circle cx="${f1(x)}" cy="${f1(y)}" r="${i > 1 ? 3 : 2.5}" fill="${cols[(k + i) % cols.length]}" stroke="#fff" stroke-width=".6" filter="url(#gl)"/>`;
      }
    });
    const star = `<g transform="translate(${CX} 34)" filter="url(#gl)"><path d="M0-14L3.9-4.6L14-4.4L6.1 1.8L9 11.6L0 5.9L-9 11.6L-6.1 1.8L-14-4.4L-3.9-4.6Z" fill="url(#sg)" stroke="#8a6420" stroke-width="1"/></g><circle cx="${CX}" cy="34" r="26" fill="url(#sh)"/>`;
    const defs = `<defs>${gold('sg')}<linearGradient id="nb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1a3c"/><stop offset=".6" stop-color="#16306a"/><stop offset="1" stop-color="#284d8e"/></linearGradient><linearGradient id="tg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3fae69"/><stop offset=".5" stop-color="#1d7a44"/><stop offset="1" stop-color="#0d4a28"/></linearGradient><radialGradient id="sh"><stop offset="0" stop-color="#ffe9a0" stop-opacity=".55"/><stop offset="1" stop-color="#ffe9a0" stop-opacity="0"/></radialGradient><filter id="gl" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`;
    return svg(`${defs}<rect width="${W}" height="${H}" rx="14" fill="#0a1530"/><rect x="12" y="12" width="168" height="258" rx="8" fill="url(#nb)"/>${stars}`
      + `<path d="M12 226Q60 204 110 222T180 214V262Q180 270 172 270H20Q12 270 12 262Z" fill="#e8f1ff"/><path d="M12 240Q70 224 120 242T180 236V262Q180 270 172 270H20Q12 270 12 262Z" fill="#fff"/>`
      + `<rect x="${CX - 8}" y="196" width="16" height="22" rx="2" fill="#6b3d1f" stroke="#3d220f"/>${tree}${star}`
      + `<g transform="translate(52 214)"><rect x="-11" y="-9" width="22" height="16" rx="2" fill="#c8233a"/><rect x="-2.5" y="-9" width="5" height="16" fill="#e8c063"/><path d="M0-9C-6-16-11-12-6-9M0-9C6-16 11-12 6-9" fill="none" stroke="#e8c063" stroke-width="1.8"/></g><g transform="translate(142 216)"><rect x="-9" y="-8" width="18" height="14" rx="2" fill="#2a7fc8"/><rect x="-9" y="-2.5" width="18" height="4" fill="#fff"/><path d="M0-8C-5-14-9-11-5-8M0-8C5-14 9-11 5-8" fill="none" stroke="#fff" stroke-width="1.6"/></g>`
      + snow + `<rect x="6.5" y="6.5" width="179" height="269" rx="10" fill="none" stroke="url(#sg)" stroke-width="4"/><rect x="12.5" y="12.5" width="167" height="257" rx="7" fill="none" stroke="#e8c063" stroke-opacity=".55" stroke-width="1.2"/>`
      + flake(26, 26, 0.7, '#e8c063', 0.9) + flake(166, 26, 0.7, '#e8c063', 0.9));
  }

  function pineTile() {
    // Deep pine-green felt with soft snowflakes (seamless 256 px tile).
    let flakes = '';
    for (const [x, y, s, o] of [[40, 44, 0.9, 0.16], [168, 30, 0.6, 0.12], [118, 120, 1.25, 0.15], [216, 150, 0.75, 0.13], [56, 196, 0.7, 0.12], [176, 222, 1, 0.14], [92, 250, 0.5, 0.1], [240, 70, 0.5, 0.1]]) flakes += flake(x, y, s, '#ffffff', o, 1.2);
    return svg(`<defs><filter id="f" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="3" seed="7" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .85 0 0 0 0 1 0 0 0 0 .9 0 0 0 .26 0"/></filter><filter id="g" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".012" numOctaves="2" seed="3" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 .1 0 0 0 0 .05 0 0 0 .35 0"/></filter></defs><rect width="256" height="256" fill="#0f4a30"/><rect width="256" height="256" filter="url(#g)"/><rect width="256" height="256" filter="url(#f)"/>${flakes}`, 256, 256, ' width="256" height="256"');
  }
  function tartanTile() {
    // A warm red tartan, like a blanket by the fire (seamless: the sett repeats every 128 px).
    const bands = (dir) => {
      let s = '';
      for (const off of [0, 128]) {
        const rect = (p, w, col, op) => (dir === 'v' ? `<rect x="${off + p}" y="0" width="${w}" height="256" fill="${col}" opacity="${op}"/>` : `<rect x="0" y="${off + p}" width="256" height="${w}" fill="${col}" opacity="${op}"/>`);
        s += rect(20, 34, '#0f3a26', 0.55) + rect(34, 6, '#08180f', 0.55) + rect(76, 12, '#08180f', 0.42) + rect(98, 3, '#f2c54b', 0.7) + rect(112, 2, '#fff3d6', 0.55);
      }
      return s;
    };
    return svg(`<defs><filter id="f" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="11" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 1 0 0 0 0 .9 0 0 0 0 .85 0 0 0 .22 0"/></filter><pattern id="tw" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 4L4 0" stroke="#000" stroke-width=".8" opacity=".18"/></pattern></defs><rect width="256" height="256" fill="#8c1a23"/>${bands('v')}${bands('h')}<rect width="256" height="256" fill="url(#tw)"/><rect width="256" height="256" filter="url(#f)"/>`, 256, 256, ' width="256" height="256"');
  }

  // Avatar accessories, drawn inside avatar-art.js's 200×200 head group (same space as its beanie and crown).
  function santaHat(g) {
    const fur = Array.from({ length: 15 }, (_, i) => `<circle cx="${f1(36 + i * 9)}" cy="${f1(60 + Math.sin(i * 1.7) * 1.6)}" r="${f1(7.6 + (i % 3) * 0.7)}" fill="url(#${g}f)"/>`).join('');
    return `<g><defs><linearGradient id="${g}r" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff5a5f"/><stop offset=".45" stop-color="#d0172f"/><stop offset="1" stop-color="#7a0a18"/></linearGradient><radialGradient id="${g}f" cx=".38" cy=".32" r=".75"><stop offset="0" stop-color="#ffffff"/><stop offset=".7" stop-color="#f1ece6"/><stop offset="1" stop-color="#cfc6bc"/></radialGradient><filter id="${g}b" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.2"/></filter></defs>`
      + `<ellipse cx="100" cy="66" rx="66" ry="7" fill="#000" opacity=".28" filter="url(#${g}b)"/>`
      + `<path d="M40 60C38 34 58 12 96 8C130 5 156 16 170 36C180 50 186 68 184 88C178 80 170 70 160 62L160 60Z" fill="url(#${g}r)"/>`
      + `<path d="M58 30C72 18 92 12 112 12" fill="none" stroke="#ff9aa0" stroke-width="2.4" stroke-linecap="round" opacity=".55"/><path d="M150 32C162 44 170 58 174 74" fill="none" stroke="#5a0611" stroke-width="3" stroke-linecap="round" opacity=".45"/>`
      + `<path d="M150 58C140 40 118 30 96 30" fill="none" stroke="#7a0a18" stroke-width="1.6" opacity=".35"/>`
      + fur + `<path d="M32 62Q100 50 168 62" fill="none" stroke="#fff" stroke-width="2" opacity=".6"/>`
      + `<circle cx="184" cy="90" r="11.5" fill="url(#${g}f)"/><circle cx="180" cy="86" r="3.4" fill="#fff" opacity=".9"/><circle cx="188" cy="95" r="5" fill="#cfc6bc" opacity=".35"/></g>`;
  }
  function antlers(g) {
    const side = (k) => {
      const x = (v) => f1(100 + k * v);
      return `<path d="M${x(26)} 46C${x(30)} 32 ${x(34)} 22 ${x(44)} 8C${x(46)} 4 ${x(50)} 6 ${x(48)} 10C${x(42)} 20 ${x(40)} 28 ${x(40)} 34C${x(46)} 28 ${x(56)} 24 ${x(64)} 22C${x(68)} 21 ${x(69)} 25 ${x(66)} 27C${x(56)} 30 ${x(48)} 34 ${x(42)} 42C${x(50)} 40 ${x(58)} 40 ${x(64)} 42C${x(67)} 43 ${x(66)} 47 ${x(63)} 47C${x(54)} 46 ${x(44)} 47 ${x(36)} 52Z" fill="url(#${g}a)" stroke="#4a2a12" stroke-width="1.2" stroke-linejoin="round"/>`
        + `<path d="M${x(33)} 40C${x(36)} 30 ${x(40)} 20 ${x(46)} 10" fill="none" stroke="#e6c49a" stroke-width="1.2" opacity=".6" stroke-linecap="round"/>`;
    };
    const bell = (x, y) => `<g transform="translate(${x} ${y})"><path d="M-4.6 3C-4.6-2-2.6-5 0-5S4.6-2 4.6 3L5.6 4.4H-5.6Z" fill="url(#${g}g)" stroke="#8a6420" stroke-width=".7"/><circle cy="5.4" r="1.4" fill="#8a6420"/><circle cx="-1.6" cy="-1.8" r=".9" fill="#fff" opacity=".8"/></g>`;
    return `<g><defs><linearGradient id="${g}a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c8996a"/><stop offset=".6" stop-color="#9a6a3c"/><stop offset="1" stop-color="#6e4421"/></linearGradient>${gold(g + 'g')}</defs>${side(-1)}${side(1)}`
      + `<path d="M44 60Q100 36 156 60" fill="none" stroke="#7a0a18" stroke-width="5.4" stroke-linecap="round"/><path d="M46 57.5Q100 35 154 57.5" fill="none" stroke="#ff6b74" stroke-width="1.1" stroke-linecap="round" opacity=".6"/>`
      + holly(100, 41, 0, 0.62) + bell(64, 54) + bell(136, 54) + `</g>`;
  }
  THEME.draw = {
    back: (v) => (String(v) === '1' ? candyBack() : String(v) === '2' ? starlitBack() : ''),
    table: (v) => (v === 1 ? pineTile() : v === 2 ? tartanTile() : ''),
    tableLook: (v) => (v === 1 ? { base: '#0f4a30', edge: '#e8c063' } : { base: '#8c1a23', edge: '#e8c063' }),
    acc: (j, g) => (j === 0 ? santaHat(g) : antlers(g)),
  };
  if (A && A.defineTheme) A.defineTheme(KEY, THEME);
  const acc = E.parts && E.parts.accessory;
  if (acc) for (const x of ITEMS) if (x.part === 'accessory') { while (acc.length <= x.index) acc.push(''); acc[x.index] = x.name; }
  E.extend({ items: ITEMS });

  /* ------------------------------------------------------------------ the save slice and claims */
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const num = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : 0);
  function slice(s) {
    const h = isObj(s.holiday) && s.holiday.v === 1 ? s.holiday : { v: 1 };
    h.got = [...new Set((Array.isArray(h.got) ? h.got : []).filter((d) => typeof d === 'string' && DOOR_BY_DAY[d]))].sort();
    h.track = [...new Set((Array.isArray(h.track) ? h.track : []).filter((a) => STEP_BY_AT[a]))].sort((a, b) => a - b);
    h.snow = num(h.snow);
    h.day = isObj(h.day) && /^\d{4}-\d{2}-\d{2}$/.test(h.day.id) ? { id: h.day.id, n: num(h.day.n) } : null;
    s.holiday = h;
    return h;
  }
  const owned = (s, id) => Array.isArray(s.owned) && s.owned.includes(id);
  function give(s, x) {
    let coins = x.coins || 0;
    const items = [];
    if (x.item) {
      if (owned(s, x.item)) coins += 150; // can't happen in normal play; never give nothing
      else { s.owned = [...(Array.isArray(s.owned) ? s.owned : []), x.item]; items.push(x.item); }
    }
    s.coins += coins;
    return { coins, items };
  }
  function claim(s, op) {
    const t = today();
    if (!active(t)) return null;
    const h = slice(s);
    if (typeof op.door === 'string') {
      const d = DOOR_BY_DAY[op.door];
      if (!d || d.day > t || h.got.includes(d.day)) return null;
      give(s, d);
      h.got = [...h.got, d.day].sort();
      h.snow += SNOW_DOOR;
      return { count: 1 };
    }
    if (Number.isSafeInteger(op.step)) {
      const x = STEP_BY_AT[op.step];
      if (!x || h.snow < x.at || h.track.includes(x.at)) return null;
      give(s, x);
      h.track = [...h.track, x.at].sort((a, b) => a - b);
      return { count: 1 };
    }
    return null;
  }
  // Snowflakes for every finished match during the event (fired by economy.js record(): solo, bots, Party, nearby).
  function hook(s, ev) {
    if (!ev || ev.kind !== 'match') return null;
    const t = today();
    if (!active(t)) return null;
    const h = slice(s);
    const day = h.day && h.day.id === t ? h.day : { id: t, n: 0 };
    const add = Math.max(0, Math.min(SNOW_MATCH + (ev.won ? SNOW_WIN : 0), SNOW_DAY_CAP - day.n));
    day.n += add; h.snow += add; h.day = day;
    if (add) lastGain = { n: add, at: Date.now() };
    return null;
  }
  let lastGain = null;
  E.extend({ claims: { holiday: claim }, hook });

  function info(s = E.read()) {
    const t = today(), h = slice(JSON.parse(JSON.stringify(s)));
    const doors = DOORS.map((d) => ({ ...d, got: h.got.includes(d.day), open: d.day <= t && active(t), today: d.day === t, late: d.day < t }));
    const track = TRACK.map((x) => ({ ...x, got: h.track.includes(x.at), ready: !h.track.includes(x.at) && h.snow >= x.at && active(t) }));
    const ready = doors.filter((d) => d.open && !d.got).length + track.filter((x) => x.ready).length;
    return { today: t, active: active(t), gifts: giftsOn(t), doors, track, snow: h.snow, snowToday: h.day && h.day.id === t ? h.day.n : 0, cap: SNOW_DAY_CAP, ready, todayDoor: DOOR_BY_DAY[t] || null };
  }
  async function claimOp(op) {
    const full = { type: 'holiday', ...op };
    let r;
    try { r = window.CUCloud && window.CUCloud.claimReward ? await window.CUCloud.claimReward(full) : E.claimRewardLocal(full); } catch (e) { r = { ok: false, message: e && e.message }; }
    return r || { ok: false };
  }
  const itemName = (id) => { const x = E.byId[id]; return x ? T(x.name, x.ru) : id; };
  function wear(id) {
    const x = E.byId[id];
    if (!x) return false;
    const s = E.read();
    if (!owned(s, id)) return false;
    if (x.kind === 'part') return E.saveAvatar({ ...s.avatar, accessory: x.index }) !== false;
    return E.equip(x.kind, id.slice(id.indexOf(':') + 1));
  }
  function worn(id) {
    const x = E.byId[id], s = E.read();
    if (!x) return false;
    if (x.kind === 'part') return !!s.avatar && s.avatar.accessory === x.index;
    return (s.equip || {})[x.kind] === id.slice(id.indexOf(':') + 1);
  }
  function wearAll() {
    const s = E.read();
    const pick = (a, b) => (owned(s, a) ? a : owned(s, b) ? b : null);
    const ids = [pick(HAT, ANTLERS), pick('back:' + KEY + '-2', 'back:' + KEY + '-1'), pick('table:' + KEY + '-2', 'table:' + KEY + '-1'), owned(s, 'frame:' + KEY + '-1') ? 'frame:' + KEY + '-1' : null, owned(s, 'banner:' + KEY + '-1') ? 'banner:' + KEY + '-1' : null, ['title:' + KEY + '-2', 'title:' + KEY + '-3', 'title:' + KEY + '-1'].find((x) => owned(s, x)) || null].filter(Boolean);
    for (const id of ids) wear(id);
    window.CUUiStyle && window.CUUiStyle.apply && window.CUUiStyle.apply();
    return ids.length;
  }

  /* ------------------------------------------------------------------ shared look (toast, snow, Home card) */
  if (document.head && !document.querySelector('link[data-cu-holiday]')) {
    const l = document.createElement('link');
    l.rel = 'stylesheet'; l.href = './holiday.css?v=794'; l.dataset.cuHoliday = '1';
    document.head.append(l);
  }
  const page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('cu-reduce-motion'); } catch (_) { return false; } };
  const snowOn = () => { try { return localStorage.getItem(SNOW_PREF) !== 'off'; } catch (_) { return true; } };
  function setSnow(on) { try { localStorage.setItem(SNOW_PREF, on ? 'on' : 'off'); } catch (_) {} snowfall(); }
  function snowfall() {
    const old = document.getElementById('cuHolidaySnow');
    const want = active() && snowOn() && !reduced() && (page === 'index.html' || page === '' || page === 'holiday.html');
    if (!want) { if (old) old.remove(); return; }
    if (old || !document.body) return;
    const box = document.createElement('div');
    box.id = 'cuHolidaySnow'; box.className = 'cu-holiday-snow'; box.setAttribute('aria-hidden', 'true');
    const r = rng(77);
    let html = '';
    for (let i = 0; i < 28; i++) {
      const size = 3 + r() * 5, left = r() * 100, dur = 9 + r() * 12, delay = -r() * dur, drift = (r() * 2 - 1) * 40;
      html += `<i style="left:${f1(left)}%;width:${f1(size)}px;height:${f1(size)}px;animation-duration:${f1(dur)}s;animation-delay:${f1(delay)}s;--drift:${f1(drift)}px;opacity:${f1(0.3 + r() * 0.45)}"></i>`;
    }
    box.innerHTML = html;
    document.body.append(box);
  }
  let toastTimer = 0;
  function toast(html, href) {
    if (!document.body) return;
    let el = document.getElementById('cuHolidayToast');
    if (!el) { el = document.createElement('a'); el.id = 'cuHolidayToast'; el.className = 'cu-holiday-toast'; el.setAttribute('role', 'status'); document.body.append(el); }
    el.href = href || 'holiday.html';
    el.innerHTML = html;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3600);
  }
  // A note after a match: "+8 ❄ Winter Festival", and once when a track reward becomes ready.
  let seenSnow = null;
  function watch() {
    if (!active() || page === 'holiday.html') return;
    const x = info();
    if (seenSnow === null) { seenSnow = x.snow; return; }
    if (x.snow > seenSnow) {
      const gain = x.snow - seenSnow, step = x.track.find((t) => t.ready && seenSnow < t.at && x.snow >= t.at);
      seenSnow = x.snow;
      if (step) toast(`<b>❄ ${fmt(x.snow)}</b><span>${esc(T('A Winter Festival reward is ready!', 'Награда Зимнего фестиваля готова!'))}</span>`);
      else if (lastGain && Date.now() - lastGain.at < 5000) toast(`<b>+${gain} ❄</b><span>${esc(T('Winter Festival snowflakes', 'Снежинки Зимнего фестиваля'))}</span>`);
    } else seenSnow = x.snow;
  }

  // Home: the festival card above the daily reward.
  function countdown(t) {
    const xmas = '2026-12-25', ny = '2027-01-01';
    if (t < xmas) { const n = daysBetween(t, xmas); return n === 1 ? T('Christmas is tomorrow!', 'Рождество уже завтра!') : T('{0} days to Christmas', 'До Рождества: {0} дн.').replace('{0}', n); }
    if (t === xmas) return T('Merry Christmas!', 'С Рождеством!');
    if (t < ny) { const n = daysBetween(t, ny); return n === 1 ? T('New Year is tomorrow!', 'Новый год уже завтра!') : T('{0} days to New Year', 'До Нового года: {0} дн.').replace('{0}', n); }
    if (t === ny) return T('Happy New Year!', 'С Новым годом!');
    return T('Open missed gifts until 7 January', 'Пропущенные подарки — до 7 января');
  }
  function homeCard() {
    const root = document.getElementById('cuHoliday');
    if (!root) return;
    if (!active()) { root.hidden = true; return; }
    const x = info(), d = x.todayDoor, todayGot = d && x.doors[d.i].got;
    const waiting = x.ready;
    const lead = d && !todayGot ? T("Today's gift is waiting", 'Сегодняшний подарок ждёт') : waiting ? T('A gift is waiting for you', 'Вас ждёт подарок') : d ? T("You've opened today's gift", 'Сегодняшний подарок открыт') : T('Play to collect snowflakes', 'Играйте и собирайте снежинки');
    const next = x.track.find((t) => x.snow < t.at);
    const bar = next ? Math.min(100, Math.round((x.snow / next.at) * 100)) : 100;
    root.hidden = false;
    root.innerHTML = `<a class="cu-holiday-card${waiting ? ' ready' : ''}" href="holiday.html"><span class="cu-holiday-art" aria-hidden="true">${window.CUAvatar ? window.CUAvatar.art({ ...E.read().avatar, accessory: ACC }, true) : '🎅'}</span><span class="cu-holiday-text"><small>🎄 ${esc(T('Winter Festival', 'Зимний фестиваль'))} · ${esc(countdown(x.today))}</small><strong>${esc(lead)}</strong><span class="cu-holiday-bar" aria-hidden="true"><i style="width:${bar}%"></i></span><em>❄ ${fmt(x.snow)}${next ? ' / ' + fmt(next.at) : ''} · ${esc(T('Works without internet', 'Работает без интернета'))}</em></span>${waiting ? `<b class="cu-holiday-badge">${waiting > 9 ? '9+' : waiting}</b>` : '<span class="cu-holiday-go" aria-hidden="true">→</span>'}</a>`;
  }

  /* ------------------------------------------------------------------ the festival page (holiday.html) */
  const DOOR_ICONS = ['🎅', '🍪', '🍬', '🎄', '⛄', '🔔', '🧦', '🌙', '🦌', '🎁', '🎆'];
  function rewardText(x) {
    const parts = [];
    if (x.item) parts.push(itemName(x.item));
    if (x.coins) parts.push('+' + fmt(x.coins) + ' 🪙');
    return parts.join(' · ');
  }
  function preview(id, big) {
    const x = E.byId[id];
    if (!x) return '';
    if (x.kind === 'part' && window.CUAvatar) return `<div class="item-art hol-avatar">${window.CUAvatar.art({ ...E.read().avatar, accessory: x.index }, !big)}</div>`;
    if (x.kind === 'title' && A && A.titleHtml) return `<div class="hol-title-prev">${A.titleHtml(x.id.slice(6))}</div>`;
    return A && A.preview ? A.preview(x, { animate: big }) : '';
  }
  function dateLabel(id) {
    const [y, m, d] = id.split('-').map(Number);
    try { return new Date(y, m - 1, d).toLocaleDateString(document.documentElement.lang || undefined, { day: 'numeric', month: 'short' }); } catch (_) { return id; }
  }
  let busy = false, flash = '';
  function pageRender() {
    const root = document.getElementById('holidayContent');
    if (!root) return;
    const x = info(), s = E.read();
    const wallet = document.getElementById('wallet');
    if (wallet) wallet.textContent = '🪙 ' + fmt(s.coins);
    if (!active(x.today)) {
      const ended = x.today > END;
      root.innerHTML = `<section class="hol-hero"><div class="hol-hero-text"><small>🎄 ${esc(T('Winter Festival', 'Зимний фестиваль'))}</small><h2>${esc(ended ? T('The Winter Festival has ended', 'Зимний фестиваль закончился') : T('The Winter Festival starts on 22 December', 'Зимний фестиваль начнётся 22 декабря'))}</h2><p>${esc(ended ? T('Thanks for playing! Every item you collected is yours to keep.', 'Спасибо за игру! Все собранные предметы остаются у вас.') : '')}</p></div></section>${collectionHtml(s)}`;
      bindWear(root);
      return;
    }
    const doors = x.doors.map((d) => {
      const state = d.got ? 'got' : d.open ? (d.today ? 'today' : 'late') : 'locked';
      const label = d.got ? T('Opened', 'Открыт') : d.open ? (d.today ? T('Open now', 'Открыть') : T('Missed · open now', 'Пропущен · открыть')) : T('Locked', 'Закрыт');
      return `<li><button type="button" class="hol-door ${state}" data-door="${d.day}"${d.open && !d.got && !busy ? '' : ' aria-disabled="true"'} aria-label="${esc(dateLabel(d.day) + ': ' + (d.got || d.open ? rewardText(d) : T('Locked', 'Закрыт')))}"><span class="hol-door-day">${esc(dateLabel(d.day))}</span><span class="hol-door-icon" aria-hidden="true">${d.got ? (d.item ? '🎁' : '🪙') : d.open ? DOOR_ICONS[d.i] : '🔒'}</span><span class="hol-door-gift">${esc(d.got || d.open ? rewardText(d) : '')}</span><small>${esc(label)}</small></button></li>`;
    }).join('');
    const next = x.track.find((t) => x.snow < t.at), top = TRACK[TRACK.length - 1].at;
    const steps = x.track.map((t) => `<li class="hol-step${t.got ? ' got' : t.ready ? ' ready' : ''}" style="--at:${(t.at / top) * 100}%"><div class="hol-step-art">${t.item ? preview(t.item) : '<div class="item-art hol-coins">🪙</div>'}</div><b>❄ ${t.at}</b><span>${esc(rewardText(t))}</span>${t.got ? `<small>✓ ${esc(T('Collected', 'Получено'))}</small>` : t.ready ? `<button type="button" class="club-gold hol-claim" data-step="${t.at}">${esc(T('Claim', 'Забрать'))}</button>` : `<small>${esc(T('{0} more', 'ещё {0}').replace('{0}', t.at - x.snow))}</small>`}</li>`).join('');
    const pct = Math.min(100, (x.snow / top) * 100);
    root.innerHTML = `<section class="hol-hero"><div class="hol-hero-text"><small>🎄 ${esc(T('Winter Festival', 'Зимний фестиваль'))} · ${esc(T('until 7 January', 'до 7 января'))}</small><h2>${esc(countdown(x.today))}</h2><p>${esc(T('Open a gift every day until New Year, play any game to collect snowflakes and dress up for the holidays. Everything works without internet, also in nearby play.', 'Открывайте подарок каждый день до Нового года, играйте в любые игры, чтобы собирать снежинки, и наряжайтесь к празднику. Всё работает без интернета, и в игре рядом тоже.'))}</p><button type="button" class="club-gold hol-wear-all">${esc(T('Wear my holiday look', 'Надеть праздничный образ'))}</button></div><div class="hol-hero-art" aria-hidden="true">${window.CUAvatar ? window.CUAvatar.portrait(s.avatar, s.equip && s.equip.frame) : ''}</div></section>`
      + (flash ? `<p class="hol-flash" role="status">${flash}</p>` : '')
      + `<section class="club-panel hol-panel"><div class="hol-head"><h2>🎁 ${esc(T('Gift calendar', 'Календарь подарков'))}</h2><small>${esc(T('A new door opens every day. Missed doors stay open until 7 January.', 'Каждый день открывается новая дверца. Пропущенные можно открыть до 7 января.'))}</small></div><ol class="hol-doors">${doors}</ol></section>`
      + `<section class="club-panel hol-panel"><div class="hol-head"><h2>❄ ${esc(T('Snowflake track', 'Снежная дорожка'))}</h2><small>${esc(T('Every finished match gives 5 snowflakes and a win 3 more, in any game: solo, against bots, in Party or nearby without internet. Opening a gift gives 10.', 'Каждая сыгранная партия даёт 5 снежинок, а победа ещё 3, в любой игре: одному, с ботами, в Party или рядом без интернета. Открытый подарок даёт 10.'))}</small></div><div class="hol-snow-count"><b>❄ ${fmt(x.snow)}</b><span>${next ? esc(T('Next reward at {0}', 'Следующая награда: {0}').replace('{0}', next.at)) : esc(T('Track complete!', 'Дорожка пройдена!'))}</span><small>${esc(T('From matches today: {0} of {1}', 'Из партий сегодня: {0} из {1}').replace('{0}', x.snowToday).replace('{1}', x.cap))}</small></div><div class="hol-track-bar" aria-hidden="true"><i style="width:${f1(pct)}%"></i></div><ol class="hol-steps">${steps}</ol></section>`
      + collectionHtml(s)
      + `<section class="club-panel hol-panel hol-settings"><label class="hol-switch"><input type="checkbox" id="holSnow"${snowOn() ? ' checked' : ''}><span>${esc(T('Falling snow on Home', 'Падающий снег на главной'))}</span></label><p class="quiet">${esc(T('Without internet, gifts are saved on this device and reach your account the next time you are online.', 'Без интернета подарки сохраняются на этом устройстве и попадут в аккаунт, когда появится интернет.'))}</p></section>`;
    root.querySelectorAll('.hol-door[data-door]').forEach((b) => b.addEventListener('click', () => { if (b.getAttribute('aria-disabled') !== 'true') openDoor(b.dataset.door); }));
    root.querySelectorAll('.hol-claim[data-step]').forEach((b) => b.addEventListener('click', () => claimStep(+b.dataset.step)));
    const all = root.querySelector('.hol-wear-all');
    if (all) all.addEventListener('click', () => { const n = wearAll(); flash = esc(n ? T('Your holiday look is on. Merry Christmas!', 'Праздничный образ надет. С Рождеством!') : T('Open your first gift to get a holiday look.', 'Откройте первый подарок, чтобы получить праздничный образ.')); pageRender(); });
    const sw = root.querySelector('#holSnow');
    if (sw) sw.addEventListener('change', () => setSnow(sw.checked));
    bindWear(root);
  }
  function collectionHtml(s) {
    const tiles = ITEMS.map((x) => {
      const has = owned(s, x.id), on = has && worn(x.id), R = window.CURarity;
      const where = DOORS.find((d) => d.item === x.id) ? T('Gift calendar · {0}', 'Календарь · {0}').replace('{0}', dateLabel(DOORS.find((d) => d.item === x.id).day)) : T('Snowflake track · {0} ❄', 'Снежная дорожка · {0} ❄').replace('{0}', (TRACK.find((t) => t.item === x.id) || {}).at);
      return `<li class="hol-item${has ? ' owned' : ''}${R && R.cardClass ? ' ' + R.cardClass(x) : ''}">${preview(x.id)}<b>${esc(T(x.name, x.ru))}</b>${R && R.badge ? R.badge(x, { short: false }) : ''}<small>${esc(has ? '' : where)}</small>${has ? (x.kind === 'title' || x.kind === 'banner' || x.kind === 'frame' || x.kind === 'back' || x.kind === 'table' || x.kind === 'part' ? `<button type="button" class="club-btn hol-wear" data-wear="${x.id}"${on ? ' disabled' : ''}>${esc(on ? T('Wearing', 'Надето') : T('Wear', 'Надеть'))}</button>` : '') : '<span class="hol-lock" aria-hidden="true">🔒</span>'}</li>`;
    }).join('');
    return `<section class="club-panel hol-panel"><div class="hol-head"><h2>✨ ${esc(T('Holiday collection', 'Праздничная коллекция'))}</h2><small>${esc(T('Only from the Winter Festival, never in the shop. You keep them forever.', 'Только с Зимнего фестиваля, в магазине их нет. Остаются у вас навсегда.'))}</small></div><ul class="hol-items">${tiles}</ul></section>`;
  }
  function bindWear(root) {
    root.querySelectorAll('.hol-wear[data-wear]').forEach((b) => b.addEventListener('click', () => { if (wear(b.dataset.wear)) { flash = esc(T('{0} is on.', '{0}: надето.').replace('{0}', itemName(b.dataset.wear))); window.CUUiStyle && window.CUUiStyle.apply && window.CUUiStyle.apply(); } pageRender(); }));
  }
  function celebrate(title, gifts, coins) {
    const dlg = document.getElementById('holidayCelebrate');
    const first = gifts[0];
    if (!dlg || !dlg.showModal) { flash = esc(title); return; }
    document.getElementById('holCelebrateTitle').textContent = title;
    document.getElementById('holCelebrateArt').innerHTML = first ? preview(first, true) : '<div class="item-art hol-coins big">🪙</div>';
    document.getElementById('holCelebrateText').textContent = [...gifts.map(itemName), coins ? '+' + fmt(coins) + ' ' + T('coins', 'монет') : ''].filter(Boolean).join(' · ');
    const wearBtn = document.getElementById('holCelebrateWear');
    const wearable = first && E.byId[first];
    wearBtn.hidden = !wearable;
    wearBtn.onclick = () => { if (first && wear(first)) { window.CUUiStyle && window.CUUiStyle.apply && window.CUUiStyle.apply(); flash = esc(T('{0} is on.', '{0}: надето.').replace('{0}', itemName(first))); } dlg.close(); pageRender(); };
    document.getElementById('holCelebrateClose').onclick = () => dlg.close();
    try { dlg.showModal(); } catch (_) {}
    try { window.CUHaptics && window.CUHaptics.tap && window.CUHaptics.tap(); } catch (_) {}
  }
  async function run(op, x, title) {
    if (busy) return;
    busy = true; flash = ''; pageRender();
    const before = E.read();
    const r = await claimOp(op);
    busy = false;
    if (r && r.ok) {
      const after = E.read(), gifts = (after.owned || []).filter((id) => !(before.owned || []).includes(id) && E.byId[id] && E.byId[id].holiday);
      flash = r.offline ? esc(T('Saved on this device. It goes to your account when you are back online.', 'Сохранено на устройстве. Попадёт в аккаунт, когда появится интернет.')) : '';
      pageRender();
      celebrate(title, gifts, Math.max(0, after.coins - before.coins));
    } else { flash = esc((r && r.message) || T('Could not open the gift. Try again.', 'Не удалось открыть подарок. Попробуйте ещё раз.')); pageRender(); }
  }
  const openDoor = (day) => run({ door: day }, DOOR_BY_DAY[day], T('Your gift for {0}', 'Ваш подарок на {0}').replace('{0}', dateLabel(day)));
  const claimStep = (at) => run({ step: at }, STEP_BY_AT[at], T('Snowflake reward', 'Награда за снежинки'));

  function refresh() {
    homeCard();
    if (page === 'holiday.html') { if (!busy) pageRender(); }
    else watch();
  }
  window.addEventListener('cu-economy-change', refresh);
  window.addEventListener('cu-cloud-applied', refresh);
  function boot() { refresh(); snowfall(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  // The date changes at midnight (and the page may stay open for days on a trip).
  let lastDay = today();
  setInterval(() => { const t = today(); if (t !== lastDay) { lastDay = t; refresh(); snowfall(); } }, 60000);

  window.CUHoliday = {
    KEY, ACC, START, LAST_DOOR, END, DOORS, TRACK, ITEMS, theme: THEME,
    today, active, info, claim: claimOp, wear, worn, wearAll, setSnow, snowOn,
    ready: () => { try { return active() ? info().ready : 0; } catch (_) { return 0; } },
  };
})();

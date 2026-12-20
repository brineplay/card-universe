// Card Universe 7.0 — player club emblems: 32 original shield emblems drawn as SVG,
// a 16-colour palette made for the dark felt theme, and frames that grow with the
// club's level (silver, bronze, gold, platinum, and an animated mythic frame at 20).
// window.CUClubEmblem.svg(emblem, [shieldColour, glyphColour], {level, size, title}) -> SVG markup.
// Emblems 24-27 unlock at club level 5 and 28-31 at level 10; colours 10-12 at level 3
// and 13-15 at level 7 (the server checks the same rules in backend/clubs/service.cjs).
(() => {
  'use strict';
  const PALETTE = ['#2f8f5b', '#e5c582', '#c2413b', '#3a6fd8', '#f3ead2', '#8a5cd1', '#1fa5a0', '#e08a2e', '#e06b8f', '#5b6b78', '#7fd1a3', '#9e1b3c', '#22305e', '#cfd8e3', '#14181b', '#5fe0d0'];
  const COLOR_NAMES = ['Emerald', 'Gold', 'Crimson', 'Sapphire', 'Ivory', 'Violet', 'Teal', 'Amber', 'Rose', 'Slate', 'Jade', 'Ruby', 'Midnight', 'Platinum', 'Obsidian', 'Aurora'];
  const NAMES = ['Spade', 'Heart', 'Diamond', 'Club', 'Crown', 'Star', 'Lightning', 'Flame', 'Moon', 'Sun', 'Key', 'Tower', 'Crossed swords', 'Laurel', 'Mountain', 'Wave',
    'Leaf', 'Eye', 'Dice', 'Jester', 'Poker chip', 'Rocket', 'Compass', 'Hourglass', 'Phoenix', 'Gem', 'Trident', 'Royal spade', 'Card fan', 'Twin crowns', 'Comet', 'Ace'];
  const emblemLevel = i => (i >= 28 ? 10 : i >= 24 ? 5 : 1);
  const colorLevel = i => (i >= 13 ? 7 : i >= 10 ? 3 : 1);
  const r = n => Math.round(n * 10) / 10;
  const star = (cx, cy, R, ri, n = 5, rot = -90) => 'M' + Array.from({ length: n * 2 }, (_, i) => {
    const a = (rot + i * 180 / n) * Math.PI / 180, d = i % 2 ? ri : R;
    return r(cx + d * Math.cos(a)) + ' ' + r(cy + d * Math.sin(a));
  }).join('L') + 'Z';
  const around = (n, f) => Array.from({ length: n }, (_, i) => f(i * 360 / n)).join('');
  const SPADE = 'M32 13c-6 8-14 12-14 19 0 5 4 8 8 8 2 0 4-1 5-2-1 4-3 7-6 9h14c-3-2-5-5-6-9 1 1 3 2 5 2 4 0 8-3 8-8 0-7-8-11-14-19z';
  const CROWN = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M2 24 0 4l9 8 8-12 8 12 9-8-2 20z"/><path d="M2 27h30v4H2z"/><circle cx="17" cy="16" r="2.4" fill="#B"/></g>`;
  // #G = glyph colour, #B = shield colour (used for cut-outs).
  const GLYPHS = [
    `<path d="${SPADE}"/>`,
    '<path d="M32 47C22 40 15 34 15 26c0-5 4-9 9-9 3 0 6 2 8 5 2-3 5-5 8-5 5 0 9 4 9 9 0 8-7 14-17 21z"/>',
    '<path d="M32 12 46 31 32 50 18 31z"/><path d="M32 19 41 31 32 43 23 31z" fill="#B" opacity=".35"/>',
    '<circle cx="32" cy="21" r="7.5"/><circle cx="22.5" cy="33" r="7.5"/><circle cx="41.5" cy="33" r="7.5"/><path d="M30 32h4l3 15H27z"/>',
    CROWN(15, 15, 1),
    `<path d="${star(32, 32, 18, 7.5)}"/>`,
    '<path d="M36 11 19 35h11l-4 18 19-26H34z"/>',
    '<path d="M32 11c2 9 13 13 13 25 0 8-6 14-13 14s-13-6-13-14c0-6 4-10 7-14 1 4 3 7 6 7-2-6-2-12 0-18z"/><path d="M32 33c2 3 5 5 5 9 0 3-2 5-5 5s-5-2-5-5c0-4 3-6 5-9z" fill="#B" opacity=".45"/>',
    '<path d="M39 13a19 19 0 1 0 0 37 15 15 0 1 1 0-37z"/><circle cx="44" cy="22" r="2"/><circle cx="48" cy="31" r="1.5"/>',
    '<circle cx="32" cy="31" r="9"/>' + around(8, a => `<path d="M30.5 12h3l-1.5 7z" transform="rotate(${a} 32 31)"/>`),
    '<circle cx="23" cy="31" r="7.5" fill="none" stroke="#G" stroke-width="4.5"/><path d="M29 28.5h20v5h-3v6h-4.5v-6h-2.5v4h-4.5v-4H29z"/>',
    '<path d="M20 14h5v5h4.5v-5h5v5H39v-5h5v11l-4 3v13l4 4v4H20v-4l4-4V28l-4-3z"/><path d="M30 33h4v8h-4z" fill="#B" opacity=".5"/>',
    [45, -45].map(a => `<g transform="rotate(${a} 32 31)"><path d="M30.2 10h3.6l.8 28h-5.2z"/><path d="M24 37h16v3.4H24z"/><path d="M30.6 40.4h2.8v7h-2.8z"/><circle cx="32" cy="49" r="2.2"/></g>`).join(''),
    [1, -1].map(sx => `<g transform="translate(32 0) scale(${sx} 1) translate(-32 0)"><path d="M29 49A17 17 0 0 1 20 18" fill="none" stroke="#G" stroke-width="2.2" stroke-linecap="round"/>` +
      [118, 140, 162, 184, 206, 228].map(a => { const x = r(32 + 15.5 * Math.cos(a * Math.PI / 180)), y = r(33 - 15.5 * Math.sin(a * Math.PI / 180) * -1); return `<ellipse cx="${x}" cy="${y}" rx="5.6" ry="2.5" transform="rotate(${a + 90 - 35} ${x} ${y})"/>`; }).join('') + '</g>').join('') +
      `<path d="${star(32, 30, 6.5, 2.8)}"/>`,
    '<path d="M11 48 26 23l6 9 7-13 14 29z"/><path d="M26 23l4.2 6.6-2.4-1.4-2.6 3-2.2-2.6zM39 19l4.6 9.4-3-1.6-2.4 2.8-2.2-3.6z" fill="#B" opacity=".55"/>',
    [-8, 4].map(dy => `<path transform="translate(0 ${dy})" d="M11 34c5-6 10-6 15 0s10 6 15 0 8-6 12-2v6c-4-3-7-2-12 2s-10 6-15 0-10-6-15 0z"/>`).join(''),
    '<path d="M17 47c0-19 13-31 32-32 0 19-12 32-32 32z"/><path d="M19 45 44 20" stroke="#B" stroke-width="2.2" stroke-linecap="round" opacity=".6"/><path d="M27 37h9M33 31h7M24 33v-8" stroke="#B" stroke-width="1.8" stroke-linecap="round" opacity=".5"/>',
    '<path d="M10 31c6-10 14-14 22-14s16 4 22 14c-6 10-14 14-22 14S16 41 10 31z"/><circle cx="32" cy="31" r="8" fill="#B"/><circle cx="32" cy="31" r="4"/><circle cx="34" cy="29" r="1.4" fill="#B"/>',
    '<rect x="15" y="14" width="34" height="34" rx="7"/>' + [[23, 22], [41, 22], [32, 31], [23, 40], [41, 40]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.4" fill="#B"/>`).join(''),
    '<path d="M12 27c9-1 14 6 16 14l4-23 4 23c2-8 7-15 16-14l-7 17H19z"/><path d="M18 45h28v4H18z"/><circle cx="12" cy="25" r="3.4"/><circle cx="32" cy="15" r="3.4"/><circle cx="52" cy="25" r="3.4"/>',
    '<circle cx="32" cy="31" r="18"/><circle cx="32" cy="31" r="12" fill="#B"/><circle cx="32" cy="31" r="8.5"/>' + around(6, a => `<path d="M29.5 13h5v5.5h-5z" fill="#B" transform="rotate(${a} 32 31)"/>`) + `<path d="${star(32, 31, 5, 2.2)}" fill="#B"/>`,
    '<path d="M32 10c8 7 10 17 8 28H24c-2-11 0-21 8-28z"/><path d="M24 31l-7 9v7l8-5zM40 31l7 9v7l-8-5z"/><circle cx="32" cy="24" r="3.6" fill="#B"/><path d="M27 40h10l-2 6c-1 3-5 3-6 0z" opacity=".8"/>',
    `<path d="${star(32, 31, 19, 4.2, 4)}"/><path d="${star(32, 31, 10, 3, 4, -45)}" opacity=".75"/><circle cx="32" cy="31" r="3.2" fill="#B"/>`,
    '<path d="M19 12h26v4h-2c0 8-8 11-8 15s8 7 8 15h2v4H19v-4h2c0-8 8-11 8-15s-8-7-8-15h-2z"/><path d="M26 18h12c-1 4-6 6-6 9-0-3-5-5-6-9zM25 45c1-5 7-6 7-9 0 3 6 4 7 9z" fill="#B" opacity=".55"/>',
    // Level 5
    '<path d="M32 50c-3-6-3-11 0-15-7 2-13 0-18-7 7 0 11-1 14-4-3-4-4-9-2-13 3 3 5 7 5 10 1-4 2-7 5-10 2 4 1 9-2 13 3 3 7 4 14 4-5 7-11 9-18 7 3 4 3 9 0 15z"/><circle cx="32" cy="19" r="1.8" fill="#B"/>',
    '<path d="M20 20h24l7 9-19 21-19-21z"/><path d="M13 29h38M24 20l-4 9 12 21 12-21-4-9M32 20v9" fill="none" stroke="#B" stroke-width="1.6" opacity=".55"/>',
    '<path d="M30 25h4v26h-4z"/><path d="M19 17h4v8c0 3 2 5 5 5h8c3 0 5-2 5-5v-8h4v8c0 5-4 9-9 9h-8c-5 0-9-4-9-9z"/><path d="M21 9l4.5 8h-9zM43 9l4.5 8h-9zM32 9l4.5 8h-9z"/>',
    CROWN(22, 9, 0.6) + '<path d="M32 23c-5 7-12 10-12 16 0 4 3 7 7 7 2 0 3-1 4-2-1 3-2 5-5 7h12c-3-2-4-4-5-7 1 1 2 2 4 2 4 0 7-3 7-7 0-6-7-9-12-16z"/>',
    // Level 10
    [-22, 0, 22].map((a, i) => `<g transform="rotate(${a} 32 50)"><rect x="23" y="13" width="18" height="27" rx="3" stroke="#B" stroke-width="1.6"/>${i === 1 ? `<path d="${SPADE}" fill="#B" transform="translate(32 27) scale(.42) translate(-32 -31)"/>` : ''}</g>`).join(''),
    CROWN(17, 9, 0.88) + `<g opacity=".75">${CROWN(23, 30, 0.53)}</g>`,
    '<circle cx="41" cy="22" r="8"/><path d="M35 27 12 50l5-12-7-1 25-15z" opacity=".85"/><path d="M36 31 22 45" stroke="#B" stroke-width="1.6" opacity=".5"/>' + `<path d="${star(19, 18, 3.5, 1.4)}"/>`,
    '<rect x="17" y="11" width="30" height="41" rx="4.5"/>' + `<path d="${SPADE}" fill="#B" transform="translate(32 32) scale(.6) translate(-32 -31)"/>` +
      `<path d="${SPADE}" fill="#B" transform="translate(22 18) scale(.18) translate(-32 -31)"/><path d="${SPADE}" fill="#B" transform="translate(42 45) scale(.18) rotate(180) translate(-32 -31)"/>`,
  ];
  const SHIELD = 'M32 3 57 11v19c0 15-11 25-25 31C18 55 7 45 7 30V11z';
  const TIERS = [[20, 'mythic'], [15, '#d6ecff'], [10, '#e5c582'], [5, '#c98a4b'], [1, '#97a69c']];
  const mix = (hex, k) => { const n = parseInt(hex.slice(1), 16), f = c => Math.max(0, Math.min(255, Math.round(k > 0 ? c + (255 - c) * k : c * (1 + k)))); return '#' + [n >> 16, n >> 8 & 255, n & 255].map(c => f(c).toString(16).padStart(2, '0')).join(''); };
  let seq = 0;
  function style() {
    if (document.getElementById('cuEmblemStyle')) return;
    const s = document.createElement('style');
    s.id = 'cuEmblemStyle';
    s.textContent = '.cu-emblem{display:inline-block;vertical-align:middle;flex:none;filter:drop-shadow(0 3px 6px #0006)}.cu-emblem svg{display:block;width:100%;height:100%}.cu-emblem-mythic .cu-emblem-frame{animation:cuEmblemHue 7s linear infinite}.cu-emblem-mythic{filter:drop-shadow(0 0 7px #ff5a7a88) drop-shadow(0 3px 6px #0006)}@keyframes cuEmblemHue{to{filter:hue-rotate(360deg)}}@media (prefers-reduced-motion:reduce){.cu-emblem-mythic .cu-emblem-frame{animation:none}}html[data-card-motion=reduced] .cu-emblem-mythic .cu-emblem-frame{animation:none}';
    (document.head || document.documentElement).append(s);
  }
  function svg(emblem, colors, opts = {}) {
    const e = Number.isInteger(emblem) && emblem >= 0 && emblem < GLYPHS.length ? emblem : 0;
    const c = Array.isArray(colors) ? colors : [0, 1];
    const base = PALETTE[c[0]] || PALETTE[0], glyph = PALETTE[c[1]] || PALETTE[1];
    const level = Math.max(1, Math.min(20, opts.level | 0 || 1)), tier = TIERS.find(([l]) => level >= l)[1], size = opts.size || 48, id = 'cue' + (++seq);
    const frame = tier === 'mythic' ? `url(#${id}m)` : tier;
    if (typeof document !== 'undefined') style();
    const title = opts.title ? `<title>${String(opts.title).replace(/[<&>"]/g, ch => '&#' + ch.charCodeAt(0) + ';')}</title>` : '';
    return `<span class="cu-emblem${tier === 'mythic' ? ' cu-emblem-mythic' : ''}" style="width:${size}px;height:${size}px" role="img" aria-label="${NAMES[e]}">` +
      `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${title}<defs>` +
      `<linearGradient id="${id}s" x1="0" y1="0" x2=".3" y2="1"><stop offset="0" stop-color="${mix(base, 0.28)}"/><stop offset=".55" stop-color="${base}"/><stop offset="1" stop-color="${mix(base, -0.45)}"/></linearGradient>` +
      `<linearGradient id="${id}m" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff4d6d"/><stop offset=".35" stop-color="#ffd166"/><stop offset=".7" stop-color="#5fe0d0"/><stop offset="1" stop-color="#b388ff"/></linearGradient>` +
      `<clipPath id="${id}c"><path d="${SHIELD}"/></clipPath></defs>` +
      `<path d="${SHIELD}" fill="url(#${id}s)"/>` +
      `<g clip-path="url(#${id}c)"><path d="M0 0h64v22C44 30 22 14 0 24z" fill="#fff" opacity=".09"/></g>` +
      `<g fill="${glyph}" stroke-linejoin="round">` + GLYPHS[e].replace(/#G/g, glyph).replace(/#B/g, mix(base, -0.25)) + '</g>' +
      `<path class="cu-emblem-frame" d="${SHIELD}" fill="none" stroke="${frame}" stroke-width="${level >= 10 ? 3.4 : 2.6}"/>` +
      (level >= 15 ? `<path d="M32 7 53 13.6v16.2" fill="none" stroke="#fff" stroke-width="1.2" opacity=".35" stroke-linecap="round"/>` : '') +
      '</svg></span>';
  }
  window.CUClubEmblem = { svg, PALETTE, COLOR_NAMES, NAMES, COUNT: GLYPHS.length, emblemLevel, colorLevel };
})();

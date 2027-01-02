/* Card Universe 7.14 — Premium: the small amount of behaviour behind premium.css.
   Everything here is decoration. It never changes a game's state, never blocks a click and never moves an
   element that holds a card in flight. If anything here fails, the page works exactly as before.
   - Line icons instead of emoji in the app's navigation (play switcher, Home, menu, common buttons).
   - Which game is on the table (data-pr-game on <html>) so each game gets its own atmosphere.
   - Cards that arrive in your hand settle in; the status line flashes when it changes.
   - UNO: the current colour glows behind the discard pile.
   - Match results: a win gets a gold badge and confetti, a loss a calm badge (from CUEconomy.record).
   - Coins count up when they change, with a "+N" that floats away.
   - Tooltips for icon-only buttons on computers, and a page fade when a browser lacks view transitions. */
(() => {
  'use strict';
  if (window.CUPremium) return;
  const doc = document, html = doc.documentElement;
  const PAGE = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  const reduced = () => html.dataset.cardMotion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Entrance animations only when the page opens in front of the player: a page opened in the background
  // (or in a hidden pane) shows at once instead of waiting for an animation that is not being drawn.
  // (ui-style.js sets pr-anim in <head>; it comes off once the entrance is over.)
  if (doc.visibilityState === 'hidden' || reduced()) html.classList.remove('pr-anim');
  setTimeout(() => html.classList.remove('pr-anim'), 1400);

  /* ------------------------------------------------------------------ icons */
  // 24×24 line icons, drawn for Card Universe (round caps, 1.9 stroke).
  const P = {
    cards: '<rect x="8" y="3" width="12" height="17" rx="2.2"/><path d="M8 6.5 4.6 7.6a1.8 1.8 0 0 0-1.1 2.3l3.6 10.4a1.8 1.8 0 0 0 2.3 1.1L14 20"/><path d="m14 8.2-2.4 3.3 2.4 3.3 2.4-3.3z"/>',
    uno: '<rect x="5" y="2.5" width="14" height="19" rx="2.6"/><ellipse cx="12" cy="12" rx="4.6" ry="6.6" transform="rotate(28 12 12)"/>',
    friends: '<circle cx="9" cy="8.2" r="3.4"/><path d="M2.8 20c.6-3.6 3.1-5.6 6.2-5.6s5.6 2 6.2 5.6"/><path d="M15.6 5.2a3.2 3.2 0 0 1 0 6.1M17.6 14.6c2 .7 3.3 2.5 3.7 5.4"/>',
    puzzle: '<path d="M10 3.5h-4A1.5 1.5 0 0 0 4.5 5v4a2 2 0 1 1 0 4v6A1.5 1.5 0 0 0 6 20.5h4a2 2 0 1 1 4 0h4a1.5 1.5 0 0 0 1.5-1.5v-4a2 2 0 1 0 0-4V5A1.5 1.5 0 0 0 18 3.5h-4a2 2 0 1 0-4 0z"/>',
    learn: '<path d="M2.5 9 12 4.5 21.5 9 12 13.5z"/><path d="M6.5 11v4.6c1.4 1.5 3.3 2.3 5.5 2.3s4.1-.8 5.5-2.3V11"/><path d="M21.5 9v5.5"/>',
    ticket: '<path d="M3.5 7.5A1.5 1.5 0 0 1 5 6h14a1.5 1.5 0 0 1 1.5 1.5V10a2 2 0 0 0 0 4v2.5A1.5 1.5 0 0 1 19 18H5a1.5 1.5 0 0 1-1.5-1.5V14a2 2 0 0 0 0-4z"/><path d="M14 6v2M14 11v2M14 16v2"/>',
    shield: '<path d="M12 2.8 19.5 5.6v5.6c0 4.6-3.1 8.4-7.5 10-4.4-1.6-7.5-5.4-7.5-10V5.6z"/><path d="m8.8 12 2.2 2.2 4.3-4.5"/>',
    bag: '<path d="M5.2 8h13.6l-1 12.1a1.6 1.6 0 0 1-1.6 1.4H7.8a1.6 1.6 0 0 1-1.6-1.4z"/><path d="M8.8 10V7a3.2 3.2 0 0 1 6.4 0v3"/>',
    trophy: '<path d="M7.5 4h9v5.5a4.5 4.5 0 0 1-9 0z"/><path d="M7.5 6H4.2v1.4A3.6 3.6 0 0 0 7.8 11M16.5 6h3.3v1.4a3.6 3.6 0 0 1-3.6 3.6"/><path d="M12 14v3.5M8.5 20.5h7M9.5 17.5h5v3h-5z"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.8"/><circle cx="12" cy="12" r="1.2"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c.8-4 3.7-6.2 7.5-6.2s6.7 2.2 7.5 6.2"/>',
    backpack: '<path d="M6 9a6 6 0 0 1 12 0v10.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 19.5z"/><path d="M9.5 3.6V2.8h5v.8M9 14h6v3.5H9z"/>',
    book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/><path d="M8.5 7.5h7"/>',
    gear: '<circle cx="12" cy="12" r="3.1"/><path d="M12 2.8v2.4M12 18.8v2.4M4.2 7.5l2.1 1.2M17.7 15.3l2.1 1.2M4.2 16.5l2.1-1.2M17.7 8.7l2.1-1.2"/><circle cx="12" cy="12" r="6.6"/>',
    sparkle: '<path d="M12 3.5 13.9 9 19.5 11l-5.6 2L12 18.5 10.1 13 4.5 11 10.1 9z"/><path d="M18.5 3.5v3M17 5h3M5.5 17.5v3M4 19h3"/>',
    link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/>',
    phone: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.6"/><path d="M10.5 18.5h3"/>',
    nearby: '<path d="M4.5 12a7.5 7.5 0 0 1 15 0"/><path d="M7.8 12a4.2 4.2 0 0 1 8.4 0"/><circle cx="12" cy="12.5" r="1.4"/><path d="M12 14v6.5"/>',
    qr: '<rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1.2"/><rect x="14" y="3.5" width="6.5" height="6.5" rx="1.2"/><rect x="3.5" y="14" width="6.5" height="6.5" rx="1.2"/><path d="M14 14h2.5v2.5H14zM18 18h2.5v2.5H18zM18 14h2.5M14 18.5v2"/>',
    copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2.2"/><path d="M15.5 8.5V5.2A1.7 1.7 0 0 0 13.8 3.5H5.2a1.7 1.7 0 0 0-1.7 1.7v8.6a1.7 1.7 0 0 0 1.7 1.7h3.3"/>',
    gamepad: '<path d="M7.5 7h9a5 5 0 0 1 4.9 4l.7 3.9a2.6 2.6 0 0 1-4.6 2.2L15.6 15H8.4l-1.9 2.1a2.6 2.6 0 0 1-4.6-2.2l.7-3.9A5 5 0 0 1 7.5 7z"/><path d="M8 10v3M6.5 11.5h3M15.5 10.8h.01M17.5 12.6h.01"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.3-4.5L4 8.5"/><path d="M4 4v4.5h4.5"/><path d="M4 13a8 8 0 0 0 14.3 4.5L20 15.5"/><path d="M20 20v-4.5h-4.5"/>',
    globe: '<circle cx="12" cy="12" r="8.8"/><path d="M3.2 12h17.6M12 3.2c2.4 2.4 3.6 5.3 3.6 8.8s-1.2 6.4-3.6 8.8c-2.4-2.4-3.6-5.3-3.6-8.8S9.6 5.6 12 3.2z"/>',
    lock: '<rect x="4.5" y="10.5" width="15" height="10.5" rx="2.4"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><path d="M12 14.5v2.5"/>',
    cloud: '<path d="M7 18.5h10.2a4.3 4.3 0 0 0 .6-8.6A6 6 0 0 0 6.3 11 3.8 3.8 0 0 0 7 18.5z"/>',
    download: '<path d="M12 3.5v11M7.5 10l4.5 4.5 4.5-4.5"/><path d="M4.5 17.5v1.5A1.5 1.5 0 0 0 6 20.5h12a1.5 1.5 0 0 0 1.5-1.5v-1.5"/>',
    logout: '<path d="M14.5 4.5h3A1.5 1.5 0 0 1 19 6v12a1.5 1.5 0 0 1-1.5 1.5h-3"/><path d="M10 16.5 5.5 12 10 7.5M5.5 12H15"/>',
    key: '<circle cx="8" cy="15.5" r="4.2"/><path d="m11 12.5 8.5-8.5M16.5 7l2.5 2.5M14 9.5l2 2"/>',
    save: '<path d="M5 3.5h11.2L20.5 7.8V19a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19V5A1.5 1.5 0 0 1 5 3.5z"/><path d="M7.5 3.5v5h8v-5M7.5 20.5v-6.5h9v6.5"/>',
    compass: '<circle cx="12" cy="12" r="8.8"/><path d="m15.6 8.4-2.2 5-5 2.2 2.2-5z"/>',
    repeat: '<path d="M17 2.8 20.5 6.3 17 9.8"/><path d="M3.5 11.5V10a3.7 3.7 0 0 1 3.7-3.7h13.3"/><path d="M7 21.2 3.5 17.7 7 14.2"/><path d="M20.5 12.5V14a3.7 3.7 0 0 1-3.7 3.7H3.5"/>',
    flame: '<path d="M12 21.5c3.9 0 6.5-2.7 6.5-6.4 0-3.3-2.2-5.2-3.5-7.6-.6 1.9-1.7 2.9-2.9 3.3.4-3.1-.8-6.2-3.6-8.3.1 3.6-1.5 5.5-2.8 7.2C4.6 11.2 5.5 13.6 5.5 15.1c0 3.7 2.6 6.4 6.5 6.4z"/>',
    gift: '<rect x="3.5" y="8.5" width="17" height="4" rx="1.2"/><path d="M5 12.5v7a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5v-7M12 8.5v12.5"/><path d="M12 8.5C9.5 8.5 7.5 7.6 7.5 5.8a2 2 0 0 1 3.6-1.2L12 6l.9-1.4a2 2 0 0 1 3.6 1.2c0 1.8-2 2.7-4.5 2.7z"/>',
    chart: '<path d="M4 20.5h16.5"/><rect x="5.5" y="11" width="3" height="6.5" rx="1"/><rect x="10.8" y="6.5" width="3" height="11" rx="1"/><rect x="16" y="3.5" width="3" height="14" rx="1"/>',
    bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2H4.5z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/>',
    chat: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9.5a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 3.8v-3.8h0A1.5 1.5 0 0 1 4 15z"/><path d="M8 9h8M8 12.2h5"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2.2"/><path d="m3.8 6.3 8.2 6.2 8.2-6.2"/>',
    crown: '<path d="m3.5 8 4.2 3.8L12 5l4.3 6.8L20.5 8l-1.6 10.5H5.1z"/><path d="M5.5 21h13"/>',
    vote: '<rect x="4" y="11" width="16" height="9.5" rx="1.6"/><path d="M8.5 11 11 4.5l5 1.8L14 11"/><path d="M8 15.5h8"/>',
    dice: '<rect x="3.5" y="3.5" width="17" height="17" rx="3.5"/><circle cx="8.2" cy="8.2" r="1.1"/><circle cx="15.8" cy="15.8" r="1.1"/><circle cx="12" cy="12" r="1.1"/><circle cx="15.8" cy="8.2" r="1.1"/><circle cx="8.2" cy="15.8" r="1.1"/>',
    play: '<path d="M7.5 4.8v14.4a.8.8 0 0 0 1.2.7l11.5-7.2a.8.8 0 0 0 0-1.4L8.7 4.1a.8.8 0 0 0-1.2.7z"/>',
    timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 2M9.5 2.5h5M12 2.5V6"/>',
    paw: '<circle cx="7" cy="9.5" r="1.9"/><circle cx="10.5" cy="5.8" r="1.9"/><circle cx="14.5" cy="5.8" r="1.9"/><circle cx="18" cy="9.5" r="1.9"/><path d="M12.5 11.5c-2.8 0-5.5 3.2-5.5 5.9 0 1.8 1.2 3.1 3 3.1 1 0 1.7-.5 2.5-.5s1.5.5 2.5.5c1.8 0 3-1.3 3-3.1 0-2.7-2.7-5.9-5.5-5.9z"/>',
    home: '<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>',
    tools: '<path d="M14.6 6.3a4 4 0 0 0 5.1 5.1l-8.4 8.4a2.2 2.2 0 0 1-3.1-3.1z"/><path d="m6 3.5 3.5 3.5-1.5 1.5L4.5 5z"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    star: '<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
    heart: '<path d="M12 20.3S3.5 15.4 3.5 9.3A4.4 4.4 0 0 1 12 7.2a4.4 4.4 0 0 1 8.5 2.1c0 6.1-8.5 11-8.5 11z"/>',
    medal: '<circle cx="12" cy="15" r="5.5"/><path d="M8.5 10.7 6 3.5h4l2 4.5 2-4.5h4l-2.5 7.2"/><path d="m12 12.6.8 1.6 1.8.3-1.3 1.2.3 1.8-1.6-.8-1.6.8.3-1.8-1.3-1.2 1.8-.3z"/>',
    bolt: '<path d="M13.5 2.5 5 13.5h6l-1 8 8.5-11h-6z"/>',
    edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6L3.5 8.5"/><path d="M3.5 4v4.5H8M12 7.5V12l3 2"/>',
    tree: '<path d="M12 2.8 6.5 10h2.8L5.5 15.5h4L6 20.5h12l-3.5-5h4L14.7 10h2.8z"/><path d="M12 20.5v2"/>',
    party: '<path d="M4 20.5 8.5 7.8l7.7 7.7z"/><path d="M13.5 8.5c1-2.2 3-3 5-2.6M15.5 11.5c1.6-.6 3.3-.2 4.5 1M11 5.5c.2-1.2-.2-2.3-1-3"/><path d="M19 3.5h.01M20.5 8.5h.01M16 2.5h.01"/>',
    magic: '<path d="m4 20 11-11M13 4.5v2M17.5 9h2M16 6l1.4-1.4M18 12.5l-1.4-1.4"/><path d="m13.5 8 2.5 2.5"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    sound: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/>',
    vibrate: '<rect x="7.5" y="3.5" width="9" height="17" rx="2"/><path d="M4.5 8v8M19.5 8v8M2.5 10v4M21.5 10v4"/>',
    text: '<path d="M4 19 9 5h1l5 14M6 14h7"/><path d="M15.5 19l2.8-7.5h.4L21.5 19M16.5 16.5h4"/>',
    palette: '<path d="M12 3.5a8.5 8.5 0 0 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.3-1.2-1.7-1.2-2.8 0-1 .8-1.6 1.8-1.6h2.1a4 4 0 0 0 4-4C20.5 6.6 16.7 3.5 12 3.5z"/><circle cx="7.8" cy="11" r="1.1"/><circle cx="10.5" cy="7.3" r="1.1"/><circle cx="15" cy="7.6" r="1.1"/>',
    moon: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>',
    help: '<circle cx="12" cy="12" r="8.8"/><path d="M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.8M12 17h.01"/>',
    flag: '<path d="M5 21V4M5 4.5h11.5l-2 4 2 4H5"/>',
    check: '<path d="m4.5 12.5 5 5 10-11"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
  };
  const EMOJI = {
    '🌈': 'uno', '👥': 'friends', '👫': 'friends', '🧑‍🤝‍🧑': 'friends', '🧩': 'puzzle', '🎓': 'learn', '🎟️': 'ticket', '🎟': 'ticket', '🛡️': 'shield', '🛡': 'shield',
    '🛍️': 'bag', '🛍': 'bag', '🏆': 'trophy', '🎯': 'target', '👤': 'user', '🎒': 'backpack', '📖': 'book', '⚙️': 'gear', '⚙': 'gear', '✨': 'sparkle',
    '🎉': 'party', '🔗': 'link', '📱': 'phone', '📶': 'nearby', '🔳': 'qr', '📋': 'copy', '🎮': 'gamepad', '🔄': 'refresh', '🌐': 'globe', '🔐': 'lock',
    '☁️': 'cloud', '☁': 'cloud', '⬇️': 'download', '🚪': 'logout', '🔑': 'key', '💾': 'save', '🧭': 'compass', '🌍': 'globe', '🔁': 'repeat', '🔥': 'flame',
    '🎁': 'gift', '📊': 'chart', '🔔': 'bell', '💬': 'chat', '✉️': 'mail', '👑': 'crown', '🗳️': 'vote', '🗳': 'vote', '🎲': 'dice', '▶': 'play', '▶️': 'play',
    '⏱️': 'timer', '🐾': 'paw', '🏠': 'home', '🛠️': 'tools', '🛠': 'tools', '👁': 'eye', '👁️': 'eye', '⭐': 'star', '🏅': 'medal', '🥇': 'medal', '⚡': 'bolt',
    '✎': 'edit', '✏️': 'edit', '📅': 'calendar', '🗓️': 'calendar', '🕘': 'history', '📜': 'history', '🎄': 'tree', '🃏': 'cards', '🪄': 'magic', '🎩': 'magic',
    '⚔️': 'trophy', '🏟️': 'trophy',
    '🔊': 'sound', '🔈': 'sound', '🎵': 'sound', '📳': 'vibrate', '🗣️': 'chat', '🔤': 'text', '🎨': 'palette', '♿': 'user', '🌙': 'moon', '🧠': 'sparkle',
    '❓': 'help', '🆘': 'help', '📨': 'mail', '📝': 'edit', 'ℹ️': 'help', '🏁': 'flag', '🚩': 'flag', '📣': 'bell', '🔒': 'lock', '🧹': 'refresh', '🗑️': 'x',
  };
  const svg = (name, cls = 'pr-ico') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${P[name]}</svg>`;
  const keyOf = (t) => {
    t = (t || '').trim();
    if (!t) return null;
    if (EMOJI[t]) return EMOJI[t];
    const bare = t.replace(/\uFE0F/g, '');
    return EMOJI[bare] || EMOJI[bare + '\uFE0F'] || null;
  };
  // Slots whose whole content is a single emoji: the emoji becomes a line icon.
  const SLOTS = '.cu-ps-icon,.cu-quick-ico,.cu-launch-icon:not(.cu-launch-uno),.cu-home-club a>span:first-child,.cu-menu-ico,.cu-hub-ico,.cu-quest-ico,.cu-setting-icon';
  function iconSlots(rootEl) {
    for (const e of rootEl.querySelectorAll(SLOTS)) {
      if (e.dataset.prIco === '1' && e.querySelector('svg.pr-ico')) continue;
      if (e.children.length && !e.querySelector(':scope>svg.pr-ico')) continue; // an image or real art: leave it
      const k = keyOf(e.textContent);
      if (!k) continue;
      e.dataset.prIco = '1';
      e.dataset.prEmoji = e.textContent.trim();
      e.classList.add('pr-ico-slot');
      e.innerHTML = svg(k);
    }
  }
  // Buttons that polish.js decorates with an emoji (data-cu-icon): the same icon drawn as a line icon.
  function iconButtons(rootEl) {
    for (const b of rootEl.querySelectorAll('.cu-emoji[data-cu-icon]')) {
      const k = keyOf(b.dataset.cuIcon);
      if (!k) continue;
      const first = b.firstElementChild;
      if (first && first.classList.contains('pr-ico') && first.dataset.k === k) continue;
      b.querySelectorAll(':scope>svg.pr-ico').forEach((s) => s.remove());
      b.insertAdjacentHTML('afterbegin', svg(k));
      b.firstElementChild.dataset.k = k;
      b.classList.add('pr-ico-btn');
    }
  }
  // Text that starts with an emoji and a space ("👥 Play with friends") in a few known controls.
  const LEAD = '.cu-friends-start,#create,#join,#local,#nearby,#arenaFind,.cu-menu-tile>b,.cu-coach-link,.cu-hub-kicker';
  function iconLeads(rootEl) {
    for (const e of rootEl.querySelectorAll(LEAD)) {
      const n = e.firstChild;
      if (!n) continue;
      if (n.nodeType === 1 && n.getAttribute?.('aria-hidden') === 'true' && n.tagName === 'SPAN' && !n.classList.contains('pr-ico-slot')) {
        const k = keyOf(n.textContent);
        if (k) { n.classList.add('pr-ico-slot'); n.innerHTML = svg(k); }
        continue;
      }
      if (n.nodeType !== 3) continue;
      const m = /^\s*(\S+)\s+/u.exec(n.nodeValue);
      if (!m) continue;
      const k = keyOf(m[1]);
      if (!k) continue;
      n.nodeValue = n.nodeValue.slice(m[0].length);
      e.insertAdjacentHTML('afterbegin', svg(k) + ' ');
      e.classList.add('pr-ico-btn');
    }
  }

  // Icon-only buttons that start out empty (UNO's fullscreen button) get their icon.
  function emptyButtons() {
    const f = doc.getElementById('fullscreen');
    if (f && !f.textContent.trim() && !f.querySelector('svg')) f.innerHTML = svg('expand');
  }

  /* ------------------------------------------------------------------ which game */
  const GAME_BY_TITLE = [[/durak|дурак/i, 'durak'], [/blackjack|блэкджек/i, 'blackjack'], [/twenty-one|очко/i, 'ochko'], [/hold'?em|poker|покер|холдем/i, 'poker']];
  function gameId() {
    if (PAGE === 'poker.html') return 'poker';
    if (PAGE === 'uno.html') return 'uno';
    const title = doc.getElementById('title')?.textContent || '';
    for (const [re, id] of GAME_BY_TITLE) if (re.test(title)) return id;
    if (PAGE === 'library.html') {
      const t = doc.querySelector('.tile.selected[data-game]') || Array.from(doc.querySelectorAll('.tile[data-game][style*="outline"]')).find((e) => !/outline:\s*none/.test(e.getAttribute('style') || ''));
      if (t && t.dataset.game) return t.dataset.game;
    }
    return '';
  }
  function markGame() {
    const g = gameId();
    if ((html.dataset.prGame || '') !== g) { if (g) html.dataset.prGame = g; else delete html.dataset.prGame; }
    if (PAGE === 'uno.html') {
      const top = doc.querySelector('#top .card');
      let c = '';
      if (top) c = ['red', 'blue', 'green', 'yellow'].find((k) => top.classList.contains(k)) || '';
      if (!c || top?.classList.contains('wild')) {
        const t = (doc.getElementById('color')?.textContent || '').toLowerCase();
        c = /red|крас|rojo|rot|rouge|vermel|czerw|rosso|červen|черв/.test(t) ? 'red' : /blue|син|azul|blau|bleu|niebies|blu|modr|син/.test(t) ? 'blue' : /green|зел|verde|grün|vert|ziel|zelen/.test(t) ? 'green' : /yellow|жёлт|желт|amarill|gelb|jaune|amarel|żółt|giall|žlut|жовт/.test(t) ? 'yellow' : c;
      }
      if ((html.dataset.prUnoColor || '') !== c) { if (c) html.dataset.prUnoColor = c; else delete html.dataset.prUnoColor; }
    }
  }

  /* ------------------------------------------------------------------ cards arriving */
  const seen = new WeakMap(); // hand element -> Set of card ids last seen
  const HANDS = '#hand,#friendHand,#pkHand';
  function cardKey(c, i) { return c.dataset.id || c.dataset.motion || c.dataset.card || c.getAttribute('aria-label') || ('#' + i); }
  function settleHands() {
    for (const h of doc.querySelectorAll(HANDS)) {
      const cards = Array.from(h.querySelectorAll(':scope>.card,:scope>.fcard,:scope>.pk-card,:scope>*>.card,:scope>*>.fcard'));
      const keys = cards.map(cardKey);
      const before = seen.get(h);
      seen.set(h, new Set(keys));
      // The first render of a hand is the deal itself (motion.js flies those in); only later arrivals settle.
      if (!before || reduced()) continue;
      let n = 0;
      cards.forEach((c, i) => {
        if (before.has(keys[i]) || c.classList.contains('pr-card-in')) return;
        if (n > 8) return;
        c.style.animationDelay = (n++ * 45) + 'ms';
        c.classList.add('pr-card-in');
        c.addEventListener('animationend', () => { c.classList.remove('pr-card-in'); c.style.animationDelay = ''; }, { once: true });
      });
    }
  }
  // Party lobby: a player who joins slides into their seat.
  const rosterSeen = new WeakMap();
  function lobbyArrivals() {
    const r = doc.getElementById('roster');
    if (!r) return;
    const rows = Array.from(r.querySelectorAll(':scope>.roster-item:not(.empty-seat)'));
    const keys = rows.map((x) => x.querySelector('b')?.textContent || '');
    const before = rosterSeen.get(r);
    rosterSeen.set(r, new Set(keys));
    if (!before || reduced()) return;
    rows.forEach((x, i) => { if (!before.has(keys[i])) x.classList.add('pr-join'); });
  }
  // The status line on the felt flashes gold when its words change (someone played, it is your turn …).
  const lastStatus = new WeakMap();
  function flashStatus() {
    for (const s of doc.querySelectorAll('.board .status,#pkTurn')) {
      const t = s.textContent.trim();
      const was = lastStatus.get(s);
      lastStatus.set(s, t);
      if (was === undefined || was === t || !t || reduced()) continue;
      s.classList.remove('pr-flash'); void s.offsetWidth; s.classList.add('pr-flash');
    }
  }

  /* ------------------------------------------------------------------ results */
  let lastResult = null; // { won, at }
  function hookEconomy() {
    const E = window.CUEconomy;
    if (!E || E.__prHooked || typeof E.record !== 'function') return false;
    const orig = E.record;
    E.record = function (game, won) {
      try { lastResult = { won: !!won, at: Date.now() }; setTimeout(showResult, 30); setTimeout(showResult, 400); } catch (e) { /* decoration only */ }
      return orig.apply(this, arguments);
    };
    E.__prHooked = true;
    return true;
  }
  function badge(won) {
    const d = doc.createElement('div');
    d.className = 'pr-result-badge ' + (won ? 'win' : 'loss');
    d.setAttribute('aria-hidden', 'true');
    d.innerHTML = svg(won ? 'trophy' : 'refresh');
    return d;
  }
  function showResult() {
    if (!lastResult || Date.now() - lastResult.at > 6000) return;
    const won = lastResult.won;
    // Card games and UNO: the match dialog. Party and friend matches: their result panel.
    const box = [doc.getElementById('modal'), doc.getElementById('result'), doc.querySelector('.party-result:not([hidden])')].find((e) => e && !e.hidden && !e.closest('[hidden]'));
    if (!box || box.dataset.prShown === String(lastResult.at)) return;
    box.dataset.prShown = String(lastResult.at);
    box.classList.toggle('pr-win', won); box.classList.toggle('pr-loss', !won);
    const body = box.id === 'modal' ? doc.getElementById('modalBody') : box;
    body?.querySelector(':scope>.pr-result-badge')?.remove();
    body?.prepend(badge(won));
    if (won) confetti();
    const clear = () => { box.classList.remove('pr-win', 'pr-loss'); };
    new MutationObserver((m, o) => { if (box.hidden) { clear(); o.disconnect(); } }).observe(box, { attributes: true, attributeFilter: ['hidden'] });
  }
  // Poker: #pkResult carries data-won (poker.js).
  function pokerResult() {
    const r = doc.getElementById('pkResult');
    if (!r || r.hidden) return;
    const key = r.textContent.length + ':' + (r.dataset.won || '');
    if (r.dataset.prShown === key) return;
    r.dataset.prShown = key;
    const won = r.dataset.won === '1';
    r.classList.toggle('pr-win', won);
    const h = r.querySelector('h2');
    if (h) h.classList.toggle('pr-win-title', won);
    r.querySelector(':scope>.pr-result-badge')?.remove();
    r.prepend(badge(won));
    if (won) confetti(70);
  }
  function confetti(count = 130) {
    if (reduced()) return;
    const c = doc.createElement('canvas');
    c.className = 'pr-confetti';
    c.setAttribute('aria-hidden', 'true');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = innerWidth, H = innerHeight;
    c.width = W * dpr; c.height = H * dpr;
    doc.body.appendChild(c);
    const x = c.getContext('2d');
    if (!x) { c.remove(); return; }
    x.scale(dpr, dpr);
    const colors = ['#f8e3a6', '#e9c46a', '#c8963e', '#ffffff', '#46d39a', '#ef5a5f', '#6fb6ff'];
    const parts = Array.from({ length: count }, (_, i) => {
      // Two cannons in the lower corners shoot up and in.
      const left = i % 2 === 0;
      const sp = Math.min(1.4, Math.max(.7, W / 700));
      return { x: left ? -10 : W + 10, y: H * .78, vx: (left ? 1 : -1) * (4 + Math.random() * 9) * sp, vy: -(11 + Math.random() * 9) * Math.min(1.25, Math.max(.8, H / 800)), r: Math.random() * Math.PI, vr: (Math.random() - .5) * .3, w: 5 + Math.random() * 6, h: 8 + Math.random() * 8, col: colors[i % colors.length], s: Math.random() < .25 };
    });
    const t0 = performance.now();
    (function tick(now) {
      const k = (now - t0) / 1000;
      x.clearRect(0, 0, W, H);
      for (const p of parts) {
        p.vy += .32; p.vx *= .985; p.vy *= .995; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        x.save(); x.translate(p.x, p.y); x.rotate(p.r);
        x.globalAlpha = Math.max(0, 1 - Math.max(0, k - 1.6) / .8);
        x.fillStyle = p.col;
        if (p.s) { x.beginPath(); x.arc(0, 0, p.w / 2, 0, 7); x.fill(); } else x.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 2)) + 1);
        x.restore();
      }
      if (k < 2.4) requestAnimationFrame(tick); else c.remove();
    })(t0);
  }

  /* ------------------------------------------------------------------ coins */
  const COINS = '#homeCoins,.cu-menu-coins,.cu-wallet-pill [data-coins],#pkCoins';
  const coinWas = new WeakMap();
  const num = (t) => { const m = (t || '').replace(/[\s\u00a0\u202f,.](?=\d{3}\b)/g, '').match(/\d+/); return m ? +m[0] : NaN; };
  function coins() {
    for (const e of doc.querySelectorAll(COINS)) {
      if (e.dataset.prCounting === '1') continue;
      const v = num(e.textContent);
      const was = coinWas.get(e);
      coinWas.set(e, v);
      if (!Number.isFinite(v) || !Number.isFinite(was) || v === was) continue;
      const pill = e.closest('.cu-wallet-pill,.cu-menu-coins') || e;
      if (reduced()) continue;
      pill.classList.remove('pr-coin-bump'); void pill.offsetWidth; pill.classList.add('pr-coin-bump');
      if (v > was) {
        countUp(e, was, v);
        const r = pill.getBoundingClientRect();
        if (r.width) {
          const p = doc.createElement('div');
          p.className = 'pr-plus';
          p.textContent = '+' + (v - was).toLocaleString();
          p.style.left = (r.left + r.width / 2 - 14) + 'px';
          p.style.top = (r.top - 6) + 'px';
          doc.body.appendChild(p);
          setTimeout(() => p.remove(), 1200);
        }
      }
    }
  }
  function countUp(e, from, to) {
    // Rewrite only the digits of the text node that holds the number, so any icon next to it stays.
    const walker = doc.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    let node = null;
    while (walker.nextNode()) if (/\d/.test(walker.currentNode.nodeValue)) { node = walker.currentNode; break; }
    if (!node) return;
    const final = node.nodeValue;
    const fmt = (n) => final.replace(/\d[\d\s\u00a0\u202f,.]*\d|\d/, n.toLocaleString());
    e.dataset.prCounting = '1';
    const t0 = performance.now(), ms = Math.min(900, 300 + Math.log10(Math.max(10, to - from)) * 180);
    (function step(now) {
      const k = Math.min(1, (now - t0) / ms), u = 1 - Math.pow(1 - k, 3);
      if (!node.isConnected) { delete e.dataset.prCounting; return; }
      if (k < 1) { node.nodeValue = fmt(Math.round(from + (to - from) * u)); requestAnimationFrame(step); }
      else { node.nodeValue = final; delete e.dataset.prCounting; coinWas.set(e, to); }
    })(t0);
  }

  /* ------------------------------------------------------------------ tooltips */
  let tip = null, tipFor = null, tipTimer = 0;
  function tipText(el) {
    if (!el || el.closest('.cu-bottom-nav,.hand,#friendHand,.pk-hand,.card,.fcard,.pk-card,.tile')) return '';
    const label = el.getAttribute('data-tip') || el.getAttribute('aria-label') || el.getAttribute('title') || '';
    if (!label) return '';
    const visible = (el.innerText || '').replace(/[^\p{L}\p{N}]+/gu, '');
    return visible.length >= 2 ? '' : label; // only for icon-only buttons
  }
  function showTip(el) {
    const t = tipText(el);
    if (!t) return hideTip();
    if (el.hasAttribute('title')) { el.dataset.tip = el.getAttribute('title'); el.removeAttribute('title'); }
    if (!tip) { tip = doc.createElement('div'); tip.className = 'pr-tip'; tip.setAttribute('role', 'tooltip'); doc.body.appendChild(tip); }
    tip.textContent = t;
    tipFor = el;
    const r = el.getBoundingClientRect();
    tip.style.left = '0px'; tip.style.top = '0px';
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2));
    let top = r.top - h - 8;
    if (top < 6) top = r.bottom + 8;
    tip.style.left = left + 'px'; tip.style.top = top + 'px';
    requestAnimationFrame(() => tip && tip.classList.add('on'));
  }
  function hideTip() { clearTimeout(tipTimer); tipFor = null; if (tip) tip.classList.remove('on'); }
  function tooltips() {
    if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    doc.addEventListener('pointerover', (e) => {
      const el = e.target.closest?.('button,a,[role=button]');
      if (el === tipFor) return;
      hideTip();
      if (el) tipTimer = setTimeout(() => showTip(el), 380);
    }, { passive: true });
    doc.addEventListener('pointerdown', hideTip, { passive: true, capture: true });
    doc.addEventListener('focusin', (e) => { if (e.target.matches?.(':focus-visible')) showTip(e.target); });
    doc.addEventListener('focusout', hideTip);
    addEventListener('scroll', hideTip, { passive: true, capture: true });
  }

  /* ------------------------------------------------------------------ page fade (fallback) */
  function pageFade() {
    if ('CSSViewTransitionRule' in window) return; // the browser cross-fades pages itself (premium.css)
    doc.addEventListener('click', (e) => {
      if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || reduced()) return;
      const a = e.target.closest?.('a[href]');
      if (!a || a.target && a.target !== '_self' || a.hasAttribute('download')) return;
      const u = new URL(a.href, location.href);
      if (u.origin !== location.origin || (u.pathname === location.pathname && u.search === location.search)) return;
      if (!/\.html$|\/$/.test(u.pathname)) return;
      e.preventDefault();
      html.classList.add('pr-leaving');
      setTimeout(() => { location.href = u.href; }, 130);
    });
    addEventListener('pageshow', () => html.classList.remove('pr-leaving'));
  }

  /* ------------------------------------------------------------------ toasts (for other scripts) */
  function toast(text, ms = 2400) {
    const t = doc.createElement('div');
    t.className = 'pr-toast'; t.setAttribute('role', 'status'); t.textContent = text;
    doc.body.appendChild(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 260); }, ms);
  }

  /* ------------------------------------------------------------------ run */
  let queued = false;
  function sweep() {
    queued = false;
    try {
      iconSlots(doc); iconButtons(doc); iconLeads(doc); emptyButtons();
      markGame(); settleHands(); lobbyArrivals(); flashStatus(); coins(); pokerResult();
      hookEconomy();
    } catch (e) { /* decoration only */ }
  }
  function queue() { if (!queued) { queued = true; requestAnimationFrame(sweep); } }
  function start() {
    sweep();
    new MutationObserver(queue).observe(doc.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'class', 'data-cu-icon'] });
    addEventListener('cu-economy-change', queue);
    addEventListener('app-language', queue);
    tooltips();
    pageFade();
  }
  window.CUPremium = { icon: (k) => (P[k] ? svg(k) : ''), toast, confetti };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
})();

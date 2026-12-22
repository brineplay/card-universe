// Card Universe 7.6.3 — pranks in Party. The administrator hosting a Party can send a short, harmless prank to
// one player or everyone: flip their cards, make the cards dance, silly card backs, tomatoes, a horn or a fake
// "You lost" that turns into "Just kidding". Nothing here changes the game: no move, card or result is touched,
// every effect lasts a few seconds, and nothing covers the buttons (pointer-events: none), so everyone can still
// take their turn. No strong flashing; with "reduce motion" the effects are still, short fades.
// Every player's device has this file (the effect plays there); only the administrator sees the Prank buttons.
(() => {
  'use strict';
  const T = (en) => en; // locales.js translates the text on the page
  const KINDS = ['flip', 'dance', 'backs', 'tomato', 'horn', 'lost'];
  const LABELS = {
    flip: '🙃 Flip their cards',
    dance: '💃 Make the cards dance',
    backs: '🤡 Silly card backs',
    tomato: '🍅 Throw tomatoes',
    horn: '📯 Horn',
    lost: '😱 Fake “You lost”',
  };
  const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const timers = {};

  function css() {
    if (document.getElementById('cuPrankCss')) return;
    const s = document.createElement('style');
    s.id = 'cuPrankCss';
    s.textContent = `
.cu-prank-flip #friendHand,.cu-prank-flip .fcard.back{transform:rotate(180deg);transition:transform .5s ease}
@keyframes cuPrankDance{0%,100%{transform:translateY(0) rotate(0)}25%{transform:translateY(-10px) rotate(-8deg)}75%{transform:translateY(-4px) rotate(8deg)}}
.cu-prank-dance .fcard{animation:cuPrankDance .6s ease-in-out infinite}
.cu-prank-dance .fcard:nth-child(2n){animation-delay:-.3s}
.cu-prank-backs .fcard.back{position:relative}
.cu-prank-backs .fcard.back::after{content:'🤡';position:absolute;inset:0;display:grid;place-items:center;font-size:2em;background:#ffd84a;border-radius:inherit;z-index:3}
.cu-prank-layer{position:fixed;inset:0;pointer-events:none;z-index:2147483000;overflow:hidden}
.cu-prank-item{position:absolute;font-size:52px;transition:transform .7s cubic-bezier(.3,.1,.4,1),opacity .6s ease;will-change:transform,opacity}
.cu-prank-card{position:absolute;left:50%;top:38%;transform:translate(-50%,-50%);min-width:min(320px,84vw);padding:22px 26px;border-radius:22px;background:#1b1f27f2;color:#fff;text-align:center;box-shadow:0 20px 60px #0009;border:2px solid #ffffff2a;transition:opacity .4s ease}
.cu-prank-card b{display:block;font-size:30px;margin-bottom:6px}
.cu-prank-card small{display:block;font-size:15px;opacity:.85}
@media (prefers-reduced-motion: reduce){.cu-prank-dance .fcard{animation:none}.cu-prank-item{transition:opacity .4s ease}}`;
    document.head.append(s);
  }
  function layer() {
    let l = document.querySelector('.cu-prank-layer');
    if (!l) { l = document.createElement('div'); l.className = 'cu-prank-layer'; l.setAttribute('aria-live', 'polite'); document.body.append(l); }
    return l;
  }
  // A class on <html> for a few seconds (flip, dance, card backs).
  function timed(cls, ms) {
    const html = document.documentElement;
    html.classList.add(cls);
    clearTimeout(timers[cls]);
    timers[cls] = setTimeout(() => html.classList.remove(cls), ms);
  }
  function item(text, x, y) {
    const e = document.createElement('div');
    e.className = 'cu-prank-item'; e.textContent = text; e.setAttribute('aria-hidden', 'true');
    e.style.left = x + 'vw'; e.style.top = y + 'vh';
    layer().append(e);
    return e;
  }
  function tomatoes() {
    for (let i = 0; i < 5; i++) {
      const x = 10 + Math.random() * 75, y = 20 + Math.random() * 55;
      const e = item('🍅', x, 110);
      setTimeout(() => {
        if (!still()) e.style.transform = `translateY(${-(110 - y)}vh)`;
        else { e.style.top = y + 'vh'; }
        setTimeout(() => { e.textContent = '💥'; e.style.opacity = '.9'; }, still() ? 50 : 700);
        setTimeout(() => { e.style.opacity = '0'; }, 1700);
        setTimeout(() => e.remove(), 2400);
      }, i * 150);
    }
  }
  function horn() {
    const e = item('📯', 44, 30);
    e.style.fontSize = '80px';
    setTimeout(() => { e.style.opacity = '0'; }, 1100);
    setTimeout(() => e.remove(), 1800);
    if (window.CUSound?.enabled && !window.CUSound.enabled()) return;
    try {
      const A = window.AudioContext || window.webkitAudioContext, ctx = new A(), g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + 0.03);
      g.gain.setValueAtTime(0.18, ctx.currentTime + 0.5);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.75);
      g.connect(ctx.destination);
      for (const [f, at] of [[349, 0], [262, 0.28]]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth'; o.frequency.value = f; o.connect(g);
        o.start(ctx.currentTime + at); o.stop(ctx.currentTime + at + 0.3);
      }
      setTimeout(() => ctx.close().catch(() => {}), 1200);
    } catch (_) {}
  }
  function lost(from) {
    const c = document.createElement('div');
    c.className = 'cu-prank-card'; c.setAttribute('role', 'status');
    const b = document.createElement('b'), s = document.createElement('small');
    const line = (el, emoji, text, extra) => {
      const i = document.createElement('span'), t = document.createElement('span');
      i.setAttribute('aria-hidden', 'true'); i.textContent = emoji ? emoji + ' ' : ''; t.textContent = T(text);
      el.replaceChildren(i, t);
      if (extra) { const x = document.createElement('span'); x.dataset.noTranslate = ''; x.textContent = ' · ' + extra; el.append(x); }
    };
    line(b, '😢', 'You lost!'); line(s, '', 'Game over.');
    c.append(b, s); layer().append(c);
    setTimeout(() => { line(b, '😜', 'Just kidding!'); line(s, '', 'The game goes on.', from); }, 2000);
    setTimeout(() => { c.style.opacity = '0'; }, 3600);
    setTimeout(() => c.remove(), 4100);
  }
  // Plays a prank on this device. `from` is the sender's name at the table.
  function play(kind, from) {
    if (!KINDS.includes(kind)) return false;
    from = typeof from === 'string' ? from.slice(0, 40) : '';
    css();
    if (kind === 'flip') timed('cu-prank-flip', 4000);
    else if (kind === 'dance') timed('cu-prank-dance', 4000);
    else if (kind === 'backs') timed('cu-prank-backs', 20000);
    else if (kind === 'tomato') tomatoes();
    else if (kind === 'horn') horn();
    else if (kind === 'lost') lost(from);
    return true;
  }
  window.CUPranks = { KINDS, LABELS, play };
})();

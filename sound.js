/* Card Universe 7.4: sound effects.
   One small set of card sounds shared by every game, made with the Web Audio API (no audio files,
   so they work offline and cost nothing to download):
     card   you play a card            slide  a card moves (bots, deals, the other players)
     draw   a card is drawn            shuffle a new deck is shuffled
     win    you win a match            lose   a match ends without a win
     effect a special card (UNO skip, +2…) tap   a setting changes
   Settings > Sound has the master volume and the effects switch. They are device preferences
   (localStorage cu-sound-v1), not part of the cloud save. Haptics are separate (haptics.js).
   Pages call CUSound.play(name); every call is safe when sound is off or audio is unavailable. */
(() => {
  'use strict';
  if (window.CUSound) return;
  const KEY = 'cu-sound-v1';
  const DEFAULTS = { on: true, volume: 0.6 };
  // Sounds of the same group closer together than this are merged (a tap that also animates a card).
  const GROUP = { card: 'card', slide: 'card', draw: 'card', shuffle: 'deck', win: 'end', lose: 'end', effect: 'fx', tap: 'ui' };
  const GAP = { card: 110, deck: 400, end: 1500, fx: 120, ui: 60 };

  function read() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
    s = s && typeof s === 'object' ? s : {};
    const v = Number(s.volume);
    return { on: s.on !== false, volume: Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : DEFAULTS.volume };
  }
  let st = read();
  let ctx = null, out = null, noise = null;
  const last = {};

  function audio() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch (e) { ctx = null; return null; }
    out = ctx.createGain();
    out.connect(ctx.destination);
    gain();
    return ctx;
  }
  // Volume feels even on a squared curve; 0.6 on the slider is a comfortable default.
  function gain() { if (out) out.gain.value = st.volume * st.volume * 0.9; }
  function noiseBuffer() {
    if (noise) return noise;
    const len = Math.floor(ctx.sampleRate * 0.4);
    noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noise.getChannelData(0);
    let seed = 7;
    for (let i = 0; i < len; i++) { seed = (seed * 16807) % 2147483647; d[i] = (seed / 2147483647) * 2 - 1; }
    return noise;
  }
  // A filtered noise burst: the paper "snap" of a card.
  function snap(t, { dur = 0.07, freq = 2600, q = 0.9, level = 0.5, type = 'bandpass', attack = 0.004 } = {}) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer();
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(out);
    src.start(t, Math.random() * 0.2);
    src.stop(t + dur + 0.02);
  }
  function tone(t, freq, { dur = 0.12, level = 0.25, type = 'triangle', slide = 0 } = {}) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  const jitter = (n, p = 0.08) => n * (1 + (Math.random() * 2 - 1) * p);
  const SOUNDS = {
    card(t) { snap(t, { freq: jitter(2400), level: 0.55 }); tone(t, jitter(150), { dur: 0.05, level: 0.18, type: 'sine', slide: -60 }); },
    slide(t) { snap(t, { dur: 0.11, freq: jitter(3600), q: 0.6, level: 0.22, type: 'highpass', attack: 0.02 }); },
    draw(t) { snap(t, { dur: 0.09, freq: jitter(1800), q: 0.7, level: 0.3, attack: 0.025 }); },
    shuffle(t) { for (let i = 0; i < 9; i++) snap(t + i * 0.045 + Math.random() * 0.012, { dur: 0.05, freq: jitter(3000, 0.2), level: 0.18 + Math.random() * 0.1 }); },
    win(t) { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(t + i * 0.09, f, { dur: i === 3 ? 0.36 : 0.14, level: 0.2 })); },
    lose(t) { tone(t, 392, { dur: 0.16, level: 0.18 }); tone(t + 0.15, 311.13, { dur: 0.32, level: 0.16, slide: -20 }); },
    effect(t) { tone(t, 660, { dur: 0.09, level: 0.16, type: 'square', slide: 220 }); snap(t, { dur: 0.05, freq: 4200, level: 0.12 }); },
    tap(t) { tone(t, 880, { dur: 0.05, level: 0.12, type: 'sine' }); }
  };

  function play(name) {
    if (!st.on || st.volume <= 0 || !SOUNDS[name]) return false;
    if (typeof document !== 'undefined' && document.hidden) return false;
    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const grp = GROUP[name];
    if (now - (last[grp] || -1e9) < GAP[grp]) return false;
    last[grp] = now;
    const a = audio();
    if (!a) return false;
    if (a.state === 'suspended') a.resume().catch(() => {});
    try { SOUNDS[name](a.currentTime + 0.005); return true; } catch (e) { return false; }
  }

  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} }
  function set(next = {}) {
    if ('on' in next) st.on = next.on !== false;
    if ('volume' in next) { const v = Number(next.volume); if (Number.isFinite(v)) st.volume = Math.max(0, Math.min(1, v)); }
    save(); gain();
    try { window.dispatchEvent(new CustomEvent('cu-sound-change', { detail: get() })); } catch (e) {}
  }
  function get() { return { on: st.on, volume: st.volume }; }

  // Browsers start audio only after the player touches the page. Unlock it on the first touch so
  // later sounds (a bot's card, the end of a match) are heard too.
  function unlock() {
    if (!st.on || st.volume <= 0) return;
    const a = audio();
    if (a && a.state === 'suspended') a.resume().catch(() => {});
    if (a && a.state === 'running') {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    }
  }
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
  window.addEventListener('storage', e => { if (e.key === KEY) { st = read(); gain(); } });

  // The end of every match goes through the economy's match record: win or lose sound there,
  // so all games sound the same without each game calling it.
  const E = window.CUEconomy;
  if (E && typeof E.extend === 'function') {
    E.extend({ hook(s, ev) { if (ev && ev.kind === 'match') window.CUSound.play(ev.won ? 'win' : 'lose'); } });
  }

  window.CUSound = { play, set, get, enabled: () => st.on && st.volume > 0, names: Object.keys(SOUNDS), KEY };
})();

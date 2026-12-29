/* Card Universe 7.2 — "Tear the ace" after a match (requested by Restik).
   The end-of-match button comes from CUCosmetics.tearAce (cosmetics.js); this file loads on its first tap.
   Swipe across the ace to rip it in two along your swipe, or tap it to rip it along a random line.
   The ace uses the card design the player has equipped. Purely for fun: nothing is saved, rewarded or sent.
   Prefix: cut- */
(() => {
  'use strict';
  if (window.CUAceTear) return;
  const SUITS = [['♠', 'spades', false], ['♥', 'hearts', true], ['♦', 'diamonds', true], ['♣', 'clubs', false]];
  const SOUND_KEY = 'cu-ace-tear-sound';
  const NAME_MAX = 20;
  const doc = document;
  let dlg = null, stage = null, card = null, crack = null, hint = null, after = null, countEl = null, soundBtn = null;
  let titleEl = null, nameIn = null, nameX = null;
  let suit = 0, torn = 0, busy = false, drag = null, audio = null, onClose = null;
  // 7.13.1: "Whose ace?" (requested by Restik). The name is written on the ace and the screen calls it that
  // person's ace ("Tear Mark's ace", "Порвать туза Марка"). Kept only while the page is open: never saved or sent.
  let who = '';

  /* ---------- "Mark's ace" in every language ---------- */
  // Russian, Ukrainian, Polish and Czech put the name in the genitive (Марк → Марка, Оксана → Оксани, Marek → Marka).
  // These are the regular first-name endings plus the common exceptions; a name they don't know stays as typed.
  const caseOf = (w, s) => (w.length > 1 && w === w.toUpperCase() && w !== w.toLowerCase() ? s.toUpperCase() : s);
  const swap = (w, cut, add) => w.slice(0, w.length - cut) + caseOf(w, add);
  const whole = (w, to) => (w === w.toUpperCase() ? to.toUpperCase() : w[0] + to.slice(1));
  function ruGen(w, i) {
    const l = w.toLowerCase();
    if (l.length < 2 || !/^[а-яё]+$/.test(l)) return w;
    const odd = { 'павел': 'павла', 'лев': 'льва', 'пётр': 'петра', 'петр': 'петра', 'любовь': 'любови', 'мать': 'матери', 'дочь': 'дочери' };
    if (odd[l]) return whole(w, odd[l]);
    if (i > 0 && /(ова|ева|ёва|ина|ына)$/.test(l)) return swap(w, 1, 'ой');
    if (/(ская|цкая)$/.test(l)) return swap(w, 2, 'ой');
    if (/(ский|цкий|ый)$/.test(l)) return swap(w, 2, 'ого');
    if (/[аеёиоуыэюя]й$/.test(l) || /ь$/.test(l)) return swap(w, 1, 'я');
    if (/я$/.test(l)) return swap(w, 1, 'и');
    if (/[гкхжшщч]а$/.test(l)) return swap(w, 1, 'и');
    if (/а$/.test(l)) return swap(w, 1, 'ы');
    if (/[бвгджзклмнпрстфхцчшщ]$/.test(l)) return swap(w, 0, 'а');
    return w;
  }
  function ukGen(w, i) {
    const l = w.toLowerCase();
    if (l.length < 2 || !/^[а-щьюяґєії'’ʼ]+$/.test(l)) return w;
    const odd = { 'лев': 'лева', 'любов': 'любові', 'ігор': 'ігоря' };
    if (odd[l]) return whole(w, odd[l]);
    if (i > 0 && /(ова|ева|єва|іна|ина)$/.test(l)) return swap(w, 1, 'ої');
    if (/(ська|цька)$/.test(l)) return swap(w, 1, 'ої');
    if (/(ський|цький|ий)$/.test(l)) return swap(w, 2, 'ого');
    if (/[аеиоуії]й$/.test(l) || /ь$/.test(l)) return swap(w, 1, 'я');
    if (/ія$/.test(l)) return swap(w, 1, 'ї');
    if (/я$/.test(l)) return swap(w, 1, 'і');
    if (/[жчшщ]а$/.test(l)) return swap(w, 1, 'і');
    if (/а$/.test(l)) return swap(w, 1, 'и');
    if (/о$/.test(l)) return swap(w, 1, 'а');
    if (/[бвгґджзклмнпрстфхцчшщ]$/.test(l)) return swap(w, 0, 'а');
    return w;
  }
  function plGen(w) {
    const l = w.toLowerCase();
    if (l.length < 2 || !/^[a-ząćęłńóśźż]+$/.test(l)) return w;
    const odd = { 'paweł': 'pawła', 'kacper': 'kacpra', 'aleksander': 'aleksandra' };
    if (odd[l]) return whole(w, odd[l]);
    if (l.length > 3 && /ek$/.test(l)) return swap(w, 2, 'ka');
    if (/[kg]a$/.test(l)) return swap(w, 1, 'i');
    if (/[sznc]ia$/.test(l)) return swap(w, 1, '');
    if (/ia$/.test(l)) return swap(w, 1, 'i');
    if (/ja$/.test(l)) return swap(w, 2, 'i');
    if (/la$/.test(l)) return swap(w, 1, 'i');
    if (/a$/.test(l)) return swap(w, 1, 'y');
    if (/o$/.test(l)) return swap(w, 1, 'a');
    if (/[bcćdfghjklłmnńprsśtwzźż]$/.test(l)) return swap(w, 0, 'a');
    return w;
  }
  function csGen(w) {
    const l = w.toLowerCase();
    if (l.length < 2 || !/^[a-záčďéěíňóřšťúůýž]+$/.test(l)) return w;
    const odd = { 'pavel': 'pavla', 'karel': 'karla' };
    if (odd[l]) return whole(w, odd[l]);
    if (l.length > 3 && /ek$/.test(l)) return swap(w, 2, 'ka');
    if (/í$/.test(l)) return swap(w, 0, 'ho');
    if (/[šžčřcjťďň]a$/.test(l)) return swap(w, 1, 'i');
    if (/a$/.test(l)) return swap(w, 1, 'y');
    if (/[šžčřcjťďň]$/.test(l)) return swap(w, 0, 'e');
    if (/[bdfghklmnprstvwxz]$/.test(l)) return swap(w, 0, 'a');
    return w;
  }
  const words = (n, f) => n.split(' ').map((w, i) => w.split('-').map((p) => f(p, i)).join('-')).join(' ');
  const enOwn = (n) => n + (/s$/i.test(n) ? '’' : '’s');
  const deOwn = (n) => n + (/(s|ß|x|z|ce)$/i.test(n) ? '’' : 's');
  const frDe = (n) => (/^[aeiouyàâäéèêëîïôöûüœæ]/i.test(n) ? 'd’' : 'de ') + n;
  const NAMED = {
    en: { title: (n) => 'Tear ' + enOwn(n) + ' ace', hint: (n) => 'Swipe across ' + enOwn(n) + ' ace to tear it.' },
    ru: { title: (n) => 'Порвать туза ' + words(n, ruGen), hint: (n) => 'Проведите пальцем через туза ' + words(n, ruGen) + ', чтобы порвать его.' },
    uk: { title: (n) => 'Порвати туза ' + words(n, ukGen), hint: (n) => 'Проведіть пальцем через туза ' + words(n, ukGen) + ', щоб порвати його.' },
    de: { title: (n) => deOwn(n) + ' Ass zerreißen', hint: (n) => 'Wische quer über ' + deOwn(n) + ' Ass, um es zu zerreißen.' },
    fr: { title: (n) => 'Déchirer l’as ' + frDe(n), hint: (n) => 'Faites glisser votre doigt d’un bord à l’autre de l’as ' + frDe(n) + ' pour le déchirer.' },
    es: { title: (n) => 'Romper el as de ' + n, hint: (n) => 'Desliza el dedo de lado a lado del as de ' + n + ' para romperlo.' },
    it: { title: (n) => 'Strappa l’asso di ' + n, hint: (n) => 'Scorri il dito da un lato all’altro dell’asso di ' + n + ' per strapparlo.' },
    pt: { title: (n) => 'Rasgar o ás de ' + n, hint: (n) => 'Deslize o dedo de um lado ao outro do ás de ' + n + ' para rasgá-lo.' },
    pl: { title: (n) => 'Podrzyj asa ' + words(n, plGen), hint: (n) => 'Przeciągnij palcem przez asa ' + words(n, plGen) + ', aby go podrzeć.' },
    cs: { title: (n) => 'Roztrhnout eso ' + words(n, csGen), hint: (n) => 'Přejeď prstem přes eso ' + words(n, csGen) + ' a roztrhni ho.' },
  };
  const named = (n, lang) => {
    const L = NAMED[lang || window.CardLocales?.lang] || NAMED.en;
    return { title: L.title(n), hint: L.hint(n) };
  };
  const tidy = (s) => String(s || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim();

  const reduced = () => {
    try {
      const m = localStorage.getItem('card-motion-mode');
      if (m) return m === 'reduced';
    } catch (e) {}
    return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  };
  const soundOn = () => {
    try { return localStorage.getItem(SOUND_KEY) !== 'off'; } catch (e) { return true; }
  };
  const el = (tag, cls, text) => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  /* ---------- the ace, in the equipped card design ---------- */
  function face(i) {
    const [s, name, red] = SUITS[i];
    const f = el('div', 'cut-face' + (red ? ' cut-red' : ''));
    f.setAttribute('role', 'img');
    f.setAttribute('aria-label', 'Ace of ' + name);
    f.dataset.noTranslate = '';
    const art = window.CUCosmetics?.hand?.({ r: 'A', s }) || '';
    if (art) {
      f.insertAdjacentHTML('beforeend', art);
      f.classList.add('cu-skinned');
    } else {
      // Original deck (no art sheet): a classic white ace.
      const corner = (c) => {
        const k = el('span', 'cut-corner ' + c);
        k.append(el('b', '', 'A'), el('i', '', s));
        return k;
      };
      f.append(corner('tl'), el('span', 'cut-pip', s), corner('br'));
    }
    sign(f);
    return f;
  }
  // The name, written across the ace in marker. It tears with the card: both halves carry their part of it.
  function sign(f) {
    let s = f.querySelector(':scope > .cut-sign');
    if (!who) { s?.remove(); return; }
    if (!s) {
      s = el('span', 'cut-sign');
      s.setAttribute('aria-hidden', 'true');
      s.dataset.userText = '';
      f.append(s);
    }
    s.textContent = who;
    s.style.setProperty('--cut-sign', Math.min(17, 112 / Math.max(1, [...who].length)).toFixed(1) + 'cqw');
  }
  // Text with the name in it is already in the player's language, so the page translator leaves it alone.
  function say(node, text, own) {
    node.textContent = text;
    if (own) node.setAttribute('data-no-translate', '');
    else node.removeAttribute('data-no-translate');
  }
  function restHint() {
    hint.classList.remove('cut-nudge');
    if (who) say(hint, named(who).hint, true);
    else say(hint, 'Swipe across the card to tear it.');
  }
  function relabel() {
    if (who) say(titleEl, named(who).title, true);
    else say(titleEl, 'Tear the ace');
    if (!card.hidden && !busy && !hint.classList.contains('cut-nudge')) restHint();
    const f = card.querySelector('.cut-face');
    if (f) sign(f);
    nameX.hidden = !nameIn.value;
  }
  function deal() {
    card.replaceChildren(face(suit));
    card.style.transform = '';
    crack.replaceChildren();
    card.append(crack);
    card.hidden = false;
    after.hidden = true;
    restHint();
    if (!reduced() && card.animate) {
      card.animate(
        [{ transform: 'translateY(-40px) rotateY(90deg) scale(.85)', opacity: 0 }, { transform: 'none', opacity: 1 }],
        { duration: 380, easing: 'cubic-bezier(.2,.8,.25,1)' }
      );
    }
    setTimeout(() => card.isConnected && card.focus({ preventScroll: true }), 30);
  }

  /* ---------- geometry ---------- */
  // Where the infinite line through a and b crosses the card rectangle (w x h): two points, or null.
  function chord(a, b, w, h) {
    const dx = b.x - a.x, dy = b.y - a.y;
    if (Math.hypot(dx, dy) < 1) return null;
    const hits = [];
    const add = (t) => {
      const x = a.x + dx * t, y = a.y + dy * t;
      if (x >= -0.5 && x <= w + 0.5 && y >= -0.5 && y <= h + 0.5) {
        const p = { x: Math.min(w, Math.max(0, x)), y: Math.min(h, Math.max(0, y)), t };
        if (!hits.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 1)) hits.push(p);
      }
    };
    if (dx) { add((0 - a.x) / dx); add((w - a.x) / dx); }
    if (dy) { add((0 - a.y) / dy); add((h - a.y) / dy); }
    if (hits.length < 2) return null;
    hits.sort((p, q) => p.t - q.t);
    const p1 = hits[0], p2 = hits[hits.length - 1];
    // A line that only clips a corner would leave a crumb: ask for a real swipe instead.
    if (Math.hypot(p2.x - p1.x, p2.y - p1.y) < Math.min(w, h) * 0.45) return null;
    return [p1, p2];
  }
  // Position of a border point along the card's outline, clockwise from the top-left corner (0..4).
  function along(p, w, h) {
    const e = 0.75;
    if (p.y <= e) return p.x / w;
    if (p.x >= w - e) return 1 + p.y / h;
    if (p.y >= h - e) return 2 + (w - p.x) / w;
    return 3 + (h - p.y) / h;
  }
  const CORNERS = (w, h) => [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
  function walk(from, to, w, h) {
    // Corners met going clockwise from outline position `from` to `to`.
    const out = [], c = CORNERS(w, h);
    let end = to <= from ? to + 4 : to;
    for (let k = Math.floor(from) + 1; k < end; k++) out.push(c[k % 4]);
    return out;
  }
  // A ragged tear between two border points. Ends stay on the border.
  function ragged(p1, p2) {
    const len = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const n = Math.max(16, Math.round(len / 6));
    const nx = -(p2.y - p1.y) / len, ny = (p2.x - p1.x) / len;
    const pts = [{ x: p1.x, y: p1.y }];
    let drift = 0;
    for (let i = 1; i < n; i++) {
      const t = i / n;
      // A slow wander plus small irregular fibres, and now and then a deeper notch.
      drift = drift * 0.82 + (Math.random() - 0.5) * 4.2;
      let jag = (Math.random() - 0.5) * 4.5;
      if (Math.random() < 0.12) jag += (Math.random() - 0.5) * 11;
      const off = (drift + jag) * Math.sin(Math.PI * t) ** 0.3;
      const along = (Math.random() - 0.5) * 2.5;
      pts.push({ x: p1.x + (p2.x - p1.x) * t + nx * off + (p2.x - p1.x) / len * along, y: p1.y + (p2.y - p1.y) * t + ny * off + (p2.y - p1.y) / len * along });
    }
    pts.push({ x: p2.x, y: p2.y });
    return pts;
  }
  const poly = (pts) => 'polygon(' + pts.map((p) => p.x.toFixed(1) + 'px ' + p.y.toFixed(1) + 'px').join(',') + ')';
  const centre = (pts) => pts.reduce((a, p) => ({ x: a.x + p.x / pts.length, y: a.y + p.y / pts.length }), { x: 0, y: 0 });

  /* ---------- sound and vibration ---------- */
  function ripSound() {
    // 7.4: the master switch and volume in Settings > Sound apply here too.
    if (!soundOn() || (window.CUSound && !window.CUSound.enabled())) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audio = audio || new AC();
      if (audio.state === 'suspended') audio.resume();
      const sr = audio.sampleRate, dur = 0.5, n = Math.floor(sr * dur), grain = Math.floor(sr * 0.007);
      const buf = audio.createBuffer(1, n, sr), d = buf.getChannelData(0);
      let g = 1;
      for (let i = 0; i < n; i++) {
        if (i % grain === 0) g = Math.random() < 0.7 ? 0.45 + Math.random() * 0.55 : 0.06;
        const env = Math.min(1, i / (sr * 0.012)) * Math.pow(1 - i / n, 1.4);
        d[i] = (Math.random() * 2 - 1) * g * env;
      }
      const src = audio.createBufferSource();
      src.buffer = buf;
      const band = audio.createBiquadFilter();
      band.type = 'bandpass';
      band.Q.value = 0.7;
      band.frequency.setValueAtTime(900, audio.currentTime);
      band.frequency.exponentialRampToValueAtTime(3400, audio.currentTime + dur * 0.8);
      const high = audio.createBiquadFilter();
      high.type = 'highpass';
      high.frequency.value = 350;
      const gain = audio.createGain();
      gain.gain.value = 0.6 * (window.CUSound ? Math.min(2, Math.pow(window.CUSound.get().volume, 2) / 0.36) : 1);
      src.connect(band).connect(high).connect(gain).connect(audio.destination);
      src.start();
    } catch (e) {}
  }
  const buzz = (p) => { try { navigator.vibrate?.(p); } catch (e) {} };

  /* ---------- tearing ---------- */
  function tear(a, b) {
    if (busy || card.hidden) return false;
    const w = card.offsetWidth, h = card.offsetHeight;
    const ends = chord(a, b, w, h);
    if (!ends) return false;
    busy = true;
    card.style.transform = '';
    const [p1, p2] = ends, path = ragged(p1, p2);
    const t1 = along(p1, w, h), t2 = along(p2, w, h);
    const sideA = path.concat(walk(t2, t1, w, h));
    const sideB = path.slice().reverse().concat(walk(t1, t2, w, h));
    const len = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const nx = -(p2.y - p1.y) / len, ny = (p2.x - p1.x) / len;
    const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
    const box = card.getBoundingClientRect(), host = stage.getBoundingClientRect();
    const left = box.left - host.left, top = box.top - host.top;
    const quiet = reduced();
    const edge = 'M' + path.map((p) => p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join(' L');

    [sideA, sideB].forEach((pts) => {
      const c = centre(pts);
      const s = Math.sign((c.x - mid.x) * nx + (c.y - mid.y) * ny) || 1;
      const half = el('div', 'cut-half');
      half.setAttribute('aria-hidden', 'true');
      Object.assign(half.style, { left: left + 'px', top: top + 'px', width: w + 'px', height: h + 'px', transformOrigin: c.x + 'px ' + c.y + 'px' });
      const inner = el('div', 'cut-half-in');
      inner.style.clipPath = inner.style.webkitClipPath = poly(pts);
      inner.append(face(suit));
      // Torn paper shows a pale, fibrous edge along the rip.
      inner.insertAdjacentHTML('beforeend', '<svg class="cut-fibre" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '"><path d="' + edge + '"/></svg>');
      half.append(inner);
      stage.append(half);
      const push = 26 + Math.random() * 22, spin = s * (8 + Math.random() * 14) * (nx >= 0 ? 1 : -1);
      const dx = nx * s * push, dy = ny * s * push;
      if (quiet || !half.animate) {
        const anim = half.animate?.([{ opacity: 1 }, { opacity: 0, transform: 'translate(' + dx * 0.3 + 'px,' + dy * 0.3 + 'px)' }], { duration: 420, fill: 'forwards' });
        if (anim) anim.onfinish = () => half.remove();
        else setTimeout(() => half.remove(), 420);
        return;
      }
      const fall = window.innerHeight - (box.top + c.y) + h;
      const anim = half.animate(
        [
          { transform: 'none', offset: 0 },
          { transform: 'translate(' + dx * 0.35 + 'px,' + dy * 0.35 + 'px) rotate(' + spin * 0.3 + 'deg)', offset: 0.1, easing: 'cubic-bezier(.2,.7,.3,1)' },
          { transform: 'translate(' + dx + 'px,' + (dy - 14) + 'px) rotate(' + spin + 'deg)', offset: 0.42, easing: 'cubic-bezier(.55,0,.9,.6)' },
          { transform: 'translate(' + dx * 1.6 + 'px,' + (dy + fall) + 'px) rotate(' + spin * 3 + 'deg)', opacity: 0.9, offset: 1 },
        ],
        { duration: 1450, fill: 'forwards' }
      );
      anim.onfinish = () => half.remove();
    });

    if (!quiet) confetti(path, left, top, nx, ny);
    card.hidden = true;
    crack.replaceChildren();
    ripSound();
    buzz([14, 24, 22, 18, 46]);
    torn++;
    say(hint, 'Torn!');
    hint.classList.add('cut-pop');
    setTimeout(() => {
      hint.classList.remove('cut-pop');
      say(hint, '');
      countEl.textContent = 'Aces torn: ' + torn;
      after.hidden = false;
      busy = false;
      dlg.querySelector('.cut-again')?.focus({ preventScroll: true });
    }, quiet ? 450 : 900);
    return true;
  }
  function confetti(path, left, top, nx, ny) {
    const tones = ['#fffdf6', '#f1ece0', '#e7dfcf', '#ffffff', '#d9cfba'];
    for (let i = 0; i < 16; i++) {
      const p = path[1 + Math.floor(Math.random() * (path.length - 2))];
      const bit = el('i', 'cut-bit');
      bit.setAttribute('aria-hidden', 'true');
      const size = 3 + Math.random() * 6;
      Object.assign(bit.style, {
        left: left + p.x + 'px', top: top + p.y + 'px', width: size + 'px', height: size * (0.6 + Math.random()) + 'px',
        background: tones[i % tones.length],
      });
      stage.append(bit);
      const s = Math.random() < 0.5 ? -1 : 1, v = 40 + Math.random() * 90;
      const dx = nx * s * v + (Math.random() - 0.5) * 50, dy = ny * s * v - 30 - Math.random() * 60;
      const r = (Math.random() - 0.5) * 720;
      const a = bit.animate(
        [
          { transform: 'translate(-50%,-50%) rotate(0deg)', opacity: 1 },
          { transform: 'translate(calc(-50% + ' + dx * 0.6 + 'px),calc(-50% + ' + dy * 0.6 + 'px)) rotate(' + r * 0.5 + 'deg)', opacity: 1, offset: 0.35 },
          { transform: 'translate(calc(-50% + ' + dx + 'px),calc(-50% + ' + (dy + 260) + 'px)) rotate(' + r + 'deg)', opacity: 0 },
        ],
        { duration: 900 + Math.random() * 500, easing: 'cubic-bezier(.3,.6,.6,1)', fill: 'forwards' }
      );
      a.onfinish = () => bit.remove();
    }
  }

  /* ---------- swipe handling ---------- */
  const local = (e) => {
    const r = card.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const inside = (p, pad = 0) => p.x >= -pad && p.y >= -pad && p.x <= card.offsetWidth + pad && p.y <= card.offsetHeight + pad;
  function drawCrack() {
    if (!drag) return;
    const pts = drag.pts.filter((p) => inside(p, 2));
    if (pts.length < 2) { crack.replaceChildren(); return; }
    const w = card.offsetWidth, h = card.offsetHeight;
    const d = 'M' + pts.map((p) => Math.min(w, Math.max(0, p.x)).toFixed(1) + ' ' + Math.min(h, Math.max(0, p.y)).toFixed(1)).join(' L');
    crack.innerHTML = '<svg viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '"><path class="cut-crack-shadow" d="' + d + '"/><path d="' + d + '"/></svg>';
  }
  function strain(p) {
    if (reduced() || !drag) return;
    const dx = p.x - drag.start.x, dy = p.y - drag.start.y;
    const k = Math.min(1, Math.hypot(dx, dy) / card.offsetWidth);
    card.style.transform = 'rotate(' + (dx / card.offsetWidth) * 4 * k + 'deg) skewY(' + (dy / card.offsetHeight) * 2 * k + 'deg)';
  }
  function down(e) {
    if (busy || card.hidden || e.button > 0) return;
    if (e.target.closest('button')) return;
    const p = local(e);
    drag = { id: e.pointerId, start: p, pts: [p], t: performance.now(), wasIn: inside(p) };
    try { stage.setPointerCapture(e.pointerId); } catch (x) {}
    e.preventDefault();
  }
  function move(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const p = local(e);
    const last = drag.pts[drag.pts.length - 1];
    if (Math.hypot(p.x - last.x, p.y - last.y) < 3) return;
    drag.pts.push(p);
    if (inside(p)) drag.wasIn = true;
    if (drag.pts.length % 3 === 0) buzz(4);
    drawCrack();
    strain(p);
    // Ripping all the way through the card tears it at once, before the finger lifts.
    const w = card.offsetWidth;
    if (drag.wasIn && !inside(p, 4) && Math.hypot(p.x - drag.start.x, p.y - drag.start.y) > w * 0.55) {
      const d = drag;
      drag = null;
      if (!tear(d.start, p)) heal(true);
    }
  }
  function up(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    const p = local(e);
    const dist = Math.hypot(p.x - d.start.x, p.y - d.start.y);
    if (dist < 10 && inside(d.start)) {
      tapTear();
      return;
    }
    if (dist >= card.offsetWidth * 0.4 && d.wasIn && tear(d.start, p)) return;
    heal(d.wasIn);
  }
  function heal(tried) {
    card.style.transform = '';
    crack.replaceChildren();
    if (!tried) return;
    say(hint, 'Not quite. Swipe all the way across.');
    hint.classList.remove('cut-nudge');
    void hint.offsetWidth;
    hint.classList.add('cut-nudge');
  }
  function tapTear() {
    // A tap (or Enter / Space) rips the ace along a random slanted line.
    const w = card.offsetWidth, h = card.offsetHeight;
    const a = Math.random() * Math.PI;
    const c = { x: w / 2 + (Math.random() - 0.5) * w * 0.2, y: h / 2 + (Math.random() - 0.5) * h * 0.2 };
    const dx = Math.cos(a) * w, dy = Math.sin(a) * h;
    if (!tear({ x: c.x - dx, y: c.y - dy }, { x: c.x + dx, y: c.y + dy })) tear({ x: 0, y: h * 0.4 }, { x: w, y: h * 0.6 });
  }

  /* ---------- the table ---------- */
  function build() {
    dlg = el('dialog', 'cut-dialog');
    dlg.setAttribute('aria-labelledby', 'cutTitle');
    const top = el('div', 'cut-top');
    soundBtn = el('button', 'cut-chip cut-sound');
    soundBtn.type = 'button';
    const syncSound = () => {
      soundBtn.textContent = soundOn() ? 'Sound on' : 'Sound off';
      soundBtn.setAttribute('aria-pressed', String(soundOn()));
    };
    soundBtn.onclick = () => {
      try { localStorage.setItem(SOUND_KEY, soundOn() ? 'off' : 'on'); } catch (e) {}
      syncSound();
    };
    syncSound();
    const close = el('button', 'cut-chip cut-close', 'Close');
    close.type = 'button';
    close.onclick = () => dlg.close();
    top.append(soundBtn, close);
    const title = titleEl = el('h2', 'cut-title', 'Tear the ace');
    title.id = 'cutTitle';
    hint = el('p', 'cut-hint');
    hint.setAttribute('aria-live', 'polite');
    // "Whose ace?": type a name and the ace becomes that person's.
    const whoRow = el('div', 'cut-who');
    const whoLabel = el('label', 'cut-who-label', 'Whose ace?');
    whoLabel.htmlFor = 'cutWho';
    const box = el('span', 'cut-who-box');
    nameIn = el('input', 'cut-who-input');
    Object.assign(nameIn, { id: 'cutWho', type: 'text', maxLength: NAME_MAX, placeholder: 'Type a name', autocomplete: 'off', spellcheck: false, enterKeyHint: 'done' });
    nameIn.setAttribute('autocapitalize', 'words');
    nameIn.addEventListener('input', () => { who = tidy(nameIn.value); relabel(); });
    nameIn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); nameIn.blur(); }
    });
    nameIn.addEventListener('blur', () => { if (nameIn.value !== who) nameIn.value = who; nameX.hidden = !who; });
    nameX = el('button', 'cut-who-x', '✕');
    nameX.type = 'button';
    nameX.setAttribute('aria-label', 'Remove the name');
    nameX.hidden = true;
    nameX.onclick = () => { nameIn.value = ''; who = ''; relabel(); nameIn.focus({ preventScroll: true }); };
    box.append(nameIn, nameX);
    whoRow.append(whoLabel, box);
    stage = el('div', 'cut-stage');
    card = el('div', 'cut-card');
    card.tabIndex = 0;
    card.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        tapTear();
      }
    };
    crack = el('div', 'cut-crack');
    crack.setAttribute('aria-hidden', 'true');
    stage.append(card);
    stage.addEventListener('pointerdown', down);
    stage.addEventListener('pointermove', move);
    stage.addEventListener('pointerup', up);
    stage.addEventListener('pointercancel', () => { drag = null; heal(false); });
    after = el('div', 'cut-after');
    countEl = el('p', 'cut-count');
    const again = el('button', 'cut-btn cut-again', 'Tear another');
    again.type = 'button';
    again.onclick = () => {
      suit = (suit + 1 + Math.floor(Math.random() * 3)) % 4;
      deal();
    };
    const done = el('button', 'cut-btn cut-done', 'Done');
    done.type = 'button';
    done.onclick = () => dlg.close();
    const row = el('div', 'cut-row');
    row.append(again, done);
    after.append(countEl, row);
    const foot = el('p', 'cut-foot', 'Just for fun: nothing is saved or rewarded.');
    dlg.append(top, title, hint, whoRow, stage, after, foot);
    dlg.addEventListener('close', () => {
      drag = null;
      busy = false;
      stage.querySelectorAll('.cut-half,.cut-bit').forEach((x) => x.remove());
      doc.documentElement.classList.remove('cut-lock');
      const f = onClose;
      onClose = null;
      try { f?.(); } catch (e) {}
    });
    doc.body.append(dlg);
  }
  function open(opts = {}) {
    if (!doc.body) return false;
    if (!dlg || !dlg.isConnected) build();
    if (dlg.open) return true;
    onClose = opts.onClose || null;
    suit = 0;
    torn = 0;
    busy = false;
    doc.documentElement.classList.add('cut-lock');
    if (typeof opts.name === 'string') who = tidy(opts.name);
    nameIn.value = who;
    relabel();
    try { dlg.showModal(); } catch (e) { dlg.setAttribute('open', ''); }
    deal();
    return true;
  }
  window.CUAceTear = { open, chord, ragged, along, walk, named };
})();

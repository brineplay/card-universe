/* Card Universe 7.4: shared interface kit for every page (loaded with defer after access.js).
   - CUSelect: the one styled dropdown for the app's <select> elements. The native select stays in the
     page (hidden) for game logic and change events; a button shows the choice and opens a picker sheet.
     Moved here from polish.js so pages without polish.js (Arena, Poker) get the same control.
   - Cards for screen readers and colorblind players: every rendered card gets a spoken name
     ("Queen of hearts") and a suit class (cu-s-h, cu-s-d, cu-s-c, cu-s-s) that access.css colors in the
     four-color deck. Works for every card renderer, including ones added later.
   - Consistent icons: the "←" and "⌂" text glyphs on back and home buttons become the line icons the
     bottom navigation uses.
   - Loading and offline: a thin progress bar when a page or its first data takes a while, and a
     banner when the network is gone.
   - Settings > Accessibility and Settings > Sound controls (settings.html). */
(() => {
  'use strict';
  if (window.CUSelect) return;
  const doc = document, html = doc.documentElement;
  const $ = (id) => doc.getElementById(id);
  const lang = () => (window.CardLocales && window.CardLocales.get()) || html.lang || 'en';
  const T = (en) => (window.CardLocales ? window.CardLocales.t(en, lang()) : en) || en;
  const visible = (e) => !!e && !e.hidden && !e.closest('[hidden]');
  const SVG = 'http://www.w3.org/2000/svg';

  /* ------------------------------------------------------------------ icons */
  const ICONS = {
    back: '<path d="M19 12H5"/><path d="m11 6-6 6 6 6"/>',
    home: '<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>',
    offline: '<path d="M2 8.8a15 15 0 0 1 4.2-2.6M10.2 5.1A15 15 0 0 1 22 8.8M5 12.4a10 10 0 0 1 3.6-2M14.2 9.9A10 10 0 0 1 19 12.4M8.5 16a5 5 0 0 1 7 0"/><path d="M12 20h.01"/><path d="m3 3 18 18"/>',
    online: '<path d="M2 8.8a15 15 0 0 1 20 0M5 12.4a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0"/><path d="M12 20h.01"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>'
  };
  function icon(name, cls = '') {
    const s = doc.createElementNS(SVG, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    s.setAttribute('focusable', 'false');
    s.setAttribute('class', ('cu-ico cu-ico-' + name + ' ' + cls).trim());
    s.innerHTML = ICONS[name] || '';
    return s;
  }
  // "← Settings" → [back icon] Settings. The text is translated first, with its arrow, because the
  // language packs have keys such as "← Settings".
  const GLYPH = /^\s*(←|⌂)\s*/;
  function iconize(el) {
    if (el.closest('[data-cu-keep-glyphs]') || el.querySelector(':scope>.cu-ico')) return;
    const t = el.firstChild;
    if (!t || t.nodeType !== 3) return;
    const m = GLYPH.exec(t.data);
    if (!m) return;
    const rest = t.data.trim().length > m[0].trim().length ? T(t.data.trim()).replace(GLYPH, '') : '';
    t.data = rest;
    el.insertBefore(icon(m[1] === '⌂' ? 'home' : 'back'), t);
    el.classList.add('cu-has-ico');
    if (!rest && !el.getAttribute('aria-label')) el.setAttribute('aria-label', T(m[1] === '⌂' ? 'Home' : 'Back'));
  }

  /* --------------------------------------------------------------- dropdown */
  const Select = (() => {
    const buttons = new Map();
    let picker = null, selected = null;
    // polish.js adds an emoji to some options (language flags, Durak variants…).
    const optionIcon = (s, o) => { if (s.dataset.cuIcons === 'off') return ''; try { return window.CUSelectIcon ? window.CUSelectIcon(s, o) || '' : ''; } catch (e) { return ''; } };
    function optionText(s, o) {
      if (!o) return T('Choose…');
      const i = optionIcon(s, o);
      return (i ? i + '  ' : '') + o.textContent.trim();
    }
    function label(s) {
      if (s.classList.contains('locale-picker')) return T('Language');
      const l = (s.labels && s.labels[0]) || s.closest('label');
      let raw = s.getAttribute('aria-label');
      if (!raw && l) {
        const c = l.cloneNode(true);
        c.querySelectorAll('select,button').forEach((e) => e.remove());
        raw = c.textContent.trim();
      }
      return raw || T('Choose an option');
    }
    function sync(s, b) {
      const o = s.selectedOptions[0], txt = optionText(s, o);
      if (b.firstChild.textContent !== txt) b.firstChild.textContent = txt;
      const disabled = s.disabled || !s.options.length;
      if (b.disabled !== disabled) b.disabled = disabled;
      const hidden = s.hidden || s.style.display === 'none';
      if (b.hidden !== hidden) b.hidden = hidden;
      const aria = label(s) + ': ' + txt;
      if (b.getAttribute('aria-label') !== aria) b.setAttribute('aria-label', aria);
      if (selected === s && (hidden || disabled || s.closest('[hidden]'))) close();
    }
    function close() {
      if (!picker) return;
      const p = picker;
      picker = null;
      const b = selected && buttons.get(selected);
      selected = null;
      if (p.open) p.close();
      p.remove();
      if (b && b.isConnected && !b.hidden) b.focus();
    }
    function choose(s, o) {
      if (s.isConnected && !s.disabled && !o.disabled && s.value !== o.value) {
        s.value = o.value;
        s.dispatchEvent(new Event('input', { bubbles: true }));
        s.dispatchEvent(new Event('change', { bubbles: true }));
      }
      close();
      scan();
    }
    function open(s) {
      close();
      selected = s;
      const d = doc.createElement('dialog');
      d.className = 'cu-picker';
      d.setAttribute('data-no-translate', '');
      d.style.cssText = 'width:100%;height:100%;max-width:none;max-height:none;margin:0;border:0;box-shadow:none;border-radius:0;';
      const panel = doc.createElement('div');
      panel.className = 'cu-picker-panel';
      const head = doc.createElement('div');
      head.className = 'cu-picker-head';
      const title = doc.createElement('span');
      title.id = 'cuPickerTitle';
      title.textContent = label(s);
      const x = doc.createElement('button');
      x.type = 'button';
      x.setAttribute('aria-label', T('Close'));
      x.append(icon('close'));
      x.onclick = close;
      head.append(title, x);
      const list = doc.createElement('div');
      list.className = 'cu-picker-list';
      list.setAttribute('role', 'listbox');
      list.setAttribute('aria-labelledby', 'cuPickerTitle');
      for (const o of s.options) {
        const b = doc.createElement('button');
        b.type = 'button';
        b.className = 'cu-picker-option';
        b.setAttribute('role', 'option');
        b.setAttribute('aria-selected', String(o.selected));
        b.disabled = o.disabled;
        const name = doc.createElement('span');
        name.textContent = optionText(s, o);
        const check = doc.createElement('span');
        check.textContent = o.selected ? '✓' : '';
        check.setAttribute('aria-hidden', 'true');
        b.append(name, check);
        b.onclick = () => choose(s, o);
        list.append(b);
      }
      // Arrow keys, Home and End move between options; a letter jumps to the next option starting with it.
      list.addEventListener('keydown', (e) => {
        const opts = [...list.querySelectorAll('.cu-picker-option:not(:disabled)')];
        const at = opts.indexOf(doc.activeElement);
        let next = -1;
        if (e.key === 'ArrowDown') next = at < 0 ? 0 : Math.min(opts.length - 1, at + 1);
        else if (e.key === 'ArrowUp') next = at < 0 ? opts.length - 1 : Math.max(0, at - 1);
        else if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = opts.length - 1;
        else if (e.key.length === 1 && /\S/.test(e.key)) {
          const k = e.key.toLowerCase();
          const order = opts.slice(at + 1).concat(opts.slice(0, at + 1));
          const hit = order.find((b) => b.firstChild.textContent.replace(/^[^\p{L}\p{N}]+/u, '').toLowerCase().startsWith(k));
          if (hit) next = opts.indexOf(hit);
        } else return;
        if (next >= 0 && opts[next]) { e.preventDefault(); opts[next].focus(); }
      });
      panel.append(head, list);
      d.append(panel);
      d.addEventListener('click', (e) => { if (e.target === d) close(); });
      d.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
      d.addEventListener('close', () => { if (picker === d) close(); });
      doc.body.append(d);
      picker = d;
      if (d.showModal) d.showModal(); else d.setAttribute('open', '');
      const cur = list.querySelector('[aria-selected=true]:not(:disabled)') || list.querySelector('.cu-picker-option:not(:disabled)');
      if (cur) { cur.scrollIntoView({ block: 'nearest' }); cur.focus({ preventScroll: true }); }
    }
    function mount(s) {
      if (buttons.has(s) || s.multiple || s.size > 1 || s.hasAttribute('data-cu-native')) return;
      const b = doc.createElement('button');
      b.type = 'button';
      b.className = 'cu-select';
      b.dataset.cuSelectFor = s.id || '';
      b.setAttribute('aria-haspopup', 'dialog');
      b.setAttribute('data-no-translate', '');
      if (s.classList.contains('locale-picker')) b.dataset.locale = '';
      const t = doc.createElement('span');
      t.className = 'cu-selected-text';
      const c = doc.createElement('span');
      c.className = 'cu-chevron';
      c.setAttribute('aria-hidden', 'true');
      c.textContent = '⌄';
      b.append(t, c);
      b.onclick = () => open(s);
      b.addEventListener('keydown', (e) => { if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !b.disabled) { e.preventDefault(); open(s); } });
      s.tabIndex = -1;
      s.setAttribute('aria-hidden', 'true');
      s.after(b);
      s.classList.add('cu-native-select');
      buttons.set(s, b);
      sync(s, b);
    }
    function scan() {
      for (const [s, b] of buttons) {
        if (!s.isConnected || !b.isConnected) {
          if (selected === s) close();
          b.remove();
          buttons.delete(s);
          if (s.isConnected) s.classList.remove('cu-native-select');
        } else sync(s, b);
      }
      doc.querySelectorAll('select').forEach(mount);
    }
    // Code often sets select.value without an event: keep the buttons in step.
    setInterval(() => { if (!doc.hidden) for (const [s, b] of buttons) if (s.isConnected) sync(s, b); }, 350);
    return { scan, open, close, mount, buttonFor: (s) => buttons.get(s) || null };
  })();

  /* -------------------------------------------------------- cards for all */
  // Every card renderer in the app: classic games, party games and the 7.2 modules, UNO, poker,
  // solitaire, Arena, the Coach Max tutorial, puzzles, match review and the Nines sequence board.
  const CARD = '.fcard,.card,.pk-card,.ar-card,.crv-card,.pz-c,.coach-card,.cu-sequence-card';
  // Small suit markers next to the cards: Durak's trump, Crazy Eights' active suit, puzzle trumps.
  const MARK = '.trump-emblem,.pz-trump b,.pz-suit span,.cu-suit-mark,#stock b';
  const SUIT = { '♥': 'h', '♦': 'd', '♣': 'c', '♠': 's' };
  const SUIT_CLASS = { h: ['hearts', 'suit-heart', 's-H', 'cu-s-h'], d: ['diamonds', 'suit-diamond', 's-D', 'cu-s-d'], c: ['clubs', 'suit-club', 's-C', 'cu-s-c'], s: ['spades', 'suit-spade', 's-S', 'cu-s-s'] };
  const SUIT_NAME = { h: 'hearts', d: 'diamonds', c: 'clubs', s: 'spades' };
  const RANK_NAME = { A: 'Ace', K: 'King', Q: 'Queen', J: 'Jack' };
  const UNO_COLORS = ['red', 'yellow', 'green', 'blue', 'wild', 'pink', 'teal', 'orange', 'purple'];
  const UNO_TYPES = { '⊘': 'Skip', '⇄': 'Reverse', '+1': 'Draw one', '+2': 'Draw two', '+4': 'Draw four', '+5': 'Draw five', '+6': 'Draw six', '+10': 'Draw ten', 'W': 'Wild', '✦': 'Wild', '↻': 'Flip', skip: 'Skip', reverse: 'Reverse', d1: 'Draw one', d2: 'Draw two', d4: 'Draw four', d5: 'Draw five', d6: 'Draw six', d10: 'Draw ten', wild: 'Wild', flip: 'Flip' };
  function cardName(c) {
    if (!c) return T('Hidden card');
    if (c.r === 'JK' || c.joker) return T('Joker');
    const s = SUIT[c.s] || (SUIT_NAME[c.s] ? c.s : '');
    if (!s || !c.r) return '';
    return T((RANK_NAME[c.r] || c.r) + ' of ' + SUIT_NAME[s]);
  }
  function suitOf(e) {
    for (const k in SUIT_CLASS) if (SUIT_CLASS[k].some((x) => e.classList.contains(x))) return k;
    const m = /[♥♦♣♠]/.exec(e.textContent || '');
    return m ? SUIT[m[0]] : '';
  }
  function unoName(e, text) {
    let color = UNO_COLORS.find((c) => e.classList.contains(c) || e.classList.contains('u-' + c)) || e.dataset.color || '';
    const t = text.replace(/\s+/g, ' ').trim().split(' ')[0];
    const type = UNO_TYPES[t] || (/^\d+$/.test(t) ? t : '');
    if (!color || !type) return '';
    const typeText = /^\d+$/.test(type) ? type : T(type);
    if (color === 'wild') return type === 'Wild' ? T('Wild card') : T('Wild') + ' ' + typeText;
    return T(color[0].toUpperCase() + color.slice(1)) + ' ' + typeText;
  }
  const looked = new WeakMap();
  function describe(e) {
    const text = e.textContent || '';
    const key = e.className + '|' + text;
    if (looked.get(e) === key) return;
    looked.set(e, key);
    if (e.classList.contains('back') || e.classList.contains('empty')) return;
    // Only short card-like content: a long text means a panel that happens to be called "card".
    if (text.replace(/\s/g, '').length > 24 || e.querySelector('h1,h2,h3,p,ul,img:not(.cu-atlas):not(.cu-season-img)')) return;
    const uno = e.classList.contains('uno') || e.classList.contains('vector-card') || !!e.dataset.color;
    const s = uno ? '' : suitOf(e);
    if (s && !e.classList.contains('cu-s-' + s)) {
      ['h', 'd', 'c', 's'].forEach((k) => e.classList.remove('cu-s-' + k));
      e.classList.add('cu-s-' + s);
    }
    if (e.hasAttribute('aria-label') && !e.hasAttribute('data-cu-named')) return;
    let name = '';
    if (uno) name = unoName(e, text);
    else if (/🃏|JK|Joker/.test(text)) name = T('Joker');
    else if (s) {
      const r = /(10|[2-9]|[AKQJ])(?![a-z])/.exec(text.replace(/[♥♦♣♠]/g, ' '));
      if (r) name = cardName({ r: r[1], s: Object.keys(SUIT).find((g) => SUIT[g] === s) });
    }
    if (!name) return;
    e.setAttribute('aria-label', name);
    e.setAttribute('data-cu-named', '');
    if (!/^(BUTTON|A|INPUT)$/.test(e.tagName) && !e.hasAttribute('role')) e.setAttribute('role', 'img');
    // The visible corner and pip text would be read again after the name.
    for (const k of e.children) if (!k.classList.contains('cu-haptic-hit') && !k.hasAttribute('aria-hidden') && k.tagName !== 'svg') k.setAttribute('aria-hidden', 'true');
  }
  function mark(e) {
    const m = /[♥♦♣♠]/.exec(e.textContent || '');
    const s = m ? SUIT[m[0]] : '';
    for (const k of ['h', 'd', 'c', 's']) e.classList.toggle('cu-s-' + k, k === s);
  }

  /* ----------------------------------------------------------- page scan */
  const BACKS = 'a,button';
  let queued = false;
  function scanAll() {
    queued = false;
    Select.scan();
    doc.querySelectorAll(CARD).forEach(describe);
    doc.querySelectorAll(MARK).forEach(mark);
    doc.querySelectorAll(BACKS).forEach((el) => { const t = el.firstChild; if (t && t.nodeType === 3 && GLYPH.test(t.data)) iconize(el); });
  }
  function queue() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(scanAll);
  }

  /* --------------------------------------------------- loading and offline */
  const Loading = (() => {
    let bar = null, pending = 0, timer = 0;
    const seen = new Set();
    function el() {
      if (bar && bar.isConnected) return bar;
      bar = doc.createElement('div');
      bar.className = 'cu-loadbar';
      bar.setAttribute('aria-hidden', 'true');
      bar.innerHTML = '<i></i>';
      doc.body.append(bar);
      return bar;
    }
    function show() {
      const main = doc.querySelector('main');
      if (main) main.setAttribute('aria-busy', 'true');
      el().classList.add('on');
    }
    function hide() {
      clearTimeout(timer);
      timer = 0;
      const main = doc.querySelector('main');
      if (main) main.removeAttribute('aria-busy');
      if (bar) bar.classList.remove('on');
    }
    // A wait shorter than this needs no bar; most cached pages and API answers are faster.
    const DELAY = 450;
    function begin() {
      pending++;
      if (!timer && pending === 1) timer = setTimeout(show, DELAY);
      let ended = false;
      return () => { if (ended) return; ended = true; pending = Math.max(0, pending - 1); if (!pending) hide(); };
    }
    // The first request for each address on this page (its initial data). Repeated polls stay quiet.
    function first(key) {
      const k = String(key || '').split('?')[0];
      if (seen.has(k)) return null;
      seen.add(k);
      return begin();
    }
    // Leaving the page: show the bar if the next page is slow to arrive.
    function navigating() { clearTimeout(timer); timer = setTimeout(show, 150); }
    doc.addEventListener('click', (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target.closest && e.target.closest('a[href]');
      if (!a || a.target && a.target !== '_self' || a.hasAttribute('download')) return;
      let u;
      try { u = new URL(a.href, location.href); } catch (_) { return; }
      if (u.origin !== location.origin || (u.pathname === location.pathname && u.search === location.search)) return;
      // Let the page's own handlers decide first; a prevented click is not a navigation.
      setTimeout(() => { if (!e.defaultPrevented) navigating(); }, 0);
    });
    window.addEventListener('pageshow', () => { pending = 0; hide(); });
    return { begin, first, show, hide };
  })();

  const Offline = (() => {
    let box = null, hideTimer = 0, dismissed = false;
    // The Arena shows its own reconnecting notice (social-arena.js); one notice is enough there.
    const ownNotice = () => !!window.CUSocialArena;
    function render(online) {
      if (!doc.body || ownNotice()) return;
      clearTimeout(hideTimer);
      if (online && !box) return;
      if (!box) {
        box = doc.createElement('div');
        box.className = 'cu-netbar';
        box.setAttribute('role', 'status');
        box.setAttribute('aria-live', 'polite');
        doc.body.append(box);
      }
      box.replaceChildren();
      const text = doc.createElement('span');
      if (online) {
        box.classList.add('cu-netbar-ok');
        box.append(icon('online'));
        text.textContent = T('Back online');
        box.append(text);
        hideTimer = setTimeout(() => { if (box) { box.remove(); box = null; } }, 2600);
      } else {
        if (dismissed) { box.remove(); box = null; return; }
        box.classList.remove('cu-netbar-ok');
        box.append(icon('offline'));
        text.innerHTML = '';
        const b = doc.createElement('strong');
        b.textContent = T('You are offline.');
        text.append(b, ' ', T('Bots, nearby play, boxes, packs and rewards all still work. Your progress syncs when you reconnect.'));
        const x = doc.createElement('button');
        x.type = 'button';
        x.className = 'cu-netbar-close';
        x.setAttribute('aria-label', T('Close'));
        x.append(icon('close'));
        x.onclick = () => { dismissed = true; box.remove(); box = null; };
        box.append(text, x);
      }
    }
    window.addEventListener('offline', () => { dismissed = false; render(false); });
    window.addEventListener('online', () => render(true));
    return { check: () => { if (navigator.onLine === false) render(false); } };
  })();

  /* --------------------------------------------------------------- settings */
  function settings() {
    const A = window.CUAccess, S = window.CUSound;
    const toggle = (id, on) => {
      const b = $(id);
      if (!b) return;
      b.setAttribute('aria-pressed', String(!!on));
      const st = b.querySelector('span');
      const v = T(on ? 'On' : 'Off');
      if (st && st.textContent !== v) st.textContent = v;
    };
    function draw() {
      if (A) {
        const a = A.get();
        toggle('cuDeckColors', a.deck === 'four');
        toggle('cuContrast', a.contrast);
        const ts = $('cuTextSize');
        if (ts && ts.value !== a.text) ts.value = a.text;
        const mm = $('cuMotionMode');
        if (mm && mm.value !== A.motion()) mm.value = A.motion();
        const note = $('cuMotionNote');
        if (note) {
          const v = T(A.systemReduced() ? 'This device asks for reduced motion' : 'This device allows animations');
          if (note.textContent !== v) note.textContent = v;
        }
      }
      if (S) {
        const s = S.get();
        toggle('cuSoundOn', s.on);
        const vol = $('cuVolume'), out = $('cuVolumeValue');
        if (vol && +vol.value !== Math.round(s.volume * 100)) vol.value = Math.round(s.volume * 100);
        if (vol) { vol.disabled = !s.on; vol.setAttribute('aria-valuetext', Math.round(s.volume * 100) + '%'); }
        if (out) out.textContent = Math.round(s.volume * 100) + '%';
        const row = $('cuVolumeRow');
        if (row) row.classList.toggle('cu-setting-off', !s.on);
      }
      Select.scan();
    }
    if (A) {
      $('cuDeckColors')?.addEventListener('click', () => { A.set('deck', A.get().deck === 'four' ? 'standard' : 'four'); draw(); });
      $('cuContrast')?.addEventListener('click', () => { A.set('contrast', !A.get().contrast); draw(); });
      $('cuTextSize')?.addEventListener('change', (e) => { A.set('text', e.target.value); draw(); });
      $('cuMotionMode')?.addEventListener('change', (e) => { A.setMotion(e.target.value); draw(); });
    }
    if (S) {
      $('cuSoundOn')?.addEventListener('click', () => { S.set({ on: !S.get().on }); draw(); S.play('tap'); });
      const vol = $('cuVolume');
      if (vol) {
        vol.addEventListener('input', () => { S.set({ volume: vol.value / 100 }); draw(); });
        vol.addEventListener('change', () => S.play('card'));
      }
      $('cuSoundTest')?.addEventListener('click', () => { const was = S.get(); if (!was.on) return; S.play('win'); });
    }
    window.addEventListener('cu-access-change', draw);
    window.addEventListener('cu-sound-change', draw);
    window.addEventListener('app-language', draw);
    draw();
  }

  /* ------------------------------------------------------------------ start */
  function init() {
    if (!doc.querySelector('link[href*="polish.css"]')) html.classList.add('cu-kit-select');
    scanAll();
    new MutationObserver(queue).observe(doc.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'disabled', 'selected', 'class'] });
    window.addEventListener('app-language', queue);
    window.addEventListener('cu-cloud-applied', queue);
    if ($('cuAccessGroup') || $('cuSoundGroup')) settings();
    Offline.check();
  }

  window.CUSelect = Select;
  window.CULoading = Loading;
  window.CUA11y = { cardName, icon, scan: queue };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init);
  else init();
})();

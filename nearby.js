/* Card Universe 7.5: nearby play without internet.
   Phones on the same Wi-Fi, or on one phone's hotspot, connect directly with WebRTC. There is no signalling
   server: the two phones swap their connection details as QR codes instead (the host shows an invite, the guest
   scans it and shows a reply, the host scans the reply). Only local "host" ICE candidates are used, so nothing
   leaves the local network and no internet is needed. Bluetooth is not possible here: iPhone browsers have no
   Web Bluetooth, and Android browsers cannot let two phones connect to each other over it.

   party.js uses this through window.CUNearby:
   - CUNearby.Peer: a stand-in for the PeerJS Peer class (on/connect/destroy, 'open' and 'connection' events),
     so the existing host and guest code runs unchanged over a nearby link.
   - CUNearby.hostInvite(peer): the "Add player nearby" dialog (show invite, scan reply).
   - CUNearby.guestJoin({rejoin, code}): the join dialog (scan invite, show reply); resolves {code, link}.
   Each link looks like a PeerJS DataConnection: on('open'|'data'|'close'|'error'), send(string), close(), open,
   label, peer.

   Code format: "CU1." + base64url of a small binary record (kind, room code, invite id, ICE user name and
   password, DTLS fingerprint, local candidates). It holds about 150 characters, so the QR stays easy to scan.
   The full session description is rebuilt from it on the other phone. */
(function () {
  'use strict';
  const MAGIC = 'CU1.', LABEL = 'party-v50', RTC = { iceServers: [] };
  const lang = () => (window.CardLocales ? CardLocales.get() : 'en');
  const T = (a, b) => (lang() === 'ru' ? b : window.CardLocales ? CardLocales.t(a, lang()) : a);
  const supported = () => typeof RTCPeerConnection === 'function';

  /* ---------- binary code ---------- */
  const SETUPS = ['actpass', 'active', 'passive'];
  const UUID = /^([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})\.local$/i;
  function b64url(bytes) {
    let s = '';
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function unb64url(s) {
    s = s.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    const bin = atob(s), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function parseSdp(sdp) {
    const get = k => ((sdp.match(new RegExp('^a=' + k + ':(.+)$', 'm')) || [])[1] || '').trim();
    const fp = (sdp.match(/^a=fingerprint:sha-256 ([0-9A-Fa-f:]+)/m) || [])[1] || '';
    const seen = new Set(), cands = [];
    for (const m of sdp.matchAll(/^a=candidate:\S+ 1 udp \d+ (\S+) (\d+) typ host/gim)) {
      const addr = m[1], port = +m[2];
      if (seen.has(addr) || !port) continue;
      seen.add(addr);
      cands.push({ addr, port });
    }
    // IPv4 and mDNS names first (what phones on one Wi-Fi use), IPv6 last; at most four keep the QR small.
    const rank = c => (c.addr.includes(':') ? (/^fe80/i.test(c.addr) ? 3 : 2) : 0);
    cands.sort((a, b) => rank(a) - rank(b));
    return { ufrag: get('ice-ufrag'), pwd: get('ice-pwd'), fp, setup: get('setup') || 'actpass', mid: get('mid') || '0', cands: cands.slice(0, 4) };
  }
  function encode(d) {
    const out = [1, (d.kind & 1) | (Math.max(0, SETUPS.indexOf(d.setup)) << 1)];
    const code = +d.code >>> 0;
    out.push(code >>> 24, (code >>> 16) & 255, (code >>> 8) & 255, code & 255, (d.nonce >>> 8) & 255, d.nonce & 255);
    const str = s => { s = String(s); if (s.length > 255 || /[^\x20-\x7e]/.test(s)) throw Error('sdp'); out.push(s.length); for (const ch of s) out.push(ch.charCodeAt(0)); };
    str(d.mid); str(d.ufrag); str(d.pwd);
    const fp = d.fp.split(':').map(h => parseInt(h, 16));
    if (fp.length !== 32 || fp.some(x => !(x >= 0 && x < 256))) throw Error('sdp');
    out.push(...fp, d.cands.length);
    for (const c of d.cands) {
      const u = c.addr.match(UUID);
      if (u) { out.push(1); const hex = u.slice(1).join(''); for (let i = 0; i < 32; i += 2) out.push(parseInt(hex.slice(i, i + 2), 16)); }
      else if (/^\d+\.\d+\.\d+\.\d+$/.test(c.addr)) out.push(4, ...c.addr.split('.').map(Number));
      else { out.push(2); str(c.addr); }
      out.push(c.port >>> 8, c.port & 255);
    }
    return MAGIC + b64url(out);
  }
  function decode(text) {
    text = String(text || '').trim();
    const at = text.indexOf(MAGIC);
    if (at < 0) throw Error('format');
    const b = unb64url(text.slice(at + MAGIC.length).split(/\s/)[0]);
    let i = 0;
    const need = n => { if (i + n > b.length) throw Error('format'); };
    const byte = () => { need(1); return b[i++]; };
    const str = () => { const n = byte(); need(n); let s = ''; for (let k = 0; k < n; k++) s += String.fromCharCode(b[i++]); return s; };
    if (byte() !== 1) throw Error('version');
    const flags = byte(), d = { kind: flags & 1, setup: SETUPS[(flags >> 1) & 3] || 'actpass' };
    need(6);
    d.code = String(((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3]).padStart(8, '0');
    d.nonce = (b[i + 4] << 8) | b[i + 5];
    i += 6;
    d.mid = str(); d.ufrag = str(); d.pwd = str();
    need(32);
    d.fp = Array.from(b.slice(i, i + 32), x => x.toString(16).padStart(2, '0').toUpperCase()).join(':');
    i += 32;
    const n = byte();
    d.cands = [];
    for (let k = 0; k < n; k++) {
      const t = byte();
      let addr;
      if (t === 1) {
        need(16);
        const h = Array.from(b.slice(i, i + 16), x => x.toString(16).padStart(2, '0')).join('');
        i += 16;
        addr = h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20) + '.local';
      } else if (t === 4) { need(4); addr = Array.from(b.slice(i, i + 4)).join('.'); i += 4; }
      else if (t === 2) addr = str();
      else throw Error('format');
      need(2);
      d.cands.push({ addr, port: (b[i] << 8) | b[i + 1] });
      i += 2;
    }
    if (!/^[A-Za-z0-9+/]{4,256}$/.test(d.ufrag) || !/^[A-Za-z0-9+/]{22,256}$/.test(d.pwd) || !/^[\w-]{1,32}$/.test(d.mid)) throw Error('format');
    if (d.cands.some(c => !/^[\w.:-]+$/.test(c.addr))) throw Error('format');
    return d;
  }
  function buildSdp(d) {
    const L = ['v=0', 'o=- ' + (Date.now() % 1e9) + Math.floor(Math.random() * 1e6) + ' 2 IN IP4 127.0.0.1', 's=-', 't=0 0',
      'a=group:BUNDLE ' + d.mid, 'a=msid-semantic: WMS', 'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0'];
    d.cands.forEach((c, k) => L.push('a=candidate:' + (k + 1) + ' 1 udp ' + (2122260223 - k * 256) + ' ' + c.addr + ' ' + c.port + ' typ host generation 0'));
    L.push('a=ice-ufrag:' + d.ufrag, 'a=ice-pwd:' + d.pwd, 'a=ice-options:trickle', 'a=fingerprint:sha-256 ' + d.fp,
      'a=setup:' + d.setup, 'a=mid:' + d.mid, 'a=sctp-port:5000', 'a=max-message-size:262144');
    return L.join('\r\n') + '\r\n';
  }

  /* ---------- connection ---------- */
  function gathered(pc, ms) {
    return new Promise(resolve => {
      if (pc.iceGatheringState === 'complete') return resolve();
      const done = () => { clearTimeout(t); pc.removeEventListener('icegatheringstatechange', check); pc.removeEventListener('icecandidate', cand); resolve(); };
      const check = () => { if (pc.iceGatheringState === 'complete') done(); };
      const cand = e => { if (!e.candidate) done(); };
      const t = setTimeout(done, ms || 2500);
      pc.addEventListener('icegatheringstatechange', check);
      pc.addEventListener('icecandidate', cand);
    });
  }
  const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), x => x.toString(16).padStart(2, '0')).join('');
  // A PeerJS-style DataConnection over one RTCPeerConnection. A short drop (screen locked, Wi-Fi hiccup) is
  // ridden out: the link closes only when the connection fails, or stays down for 40 seconds.
  class Link {
    constructor(pc, dc) {
      this.pc = pc; this.dc = dc; this.label = LABEL; this.peer = 'nb-' + randomId(); this.handlers = {}; this.closed = false; this.downTimer = null;
      dc.onmessage = e => { if (typeof e.data === 'string') this.emit('data', e.data); };
      dc.onopen = () => { this.emit('open'); wake.update(); };
      dc.onclose = () => this.finish();
      pc.addEventListener('iceconnectionstatechange', () => {
        const s = pc.iceConnectionState;
        clearTimeout(this.downTimer);
        if (s === 'failed' || s === 'closed') this.finish();
        else if (s === 'disconnected') this.downTimer = setTimeout(() => this.close(), 40000);
      });
      links.add(this);
    }
    get open() { return !this.closed && this.dc.readyState === 'open'; }
    on(ev, fn) { (this.handlers[ev] = this.handlers[ev] || []).push(fn); if (ev === 'open' && this.open) setTimeout(() => fn(), 0); return this; }
    emit(ev, ...args) { for (const fn of (this.handlers[ev] || []).slice()) { try { fn(...args); } catch (e) { console.error(e); } } }
    send(s) { if (!this.open) throw Error('closed'); this.dc.send(typeof s === 'string' ? s : JSON.stringify(s)); }
    close() { if (this.closed) return; try { this.dc.close(); } catch (e) {} try { this.pc.close(); } catch (e) {} this.finish(); }
    finish() { if (this.closed) return; this.closed = true; clearTimeout(this.downTimer); links.delete(this); wake.update(); this.emit('close'); }
  }
  const links = new Set();
  function opened(link, ms) {
    return new Promise((resolve, reject) => {
      if (link.open) return resolve(link);
      const t = setTimeout(() => { link.close(); reject(Error('timeout')); }, ms);
      link.on('open', () => { clearTimeout(t); resolve(link); });
      link.on('close', () => { clearTimeout(t); reject(Error('closed')); });
    });
  }
  function newPc() {
    const pc = new RTCPeerConnection(RTC);
    const dc = pc.createDataChannel(LABEL, { negotiated: true, id: 0, ordered: true });
    return { pc, dc };
  }
  // Host: one invite per guest.
  async function makeInvite(code) {
    const { pc, dc } = newPc(), nonce = crypto.getRandomValues(new Uint16Array(1))[0];
    await pc.setLocalDescription(await pc.createOffer());
    await gathered(pc);
    const info = parseSdp(pc.localDescription.sdp);
    if (!info.cands.length) { pc.close(); throw Error('nonet'); }
    const link = new Link(pc, dc);
    return {
      text: encode({ kind: 0, code, nonce, ...info }), link,
      async accept(reply) {
        const d = decode(reply);
        if (d.kind !== 1) throw Error('kind');
        if (d.code !== String(code) || d.nonce !== nonce) throw Error('other');
        await pc.setRemoteDescription({ type: 'answer', sdp: buildSdp({ ...d, mid: info.mid }) });
        return opened(link, 25000);
      },
      cancel() { if (!link.open) link.close(); },
    };
  }
  // Guest: answer one invite. Call while the camera is still on: phones then share their real local address
  // instead of a private .local name, which connects more reliably on hotspots.
  async function makeReply(inviteText) {
    const d = decode(inviteText);
    if (d.kind !== 0) throw Error('kind');
    const { pc, dc } = newPc();
    await pc.setRemoteDescription({ type: 'offer', sdp: buildSdp(d) });
    await pc.setLocalDescription(await pc.createAnswer());
    await gathered(pc);
    const info = parseSdp(pc.localDescription.sdp), link = new Link(pc, dc);
    return { text: encode({ kind: 1, code: d.code, nonce: d.nonce, ...info }), code: d.code, link, cancel() { if (!link.open) link.close(); } };
  }

  // Keep the screen on while a nearby game is connected: a locked phone pauses the browser and drops the table.
  const wake = {
    lock: null,
    async update() {
      const want = links.size > 0 && [...links].some(l => l.open) && document.visibilityState === 'visible';
      try {
        if (want && !this.lock && navigator.wakeLock) { this.lock = await navigator.wakeLock.request('screen'); this.lock.addEventListener('release', () => { this.lock = null; }); }
        else if (!want && this.lock) { const l = this.lock; this.lock = null; await l.release(); }
      } catch (e) { this.lock = null; }
    },
  };
  document.addEventListener('visibilitychange', () => wake.update());

  /* ---------- PeerJS stand-in ---------- */
  class Peer {
    constructor(id) {
      this.id = typeof id === 'string' ? id : 'nb-' + randomId();
      this.code = (this.id.match(/(\d{8})$/) || [])[1] || '';
      this.handlers = {}; this.destroyed = false; this.disconnected = false; this.link = null; this.nearby = true;
      setTimeout(() => { if (!this.destroyed) this.emit('open', this.id); }, 0);
    }
    on(ev, fn) { (this.handlers[ev] = this.handlers[ev] || []).push(fn); return this; }
    emit(ev, ...args) { for (const fn of (this.handlers[ev] || []).slice()) { try { fn(...args); } catch (e) { console.error(e); } } }
    // Guest side: the link was made by the join dialog before the party code connects.
    use(link) { this.link = link; }
    connect() { const l = this.link; this.link = null; return l || deadLink(); }
    reconnect() {}
    destroy() { this.destroyed = true; for (const l of [...this.owned || []]) l.close(); }
    adopt(link) { (this.owned = this.owned || new Set()).add(link); link.on('close', () => this.owned.delete(link)); }
  }
  function deadLink() {
    const l = { open: false, label: LABEL, peer: 'nb-none', handlers: {}, on(ev, fn) { (this.handlers[ev] = this.handlers[ev] || []).push(fn); return this; }, send() { throw Error('closed'); }, close() {} };
    setTimeout(() => (l.handlers.close || []).forEach(f => f()), 0);
    return l;
  }

  /* ---------- QR scanning ---------- */
  let jsqrPromise = null;
  function loadJsQR() {
    if (window.jsQR) return Promise.resolve(window.jsQR);
    if (!jsqrPromise) jsqrPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = './qr-scan-lib.js?v=7122';
      s.onload = () => (window.jsQR ? resolve(window.jsQR) : reject(Error('jsqr')));
      s.onerror = () => { jsqrPromise = null; reject(Error('jsqr')); };
      document.head.append(s);
    });
    return jsqrPromise;
  }
  async function detector() {
    try {
      if ('BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats()).includes('qr_code')) {
        const d = new BarcodeDetector({ formats: ['qr_code'] });
        return async src => ((await d.detect(src))[0] || {}).rawValue || '';
      }
    } catch (e) {}
    const jsQR = await loadJsQR(), canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
    return async video => {
      const w = video.videoWidth, h = video.videoHeight;
      if (!w || !h) return '';
      const scale = Math.min(1, 720 / Math.max(w, h));
      canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height), r = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
      return r ? r.data : '';
    };
  }
  // Starts the camera in `video`; resolves with the first Card Universe code seen. stop() turns the camera off.
  function scanner(video, accept, magic = MAGIC) {
    let stream = null, stopped = false, timer = null;
    const api = {
      stop() { stopped = true; clearTimeout(timer); if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; },
      result: (async () => {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw Error('nocamera');
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
        if (stopped) { stream.getTracks().forEach(t => t.stop()); throw Error('stopped'); }
        video.setAttribute('playsinline', ''); video.muted = true; video.srcObject = stream;
        try { await video.play(); } catch (e) {}
        const detect = await detector();
        return new Promise((resolve, reject) => {
          const tick = async () => {
            if (stopped) return reject(Error('stopped'));
            let text = '';
            try { if (video.readyState >= 2) text = await detect(video); } catch (e) {}
            if (text && text.includes(magic) && accept(text)) return resolve(text);
            timer = setTimeout(tick, 160);
          };
          tick();
        });
      })(),
    };
    return api;
  }

  /* ---------- dialogs ---------- */
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function btn(text, fn, cls) { const b = el('button', cls || '', text); b.type = 'button'; b.onclick = fn; return b; }
  let current = null;
  function dialog() {
    if (current) current.close();
    const d = el('dialog', 'nearby-dialog');
    d.setAttribute('aria-labelledby', 'nearbyTitle');
    const box = {
      d, title: el('h2', '', ''), text: el('p', 'nearby-text', ''), stage: el('div', 'nearby-stage'), status: el('p', 'nearby-status', ''), row: el('div', 'nearby-actions'), extra: el('div', 'nearby-extra'),
      onclose: null,
      close() { if (!d.isConnected) return; if (d.open) d.close(); d.remove(); if (current === box) current = null; const f = box.onclose; box.onclose = null; if (f) f(); },
    };
    box.title.id = 'nearbyTitle';
    box.status.setAttribute('aria-live', 'polite');
    d.append(box.title, box.text, box.stage, box.status, box.row, box.extra);
    d.addEventListener('cancel', e => { e.preventDefault(); box.close(); });
    document.body.append(d);
    d.showModal();
    current = box;
    return box;
  }
  function showCode(box, text) {
    const c = el('canvas', 'nearby-qr');
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', T('QR code', 'QR-код'));
    c.dataset.code = text;
    box.stage.replaceChildren(c);
    try { window.drawInviteQR(c, text); } catch (e) { box.stage.replaceChildren(el('code', 'nearby-raw', text)); }
  }
  function codeTools(box, text, pasteLabel, onPaste) {
    box.extra.replaceChildren();
    const copy = btn(T('Copy code', 'Копировать код'), async () => {
      try { await navigator.clipboard.writeText(text); box.status.textContent = T('Code copied.', 'Код скопирован.'); }
      catch (e) { box.status.textContent = text; }
    }, 'mini');
    box.extra.append(copy);
    if (navigator.share) box.extra.append(btn(T('Send code', 'Отправить код'), () => navigator.share({ text }).catch(() => {}), 'mini'));
    if (onPaste) box.extra.append(pasteBox(box, pasteLabel, onPaste));
  }
  function pasteBox(box, label, onPaste) {
    const wrap = el('details', 'nearby-paste'), sum = el('summary', '', label), area = el('textarea', '');
    area.rows = 3; area.spellcheck = false; area.autocapitalize = 'off'; area.placeholder = 'CU1.…';
    area.setAttribute('aria-label', label);
    wrap.append(sum, area, btn(T('Use this code', 'Использовать код'), () => { const v = area.value.trim(); if (v) onPaste(v); }, 'primary'));
    return wrap;
  }
  function errorText(e) {
    const m = e && e.message;
    if (m === 'nonet') return T('No Wi-Fi found. Connect both phones to the same Wi-Fi, or turn on a hotspot on one phone and join it with the other. Internet is not needed.', 'Нет Wi-Fi. Подключите оба телефона к одной сети Wi-Fi или включите точку доступа на одном телефоне и подключитесь к ней с другого. Интернет не нужен.');
    if (m === 'format' || m === 'version') return T('That is not a Card Universe nearby code. Make sure both phones have the newest version.', 'Это не код Card Universe для игры рядом. Обновите игру на обоих телефонах.');
    if (m === 'kind') return T('That code is for the other phone. The host scans the guest’s code, the guest scans the host’s.', 'Это код для другого телефона. Хозяин сканирует код гостя, гость — код хозяина.');
    if (m === 'other') return T('That reply belongs to another invite. Ask your friend to scan the code shown now.', 'Этот ответ к другому приглашению. Попросите друга отсканировать текущий код.');
    if (m === 'room') return T('That code is from another game. Scan the code of the host you were playing with.', 'Это код другой игры. Отсканируйте код хозяина вашей игры.');
    if (m === 'timeout' || m === 'closed') return T('The phones could not reach each other. Check that both are on the same Wi-Fi or hotspot, then try again. Ship and hotel Wi-Fi often keeps phones apart: then use a phone’s hotspot.', 'Телефоны не видят друг друга. Проверьте, что они в одной сети Wi-Fi или на одной точке доступа, и попробуйте снова. Wi-Fi на кораблях и в отелях часто разделяет телефоны: тогда используйте точку доступа телефона.');
    if (m === 'nocamera' || (e && /NotAllowed|NotFound|NotReadable|Security|Overconstrained/.test(e.name || ''))) return T('The camera is not available. Allow camera access, or copy the code and paste it on the other phone.', 'Камера недоступна. Разрешите доступ к камере или скопируйте код и вставьте его на другом телефоне.');
    return T('Something went wrong. Try again.', 'Что-то пошло не так. Попробуйте снова.');
  }
  // A camera view in the dialog stage, with a paste fallback; resolves with the scanned text (camera left on until
  // stop(), so the reply can be made while it runs). box.cancelScan() stops it without closing the dialog.
  function scanStep(box, prompt, accept) {
    return new Promise((resolve, reject) => {
      const video = el('video', 'nearby-video'), frame = el('div', 'nearby-camera');
      video.setAttribute('aria-label', prompt);
      frame.append(video, el('div', 'nearby-aim'));
      box.stage.replaceChildren(frame);
      box.status.textContent = T('Starting camera…', 'Включаем камеру…');
      const sc = scanner(video, accept), prev = box.onclose;
      let done = false;
      const end = () => { box.onclose = prev; box.cancelScan = null; };
      const finish = text => { if (done) return; done = true; end(); resolve({ text, stop: () => sc.stop() }); };
      box.cancelScan = () => { if (done) return; done = true; sc.stop(); end(); reject(Error('cancel')); };
      box.onclose = () => { if (box.cancelScan) box.cancelScan(); if (prev) prev(); };
      box.extra.replaceChildren(pasteBox(box, T('Can’t scan? Paste a code', 'Не сканируется? Вставьте код'), text => {
        if (accept(text)) finish(text); else box.status.textContent = errorText(Error(kindOf(text)));
      }));
      video.addEventListener('playing', () => { if (!done) box.status.textContent = prompt; }, { once: true });
      sc.result.then(finish, e => { if (done || e.message === 'stopped') return; box.status.textContent = errorText(e); box.extra.querySelector('details')?.setAttribute('open', ''); });
    });
  }
  const kindOf = text => { try { decode(text); return 'kind'; } catch (e) { return 'format'; } };
  const valid = (kind, code) => text => { try { const d = decode(text); return d.kind === kind && (!code || d.code === code); } catch (e) { return false; } };

  // Host: "Add player nearby". The peer emits 'connection' for each guest that connects.
  function hostInvite(peer) {
    if (!supported()) { alert(T('This browser can’t make direct connections. Update it, or use Chrome or Safari.', 'Этот браузер не поддерживает прямое соединение. Обновите его или используйте Chrome или Safari.')); return; }
    const box = dialog();
    let invite = null, closed = false;
    box.onclose = () => { closed = true; if (invite) invite.cancel(); };
    const closeBtn = () => btn(T('Close', 'Закрыть'), () => box.close());
    const start = async () => {
      if (invite) invite.cancel();
      invite = null;
      box.title.textContent = T('Add a player nearby', 'Добавить игрока рядом');
      box.text.textContent = T('Both phones on the same Wi-Fi or one phone’s hotspot. No internet needed.', 'Оба телефона в одной сети Wi-Fi или на точке доступа одного из них. Интернет не нужен.');
      box.stage.replaceChildren(el('div', 'nearby-spinner'));
      box.status.textContent = T('Preparing invite…', 'Готовим приглашение…');
      box.row.replaceChildren(closeBtn());
      box.extra.replaceChildren();
      try { invite = await makeInvite(peer.code); }
      catch (e) { if (closed) return; box.status.textContent = errorText(e); box.stage.replaceChildren(); box.row.prepend(btn(T('Try again', 'Ещё раз'), start, 'primary')); return; }
      if (closed) { invite.cancel(); return; }
      peer.adopt(invite.link);
      showInvite();
    };
    const showInvite = () => {
      showCode(box, invite.text);
      box.text.textContent = T('1. On your friend’s phone: Play with friends → Nearby · no internet → Join a nearby game, then scan this code. 2. Tap “Scan their code” and scan the code on their phone.', '1. На телефоне друга: Играть с друзьями → Рядом · без интернета → Присоединиться, затем отсканируйте этот код. 2. Нажмите «Сканировать их код» и отсканируйте код на его телефоне.');
      box.status.textContent = '';
      box.row.replaceChildren(btn(T('Scan their code →', 'Сканировать их код →'), scanReply, 'primary'), closeBtn());
      codeTools(box, invite.text, T('Paste their reply instead', 'Вставить их ответ'), reply => {
        if (valid(1, peer.code)(reply)) connect(reply, null);
        else box.status.textContent = errorText(Error(replyError(reply)));
      });
    };
    const replyError = text => { try { const d = decode(text); return d.kind !== 1 ? 'kind' : 'other'; } catch (e) { return 'format'; } };
    const scanReply = async () => {
      box.text.textContent = T('Scan the code on your friend’s phone.', 'Отсканируйте код на телефоне друга.');
      box.row.replaceChildren(btn(T('← Show my code', '← Показать мой код'), () => { if (box.cancelScan) box.cancelScan(); showInvite(); }), closeBtn());
      let r;
      try { r = await scanStep(box, T('Point the camera at your friend’s code', 'Наведите камеру на код друга'), valid(1, peer.code)); }
      catch (e) { return; }
      connect(r.text, r.stop);
    };
    const connect = async (reply, stopCamera) => {
      if (stopCamera) stopCamera();
      box.stage.replaceChildren(el('div', 'nearby-spinner'));
      box.extra.replaceChildren();
      box.row.replaceChildren(closeBtn());
      box.status.textContent = T('Connecting…', 'Подключаемся…');
      const inv = invite;
      try {
        const link = await inv.accept(reply);
        if (closed) return;
        invite = null;
        peer.emit('connection', link);
        box.stage.replaceChildren(el('div', 'nearby-ok', '✓'));
        box.text.textContent = '';
        box.status.textContent = T('Connected! Add another player, or close.', 'Подключено! Добавьте ещё игрока или закройте.');
        box.row.replaceChildren(btn(T('Add another player', 'Добавить ещё игрока'), start), btn(T('Done', 'Готово'), () => box.close(), 'primary'));
      } catch (e) {
        if (closed) return;
        box.stage.replaceChildren();
        box.status.textContent = errorText(e);
        box.row.replaceChildren(btn(T('Try again', 'Ещё раз'), start, 'primary'), closeBtn());
      }
    };
    start();
    return box;
  }

  // Guest: scan the host's invite, show the reply, wait for the host. Resolves {code, link}.
  function guestJoin(opt = {}) {
    return new Promise((resolve, reject) => {
      if (!supported()) { alert(T('This browser can’t make direct connections. Update it, or use Chrome or Safari.', 'Этот браузер не поддерживает прямое соединение. Обновите его или используйте Chrome или Safari.')); reject(Error('unsupported')); return; }
      const box = dialog();
      let reply = null, settled = false;
      box.onclose = () => { if (reply) reply.cancel(); if (!settled) { settled = true; reject(Error('cancel')); } };
      const start = async () => {
        if (reply) reply.cancel();
        reply = null;
        box.title.textContent = opt.rejoin ? T('Connection lost', 'Связь потеряна') : T('Join a nearby game', 'Игра рядом');
        box.text.textContent = opt.rejoin
          ? T('Your seat is kept. Ask the host to tap “Add player nearby”, then scan their code.', 'Ваше место сохранено. Попросите хозяина нажать «Добавить игрока рядом» и отсканируйте его код.')
          : T('Both phones on the same Wi-Fi or one phone’s hotspot. The host taps “Host nearby game”. Scan the code on their phone.', 'Оба телефона в одной сети Wi-Fi или на точке доступа одного из них. Хозяин нажимает «Создать игру рядом». Отсканируйте код на его телефоне.');
        box.row.replaceChildren(btn(opt.rejoin ? T('Leave game', 'Выйти из игры') : T('Cancel', 'Отмена'), () => box.close()));
        let scan;
        try { scan = await scanStep(box, T('Point the camera at the host’s code', 'Наведите камеру на код хозяина'), text => { try { const d = decode(text); return d.kind === 0; } catch (e) { return false; } }); }
        catch (e) { return; }
        box.stage.replaceChildren(el('div', 'nearby-spinner'));
        box.extra.replaceChildren();
        box.status.textContent = T('Connecting…', 'Подключаемся…');
        try {
          if (opt.code) { const d = decode(scan.text); if (d.code !== opt.code) throw Error('room'); }
          reply = await makeReply(scan.text);
        } catch (e) {
          scan.stop();
          box.stage.replaceChildren();
          box.status.textContent = errorText(e);
          box.row.replaceChildren(btn(T('Try again', 'Ещё раз'), start, 'primary'), btn(T('Cancel', 'Отмена'), () => box.close()));
          return;
        }
        setTimeout(() => scan.stop(), 300);
        showCode(box, reply.text);
        box.text.textContent = T('Now show this code to the host. They tap “Scan their code”.', 'Теперь покажите этот код хозяину. Он нажимает «Сканировать их код».');
        box.status.textContent = T('Waiting for the host…', 'Ждём хозяина…');
        codeTools(box, reply.text);
        box.row.replaceChildren(btn(T('Cancel', 'Отмена'), () => box.close()));
        const mine = reply;
        opened(mine.link, 10 * 60 * 1000).then(link => {
          if (settled || reply !== mine) return;
          settled = true;
          box.onclose = null;
          box.stage.replaceChildren(el('div', 'nearby-ok', '✓'));
          box.status.textContent = T('Connected!', 'Подключено!');
          setTimeout(() => box.close(), 700);
          resolve({ code: mine.code, link });
        }, e => {
          if (settled || reply !== mine) return;
          box.stage.replaceChildren();
          box.status.textContent = errorText(e);
          box.row.replaceChildren(btn(T('Try again', 'Ещё раз'), start, 'primary'), btn(T('Cancel', 'Отмена'), () => box.close()));
        });
      };
      start();
    });
  }

  /* ---------- offline readiness and setup tips (7.8.2, for trips with no internet such as a cruise) ---------- */
  // True when this phone has the files nearby play needs saved for offline use.
  async function offlineReady() {
    try {
      if (!('caches' in window) || !navigator.serviceWorker || !navigator.serviceWorker.controller) return false;
      const keys = (await caches.keys()).filter(k => k.startsWith('uno-universe-'));
      for (const k of keys) {
        const c = await caches.open(k), paths = new Set((await c.keys()).map(r => new URL(r.url).pathname.replace(/^.*\//, '/')));
        if (['/party.html', '/party.js', '/party-engine.js', '/nearby.js', '/qr-scan-lib.js', '/invite-qr.js'].every(f => paths.has(f))) return true;
      }
    } catch (e) {}
    return false;
  }
  const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  function tips(form) {
    if (!form) return;
    let box = form.querySelector('.nearby-tips');
    if (!box) { box = el('div', 'nearby-tips'); form.append(box); }
    const ready = el('p', 'nearby-ready', T('Checking this phone…', 'Проверяем телефон…'));
    ready.setAttribute('role', 'status');
    const how = el('details', 'nearby-how');
    how.append(el('summary', '', T('No Wi-Fi around? How to play on a trip', 'Нет Wi-Fi? Как играть в поездке')));
    const list = el('ul', '');
    [
      T('Best: an Android phone turns on its hotspot. It works with no SIM, no signal and mobile data off. Everyone else joins that hotspot, and the Android phone can play too.', 'Лучше всего: Android-телефон включает точку доступа. Она работает без SIM-карты, без сигнала и с выключенными мобильными данными. Остальные подключаются к ней, и сам Android-телефон тоже может играть.'),
      T('An iPhone can only share a hotspot while it has mobile service, so at sea use an Android phone’s hotspot.', 'iPhone может раздавать точку доступа только при наличии сотовой связи, поэтому в море используйте точку доступа Android-телефона.'),
      T('Ship or hotel Wi-Fi: join it without buying internet and try. Some of these networks stop phones from seeing each other; then use a hotspot.', 'Wi-Fi на корабле или в отеле: подключитесь без покупки интернета и попробуйте. Некоторые такие сети не дают телефонам видеть друг друга; тогда используйте точку доступа.'),
      T('Try it once before the trip: turn off mobile data, start a nearby game and connect every phone.', 'Попробуйте один раз до поездки: выключите мобильные данные, создайте игру рядом и подключите все телефоны.'),
      T('Nearby play uses no mobile data and sends nothing over the internet.', 'Игра рядом не тратит мобильный трафик и ничего не отправляет в интернет.'),
    ].forEach(t => list.append(el('li', '', t)));
    how.append(list);
    box.replaceChildren(ready, how);
    offlineReady().then(ok => {
      ready.className = 'nearby-ready ' + (ok ? 'ok' : 'warn');
      ready.textContent = ok
        ? T('✓ This phone is ready to play without internet.', '✓ Этот телефон готов к игре без интернета.')
        : T('⚠ Not saved for offline yet. Open Card Universe once with internet on this phone, then come back here.', '⚠ Ещё не сохранено для офлайна. Откройте Card Universe один раз с интернетом на этом телефоне и вернитесь сюда.');
      if (isIOS() && !standalone()) ready.append(el('small', '', ' ' + T('On iPhone, also add Card Universe to your Home Screen (Share → Add to Home Screen) and open it from there, so the offline copy is kept.', 'На iPhone также добавьте Card Universe на экран «Домой» (Поделиться → На экран «Домой») и открывайте оттуда, чтобы офлайн-копия сохранялась.')));
    });
  }

  // 7.10: the camera scanner for other codes (lounge.js: a friend's lounge code). scan(video, accept, magic) -> {stop, result}.
  window.CUNearby = { supported, offlineReady, tips, Peer, hostInvite, guestJoin, scan: scanner, closeDialog: () => current && current.close(), _test: { encode, decode, parseSdp, buildSdp, makeInvite, makeReply, links } };
})();

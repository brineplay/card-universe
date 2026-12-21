// Card Universe 7.4: Help & feedback (support.html).
//
// Players send a bug report or feedback (a category, their text and, if they
// leave it on, a short device summary), then follow the conversation with the
// team under "My reports". Works signed in or as a guest:
//   - signed in: reports belong to the account and show on every device;
//   - guest: reports belong to a random key kept on this device
//     (localStorage cu-support-device, never synced), so they show here only.
// A draft is kept on the device until it is sent (cu-support-draft), so nothing
// is lost when the connection drops. The number of unread team replies is
// cached for the Menu, Settings and Home (cu-support-unread).
// Server: POST /v1/support/* (backend/src/support.js).
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const t = s => (window.CardLocales && window.CardLocales.t ? window.CardLocales.t(s) : s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const DEVICE = 'cu-support-device', DRAFT = 'cu-support-draft', UNREAD = 'cu-support-unread';
  const MIN = 10, MAX = 2000;
  const CATEGORY = { games: 'Games & bots', online: 'Online play, Arena & friends', account: 'Account & cloud save', shop: 'Coins, shop & rewards', coach: 'Coach Max & lessons', app: 'Screen, sound & settings', other: 'Something else' };
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} },
    del(k) { try { localStorage.removeItem(k); } catch (_) {} },
  };

  // ---- the device key (guests) ---------------------------------------------------
  const existingKey = () => { const k = store.get(DEVICE); return /^[0-9a-f]{64}$/.test(k || '') ? k : null; };
  function deviceKey() {
    let k = existingKey();
    if (!k) {
      k = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');
      store.set(DEVICE, k);
    }
    return k;
  }

  // ---- the server ------------------------------------------------------------------
  const serverConfigured = () => !!(window.CARD_UNIVERSE_API && window.CARD_UNIVERSE_API.url);
  async function api() {
    if (!serverConfigured()) return null;
    try { const s = await window.CUCloud?.connection; return s && s.api && s.api.send ? s.api : null; } catch (_) { return null; }
  }
  const signedIn = () => !!window.CUCloud?.user;

  // ---- the outbox (7.5.2): reports written without internet ------------------------
  // Kept in localStorage (OUTBOX) and sent one by one when the device is online and the account (if any) is
  // restored. help-notes.js sends them from Home too.
  const OUTBOX = 'cu-support-outbox-v1';
  const outbox = () => { try { const a = JSON.parse(store.get(OUTBOX) || '[]'); return Array.isArray(a) ? a.filter(x => x && typeof x.text === 'string') : []; } catch (_) { return []; } };
  function queueReport(r) {
    const list = outbox();
    if (list.length >= 20) return false;
    try { localStorage.setItem(OUTBOX, JSON.stringify([...list, { ...r, at: Date.now() }])); return true; } catch (_) { return false; }
  }
  let flushing = false;
  async function sendOutbox() {
    if (flushing || !navigator.onLine || !outbox().length) return;
    flushing = true;
    try {
      const a = await api();
      if (!a || window.CUCloud?.state?.kind === 'loading') return;
      for (const r of outbox()) {
        store.set(OUTBOX, JSON.stringify(outbox().filter(x => x.at !== r.at)));
        try {
          await a.send('POST', '/v1/support/reports', { kind: r.kind, category: r.category, text: r.text, website: r.website || '', info: r.info, device: signedIn() ? undefined : deviceKey() });
          const cache = (() => { try { return JSON.parse(store.get(UNREAD) || '{}') || {}; } catch (_) { return {}; } })();
          store.set(UNREAD, JSON.stringify({ n: cache.n || 0, has: true, at: Date.now() }));
          mineLoaded = false;
        } catch (err) {
          // No connection, the server busy or too many at once: kept for later. Refused for good (invalid): dropped.
          if (!err || err.code === 'unavailable' || err.status === 429 || err.status >= 500) { store.set(OUTBOX, JSON.stringify([r, ...outbox()])); return; }
        }
      }
      if (typeof loadMine === 'function') loadMine(true).catch(() => {});
    } finally { flushing = false; }
  }
  addEventListener('online', () => setTimeout(sendOutbox, 1500));
  window.addEventListener('cu-cloud-status', e => { if (e.detail && e.detail.kind !== 'loading') setTimeout(sendOutbox, 500); });
  setTimeout(sendOutbox, 2500);
  const offlineMessage = () => serverConfigured()
    ? 'Can’t reach the Card Universe server right now. Your report is kept on this device. Try again when you’re online.'
    : 'Sending reports isn’t available on this copy of the game.';
  function remember(rows) {
    const n = rows.filter(r => r.unread).length;
    store.set(UNREAD, JSON.stringify({ n, has: rows.length > 0, at: Date.now() }));
    const b = $('spUnread');
    b.hidden = !n; b.textContent = n ? String(n) : '';
    b.setAttribute('aria-label', n ? t('New replies') + ': ' + n : '');
  }

  // ---- device info: short, readable, and shown to the player before it is sent ------
  function appVersion() {
    const m = /(\d+\.\d+\.\d+)/.exec(document.querySelector('.cu-settings-version')?.textContent || '');
    return m ? m[1] : '';
  }
  function browserName(ua) {
    const pick = [[/SamsungBrowser\/(\d+)/, 'Samsung Internet'], [/EdgA?\/(\d+)/, 'Edge'], [/OPR\/(\d+)/, 'Opera'], [/YaBrowser\/(\d+)/, 'Yandex'], [/Firefox\/(\d+)/, 'Firefox'], [/FxiOS\/(\d+)/, 'Firefox'], [/CriOS\/(\d+)/, 'Chrome'], [/Chrome\/(\d+)/, 'Chrome'], [/Version\/(\d+)[\d.]* .*Safari/, 'Safari']];
    for (const [re, name] of pick) { const m = re.exec(ua); if (m) return name + ' ' + m[1]; }
    return 'Other browser';
  }
  function systemName(ua) {
    let m;
    if ((m = /Android (\d+)/.exec(ua))) return 'Android ' + m[1];
    if ((m = /(?:iPhone|iPod).*? OS (\d+)/.exec(ua))) return 'iOS ' + m[1];
    if ((m = /iPad.*? OS (\d+)/.exec(ua))) return 'iPadOS ' + m[1];
    if (/Macintosh/.test(ua)) return navigator.maxTouchPoints > 1 ? 'iPadOS' : 'macOS';
    if (/CrOS/.test(ua)) return 'ChromeOS';
    if (/Windows/.test(ua)) return 'Windows';
    if (/Linux/.test(ua)) return 'Linux';
    return 'Other';
  }
  function fromPage() {
    const q = new URLSearchParams(location.search).get('from');
    if (q && /^[a-z0-9-]{1,40}\.html$/.test(q)) return q;
    try {
      const r = new URL(document.referrer);
      const name = r.pathname.split('/').pop() || 'index.html';
      if (r.origin === location.origin && /^[a-z0-9-]{1,40}\.html$/.test(name) && name !== 'support.html') return name;
    } catch (_) {}
    return '';
  }
  const PAGE = fromPage();
  function deviceInfo() {
    const ua = navigator.userAgent || '';
    const touch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0, short = Math.min(screen.width || innerWidth, screen.height || innerHeight);
    const kind = /iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua)) ? 'tablet' : /Mobi|iPhone|iPod/.test(ua) ? 'phone' : touch ? (short < 600 ? 'phone' : 'tablet') : 'desktop';
    const info = {
      app: appVersion(), browser: browserName(ua), os: systemName(ua),
      device: kind,
      screen: innerWidth + '×' + innerHeight,
      page: PAGE, lang: (window.CardLocales?.get?.() || document.documentElement.lang || 'en').slice(0, 5),
      mode: matchMedia('(display-mode: standalone)').matches || navigator.standalone ? 'installed' : 'browser',
    };
    for (const k of Object.keys(info)) if (!info[k]) delete info[k];
    return info;
  }
  const INFO_LABEL = { app: 'App version', browser: 'Browser', os: 'System', device: 'Device', screen: 'Screen', page: 'Page', lang: 'Language', mode: 'Opened in' };
  const INFO_VALUE = { phone: 'Phone', tablet: 'Tablet', desktop: 'Computer', installed: 'Installed app', browser: 'Browser' };
  const infoHtml = info => Object.entries(info).map(([k, v]) =>
    `<div><dt>${esc(t(INFO_LABEL[k] || k))}</dt><dd${INFO_VALUE[v] ? '' : ' data-no-translate'}>${esc(INFO_VALUE[v] ? t(INFO_VALUE[v]) : v)}</dd></div>`).join('');

  // ---- tabs ------------------------------------------------------------------------
  const tabs = [$('spTabNew'), $('spTabMine')];
  function show(which, focus = false) {
    for (const b of tabs) {
      const on = b.id === (which === 'mine' ? 'spTabMine' : 'spTabNew');
      b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1;
      $(b.getAttribute('aria-controls')).hidden = !on;
      if (on && focus) b.focus();
    }
    if (which === 'mine') loadMine();
  }
  tabs.forEach((b, i) => {
    b.addEventListener('click', () => { show(i ? 'mine' : 'new'); history.replaceState(null, '', i ? '#mine' : location.pathname + location.search); });
    b.addEventListener('keydown', e => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return;
      e.preventDefault();
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? 1 : 1 - i;
      tabs[next].click(); tabs[next].focus();
    });
  });

  // ---- the form --------------------------------------------------------------------
  const form = $('spForm'), text = $('spText'), cat = $('spCategory'), status = $('spStatus'), send = $('spSend');
  const kind = () => form.querySelector('input[name=kind]:checked')?.value || 'bug';
  function kindChanged() {
    const bug = kind() === 'bug';
    $('spTextLabel').textContent = t(bug ? 'What happened?' : 'What would you like to tell us?');
    text.placeholder = t(bug ? 'What did you do, what did you expect, and what happened instead?' : 'What do you like, what would you change, or what should we add?');
  }
  function counter() { $('spCounter').textContent = text.value.length + ' / ' + MAX; }
  function drawInfo() {
    const on = $('spInfoOn').checked;
    $('spInfo').hidden = !on;
    if (on) $('spInfo').innerHTML = infoHtml(deviceInfo());
  }
  let draftTimer = 0;
  function saveDraft() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => {
      if (!text.value.trim() && !cat.value) store.del(DRAFT);
      else store.set(DRAFT, JSON.stringify({ kind: kind(), category: cat.value, text: text.value.slice(0, MAX) }));
    }, 300);
  }
  function restoreDraft() {
    try {
      const d = JSON.parse(store.get(DRAFT) || 'null');
      if (!d) return;
      const r = form.querySelector(`input[name=kind][value="${d.kind === 'feedback' ? 'feedback' : 'bug'}"]`); if (r) r.checked = true;
      if (CATEGORY[d.category]) cat.value = d.category;
      if (typeof d.text === 'string') text.value = d.text.slice(0, MAX);
    } catch (_) {}
  }
  const say = (msg, kind = '') => { status.textContent = msg ? t(msg) : ''; status.dataset.kind = kind; };

  let sending = false;
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (sending) return;
    if (!cat.value) { say('Choose what it is about.', 'error'); cat.focus(); return; }
    const body = text.value.trim();
    if (body.length < MIN) { say('Tell us a little more (at least 10 characters).', 'error'); text.focus(); return; }
    const a = await api();
    // 7.5.2: without internet the report waits in the outbox on this device and is sent once you're back online.
    if (serverConfigured() && (!a || !navigator.onLine)) {
      if (!queueReport({ kind: kind(), category: cat.value, text: body, website: $('spWebsite').value, info: $('spInfoOn').checked ? deviceInfo() : undefined })) { say(offlineMessage(), 'error'); return; }
      store.del(DRAFT);
      text.value = ''; cat.value = ''; counter();
      say('✓ No internet right now: your report is saved on this device and sent as soon as you’re back online.', 'ok');
      return;
    }
    if (!a) { say(offlineMessage(), 'error'); return; }
    sending = true; send.disabled = true; say('Sending…');
    try {
      const r = await a.send('POST', '/v1/support/reports', {
        kind: kind(), category: cat.value, text: body, website: $('spWebsite').value,
        info: $('spInfoOn').checked ? deviceInfo() : undefined,
        device: signedIn() ? undefined : deviceKey(),
      });
      store.del(DRAFT);
      text.value = ''; cat.value = ''; counter();
      say('✓ Thanks! Your report was sent. The team’s reply will show under My reports.', 'ok');
      const cache = (() => { try { return JSON.parse(store.get(UNREAD) || '{}') || {}; } catch (_) { return {}; } })();
      store.set(UNREAD, JSON.stringify({ n: cache.n || 0, has: true, at: Date.now() }));
      mineLoaded = false;
      if (r && r.report) openId = r.report.id;
    } catch (err) {
      if (err && err.code === 'unavailable' && queueReport({ kind: kind(), category: cat.value, text: body, website: $('spWebsite').value, info: $('spInfoOn').checked ? deviceInfo() : undefined })) {
        store.del(DRAFT); text.value = ''; cat.value = ''; counter();
        say('✓ No internet right now: your report is saved on this device and sent as soon as you’re back online.', 'ok');
        return;
      }
      say(err && err.code === 'unavailable' ? offlineMessage() : (err && err.message) || 'Could not send. Try again.', 'error');
    } finally { sending = false; send.disabled = false; }
  });
  form.querySelectorAll('input[name=kind]').forEach(r => r.addEventListener('change', () => { kindChanged(); saveDraft(); }));
  text.addEventListener('input', () => { counter(); saveDraft(); if (status.dataset.kind === 'error') say(''); });
  cat.addEventListener('change', () => { saveDraft(); if (status.dataset.kind === 'error') say(''); });
  $('spInfoOn').addEventListener('change', drawInfo);
  addEventListener('resize', () => { if ($('spInfoOn').checked) drawInfo(); });

  // ---- my reports ------------------------------------------------------------------
  const list = $('spList');
  let rows = null, mineLoaded = false, loading = false, openId = 0;
  const dateFmt = ms => { try { return new Intl.DateTimeFormat(window.CardLocales?.get?.() || undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ms)); } catch (_) { return new Date(ms).toLocaleString(); } };
  function statusOf(r) {
    if (r.status === 'closed') return ['closed', r.closedBy === 'player' ? 'Solved' : 'Closed'];
    return r.waiting === 'player' ? ['answered', 'Team replied'] : ['waiting', 'Waiting for the team'];
  }
  function who() {
    $('spWho').innerHTML = signedIn()
      ? esc(t('Signed in: your reports and the team’s replies follow your account to every device.'))
      : esc(t('You’re playing as a guest: replies show on this device only.')) + ' <a href="account.html">' + esc(t('Sign in')) + '</a>';
  }
  function draw() {
    who();
    if (!rows) { list.innerHTML = `<p class="sp-empty">${esc(t('Loading…'))}</p>`; return; }
    if (!rows.length) { list.innerHTML = `<div class="sp-empty"><p>${esc(t('No reports yet.'))}</p><p class="sp-help">${esc(t('When you send one, the team’s replies show up here.'))}</p></div>`; return; }
    list.innerHTML = rows.map(r => {
      const [st, label] = statusOf(r), first = r.messages[0]?.text || '', open = r.id === openId;
      const msgs = r.messages.map(m => `<li class="sp-msg ${m.team ? 'team' : 'me'}"><span class="sp-msg-who">${esc(t(m.team ? 'Card Universe team' : 'You'))} · <time>${esc(dateFmt(m.at))}</time></span><p data-user-text>${esc(m.text)}</p></li>`).join('');
      const reply = r.status === 'open'
        ? `<form class="sp-reply" data-id="${r.id}"><label class="sp-label" for="spReply${r.id}">${esc(t('Add a message'))}</label><textarea id="spReply${r.id}" rows="3" maxlength="${MAX}" required></textarea><div class="sp-actions"><button type="submit" class="sp-primary">${esc(t('Send'))}</button><button type="button" class="sp-solve" data-solve="${r.id}">✓ ${esc(t('Mark as solved'))}</button></div><p class="sp-status" role="status" aria-live="polite"></p></form>`
        : `<p class="sp-help sp-closed-note">${esc(t('This report is closed. Send a new report if you still need help.'))}</p>`;
      return `<article class="sp-report${r.unread ? ' unread' : ''}" id="report-${r.id}">
        <button type="button" class="sp-report-head" aria-expanded="${open}" aria-controls="spBody${r.id}">
          <span class="sp-report-ico" aria-hidden="true">${r.kind === 'bug' ? '🐞' : '💡'}</span>
          <span class="sp-report-main"><strong>${esc(t(CATEGORY[r.category] || 'Something else'))}</strong><small data-user-text>${esc(first.length > 90 ? first.slice(0, 88) + '…' : first)}</small><small>${esc(t(r.kind === 'bug' ? 'Bug report' : 'Feedback'))} · ${esc(dateFmt(r.createdAt))}</small></span>
          <span class="sp-chip ${st}">${r.unread ? '<i class="sp-dot" aria-hidden="true"></i>' + esc(t('New reply')) : esc(t(label))}</span>
        </button>
        <div class="sp-report-body" id="spBody${r.id}"${open ? '' : ' hidden'}><ol class="sp-thread">${msgs}</ol>${reply}</div>
      </article>`;
    }).join('');
  }
  async function loadMine(force = false) {
    if (loading || (mineLoaded && !force)) { draw(); return; }
    loading = true;
    const a = await api(), key = existingKey();
    loading = false;
    if (a && !signedIn() && !key) { rows = []; mineLoaded = true; remember(rows); draw(); return; }
    if (!a) { rows = rows || []; draw(); list.insertAdjacentHTML('afterbegin', `<p class="sp-status" data-kind="error">${esc(t(offlineMessage().replace(' Your report is kept on this device.', '')))}</p>`); return; }
    loading = true; if (!rows) draw();
    try {
      const r = await a.send('POST', '/v1/support/mine', { device: key || undefined });
      rows = r.rows || []; mineLoaded = true; remember(rows); draw();
      if (openId) { const r0 = rows.find(x => x.id === openId); if (r0) { markSeen(r0); $('report-' + openId)?.scrollIntoView({ block: 'nearest' }); } }
    } catch (err) {
      rows = rows || []; draw();
      list.insertAdjacentHTML('afterbegin', `<p class="sp-status" data-kind="error">${esc(t(err && err.code === 'unavailable' ? 'Can’t reach the Card Universe server right now.' : (err && err.message) || 'Could not load your reports.'))}</p>`);
    } finally { loading = false; }
  }
  async function markSeen(r) {
    if (!r.unread) return;
    r.unread = false; remember(rows);
    const el = $('report-' + r.id); if (el) { el.classList.remove('unread'); const chip = el.querySelector('.sp-chip'); if (chip) chip.textContent = t(statusOf(r)[1]); }
    try { const a = await api(); await a?.send('POST', `/v1/support/reports/${r.id}/seen`, { device: existingKey() || undefined }); } catch (_) {}
  }
  list.addEventListener('click', async e => {
    const head = e.target.closest('.sp-report-head');
    if (head) {
      const id = Number(head.closest('.sp-report').id.slice(7)), r = rows.find(x => x.id === id);
      const open = head.getAttribute('aria-expanded') !== 'true';
      head.setAttribute('aria-expanded', String(open));
      $('spBody' + id).hidden = !open;
      openId = open ? id : 0;
      if (open && r) markSeen(r);
      return;
    }
    const solve = e.target.closest('[data-solve]');
    if (solve) {
      if (!confirm(t('Mark this report as solved? It will be closed. You can send a new one any time.'))) return;
      const id = Number(solve.dataset.solve), msg = solve.closest('form').querySelector('.sp-status');
      solve.disabled = true;
      try { const a = await api(); if (!a) throw Object.assign(Error(offlineMessage()), { code: 'unavailable' }); await a.send('POST', `/v1/support/reports/${id}/close`, { device: existingKey() || undefined }); openId = id; await loadMine(true); }
      catch (err) { msg.textContent = t((err && err.message) || 'Could not save. Try again.'); msg.dataset.kind = 'error'; solve.disabled = false; }
    }
  });
  list.addEventListener('submit', async e => {
    const f = e.target.closest('.sp-reply');
    if (!f) return;
    e.preventDefault();
    const id = Number(f.dataset.id), box = f.querySelector('textarea'), msg = f.querySelector('.sp-status'), btn = f.querySelector('button[type=submit]');
    const body = box.value.trim();
    if (body.length < MIN) { msg.textContent = t('Tell us a little more (at least 10 characters).'); msg.dataset.kind = 'error'; return; }
    btn.disabled = true; msg.textContent = t('Sending…'); msg.dataset.kind = '';
    try {
      const a = await api(); if (!a) throw Object.assign(Error(offlineMessage()), { code: 'unavailable' });
      const r = await a.send('POST', `/v1/support/reports/${id}/reply`, { text: body, device: existingKey() || undefined });
      const i = rows.findIndex(x => x.id === id); if (i >= 0 && r.report) rows[i] = r.report;
      openId = id; draw();
      const again = $('report-' + id)?.querySelector('.sp-reply .sp-status'); if (again) { again.textContent = t('✓ Sent'); again.dataset.kind = 'ok'; }
    } catch (err) {
      msg.textContent = t(err && err.code === 'unavailable' ? 'Can’t reach the Card Universe server right now.' : (err && err.message) || 'Could not send. Try again.'); msg.dataset.kind = 'error';
      btn.disabled = false;
    }
  });

  // ---- start -----------------------------------------------------------------------
  restoreDraft(); kindChanged(); counter(); drawInfo();
  const m = /^#report-(\d{1,15})$/.exec(location.hash);
  if (m) openId = Number(m[1]);
  show(m || location.hash === '#mine' ? 'mine' : 'new');
  try { const c = JSON.parse(store.get(UNREAD) || 'null'); if (c && c.n) { $('spUnread').hidden = false; $('spUnread').textContent = String(c.n); } } catch (_) {}
  addEventListener('hashchange', () => { const h = /^#report-(\d{1,15})$/.exec(location.hash); if (h) { openId = Number(h[1]); show('mine'); loadMine(true); } });
  // Signing in or out changes whose reports these are.
  let lastUser = window.CUCloud?.user?.uid || null;
  addEventListener('cu-cloud-status', () => {
    const u = window.CUCloud?.user?.uid || null;
    if (u === lastUser) return;
    lastUser = u; mineLoaded = false; rows = null;
    if (!$('spMine').hidden) loadMine(); else who();
  });
  // A guest who opens the page before the saved sign-in is restored sees their reports once it is.
  addEventListener('cu-auth-connection', () => { if (!$('spMine').hidden && !mineLoaded) loadMine(); });
  addEventListener('app-language', () => { kindChanged(); drawInfo(); if (!$('spMine').hidden) draw(); });
  addEventListener('online', () => { if (status.dataset.kind === 'error') say(''); if (!$('spMine').hidden) loadMine(true); });
})();

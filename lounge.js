/* Card Universe 7.10: the lounge page (lounge.html). My lounge (decorate it), my pets (adopt, treat, tricks, looks),
   furniture and room themes, and visiting friends: a QR code or a pasted code (no internet), the Friends list (online)
   and lounges visited before (kept on this device). Everything except the online parts reads and changes only the save
   on this device through window.CULounge (lounge-core.js). */
(() => {
  'use strict';
  const E = window.CUEconomy, X = window.CULounge, C = window.CUCosmetics;
  const $ = (id) => document.getElementById(id);
  if (!E || !X || !$('content')) return;
  const L = (s) => (window.CardLocales && CardLocales.t ? CardLocales.t(String(s)) : String(s));
  const tr = (s, ...a) => L(a.reduce((t, v, i) => t.split('{' + i + '}').join(String(v)), s));
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fmt = (n) => Number(n || 0).toLocaleString(window.CardLocales?.get?.() || undefined);
  const coin = () => (C && C.icon ? C.icon(0) : '🪙');
  const R = window.CURarity;
  const gem = (r) => (R && R.badge ? R.badge(r) : '');
  const VISITS = 'cu-lounge-visits', PUBLISHED = 'cu-lounge-published';
  let tab = 'lounge', editing = false, toastTimer = 0, flash = '';
  let sdk = null, signedIn = false, friends = null, hearts = null, friendLoad = null;

  function toast(text) { $('toast').textContent = text; clearTimeout(toastTimer); toastTimer = setTimeout(() => ($('toast').textContent = ''), 3200); }
  function wallet() { const w = $('wallet'); if (w) w.innerHTML = `${coin()} <b>${fmt(E.read().coins)}</b>`; }
  const bar = (v, max) => `<span class="lg-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${Math.min(v, max)}"><i style="width:${max ? Math.min(100, (v / max) * 100) : 100}%"></i></span>`;
  const priceTag = (n) => (n ? `${coin()} ${fmt(n)}` : esc(L('Free')));

  /* ---------- the lounge tab ---------- */
  function loungeTab() {
    const snap = X.snapshot(), s = E.read(), info = X.choices(s), n = X.count(snap);
    const heartLine = hearts && hearts.total ? `<p class="lg-hearts">❤️ ${esc(tr('{0} hearts from visitors', fmt(hearts.total)))}${hearts.list && hearts.list.length ? ' · ' + hearts.list.slice(0, 3).map((h) => `<span data-user-text>${esc(h.name)}</span>`).join(', ') : ''}</p>` : '';
    const themes = X.THEMES.map((t) => {
      const owned = !t.price || E.owns(s, 'room:' + t.id), on = snap.t === t.id;
      return `<button type="button" class="lg-theme-chip lg-theme-${t.id}${on ? ' on' : ''}" data-theme="${t.id}" aria-pressed="${on}"><i aria-hidden="true"></i><span>${esc(L(t.name))}</span><small>${owned ? (on ? '✓ ' + esc(L('In use')) : esc(L('Use'))) : priceTag(t.price)}</small></button>`;
    }).join('');
    const tree = X.festive() && !E.owns(s, 'decor:tree') ? `<div class="lg-gift"><span aria-hidden="true">🎄</span><div><b>${esc(L('A Christmas tree for your lounge'))}</b><small>${esc(L('Winter Festival gift · free until 7 January'))}</small></div><button type="button" class="primary" id="lgTree">${esc(L('Get it'))}</button></div>` : '';
    return `<section class="lg-section" id="lounge">
      <div class="lg-room-box${editing ? ' editing' : ''}">${X.roomHtml(snap, { edit: editing })}</div>
      <div class="lg-room-bar">
        <button type="button" class="${editing ? 'primary' : ''}" id="lgEdit">${editing ? '✓ ' + esc(L('Done')) : '✏️ ' + esc(L('Decorate'))}</button>
        <button type="button" id="lgShare">📲 ${esc(L('Invite a friend'))}</button>
        <button type="button" id="lgPreview">👁️ ${esc(L('See it as a visitor'))}</button>
      </div>
      ${editing ? `<p class="lg-tip">${esc(L('Tap a + to put something there. Tap it again to change it.'))}</p>` : ''}
      <p class="lg-meta">${esc(tr('{0} things on show', n))} · ${esc(tr('{0} trophies earned', info.trophies.length))}</p>
      ${heartLine}${tree}
      <h2 class="lg-h">${esc(L('Room theme'))}</h2>
      <div class="lg-themes">${themes}</div>
    </section>`;
  }

  /* ---------- slot picker ---------- */
  function picker(slot, i) {
    const s = E.read(), x = X.choices(s), snap = X.snapshot(s);
    let title = '', items = [], current = '';
    if (slot === 'wall') { title = L('Card back on the wall'); current = snap.w[i]; items = x.backs.map((b) => ({ id: b.id, name: b.name, art: `<span class="lg-pick-card">${backArtOf(b.id)}</span>`, rarity: b.rarity })); }
    if (slot === 'shelf') { title = L('Trophy shelf'); current = snap.s[i] ? snap.s[i][0] : ''; items = x.trophies.map((t) => ({ id: t.id, name: t.name, sub: L(X.TIER_NAMES[t.tier]) + ' · ' + tr('{0} of {1} badges', t.got, t.total), art: X.trophySvg(t.tier, t.icon, '') })); }
    if (slot === 'decor') { title = L('Furniture'); current = snap.d[i]; items = x.decor.map((d) => ({ id: d.id, name: d.name, art: `<span class="lg-pick-emoji">${d.icon}</span>` })); }
    if (slot === 'banner') { title = L('Banner'); current = snap.b; items = x.banners.map((b) => ({ id: b.id, name: b.name, art: `<span class="lg-pick-banner">${C ? C.bannerArt(b.id.replace(/^banner:/, '')) : ''}</span>`, rarity: b.rarity })); }
    if (slot === 'title') { title = L('Title plaque'); current = snap.ti; items = x.titles.map((t) => ({ id: t.id, name: t.name, rarity: t.rarity, art: '<span class="lg-pick-emoji">🏷️</span>' })); }
    if (slot === 'table') { title = L('Table'); current = snap.tb || 'table:original'; items = x.tables.map((t) => ({ id: t.id, name: t.name, rarity: t.rarity, art: C ? C.tablePreview(t.id.replace(/^table:/, '')) : '' })); }
    const empty = slot === 'table' ? '' : `<button type="button" class="lg-pick${!current ? ' on' : ''}" data-pick=""><span class="lg-pick-emoji">∅</span><b>${esc(L('Empty'))}</b></button>`;
    const none = !items.length ? `<p class="quiet lg-pick-none">${esc(slot === 'decor' ? L('You have no furniture yet. Buy some in the Furniture tab.') : slot === 'shelf' ? L('Win achievements to earn trophies.') : slot === 'banner' || slot === 'title' ? L('Win banners and titles in the season pass, the career, boxes and events.') : L('Nothing here yet.'))}</p>${slot === 'decor' ? `<a class="lg-pick-link" href="#shop" data-go="shop">🛍️ ${esc(L('Furniture'))} →</a>` : ''}` : '';
    const d = $('lgPicker');
    d.innerHTML = `<form method="dialog" class="lg-picker-form"><h2>${esc(title)}</h2><div class="lg-pick-grid">${empty}${items.map((it) => `<button type="button" class="lg-pick${it.id === current ? ' on' : ''}" data-pick="${esc(it.id)}">${it.art || ''}<b>${esc(it.name)}</b>${it.sub ? `<small>${esc(it.sub)}</small>` : ''}${it.rarity ? gem(it.rarity) : ''}</button>`).join('')}</div>${none}<button class="lg-close wide" value="close">${esc(L('Close'))}</button></form>`;
    d.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
      if (X.place(slot, i, b.dataset.pick)) { d.close(); render(); publishSoon(); }
    }));
    d.querySelector('[data-go]')?.addEventListener('click', (e) => { e.preventDefault(); d.close(); go('shop'); });
    d.showModal();
  }
  function backArtOf(id) {
    const tmp = X.roomHtml({ v: 1, n: '', t: 'cabin', w: [id, '', ''], s: [0, 0, 0, 0, 0], d: ['', '', '', ''], b: '', ti: '', tb: '', p: 0, a: null, f: '0', g: 0 }, {});
    const m = /<span class="lg-frame-card">([\s\S]*?)<\/span><\/span>/.exec(tmp);
    return m ? m[1] + '</span>' : '';
  }

  /* ---------- the pet tab ---------- */
  function petTab() {
    const info = X.petInfo(), p = info.list.find((x) => x.id === info.active);
    if (!p) {
      const starters = X.STARTERS.map((id) => X.PET[id]);
      return `<section class="lg-section" id="pet"><div class="lg-adopt">
        <h2>${esc(L('Adopt your first pet'))}</h2>
        <p>${esc(L('Your pet sits by your cards, cheers when you play and grows with every game. The first one is free.'))}</p>
        <div class="lg-adopt-grid">${starters.map((d, i) => `<label class="lg-adopt-pick"><input type="radio" name="lgStarter" value="${d.id}"${i === 0 ? ' checked' : ''}><span class="cu-pet">${X.petSvg(d.id, { level: 1 })}</span><b>${esc(L(d.name))}</b></label>`).join('')}</div>
        <label class="lg-name-label" for="lgPetName">${esc(L('Name'))}</label>
        <input id="lgPetName" maxlength="14" autocomplete="off" placeholder="${esc(starters[0].pet)}" data-no-translate>
        <button type="button" class="primary wide" id="lgAdopt">🐾 ${esc(L('Adopt for free'))}</button>
        <p class="quiet">${esc(L('More pets in the shop below: a fox, a penguin, a panda, an owl and a dragon.'))}</p>
      </div>${petShop(info)}</section>`;
    }
    const accs = X.ACCESSORIES.map((a) => ({ ...a, open: p.level >= a.level })).concat(X.festive() ? [{ id: 'santa', name: 'Santa hat', level: 1, open: true, festive: true }] : []);
    const nextAcc = X.ACCESSORIES.find((a) => a.level > p.level), nextTrick = X.TRICKS.find((t) => t.level > p.level);
    const nextCoins = Object.keys(X.LEVEL_COINS).map(Number).find((n) => n > p.level);
    const next = [nextAcc && tr('Level {0}: {1}', nextAcc.level, L(nextAcc.name)), nextTrick && tr('Level {0}: {1}', nextTrick.level, L(nextTrick.name)), nextCoins && tr('Level {0}: {1} coins', nextCoins, fmt(X.LEVEL_COINS[nextCoins]))].filter(Boolean);
    return `<section class="lg-section" id="pet">
      <div class="lg-pet-hero">
        <button type="button" class="lg-pet-stage cu-pet" id="lgPetStage" data-pet="${p.id}" aria-label="${esc(tr('Your pet {0}, level {1}. Tap for a trick.', p.name, p.level))}">${X.petSvg(p.id, { level: p.level, acc: p.acc })}<span class="cu-pet-bubble" id="lgBubble" aria-hidden="true"></span></button>
        <div class="lg-pet-copy">
          <small>${esc(L(p.def.name))}</small>
          <h2><span data-user-text>${esc(p.name)}</span> <button type="button" class="lg-mini" id="lgRename" aria-label="${esc(L('Rename'))}">✎</button></h2>
          <p class="lg-level"><b>${esc(L('Level'))} ${p.level}</b>${p.need ? ` · ${fmt(p.into)} / ${fmt(p.need)} XP` : ` · ${esc(L('Top level!'))}`}</p>
          ${bar(p.into, p.need || 1)}
          <div class="lg-pet-actions">
            <button type="button" class="${info.treatReady ? 'primary' : ''}" id="lgTreat"${info.treatReady ? '' : ' disabled'}>🍪 ${esc(info.treatReady ? tr('Give a treat (+{0} XP)', X.XP.treat) : L('Treat given today'))}</button>
            <button type="button" id="lgTrick">✨ ${esc(L('Do a trick'))}</button>
          </div>
        </div>
      </div>
      <p class="lg-how">${esc(tr('+{0} XP for every finished game, +{1} more for a win, +{2} for a daily puzzle.', X.XP.match, X.XP.win, X.XP.puzzle))}</p>
      ${next.length ? `<p class="lg-next">🎁 ${esc(L('Next'))}: ${next.map(esc).join(' · ')}</p>` : ''}
      <h2 class="lg-h">${esc(L('Looks'))}</h2>
      <div class="lg-accs"><button type="button" class="lg-acc${!p.acc ? ' on' : ''}" data-acc=""><span class="cu-pet">${X.petSvg(p.id, { level: p.level })}</span><b>${esc(L('None'))}</b></button>${accs.map((a) => `<button type="button" class="lg-acc${p.acc === a.id ? ' on' : ''}${a.open ? '' : ' locked'}" data-acc="${a.id}"${a.open ? '' : ' disabled'}><span class="cu-pet">${X.petSvg(p.id, { level: p.level, acc: a.id })}</span><b>${esc(L(a.name))}</b><small>${a.open ? (a.festive ? '🎄 ' + esc(L('Festival')) : '✓') : '🔒 ' + esc(L('Level')) + ' ' + a.level}</small></button>`).join('')}</div>
      <h2 class="lg-h">${esc(L('Pet tricks'))}</h2>
      <div class="lg-tricks">${X.TRICKS.map((t) => `<span class="lg-trick${p.level >= t.level ? '' : ' locked'}">${p.level >= t.level ? '✨' : '🔒'} ${esc(L(t.name))}${p.level >= t.level ? '' : ` <small>${esc(L('Level'))} ${t.level}</small>`}</span>`).join('')}</div>
      ${info.list.length > 1 ? `<h2 class="lg-h">${esc(L('Your pets'))}</h2><div class="lg-mypets">${info.list.map((x) => `<button type="button" class="lg-mypet${x.id === p.id ? ' on' : ''}" data-choose="${x.id}"><span class="cu-pet">${X.petSvg(x.id, { level: x.level, acc: x.acc })}</span><b data-user-text>${esc(x.name)}</b><small>${esc(L('Lv.'))} ${x.level}${x.id === p.id ? ' · ' + esc(L('At the table')) : ''}</small></button>`).join('')}</div>` : ''}
      ${petShop(info)}
    </section>`;
  }
  function petShop(info) {
    const list = info.shop.filter((d) => !d.owned && !(info.firstFree && X.STARTERS.includes(d.id)));
    if (!list.length) return '';
    return `<h2 class="lg-h">${esc(L('Adopt more pets'))}</h2><div class="lg-shop-grid">${list.map((d) => `<article class="lg-shop-item cu-rarity-${d.rarity}"><span class="cu-pet">${X.petSvg(d.id, { level: 1 })}</span><b>${esc(L(d.name))}</b>${gem(d.rarity)}<button type="button" data-adopt="${d.id}">${info.firstFree && X.STARTERS.includes(d.id) ? esc(L('Free')) : priceTag(d.price)}</button></article>`).join('')}</div>`;
  }

  /* ---------- furniture tab ---------- */
  function shopTab() {
    const s = E.read();
    const decor = X.DECOR.filter((d) => !d.festive || E.owns(s, 'decor:' + d.id)).map((d) => {
      const id = 'decor:' + d.id, own = E.owns(s, id), r = E.byId[id]?.rarity || 'common';
      return `<article class="lg-shop-item cu-rarity-${r}${own ? ' owned' : ''}"><span class="lg-shop-emoji" aria-hidden="true">${d.icon}</span><b>${esc(L(d.name))}</b>${gem(r)}${own ? `<small class="lg-owned">✓ ${esc(L('Owned'))}</small>` : `<button type="button" data-buy="${id}">${priceTag(d.price)}</button>`}</article>`;
    }).join('');
    const themes = X.THEMES.filter((t) => t.price).map((t) => {
      const id = 'room:' + t.id, own = E.owns(s, id);
      return `<article class="lg-shop-item lg-shop-theme cu-rarity-${t.rarity}${own ? ' owned' : ''}"><span class="lg-theme-swatch lg-theme-${t.id}" aria-hidden="true"><i></i></span><b>${esc(L(t.name))}</b>${gem(t.rarity)}${own ? `<small class="lg-owned">✓ ${esc(L('Owned'))}</small>` : `<button type="button" data-buy="${id}">${priceTag(t.price)}</button>`}</article>`;
    }).join('');
    return `<section class="lg-section" id="shop">
      <p class="lg-meta">${esc(L('Furniture and room themes for your lounge. Pay with coins you win in games.'))}</p>
      <h2 class="lg-h">${esc(L('Furniture'))}</h2><div class="lg-shop-grid">${decor}</div>
      <h2 class="lg-h">${esc(L('Room themes'))}</h2><div class="lg-shop-grid">${themes}</div>
    </section>`;
  }

  /* ---------- visit tab ---------- */
  function recent() { try { const a = JSON.parse(localStorage.getItem(VISITS) || '[]'); return Array.isArray(a) ? a.filter((v) => v && typeof v.code === 'string' && v.code.startsWith(X.MAGIC)).slice(0, 12) : []; } catch (_) { return []; } }
  function remember(snap, code, tag) {
    const key = X.codeKey(snap);
    const list = recent().filter((v) => { const d = X.decode(v.code); return d && X.codeKey(d) !== key; });
    list.unshift({ n: snap.n, code, tag: tag || null, at: Date.now() });
    try { localStorage.setItem(VISITS, JSON.stringify(list.slice(0, 12))); } catch (_) {}
  }
  function visitTab() {
    const list = recent();
    const online = !window.CARD_UNIVERSE_API?.url ? '' : !signedIn
      ? `<p class="quiet">${esc(L('Sign in to visit your online friends’ lounges and leave them a heart.'))} <a href="account.html">${esc(L('Account'))} →</a></p>`
      : friends === null ? `<p class="quiet">${esc(L('Loading friends…'))}</p>`
      : !friends.length ? `<p class="quiet">${esc(L('Add friends on the Friends page to visit their lounges online.'))} <a href="friends.html">${esc(L('Friends'))} →</a></p>`
      : `<div class="lg-friends">${friends.map((f) => `<button type="button" class="lg-friend" data-friend="${esc(f.tag)}"><span class="lg-dot ${f.status === 'offline' ? '' : 'on'}" aria-hidden="true"></span><b data-user-text>${esc(f.name)}</b><span>🏠 ${esc(L('Visit'))}</span></button>`).join('')}</div>`;
    return `<section class="lg-section" id="visit">
      <div class="lg-visit-cards">
        <button type="button" class="lg-visit-card" id="lgScan"><span aria-hidden="true">📷</span><b>${esc(L('Scan a friend’s lounge code'))}</b><small>${esc(L('No internet needed. Your friend taps “Invite a friend” in their lounge.'))}</small></button>
        <button type="button" class="lg-visit-card" id="lgShare2"><span aria-hidden="true">📲</span><b>${esc(L('Show my lounge code'))}</b><small>${esc(L('Friends scan it to visit your lounge.'))}</small></button>
      </div>
      <details class="lg-paste"><summary>${esc(L('Paste a lounge code'))}</summary><textarea id="lgPasteBox" rows="3" spellcheck="false" autocapitalize="off" placeholder="CUL1.…" aria-label="${esc(L('Paste a lounge code'))}"></textarea><button type="button" class="primary" id="lgPasteGo">${esc(L('Visit'))}</button></details>
      <p class="lg-meta">👥 ${esc(L('In a party room, online or nearby, tap 🏠 next to a player to visit their lounge.'))}</p>
      ${window.CARD_UNIVERSE_API?.url ? `<h2 class="lg-h">${esc(L('Online friends'))}</h2>${online}` : ''}
      ${list.length ? `<h2 class="lg-h">${esc(L('Visited before'))}</h2><p class="quiet">${esc(L('Saved on this device: open them again any time, also without internet.'))}</p><div class="lg-friends">${list.map((v, i) => `<button type="button" class="lg-friend" data-recent="${i}"><span aria-hidden="true">🏠</span><b data-user-text>${esc(v.n || L('Player'))}</b><span>${esc(L('Open'))}</span></button>`).join('')}</div>` : ''}
    </section>`;
  }

  /* ---------- visiting ---------- */
  function openVisit(snap, opts = {}) {
    if (!snap) { toast(L('That is not a Card Universe lounge code.')); return; }
    const d = $('lgVisit');
    const own = opts.own;
    if (!own) { X.visited(snap); remember(snap, X.encode(snap), opts.tag); }
    const pet = snap.p ? `${esc(L(X.PET[snap.p[0]].name))} <span data-user-text>${esc(snap.p[2])}</span> · ${esc(L('Lv.'))} ${snap.p[1]}` : '';
    d.innerHTML = `<div class="lg-visit-box"><header class="lg-visit-head"><div><small>${esc(own ? L('Your lounge, as friends see it') : L('Visiting'))}</small><h2><span data-user-text>${esc(snap.n || L('Player'))}</span>${own ? '' : esc(L('’s lounge'))}</h2></div><button type="button" class="lg-x" id="lgVisitClose" aria-label="${esc(L('Close'))}">✕</button></header>
      <div class="lg-room-box">${X.roomHtml(snap)}</div>
      <p class="lg-meta">${pet ? '🐾 ' + pet + ' · ' : ''}🃏 ${esc(tr('{0} games played', fmt(snap.g)))} · ${esc(tr('{0} things on show', X.count(snap)))}</p>
      ${opts.tag && !own ? `<button type="button" class="primary wide" id="lgHeart">❤️ ${esc(L('Leave a heart'))}</button>` : ''}
      <button type="button" class="wide" id="lgVisitBack">${esc(L('Back'))}</button></div>`;
    d.querySelector('#lgVisitClose').onclick = d.querySelector('#lgVisitBack').onclick = () => d.close();
    const h = d.querySelector('#lgHeart');
    if (h) h.onclick = async () => {
      h.disabled = true;
      try { const r = await sdk.api.call('POST', '/v1/social', { op: 'loungeHeart', data: { tag: opts.tag } }); h.textContent = r.already ? '❤️ ' + L('You already left a heart today') : '❤️ ' + L('Heart sent!'); }
      catch (e) { h.disabled = false; toast(L((e && e.message) || 'Something went wrong. Try again.')); }
    };
    d.showModal();
    if (!own) setTimeout(() => d.querySelector('.lg-pet')?.classList.add('a-hop'), 400);
  }
  async function visitFriend(tag) {
    if (!sdk || !signedIn) return toast(L('Sign in to visit your online friends’ lounges and leave them a heart.'));
    try {
      const r = await sdk.api.call('GET', '/v1/social/lounge/' + encodeURIComponent(tag));
      const snap = X.decode(r.code);
      if (!snap) return toast(tr('{0} has not shared a lounge yet.', r.name || L('Your friend')));
      openVisit(snap, { tag });
    } catch (e) {
      if (e && (e.status === 404 || /not.*shared|no lounge/i.test(e.message || ''))) toast(L('Your friend has not shared a lounge yet. It is shared when they open their lounge while online.'));
      else toast(L((e && e.message) || 'Can’t reach your account right now. Check your internet and try again.'));
    }
  }

  /* ---------- show my code / scan a code ---------- */
  function shareDialog() {
    const code = X.encode(), d = $('lgShareDlg');
    d.innerHTML = `<div class="lg-share-box"><h2>${esc(L('Invite a friend to your lounge'))}</h2>
      <p>${esc(L('On your friend’s phone: Menu → My lounge → Visit → Scan a friend’s lounge code. No internet needed.'))}</p>
      <canvas class="lg-qr" id="lgQr" role="img" aria-label="${esc(L('QR code'))}"></canvas>
      <div class="lg-share-row"><button type="button" id="lgCopy">${esc(L('Copy code'))}</button>${navigator.share ? `<button type="button" id="lgSend">${esc(L('Send code'))}</button>` : ''}</div>
      <p class="lg-status" id="lgShareStatus" aria-live="polite"></p>
      <button type="button" class="wide" id="lgShareClose">${esc(L('Close'))}</button></div>`;
    try { window.drawInviteQR($('lgQr'), code); } catch (_) { $('lgQr').replaceWith(Object.assign(document.createElement('code'), { className: 'lg-raw', textContent: code })); }
    d.querySelector('#lgCopy').onclick = async () => { try { await navigator.clipboard.writeText(code); $('lgShareStatus').textContent = L('Code copied.'); } catch (_) { $('lgShareStatus').textContent = code; } };
    d.querySelector('#lgSend')?.addEventListener('click', () => navigator.share({ text: L('Visit my lounge in Card Universe: open My lounge → Visit → Paste a lounge code.') + '\n' + code }).catch(() => {}));
    d.querySelector('#lgShareClose').onclick = () => d.close();
    d.showModal();
  }
  let scan = null;
  function scanDialog() {
    const d = $('lgScanDlg');
    d.innerHTML = `<div class="lg-share-box"><h2>${esc(L('Scan a friend’s lounge code'))}</h2>
      <div class="lg-camera"><video playsinline muted aria-label="${esc(L('Point the camera at your friend’s lounge code'))}"></video><i class="lg-aim" aria-hidden="true"></i></div>
      <p class="lg-status" id="lgScanStatus" aria-live="polite">${esc(L('Starting camera…'))}</p>
      <details class="lg-paste"><summary>${esc(L('Can’t scan? Paste a code'))}</summary><textarea id="lgScanPaste" rows="3" spellcheck="false" autocapitalize="off" placeholder="CUL1.…"></textarea><button type="button" class="primary" id="lgScanPasteGo">${esc(L('Visit'))}</button></details>
      <button type="button" class="wide" id="lgScanClose">${esc(L('Close'))}</button></div>`;
    const stop = () => { if (scan) { scan.stop(); scan = null; } };
    const done = (text) => { const snap = X.decode(text); if (!snap) { $('lgScanStatus').textContent = L('That is not a Card Universe lounge code.'); return false; } stop(); d.close(); openVisit(snap); return true; };
    d.querySelector('#lgScanClose').onclick = () => { stop(); d.close(); };
    d.addEventListener('close', stop, { once: true });
    d.querySelector('#lgScanPasteGo').onclick = () => done(d.querySelector('#lgScanPaste').value.trim());
    d.showModal();
    const video = d.querySelector('video');
    if (!window.CUNearby || !window.CUNearby.scan) { $('lgScanStatus').textContent = L('The camera is not available. Paste the code instead.'); d.querySelector('details').open = true; return; }
    scan = window.CUNearby.scan(video, (t) => !!X.decode(t), X.MAGIC);
    video.addEventListener('playing', () => { if (scan) $('lgScanStatus').textContent = L('Point the camera at your friend’s lounge code'); }, { once: true });
    scan.result.then((text) => done(text), (e) => { if (e && e.message === 'stopped') return; $('lgScanStatus').textContent = L('The camera is not available. Allow camera access, or paste the code instead.'); d.querySelector('details').open = true; });
  }

  /* ---------- online: share my lounge, hearts, friends ---------- */
  let pubTimer = 0;
  function publishSoon() { clearTimeout(pubTimer); pubTimer = setTimeout(publish, 1500); }
  async function publish() {
    if (!sdk || !signedIn) return;
    const code = X.encode();
    let last = '';
    try { last = localStorage.getItem(PUBLISHED) || ''; } catch (_) {}
    if (last === code) return;
    try { await sdk.api.call('POST', '/v1/social', { op: 'lounge', data: { code } }); localStorage.setItem(PUBLISHED, code); } catch (_) {}
  }
  async function loadOnline() {
    try {
      const r = await sdk.api.call('GET', '/v1/social/lounge');
      hearts = { total: r.total || 0, list: Array.isArray(r.hearts) ? r.hearts : [] };
      if (tab === 'lounge') render();
    } catch (_) {}
    try {
      const r = await sdk.api.call('GET', '/v1/social/friends');
      friends = (r.friends || []).map((f) => ({ tag: f.tag, name: f.name, status: f.status }));
    } catch (_) { friends = []; }
    if (tab === 'visit') render();
  }
  async function online() {
    if (!window.CARD_UNIVERSE_API?.url || !window.CUCloud) return;
    try { sdk = await (window.CUCloud.ensureConnection?.() || window.CUCloud.connection); } catch (_) { sdk = null; }
    if (!sdk || !sdk.A || !sdk.auth) return;
    sdk.A.onAuthStateChanged(sdk.auth, (u) => {
      signedIn = !!(u && u.emailVerified);
      friends = signedIn ? null : [];
      if (!signedIn) { render(); return; }
      publish();
      loadOnline();
      const want = new URLSearchParams(location.search).get('visit');
      if (want && /^[A-Za-z0-9_-]{3,24}$/.test(want) && !friendLoad) { friendLoad = want; visitFriend(want); }
      render();
    });
  }

  /* ---------- page ---------- */
  function go(t) { tab = t; editing = false; history.replaceState(null, '', location.pathname + location.search + '#' + t); render(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  function render() {
    wallet();
    document.querySelectorAll('.lg-jump a').forEach((a) => { const on = a.dataset.tab === tab; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    const html = tab === 'pet' ? petTab() : tab === 'shop' ? shopTab() : tab === 'visit' ? visitTab() : loungeTab();
    $('content').innerHTML = (flash ? `<p class="lg-flash" role="status">${flash}</p>` : '') + html;
    flash = '';
    bind();
  }
  function bind() {
    const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
    on('lgEdit', () => { editing = !editing; render(); });
    on('lgShare', shareDialog);
    on('lgShare2', shareDialog);
    on('lgPreview', () => openVisit(X.snapshot(), { own: true }));
    on('lgScan', scanDialog);
    on('lgPasteGo', () => openVisit(X.decode($('lgPasteBox').value.trim())));
    on('lgTree', () => { if (X.claimTree()) { flash = '🎄 ' + esc(L('The Christmas tree is yours. Decorate, then tap a + on the floor.')); editing = true; render(); } });
    document.querySelectorAll('[data-slot]').forEach((b) => b.addEventListener('click', () => picker(b.dataset.slot, +b.dataset.i)));
    document.querySelectorAll('[data-theme]').forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.theme, t = X.THEMES.find((x) => x.id === id), s = E.read();
      if (t.price && !E.owns(s, 'room:' + id)) { if (!confirmBuy(t.name, t.price)) return; if (!X.buy('room:' + id)) return toast(L('Not enough coins. Win games to earn more.')); }
      X.place('theme', 0, id); render(); publishSoon();
    }));
    document.querySelectorAll('[data-buy]').forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.buy, x = E.byId[id];
      if (!x || !confirmBuy(x.name, x.price)) return;
      if (!X.buy(id)) return toast(L('Not enough coins. Win games to earn more.'));
      flash = '✓ ' + esc(tr('{0} is yours.', L(x.name))) + (id.startsWith('decor:') ? ' ' + esc(L('Put it in your lounge: Lounge → Decorate.')) : '');
      render();
    }));
    document.querySelectorAll('[data-adopt]').forEach((b) => b.addEventListener('click', () => {
      const d = X.PET[b.dataset.adopt], info = X.petInfo(), free = info.firstFree && X.STARTERS.includes(d.id);
      if (!free && !confirmBuy(d.name, d.price)) return;
      const r = X.adopt(d.id);
      if (!r.ok) return toast(r.reason === 'coins' ? L('Not enough coins. Win games to earn more.') : L('Something went wrong. Try again.'));
      flash = '🐾 ' + esc(tr('Welcome, {0}!', X.PET[d.id].pet)) + ' ' + esc(L('Your new pet now sits by your cards.'));
      tab = 'pet'; render(); publishSoon();
    }));
    on('lgAdopt', () => {
      const id = (document.querySelector('input[name="lgStarter"]:checked') || {}).value || 'cat';
      const r = X.adopt(id, $('lgPetName').value);
      if (!r.ok) return toast(L('Something went wrong. Try again.'));
      flash = '🐾 ' + esc(tr('Welcome, {0}!', X.activePet().name)) + ' ' + esc(L('Your new pet now sits by your cards.'));
      render(); publishSoon();
      setTimeout(() => stageReact('jump', L('Hi!')), 300);
    });
    document.querySelectorAll('input[name="lgStarter"]').forEach((r) => r.addEventListener('change', () => { $('lgPetName').placeholder = X.PET[r.value].pet; }));
    on('lgTreat', () => { const p = X.activePet(); if (X.treat().ok) { render(); stageReact('jump', L('Yummy!')); toast(tr('{0} loved the treat! +{1} XP', p.name, X.XP.treat)); publishSoon(); } });
    on('lgTrick', () => { const p = X.activePet(); const t = p.tricks[Math.floor(Math.random() * p.tricks.length)]; stageReact(t.id, L(t.name)); });
    on('lgPetStage', () => { const p = X.activePet(); const t = p.tricks[Math.floor(Math.random() * p.tricks.length)]; stageReact(t.id, ['Hi!', '♥', 'Let’s play!'][Math.floor(Math.random() * 3)]); });
    on('lgRename', () => {
      const p = X.activePet(), n = prompt(L('Your pet’s name'), p.name);
      if (n && X.rename(p.id, n)) { render(); publishSoon(); }
    });
    document.querySelectorAll('[data-acc]').forEach((b) => b.addEventListener('click', () => { const p = X.activePet(); if (X.wear(p.id, b.dataset.acc)) { render(); publishSoon(); stageReact('spin', ''); } }));
    document.querySelectorAll('[data-choose]').forEach((b) => b.addEventListener('click', () => { if (X.choose(b.dataset.choose)) { render(); publishSoon(); } }));
    document.querySelectorAll('[data-friend]').forEach((b) => b.addEventListener('click', () => visitFriend(b.dataset.friend)));
    document.querySelectorAll('[data-recent]').forEach((b) => b.addEventListener('click', () => { const v = recent()[+b.dataset.recent]; if (v) openVisit(X.decode(v.code), { tag: v.tag }); }));
  }
  function confirmBuy(name, price) { return confirm(tr('Buy {0} for {1} coins?', L(name), fmt(price))); }
  function stageReact(anim, text) {
    const st = $('lgPetStage');
    if (!st) return;
    st.classList.remove('a-hop', 'a-spin', 'a-jump', 'a-dance', 'a-flip');
    void st.offsetWidth;
    if (anim) st.classList.add('a-' + anim);
    setTimeout(() => st.classList.remove('a-' + anim), 1200);
    const b = $('lgBubble');
    if (b && text) { b.textContent = text; b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 1800); }
  }

  document.querySelectorAll('.lg-jump a').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); go(a.dataset.tab); }));
  const first = (location.hash || '').slice(1);
  if (['lounge', 'pet', 'shop', 'visit'].includes(first)) tab = first;
  else if (!X.activePet()) tab = 'pet';
  if (new URLSearchParams(location.search).get('visit')) tab = 'visit';
  // A lounge code in the address (a shared link): open it.
  const codeParam = new URLSearchParams(location.search).get('code');
  for (const ev of ['cu-economy-change', 'cu-cloud-applied', 'app-language']) window.addEventListener(ev, () => { if (!document.querySelector('dialog[open]')) render(); else wallet(); });
  render();
  if (codeParam) openVisit(X.decode(X.MAGIC + codeParam.replace(/^CUL1\./, '')));
  online();
})();

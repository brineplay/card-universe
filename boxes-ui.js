// Card Universe — the shop's "Boxes & packs" tab and the opening animation (club.html).
// club.js calls CUBoxesUI.render(root, {toast, render}) for the tab. Opening goes through CUBoxes.open()
// (boxes-core.js): the account server rolls for signed-in players, the device for guests. The animation runs in
// an overlay on <body>, so the shop page can redraw underneath it when the cloud save arrives.
(() => {
  'use strict';
  const E = window.CUEconomy, B = window.CUBoxes, A = window.CUPassArt, Cos = window.CUCosmetics;
  if (!E || !B || !A) return;
  const T = (en, ru) => E.T(en, ru);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const money = (n) => Number(n).toLocaleString();
  const reduced = () => document.documentElement.dataset.cardMotion === 'reduced' || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const RAR = { common: ['Common', 'Обычный'], rare: ['Rare', 'Редкий'], epic: ['Epic', 'Эпический'], legendary: ['Legendary', 'Легендарный'], mythic: ['Mythic', 'Мифический'] };
  const RCOL = { common: '#b5bdc0', rare: '#62b0ff', epic: '#c38bff', legendary: '#f5d06e', mythic: '#ff6178' };
  const KIND = { deck: ['Card design', 'Дизайн карт'], back: ['Card back', 'Рубашка'], table: ['Table', 'Стол'], frame: ['Profile frame', 'Рамка профиля'], banner: ['Profile banner', 'Баннер профиля'], title: ['Title', 'Титул'], part: ['Avatar accessory', 'Аксессуар аватара'] };
  const isOffline = () => navigator.onLine === false || (window.CUCloud && window.CUCloud.state && window.CUCloud.state.kind === 'offline');
  const rarityName = (r) => T(...(RAR[r] || RAR.common));
  const badge = (r) => `<span class="cu-rarity-badge cu-rarity-${r}">${esc(rarityName(r))}</span>`;
  const pct = (p) => { const v = p * 100; return (v >= 10 || Number.isInteger(v) ? v.toFixed(v % 1 ? 1 : 0) : v.toFixed(v < 1 ? 2 : 1)).replace(/\.0+$/, '') + '%'; };
  const boxName = (b) => T(...b.name);
  const itemName = (x) => T(x.name, x.ru || x.name);

  /* ------------------------------------------------------------------ box and pack art (inline SVG) */
  let serial = 0;
  // The light sweep across a box moves inside its own gradient, so it never leaves the box's shape.
  const sheenAnim = () => (reduced() ? '' : '<animateTransform attributeName="gradientTransform" type="translate" values="-1 0;-1 0;1 0;1 0" keyTimes="0;.35;.8;1" dur="3.2s" repeatCount="indefinite"/>');
  function boxSvg(id) {
    const g = 'cbx' + ++serial;
    if (id === 'cards') {
      // A foil card pack: crimped top and bottom, holographic gradient, three fanned cards, a tear strip.
      const zig = (y, d) => Array.from({ length: 11 }, (_, i) => `${40 + i * 12},${y + (i % 2 ? d : 0)}`).join(' ');
      return `<svg class="cu-box-svg cu-pack-svg" viewBox="0 0 200 220" aria-hidden="true"><defs><linearGradient id="${g}h" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2fd6c6"/><stop offset=".3" stop-color="#4f7dff"/><stop offset=".55" stop-color="#b05cff"/><stop offset=".8" stop-color="#ff6fa8"/><stop offset="1" stop-color="#ffd36b"/></linearGradient><linearGradient id="${g}s" x1="0" y1="0" x2="1" y2="0"><stop offset=".35" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".55"/><stop offset=".65" stop-color="#fff" stop-opacity="0"/>${sheenAnim()}</linearGradient><linearGradient id="${g}c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffdf6"/><stop offset="1" stop-color="#e9e2cf"/></linearGradient><clipPath id="${g}k"><polygon points="40,40 ${zig(36, -6).split(' ').slice(1, -1).join(' ')} 160,40 160,196 40,196"/></clipPath></defs>
<ellipse cx="100" cy="206" rx="56" ry="7" fill="#000" opacity=".35"/>
<g class="cu-pack-body"><polygon points="40,46 160,46 160,190 ${zig(190, 6).split(' ').reverse().join(' ')}" fill="url(#${g}h)"/><rect x="40" y="46" width="120" height="146" fill="url(#${g}s)"/><rect x="48" y="54" width="104" height="128" rx="8" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="1.5"/>
<g transform="translate(100 122)"><g transform="rotate(-16) translate(-20 -34)"><rect width="40" height="58" rx="5" fill="url(#${g}c)" stroke="#0003"/><path d="M20 18C16 23 10 25 10 31C10 35 13 37 16 36.5C17.5 36.2 18.6 35.4 19.3 34.4C19 37 18 39 16 41H24C22 39 21 37 20.7 34.4C21.4 35.4 22.5 36.2 24 36.5C27 37 30 35 30 31C30 25 24 23 20 18Z" fill="#1c2130"/></g><g transform="rotate(16) translate(-20 -34)"><rect width="40" height="58" rx="5" fill="url(#${g}c)" stroke="#0003"/><path d="M20 37C18 34 11 30 11 25.5C11 22.5 13.5 20.5 16 20.5C18 20.5 19.4 22 20 23.4C20.6 22 22 20.5 24 20.5C26.5 20.5 29 22.5 29 25.5C29 30 22 34 20 37Z" fill="#d0213f"/></g><g transform="translate(-21 -40)"><rect width="42" height="61" rx="5" fill="url(#${g}c)" stroke="#0003"/><path d="M21 16L29 30L21 44L13 30Z" fill="#d0213f"/><path d="M21 22L25 30L21 38L17 30Z" fill="#fff" opacity=".35"/></g></g>
<path d="M52 176h96" stroke="#fff" stroke-opacity=".35" stroke-width="2" stroke-linecap="round"/></g>
<g class="cu-pack-tear"><polygon points="${zig(28, 8)} 160,46 40,46" fill="url(#${g}h)"/><rect x="40" y="28" width="120" height="18" fill="url(#${g}s)"/><path d="M40 46H160" stroke="#fff" stroke-width="1.6" stroke-dasharray="4 4" opacity=".8"/></g>
<g class="cu-box-sparks" fill="#fff"><path d="M24 70l3 7 7 3-7 3-3 7-3-7-7-3 7-3z"/><path d="M178 120l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/><path d="M170 40l2 4 4 2-4 2-2 4-2-4-4-2 4-2z"/></g></svg>`;
    }
    const royal = id === 'royal';
    const c = royal ? { a: '#7b3fe4', b: '#3a1678', lid: '#9a62ff', rib: '#f5d06e', rib2: '#a87a22' } : { a: '#2f9e68', b: '#145236', lid: '#3fc283', rib: '#f3d27a', rib2: '#a9822f' };
    const top = royal
      ? `<g transform="translate(100 52)"><path d="M-30 10L-34-14L-16 0L0-22L16 0L34-14L30 10Z" fill="url(#${g}r)" stroke="${c.rib2}" stroke-width="1.5"/><rect x="-31" y="8" width="62" height="9" rx="2" fill="url(#${g}r)"/><circle cy="-24" r="4" fill="#ff6178"/><circle cx="-34" cy="-16" r="3" fill="#62b0ff"/><circle cx="34" cy="-16" r="3" fill="#62b0ff"/><circle cy="4" r="4.5" fill="#ff6178" stroke="#fff6" stroke-width="1"/></g>`
      : `<g transform="translate(100 60)"><path d="M0 0C-14-20-40-22-38-6C-36 6-14 6 0 0Z" fill="url(#${g}r)" stroke="${c.rib2}" stroke-width="1.5"/><path d="M0 0C14-20 40-22 38-6C36 6 14 6 0 0Z" fill="url(#${g}r)" stroke="${c.rib2}" stroke-width="1.5"/><path d="M-4 2L-16 24M4 2L16 24" stroke="url(#${g}r)" stroke-width="7" stroke-linecap="round"/><circle r="7" fill="url(#${g}r)" stroke="${c.rib2}" stroke-width="1.5"/></g>`;
    const mark = royal
      ? `<g fill="${c.rib}"><path d="M60 128l5 10 11 2-8 8 2 11-10-5-10 5 2-11-8-8 11-2z" opacity=".9"/><path d="M140 128l5 10 11 2-8 8 2 11-10-5-10 5 2-11-8-8 11-2z" opacity=".9"/></g>`
      : `<g font-family="Georgia,'Times New Roman',serif" font-weight="700" font-size="34" fill="${c.rib}" text-anchor="middle" opacity=".9"><text x="64" y="152">?</text><text x="136" y="152">?</text></g>`;
    return `<svg class="cu-box-svg" viewBox="0 0 200 220" aria-hidden="true"><defs><linearGradient id="${g}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.a}"/><stop offset="1" stop-color="${c.b}"/></linearGradient><linearGradient id="${g}l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.lid}"/><stop offset="1" stop-color="${c.a}"/></linearGradient><linearGradient id="${g}r" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff6d2"/><stop offset=".4" stop-color="${c.rib}"/><stop offset=".7" stop-color="${c.rib2}"/><stop offset="1" stop-color="${c.rib}"/></linearGradient><linearGradient id="${g}s" x1="0" y1="0" x2="1" y2="0"><stop offset=".35" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".28"/><stop offset=".65" stop-color="#fff" stop-opacity="0"/>${sheenAnim()}</linearGradient></defs>
<ellipse cx="100" cy="204" rx="66" ry="8" fill="#000" opacity=".35"/>
<g class="cu-box-body"><rect x="40" y="98" width="120" height="100" rx="9" fill="url(#${g}b)"/><rect x="40" y="98" width="120" height="14" fill="#000" opacity=".18"/><rect x="90" y="98" width="20" height="100" fill="url(#${g}r)"/>${mark}<rect x="40" y="98" width="120" height="100" rx="9" fill="url(#${g}s)"/><rect x="40.75" y="98.75" width="118.5" height="98.5" rx="8.5" fill="none" stroke="#fff" stroke-opacity=".18" stroke-width="1.5"/></g>
<g class="cu-box-lid"><rect x="32" y="70" width="136" height="32" rx="8" fill="url(#${g}l)"/><rect x="32" y="70" width="136" height="10" rx="6" fill="#fff" opacity=".14"/><rect x="88" y="70" width="24" height="32" fill="url(#${g}r)"/>${royal ? `<g fill="#ffd36b"><circle cx="54" cy="86" r="4"/><circle cx="146" cy="86" r="4"/></g><g fill="#62b0ff"><circle cx="70" cy="86" r="3"/><circle cx="130" cy="86" r="3"/></g>` : ''}${top}</g>
<g class="cu-box-sparks" fill="#fff"><path d="M22 66l3 7 7 3-7 3-3 7-3-7-7-3 7-3z"/><path d="M180 112l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/><path d="M172 36l2 4 4 2-4 2-2 4-2-4-4-2 4-2z"/></g></svg>`;
  }

  /* ------------------------------------------------------------------ item art */
  function art(x, big) {
    const id = x.id.slice(x.id.indexOf(':') + 1), card = (st, k) => `<span class="cu-preview-card">${Cos ? Cos.sprite(st, k) : A.sprite(st, k)}</span>`;
    if (x.kind === 'deck') return `<div class="cbx-art cbx-cards">${card(id, 'p/AS') + card(id, 'p/KH') + (big ? card(id, 'p/back') : '')}</div>`;
    if (x.kind === 'back') return `<div class="cbx-art cbx-cards">${card(id, 'p/back')}</div>`;
    if (x.kind === 'table') { const tb = A.table(id); return tb ? `<div class="cbx-art cbx-felt" style="background-color:${tb.base};background-image:${esc(tb.url)};border-color:${tb.edge}"></div>` : ''; }
    if (x.kind === 'frame') return `<div class="cbx-art cbx-frame">${window.CUAvatar ? window.CUAvatar.portrait(E.read().avatar, id, true) : A.frame(id)}</div>`;
    if (x.kind === 'banner') return `<div class="cbx-art cbx-banner">${A.banner(id, { animate: !!big })}</div>`;
    if (x.kind === 'title') return `<div class="cbx-art cbx-title">${A.titleHtml(id)}</div>`;
    if (x.kind === 'part' && window.CUAvatar) return `<div class="cbx-art cbx-avatar">${window.CUAvatar.art({ ...E.read().avatar, accessory: x.index })}</div>`;
    return '<div class="cbx-art"></div>';
  }

  /* ------------------------------------------------------------------ the tab */
  let ctx = { toast: () => {}, render: () => {} };
  function render(root, c) {
    ctx = c || ctx;
    const s = E.read();
    const wrap = document.createElement('section');
    wrap.className = 'cbx-tab';
    wrap.innerHTML = `<div class="club-panel cbx-intro"><h2>✨ ${esc(T('Mystery boxes & card packs', 'Таинственные шкатулки и наборы карт'))}</h2><p>${esc(T('Exclusive designs you can’t buy in the shop: 136 items from 8 new collections. Every box shows its odds, and you never get an item you already own while new ones of that rarity are left.', 'Эксклюзивные дизайны, которых нет в магазине: 136 предметов из 8 новых коллекций. У каждой шкатулки указаны шансы, и вы не получите то, что у вас уже есть, пока остались новые предметы той же редкости.'))}</p></div>`;
    // 7.5.1: without internet a signed-in account opens with the draws kept on this device; 7.5.2: with no limit
    // (after the sealed draws the device rolls the box itself), so there is no count to show.
    const offline = isOffline(), signedIn = offline && B.offlineLeft && B.offlineLeft(B.boxes[0].id) !== null;
    if (offline) {
      const note = document.createElement('p');
      note.className = 'club-panel cbx-offline-note';
      note.setAttribute('role', 'status');
      note.textContent = signedIn
        ? T('No internet: you can still open boxes and packs. What you find is yours right away and is added to your account when you’re back online.', 'Нет интернета: шкатулки и наборы всё равно можно открывать. Найденное сразу ваше и попадёт в аккаунт, когда интернет вернётся.')
        : T('No internet: boxes and packs still open on this device.', 'Нет интернета: шкатулки и наборы всё равно открываются на этом устройстве.');
      wrap.append(note);
    }
    const grid = document.createElement('div');
    grid.className = 'cbx-grid';
    for (const b of B.boxes) {
      const p = B.progress(b.id, s), od = B.odds(b.id, 0), card = document.createElement('article');
      card.className = 'club-panel cbx-card cbx-box-' + b.id;
      const chips = B.rarities.filter((r) => od[r] > 0).map((r) => `<span class="cbx-odd cu-rarity-${r}"><i></i>${esc(rarityName(r))} <b>${pct(od[r])}</b></span>`).join('');
      card.innerHTML = `<div class="cbx-card-art">${boxSvg(b.id)}</div><div class="cbx-card-body"><h3>${esc(boxName(b))}</h3><p class="quiet">${esc(T(...b.text))}</p><div class="cbx-odds">${chips}</div>${b.id === 'cards' ? `<p class="cbx-note">${esc(T('3rd card: Epic or better', '3-я карта: эпическая или лучше'))}</p>` : ''}<div class="cbx-progress"><span>${esc(T('Collected', 'Собрано'))} <b>${p.have} / ${p.total}</b></span><i class="quest-track"><i style="width:${(p.have / p.total * 100).toFixed(1)}%"></i></i></div></div>`;
      const row = document.createElement('div');
      row.className = 'cbx-actions';
      const go = document.createElement('button');
      go.className = 'club-gold cbx-open';
      go.type = 'button';
      if (p.complete) { go.textContent = T('Collection complete ✓', 'Коллекция собрана ✓'); go.disabled = true; }
      else { go.innerHTML = `${esc(T('Open', 'Открыть'))} · ${money(b.price)} 🪙`; go.disabled = s.coins < b.price; if (go.disabled) go.title = T('Not enough coins', 'Недостаточно монет'); }
      go.onclick = () => start(b.id, go);
      const info = document.createElement('button');
      info.className = 'club-btn cbx-info';
      info.type = 'button';
      info.textContent = T('Odds & items', 'Шансы и предметы');
      info.onclick = () => sheet(b.id);
      row.append(go, info);
      card.querySelector('.cbx-card-body').append(row);
      if (!p.complete && s.coins < b.price) {
        const earn = document.createElement('a');
        earn.className = 'club-earn';
        earn.href = 'club.html#quests';
        earn.textContent = T('You need ' + money(b.price - s.coins) + ' more coins. Earn them with Quests →', 'Не хватает монет: ' + money(b.price - s.coins) + '. Заработайте их в заданиях →');
        card.querySelector('.cbx-card-body').append(earn);
      }
      grid.append(card);
    }
    wrap.append(grid);
    const recent = (s.boxes && Array.isArray(s.boxes.log) ? s.boxes.log : []).slice(-6).reverse();
    if (recent.length) {
      const r = document.createElement('div');
      r.className = 'club-panel cbx-recent';
      r.innerHTML = `<h3>${esc(T('Your last openings', 'Последние открытия'))}</h3>` + recent.map((e) => {
        const b = B.data.BOX[e.b];
        const parts = (Array.isArray(e.r) ? e.r : []).map((v) => {
          if (typeof v === 'string' && v[0] === '+') return `<span class="cbx-refund">+${esc(v.slice(1))} 🪙</span>`;
          const x = E.byId[v];
          return x ? `<span class="cbx-got cu-rarity-${x.rarity}"><i></i>${esc(itemName(x))}</span>` : '';
        }).join('');
        return `<div class="cbx-recent-row"><small>${esc(b ? boxName(b) : e.b)}</small><div>${parts}</div></div>`;
      }).join('');
      wrap.append(r);
    }
    const foot = document.createElement('p');
    foot.className = 'quiet cbx-foot';
    foot.textContent = T('Boxes and packs are opened with coins you earn by playing. No real-money purchases. Everything you find is yours for good.', 'Шкатулки и наборы открываются за монеты, заработанные в игре. Без реальных покупок. Всё найденное остаётся у вас навсегда.');
    wrap.append(foot);
    root.append(wrap);
  }

  /* ------------------------------------------------------------------ odds and items sheet */
  function dialog(cls, html) {
    const d = document.createElement('dialog');
    d.className = 'cbx-dialog ' + cls;
    d.innerHTML = html;
    document.body.append(d);
    d.addEventListener('close', () => d.remove());
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    d.showModal();
    return d;
  }
  function sheet(boxId) {
    const b = B.data.BOX[boxId], s = E.read(), p = B.progress(boxId, s), pulls = b.pulls.length;
    const o1 = B.odds(boxId, 0), o3 = pulls > 2 ? B.odds(boxId, pulls - 1) : null;
    const rows = B.rarities.filter((r) => p.rarity[r].total).map((r) => `<tr class="cu-rarity-${r}"><th>${badge(r)}</th><td><b>${pct(o1[r])}</b>${o3 ? `<small>${esc(T('3rd card', '3-я карта'))}: ${pct(o3[r])}</small>` : ''}</td><td>${p.rarity[r].have} / ${p.rarity[r].total}</td><td>+${B.refund[r]} 🪙</td></tr>`).join('');
    const items = B.pool(boxId), own = new Set(s.owned);
    const groups = B.rarities.slice().reverse().filter((r) => p.rarity[r].total).map((r) => `<h4>${badge(r)} <small>${p.rarity[r].have} / ${p.rarity[r].total}</small></h4><div class="cbx-items">${items.filter((x) => x.rarity === r).map((x) => `<figure class="cbx-item cu-rarity-${r}${own.has(x.id) ? ' owned' : ''}">${art(x, false)}<figcaption><b>${esc(itemName(x))}</b><small>${esc(T(...KIND[x.kind]))}${own.has(x.id) ? ' · ✓ ' + esc(T('Owned', 'В коллекции')) : ''}</small></figcaption></figure>`).join('')}</div>`).join('');
    const d = dialog('cbx-sheet', `<header><h2>${esc(boxName(b))}</h2><button type="button" class="club-btn cbx-x" aria-label="${esc(T('Close', 'Закрыть'))}">✕</button></header>
<p class="quiet">${esc(pulls > 1 ? T('Each card is rolled on its own with these chances.', 'Каждая карта выпадает отдельно с такими шансами.') : T('One item, rolled with these chances.', 'Один предмет с такими шансами.'))}</p>
<table class="cbx-table"><thead><tr><th>${esc(T('Rarity', 'Редкость'))}</th><th>${esc(T('Chance', 'Шанс'))}</th><th>${esc(T('Collected', 'Собрано'))}</th><th>${esc(T('Coins back', 'Возврат'))}</th></tr></thead><tbody>${rows}</tbody></table>
<p class="cbx-rule">🛡️ ${esc(T('No duplicates: you always get an item you don’t own yet from the rarity you roll. Only when you already own every item of that rarity do you get the coins back shown above instead.', 'Без повторов: вы всегда получаете предмет выпавшей редкости, которого у вас ещё нет. Только если у вас уже есть все предметы этой редкости, вместо него возвращаются монеты, указанные выше.'))}</p>
<p class="cbx-rule">🔒 ${esc(T('Signed in, the box is opened on the game server and saved to your account at once, so it can’t be opened twice or rolled again.', 'Если вы вошли в аккаунт, шкатулка открывается на сервере игры и сразу сохраняется в аккаунте: её нельзя открыть дважды или перевыбрать результат.'))}</p>
<p class="cbx-rule">📴 ${esc(T('Without internet you can open as many as your coins allow, with the same chances. They are added to your account when you’re back online.', 'Без интернета можно открыть столько, сколько позволяют монеты, с теми же шансами. Они попадут в аккаунт, когда интернет вернётся.'))}</p>
${groups}`);
    d.querySelector('.cbx-x').onclick = () => d.close();
  }

  /* ------------------------------------------------------------------ opening */
  let opening = false;
  async function start(boxId, btn) {
    if (opening) return;
    const b = B.data.BOX[boxId];
    if (E.read().coins < b.price) { ctx.toast(T('Not enough coins', 'Недостаточно монет')); return; }
    opening = true;
    if (btn) btn.disabled = true;
    const stage = overlay(boxId);
    let r;
    try { r = await Promise.all([B.open(boxId), stage.ready]).then((x) => x[0]); }
    catch (e) { r = { ok: false, message: e && e.message }; }
    if (!r || !r.ok) {
      stage.close();
      opening = false;
      ctx.toast((r && r.message) ? E.T(r.message) : T('Could not open the box. Try again.', 'Не удалось открыть шкатулку. Попробуйте снова.'));
      ctx.render();
      return;
    }
    // A drawing problem must never leave the stage up (it would block every later opening): the box is
    // opened and saved at this point, so close the stage and say so.
    try { await stage.reveal(r); }
    catch (e) {
      stage.close();
      ctx.toast(T('Opened! Find your new items in your collection.', 'Открыто! Новые предметы — в вашей коллекции.'));
      ctx.render();
    }
  }
  // The full-screen stage. Phases: the box drops in and shakes (while the server answers), glows in the colour of
  // the best rarity, bursts open, then the item (or the three cards of a pack) is revealed.
  function overlay(boxId) {
    const b = B.data.BOX[boxId], pack = boxId === 'cards', calm = reduced();
    const el = document.createElement('div');
    el.className = 'cbx-stage cbx-stage-' + boxId + (calm ? ' calm' : '');
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', boxName(b));
    el.innerHTML = `<div class="cbx-rays" aria-hidden="true"></div><div class="cbx-flash" aria-hidden="true"></div><div class="cbx-burst" aria-hidden="true">${Array.from({ length: 28 }, (_, i) => `<i style="--a:${(i * 360 / 28 + (i % 3) * 7).toFixed(1)}deg;--d:${(90 + (i * 37) % 80)}px;--s:${(0.6 + (i * 13) % 9 / 10).toFixed(2)};--t:${(i % 4) * 40}ms"></i>`).join('')}</div>
<div class="cbx-hero">${boxSvg(boxId)}</div><div class="cbx-reveal" aria-live="polite"></div><div class="cbx-foot-area"><p class="cbx-status">${esc(T('Opening…', 'Открываем…'))}</p><div class="cbx-stage-actions"></div></div>`;
    document.body.append(el);
    document.body.classList.add('cbx-locked');
    requestAnimationFrame(() => el.classList.add('in'));
    let skip = false, skipWait = null;
    const wait = (ms) => new Promise((res) => { if (skip || calm) return res(); const t = setTimeout(res, ms); skipWait = () => { clearTimeout(t); res(); }; });
    el.addEventListener('click', (e) => { if (!e.target.closest('button') && !e.target.closest('.cbx-flip:not(.open)')) { skip = true; if (skipWait) skipWait(); } });
    const shake = (async () => { await wait(420); el.classList.add('shaking'); await wait(1100); })();
    const close = () => { el.classList.remove('in'); el.classList.add('out'); document.body.classList.remove('cbx-locked'); setTimeout(() => el.remove(), calm ? 0 : 260); opening = false; };
    function onKey(e) { if (e.key === 'Escape' && el.classList.contains('done')) { done(); } }
    document.addEventListener('keydown', onKey);
    function done() { document.removeEventListener('keydown', onKey); close(); ctx.render(); }

    async function reveal(r) {
      const order = ['common', 'rare', 'epic', 'legendary', 'mythic'];
      const best = r.results.reduce((m, x) => (order.indexOf(x.rarity) > order.indexOf(m) ? x.rarity : m), 'common');
      el.style.setProperty('--glow', RCOL[best]);
      el.classList.add('glow', 'glow-' + best);
      await shake;
      await wait(best === 'mythic' || best === 'legendary' ? 650 : 350);
      el.classList.remove('shaking');
      el.classList.add('burst');
      try { if (!calm && navigator.vibrate) navigator.vibrate(best === 'mythic' || best === 'legendary' ? [30, 60, 90] : 35); } catch (_) {}
      await wait(380);
      el.querySelector('.cbx-status').textContent = '';
      const box = el.querySelector('.cbx-reveal');
      const cardHtml = (x, i) => {
        const it = x.id ? E.byId[x.id] : null;
        const face = it
          ? `${art(it, true)}<div class="cbx-meta">${badge(x.rarity)}<b>${esc(itemName(it))}</b><small>${esc(T(...KIND[it.kind]))}</small><span class="cbx-new">${esc(T('New!', 'Новое!'))}</span></div>`
          : `<div class="cbx-art cbx-coins">🪙</div><div class="cbx-meta">${badge(x.rarity)}<b>+${money(x.refund)} ${esc(T('coins', 'монет'))}</b><small>${esc(T('You already own every item of this rarity', 'У вас уже есть все предметы этой редкости'))}</small></div>`;
        return `<div class="cbx-flip cu-rarity-${x.rarity}" style="--i:${i}" data-i="${i}"><div class="cbx-flip-in"><div class="cbx-face cbx-back">${pack ? '<span>♠</span>' : ''}</div><div class="cbx-face cbx-front">${face}</div></div></div>`;
      };
      box.innerHTML = `<div class="cbx-cards-row${pack ? ' pack' : ''}">${r.results.map(cardHtml).join('')}</div>`;
      const flips = [...box.querySelectorAll('.cbx-flip')];
      const flip = (f) => { if (f && !f.classList.contains('open')) f.classList.add('open'); };
      flips.forEach((f) => f.addEventListener('click', () => flip(f)));
      requestAnimationFrame(() => box.classList.add('dealt'));
      if (pack) { for (const f of flips) { await wait(calm ? 0 : 520); flip(f); } }
      else { await wait(120); flip(flips[0]); }
      await wait(450);
      el.classList.add('done');
      const coinsBack = r.refund ? ` · +${money(r.refund)} 🪙 ${T('back', 'возврат')}` : '';
      el.querySelector('.cbx-status').textContent = (r.results.filter((x) => x.id).length ? T('Added to your collection', 'Добавлено в коллекцию') : '') + coinsBack
        + (r.offline ? ' · ' + T('Saved on this device until you’re back online', 'Сохранено на устройстве до подключения к интернету') : '');
      // Actions: equip (one item), open another, done.
      const acts = el.querySelector('.cbx-stage-actions');
      const btn = (label, cls, fn) => { const x = document.createElement('button'); x.type = 'button'; x.className = cls; x.innerHTML = label; x.onclick = fn; acts.append(x); return x; };
      const got = r.results.filter((x) => x.id);
      if (got.length === 1) {
        const eqb = btn(esc(B.equipped(got[0].id) ? T('Equipped ✓', 'Выбрано ✓') : T('Equip', 'Выбрать')), 'club-btn', () => { if (B.equip(got[0].id)) { eqb.textContent = T('Equipped ✓', 'Выбрано ✓'); eqb.disabled = true; } });
        eqb.disabled = B.equipped(got[0].id);
      } else if (got.length > 1) {
        flips.forEach((f, i) => {
          const x = r.results[i];
          if (!x.id) return;
          const eq = document.createElement('button');
          eq.type = 'button'; eq.className = 'club-btn cbx-eq';
          eq.textContent = B.equipped(x.id) ? T('Equipped ✓', 'Выбрано ✓') : T('Equip', 'Выбрать');
          eq.disabled = B.equipped(x.id);
          eq.onclick = (e) => { e.stopPropagation(); if (B.equip(x.id)) { for (const o of el.querySelectorAll('.cbx-eq')) if (o !== eq && E.byId[r.results[+o.closest('.cbx-flip').dataset.i].id]?.kind === E.byId[x.id].kind) { o.disabled = false; o.textContent = T('Equip', 'Выбрать'); } eq.textContent = T('Equipped ✓', 'Выбрано ✓'); eq.disabled = true; } };
          f.append(eq);
        });
      }
      const s = E.read(), p = B.progress(boxId, s);
      if (!p.complete && s.coins >= b.price) btn(`${esc(T('Open another', 'Открыть ещё'))} · ${money(b.price)} 🪙`, 'club-gold', () => { done(); setTimeout(() => start(boxId), calm ? 0 : 280); });
      const fin = btn(esc(T('Done', 'Готово')), 'club-btn', done);
      fin.focus({ preventScroll: true });
    }
    return { ready: calm ? Promise.resolve() : new Promise((res) => setTimeout(res, 700)), reveal, close };
  }

  // The offline note and counts follow the connection while the tab is open.
  const refresh = () => { if (!opening && document.querySelector('.cbx-tab')) ctx.render(); };
  window.addEventListener('online', refresh);
  window.addEventListener('offline', refresh);
  window.CUBoxesUI = { render, sheet, open: start, art, boxSvg };
})();

// Card Universe 7.0 — season pass page (pass.html).
// Everything shown here comes from CUPass.info() (pass-core.js); claims go through CUPass.claim(), which commits
// to the cloud save first when the player is signed in. No network calls of its own except one optional
// server-clock read for the countdown.
(() => {
  'use strict';
  const E = window.CUEconomy, P = window.CUPass, A = window.CUPassArt, C = window.CUCosmetics;
  const $ = (id) => document.getElementById(id);
  if (!E || !P || !A) return;
  // English is the key; Russian comes inline where given, every other language (and Russian otherwise) from the packs.
  const T = (en, ru) => (window.CardLocales && CardLocales.get && CardLocales.get() === 'ru' && ru ? ru : window.CardLocales ? CardLocales.t(en) : en);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fmt = (n) => Number(n || 0).toLocaleString();
  const lang = () => (window.CardLocales && CardLocales.get ? CardLocales.get() : 'en') || 'en';
  const reduced = () => document.documentElement.dataset.cardMotion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;

  // 7.3: rarity labels, shapes and tile effects come from rarity.js (window.CURarity).
  const R = window.CURarity;
  const RARITY = { common: ['Common', 'Обычный'], rare: ['Rare', 'Редкий'], epic: ['Epic', 'Эпический'], legendary: ['Legendary', 'Легендарный'], mythic: ['Mythic', 'Мифический'] };
  const KIND = { deck: ['Card design', 'Дизайн карт'], back: ['Card back', 'Рубашка'], table: ['Table', 'Стол'], frame: ['Avatar frame', 'Рамка аватара'],
    banner: ['Profile banner', 'Баннер профиля'], title: ['Profile title', 'Титул профиля'], part: ['Avatar accessory', 'Аксессуар аватара'] };
  const CH_ICON = { win: '🏆', play: '🃏', days: '📅', games: '🎲', puzzle: '🧩', hard: '🧠', quest: '✅', weekly: '🗓️', login: '🎁' };
  const kindOf = (x) => x.id.slice(0, x.id.indexOf(':'));
  const keyOf = (x) => x.id.slice(x.id.indexOf(':') + 1);
  const itemName = (x) => T(x.name, x.ru || x.name);
  const rarityBadge = (r) => (R ? R.badge(r) : `<span class="cu-rarity-badge cu-rarity-${esc(r)}">${esc(T(...(RARITY[r] || RARITY.common)))}</span>`);
  const tile = (x) => (R ? R.cardClass(x) : 'cu-rarity-' + esc(x.rarity));
  const sparkle = (x) => (R ? R.fx(x) : '');

  let view = null, busy = false, toastTimer = 0, firstPaint = true, lastSeason = 0;

  function toast(text) {
    $('toast').textContent = text;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ($('toast').textContent = ''), 3200);
  }
  function dateText(t) {
    try { return new Date(t).toLocaleDateString(lang(), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); } catch (_) { return new Date(t).toISOString().slice(0, 10); }
  }
  function left(ms) {
    const min = Math.max(0, Math.floor(ms / 60000));
    return (min >= 1440 ? Math.floor(min / 1440) + 'd ' : '') + Math.floor((min % 1440) / 60) + 'h ' + (min % 60) + 'm';
  }

  /* ------------------------------------------------------------ ownership and equipping */
  function isEquipped(s, x) {
    const k = kindOf(x);
    if (k === 'part') return s.avatar && s.avatar.accessory === x.index;
    return s.equip && s.equip[k] === keyOf(x);
  }
  function equipItem(x) {
    const k = kindOf(x), s = E.read();
    if (!E.owns(s, x.id)) return false;
    if (k === 'part') return E.saveAvatar({ ...s.avatar, accessory: x.index });
    return E.equip(k, keyOf(x));
  }
  function unequipItem(x) {
    const k = kindOf(x);
    if (k === 'part') return E.saveAvatar({ ...E.read().avatar, accessory: 0 });
    if (k === 'frame') return E.equip('frame', '0');
    return E.equip(k, 'original');
  }

  /* ------------------------------------------------------------ hero */
  function hero(v) {
    const th = v.theme, name = T(...th.name), pct = v.level >= v.max ? 100 : Math.max(0, Math.min(100, ((v.xp - v.floor) / (v.next - v.floor)) * 100));
    const kicker = T('Season') + ' ' + v.season + ' · ' + T('Free pass');
    const xpLine = v.level >= v.max
      ? `<span>${fmt(v.xp)} XP</span><span>${esc(T('Season pass complete!'))}</span>`
      : `<span><b>${fmt(v.xp - v.floor)}</b> / ${fmt(v.next - v.floor)} XP</span><span>${esc(T('Next: level'))} ${v.level + 1}</span>`;
    const claimAll = v.claimable.length
      ? `<button class="club-gold pass-claim-all" id="claimAll" type="button">✦ ${esc(T('Claim all rewards'))} (${v.claimable.length})</button>` : '';
    return `<section class="pass-hero" aria-label="${esc(name)}">
      <div class="pass-hero-art" aria-hidden="true">${A.hero(v.season, { animate: true })}</div>
      <div class="pass-hero-body">
        <div class="pass-kicker">${esc(kicker)}</div>
        <h2>${esc(name)}</h2>
        <p class="pass-tagline">${esc(T(...th.tag))}</p>
        <div class="pass-countdown" id="countdown" role="timer"></div>
      </div>
      <div class="pass-progress"${v.preseason ? ' hidden' : ''}>
        <div class="pass-medal" aria-label="${esc(T('Level'))} ${v.level}"><small>${esc(T('Level'))}</small><b>${v.level}</b><i>/ ${v.max}</i></div>
        <div class="pass-xp">
          <div class="pass-xpbar" role="progressbar" aria-label="${esc(T('Season XP'))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}"><i style="width:${pct.toFixed(1)}%"></i></div>
          <div class="pass-xpline">${xpLine}</div>
          ${claimAll}
        </div>
      </div>
    </section>`;
  }
  function countdown() {
    const el = $('countdown');
    if (!el || !view) return;
    const t = P.now();
    if (view.preseason) el.innerHTML = `<span>${esc(T('Starts in'))}</span> <b>${esc(left(view.start - t))}</b> <small>${esc(dateText(view.start))}</small>`;
    else el.innerHTML = `<span>${esc(T('Ends in'))}</span> <b>${esc(left(view.end - t))}</b> <small>${esc(dateText(view.end - 1))}</small>`;
    // Crossing a boundary (season start, season end) redraws the whole page with the new season.
    if ((view.preseason && t >= view.start) || (!view.preseason && t >= view.end)) render();
  }

  /* ------------------------------------------------------------ reward track */
  function rewardButton(x, L, s, small = true) {
    const owned = E.owns(s, x.id), eq = owned && isEquipped(s, x);
    return `<button class="pass-reward ${tile(x)}${small ? '' : ' big'}" type="button" data-item="${esc(x.id)}" data-level="${L}" aria-label="${esc(itemName(x))} · ${esc(T(...KIND[kindOf(x)]))}">
      ${A.preview(x, { animate: false })}
      <span class="pass-reward-name">${esc(itemName(x))}</span>
      <span class="pass-reward-meta">${rarityBadge(x.rarity)}${eq ? `<span class="pass-eq">✓ ${esc(T('Equipped'))}</span>` : ''}</span>${sparkle(x)}
    </button>`;
  }
  function coinBlock(coins, milestone) {
    return `<div class="pass-coins${milestone ? ' big' : ''}">${C ? C.icon(0) : '🪙'}<b>+${fmt(coins)}</b></div>`;
  }
  function node(v, s, r) {
    const L = r.level, claimed = v.claimed.includes(L), ready = v.claimable.includes(L), reached = v.level >= L;
    const state = claimed ? 'claimed' : ready ? 'ready' : 'locked';
    let action;
    if (claimed) action = `<span class="pass-state done">✓ ${esc(T('Claimed'))}</span>`;
    else if (ready) action = `<button class="club-gold pass-claim" type="button" data-claim="${L}">${esc(T('Claim'))}</button>`;
    else if (v.preseason) action = `<span class="pass-state">🔒 ${esc(T('Season not started'))}</span>`;
    else action = `<span class="pass-state">🔒 ${fmt(P.need(L) - v.xp)} XP</span>`;
    const items = r.items.map((x) => rewardButton(x, L, s)).join('');
    return `<li class="pass-node ${state}${r.milestone ? ' milestone' : ''}${r.items.length > 1 ? ' multi' : ''}${reached ? ' reached' : ''}${L < v.level ? ' passed' : ''}${L === v.level + 1 ? ' next' : ''}" data-level="${L}">
      <div class="pass-node-lv"><span>${L}</span></div>
      <div class="pass-node-body">${items}${r.coins ? coinBlock(r.coins, r.milestone) : ''}</div>
      <div class="pass-node-action">${action}</div>
    </li>`;
  }
  function track(v, s) {
    const nodes = v.rewards.slice(1).map((r) => node(v, s, r)).join('');
    const part = v.level >= v.max ? 0 : Math.max(0, Math.min(1, (v.xp - v.floor) / (v.next - v.floor)));
    return `<section class="club-panel pass-track-panel">
      <div class="club-row"><h2>🎖️ ${esc(T('Reward track'))}</h2><div class="pass-track-nav"><button class="club-btn" type="button" id="trackPrev" aria-label="${esc(T('Scroll back'))}">‹</button><button class="club-btn" type="button" id="trackNow">${esc(T('My level'))}</button><button class="club-btn" type="button" id="trackNext" aria-label="${esc(T('Scroll forward'))}">›</button></div></div>
      <p class="quiet">${esc(T('50 levels of free rewards. Everything you claim stays in your collection forever.'))}</p>
      <ol class="pass-track" id="track" tabindex="0" aria-label="${esc(T('Reward track'))}" style="--part:${part.toFixed(3)}">${nodes}</ol>
    </section>`;
  }

  /* ------------------------------------------------------------ challenges, milestones, XP guide, log, history */
  function challenges(v) {
    const rows = v.challenges.map((c) => {
      const pct = (c.value / c.target) * 100, text = P.challengeText(c) + (c.game ? ' · ' + P.gameName(c.game) : '');
      const link = c.done ? '' : ['win', 'play', 'days', 'games'].includes(c.kind) ? `<a class="club-btn quest-play-link" href="${c.game ? esc(gameHref(c.game)) : 'library.html'}">▶ ${esc(T('Play'))}</a>` : ['quest', 'weekly'].includes(c.kind) ? `<a class="club-btn quest-play-link" href="club.html#quests">${esc(T('Quests'))} →</a>` : '';
      return `<div class="quest-row pass-challenge${c.done ? ' done' : ''}"><span class="pass-ch-icon" aria-hidden="true">${c.done ? '✓' : CH_ICON[c.kind] || '★'}</span><div><strong>${esc(text)}</strong><div class="quest-track"><i style="width:${pct.toFixed(1)}%"></i></div><small class="quiet">${fmt(c.value)} / ${fmt(c.target)}</small></div><div class="quest-reward"><span>+${fmt(c.xp)} XP</span>${c.done ? `<span class="pass-state done">✓ ${esc(T('Done'))}</span>` : link}</div></div>`;
    }).join('');
    const done = v.challenges.filter((c) => c.done).length;
    return `<section class="club-panel pass-challenges"><div class="club-row"><h2>🎯 ${esc(T('Season challenges'))}</h2><small class="quiet">${done} / ${v.challenges.length}</small></div><p class="quiet">${esc(T('Long goals that last the whole season. Each one pays bonus XP once, automatically.'))}</p>${rows}</section>`;
  }
  function gameHref(g) {
    const d = E.questDestination ? E.questDestination(E.read(), { game: g, metric: 'matches' }, 'day') : null;
    return d && d.href ? d.href : 'library.html';
  }
  function milestones(v, s) {
    const cards = [10, 20, 30, 40, 50].map((L) => {
      const r = v.rewards[L], claimed = v.claimed.includes(L), ready = v.claimable.includes(L);
      const status = claimed ? `<span class="pass-state done">✓ ${esc(T('Claimed'))}</span>` : ready ? `<button class="club-gold pass-claim" type="button" data-claim="${L}">${esc(T('Claim'))}</button>` : `<span class="pass-state">${v.preseason ? '🔒' : fmt(Math.max(0, P.need(L) - v.xp)) + ' XP'}</span>`;
      return `<article class="pass-milestone${claimed ? ' claimed' : ready ? ' ready' : ''}"><div class="pass-milestone-lv"><small>${esc(T('Level'))}</small><b>${L}</b></div><div class="pass-milestone-items">${r.items.map((x) => rewardButton(x, L, s, false)).join('')}${coinBlock(r.coins, true)}</div>${status}</article>`;
    }).join('');
    return `<section class="club-panel pass-milestones"><h2>👑 ${esc(T('Milestones'))}</h2><p class="quiet">${esc(T('Every 10 levels: a big coin bonus and the season’s rarest rewards.'))}</p><div class="pass-milestone-grid">${cards}</div></section>`;
  }
  function guide(v) {
    const X = P.XP, m = v.day ? v.day.m : 0;
    const rows = [
      ['🃏', T('Finish a match'), '+' + X.finish + ' XP'],
      ['🏆', T('Win a match'), '+' + X.win + ' XP ' + T('extra')],
      ['🎁', T('Collect the daily reward'), '+' + X.login + ' XP'],
      ['✅', T('Claim a daily quest'), '+' + X.questDay + ' XP'],
      ['🗓️', T('Claim a weekly quest'), '+' + X.questWeek + ' XP'],
      ['🧩', T('Solve the daily puzzle'), '+' + X.puzzle.beginner + '–' + X.puzzle.expert + ' XP'],
      ['🎯', T('Complete a season challenge'), '+350–600 XP'],
    ].map(([i, a, b]) => `<li><span aria-hidden="true">${i}</span><span>${esc(a)}</span><b>${esc(b)}</b></li>`).join('');
    const pct = Math.min(100, (m / X.hard) * 100);
    return `<section class="club-panel pass-guide"><h2>⚡ ${esc(T('How to earn XP'))}</h2><ul class="pass-xp-list">${rows}</ul>
      <div class="pass-today"><div class="club-row"><span>${esc(T('Match XP today'))}</span><b>${fmt(m)} / ${fmt(X.hard)}</b></div><div class="quest-track"><i style="width:${pct.toFixed(1)}%"></i></div></div>
      <p class="quiet">${esc(T('Matches give full XP up to 300 XP a day, then a quarter, up to 450 XP a day. Quests, puzzles, the daily reward and challenges are not limited.'))} ${esc(T('War gives 30% and Blackjack 50% of the match XP.'))} ${esc(T('Poker and the Arena keep their own rewards.'))}</p>
      <p class="quiet">${esc(T('About 20 minutes of play a day reaches level 50 in six to seven weeks. The whole pass is free.'))}</p></section>`;
  }
  function logLine(e) {
    const what = e.k === 'match' ? (e.g ? P.gameName(e.g) : T('Match')) + (e.w ? ' · 🏆' : '') : e.k === 'quest' ? (e.g === 'week' ? T('Weekly quest') : T('Daily quest'))
      : e.k === 'login' ? T('Daily reward') : e.k === 'puzzle' ? T('Daily puzzle') : e.k;
    const ago = Math.max(0, Math.round((P.now() - e.t) / 60000)), when = ago < 60 ? ago + 'm' : ago < 1440 ? Math.round(ago / 60) + 'h' : Math.round(ago / 1440) + 'd';
    return `<li><span>${esc(what)}</span><small class="quiet">${esc(when)}</small><b>+${fmt(e.x)} XP</b></li>`;
  }
  function recent(v) {
    if (!v.log.length) return '';
    return `<section class="club-panel pass-log"><h2>🕘 ${esc(T('Recent XP'))}</h2><ul>${v.log.map(logLine).join('')}</ul></section>`;
  }
  function history(v) {
    const rows = v.past.map((p) => {
      const name = T(...p.theme.name), claim = p.claimable.length
        ? `<button class="club-gold" type="button" data-past="${p.season}">${esc(T('Claim'))} (${p.claimable.length})</button><small class="quiet">${esc(T('Until'))} ${esc(dateText(p.until - 1))}</small>` : '';
      return `<article class="pass-past"><div class="pass-past-art" aria-hidden="true">${A.banner('s' + p.season + '-2', { animate: false })}</div><div class="pass-past-body"><strong>${esc(T('Season'))} ${p.season} · ${esc(name)}</strong><small class="quiet">${esc(T('Level'))} ${p.level} / ${v.max} · ${esc(T('Rewards claimed'))}: ${p.claimed.length} · ${esc(T('Challenges'))}: ${p.done.length} / ${p.theme.ch.length}</small><small class="quiet">${esc(T('Ended'))} ${esc(dateText(P.endOf(p.season) - 1))}</small></div><div class="pass-past-action">${claim}</div></article>`;
    }).join('');
    const nextN = v.season + 1, nextT = P.theme(nextN);
    const upcoming = `<article class="pass-past upcoming"><div class="pass-past-art" aria-hidden="true">${A.hero(nextN, { animate: false })}</div><div class="pass-past-body"><strong>${esc(T('Next season'))} · ${esc(T(...nextT.name))}</strong><small class="quiet">${esc(T('Starts'))} ${esc(dateText(P.startOf(nextN)))}</small></div></article>`;
    return `<section class="club-panel pass-history"><h2>📜 ${esc(T('Season history'))}</h2><p class="quiet">${esc(T('Rewards from earlier seasons stay yours. Unclaimed rewards can still be claimed for 7 days after a season ends.'))}</p>${rows || `<p class="quiet">${esc(T('This is your first season. Your results will be kept here.'))}</p>`}${upcoming}</section>`;
  }

  /* ------------------------------------------------------------ dialogs */
  function detail(id) {
    const x = E.byId[id];
    if (!x || !view) return;
    const s = E.read(), owned = E.owns(s, x.id), eq = owned && isEquipped(s, x), L = x.level, n = x.season;
    $('detailTitle').textContent = itemName(x);
    $('detailArt').innerHTML = `<div class="pass-detail-art ${tile(x)}">${A.preview(x, { animate: true })}${sparkle(x)}</div>`;
    const where = T('Season') + ' ' + n + ' · ' + T(...P.theme(n).name) + ' · ' + T('Level') + ' ' + L;
    $('detailText').innerHTML = `<span class="pass-detail-meta">${rarityBadge(x.rarity)} <span>${esc(T(...KIND[kindOf(x)]))}</span></span><span class="quiet">${esc(where)}</span>${owned ? `<span>✓ ${esc(T('In your collection'))}</span>` : ''}`;
    const btn = $('detailAction'), ready = n === view.season && view.claimable.includes(L);
    btn.hidden = false; btn.disabled = false;
    if (!owned && ready) { btn.textContent = T('Claim'); btn.onclick = () => { $('detail').close(); claim({ level: L }); }; }
    else if (owned && !eq) { btn.textContent = T('Equip'); btn.onclick = () => { if (equipItem(x)) toast('✓ ' + T('Equipped')); detail(id); }; }
    else if (owned && eq) { btn.textContent = T('Unequip'); btn.onclick = () => { if (unequipItem(x)) toast(T('Removed')); detail(id); }; }
    else btn.hidden = true;
    $('detailClose').textContent = T('Close');
    $('detailClose').onclick = () => $('detail').close();
    if (!$('detail').open) $('detail').showModal();
  }
  function celebrate(level, season) {
    const r = P.rewards(season)[level];
    if (!r) return;
    if (R) R.ack(r.items.map((x) => x.id));
    const d = $('celebrate');
    $('celebrateKicker').textContent = T('Milestone reached');
    $('celebrateTitle').textContent = T('Level') + ' ' + level + '!';
    $('celebrateArt').innerHTML = `<div class="pass-celebrate-items">${r.items.map((x) => `<div class="pass-celebrate-item ${tile(x)}">${A.preview(x, { animate: true })}<strong>${esc(itemName(x))}</strong>${rarityBadge(x.rarity)}${sparkle(x)}</div>`).join('')}${coinBlock(r.coins, true)}</div>`;
    $('celebrateText').textContent = level >= P.MAX ? T('You completed the season pass. Legendary!') : T('Your rewards are in your collection. Equip them from Inventory or from here.');
    $('celebrateClose').textContent = T('Awesome!');
    $('celebrateClose').onclick = () => d.close();
    d.classList.toggle('still', reduced());
    const confetti = d.querySelector('.pass-confetti');
    confetti.innerHTML = reduced() ? '' : Array.from({ length: 36 }, (_, i) => `<i style="--x:${(i * 37) % 100}%;--d:${(i % 9) * 0.12}s;--h:${(i * 47) % 360}deg;--r:${(i * 61) % 360}deg"></i>`).join('');
    if (!d.open) d.showModal();
  }

  /* ------------------------------------------------------------ claims */
  async function claim(opts, season) {
    if (busy || !view) return;
    const n = season || view.season, before = new Set(n === view.season ? view.claimed : (view.past.find((p) => p.season === n) || { claimed: [] }).claimed);
    busy = true;
    document.body.classList.add('pass-busy');
    toast(T('Saving reward…'));
    const r = await P.claim({ type: 'pass', season: n, ...opts });
    busy = false;
    document.body.classList.remove('pass-busy');
    if (!r || !r.ok) { toast((r && r.message) || T('Reward not available. Try again.')); render(); return; }
    const got = opts.all ? P.info().claimed.concat((P.info().past.find((p) => p.season === n) || { claimed: [] }).claimed).filter((L) => !before.has(L)) : [opts.level];
    const items = [...new Set(got)].flatMap((L) => P.rewards(n)[L] ? P.rewards(n)[L].items : []);
    toast('✓ +' + fmt(r.reward || 0) + ' 🪙' + (items.length ? ' · ' + items.length + ' ' + T('new items') : '') + ' · ' + (r.cloud ? T('Cloud saved') : T('Saved')));
    render();
    const ms = [...new Set(got)].filter((L) => P.rewards(n)[L] && P.rewards(n)[L].milestone).sort((a, b) => b - a)[0];
    if (ms) celebrate(ms, n);
  }

  /* ------------------------------------------------------------ page */
  function markSeen(v) {
    try { localStorage.setItem('cu-pass-seen', JSON.stringify({ s: v.season, l: v.level, d: v.challenges.filter((c) => c.done).length })); } catch (_) {}
  }
  function render() {
    let v;
    try { v = P.info(); } catch (e) { console.error(e); return; }
    view = v;
    const s = E.read(), root = $('content'), oldTrack = $('track'), scroll = oldTrack ? oldTrack.scrollLeft : null;
    const c = v.theme.c;
    // The season's palette drives the page accents (dialogs live outside <main>, so it goes on <body>).
    for (const [k, val] of Object.entries({ bg: c.bg, bg2: c.bg2, main: c.main, soft: c.soft, acc: c.acc, hot: c.hot })) document.body.style.setProperty('--p-' + k, val);
    $('title').textContent = T('Season pass');
    $('wallet').innerHTML = (C ? C.icon(0) : '🪙') + fmt(s.coins);
    const pre = v.preseason ? `<div class="club-panel pass-pre"><strong>✨ ${esc(T('The first season starts soon'))}</strong><p class="quiet">${esc(T('Season XP starts counting when the season begins. Here is a preview of every free reward.'))}</p></div>` : '';
    root.innerHTML = hero(v) + pre + track(v, s) + milestones(v, s) + challenges(v) + guide(v) + recent(v) + history(v);
    countdown();
    const tr = $('track');
    const focusLevel = () => {
      const target = tr.querySelector('.pass-node.ready') || tr.querySelector('.pass-node.next') || tr.querySelector(`.pass-node[data-level="${Math.max(1, v.level)}"]`);
      if (target) tr.scrollLeft = Math.max(0, target.offsetLeft - Math.min(24, tr.clientWidth / 10));
    };
    if (scroll === null || firstPaint || lastSeason !== v.season) focusLevel(); else tr.scrollLeft = scroll;
    firstPaint = false; lastSeason = v.season;
    $('trackPrev').onclick = () => tr.scrollBy({ left: -tr.clientWidth * 0.8, behavior: reduced() ? 'auto' : 'smooth' });
    $('trackNext').onclick = () => tr.scrollBy({ left: tr.clientWidth * 0.8, behavior: reduced() ? 'auto' : 'smooth' });
    $('trackNow').onclick = focusLevel;
    if ($('claimAll')) $('claimAll').onclick = () => claim({ all: true });
    root.querySelectorAll('[data-claim]').forEach((b) => (b.onclick = () => claim({ level: +b.dataset.claim })));
    root.querySelectorAll('[data-past]').forEach((b) => (b.onclick = () => claim({ all: true }, +b.dataset.past)));
    root.querySelectorAll('[data-item]').forEach((b) => (b.onclick = () => detail(b.dataset.item)));
    $('note').textContent = (navigator.onLine === false ? T('Offline: your progress is saved on this device and syncs when you are back online.') + ' ' : '')
      + T('Season XP and rewards save on this device and sync to your account through AutoSave. Seasons change at 00:00 UTC.');
    if (!v.preseason) markSeen(v);
  }

  // Optional server-corrected clock for the countdown and season boundaries (no extra request: it reuses the
  // clock offset the account connection already measured, if the player is signed in).
  async function serverClock() {
    try {
      const c = await window.CUCloud?.connection;
      const api = c && c.api;
      if (api && typeof api.now === 'function' && Number.isFinite(api.now())) { P.setClock(() => api.now()); render(); }
    } catch (_) {}
  }

  let pending = false;
  const later = () => { if (pending) return; pending = true; queueMicrotask(() => { pending = false; if (!busy) render(); }); };
  window.addEventListener('cu-economy-change', later);
  window.addEventListener('cu-cloud-applied', () => { if ($('detail').open) $('detail').close(); later(); });
  window.addEventListener('app-language', later);
  window.addEventListener('online', later);
  window.addEventListener('offline', later);
  window.addEventListener('storage', (e) => { if (e.key === E.KEY) later(); });
  window.addEventListener('pageshow', (e) => { if (e.persisted) later(); });
  setInterval(countdown, 30000);
  render();
  serverClock();
})();

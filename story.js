/* Card Universe 7.9 — the World Tour page (story.html): Coach Max's story campaign. Data, claims and the game-page
   results live in story-core.js (window.CUStory); this file draws the route, the chapter, the passport and the
   story scenes, and links to the game pages. Everything here works without internet. */
(() => {
  'use strict';
  const S = window.CUStory, E = window.CUEconomy, C = window.CUCareer, app = document.getElementById('stApp');
  if (!app) return;
  const T = (en) => (window.CardLocales && window.CardLocales.t ? window.CardLocales.t(en) : en);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const lang = () => (window.CardLocales && window.CardLocales.get && window.CardLocales.get()) || undefined;
  const fmt = (n) => Number(n || 0).toLocaleString(lang());
  if (!S || !E) { app.innerHTML = '<h1>' + esc(T('Coach Max\'s World Tour')) + '</h1><p>' + esc(T('Something went wrong. Reload the page.')) + '</p>'; return; }
  const reduced = () => document.documentElement.dataset.cardMotion === 'reduced' || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

  const maxImg = (size = 56) => `<img class="st-max" src="./coach-max.png" alt="" width="${size}" height="${size}">`;
  const coins = (n) => `<span class="st-coins">+${fmt(n)} <span aria-hidden="true">🪙</span><span class="cu-sr"> ${esc(T('coins'))}</span></span>`;
  function dateText(t) {
    try { return new Date(t).toLocaleDateString(lang(), { weekday: 'short', day: 'numeric', month: 'short' }); } catch (_) { return new Date(t).toDateString(); }
  }
  // "Opens in 3 days", "Opens tomorrow", "Opens today" (midnight has not come yet only on the day before).
  function opensText(n) {
    const days = Math.ceil((S.opensAt(n) - Date.now()) / 86400000);
    if (days <= 0) return T('Opens today');
    if (days === 1) return T('Opens tomorrow');
    return T('Opens in {0} days').replace('{0}', days);
  }
  function art(st) {
    const H = window.CUPlayHub, g = H && H.game ? H.game(st.game) : null;
    return `<span class="st-art" style="--acc:${esc((g && g.accent) || '#30465a')}" aria-hidden="true">${esc((g && g.art) || '🃏')}</span>`;
  }
  function rewardArt(id) {
    const x = E.byId[id], P = window.CUPassArt, R = window.CURarity;
    if (!x) return '';
    let a = '';
    try { a = P && P.preview ? P.preview(x) : ''; } catch (_) {}
    let b = '';
    try { b = R && R.badge ? R.badge(x, { short: true }) : ''; } catch (_) {}
    const kind = { deck: 'Card design', back: 'Card back', table: 'Table', frame: 'Profile frame', banner: 'Banner', title: 'Title' }[x.kind] || '';
    return `<figure class="st-reward">${a}<figcaption>${b}<strong>${esc(T(x.name))}</strong><small>${esc(T(kind))}</small></figcaption></figure>`;
  }

  /* ---------------------------------------------------------------- pieces */
  function hero(c, sum) {
    const pct = Math.round((sum.stamps / sum.total) * 100), cur = sum.current ? S.byN(sum.current) : null;
    let cont;
    if (cur) cont = `<a class="st-continue" href="#ch-${cur.n}" data-go="${cur.n}"><span>${esc(T('Chapter {0}').replace('{0}', cur.n))} · ${esc(S.cityName(cur))} ${esc(cur.flag)}</span><strong>${esc(sum.step === 'lesson' ? T('Max\'s lesson') : T('Duel') + ': ' + cur.rival.name)}</strong><b aria-hidden="true">▶</b></a>`;
    else if (sum.done) cont = `<p class="st-complete">🏆 ${esc(T('World Tour complete! You are the Legend of the Grand Table.'))}</p>`;
    else if (sum.nextRelease) cont = `<p class="st-wait">⏳ ${esc(T('Chapter {0}').replace('{0}', sum.nextRelease))} · ${esc(S.cityName(S.byN(sum.nextRelease)))} ${esc(S.byN(sum.nextRelease).flag)}: ${esc(opensText(sum.nextRelease))} (${esc(dateText(sum.nextAt))})</p>`;
    else cont = '';
    return `<header class="st-hero"><div class="st-hero-max">${maxImg(84)}<span class="st-globe" aria-hidden="true">🌍</span></div><div class="st-hero-text"><small class="st-kicker">${esc(T('Story'))}</small><h1>${esc(T('Coach Max\'s World Tour'))}</h1><p>${esc(T('Travel round the world with Max to the Grand Table. Every Monday a new city opens with a new rival: learn Max\'s lesson, win the duel and get a passport stamp.'))}</p></div>
      <div class="st-progress"><span class="st-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="${esc(T('Story progress'))}"><i style="width:${pct}%"></i></span>
      <span class="st-stats"><span>🛂 ${esc(T('{0} of {1} stamps').replace('{0}', sum.stamps).replace('{1}', sum.total))}</span>${sum.gold ? `<span>🥇 ${esc(T('Gold stamps: {0}').replace('{0}', sum.gold))}</span>` : ''}<span>📅 ${esc(T('New chapter every Monday'))}</span></span></div>
      ${cont}</header>`;
  }
  // The route: twelve cities in a row, the current one lit, the ones to come with their opening day.
  function route(c, sum, sel) {
    const pins = S.CHAPTERS.map((ch) => {
      const won = c.won[ch.n], isOpen = S.open(c, ch.n), rel = S.released(ch.n);
      const state = won ? (won[1] ? 'won gold' : 'won') : isOpen ? 'open' : rel ? 'waiting' : 'locked';
      const sub = esc(won ? '✓' : isOpen ? T('Now') : rel ? '🔒' : dateText(S.opensAt(ch.n)));
      return `<li class="st-pin ${state}${sel === ch.n ? ' sel' : ''}"><button type="button" data-pick="${ch.n}" aria-label="${esc(T('Chapter {0}').replace('{0}', ch.n) + ': ' + S.cityName(ch))}"${sel === ch.n ? ' aria-current="true"' : ''}><span class="st-flag" aria-hidden="true">${esc(ch.flag)}</span><b>${esc(S.cityName(ch))}</b><small>${sub}</small></button></li>`;
    }).join('');
    return `<section class="st-route" aria-label="${esc(T('The route'))}"><ol>${pins}</ol></section>`;
  }
  // One dot per round: won, lost, or still to play.
  const dots = (ch, d) => `<span class="st-dots" aria-hidden="true">${ch.rounds.map((_, i) => `<i class="${d.r[i] || ''}"></i>`).join('')}</span>`;
  function stepState(done, open) {
    return done ? 'done' : open ? 'open' : 'locked';
  }
  function chapter(c, n) {
    const ch = S.byN(n), won = c.won[n], isOpen = S.open(c, n), rel = S.released(n), les = S.lessonDone(c, n);
    const head = `<header class="st-ch-head"><span class="st-ch-flag" aria-hidden="true">${esc(ch.flag)}</span><span class="st-ch-title"><small>${esc(T('Chapter {0}').replace('{0}', n))} · ${esc(S.cityName(ch))}</small><h2>${esc(T(ch.title))}</h2></span>${won ? `<span class="st-ch-stamp${won[1] ? ' gold' : ''}" aria-label="${esc(T(won[1] ? 'Gold stamp' : 'Passport stamp'))}">${won[1] ? '🥇' : '✓'}</span>` : ''}</header>`;
    const rival = `<div class="st-rival"><span class="st-face" aria-hidden="true">${esc(ch.rival.face)}</span><span><small class="st-kicker">${esc(T('Rival'))}</small><strong data-no-translate>${esc(ch.rival.name)}</strong><small class="st-role">${esc(T(ch.rival.role))}</small></span></div>`;
    if (!isOpen) {
      const why = !rel ? `📅 ${esc(opensText(n))} · ${esc(dateText(S.opensAt(n)))}` : `🔒 ${esc(T('Beat {0} to travel here.').replace('{0}', S.byN(n - 1).rival.name))}`;
      return `<article class="st-chapter locked" id="ch-${n}" style="--sky1:${ch.sky[0]};--sky2:${ch.sky[1]}">${head}${rival}<p class="st-locked-note">${why}</p><p class="st-teaser">${esc(T('A new city, a new rival and a new lesson from Max.'))}</p></article>`;
    }
    const d = S.duel(n), round = S.roundOf(ch, d);
    const games = [...new Set(ch.rounds.map((r) => S.gameName(r)))];
    const duelKind = ch.rounds.length === 1 ? T('One match') : games.length > 1 ? T('Three games, win two') : T('Best of three rounds');
    const score = d.r.length ? `<span class="st-score">${esc(T('You'))} ${d.wins} : ${d.losses} <span data-no-translate>${esc(ch.rival.name)}</span></span>` : '';
    const steps = `<ol class="st-steps">
      <li class="st-step done"><span class="st-num" aria-hidden="true">1</span><span class="st-info"><strong>${esc(T('Story'))}</strong><small>${esc(T('Max arrives in {0}.').replace('{0}', S.cityName(ch)))}</small></span><button type="button" class="st-btn soft" data-scene="intro" data-ch="${n}">${esc(T('Read'))}</button></li>
      <li class="st-step ${stepState(les, true)}"><span class="st-num" aria-hidden="true">2</span><span class="st-info"><strong>${esc(T('Max\'s lesson'))}</strong><span class="st-tip">${maxImg(28)}<q>${esc(T(ch.tip))}</q></span><span class="st-setup">${art(ch.lesson)}<small>${esc(S.gameName(ch.lesson))} · ${esc(S.setupText(ch.lesson))}<br>${esc(T('Any result counts.'))}</small></span></span><span class="st-side">${les ? '<span class="st-check" aria-label="' + esc(T('Done')) + '">✓</span>' : coins(S.LESSON_COINS)}<a class="st-btn${les ? ' soft' : ''}" href="${esc(S.lessonLink(n))}" data-step="lesson">${esc(T(les ? 'Play again' : 'Play'))}</a></span></li>
      <li class="st-step st-duel ${stepState(!!won, les)}"><span class="st-num" aria-hidden="true">3</span><span class="st-info"><strong>${esc(T('Duel'))}: <span data-no-translate>${esc(ch.rival.name)}</span></strong><q class="st-quote">${esc(T(ch.quote))}</q><span class="st-rounds">${(games.length > 1 ? ch.rounds : [ch.rounds[0]]).map((r, i) => `<span class="st-round${games.length > 1 && d.r[i] ? ' ' + d.r[i] : ''}${games.length > 1 && i === d.r.length && les && !won ? ' now' : ''}">${art(r)}<small>${esc(S.gameName(r))}<br>${esc(S.setupText(r))}</small></span>`).join('')}</span><small class="st-kind">${esc(duelKind)}${ch.rounds.length > 1 ? ' ' + dots(ch, d) : ''}${score ? ' · ' : ''}${score}</small></span><span class="st-side">${won ? '<span class="st-check" aria-label="' + esc(T('Done')) + '">✓</span>' : coins(ch.coins)}${les ? `<a class="st-btn${won ? ' soft' : ''}" href="${esc(S.duelLink(n))}" data-step="duel" data-round="${esc(round.game)}">${esc(T(won ? 'Rematch' : d.r.length ? 'Next round' : 'Duel'))}</a>` : `<span class="st-lock" aria-label="${esc(T('Locked'))}">🔒</span>`}</span></li>
      <li class="st-step ${stepState(!!won, false)}"><span class="st-num" aria-hidden="true">4</span><span class="st-info"><strong>${esc(T('The ending'))}</strong><small>${esc(T(won ? (won[1] ? 'Gold stamp' : 'Passport stamp') : 'Beat the rival to read how the chapter ends.'))}</small></span>${won ? `<button type="button" class="st-btn soft" data-scene="outro" data-ch="${n}">${esc(T('Read'))}</button>` : '<span class="st-lock" aria-hidden="true">🔒</span>'}</li>
    </ol>`;
    const gold = won && !won[1] ? `<p class="st-gold-note">🥇 ${esc(T('Win a duel without losing a round for a gold stamp.'))}</p>` : '';
    const rewards = `<div class="st-rewards-wrap"><small class="st-kicker">${esc(T('Rewards'))}</small><div class="st-rewards">${ch.rewards.map(rewardArt).join('')}</div>${won ? `<p class="st-got">✓ ${esc(T('The rewards are in your inventory.'))} <a href="club.html#inventory">${esc(T('Inventory'))} ›</a></p>` : ''}</div>`;
    return `<article class="st-chapter${won ? ' won' : ''}" id="ch-${n}" style="--sky1:${ch.sky[0]};--sky2:${ch.sky[1]}">${head}${rival}${steps}${gold}${rewards}</article>`;
  }
  // The passport: a stamp for every rival beaten, gold for a duel without a lost round.
  function passport(c) {
    const stamps = S.CHAPTERS.map((ch, i) => {
      const won = c.won[ch.n];
      const tilt = [-8, 5, -3, 7, -6, 3, -4, 8, -7, 4, -2, 6][i];
      return `<li class="st-stamp${won ? ' got' : ''}${won && won[1] ? ' gold' : ''}"><button type="button" data-pick="${ch.n}" ${won ? '' : 'aria-disabled="true"'} style="--tilt:${tilt}deg"><span class="st-stamp-in"><span class="st-stamp-flag" aria-hidden="true">${won ? esc(ch.flag) : '·'}</span><b>${esc(won ? S.cityName(ch) : '?')}</b><small>${won ? '<span data-no-translate>' + esc(ch.rival.name) + '</span>' : esc(T('Chapter {0}').replace('{0}', ch.n))}</small></span></button></li>`;
    }).join('');
    return `<section class="st-passport" aria-label="${esc(T('Passport'))}"><header><span aria-hidden="true">🛂</span><h2>${esc(T('Passport'))}</h2></header><ol>${stamps}</ol></section>`;
  }
  // The Card Voyage: Captain Ace's ship, the career next to the story.
  function voyage() {
    if (!C || !C.summary) return '';
    let sum;
    try { sum = C.summary(E.read()); } catch (_) { return ''; }
    const text = sum.done ? T('Career complete!') : T('{0} of {1} stages').replace('{0}', sum.won).replace('{1}', sum.total) + ' · ' + T('Port {0}').replace('{0}', sum.port);
    return `<a class="st-voyage" href="career.html"><span class="st-voyage-ic" aria-hidden="true">🦜</span><span><small class="st-kicker">${esc(T('Career'))} · ${esc(T('The Card Voyage'))}</small><strong>${esc(T('Sail with Captain Ace, who lent Max his ship.'))}</strong><small>${esc(text)}</small></span><b aria-hidden="true">›</b></a>`;
  }

  /* ---------------------------------------------------------------- render */
  let sel = null, last = '';
  function pickDefault(c) {
    const sum = S.summary(E.read());
    if (sum.current) return sum.current;
    // Everything open is beaten: show the next chapter to come, or the last one.
    const next = S.CHAPTERS.find((ch) => !c.won[ch.n]);
    return next ? next.n : S.TOTAL;
  }
  function render() {
    const s = E.read(), c = S.slice(s), sum = S.summary(s);
    if (!sel || !S.byN(sel)) sel = pickDefault(c);
    const html = hero(c, sum) + route(c, sum, sel) + chapter(c, sel) + passport(c) + voyage() + `<p class="st-offline">📴 ${esc(T('Works without internet. Your progress is saved on this device and goes with your account when you are back online.'))}</p>`;
    if (html === last) return;
    last = html;
    app.innerHTML = html;
    const pin = app.querySelector('.st-pin.sel');
    if (pin && pin.parentElement) { const ol = pin.parentElement; ol.scrollLeft = Math.max(0, pin.offsetLeft - (ol.clientWidth - pin.offsetWidth) / 2); }
  }
  function select(n, scroll) {
    if (!S.byN(n)) return;
    sel = Number(n);
    last = '';
    render();
    try { history.replaceState(null, '', '#ch-' + sel); } catch (_) {}
    if (scroll) { const el = document.getElementById('ch-' + sel); if (el) el.scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' }); }
  }
  app.addEventListener('click', (e) => {
    const pick = e.target.closest('[data-pick]');
    if (pick) {
      if (pick.getAttribute('aria-disabled') === 'true') return;
      e.preventDefault();
      select(pick.dataset.pick, true);
      return;
    }
    const go = e.target.closest('[data-go]');
    if (go) { e.preventDefault(); select(go.dataset.go, true); return; }
    const sc = e.target.closest('[data-scene]');
    if (sc) { e.preventDefault(); scene(Number(sc.dataset.ch), sc.dataset.scene); }
  });

  /* ---------------------------------------------------------------- story scenes */
  function speakerHtml(ch, who) {
    const sp = S.speaker(ch, who);
    return who === 'max' ? `<span class="st-who max">${maxImg(52)}</span>` : `<span class="st-who" aria-hidden="true">${esc(sp.face)}</span>`;
  }
  function scene(n, part) {
    const ch = S.byN(n);
    if (!ch) return;
    const lines = part === 'outro' ? ch.outro : ch.intro;
    document.querySelectorAll('dialog.st-scene').forEach((x) => x.remove());
    const d = document.createElement('dialog');
    d.className = 'st-scene';
    d.style.setProperty('--sky1', ch.sky[0]);
    d.style.setProperty('--sky2', ch.sky[1]);
    d.setAttribute('aria-label', T('Chapter {0}').replace('{0}', n) + ': ' + T(ch.title));
    const bubbles = lines.map(([who, text], i) => {
      const sp = S.speaker(ch, who), right = who !== 'max';
      return `<li class="st-line${right ? ' right' : ''}" data-i="${i}"${i ? ' hidden' : ''}>${speakerHtml(ch, who)}<span class="st-bubble">${who === 'max' ? `<b>${esc(T('Coach Max'))}</b>` : `<b data-no-translate>${esc(sp.name)}</b>`}<span>${esc(T(text))}</span></span></li>`;
    }).join('');
    const end = part === 'outro'
      ? (ch.n < S.TOTAL ? `<p class="st-scene-next">📅 ${esc(T('The next chapter opens on Monday.'))}</p>` : `<p class="st-scene-next">🏆 ${esc(T('World Tour complete!'))}</p>`)
      : `<p class="st-scene-next">${esc(T('Max\'s lesson'))}: ${esc(T(ch.tip))}</p>`;
    d.innerHTML = `<div class="st-scene-in"><header><span class="st-ch-flag" aria-hidden="true">${esc(ch.flag)}</span><span><small>${esc(T('Chapter {0}').replace('{0}', n))} · ${esc(S.cityName(ch))}</small><strong>${esc(T(part === 'outro' ? 'The ending' : ch.title))}</strong></span><button type="button" class="st-x" data-close aria-label="${esc(T('Close'))}">✕</button></header><ol class="st-lines">${bubbles}</ol><div class="st-scene-end" hidden>${end}</div><div class="st-scene-acts"><button type="button" class="st-btn soft" data-skip>${esc(T('Skip'))}</button><button type="button" class="st-btn" data-next>${esc(T('Next'))} ›</button></div></div>`;
    document.body.append(d);
    let i = 0;
    const all = [...d.querySelectorAll('.st-line')], next = d.querySelector('[data-next]'), skip = d.querySelector('[data-skip]');
    const close = () => { try { d.close(); } catch (_) {} d.remove(); render(); };
    const finish = () => {
      all.forEach((x) => { x.hidden = false; });
      d.querySelector('.st-scene-end').hidden = false;
      skip.hidden = true;
      next.textContent = part === 'outro' || !S.open(S.read(), n) ? T('Close') : S.lessonDone(S.read(), n) ? T('Duel') + ' ▶' : T('Start the lesson') + ' ▶';
      next.dataset.done = '1';
      S.markSeen(n + '-' + part);
    };
    next.onclick = () => {
      if (next.dataset.done) {
        const c = S.read();
        if (part === 'intro' && S.open(c, n)) { location.href = S.lessonDone(c, n) ? S.duelLink(n) : S.lessonLink(n); return; }
        close();
        return;
      }
      i++;
      if (i < all.length) { all[i].hidden = false; all[i].scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' }); if (i === all.length - 1) finish(); }
      else finish();
    };
    skip.onclick = finish;
    if (all.length === 1) finish();
    d.querySelector('[data-close]').onclick = close;
    d.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    try { d.showModal(); } catch (_) { d.setAttribute('open', ''); }
    next.focus();
  }

  render();
  // Open on the chapter in the address (story.html#ch-3), and play the ending after a won duel (?ending=3). A chapter
  // opened for the first time starts with its story scene.
  function start() {
    const m = /^#ch-(\d{1,2})$/.exec(location.hash || '');
    if (m && S.byN(m[1])) select(Number(m[1]), true);
    let ending = null;
    try { ending = Number(new URLSearchParams(location.search).get('ending')) || null; } catch (_) {}
    const c = S.read();
    if (ending && c.won[ending]) {
      try { history.replaceState(null, '', location.pathname + '#ch-' + ending); } catch (_) {}
      setTimeout(() => scene(ending, 'outro'), 250);
      return;
    }
    const cur = S.summary().current;
    if (cur && !S.seen()[cur + '-intro'] && !S.lessonDone(c, cur) && (!m || Number(m[1]) === cur)) setTimeout(() => scene(cur, 'intro'), 350);
  }
  requestAnimationFrame(start);
  for (const ev of ['cu-economy-change', 'cu-cloud-applied', 'cu-story-change', 'cu-career-change', 'app-language', 'pageshow'])
    window.addEventListener(ev, () => setTimeout(() => { last = ''; render(); }, 0));
  window.addEventListener('storage', (e) => { if (!e.key || e.key === E.KEY || e.key.startsWith('cu-story')) { last = ''; render(); } });
  // A chapter may open while the page is open (Monday at midnight).
  setInterval(() => { if (document.visibilityState === 'visible') render(); }, 60000);
  if (S.pending().length) S.retryPending().then(() => { last = ''; render(); }).catch(() => {});
})();

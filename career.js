/* Card Universe 7.9 — the Career page (career.html): the Card Voyage ladder. Data and claims live in career-core.js
   (window.CUCareer); this file only draws the ports, their matches and bosses, and links to the game pages. */
(() => {
  'use strict';
  const C = window.CUCareer, E = window.CUEconomy, app = document.getElementById('ccApp');
  if (!app) return;
  const T = (en) => (window.CardLocales && window.CardLocales.t ? window.CardLocales.t(en) : en);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fmt = (n) => Number(n || 0).toLocaleString((window.CardLocales && window.CardLocales.get && window.CardLocales.get()) || undefined);
  if (!C || !E) { app.innerHTML = '<h1>' + esc(T('Career')) + '</h1><p>' + esc(T('Something went wrong. Reload the page.')) + '</p>'; return; }

  function art(st) {
    const H = window.CUPlayHub, g = H && H.game ? H.game(st.game) : null;
    return `<span class="cc-art" style="--acc:${esc((g && g.accent) || '#30465a')}" aria-hidden="true">${esc((g && g.art) || '🃏')}</span>`;
  }
  const stars = (n) => `<span class="cc-stars" aria-label="${esc(T('{0} of 3 stars').replace('{0}', n))}">${'★'.repeat(n)}<i>${'★'.repeat(3 - n)}</i></span>`;
  const coins = (n) => `<span class="cc-coins">+${fmt(n)} <span aria-hidden="true">🪙</span><span class="cu-sr"> ${esc(T('coins'))}</span></span>`;

  function stageRow(c, st, i) {
    const won = c.won[st.id], open = C.open(c, st.id);
    const state = won ? 'won' : open ? 'open' : 'locked';
    const meta = won ? stars(won[1]) : coins(st.coins);
    const btn = open
      ? `<a class="cc-play${won ? ' again' : ''}" href="${esc(C.link(st.id))}" data-stage="${st.id}">${esc(T(won ? 'Play again' : 'Play'))}</a>`
      : `<span class="cc-lock" aria-label="${esc(T('Locked'))}">🔒</span>`;
    const t = !won && open && C.tries(st.id) ? `<small class="cc-tries">${esc(T('Tries: {0}').replace('{0}', C.tries(st.id)))}</small>` : '';
    return `<li class="cc-stage ${state}"><span class="cc-num" aria-hidden="true">${i + 1}</span>${art(st)}<span class="cc-info"><strong>${esc(C.gameName(st))}</strong><small>${esc(C.setupText(st))}</small>${t}</span><span class="cc-meta">${meta}</span>${btn}</li>`;
  }
  function rewardArt(id) {
    const x = E.byId[id], P = window.CUPassArt, R = window.CURarity;
    if (!x) return '';
    let a = '';
    try { a = P && P.preview ? P.preview(x) : ''; } catch (_) {}
    let b = '';
    try { b = R && R.badge ? R.badge(x, { short: true }) : ''; } catch (_) {}
    const kind = { deck: 'Card design', back: 'Card back', table: 'Table', frame: 'Profile frame', banner: 'Banner', title: 'Title' }[x.kind] || '';
    return `<figure class="cc-reward">${a}<figcaption>${b}<strong>${esc(T(x.name))}</strong><small>${esc(T(kind))}</small></figcaption></figure>`;
  }
  function bossCard(c, p) {
    const st = C.STAGES.get(p.n + '-b'), won = c.won[st.id], open = C.open(c, st.id);
    const left = [1, 2, 3].filter((i) => !c.won[p.n + '-' + i]).length;
    const btn = open
      ? `<a class="cc-play boss${won ? ' again' : ''}" href="${esc(C.link(st.id))}" data-stage="${st.id}">${esc(T(won ? 'Play again' : 'Challenge the boss'))}</a>`
      : `<p class="cc-locked-note">🔒 ${esc(T(left === 1 ? 'Win 1 more match to face the boss.' : 'Win {0} more matches to face the boss.').replace('{0}', left))}</p>`;
    return `<div class="cc-boss ${won ? 'won' : open ? 'open' : 'locked'}">
      <div class="cc-boss-head"><span class="cc-face" aria-hidden="true">${esc(st.face)}</span><span><small class="cc-kicker">${esc(T('Boss'))}</small><strong data-no-translate>${esc(st.name)}</strong><q>${esc(T(st.line))}</q></span></div>
      <div class="cc-boss-setup">${art(st)}<span class="cc-info"><strong>${esc(C.gameName(st))}</strong><small>${esc(C.setupText(st))}</small>${!won && open && C.tries(st.id) ? `<small class="cc-tries">${esc(T('Tries: {0}').replace('{0}', C.tries(st.id)))}</small>` : ''}</span><span class="cc-meta">${won ? stars(won[1]) : coins(st.coins)}</span></div>
      <div class="cc-rewards" aria-label="${esc(T('Boss rewards'))}">${st.items.map(rewardArt).join('')}</div>
      ${won ? `<p class="cc-got">✓ ${esc(T('Defeated. The rewards are in your inventory.'))} <a href="club.html#inventory">${esc(T('Inventory'))} ›</a></p>` : ''}
      ${btn}</div>`;
  }
  function port(c, p) {
    const isOpen = C.portOpen(c, p.n), ids = [1, 2, 3, 'b'].map((i) => p.n + '-' + i), n = ids.filter((id) => c.won[id]).length;
    const done = n === 4, prev = C.PORTS.find((x) => x.n === p.n - 1);
    const head = `<header class="cc-port-head"><span class="cc-port-icon" aria-hidden="true">${esc(p.icon)}</span><span class="cc-port-title"><small>${esc(T('Port {0}').replace('{0}', p.n))}</small><h2>${esc(C.portName(p))}</h2></span><span class="cc-port-count${done ? ' done' : ''}">${done ? '✓' : n + '/4'}</span></header>`;
    if (!isOpen)
      return `<section class="cc-port locked" id="port-${p.n}" style="--sea1:${p.sea[0]};--sea2:${p.sea[1]}">${head}<p class="cc-locked-note">🔒 ${esc(T('Beat {0} to sail here.').replace('{0}', C.STAGES.get(prev.n + '-b').name))}</p></section>`;
    return `<section class="cc-port${done ? ' done' : ''}" id="port-${p.n}" style="--sea1:${p.sea[0]};--sea2:${p.sea[1]}">${head}<p class="cc-port-text">${esc(T(p.text))}</p>
      <ol class="cc-stages">${p.matches.map((m, i) => stageRow(c, C.STAGES.get(p.n + '-' + (i + 1)), i)).join('')}</ol>${bossCard(c, p)}</section>`;
  }
  function hero(c, sum) {
    const pct = Math.round((sum.won / sum.total) * 100), nx = sum.next ? C.STAGES.get(sum.next) : null;
    const cont = nx
      ? `<a class="cc-continue" href="${esc(C.link(nx.id))}" data-stage="${nx.id}"><span>${esc(T(nx.boss ? 'Next: the boss' : 'Next match'))}</span><strong>${esc(C.gameName(nx))} · ${esc(C.setupText(nx))}</strong><b aria-hidden="true">▶</b></a>`
      : `<p class="cc-complete">🏆 ${esc(T('Career complete! You are the Admiral of Cards.'))}</p>`;
    return `<header class="cc-hero"><div class="cc-compass" aria-hidden="true">🧭</div><div class="cc-hero-text"><small class="cc-kicker">${esc(T('Career'))}</small><h1>${esc(T('The Card Voyage'))}</h1><p>${esc(T('Sail from port to port. Beat three matches to face each boss, and win the boss to reach the next port. The bots get tougher on the way.'))}</p></div>
      <div class="cc-progress"><span class="cc-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="${esc(T('Career progress'))}"><i style="width:${pct}%"></i></span>
      <span class="cc-stats"><span>${esc(T('{0} of {1} stages').replace('{0}', sum.won).replace('{1}', sum.total))}</span><span>★ ${sum.stars}/${sum.maxStars}</span><span>👑 ${esc(T('{0} of 6 bosses').replace('{0}', sum.bosses))}</span></span></div>
      ${cont}
      <p class="cc-offline">📴 ${esc(T('Works without internet. Your progress is saved on this device and goes with your account when you are back online.'))}</p></header>`;
  }
  // 7.9 Coach Max's World Tour (story-core.js): Max sails with Captain Ace's ship; a link to this week's chapter.
  function story() {
    const S = window.CUStory;
    if (!S) return '';
    let sum;
    try { sum = S.summary(E.read()); } catch (_) { return ''; }
    const ch = S.byN(sum.current || sum.nextRelease || S.TOTAL);
    const text = sum.done ? T('World Tour complete!') : T('Chapter {0}').replace('{0}', ch.n) + ' · ' + S.cityName(ch) + ' ' + ch.flag + (sum.current ? ' · ' + T('Rival') + ': ' + ch.rival.name : ' · ' + T('New chapter every Monday'));
    return `<a class="cc-story" href="story.html"><img src="./coach-max.png" alt="" width="46" height="46"><span><small class="cc-kicker">${esc(T('Story'))} · ${esc(T('Coach Max\'s World Tour'))}</small><strong>${esc(T('Captain Ace lent Max his ship. Follow Max round the world!'))}</strong><small>${esc(text)}</small></span><b aria-hidden="true">›</b></a>`;
  }
  let last = '';
  function render() {
    const s = E.read(), c = C.slice(s), sum = C.summary(s);
    const html = hero(c, sum) + story() + `<div class="cc-ports">${C.PORTS.map((p) => port(c, p)).join('')}</div><p class="cc-foot">${esc(T('Stars: win at the first try for ★★★, within three tries for ★★. Replay a stage any time to earn more stars.'))}</p>`;
    if (html === last) return;
    last = html;
    app.innerHTML = html;
  }
  render();
  // Open on the port being played (career.html#port-3), or the current port.
  function scroll() {
    const id = location.hash && /^#port-\d$/.test(location.hash) ? location.hash.slice(1) : 'port-' + C.summary().port;
    const el = document.getElementById(id);
    if (el && (location.hash || C.summary().port > 1)) el.scrollIntoView({ block: 'start' });
  }
  requestAnimationFrame(scroll);
  for (const ev of ['cu-economy-change', 'cu-cloud-applied', 'cu-career-change', 'cu-story-change', 'app-language', 'pageshow'])
    window.addEventListener(ev, () => setTimeout(render, 0));
  window.addEventListener('storage', (e) => { if (!e.key || e.key === E.KEY || e.key.startsWith('cu-career')) render(); });
  if (C.pending().length) C.retryPending().then(render).catch(() => {});
})();

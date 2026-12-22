// Card Universe 7.0 — Home "This season" hub: season pass, daily puzzles and your club.
// Reads only local data (the save, the puzzle bank and club-core's cached summary),
// so it adds no server requests to the Home page.
(() => {
  'use strict';
  const root = document.getElementById('cuSeasonHub');
  if (!root) return;
  const T = (en) => (window.CardLocales ? CardLocales.t(en) : en);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fmt = (n) => Number(n || 0).toLocaleString(window.CardLocales?.get?.() || undefined);
  function left(ms) {
    ms = Math.max(0, ms);
    const d = Math.floor(ms / 86400000), h = Math.floor((ms % 86400000) / 3600000), m = Math.floor((ms % 3600000) / 60000);
    return d >= 1 ? T('{0} d {1} h').replace('{0}', d).replace('{1}', h) : T('{0} h {1} min').replace('{0}', h).replace('{1}', m);
  }
  function passCard() {
    const P = window.CUPass;
    if (!P || !P.info) return '';
    let v;
    try { v = P.info(); } catch (_) { return ''; }
    const c = v.theme.c, name = esc(P.nameOf(v.theme.name));
    const span = Math.max(1, v.next - v.floor), pct = v.level >= v.max ? 100 : Math.round(((v.xp - v.floor) / span) * 100);
    const when = v.preseason ? T('Starts in') + ' ' + left(v.start - v.now) : T('Ends in') + ' ' + left(v.end - v.now);
    const ready = v.claimable.length;
    return `<a class="cu-hub-card cu-hub-pass" href="pass.html" style="--s-bg:${c.bg};--s-bg2:${c.bg2};--s-main:${c.main};--s-acc:${c.acc}">
      <span class="cu-hub-kicker">🎟️ ${esc(T('Season pass'))} · ${esc(T('Free'))}</span>
      <strong data-no-translate>${name}</strong>
      <span class="cu-hub-level">${v.preseason ? '<b aria-hidden="true">★</b>' : `<b>${v.level}</b><small>${esc(T('Level'))}</small>`}</span>
      <span class="cu-hub-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></span>
      <small class="cu-hub-meta">${v.preseason ? esc(T('50 levels of free rewards')) : esc(fmt(v.xp) + ' XP')} · ${esc(when)}</small>
      ${ready ? `<span class="cu-hub-badge">${esc(T('Rewards to claim'))}: ${ready}</span>` : ''}</a>`;
  }
  function puzzleCard() {
    const Z = window.CUPuzzles, E = window.CUEconomy;
    if (!Z || !E) return '';
    let s, d, st, got;
    try { s = E.read(); d = Z.today(); st = Z.stats(s); got = Z.LEVELS.map((l) => !!Z.solved(s, d, l)); } catch (_) { return ''; }
    const n = got.filter(Boolean).length, next = Date.parse(d + 'T00:00:00Z') + 86400000;
    const dots = Z.LEVELS.map((l, i) => `<i class="${got[i] ? 'on' : ''} lv-${l}" title="${esc(T(l[0].toUpperCase() + l.slice(1)))}"></i>`).join('');
    return `<a class="cu-hub-card cu-hub-puzzle" href="puzzles.html">
      <span class="cu-hub-kicker">🧩 ${esc(T('Daily puzzles'))}</span>
      <strong>${n === 4 ? esc(T('All four solved!')) : esc(T('{0} of 4 solved').replace('{0}', n))}</strong>
      <span class="cu-hub-dots" aria-hidden="true">${dots}</span>
      <small class="cu-hub-meta">🔥 ${esc(T('Streak'))}: ${st.current} · ${esc(T('New puzzles in'))} ${esc(left(next - Z.now()))}</small></a>`;
  }
  function clubCard() {
    const core = window.CUClubCore, M = window.CUClubEmblem, signed = !!window.CUCloud?.user;
    const mine = core && core.mine ? core.mine() : null, sum = mine && mine.club ? mine.summary : null;
    let art = '🛡️', title = T('Find your club'), text = T('Team up, share quests and climb the weekly ranking.');
    if (sum && M) {
      try { art = M.svg(sum.emblem, sum.colors, { level: sum.level || 1, size: 44 }); } catch (_) {}
      title = sum.name;
      text = T('Level') + ' ' + (sum.level || 1) + (sum.members ? ' · ' + T('{0} members').replace('{0}', sum.members) : '');
    } else if (signed && mine && mine.club === null) text = T('Join a club or start your own.');
    return `<a class="cu-hub-card cu-hub-club" href="clubs.html">
      <span class="cu-hub-kicker">🛡️ ${esc(T('Clubs'))}</span>
      <span class="cu-hub-club-row"><span class="cu-hub-emblem" aria-hidden="true">${art}</span><strong ${sum ? 'data-user-text' : ''}>${esc(title)}</strong></span>
      <small class="cu-hub-meta">${esc(text)}</small></a>`;
  }
  // 7.9 Career: the next match of the Card Voyage (career-core.js), on this device's save only.
  function careerCard() {
    const C = window.CUCareer, E = window.CUEconomy;
    if (!C || !E) return '';
    let sum, nx;
    try { sum = C.summary(E.read()); nx = sum.next ? C.STAGES.get(sum.next) : null; } catch (_) { return ''; }
    const pct = Math.round((sum.won / sum.total) * 100), p = C.PORTS.find((x) => x.n === sum.port) || C.PORTS[0];
    const title = sum.done ? T('Career complete!') : nx && nx.boss ? T('Boss') + ': ' + nx.name : T('Port {0}').replace('{0}', p.n) + ' · ' + C.portName(p);
    const meta = sum.done ? '★ ' + sum.stars + '/' + sum.maxStars : nx ? C.gameName(nx) + ' · ' + C.setupText(nx) : '';
    return `<a class="cu-hub-card cu-hub-career" href="career.html">
      <span class="cu-hub-kicker">🧭 ${esc(T('Career'))} · ${esc(T('The Card Voyage'))}</span>
      <strong>${esc(title)}</strong>
      <span class="cu-hub-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></span>
      <small class="cu-hub-meta">${esc(T('{0} of {1} stages').replace('{0}', sum.won).replace('{1}', sum.total))} · ${esc(meta)}</small></a>`;
  }
  // 7.9 Coach Max's World Tour (story-core.js): this week's chapter, or when the next one opens.
  function storyCard() {
    const S = window.CUStory, E = window.CUEconomy;
    if (!S || !E) return '';
    let sum;
    try { sum = S.summary(E.read()); } catch (_) { return ''; }
    const cur = sum.current ? S.byN(sum.current) : null, nx = sum.nextRelease ? S.byN(sum.nextRelease) : null;
    const pct = Math.round((sum.stamps / sum.total) * 100);
    let title, meta;
    if (cur) { title = T('Chapter {0}').replace('{0}', cur.n) + ' · ' + S.cityName(cur) + ' ' + cur.flag; meta = sum.step === 'lesson' ? T('Max\'s lesson') : T('Duel') + ': ' + cur.rival.name; }
    else if (sum.done) { title = T('World Tour complete!'); meta = ''; }
    else if (nx) { title = T('Chapter {0}').replace('{0}', nx.n) + ' · ' + S.cityName(nx) + ' ' + nx.flag; meta = T('New chapter every Monday'); }
    else return '';
    return `<a class="cu-hub-card cu-hub-story" href="story.html">
      <span class="cu-hub-kicker">🌍 ${esc(T('Coach Max\'s World Tour'))}</span>
      <strong>${esc(title)}</strong>
      <span class="cu-hub-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></span>
      <small class="cu-hub-meta">${esc(T('{0} of {1} stamps').replace('{0}', sum.stamps).replace('{1}', sum.total))}${meta ? ' · ' + esc(meta) : ''}</small></a>`;
  }
  let last = '';
  // 7.1 Quick-access row under the header (phones): puzzles solved today and season pass rewards to claim.
  function quick() {
    const set = (k, text, label, cls) => {
      const b = document.querySelector(`#cuQuick [data-quick="${k}"]`);
      if (!b) return;
      b.hidden = !text;
      b.className = 'cu-quick-badge' + (cls ? ' ' + cls : '');
      if (b.textContent !== text) b.textContent = text;
      if (label) b.setAttribute('aria-label', label);
      else b.removeAttribute('aria-label');
    };
    try {
      const Z = window.CUPuzzles, E = window.CUEconomy;
      if (Z && E) {
        const s = E.read(), d = Z.today(), n = Z.LEVELS.filter((l) => Z.solved(s, d, l)).length;
        set('puzzles', n >= Z.LEVELS.length ? '✓' : n + '/' + Z.LEVELS.length, T('{0} of 4 solved').replace('{0}', n), n >= Z.LEVELS.length ? 'ok' : 'soft');
      }
    } catch (_) {}
    try {
      const n = window.CUPass?.info?.().claimable.length || 0;
      set('pass', n ? (n > 9 ? '9+' : String(n)) : '', n ? T('Rewards to claim') + ': ' + n : '', '');
    } catch (_) {}
  }
  // A label word longer than its box (and not hyphenated by the browser) gets a smaller font instead of being cut.
  function fitQuick() {
    for (const e of document.querySelectorAll('#cuQuick strong')) {
      e.classList.remove('cu-fit');
      if (e.scrollWidth > e.clientWidth + 0.5) e.classList.add('cu-fit');
    }
  }
  addEventListener('resize', fitQuick);
  document.fonts?.ready.then(fitQuick);
  function render() {
    quick();
    fitQuick();
    const html = passCard() + careerCard() + storyCard() + puzzleCard() + clubCard();
    if (html === last) return;
    last = html;
    root.innerHTML = `<div class="cu-heading-row"><h2>${esc(T('This season'))}</h2></div><div class="cu-hub-grid">${html}</div>`;
    root.hidden = false;
  }
  for (const ev of ['cu-economy-change', 'cu-cloud-applied', 'cu-cloud-status', 'app-language', 'pageshow', 'cu-club-sent', 'cu-career-change', 'cu-story-change'])
    window.addEventListener(ev, () => setTimeout(render, 0));
  setInterval(() => { if (document.visibilityState === 'visible') render(); }, 30000);
  render();
})();

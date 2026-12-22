/* Card Universe 7.9: the Daily challenges page (challenges.html). Reads and changes only the save on this device through
   window.CUChallenges (challenges-core.js), so the whole page works without internet. */
(() => {
  'use strict';
  const E = window.CUEconomy, X = window.CUChallenges, C = window.CUCosmetics;
  const $ = (id) => document.getElementById(id);
  if (!E || !X || !$('content')) return;
  const L = (s) => (window.CardLocales && CardLocales.t ? CardLocales.t(String(s)) : String(s));
  const tr = (s, ...a) => L(a.reduce((t, v, i) => t.split('{' + i + '}').join(String(v)), s));
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fmt = (n) => Number(n || 0).toLocaleString(window.CardLocales?.get?.() || undefined);
  const coin = () => (C && C.icon ? C.icon(0) : '🪙');
  let toastTimer = 0;
  function toast(text) { $('toast').textContent = text; clearTimeout(toastTimer); toastTimer = setTimeout(() => ($('toast').textContent = ''), 3200); }
  function left(ms) {
    ms = Math.max(0, ms);
    const d = Math.floor(ms / 86400000), h = Math.floor((ms % 86400000) / 3600000), m = Math.max(1, Math.floor((ms % 3600000) / 60000));
    return d >= 1 ? tr('{0} d {1} h', d, h) : h >= 1 ? tr('{0} h {1} min', h, m) : tr('{0} min', m);
  }
  const bar = (v, max) => `<span class="ch-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${Math.min(v, max)}"><i style="width:${Math.min(100, (v / Math.max(1, max)) * 100)}%"></i></span>`;
  const TIER = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

  function today(v) {
    const done = v.list.filter((x) => x.done).length;
    const track = v.bonuses.map((b, i) => {
      const dayN = i + 1, pos = ((Math.max(1, v.nextStreak) - 1) % 7) + 1, cycleStart = v.nextStreak - pos;
      const state = cycleStart + dayN < v.nextStreak || (v.allDone && cycleStart + dayN === v.nextStreak) ? 'got' : cycleStart + dayN === v.nextStreak ? 'now' : '';
      return `<li class="${state}${dayN === 7 ? ' big' : ''}"><small>${esc(L('Day'))} ${dayN}</small><b>${dayN === 7 ? '🎁' : '🪙'}</b><span>${fmt(b)}</span></li>`;
    }).join('');
    const cards = v.list.map((x) => `<article class="ch-card${x.done ? ' done' : ''} tier-${x.tier}">
        <div class="ch-card-icon" aria-hidden="true">${x.done ? '✓' : x.icon}</div>
        <div class="ch-card-body">
          <div class="ch-card-top"><span class="ch-tier">${esc(L(TIER[x.tier]))}</span><span class="ch-reward">${coin()} +${fmt(x.reward)} · 🃏 +1</span></div>
          <h3>${esc(x.text)}</h3>
          <p>${esc(x.hint)}</p>
          ${bar(x.progress, x.n)}
          <div class="ch-card-foot"><span class="ch-count">${x.progress} / ${x.n}</span>${x.done ? `<span class="ch-done">✓ ${esc(L('Done'))}</span>` : `<span class="ch-actions">${v.swapped ? '' : `<button type="button" class="ch-swap" data-swap="${x.index}" title="${esc(L('Swap this challenge for another one (once a day)'))}">↻ ${esc(L('Swap'))}</button>`}<a class="ch-play" href="${esc(x.href)}">▶ ${esc(L('Play'))}</a></span>`}</div>
        </div></article>`).join('');
    return `<section class="ch-hero" id="today">
        <div class="ch-flame${v.streak ? ' lit' : ''}" aria-hidden="true"><span>🔥</span><b>${v.streak}</b></div>
        <div class="ch-hero-copy">
          <small class="ch-kicker">${esc(L('Daily challenges'))}</small>
          <h2>${v.streak ? esc(tr('{0}-day streak', v.streak)) : esc(L('Start a streak today'))}</h2>
          <p>${esc(v.allDone ? L('All three done! Come back tomorrow to keep your streak.') : tr('{0} of 3 done today', done) + '. ' + L('Finish all three to keep your streak.'))}</p>
          <span class="ch-countdown">⏳ ${esc(L('New challenges in'))} <b>${esc(left(v.resetsAt - Date.now()))}</b>${v.best > v.streak ? ` · ${esc(L('best'))} ${v.best}` : ''}</span>
        </div>
      </section>
      <div class="ch-list">${cards}</div>
      <section class="club-panel ch-perfect${v.allDone ? ' done' : ''}">
        <div class="ch-perfect-head"><div><h3>${v.allDone ? '☀️ ' + esc(L('Perfect day!')) : '🎁 ' + esc(L('Streak bonus'))}</h3>
        <p>${esc(v.allDone ? tr('You got {0} coins and a pack of {1} cards today.', fmt(v.bonusToday), v.packToday) : tr('Finish all three for {0} coins and a pack of {1} cards.', fmt(v.bonusToday), v.packToday) + ' ' + L('The bonus grows every day in a row, up to day 7.'))}</p></div></div>
        <ol class="ch-track" aria-label="${esc(L('7-day streak bonus'))}">${track}</ol>
        <p class="ch-small">${esc(L('Missing a day starts the streak again at day 1. 7 days in a row also unlock the title “Unstoppable”.'))}</p>
      </section>`;
  }

  function modes(w) {
    const links = (m) => X.modeLinks(m);
    const cards = w.modes.map((m) => {
      const l = links(m);
      return `<article class="ch-mode mode-${esc(m.base)}">
        <div class="ch-mode-top"><span class="ch-mode-icon" aria-hidden="true">${m.icon}</span><div><small>${esc(L(E.pretty(m.base)))} · ${esc(L('Weekly mode'))}</small><h3>${esc(L(m.name))}</h3></div>${m.played ? `<span class="ch-mode-tried" title="${esc(L('You have played this mode'))}">✓</span>` : ''}</div>
        <ul>${m.twist.map((t) => `<li>${esc(L(t))}</li>`).join('')}</ul>
        ${l ? `<div class="ch-mode-actions"><a class="club-gold" href="${esc(l.solo)}">▶ ${esc(L('Play with bots'))}</a><a class="club-btn" href="${esc(l.party)}">👥 ${esc(L('Play with friends'))}</a></div>` : ''}
      </article>`;
    }).join('');
    const goals = w.goals.map((g) => `<li class="${g.done ? 'done' : ''}"><span class="ch-goal-icon" aria-hidden="true">${g.done ? '✓' : g.kind === 'win' ? '🏆' : '🎲'}</span><div><strong>${esc(g.kind === 'win' ? tr('Win {0} games in this week’s modes', g.n) : tr('Play {0} games in this week’s modes', g.n))}</strong>${bar(g.progress, g.n)}<small>${g.progress} / ${g.n} · ${coin()} +${fmt(g.reward)} · 🃏 +${g.cards}${g.title ? ' · 🏷️ ' + esc(L('Title')) + ' “' + esc(L(E.byId[g.title]?.name || '')) + '”' : ''}</small></div></li>`).join('');
    return `<section class="club-panel ch-modes" id="modes">
        <div class="ch-section-head"><h2>🎲 ${esc(L('This week’s modes'))}</h2><span class="ch-countdown">⏳ ${esc(L('Changes in'))} <b>${esc(left(w.endsAt - Date.now()))}</b></span></div>
        <p class="ch-small">${esc(L('Familiar games with a twist. Play them with bots, or with friends nearby without internet: in Play with friends choose Nearby, and the mode is already picked.'))}</p>
        <div class="ch-mode-grid">${cards}</div>
        <h3 class="ch-sub">${esc(L('Weekly goals'))}</h3>
        <ol class="ch-goals">${goals}</ol>
        <p class="ch-small">${esc(L('Next week'))}: ${w.next.map((m) => m.icon + ' ' + esc(L(m.name))).join(' · ')} · ${esc(tr('You have tried {0} of {1} modes.', w.tried, w.totalModes))}</p>
      </section>`;
  }

  function face(k, big) {
    const red = k.suit === 'H' || k.suit === 'D' || k.code === 'JR';
    const sign = { S: '♠', H: '♥', D: '♦', C: '♣', J: '🃏' }[k.suit];
    if (!k.count) return `<span class="ch-pc missing${big ? ' big' : ''}" title="${esc(L('Not found yet'))}" aria-label="${esc(L('Not found yet'))}"><b>?</b></span>`;
    return `<span class="ch-pc${red ? ' red' : ''}${big ? ' big' : ''}${k.suit === 'J' ? ' joker' : ''}" title="${esc(k.name)}${k.count > 1 ? ' ×' + k.count : ''}" aria-label="${esc(k.name)}"><b>${esc(k.suit === 'J' ? L('Joker') : k.rank)}</b><i>${sign}</i>${k.count > 1 ? `<em>×${k.count}</em>` : ''}</span>`;
  }
  function album(a) {
    const by = (s) => a.cards.filter((k) => k.suit === s);
    const rows = ['S', 'H', 'D', 'C'].map((s) => {
      const set = a.sets.find((x) => x.id === s);
      return `<div class="ch-suit${set.done ? ' done' : ''}"><div class="ch-suit-head"><span>${{ S: '♠', H: '♥', D: '♦', C: '♣' }[s]} ${esc(L(set.name))}</span><small>${set.done ? '✓ ' + esc(L('Complete')) : `${set.have}/${set.total} · ${coin()} ${fmt(set.reward)}`}</small></div><div class="ch-row">${by(s).map((k) => face(k)).join('')}</div></div>`;
    }).join('');
    const jokers = a.sets.find((x) => x.id === 'J'), deck = a.sets.find((x) => x.id === 'deck');
    const log = a.log.length ? `<h3 class="ch-sub">${esc(L('Latest finds'))}</h3><ul class="ch-log">${a.log.map((e) => { const k = a.cards.find((c) => c.code === e.c); return `<li>${face({ ...k, count: 1 })}<span>${esc(k.name)}</span><small>${e.n ? '✨ ' + esc(L('New')) : `${coin()} +5`}</small></li>`; }).join('')}</ul>` : '';
    return `<section class="club-panel ch-album" id="album">
        <div class="ch-section-head"><h2>🃏 ${esc(L('Card album'))}</h2><strong class="ch-album-count">${a.have} / ${a.total}</strong></div>
        ${bar(a.have, a.total)}
        <p class="ch-small">${esc(tr('Every finished game finds a card (up to {0} a day), and every challenge, perfect day and weekly goal gives more.', a.dropsMax) + ' ' + L('A card you already have is worth 5 coins.'))} ${esc(tr('Today: {0} of {1} cards from games.', a.dropsToday, a.dropsMax))}</p>
        <div class="ch-suits">${rows}
          <div class="ch-suit ch-jokers${jokers.done ? ' done' : ''}"><div class="ch-suit-head"><span>🃏 ${esc(L('Jokers'))}</span><small>${jokers.done ? '✓ ' + esc(L('Complete')) : `${jokers.have}/${jokers.total} · ${coin()} ${fmt(jokers.reward)} · ${esc(L('Rare'))}`}</small></div><div class="ch-row ch-row-j">${by('J').map((k) => face(k, true)).join('')}</div></div>
        </div>
        <div class="ch-deck-reward${deck.done ? ' done' : ''}"><span aria-hidden="true">🏆</span><div><strong>${esc(L('The whole deck'))}: ${deck.have}/${deck.total}</strong><small>${deck.done ? '✓ ' + esc(L('Complete')) : `${coin()} ${fmt(deck.reward)} · 🏷️ ${esc(L('Title'))} “${esc(L('Card Collector'))}”`}</small></div></div>
        ${log}
      </section>`;
  }

  function render() {
    let s, v, w, a;
    try { s = E.state(); v = X.info(s); w = X.week(s); a = X.album(s); } catch (e) { console.error(e); return; }
    $('wallet').innerHTML = coin() + fmt(s.coins);
    const y = window.scrollY;
    $('content').innerHTML = today(v) + modes(w) + album(a) + `<a class="club-panel ch-ach" href="club.html#achievements"><span aria-hidden="true">🏆</span><div><strong>${esc(L('Achievements'))}</strong><small>${esc(L('Challenge champion, Card album and Mode explorer badges are in your achievement cabinet.'))}</small></div><b aria-hidden="true">›</b></a>`;
    window.scrollTo(0, y);
  }
  $('content').addEventListener('click', (e) => {
    const b = e.target.closest('[data-swap]');
    if (!b) return;
    if (X.swap(Number(b.dataset.swap))) { toast('↻ ' + L('New challenge! You can swap once a day.')); render(); }
  });
  for (const ev of ['cu-economy-change', 'app-language', 'pageshow', 'cu-cloud-applied']) window.addEventListener(ev, render);
  setInterval(() => { if (document.visibilityState !== 'hidden') render(); }, 60000);
  render();
  if (location.hash && $(location.hash.slice(1))) setTimeout(() => $(location.hash.slice(1))?.scrollIntoView({ block: 'start' }), 60);
})();

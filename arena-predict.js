// Card Universe — predict and win (Arena → Live, and while watching a table).
// arena.js calls three hooks and nothing else:
//   CUArenaPredict.row(rowElement, liveMatch, watch)  a "🔮 Predict" button or "You picked …" on each live table
//   CUArenaPredict.summary(livePanel)                  your predictions so far, at the top of Live
//   CUArenaPredict.spectate(watchedMatch | null)       who will win? while watching (null hides it)
// The server decides everything (backend/arena/predict.cjs): picks close after the first 12 moves, one pick per
// match, 10 a day, never your own match. Right picks pay coins (20, plus 10 for each right pick in a row before
// it, up to +30), which arrive like any other reward. Predictions need internet; nothing here works offline.
(() => {
  'use strict';
  if (window.CUArenaPredict) return;
  const doc = document, $ = id => doc.getElementById(id);
  const t = s => (window.CardLocales?.t ? window.CardLocales.t(s) : s);
  const fmt = (s, ...a) => t(s).replace(/\{(\d)\}/g, (_, i) => a[i]);
  let sdk = null, mine = null, loading = null, busy = false, lastSpec = null, note = '', open = '';
  const connect = async () => { if (sdk) return sdk; try { sdk = await window.CUCloud?.connection; } catch (_) { sdk = null; } return sdk; };
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const user = (tag, cls, text) => { const e = el(tag, cls, text); e.dataset.userText = ''; return e; };
  const pickOf = id => mine?.recent?.find(x => x.match === id) || null;

  async function load(force = false) {
    if (loading && !force) return loading;
    loading = (async () => {
      const s = await connect();
      if (!s?.auth?.currentUser?.emailVerified) return null;
      try { mine = await s.api.call('GET', '/v1/social/predict'); } catch (_) {}
      redraw();
      return mine;
    })();
    return loading;
  }
  function redraw() {
    if (lastSpec) spectate(lastSpec);
    const live = $('arLive');
    if (live && !live.hidden) summary(live);
    doc.querySelectorAll('[data-cu-predict]').forEach(x => x.dispatchEvent(new Event('cu-predict-redraw')));
  }

  async function pick(id, seat, done) {
    if (busy) return;
    busy = true; note = '';
    const s = await connect();
    try {
      if (!s) throw Error(t('Predictions need internet. Check your connection and try again.'));
      const r = await s.api.call('POST', '/v1/social', { op: 'predict', data: { id, seat } });
      if (lastSpec && lastSpec.id === id && lastSpec.predict) lastSpec.predict.crowd = r.crowd;
      window.CUHaptics?.tap?.();
      await load(true);
    } catch (e) { note = e?.message || t('Something went wrong. Try again.'); }
    busy = false; open = '';
    done?.(); redraw();
  }

  // ---- Live: one row per table that is playing -------------------------------------------------
  function row(r, m, watch) {
    if (!r || !m || m.mine) return;
    if (!mine) load();
    const box = el('div', 'cu-pr-row'); box.dataset.cuPredict = m.id;
    const draw = () => {
      box.replaceChildren();
      const p = pickOf(m.id);
      if (p) { const c = el('span', 'cu-pr-chip'); c.append(el('span', '', '🔮 ' + t('Your pick') + ': '), user('b', '', m.players[p.pick] || '?')); box.append(c); return; }
      if (!m.predict) return;
      if (open !== m.id) {
        const b = el('button', 'cu-pr-btn', '🔮 ' + t('Predict')); b.type = 'button';
        b.title = t('Guess who wins. A right pick earns coins.');
        b.onclick = () => { open = m.id; draw(); };
        box.append(b); return;
      }
      box.append(el('span', 'cu-pr-q', t('Who wins?')));
      m.players.forEach((name, i) => { const b = el('button', 'cu-pr-name'); b.type = 'button'; b.append(user('span', '', name)); b.onclick = () => pick(m.id, i, draw); box.append(b); });
      const w = el('button', 'cu-pr-link', t('Watch first')); w.type = 'button'; w.onclick = () => watch?.(); box.append(w);
    };
    box.addEventListener('cu-predict-redraw', draw);
    draw();
    r.firstChild?.append(box);
  }

  // ---- Live: your predictions ---------------------------------------------------------------------
  function summary(panel) {
    if (!panel) return;
    let b = $('cuPredictSummary');
    if (!b) { b = el('div', 'cu-pr-summary'); b.id = 'cuPredictSummary'; const h = panel.querySelector('h3'); panel.insertBefore(b, h || null); }
    if (!mine) { load(); b.hidden = true; return; }
    b.hidden = false; b.replaceChildren();
    const head = el('div', 'cu-pr-sum-head');
    head.append(el('strong', '', '🔮 ' + t('Predict and win')), el('small', '', fmt('Today {0} of {1}', mine.today, mine.daily)));
    const stats = el('div', 'cu-pr-stats');
    const stat = (n, label) => { const s = el('div', 'cu-pr-stat'); s.append(el('b', '', String(n)), el('small', '', t(label))); return s; };
    stats.append(stat(mine.right + ' / ' + mine.total, 'Right picks'), stat(mine.streak, 'Streak'), stat(mine.best, 'Best streak'), stat((mine.coins || 0).toLocaleString(), 'Coins won'));
    b.append(head, stats, el('p', 'ar-muted cu-pr-how', fmt('Tap Predict on a table that just started and pick the winner. Picks close after move {0}. A right pick earns {1} coins, and more for every right pick in a row.', mine.closesAfter || 12, mine.next || 20)));
    if (note) b.append(el('p', 'cu-pr-note', note));
  }

  // ---- watching a table ----------------------------------------------------------------------------
  function host() {
    let b = $('arPredict');
    const before = $('arEmotes');
    if (!b && before) { b = el('section', 'cu-pr-panel'); b.id = 'arPredict'; b.setAttribute('aria-live', 'polite'); before.parentNode.insertBefore(b, before); }
    return b;
  }
  function spectate(m) {
    lastSpec = m && m.predict ? m : null;
    const b = host();
    if (!b) return;
    if (!lastSpec) { b.hidden = true; b.replaceChildren(); return; }
    if (!mine) load();
    b.hidden = false; b.replaceChildren();
    const p = pickOf(m.id), crowd = m.predict.crowd || [], total = crowd.reduce((a, x) => a + x, 0);
    const head = el('div', 'cu-pr-head');
    head.append(el('strong', '', '🔮 ' + t(m.finished ? 'Prediction' : 'Who will win?')));
    if (total) head.append(el('small', '', total === 1 ? t('1 prediction') : fmt('{0} predictions', total)));
    b.append(head);
    // The crowd: how many picked each player (never who).
    const bars = el('div', 'cu-pr-bars');
    m.players.forEach((name, i) => {
      const share = total ? Math.round((crowd[i] || 0) * 100 / total) : 0;
      const line = el('div', 'cu-pr-bar' + (p?.pick === i ? ' mine' : '') + (m.finished && m.result?.winners?.includes(i) ? ' won' : ''));
      const label = el('span', 'cu-pr-bar-name'); label.append(user('span', '', name)); if (p?.pick === i) label.append(el('em', '', ' · ' + t('your pick')));
      const fill = el('i', 'cu-pr-fill'); fill.style.width = share + '%';
      line.append(label, el('span', 'cu-pr-track'), el('b', '', total ? share + '%' : ''));
      line.children[1].append(fill);
      if (!p && m.predict.open && !m.finished) { line.classList.add('pickable'); line.tabIndex = 0; line.setAttribute('role', 'button'); line.setAttribute('aria-label', fmt('Pick {0} to win', name)); line.onclick = () => pick(m.id, i); line.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(m.id, i); } }; }
      bars.append(line);
    });
    b.append(bars);
    let msg = '';
    if (p && p.result === 'right') msg = '✓ ' + fmt('You were right! +{0} coins are on their way.', p.coins);
    else if (p && p.result === 'wrong') msg = t('Not this time. Your streak starts again with the next right pick.');
    else if (p && p.result === 'void') msg = t('No winner to predict this time (a draw). Your streak is safe.');
    else if (p) msg = m.finished ? t('Checking the result…') : fmt('Good luck! A right pick earns {0} coins.', p.coins || mine?.next || 20);
    else if (m.finished) msg = t('This match is over.');
    else if (m.predict.open) msg = mine && mine.today >= mine.daily ? fmt('You made {0} predictions today. Come back tomorrow.', mine.daily) : fmt('Tap a player to pick the winner. A right pick earns {0} coins. Picks close after move {1}.', mine?.next || 20, m.predict.closesAfter || 12);
    else msg = t('Predictions for this table are closed. Find a table that just started in Live.');
    b.append(el('p', 'cu-pr-msg' + (p?.result === 'right' ? ' good' : ''), msg));
    if (note) b.append(el('p', 'cu-pr-note', note));
    // A watched match that just ended: read the result once.
    if (m.finished && p && !p.result && !b.dataset.checked) { b.dataset.checked = m.id; setTimeout(() => load(true), 800); }
    if (!m.finished) delete b.dataset.checked;
  }

  window.CUArenaPredict = { row, summary, spectate, load };
  if (!doc.querySelector('link[href^="predict.css"]')) { const l = doc.createElement('link'); l.rel = 'stylesheet'; l.href = 'predict.css?v=7121'; doc.head.append(l); }
  window.addEventListener('cu-auth-connection', () => load(true));
})();

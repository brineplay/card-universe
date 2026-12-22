// Card Universe 7.4: What's new (whats-new.html).
// Every release with its highlights, newest first, from whats-new-data.js
// (generated from README.txt and UPDATE_*.txt by dev/build-whats-new.cjs).
// Opening this page also counts as having seen the latest update, so the
// "new in this version" note on Home (help-notes.js) does not show again.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const t = s => (window.CardLocales && window.CardLocales.t ? window.CardLocales.t(s) : s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const SEEN = 'cu-whats-new-seen';
  const list = window.CU_UPDATES || [];
  const anchor = v => 'v' + v;

  function body(r) {
    return r.s.map(s => {
      let h = s.h ? `<h3>${esc(s.h)}</h3>` : '';
      if (s.n) h += `<p class="wn-note">${esc(s.n)}</p>`;
      let ul = [];
      const flush = () => { if (ul.length) { h += '<ul>' + ul.join('') + '</ul>'; ul = []; } };
      for (const [k, text] of s.b) {
        if (k === 'li') ul.push(`<li>${esc(text)}</li>`);
        else { flush(); h += `<p>${esc(text)}</p>`; }
      }
      flush();
      return h;
    }).join('');
  }
  function release(r, open) {
    return `<details class="wn-release" id="${esc(anchor(r.v))}"${open ? ' open' : ''}>
      <summary><span class="wn-v" data-no-translate>${esc(r.v)}</span><span class="wn-title"${r.t ? ' data-no-translate lang="en"' : ''}>${esc(r.t || t('Update'))}</span><span class="wn-arrow" aria-hidden="true">›</span></summary>
      <div class="wn-body" data-no-translate lang="en">${body(r)}</div>
    </details>`;
  }
  function render() {
    if (!list.length) { $('wnList').innerHTML = `<p class="sp-help">${esc(t('No release notes yet.'))}</p>`; return; }
    const wanted = decodeURIComponent(location.hash.slice(1));
    const recent = list.filter(r => Number(r.v.split('.')[0]) >= 6), older = list.filter(r => Number(r.v.split('.')[0]) < 6);
    let h = recent.map((r, i) => release(r, i === 0 || anchor(r.v) === wanted)).join('');
    if (older.length) h += `<h2 class="wn-older">${esc(t('Earlier versions'))}</h2>` + older.map(r => release(r, anchor(r.v) === wanted)).join('');
    $('wnList').innerHTML = h;
    $('wnCurrent').innerHTML = `<span>${esc(t('Your version'))}</span> <span data-no-translate>${esc(list[0].v)}</span>`;
    const lang = (window.CardLocales?.get?.() || document.documentElement.lang || 'en').slice(0, 2);
    $('wnLang').hidden = lang === 'en';
    if (wanted) document.getElementById(wanted)?.scrollIntoView({ block: 'start' });
    try { localStorage.setItem(SEEN, list[0].v); } catch (_) {}
  }
  render();
  // Versions that can still be played (the version archive, /v/ on the hosted site): a link on their release
  // and one to the list of every version. Nothing shows where the archive isn't served.
  fetch('/v/versions.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : [])).then(vs => {
    if (!Array.isArray(vs) || !vs.length) return;
    for (const x of vs) {
      const body = document.getElementById(anchor(x.full))?.querySelector('.wn-body');
      if (!body || !/^\d+\.\d+$/.test(x.v)) continue;
      const a = document.createElement('a');
      a.className = 'wn-play'; a.href = '/v/' + x.v + '/';
      a.textContent = t('Play this version') + ' →';
      body.prepend(a);
    }
    const all = document.createElement('a');
    all.className = 'wn-play wn-all'; all.href = '/v/';
    all.textContent = t('Play earlier versions') + ' →';
    $('wnList').before(all);
  }).catch(() => {});
  addEventListener('hashchange', () => {
    const el = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (el && el.tagName === 'DETAILS') { el.open = true; el.scrollIntoView({ block: 'start' }); }
  });
  // The language can change on this page (Menu › Language).
  addEventListener('app-language', e => { const lang = String(e.detail || window.CardLocales?.get?.() || 'en').slice(0, 2); $('wnLang').hidden = lang === 'en'; });
})();

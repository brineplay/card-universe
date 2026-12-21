// Card Universe 7.3 — championship art: division crests, trophies and the
// trophy cabinet. Used by championships.html, the Arena player profile and the
// own profile page (profile.html), where it adds the cabinet by itself
// (GET /v1/champ/me, owner rows only). Pure SVG, no images to download.
(() => {
  'use strict';
  if (window.CUChampArt) return;
  const t = s => (window.CardLocales && window.CardLocales.t ? window.CardLocales.t(s) : s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  // Division metals: light, main, deep, glow.
  const METAL = {
    bronze: ['#ffd2a1', '#c98a4b', '#6e4320', '#e0a064'],
    silver: ['#ffffff', '#c3ccd3', '#5d6872', '#dfe7ee'],
    gold: ['#fff1b8', '#e9be55', '#7a5513', '#ffd772'],
    champion: ['#e9fbff', '#8fd8f0', '#2c4f8a', '#b18cff'],
  };
  const DIV_NAME = { bronze: 'Bronze division', silver: 'Silver division', gold: 'Gold division', champion: 'Champion division' };
  const SHORT = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold', champion: 'Champion' };
  const PLACE = { 1: 'Champion', 2: 'Runner-up', 3: 'Semifinalist' };
  const placeName = p => p === 1 ? t('Champion') : p === 2 ? t('Runner-up') : p <= 4 ? t('Semifinalist') : p <= 8 ? t('Quarterfinalist') : t('Top 16');
  let serial = 0;
  const gid = () => 'cuch' + (++serial);

  function grad(id, m, vertical = true) {
    return `<linearGradient id="${id}" x1="0" y1="0" x2="${vertical ? 0 : 1}" y2="${vertical ? 1 : 0}"><stop offset="0" stop-color="${m[0]}"/><stop offset=".45" stop-color="${m[1]}"/><stop offset="1" stop-color="${m[2]}"/></linearGradient>`;
  }
  // A shield crest for a division (used in the hero, standings and bracket).
  function crest(div, size = 48) {
    const m = METAL[div] || METAL.bronze, g = gid();
    const gems = div === 'champion' ? `<path d="M32 17l6 8-6 9-6-9z" fill="${m[3]}" stroke="#fff" stroke-width="1" opacity=".95"/>` : '';
    const stars = { bronze: 1, silver: 2, gold: 3, champion: 0 }[div] || 0;
    let s = '';
    for (let i = 0; i < stars; i++) { const x = 32 + (i - (stars - 1) / 2) * 11; s += `<path d="M${x} 20l2.3 4.7 5.2.8-3.8 3.6.9 5.1-4.6-2.4-4.6 2.4.9-5.1-3.8-3.6 5.2-.8z" fill="${m[0]}" stroke="${m[2]}" stroke-width=".7"/>`; }
    return `<svg class="cu-champ-crest" viewBox="0 0 64 72" width="${size}" height="${Math.round(size * 1.125)}" role="img" aria-label="${esc(t(DIV_NAME[div] || div))}"><defs>${grad(g, m)}${grad(g + 'h', m, false)}</defs>`
      + `<path d="M32 3L58 12V36C58 52 46 63 32 69C18 63 6 52 6 36V12Z" fill="url(#${g})" stroke="${m[2]}" stroke-width="2"/>`
      + `<path d="M32 9L52 16V36C52 48 43 57 32 62C21 57 12 48 12 36V16Z" fill="#10231b" opacity=".55"/>`
      + `<path d="M18 44h28M20 50h24" stroke="url(#${g}h)" stroke-width="3" stroke-linecap="round"/>${s}${gems}</svg>`;
  }
  // A trophy cup for a place (1 big cup, 2 cup, 3 small cup), in the division metal.
  function trophy(div, place = 1, size = 72) {
    const m = METAL[div] || METAL.gold, g = gid();
    const k = place === 1 ? 1 : place === 2 ? 0.9 : 0.8;
    const label = (PLACE[place] ? t(PLACE[place]) : '#' + place) + ' · ' + t(DIV_NAME[div] || div);
    return `<svg class="cu-champ-trophy" viewBox="0 0 100 120" width="${size}" height="${Math.round(size * 1.2)}" role="img" aria-label="${esc(label)}"><defs>${grad(g, m)}${grad(g + 'h', m, false)}<radialGradient id="${g}r" cx=".5" cy=".35" r=".6"><stop offset="0" stop-color="${m[3]}" stop-opacity=".55"/><stop offset="1" stop-color="${m[3]}" stop-opacity="0"/></radialGradient></defs>`
      + `<circle cx="50" cy="44" r="46" fill="url(#${g}r)"/>`
      + `<g transform="translate(50 60) scale(${k}) translate(-50 -60)">`
      + `<path d="M24 20C8 20 8 46 30 52M76 20C92 20 92 46 70 52" fill="none" stroke="url(#${g}h)" stroke-width="6" stroke-linecap="round"/>`
      + `<path d="M22 12H78V30C78 52 64 64 50 66C36 64 22 52 22 30Z" fill="url(#${g}h)" stroke="${m[2]}" stroke-width="2"/>`
      + `<path d="M30 16H44V30C44 42 39 50 34 54C30 48 30 40 30 30Z" fill="#fff" opacity=".22"/>`
      + `<path d="M50 24l4 8.3 9.1 1.3-6.6 6.4 1.6 9-8.1-4.3-8.1 4.3 1.6-9-6.6-6.4 9.1-1.3z" fill="${m[0]}" stroke="${m[2]}" stroke-width="1"/>`
      + `<path d="M44 66H56V82H44Z" fill="url(#${g})" stroke="${m[2]}" stroke-width="1.5"/>`
      + `<path d="M30 84H70L74 98H26Z" fill="url(#${g}h)" stroke="${m[2]}" stroke-width="2"/>`
      + `<rect x="22" y="98" width="56" height="12" rx="3" fill="#2a1d10" stroke="${m[2]}" stroke-width="1.5"/>`
      + `<text x="50" y="107.5" text-anchor="middle" font-size="9" font-weight="800" font-family="system-ui,sans-serif" fill="${m[0]}">${place === 1 ? '★ 1 ★' : place}</text>`
      + `</g></svg>`;
  }
  function month(m) {
    try { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo - 1, 15)).toLocaleDateString(window.CardLocales?.get?.() || undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' }); }
    catch (_) { return m; }
  }
  const GAME = { 'durak-throw': 'Throw-in Durak', 'durak-transfer': 'Transfer Durak', classic: 'Classic UNO', eights: 'Crazy Eights', fish: 'Go Fish', nine: 'Devyatka', 101: '101', rummy: 'Rummy' };
  // The cabinet: shelves of trophies and the record. data = {trophies, entered, finals, titles, best}.
  function cabinet(data, opts = {}) {
    const d = data || { trophies: [] }, list = (d.trophies || []).slice(0, opts.max || 24);
    const stats = [[d.entered || 0, 'Championships'], [d.finals || 0, 'Finals'], [d.titles || 0, 'Titles']];
    const best = Number(d.best) > 0 ? `<p class="cu-champ-best">${esc(t('Best finish'))}: <b>${esc(placeName(Number(d.best)))}</b></p>` : '';
    const shelf = list.length
      ? `<div class="cu-champ-shelf" role="list">${list.map(x => `<figure role="listitem" class="cu-champ-cup cu-champ-${esc(x.division)}">${trophy(x.division, x.place, opts.size || 64)}<figcaption><b>${esc(PLACE[x.place] ? t(PLACE[x.place]) : '#' + x.place)}</b><small>${esc(t(GAME[x.game] || x.game))} · ${esc(month(x.month))}</small></figcaption></figure>`).join('')}</div>`
      : `<p class="cu-champ-empty">${esc(t(opts.self ? 'Reach the top 3 of a monthly championship to put a trophy here.' : 'No championship trophies yet.'))}</p>`;
    return `<div class="cu-champ-cabinet"><div class="cu-champ-stats">${stats.map(([n, k]) => `<span><b>${Number(n).toLocaleString()}</b><small>${esc(t(k))}</small></span>`).join('')}</div>${best}${shelf}</div>`;
  }
  const CSS = `.cu-champ-cabinet{display:grid;gap:10px}.cu-champ-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.cu-champ-stats span{background:#162a21;border:1px solid #3c5244;border-radius:12px;padding:9px 6px;text-align:center}.cu-champ-stats b{display:block;font-size:20px;color:#f2d68f}.cu-champ-stats small{color:#b4c6b7;font-size:12px}
.cu-champ-best{margin:0;color:#cfdccf;font-size:13px}.cu-champ-best b{color:#f2d68f}
.cu-champ-shelf{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:4px 8px;padding:12px 10px 6px;border-radius:16px;background:linear-gradient(#0000 calc(100% - 14px),#5a3d1f calc(100% - 14px),#3a2612),radial-gradient(ellipse at 50% 0,#2b4a39,#14241c 70%);border:1px solid #6b5a35;box-shadow:inset 0 -2px 0 #000a}
.cu-champ-cup{margin:0;display:grid;justify-items:center;text-align:center;gap:2px;padding-bottom:16px}.cu-champ-cup svg{filter:drop-shadow(0 4px 6px #0009);transition:transform .25s}.cu-champ-cup:hover svg{transform:translateY(-3px) scale(1.04)}
.cu-champ-cup figcaption b{display:block;font-size:12px;color:#f5f3e9}.cu-champ-cup figcaption small{display:block;font-size:11px;color:#b4c6b7;line-height:1.25}
.cu-champ-empty{margin:0;color:#b4c6b7;font-size:13px;line-height:1.5}
.ar-champ-link{display:flex;align-items:center;gap:12px;text-decoration:none;color:#f5f3e9!important;padding:13px 14px;margin:2px 0 12px;border-radius:14px;border:1px solid #c9a960;background:radial-gradient(ellipse at 90% 0,#6a5a2a,transparent 70%),linear-gradient(135deg,#2f4a35,#1c2f25);box-shadow:0 6px 16px #0005}.ar-champ-link>span{font-size:26px}.ar-champ-link div{display:grid;gap:3px;flex:1;min-width:0}.ar-champ-link b{color:#f6dfa6}.ar-champ-link small{font-size:12px;color:#c6d4c6}.ar-champ-link i{font-style:normal;font-size:26px;color:#e7ce95}.ar-champ-link:hover{border-color:#f2d28a}
@media (prefers-reduced-motion:reduce){.cu-champ-cup svg{transition:none}}`;
  function style() {
    if (document.getElementById('cuChampArtCss')) return;
    const s = document.createElement('style'); s.id = 'cuChampArtCss'; s.textContent = CSS; document.head.append(s);
  }
  style();
  window.CUChampArt = { crest, trophy, cabinet, month, placeName, METAL, DIV_NAME, SHORT, PLACE, GAME };

  // profile.html: the player's own cabinet below the stats, read through row-level security.
  if (/profile\.html$/.test(location.pathname) || document.querySelector('.cu-profile-shell')) {
    const mount = () => {
      const after = document.querySelector('main .stats');
      if (!after || document.getElementById('cuChampCabinet')) return null;
      const sec = document.createElement('section');
      sec.className = 'panel cu-champ-panel'; sec.id = 'cuChampCabinet'; sec.hidden = true;
      sec.innerHTML = `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px"><h2 style="margin:0">🏆 ${esc(t('Trophy cabinet'))}</h2><a href="championships.html">${esc(t('Championships'))} →</a></div><div id="cuChampCabinetBody" style="margin-top:12px"></div>`;
      after.after(sec);
      return sec;
    };
    const load = async () => {
      const sec = document.getElementById('cuChampCabinet') || mount();
      if (!sec || !window.CUCloud || !window.CARD_UNIVERSE_API?.url) return;
      let sdk = null;
      try { sdk = await window.CUCloud.connection; } catch (_) { sdk = null; }
      if (!sdk) return;
      sdk.A.onAuthStateChanged(sdk.auth, async u => {
        if (!u || !u.emailVerified) { sec.hidden = true; return; }
        try {
          const r = await sdk.api.call('GET', '/v1/champ/me');
          document.getElementById('cuChampCabinetBody').innerHTML = cabinet(r.data, { self: true });
          sec.hidden = false;
        } catch (_) { sec.hidden = true; }
      });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load); else load();
  }
})();

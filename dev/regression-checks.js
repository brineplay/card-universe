// Browser checks for individual fixes.
const { chromium, newPage, sleep , GUEST_CONFIG } = require('./lib');
const ok = (name, cond, extra = '') => console.log(cond ? 'PASS' : 'FAIL', name, extra);
const ORIG_BASE = process.env.BASE;
(async () => {
  if (!process.env.ONLYPOKER) {
  // B09: pages over plain HTTP on a LAN-style host (insecure context: no crypto.randomUUID)
  const lan = await chromium.launch({ args: ['--host-resolver-rules=MAP lan.test 127.0.0.1'] });
  process.env.BASE = 'http://lan.test:8080';
  delete require.cache[require.resolve('./lib')];
  const L = require('./lib');
  for (const pg of ['solitaire.html', 'library.html', 'uno.html', 'friend.html']) {
    const p = await L.newPage(lan, pg);
    await p.goto(L.BASE + '/' + pg);
    const secure = await p.evaluate(() => [window.isSecureContext, typeof crypto.randomUUID]);
    // click around a bit to trigger session/new-game paths
    for (let i = 0; i < 40; i++) { await p.evaluate(() => { const b = [...document.querySelectorAll('button,.card,[data-game]')].filter(e => !e.disabled && e.offsetWidth && !e.closest('nav') && !/reset|delete/i.test(e.textContent)); b.length && b[Math.random() * b.length | 0].click(); }).catch(() => {}); await sleep(60); if (!p.url().includes(pg)) await p.goto(L.BASE + '/' + pg); }
    ok(`B09 ${pg} works without crypto.randomUUID (secure=${secure[0]}, randomUUID=${secure[1]})`, !p.errors.length && !secure[0], p.errors.join(' ; ').slice(0, 300));
    await p.context().close();
  }
  await lan.close();

  }
  const browser = await chromium.launch();
  const BASE = ORIG_BASE || 'http://127.0.0.1:8080';
  // B10: UNO loads polish.css
  {
    const p = await newPage(browser, 'uno');
    await p.goto(BASE + '/uno.html');
    const css = await p.evaluate(() => [...document.styleSheets].some(s => (s.href || '').includes('polish.css')));
    ok('B10 UNO page loads polish.css', css);
    await p.context().close();
  }
  // B38: reduced motion default
  {
    const p = await newPage(browser, 'motion', { reducedMotion: 'reduce' });
    await p.goto(BASE + '/settings.html');
    const st = await p.evaluate(() => ({ cls: document.documentElement.className, data: JSON.stringify(document.documentElement.dataset), m: window.CUMotion ? JSON.stringify(Object.keys(window.CUMotion)) : null }));
    ok('B38 reduced-motion OS setting reflected', /reduce|calm|still|off/i.test(st.cls + st.data), JSON.stringify(st));
    await p.context().close();
  }
  // B31: profile save keeps economy/progress fields written by other tabs
  {
    const ctx = await browser.newContext();
    await ctx.route('**/*', r => { const u = r.request().url(); if (u.startsWith(BASE) && /\/account-config\.js(\?|$)/.test(u)) return r.fulfill({ status: 200, contentType: 'application/javascript', body: GUEST_CONFIG }); return u.startsWith(BASE) ? r.continue() : r.abort(); });
    const a = await ctx.newPage(), b = await ctx.newPage();
    await a.goto(BASE + '/profile.html'); await b.goto(BASE + '/index.html');
    await b.evaluate(() => { const p = JSON.parse(localStorage.getItem('cu-profile') || '{}'); p.games = 41; p.wins = 17; localStorage.setItem('cu-profile', JSON.stringify(p)); });
    // edit name on profile page and save
    const saved = await a.evaluate(() => {
      const inp = document.querySelector('input[type=text], #name, #profileName'); if (!inp) return 'no input';
      inp.value = 'Renamed'; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true }));
      const btn = [...document.querySelectorAll('button')].find(x => /save/i.test(x.textContent)); if (btn) btn.click(); else (inp.form && inp.form.requestSubmit());
      return 'ok';
    });
    await sleep(500);
    const prof = await a.evaluate(() => JSON.parse(localStorage.getItem('cu-profile') || '{}'));
    ok('B31 profile save keeps stats written by another tab', prof.games === 41 && prof.wins === 17, saved + ' ' + JSON.stringify({ name: prof.name, games: prof.games, wins: prof.wins }));
    await ctx.close();
  }
  // B11: poker Resume after spending all chips on the buy-in
  for (let attempt = 0; attempt < 8; attempt++) {
    const p = await newPage(browser, 'poker');
    p.on('dialog', d => d.accept());
    await p.goto(BASE + '/poker.html?shop=1'); await sleep(1000);
    const chipsMode = () => p.evaluate(() => { const b = document.querySelector('[data-mode="chips"]'); b && b.click(); });
    const packs = await p.$$eval('#pkPacks button', bs => bs.map(b => b.textContent.trim().slice(0, 40)));
    await p.evaluate(() => { document.querySelector('#pkPacks button').click(); });
    await sleep(800);
    const chips1 = await p.evaluate(() => CUPokerWallet.wallet().chips);
    await p.goto(BASE + '/poker.html'); await sleep(800); await chipsMode(); await sleep(200);
    const stacks = await p.$$eval('#pkStacks button', bs => bs.map(b => b.textContent.trim()));
    await p.evaluate(c => { const b = [...document.querySelectorAll('#pkStacks button')].find(x => x.textContent.replace(/\D/g, '') === String(c)); b && b.click(); }, chips1);
    await sleep(200);
    const startTxt = await p.$eval('#pkStart', e => e.textContent + (e.disabled ? ' (disabled)' : ''));
    await p.click('#pkStart').catch(() => {});
    await sleep(1500);
    const w = await p.evaluate(() => { const w = CUPokerWallet.wallet(); return { chips: w.chips, active: !!w.active }; });
    await p.reload(); await sleep(1000); await chipsMode(); await sleep(200);
    const after = await p.$eval('#pkStart', e => e.textContent + (e.disabled ? ' (disabled)' : ''));
    await p.click('#pkStart').catch(() => {}); await sleep(1000);
    const resumed = await p.$eval('#pkGame', e => !e.hidden && !!e.offsetWidth).catch(() => false);
    // Bots may all fold before the player's first turn (a real outcome since 6.1.1), which ends
    // the hand at once; that deal cannot test Resume, so try a fresh table.
    if (!w.active && attempt < 7) { await p.context().close(); continue; }
    ok('B11 poker Resume stays enabled after buying in with every chip', w.active && w.chips === 0 && /Resume/.test(after) && !/disabled/.test(after) && resumed, JSON.stringify({ packs, chips1, stacks, startTxt, w, after, resumed }));
    if (p.errors.length) console.log('   poker errors', p.errors);
    await p.context().close();
    break;
    }
  await browser.close();
})();

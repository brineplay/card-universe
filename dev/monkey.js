// Random-click monkey: hammers each page's controls and reports JS errors and stuck states.
const { chromium, newPage, sleep, BASE, OUT } = require('./lib');
const targets = (process.env.TARGETS || 'library.html,uno.html,solitaire.html,poker.html,friend.html,tutorial.html,club.html,profile.html,settings.html,party.html?game=hearts&solo=1,party.html?game=spades&solo=1,party.html?game=rummy&solo=1,party.html?game=president&solo=1,party.html?game=cheat&solo=1,party.html?game=101&solo=1,party.html?game=thousand&solo=1').split(',');
const CLICKS = Number(process.env.CLICKS || 500);
(async () => {
  const browser = await chromium.launch();
  for (const t of targets) {
    const p = await newPage(browser, t, { viewport: { width: 1200, height: 900 } });
    p.on('dialog', d => d.dismiss().catch(() => {}));
    await p.goto(BASE + '/' + t).catch(() => {});
    await sleep(800);
    let clicks = 0, navs = 0, seen = new Set();
    for (let i = 0; i < CLICKS; i++) {
      if (!p.url().startsWith(BASE + '/' + t.split('?')[0])) { navs++; await p.goto(BASE + '/' + t).catch(() => {}); await sleep(500); }
      const label = await p.evaluate(() => {
        const vis = e => { if (e.disabled) return false; const r = e.getBoundingClientRect(); if (!r.width || !r.height) return false; const s = getComputedStyle(e); return s.visibility !== 'hidden' && s.pointerEvents !== 'none' && r.bottom > 0 && r.top < innerHeight * 3; };
        const bad = e => e.closest('nav, .cu-nav, #lang, [data-nav], .bottom-nav') || (e.tagName === 'A' && e.getAttribute('href') && !e.getAttribute('href').startsWith('#')) || /reset|delete|sign out|log out|erase|выйти|удалить|сброс/i.test(e.textContent);
        const els = [...document.querySelectorAll('button, [role=button], .card, .legal, .tile, input[type=checkbox], select, [data-game], [data-mode], [onclick]')].filter(vis).filter(e => !bad(e));
        if (!els.length) return null;
        const dlg = document.querySelector('dialog[open]');
        const pool = dlg ? els.filter(e => dlg.contains(e)) : els;
        const e = (pool.length ? pool : els)[Math.random() * (pool.length || els.length) | 0];
        if (e.tagName === 'SELECT') { const o = e.options; if (o.length) { e.selectedIndex = Math.random() * o.length | 0; e.dispatchEvent(new Event('change', { bubbles: true })); } }
        else e.click();
        return (e.id || e.className || e.tagName).toString().slice(0, 30) + ':' + e.textContent.trim().slice(0, 20);
      }).catch(e => 'evalerr ' + e.message.slice(0, 60));
      if (label) { clicks++; seen.add(label); }
      await sleep(40 + Math.random() * 80);
    }
    console.log(t, p.errors.length ? 'ERRORS' : 'ok', `${clicks} clicks, ${seen.size} distinct controls, ${navs} navigations away`);
    for (const e of [...new Set(p.errors)].slice(0, 6)) console.log('   ', e.slice(0, 300));
    await p.screenshot({ path: `${OUT}/monkey-${t.replace(/[^a-z0-9]/gi, '_')}.png` });
    await p.context().close();
  }
  await browser.close();
})();

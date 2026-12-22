// Load every page on desktop and phone; report page errors and horizontal overflow.
const { chromium, newPage, sleep, BASE, OUT } = require('./lib');
const pagesList = ['index', 'library', 'friend', 'uno', 'solitaire', 'poker', 'party', 'arena', 'club', 'puzzles', 'pass', 'clubs', 'championships', 'profile', 'settings', 'tutorial', 'magic', 'review', 'history', 'friends', 'replay', 'account', 'admin', 'support', 'whats-new', 'holiday', 'custom', 'career', 'challenges', 'lounge', 'story'];
(async () => {
  const browser = await chromium.launch();
  for (const [label, opts] of [['desktop', { viewport: { width: 1280, height: 900 } }], ['phone', { viewport: { width: 375, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }]]) {
    for (const name of pagesList) {
      const p = await newPage(browser, name + '/' + label, opts);
      await p.goto(BASE + '/' + name + '.html', { waitUntil: 'load' }).catch(e => p.errors.push('goto ' + e.message));
      await sleep(1500);
      const ov = await p.evaluate(() => {
        const w = document.documentElement.clientWidth;
        const off = [...document.querySelectorAll('body *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.right > w + 2 && getComputedStyle(e).position !== 'fixed'; }).slice(0, 4).map(e => e.tagName + (e.id ? '#' + e.id : '') + '.' + String(e.className).slice(0, 30));
        return { sw: document.documentElement.scrollWidth, w, off };
      });
      const over = ov.sw > ov.w + 1;
      console.log(label, name, p.errors.length ? 'ERR ' + p.errors.join(' ; ').slice(0, 400) : 'ok', over ? `OVERFLOW ${ov.sw}>${ov.w} ${ov.off.join(',')}` : '');
      if (label === 'phone') await p.screenshot({ path: `${OUT}/${name}-phone.png` });
      await p.context().close();
    }
  }
  await browser.close();
})();

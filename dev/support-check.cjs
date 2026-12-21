// 7.4 Help & feedback and What's new without an account server (guest-only
// copies of the site, offline): the What's new data matches the release notes,
// every page renders on phone and desktop without errors or sideways scrolling,
// the form explains that sending isn't available and keeps the draft, the Menu
// and Settings link both pages, and the Home note shows once after an update.
// The server side and the full flow with replies: backend/test/support.test.js
// and backend/test/e2e/support.e2e.cjs.
// Run: node dev/support-check.cjs (BASE=http://127.0.0.1:<port> for a static server on this checkout)
const { execFileSync } = require('child_process');
const path = require('path');
const { chromium, newPage, sleep, BASE } = require('./lib');

let failures = 0, checks = 0;
const ok = (cond, msg) => { checks++; if (!cond) { failures++; console.log('  FAIL', msg); } };

(async () => {
  // The generated data is current.
  try { execFileSync(process.execPath, [path.join(__dirname, 'build-whats-new.cjs'), '--check'], { stdio: 'pipe' }); ok(true); }
  catch (e) { ok(false, 'whats-new data out of date: ' + String(e.stderr || e.message).trim()); }
  const { build } = require('./build-whats-new.cjs');
  const list = build();
  ok(list.length >= 40, 'at least 40 releases, got ' + list.length);
  ok(list.every((r, i) => i === 0 || r.v !== list[i - 1].v), 'versions are unique');
  const text = JSON.stringify(list);
  ok(!/@[a-z0-9-]+\.[a-z]{2,}/i.test(text), 'no email addresses in player release notes');
  ok(!/GitHub Pages|firestore\.rules|Firebase Console|node db\/migrate/i.test(text), 'no install or hosting steps');
  ok(!/requested by|reported by/i.test(text), 'no request credits');

  const browser = await chromium.launch();
  const sizes = [['phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }], ['desktop', { viewport: { width: 1280, height: 900 } }]];
  for (const [label, opts] of sizes) {
    for (const name of ['support.html', 'support.html#mine', 'whats-new.html']) {
      const p = await newPage(browser, name + '/' + label, opts);
      await p.goto(BASE + '/' + name);
      await sleep(1200);
      const ov = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      ok(ov <= 1, `${name} ${label}: sideways scroll ${ov}px`);
      if (name === 'whats-new.html') {
        ok(await p.$$eval('.wn-release', l => l.length) === list.length, 'every release listed');
        ok(await p.$eval('.wn-release[open] .wn-v', e => e.textContent) === list[0].v, 'latest release open');
        ok(await p.evaluate(() => localStorage.getItem('cu-whats-new-seen')) === list[0].v, 'opening What’s new counts as seen');
      }
      if (name === 'support.html') {
        ok(await p.$$eval('#spInfo div', l => l.length) >= 5, 'device info shown before sending');
        await p.evaluate(() => { const s = document.getElementById('spCategory'); s.value = 'app'; s.dispatchEvent(new Event('change', { bubbles: true })); });
        await p.fill('#spText', 'The sound stays on after I switch it off in Settings.');
        await p.click('#spSend');
        await sleep(300);
        ok(/isn’t available/.test(await p.textContent('#spStatus')), 'guest-only copy explains that sending is not available');
        await sleep(400);
        ok(/sound stays on/.test(await p.evaluate(() => localStorage.getItem('cu-support-draft') || '')), 'draft kept on the device');
        await p.evaluate(() => localStorage.removeItem('cu-support-draft'));
      }
      if (name === 'support.html#mine') ok(!(await p.$('#spMine').then(e => e.evaluate(x => x.hidden))), 'My reports tab opens from the link');
      ok(p.errors.length === 0, `${name} ${label}: ${p.errors.join('; ')}`);
      await p.context().close();
    }
  }

  // Menu sheet and Settings link both pages.
  const m = await newPage(browser, 'menu', sizes[0][1]);
  await m.goto(BASE + '/settings.html');
  await sleep(800);
  ok(!!(await m.$('a.cu-setting-row[href="support.html"]')) && !!(await m.$('a.cu-setting-row[href="whats-new.html"]')), 'Settings links both pages');
  await m.evaluate(() => localStorage.setItem('cu-support-unread', JSON.stringify({ n: 2, has: true, at: Date.now() })));
  await m.reload(); await sleep(800);
  ok(/replied to your reports/.test(await m.textContent('#cuSupportNote')), 'Settings shows unread replies');
  await m.tap('#cuBottomNav [data-tab=menu]');
  await m.waitForSelector('.cu-menu-tile[href="support.html"]');
  ok(!!(await m.$('.cu-menu-tile[href="whats-new.html"]')), 'Menu has What’s new');
  ok((await m.textContent('.cu-menu-tile[href="support.html"] .cu-menu-badge').catch(() => '')) === '2', 'Menu badge shows unread replies');
  ok(m.errors.length === 0, 'menu: ' + m.errors.join('; '));
  await m.context().close();

  // The Home note: once after an update, never for a new player.
  const h = await newPage(browser, 'home', sizes[0][1]);
  await h.goto(BASE + '/index.html');
  await h.evaluate(() => { localStorage.setItem('cu-app-tour-v1', JSON.stringify({ v: 1, done: '2026-01-01' })); localStorage.setItem('cu-whats-new-seen', '7.0.0'); });
  await h.reload();
  await h.waitForSelector('.cu-help-note[data-kind=update]', { timeout: 8000 }).catch(() => {});
  ok(!!(await h.$('.cu-help-note[data-kind=update]')), 'update note shows after an update');
  await h.click('.cu-help-note .later').catch(() => {});
  await h.reload(); await sleep(3000);
  ok(!(await h.$('.cu-help-note')), 'update note shows only once');
  ok(h.errors.length === 0, 'home: ' + h.errors.join('; '));
  await h.context().close();
  const n = await newPage(browser, 'new player', sizes[0][1]);
  await n.goto(BASE + '/index.html'); await sleep(3000);
  ok(!(await n.$('.cu-help-note[data-kind=update]')), 'a new player gets no update note');
  await n.context().close();

  await browser.close();
  console.log(`support-check: ${checks - failures}/${checks} checks passed`);
  process.exit(failures ? 1 : 0);
})();

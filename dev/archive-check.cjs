#!/usr/bin/env node
// Version archive check: older versions at /v/<version>/ open and play, and never touch the real game.
// Runs against backend/web/serve.js (start it first, or pass BASE):
//   PORT=8098 node backend/web/serve.js &   BASE=http://127.0.0.1:8098 node dev/archive-check.cjs
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = process.env.BASE || 'http://127.0.0.1:8098';
const ONLYV = process.env.ONLYV; const versions = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'v', 'versions.json'), 'utf8')).filter(x => !ONLYV || x.v === ONLYV);
const PAGES = ['index', 'library', 'settings', 'profile', 'uno', 'solitaire', 'party', 'poker', 'tutorial', 'puzzles'];
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? ' — ' + info : '')); if (!cond) fails++; };

(async () => {
  const browser = await chromium.launch();
  for (const vp of [{ label: 'phone', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, { label: 'desktop', viewport: { width: 1280, height: 860 } }]) {
    const ctx = await browser.newContext(vp);
    const errors = [];
    ctx.on('page', p => p.on('pageerror', e => errors.push(p.url() + ': ' + e.message)));
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(page.url() + ': ' + e.message));
    // The real game first: a save with known coins and the live service worker.
    await page.goto(BASE + '/index.html');
    await page.evaluate(() => {
      const e = JSON.parse(localStorage.getItem('cu-economy-v1') || '{}');
      e.coins = 4321;
      localStorage.setItem('cu-economy-v1', JSON.stringify(e));
      localStorage.setItem('cu-real-check', 'real');
    });
    await page.waitForTimeout(1000);
    // The live service worker installs the whole offline copy first: wait until it is active.
    for (let i = 0; i < 120 && !(await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.active)); i++) await page.waitForTimeout(500);
    const real = () => page.evaluate(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (!k.startsWith('cu-archive-')) o[k] = localStorage.getItem(k); } return o; });
    const before = await real();
    const sw = () => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map(r => new URL(r.scope).pathname + ':' + (r.active && new URL(r.active.scriptURL).pathname)).join(','));
    const swBefore = await sw();
    ok(vp.label + ': live service worker installed', /\/sw\.js/.test(swBefore), swBefore);

    await page.goto(BASE + '/v/');
    await page.waitForSelector('#list li:nth-child(' + (versions.length + 1) + ')');
    const listed = await page.$$eval('#list li a', as => as.map(a => a.getAttribute('href')));
    ok(vp.label + ': /v/ lists the newest version and every archived one', listed.length === versions.length + 1 && listed[0] === '/', listed.join(' '));

    for (const v of versions) {
      for (const name of PAGES) {
        const before = errors.length;
        const res = await page.goto(`${BASE}/v/${v.v}/${name}.html`).catch(e => null);
        if (!res || res.status() === 404) continue; // that version had no such page
        await page.waitForTimeout(900);
        const st = await page.evaluate(() => ({
          badge: !!document.getElementById('cuArchiveBadge'),
          over: document.documentElement.scrollWidth - innerWidth,
          ls: localStorage.getItem('cu-real-check'),
        }));
        ok(`${vp.label} ${v.full} ${name}: opens without errors, badge shown, own saved data`, errors.length === before && st.badge && st.ls === null && st.over <= 1, errors.slice(before).join(' | ').slice(0, 300) + (st.over > 1 ? ' overflow ' + st.over : ''));
      }
      // Play: earn something in the archive and check it stays there.
      await page.goto(`${BASE}/v/${v.v}/index.html`);
      await page.evaluate(() => { const e = JSON.parse(localStorage.getItem('cu-economy-v1') || '{}'); e.coins = 99999; localStorage.setItem('cu-economy-v1', JSON.stringify(e)); });
      const seen = await page.evaluate(() => JSON.parse(localStorage.getItem('cu-economy-v1')).coins);
      ok(`${vp.label} ${v.full}: the archive keeps its own coins`, seen === 99999);
      const regs = await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map(r => new URL(r.scope).pathname));
      ok(`${vp.label} ${v.full}: no service worker of its own`, !regs.some(s => s.startsWith('/v/')), regs.join(','));
    }

    await page.goto(BASE + '/index.html');
    await page.waitForTimeout(1500);
    const after = await real();
    const changed = Object.keys({ ...before, ...after }).filter(k => before[k] !== after[k] && !/^cu-(whats-new-seen|daily|quest|support)|tour|last|visit|stat/i.test(k));
    ok(vp.label + ': the real save is untouched (coins still 4321)', JSON.parse(after['cu-economy-v1']).coins === 4321 && after['cu-real-check'] === 'real', 'coins ' + JSON.parse(after['cu-economy-v1']).coins + ' check ' + after['cu-real-check'] + ' changed ' + changed.join(','));
    ok(vp.label + ': the live service worker is still the same', (await sw()) === swBefore, await sw());
    await ctx.close();
  }
  await browser.close();
  console.log(fails ? `${fails} check(s) failed` : 'all checks passed');
  process.exit(fails ? 1 : 0);
})();

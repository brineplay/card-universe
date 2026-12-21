#!/usr/bin/env node
// 7.5.2: Settings → Without internet → "Keep everything on this device" (offline-all.js, sw.js 'cu-keep-all').
// Serves this working tree, opens Settings with the service worker, taps Keep and waits until it says that
// everything is kept; then, offline, every card design and every language pack must load from the device.
//   node dev/offline-all-check.cjs [screenshot.png]
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const http = require('http');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? ' — ' + info : '')); if (!cond) fails++; };

(async () => {
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    // No account server and no move to the live address: this checks the device side only.
    if (p === '/account-config.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end('window.CARD_UNIVERSE_API={};'); }
    const file = path.join(ROOT, p.endsWith('/') ? p + 'index.html' : p);
    if (!file.startsWith(ROOT) || file.includes(path.sep + 'backend' + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    await page.goto(base + 'settings.html');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.waitForSelector('#cuOfflineGroup #cuOfflineKeep');
    const row = await page.evaluate(() => {
      const g = document.getElementById('cuOfflineGroup');
      return { title: g.querySelector('h2').textContent, name: g.querySelector('strong').textContent, text: document.getElementById('cuOfflineState').textContent, button: document.getElementById('cuOfflineKeep').textContent, beforeHelp: g.nextElementSibling && g.nextElementSibling.querySelector('h2')?.textContent };
    });
    ok('the row is in Settings, above Help', row.title === 'Without internet' && row.beforeHelp === 'Help', JSON.stringify(row));
    ok('it says what it keeps and how big it is', /every card design and every language/i.test(row.text) && /38 MB/.test(row.text), row.text);
    await page.click('#cuOfflineKeep');
    await page.waitForFunction(() => /Everything is kept/.test(document.getElementById('cuOfflineState').textContent), null, { timeout: 120000 });
    ok('done: it says everything is kept and the button shows ✓', (await page.textContent('#cuOfflineKeep')) === '✓');
    if (process.argv[2]) { await page.locator('#cuOfflineGroup').scrollIntoViewIfNeeded(); await page.screenshot({ path: process.argv[2] }); }
    // Opening Settings again: it still says everything is kept (the service worker counts what it has).
    await page.reload();
    await page.waitForFunction(() => /Everything is kept/.test(document.getElementById('cuOfflineState')?.textContent || ''), null, { timeout: 20000 });
    ok('opened again: still everything kept', true);
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const v = /const CACHE='uno-universe-v([\d.]+)'/.exec(sw)[1].replace(/\D/g, '');
    const art = [...new Set([...sw.matchAll(/"\.\/([\w-]+\.webp)"/g)].map(m => m[1]))].filter(f => !f.startsWith('cu-texture-'));
    const langs = fs.readdirSync(path.join(ROOT, 'lang')).filter(f => /^[a-z]{2}\.js$/.test(f)).map(f => `lang/${f}?v=${v}`);
    await ctx.setOffline(true);
    const missing = await page.evaluate(async (files) => {
      const out = [];
      for (const f of files) { try { const r = await fetch(f); if (!r.ok) out.push(f + ' ' + r.status); } catch (e) { out.push(f + ' ' + e.message); } }
      return out;
    }, [...art, ...langs]);
    ok(`offline: all ${art.length} card designs and ${langs.length} language packs load from the device`, missing.length === 0, missing.slice(0, 5).join(', '));
    ok('no page errors', errors.length === 0, errors.join(' | '));
  } finally {
    await browser.close();
    server.close();
  }
  console.log(fails ? `${fails} check(s) failed` : 'all checks passed');
  process.exit(fails ? 1 : 0);
})();

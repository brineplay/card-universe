#!/usr/bin/env node
// Offline players get the newest version they have opened (7.4.2 fix).
// From 6.9.0 to 7.4.1 sw.js listed locales.js twice. cache.addAll() rejects a list with a repeated file, so the
// new service worker never installed and a phone that went offline kept opening 6.8.1, the last version
// whose service worker did install. This check replays that on a local copy:
//   1. open 6.8.1 (its service worker installs), 2. open 7.1.5 online (shows 7.1.5, offline still 6.8.1),
//   3. open this working tree online, then offline: it must show this version.
// It also checks that sw.js lists every file once and that every listed file exists.
//   node dev/offline-update-check.cjs
'use strict';
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OLD = [['6.8.1', '645ef1d'], ['7.1.5', '103997e50ee33926bd2baf6f99afaac7bf717ef4']];
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? ' — ' + info : '')); if (!cond) fails++; };

function swAssets(dir) {
  const lines = fs.readFileSync(path.join(dir, 'sw.js'), 'utf8').split('\n');
  const i = lines.findIndex(l => l.startsWith('const CORE'));
  return new Function(lines.slice(0, i).join('\n') + '\n;return ASSETS;')();
}

(async () => {
  const assets = swAssets(ROOT);
  const dups = assets.filter((a, i) => assets.indexOf(a) !== i);
  const missing = assets.filter(a => a !== './' && !fs.existsSync(path.join(ROOT, a.replace(/\?.*$/, ''))));
  ok('sw.js lists every file once', !dups.length, dups.join(', '));
  ok('every file sw.js lists exists', !missing.length, missing.join(', '));

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cu-offline-'));
  const roots = OLD.map(([v, ref]) => {
    const dir = path.join(tmp, v);
    fs.mkdirSync(dir);
    execFileSync('sh', ['-c', `git -C "${ROOT}" archive ${ref} | tar -x -C "${dir}"`]);
    return [v, dir];
  });
  const version = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').match(/VERSION ([0-9.]+)/)[1];
  roots.push([version, ROOT]);

  let root = roots[0][1];
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.txt': 'text/plain' };
  const server = http.createServer((q, r) => {
    let p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    if (p === '/account-config.js') { r.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-cache' }); return r.end('window.CARD_UNIVERSE_API={"url":"","home":""};'); }
    fs.readFile(path.join(root, p), (e, d) => {
      if (e) { r.writeHead(404); return r.end(); }
      r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', 'cache-control': p.endsWith('.html') || p === '/sw.js' ? 'no-cache' : 'public, max-age=3600' });
      r.end(d);
    });
  }).listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  const URL_ = `http://127.0.0.1:${server.address().port}/index.html`;

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const shown = () => page.evaluate(() => (document.body.innerText.match(/VERSION\s*([0-9.]+)/i) || [])[1] || '(nothing)').catch(() => '(nothing)');
  const settle = async () => {
    await page.waitForTimeout(1500);
    await page.evaluate(async () => {
      const r = await navigator.serviceWorker.getRegistration();
      const w = r && (r.installing || r.waiting);
      if (w) await new Promise(res => { w.addEventListener('statechange', () => { if (w.state === 'activated' || w.state === 'redundant') res(); }); setTimeout(res, 20000); });
    }).catch(() => {});
    await page.waitForTimeout(1000);
  };
  try {
    for (const [v, dir] of roots) {
      root = dir;
      await ctx.setOffline(false);
      await page.goto(URL_);
      await settle();
      await page.reload();
      await settle();
      const online = await shown();
      await ctx.setOffline(true);
      await page.reload().catch(() => {});
      await page.waitForTimeout(1500);
      const offline = await shown();
      console.log(`  ${v}: online ${online}, offline ${offline}`);
      if (dir === ROOT) {
        ok('online shows this version', online === version, online);
        ok('offline shows this version after an update from 7.1.5', offline === version, offline);
      }
    }
  } finally {
    await browser.close();
    server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log(fails ? `${fails} check(s) failed` : 'all checks passed');
  process.exit(fails ? 1 : 0);
})();

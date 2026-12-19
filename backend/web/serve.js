'use strict';
// Serves the game's static files for a hosted preview (for example on Railway),
// pointed at a Card Universe API by CU_API_URL. The public GitHub Pages site
// does not use this file.
//
//   CU_API_URL=https://api.example.com PORT=8080 node backend/web/serve.js
//
// The preview is hidden from search engines: every response carries
// X-Robots-Tag and each HTML page has a robots noindex meta tag. robots.txt
// deliberately allows crawling, because a blocked page's noindex is never seen. Server code (backend/, dev/) and dotfiles are never served.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const PORT = Number(process.env.PORT) || 8080;
const API_URL = process.env.CU_API_URL || '';
const NOINDEX = 'noindex, nofollow, noarchive, nosnippet, noimageindex';
const BLOCKED = /^\/(backend|dev|node_modules)(\/|$)|\/\./;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg', '.woff2': 'font/woff2',
};

function send(res, status, type, body, extra = {}) {
  res.writeHead(status, {
    'content-type': type,
    'x-robots-tag': NOINDEX,
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    ...extra,
  });
  res.end(body);
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'text/plain', 'Method not allowed');
  // www.example.com -> example.com, keeping the path, so players have one address (and one set of saved data).
  const host = String(req.headers.host || '').toLowerCase();
  if (/^www\.[a-z0-9.-]+$/.test(host) && !host.endsWith('.railway.app')) {
    return send(res, 301, 'text/plain', 'Moved', { location: 'https://' + host.slice(4) + req.url, 'cache-control': 'public, max-age=3600' });
  }
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return send(res, 400, 'text/plain', 'Bad request'); }
  // No Disallow: crawlers must be able to fetch pages to see the noindex.
  if (p === '/robots.txt') return send(res, 200, TYPES['.txt'], 'User-agent: *\nAllow: /\n');
  if (p === '/healthz') return send(res, 200, 'text/plain', 'ok');
  if (p === '/account-config.js') {
    return send(res, 200, TYPES['.js'], `window.CARD_UNIVERSE_API = ${JSON.stringify({ url: API_URL })};\n`, { 'cache-control': 'no-cache' });
  }
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(ROOT, p);
  if (BLOCKED.test(p) || !file.startsWith(ROOT + path.sep)) return send(res, 404, 'text/plain', 'Not found');
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'text/plain', 'Not found');
    const ext = path.extname(file).toLowerCase();
    const type = TYPES[ext] || 'application/octet-stream';
    const cache = ext === '.html' || p === '/sw.js' ? 'no-cache' : 'public, max-age=3600';
    if (ext === '.html') {
      fs.readFile(file, 'utf8', (e, text) => {
        if (e) return send(res, 500, 'text/plain', 'Error');
        const html = /<meta name="robots"/i.test(text) ? text : text.replace(/<head([^>]*)>/i, `<head$1><meta name="robots" content="${NOINDEX}">`);
        send(res, 200, type, req.method === 'HEAD' ? '' : html, { 'cache-control': cache });
      });
      return;
    }
    res.writeHead(200, { 'content-type': type, 'content-length': st.size, 'cache-control': cache, 'x-robots-tag': NOINDEX, 'x-content-type-options': 'nosniff' });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
});

server.listen(PORT, () => console.log(`Card Universe preview on ${PORT}, API ${API_URL || '(none: guest only)'}`));

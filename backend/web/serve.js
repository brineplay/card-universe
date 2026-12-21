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

// Version archive (/v/): older releases stay playable at /v/<version>/, built by dev/build-archive.cjs.
// v/<version>/files.json maps each path to a file in v/_blobs/. Every archived page gets v/guard.js first
// (its own saved data, no service worker, an "older version" badge) and a guest account config, so an
// older version can never change a player's real game, account or Arena rating.
const ARCHIVE = path.join(ROOT, 'v');
const archive = new Map();
function archived(v) {
  if (!archive.has(v)) {
    let files = null;
    try { files = JSON.parse(fs.readFileSync(path.join(ARCHIVE, v, 'files.json'), 'utf8')); } catch {}
    archive.set(v, files);
  }
  return archive.get(v);
}
let LATEST = '';
try { LATEST = (fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').match(/VERSION ([0-9]+\.[0-9]+)/) || [])[1] || ''; } catch {}
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

function serveArchive(req, res, p) {
  if (p === '/v') return send(res, 301, 'text/plain', 'Moved', { location: '/v/' });
  if (p === '/v/guard.js' || p === '/v/versions.json' || p === '/v/' || p === '/v/index.html') return false; // plain files in v/
  const m = p.match(/^\/v\/(\d+\.\d+)(\/.*)?$/);
  if (!m) return send(res, 404, 'text/plain', 'Not found'), true;
  const [, v, rest] = m;
  if (v === LATEST) return send(res, 302, 'text/plain', 'Moved', { location: '/' + (rest || '/').slice(1) }), true;
  const files = archived(v);
  if (!files) return send(res, 404, 'text/plain', 'Not found'), true;
  if (!rest) return send(res, 301, 'text/plain', 'Moved', { location: `/v/${v}/` }), true;
  let rel = rest.slice(1);
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  if (rel === 'account-config.js') {
    return send(res, 200, TYPES['.js'], 'window.CARD_UNIVERSE_API = {"url": "", "home": ""};\n', { 'cache-control': 'no-cache' }), true;
  }
  const blob = rel !== 'sw.js' && Object.prototype.hasOwnProperty.call(files, rel) && files[rel];
  if (!blob || !/^[0-9a-f]{40}\.[a-z0-9]+$/i.test(blob)) return send(res, 404, 'text/plain', 'Not found'), true;
  const file = path.join(ARCHIVE, '_blobs', blob);
  const ext = path.extname(rel).toLowerCase();
  const type = TYPES[ext] || 'application/octet-stream';
  if (ext === '.html') {
    fs.readFile(file, 'utf8', (e, text) => {
      if (e) return send(res, 500, 'text/plain', 'Error');
      const full = (text.match(/VERSION ([0-9.]+)/) || [])[1] || v;
      const guard = `<meta name="robots" content="${NOINDEX}"><script src="/v/guard.js" data-v="${esc(v)}" data-full="${esc(full)}"></script>`;
      const html = text.replace(/<meta name="robots"[^>]*>/i, '').replace(/<head([^>]*)>/i, `<head$1>${guard}`).replace(/<link rel="manifest"[^>]*>/gi, '');
      send(res, 200, type, req.method === 'HEAD' ? '' : html, { 'cache-control': 'no-cache' });
    });
    return true;
  }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'text/plain', 'Not found');
    // Archived files never change, but their names do not say so (old ?v= queries): cache for a day.
    res.writeHead(200, { 'content-type': type, 'content-length': st.size, 'cache-control': 'public, max-age=86400', 'x-robots-tag': NOINDEX, 'x-content-type-options': 'nosniff' });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
  return true;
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
  if ((p === '/v' || p.startsWith('/v/')) && serveArchive(req, res, p) !== false) return;
  if (p.startsWith('/v/_blobs/') || /^\/v\/[^/]+\/files\.json$/.test(p)) return send(res, 404, 'text/plain', 'Not found');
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

#!/usr/bin/env node
// Builds the version archive: older releases that stay playable at /v/<version>/ on the hosted site
// (backend/web/serve.js serves them; the newest release is always the main site).
//
//   node dev/build-archive.cjs            writes v/<version>/files.json, v/_blobs/ and v/versions.json
//   node dev/build-archive.cjs --check    exits 1 if the archive is out of date
//
// Each archived version is taken from git exactly as it was released, with two changes so that it can
// never touch a player's real game:
//  - online party and friend rooms get their own room-name prefix, so an archived version never joins a
//    room on the current version (their messages would not match);
//  - nothing else is patched here: serve.js adds v/guard.js to every archived page, which keeps the
//    archive's saved data apart from the real save, turns off the account server and the service worker,
//    and shows the "older version" badge.
//
// Files are stored once by content in v/_blobs/ (most images are the same in every version) and each
// version's files.json maps its paths to those blobs. To archive another release, add it to VERSIONS.
'use strict';
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'v');
const BLOBS = path.join(OUT, '_blobs');

// Newest last. `title` is the headline of the minor release; `ref` is the exact released commit.
const VERSIONS = [
  { v: '7.0', full: '7.0.0', ref: '2ea9062549cf15a297f6cf695b63888ce4db4a25', title: 'Community & seasons: daily puzzles, player clubs and a free season pass' },
  { v: '7.1', full: '7.1.5', ref: '103997e50ee33926bd2baf6f99afaac7bf717ef4', title: 'Coach Max 2.0 and easier phone navigation' },
  { v: '7.2', full: '7.2.0', ref: 'c5d81a8ab2d4e1efdb61dbeabff20cf2727ed602', title: 'Eight new games and smarter bots' },
  { v: '7.3', full: '7.3.0', ref: 'f43075513e0a760584b3cbb95bdbe6afe5315793', title: 'Championships, friends 2.0 and rarities' },
  { v: '7.4', full: '7.4.2', ref: 'b9288a8dad3a48db3eff3cf21a06e4dd8ad73f63', title: 'Custom games, mystery boxes and card packs' },
  { v: '7.5', full: '7.5.3', ref: '6dd4142b968fbd4f38ecd4c56ab6128bd8f9fda7', title: 'Play with friends nearby, and no limits without internet' },
  { v: '7.6', full: '7.6.3', ref: '091daf5986d45868eb6510c0defe347365aa2e46', title: 'Bug fixes, improvements and admin tools' },
  { v: '7.7', full: '7.7.1', ref: '7cc51690e3d3d727f2c3479ceddc381bfd3bc36b', title: 'Card magic with Coach Max' },
];

// Only the game itself is archived: no server code, dev tools, docs or release notes.
const SKIP = /^(backend|dev|docs|v|\.github)\/|^(UPDATE_[\d_]+\.txt|README\.txt|firebase\.json|firestore\.rules|_config\.yml|\.[^/]*)$|\.md$/;
const ROOM = /card-universe-brineplay-/g;

const git = (...a) => execFileSync('git', a, { cwd: ROOT, maxBuffer: 1 << 30 });

function build() {
  const blobs = new Map();
  const manifests = {};
  for (const r of VERSIONS) {
    const files = {};
    const list = git('ls-tree', '-r', '-z', r.ref).toString().split('\0').filter(Boolean);
    for (const line of list) {
      const [meta, p] = line.split('\t');
      const [mode, type, sha] = meta.split(' ');
      if (type !== 'blob' || mode === '120000' || SKIP.test(p)) continue;
      let data = git('cat-file', 'blob', sha);
      if (/\.(js|html)$/.test(p) && data.includes('card-universe-brineplay-')) {
        data = Buffer.from(data.toString('utf8').replace(ROOM, 'card-universe-brineplay-archive' + r.v.replace('.', '') + '-'));
      }
      const name = crypto.createHash('sha1').update(data).digest('hex') + (path.extname(p) || '.bin');
      blobs.set(name, data);
      files[p] = name;
    }
    if (!files['index.html']) throw new Error(r.full + ': no index.html at ' + r.ref);
    manifests[r.v] = files;
  }
  const versions = VERSIONS.map(({ v, full, title }) => ({ v, full, title }));
  return { blobs, manifests, versions };
}

const json = x => JSON.stringify(x, null, 1) + '\n';

function main() {
  const { blobs, manifests, versions } = build();
  const want = new Map([[path.join(OUT, 'versions.json'), json(versions)]]);
  for (const [v, files] of Object.entries(manifests)) want.set(path.join(OUT, v, 'files.json'), json(files));
  const have = fs.existsSync(BLOBS) ? new Set(fs.readdirSync(BLOBS)) : new Set();
  if (process.argv.includes('--check')) {
    const stale = [...want].filter(([f, t]) => !fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== t).map(([f]) => path.relative(ROOT, f));
    const missing = [...blobs.keys()].filter(b => !have.has(b));
    const extra = [...have].filter(b => !blobs.has(b));
    if (stale.length || missing.length || extra.length) {
      console.error('Version archive is out of date:', { stale, missing: missing.length, extra: extra.length }, '\nRun: node dev/build-archive.cjs');
      process.exit(1);
    }
    console.log(`Version archive is up to date (${versions.map(x => x.full).join(', ')}).`);
    return;
  }
  fs.mkdirSync(BLOBS, { recursive: true });
  let added = 0, bytes = 0;
  for (const [name, data] of blobs) {
    bytes += data.length;
    if (!have.has(name)) { fs.writeFileSync(path.join(BLOBS, name), data); added++; }
  }
  let removed = 0;
  for (const name of have) if (!blobs.has(name)) { fs.unlinkSync(path.join(BLOBS, name)); removed++; }
  for (const d of fs.readdirSync(OUT)) {
    const dir = path.join(OUT, d);
    if (/^\d+\.\d+$/.test(d) && fs.statSync(dir).isDirectory() && !manifests[d]) fs.rmSync(dir, { recursive: true });
  }
  for (const [f, t] of want) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); }
  console.log(`Archived ${versions.map(x => x.full).join(', ')}: ${blobs.size} files (${(bytes / 1e6).toFixed(1)} MB), ${added} added, ${removed} removed.`);
}

main();

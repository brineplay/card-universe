#!/usr/bin/env node
// Builds the "What's new" data from the release notes: README.txt (newest
// first, every release since 5.0) and UPDATE_*.txt (one file per release).
// When a version is in both, README.txt wins.
//
//   node dev/build-whats-new.cjs           writes whats-new-data.js and whats-new-latest.js
//   node dev/build-whats-new.cjs --check   exits 1 if either file is out of date
//
// Run it after adding a release's README.txt entry and UPDATE_x_y_z.txt.
//
// The release notes are written for whoever installs the update as well as for
// players. Player pages only get what players care about: install steps,
// test reports, server and hosting instructions and email addresses are left
// out, and "(requested by …)" credits are dropped from headings.
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT_ALL = path.join(ROOT, 'whats-new-data.js');
const OUT_LATEST = path.join(ROOT, 'whats-new-latest.js');

const HEADING = /^card universe\s+v?(\d+(?:\.\d+)+)\b\s*(?:[—–-]+\s*)?(.*)$/i;
// Labels of sections that are not for players.
const SKIP_LABEL = /^(INSTALL|INSTALLATION|CHECKED|TESTED|TESTING|VERIFIED|VALIDATION|WHAT WAS CHECKED|TESTS|DEPLOY|DEPLOYMENT|REQUIRED|UPLOAD|SETUP|HISTORICAL|FIREBASE|SERVER|SITE AND SERVER|DATABASE|BACKEND|FILES|WEBSITE INSTALL|FOR THE OWNER|OWNER|NOTES FOR|KNOWN LIMITATIONS|LIMITATIONS)\b|\bADMIN/;
// Paragraphs and bullets about hosting, servers and installing updates.
const OPERATOR = /\b(upload|uploaded|github pages|repository|repo root|firestore|firebase console|extract the|zip\b|migrations?\b|deploy|redeploy|staging|asset versions|\?v=|service[ -]worker cache|language pack version|npm |node db|vapid|environment variables?|railway|publish the included|cloud functions?|security rules|api server|postgres)/i;
const EMAIL = /[^\s@()]+@[^\s@()]+\.[a-z]{2,}/i;
const CREDIT = /\s*\((?:requested|reported|asked for|suggested) by [^)]*\)/gi;

const versionKey = v => v.split('.').map(Number).concat([0, 0, 0]).slice(0, 3);
const cmp = (a, b) => { const x = versionKey(a), y = versionKey(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return y[i] - x[i]; return 0; };
const normVersion = v => versionKey(v).join('.');

// ---- splitting the files into releases --------------------------------------
function releases(text, source) {
  const out = [];
  let cur = null;
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const m = HEADING.exec(raw.trim());
    if (m && /^card universe/i.test(raw)) {
      cur = { v: normVersion(m[1]), title: m[2].trim(), lines: [], source };
      out.push(cur);
      continue;
    }
    if (cur) cur.lines.push(raw);
  }
  return out;
}

// ---- casing: release notes use CAPITALS for titles and section labels --------
// Each word gets the casing it usually has in the middle of a sentence in the
// notes (so "UNO", "Arena", "Coach Max" and "iPhone" keep theirs).
function casingMap(texts) {
  const counts = new Map();
  for (const t of texts) {
    for (const sentence of t.split(/(?<=[.!?:;])\s+|\n+/)) {
      if (!/\p{Ll}/u.test(sentence)) continue; // a line in capitals says nothing about casing
      const words = sentence.replace(/^\s*[-•(\["“]+\s*/, '').split(/\s+/).slice(1); // skip the first word of a sentence
      for (const w0 of words) {
        const w = w0.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
        if (!w || !/\p{Ll}/u.test(w) && w.length > 1 && w === w.toUpperCase() && !/^[A-Z]{2,4}$/.test(w)) continue;
        const k = w.toLowerCase();
        if (!counts.has(k)) counts.set(k, new Map());
        const m = counts.get(k); m.set(w, (m.get(w) || 0) + 1);
      }
    }
  }
  const best = new Map();
  // A capitalized form wins only when it is clearly how the word is written
  // (Arena, UNO, Coach Max); otherwise the word stays in lower case.
  for (const [k, m] of counts) {
    const total = [...m.values()].reduce((a, b) => a + b, 0);
    const [form, n] = [...m].sort((a, b) => b[1] - a[1])[0];
    best.set(k, k === 'id' ? 'ID' : form === k || (n >= 2 && n / total >= 0.75) ? form : k);
  }
  return best;
}
function sentenceCase(s, map) {
  if (/\p{Ll}/u.test(s) && s !== s.toUpperCase()) return s.charAt(0).toUpperCase() + s.slice(1); // already mixed case
  let first = true;
  return s.replace(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*/gu, w => {
    const k = w.toLowerCase(), bare = k.replace(/[.'’-]+$/, '');
    let out = best(bare, w, map) + w.slice(bare.length);
    if (first && !/^\p{Ll}\p{Lu}/u.test(out)) out = out.charAt(0).toUpperCase() + out.slice(1);
    first = false;
    return out;
  }).replace(/([:—–]\s+)(\p{Ll})/gu, (_, a, b) => a + b.toUpperCase());
}
function best(k, w, map) {
  if (map.has(k)) return map.get(k);
  if (/^\d/.test(k)) return w;
  if (k.length <= 2 && /^[a-z]+$/.test(k) && ['ui', 'id'].includes(k)) return k.toUpperCase();
  return k;
}

// ---- one release: sections of paragraphs and bullets --------------------------
const LABEL = /^([A-Z0-9][A-Z0-9 &'’,./+\-]*[A-Z0-9)])(\s*\(([^)]*)\))?:\s*(.*)$/;
function parse(rel, map) {
  const sections = [];
  let sec = null, skip = false;
  const open = (h, note) => { sec = { h, note, b: [] }; sections.push(sec); };
  const add = (kind, text) => {
    text = text.replace(CREDIT, '').replace(/\s+/g, ' ').trim();
    if (!text || skip || EMAIL.test(text)) return;
    if (kind === 'p' && OPERATOR.test(text)) return;
    if (kind === 'li' && /github pages|firestore|firebase console|repository|vapid|migration|staging/i.test(text)) return;
    if (!sec) open('', '');
    sec.b.push([kind, text]);
  };
  const blocks = rel.lines.join('\n').split(/\n\s*\n/);
  for (const block of blocks) {
    const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const m = LABEL.exec(line);
      if (m && !/\p{Ll}/u.test(m[1]) && m[1].replace(/[^A-Z]/g, '').length >= 3) {
        const label = m[1].trim();
        skip = SKIP_LABEL.test(label);
        let note = (m[3] || '').replace(CREDIT, '').replace(/\b[\w-]+\.html\b,?\s*/g, '').trim();
        if (/^(requested|reported|asked for|suggested) by\b/i.test(note)) note = '';
        if (/administrator/i.test(note)) skip = true;
        if (!skip) open(sentenceCase(label.toLowerCase() === 'new' ? 'NEW' : label, map), note ? note.charAt(0).toUpperCase() + note.slice(1) : '');
        if (m[4]) add(/^- /.test(m[4]) ? 'li' : 'p', m[4].replace(/^- /, ''));
        continue;
      }
      if (/^[-•]\s+/.test(line)) add('li', line.replace(/^[-•]\s+/, ''));
      else add('p', line);
    }
  }
  return sections.filter(s => s.b.length).map(s => ({ h: s.h, ...(s.note ? { n: s.note } : {}), b: s.b.map(([k, t]) => [k, t]) }));
}

function highlights(sections) {
  const out = [];
  for (const s of sections) {
    for (const [k, t] of s.b) {
      if (out.length >= 3) return out;
      if (k === 'li' || !out.length) out.push(t.length > 160 ? t.slice(0, 157).replace(/\s+\S*$/, '') + '…' : t);
    }
    if (out.length) return out;
  }
  return out;
}

function build() {
  const files = fs.readdirSync(ROOT).filter(f => /^UPDATE_[\d_]+\.txt$/.test(f)).sort();
  const texts = [fs.readFileSync(path.join(ROOT, 'README.txt'), 'utf8'), ...files.map(f => fs.readFileSync(path.join(ROOT, f), 'utf8'))];
  const map = casingMap(texts);
  const byVersion = new Map();
  for (const r of releases(texts[0], 'README.txt')) if (!byVersion.has(r.v)) byVersion.set(r.v, r);
  files.forEach((f, i) => { for (const r of releases(texts[i + 1], f)) if (!byVersion.has(r.v)) byVersion.set(r.v, r); });
  const list = [...byVersion.values()].sort((a, b) => cmp(a.v, b.v)).map(r => {
    const s = parse(r, map);
    const title = r.title ? sentenceCase(r.title, map) : '';
    return { v: r.v, t: title, s };
  }).filter(r => r.s.length);
  return list;
}

function render(list) {
  const head = '// Generated by dev/build-whats-new.cjs from README.txt and UPDATE_*.txt. Do not edit by hand:\n// change the release notes and run `node dev/build-whats-new.cjs`.\n';
  const all = head + 'window.CU_UPDATES=[\n' + list.map(r => JSON.stringify(r)).join(',\n') + '\n];\n';
  // A release that only fixes things (all its sections are "Fixed") keeps the Home note on what its feature
  // release (x.y.0) brought, since most players arrive from an older version; the fix is on the What's new page.
  const l = list[0], m = /^(\d+\.\d+)\.(\d+)$/.exec(l.v);
  const fixOnly = l.s.every(s => /^fix/i.test(s.h));
  const base = (fixOnly && m && +m[2] > 0 && list.find(r => r.v === m[1] + '.0')) || l;
  const latest = head + 'window.CU_UPDATE_LATEST=' + JSON.stringify({ v: l.v, t: base.t, h: highlights(base.s) }) + ';\n';
  return { all, latest };
}

if (require.main === module) {
  const { all, latest } = render(build());
  if (process.argv.includes('--check')) {
    const same = f => fs.existsSync(f[0]) && fs.readFileSync(f[0], 'utf8') === f[1];
    const stale = [[OUT_ALL, all], [OUT_LATEST, latest]].filter(f => !same(f)).map(f => path.basename(f[0]));
    if (stale.length) { console.error('Out of date: ' + stale.join(', ') + '. Run: node dev/build-whats-new.cjs'); process.exit(1); }
    console.log('What’s new data is up to date.');
  } else {
    fs.writeFileSync(OUT_ALL, all);
    fs.writeFileSync(OUT_LATEST, latest);
    const list = build();
    console.log(`Wrote ${path.basename(OUT_ALL)} (${list.length} releases, ${all.length} bytes) and ${path.basename(OUT_LATEST)} (${list[0].v}).`);
  }
}

module.exports = { build, render, releases, parse, casingMap, sentenceCase };

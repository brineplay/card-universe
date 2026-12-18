const fs = require('fs');
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080';
const peerSrc = fs.readFileSync(__dirname + '/node_modules/peerjs/dist/peerjs.min.js', 'utf8') + `
;(function(){const P=window.Peer;function W(id,opts){if(id&&typeof id==='object'){opts=id;id=undefined}opts=Object.assign({},opts||{},{host:'127.0.0.1',port:9000,path:'/',secure:false,config:{iceServers:[]}});return id===undefined?new P(opts):new P(id,opts)}W.prototype=P.prototype;window.__PeerOrig=P;window.Peer=W})();`;

async function newPage(browser, label, opts = {}) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1100, height: 900 } }, opts));
  await ctx.route('**/*', route => {
    const u = route.request().url();
    if (u.includes('cdnjs.cloudflare.com/ajax/libs/peerjs')) return route.fulfill({ status: 200, contentType: 'application/javascript', body: peerSrc });
    if (u.startsWith(BASE) || u.startsWith('http://127.0.0.1:9000') || u.startsWith('data:') || u.startsWith('blob:')) return route.continue();
    return route.abort();
  });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(label + ' pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') { const t = m.text(); if (!/ERR_FAILED|net::|Failed to load resource|firebase|gstatic/i.test(t)) page.errors.push(label + ' console: ' + t); } });
  page.label = label;
  return page;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitFor(fn, ms = 15000, step = 200) {
  const t = Date.now();
  while (Date.now() - t < ms) { const v = await fn(); if (v) return v; await sleep(step); }
  throw new Error('timeout waiting');
}
const OUT = require('path').join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
module.exports = { chromium, newPage, sleep, waitFor, BASE, OUT };

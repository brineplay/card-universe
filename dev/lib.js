const fs = require('fs');
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080';
const GUEST_CONFIG = 'window.CARD_UNIVERSE_API = {"url": "", "home": ""};';
const peerSrc = fs.readFileSync(__dirname + '/node_modules/peerjs/dist/peerjs.min.js', 'utf8') + `
;(function(){const LAG=${JSON.stringify(process.env.PEER_LAG ? process.env.PEER_LAG.split('-').map(Number) : null)};const P=window.Peer;function W(id,opts){if(id&&typeof id==='object'){opts=id;id=undefined}opts=Object.assign({},opts||{},{host:'127.0.0.1',port:9000,path:'/',secure:false,config:{iceServers:[]}});const p=id===undefined?new P(opts):new P(id,opts);if(LAG){const lag=c=>{if(c.__lag)return c;c.__lag=1;const emit=c.emit.bind(c),q=[];let timer=0;const pump=()=>{timer=0;while(q.length&&q[0][0]<=Date.now())emit('data',...q.shift()[1]);if(q.length)timer=setTimeout(pump,Math.max(1,q[0][0]-Date.now()))};c.emit=(ev,...a)=>{if(ev!=='data')return emit(ev,...a);const due=Math.max(q.length?q[q.length-1][0]:0,Date.now()+LAG[0]+Math.random()*(LAG[1]-LAG[0]));q.push([due,a]);if(!timer)timer=setTimeout(pump,Math.max(1,q[0][0]-Date.now()));return true};return c};p.on('connection',lag);const k=p.connect.bind(p);p.connect=(...a)=>lag(k(...a))}return p}W.prototype=P.prototype;window.__PeerOrig=P;window.Peer=W})();`;

async function newPage(browser, label, opts = {}) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1100, height: 900 } }, opts));
  await ctx.route('**/*', route => {
    const u = route.request().url();
    if (u.includes('cdnjs.cloudflare.com/ajax/libs/peerjs')) return route.fulfill({ status: 200, contentType: 'application/javascript', body: peerSrc });
    // The committed account-config.js names the live server and home address; move-home.js would
    // send a fresh browser there. Dev checks run the site in guest mode on its own address instead.
    if (u.startsWith(BASE) && /\/account-config\.js(\?|$)/.test(u)) return route.fulfill({ status: 200, contentType: 'application/javascript', body: GUEST_CONFIG });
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
module.exports = { GUEST_CONFIG, chromium, newPage, sleep, waitFor, BASE, OUT };

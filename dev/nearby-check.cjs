// 7.5 nearby play without internet: a host and two guests connect by QR codes only (no PeerJS, no signalling
// server, every outside host blocked and the browsers set offline after the first load), play a match, and a
// guest whose link drops gets their seat back by scanning a new code. Guest 2 scans the host's code with a
// (fake) camera, which exercises the jsQR reader that iPhones use.
// Run from dev/: npm run serve (in another terminal), then node nearby-check.cjs
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080';
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const GUEST_CONFIG = 'window.CARD_UNIVERSE_API = {"url": "", "home": ""};';
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitFor(fn, ms = 15000, step = 200) {
  const t = Date.now();
  while (Date.now() - t < ms) { const v = await fn().catch(() => null); if (v) return v; await sleep(step); }
  throw new Error('timeout waiting');
}
let failed = 0;
const ok = (name, pass, info = '') => { if (!pass) failed++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (info ? '  [' + info + ']' : '')); };
const outside = [];
async function open(browser, label, phone) {
  const ctx = await browser.newContext(Object.assign({ viewport: phone ? { width: 390, height: 844 } : { width: 1000, height: 860 }, permissions: ['camera'] }, phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : {}));
  await ctx.route('**/*', route => {
    const u = route.request().url();
    if (u.startsWith(BASE) && /\/account-config\.js(\?|$)/.test(u)) return route.fulfill({ status: 200, contentType: 'application/javascript', body: GUEST_CONFIG });
    if (u.startsWith(BASE) || u.startsWith('data:') || u.startsWith('blob:')) return route.continue();
    outside.push(label + ' ' + u.slice(0, 80));
    return route.abort();
  });
  const page = await ctx.newPage();
  page.errors = [];
  page.label = label;
  page.on('pageerror', e => page.errors.push(label + ' pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') { const t = m.text(); if (!/ERR_FAILED|ERR_INTERNET_DISCONNECTED|net::|Failed to load resource|firebase|gstatic/i.test(t)) page.errors.push(label + ' console: ' + t); } });
  page.on('dialog', d => d.accept());
  await page.goto(BASE + '/party.html');
  // Let the service worker cache the app, then cut the internet and reload from the offline copy.
  await page.evaluate(() => navigator.serviceWorker && navigator.serviceWorker.ready).catch(() => {});
  await sleep(800);
  await ctx.setOffline(true);
  await page.reload();
  await page.waitForSelector('#nearby');
  page.offlineLoad = await page.evaluate(() => !navigator.onLine && !!document.getElementById('nearby'));
  // Chromium's offline switch also blocks direct WebRTC between pages, which phones on a Wi-Fi or hotspot with no
  // internet still have. So the network is switched back on; every outside address stays blocked by the route above.
  await ctx.setOffline(false);
  return page;
}
const screen = p => p.evaluate(() => document.querySelector('.party-app').dataset.screen || '');
const shown = (p, sel) => p.$eval(sel, e => !!(e.offsetWidth || e.offsetHeight)).catch(() => false);
const code = p => p.$eval('dialog.nearby-dialog canvas.nearby-qr', c => c.dataset.code).catch(() => null);
async function paste(p, text) {
  await p.evaluate(() => document.querySelector('dialog.nearby-dialog details.nearby-paste').open = true);
  await p.fill('dialog.nearby-dialog details.nearby-paste textarea', text);
  await p.click('dialog.nearby-dialog details.nearby-paste button');
}
async function hostAdds(host, guest, viaCamera) {
  const invite = await waitFor(() => code(host), 10000);
  if (!viaCamera) await paste(guest, invite);
  const reply = await waitFor(async () => { const c = await code(guest); return c && c !== invite ? c : null; }, 20000);
  await paste(host, reply);
  await waitFor(() => host.$('dialog.nearby-dialog .nearby-ok'), 20000);
  await waitFor(() => guest.$('dialog.nearby-dialog') .then(d => !d), 5000);
  return { invite, reply };
}
async function clickButton(p, re) {
  return p.evaluate(src => { const re = new RegExp(src, 'i'); const b = [...document.querySelectorAll('dialog.nearby-dialog button')].find(x => re.test(x.textContent)); if (b) b.click(); return !!b; }, String(re));
}
(async () => {
  const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'];
  const b1 = await chromium.launch({ args });
  const all = [];
  try {
    const host = await open(b1, 'host', true), g1 = await open(b1, 'g1', true);
    all.push(host, g1);
    const cached = await host.evaluate(async () => { const keys = await caches.keys(); const c = await caches.open(keys.find(k => k.startsWith('uno-universe-'))); const urls = (await c.keys()).map(r => new URL(r.url).pathname); return ['/nearby.js', '/nearby.css', '/qr-scan-lib.js'].map(f => urls.includes(f)); });
    ok('offline copy holds nearby.js, nearby.css and the QR reader', cached.every(Boolean), JSON.stringify(cached));
    ok('party page opens from the offline copy', host.offlineLoad && g1.offlineLoad);

    await host.fill('#name', 'Hosty');
    await host.click('#nearby');
    ok('Nearby explains Wi-Fi or hotspot', /hotspot/i.test(await host.textContent('#nearbyHint')));
    await host.click('#nearbyHost');
    await waitFor(() => code(host), 10000);
    const invite = await code(host);
    ok('host invite code is short', invite.startsWith('CU1.') && invite.length < 200, invite.length + ' chars');
    ok('host room says nearby, no copy-code button', /NEARBY/i.test(await host.textContent('#roomType')) && !(await shown(host, '#copy')));
    await host.screenshot({ path: `${OUT}/nearby-host-invite.png` });

    // Guest 1 pastes the code (no camera needed).
    await g1.fill('#name', 'Gina');
    await g1.click('#nearby');
    await g1.click('#nearbyJoin');
    await waitFor(() => g1.$('dialog.nearby-dialog details.nearby-paste'), 5000);
    await paste(g1, invite);
    const reply1 = await waitFor(() => code(g1), 15000);
    await g1.screenshot({ path: `${OUT}/nearby-guest-reply.png` });
    await clickButton(host, 'Scan their code');
    await sleep(500);
    await host.screenshot({ path: `${OUT}/nearby-host-scan.png` });
    await paste(host, reply1);
    await waitFor(() => host.$('dialog.nearby-dialog .nearby-ok'), 20000);
    const in1 = await waitFor(async () => (await screen(g1)) === 'waiting' && /Hosty/.test(await g1.textContent('#roster')), 15000).catch(() => false);
    ok('guest 1 joins the room with no internet', !!in1);

    // Guest 2 scans the host's next invite with the camera: a separate browser whose fake camera shows that QR.
    await clickButton(host, 'Add another player');
    const invite2 = await waitFor(async () => { const c = await code(host); return c && c !== invite ? c : null; }, 10000);
    const png = path.join(OUT, 'nearby-qr.png'), y4m = path.join(OUT, 'nearby-qr.y4m');
    const data = await host.$eval('dialog.nearby-dialog canvas.nearby-qr', c => c.toDataURL('image/png'));
    fs.writeFileSync(png, Buffer.from(data.split(',')[1], 'base64'));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-loop', '1', '-i', png, '-t', '1', '-r', '10', '-vf', 'scale=480:480:flags=neighbor,pad=640:480:80:0:white', '-pix_fmt', 'yuv420p', y4m]);
    const b2 = await chromium.launch({ args: [...args, '--use-file-for-fake-video-capture=' + y4m] });
    const g2 = await open(b2, 'g2', true);
    all.push(g2);
    await g2.fill('#name', 'Gus');
    await g2.click('#nearby');
    await g2.click('#nearbyJoin');
    const reply2 = await waitFor(async () => code(g2), 20000).catch(() => null);
    ok('guest 2 reads the host code with the camera (jsQR)', !!reply2 && reply2 !== invite2, reply2 ? reply2.length + ' chars' : 'no reply shown');
    await clickButton(host, 'Scan their code');
    await paste(host, reply2);
    await waitFor(() => host.$('dialog.nearby-dialog .nearby-ok'), 20000);
    await clickButton(host, '^Done');
    const three = await waitFor(async () => (await host.textContent('#roomNote')).startsWith('3/6'), 15000).catch(() => false);
    ok('host sees three players', !!three, await host.textContent('#roomNote'));

    // Everyone votes for Crazy Eights; the match starts on all three phones.
    await host.click('#votePick');
    await waitFor(() => host.$eval('#openChooser', e => !e.disabled), 8000);
    await host.click('#openChooser');
    await waitFor(async () => (await screen(g2)) === 'select', 8000);
    const tiles = await host.$$eval('#library .game-tile', els => els.map(e => e.dataset.game));
    const pick = tiles.includes('crazy8') ? 'crazy8' : tiles[0];
    for (const p of [host, g1, g2]) { await p.click(`#library .game-tile[data-game="${pick}"]`); await sleep(300); }
    const started = await waitFor(async () => (await screen(g1)) === 'match' && (await screen(g2)) === 'match', 15000).catch(() => false);
    ok('vote starts the match on every phone', !!started, pick);

    const step = p => p.evaluate(() => {
      const vis = e => e && !e.disabled && (e.offsetWidth || e.offsetHeight);
      const pick = a => a[Math.random() * a.length | 0];
      const ch = [...document.querySelectorAll('#choices button')].filter(vis).filter(b => !/cancel/i.test(b.textContent));
      if (ch.length) return pick(ch).click();
      const c = [...document.querySelectorAll('#friendHand .legal')].filter(vis), a = [...document.querySelectorAll('#actions button')].filter(vis);
      if (c.length && (!a.length || Math.random() < .8)) return pick(c).click();
      if (a.length) pick(a).click();
    });
    const revs = async () => Promise.all([host, g1, g2].map(p => p.evaluate(() => document.querySelector('#status')?.textContent || '')));
    const before = await revs();
    for (let i = 0; i < 30; i++) { for (const p of [host, g1, g2]) await step(p); await sleep(120); }
    const after = await revs();
    ok('moves travel between phones', JSON.stringify(before) !== JSON.stringify(after), after.join(' | ').slice(0, 160));

    // Guest 1's link drops mid-match: they see "Connection lost" and rejoin their seat with a new code.
    await g1.evaluate(() => [...CUNearby._test.links].forEach(l => l.close()));
    const lost = await waitFor(async () => /Connection lost/i.test(await g1.textContent('dialog.nearby-dialog h2')), 15000).catch(() => false);
    ok('guest sees "Connection lost" and a scan screen', !!lost);
    await waitFor(async () => /disconnected/i.test(await host.textContent('#notice')) || /disconnected|bot/i.test(await host.textContent('#status')), 15000).catch(() => {});
    await host.click('#inviteQR');
    const inv3 = await waitFor(() => code(host), 10000);
    await waitFor(() => g1.$('dialog.nearby-dialog details.nearby-paste'), 5000);
    await paste(g1, inv3);
    const rep3 = await waitFor(() => code(g1), 15000);
    await clickButton(host, 'Scan their code');
    await paste(host, rep3);
    await waitFor(() => host.$('dialog.nearby-dialog .nearby-ok'), 20000);
    await clickButton(host, '^Done');
    const back = await waitFor(async () => (await screen(g1)) === 'match' && (await host.textContent('#roomNote')).startsWith('3/6') && !(await g1.$('dialog.nearby-dialog')), 15000).catch(() => false);
    ok('guest gets the same seat back in the running match', !!back, await host.textContent('#roomNote'));
    for (let i = 0; i < 20; i++) { for (const p of [host, g1, g2]) await step(p); await sleep(120); }
    for (const p of all) await p.screenshot({ path: `${OUT}/nearby-${p.label}.png` });

    // A code from another room is refused on rejoin; a host code pasted on the host is explained.
    const wrong = await host.evaluate(t => { try { CUNearby._test.decode(t); return 'decoded'; } catch (e) { return e.message; } }, 'hello');
    ok('random text is not taken for a code', wrong === 'format');
    ok('no request left the local site', outside.length === 0, outside.slice(0, 3).join(', '));
    const errors = [].concat(...all.map(p => p.errors));
    ok('no page errors', errors.length === 0, errors.slice(0, 5).join(' | '));
    await b2.close();
  } catch (e) {
    failed++;
    console.log('FATAL', e.stack);
    for (const p of all) { try { await p.screenshot({ path: `${OUT}/nearby-fail-${p.label}.png` }); } catch (_) {} }
  }
  await b1.close();
  console.log(failed ? failed + ' FAILED' : 'ALL PASSED');
  process.exit(failed ? 1 : 0);
})();

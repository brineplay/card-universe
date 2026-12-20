// 7.3: a party guest whose device goes offline sees "You're offline…", keeps the
// seat and rejoins by itself when the network is back (no code to type again).
// Needs the static site on BASE and dev/peer-server.cjs on port 9000.
const { chromium, newPage, sleep, waitFor, BASE } = require('./lib');
(async () => {
  const b = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns', '--allow-loopback-in-peer-connection'] });
  const h = await newPage(b, 'h'), g = await newPage(b, 'g', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  let ok = true;
  const check = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) ok = false; };
  await h.goto(BASE + '/party.html'); await h.fill('#name', 'Host'); await h.click('#create');
  const code = await waitFor(async () => { const c = await h.$eval('#roomCode', e => e.textContent.trim()); return /^\d{8}$/.test(c) && c; });
  // Keep the guest's WebRTC connections so the test can cut them like a real network drop.
  await g.addInitScript(() => { const O = window.RTCPeerConnection; if (!O) return; window.__pcs = []; const W = function (...a) { const pc = new O(...a); window.__pcs.push(pc); return pc; }; W.prototype = O.prototype; Object.setPrototypeOf(W, O); window.RTCPeerConnection = W; });
  await g.goto(BASE + '/party.html?join=' + code); await g.fill('#name', 'Guest'); await g.click('#connect');
  await waitFor(async () => (await h.$eval('#roomNote', e => e.textContent)).startsWith('2/6'), 25000);
  check(true, 'guest joined');
  // The guest's network drops; the host's connection to it closes too.
  await g.context().setOffline(true);
  await g.evaluate(() => window.dispatchEvent(new Event('offline')));
  // Loopback WebRTC survives setOffline: close the guest's connections as a real drop would.
  await g.evaluate(() => (window.__pcs || []).forEach(pc => pc.close()));
  const banner = await waitFor(async () => g.evaluate(() => document.querySelector('.cu-reconnect.on')?.textContent || ''), 15000).catch(() => '');
  check(/offline|Reconnecting/.test(banner), 'visible banner while offline: ' + banner);
  await sleep(4000);
  await g.context().setOffline(false);
  const back = await waitFor(async () => g.evaluate(() => !document.querySelector('.cu-reconnect.on') && !document.getElementById('room').hidden), 30000).catch(() => false);
  check(back, 'guest is back in the room by itself');
  const note = await h.$eval('#roomNote', e => e.textContent);
  check(note.startsWith('2/6'), 'same seat count on the host: ' + note);
  check(g.errors.concat(h.errors).length === 0, 'no page errors ' + g.errors.concat(h.errors).join(' | '));
  await b.close();
  process.exit(ok ? 0 : 1);
})();

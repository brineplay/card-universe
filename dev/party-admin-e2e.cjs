// 7.6.3 administrator tools in an online Party (Playwright). Serve the repo (BASE, default http://127.0.0.1:8080)
// and run dev/peer-server.cjs (port 9000) first. Usage: node dev/party-admin-e2e.cjs. SHOTS=<dir> keeps screenshots.
// The host's party.js is changed on the way in so the host counts as the signed-in administrator (the real check
// needs the account server) and the test can end a game at once (window.__partyTest). Checks:
//  - peeking at the other hands: the guest sees nothing during the game; when it ends, the guest sees "Gotcha!"
//    with the host's table name, and the round gives nobody a win;
//  - a guest who leaves during a game the host peeked in also sees "Gotcha!";
//  - pranks: every kind plays on the guest's screen, never covers the buttons, and changes nothing in the game;
//  - a regular host (not an administrator) has no admin tools or pranks.
'use strict';
const fs = require('fs'), path = require('path');
const { chromium, newPage, sleep, waitFor, BASE, OUT } = require('./lib');
const SHOTS = process.env.SHOTS || OUT;
fs.mkdirSync(SHOTS, { recursive: true });
let failures = 0;
const ok = (name, cond, extra = '') => { if (!cond) failures++; console.log(cond ? 'PASS' : 'FAIL', name, extra); };
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 };
const HOOK = ";window.__partyTest={end(){state.phase='end';state.actor=-1;state.winners=[1];state.rev++;settle();broadcast()},score(){return room.players.map(p=>p.score)},round(){return room.round}};";

async function room(browser, admin, guestName = 'Gabi') {
  const host = await newPage(browser, 'host', phone), guest = await newPage(browser, 'guest', phone);
  if (admin) await host.route('**/party.js*', async (route) => {
    const r = await route.fetch();
    let body = await r.text();
    body = body.replace('function isGiftAdmin(){', 'function isGiftAdmin(){return true;').replace('async function sandboxVerify(){', 'async function sandboxVerify(){return true;');
    body = body.replace(/\}\)\(\);\s*$/, HOOK + '})();');
    route.fulfill({ response: r, body, contentType: 'application/javascript' });
  });
  for (const p of [host, guest]) p.on('dialog', (d) => d.accept());
  await host.goto(BASE + '/party.html');
  await host.fill('#name', 'Rex');
  await host.click('#create');
  const code = await waitFor(async () => { const c = await host.$eval('#roomCode', (e) => e.textContent.trim()).catch(() => ''); return /^\d{8}$/.test(c) && c; }, 20000);
  await guest.goto(BASE + '/party.html?join=' + code);
  await guest.fill('#name', guestName);
  await guest.click('#connect');
  await waitFor(async () => (await host.$eval('#roomNote', (e) => e.textContent).catch(() => '')).startsWith('2/6'), 20000);
  await host.click('#openChooser');
  await host.waitForSelector('[data-game="eights"]');
  await host.click('[data-game="eights"]');
  await sleep(300);
  await host.click('#start');
  await waitFor(async () => (await guest.$eval('#gameTitle', (e) => e.textContent).catch(() => '')).length > 0, 15000);
  await sleep(500);
  return { host, guest };
}

async function peekAndPranks(browser) {
  const { host, guest } = await room(browser, true);
  // 7.12: the tools are behind a small 🛠️ button next to the game's title.
  ok('admin host: the admin tools button shows, the panel starts closed', await host.isVisible('#sandboxToggle') && !(await host.isVisible('#sandboxTools')));
  await host.click('#sandboxToggle');
  ok('admin host: admin tools and pranks show', await host.isVisible('#sandboxTools') && await host.isVisible('#prankTools'));
  ok('guest: no admin tools', !(await guest.isVisible('#sandboxToggle')) && !(await guest.isVisible('#sandboxTools')));
  // Pranks: every kind on the guest's screen.
  const seen = {};
  for (const kind of ['flip', 'dance', 'backs', 'tomato', 'horn', 'lost']) {
    await host.click(`#prankButtons button:nth-child(${['flip', 'dance', 'backs', 'tomato', 'horn', 'lost'].indexOf(kind) + 1})`);
    await sleep(kind === 'lost' ? 500 : 350);
    seen[kind] = await guest.evaluate((k) => {
      const h = document.documentElement.classList;
      if (k === 'flip') return h.contains('cu-prank-flip');
      if (k === 'dance') return h.contains('cu-prank-dance');
      if (k === 'backs') return h.contains('cu-prank-backs');
      if (k === 'tomato') return document.querySelectorAll('.cu-prank-item').length > 0;
      if (k === 'horn') return [...document.querySelectorAll('.cu-prank-item')].some((e) => e.textContent === '📯');
      if (k === 'lost') return /You lost/.test(document.querySelector('.cu-prank-card')?.textContent || '');
    }, kind);
    if (kind === 'tomato') await guest.screenshot({ path: path.join(SHOTS, 'prank-tomato-guest.png') });
    if (kind === 'lost') {
      await guest.screenshot({ path: path.join(SHOTS, 'prank-lost-guest.png') });
      await sleep(2000);
      seen.kidding = /Just kidding/.test(await guest.$eval('.cu-prank-card', (e) => e.textContent).catch(() => ''));
      ok('prank: the layer never takes taps', await guest.$eval('.cu-prank-layer', (e) => getComputedStyle(e).pointerEvents) === 'none');
      await guest.screenshot({ path: path.join(SHOTS, 'prank-kidding-guest.png') });
    }
    await sleep(2100); // one prank every 2 seconds
  }
  for (const [k, v] of Object.entries(seen)) ok('prank on the guest: ' + k, v);
  await host.screenshot({ path: path.join(SHOTS, 'prank-tools-host.png'), fullPage: true });
  // Peek: secret during the game.
  await host.click('#sandboxReveal');
  await waitFor(async () => (await host.$$('#sandboxHands .sandbox-hand')).length > 0, 8000);
  await sleep(800);
  ok('peek: the host sees the guest’s hand', (await host.$$('#sandboxHands .sandbox-card')).length > 0);
  ok('peek: the hand is drawn as real cards on the table and the panel closes', (await host.$$('#playArea #sandboxHands .sandbox-card .fcard')).length > 0 && !(await host.isVisible('#sandboxTools')));
  ok('peek: the guest is not told during the game', !(await guest.isVisible('#sandboxBanner')) && !(await guest.$('.cu-gotcha')));
  ok('peek: the host is told what happens at the end', /When the game ends, everyone sees/.test(await host.textContent('#sandboxNotice')));
  // The game ends.
  await host.evaluate(() => window.__partyTest.end());
  await waitFor(async () => !!(await guest.$('.cu-gotcha')), 8000).catch(() => {});
  const g = await guest.$eval('.cu-gotcha', (e) => e.textContent).catch(() => '');
  ok('end: the guest sees Gotcha! with the host’s table name', /Gotcha!/.test(g) && /Rex/.test(g) && /peeked at your cards/.test(g), g);
  ok('end: the guest’s banner says so too', await guest.isVisible('#sandboxBanner') && /Rex/.test(await guest.textContent('#sandboxNotice')));
  ok('end: nobody gets a win for the round', (await host.evaluate(() => window.__partyTest.score())).every((x) => x === 0));
  await guest.screenshot({ path: path.join(SHOTS, 'peek-gotcha-guest.png') });
  ok('no page errors', !host.errors.length && !guest.errors.length, [...host.errors, ...guest.errors].slice(0, 3).join(' ; '));
  await host.context().close(); await guest.context().close();
}

async function leaveEarly(browser) {
  const { host, guest } = await room(browser, true, 'Lea');
  await host.click('#sandboxToggle');
  await host.click('#sandboxReveal');
  await sleep(800);
  ok('leave: nothing shown to the guest during the game', !(await guest.$('.cu-gotcha')));
  await guest.click('#leave');
  await waitFor(async () => !!(await guest.$('.cu-gotcha')), 5000).catch(() => {});
  ok('leave: a guest who leaves early sees Gotcha!', /Rex/.test(await guest.$eval('.cu-gotcha', (e) => e.textContent).catch(() => '')));
  await host.context().close(); await guest.context().close();
}

async function regularHost(browser) {
  const { host, guest } = await room(browser, false);
  ok('regular host: no admin tools or pranks', !(await host.isVisible('#sandboxToggle')) && !(await host.isVisible('#sandboxTools')) && !(await host.isVisible('#prankTools')));
  ok('regular host: no page errors', !host.errors.length && !guest.errors.length, [...host.errors, ...guest.errors].slice(0, 3).join(' ; '));
  await host.context().close(); await guest.context().close();
}

(async () => {
  const browser = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns', '--allow-loopback-in-peer-connection'] });
  try { await peekAndPranks(browser); await leaveEarly(browser); await regularHost(browser); }
  catch (e) { failures++; console.log('FAIL exception', e.stack || e); }
  await browser.close();
  console.log(failures ? failures + ' failure(s)' : 'all passed');
  process.exitCode = failures ? 1 : 0;
})();

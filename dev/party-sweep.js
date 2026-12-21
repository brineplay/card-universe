// Play every party game end to end through the UI: host + N-1 guests in one room, rematching through "New game".
const { chromium, newPage, sleep, waitFor, BASE, OUT } = require('./lib');
const N = Number(process.env.PLAYERS || 3);
const txt = (p, sel) => p.$eval(sel, e => e.textContent.trim()).catch(() => '');
const screen = p => p.$eval('.party-app', e => e.dataset.screen).catch(() => '');
const step = p => p.evaluate(() => {
  const vis = e => e && !e.disabled && (e.offsetWidth || e.offsetHeight);
  const pick = a => a[Math.random() * a.length | 0];
  const ch = [...document.querySelectorAll('#choices button')].filter(vis).filter(b => !/cancel/i.test(b.textContent));
  if (ch.length) { pick(ch).click(); return 1; }
  const c = [...document.querySelectorAll('#friendHand .legal, .bridge-chip.legal')].filter(vis), a = [...document.querySelectorAll('#actions button')].filter(vis);
  // Random clicks almost never end a Gin Rummy hand (every hand runs the stock out and scores nothing, so a
  // match lasts until the 60-hand limit): finish a hand whenever Knock or Gin is offered, as a player would.
  const end = a.filter(b => /^(Knock|Gin!)/.test(b.textContent.trim()));
  if (end.length) { end[0].click(); return 1; }
  if (c.length && (!a.length || Math.random() < .8)) { pick(c).click(); return 1; }
  if (a.length) { pick(a).click(); return 1; }
  const h = [...document.querySelectorAll('.draw-stack button')].filter(vis);
  if (h.length) { pick(h).click(); return 1; }
  return 0;
}).catch(() => 0);

(async () => {
  const browser = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns', '--allow-loopback-in-peer-connection'] });
  const pages = [];
  for (let i = 0; i < N; i++) pages.push(await newPage(browser, i ? 'g' + i : 'host'));
  const host = pages[0];
  const summary = [];
  try {
    await host.goto(BASE + '/party.html');
    await host.fill('#name', 'Host');
    await host.click('#create');
    const code = await waitFor(async () => { const c = await txt(host, '#roomCode'); return /^\d{8}$/.test(c) && c; });
    for (let i = 1; i < N; i++) { await pages[i].goto(BASE + '/party.html?join=' + code); await pages[i].fill('#name', 'P' + i); await pages[i].click('#connect'); }
    await waitFor(async () => (await txt(host, '#roomNote')).startsWith(N + '/6'), 20000);
    await host.click('#hostMode').catch(() => {});
    await waitFor(() => host.$eval('#openChooser', e => !e.disabled), 8000);
    await host.click('#openChooser');
    await waitFor(async () => (await screen(host)) === 'select');
    const games = await host.$$eval('#library .game-tile', els => els.map(e => [e.dataset.game, !e.disabled]));
    const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
    for (const [game, allowed] of games) {
      if (only && !only.includes(game)) continue;
      // Random clicks can't finish these matches in reasonable time: random Gin Rummy discards almost never allow a
      // knock, so every hand runs the stock out and scores nothing until the 60-hand limit (about 7,000 moves), and
      // Canasta plays to 5,000 points. Their own e2e tests play full online matches instead
      // (dev/games-e2e.cjs party, dev/games-canasta-e2e.cjs party). Name them in ONLY to sweep them anyway.
      if (!only && ['gin', 'canasta'].includes(game)) { summary.push([game, 'SKIP', 'covered by its own e2e test']); console.log(game, 'SKIP (own e2e)'); continue; }
      if (!allowed) { summary.push([game, 'SKIP', 'not allowed with ' + N + ' players']); console.log(game, 'SKIP'); continue; }
      if ((await screen(host)) !== 'select') {
        // from end screen -> New game
        await host.click('#newGame');
        await waitFor(async () => (await screen(host)) === 'select', 8000);
      }
      await host.click(`#library .game-tile[data-game="${game}"]`).catch(() => {});
      await sleep(300);
      const canStart = await host.$eval('#start', e => !e.disabled && !!(e.offsetWidth || e.offsetHeight)).catch(() => false);
      if (!canStart) { summary.push([game, 'SKIP', 'not allowed with ' + N + ' players']); console.log(game, 'SKIP'); continue; }
      const errBefore = pages.reduce((n, p) => n + p.errors.length, 0);
      await host.click('#start');
      const started = await waitFor(async () => (await screen(pages[N - 1])) === 'match', 10000).catch(() => false);
      if (!started) { summary.push([game, 'FAIL', 'did not start']); console.log(game, 'FAIL start'); continue; }
      const t0 = Date.now(); let clicks = 0, idle = 0, end = false;
      while (Date.now() - t0 < Number(process.env.MAXMS || 300000)) {
        if ((await screen(host)) === 'end') { end = true; break; }
        let n = 0; for (const p of pages) n += await step(p);
        clicks += n; idle = n ? 0 : idle + 1;
        if (idle > 60) break; // ~10s nothing clickable anywhere
        await sleep(120);
      }
      const res = await txt(host, '#resultTitle');
      if (end) await waitFor(async () => (await txt(pages[N - 1], '#resultTitle')) === res, 5000).catch(() => {});
      const guestRes = await txt(pages[N - 1], '#resultTitle');
      const errs = pages.flatMap(p => p.errors).slice(errBefore);
      let status = end && res === guestRes ? 'PASS' : 'FAIL';
      let note = end ? `${clicks} clicks, ${((Date.now() - t0) / 1000).toFixed(0)}s, ${res}` : `stuck after ${clicks} clicks; status="${await txt(host, '#status')}" idle=${idle}`;
      if (end && res !== guestRes) note += ` | guest saw "${guestRes}"`;
      if (errs.length) { status = 'FAIL'; note += ' | errors: ' + errs.join(' ; ').slice(0, 300); }
      if (!end) { for (const p of pages) await p.screenshot({ path: `${OUT}/stuck-${game}-${p.label}.png` }); }
      summary.push([game, status, note]); console.log(game, status, note);
      if (!end && idle > 60) break;
    }
  } catch (e) { console.log('FATAL', e.stack); for (const p of pages) await p.screenshot({ path: `${OUT}/fail-${p.label}.png` }).catch(() => {}); }
  console.log('\nSUMMARY'); for (const s of summary) console.log(s.join(' | '));
  console.log('ALL ERRORS', pages.flatMap(p => p.errors));
  await browser.close();
})();

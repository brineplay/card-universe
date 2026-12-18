// Party scenarios: chat, reconnect mid-match, impersonation (B01), kick, takeover, spectator, vote mode.
const { chromium, newPage, sleep, waitFor, BASE, OUT } = require('./lib');
const ok = (name, cond, extra = '') => console.log(cond ? 'PASS' : 'FAIL', name, extra);
const txt = (p, sel) => p.$eval(sel, e => e.textContent.trim()).catch(() => '');
const screen = p => p.$eval('.party-app', e => e.dataset.screen).catch(() => '');
const rosterText = p => p.$eval('#roster', e => e.textContent.replace(/\s+/g, ' ')).catch(() => '');

async function join(p, code, name, watch = false) {
  await p.goto(BASE + '/party.html?join=' + code);
  await p.fill('#name', name);
  if (watch) await p.check('#watchOnly');
  await p.click('#connect');
}

(async () => {
  const browser = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns', '--allow-loopback-in-peer-connection'] });
  const host = await newPage(browser, 'host'), g1 = await newPage(browser, 'g1'), g2 = await newPage(browser, 'g2');
  const all = [host, g1, g2];
  host.on('dialog', d => d.accept());
  try {
    await host.goto(BASE + '/party.html');
    await host.fill('#name', 'Hosty');
    await host.click('#create');
    const code = await waitFor(async () => { const c = await txt(host, '#roomCode'); return /^\d{8}$/.test(c) && c; });
    await join(g1, code, 'Alice'); await join(g2, code, 'Bob');
    await waitFor(async () => (await txt(host, '#roomNote')).startsWith('3/6'), 20000);
    ok('3 players in room', true);

    // Chat
    await g1.click('#chatOpen');
    await g1.fill('#chatInput', 'hello <img src=x onerror=alert(1)>');
    await g1.click('#chatSend');
    await host.click('#chatOpen');
    const got = await waitFor(() => host.$eval('#chatPanel', e => e.textContent.includes('hello <img') && !e.querySelector('img[src="x"]')), 8000).catch(() => false);
    ok('chat delivered to host, markup shown as text', !!got);
    await host.click('#chatClose'); await g1.click('#chatClose').catch(() => {});

    // Guest rename
    await g2.click('#renameParty');
    await g2.fill('#renameDialog input', 'Bobby').catch(async () => { await g2.fill('#renameInput', 'Bobby'); });
    await g2.click('#renameSave');
    await waitFor(async () => (await rosterText(host)).includes('Bobby'), 8000).then(() => ok('guest rename reaches host', true)).catch(() => ok('guest rename reaches host', false, '(selector?)'));
    await g2.evaluate(() => { const d = document.querySelector('#renameDialog'); d.open && d.close(); });

    // B01 impersonation: raw peer with id 'host' joins and tries to kick Alice
    const imp = await newPage(browser, 'imp');
    await imp.goto(BASE + '/party.html');
    const impResult = await imp.evaluate(async ({ code }) => {
      await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.5/peerjs.min.js'; s.onload = res; s.onerror = rej; document.head.append(s); });
      const p = new Peer('host');
      await new Promise(r => p.on('open', r));
      const ch = p.connect('card-universe-brineplay-party-v51-' + code, { label: 'party-v50', reliable: true, serialization: 'json' });
      let snap = null;
      ch.on('data', raw => { const m = typeof raw === 'string' ? JSON.parse(raw) : raw; if (m.type === 'snapshot') snap = m.data; });
      await new Promise(r => ch.on('open', r));
      ch.send(JSON.stringify({ type: 'hello', name: 'Mallory', secret: 'ab'.repeat(16), watch: false, sandboxV1: true }));
      await new Promise(r => setTimeout(r, 1500));
      const players = snap && snap.room.players.map(x => x.id + ':' + x.name);
      const alice = snap && snap.room.players.find(x => x.name === 'Alice');
      if (alice) ch.send(JSON.stringify({ type: 'kick', id: alice.id }));
      await new Promise(r => setTimeout(r, 1500));
      const after = snap && snap.room.players.map(x => x.name);
      return { players, after };
    }, { code });
    ok('B01 impersonator gets a prefixed id, not "host"', impResult.players && impResult.players.some(s => s.startsWith('peer-host:Mallory')), JSON.stringify(impResult.players));
    ok('B01 impersonator cannot kick', impResult.after && impResult.after.includes('Alice'), JSON.stringify(impResult.after));

    // Real host kicks Mallory
    const kicked = await host.evaluate(() => {
      const li = [...document.querySelectorAll('#roster .roster-item')].find(e => e.textContent.includes('Mallory'));
      const b = li && [...li.querySelectorAll('button')].find(b => /kick/i.test(b.textContent));
      if (b) { b.click(); return true; } return false;
    });
    await sleep(800);
    ok('host can kick a guest', kicked && !(await rosterText(host)).includes('Mallory'));
    await imp.context().close();

    // Spectator
    const spec = await newPage(browser, 'spec');
    await join(spec, code, 'Watcher', true);
    const specOk = await waitFor(() => spec.$eval('#spectatorScreen', e => !e.hidden && getComputedStyle(e).display !== 'none'), 10000).catch(() => false);
    ok('spectator joins in watch-only mode', !!specOk, await txt(host, '#roomNote'));
    const seen = await waitFor(async () => (await txt(g1, '#roomNote')).includes('Watching: Watcher') && (await txt(host, '#roomNote')).includes('Watching: Watcher'), 8000).catch(() => false);
    ok('B24 players see who is watching', !!seen, await txt(g1, '#roomNote'));

    const tiles0 = await host.$$eval('#library .game-tile', els => els.map(e => e.dataset.game)).catch(() => []);
    // Vote mode: everyone votes for the same game
    await host.click('#votePick');
    await waitFor(() => host.$eval('#openChooser', e => !e.disabled), 8000);
    await host.click('#openChooser');
    await waitFor(async () => (await screen(g2)) === 'select', 8000);
    const game = process.env.GAME || 'crazy8';
    const tiles = await host.$$eval('#library .game-tile', els => els.map(e => e.dataset.game));
    const pick = tiles.includes(game) ? game : tiles[0];
    for (const p of [host, g1, g2]) { await p.click(`#library .game-tile[data-game="${pick}"]`); await sleep(300); }
    await waitFor(async () => (await screen(g1)) === 'match', 15000);
    ok('vote mode: unanimous vote starts the match', true, pick);
    ok('B41 Combined Durak is no longer offered', !tiles.includes('durak-combined') && tiles.includes('durak-transfer'), tiles.length + ' games');

    // Reconnect mid-match: reload Alice's tab (same sessionStorage secret) and rejoin
    await g1.reload();
    await sleep(1500);
    const offline = await rosterText(host);
    await g1.fill('#name', 'Alice');
    await g1.click('#join').catch(() => {});
    await g1.fill('#code', code);
    await g1.click('#connect');
    const back = await waitFor(async () => (await screen(g1)) === 'match', 15000).catch(() => false);
    ok('guest reconnects into the running match with the same seat', !!back && (await txt(host, '#roomNote')).startsWith('3/6'), await txt(host, '#roomNote'));

    await spec.context().close();
    const gone = await waitFor(async () => !(await txt(host, '#roomNote')).includes('Watcher'), 25000).catch(() => false);
    ok('B24 spectator name disappears after they leave', !!gone, await txt(host, '#roomNote'));
    // Takeover: Bob leaves for good; host replaces him with a bot
    await g2.context().close();
    await sleep(2500);
    const step = p => p.evaluate(() => {
      const vis = e => e && !e.disabled && (e.offsetWidth || e.offsetHeight);
      const pick = a => a[Math.random() * a.length | 0];
      const ch = [...document.querySelectorAll('#choices button')].filter(vis).filter(b => !/cancel/i.test(b.textContent));
      if (ch.length) return pick(ch).click();
      const c = [...document.querySelectorAll('#friendHand .legal')].filter(vis), a = [...document.querySelectorAll('#actions button')].filter(vis);
      if (c.length && (!a.length || Math.random() < .8)) return pick(c).click();
      if (a.length) pick(a).click();
    });
    let took = false; const t0 = Date.now();
    while (Date.now() - t0 < 90000 && !took) {
      took = await host.evaluate(() => { const b = document.querySelector('#status button'); if (b && /bot/i.test(b.textContent)) { b.click(); return b.textContent; } return false; });
      if (took || (await screen(host)) === 'end') break;
      await step(host); await step(g1); await sleep(150);
    }
    await sleep(1000);
    const r = await rosterText(host);
    ok('host replaces a disconnected player with a bot', !!took && /🤖/.test(r), String(took) + ' | ' + r.slice(0, 160));

    console.log('ERRORS:', [].concat(...[host, g1].map(p => p.errors || [])));
    for (const p of [host, g1]) await p.screenshot({ path: `${OUT}/scen-${p.label}.png` });
  } catch (e) {
    console.log('FATAL', e.stack);
    for (const p of all) { try { await p.screenshot({ path: `${OUT}/fail-${p.label}.png` }); } catch (_) {} }
    console.log('ERRORS:', [].concat(...all.map(p => p.errors || [])));
  }
  await browser.close();
})();

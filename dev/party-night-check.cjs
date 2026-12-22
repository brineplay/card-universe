// 7.9 party night and magic show, on phones connected by the nearby (no internet) QR link only: every outside
// address is blocked and the pages load from the offline copy. PLAYERS=3 (default) to 6 phones.
// 1. The host plans a party night of 3 games and starts it; every phone sees "Game 1 of 3".
// 2. After each game every phone shows the running scoreboard; the points add up (3 a win, 1 for playing).
// 3. Between games a guest performs a magic show for the others: the volunteer picks on their own phone, the
//    audience sees the volunteer's card, the magician never does; everyone reacts; the points go on the board.
// 4. After the last game every phone shows the trophy screen; the host takes everyone back to the lobby.
// Run: npm run serve (in another terminal, from dev/), then node dev/party-night-check.cjs
// LANGUAGE=ru (or any app language) plays the same night in that language and lists any English text left on
// the party night and magic show screens.
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080';
const N = Math.max(3, Math.min(6, +process.env.PLAYERS || 3));
const LANG = process.env.LANGUAGE || '';
const english = new Map();
// Text left in English on the new screens (player names, card names like "K♠" and short codes are fine).
const NAMES = /^(Hosty|Gina|Gus|Lena|Omar|Pia)$/;
async function scanEnglish(p, where) {
  if (!LANG) return;
  const found = await p.evaluate(() => {
    const out = [], roots = document.querySelectorAll('#nightPanel, #nightChip, #nightResult, #nightTrophy, #magicShow, #showEntry, dialog.cu-show-dialog[open]');
    for (const r of roots) {
      const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT);
      for (let n; (n = w.nextNode());) {
        const el = n.parentElement; if (!el || !(el.offsetWidth || el.offsetHeight) || el.closest('[data-user-text]')) continue;
        const t = n.textContent.trim(); if (/[A-Za-z]{3,}/.test(t)) out.push(t);
      }
    }
    return out;
  });
  for (const t of found) { const words = t.match(/[A-Za-z]{3,}/g).filter(w => !NAMES.test(w)); if (words.length && !english.has(t)) english.set(t, where); }
}
const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const GUEST_CONFIG = 'window.CARD_UNIVERSE_API = {"url": "", "home": ""};';
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitFor(fn, ms = 15000, step = 200) { const t = Date.now(); while (Date.now() - t < ms) { const v = await fn().catch(() => null); if (v) return v; await sleep(step); } throw new Error('timeout waiting'); }
let failed = 0; const ok = (name, pass, info = '') => { if (!pass) failed++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (info ? '  [' + info + ']' : '')); };
const outside = [];
async function open(browser, label) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  await ctx.route('**/*', route => {
    const u = route.request().url();
    if (u.startsWith(BASE) && /\/account-config\.js(\?|$)/.test(u)) return route.fulfill({ status: 200, contentType: 'application/javascript', body: GUEST_CONFIG });
    if (u.startsWith(BASE) || u.startsWith('data:') || u.startsWith('blob:')) return route.continue();
    outside.push(label + ' ' + u.slice(0, 80)); return route.abort();
  });
  if (LANG) await ctx.addInitScript(l => { try { localStorage.setItem('card-universe-app-language', l); } catch (e) {} }, LANG);
  const page = await ctx.newPage(); page.errors = []; page.label = label;
  page.on('pageerror', e => page.errors.push(label + ' pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') { const t = m.text(); if (!/ERR_FAILED|ERR_INTERNET_DISCONNECTED|net::|Failed to load resource|firebase|gstatic/i.test(t)) page.errors.push(label + ' console: ' + t); } });
  page.on('dialog', d => d.accept());
  await page.goto(BASE + '/party.html');
  await page.evaluate(() => navigator.serviceWorker && navigator.serviceWorker.ready).catch(() => {});
  await sleep(LANG ? 4000 : 600); // the language pack is kept for offline play 3 seconds after the first load
  await ctx.setOffline(true); await page.reload(); await page.waitForSelector('#nearby');
  page.offlineLoad = await page.evaluate(() => !navigator.onLine && !!document.getElementById('nearby'));
  await ctx.setOffline(false);
  return page;
}
const screen = p => p.evaluate(() => document.querySelector('.party-app').dataset.screen || '');
const code = p => p.$eval('dialog.nearby-dialog canvas.nearby-qr', c => c.dataset.code).catch(() => null);
async function paste(p, text) { await p.evaluate(() => document.querySelector('dialog.nearby-dialog details.nearby-paste').open = true); await p.fill('dialog.nearby-dialog details.nearby-paste textarea', text); await p.click('dialog.nearby-dialog details.nearby-paste button'); }
// The nearby dialog has its own English and Russian texts: pass both (other languages are translated on the page).
const clickButton = (p, texts) => p.evaluate(texts => { if (window.CardLocales?.t) texts = texts.concat(window.CardLocales.t(texts[0])); const b = [...document.querySelectorAll('dialog.nearby-dialog button')].find(x => texts.some(t => x.textContent.trim().startsWith(t))); if (b) b.click(); return !!b; }, texts);
const step = p => p.evaluate(() => {
  const vis = e => e && !e.disabled && (e.offsetWidth || e.offsetHeight); const pick = a => a[Math.random() * a.length | 0];
  const ch = [...document.querySelectorAll('#choices button')].filter(vis).filter(b => !/cancel/i.test(b.textContent)); if (ch.length) return pick(ch).click();
  const c = [...document.querySelectorAll('#friendHand .legal')].filter(vis), a = [...document.querySelectorAll('#actions button')].filter(vis);
  if (c.length && (!a.length || Math.random() < .8)) return pick(c).click(); if (a.length) pick(a).click();
}).catch(() => {});
const night = p => p.evaluate(() => window.CUPartyAPI.snapshot?.room?.night || null);
(async () => {
  const browser = await chromium.launch();
  const all = [];
  try {
    const host = await open(browser, 'host'); all.push(host);
    await host.fill('#name', 'Hosty'); await host.click('#nearby'); await host.click('#nearbyHost');
    let invite = await waitFor(() => code(host), 10000);
    const names = ['Gina', 'Gus', 'Lena', 'Omar', 'Pia'];
    for (let k = 1; k < N; k++) {
      const g = await open(browser, 'g' + k); all.push(g);
      await g.fill('#name', names[k - 1]); await g.click('#nearby'); await g.click('#nearbyJoin');
      await waitFor(() => g.$('dialog.nearby-dialog details.nearby-paste'), 5000);
      if (k > 1) { await clickButton(host, ['Add another player', 'Добавить ещё игрока']); invite = await waitFor(async () => { const c = await code(host); return c && c !== invite ? c : null; }, 10000); }
      await paste(g, invite);
      const reply = await waitFor(() => code(g), 15000);
      await clickButton(host, ['Scan their code', 'Сканировать их код']); await paste(host, reply);
      await waitFor(() => host.$('dialog.nearby-dialog .nearby-ok'), 20000);
    }
    await clickButton(host, ['Done', 'Готово']);
    ok(`host sees ${N} players`, !!await waitFor(async () => (await host.textContent('#roomNote')).startsWith(N + '/6'), 15000).catch(() => false));
    ok('every page opened from the offline copy', all.every(p => p.offlineLoad));
    const [g1, g2] = [all[1], all[2]];

    // 1. Plan and start a party night of 3 games.
    ok('host sees the party night planner', await host.isVisible('#nightPanel .cu-night-plan'));
    ok('guests see the party night note, not the planner', await g1.isVisible('#nightPanel') && !(await g1.$('#nightPanel .cu-night-plan')));
    await host.evaluate(() => { const s = document.querySelector('#nightPanel select'); s.value = '3'; s.dispatchEvent(new Event('change', { bubbles: true })); });
    const planned = await host.$$eval('#nightPanel .cu-night-plan li', li => li.length);
    ok('the plan has 3 games', planned === 3, String(planned));
    await host.click('#nightPanel .cu-night-swap');
    // Quick games so random taps finish them: pick from what fits this many players.
    const games = await host.evaluate(n => { const api = window.CUPartyAPI, want = ['blackjack', 'ochko', 'war', 'eights', 'classic', 'cheat', 'fish']; return want.filter(g => api.gameAllowed(g, n)).slice(0, 3); }, N);
    await host.evaluate(g => { window.CUNight._test.plan.games.splice(0, 3, ...g); }, games);
    await host.screenshot({ path: `${OUT}/night-planner-${N}.png` }); await scanEnglish(host, 'night-planner');
    await host.evaluate(() => window.CUPartyAPI.rerender());
    await host.click('#nightPanel .cu-night-actions .primary');
    const started = await waitFor(async () => { for (const p of all) if ((await screen(p)) !== 'match') return false; return true; }, 15000).catch(() => false);
    ok('party night starts the first game on every phone', !!started, games.join(','));
    ok('every phone shows "Game 1 of 3"', (await Promise.all(all.map(p => p.textContent('#nightChip').catch(() => '')))).every(t => /\b1\D+3\b/.test(t)));
    await g1.screenshot({ path: `${OUT}/night-chip-${N}.png` }); await scanEnglish(g1, 'night-chip');

    async function playToEnd(label) {
      for (let i = 0; i < 1200; i++) { for (const p of all) await step(p); await sleep(60); if ((await screen(host)) === 'end') break; }
      const ended = await waitFor(async () => { for (const p of all) if ((await screen(p)) !== 'end') return false; return true; }, 20000).catch(() => false);
      ok(label + ' ends on every phone', !!ended);
    }
    for (let game = 1; game <= 3; game++) {
      await playToEnd('game ' + game);
      const N0 = await night(host);
      const sum = Object.values(N0.scores).reduce((a, b) => a + b, 0), last = N0.results[N0.results.length - 1];
      const expect = N0.results.reduce((a, r) => a + r.winners.length * 3 + (N - r.winners.length), 0) + (N0.extras || []).reduce((a, x) => a + Object.values(x.pts).reduce((s, v) => s + v, 0), 0);
      ok(`after game ${game}: points add up (3 a win, 1 for playing)`, sum === expect && !!last, sum + ' vs ' + expect);
      if (game < 3) {
        const boards = await Promise.all(all.map(p => p.$$eval('#nightResult .cu-night-row', r => r.length).catch(() => 0)));
        ok(`after game ${game}: every phone shows the scoreboard with ${N} rows`, boards.every(n => n === N), boards.join(','));
        ok('the usual "Play again" is replaced by "Next game"', !(await host.isVisible('#again')) && await host.isVisible('#nightResult .party-grid .primary'));
        ok('guests wait for the host', (await g1.textContent('#nightResult')).includes(await g1.evaluate(() => window.CardLocales.t('Waiting for the host to start the next game.'))));
        if (game === 1) await host.screenshot({ path: `${OUT}/night-scoreboard-${N}.png` }); await scanEnglish(host, 'night-scoreboard');
        if (game === 1) {
          // 3. Magic show between games. With 3 phones the host performs; with more, a guest performs (their
          //    commands travel through the host). The next phone is the volunteer, the rest are the audience.
          const magI = N >= 4 ? 1 : 0, volI = magI + 1, mag = all[magI], vol = all[volI], volName = magI ? 'Gus' : 'Gina';
          const audience = all.filter((_, i) => i !== magI && i !== volI);
          ok('every phone offers the magic show between games', (await Promise.all(all.map(p => p.isVisible('#showEntry')))).every(Boolean));
          await mag.click('#showEntry .cu-show-open');
          await mag.waitForSelector('dialog.cu-show-dialog[open]');
          await mag.evaluate(() => { const b = [...document.querySelectorAll('.cu-show-trick')].find(x => x.textContent.includes(window.CardLocales.t('The Key Card'))); b && b.click(); });
          await mag.evaluate(n => { const b = [...document.querySelectorAll('.cu-show-vols button')].find(x => x.textContent.includes(n)); b && b.click(); }, volName);
          await mag.screenshot({ path: `${OUT}/show-dialog-${N}.png` }); await scanEnglish(mag, 'show-dialog');
          await mag.click('dialog.cu-show-dialog .primary.wide');
          ok('the show opens on every phone', !!await waitFor(async () => { for (const p of all) if ((await screen(p)) !== 'show') return false; return true; }, 10000).catch(() => false));
          const roles = await Promise.all(all.map(p => p.evaluate(() => window.CUPartyAPI.snapshot.show.role)));
          ok('roles: magician, volunteer, audience', roles[magI] === 'mag' && roles[volI] === 'vol' && roles.filter(r => r === 'aud').length === N - 2, roles.join(','));
          let shots = 0; const sawSecret = { mag: false, aud: false };
          for (let i = 0; i < 40; i++) {
            const v = await host.evaluate(() => window.CUMagicShow._test.live() && { phase: window.CUMagicShow._test.live().phase });
            if (!v || v.phase !== 'perform') break;
            await sleep(350);
            const audSees = await audience[audience.length - 1].evaluate(() => !!document.querySelector('#magicShow .mg-maxzone .mg-card:not(.back)'));
            const magSees = await mag.evaluate(() => !!document.querySelector('#magicShow .mg-maxzone .mg-card:not(.back)'));
            if (i < 6) await scanEnglish(audience[audience.length - 1], 'show-audience'); sawSecret.aud = sawSecret.aud || audSees; sawSecret.mag = sawSecret.mag || magSees;
            const now = await mag.evaluate(() => window.CUPartyAPI.snapshot.show.now);
            if (!now) { await sleep(300); continue; }
            if (now.who === 'vol') {
              if (shots++ < 2) await vol.screenshot({ path: `${OUT}/show-volunteer-${shots}-${N}.png` }); await scanEnglish(vol, 'show-volunteer');
              await vol.evaluate(() => { const b = document.querySelector('#magicShow .cu-show-choose .cu-show-fan .mg-card, #magicShow .cu-show-choose button, #magicShow .cu-show-choose .mg-card'); b && b.click(); });
            } else {
              // The magician follows Max's method through the page's own buttons (the host knows the method).
              const sol = await host.evaluate(() => { const sh = window.CUMagicShow._test.live(), E = window.CUMagicEngine, pd = E.pending(sh.T, sh.S); return { ask: pd.ask || null, right: pd.ask ? E.solve(sh.T, sh.S) : null, label: pd.ask === 'tap' ? E.label(E.parse(E.solve(sh.T, sh.S))) : null }; });
              await mag.evaluate(sol => {
                const box = document.querySelector('#magicShow .cu-show-choose');
                if (!box) return;
                if (!sol.ask) return box.querySelector('button').click();
                if (sol.ask === 'option') return box.querySelectorAll('.mg-options button')[sol.right].click();
                if (sol.ask === 'tap') return [...box.querySelectorAll('.mg-card')].find(c => c.title === sol.label).click();
              }, sol);
            }
            await sleep(250);
          }
          await mag.screenshot({ path: `${OUT}/show-magician-${N}.png` }); await scanEnglish(mag, 'show-magician');
          ok('the audience sees the volunteer’s card, the magician never does', sawSecret.aud && !sawSecret.mag, JSON.stringify(sawSecret));
          ok('the trick works and the reveal shows on every phone', !!await waitFor(async () => { for (const p of all) if (!(await p.isVisible('#magicShow .cu-show-result.ok'))) return false; return true; }, 10000).catch(() => false));
          await vol.screenshot({ path: `${OUT}/show-reveal-${N}.png` }); await scanEnglish(vol, 'show-reveal');
          const spotter = audience[0];
          await vol.click('#magicShow .cu-show-result .party-grid .primary');           // volunteer: fooled
          await spotter.click('#magicShow .cu-show-result .party-grid button:not(.primary)'); // I know how
          await spotter.waitForSelector('#magicShow .cu-show-quiz button');
          await spotter.screenshot({ path: `${OUT}/show-quiz-${N}.png` }); await scanEnglish(spotter, 'show-quiz');
          await spotter.evaluate(() => { const v = window.CUPartyAPI.snapshot.show, T = window.CUMagicTricks.byId[v.trick], bs = [...document.querySelectorAll('#magicShow .cu-show-quiz button')]; (bs.find(b => b.textContent === window.CardLocales.t(T.how)) || bs[0]).click(); });
          for (const p of audience.slice(1)) await p.click('#magicShow .cu-show-result .party-grid .primary');
          ok('everyone reacted: the show is done', !!await waitFor(() => host.evaluate(() => window.CUPartyAPI.snapshot.show?.phase === 'done'), 10000).catch(() => false));
          const pts = await host.evaluate(() => window.CUPartyAPI.snapshot.show.points);
          const ids = await host.evaluate(() => window.CUPartyAPI.room.players.map(p => p.id));
          ok('points: the magician 1 per friend fooled, the spotter 1', pts[ids[magI]] === N - 2 && pts[ids[all.indexOf(spotter)]] === 1, JSON.stringify(pts));
          await mag.screenshot({ path: `${OUT}/show-done-${N}.png` }); await scanEnglish(mag, 'show-done');
          await mag.click('#magicShow .cu-show-result .primary.wide');
          ok('closing the show returns everyone to the scoreboard', !!await waitFor(async () => { for (const p of all) if ((await screen(p)) !== 'end') return false; return true; }, 10000).catch(() => false));
          const N1 = await night(host);
          ok('the magic show points are on the party night scoreboard', (N1.extras || []).length === 1);
        }
        await host.click('#nightResult .party-grid .primary');
        ok(`game ${game + 1} starts on every phone`, !!await waitFor(async () => { for (const p of all) if ((await screen(p)) !== 'match') return false; return true; }, 15000).catch(() => false));
        ok(`every phone shows "Game ${game + 1} of 3"`, (await Promise.all(all.map(p => p.textContent('#nightChip').catch(() => '')))).every(t => new RegExp('\\b' + (game + 1) + '\\D+3\\b').test(t)));
      }
    }
    // 4. Trophies.
    ok('every phone shows the trophy screen', !!await waitFor(async () => { for (const p of all) if (!(await p.isVisible('#nightTrophy'))) return false; return true; }, 10000).catch(() => false));
    const champ = await host.textContent('#nightTrophy .cu-night-champ');
    ok('the champion is named', champ.length > 3, champ.trim());
    ok('the podium shows the top players', (await host.$$('#nightTrophy .cu-night-step')).length === Math.min(3, N));
    await host.screenshot({ path: `${OUT}/night-trophy-host-${N}.png`, fullPage: true }); await scanEnglish(host, 'night-trophy-host');
    await g1.screenshot({ path: `${OUT}/night-trophy-guest-${N}.png`, fullPage: true }); await scanEnglish(g1, 'night-trophy-guest');
    const rec = await g1.evaluate(() => JSON.parse(localStorage.getItem('cu-party-nights-v1') || '{}'));
    ok('the night is counted on the phone', rec.nights === 1, JSON.stringify(rec));
    await host.click('#nightTrophy .party-grid button:not(.primary)');
    ok('back to the lobby on every phone, night cleared', !!await waitFor(async () => { for (const p of all) if ((await screen(p)) !== 'waiting') return false; return !(await night(host)); }, 10000).catch(() => false));
    ok('no request left the local site', outside.length === 0, outside.slice(0, 3).join(', '));
    const errors = [].concat(...all.map(p => p.errors));
    ok('no page errors', errors.length === 0, errors.slice(0, 5).join(' | '));
  } catch (e) {
    failed++; console.log('FATAL', e.stack);
    for (const p of all) { try { await p.screenshot({ path: `${OUT}/night-fail-${p.label}.png` }); } catch (_) {} }
  }
  await browser.close();
  if (LANG) { console.log(english.size ? 'English text left (' + LANG + '):' : 'No English text left on the new screens (' + LANG + ')'); for (const [t, w] of english) console.log('  ' + w + ': ' + t.slice(0, 140)); }
  console.log(failed ? failed + ' FAILED' : 'ALL PASSED');
  process.exit(failed ? 1 : 0);
})();

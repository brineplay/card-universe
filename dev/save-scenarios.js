const { chromium } = require('playwright');
// Cloud-save scenarios against a fake Firebase (no live service). Needs only the static server (npm run serve).
const { makeStore, device } = require('./mock-firebase');
const BASE = process.env.BASE || 'http://127.0.0.1:8080';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
function check(name, ok, info = '') { results.push({ name, ok, info }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (info ? ' — ' + info : '')); }
async function open(d, uid) {
  await d.page.goto(BASE + '/club.html');
  if (uid !== undefined) await d.page.evaluate(u => { if (u) localStorage.setItem('mock-user', JSON.stringify({ uid: u })); else localStorage.removeItem('mock-user'); }, uid);
  await d.page.reload();
  await d.page.waitForFunction(() => window.CUCloud && window.CUEconomy);
}
const st = d => d.page.evaluate(() => CUCloud.state.kind);
const coins = d => d.page.evaluate(() => CUEconomy.state().coins);
const econ = d => d.page.evaluate(() => CUEconomy.state());
const play = (d, won, n = 1) => d.page.evaluate(([won, n]) => { for (let i = 0; i < n; i++) CUEconomy.record('durak', won, 'm-' + Math.random().toString(36).slice(2)); }, [won, n]);
async function waitState(d, kinds, ms = 15000) { const t = Date.now(); while (Date.now() - t < ms) { const k = await st(d); if (kinds.includes(k)) return k; await sleep(200); } return await st(d); }
const cloudCoins = (store, uid) => { const d = store.docs.get('players/' + uid); if (!d) return null; const e = d.data.items.find(x => x.k === 'cu-economy-v1'); return e ? JSON.parse(e.v).coins : null; };
const recov = d => d.page.evaluate(() => JSON.parse(localStorage.getItem('cu-cloud-recovery-v1') || '[]').map(x => ({ owner: x.owner, reason: x.reason })));
(async () => {
  const browser = await chromium.launch();
  const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
  const run = (n) => !only || only.includes(n);
  // S1 guest progress then create new account: progress kept?
  if (run('s1')) {
    const store = makeStore(); const A = await device(browser, store, BASE, 'A');
    await open(A, null); await play(A, true, 4); const before = await coins(A);
    await A.page.evaluate(() => window.__mockSignIn('newuser')); await sleep(2000); await waitState(A, ['saved']);
    check('S1 guest progress kept when creating a new account', await coins(A) === before && cloudCoins(store, 'newuser') === before, `before ${before} after ${await coins(A)} cloud ${cloudCoins(store, 'newuser')}`);
    await A.ctx.close();
  }
  // S2 two devices, A offline plays, B online plays; A reconnects
  if (run('s2')) {
    const store = makeStore(); const A = await device(browser, store, BASE, 'A'), B = await device(browser, store, BASE, 'B');
    await open(A, 'u1'); await waitState(A, ['saved', 'pending']); await play(A, true, 1); await sleep(2000); await waitState(A, ['saved']);
    await open(B, 'u1'); await sleep(2000); await waitState(B, ['saved']);
    const start = await coins(B);
    await A.page.evaluate(() => { window.__offline = true; window.dispatchEvent(new Event('offline')); });
    const a0 = await coins(A); await play(A, true, 4); const aDelta = (await coins(A)) - a0;
    await play(B, false, 3); await sleep(2500); await sleep(2000); await waitState(B, ['saved']); const bCloud = cloudCoins(store, 'u1');
    await A.page.evaluate(() => { window.__offline = false; window.dispatchEvent(new Event('online')); });
    await sleep(4000); await sleep(2000); await waitState(A, ['saved']); await sleep(1500);
    const a = await coins(A), cl = cloudCoins(store, 'u1');
    check('S2 offline progress on device A survives when device B also played', a === bCloud + aDelta && cl === bCloud + aDelta, `A ${a} cloud ${cl} expected ${bCloud + aDelta}; recoveries ${JSON.stringify(await recov(A))}`);
    const ea = await econ(A);
    check('S2 match history from both devices kept', ea.history.length === 1 + 4 + 3, 'history ' + ea.history.length);
    const prof = await A.page.evaluate(() => JSON.parse(localStorage.getItem('cu-profile') || '{}'));
    check('S2 profile games and wins from both devices kept', prof.games === 8 && prof.wins === 5, JSON.stringify(prof));
    await A.ctx.close(); await B.ctx.close();
  }
  // S3 corrupt local economy while signed in
  if (run('s3')) {
    const store = makeStore(); const A = await device(browser, store, BASE, 'A');
    await open(A, 'u3'); await waitState(A, ['saved', 'pending']); await play(A, true, 10); await sleep(2000); await waitState(A, ['saved']);
    const good = await coins(A);
    await A.page.evaluate(() => localStorage.setItem('cu-economy-v1', '{"version":1,"coins":5'));
    console.log('   cloud before reload', cloudCoins(store, 'u3'));
    await A.page.reload(); await A.page.waitForFunction(() => window.CUEconomy); await sleep(5000); await waitState(A, ['saved', 'conflict']);
    const c = await coins(A), cl = cloudCoins(store, 'u3');
    const kept = await A.page.evaluate(() => localStorage.getItem('cu-economy-v1-unreadable'));
    check('S3 damaged local save does not wipe the cloud save', cl === good && c === good, `good ${good} local ${c} cloud ${cl} rawKept ${!!kept}`);
    await A.ctx.close();
  }
  // S5 size of a long-time heavy player's save
  if (run('s5')) {
    const store = makeStore(); const A = await device(browser, store, BASE, 'A');
    await open(A, null);
    const size = await A.page.evaluate(() => {
      const E = CUEconomy; let s = E.state();
      s.owned = E.catalog.filter(x => x.price > 0).map(x => x.id);
      const d = new Date(); s.history = [];
      for (let i = 0; i < 700; i++) s.history.push({ kind: 'match', game: 'durak', won: true, id: 'party:' + (10000000 + i) + ':' + i + ':' + Date.now(), date: d.toISOString().slice(0, 10) });
      s.achievements.claimed = Object.keys(E.Achievements?.ids || {}).slice(0, 700);
      localStorage.setItem(E.KEY, JSON.stringify(s));
      for (const m of ['durak', 'eights', 'fish', 'war', 'ochko', 'blackjack', 'nine', 'akulina']) for (const v of (m === 'durak' ? ['throw', 'transfer', 'combined'] : [''])) for (const n of [2, 3, 4]) localStorage.setItem(`card-universe-score-v1:${m}:${v}:${n}`, JSON.stringify({ rounds: 999, draws: 9, wins: Array(n).fill(300) }));
      const p = { name: 'Player', games: 5000, wins: 3000, seen: Array.from({ length: 200 }, (_, i) => '12345678:' + i + ':' + Date.now()), coach: { seen: [], completed: [], practiced: [], guidedWins: [] } };
      localStorage.setItem('cu-profile', JSON.stringify(p));
      try { return JSON.stringify(CUCloud.snapshot()).length } catch (e) { return 'ERR ' + e.message }
    });
    const ach = await A.page.evaluate(() => Object.keys(CUEconomy).join(','));
    check('S5 heavy player save fits the 180,000 character cloud limit', typeof size === 'number' && size < 180000, 'size ' + size);
    await A.ctx.close();
  }
  // S6 reward claimed on device B while device A plays offline: no double payout after merge
  if (run('s6')) {
    const store = makeStore(); const A = await device(browser, store, BASE, 'A'), B = await device(browser, store, BASE, 'B');
    await open(A, 'u6'); await sleep(2500); await open(B, 'u6'); await sleep(2500);
    await A.page.evaluate(() => { window.__offline = true; window.dispatchEvent(new Event('offline')); });
    const a0 = await coins(A); await play(A, true, 2); const aDelta = (await coins(A)) - a0;
    await play(B, true, 6); await sleep(2500);
    const q = await B.page.evaluate(() => { const s = CUEconomy.state(); return s.day.quests.find(q => !q.claimed && CUEconomy.progress(s, q, 'day') >= q.target); });
    const r = q ? await B.page.evaluate(id => CUCloud.claimReward({ type: 'quest', period: 'day', id }), q.id) : null;
    await sleep(2500); const bCloud = cloudCoins(store, 'u6');
    await A.page.evaluate(() => { window.__offline = false; window.dispatchEvent(new Event('online')); });
    await sleep(6000);
    const a = await coins(A), cl = cloudCoins(store, 'u6');
    const again = q ? await A.page.evaluate(id => CUCloud.claimReward({ type: 'quest', period: 'day', id }), q.id) : null;
    await sleep(1500);
    check('S6 quest claimed on B plus offline play on A merge without double payout', !!r?.ok && a === bCloud + aDelta && cl === a && !again?.ok && cloudCoins(store, 'u6') === a, `claim ${JSON.stringify(r)} bCloud ${bCloud} aDelta ${aDelta} A ${a} cloud ${cl} reclaim ${JSON.stringify(again)} cloudAfter ${cloudCoins(store, 'u6')}`);
    await A.ctx.close(); await B.ctx.close();
  }
  // S8 account switch u8a -> u8b -> u8a keeps both accounts' progress
  if (run('s8')) {
    const store = makeStore(); const A = await device(browser, store, BASE, 'A');
    await open(A, 'u8a'); await sleep(2000); await play(A, true, 3); await sleep(2500); const ca = await coins(A);
    await A.page.evaluate(() => window.__mockSignOut()); await sleep(500);
    await A.page.evaluate(() => window.__mockSignIn('u8b')); await sleep(3000); const cb0 = await coins(A);
    await play(A, false, 2); await sleep(2500); const cb = await coins(A);
    await A.page.evaluate(() => window.__mockSignOut()); await sleep(500);
    await A.page.evaluate(() => window.__mockSignIn('u8a')); await sleep(3000); const ca2 = await coins(A);
    check('S8 switching accounts keeps each account separate', cb0 === 300 && ca2 === ca && cloudCoins(store, 'u8a') === ca && cloudCoins(store, 'u8b') === cb, `a ${ca} b-start ${cb0} b ${cb} a-again ${ca2} cloud a ${cloudCoins(store, 'u8a')} b ${cloudCoins(store, 'u8b')}`);
    await A.ctx.close();
  }
  // S9 tab closed right after a win, reopened later: the win reaches the cloud
  if (run('s9')) {
    const store = makeStore(); let A = await device(browser, store, BASE, 'A');
    await open(A, 'u9'); await sleep(2500);
    await play(A, true, 1); const c = await coins(A);
    const state = await A.ctx.storageState(); await A.ctx.close();
    const ctx = await browser.newContext({ storageState: state, serviceWorkers: 'block' });
    await ctx.close();
    A = await device(browser, store, BASE, 'A2');
    await A.page.goto(BASE + '/club.html'); await A.page.evaluate(st => { for (const o of st.origins) for (const x of o.localStorage) localStorage.setItem(x.name, x.value); }, state);
    await A.page.reload(); await sleep(4000);
    check('S9 a win made just before closing the tab is uploaded on the next visit', cloudCoins(store, 'u9') === c, `local ${c} cloud ${cloudCoins(store, 'u9')}`);
    await A.ctx.close();
  }
  // S10 purchases on both devices while A offline
  if (run('s10')) {
    const store = makeStore(); const A = await device(browser, store, BASE, 'A'), B = await device(browser, store, BASE, 'B');
    await open(A, 'u10'); await sleep(2000); await A.page.evaluate(() => { const s = CUEconomy.state(); s.coins = 5000; localStorage.setItem(CUEconomy.KEY, JSON.stringify(s)); window.dispatchEvent(new Event('cu-economy-change')); }); await sleep(2500);
    await open(B, 'u10'); await sleep(2500);
    await A.page.evaluate(() => { window.__offline = true; window.dispatchEvent(new Event('offline')); });
    const ra = await A.page.evaluate(() => CUEconomy.buy('deck:matte-black'));
    const rb = await B.page.evaluate(() => CUEconomy.buy('table:dark-walnut')); await sleep(2500);
    await A.page.evaluate(() => { window.__offline = false; window.dispatchEvent(new Event('online')); }); await sleep(6000);
    const e = await econ(A);
    check('S10 items bought on two devices are both kept and both paid for', e.owned.includes('deck:matte-black') && e.owned.includes('table:dark-walnut') && e.coins === 5000 - 450 - 500 && cloudCoins(store, 'u10') === e.coins, `buy ${JSON.stringify(ra)} ${JSON.stringify(rb)} owned ${e.owned} coins ${e.coins}`);
    await A.ctx.close(); await B.ctx.close();
  }
  await browser.close();
  const failed = results.filter(r => !r.ok).map(r => r.name); console.log(failed.length ? 'FAILED: ' + JSON.stringify(failed) : 'all ' + results.length + ' save checks passed'); process.exitCode = failed.length ? 1 : 0;
})();

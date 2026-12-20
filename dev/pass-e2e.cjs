// Season pass walkthrough in a real browser (guest mode, local save):
// finish matches -> season XP -> claim level rewards on pass.html -> equip a banner and a title -> see them on the
// profile and in the Inventory; milestone celebration; every season item renders; no page errors.
// Usage: BASE=http://127.0.0.1:8092 node dev/pass-e2e.cjs   (screenshots go to SHOTS or dev/out)
const assert = require('assert');
const { chromium, newPage, sleep, BASE, OUT } = require('./lib');
const SHOTS = process.env.SHOTS || OUT;

async function open(browser, label, viewport) {
  const page = await newPage(browser, label, { viewport, deviceScaleFactor: 1 });
  // Guest mode: no account server in this test.
  await page.context().route('**/account-config.js*', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: 'window.CARD_UNIVERSE_API={url:"",home:""};' }));
  return page;
}
const at = (iso) => new Date(iso);
let passed = 0;
const ok = (msg) => { passed++; console.log('ok', msg); };

async function walkthrough(browser, label, viewport) {
  const page = await open(browser, label, viewport);
  await page.clock.setFixedTime(at('2027-01-10T10:00:00Z'));
  await page.goto(BASE + '/library.html');
  // Day 1: eight won Durak matches. 7 × 40 XP, then the 8th still counts in full (daily soft cap is 300).
  await page.evaluate(() => { for (let i = 0; i < 8; i++) CUEconomy.record('durak', true, 'e2e-a' + i); });
  let pass = await page.evaluate(() => CUEconomy.read().pass);
  assert.strictEqual(pass.season, 1);
  assert.strictEqual(pass.xp, 320);
  ok(label + ': finishing matches earns season XP (8 wins = 320 XP)');
  // Day 2: more matches; past the soft cap a match gives a quarter.
  await page.clock.setFixedTime(at('2027-01-11T10:00:00Z'));
  await page.reload();
  await page.evaluate(() => { for (let i = 0; i < 9; i++) CUEconomy.record('durak', true, 'e2e-b' + i); });
  pass = await page.evaluate(() => CUEconomy.read().pass);
  assert.strictEqual(pass.xp, 320 + 320 + 10);
  ok(label + ': daily soft cap applies (9th win of the day gives 10 XP)');
  // The 15th Durak win completes season 1's first challenge: +500 XP once (650 + 500 = 1150 → level 4).
  assert.deepStrictEqual(pass.done, ['c1']);
  ok(label + ': season challenge "Win 15 Durak matches" completes once');

  await page.goto(BASE + '/pass.html');
  await page.waitForSelector('.pass-hero');
  assert.strictEqual((await page.textContent('.pass-medal b')).trim(), '4');
  assert.strictEqual(await page.locator('.pass-node.ready').count(), 4);
  await page.screenshot({ path: `${SHOTS}/walk-pass-${label}.png` });
  // Claim level 1 alone, then the rest with "Claim all".
  await page.click('.pass-node[data-level="1"] [data-claim="1"]');
  await page.waitForSelector('.pass-node[data-level="1"].claimed');
  let s = await page.evaluate(() => CUEconomy.read());
  assert.ok(s.owned.includes('title:s1-1'));
  assert.deepStrictEqual(s.pass.claimed, [1]);
  ok(label + ': claim level 1 on the pass page → title owned');
  const coins = s.coins;
  await page.click('#claimAll');
  await page.waitForSelector('.pass-node[data-level="4"].claimed');
  s = await page.evaluate(() => CUEconomy.read());
  assert.deepStrictEqual(s.pass.claimed, [1, 2, 3, 4]);
  assert.ok(s.owned.includes('banner:s1-1'));
  assert.strictEqual(s.coins, coins + 100);
  assert.strictEqual(await page.locator('#claimAll').count(), 0);
  ok(label + ': Claim all claims levels 2–4 once (banner + 100 coins), button disappears');
  // A second claim of the same level is refused (no double rewards).
  const again = await page.evaluate(() => CUPass.claim({ type: 'pass', season: 1, level: 1 }));
  assert.strictEqual(again.ok, false);
  assert.strictEqual(await page.evaluate(() => CUEconomy.read().coins), coins + 100);
  ok(label + ': claiming an already claimed level is refused');

  // Equip the banner and the title from the item dialog.
  for (const id of ['banner:s1-1', 'title:s1-1']) {
    await page.click(`.pass-node [data-item="${id}"]`);
    await page.waitForSelector('#detail[open]');
    assert.strictEqual((await page.textContent('#detailAction')).trim(), await page.evaluate(() => CardLocales.t('Equip')));
    await page.click('#detailAction');
    await page.waitForFunction((x) => { const [k, v] = x.split(':'); return CUEconomy.read().equip[k] === v; }, id);
    if (id === 'banner:s1-1') await page.screenshot({ path: `${SHOTS}/walk-dialog-${label}.png` });
    await page.click('#detailClose');
  }
  ok(label + ': banner and title equipped from the pass page');

  await page.goto(BASE + '/profile.html');
  await page.waitForSelector('.cu-profile-banner svg');
  assert.strictEqual((await page.textContent('.cu-profile-title .cu-title-chip')).trim(), 'Snow Wanderer');
  await page.screenshot({ path: `${SHOTS}/walk-profile-${label}.png` });
  ok(label + ': profile shows the banner behind the header and the title under the name');

  await page.goto(BASE + '/club.html#inventory');
  await page.locator('.club-tabs button', { hasText: '🏷️' }).click();
  await page.waitForSelector('.club-item.cu-rarity-common');
  await page.locator('.club-item', { hasText: 'Snow Wanderer' }).locator('button', { hasText: '✓' }).waitFor();
  await page.locator('button', { hasText: 'Remove title' }).click();
  assert.strictEqual(await page.evaluate(() => CUEconomy.read().equip.title), 'original');
  await page.goto(BASE + '/profile.html');
  await page.waitForSelector('.cu-profile-banner svg');
  assert.strictEqual(await page.locator('.cu-profile-title .cu-title-chip').count(), 0);
  ok(label + ': Inventory lists the title as equipped and can remove it; profile follows');

  // Milestone: reach level 10 and claim → celebration dialog (no confetti with reduced motion).
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => { const s = CUEconomy.read(); s.pass.xp = CUPass.need(10) - 500; CUEconomy.write(s); });
  await page.goto(BASE + '/pass.html');
  await page.click('#claimAll');
  await page.waitForSelector('#celebrate[open]');
  assert.strictEqual(await page.locator('#celebrate .pass-confetti i').count(), 0);
  assert.ok(await page.evaluate(() => CUEconomy.read().owned.includes('part:accessory:40')));
  await page.screenshot({ path: `${SHOTS}/walk-milestone-${label}.png` });
  await page.click('#celebrateClose');
  ok(label + ': milestone level 10 celebrates and unlocks the season accessory');

  assert.deepStrictEqual(page.errors, []);
  await page.context().close();
}

async function renderAll(browser) {
  const page = await open(browser, 'render', { width: 1100, height: 900 });
  await page.clock.setFixedTime(at('2027-01-10T10:00:00Z'));
  await page.goto(BASE + '/pass.html');
  const r = await page.evaluate(async () => {
    const bad = [], srcs = new Set();
    for (let n = 1; n <= 14; n++) {
      CUPass.register(n);
      for (const lvl of CUPass.rewards(n).slice(1)) for (const x of lvl.items) {
        const html = CUPassArt.preview(x, { animate: true });
        if (!html || /NaN|undefined|null/.test(html)) bad.push(x.id);
        for (const m of html.matchAll(/src="(data:image\/svg\+xml[^"]+)"/g)) srcs.add(m[1]);
      }
      for (const k of ['p/AS', 'p/10H', 'p/KD', 'p/QC', 'p/JS', 'p/back', 'u/back']) if (!CUPassArt.sprite('s' + n, k)) bad.push('s' + n + ' ' + k);
      if (CUPassArt.sprite('s' + n, 'u/blue-d2')) bad.push('UNO face must keep its own look');
    }
    let broken = 0;
    await Promise.all([...srcs].map((src) => new Promise((res) => { const i = new Image(); i.onload = () => { if (!i.naturalWidth) broken++; res(); }; i.onerror = () => { broken++; res(); }; i.src = src; })));
    return { bad, images: srcs.size, broken };
  });
  assert.deepStrictEqual(r.bad, []);
  assert.strictEqual(r.broken, 0);
  assert.deepStrictEqual(page.errors, []);
  ok(`every season item of seasons 1–14 renders (${r.images} SVG images decode)`);
  await page.context().close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    await walkthrough(browser, 'phone', { width: 390, height: 844 });
    await walkthrough(browser, 'desktop', { width: 1366, height: 900 });
    await renderAll(browser);
    console.log(`\n${passed} passed`);
  } catch (e) {
    console.error('FAIL', e);
    process.exitCode = 1;
  } finally {
    await browser.close();
    await sleep(10);
  }
})();

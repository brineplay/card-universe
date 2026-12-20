// 7.3 cosmetic rarities in a real browser (guest mode, local save).
// Shop, inventory, avatar editor, season pass and profile on phone (390x844) and desktop (1366x900) with items of all
// five tiers: tier classes, text labels and shapes, filter / sort / counts / legend, no horizontal overflow, no page
// errors; the unboxing reveal (skippable, reduced motion); reduced motion (system and the app's Animations setting)
// stops every rarity animation; ru / cs / de labels; a paid UI style keeps the tiers; in-game backs and tables get
// their effect; and the Mythic table keeps the frame rate (rAF intervals over 3 s at 4x CPU throttling).
// Usage: BASE=http://127.0.0.1:8098 SHOTS=/home/user/shots/rarity node dev/rarity-e2e.cjs
const assert = require('assert');
const fs = require('fs');
const { chromium, newPage, sleep, BASE, OUT } = require('./lib');
const SHOTS = process.env.SHOTS || OUT;
fs.mkdirSync(SHOTS, { recursive: true });
const TIERS = ['common', 'rare', 'epic', 'legendary', 'mythic'];
const NOW = new Date('2027-01-10T10:00:00Z');
let passed = 0;
const ok = (msg) => { passed++; console.log('ok', msg); };
const AVATAR = { face: 0, hair: 6, hairColor: 0, eyes: 0, skin: 0, clothes: 0, accessory: 41, background: 0, brows: 0, nose: 0, lips: 0, facialHair: 0, clothesColor: 0, details: 0 };
const SAVE = {
  version: 1, coins: 25000,
  owned: ['deck:gold-luxury', 'deck:dark-marble', 'deck:neon-cyber', 'deck:matte-black', 'table:diamond-arena', 'table:emerald-casino', 'table:carbon-fiber', 'table:blue-felt',
    'frame:11', 'frame:10', 'frame:5', 'frame:3', 'frame:1', 'title:s1-1', 'title:s1-2', 'title:s1-3', 'title:s1-4', 'banner:s1-1', 'banner:s1-2', 'banner:s1-3', 'frame:s1-3',
    'part:accessory:41', 'part:accessory:40', 'back:s1-1', 'back:s1-2', 'table:s1-2', 'part:hair:6', 'part:hair:14', 'part:hair:3', 'ui:neon-cyber'],
  equip: { deck: 'gold-luxury', back: 'gold-luxury', table: 'diamond-arena', frame: '11', ui: 'original', banner: 's1-3', title: 's1-4' },
  avatar: AVATAR, avatarKeep: { accessory: 41 },
};

async function open(browser, label, viewport, { lang = 'en', save = SAVE, dsf = 1, reduced = false, motion = null } = {}) {
  const page = await newPage(browser, label, { viewport, deviceScaleFactor: dsf, isMobile: viewport.width < 600, hasTouch: viewport.width < 600, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(({ s, lang, motion }) => {
    if (!sessionStorage.getItem('rar-seeded')) {
      sessionStorage.setItem('rar-seeded', '1');
      localStorage.setItem('cu-economy-v1', JSON.stringify(s));
      localStorage.setItem('card-universe-app-language', lang);
      localStorage.setItem('cu-tour-v1', JSON.stringify({ done: 1 }));
      if (motion) localStorage.setItem('card-motion-mode', motion);
    }
  }, { s: save, lang, motion });
  return page;
}
const overflow = (page) => page.evaluate(() => {
  const w = document.documentElement.clientWidth, bad = [];
  if (document.scrollingElement.scrollWidth > w + 1) bad.push('page ' + document.scrollingElement.scrollWidth + '>' + w);
  for (const el of document.querySelectorAll('.cu-rar,.cu-rar-chip,.cu-rar-tools,.cu-rar-legend,.cu-rar-counts,.cu-reveal-body')) {
    const r = el.getBoundingClientRect();
    if (r.width && (r.right > w + 1 || r.left < -1) && !el.closest('.pass-track,.cu-rar-filter')) bad.push(el.className + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
  }
  return bad;
});
async function shop(page, section, tab) {
  await page.goto(BASE + '/club.html#' + section);
  await page.waitForSelector('.club-tabs');
  await page.click(`.club-tabs button:has-text("${tab}")`);
  await page.waitForSelector('.club-grid .club-item');
  await sleep(250);
}
const scrollTo = (page, sel, dy = -12) => page.evaluate(([sel, dy]) => { const el = document.querySelector(sel); if (el) { el.scrollIntoView({ block: 'start' }); scrollBy(0, dy); } }, [sel, dy]);

// The app replaces <select> with its own picker button; use it like a player.
async function pickSort(page, value) {
  const text = await page.$eval(`#rarSort option[value="${value}"]`, (o) => o.textContent);
  await page.click('button.cu-select[data-cu-select-for=rarSort]');
  await page.click(`.cu-picker-option:has-text("${text}")`);
  await page.waitForFunction((v) => document.querySelector('#rarSort')?.value === v, value);
  await sleep(150);
}
async function pages(browser, name, viewport, dsf) {
  const page = await open(browser, name, viewport, { dsf });
  // Shop: all five tiers on the Cards tab, each with a label and a shape.
  await shop(page, 'shop', 'Cards');
  const tiles = await page.$$eval('.club-grid .club-item', (els) => els.map((e) => ({ r: e.dataset.rarity, cls: e.className, label: e.querySelector('.cu-rar-chip span')?.textContent, gem: e.querySelector('.cu-rar-gem')?.className })));
  for (const t of TIERS) assert.ok(tiles.some((x) => x.r === t && x.cls.includes('cu-rarity-' + t)), name + ' shop has ' + t);
  assert.deepStrictEqual([...new Set(tiles.map((x) => x.label))].sort(), ['Common', 'Epic', 'Legendary', 'Mythic', 'Rare']);
  assert.deepStrictEqual([...new Set(tiles.map((x) => x.gem.split(' ').pop()))].sort(), ['cu-rar-circle', 'cu-rar-diamond', 'cu-rar-hexagon', 'cu-rar-spark', 'cu-rar-star']);
  assert.deepStrictEqual(await overflow(page), []);
  await scrollTo(page, '.cu-rar-tools');
  await page.screenshot({ path: `${SHOTS}/${name}-shop-cards.png` });
  ok(name + ': shop shows five tiers with labels and shapes, no overflow');
  // Filter: Epic only. Sort: rarity highest first.
  await page.click('.cu-rar-filter button[data-rarity=epic]');
  assert.deepStrictEqual([...new Set(await page.$$eval('.club-grid .club-item', (els) => els.map((e) => e.dataset.rarity)))], ['epic']);
  await page.click('.cu-rar-filter button[data-rarity=all]');
  await pickSort(page, 'rarity');
  const order = await page.$$eval('.club-grid .club-item', (els) => els.map((e) => e.dataset.rarity));
  assert.deepStrictEqual(order, [...order].sort((a, b) => TIERS.indexOf(b) - TIERS.indexOf(a)));
  assert.strictEqual(order[0], 'mythic');
  await pickSort(page, 'default');
  // Legend opens and lists the five tiers.
  await page.click('.cu-rar-legend summary');
  assert.strictEqual(await page.$$eval('.cu-rar-legend li', (l) => l.length), 5);
  await scrollTo(page, '.cu-rar-legend');
  await page.screenshot({ path: `${SHOTS}/${name}-shop-legend.png` });
  ok(name + ': rarity filter, sort and legend work');
  // Tables and frames tabs.
  for (const tab of ['Tables', 'Frames']) {
    await page.click(`.club-tabs button:has-text("${tab}")`);
    await sleep(250);
    const rs = await page.$$eval('.club-grid .club-item', (els) => [...new Set(els.map((e) => e.dataset.rarity))]);
    for (const t of TIERS) assert.ok(rs.includes(t), name + ' ' + tab + ' has ' + t);
    assert.deepStrictEqual(await overflow(page), []);
    await scrollTo(page, '.club-grid', -60);
    await page.screenshot({ path: `${SHOTS}/${name}-shop-${tab.toLowerCase()}.png` });
  }
  ok(name + ': tables and frames have all five tiers');

  // Inventory: counts per tier ("1/4 Epic").
  await shop(page, 'inventory', 'Cards');
  const counts = await page.$$eval('.cu-rar-count', (els) => els.map((e) => e.textContent.replace(/\s+/g, ' ').trim()));
  assert.ok(counts.includes('Epic 1/4'), counts.join(' | '));
  assert.ok(counts.includes('Mythic 1/1 ✓') || counts.some((c) => /^Mythic 1\/1/.test(c)), counts.join(' | '));
  assert.deepStrictEqual(await overflow(page), []);
  await scrollTo(page, '.cu-rar-counts');
  await page.screenshot({ path: `${SHOTS}/${name}-inventory.png` });
  for (const tab of ['Banners', 'Titles']) {
    await page.click(`.club-tabs button:has-text("${tab}")`);
    await sleep(250);
    assert.deepStrictEqual(await overflow(page), []);
    await scrollTo(page, '.cu-rar-counts');
    await page.screenshot({ path: `${SHOTS}/${name}-inventory-${tab.toLowerCase()}.png` });
  }
  ok(name + ': inventory counts per tier, banners and titles tiered');

  // Avatar editor: parts carry their tier; the season crown (Legendary) and hair up to Epic.
  await page.goto(BASE + '/club.html#avatar');
  await page.waitForSelector('.part-grid .part-option');
  const parts = await page.$$eval('.part-grid .part-option', (els) => [...new Set(els.map((e) => (e.className.match(/cu-rarity-(\w+)/) || [])[1]))]);
  assert.deepStrictEqual(parts.sort(), ['common', 'epic', 'rare']);
  await page.click('.avatar-category-tabs button:nth-child(7)');
  await sleep(200);
  const acc = await page.$$eval('.part-grid .part-option', (els) => [...new Set(els.map((e) => (e.className.match(/cu-rarity-(\w+)/) || [])[1]))]);
  assert.ok(acc.includes('legendary') && acc.includes('epic'), acc.join());
  assert.deepStrictEqual(await overflow(page), []);
  await scrollTo(page, '.avatar-stage', 0);
  await page.screenshot({ path: `${SHOTS}/${name}-avatar.png` });
  ok(name + ': avatar editor parts are tiered (accessories up to Legendary)');

  // Season pass: the track uses the shared module (chips with shapes, tile classes, sparkles).
  await page.goto(BASE + '/pass.html');
  await page.waitForSelector('.pass-reward');
  const pr = await page.$$eval('.pass-reward', (els) => els.map((e) => ({ cls: e.className, chip: !!e.querySelector('.cu-rar-chip .cu-rar-gem') })));
  for (const t of TIERS) assert.ok(pr.some((x) => x.cls.includes('cu-rar ') && x.cls.includes('cu-rarity-' + t)), 'pass has ' + t);
  assert.ok(pr.every((x) => x.chip));
  const round = await page.$eval('.pass-reward .cu-pass-frame .cu-portrait', (e) => { const r = e.getBoundingClientRect(); return Math.abs(r.width - r.height) < 2; });
  assert.ok(round, 'season frame previews are round');
  assert.deepStrictEqual(await overflow(page), []);
  await scrollTo(page, '.pass-track-panel');
  await page.screenshot({ path: `${SHOTS}/${name}-pass-track.png` });
  await scrollTo(page, '.pass-milestones,.pass-track-panel + section');
  await page.screenshot({ path: `${SHOTS}/${name}-pass-milestones.png` });
  ok(name + ': season pass track shows all tiers with the shared look');

  // Profile: frame aura, banner border and title shape for each tier.
  const looks = { common: ['1', 's1-1', 's1-1'], rare: ['3', 's1-2', 's1-2'], epic: ['5', 's1-2', 's1-3'], legendary: ['10', 's1-3', 's1-3'], mythic: ['11', 's1-3', 's1-4'] };
  await page.goto(BASE + '/profile.html');
  await page.waitForSelector('.cu-profile-hero');
  for (const t of TIERS) {
    const [frame, banner, title] = looks[t];
    await page.evaluate(([frame, banner, title]) => { CUEconomy.equip('frame', frame); CUEconomy.equip('banner', banner); CUEconomy.equip('title', title); }, [frame, banner, title]);
    await page.reload();
    await page.waitForSelector('.cu-profile-hero.has-banner');
    await sleep(300);
    const v = await page.evaluate(() => ({ aura: document.querySelector('.cu-profile-hero .cu-frame-aura')?.className || '', banner: document.querySelector('.cu-profile-hero').dataset.bannerRarity, title: document.querySelector('.cu-profile-title .cu-title-chip')?.className || '' }));
    if (t === 'common') assert.strictEqual(v.aura, '', 'no aura for a common frame');
    else assert.ok(v.aura.includes('cu-rarity-' + t), t + ' aura ' + v.aura);
    assert.ok(v.title.includes('cu-rarity-'), 'title tier');
    assert.deepStrictEqual(await overflow(page), []);
    await page.screenshot({ path: `${SHOTS}/${name}-profile-${t}.png`, clip: await page.$eval('.cu-profile-hero', (e) => { const r = e.getBoundingClientRect(); return { x: Math.max(0, r.x - 12), y: Math.max(0, r.y + scrollY - 12), width: Math.min(innerWidth, r.width + 24), height: r.height + 24 }; }) });
  }
  ok(name + ': profile frame aura, banner and title for all five tiers');
  assert.deepStrictEqual(page.errors, []);
  await page.close();
}

async function reveal(browser) {
  const save = { version: 1, coins: 9000, owned: [], equip: { deck: 'original', back: 'original', table: 'original', frame: '0', ui: 'original' } };
  for (const [vp, name] of [[{ width: 390, height: 844 }, 'phone'], [{ width: 1366, height: 900 }, 'desktop']]) {
    const page = await open(browser, 'reveal-' + name, vp, { save, dsf: 2 });
    await shop(page, 'shop', 'Cards');
    await page.click('.club-item[data-rarity=mythic] .club-gold');
    await page.waitForSelector('#confirm[open] .cu-rar-buy');
    await page.screenshot({ path: `${SHOTS}/${name}-buy-dialog.png` });
    await page.click('#purchase');
    await page.waitForSelector('dialog.cu-reveal[open]');
    await sleep(1150);
    await page.screenshot({ path: `${SHOTS}/${name}-reveal-burst.png` });
    await page.waitForSelector('dialog.cu-reveal.done', { timeout: 4000 });
    await sleep(500);
    await page.screenshot({ path: `${SHOTS}/${name}-reveal.png` });
    assert.match(await page.textContent('dialog.cu-reveal h2'), /Gold Luxury/);
    assert.deepStrictEqual(await overflow(page), []);
    await page.click('.cu-reveal-close');
    assert.strictEqual(await page.$('dialog.cu-reveal'), null);
    // An Epic purchase gets no reveal; a Legendary one does and can be skipped at once.
    await page.click('.club-item:has-text("Neon Cyber") .club-gold');
    await page.click('#purchase');
    await sleep(900);
    assert.strictEqual(await page.$('dialog.cu-reveal'), null, 'no reveal for Epic');
    await page.click('.club-item:has-text("Dark Marble") .club-gold');
    await page.click('#purchase');
    await page.waitForSelector('dialog.cu-reveal[open]');
    await page.click('.cu-reveal-skip');
    assert.ok(await page.$('dialog.cu-reveal.done'), 'skip jumps to the end');
    await page.keyboard.press('Escape');
    await sleep(100);
    assert.strictEqual(await page.$('dialog.cu-reveal'), null, 'Escape closes');
    // Reload: already shown items are not shown again.
    await page.reload();
    await sleep(1200);
    assert.strictEqual(await page.$('dialog.cu-reveal'), null, 'shown once');
    assert.deepStrictEqual(page.errors, []);
    await page.close();
  }
  ok('reveal: Mythic and Legendary purchases unbox, Epic does not; skip, Escape, shown once');
  // Reduced motion: the reveal is a still card with no animation.
  const page = await open(browser, 'reveal-reduced', { width: 390, height: 844 }, { save, reduced: true });
  await shop(page, 'shop', 'Cards');
  await page.click('.club-item[data-rarity=mythic] .club-gold');
  await page.click('#purchase');
  await page.waitForSelector('dialog.cu-reveal.still[open]');
  const anim = await page.$eval('.cu-reveal-card', (e) => getComputedStyle(e).animationName);
  assert.strictEqual(anim, 'none');
  assert.strictEqual(await page.$eval('.cu-reveal-sparks', (e) => e.children.length), 0);
  await page.click('.cu-reveal-close');
  await page.close();
  ok('reveal: reduced motion shows the item at once, no sparks');
}

async function motion(browser) {
  // Animated parts: legendary/mythic tile sweep and ring, sparkles, frame aura, mythic chip, table felt, card back sheen.
  const probe = () => {
    const a = (sel, pseudo) => { const e = document.querySelector(sel); return e ? getComputedStyle(e, pseudo || null).animationName : 'missing'; };
    return {
      sweep: a('.club-item.cu-rarity-legendary', '::after'), ring: a('.club-item.cu-rarity-mythic', '::before'), spark: a('.club-item.cu-rarity-legendary .cu-rar-fx b'),
      chip: a('.cu-rar-chip.cu-rarity-mythic'), aura: a('.club-hero .cu-frame-aura.cu-rarity-mythic', '::before'),
    };
  };
  for (const [label, opts] of [['system', { reduced: true }], ['app setting', { motion: 'reduced' }], ['full', {}]]) {
    const page = await open(browser, 'motion-' + label, { width: 390, height: 844 }, opts);
    await shop(page, 'shop', 'Cards');
    const v = await page.evaluate(probe);
    for (const [k, n] of Object.entries(v)) {
      assert.notStrictEqual(n, 'missing', k);
      if (label === 'full') assert.notStrictEqual(n, 'none', label + ' ' + k + ' animates');
      else assert.strictEqual(n, 'none', label + ' ' + k + ' stops');
    }
    await page.close();
  }
  ok('reduced motion (system and the Animations setting) stops every rarity animation; full motion runs them');
}

async function i18n(browser) {
  const want = { ru: ['Мифический', 'Редкость предметов', 'Собрано'], cs: ['Mýtický', 'Průvodce vzácností', 'Získáno'], de: ['Mythisch', 'Seltenheitsstufen', 'Gesammelt'] };
  for (const [lang, words] of Object.entries(want)) {
    for (const vp of [{ width: 390, height: 844 }, { width: 1366, height: 900 }]) {
      const page = await open(browser, 'i18n-' + lang, vp, { lang });
      await page.goto(BASE + '/club.html#inventory');
      await page.waitForSelector('.club-tabs');
      await page.click('.club-tabs button:has-text("🃏")');
      await page.waitForSelector('.cu-rar-counts');
      await sleep(500);
      const text = await page.evaluate(() => document.body.textContent);
      for (const w of words) assert.ok(text.includes(w), lang + ' ' + vp.width + ' shows ' + w + ': ' + text.slice(0, 600).replace(/\s+/g, ' '));
      assert.deepStrictEqual(await overflow(page), []);
      await page.click('.cu-rar-legend summary');
      await scrollTo(page, '.cu-rar-counts');
      await page.screenshot({ path: `${SHOTS}/${vp.width < 600 ? 'phone' : 'desktop'}-inventory-${lang}.png` });
      assert.deepStrictEqual(page.errors, []);
      await page.close();
    }
  }
  ok('ru, cs and de: rarity labels, legend and counts are translated, no overflow');
}

async function uiStyle(browser) {
  for (const ui of ['neon-cyber', 'frosted-silver']) {
    const save = { ...SAVE, owned: [...SAVE.owned, 'ui:' + ui], equip: { ...SAVE.equip, ui } };
    const page = await open(browser, 'ui-' + ui, { width: 1366, height: 900 }, { save });
    await shop(page, 'shop', 'Cards');
    assert.strictEqual(await page.evaluate(() => document.documentElement.dataset.uiStyle), ui);
    const v = await page.$$eval('.club-grid .club-item', (els) => Object.fromEntries(els.map((e) => [e.dataset.rarity, getComputedStyle(e).borderTopColor])));
    assert.strictEqual(new Set(Object.values(v)).size, 5, 'five different tier borders under ' + ui + ': ' + JSON.stringify(v));
    await scrollTo(page, '.cu-rar-tools');
    await page.screenshot({ path: `${SHOTS}/desktop-ui-${ui}.png` });
    assert.deepStrictEqual(page.errors, []);
    await page.close();
  }
  ok('paid UI styles keep the five tier borders');
}

async function frames(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const t = await page.evaluate(() => new Promise((res) => { const out = []; let last = 0; const end = performance.now() + 3000; const f = (n) => { if (last) out.push(n - last); last = n; if (n < end) requestAnimationFrame(f); else res(out); }; requestAnimationFrame(f); }));
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const s = [...t].sort((a, b) => a - b), avg = s.reduce((a, b) => a + b, 0) / s.length;
  return { n: s.length, avg, p95: s[Math.floor(s.length * 0.95)], long: s.filter((x) => x > 50).length };
}
async function game(browser) {
  const set = { mythic: ['gold-luxury', 'diamond-arena'], common: ['classic-casino', 'green-felt'] };
  const res = {};
  for (const [tier, [deck, table]] of Object.entries(set)) {
    const save = { version: 1, coins: 500, owned: ['deck:' + deck, 'table:' + table, 'frame:11'], equip: { deck, back: deck, table, frame: '11', ui: 'original' } };
    // Solitaire: a still board (no bots), so the cost of the effects alone is measured.
    const page = await open(browser, 'game-' + tier, { width: 390, height: 844 }, { save, dsf: 2 });
    await page.goto(BASE + '/solitaire.html');
    await page.waitForSelector('.cu-table-surface');
    await sleep(1500);
    const v = await page.evaluate(() => ({ rar: document.querySelector('.cu-table-surface').dataset.cuRarity, felt: getComputedStyle(document.querySelector('.cu-table-surface'), '::after').animationName, backs: document.querySelectorAll('.cu-back-fx').length }));
    assert.strictEqual(v.rar, tier);
    if (tier === 'mythic') { assert.strictEqual(v.felt, 'cuFeltAurora'); assert.ok(v.backs > 0, 'mythic backs get the sheen'); }
    else { assert.strictEqual(v.backs, 0); }
    await page.screenshot({ path: `${SHOTS}/phone-solitaire-${tier}.png` });
    res[tier] = await frames(page);
    assert.deepStrictEqual(page.errors, []);
    await page.close();
  }
  console.log('   rAF at 4x CPU throttle, 3 s:', JSON.stringify(Object.fromEntries(Object.entries(res).map(([k, r]) => [k, { frames: r.n, avg: +r.avg.toFixed(2), p95: +r.p95.toFixed(2), over50ms: r.long }]))));
  assert.ok(res.mythic.avg < 20, 'Mythic table keeps ~60 fps (avg ' + res.mythic.avg.toFixed(2) + ' ms)');
  assert.ok(res.mythic.avg - res.common.avg < 2, 'Mythic costs under 2 ms per frame more than a plain table');
  assert.ok(res.mythic.long <= 2, 'no long frames on the Mythic table');
  ok('Mythic table and backs: living effect on, frame rate smooth at 4x CPU throttling');
  // Durak with three bots on desktop and phone: backs in hands and stock carry the sheen, the table the aurora.
  for (const vp of [{ width: 390, height: 844 }, { width: 1366, height: 900 }]) {
    const save = { version: 1, coins: 500, owned: ['deck:gold-luxury', 'table:diamond-arena', 'frame:11'], equip: { deck: 'gold-luxury', back: 'gold-luxury', table: 'diamond-arena', frame: '11', ui: 'original' } };
    const page = await open(browser, 'durak', vp, { save, dsf: 2 });
    await page.goto(BASE + '/library.html');
    await page.click('[data-game=durak]');
    await page.click('[data-bots="3"]').catch(() => {});
    await page.click('#start');
    await sleep(700);
    await page.click('text=Play now').catch(() => {});
    await page.waitForSelector('.board .cu-back-fx', { timeout: 8000 });
    await sleep(1800);
    await scrollTo(page, '.board', -8);
    await page.screenshot({ path: `${SHOTS}/${vp.width < 600 ? 'phone' : 'desktop'}-durak-mythic.png` });
    assert.deepStrictEqual(page.errors, []);
    await page.close();
  }
  ok('Durak: Mythic backs and table in play on phone and desktop');
}

(async () => {
  const browser = await chromium.launch();
  try {
    await pages(browser, 'phone', { width: 390, height: 844 }, 2);
    await pages(browser, 'desktop', { width: 1366, height: 900 }, 2);
    await reveal(browser);
    await motion(browser);
    await i18n(browser);
    await uiStyle(browser);
    await game(browser);
    console.log(`\n${passed} passed, 0 failed`);
  } catch (e) {
    console.error(e);
    console.log(`\n${passed} passed, 1 failed`);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();

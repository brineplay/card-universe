// Coach Max 2.0 post-match review walkthrough (Playwright).
// Plays full solo matches (library Durak, party Crazy Eights, Blackjack and Go Fish on a phone, UNO page,
// Solitaire on a phone), opens
// "Review with Coach Max", steps the timeline, checks the mastery record is written once, reloads
// review.html?id=… and checks there are no page errors.  BASE=http://127.0.0.1:8091 node dev/coach-review-walk.js
const { chromium, newPage, sleep, BASE } = require('./lib');
const path = require('path');
const fs = require('fs');
const SHOTS = process.env.SHOTS || path.join(__dirname, 'out', 'coach-review');
fs.mkdirSync(SHOTS, { recursive: true });
const DESKTOP = { viewport: { width: 1366, height: 900 } };
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
let failures = 0;
const PARTY = ['dialog[open] button:not([id^=close])', '#choices button', '#friendHand button.legal, #actions button'];
async function setBots(p, n) {
  await p.waitForSelector('#directStart', { state: 'visible' });
  await p.evaluate((n) => { const s = document.querySelector('#directBots'); s.value = String(n); s.dispatchEvent(new Event('change', { bubbles: true })); }, n);
}
const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) failures++; };
const shot = (p, name) => p.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: false });

// Click a random enabled choice until `done()` is true. `sets` are CSS selectors, first non-empty wins.
async function drive(p, sets, done, limit = 600) {
  for (let k = 0; k < limit; k++) {
    if (await p.evaluate(done)) return k;
    await p.evaluate(() => document.querySelector('dialog.cu-coach-offer[open] .cu-coach-secondary')?.click());
    const clicked = await p.evaluate((sets) => {
      const vis = (e) => e.offsetParent !== null || e.closest('dialog[open]');
      for (const s of sets) {
        const c = [...document.querySelectorAll(s)].filter((e) => !e.disabled && vis(e) && !e.classList.contains('cu-review-btn'));
        if (c.length) { c[Math.floor(Math.random() * c.length)].click(); return s; }
      }
      return null;
    }, sets);
    await sleep(clicked ? 260 : 350);
  }
  return -1;
}

async function reviewFlow(p, label, btnSel, game) {
  await p.waitForSelector(btnSel, { timeout: 20000 });
  check(true, label + ': review button shown after the match');
  const before = await p.evaluate(() => (window.CUMastery?.read().r || []).length);
  const t0 = Date.now();
  await p.click(btnSel);
  await p.waitForSelector('.crv-overlay .crv-loading, .crv-overlay .crv-ring', { timeout: 10000 });
  if (await p.$('.crv-overlay .crv-loading')) await shot(p, label + '-1-progress');
  await p.waitForSelector('.crv-overlay .crv-ring', { timeout: 120000 });
  console.log('     analysis took', ((Date.now() - t0) / 1000).toFixed(1) + 's');
  await sleep(900);
  await shot(p, label + '-2-summary');
  const info = await p.evaluate(() => {
    const id = document.querySelector('.crv-overlay a[href^="review.html?id="]')?.getAttribute('href').split('=')[1];
    const r = window.CUCoachAnalyzer.getReview(decodeURIComponent(id || ''));
    return { id: r?.id, g: r?.g, moves: r?.moves.length, acc: r?.acc, keys: document.querySelectorAll('.crv-key').length,
      dots: document.querySelectorAll('.crv-dot').length, mastery: !!document.querySelector('.crv-mastery-row, .crv-level') };
  });
  check(info.id && info.moves > 0, `${label}: review stored (${info.g}, ${info.moves} moves, accuracy ${info.acc}%)`);
  check(info.dots === info.moves, `${label}: timeline has one dot per move`);
  check(info.mastery, `${label}: mastery change shown`);
  if (game) check(info.g === game, `${label}: review is for ${game}`);
  // Key moments + timeline screenshots
  await p.evaluate(() => document.querySelector('.crv-overlay .crv-key')?.scrollIntoView({ block: 'start' }));
  await sleep(300);
  await shot(p, label + '-3-key-moments');
  await p.evaluate(() => document.querySelector('.crv-overlay .crv-timeline')?.scrollIntoView({ block: 'start' }));
  const where0 = await p.textContent('.crv-where');
  const atEnd = await p.evaluate(() => [...document.querySelectorAll('.crv-overlay .crv-step')].at(-1).disabled);
  await p.keyboard.press(atEnd ? 'ArrowLeft' : 'ArrowRight');
  await sleep(200);
  const where1 = await p.textContent('.crv-where');
  check(where0 !== where1 || info.moves === 1, `${label}: arrow key steps the timeline (${where0.trim()} → ${where1.trim()})`);
  await p.click('.crv-overlay .crv-step:first-of-type').catch(() => {});
  await p.evaluate(() => [...document.querySelectorAll('.crv-overlay .crv-step')].at(-1).click());
  await sleep(300);
  await shot(p, label + '-4-timeline');
  const rec = await p.evaluate((id) => { const m = window.CUMastery.read(); return { n: m.r.filter((r) => r.id === id).length, total: m.r.length }; }, info.id);
  check(rec.n === 1 && rec.total === before + 1, `${label}: mastery recorded exactly once`);
  // Close and open again: cached, not recorded twice.
  await p.keyboard.press('Escape');
  await sleep(200);
  check(!(await p.$('.crv-overlay')), `${label}: Esc closes the review`);
  await p.click(btnSel);
  await p.waitForSelector('.crv-overlay .crv-ring', { timeout: 10000 });
  const rec2 = await p.evaluate((id) => window.CUMastery.read().r.filter((r) => r.id === id).length, info.id);
  check(rec2 === 1, `${label}: reopening does not record again`);
  await p.keyboard.press('Escape');
  // Standalone page
  await p.goto(BASE + '/review.html?id=' + encodeURIComponent(info.id));
  await p.waitForSelector('.crv-ring', { timeout: 10000 });
  await sleep(800);
  await shot(p, label + '-5-page');
  const rec3 = await p.evaluate((id) => window.CUMastery.read().r.filter((r) => r.id === id).length, info.id);
  check(rec3 === 1, `${label}: review.html?id= renders without recording again`);
  await p.goto(BASE + '/review.html');
  await p.waitForSelector('.crv-list-item', { timeout: 10000 });
  await shot(p, label + '-6-list');
  return info;
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];

  // 1) games.js: Durak (library), desktop.
  {
    const p = await newPage(browser, 'library-durak', DESKTOP);
    await p.goto(BASE + '/library.html');
    await p.click('.tile[data-game="durak"]');
    await p.click('#botOptions [data-bots="1"]');
    await p.click('#start');
    await sleep(600);
    const t = Date.now();
    const n = await drive(p, ['#modal:not([hidden]) #modalBody button:not(#again):not(#backMenu)', '#hand button', '#actions button'],
      () => !!document.querySelector('#modal:not([hidden]) .cu-review-btn') || /Match complete/.test(document.querySelector('#modalTitle')?.textContent || ''), 900);
    console.log('     durak finished after', n, 'clicks,', ((Date.now() - t) / 1000).toFixed(0) + 's');
    await shot(p, 'library-durak-0-end');
    await reviewFlow(p, 'library-durak', '#modal .cu-review-btn', null);
    errors.push(...p.errors);
    await p.context().close();
  }

  // 2) PartyEngine: Crazy Eights solo, desktop.
  {
    const p = await newPage(browser, 'party-eights', DESKTOP);
    await p.goto(BASE + '/party.html?game=eights&solo=1');
    await setBots(p, 1);
    await p.click('#directStart');
    const n = await drive(p, PARTY,
      () => !document.querySelector('#result')?.hidden, 900);
    console.log('     eights finished after', n, 'clicks');
    await shot(p, 'party-eights-0-end');
    await reviewFlow(p, 'party-eights', '#resultActions .cu-review-btn', 'eights');
    errors.push(...p.errors);
    await p.context().close();
  }

  // 3) PartyEngine: Blackjack solo on a phone, plus the review on a phone.
  {
    const p = await newPage(browser, 'party-blackjack-phone', PHONE);
    await p.goto(BASE + '/party.html?game=blackjack&solo=1');
    await setBots(p, 1);
    await p.click('#directStart');
    const n = await drive(p, PARTY,
      () => !document.querySelector('#result')?.hidden, 400);
    console.log('     blackjack finished after', n, 'clicks');
    // A match can end before the player had a real choice (dealt 21): then no button is offered.
    if (await p.$('#resultActions .cu-review-btn')) await reviewFlow(p, 'phone-blackjack', '#resultActions .cu-review-btn', 'blackjack');
    else console.log('     (blackjack ended without a real decision; no review offered — expected)');
    errors.push(...p.errors);
    await p.context().close();
  }

  // 4) Phone: party Go Fish (longer match, mini-boards with opponents).
  {
    const p = await newPage(browser, 'party-fish-phone', PHONE);
    await p.goto(BASE + '/party.html?game=fish&solo=1');
    await setBots(p, 1);
    await p.click('#directStart');
    const n = await drive(p, PARTY,
      () => !document.querySelector('#result')?.hidden, 900);
    console.log('     fish finished after', n, 'clicks');
    await reviewFlow(p, 'phone-fish', '#resultActions .cu-review-btn', 'fish');
    errors.push(...p.errors);
    await p.context().close();
  }

  // 5) uno.html (own game code, recorded through the shared engine), desktop.
  {
    const p = await newPage(browser, 'uno-classic', DESKTOP);
    await p.goto(BASE + '/uno.html?coachGame=classic');
    await p.click('#opponents button');
    await p.click('#start');
    const t = Date.now();
    for (let k = 0; k < 2000; k++) {
      const r = await p.evaluate(() => {
        document.querySelector('dialog.cu-coach-offer[open] .cu-coach-secondary')?.click();
        if (document.querySelector('#modal[open] #again')) return 'end';
        const ch = document.querySelector('dialog#choice[open]');
        if (ch) { const c = [...ch.querySelectorAll('button')].filter((b) => !b.disabled); if (c.length) { c[Math.floor(Math.random() * c.length)].click(); return 'choice'; } }
        const c = [...document.querySelectorAll('#hand button.card:not([disabled]), #draw:not([disabled]), #pass:not([disabled]), #uno:not([disabled])')];
        if (c.length) c[Math.floor(Math.random() * c.length)].click();
        return 'play';
      });
      if (r === 'end') break;
      await sleep(250);
    }
    console.log('     uno finished in', ((Date.now() - t) / 1000).toFixed(0) + 's');
    await reviewFlow(p, 'uno-classic', '#modal .cu-review-btn', 'classic');
    errors.push(...p.errors);
    await p.context().close();
  }

  // 6) solitaire.js: a few moves, then "New deal" offers the review of the abandoned deal.
  {
    const p = await newPage(browser, 'solitaire', PHONE);
    await p.goto(BASE + '/solitaire.html');
    await sleep(800);
    await p.evaluate(() => document.querySelector('dialog.cu-coach-offer[open] .cu-coach-secondary')?.click());
    for (let k = 0; k < 40; k++) {
      await p.evaluate(() => {
        const b = [...document.querySelectorAll('#top .card, #table .card')].filter((e) => !e.classList.contains('back') || e.closest('#top'));
        b[Math.floor(Math.random() * b.length)]?.click();
      });
      await sleep(60);
    }
    const n = await p.evaluate(() => window.CUCoachAnalyzer.current()?.decisions.length || 0);
    check(n > 0, 'solitaire: moves recorded (' + n + ')');
    await p.click('#new');
    await reviewFlow(p, 'solitaire', '#solReview .cu-review-btn', 'solitaire');
    errors.push(...p.errors);
    await p.context().close();
  }

  check(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 5).join(' | ') : ''));
  await browser.close();
  console.log(failures ? failures + ' check(s) failed' : 'all checks passed');
  process.exit(failures ? 1 : 0);
})();

// Vibration when you play a card (haptics.js), in Chromium with two simulated phones:
// Android-like (navigator.vibrate is recorded) and iPhone-like (no vibrate, the WebKit switch control, touch).
// The iPhone run checks the overlay wiring only: the real tick needs a real iPhone.
const { chromium, newPage, sleep, waitFor, BASE, OUT } = require('./lib');
const ANDROID = `window.__vib=[];Object.defineProperty(Navigator.prototype,'vibrate',{configurable:true,value:function(p){window.__vib.push(p);return true}});`;
const IPHONE = `delete Navigator.prototype.vibrate;Object.defineProperty(HTMLInputElement.prototype,'switch',{configurable:true,get(){return this.hasAttribute('switch')},set(v){this.toggleAttribute('switch',!!v)}});Object.defineProperty(Navigator.prototype,'maxTouchPoints',{configurable:true,get(){return 5}});window.__ticks=[];document.addEventListener('change',e=>{if(e.target.id==='cuHapticSwitch')window.__ticks.push(e.isTrusted)},true);`;
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
// Start a solo match and wait until a card in your hand can be played (a new deal if none can).
async function startGame(p, game) {
  for (let tries = 0; tries < 5; tries++) {
    await p.goto(BASE + '/library.html'); await sleep(600);
    await p.evaluate(g => { document.querySelector('[data-game="' + g + '"]').click() }, game); await sleep(300);
    await p.evaluate(() => document.getElementById('start').click()); await sleep(600);
    // First time in a game, Coach Max offers a tutorial.
    await p.evaluate(() => { let b = [...document.querySelectorAll('button')].find(x => x.offsetParent && /^Play now$/.test(x.textContent.trim())); if (b) b.click() });
    if (await waitFor(() => p.evaluate(() => document.querySelectorAll('#hand button.card.legal:not(:disabled)').length > 0), 12000).catch(() => false)) return;
  }
  throw new Error(game + ': no playable card after 5 deals');
}
(async () => {
  const b = await chromium.launch();
  // Android
  let p = await newPage(b, 'android', { viewport: { width: 400, height: 860 }, hasTouch: true, isMobile: true });
  await p.addInitScript(ANDROID);
  await startGame(p, 'eights');
  ok(await p.evaluate(() => CardHaptics.support) === 'vibrate', 'android: support = vibrate');
  ok(await p.evaluate(() => document.querySelectorAll('.cu-haptic-hit').length) === 0, 'android: no tap overlays');
  let before = await p.evaluate(() => document.querySelectorAll('#hand .card').length);
  await p.locator('#hand button.card.legal:not(:disabled)').first().tap(); await sleep(400);
  ok((await p.evaluate(() => window.__vib.length)) === 1, 'android: crazy eights card play vibrates once');
  // Bot turns must not vibrate
  await sleep(4000);
  ok((await p.evaluate(() => window.__vib.length)) === 1, 'android: bot plays do not vibrate (' + await p.evaluate(() => window.__vib.length) + ')');
  // Settings off
  await p.goto(BASE + '/settings.html'); await sleep(800);
  ok(/A short vibration/.test(await p.textContent('#cuHapticsNote')), 'settings: note text on Android');
  ok((await p.textContent('#cuHapticsState')).trim() === 'On', 'settings: default On');
  await p.click('#cuHaptics'); await sleep(200);
  ok((await p.textContent('#cuHapticsState')).trim() === 'Off', 'settings: toggles to Off');
  ok(await p.evaluate(() => localStorage.getItem('card-universe-haptics')) === 'off', 'settings: saved off');
  await p.screenshot({ path: OUT + '/haptics-settings-android.png' });
  await startGame(p, 'durak');
  await waitFor(() => p.evaluate(() => document.querySelectorAll('#hand button.card.legal:not(:disabled)').length > 0), 20000);
  await p.evaluate(() => window.__vib = []);
  await p.locator('#hand button.card.legal:not(:disabled)').first().tap(); await sleep(300);
  ok((await p.evaluate(() => window.__vib.length)) === 0, 'android: off = no vibration');
  await p.goto(BASE + '/settings.html'); await sleep(500); await p.click('#cuHaptics'); await sleep(200);
  ok(p.errors.length === 0, 'android: no page errors ' + p.errors.join(' | '));
  // iPhone
  p = await newPage(b, 'iphone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await p.addInitScript(IPHONE);
  await p.addInitScript(`window.__clicks=0;document.addEventListener('click',e=>{if(e.composedPath().some(n=>n.matches&&n.matches('#hand button.card')))window.__clicks++},true)`);
  await startGame(p, 'eights');
  ok(await p.evaluate(() => CardHaptics.support) === 'tap', 'iphone: support = tap');
  let legal = await p.evaluate(() => document.querySelectorAll('#hand button.card.legal:not(:disabled)').length);
  let marked = await p.evaluate(() => document.querySelectorAll('#hand button.card.legal:not(:disabled) > .cu-haptic-hit').length);
  let wrong = await p.evaluate(() => document.querySelectorAll('#hand button.card:disabled > .cu-haptic-hit').length);
  ok(legal > 0 && legal === marked && wrong === 0, `iphone: legal cards carry the overlay (${marked}/${legal}), unplayable none (${wrong})`);
  let hand0 = await p.evaluate(() => document.querySelectorAll('#hand .card').length);
  const box = await p.locator('#hand button.card.legal:not(:disabled)').first().boundingBox();
  await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2); await sleep(500);
  let ticks = await p.evaluate(() => window.__ticks);
  ok(ticks.length === 1 && ticks[0] === true, 'iphone: the tap itself toggled the switch once (trusted) ' + JSON.stringify(ticks));
  { const n = await p.evaluate(() => window.__clicks); ok(n === 1, 'iphone: one click reached the card (' + n + ')'); }
  let hand1 = await p.evaluate(() => document.querySelectorAll('#hand .card').length);
  ok(hand1 !== hand0 || await p.evaluate(() => !!document.querySelector('#modal:not([hidden])')), 'iphone: the card was played (hand ' + hand0 + '→' + hand1 + ')');
  await p.screenshot({ path: OUT + '/haptics-eights-iphone.png' });
  await p.goto(BASE + '/settings.html'); await sleep(800);
  ok(/iPhone/.test(await p.textContent('#cuHapticsNote')), 'settings: iPhone note');
  ok(p.errors.length === 0, 'iphone: no page errors ' + p.errors.join(' | '));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1) });

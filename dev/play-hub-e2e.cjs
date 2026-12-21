// 7.4 play hub in the browser: favorites, recently played with "Play again", match history for every solo mode,
// the history page (filters, Coach Max review link) and banners/titles on seats. Guest mode, no live service.
// Run with a static server in the checkout: BASE=http://127.0.0.1:8090 node dev/play-hub-e2e.cjs
const { chromium, newPage, sleep, waitFor, BASE, OUT } = require('./lib');
let failures = 0;
const ok = (label, cond, extra = '') => {
  console.log((cond ? 'ok   ' : 'FAIL ') + label + (extra && !cond ? ' — ' + extra : ''));
  if (!cond) failures++;
};
const hubState = p => p.evaluate(() => ({ h: CUPlayHub.all(), r: CUPlayHub.recent(), f: CUPlayHub.favorites() }));
// Coach Max offers a first-time tutorial before some games: take "Play now".
const skipCoach = p => p.evaluate(() => [...document.querySelectorAll('button')].find(b => /Play now/.test(b.textContent) && b.offsetWidth)?.click()).catch(() => {});
const overflow = p => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);

(async () => {
  const browser = await chromium.launch();
  const p = await newPage(browser, 'hub', { viewport: { width: 390, height: 844 } });
  try {
    // A. Library: Blackjack from a replay link starts by itself, ends in the history and in Recently played.
    await p.goto(BASE + '/library.html?game=blackjack&bots=2&level=expert&replay=1');
    await sleep(900); await skipCoach(p);
    await waitFor(() => p.evaluate(() => !document.getElementById('game').hidden), 8000);
    ok('library: replay link starts the match', true);
    ok('library: replay link keeps the bot count', await p.evaluate(() => document.querySelector('[data-bots="2"]').getAttribute('aria-pressed') === 'true'));
    ok('library: replay link keeps the bot level', (await p.$eval('#botLevel', e => e.value)) === 'expert');
    for (let i = 0; i < 300; i++) {
      if (await p.evaluate(() => /Match complete/.test(document.getElementById('modalTitle').textContent) && !document.getElementById('modal').hidden)) break;
      await p.evaluate(() => { const bs = [...document.querySelectorAll('#actions button')].filter(x => !x.disabled); (bs.find(x => /Stand/.test(x.textContent)) || bs[0])?.click(); });
      await sleep(40);
    }
    let s = await hubState(p);
    const bj = s.h.find(x => x.g === 'blackjack');
    ok('history: library match recorded', !!bj, JSON.stringify(s.h));
    ok('history: result, mode, opponents, score, date', bj && ['w', 'l', 'd'].includes(bj.r) && bj.m === 'solo' && bj.o.length === 2 && bj.o.every(o => o[1] === 1) && /^You \d+ · /.test(bj.s) && bj.t > Date.now() - 120000);
    ok('history: duration measured', bj && bj.d >= 0 && bj.d < 600);
    ok('history: replay link has the same settings', bj && bj.p === 'library.html?game=blackjack&bots=2&level=expert&replay=1', bj && bj.p);
    ok('recent: Blackjack first', s.r[0] && s.r[0].g === 'blackjack');

    // B. Favorites: star a tile, it moves first; it shows first on Home; unstarring puts it back.
    await p.goto(BASE + '/library.html');
    await sleep(800);
    const before = await p.$$eval('#menu .tiles > .cu-fav-wrap', w => w.map(x => x.dataset.favGame));
    ok('library: every tile has a star', (await p.$$eval('#menu .tiles > .cu-fav-wrap', w => w.every(x => x.querySelector('.cu-fav-star')))) && before.length >= 25, before.length);
    ok('library: tiles stay direct children of the grid wrappers', (await p.$$eval('#menu .tiles > .tile', t => t.length)) === 0);
    await p.click('.cu-fav-wrap[data-fav-game="gin"] .cu-fav-star');
    await p.click('.cu-fav-wrap[data-fav-game="hearts"] .cu-fav-star');
    await sleep(200);
    let order = await p.$$eval('#menu .tiles > .cu-fav-wrap', w => w.map(x => x.dataset.favGame));
    ok('library: favorites first, in the order starred', order[0] === 'gin' && order[1] === 'hearts', order.slice(0, 3).join());
    ok('library: star state for screen readers', (await p.$eval('.cu-fav-wrap[data-fav-game="gin"] .cu-fav-star', e => e.getAttribute('aria-pressed'))) === 'true');
    ok('library: clicking the star does not open the game', await p.evaluate(() => !document.body.classList.contains('cu-sheet-open') && location.pathname.endsWith('library.html')));
    ok('library: Recently played strip', (await p.$$eval('.cu-lib-hub .cu-recent', a => a.map(x => x.getAttribute('href')))).includes('library.html?game=blackjack&bots=2&level=expert&replay=1'));
    // the setup star follows the chosen classic game
    await p.click('button.tile[data-game="durak"]');
    await sleep(200);
    await p.evaluate(() => document.querySelector('.cu-fav-setup').click());
    await sleep(200);
    ok('library: setup star stars the chosen game', (await hubState(p)).f.includes('durak'));
    ok('library: phone layout has no horizontal overflow', (await overflow(p)) <= 1);
    await p.reload(); await sleep(800);
    order = await p.$$eval('#menu .tiles > .cu-fav-wrap', w => w.map(x => x.dataset.favGame));
    ok('library: favorites kept after reload', order.slice(0, 3).join() === 'gin,hearts,durak', order.slice(0, 4).join());
    await p.screenshot({ path: OUT + '/play-hub-library-phone.png' });

    await p.goto(BASE + '/index.html');
    await sleep(900);
    const home = await p.evaluate(() => {
      const box = document.getElementById('cuPlayHub'), launch = document.querySelector('.cu-launch');
      return { favs: [...box.querySelectorAll('.cu-fav-tile')].map(a => a.getAttribute('href')), recent: [...box.querySelectorAll('.cu-recent')].map(a => a.getAttribute('href')), before: !!(box.compareDocumentPosition(launch) & Node.DOCUMENT_POSITION_FOLLOWING), hist: box.querySelector('a[href="history.html"]') !== null };
    });
    ok('home: favorites shown, in order', home.favs.join() === 'party.html?game=gin&solo=1,party.html?game=hearts&solo=1,library.html?game=durak', home.favs.join());
    ok('home: favorites come before the Play tiles', home.before);
    ok('home: recently played with Play again', home.recent[0] === 'library.html?game=blackjack&bots=2&level=expert&replay=1');
    ok('home: link to match history', home.hist);
    ok('home: phone layout has no horizontal overflow', (await overflow(p)) <= 1);
    await p.evaluate(() => document.querySelector('#cuPlayHub').scrollIntoView());
    await p.screenshot({ path: OUT + '/play-hub-home-phone.png' });
    // one tap: Play again opens the match with the same settings
    await p.click('#cuPlayHub .cu-recent');
    await waitFor(() => p.evaluate(() => location.pathname.endsWith('library.html') && !document.getElementById('game').hidden).catch(() => false), 10000);
    ok('home: Play again starts the same match in one tap', (await p.$eval('#title', e => e.textContent)).includes('Blackjack'));
    await p.goto(BASE + '/library.html'); await sleep(600);
    await p.click('.cu-fav-wrap[data-fav-game="hearts"] .cu-fav-star'); await sleep(200);
    order = await p.$$eval('#menu .tiles > .cu-fav-wrap', w => w.map(x => x.dataset.favGame));
    ok('library: unstarred game returns to its place', order[0] === 'gin' && order[1] === 'durak' && order.indexOf('hearts') > order.indexOf('akulina'), order.slice(0, 3).join());

    // C. Party solo game from a replay link (registry engine): Blackjack with bots.
    await p.goto(BASE + '/party.html?game=blackjack&solo=1&bots=2&level=casual&replay=1');
    await sleep(900); await skipCoach(p);
    await waitFor(() => p.$eval('.party-app', e => e.dataset.screen === 'match' || e.dataset.screen === 'end'), 10000);
    ok('party: replay link starts the solo match', true);
    for (let i = 0; i < 400; i++) {
      if ((await p.$eval('.party-app', e => e.dataset.screen)) === 'end') break;
      await p.evaluate(() => {
        const vis = e => e && !e.disabled && (e.offsetWidth || e.offsetHeight);
        const b = [...document.querySelectorAll('#choices button, #actions button, #friendHand .legal')].filter(vis);
        (b.find(x => /Stand/.test(x.textContent)) || b[0])?.click();
      });
      await sleep(60);
    }
    s = await hubState(p);
    const pb = s.h.find(x => x.i.startsWith('party:'));
    ok('party: solo match recorded', !!pb && pb.g === 'blackjack' && pb.m === 'solo' && pb.o.length === 2 && pb.o.every(o => o[1] === 1), JSON.stringify(pb));
    ok('party: replay link with bots and level', pb && /bots=2/.test(pb.p) && /level=casual/.test(pb.p) && /replay=1/.test(pb.p) && /solo=1/.test(pb.p), pb && pb.p);

    // D. Poker practice hand.
    await p.goto(BASE + '/poker.html?variant=draw&players=3&replay=1');
    await sleep(900);
    await waitFor(() => p.evaluate(() => !document.getElementById('pkGame').hidden), 8000);
    for (let i = 0; i < 80; i++) {
      if (await p.evaluate(() => !document.getElementById('pkResult').hidden)) break;
      await p.evaluate(() => [...document.querySelectorAll('#pkActions button')].find(b => /Fold|Keep my cards|Check|Call/.test(b.textContent) && !b.disabled)?.click());
      await sleep(80);
    }
    s = await hubState(p);
    const pk = s.h.find(x => x.g === 'poker');
    ok('poker: practice hand recorded', !!pk && pk.m === 'practice' && pk.n === 'Five-Card Draw' && pk.o.length === 2, JSON.stringify(pk));
    ok('poker: replay link', pk && pk.p === 'poker.html?variant=draw&players=3&replay=1', pk && pk.p);
    await p.evaluate(() => [...document.querySelectorAll('#pkResult button')].find(b => /practice hand/.test(b.textContent))?.click());
    await sleep(300);
    ok('poker: the same hand is recorded once', (await hubState(p)).h.filter(x => x.g === 'poker').length === 1);

    // E. Solitaire: an unsolved deal left for a new one counts; an untouched one does not.
    await p.goto(BASE + '/solitaire.html');
    await sleep(800); await skipCoach(p); await sleep(300);
    await p.click('#new'); await sleep(200);
    ok('solitaire: an untouched deal is not recorded', !(await hubState(p)).h.some(x => x.g === 'solitaire'));
    await p.evaluate(() => document.querySelector('#top button.card')?.click());
    await sleep(200);
    await p.click('#new'); await sleep(300);
    const so = (await hubState(p)).h.find(x => x.g === 'solitaire');
    ok('solitaire: unsolved deal recorded as lost', !!so && so.r === 'l' && /Cards home \d+\/52 · Moves \d+/.test(so.s), JSON.stringify(so));

    // F. UNO and friend Durak: replay links start and go to Recently played.
    await p.goto(BASE + '/uno.html?coachGame=flip&bots=3&level=Expert&replay=1');
    await sleep(900); await skipCoach(p);
    await waitFor(() => p.evaluate(() => !document.getElementById('game').hidden), 8000);
    s = await hubState(p);
    ok('uno: replay link starts UNO Flip! with the same settings', s.r[0] && s.r[0].g === 'uno' && s.r[0].n === 'UNO Flip!' && /bots=3/.test(s.r[0].p) && /level=Expert/.test(s.r[0].p), JSON.stringify(s.r[0]));
    await p.goto(BASE + '/friend.html?mode=local&variant=throw&unlimited=0&replay=1');
    await sleep(1200); await p.click('#reveal'); await sleep(300);
    s = await hubState(p);
    ok('friend: local Durak replay starts and is listed', s.r[0] && s.r[0].g === 'durak' && s.r[0].m === 'friend' && /variant=throw/.test(s.r[0].p) && /unlimited=0/.test(s.r[0].p), JSON.stringify(s.r[0]));

    // G. History page: all modes, filters, Coach Max review link.
    await p.evaluate(() => {
      const e = CUPlayHub.all().find(x => x.g === 'blackjack' && x.rv);
      if (e) localStorage.setItem('cu-coach-reviews-v1', JSON.stringify({ v: 1, list: [{ id: e.rv, g: 'blackjack', at: Date.now(), moves: [] }] }));
      // A finished Arena match, as arena.js records it (7.3 replays link to it).
      const info = { key: 'arena:m-e2e-1', game: 'durak', label: 'Durak', href: 'arena.html', mode: 'ranked' };
      CUPlayHub.begin('arena', info);
      CUPlayHub.finish('arena', { ...info, id: info.key, result: 'w', opponents: [['Rival', 0]] });
    });
    await p.goto(BASE + '/history.html');
    await sleep(900);
    const rows = await p.$$eval('.cu-mh-item', li => li.length);
    ok('history page: lists every recorded match', rows === (await hubState(p)).h.length, rows);
    ok('history page: a Coach Max review link where a review exists', (await p.$$eval('.cu-mh-actions a', a => a.map(x => x.getAttribute('href')))).some(h => /^review\.html\?id=/.test(h)));
    const hrefs = await p.$$eval('.cu-mh-item a, .cu-mh-links a', a => a.map(x => x.getAttribute('href')));
    ok('history page: Arena match links to its replay', hrefs.includes('replay.html?id=m-e2e-1'), hrefs.join(' '));
    ok('history page: links to recent Arena opponents and replays', hrefs.includes('friends.html#recent') && hrefs.includes('replay.html'));
    ok('history page: Play again links', (await p.$$eval('.cu-mh-actions a.primary', a => a.length)) >= 3);
    ok('history page: phone layout has no horizontal overflow', (await overflow(p)) <= 1);
    await p.screenshot({ path: OUT + '/play-hub-history-phone.png', fullPage: true });
    // The app's dropdown sheet: open it and pick a game.
    await p.click('[data-cu-select-for="cuMhGame"]'); await sleep(300);
    await p.evaluate(() => [...document.querySelectorAll('dialog[open] button, dialog[open] [role=option]')].find(b => /Poker/.test(b.textContent))?.click()); await sleep(400);
    ok('history page: game filter', (await p.$$eval('.cu-mh-item', li => li.length)) === 1 && /game=poker/.test(p.url()), (await p.$$eval('.cu-mh-item', li => li.length)) + ' ' + p.url() + ' ' + (await p.evaluate(() => [...document.querySelectorAll('.cu-picker-option')].map(b => b.textContent).join('|'))));
    await p.evaluate(() => { const set = (id, v) => { const s = document.getElementById(id); s.value = v; s.dispatchEvent(new Event('change')); }; set('cuMhGame', ''); set('cuMhMode', 'practice'); }); await sleep(300);
    ok('history page: mode filter', (await p.$$eval('.cu-mh-item', li => li.length)) === 1);
    await p.goto(BASE + '/history.html?game=gin'); await sleep(600);
    ok('history page: empty filter message', await p.$('.cu-mh-empty') !== null);
    await p.evaluate(() => localStorage.setItem('card-universe-app-language', 'de'));
    await p.goto(BASE + '/history.html'); await sleep(900);
    ok('history page: translated (de)', /Spielverlauf/.test(await p.$eval('h1', e => e.textContent)) && /Allein gegen Bots/.test(await p.$eval('#cuMh', e => e.textContent)));
    await p.evaluate(() => localStorage.setItem('card-universe-app-language', 'en'));

    // H. Banners and titles: own seat on a game page and party seats show the equipped title (and banner).
    await p.evaluate(() => { const E = CUEconomy, s = E.state(); for (const id of ['title:s1-2', 'banner:s1-2']) if (!s.owned.includes(id)) s.owned.push(id); s.equip.title = 's1-2'; s.equip.banner = 's1-2'; E.write(s); });
    await p.goto(BASE + '/party.html?game=blackjack&solo=1&bots=1&replay=1');
    await sleep(900); await skipCoach(p);
    await waitFor(() => p.$eval('.party-app', e => e.dataset.screen === 'match'), 10000).catch(() => {});
    const seat = await p.evaluate(() => { const m = document.querySelector('#seats .seat.mine'); return { chip: !!m?.querySelector('.cu-badge-title .cu-title-chip'), banner: !!m?.querySelector('.cu-badge-banner svg'), bots: [...document.querySelectorAll('#seats .seat:not(.mine) .cu-badge-title')].length }; });
    ok('party seats: own title and banner', seat.chip && seat.banner, JSON.stringify(seat));
    ok('party seats: bots show none', seat.bots === 0);
    await p.screenshot({ path: OUT + '/play-hub-party-seat-phone.png' });
    await p.goto(BASE + '/library.html?game=durak&bots=1&replay=1');
    await sleep(900); await skipCoach(p); await sleep(600);
    ok('game page: own name shows the equipped title', !!(await p.$('#cuSelf .cu-badge-title .cu-title-chip')));
    await p.goto(BASE + '/profile.html'); await sleep(800);
    ok('profile: banner, title and the match history link', !!(await p.$('.cu-profile-banner svg')) && !!(await p.$('.cu-profile-title .cu-title-chip')) && !!(await p.$('a[href="history.html"]')));

    ok('no page errors', p.errors.length === 0, p.errors.slice(0, 5).join('\n'));
  } catch (e) {
    console.log('FAIL exception', e && e.stack);
    failures++;
  }
  await browser.close();
  console.log(failures ? failures + ' failed' : 'all play hub checks passed');
  process.exit(failures ? 1 : 0);
})();

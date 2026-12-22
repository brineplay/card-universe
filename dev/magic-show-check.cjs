// 7.9 magic show: every one of the 100 tricks performed as a show, many times, with the volunteer's choices
// made at random through the same path a friend's phone uses (probe + volAct), and the magician following
// Max's method. Every show must work, every volunteer step must have a volunteer line, and the views sent to
// the magician must never carry the volunteer's secret card.
// Run from the repo root or dev/: node dev/magic-show-check.cjs
const path = require('path');
const root = path.join(__dirname, '..');
global.window = global; global.document = undefined;
global.CardLocales = { t: (s) => s };
const ME = require(path.join(root, 'magic-engine.js')); global.CUMagicEngine = ME;
const MT = require(path.join(root, 'magic-tricks.js')); global.CUMagicTricks = MT;
let notices = [];
const room = { phase: 'lobby', screen: 'waiting', players: [{ id: 'host', name: 'Hosty' }, { id: 'p1', name: 'Gina' }, { id: 'p2', name: 'Gus' }, { id: 'bot-1', name: 'Robo', bot: true }] };
global.CUPartyAPI = { room, role: 'host', me: 0, broadcast() {}, notice: (s) => notices.push(s), command() {}, snapshot: null, lang: 'en' };
require(path.join(root, 'magic-show.js'));
const S = window.CUMagicShow, X = S._test;
let failed = 0, shows = 0, volSteps = 0;
const fail = (m) => { failed++; if (failed < 25) console.log('FAIL ' + m); };
const missing = new Set();
for (const T of MT.list) {
  const tries = +process.env.TRIES || 25;
  for (let k = 0; k < tries; k++) {
    const vol = k % 5 === 4 ? 'bot-1' : 'p1';
    const deck = (T.need.length === 1 && /^No setup/.test(T.need[0].t)) ? ME.plain() : ME.arranged(T);
    S.host('host', 0, { type: 'showStart', trick: T.id, vol, deck: deck.map((c) => c.id + (c.up ? '*' : '')) });
    let sh = X.live(); if (!sh) { fail(T.id + ' did not start'); break; }
    let guard = 0;
    while (sh.phase === 'perform' && guard++ < 500) {
      const pd = ME.pending(T, sh.S); if (!pd) break;
      const vMag = S.view(0), vVol = S.view(1), vAud = S.view(2);
      if (vMag.tbl.max && Object.keys(vMag.tbl.max).length) fail(T.id + ' magician view carries the volunteer secret');
      if (pd.who === 'max') {
        volSteps++;
        const line = X.volLine(pd.step, sh.S); if (line === 'Your move.') missing.add(pd.step.op + ' | ' + (pd.step.t2 || ME.OPS[pd.step.op].text(pd.step, null)));
        if (vol === 'bot-1') { clearTimeout(sh.botT); const ok = S.host('host', 0, { type: 'showAct', rev: sh.rev, c: {} }); if (!ok) fail('host could not act for bot'); }
        else {
          if (!vVol.now.probe) fail(T.id + ' volunteer got no choice');
          const c = X.randomChoice(vVol.now.probe);
          const before = sh.rev; S.host('p1', 1, { type: 'showAct', rev: sh.rev, c }); if (sh.rev === before) fail(T.id + ' volunteer step refused ' + pd.step.op + ' ' + JSON.stringify(c) + ' ' + JSON.stringify(vVol.now.probe));
        }
      } else {
        const choice = pd.ask ? ME.solve(T, sh.S) : undefined;
        if (pd.ask && !vMag.now.ask) fail(T.id + ' magician view lacks the ask');
        const before = sh.rev; S.host('host', 0, { type: 'showAct', rev: sh.rev, choice }); if (sh.rev === before) fail(T.id + ' magician step refused ' + pd.step.op + ' ' + JSON.stringify(choice));
      }
    }
    shows++;
    if (!sh.S.ok) fail(T.id + ' show did not work (try ' + k + ', vol ' + vol + ')');
    if (sh.phase === 'react') {
      S.host('p1', 1, { type: 'showReact', v: 'fooled' });
      S.host('p2', 2, { type: 'showReact', v: 'know' });
      const q = S.view(2).quiz; if (!q || q.length !== 3) fail('quiz missing');
      S.host('p2', 2, { type: 'showReact', v: 'guess', k: q.indexOf(T.id) });
      if (sh.phase !== 'done') fail(T.id + ' show not done after reactions');
      if (sh.points.host !== 1 || sh.points.p2 !== 1) fail(T.id + ' points ' + JSON.stringify(sh.points));
    }
    S.host('host', 0, { type: 'showEnd' });
    if (X.live()) fail('show did not close');
  }
}
// A show blocks starting a game until it ends.
S.host('host', 0, { type: 'showStart', trick: 'key-card', vol: 'p1', deck: ME.plain().map((c) => c.id) });
if (S.host('host', 0, { type: 'openChooser' }) !== true) fail('openChooser not blocked during a show');
S.host('p1', 1, { type: 'showEnd' }); if (!X.live()) fail('a volunteer must not end the show'); S.host('host', 0, { type: 'showEnd' });
// Bad input is refused.
S.host('host', 0, { type: 'showStart', trick: 'nope', vol: 'p1', deck: [] }); if (X.live()) fail('unknown trick started');
S.host('host', 0, { type: 'showStart', trick: 'key-card', vol: 'host', deck: ME.plain().map((c) => c.id) }); if (X.live()) fail('self as volunteer');
S.host('host', 0, { type: 'showStart', trick: 'key-card', vol: 'p1', deck: ['AS', 'AS'] }); if (X.live()) fail('duplicate cards accepted');
for (const m of missing) console.log('NO VOLUNTEER LINE: ' + m);
if (missing.size) failed++;
console.log(`${shows} shows, ${volSteps} volunteer steps`);
console.log(failed ? failed + ' FAILED' : 'ALL PASSED');
process.exit(failed ? 1 : 0);

// Card magic check (7.7): performs every trick with Max's method hundreds of times against random spectators,
// and checks that each trick needs its setup (it must fail on a shuffled deck) and that the setup lines describe
// the set-up deck. Run: node dev/magic-check.cjs   (ONLY=key-card,clock to pick tricks, RUNS=400)
const E = require('../magic-engine.js'), M = require('../magic-tricks.js');
const RUNS = +process.env.RUNS || 300, only = process.env.ONLY ? new Set(process.env.ONLY.split(',')) : null;
let bad = 0, n = 0; const rarity = {};
for (const T of M.list) {
  if (only && !only.has(T.id)) continue; n++; rarity[T.r] = (rarity[T.r] || 0) + 1;
  const deck = E.arranged(T), errs = [];
  for (const nd of T.need) if (!nd.test(deck)) errs.push('setup line fails on its own setup: ' + nd.t);
  let fails = 0, mistakes = 0, firstFail = null;
  for (let k = 1; k <= RUNS; k++) { let S; try { S = E.simulate(T, deck, k * 104729 + 7); } catch (e) { errs.push('crash: ' + e.stack.split('\n').slice(0, 3).join(' | ')); break; } if (!S.ok) { fails++; if (!firstFail) firstFail = k; } mistakes += S.mistakes.length; }
  if (fails) errs.push(`fails ${fails}/${RUNS} with Max's method (first seed #${firstFail})`);
  if (mistakes) errs.push(`Max's own method counted ${mistakes} mistakes`);
  const impromptu = T.need.length === 1 && T.need[0].t.startsWith('No setup');
  let unprepared = null;
  if (!impromptu) { let wins = 0; for (let k = 1; k <= 200; k++) { const R = E.rng(k * 31337 + 1); const d = R.shuffle(E.plain()); const S = E.simulate(T, d, k * 7 + 3); if (S.ok) wins++; } unprepared = wins; if (wins > 190) errs.push(`works without its setup too (${wins}/200 on a shuffled deck)`); }
  // A wrong choice must be able to break the trick (otherwise the choice teaches nothing).
  if (errs.length) { bad++; console.log('✗', T.id.padEnd(20), errs.join(' ; ')); }
  else console.log('✓', T.id.padEnd(20), T.r.padEnd(9), `${RUNS}/${RUNS}`, unprepared === null ? 'no setup' : `unprepared deck: ${unprepared}/200`);
}
console.log(`\n${n} tricks, ${bad} with problems.`, JSON.stringify(rarity));
process.exit(bad ? 1 : 0);

// Card Universe 7.0 — daily puzzles: save data, streaks and reward claims.
// Loaded on every page right after economy.js so cloud merges, the reward claim
// type and achievements work everywhere. The puzzle page itself is puzzles.js.
//
// Save slice (inside cu-economy-v1, merged by cloud-sync.js mergeEconomy):
//   puzzles: { v:1,
//     days:  { 'YYYY-MM-DD': { beginner|intermediate|advanced|expert: { h:hints, t:tries, ms, at } } },
//     older: { solve, clean, expert }   // counters for days trimmed out of `days`
//     best:  longest streak of days with at least one solved puzzle }
// Reward claim: CUCloud.claimReward({type:'puzzle', date, level, h, t, ms}) (signed in) or
// CUEconomy.claimRewardLocal(op) (guest). A puzzle pays once; only today's puzzles pay.
(() => {
  'use strict';
  const E = window.CUEconomy;
  if (!E || !E.extend) return;
})();

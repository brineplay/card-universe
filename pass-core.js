// Card Universe 7.0 — free season pass: seasons, XP and level rewards.
// Loaded on every page right after economy.js (after puzzle-core.js) so XP from
// matches, quests, logins and puzzles is added inside the same save write.
//
// Save slice (inside cu-economy-v1, merged by cloud-sync.js mergeEconomy):
//   pass: { v:1, season:<int>, xp:<int>, claimed:[levels], past:{ <season>: { xp } } }
// Reward claim: CUCloud.claimReward({type:'pass', season, level}) or CUEconomy.claimRewardLocal(op).
(() => {
  'use strict';
  const E = window.CUEconomy;
  if (!E || !E.extend) return;
})();

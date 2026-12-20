// Card Universe 7.0 — player clubs: the part that runs on every page.
// Finished matches and solved puzzles count toward the club's shared quests.
// They are queued on the device (not in the cloud save) and sent to the
// server in small batches while the player is signed in and in a club.
// Club achievements (clubJoin, clubQuest, clubPodium) are "max" metrics set from
// the server's numbers with CUEconomy.achEvent(s, {kind:'max', metric, value}).
(() => {
  'use strict';
  const E = window.CUEconomy;
  if (!E || !E.extend) return;
})();

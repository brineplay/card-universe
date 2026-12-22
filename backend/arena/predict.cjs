'use strict';
// Card Universe — predict and win: guess who wins a live Arena match, earn coins when you're right.
//
// Pure logic over the Arena document store (arena-store.js), like social.cjs:
//   predict(tx, u, d, now, opts)  a pick, made from Live or while watching a table
//   settle(tx, m, now)            called by service.cjs finalize() when the match ends
//   crowd(doc, n)                 how many picked each player (shown while watching)
//   open(m)                       may this match still be predicted?
//   mine(doc, now)                a player's own summary for GET /v1/social/predict
//
// Rules (fair play):
//  - Only public tables that Live shows: casual, ranked, cup and weekend cup matches. Never friend
//    matches, private tables or championship matches.
//  - Picks close after the first PREDICT_MOVES moves of the match, so the result is still open.
//  - Players at the table can't predict their own match; administrators (who can watch every hand)
//    can't predict at all. One pick per match, DAILY picks a day.
//  - A right pick pays BASE coins, plus STEP for every right pick in a row before it (up to MAX_BONUS).
//    A draw, a shared win or a match that ends without a rank change for an administrator's table
//    pays nothing and doesn't break a streak. Coins arrive through the reward path (cu.reward_grant),
//    once per pick (the reward reference is the match and the player).
const PREDICT_MOVES = 12,
  DAILY = 10,
  MAX_PICKS = 60,
  BASE = 20,
  STEP = 10,
  MAX_BONUS = 30,
  RECENT = 30;
const MODES = ['casual', 'ranked', 'tournament', 'weekend'];
const path = { match: (id) => 'arenaPredict/' + id, player: (u) => 'predictPlayers/' + u };
const fail = (message, code = 'failed-precondition') => {
  const e = new Error(message);
  e.code = code;
  throw e;
};
const check = (x, msg, code) => {
  if (!x) fail(msg, code);
};
const day = (now) => new Date(now).toISOString().slice(0, 10);
const moves = (m) => (m && m.log && Array.isArray(m.log.moves) ? m.log.moves.length : 0);
const fresh = () => ({ day: '', today: 0, right: 0, total: 0, streak: 0, best: 0, coins: 0, recent: [] });

function open(m) {
  return !!m && !m.finished && !m.champ && MODES.includes(m.mode) && Array.isArray(m.players) && m.players.length >= 2 && !m.log?.full && moves(m) < PREDICT_MOVES;
}
const crowd = (doc, n) => {
  const out = Array.from({ length: n }, () => 0);
  for (const x of doc?.picks || []) if (Number.isInteger(x.s) && x.s >= 0 && x.s < n) out[x.s]++;
  return out;
};
const coinsFor = (streakBefore) => BASE + Math.min(MAX_BONUS, STEP * streakBefore);

function mine(doc, now) {
  const d = doc ? { ...fresh(), ...doc } : fresh();
  const today = d.day === day(now) ? d.today : 0;
  return {
    today, daily: DAILY, right: d.right, total: d.total, streak: d.streak, best: d.best, coins: d.coins,
    next: coinsFor(d.streak), closesAfter: PREDICT_MOVES,
    recent: (d.recent || []).slice(0, RECENT).map((x) => ({ match: x.m, game: x.g, mode: x.mode, names: x.names, pick: x.s, at: x.at, result: x.r || null, coins: x.c || 0, winners: x.w || null })),
  };
}

async function predict(tx, u, d, now, opts = {}) {
  check(d && typeof d.id === 'string' && /^[0-9a-f-]{36}$/.test(d.id), 'Invalid match.', 'invalid-argument');
  check(Number.isInteger(d.seat) && d.seat >= 0 && d.seat < 8, 'Choose a player.', 'invalid-argument');
  check(!opts.admin, 'Administrators can see every hand, so they can’t predict.', 'permission-denied');
  const m = await tx.get('onlineMatches/' + d.id);
  check(m, 'This match is no longer available.');
  check(!m.finished, 'This match is already over.');
  check(!m.players.includes(u), 'You can’t predict your own match.', 'permission-denied');
  check(!m.champ && MODES.includes(m.mode), 'This match can’t be predicted.');
  check(open(m), 'Predictions for this match are closed. Pick one that just started.');
  check(d.seat < m.players.length, 'Choose a player.', 'invalid-argument');
  const doc = (await tx.get(path.match(m.id))) || { picks: [] };
  check(!doc.picks.some((x) => x.u === u), 'You already picked a winner for this match.');
  check(doc.picks.length < MAX_PICKS, 'This match has all the predictions it can take.');
  const me = { ...fresh(), ...((await tx.get(path.player(u))) || {}) };
  if (me.day !== day(now)) { me.day = day(now); me.today = 0; }
  check(me.today < DAILY, 'You made ' + DAILY + ' predictions today. Come back tomorrow.', 'resource-exhausted');
  me.today++;
  const names = m.players.map((x, i) => (m.names || [])[i] || 'Player');
  me.recent = [{ m: m.id, g: m.game, mode: m.mode, names, s: d.seat, at: now, r: null }, ...(me.recent || []).filter((x) => x.m !== m.id)].slice(0, RECENT);
  doc.picks.push({ u, s: d.seat, at: now });
  doc.game = m.game;
  tx.set(path.match(m.id), doc);
  tx.set(path.player(u), me);
  return { ok: true, pick: d.seat, crowd: crowd(doc, m.players.length), today: me.today, daily: DAILY, coins: coinsFor(me.streak) };
}

// The match is over (finalize, inside the match transaction). Each pick is settled once.
async function settle(tx, m, now) {
  const doc = await tx.get(path.match(m.id));
  if (!doc || doc.settled || !Array.isArray(doc.picks) || !doc.picks.length) return;
  const winners = Array.isArray(m.result?.winners) ? m.result.winners : [];
  const none = !!m.result?.free || !winners.length || winners.length >= m.players.length;
  doc.settled = now;
  doc.winners = winners;
  for (const pick of doc.picks) {
    const me = { ...fresh(), ...((await tx.get(path.player(pick.u))) || {}) };
    const right = !none && winners.includes(pick.s);
    let coins = 0;
    if (!none) {
      me.total++;
      if (right) {
        coins = coinsFor(me.streak);
        me.right++;
        me.streak++;
        me.best = Math.max(me.best, me.streak);
        me.coins += coins;
      } else me.streak = 0;
    }
    const x = (me.recent || []).find((r) => r.m === m.id);
    if (x) { x.r = none ? 'void' : right ? 'right' : 'wrong'; x.c = coins; x.w = winners; }
    tx.set(path.player(pick.u), me);
    if (coins && typeof tx.reward === 'function') tx.reward(pick.u, coins, [], 'Prediction', 'predict:' + m.id + ':' + pick.u);
  }
  tx.set(path.match(m.id), doc);
}

module.exports = { predict, settle, crowd, open, mine, path, PREDICT_MOVES, DAILY, BASE, STEP, MAX_BONUS, MODES };

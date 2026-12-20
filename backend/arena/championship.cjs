'use strict';
// Card Universe 7.3 — monthly championships: the trusted server logic.
//
// A championship is a monthly event for one Arena game (service.cjs GAMES).
// Every month (UTC) and game:
//   1. Qualification, from the 1st until the Saturday of the finals (00:00 UTC):
//      entered players play qualifier duels (Arena matches, mode 'champ',
//      stage 'qualifier') against players of their own division. A win is
//      worth 3 points, a draw 1. Only DAILY_CAP matches a day count, the same
//      two players count together at most PAIR_DAY times a day and PAIR_TOTAL
//      times a month, and abandoning (forfeit or running out of time) costs a
//      point. Standings are kept on write (the entry rows carry the points).
//   2. Divisions come from the Arena rating (the better of this and last
//      season's ranked points) when the player enters: Bronze, Silver, Gold,
//      Champion. Beginners meet beginners in qualifiers and finals.
//   3. When qualification closes the top QUALIFY players of each division
//      (with at least MIN_QUAL counted matches) qualify. They check in during
//      the hour before the finals (last Saturday of the month, 15:00 UTC).
//   4. Finals: a seeded single-elimination bracket per division of the
//      players who checked in (top seeds get the byes). A match opens as soon
//      as both players are known; the first move must come within SHOW, then
//      the Arena turn timer applies. Drawn games are replayed. Timeouts are
//      settled whenever anyone looks at the championship and by the API's
//      one-minute ticker (server.js), so a no-show loses without a cron job.
//   5. Places 1, 2, 3 (both semifinal losers), 5, 9 are paid with coins and
//      exclusive titles through tx.reward (deterministic refs: paid once) and
//      the top three get a permanent trophy in the player's cabinet.
//
// Documents (src/arena-store.js routes, db/migrations/017_championships.sql):
//   champs/{YYYY-MM_game}          the championship: schedule, status, pause,
//                                  per-division qualified list, check-ins,
//                                  bracket, places
//   champEntries/{champ}/{uid}     a player's entry: division, points, W/D/L,
//                                  counted matches, today's counters, flags
//   champPlayers/{uid}             trophy cabinet and lifetime record
//   champLimits/{key}              pair counters (anti-collusion)
//   champLog/{uuid}                audit rows (who, when, what, result)
//   champDisputes/{id}             reports about a championship match
// The store adds a few indexed queries (src/championship-store.js):
//   champTop, champRank, champCounts, champMonth, champHistory, champMine,
//   champDisputeList, champLogList.
// Public answers never carry account ids: players are shown by name and tag.

const crypto = require('node:crypto');

const DAY = 86400000, HOUR = 3600000, MIN = 60000;
const DIVISIONS = ['bronze', 'silver', 'gold', 'champion'];
// Ranked points where a division starts (Arena LADDER: Silver I 1100, Gold I 1250, Platinum I 1400).
const DIV_FROM = { bronze: -Infinity, silver: 1100, gold: 1250, champion: 1400 };
const QUALIFY = 16;          // players per division bracket
const MIN_QUAL = 3;          // counted qualifier matches needed to qualify
const DAILY_CAP = 8;         // counted qualifier matches a day
const PAIR_DAY = 2;          // counted matches of the same two players a day
const PAIR_TOTAL = 5;        // ... and in the whole championship
const ABANDON_LIMIT = 3;     // abandoned qualifiers a day before the queue closes for the day
const MIN_PLAYED = 5;        // Arena matches a player needs before entering
const POINTS = { win: 3, draw: 1, loss: 0 };
const QUEUE = 120000;
const CLOSE_SOON = 20 * MIN; // no new entries or qualifier searches in the last 20 minutes
const CLOSE_GRACE = MIN;     // standings are frozen a minute after the close
const SHOW = 5 * MIN;        // first move of a final match (no-show deadline)
const SOON = 10 * MIN;       // checked-in players stay free from 10 minutes before the finals
const FINALS_MAX = 10 * HOUR;
const SPECTATE_DELAY = 20000;
const SNAP_GAP = 8000, SNAPS = 5;
const SWEEP = MIN;
const REASONS = ['cheating', 'disconnect', 'abuse', 'bug', 'other'];
// Coins by division and place index (1st, 2nd, 3rd–4th, 5th–8th, 9th–16th).
const PRIZES = {
  bronze: [600, 300, 150, 75, 40],
  silver: [1000, 500, 250, 120, 60],
  gold: [1600, 800, 400, 200, 100],
  champion: [3000, 1500, 750, 350, 150],
};
// Exclusive titles (economy.js, 7.3 block): the division champion, then cumulative finals titles.
const CHAMPION_TITLE = { bronze: 'title:champ-bronze', silver: 'title:champ-silver', gold: 'title:champ-gold', champion: 'title:champ-grand' };
const TITLES = ['title:champ-finalist', 'title:champ-semifinalist', 'title:champ-contender'];
const REWARD_NAME = { bronze: 'Bronze championship', silver: 'Silver championship', gold: 'Gold championship', champion: 'Grand championship' };

const P = {
  champ: id => 'champs/' + id,
  entry: (id, u) => 'champEntries/' + id + '/' + u,
  player: u => 'champPlayers/' + u,
  limit: k => 'champLimits/' + k,
  log: id => 'champLog/' + id,
  dispute: id => 'champDisputes/' + id,
};
const svc = () => require('./service.cjs');
const fail = (message, code = 'failed-precondition') => { const e = new Error(message); e.code = code; throw e; };
const check = (x, msg, code) => { if (!x) fail(msg, code); };
const hash = s => crypto.createHash('sha256').update(s).digest('hex');
const monthOf = now => new Date(now).toISOString().slice(0, 7);
const dayOf = now => new Date(now).toISOString().slice(0, 10);
const prevMonth = now => { const d = new Date(now); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)).toISOString().slice(0, 7); };
const champId = (month, game) => month + '_' + game;
const ID_RE = /^\d{4}-\d{2}_[a-z0-9-]{1,24}$/;
const qkey = (id, div) => 'champ_' + id + '_' + div;
const pairOf = (a, b) => hash('cu-champ-pair:' + [a, b].sort().join(':')).slice(0, 24);

// ---- schedule ------------------------------------------------------------------
// Qualification from the 1st (00:00 UTC) to the last Saturday of the month (00:00 UTC);
// check-in that Saturday 14:00–15:00 UTC, finals from 15:00 UTC (before the 18:00 weekend cup).
function schedule(month) {
  const [y, m] = month.split('-').map(Number);
  const opens = Date.UTC(y, m - 1, 1), next = Date.UTC(y, m, 1);
  let sat = next - DAY;
  while (new Date(sat).getUTCDay() !== 6) sat -= DAY;
  const finalsStart = sat + 15 * HOUR;
  return { opens, qualEnd: sat, checkin: finalsStart - HOUR, finalsStart, next };
}

function divisionFor(points) {
  let out = 'bronze';
  for (const d of DIVISIONS) if (points >= DIV_FROM[d]) out = d;
  return out;
}

function newChamp(id, month, game, now) {
  const s = schedule(month);
  const divs = {};
  for (const d of DIVISIONS) divs[d] = { qualified: [], names: {}, checked: {}, rounds: [], status: 'waiting', champion: null, places: {}, seeds: {}, dq: {}, paid: false };
  return { id, month, game, status: 'qualifying', created: now, opens: s.opens, qualEnd: s.qualEnd, checkin: s.checkin, finalsStart: s.finalsStart, next: s.next, paused: null, divs, sweepAt: 0, finished: null, cancelled: null };
}

function newEntry(id, u, name, division, now) {
  return { champ: id, tag: svc().tagFor(u), name, division, points: 0, counted: 0, played: 0, wins: 0, draws: 0, losses: 0, abandons: 0, reached: now, joined: now, day: { id: dayOf(now), n: 0, ab: 0 }, dq: false, qualified: false, checkedIn: false, seed: null, place: null };
}
function rollDay(e, now) { if (!e.day || e.day.id !== dayOf(now)) e.day = { id: dayOf(now), n: 0, ab: 0 }; }

function newPlayer(u) { return { tag: svc().tagFor(u), name: '', trophies: [], entered: 0, finals: 0, titles: 0, best: null, lastOp: 0, lastReport: 0 }; }

function log(tx, row, now) { tx.set(P.log(crypto.randomUUID()), { at: now, ...row }); }

// ---- phases ----------------------------------------------------------------------
function phase(c, now) {
  if (!c) return null;
  if (c.status === 'cancelled') return 'cancelled';
  if (c.status === 'finished') return 'finished';
  if (c.status === 'finals') return 'finals';
  if (c.status === 'closed') return now < c.checkin ? 'closed' : now < c.finalsStart ? 'checkin' : 'starting';
  return now < c.qualEnd ? 'qualifying' : 'closing';
}
// Does this championship need a write (close, finals start, a timeout check)?
function due(c, now) {
  if (!c || c.paused) return false;
  if (c.status === 'qualifying') return now >= c.qualEnd + CLOSE_GRACE;
  if (c.status === 'closed') return now >= c.finalsStart;
  if (c.status === 'finals') return now >= (c.sweepAt || 0);
  return false;
}

// Standings for the close, read outside the transaction (an indexed query per division).
async function closeLists(store, c, opts = {}) {
  const out = {};
  for (const d of DIVISIONS) out[d] = await store.champTop(c.id, d, QUALIFY, opts.testing ? 1 : MIN_QUAL);
  return out;
}

async function advance(tx, c, now, lists, opts) {
  if (!c || c.paused) return c;
  if (c.status === 'qualifying' && now >= c.qualEnd + CLOSE_GRACE) {
    if (!lists) return c; // the caller reads the standings first
    await close(tx, c, lists, now, opts);
  }
  if (c.status === 'closed' && now >= c.finalsStart) await startFinals(tx, c, now);
  if (c.status === 'finals' && now >= (c.sweepAt || 0)) c = await sweep(tx, c, now);
  return c;
}

// Run what is due for championship `id`, in one transaction. Returns the current document.
async function settle(store, id, now, opts = {}) {
  let c = await store.read(P.champ(id));
  if (!due(c, now)) return c;
  const lists = c.status === 'qualifying' ? await closeLists(store, c, opts) : null;
  return store.transaction(async tx => {
    let x = await tx.get(P.champ(id));
    if (!due(x, now)) return x;
    x = await advance(tx, x, now, lists, opts);
    tx.set(P.champ(id), x);
    return x;
  });
}

async function close(tx, c, lists, now, opts) {
  const min = opts.testing ? 1 : MIN_QUAL;
  for (const d of DIVISIONS) {
    const div = c.divs[d];
    const rows = (lists[d] || []).filter(r => r.counted >= min && !r.dq).slice(0, QUALIFY);
    div.qualified = rows.map(r => r.uid);
    div.names = Object.fromEntries(rows.map(r => [r.uid, r.name]));
    div.seeds = Object.fromEntries(rows.map((r, i) => [r.uid, i + 1]));
    for (const [i, r] of rows.entries()) {
      const e = await tx.get(P.entry(c.id, r.uid));
      if (!e) continue;
      e.qualified = true;
      e.seed = i + 1;
      tx.set(P.entry(c.id, r.uid), e);
    }
  }
  c.status = 'closed';
  c.closedAt = now;
  log(tx, { champ: c.id, kind: 'close', counts: Object.fromEntries(DIVISIONS.map(d => [d, c.divs[d].qualified.length])) }, now);
}

// Seed positions for a bracket of `size` (1 v size, size/2 v size/2+1, ...): top seeds meet last.
function seedOrder(size) {
  let o = [1];
  while (o.length < size) { const n = o.length * 2; o = o.flatMap(s => [s, n + 1 - s]); }
  return o;
}
const stageOf = (r, R) => (R - r === 1 ? 'final' : R - r === 2 ? 'semi' : R - r === 3 ? 'quarter' : 'round');
// The place of a player who lost in round r (0-based) of R rounds: final 2, semifinal 3, quarterfinal 5, ...
const placeFor = (r, R) => 2 ** (R - r - 1) + 1;
const prizeIndex = place => (place === 1 ? 0 : place === 2 ? 1 : place === 3 ? 2 : place === 5 ? 3 : 4);

async function clearBusy(tx, u, id) {
  const S = svc();
  const p = await tx.get(S.path.p(u));
  if (p && p.champ && p.champ.id === id) { p.champ = null; tx.set(S.path.p(u), p); }
}

async function startFinals(tx, c, now) {
  for (const d of DIVISIONS) {
    const div = c.divs[d];
    const players = div.qualified.filter(u => div.checked[u] && !div.dq[u]);
    if (players.length < 2) {
      div.status = 'none';
      for (const u of players) await clearBusy(tx, u, c.id);
      continue;
    }
    let size = 2;
    while (size < players.length) size *= 2;
    const order = seedOrder(size);
    div.seeds = Object.fromEntries(players.map((u, i) => [u, i + 1]));
    div.rounds = [Array.from({ length: size / 2 }, (_, i) => ({ a: players[order[2 * i] - 1] || null, b: players[order[2 * i + 1] - 1] || null, winner: null, match: null, by: null }))];
    for (let n = size / 4; n >= 1; n /= 2) div.rounds.push(Array.from({ length: n }, () => ({ a: null, b: null, winner: null, match: null, by: null })));
    for (const slot of div.rounds[0]) if (!slot.b) { slot.winner = slot.a; slot.by = 'bye'; }
    div.status = 'playing';
    div.started = now;
    for (const u of players) {
      const cp = (await tx.get(P.player(u))) || newPlayer(u);
      cp.finals = (cp.finals || 0) + 1;
      tx.set(P.player(u), cp);
    }
  }
  c.status = 'finals';
  c.finalsAt = now;
  c.sweepAt = now + SWEEP;
  log(tx, { champ: c.id, kind: 'finals', sizes: Object.fromEntries(DIVISIONS.map(d => [d, Object.keys(c.divs[d].seeds || {}).length])) }, now);
  for (const d of DIVISIONS) if (c.divs[d].status === 'playing') await progress(tx, c, d, now);
  finishIfDone(c, now);
}

function finishIfDone(c, now) {
  if (c.status === 'finals' && DIVISIONS.every(d => ['done', 'none'].includes(c.divs[d].status))) {
    c.status = 'finished';
    c.finished = now;
  }
}

function decide(div, r, slot, winner, by) {
  const R = div.rounds.length;
  slot.winner = winner;
  slot.by = by;
  const loser = slot.a === winner ? slot.b : slot.a;
  if (loser) div.places[loser] = placeFor(r, R);
  return loser;
}

async function startMatch(tx, c, dk, slot, r, now) {
  const S = svc(), R = c.divs[dk].rounds.length;
  const m = await S.newMatch(tx, [slot.a, slot.b], c.game, 'champ', now, null, stageOf(r, R), r + 1, null);
  m.champ = { id: c.id, div: dk };
  m.deadline = now + SHOW;
  S.writeViews(tx, m);
  slot.match = m.id;
  slot.at = now;
}

// Fill later rounds from earlier winners and open every match whose two players are known.
async function progress(tx, c, dk, now) {
  const div = c.divs[dk], R = div.rounds.length;
  for (let r = 0; r < R; r++)
    for (let i = 0; i < div.rounds[r].length; i++) {
      const slot = div.rounds[r][i];
      if (r > 0 && !slot.winner) {
        slot.a = div.rounds[r - 1][2 * i].winner || null;
        slot.b = div.rounds[r - 1][2 * i + 1].winner || null;
      }
      if (!slot.a || !slot.b || slot.winner || slot.match) continue;
      // A disqualified player loses the slot without a match.
      if (div.dq[slot.a] || div.dq[slot.b]) {
        const loser = decide(div, r, slot, div.dq[slot.a] ? slot.b : slot.a, 'dq');
        if (loser) await clearBusy(tx, loser, c.id);
        continue;
      }
      if (!c.paused) await startMatch(tx, c, dk, slot, r, now);
    }
  const final = div.rounds[R - 1][0];
  if (final.winner && div.status === 'playing') {
    div.status = 'done';
    div.champion = final.winner;
    div.places[final.winner] = 1;
    div.done = now;
    await payout(tx, c, dk, now);
    await clearBusy(tx, final.winner, c.id);
  }
}

// Coins, titles and trophies for one finished division. Refs are deterministic: never paid twice.
async function payout(tx, c, dk, now) {
  const div = c.divs[dk];
  if (div.paid) return;
  div.paid = true;
  for (const [u, place] of Object.entries(div.places)) {
    const coins = PRIZES[dk][prizeIndex(place)];
    const items = place === 1 ? [CHAMPION_TITLE[dk], ...TITLES] : place === 2 ? TITLES : place === 3 ? TITLES.slice(1) : TITLES.slice(2);
    tx.reward(u, coins, items, REWARD_NAME[dk], 'champ:' + c.id + ':' + dk + ':' + u);
    const cp = (await tx.get(P.player(u))) || newPlayer(u);
    cp.trophies = Array.isArray(cp.trophies) ? cp.trophies : [];
    const tid = c.id + ':' + dk;
    if (place <= 3 && !cp.trophies.some(t => t.id === tid)) cp.trophies = [...cp.trophies, { id: tid, champ: c.id, month: c.month, game: c.game, division: dk, place, at: now }].slice(-60);
    if (place === 1) cp.titles = (cp.titles || 0) + 1;
    cp.best = cp.best ? Math.min(cp.best, place) : place;
    tx.set(P.player(u), cp);
    const e = await tx.get(P.entry(c.id, u));
    if (e) { e.place = place; tx.set(P.entry(c.id, u), e); }
  }
  log(tx, { champ: c.id, kind: 'payout', division: dk, places: div.places }, now);
}

// End a running match. winner: a uid, or null for a draw (a final is then replayed).
async function endMatch(tx, id, winner, reason, now) {
  const S = svc();
  const m = await tx.get(S.path.m(id));
  if (!m || m.finished) return false;
  const state = JSON.parse(m.state);
  state.phase = 'end';
  state.actor = -1;
  state.winners = winner ? [m.players.indexOf(winner)] : [];
  state.reason = reason;
  state.rev++;
  await S.finalize(tx, m, state, now);
  return true;
}

// Matches nobody finished: the player to move loses once the turn is 30 s past its deadline.
async function sweep(tx, c, now) {
  const S = svc();
  c.sweepAt = now + SWEEP;
  const stale = [];
  for (const d of DIVISIONS) {
    const div = c.divs[d];
    if (div.status !== 'playing') continue;
    for (const round of div.rounds) for (const slot of round) if (slot.match && !slot.winner) stale.push(slot.match);
  }
  let n = 0;
  for (const id of stale) {
    if (n >= 8) break;
    const m = await tx.get(S.path.m(id));
    if (!m || m.finished || now <= m.deadline + 30000) continue;
    n++;
    const state = JSON.parse(m.state), loser = state.actor >= 0 ? state.actor : 0;
    tx.set(P.champ(c.id), c);
    await endMatch(tx, id, m.players[1 - loser] || null, 'Turn timed out', now);
    c = await tx.get(P.champ(c.id));
  }
  return c;
}

// ---- hooks called by service.cjs --------------------------------------------------
// Arena 'queue' with mode 'champ': a qualifier search in the player's division.
async function queue(tx, u, p, d, now) {
  const S = svc();
  check(typeof d.game === 'string' && S.gameOk(d.game), 'Choose a supported game.', 'invalid-argument');
  if (p.queue && p.queue.until <= now) p.queue = null;
  const id = champId(monthOf(now), d.game);
  const c = await tx.get(P.champ(id));
  const e = c ? await tx.get(P.entry(id, u)) : null;
  const open = c && c.status === 'qualifying' && !c.paused && now < c.qualEnd - CLOSE_SOON;
  const why = !c || !e ? 'Enter this month’s championship first.'
    : c.paused ? 'This championship is paused. Try again later.'
      : !open ? 'Qualification for this championship has closed.'
        : e.dq ? 'You were disqualified from this championship.' : '';
  if (why) {
    // A search that can no longer go on is dropped (Arena's queue heartbeat stops by itself).
    if (p.queue && p.queue.mode === 'champ' && p.queue.game === d.game) { await dropQueue(tx, u, p); return { closed: true, message: why }; }
    fail(why);
  }
  rollDay(e, now);
  check(e.day.n < DAILY_CAP, 'You played all ' + DAILY_CAP + ' counted qualifiers today. Come back tomorrow.', 'resource-exhausted');
  check(e.day.ab < ABANDON_LIMIT, 'Too many abandoned qualifiers today. Come back tomorrow.', 'resource-exhausted');
  check(!p.active && !p.tournament && !p.weekend, 'Finish your current online match first.');
  check(!p.room, 'Leave your private table first.');
  S.weekendSoon(p, now);
  const k = qkey(id, e.division);
  check(!p.queue || p.queue.key === k, 'Cancel your other queue first.');
  check(!p.champQ || now - p.champQ >= 1500, 'Please wait a moment.', 'resource-exhausted');
  p.champQ = now;
  const pool = (await tx.get(S.path.q(k))) || { wait: [] };
  const rest = pool.wait.slice(8).filter(r => r.uid !== u && r.until > now), fresh = [];
  for (const row of pool.wait.slice(0, 8)) {
    if (row.uid === u || row.until <= now) continue;
    const q = await tx.get(S.path.p(row.uid));
    if (q?.queue?.key === k && q.queue.until > now && !q.active && !q.tournament) fresh.push({ row, q });
  }
  // The first waiting player this pair may still count with today (no self-play, no blocked players).
  let pick = -1;
  for (let i = 0; i < fresh.length && pick < 0; i++) {
    const o = fresh[i].row.uid;
    if (S.blockedBy(p, o) || S.blockedBy(fresh[i].q, u)) continue;
    if (await pairOpen(tx, id, u, o, now)) pick = i;
  }
  if (pick >= 0) {
    const other = fresh.splice(pick, 1)[0].row.uid;
    p.queue = null;
    tx.set(S.path.p(u), p);
    tx.set(S.path.q(k), { wait: [...fresh.map(x => x.row), ...rest] });
    const m = await S.newMatch(tx, [other, u], c.game, 'champ', now, null, 'qualifier', 1, null);
    m.champ = { id, div: e.division, q: true };
    S.writeViews(tx, m);
    tx.set(P.entry(id, u), e);
    return { matched: true, id: m.id };
  }
  const waiting = fresh.map(x => x.row);
  if (p.queue && p.queue.until - now > 60000 && pool.wait.some(x => x.uid === u)) { tx.set(S.path.p(u), p); return { waiting: true, count: waiting.length + 1, need: 2 }; }
  const until = now + QUEUE;
  p.queue = { key: k, mode: 'champ', game: d.game, until };
  tx.set(S.path.p(u), p);
  tx.set(S.path.q(k), { wait: [...waiting, ...rest, { uid: u, until }] });
  return { waiting: true, count: waiting.length + 1 + rest.length, need: 2 };
}

async function dropQueue(tx, u, p) {
  const S = svc(), k = p.queue.key, pool = await tx.get(S.path.q(k));
  if (pool) tx.set(S.path.q(k), { wait: pool.wait.filter(x => x.uid !== u) });
  p.queue = null;
  tx.set(S.path.p(u), p);
}

const pairKeys = (id, a, b, now) => { const pk = pairOf(a, b); return ['d_' + dayOf(now) + '_' + id + '_' + pk, 't_' + id + '_' + pk]; };
async function pairOpen(tx, id, a, b, now) {
  const [dk, tk] = pairKeys(id, a, b, now);
  const day = (await tx.get(P.limit(dk))) || { count: 0 }, all = (await tx.get(P.limit(tk))) || { count: 0 };
  return day.count < PAIR_DAY && all.count < PAIR_TOTAL;
}

// A championship match ended (service.cjs finalize). winner: uid or null.
async function result(tx, m, winner, now) {
  const S = svc();
  const c = await tx.get(P.champ(m.champ.id));
  if (m.champ.q) return qualifierResult(tx, m, c, winner, now);
  if (!c || c.status !== 'finals') return;
  const div = c.divs[m.champ.div];
  if (!div || div.status !== 'playing') return;
  let at = null;
  div.rounds.forEach((round, r) => round.forEach(slot => { if (slot.match === m.id) at = [r, slot]; }));
  if (!at || at[1].winner) return;
  const [r, slot] = at;
  if (!winner) {
    // A drawn knockout game is replayed by the same two players.
    if (!c.paused) await startMatch(tx, c, m.champ.div, slot, r, now);
    else slot.match = null;
    log(tx, { champ: c.id, kind: 'replay', division: m.champ.div, match: m.id, reason: m.result?.reason || '' }, now);
  } else {
    const by = /forfeit/i.test(m.result?.reason || '') ? 'forfeit' : /timed out/i.test(m.result?.reason || '') ? 'timeout' : /referee/i.test(m.result?.reason || '') ? 'referee' : 'play';
    const loser = decide(div, r, slot, winner, by);
    if (loser) await clearBusy(tx, loser, c.id);
    log(tx, { champ: c.id, kind: 'final', division: m.champ.div, match: m.id, stage: m.stage, winner, loser, by }, now);
    await progress(tx, c, m.champ.div, now);
    finishIfDone(c, now);
  }
  m.result.champ = { stage: m.stage, through: winner ? m.players.indexOf(winner) : null };
  S.writeViews(tx, m);
  tx.set(P.champ(c.id), c);
}

async function qualifierResult(tx, m, c, winner, now) {
  const S = svc();
  const open = c && c.status === 'qualifying' && !c.paused && now < c.qualEnd;
  const reason = m.result?.reason || '';
  const abandoned = /forfeit|timed out/i.test(reason);
  const [dk, tk] = pairKeys(m.champ.id, m.players[0], m.players[1], now);
  const day = (await tx.get(P.limit(dk))) || { count: 0, day: dayOf(now) }, all = (await tx.get(P.limit(tk))) || { count: 0 };
  const pairOk = day.count < PAIR_DAY && all.count < PAIR_TOTAL;
  const out = { points: [0, 0], counted: [false, false], note: !open ? 'closed' : !pairOk ? 'pair' : '' };
  for (let i = 0; i < m.players.length; i++) {
    const u = m.players[i], e = await tx.get(P.entry(m.champ.id, u));
    if (!e) continue;
    rollDay(e, now);
    e.played++;
    const outcome = winner === null ? 'draw' : winner === u ? 'win' : 'loss';
    let delta = 0;
    if (open && pairOk && !e.dq && e.day.n < DAILY_CAP) {
      out.counted[i] = true;
      e.counted++;
      e.day.n++;
      delta = POINTS[outcome];
      if (outcome === 'win') e.wins++; else if (outcome === 'draw') e.draws++; else e.losses++;
    } else if (open && !out.note) out.note = 'cap';
    if (open && abandoned && outcome === 'loss') {
      e.abandons++;
      e.day.ab++;
      if (e.points + delta > 0) delta -= 1;
    }
    if (delta) { e.points = Math.max(0, e.points + delta); if (delta > 0) e.reached = now; }
    out.points[i] = delta;
    tx.set(P.entry(m.champ.id, u), e);
  }
  if (out.counted.some(Boolean)) {
    tx.set(P.limit(dk), { count: day.count + 1, day: dayOf(now) });
    tx.set(P.limit(tk), { count: all.count + 1, day: dayOf(c.next - 1) });
  }
  log(tx, { champ: m.champ.id, kind: 'qualifier', match: m.id, players: m.players, winner, reason, counted: out.counted, points: out.points }, now);
  m.result.champ = out;
  S.writeViews(tx, m);
}

// Public snapshots for spectators: kept every few seconds, so a watcher always sees the table SPECTATE_DELAY late.
// The newest snapshot is always the current table; older ones are kept at least SNAP_GAP apart.
function snapshot(m) {
  const S = svc();
  if (!m.champ) return;
  const at = m.updated || 0, list = Array.isArray(m.spec) ? m.spec.slice() : [];
  let state;
  try { state = JSON.parse(m.state); } catch { return; }
  const last = list.at(-1), prev = list.at(-2);
  if (last && last.rev === state.rev) return;
  if (last && prev && last.at - prev.at < SNAP_GAP) list.pop();
  list.push({ at, rev: state.rev, view: JSON.stringify(S.publicView(state)) });
  m.spec = list.slice(-SNAPS);
}
function delayed(m, now) {
  const list = Array.isArray(m.spec) ? m.spec : [];
  if (m.finished) return list.at(-1) || null;
  return list.filter(s => s.at <= now - SPECTATE_DELAY).at(-1) || list[0] || null;
}
function spectate(m, u, now) {
  const S = svc();
  check(!m.players.includes(u), 'You can’t watch a championship match you are playing in.', 'permission-denied');
  const snap = delayed(m, now);
  const view = snap ? snap.view : JSON.stringify(S.publicView(JSON.parse(m.state)));
  return {
    id: m.id, game: m.game, mode: m.mode, season: m.season, stage: m.stage || null, round: m.round,
    players: m.players.map((x, i) => m.names?.[i] || S.aliasFor(x)), deadline: m.finished ? m.deadline : (snap ? snap.at : m.updated) + S.TURN,
    finished: !!m.finished && (!snap || snap.rev === JSON.parse(m.state).rev), updated: snap ? snap.at : m.updated,
    result: m.finished ? m.result || null : null, mine: false, view, delay: SPECTATE_DELAY / 1000, champ: true, at: now,
  };
}
function liveRow(m, u, now) {
  const S = svc(), snap = delayed(m, now);
  let v = null;
  try { v = JSON.parse(snap ? snap.view : JSON.stringify(S.publicView(JSON.parse(m.state)))); } catch { v = null; }
  return { id: m.id, game: m.game, mode: m.mode, stage: m.stage || null, players: m.players.map((x, i) => m.names?.[i] || S.aliasFor(x)), counts: v?.counts || [], actor: v ? v.actor : -1, mine: m.players.includes(u), updated: snap ? snap.at : m.updated };
}
// Checked-in finalists stay free for their matches.
function busySoon(p, now) {
  const c = p.champ;
  if (c && c.until > now && now >= c.start - SOON) fail('Your championship finals are on. Stay free for your next match.');
}

// ---- player requests ----------------------------------------------------------------
async function ensureChamp(tx, game, now) {
  const month = monthOf(now), id = champId(month, game);
  let c = await tx.get(P.champ(id));
  if (!c) { c = newChamp(id, month, game, now); tx.set(P.champ(id), c); }
  return c;
}
async function divisionOf(tx, u, now) {
  const S = svc();
  const cur = await tx.get(S.path.s(S.season(now), u)), prev = await tx.get(S.path.s(S.previousSeason(now), u));
  const pts = Math.max(cur?.points ?? 1000, prev && prev.ranked > 0 ? prev.points : 1000);
  return { division: divisionFor(pts), points: pts };
}
function opGap(cp, now) {
  check(!cp.lastOp || now - cp.lastOp >= 800, 'Please wait a moment.', 'resource-exhausted');
  cp.lastOp = now;
}

async function dispatch(store, u, op, d = {}, now = Date.now(), opts = {}) {
  const S = svc();
  check(typeof u === 'string' && u.length > 0 && u.length <= 128 && !u.includes('/'), 'Sign in first.', 'unauthenticated');
  check(d && typeof d === 'object' && !Array.isArray(d), 'Invalid request.', 'invalid-argument');
  check(['enter', 'checkin', 'report', 'test'].includes(op), 'Unknown request.', 'invalid-argument');
  if (op === 'report') return report(store, u, d, now);
  check(typeof d.game === 'string' && S.gameOk(d.game), 'Choose a supported game.', 'invalid-argument');
  const id = champId(monthOf(now), d.game);
  if (op === 'test') {
    check(opts.testing, 'Not available.', 'permission-denied');
    check(['close', 'finals'].includes(d.step), 'Invalid step.', 'invalid-argument');
    await store.transaction(async tx => {
      const c = await tx.get(P.champ(id));
      check(c, 'Nobody entered this championship yet.');
      if (d.step === 'close') { c.qualEnd = Math.min(c.qualEnd, now - CLOSE_GRACE - 1); c.checkin = Math.min(c.checkin, now - 1); c.finalsStart = now + 10 * MIN; }
      else { check(c.status === 'closed', 'Close qualification first.'); c.finalsStart = Math.min(c.finalsStart, now - 1); c.checkin = Math.min(c.checkin, now - 2); }
      tx.set(P.champ(id), c);
    });
    await settle(store, id, now, opts);
    return { ok: true };
  }
  await settle(store, id, now, opts);
  return store.transaction(async tx => {
    const p = await tx.get(S.path.p(u));
    check(p, 'Open Arena first.');
    const cp = (await tx.get(P.player(u))) || newPlayer(u);
    opGap(cp, now);
    cp.tag = S.tagFor(u);
    cp.name = S.nameOf(u, p);
    tx.set(P.player(u), cp);
    if (op === 'enter') {
      let c = await tx.get(P.champ(id));
      const sch = c || schedule(monthOf(now));
      check(!c || c.status === 'qualifying', 'Entries for this month’s championship are closed.');
      check(now < sch.qualEnd - CLOSE_SOON, 'Entries for this month’s championship are closed.');
      check(!c || !c.paused, 'This championship is paused. Try again later.');
      const had = await tx.get(P.entry(id, u));
      if (had) return { ok: true, division: had.division, already: true };
      const played = p.lifetime?.played || 0;
      check(opts.testing || played >= MIN_PLAYED, 'Play at least ' + MIN_PLAYED + ' Arena matches before entering a championship.');
      c = c || await ensureChamp(tx, d.game, now);
      const { division } = await divisionOf(tx, u, now);
      tx.set(P.entry(id, u), newEntry(id, u, S.nameOf(u, p), division, now));
      cp.entered = (cp.entered || 0) + 1;
      tx.set(P.player(u), cp);
      log(tx, { champ: id, kind: 'enter', uid: u, division }, now);
      return { ok: true, division };
    }
    // check-in
    const c = await tx.get(P.champ(id));
    check(c && c.status === 'closed', 'Check-in is not open.');
    check(!c.paused, 'This championship is paused. Try again later.');
    check(now >= c.checkin, 'Check-in opens one hour before the finals.');
    check(now < c.finalsStart, 'Check-in has closed. The finals have started.');
    const e = await tx.get(P.entry(id, u));
    check(e && e.qualified && !e.dq, 'Only qualified players can check in.');
    const div = c.divs[e.division];
    tx.set(P.player(u), cp);
    if (div.checked[u]) return { ok: true, already: true };
    div.checked[u] = now;
    e.checkedIn = true;
    p.champ = { id, start: c.finalsStart, until: c.finalsStart + FINALS_MAX };
    tx.set(P.entry(id, u), e);
    tx.set(S.path.p(u), p);
    tx.set(P.champ(id), c);
    log(tx, { champ: id, kind: 'checkin', uid: u, division: e.division }, now);
    return { ok: true };
  });
}

// A player reports a problem with a championship match: one report per player and match.
async function report(store, u, d, now) {
  const S = svc();
  check(typeof d.match === 'string' && /^[0-9a-f-]{36}$/.test(d.match), 'Invalid match.', 'invalid-argument');
  check(REASONS.includes(d.reason), 'Choose a reason.', 'invalid-argument');
  let note = '';
  if (typeof d.note === 'string' && d.note.trim()) {
    const r = require('../src/arena-chat.js').clean(d.note);
    check(!r.error, r.error, 'invalid-argument');
    note = r.text;
  }
  return store.transaction(async tx => {
    const m = await tx.get(S.path.m(d.match));
    check(m && m.champ && m.players.includes(u), 'You can only report your own championship matches.', 'permission-denied');
    check(!m.finished || now - m.updated < DAY, 'Reports are open for 24 hours after a match.');
    const cp = (await tx.get(P.player(u))) || newPlayer(u);
    check(!cp.lastReport || now - cp.lastReport >= MIN, 'You sent a report a moment ago. Wait a minute.', 'resource-exhausted');
    const id = hash('cu-champ-report:' + d.match + ':' + u).slice(0, 32);
    const had = await tx.get(P.dispute(id));
    check(!had, 'You already reported this match. A referee will look at it.');
    const seat = m.players.indexOf(u), other = m.players[1 - seat];
    const names = m.players.map((x, i) => m.names?.[i] || S.aliasFor(x));
    tx.set(P.dispute(id), {
      id, at: now, champ: m.champ.id, division: m.champ.div, match: m.id, stage: m.stage, finished: !!m.finished,
      by: u, byTag: S.tagFor(u), byName: names[seat], against: S.tagFor(other), againstName: names[1 - seat], reason: d.reason, note, status: 'open',
    });
    cp.lastReport = now;
    tx.set(P.player(u), cp);
    log(tx, { champ: m.champ.id, kind: 'report', match: m.id, uid: u, reason: d.reason }, now);
    return { ok: true };
  });
}

// ---- reads ---------------------------------------------------------------------------
const who = (S, div, u, me) => (u ? { name: div.names[u] || S.aliasFor(u), tag: S.tagFor(u), seed: div.seeds?.[u] || null, me: u === me } : null);
function publicDiv(S, div, me, live) {
  return {
    status: div.status, qualified: div.qualified.length, checked: Object.keys(div.checked).length,
    champion: div.champion ? who(S, div, div.champion, me) : null,
    rounds: div.rounds.map((round, r) => round.map(x => ({
      a: who(S, div, x.a, me), b: who(S, div, x.b, me), winner: x.winner ? (x.winner === x.a ? 'a' : 'b') : null, by: x.by || null,
      live: !!x.match && !x.winner, match: live && x.match && !x.winner && !(x.a === me || x.b === me) ? x.match : null,
      mine: !!me && (x.a === me || x.b === me) && !!x.match && !x.winner, stage: stageOf(r, div.rounds.length),
    }))),
    podium: Object.entries(div.places).filter(([, pl]) => pl <= 3).sort((a, b) => a[1] - b[1]).map(([u, place]) => ({ ...who(S, div, u, me), place })),
  };
}
function publicChamp(c, me, now) {
  const S = svc();
  return {
    id: c.id, month: c.month, game: c.game, status: c.status, phase: phase(c, now), paused: !!c.paused,
    schedule: { opens: c.opens, qualEnd: c.qualEnd, checkin: c.checkin, finalsStart: c.finalsStart, next: c.next },
    finished: c.finished, cancelled: c.cancelled ? { at: c.cancelled.at, reason: c.cancelled.reason || '' } : null,
    divisions: Object.fromEntries(DIVISIONS.map(d => [d, publicDiv(S, c.divs[d], me, c.status === 'finals')])),
  };
}
function virtualChamp(month, game, now) {
  const c = newChamp(champId(month, game), month, game, now);
  if (now >= c.qualEnd) c.status = 'finished';
  return c;
}
const RULES = { divisions: DIVISIONS, from: { silver: DIV_FROM.silver, gold: DIV_FROM.gold, champion: DIV_FROM.champion }, qualify: QUALIFY, minQual: MIN_QUAL, cap: DAILY_CAP, pairDay: PAIR_DAY, pairTotal: PAIR_TOTAL, abandon: ABANDON_LIMIT, minPlayed: MIN_PLAYED, points: POINTS, delay: SPECTATE_DELAY / 1000, prizes: PRIZES, show: SHOW / 60000 };

async function home(store, u, game, now, opts = {}) {
  const S = svc();
  check(typeof game === 'string' && S.gameOk(game), 'Choose a supported game.', 'invalid-argument');
  const month = monthOf(now), id = champId(month, game);
  let c = await settle(store, id, now, opts);
  const exists = !!c;
  if (!c) c = virtualChamp(month, game, now);
  const p = await store.read(S.path.p(u));
  const mine = await store.champMine(u, month);
  const e = mine.find(x => x.champ === id) || null;
  let me = null;
  if (e) {
    rollDay(e, now);
    const rank = e.dq ? null : await store.champRank(id, e.division, e);
    const min = opts.testing ? 1 : MIN_QUAL;
    me = {
      division: e.division, points: e.points, counted: e.counted, played: e.played, wins: e.wins, draws: e.draws, losses: e.losses,
      rank, today: e.day.n, abandonsToday: e.day.ab, dq: !!e.dq, qualified: !!e.qualified, checkedIn: !!e.checkedIn, seed: e.seed, place: e.place,
      onTrack: !e.dq && rank !== null && rank <= QUALIFY && e.counted >= min,
    };
  }
  const elig = await (async () => {
    const played = p?.lifetime?.played || 0, need = opts.testing ? 0 : MIN_PLAYED;
    const cur = await store.read(S.path.s(S.season(now), u)), prev = await store.read(S.path.s(S.previousSeason(now), u));
    const pts = Math.max(cur?.points ?? 1000, prev && prev.ranked > 0 ? prev.points : 1000);
    return { ok: played >= need, played, need, division: divisionFor(pts) };
  })();
  const counts = exists ? await store.champCounts(id) : {};
  const out = publicChamp(c, u, now);
  for (const d of DIVISIONS) out.divisions[d].entrants = counts[d] || 0;
  // The counts are cached for 30 s; never show fewer entrants than my own rank.
  if (me && me.rank) out.divisions[me.division].entrants = Math.max(out.divisions[me.division].entrants, me.rank);
  const q = p?.queue && p.queue.mode === 'champ' && p.queue.until > now ? { game: p.queue.game, until: p.queue.until } : null;
  return {
    now, month, game, testing: !!opts.testing, exists, champ: out, me, eligible: elig, rules: { ...RULES, minQual: opts.testing ? 1 : MIN_QUAL, minPlayed: opts.testing ? 0 : MIN_PLAYED },
    games: S.GAMES.filter(S.gameOk).map(g => { const x = mine.find(y => y.champ === champId(month, g)); return { game: g, entered: !!x, division: x?.division || null, points: x?.points ?? null }; }),
    queue: q, active: p?.active || null, finalsBusy: p?.champ && p.champ.until > now ? p.champ.id : null,
  };
}

async function standings(store, u, id, div, now, opts = {}) {
  check(typeof id === 'string' && ID_RE.test(id), 'Invalid championship.', 'invalid-argument');
  check(DIVISIONS.includes(div), 'Invalid division.', 'invalid-argument');
  const S = svc();
  const rows = await store.champTop(id, div, 50, 0);
  const min = opts.testing ? 1 : MIN_QUAL;
  const c = await store.read(P.champ(id));
  const closed = c && c.status !== 'qualifying';
  let mine = null;
  const out = rows.map((r, i) => ({ rank: i + 1, name: r.name, tag: S.tagFor(r.uid), points: r.points, counted: r.counted, wins: r.wins, draws: r.draws, losses: r.losses, me: r.uid === u, qualified: closed ? !!r.qualified : i < QUALIFY && r.counted >= min }));
  if (!out.some(r => r.me)) {
    const e = await store.read(P.entry(id, u));
    if (e && e.division === div && !e.dq) {
      const rank = await store.champRank(id, div, e);
      mine = { rank, name: e.name, tag: S.tagFor(u), points: e.points, counted: e.counted, wins: e.wins, draws: e.draws, losses: e.losses, me: true, qualified: !!e.qualified };
    }
  }
  return { id, division: div, rows: out, mine, line: QUALIFY, minQual: min, closed: !!closed, at: now };
}

async function view(store, u, id, now, opts = {}) {
  check(typeof id === 'string' && ID_RE.test(id), 'Invalid championship.', 'invalid-argument');
  const c = await settle(store, id, now, opts);
  check(c, 'Championship not found.');
  return publicChamp(c, u, now);
}

async function history(store, u, game, now) {
  const S = svc();
  check(typeof game === 'string' && S.gameOk(game), 'Choose a supported game.', 'invalid-argument');
  const list = await store.champHistory(game, monthOf(now), 12);
  return {
    game,
    rows: list.map(c => ({
      id: c.id, month: c.month, status: c.status, finished: c.finished,
      divisions: Object.fromEntries(DIVISIONS.map(d => {
        const div = c.divs[d], podium = Object.entries(div.places || {}).filter(([, pl]) => pl <= 2).sort((a, b) => a[1] - b[1]);
        return [d, { status: div.status, size: Object.keys(div.seeds || {}).length, podium: podium.map(([x, place]) => ({ ...who(S, div, x, u), place })) }];
      })),
    })),
  };
}

// Trophy cabinet and record for a public tag (Arena profiles) or the player (own page).
function cabinetOut(cp) {
  if (!cp) return { trophies: [], entered: 0, finals: 0, titles: 0, best: null };
  const trophies = (cp.trophies || []).slice().sort((a, b) => b.at - a.at).slice(0, 24).map(t => ({ id: t.id, month: t.month, game: t.game, division: t.division, place: t.place }));
  return { trophies, entered: cp.entered || 0, finals: cp.finals || 0, titles: cp.titles || 0, best: cp.best || null };
}
async function cabinet(store, tag) {
  const S = svc();
  if (typeof tag !== 'string' || !/^[0-9a-f]{12}$/.test(tag)) return null;
  const r = await store.read(S.path.g(tag));
  if (!r || typeof r.uid !== 'string') return null;
  return cabinetOut(await store.read(P.player(r.uid)));
}

// ---- administrators -----------------------------------------------------------------
// Running finals matches for the referee: division, match id, both players.
function refs(c) {
  const S = svc(), out = [];
  for (const dk of DIVISIONS) {
    const div = c.divs[dk];
    div.rounds.forEach((round, r) => round.forEach(slot => {
      if (slot.match && !slot.winner) out.push({ division: dk, match: slot.match, stage: stageOf(r, div.rounds.length), a: who(S, div, slot.a, null), b: who(S, div, slot.b, null) });
    }));
  }
  return out;
}
async function adminView(store, month, now) {
  check(/^\d{4}-\d{2}$/.test(month), 'Invalid month.', 'invalid-argument');
  const docs = await store.champMonth([month], true);
  const S = svc();
  return {
    month, now,
    champs: await Promise.all(docs.map(async c => ({ ...publicChamp(c, null, now), pausedInfo: c.paused || null, entrants: await store.champCounts(c.id), refs: refs(c) }))),
    disputes: (await store.champDisputeList('open', 100)).map(x => ({ ...x, by: undefined })),
    closed: (await store.champDisputeList('closed', 30)).map(x => ({ ...x, by: undefined })),
    log: (await store.champLogList(docs.map(c => c.id), 60)).map(x => ({ at: x.at, champ: x.champ, kind: x.kind, player: x.uid ? S.tagFor(x.uid) : null, division: x.division || null, match: x.match || null, by: x.by || null, note: x.note || x.reason || '', stage: x.stage || null, counted: x.counted || null, winner: x.winner ? S.tagFor(x.winner) : null })),
  };
}

async function admin(store, by, op, d = {}, now = Date.now(), opts = {}) {
  const S = svc();
  check(d && typeof d === 'object', 'Invalid request.', 'invalid-argument');
  const reason = typeof d.reason === 'string' ? d.reason.trim().slice(0, 200) : '';
  if (op === 'dispute') {
    check(typeof d.id === 'string' && /^[0-9a-f]{32}$/.test(d.id), 'Invalid report.', 'invalid-argument');
    check(['dismiss', 'resolved'].includes(d.action), 'Choose an action.', 'invalid-argument');
    return store.transaction(async tx => {
      const x = await tx.get(P.dispute(d.id));
      check(x && x.status === 'open', 'This report is already closed.');
      Object.assign(x, { status: 'closed', action: d.action, resolvedAt: now, resolvedBy: by, answer: reason });
      tx.set(P.dispute(d.id), x);
      log(tx, { champ: x.champ, kind: 'dispute', match: x.match, by, note: d.action + (reason ? ': ' + reason : '') }, now);
      return { ok: true };
    });
  }
  check(typeof d.id === 'string' && ID_RE.test(d.id), 'Invalid championship.', 'invalid-argument');
  check(['pause', 'resume', 'cancel', 'dq', 'award', 'replay'].includes(op), 'Unknown request.', 'invalid-argument');
  await settle(store, d.id, now, opts);
  return store.transaction(async tx => {
    const c = await tx.get(P.champ(d.id));
    check(c, 'Championship not found.');
    check(!['finished', 'cancelled'].includes(c.status), 'This championship is over.');
    if (op === 'pause') {
      check(!c.paused, 'Already paused.');
      c.paused = { at: now, by, reason };
      tx.set(P.champ(c.id), c);
      // Running finals matches cannot be lost on time while the championship is paused.
      for (const dk of DIVISIONS) for (const round of c.divs[dk].rounds) for (const slot of round) if (slot.match && !slot.winner) {
        const m = await tx.get(S.path.m(slot.match));
        if (m && !m.finished) { m.deadline = now + DAY; S.writeViews(tx, m); }
      }
      log(tx, { champ: c.id, kind: 'pause', by, note: reason }, now);
      return { ok: true };
    }
    if (op === 'resume') {
      check(c.paused, 'Not paused.');
      // Times that were still ahead when the pause began move by the length of the pause.
      const shift = now - c.paused.at;
      for (const k of ['qualEnd', 'checkin', 'finalsStart']) if (c[k] > c.paused.at) c[k] += shift;
      c.paused = null;
      c.sweepAt = 0;
      if (c.status === 'finals') {
        for (const dk of DIVISIONS) {
          const div = c.divs[dk];
          if (div.status !== 'playing') continue;
          for (const round of div.rounds) for (const slot of round) if (slot.match && !slot.winner) {
            const m = await tx.get(S.path.m(slot.match));
            if (m && !m.finished) { m.deadline = now + SHOW; S.writeViews(tx, m); }
          }
          await progress(tx, c, dk, now);
        }
      }
      tx.set(P.champ(c.id), c);
      log(tx, { champ: c.id, kind: 'resume', by, note: 'shift ' + Math.round(shift / 1000) + ' s' }, now);
      return { ok: true };
    }
    if (op === 'cancel') {
      c.status = 'cancelled';
      c.cancelled = { at: now, by, reason };
      tx.set(P.champ(c.id), c);
      for (const dk of DIVISIONS) {
        const div = c.divs[dk];
        for (const round of div.rounds) for (const slot of round) if (slot.match && !slot.winner) await endMatch(tx, slot.match, null, 'Championship cancelled', now);
        for (const u of Object.keys(div.checked)) await clearBusy(tx, u, c.id);
      }
      log(tx, { champ: c.id, kind: 'cancel', by, note: reason }, now);
      return { ok: true };
    }
    // dq, award and replay name a player (tag) or a bracket match
    if (op === 'dq') {
      check(typeof d.tag === 'string' && /^[0-9a-f]{12}$/.test(d.tag), 'Invalid player.', 'invalid-argument');
      const r = await tx.get(S.path.g(d.tag));
      check(r && typeof r.uid === 'string', 'Player not found.');
      const u = r.uid, e = await tx.get(P.entry(c.id, u));
      check(e, 'This player did not enter this championship.');
      e.dq = true;
      tx.set(P.entry(c.id, u), e);
      const div = c.divs[e.division];
      div.dq[u] = true;
      if (c.status === 'closed') { div.qualified = div.qualified.filter(x => x !== u); delete div.checked[u]; }
      tx.set(P.champ(c.id), c);
      await clearBusy(tx, u, c.id);
      if (c.status === 'finals') {
        let live = null;
        for (const round of div.rounds) for (const slot of round) if (slot.match && !slot.winner && (slot.a === u || slot.b === u)) live = slot;
        if (live) await endMatch(tx, live.match, live.a === u ? live.b : live.a, 'Disqualified by the referee', now);
        else { const x = await tx.get(P.champ(c.id)); await progress(tx, x, e.division, now); finishIfDone(x, now); tx.set(P.champ(c.id), x); }
      }
      log(tx, { champ: c.id, kind: 'dq', uid: u, division: e.division, by, note: reason }, now);
      return { ok: true };
    }
    check(c.status === 'finals', 'Only running finals matches can be decided.');
    check(DIVISIONS.includes(d.division), 'Invalid division.', 'invalid-argument');
    check(typeof d.match === 'string' && /^[0-9a-f-]{36}$/.test(d.match), 'Invalid match.', 'invalid-argument');
    let slot = null;
    for (const round of c.divs[d.division].rounds) for (const x of round) if (x.match === d.match) slot = x;
    check(slot && !slot.winner, 'This match is already decided.');
    if (op === 'award') {
      check(d.winner === 'a' || d.winner === 'b', 'Choose the winner.', 'invalid-argument');
      await endMatch(tx, d.match, slot[d.winner], 'Decided by the referee', now);
    } else await endMatch(tx, d.match, null, 'Replay ordered by the referee', now);
    log(tx, { champ: c.id, kind: op, division: d.division, match: d.match, by, note: reason }, now);
    return { ok: true };
  });
}

// Is a close or a finals weekend near (this or last month)? The ticker then looks every minute, else rarely.
function busyWindow(now) {
  return [monthOf(now), prevMonth(now)].some(m => { const s = schedule(m); return now >= s.qualEnd - HOUR && now <= s.finalsStart + FINALS_MAX; });
}
// The API's one-minute ticker: championships with something due this month or last month.
async function tick(store, now, opts = {}) {
  const docs = await store.champMonth([monthOf(now), prevMonth(now)], false);
  let n = 0;
  for (const c of docs) if (due(c, now)) { await settle(store, c.id, now, opts); n++; }
  return n;
}

module.exports = {
  DIVISIONS, QUALIFY, MIN_QUAL, DAILY_CAP, PAIR_DAY, PAIR_TOTAL, ABANDON_LIMIT, MIN_PLAYED, POINTS, PRIZES, SPECTATE_DELAY, SHOW, CHAMPION_TITLE, TITLES,
  P, schedule, divisionFor, seedOrder, placeFor, champId, monthOf, phase, due,
  queue, result, snapshot, spectate, liveRow, busySoon,
  dispatch, home, standings, view, history, cabinet, cabinetOut, settle, tick, busyWindow, admin, adminView,
};

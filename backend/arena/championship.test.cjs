'use strict';
// Card Universe 7.3 — championship logic against an in-memory document store
// (the same store shape as arena/service.test.cjs plus the championship queries
// that src/championship-store.js answers from indexed tables).
const test = require('node:test'), assert = require('node:assert/strict');
const S = require('./service.cjs'), C = require('./championship.cjs');
const { path, dispatch: arena, tagFor, TURN } = S;
const copy = x => (x === undefined ? null : JSON.parse(JSON.stringify(x)));

class Store {
  constructor() { this.docs = new Map(); this.tail = Promise.resolve(); this.rewards = []; }
  async read(p) { return copy(this.docs.get(p)); }
  async top() { return []; }
  async queues() { return [...this.docs.entries()].filter(([k]) => k.startsWith('onlineQueues/')).map(([k, v]) => ({ id: k.slice(13), data: copy(v) })); }
  async liveMatches(n) { return [...this.docs.entries()].filter(([k, v]) => k.startsWith('onlineMatches/') && !v.finished).map(([, v]) => copy(v)).sort((a, b) => b.updated - a.updated).slice(0, n); }
  transaction(fn) {
    const run = async () => {
      const temp = new Map([...this.docs].map(([k, v]) => [k, copy(v)])), paid = [];
      const r = await fn({ get: async p => copy(temp.get(p)), set: (p, d) => temp.set(p, copy(d)), reward: (...a) => paid.push(a) });
      this.docs = temp;
      // cu.reward_grant is idempotent per ref: a second grant with the same ref is ignored.
      for (const a of paid) if (!this.rewards.some(x => x[4] === a[4])) this.rewards.push(a);
      return r;
    };
    const r = this.tail.then(run);
    this.tail = r.catch(() => {});
    return r;
  }
  entries(id) { return [...this.docs.entries()].filter(([k]) => k.startsWith('champEntries/' + id + '/')).map(([k, v]) => ({ uid: k.split('/')[2], ...copy(v) })); }
  async champTop(id, div, n, min) {
    return this.entries(id).filter(e => e.division === div && !e.dq && e.counted >= min)
      .sort((a, b) => b.points - a.points || b.wins - a.wins || a.reached - b.reached || (a.uid < b.uid ? -1 : 1)).slice(0, n);
  }
  async champRank(id, div, e) {
    return 1 + this.entries(id).filter(x => x.division === div && !x.dq && (x.points > e.points || (x.points === e.points && (x.wins > e.wins || (x.wins === e.wins && x.reached < e.reached))))).length;
  }
  async champCounts(id) { const o = {}; for (const e of this.entries(id)) o[e.division] = (o[e.division] || 0) + 1; return o; }
  async champMine(u, month) { return [...this.docs.entries()].filter(([k]) => k.startsWith('champEntries/' + month + '_') && k.endsWith('/' + u)).map(([, v]) => copy(v)); }
  async champMonth(months, all) { return [...this.docs.entries()].filter(([k, v]) => k.startsWith('champs/') && months.includes(v.month) && (all || ['qualifying', 'closed', 'finals'].includes(v.status))).map(([, v]) => copy(v)); }
  async champHistory(game, month, n) { return [...this.docs.values()].filter(v => v.game === game && v.month && ['finished', 'cancelled'].includes(v.status)).map(copy).sort((a, b) => (a.month < b.month ? 1 : -1)).slice(0, n); }
  async champDisputeList(status, n) { return [...this.docs.entries()].filter(([k, v]) => k.startsWith('champDisputes/') && (status === 'open' ? v.status === 'open' : v.status !== 'open')).map(([, v]) => copy(v)).slice(0, n); }
  // Every audit row (the PostgreSQL run answers this from cu.champ_log).
  async logRows() { return [...this.docs.entries()].filter(([k]) => k.startsWith('champLog/')).map(([, v]) => copy(v)); }
  async champLogList(ids, n) { return [...this.docs.entries()].filter(([k, v]) => k.startsWith('champLog/') && ids.includes(v.champ)).map(([, v]) => copy(v)).slice(-n); }
}

const GAME = 'classic';
const ID = '2026-12_' + GAME;
function setup(start = Date.UTC(2026, 11, 2, 12)) {
  const st = new Store();
  let now = start;
  const opts = {};
  const t = {
    st, opts,
    get now() { return now; },
    at(ms) { now = ms; },
    wait(ms) { now += ms; },
    run: (u, op, d = {}) => arena(st, u, op, d, now += 1000, opts),
    champ: (u, op, d = {}) => C.dispatch(st, u, op, { game: GAME, ...d }, now += 1000, opts),
    home: u => C.home(st, u, GAME, now, opts),
    doc: () => st.read(C.P.champ(ID)),
    entry: u => st.read(C.P.entry(ID, u)),
    async player(u, points = 1000, played = 10, prev = null) {
      await arena(st, u, 'init', {}, now, opts);
      const p = await st.read(path.p(u));
      p.lifetime.played = played;
      st.docs.set(path.p(u), p);
      const ss = S.season(now), s = await st.read(path.s(ss, u));
      st.docs.set(path.s(ss, u), { ...s, points });
      if (prev !== null) st.docs.set(path.s(S.previousSeason(now), u), { ...s, season: S.previousSeason(now), points: prev, ranked: 4 });
    },
  };
  return t;
}
// Queue two players for a qualifier and return the match id they got.
async function pairUp(t, a, b) {
  const x = await t.run(a, 'queue', { mode: 'champ', game: GAME });
  assert.ok(x.waiting, JSON.stringify(x));
  const y = await t.run(b, 'queue', { mode: 'champ', game: GAME });
  assert.ok(y.matched, 'expected a match: ' + JSON.stringify(y));
  const p = await t.st.read(path.p(a)), q = await t.st.read(path.p(b));
  assert.ok(p.active && p.active === q.active);
  return p.active;
}
// End match `id` with `winner` (uid) or a draw (null) the way the server does.
async function endAs(t, id, winner, reason = 'Round complete') {
  await t.st.transaction(async tx => {
    const m = await tx.get(path.m(id)), state = JSON.parse(m.state);
    state.phase = 'end'; state.actor = -1; state.winners = winner ? [m.players.indexOf(winner)] : []; state.reason = reason; state.rev++;
    await S.finalize(tx, m, state, t.now);
  });
}
async function qualifier(t, a, b, winner) {
  const id = await pairUp(t, a, b);
  if (winner === b) await t.run(a, 'forfeit', { id }).catch(() => {});
  await endAs(t, id, winner);
  return id;
}

test('schedule: last Saturday of the month, check-in hour, divisions from the Arena rating', () => {
  const s = C.schedule('2026-12');
  assert.equal(new Date(s.qualEnd).toISOString(), '2026-12-26T00:00:00.000Z');
  assert.equal(new Date(s.checkin).toISOString(), '2026-12-26T14:00:00.000Z');
  assert.equal(new Date(s.finalsStart).toISOString(), '2026-12-26T15:00:00.000Z');
  assert.equal(new Date(C.schedule('2027-01').finalsStart).toISOString(), '2027-01-30T15:00:00.000Z');
  assert.equal(new Date(C.schedule('2027-07').qualEnd).getUTCDay(), 6);
  assert.deepEqual([1000, 1099, 1100, 1249, 1250, 1399, 1400, 1800].map(C.divisionFor), ['bronze', 'bronze', 'silver', 'silver', 'gold', 'gold', 'champion', 'champion']);
  assert.deepEqual(C.seedOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);
  assert.deepEqual(C.seedOrder(4), [1, 4, 2, 3]);
  assert.deepEqual([0, 1, 2, 3].map(r => C.placeFor(r, 4)), [9, 5, 3, 2]);
});

test('entering: Arena experience required, division fixed at entry (best of this and last season), idempotent', async () => {
  const t = setup();
  await assert.rejects(t.champ('ghost', 'enter'), /Open Arena first/);
  await t.player('rookie', 1000, 2);
  await assert.rejects(t.champ('rookie', 'enter'), /at least 5 Arena matches/);
  await t.player('vet', 1000, 40, 1460);
  await t.player('mid', 1180, 12);
  assert.equal((await t.champ('vet', 'enter')).division, 'champion');
  assert.equal((await t.champ('mid', 'enter')).division, 'silver');
  // Entering twice is harmless; quick repeats are rate limited.
  t.wait(2000);
  assert.equal((await t.champ('mid', 'enter')).already, true);
  await assert.rejects(C.dispatch(t.st, 'mid', 'enter', { game: GAME }, t.now + 100, t.opts), /wait a moment/);
  const h = await t.home('mid');
  assert.equal(h.me.division, 'silver');
  assert.equal(h.champ.divisions.silver.entrants, 1);
  assert.equal(h.champ.phase, 'qualifying');
  assert.equal(JSON.stringify(h).includes('"mid"'), false, 'no account ids in the answer');
  // Rising in rank later does not move the player to another division.
  const sc = await t.st.read(path.s('2026-12', 'mid'));
  t.st.docs.set(path.s('2026-12', 'mid'), { ...sc, points: 1500 });
  assert.equal((await t.entry('mid')).division, 'silver');
  // Entries close 20 minutes before qualification ends.
  await t.player('late', 1000, 10);
  t.at(C.schedule('2026-12').qualEnd - 10 * 60000);
  await assert.rejects(t.champ('late', 'enter'), /closed/);
});

test('qualifiers: same division only, 3/1/0 points, daily cap, pair limits, abandon penalty', async () => {
  const t = setup();
  for (const u of ['a', 'b', 'c', 'd']) { await t.player(u); await t.champ(u, 'enter'); }
  await t.player('g', 1300); await t.champ('g', 'enter');
  await assert.rejects(t.run('x', 'queue', { mode: 'champ', game: GAME }), /Enter this month/);
  // A gold player never meets a bronze player.
  await t.run('g', 'queue', { mode: 'champ', game: GAME });
  const id1 = await pairUp(t, 'a', 'b');
  assert.equal((await t.st.read(path.p('g'))).active, null);
  await t.run('g', 'cancel');
  const m1 = await t.st.read(path.m(id1));
  assert.equal(m1.mode, 'champ'); assert.equal(m1.stage, 'qualifier'); assert.equal(m1.champ.q, true);
  await endAs(t, id1, 'a');
  let ea = await t.entry('a'), eb = await t.entry('b');
  assert.deepEqual([ea.points, ea.wins, ea.counted, eb.points, eb.losses], [3, 1, 1, 0, 1]);
  assert.deepEqual((await t.st.read(path.m(id1))).result.champ.points, [3, 0]);
  // A draw is 1 point each; it is the second (last counted) match of this pair today.
  await endAs(t, await pairUp(t, 'a', 'b'), null);
  ea = await t.entry('a'); eb = await t.entry('b');
  assert.deepEqual([ea.points, eb.points, ea.draws], [4, 1, 1]);
  // The pair is at today's limit: they are not matched again, a third player is.
  await t.run('a', 'queue', { mode: 'champ', game: GAME });
  const z = await t.run('b', 'queue', { mode: 'champ', game: GAME });
  assert.ok(z.waiting, 'the same pair is not matched a third time today');
  await t.run('c', 'queue', { mode: 'champ', game: GAME });
  const pa = await t.st.read(path.p('a')), pc = await t.st.read(path.p('c'));
  assert.ok(pa.active && pa.active === pc.active);
  // Abandoning: the forfeiting player loses a point (never below 0) and an abandon is recorded.
  await t.run('a', 'forfeit', { id: pa.active });
  ea = await t.entry('a');
  assert.deepEqual([ea.points, ea.abandons, ea.counted], [3, 1, 3]);
  assert.equal((await t.entry('c')).points, 3);
  await t.run('b', 'cancel');
  // Next day the pair counts again; over the month at most 5 times.
  t.wait(86400000);
  await endAs(t, await pairUp(t, 'a', 'b'), 'a');
  await endAs(t, await pairUp(t, 'a', 'b'), 'a');
  t.wait(86400000);
  await endAs(t, await pairUp(t, 'a', 'b'), 'a');
  t.wait(86400000);
  await t.run('a', 'queue', { mode: 'champ', game: GAME });
  assert.ok((await t.run('b', 'queue', { mode: 'champ', game: GAME })).waiting, 'month pair limit (5) reached');
  ea = await t.entry('a');
  assert.equal(ea.counted, 6);
  const logs = (await t.st.logRows()).filter(v => v.kind === 'qualifier');
  assert.ok(logs.length >= 6 && logs.every(v => v.players && v.match && v.at), 'audit row per qualifier');
});

test('qualifiers: 8 counted a day, 3 abandons close the queue for the day, abandons cost points', async () => {
  const t = setup();
  const pool = ['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'];
  for (const u of pool) { await t.player(u); await t.champ(u, 'enter'); }
  for (let i = 1; i <= 8; i++) await endAs(t, await pairUp(t, 'p0', pool[i]), 'p0');
  const e = await t.entry('p0');
  assert.deepEqual([e.counted, e.points, e.day.n], [8, 24, 8]);
  await assert.rejects(t.run('p0', 'queue', { mode: 'champ', game: GAME }), /all 8 counted qualifiers today/);
  t.wait(86400000);
  assert.ok((await t.run('p0', 'queue', { mode: 'champ', game: GAME })).waiting);
  await t.run('p0', 'cancel');
  // Abandons: three forfeits in a day lock the qualifier queue until tomorrow.
  for (let i = 2; i <= 4; i++) { const id = await pairUp(t, 'p1', pool[i]); await t.run('p1', 'forfeit', { id }); }
  const e1 = await t.entry('p1');
  assert.equal(e1.day.ab, 3);
  await assert.rejects(t.run('p1', 'queue', { mode: 'champ', game: GAME }), /abandoned/);
});

// Enter `n` players and give them distinct points so the seeding is known: s1 best.
async function qualifiedField(t, n, div = 'bronze') {
  const names = Array.from({ length: n }, (_, i) => 's' + (i + 1));
  for (const u of names) { await t.player(u, div === 'gold' ? 1300 : 1000); await t.champ(u, 'enter'); }
  for (const [i, u] of names.entries()) {
    const e = await t.entry(u);
    t.st.docs.set(C.P.entry(ID, u), { ...e, points: 100 - i, counted: 5, wins: 5 });
  }
  return names;
}
async function toFinals(t, checkIn) {
  const s = C.schedule('2026-12');
  t.at(s.qualEnd + 2 * 60000);
  await t.home('s1');
  const c = await t.doc();
  assert.equal(c.status, 'closed');
  t.at(s.checkin + 60000);
  for (const u of checkIn) await t.champ(u, 'checkin');
  t.at(s.finalsStart + 1000);
  await t.home('s1');
  return t.doc();
}

test('close, check-in, seeding with byes, bracket advancement, places, rewards paid once, trophies', async () => {
  const t = setup();
  const names = await qualifiedField(t, 6);
  await t.player('lazy'); await t.champ('lazy', 'enter');
  const lz = await t.entry('lazy');
  t.st.docs.set(C.P.entry(ID, 'lazy'), { ...lz, points: 200, counted: 2 }); // not enough counted matches
  const s = C.schedule('2026-12');
  // Check-in is refused before its hour.
  t.at(s.qualEnd + 2 * 60000);
  await assert.rejects(t.champ('s1', 'checkin'), /one hour before/);
  let c = await t.doc();
  assert.deepEqual(c.divs.bronze.qualified, names, 'top players with enough counted matches, in order');
  assert.equal((await t.entry('lazy')).qualified, false);
  t.at(s.checkin + 1000);
  await assert.rejects(t.champ('lazy', 'checkin'), /Only qualified/);
  // s6 does not check in; 5 players remain: bracket of 8, seeds 1–3 get byes.
  for (const u of names.slice(0, 5)) await t.champ(u, 'checkin');
  assert.ok((await t.st.read(path.p('s1'))).champ, 'checked-in finalists are marked busy');
  // From 10 minutes before the finals, checked-in players cannot start other matches.
  t.at(s.finalsStart - 5 * 60000);
  await assert.rejects(t.run('s1', 'queue', { game: GAME, mode: 'ranked' }), /championship finals are on/);
  assert.ok((await t.run('s6', 'queue', { game: GAME, mode: 'ranked' })).waiting, 'players who did not check in are free');
  await t.run('s6', 'cancel');
  t.at(s.finalsStart + 1000);
  const h = await t.home('s2');
  c = await t.doc();
  assert.equal(c.status, 'finals');
  const b = c.divs.bronze;
  assert.equal(b.rounds.length, 3);
  assert.deepEqual(b.rounds[0].map(x => [x.a, x.b, x.by]), [['s1', null, 'bye'], ['s4', 's5', null], ['s2', null, 'bye'], ['s3', null, 'bye']]);
  assert.ok(b.rounds[0][1].match, '4 v 5 is played');
  assert.ok(b.rounds[1][1].match, '2 v 3 starts at once (both had byes)');
  assert.equal(b.rounds[1][0].match, null, 'seed 1 waits for 4/5');
  assert.equal(h.champ.divisions.bronze.rounds[1][1].mine, true);
  const m45 = await t.st.read(path.m(b.rounds[0][1].match));
  assert.equal(m45.mode, 'champ'); assert.equal(m45.stage, 'quarter'); assert.equal(m45.deadline, t.now + C.SHOW);
  // Play it out: s5 beats s4, s1 beats s5, s3 beats s2, final s1 beats s3.
  await endAs(t, b.rounds[0][1].match, 's5');
  c = await t.doc();
  assert.equal(c.divs.bronze.places.s4, 5);
  assert.equal((await t.st.read(path.p('s4'))).champ, null, 'the loser is free again');
  assert.ok(c.divs.bronze.rounds[1][0].match);
  await endAs(t, c.divs.bronze.rounds[1][0].match, 's1');
  await endAs(t, c.divs.bronze.rounds[1][1].match, 's3');
  c = await t.doc();
  const fin = await t.st.read(path.m(c.divs.bronze.rounds[2][0].match));
  assert.equal(fin.stage, 'final');
  await endAs(t, fin.id, 's1');
  c = await t.doc();
  assert.equal(c.status, 'finished');
  assert.equal(c.divs.bronze.champion, 's1');
  assert.deepEqual(c.divs.bronze.places, { s4: 5, s5: 3, s2: 3, s3: 2, s1: 1 });
  const paid = t.st.rewards.filter(r => r[4].startsWith('champ:' + ID));
  assert.equal(paid.length, 5);
  const r1 = paid.find(r => r[0] === 's1');
  assert.deepEqual(r1.slice(1, 4), [600, ['title:champ-bronze', 'title:champ-finalist', 'title:champ-semifinalist', 'title:champ-contender'], 'Bronze championship']);
  assert.deepEqual(paid.find(r => r[0] === 's4')[2], ['title:champ-contender']);
  const cab = await C.cabinet(t.st, tagFor('s1'));
  assert.deepEqual(cab.trophies.map(x => [x.place, x.division, x.game]), [[1, 'bronze', GAME]]);
  assert.equal(cab.titles, 1); assert.equal(cab.finals, 1); assert.equal(cab.entered, 1);
  assert.equal((await C.cabinet(t.st, tagFor('s4'))).trophies.length, 0, 'no trophy for 5th place');
  assert.equal((await C.cabinet(t.st, tagFor('s2'))).trophies[0].place, 3);
  // Settling again or replaying a result pays nothing more.
  await t.home('s1'); await C.tick(t.st, t.now + 120000, t.opts);
  await endAs(t, fin.id, 's3').catch(() => {});
  assert.equal(t.st.rewards.filter(r => r[4].startsWith('champ:' + ID)).length, 5);
  assert.equal((await C.cabinet(t.st, tagFor('s1'))).trophies.length, 1);
  assert.equal((await t.entry('s1')).place, 1);
  // History shows the finished championship with its podium; standings stay readable.
  const hist = await C.history(t.st, 's9', GAME, t.now);
  assert.equal(hist.rows[0].id, ID);
  assert.deepEqual(hist.rows[0].divisions.bronze.podium.map(x => [x.name, x.place]), [[(await t.entry('s1')).name, 1], [(await t.entry('s3')).name, 2]]);
  const st = await C.standings(t.st, 's2', ID, 'bronze', t.now);
  assert.equal(st.rows[0].tag, tagFor('lazy'));
  assert.equal(st.rows.find(r => r.tag === tagFor('s1')).qualified, true);
  assert.equal(st.rows.find(r => r.tag === tagFor('lazy')).qualified, false);
});

test('finals: no-show loses after the first-move deadline, draws are replayed, the ticker settles timeouts', async () => {
  const t = setup();
  await qualifiedField(t, 2);
  let c = await toFinals(t, ['s1', 's2']);
  const first = c.divs.bronze.rounds[0][0].match;
  assert.ok(first);
  // A draw is replayed by the same pair.
  await endAs(t, first, null);
  c = await t.doc();
  const second = c.divs.bronze.rounds[0][0].match;
  assert.notEqual(second, first);
  assert.equal(c.divs.bronze.rounds[0][0].winner, null);
  // Nobody moves: after SHOW + 30 s the ticker times the player to move out.
  const m = await t.st.read(path.m(second)), mover = m.players[JSON.parse(m.state).actor];
  await C.tick(t.st, t.now + 90000, t.opts);
  assert.equal((await t.st.read(path.m(second))).finished, false, 'the first-move deadline is still running');
  assert.equal(await C.tick(t.st, t.now + C.SHOW + 120000, t.opts), 1);
  c = await t.doc();
  assert.equal(c.status, 'finished');
  assert.equal(c.divs.bronze.places[mover], 2);
  assert.equal(c.divs.bronze.rounds[0][0].by, 'timeout');
  assert.equal(t.st.rewards.length, 2);
});

test('fewer than two checked-in players: no final; nobody checked in: finished without rewards', async () => {
  const t = setup();
  await qualifiedField(t, 3);
  const c = await toFinals(t, ['s2']);
  assert.equal(c.status, 'finished');
  assert.equal(c.divs.bronze.status, 'none');
  assert.equal(t.st.rewards.length, 0);
  assert.equal((await t.st.read(path.p('s2'))).champ, null);
});

test('spectators: delayed public snapshots only, never the own match, no spectator chat during the match', async () => {
  const t = setup();
  await qualifiedField(t, 2);
  const c = await toFinals(t, ['s1', 's2']);
  const id = c.divs.bronze.rounds[0][0].match;
  await assert.rejects(S.spectate(t.st, 's1', id, t.now), /playing in/);
  // Play a few moves, then watch: the spectator sees the table as it was at least 20 s ago.
  const startRev = JSON.parse((await t.st.read(path.m(id))).state).rev;
  for (let i = 0; i < 6; i++) {
    const m = await t.st.read(path.m(id));
    if (m.finished) break;
    const state = JSON.parse(m.state), u = m.players[state.actor];
    const v = JSON.parse((await t.st.read(path.v(u, id))).view);
    const action = require('./party-engine.js').botAction(state, state.actor) || v.legal[0];
    await t.run(u, 'move', { id, rev: state.rev, action });
    t.wait(5000);
  }
  const m = await t.st.read(path.m(id)), live = JSON.parse(m.state);
  assert.ok(Array.isArray(m.spec) && m.spec.length >= 2 && m.spec.length <= 5);
  const w = await S.spectate(t.st, 'viewer', id, t.now);
  const seen = JSON.parse(w.view);
  assert.equal(w.champ, true); assert.equal(w.delay, 20);
  assert.ok(seen.rev < live.rev && seen.rev >= startRev, 'the spectator is behind the live table');
  assert.ok(w.updated <= t.now - C.SPECTATE_DELAY || seen.rev === startRev);
  for (const k of ['hand', 'legal', 'h', 'deck']) assert.equal(seen[k], undefined, 'no hidden cards: ' + k);
  assert.equal(JSON.stringify(w).includes('"s1"'), false);
  const row = (await S.liveList(t.st, 'viewer', t.now)).live.find(x => x.id === id);
  assert.ok(row && row.updated <= w.updated + 1);
  assert.equal(await S.chatAllowed(t.st, 'viewer', id), false);
  assert.equal(await S.chatAllowed(t.st, 's1', id), true);
  await endAs(t, id, 's1');
  assert.equal(await S.chatAllowed(t.st, 'viewer', id), true, 'chat opens after the match');
  const done = await S.spectate(t.st, 'viewer', id, t.now);
  assert.equal(done.finished, true);
});

test('admin: pause freezes timeouts and shifts the schedule, disqualify, award, replay, cancel, disputes', async () => {
  const t = setup();
  await qualifiedField(t, 4);
  // Pause during qualification: no searches, no entries; resume moves the close by the pause length.
  await C.admin(t.st, 'admin@x', 'pause', { id: ID, reason: 'server check' }, t.now, t.opts);
  await assert.rejects(t.run('s1', 'queue', { mode: 'champ', game: GAME }), /paused/);
  await t.player('newbie'); await assert.rejects(t.champ('newbie', 'enter'), /paused/);
  const before = await t.doc();
  t.wait(3600000);
  await C.admin(t.st, 'admin@x', 'resume', { id: ID }, t.now, t.opts);
  assert.equal((await t.doc()).qualEnd, before.qualEnd + (t.now - before.paused.at));
  assert.equal((await t.doc()).finalsStart, before.finalsStart + (t.now - before.paused.at));
  const s = { ...(await t.doc()) };
  t.at(s.qualEnd + 2 * 60000); await t.home('s1');
  t.at(s.checkin + 1000);
  for (const u of ['s1', 's2', 's3', 's4']) await t.champ(u, 'checkin');
  t.at(s.finalsStart + 1000); await t.home('s1');
  let c = await t.doc();
  const [q1, q2] = c.divs.bronze.rounds[0];
  // A report about a running final, once per player and match.
  assert.deepEqual([q1.a, q1.b, q2.a, q2.b], ['s1', 's4', 's2', 's3']);
  await assert.rejects(C.dispatch(t.st, 's3', 'report', { match: q2.match, reason: 'cheating', note: 'see www.cheat.com' }, t.now, t.opts), /Links/);
  await C.dispatch(t.st, 's3', 'report', { match: q2.match, reason: 'cheating', note: 'played too fast' }, t.now, t.opts);
  await assert.rejects(C.dispatch(t.st, 's3', 'report', { match: q2.match, reason: 'other' }, t.now + 70000, t.opts), /already reported/);
  await assert.rejects(C.dispatch(t.st, 's1', 'report', { match: q2.match, reason: 'other' }, t.now, t.opts), /own championship/);
  let av = await C.adminView(t.st, '2026-12', t.now);
  assert.equal(av.disputes.length, 1); assert.equal(av.disputes[0].by, undefined); assert.equal(av.disputes[0].byTag, tagFor('s3'));
  assert.equal(av.champs[0].refs.length, 2);
  // Pause during the finals: the turn timer cannot run out.
  await C.admin(t.st, 'admin@x', 'pause', { id: ID }, t.now, t.opts);
  assert.ok((await t.st.read(path.m(q1.match))).deadline > t.now + 3600000);
  assert.equal(await C.tick(t.st, t.now + 2 * C.SHOW, t.opts), 0);
  t.wait(60000);
  await C.admin(t.st, 'admin@x', 'resume', { id: ID }, t.now, t.opts);
  assert.equal((await t.st.read(path.m(q1.match))).deadline, t.now + C.SHOW);
  // Referee decisions: replay q2 (same pair, new match), award q1 to s4's opponent... s1 vs s4 and s2 vs s3.
  await C.admin(t.st, 'admin@x', 'replay', { id: ID, division: 'bronze', match: q2.match }, t.now, t.opts);
  c = await t.doc();
  assert.notEqual(c.divs.bronze.rounds[0][1].match, q2.match);
  assert.equal((await t.st.read(path.m(q2.match))).result.reason, 'Replay ordered by the referee');
  await C.admin(t.st, 'admin@x', 'award', { id: ID, division: 'bronze', match: q1.match, winner: 'b' }, t.now, t.opts);
  c = await t.doc();
  assert.equal(c.divs.bronze.rounds[0][0].winner, q1.b);
  assert.equal(c.divs.bronze.rounds[0][0].by, 'referee');
  // Disqualify a player in a running match: the opponent goes through.
  const r2 = c.divs.bronze.rounds[0][1];
  await C.admin(t.st, 'admin@x', 'dq', { id: ID, tag: tagFor(r2.a), reason: 'cheating' }, t.now, t.opts);
  c = await t.doc();
  assert.equal(c.divs.bronze.rounds[0][1].winner, r2.b);
  assert.ok((await t.entry(r2.a)).dq);
  await assert.rejects(C.admin(t.st, 'admin@x', 'award', { id: ID, division: 'bronze', match: q1.match, winner: 'a' }, t.now, t.opts), /already decided/);
  // Close the report.
  av = await C.adminView(t.st, '2026-12', t.now);
  await C.admin(t.st, 'admin@x', 'dispute', { id: av.disputes[0].id, action: 'resolved', reason: 'player disqualified' }, t.now, t.opts);
  assert.equal((await C.adminView(t.st, '2026-12', t.now)).disputes.length, 0);
  // Cancel: the running final ends without a result, nobody is paid, finalists are free.
  const fin = c.divs.bronze.rounds[1][0];
  assert.ok(fin.match);
  await C.admin(t.st, 'admin@x', 'cancel', { id: ID, reason: 'test' }, t.now, t.opts);
  c = await t.doc();
  assert.equal(c.status, 'cancelled');
  assert.ok((await t.st.read(path.m(fin.match))).finished);
  assert.equal(t.st.rewards.length, 0);
  assert.equal((await t.st.read(path.p(fin.a))).champ, null);
  assert.equal((await t.st.read(path.p(fin.a))).active, null);
  await assert.rejects(C.admin(t.st, 'admin@x', 'pause', { id: ID }, t.now, t.opts), /over/);
  const logs = (await t.st.logRows()).filter(v => v.kind && ['pause', 'resume', 'replay', 'award', 'dq', 'cancel', 'dispute'].includes(v.kind) && v.by === 'admin@x');
  assert.ok(logs.length >= 7, 'every referee action is logged');
});

test('month rollover: a new championship each month, last month finishes on its own schedule', async () => {
  const t = setup(Date.UTC(2026, 11, 20, 12));
  await qualifiedField(t, 2);
  const s = C.schedule('2026-12');
  t.at(s.qualEnd + 2 * 60000); await t.home('s1');
  t.at(s.checkin + 1000); await t.champ('s1', 'checkin'); await t.champ('s2', 'checkin');
  // January begins; the ticker still starts December's finals that are due... (finals are on Dec 26, so jump there).
  t.at(s.finalsStart + 1000);
  assert.equal(await C.tick(t.st, t.now, t.opts), 1);
  assert.equal((await t.doc()).status, 'finals');
  t.at(Date.UTC(2027, 0, 2, 12));
  const h = await C.home(t.st, 's1', GAME, t.now, t.opts);
  assert.equal(h.month, '2027-01');
  assert.equal(h.me, null, 'a fresh month needs a new entry');
  assert.equal(h.exists, false);
  await t.champ('s1', 'enter');
  assert.ok(await t.st.read(C.P.entry('2027-01_' + GAME, 's1')));
  assert.equal((await t.entry('s1')).division, 'bronze');
  // December's final keeps running and can still finish in January.
  const dec = await t.doc();
  await endAs(t, dec.divs.bronze.rounds[0][0].match, 's2');
  assert.equal((await t.doc()).status, 'finished');
  assert.equal(t.st.rewards.length, 2);
  const hist = await C.history(t.st, 's1', GAME, t.now);
  assert.deepEqual(hist.rows.map(r => r.id), [ID]);
});

test('testing mode: steps move a championship to check-in and finals at once', async () => {
  const t = setup();
  t.opts.testing = true;
  await t.player('n1', 1000, 0); await t.player('n2', 1000, 0);
  await t.champ('n1', 'enter'); await t.champ('n2', 'enter');
  await endAs(t, await pairUp(t, 'n1', 'n2'), 'n1');
  await assert.rejects(C.dispatch(t.st, 'n1', 'test', { game: GAME, step: 'close' }, t.now, {}), /Not available/);
  await t.champ('n1', 'test', { step: 'close' });
  let c = await t.doc();
  assert.equal(c.status, 'closed');
  assert.equal(C.phase(c, t.now), 'checkin');
  await t.champ('n1', 'checkin'); await t.champ('n2', 'checkin');
  await t.champ('n1', 'test', { step: 'finals' });
  c = await t.doc();
  assert.equal(c.status, 'finals');
  assert.ok(c.divs.bronze.rounds[0][0].match);
});

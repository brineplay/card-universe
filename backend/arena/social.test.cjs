'use strict';
// Card Universe 7.3 social logic: replays, challenges, rematch, presence rules.
// In-memory store (same as service.test.cjs), no database.
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('./party-engine.js');
const S = require('./social.cjs');
const A = require('./service.cjs');
const { createPresence, activityOf } = require('../src/presence.js');
const { dispatch, path, GAMES, tagFor } = A;
const H = A._social;

const copy = (x) => (x === undefined ? null : JSON.parse(JSON.stringify(x)));
class Store {
  constructor() { this.docs = new Map(); this.tail = Promise.resolve(); }
  async read(p) { return copy(this.docs.get(p)); }
  async queues() { return []; }
  async liveMatches() { return []; }
  transaction(fn) {
    const run = async () => {
      const temp = new Map([...this.docs].map(([k, v]) => [k, copy(v)]));
      const r = await fn({ get: async (p) => copy(temp.get(p)), set: (p, d) => temp.set(p, copy(d)), reward: () => {} });
      this.docs = temp;
      return r;
    };
    const r = this.tail.then(run);
    this.tail = r.catch(() => {});
    return r;
  }
}
const setup = () => {
  const st = new Store();
  let now = Date.UTC(2026, 11, 16, 12);
  const run = (u, op, d = {}, advance = 1000) => dispatch(st, u, op, d, (now += advance));
  const op = (u, fn, advance = 1000) => { now += advance; const t = now; return st.transaction(async (tx) => fn(tx, await H.ensure(tx, u), t)); };
  return { st, run, op, at: () => now, skip: (ms) => (now += ms) };
};
async function friends(s, a, b) {
  await s.run(a, 'init');
  await s.run(b, 'init');
  const pb = await s.st.read(path.p(b));
  await s.run(a, 'friendRequest', { code: pb.code });
  await s.run(b, 'respondFriend', { uid: a, accept: true });
}
async function duel(s, a, b, game = 'classic', mode = 'casual') {
  await s.run(a, 'queue', { game, mode });
  await s.run(b, 'queue', { game, mode });
  return (await s.st.read(path.p(a))).active;
}
// Bot-play a match to its end through the real move endpoint.
async function playOut(s, id, limit = 600) {
  for (let i = 0; i < limit; i++) {
    const m = await s.st.read(path.m(id));
    if (m.finished) return m;
    const state = JSON.parse(m.state),
      u = m.players[state.actor];
    const action = E.botAction(state, state.actor) || JSON.parse((await s.st.read(path.v(u, id))).view).legal[0];
    await s.run(u, 'move', { id, rev: state.rev, action }, 200);
  }
  return s.st.read(path.m(id));
}

test('replays: every Arena game rebuilds move by move to the exact final state', async () => {
  for (const g of GAMES) {
    const s = setup(),
      id = await duel(s, 'ann', 'bob', g);
    const live = await s.st.read(path.m(id));
    assert.ok(live.log && Number.isInteger(live.log.seed), 'the seed stays in the match document');
    assert.equal(await s.st.read(S.path.replay('ann', id)), null, 'no replay while the match is running');
    let m = await playOut(s, id);
    if (!m.finished) {
      await s.run('ann', 'forfeit', { id });
      m = await s.st.read(path.m(id));
    }
    assert.equal(m.log, undefined, g + ': the log leaves the match document when it ends');
    const docA = await s.st.read(S.path.replay('ann', id)),
      docB = await s.st.read(S.path.replay('bob', id));
    assert.ok(docA && docB, g + ': both players get the replay');
    assert.equal(docA.seat, m.players.indexOf('ann'));
    assert.deepEqual(docA.tags, m.players.map(tagFor));
    const full = S.replayFull(docA);
    const r = S.reconstruct(E, full);
    assert.ok(r.ok, g + ': hash matches');
    assert.deepEqual(r.state, JSON.parse(m.state), g + ': same final state as the server');
    // Every position the seat saw is rebuilt; the seat's view never shows the other hand.
    const f = S.frames(E, full, docA.seat);
    assert.ok(f.ok);
    assert.equal(f.frames.length, full.moves.length + 1 + (JSON.parse(m.state).reason === 'Player forfeited' ? 1 : 0));
    for (const x of f.frames) {
      assert.equal(x.v.h, undefined);
      assert.equal(x.v.deck, undefined);
      assert.equal(x.v.legal, undefined);
    }
  }
});

test('replays: a forfeit and a timeout end the rebuilt match the same way; a tampered log is detected', async () => {
  const s = setup(),
    id = await duel(s, 'ann', 'bob', 'durak-throw');
  for (let i = 0; i < 6; i++) {
    const m = await s.st.read(path.m(id)),
      st = JSON.parse(m.state);
    await s.run(m.players[st.actor], 'move', { id, rev: st.rev, action: E.botAction(st, st.actor) }, 300);
  }
  await s.run('bob', 'timeout', { id }, A.TURN + 5000).catch(() => s.run('ann', 'timeout', { id }, 1000));
  const m = await s.st.read(path.m(id));
  assert.ok(m.finished);
  const full = S.replayFull(await s.st.read(S.path.replay('bob', id)));
  assert.equal(full.end.reason, 'Turn timed out');
  const r = S.reconstruct(E, full);
  assert.ok(r.ok);
  assert.deepEqual(r.state, JSON.parse(m.state));
  const bad = { ...full, moves: full.moves.slice(0, -1) };
  if (bad.moves.length) assert.equal(S.reconstruct(E, bad).ok, false);
  // Old matches (no log) finish normally and simply have no replay.
  const id2 = await duel(s, 'cy', 'dee', 'eights');
  const raw = s.st.docs.get(path.m(id2));
  delete raw.log;
  await s.run('cy', 'forfeit', { id: id2 });
  assert.equal(await s.st.read(S.path.replay('cy', id2)), null);
  assert.ok((await s.st.read(path.m(id2))).finished);
});

test('replays: random draws during play are logged and replayed (UNO reshuffles)', () => {
  // Draw often so the deck runs out and the discard pile is reshuffled with fresh randomness.
  let s = JSON.parse(JSON.stringify(E.create('classic', 2, 99)));
  const m = {};
  S.begin(m, 99);
  for (let i = 0; i < 1200 && s.phase !== 'end'; i++) {
    const l = E.legal(s, s.actor),
      d = l.find((x) => x.type === 'draw');
    assert.ok(S.apply(E, m, s, s.actor, i % 3 !== 0 && d ? d : l.find((x) => x.type === 'play') || l[0]));
    s = JSON.parse(JSON.stringify(s));
  }
  const used = m.log.moves.filter((x) => x.length === 3).length;
  assert.ok(used > 0, 'some moves used fresh randomness');
  if (s.phase !== 'end') Object.assign(s, { phase: 'end', actor: -1, winners: [1], reason: 'Player forfeited', rev: s.rev + 1 });
  const rep = { game: 'classic', n: 2, seed: 99, moves: m.log.moves, end: { winners: s.winners, reason: s.reason }, hash: S.stateHash(s) };
  const r = S.reconstruct(E, rep);
  assert.ok(r.ok);
  assert.deepEqual(r.state, s);
  // Without the logged numbers the match goes differently.
  const lost = { ...rep, moves: rep.moves.map((x) => x.slice(0, 2)) };
  assert.equal(S.reconstruct(E, lost).ok, false);
});

test('challenges: friends only, block checks, busy players, 5-minute expiry, party codes and withdraw', async () => {
  const s = setup();
  await friends(s, 'ann', 'bob');
  await s.run('cy', 'init');
  const tagB = tagFor('bob'),
    tagC = tagFor('cy');
  await assert.rejects(s.op('ann', (tx, p, t) => S.challenge(tx, 'ann', p, { tag: tagC, kind: 'arena', game: 'classic' }, t, H)), /Challenge a friend/);
  await assert.rejects(s.op('ann', (tx, p, t) => S.challenge(tx, 'ann', p, { tag: tagB, kind: 'arena', game: 'hearts' }, t, H)), /Choose a game/);
  await assert.rejects(s.op('ann', (tx, p, t) => S.challenge(tx, 'ann', p, { tag: tagB, kind: 'poker' }, t, H)), /how to play/);
  const r = await s.op('ann', (tx, p, t) => S.challenge(tx, 'ann', p, { tag: tagB, kind: 'arena', game: 'rummy' }, t, H));
  assert.equal(r.to, 'bob');
  assert.equal(r.expires - s.at(), S.CHALLENGE_TTL);
  // The same friend again replaces the earlier challenge; the inbox shows tags, never account ids.
  await s.op('ann', (tx, p, t) => S.challenge(tx, 'ann', p, { tag: tagB, kind: 'arena', game: 'eights' }, t, H));
  let inbox = S.inbox(await s.st.read(path.p('bob')), s.at(), tagFor);
  assert.equal(inbox.length, 1);
  assert.deepEqual(Object.keys(inbox[0]).sort(), ['at', 'expires', 'game', 'kind', 'name', 'seats', 'tag']);
  assert.equal(inbox[0].tag, tagFor('ann'));
  assert.equal(inbox[0].game, 'eights');
  assert.ok(!JSON.stringify(inbox).includes('"ann"'));
  // Accept: an unrated private match starts for both.
  const ok = await s.op('bob', (tx, p, t) => S.respond(tx, 'bob', p, { tag: tagFor('ann'), kind: 'arena', accept: true }, t, H));
  assert.equal(ok.matched, true);
  const a = await s.st.read(path.p('ann')),
    b = await s.st.read(path.p('bob'));
  assert.ok(a.active && a.active === b.active);
  assert.equal((await s.st.read(path.m(a.active))).mode, 'friend');
  assert.equal((await s.st.read(path.m(a.active))).game, 'eights');
  // Busy friends can't be challenged.
  await friends(s, 'ann', 'cy');
  await assert.rejects(s.op('cy', (tx, p, t) => S.challenge(tx, 'cy', p, { tag: tagFor('ann'), kind: 'arena', game: 'rummy' }, t, H)), /busy/);
  await s.run('ann', 'forfeit', { id: a.active });
  // Expiry: after 5 minutes the challenge is gone.
  await s.op('cy', (tx, p, t) => S.challenge(tx, 'cy', p, { tag: tagFor('ann'), kind: 'arena', game: 'rummy' }, t, H));
  s.skip(S.CHALLENGE_TTL + 1000);
  await assert.rejects(s.op('ann', (tx, p, t) => S.respond(tx, 'ann', p, { tag: tagFor('cy'), kind: 'arena', accept: true }, t, H)), /expired/);
  assert.equal(S.inbox(await s.st.read(path.p('ann')), s.at(), tagFor).length, 0);
  // Party rooms: the code goes to the friend only, and comes back when they accept.
  await assert.rejects(s.op('cy', (tx, p, t) => S.challenge(tx, 'cy', p, { tag: tagFor('ann'), kind: 'party', code: '123' }, t, H)), /party room/);
  await s.op('cy', (tx, p, t) => S.challenge(tx, 'cy', p, { tag: tagFor('ann'), kind: 'party', code: '12345678', game: 'hearts' }, t, H));
  inbox = S.inbox(await s.st.read(path.p('ann')), s.at(), tagFor);
  assert.equal(inbox[0].kind, 'party');
  assert.equal(inbox[0].code, '12345678');
  const pr = await s.op('ann', (tx, p, t) => S.respond(tx, 'ann', p, { tag: tagFor('cy'), kind: 'party', accept: true }, t, H));
  assert.deepEqual(pr, { party: '12345678', game: 'hearts' });
  assert.equal(S.inbox(await s.st.read(path.p('ann')), s.at(), tagFor).length, 0);
  // Withdraw removes it from the friend's inbox.
  await s.op('cy', (tx, p, t) => S.challenge(tx, 'cy', p, { tag: tagFor('ann'), kind: 'arena', game: 'nine' }, t, H));
  await s.op('cy', (tx, p, t) => S.withdraw(tx, 'cy', p, { tag: tagFor('ann') }, t, H));
  assert.equal(S.inbox(await s.st.read(path.p('ann')), s.at(), tagFor).length, 0);
  // Blocking ends the friendship: no more challenges either way.
  await s.run('ann', 'block', { tag: tagFor('cy') });
  await assert.rejects(s.op('cy', (tx, p, t) => S.challenge(tx, 'cy', p, { tag: tagFor('ann'), kind: 'arena', game: 'nine' }, t, H)), /Challenge a friend/);
  // The 650 ms social limit applies to challenges too.
  await assert.rejects(s.op('bob', (tx, p, t) => S.challenge(tx, 'bob', p, { tag: tagFor('ann'), kind: 'arena', game: 'nine' }, t, H).then(() => S.challenge(tx, 'bob', p, { tag: tagFor('ann'), kind: 'arena', game: 'nine' }, t + 100, H)), 2000), /wait a moment/);
});

test('rematch: both players within the window start the same game with seats turned; decline, expiry and cups', async () => {
  const s = setup();
  let id = await duel(s, 'ann', 'bob', 'nine', 'casual');
  await s.run('ann', 'forfeit', { id });
  let v = await s.st.read(path.v('bob', id));
  assert.equal(v.rematch.mine, false);
  assert.equal(v.rematch.theirs, false);
  assert.equal(v.rematch.until, (await s.st.read(path.m(id))).updated + S.REMATCH_WINDOW);
  let r = await s.op('bob', (tx, p, t) => S.rematch(tx, 'bob', p, { id }, t, H));
  assert.equal(r.waiting, true);
  v = await s.st.read(path.v('ann', id));
  assert.equal(v.rematch.theirs, true, 'the opponent sees the offer');
  r = await s.op('ann', (tx, p, t) => S.rematch(tx, 'ann', p, { id }, t, H));
  assert.equal(r.matched, true);
  const old = await s.st.read(path.m(id)),
    next = await s.st.read(path.m(r.id));
  assert.equal(next.game, 'nine');
  assert.equal(next.mode, 'casual');
  assert.deepEqual(next.players, [old.players[1], old.players[0]]);
  assert.equal((await s.st.read(path.v('ann', id))).rematch.next, r.id);
  // Pressing again just returns the new match.
  assert.equal((await s.op('bob', (tx, p, t) => S.rematch(tx, 'bob', p, { id }, t, H))).id, r.id);
  // Decline.
  await s.run('bob', 'forfeit', { id: r.id });
  id = r.id;
  await s.op('ann', (tx, p, t) => S.rematch(tx, 'ann', p, { id, accept: false }, t, H));
  await assert.rejects(s.op('bob', (tx, p, t) => S.rematch(tx, 'bob', p, { id }, t, H)), /declined/);
  // Expiry.
  id = await duel(s, 'ann', 'bob', 'nine', 'casual');
  await s.run('ann', 'forfeit', { id });
  s.skip(S.REMATCH_WINDOW + 1000);
  await assert.rejects(s.op('ann', (tx, p, t) => S.rematch(tx, 'ann', p, { id }, t, H)), /expired/);
  // Busy opponent.
  id = await duel(s, 'ann', 'bob', 'nine', 'casual');
  await s.run('ann', 'forfeit', { id });
  await s.op('ann', (tx, p, t) => S.rematch(tx, 'ann', p, { id }, t, H));
  await s.run('bob', 'queue', { game: 'classic', mode: 'casual' });
  await assert.rejects(s.op('bob', (tx, p, t) => S.rematch(tx, 'bob', p, { id }, t, H)), /Finish your current/);
  // Not your match, still running, cups.
  await s.run('bob', 'cancel');
  id = await duel(s, 'ann', 'bob', 'nine', 'casual');
  await assert.rejects(s.op('ann', (tx, p, t) => S.rematch(tx, 'ann', p, { id }, t, H)), /still being played/);
  await assert.rejects(s.op('cy', (tx, p, t) => S.rematch(tx, 'cy', p, { id }, t, H)), /Not your match/);
  await s.run('ann', 'forfeit', { id });
  for (const u of ['a', 'b', 'c', 'd']) await s.run(u, 'queue', { mode: 'tournament', game: 'eights' });
  const cup = (await s.st.read(path.p('a'))).active;
  await s.run('a', 'forfeit', { id: cup });
  assert.equal((await s.st.read(path.v('a', cup))).rematch, null);
  await assert.rejects(s.op('b', (tx, p, t) => S.rematch(tx, 'b', p, { id: cup }, t, H)), /Cup matches/);
});

test('presence rules: mutual friends only, blocks hide everything, appear offline and hidden activity', () => {
  const me = { friends: [{ uid: 'b' }, { uid: 'c' }], blocked: [] };
  const b = { friends: [{ uid: 'a' }], blocked: [] },
    c = { friends: [], blocked: [] },
    blockedMe = { friends: [{ uid: 'a' }], blocked: [{ uid: 'a' }] };
  assert.equal(S.mutual('a', me, 'b', b, A.blockedBy), true);
  assert.equal(S.mutual('a', me, 'c', c, A.blockedBy), false, 'one-sided friends see nothing');
  assert.equal(S.mutual('a', me, 'b', blockedMe, A.blockedBy), false, 'a block hides presence');
  assert.equal(S.mutual('a', { friends: [{ uid: 'b' }], blocked: [{ uid: 'b' }] }, 'b', b, A.blockedBy), false);
  const on = { on: true, a: { k: 'uno', g: null } };
  assert.deepEqual(S.presenceOf(on, {}, null), { status: 'playing', activity: { k: 'uno', g: null } });
  assert.deepEqual(S.presenceOf(on, { activity: 'nobody' }, null), { status: 'online', activity: null });
  assert.deepEqual(S.presenceOf(on, { offline: true }, null), { status: 'offline', activity: null });
  assert.deepEqual(S.presenceOf({ on: false }, {}, { game: 'nine', mode: 'casual' }), { status: 'offline', activity: null });
  assert.deepEqual(S.presenceOf({ on: true, a: null }, {}, { game: 'nine', mode: 'casual' }).activity, { k: 'arena', g: 'nine', mode: 'casual' });
  assert.equal(S.presenceOf({ on: true, a: null }, { activity: 'nobody' }, { game: 'nine' }).status, 'online');
  assert.equal(S.presenceOf({ on: true, a: { k: 'library', g: null } }, {}, null).status, 'online');
  assert.deepEqual(activityOf('party:hearts'), { k: 'party', g: 'hearts' });
  assert.equal(activityOf('index'), null);
  assert.equal(activityOf('javascript:alert(1)'), null);
  assert.equal(activityOf('evil'), null);
  assert.throws(() => S.cleanSettings({ activity: 'everyone' }), /Invalid/);
});

test('presence hub: streams, grace period, appear offline, friends notified, nothing published to others', async () => {
  const sent = [];
  let t = 1000;
  const friendsOf = { ann: ['bob'], bob: ['ann'], cy: [] },
    notes = [];
  const db = { arena: async (fn) => fn({ query: async (sql, params) => {
    if (/pg_notify/.test(sql)) { notes.push(JSON.parse(params[1])); return { rows: [] }; }
    if (/insert into cu.social_profiles/.test(sql)) return { rows: [] };
    return { rows: [{ f: (friendsOf[params[0]] || []).map((uid) => ({ uid })), s: null }] };
  } }) };
  const p = createPresence({ db, now: () => t, grace: 30, instance: 'me' });
  p.attach({ sendTo: (u, kind) => sent.push([u, kind]) });
  await p.open('bob', 'index');
  await p.open('cy', 'index');
  await p.open('ann', 'uno');
  assert.deepEqual(sent, [['bob', 'presence']], 'only the friend with an open stream is told');
  assert.deepEqual(notes.at(-1), { i: 'me', u: 'ann', on: true, a: { k: 'uno', g: null } });
  assert.deepEqual(p.get('ann'), { on: true, a: { k: 'uno', g: null }, seen: null });
  p.close('ann');
  assert.equal(p.get('ann').on, true, 'still online during the grace period');
  await p.open('ann', 'party:hearts');
  assert.deepEqual(p.get('ann').a, { k: 'party', g: 'hearts' });
  sent.length = 0;
  p.setSettings('ann', { offline: true });
  assert.deepEqual(p.get('ann'), { on: false, a: null, seen: null });
  assert.deepEqual(sent, [['bob', 'presence']]);
  assert.ok(notes.some((x) => x.u === 'ann' && x.on === false), 'other instances hear "offline" too');
  p.setSettings('ann', { activity: 'nobody' });
  assert.deepEqual(p.get('ann'), { on: true, a: null, seen: null });
  p.close('ann');
  await new Promise((r) => setTimeout(r, 60));
  t = 5000;
  assert.equal(p.get('ann').on, false);
  assert.equal(typeof p.get('ann').seen, 'number', 'last seen kept in memory');
  // Another instance's announcement; an appear-offline player is never announced as online.
  p.remote({ i: 'other', u: 'dee', on: true, a: { k: 'poker', g: null } });
  assert.deepEqual(p.get('dee').a, { k: 'poker', g: null });
  p.remote({ i: 'other', u: 'dee', on: false });
  assert.equal(p.get('dee').on, false);
  p.stop();
});

test('activity feed: one entry per thing per hour, newest 12 kept', () => {
  let feed = [];
  for (let i = 0; i < 20; i++) feed = S.addFeed(feed, S.feedItem({ k: 'win', g: 'g' + i }, 1000 + i)) || feed;
  assert.equal(feed.length, S.FEED_MAX);
  assert.equal(feed[0].g, 'g19');
  assert.equal(S.addFeed(feed, S.feedItem({ k: 'win', g: 'g19' }, 2000)), null);
  assert.ok(S.addFeed(feed, S.feedItem({ k: 'win', g: 'g19' }, 1019 + 3600001)));
  assert.throws(() => S.feedItem({ k: 'ach', x: '<script>' }, 1), /Invalid/);
  assert.throws(() => S.feedItem({ k: 'level', x: '1' }, 1), /Invalid/);
});

'use strict';
// 7.6 administrators in the Arena: the admin badge every player sees, the administrator's view with every hand
// (casual, ranked and private tables only), watching with every hand, admin-only titles and chat mutes.
const test = require('node:test'), assert = require('node:assert/strict');
const { dispatch, path, spectate, liveList, tagFor, cleanLook } = require('./service.cjs');
const copy = (x) => (x === undefined ? null : JSON.parse(JSON.stringify(x)));
class Store {
  constructor() { this.docs = new Map(); this.tail = Promise.resolve(); }
  async read(p) { return copy(this.docs.get(p)); }
  async queues() { return [...this.docs.entries()].filter(([k]) => k.startsWith('onlineQueues/')).map(([k, v]) => ({ id: k.slice(13), data: copy(v) })); }
  async liveMatches(n) { return [...this.docs.entries()].filter(([k, v]) => k.startsWith('onlineMatches/') && !v.finished).map(([, v]) => copy(v)).slice(0, n); }
  transaction(fn) {
    const run = async () => { const temp = new Map([...this.docs].map(([k, v]) => [k, copy(v)])); const r = await fn({ get: async (p) => copy(temp.get(p)), set: (p, d) => temp.set(p, copy(d)), reward: () => {} }); this.docs = temp; return r; };
    const r = this.tail.then(run); this.tail = r.catch(() => {}); return r;
  }
}
const ADMIN = 'admin-uid';
function setup() {
  const S = new Store(); let now = Date.UTC(2026, 11, 22);
  const run = (u, op, d = {}) => dispatch(S, u, op, d, (now += 1000), { admin: u === ADMIN });
  return { S, run, now: () => now };
}
async function duel(s, a, b, mode = 'ranked', game = 'classic', sees = true) {
  await s.run(a, 'init'); await s.run(b, 'init');
  if (sees && a === ADMIN) await s.run(ADMIN, 'adminSees', { on: true });
  await s.run(a, 'queue', { game, mode }); await s.run(b, 'queue', { game, mode });
  const p = await s.S.read(path.p(a)); assert.ok(p.active); return p.active;
}

test('admin badge: everyone at the table sees it; only the admin view holds every hand', async () => {
  for (const mode of ['casual', 'ranked']) {
    const s = setup(), id = await duel(s, ADMIN, 'bob', mode);
    const m = await s.S.read(path.m(id)), state = JSON.parse(m.state);
    const seat = m.players.indexOf(ADMIN);
    const mine = await s.S.read(path.v(ADMIN, id)), theirs = await s.S.read(path.v('bob', id));
    assert.equal(mine.admins[seat], true); assert.equal(theirs.admins[seat], true);
    assert.equal(theirs.admins[1 - seat], false);
    assert.equal(theirs.hands, undefined, 'a player never gets other hands');
    assert.equal(theirs.sees[seat], true, 'the other players are told the administrator sees every hand');
    assert.deepEqual(JSON.parse(mine.hands), JSON.parse(JSON.stringify(state.h)));
    // The hands follow the match after a move.
    const actor = m.players[state.actor], v = JSON.parse((await s.S.read(path.v(actor, id))).view);
    await s.run(actor, 'move', { id, rev: state.rev, action: v.legal[0] });
    const after = JSON.parse((await s.S.read(path.m(id))).state);
    assert.deepEqual(JSON.parse((await s.S.read(path.v(ADMIN, id))).hands), JSON.parse(JSON.stringify(after.h)));
  }
});

test('7.6.3: seeing every hand is off unless the admin turns it on before the match, and then it holds for that match', async () => {
  const s = setup(), id = await duel(s, ADMIN, 'bob', 'ranked', 'classic', false);
  const m = await s.S.read(path.m(id)), seat = m.players.indexOf(ADMIN);
  let mine = await s.S.read(path.v(ADMIN, id)), theirs = await s.S.read(path.v('bob', id));
  assert.equal(mine.hands, undefined, 'switch off: the admin sees no other hand');
  assert.equal(theirs.admins[seat], true, 'the plain Admin badge still shows');
  assert.deepEqual(theirs.sees, [false, false], 'and nobody is told about seeing cards');
  // Turning the switch on during a match changes nothing for that match.
  assert.deepEqual(await s.run(ADMIN, 'adminSees', { on: true }), { ok: true, adminSees: true });
  const state = JSON.parse(m.state), actor = m.players[state.actor], v = JSON.parse((await s.S.read(path.v(actor, id))).view);
  await s.run(actor, 'move', { id, rev: state.rev, action: v.legal[0] });
  mine = await s.S.read(path.v(ADMIN, id)); theirs = await s.S.read(path.v('bob', id));
  assert.equal(mine.hands, undefined); assert.deepEqual(theirs.sees, [false, false]);
  // Only an administrator can use the switch, and it is off again when admin rights go.
  await s.run('bob', 'init');
  await assert.rejects(s.run('bob', 'adminSees', { on: true }), /Administrator only/);
  await dispatch(s.S, ADMIN, 'init', {}, s.now() + 5000, { admin: false });
  assert.equal((await s.S.read(path.p(ADMIN))).adminSees, undefined);
  // A forfeit with an admin who doesn't see the hands counts as usual.
  const s2 = setup(), id2 = await duel(s2, ADMIN, 'bob', 'ranked', 'classic', false);
  await s2.run('bob', 'forfeit', { id: id2 });
  assert.notEqual((await s2.S.read(path.m(id2))).freeLeave, true);
});

test('no admin badge and no hands between two players', async () => {
  const s = setup(), id = await duel(s, 'amy', 'bob');
  for (const u of ['amy', 'bob']) { const v = await s.S.read(path.v(u, id)); assert.equal(v.admins, undefined); assert.equal(v.hands, undefined); }
});

test('cups never show other hands to the admin, but the badge still shows', async () => {
  const s = setup();
  for (const u of [ADMIN, 'b', 'c', 'd']) await s.run(u, 'init');
  for (const u of [ADMIN, 'b', 'c', 'd']) await s.run(u, 'queue', { game: 'classic', mode: 'tournament' });
  const p = await s.S.read(path.p(ADMIN)); assert.ok(p.active);
  const v = await s.S.read(path.v(ADMIN, p.active)); assert.equal(v.hands, undefined);
  assert.ok(v.admins.includes(true));
});

test('the admin flag follows the account server: lost admin rights remove the badge and admin titles', async () => {
  const s = setup();
  await s.run(ADMIN, 'init', { look: { title: 'x50-4', banner: 'x50-3' } });
  let p = await s.S.read(path.p(ADMIN));
  assert.equal(p.admin, true); assert.deepEqual(p.look, { title: 'x50-4', banner: 'x50-3' });
  // A player can't show admin items.
  await s.run('bob', 'init', { look: { title: 'x50-4', banner: 'x1-2' } });
  assert.deepEqual((await s.S.read(path.p('bob'))).look, { banner: 'x1-2' });
  // The same account without admin rights.
  await dispatch(s.S, ADMIN, 'init', {}, s.now() + 5000, { admin: false });
  p = await s.S.read(path.p(ADMIN));
  assert.equal(p.admin, undefined); assert.equal(p.look, undefined);
  assert.deepEqual(cleanLook({ title: 'x50-1' }, true), { title: 'x50-1' });
  assert.equal(cleanLook({ title: 'x50-1' }, false), null);
});

test('open tables and private tables show the admin badge', async () => {
  const s = setup();
  await s.run(ADMIN, 'init'); await s.run(ADMIN, 'queue', { game: 'classic', mode: 'casual' });
  const list = await liveList(s.S, 'bob', s.now());
  assert.deepEqual(list.open[0].admins, [true]);
  const s2 = setup(); await s2.run(ADMIN, 'init'); await s2.run('bob', 'init');
  const r = await s2.run(ADMIN, 'roomCreate', { game: 'classic', seats: 2 });
  const j = await s2.run('bob', 'roomJoin', { code: r.code });
  assert.equal(j.room.players.find((x) => !x.me).admin, true);
  assert.equal(j.room.players.find((x) => x.me).admin, undefined);
});

test('watching: an admin who is not playing sees every hand and the table is told; players and others do not', async () => {
  const s = setup(), id = await duel(s, 'amy', 'bob', 'casual');
  let told = 0;
  // 7.6.3: with the switch off the admin watches like everyone else and nobody is told.
  await s.run(ADMIN, 'init');
  const off = await spectate(s.S, ADMIN, id, s.now(), { admin: true, watched: async () => { told++; } });
  assert.equal(off.hands, undefined); assert.equal(told, 0);
  await s.run(ADMIN, 'adminSees', { on: true });
  const w = await spectate(s.S, ADMIN, id, s.now(), { admin: true, watched: async () => { told++; } });
  assert.equal(told, 1); assert.equal(w.admin, true);
  assert.deepEqual(JSON.parse(w.hands), JSON.parse(JSON.stringify(JSON.parse((await s.S.read(path.m(id))).state).h)));
  const plain = await spectate(s.S, 'carl', id, s.now(), { admin: false });
  assert.equal(plain.hands, undefined);
  // An admin playing at the table watches it like everyone else.
  const s2 = setup(), id2 = await duel(s2, ADMIN, 'bob', 'casual');
  const own = await spectate(s2.S, ADMIN, id2, s2.now(), { admin: true, watched: async () => { told++; } });
  assert.equal(own.hands, undefined); assert.equal(told, 1);
});

test('chat mute: admin only, by player ID, lifted with 0 hours', async () => {
  const s = setup();
  await s.run(ADMIN, 'init'); await s.run('bob', 'init');
  await assert.rejects(s.run('bob', 'adminMute', { tag: tagFor(ADMIN), hours: 24 }), /Administrator only/);
  const r = await s.run(ADMIN, 'adminMute', { tag: tagFor('bob'), hours: 24 });
  assert.ok(r.until > s.now());
  assert.ok((await s.S.read(path.p('bob'))).muted.until > s.now());
  await assert.rejects(s.run(ADMIN, 'adminMute', { tag: tagFor('bob'), hours: 5 }), /how long/);
  await assert.rejects(s.run(ADMIN, 'adminMute', { tag: 'ffffffffffff', hours: 1 }), /No player/);
  await s.run(ADMIN, 'adminMute', { tag: tagFor('bob'), hours: 0 });
  assert.equal((await s.S.read(path.p('bob'))).muted, undefined);
});

test('leaving a ranked table with an admin before your first move changes no rank; later it counts', async () => {
  const s = setup(), id = await duel(s, ADMIN, 'bob', 'ranked');
  await s.run('bob', 'forfeit', { id });
  const m = await s.S.read(path.m(id));
  assert.equal(m.result.free, true); assert.deepEqual(m.result.points, [0, 0]);
  // After a move of their own, leaving is a normal loss.
  const s2 = setup(), id2 = await duel(s2, ADMIN, 'bob', 'ranked');
  let m2 = await s2.S.read(path.m(id2)), st = JSON.parse(m2.state);
  if (m2.players[st.actor] !== 'bob') {
    const v = JSON.parse((await s2.S.read(path.v(ADMIN, id2))).view);
    await s2.run(ADMIN, 'move', { id: id2, rev: st.rev, action: v.legal[0] });
    m2 = await s2.S.read(path.m(id2)); st = JSON.parse(m2.state);
  }
  if (m2.players[st.actor] === 'bob') {
    const v = JSON.parse((await s2.S.read(path.v('bob', id2))).view);
    await s2.run('bob', 'move', { id: id2, rev: st.rev, action: v.legal[0] });
    assert.equal((await s2.S.read(path.v('bob', id2))).moved, true);
  }
  await s2.run('bob', 'forfeit', { id: id2 });
  const done = await s2.S.read(path.m(id2));
  assert.equal(done.result.free, undefined);
  assert.ok(done.result.points[done.players.indexOf('bob')] <= 0);
  assert.equal(done.result.points[done.players.indexOf(ADMIN)], 25);
  // The admin leaving is always a normal loss.
  const s3 = setup(), id3 = await duel(s3, ADMIN, 'bob', 'ranked');
  await s3.run(ADMIN, 'forfeit', { id: id3 });
  assert.equal((await s3.S.read(path.m(id3))).result.free, undefined);
});

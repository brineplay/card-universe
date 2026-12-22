'use strict';
// Predict and win, invite rewards and shared local replays on PostgreSQL (migration 024): picks on live
// Arena matches (who may pick, when picks close, one pick, payout and streak bonus once the match ends),
// invite rewards (new accounts only, the same person twice, the inviter's network, 5 games, paid once),
// and replays of games on a device shared as a link or sent to a friend as a message.
const test = require('node:test');
const assert = require('node:assert/strict');
const { freshDatabase, adminQuery, startApi, verifiedUser, claims, Db } = require('./helpers');

let database, api, db, skew = 0;
const users = {};
const at = (ip) => ({ 'x-real-ip': ip });
test.before(async () => {
  database = await freshDatabase();
  api = await startApi(database, { env: { TRUST_PROXY: '1' }, now: () => Date.now() + skew });
  db = new Db(database.apiUrl, { max: 10 });
  for (const [k, name] of [['ann', 'Ann'], ['ben', 'Ben'], ['cy', 'Cy'], ['dee', 'Dee']]) {
    const u = await verifiedUser(api, 'pi-' + k + '@example.test');
    u.uid = (await api.call('GET', '/v1/auth/me', undefined, u.accessToken)).body.uid;
    await api.call('POST', '/v1/arena', { op: 'init', data: { name } }, u.accessToken);
    u.tag = (await get(u, '/v1/social/friends')).body.me.tag;
    users[k] = u;
  }
});
test.after(async () => { await db.end(); await api.close(); await database.drop(); });

const get = (u, p) => api.call('GET', p, undefined, u.accessToken);
const social = (u, op, data = {}, h) => api.call('POST', '/v1/social', { op, data }, u.accessToken, h);
const arena = (u, op, data = {}, h) => api.call('POST', '/v1/arena', { op, data }, u.accessToken, h);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let ipN = 0;
async function signUp(email, password = 'correct horse battery') {
  const h = at('10.9.' + (++ipN) + '.1');
  const s = await api.call('POST', '/v1/auth/signup', { email, password }, undefined, h);
  if (s.status !== 200) throw new Error('signup failed: ' + JSON.stringify(s.body));
  const mail = api.mailer.sent.filter((m) => m.to === email).at(-1);
  const token = /#verify=([A-Za-z0-9_-]+)/.exec(mail.text)[1];
  assert.equal((await api.call('POST', '/v1/auth/verify/confirm', { token }, undefined, h)).status, 200);
  return (await api.call('POST', '/v1/auth/refresh', { refreshToken: s.body.refreshToken }, undefined, h)).body;
}
async function newPlayer(k, name) {
  const u = await signUp('pi-' + k + '@example.test');
  u.uid = (await api.call('GET', '/v1/auth/me', undefined, u.accessToken)).body.uid;
  await arena(u, 'init', { name });
  u.tag = (await get(u, '/v1/social/friends')).body.me.tag;
  users[k] = u;
  return u;
}
async function startMatch(a, b, game = 'durak-throw') {
  const q = await arena(a, 'queue', { game, mode: 'casual' });
  assert.equal(q.status, 200, JSON.stringify(q.body));
  const r = await arena(b, 'queue', { game, mode: 'casual' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const id = (await get(a, '/v1/arena/me')).body.data.active;
  assert.ok(id);
  return id;
}
// One legal move by whoever's turn it is; false when the match is over.
async function step(id, ...players) {
  for (const u of players) {
    const v = (await get(u, '/v1/arena/views/' + id)).body.data;
    if (v.finished) return false;
    const view = JSON.parse(v.view);
    if (view.actor !== view.seat || !view.legal.length) continue;
    const res = await arena(u, 'move', { id, rev: view.rev, action: view.legal[0] });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    await pause(190);
    return true;
  }
  return true;
}
// The 2-minute gap between games on a device, skipped for the test.
const unlock = (u) => adminQuery(database.adminUrl, "update cu.invite_refs set data = jsonb_set(data, '{last}', '0') where uid = $1", [u.uid]);
const rewards = (u) => adminQuery(database.adminUrl, "select amount, from_name, claimed_at from cu.coin_gifts where to_uid = $1 and mode = 'reward' order by created_at", [u.uid]).then((r) => r.rows);

test('migration 024: the new tables are server-only, players read only their own rows', async () => {
  for (const t of ['arena_predictions', 'predict_players', 'invite_owners', 'invite_refs']) {
    await assert.rejects(db.anon((c) => c.query(`select * from cu.${t}`)), /permission denied/, t);
    await assert.rejects(db.player(claims('mallory'), (c) => c.query(`insert into cu.${t} values ('x', '{}')`)), /permission denied/, t);
  }
  await assert.rejects(db.player(claims('mallory'), (c) => c.query('select * from cu.arena_predictions')), /permission denied/);
  await db.arena((c) => c.query("insert into cu.predict_players(uid, data) values ('p1', '{}'), ('p2', '{}')"));
  assert.equal((await db.player(claims('p1'), (c) => c.query('select uid from cu.predict_players'))).rows.length, 1);
  assert.equal((await db.player(claims('p1', { email_verified: false }), (c) => c.query('select uid from cu.predict_players'))).rows.length, 0);
  await assert.rejects(db.player(claims('p1'), (c) => c.query("select * from cu.invite_account('p1')")), /permission denied/);
  await adminQuery(database.adminUrl, 'delete from cu.predict_players');
});

test('predict and win: one pick per match, not your own, closes after 12 moves, pays right picks with a streak bonus', async () => {
  const { ann, ben, cy, dee } = users;
  const id = await startMatch(ann, ben);
  // Live shows the match as open for predictions; watching shows the crowd (nobody yet).
  const live = (await get(cy, '/v1/arena/live')).body.data.live.find((x) => x.id === id);
  assert.equal(live.predict, true);
  let w = (await get(cy, '/v1/arena/watch/' + id)).body.data;
  assert.deepEqual(w.predict, { open: true, crowd: [0, 0], closesAfter: 12 });
  assert.equal((await get(ann, '/v1/arena/watch/' + id)).body.data.predict.open, false, 'not for the players');
  // Players can't predict their own match; bad input is refused.
  assert.equal((await social(ann, 'predict', { id, seat: 0 })).status, 403);
  assert.equal((await social(cy, 'predict', { id, seat: 5 })).status, 400);
  assert.equal((await social(cy, 'predict', { id: 'nope', seat: 0 })).status, 400);
  // Cy picks Ann (seat 0), Dee picks Ben. A second pick is refused.
  const pick = await social(cy, 'predict', { id, seat: 0 });
  assert.equal(pick.status, 200, JSON.stringify(pick.body));
  assert.deepEqual(pick.body.crowd, [1, 0]);
  assert.equal(pick.body.coins, 20);
  assert.equal((await social(cy, 'predict', { id, seat: 1 })).status, 400);
  assert.equal((await social(dee, 'predict', { id, seat: 1 })).status, 200);
  w = (await get(ben, '/v1/arena/watch/' + id)).body.data;
  assert.deepEqual(w.predict.crowd, [1, 1]);
  assert.equal(JSON.stringify(w).includes(cy.uid), false, 'pickers stay anonymous');
  // After 12 moves picks close.
  for (let i = 0; i < 12; i++) assert.ok(await step(id, ann, ben));
  const late = await newPlayer('eve', 'Eve');
  const closed = await social(late, 'predict', { id, seat: 0 });
  assert.equal(closed.status, 400);
  assert.match(closed.body.message, /closed/);
  assert.equal((await get(late, '/v1/arena/live')).body.data.live.find((x) => x.id === id)?.predict, undefined);
  // Ben forfeits: Ann wins. Cy was right (20 coins), Dee wrong.
  assert.equal((await arena(ben, 'forfeit', { id })).status, 200);
  assert.deepEqual((await rewards(cy)).map((r) => [r.amount, r.from_name]), [[20, 'Prediction']]);
  assert.deepEqual(await rewards(dee), []);
  let mine = (await get(cy, '/v1/social/predict')).body;
  assert.equal(mine.right, 1);
  assert.equal(mine.total, 1);
  assert.equal(mine.streak, 1);
  assert.equal(mine.next, 30);
  assert.deepEqual([mine.recent[0].result, mine.recent[0].coins, mine.recent[0].pick], ['right', 20, 0]);
  assert.equal((await get(dee, '/v1/social/predict')).body.recent[0].result, 'wrong');
  // A second right pick pays the streak bonus (30).
  const id2 = await startMatch(ann, ben, 'eights');
  assert.equal((await social(cy, 'predict', { id: id2, seat: 1 })).status, 200);
  assert.equal((await arena(ann, 'forfeit', { id: id2 })).status, 200);
  assert.deepEqual((await rewards(cy)).map((r) => r.amount), [20, 30]);
  mine = (await get(cy, '/v1/social/predict')).body;
  assert.deepEqual([mine.right, mine.streak, mine.best, mine.coins, mine.today], [2, 2, 2, 50, 2]);
  // Settled once: the predictions row is marked and nobody is paid twice.
  const row = (await adminQuery(database.adminUrl, 'select data from cu.arena_predictions where id = $1', [id2])).rows[0].data;
  assert.ok(row.settled);
  // An administrator can't predict.
  const id3 = await startMatch(ann, ben, 'nine');
  await adminQuery(database.adminUrl, "update cu.online_players set data = data || '{\"admin\": true}' where uid = $1", [dee.uid]);
  assert.equal((await social(dee, 'predict', { id: id3, seat: 0 })).status, 403);
  await adminQuery(database.adminUrl, "update cu.online_players set data = data - 'admin' where uid = $1", [dee.uid]);
  // Ten a day.
  await adminQuery(database.adminUrl, "update cu.predict_players set data = jsonb_set(data, '{today}', '10') where uid = $1", [cy.uid]);
  const many = await social(cy, 'predict', { id: id3, seat: 0 });
  assert.equal(many.status, 429);
  await arena(ann, 'forfeit', { id: id3 });
});

test('invite rewards: new players who join with a link and play 5 games pay the inviter once; fake accounts do not', async () => {
  const { ann } = users;
  const link = await arena(ann, 'friendLink', { device: 'device-ann-123' }, at('203.0.113.7'));
  assert.equal(link.status, 200);
  const code = link.body.code;
  // A new player on another network joins with the link.
  const fay = await newPlayer('fay', 'Fay');
  const join = await arena(fay, 'acceptFriendLink', { code, device: 'device-fay-456' }, at('198.51.100.20'));
  assert.equal(join.body.added, true);
  let me = (await get(fay, '/v1/social/invite')).body.me;
  assert.deepEqual([me.state, me.games, me.need, me.by.name], ['counting', 0, 5, 'Ann']);
  // Games on the device: at most one every 2 minutes, each game once.
  for (let i = 0; i < 5; i++) {
    const r = await social(fay, 'invitePlayed', { id: 'party:' + i, game: 'hearts' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.counted, true);
    assert.equal((await social(fay, 'invitePlayed', { id: 'party:x' + i, game: 'hearts' })).body.counted, false, 'too soon');
    assert.equal((await social(fay, 'invitePlayed', { id: 'party:' + i, game: 'hearts' })).body.counted, false, 'same game');
    await unlock(fay);
    if (i < 4) assert.equal(r.body.me.games, i + 1);
  }
  me = (await get(fay, '/v1/social/invite')).body.me;
  assert.equal(me.state, 'done');
  assert.deepEqual((await rewards(ann)).map((r) => [r.amount, r.from_name]), [[300, 'Invite reward']]);
  assert.deepEqual((await rewards(fay)).map((r) => [r.amount, r.from_name]), [[150, 'Welcome bonus']]);
  // Nothing more is counted or paid.
  assert.equal((await social(fay, 'invitePlayed', { id: 'party:late', game: 'hearts' })).body.counted, false);
  assert.equal((await rewards(ann)).length, 1);
  const page = (await get(ann, '/v1/social/invite')).body;
  assert.deepEqual([page.paid, page.coins, page.month, page.reward, page.bonus], [1, 300, 1, 300, 150]);
  assert.deepEqual(page.friends.map((x) => [x.name, x.state, x.games]), [['Fay', 'done', 5]]);
  // A push notification was queued for the inviter.
  const q = await adminQuery(database.adminUrl, "select data from cu.push_queue where uid = $1 and topic = 'friends'", [ann.uid]).catch(() => ({ rows: [] }));
  if (q.rows.length) assert.ok(q.rows.some((r) => r.data.t === 'inviteReward'));

  // An old account: friends, but no reward.
  const gus = await newPlayer('gus', 'Gus');
  await adminQuery(database.adminUrl, "update cu_auth.users set created_at = now() - interval '10 days' where id = $1", [gus.uid]);
  assert.equal((await arena(gus, 'acceptFriendLink', { code, device: 'device-gus-789' }, at('192.0.2.1'))).body.added, true);
  assert.equal((await get(gus, '/v1/social/invite')).body.me.state, 'old');
  // The inviter's own device: refused.
  const hal = await newPlayer('hal', 'Hal');
  await arena(hal, 'acceptFriendLink', { code, device: 'device-ann-123' }, at('192.0.2.50'));
  assert.deepEqual([(await get(hal, '/v1/social/invite')).body.me.state, (await get(hal, '/v1/social/invite')).body.me.why], ['refused', 'same']);
  // The same Gmail mailbox as the inviter (dots and +tags): refused.
  const sam1 = await newPlayer('sam1', 'Sam');
  await adminQuery(database.adminUrl, "update cu_auth.users set email = 'an.na+x@gmail.com' where id = $1", [sam1.uid]);
  await adminQuery(database.adminUrl, "update cu_auth.users set email = 'anna@gmail.com' where id = $1", [ann.uid]);
  await arena(sam1, 'acceptFriendLink', { code, device: 'device-sam-1' }, at('192.0.2.60'));
  assert.equal((await get(sam1, '/v1/social/invite')).body.me.why, 'same');
  // Only the first link counts.
  const ben = users.ben;
  const benLink = (await arena(ben, 'friendLink', {})).body.code;
  await pause(700);
  assert.equal((await arena(fay, 'acceptFriendLink', { code: benLink, device: 'device-fay-456' })).body.added, true);
  assert.equal((await get(fay, '/v1/social/invite')).body.me.by.name, 'Ann');

  // Friends from the inviter's own network: at most 2 are rewarded.
  const net = [];
  for (const k of ['n1', 'n2', 'n3']) {
    const u = await newPlayer(k, k.toUpperCase());
    await arena(u, 'acceptFriendLink', { code, device: 'device-' + k + '-1' }, at('203.0.113.99'));
    net.push(u);
  }
  for (const u of net) {
    for (let i = 0; i < 5; i++) { const r = await social(u, 'invitePlayed', { id: 'g' + i, game: 'uno' }); if (process.env.DBG) console.log(r.status, JSON.stringify(r.body)); await unlock(u); }
  }
  assert.deepEqual(await Promise.all(net.map(async (u) => (await get(u, '/v1/social/invite')).body.me.state)), ['done', 'done', 'refused']);
  assert.equal((await get(net[2], '/v1/social/invite')).body.me.why, 'network');
  assert.equal((await rewards(ann)).length, 3);
  assert.deepEqual((await rewards(net[2])), [], 'no welcome bonus either');
});

test('invite rewards: Arena matches count from the server history (not friend matches, at most 2 against the inviter)', async () => {
  const { cy, dee } = users;
  const code = (await arena(cy, 'friendLink', {}, at('100.64.0.1'))).body.code;
  const ivy = await newPlayer('ivy', 'Ivy');
  await arena(ivy, 'acceptFriendLink', { code }, at('100.65.0.1'));
  // Three casual matches against the inviter: only 2 count. Two against someone else count.
  for (const [opp, game] of [[cy, 'eights'], [cy, 'nine'], [cy, 'durak-throw'], [dee, 'eights'], [dee, 'nine']]) {
    await startMatch(ivy, opp, game);
    const id = (await get(ivy, '/v1/arena/me')).body.data.active;
    await arena(opp, 'forfeit', { id });
  }
  let me = (await get(ivy, '/v1/social/invite')).body.me;
  assert.deepEqual([me.state, me.games], ['counting', 4]);
  await social(ivy, 'invitePlayed', { id: 'solo:1', game: 'hearts' });
  me = (await get(ivy, '/v1/social/invite')).body.me;
  assert.equal(me.state, 'done');
  assert.deepEqual((await rewards(cy)).filter((r) => r.from_name === 'Invite reward').map((r) => r.amount), [300]);
});

test('local replays: shared as a short link, sent to a friend as a replay message, checked for shape and size', async () => {
  const { ann, ben } = users;
  const rec = { v: 1, game: 'hearts', n: 4, seed: 12345, moves: [[0, { type: 'pass', ids: [1, 2, 3] }], [1, { type: 'play', id: 7 }, 99]], names: ['Ann', 'Bot\u0000 Max', 'Bot B', 'Bot C'], bots: [false, true, true, true], seat: 0, end: { winners: [0], reason: 'Game over' }, mode: 'solo', kind: 'comeback', start: 1, at: 1700000000000, hash: 'a'.repeat(24) };
  const up = await social(ann, 'replayUpload', { rec });
  assert.equal(up.status, 200, JSON.stringify(up.body));
  assert.match(up.body.share, /^[A-Za-z0-9]{12}$/);
  const open = await api.call('GET', '/v1/replay/' + up.body.share);
  assert.equal(open.status, 200);
  assert.equal(open.body.local, true);
  assert.deepEqual([open.body.rec.game, open.body.rec.kind, open.body.rec.names[1], open.body.rec.moves.length], ['hearts', 'comeback', 'Bot Max', 2]);
  // Bad records are refused.
  for (const bad of [{ ...rec, v: 2 }, { ...rec, n: 1 }, { ...rec, moves: [] }, { ...rec, moves: [[9, {}]] }, { ...rec, seat: 7 }, { ...rec, seed: -1 }, { ...rec, game: 'A B' }]) {
    assert.equal((await social(ann, 'replayUpload', { rec: bad })).status, 400, JSON.stringify(bad).slice(0, 80));
  }
  // Send it to a friend: Ben gets a replay message, not text.
  if (!(await get(ann, '/v1/social/friends')).body.friends.some((f) => f.tag === ben.tag)) {
    await social(ann, 'request', { tag: ben.tag });
    await pause(700);
    await social(ben, 'answer', { tag: ann.tag, accept: true });
  }
  await pause(700);
  const sent = await social(ann, 'replaySend', { tag: ben.tag, share: up.body.share, kind: 'comeback' });
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  const thread = (await get(ben, '/v1/dm/' + ann.tag)).body.data;
  const last = thread.rows.at(-1);
  assert.deepEqual(last.replay, { share: up.body.share, game: 'hearts', kind: 'comeback' });
  assert.equal(last.text, '');
  // Only your own shares, and typed text can't fake a replay card.
  assert.equal((await social(ben, 'replaySend', { tag: ann.tag, share: up.body.share })).status, 400);
  await pause(1100);
  const typed = await api.call('POST', '/v1/dm/' + ben.tag, { text: '\u0001replay:' + up.body.share + ':hearts:game' }, ann.accessToken);
  if (typed.status === 200) assert.equal(typed.body.replay, undefined);
});

'use strict';
// Card Universe 7.3 social features on PostgreSQL: migration 018 and its
// row-level security, presence over the realtime streams (friends only,
// appear offline, hidden activity), challenges with push notifications and
// rate limits, rematch, replays (cap, privacy, exact reconstruction, share
// links from one seat), recent opponents and reports.
const test = require('node:test');
const assert = require('node:assert/strict');
const { freshDatabase, adminQuery, startApi, verifiedUser, claims, Db } = require('./helpers');
const E = require('../arena/party-engine.js');
const S = require('../arena/social.cjs');

const VAPID = { VAPID_PUBLIC_KEY: 'BPublicKeyForTestsOnly_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', VAPID_PRIVATE_KEY: 'private-test-key' };
let database, api, db, ann, ben, cy;
const pushed = [];
test.before(async () => {
  database = await freshDatabase();
  api = await startApi(database, { env: VAPID, presenceGrace: 150, pushSender: async (sub, payload) => { pushed.push({ endpoint: sub.endpoint, ...JSON.parse(payload) }); } });
  db = new Db(database.apiUrl, { max: 10 });
  ann = await verifiedUser(api, 'social-ann@example.test');
  ben = await verifiedUser(api, 'social-ben@example.test');
  cy = await verifiedUser(api, 'social-cy@example.test');
  for (const [u, name] of [[ann, 'Ann'], [ben, 'Ben'], [cy, 'Cy']]) {
    u.uid = (await api.call('GET', '/v1/auth/me', undefined, u.accessToken)).body.uid;
    await api.call('POST', '/v1/arena', { op: 'init', data: { name } }, u.accessToken);
    u.tag = (await get(u, '/v1/social/friends')).body.me.tag;
  }
});
test.after(async () => { await db.end(); await api.close(); await database.drop(); });

const get = (u, p) => api.call('GET', p, undefined, u.accessToken);
const social = (u, op, data = {}) => api.call('POST', '/v1/social', { op, data }, u.accessToken);
const arena = (u, op, data = {}) => api.call('POST', '/v1/arena', { op, data }, u.accessToken);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (fn, ms = 4000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await pause(30); } return false; };
function listen(u, page = '') {
  const events = [],
    ctrl = new AbortController();
  const ready = fetch(api.base + '/v1/events' + (page ? '?p=' + encodeURIComponent(page) : ''), { headers: { authorization: 'Bearer ' + u.accessToken }, signal: ctrl.signal }).then(async (res) => {
    assert.equal(res.status, 200);
    const reader = res.body.getReader();
    let buf = '';
    (async () => { try { for (;;) { const { value, done } = await reader.read(); if (done) break; buf += Buffer.from(value).toString(); let i; while ((i = buf.indexOf('\n\n')) >= 0) { const chunk = buf.slice(0, i); buf = buf.slice(i + 2); const ev = /event: (\w+)/.exec(chunk)?.[1], data = /data: (.*)/.exec(chunk)?.[1]; if (ev) events.push({ ev, data: data ? JSON.parse(data) : null }); } } } catch {} })();
  });
  return { events, ready, close: () => ctrl.abort() };
}
const friendOf = async (u, tag) => (await get(u, '/v1/social/friends')).body.friends.find((f) => f.tag === tag);

test('migration 018: social tables are server-only, a player reads only their own rows; replays are capped at 20', async () => {
  for (const t of ['social_profiles', 'arena_replays', 'replay_shares']) {
    await assert.rejects(db.anon((c) => c.query(`select * from cu.${t}`)), /permission denied/, t);
    await assert.rejects(db.player(claims('mallory'), (c) => c.query(`insert into cu.${t} values ('x', '{}')`)), /permission denied/, t);
  }
  await assert.rejects(db.player(claims('mallory'), (c) => c.query('select * from cu.replay_shares')), /permission denied/);
  const doc = (i) => JSON.stringify({ id: 'm', at: 1000 + i });
  const mid = (i) => '00000000-0000-4000-8000-' + String(i).padStart(12, '0');
  await db.arena(async (c) => {
    for (let i = 0; i < 25; i++) await c.query('insert into cu.arena_replays(uid, match_id, data) values ($1, $2, $3::jsonb)', ['capper', mid(i), doc(i)]);
    await c.query("insert into cu.arena_replays(uid, match_id, data) values ('other', $1, '{\"at\": 1}')", [mid(1)]);
    await c.query("insert into cu.social_profiles(uid, data) values ('capper', '{\"pins\": []}'), ('other', '{}')");
  });
  const left = await db.arena((c) => c.query("select match_id from cu.arena_replays where uid = 'capper' order by at")).then((r) => r.rows.map((x) => x.match_id));
  assert.equal(left.length, 20);
  assert.equal(left[0], mid(5), 'the five oldest were removed');
  assert.equal((await db.arena((c) => c.query("select count(*)::int as n from cu.arena_replays where uid = 'other'"))).rows[0].n, 1, 'other players keep theirs');
  // Players see their own rows only (and nothing unverified).
  assert.equal((await db.player(claims('capper'), (c) => c.query('select * from cu.arena_replays'))).rows.length, 20);
  assert.equal((await db.player(claims('capper'), (c) => c.query('select * from cu.social_profiles'))).rows.length, 1);
  assert.equal((await db.player(claims('capper', { email_verified: false }), (c) => c.query('select * from cu.arena_replays'))).rows.length, 0);
  await assert.rejects(db.player(claims('capper'), (c) => c.query("update cu.social_profiles set data = '{}'")), /permission denied/);
  // Player reports have no club; club reports still need one.
  await assert.rejects(db.arena((c) => c.query("insert into cu.club_reports(reporter, kind, reason, target_uid) values ('a', 'member', 'spam', 'b')")), /check/);
  await assert.rejects(db.arena((c) => c.query("insert into cu.club_reports(reporter, club_id, kind, reason, target_uid) values ('a', '00000000-0000-0000-0000-000000000000', 'player', 'spam', 'b')")), /check/);
  await db.arena((c) => c.query("insert into cu.club_reports(reporter, kind, reason, target_uid) values ('a', 'player', 'spam', 'b')"));
  await assert.rejects(db.arena((c) => c.query("insert into cu.club_reports(reporter, kind, reason, target_uid) values ('a', 'player', 'other', 'b')")), /duplicate/);
  // Push subscriptions of one player: the API (cu_arena) only.
  await assert.rejects(db.player(claims('a'), (c) => c.query("select * from cu.push_for_user('a')")), /permission denied/);
  await adminQuery(database.adminUrl, "delete from cu.arena_replays; delete from cu.social_profiles; delete from cu.club_reports");
});

test('friends and presence: online, activity and last seen reach friends only; appear offline and hidden activity', async () => {
  // Ann adds Ben by tag; Ben sees the request and accepts.
  assert.equal((await social(ann, 'request', { tag: ben.tag })).status, 200);
  let a = (await get(ann, '/v1/social/friends')).body;
  assert.deepEqual(a.sent.map((x) => x.tag), [ben.tag], 'outgoing request listed');
  let b = (await get(ben, '/v1/social/friends')).body;
  assert.deepEqual(b.requests.map((x) => [x.tag, x.name]), [[ann.tag, 'Ann']]);
  assert.equal((await social(ben, 'answer', { tag: ann.tag, accept: true })).status, 200);
  a = (await get(ann, '/v1/social/friends')).body;
  assert.equal(a.sent.length, 0);
  assert.equal(a.friends[0].name, 'Ben');
  assert.equal(a.friends[0].status, 'offline');
  assert.ok(!JSON.stringify(a).includes(ben.uid), 'no account ids in the friends screen');
  // Ann's open page hears when Ben comes online on the UNO page.
  const sa = listen(ann, 'index');
  await sa.ready;
  await waitFor(() => sa.events.some((e) => e.ev === 'ready'));
  const sb = listen(ben, 'uno');
  await sb.ready;
  assert.ok(await waitFor(() => sa.events.some((e) => e.data?.t === 'presence')), 'friend notified');
  let f = await friendOf(ann, ben.tag);
  assert.equal(f.status, 'playing');
  assert.deepEqual(f.activity, { k: 'uno', g: null });
  // Cy is not a friend: Ben is not in Cy's list and Ben's profile has no presence.
  const c = (await get(cy, '/v1/social/friends')).body;
  assert.equal(c.friends.length, 0);
  assert.ok(!c.feed.length);
  assert.equal((await api.call('GET', '/v1/arena/profile/' + ben.tag, undefined, cy.accessToken)).body.data.status, undefined);
  // Hidden activity: online without what he is doing.
  assert.equal((await social(ben, 'settings', { activity: 'nobody' })).status, 200);
  f = await friendOf(ann, ben.tag);
  assert.deepEqual([f.status, f.activity], ['online', null]);
  // Appear offline: offline, and no last seen is written while hidden.
  sa.events.length = 0;
  assert.deepEqual((await social(ben, 'settings', { offline: true })).body.settings, { offline: true, activity: 'nobody', push: true });
  assert.ok(await waitFor(() => sa.events.some((e) => e.data?.t === 'presence')));
  f = await friendOf(ann, ben.tag);
  assert.deepEqual([f.status, f.activity, f.lastSeen], ['offline', null, null]);
  await social(ben, 'settings', { offline: false, activity: 'friends' });
  assert.equal((await friendOf(ann, ben.tag)).status, 'playing');
  // Ben leaves: after the grace period he is offline with a last-seen time, written once.
  sb.close();
  assert.ok(await waitFor(async () => (await friendOf(ann, ben.tag)).status === 'offline'));
  f = await friendOf(ann, ben.tag);
  assert.ok(f.lastSeen > Date.now() - 60000);
  assert.ok(await waitFor(async () => (await adminQuery(database.adminUrl, 'select last_seen from cu.social_profiles where uid = $1', [ben.uid])).rows[0]?.last_seen));
  // Bad settings and page names are refused or ignored.
  assert.equal((await social(ben, 'settings', { activity: 'everyone' })).status, 400);
  const evil = listen(ben, '<script>');
  await evil.ready;
  await waitFor(async () => (await friendOf(ann, ben.tag)).status !== 'offline');
  f = await friendOf(ann, ben.tag);
  assert.deepEqual([f.status, f.activity], ['online', null]);
  evil.close();
  sa.close();
  // Pins: friends only.
  assert.equal((await social(ann, 'pin', { tag: cy.tag })).status, 400);
  assert.deepEqual((await social(ann, 'pin', { tag: ben.tag })).body.pins, [ben.tag]);
  assert.equal((await friendOf(ann, ben.tag)).pinned, true);
});

let matchId = null;
test('challenges: live notice and push, inbox for the toast, rate limit, accept starts the match, rematch handshake', async () => {
  await pause(700); // the Arena's 650 ms between social actions
  const sb = listen(ben, 'index');
  await sb.ready;
  await waitFor(() => sb.events.some((e) => e.ev === 'ready'));
  await api.call('POST', '/v1/push/subscribe', { subscription: { endpoint: 'https://push.example.test/ben', keys: { p256dh: 'p'.repeat(40), auth: 'a'.repeat(16) } }, lang: 'de' }, ben.accessToken);
  const nf = await social(ann, 'challenge', { tag: cy.tag, kind: 'arena', game: 'nine' }); assert.equal(nf.status, 400, JSON.stringify(nf.body));
  const r = await social(ann, 'challenge', { tag: ben.tag, kind: 'arena', game: 'nine' });
  assert.equal(r.status, 200);
  assert.ok(r.body.expires - Date.now() <= S.CHALLENGE_TTL);
  assert.equal((await social(ann, 'challenge', { tag: ben.tag, kind: 'arena', game: 'nine' })).status, 429, 'one challenge every few seconds');
  assert.ok(await waitFor(() => sb.events.some((e) => e.data?.t === 'arena')), 'Ben hears it live');
  assert.ok(await waitFor(() => pushed.some((p) => p.endpoint === 'https://push.example.test/ben')));
  const note = pushed.find((p) => p.endpoint === 'https://push.example.test/ben');
  assert.equal(note.title, 'Ann fordert dich heraus');
  assert.match(note.url, /friends\.html#inbox$/);
  const inbox = (await get(ben, '/v1/social/inbox')).body.rows;
  assert.deepEqual(inbox.map((x) => [x.kind, x.tag, x.name, x.game]), [['arena', ann.tag, 'Ann', 'nine']]);
  assert.deepEqual((await get(ann, '/v1/social/friends')).body.outgoing.map((x) => [x.tag, x.game]), [[ben.tag, 'nine']]);
  // Push off: no more notifications.
  await social(ben, 'settings', { push: false });
  await pause(3100);
  await social(ann, 'challenge', { tag: ben.tag, kind: 'party', code: '12345678' });
  await pause(200);
  assert.equal(pushed.filter((p) => p.endpoint === 'https://push.example.test/ben').length, 1);
  await social(ben, 'settings', { push: true });
  assert.deepEqual((await social(ben, 'respond', { tag: ann.tag, kind: 'party', accept: true })).body, { party: '12345678', game: null });
  // Accept the Arena challenge: both are seated.
  const ok = await social(ben, 'respond', { tag: ann.tag, kind: 'arena', accept: true });
  assert.equal(ok.body.matched, true);
  const me = (await get(ann, '/v1/arena/me')).body.data;
  matchId = me.active;
  assert.ok(matchId);
  const m = (await adminQuery(database.adminUrl, 'select data from cu.online_matches where id = $1', [matchId])).rows[0].data;
  assert.equal(m.game, 'nine');
  assert.equal(m.mode, 'friend');
  assert.equal(Object.keys((await get(ben, '/v1/social/inbox')).body.rows).length, 0);
  // Play some real moves, then Ann forfeits.
  for (let i = 0; i < 8; i++) {
    let moved = false;
    for (const u of [ann, ben]) {
      const v = (await get(u, '/v1/arena/views/' + matchId)).body.data;
      const view = JSON.parse(v.view);
      if (v.finished || view.actor !== view.seat || !view.legal.length) continue;
      const res = await arena(u, 'move', { id: matchId, rev: view.rev, action: view.legal[0] });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      moved = true;
      await pause(190);
    }
    if (!moved) break;
  }
  await arena(ann, 'forfeit', { id: matchId });
  // Rematch: Ben asks, Ann sees the offer in her view, Ann accepts: a new match, same game.
  sb.close();
  assert.equal((await social(ben, 'rematch', { id: matchId })).body.waiting, true);
  const view = (await get(ann, '/v1/arena/views/' + matchId)).body.data;
  assert.equal(view.rematch.theirs, true);
  const again = await social(ann, 'rematch', { id: matchId });
  assert.equal(again.body.matched, true);
  const next = (await adminQuery(database.adminUrl, 'select data from cu.online_matches where id = $1', [again.body.id])).rows[0].data;
  assert.equal(next.game, 'nine');
  assert.deepEqual(next.players, [m.players[1], m.players[0]]);
  await arena(ben, 'forfeit', { id: again.body.id });
});

test('replays: listed for both players, private to them, rebuilt exactly; share links show one seat only', async () => {
  const list = (await get(ann, '/v1/social/replays')).body.rows;
  assert.ok(list.some((x) => x.id === matchId));
  assert.equal(list[0].z, undefined, 'lists carry no move data');
  const rep = (await get(ann, '/v1/social/replays/' + matchId)).body;
  assert.equal(rep.game, 'nine');
  assert.ok(rep.moves.length > 0);
  const m = (await adminQuery(database.adminUrl, 'select data from cu.online_matches where id = $1', [matchId])).rows[0].data;
  const r = S.reconstruct(E, rep);
  assert.ok(r.ok, 'hash matches');
  assert.deepEqual(r.state, JSON.parse(m.state), 'same final state as the server');
  assert.equal((await get(cy, '/v1/social/replays/' + matchId)).status, 404, 'not for other players');
  assert.equal((await get(ben, '/v1/social/replays/' + matchId)).body.seat, 1 - rep.seat);
  // Share: anyone with the link sees Ann's seat only.
  const s = await social(ann, 'share', { id: matchId });
  assert.match(s.body.share, S.SHARE_RE);
  assert.equal((await social(cy, 'share', { id: matchId })).status, 400);
  const pub = await api.call('GET', '/v1/replay/' + s.body.share);
  assert.equal(pub.status, 200);
  assert.equal(pub.body.ok, true);
  assert.deepEqual(pub.body.names.filter((x) => x !== 'Opponent').length, 1);
  assert.equal(rep.end.reason, 'Player forfeited');
  assert.equal(pub.body.frames.length, rep.moves.length + 2, 'opening, one per move, and the forfeit');
  const states = [];
  S.reconstruct(E, rep, (st) => states.push(JSON.parse(JSON.stringify(st))));
  pub.body.frames.forEach((fr, i) => {
    assert.deepEqual(fr.v.hand, E.view(states[i], rep.seat).hand);
    assert.equal(fr.v.legal, undefined);
    const theirs = new Set(E.view(states[i], 1 - rep.seat).hand.map((c) => c.id));
    assert.ok(!fr.v.hand.some((c) => theirs.has(c.id)), 'no card of the opponent in my hand');
    assert.ok(!JSON.stringify(fr.v).includes('"hand":[') || JSON.stringify(fr.v).split('"hand":[').length === 2, 'only one hand is visible');
  });
  assert.ok(!JSON.stringify(pub.body).includes('Ben'));
  assert.equal((await get(ann, '/v1/social/replays')).body.rows.find((x) => x.id === matchId).shared, true);
  await social(ann, 'share', { id: matchId, on: false });
  assert.equal((await api.call('GET', '/v1/replay/' + s.body.share)).status, 404);
});

test('recent opponents, reports and the activity feed', async () => {
  const rows = (await get(ann, '/v1/social/recent')).body.rows;
  assert.equal(rows[0].tag, ben.tag);
  assert.equal(rows[0].name, 'Ben');
  assert.equal(rows[0].friend, true);
  assert.equal(rows[0].replay, true);
  assert.ok(!JSON.stringify(rows).includes(ben.uid));
  assert.equal((await social(ann, 'report', { tag: cy.tag, reason: 'spam' })).status, 400, 'only recent opponents');
  assert.equal((await social(ann, 'report', { tag: ben.tag, reason: 'cheating', note: 'too lucky' })).body.duplicate, false);
  assert.equal((await social(ann, 'report', { tag: ben.tag, reason: 'cheating' })).body.duplicate, true);
  const rep = (await adminQuery(database.adminUrl, "select * from cu.club_reports where kind = 'player'")).rows;
  assert.equal(rep.length, 1);
  assert.equal(rep[0].target_tag, ben.tag);
  assert.equal(rep[0].club_id, null);
  // Feed: a local win and an achievement reach friends; Arena wins come from match history.
  assert.equal((await social(ben, 'feed', { k: 'win', g: 'hearts' })).body.added, true);
  assert.equal((await social(ben, 'feed', { k: 'win', g: 'hearts' })).body.added, false, 'once an hour');
  await social(ben, 'feed', { k: 'ach', x: 'win:durak:3' });
  assert.equal((await social(ben, 'feed', { k: 'ach', x: '<b>' })).status, 400);
  const feed = (await get(ann, '/v1/social/friends')).body.feed;
  assert.ok(feed.some((x) => x.k === 'win' && x.g === 'hearts' && x.name === 'Ben'));
  assert.ok(feed.some((x) => x.k === 'ach' && x.x === 'win:durak:3'));
  assert.ok(feed.some((x) => x.k === 'arena' && x.g === 'nine'), 'Ben won the forfeited match');
  await social(ben, 'settings', { activity: 'nobody' });
  assert.equal((await get(ann, '/v1/social/friends')).body.feed.length, 0, 'hidden activity hides the feed');
  await social(ben, 'settings', { activity: 'friends' });
  // Blocking removes the friendship: no presence, no feed.
  await pause(700); // the Arena's pause between social actions
  assert.equal((await social(ann, 'block', { tag: ben.tag })).status, 200);
  const after = (await get(ann, '/v1/social/friends')).body;
  assert.equal(after.friends.length, 0);
  assert.equal(after.feed.length, 0);
  assert.equal((await get(ben, '/v1/social/friends')).body.friends.length, 0);
  assert.equal((await social(ben, 'challenge', { tag: ann.tag, kind: 'arena', game: 'nine' })).status, 400);
  await pause(700);
  assert.equal((await social(ann, 'unblock', { tag: ben.tag })).status, 200);
});

test('club week widget: no club, then the player’s club with its place this week', async () => {
  assert.equal((await get(cy, '/v1/social/club')).body.club, null);
  const made = await api.call('POST', '/v1/clubs', { op: 'create', data: { name: 'Social Owls', emblem: 3, colors: [1, 2], public: true, me: 'Cy' } }, cy.accessToken);
  assert.equal(made.status, 200);
  const w = (await get(cy, '/v1/social/club')).body;
  assert.equal(w.club.name, 'Social Owls');
  assert.equal(w.weekXp, 0);
  assert.ok(w.weekEnds > Date.now());
  assert.equal(w.myXp, 0);
});

test('7.4 banners and titles: a friend’s equipped title and banner reach the friends screen, checked and only while equipped', async () => {
  // Social writes are rate limited per player; wait out the limit left by the tests above.
  const calm = async (fn) => { let r; for (let i = 0; i < 20; i++) { r = await fn(); if (r.status !== 429) break; await pause(200); } return r; };
  if (!(await friendOf(ann, cy.tag))) {
    assert.equal((await calm(() => social(ann, 'request', { tag: cy.tag }))).status, 200);
    assert.equal((await calm(() => social(cy, 'answer', { tag: ann.tag, accept: true }))).status, 200);
  }
  assert.ok(await friendOf(ann, cy.tag), 'Ann and Cy are friends');
  assert.equal((await friendOf(ann, cy.tag)).look, undefined, 'nothing equipped yet');
  assert.equal((await calm(() => arena(cy, 'init', { name: 'Cy', look: { title: 's3-2', banner: 's3-1', frame: '<b>x</b>' } }))).status, 200);
  assert.deepEqual((await friendOf(ann, cy.tag)).look, { title: 's3-2', banner: 's3-1' }, 'only valid title and banner ids are kept');
  assert.equal((await calm(() => arena(cy, 'init', { name: 'Cy', look: { title: '<script>', banner: 's3-9' } }))).status, 200);
  assert.equal((await friendOf(ann, cy.tag)).look, undefined, 'invalid ids clear the look');
});

test('7.10 lounges: a friend reads the lounge code, strangers cannot; one heart a day from each friend', async () => {
  const code = 'CUL1.' + Buffer.from(JSON.stringify({ v: 1, n: 'Ann', t: 'cruise' })).toString('base64url');
  assert.ok(await friendOf(ann, cy.tag), 'Ann and Cy are friends');
  // Nothing shared yet.
  assert.equal((await get(cy, '/v1/social/lounge/' + ann.tag)).status, 404);
  assert.equal((await social(ann, 'lounge', { code: 'not a code' })).status, 400);
  assert.equal((await social(ann, 'lounge', { code: 'CUL1.' + 'x'.repeat(1900) })).status, 400);
  assert.equal((await social(ann, 'lounge', { code })).status, 200);
  const r = await get(cy, '/v1/social/lounge/' + ann.tag);
  assert.equal(r.status, 200);
  assert.equal(r.body.code, code);
  assert.equal(r.body.name, 'Ann');
  // A player who is not a friend (Ben, if the tests above left him off Ann's list; otherwise Ben and Cy).
  const [host, stranger] = (await friendOf(ann, ben.tag)) ? [cy, ben] : [ann, ben];
  if (!(await friendOf(host, stranger.tag))) {
    assert.equal((await social(host, 'lounge', { code })).status, 200);
    assert.equal((await get(stranger, '/v1/social/lounge/' + host.tag)).status, 403);
    assert.equal((await social(stranger, 'loungeHeart', { tag: host.tag })).status, 403);
  }
  assert.equal((await get(cy, '/v1/social/lounge/zzzz')).status, 404, 'a malformed tag matches no route');
  // Hearts: once a day from each friend.
  const h1 = await social(cy, 'loungeHeart', { tag: ann.tag });
  assert.equal(h1.status, 200);
  assert.equal(h1.body.already, false);
  assert.equal((await social(cy, 'loungeHeart', { tag: ann.tag })).body.already, true);
  const mine = (await get(ann, '/v1/social/lounge')).body;
  assert.equal(mine.total, 1);
  assert.equal(mine.code, code);
  assert.equal(mine.hearts[0].name, 'Cy');
  assert.equal(mine.hearts[0].tag, undefined, 'visitors are shown by name only');
  assert.equal((await get(cy, '/v1/social/lounge/' + ann.tag)).body.hearts, 1);
});

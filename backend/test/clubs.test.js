'use strict';
// 7.0 player clubs on PostgreSQL: the service suite (clubs/service.test.cjs)
// against the real store, row-level security of the club tables, and the
// whole flow over HTTP (create, request, approve, chat, contribute, quest
// reward through the gift path, report, admin review, Arena credit).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { freshDatabase, adminQuery, startApi, verifiedUser, claims, Db } = require('./helpers');
const { createArenaStore } = require('../src/arena-store');
const { createClubStore } = require('../src/club-store');

let database, api, db, ann, ben, cy;
test.before(async () => {
  database = await freshDatabase();
  api = await startApi(database);
  db = new Db(database.apiUrl, { max: 20 });
  ann = await verifiedUser(api, 'club-ann@example.test');
  ben = await verifiedUser(api, 'club-ben@example.test');
  cy = await verifiedUser(api, 'club-cy@example.test');
});
test.after(async () => { await db.end(); await api.close(); await database.drop(); });

const econ = coins => ({ k: 'cu-economy-v1', v: JSON.stringify({ version: 1, coins, owned: [] }) });
const club = (tok, op, data = {}) => api.call('POST', '/v1/clubs', { op, data }, tok);
const get = (tok, p) => api.call('GET', p, undefined, tok);
const pause = ms => new Promise(r => setTimeout(r, ms));
const CLUB_TABLES = ['clubs', 'club_names', 'club_members', 'club_days', 'club_weeks', 'club_reports'];

test('row-level security: players and guests cannot read or write club tables', async () => {
  for (const t of CLUB_TABLES) {
    await assert.rejects(db.player(claims('mallory'), c => c.query(`select * from cu.${t}`)), /permission denied/, t);
    await assert.rejects(db.anon(c => c.query(`select * from cu.${t}`)), /permission denied/, t);
  }
  await assert.rejects(db.player(claims('mallory'), c => c.query("insert into cu.clubs(id, data) values ('00000000-0000-0000-0000-000000000000', '{}')")), /permission denied/);
  await assert.rejects(db.player(claims('mallory'), c => c.query("insert into cu.club_reports(reporter, club_id, kind, reason) values ('m', '00000000-0000-0000-0000-000000000000', 'club', 'spam')")), /permission denied/);
  // Club chat rooms are server-only too.
  await assert.rejects(db.player(claims('mallory'), c => c.query('select * from cu.arena_chat')), /permission denied/);
});

test('original club service suite passes on PostgreSQL (real store)', async t => {
  // Each case gets its own store over the shared database; club and member
  // documents are cleared between cases.
  const reset = () => adminQuery(database.adminUrl, 'truncate ' + CLUB_TABLES.map(x => 'cu.' + x).join(', ') + ", cu.online_tags, cu.online_players; delete from cu.arena_chat where room like 'club:%'");
  const file = path.join(__dirname, '../clubs/service.test.cjs');
  let src = fs.readFileSync(file, 'utf8');
  const marker = 'const st = new Store();';
  assert.ok(src.includes(marker), 'service.test.cjs layout changed');
  src = src.replace(marker, 'const st = globalThis.__cuClubStore();');
  globalThis.__cuClubStore = () => {
    const base = createClubStore(db, createArenaStore(db));
    const ready = reset();
    const st = { rewards: [], chat: null };
    for (const k of Object.keys(base)) st[k] = (...a) => ready.then(() => base[k](...a));
    // Rewards really go through cu.reward_grant; the suite looks at what was granted.
    st.transaction = fn => ready.then(() => base.transaction(tx => fn({ ...tx, reward: (...a) => { if (!st.rewards.some(x => x[4] === a[4])) st.rewards.push(a); tx.reward(...a); } })));
    Object.defineProperty(st, 'chat', { get: () => ({ length: st._chatCount }) });
    return st;
  };
  const cases = [];
  const m = new Module(file, module);
  m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file));
  const shim = id => (id === 'node:test' ? (name, fn) => cases.push([name, fn]) : m.require(id));
  new Function('require', 'module', 'exports', '__filename', '__dirname', src)(shim, m, m.exports, file, path.dirname(file));
  assert.ok(cases.length >= 11);
  // Cases that inspect the in-memory store's chat or report arrays run only in memory.
  const memoryOnly = /chat: members only|reports and moderation/;
  for (const [name, fn] of cases) if (!memoryOnly.test(name)) await t.test(name, fn);
});

test('over HTTP: private club, request, approval, contribution, quest reward, chat, report and admin review', async () => {
  await adminQuery(database.adminUrl, 'truncate ' + CLUB_TABLES.map(x => 'cu.' + x).join(', '));
  // Guests and unverified tokens are refused.
  assert.equal((await api.call('GET', '/v1/clubs/home')).status, 401);
  const made = await club(ann.accessToken, 'create', { name: 'Night Owls', desc: 'Late games', emblem: 5, colors: [1, 2], public: false, me: 'Ann' });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  const id = made.body.id;
  assert.equal((await club(cy.accessToken, 'create', { name: 'night owls', emblem: 1, colors: [0, 0], public: true })).status, 400);
  // Ben sees only the public part of the private club.
  const seen = (await get(ben.accessToken, '/v1/clubs/view/' + id)).body.data;
  assert.equal(seen.name, 'Night Owls'); assert.equal(seen.quests, undefined); assert.equal(seen.requests, undefined);
  assert.equal((await club(ben.accessToken, 'join', { id, me: 'Ben' })).body.requested, true);
  let home = (await get(ann.accessToken, '/v1/clubs/home')).body.data;
  assert.equal(home.club.requests.length, 1); assert.equal(home.club.requests[0].name, 'Ben');
  // A non-member can't answer it.
  assert.equal((await club(cy.accessToken, 'respond', { tag: home.club.requests[0].tag, accept: true })).status, 400);
  await pause(700);
  assert.equal((await club(ann.accessToken, 'respond', { tag: home.club.requests[0].tag, accept: true })).status, 200);
  home = (await get(ben.accessToken, '/v1/clubs/home')).body.data;
  assert.equal(home.club.role, 'member'); assert.equal(home.club.members.length, 2);
  // Chat: members only.
  assert.equal((await club(ben.accessToken, 'chat', { text: 'Hi owls!' })).status, 200);
  assert.equal((await get(cy.accessToken, '/v1/clubs/chat')).status, 403);
  const chat = (await get(ann.accessToken, '/v1/clubs/chat')).body.data.rows;
  assert.equal(chat.at(-1).text, 'Hi owls!'); assert.equal(chat.at(-1).uid, undefined, 'account ids are never sent');
  // Contribute matches: deduplicated; the daily match quest completes.
  const today = new Date().toISOString().slice(0, 10);
  const target = home.club.quests.day.find(q => q.id === 'd1').target;
  const e = Array.from({ length: target }, (_, i) => ({ i: 'solo:http-' + i, k: 'm', g: 'durak', w: 1, d: today }));
  const r = await club(ben.accessToken, 'contribute', { e: [...e, e[0]] });
  assert.equal(r.status, 200); assert.equal(r.body.counted, target);
  home = (await get(ben.accessToken, '/v1/clubs/home')).body.data;
  const d1 = home.club.quests.day.find(q => q.id === 'd1');
  assert.equal(d1.done, true); assert.equal(d1.mine, target); assert.equal(d1.claimable, true);
  assert.ok(home.club.xp > 0);
  // The quest reward is a server reward collected through the gift path, once.
  await api.call('PUT', '/v1/save', { items: [econ(100)], expectedRevision: null }, ben.accessToken);
  await pause(700);
  const claim = await club(ben.accessToken, 'claimQuest', { period: 'day', id: 'd1' });
  assert.equal(claim.status, 200); assert.equal(claim.body.stats.quests, 1);
  await pause(700);
  assert.equal((await club(ben.accessToken, 'claimQuest', { period: 'day', id: 'd1' })).status, 400);
  await pause(700);
  assert.equal((await club(ann.accessToken, 'claimQuest', { period: 'day', id: 'd1' })).status, 400, 'Ann did not help');
  const ids = (await get(ben.accessToken, '/v1/gifts/pending')).body.ids;
  assert.equal(ids.length, 1);
  const rev = (await get(ben.accessToken, '/v1/save')).body.revision;
  const got = (await api.call('POST', '/v1/gifts/' + encodeURIComponent(ids[0]) + '/claim', { expectedRevision: rev }, ben.accessToken)).body;
  assert.equal(got.received, d1.coins); assert.equal(got.reward, true); assert.deepEqual(got.owned, []);
  const again = await adminQuery(database.adminUrl, "select cu.reward_grant($1, 50, '{}', 'x', $2) r", [ben.user.uid, 'club-quest:day:' + today + ':d1:' + ben.user.uid]);
  assert.equal(again.rows[0].r, false);
  // Reports go to the admin queue; only administrators can read it.
  const rep = await club(ann.accessToken, 'report', { kind: 'message', club: id, id: chat.at(-1).id, reason: 'spam' });
  assert.equal(rep.status, 200, JSON.stringify(rep.body));
  assert.equal((await get(ann.accessToken, '/v1/clubs/reports')).status, 403);
  await adminQuery(database.adminUrl, 'insert into cu.admins(email) values ($1) on conflict do nothing', ['club-cy@example.test']);
  const queue = (await get(cy.accessToken, '/v1/clubs/reports')).body.rows;
  assert.equal(queue.length, 1); assert.equal(queue[0].excerpt, 'Hi owls!'); assert.equal(queue[0].club.name, 'Night Owls');
  assert.equal((await api.call('POST', '/v1/clubs/reports/' + queue[0].id, { action: 'removeMessage' }, cy.accessToken)).status, 200);
  assert.equal((await get(ann.accessToken, '/v1/clubs/chat')).body.data.rows.length, 0);
  assert.equal((await get(cy.accessToken, '/v1/clubs/reports')).body.rows.length, 0);
  // Leaderboards and search.
  const board = (await get(cy.accessToken, '/v1/clubs/board')).body.data;
  assert.equal(board.all[0].name, 'Night Owls'); assert.equal(board.weekly[0].name, 'Night Owls');
  assert.equal((await get(cy.accessToken, '/v1/clubs/list?q=owl')).body.data.rows.length, 1);
  assert.equal((await get(cy.accessToken, '/v1/clubs/list?f=open')).body.data.rows.length, 0);
  // Arena profile shows the club badge.
  await api.call('POST', '/v1/arena', { op: 'init', data: {} }, ann.accessToken);
  await api.call('POST', '/v1/arena', { op: 'init', data: {} }, cy.accessToken);
  const prof = (await get(cy.accessToken, '/v1/arena/profile/' + home.club.members.find(x => x.role === 'owner').tag)).body.data;
  assert.equal(prof.club.name, 'Night Owls'); assert.equal(prof.club.role, 'owner');
});

test('concurrent contributions from two members are all counted', async () => {
  await adminQuery(database.adminUrl, 'truncate ' + CLUB_TABLES.map(x => 'cu.' + x).join(', '));
  const a = await verifiedUser(api, 'cc-a@example.test'), b = await verifiedUser(api, 'cc-b@example.test');
  const id = (await club(a.accessToken, 'create', { name: 'Busy Bees', emblem: 2, colors: [3, 4], public: true })).body.id;
  assert.equal((await club(b.accessToken, 'join', { id })).status, 200);
  const today = new Date().toISOString().slice(0, 10);
  const batch = p => ({ e: Array.from({ length: 10 }, (_, i) => ({ i: 'solo:' + p + i, k: 'm', g: 'uno', w: 0, d: today })) });
  const [x, y] = await Promise.all([club(a.accessToken, 'contribute', batch('a')), club(b.accessToken, 'contribute', batch('b'))]);
  assert.equal(x.body.counted + y.body.counted, 20);
  const c = (await get(a.accessToken, '/v1/clubs/home')).body.data.club;
  assert.equal(c.stats.matches, 20);
});

// 7.0.1: a removed member stops getting the club's realtime notices (migration 016 + src/events.js).
test('realtime: a kicked member no longer receives the club topic', async () => {
  await adminQuery(database.adminUrl, 'truncate ' + CLUB_TABLES.map(x => 'cu.' + x).join(', '));
  const made = await club(ann.accessToken, 'create', { name: 'Kick Club', desc: '', emblem: 2, colors: [1, 2], public: true, me: 'Ann' });
  const id = made.body.id;
  assert.equal((await club(ben.accessToken, 'join', { id, me: 'Ben' })).status, 200);
  const events = [], ctrl = new AbortController();
  const res = await fetch(api.base + '/v1/events?topics=' + encodeURIComponent('club:' + id), { headers: { authorization: 'Bearer ' + ben.accessToken }, signal: ctrl.signal });
  assert.equal(res.status, 200);
  (async () => { const r = res.body.getReader(); let buf = ''; try { for (;;) { const { value, done } = await r.read(); if (done) break; buf += Buffer.from(value).toString(); let i; while ((i = buf.indexOf('\n\n')) >= 0) { const chunk = buf.slice(0, i); buf = buf.slice(i + 2); const ev = /event: (\w+)/.exec(chunk)?.[1], data = /data: (.*)/.exec(chunk)?.[1]; if (ev) events.push({ ev, data: data ? JSON.parse(data) : null }); } } } catch {} })();
  const waitFor = async (fn, ms = 3000) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await pause(25); } return false; };
  const clubNotices = () => events.filter(e => e.data && e.data.t === 'club' && e.data.id === id).length;
  try {
    assert.ok(await waitFor(() => events.some(e => e.ev === 'ready')));
    await pause(700);
    assert.equal((await club(ann.accessToken, 'edit', { desc: 'One' })).status, 200);
    assert.ok(await waitFor(() => clubNotices() >= 1), 'a member gets the club notice');
    const ben0 = (await get(ann.accessToken, '/v1/clubs/home')).body.data.club.members.find(x => x.name === 'Ben');
    await pause(700);
    assert.equal((await club(ann.accessToken, 'kick', { tag: ben0.tag })).status, 200);
    assert.ok(await waitFor(() => events.some(e => e.data && e.data.t === 'club' && e.data.id === null)), 'Ben is told his club changed');
    const before = clubNotices();
    await pause(700);
    assert.equal((await club(ann.accessToken, 'edit', { desc: 'Two' })).status, 200);
    await pause(600);
    assert.equal(clubNotices(), before, 'no more notices of the old club');
    assert.ok(!events.some(e => e.data && 'club' in e.data), 'the club id of a player notice is not sent');
    // rejoining before the stream reopens brings the club's notices back on the same stream
    assert.equal((await club(ben.accessToken, 'join', { id, me: 'Ben' })).status, 200);
    await pause(700);
    assert.equal((await club(ann.accessToken, 'edit', { desc: 'Three' })).status, 200);
    assert.ok(await waitFor(() => clubNotices() > before), 'notices again after rejoining');
  } finally { ctrl.abort(); }
});

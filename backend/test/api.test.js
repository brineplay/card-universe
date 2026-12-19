'use strict';
// Data endpoints over HTTP: cloud save compare-and-swap, game policy, party
// gifts, the Arena and the realtime change feed.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { freshDatabase, adminQuery, startApi, verifiedUser } = require('./helpers');

const econ = coins => ({ k: 'cu-economy-v1', v: JSON.stringify({ version: 1, coins }) });
let database, api, ann, ben;
test.before(async () => {
  database = await freshDatabase();
  api = await startApi(database);
  ann = await verifiedUser(api, 'ann@example.test');
  ben = await verifiedUser(api, 'ben@example.test');
});
test.after(async () => { await api.close(); await database.drop(); });

test('cloud save: create, compare-and-swap update, stale writes rejected', async () => {
  const t = ann.accessToken;
  assert.deepEqual((await api.call('GET', '/v1/save', undefined, t)).body, { exists: false });
  const c1 = await api.call('PUT', '/v1/save', { items: [econ(300)], expectedRevision: null }, t);
  assert.equal(c1.body.revision, 1);
  assert.equal((await api.call('PUT', '/v1/save', { items: [econ(1)], expectedRevision: null }, t)).status, 409, 'create twice');
  const u = await api.call('PUT', '/v1/save', { items: [econ(350)], expectedRevision: 1 }, t);
  assert.equal(u.body.revision, 2);
  const stale = await api.call('PUT', '/v1/save', { items: [econ(999)], expectedRevision: 1 }, t);
  assert.equal(stale.status, 409);
  assert.equal(stale.body.code, 'cu/conflict');
  const got = await api.call('GET', '/v1/save', undefined, t);
  assert.deepEqual(got.body.items, [econ(350)]);
  assert.equal(got.body.revision, 2);
  assert.equal((await api.call('GET', '/v1/save', undefined, ben.accessToken)).body.exists, false, 'Ben cannot see Ann');
  assert.equal((await api.call('PUT', '/v1/save', { items: [{ k: 'other', v: '1' }], expectedRevision: 2 }, t)).status, 400);
  assert.equal((await api.call('GET', '/v1/save')).status, 401);
});

test('game policy: public read, admin-only write', async () => {
  assert.deepEqual((await api.call('GET', '/v1/config')).body, {});
  const body = { daily: 'relaxed', weekly: 'challenge', rewardPercent: 150, announcement: 'Welcome back!' };
  assert.equal((await api.call('PUT', '/v1/config', body, ann.accessToken)).status, 403);
  await adminQuery(database.adminUrl, "insert into cu.admins(email) values ('ann@example.test')");
  const ok = await api.call('PUT', '/v1/config', body, ann.accessToken);
  assert.equal(ok.status, 200);
  const pub = (await api.call('GET', '/v1/config')).body;
  assert.equal(pub.announcement, 'Welcome back!');
  assert.equal(pub.rewardPercent, 150);
  await adminQuery(database.adminUrl, "delete from cu.admins where email = 'ann@example.test'");
});

test('party gift over HTTP: link, send, pending, claim once, status', async () => {
  await api.call('PUT', '/v1/save', { items: [econ(0)], expectedRevision: null }, ben.accessToken);
  const link = (await api.call('POST', '/v1/gift-links', { room: '87654321', seat: 'seat-ben', name: 'Ben' }, ben.accessToken)).body.id;
  const target = (await api.call('GET', '/v1/gift-links/' + link, undefined, ann.accessToken)).body;
  assert.equal(target.name, 'Ben');
  assert.match(target.uid, /^g_/);
  assert.equal((await api.call('GET', '/v1/gift-links/' + link, undefined, ben.accessToken)).status, 400, 'own link');
  const rev = (await api.call('GET', '/v1/save', undefined, ann.accessToken)).body.revision;
  const id = ann.user.uid + '_' + crypto.randomUUID();
  const sent = await api.call('POST', '/v1/gifts', { id, to: target.uid, amount: 50, mode: 'transfer', link, room: '87654321', seat: 'seat-ben', name: 'Ann', expectedRevision: rev }, ann.accessToken);
  assert.equal(sent.status, 200);
  assert.equal(JSON.parse(sent.body.items[0].v).coins, 300);
  assert.equal((await api.call('GET', '/v1/gifts/' + encodeURIComponent(id), undefined, ann.accessToken)).body.claimed, false);
  const pending = (await api.call('GET', '/v1/gifts/pending', undefined, ben.accessToken)).body.ids;
  assert.deepEqual(pending, [id]);
  const bRev = (await api.call('GET', '/v1/save', undefined, ben.accessToken)).body.revision;
  const claimed = await api.call('POST', '/v1/gifts/' + encodeURIComponent(id) + '/claim', { expectedRevision: bRev }, ben.accessToken);
  assert.equal(claimed.body.received, 50);
  const twice = await api.call('POST', '/v1/gifts/' + encodeURIComponent(id) + '/claim', { expectedRevision: claimed.body.revision }, ben.accessToken);
  assert.deepEqual(twice.body, { claimed: false });
  assert.equal(JSON.parse((await api.call('GET', '/v1/save', undefined, ben.accessToken)).body.items[0].v).coins, 50);
});

function listen(token, topics = '') {
  const events = [];
  const ctrl = new AbortController();
  const ready = fetch(api.base + '/v1/events' + (topics ? '?topics=' + encodeURIComponent(topics) : ''), { headers: { authorization: 'Bearer ' + token }, signal: ctrl.signal }).then(async res => {
    assert.equal(res.status, 200);
    const reader = res.body.getReader(); let buf = '';
    (async () => { try { for (;;) { const { value, done } = await reader.read(); if (done) break; buf += Buffer.from(value).toString(); let i; while ((i = buf.indexOf('\n\n')) >= 0) { const chunk = buf.slice(0, i); buf = buf.slice(i + 2); const ev = /event: (\w+)/.exec(chunk)?.[1]; const data = /data: (.*)/.exec(chunk)?.[1]; if (ev) events.push({ ev, data: data ? JSON.parse(data) : null }); } } } catch {} })();
  });
  return { events, ready, close: () => ctrl.abort() };
}
const waitFor = async (fn, ms = 3000) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await new Promise(r => setTimeout(r, 25)); } return false; };

test('Arena over HTTP with realtime notifications and private views', async () => {
  const a = listen(ann.accessToken), b = listen(ben.accessToken);
  await Promise.all([a.ready, b.ready]);
  await waitFor(() => a.events.some(e => e.ev === 'ready') && b.events.some(e => e.ev === 'ready'));
  assert.equal((await api.call('POST', '/v1/arena', { op: 'init', data: {} }, ann.accessToken)).status, 200);
  await api.call('POST', '/v1/arena', { op: 'init', data: {} }, ben.accessToken);
  assert.equal((await api.call('POST', '/v1/arena', { op: 'queue', data: { game: 'classic', mode: 'casual' } }, ann.accessToken)).body.waiting, true);
  assert.equal((await api.call('POST', '/v1/arena', { op: 'queue', data: { game: 'classic', mode: 'casual' } }, ben.accessToken)).body.matched, true);
  const me = (await api.call('GET', '/v1/arena/me', undefined, ann.accessToken)).body.data;
  assert.ok(me.active);
  assert.ok(await waitFor(() => a.events.some(e => e.data?.t === 'view' && e.data.id === me.active)), 'Ann is told her view changed');
  assert.ok(!a.events.some(e => e.data && e.data.u), 'events never carry the owner UID or data');
  const va = (await api.call('GET', '/v1/arena/views/' + me.active, undefined, ann.accessToken)).body;
  const vb = (await api.call('GET', '/v1/arena/views/' + me.active, undefined, ben.accessToken)).body;
  assert.ok(va.exists && vb.exists);
  const outsider = await verifiedUser(api, 'cy@example.test');
  assert.equal((await api.call('GET', '/v1/arena/views/' + me.active, undefined, outsider.accessToken)).body.exists, false);
  const bad = await api.call('POST', '/v1/arena', { op: 'move', data: { id: me.active, rev: 0, action: { type: 'fake' } } }, outsider.accessToken);
  assert.equal(bad.status, 403);
  assert.equal(bad.body.code, 'permission-denied');
  const seat = JSON.parse(va.data.view).actor === va.data.seat ? ann : ben;
  const other = seat === ann ? ben : ann;
  assert.equal((await api.call('POST', '/v1/arena', { op: 'forfeit', data: { id: me.active } }, other.accessToken)).status, 200);
  const hist = (await api.call('GET', '/v1/arena/history', undefined, seat.accessToken)).body.rows;
  assert.equal(hist[0].outcome, 'win');
  const season = new Date().toISOString().slice(0, 7);
  assert.equal((await api.call('GET', '/v1/arena/scores/' + season, undefined, seat.accessToken)).body.data.wins, 1);
  assert.equal((await api.call('POST', '/v1/arena', { op: 'x'.repeat(40) }, ann.accessToken)).status, 400);
  a.close(); b.close();
});

test('Arena chat, current matches and spectating over HTTP', async () => {
  const cy = await verifiedUser(api, 'chat-cy@example.test'), dee = await verifiedUser(api, 'chat-dee@example.test'), eve = await verifiedUser(api, 'chat-eve@example.test');
  for (const u of [cy, dee, eve]) await api.call('POST', '/v1/arena', { op: 'init', data: {} }, u.accessToken);
  const lobby = listen(eve.accessToken, 'arena'), plain = listen(dee.accessToken);
  await Promise.all([lobby.ready, plain.ready]);
  await waitFor(() => lobby.events.some(e => e.ev === 'ready') && plain.events.some(e => e.ev === 'ready'));

  // Lobby chat: sent, cleaned, listed with the sender's alias, pushed to 'arena' listeners only.
  const sent = await api.call('POST', '/v1/arena/chat/lobby', { text: '  good  game, what the fuck  ' }, cy.accessToken);
  assert.equal(sent.status, 200);
  assert.equal(sent.body.text, 'good game, what the f***');
  assert.ok(await waitFor(() => lobby.events.some(e => e.data?.t === 'chat' && e.data.id === 'lobby')), 'lobby listeners hear about chat');
  const rows = (await api.call('GET', '/v1/arena/chat/lobby', undefined, eve.accessToken)).body.data.rows;
  assert.equal(rows.at(-1).text, 'good game, what the f***');
  assert.match(rows.at(-1).name, /^Player [0-9A-F]{6}$/);
  assert.equal(rows.at(-1).mine, false);
  assert.equal(rows.at(-1).uid, undefined, 'no account ids in chat');
  assert.equal((await api.call('GET', '/v1/arena/chat/lobby', undefined, cy.accessToken)).body.data.rows.at(-1).mine, true);
  assert.equal((await api.call('POST', '/v1/arena/chat/lobby', { text: 'again' }, cy.accessToken)).status, 429, 'one message a second');
  assert.equal((await api.call('POST', '/v1/arena/chat/lobby', { text: 'join me at discord.gg/abc' }, dee.accessToken)).status, 400);
  assert.equal((await api.call('POST', '/v1/arena/chat/lobby', { text: '' }, dee.accessToken)).status, 400);
  assert.equal((await api.call('GET', '/v1/arena/chat/lobby')).status, 401);

  // Current matches: Cy waits at an open table; Eve sees it and joins that table.
  await api.call('POST', '/v1/arena', { op: 'queue', data: { game: 'eights', mode: 'casual' } }, cy.accessToken);
  assert.ok(await waitFor(() => lobby.events.some(e => e.data?.t === 'live')), 'a new open table is pushed to the lobby');
  let live = (await api.call('GET', '/v1/arena/live', undefined, eve.accessToken)).body.data;
  const table = live.open.find(x => x.game === 'eights');
  assert.ok(table && table.host && !table.mine);
  assert.equal((await api.call('POST', '/v1/arena', { op: 'queue', data: { game: 'eights', mode: 'casual', host: table.host } }, eve.accessToken)).body.matched, true);
  const id = (await api.call('GET', '/v1/arena/me', undefined, eve.accessToken)).body.data.active;
  live = (await api.call('GET', '/v1/arena/live', undefined, dee.accessToken)).body.data;
  assert.ok(live.live.some(x => x.id === id), 'the started table is listed for spectators');
  assert.ok(!live.open.some(x => x.game === 'eights'), 'and no longer open');

  // Dee watches: public view only, pushed on every move, and can use the table chat.
  const watcher = listen(dee.accessToken, 'match:' + id);
  await watcher.ready;
  await waitFor(() => watcher.events.some(e => e.ev === 'ready'));
  const spec = (await api.call('GET', '/v1/arena/watch/' + id, undefined, dee.accessToken)).body;
  assert.ok(spec.exists);
  const view = JSON.parse(spec.data.view);
  assert.equal(view.hand, undefined);
  assert.equal(view.legal, undefined);
  assert.equal(spec.data.players.length, 2);
  const seats = [cy, eve];
  let actorTok = null;
  for (const u of seats) { const v = (await api.call('GET', '/v1/arena/views/' + id, undefined, u.accessToken)).body.data; if (JSON.parse(v.view).actor === v.seat) actorTok = { u, v: JSON.parse(v.view) }; }
  assert.equal((await api.call('POST', '/v1/arena', { op: 'move', data: { id, rev: actorTok.v.rev, action: actorTok.v.legal[0] } }, actorTok.u.accessToken)).status, 200);
  assert.ok(await waitFor(() => watcher.events.some(e => e.data?.t === 'live' && e.data.id === id)), 'spectators hear about moves');
  assert.ok(!plain.events.some(e => e.data?.t === 'live' || e.data?.t === 'chat'), 'streams without topics get no public notices');
  assert.equal((await api.call('POST', '/v1/arena/chat/' + id, { text: 'nice play' }, dee.accessToken)).status, 200);
  assert.ok(await waitFor(() => watcher.events.some(e => e.data?.t === 'chat' && e.data.id === id)));
  assert.equal((await api.call('GET', '/v1/arena/chat/' + id, undefined, eve.accessToken)).body.data.rows.at(-1).text, 'nice play');
  assert.equal((await api.call('GET', '/v1/arena/watch/' + crypto.randomUUID(), undefined, dee.accessToken)).body.exists, false);
  await api.call('POST', '/v1/arena', { op: 'forfeit', data: { id } }, cy.accessToken);
  assert.ok(!(await api.call('GET', '/v1/arena/live', undefined, dee.accessToken)).body.data.live.some(x => x.id === id));
  lobby.close(); plain.close(); watcher.close();
});

test('the API asks search engines not to index it', async () => {
  const r = await fetch(api.base + '/robots.txt');
  assert.equal(r.status, 200);
  assert.doesNotMatch(await r.text(), /Disallow/, 'crawlers must be able to see the noindex header');
  const h = await fetch(api.base + '/v1/health');
  assert.equal(h.headers.get('x-robots-tag'), 'noindex, nofollow');
  const miss = await fetch(api.base + '/nope');
  assert.equal(miss.headers.get('x-robots-tag'), 'noindex, nofollow');
});

test('opening the API address or its favicon is not logged as a 404', async () => {
  const root = await fetch(api.base + '/');
  assert.equal(root.status, 200);
  assert.equal((await root.json()).ok, true);
  const icon = await fetch(api.base + '/favicon.ico');
  assert.equal(icon.status, 204);
  assert.equal((await fetch(api.base + '/nope')).status, 404);
});

test('every API answer carries the server clock, readable by the site', async () => {
  const before = Date.now();
  const r = await fetch(api.base + '/v1/health', { headers: { origin: 'http://127.0.0.1:5500' } });
  const t = Number(r.headers.get('x-server-time'));
  assert.ok(t >= before - 5 && t <= Date.now() + 5, 'server time ' + t);
  if (r.headers.get('access-control-allow-origin')) assert.match(r.headers.get('access-control-expose-headers') || '', /x-server-time/);
});

test('Arena shows players by their profile names, cleaned, and ranks have divisions', async () => {
  const x = await verifiedUser(api, 'namea@example.test'), y = await verifiedUser(api, 'nameb@example.test');
  const call = (u, op, data) => api.call('POST', '/v1/arena', { op, data }, u.accessToken);
  assert.equal((await call(x, 'init', { name: '  Restik\u202e\u0000  the   Great  ' })).status, 200);
  await call(x, 'queue', { game: 'eights', mode: 'casual', name: '  Restik\u202e\u0000  the   Great  ' });
  await call(y, 'queue', { game: 'eights', mode: 'casual', name: '' });
  const me = (await api.call('GET', '/v1/arena/me', undefined, y.accessToken)).body.data;
  const v = (await api.call('GET', '/v1/arena/views/' + me.active, undefined, y.accessToken)).body.data;
  assert.equal(v.players[1 - v.seat], 'Restik the Great');
  assert.match(v.players[v.seat], /^Player [0-9A-F]{6}$/);
  await call(y, 'forfeit', { id: me.active });
  const h = (await api.call('GET', '/v1/arena/history', undefined, y.accessToken)).body.rows;
  assert.equal(h[0].opponent, 'Restik the Great');
  const { rank } = require('../arena/service.cjs');
  assert.deepEqual([985, 1035, 1100, 1260, 1600].map(rank), ['Bronze I', 'Bronze II', 'Silver I', 'Gold I', 'Diamond I']);
});

test('cloud save patch: only changed keys, same compare-and-swap rule', async () => {
  const u = await verifiedUser(api, 'patch@example.test'), t = u.accessToken;
  const pref = v => ({ k: 'card-motion-mode', v });
  const c = await api.call('PUT', '/v1/save', { items: [econ(500), pref('full')], expectedRevision: null }, t);
  const p = await api.call('POST', '/v1/save/patch', { set: [econ(450)], remove: ['card-motion-mode'], expectedRevision: c.body.revision }, t);
  assert.equal(p.status, 200);
  const got = await api.call('GET', '/v1/save', undefined, t);
  assert.deepEqual(got.body.items, [econ(450)]);
  assert.equal(got.body.revision, p.body.revision);
  const stale = await api.call('POST', '/v1/save/patch', { set: [econ(1)], remove: [], expectedRevision: c.body.revision }, t);
  assert.equal(stale.status, 409);
  const reset = await api.call('POST', '/v1/save/patch', { set: [], remove: ['cu-economy-v1'], expectedRevision: p.body.revision }, t);
  assert.notEqual(reset.status, 200, 'the wallet guard still applies');
  const junk = await api.call('POST', '/v1/save/patch', { set: [{ k: 'not-allowed', v: 'x' }], remove: [], expectedRevision: p.body.revision }, t);
  assert.notEqual(junk.status, 200, 'the key allowlist still applies');
});

test('finding players, friend invite links and private messages over HTTP', async () => {
  // Ann and Ben from the first tests, plus Hal (sign-ups are rate limited per address).
  const fay = ann, gus = ben, hal = await verifiedUser(api, 'dm-hal@example.test');
  const arena = (u, op, data = {}) => api.call('POST', '/v1/arena', { op, data }, u.accessToken);
  await arena(fay, 'init', { name: 'Fay Wray' }); await arena(gus, 'init', { name: 'Gus' }); await arena(hal, 'init', { name: 'Hal' });
  const tagOf = async u => (await api.call('GET', '/v1/arena/me', undefined, u.accessToken)).body.data.tag;
  const [fayTag, gusTag, halTag] = [await tagOf(fay), await tagOf(gus), await tagOf(hal)];
  assert.match(fayTag, /^[0-9a-f]{12}$/);

  // Search by name: tag and name only.
  const found = await api.call('GET', '/v1/arena/players?q=' + encodeURIComponent('fay w'), undefined, gus.accessToken);
  assert.equal(found.status, 200);
  assert.deepEqual(found.body.rows.map(r => [r.name, r.tag]), [['Fay Wray', fayTag]]);
  assert.equal(JSON.stringify(found.body).includes('@'), false, 'no emails');
  assert.equal((await api.call('GET', '/v1/arena/players?q=f', undefined, gus.accessToken)).status, 400);
  assert.equal((await api.call('GET', '/v1/arena/players?q=fay')).status, 401);

  // Gus messages Fay, who has not added him: delivered, filtered, pushed to her.
  const feed = listen(fay.accessToken);
  await feed.ready; await waitFor(() => feed.events.some(e => e.ev === 'ready'));
  const sent = await api.call('POST', '/v1/dm/' + fayTag, { text: 'hi Fay, good  shit game' }, gus.accessToken);
  assert.equal(sent.status, 200);
  assert.equal(sent.body.text, 'hi Fay, good s*** game');
  assert.ok(await waitFor(() => feed.events.some(e => e.data?.t === 'dm')), 'the other player hears about the message');
  let list = (await api.call('GET', '/v1/dm', undefined, fay.accessToken)).body.data;
  assert.equal(list.unread, 1);
  assert.deepEqual([list.rows[0].name, list.rows[0].tag, list.rows[0].last.text, list.rows[0].unread], ['Gus', gusTag, 'hi Fay, good s*** game', 1]);
  const thread = (await api.call('GET', '/v1/dm/' + gusTag, undefined, fay.accessToken)).body.data;
  assert.equal(thread.peer.name, 'Gus'); assert.equal(thread.peer.friend, false); assert.equal(thread.peer.canSend, true);
  assert.equal(thread.rows.length, 1); assert.equal(thread.rows[0].mine, false);
  assert.equal((await api.call('GET', '/v1/dm', undefined, fay.accessToken)).body.data.unread, 0, 'reading marks it read');
  assert.equal((await api.call('POST', '/v1/dm/' + fayTag, { text: 'again' }, gus.accessToken)).status, 429, 'one message a second');
  assert.equal((await api.call('POST', '/v1/dm/' + gusTag, { text: 'call me 777 123 456' }, fay.accessToken)).status, 400, 'no phone numbers');
  assert.equal((await api.call('POST', '/v1/dm/' + gusTag, { text: 'see www.example.com' }, fay.accessToken)).status, 400, 'no links');
  assert.equal((await api.call('POST', '/v1/dm/' + fayTag, { text: 'hi me' }, fay.accessToken)).status, 400, 'not yourself');
  assert.equal((await api.call('POST', '/v1/dm/000000000000', { text: 'hello?' }, fay.accessToken)).status, 400);
  assert.equal((await api.call('GET', '/v1/dm/' + gusTag, undefined, hal.accessToken)).body.data.rows.length, 0, 'others never see the conversation');

  // Fay allows messages from friends only: Hal is stopped, Gus too until they are friends.
  await arena(fay, 'dmSetting', { who: 'friends' });
  const stopped = await api.call('POST', '/v1/dm/' + fayTag, { text: 'hello' }, hal.accessToken);
  assert.equal(stopped.status, 403); assert.match(stopped.body.message, /friends/);
  // Fay shares her invite link; Gus opens it and is her friend straight away.
  const link = (await arena(fay, 'friendLink')).body;
  assert.match(link.code, /^[2-9A-HJ-NP-Z]{6}$/);
  assert.equal((await arena(gus, 'friendLinkInfo', { code: link.code })).body.name, 'Fay Wray');
  assert.equal((await arena(gus, 'acceptFriendLink', { code: link.code })).body.added, true);
  await new Promise(r => setTimeout(r, 1100));
  assert.equal((await api.call('POST', '/v1/dm/' + fayTag, { text: 'thanks for the link' }, gus.accessToken)).status, 200);

  // Hal sends a friend request by tag; Fay blocks him: the request is gone and he cannot write.
  await new Promise(r => setTimeout(r, 700));
  await arena(hal, 'friendRequest', { tag: fayTag });
  assert.equal((await api.call('GET', '/v1/arena/me', undefined, fay.accessToken)).body.data.requests[0].tag, halTag);
  await arena(fay, 'block', { tag: halTag });
  assert.equal((await api.call('GET', '/v1/arena/me', undefined, fay.accessToken)).body.data.requests.length, 0);
  await arena(fay, 'dmSetting', { who: 'everyone' });
  assert.equal((await api.call('POST', '/v1/dm/' + fayTag, { text: 'please' }, hal.accessToken)).status, 403);
  feed.close();
});

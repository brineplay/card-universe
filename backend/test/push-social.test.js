'use strict';
// 7.2 notifications about people and new content: each device picks its types;
// messages, friend requests, game invitations and club news are queued with the
// change that causes them and sent a moment later only if they still matter;
// new quests around noon; season pass news; a device that signs out is unlinked.
const test = require('node:test');
const assert = require('node:assert/strict');
const { freshDatabase, adminQuery, startApi, verifiedUser } = require('./helpers');

const VAPID = { VAPID_PUBLIC_KEY: 'BPublicKeyForTestsOnly_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', VAPID_PRIVATE_KEY: 'private-test-key' };
const sub = n => ({ endpoint: 'https://push.example.test/' + n, keys: { p256dh: 'p256dh-key-of-device-' + n + '-xxxxxxxx', auth: 'auth-secret-' + n } });
const ALL = ['messages', 'friends', 'challenges', 'club', 'quests', 'season'];
const pause = ms => new Promise(r => setTimeout(r, ms));

let database, api, outbox = [], amy, bo, cat;
test.before(async () => {
  database = await freshDatabase();
  api = await startApi(database, { env: VAPID, pushSender: async (s, payload, opts) => { outbox.push({ endpoint: s.endpoint, opts, ...JSON.parse(payload) }); } });
  amy = await verifiedUser(api, 'push-amy@example.test');
  bo = await verifiedUser(api, 'push-bo@example.test');
  cat = await verifiedUser(api, 'push-cat@example.test');
});
test.after(async () => { await api.close(); await database.drop(); });

const arena = (u, op, data = {}) => api.call('POST', '/v1/arena', { op, data }, u.accessToken);
const tagOf = async u => (await api.call('GET', '/v1/arena/me', undefined, u.accessToken)).body.data.tag;
// Make every waiting notice due now, then run the worker once.
async function flush() {
  await adminQuery(database.adminUrl, 'update cu.push_outbox set due_at = now() where sent_at is null');
  return api.app.push.social();
}
const waiting = async () => (await adminQuery(database.adminUrl, 'select uid, topic, key, data from cu.push_outbox where sent_at is null order by id')).rows;
const mine = n => outbox.filter(m => m.endpoint === sub(n).endpoint);

test('devices choose their notification types; old app versions keep them; sign-out unlinks', async () => {
  const save = (n, body, tok) => api.call('POST', '/v1/push/subscribe', { subscription: sub(n), lang: 'en', tz: 0, ...body }, tok);
  assert.equal((await save('t1', { topics: ['messages', 'bogus', 'club'] }, amy.accessToken)).status, 200);
  let row = (await adminQuery(database.adminUrl, 'select uid, topics from cu.push_subscriptions where endpoint = $1', [sub('t1').endpoint])).rows[0];
  assert.deepEqual(row.topics, ['club', 'messages'], 'unknown types are dropped');
  assert.ok(row.uid, 'linked to the account');
  // An older app version (no topics, no token for a moment) changes nothing.
  assert.equal((await save('t1', {})).status, 200);
  row = (await adminQuery(database.adminUrl, 'select uid, topics from cu.push_subscriptions where endpoint = $1', [sub('t1').endpoint])).rows[0];
  assert.deepEqual(row.topics, ['club', 'messages']); assert.ok(row.uid);
  // Signing out says so: the device is no longer linked.
  assert.equal((await save('t1', { topics: ALL, signedOut: true })).status, 200);
  row = (await adminQuery(database.adminUrl, 'select uid, topics from cu.push_subscriptions where endpoint = $1', [sub('t1').endpoint])).rows[0];
  assert.equal(row.uid, null);
  assert.equal((await save('t1', { topics: 'messages' })).status, 400);
  await api.call('POST', '/v1/push/unsubscribe', { endpoint: sub('t1').endpoint });
});

test('private messages: one notification per burst, only while unread, never from a blocked player', async () => {
  outbox = [];
  await arena(amy, 'init', { name: 'Amy' }); await arena(bo, 'init', { name: 'Bo' }); await arena(cat, 'init', { name: 'Cat' });
  const [amyTag, boTag] = [await tagOf(amy), await tagOf(bo)];
  // Cat has no device with messages on: nothing is even queued for her.
  await api.call('POST', '/v1/push/subscribe', { subscription: sub('amy'), lang: 'de', tz: 60, topics: ALL }, amy.accessToken);
  await api.call('POST', '/v1/push/subscribe', { subscription: sub('bo'), lang: 'en', tz: 0, topics: ['friends'] }, bo.accessToken);

  assert.equal((await api.call('POST', '/v1/dm/' + amyTag, { text: 'hi Amy' }, bo.accessToken)).status, 200);
  await pause(1100);
  assert.equal((await api.call('POST', '/v1/dm/' + amyTag, { text: 'want a game?' }, bo.accessToken)).status, 200);
  assert.equal((await api.call('POST', '/v1/dm/' + boTag, { text: 'hey' }, amy.accessToken)).status, 200);
  let q = await waiting();
  assert.equal(q.length, 1, 'one waiting notice for Amy, none for Bo (messages off)');
  assert.equal(q[0].topic, 'messages');
  assert.equal(JSON.stringify(q[0].data).includes('want'), false, 'the queue keeps no message text');
  // Not due yet: nothing goes out.
  assert.equal((await api.app.push.social()).sent, 0);
  await flush();
  assert.equal(mine('amy').length, 1);
  const m = mine('amy')[0];
  assert.equal(m.title, 'Bo'); assert.equal(m.body, '2 neue Nachrichten');
  assert.equal(m.web_push, 8030, 'declarative web push');
  assert.equal(m.notification.navigate, 'https://play.example.test/cu/arena.html?dm=' + boTag + '#messages');
  assert.equal(m.notification.tag, 'cu-dm-' + boTag);
  assert.equal(m.opts.urgency, 'high');

  // Read before it is due: no notification.
  outbox = [];
  await pause(1100);
  await api.call('POST', '/v1/dm/' + amyTag, { text: 'still there?' }, bo.accessToken);
  await api.call('GET', '/v1/dm/' + boTag, undefined, amy.accessToken);
  await flush();
  assert.equal(outbox.length, 0, 'already read in the app');

  // A pause per sender: the next notice waits at least 45 s after the last one.
  await pause(1100);
  await api.call('POST', '/v1/dm/' + amyTag, { text: 'ok one more' }, bo.accessToken);
  const due = (await adminQuery(database.adminUrl, "select extract(epoch from due_at - now()) as s from cu.push_outbox where sent_at is null")).rows[0];
  assert.ok(Number(due.s) >= 15, 'not sooner than the delay');

  // Amy blocks Bo: his unread message never reaches her phone.
  await arena(amy, 'block', { tag: boTag });
  await flush();
  assert.equal(outbox.length, 0);
});

test('friend requests and acceptances; an answered request is not sent', async () => {
  outbox = [];
  await adminQuery(database.adminUrl, 'delete from cu.push_outbox');
  const [amyTag, catTag] = [await tagOf(amy), await tagOf(cat)];
  await pause(700);
  const ub = await arena(amy, 'unblock', { tag: await tagOf(bo) }); assert.equal(ub.status, 200, JSON.stringify(ub.body));
  await pause(700);
  // Cat asks Bo; Bo has friends notifications on (English).
  assert.equal((await arena(cat, 'friendRequest', { tag: await tagOf(bo) })).status, 200);
  await flush();
  assert.deepEqual(mine('bo').map(m => [m.title, m.body]), [['New friend request', 'Cat wants to be your friend.']]);
  assert.match(mine('bo')[0].url, /arena\.html#friends$/);
  // Bo accepts: Cat has no device, so nothing is queued for her.
  await pause(700);
  const me = (await api.call('GET', '/v1/arena/me', undefined, bo.accessToken)).body.data;
  assert.equal((await arena(bo, 'respondFriend', { uid: me.requests[0].uid, accept: true })).status, 200);
  assert.equal((await waiting()).length, 0);
  // Bo asks Amy; Amy accepts before the notice is due: the request notice is dropped,
  // and Bo hears that Amy accepted.
  await pause(700);
  const fr = await arena(bo, 'friendRequest', { tag: amyTag }); assert.equal(fr.status, 200, JSON.stringify(fr.body));
  await pause(700);
  const amyMe = (await api.call('GET', '/v1/arena/me', undefined, amy.accessToken)).body.data;
  await arena(amy, 'respondFriend', { uid: amyMe.requests[0].uid, accept: true });
  outbox = [];
  await flush();
  assert.equal(mine('amy').length, 0, 'the request was already answered');
  assert.deepEqual(mine('bo').map(m => m.body), ['Amy is now your friend.']);
  assert.ok(catTag);
});

test('a friend challenges you to a game; an answered invitation is not sent', async () => {
  outbox = [];
  await adminQuery(database.adminUrl, 'delete from cu.push_outbox');
  await pause(700);
  const [amyTag, boTag] = [await tagOf(amy), await tagOf(bo)];
  const friendUid = async (u, tag) => (await api.call('GET', '/v1/arena/me', undefined, u.accessToken)).body.data.friends.find(f => f.tag === tag).uid;
  const amyUid = await friendUid(bo, amyTag), boUid = await friendUid(amy, boTag);
  assert.equal((await arena(bo, 'invite', { uid: amyUid, game: 'eights' })).status, 200);
  await flush();
  assert.deepEqual(mine('amy').map(m => [m.title, m.body]), [['Bo fordert dich heraus', 'Bo lädt dich zu Verrückte Achten ein. Die Einladung gilt 10 Minuten.']]);
  assert.ok(mine('amy')[0].opts.ttl <= 600, 'the push service drops it once the invitation expired');
  assert.equal(mine('amy')[0].opts.urgency, 'high');
  // Answered before it was due: nothing.
  outbox = [];
  await pause(700);
  assert.equal((await arena(amy, 'respondInvite', { uid: boUid, accept: false })).status, 200);
  await pause(700);
  assert.equal((await arena(bo, 'invite', { uid: amyUid, game: 'fish' })).status, 200);
  await pause(700);
  assert.equal((await arena(amy, 'respondInvite', { uid: boUid, accept: false })).status, 200);
  await flush();
  assert.equal(mine('amy').length, 0);
});

test('club news: requests for leaders, acceptance, and a clubmate finishing a club quest', async () => {
  outbox = [];
  await adminQuery(database.adminUrl, 'delete from cu.push_outbox');
  await api.call('POST', '/v1/push/subscribe', { subscription: sub('bo'), lang: 'en', tz: 0, topics: ['friends', 'club'] }, bo.accessToken);
  const club = (u, op, data = {}) => api.call('POST', '/v1/clubs', { op, data }, u.accessToken);
  const made = await club(bo, 'create', { name: 'Push Pals', emblem: 3, colors: [1, 2], public: false, me: 'Bo' });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  await pause(700);
  assert.equal((await club(amy, 'join', { id: made.body.id, me: 'Amy' })).body.requested, true);
  await flush();
  assert.deepEqual(mine('bo').map(m => [m.title, m.body]), [['Request to join Push Pals', 'Amy wants to join your club.']]);
  await pause(700);
  const home = (await api.call('GET', '/v1/clubs/home', undefined, bo.accessToken)).body.data;
  assert.equal((await club(bo, 'respond', { tag: home.club.requests[0].tag, accept: true })).status, 200);
  await flush();
  assert.deepEqual(mine('amy').map(m => [m.title, m.body]), [['Willkommen bei Push Pals', 'Deine Beitrittsanfrage wurde angenommen.']]);
  // Amy finishes the daily match quest: Bo (who did not help) hears about it.
  outbox = [];
  const today = new Date().toISOString().slice(0, 10);
  const target = home.club.quests.day.find(q => q.id === 'd1').target;
  await pause(700);
  const e = Array.from({ length: target }, (_, i) => ({ i: 'solo:push-' + i, k: 'm', g: 'durak', w: 0, d: today }));
  assert.equal((await club(amy, 'contribute', { e })).status, 200);
  await flush();
  const quest = mine('bo').filter(m => m.title === 'Club quest complete');
  assert.ok(quest.length >= 1);
  assert.equal(quest[0].body, 'Amy finished a Push Pals quest. Help with the next one to earn coins.');
  assert.match(quest[0].url, /clubs\.html#quests$/);
  assert.equal(mine('amy').some(m => m.title === 'Club quest complete'), false, 'not to the player who finished it');
});

test('new quests around noon once a UTC day; season pass news', async () => {
  outbox = [];
  await adminQuery(database.adminUrl, 'delete from cu.push_subscriptions');
  await api.call('POST', '/v1/push/subscribe', { subscription: sub('q-guest'), lang: 'fr', tz: 0, daily: false, weekend: false, topics: ['quests', 'season'] });
  await api.call('POST', '/v1/push/subscribe', { subscription: sub('q-far'), lang: 'en', tz: 600, daily: false, weekend: false, topics: ['quests'] });
  const tick = t => api.app.push.tick(Date.parse(t));
  const titles = n => mine(n).map(m => m.title);
  await tick('2027-01-13T00:30:00Z'); // a Wednesday; quests changed 30 minutes ago
  assert.deepEqual(outbox, [], 'not in the first hour after the change');
  await tick('2027-01-13T10:00:00Z'); // 20:00 in UTC+10, 10:00 in UTC
  assert.deepEqual(titles('q-far'), ['New quests are ready']); assert.deepEqual(titles('q-guest'), []);
  await tick('2027-01-13T12:30:00Z');
  assert.deepEqual(titles('q-guest'), ['De nouvelles quêtes sont prêtes']);
  assert.equal(mine('q-far').length, 1, 'once a day');
  await tick('2027-01-13T13:30:00Z');
  assert.equal(outbox.length, 2);
  await tick('2027-01-18T12:30:00Z'); // Monday: weekly quests too
  assert.match(mine('q-guest').at(-1).body, /semaine/);

  // Season 2 starts 1 March 2027 (UTC): from noon on the device's clock, once.
  outbox = [];
  await tick('2027-03-01T12:30:00Z');
  await tick('2027-03-01T13:30:00Z');
  const started = mine('q-guest').filter(m => m.tag === 'cu-season');
  assert.deepEqual(started.map(m => m.title), ['Une nouvelle saison commence']);
  assert.match(started[0].url, /pass\.html$/);
  // It ends 1 May: about three days before, from 18:00.
  outbox = [];
  await tick('2027-04-26T18:30:00Z');
  assert.equal(mine('q-guest').filter(m => m.tag === 'cu-season').length, 0, 'too early');
  await tick('2027-04-27T18:30:00Z');
  await tick('2027-04-27T19:30:00Z');
  assert.deepEqual(mine('q-guest').filter(m => m.tag === 'cu-season').map(m => m.title), ['La saison se termine dans 3 jours']);
});

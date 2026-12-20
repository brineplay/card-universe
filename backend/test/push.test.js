'use strict';
// Reminder notifications: devices subscribe as guests or signed in; the worker sends
// the daily reminder at 18:00 on the device's clock (skipped once today's reward is
// claimed in the cloud save) and the weekend cup reminder 10 minutes before the cup.
const test = require('node:test');
const assert = require('node:assert/strict');
const { freshDatabase, startApi, verifiedUser } = require('./helpers');

const VAPID = { VAPID_PUBLIC_KEY: 'BPublicKeyForTestsOnly_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', VAPID_PRIVATE_KEY: 'private-test-key' };
const sub = n => ({ endpoint: 'https://push.example.test/' + n, keys: { p256dh: 'p256dh-key-of-device-' + n + '-xxxxxxxx', auth: 'auth-secret-' + n } });
const econ = last => ({ k: 'cu-economy-v1', v: JSON.stringify({ version: 1, coins: 300, login: { last, streak: 1 } }) });

let database, api, outbox = [], gone = new Set();
test.before(async () => {
  database = await freshDatabase();
  api = await startApi(database, {
    env: VAPID,
    pushSender: async (s, payload) => {
      if (gone.has(s.endpoint)) { const e = new Error('gone'); e.statusCode = 410; throw e; }
      outbox.push({ endpoint: s.endpoint, ...JSON.parse(payload) });
    },
  });
});
test.after(async () => { await api.close(); await database.drop(); });

test('the site can read the public key; a device subscribes and unsubscribes', async () => {
  const k = await api.call('GET', '/v1/push/key');
  assert.deepEqual(k.body, { enabled: true, publicKey: VAPID.VAPID_PUBLIC_KEY });
  assert.equal((await api.call('POST', '/v1/push/subscribe', { subscription: { endpoint: 'http://insecure.example/x', keys: { p256dh: 'p256dh-key-of-device-x-xxxxxxxx', auth: 'auth-secret-x' } } })).status, 400);
  assert.equal((await api.call('POST', '/v1/push/subscribe', { subscription: {} })).status, 400);
  assert.equal((await api.call('POST', '/v1/push/subscribe', { subscription: sub('a'), lang: 'de', tz: 60 })).status, 200);
  assert.equal((await api.call('POST', '/v1/push/unsubscribe', { endpoint: sub('a').endpoint })).status, 200);
});

test('daily reminder: 18:00 local, once a day, skipped when the reward is already claimed', async () => {
  outbox = [];
  const user = await verifiedUser(api, 'pushy@example.test');
  const day = '2026-12-16'; // a Wednesday
  await api.call('PUT', '/v1/save', { items: [econ('2026-12-15')], expectedRevision: null }, user.accessToken);
  await api.call('POST', '/v1/push/subscribe', { subscription: sub('guest'), lang: 'fr', tz: 0 });
  await api.call('POST', '/v1/push/subscribe', { subscription: sub('player'), lang: 'ru', tz: -300 }, user.accessToken);
  await api.call('POST', '/v1/push/subscribe', { subscription: sub('off'), daily: false, weekend: false, tz: 0 });

  await api.app.push.tick(Date.parse(day + 'T17:30:00Z'));
  assert.equal(outbox.length, 0, 'nobody is at 18:00 yet');
  await api.app.push.tick(Date.parse(day + 'T18:05:00Z'));
  assert.deepEqual(outbox.map(m => m.endpoint), [sub('guest').endpoint]);
  assert.equal(outbox[0].title, 'Votre récompense du jour est prête');
  assert.match(outbox[0].url, /index\.html$/);
  await api.app.push.tick(Date.parse(day + 'T18:40:00Z'));
  assert.equal(outbox.length, 1, 'only once a day');

  // 18:00 in UTC-5 is 23:00 UTC; the player has not claimed today's reward.
  await api.app.push.tick(Date.parse(day + 'T23:10:00Z'));
  assert.deepEqual(outbox.map(m => m.endpoint).slice(1), [sub('player').endpoint]);
  assert.equal(outbox[1].title, 'Ежедневная награда ждёт');

  // Next day the player claims first: no reminder for them.
  const save = await api.call('GET', '/v1/save', undefined, user.accessToken);
  await api.call('PUT', '/v1/save', { items: [econ('2026-12-17')], expectedRevision: save.body.revision }, user.accessToken);
  outbox = [];
  await api.app.push.tick(Date.parse('2026-12-17T23:10:00Z'));
  assert.equal(outbox.length, 0);
});

test('weekend cup reminder 10 minutes before, once per cup; dead subscriptions are removed', async () => {
  outbox = [];
  gone.add(sub('guest').endpoint);
  const sat = Date.parse('2026-12-19T18:00:00Z');
  await api.app.push.tick(sat - 30 * 60000);
  assert.equal(outbox.length, 0, 'too early');
  await api.app.push.tick(sat - 8 * 60000);
  assert.deepEqual(outbox.map(m => m.endpoint).sort(), [sub('player').endpoint]);
  assert.equal(outbox[0].title, 'Скоро кубок выходного дня');
  assert.match(outbox[0].url, /arena\.html#weekend$/);
  await api.app.push.tick(sat - 4 * 60000);
  assert.equal(outbox.length, 1, 'once per cup');
  // The guest's subscription answered 410 Gone, so it was dropped.
  gone.clear();
  await api.app.push.tick(sat + 86400000 - 5 * 60000);
  assert.deepEqual(outbox.slice(1).map(m => m.endpoint), [sub('player').endpoint]);
});

test('without VAPID keys reminders are off', async () => {
  const db2 = await freshDatabase();
  const off = await startApi(db2);
  try {
    assert.deepEqual((await off.call('GET', '/v1/push/key')).body, { enabled: false, publicKey: null });
    assert.equal((await off.call('POST', '/v1/push/subscribe', { subscription: sub('z') })).status, 400);
  } finally { await off.close(); await db2.drop(); }
});

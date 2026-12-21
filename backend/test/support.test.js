'use strict';
// 7.4 support center: feedback and bug reports from guests and signed-in
// players, the spam checks and rate limits, who can see which report, and the
// administrators' queue (reply, close, reopen, delete) with the reply
// notification on the player's phone.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { freshDatabase, adminQuery, startApi, verifiedUser, claims, Db } = require('./helpers');
const { cleanText } = require('../src/support');

const VAPID = { VAPID_PUBLIC_KEY: 'BPublicKeyForTestsOnly_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', VAPID_PRIVATE_KEY: 'private-test-key' };
const key = () => crypto.randomBytes(32).toString('hex');
let database, api, db, outbox = [], ann, ben, boss, ipN = 0;

test.before(async () => {
  database = await freshDatabase();
  api = await startApi(database, { env: { ...VAPID, TRUST_PROXY: '1' }, pushSender: async (s, payload) => { outbox.push({ endpoint: s.endpoint, ...JSON.parse(payload) }); } });
  db = new Db(database.apiUrl);
  ann = await verifiedUser(api, 'support-ann@example.test');
  ben = await verifiedUser(api, 'support-ben@example.test');
  boss = await verifiedUser(api, 'support-boss@example.test');
  await adminQuery(database.adminUrl, 'insert into cu.admins(email) values ($1) on conflict do nothing', ['support-boss@example.test']);
});
test.after(async () => { await db.end(); await api.close(); await database.drop(); });

// Every test client gets its own address unless it says otherwise (per-address limits are in memory).
const as = (token, ip = '10.0.0.' + (++ipN % 250)) => ({
  report: body => api.call('POST', '/v1/support/reports', { kind: 'bug', category: 'games', ...body }, token, { 'x-real-ip': ip }),
  mine: device => api.call('POST', '/v1/support/mine', { device }, token, { 'x-real-ip': ip }),
  unread: device => api.call('POST', '/v1/support/unread', { device }, token, { 'x-real-ip': ip }),
  act: (id, what, body) => api.call('POST', `/v1/support/reports/${id}/${what}`, body, token, { 'x-real-ip': ip }),
});
const admin = {
  list: (view, tok = boss.accessToken) => api.call('GET', '/v1/support/admin' + (view ? '?view=' + view : ''), undefined, tok),
  act: (id, body, tok = boss.accessToken) => api.call('POST', '/v1/support/admin/' + id, body, tok),
};

test('row-level security: players and guests cannot read or write the support tables', async () => {
  for (const t of ['support_reports', 'support_messages']) {
    await assert.rejects(db.player(claims('mallory'), c => c.query(`select * from cu.${t}`)), /permission denied/, t);
    await assert.rejects(db.anon(c => c.query(`select * from cu.${t}`)), /permission denied/, t);
  }
  await assert.rejects(db.player(claims('mallory'), c => c.query("insert into cu.support_reports(uid, kind, category, body_key) values ('m', 'bug', 'games', repeat('a', 64))")), /permission denied/);
});

test('text checks: letters, no emails, phone numbers or outside links, own site allowed, no floods', () => {
  assert.ok(cleanText('short').error);
  assert.ok(cleanText('1234567890 12').error, 'needs letters');
  assert.match(cleanText('mail me at someone@example.com please').error, /email/);
  assert.match(cleanText('call me on +1 415 555 0100 thanks').error, /phone/);
  assert.match(cleanText('look at spam-site.xyz for free coins').error, /Links/);
  assert.match(cleanText('join my discord server for help').error, /Links/);
  assert.match(cleanText('see https://example.org/page it explains').error, /Links/);
  assert.match(cleanText('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa').error, /own words/);
  assert.ok(cleanText('x'.repeat(2001)).error);
  // Bug reports talk about numbers, versions, pages and our own site.
  for (const ok of ['I had 12500 coins and lost 3000 after match 2 of 3 in Durak.', 'On https://carduniverse.app/party.html the 7.2.0 seat 4 is empty.', 'Version 7.2.0 on iOS 17.4: the Arena timer shows 0:00.'])
    assert.equal(cleanText(ok).error, undefined, ok);
  assert.equal(cleanText('  first line\r\n\r\n\r\n\r\nsecond\u0000 line  ').text, 'first line\n\nsecond line');
});

test('a guest sends a bug report and finds it again only from the same device', async () => {
  const dev = key(), other = key(), g = as(null);
  const r = await g.report({ device: dev, text: 'The UNO draw pile froze after a +4 in a 3-player match.', info: { app: '7.2.0', browser: 'Chrome 131', os: 'Android 14', device: 'phone', screen: '390x844', page: 'uno.html', lang: 'en', mode: 'installed' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const rep = r.body.report;
  assert.equal(rep.kind, 'bug'); assert.equal(rep.status, 'open'); assert.equal(rep.waiting, 'team');
  assert.equal(rep.messages.length, 1); assert.equal(rep.messages[0].team, false);
  assert.equal(rep.info.os, 'Android 14');
  // Stored: the device key's hash only, no address, no account.
  const row = (await adminQuery(database.adminUrl, 'select uid, device from cu.support_reports where id = $1', [rep.id])).rows[0];
  assert.equal(row.uid, null); assert.notEqual(row.device, dev); assert.match(row.device, /^[0-9a-f]{64}$/);

  assert.equal((await g.mine(dev)).body.rows.length, 1);
  assert.equal((await g.mine(other)).body.rows.length, 0, 'another device sees nothing');
  assert.equal((await as(null).act(rep.id, 'reply', { device: other, text: 'Adding more details here.' })).status, 404);
  assert.equal((await as(null).act(rep.id, 'close', { device: other })).status, 404);
  assert.equal((await g.mine()).status, 401, 'no account and no device key');
  assert.equal((await g.mine('not-a-key')).status, 400);
});

test('bad input is refused with a clear message', async () => {
  const dev = key(), g = as(null);
  const cases = [
    [{ kind: 'rant' }, /bug report or feedback/], [{ category: 'cats' }, /about/], [{ device: 'abc' }, /device key/],
    [{ text: 'hi' }, /at least 10/], [{ info: { email: 'x' } }, /device info/], [{ info: { page: 'https://evil.example/' } }, /device info/],
    [{ info: { os: '<script>' } }, /device info/], [{ info: 'phone' }, /device info/],
  ];
  for (const [body, re] of cases) {
    const r = await g.report({ device: dev, text: 'The shop button does nothing on my phone.', ...body });
    assert.equal(r.status, 400, JSON.stringify(body)); assert.match(r.body.message, re);
  }
  assert.equal((await g.report({ text: 'The shop button does nothing on my phone.' })).status, 400, 'guests need a device key');
});

test('spam protection: hidden field, duplicates, per-reporter and per-address limits, guest flood cap', async () => {
  // The hidden field: answered as if it worked, nothing stored.
  const before = (await adminQuery(database.adminUrl, 'select count(*)::int as n from cu.support_reports')).rows[0].n;
  const bot = await as(null).report({ device: key(), text: 'Buy cheap coins now, best offer in town!', website: 'http://spam' });
  assert.equal(bot.status, 200); assert.equal(bot.body.report, null);
  assert.equal((await adminQuery(database.adminUrl, 'select count(*)::int as n from cu.support_reports')).rows[0].n, before);

  // Duplicates (same text, any spacing or case) and three reports an hour per reporter.
  const dev = key(), g = as(null);
  assert.equal((await g.report({ device: dev, text: 'Hearts: the queen of spades scored twice.' })).status, 200);
  const dup = await g.report({ device: dev, text: '  hearts:  the QUEEN of spades scored twice. ' });
  assert.equal(dup.status, 409); assert.match(dup.body.message, /already sent/);
  assert.equal((await g.report({ device: dev, kind: 'feedback', category: 'app', text: 'Please add a dark green table.' })).status, 200);
  assert.equal((await g.report({ device: dev, kind: 'feedback', category: 'shop', text: 'More card backs would be great.' })).status, 200);
  const fourth = await g.report({ device: dev, text: 'Spades: bots bid nil too often.' });
  assert.equal(fourth.status, 429); assert.match(fourth.body.message, /an hour/);

  // At most five open reports: closing one makes room.
  const acct = { report: b => as(ann.accessToken).report(b), act: (...a) => as(ann.accessToken).act(...a) };
  const ids = [];
  for (let i = 0; i < 5; i++) {
    await adminQuery(database.adminUrl, "update cu.support_reports set created_at = created_at - interval '2 hours' where uid is not null");
    const r = await acct.report({ text: 'Account report number ' + 'abcde'[i] + ' about my cloud save.' });
    assert.equal(r.status, 200, JSON.stringify(r.body)); ids.push(r.body.report.id);
  }
  await adminQuery(database.adminUrl, "update cu.support_reports set created_at = created_at - interval '2 hours' where uid is not null");
  const sixth = await acct.report({ text: 'One more about my cloud save please.' });
  assert.equal(sixth.status, 429); assert.match(sixth.body.message, /5 open reports/);
  assert.equal((await acct.act(ids[0], 'close', {})).status, 200);
  const again = await acct.report({ text: "One more about my cloud save please." }); assert.equal(again.status, 200, JSON.stringify(again.body));

  // One address, many devices: six new reports an hour.
  const ip = '10.9.9.9';
  for (let i = 0; i < 6; i++) assert.equal((await as(null, ip).report({ device: key(), text: 'Same address report ' + 'abcdef'[i] + ' here.' })).status, 200);
  const seventh = await as(null, ip).report({ device: key(), text: 'Same address report g here.' });
  assert.equal(seventh.status, 429);

  // A flood of guest reports closes guest reports for a while; signed-in players still get through.
  await adminQuery(database.adminUrl, `insert into cu.support_reports(device, kind, category, body_key)
    select encode(sha256(convert_to('flood' || i, 'UTF8')), 'hex'), 'bug', 'other', encode(sha256(convert_to('b' || i, 'UTF8')), 'hex') from generate_series(1, 100) i`);
  const flooded = await as(null).report({ device: key(), text: 'Solitaire: the undo button is missing.' });
  assert.equal(flooded.status, 429); assert.match(flooded.body.message, /sign in/);
  assert.equal((await as(ben.accessToken).report({ text: 'Solitaire: the undo button is missing.' })).status, 200);
  await adminQuery(database.adminUrl, "delete from cu.support_reports where body_key in (select encode(sha256(convert_to('b' || i, 'UTF8')), 'hex') from generate_series(1, 100) i)");
});

test('signed-in reports belong to the account; earlier guest reports from the device show too, never the other way round', async () => {
  const dev = key();
  const guest = await as(null).report({ device: dev, category: 'online', text: 'Arena queue never finds a match at night.' });
  assert.equal(guest.status, 200);
  const signed = await as(ben.accessToken).report({ device: dev, category: 'account', text: 'My passkey stopped working on my laptop.' });
  assert.equal(signed.status, 200);
  const row = (await adminQuery(database.adminUrl, 'select uid, device from cu.support_reports where id = $1', [signed.body.report.id])).rows[0];
  assert.ok(row.uid); assert.equal(row.device, null, 'a signed-in report is not tied to the device');

  const benView = (await as(ben.accessToken).mine(dev)).body.rows.map(r => r.id);
  assert.ok(benView.includes(guest.body.report.id) && benView.includes(signed.body.report.id));
  const guestView = (await as(null).mine(dev)).body.rows.map(r => r.id);
  assert.ok(guestView.includes(guest.body.report.id));
  assert.ok(!guestView.includes(signed.body.report.id), 'a shared device after sign-out does not show the account’s reports');
  const annView = (await as(ann.accessToken).mine(key())).body.rows.map(r => r.id);
  assert.ok(!annView.includes(signed.body.report.id), 'other accounts never see it');
  assert.equal((await as(ann.accessToken).act(signed.body.report.id, 'reply', { text: 'Not my report at all here.' })).status, 404);
});

test('administrators: queue, reply with a phone notification, follow-ups, close, reopen and delete', async () => {
  // Ben has message notifications on, in German.
  const sub = { endpoint: 'https://push.example.test/ben', keys: { p256dh: 'p256dh-key-of-device-ben-xxxxxxxx', auth: 'auth-secret-ben' } };
  assert.equal((await api.call('POST', '/v1/push/subscribe', { subscription: sub, lang: 'de', tz: 60, topics: ['messages'] }, ben.accessToken)).status, 200);
  const B = as(ben.accessToken);
  const r = await B.report({ kind: 'feedback', category: 'coach', text: 'Coach Max lessons are great, more Bridge please!' });
  assert.equal(r.status, 200);
  const id = r.body.report.id;

  // Only administrators.
  assert.equal((await admin.list('waiting', ann.accessToken)).status, 403);
  assert.equal((await admin.act(id, { action: 'reply', text: 'hi' }, ann.accessToken)).status, 403);
  assert.equal((await api.call('GET', '/v1/support/admin')).status, 401);

  let q = await admin.list('waiting');
  assert.equal(q.status, 200);
  const item = q.body.rows.find(x => x.id === id);
  assert.ok(item, 'new reports wait for the team');
  assert.equal(item.reporter.signedIn, true); assert.match(item.reporter.tag, /^[0-9a-f]{12}$/);
  assert.equal(JSON.stringify(item).includes('support-ben@example.test'), false, 'no email for the team either');
  assert.ok(q.body.totals.waiting >= 1);

  // The team replies: the player sees an unread reply; a notification follows a minute later.
  outbox = [];
  assert.equal((await admin.act(id, { action: 'reply', text: 'Thanks! More Bridge lessons are on the list.' })).status, 200);
  assert.equal((await B.unread()).body.unread, 1);
  let mine = (await B.mine()).body;
  const rep = mine.rows.find(x => x.id === id);
  assert.equal(rep.unread, true); assert.equal(rep.waiting, 'player');
  assert.deepEqual(rep.messages.map(m => m.team), [false, true]);
  assert.equal(JSON.stringify(rep).includes('support-boss'), false, 'players never see which administrator answered');
  assert.equal((await admin.list('waiting')).body.rows.some(x => x.id === id), false);
  assert.ok((await admin.list('answered')).body.rows.some(x => x.id === id));
  await adminQuery(database.adminUrl, 'update cu.push_outbox set due_at = now() where sent_at is null');
  await api.app.push.social();
  const note = outbox.find(m => m.endpoint === sub.endpoint);
  assert.ok(note, 'a notification was sent');
  assert.equal(note.notification.title, 'Antwort von Card Universe');
  assert.match(note.notification.navigate, /support\.html#report-\d+$/);

  // Opening it clears the unread mark; a second reply that is read in time sends nothing.
  assert.equal((await B.act(id, 'seen', {})).status, 200);
  assert.equal((await B.unread()).body.unread, 0);
  outbox = [];
  await admin.act(id, { action: 'reply', text: 'One more note from us.' });
  await B.act(id, 'seen', {});
  await adminQuery(database.adminUrl, 'update cu.push_outbox set due_at = now() where sent_at is null');
  await api.app.push.social();
  assert.equal(outbox.length, 0, 'already read: no notification');

  // The player answers: back in the team's queue. Not too fast, and not endlessly without an answer.
  await adminQuery(database.adminUrl, "update cu.support_messages set at = at - interval '10 seconds'");
  assert.equal((await B.act(id, 'reply', { text: 'Great, thank you very much!' })).status, 200);
  assert.ok((await admin.list('waiting')).body.rows.some(x => x.id === id));
  const fast = await B.act(id, 'reply', { text: 'And one more thing quickly.' });
  assert.equal(fast.status, 429);
  for (let i = 0; i < 4; i++) {
    await adminQuery(database.adminUrl, "update cu.support_messages set at = at - interval '10 seconds'");
    const f = await B.act(id, "reply", { text: "Follow-up number " + "abcd"[i] + " from me." }); assert.equal(f.status, 200, JSON.stringify(f.body));
  }
  await adminQuery(database.adminUrl, "update cu.support_messages set at = at - interval '10 seconds'");
  const run = await B.act(id, 'reply', { text: 'Follow-up number e from me.' });
  assert.equal(run.status, 429); assert.match(run.body.message, /wait for the team/);

  // Close with a last word: the player sees it and cannot add to a closed report.
  assert.equal((await admin.act(id, { action: 'close', text: 'Closing this one, thanks again!' })).status, 200);
  mine = (await B.mine()).body.rows.find(x => x.id === id);
  assert.equal(mine.status, 'closed'); assert.equal(mine.closedBy, 'team'); assert.equal(mine.unread, true);
  assert.equal((await B.act(id, 'reply', { text: 'Wait, one more question.' })).status, 400);
  assert.ok((await admin.list('closed')).body.rows.some(x => x.id === id));
  assert.equal((await admin.act(id, { action: 'reopen' })).status, 200);
  assert.equal((await B.mine()).body.rows.find(x => x.id === id).status, 'open');
  assert.equal((await admin.act(id, { action: 'shout' })).status, 400);
  assert.equal((await admin.act(id, { action: 'reply', text: '   ' })).status, 400);
  assert.equal((await admin.act(id, { action: 'delete' })).status, 200);
  assert.equal((await B.mine()).body.rows.some(x => x.id === id), false);
  assert.equal((await adminQuery(database.adminUrl, 'select count(*)::int as n from cu.support_messages where report_id = $1', [id])).rows[0].n, 0);
  assert.equal((await admin.act(id, { action: 'reply', text: 'Hello there.' })).status, 404);
});

test('a player closes their own report as solved', async () => {
  const dev = key(), g = as(null);
  const id = (await g.report({ device: dev, category: 'shop', text: 'The bundle price looked wrong but it is fine now.' })).body.report.id;
  assert.equal((await g.act(id, 'close', { device: dev })).status, 200);
  const r = (await g.mine(dev)).body.rows.find(x => x.id === id);
  assert.equal(r.status, 'closed'); assert.equal(r.closedBy, 'player');
  assert.equal((await admin.list('waiting')).body.rows.some(x => x.id === id), false);
});

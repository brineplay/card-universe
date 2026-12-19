'use strict';
// Passkeys: adding one to a verified account, signing in with it, and every way
// a forged, replayed or misdirected response is refused.
const test = require('node:test');
const assert = require('node:assert/strict');
const { freshDatabase, adminQuery, startApi, verifiedUser: makeUser } = require('./helpers');
const { createAuthenticator } = require('./fake-authenticator');
const { passkeyName } = require('../src/passkeys');

const ORIGIN = 'https://play.example.test';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

let database, api;
test.before(async () => { database = await freshDatabase(); api = await startApi(database); });
test.after(async () => { await api.close(); await database.drop(); });

// Many accounts from one address: lift the sign-up limit between them.
async function verifiedUser(email) {
  await adminQuery(database.adminUrl, "delete from cu_auth.rate_limits where key like 'signup:%'");
  return makeUser(api, email);
}

async function addPasskey(user, authr = createAuthenticator(), { ua = IPHONE } = {}) {
  const o = await api.call('POST', '/v1/auth/passkeys/register/options', {}, user.accessToken);
  assert.equal(o.status, 200, JSON.stringify(o.body));
  const r = await api.call('POST', '/v1/auth/passkeys/register', { response: authr.create(o.body, { origin: ORIGIN }) }, user.accessToken, { 'user-agent': ua });
  return { authr, options: o.body, result: r };
}

async function signInWith(authr, opts = {}) {
  const o = await api.call('POST', '/v1/auth/passkeys/signin/options', {});
  assert.equal(o.status, 200);
  const response = authr.get(o.body, { origin: ORIGIN, ...opts });
  return { response, result: await api.call('POST', '/v1/auth/passkeys/signin', { response }) };
}

test('the server says passkeys are on, for the site domain', async () => {
  assert.equal((await api.call('GET', '/v1/auth/config')).body.passkeys, true);
  assert.equal(api.cfg.passkeys.rpId, 'play.example.test');
  assert.deepEqual(api.cfg.passkeys.origins, [ORIGIN]);
});

test('add a passkey, then sign in with it without typing anything', async () => {
  const user = await verifiedUser('ana@example.test');
  const { authr, options, result } = await addPasskey(user);
  assert.equal(options.rp.id, 'play.example.test');
  assert.equal(options.authenticatorSelection.residentKey, 'required');
  assert.equal(options.authenticatorSelection.userVerification, 'required');
  assert.equal(Buffer.from(options.user.id, 'base64url').toString(), user.user.uid, 'user handle is the account ID, not the email');
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.passkey.name, 'iCloud Keychain (iPhone)');
  assert.equal(result.body.passkey.synced, true);
  const mail = api.mailer.sent.at(-1);
  assert.equal(mail.to, 'ana@example.test');
  assert.match(mail.subject, /passkey was added/);

  const list = await api.call('GET', '/v1/auth/passkeys', undefined, user.accessToken);
  assert.equal(list.body.passkeys.length, 1);
  assert.deepEqual(list.body.credentialIds, [authr.id]);
  assert.equal(list.body.rpId, 'play.example.test');

  const { result: s } = await signInWith(authr);
  assert.equal(s.status, 200, JSON.stringify(s.body));
  assert.equal(s.body.user.uid, user.user.uid);
  assert.equal(s.body.user.emailVerified, true);
  assert.ok(s.body.refreshToken);
  assert.equal((await api.call('GET', '/v1/save', undefined, s.body.accessToken)).status, 200, 'a passkey session reaches cloud saves');
  const after = await api.call('GET', '/v1/auth/passkeys', undefined, s.body.accessToken);
  assert.ok(after.body.passkeys[0].lastUsedAt);
  // The second offered sign-in options also work (each request has its own challenge).
  assert.equal((await signInWith(authr)).result.status, 200);
});

test('adding a passkey needs a signed-in account with a verified email', async () => {
  assert.equal((await api.call('POST', '/v1/auth/passkeys/register/options', {})).status, 401);
  const s = await api.call('POST', '/v1/auth/signup', { email: 'unverified@example.test', password: 'long enough pw' });
  const r = await api.call('POST', '/v1/auth/passkeys/register/options', {}, s.body.accessToken);
  assert.equal(r.status, 403);
  assert.equal(r.body.code, 'auth/unverified');
});

test('a replayed sign-in or registration is refused', async () => {
  const user = await verifiedUser('replay@example.test');
  const { authr, options } = await addPasskey(user);
  const again = await api.call('POST', '/v1/auth/passkeys/register', { response: authr.create(options, { origin: ORIGIN }) }, user.accessToken);
  assert.equal(again.body.code, 'auth/passkey-expired');
  const { response, result } = await signInWith(authr);
  assert.equal(result.status, 200);
  const replay = await api.call('POST', '/v1/auth/passkeys/signin', { response });
  assert.equal(replay.status, 400);
  assert.equal(replay.body.code, 'auth/passkey-expired');
});

test('responses for another site, without Face ID or fingerprint, or tampered with are refused', async () => {
  const user = await verifiedUser('strict@example.test');
  const { authr } = await addPasskey(user);
  assert.equal((await signInWith(authr, { origin: 'https://evil.example' })).result.body.code, 'auth/passkey-failed');
  assert.equal((await signInWith(authr, { rpId: 'evil.example' })).result.body.code, 'auth/passkey-failed');
  assert.equal((await signInWith(authr, { uv: false })).result.body.code, 'auth/passkey-failed');
  const o = await api.call('POST', '/v1/auth/passkeys/signin/options', {});
  const forged = authr.get(o.body, { origin: ORIGIN });
  forged.response.signature = createAuthenticator().get(o.body, { origin: ORIGIN }).response.signature;
  assert.equal((await api.call('POST', '/v1/auth/passkeys/signin', { response: forged })).body.code, 'auth/passkey-failed');
  const o2 = await api.call('POST', '/v1/auth/passkeys/signin/options', {});
  const otherUser = authr.get(o2.body, { origin: ORIGIN });
  otherUser.response.userHandle = Buffer.from('someoneelse').toString('base64url');
  assert.equal((await api.call('POST', '/v1/auth/passkeys/signin', { response: otherUser })).body.code, 'auth/passkey-failed');
  for (const response of [null, 'x', {}, { response: {} }, { response: { clientDataJSON: '!!' } }]) {
    assert.equal((await api.call('POST', '/v1/auth/passkeys/signin', { response })).status, 400);
  }
  // Registration from a page on another site.
  const o3 = await api.call('POST', '/v1/auth/passkeys/register/options', {}, user.accessToken);
  const bad = await api.call('POST', '/v1/auth/passkeys/register', { response: createAuthenticator().create(o3.body, { origin: 'https://evil.example' }) }, user.accessToken);
  assert.equal(bad.body.code, 'auth/passkey-failed');
});

test("one player's registration challenge cannot add a passkey to another account", async () => {
  const a = await verifiedUser('owner-a@example.test');
  const b = await verifiedUser('owner-b@example.test');
  const o = await api.call('POST', '/v1/auth/passkeys/register/options', {}, a.accessToken);
  const r = await api.call('POST', '/v1/auth/passkeys/register', { response: createAuthenticator().create(o.body, { origin: ORIGIN }) }, b.accessToken);
  assert.equal(r.body.code, 'auth/passkey-expired');
  assert.equal((await api.call('GET', '/v1/auth/passkeys', undefined, b.accessToken)).body.passkeys.length, 0);
});

test('an expired challenge is refused', async () => {
  const user = await verifiedUser('slow@example.test');
  const { authr } = await addPasskey(user);
  const o = await api.call('POST', '/v1/auth/passkeys/signin/options', {});
  await adminQuery(database.adminUrl, "update cu_auth.passkey_challenges set expires_at = now() - interval '1 second' where challenge = $1", [o.body.challenge]);
  assert.equal((await api.call('POST', '/v1/auth/passkeys/signin', { response: authr.get(o.body, { origin: ORIGIN }) })).body.code, 'auth/passkey-expired');
});

test('the same passkey cannot be added twice; existing ones are excluded', async () => {
  const user = await verifiedUser('twice@example.test');
  const { authr } = await addPasskey(user);
  const o = await api.call('POST', '/v1/auth/passkeys/register/options', {}, user.accessToken);
  assert.deepEqual(o.body.excludeCredentials.map(c => c.id), [authr.id]);
  const r = await api.call('POST', '/v1/auth/passkeys/register', { response: authr.create(o.body, { origin: ORIGIN }) }, user.accessToken);
  assert.equal(r.status, 409);
  assert.equal(r.body.code, 'auth/passkey-exists');
});

test('a removed passkey no longer signs in; only the owner can remove it', async () => {
  const user = await verifiedUser('remove@example.test');
  const other = await verifiedUser('stranger@example.test');
  const { authr, result } = await addPasskey(user);
  const id = result.body.passkey.id;
  assert.equal((await api.call('POST', `/v1/auth/passkeys/${id}/remove`, {}, other.accessToken)).status, 404);
  const removed = await api.call('POST', `/v1/auth/passkeys/${id}/remove`, {}, user.accessToken);
  assert.equal(removed.status, 200);
  assert.deepEqual(removed.body.passkeys, []);
  const s = await signInWith(authr);
  assert.equal(s.result.status, 404);
  assert.equal(s.result.body.code, 'auth/passkey-not-found');
});

test('resetting the password removes every passkey; a disabled account cannot sign in', async () => {
  const user = await verifiedUser('reset@example.test');
  const { authr } = await addPasskey(user);
  await adminQuery(database.adminUrl, 'update cu_auth.users set disabled = true where id = $1', [user.user.uid]);
  assert.equal((await signInWith(authr)).result.body.code, 'auth/user-disabled');
  await adminQuery(database.adminUrl, 'update cu_auth.users set disabled = false where id = $1', [user.user.uid]);
  await api.call('POST', '/v1/auth/reset/send', { email: 'reset@example.test' });
  const token = /#reset=([A-Za-z0-9_-]+)/.exec(api.mailer.sent.at(-1).text)[1];
  assert.equal((await api.call('POST', '/v1/auth/reset/confirm', { token, password: 'a brand new password' })).status, 200);
  assert.equal((await signInWith(authr)).result.body.code, 'auth/passkey-not-found');
});

test('a security key with a signature counter: a cloned key going backwards is refused', async () => {
  const user = await verifiedUser('counter@example.test');
  const key = createAuthenticator({ aaguid: '00000000-0000-0000-0000-000000000000', synced: false, counter: 5 });
  const { result } = await addPasskey(user, key, { ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' });
  assert.equal(result.body.passkey.name, 'Windows');
  assert.equal(result.body.passkey.synced, false);
  assert.equal((await signInWith(key)).result.status, 200);
  key.signCount = 3;
  assert.equal((await signInWith(key, { bump: false })).result.body.code, 'auth/passkey-failed');
});

test('passkey names', () => {
  assert.equal(passkeyName('ea9b8d66-4d01-1d21-3ce4-b6b48cb575d4', 'Mozilla/5.0 (Linux; Android 15; Pixel 9)'), 'Google Password Manager (Android)');
  assert.equal(passkeyName('08987058-cadc-4b81-b6e1-30de50dcbe96', 'Mozilla/5.0 (Windows NT 10.0)'), 'Windows Hello');
  assert.equal(passkeyName(null, ''), 'Passkey');
});

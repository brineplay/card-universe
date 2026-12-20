'use strict';
// Sign-in service over HTTP: sign-up and email verification, sessions and
// refresh-token rotation, password reset, imported Firebase passwords, Google.
const test = require('node:test');
const assert = require('node:assert/strict');
const { freshDatabase, adminQuery, startApi, verifiedUser } = require('./helpers');
const { firebaseStoredHash } = require('../src/passwords');
const { signAccessToken } = require('../src/tokens');

// Published test vector from https://github.com/firebase/scrypt
const FB = { FIREBASE_SCRYPT_SIGNER_KEY: 'jxspr8Ki0RYycVU8zykbdLGjFQ3McFUH0uiiTvC8pVMXAn210wjLNmdZJzxUECKbm0QsEmYUSDzZvpjeJ9WmXA==', FIREBASE_SCRYPT_SALT_SEPARATOR: 'Bw==', FIREBASE_SCRYPT_ROUNDS: '8', FIREBASE_SCRYPT_MEM_COST: '14' };
const FB_SALT = '42xEC+ixf3L2lw==', FB_HASH = 'lSrfV15cpx95/sZS2W9c9Kp6i/LVgQNDNC/qzrCnh1SAyZvqmZqAjTdn3aoItz+VHjoZilo78198JAdRuid5lQ==';

const googleProfiles = {
  'code-existing': { sub: 'g-111', email: 'legacy@example.test', emailVerified: true, name: 'Legacy' },
  'code-new': { sub: 'g-222', email: 'fresh@example.test', emailVerified: true, name: 'Fresh' },
  'code-squat': { sub: 'g-333', email: 'victim@example.test', emailVerified: true },
};
const google = { enabled: () => true, exchange: async code => { const p = googleProfiles[code]; if (!p) { const e = new Error('bad'); e.status = 401; throw e; } return p; } };

let database, api;
test.before(async () => {
  database = await freshDatabase();
  api = await startApi(database, { env: { ...FB, GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 's', GOOGLE_REDIRECT_URI: 'https://play.example.test/cu/oauth-callback.html' }, google });
});
test.after(async () => { await api.close(); await database.drop(); });

test('sign up, verify by emailed link, then cloud access is allowed', async () => {
  const s = await api.call('POST', '/v1/auth/signup', { email: ' New@Example.test ', password: 'long enough pw' });
  assert.equal(s.status, 200);
  assert.equal(s.body.user.email, 'new@example.test');
  assert.equal(s.body.user.emailVerified, false);
  assert.match(s.body.user.uid, /^[A-Za-z0-9]{28}$/);
  assert.equal((await api.call('GET', '/v1/save', undefined, s.body.accessToken)).body.code, 'auth/unverified');
  assert.equal((await api.call('POST', '/v1/auth/signup', { email: 'new@example.test', password: 'long enough pw' })).body.code, 'auth/email-already-in-use');
  assert.equal((await api.call('POST', '/v1/auth/signup', { email: 'short@example.test', password: 'abc' })).body.code, 'auth/weak-password');
  const mail = api.mailer.sent.at(-1);
  assert.equal(mail.to, 'new@example.test');
  const token = /account\.html#verify=([A-Za-z0-9_-]+)/.exec(mail.text)[1];
  assert.equal((await api.call('POST', '/v1/auth/verify/confirm', { token })).status, 200);
  assert.equal((await api.call('POST', '/v1/auth/verify/confirm', { token })).body.code, 'auth/expired-action-code', 'links are single-use');
  const r = await api.call('POST', '/v1/auth/refresh', { refreshToken: s.body.refreshToken });
  assert.equal(r.body.user.emailVerified, true);
  assert.equal((await api.call('GET', '/v1/save', undefined, r.body.accessToken)).body.exists, false);
});

test('sign in: wrong password, unknown email and rate limiting look the same to attackers', async () => {
  await verifiedUser(api, 'kim@example.test', 'kims password 1');
  const wrong = await api.call('POST', '/v1/auth/signin', { email: 'kim@example.test', password: 'nope nope' });
  const unknown = await api.call('POST', '/v1/auth/signin', { email: 'nobody@example.test', password: 'nope nope' });
  assert.equal(wrong.body.code, 'auth/invalid-credential');
  assert.equal(unknown.body.code, 'auth/invalid-credential');
  const ok = await api.call('POST', '/v1/auth/signin', { email: 'KIM@example.test', password: 'kims password 1' });
  assert.equal(ok.status, 200);
  let last;
  for (let i = 0; i < 11; i++) last = await api.call('POST', '/v1/auth/signin', { email: 'kim@example.test', password: 'guess ' + i });
  assert.equal(last.status, 429);
  assert.equal(last.body.code, 'auth/too-many-requests');
});

test('refresh tokens rotate; a reused old token revokes the whole session', async () => {
  const s = await verifiedUser(api, 'rot@example.test');
  const a = await api.call('POST', '/v1/auth/refresh', { refreshToken: s.refreshToken });
  assert.equal(a.status, 200);
  assert.notEqual(a.body.refreshToken, s.refreshToken);
  // Within the grace window (two tabs refreshing at once) the old token still works.
  const twin = await api.call('POST', '/v1/auth/refresh', { refreshToken: s.refreshToken });
  assert.equal(twin.status, 200);
  // After the grace window, reuse is treated as theft.
  await adminQuery(database.adminUrl, "update cu_auth.refresh_tokens set used_at = now() - interval '5 minutes' where used_at is not null");
  const stolen = await api.call('POST', '/v1/auth/refresh', { refreshToken: s.refreshToken });
  assert.equal(stolen.body.code, 'auth/session-expired');
  assert.equal((await api.call('POST', '/v1/auth/refresh', { refreshToken: a.body.refreshToken })).status, 401, 'the family is revoked');
  const b = await api.call('POST', '/v1/auth/signin', { email: 'rot@example.test', password: s.password });
  await api.call('POST', '/v1/auth/signout', { refreshToken: b.body.refreshToken });
  assert.equal((await api.call('POST', '/v1/auth/refresh', { refreshToken: b.body.refreshToken })).status, 401);
});

test('access tokens: tampered, expired or foreign tokens are rejected', async () => {
  const s = await verifiedUser(api, 'tok@example.test');
  const [h, p, sig] = s.accessToken.split('.');
  const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, 'base64url')), sub: 'someoneelse' })).toString('base64url');
  assert.equal((await api.call('GET', '/v1/save', undefined, [h, forged, sig].join('.'))).status, 401);
  const old = signAccessToken({ sub: s.user.uid, email_verified: true }, { secret: api.cfg.auth.jwtSecret, issuer: 'card-universe', audience: 'card-universe-api', ttlSeconds: 60, now: Date.now() - 3600_000 });
  assert.equal((await api.call('GET', '/v1/save', undefined, old.token)).status, 401);
  const other = signAccessToken({ sub: s.user.uid, email_verified: true }, { secret: 'another-secret-another-secret-0000000', issuer: 'card-universe', audience: 'card-universe-api', ttlSeconds: 60 });
  assert.equal((await api.call('GET', '/v1/save', undefined, other.token)).status, 401);
  const none = Buffer.from('{"alg":"none"}').toString('base64url') + '.' + p + '.';
  assert.equal((await api.call('GET', '/v1/save', undefined, none)).status, 401);
});

test('password reset: one-time link, signs out every session, same reply for unknown emails', async () => {
  const s = await verifiedUser(api, 'reset@example.test', 'original password');
  assert.equal((await api.call('POST', '/v1/auth/reset/send', { email: 'ghost@example.test' })).status, 200);
  assert.equal(api.mailer.sent.filter(m => m.to === 'ghost@example.test').length, 0);
  await api.call('POST', '/v1/auth/reset/send', { email: 'reset@example.test' });
  const token = /#reset=([A-Za-z0-9_-]+)/.exec(api.mailer.sent.at(-1).text)[1];
  assert.equal((await api.call('POST', '/v1/auth/reset/confirm', { token, password: 'x' })).body.code, 'auth/weak-password');
  assert.equal((await api.call('POST', '/v1/auth/reset/confirm', { token, password: 'brand new password' })).status, 200);
  assert.equal((await api.call('POST', '/v1/auth/reset/confirm', { token, password: 'brand new password 2' })).status, 400);
  assert.equal((await api.call('POST', '/v1/auth/refresh', { refreshToken: s.refreshToken })).status, 401);
  assert.equal((await api.call('POST', '/v1/auth/signin', { email: 'reset@example.test', password: 'original password' })).status, 400);
  assert.equal((await api.call('POST', '/v1/auth/signin', { email: 'reset@example.test', password: 'brand new password' })).status, 200);
});

test('imported Firebase password works with the same UID and is upgraded to a native hash', async () => {
  await adminQuery(database.adminUrl, `set role cu_owner; insert into cu_auth.users(id, email, email_verified, password_hash, source)
    values ('FirebaseUid0123456789abcdef', 'legacy@example.test', true, $1, 'firebase')`.replace('$1', `'${firebaseStoredHash(FB_HASH, FB_SALT)}'`));
  const bad = await api.call('POST', '/v1/auth/signin', { email: 'legacy@example.test', password: 'user1passwordX' });
  assert.equal(bad.body.code, 'auth/invalid-credential');
  const s = await api.call('POST', '/v1/auth/signin', { email: 'legacy@example.test', password: 'user1password' });
  assert.equal(s.status, 200);
  assert.equal(s.body.user.uid, 'FirebaseUid0123456789abcdef');
  assert.equal(s.body.user.emailVerified, true);
  const row = await adminQuery(database.adminUrl, "select password_hash from cu_auth.users where id = 'FirebaseUid0123456789abcdef'");
  assert.match(row.rows[0].password_hash, /^scrypt\$32768\$8\$1\$/);
  assert.equal((await api.call('POST', '/v1/auth/signin', { email: 'legacy@example.test', password: 'user1password' })).status, 200);
});

test('without Firebase hash parameters an imported password asks for a reset instead of failing silently', async () => {
  const bare = await startApi(database);
  try {
    await adminQuery(database.adminUrl, `set role cu_owner; insert into cu_auth.users(id, email, email_verified, password_hash, source)
      values ('FirebaseUidNoParams000000000', 'noparams@example.test', true, '${firebaseStoredHash(FB_HASH, FB_SALT)}', 'firebase')`);
    const r = await bare.call('POST', '/v1/auth/signin', { email: 'noparams@example.test', password: 'user1password' });
    assert.equal(r.body.code, 'auth/password-reset-required');
  } finally { await bare.close(); }
});

test('Google: links to the imported account by verified email, keeps the UID, and ignores squatters', async () => {
  const s = await api.call('POST', '/v1/auth/google', { code: 'code-existing', codeVerifier: 'v'.repeat(43) });
  assert.equal(s.status, 200);
  assert.equal(s.body.user.uid, 'FirebaseUid0123456789abcdef');
  assert.deepEqual(s.body.user.providers.sort(), ['google.com', 'password']);
  const again = await api.call('POST', '/v1/auth/google', { code: 'code-existing', codeVerifier: 'v'.repeat(43) });
  assert.equal(again.body.user.uid, 'FirebaseUid0123456789abcdef');
  const fresh = await api.call('POST', '/v1/auth/google', { code: 'code-new', codeVerifier: 'v'.repeat(43) });
  assert.equal(fresh.body.user.emailVerified, true);
  assert.match(fresh.body.user.uid, /^[A-Za-z0-9]{28}$/);
  // Someone registered victim@ with a password but never verified it; the real
  // owner signs in with Google and the squatter's password stops working.
  await api.call('POST', '/v1/auth/signup', { email: 'victim@example.test', password: 'squatter password' });
  const owner = await api.call('POST', '/v1/auth/google', { code: 'code-squat', codeVerifier: 'v'.repeat(43) });
  assert.equal(owner.status, 200);
  assert.equal((await api.call('POST', '/v1/auth/signin', { email: 'victim@example.test', password: 'squatter password' })).status, 400);
});

test('GOOGLE_SIGNIN=off hides Google and refuses it; the same account still signs in by email', async () => {
  const off = await startApi(database, { env: { ...FB, GOOGLE_SIGNIN: 'off', GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 's', GOOGLE_REDIRECT_URI: 'https://play.example.test/cu/oauth-callback.html' }, google });
  try {
    assert.equal((await off.call('GET', '/v1/auth/config')).body.google, false);
    assert.equal((await api.call('GET', '/v1/auth/config')).body.google, true);
    const r = await off.call('POST', '/v1/auth/google', { code: 'code-existing', codeVerifier: 'v'.repeat(43) });
    assert.equal(r.status, 400);
    assert.equal(r.body.code, 'auth/operation-not-allowed');
  } finally { await off.close(); }
});

test('TRUST_PROXY=1: limits follow the player address the proxy reports', async () => {
  // Railway's edge replaces both headers: X-Real-IP is the player and
  // X-Forwarded-For is "player, internal hop" (the hop is the same for everyone).
  const proxied = await startApi(database, { env: { TRUST_PROXY: '1' } });
  try {
    const signup = (i, headers) => proxied.call('POST', '/v1/auth/signup', { email: `proxy${i}@example.test`, password: 'long enough pw' }, undefined, headers);
    const player = ip => ({ 'x-real-ip': ip, 'x-forwarded-for': `${ip}, 10.0.0.1` });
    for (let i = 0; i < 10; i++) assert.equal((await signup(i, player('203.0.113.7'))).status, 200);
    assert.equal((await signup(10, player('203.0.113.7'))).body.code, 'auth/too-many-requests');
    assert.equal((await signup(11, player('203.0.113.8'))).status, 200, 'another player behind the same hop is not blocked');
    assert.equal((await signup(12, { 'x-forwarded-for': '203.0.113.9, 10.0.0.1' })).status, 200, 'without X-Real-IP the first entry is the player');
  } finally { await proxied.close(); }
});

test('CORS: only the configured website origin may call the API', async () => {
  const ok = await api.call('GET', '/v1/config', undefined, undefined, { origin: 'https://play.example.test' });
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://play.example.test');
  const evil = await api.call('GET', '/v1/config', undefined, undefined, { origin: 'https://evil.example' });
  assert.equal(evil.status, 403);
});

test('account emails use the language chosen in the app, then the browser language', async () => {
  await api.call('POST', '/v1/auth/signup', { email: 'de@example.test', password: 'long enough pw' }, undefined, { 'x-cu-lang': 'de' });
  let mail = api.mailer.sent.filter(m => m.to === 'de@example.test').at(-1);
  assert.equal(mail.subject, 'Bestätige deine E-Mail für Card Universe');
  assert.match(mail.text, /account\.html#verify=/);
  await api.call('POST', '/v1/auth/reset/send', { email: 'de@example.test' }, undefined, { 'accept-language': 'pl-PL,pl;q=0.9,en;q=0.8' });
  mail = api.mailer.sent.filter(m => m.to === 'de@example.test').at(-1);
  assert.equal(mail.subject, 'Zresetuj hasło do Card Universe');
  await api.call('POST', '/v1/auth/reset/send', { email: 'de@example.test' }, undefined, { 'x-cu-lang': 'zz', 'accept-language': 'ja' });
  mail = api.mailer.sent.filter(m => m.to === 'de@example.test').at(-1);
  assert.equal(mail.subject, 'Reset your Card Universe password');
});

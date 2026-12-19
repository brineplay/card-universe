'use strict';
// The Firebase copy reads accounts, password settings, the Google client and
// every Firestore document over Google's REST APIs (faked here with the same
// sample data as migration.test.js), then imports them. Migrated players sign in
// with their old passwords using the settings the copy stored, and a save that
// changed on the new server is never rolled back by a later copy.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { freshDatabase, adminQuery, startApi } = require('./helpers');
const { firebaseSync } = require('../scripts/firebase-migrate');
const { applyProviderSettings } = require('../src/config');
const { plain } = require('../scripts/firebase-pull');

const PROJECT = 'demo-cu';
const ROOT = `projects/${PROJECT}/databases/(default)/documents`;
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const KEY = JSON.stringify({
  type: 'service_account', project_id: PROJECT, client_email: 'copy@demo-cu.iam.gserviceaccount.test',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }), token_uri: 'https://oauth2.googleapis.com/token',
});
const SCRYPT = { signerKey: 'jxspr8Ki0RYycVU8zykbdLGjFQ3McFUH0uiiTvC8pVMXAn210wjLNmdZJzxUECKbm0QsEmYUSDzZvpjeJ9WmXA==', saltSeparator: 'Bw==', rounds: 8, memoryCost: 14 };
const quiet = () => {};

// Firestore REST encoding of the plain export format.
function enc(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: v.length ? { values: v.map(enc) } : {} };
  if (Object.keys(v).length === 1 && typeof v.__ts === 'string') return { timestampValue: v.__ts.replace('.000Z', '.000000Z') };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
}

function fakeGoogle(docs, users) {
  const calls = [];
  const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
  const fetch = async (url, opts = {}) => {
    const u = new URL(url);
    calls.push(opts.method + ' ' + u.pathname);
    if (u.host === 'oauth2.googleapis.com') {
      const jwt = new URLSearchParams(opts.body).get('assertion').split('.');
      const ok = crypto.verify('RSA-SHA256', Buffer.from(jwt[0] + '.' + jwt[1]), publicKey, Buffer.from(jwt[2], 'base64url'));
      return ok ? json({ access_token: 'tok', expires_in: 3600 }) : json({ error: 'invalid_grant' }, 400);
    }
    if (opts.headers?.authorization !== 'Bearer tok') return json({}, 401);
    if (u.pathname.endsWith('/config')) return json({ signIn: { hashConfig: { algorithm: 'SCRYPT', ...SCRYPT } }, authorizedDomains: ['localhost'] });
    if (u.pathname.endsWith('/defaultSupportedIdpConfigs/google.com')) return json({ enabled: true, clientId: 'gid.apps.googleusercontent.com', clientSecret: 'gsecret' });
    if (u.pathname.endsWith('/accounts:batchGet')) {
      const start = Number(u.searchParams.get('nextPageToken') || 0);
      const page = users.slice(start, start + 2);
      return json({ users: page.map(({ lastSignedInAt, ...x }) => ({ ...x, lastLoginAt: lastSignedInAt })), ...(start + 2 < users.length ? { nextPageToken: String(start + 2) } : {}) });
    }
    const p = decodeURIComponent(u.pathname).replace(`/v1/${ROOT}`, '').replace(/^\//, '');
    if (p.endsWith(':listCollectionIds')) {
      const parent = p.slice(0, -':listCollectionIds'.length);
      const depth = parent ? parent.split('/').length : 0;
      const ids = [...new Set(docs.map(d => d.path).filter(x => x.startsWith(parent ? parent + '/' : '') && x.split('/').length > depth + 1).map(x => x.split('/')[depth]))];
      return json(ids.length ? { collectionIds: ids } : {});
    }
    // List one collection, with "missing" parents of subcollections.
    const depth = p.split('/').length;
    const here = new Map();
    for (const d of docs) {
      const parts = d.path.split('/');
      if (!d.path.startsWith(p + '/') || parts.length < depth + 1) continue;
      const id = parts.slice(0, depth + 1).join('/');
      if (parts.length === depth + 1) here.set(id, d);
      else if (!here.has(id)) here.set(id, null);
    }
    const all = [...here.entries()].sort(([a], [b]) => a.localeCompare(b));
    const start = Number(u.searchParams.get('pageToken') || 0), size = 2;
    const documents = all.slice(start, start + size).map(([id, d]) => d
      ? { name: `${ROOT}/${id}`, fields: enc(d.data).mapValue.fields, createTime: '2026-01-01T00:00:00Z' }
      : { name: `${ROOT}/${id}` });
    return json({ documents, ...(start + size < all.length ? { nextPageToken: String(start + size) } : {}) });
  };
  return { fetch, calls };
}

const docs = fs.readFileSync(path.join(__dirname, 'fixtures/firestore-sample.ndjson'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
const users = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/firebase-auth-sample.json'), 'utf8')).users;
let database;
test.before(async () => { database = await freshDatabase(); });
test.after(async () => { await database.drop(); });
const q = (sql, p) => adminQuery(database.adminUrl, sql, p).then(r => r.rows);

test('REST values become the same plain values as the export script', () => {
  for (const d of docs) assert.deepEqual(plain(enc(d.data), ROOT + '/'), d.data, d.path);
  assert.deepEqual(plain({ referenceValue: `${ROOT}/players/abc` }, ROOT + '/'), { __ref: 'players/abc' });
});

test('check and dry run read everything from Firebase and write nothing', async () => {
  const g = fakeGoogle(docs, users);
  const check = await firebaseSync({ adminUrl: database.adminUrl, serviceAccount: KEY, mode: 'check', fetch: g.fetch, log: quiet });
  assert.equal(check.ok, true, JSON.stringify(check));
  assert.equal(check.firebaseAccounts.total, users.length);
  assert.equal(check.passwordSettingsFound, true);
  assert.equal(check.googleClientFound, true);
  assert.equal(Object.values(check.firestoreDocuments).reduce((a, b) => a + b, 0), docs.length, 'every document, including subcollections');
  assert.ok(g.calls.every(c => c.startsWith('GET ') || c.startsWith('POST /token') || c.endsWith(':listCollectionIds')), g.calls.join('\n'));

  const dry = await firebaseSync({ adminUrl: database.adminUrl, serviceAccount: KEY, mode: 'dry-run', fetch: fakeGoogle(docs, users).fetch, log: quiet });
  assert.equal(dry.ok, true, dry.error);
  assert.equal(dry.data.counts.player_saves, 3);
  assert.equal(dry.accounts.imported, 3);
  assert.deepEqual(dry.accounts.rejected.map(x => x.id), ['bad/uid']);
  assert.equal(dry.needsReview, true);
  assert.deepEqual(dry.data.coins.mismatches, []);
  assert.equal((await q('select count(*)::int n from cu.player_saves'))[0].n, 0);
  assert.equal((await q('select count(*)::int n from cu_auth.users'))[0].n, 0);
  assert.equal((await q('select count(*)::int n from cu_auth.provider_settings'))[0].n, 0);
  const runs = await q('select mode, report from cu_meta.firebase_sync_runs order by id');
  assert.deepEqual(runs.map(r => r.mode), ['check', 'dry-run']);
  assert.ok(!JSON.stringify(runs).includes('@example.test'), 'reports hold no email addresses');
  assert.ok(!JSON.stringify(runs).includes(SCRYPT.signerKey), 'reports hold no keys');
});

test('import copies accounts, saves and settings; migrated players sign in with their old password', async () => {
  const r = await firebaseSync({ adminUrl: database.adminUrl, serviceAccount: KEY, mode: 'import', fetch: fakeGoogle(docs, users).fetch, log: quiet });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.data.coins.sourceTotal, 1234 + 77 + 5);
  assert.equal(r.data.coins.importedTotal, r.data.coins.sourceTotal);
  assert.equal(r.adminAccounts, 0, 'none of the test accounts is an admin');
  assert.equal((await q("select coin_balance from cu.player_saves where uid = 'FirebaseUidAlice0000000000'"))[0].coin_balance, '1234');
  assert.deepEqual((await q('select key from cu_auth.provider_settings order by key')).map(x => x.key), ['firebase_scrypt', 'google']);

  // The API picks the settings up from the database (no FIREBASE_SCRYPT_* or GOOGLE_* in its environment).
  const api = await startApi(database);
  try {
    const rows = await api.app.db.authService(c => c.query('select key, value from cu_auth.provider_settings'));
    applyProviderSettings(api.cfg, rows.rows);
    assert.equal(api.cfg.google.redirectUri, 'https://play.example.test/cu/oauth-callback.html');
    const s = await api.call('POST', '/v1/auth/signin', { email: 'alice@example.test', password: 'user1password' });
    assert.equal(s.status, 200, JSON.stringify(s.body));
    assert.equal(s.body.user.uid, 'FirebaseUidAlice0000000000');
    const save = await api.call('GET', '/v1/save', undefined, s.body.accessToken);
    assert.equal(JSON.parse(save.body.items.find(x => x.k === 'cu-economy-v1').v).coins, 1234);
    const conf = await api.call('GET', '/v1/auth/config');
    assert.equal(conf.body.google, true);
    // Players cannot read the settings.
    const leak = await adminQuery(database.adminUrl, `begin; set local role cu_player; select count(*) from cu_auth.provider_settings; commit;`).catch(e => e);
    assert.ok(leak instanceof Error && /permission denied/.test(leak.message));
  } finally { await api.close(); }
});

test('a later copy brings in new Firebase progress but never rolls back progress made on the new server', async () => {
  // Alice keeps playing on an old cached page (writes to Firebase); Bob plays on the new server.
  const later = docs.map(d => d.path === 'players/FirebaseUidAlice0000000000'
    ? { ...d, data: { ...d.data, savedAt: { __ts: new Date(Date.now() + 60_000).toISOString() }, items: d.data.items.map(i => i.k === 'cu-economy-v1' ? { ...i, v: i.v.replace('"coins":1234', '"coins":1300') } : i) } }
    : d.path === 'players/FirebaseUidBob000000000000000'
      ? { ...d, data: { ...d.data, savedAt: { __ts: new Date(Date.now() + 60_000).toISOString() } } }
      : d);
  await q("set role cu_owner; update cu.player_saves set items = jsonb_set(items, '{0,v}', to_jsonb('{\"version\":1,\"coins\":500}'::text)), saved_at = now() + interval '1 second' where uid = 'FirebaseUidBob000000000000000'");
  const r = await firebaseSync({ adminUrl: database.adminUrl, serviceAccount: KEY, mode: 'import', fetch: fakeGoogle(later, users).fetch, log: quiet });
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.data.keptNewerSaves, ['FirebaseUidBob000000000000000']);
  assert.equal((await q("select coin_balance from cu.player_saves where uid = 'FirebaseUidAlice0000000000'"))[0].coin_balance, '1300');
  assert.equal((await q("select coin_balance from cu.player_saves where uid = 'FirebaseUidBob000000000000000'"))[0].coin_balance, '500');
});

test('a wrong key is reported, nothing is written', async () => {
  const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' });
  const bad = JSON.stringify({ ...JSON.parse(KEY), private_key: other });
  const r = await firebaseSync({ adminUrl: database.adminUrl, serviceAccount: bad, mode: 'import', fetch: fakeGoogle(docs, users).fetch, log: quiet });
  assert.equal(r.ok, false);
  assert.match(r.error, /refused the service account key/);
  await assert.rejects(firebaseSync({ adminUrl: database.adminUrl, serviceAccount: '{"type":"x"}', mode: 'check', log: quiet }), /not a service account key/);
});

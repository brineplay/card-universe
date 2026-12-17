'use strict';
// Imports Firebase Auth accounts (from `firebase auth:export users.json --format=json`)
// into cu_auth.users, keeping every UID so saves, gifts and Arena records keep
// their owner. Password hashes are stored as 'fbscrypt$salt$hash' and accepted
// at sign-in when FIREBASE_SCRYPT_* is configured; Google accounts keep their
// Google subject ID so "Continue with Google" finds the same account.
//
//   DATABASE_ADMIN_URL=postgres://... node scripts/import-auth-users.js exports/auth-users.json [--dry-run]
const fs = require('node:fs');
const { Client } = require('pg');
const { firebaseStoredHash } = require('../src/passwords');

const ms = v => (v == null || v === '' ? null : new Date(Number(v)).toISOString());

async function importAuthUsers({ adminUrl, file, dryRun = false, log = console.log }) {
  const { users = [] } = JSON.parse(fs.readFileSync(file, 'utf8'));
  const report = { total: users.length, imported: 0, withPassword: 0, withGoogle: 0, verified: 0, rejected: [], emailCollisions: [] };
  const client = new Client({ connectionString: adminUrl });
  await client.connect();
  try {
    await client.query('begin');
    await client.query('set local role cu_owner');
    const seen = new Map();
    for (const u of users) {
      const id = u.localId;
      if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) { report.rejected.push({ id, reason: 'unsupported UID characters' }); continue; }
      let email = typeof u.email === 'string' ? u.email.trim().toLowerCase() : null;
      if (email && seen.has(email)) { report.emailCollisions.push({ id, other: seen.get(email), email }); email = null; }
      if (email) seen.set(email, id);
      const google = (u.providerUserInfo || []).find(p => p.providerId === 'google.com');
      const password = u.passwordHash && u.salt ? firebaseStoredHash(u.passwordHash, u.salt) : null;
      await client.query(
        `insert into cu_auth.users(id, email, email_verified, password_hash, google_sub, display_name, disabled, source, created_at, last_sign_in_at)
         values ($1, $2, $3, $4, $5, $6, $7, 'firebase', coalesce($8::timestamptz, now()), $9)
         on conflict (id) do update set
           email = excluded.email, email_verified = cu_auth.users.email_verified or excluded.email_verified,
           password_hash = case when cu_auth.users.source = 'firebase' and cu_auth.users.password_hash like 'fbscrypt$%'
                                then excluded.password_hash else cu_auth.users.password_hash end,
           google_sub = coalesce(cu_auth.users.google_sub, excluded.google_sub),
           display_name = coalesce(cu_auth.users.display_name, excluded.display_name),
           disabled = excluded.disabled`,
        [id, email, u.emailVerified === true, password, google ? String(google.rawId) : null,
         u.displayName ? String(u.displayName).slice(0, 128) : null, u.disabled === true, ms(u.createdAt), ms(u.lastSignedInAt)]);
      await client.query(`insert into cu_meta.import_users(id, source, note) values ($1, $2::jsonb, $3)
        on conflict (id) do update set source = excluded.source, note = excluded.note, imported_at = now()`,
        [id, JSON.stringify({ email: u.email ?? null, emailVerified: !!u.emailVerified, providers: (u.providerUserInfo || []).map(p => p.providerId), createdAt: u.createdAt ?? null }),
         email === null && u.email ? 'email collision: imported without email' : null]);
      report.imported++;
      if (password) report.withPassword++;
      if (google) report.withGoogle++;
      if (u.emailVerified) report.verified++;
    }
    await client.query(dryRun ? 'rollback' : 'commit');
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally { await client.end(); }
  report.dryRun = dryRun;
  log(JSON.stringify(report, null, 2));
  return report;
}

module.exports = { importAuthUsers };

if (require.main === module) {
  const file = process.argv[2];
  const adminUrl = process.env.DATABASE_ADMIN_URL;
  if (!file || !adminUrl) { console.error('Usage: DATABASE_ADMIN_URL=... node scripts/import-auth-users.js <auth-users.json> [--dry-run]'); process.exit(2); }
  importAuthUsers({ adminUrl, file, dryRun: process.argv.includes('--dry-run') })
    .then(r => { if (r.rejected.length || r.emailCollisions.length) process.exit(3); })
    .catch(e => { console.error(e.message); process.exit(1); });
}

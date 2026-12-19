'use strict';
// Copies a Firebase project (accounts, password settings, Google sign-in client
// and every Firestore document) into PostgreSQL, reading Firebase only.
//
//   FIREBASE_SERVICE_ACCOUNT='<key JSON>' DATABASE_ADMIN_URL=postgres://... \
//     node scripts/firebase-migrate.js check|dry-run|import
//
//   check    reads Firebase and prints what it found; writes nothing
//   dry-run  runs the whole import in transactions that are rolled back, and
//            prints the coin reconciliation
//   import   commits it. Safe to repeat: a cloud save that changed in Postgres
//            after its last import is never overwritten (it is listed instead).
//
// On Railway the API runs this itself when FIREBASE_SYNC is set (see
// src/server.js), so the key never leaves the host's secret settings.
// The printed report has counts and account IDs only: no emails, no keys.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Client } = require('pg');
const { parseServiceAccount, createGoogleClient, pullFirestore, pullUsers, pullAuthSettings } = require('./firebase-pull');
const { importAuthUsers } = require('./import-auth-users');
const { importFirestore } = require('./import-firestore');

const MODES = new Set(['check', 'dry-run', 'import']);

async function firebaseSync({ adminUrl, serviceAccount, mode = 'check', fetch = globalThis.fetch, log = console.log }) {
  if (!MODES.has(mode)) throw new Error('Mode must be check, dry-run or import.');
  const key = parseServiceAccount(serviceAccount);
  const project = key.project_id;
  const google = createGoogleClient(key, { fetch });
  const started = Date.now();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cu-firebase-'));
  const usersFile = path.join(dir, 'auth-users.json');
  const docsFile = path.join(dir, 'firestore.ndjson');
  const report = { mode, project, startedAt: new Date(started).toISOString() };
  try {
    const settings = await pullAuthSettings(google, project);
    report.passwordHash = settings.hashAlgorithm;
    report.passwordSettingsFound = !!settings.scrypt;
    report.googleClientFound = !!settings.google;

    const users = await pullUsers(google, project);
    fs.writeFileSync(usersFile, JSON.stringify({ users }), { mode: 0o600 });
    report.firebaseAccounts = {
      total: users.length,
      withPassword: users.filter(u => u.passwordHash).length,
      withGoogle: users.filter(u => (u.providerUserInfo || []).some(p => p.providerId === 'google.com')).length,
      verified: users.filter(u => u.emailVerified).length,
      disabled: users.filter(u => u.disabled).length,
    };

    const out = fs.openSync(docsFile, 'w', 0o600);
    report.firestoreDocuments = await pullFirestore(google, project, async line => { fs.writeSync(out, JSON.stringify(line) + '\n'); });
    fs.closeSync(out);

    if (mode !== 'check') {
      const dryRun = mode === 'dry-run';
      const quiet = () => {};
      const a = await importAuthUsers({ adminUrl, file: usersFile, dryRun, log: quiet });
      report.accounts = {
        imported: a.imported, withPassword: a.withPassword, withGoogle: a.withGoogle, verified: a.verified,
        rejected: a.rejected.map(r => ({ id: r.id, reason: r.reason })),
        emailCollisions: a.emailCollisions.map(c => ({ id: c.id, sameEmailAs: c.other })),
      };
      // Saves, gifts, Arena and statistics. Accounts must exist first only for
      // readability of the report; saves do not reference cu_auth.users.
      const f = await importFirestore({ adminUrl, file: docsFile, dryRun, log: quiet });
      report.data = {
        counts: f.counts,
        quarantined: f.quarantined.map(q => ({ path: q.path, reason: q.reason })),
        keptNewerSaves: f.skippedNewer,
        coins: f.coin,
        legacyMirrorDiffers: f.legacyMirrorDiffers,
      };
      if (!dryRun) {
        const c = new Client({ connectionString: adminUrl });
        await c.connect();
        try {
          await c.query('begin');
          await c.query('set local role cu_owner');
          const put = (k, v) => c.query(`insert into cu_auth.provider_settings(key, value) values ($1, $2::jsonb)
            on conflict (key) do update set value = excluded.value, updated_at = now()`, [k, JSON.stringify(v)]);
          if (settings.scrypt) await put('firebase_scrypt', settings.scrypt);
          if (settings.google) await put('google', settings.google);
          await c.query('commit');
        } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { await c.end(); }
      }
    }
    // ok: read everything and every coin balance matches. needsReview: accounts or
    // documents that could not be copied as they are (kept in quarantine, never dropped).
    report.ok = !report.data?.coins?.mismatches?.length;
    report.needsReview = !!(report.accounts?.rejected.length || report.accounts?.emailCollisions.length || report.data?.quarantined.length);
  } catch (e) {
    report.ok = false;
    report.error = e.message;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    report.seconds = Math.round((Date.now() - started) / 100) / 10;
  }
  try {
    const c = new Client({ connectionString: adminUrl });
    await c.connect();
    try {
      // How many accounts can open the admin pages (a count, never the addresses).
      if (mode === 'import') {
        const r = await c.query('select count(*)::int as n from cu_auth.users u join cu.admins a on a.email = u.email');
        report.adminAccounts = r.rows[0].n;
      }
      await c.query('insert into cu_meta.firebase_sync_runs(mode, report) values ($1, $2::jsonb)', [mode, JSON.stringify(report)]);
    } finally { await c.end(); }
  } catch (_) { /* the log line below still has the report */ }
  log('[firebase-sync] ' + JSON.stringify(report));
  return report;
}

module.exports = { firebaseSync };

if (require.main === module) {
  const mode = process.argv[2] || 'check';
  const adminUrl = process.env.DATABASE_ADMIN_URL;
  const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!adminUrl || !serviceAccount) { console.error('Set DATABASE_ADMIN_URL and FIREBASE_SERVICE_ACCOUNT.'); process.exit(2); }
  firebaseSync({ adminUrl, serviceAccount, mode }).then(r => process.exit(r.ok ? 0 : 3), e => { console.error(e.message); process.exit(1); });
}

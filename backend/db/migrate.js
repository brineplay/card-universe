'use strict';
// Applies db/migrations/*.sql in order, once each, inside a transaction.
// Run with an administrative connection (for example the host's postgres role):
//   DATABASE_ADMIN_URL=postgres://... [CU_API_PASSWORD=...] node db/migrate.js
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Client } = require('pg');

const DIR = path.join(__dirname, 'migrations');

async function migrate(connectionString, { log = console.log, apiPassword = '' } = {}) {
  const client = new Client({ connectionString });
  await client.connect();
  try {
    await client.query('create schema if not exists cu_meta');
    await client.query(`create table if not exists cu_meta.schema_migrations (
      name text primary key, sha256 text not null, applied_at timestamptz not null default now())`);
    const applied = new Map((await client.query('select name, sha256 from cu_meta.schema_migrations')).rows.map(r => [r.name, r.sha256]));
    const files = fs.readdirSync(DIR).filter(f => /^\d{3}_.+\.sql$/.test(f)).sort();
    for (const name of files) {
      const sql = fs.readFileSync(path.join(DIR, name), 'utf8');
      const sha = crypto.createHash('sha256').update(sql).digest('hex');
      if (applied.has(name)) {
        if (applied.get(name) !== sha) throw new Error(`Migration ${name} changed after it was applied. Add a new migration instead.`);
        continue;
      }
      await client.query('begin');
      try {
        await client.query(sql);
        await client.query('insert into cu_meta.schema_migrations(name, sha256) values ($1, $2)', [name, sha]);
        await client.query('commit');
        log(`applied ${name}`);
      } catch (e) {
        await client.query('rollback');
        throw new Error(`Migration ${name} failed: ${e.message}`);
      }
    }
    // Hosted setups keep the API role's password in the host's secret settings
    // (CU_API_PASSWORD) and apply it here, so it never appears in the repository.
    if (apiPassword) {
      if (apiPassword.length < 24) throw new Error('CU_API_PASSWORD must be at least 24 characters.');
      await client.query('alter role cu_api password ' + client.escapeLiteral(apiPassword));
      log('cu_api password is set');
    }
  } finally {
    await client.end();
  }
}

module.exports = { migrate };

if (require.main === module) {
  const url = process.env.DATABASE_ADMIN_URL;
  if (!url) { console.error('Set DATABASE_ADMIN_URL to an administrative connection string.'); process.exit(2); }
  migrate(url, { apiPassword: process.env.CU_API_PASSWORD || '' }).then(() => console.log('Database is up to date.'), e => { console.error(e.message); process.exit(1); });
}

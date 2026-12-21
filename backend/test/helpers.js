'use strict';
// Test support: each test file gets its own fresh PostgreSQL 18 database with
// every migration applied. Point TEST_ADMIN_URL at an administrative connection
// (default: a local cluster on /tmp/pg18:5433 with trust authentication).
const crypto = require('node:crypto');
const { Client } = require('pg');
const { migrate } = require('../db/migrate');
const { Db } = require('../src/db');
const { loadConfig } = require('../src/config');
const { build } = require('../src/server');
const { createMailer } = require('../src/mailer');

const ADMIN = process.env.TEST_ADMIN_URL || 'postgres://postgres@/postgres?host=/tmp/pg18&port=5433';

// Swap the database name (and optionally the user) in a connection string.
// Works for socket URLs such as postgres://user@/db?host=/tmp/pg18 that the
// WHATWG URL parser rejects.
function withDb(url, name, user) {
  const m = /^(postgres(?:ql)?:\/\/)(?:([^@/]*)@)?([^/?]*)\/?([^?]*)(\?.*)?$/.exec(url);
  if (!m) throw new Error('Unsupported TEST_ADMIN_URL');
  const auth = user ? user + '@' : m[2] ? m[2] + '@' : '';
  return m[1] + auth + m[3] + '/' + name + (m[5] || '');
}

async function freshDatabase() {
  const name = 'cu_test_' + crypto.randomBytes(5).toString('hex');
  const admin = new Client({ connectionString: ADMIN });
  await admin.connect();
  await admin.query(`create database ${name}`);
  const version = (await admin.query('show server_version_num')).rows[0].server_version_num;
  await admin.end();
  const adminUrl = withDb(ADMIN, name);
  await migrate(adminUrl, { log: () => {} });
  return {
    name, adminUrl, version: Number(version),
    apiUrl: withDb(ADMIN, name, 'cu_api'),
    async drop() {
      const c = new Client({ connectionString: ADMIN });
      await c.connect();
      await c.query(`drop database if exists ${name} with (force)`);
      await c.end();
    },
  };
}

async function adminQuery(adminUrl, sql, params) {
  const c = new Client({ connectionString: adminUrl });
  await c.connect();
  try { return await c.query(sql, params); } finally { await c.end(); }
}

const claims = (sub, extra = {}) => ({ sub, email: sub + '@example.test', email_verified: true, ...extra });

function testConfig(apiUrl, env = {}) {
  return loadConfig({
    DATABASE_URL: apiUrl, AUTH_JWT_SECRET: 'test-secret-test-secret-test-secret-0123456789',
    ALLOWED_ORIGINS: 'https://play.example.test', SITE_URL: 'https://play.example.test/cu/',
    MAIL_TRANSPORT: 'memory', ...env,
  });
}

async function startApi(database, { env = {}, google, now, pushSender, presenceGrace } = {}) {
  const cfg = testConfig(database.apiUrl, env);
  const mailer = createMailer(cfg.mail);
  const app = build(cfg, { mailer, google, now, pushSender, presenceGrace });
  await app.events.start();
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + app.server.address().port;
  async function call(method, path, body, token, headers = {}) {
    const res = await fetch(base + path, {
      method,
      headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
  }
  return {
    cfg, app, base, call, mailer,
    async close() {
      await app.events.stop();
      app.server.closeAllConnections?.();
      await new Promise(r => app.server.close(r));
      await app.db.end();
    },
  };
}

// Sign up and verify through the real endpoints; returns a verified session.
async function verifiedUser(api, email, password = 'correct horse battery') {
  const s = await api.call('POST', '/v1/auth/signup', { email, password });
  if (s.status !== 200) throw new Error('signup failed: ' + JSON.stringify(s.body));
  const mail = api.mailer.sent.filter(m => m.to === email).at(-1);
  const token = /#verify=([A-Za-z0-9_-]+)/.exec(mail.text)[1];
  const v = await api.call('POST', '/v1/auth/verify/confirm', { token });
  if (v.status !== 200) throw new Error('verify failed');
  const r = await api.call('POST', '/v1/auth/refresh', { refreshToken: s.body.refreshToken });
  return { ...r.body, password };
}

module.exports = { freshDatabase, adminQuery, claims, startApi, testConfig, verifiedUser, Db };

'use strict';
const { Pool } = require('pg');

// Request roles the API may assume. Never interpolate anything else.
const ROLES = new Set(['cu_anon', 'cu_player', 'cu_arena', 'cu_auth_service']);
const ISOLATION = new Set(['read committed', 'repeatable read', 'serializable']);

class Db {
  constructor(connectionString, options = {}) {
    this.pool = new Pool({ connectionString, max: options.max || 10, ...options.pool });
    // An idle connection can be closed by the server (a restart, a failover, a dropped test database).
    // The pool removes it by itself; without a listener the 'error' event would crash the whole process.
    this.pool.on('error', e => console.error('database pool: idle connection closed:', e.message));
  }

  // Run fn(client) in one transaction as `role`, with the verified token claims
  // visible to row-level security through request.jwt.claims.
  async as(role, claims, fn, { isolation = 'read committed' } = {}) {
    if (!ROLES.has(role)) throw new Error('Unknown database role.');
    if (!ISOLATION.has(isolation)) throw new Error('Unknown isolation level.');
    const client = await this.pool.connect();
    let broken = null;
    try {
      await client.query(`begin isolation level ${isolation}`);
      await client.query("select set_config('request.jwt.claims', $1, true)", [claims ? JSON.stringify(claims) : '']);
      await client.query(`set local role ${role}`);
      const result = await fn(client);
      await client.query('commit');
      return result;
    } catch (e) {
      try { await client.query('rollback'); } catch (rollbackError) { broken = rollbackError; }
      throw e;
    } finally {
      client.release(broken || undefined);
    }
  }

  player(claims, fn, opts) { return this.as('cu_player', claims, fn, opts); }
  anon(fn) { return this.as('cu_anon', null, fn); }
  arena(fn, opts) { return this.as('cu_arena', null, fn, opts); }
  authService(fn, opts) { return this.as('cu_auth_service', null, fn, opts); }

  async end() { await this.pool.end(); }
}

module.exports = { Db };

'use strict';
const http = require('node:http');
const { loadConfig, assertProductionConfig } = require('./config');
const { Db } = require('./db');
const { createAuthService } = require('./auth-service');
const { createGoogle } = require('./google');
const { createMailer } = require('./mailer');
const { createArenaStore } = require('./arena-store');
const { createEventHub } = require('./events');
const { createApp } = require('./app');

function build(cfg, overrides = {}) {
  const db = overrides.db || new Db(cfg.databaseUrl);
  const mailer = overrides.mailer || createMailer(cfg.mail);
  const google = overrides.google || createGoogle(cfg.google);
  const auth = createAuthService({ db, cfg, mailer, google });
  const arenaStore = createArenaStore(db);
  const events = overrides.events || createEventHub(cfg.databaseUrl);
  const handler = createApp({ cfg, db, auth, arenaStore, events, now: overrides.now });
  const server = http.createServer(handler);
  server.requestTimeout = 30000;
  server.headersTimeout = 15000;
  return { server, db, events, mailer, auth };
}

module.exports = { build };

if (require.main === module) {
  const cfg = loadConfig();
  assertProductionConfig(cfg);
  const app = build(cfg);
  app.events.start();
  app.server.listen(cfg.port, () => console.log(`Card Universe API listening on ${cfg.port}`));
  const stop = () => { app.server.close(); app.events.stop().then(() => app.db.end()).then(() => process.exit(0)); };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  // Hourly housekeeping: expired gift links, stale rate-limit windows and old sessions.
  const housekeeping = () => Promise.all([
    app.db.arena(c => c.query('select cu.cleanup_expired()')),
    app.db.authService(async c => {
      await c.query("delete from cu_auth.rate_limits where window_start < now() - interval '1 day'");
      await c.query("delete from cu_auth.refresh_tokens where expires_at < now() - interval '30 days' or revoked_at < now() - interval '30 days'");
      await c.query("delete from cu_auth.email_tokens where expires_at < now() - interval '30 days'");
    }),
  ]).catch(e => console.error('housekeeping failed', e.message));
  setInterval(housekeeping, 3600_000).unref();
}

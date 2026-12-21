'use strict';
const http = require('node:http');
const { loadConfig, assertProductionConfig, applyProviderSettings, googleOn } = require('./config');
const { Db } = require('./db');
const { createAuthService } = require('./auth-service');
const { createPasskeyService } = require('./passkeys');
const { createGoogle } = require('./google');
const { createMailer } = require('./mailer');
const { createArenaStore } = require('./arena-store');
const { createClubStore } = require('./club-store');
const { createChampionshipStore } = require('./championship-store');
const { createEventHub } = require('./events');
const { createApp } = require('./app');
const { createArenaChat } = require('./arena-chat');
const { createDirectMessages } = require('./direct-messages');
const { createPush } = require('./push');
const { createSupport } = require('./support');
const { createPresence } = require('./presence');

function build(cfg, overrides = {}) {
  const db = overrides.db || new Db(cfg.databaseUrl);
  const mailer = overrides.mailer || createMailer(cfg.mail);
  const google = overrides.google || createGoogle(cfg.google);
  const auth = createAuthService({ db, cfg, mailer, google, ...(overrides.now ? { now: overrides.now } : {}) });
  const passkeys = createPasskeyService({ db, cfg, mailer, issueSession: auth.issueSession, limit: auth.limit });
  const arenaStore = createArenaStore(db);
  const clubStore = createClubStore(db, arenaStore);
  const champStore = createChampionshipStore(db, arenaStore);
  const presence = overrides.presence || createPresence({ db, now: overrides.now, grace: overrides.presenceGrace });
  const events = overrides.events || createEventHub(cfg.databaseUrl, { presence });
  presence.attach(events);

  const arenaChat = createArenaChat(db, arenaStore);
  const directMessages = createDirectMessages(db, arenaStore);
  const push = createPush({ cfg, db, arenaStore, clubStore, sender: overrides.pushSender });
  const support = createSupport(db);
  const handler = createApp({ cfg, db, auth, passkeys, arenaStore, clubStore, champStore, arenaChat, directMessages, events, push, presence, support, now: overrides.now });
  const server = http.createServer(handler);
  server.requestTimeout = 30000;
  server.headersTimeout = 15000;
  return { server, db, events, mailer, auth, passkeys, push, champStore, presence };
}

module.exports = { build };

async function loadProviderSettings(cfg) {
  const db = new Db(cfg.databaseUrl);
  try { applyProviderSettings(cfg, (await db.authService(c => c.query('select key, value from cu_auth.provider_settings'))).rows); }
  catch (e) { console.error('Could not read sign-in settings:', e.message); }
  finally { await db.end(); }
  console.log(`Sign-in: imported Firebase passwords ${cfg.firebaseScrypt ? 'accepted' : 'NOT configured'}; Google ${googleOn(cfg.google) ? 'on' : cfg.google.enabled === false ? 'off (GOOGLE_SIGNIN=off)' : 'off'}; passkeys ${cfg.passkeys.enabled ? 'on for ' + cfg.passkeys.rpId + ' (' + cfg.passkeys.origins.join(', ') + ')' : 'off'}; email ${cfg.mail.transport}.`);
}

// Copy from Firebase while moving off it (scripts/firebase-migrate.js), run by
// the API itself so the service account key stays in the host's secret settings.
// FIREBASE_SYNC = check | dry-run | import (once after start) or follow (import
// now and every FIREBASE_SYNC_MINUTES, default 10, until the setting is removed).
function startFirebaseSync(cfg, env = process.env) {
  const mode = (env.FIREBASE_SYNC || '').trim();
  if (!mode || mode === 'off') return;
  if (!env.FIREBASE_SERVICE_ACCOUNT || !env.DATABASE_ADMIN_URL) { console.error('[firebase-sync] FIREBASE_SERVICE_ACCOUNT and DATABASE_ADMIN_URL are required.'); return; }
  const { firebaseSync } = require('../scripts/firebase-migrate');
  const follow = mode === 'follow';
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      const r = await firebaseSync({ adminUrl: env.DATABASE_ADMIN_URL, serviceAccount: env.FIREBASE_SERVICE_ACCOUNT, mode: follow ? 'import' : mode });
      if (r.ok && (follow || mode === 'import')) await loadProviderSettings(cfg);
    } catch (e) { console.error('[firebase-sync] failed:', e.message); }
    finally { running = false; }
  };
  setTimeout(run, 5000).unref();
  if (follow) setInterval(run, Math.max(2, Number(env.FIREBASE_SYNC_MINUTES) || 10) * 60_000).unref();
}

if (require.main === module) (async () => {
  const cfg = loadConfig();
  assertProductionConfig(cfg);
  await loadProviderSettings(cfg);
  const app = build(cfg);
  app.events.start();
  app.push.start();
  console.log(`Notifications: ${app.push.enabled ? 'on' : 'off (no VAPID keys)'}.`);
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
      await c.query('delete from cu_auth.passkey_challenges where expires_at < now()');
    }),
  ]).catch(e => console.error('housekeeping failed', e.message));
  setInterval(housekeeping, 3600_000).unref();
  // 7.3 championships: closes qualification, starts the finals and settles timed-out final matches even when
  // nobody has the page open. Looks every minute around a close or finals weekend, otherwise every 15 minutes.
  const champs = require('../arena/championship.cjs');
  let champScan = 0, champClean = 0;
  setInterval(() => {
    const t = Date.now();
    if (!champs.busyWindow(t) && t - champScan < 15 * 60_000) return;
    champScan = t;
    champs.tick(app.champStore, t, { testing: !!cfg.arenaTesting }).catch(e => console.error('championship tick failed', e.message));
    if (t - champClean > 3600_000) { champClean = t; app.champStore.cleanup().catch(e => console.error('championship cleanup failed', e.message)); }
  }, 60_000).unref();
  startFirebaseSync(cfg);
})().catch(e => { console.error(e.message); process.exit(1); });

'use strict';
// All settings come from environment variables. Secrets never live in the repository.

function list(v) { return String(v || '').split(',').map(s => s.trim()).filter(Boolean); }
function int(v, d) { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.floor(n) : d; }

function loadConfig(env = process.env) {
  const cfg = {
    port: int(env.PORT, 8080),
    databaseUrl: env.DATABASE_URL,
    allowedOrigins: list(env.ALLOWED_ORIGINS),
    siteUrl: (env.SITE_URL || '').replace(/\/?$/, '/'),
    trustProxy: env.TRUST_PROXY === '1',
    // ARENA_TEST_MODE=1 (test site only): weekend tournaments can be started early
    // with two players, and this month's season reward can be claimed as a preview.
    arenaTesting: env.ARENA_TEST_MODE === '1',
    auth: {
      jwtSecret: env.AUTH_JWT_SECRET || '',
      issuer: env.AUTH_ISSUER || 'card-universe',
      audience: 'card-universe-api',
      accessTtlSeconds: int(env.ACCESS_TOKEN_TTL_SECONDS, 900),
      refreshTtlDays: int(env.REFRESH_TOKEN_TTL_DAYS, 365),
      refreshReuseGraceSeconds: int(env.REFRESH_REUSE_GRACE_SECONDS, 30),
      minPasswordLength: int(env.MIN_PASSWORD_LENGTH, 8),
    },
    google: {
      // GOOGLE_SIGNIN=off hides the Google button and refuses Google sign-in,
      // even when a client id was copied from Firebase. Accounts are kept.
      enabled: !/^(off|false|0|no)$/i.test(String(env.GOOGLE_SIGNIN || '').trim()),
      clientId: env.GOOGLE_CLIENT_ID || '',
      clientSecret: env.GOOGLE_CLIENT_SECRET || '',
      redirectUri: env.GOOGLE_REDIRECT_URI || '',
    },
    // Firebase Auth password hash parameters (Firebase console > Authentication >
    // Users > menu > Password hash parameters). Needed only to accept imported passwords.
    firebaseScrypt: env.FIREBASE_SCRYPT_SIGNER_KEY ? {
      signerKey: env.FIREBASE_SCRYPT_SIGNER_KEY,
      saltSeparator: env.FIREBASE_SCRYPT_SALT_SEPARATOR || '',
      rounds: int(env.FIREBASE_SCRYPT_ROUNDS, 8),
      memCost: int(env.FIREBASE_SCRYPT_MEM_COST, 14),
    } : null,
    // Passkeys (WebAuthn). The relying party ID is the site's domain, so passkeys
    // made on carduniverse.app work on every page of it. Origins are the site
    // addresses allowed to use them (by default the ALLOWED_ORIGINS on that domain).
    passkeys: {
      rpId: (env.WEBAUTHN_RP_ID || '').trim().toLowerCase(),
      rpName: env.WEBAUTHN_RP_NAME || 'Card Universe',
      origins: list(env.WEBAUTHN_ORIGINS),
    },
    // Reminder notifications (Web Push). Generate a key pair once with
    // `npx web-push generate-vapid-keys`; without keys reminders are off.
    push: {
      publicKey: (env.VAPID_PUBLIC_KEY || '').trim(),
      privateKey: (env.VAPID_PRIVATE_KEY || '').trim(),
      subject: (env.VAPID_SUBJECT || '').trim(),
    },
    mail: {
      // 'auto' (default) picks Brevo or Resend when its API key is set, otherwise 'log'.
      transport: (!env.MAIL_TRANSPORT || env.MAIL_TRANSPORT === 'auto')
        ? (env.CLOUDFLARE_EMAIL_TOKEN && env.CLOUDFLARE_ACCOUNT_ID ? 'cloudflare' : env.BREVO_API_KEY ? 'brevo' : env.RESEND_API_KEY ? 'resend' : 'log') : env.MAIL_TRANSPORT,
      from: env.MAIL_FROM || '',
      resendApiKey: env.RESEND_API_KEY || '',
      brevoApiKey: env.BREVO_API_KEY || '',
      cloudflareToken: env.CLOUDFLARE_EMAIL_TOKEN || '',
      cloudflareAccountId: env.CLOUDFLARE_ACCOUNT_ID || '',
    },
  };
  const pk = cfg.passkeys;
  if (!pk.rpId) { try { pk.rpId = new URL(cfg.siteUrl).hostname; } catch { pk.rpId = ''; } }
  if (!pk.origins.length && pk.rpId) {
    const site = (() => { try { return new URL(cfg.siteUrl).origin; } catch { return null; } })();
    pk.origins = [...new Set([site, ...cfg.allowedOrigins].filter(Boolean))].filter(o => {
      try { const h = new URL(o).hostname; return h === pk.rpId || h.endsWith('.' + pk.rpId); } catch { return false; }
    });
  }
  pk.enabled = !!(pk.rpId && pk.origins.length);
  return cfg;
}

function assertProductionConfig(cfg) {
  const problems = [];
  if (!cfg.databaseUrl) problems.push('DATABASE_URL is required.');
  if (Buffer.byteLength(cfg.auth.jwtSecret) < 32) problems.push('AUTH_JWT_SECRET must be at least 32 bytes.');
  if (!cfg.allowedOrigins.length) problems.push('ALLOWED_ORIGINS must list the website origin.');
  if (!/^https?:\/\//.test(cfg.siteUrl)) problems.push('SITE_URL must be the website address used in email links.');
  if (problems.length) throw new Error(problems.join(' '));
}

// Sign-in settings copied from Firebase by scripts/firebase-migrate.js
// (cu_auth.provider_settings). Environment values always win.
function applyProviderSettings(cfg, rows) {
  const byKey = Object.fromEntries((rows || []).map(r => [r.key, r.value]));
  const s = byKey.firebase_scrypt;
  if (!cfg.firebaseScrypt && s && typeof s.signerKey === 'string' && s.signerKey) {
    cfg.firebaseScrypt = { signerKey: s.signerKey, saltSeparator: s.saltSeparator || '', rounds: Number(s.rounds) || 8, memCost: Number(s.memCost) || 14 };
  }
  const g = byKey.google;
  if (!cfg.google.clientId && !cfg.google.clientSecret && g && g.clientId && g.clientSecret) {
    cfg.google.clientId = g.clientId;
    cfg.google.clientSecret = g.clientSecret;
  }
  if (cfg.google.clientId && !cfg.google.redirectUri && /^https:\/\//.test(cfg.siteUrl)) {
    cfg.google.redirectUri = new URL('oauth-callback.html', cfg.siteUrl).href;
  }
  return cfg;
}

const googleOn = g => !!(g && g.enabled !== false && g.clientId && g.clientSecret && g.redirectUri);

module.exports = { googleOn, loadConfig, assertProductionConfig, applyProviderSettings };

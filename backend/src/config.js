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
    mail: {
      transport: env.MAIL_TRANSPORT || 'log',
      from: env.MAIL_FROM || 'Card Universe <no-reply@example.invalid>',
      resendApiKey: env.RESEND_API_KEY || '',
    },
  };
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

module.exports = { loadConfig, assertProductionConfig };

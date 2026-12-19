'use strict';
const crypto = require('node:crypto');
const { HttpError } = require('./errors');

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);

// Google sign-in with the authorization-code flow and PKCE. The browser opens
// Google in a popup; the API swaps the code for an ID token using the client
// secret, then verifies the token's signature, issuer, audience and expiry.
function createGoogle(cfg, { fetch = globalThis.fetch, now = () => Date.now() } = {}) {
  let keys = null, keysUntil = 0;

  async function jwks() {
    if (keys && now() < keysUntil) return keys;
    const res = await fetch(CERTS_URL);
    if (!res.ok) throw new HttpError(502, 'auth/network-request-failed', 'Google sign-in is unavailable. Try again.');
    const body = await res.json();
    const age = /max-age=(\d+)/.exec(res.headers?.get?.('cache-control') || '');
    keys = new Map(body.keys.map(k => [k.kid, crypto.createPublicKey({ key: k, format: 'jwk' })]));
    keysUntil = now() + Math.min(Number(age?.[1] || 3600), 86400) * 1000;
    return keys;
  }

  async function verifyIdToken(idToken) {
    const parts = String(idToken).split('.');
    if (parts.length !== 3) throw new HttpError(401, 'auth/invalid-credential', 'Google sign-in failed.');
    const header = JSON.parse(Buffer.from(parts[0], 'base64url'));
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url'));
    if (header.alg !== 'RS256') throw new HttpError(401, 'auth/invalid-credential', 'Google sign-in failed.');
    let key = (await jwks()).get(header.kid);
    if (!key) { keysUntil = 0; key = (await jwks()).get(header.kid); }
    const ok = key && crypto.verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), key, Buffer.from(parts[2], 'base64url'));
    const t = now() / 1000;
    if (!ok || !ISSUERS.has(payload.iss) || payload.aud !== cfg.clientId || !(payload.exp > t) || typeof payload.sub !== 'string') {
      throw new HttpError(401, 'auth/invalid-credential', 'Google sign-in failed.');
    }
    return { sub: payload.sub, email: typeof payload.email === 'string' ? payload.email.toLowerCase() : null, emailVerified: payload.email_verified === true || payload.email_verified === 'true', name: payload.name || null };
  }

  async function exchange(code, codeVerifier) {
    if (cfg.enabled === false || !cfg.clientId || !cfg.clientSecret || !cfg.redirectUri) throw new HttpError(400, 'auth/operation-not-allowed', 'Google sign-in is not enabled.');
    if (typeof code !== 'string' || code.length > 2048 || typeof codeVerifier !== 'string' || !/^[A-Za-z0-9._~-]{43,128}$/.test(codeVerifier)) {
      throw new HttpError(400, 'auth/invalid-credential', 'Google sign-in failed.');
    }
    const res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code, code_verifier: codeVerifier, client_id: cfg.clientId, client_secret: cfg.clientSecret, redirect_uri: cfg.redirectUri, grant_type: 'authorization_code' }),
    });
    if (!res.ok) throw new HttpError(401, 'auth/invalid-credential', 'Google sign-in failed. Try again.');
    const body = await res.json();
    return verifyIdToken(body.id_token);
  }

  return { exchange, verifyIdToken, enabled: () => !!(cfg.clientId && cfg.clientSecret && cfg.redirectUri) };
}

module.exports = { createGoogle };

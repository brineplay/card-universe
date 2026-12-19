'use strict';
const crypto = require('node:crypto');

const b64u = buf => Buffer.from(buf).toString('base64url');
const json64 = obj => b64u(JSON.stringify(obj));

function signAccessToken(claims, { secret, issuer, audience, ttlSeconds, now = Date.now() }) {
  const iat = Math.floor(now / 1000);
  const payload = { ...claims, iss: issuer, aud: audience, iat, exp: iat + ttlSeconds };
  const head = json64({ alg: 'HS256', typ: 'JWT' }) + '.' + json64(payload);
  const sig = crypto.createHmac('sha256', secret).update(head).digest('base64url');
  return { token: head + '.' + sig, payload };
}

function verifyAccessToken(token, { secret, issuer, audience, now = Date.now() }) {
  if (typeof token !== 'string' || token.length > 4096) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  let header, payload;
  try {
    header = JSON.parse(Buffer.from(parts[0], 'base64url'));
    payload = JSON.parse(Buffer.from(parts[1], 'base64url'));
  } catch { return null; }
  if (!header || header.alg !== 'HS256') return null;
  const expected = crypto.createHmac('sha256', secret).update(parts[0] + '.' + parts[1]).digest();
  const actual = Buffer.from(parts[2], 'base64url');
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
  const t = Math.floor(now / 1000);
  if (payload.iss !== issuer || payload.aud !== audience) return null;
  if (typeof payload.exp !== 'number' || payload.exp <= t) return null;
  if (typeof payload.iat !== 'number' || payload.iat > t + 60) return null;
  if (typeof payload.sub !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(payload.sub)) return null;
  return payload;
}

const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
const sha256 = s => crypto.createHash('sha256').update(s).digest();

// New account IDs look like Firebase UIDs (28 alphanumerics) so both kinds sit
// side by side under the same validation everywhere.
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
function newUserId() {
  let out = '';
  while (out.length < 28) {
    const b = crypto.randomBytes(32);
    for (const x of b) { if (x < 248 && out.length < 28) out += ALPHABET[x % 62]; }
  }
  return out;
}

module.exports = { signAccessToken, verifyAccessToken, randomToken, sha256, newUserId };

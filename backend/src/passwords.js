'use strict';
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const scrypt = promisify(crypto.scrypt);

// Native hashes: scrypt N=2^15, r=8, p=1, 64-byte key, 16-byte salt.
const NATIVE = { N: 32768, r: 8, p: 1, keylen: 64 };
const maxmem = (N, r) => 256 * N * r + 1024 * 1024;

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password.normalize('NFC'), salt, NATIVE.keylen, { N: NATIVE.N, r: NATIVE.r, p: NATIVE.p, maxmem: maxmem(NATIVE.N, NATIVE.r) });
  return ['scrypt', NATIVE.N, NATIVE.r, NATIVE.p, salt.toString('base64'), key.toString('base64')].join('$');
}

function b64(s) { return Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64'); }

// Firebase Auth's modified scrypt: derive a key from the password and
// salt+separator, then AES-256-CTR-encrypt the project signer key with it.
// See https://github.com/firebase/scrypt.
async function firebaseHash(password, saltB64, params) {
  const N = 2 ** params.memCost, r = params.rounds;
  const salt = Buffer.concat([b64(saltB64), b64(params.saltSeparator)]);
  const derived = await scrypt(Buffer.from(password, 'utf8'), salt, 64, { N, r, p: 1, maxmem: maxmem(N, r) });
  const cipher = crypto.createCipheriv('aes-256-ctr', derived.subarray(0, 32), Buffer.alloc(16, 0));
  return Buffer.concat([cipher.update(b64(params.signerKey)), cipher.final()]);
}

function safeEqual(a, b) { return a.length === b.length && crypto.timingSafeEqual(a, b); }

// Returns { ok, rehash } — rehash is true when the stored hash should be
// upgraded to the native format after a successful sign-in.
async function verifyPassword(password, stored, firebaseParams) {
  if (typeof stored !== 'string' || typeof password !== 'string') return { ok: false };
  const parts = stored.split('$');
  if (parts[0] === 'scrypt' && parts.length === 6) {
    const [, N, r, p, salt, hash] = parts;
    const expected = Buffer.from(hash, 'base64');
    const key = await scrypt(password.normalize('NFC'), Buffer.from(salt, 'base64'), expected.length, { N: +N, r: +r, p: +p, maxmem: maxmem(+N, +r) });
    const ok = safeEqual(key, expected);
    return { ok, rehash: ok && (+N !== NATIVE.N || +r !== NATIVE.r || +p !== NATIVE.p) };
  }
  if (parts[0] === 'fbscrypt' && parts.length === 3) {
    if (!firebaseParams) return { ok: false, unavailable: true };
    const actual = await firebaseHash(password, parts[1], firebaseParams);
    const ok = safeEqual(actual, b64(parts[2]));
    return { ok, rehash: ok };
  }
  return { ok: false };
}

// Spend comparable time when the account does not exist.
const DUMMY = 'scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA==$' + Buffer.alloc(64).toString('base64');
async function burnTime(password) { await verifyPassword(String(password || ''), DUMMY); }

function firebaseStoredHash(passwordHash, salt) { return 'fbscrypt$' + salt + '$' + passwordHash; }

module.exports = { hashPassword, verifyPassword, firebaseHash, firebaseStoredHash, burnTime };

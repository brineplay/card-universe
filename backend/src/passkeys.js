'use strict';
// Passkeys (WebAuthn): Face ID, Touch ID, fingerprint, Windows Hello, phone
// screen lock or a security key instead of a password.
//
// A signed-in player with a verified email adds a passkey; anyone can then sign
// in with it. Challenges are stored server-side and used once, because the API
// is called cross-origin without cookies. Signature checks are done by
// @simplewebauthn/server; this file decides who may do what.
const crypto = require('node:crypto');
const {
  generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse,
} = require('@simplewebauthn/server');
const { HttpError } = require('./errors');

const CHALLENGE_TTL_SECONDS = 300;
const MAX_PASSKEYS = 20;
const B64U = /^[A-Za-z0-9_-]+$/;

// Well-known passkey providers by AAGUID (github.com/passkeydeveloper/passkey-authenticator-aaguids).
const PROVIDERS = {
  'fbfc3007-154e-4ecc-8c0b-6e020557d7bd': 'iCloud Keychain',
  'dd4ec289-e01d-41c9-bb89-70fa845d4bf2': 'iCloud Keychain',
  'ea9b8d66-4d01-1d21-3ce4-b6b48cb575d4': 'Google Password Manager',
  'adce0002-35bc-c60a-648b-0b25f1f05503': 'Chrome on Mac',
  '08987058-cadc-4b81-b6e1-30de50dcbe96': 'Windows Hello',
  '9ddd1817-af5a-4672-a2b9-3e3dd95000a9': 'Windows Hello',
  '6028b017-b1d4-4c02-b4b3-afcdafc96bb2': 'Windows Hello',
  '53414d53-554e-4700-0000-000000000000': 'Samsung Pass',
  'bada5566-a7aa-401f-bd96-45619a55120d': '1Password',
  'd548826e-79b4-db40-a3d8-11116f7e8349': 'Bitwarden',
  '531126d6-e717-415c-9320-3d9aa6981239': 'Dashlane',
  'b84e4048-15dc-4dd0-8640-f4f60813c8af': 'NordPass',
  '0ea242b4-43c4-4a1b-8b17-dd6d0b6baec6': 'Keeper',
};

function deviceFromUserAgent(ua) {
  const s = String(ua || '');
  if (/iPhone/.test(s)) return 'iPhone';
  if (/iPad/.test(s)) return 'iPad';
  if (/Android/.test(s)) return 'Android';
  if (/CrOS/.test(s)) return 'Chromebook';
  if (/Macintosh|Mac OS X/.test(s)) return 'Mac';
  if (/Windows/.test(s)) return 'Windows';
  if (/Linux/.test(s)) return 'Linux';
  return null;
}

function passkeyName(aaguid, userAgent) {
  const provider = PROVIDERS[aaguid] || null;
  const device = deviceFromUserAgent(userAgent);
  const name = provider && device && !(provider === 'Windows Hello' && device === 'Windows') ? `${provider} (${device})` : provider || device || 'Passkey';
  return name.slice(0, 64);
}

// WebAuthn user handles are at most 64 bytes. Account IDs are 28 characters;
// longer imported IDs are hashed. Never personal data.
const userHandle = uid => (Buffer.byteLength(uid) <= 64 ? Buffer.from(uid) : crypto.createHash('sha256').update(uid).digest());

function publicPasskey(p) {
  return { id: p.id, name: p.name, createdAt: new Date(p.created_at).getTime(), lastUsedAt: p.last_used_at ? new Date(p.last_used_at).getTime() : null, synced: !!p.backed_up };
}

function createPasskeyService({ db, cfg, mailer, issueSession, limit }) {
  const P = cfg.passkeys;
  const failed = () => new HttpError(400, 'auth/passkey-failed', 'This passkey could not be used. Try again, or sign in with your email or Google.');
  const off = () => new HttpError(400, 'auth/operation-not-allowed', 'Passkeys are not enabled on this server.');

  // The challenge the browser signed, read from clientDataJSON before verifying.
  function challengeOf(response) {
    const json = response && typeof response === 'object' && response.response && response.response.clientDataJSON;
    if (typeof json !== 'string' || json.length > 4096 || !B64U.test(json)) throw failed();
    let data;
    try { data = JSON.parse(Buffer.from(json, 'base64url').toString('utf8')); } catch { throw failed(); }
    if (!data || typeof data.challenge !== 'string' || !B64U.test(data.challenge) || data.challenge.length > 128) throw failed();
    return data.challenge;
  }

  // Each challenge works once, and only for what it was issued for. Consumed in
  // its own transaction so a failed attempt still burns it.
  async function consume(challenge, purpose, uid = null) {
    const row = await db.authService(c => c.query(
      `delete from cu_auth.passkey_challenges where challenge = $1 and purpose = $2 and user_id is not distinct from $3
       returning expires_at > now() as fresh`, [challenge, purpose, uid]).then(r => r.rows[0]));
    if (!row || !row.fresh) throw new HttpError(400, 'auth/passkey-expired', 'This passkey request expired. Try again.');
  }

  async function store(challenge, purpose, uid = null) {
    await db.authService(c => c.query(
      `insert into cu_auth.passkey_challenges(challenge, purpose, user_id, expires_at) values ($1, $2, $3, now() + make_interval(secs => $4))`,
      [challenge, purpose, uid, CHALLENGE_TTL_SECONDS]));
  }

  async function registrationOptions(uid) {
    if (!P.enabled) throw off();
    await limit('passkey-register:' + uid, 20, 3600);
    const { u, existing } = await db.authService(async c => ({
      u: (await c.query('select * from cu_auth.users where id = $1', [uid])).rows[0],
      existing: (await c.query('select credential_id, transports from cu_auth.passkeys where user_id = $1', [uid])).rows,
    }));
    if (!u || u.disabled) throw new HttpError(401, 'auth/session-expired', 'Please sign in again.');
    if (existing.length >= MAX_PASSKEYS) throw new HttpError(400, 'auth/too-many-passkeys', `An account can have up to ${MAX_PASSKEYS} passkeys. Remove one first.`);
    const label = u.email || u.display_name || 'Card Universe player';
    const options = await generateRegistrationOptions({
      rpName: P.rpName, rpID: P.rpId,
      userID: userHandle(u.id), userName: label, userDisplayName: u.display_name || label,
      timeout: CHALLENGE_TTL_SECONDS * 1000,
      attestationType: 'none',
      excludeCredentials: existing.map(p => ({ id: p.credential_id, transports: p.transports })),
      // A passkey replaces the password, so the device must check it is the owner
      // (Face ID, fingerprint, PIN or screen lock).
      authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
    });
    await store(options.challenge, 'register', uid);
    return options;
  }

  async function register(uid, { response }, userAgent) {
    if (!P.enabled) throw off();
    const challenge = challengeOf(response);
    await consume(challenge, 'register', uid);
    let info;
    try {
      const v = await verifyRegistrationResponse({ response, expectedChallenge: challenge, expectedOrigin: P.origins, expectedRPID: P.rpId, requireUserVerification: true });
      if (!v.verified) throw failed();
      info = v.registrationInfo;
    } catch (e) {
      if (e instanceof HttpError) throw e;
      throw new HttpError(400, 'auth/passkey-failed', 'This passkey could not be added. Try again.');
    }
    const cred = info.credential;
    if (typeof cred.id !== 'string' || !B64U.test(cred.id) || cred.id.length < 16 || cred.id.length > 1400) throw failed();
    const transports = (Array.isArray(cred.transports) ? cred.transports : []).filter(t => typeof t === 'string' && /^[a-z-]{1,16}$/.test(t)).slice(0, 8);
    const aaguid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(info.aaguid) && !/^0{8}-/.test(info.aaguid) ? info.aaguid : null;
    const { row, email } = await db.authService(async c => {
      const u = (await c.query('select * from cu_auth.users where id = $1 for update', [uid])).rows[0];
      if (!u || u.disabled) throw new HttpError(401, 'auth/session-expired', 'Please sign in again.');
      const count = (await c.query('select count(*)::int n from cu_auth.passkeys where user_id = $1', [uid])).rows[0].n;
      if (count >= MAX_PASSKEYS) throw new HttpError(400, 'auth/too-many-passkeys', `An account can have up to ${MAX_PASSKEYS} passkeys. Remove one first.`);
      const r = await c.query(
        `insert into cu_auth.passkeys(user_id, credential_id, public_key, sign_count, transports, aaguid, backed_up, name)
         values ($1, $2, $3, $4, $5, $6, $7, $8) on conflict (credential_id) do nothing returning *`,
        [uid, cred.id, Buffer.from(cred.publicKey), cred.counter || 0, transports, aaguid, !!info.credentialBackedUp, passkeyName(aaguid, userAgent)]);
      if (!r.rowCount) throw new HttpError(409, 'auth/passkey-exists', 'This passkey is already added.');
      return { row: r.rows[0], email: u.email };
    });
    // Tell the owner, so a passkey added from a stolen session does not go unnoticed.
    if (email) await mailer.passkeyAdded(email, row.name, cfg.siteUrl + 'account.html').catch(() => {});
    return { passkey: publicPasskey(row) };
  }

  async function list(uid) {
    const rows = await db.authService(c => c.query('select * from cu_auth.passkeys where user_id = $1 order by created_at', [uid]).then(r => r.rows));
    return {
      passkeys: rows.map(publicPasskey),
      // For the browser's Signal API, so password managers drop removed passkeys.
      rpId: P.rpId || null, userHandle: userHandle(uid).toString('base64url'), credentialIds: rows.map(r => r.credential_id),
    };
  }

  async function remove(uid, id) {
    const n = await db.authService(c => c.query('delete from cu_auth.passkeys where id = $1 and user_id = $2', [id, uid]).then(r => r.rowCount));
    if (!n) throw new HttpError(404, 'not-found', 'This passkey was already removed.');
    return list(uid);
  }

  async function signInOptions(ip) {
    if (!P.enabled) throw off();
    await limit('passkey-options:ip:' + ip, 120, 900);
    // No allowCredentials: the device offers every passkey it has for this site,
    // so players do not even type their email.
    const options = await generateAuthenticationOptions({ rpID: P.rpId, userVerification: 'required', timeout: CHALLENGE_TTL_SECONDS * 1000 });
    await store(options.challenge, 'signin');
    return options;
  }

  async function signIn({ response }, ip, userAgent) {
    if (!P.enabled) throw off();
    await limit('passkey-signin:ip:' + ip, 50, 900);
    const challenge = challengeOf(response);
    await consume(challenge, 'signin');
    if (typeof response.id !== 'string' || !B64U.test(response.id) || response.id.length > 1400 || response.rawId !== response.id) throw failed();
    const pk = await db.authService(c => c.query('select * from cu_auth.passkeys where credential_id = $1', [response.id]).then(r => r.rows[0]));
    if (!pk) throw new HttpError(404, 'auth/passkey-not-found', 'This passkey is no longer linked to a Card Universe account. Sign in with your email or Google.');
    const handle = response.response && response.response.userHandle;
    if (handle !== undefined && handle !== null && handle !== userHandle(pk.user_id).toString('base64url')) throw failed();
    let info;
    try {
      const v = await verifyAuthenticationResponse({
        response, expectedChallenge: challenge, expectedOrigin: P.origins, expectedRPID: P.rpId, requireUserVerification: true,
        credential: { id: pk.credential_id, publicKey: new Uint8Array(pk.public_key), counter: Number(pk.sign_count), transports: pk.transports },
      });
      if (!v.verified) throw failed();
      info = v.authenticationInfo;
    } catch (e) {
      if (e instanceof HttpError) throw e;
      throw failed();
    }
    return db.authService(async c => {
      const updated = await c.query(
        `update cu_auth.passkeys set sign_count = greatest(sign_count, $2), backed_up = $3, last_used_at = now()
          where id = $1 and sign_count = $4 returning id`, [pk.id, info.newCounter, !!info.credentialBackedUp, pk.sign_count]);
      if (!updated.rowCount) throw failed(); // used concurrently: a cloned authenticator
      const u = (await c.query('update cu_auth.users set last_sign_in_at = now() where id = $1 and not disabled returning *', [pk.user_id])).rows[0];
      if (!u) throw new HttpError(403, 'auth/user-disabled', 'This account is disabled.');
      return issueSession(c, u, userAgent);
    });
  }

  return { registrationOptions, register, list, remove, signInOptions, signIn };
}

module.exports = { createPasskeyService, passkeyName, userHandle };

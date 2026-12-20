'use strict';
const crypto = require('node:crypto');
const { HttpError } = require('./errors');
const { signAccessToken, randomToken, sha256, newUserId } = require('./tokens');
const { hashPassword, verifyPassword, burnTime } = require('./passwords');

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,63}$/;
const VERIFY_TTL = '3 days', RESET_TTL = '1 hour';

function normalizeEmail(v) {
  const e = typeof v === 'string' ? v.trim().toLowerCase() : '';
  if (e.length > 254 || !EMAIL.test(e)) throw new HttpError(400, 'auth/invalid-email', 'Enter a valid email address.');
  return e;
}

function publicUser(u) {
  return { uid: u.id, email: u.email, emailVerified: u.email_verified, displayName: u.display_name || null, providers: [u.password_hash ? 'password' : null, u.google_sub ? 'google.com' : null].filter(Boolean) };
}

function createAuthService({ db, cfg, mailer, google, now = () => Date.now() }) {
  const A = cfg.auth;
  const invalid = () => new HttpError(400, 'auth/invalid-credential', 'Email or password is incorrect.');

  function checkPassword(p) {
    if (typeof p !== 'string' || p.length < A.minPasswordLength || p.length > 128) {
      throw new HttpError(400, 'auth/weak-password', `Choose a password with at least ${A.minPasswordLength} characters.`);
    }
  }

  // Counts every attempt in its own committed transaction, so failures count.
  async function limit(key, max, windowSeconds) {
    const hits = await db.authService(c => c.query(
      `insert into cu_auth.rate_limits as r (key, window_start, hits) values ($1, now(), 1)
       on conflict (key) do update set
         window_start = case when r.window_start < now() - make_interval(secs => $2) then now() else r.window_start end,
         hits = case when r.window_start < now() - make_interval(secs => $2) then 1 else r.hits + 1 end
       returning hits`, [key, windowSeconds]).then(r => r.rows[0].hits));
    if (hits > max) throw new HttpError(429, 'auth/too-many-requests', 'Too many attempts. Wait a few minutes and try again.');
  }

  function access(u, family) {
    const { token, payload } = signAccessToken(
      { sub: u.id, email: u.email, email_verified: !!u.email_verified, sid: family },
      { secret: A.jwtSecret, issuer: A.issuer, audience: A.audience, ttlSeconds: A.accessTtlSeconds, now: now() });
    return { accessToken: token, expiresAt: payload.exp * 1000 };
  }

  async function newRefresh(c, userId, family, userAgent) {
    const refreshToken = randomToken(32);
    await c.query(
      `insert into cu_auth.refresh_tokens(user_id, family, token_hash, expires_at, user_agent)
       values ($1, $2, $3, now() + make_interval(days => $4), $5)`,
      [userId, family, sha256(refreshToken), A.refreshTtlDays, String(userAgent || '').slice(0, 256)]);
    return refreshToken;
  }

  async function session(c, u, userAgent, family = crypto.randomUUID()) {
    const refreshToken = await newRefresh(c, u.id, family, userAgent);
    return { ...access(u, family), refreshToken, user: publicUser(u) };
  }

  async function emailToken(c, u, purpose, ttl) {
    const token = randomToken(32);
    await c.query(`update cu_auth.email_tokens set used_at = now() where user_id = $1 and purpose = $2 and used_at is null`, [u.id, purpose]);
    await c.query(
      `insert into cu_auth.email_tokens(token_hash, user_id, purpose, email, expires_at) values ($1, $2, $3, $4, now() + $5::interval)`,
      [sha256(token), u.id, purpose, u.email, ttl]);
    return token;
  }

  const link = (kind, token) => cfg.siteUrl + 'account.html#' + kind + '=' + token;

  async function signUp({ email, password }, ip, userAgent, lang) {
    email = normalizeEmail(email);
    checkPassword(password);
    await limit('signup:ip:' + ip, 10, 3600);
    const hash = await hashPassword(password);
    let verifyToken;
    const result = await db.authService(async c => {
      const exists = await c.query('select 1 from cu_auth.users where email = $1', [email]);
      if (exists.rowCount) throw new HttpError(409, 'auth/email-already-in-use', 'An account already exists for this email. Sign in or reset your password.');
      const u = (await c.query(
        `insert into cu_auth.users(id, email, password_hash, password_updated_at, last_sign_in_at) values ($1, $2, $3, now(), now()) returning *`,
        [newUserId(), email, hash])).rows[0];
      verifyToken = await emailToken(c, u, 'verify', VERIFY_TTL);
      return session(c, u, userAgent);
    });
    await mailer.verification(email, link('verify', verifyToken), lang).catch(() => {});
    return result;
  }

  async function signIn({ email, password }, ip, userAgent) {
    email = normalizeEmail(email);
    if (typeof password !== 'string' || !password || password.length > 128) throw invalid();
    await limit('signin:ip:' + ip, 50, 900);
    await limit('signin:email:' + email, 10, 900);
    const u = await db.authService(c => c.query('select * from cu_auth.users where email = $1', [email]).then(r => r.rows[0]));
    if (!u || !u.password_hash) { await burnTime(password); throw invalid(); }
    const check = await verifyPassword(password, u.password_hash, cfg.firebaseScrypt);
    if (check.unavailable) throw new HttpError(400, 'auth/password-reset-required', 'For security, reset your password once to continue. Your progress is safe.');
    if (!check.ok) throw invalid();
    if (u.disabled) throw new HttpError(403, 'auth/user-disabled', 'This account is disabled.');
    const rehash = check.rehash ? await hashPassword(password) : null;
    return db.authService(async c => {
      const fresh = (await c.query(
        `update cu_auth.users set last_sign_in_at = now(),
           password_hash = coalesce($2, password_hash),
           password_updated_at = case when $2 is null then password_updated_at else now() end
         where id = $1 and password_hash = $3 returning *`, [u.id, rehash, u.password_hash])).rows[0];
      if (!fresh) throw invalid(); // password changed concurrently
      return session(c, fresh, userAgent);
    });
  }

  async function signInWithGoogle({ code, codeVerifier }, ip, userAgent) {
    await limit('google:ip:' + ip, 50, 900);
    const g = await google.exchange(code, codeVerifier);
    return db.authService(async c => {
      let u = (await c.query('select * from cu_auth.users where google_sub = $1 for update', [g.sub])).rows[0];
      if (!u && g.email && g.emailVerified) {
        const byEmail = (await c.query('select * from cu_auth.users where email = $1 for update', [g.email])).rows[0];
        if (byEmail && !byEmail.google_sub) {
          // Google has proven ownership of this email. If the existing account
          // never verified it, drop its password so a squatter cannot keep access.
          u = (await c.query(
            `update cu_auth.users set google_sub = $2, email_verified = true,
               password_hash = case when email_verified then password_hash else null end
             where id = $1 returning *`, [byEmail.id, g.sub])).rows[0];
          if (!byEmail.email_verified) await c.query('delete from cu_auth.passkeys where user_id = $1', [byEmail.id]);
        } else if (byEmail) {
          throw new HttpError(409, 'auth/account-exists-with-different-credential', 'This email is linked to a different Google account.');
        }
      }
      if (!u) {
        u = (await c.query(
          `insert into cu_auth.users(id, email, email_verified, google_sub, display_name) values ($1, $2, $3, $4, $5) returning *`,
          [newUserId(), g.email, !!(g.email && g.emailVerified), g.sub, g.name ? String(g.name).slice(0, 128) : null])).rows[0];
      }
      if (u.disabled) throw new HttpError(403, 'auth/user-disabled', 'This account is disabled.');
      u = (await c.query('update cu_auth.users set last_sign_in_at = now() where id = $1 returning *', [u.id])).rows[0];
      return session(c, u, userAgent);
    });
  }

  async function refresh({ refreshToken }, userAgent) {
    if (typeof refreshToken !== 'string' || refreshToken.length < 20 || refreshToken.length > 100) {
      throw new HttpError(401, 'auth/session-expired', 'Please sign in again.');
    }
    const expired = () => new HttpError(401, 'auth/session-expired', 'Please sign in again.');
    const result = await db.authService(async c => {
      const row = (await c.query(
        `select t.*, u.disabled, u.sessions_valid_after,
                (t.used_at is not null and t.used_at > now() - make_interval(secs => $2)) as in_grace
           from cu_auth.refresh_tokens t join cu_auth.users u on u.id = t.user_id
          where t.token_hash = $1 for update of t`, [sha256(refreshToken), A.refreshReuseGraceSeconds])).rows[0];
      if (!row || row.revoked_at || row.disabled || new Date(row.expires_at) <= new Date() || new Date(row.created_at) < new Date(row.sessions_valid_after)) throw expired();
      if (row.used_at && !row.in_grace) {
        // A rotated token was presented again: treat the family as stolen.
        await c.query('update cu_auth.refresh_tokens set revoked_at = now() where family = $1 and revoked_at is null', [row.family]);
        return null; // commit the revocation, then reject
      }
      if (!row.used_at) await c.query('update cu_auth.refresh_tokens set used_at = now() where id = $1', [row.id]);
      const u = (await c.query('select * from cu_auth.users where id = $1', [row.user_id])).rows[0];
      const next = await newRefresh(c, u.id, row.family, userAgent);
      return { ...access(u, row.family), refreshToken: next, user: publicUser(u) };
    });
    if (!result) throw expired();
    return result;
  }

  async function signOut({ refreshToken }) {
    if (typeof refreshToken !== 'string' || refreshToken.length > 100) return { ok: true };
    await db.authService(c => c.query(
      `update cu_auth.refresh_tokens set revoked_at = now()
        where family = (select family from cu_auth.refresh_tokens where token_hash = $1) and revoked_at is null`, [sha256(refreshToken)]));
    return { ok: true };
  }

  async function sendVerification(uid, lang) {
    await limit('verify:' + uid, 5, 3600);
    let target = null;
    await db.authService(async c => {
      const u = (await c.query('select * from cu_auth.users where id = $1', [uid])).rows[0];
      if (!u || u.email_verified || !u.email || u.disabled) return;
      target = { email: u.email, token: await emailToken(c, u, 'verify', VERIFY_TTL) };
    });
    if (target) await mailer.verification(target.email, link('verify', target.token), lang);
    return { ok: true };
  }

  async function useEmailToken(c, token, purpose) {
    if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null;
    const row = (await c.query(
      `update cu_auth.email_tokens t set used_at = now()
         from cu_auth.users u
        where t.token_hash = $1 and t.purpose = $2 and t.used_at is null and t.expires_at > now()
          and u.id = t.user_id and u.email = t.email and not u.disabled
        returning t.user_id`, [sha256(token), purpose])).rows[0];
    return row ? row.user_id : null;
  }

  async function confirmVerification({ token }) {
    return db.authService(async c => {
      const uid = await useEmailToken(c, token, 'verify');
      if (!uid) throw new HttpError(400, 'auth/expired-action-code', 'This verification link expired or was already used. Send a new one from Account.');
      await c.query('update cu_auth.users set email_verified = true where id = $1', [uid]);
      return { ok: true };
    });
  }

  async function sendPasswordReset({ email }, ip, lang) {
    email = normalizeEmail(email);
    await limit('reset:ip:' + ip, 20, 3600);
    await limit('reset:email:' + email, 5, 3600);
    let token = null;
    await db.authService(async c => {
      const u = (await c.query('select * from cu_auth.users where email = $1 and not disabled', [email])).rows[0];
      if (u) token = await emailToken(c, u, 'reset', RESET_TTL);
    });
    if (token) await mailer.passwordReset(email, link('reset', token), lang);
    return { ok: true }; // same answer whether or not the account exists
  }

  async function confirmPasswordReset({ token, password }, ip) {
    checkPassword(password);
    await limit('reset-confirm:ip:' + ip, 30, 3600);
    const hash = await hashPassword(password);
    return db.authService(async c => {
      const uid = await useEmailToken(c, token, 'reset');
      if (!uid) throw new HttpError(400, 'auth/expired-action-code', 'This reset link expired or was already used. Request a new one.');
      // The reset link proves the email; every existing session is signed out.
      await c.query(
        `update cu_auth.users set password_hash = $2, password_updated_at = now(), email_verified = true,
           sessions_valid_after = now() where id = $1`, [uid, hash]);
      await c.query('update cu_auth.refresh_tokens set revoked_at = now() where user_id = $1 and revoked_at is null', [uid]);
      // Passkeys too: a reset is how a player takes back an account someone else got into.
      await c.query('delete from cu_auth.passkeys where user_id = $1', [uid]);
      return { ok: true };
    });
  }

  async function me(uid) {
    const u = await db.authService(c => c.query('select * from cu_auth.users where id = $1', [uid]).then(r => r.rows[0]));
    if (!u || u.disabled) throw new HttpError(401, 'auth/session-expired', 'Please sign in again.');
    return publicUser(u);
  }

  return { signUp, signIn, signInWithGoogle, refresh, signOut, sendVerification, confirmVerification, sendPasswordReset, confirmPasswordReset, me, normalizeEmail,
    // For other sign-in methods (passkeys.js).
    issueSession: (c, u, userAgent) => session(c, u, userAgent), limit };
}

module.exports = { createAuthService, publicUser };

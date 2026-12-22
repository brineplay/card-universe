'use strict';
const crypto = require('node:crypto');
const { HttpError, fromDatabase } = require('./errors');
const { verifyAccessToken } = require('./tokens');
const { googleOn } = require('./config');
const { pickLang } = require('./mail-texts');
const { dispatch, liveList, spectate, findPlayers, profile } = require('../arena/service.cjs');
const clubs = require('../clubs/service.cjs');
const { openBox, issueDraws, confirmOffline } = require('./boxes');
const champs = require('../arena/championship.cjs');

const SMALL = 16 * 1024, SAVE = 640 * 1024;
const ARENA_ERRORS = { 'invalid-argument': 400, 'failed-precondition': 400, 'permission-denied': 403, unauthenticated: 401, 'resource-exhausted': 429 };

function createApp({ cfg, db, auth, passkeys, arenaStore, clubStore, champStore = null, arenaChat, directMessages, events, push = null, presence = null, support = null, now = () => Date.now() }) {
  const routes = [];
  const invites = require('./invites').createInvites({ db, arenaStore, cfg, now });
  const on = (method, pattern, access, handler, limit = SMALL) => routes.push({ method, re: new RegExp('^' + pattern + '$'), access, handler, limit });

  // ---- helpers -----------------------------------------------------------
  const playerClaims = t => ({ sub: t.sub, email: t.email || null, email_verified: t.email_verified === true });
  const need = (cond, msg = 'Invalid request.') => { if (!cond) throw new HttpError(400, 'invalid-argument', msg); };
  const isUuid = s => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s);
  const asPlayer = (ctx, fn) => db.player(playerClaims(ctx.token), fn);
  const configOut = r => r ? { daily: r.daily, weekly: r.weekly, rewardPercent: r.reward_percent, announcement: r.announcement, updatedAt: new Date(r.updated_at).getTime() } : {};
  const ua = req => String(req.headers['user-agent'] || '').slice(0, 256);

  // ---- accounts (replaces Firebase Auth) -----------------------------------
  on('GET', '/v1/auth/config', 'none', () => ({
    google: googleOn(cfg.google),
    googleClientId: cfg.google.clientId || null, googleRedirectUri: cfg.google.redirectUri || null,
    minPasswordLength: cfg.auth.minPasswordLength,
    passkeys: !!cfg.passkeys.enabled,
  }));
  // ---- notifications (Web Push) -------------------------------------------------
  // A device turns notifications on or off. Signed-in devices are linked to the
  // account: the daily reminder is skipped once today's reward is claimed, and
  // messages, friend requests, invitations and club news reach the account's devices.
  on('GET', '/v1/push/key', 'none', () => ({ enabled: !!(push && push.enabled), publicKey: push && push.enabled ? push.publicKey : null }));
  on('POST', '/v1/push/subscribe', 'optional', async ctx => {
    if (!push || !push.enabled) throw new HttpError(400, 'failed-precondition', 'Reminders are not available.');
    const b = ctx.body || {}, s = b.subscription || {}, k = s.keys || {};
    need(typeof s.endpoint === 'string' && typeof k.p256dh === 'string' && typeof k.auth === 'string', 'Invalid push subscription.');
    // 7.2: the device's notification types (messages, friends, challenges, club,
    // quests, season); older app versions send none and keep what they had. A device
    // that signed out says so (signedOut), which removes its link to the account.
    need(b.topics === undefined || (Array.isArray(b.topics) && b.topics.length <= 10 && b.topics.every(t => typeof t === 'string' && t.length <= 20)), 'Invalid notification types.');
    const args = [s.endpoint, k.p256dh, k.auth, typeof b.lang === 'string' ? b.lang.slice(0, 2) : 'en', Number.isInteger(b.tz) ? b.tz : 0, b.daily !== false, b.weekend !== false,
      b.topics === undefined ? null : b.topics, !ctx.token && b.signedOut === true];
    const sql = 'select cu.push_save($1, $2, $3, $4, $5, $6, $7, $8::text[], $9)';
    if (ctx.token) await asPlayer(ctx, c => c.query(sql, args)); else await db.anon(c => c.query(sql, args));
    return { ok: true };
  });
  // "Send a test notification" in Settings: to this device only, once a minute.
  const pushTests = new Map();
  setInterval(() => pushTests.clear(), 60 * 1000).unref();
  on('POST', '/v1/push/test', 'none', async ctx => {
    if (!push || !push.enabled) throw new HttpError(400, 'failed-precondition', 'Notifications are not available.');
    need(typeof ctx.body.endpoint === 'string' && ctx.body.endpoint.length <= 1000);
    const k = 'e:' + ctx.body.endpoint, ip = 'i:' + ctx.ip;
    if (pushTests.has(k) || (pushTests.get(ip) || 0) >= 10) throw new HttpError(429, 'resource-exhausted', 'Wait a minute before sending another test.');
    pushTests.set(k, 1); pushTests.set(ip, (pushTests.get(ip) || 0) + 1);
    const sent = await push.test(ctx.body.endpoint, typeof ctx.body.lang === 'string' ? ctx.body.lang.slice(0, 2) : null);
    if (!sent) throw new HttpError(404, 'not-found', 'Turn notifications on first.');
    return { ok: true };
  });
  on('POST', '/v1/push/unsubscribe', 'none', async ctx => {
    need(typeof ctx.body.endpoint === 'string' && ctx.body.endpoint.length <= 1000);
    await db.anon(c => c.query('select cu.push_delete($1)', [ctx.body.endpoint]));
    return { ok: true };
  });

  on('POST', '/v1/auth/signup', 'none', ctx => auth.signUp(ctx.body, ctx.ip, ua(ctx.req), pickLang(ctx.req)));
  on('POST', '/v1/auth/signin', 'none', ctx => auth.signIn(ctx.body, ctx.ip, ua(ctx.req)));
  on('POST', '/v1/auth/google', 'none', ctx => {
    if (!googleOn(cfg.google)) throw new HttpError(400, 'auth/operation-not-allowed', 'Google sign-in is not enabled.');
    return auth.signInWithGoogle(ctx.body, ctx.ip, ua(ctx.req));
  });
  on('POST', '/v1/auth/refresh', 'none', ctx => auth.refresh(ctx.body, ua(ctx.req)));
  on('POST', '/v1/auth/signout', 'none', ctx => auth.signOut(ctx.body));
  on('POST', '/v1/auth/verify/send', 'user', ctx => auth.sendVerification(ctx.token.sub, pickLang(ctx.req)));
  on('POST', '/v1/auth/verify/confirm', 'none', ctx => auth.confirmVerification(ctx.body));
  on('POST', '/v1/auth/reset/send', 'none', ctx => auth.sendPasswordReset(ctx.body, ctx.ip, pickLang(ctx.req)));
  on('POST', '/v1/auth/reset/confirm', 'none', ctx => auth.confirmPasswordReset(ctx.body, ctx.ip));
  on('GET', '/v1/auth/me', 'user', ctx => auth.me(ctx.token.sub));

  // ---- passkeys (Face ID, fingerprint, screen lock) -------------------------
  // Adding one needs a verified email, so nobody can park a passkey on an
  // address they do not own; signing in with one needs nothing else.
  const PASSKEY_BODY = 64 * 1024;
  on('POST', '/v1/auth/passkeys/signin/options', 'none', ctx => passkeys.signInOptions(ctx.ip));
  on('POST', '/v1/auth/passkeys/signin', 'none', ctx => passkeys.signIn(ctx.body, ctx.ip, ua(ctx.req)), PASSKEY_BODY);
  on('POST', '/v1/auth/passkeys/register/options', 'verified', ctx => passkeys.registrationOptions(ctx.token.sub));
  on('POST', '/v1/auth/passkeys/register', 'verified', ctx => passkeys.register(ctx.token.sub, ctx.body, ua(ctx.req), pickLang(ctx.req)), PASSKEY_BODY);
  on('GET', '/v1/auth/passkeys', 'user', ctx => passkeys.list(ctx.token.sub));
  on('POST', '/v1/auth/passkeys/([0-9a-f-]{36})/remove', 'user', ctx => { need(isUuid(ctx.params[0]), 'Invalid passkey.'); return passkeys.remove(ctx.token.sub, ctx.params[0]); });

  // ---- public game policy (publicConfig/game) ------------------------------
  on('GET', '/v1/config', 'none', () => db.anon(c => c.query(
    'select daily, weekly, reward_percent, announcement, updated_at from cu.public_config where id = $1', ['game'])
    .then(r => configOut(r.rows[0]))));
  on('PUT', '/v1/config', 'verified', ctx => {
    const b = ctx.body;
    need(['relaxed', 'balanced', 'challenge'].includes(b.daily) && ['relaxed', 'balanced', 'challenge'].includes(b.weekly)
      && [75, 100, 125, 150].includes(b.rewardPercent) && typeof b.announcement === 'string' && b.announcement.length <= 240, 'Invalid settings.');
    return asPlayer(ctx, c => c.query(
      `insert into cu.public_config(id, daily, weekly, reward_percent, announcement) values ('game', $1, $2, $3, $4)
       on conflict (id) do update set daily = excluded.daily, weekly = excluded.weekly,
         reward_percent = excluded.reward_percent, announcement = excluded.announcement
       returning daily, weekly, reward_percent, announcement, updated_at`,
      [b.daily, b.weekly, b.rewardPercent, b.announcement]).then(r => configOut(r.rows[0])));
  });

  // ---- cloud save (players/{uid}) -----------------------------------------
  on('GET', '/v1/save', 'verified', ctx => asPlayer(ctx, c => c.query(
    'select items, revision, saved_at from cu.player_saves where uid = cu.uid()').then(r => {
    const row = r.rows[0];
    return row ? { exists: true, version: 1, items: row.items, revision: Number(row.revision), savedAt: new Date(row.saved_at).getTime() } : { exists: false };
  })));
  on('PUT', '/v1/save', 'verified', async ctx => {
    const { items, expectedRevision } = ctx.body;
    need(Array.isArray(items) && items.length <= 250, 'Invalid save.');
    need(expectedRevision === null || Number.isSafeInteger(expectedRevision), 'Invalid save revision.');
    const row = await asPlayer(ctx, c => expectedRevision === null
      ? c.query('insert into cu.player_saves(uid, items) values (cu.uid(), $1::jsonb) returning revision, saved_at', [JSON.stringify(items)]).then(r => r.rows[0])
      : c.query('update cu.player_saves set items = $1::jsonb where uid = cu.uid() and revision = $2 returning revision, saved_at', [JSON.stringify(items), expectedRevision]).then(r => r.rows[0]))
      .catch(e => { if (e.code === '23505') return null; throw e; });
    if (!row) throw new HttpError(409, 'cu/conflict', 'The cloud save changed on another device.');
    return { revision: Number(row.revision), savedAt: new Date(row.saved_at).getTime() };
  }, SAVE);
  // Only the changed keys, for saves sent while the page closes (browsers cap
  // those requests at 64 KB). Same compare-and-swap rule as PUT.
  on('POST', '/v1/save/patch', 'verified', async ctx => {
    const { set, remove, expectedRevision } = ctx.body;
    need(Array.isArray(set) && set.length <= 250 && set.every(x => x && typeof x.k === 'string' && typeof x.v === 'string')
      && Array.isArray(remove) && remove.length <= 250 && remove.every(k => typeof k === 'string')
      && Number.isSafeInteger(expectedRevision), 'Invalid save.');
    const row = await asPlayer(ctx, async c => {
      const cur = (await c.query('select items, revision from cu.player_saves where uid = cu.uid() for update')).rows[0];
      if (!cur || Number(cur.revision) !== expectedRevision) return null;
      const items = new Map(cur.items.map(x => [x.k, x.v]));
      for (const k of remove) items.delete(k);
      for (const x of set) items.set(x.k, x.v);
      const next = [...items].map(([k, v]) => ({ k, v })).sort((a, b) => a.k.localeCompare(b.k));
      return (await c.query('update cu.player_saves set items = $1::jsonb where uid = cu.uid() and revision = $2 returning revision, saved_at',
        [JSON.stringify(next), expectedRevision])).rows[0];
    });
    if (!row) throw new HttpError(409, 'cu/conflict', 'The cloud save changed on another device.');
    return { revision: Number(row.revision), savedAt: new Date(row.saved_at).getTime() };
  }, SAVE);

  // ---- anonymous statistics (statsDays, statsVisitors) ---------------------
  // Writes are anonymous and counted per IP in memory; reads are admin-only.
  // Moving to the new address: the old page uploads this device's storage once and
  // the new page takes it (db/migrations/009_handoff.sql). No sign-in needed.
  const handoffHits = new Map();
  setInterval(() => handoffHits.clear(), 10 * 60 * 1000).unref();
  const handoffLimit = ctx => {
    const n = (handoffHits.get(ctx.ip) || 0) + 1; handoffHits.set(ctx.ip, n);
    if (n > 60) throw new HttpError(429, 'resource-exhausted', 'Too many requests. Try again in a few minutes.');
  };
  on('POST', '/v1/handoff', 'none', async ctx => {
    handoffLimit(ctx);
    const { items } = ctx.body;
    need(Array.isArray(items) && items.length > 0 && items.length <= 500, 'Invalid progress.');
    const id = await db.anon(c => c.query('select cu.handoff_put($1::jsonb) as id', [JSON.stringify(items)])).then(r => r.rows[0].id);
    return { id };
  }, 2200 * 1024);
  on('POST', '/v1/handoff/take', 'none', async ctx => {
    handoffLimit(ctx);
    const { id } = ctx.body;
    need(typeof id === 'string' && /^[0-9a-f]{64}$/.test(id), 'Invalid link.');
    const items = await db.anon(c => c.query('select cu.handoff_take($1) as items', [id])).then(r => r.rows[0].items);
    if (!items) throw new HttpError(404, 'cu/expired', 'This move link was already used or has expired.');
    return { items };
  });
  const statsHits = new Map();
  setInterval(() => statsHits.clear(), 10 * 60 * 1000).unref();
  const DAY_ADD = { views: 'views', visits: 'visits', visitors: 'visitors', newVisitors: 'new_visitors', matches: 'matches', wins: 'wins' };
  on('POST', '/v1/stats', 'none', async ctx => {
    const n = (statsHits.get(ctx.ip) || 0) + 1; statsHits.set(ctx.ip, n);
    if (n > 600) throw new HttpError(429, 'resource-exhausted', 'Too many statistics requests.');
    const { kind, id, add = {}, bump = {}, set = {}, stamp = [] } = ctx.body;
    const obj = x => x && typeof x === 'object' && !Array.isArray(x);
    need((kind === 'statsDays' || kind === 'statsVisitors') && typeof id === 'string' && id.length <= 20
      && obj(add) && obj(bump) && obj(set) && Array.isArray(stamp) && stamp.length <= 2
      && Object.values(add).every(v => v === 0 || v === 1), 'Invalid statistics.');
    const addDb = {};
    for (const [k, v] of Object.entries(add)) {
      const col = kind === 'statsDays' ? DAY_ADD[k] : k;
      need(col, 'Invalid statistics.');
      if (v) addDb[col] = v;
    }
    await db.anon(c => c.query('select cu.stats_record($1, $2, $3::jsonb, $4::jsonb, $5::jsonb, $6::text[])',
      [kind, id, JSON.stringify(addDb), JSON.stringify(bump), JSON.stringify(set), stamp]));
    return { ok: true };
  });
  const adminOnly = async c => {
    if (!(await c.query('select cu.is_admin() as a')).rows[0].a) throw new HttpError(403, 'permission-denied', 'Administrator only.');
  };
  const visitorOut = r => ({ id: r.id, name: r.name, account: r.account, page: r.page, playing: r.playing, tz: r.tz, lang: r.lang,
    device: r.device, app: r.app, coins: Number(r.coins), views: Number(r.views), visits: Number(r.visits), days: Number(r.days),
    matches: Number(r.matches), seen: r.seen ? new Date(r.seen).getTime() : 0, first: r.first ? new Date(r.first).getTime() : 0 });
  on('GET', '/v1/stats/live', 'verified', ctx => asPlayer(ctx, async c => {
    await adminOnly(c);
    const since = Math.min(Math.max(Number(new URL(ctx.req.url, 'http://x').searchParams.get('ms')) || 180000, 10000), 86400000);
    const r = await c.query("select * from cu.stats_visitors where seen >= now() - make_interval(secs => $1::float8 / 1000) order by seen desc limit 300", [since]);
    return { rows: r.rows.map(visitorOut) };
  }));
  on('GET', '/v1/stats/recent', 'verified', ctx => asPlayer(ctx, async c => {
    await adminOnly(c);
    const r = await c.query('select * from cu.stats_visitors where seen is not null order by seen desc limit 100');
    return { rows: r.rows.map(visitorOut) };
  }));
  on('GET', '/v1/stats/totals', 'verified', ctx => asPlayer(ctx, async c => {
    await adminOnly(c);
    const m = Number(new URL(ctx.req.url, 'http://x').searchParams.get('midnight'));
    need(Number.isFinite(m) && m > 0, 'Invalid date.');
    return (await c.query('select cu.stats_totals($1) as t', [new Date(m).toISOString()])).rows[0].t;
  }));
  on('GET', '/v1/stats/days', 'verified', ctx => asPlayer(ctx, async c => {
    await adminOnly(c);
    const from = new URL(ctx.req.url, 'http://x').searchParams.get('from') || '';
    need(/^\d{4}-\d{2}-\d{2}$/.test(from), 'Invalid date.');
    const r = await c.query("select *, to_char(day, 'YYYY-MM-DD') as id from cu.stats_days where day >= $1::date order by day limit 400", [from]);
    return { rows: r.rows.map(d => ({ ...d.maps, id: d.id, views: Number(d.views), visits: Number(d.visits),
      visitors: Number(d.visitors), newVisitors: Number(d.new_visitors), matches: Number(d.matches), wins: Number(d.wins) })) };
  }));

  // ---- party coin gifts (partyGiftLinks, coinGifts) -------------------------
  on('POST', '/v1/gift-links', 'verified', async ctx => {
    const { room, seat, name } = ctx.body;
    need(typeof room === 'string' && /^\d{8}$/.test(room) && typeof seat === 'string' && seat.length >= 1 && seat.length <= 128, 'Invalid party.');
    const id = crypto.randomUUID();
    await asPlayer(ctx, c => c.query('insert into cu.party_gift_links(id, uid, room, seat, name) values ($1, cu.uid(), $2, $3, $4)',
      [id, room, seat, String(name ?? '').slice(0, 24)]));
    return { id };
  });
  on('GET', '/v1/gift-links/([0-9a-f-]{36})', 'verified', ctx => asPlayer(ctx, c => c.query(
    'select to_ref, room, seat, name from cu.gift_link_get($1::uuid)', [ctx.params[0]]).then(r => {
    const x = r.rows[0]; return { uid: x.to_ref, room: x.room, seat: x.seat, name: x.name };
  })));
  on('POST', '/v1/gifts', 'verified', ctx => {
    const b = ctx.body;
    need(Number.isSafeInteger(b.amount) && isUuid(b.link) && typeof b.id === 'string' && b.id.length <= 200 && typeof b.to === 'string' && b.to.length <= 64
      && typeof b.room === 'string' && typeof b.seat === 'string' && b.seat.length <= 128 && Number.isSafeInteger(b.expectedRevision), 'Invalid gift.');
    return asPlayer(ctx, c => c.query('select cu.gift_send($1, $2, $3, $4, $5::uuid, $6, $7, $8, $9) as r',
      [b.id, b.to, b.amount, b.mode, b.link, b.room, b.seat, String(b.name ?? 'Player').slice(0, 24), b.expectedRevision]).then(r => r.rows[0].r));
  });
  on('GET', '/v1/gifts/pending', 'verified', ctx => asPlayer(ctx, c => c.query(
    'select id from cu.coin_gifts where to_uid = cu.uid() and claimed_at is null order by created_at limit 10').then(r => ({ ids: r.rows.map(x => x.id) }))));
  on('POST', '/v1/gifts/([^/]{1,200})/claim', 'verified', ctx => {
    need(Number.isSafeInteger(ctx.body.expectedRevision), 'Invalid save revision.');
    return asPlayer(ctx, c => c.query('select cu.gift_claim($1, $2) as r', [decodeURIComponent(ctx.params[0]), ctx.body.expectedRevision])
      .then(r => r.rows[0].r || { claimed: false }));
  });
  on('GET', '/v1/gifts/([^/]{1,200})', 'verified', ctx => asPlayer(ctx, c => c.query(
    'select amount, mode, created_at, claimed_at from cu.coin_gifts where id = $1 and from_uid = cu.uid()', [decodeURIComponent(ctx.params[0])]).then(r => {
    const g = r.rows[0];
    return g ? { exists: true, amount: g.amount, mode: g.mode, createdAt: new Date(g.created_at).getTime(), claimed: !!g.claimed_at } : { exists: false };
  })));

  // ---- mystery boxes and card packs (src/boxes.js) --------------------------
  // The server rolls and writes the result into the save in one transaction; the device sends a random
  // request id and the save revision it last synced, so a retried request returns the same opening.
  const boxHits = new Map();
  setInterval(() => boxHits.clear(), 60 * 1000).unref();
  on('POST', '/v1/boxes/open', 'verified', ctx => {
    const n = (boxHits.get(ctx.token.sub) || 0) + 1; boxHits.set(ctx.token.sub, n);
    if (n > 40) throw new HttpError(429, 'resource-exhausted', 'Too many boxes at once. Wait a minute.');
    return asPlayer(ctx, c => openBox(c, ctx.body, { now }));
  });
  // Offline openings (7.5.1): sealed draws for the device to keep, and confirming an opening made offline.
  on('POST', '/v1/boxes/draws', 'verified', ctx => {
    const n = (boxHits.get(ctx.token.sub) || 0) + 1; boxHits.set(ctx.token.sub, n);
    if (n > 40) throw new HttpError(429, 'resource-exhausted', 'Too many requests. Wait a minute.');
    return asPlayer(ctx, c => issueDraws(c));
  });
  on('POST', '/v1/boxes/offline', 'verified', ctx => {
    const n = (boxHits.get(ctx.token.sub) || 0) + 1; boxHits.set(ctx.token.sub, n);
    if (n > 40) throw new HttpError(429, 'resource-exhausted', 'Too many boxes at once. Wait a minute.');
    return asPlayer(ctx, c => confirmOffline(c, ctx.body));
  });

  // ---- Arena (replaces the 'arena' callable Cloud Function) ----------------
  // 7.6: is this request from an administrator (cu.admins, checked by the database)? Kept for a minute per
  // account and email, so Arena requests don't each ask the database.
  const adminCache = new Map();
  const adminOf = async ctx => {
    const k = ctx.token.sub + '|' + (ctx.token.email || ''), hit = adminCache.get(k);
    if (hit && hit.until > Date.now()) return hit.admin;
    let admin = false;
    try { admin = !!(await asPlayer(ctx, c => c.query('select cu.is_admin() as a'))).rows[0].a; } catch (e) { admin = false; }
    if (adminCache.size > 5000) adminCache.clear();
    adminCache.set(k, { admin, until: Date.now() + 60000 });
    return admin;
  };
  on('POST', '/v1/arena', 'verified', async ctx => {
    const { op, data = {} } = ctx.body;
    if (typeof op !== 'string' || op.length > 32 || JSON.stringify(data).length > 4000) throw new HttpError(400, 'invalid-argument', 'Invalid request.');
    try {
      const out = await dispatch(arenaStore, ctx.token.sub, op, data, now(), { testing: !!cfg.arenaTesting, admin: await adminOf(ctx) });
      // Invite rewards: where the inviter opened their link, and a new player who joined with it.
      if (op === 'friendLink') await invites.owner(ctx.token.sub, ctx.ip, data.device).catch(e => console.error('Invite owner note failed', e.message));
      if (op === 'acceptFriendLink' && out && out.added) await invites.joined(ctx.token.sub, out.tag, ctx.ip, data.device).catch(e => console.error('Invite join failed', e.message));
      return out;
    }
    catch (e) {
      if (ARENA_ERRORS[e.code]) throw new HttpError(ARENA_ERRORS[e.code], e.code, e.message);
      console.error('Arena operation failed', op, e);
      throw new HttpError(500, 'internal', 'Arena could not save this action. Try again.');
    }
  });
  const ownDoc = (sql, params) => ctx => asPlayer(ctx, c => c.query(sql, params(ctx)).then(r => ({ exists: !!r.rows[0], data: r.rows[0]?.data ?? null })));
  on('GET', '/v1/arena/me', 'verified', ownDoc('select data from cu.online_players where uid = cu.uid()', () => []));
  on('GET', '/v1/arena/views/([0-9a-f-]{36})', 'verified', ownDoc('select data from cu.online_player_views where uid = cu.uid() and match_id = $1', ctx => [ctx.params[0]]));
  on('GET', '/v1/arena/scores/(\\d{4}-\\d{2})', 'verified', ownDoc('select data from cu.online_season_scores where uid = cu.uid() and season = $1', ctx => [ctx.params[0]]));
  on('GET', '/v1/arena/history', 'verified', ctx => asPlayer(ctx, c => c.query(
    'select data from cu.online_history where uid = cu.uid() order by at desc limit 30').then(r => ({ rows: r.rows.map(x => x.data) }))));

  // Current matches: tables waiting for a player and public tables in progress.
  // These read server-only tables as the Arena service, which hides account ids
  // and every private hand; friend matches are never listed or shown.
  const arenaRead = fn => async ctx => {
    try { return await fn(ctx); }
    catch (e) { if (ARENA_ERRORS[e.code]) throw new HttpError(ARENA_ERRORS[e.code], e.code, e.message); throw e; }
  };
  on('GET', '/v1/arena/live', 'verified', arenaRead(async ctx => ({ exists: true, data: await liveList(arenaStore, ctx.token.sub, now()) })));
  on('GET', '/v1/arena/watch/([0-9a-f-]{36})', 'verified', arenaRead(async ctx => {
    // 7.6: an administrator watching a table they don't play at sees every hand, and the players there are told
    // in the table chat (at most once every ten minutes per table).
    const admin = await adminOf(ctx);
    const data = await spectate(arenaStore, ctx.token.sub, ctx.params[0], now(), { admin, watched: admin ? watched(ctx) : null });
    return { exists: !!data, data };
  }));
  const watchNotices = new Map();
  const watched = ctx => async m => {
    const k = m.id + '|' + ctx.token.sub, last = watchNotices.get(k) || 0;
    if (Date.now() - last < 600000) return;
    watchNotices.set(k, Date.now());
    if (watchNotices.size > 2000) for (const [x, at] of watchNotices) if (Date.now() - at > 600000) watchNotices.delete(x);
    await arenaChat.notice(ctx.token.sub, m.id, 'An administrator is watching this table and can see every hand.').catch(e => console.error('Watch notice failed', e));
  };
  // Arena chat: the lobby ('lobby') and one room per table (the match id).
  const CHAT_ROOM = '(lobby|[0-9a-f-]{36})';
  on('GET', '/v1/arena/chat/' + CHAT_ROOM, 'verified', async ctx => ({ exists: true, data: await arenaChat.list(ctx.token.sub, ctx.params[0]) }));
  on('POST', '/v1/arena/chat/' + CHAT_ROOM, 'verified', async ctx => arenaChat.post(ctx.token.sub, ctx.params[0], ctx.body.text, { admin: await adminOf(ctx) }));
  // 7.6 moderation: an administrator removes a chat message (any room).
  on('POST', '/v1/arena/chat-remove/(\\d{1,15})', 'verified', ctx => asPlayer(ctx, adminOnly).then(() => arenaChat.remove(Number(ctx.params[0]))));
  // Quick reactions at a table (players only): shown as a bubble by the sender's seat.
  on('POST', '/v1/arena/emote/([0-9a-f-]{36})', 'verified', ctx => arenaChat.emote(ctx.token.sub, ctx.params[0], ctx.body.emote));
  // A player's public profile, by their public tag.
  on('GET', '/v1/arena/profile/([0-9a-f]{12})', 'verified', arenaRead(async ctx => {
    const data = await profile(arenaStore, ctx.token.sub, ctx.params[0], now());
    // 7.0: the player's club, shown with its emblem on the profile.
    if (clubStore) data.club = await clubs.badgeFor(clubStore, ctx.params[0]).catch(() => null);
    // 7.3: the player's championship trophies and record.
    if (champStore) data.champ = await champs.cabinet(champStore, ctx.params[0]).catch(() => null);
    return { exists: true, data };
  }));

  // Finding players by name, to message them or send a friend request.
  // Results carry the public tag and name only, never an account id or email.
  const searchHits = new Map();
  setInterval(() => searchHits.clear(), 60 * 1000).unref();
  on('GET', '/v1/arena/players', 'verified', arenaRead(async ctx => {
    const n = (searchHits.get(ctx.token.sub) || 0) + 1; searchHits.set(ctx.token.sub, n);
    if (n > 30) throw new HttpError(429, 'resource-exhausted', 'Too many searches. Wait a minute.');
    const q = String(new URL(ctx.req.url, 'http://x').searchParams.get('q') || '').slice(0, 40);
    return findPlayers(arenaStore, ctx.token.sub, q);
  }));
  // Private messages, addressed by the other player's public tag.
  const TAG = '([0-9a-f]{12})';
  on('GET', '/v1/dm', 'verified', async ctx => ({ exists: true, data: await directMessages.conversations(ctx.token.sub) }));
  on('GET', '/v1/dm/' + TAG, 'verified', async ctx => ({ exists: true, data: await directMessages.thread(ctx.token.sub, ctx.params[0]) }));
  on('POST', '/v1/dm/' + TAG, 'verified', ctx => directMessages.send(ctx.token.sub, ctx.params[0], ctx.body.text));

  // ---- player clubs (7.0) ------------------------------------------------------
  // One POST for every club action; reads are combined per screen. Club data
  // lives in server-only tables: a non-member never sees requests, invitations,
  // bans or chat, and nobody writes them except through clubs/service.cjs.
  const clubCall = fn => async ctx => {
    if (!clubStore) throw new HttpError(404, 'not-found', 'Not found.');
    try { return await fn(ctx); }
    catch (e) {
      if (ARENA_ERRORS[e.code]) throw new HttpError(ARENA_ERRORS[e.code], e.code, e.message);
      if (e instanceof HttpError || fromDatabase(e)) throw e;
      console.error('Club request failed', e);
      throw new HttpError(500, 'internal', 'The club server could not save this. Try again.');
    }
  };
  const query = ctx => new URL(ctx.req.url, 'http://x').searchParams;
  on('POST', '/v1/clubs', 'verified', clubCall(ctx => {
    const { op, data = {} } = ctx.body;
    if (typeof op !== 'string' || op.length > 32 || JSON.stringify(data).length > 12000) throw new HttpError(400, 'invalid-argument', 'Invalid request.');
    return clubs.dispatch(clubStore, ctx.token.sub, op, data, now());
  }));
  on('GET', '/v1/clubs/home', 'verified', clubCall(async ctx => ({ exists: true, data: await clubs.home(clubStore, ctx.token.sub, now()) })));
  on('GET', '/v1/clubs/view/([0-9a-f-]{36})', 'verified', clubCall(async ctx => ({ exists: true, data: await clubs.view(clubStore, ctx.token.sub, ctx.params[0], now()) })));
  on('GET', '/v1/clubs/list', 'verified', clubCall(async ctx => ({ exists: true, data: await clubs.list(clubStore, ctx.token.sub, query(ctx).get('q') || '', query(ctx).get('f') || '', now()) })));
  on('GET', '/v1/clubs/board', 'verified', clubCall(async ctx => ({ exists: true, data: await clubs.board(clubStore, ctx.token.sub, now()) })));
  on('GET', '/v1/clubs/chat', 'verified', clubCall(async ctx => ({ exists: true, data: await clubs.chatList(clubStore, ctx.token.sub, now()) })));
  on('GET', '/v1/clubs/players', 'verified', clubCall(async ctx => {
    const n = (searchHits.get(ctx.token.sub) || 0) + 1; searchHits.set(ctx.token.sub, n);
    if (n > 30) throw new HttpError(429, 'resource-exhausted', 'Too many searches. Wait a minute.');
    return { exists: true, data: await clubs.people(clubStore, ctx.token.sub, String(query(ctx).get('q') || '').slice(0, 40)) };
  }));
  // Reports: administrators only (cu.admins, checked by the database).
  on('GET', '/v1/clubs/reports', 'verified', clubCall(ctx => asPlayer(ctx, adminOnly)
    .then(() => clubs.adminReports(clubStore, query(ctx).get('status') || 'open'))));
  on('POST', '/v1/clubs/reports/(\\d{1,15})', 'verified', clubCall(ctx => asPlayer(ctx, adminOnly)
    .then(() => clubs.adminAction(clubStore, ctx.token.email || ctx.token.sub, Number(ctx.params[0]), ctx.body || {}, now()))));

  // ---- monthly championships (7.3) ----------------------------------------------
  // Reads are combined per screen (home, standings, bracket, history); writes go
  // through POST /v1/champ (enter, check in, report) and Arena's own queue/move
  // ops. Answers carry names and public tags only, never account ids.
  const champCall = fn => async ctx => {
    if (!champStore) throw new HttpError(404, 'not-found', 'Not found.');
    try { return await fn(ctx); }
    catch (e) {
      if (ARENA_ERRORS[e.code]) throw new HttpError(ARENA_ERRORS[e.code], e.code, e.message);
      if (e instanceof HttpError || fromDatabase(e)) throw e;
      console.error('Championship request failed', e);
      throw new HttpError(500, 'internal', 'The championship server could not save this. Try again.');
    }
  };
  const champHits = new Map();
  setInterval(() => champHits.clear(), 60 * 1000).unref();
  const champLimit = (ctx, max) => {
    const n = (champHits.get(ctx.token.sub) || 0) + 1; champHits.set(ctx.token.sub, n);
    if (n > max) throw new HttpError(429, 'resource-exhausted', 'Too many requests. Wait a minute.');
  };
  const champOpts = () => ({ testing: !!cfg.arenaTesting });
  const CHAMP_ID = '(\\d{4}-\\d{2}_[a-z0-9-]{1,24})';
  on('GET', '/v1/champ/home', 'verified', champCall(async ctx => ({ exists: true, data: await champs.home(champStore, ctx.token.sub, query(ctx).get('game') || '', now(), champOpts()) })));
  on('GET', '/v1/champ/standings/' + CHAMP_ID + '/(bronze|silver|gold|champion)', 'verified', champCall(async ctx => ({ exists: true, data: await champs.standings(champStore, ctx.token.sub, ctx.params[0], ctx.params[1], now(), champOpts()) })));
  on('GET', '/v1/champ/view/' + CHAMP_ID, 'verified', champCall(async ctx => ({ exists: true, data: await champs.view(champStore, ctx.token.sub, ctx.params[0], now(), champOpts()) })));
  on('GET', '/v1/champ/history', 'verified', champCall(async ctx => ({ exists: true, data: await champs.history(champStore, ctx.token.sub, query(ctx).get('game') || '', now()) })));
  // The player's own cabinet and entries, read through row-level security (owner rows only).
  on('GET', '/v1/champ/me', 'verified', champCall(ctx => asPlayer(ctx, async c => {
    const cp = (await c.query('select data from cu.champ_players where uid = cu.uid()')).rows[0]?.data || null;
    const entries = (await c.query('select champ_id, data from cu.champ_entries where uid = cu.uid() order by champ_id desc limit 36')).rows;
    return { exists: true, data: { ...champs.cabinetOut(cp), entries: entries.map(r => ({ champ: r.champ_id, division: r.data.division, points: r.data.points, counted: r.data.counted, wins: r.data.wins, draws: r.data.draws, losses: r.data.losses, qualified: !!r.data.qualified, place: r.data.place || null, dq: !!r.data.dq })) } };
  })));
  on('POST', '/v1/champ', 'verified', champCall(ctx => {
    champLimit(ctx, 30);
    const { op, data = {} } = ctx.body;
    if (typeof op !== 'string' || op.length > 32 || JSON.stringify(data).length > 2000) throw new HttpError(400, 'invalid-argument', 'Invalid request.');
    return champs.dispatch(champStore, ctx.token.sub, op, data, now(), champOpts());
  }));
  // Referee tools: administrators only (cu.admins, checked by the database).
  on('GET', '/v1/champ/admin', 'verified', champCall(ctx => asPlayer(ctx, adminOnly)
    .then(() => champs.adminView(champStore, query(ctx).get('month') || new Date(now()).toISOString().slice(0, 7), now()))
    .then(data => ({ exists: true, data }))));
  on('POST', '/v1/champ/admin', 'verified', champCall(ctx => asPlayer(ctx, adminOnly).then(() => {
    const { op, data = {} } = ctx.body;
    if (typeof op !== 'string' || op.length > 32 || JSON.stringify(data).length > 2000) throw new HttpError(400, 'invalid-argument', 'Invalid request.');
    return champs.admin(champStore, ctx.token.email || ctx.token.sub, op, data, now(), champOpts());
  })));
  // ---- 7.3 social: friends, presence, challenges, rematch, replays (src/social-api.js) ----
  require('./social-api').mountSocial({ on, db, arenaStore, clubStore, presence, push, cfg, now, invites, directMessages });

  // ---- support center (7.4) ------------------------------------------------------
  // Feedback and bug reports (src/support.js). Guests can use it too: their
  // reports belong to a random key kept on their device (body.device), sent in
  // the body so it never appears in a URL. Signed-in players' reports belong to
  // their account. Administrators answer them in admin.html.
  const supportCall = fn => ctx => { if (!support) throw new HttpError(404, 'not-found', 'Not found.'); return fn(ctx, ctx.token ? ctx.token.sub : null); };
  on('POST', '/v1/support/reports', 'optional', supportCall((ctx, uid) => support.create({ uid, ip: ctx.ip, body: ctx.body })));
  on('POST', '/v1/support/mine', 'optional', supportCall((ctx, uid) => support.list({ uid, body: ctx.body })));
  on('POST', '/v1/support/unread', 'optional', supportCall((ctx, uid) => support.unread({ uid, body: ctx.body })));
  on('POST', '/v1/support/reports/(\\d{1,15})/(reply|close|seen)', 'optional', supportCall((ctx, uid) =>
    support[ctx.params[1]]({ uid, ip: ctx.ip, id: Number(ctx.params[0]), body: ctx.body })));
  on('GET', '/v1/support/admin', 'verified', supportCall(ctx => asPlayer(ctx, adminOnly)
    .then(() => support.adminList(['waiting', 'answered', 'closed'].includes(query(ctx).get('view')) ? query(ctx).get('view') : 'waiting'))));
  on('POST', '/v1/support/admin/(\\d{1,15})', 'verified', supportCall(ctx => asPlayer(ctx, adminOnly)
    .then(() => support.adminAction(ctx.token.email || ctx.token.sub, Number(ctx.params[0]), ctx.body))));

  // ---- realtime --------------------------------------------------------------
  // ?topics=arena,match:<id>,club:<id>,champ:<YYYY-MM> adds public Arena notices (and the
  // player's own club, members only) to the player's own.
  const TOPIC = /^(arena|(match|club):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|champ:\d{4}-\d{2})$/;
  on('GET', '/v1/events', 'verified', async ctx => {
    let topics = String(new URL(ctx.req.url, 'http://x').searchParams.get('topics') || '').split(',').filter(t => TOPIC.test(t)).slice(0, 4);
    if (topics.some(t => t.startsWith('club:'))) {
      const mine = clubStore ? (await clubStore.read(clubs.path.mem(ctx.token.sub)).catch(() => null))?.club : null;
      topics = topics.filter(t => !t.startsWith('club:') || t === 'club:' + mine);
    }
    // ?p= names the page the stream belongs to (7.3 presence activity; src/presence.js keeps an allow-list).
    const page = String(new URL(ctx.req.url, 'http://x').searchParams.get('p') || '').slice(0, 40);
    events.open(ctx.token.sub, ctx.req, ctx.res, { expiresAt: ctx.token.exp * 1000, origin: ctx.origin, topics, page });
    return undefined;
  });

  on('GET', '/v1/health', 'none', () => db.anon(c => c.query('select 1')).then(() => ({ ok: true })));

  // ---- dispatcher ------------------------------------------------------------
  // Behind Railway's edge every request arrives from the proxy, so with
  // TRUST_PROXY=1 the player's address comes from the edge's headers. Checked
  // on Railway (Dec 2026): the edge throws away X-Forwarded-For and X-Real-IP
  // sent by the browser, sets X-Real-IP to the player's address and
  // X-Forwarded-For to "player, internal hop". So X-Real-IP, else the FIRST
  // X-Forwarded-For entry; the last one is shared by every player.
  function clientIp(req) {
    if (cfg.trustProxy) {
      const real = String(req.headers['x-real-ip'] || '').trim();
      if (real) return real.slice(0, 64);
      const first = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
      if (first) return first.slice(0, 64);
    }
    return String(req.socket.remoteAddress || 'unknown').slice(0, 64);
  }

  function readBody(req, limit) {
    return new Promise((resolve, reject) => {
      let size = 0; const chunks = [];
      req.on('data', ch => { size += ch.length; if (size > limit) { reject(new HttpError(413, 'cu/too-large', 'Request is too large.')); req.destroy(); } else chunks.push(ch); });
      req.on('end', () => {
        if (!size) return resolve({});
        try { const v = JSON.parse(Buffer.concat(chunks).toString('utf8')); resolve(v && typeof v === 'object' && !Array.isArray(v) ? v : {}); }
        catch { reject(new HttpError(400, 'invalid-argument', 'Invalid JSON.')); }
      });
      req.on('error', reject);
    });
  }

  function send(res, status, body, origin) {
    // x-server-time lets players whose device clock is wrong still see the right turn timer.
    const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-server-time': String(now()) };
    if (origin) Object.assign(headers, { 'access-control-allow-origin': origin, 'access-control-expose-headers': 'x-server-time', vary: 'Origin' });
    res.writeHead(status, headers);
    res.end(body === undefined ? '' : JSON.stringify(body));
  }

  return async function handle(req, res) {
    // The API is never meant for search engines.
    res.setHeader('x-robots-tag', 'noindex, nofollow');
    if (req.method === 'GET' && req.url === '/robots.txt') {
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
      return res.end('User-agent: *\nAllow: /\n'); // crawlers must reach the noindex header
    }
    // Browsers and uptime checks that open the API's own address get a short answer instead of a 404.
    if ((req.method === 'GET' || req.method === 'HEAD') && (req.url === '/' || req.url === '/favicon.ico')) {
      if (req.url === '/favicon.ico') { res.writeHead(204, { 'cache-control': 'public, max-age=86400' }); return res.end(); }
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      return res.end(req.method === 'HEAD' ? undefined : '{"service":"Card Universe API","ok":true}');
    }
    const reqOrigin = req.headers.origin;
    const origin = reqOrigin && cfg.allowedOrigins.includes(reqOrigin) ? reqOrigin : null;
    if (reqOrigin && !origin) return send(res, 403, { code: 'permission-denied', message: 'Origin not allowed.' });
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'access-control-allow-origin': origin || '', 'access-control-allow-methods': 'GET, POST, PUT', 'access-control-allow-headers': 'authorization, content-type, x-cu-lang', 'access-control-max-age': '600', vary: 'Origin' });
      return res.end();
    }
    const url = new URL(req.url, 'http://local');
    const r = routes.find(x => x.method === req.method && x.re.test(url.pathname));
    if (!r) return send(res, 404, { code: 'not-found', message: 'Not found.' }, origin);
    try {
      const ctx = { req, res, origin, ip: clientIp(req), params: r.re.exec(url.pathname).slice(1), body: {} };
      if (r.access === 'optional') {
        const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
        ctx.token = (m && verifyAccessToken(m[1], { secret: cfg.auth.jwtSecret, issuer: cfg.auth.issuer, audience: cfg.auth.audience, now: now() })) || null;
      } else if (r.access !== 'none') {
        const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
        ctx.token = m && verifyAccessToken(m[1], { secret: cfg.auth.jwtSecret, issuer: cfg.auth.issuer, audience: cfg.auth.audience, now: now() });
        if (!ctx.token) throw new HttpError(401, 'unauthenticated', 'Sign in first.');
        if (r.access === 'verified' && ctx.token.email_verified !== true) throw new HttpError(403, 'auth/unverified', 'Verify your email first.');
      }
      if (req.method !== 'GET') {
        if (!/^application\/json\b/.test(req.headers['content-type'] || '')) throw new HttpError(415, 'invalid-argument', 'Send JSON.');
        ctx.body = await readBody(req, r.limit);
      }
      const out = await r.handler(ctx);
      if (out !== undefined) send(res, 200, out, origin);
    } catch (e) {
      const h = e instanceof HttpError ? e : fromDatabase(e) || mapPg(e);
      if (!h) { console.error(e); return send(res, 500, { code: 'internal', message: 'Something went wrong. Try again.' }, origin); }
      send(res, h.status, { code: h.code, message: h.message, ...(h.extra || {}) }, origin);
    }
  };
}

function mapPg(e) {
  if (!e || typeof e.code !== 'string') return null;
  if (e.code === '23514' || e.code === '22P02' || e.code === '22023' || e.code === '23502') return new HttpError(400, 'invalid-argument', 'Invalid request.');
  return null;
}

module.exports = { createApp };

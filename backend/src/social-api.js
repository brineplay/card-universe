'use strict';
// Card Universe 7.3 — the social endpoints (friends screen, challenges,
// rematch, replays, recent opponents, club week widget). Mounted by app.js.
//
//   GET  /v1/social/friends        friends with presence, requests, challenges, feed
//   GET  /v1/social/inbox          challenges waiting for this player (for the toast)
//   GET  /v1/social/recent         recent Arena opponents
//   GET  /v1/social/replays        this player's replays (newest 20)
//   GET  /v1/social/replays/<id>   one replay, whole (participants only)
//   GET  /v1/social/club           "your club this week"
//   GET  /v1/social/lounge         7.10: my lounge code and the hearts visitors left
//   GET  /v1/social/lounge/<tag>   7.10: a friend's lounge code (mutual friends only)
//   POST /v1/social {op, data}     settings, pin, request, cancel, answer, remove,
//                                  block, unblock, challenge, respond, withdraw,
//                                  rematch, share, report, feed, lounge, loungeHeart
//   GET  /v1/replay/<token>        a shared replay, from the sharer's seat only (no sign-in)
//
// Account ids never leave the server: players are addressed by public tag.
const S = require('../arena/social.cjs');
const P = require('../arena/predict.cjs');
const zlib = require('node:zlib');
const A = require('../arena/service.cjs');
const E = require('../arena/party-engine.js');
const clubs = require('../clubs/service.cjs');
const { HttpError } = require('./errors');
const { createSocialStore } = require('./social-store');

const ERRORS = { 'invalid-argument': 400, 'failed-precondition': 400, 'permission-denied': 403, unauthenticated: 401, 'resource-exhausted': 429 };
const H = A._social;
const DAY = 86400000;
const REASONS = ['offensive', 'spam', 'cheating', 'harassment', 'other'];

// Challenge notifications in the ten app languages ({0} = the friend's name).
const PUSH = {
  en: [['{0} challenges you', 'Open Card Universe to accept. The challenge expires in 5 minutes.'], ['{0} invites you to a party room', 'Open Card Universe to join. The invitation expires in 5 minutes.']],
  ru: [['{0} вызывает вас на матч', 'Откройте Card Universe, чтобы принять. Вызов действует 5 минут.'], ['{0} зовёт вас в комнату', 'Откройте Card Universe, чтобы войти. Приглашение действует 5 минут.']],
  uk: [['{0} викликає вас на матч', 'Відкрийте Card Universe, щоб прийняти. Виклик діє 5 хвилин.'], ['{0} кличе вас до кімнати', 'Відкрийте Card Universe, щоб увійти. Запрошення діє 5 хвилин.']],
  es: [['{0} te desafía', 'Abre Card Universe para aceptar. El desafío caduca en 5 minutos.'], ['{0} te invita a una sala', 'Abre Card Universe para entrar. La invitación caduca en 5 minutos.']],
  pt: [['{0} desafia-o para um jogo', 'Abra o Card Universe para aceitar. O desafio expira em 5 minutos.'], ['{0} convida-o para uma sala', 'Abra o Card Universe para entrar. O convite expira em 5 minutos.']],
  fr: [['{0} vous défie', 'Ouvrez Card Universe pour accepter. Le défi expire dans 5 minutes.'], ['{0} vous invite dans un salon', 'Ouvrez Card Universe pour rejoindre. L’invitation expire dans 5 minutes.']],
  de: [['{0} fordert dich heraus', 'Öffne Card Universe, um anzunehmen. Die Herausforderung läuft in 5 Minuten ab.'], ['{0} lädt dich in einen Raum ein', 'Öffne Card Universe, um beizutreten. Die Einladung läuft in 5 Minuten ab.']],
  it: [['{0} ti sfida', 'Apri Card Universe per accettare. La sfida scade tra 5 minuti.'], ['{0} ti invita in una stanza', 'Apri Card Universe per entrare. L’invito scade tra 5 minuti.']],
  pl: [['{0} wyzywa cię na mecz', 'Otwórz Card Universe, aby przyjąć. Wyzwanie wygasa za 5 minut.'], ['{0} zaprasza cię do pokoju', 'Otwórz Card Universe, aby dołączyć. Zaproszenie wygasa za 5 minut.']],
  cs: [['{0} tě vyzývá', 'Otevři Card Universe a přijmi výzvu. Platí 5 minut.'], ['{0} tě zve do místnosti', 'Otevři Card Universe a připoj se. Pozvánka platí 5 minut.']],
};

// Replays of games played on a device (bots, party rooms, nearby, one device), shared as a short link or sent
// to a friend: the app's own record, checked for shape and size here and rebuilt move by move by the viewer.
const LOCAL_MODES = ['solo', 'party', 'nearby', 'local'], LOCAL_KINDS = ['comeback', 'best', 'game'];
function cleanLocalReplay(r) {
  const bad = (m) => { throw new HttpError(400, 'invalid-argument', m || 'This replay can’t be shared.'); };
  if (!r || typeof r !== 'object' || Array.isArray(r) || r.v !== 1) bad();
  if (JSON.stringify(r).length > 60000) bad('This replay is too long to share.');
  const n = r.n;
  if (typeof r.game !== 'string' || !/^[a-z0-9-]{2,32}$/.test(r.game) || !Number.isInteger(n) || n < 2 || n > 8) bad();
  if (!Number.isInteger(r.seed) || r.seed < 0 || r.seed > 4294967295) bad();
  if (!Array.isArray(r.moves) || !r.moves.length || r.moves.length > 1500) bad();
  for (const m of r.moves) {
    if (!Array.isArray(m) || m.length < 2 || m.length > 3 || !Number.isInteger(m[0]) || m[0] < 0 || m[0] >= n || !m[1] || typeof m[1] !== 'object' || Array.isArray(m[1])) bad();
    if (m.length === 3 && (!Number.isInteger(m[2]) || m[2] < 0 || m[2] > 4294967295)) bad();
  }
  if (r.rules !== undefined && (r.rules === null || typeof r.rules !== 'object' || Array.isArray(r.rules) || JSON.stringify(r.rules).length > 4000)) bad();
  const names = Array.isArray(r.names) && r.names.length === n ? r.names.map((x, i) => String(x ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24) || 'Player ' + (i + 1)) : bad();
  const bots = Array.isArray(r.bots) && r.bots.length === n ? r.bots.map((x) => x === true) : Array(n).fill(false);
  const end = r.end && typeof r.end === 'object' ? r.end : {};
  const winners = Array.isArray(end.winners) ? end.winners.filter((x) => Number.isInteger(x) && x >= 0 && x < n).slice(0, n) : [];
  if (!Number.isInteger(r.seat) || r.seat < 0 || r.seat >= n) bad();
  return {
    v: 1, game: r.game, n, seed: r.seed, ...(r.rules ? { rules: r.rules } : {}), moves: r.moves, names, bots, seat: r.seat,
    end: { winners, reason: String(end.reason || '').slice(0, 80) },
    mode: LOCAL_MODES.includes(r.mode) ? r.mode : 'solo', kind: LOCAL_KINDS.includes(r.kind) ? r.kind : 'game',
    start: Number.isInteger(r.start) && r.start >= 0 && r.start <= r.moves.length ? r.start : 0,
    at: Number.isSafeInteger(r.at) && r.at > 0 ? r.at : Date.now(), dur: Number.isInteger(r.dur) && r.dur >= 0 && r.dur < 86400 ? r.dur : 0,
    hash: typeof r.hash === 'string' && /^[0-9a-f]{24}$/.test(r.hash) ? r.hash : null,
  };
}

function mountSocial({ on, db, arenaStore, clubStore, presence, push, cfg, now, invites, directMessages }) {
  const store = createSocialStore(db);
  const hits = new Map();
  setInterval(() => {
    const t = now();
    for (const [k, a] of hits) if (!a.some((x) => t - x < 3600000)) hits.delete(k);
  }, 600000).unref();
  // In-memory sliding window: at most n requests per window for this key.
  // With count = false it only checks; the caller counts the request once it succeeded.
  function limit(key, n, ms, msg = 'Please wait a moment.', count = true) {
    const t = now(),
      a = (hits.get(key) || []).filter((x) => t - x < ms);
    if (a.length >= n) throw new HttpError(429, 'resource-exhausted', msg);
    if (count) a.push(t);
    hits.set(key, a);
  }
  const call = (fn) => async (ctx) => {
    try {
      return await fn(ctx);
    } catch (e) {
      if (ERRORS[e.code] && !(e instanceof HttpError)) throw new HttpError(ERRORS[e.code], e.code, e.message);
      throw e;
    }
  };
  const inArena = (u, fn) => arenaStore.transaction(async (tx) => fn(tx, await H.ensure(tx, u)));
  const favorite = (doc) => Object.entries(doc?.games || {}).filter(([, x]) => x && x.p > 0).sort((a, b) => b[1].p - a[1].p || b[1].w - a[1].w)[0]?.[0] || null;
  const tagOk = (t) => typeof t === 'string' && S.TAG_RE.test(t);
  const arenaGames = () => A.GAMES.filter((g) => E.compatible(g, 2));

  // ---- the friends screen ------------------------------------------------------------
  on('GET', '/v1/social/friends', 'verified', call(async (ctx) => {
    const u = ctx.token.sub,
      t = now();
    const [me, prof] = await Promise.all([arenaStore.read(A.path.p(u)), store.profile(u)]);
    const settings = S.settingsOf(prof.settings),
      pins = Array.isArray(prof.pins) ? prof.pins : [];
    const base = { me: { tag: A.tagFor(u), settings, pins }, games: arenaGames(), challengeTtl: S.CHALLENGE_TTL, now: t };
    if (!me) return { ...base, missing: true, friends: [], requests: [], sent: [], challenges: [], outgoing: [], blocked: [], feed: [] };
    const sent = (Array.isArray(prof.sent) ? prof.sent : []).filter((x) => x && typeof x.uid === 'string');
    const uids = [...new Set([...me.friends.map((x) => x.uid), ...me.requests.map((x) => x.uid), ...sent.map((x) => x.uid)])].slice(0, 120);
    const { docs, profiles, clubs: clubOf } = await store.people(uids);
    const friendUids = me.friends.map((x) => x.uid).filter((f) => S.mutual(u, me, f, docs.get(f), H.blockedBy));
    const active = friendUids.map((f) => docs.get(f)?.active).filter(Boolean);
    const feedUids = friendUids.filter((f) => S.settingsOf(profiles.get(f)?.data?.settings).activity !== 'nobody');
    const [matches, wins] = await Promise.all([store.matches(active), store.wins(feedUids, t - 7 * DAY)]);
    const friends = friendUids.map((f) => {
      const doc = docs.get(f),
        pr = profiles.get(f),
        fs = S.settingsOf(pr?.data?.settings),
        raw = presence ? presence.get(f) : { on: false, a: null, seen: null },
        tag = A.tagFor(f);
      const pres = S.presenceOf(raw, fs, doc.active ? matches.get(doc.active) : null);
      const club = clubOf.get(f);
      return {
        tag, name: A.nameOf(f, doc), ...pres,
        lastSeen: pres.status === 'offline' ? (!fs.offline && raw.seen) || pr?.lastSeen || null : null,
        favorite: favorite(doc), club: club ? { id: club.id, name: club.name, emblem: club.emblem, colors: club.colors, level: club.level } : null,
        pinned: pins.includes(tag), played: doc.lifetime?.played || 0,
        ...(doc.look ? { look: doc.look } : {}), // 7.4: equipped title and banner (validated when saved)
      };
    });
    const nameOf = (x) => A.nameOf(x, docs.get(x));
    const feed = [];
    const byUid = new Map(friendUids.map((f) => [f, { tag: A.tagFor(f), name: nameOf(f) }]));
    for (const w of wins) if (byUid.has(w.uid)) feed.push({ ...byUid.get(w.uid), k: 'arena', g: w.data.game, at: w.data.at });
    for (const f of feedUids) {
      const club = clubOf.get(f);
      if (club && club.joined > t - 7 * DAY) feed.push({ ...byUid.get(f), k: 'club', club: { id: club.id, name: club.name, emblem: club.emblem, colors: club.colors }, at: club.joined });
      for (const x of profiles.get(f)?.data?.feed || []) if (x && x.at > t - 7 * DAY) feed.push({ ...byUid.get(f), k: x.k, g: x.g || null, x: x.x || null, at: x.at });
    }
    feed.sort((a, b) => b.at - a.at);
    const outgoing = [];
    for (const f of friendUids) {
      const doc = docs.get(f);
      for (const x of doc.invites || []) if (x.uid === u && !x.room && x.expires > t) outgoing.push({ tag: A.tagFor(f), kind: 'arena', game: x.game, expires: x.expires });
      for (const x of doc.party || []) if (x.uid === u && x.expires > t) outgoing.push({ tag: A.tagFor(f), kind: 'party', game: x.game, expires: x.expires });
    }
    return {
      ...base,
      me: { ...base.me, name: A.nameOf(u, me), code: me.code, dm: me.dm || 'everyone', busy: !!(me.active || me.queue || me.room || me.weekend || me.tournament) },
      friends,
      requests: me.requests.filter((x) => !H.blockedBy(me, x.uid)).map((x) => ({ tag: x.tag || A.tagFor(x.uid), name: docs.get(x.uid) ? nameOf(x.uid) : x.alias, at: x.at || null })),
      sent: sent.filter((x) => (docs.get(x.uid)?.requests || []).some((r) => r.uid === u) && !me.friends.some((f) => f.uid === x.uid)).map((x) => ({ tag: x.tag, name: nameOf(x.uid), at: x.at })),
      challenges: S.inbox(me, t, A.tagFor),
      outgoing,
      blocked: (me.blocked || []).map((x) => ({ tag: x.tag, name: x.alias })),
      feed: feed.slice(0, 25),
    };
  }));
  on('GET', '/v1/social/inbox', 'verified', call(async (ctx) => {
    const u = ctx.token.sub, t = now();
    const me = await arenaStore.read(A.path.p(u));
    // A match that just started (a challenge, rematch or private table was accepted): "Your match is ready".
    let ready = null;
    if (me?.active) {
      const m = await arenaStore.read(A.path.m(me.active));
      if (m && !m.finished && !m.lastAction && m.updated > t - 120000)
        ready = { id: m.id, game: m.game, mode: m.mode, vs: m.players.map((x, i) => (x === u ? null : (m.names || [])[i] || 'Player')).filter(Boolean) };
    }
    return { rows: S.inbox(me, t, A.tagFor), ready, now: t };
  }));

  // ---- recent opponents ------------------------------------------------------------------
  on('GET', '/v1/social/recent', 'verified', call(async (ctx) => {
    const u = ctx.token.sub,
      t = now(),
      myTag = A.tagFor(u);
    const [me, rows, prof] = await Promise.all([arenaStore.read(A.path.p(u)), store.recent(u), store.profile(u)]);
    const out = [],
      seen = new Set();
    const pending = new Set((prof.sent || []).map((x) => x.tag));
    for (const r of rows) {
      const h = r.data,
        players = Array.isArray(r.players) ? r.players : null;
      let opp = [];
      if (players) opp = players.map((x, i) => ({ tag: A.tagFor(x), name: (r.names || [])[i] || A.aliasFor(x) })).filter((x) => x.tag !== myTag);
      else if (Array.isArray(h.vs)) opp = h.vs.map((tag, i) => ({ tag, name: h.vs.length === 1 ? h.opponent : String(h.opponent || '').split(', ')[i] || 'Player' }));
      const rv = r.rematch || {};
      const canRematch = S.REMATCH_MODES.includes(h.mode) && !h.stage && r.finished && Number(r.updated) + S.REMATCH_WINDOW > t && !rv.next && !rv.declined;
      for (const o of opp) {
        if (!tagOk(o.tag) || seen.has(o.tag)) continue;
        seen.add(o.tag);
        out.push({
          tag: o.tag, name: o.name, game: h.game, mode: h.mode, outcome: h.outcome, at: h.at, match: h.id,
          replay: !!r.replay, rematch: canRematch ? { until: Number(r.updated) + S.REMATCH_WINDOW, mine: (rv.want || []).includes((players || []).indexOf(u)) } : null,
          friend: !!me?.friends.some((x) => (x.tag || A.tagFor(x.uid)) === o.tag),
          requested: pending.has(o.tag), blocked: !!me?.blocked?.some((x) => x.tag === o.tag),
        });
        if (out.length >= 15) break;
      }
      if (out.length >= 15) break;
    }
    return { rows: out, now: t };
  }));

  // ---- replays -----------------------------------------------------------------------------
  on('GET', '/v1/social/replays', 'verified', call(async (ctx) => ({ rows: (await store.replays(ctx.token.sub)).map(S.replayMeta), cap: S.REPLAY_CAP })));
  on('GET', '/v1/social/replays/([0-9a-f-]{36})', 'verified', call(async (ctx) => {
    const doc = await store.replay(ctx.token.sub, ctx.params[0]);
    if (!doc) throw new HttpError(404, 'not-found', 'This replay is not available.');
    return S.replayFull(doc);
  }));
  const shareHits = new Map();
  setInterval(() => shareHits.clear(), 600000).unref();
  on('GET', '/v1/replay/([A-Za-z0-9]{12})', 'none', call(async (ctx) => {
    const n = (shareHits.get(ctx.ip) || 0) + 1;
    shareHits.set(ctx.ip, n);
    if (n > 120) throw new HttpError(429, 'resource-exhausted', 'Too many requests. Try again in a few minutes.');
    const share = await arenaStore.read(S.path.share(ctx.params[0]));
    // A replay of a game played on a device: the record as shared (the viewer rebuilds it).
    if (share && share.kind === 'local') {
      if (share.revoked) throw new HttpError(404, 'not-found', 'This replay link is no longer available.');
      let rec = null;
      try { rec = JSON.parse(zlib.inflateRawSync(Buffer.from(share.z, 'base64'), { maxOutputLength: 1 << 20 }).toString('utf8')); } catch (_) {}
      if (!rec) throw new HttpError(404, 'not-found', 'This replay link is no longer available.');
      return { shared: true, local: true, rec };
    }
    const doc = share && !share.revoked ? await arenaStore.read(S.path.replay(share.uid, share.id)) : null;
    if (!doc || doc.share !== ctx.params[0]) throw new HttpError(404, 'not-found', 'This replay link is no longer available.');
    const full = S.replayFull(doc),
      f = S.frames(E, full, doc.seat);
    // The sharer's own seat only: other hands stay hidden and other players stay anonymous.
    return {
      shared: true, id: null, game: doc.game, mode: doc.mode, at: doc.at, n: doc.n, seat: doc.seat,
      names: doc.names.map((x, i) => (i === doc.seat ? x : 'Opponent')), winners: doc.winners, reason: doc.reason,
      frames: f.frames, ok: f.ok,
    };
  }));

  // ---- club week widget --------------------------------------------------------------------
  on('GET', '/v1/social/club', 'verified', call(async (ctx) => {
    if (!clubStore) return { club: null };
    const u = ctx.token.sub,
      t = now();
    const b = await clubs.board(clubStore, u, t);
    const out = { week: b.week, weekEnds: b.weekEnds, top: b.weekly.slice(0, 3), last: b.last, club: null };
    if (!b.mine) return out;
    const c = await clubStore.read(clubs.path.club(b.mine));
    const meIn = c && (c.status || 'active') === 'active' && c.members.find((x) => x.uid === u);
    if (!meIn) return out;
    const i = b.weekly.findIndex((x) => x.id === c.id),
      weekXp = c.week?.id === b.week ? c.week.xp : 0,
      above = i > 0 ? b.weekly[i - 1] : null,
      below = i >= 0 ? b.weekly[i + 1] || null : null;
    return {
      ...out,
      club: { id: c.id, name: c.name, emblem: c.emblem, colors: c.colors, level: c.level || 1, count: c.members.length },
      place: i >= 0 ? i + 1 : null, weekXp, myXp: meIn.wk?.id === b.week ? meIn.wk.xp : 0,
      above: above ? { name: above.name, weekXp: above.weekXp, gap: Math.max(0, above.weekXp - weekXp) } : null,
      below: below ? { name: below.name, weekXp: below.weekXp, lead: Math.max(0, weekXp - below.weekXp) } : null,
    };
  }));

  // ---- predict and win ------------------------------------------------------------------------
  on('GET', '/v1/social/predict', 'verified', call(async (ctx) => P.mine(await arenaStore.read(P.path.player(ctx.token.sub)), now())));

  // ---- invite rewards -------------------------------------------------------------------------
  on('GET', '/v1/social/invite', 'verified', call(async (ctx) => {
    limit('inv:' + ctx.token.sub, 30, 60000);
    return invites.status(ctx.token.sub, A.tagFor);
  }));

  // ---- 7.10 lounges: each player's latest lounge code (made on the device, lounge-core.js) and visitors' hearts ----
  // A mutual friend by tag, or an error: lounges are shown to friends only.
  async function friendByTag(u, tag) {
    if (!tagOk(tag)) throw new HttpError(400, 'invalid-argument', 'Player not found.');
    const me = await arenaStore.read(A.path.p(u));
    const x = me?.friends.find((f) => (f.tag || A.tagFor(f.uid)) === tag);
    const other = x ? await arenaStore.read(A.path.p(x.uid)) : null;
    if (!x || !S.mutual(u, me, x.uid, other, H.blockedBy)) throw new HttpError(403, 'permission-denied', 'You can visit the lounges of your friends.');
    return { me, uid: x.uid, other };
  }
  const LOUNGE_RE = /^CUL1\.[A-Za-z0-9_-]{8,1800}$/;
  on('GET', '/v1/social/lounge', 'verified', call(async (ctx) => {
    const prof = await store.profile(ctx.token.sub), h = prof.lounge && Array.isArray(prof.lounge.hearts) ? prof.lounge.hearts : [];
    return { code: prof.lounge?.code || null, total: Number(prof.lounge?.n) || 0, hearts: h.slice(0, 20).map((x) => ({ name: x.name, at: x.at })) };
  }));
  on('GET', '/v1/social/lounge/([0-9a-f]{12})', 'verified', call(async (ctx) => {
    const { uid, other } = await friendByTag(ctx.token.sub, ctx.params[0]);
    const prof = await store.profile(uid);
    if (!prof.lounge?.code) throw new HttpError(404, 'not-found', 'Your friend has not shared a lounge yet.');
    return { name: A.nameOf(uid, other), code: prof.lounge.code, at: prof.lounge.at || null, hearts: Number(prof.lounge.n) || 0 };
  }));

  // ---- actions --------------------------------------------------------------------------------
  const OPS = {
    predict: (u, d) => arenaStore.transaction(async (tx) => {
      const me = await tx.get(A.path.p(u));
      return P.predict(tx, u, d, now(), { admin: !!me?.admin });
    }),
    invitePlayed: (u, d) => { limit('invp:' + u, 30, 3600000); return invites.played(u, d); },
    async replayUpload(u, d) {
      limit('rpu:' + u, 30, 86400000, 'You shared many replays today. Try again tomorrow.');
      const rec = cleanLocalReplay(d.rec);
      const z = zlib.deflateRawSync(Buffer.from(JSON.stringify(rec))).toString('base64');
      if (z.length > 50000) throw new HttpError(400, 'invalid-argument', 'This replay is too long to share.');
      let id = null;
      await arenaStore.transaction(async (tx) => {
        for (let i = 0; i < 6 && !id; i++) { const c = S.shareToken(); if (!(await tx.get(S.path.share(c)))) id = c; }
        if (!id) throw new HttpError(500, 'internal', 'Could not make a link. Try again.');
        tx.set(S.path.share(id), { kind: 'local', uid: u, game: rec.game, at: now(), z });
      });
      return { share: id };
    },
    async replaySend(u, d) {
      if (!tagOk(d.tag) || typeof d.share !== 'string' || !S.SHARE_RE.test(d.share)) throw new HttpError(400, 'invalid-argument', 'Invalid replay.');
      const share = await arenaStore.read(S.path.share(d.share));
      if (!share || share.uid !== u || share.revoked) throw new HttpError(400, 'failed-precondition', 'Share the replay first.');
      const kind = LOCAL_KINDS.includes(d.kind) ? d.kind : 'game';
      const game = share.kind === 'local' ? share.game : (await arenaStore.read(S.path.replay(u, share.id)))?.game || 'durak-throw';
      await directMessages.send(u, d.tag, '', { replay: { share: d.share, game, kind } });
      return { ok: true };
    },
    async settings(u, d) {
      S.cleanSettings(d);
      const next = await store.updateProfile(u, (p) => ({ ...p, settings: { ...S.settingsOf(p.settings), ...pick(d, ['offline', 'activity', 'push']) } }));
      const s = S.settingsOf(next.settings);
      presence?.setSettings(u, s);
      return { settings: s };
    },
    async pin(u, d) {
      if (!tagOk(d.tag)) throw new HttpError(400, 'invalid-argument', 'Player not found.');
      const me = await arenaStore.read(A.path.p(u));
      if (d.on !== false && !me?.friends.some((x) => (x.tag || A.tagFor(x.uid)) === d.tag)) throw new HttpError(400, 'failed-precondition', 'Pin a friend.');
      const next = await store.updateProfile(u, (p) => {
        const pins = (Array.isArray(p.pins) ? p.pins : []).filter((x) => x !== d.tag);
        if (d.on !== false) {
          if (pins.length >= 12) throw new HttpError(400, 'failed-precondition', 'You can pin up to 12 friends.');
          pins.unshift(d.tag);
        }
        return { ...p, pins };
      });
      return { pins: next.pins };
    },
    async request(u, d) {
      limit('req:' + u, 20, 3600000, 'You sent many friend requests. Try again later.');
      let to = null;
      const r = await inArena(u, async (tx, p) => {
        to = await H.resolveTag(tx, p, d.tag);
        return H.social(tx, u, p, 'friendRequest', { tag: d.tag }, now());
      });
      if (!r.friends) await store.updateProfile(u, (p) => ({ ...p, sent: [{ uid: to, tag: d.tag, at: now() }, ...(p.sent || []).filter((x) => x.uid !== to)].slice(0, 30) }));
      return r;
    },
    async cancel(u, d) {
      await inArena(u, async (tx, p) => {
        const to = await H.resolveTag(tx, p, d.tag);
        const other = await tx.get(A.path.p(to));
        if (other) {
          other.requests = other.requests.filter((x) => x.uid !== u);
          tx.set(A.path.p(to), other);
        }
      });
      await store.updateProfile(u, (p) => ({ ...p, sent: (p.sent || []).filter((x) => x.tag !== d.tag) }));
      return { ok: true };
    },
    answer: (u, d) => inArena(u, (tx, p) => {
      const x = p.requests.find((r) => (r.tag || A.tagFor(r.uid)) === d.tag);
      if (!x) throw Object.assign(new Error('Request is no longer available.'), { code: 'failed-precondition' });
      return H.social(tx, u, p, 'respondFriend', { uid: x.uid, accept: d.accept === true }, now());
    }),
    async remove(u, d) {
      const r = await inArena(u, (tx, p) => {
        const x = p.friends.find((f) => (f.tag || A.tagFor(f.uid)) === d.tag);
        if (!x) throw Object.assign(new Error('Not on your friend list.'), { code: 'failed-precondition' });
        return H.social(tx, u, p, 'removeFriend', { uid: x.uid }, now());
      });
      await store.updateProfile(u, (p) => (Array.isArray(p.pins) && p.pins.includes(d.tag) ? { ...p, pins: p.pins.filter((x) => x !== d.tag) } : null));
      return r;
    },
    block: (u, d) => inArena(u, (tx, p) => H.social(tx, u, p, 'block', { tag: d.tag }, now())),
    unblock: (u, d) => inArena(u, (tx, p) => H.social(tx, u, p, 'unblock', { tag: d.tag }, now())),
    async challenge(u, d) {
      const many = 'You sent many challenges. Try again in a few minutes.';
      limit('ch1:' + u, 1, 3000, undefined, false);
      limit('ch:' + u, 12, 600000, many, false);
      const r = await inArena(u, (tx, p) => S.challenge(tx, u, p, d, now(), H));
      limit('ch1:' + u, 99, 3000);
      limit('ch:' + u, 99, 600000, many);
      // A push notification too, unless the friend switched them off. Never delays the answer.
      if (push?.enabled)
        store.profile(r.to).then((pr) => {
          if (S.settingsOf(pr.settings).push === false) return;
          const k = d.kind === 'party' ? 1 : 0;
          return push.toUser(r.to, (lang) => {
            const t = (PUSH[lang] || PUSH.en)[k];
            return { title: t[0].replace('{0}', r.from), body: t[1], url: (cfg.siteUrl || '') + 'friends.html#inbox', tag: 'cu-challenge' };
          });
        }).catch((e) => console.error('challenge push failed', e.message));
      return { ok: true, expires: r.expires };
    },
    respond: (u, d) => inArena(u, (tx, p) => S.respond(tx, u, p, d, now(), H)),
    withdraw: (u, d) => inArena(u, (tx, p) => S.withdraw(tx, u, p, d, now(), H)),
    rematch: (u, d) => inArena(u, async (tx, p) => {
      H.touch(p, now());
      tx.set(A.path.p(u), p);
      return S.rematch(tx, u, p, d, now(), H);
    }),
    share: (u, d) => arenaStore.transaction((tx) => S.share(tx, u, d, now())),
    async report(u, d) {
      if (!clubStore) throw new HttpError(404, 'not-found', 'Not found.');
      if (!tagOk(d.tag) || !REASONS.includes(d.reason)) throw new HttpError(400, 'invalid-argument', 'Choose a reason.');
      limit('rep:' + u, 5, 60000);
      const recent = await store.recent(u);
      const row = recent.find((r) => (Array.isArray(r.data.vs) && r.data.vs.includes(d.tag)) || (Array.isArray(r.players) && r.players.some((x) => A.tagFor(x) === d.tag)));
      if (!row) throw new HttpError(400, 'failed-precondition', 'You can report players from your recent matches.');
      const t = await arenaStore.read('onlineTags/' + d.tag);
      if (!t || typeof t.uid !== 'string' || t.uid === u) throw new HttpError(400, 'failed-precondition', 'Player not found.');
      if ((await clubStore.reportCount(u, now() - DAY)) >= 10) throw new HttpError(429, 'resource-exhausted', 'You sent many reports today. Thank you — we’ll review them.');
      const other = await arenaStore.read(A.path.p(t.uid));
      const clean = require('./arena-chat.js').clean;
      const note = typeof d.note === 'string' && d.note.trim() ? clean(d.note.slice(0, 200)).text || '' : '';
      const id = await clubStore.report({
        reporter: u, club_id: null, kind: 'player', target_uid: t.uid, target_tag: d.tag, target_name: A.nameOf(t.uid, other).slice(0, 40),
        message_id: null, excerpt: ('Arena · ' + row.data.game + ' · ' + row.data.mode + ' · ' + new Date(row.data.at).toISOString().slice(0, 16).replace('T', ' ') + ' UTC · ' + row.data.id).slice(0, 400),
        reason: d.reason, note: note.slice(0, 200),
      });
      return { ok: true, duplicate: id === null };
    },
    // 7.10: keep my latest lounge code for friends to visit.
    async lounge(u, d) {
      if (typeof d.code !== 'string' || !LOUNGE_RE.test(d.code)) throw new HttpError(400, 'invalid-argument', 'Invalid lounge.');
      limit('lounge:' + u, 60, 3600000);
      await store.updateProfile(u, (p) => ({ ...p, lounge: { ...(p.lounge && typeof p.lounge === 'object' ? p.lounge : {}), code: d.code, at: now() } }));
      return { ok: true };
    },
    // 7.10: a heart for a friend's lounge, one a day from each visitor.
    async loungeHeart(u, d) {
      limit('heart:' + u, 40, 3600000);
      const { me, uid } = await friendByTag(u, d.tag);
      const day = new Date(now()).toISOString().slice(0, 10), tag = A.tagFor(u);
      let already = false;
      await store.updateProfile(uid, (p) => {
        const l = p.lounge && typeof p.lounge === 'object' ? p.lounge : {};
        if (!l.code) throw new HttpError(400, 'failed-precondition', 'Your friend has not shared a lounge yet.');
        const hearts = Array.isArray(l.hearts) ? l.hearts : [];
        if (hearts.some((x) => x.tag === tag && x.day === day)) { already = true; return null; }
        return { ...p, lounge: { ...l, n: (Number(l.n) || 0) + 1, hearts: [{ tag, name: A.nameOf(u, me).slice(0, 40), day, at: now() }, ...hearts].slice(0, 30) } };
      });
      return { ok: true, already };
    },
    async feed(u, d) {
      limit('feed:' + u, 30, 3600000);
      const item = S.feedItem(d, now());
      let added = false;
      await store.updateProfile(u, (p) => {
        if (S.settingsOf(p.settings).activity === 'nobody') return null;
        const feed = S.addFeed(p.feed, item);
        if (!feed) return null;
        added = true;
        return { ...p, feed };
      });
      return { ok: true, added };
    },
  };
  on('POST', '/v1/social', 'verified', call(async (ctx) => {
    const { op, data = {} } = ctx.body;
    if (typeof op !== 'string' || !Object.hasOwn(OPS, op) || !data || typeof data !== 'object' || JSON.stringify(data).length > 2000)
      throw new HttpError(400, 'invalid-argument', 'Invalid request.');
    return OPS[op](ctx.token.sub, data);
  }));
}
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));

module.exports = { mountSocial, PUSH };

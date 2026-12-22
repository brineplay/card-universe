'use strict';
// Card Universe 7.3 — social features of the Arena: challenges, rematch and replays.
//
// Pure logic over the same document store as arena/service.cjs. The Arena
// service calls in at three points only:
//   newMatch  -> begin(m, seed)                       keeps the deal's seed (server only)
//   move      -> apply(E, m, state, seat, action)     applies a move and logs it
//   finalize  -> record(tx, m, state, now)            writes each player's replay
// and its privateView carries rematchView(m, seat). Everything else runs from
// src/social-api.js through ops(tx, u, p, op, d, now, H), where H are the
// Arena service's own helpers (ensure, newMatch, writeViews, ...).
//
// Replays. Matches are dealt from a 32-bit seed (as before 7.3). Randomness
// during play (reshuffles, UNO attack cards) now comes from a fresh crypto
// random number per move, applied through the engine's seeded wrapper; the
// number is logged only when the move used it. A replay is therefore
// {seed, moves:[[seat, action, rng?]], end:{winners, reason}, hash} and any
// copy of the engine rebuilds every position of the match exactly. The log
// lives in the match document (server only) and is written to the players'
// replay rows only when the match is over, so nobody can see the deal early.
const crypto = require('node:crypto'),
  zlib = require('node:zlib');

const CHALLENGE_TTL = 5 * 60000,
  REMATCH_WINDOW = 60000,
  REPLAY_CAP = 20,
  MAX_LOG = 1500,
  MAX_PARTY = 10;
const REMATCH_MODES = ['casual', 'ranked', 'friend'];
const PARTY_RE = /^\d{8}$/,
  GAME_RE = /^[a-z0-9-]{2,24}$/,
  TAG_RE = /^[0-9a-f]{12}$/,
  UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
  SHARE_RE = /^[A-Za-z0-9]{12}$/;
const SHARE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const path = {
  replay: (u, id) => 'onlineReplays/' + u + '/' + id,
  share: (t) => 'replayShares/' + t,
};
const fail = (message, code = 'failed-precondition') => {
  const e = new Error(message);
  e.code = code;
  throw e;
};
const check = (x, msg, code) => {
  if (!x) fail(msg, code);
};
const rt = (x) => JSON.parse(JSON.stringify(x));
const stateHash = (s) => crypto.createHash('sha256').update(JSON.stringify(s)).digest('hex').slice(0, 24);

// ---- replays ---------------------------------------------------------------------
function begin(m, seed) {
  m.log = { seed: seed >>> 0, moves: [] };
}
// Apply one move with fresh randomness and log it. Returns what E.apply returns.
function apply(E, m, state, seat, action) {
  const rng = crypto.randomInt(0, 4294967296);
  state.trainingRng = rng;
  let ok = false,
    used = false;
  try {
    ok = E.trainingApply(state, seat, action);
  } finally {
    used = state.trainingRng !== rng;
    delete state.trainingRng;
  }
  if (ok && m.log && Array.isArray(m.log.moves)) {
    if (m.log.moves.length < MAX_LOG) m.log.moves.push(used ? [seat, action, rng] : [seat, action]);
    else m.log.full = true;
  }
  return ok;
}
const pack = (body) => zlib.deflateRawSync(Buffer.from(JSON.stringify(body))).toString('base64');
const unpack = (z) => JSON.parse(zlib.inflateRawSync(Buffer.from(String(z), 'base64'), { maxOutputLength: 4 << 20 }).toString('utf8'));
// The finished match: one replay row per player (the database keeps each player's newest 20).
function record(tx, m, state, now, tagFor) {
  const log = m.log;
  delete m.log;
  if (!log || !Array.isArray(log.moves) || log.full) return false;
  const end = { winners: Array.isArray(state.winners) ? state.winners.slice() : [], reason: String(state.reason || '') };
  const z = pack({ seed: log.seed, moves: log.moves, end, hash: stateHash(state) });
  if (z.length > 60000) return false;
  const tags = m.players.map(tagFor);
  m.players.forEach((u, seat) =>
    tx.set(path.replay(u, m.id), {
      v: 1, id: m.id, game: m.game, mode: m.mode, at: now, n: m.players.length, seat,
      names: m.players.map((x, i) => m.names?.[i] || 'Player ' + (i + 1)), tags,
      winners: end.winners, reason: end.reason, moves: log.moves.length, share: null, z,
    }),
  );
  return true;
}
// Rebuild a match from its replay. onStep(state, index, move) sees the opening
// position (index -1), every position after a move, and the final position.
function reconstruct(E, rep, onStep) {
  let s = rt(E.create(rep.game, rep.n, rep.seed)),
    ok = true;
  if (onStep) onStep(s, -1, null);
  for (let i = 0; i < rep.moves.length; i++) {
    const [seat, action, rng] = rep.moves[i];
    s.trainingRng = Number.isInteger(rng) ? rng : 0;
    const applied = E.trainingApply(s, seat, action);
    delete s.trainingRng;
    if (!applied) {
      ok = false;
      break;
    }
    s = rt(s);
    if (onStep) onStep(s, i, rep.moves[i]);
  }
  if (ok && s.phase !== 'end') {
    // Forfeit or timeout: the same change the server made.
    s.phase = 'end';
    s.actor = -1;
    s.winners = rep.end.winners.slice();
    s.reason = rep.end.reason;
    s.rev++;
    if (onStep) onStep(s, rep.moves.length, null);
  }
  return { state: s, ok: ok && stateHash(s) === rep.hash };
}
// The match as one seat saw it: that seat's view after every move, nothing hidden revealed.
function frames(E, rep, seat) {
  const out = [];
  const r = reconstruct(E, rep, (s, i, mv) => {
    const v = E.view(s, seat);
    delete v.legal;
    out.push({ v, m: mv ? [mv[0], mv[1]] : null });
  });
  return { ok: r.ok, frames: out };
}
const replayMeta = (doc) => ({
  id: doc.id, game: doc.game, mode: doc.mode, at: doc.at, n: doc.n, seat: doc.seat, names: doc.names,
  tags: doc.tags, winners: doc.winners, reason: doc.reason, moves: doc.moves, shared: !!doc.share, share: doc.share || null,
});
// Full replay for a participant (all hands can be shown: the match is over).
function replayFull(doc) {
  const body = unpack(doc.z);
  return { ...replayMeta(doc), seed: body.seed, moves: body.moves, end: body.end, hash: body.hash, log: body.moves.length };
}

// ---- rematch -------------------------------------------------------------------------
function rematchView(m, seat) {
  if (!m.finished || !REMATCH_MODES.includes(m.mode) || m.tournament || m.weekend) return null;
  const r = m.rematch || {};
  const want = r.want || [];
  return {
    until: r.until || (m.updated || 0) + REMATCH_WINDOW,
    mine: want.includes(seat),
    theirs: want.some((x) => x !== seat),
    declined: !!r.declined,
    next: r.next || null,
  };
}
async function rematch(tx, u, p, d, now, H) {
  check(typeof d.id === 'string' && UUID_RE.test(d.id), 'Invalid match.', 'invalid-argument');
  const m = await tx.get(H.path.m(d.id));
  check(m && m.players.includes(u), 'Not your match.', 'permission-denied');
  check(m.finished, 'This match is still being played.');
  check(REMATCH_MODES.includes(m.mode) && !m.tournament && !m.weekend, 'Cup matches can’t be replayed with a rematch.');
  const seat = m.players.indexOf(u);
  m.rematch = m.rematch || { want: [], until: (m.updated || now) + REMATCH_WINDOW, declined: false, next: null };
  if (m.rematch.next) return { matched: true, id: m.rematch.next };
  check(now <= m.rematch.until, 'The rematch offer has expired.');
  check(!m.rematch.declined, 'Your opponent declined the rematch.');
  if (d.accept === false) {
    m.rematch.declined = true;
    m.rematch.want = [];
    H.writeViews(tx, m);
    return { ok: true };
  }
  if (!m.rematch.want.includes(seat)) m.rematch.want.push(seat);
  if (m.rematch.want.length < m.players.length) {
    H.writeViews(tx, m);
    return { waiting: true, until: m.rematch.until };
  }
  for (const x of m.players) {
    const q = await H.ensure(tx, x);
    H.clearExpired(q, now);
    check(H.available(q), x === u ? 'Finish your current online match or search first.' : 'Your opponent is busy right now.');
  }
  // Same game and mode; the seats turn so the other player opens this time.
  const players = [...m.players.slice(1), m.players[0]];
  const next = await H.newMatch(tx, players, m.game, m.mode, now);
  m.rematch.next = next.id;
  H.writeViews(tx, m);
  return { matched: true, id: next.id };
}

// ---- challenges ---------------------------------------------------------------------
// A challenge is an invitation to a specific game that expires after 5 minutes:
// an Arena duel (stored with the Arena's own invitations, so accepting it uses
// the same tested path) or a party room code (stored apart: party.js rooms run
// in the host's browser, the server only passes the code to the friend).
async function friendOf(tx, u, p, tag, H) {
  check(typeof tag === 'string' && TAG_RE.test(tag), 'Player not found.', 'invalid-argument');
  const f = p.friends.find((x) => (x.tag || H.tagFor(x.uid)) === tag);
  check(f, 'Challenge a friend.');
  const other = await H.ensure(tx, f.uid);
  check(other.friends.some((x) => x.uid === u) && !H.blockedBy(other, u) && !H.blockedBy(p, f.uid), 'Challenge a friend.');
  return [f.uid, other];
}
async function challenge(tx, u, p, d, now, H) {
  H.clearExpired(p, now);
  H.touch(p, now);
  tx.set(H.path.p(u), p);
  const [to, other] = await friendOf(tx, u, p, d.tag, H);
  H.clearExpired(other, now);
  const expires = now + CHALLENGE_TTL;
  if (d.kind === 'arena') {
    check(H.gameOk(d.game), 'Choose a game.', 'invalid-argument');
    check(H.available(p), p.room ? 'Leave your private table first.' : 'Finish your current online match or search first.');
    check(H.available(other), 'Your friend is busy right now.');
    other.invites = other.invites.filter((x) => x.uid !== u || x.room);
    check(other.invites.length < 15, 'Your friend has too many invitations.');
    other.invites.push({ uid: u, ...H.label(u, p), game: d.game, expires, at: now });
  } else if (d.kind === 'party') {
    check(typeof d.code === 'string' && PARTY_RE.test(d.code), 'Open a party room first.', 'invalid-argument');
    check(d.game === undefined || d.game === null || (typeof d.game === 'string' && GAME_RE.test(d.game)), 'Invalid game.', 'invalid-argument');
    other.party = (other.party || []).filter((x) => x.expires > now && x.uid !== u);
    check(other.party.length < MAX_PARTY, 'Your friend has too many invitations.');
    other.party.push({ uid: u, ...H.label(u, p), code: d.code, game: d.game || null, expires, at: now });
  } else fail('Choose how to play.', 'invalid-argument');
  tx.set(H.path.p(to), other);
  return { ok: true, expires, to, from: H.nameOf(u, p) };
}
async function respond(tx, u, p, d, now, H) {
  check(typeof d.tag === 'string' && TAG_RE.test(d.tag), 'Invitation expired.', 'invalid-argument');
  const mine = (x) => (x.tag || H.tagFor(x.uid)) === d.tag && x.expires > now;
  if (d.kind === 'party') {
    const inv = (p.party || []).find(mine);
    check(inv, 'Invitation expired.');
    p.party = p.party.filter((x) => x !== inv && x.expires > now);
    tx.set(H.path.p(u), p);
    return d.accept === true ? { party: inv.code, game: inv.game } : { ok: true };
  }
  const inv = p.invites.find((x) => mine(x) && !!x.room === (d.kind === 'table'));
  check(inv, 'Invitation expired.');
  return H.social(tx, u, p, 'respondInvite', { uid: inv.uid, accept: d.accept === true }, now);
}
async function withdraw(tx, u, p, d, now, H) {
  const [to, other] = await friendOf(tx, u, p, d.tag, H).catch(() => [null, null]);
  if (!other) return { ok: true };
  other.invites = (other.invites || []).filter((x) => x.uid !== u || x.room);
  other.party = (other.party || []).filter((x) => x.uid !== u);
  tx.set(H.path.p(to), other);
  return { ok: true };
}
// What the player has been invited to, without account ids.
function inbox(p, now, tagFor) {
  const out = [];
  for (const x of p?.invites || [])
    if (x.expires > now)
      out.push({ kind: x.room ? 'table' : 'arena', tag: x.tag || tagFor(x.uid), name: x.alias, game: x.game, seats: x.seats || null, expires: x.expires, at: x.at || null });
  for (const x of p?.party || [])
    if (x.expires > now)
      out.push({ kind: 'party', tag: x.tag || tagFor(x.uid), name: x.alias, game: x.game || null, code: x.code, expires: x.expires, at: x.at || null });
  return out.sort((a, b) => (b.at || 0) - (a.at || 0));
}

// ---- replay share links ---------------------------------------------------------------
async function share(tx, u, d, now) {
  check(typeof d.id === 'string' && UUID_RE.test(d.id), 'Replay not found.', 'invalid-argument');
  const doc = await tx.get(path.replay(u, d.id));
  check(doc, 'Replay not found.');
  if (d.on === false) {
    if (doc.share) tx.set(path.share(doc.share), { uid: u, id: d.id, at: now, revoked: true });
    doc.share = null;
    tx.set(path.replay(u, d.id), doc);
    return { ok: true, share: null };
  }
  if (doc.share) return { ok: true, share: doc.share };
  let token = null;
  for (let i = 0; i < 5 && !token; i++) {
    const t = Array.from(crypto.randomBytes(12), (b) => SHARE_CHARS[b % SHARE_CHARS.length]).join('');
    if (!(await tx.get(path.share(t)))) token = t;
  }
  check(token, 'Could not make a link. Try again.');
  tx.set(path.share(token), { uid: u, id: d.id, at: now });
  doc.share = token;
  tx.set(path.replay(u, d.id), doc);
  return { ok: true, share: token };
}

// ---- friends' presence, as one player may see it ------------------------------------------
// raw = what the presence hub knows (already filtered by the friend's own
// "appear offline" and "activity" settings); only mutual friends who have not
// blocked each other see anything at all.
function mutual(u, me, to, other, blockedBy) {
  return !!me && !!other && me.friends.some((x) => x.uid === to) && other.friends.some((x) => x.uid === u) &&
    !blockedBy(me, to) && !blockedBy(other, u);
}
const PLAYING = new Set(['uno', 'solitaire', 'poker', 'party', 'friend', 'puzzles', 'tutorial']);
function presenceOf(raw, settings, arena) {
  const s = settingsOf(settings);
  if (s.offline || !raw || !raw.on) return { status: 'offline', activity: null };
  const showAct = s.activity !== 'nobody';
  if (arena && showAct) return { status: 'playing', activity: { k: 'arena', g: arena.game, mode: arena.mode } };
  if (!showAct || !raw.a) return { status: 'online', activity: null };
  return { status: PLAYING.has(raw.a.k) ? 'playing' : 'online', activity: raw.a };
}
function settingsOf(x) {
  const s = x && typeof x === 'object' ? x : {};
  return { offline: s.offline === true, activity: s.activity === 'nobody' ? 'nobody' : 'friends', push: s.push !== false };
}
function cleanSettings(d) {
  check(d && typeof d === 'object', 'Invalid settings.', 'invalid-argument');
  check(d.offline === undefined || typeof d.offline === 'boolean', 'Invalid settings.', 'invalid-argument');
  check(d.activity === undefined || d.activity === 'friends' || d.activity === 'nobody', 'Invalid settings.', 'invalid-argument');
  check(d.push === undefined || typeof d.push === 'boolean', 'Invalid settings.', 'invalid-argument');
  return d;
}
// Activity a player's device reports: a local win or an unlocked achievement.
const FEED_MAX = 12;
function feedItem(d, now) {
  check(d && (d.k === 'win' || d.k === 'ach'), 'Invalid activity.', 'invalid-argument');
  if (d.k === 'win') {
    check(typeof d.g === 'string' && GAME_RE.test(d.g), 'Invalid activity.', 'invalid-argument');
    return { k: 'win', g: d.g, at: now };
  }
  check(typeof d.x === 'string' && /^[A-Za-z0-9:_.-]{1,48}$/.test(d.x), 'Invalid activity.', 'invalid-argument');
  return { k: 'ach', x: d.x, at: now };
}
// Add an item unless the same thing was posted within the hour; keep the newest 12.
function addFeed(list, item) {
  const key = (x) => x.k + ':' + (x.g || x.x);
  const feed = (Array.isArray(list) ? list : []).filter((x) => x && typeof x.at === 'number');
  if (feed.some((x) => key(x) === key(item) && item.at - x.at < 3600000)) return null;
  return [item, ...feed].sort((a, b) => b.at - a.at).slice(0, FEED_MAX);
}

module.exports = {
  shareToken: () => Array.from(crypto.randomBytes(12), (b) => SHARE_CHARS[b % SHARE_CHARS.length]).join(''),
  CHALLENGE_TTL, REMATCH_WINDOW, REPLAY_CAP, REMATCH_MODES, SHARE_RE, TAG_RE, UUID_RE, path,
  begin, apply, record, reconstruct, frames, stateHash, pack, unpack, replayMeta, replayFull,
  rematchView, rematch, challenge, respond, withdraw, inbox, share,
  mutual, presenceOf, settingsOf, cleanSettings, feedItem, addFeed, FEED_MAX,
};

'use strict';
// Card Universe 7.0 — player clubs: the trusted server logic.
//
// Pure functions over the document store used by the Arena (src/arena-store.js
// in production, an in-memory store in clubs/service.test.cjs):
//   read(path), transaction(fn(tx: {get, set, reward}))
// plus a few club queries (src/club-store.js): topClubs, weekClubs, weekFinal,
// searchClubs, searchPeople, report*, chat*.
//
// Documents:
//   clubs/{id}            the club (identity, members, roles, requests, invites,
//                         bans, mutes, quests, XP, this and last week's XP)
//   clubNames/{key}       {club} for unique, case-insensitive names
//   clubMembers/{uid}     {club, role, tag, name, invites, requests, claimed,
//                         stats:{joined, quests, podiums}, lastSocial, ...}
//   clubDays/{uid}/{day}  {ids, m, w, p} contributions counted that day
//   clubWeeks/{week}      final top 3 of a weekly competition with the members
//                         of each club when the week ended
//   onlineTags/{tag}      shared with the Arena: public tag -> uid
//   onlinePlayers/{uid}   read only: the Arena block list
//
// Rewards are coins paid with tx.reward(uid, coins, [], name, ref): the ref is
// deterministic, so a reward can never be paid twice, and the player's device
// collects it through the existing gift poll.

const crypto = require('node:crypto');

const MAX_MEMBERS = 30, MAX_MODS = 6, MAX_BANS = 100, MAX_CLUB_INVITES = 30, MAX_CLUB_REQUESTS = 40;
const MAX_MY_REQUESTS = 5, MAX_MY_INVITES = 20;
const REQUEST_TTL = 7 * 86400000, INVITE_TTL = 7 * 86400000;
const NAME_MIN = 3, NAME_MAX = 24, DESC_MAX = 160;
const EMBLEMS = 32, COLORS = 16;
// Emblems and colours unlocked by club level (index -> level).
const EMBLEM_LEVEL = i => (i >= 28 ? 10 : i >= 24 ? 5 : 1);
const COLOR_LEVEL = i => (i >= 13 ? 7 : i >= 10 ? 3 : 1);
const MAX_LEVEL = 20;
// XP to go from level L to L+1 is 300 + 150 * (L - 1); LEVELS[L-1] is the XP where level L starts.
const LEVELS = [0];
for (let l = 1; l < MAX_LEVEL; l++) LEVELS.push(LEVELS[l - 1] + 300 + 150 * (l - 1));
const levelOf = xp => { let l = 1; while (l < MAX_LEVEL && xp >= LEVELS[l]) l++; return l; };
const slotsFor = level => Math.min(MAX_MEMBERS, 10 + 2 * (level - 1));
// Anti-farming: what one player can add per day, whatever club they are in.
const CAPS = { m: 40, w: 20, p: 4 };
const XP = { match: 2, win: 1, puzzle: 3 };
// Games where nobody makes a decision do not count toward win quests.
const NO_DECISION = new Set(['war']);
const QUEST_GAMES = ['durak', 'uno', 'eights', 'fish', 'rummy', 'hearts', 'spades', '101', 'solitaire', 'president'];
const PODIUM_COINS = [600, 400, 250], PODIUM_XP = [500, 300, 150];
const MUTES = [0, 10, 60, 1440];
const REASONS = ['offensive', 'spam', 'cheating', 'harassment', 'other'];
const ARENA_GROUP = g => (String(g).startsWith('durak') ? 'durak' : g === 'classic' ? 'uno' : String(g));
// Games a finished match may count for: the game groups the app records (economy.js record() → group()).
// Add every new game here when it ships.
const GAMES = new Set(['durak', 'uno', 'eights', 'fish', 'war', 'ochko', 'blackjack', 'nine', 'akulina', 'thousand', 'solitaire', 'cheat',
  'president', 'hearts', 'spades', 'rummy', '101', 'poker-holdem', 'poker-draw',
  // 7.2 registry games (games-meta.js ids). Listed explicitly, so a match can only count for a game that exists.
  // QUEST_GAMES above stays as it is: weekly club quests are picked by hash and must not move mid-week.
  'gin', 'cribbage', 'speed', 'euchre', 'canasta', 'bridge', 'ratscrew', 'pinochle']);
const UNO_MODES = new Set(['classic', 'mercy', 'flip', 'wild', 'attack', 'flex', 'go', 'junior', 'party', 'teams', 'chaos']);
const gameOf = g => {
  if (typeof g !== 'string' || !/^[a-z0-9-]{1,20}$/.test(g)) return null;
  const x = g.startsWith('durak') ? 'durak' : UNO_MODES.has(g) ? 'uno' : g;
  return GAMES.has(x) ? x : null;
};

const path = {
  club: id => 'clubs/' + id,
  name: key => 'clubNames/' + key,
  mem: u => 'clubMembers/' + u,
  day: (u, d) => 'clubDays/' + u + '/' + d,
  week: w => 'clubWeeks/' + w,
  tag: t => 'onlineTags/' + t,
  arena: u => 'onlinePlayers/' + u,
};

// ---- small helpers ----------------------------------------------------------
const fail = (message, code = 'failed-precondition') => { const e = new Error(message); e.code = code; throw e; };
const check = (x, msg, code) => { if (!x) fail(msg, code); };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TAG_RE = /^[0-9a-f]{12}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const hash = s => crypto.createHash('sha256').update(s).digest();
const tagFor = u => hash('cu-public:' + u).toString('hex').slice(0, 12); // same as the Arena's
const aliasFor = u => 'Player ' + hash('cu-online:' + u).toString('hex').slice(0, 6).toUpperCase();
const cleanName = n => typeof n === 'string' ? n.normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24) : '';
const dayOf = now => new Date(now).toISOString().slice(0, 10);
const mondayMs = now => { const d = new Date(dayOf(now) + 'T00:00:00Z'); return d.getTime() - ((d.getUTCDay() + 6) % 7) * 86400000; };
const weekOf = now => dayOf(mondayMs(now));
const weekEnds = now => mondayMs(now) + 7 * 86400000;
const prevWeekOf = now => weekOf(mondayMs(now) - 1);
let chatClean = null;
const cleanText = t => (chatClean || (chatClean = require('../src/arena-chat.js').clean))(t);
const blockedBy = (p, u) => (p?.blocked || []).some(x => x.uid === u);

function cleanClubName(raw) {
  const n = cleanName(raw);
  check(n.length >= NAME_MIN && n.length <= NAME_MAX, 'Club names are 3 to 24 characters long.', 'invalid-argument');
  check(/^[\p{L}\p{N}][\p{L}\p{N}\p{M} '’.&!_-]*$/u.test(n), 'Use letters, numbers and spaces in the club name.', 'invalid-argument');
  const c = cleanText(n);
  check(!c.error && c.text === n, 'Choose a different club name.', 'invalid-argument');
  return n;
}
function cleanDesc(raw) {
  if (raw === undefined || raw === null || raw === '') return '';
  check(typeof raw === 'string', 'Invalid description.', 'invalid-argument');
  const s = raw.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  check(s.length <= DESC_MAX, 'Descriptions can be up to 160 characters.', 'invalid-argument');
  const c = cleanText(s);
  check(!c.error, c.error, 'invalid-argument');
  return c.text;
}

// ---- documents ----------------------------------------------------------------
function newMember(u) {
  return { club: null, role: null, tag: tagFor(u), name: aliasFor(u), joined: 0, invites: [], requests: [], claimed: [],
    stats: { joined: 0, quests: 0, podiums: 0 }, lastSocial: 0, lastCreate: 0, lastContribute: 0 };
}
async function member(tx, u, d, now) {
  let m = await tx.get(path.mem(u)), fresh = false;
  if (!m) { m = newMember(u); fresh = true; }
  m.invites = (m.invites || []).filter(x => x.expires > now);
  m.requests = (m.requests || []).filter(x => x.expires > now);
  m.claimed = m.claimed || [];
  m.stats = Object.assign({ joined: 0, quests: 0, podiums: 0 }, m.stats);
  const name = cleanName(d && d.me);
  if (name && name !== m.name) { m.name = name; fresh = true; }
  if (fresh) {
    // Register the public tag so club admins can invite this player by it.
    const t = await tx.get(path.tag(m.tag));
    if (!t) tx.set(path.tag(m.tag), { uid: u });
  }
  return m;
}
// Background checks (an empty 'contribute', 'sync') have their own limit so they never block a player's action.
const PROBE_GAP = 3000;
function probe(m, now) {
  check(now - (m.lastProbe || 0) >= PROBE_GAP, 'Please wait a moment.', 'resource-exhausted');
  m.lastProbe = now;
}
function touch(m, now) {
  check(now - (m.lastSocial || 0) >= 650, 'Please wait a moment.', 'resource-exhausted');
  m.lastSocial = now;
}
// Phone notifications (src/push.js), queued in the same transaction; the in-memory test store has none.
function notify(tx, u, topic, key, data, delay = 0, pause = 0) { if (tx && typeof tx.notify === 'function') tx.notify(u, topic, key, data, delay, pause); }
// A club quest is finished: every other member hears about it (helpers can claim coins).
function notifyQuest(tx, c, u, period, q) {
  const by = c.members.find(x => x.uid === u)?.name || '';
  for (const x of c.members) if (x.uid !== u) notify(tx, x.uid, 'club', 'quest:' + period.id + ':' + q.id, { t: 'clubQuest', club: c.id, clubName: c.name, name: by, coins: q.coins, helped: (q.by[x.uid] || 0) > 0 });
}
const roleOf = (c, u) => c.members.find(x => x.uid === u)?.role || null;
const isMod = (c, u) => ['owner', 'moderator'].includes(roleOf(c, u));
const active = c => c && (c.status || 'active') === 'active';

// Quests: 3 daily and 3 weekly, chosen and sized for the club when the period starts.
const clamp = (x, a, b) => Math.max(a, Math.min(b, Math.round(x)));
function quests(period, pid, clubId, n) {
  const h = hash(period + ':' + pid + ':' + clubId), g = QUEST_GAMES[h[3] % QUEST_GAMES.length];
  const q = (id, metric, target, xp, coins, game = null) => ({ id, metric, game, target, xp, coins, progress: 0, done: false, doneAt: 0, by: {}, games: metric === 'variety' ? [] : undefined });
  if (period === 'day') {
    const second = h[0] % 2 ? q('d2', 'wins', clamp(1.2 * n, 3, 30), 90, 45) : q('d2', 'game', clamp(1.5 * n, 3, 40), 90, 45, g);
    const third = [q('d3', 'gameWins', clamp(0.6 * n, 2, 15), 110, 55, g), q('d3', 'puzzles', clamp(0.5 * n, 2, 15), 110, 55), q('d3', 'variety', Math.min(8, 3 + Math.floor(n / 6)), 110, 55)][h[1] % 3];
    return [q('d1', 'matches', clamp(2.5 * n, 5, 60), 80, 40), second, third];
  }
  const second = h[0] % 2 ? q('w2', 'wins', clamp(6 * n, 15, 150), 350, 150) : q('w2', 'gameWins', clamp(3 * n, 8, 80), 350, 150, g);
  const third = [q('w3', 'puzzles', clamp(3 * n, 8, 80), 400, 180), q('w3', 'arena', clamp(2 * n, 5, 50), 400, 180), q('w3', 'variety', Math.min(12, 6 + Math.floor(n / 5)), 400, 180)][h[1] % 3];
  return [q('w1', 'matches', clamp(12 * n, 30, 300), 300, 120), second, third];
}
// Bring a club up to date with the current day and week: new quests, and the
// weekly competition rolls over (keeping last week's XP and members for prizes).
function roll(c, now) {
  const today = dayOf(now), wk = weekOf(now), n = Math.max(3, c.members.length);
  c.quests = c.quests || {};
  if (c.quests.day?.id !== today) c.quests.day = { id: today, list: quests('day', today, c.id, n) };
  if (c.quests.week?.id !== wk) c.quests.week = { id: wk, list: quests('week', wk, c.id, n) };
  if (!c.week || c.week.id !== wk) {
    // The podium prize goes to the members who earned club XP that week (addXp keeps each member's week XP).
    if (c.week && c.week.xp > 0) c.lastWeek = { id: c.week.id, xp: c.week.xp, members: c.members.filter(x => x.wk?.id === c.week.id && x.wk.xp > 0).map(x => x.uid) };
    c.week = { id: wk, xp: 0 };
  }
  c.muted = Object.fromEntries(Object.entries(c.muted || {}).filter(([, until]) => until > now));
  c.requests = (c.requests || []).filter(x => x.expires > now);
  c.invites = (c.invites || []).filter(x => x.expires > now);
  return c;
}
function addXp(c, n, u) {
  if (!(n > 0)) return;
  c.xp = (c.xp || 0) + n;
  c.week.xp = (c.week.xp || 0) + n;
  c.level = levelOf(c.xp);
  const me = u && c.members.find(x => x.uid === u);
  if (me) { me.xp = (me.xp || 0) + n; me.wk = me.wk?.id === c.week.id ? { id: c.week.id, xp: me.wk.xp + n } : { id: c.week.id, xp: n }; }
}

// ---- views ----------------------------------------------------------------------
const ACHIEVEMENTS = [
  ['level5', c => c.level || 1, 5], ['level10', c => c.level || 1, 10], ['level20', c => c.level || 1, 20],
  ['quests10', c => c.stats?.quests || 0, 10], ['quests50', c => c.stats?.quests || 0, 50], ['quests200', c => c.stats?.quests || 0, 200],
  ['matches100', c => c.stats?.matches || 0, 100], ['matches1000', c => c.stats?.matches || 0, 1000], ['matches10000', c => c.stats?.matches || 0, 10000],
  ['puzzles50', c => c.stats?.puzzles || 0, 50], ['full', c => c.stats?.peak || c.members.length, MAX_MEMBERS],
  ['podium', c => c.stats?.podiums || 0, 1], ['champion', c => c.stats?.champion || 0, 1],
];
const achievements = c => ACHIEVEMENTS.map(([id, f, target]) => { const value = Math.min(f(c), target); return { id, value, target, done: value >= target }; });
function summary(c, now) {
  const level = c.level || levelOf(c.xp || 0);
  return { id: c.id, name: c.name, desc: c.desc || '', emblem: c.emblem, colors: c.colors, public: !!c.public, level, xp: c.xp || 0,
    weekXp: c.week?.id === weekOf(now) ? c.week.xp : 0, count: c.members.length, slots: slotsFor(level) };
}
function publicView(c, now) {
  const level = c.level || levelOf(c.xp || 0);
  return { ...summary(c, now), created: c.created, levelAt: LEVELS[level - 1], levelNext: level < MAX_LEVEL ? LEVELS[level] : null,
    members: c.members.map(x => ({ tag: x.tag, name: x.name, role: x.role, joined: x.joined, weekXp: x.wk?.id === weekOf(now) ? x.wk.xp : 0 }))
      .sort((a, b) => ({ owner: 0, moderator: 1, member: 2 })[a.role] - ({ owner: 0, moderator: 1, member: 2 })[b.role] || b.weekXp - a.weekXp || a.joined - b.joined),
    stats: { matches: c.stats?.matches || 0, wins: c.stats?.wins || 0, puzzles: c.stats?.puzzles || 0, quests: c.stats?.quests || 0, podiums: c.stats?.podiums || 0 },
    achievements: achievements(c), status: c.status || 'active' };
}
function memberView(c, u, m, now, blocked) {
  const v = publicView(c, now), mod = isMod(c, u);
  const q = (period, x) => x.list.map(qq => {
    const key = 'q:' + period + ':' + x.id + ':' + qq.id;
    return { id: qq.id, period, periodId: x.id, metric: qq.metric, game: qq.game, target: qq.target, progress: Math.min(qq.progress, qq.target),
      done: qq.done, xp: qq.xp, coins: qq.coins, mine: qq.by[u] || 0, helpers: Object.keys(qq.by).length,
      claimed: m.claimed.includes(key), claimable: qq.done && (qq.by[u] || 0) > 0 && !m.claimed.includes(key) };
  });
  return { ...v, role: roleOf(c, u), dayEnds: Date.parse(c.quests.day.id + 'T00:00:00Z') + 86400000, weekEnds: weekEnds(now),
    quests: { day: q('day', c.quests.day), week: q('week', c.quests.week) },
    muted: c.muted[u] || 0,
    requests: mod ? c.requests.filter(x => !blocked.has(x.uid)).map(x => ({ tag: x.tag, name: x.name, at: x.at, expires: x.expires })) : [],
    invites: mod ? c.invites.map(x => ({ tag: x.tag, name: x.name, at: x.at, expires: x.expires })) : [],
    bans: mod ? (c.bans || []).map(x => ({ tag: x.tag, name: x.name, at: x.at })) : [],
    mutes: mod ? Object.entries(c.muted).map(([uid, until]) => ({ tag: tagFor(uid), until })) : [] };
}

// ---- reads (outside transactions) ----------------------------------------------
async function blockSet(store, u) {
  const p = await store.read(path.arena(u));
  return new Set((p?.blocked || []).map(x => x.uid));
}
// Close last week's competition once: the top 3 clubs and their members when the week ended.
async function settleWeek(store, week, now) {
  if (await store.read(path.week(week))) return;
  const rows = await store.weekFinal(week, 3);
  await store.transaction(async tx => {
    if (await tx.get(path.week(week))) return;
    const top = [], members = {};
    for (let i = 0; i < rows.length; i++) {
      const c = await tx.get(path.club(rows[i].id));
      if (!active(c)) continue;
      roll(c, now);
      const snap = c.lastWeek?.id === week ? c.lastWeek : null;
      if (!snap) continue;
      const place = top.length;
      top.push({ id: c.id, name: c.name, emblem: c.emblem, colors: c.colors, level: c.level || 1, xp: snap.xp, place: place + 1 });
      members[c.id] = snap.members;
      c.stats = c.stats || {};
      c.stats.podiums = (c.stats.podiums || 0) + 1;
      if (place === 0) c.stats.champion = (c.stats.champion || 0) + 1;
      c.xp = (c.xp || 0) + PODIUM_XP[place];
      c.level = levelOf(c.xp);
      tx.set(path.club(c.id), c);
      if (top.length >= 3) break;
    }
    tx.set(path.week(week), { id: week, top, members, at: now });
  });
}
async function home(store, u, now) {
  const prev = prevWeekOf(now);
  await settleWeek(store, prev, now);
  const [m0, results, blocked] = await Promise.all([store.read(path.mem(u)), store.read(path.week(prev)), blockSet(store, u)]);
  const m = m0 || newMember(u);
  m.invites = (m.invites || []).filter(x => x.expires > now && !blocked.has(x.by));
  m.requests = (m.requests || []).filter(x => x.expires > now);
  m.claimed = m.claimed || [];
  let club = null;
  if (m.club) {
    const c = await store.read(path.club(m.club));
    if (active(c) && c.members.some(x => x.uid === u)) club = memberView(roll(c, now), u, m, now, blocked);
  }
  let podium = null;
  if (results && results.top.length) {
    const mine = results.top.find(t => (results.members[t.id] || []).includes(u));
    podium = { week: prev, top: results.top, place: mine ? mine.place : 0, coins: mine ? PODIUM_COINS[mine.place - 1] : 0,
      claimed: m.claimed.includes('p:' + prev), club: mine ? mine.id : null };
  }
  return { tag: tagFor(u), name: m.name, stats: m.stats || { joined: 0, quests: 0, podiums: 0 },
    invites: m.invites.map(x => ({ club: x.club, by: x.byName, at: x.at, expires: x.expires })),
    requests: m.requests.map(x => ({ club: x.club, at: x.at, expires: x.expires })),
    club, podium, week: weekOf(now), weekEnds: weekEnds(now), levels: LEVELS, caps: CAPS, now };
}
async function view(store, u, id, now) {
  check(typeof id === 'string' && UUID.test(id), 'Club not found.', 'invalid-argument');
  const c = await store.read(path.club(id));
  check(active(c), 'This club no longer exists.');
  roll(c, now);
  const v = publicView(c, now), m = await store.read(path.mem(u));
  return { ...v, mine: m?.club === id, requested: (m?.requests || []).some(x => x.club.id === id && x.expires > now),
    invited: (m?.invites || []).some(x => x.club.id === id && x.expires > now), banned: (c.bans || []).some(x => x.uid === u) };
}
async function list(store, u, q, filter, now) {
  const query = cleanName(q).toLowerCase().slice(0, 24);
  const rows = await store.searchClubs({ q: query, open: filter === 'open' }, 30);
  return { rows: rows.map(c => { roll(c, now); return summary(c, now); }) };
}
// The rankings are the same for everyone: kept for a few seconds per API instance, so players opening the
// Ranks tab at once cost one set of queries. Only the player's own club is read per request.
const BOARD_TTL = 10000, boardCache = new WeakMap();
async function board(store, u, now) {
  const wk = weekOf(now), prev = prevWeekOf(now);
  let hit = boardCache.get(store);
  if (!hit || hit.wk !== wk || now - hit.at >= BOARD_TTL || now < hit.at) {
    await settleWeek(store, prev, now);
    const [all, week, last] = await Promise.all([store.topClubs(50), store.weekClubs(wk, 50), store.read(path.week(prev))]);
    hit = { wk, at: now, all: all.map(row), weekly: week.map(row), last: last ? { week: prev, top: last.top } : null };
    boardCache.set(store, hit);
  }
  const m = await store.read(path.mem(u));
  return { week: wk, weekEnds: weekEnds(now), mine: m?.club || null, all: hit.all, weekly: hit.weekly, last: hit.last };
  function row(c) {
    // The store returns only these fields (count = number of members), not whole club documents.
    return { id: c.id, name: c.name, emblem: c.emblem, colors: c.colors, level: c.level || levelOf(c.xp || 0), xp: c.xp || 0, weekXp: c.week?.id === wk ? c.week.xp : 0,
      count: Number.isInteger(c.count) ? c.count : (c.members || []).length };
  }
}
async function people(store, u, q) {
  const query = cleanName(q).toLowerCase();
  check(query.length >= 2, 'Type at least 2 letters of a name.', 'invalid-argument');
  const rows = await store.searchPeople(query, 25);
  const seen = new Set([u]), out = [];
  for (const r of rows) if (!seen.has(r.uid)) { seen.add(r.uid); out.push({ tag: tagFor(r.uid), name: cleanName(r.name) || aliasFor(r.uid), inClub: !!r.club }); }
  return { rows: out.slice(0, 20) };
}
// A small badge for the player's Arena profile.
async function badgeFor(store, tag) {
  if (typeof tag !== 'string' || !TAG_RE.test(tag)) return null;
  const t = await store.read(path.tag(tag));
  if (!t || typeof t.uid !== 'string') return null;
  const m = await store.read(path.mem(t.uid));
  if (!m || !m.club) return null;
  const c = await store.read(path.club(m.club));
  if (!active(c) || !c.members.some(x => x.uid === t.uid)) return null;
  return { id: c.id, name: c.name, emblem: c.emblem, colors: c.colors, level: c.level || 1, role: roleOf(c, t.uid) };
}

// ---- membership helpers -----------------------------------------------------------
function validIdentity(d, level, c = null) {
  const out = {};
  if (!c || d.name !== undefined) out.name = cleanClubName(d.name);
  if (!c || d.desc !== undefined) out.desc = cleanDesc(d.desc);
  if (!c || d.emblem !== undefined) {
    check(Number.isInteger(d.emblem) && d.emblem >= 0 && d.emblem < EMBLEMS, 'Choose an emblem.', 'invalid-argument');
    check(EMBLEM_LEVEL(d.emblem) <= level, 'This emblem unlocks at club level ' + EMBLEM_LEVEL(d.emblem) + '.');
    out.emblem = d.emblem;
  }
  if (!c || d.colors !== undefined) {
    check(Array.isArray(d.colors) && d.colors.length === 2 && d.colors.every(x => Number.isInteger(x) && x >= 0 && x < COLORS), 'Choose two colours.', 'invalid-argument');
    for (const x of d.colors) check(COLOR_LEVEL(x) <= level, 'This colour unlocks at club level ' + COLOR_LEVEL(x) + '.');
    out.colors = [...d.colors];
  }
  if (!c || d.public !== undefined) { check(typeof d.public === 'boolean', 'Choose who can join.', 'invalid-argument'); out.public = d.public; }
  return out;
}
const card = c => ({ id: c.id, name: c.name, emblem: c.emblem, colors: c.colors, level: c.level || 1, public: !!c.public });
async function resolveTag(tx, tag) {
  check(typeof tag === 'string' && TAG_RE.test(tag), 'Player not found.', 'invalid-argument');
  const r = await tx.get(path.tag(tag));
  check(r && typeof r.uid === 'string', 'Player not found.');
  return r.uid;
}
function addMember(tx, c, u, m, now, role = 'member') {
  check(c.members.length < slotsFor(c.level || 1), 'This club is full.');
  check(!(c.bans || []).some(x => x.uid === u), 'You can’t join this club.');
  c.members.push({ uid: u, tag: m.tag, name: m.name, role, joined: now, xp: 0 });
  c.stats = c.stats || {};
  c.stats.peak = Math.max(c.stats.peak || 0, c.members.length);
  c.requests = c.requests.filter(x => x.uid !== u);
  c.invites = c.invites.filter(x => x.uid !== u);
  m.club = c.id; m.role = role; m.joined = now;
  m.invites = m.invites.filter(x => x.club.id !== c.id);
  m.requests = [];
  m.stats.joined = 1;
}
// A player who joined a club no longer waits for an answer from the others.
async function withdrawRequests(tx, u, reqs, keep) {
  for (const r of reqs) {
    if (r.club.id === keep) continue;
    const o = await tx.get(path.club(r.club.id));
    if (o && (o.requests || []).some(x => x.uid === u)) { o.requests = o.requests.filter(x => x.uid !== u); tx.set(path.club(o.id), o); }
  }
}
async function dropMember(tx, c, u, now) {
  c.members = c.members.filter(x => x.uid !== u);
  delete c.muted[u];
  const m = await tx.get(path.mem(u));
  if (m && m.club === c.id) { m.club = null; m.role = null; m.left = now; tx.set(path.mem(u), m); }
}
async function disband(tx, c, now, by) {
  c.status = 'disbanded'; c.disbanded = now; c.disbandedBy = by;
  for (const x of c.members) {
    const m = await tx.get(path.mem(x.uid));
    if (m && m.club === c.id) { m.club = null; m.role = null; m.left = now; tx.set(path.mem(x.uid), m); }
  }
  for (const x of c.invites) {
    const m = await tx.get(path.mem(x.uid));
    if (m) { m.invites = (m.invites || []).filter(i => i.club.id !== c.id); tx.set(path.mem(x.uid), m); }
  }
  for (const x of c.requests) {
    const m = await tx.get(path.mem(x.uid));
    if (m) { m.requests = (m.requests || []).filter(i => i.club.id !== c.id); tx.set(path.mem(x.uid), m); }
  }
  c.members = []; c.invites = []; c.requests = [];
  const key = c.name.toLowerCase(), n = await tx.get(path.name(key));
  if (n && n.club === c.id) tx.set(path.name(key), { club: null });
  tx.set(path.club(c.id), c);
}
async function myClub(tx, m, now) {
  check(m.club, 'You are not in a club.');
  const c = await tx.get(path.club(m.club));
  check(active(c), 'This club no longer exists.');
  return roll(c, now);
}

// ---- contributions ------------------------------------------------------------------
// One counted event (a finished match or a solved puzzle) for player u in club c.
function credit(c, u, ev, day, today, thisWeek, now, tx = null) {
  c.stats = c.stats || {};
  let xp = 0;
  if (ev.k === 'p') { c.stats.puzzles = (c.stats.puzzles || 0) + 1; xp += XP.puzzle; }
  else {
    c.stats.matches = (c.stats.matches || 0) + 1; xp += XP.match;
    if (ev.win) { c.stats.wins = (c.stats.wins || 0) + 1; xp += XP.win; }
  }
  const periods = [];
  if (day === today) periods.push(c.quests.day);
  if (weekOf(Date.parse(day + 'T12:00:00Z')) === thisWeek) periods.push(c.quests.week);
  for (const x of periods) for (const q of x.list) {
    let hit = false;
    if (ev.k === 'p') hit = q.metric === 'puzzles';
    else if (q.metric === 'matches') hit = true;
    else if (q.metric === 'wins') hit = ev.win;
    else if (q.metric === 'game') hit = ev.g === q.game;
    else if (q.metric === 'gameWins') hit = ev.win && ev.g === q.game;
    else if (q.metric === 'arena') hit = !!ev.arena;
    else if (q.metric === 'variety') {
      q.games = q.games || [];
      hit = !q.games.includes(ev.g) && q.games.length < 20;
      if (hit) q.games.push(ev.g);
    }
    if (!hit || q.done) continue;
    q.progress++;
    q.by[u] = (q.by[u] || 0) + 1;
    if (q.progress >= q.target) {
      q.done = true; q.doneAt = now;
      c.stats.quests = (c.stats.quests || 0) + 1;
      xp += q.xp;
      notifyQuest(tx, c, u, x, q);
    }
  }
  addXp(c, xp, u);
}
// Count a batch of events for u. Each event: {i: id, k: 'm'|'p', g: game, w: 0|1, d: 'YYYY-MM-DD'}.
async function contribute(tx, u, m, d, now) {
  const evs = Array.isArray(d.e) ? d.e : [];
  check(evs.length <= 80, 'Too many results at once.', 'invalid-argument');
  // Every call writes the member document: a batch every 15 s at most, an empty check every few seconds.
  if (evs.length) { check(now - (m.lastContribute || 0) >= 15000, 'Please wait a moment.', 'resource-exhausted'); m.lastContribute = now; }
  else probe(m, now);
  if (!m.club) return { counted: 0, club: null };
  const c = await tx.get(path.club(m.club));
  if (!active(c) || !c.members.some(x => x.uid === u)) return { counted: 0, club: null };
  roll(c, now);
  const today = dayOf(now), yesterday = dayOf(now - 86400000), thisWeek = weekOf(now), joinedDay = dayOf(m.joined || 0);
  const days = {};
  let counted = 0;
  for (const e of evs) {
    if (!e || typeof e !== 'object') continue;
    const id = typeof e.i === 'string' && e.i.length >= 3 && e.i.length <= 100 ? e.i : null;
    const k = e.k === 'p' ? 'p' : e.k === 'm' ? 'm' : null;
    const g = k === 'p' ? 'puzzle' : gameOf(e.g);
    const day = typeof e.d === 'string' && DAY_RE.test(e.d) ? e.d : null;
    if (!id || !k || !g || !day || (day !== today && day !== yesterday) || day < joinedDay) continue;
    const doc = days[day] || (days[day] = (await tx.get(path.day(u, day))) || { ids: [], m: 0, w: 0, p: 0 });
    if (doc.ids.includes(id)) continue;
    if (k === 'p' ? doc.p >= CAPS.p : doc.m >= CAPS.m) continue;
    let win = k === 'm' && (e.w === 1 || e.w === true);
    if (win && (NO_DECISION.has(g) || doc.w >= CAPS.w)) win = false;
    doc.ids.push(id);
    if (k === 'p') doc.p++; else { doc.m++; if (win) doc.w++; }
    credit(c, u, { k, g, win }, day, today, thisWeek, now, tx);
    counted++;
  }
  for (const [day, doc] of Object.entries(days)) tx.set(path.day(u, day), doc);
  if (counted) tx.set(path.club(c.id), c);
  return { counted, club: c.id };
}
// Arena matches are counted by the server when they finish (arena/service.cjs
// finalize). Friend matches are not, so two club mates cannot farm each other.
async function creditArena(tx, u, game, won, matchId, now) {
  const m = await tx.get(path.mem(u));
  if (!m || !m.club) return false;
  const c = await tx.get(path.club(m.club));
  if (!active(c) || !c.members.some(x => x.uid === u)) return false;
  roll(c, now);
  const day = dayOf(now), id = 'arena:' + matchId, g = ARENA_GROUP(game);
  const doc = (await tx.get(path.day(u, day))) || { ids: [], m: 0, w: 0, p: 0 };
  if (doc.ids.includes(id) || doc.m >= CAPS.m) return false;
  const win = !!won && doc.w < CAPS.w && !NO_DECISION.has(g);
  doc.ids.push(id); doc.m++; if (win) doc.w++;
  credit(c, u, { k: 'm', g, win, arena: true }, day, day, weekOf(now), now, tx);
  tx.set(path.day(u, day), doc);
  tx.set(path.club(c.id), c);
  return true;
}

// ---- the operations ---------------------------------------------------------------------
async function dispatch(store, u, op, d = {}, now = Date.now()) {
  check(typeof u === 'string' && u.length > 0 && u.length <= 128 && !u.includes('/'), 'Sign in first.', 'unauthenticated');
  check(d && typeof d === 'object' && !Array.isArray(d), 'Invalid request.', 'invalid-argument');
  if (op === 'report') return report(store, u, d, now);
  if (op === 'chat') return chatPost(store, u, d, now);
  if (op === 'chatDelete') return chatDelete(store, u, d, now);
  return store.transaction(async tx => {
    const m = await member(tx, u, d, now);
    const save = () => tx.set(path.mem(u), m);
    if (op === 'contribute') { const r = await contribute(tx, u, m, d, now); save(); return { ...r, stats: m.stats }; }
    if (op === 'sync') { probe(m, now); save(); return { club: m.club, stats: m.stats }; }
    touch(m, now);
    if (op === 'create') {
      check(!m.club, 'Leave your club before you create a new one.');
      check(now - (m.lastCreate || 0) >= 10 * 60000, 'You created a club a moment ago. Try again in a few minutes.', 'resource-exhausted');
      const idn = validIdentity(d, 1);
      const key = idn.name.toLowerCase(), taken = await tx.get(path.name(key));
      check(!taken || !taken.club, 'A club with this name already exists.');
      const id = crypto.randomUUID(), pending = [...m.requests];
      const c = { id, ...idn, status: 'active', created: now, owner: u, xp: 0, level: 1, members: [], requests: [], invites: [], bans: [], muted: {}, stats: {} };
      addMember(tx, c, u, m, now, 'owner');
      roll(c, now);
      await withdrawRequests(tx, u, pending, id);
      tx.set(path.name(key), { club: id });
      tx.set(path.club(id), c);
      m.lastCreate = now; save();
      return { ok: true, id };
    }
    if (op === 'join') {
      check(typeof d.id === 'string' && UUID.test(d.id), 'Club not found.', 'invalid-argument');
      check(!m.club, 'Leave your club before you join another one.');
      const c = await tx.get(path.club(d.id));
      check(active(c), 'This club no longer exists.');
      roll(c, now);
      check(!(c.bans || []).some(x => x.uid === u), 'You can’t join this club.');
      const invited = c.invites.some(x => x.uid === u);
      if (c.public || invited) {
        const pending = [...m.requests];
        addMember(tx, c, u, m, now);
        await withdrawRequests(tx, u, pending, c.id);
        tx.set(path.club(c.id), c); save();
        return { ok: true, joined: true };
      }
      check(!m.requests.some(x => x.club.id === c.id), 'You already asked to join. The club’s leaders will answer soon.');
      check(m.requests.length < MAX_MY_REQUESTS, 'You can ask to join up to 5 clubs at a time.');
      check(c.requests.length < MAX_CLUB_REQUESTS, 'This club has too many requests right now. Try again later.');
      check(c.members.length < slotsFor(c.level || 1), 'This club is full.');
      c.requests.push({ uid: u, tag: m.tag, name: m.name, at: now, expires: now + REQUEST_TTL });
      m.requests.push({ club: card(c), at: now, expires: now + REQUEST_TTL });
      for (const x of c.members) if (x.role === 'owner' || x.role === 'moderator') notify(tx, x.uid, 'club', 'req:' + c.id + ':' + u, { t: 'clubRequest', club: c.id, clubName: c.name, from: u, name: m.name }, 15, 3600);
      tx.set(path.club(c.id), c); save();
      return { ok: true, requested: true };
    }
    if (op === 'cancelRequest') {
      check(typeof d.id === 'string' && UUID.test(d.id), 'Club not found.', 'invalid-argument');
      m.requests = m.requests.filter(x => x.club.id !== d.id);
      const c = await tx.get(path.club(d.id));
      if (c) { c.requests = (c.requests || []).filter(x => x.uid !== u); tx.set(path.club(c.id), c); }
      save();
      return { ok: true };
    }
    if (op === 'answerInvite') {
      check(typeof d.id === 'string' && UUID.test(d.id), 'Club not found.', 'invalid-argument');
      const inv = m.invites.find(x => x.club.id === d.id);
      check(inv, 'This invitation has expired.');
      m.invites = m.invites.filter(x => x.club.id !== d.id);
      const c = await tx.get(path.club(d.id));
      if (!active(c)) { save(); return { ok: false, gone: true }; }
      roll(c, now);
      if (d.accept !== true) { c.invites = c.invites.filter(x => x.uid !== u); tx.set(path.club(c.id), c); save(); return { ok: true }; }
      check(!m.club, 'Leave your club before you join another one.');
      check(c.invites.some(x => x.uid === u), 'This invitation has expired.');
      const pending = [...m.requests];
      addMember(tx, c, u, m, now);
      await withdrawRequests(tx, u, pending, c.id);
      tx.set(path.club(c.id), c); save();
      return { ok: true, joined: true };
    }
    if (op === 'claimPodium') {
      const week = prevWeekOf(now);
      check(d.week === week, 'This competition has no prize to claim now.');
      const r = await tx.get(path.week(week));
      check(r, 'Results are not ready yet. Try again in a moment.');
      const mine = r.top.find(t => (r.members[t.id] || []).includes(u));
      check(mine, 'Only members who earned club XP for a top 3 club that week win a prize.');
      check(!m.claimed.includes('p:' + week), 'Already claimed.');
      const coins = PODIUM_COINS[mine.place - 1];
      tx.reward(u, coins, [], 'Club podium #' + mine.place, 'club-podium:' + week + ':' + mine.id + ':' + u);
      m.claimed = [...m.claimed, 'p:' + week].slice(-80);
      m.stats.podiums++;
      save();
      return { ok: true, coins, stats: m.stats };
    }
    // Everything below acts on the player's own club.
    const c = await myClub(tx, m, now);
    const mine = c.members.find(x => x.uid === u);
    check(mine, 'You are not in a club.');
    if (mine.name !== m.name) mine.name = m.name;
    const owner = mine.role === 'owner', mod = owner || mine.role === 'moderator';
    const done = (out = { ok: true }) => { tx.set(path.club(c.id), c); save(); return out; };
    const target = async () => {
      const t = await resolveTag(tx, d.tag);
      check(t !== u, 'That’s you.');
      return t;
    };
    if (op === 'claimQuest') {
      check(d.period === 'day' || d.period === 'week', 'Invalid quest.', 'invalid-argument');
      const x = c.quests[d.period], q = x.list.find(y => y.id === d.id);
      check(q, 'Quest not found.', 'invalid-argument');
      check(q.done, 'The club has not finished this quest yet.');
      check((q.by[u] || 0) > 0, 'Help with this quest to earn its reward.');
      const key = 'q:' + d.period + ':' + x.id + ':' + q.id;
      check(!m.claimed.includes(key), 'Already claimed.');
      tx.reward(u, q.coins, [], 'Club quest', 'club-quest:' + d.period + ':' + x.id + ':' + q.id + ':' + u);
      m.claimed = [...m.claimed, key].slice(-80);
      m.stats.quests++;
      return done({ ok: true, coins: q.coins, stats: m.stats });
    }
    if (op === 'leave') {
      if (owner) {
        check(c.members.length === 1, 'Give the club to another member before you leave.');
        await disband(tx, c, now, u);
        m.club = null; m.role = null; save();
        return { ok: true, disbanded: true };
      }
      c.members = c.members.filter(x => x.uid !== u);
      delete c.muted[u];
      m.club = null; m.role = null; m.left = now;
      return done();
    }
    if (op === 'disband') {
      check(owner, 'Only the owner can close the club.', 'permission-denied');
      check(typeof d.confirm === 'string' && d.confirm.trim().toLowerCase() === c.name.toLowerCase(), 'Type the club name to confirm.', 'invalid-argument');
      await disband(tx, c, now, u);
      m.club = null; m.role = null; save();
      return { ok: true };
    }
    if (op === 'edit') {
      check(mod, 'Only the club’s leaders can change it.', 'permission-denied');
      if (!owner) check(['name', 'emblem', 'colors', 'public'].every(k => d[k] === undefined), 'Moderators can change the description only.', 'permission-denied');
      const fields = owner ? { name: d.name, desc: d.desc, emblem: d.emblem, colors: d.colors, public: d.public } : { desc: d.desc };
      const idn = validIdentity(fields, c.level || 1, c);
      if (idn.name && idn.name !== c.name) {
        const key = idn.name.toLowerCase(), oldKey = c.name.toLowerCase();
        if (key !== oldKey) {
          const taken = await tx.get(path.name(key));
          check(!taken || !taken.club || taken.club === c.id, 'A club with this name already exists.');
          tx.set(path.name(oldKey), { club: null });
          tx.set(path.name(key), { club: c.id });
        }
      }
      Object.assign(c, idn);
      return done();
    }
    if (op === 'invite') {
      check(mod, 'Only the club’s leaders can invite players.', 'permission-denied');
      const t = await target();
      check(!(c.bans || []).some(x => x.uid === t), 'This player is banned from the club. Unban them first.');
      check(!c.members.some(x => x.uid === t), 'Already a member.');
      check(c.invites.length < MAX_CLUB_INVITES, 'Too many open invitations. Cancel some first.');
      check(c.members.length < slotsFor(c.level || 1), 'This club is full.');
      const tm = await member(tx, t, null, now);
      const arena = await tx.get(path.arena(t));
      // A player who blocked you never sees your invitations; you are not told.
      if (!blockedBy(arena, u)) {
        c.invites = c.invites.filter(x => x.uid !== t);
        c.invites.push({ uid: t, tag: tm.tag, name: tm.name, by: u, at: now, expires: now + INVITE_TTL });
        tm.invites = tm.invites.filter(x => x.club.id !== c.id).slice(-(MAX_MY_INVITES - 1));
        tm.invites.push({ club: card(c), by: u, byName: m.name, at: now, expires: now + INVITE_TTL });
        tx.set(path.mem(t), tm);
        notify(tx, t, 'club', 'inv:' + c.id, { t: 'clubInvite', club: c.id, clubName: c.name, name: m.name }, 15, 3600);
      }
      return done();
    }
    if (op === 'cancelInvite') {
      check(mod, 'Only the club’s leaders can do that.', 'permission-denied');
      const t = await resolveTag(tx, d.tag);
      c.invites = c.invites.filter(x => x.uid !== t);
      const tm = await tx.get(path.mem(t));
      if (tm) { tm.invites = (tm.invites || []).filter(x => x.club.id !== c.id); tx.set(path.mem(t), tm); }
      return done();
    }
    if (op === 'respond') {
      check(mod, 'Only the club’s leaders can answer requests.', 'permission-denied');
      const t = await resolveTag(tx, d.tag);
      const req = c.requests.find(x => x.uid === t);
      check(req, 'This request has expired.');
      c.requests = c.requests.filter(x => x.uid !== t);
      const tm = await member(tx, t, null, now);
      tm.requests = tm.requests.filter(x => x.club.id !== c.id);
      if (d.accept === true && tm.club) { tx.set(path.mem(t), tm); return done({ ok: true, joined: false, elsewhere: true }); }
      if (d.accept === true) {
        const pending = [...tm.requests];
        addMember(tx, c, t, tm, now);
        await withdrawRequests(tx, t, pending, c.id);
        notify(tx, t, 'club', 'in:' + c.id, { t: 'clubAccepted', club: c.id, clubName: c.name });
      }
      tx.set(path.mem(t), tm);
      return done({ ok: true, joined: d.accept === true });
    }
    if (op === 'kick' || op === 'ban') {
      check(mod, 'Only the club’s leaders can remove members.', 'permission-denied');
      const t = await target(), role = roleOf(c, t);
      if (role) check(owner ? role !== 'owner' : role === 'member', 'You can’t remove this member.', 'permission-denied');
      check(role || op === 'ban', 'Not a member.');
      if (role) await dropMember(tx, c, t, now);
      if (op === 'ban') {
        c.bans = (c.bans || []).filter(x => x.uid !== t);
        check(c.bans.length < MAX_BANS, 'The ban list is full.');
        const tm = await member(tx, t, null, now);
        c.bans.push({ uid: t, tag: tagFor(t), name: tm.name, at: now, by: u });
        c.requests = c.requests.filter(x => x.uid !== t);
        c.invites = c.invites.filter(x => x.uid !== t);
      }
      return done();
    }
    if (op === 'unban') {
      check(mod, 'Only the club’s leaders can do that.', 'permission-denied');
      check(typeof d.tag === 'string' && TAG_RE.test(d.tag), 'Player not found.', 'invalid-argument');
      c.bans = (c.bans || []).filter(x => x.tag !== d.tag);
      return done();
    }
    if (op === 'role') {
      check(owner, 'Only the owner can change roles.', 'permission-denied');
      check(d.role === 'moderator' || d.role === 'member', 'Choose a role.', 'invalid-argument');
      const t = await target(), x = c.members.find(y => y.uid === t);
      check(x, 'Not a member.');
      if (d.role === 'moderator') check(c.members.filter(y => y.role === 'moderator').length < MAX_MODS || x.role === 'moderator', 'A club can have up to 6 moderators.');
      x.role = d.role;
      const tm = await tx.get(path.mem(t));
      if (tm) { tm.role = d.role; tx.set(path.mem(t), tm); }
      return done();
    }
    if (op === 'transfer') {
      check(owner, 'Only the owner can give the club away.', 'permission-denied');
      const t = await target(), x = c.members.find(y => y.uid === t);
      check(x, 'Not a member.');
      // The old owner becomes a moderator, or a member when the club already has its 6 moderators.
      x.role = 'owner'; // a moderator who becomes the owner frees a moderator place first
      const role = c.members.filter(y => y.role === 'moderator').length < MAX_MODS ? 'moderator' : 'member';
      mine.role = role; c.owner = t; m.role = role;
      const tm = await tx.get(path.mem(t));
      if (tm) { tm.role = 'owner'; tx.set(path.mem(t), tm); }
      return done();
    }
    if (op === 'mute') {
      check(mod, 'Only the club’s leaders can mute members.', 'permission-denied');
      check(MUTES.includes(d.minutes), 'Choose how long.', 'invalid-argument');
      const t = await target(), role = roleOf(c, t);
      check(role, 'Not a member.');
      check(owner ? role !== 'owner' : role === 'member', 'You can’t mute this member.', 'permission-denied');
      if (d.minutes) c.muted[t] = now + d.minutes * 60000; else delete c.muted[t];
      return done();
    }
    fail('Unknown request.', 'invalid-argument');
  });
}

// ---- chat ------------------------------------------------------------------------------
const room = id => 'club:' + id;
async function memberOf(store, u, now) {
  const m = await store.read(path.mem(u));
  check(m && m.club, 'Join a club to use its chat.', 'permission-denied');
  const c = await store.read(path.club(m.club));
  check(active(c) && c.members.some(x => x.uid === u), 'Join a club to use its chat.', 'permission-denied');
  return { m, c: roll(c, now) };
}
async function chatList(store, u, now) {
  const { c } = await memberOf(store, u, now), blocked = await blockSet(store, u), mod = isMod(c, u);
  const rows = await store.chatList(room(c.id), 60);
  return { club: c.id, rows: rows.filter(r => !blocked.has(r.uid)).slice(-50)
    .map(r => ({ id: r.id, name: r.name, tag: r.tag, text: r.text, at: r.at, mine: r.uid === u, role: roleOf(c, r.uid) })), mod };
}
async function chatPost(store, u, d, now) {
  const { m, c } = await memberOf(store, u, now);
  check(!(c.muted[u] > now), 'A club leader muted you for a while.', 'permission-denied');
  const msg = cleanText(d.text);
  check(!msg.error, msg.error, 'invalid-argument');
  const recent = await store.chatRecent(u);
  check(!recent.busy && recent.n < 8, 'You’re sending messages too fast. Wait a moment.', 'resource-exhausted');
  const r = await store.chatPost(room(c.id), u, String(m.name || aliasFor(u)).slice(0, 40), tagFor(u), msg.text);
  return { id: r.id, name: r.name, tag: r.tag, text: r.text, at: r.at, mine: true };
}
async function chatDelete(store, u, d, now) {
  const { c } = await memberOf(store, u, now);
  check(Number.isSafeInteger(d.id) && d.id > 0, 'Message not found.', 'invalid-argument');
  const r = await store.chatGet(room(c.id), d.id);
  check(r, 'Message not found.');
  check(r.uid === u || isMod(c, u), 'Only the club’s leaders can delete messages.', 'permission-denied');
  await store.chatDelete(room(c.id), d.id);
  return { ok: true };
}

// ---- reports and moderation ------------------------------------------------------------------
async function report(store, u, d, now) {
  check(['club', 'member', 'message'].includes(d.kind), 'Choose what to report.', 'invalid-argument');
  check(REASONS.includes(d.reason), 'Choose a reason.', 'invalid-argument');
  check(typeof d.club === 'string' && UUID.test(d.club), 'Club not found.', 'invalid-argument');
  const note = d.note ? cleanText(String(d.note)).text || '' : '';
  const c = await store.read(path.club(d.club));
  check(active(c), 'This club no longer exists.');
  check((await store.reportCount(u, now - 86400000)) < 10, 'You sent many reports today. Thank you — we’ll review them.', 'resource-exhausted');
  const row = { reporter: u, club_id: c.id, kind: d.kind, reason: d.reason, note: note.slice(0, 200), excerpt: '', target_uid: null, target_tag: null, target_name: null, message_id: null };
  if (d.kind === 'club') row.excerpt = (c.name + ' — ' + (c.desc || '')).slice(0, 400);
  else if (d.kind === 'member') {
    check(typeof d.tag === 'string' && TAG_RE.test(d.tag), 'Player not found.', 'invalid-argument');
    const x = c.members.find(y => y.tag === d.tag);
    check(x, 'Player not found.');
    check(x.uid !== u, 'That’s you.');
    Object.assign(row, { target_uid: x.uid, target_tag: x.tag, target_name: x.name, excerpt: x.name });
  } else {
    check(Number.isSafeInteger(d.id) && d.id > 0, 'Message not found.', 'invalid-argument');
    check(c.members.some(x => x.uid === u), 'Only members can report chat messages.', 'permission-denied');
    const msg = await store.chatGet(room(c.id), d.id);
    check(msg, 'Message not found.');
    check(msg.uid !== u, 'That’s your own message.');
    Object.assign(row, { target_uid: msg.uid, target_tag: msg.tag, target_name: msg.name, message_id: d.id, excerpt: msg.text.slice(0, 400) });
  }
  const id = await store.report(row);
  return { ok: true, already: !id };
}
async function adminReports(store, status) {
  const rows = await store.reports(status === 'closed' ? 'closed' : 'open', 100);
  const clubs = {};
  for (const r of rows) if (r.club_id && !(r.club_id in clubs)) clubs[r.club_id] = await store.read(path.club(r.club_id));
  return { rows: rows.map(r => {
    const c = clubs[r.club_id];
    return { id: r.id, at: r.at, kind: r.kind, reason: r.reason, note: r.note, excerpt: r.excerpt, status: r.status, action: r.action,
      target: r.target_name ? { tag: r.target_tag, name: r.target_name } : null, message: r.message_id,
      club: c ? { id: c.id, name: c.name, desc: c.desc || '', emblem: c.emblem, colors: c.colors, status: c.status || 'active', count: c.members.length } : null };
  }) };
}
async function adminAction(store, admin, id, d, now) {
  check(Number.isSafeInteger(id) && id > 0, 'Report not found.', 'invalid-argument');
  const r = await store.reportGet(id);
  check(r, 'Report not found.');
  const a = d.action;
  check(['dismiss', 'clearDesc', 'rename', 'removeMessage', 'disband', 'kick'].includes(a), 'Choose an action.', 'invalid-argument');
  if (a !== 'dismiss' && a !== 'removeMessage') {
    await store.transaction(async tx => {
      const c = await tx.get(path.club(r.club_id));
      check(active(c), 'This club no longer exists.');
      roll(c, now);
      if (a === 'clearDesc') c.desc = '';
      if (a === 'rename') {
        const name = cleanClubName(d.name), key = name.toLowerCase(), oldKey = c.name.toLowerCase();
        if (key !== oldKey) {
          const taken = await tx.get(path.name(key));
          check(!taken || !taken.club, 'A club with this name already exists.');
          tx.set(path.name(oldKey), { club: null });
          tx.set(path.name(key), { club: c.id });
        }
        c.name = name;
      }
      if (a === 'kick') {
        check(r.target_uid && c.members.some(x => x.uid === r.target_uid), 'This player is no longer in the club.');
        check(roleOf(c, r.target_uid) !== 'owner', 'Rename or close the club instead; the owner can’t be removed.');
        await dropMember(tx, c, r.target_uid, now);
      }
      c.moderated = [...(c.moderated || []), { a, at: now }].slice(-20);
      if (a === 'disband') await disband(tx, c, now, 'admin');
      else tx.set(path.club(c.id), c);
    });
  }
  if (a === 'removeMessage') {
    check(r.message_id, 'This report is not about a message.');
    await store.chatDelete(room(r.club_id), Number(r.message_id));
  }
  await store.reportResolve(id, a === 'dismiss' ? 'dismissed' : 'actioned', a, admin);
  return { ok: true };
}

module.exports = {
  dispatch, home, view, list, board, people, badgeFor, chatList, chatPost, chatDelete, report, adminReports, adminAction,
  creditArena, settleWeek, publicView, memberView, roll, quests, levelOf, slotsFor, tagFor, dayOf, weekOf, prevWeekOf, weekEnds,
  path, LEVELS, CAPS, XP, GAMES, gameOf, MAX_MEMBERS, MAX_MODS, EMBLEMS, COLORS, EMBLEM_LEVEL, COLOR_LEVEL, PODIUM_COINS, PODIUM_XP, REASONS, NO_DECISION,
};

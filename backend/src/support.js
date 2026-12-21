'use strict';
// 7.4 support center: feedback and bug reports from players, answered by the
// team in admin.html (db/migrations/022_support.sql).
//
// Who owns a report: a signed-in player's reports belong to their account; a
// guest's belong to a random key that only their device knows (we store its
// SHA-256). A signed-in player also sees the guest reports sent earlier from
// the same device. A report sent while signed in is never tied to the device,
// so a shared phone does not show one player's reports to the next.
//
// Spam protection: a hidden form field that people never fill in, text checks
// (letters, no links to other sites, no email addresses or phone numbers, no
// copy-paste floods), duplicates refused, per-reporter limits kept in the
// database, per-address limits kept in memory (addresses are never stored), and
// a cap on guest reports for the whole server so a flood cannot fill the table.
const crypto = require('node:crypto');
const { HttpError } = require('./errors');
const { tagFor } = require('../arena/service.cjs');

const KINDS = ['bug', 'feedback'];
const CATEGORIES = ['games', 'online', 'account', 'shop', 'coach', 'app', 'other'];
const INFO_KEYS = ['app', 'browser', 'os', 'device', 'screen', 'page', 'lang', 'mode'];
const MIN_TEXT = 10, MAX_TEXT = 2000, MAX_MESSAGES = 40;
const LIMITS = {
  perHour: 3, perDay: 8, open: 5,             // new reports per reporter
  repliesPerDay: 30, replyGapSeconds: 5,      // player follow-ups per reporter
  playerRun: 5,                               // follow-ups in a row before the team answers
  guestFlood: 100,                            // guest reports in 10 minutes, whole server
  ipReportsPerHour: 6, ipRepliesPerHour: 60,  // in memory, per address
};
const KEEP_CLOSED_DAYS = 180;

const OWN_SITE = /^(?:[a-z0-9-]+\.)*(?:carduniverse\.app)$/i;
const URL_LIKE = /\b(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?:[/:?#][^\s]*)?/gi;
const TLD = /\.(?:com|net|org|io|gg|ru|xyz|app|me|co|ly|tk|tv|info|biz|link|site|online|club|top|uk|de|fr|cz|sk|pl|us|es|it|pt|ua|by|kz|cn|in|br|eu|shop|store|live|pro|vip|win|bet|casino|ru\.com)$/i;
const SOCIAL = /\b(?:discord(?:\.gg)?|t\.me|telegram|whatsapp|snapchat|instagram|onlyfans)\b/i;
const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
const PHONE = /(?:\+\d[\d\s().-]{7,}\d)|(?:\b\d{3}[\s.-]\d{3}[\s.-]\d{4}\b)|(?:\b\d{10,}\b)/;

const bad = msg => new HttpError(400, 'invalid-argument', msg);
const tooMany = msg => new HttpError(429, 'resource-exhausted', msg);
const sha = s => crypto.createHash('sha256').update(s).digest('hex');

// Plain text from a player or an administrator: no control characters (new
// lines are kept, at most two in a row), trimmed. Returns { text } or { error }.
function cleanText(raw, { team = false } = {}) {
  if (typeof raw !== 'string') return { error: 'Write a few words first.' };
  let s = raw.normalize('NFKC')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, ' ')
    .replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!s) return { error: 'Write a few words first.' };
  if (s.length > MAX_TEXT) return { error: 'Keep it under ' + MAX_TEXT + ' characters.' };
  if (team) return { text: s };
  if (s.length < MIN_TEXT || (s.match(/\p{L}/gu) || []).length < 3) return { error: 'Tell us a little more (at least 10 characters).' };
  if (/(.)\1{29,}/su.test(s)) return { error: 'Write your message in your own words.' };
  if (EMAIL.test(s)) return { error: 'Please leave out email addresses. We answer here, in the app.' };
  if (PHONE.test(s)) return { error: 'Please leave out phone numbers. We answer here, in the app.' };
  if (SOCIAL.test(s)) return { error: 'Links and social accounts can’t be included. Describe where it happened instead.' };
  for (const m of s.matchAll(URL_LIKE)) {
    const host = m[1];
    if ((/^https?:\/\//i.test(m[0]) || TLD.test(host)) && !OWN_SITE.test(host)) return { error: 'Links and social accounts can’t be included. Describe where it happened instead.' };
  }
  return { text: s };
}

// Optional device info. Only known keys, short plain strings.
function cleanInfo(raw) {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== 'object' || Array.isArray(raw)) throw bad('Invalid device info.');
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!INFO_KEYS.includes(k)) throw bad('Invalid device info.');
    if (typeof v !== 'string' || v.length > 60 || /[\u0000-\u001f\u007f<>]/.test(v)) throw bad('Invalid device info.');
    if (k === 'page' && v && !/^[a-z0-9-]{1,40}\.html(#[a-z0-9-]{1,30})?$/.test(v)) throw bad('Invalid device info.');
    if (v.trim()) out[k] = v.trim();
  }
  return out;
}

const deviceKey = v => {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string' || !/^[0-9a-f]{64}$/.test(v)) throw bad('Invalid device key.');
  return sha('cu-support:' + v);
};

// Per-address limits live in memory only, so addresses are never stored.
function memoryLimiter() {
  const hits = new Map();
  setInterval(() => hits.clear(), 3600 * 1000).unref();
  return (key, max) => { const n = (hits.get(key) || 0) + 1; hits.set(key, n); return n <= max; };
}

function createSupport(db, { push = true } = {}) {
  const ipLimit = memoryLimiter();
  const when = d => (d ? new Date(d).getTime() : 0);
  const messageOut = m => ({ id: Number(m.id), at: when(m.at), team: m.from_team, text: m.body });
  const reportOut = (r, messages) => ({
    id: Number(r.id), kind: r.kind, category: r.category, info: r.info, status: r.status, waiting: r.waiting,
    unread: r.player_unread, createdAt: when(r.created_at), updatedAt: when(r.updated_at),
    closedAt: when(r.closed_at), closedBy: r.closed_by || null, messages: messages.map(messageOut),
  });

  // Reports this player may see: their account's, and this device's guest reports.
  const owner = (uid, device) => {
    if (uid && device) return { sql: '(uid = $1 or (uid is null and device = $2))', args: [uid, device] };
    if (uid) return { sql: 'uid = $1', args: [uid] };
    if (device) return { sql: '(uid is null and device = $1)', args: [device] };
    throw new HttpError(401, 'unauthenticated', 'Sign in, or open the support center from this device.');
  };
  // Everything one reporter sent: an account, or a device's guest reports. `p` is a table alias.
  const reporterOf = (uid, device, p = '') => uid ? { sql: p + 'uid = $1', args: [uid] } : { sql: `(${p}uid is null and ${p}device = $1)`, args: [device] };

  async function messagesFor(c, ids) {
    if (!ids.length) return new Map();
    const rows = (await c.query('select * from cu.support_messages where report_id = any($1::bigint[]) order by id', [ids])).rows;
    const by = new Map(ids.map(id => [String(id), []]));
    for (const m of rows) by.get(String(m.report_id))?.push(m);
    return by;
  }

  async function ownReport(c, uid, device, id, lock = false) {
    const o = owner(uid, device);
    const r = (await c.query(`select * from cu.support_reports where id = $${o.args.length + 1} and ${o.sql}${lock ? ' for update' : ''}`, [...o.args, id])).rows[0];
    if (!r) throw new HttpError(404, 'not-found', 'This report was not found.');
    return r;
  }

  return {
    LIMITS, cleanText, cleanInfo,

    // A new report. Returns the report with its first message.
    async create({ uid, ip, body }) {
      const b = body || {};
      // The hidden "website" field: only bots fill it in. Answer as if it worked.
      if (typeof b.website === 'string' && b.website.trim()) return { ok: true, report: null };
      if (!KINDS.includes(b.kind)) throw bad('Choose bug report or feedback.');
      if (!CATEGORIES.includes(b.category)) throw bad('Choose what it is about.');
      const device = deviceKey(b.device);
      if (!uid && !device) throw bad('Invalid device key.');
      const info = cleanInfo(b.info);
      const t = cleanText(b.text);
      if (t.error) throw bad(t.error);
      if (!ipLimit('r:' + ip, LIMITS.ipReportsPerHour)) throw tooMany('You’ve sent a lot of reports. Try again in an hour.');
      const key = sha(t.text.toLowerCase().replace(/\s+/g, ' '));
      return db.arena(async c => {
        const who = reporterOf(uid, device);
        // One reporter at a time, so two quick taps cannot both pass the limits.
        await c.query('select pg_advisory_xact_lock(hashtext($1))', ['support:' + (uid || device)]);
        const n = (await c.query(
          `select count(*) filter (where created_at > now() - interval '1 hour')::int as hour,
                  count(*) filter (where created_at > now() - interval '1 day')::int as day,
                  count(*) filter (where status = 'open')::int as open,
                  coalesce(bool_or(body_key = $${who.args.length + 1} and created_at > now() - interval '7 days'), false) as dup
             from cu.support_reports where ${who.sql}`, [...who.args, key])).rows[0];
        if (n.dup) throw new HttpError(409, 'cu/duplicate', 'You already sent this report. You’ll find it under My reports.');
        if (n.open >= LIMITS.open) throw tooMany('You have ' + LIMITS.open + ' open reports. Close one you no longer need, or wait for a reply.');
        if (n.hour >= LIMITS.perHour) throw tooMany('You’ve sent a lot of reports. Try again in an hour.');
        if (n.day >= LIMITS.perDay) throw tooMany('You’ve sent a lot of reports today. Try again tomorrow.');
        if (!uid) {
          const flood = (await c.query("select count(*)::int as n from cu.support_reports where uid is null and created_at > now() - interval '10 minutes'")).rows[0].n;
          if (flood >= LIMITS.guestFlood) throw tooMany('Support is very busy right now. Try again later, or sign in to send your report.');
        }
        const r = (await c.query(
          `insert into cu.support_reports(uid, device, kind, category, info, body_key) values ($1, $2, $3, $4, $5::jsonb, $6) returning *`,
          [uid || null, uid ? null : device, b.kind, b.category, JSON.stringify(info), key])).rows[0];
        const m = (await c.query('insert into cu.support_messages(report_id, body) values ($1, $2) returning *', [r.id, t.text])).rows[0];
        if (crypto.randomInt(0, 50) === 0) await c.query("delete from cu.support_reports where status = 'closed' and closed_at < now() - make_interval(days => $1)", [KEEP_CLOSED_DAYS]);
        return { ok: true, report: reportOut(r, [m]) };
      });
    },

    // The player's reports, newest first, with their conversations.
    async list({ uid, body }) {
      const device = deviceKey((body || {}).device);
      const o = owner(uid, device);
      return db.arena(async c => {
        const rows = (await c.query(`select * from cu.support_reports where ${o.sql} order by id desc limit 30`, o.args)).rows;
        const msgs = await messagesFor(c, rows.map(r => r.id));
        const out = rows.map(r => reportOut(r, msgs.get(String(r.id)) || []));
        return { rows: out, unread: out.filter(r => r.unread).length };
      });
    },

    // How many reports have a team reply the player has not opened (for badges).
    async unread({ uid, body }) {
      const device = deviceKey((body || {}).device);
      const o = owner(uid, device);
      const n = await db.arena(c => c.query(`select count(*)::int as n from cu.support_reports where player_unread and ${o.sql}`, o.args)).then(r => r.rows[0].n);
      return { unread: n };
    },

    async seen({ uid, id, body }) {
      const device = deviceKey((body || {}).device);
      await db.arena(async c => {
        const r = await ownReport(c, uid, device, id);
        if (r.player_unread) await c.query('update cu.support_reports set player_unread = false where id = $1', [r.id]);
      });
      return { ok: true };
    },

    // A follow-up from the player on their own open report.
    async reply({ uid, ip, id, body }) {
      const b = body || {};
      const device = deviceKey(b.device);
      const t = cleanText(b.text);
      if (t.error) throw bad(t.error);
      if (!ipLimit('m:' + ip, LIMITS.ipRepliesPerHour)) throw tooMany('You’re sending messages too fast. Try again later.');
      return db.arena(async c => {
        const r = await ownReport(c, uid, device, id, true);
        if (r.status !== 'open') throw new HttpError(400, 'failed-precondition', 'This report is closed. Send a new report if you still need help.');
        const who = reporterOf(r.uid, r.device, 's.');
        const recent = (await c.query(
          `select count(*) filter (where m.at > now() - interval '1 day')::int as day,
                  coalesce(max(m.at) > now() - make_interval(secs => $${who.args.length + 1}), false) as busy
             from cu.support_messages m join cu.support_reports s on s.id = m.report_id
            where not m.from_team and ${who.sql}`, [...who.args, LIMITS.replyGapSeconds])).rows[0];
        if (recent.busy) throw tooMany('You’re sending messages too fast. Wait a moment.');
        if (recent.day >= LIMITS.repliesPerDay) throw tooMany('You’ve sent a lot of messages today. Try again tomorrow.');
        const thread = (await c.query('select from_team from cu.support_messages where report_id = $1 order by id desc limit $2', [r.id, MAX_MESSAGES])).rows;
        if (thread.length >= MAX_MESSAGES) throw tooMany('This conversation is full. Send a new report if you still need help.');
        let run = 0;
        for (const m of thread) { if (m.from_team) break; run++; }
        if (run >= LIMITS.playerRun) throw tooMany('Please wait for the team to reply before you add more.');
        const m = (await c.query('insert into cu.support_messages(report_id, body) values ($1, $2) returning *', [r.id, t.text])).rows[0];
        const u = (await c.query("update cu.support_reports set waiting = 'team', player_unread = false, updated_at = now() where id = $1 returning *", [r.id])).rows[0];
        const all = await messagesFor(c, [r.id]);
        return { ok: true, report: reportOut(u, all.get(String(r.id)) || [m]) };
      });
    },

    // The player marks their report as solved.
    async close({ uid, id, body }) {
      const device = deviceKey((body || {}).device);
      return db.arena(async c => {
        const r = await ownReport(c, uid, device, id, true);
        if (r.status === 'open') await c.query("update cu.support_reports set status = 'closed', closed_by = 'player', closed_at = now(), player_unread = false, updated_at = now() where id = $1", [r.id]);
        return { ok: true };
      });
    },

    // ---- administrators (the caller checks cu.is_admin() first) ----------------
    // view: 'waiting' (open, the team has the next word), 'answered' (open,
    // waiting for the player) or 'closed'.
    async adminList(view) {
      const where = view === 'closed' ? "status = 'closed'" : view === 'answered' ? "status = 'open' and waiting = 'player'" : "status = 'open' and waiting = 'team'";
      return db.arena(async c => {
        const rows = (await c.query(`select * from cu.support_reports where ${where} order by updated_at ${view === 'waiting' ? 'asc' : 'desc'} limit 100`)).rows;
        const msgs = await messagesFor(c, rows.map(r => r.id));
        const counts = (await c.query(
          `select coalesce(uid, device) as who, count(*)::int as n from cu.support_reports
            where coalesce(uid, device) = any($1::text[]) group by 1`, [[...new Set(rows.map(r => r.uid || r.device))]])).rows;
        const per = new Map(counts.map(x => [x.who, x.n]));
        const totals = (await c.query(
          `select count(*) filter (where status = 'open' and waiting = 'team')::int as waiting,
                  count(*) filter (where status = 'open' and waiting = 'player')::int as answered
             from cu.support_reports where status = 'open'`)).rows[0];
        return {
          totals,
          rows: rows.map(r => ({
            ...reportOut(r, msgs.get(String(r.id)) || []),
            messages: (msgs.get(String(r.id)) || []).map(m => ({ ...messageOut(m), admin: m.admin || null })),
            reporter: { signedIn: !!r.uid, tag: r.uid ? tagFor(r.uid) : null, reports: per.get(r.uid || r.device) || 1 },
          })),
        };
      });
    },

    // action: reply (text), close (optional text), reopen, delete.
    async adminAction(admin, id, body) {
      const b = body || {};
      if (!['reply', 'close', 'reopen', 'delete'].includes(b.action)) throw bad('Unknown action.');
      let text = null;
      if (b.action === 'reply' || (b.action === 'close' && typeof b.text === 'string' && b.text.trim())) {
        const t = cleanText(b.text, { team: true });
        if (t.error) throw bad(t.error);
        text = t.text;
      }
      return db.arena(async c => {
        const r = (await c.query('select * from cu.support_reports where id = $1 for update', [id])).rows[0];
        if (!r) throw new HttpError(404, 'not-found', 'This report was not found.');
        if (b.action === 'delete') { await c.query('delete from cu.support_reports where id = $1', [id]); return { ok: true }; }
        if (text) await c.query('insert into cu.support_messages(report_id, from_team, admin, body) values ($1, true, $2, $3)', [id, String(admin || '').slice(0, 200), text]);
        if (b.action === 'reply') await c.query("update cu.support_reports set status = 'open', waiting = 'player', player_unread = true, closed_at = null, closed_by = null, updated_at = now() where id = $1", [id]);
        if (b.action === 'close') await c.query("update cu.support_reports set status = 'closed', closed_by = 'team', closed_at = now(), player_unread = player_unread or $2, updated_at = now() where id = $1", [id, !!text]);
        if (b.action === 'reopen') await c.query("update cu.support_reports set status = 'open', waiting = 'team', closed_at = null, closed_by = null, updated_at = now() where id = $1", [id]);
        // A phone notification for a signed-in player who turned on message
        // notifications, if the reply is still unread a minute later (src/push.js).
        if (text && r.uid && push) await c.query("select cu.push_queue($1, 'messages', $2, $3::jsonb, 60, 60)", [r.uid, 'support:' + id, JSON.stringify({ t: 'support', id: Number(id) })]);
        return { ok: true };
      });
    },
  };
}

module.exports = { createSupport, cleanText, cleanInfo, LIMITS, KINDS, CATEGORIES };

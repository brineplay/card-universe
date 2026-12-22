'use strict';
// Arena chat: the lobby room ('lobby') and one room per table (the match id).
// Players and spectators of public tables can write in a table's room; friend
// matches are private to their two players. Messages are short plain text:
// links, email addresses and phone numbers are refused, so strangers cannot
// pull each other off the site, and common swear words are masked.
const crypto = require('node:crypto');
const { HttpError } = require('./errors');
const { chatAllowed, nameOf, tagFor, path } = require('../arena/service.cjs');

const MAX_LENGTH = 200, PAGE = 40, KEEP_HOURS = 48;
const ROOM = /^(lobby|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

const LINK = /(https?:\/\/|www\.|\b[a-z0-9-]{2,}(\.|\s?\(dot\)\s?|\s?\[dot\]\s?)(com|net|org|io|gg|ru|xyz|app|me|co|ly|tk|tv|info|biz|link|site|online|club|top|uk|de|fr|cz|sk|pl|us)\b|discord|t\.me\/|telegram|whatsapp|snapchat|instagram|tiktok)/i;
const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
const PHONE = /(\d[\s().-]*){7,}/;
const SWEARS = ['fuck', 'shit', 'bitch', 'cunt', 'asshole', 'bastard', 'dickhead', 'slut', 'whore', 'nigger', 'nigga', 'faggot', 'retard', 'motherfucker', 'wanker', 'twat'];
const SWEAR = new RegExp('\\b(' + SWEARS.join('|') + ')(s|es|ed|ing|er|ers|y|ty|head|heads)?\\b', 'gi');

// Clean one message, or say why it cannot be sent. Private messages use the
// same rules (src/direct-messages.js).
function clean(text) {
  if (typeof text !== 'string') return { error: 'Type a message first.' };
  let s = text.normalize('NFKC').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return { error: 'Type a message first.' };
  if (s.length > MAX_LENGTH) return { error: 'Messages can be up to ' + MAX_LENGTH + ' characters.' };
  if (LINK.test(s) || EMAIL.test(s)) return { error: 'Links, emails and social accounts can’t be shared in chat.' };
  if (PHONE.test(s)) return { error: 'Phone numbers can’t be shared in chat.' };
  s = s.replace(SWEAR, w => w[0] + '*'.repeat(w.length - 1));
  return { text: s };
}

// Quick reactions at a table. Stored with the table's chat, marked with a
// control character that typed messages can never contain (clean() removes it).
const EMOTES = ['gg', 'lol', 'wow', 'nice', 'oops', 'think', 'angry', 'love', 'hi', 'thanks'];
const EMOTE_MARK = '\u0001emote:';
// 7.6: administrators' names start with this shield in chat. A player's own name can't start with it
// (service.cjs cleanName removes a leading shield), so a row whose name starts with it is an administrator's.
const ADMIN_MARK = '\u{1F6E1} ';

function createArenaChat(db, arenaStore) {
  const out = (r, uid) => {
    const base = { id: Number(r.id), name: r.name, tag: r.tag, at: new Date(r.at).getTime(), mine: r.uid === uid, ...(r.name.startsWith(ADMIN_MARK) ? { admin: true } : {}) };
    return r.body.startsWith(EMOTE_MARK) ? { ...base, emote: r.body.slice(EMOTE_MARK.length), text: '' } : { ...base, text: r.body };
  };

  async function room(uid, id) {
    if (typeof id !== 'string' || !ROOM.test(id)) throw new HttpError(400, 'invalid-argument', 'Invalid chat room.');
    if (!(await chatAllowed(arenaStore, uid, id))) throw new HttpError(403, 'permission-denied', 'This table’s chat is private.');
    return id;
  }

  return {
    // 7.6 moderation: an administrator removes one chat message.
    async remove(id) {
      if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(400, 'invalid-argument', 'Invalid message.');
      const r = await db.arena(c => c.query('delete from cu.arena_chat where id = $1 returning room', [id]));
      return { ok: true, removed: r.rowCount };
    },
    // 7.6: a short notice in a table's chat, written under the administrator's name (an administrator watching
    // a table with every hand shown says so to the players there).
    async notice(uid, id, text) {
      if (typeof id !== 'string' || !ROOM.test(id)) return null;
      const player = await arenaStore.read(path.p(uid));
      const name = (ADMIN_MARK + String(nameOf(uid, player))).slice(0, 40);
      return db.arena(c => c.query('insert into cu.arena_chat(room, uid, name, tag, body) values ($1, $2, $3, $4, $5)', [id, uid, name, tagFor(uid), String(text).slice(0, 200)]));
    },
    async emote(uid, id, key) {
      if (typeof id !== 'string' || !ROOM.test(id) || id === 'lobby') throw new HttpError(400, 'invalid-argument', 'Invalid table.');
      if (!EMOTES.includes(key)) throw new HttpError(400, 'invalid-argument', 'Choose a reaction.');
      const match = await arenaStore.read(path.m(id));
      if (!match || !match.players.includes(uid)) throw new HttpError(403, 'permission-denied', 'Only players at this table can react.');
      const player = await arenaStore.read(path.p(uid));
      const name = String(nameOf(uid, player)).slice(0, 40);
      return db.arena(async c => {
        // At most one reaction every 1.5 seconds and eight a minute per player.
        const recent = (await c.query(
          `select count(*)::int as n, coalesce(max(at) > now() - interval '1.5 seconds', false) as busy
             from cu.arena_chat where uid = $1 and room = $2 and at > now() - interval '1 minute' and body like $3`, [uid, id, EMOTE_MARK + '%'])).rows[0];
        if (recent.busy || recent.n >= 8) throw new HttpError(429, 'resource-exhausted', 'Easy there! Wait a moment before reacting again.');
        const row = (await c.query(
          'insert into cu.arena_chat(room, uid, name, tag, body) values ($1, $2, $3, $4, $5) returning id, uid, name, tag, body, at',
          [id, uid, name, tagFor(uid), EMOTE_MARK + key])).rows[0];
        return out(row, uid);
      });
    },

    async list(uid, id) {
      await room(uid, id);
      const rows = await db.arena(c => c.query(
        `select id, uid, name, tag, body, at from cu.arena_chat
          where room = $1 and at > now() - make_interval(hours => $2) order by id desc limit $3`, [id, KEEP_HOURS, PAGE]));
      return { room: id, rows: rows.rows.reverse().map(r => out(r, uid)) };
    },

    // opts.admin: the sender is an administrator (cu.admins); their name carries the admin shield.
    async post(uid, id, text, opts = {}) {
      await room(uid, id);
      const msg = clean(text);
      if (msg.error) throw new HttpError(400, 'invalid-argument', msg.error);
      const player = await arenaStore.read(path.p(uid));
      if (!player) throw new HttpError(400, 'failed-precondition', 'Open Arena first.');
      // 7.6: a player muted by an administrator can read but not write until the mute ends.
      if (player.muted && player.muted.until > Date.now()) {
        throw new HttpError(403, 'permission-denied', 'An administrator muted you in Arena chat until ' + new Date(player.muted.until).toISOString().slice(0, 16).replace('T', ' ') + ' UTC.');
      }
      const name = ((opts.admin ? ADMIN_MARK : '') + String(nameOf(uid, player))).slice(0, 40);
      return db.arena(async c => {
        // At most one message a second and eight every 20 seconds per player.
        const recent = (await c.query(
          `select count(*)::int as n, coalesce(max(at) > now() - interval '1 second', false) as busy
             from cu.arena_chat where uid = $1 and at > now() - interval '20 seconds'`, [uid])).rows[0];
        if (recent.busy || recent.n >= 8) throw new HttpError(429, 'resource-exhausted', 'You’re sending messages too fast. Wait a moment.');
        const row = (await c.query(
          'insert into cu.arena_chat(room, uid, name, tag, body) values ($1, $2, $3, $4, $5) returning id, uid, name, tag, body, at',
          [id, uid, name, tagFor(uid), msg.text])).rows[0];
        // Now and then, drop messages older than two days.
        if (crypto.randomInt(0, 50) === 0) await c.query('delete from cu.arena_chat where at < now() - make_interval(hours => $1)', [KEEP_HOURS]);
        return out(row, uid);
      });
    },
  };
}

module.exports = { createArenaChat, clean, MAX_LENGTH, EMOTES, ADMIN_MARK };

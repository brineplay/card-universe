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

function createArenaChat(db, arenaStore) {
  const out = (r, uid) => ({ id: Number(r.id), name: r.name, tag: r.tag, text: r.body, at: new Date(r.at).getTime(), mine: r.uid === uid });

  async function room(uid, id) {
    if (typeof id !== 'string' || !ROOM.test(id)) throw new HttpError(400, 'invalid-argument', 'Invalid chat room.');
    if (!(await chatAllowed(arenaStore, uid, id))) throw new HttpError(403, 'permission-denied', 'This table’s chat is private.');
    return id;
  }

  return {
    async list(uid, id) {
      await room(uid, id);
      const rows = await db.arena(c => c.query(
        `select id, uid, name, tag, body, at from cu.arena_chat
          where room = $1 and at > now() - make_interval(hours => $2) order by id desc limit $3`, [id, KEEP_HOURS, PAGE]));
      return { room: id, rows: rows.rows.reverse().map(r => out(r, uid)) };
    },

    async post(uid, id, text) {
      await room(uid, id);
      const msg = clean(text);
      if (msg.error) throw new HttpError(400, 'invalid-argument', msg.error);
      const player = await arenaStore.read(path.p(uid));
      if (!player) throw new HttpError(400, 'failed-precondition', 'Open Arena first.');
      const name = String(nameOf(uid, player)).slice(0, 40);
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

module.exports = { createArenaChat, clean, MAX_LENGTH };

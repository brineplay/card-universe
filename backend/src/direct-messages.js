'use strict';
// Private messages between two Arena players. A player is addressed by their
// public tag (the same opaque id Arena chat uses), never by account id or
// email. Before every read and send the Arena service decides what this player
// may do (arena/service.cjs messagePeer): a block in either direction, or a
// "friends only" setting, stops new messages. Text goes through the Arena chat
// filter: no links, emails, social accounts or phone numbers, swear words
// masked. Messages are kept for 30 days.
const crypto = require('node:crypto');
const { HttpError } = require('./errors');
const { clean } = require('./arena-chat');
const { messagePeer, nameOf, tagFor, blockedBy, path } = require('../arena/service.cjs');

const PAGE = 60, KEEP_DAYS = 30, CONVERSATIONS = 50, NEW_PEOPLE_PER_DAY = 30;
// A replay sent to a friend: a control character typed text can never contain (clean() removes it),
// then the share token, the game and a short label ("comeback", "best", "game").
const REPLAY_MARK = '\u0001replay:', REPLAY_RE = /^\u0001replay:([A-Za-z0-9]{12}):([a-z0-9-]{2,32}):([a-z]{1,12})$/;
const replayOf = body => { const m = REPLAY_RE.exec(body || ''); return m ? { share: m[1], game: m[2], kind: m[3] } : null; };
const previewOf = body => (replayOf(body) ? '🎬 Replay' : body);
const ARENA_ERRORS = { 'invalid-argument': 400, 'failed-precondition': 400, 'permission-denied': 403, 'resource-exhausted': 429 };

// Arena service errors (plain Errors with a code) become HTTP errors.
const arenaCall = async fn => {
  try { return await fn(); }
  catch (e) { if (ARENA_ERRORS[e.code]) throw new HttpError(ARENA_ERRORS[e.code], e.code, e.message); throw e; }
};

function createDirectMessages(db, arenaStore) {
  const out = (r, uid) => { const rp = replayOf(r.body); return { id: Number(r.id), text: rp ? '' : r.body, ...(rp ? { replay: rp } : {}), at: new Date(r.at).getTime(), mine: r.from_uid === uid }; };
  const peerOut = p => ({ tag: p.tag, name: p.name, friend: p.friend, blocked: p.blocked, requested: p.requested, asked: p.asked, canSend: p.canSend, reason: p.reason });

  return {
    // Everyone this player has talked to in the last 30 days, newest first,
    // with the last message and how many are unread.
    async conversations(uid) {
      const me = await arenaStore.read(path.p(uid));
      if (!me) return { rows: [], unread: 0 };
      const { last, unread } = await db.arena(async c => ({
        last: (await c.query(
          `select distinct on (pair) pair, id, from_uid, to_uid, body, at from cu.direct_messages
            where (from_uid = $1 or to_uid = $1) and at > now() - make_interval(days => $2)
            order by pair, id desc`, [uid, KEEP_DAYS])).rows,
        unread: (await c.query(
          `select from_uid, count(*)::int as n from cu.direct_messages
            where to_uid = $1 and read_at is null and at > now() - make_interval(days => $2) group by from_uid`, [uid, KEEP_DAYS])).rows,
      }));
      const counts = new Map(unread.map(r => [r.from_uid, r.n]));
      last.sort((a, b) => Number(b.id) - Number(a.id));
      const rows = [];
      for (const r of last.slice(0, CONVERSATIONS)) {
        const peer = r.from_uid === uid ? r.to_uid : r.from_uid;
        const other = await arenaStore.read(path.p(peer));
        rows.push({
          tag: tagFor(peer), name: nameOf(peer, other), friend: me.friends.some(x => x.uid === peer), blocked: blockedBy(me, peer),
          last: out(r, uid), unread: blockedBy(me, peer) ? 0 : counts.get(peer) || 0,
        });
      }
      return { rows, unread: rows.reduce((n, r) => n + r.unread, 0) };
    },

    // One conversation; reading it marks the other player's messages as read.
    async thread(uid, tag) {
      const peer = await arenaCall(() => messagePeer(arenaStore, uid, tag));
      const rows = await db.arena(async c => {
        const r = await c.query(
          `select id, from_uid, body, at from cu.direct_messages
            where pair = case when $1::text < $2::text collate "C" then $1 || '/' || $2 else $2 || '/' || $1 end
              and at > now() - make_interval(days => $3) order by id desc limit $4`, [uid, peer.uid, KEEP_DAYS, PAGE]);
        await c.query('update cu.direct_messages set read_at = now() where to_uid = $1 and from_uid = $2 and read_at is null', [uid, peer.uid]);
        return r.rows;
      });
      return { peer: peerOut(peer), rows: rows.reverse().map(r => out(r, uid)) };
    },

    // opts.replay = {share, game, kind}: a replay card instead of text (social-api op replaySend).
    async send(uid, tag, text, opts = {}) {
      const peer = await arenaCall(() => messagePeer(arenaStore, uid, tag));
      if (!peer.canSend) throw new HttpError(403, 'permission-denied', peer.reason || 'You can’t message this player.');
      const rp = opts.replay, body = rp ? REPLAY_MARK + rp.share + ':' + rp.game + ':' + rp.kind : null;
      if (body && !REPLAY_RE.test(body)) throw new HttpError(400, 'invalid-argument', 'Invalid replay.');
      const msg = body ? { text: body } : clean(text);
      if (msg.error) throw new HttpError(400, 'invalid-argument', msg.error);
      return db.arena(async c => {
        // At most one message a second and eight every 20 seconds, and
        // conversations with at most 30 new people a day (friends don't count).
        const recent = (await c.query(
          `select count(*) filter (where at > now() - interval '20 seconds')::int as n,
                  coalesce(max(at) > now() - interval '1 second', false) as busy,
                  count(distinct to_uid)::int as people, coalesce(bool_or(to_uid = $2), false) as known
             from cu.direct_messages where from_uid = $1 and at > now() - interval '1 day'`, [uid, peer.uid])).rows[0];
        if (recent.busy || recent.n >= 8) throw new HttpError(429, 'resource-exhausted', 'You’re sending messages too fast. Wait a moment.');
        if (!peer.friend && !recent.known && recent.people >= NEW_PEOPLE_PER_DAY) throw new HttpError(429, 'resource-exhausted', 'You’ve messaged a lot of new players today. Try again tomorrow, or message your friends.');
        const row = (await c.query(
          'insert into cu.direct_messages(from_uid, to_uid, body) values ($1, $2, $3) returning id, from_uid, body, at',
          [uid, peer.uid, msg.text])).rows[0];
        // A phone notification if the message is still unread 20 seconds later (an open
        // conversation reads it first), then at most one every 45 seconds per sender (src/push.js).
        await c.query("select cu.push_queue($1, 'messages', $2, $3::jsonb, 20, 45)", [peer.uid, uid, JSON.stringify({ t: 'dm', from: uid })]);
        if (crypto.randomInt(0, 50) === 0) await c.query('delete from cu.direct_messages where at < now() - make_interval(days => $1)', [KEEP_DAYS]);
        return out(row, uid);
      });
    },
  };
}

module.exports = { createDirectMessages, KEEP_DAYS };

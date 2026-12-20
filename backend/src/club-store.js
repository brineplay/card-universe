'use strict';
// The document store of the Arena (src/arena-store.js) plus the few club
// queries clubs/service.cjs needs: leaderboards (indexed generated columns,
// top 50 only), club and player search, the report queue and club chat
// (cu.arena_chat rooms 'club:<id>'). Everything runs as cu_arena.
const crypto = require('node:crypto');

const KEEP_HOURS = 48;
const lim = (n, max) => Math.min(Math.max(1, n | 0), max);
const likeOf = q => String(q).replace(/[\\%_]/g, '\\$&');
const BOARD_ROW = `jsonb_build_object('id', id, 'name', data -> 'name', 'emblem', data -> 'emblem', 'colors', data -> 'colors',
  'level', data -> 'level', 'xp', xp, 'week', jsonb_build_object('id', week_id, 'xp', week_xp),
  'count', case when jsonb_typeof(data -> 'members') = 'array' then jsonb_array_length(data -> 'members') else 0 end)`;
const chatOut = r => ({ id: Number(r.id), uid: r.uid, name: r.name, tag: r.tag, text: r.body, at: new Date(r.at).getTime() });

function createClubStore(db, arenaStore) {
  const rows = (sql, params) => db.arena(c => c.query(sql, params).then(r => r.rows));
  return {
    read: arenaStore.read,
    transaction: arenaStore.transaction,

    // Leaderboard rows carry only what the ranking shows (not whole club documents with members and quests).
    topClubs: n => rows(`select ${BOARD_ROW} as data from cu.clubs where active order by xp desc, id limit $1`, [lim(n, 50)]).then(r => r.map(x => x.data)),
    weekClubs: (week, n) => rows(`select ${BOARD_ROW} as data from cu.clubs where active and week_id = $1 and week_xp > 0 order by week_xp desc, id limit $2`,
      [week, lim(n, 50)]).then(r => r.map(x => x.data)),
    // Final standings of a finished week: clubs that have not rolled over yet
    // still hold that week in week_*, the others in prev_week_*.
    weekFinal: (week, n) => rows(
      `select id, xp from (
         select id, week_xp as xp from cu.clubs where active and week_id = $1 and week_xp > 0
         union all
         select id, prev_week_xp from cu.clubs where active and prev_week_id = $1 and prev_week_xp > 0) x
        order by xp desc, id limit $2`, [week, lim(n, 10)]).then(r => r.map(x => ({ id: x.id, xp: Number(x.xp) }))),
    searchClubs: ({ q = '', open = false }, n) => rows(
      `select data from cu.clubs where active and ($1 = '' or name_key like $2 escape '\\') and (not $3 or is_public)
        order by (name_key = $1) desc, xp desc, id limit $4`, [q, '%' + likeOf(q) + '%', !!open, lim(n, 50)]).then(r => r.map(x => x.data)),
    // Players by name: Arena players and players who opened Clubs.
    searchPeople: (q, n) => rows(
      `select uid, name, club from (
         select uid, coalesce(nullif(data ->> 'name', ''), data ->> 'alias', '') as name, null::text as club, updated_at from cu.online_players
         union all
         select uid, data ->> 'name', club_id, updated_at from cu.club_members) x
        where lower(name) like $1 escape '\\'
        order by (lower(name) = $2) desc, (lower(name) like $3 escape '\\') desc, (club is not null) desc, updated_at desc limit $4`,
      ['%' + likeOf(q) + '%', String(q), likeOf(q) + '%', lim(n, 50)]),

    // ---- reports -------------------------------------------------------------
    async report(r) {
      try {
        const x = await rows(
          `insert into cu.club_reports(reporter, club_id, kind, target_uid, target_tag, target_name, message_id, excerpt, reason, note)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id`,
          [r.reporter, r.club_id, r.kind, r.target_uid, r.target_tag, r.target_name, r.message_id, r.excerpt, r.reason, r.note]);
        return Number(x[0].id);
      } catch (e) { if (e.code === '23505') return null; throw e; }
    },
    reportCount: (uid, since) => rows('select count(*)::int as n from cu.club_reports where reporter = $1 and at > to_timestamp($2 / 1000.0)', [uid, since]).then(r => r[0].n),
    reports: (status, n) => rows(
      `select * from cu.club_reports where ${status === 'open' ? "status = 'open'" : "status <> 'open'"} order by id desc limit $1`, [lim(n, 200)])
      .then(r => r.map(x => ({ ...x, id: Number(x.id), message_id: x.message_id === null ? null : Number(x.message_id), at: new Date(x.at).getTime() }))),
    reportGet: id => rows('select * from cu.club_reports where id = $1', [id]).then(r => r[0] ? { ...r[0], id: Number(r[0].id) } : null),
    // Closing a report also closes the other open reports about the same thing.
    reportResolve: (id, status, action, by) => db.arena(async c => {
      const r = (await c.query('select club_id, kind, target_uid, message_id from cu.club_reports where id = $1', [id])).rows[0];
      if (!r) return 0;
      const sameTarget = action === 'dismiss' ? 'id = $1' : `(id = $1 or (status = 'open' and club_id = $5 and kind = $6
        and coalesce(target_uid, '') = coalesce($7, '') and coalesce(message_id, 0) = coalesce($8, 0)))`;
      const args = [id, status, action, by].concat(action === 'dismiss' ? [] : [r.club_id, r.kind, r.target_uid, r.message_id]);
      return (await c.query(`update cu.club_reports set status = $2, action = $3, resolved_by = $4, resolved_at = now() where ${sameTarget}`, args)).rowCount;
    }),

    // ---- chat --------------------------------------------------------------------
    chatList: (room, n) => rows(
      `select id, uid, name, tag, body, at from cu.arena_chat where room = $1 and at > now() - make_interval(hours => $2) order by id desc limit $3`,
      [room, KEEP_HOURS, lim(n, 100)]).then(r => r.reverse().map(chatOut)),
    chatRecent: uid => rows(
      `select count(*)::int as n, coalesce(max(at) > now() - interval '1 second', false) as busy
         from cu.arena_chat where uid = $1 and at > now() - interval '20 seconds'`, [uid]).then(r => r[0]),
    chatPost: (room, uid, name, tag, body) => db.arena(async c => {
      const row = (await c.query('insert into cu.arena_chat(room, uid, name, tag, body) values ($1, $2, $3, $4, $5) returning id, uid, name, tag, body, at',
        [room, uid, name, tag, body])).rows[0];
      if (crypto.randomInt(0, 50) === 0) {
        await c.query('delete from cu.arena_chat where at < now() - make_interval(hours => $1)', [KEEP_HOURS]);
        await c.query("delete from cu.club_days where day < to_char(now() - interval '9 days', 'YYYY-MM-DD')");
      }
      return chatOut(row);
    }),
    chatGet: (room, id) => rows('select id, uid, name, tag, body, at from cu.arena_chat where room = $1 and id = $2', [room, id]).then(r => r[0] ? chatOut(r[0]) : null),
    chatDelete: (room, id) => db.arena(c => c.query('delete from cu.arena_chat where room = $1 and id = $2', [room, id])).then(r => r.rowCount),
  };
}

module.exports = { createClubStore };

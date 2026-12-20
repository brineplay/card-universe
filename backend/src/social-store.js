'use strict';
// Card Universe 7.3 — the few social queries (all as cu_arena, each a single
// round trip): a player's social profile, what the friends screen needs about
// up to 80 players at once, recent opponents and replay lists.
const ts = (d) => (d ? new Date(d).getTime() : null);

function createSocialStore(db) {
  const rows = (sql, params) => db.arena((c) => c.query(sql, params).then((r) => r.rows));
  return {
    async profile(uid) {
      const r = (await rows('select data, last_seen from cu.social_profiles where uid = $1', [uid]))[0];
      return r ? { ...r.data, lastSeen: ts(r.last_seen) } : {};
    },
    // Read-modify-write of one profile under a row lock. fn(data) returns the new data, or null to keep it.
    updateProfile(uid, fn) {
      return db.arena(async (c) => {
        await c.query('insert into cu.social_profiles(uid) values ($1) on conflict (uid) do nothing', [uid]);
        const cur = (await c.query('select data from cu.social_profiles where uid = $1 for update', [uid])).rows[0].data || {};
        const next = fn(JSON.parse(JSON.stringify(cur)));
        if (!next) return cur;
        await c.query('update cu.social_profiles set data = $2::jsonb, updated_at = now() where uid = $1', [uid, JSON.stringify(next)]);
        return next;
      });
    },
    // Arena documents, social profiles and clubs of a set of players.
    people(uids) {
      if (!uids.length) return { docs: new Map(), profiles: new Map(), clubs: new Map() };
      return db.arena(async (c) => {
        // One connection runs one query at a time.
        const d = await c.query('select uid, data from cu.online_players where uid = any($1::text[])', [uids]);
        const p = await c.query('select uid, data, last_seen from cu.social_profiles where uid = any($1::text[])', [uids]);
        const k = await c.query(
            `select m.uid, c.id, c.data ->> 'name' as name, c.data -> 'emblem' as emblem, c.data -> 'colors' as colors,
                    coalesce((c.data ->> 'level')::int, 1) as level,
                    (select (x ->> 'joined')::bigint from jsonb_array_elements(c.data -> 'members') x where x ->> 'uid' = m.uid limit 1) as joined
               from cu.club_members m join cu.clubs c on c.id = m.club_id
              where m.uid = any($1::text[]) and c.active`, [uids]);
        return {
          docs: new Map(d.rows.map((r) => [r.uid, r.data])),
          profiles: new Map(p.rows.map((r) => [r.uid, { data: r.data || {}, lastSeen: ts(r.last_seen) }])),
          clubs: new Map(k.rows.filter((r) => r.joined !== null).map((r) => [r.uid, { id: r.id, name: r.name, emblem: r.emblem, colors: r.colors, level: r.level, joined: Number(r.joined) }])),
        };
      });
    },
    // Unfinished matches by id: which game a friend is playing.
    matches(ids) {
      if (!ids.length) return Promise.resolve(new Map());
      return rows(
        `select id, data ->> 'game' as game, data ->> 'mode' as mode from cu.online_matches
          where id = any($1::text[]) and (data ->> 'finished') = 'false'`, [ids]).then((r) => new Map(r.map((x) => [x.id, { game: x.game, mode: x.mode }])));
    },
    // Friends' Arena wins of the last days, newest first.
    wins(uids, since) {
      if (!uids.length) return Promise.resolve([]);
      return rows(
        `select uid, data from cu.online_history where uid = any($1::text[]) and at > $2 and data ->> 'outcome' = 'win'
          order by at desc limit 30`, [uids, since]);
    },
    // The player's last Arena matches with every seat of each match (when the match is still stored).
    recent(uid) {
      return rows(
        `select h.data, m.data -> 'players' as players, m.data -> 'names' as names,
                (m.data ->> 'finished') = 'true' as finished, m.data -> 'rematch' as rematch,
                ((m.data ->> 'updated')::bigint) as updated, r.match_id is not null as replay
           from cu.online_history h
           left join cu.online_matches m on m.id = h.match_id
           left join cu.arena_replays r on r.uid = h.uid and r.match_id = h.match_id
          where h.uid = $1 order by h.at desc limit 40`, [uid]);
    },
    replays(uid) {
      return rows(`select data - 'z' as data from cu.arena_replays where uid = $1 order by at desc, match_id desc limit 20`, [uid]).then((r) => r.map((x) => x.data));
    },
    replay(uid, id) {
      return rows('select data from cu.arena_replays where uid = $1 and match_id = $2', [uid, id]).then((r) => r[0]?.data || null);
    },
  };
}

module.exports = { createSocialStore };

'use strict';
// Postgres implementation of the small document store interface the trusted
// Arena service (arena/service.cjs) was written against:
//   read(path), top(path, n), transaction(fn(tx: {get(path), set(path, data), reward(...), notify(...)}))
// plus two lists for the Arena's current matches screen:
//   queues() -> [{id, data}] every matchmaking queue
//   liveMatches(n) -> the n most recently moved unfinished matches
// and one search for finding players by name:
//   searchPlayers(q, n) -> [{uid, data}] whose Arena name contains q
// Paths are the original Firestore paths; each maps to one table and key.
// Transactions run SERIALIZABLE as cu_arena and are retried on conflicts,
// matching Firestore's optimistic transactions.

const ROUTES = [
  [/^onlinePlayers\/([^/]+)$/, 'online_players', ['uid'], true],
  [/^onlinePlayers\/([^/]+)\/views\/([^/]+)$/, 'online_player_views', ['uid', 'match_id'], true],
  [/^onlinePlayers\/([^/]+)\/history\/([^/]+)$/, 'online_history', ['uid', 'match_id'], false],
  [/^onlineSeasons\/([^/]+)\/scores\/([^/]+)$/, 'online_season_scores', ['season', 'uid'], false],
  [/^onlineSeasons\/([^/]+)\/ranked\/([^/]+)$/, 'online_season_ranked', ['season', 'uid'], false],
  [/^onlineMatches\/([^/]+)$/, 'online_matches', ['id'], true],
  [/^onlineQueues\/([^/]+)$/, 'online_queues', ['id'], false],
  [/^onlineTournaments\/([^/]+)$/, 'online_tournaments', ['id'], false],
  [/^onlineCodes\/([^/]+)$/, 'online_codes', ['id'], false],
  [/^onlineRankLimits\/([^/]+)$/, 'online_rank_limits', ['id'], false],
  [/^onlineTags\/([^/]+)$/, 'online_tags', ['id'], false],
  [/^onlineFriendLinks\/([^/]+)$/, 'online_friend_links', ['id'], false],
  [/^onlineRooms\/([^/]+)$/, 'online_rooms', ['id'], true],
  // 7.0 player clubs (clubs/service.cjs, db/migrations/015_clubs.sql)
  [/^clubs\/([^/]+)$/, 'clubs', ['id'], true],
  [/^clubNames\/([^/]+)$/, 'club_names', ['id'], false],
  [/^clubMembers\/([^/]+)$/, 'club_members', ['uid'], true],
  [/^clubDays\/([^/]+)\/([^/]+)$/, 'club_days', ['uid', 'day'], false],
  [/^clubWeeks\/([^/]+)$/, 'club_weeks', ['id'], false],
  // 7.3 monthly championships (arena/championship.cjs, db/migrations/019_championships.sql)
  [/^champs\/([^/]+)$/, 'champ_events', ['id'], true],
  [/^champEntries\/([^/]+)\/([^/]+)$/, 'champ_entries', ['champ_id', 'uid'], true],
  [/^champPlayers\/([^/]+)$/, 'champ_players', ['uid'], true],
  [/^champLimits\/([^/]+)$/, 'champ_limits', ['id'], false],
  [/^champLog\/([^/]+)$/, 'champ_log', ['id'], false],
  [/^champDisputes\/([^/]+)$/, 'champ_disputes', ['id'], true],
  // 7.3 social: finished-match replays and their share links (arena/social.cjs, db/migrations/020_social.sql)
  [/^onlineReplays\/([^/]+)\/([^/]+)$/, 'arena_replays', ['uid', 'match_id'], false],
  [/^replayShares\/([^/]+)$/, 'replay_shares', ['id'], false],
  // Predict and win, invite rewards (arena/predict.cjs, src/invites.js, db/migrations/024_predict_invite.sql)
  [/^arenaPredict\/([^/]+)$/, 'arena_predictions', ['id'], true],
  [/^predictPlayers\/([^/]+)$/, 'predict_players', ['uid'], true],
  [/^inviteOwners\/([^/]+)$/, 'invite_owners', ['uid'], true],
  [/^inviteRefs\/([^/]+)$/, 'invite_refs', ['uid'], true],
];

function route(path) {
  if (typeof path !== 'string' || path.length > 400) throw new Error('Invalid store path.');
  for (const [re, table, keys, stamped] of ROUTES) {
    const m = re.exec(path);
    if (m) return { table, keys, values: m.slice(1), stamped };
  }
  throw new Error('Unmapped store path: ' + path.split('/')[0]);
}

const where = keys => keys.map((k, i) => `${k} = $${i + 1}`).join(' and ');
const clone = x => JSON.parse(JSON.stringify(x));

async function readWith(client, path) {
  const r = route(path);
  const res = await client.query(`select data from cu.${r.table} where ${where(r.keys)}`, r.values);
  return res.rows[0] ? res.rows[0].data : null;
}

async function writeWith(client, path, data) {
  const r = route(path);
  const cols = [...r.keys, 'data'];
  const params = [...r.values, JSON.stringify(data)];
  const set = 'data = excluded.data' + (r.stamped ? ', updated_at = now()' : '');
  await client.query(
    `insert into cu.${r.table} (${cols.join(', ')}) values (${cols.map((_, i) => '$' + (i + 1) + (i === cols.length - 1 ? '::jsonb' : '')).join(', ')})
     on conflict (${r.keys.join(', ')}) do update set ${set}`, params);
}

const RETRYABLE = new Set(['40001', '40P01']);

function createArenaStore(db, { maxAttempts = 12 } = {}) {
  return {
    read: path => db.arena(c => readWith(c, path)),

    async top(path, n) {
      const m = /^onlineSeasons\/([^/]+)\/ranked$/.exec(path);
      if (!m) throw new Error('Unsupported ranking path.');
      return db.arena(c => c.query(
        'select uid, data from cu.online_season_ranked where season = $1 order by points desc, uid limit $2',
        [m[1], Math.min(Math.max(1, n | 0), 100)]).then(r => r.rows.map(x => ({ ...x.data, _uid: x.uid }))));
    },

    queues: () => db.arena(c => c.query('select id, data from cu.online_queues order by id').then(r => r.rows)),

    liveMatches: n => db.arena(c => c.query(
      "select data from cu.online_matches where (data ->> 'finished') = 'false' order by updated_at desc limit $1",
      [Math.min(Math.max(1, n | 0), 100)]).then(r => r.rows.map(x => x.data))),

    // Name search (q is already lower case). Exact names first, then names
    // that start with q, then the rest, most recently active first.
    searchPlayers(q, n) {
      const like = String(q).replace(/[\\%_]/g, '\\$&');
      return db.arena(c => c.query(
        `select uid, data from (
           select uid, data, updated_at, lower(coalesce(nullif(data ->> 'name', ''), data ->> 'alias', '')) as n from cu.online_players) x
          where n like $1 escape '\\'
          order by (n = $2) desc, (n like $3 escape '\\') desc, updated_at desc limit $4`,
        ['%' + like + '%', String(q), like + '%', Math.min(Math.max(1, n | 0), 50)]).then(r => r.rows));
    },

    async transaction(fn) {
      for (let attempt = 1; ; attempt++) {
        try {
          return await db.arena(async c => {
            const pending = new Map(), rewards = [], notices = [];
            const tx = {
              async get(p) { return pending.has(p) ? clone(pending.get(p)) : readWith(c, p); },
              set(p, d) { route(p); pending.set(p, clone(d)); },
              // Coins and items paid into a player's cloud save (season rewards,
              // tournament prizes), in the same transaction as the Arena change.
              reward(uid, coins, items, name, ref) { rewards.push([uid, coins, items, name, ref]); },
              // A phone or browser notification for a player (src/push.js), queued in the
              // same transaction, so a change that rolls back notifies nobody.
              notify(uid, topic, key, data, delay = 0, pause = 0) { notices.push([uid, topic, key, JSON.stringify(data || {}), delay, pause]); },
            };
            const result = await fn(tx);
            for (const [p, d] of pending) await writeWith(c, p, d);
            for (const r of rewards) await c.query('select cu.reward_grant($1, $2, $3::text[], $4, $5)', r);
            for (const n of notices) await c.query('select cu.push_queue($1, $2, $3, $4::jsonb, $5, $6)', n);
            return result;
          }, { isolation: 'serializable' });
        } catch (e) {
          if (!RETRYABLE.has(e.code) || attempt >= maxAttempts) throw e;
          await new Promise(r => setTimeout(r, Math.random() * 20 * attempt));
        }
      }
    },
  };
}

module.exports = { createArenaStore, route };

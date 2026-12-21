'use strict';
// The document store of the Arena (src/arena-store.js) plus the indexed
// queries the monthly championships need (arena/championship.cjs):
// standings (top N and "how many are ahead of me" from generated columns of
// cu.champ_entries), entrant counts (cached), this month's championships,
// history, the referee's report queue and audit log. Everything runs as
// cu_arena; the API turns rows into public answers without account ids.

const lim = (n, max) => Math.min(Math.max(1, n | 0), max);
const COUNT_TTL = 30000;

function createChampionshipStore(db, arenaStore) {
  const rows = (sql, params) => db.arena(c => c.query(sql, params).then(r => r.rows));
  const counts = new Map();
  return {
    read: arenaStore.read,
    transaction: arenaStore.transaction,

    champTop: (id, div, n, min) => rows(
      `select uid, data from cu.champ_entries
        where champ_id = $1 and division = $2 and not dq and counted >= $3
        order by points desc, wins desc, reached, uid limit $4`, [id, div, Math.max(0, min | 0), lim(n, 100)])
      .then(r => r.map(x => ({ uid: x.uid, ...x.data }))),
    champRank: (id, div, e) => rows(
      `select count(*)::int as n from cu.champ_entries
        where champ_id = $1 and division = $2 and not dq
          and (points > $3 or (points = $3 and (wins > $4 or (wins = $4 and reached < $5))))`,
      [id, div, e.points | 0, e.wins | 0, Number(e.reached) || 0]).then(r => r[0].n + 1),
    // Entrants per division, cached for 30 s per championship (shown on the page, not used for decisions).
    async champCounts(id) {
      const hit = counts.get(id);
      if (hit && Date.now() - hit.at < COUNT_TTL) return hit.data;
      const data = Object.fromEntries((await rows('select division, count(*)::int as n from cu.champ_entries where champ_id = $1 group by division', [id])).map(x => [x.division, x.n]));
      if (counts.size > 200) counts.clear();
      counts.set(id, { at: Date.now(), data });
      return data;
    },
    champMine: (uid, month) => rows(
      "select data from cu.champ_entries where uid = $1 and split_part(champ_id, '_', 1) = $2", [uid, month]).then(r => r.map(x => x.data)),
    champMonth: (months, all) => rows(
      `select data from cu.champ_events where month = any($1::text[]) ${all ? '' : "and status in ('qualifying', 'closed', 'finals')"} order by id`,
      [months]).then(r => r.map(x => x.data)),
    champHistory: (game, month, n) => rows(
      "select data from cu.champ_events where game = $1 and status in ('finished', 'cancelled') order by month desc limit $2",
      [game, lim(n, 24)]).then(r => r.map(x => x.data)),
    champDisputeList: (status, n) => rows(
      `select data from cu.champ_disputes where ${status === 'open' ? "status = 'open'" : "status <> 'open'"} order by at desc limit $1`,
      [lim(n, 200)]).then(r => r.map(x => x.data)),
    champLogList: (ids, n) => rows(
      'select data, at from cu.champ_log where champ_id = any($1::text[]) order by at desc limit $2',
      [ids, lim(n, 200)]).then(r => r.map(x => ({ ...x.data, at: x.data.at || new Date(x.at).getTime() }))),
    // Pair counters older than 40 days are no longer needed.
    cleanup: () => db.arena(c => c.query("delete from cu.champ_limits where day < to_char(now() - interval '40 days', 'YYYY-MM-DD')")).then(r => r.rowCount),
  };
}

module.exports = { createChampionshipStore };

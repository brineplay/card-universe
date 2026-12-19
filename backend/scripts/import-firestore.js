'use strict';
// Imports a Firestore NDJSON export (scripts/export-firestore.js) into Postgres.
//
//   DATABASE_ADMIN_URL=postgres://... node scripts/import-firestore.js exports/firestore.ndjson [--dry-run] [--force]
//
// Safe to re-run before cutover: rows are upserted and unchanged rows are left
// alone. It refuses to overwrite a cloud save that changed in Postgres after
// the last import (that would roll back a player) unless --force is given.
// Anything it cannot map is kept in cu_meta.import_quarantine, never dropped.
// Prints a report with row counts and a coin-balance reconciliation.
const fs = require('node:fs');
const readline = require('node:readline');
const { Client } = require('pg');

const revive = v => {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(revive);
  if (Object.keys(v).length === 1 && typeof v.__ts === 'string') return new Date(v.__ts);
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, revive(x)]));
};
const iso = v => (v instanceof Date ? v.toISOString() : v == null ? null : new Date(v).toISOString());

function coinsOf(items) {
  const e = Array.isArray(items) && items.find(x => x && x.k === 'cu-economy-v1');
  if (!e) return null;
  try { const s = JSON.parse(e.v); return Number.isSafeInteger(s.coins) && s.coins >= 0 ? s.coins : null; } catch { return null; }
}

const ARENA = [
  [/^onlinePlayers\/([^/]+)$/, 'online_players', ['uid']],
  [/^onlinePlayers\/([^/]+)\/views\/([^/]+)$/, 'online_player_views', ['uid', 'match_id']],
  [/^onlinePlayers\/([^/]+)\/history\/([^/]+)$/, 'online_history', ['uid', 'match_id']],
  [/^onlineSeasons\/([^/]+)\/scores\/([^/]+)$/, 'online_season_scores', ['season', 'uid']],
  [/^onlineSeasons\/([^/]+)\/ranked\/([^/]+)$/, 'online_season_ranked', ['season', 'uid']],
  [/^onlineMatches\/([^/]+)$/, 'online_matches', ['id']],
  [/^onlineQueues\/([^/]+)$/, 'online_queues', ['id']],
  [/^onlineTournaments\/([^/]+)$/, 'online_tournaments', ['id']],
  [/^onlineCodes\/([^/]+)$/, 'online_codes', ['id']],
  [/^onlineRankLimits\/([^/]+)$/, 'online_rank_limits', ['id']],
];

async function importFirestore({ adminUrl, file, dryRun = false, force = false, log = console.log }) {
  const client = new Client({ connectionString: adminUrl });
  await client.connect();
  const report = { counts: {}, quarantined: [], skippedNewer: [], coin: { sourceTotal: 0, importedTotal: 0, mismatches: [] }, legacyMirrorDiffers: 0 };
  const bump = k => { report.counts[k] = (report.counts[k] || 0) + 1; };
  const sourceCoins = new Map();
  try {
    await client.query('begin');
    await client.query('set local role cu_owner');
    const quarantine = async (p, data, reason) => {
      report.quarantined.push({ path: p, reason });
      await client.query(`insert into cu_meta.import_quarantine(path, data, reason) values ($1, $2::jsonb, $3)
        on conflict (path) do update set data = excluded.data, reason = excluded.reason, imported_at = now()`, [p, JSON.stringify(data), reason]);
    };

    const lines = readline.createInterface({ input: fs.createReadStream(file, 'utf8'), crlfDelay: Infinity });
    for await (const line of lines) {
      if (!line.trim()) continue;
      const { path: p, data: raw } = JSON.parse(line);
      const d = revive(raw);
      let m;
      try {
        await client.query('savepoint doc');
        if ((m = /^players\/([^/]+)$/.exec(p))) {
          const uid = m[1];
          if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid) || d.version !== 1 || !Array.isArray(d.items)) { await quarantine(p, raw, 'unsupported player save'); }
          else {
            const ok = (await client.query('select cu.items_shape_ok($1::jsonb) ok', [JSON.stringify(d.items)])).rows[0].ok;
            if (!ok) await quarantine(p, raw, 'save items failed structural validation');
            else {
              const savedAt = iso(d.savedAt) || new Date().toISOString();
              const prior = (await client.query(
                `select s.saved_at, i.source_saved_at from cu.player_saves s left join cu_meta.import_saves i using (uid) where s.uid = $1`, [uid])).rows[0];
              if (prior && !force && (!prior.source_saved_at || new Date(prior.saved_at) > new Date(prior.source_saved_at))) {
                report.skippedNewer.push(uid);
              } else {
                await client.query(
                  `insert into cu.player_saves(uid, version, items, saved_at, last_gift) values ($1, 1, $2::jsonb, $3, $4)
                   on conflict (uid) do update set items = excluded.items, saved_at = excluded.saved_at, last_gift = excluded.last_gift
                   where cu.player_saves.items is distinct from excluded.items or cu.player_saves.last_gift is distinct from excluded.last_gift`,
                  [uid, JSON.stringify(d.items), savedAt, typeof d.lastGift === 'string' ? d.lastGift.slice(0, 180) : null]);
                await client.query(`insert into cu_meta.import_saves(uid, source_saved_at) values ($1, $2)
                  on conflict (uid) do update set source_saved_at = excluded.source_saved_at, imported_at = now()`, [uid, savedAt]);
                bump('player_saves');
              }
              const coins = coinsOf(d.items);
              sourceCoins.set(uid, coins);
              if (coins !== null) report.coin.sourceTotal += coins;
              if (Number.isInteger(d.coinBalance) && d.coinBalance !== coins) report.legacyMirrorDiffers++;
            }
          }
        } else if (p === 'publicConfig/game') {
          await client.query(
            `insert into cu.public_config(id, daily, weekly, reward_percent, announcement, updated_at) values ('game', $1, $2, $3, $4, $5)
             on conflict (id) do update set daily = excluded.daily, weekly = excluded.weekly, reward_percent = excluded.reward_percent,
               announcement = excluded.announcement, updated_at = excluded.updated_at`,
            [d.daily, d.weekly, d.rewardPercent, d.announcement ?? '', iso(d.updatedAt) || new Date().toISOString()]);
          bump('public_config');
        } else if ((m = /^partyGiftLinks\/([^/]+)$/.exec(p))) {
          await client.query(
            `insert into cu.party_gift_links(id, uid, room, seat, name, created_at) values ($1, $2, $3, $4, $5, $6) on conflict (id) do nothing`,
            [m[1], d.uid, d.room, d.seat, d.name ?? '', iso(d.createdAt)]);
          bump('party_gift_links');
        } else if ((m = /^coinGifts\/([^/]+)$/.exec(p))) {
          await client.query(
            `insert into cu.coin_gifts(id, from_uid, to_uid, amount, mode, link, room, seat, from_name, created_at, claimed_at)
             values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
             on conflict (id) do update set claimed_at = coalesce(cu.coin_gifts.claimed_at, excluded.claimed_at)`,
            [m[1], d.from, d.to, d.amount, d.mode, d.link, d.room, d.seat, d.fromName ?? '', iso(d.createdAt), iso(d.claimedAt)]);
          bump('coin_gifts');
        } else if ((m = /^statsDays\/(\d{4}-\d{2}-\d{2})$/.exec(p))) {
          const num = v => (Number.isSafeInteger(v) && v >= 0 ? v : 0);
          const maps = {};
          for (const name of ['pages', 'hours', 'refs', 'devices', 'apps', 'langs', 'regions', 'games', 'starts']) {
            if (d[name] && typeof d[name] === 'object') maps[name] = Object.fromEntries(Object.entries(d[name]).filter(([, v]) => Number.isSafeInteger(v) && v >= 0).slice(0, 200));
          }
          await client.query(
            `insert into cu.stats_days(day, views, visits, visitors, new_visitors, matches, wins, maps) values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
             on conflict (day) do update set views = greatest(cu.stats_days.views, excluded.views), visits = greatest(cu.stats_days.visits, excluded.visits),
               visitors = greatest(cu.stats_days.visitors, excluded.visitors), new_visitors = greatest(cu.stats_days.new_visitors, excluded.new_visitors),
               matches = greatest(cu.stats_days.matches, excluded.matches), wins = greatest(cu.stats_days.wins, excluded.wins), maps = excluded.maps`,
            [m[1], num(d.views), num(d.visits), num(d.visitors), num(d.newVisitors), num(d.matches), num(d.wins), JSON.stringify(maps)]);
          bump('stats_days');
        } else if ((m = /^statsVisitors\/([a-z0-9]{20})$/.exec(p))) {
          const num = v => (Number.isSafeInteger(v) && v >= 0 ? v : 0), str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
          await client.query(
            `insert into cu.stats_visitors(id, first, seen, page, playing, tz, lang, device, app, name, coins, account, views, visits, days, matches)
             values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
             on conflict (id) do update set first = least(cu.stats_visitors.first, excluded.first), seen = greatest(cu.stats_visitors.seen, excluded.seen),
               views = greatest(cu.stats_visitors.views, excluded.views), visits = greatest(cu.stats_visitors.visits, excluded.visits),
               days = greatest(cu.stats_visitors.days, excluded.days), matches = greatest(cu.stats_visitors.matches, excluded.matches)`,
            [m[1], iso(d.first), iso(d.seen), str(d.page, 24), str(d.playing, 24), str(d.tz, 48), str(d.lang, 16), str(d.device, 16), d.app === true,
              str(d.name, 24), num(d.coins), d.account === true, num(d.views), num(d.visits), num(d.days), num(d.matches)]);
          bump('stats_visitors');
        } else {
          const r = ARENA.find(([re]) => re.test(p));
          if (!r) await quarantine(p, raw, 'unmapped Firestore path');
          else {
            const [re, table, keys] = r;
            const vals = re.exec(p).slice(1);
            const cols = [...keys, 'data'];
            await client.query(
              `insert into cu.${table} (${cols.join(', ')}) values (${cols.map((_, i) => '$' + (i + 1)).join(', ')})
               on conflict (${keys.join(', ')}) do update set data = excluded.data where cu.${table}.data is distinct from excluded.data`,
              [...vals, JSON.stringify(raw)]);
            bump(table);
          }
        }
        await client.query('release savepoint doc');
      } catch (e) {
        await client.query('rollback to savepoint doc');
        await quarantine(p, raw, 'rejected: ' + e.message.slice(0, 300));
      }
    }

    // Coin reconciliation: what Postgres now holds versus the export.
    const rows = (await client.query('select uid, coin_balance from cu.player_saves')).rows;
    const pg = new Map(rows.map(r => [r.uid, r.coin_balance === null ? null : Number(r.coin_balance)]));
    for (const [uid, coins] of sourceCoins) {
      if (report.skippedNewer.includes(uid)) continue;
      const now = pg.get(uid);
      if (now !== undefined && now !== null) report.coin.importedTotal += now;
      if (now !== coins) report.coin.mismatches.push({ uid, source: coins, postgres: now ?? null });
    }
    await client.query(dryRun ? 'rollback' : 'commit');
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    await client.end();
  }
  report.dryRun = dryRun;
  log(JSON.stringify({ ...report, quarantined: report.quarantined.length, quarantineSample: report.quarantined.slice(0, 20) }, null, 2));
  return report;
}

module.exports = { importFirestore };

if (require.main === module) {
  const file = process.argv[2];
  const adminUrl = process.env.DATABASE_ADMIN_URL;
  if (!file || !adminUrl) { console.error('Usage: DATABASE_ADMIN_URL=... node scripts/import-firestore.js <export.ndjson> [--dry-run] [--force]'); process.exit(2); }
  importFirestore({ adminUrl, file, dryRun: process.argv.includes('--dry-run'), force: process.argv.includes('--force') })
    .then(r => { if (r.coin.mismatches.length) { console.error('Coin balances differ for ' + r.coin.mismatches.length + ' players. Review before cutover.'); process.exit(3); } })
    .catch(e => { console.error(e.message); process.exit(1); });
}

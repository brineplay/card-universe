'use strict';
// Runs the original Arena service test-suite (arena/service.test.cjs, unchanged
// from the Firebase backend) against the PostgreSQL store instead of the
// in-memory one, then checks concurrency and what players can read via RLS.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { freshDatabase, claims, Db } = require('./helpers');
const { createArenaStore } = require('../src/arena-store');
const { dispatch, path: P } = require('../arena/service.cjs');

let database, db;
const ARENA_TABLES = ['online_players', 'online_player_views', 'online_history', 'online_season_scores', 'online_season_ranked',
  'online_matches', 'online_queues', 'online_tournaments', 'online_codes', 'online_rank_limits', 'online_tags', 'online_friend_links'];

async function resetArena() {
  const { Client } = require('pg');
  const c = new Client({ connectionString: database.adminUrl });
  await c.connect();
  await c.query('truncate ' + ARENA_TABLES.map(t => 'cu.' + t).join(', '));
  await c.end();
}

test.before(async () => { database = await freshDatabase(); db = new Db(database.apiUrl, { max: 20 }); });
test.after(async () => { await db.end(); await database.drop(); });

// A store whose first use waits for the previous test's tables to be cleared.
function makeStore() {
  const store = createArenaStore(db);
  const ready = resetArena();
  return {
    read: p => ready.then(() => store.read(p)),
    top: (p, n) => ready.then(() => store.top(p, n)),
    transaction: fn => ready.then(() => store.transaction(fn)),
    queues: () => ready.then(() => store.queues()),
    liveMatches: n => ready.then(() => store.liveMatches(n)),
    searchPlayers: (q, n) => ready.then(() => store.searchPlayers(q, n)),
  };
}

test('original Arena service suite passes on PostgreSQL', async t => {
  const file = path.join(__dirname, '../arena/service.test.cjs');
  let src = fs.readFileSync(file, 'utf8');
  const marker = 'const setup=()=>{let S=new Store,';
  assert.ok(src.includes(marker), 'service.test.cjs layout changed');
  src = src.replace(marker, 'const setup=()=>{let S=globalThis.__cuMakeStore(),');
  globalThis.__cuMakeStore = makeStore;
  // Collect the suite's tests as subtests of this one so they run in order here.
  const realTest = require('node:test');
  const cases = [];
  const m = new Module(file, module);
  m.filename = file;
  m.paths = Module._nodeModulePaths(path.dirname(file));
  const shim = id => (id === 'node:test' ? (name, fn) => cases.push([name, fn]) : m.require(id));
  new Function('require', 'module', 'exports', '__filename', '__dirname', src)(shim, m, m.exports, file, path.dirname(file));
  assert.equal(cases.length, 14);
  for (const [name, fn] of cases) await t.test(name, fn);
  void realTest;
});

test('concurrent queue joins are serialized: one match, never a self-match', async () => {
  const store = makeStore();
  const now = Date.UTC(2026, 11, 16);
  const players = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
  for (const u of players) await dispatch(store, u, 'init', {}, now);
  await Promise.all(players.map((u, i) => dispatch(store, u, 'queue', { game: 'classic', mode: 'casual' }, now + i)));
  const docs = await Promise.all(players.map(u => store.read(P.p(u))));
  const active = docs.map(d => d.active).filter(Boolean);
  const matches = new Set(active);
  for (const id of matches) {
    const m = await store.read(P.m(id));
    assert.equal(m.players.length, 2);
    assert.notEqual(m.players[0], m.players[1]);
    assert.equal(active.filter(x => x === id).length, 2, 'both seats point at the match');
  }
  const waiting = docs.filter(d => !d.active && d.queue).length;
  assert.equal(active.length + waiting, players.length, 'every player is either matched or still queued');
});

test('players read only their own Arena documents through RLS', async () => {
  const store = makeStore();
  const now = Date.UTC(2026, 11, 16);
  await dispatch(store, 'ana', 'queue', { game: 'classic', mode: 'ranked' }, now);
  await dispatch(store, 'bo', 'queue', { game: 'classic', mode: 'ranked' }, now + 1);
  const id = (await store.read(P.p('ana'))).active;
  const view = u => db.player(claims(u), c => c.query('select data from cu.online_player_views where match_id = $1', [id]).then(r => r.rows));
  const a = await view('ana'), b = await view('bo'), x = await view('stranger');
  assert.equal(a.length, 1); assert.equal(b.length, 1); assert.equal(x.length, 0);
  assert.notDeepEqual(JSON.parse(a[0].data.view).hand, JSON.parse(b[0].data.view).hand);
  assert.equal(JSON.parse(a[0].data.view).deck, undefined, 'no deck in a private view');
  await assert.rejects(db.player(claims('ana'), c => c.query('select data from cu.online_matches')), /permission denied/);
});

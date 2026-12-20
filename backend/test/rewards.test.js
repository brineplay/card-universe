'use strict';
// 6.7 over HTTP: season rewards paid into the save (coins and exclusive items),
// private tables, quick reactions at a table and player profiles.
const test = require('node:test');
const assert = require('node:assert/strict');
const { freshDatabase, adminQuery, startApi, verifiedUser } = require('./helpers');

const econ = coins => ({ k: 'cu-economy-v1', v: JSON.stringify({ version: 1, coins, owned: ['deck:gold-luxury'] }) });
let database, api, ann, ben;
test.before(async () => {
  database = await freshDatabase();
  api = await startApi(database);
  ann = await verifiedUser(api, 'ann@example.test');
  ben = await verifiedUser(api, 'ben@example.test');
});
test.after(async () => { await api.close(); await database.drop(); });
const arena = (tok, op, data = {}) => api.call('POST', '/v1/arena', { op, data }, tok);

test('season reward: issued once by the Arena, claimed into the save with its items', async () => {
  await api.call('PUT', '/v1/save', { items: [econ(40)], expectedRevision: null }, ann.accessToken);
  await arena(ann.accessToken, 'init');
  const d = new Date(), prev = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
  await adminQuery(database.adminUrl, 'insert into cu.online_season_scores(season, uid, data) values ($1, $2, $3)',
    [prev, ann.user.uid, JSON.stringify({ alias: 'Ann', points: 1750, ranked: 12, rankedWins: 10, played: 12, wins: 10 })]);
  const info = (await arena(ann.accessToken, 'seasonInfo')).body;
  assert.equal(info.last.tier, 'Diamond');
  const c = await arena(ann.accessToken, 'claimSeason');
  assert.equal(c.status, 200); assert.equal(c.body.coins, 2000);
  assert.equal((await arena(ann.accessToken, 'claimSeason')).status, 400);
  // A second grant for the same reference is ignored.
  const again = await adminQuery(database.adminUrl, "select cu.reward_grant($1, 2000, '{}', 'x', $2) r", [ann.user.uid, 'season:' + prev + ':' + ann.user.uid]);
  assert.equal(again.rows[0].r, false);
  const pending = (await api.call('GET', '/v1/gifts/pending', undefined, ann.accessToken)).body.ids;
  assert.equal(pending.length, 1); assert.match(pending[0], /^cu-rewards_/);
  const rev = (await api.call('GET', '/v1/save', undefined, ann.accessToken)).body.revision;
  const claimed = (await api.call('POST', '/v1/gifts/' + encodeURIComponent(pending[0]) + '/claim', { expectedRevision: rev }, ann.accessToken)).body;
  assert.equal(claimed.received, 2000); assert.equal(claimed.reward, true);
  const save = JSON.parse((await api.call('GET', '/v1/save', undefined, ann.accessToken)).body.items.find(x => x.k === 'cu-economy-v1').v);
  assert.equal(save.coins, 2040);
  assert.deepEqual(save.owned.sort(), ['deck:gold-luxury', 'table:diamond-arena', 'table:platinum-arena']);
  // Players can never issue rewards themselves.
  const denied = await api.call('POST', '/v1/gifts', { id: ann.user.uid + '_' + '0'.repeat(8) + '-0000-0000-0000-' + '0'.repeat(12), to: 'x', amount: 5, mode: 'reward', link: '00000000-0000-0000-0000-000000000000', room: '', seat: '', expectedRevision: 1 }, ann.accessToken);
  assert.notEqual(denied.status, 200);
});

test('private table, reactions at the table and profiles over HTTP', async () => {
  await arena(ben.accessToken, 'init');
  const room = (await arena(ann.accessToken, 'roomCreate', { game: 'classic', seats: 2 })).body;
  assert.match(room.code, /^[2-9A-HJ-NP-Z]{6}$/);
  assert.equal((await arena(ben.accessToken, 'roomJoin', { code: room.code })).status, 200);
  const st = (await arena(ann.accessToken, 'roomStart')).body; assert.ok(st.matched);
  const sent = await api.call('POST', '/v1/arena/emote/' + st.id, { emote: 'gg' }, ann.accessToken);
  assert.equal(sent.status, 200); assert.equal(sent.body.emote, 'gg');
  assert.equal((await api.call('POST', '/v1/arena/emote/' + st.id, { emote: 'gg' }, ann.accessToken)).status, 429);
  assert.equal((await api.call('POST', '/v1/arena/emote/' + st.id, { emote: '<script>' }, ben.accessToken)).status, 400);
  const outsider = await verifiedUser(api, 'cy@example.test'); await arena(outsider.accessToken, 'init');
  assert.equal((await api.call('POST', '/v1/arena/emote/' + st.id, { emote: 'gg' }, outsider.accessToken)).status, 403);
  const rows = (await api.call('GET', '/v1/arena/chat/' + st.id, undefined, ben.accessToken)).body.data.rows;
  assert.equal(rows.at(-1).emote, 'gg'); assert.equal(rows.at(-1).text, '');
  // A typed message can never pose as a reaction.
  await api.call('POST', '/v1/arena/chat/' + st.id, { text: '\u0001emote:gg' }, ben.accessToken);
  const typed = (await api.call('GET', '/v1/arena/chat/' + st.id, undefined, ben.accessToken)).body.data.rows.at(-1);
  assert.equal(typed.emote, undefined);
  await arena(ben.accessToken, 'forfeit', { id: st.id });
  const me = (await api.call('GET', '/v1/arena/me', undefined, ben.accessToken)).body.data;
  const prof = await api.call('GET', '/v1/arena/profile/' + me.tag, undefined, ann.accessToken);
  assert.equal(prof.status, 200); assert.equal(prof.body.data.games[0].game, 'classic'); assert.equal(prof.body.data.lifetime.losses, 1);
  assert.equal(JSON.stringify(prof.body).includes(ben.user.uid), false, 'no account id in a profile');
  assert.equal((await api.call('GET', '/v1/arena/profile/000000000000', undefined, ann.accessToken)).status, 400);
});

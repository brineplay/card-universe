'use strict';
// Player clubs: service logic against an in-memory document store.
const test = require('node:test'), assert = require('node:assert/strict');
const S = require('./service.cjs');
const { dispatch, home, view, list, board, people, chatList, report, adminReports, adminAction, creditArena, path, tagFor } = S;
const copy = x => x === undefined ? null : JSON.parse(JSON.stringify(x));

class Store {
  constructor() { this.docs = new Map(); this.tail = Promise.resolve(); this.rewards = []; this.chat = []; this.reportsRows = []; this.seq = 0; }
  async read(p) { return copy(this.docs.get(p)); }
  transaction(fn) {
    const run = async () => {
      const temp = new Map([...this.docs].map(([k, v]) => [k, copy(v)])), paid = [];
      const r = await fn({ get: async p => copy(temp.get(p)), set: (p, d) => temp.set(p, copy(d)), reward: (...a) => paid.push(a) });
      this.docs = temp;
      // reward_grant is idempotent per reference.
      for (const a of paid) if (!this.rewards.some(x => x[4] === a[4])) this.rewards.push(a);
      return r;
    };
    const r = this.tail.then(run); this.tail = r.catch(() => {}); return r;
  }
  clubs() { return [...this.docs.entries()].filter(([k, v]) => /^clubs\/[^/]+$/.test(k) && (v.status || 'active') === 'active').map(([, v]) => copy(v)); }
  async topClubs(n) { return this.clubs().sort((a, b) => b.xp - a.xp || (a.id < b.id ? -1 : 1)).slice(0, n); }
  async weekClubs(w, n) { return this.clubs().filter(c => c.week?.id === w && c.week.xp > 0).sort((a, b) => b.week.xp - a.week.xp).slice(0, n); }
  async weekFinal(w, n) {
    return this.clubs().map(c => c.week?.id === w && c.week.xp > 0 ? { id: c.id, xp: c.week.xp } : c.lastWeek?.id === w && c.lastWeek.xp > 0 ? { id: c.id, xp: c.lastWeek.xp } : null)
      .filter(Boolean).sort((a, b) => b.xp - a.xp || (a.id < b.id ? -1 : 1)).slice(0, n);
  }
  async searchClubs({ q, open }, n) { return this.clubs().filter(c => (!q || c.name.toLowerCase().includes(q)) && (!open || c.public)).slice(0, n); }
  async searchPeople(q, n) { return [...this.docs.entries()].filter(([k]) => /^clubMembers\/[^/]+$/.test(k)).map(([k, v]) => ({ uid: k.slice(12), name: v.name, club: v.club })).filter(r => r.name.toLowerCase().includes(q)).slice(0, n); }
  async report(r) {
    if (this.reportsRows.some(x => x.status === 'open' && x.reporter === r.reporter && x.club_id === r.club_id && x.kind === r.kind && (x.target_uid || '') === (r.target_uid || '') && (x.message_id || 0) === (r.message_id || 0))) return null;
    const row = { ...r, id: ++this.seq, at: Date.now(), status: 'open' }; this.reportsRows.push(row); return row.id;
  }
  async reportCount(uid) { return this.reportsRows.filter(x => x.reporter === uid).length; }
  async reports(status) { return this.reportsRows.filter(x => (status === 'open') === (x.status === 'open')).slice().reverse(); }
  async reportGet(id) { return copy(this.reportsRows.find(x => x.id === id)); }
  async reportResolve(id, status, action) { const r = this.reportsRows.find(x => x.id === id); r.status = status; r.action = action; return 1; }
  async chatList(room, n) { return this.chat.filter(x => x.room === room).slice(-n).map(copy); }
  async chatRecent(uid) { const mine = this.chat.filter(x => x.uid === uid); return { n: 0, busy: false, total: mine.length }; }
  async chatPost(room, uid, name, tag, text) { const r = { id: ++this.seq, room, uid, name, tag, text, at: Date.now() }; this.chat.push(r); return copy(r); }
  async chatGet(room, id) { return copy(this.chat.find(x => x.room === room && x.id === id)); }
  async chatDelete(room, id) { const n = this.chat.length; this.chat = this.chat.filter(x => !(x.room === room && x.id === id)); return n - this.chat.length; }
}

// Wednesday 16 Dec 2026, 10:00 UTC.
const setup = () => {
  const st = new Store(); let now = Date.UTC(2026, 11, 16, 10);
  const run = (u, op, d = {}, advance = 1000) => dispatch(st, u, op, d, now += advance);
  return { st, run, at: () => now, skip: ms => { now += ms; }, home: u => home(st, u, now), view: (u, id) => view(st, u, id, now) };
};
const ident = (name, extra = {}) => ({ name, desc: 'Friendly card players', emblem: 3, colors: [0, 4], public: true, ...extra });
async function club(s, owner, name = 'Aces High', extra) { const r = await s.run(owner, 'create', ident(name, extra)); return r.id; }
const ev = (i, g = 'durak', w = 1, d = '2026-12-16', k = 'm') => ({ i, k, g, w, d });

test('create: identity validation, unique case-insensitive names, one club per player', async () => {
  const s = setup();
  await assert.rejects(s.run('a', 'create', ident('ab')), /3 to 24/);
  await assert.rejects(s.run('a', 'create', ident('Visit www.cheat.com')), /letters|different/);
  await assert.rejects(s.run('a', 'create', ident('Fuck Club')), /different/);
  await assert.rejects(s.run('a', 'create', ident('Good name', { desc: 'call me 555 123 4567' })), /Phone/);
  await assert.rejects(s.run('a', 'create', ident('Good name', { emblem: 30 })), /level 10/);
  await assert.rejects(s.run('a', 'create', ident('Good name', { colors: [0, 14] })), /level 7/);
  await assert.rejects(s.run('a', 'create', ident('Good name', { desc: 'x'.repeat(161) })), /160/);
  const id = await club(s, 'a', 'Aces High');
  assert.match(id, /^[0-9a-f-]{36}$/);
  await assert.rejects(s.run('b', 'create', ident('aces HIGH')), /already exists/);
  await assert.rejects(s.run('a', 'create', ident('Second')), /Leave your club/);
  const c = await s.st.read(path.club(id));
  assert.equal(c.members.length, 1); assert.equal(c.members[0].role, 'owner');
  assert.equal(c.quests.day.list.length, 3); assert.equal(c.quests.week.list.length, 3);
  const h = await s.home('a'); assert.equal(h.club.role, 'owner'); assert.equal(h.stats.joined, 1);
  // description masks swear words instead of refusing
  await s.run('a', 'edit', { desc: 'no shit allowed' });
  assert.equal((await s.st.read(path.club(id))).desc, 'no s*** allowed');
});

test('public join, private request + approval, invitations, expiry, roles and permissions', async () => {
  const s = setup();
  const pub = await club(s, 'own', 'Open Table');
  await s.run('m1', 'join', { id: pub, me: 'Mia' });
  let c = await s.st.read(path.club(pub)); assert.equal(c.members.length, 2); assert.equal(c.members[1].name, 'Mia');
  const priv = await club(s, 'boss', 'Secret Spades', { public: false });
  const r = await s.run('p1', 'join', { id: priv, me: 'Pete' });
  assert.equal(r.requested, true);
  await assert.rejects(s.run('p1', 'join', { id: priv }), /already asked/);
  // a member cannot answer requests, kick or edit
  await s.run('m2', 'join', { id: priv }).catch(() => {});
  await assert.rejects(s.run('p1', 'respond', { tag: tagFor('p1'), accept: true }), /not in a club/);
  const v = await s.home('boss'); assert.equal(v.club.requests.length, 2); assert.equal(v.club.requests[0].name, 'Pete');
  await s.run('boss', 'respond', { tag: tagFor('p1'), accept: true });
  await s.run('boss', 'respond', { tag: tagFor('m2'), accept: false });
  c = await s.st.read(path.club(priv)); assert.deepEqual(c.members.map(x => x.uid), ['boss', 'p1']); assert.equal(c.requests.length, 0);
  assert.equal((await s.st.read(path.mem('m2'))).club, null);
  await assert.rejects(s.run('p1', 'kick', { tag: tagFor('boss') }), /leaders/);
  await assert.rejects(s.run('p1', 'edit', { desc: 'mine' }), /leaders/);
  await assert.rejects(s.run('p1', 'invite', { tag: tagFor('m2') }), /leaders/);
  // promote: moderators edit the description only, can't kick other moderators or the owner
  await s.run('boss', 'role', { tag: tagFor('p1'), role: 'moderator' });
  await s.run('p1', 'edit', { desc: 'Moderated' });
  await assert.rejects(s.run('p1', 'edit', { name: 'Taken Over' }), /description only/);
  await assert.rejects(s.run('p1', 'kick', { tag: tagFor('boss') }), /can’t remove/);
  // invitation: m2 is invited, accepts, joins the private club
  await s.run('p1', 'invite', { tag: tagFor('m2') });
  let h = await s.home('m2'); assert.equal(h.invites.length, 1); assert.equal(h.invites[0].club.name, 'Secret Spades');
  await s.run('m2', 'answerInvite', { id: priv, accept: true });
  c = await s.st.read(path.club(priv)); assert.equal(c.members.length, 3);
  // invitations expire after 7 days
  await s.run('boss', 'invite', { tag: tagFor('m1') });
  s.skip(8 * 86400000);
  h = await s.home('m1'); assert.equal(h.invites.length, 0);
  // transfer ownership; the old owner becomes a moderator; owner can't leave while others remain
  await assert.rejects(s.run('boss', 'leave'), /Give the club/);
  await s.run('boss', 'transfer', { tag: tagFor('m2') });
  c = await s.st.read(path.club(priv));
  assert.equal(c.members.find(x => x.uid === 'm2').role, 'owner'); assert.equal(c.members.find(x => x.uid === 'boss').role, 'moderator'); assert.equal(c.owner, 'm2');
  await s.run('boss', 'leave');
  assert.equal((await s.st.read(path.mem('boss'))).club, null);
  // disband needs the name; everyone is released and the name is free again
  await assert.rejects(s.run('m2', 'disband', { confirm: 'nope' }), /Type the club name/);
  await s.run('m2', 'disband', { confirm: 'secret spades' });
  assert.equal((await s.st.read(path.mem('p1'))).club, null);
  assert.equal((await s.st.read(path.club(priv))).status, 'disbanded');
  await club(s, 'z', 'Secret Spades');
});

test('limits: 30 members max (by level), 5 pending requests, bans block rejoining', async () => {
  const s = setup();
  const id = await club(s, 'o', 'Big Club');
  for (let i = 1; i < 10; i++) await s.run('u' + i, 'join', { id });
  await assert.rejects(s.run('u10', 'join', { id }), /full/); // level 1: 10 slots
  const c = await s.st.read(path.club(id)); c.xp = 99999; c.level = 20; await s.st.transaction(async tx => tx.set(path.club(id), c));
  for (let i = 10; i < 30; i++) await s.run('u' + i, 'join', { id });
  await assert.rejects(s.run('u30', 'join', { id }), /full/);
  assert.equal(S.slotsFor(20), 30);
  // ban: removed, cannot rejoin, cannot be invited until unbanned
  await s.run('o', 'ban', { tag: tagFor('u5') });
  assert.equal((await s.st.read(path.mem('u5'))).club, null);
  await assert.rejects(s.run('u5', 'join', { id }), /can’t join/);
  await assert.rejects(s.run('o', 'invite', { tag: tagFor('u5') }), /banned/);
  await s.run('o', 'unban', { tag: tagFor('u5') });
  await s.run('u5', 'join', { id });
  // five pending requests at most
  const privs = [];
  for (let i = 0; i < 6; i++) privs.push(await club(s, 'p' + i, 'Private ' + i, { public: false }));
  for (let i = 0; i < 5; i++) await s.run('solo', 'join', { id: privs[i] });
  await assert.rejects(s.run('solo', 'join', { id: privs[5] }), /up to 5/);
  // joining one drops the other requests
  await s.run('p0', 'respond', { tag: tagFor('solo'), accept: true });
  assert.equal((await s.st.read(path.club(privs[1]))).requests.length, 0);
  assert.equal((await s.st.read(path.mem('solo'))).requests.length, 0);
});

test('contributions: dedup by match id, daily caps, zero-decision games, quest progress, club XP', async () => {
  const s = setup();
  const id = await club(s, 'a', 'Grinders');
  await s.run('b', 'join', { id });
  // nothing counted for a player outside a club
  assert.equal((await s.run('x', 'contribute', { e: [ev('solo:1')] })).counted, 0);
  let r = await s.run('a', 'contribute', { e: [ev('solo:1'), ev('solo:1'), ev('solo:2', 'war', 1), ev('bad', 'durak', 1, '2026-12-01')] });
  assert.equal(r.counted, 2);
  let c = await s.st.read(path.club(id));
  assert.equal(c.stats.matches, 2); assert.equal(c.stats.wins, 1, 'War wins do not count as wins');
  const d1 = c.quests.day.list.find(q => q.id === 'd1');
  assert.equal(d1.progress, 2); assert.equal(d1.by.a, 2);
  // replaying the same ids later adds nothing
  r = await s.run('a', 'contribute', { e: [ev('solo:1'), ev('solo:2', 'war')] }, 20000);
  assert.equal(r.counted, 0);
  // too fast
  await assert.rejects(s.run('a', 'contribute', { e: [ev('solo:9')] }, 1000), /wait/);
  // caps: 40 matches, 20 wins, 4 puzzles a day per player
  const many = Array.from({ length: 60 }, (_, i) => ev('m:' + i, 'uno', 1));
  r = await s.run('b', 'contribute', { e: many }, 20000);
  assert.equal(r.counted, 40);
  const day = await s.st.read(path.day('b', '2026-12-16'));
  assert.equal(day.m, 40); assert.equal(day.w, 20);
  r = await s.run('b', 'contribute', { e: Array.from({ length: 6 }, (_, i) => ev('puzzle:2026-12-16:' + i, 'puzzle', 0, '2026-12-16', 'p')) }, 20000);
  assert.equal(r.counted, 4);
  c = await s.st.read(path.club(id));
  assert.equal(c.stats.puzzles, 4);
  const done = c.quests.day.list.find(q => q.id === 'd1');
  assert.ok(done.done, 'members finished enough matches');
  assert.ok(c.xp >= done.xp + 40 * 2);
  assert.equal(c.week.xp, c.xp);
  assert.equal(c.level, S.levelOf(c.xp));
});

test('quest rewards: contributors only, paid once, once per quest per player even across clubs', async () => {
  const s = setup();
  const id = await club(s, 'a', 'Claimers');
  await s.run('b', 'join', { id });
  await s.run('c', 'join', { id });
  // akulina is never a quest's game, so d3 (a game, a puzzle or a variety quest) stays open whatever the club id
  await s.run('a', 'contribute', { e: Array.from({ length: 8 }, (_, i) => ev('solo:a' + i, 'akulina')) });
  let c = await s.st.read(path.club(id)); const d1 = c.quests.day.list.find(q => q.id === 'd1');
  assert.ok(d1.done);
  await assert.rejects(s.run('c', 'claimQuest', { period: 'day', id: 'd1' }), /Help with this quest/);
  const r = await s.run('a', 'claimQuest', { period: 'day', id: 'd1' });
  assert.equal(r.coins, d1.coins); assert.equal(r.stats.quests, 1);
  await assert.rejects(s.run('a', 'claimQuest', { period: 'day', id: 'd1' }), /Already claimed/);
  assert.equal(s.st.rewards.length, 1);
  assert.equal(s.st.rewards[0][4], 'club-quest:day:2026-12-16:d1:a');
  await assert.rejects(s.run('a', 'claimQuest', { period: 'day', id: 'd3' }), /not finished/);
  // after a done quest, new contributions do not make you a contributor
  await s.run('c', 'contribute', { e: [ev('solo:c1')] });
  c = await s.st.read(path.club(id));
  assert.equal(c.quests.day.list.find(q => q.id === 'd1').by.c, undefined);
  const h = await s.home('a'); assert.equal(h.club.quests.day.find(q => q.id === 'd1').claimed, true);
});

test('arena matches count server-side (not friend matches), weekly competition and podium prizes once', async () => {
  const s = setup();
  const ids = [];
  for (const [o, n] of [['o1', 'Gold Club'], ['o2', 'Silver Club'], ['o3', 'Bronze Club'], ['o4', 'Fourth Club']]) ids.push(await club(s, o, n));
  await s.run('fan', 'join', { id: ids[0] });
  await s.run('idle', 'join', { id: ids[0] }); // a member who never plays for the club that week
  await s.st.transaction(tx => creditArena(tx, 'fan', 'uno', false, 'm-fan', s.at()));
  await s.st.transaction(tx => creditArena(tx, 'o1', 'durak-throw', true, 'm-1', s.at()));
  await s.st.transaction(tx => creditArena(tx, 'o1', 'durak-throw', true, 'm-1', s.at()));
  let c = await s.st.read(path.club(ids[0]));
  assert.equal(c.stats.matches, 2); assert.equal(c.stats.wins, 1);
  // different XP this week (earned by each club's owner)
  const give = async (i, n) => {
    const x = await s.st.read(path.club(ids[i])); x.xp += n; x.week.xp += n;
    const o = x.members.find(y => y.role === 'owner'); o.wk = { id: x.week.id, xp: (o.wk?.id === x.week.id ? o.wk.xp : 0) + n };
    await s.st.transaction(async tx => tx.set(path.club(x.id), x));
  };
  await give(0, 900); await give(1, 600); await give(2, 300); await give(3, 100);
  const b = await board(s.st, 'o1', s.at());
  assert.deepEqual(b.weekly.map(x => x.name), ['Gold Club', 'Silver Club', 'Bronze Club', 'Fourth Club']);
  // a newcomer joins the winning club after the week ended: no prize for them
  s.skip(6 * 86400000);
  await s.run('late', 'join', { id: ids[0] });
  let h = await s.home('fan');
  assert.equal(h.podium.place, 1); assert.equal(h.podium.claimed, false);
  const r = await s.run('fan', 'claimPodium', { week: '2026-12-14' });
  assert.equal(r.coins, S.PODIUM_COINS[0]);
  await assert.rejects(s.run('fan', 'claimPodium', { week: '2026-12-14' }), /Already claimed/);
  await assert.rejects(s.run('late', 'claimPodium', { week: '2026-12-14' }), /top 3/);
  await assert.rejects(s.run('idle', 'claimPodium', { week: '2026-12-14' }), /earned club XP/);
  assert.equal((await s.home('idle')).podium.place, 0, 'no prize shown to a member who did not play');
  await assert.rejects(s.run('o4', 'claimPodium', { week: '2026-12-14' }), /top 3/);
  const r3 = await s.run('o3', 'claimPodium', { week: '2026-12-14' });
  assert.equal(r3.coins, S.PODIUM_COINS[2]);
  assert.equal(s.st.rewards.filter(x => x[4].startsWith('club-podium:')).length, 2);
  c = await s.st.read(path.club(ids[0]));
  assert.equal(c.stats.podiums, 1); assert.equal(c.stats.champion, 1);
  h = await s.home('fan'); assert.equal(h.podium.claimed, true);
  // the week after, last week's prize can no longer be claimed
  s.skip(7 * 86400000);
  await assert.rejects(s.run('o2', 'claimPodium', { week: '2026-12-14' }), /no prize/);
});

test('views: non-members see only public data; search and leaderboards', async () => {
  const s = setup();
  const id = await club(s, 'a', 'Hidden Hearts', { public: false });
  await s.run('b', 'join', { id });
  const v = await s.view('b', id);
  assert.equal(v.name, 'Hidden Hearts'); assert.equal(v.requested, true);
  for (const k of ['requests', 'invites', 'bans', 'quests', 'mutes']) assert.equal(v[k], undefined, k + ' is private');
  const h = await s.home('a'); assert.ok(h.club.quests);
  assert.equal((await list(s.st, 'b', 'hearts', '', s.at())).rows.length, 1);
  assert.equal((await list(s.st, 'b', '', 'open', s.at())).rows.length, 0);
  await s.run('a', 'sync', { me: 'Annabel' });
  assert.equal((await people(s.st, 'b', 'anna')).rows[0].tag, tagFor('a'));
});

test('chat: members only, mute, delete, blocked senders hidden', async () => {
  const s = setup();
  const id = await club(s, 'a', 'Chatty');
  await s.run('b', 'join', { id, me: 'Bob' });
  await assert.rejects(dispatch(s.st, 'x', 'chat', { text: 'hi' }, s.at()), /Join a club/);
  await assert.rejects(S.chatList(s.st, 'x', s.at()), /Join a club/);
  await s.run('b', 'chat', { text: 'hello' });
  await assert.rejects(s.run('b', 'chat', { text: 'see www.spam.com' }), /Links/);
  let l = await chatList(s.st, 'a', s.at()); assert.equal(l.rows.length, 1); assert.equal(l.rows[0].name, 'Bob'); assert.equal(l.mod, true);
  await s.run('a', 'mute', { tag: tagFor('b'), minutes: 10 });
  await assert.rejects(s.run('b', 'chat', { text: 'again' }), /muted/);
  s.skip(11 * 60000);
  await s.run('b', 'chat', { text: 'back' });
  // a member can't delete other people's messages; a leader can
  await s.run('a', 'chat', { text: 'owner here' });
  l = await chatList(s.st, 'b', s.at());
  await assert.rejects(s.run('b', 'chatDelete', { id: l.rows.at(-1).id }), /leaders/);
  await s.run('a', 'chatDelete', { id: l.rows[0].id });
  assert.equal((await chatList(s.st, 'a', s.at())).rows.length, 2);
  // a blocked sender's messages are hidden (Arena block list)
  await s.st.transaction(async tx => tx.set(path.arena('a'), { blocked: [{ uid: 'b', tag: tagFor('b') }] }));
  assert.deepEqual((await chatList(s.st, 'a', s.at())).rows.map(x => x.text), ['owner here']);
});

test('blocking: invitations from a blocked player are never delivered', async () => {
  const s = setup();
  const id = await club(s, 'a', 'Pushy Club', { public: false });
  await s.run('t', 'sync', {});
  await s.st.transaction(async tx => tx.set(path.arena('t'), { blocked: [{ uid: 'a', tag: tagFor('a') }] }));
  await s.run('a', 'invite', { tag: tagFor('t') });
  assert.equal((await s.home('t')).invites.length, 0);
  assert.equal((await s.st.read(path.club(id))).invites.length, 0);
});

test('reports and moderation: one open report per target, admin actions', async () => {
  const s = setup();
  const id = await club(s, 'a', 'Rude Club');
  await s.run('b', 'join', { id });
  await assert.rejects(report(s.st, 'r', { kind: 'club', club: id, reason: 'nope' }, s.at()), /reason/);
  assert.equal((await report(s.st, 'r', { kind: 'club', club: id, reason: 'offensive', note: 'bad name' }, s.at())).already, false);
  assert.equal((await report(s.st, 'r', { kind: 'club', club: id, reason: 'offensive' }, s.at())).already, true);
  await report(s.st, 'r', { kind: 'member', club: id, tag: tagFor('b'), reason: 'harassment' }, s.at());
  await assert.rejects(report(s.st, 'r', { kind: 'message', club: id, id: 1, reason: 'spam' }, s.at()), /Only members/);
  await s.run('b', 'chat', { text: 'buy coins cheap' });
  const msg = (await chatList(s.st, 'a', s.at())).rows[0];
  await report(s.st, 'a', { kind: 'message', club: id, id: msg.id, reason: 'spam' }, s.at());
  const q = await adminReports(s.st, 'open');
  assert.equal(q.rows.length, 3);
  assert.equal(q.rows[0].excerpt, 'buy coins cheap');
  await adminAction(s.st, 'admin', q.rows[0].id, { action: 'removeMessage' }, s.at());
  assert.equal(s.st.chat.length, 0);
  await adminAction(s.st, 'admin', q.rows[2].id, { action: 'rename', name: 'Polite Club' }, s.at());
  assert.equal((await s.st.read(path.club(id))).name, 'Polite Club');
  await club(s, 'n', 'Rude Club'); // the old name is free again
  await adminAction(s.st, 'admin', q.rows[1].id, { action: 'kick' }, s.at());
  assert.equal((await s.st.read(path.mem('b'))).club, null);
  assert.equal((await adminReports(s.st, 'open')).rows.length, 0);
  // disband by an administrator
  await report(s.st, 'r', { kind: 'club', club: id, reason: 'spam' }, s.at());
  const last = (await adminReports(s.st, 'open')).rows[0];
  await adminAction(s.st, 'admin', last.id, { action: 'disband' }, s.at());
  assert.equal((await s.st.read(path.club(id))).status, 'disbanded');
  assert.equal((await s.st.read(path.mem('a'))).club, null);
});

test('levels and quests are deterministic and sized for the club', () => {
  assert.equal(S.levelOf(0), 1); assert.equal(S.levelOf(299), 1); assert.equal(S.levelOf(300), 2); assert.equal(S.levelOf(1e9), 20);
  const a = S.quests('day', '2026-12-16', 'x', 10), b = S.quests('day', '2026-12-16', 'x', 10);
  assert.deepEqual(a, b);
  assert.equal(a[0].target, 25);
  assert.ok(S.quests('week', '2026-12-14', 'x', 30)[0].target <= 300);
  assert.equal(S.weekOf(Date.UTC(2026, 11, 20, 23)), '2026-12-14');
  assert.equal(S.prevWeekOf(Date.UTC(2026, 11, 21, 0)), '2026-12-14');
});

// ---- 7.0 review fixes ------------------------------------------------------------------------------
test('transfer: the old owner becomes a member when the club already has 6 moderators', async () => {
  const s = setup();
  const id = await club(s, 'boss', 'Many Mods');
  const c = await s.st.read(path.club(id)); c.xp = 99999; c.level = 20; await s.st.transaction(async tx => tx.set(path.club(id), c));
  for (let i = 1; i <= 8; i++) await s.run('p' + i, 'join', { id });
  for (let i = 1; i <= 6; i++) await s.run('boss', 'role', { tag: tagFor('p' + i), role: 'moderator' });
  await assert.rejects(s.run('boss', 'role', { tag: tagFor('p7'), role: 'moderator' }), /up to 6/);
  // to a plain member: 6 moderators stay, so the old owner becomes a member
  await s.run('boss', 'transfer', { tag: tagFor('p7') });
  let x = await s.st.read(path.club(id));
  assert.equal(x.members.filter(y => y.role === 'moderator').length, 6);
  assert.equal(x.members.find(y => y.uid === 'boss').role, 'member');
  assert.equal((await s.st.read(path.mem('boss'))).role, 'member');
  assert.equal(x.owner, 'p7');
  // to a moderator: that place is freed, so the old owner becomes a moderator
  await s.run('p7', 'transfer', { tag: tagFor('p1') });
  x = await s.st.read(path.club(id));
  assert.equal(x.members.filter(y => y.role === 'moderator').length, 6);
  assert.equal(x.members.find(y => y.uid === 'p7').role, 'moderator');
  assert.equal(x.members.find(y => y.uid === 'p1').role, 'owner');
});

test('sync and empty contributions are rate-limited; only real game ids count', async () => {
  const s = setup();
  await s.run('a', 'sync', {});
  await assert.rejects(s.run('a', 'sync', {}, 500), /wait/);
  await s.run('a', 'sync', {}, 3000);
  // empty contributions, in a club or not
  await s.run('n', 'contribute', { e: [] });
  await assert.rejects(s.run('n', 'contribute', { e: [] }, 500), /wait/);
  const id = await club(s, 'a', 'Real Games');
  await s.run('a', 'contribute', { e: [] }, 3000);
  await assert.rejects(s.run('a', 'contribute', { e: [] }, 100), /wait/);
  // a background check never blocks a player's action
  await s.run('a', 'edit', { desc: 'Still fine' }, 700);
  // made-up games are ignored; variants count for their game
  const r = await s.run('a', 'contribute', { e: [ev('x:1', 'notagame'), ev('x:2', 'durak-transfer'), ev('x:3', 'mercy'), ev('x:4', 'poker-holdem'), ev('x:5', 'Durak')] }, 3000);
  assert.equal(r.counted, 3);
  assert.equal(S.gameOf('uno-classic'), null); assert.equal(S.gameOf('classic'), 'uno'); assert.equal(S.gameOf('101'), '101'); assert.equal(S.gameOf('gin'), 'gin'); assert.equal(S.gameOf('gin-x'), null);
  const c = await s.st.read(path.club(id));
  assert.equal(c.stats.matches, 3);
});

test('board: small rows only, cached briefly, the own club always fresh', async () => {
  const s = setup();
  const id = await club(s, 'a', 'Board Club');
  const b = await board(s.st, 'a', s.at());
  assert.equal(b.mine, id);
  assert.deepEqual(Object.keys(b.all[0]).sort(), ['colors', 'count', 'emblem', 'id', 'level', 'name', 'weekXp', 'xp']);
  assert.equal(b.all[0].count, 1);
  // a club made a moment later shows up once the short cache expires
  await club(s, 'z', 'Later Club');
  assert.equal((await board(s.st, 'z', s.at())).all.length, 1);
  assert.ok((await board(s.st, 'z', s.at())).mine, 'own club is read per request');
  s.skip(11000);
  assert.equal((await board(s.st, 'z', s.at())).all.length, 2);
});

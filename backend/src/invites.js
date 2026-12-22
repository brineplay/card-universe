'use strict';
// Card Universe — invite rewards: a prize for every friend who joins with your invite link and plays 5 games.
//
// How a friend is counted
//  1. The inviter opens their invite link (POST /v1/arena {op:'friendLink'}): we note the network and the
//     device it was opened from, as salted hashes only (owner()).
//  2. A new player accepts it (op 'acceptFriendLink', which makes them friends at once): joined() writes
//     inviteRefs/{newPlayer} = who brought them. The first link a player accepts is the only one that counts.
//  3. Games: finished Arena matches (read from the server's own match history, so they can't be faked; friend
//     matches don't count and at most 2 against the inviter) plus games on the device (bots, party, nearby),
//     which the app reports after each game (played()): at most one every 2 minutes.
//  4. At 5 games the inviter gets OWNER_COINS and the new player FRIEND_COINS through the reward path
//     (cu.reward_grant, once each: the reference is the new player's account).
//
// Protection against fake accounts
//  - Only new accounts count: made at most NEW_DAYS days before the link was accepted, with a verified email
//    (every social call needs one). Older accounts become friends as before, without a reward.
//  - The same person twice doesn't count: the same mailbox (Gmail dots and +tags ignored, compared as hashes
//    by cu.invite_account), or the same device the inviter opened their link on.
//  - Friends on the inviter's own network (a family, a flat) count, but at most SAME_NET of them in total.
//  - At most MONTHLY rewarded friends a month per inviter (friends after that are still counted, and the new
//    player still gets their welcome bonus). Disabled accounts are never paid.
const crypto = require('node:crypto');
const { HttpError } = require('./errors');

const NEED = 5,
  OWNER_COINS = 300,
  FRIEND_COINS = 150,
  MONTHLY = 10,
  SAME_NET = 2,
  NEW_DAYS = 3,
  LOCAL_GAP = 120000,
  WITH_INVITER = 2,
  LIST = 50,
  DAY = 86400000;
const path = { owner: (u) => 'inviteOwners/' + u, ref: (u) => 'inviteRefs/' + u, p: (u) => 'onlinePlayers/' + u, tag: (t) => 'onlineTags/' + t };
const month = (now) => new Date(now).toISOString().slice(0, 7);
const freshOwner = () => ({ list: [], paid: 0, coins: 0, months: {}, sameNet: 0 });

// The network part of an address: IPv4 /24, IPv6 /64.
function netOf(ip) {
  const s = String(ip || '').replace(/^::ffff:/, '');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(s)) return s.split('.').slice(0, 3).join('.');
  if (s.includes(':')) {
    const full = s.split('::');
    const head = full[0] ? full[0].split(':') : [];
    const tail = full.length > 1 && full[1] ? full[1].split(':') : [];
    const groups = full.length > 1 ? [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail] : head;
    return groups.slice(0, 4).map((g) => g.toLowerCase().replace(/^0+(?=.)/, '')).join(':');
  }
  return '';
}

function createInvites({ db, arenaStore, cfg, now: clock }) {
  const now = clock || Date.now;
  const salt = 'cu-invite|' + (cfg?.auth?.jwtSecret || 'dev');
  const hash = (kind, x) => (x ? crypto.createHash('sha256').update(salt + '|' + kind + '|' + x).digest('hex').slice(0, 20) : null);
  const netHash = (ip) => hash('net', netOf(ip));
  const devHash = (d) => (typeof d === 'string' && /^[A-Za-z0-9_-]{8,80}$/.test(d) ? hash('dev', d) : null);
  const account = (u) => db.arena((c) => c.query('select created_at, disabled, mail from cu.invite_account($1)', [u]).then((r) => r.rows[0] || null));
  const nameOf = (u, p) => {
    const n = typeof p?.name === 'string' ? p.name.trim() : '';
    return n || p?.alias || 'Player';
  };

  // The inviter opened their link (op friendLink).
  async function owner(u, ip, device) {
    const net = netHash(ip),
      dev = devHash(device);
    await arenaStore.transaction(async (tx) => {
      const o = (await tx.get(path.owner(u))) || freshOwner();
      if (net) o.net = net;
      if (dev) o.dev = dev;
      o.seen = now();
      tx.set(path.owner(u), o);
    });
  }

  // A player accepted an invite link (op acceptFriendLink, added:true). inviterTag: the link owner's public tag.
  async function joined(u, inviterTag, ip, device) {
    if (typeof inviterTag !== 'string' || !/^[0-9a-f]{12}$/.test(inviterTag)) return null;
    const t = await arenaStore.read(path.tag(inviterTag));
    const by = t && typeof t.uid === 'string' ? t.uid : null;
    if (!by || by === u) return null;
    const [mine, theirs] = await Promise.all([account(u), account(by)]);
    const net = netHash(ip),
      dev = devHash(device),
      at = now();
    return arenaStore.transaction(async (tx) => {
      if (await tx.get(path.ref(u))) return { already: true };
      const p = await tx.get(path.p(u));
      const o = (await tx.get(path.owner(by))) || freshOwner();
      let state = 'counting',
        why = null;
      if (!mine || at - new Date(mine.created_at).getTime() > NEW_DAYS * DAY) state = 'old';
      else if ((mine.mail && theirs?.mail && mine.mail === theirs.mail) || (dev && o.dev && dev === o.dev)) { state = 'refused'; why = 'same'; }
      else if (mine.mail) {
        for (const x of o.list.slice(0, LIST)) {
          const r = await tx.get(path.ref(x.u));
          if (r && r.mail && r.mail === mine.mail) { state = 'refused'; why = 'same'; break; }
        }
      }
      const ref = { by, at, state, why, base: p?.lifetime?.played || 0, local: 0, ids: [], last: 0, arena: 0, games: 0, sameNet: !!(net && o.net && net === o.net), mail: mine?.mail || null, dev };
      o.list = [{ u, at }, ...o.list.filter((x) => x.u !== u)].slice(0, LIST);
      tx.set(path.ref(u), ref);
      tx.set(path.owner(by), o);
      return { state };
    });
  }

  // Arena matches this player finished since they joined: server records only. Friend matches don't count,
  // and at most WITH_INVITER matches against the inviter.
  async function arenaGames(u, ref) {
    const inviterTag = crypto.createHash('sha256').update('cu-public:' + ref.by).digest('hex').slice(0, 12);
    const rows = await db.arena((c) => c.query('select data from cu.online_history where uid = $1 and at >= $2 order by at limit 40', [u, ref.at]).then((r) => r.rows));
    let n = 0,
      vsInviter = 0;
    for (const { data: h } of rows) {
      if (!h || h.mode === 'friend') continue;
      if (Array.isArray(h.vs) && h.vs.includes(inviterTag)) {
        if (vsInviter >= WITH_INVITER) continue;
        vsInviter++;
      }
      n++;
    }
    return n;
  }

  // Count the games again and pay at NEED. Returns the reference document.
  async function refresh(u) {
    let ref = await arenaStore.read(path.ref(u));
    if (!ref || ref.state !== 'counting') return ref;
    const arena = await arenaGames(u, ref);
    if (arena === ref.arena && arena + ref.local < NEED) return ref;
    const [mine, theirs] = arena + ref.local >= NEED ? await Promise.all([account(u), account(ref.by)]) : [null, null];
    return arenaStore.transaction(async (tx) => {
      const r = await tx.get(path.ref(u));
      if (!r || r.state !== 'counting') return r;
      r.arena = arena;
      r.games = Math.min(NEED, arena + r.local);
      if (r.games < NEED) { tx.set(path.ref(u), r); return r; }
      const o = (await tx.get(path.owner(r.by))) || freshOwner();
      const m = month(now()),
        t = now();
      if (!mine || mine.disabled || !theirs || theirs.disabled) { r.state = 'refused'; r.why = 'disabled'; }
      else if (r.sameNet && (o.sameNet || 0) >= SAME_NET) { r.state = 'refused'; r.why = 'network'; }
      else {
        const p = await tx.get(path.p(u));
        r.paidAt = t;
        tx.reward(u, FRIEND_COINS, [], 'Welcome bonus', 'invited:' + u);
        if ((o.months[m] || 0) >= MONTHLY) r.state = 'capped';
        else {
          r.state = 'done';
          o.paid = (o.paid || 0) + 1;
          o.coins = (o.coins || 0) + OWNER_COINS;
          o.months = { [m]: (o.months[m] || 0) + 1 }; // only this month is needed
          if (r.sameNet) o.sameNet = (o.sameNet || 0) + 1;
          tx.reward(r.by, OWNER_COINS, [], 'Invite reward', 'invite:' + u);
          if (typeof tx.notify === 'function') tx.notify(r.by, 'friends', 'invite:' + u, { t: 'inviteReward', from: u, name: nameOf(u, p) });
        }
        tx.set(path.owner(r.by), o);
      }
      tx.set(path.ref(u), r);
      return r;
    });
  }

  // The app reports a finished game on the device (bots, party, nearby, one device).
  async function played(u, d) {
    if (!d || typeof d.id !== 'string' || d.id.length < 2 || d.id.length > 80 || (d.game !== undefined && !/^[a-z0-9-]{2,32}$/.test(String(d.game))))
      throw new HttpError(400, 'invalid-argument', 'Invalid game.');
    const r = await arenaStore.transaction(async (tx) => {
      const ref = await tx.get(path.ref(u));
      if (!ref || ref.state !== 'counting') return { counted: false };
      const t = now();
      if (ref.ids.includes(d.id)) return { counted: false };
      if (t - ref.last < LOCAL_GAP) return { counted: false, wait: LOCAL_GAP - (t - ref.last) };
      ref.local = Math.min(NEED, ref.local + 1);
      ref.ids = [d.id, ...ref.ids].slice(0, 10);
      ref.last = t;
      tx.set(path.ref(u), ref);
      return { counted: true };
    });
    const ref = await refresh(u);
    return { ...r, me: refOut(ref) };
  }

  const refOut = (r) => (r ? { state: r.state, why: r.why || null, games: r.state === 'counting' ? Math.min(NEED, (r.arena || 0) + (r.local || 0)) : r.games || (r.state === 'old' ? 0 : NEED), need: NEED, at: r.at, bonus: FRIEND_COINS } : null);

  // GET /v1/social/invite: this player's invite page (as inviter and, for a new player, who brought them).
  async function status(u, tagFor) {
    const [o, own] = await Promise.all([arenaStore.read(path.owner(u)), refresh(u).catch(() => arenaStore.read(path.ref(u)))]);
    const list = [];
    let refreshed = 0;
    for (const x of (o?.list || []).slice(0, LIST)) {
      let r = await arenaStore.read(path.ref(x.u));
      if (r && r.state === 'counting' && refreshed < 10) { refreshed++; r = await refresh(x.u).catch(() => r); }
      if (!r || r.by !== u) continue;
      const p = await arenaStore.read(path.p(x.u));
      list.push({ tag: tagFor(x.u), name: nameOf(x.u, p), ...refOut(r) });
    }
    let by = null;
    if (own) {
      const p = await arenaStore.read(path.p(own.by));
      by = { tag: tagFor(own.by), name: nameOf(own.by, p) };
    }
    const o2 = refreshed ? await arenaStore.read(path.owner(u)) : o;
    return {
      need: NEED, reward: OWNER_COINS, bonus: FRIEND_COINS, monthly: MONTHLY, newDays: NEW_DAYS,
      paid: o2?.paid || 0, coins: o2?.coins || 0, month: o2?.months?.[month(now())] || 0,
      friends: list, me: own ? { ...refOut(own), by } : null,
    };
  }

  return { owner, joined, refresh, played, status, netOf, NEED, OWNER_COINS, FRIEND_COINS, MONTHLY, SAME_NET, NEW_DAYS, LOCAL_GAP };
}

module.exports = { createInvites, netOf };

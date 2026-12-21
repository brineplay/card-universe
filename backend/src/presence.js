'use strict';
// Card Universe 7.3 — who is online, kept in the API's memory.
//
// A player is online while at least one of their realtime streams (/v1/events,
// opened by every signed-in page) is open, plus a grace period of 45 seconds,
// so moving between pages does not flicker. Nothing is written per heartbeat:
// the database only gets last_seen, when a player goes offline, at most once
// every 10 minutes (cu.social_profiles.last_seen).
//
// The page a stream was opened from (?p=uno, ?p=party:hearts) is the player's
// activity. What other players may see is decided here once: a player who
// chose "appear offline" is published as offline, one who hides activity is
// published without it. With several API instances each instance announces
// changes of its own players on the 'cu_presence' channel (pg_notify, no table
// writes) and keeps what the others announced.
//
// Friends get a 'presence' notice on their own streams when a friend comes
// online, goes offline or changes activity; they re-read /v1/social/friends,
// where social.cjs decides again (mutual friends, no blocks) what they see.
const crypto = require('node:crypto');

const GRACE = 45000,
  SEEN_EVERY = 10 * 60000,
  FRIENDS_TTL = 10 * 60000;
const PAGES = new Set(['index', 'library', 'uno', 'solitaire', 'poker', 'party', 'friend', 'arena', 'tutorial', 'puzzles', 'clubs', 'friends', 'replay', 'review', 'pass', 'club', 'profile', 'settings', 'account']);
const QUIET = new Set(['index', 'friends', 'replay', 'settings', 'account', 'profile', 'club', 'pass']);

// The activity behind a page context, or null. Only a short allow-list is ever kept.
function activityOf(raw) {
  const m = /^([a-z]{3,12})(?::([a-z0-9-]{2,24}))?$/.exec(typeof raw === 'string' ? raw : '');
  if (!m || !PAGES.has(m[1]) || QUIET.has(m[1])) return null;
  return { k: m[1], g: m[1] === 'party' ? m[2] || null : null };
}
const same = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null);

function createPresence({ db = null, now = () => Date.now(), grace = GRACE, log = console.error, instance = crypto.randomBytes(6).toString('hex') } = {}) {
  const local = new Map(), // uid -> {n, a, timer}
    remote = new Map(), // uid -> Map(instance -> {on, a, at})
    published = new Map(), // uid -> visible state last announced
    seen = new Map(), // uid -> ms they were last seen going offline (this instance)
    written = new Map(), // uid -> ms last_seen was last written
    settings = new Map(), // uid -> {offline, activity}
    friends = new Map(), // uid -> {set, at}
    unsure = new Set(); // players who missed a notice while their friend list was loading
  let hub = null;

  const settingsOf = (u) => settings.get(u) || { offline: false, activity: 'friends' };
  // What friends may see of u according to this instance.
  function visibleLocal(u) {
    const e = local.get(u);
    if (!e || e.n <= 0 && !e.timer) return { on: false, a: null };
    const s = settingsOf(u);
    if (s.offline) return { on: false, a: null };
    return { on: true, a: s.activity === 'nobody' ? null : e.a || null };
  }
  function get(u) {
    const on = [visibleLocal(u), ...(remote.get(u) || new Map()).values()].filter((x) => x.on);
    return { on: on.length > 0, a: on.find((x) => x.a)?.a || null, seen: seen.get(u) || null };
  }
  async function query(sql, params) {
    if (!db) return { rows: [] };
    return db.arena((c) => c.query(sql, params));
  }
  async function load(u, force = false) {
    const f = friends.get(u);
    if (!force && f && now() - f.at < FRIENDS_TTL && settings.has(u)) return;
    try {
      const r = await query(
        `select (select data -> 'friends' from cu.online_players where uid = $1) as f,
                (select data -> 'settings' from cu.social_profiles where uid = $1) as s`, [u]);
      const row = r.rows[0] || {};
      friends.set(u, { set: new Set((Array.isArray(row.f) ? row.f : []).map((x) => x && x.uid).filter(Boolean)), at: now() });
      if (row.s && typeof row.s === 'object') settings.set(u, { offline: row.s.offline === true, activity: row.s.activity === 'nobody' ? 'nobody' : 'friends' });
      else if (!settings.has(u)) settings.set(u, { offline: false, activity: 'friends' });
    } catch (e) { log('presence load failed', e.message); }
  }
  // Tell u's friends who have a stream open on this instance that u changed.
  function notifyFriends(u) {
    if (!hub?.sendTo) return;
    for (const [x, e] of local) {
      if (!(e.n > 0)) continue;
      const f = friends.get(x);
      // x's friend list is still being read (x just opened a page): tell x once it is known.
      if (!f) unsure.add(x);
      else if (f.set.has(u)) hub.sendTo(x, 'presence');
    }
  }
  function publish(u) {
    const v = visibleLocal(u);
    if (same(published.get(u), v)) return;
    if (v.on || published.has(u)) published.set(u, v);
    if (!v.on) published.delete(u);
    notifyFriends(u);
    if (db) query('select pg_notify($1, $2)', ['cu_presence', JSON.stringify({ i: instance, u, on: v.on, a: v.a })]).catch(() => {});
  }
  async function writeSeen(u) {
    if (!db || settingsOf(u).offline) return;
    const t = now();
    if (t - (written.get(u) || 0) < SEEN_EVERY) return;
    written.set(u, t);
    await query(
      `insert into cu.social_profiles(uid, last_seen) values ($1, now())
       on conflict (uid) do update set last_seen = now()`, [u]).catch((e) => log('last seen failed', e.message));
  }

  return {
    instance,
    activityOf,
    attach(h) { hub = h; },
    async open(u, page) {
      let e = local.get(u);
      if (!e) local.set(u, (e = { n: 0, a: null, timer: null }));
      e.n++;
      if (e.timer) { clearTimeout(e.timer); e.timer = null; }
      e.a = activityOf(page);
      await load(u);
      if (local.get(u) === e) {
        publish(u);
        if (unsure.delete(u) && friends.get(u)?.set.size) hub?.sendTo?.(u, 'presence');
      }
    },
    close(u) {
      const e = local.get(u);
      if (!e) return;
      e.n = Math.max(0, e.n - 1);
      if (e.n > 0 || e.timer) return;
      e.timer = setTimeout(() => {
        e.timer = null;
        if (e.n > 0) return;
        local.delete(u);
        // Friend-list changes are only followed while the player is here: read it again next time.
        friends.delete(u);
        unsure.delete(u);
        if (!settingsOf(u).offline) seen.set(u, now());
        publish(u);
        writeSeen(u);
      }, grace);
      e.timer.unref?.();
    },
    get,
    isLocal: (u) => (local.get(u)?.n || 0) > 0,
    // Settings changed through the API: publish what friends may see now.
    setSettings(u, s, fromRemote = false) {
      const next = { offline: s.offline === true, activity: s.activity === 'nobody' ? 'nobody' : 'friends' };
      if (fromRemote && !local.has(u)) return;
      settings.set(u, next);
      publish(u);
      // Other instances where this player has a stream open must apply the change too.
      if (!fromRemote && db) query('select pg_notify($1, $2)', ['cu_presence', JSON.stringify({ i: instance, u, s: next })]).catch(() => {});
    },
    // A notice from the database: u's Arena document changed (friends may have changed).
    notice(p) {
      if (p && p.t === 'arena' && typeof p.u === 'string' && local.has(p.u)) {
        // Keep the old list until the new one is read, so no notice is missed meanwhile;
        // when the list changed, the player's pages re-read their friends.
        const u = p.u, before = friends.get(u)?.set;
        load(u, true).then(() => {
          const after = friends.get(u)?.set;
          if (before && after && (before.size !== after.size || [...after].some((x) => !before.has(x)))) hub?.sendTo?.(u, 'presence');
        });
      }
    },
    // Another instance announced one of its players.
    remote(p) {
      if (!p || typeof p !== 'object') return;
      if (p.hello && p.i !== instance) {
        // A new instance asks who is online here.
        for (const u of published.keys()) {
          const v = published.get(u);
          query('select pg_notify($1, $2)', ['cu_presence', JSON.stringify({ i: instance, u, on: v.on, a: v.a })]).catch(() => {});
        }
        return;
      }
      if (p.i === instance || typeof p.u !== 'string') return;
      if (p.s) return this.setSettings(p.u, p.s, true);
      const m = remote.get(p.u) || new Map();
      if (p.on) m.set(p.i, { on: true, a: p.a || null, at: now() });
      else {
        m.delete(p.i);
        seen.set(p.u, now());
      }
      if (m.size) remote.set(p.u, m);
      else remote.delete(p.u);
      notifyFriends(p.u);
    },
    hello() {
      if (db) query('select pg_notify($1, $2)', ['cu_presence', JSON.stringify({ i: instance, hello: 1 })]).catch(() => {});
    },
    stop() {
      for (const e of local.values()) if (e.timer) clearTimeout(e.timer);
      local.clear();
      unsure.clear();
    },
    size: () => local.size,
  };
}

module.exports = { createPresence, activityOf, GRACE, SEEN_EVERY };

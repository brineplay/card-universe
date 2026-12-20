// Card Universe 7.0 — player clubs: the part that runs on every page.
// Finished matches and solved puzzles count toward the club's shared quests.
// They are queued on the device (not in the cloud save) and sent to the
// server in small batches while the player is signed in and in a club.
// Club achievements (clubJoin, clubQuest, clubPodium) are "max" metrics set from
// the server's numbers with CUEconomy.achEvent(s, {kind:'max', metric, value}).
//
// Queue (localStorage 'cu-club-queue-v1', never cloud-synced):
//   { v:1, uid, club: id|null|undefined (unknown), checked: ms, last: ms,
//     q: [{ i: id, k: 'm'|'p', g: game, w: 0|1, d: 'YYYY-MM-DD' }] }
// Sent with POST /v1/clubs {op:'contribute'} at most every 2 minutes, and when
// the page is hidden (keepalive). Outside a club the queue is only checked
// against the server twice a day (joining on another device is noticed then;
// the clubs page tells this device at once).
(() => {
  'use strict';
  const E = window.CUEconomy;
  if (!E || !E.extend) return;
  const KEY = 'cu-club-queue-v1', SESSION = 'cu-auth-session-v1', EVERY = 120000, PROBE = 12 * 3600000, MAX = 80;
  const today = () => new Date().toISOString().slice(0, 10);
  const yesterday = () => new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const sessionUid = () => { try { return JSON.parse(localStorage.getItem(SESSION) || 'null')?.user?.uid || null; } catch (_) { return null; } };
  function load() {
    try { const x = JSON.parse(localStorage.getItem(KEY) || 'null'); if (x && x.v === 1 && Array.isArray(x.q)) return x; } catch (_) {}
    return { v: 1, uid: null, club: undefined, checked: 0, last: 0, q: [] };
  }
  function store(x) { try { localStorage.setItem(KEY, JSON.stringify(x)); } catch (_) {} }
  // Inside the economy write that recorded the match (or the solved puzzle).
  function hook(s, ev) {
    if (!ev || (ev.kind !== 'match' && ev.kind !== 'puzzle')) return null;
    const uid = sessionUid();
    if (!uid) return null; // guests: clubs need an account
    const x = load();
    if (x.uid !== uid) { x.uid = uid; x.club = undefined; x.q = []; x.checked = 0; }
    const d = typeof ev.date === 'string' ? ev.date : today();
    const item = ev.kind === 'puzzle'
      ? { i: 'puzzle:' + d + ':' + String(ev.level || ''), k: 'p', g: 'puzzle', w: 0, d }
      : { i: String(ev.id || ''), k: 'm', g: String(ev.game || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 20), w: ev.won ? 1 : 0, d };
    if (item.i.length < 3 || !item.g || x.q.some(y => y.i === item.i)) return null;
    x.q = [...x.q.filter(y => y.d >= yesterday()), item].slice(-MAX);
    store(x);
    if (x.club) setTimeout(() => flush(false), 4000);
    return null;
  }
  E.extend({ hook });

  // Achievements follow the server's counts; nothing is written when nothing grew.
  function syncStats(stats) {
    if (!stats || typeof stats !== 'object') return;
    try {
      const s = E.state(), counts = s.achievements?.counts || {};
      const pairs = [['clubJoin', stats.joined ? 1 : 0], ['clubQuest', stats.quests | 0], ['clubPodium', stats.podiums | 0]].filter(([m, v]) => v > (counts[m] | 0));
      if (!pairs.length) return;
      const out = { completed: [], unlocked: [] };
      for (const [metric, value] of pairs) { const a = E.achEvent(s, { kind: 'max', metric, value }); out.completed.push(...(a.completed || [])); out.unlocked.push(...(a.unlocked || [])); }
      E.write(s);
      E.notifyReward?.(out);
    } catch (e) { console.error(e); }
  }
  const myName = () => {
    try { return window.CUCosmetics?.profileName?.('') || JSON.parse(localStorage.getItem('cu-profile') || '{}').name || ''; } catch (_) { return ''; }
  };
  let busy = false;
  async function flush(leaving) {
    if (busy || !window.CUCloud) return;
    const x = load(), uid = sessionUid(), now = Date.now();
    if (!uid || x.uid !== uid) return;
    const pending = x.q.filter(y => y.d >= yesterday());
    const probe = x.club === undefined || (x.club === null && now - (x.checked || 0) > PROBE);
    if (!probe && (!x.club || !pending.length)) return;
    if (!leaving && !probe && now - (x.last || 0) < EVERY) return;
    busy = true;
    try {
      const sdk = await window.CUCloud.connection;
      const user = sdk?.auth?.currentUser;
      if (!user || !user.emailVerified || user.uid !== uid) return;
      const batch = x.club === null && !probe ? [] : pending.slice(0, MAX);
      const r = await sdk.api.call('POST', '/v1/clubs', { op: 'contribute', data: { e: batch, me: myName() } }, leaving ? { keepalive: true } : undefined);
      const y = load();
      const sent = new Set(batch.map(e => e.i));
      // Outside a club, matches stay queued until the next check (today's and yesterday's only).
      y.q = r.club ? y.q.filter(e => !sent.has(e.i)) : y.q.filter(e => e.d >= yesterday());
      y.club = r.club || null; y.checked = Date.now(); y.last = Date.now();
      store(y);
      syncStats(r.stats);
      window.dispatchEvent(new CustomEvent('cu-club-sent', { detail: { counted: r.counted || 0, club: y.club } }));
    } catch (_) {
      const y = load(); y.last = Date.now(); store(y); // offline or too soon: try again later
    } finally { busy = false; }
  }
  // The clubs page knows the membership for sure.
  function setClub(id, stats, summary) {
    const uid = sessionUid();
    if (!uid) return;
    const x = load();
    if (x.uid !== uid) { x.uid = uid; x.q = []; }
    x.club = id || null; x.checked = Date.now();
    // A small summary for the Home card (name, emblem, colours, level); no extra server reads.
    x.summary = id && summary && typeof summary.name === 'string' ? { name: summary.name.slice(0, 24), emblem: summary.emblem, colors: summary.colors, level: summary.level, members: summary.members } : null;
    store(x);
    if (stats) syncStats(stats);
  }
  setInterval(() => { if (document.visibilityState !== 'hidden') flush(false); }, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(true); });
  window.addEventListener('pagehide', () => flush(true));
  setTimeout(() => flush(false), 8000);
  window.CUClubCore = { flush: () => flush(true), setClub, syncStats, queued: () => load().q.length, KEY, mine: () => { const x = load(), uid = sessionUid(); return uid && x.uid === uid ? { club: x.club, summary: x.summary || null } : null; } };
})();

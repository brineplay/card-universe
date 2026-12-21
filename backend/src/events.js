'use strict';
const { Client } = require('pg');

// Realtime change feed replacing Firestore onSnapshot. One LISTEN connection
// per API instance receives 'cu_events' notifications (owner UID + what
// changed, no data) and forwards each one only to that owner's open streams.
// Clients then re-read through the API, so row-level security still decides
// what they can see.
// Public Arena notices carry a topic instead of an owner ('arena' for the
// lobby chat and current matches list, 'match:<id>' for one table) and go to
// every stream that asked for that topic when it opened.
// 7.3: `presence` (src/presence.js) learns which players have a stream open; its
// changes travel between API instances on the 'cu_presence' channel.
function createEventHub(connectionString, { log = console.error, presence = null } = {}) {
  const streams = new Map(); // uid -> Set<res>
  let client = null, stopped = false, retry = 1000;

  async function connect() {
    if (stopped) return;
    client = new Client({ connectionString });
    client.on('notification', msg => {
      let p; try { p = JSON.parse(msg.payload); } catch { return; }
      if (!p) return;
      if (msg.channel === 'cu_presence') { presence?.remote(p); return; }
      const line = 'event: change\ndata: ' + JSON.stringify({ t: p.t, id: p.id || null }) + '\n\n';
      if (typeof p.topic === 'string') {
        for (const set of streams.values()) for (const res of set) if (res.cuTopics?.has(p.topic)) res.write(line);
        return;
      }
      presence?.notice(p);
      const set = streams.get(p.u);
      if (!set) return;
      // A player's club notice names their club (migration 016): a player who left or was removed stops
      // receiving the old club's notices at once.
      if (p.t === 'club' && typeof p.club === 'string') for (const res of set) dropClubTopics(res, p.club);
      for (const res of set) res.write(line);
    });
    client.on('error', e => { log('event feed error', e.message); reconnect(); });
    try {
      await client.connect();
      await client.query('listen cu_events');
      if (presence) { await client.query('listen cu_presence'); presence.hello(); }
      retry = 1000;
      // Ask every open stream to resynchronize after a reconnect.
      for (const set of streams.values()) for (const res of set) res.write('event: resync\ndata: {}\n\n');
    } catch (e) { log('event feed connect failed', e.message); reconnect(); }
  }

  function reconnect() {
    const old = client; client = null;
    if (old) old.end().catch(() => {});
    if (!stopped) setTimeout(connect, retry = Math.min(retry * 2, 30000)).unref();
  }

  // Open a stream for `uid` that closes itself when the access token expires;
  // the browser reconnects with a fresh token.
  function open(uid, req, res, { expiresAt, origin, topics = [], page = '' }) {
    const set = streams.get(uid) || new Set();
    if (set.size >= 8) { res.writeHead(429, { 'content-type': 'application/json' }); res.end('{"code":"resource-exhausted","message":"Too many open connections."}'); return; }
    res.writeHead(200, {
      'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive',
      'x-accel-buffering': 'no', ...(origin ? { 'access-control-allow-origin': origin, vary: 'Origin' } : {}),
    });
    res.write('retry: 3000\nevent: ready\ndata: {}\n\n');
    res.cuTopics = new Set(topics);
    res.cuClubs = topics.filter(t => t.startsWith('club:'));
    set.add(res); streams.set(uid, set);
    const ping = setInterval(() => res.write(': ping\n\n'), 25000);
    const until = setTimeout(() => res.end('event: expired\ndata: {}\n\n'), Math.max(1000, expiresAt - Date.now()));
    let closed = false;
    const close = () => { if (closed) return; closed = true; clearInterval(ping); clearTimeout(until); set.delete(res); if (!set.size) streams.delete(uid); presence?.close(uid); };
    presence?.open(uid, page).catch?.(() => {});
    req.on('close', close); res.on('close', close);
  }

  return {
    start: connect,
    open,
    // A notice for one player's open streams (7.3 presence: a friend came online or left).
    sendTo(uid, t) { const line = 'event: change\ndata: ' + JSON.stringify({ t, id: null }) + '\n\n'; for (const res of streams.get(uid) || []) res.write(line); },
    async stop() { stopped = true; presence?.stop(); for (const set of streams.values()) for (const res of set) res.end(); if (client) await client.end().catch(() => {}); },
    size: () => [...streams.values()].reduce((n, s) => n + s.size, 0),
  };
}

// Keep only the stream's club topic of the player's current club (club '' = none). A topic the stream opened
// with comes back if the player rejoins that club before the stream reopens.
function dropClubTopics(res, club) {
  if (!res.cuTopics) return;
  for (const t of res.cuClubs || []) if (t === 'club:' + club) res.cuTopics.add(t); else res.cuTopics.delete(t);
}

module.exports = { createEventHub, dropClubTopics };

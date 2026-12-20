// Card Universe 7.0 — daily puzzles: save data, streaks and reward claims.
// Loaded on every page right after economy.js so cloud merges, the reward claim
// type and achievements work everywhere. The puzzle page itself is puzzles.js.
//
// Save slice (inside cu-economy-v1, merged by cloud-sync.js mergeEconomy). Kept compact because the whole
// cloud save is limited to 180 000 characters: a day with all four puzzles solved costs about 70 characters.
//   puzzles: { v:1,
//     days:  { 'YYYY-MM-DD': { b|i|a|e: [hints 0-3, tries ≥1, seconds] } }   // b beginner … e expert
//     older: { to:'YYYY-MM-DD', n, clean, tries, b, i, a, e, run, runTo }  // counters for days trimmed out of
//            `days` (only the last 400 days are kept); run = length of the solved-day run that ends on runTo
//     best:  longest streak of days with at least one solved puzzle }
// Reward claim: CUCloud.claimReward({type:'puzzle', date, level, h, t, ms}) (signed in) or
// CUEconomy.claimRewardLocal(op) (guest). level is 'beginner' | 'intermediate' | 'advanced' | 'expert'.
// A puzzle pays once (the days entry is the receipt); only today's puzzles pay (a solve that started before
// midnight UTC still pays during the first 15 minutes of the next day). Coins: 20 / 30 / 45 / 60.
// The claim fires {kind:'puzzle', level, date} for other modules (season pass, clubs) and the achievement
// metrics puzzleSolve, puzzleExpert, puzzleClean (no hint) and puzzleStreak (max).
(() => {
  'use strict';
  const E = window.CUEconomy;
  if (!E || !E.extend) return;
  const LEVELS = ['beginner', 'intermediate', 'advanced', 'expert'],
    SHORT = { beginner: 'b', intermediate: 'i', advanced: 'a', expert: 'e' },
    REWARD = { beginner: 20, intermediate: 30, advanced: 45, expert: 60 },
    KEEP = 400,
    GRACE = 15 * 60000,
    DATE = /^\d{4}-\d{2}-\d{2}$/;
  // Server-corrected clock on every page (CUEconomy.now: cu-backend's api.now once the account connection is
  // ready), so a device clock set ahead can't open or pay tomorrow's puzzles; puzzles.js may also hand one over.
  let clock = null;
  const now = () => {
    try {
      const t = clock ? clock() : E.now ? E.now() : Date.now();
      return Number.isFinite(t) ? t : Date.now();
    } catch (_) {
      return Date.now();
    }
  };
  const iso = (t) => new Date(t).toISOString().slice(0, 10);
  const today = () => iso(now());
  function addDays(date, n) {
    const d = new Date(date + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  const int = (x, lo, hi) => Number.isSafeInteger(x) && x >= lo && x <= hi;
  const num = (x) => (Number.isSafeInteger(x) && x >= 0 ? x : 0);
  const entry = (x) => Array.isArray(x) && x.length >= 3 && int(x[0], 0, 3) && int(x[1], 1, 9999) && int(x[2], 0, 86400);

  // Clean and trim the slice in place; returns it. Days older than 400 days move into `older`.
  function normalize(s) {
    let z = s.puzzles;
    if (!z || typeof z !== 'object' || z.v !== 1) z = { v: 1, days: {}, older: {}, best: 0 };
    const days = {},
      raw = z.days && typeof z.days === 'object' && !Array.isArray(z.days) ? z.days : {};
    const o = z.older && typeof z.older === 'object' && !Array.isArray(z.older) ? z.older : {};
    const older = { to: typeof o.to === 'string' && DATE.test(o.to) ? o.to : '', runTo: typeof o.runTo === 'string' && DATE.test(o.runTo) ? o.runTo : '' };
    for (const k of ['n', 'clean', 'tries', 'b', 'i', 'a', 'e', 'run']) older[k] = num(o[k]);
    for (const d of Object.keys(raw).sort()) {
      const x = raw[d];
      if (!DATE.test(d) || !x || typeof x !== 'object' || Array.isArray(x)) continue;
      const day = {};
      for (const k of Object.values(SHORT)) if (entry(x[k])) day[k] = x[k].slice(0, 3);
      if (Object.keys(day).length && !(older.to && d <= older.to)) days[d] = day;
    }
    const cutoff = addDays(today(), -(KEEP - 1));
    for (const d of Object.keys(days).sort()) {
      if (d >= cutoff) break;
      const day = days[d];
      for (const [k, x] of Object.entries(day)) {
        older.n++;
        older[k]++;
        older.tries += x[1];
        if (x[0] === 0) older.clean++;
      }
      older.run = older.runTo && addDays(older.runTo, 1) === d ? older.run + 1 : 1;
      older.runTo = d;
      older.to = d;
      delete days[d];
    }
    z = { v: 1, days, older, best: num(z.best) };
    z.best = Math.max(z.best, streak(z, true));
    s.puzzles = z;
    return z;
  }
  // Consecutive UTC days with at least one solved puzzle, ending today or yesterday.
  function streak(z, raw = false) {
    if (!raw) z = z && z.v === 1 ? z : { days: {}, older: {} };
    const days = z.days || {},
      o = z.older || {};
    let d = today();
    if (!days[d]) d = addDays(d, -1);
    let n = 0;
    for (let i = 0; i < 4000; i++) {
      if (days[d] && Object.keys(days[d]).length) {
        n++;
        d = addDays(d, -1);
      } else if (o.runTo && d === o.runTo) {
        n += num(o.run);
        break;
      } else break;
    }
    return n;
  }
  const slice = (s) => normalize(s || E.read());
  const solved = (s, date, level) => {
    const x = slice(s).days[date];
    return x && x[SHORT[level]] ? { h: x[SHORT[level]][0], t: x[SHORT[level]][1], sec: x[SHORT[level]][2] } : null;
  };
  // Totals for the statistics panel.
  function stats(s) {
    const z = slice(s),
      o = z.older,
      byLevel = { beginner: o.b, intermediate: o.i, advanced: o.a, expert: o.e };
    let n = o.n,
      clean = o.clean,
      tries = o.tries;
    for (const day of Object.values(z.days))
      for (const [k, x] of Object.entries(day)) {
        n++;
        tries += x[1];
        if (x[0] === 0) clean++;
        byLevel[LEVELS[Object.values(SHORT).indexOf(k)]]++;
      }
    const current = streak(z);
    return { solved: n, byLevel, clean, cleanRate: n ? clean / n : 0, avgTries: n ? tries / n : 0, current, best: Math.max(z.best, current) };
  }
  // A claim may pay only for today's puzzles (with a short grace period after midnight UTC).
  function payable(date) {
    const t = now(),
      d = iso(t);
    return date === d || (date === addDays(d, -1) && t - Date.parse(d + 'T00:00:00Z') < GRACE);
  }
  function claim(s, op, api) {
    const level = op && op.level;
    if (!REWARD[level] || typeof op.date !== 'string' || !DATE.test(op.date) || !payable(op.date)) return null;
    const h = op.h,
      t = op.t,
      sec = Math.round((Number(op.ms) || 0) / 1000);
    if (!int(h, 0, 3) || !int(t, 1, 9999) || !int(sec, 0, 86400)) return null;
    const z = normalize(s),
      day = z.days[op.date] || (z.days[op.date] = {});
    if (day[SHORT[level]]) return null;
    day[SHORT[level]] = [h, t, sec];
    s.coins += REWARD[level];
    const out = api.achEvent(s, { kind: 'puzzleSolve' }),
      add = (r) => {
        out.completed.push(...(r.completed || []));
        out.unlocked.push(...(r.unlocked || []));
      };
    if (level === 'expert') add(api.achEvent(s, { kind: 'puzzleExpert' }));
    if (h === 0) add(api.achEvent(s, { kind: 'puzzleClean' }));
    const run = streak(z);
    z.best = Math.max(z.best, run);
    add(api.achEvent(s, { kind: 'max', metric: 'puzzleStreak', value: run }));
    api.fire(s, { kind: 'puzzle', level, date: op.date }, out);
    return { count: 1, achievement: out };
  }
  E.extend({ claims: { puzzle: claim } });

  // Solves that could not be sent while signed in (no connection) wait on this device, never in the cloud
  // save, and are sent again while they still pay. The claim itself stays idempotent.
  const PENDING = 'cu-puzzle-pending-v1';
  function pending() {
    try {
      const list = JSON.parse(localStorage.getItem(PENDING) || '[]');
      return Array.isArray(list) ? list.filter((x) => x && REWARD[x.level] && typeof x.date === 'string' && payable(x.date)) : [];
    } catch (_) {
      return [];
    }
  }
  function setPending(list) {
    try {
      if (list.length) localStorage.setItem(PENDING, JSON.stringify(list.slice(-8)));
      else localStorage.removeItem(PENDING);
    } catch (_) {}
  }
  async function submit(op) {
    op = { type: 'puzzle', date: op.date, level: op.level, h: op.h, t: op.t, ms: op.ms };
    let r;
    try {
      r = window.CUCloud && window.CUCloud.claimReward ? await window.CUCloud.claimReward(op) : E.claimRewardLocal(op);
    } catch (e) {
      r = { ok: false, message: (e && e.message) || 'The reward could not be saved.' };
    }
    const list = pending().filter((x) => !(x.date === op.date && x.level === op.level));
    // Keep it for a retry unless it is already paid (then the save has the receipt).
    if (!r.ok && !solved(E.state(), op.date, op.level) && payable(op.date)) list.push(op);
    setPending(list);
    return r;
  }
  async function retryPending() {
    const out = [];
    for (const op of pending()) out.push(await submit(op));
    return out;
  }

  window.CUPuzzles = {
    LEVELS,
    SHORT,
    REWARD,
    KEEP,
    now,
    today,
    addDays,
    useClock(fn) {
      if (typeof fn === 'function') clock = fn;
    },
    normalize,
    streak: (s) => streak(slice(s)),
    stats,
    solved,
    payable,
    submit,
    pending,
    retryPending,
  };
})();

/* Coach Max 2.0: adaptive teaching state (device only).
   Kept in its own local key "cu-coach-adapt-v1", not in the synced save: it is quick tuning that changes after
   every practice answer and match, it is cheap to rebuild, and syncing it would mean a cloud write for every
   practice move. What matters across devices is already synced: finished drills (CUMastery l.done) and mastery
   levels, and the bot level on a new device starts from the synced mastery level.
   Shape (v1, small): { v:1,
     g: { <gameId>: { r: "WLW" (last 8 practice results: W win, L loss, D draw), q: quick right answers in a row,
                      m: lesson answers that needed a second try } },
     t: { <tag>: { ok: drills right first time, miss: drills that needed help } } } */
(function (root) {
  "use strict";
  const KEY = "cu-coach-adapt-v1",
    QUICK_MS = 9000,
    LEVELS = ["Casual", "Normal", "Expert"],
    MAX_GAMES = 60;
  const isObj = (x) => x && typeof x === "object" && !Array.isArray(x);
  const int = (x, max = 1e6) => (Number.isFinite(+x) ? Math.max(0, Math.min(max, Math.floor(+x))) : 0);
  const okId = (x) => typeof x === "string" && /^[a-z0-9][a-z0-9-:]{0,47}$/i.test(x);
  function normalize(x) {
    const out = { v: 1, g: {}, t: {} };
    if (!isObj(x)) return out;
    if (isObj(x.g))
      for (const k of Object.keys(x.g).slice(0, MAX_GAMES)) {
        const g = x.g[k];
        if (!okId(k) || !isObj(g)) continue;
        out.g[k] = { r: String(g.r || "").replace(/[^WLD]/g, "").slice(-8), q: int(g.q, 99), m: int(g.m) };
      }
    if (isObj(x.t))
      for (const k of Object.keys(x.t).slice(0, 40)) if (okId(k) && isObj(x.t[k])) out.t[k] = { ok: int(x.t[k].ok), miss: int(x.t[k].miss) };
    return out;
  }
  const store = () => root.localStorage;
  function read() {
    try { return normalize(JSON.parse(store().getItem(KEY) || "{}")); } catch { return normalize({}); }
  }
  function write(st) {
    try { store().setItem(KEY, JSON.stringify(normalize(st))); return true; } catch { return false; }
  }
  const game = (st, id) => (st.g[id] = st.g[id] || { r: "", q: 0, m: 0 });
  // One answer in a lesson or drill. Returns what the coach should do next:
  //   reexplain: give a simpler explanation now (after a wrong try);
  //   extra:     add one more similar example before moving on (the answer needed help);
  //   skip:      offer to skip ahead (two quick right answers in a row).
  function answer(st, scope, { correct, ms = 0, tries = 0, tag = null } = {}) {
    const g = game(st, scope);
    const res = { reexplain: false, extra: false, skip: false };
    if (!correct) {
      g.q = 0;
      res.reexplain = true;
      return res;
    }
    if (tries > 0) {
      g.q = 0;
      g.m++;
      res.extra = true;
    } else if (ms > 0 && ms <= QUICK_MS) {
      g.q++;
      res.skip = g.q >= 2;
    } else g.q = 0;
    if (tag && okId(tag)) {
      const t = (st.t[tag] = st.t[tag] || { ok: 0, miss: 0 });
      if (tries > 0) t.miss++;
      else t.ok++;
    }
    return res;
  }
  // A finished practice match (never a guided one). outcome: "W", "L" or "D".
  function result(st, id, outcome) {
    const g = game(st, id);
    if (!/^[WLD]$/.test(outcome)) return g;
    g.r = (g.r + outcome).slice(-8);
    return g;
  }
  // Bot level for free practice: 0 Casual (beginner friendly, the floor), 1 Normal, 2 Expert.
  // Starts from the synced mastery level, then follows recent results: one loss makes Max easier, three losses
  // in a row easier still; two wins in a row make him stronger, four in a row stronger still.
  function botLevel(st, id, masteryIndex = 0) {
    const base = masteryIndex >= 3 ? 2 : masteryIndex >= 1 ? 1 : 0;
    const r = st.g[id]?.r || "";
    const run = (ch) => { let n = 0; for (let i = r.length - 1; i >= 0 && r[i] === ch; i--) n++; return n; };
    const w = run("W"), l = run("L");
    const adj = (w >= 2 ? 1 : 0) + (w >= 4 ? 1 : 0) - (l >= 1 ? 1 : 0) - (l >= 3 ? 1 : 0);
    return Math.max(0, Math.min(LEVELS.length - 1, base + adj));
  }
  // Bot move for a practice seat at the given level. Casual sometimes picks a random card move (never a
  // pointless draw or pass when a card can be played); Normal plays the 7.2 classic strategy (CUBots.classic,
  // from the seat's own view) where it is loaded, otherwise the engine bot; Expert uses the coach's own
  // recommendation for that seat (from the seat's own view only) when it is legal.
  function pickBot(E, s, p, level, rnd = Math.random, smart = null) {
    const legal = E.legal(s, p);
    if (!legal.length) return null;
    if (level <= 0) {
      if (["blackjack", "ochko"].includes(s.id)) {
        const v = E.view(s, p);
        return legal.find((a) => a.type === (v.total < 14 ? "hit" : "stand")) || legal[0];
      }
      const cards = legal.filter((a) => a.id !== undefined);
      if (cards.length > 1 && rnd() < 0.5) return cards[Math.floor(rnd() * cards.length)];
      return E.botAction(s, p) || legal[0];
    }
    if (level >= 2 && smart) {
      try {
        const a = smart(E.view(s, p));
        const ok = a && legal.find((x) => Object.keys(x).length === Object.keys(a).length && Object.keys(x).every((k) => x[k] === a[k]));
        if (ok) return ok;
      } catch {}
    }
    const C = root.CUBots && root.CUBots.classic;
    if (level === 1 && C && C.supports(s.id)) {
      try {
        const a = C.act(E, s, p, { level: "normal", rand: rnd });
        const ok = a && legal.find((x) => C.sameAction(x, a));
        if (ok) return ok;
      } catch {}
    }
    return E.botAction(s, p) || legal[0];
  }
  root.CUCoachAdapt = { KEY, QUICK_MS, LEVELS, normalize, read, write, answer, result, botLevel, pickBot };
  if (typeof module !== "undefined") module.exports = root.CUCoachAdapt;
})(typeof window === "undefined" ? globalThis : window);

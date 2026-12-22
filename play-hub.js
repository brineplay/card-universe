/* Card Universe 7.4 — play hub: favorite games, recently played and match history.

   Data (window.CUPlayHub)
   - Favorites, recently played and the last few matches are synced: they live in localStorage 'cu-profile' under
     the sub-key `hub` ({f, r, h}), which cloud-sync.js merges (mergeHub): favorites by their newest change, recent
     games and matches by id, each list capped.
       f: {gameId: ms}          a favorite since ms (> 0) or removed at ms (< 0), so a removal also syncs
       r: [recent]              newest first, at most MAX_RECENT
       h: [match]               newest first, the last MAX_SYNC matches (compact)
       c: ms                    when the history was cleared (older matches from other devices stay away)
   - The full local history (MAX_LOCAL matches) stays on this device in 'cu-play-hub-v1' ({v:1, h:[match]}).
     Coach Max reviews are kept on the device too, so the review id of a match is only stored here.
   - A recent game: {g, n, p, m, t}       game id, label ("Durak · Transfer"), replay link, mode, time
     A match: {i, g, n, m, r, o, s, t, d, p, rv?}
       i id · g game id · n label · m mode (solo, single, party, local, friend, arena, ranked, cup, practice, chips)
       r result: 'w' won, 'l' lost, 'd' draw · o opponents [[name, 1 if a bot]] · s score text · t end time (ms)
       d duration in seconds (0 when unknown) · p replay link · rv the Coach Max review id (device only)
   Game pages call begin(slot, info) when a match starts (it also updates "recently played") and
   finish(slot, info) when it ends. A slot is one running match per page ('lib', 'uno', a party round…).
   Never touches coins, quests, achievements or ranked results. */
(function (root) {
  "use strict";
  const doc = root.document;
  const LOCAL = "cu-play-hub-v1",
    PROFILE = "cu-profile",
    MAX_LOCAL = 150,
    MAX_SYNC = 25,
    MAX_RECENT = 8,
    MAX_FAV = 60,
    REVIEWS = "cu-coach-reviews-v1";
  const T = (s) => (root.CardLocales && root.CardLocales.t ? root.CardLocales.t(s) : s);
  const fill = (s, ...a) => a.reduce((x, v, i) => x.split("{" + i + "}").join(v), T(s));
  const lang = () => (root.CardLocales && root.CardLocales.get ? root.CardLocales.get() : "en");

  /* ---------- the games ---------- */
  // Games that are not PartyEngine registry modules (games-meta.js adds the rest).
  // [id, English name, tile art, accent, default link]
  const BASE = [
    ["durak", "Durak", "♠", "#275d48", "library.html?game=durak"],
    ["eights", "Crazy Eights", "8♣", "#493c85", "library.html?game=eights"],
    ["fish", "Go Fish", "♣", "#24567b", "library.html?game=fish"],
    ["war", "War", "⚔", "#805331", "library.html?game=war"],
    ["ochko", "Russian Twenty-One", "21", "#795330", "library.html?game=ochko"],
    ["blackjack", "Blackjack", "A♠", "#4b426e", "library.html?game=blackjack"],
    ["nine", "Devyatka", "9♦", "#285d72", "library.html?game=nine"],
    ["akulina", "Akulina", "Q♠", "#653f69", "library.html?game=akulina"],
    ["uno", "UNO", "UNO", "#a3343f", "uno.html"],
    ["101", "101 — Sto odno", "101", "#913346", "party.html?game=101&solo=1"],
    ["thousand", "1000 — Thousand", "1000", "#3b7055", "party.html?game=thousand&solo=1"],
    ["cheat", "Cheat", "J♠", "#635089", "party.html?game=cheat&solo=1"],
    ["president", "President", "♛", "#346080", "party.html?game=president&solo=1"],
    ["hearts", "Hearts", "♥", "#ab3948", "party.html?game=hearts&solo=1"],
    ["spades", "Spades", "♠", "#374658", "party.html?game=spades&solo=1"],
    ["rummy", "Rummy", "7♦", "#866937", "party.html?game=rummy&solo=1"],
    ["poker", "Poker", "A♠", "#9b7d45", "poker.html"],
    ["solitaire", "Solitaire", "K♣", "#327366", "solitaire.html"],
  ];
  const UNO = ["classic", "mercy", "flip", "wild", "attack", "flex", "go", "junior", "party", "teams", "chaos"];
  const ID_RE = /^[a-z0-9][a-z0-9:_-]{0,39}$/;
  // The hub's game for an engine or page id: every Durak variant is Durak, every UNO edition UNO, both pokers Poker.
  function gameOf(id) {
    id = String(id || "").toLowerCase();
    if (id.startsWith("durak")) return "durak";
    if (UNO.includes(id)) return "uno";
    if (id.startsWith("poker")) return "poker";
    return ID_RE.test(id) ? id : "";
  }
  function catalog() {
    const out = BASE.map(([id, name, art, accent, href]) => ({ id, name, art, accent, href }));
    const G = root.CUGames;
    if (G && G.all)
      for (const m of G.all())
        if (!out.some((x) => x.id === m.id)) out.push({ id: m.id, name: m.name, art: m.art || "🃏", accent: m.accent || "#30465a", href: m.href });
    return out;
  }
  function game(id) {
    id = gameOf(id);
    return catalog().find((x) => x.id === id) || (id ? { id, name: id, art: "🃏", accent: "#30465a", href: "library.html", unknown: true } : null);
  }
  const gameName = (id) => {
    const g = game(id);
    return g ? T(g.name) : "";
  };

  /* ---------- storage ---------- */
  const str = (v, n) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, n) : "");
  const num = (v) => (Number.isFinite(v) && v >= 0 ? Math.round(v) : 0);
  // Only same-site links to known pages may be replayed.
  const LINK_RE = /^(library|uno|party|poker|solitaire|friend|arena)\.html(\?[\w%=&.:,+-]{0,240})?$/;
  const link = (v) => (typeof v === "string" && LINK_RE.test(v) ? v : "");
  const MODES = ["solo", "single", "party", "local", "friend", "arena", "ranked", "cup", "practice", "chips"];
  function cleanMatch(x, device) {
    if (!x || typeof x !== "object") return null;
    const i = str(x.i, 64),
      g = gameOf(x.g),
      t = num(x.t);
    if (!i || !g || !t || !["w", "l", "d"].includes(x.r)) return null;
    const out = {
      i,
      g,
      n: str(x.n, 48),
      m: MODES.includes(x.m) ? x.m : "solo",
      r: x.r,
      o: (Array.isArray(x.o) ? x.o : [])
        .slice(0, 6)
        .map((o) => (Array.isArray(o) ? [str(o[0], 24), o[1] ? 1 : 0] : [str(o, 24), 0]))
        .filter((o) => o[0]),
      s: str(x.s, 60),
      t,
      d: Math.min(num(x.d), 86400),
      p: link(x.p),
    };
    if (device && typeof x.rv === "string" && /^[a-z0-9-]{1,48}$/.test(x.rv)) out.rv = x.rv;
    return out;
  }
  function cleanRecent(x) {
    if (!x || typeof x !== "object") return null;
    const g = gameOf(x.g),
      t = num(x.t),
      p = link(x.p);
    if (!g || !t || !p) return null;
    return { g, n: str(x.n, 48), p, m: MODES.includes(x.m) ? x.m : "solo", t };
  }
  function readJSON(k) {
    try {
      const v = JSON.parse(root.localStorage.getItem(k) || "null");
      return v && typeof v === "object" && !Array.isArray(v) ? v : null;
    } catch (e) {
      return null;
    }
  }
  function profile() {
    return readJSON(PROFILE) || {};
  }
  function synced() {
    const h = profile().hub;
    return h && typeof h === "object" && !Array.isArray(h) ? h : {};
  }
  function writeSynced(fn) {
    try {
      const p = profile(),
        h = synced();
      const next = fn({
        f: h.f && typeof h.f === "object" && !Array.isArray(h.f) ? { ...h.f } : {},
        r: Array.isArray(h.r) ? h.r.slice() : [],
        h: Array.isArray(h.h) ? h.h.slice() : [],
        ...(num(h.c) ? { c: num(h.c) } : {}),
      });
      p.hub = next;
      root.localStorage.setItem(PROFILE, JSON.stringify(p));
    } catch (e) {}
    changed();
  }
  function localHistory() {
    const x = readJSON(LOCAL);
    return x && x.v === 1 && Array.isArray(x.h) ? x.h.map((e) => cleanMatch(e, true)).filter(Boolean) : [];
  }
  function writeLocal(list) {
    let h = list.slice(0, MAX_LOCAL);
    // Stay well inside the browser's storage: drop the oldest matches if the list ever grows past 60 KB.
    let json = JSON.stringify({ v: 1, h });
    while (json.length > 60000 && h.length > 10) {
      h = h.slice(0, Math.floor(h.length * 0.8));
      json = JSON.stringify({ v: 1, h });
    }
    try {
      root.localStorage.setItem(LOCAL, json);
    } catch (e) {}
  }
  let notifyQueued = false;
  function changed() {
    if (notifyQueued) return;
    notifyQueued = true;
    setTimeout(() => {
      notifyQueued = false;
      try {
        root.dispatchEvent(new CustomEvent("cu-play-hub-change"));
      } catch (e) {}
    }, 0);
  }

  /* ---------- favorites ---------- */
  function favMap() {
    const f = synced().f;
    const out = {};
    if (f && typeof f === "object" && !Array.isArray(f)) for (const [k, v] of Object.entries(f)) if (gameOf(k) === k && Number.isFinite(v) && v !== 0) out[k] = v;
    return out;
  }
  // Favorite ids, oldest first (the order they were starred in).
  function favorites() {
    return Object.entries(favMap())
      .filter(([, v]) => v > 0)
      .sort((a, b) => a[1] - b[1])
      .map(([k]) => k);
  }
  const isFav = (id) => (favMap()[gameOf(id)] || 0) > 0;
  function setFav(id, on) {
    id = gameOf(id);
    if (!id) return false;
    const now = Date.now();
    writeSynced((h) => {
      h.f[id] = on ? now : -now;
      // Keep the newest changes only.
      const keys = Object.keys(h.f);
      if (keys.length > MAX_FAV) keys.sort((a, b) => Math.abs(h.f[a]) - Math.abs(h.f[b])).slice(0, keys.length - MAX_FAV).forEach((k) => delete h.f[k]);
      return h;
    });
    return !!on;
  }
  const toggleFav = (id) => setFav(id, !isFav(id));

  /* ---------- recently played ---------- */
  function recent(limit = MAX_RECENT) {
    const list = (Array.isArray(synced().r) ? synced().r : []).map(cleanRecent).filter(Boolean);
    list.sort((a, b) => b.t - a.t);
    const seen = new Set(),
      out = [];
    for (const x of list) {
      const k = x.g + "|" + x.n;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(x);
    }
    return out.slice(0, limit);
  }
  function addRecent(x) {
    const r = cleanRecent({ ...x, t: Date.now() });
    if (!r) return;
    writeSynced((h) => {
      h.r = [r, ...h.r.map(cleanRecent).filter((y) => y && !(y.g === r.g && y.n === r.n))].slice(0, MAX_RECENT);
      return h;
    });
  }

  /* ---------- matches ---------- */
  const slots = new Map();
  // A match starts. info: {game, label, href, mode}. Calling it again for the same key does nothing.
  function begin(slot, info = {}) {
    const key = String(info.key || slot);
    const cur = slots.get(slot);
    if (cur && cur.key === key) return;
    slots.set(slot, { key, at: Date.now(), info });
    if (info.game && info.href) addRecent({ g: info.game, n: info.label || gameName(info.game), p: info.href, m: info.mode });
  }
  // A match ended. info: {id, game, label, mode, result ('w'|'l'|'d'), opponents [[name, bot]], score, href, start}
  function finish(slot, info = {}) {
    const s = slots.get(slot);
    slots.delete(slot);
    const now = Date.now(),
      start = num(info.start) || (s && s.at) || 0;
    const g = gameOf(info.game || (s && s.info.game));
    if (!g) return null;
    const e = cleanMatch(
      {
        i: info.id || g + "-" + now.toString(36) + "-" + Math.random().toString(36).slice(2, 8),
        g,
        n: info.label || (s && s.info.label) || gameName(g),
        m: info.mode || (s && s.info.mode) || "solo",
        r: info.result,
        o: info.opponents,
        s: info.score,
        t: now,
        d: start ? (now - start) / 1000 : 0,
        p: info.href || (s && s.info.href) || "",
        rv: info.review || reviewId(g, start),
      },
      true,
    );
    if (!e) return null;
    const local = localHistory();
    if (local.some((x) => x.i === e.i) || all().some((x) => x.i === e.i)) return null;
    writeLocal([e, ...local]);
    const { rv, ...compact } = e;
    compact.o = compact.o.slice(0, 4).map(([n, b]) => [n.slice(0, 16), b]);
    writeSynced((h) => {
      h.h = [compact, ...h.h.map((x) => cleanMatch(x, false)).filter((x) => x && x.i !== e.i)].slice(0, MAX_SYNC);
      return h;
    });
    if (e.p) addRecent({ g: e.g, n: e.n, p: e.p, m: e.m });
    // 7.9: challenges-core.js counts games played with friends (mode party or local) from this event.
    try { if (root.dispatchEvent && typeof CustomEvent === "function") root.dispatchEvent(new CustomEvent("cu-match-finished", { detail: { id: e.i, game: e.g, mode: e.m, result: e.r } })); } catch (_) {}
    return e;
  }
  // The Coach Max log of this match, if the page recorded one (its id is the review's id once reviewed).
  function reviewId(g, start) {
    const A = root.CUCoachAnalyzer;
    if (!A) return "";
    try {
      const cur = A.current && A.current(),
        fin = A.finished && A.finished();
      for (const log of [cur, fin]) {
        if (!log || gameOf(log.game) !== g) continue;
        if (log === fin && log.end && Date.now() - log.end > 120000) continue;
        if (start && log.at && log.at < start - 60000) continue;
        return log.id;
      }
    } catch (e) {}
    return "";
  }
  // Every match: this device's history plus the synced ones from other devices, newest first.
  function all() {
    const map = new Map();
    for (const x of localHistory()) map.set(x.i, x);
    const h = synced(),
      cleared = num(h.c);
    for (const y of Array.isArray(h.h) ? h.h : []) {
      const x = cleanMatch(y, false);
      if (x && x.t > cleared && !map.has(x.i)) map.set(x.i, x);
    }
    return [...map.values()].sort((a, b) => b.t - a.t);
  }
  function history(filter = {}) {
    return all().filter((x) => (!filter.game || x.g === filter.game) && (!filter.mode || x.m === filter.mode));
  }
  function clearHistory() {
    writeLocal([]);
    writeSynced((h) => {
      h.h = [];
      h.c = Date.now();
      return h;
    });
  }
  function savedReviews() {
    try {
      const x = JSON.parse(root.localStorage.getItem(REVIEWS) || "null");
      return new Set(x && Array.isArray(x.list) ? x.list.map((r) => r && r.id).filter(Boolean) : []);
    } catch (e) {
      return new Set();
    }
  }
  const reviewLink = (e, saved = savedReviews()) => (e && e.rv && saved.has(e.rv) ? "review.html?id=" + encodeURIComponent(e.rv) : "");

  /* ---------- text ---------- */
  const MODE_NAME = {
    solo: "Solo vs bots",
    single: "Single player",
    party: "Online party",
    local: "Same device",
    friend: "Friend game",
    arena: "Arena",
    ranked: "Arena · Ranked",
    cup: "Arena · Tournament",
    practice: "Practice chips",
    chips: "Chip table",
  };
  const modeName = (m) => T(MODE_NAME[m] || MODE_NAME.solo);
  const RESULT = { w: "Won", l: "Lost", d: "Draw" };
  const resultName = (r) => T(RESULT[r] || "");
  // Labels and scores are stored in English ("Durak · Transfer", "You 3 · James 1") and translated when shown.
  const labelText = (n) => {
    n = String(n || "");
    const whole = T(n);
    return whole !== n ? whole : n.split(" · ").map(T).join(" · ");
  };
  const scoreText = (s) =>
    String(s || "")
      .split(" · ")
      .map((part) => part.replace(/^(.*\S) (\S+)$/, (m, who, n) => T(who) + " " + n))
      .join(" · ");
  function ago(t) {
    const s = Math.round((t - Date.now()) / 1000);
    let rtf;
    try {
      rtf = new Intl.RelativeTimeFormat(lang(), { numeric: "auto" });
    } catch (e) {
      return new Date(t).toLocaleString();
    }
    const a = Math.abs(s);
    if (a < 60) return rtf.format(0, "second");
    if (a < 3600) return rtf.format(Math.round(s / 60), "minute");
    if (a < 86400) return rtf.format(Math.round(s / 3600), "hour");
    if (a < 86400 * 7) return rtf.format(Math.round(s / 86400), "day");
    return when(t);
  }
  function when(t) {
    try {
      return new Date(t).toLocaleString(lang(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    } catch (e) {
      return new Date(t).toLocaleString();
    }
  }
  function duration(sec) {
    sec = Math.round(sec || 0);
    if (!sec) return "";
    if (sec < 60) return fill("{0} s", sec);
    const m = Math.floor(sec / 60),
      h = Math.floor(m / 60);
    if (h) return fill("{0} h {1} min", h, m % 60);
    return fill("{0} min {1} s", m, sec % 60);
  }

  /* ---------- UI helpers ---------- */
  function el(tag, cls, text) {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = String(text);
    return e;
  }
  // A star button that adds or removes a game from favorites and follows changes made elsewhere.
  function star(id, opts = {}) {
    const b = el("button", "cu-fav-star" + (opts.className ? " " + opts.className : ""));
    b.type = "button";
    b.dataset.favGame = gameOf(id);
    const draw = () => {
      const g = b.dataset.favGame,
        on = isFav(g);
      b.setAttribute("aria-pressed", String(on));
      b.classList.toggle("on", on);
      const label = on ? fill("Remove {0} from favorites", gameName(g)) : fill("Add {0} to favorites", gameName(g));
      b.setAttribute("aria-label", label);
      b.title = label;
      b.textContent = on ? "★" : "☆";
      if (opts.text) b.append(el("span", "cu-fav-star-text", on ? T("Favorite") : T("Add to favorites")));
    };
    b.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      toggleFav(b.dataset.favGame);
      root.CardHaptics?.tap?.();
      draw();
    });
    b.setGame = (g) => {
      b.dataset.favGame = gameOf(g);
      draw();
    };
    root.addEventListener("cu-play-hub-change", draw);
    root.addEventListener("app-language", draw);
    root.addEventListener("cu-cloud-applied", draw);
    draw();
    return b;
  }
  function resultBadge(r) {
    const b = el("span", "cu-hub-result r-" + r, resultName(r));
    return b;
  }
  // A recent game as a card with "Play again".
  function recentCard(x) {
    const g = game(x.g) || {};
    const a = el("a", "cu-recent");
    a.href = x.p;
    a.style.setProperty("--accent", g.accent || "#30465a");
    const art = el("span", "cu-recent-art", g.art || "🃏");
    art.setAttribute("aria-hidden", "true");
    const text = el("span", "cu-recent-text");
    text.append(el("strong", "", labelText(x.n) || gameName(x.g)), el("small", "", modeName(x.m) + " · " + ago(x.t)));
    a.append(art, text, el("span", "cu-recent-go", T("Play again")));
    a.setAttribute("aria-label", T("Play again") + ": " + (labelText(x.n) || gameName(x.g)) + ", " + modeName(x.m));
    return a;
  }
  function favTile(id) {
    const g = game(id);
    if (!g) return null;
    const a = el("a", "cu-fav-tile");
    a.href = g.href;
    a.style.setProperty("--accent", g.accent);
    const art = el("span", "cu-fav-art", g.art);
    art.setAttribute("aria-hidden", "true");
    a.append(art, el("strong", "", T(g.name)));
    return a;
  }

  /* ---------- Home: favorites first, then recently played ---------- */
  function mountHome() {
    if (!doc || !doc.body.classList.contains("cu-home")) return;
    const play = [...doc.querySelectorAll(".cu-heading-row")].find((r) => r.nextElementSibling && r.nextElementSibling.classList.contains("cu-launch"));
    if (!play) return;
    const box = el("section", "cu-playhub");
    box.id = "cuPlayHub";
    box.setAttribute("aria-label", T("Your games"));
    play.before(box);
    let last = "";
    const draw = () => {
      const favs = favorites().filter((id) => game(id) && !game(id).unknown),
        rec = recent(4);
      const key = JSON.stringify([favs, rec.map((x) => [x.g, x.n, x.p, Math.floor((Date.now() - x.t) / 60000)]), lang()]);
      if (key === last) return;
      last = key;
      box.replaceChildren();
      const head = el("div", "cu-heading-row");
      head.append(el("h2", "", T("Your games")));
      const hist = el("a", "cu-playhub-link", T("Match history") + " →");
      hist.href = "history.html";
      head.append(hist);
      box.append(head);
      if (favs.length) {
        const row = el("div", "cu-fav-row");
        row.setAttribute("aria-label", T("Favorites"));
        for (const id of favs) {
          const t = favTile(id);
          if (t) row.append(t);
        }
        box.append(el("h3", "cu-playhub-sub", "★ " + T("Favorites")), row);
      }
      if (rec.length) {
        const list = el("div", "cu-recent-list");
        for (const x of rec) list.append(recentCard(x));
        box.append(el("h3", "cu-playhub-sub", T("Recently played")), list);
      }
      if (!favs.length && !rec.length) {
        const p = el("p", "cu-playhub-empty");
        p.append(el("span", "", T("Star your favorite games in the library and they will show up here, with your recent matches.") + " "));
        const a = el("a", "", T("Open the library") + " →");
        a.href = "library.html";
        p.append(a);
        box.append(p);
      }
    };
    draw();
    for (const ev of ["cu-play-hub-change", "app-language", "cu-cloud-applied", "pageshow", "focus"]) root.addEventListener(ev, draw);
    setInterval(draw, 60000);
  }

  /* ---------- library: stars on tiles, favorites first, recently played ---------- */
  function tileGame(t) {
    if (t.dataset.game) return t.dataset.game;
    if (t.dataset.cuGame) return t.dataset.cuGame;
    const h = t.getAttribute("href") || "";
    const m = /[?&]game=([^&]+)/.exec(h);
    if (m) return gameOf(decodeURIComponent(m[1]));
    if (/^poker\.html/.test(h)) return "poker";
    if (/^solitaire\.html/.test(h)) return "solitaire";
    if (/^uno\.html/.test(h)) return "uno";
    return "";
  }
  function mountLibrary() {
    const box = doc && doc.querySelector("main.classic-app #menu .tiles");
    if (!box) return;
    const wrapAll = () => {
      let n = box.querySelectorAll(".cu-fav-wrap").length;
      for (const t of [...box.children]) {
        if (!t.classList.contains("tile")) continue;
        const id = gameOf(tileGame(t));
        if (!id) continue;
        const w = el("div", "cu-fav-wrap");
        w.dataset.order = String(n++);
        w.dataset.favGame = id;
        t.before(w);
        w.append(t, star(id, { className: "cu-fav-on-tile" }));
      }
    };
    const order = () => {
      const favs = favorites();
      const ws = [...box.querySelectorAll(":scope > .cu-fav-wrap")];
      const rank = (w) => {
        const i = favs.indexOf(w.dataset.favGame);
        return i >= 0 ? i : 1000 + Number(w.dataset.order);
      };
      const sorted = ws.slice().sort((a, b) => rank(a) - rank(b));
      if (sorted.some((w, i) => w !== ws[i])) for (const w of sorted) box.append(w);
      for (const w of ws) w.classList.toggle("is-fav", favs.includes(w.dataset.favGame));
    };
    wrapAll();
    order();
    // Recently played and match history above the list.
    const strip = el("div", "cu-lib-hub");
    const head = doc.querySelector("#menu .library-head");
    (head || box).before(strip);
    let last = "";
    const drawStrip = () => {
      const rec = recent(3);
      const key = JSON.stringify([rec.map((x) => [x.g, x.n, x.p, Math.floor((Date.now() - x.t) / 60000)]), lang()]);
      if (key === last) return;
      last = key;
      strip.replaceChildren();
      const row = el("div", "cu-lib-hub-head");
      row.append(el("h2", "", T("Recently played")));
      const a = el("a", "cu-playhub-link", T("Match history") + " →");
      a.href = "history.html";
      row.append(a);
      strip.append(row);
      if (rec.length) {
        const list = el("div", "cu-recent-list cu-recent-compact");
        for (const x of rec) list.append(recentCard(x));
        strip.append(list);
      } else strip.append(el("p", "cu-playhub-empty", T("Your last games will show up here, ready to play again with the same settings.")));
    };
    drawStrip();
    // Star for the game chosen in the match setup.
    const sel = doc.getElementById("selected");
    if (sel) {
      const params = new URLSearchParams(location.search);
      const first = ["durak", "eights", "fish", "war", "ochko", "blackjack", "nine", "akulina"].includes(params.get("game")) ? params.get("game") : "durak";
      const s = star(first, { className: "cu-fav-setup" });
      sel.after(s);
      box.addEventListener("click", (e) => {
        const t = e.target.closest && e.target.closest("button.tile[data-game]");
        if (t) s.setGame(t.dataset.game);
      });
    }
    const again = () => {
      order();
      drawStrip();
    };
    for (const ev of ["cu-play-hub-change", "app-language", "cu-cloud-applied", "pageshow"]) root.addEventListener(ev, again);
  }

  /* ---------- game pages: a star next to the game's name ---------- */
  function mountPage() {
    if (!doc) return;
    const page = (location.pathname.split("/").pop() || "index.html").toLowerCase();
    const at = (sel, id, cls) => {
      const e = doc.querySelector(sel);
      if (e && !e.parentNode.querySelector(".cu-fav-star")) e.after(star(id, { className: cls || "cu-fav-page" }));
    };
    if (page === "uno.html") at("#setup #selected", "uno");
    else if (page === "poker.html") at("#pkMenu h1, .pk-hero h1, main h1", "poker");
    else if (page === "solitaire.html") at("main h1, header h1, .sol-title", "solitaire");
    else if (page === "friend.html") at("#hero", "durak");
    else if (page === "party.html") {
      const g = new URLSearchParams(location.search).get("game");
      if (new URLSearchParams(location.search).get("solo") === "1" && gameOf(g)) at("#directTitle", gameOf(g));
    }
  }

  function init() {
    try {
      mountHome();
      mountLibrary();
      mountPage();
    } catch (e) {
      console.warn("Play hub unavailable:", e);
    }
  }
  if (doc) {
    if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", init, { once: true });
    else init();
    // Another tab finished a match or changed a favorite.
    root.addEventListener("storage", (e) => {
      if (e.key === PROFILE || e.key === LOCAL) changed();
    });
  }

  root.CUPlayHub = {
    version: 1,
    LOCAL,
    MAX_LOCAL,
    MAX_SYNC,
    MAX_RECENT,
    gameOf,
    catalog,
    game,
    gameName,
    favorites,
    isFav,
    setFav,
    toggleFav,
    recent,
    begin,
    finish,
    history,
    all,
    clearHistory,
    reviewLink,
    savedReviews,
    modeName,
    resultName,
    labelText,
    scoreText,
    ago,
    when,
    duration,
    star,
    recentCard,
    resultBadge,
    MODE_NAME,
  };
})(typeof window !== "undefined" ? window : globalThis);

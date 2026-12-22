/* Card Universe 7.4 — match history page (history.html). Data comes from play-hub.js (window.CUPlayHub):
   the matches kept on this device plus the last few synced from the account's other devices.
   Filters: game and mode (?game=<id> preselects a game). A match with a saved Coach Max review links to it. */
(function () {
  "use strict";
  const H = window.CUPlayHub,
    root = document.getElementById("cuMh");
  if (!H || !root) return;
  const T = (s) => (window.CardLocales && CardLocales.t ? CardLocales.t(s) : s);
  const fill = (s, ...a) => a.reduce((x, v, i) => x.split("{" + i + "}").join(v), T(s));
  const PAGE = 30;
  const params = new URLSearchParams(location.search);
  let game = H.gameOf(params.get("game") || ""),
    mode = H.MODE_NAME[params.get("mode")] ? params.get("mode") : "",
    shown = PAGE;
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = String(text);
    return e;
  }
  function option(value, text, selected) {
    const o = el("option", "", text);
    o.value = value;
    o.selected = selected;
    return o;
  }
  function opponents(list) {
    if (!list.length) return "";
    return list.map(([n, bot]) => (bot ? "🤖 " : "") + T(n)).join(", ");
  }
  function item(e, saved) {
    const li = el("li", "cu-mh-item");
    const g = H.game(e.g) || {};
    const art = el("span", "cu-recent-art", g.art || "🃏");
    art.style.setProperty("--accent", g.accent || "#30465a");
    art.setAttribute("aria-hidden", "true");
    const body = el("div", "cu-mh-body");
    const top = el("div", "cu-mh-top");
    top.append(el("strong", "", H.labelText(e.n) || H.gameName(e.g)), H.resultBadge(e.r));
    const meta = [H.modeName(e.m), H.when(e.t)];
    const d = H.duration(e.d);
    if (d) meta.push(d);
    body.append(top, el("small", "cu-mh-meta", meta.join(" · ")));
    const who = opponents(e.o);
    if (who) {
      const w = el("span", "cu-mh-who", (e.o.length === 1 ? T("Opponent") : T("Opponents")) + ": " + who);
      w.setAttribute("data-user-text", "");
      body.append(w);
    }
    if (e.s) {
      const s = el("span", "cu-mh-score", T("Score") + ": " + H.scoreText(e.s));
      s.setAttribute("data-user-text", "");
      body.append(s);
    }
    const actions = el("div", "cu-mh-actions");
    if (e.p) {
      const a = el("a", "primary", T("Play again"));
      a.href = e.p;
      a.setAttribute("aria-label", T("Play again") + ": " + (H.labelText(e.n) || H.gameName(e.g)));
      actions.append(a);
    }
    const rv = H.reviewLink(e, saved);
    if (rv) {
      const a = el("a", "", "📊 " + T("Coach Max review"));
      a.href = rv;
      actions.append(a);
    }
    const arenaId = /^arena:(.+)$/.exec(e.i || "");
    if (arenaId) {
      // 7.3 Arena replays: the server keeps each player's last 20 matches.
      const a = el("a", "", "🎬 " + T("Replay"));
      a.href = "replay.html?id=" + encodeURIComponent(arenaId[1]);
      actions.append(a);
    }
    if (actions.children.length) body.append(actions);
    li.append(art, body);
    return li;
  }
  // The page: header and filters are built once (the app's dropdowns wrap the selects); the rest is redrawn.
  let gs, ms, results;
  function build() {
    root.replaceChildren();
    const back = el("a", "cu-back", "⌂ " + T("Home"));
    back.href = "index.html";
    back.dataset.cuLabel = "home";
    root.append(back, el("h1", "", T("Match history")), el("p", "cu-mh-intro", T("Your finished matches in every mode, newest first.")));
    const filters = el("div", "cu-mh-filters");
    const gl = el("label", "", T("Game")),
      ml = el("label", "", T("Mode"));
    gs = el("select");
    gs.id = "cuMhGame";
    ms = el("select");
    ms.id = "cuMhMode";
    gs.onchange = () => {
      game = gs.value;
      shown = PAGE;
      sync();
      draw();
    };
    ms.onchange = () => {
      mode = ms.value;
      shown = PAGE;
      sync();
      draw();
    };
    gl.append(gs);
    ml.append(ms);
    filters.append(gl, ml);
    results = el("div", "cu-mh-results");
    root.append(filters, results);
    draw();
  }
  // Only games and modes that appear in the history are offered (plus the one chosen).
  function options(everything) {
    const ids = [...new Set(everything.map((e) => e.g))].sort((a, b) => H.gameName(a).localeCompare(H.gameName(b)));
    if (game && !ids.includes(game)) ids.unshift(game);
    const want = [["", T("All games")], ...ids.map((id) => [id, H.gameName(id)])];
    const modes = [...new Set(everything.map((e) => e.m))];
    if (mode && !modes.includes(mode)) modes.unshift(mode);
    const wantM = [["", T("All modes")], ...Object.keys(H.MODE_NAME).filter((m) => modes.includes(m)).map((m) => [m, H.modeName(m)])];
    for (const [s, list, value] of [
      [gs, want, game],
      [ms, wantM, mode],
    ]) {
      const same = s.options.length === list.length && list.every(([v, x], i) => s.options[i].value === v && s.options[i].textContent === x);
      if (!same) s.replaceChildren(...list.map(([v, x]) => option(v, x, v === value)));
      s.value = value;
    }
  }
  function draw() {
    const everything = H.all();
    options(everything);
    const list = everything.filter((e) => (!game || e.g === game) && (!mode || e.m === mode));
    results.replaceChildren();
    // Summary of what the filters show.
    const won = list.filter((e) => e.r === "w").length,
      lost = list.filter((e) => e.r === "l").length;
    const stats = el("div", "cu-mh-stats");
    stats.setAttribute("aria-label", T("Summary"));
    for (const [v, k] of [
      [list.length, T("Matches")],
      [won, T("Wins")],
      [lost, T("Losses")],
      [list.length ? Math.round((won / list.length) * 100) + "%" : "—", T("Win rate")],
    ]) {
      const d = el("div");
      d.append(el("b", "", v), el("small", "", k));
      stats.append(d);
    }
    results.append(stats);
    if (!list.length) {
      const p = el("p", "cu-mh-empty");
      p.append(el("span", "", (everything.length ? T("No matches match these filters.") : T("No finished matches yet. Play a game and it will show up here.")) + " "));
      const a = el("a", "", T("Open the library") + " →");
      a.href = "library.html";
      p.append(a);
      results.append(p);
    } else {
      const saved = H.savedReviews();
      const ul = el("ul", "cu-mh-list");
      for (const e of list.slice(0, shown)) ul.append(item(e, saved));
      results.append(ul);
      if (list.length > shown) {
        const more = el("button", "cu-mh-more", fill("Show more ({0} left)", list.length - shown));
        more.type = "button";
        more.onclick = () => {
          shown += PAGE;
          draw();
          ul.children[shown - PAGE]?.querySelector("a")?.focus();
        };
        results.append(more);
      }
    }
    const foot = el("div", "cu-mh-foot");
    const links = el("div", "cu-mh-links");
    const opp = el("a", "", "⚔️ " + T("Recent Arena opponents"));
    opp.href = "friends.html#recent";
    const rp = el("a", "", "🎬 " + T("Arena replays"));
    rp.href = "replay.html";
    links.append(opp, rp);
    foot.append(links);
    foot.append(el("span", "", fill("This device keeps your last {0} matches. The last {1} sync to your account, with your favorites and recent games.", H.MAX_LOCAL, H.MAX_SYNC)));
    if (everything.length) {
      const clear = el("button", "", T("Clear history"));
      clear.type = "button";
      clear.onclick = () => {
        if (!confirm(T("Clear your match history on this device and your account? Favorites and recent games stay."))) return;
        H.clearHistory();
        draw();
      };
      foot.append(clear);
    }
    results.append(foot);
  }
  function sync() {
    const q = new URLSearchParams();
    if (game) q.set("game", game);
    if (mode) q.set("mode", mode);
    try {
      history.replaceState(null, "", "history.html" + (q.toString() ? "?" + q : ""));
    } catch (e) {}
  }
  build();
  let queued = false;
  const again = (rebuild) => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      if (rebuild) build();
      else draw();
    });
  };
  window.addEventListener("app-language", () => again(true));
  for (const ev of ["cu-play-hub-change", "cu-cloud-applied", "pageshow"]) window.addEventListener(ev, () => again(false));
})();

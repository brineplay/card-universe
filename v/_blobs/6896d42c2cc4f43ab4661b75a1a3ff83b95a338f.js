/* Coach Max 2.0 (7.1): mastery dashboard, "Practice plan from Max" and practice drills on tutorial.html.
   Reads CUMastery (synced, filled by the post-match analyser), writes only CUMastery.lessonDone() for finished
   drills and the device-only adaptive state (coach-adapt.js). Practice gives no coins, quests, season XP,
   achievements or ranking points. Data-driven: games come from the mastery save and CUCoachLessons, skills from
   CUMastery.TAGS, drills from CUCoachDrills, so a new game only needs entries in those registries. */
(function () {
  "use strict";
  const T = window.CUTutorial, M = window.CUMastery, D = window.CUCoachDrills, AD = window.CUCoachAdapt,
    L = window.CUCoachLessons, E = window.PartyEngine, B = window.CUCoachBeginner, coach = window.CUCoach, H = window.CUCoachHints;
  if (!T || !D || !L || !E) return;
  const $ = (id) => document.getElementById(id);
  const REVIEWS = "cu-coach-reviews-v1";
  const { el, btn } = T;
  // Each sentence becomes its own text node, so the page translator matches every sentence on its own.
  const SENT = /(?<=[.!?…])\s+(?=[A-Z0-9¡¿"“‘(♠♥♦♣])/;
  const parts = (s) => (s ? String(s).split(SENT) : []);
  function fill(node, text) {
    node.replaceChildren();
    [text].flat(3).flatMap((t) => (typeof t === "string" ? parts(t) : [])).forEach((t, i) => { if (i) node.append(" "); node.append(t); });
    return node;
  }
  const para = (tag, cls, text) => fill(el(tag, cls), text);
  const home = $("academy"), planArea = $("planArea"), drillArea = $("drillArea");
  const gameName = (g) => coach?.names?.[g] || L.entries[g]?.name || window.CUCoachAnalyzer?.NAMES?.[g] || { durak: "Durak", uno: "UNO" }[g] || g;
  const mastery = () => (M ? M.read() : { g: {}, r: [], l: { done: [], at: {} } });
  const tags = () => (M ? M.TAGS : {});
  const tagTitle = (t) => tags()[t]?.title || t;
  // Reviews kept on this device by the post-match analyser (part A); links appear only for ids stored here.
  // Shape (coach-analyzer.js): { v: 1, list: [review, ...] }; CUCoachAnalyzer.loadReviews() reads it.
  function reviewIds() {
    try {
      const A = window.CUCoachAnalyzer;
      let list = typeof A?.loadReviews === "function" ? A.loadReviews() : null;
      if (!list) {
        const x = JSON.parse(localStorage.getItem(REVIEWS) || "null");
        list = x && x.v === 1 && Array.isArray(x.list) ? x.list : [];
      }
      return new Set(list.map((r) => r?.id).filter((id) => typeof id === "string" && id));
    } catch { return new Set(); }
  }
  function svg(tag, attrs = {}) {
    const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
  }
  function sparkline(acc) {
    const w = 132, h = 40, pad = 4, pts = acc.slice(-12);
    // Scale to the player's own range (at least 30 points tall) so small improvements are visible.
    const lo0 = Math.min(...pts), hi0 = Math.max(...pts), span = Math.max(30, hi0 - lo0 + 10);
    const lo = Math.max(0, Math.min(lo0 - 5, 100 - span)), hi = lo + span;
    const y = (v) => h - pad - ((h - 2 * pad) * (v - lo)) / (hi - lo);
    const box = svg("svg", { viewBox: `0 0 ${w} ${h}`, width: w, height: h, class: "ca-spark", role: "img" });
    box.setAttribute("aria-label", "Accuracy trend: " + pts.map((x) => x + "%").join(", "));
    if (70 > lo && 70 < hi) box.append(svg("line", { x1: pad, x2: w - pad, y1: y(70), y2: y(70), class: "ca-spark-guide" }));
    const xy = pts.map((v, i) => [pts.length === 1 ? w / 2 : pad + (i * (w - 2 * pad)) / (pts.length - 1), y(v)]);
    if (xy.length > 1) {
      box.append(svg("polygon", { points: [[xy[0][0], h - pad], ...xy, [xy.at(-1)[0], h - pad]].map((p) => p.join(",")).join(" "), class: "ca-spark-fill" }));
      box.append(svg("polyline", { points: xy.map((p) => p.join(",")).join(" "), class: "ca-spark-line" }));
    }
    if (xy.length) box.append(svg("circle", { cx: xy.at(-1)[0], cy: xy.at(-1)[1], r: 3.4, class: "ca-spark-dot" }));
    return box;
  }
  function trend(acc) {
    if (acc.length < 4) return "";
    const avg = (a) => a.reduce((s, x) => s + x, 0) / a.length, now = avg(acc.slice(-3)), before = avg(acc.slice(-6, -3));
    return now >= before + 3 ? "up" : now <= before - 3 ? "down" : "flat";
  }
  const pct = (x) => Math.max(0, Math.min(100, Math.round(x))) + "%";
  function stat(label, value, cls = "") {
    const s = el("div", "ca-stat " + cls);
    s.append(el("strong", "", String(value)), el("span", "", label));
    return s;
  }
  function portrait(size) {
    const im = el("img", "cu-coach-portrait ca-portrait");
    im.src = "./coach-max.png"; im.alt = "Coach Max"; im.width = size; im.height = size;
    return im;
  }
  // Mastery keys can be a whole family ("durak", "uno") or one lesson id ("hearts").
  const lessonFor = (g) => (T.ids.includes(g) ? g : g === "uno" ? "classic" : T.ids.find((k) => k.startsWith(g + "-")) || null);
  function doneSet() { return new Set(mastery().l.done || []); }
  function scrollToLessons() {
    T.catalog();
    requestAnimationFrame(() => $("catalog")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  // ---------------- dashboard ----------------
  function renderHome() {
    const m = mastery(), done = doneSet();
    const drillsDone = D.drills.filter((d) => done.has(d.id)).length;
    const games = Object.entries(m.g).filter(([, g]) => g.n > 0).map(([id, g]) => ({ id, g, lv: M.levelOf(g) }))
      .sort((a, b) => b.lv.index - a.lv.index || b.g.xp - a.g.xp);
    const total = games.reduce((n, x) => n + x.g.n, 0);
    home.replaceChildren();
    home.classList.toggle("ca-empty", !total);
    if (!total) return renderEmpty(drillsDone);
    const best = games[0], weak = M.weaknesses(null, 3);
    // hero
    const hero = el("div", "ca-hero");
    const intro = el("div", "ca-hero-copy");
    intro.append(el("p", "ca-eyebrow", "Your coach"), el("h2", "", "Your progress with Max"));
    intro.querySelector("h2").id = "caTitle";
    intro.append(para("p", "ca-lead", weak.length ? "Here is how you are doing. Max picked your top weak spots and built a practice plan for them." : "Here is how you are doing. Keep playing and Max will spot what to practice next."));
    const stats = el("div", "ca-stats");
    stats.append(stat("Matches analysed", total), stat("Best game", gameName(best.id), "ca-stat-wide"), stat("Drills done", drillsDone));
    const sub = el("p", "ca-best-level");
    sub.append(el("span", "ca-level-chip ca-lv-" + best.lv.index, best.lv.name));
    stats.children[1].append(sub);
    const cta = el("div", "ca-cta");
    cta.append(btn("🎯 Practice plan from Max", () => openPlan(), "primary"), btn("📚 Pick a lesson", scrollToLessons));
    intro.append(stats, cta);
    hero.append(portrait(104), intro);
    home.append(hero, magicBanner());
    // weak spots + recent reviews
    const grid = el("div", "ca-grid");
    const wk = el("article", "ca-card ca-weak");
    wk.append(el("h3", "", "Your top 3 weak spots"));
    if (!weak.length) wk.append(para("p", "ca-muted", "No weak spots yet. Nice! Max will tell you as soon as he notices one."));
    const peak = Math.max(...weak.map((w) => w.perMatch), 0.01);
    weak.forEach((w, i) => {
      const item = el("div", "ca-weak-item");
      const head = el("div", "ca-weak-head");
      head.append(el("span", "ca-rank", String(i + 1)), el("h4", "", w.title));
      const meter = el("div", "ca-meter");
      const fill = el("span", "");
      fill.style.width = Math.max(8, Math.round((w.perMatch / peak) * 100)) + "%";
      meter.append(fill);
      const tip = el("p", "ca-tip");
      tip.append(el("b", "", "Max’s tip:"), document.createTextNode(" "), el("span", "", w.tip));
      const foot = el("div", "ca-weak-foot");
      foot.append(el("small", "ca-muted", w.perMatch + " per match"));
      if (D.forTag(w.tag).length) foot.append(btn("Practice this", () => startSession(D.plan([w.tag], { done: [...doneSet()], games: games.map((x) => x.id) })[0].drills, w.tag), "ca-small"));
      item.append(head, meter, tip, foot);
      wk.append(item);
    });
    const rv = el("article", "ca-card ca-recent");
    rv.append(el("h3", "", "Recent reviews"));
    const have = reviewIds();
    const list = el("ul", "ca-review-list");
    for (const r of m.r.slice(0, 5)) {
      const li = el("li", "ca-review");
      const main = el("div", "ca-review-main");
      main.append(el("strong", "", gameName(r.g)));
      const meta = el("span", "ca-muted", new Date(r.at || Date.now()).toLocaleDateString(document.documentElement.lang || undefined, { day: "numeric", month: "short" }) + " · " + (r.won ? "Won" : "Lost") + " · " + "Mistakes: " + (r.mist + r.blun));
      main.append(meta);
      const acc = el("span", "ca-acc " + (r.acc >= 80 ? "good" : r.acc >= 60 ? "ok" : "low"), pct(r.acc));
      acc.title = "Accuracy";
      li.append(acc, main);
      if (have.has(r.id)) {
        const a = el("a", "ca-review-link", "Open review");
        a.href = "./review.html?id=" + encodeURIComponent(r.id);
        li.append(a);
      }
      list.append(li);
    }
    if (!m.r.length) rv.append(el("p", "ca-muted", "Your next analysed match will appear here."));
    else rv.append(list);
    grid.append(wk, rv);
    home.append(grid);
    // mastery per game
    const sec = el("div", "ca-section-head");
    sec.append(el("h3", "", "Mastery by game"), el("p", "ca-muted", "Levels need both experience and accuracy, so practice pays off."));
    home.append(sec);
    const wrap = el("div", "ca-mastery");
    for (const x of games) wrap.append(masteryCard(x));
    home.append(wrap);
    home.append(ladder());
  }
  function masteryCard({ id, g, lv }) {
    const c = el("article", "ca-game ca-lv-" + lv.index);
    const head = el("div", "ca-game-head");
    head.append(el("h4", "", gameName(id)), el("span", "ca-level-chip ca-lv-" + lv.index, lv.name));
    const pips = el("div", "ca-pips");
    pips.setAttribute("aria-label", "Level " + (lv.index + 1) + " of " + M.LEVELS.length);
    pips.setAttribute("role", "img");
    for (let i = 0; i < M.LEVELS.length; i++) pips.append(el("i", i <= lv.index ? "on" : ""));
    c.append(head, pips);
    const cur = M.LEVELS[lv.index][1];
    if (lv.next) {
      const bar = el("div", "ca-xp");
      const fill = el("span", "");
      fill.style.width = pct(((g.xp - cur) / Math.max(1, lv.next.xp - cur)) * 100);
      bar.append(fill);
      bar.setAttribute("role", "progressbar");
      bar.setAttribute("aria-valuemin", "0");
      bar.setAttribute("aria-valuemax", String(lv.next.xp));
      bar.setAttribute("aria-valuenow", String(Math.min(g.xp, lv.next.xp)));
      bar.setAttribute("aria-label", "Experience");
      c.append(el("p", "ca-xp-label", "Experience: " + g.xp + " / " + lv.next.xp + " XP"), bar);
      const need = el("div", "ca-need");
      need.append(el("span", "ca-need-title", "Next: " + lv.next.name));
      const req = (ok, text) => { const r = el("span", "ca-req" + (ok ? " ok" : ""), (ok ? "✓ " : "○ ") + text); return r; };
      need.append(req(g.xp >= lv.next.xp, lv.next.xp + " XP"));
      if (lv.next.accuracy) need.append(req(lv.skill >= lv.next.accuracy, lv.next.accuracy + "% accuracy"));
      c.append(need);
      if (lv.next.accuracy && g.acc.length < 3) c.append(el("p", "ca-muted ca-note", "Accuracy counts after 3 analysed matches."));
    } else c.append(el("p", "ca-master", "🏆 Top level reached"));
    const foot = el("div", "ca-game-foot");
    const accBox = el("div", "ca-acc-box");
    const last = g.acc.at(-1), tr = trend(g.acc);
    accBox.append(el("span", "ca-muted", "Accuracy"), el("strong", "ca-trend-" + (tr || "flat"), (last !== undefined ? pct(last) : "–") + (tr === "up" ? " ▲" : tr === "down" ? " ▼" : "")));
    foot.append(accBox, sparkline(g.acc.length ? g.acc : [0]));
    c.append(foot);
    const bottom = el("div", "ca-game-actions");
    bottom.append(el("small", "ca-muted", "Matches analysed: " + g.n));
    const weak = M.weaknesses(id, 3).filter((w) => D.forTag(w.tag).length);
    if (weak.length) bottom.append(btn("Practice", () => startSession(D.plan(weak, { done: [...doneSet()], games: [id] }).flatMap((p) => p.drills).slice(0, 6), weak[0].tag), "ca-small"));
    const lessonId = lessonFor(id);
    if (lessonId) bottom.append(btn("Lesson", () => T.open(lessonId, "lesson"), "ca-small ca-ghost"));
    else if (/^poker-(holdem|draw)$/.test(id)) {
      const a = el("a", "ca-small ca-ghost ca-link-btn", "Lesson");
      a.href = "./poker.html?coach=1&variant=" + id.slice(6);
      bottom.append(a);
    }
    c.append(bottom);
    return c;
  }
  function ladder() {
    const d = el("details", "ca-ladder");
    d.append(el("summary", "", "How mastery levels work"));
    const ol = el("ol", "");
    M.LEVELS.forEach(([name, xp, acc], i) => {
      const li = el("li", "");
      li.append(el("span", "ca-level-chip ca-lv-" + i, name), el("span", "ca-muted", i === 0 ? "Where everyone starts" : xp + " XP" + (acc ? " · " + acc + "% accuracy" : "")));
      ol.append(li);
    });
    d.append(ol, para("p", "ca-muted", "Every analysed match gives experience. Accuracy is the average of your last 10 analysed matches."));
    return d;
  }
  // 7.7: Max also teaches card magic (magic.html).
  function magicBanner() {
    const a = el("a", "ca-magic");
    a.href = "./magic.html";
    const copy = el("span", "ca-magic-copy");
    copy.append(el("strong", "", "🎩 Card magic with Max"), el("small", "", "100 real card tricks. Learn them, set up the deck yourself and fool Max."));
    a.append(copy, el("span", "ca-magic-go", "Open →"));
    return a;
  }
  function renderEmpty(drillsDone) {
    const hero = el("div", "ca-hero ca-hero-empty");
    const copy = el("div", "ca-hero-copy");
    copy.append(el("p", "ca-eyebrow", "Your coach"), para("h2", "", "Hi, I’m Max! Let’s get you started."));
    copy.querySelector("h2").id = "caTitle";
    copy.append(para("p", "ca-lead", "I haven’t seen you play yet. After your matches I review your moves and build a practice plan just for you."));
    const steps = el("ol", "ca-steps");
    [["🃏", "Play any match", "Against bots or friends."], ["🔍", "Max reviews your moves", "Good moves, mistakes and why."], ["🎯", "Practice your weak spots", "Short drills, no coins at stake."]].forEach(([icon, t, s]) => {
      const li = el("li", "");
      li.append(el("span", "ca-step-icon", icon), el("strong", "", t), el("small", "", s));
      steps.append(li);
    });
    const cta = el("div", "ca-cta");
    cta.append(btn("🎯 Start a 2-minute warm-up", () => startSession(D.plan(null, { done: [...doneSet()], per: 2 }).flatMap((p) => p.drills), "warm-up"), "primary"), btn("📚 Pick a lesson", scrollToLessons));
    copy.append(steps, cta);
    if (drillsDone) copy.append(el("p", "ca-muted", "Drills done: " + drillsDone));
    hero.append(portrait(120), copy);
    home.append(hero, magicBanner());
  }

  // ---------------- practice plan ----------------
  function openPlan() {
    focus("plan");
    const m = mastery(), done = doneSet();
    const games = Object.keys(m.g);
    const weak = M ? M.weaknesses(null, 3).filter((w) => D.forTag(w.tag).length) : [];
    const plan = D.plan(weak, { done: [...done], games });
    planArea.replaceChildren();
    const head = el("div", "ca-plan-head");
    head.append(btn("← My progress", () => T.catalog(), "ca-back"));
    const h = el("h2", "", "Practice plan from Max");
    h.id = "caPlanTitle";
    const lead = para("p", "ca-lead", weak.length ? "Short drills for your weak spots, built from real positions. Every answer is checked by the game engine." : "Max has not seen enough of your games yet, so here is a warm-up plan with the skills that help most beginners.");
    head.append(h, lead, el("p", "ca-muted", "Practice never changes coins, quests or rankings."));
    const all = plan.flatMap((p) => p.drills);
    const start = btn("▶ Start the whole plan · " + all.length + " drills", () => startSession(all, "plan"), "primary ca-start");
    head.append(start);
    planArea.append(head);
    const groups = el("div", "ca-plan-groups");
    plan.forEach((p, i) => {
      const card = el("article", "ca-card ca-plan-card");
      const top = el("div", "ca-weak-head");
      top.append(el("span", "ca-rank", String(i + 1)), el("h3", "", tagTitle(p.tag)));
      card.append(top, el("p", "ca-tip", tags()[p.tag]?.tip || ""));
      const chips = el("div", "ca-chips");
      const byGame = new Map();
      for (const id of p.drills) {
        const g = D.byId[id].game, x = byGame.get(g) || { n: 0, done: 0 };
        x.n++; if (done.has(id)) x.done++;
        byGame.set(g, x);
      }
      for (const [g, x] of byGame) {
        const all = x.done === x.n;
        const chip = el("span", "ca-chip" + (all ? " done" : ""), (all ? "✓ " : "") + gameName(g));
        if (x.n > 1) chip.append(el("small", "", " ×" + x.n));
        chips.append(chip);
      }
      card.append(chips, btn("Practice this", () => startSession(p.drills, p.tag), "ca-small"));
      groups.append(card);
    });
    planArea.append(groups);
    // every skill, so any of them can be practiced
    const lib = el("div", "ca-section-head");
    lib.append(el("h3", "", "All skills"), el("p", "ca-muted", "Pick any skill to practice it."));
    planArea.append(lib);
    const grid = el("div", "ca-skills");
    for (const t of Object.keys(tags())) {
      const list = D.forTag(t);
      if (!list.length) continue;
      const n = list.filter((d) => done.has(d.id)).length;
      const b = btn("", () => startSession(list.map((d) => d.id), t), "ca-skill");
      b.append(el("strong", "", tagTitle(t)), el("small", "", n + " / " + list.length + " done"));
      const bar = el("i", "");
      bar.style.width = pct((n / list.length) * 100);
      b.append(bar);
      grid.append(b);
    }
    planArea.append(grid);
    planArea.querySelector("h2").focus?.();
  }

  // ---------------- drills ----------------
  let session = null;
  function speak(text, tone = "") {
    fill($("drillSpeech"), text);
    $("drillBubble").dataset.tone = tone;
  }
  function startSession(ids, label) {
    ids = (ids || []).filter((id) => D.byId[id]);
    if (!ids.length) return;
    session = { queue: ids.slice(), base: ids.slice(), i: 0, solved: 0, first: 0, used: ids.slice(), extra: new Set(), label };
    focus("drill");
    renderDrill();
  }
  function renderDrill() {
    const s = session;
    if (s.i >= s.queue.length) return summary();
    const d = D.byId[s.queue[s.i]], st = d.kind ? null : d.build();
    s.cur = { d, st, tries: 0, at: Date.now(), answered: false };
    const n = s.queue.length;
    $("drillLabel").textContent = "Drill " + (s.i + 1) + " of " + n;
    $("drillProgress").value = Math.round((s.i / n) * 100);
    $("drillPct").textContent = Math.round((s.i / n) * 100) + "%";
    $("drillTag").textContent = tagTitle(d.tag);
    $("drillTitle").textContent = s.extra.has(d.id) ? "One more like this" : gameName(d.game);
    const body = $("drillBody"), actions = $("drillActions");
    body.replaceChildren(); actions.replaceChildren();
    if (s.extra.has(d.id)) body.append(el("p", "coach-quiet ca-extra-note", gameName(d.game)));
    const boardEl = el("div", "coach-lesson-board");
    const choices = el("div", "coach-options");
    body.append(boardEl, choices);
    const goodIndex = d.good < 0 ? 0 : d.good;
    if (d.kind) return renderOwn(d, boardEl, choices, actions, goodIndex);
    const draw = () => {
      boardEl.replaceChildren();
      const v = E.view(s.cur.st, 0);
      T.board(v, boardEl);
      const group = el("div", "coach-table-group");
      group.append(el("h3", "", "Your hand"));
      const row = el("div", "coach-card-row");
      v.hand.forEach((c) => row.append(T.card(c, s.cur.answered ? null : () => {
        const idx = d.options.map((o, i) => (o.card && Object.entries(o.card).every(([k, val]) => c[k] === val) ? i : -1)).filter((i) => i >= 0);
        if (idx.length === 1) return choices.children[idx[0]].click();
        if (idx.length > 1) { speak("Choose the matching button below."); choices.children[idx[0]].focus(); return; }
        speak("This card is not one of the answers here. Look at the buttons below.", "retry");
      })));
      group.append(row);
      boardEl.append(group);
    };
    draw();
    d.options.forEach((o, i) => {
      const b = btn(o.label, () => answer(i, b, draw, choices, goodIndex));
      choices.append(b);
    });
    const show = btn("Show me", () => {
      if (s.cur.answered) return;
      s.cur.tries = Math.max(1, s.cur.tries);
      const v = E.view(s.cur.st, 0), g = L.legalOption(s.cur.st, d.options[goodIndex]);
      speak(["Look at the highlighted answer.", B.why(d.game, v, g, T.nameOf)]);
      choices.children[goodIndex].classList.add("guide-focus");
      choices.children[goodIndex].focus();
    });
    const next = btn(s.i === s.queue.length - 1 ? "Finish" : "Next drill", () => { s.i++; renderDrill(); }, "primary");
    next.disabled = true;
    next.id = "drillNext";
    actions.append(show, next, btn("End practice", () => summary()));
    speak((s.extra.has(d.id) ? "Here is a similar example. " : "") + d.ask);
  }
  // Solitaire and Poker drills: the position is shown as cards (it was checked offline against the Klondike
  // rules and a real Poker table, see dev/coach-drills-verify.cjs); the answer is the verified option.
  function ownBoard(d, boardEl) {
    const t = D.table(d);
    boardEl.replaceChildren();
    boardEl.classList.add("ca-own-board", "ca-own-" + d.kind);
    for (const g of t.groups) {
      const group = el("div", "coach-table-group");
      group.append(el("h3", "", g.label));
      const row = el("div", "coach-card-row");
      g.cards.forEach((c, i) => row.append(g.empty?.[i] ? el("span", "coach-empty ca-slot", ["♠", "♥", "♦", "♣"][i]) : T.card(c)));
      if (!g.cards.length) row.append(el("span", "coach-empty", "Empty"));
      group.append(row);
      if (g.note) group.append(el("p", "coach-quiet", g.note));
      boardEl.append(group);
    }
    if (t.columns) {
      const group = el("div", "coach-table-group");
      group.append(el("h3", "", "Columns"));
      const cols = el("div", "ca-sol-cols");
      t.columns.forEach((col, i) => {
        const c = el("div", "ca-sol-col");
        c.setAttribute("aria-label", "Column " + (i + 1) + " · Face-down: " + col.down);
        for (let k = 0; k < col.down; k++) c.append(T.card(null));
        col.up.forEach((x) => c.append(T.card(x)));
        if (!col.down && !col.up.length) c.append(el("span", "coach-empty ca-slot", ""));
        cols.append(c);
      });
      group.append(cols);
      boardEl.append(group);
    }
    if (t.info) boardEl.append(el("p", "ca-own-info", t.info));
    if (t.hand.length) {
      const group = el("div", "coach-table-group");
      group.append(el("h3", "", "Your hand"));
      const row = el("div", "coach-card-row");
      t.hand.forEach((c) => row.append(T.card(c)));
      group.append(row);
      boardEl.append(group);
    }
  }
  function renderOwn(d, boardEl, choices, actions, goodIndex) {
    const s = session;
    ownBoard(d, boardEl);
    d.options.forEach((o, i) => {
      const b = btn(o.label, () => answer(i, b, null, choices, goodIndex));
      choices.append(b);
    });
    const show = btn("Show me", () => {
      if (s.cur.answered) return;
      s.cur.tries = Math.max(1, s.cur.tries);
      speak(["Look at the highlighted answer.", D.STEPS[d.tag] || ""]);
      choices.children[goodIndex].classList.add("guide-focus");
      choices.children[goodIndex].focus();
    });
    const next = btn(s.i === s.queue.length - 1 ? "Finish" : "Next drill", () => { s.i++; renderDrill(); }, "primary");
    next.disabled = true;
    next.id = "drillNext";
    actions.append(show, next, btn("End practice", () => summary()));
    speak((s.extra.has(d.id) ? "Here is a similar example. " : "") + d.ask);
  }
  function answer(i, button, draw, choices, goodIndex) {
    const s = session, c = s.cur, d = c.d;
    if (c.answered) return;
    const st = AD ? AD.read() : null;
    if (d.kind ? i !== goodIndex : !L.checkLesson(d.game, d, i, c.st)) {
      c.tries++;
      button.classList.add("retry");
      st && AD.answer(st, "drill:" + d.tag, { correct: false });
      AD && AD.write(st);
      // Every option of a Solitaire or Poker drill is an allowed move (checked by the drill verifier).
      const legal = d.kind ? true : L.legalOption(c.st, d.options[i]);
      const pre = legal ? "That move is allowed, but it is not the best choice here." : "That move is not allowed here.";
      if (c.tries < 2) speak(pre + " Let me say it more simply. " + (D.STEPS[d.tag] || ""), "retry");
      else {
        if (d.kind) speak(pre + " Here is the answer, step by step. " + d.explain, "retry");
        else {
          const v = E.view(c.st, 0), g = L.legalOption(c.st, d.options[goodIndex]);
          speak(pre + " Here is the answer, step by step. " + B.why(d.game, v, g, T.nameOf), "retry");
        }
        choices.children[goodIndex].classList.add("guide-focus");
      }
      return;
    }
    if (!d.kind) {
      const a = L.legalOption(c.st, d.options[i]);
      if (!E.apply(c.st, 0, a)) return speak("Try another move.", "retry");
    }
    c.answered = true;
    for (const b of choices.children) b.disabled = true;
    button.classList.remove("retry", "guide-focus");
    button.classList.add("correct");
    if (draw) draw();
    s.solved++;
    if (!c.tries) s.first++;
    if (M) M.lessonDone(d.id);
    const res = st ? AD.answer(st, "drill:" + d.tag, { correct: true, ms: Date.now() - c.at, tries: c.tries, tag: d.tag }) : {};
    if (st) AD.write(st);
    let extraNote = "";
    if (res.extra) {
      const sim = D.similar(d, s.used);
      if (sim) {
        s.queue.splice(s.i + 1, 0, sim.id);
        s.used.push(sim.id);
        s.extra.add(sim.id);
        extraNote = " Let’s try one more like this before moving on.";
        $("drillLabel").textContent = "Drill " + (s.i + 1) + " of " + s.queue.length;
      }
    }
    speak("Exactly! " + d.explain + extraNote, "good");
    const next = $("drillNext");
    next.disabled = false;
    next.textContent = s.i === s.queue.length - 1 ? "Finish" : "Next drill";
    next.focus({ preventScroll: true });
    // Quick right answers: offer to skip the rest of this skill.
    const rest = s.queue.slice(s.i + 1).findIndex((id) => D.byId[id].tag !== d.tag);
    const sameLeft = rest < 0 ? s.queue.length - s.i - 1 : rest;
    if (res.skip && sameLeft > 0) {
      const skip = btn("⏩ Skip ahead", () => { s.i += sameLeft + 1; renderDrill(); }, "ca-skip");
      $("drillActions").insertBefore(skip, next);
      speak("Exactly! " + d.explain + " You are quick at this. Skip the rest of this skill if you like.", "good");
    }
    $("drillProgress").value = Math.round(((s.i + 1) / s.queue.length) * 100);
    $("drillPct").textContent = Math.round(((s.i + 1) / s.queue.length) * 100) + "%";
  }
  function summary() {
    const s = session;
    if (!s) return T.catalog();
    $("drillLabel").textContent = "Practice complete";
    $("drillProgress").value = 100;
    $("drillPct").textContent = "100%";
    $("drillTag").textContent = s.label === "warm-up" ? "Warm-up" : s.label === "plan" ? "Practice plan from Max" : tagTitle(s.label);
    $("drillTitle").textContent = s.solved ? "Well done!" : "See you soon!";
    const body = $("drillBody"), actions = $("drillActions");
    body.replaceChildren(); actions.replaceChildren();
    const card = el("div", "ca-summary");
    card.append(stat("Drills solved", s.solved), stat("First try", s.first), stat("Coins at stake", 0));
    body.append(card, para("p", "ca-muted", "Practice never changes coins, quests or rankings. Your finished drills are saved with your profile."));
    actions.append(btn("← My progress", () => T.catalog(), "primary"), btn("Practice again", () => startSession(s.base, s.label)));
    speak(s.solved ? (s.first === s.solved ? "Perfect! Every drill right on the first try." : "Nice work. Each drill you finish makes these moves feel natural in real games.") : "Come back any time. Short practice often works best.", "good");
  }

  // ---------------- views ----------------
  function focus(view) {
    T.stop();
    T.setStage(view);
    document.body.classList.remove("playing", "ca-home");
    document.body.classList.add("ca-focus");
    for (const id of ["catalog", "lessonArea", "practiceArea"]) $(id).hidden = true;
    home.hidden = true;
    planArea.hidden = view !== "plan";
    drillArea.hidden = view !== "drill";
    window.scrollTo({ top: 0 });
  }
  function onStage(stage) {
    if (stage === "plan" || stage === "drill") return;
    planArea.hidden = true; drillArea.hidden = true;
    document.body.classList.remove("ca-focus");
    const atHome = stage === "catalog";
    document.body.classList.toggle("ca-home", atHome);
    home.hidden = !atHome || !M;
    if (atHome && M) renderHome();
  }
  window.addEventListener("cu-coach-stage", (e) => onStage(e.detail.stage));
  const refresh = () => { if (T.stage === "catalog" && M) renderHome(); };
  window.addEventListener("cu-mastery-change", refresh);
  window.addEventListener("cu-cloud-applied", refresh);
  window.addEventListener("storage", (e) => { if (e.key === "cu-profile" || e.key === REVIEWS) refresh(); });
  window.CUAcademy = { openPlan, startSession, renderHome, reviewIds };
  onStage(T.stage);
  if (/^#plan$/.test(location.hash) || new URLSearchParams(location.search).get("plan") === "1") openPlan();
})();

/* Card Universe 7.0 — Daily puzzles page.
   Four puzzles per UTC day from puzzle-bank.js (the same for everyone), played on a real table with the
   equipped cards. The exact solver (puzzle-solver.js) checks every move: a move that throws the win away is
   stopped and explained by Coach Max (puzzle-coach.js), the opponents always answer with their best reply,
   and any other winning line the player finds is accepted. Rewards and statistics live in puzzle-core.js. */
(() => {
  "use strict";
  const E = window.CUEconomy,
    P = window.CUPuzzles,
    S = window.CUPuzzleSolver,
    C = window.CUPuzzleCoach,
    BANK = window.CUPuzzleBank,
    COS = window.CUCosmetics;
  if (!E || !P || !S || !C || !BANK) return;
  const $ = (id) => document.getElementById(id);
  const t = C.t,
    tr = C.tr;
  const LEVELS = P.LEVELS,
    LEVEL_NAMES = C.LEVEL_NAMES,
    ICON = { durak: "🃏", eights: "8️⃣", spades: "♠️" };
  const reduced = () => (window.CardMotion && window.CardMotion.reduced ? window.CardMotion.reduced() : matchMedia("(prefers-reduced-motion: reduce)").matches);
  const wait = (ms) => new Promise((r) => setTimeout(r, reduced() ? Math.min(ms, 220) : ms));
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }
  function button(text, fn, cls = "club-btn") {
    const b = el("button", cls, text);
    b.type = "button";
    b.onclick = fn;
    return b;
  }
  let toastTimer = 0;
  function toast(text) {
    const box = $("pzToast");
    box.textContent = text;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (box.textContent = ""), 3200);
  }

  // ---------- clock and bank ----------
  try {
    const c = window.CUCloud && window.CUCloud.connection;
    if (c && c.then)
      c.then((sdk) => {
        if (sdk && sdk.api && typeof sdk.api.now === "function") {
          P.useClock(sdk.api.now);
          render();
        }
      }).catch(() => {});
  } catch (_) {}
  const DAY = 86400000;
  function dayIndex(date) {
    const n = BANK.days.length,
      i = Math.round((Date.parse(date + "T00:00:00Z") - Date.parse(BANK.start + "T00:00:00Z")) / DAY);
    return ((i % n) + n) % n;
  }
  function puzzle(date, level) {
    return Object.assign({}, BANK.days[dayIndex(date)][LEVELS.indexOf(level)], { date, level });
  }
  const levelName = (level) => t(LEVEL_NAMES[LEVELS.indexOf(level)]);
  const gameName = (g) => t(C.GAME_NAMES[g]);
  function dateLabel(date) {
    try {
      const lang = (window.CardLocales && CardLocales.get && CardLocales.get()) || "en";
      return new Date(date + "T12:00:00Z").toLocaleDateString(lang, { day: "numeric", month: "long", timeZone: "UTC" });
    } catch (_) {
      return date;
    }
  }

  // ---------- cards ----------
  const SUIT_ORDER = ["♠", "♥", "♣", "♦"];
  function sortHand(h, trump) {
    const rank = (c) => (c.s === trump ? 10 : SUIT_ORDER.indexOf(c.s));
    return h.slice().sort((a, b) => rank(a) - rank(b) || a.v - b.v);
  }
  function cardEl(c, opt = {}) {
    const e = el(opt.onClick ? "button" : "span", "pz-c" + (opt.small ? " sm" : "") + (c ? ("♥♦".includes(c.s) ? " red" : " black") + " s-" + S.BACK[c.s] : " back"));
    if (opt.onClick) {
      e.type = "button";
      e.onclick = opt.onClick;
    } else e.setAttribute("role", "img");
    if (c) {
      e.dataset.card = S.code(c);
      e.setAttribute("aria-label", C.cardName(c));
      const corner = el("span", "pz-ci");
      corner.append(el("b", "", c.r), el("i", "", c.s));
      e.append(corner, el("span", "pz-cp", c.s));
      const bottom = corner.cloneNode(true);
      bottom.className = "pz-ci pz-cb";
      e.append(bottom);
    }
    if (COS) COS.append(e, c || null);
    return e;
  }

  // ---------- home ----------
  let selectedDay = null;
  function wallet() {
    const s = E.read();
    const w = $("pzWallet");
    w.innerHTML = (COS ? COS.icon(0) : "🪙") + "<span></span>";
    w.lastChild.textContent = s.coins.toLocaleString();
    w.setAttribute("aria-label", tr("{0} coins", s.coins));
  }
  function countdown() {
    const now = P.now(),
      next = Date.parse(P.today() + "T00:00:00Z") + DAY,
      left = Math.max(0, next - now),
      h = Math.floor(left / 3600000),
      m = Math.floor((left % 3600000) / 60000);
    $("pzCountdown").textContent = "⏳ " + tr("New puzzles in {0} h {1} min", h, m);
  }
  function statusOf(date, level, s) {
    const done = P.solved(s, date, level);
    if (done)
      return {
        done,
        text: [done.h ? tr("{0|one:# hint|other:# hints}", done.h) : t("No hints"), tr("{0|one:# try|other:# tries}", done.t)].join(" · "),
      };
    return { done: null, text: "" };
  }
  function renderToday(s) {
    const box = $("pzToday"),
      date = P.today();
    box.replaceChildren();
    LEVELS.forEach((level, i) => {
      const p = puzzle(date, level),
        st = statusOf(date, level, s),
        waiting = P.pending().some((x) => x.date === date && x.level === level);
      const b = el("button", "pz-level pz-lv-" + level + (st.done ? " done" : ""));
      b.type = "button";
      b.dataset.level = level;
      b.onclick = () => go(date, level);
      const head = el("span", "pz-level-head");
      head.append(el("strong", "", levelName(level)), el("span", "pz-level-game", ICON[p.g] + " " + gameName(p.g)));
      const fan = el("span", "pz-fan");
      S.cards(p.h[0])
        .slice(0, 3)
        .forEach((c) => fan.append(cardEl(c, { small: true })));
      const foot = el("span", "pz-level-foot");
      const reward = el("span", "pz-reward");
      reward.innerHTML = COS ? COS.icon(0) : "🪙";
      reward.append(el("b", "", st.done ? "✓" : "+" + P.REWARD[level]));
      foot.append(reward, el("small", "", st.done ? st.text : waiting ? t("Reward waiting: tap to send it again") : p.g === "spades" ? C.goal(p).title : C.goal(p).title));
      b.append(head, fan, foot);
      b.setAttribute("aria-label", [levelName(level), gameName(p.g), st.done ? t("Solved") : t("Not solved yet")].join(" · "));
      box.append(b);
      if (i === 0) box.dataset.date = date;
    });
  }
  function renderStats(s) {
    const x = P.stats(s);
    const tiles = [
      [x.solved, t("Puzzles solved")],
      [Math.round(x.cleanRate * 100) + "%", t("Solved without hints")],
      [x.solved ? x.avgTries.toFixed(1) : "–", t("Average tries")],
      [x.current, t("Current streak")],
      [x.best, t("Best streak")],
    ];
    const box = $("pzStats");
    box.replaceChildren(
      ...tiles.map(([v, label]) => {
        const d = el("div", "pz-stat");
        d.append(el("b", "", String(v)), el("small", "", label));
        return d;
      }),
    );
    const max = Math.max(1, ...Object.values(x.byLevel));
    $("pzLevels").replaceChildren(
      ...LEVELS.map((level) => {
        const row = el("div", "pz-lvrow pz-lv-" + level);
        const bar = el("span", "pz-bar");
        const fill = el("i");
        fill.style.width = (100 * x.byLevel[level]) / max + "%";
        bar.append(fill);
        row.append(el("span", "", levelName(level)), bar, el("b", "", String(x.byLevel[level])));
        return row;
      }),
    );
    $("pzStreak").textContent = x.current
      ? "🔥 " + tr("{0|one:# day|other:# days} in a row", x.current) + " · " + tr("best {0}", x.best)
      : "🔥 " + t("Solve a puzzle to start a streak") + (x.best ? " · " + tr("best {0}", x.best) : "");
  }
  function renderCalendar(s) {
    const box = $("pzCal"),
      today = P.today();
    box.replaceChildren();
    for (let i = 29; i >= 0; i--) {
      const date = P.addDays(today, -i),
        solved = LEVELS.filter((l) => P.solved(s, date, l));
      const b = el("button", "pz-calday" + (date === today ? " today" : "") + (date === selectedDay ? " on" : "") + (solved.length === 4 ? " full" : ""));
      b.type = "button";
      b.dataset.date = date;
      b.append(el("b", "", String(Number(date.slice(8)))));
      const dots = el("span", "pz-dots");
      for (const l of LEVELS) dots.append(el("i", "pz-lv-" + l + (solved.includes(l) ? " on" : "")));
      b.append(dots);
      b.setAttribute("aria-label", dateLabel(date) + " · " + tr("{0} of 4 solved", solved.length));
      b.setAttribute("aria-pressed", String(date === selectedDay));
      b.onclick = () => {
        selectedDay = selectedDay === date ? null : date;
        renderCalendar(E.read());
        renderDay(E.read());
      };
      box.append(b);
    }
  }
  function renderDay(s) {
    const box = $("pzDay");
    box.hidden = !selectedDay;
    if (!selectedDay) return box.replaceChildren();
    const date = selectedDay,
      isToday = date === P.today();
    box.replaceChildren(el("h3", "", dateLabel(date) + (isToday ? " · " + t("Today") : "")));
    for (const level of LEVELS) {
      const p = puzzle(date, level),
        st = statusOf(date, level, s);
      const row = el("div", "pz-dayrow pz-lv-" + level);
      const copy = el("div");
      copy.append(el("strong", "", levelName(level) + " · " + gameName(p.g)), el("small", "", st.done ? "✓ " + t("Solved") + " · " + st.text : t("Not solved")));
      row.append(copy, button(isToday && !st.done ? t("Play") : t("Practice"), () => go(date, level)));
      box.append(row);
    }
  }
  function renderAchievements(s) {
    const box = $("pzAch"),
      A = E.Achievements,
      set = A && A.sets.find((x) => x.id === "puzzles");
    box.replaceChildren();
    if (!set) return;
    const metrics = [...new Set(set.badges.map((b) => b.metric))];
    for (const metric of metrics) {
      const badges = set.badges.filter((b) => b.metric === metric),
        value = A.value(s, metric),
        next = badges.find((b) => value < b.target) || badges[badges.length - 1],
        done = badges.filter((b) => value >= b.target).length;
      const row = el("div", "pz-achrow");
      const bar = el("span", "pz-bar");
      const fill = el("i");
      fill.style.width = Math.min(100, (100 * value) / next.target) + "%";
      bar.append(fill);
      const copy = el("div");
      copy.append(el("strong", "", E.T(next.name.replace(/ \d+$/, ""), next.ru.replace(/ \d+$/, ""))), el("small", "", A.text(metric, next.target)), bar);
      row.append(el("span", "pz-achicon", next.icon), copy, el("b", "", Math.min(value, next.target) + "/" + next.target + (done ? " · " + done + "/" + badges.length + " 🏅" : "")));
      box.append(row);
    }
  }
  function renderPending() {
    const box = $("pzPending"),
      list = P.pending();
    box.hidden = !list.length;
    box.replaceChildren();
    if (!list.length) return;
    box.append(el("span", "", t("A solved puzzle’s reward has not reached your cloud save yet.")), button(t("Send again"), sendPending, "club-gold"));
  }
  async function sendPending() {
    const out = await P.retryPending();
    const ok = out.filter((r) => r.ok);
    if (ok.length) toast(tr("+{0} coins", ok.reduce((n, r) => n + r.reward, 0)));
    else if (out.length) toast(out[0].message || t("The reward could not be saved. Try again later."));
    render();
  }
  function renderHome() {
    const s = E.state();
    wallet();
    countdown();
    renderToday(s);
    renderStats(s);
    renderCalendar(s);
    renderDay(s);
    renderAchievements(s);
    renderPending();
  }

  // ---------- play ----------
  let G = null;
  function go(date, level) {
    location.hash = "play=" + date + ":" + level;
  }
  function start(date, level) {
    const p = puzzle(date, level),
      s0 = S.build(p),
      sol = S.Solver(p);
    const t0 = performance.now();
    sol.moves(s0);
    const solveMs = performance.now() - t0;
    const paid = date === P.today() && !P.solved(E.read(), date, level);
    G = {
      p,
      date,
      level,
      practice: !paid,
      s0,
      s: s0,
      sol,
      tries: 1,
      hints: 0,
      started: Date.now(),
      onLine: true,
      lineAt: 0,
      busy: false,
      done: false,
      pick: null,
      suggest: null,
      last: null,
      watch: null,
      solveMs,
    };
    window.__cuPuzzle = { date, level, solveMs, positions: sol.size };
    $("pzHome").hidden = true;
    $("pzPlay").hidden = false;
    $("pzNote").hidden = true;
    $("pzTitle").textContent = t("Daily puzzles");
    $("pzPlayName").textContent = levelName(level) + " · " + gameName(p.g);
    $("pzPlayMeta").textContent = dateLabel(date) + (G.practice ? " · " + t("Practice: no coins") : " · " + tr("+{0} coins", P.REWARD[level]));
    $("pzResult").hidden = true;
    $("pzSolution").hidden = true;
    const g = C.goal(p);
    const goal = $("pzGoal");
    goal.replaceChildren();
    const head = el("div", "pz-goal-head");
    head.append(el("span", "pz-badge pz-lv-" + level, levelName(level)), el("strong", "", g.title));
    const chips = el("div", "pz-rules");
    for (const r of C.rules(p, s0)) chips.append(el("span", "pz-chip", r));
    goal.append(head, el("p", "", g.text), chips);
    say(p.g === "spades" ? t("You play your hand and your partner’s hand. Every card is face up. Find the line that works against any defence.") : t("Every card is face up. Find the line that works against any answer Max can choose."));
    window.scrollTo({ top: 0, behavior: "instant" in window ? "instant" : "auto" });
    draw();
  }
  function say(text, tone = "", actions = []) {
    $("pzSpeech").textContent = text;
    $("pzCoach").dataset.tone = tone;
    $("pzCoachActions").replaceChildren(...actions);
  }
  const expected = () => (G.onLine && G.p.line[G.lineAt] ? S.findMove(G.s, G.p.line[G.lineAt]) : null);
  const myTurn = () => G && !G.done && !G.busy && !G.watch && G.s.phase !== "end" && S.mine(G.p, G.s);
  function reached(s) {
    return G.p.g === "spades" ? S.team(s) >= G.p.need : s.phase === "end" && S.success(G.p, s);
  }
  function advance(a) {
    const mc = S.moveCode(G.s, a);
    if (G.onLine && G.p.line[G.lineAt] === mc) G.lineAt++;
    else G.onLine = false;
  }

  async function act(a) {
    if (!myTurn()) return;
    G.pick = null;
    G.suggest = null;
    const list = G.sol.moves(G.s),
      x = list.find((y) => S.same(y.a, a));
    if (!x) return;
    window.CardHaptics?.move(a);
    if (!x.win) return mistake(x);
    const strong = list.some((y) => !y.win) && list.length > 1;
    advance(a);
    G.last = { seat: G.s.actor, a, s: G.s };
    G.s = x.t;
    draw();
    if (reached(G.s)) return solved();
    say(strong ? t("Strong move! That keeps the win.") : t("Good. That keeps the win."), "good");
    await opponents();
  }
  async function opponents() {
    G.busy = true;
    draw();
    while (G.s.phase !== "end" && !S.mine(G.p, G.s) && !reached(G.s)) {
      await wait(720);
      if (!G || G.watch) return;
      const r = G.sol.reply(G.s);
      const text = C.describe(G.p, G.s, r.a, r.t);
      advance(r.a);
      G.last = { seat: G.s.actor, a: r.a, s: G.s };
      G.s = r.t;
      say(text);
      draw();
    }
    G.busy = false;
    if (reached(G.s)) return solved();
    const forced = E_legal(G.s).length === 1;
    say($("pzSpeech").textContent + " " + (forced ? t("Your move: there is only one choice.") : t("Your move.")));
    draw();
  }
  const E_legal = (s) => S.E.legal(s, s.actor);

  async function mistake(x) {
    const before = G.s;
    G.busy = true;
    G.tries++;
    G.last = { seat: before.actor, a: x.a, s: before };
    G.s = x.t;
    draw();
    const why = C.failure(G.p, before, x.a, G.sol);
    say(why.title, "bad");
    // Show the opponents' answer on the table before explaining.
    if (G.s.phase !== "end" && !S.mine(G.p, G.s)) {
      await wait(800);
      if (!G) return;
      const r = G.sol.reply(G.s);
      G.last = { seat: G.s.actor, a: r.a, s: G.s };
      G.s = r.t;
      draw();
    }
    const text = [why.title, why.steps.length ? tr("Then: {0}", why.steps.join(" ")) : "", why.end].filter(Boolean).join(" ");
    G.halt = true;
    if (matchMedia("(max-width: 900px)").matches) $("pzCoach").scrollIntoView({ block: "nearest", behavior: reduced() ? "auto" : "smooth" });
    say(text, "bad", [
      button(
        t("Try again"),
        () => {
          G.s = before;
          G.last = null;
          G.busy = false;
          G.halt = false;
          say(t("Back to the position before that move. Look again!"));
          draw();
        },
        "club-gold",
      ),
    ]);
    draw();
  }

  function hint() {
    if (!myTurn()) return;
    const list = C.hints(G.p, G.s, G.sol, expected());
    if (!list.length) return;
    if (G.hints < 3) G.hints++;
    const level = G.hints;
    say(list[level - 1], "hint");
    if (level === 3) {
      const best = C.bestMove(G.p, G.s, G.sol, expected());
      G.suggest = best ? best.a : null;
    }
    draw();
  }

  async function solved() {
    G.done = true;
    G.busy = false;
    const ms = Date.now() - G.started;
    draw();
    const box = $("pzResult");
    box.hidden = false;
    box.replaceChildren();
    const head = el("div", "pz-result-head");
    head.append(el("span", "pz-burst", "🏆"), el("div"));
    head.lastChild.append(el("h2", "", t("Puzzle solved!")), el("small", "", [tr("{0|one:# try|other:# tries}", G.tries), G.hints ? tr("{0|one:# hint|other:# hints}", G.hints) : t("No hints"), tr("{0} min {1} s", Math.floor(ms / 60000), Math.floor((ms % 60000) / 1000))].join(" · ")));
    box.append(head);
    say(C.finale(G.p, G.s), "good");
    const reward = el("p", "pz-reward-line");
    box.append(reward);
    if (G.practice) reward.textContent = t("Practice puzzles give no coins. Today’s puzzles pay once each.");
    else {
      reward.textContent = t("Saving your reward…");
      const r = await P.submit({ date: G.date, level: G.level, h: G.hints, t: G.tries, ms });
      if (r.ok) {
        reward.innerHTML = (COS ? COS.icon(0) : "🪙") + "<b></b>";
        reward.lastChild.textContent = tr("+{0} coins", r.reward);
        const st = P.stats(E.read());
        reward.append(el("span", "", " · 🔥 " + tr("{0|one:# day|other:# days} in a row", st.current)));
        wallet();
        celebrate();
      } else {
        reward.textContent = (r.message ? t(r.message) + " " : "") + t("Your solve is kept on this device. Send the reward again from the puzzle list.");
      }
    }
    const row = el("div", "pz-result-actions");
    row.append(button(t("Show the solution"), toggleSolution), button(t("Watch it on the table"), () => watch(0)));
    const next = LEVELS.find((l) => !P.solved(E.read(), P.today(), l) && l !== G.level);
    row.append(next && !G.practice ? button(tr("Next: {0}", levelName(next)), () => go(P.today(), next), "club-gold") : button(t("Back to puzzles"), leave, "club-gold"));
    box.append(row);
  }
  function celebrate() {
    if (reduced()) return;
    const table = $("pzTable");
    table.classList.remove("pz-win");
    void table.offsetWidth;
    table.classList.add("pz-win");
    if (navigator.vibrate) try { navigator.vibrate([20, 40, 30]); } catch (_) {}
  }
  function toggleSolution() {
    const box = $("pzSolution");
    if (!box.hidden) return (box.hidden = true);
    box.replaceChildren();
    for (const x of C.solution(G.p, G.sol)) {
      const li = el("li", (x.key ? "key" : "") + (x.who === -1 ? " end" : x.who === 0 || x.who === 2 ? " me" : " them"));
      li.append(el("span", "", x.text));
      if (x.why) li.append(el("small", "", x.why));
      box.append(li);
    }
    box.hidden = false;
    box.scrollIntoView({ block: "nearest", behavior: reduced() ? "auto" : "smooth" });
  }
  // Step through the solution on the table, with Max explaining each move.
  function watch(i) {
    const steps = C.solution(G.p, G.sol);
    let s = G.s0;
    for (let k = 0; k < i; k++) s = S.play(s, S.findMove(s, G.p.line[k]));
    G.watch = { i };
    G.s = s;
    G.last = null;
    G.suggest = i < G.p.line.length ? S.findMove(s, G.p.line[i]) : null;
    draw();
    const step = steps[Math.min(i, steps.length - 1)];
    const done = i >= G.p.line.length;
    const label = done ? step.text : tr("Step {0} of {1}", i + 1, G.p.line.length) + ": " + step.text + (step.why ? " " + step.why : "");
    say(label, step.key ? "hint" : "", [
      button("◀", () => watch(Math.max(0, i - 1))),
      done ? button(t("Close"), endWatch, "club-gold") : button("▶ " + t("Next"), () => watch(i + 1), "club-gold"),
      ...(done ? [] : [button(t("Close"), endWatch)]),
    ]);
    if (done) {
      G.s = s;
      G.suggest = null;
      draw();
    }
  }
  function endWatch() {
    let s = G.s0;
    for (const mc of G.p.line) s = S.play(s, S.findMove(s, mc));
    G.watch = null;
    G.s = s;
    G.suggest = null;
    draw();
    say(C.finale(G.p, s), "good");
  }
  function restart() {
    if (!G || G.busy) return;
    if (G.done) return start(G.date, G.level);
    G.s = G.s0;
    G.onLine = true;
    G.lineAt = 0;
    G.last = null;
    G.pick = null;
    G.suggest = null;
    say(t("Back to the start. The tries and hints you used still count."));
    draw();
  }
  function leave() {
    if (location.hash) history.pushState("", document.title, location.pathname + location.search);
    route();
  }

  // ---------- drawing the table ----------
  function draw() {
    if (!G) return;
    const s = G.s,
      p = G.p,
      table = $("pzTable");
    table.dataset.game = p.g;
    table.replaceChildren();
    if (window.CUCosmetics) COS.surface(table, E.read().equip.table);
    if (p.g === "spades") drawSpades(table, s);
    else drawDuel(table, s);
    $("pzTries").textContent = tr("Try {0}", G.tries) + " · " + tr("Hints {0}/3", G.hints);
    const hb = $("pzHint");
    hb.textContent = G.hints >= 3 ? "💡 " + t("Show the move") : "💡 " + tr("Hint ({0} left)", 3 - G.hints);
    hb.disabled = !myTurn();
    $("pzRestart").disabled = !!G.busy;
  }
  function seatLabel(i, s, extra) {
    const d = el("div", "pz-seat-label" + (s.actor === i && s.phase !== "end" ? " turn" : ""));
    d.append(el("strong", "", C.seat(G.p, i)), el("small", "", tr("{0|one:# card|other:# cards}", s.h[i].length) + (extra ? " · " + extra : "")));
    return d;
  }
  // Which of the player's actions use this card.
  function actionsFor(s, id) {
    return myTurn() && s === G.s ? E_legal(s).filter((a) => a.id === id) : [];
  }
  function isNew(c) {
    return G.last && G.last.a.id === c.id;
  }
  function handRow(s, seat, opt = {}) {
    const row = el("div", "pz-hand" + (opt.small ? " small" : "") + (opt.vertical ? " vertical" : ""));
    const trump = s.trump;
    for (const c of sortHand(s.h[seat], trump)) {
      const acts = opt.active ? actionsFor(s, c.id) : [];
      const e = cardEl(c, { small: opt.small, onClick: opt.active ? () => tapCard(c, acts) : null });
      if (opt.active) {
        e.disabled = !acts.length;
        if (acts.length) e.classList.add("legal");
        if (acts.length === 1) window.CardHaptics?.mark(e);
        if (G.pick && G.pick.id === c.id) e.classList.add("picked");
        if (G.suggest && G.suggest.id === c.id) e.classList.add("suggest");
      }
      row.append(e);
    }
    if (!s.h[seat].length) row.append(el("span", "pz-empty", t("No cards")));
    return row;
  }
  function tapCard(c, acts) {
    if (!acts.length) return;
    if (G.p.g === "durak" && acts.length > 1 && acts.every((a) => a.type === "beat")) {
      G.pick = G.pick && G.pick.id === c.id ? null : c;
      say(t("Now tap the card on the table that you want to cover."));
      return draw();
    }
    if (G.p.g === "eights" && acts.length > 1) return chooseSuit(acts);
    act(acts[0]);
  }
  function chooseSuit(acts) {
    const dlg = $("pzSuits"),
      row = $("pzSuitRow");
    row.replaceChildren(
      ...acts.map((a) => {
        const b = button("", () => {
          dlg.close();
          act(a);
        }, "pz-suit s-" + S.BACK[a.color] + ("♥♦".includes(a.color) ? " red" : ""));
        b.append(el("span", "", a.color), el("small", "", t(C.suitName(a.color).replace(/ \(.\)$/, ""))));
        b.setAttribute("aria-label", C.suitName(a.color));
        b.dataset.move = S.moveCode(G.s, a);
        if (G.suggest && S.same(G.suggest, a)) b.classList.add("suggest");
        window.CardHaptics?.mark(b);
        return b;
      }),
    );
    if (dlg.showModal) dlg.showModal();
  }
  function actionBar(s) {
    const bar = el("div", "pz-actions");
    if (!myTurn()) {
      bar.append(el("span", "pz-wait", G.done ? "" : G.watch ? "" : G.busy && !G.halt ? t("Max is thinking…") : ""));
      return bar;
    }
    for (const a of E_legal(s)) {
      if (a.id !== undefined) continue;
      const label = C.instruct(G.p, s, a);
      const b = button(label, () => act(a), "club-btn pz-act");
      b.dataset.move = S.moveCode(s, a);
      if (G.suggest && S.same(G.suggest, a)) b.classList.add("suggest");
      bar.append(b);
    }
    return bar;
  }
  function drawDuel(table, s) {
    const p = G.p;
    const top = el("div", "pz-zone pz-opp");
    top.append(seatLabel(1, s), handRow(s, 1, { small: true }));
    const mid = el("div", "pz-zone pz-mid");
    if (p.g === "durak") {
      const info = el("div", "pz-info");
      const tchip = el("span", "pz-trump" + ("♥♦".includes(s.trump) ? " red" : ""));
      tchip.append(el("b", "", s.trump), el("small", "", t("stronger")));
      tchip.setAttribute("aria-label", tr("Stronger symbol (trump): {0}", C.suitName(s.trump)));
      info.append(tchip);
      const phase =
        s.phase === "end" ? "" : s.phase === "pickup" ? (s.defender === 0 ? t("You are picking up") : t("Max is picking up")) : s.defender === 0 ? t("You defend") : t("You attack");
      if (phase) info.append(el("span", "pz-phase", phase));
      mid.append(info);
      const pairs = el("div", "pz-pairs");
      const canPick = G.pick ? E_legal(s).filter((a) => a.type === "beat" && a.id === G.pick.id) : [];
      s.pairs.forEach((x, i) => {
        const pair = el("div", "pz-pair");
        const target = canPick.find((a) => a.pair === i);
        const a = cardEl(x.a, target ? { onClick: () => act(target) } : {});
        a.dataset.pair = String(i);
        if (target) a.classList.add("target");
        if (G.suggest && G.suggest.type === "beat" && G.suggest.pair === i && !x.b) a.classList.add("suggest-pair");
        if (isNew(x.a)) a.classList.add("pz-new");
        pair.append(a);
        if (x.b) {
          const b = cardEl(x.b);
          b.classList.add("cover");
          if (isNew(x.b)) b.classList.add("pz-new");
          pair.append(b);
        }
        pairs.append(pair);
      });
      if (!s.pairs.length) pairs.append(el("span", "pz-empty", s.phase === "end" ? "" : t("The table is empty")));
      mid.append(pairs);
    } else {
      const info = el("div", "pz-info");
      const top1 = s.discard[s.discard.length - 1];
      const pile = el("div", "pz-pile");
      const tc = cardEl(top1);
      if (isNew(top1)) tc.classList.add("pz-new");
      pile.append(tc);
      const match = el("span", "pz-trump" + ("♥♦".includes(s.active) ? " red" : ""));
      match.append(el("b", "", s.active), el("small", "", t("match")));
      match.setAttribute("aria-label", tr("Symbol to match: {0}", C.suitName(s.active)));
      info.append(match);
      mid.append(info, pile);
      const stock = el("div", "pz-stock");
      stock.append(el("small", "", s.deck.length ? t("Next to draw") : t("Draw pile empty")));
      const st = el("div", "pz-stock-row");
      s.deck
        .slice()
        .reverse()
        .forEach((c, i) => {
          const e = cardEl(c, { small: true });
          e.dataset.order = String(i + 1);
          st.append(e);
        });
      stock.append(st);
      mid.append(stock);
    }
    const me = el("div", "pz-zone pz-me");
    me.append(handRow(s, 0, { active: true }), actionBar(s), seatLabel(0, s));
    table.append(top, mid, me);
  }
  function drawSpades(table, s) {
    const p = G.p,
      k = p.h[0].split(" ").length;
    const score = el("div", "pz-score");
    score.append(
      el("span", "us", tr("You & partner: {0}", S.team(s))),
      el("span", "goal", tr("Goal: {0} of {1}", p.need, k)),
      el("span", "them", tr("Opponents: {0}", s.points[1] + s.points[3])),
    );
    if (!s.broken) score.append(el("span", "pz-chip", t("Spades not played yet")));
    const grid = el("div", "pz-spades");
    const seatBox = (i, cls, opt) => {
      const d = el("div", "pz-seat " + cls);
      d.append(seatLabel(i, s), handRow(s, i, opt));
      return d;
    };
    const partnerActive = s.actor === 2;
    grid.append(seatBox(2, "north" + (partnerActive ? " active" : ""), { small: true, active: partnerActive }), seatBox(1, "west", { small: true, vertical: true }));
    const trick = el("div", "pz-trick");
    const shown = s.trick.length ? s.trick : [];
    for (const x of shown) {
      const c = cardEl(x.card);
      c.classList.add("seat-" + x.p);
      if (isNew(x.card)) c.classList.add("pz-new");
      trick.append(c);
    }
    if (!shown.length && G.last && G.last.s.trick && G.last.s.trick.length === 3) {
      // The trick that just closed stays visible for a moment.
      for (const x of [...G.last.s.trick, { p: G.last.seat, card: G.last.s.h[G.last.seat].find((c) => c.id === G.last.a.id) }]) {
        const c = cardEl(x.card);
        c.classList.add("seat-" + x.p, "closed");
        trick.append(c);
      }
    }
    grid.append(trick, seatBox(3, "east", { small: true, vertical: true }), seatBox(0, "south" + (s.actor === 0 ? " active" : ""), { active: s.actor === 0 }));
    const bar = actionBar(s);
    table.append(score, grid, bar);
  }

  // ---------- routing ----------
  function route() {
    const m = /^#play=(\d{4}-\d{2}-\d{2}):(beginner|intermediate|advanced|expert)$/.exec(location.hash);
    if (m && m[1] <= P.today() && m[1] >= P.addDays(P.today(), -29)) return start(m[1], m[2]);
    G = null;
    $("pzPlay").hidden = true;
    $("pzHome").hidden = false;
    $("pzNote").hidden = false;
    renderHome();
  }
  function render() {
    if (G) {
      wallet();
      if (!G.busy) draw();
    } else renderHome();
  }

  $("pzLeave").onclick = leave;
  $("pzHint").onclick = hint;
  $("pzRestart").onclick = restart;
  $("pzSuitCancel").onclick = () => $("pzSuits").close();
  for (const id of ["pzToday", "pzStats", "pzLevels", "pzCal", "pzDay", "pzAch", "pzPending", "pzTable", "pzGoal", "pzSpeech", "pzCoachActions", "pzResult", "pzSolution", "pzPlayName", "pzPlayMeta", "pzTries", "pzHint", "pzStreak", "pzCountdown", "pzSuitRow"])
    $(id).setAttribute("data-no-translate", "");
  window.addEventListener("hashchange", route);
  window.addEventListener("cu-cloud-applied", render);
  window.addEventListener("cu-economy-change", () => (G ? wallet() : renderHome()));
  window.addEventListener("cu-style-change", render);
  window.addEventListener("app-language", render);
  window.addEventListener("online", () => P.pending().length && sendPending());
  let lastDay = P.today();
  setInterval(() => {
    if (document.hidden) return;
    if (P.today() !== lastDay) {
      lastDay = P.today();
      if (!G) renderHome();
    } else if (!G) countdown();
  }, 30000);
  route();
  if (P.pending().length && navigator.onLine !== false) setTimeout(sendPending, 2500);
})();

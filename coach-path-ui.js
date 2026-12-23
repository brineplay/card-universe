/* Card Universe 7.11 — the lesson path on tutorial.html ("Learn with Max").
   Draws the path of a game (5 levels × 3 lessons + a test), runs a lesson question by question
   (check → right or wrong → continue, wrong answers come back at the end), and shows the result
   (stars, XP, streak, daily goal). Questions and progress come from coach-path.js (CUPath).
   Uses the Coach Max page's own card and table drawing (CUTutorial), so every game looks the same
   as in its lessons and practice matches. Works offline: everything is generated on the device. */
(function () {
  "use strict";
  const P = window.CUPath, T = window.CUTutorial, E = window.PartyEngine, L = window.CUCoachLessons, D = window.CUCoachDrills;
  if (!P || !T || !E || !L) return;
  const $ = (id) => document.getElementById(id);
  const { el, btn } = T;
  const q = new URLSearchParams(location.search);
  const main = document.querySelector(".coach-shell");
  const academy = $("academy");
  const sound = (n) => { try { window.CUSound && window.CUSound.play(n); } catch (_) {} };
  const buzz = (ms) => { try { navigator.vibrate && window.CardHaptics && window.CardHaptics.enabled() && navigator.vibrate(ms); } catch (_) {} };
  // Text for the page translator. A list of sentences can be known as a whole ("Yes! That card fits.") or only
  // sentence by sentence (Max's explanations with card names): keep whichever leaves fewer English words.
  const SENT = /(?<=[.!?…])\s+(?=\S)/;
  // How many of the English words are still there after translating (names like UNO or Max do not count).
  const english = (src, x) => {
    const words = new Set((String(src).match(/[A-Za-z]{3,}/g) || []).filter((w) => !/^(UNO|XP|Max)$/.test(w)));
    return (String(x).match(/[A-Za-z]{3,}/g) || []).filter((w) => words.has(w)).length;
  };
  // An icon and its words as separate text, so the translator sees "Play your cards" and not "🙂 Play your cards".
  function iconEl(tag, cls, icon, text, tail) {
    const n = el(tag, cls);
    n.append(icon + " ", text);
    if (tail) n.append(tail);
    return n;
  }
  function say(node, text) {
    const t = String(text || "");
    const L10 = window.CardLocales, parts = t.split(SENT);
    let whole = parts.length < 2 || !L10 || !L10.lang || L10.lang === "en" || typeof L10.t !== "function";
    if (!whole) whole = english(t, L10.t(t)) <= english(t, parts.map((x) => L10.t(x)).join(" "));
    if (whole) { node.append(t); return node; }
    parts.forEach((x, i) => { if (i) node.append(" "); node.append(x); });
    return node;
  }
  const reduce = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------------- sections ----------------
  const home = el("section", "lp-home");
  home.id = "pathHome";
  home.setAttribute("aria-labelledby", "lpTitle");
  home.hidden = true;
  const play = el("section", "lp-play");
  play.id = "pathPlay";
  play.hidden = true;
  play.setAttribute("aria-label", "Lesson");
  main.insertBefore(home, academy || main.firstChild);
  main.insertBefore(play, home.nextSibling);

  const games = P.games();
  let game = pickStart();
  let openNode = -1;
  let pickerOpen = false;
  let run = null; // the lesson being played

  function pickStart() {
    const want = q.get("path");
    if (want && games.includes(want)) return want;
    const o = P.read();
    if (o.last && games.includes(o.last)) return o.last;
    return games.includes(T.game) ? T.game : games[0];
  }
  const unitClass = (u) => "lp-u" + u;
  const starText = (n) => "★".repeat(n) + "☆".repeat(3 - n);

  // ---------------- path home ----------------
  function renderHome() {
    const o = P.read();
    const stars = P.starsOf(o, game);
    const open = P.unlocked(o, game);
    home.replaceChildren();

    const top = el("div", "lp-top");
    const head = el("div", "lp-head");
    head.append(el("p", "ca-eyebrow", "Learn step by step"));
    const h = el("h2", "", "Lessons from Beginner to Expert");
    h.id = "lpTitle";
    head.append(h);
    top.append(head);

    const stats = el("div", "lp-stats");
    const streak = P.streak(o), today = P.todayXp(o), goal = o.goal;
    const s1 = el("span", "lp-stat lp-streak" + (today ? " on" : ""));
    s1.append(el("b", "", "🔥 " + streak), el("small", "", streak === 1 ? "day in a row" : "days in a row"));
    s1.title = "Learn every day to keep your streak.";
    const s2 = btn("", () => goalPicker(s2));
    s2.className = "lp-stat lp-goal" + (today >= goal ? " done" : "");
    s2.style.setProperty("--p", Math.min(100, Math.round((today / goal) * 100)) + "%");
    s2.append(el("b", "", "⚡ " + today + " / " + goal + " XP"), el("small", "", "Daily goal"));
    s2.setAttribute("aria-label", "Daily goal: " + today + " of " + goal + " XP. Change goal");
    const totalStars = stars.reduce((a, b) => a + b, 0);
    const s3 = el("span", "lp-stat");
    s3.append(el("b", "", "⭐ " + totalStars + " / " + P.STEPS * 3), el("small", "", "Stars"));
    stats.append(s1, s2, s3);
    const inf = P.infiniteHearts();
    const hb = btn("", () => { const old = home.querySelector(".lp-shop"); if (old) { old.remove(); return; } top.after(heartsShop(renderHome)); });
    hb.className = "lp-heartbar" + (inf ? " on" : "");
    hb.append(el("b", "", "❤️ " + (inf ? "∞" : "")), el("span", "", "Infinite hearts"), el("small", "", inf ? "Tests never run out of hearts." : fmt(P.HEARTS_PRICE) + " coins"));
    hb.setAttribute("aria-label", inf ? "Infinite hearts: tests never run out of hearts." : "Infinite hearts for " + fmt(P.HEARTS_PRICE) + " coins");
    top.append(stats, hb);
    home.append(top);

    // game switcher
    const sw = el("div", "lp-switch");
    const gb = btn("", () => { pickerOpen = !pickerOpen; renderHome(); });
    gb.className = "lp-game";
    gb.setAttribute("aria-expanded", String(pickerOpen));
    gb.append(el("span", "lp-game-name", P.gameName(game)), el("span", "lp-game-more", pickerOpen ? "Close ▴" : "Change game ▾"));
    sw.append(gb);
    const lvl = Math.min(P.UNITS.length - 1, Math.floor(open / P.PER_UNIT));
    sw.append(open >= P.STEPS ? iconEl("span", "lp-level " + unitClass(lvl), "👑", "All done!") : iconEl("span", "lp-level " + unitClass(lvl), P.UNITS[lvl].icon, P.UNITS[lvl].name));
    home.append(sw);
    if (pickerOpen) home.append(picker(o));

    // the path
    const path = el("div", "lp-path");
    P.UNITS.forEach((u, ui) => {
      const unit = el("div", "lp-unit " + unitClass(ui));
      const banner = el("div", "lp-banner");
      const bt = el("div", "lp-banner-text");
      bt.append(el("p", "lp-banner-kicker", "Level " + (ui + 1) + " · " + u.name), iconEl("h3", "", u.icon, u.title), el("p", "lp-banner-about", u.about));
      banner.append(bt);
      const first = ui * P.PER_UNIT;
      if (open >= first) {
        const pm = btn("🃏 Play with Max", () => T.open(game, open > first + P.PER_UNIT - 1 ? "free" : "guided"), "lp-banner-btn");
        pm.title = "A practice match with Max. It does not change your stats.";
        banner.append(pm);
      }
      unit.append(banner);
      const nodes = el("div", "lp-nodes");
      for (let k = 0; k < P.PER_UNIT; k++) nodes.append(node(first + k, stars, open));
      unit.append(nodes);
      path.append(unit);
    });
    const end = el("div", "lp-trophy" + (open >= P.STEPS ? " won" : ""));
    end.append(el("span", "lp-trophy-cup", open >= P.STEPS ? "🏆" : "🔒"), el("p", "", open >= P.STEPS ? "You finished every level of " + P.gameName(game) + "!" : "Finish the Expert test to become a master."));
    path.append(end);
    home.append(path);
  }
  const OFFSETS = [0, 1, 2, 1, 0, -1, -2, -1];
  function node(i, stars, open) {
    const info = P.stepInfo(i);
    const done = stars[i] > 0, current = i === open, locked = i > open;
    const wrap = el("div", "lp-node-wrap");
    wrap.style.setProperty("--x", OFFSETS[i % OFFSETS.length]);
    const b = btn("", () => { openNode = openNode === i ? -1 : i; renderHome(); const n = $("lpNode" + i); n && n.focus(); });
    b.id = "lpNode" + i;
    b.className = "lp-node" + (info.test ? " test" : "") + (done ? " done" : "") + (current ? " current" : "") + (locked ? " locked" : "");
    b.append(el("span", "lp-node-icon", locked ? (info.test ? "🏆" : "🔒") : info.test ? "🏆" : done ? "★" : P.UNITS[info.unit].icon));
    b.setAttribute("aria-label", info.name + (done ? " · " + stars[i] + " of 3 stars" : locked ? " · locked" : current ? " · start here" : ""));
    b.setAttribute("aria-expanded", String(openNode === i));
    if (current) wrap.append(el("span", "lp-start", i === 0 && !stars.some(Boolean) ? "START" : "NEXT"));
    wrap.append(b);
    if (done) wrap.append(el("span", "lp-node-stars", starText(stars[i])));
    if (openNode === i) wrap.append(popover(i, stars, open));
    return wrap;
  }
  function popover(i, stars, open) {
    const info = P.stepInfo(i);
    const box = el("div", "lp-pop " + unitClass(info.unit));
    box.setAttribute("role", "group");
    const n = info.slots.length;
    box.append(el("p", "lp-pop-kicker", P.UNITS[info.unit].name + " · " + (info.test ? "Test" : "Lesson " + (info.index + 1) + " of 3")), el("h4", "", info.name));
    const locked = i > open;
    if (locked && info.test) {
      box.append(el("p", "", "Already know this level? Pass the test to jump here."), el("p", "lp-pop-small", P.infiniteHearts() ? "You have infinite hearts." : "You have " + info.def.hearts + " hearts. Each mistake costs one."));
      box.append(btn("Jump here", () => start(i), "primary"));
    } else if (locked) {
      box.append(el("p", "", "Finish the lessons above to open this one."));
    } else {
      box.append(el("p", "", info.test ? n + " questions · " + (P.infiniteHearts() ? "∞" : info.def.hearts) + " hearts · +" + P.XP.test + " XP" : n + " questions · +" + P.XP.lesson + " XP"));
      if (stars[i]) { const best = el("p", "lp-pop-small", "Your best:"); best.append(" ", el("span", "lp-pop-stars", starText(stars[i]))); box.append(best); }
      box.append(btn(stars[i] ? "Practice again" : "Start lesson", () => start(i), "primary"));
    }
    return box;
  }
  function picker(o) {
    const box = el("div", "lp-picker");
    box.setAttribute("role", "group");
    box.setAttribute("aria-label", "Choose a game");
    for (const g of games) {
      const st = P.starsOf(o, g), n = st.filter(Boolean).length, open = P.unlocked(o, g);
      const lvl = Math.min(P.UNITS.length - 1, Math.floor(open / P.PER_UNIT));
      const b = btn("", () => { game = g; pickerOpen = false; openNode = -1; P.setLast(g); renderHome(); home.scrollIntoView({ block: "start", behavior: reduce() ? "auto" : "smooth" }); });
      b.className = "lp-pick" + (g === game ? " on" : "");
      b.append(el("span", "lp-pick-name", P.gameName(g)), n ? (open >= P.STEPS ? iconEl("small", "", "👑", "Master") : iconEl("small", "", P.UNITS[lvl].icon, P.UNITS[lvl].name, " · " + n + " / " + P.STEPS)) : el("small", "", "Not started"));
      const bar = el("span", "lp-pick-bar");
      bar.style.setProperty("--p", Math.round((n / P.STEPS) * 100) + "%");
      b.append(bar);
      box.append(b);
    }
    return box;
  }
  function goalPicker(anchor) {
    const old = home.querySelector(".lp-goals");
    if (old) { old.remove(); return; }
    const o = P.read();
    const box = el("div", "lp-goals");
    box.setAttribute("role", "group");
    box.setAttribute("aria-label", "Daily goal");
    box.append(el("p", "", "How much do you want to learn each day?"));
    const names = { 10: "Relaxed", 20: "Regular", 30: "Serious", 50: "Super" };
    for (const g of P.GOALS) {
      const b = btn(names[g] + " · " + g + " XP", () => { P.setGoal(g); renderHome(); }, g === o.goal ? "primary" : "");
      b.setAttribute("aria-pressed", String(g === o.goal));
      box.append(b);
    }
    anchor.closest(".lp-top").after(box);
  }

  // ---------------- infinite hearts ----------------
  const fmt = (n) => { try { return Number(n).toLocaleString(window.CardLocales && CardLocales.lang || "en"); } catch (_) { return String(n); } };
  // The shop box: what infinite hearts do, the price and the player's coins. Buying is one tap on "Buy".
  function heartsShop(done) {
    const box = el("div", "lp-shop");
    box.setAttribute("role", "group");
    box.setAttribute("aria-label", "Infinite hearts");
    if (P.infiniteHearts()) {
      box.append(el("p", "lp-shop-title", "❤️ ∞"), el("p", "", "You have infinite hearts. Tests never run out of hearts."));
      return box;
    }
    const have = P.coins(), price = P.HEARTS_PRICE;
    box.append(iconEl("p", "lp-shop-title", "❤️", "Infinite hearts"),
      el("p", "", "Never run out of hearts in a test. Mistakes still cost stars, so try your best!"),
      el("p", "lp-shop-price", "Price: " + fmt(price) + " coins · You have " + fmt(have) + " coins"));
    const msg = el("p", "lp-shop-msg");
    msg.setAttribute("aria-live", "polite");
    const buy = btn("Buy for " + fmt(price) + " coins", () => {
      const r = P.buyHearts();
      if (r.ok) {
        sound("win");
        buzz([30, 40, 30]);
        if (run && run.les.hearts) run.infinite = true;
        box.replaceChildren(el("p", "lp-shop-title", "❤️ ∞"), el("p", "", "You have infinite hearts. Tests never run out of hearts."));
        if (done) setTimeout(done, 900);
      } else {
        msg.textContent = r.reason === "coins" ? "You need " + fmt(r.need) + " more coins. Win games to earn coins." : "Coins are not ready yet. Please try again.";
      }
    }, "primary");
    if (have < price) {
      buy.disabled = true;
      msg.textContent = "You need " + fmt(price - have) + " more coins. Win games to earn coins.";
    }
    box.append(buy, msg);
    return box;
  }

  // ---------------- playing a lesson ----------------
  function start(step) {
    const attempt = Math.floor(Math.random() * 1000);
    T.stop();
    T.setStage("path");
    document.body.classList.remove("playing", "ca-home");
    document.body.classList.add("lp-playing");
    for (const id of ["catalog", "lessonArea", "practiceArea", "planArea", "drillArea"]) if ($(id)) $(id).hidden = true;
    if (academy) academy.hidden = true;
    home.hidden = true;
    play.hidden = false;
    play.replaceChildren(el("p", "lp-loading", "Max is shuffling the cards…"));
    window.scrollTo({ top: 0 });
    P.setLast(game);
    // Let the page draw the message first: building a lesson plays a few deals with the engine.
    setTimeout(() => {
      const les = P.build(game, step, attempt);
      run = { les, queue: les.questions.map((x, i) => i), pos: 0, mistakes: 0, hearts: les.hearts, infinite: !!les.hearts && P.infiniteHearts(), missed: new Set(), firstTry: 0, graded: les.questions.filter((x) => x.kind !== "read").length, answer: null, checked: false, started: Date.now() };
      renderQuestion();
    }, 30);
  }
  function exit() {
    run = null;
    play.hidden = true;
    document.body.classList.remove("lp-playing");
    T.catalog();
    home.scrollIntoView({ block: "start" });
  }
  function bar() {
    const top = el("div", "lp-bar");
    const close = btn("✕", () => { if (!run || run.pos === 0 || confirm("Stop this lesson? Your answers in it will not count.")) exit(); }, "lp-close");
    close.setAttribute("aria-label", "Close lesson");
    const pr = el("progress", "lp-progress");
    pr.max = 100;
    pr.value = run ? Math.round((run.pos / run.queue.length) * 100) : 100;
    pr.setAttribute("aria-label", "Lesson progress");
    top.append(close, pr);
    if (run && run.les.hearts) {
      const hs = el("span", "lp-hearts" + (run.infinite ? " lp-inf" : ""), "❤️ " + (run.infinite ? "∞" : run.hearts));
      hs.setAttribute("aria-label", run.infinite ? "Infinite hearts" : run.hearts + " hearts left");
      top.append(hs);
    }
    return top;
  }
  function renderQuestion() {
    if (!run) return;
    if (run.pos >= run.queue.length) return result();
    const x = run.les.questions[run.queue[run.pos]];
    window.__lpCurrent = x; // read by the dev checks (dev/path-check.cjs)
    run.answer = null;
    run.checked = false;
    play.replaceChildren(bar());
    const box = el("div", "lp-q");
    box.append(el("p", "lp-kicker", P.gameName(game) + " · " + run.les.name + (run.missed.has(run.queue[run.pos]) && run.pos >= run.les.questions.length ? " · Try again" : "")));
    const foot = el("div", "lp-foot");
    const fb = el("div", "lp-feedback");
    fb.setAttribute("aria-live", "polite");
    const go = btn("Check answer", () => (run.checked ? next() : checkAnswer(x, box, fb, go, foot)), "primary lp-go");
    go.disabled = x.kind !== "read";
    foot.append(fb, go);
    if (x.kind === "read") drawRead(x, box, go);
    else drawAsk(x, box, go);
    play.append(box, foot);
    roomForFoot(foot);
    const first = box.querySelector("button");
    if (first && !reduce()) first.focus({ preventScroll: true });
  }
  function ask(box, text) {
    const a = el("div", "lp-ask");
    const img = el("img", "cu-coach-portrait lp-max");
    img.src = "./coach-max.png";
    img.width = 52;
    img.height = 52;
    img.alt = "";
    const p = say(el("p", "lp-prompt", ""), text);
    a.append(img, p);
    box.append(a);
  }
  function drawRead(x, box, go) {
    box.classList.add("lp-read");
    box.append(el("p", "lp-new", "✨ New rule"), el("h2", "", x.title));
    const body = el("div", "lp-read-text");
    x.lines.forEach((line) => body.append(say(el("p", "", ""), line)));
    box.append(body);
    if (x.examples.length) {
      const b = el("div", "coach-lesson-board coach-examples");
      for (const g of x.examples) T.row(b, g.label, g.cards);
      box.append(b);
    }
    go.textContent = "Got it!";
    go.disabled = false;
    run.checked = true;
  }
  function cardRow(label, cards, pick) {
    const g = el("div", "coach-table-group");
    if (label) g.append(el("h3", "", label));
    const r = el("div", "coach-card-row lp-cards");
    cards.forEach((c) => r.append(pick ? T.card(c, () => pick(c, r)) : T.card(c)));
    if (!cards.length) r.append(el("span", "coach-empty", "Empty"));
    g.append(r);
    return g;
  }
  function tableOf(state) {
    const b = el("div", "coach-lesson-board lp-board");
    try { T.board(E.view(state, 0), b); } catch (_) {}
    return b;
  }
  function drawAsk(x, box, go) {
    ask(box, x.prompt);
    // A game word this lesson uses before any page taught it: explain it right here.
    if (x.words && x.words.length) {
      const w = el("div", "lp-words");
      w.append(iconEl("p", "lp-words-title", "📖", x.words.length > 1 ? "New words" : "New word"));
      x.words.forEach((t) => w.append(say(el("p", "", ""), t)));
      box.append(w);
    }
    const choose = (val, elx, group) => {
      if (run.checked) return;
      run.answer = val;
      group.querySelectorAll("[aria-pressed]").forEach((n) => n.setAttribute("aria-pressed", "false"));
      elx.setAttribute("aria-pressed", "true");
      go.disabled = false;
      sound("tap");
    };
    const cardPick = (c, row) => { const n = [...row.children].find((e) => e.__card === c); choose(c.id, n || row.querySelector(":focus"), box); };
    const markCards = (row, cards) => [...row.children].forEach((n, k) => { n.__card = cards[k]; n.setAttribute("aria-pressed", "false"); });
    if (x.kind === "cards") {
      if (x.show) box.append(cardRow("This card", x.show));
      const g = cardRow("", x.cards, cardPick);
      markCards(g.querySelector(".coach-card-row"), x.cards);
      g.classList.add("lp-pick-cards");
      box.append(g);
      return;
    }
    if (x.kind === "hand") {
      const v = E.view(x.state, 0);
      box.append(tableOf(x.state));
      const g = cardRow("Your hand", v.hand, cardPick);
      markCards(g.querySelector(".coach-card-row"), v.hand);
      g.classList.add("lp-pick-cards");
      box.append(g);
      return;
    }
    // Option buttons (counts, names, moves, lesson and drill answers)
    if (x.state) {
      const v = E.view(x.state, 0);
      box.append(tableOf(x.state));
      if (v.hand && v.hand.length) box.append(cardRow("Your hand", v.hand));
    } else if (x.kind === "lesson" && x.x.solitaire) {
      const b = el("div", "coach-lesson-board");
      for (const t of x.x.table || []) T.row(b, t.label, t.cards);
      if ((x.x.hand || []).length) T.row(b, "Your cards", x.x.hand);
      box.append(b);
    } else if (x.kind === "drill" && x.d.kind && D) {
      box.append(ownBoard(x.d));
    }
    if (x.cards) box.append(cardRow("", x.cards));
    if (x.groups) for (const g of x.groups) box.append(cardRow(g.label, g.cards));
    const opts = el("div", "lp-options");
    const labels = x.kind === "actions" ? x.actions.map((a) => T.labelAction(a, E.view(x.state, 0))) : x.kind === "lesson" ? x.x.options.map((o) => (typeof o === "string" ? o : o.label)) : x.kind === "drill" ? x.d.options.map((o) => o.label) : x.options;
    labels.forEach((t, i) => {
      const b = btn(t, () => choose(i, b, opts));
      b.setAttribute("aria-pressed", "false");
      opts.append(b);
    });
    box.append(opts);
  }
  function ownBoard(d) {
    const t = D.table(d);
    const b = el("div", "coach-lesson-board ca-own-board ca-own-" + d.kind);
    for (const g of t.groups) {
      const group = cardRow(g.label, g.cards.filter(Boolean));
      if (g.note) group.append(el("p", "coach-quiet", g.note));
      b.append(group);
    }
    if (t.columns) {
      const group = el("div", "coach-table-group");
      group.append(el("h3", "", "Columns"));
      const cols = el("div", "ca-sol-cols");
      t.columns.forEach((col) => {
        const c = el("div", "ca-sol-col");
        for (let k = 0; k < col.down; k++) c.append(T.card(null));
        col.up.forEach((y) => c.append(T.card(y)));
        cols.append(c);
      });
      group.append(cols);
      b.append(group);
    }
    if (t.info) b.append(el("p", "ca-own-info", t.info));
    if (t.hand.length) b.append(cardRow("Your hand", t.hand));
    return b;
  }
  function checkAnswer(x, box, fb, go, foot) {
    if (run.answer === null || run.checked) return;
    const f = P.feedback(x, run.answer);
    run.checked = true;
    const idx = run.queue[run.pos];
    const firstTime = !run.missed.has(idx);
    if (f.ok) {
      if (firstTime) run.firstTry++;
      sound("effect");
      buzz(20);
    } else {
      run.mistakes++;
      run.missed.add(idx);
      if (run.les.hearts && !run.infinite) run.hearts--;
      run.queue.push(idx); // Duolingo style: a missed question comes back at the end
      sound("lose");
      buzz([40, 60, 40]);
    }
    foot.dataset.state = f.ok ? "right" : "wrong";
    fb.replaceChildren(el("strong", "", f.ok ? pickOne(["Great!", "Well done!", "Super!", "Nice!"]) : "Not quite."));
    f.lines.forEach((t) => fb.append(say(el("p", "", ""), t)));
    // Show the right answer: mark it in green.
    box.querySelectorAll("button").forEach((b) => (b.disabled = true));
    if (x.kind === "cards" || x.kind === "hand") {
      box.querySelectorAll(".lp-pick-cards .coach-card").forEach((n) => { if (n.__card && x.good.includes(n.__card.id)) n.classList.add("lp-good"); });
    } else {
      const opts = box.querySelector(".lp-options");
      if (opts && opts.children[x.good]) opts.children[x.good].classList.add("lp-good");
    }
    if (x.type === "count" && x.fits) markFits(box, x);
    const chosen = box.querySelector('[aria-pressed="true"]');
    if (chosen && !f.ok) chosen.classList.add("lp-bad");
    box.classList.add("lp-checked");
    box.querySelectorAll(".lp-pick-cards .coach-card, .lp-options button").forEach((n) => { if (!n.classList.contains("lp-good") && !n.classList.contains("lp-bad")) n.classList.add("lp-dim"); });
    go.textContent = "Continue";
    go.disabled = false;
    roomForFoot(foot);
    go.focus({ preventScroll: true });
    if (run.les.hearts && !run.infinite && run.hearts <= 0) {
      go.textContent = "See result";
      go.onclick = () => failed();
    }
  }
  // The answer bar is fixed at the bottom; keep the page tall enough to scroll everything above it.
  function roomForFoot(foot) {
    play.style.paddingBottom = foot.offsetHeight + 24 + "px";
  }
  function markFits(box, x) {
    const v = E.view(x.state, 0);
    const rows = box.querySelectorAll(".coach-table-group .coach-card-row");
    const handRow = rows[rows.length - 1];
    if (!handRow) return;
    [...handRow.children].forEach((n, k) => { const c = v.hand[k]; if (c && x.fits.includes(c.id)) n.classList.add("lp-good"); });
  }
  const pickOne = (a) => a[Math.floor(Math.random() * a.length)];
  function next() {
    if (!run) return;
    run.pos++;
    renderQuestion();
  }
  function failed() {
    const step = run.les.step;
    play.replaceChildren(bar());
    const box = el("div", "lp-result lp-failed");
    box.append(el("div", "lp-result-icon", "💔"), el("h2", "", "Out of hearts"), el("p", "", "That was a hard test. Practice a little and try again. You can do it!"));
    const acts = el("div", "lp-result-actions");
    acts.append(btn("Try again", () => start(step), "primary"), btn("Back to the path", exit));
    box.append(acts);
    box.append(heartsShop(null));
    play.append(box);
    sound("lose");
  }
  function result() {
    const les = run.les;
    const before = P.read();
    const oldStreak = P.streak(before), oldToday = P.todayXp(before);
    const r = P.finish(game, les.step, run.mistakes);
    const after = P.read();
    const streak = P.streak(after), today = P.todayXp(after);
    play.replaceChildren(bar());
    const box = el("div", "lp-result");
    box.append(el("div", "lp-result-icon", les.test ? "🏆" : "🎉"), el("h2", "", les.test ? "Test passed!" : "Lesson complete!"));
    const st = el("p", "lp-result-stars", starText(r.stars));
    st.setAttribute("aria-label", r.stars + " of 3 stars");
    box.append(st);
    const cards = el("div", "lp-result-cards");
    const stat = (k, v, cls = "") => { const c = el("div", "lp-result-card " + cls); c.append(el("small", "", k), el("b", "", v)); return c; };
    const graded = run.graded;
    cards.append(stat("XP", "+" + r.xp, "xp"), stat("Right the first time", run.firstTry + " / " + graded, "acc"), stat("Streak", "🔥 " + streak, "fire"));
    box.append(cards);
    if (run.mistakes === 0) box.append(el("p", "lp-result-note", "Perfect! No mistakes. +" + P.XP.perfect + " bonus XP."));
    if (streak > oldStreak) box.append(el("p", "lp-result-note", streak === 1 ? "You started a streak! Come back tomorrow." : "Your streak grew! Keep learning every day."));
    if (oldToday < after.goal && today >= after.goal) box.append(el("p", "lp-result-note", "🎯 Daily goal reached!"));
    if (les.test && les.unit < P.UNITS.length - 1) box.append(iconEl("p", "lp-result-note", P.UNITS[les.unit + 1].icon, "New level open: " + P.UNITS[les.unit + 1].name));
    if (les.test && les.unit === P.UNITS.length - 1) box.append(iconEl("p", "lp-result-note", "👑", "You are a master of " + P.gameName(game) + "!"));
    box.append(el("p", "lp-result-small", "Practice lessons give no coins and do not change your stats."));
    const acts = el("div", "lp-result-actions");
    const nextStep = P.unlocked(after, game);
    acts.append(btn("Continue", () => { openNode = -1; exit(); }, "primary"));
    if (nextStep < P.STEPS && nextStep !== les.step) acts.append(btn("Next lesson", () => start(nextStep)));
    box.append(acts);
    play.append(box);
    sound("win");
    buzz(30);
    run = null;
    const pr = play.querySelector(".lp-progress");
    if (pr) pr.value = 100;
  }

  // ---------------- page wiring ----------------
  function show(stage) {
    if (stage === "path") return;
    if (run) { run = null; play.hidden = true; document.body.classList.remove("lp-playing"); }
    home.hidden = stage !== "catalog";
    if (!home.hidden) renderHome();
  }
  window.addEventListener("cu-coach-stage", (e) => show(e.detail && e.detail.stage));
  window.addEventListener("cu-cloud-applied", () => { if (!home.hidden) renderHome(); });
  window.addEventListener("keydown", (e) => {
    if (play.hidden || e.key !== "Enter" || e.target.closest(".lp-options, .lp-cards")) return;
    const go = play.querySelector(".lp-go");
    if (go && !go.disabled && document.activeElement !== go) { e.preventDefault(); go.click(); }
  });
  show(T.stage);
  if (q.has("path")) {
    if (T.stage !== "catalog") T.catalog();
    setTimeout(() => home.scrollIntoView({ block: "start" }), 50);
  }
  window.CUPathUI = { render: renderHome, start, get game() { return game; }, set game(g) { if (games.includes(g)) { game = g; renderHome(); } } };
})();

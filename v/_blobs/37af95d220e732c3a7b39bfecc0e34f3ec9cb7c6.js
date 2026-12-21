/* Coach Max 2.0 — post-match review screen (Card Universe 7.1).
   Used two ways with the same code:
   - In-page overlay opened by the "📊 Review with Coach Max" button on end-of-match screens
     (CUReview.open(log): analyses in a worker, records mastery once, saves the review locally).
   - Standalone page review.html?id=<review id> (CUReview.page(root)): shows a saved review, or the list.
   Reviews never touch coins, quests, season XP or achievements. */
(function () {
  "use strict";
  const A = window.CUCoachAnalyzer;
  const L = (s) => (window.CardLocales?.t ? window.CardLocales.t(s) : s);
  const GRADE = {
    best: ["Best", "★"],
    good: ["Good", "✓"],
    inacc: ["Inaccuracy", "?!"],
    mist: ["Mistake", "?"],
    blun: ["Blunder", "??"],
    forced: ["Only move", "·"],
  };
  const reduced = () =>
    window.CardMotion?.reduced?.() || document.documentElement.dataset.cardMotion === "reduced" || matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = String(text);
    return e;
  }
  const gameName = (g) => A.NAMES[g] || g;

  /* ---------- mini cards ---------- */
  const UNO_T = { skip: "⊘", reverse: "⇄", d1: "+1", d2: "+2", d4: "+4", d5: "+5", d6: "+6", d10: "+10", r4: "⇄4", wild: "W", roulette: "◎", all: "⊘⊘", skip2: "⊘2", discard: "≡", flip: "↻", swap: "⇆", target: "◎2", hit: "✦", attack: "✦", power: "ϟ", powerall: "ϟϟ", point: "☝", pile: "▤", link: "∞", team: "⇆", partner: "♲" };
  function mini(codeStr, extra) {
    const span = el("span", "crv-card" + (extra ? " " + extra : ""));
    if (!codeStr || codeStr === "?") {
      span.classList.add("back");
      span.setAttribute("aria-label", L("a hidden card"));
      return span;
    }
    if (codeStr.startsWith("u:")) {
      const [, c, t] = codeStr.split(":");
      span.classList.add("uno", "u-" + c);
      span.append(el("b", "", /^\d$/.test(t) ? t : UNO_T[t] || t));
      span.title = A.cardName(codeStr);
      span.setAttribute("aria-label", A.cardName(codeStr));
      return span;
    }
    if (codeStr.startsWith("·")) {
      span.classList.add("empty");
      span.append(el("i", "", codeStr.slice(1)));
      return span;
    }
    const more = codeStr.endsWith("+");
    const c = more ? codeStr.slice(0, -1) : codeStr;
    const s = c.slice(-1),
      r = c.slice(0, -1);
    span.classList.add("♥♦".includes(s) ? "red" : "black");
    if (more) span.classList.add("more");
    span.append(el("b", "", r), el("i", "", s));
    span.title = A.cardName(c);
    span.setAttribute("aria-label", A.cardName(c));
    return span;
  }
  const INFO = {
    trump: (v) => ["Trump", v],
    trumpCard: null,
    color: (v) => ["Color", A.cardName ? (v || "").replace(/^./, (x) => x.toUpperCase()) : v],
    pen: (v) => ["Extra cards waiting", "+" + v],
    pot: (v) => ["Pot", v],
    toCall: (v) => ["To call", v],
    chips: (v) => ["Your chips", v],
    suit: (v) => ["Suit to match", v],
    books: (v) => ["Your books", v],
    total: (v) => ["Your total", v],
    claim: (v) => ["Card to claim", v],
    bid: (v) => ["Promise", v],
    points: (v) => ["Your points", v],
    stock: (v) => ["Cards left to draw", v],
  };
  function boardView(b, names) {
    const box = el("div", "crv-board cu-table-surface");
    if (!b) return box;
    const table = el("div", "crv-table");
    for (const grp of b.g || []) {
      const g = el("div", "crv-group");
      g.append(el("small", "crv-label", grp.l));
      const row = el("div", "crv-row");
      if (grp.p) {
        if (!grp.p.length) row.append(el("span", "crv-empty", "No cards yet"));
        for (const [a, c] of grp.p) {
          const pair = el("span", "crv-pair");
          pair.append(mini(a));
          if (c) pair.append(mini(c, "cover"));
          row.append(pair);
        }
      } else if (grp.d) grp.c.forEach((x, i) => {
        const col = el("span", "crv-col");
        if (grp.d[i]) col.append(el("small", "crv-down", "▮".repeat(Math.min(grp.d[i], 6))));
        col.append(mini(x === "·" ? null : x, x === "·" ? "none" : ""));
        row.append(col);
      });
      else (grp.c || []).forEach((x, i) => {
        const card = mini(x);
        if (grp.w) card.title = (names[grp.w[i]] || "") + " · " + card.title;
        row.append(card);
      });
      if (grp.r) g.classList.add("crv-run");
      g.append(row);
      table.append(g);
    }
    const facts = el("div", "crv-facts");
    for (const [k, v] of b.i || []) {
      const f = INFO[k];
      if (!f || v === undefined || v === null || v === "") continue;
      const [label, value] = f(v);
      const chip = el("span", "crv-fact");
      chip.append(el("small", "", label), el("b", "", value));
      facts.append(chip);
    }
    for (const [seat, n] of b.o || []) {
      const chip = el("span", "crv-fact crv-opp");
      chip.append(el("small", "", names[seat] || L("Player") + " " + (seat + 1)), el("b", "", n + " 🂠"));
      chip.setAttribute("data-user-text", "");
      facts.append(chip);
    }
    if (table.childElementCount) box.append(table);
    if (facts.childElementCount) box.append(facts);
    if (b.h && b.h.length) {
      const hand = el("div", "crv-hand");
      hand.append(el("small", "crv-label", "Your hand"));
      const row = el("div", "crv-row");
      b.h.forEach((x) => row.append(mini(x)));
      hand.append(row);
      box.append(hand);
    }
    return box;
  }
  function gradeBadge(g) {
    const [label, sym] = GRADE[g] || GRADE.good;
    const b = el("span", "crv-grade g-" + g);
    b.append(el("i", "", sym), el("span", "", label));
    return b;
  }
  function moveText(m, names) {
    const box = el("div", "crv-explain");
    if (m.g === "forced") {
      box.append(el("p", "crv-chose", A.explain(m, { names })[0]), el("p", "crv-note", "This was the only move you could make."));
      return box;
    }
    const lines = A.explain(m, { names });
    box.append(el("p", "crv-chose", lines[0]));
    if (m.b) box.append(el("p", "crv-better", lines[1]));
    const reason = lines[m.b ? 2 : 1];
    if (reason && !["best", "good"].includes(m.g)) box.append(el("p", "crv-why", reason));
    if (m.t && window.CUMastery?.TAGS?.[m.t]) {
      const tag = el("span", "crv-tag", window.CUMastery.TAGS[m.t].title);
      box.append(tag);
    }
    if (m.g === "best") box.append(el("p", "crv-note", "Coach Max agrees with this move."));
    else if (m.g === "good")
      box.append(el("p", "crv-note", !m.b ? "A fine move." : m.l >= 0.06 ? "A fair move. The replays slightly favoured another move, but it is a close call." : "A fine move. The difference is very small."));
    const ev = A.evidence(m);
    if (ev.length && m.b) {
      // One text node per sentence, so each sentence is translated on its own.
      const p = el("p", "crv-evidence");
      ev.forEach((t, i) => p.append(el("span", "", t), i < ev.length - 1 ? " " : ""));
      box.append(p);
    }
    return box;
  }

  /* ---------- summary parts ---------- */
  function ring(acc) {
    const wrap = el("div", "crv-ring");
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 120 120");
    svg.setAttribute("aria-hidden", "true");
    const bg = document.createElementNS(ns, "circle"),
      fg = document.createElementNS(ns, "circle");
    for (const c of [bg, fg]) {
      c.setAttribute("cx", "60");
      c.setAttribute("cy", "60");
      c.setAttribute("r", "52");
    }
    bg.setAttribute("class", "crv-ring-bg");
    fg.setAttribute("class", "crv-ring-fg");
    const len = 2 * Math.PI * 52;
    fg.style.strokeDasharray = String(len);
    fg.style.strokeDashoffset = String(reduced() ? len * (1 - acc / 100) : len);
    svg.append(bg, fg);
    const num = el("div", "crv-ring-num");
    num.append(el("b", "", acc), el("small", "", "Accuracy"));
    wrap.append(svg, num);
    wrap.setAttribute("role", "img");
    wrap.setAttribute("aria-label", L("Accuracy") + " " + acc + "%");
    if (!reduced()) requestAnimationFrame(() => requestAnimationFrame(() => (fg.style.strokeDashoffset = String(len * (1 - acc / 100)))));
    return wrap;
  }
  function counts(r) {
    const box = el("div", "crv-counts");
    for (const g of ["best", "good", "inacc", "mist", "blun"]) {
      const c = el("span", "crv-count g-" + g);
      c.append(el("i", "", GRADE[g][1]), el("b", "", r.counts[g] || 0), el("small", "", GRADE[g][0]));
      box.append(c);
    }
    return box;
  }
  function masteryBox(r) {
    const m = r.mastery;
    const box = el("section", "crv-panel crv-mastery");
    box.append(el("h3", "", "Your mastery"));
    if (!m || !m.after) {
      box.append(el("p", "crv-note", "Mastery is saved on the device where the review was made."));
      return box;
    }
    const lvl = m.after.level;
    const row = el("div", "crv-mastery-row");
    const badge = el("div", "crv-level l" + (lvl.index || 0));
    badge.append(el("b", "", lvl.name));
    const info = el("div", "crv-mastery-info");
    const head = el("p", "crv-mastery-head");
    head.append(el("span", "", gameName(r.g)), document.createTextNode(" · "), el("strong", "", lvl.name));
    info.append(head);
    if (m.gained > 0) info.append(el("p", "crv-xp", "+" + m.gained + " XP"));
    else info.append(el("p", "crv-note", "This match was already counted."));
    const LV = window.CUMastery?.LEVELS || [];
    const curXp = (LV[lvl.index] || [0, 0])[1];
    if (lvl.next) {
      const bar = el("div", "crv-bar");
      const fill = el("i");
      const pct = Math.max(0, Math.min(100, ((m.after.xp - curXp) / Math.max(1, lvl.next.xp - curXp)) * 100));
      fill.style.width = (reduced() ? pct : 0) + "%";
      bar.append(fill);
      bar.setAttribute("role", "progressbar");
      bar.setAttribute("aria-valuemin", "0");
      bar.setAttribute("aria-valuemax", "100");
      bar.setAttribute("aria-valuenow", String(Math.round(pct)));
      if (!reduced()) requestAnimationFrame(() => requestAnimationFrame(() => (fill.style.width = pct + "%")));
      info.append(bar);
      const need = [m.after.xp + " / " + lvl.next.xp + " XP"];
      if (lvl.next.accuracy) need.push(L("average accuracy") + " " + lvl.next.accuracy + "%");
      const nx = el("p", "crv-note");
      nx.append(el("span", "", "Next level"), document.createTextNode(": "), el("strong", "", lvl.next.name), document.createTextNode(" · " + need.join(" · ")));
      info.append(nx);
    } else info.append(el("p", "crv-note", "Top level reached!"));
    row.append(badge, info);
    box.append(row);
    return box;
  }

  /* ---------- the review ---------- */
  function render(host, r, opts = {}) {
    host.replaceChildren();
    const names = r.names || [];
    const sheet = el("div", "crv-sheet");
    // header
    const head = el("header", "crv-head");
    const img = el("img", "crv-max");
    img.src = "coach-max.png";
    img.alt = "Coach Max";
    img.width = 72;
    img.height = 72;
    const title = el("div", "crv-title");
    title.append(el("small", "", "COACH MAX · MATCH REVIEW"));
    const h = el("h2", "", gameName(r.g));
    h.id = "crvTitle";
    title.append(h);
    const res = el("span", "crv-result r-" + r.result, r.result === "won" ? "Won" : r.result === "draw" ? "Draw" : "Lost");
    title.append(res);
    head.append(img, title);
    if (opts.onClose) {
      const x = el("button", "crv-close", "×");
      x.type = "button";
      x.setAttribute("aria-label", "Close");
      x.onclick = opts.onClose;
      head.append(x);
    }
    sheet.append(head);
    // summary
    const sum = el("section", "crv-panel crv-summary");
    const right = el("div", "crv-verdict");
    const bubble = el("p", "crv-bubble", A.verdict(r.acc));
    right.append(bubble, counts(r));
    if (r.method === "checks") right.append(el("p", "crv-note", "Solitaire review: Max checks each move for missed chances to uncover cards and fill the home piles."));
    sum.append(ring(r.acc), right);
    sheet.append(sum);
    sheet.append(masteryBox(r));
    // key moments
    const keys = el("section", "crv-panel crv-keys");
    keys.append(el("h3", "", "Key moments"));
    const km = (r.key || []).map((i) => r.moves.find((m) => m.i === i)).filter(Boolean);
    if (!km.length) keys.append(el("p", "crv-clean", "No mistakes found. Max is impressed!"));
    const grid = el("div", "crv-key-grid");
    km.forEach((m, k) => {
      const card = el("article", "crv-key g-" + m.g);
      const top = el("div", "crv-key-top");
      top.append(el("span", "crv-key-n", "#" + (k + 1)), gradeBadge(m.g), el("small", "crv-moveno", L("Move") + " " + m.n));
      card.append(top, boardView(m.bd, names), moveText(m, names));
      const go = el("button", "crv-link", "Show in timeline →");
      go.type = "button";
      go.onclick = () => select(r.moves.indexOf(m), true);
      card.append(go);
      grid.append(card);
    });
    keys.append(grid);
    sheet.append(keys);
    // timeline
    const tl = el("section", "crv-panel crv-timeline");
    tl.append(el("h3", "", "Move by move"));
    const strip = el("div", "crv-strip");
    strip.setAttribute("role", "listbox");
    strip.setAttribute("aria-label", L("Move by move"));
    r.moves.forEach((m, i) => {
      const b = el("button", "crv-dot g-" + m.g);
      b.type = "button";
      b.textContent = String(m.n);
      b.setAttribute("role", "option");
      b.setAttribute("aria-label", L("Move") + " " + m.n + ": " + L(GRADE[m.g][0]));
      b.onclick = () => select(i, false);
      strip.append(b);
    });
    const nav = el("div", "crv-nav");
    const prev = el("button", "crv-step", "← Previous"),
      next = el("button", "crv-step", "Next →"),
      where = el("div", "crv-where");
    prev.type = next.type = "button";
    nav.append(prev, where, next);
    const stage = el("div", "crv-stage");
    tl.append(strip, nav, stage);
    sheet.append(tl);
    const fair = el("p", "crv-fair", "Coach Max only uses what you could see during the match. Hidden cards are shuffled again for every replay, and reviews never change coins, quests or achievements.");
    sheet.append(fair);
    if (opts.footer) sheet.append(opts.footer);
    host.append(sheet);
    let cur = -1;
    function select(i, scroll) {
      if (i < 0 || i >= r.moves.length) return;
      cur = i;
      const m = r.moves[i];
      strip.querySelectorAll(".crv-dot").forEach((d, k) => {
        d.classList.toggle("on", k === i);
        d.setAttribute("aria-selected", String(k === i));
      });
      const dot = strip.children[i];
      if (dot) strip.scrollTo({ left: dot.offsetLeft - strip.clientWidth / 2 + dot.offsetWidth / 2, behavior: reduced() ? "auto" : "smooth" });
      where.replaceChildren(el("strong", "", L("Move") + " " + m.n + " / " + r.moves.length), gradeBadge(m.g));
      prev.disabled = i === 0;
      next.disabled = i === r.moves.length - 1;
      const view = el("div", "crv-move");
      view.append(boardView(m.bd, names), moveText(m, names));
      stage.replaceChildren(view);
      if (scroll) tl.scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "start" });
    }
    prev.onclick = () => select(cur - 1);
    next.onclick = () => select(cur + 1);
    const firstKey = km.length ? r.moves.indexOf(km[0]) : 0;
    select(Math.max(0, firstKey), false);
    return {
      key(e) {
        if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
        if (e.key === "ArrowLeft") {
          select(cur - 1);
          e.preventDefault();
        } else if (e.key === "ArrowRight") {
          select(cur + 1);
          e.preventDefault();
        }
      },
      select,
      get current() {
        return cur;
      },
    };
  }

  /* ---------- finishing an analysis: mastery once, local storage ---------- */
  function finalize(review) {
    const M = window.CUMastery;
    if (M) {
      const before = M.game(review.g);
      const rec = M.record(review.g, A.masterySummary(review));
      const after = rec || M.game(review.g);
      review.mastery = {
        recorded: !!rec,
        gained: rec ? rec.xp - (before?.xp || 0) : 0,
        before: before ? { xp: before.xp, level: before.level } : null,
        after: after ? { xp: after.xp, level: after.level } : null,
      };
    }
    A.saveReview(review);
    return review;
  }

  /* ---------- in-page overlay ---------- */
  const cache = new Map();
  let open_ = null;
  // opts.onClose runs after the overlay is gone (the game page can show its results again).
  function open(log, opts = {}) {
    if (!log || !log.done) return;
    close();
    const back = document.activeElement;
    const overlay = el("div", "crv-overlay");
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-labelledby", "crvTitle");
    const host = el("div", "crv-host");
    overlay.append(host);
    document.body.append(overlay);
    document.documentElement.classList.add("crv-lock");
    let api = null;
    const control = {};
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      } else api?.key(e);
    };
    document.addEventListener("keydown", onKey);
    open_ = {
      overlay,
      close() {
        control.cancel?.();
        document.removeEventListener("keydown", onKey);
        overlay.remove();
        document.documentElement.classList.remove("crv-lock");
        open_ = null;
        try {
          back?.focus?.();
        } catch (e) {}
        try {
          opts.onClose?.();
        } catch (e) {}
      },
    };
    const show = (review) => {
      const footer = el("div", "crv-footer");
      const full = el("a", "crv-btn", "Open as a page");
      full.href = "review.html?id=" + encodeURIComponent(review.id);
      const done = el("button", "crv-btn crv-primary", "Back to the game");
      done.type = "button";
      done.onclick = close;
      footer.append(full, done);
      api = render(host, review, { onClose: close, footer });
      host.querySelector(".crv-close")?.focus();
    };
    const saved = cache.get(log.id) || A.getReview(log.id);
    if (saved) return show(saved);
    // progress screen
    const sheet = el("div", "crv-sheet crv-loading");
    const x = el("button", "crv-close", "×");
    x.type = "button";
    x.setAttribute("aria-label", "Close");
    x.onclick = close;
    const img = el("img", "crv-max big");
    img.src = "coach-max.png";
    img.alt = "Coach Max";
    const h = el("h2", "", "Max is replaying your match…");
    h.id = "crvTitle";
    const p = el("p", "crv-note", "He tries other moves in every position, with the hidden cards shuffled each time.");
    const bar = el("div", "crv-bar big");
    const fill = el("i");
    bar.append(fill);
    bar.setAttribute("role", "progressbar");
    bar.setAttribute("aria-valuemin", "0");
    bar.setAttribute("aria-valuemax", "100");
    const pct = el("b", "crv-pct", "0%");
    sheet.append(x, img, h, p, bar, pct);
    host.append(sheet);
    x.focus();
    A.analyze(log, {
      control,
      onProgress(m) {
        const v = m.total ? Math.min(99, Math.round((m.done / m.total) * 100)) : 0;
        fill.style.width = v + "%";
        bar.setAttribute("aria-valuenow", String(v));
        pct.textContent = v + "%";
      },
    })
      .then((review) => {
        if (!open_ || open_.overlay !== overlay) return;
        finalize(review);
        cache.set(log.id, review);
        show(review);
        window.dispatchEvent(new CustomEvent("cu-review-ready", { detail: { id: review.id, game: review.g } }));
      })
      .catch((e) => {
        if (String(e?.message) === "cancelled" || !open_) return;
        h.textContent = "Max could not review this match.";
        p.textContent = "Please try again after your next match.";
      });
  }
  function close() {
    open_?.close();
  }

  /* ---------- standalone page ---------- */
  function listView(host, note) {
    const sheet = el("div", "crv-sheet");
    const head = el("header", "crv-head");
    const img = el("img", "crv-max");
    img.src = "coach-max.png";
    img.alt = "Coach Max";
    const t = el("div", "crv-title");
    t.append(el("small", "", "COACH MAX"), el("h2", "", "Your match reviews"));
    head.append(img, t);
    sheet.append(head);
    if (note) sheet.append(el("p", "crv-panel crv-note crv-missing", note));
    const list = A.loadReviews();
    const panel = el("section", "crv-panel");
    if (!list.length) {
      panel.append(el("p", "", "No reviews yet. Finish a match and tap “📊 Review with Coach Max” on the results screen."));
      const a = el("a", "crv-btn crv-primary", "Play a game");
      a.href = "library.html";
      panel.append(a);
    } else {
      panel.append(el("p", "crv-note", "Your last 10 reviews are kept on this device."));
      const ul = el("ul", "crv-list");
      for (const r of list) {
        const li = el("li");
        const a = el("a", "crv-list-item");
        a.href = "review.html?id=" + encodeURIComponent(r.id);
        const acc = el("span", "crv-list-acc", r.acc);
        const txt = el("span", "crv-list-text");
        txt.append(el("strong", "", gameName(r.g)));
        const meta = el("small");
        meta.append(el("span", "", r.result === "won" ? "Won" : r.result === "draw" ? "Draw" : "Lost"), document.createTextNode(" · " + new Date(r.at || Date.now()).toLocaleDateString(document.documentElement.lang || undefined)));
        if (r.counts) meta.append(document.createTextNode(" · "), el("span", "", L("Mistakes") + ": " + ((r.counts.mist || 0) + (r.counts.blun || 0))));
        txt.append(meta);
        a.append(acc, txt, el("span", "crv-list-go", "→"));
        li.append(a);
        ul.append(li);
      }
      panel.append(ul);
    }
    sheet.append(panel);
    host.replaceChildren(sheet);
  }
  function page(host) {
    const id = new URLSearchParams(location.search).get("id");
    const draw = () => {
      if (!id) return listView(host);
      const r = A.getReview(id);
      if (!r) return listView(host, "This review is not on this device any more. Reviews are kept only for your last 10 matches.");
      const footer = el("div", "crv-footer");
      const all = el("a", "crv-btn", "All reviews");
      all.href = "review.html";
      const play = el("a", "crv-btn crv-primary", "Play again");
      play.href = playHref(r);
      footer.append(all, play);
      const api = render(host, r, { footer });
      document.onkeydown = (e) => api.key(e);
    };
    draw();
    window.addEventListener("app-language", draw);
  }
  function playHref(r) {
    const g = r.g,
      src = r.src;
    if (g === "solitaire") return "solitaire.html";
    if (String(g).startsWith("poker-") && src === "poker") return "poker.html";
    if (src === "uno") return "uno.html";
    if (src === "friend") return "friend.html";
    if (src === "library") return "library.html?game=" + encodeURIComponent(String(g).startsWith("durak") ? "durak" : g);
    return "party.html?game=" + encodeURIComponent(g) + "&solo=1";
  }
  window.CUReview = { open, close, render, page, finalize, boardView, mini };
})();

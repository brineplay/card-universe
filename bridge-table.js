/* Card Universe — Contract Bridge table (7.2 plug-in game). Phone-first.
   CUBridgeTable.mount(el, opts) draws a whole match into el and runs the three bots.
   opts: {deals:1|4|8, level:'casual'|'normal'|'strong'|'expert', seed, names:[S,W,N,E], avatars:[],
          onEnd(result), onExit(), onAction(view, action), onDeal(entry) — optional hooks for the host page}.
   The player sits South; North is the bot partner. When North wins the contract the player declares anyway
   (plays both hands), as in most bridge apps. Returns {destroy(), restart(), view()}.
   Needs bridge-engine.js (window.BridgeEngine). */
(function () {
  "use strict";
  const E = () => window.BridgeEngine;
  const T = (s, ...a) => {
    let x = window.CardLocales?.t ? CardLocales.t(s) : s;
    a.forEach((v, i) => (x = x.split("{" + i + "}").join(v)));
    return x;
  };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const RED = "♥♦";
  const SUITCLASS = { "♠": "suit-spade", "♣": "suit-club", "♥": "suit-heart", "♦": "suit-diamond" };
  const STRAIN_SYM = { C: "♣", D: "♦", H: "♥", S: "♠", N: "NT" };
  const SEAT_NAME = ["South", "West", "North", "East"];
  const COLUMN_ORDER = [1, 2, 3, 0]; // auction columns W N E S
  const LEVELS = { casual: "easy", easy: "easy", normal: "normal", strong: "hard", expert: "hard", hard: "hard" };
  const DELAY = { bid: 520, play: 560, trick: 950 };

  function cardHTML(c, extra = "") {
    if (!c) return '<div class="card back ' + extra + '"><b>♠</b>' + (window.CUCosmetics?.back?.() || "") + "</div>";
    const art = window.CUCosmetics?.hand?.(c) || "";
    return (
      '<div class="card ' + (RED.includes(c.s) ? "red " : "") + (SUITCLASS[c.s] || "") + (art ? " cu-skinned" : "") + " " + extra + '" data-id="' + c.id + '">' +
      '<span class="corner">' + c.r + "<br>" + c.s + '</span><span class="pip"><span class="rank-mark">' + c.r + '</span><span class="suit-mark">' + c.s +
      '</span></span><span class="corner br">' + c.r + "<br>" + c.s + "</span>" + art + "</div>"
    );
  }
  function cardButton(c, { ok, onClick, extra = "" }) {
    const b = document.createElement("button");
    b.type = "button";
    const inner = cardHTML(c);
    b.className = "card " + (RED.includes(c.s) ? "red " : "") + (SUITCLASS[c.s] || "") + (inner.includes("cu-skinned") ? " cu-skinned" : "") + (ok ? " legal" : "") + (extra ? " " + extra : "");
    b.innerHTML = inner.replace(/^<div[^>]*>|<\/div>$/g, "");
    b.dataset.id = c.id;
    b.disabled = !ok;
    b.setAttribute("aria-label", c.r + " " + c.s);
    b.onclick = onClick;
    return b;
  }
  function callHTML(call) {
    if (call.type === "pass") return '<span class="br-call pass">' + esc(T("Pass")) + "</span>";
    if (call.type === "double") return '<span class="br-call dbl">X</span>';
    if (call.type === "redouble") return '<span class="br-call rdbl">XX</span>';
    const sym = STRAIN_SYM[call.strain];
    return '<span class="br-call bid ' + (call.strain === "H" || call.strain === "D" ? "red" : "") + '">' + call.level + (call.strain === "N" ? "NT" : sym) + "</span>";
  }
  function contractHTML(c) {
    if (!c) return esc(T("Passed out"));
    return callHTML({ type: "bid", level: c.level, strain: c.strain }) + (c.doubled === 1 ? " X" : c.doubled === 2 ? " XX" : "");
  }
  function explainText(x) {
    if (!x) return "";
    const parts = [];
    if (x.asksAces) parts.push(T("Blackwood: asks partner how many aces they hold"));
    if (x.aces !== null) parts.push(T("Shows {0} aces (or 4 when the reply is 5♣)", x.aces));
    if (x.min !== null && x.max !== null && x.max < 37) parts.push(T("{0}–{1} points", x.min, x.max));
    else if (x.min !== null && x.min > 0) parts.push(T("{0}+ points", x.min));
    else if (x.max !== null && x.max < 37) parts.push(T("At most {0} points", x.max));
    for (const s in x.len) parts.push(T("{0}+ cards in {1}", x.len[s], s));
    if (x.bal) parts.push(T("Balanced hand"));
    if (x.takeout) parts.push(T("Takeout double: asks partner to bid their best suit"));
    if (x.artificial) parts.push(T("Artificial: says nothing about the suit named"));
    return parts.length ? parts.join(" · ") : T("No special meaning");
  }

  function mount(root, opts = {}) {
    const B = E();
    if (!B) throw new Error("bridge-engine.js is not loaded");
    const level = LEVELS[opts.level] || "normal";
    const names = (opts.names || ["You", "James", "Michael", "Alex"]).slice(0, 4);
    const avatars = (opts.avatars || ["🙂", "🔥", "❄️", "🐍"]).slice(0, 4);
    let s,
      epoch = 0,
      timer = null,
      destroyed = false,
      pickedLevel = 0,
      holdTrick = null,
      seenHistory = 0,
      sheetOpen = false,
      ended = false;
    root.classList.add("cu-bridge");
    root.innerHTML =
      '<header class="br-top"><div class="br-deal"></div><div class="br-scores" aria-live="polite"></div>' +
      '<div class="br-tools"><button type="button" class="br-tool" data-act="last" aria-label="' + esc(T("Last trick")) + '">↺</button>' +
      '<button type="button" class="br-tool" data-act="help" aria-label="' + esc(T("Bidding guide")) + '">?</button></div></header>' +
      '<section class="br-felt" aria-label="' + esc(T("Bridge table")) + '">' +
      '<div class="br-seat" data-seat="2"></div><div class="br-seat" data-seat="1"></div><div class="br-seat" data-seat="3"></div>' +
      '<div class="br-center"></div><div class="br-seat br-self" data-seat="0"></div></section>' +
      '<section class="br-exposed" hidden></section>' +
      '<div class="br-status status" aria-live="polite"></div>' +
      '<section class="br-bidbox" hidden></section>' +
      '<section class="br-handbox"><div class="br-handhead"><b>' + esc(T("Your hand")) + '</b><span class="br-hcp"></span></div><div class="br-hand hand" role="group" aria-label="' + esc(T("Your hand")) + '"></div></section>' +
      '<div class="br-sheet" hidden><div class="br-sheet-card" role="dialog" aria-modal="true"></div></div>';
    const $ = (sel) => root.querySelector(sel);
    root.querySelector('[data-act="last"]').onclick = showLastTrick;
    root.querySelector('[data-act="help"]').onclick = showGuide;
    const onStyle = () => {
      const felt = $(".br-felt");
      if (felt) delete felt.dataset.cuTexture;
      if (s) render();
    };
    window.addEventListener("cu-style-change", onStyle);

    function start(seed) {
      epoch++;
      clearTimeout(timer);
      s = B.create({ seed: seed ?? opts.seed, deals: opts.deals || 4, level, alwaysDeclare: [0] });
      pickedLevel = 0;
      holdTrick = null;
      seenHistory = 0;
      ended = false;
      closeSheet();
      render();
    }
    function v() {
      return B.view(s, 0);
    }
    function seatLabel(p) {
      return p === 0 ? T("You") : esc(names[p]);
    }

    /* ---------- drawing ---------- */
    function render() {
      if (destroyed) return;
      const view = v();
      window.CUCosmetics?.surface?.($(".br-felt"));
      renderTop(view);
      renderSeats(view);
      renderCenter(view);
      renderExposed(view);
      renderHand(view);
      renderBidBox(view);
      renderStatus(view);
      schedule();
    }
    function renderTop(view) {
      const vul = view.vul;
      const vulText = vul[0] && vul[1] ? T("Both vulnerable") : vul[0] ? T("Your side vulnerable") : vul[1] ? T("Their side vulnerable") : T("No one vulnerable");
      const dealNo = Math.min(view.dealNo + 1, view.deals);
      $(".br-deal").innerHTML =
        "<b>" + esc(T("Deal {0} of {1}", dealNo, view.deals)) + "</b><small>" + esc(T("Dealer: {0}", seatLabel(view.dealer))) + " · " + esc(vulText) + "</small>";
      $(".br-scores").innerHTML =
        '<span class="br-score us"><small>' + esc(T("Us")) + "</small><b>" + view.totals[0] + '</b></span><span class="br-score them"><small>' +
        esc(T("Them")) + "</small><b>" + view.totals[1] + "</b></span>";
      root.querySelector('[data-act="last"]').disabled = !view.lastTrick || view.phase !== "play";
    }
    function renderSeats(view) {
      for (const p of [0, 1, 2, 3]) {
        const el = root.querySelector('.br-seat[data-seat="' + p + '"]');
        const turn = view.phase !== "end" && view.seatToPlay === p && !holdTrick;
        const tags = [];
        if (view.dealer === p && view.phase === "auction") tags.push('<em class="tag">' + esc(T("Dealer")) + "</em>");
        if (view.phase === "play" && view.declarer === p) tags.push('<em class="tag gold">' + esc(T("Declarer")) + "</em>");
        if (view.phase === "play" && view.dummy === p) tags.push('<em class="tag">' + esc(T("Dummy")) + "</em>");
        const vul = view.vul[p % 2];
        el.className = "br-seat" + (p === 0 ? " br-self" : "") + (turn ? " current" : "") + (vul ? " vul" : "");
        if (p === 0) {
          el.innerHTML = "";
          continue;
        }
        el.innerHTML =
          '<span class="avatar">' + esc(avatars[p]) + '</span><b data-user-text>' + esc(names[p]) + "</b><small>" + esc(T(SEAT_NAME[p])) + (p === 2 ? " · " + esc(T("Partner")) : "") + "</small>" +
          '<span class="tags">' + tags.join("") + "</span>" + '<span class="br-count">' + esc(T("{0} cards", view.counts[p])) + "</span>";
      }
      const self = $(".br-self");
      self.innerHTML = "";
    }
    function renderCenter(view) {
      const c = $(".br-center");
      if (view.phase === "auction") {
        c.className = "br-center auction";
        c.innerHTML = auctionGrid(view.auction, view.dealer, view.seatToPlay, true);
        c.querySelectorAll("[data-call]").forEach((cell) => (cell.onclick = () => showExplain(+cell.dataset.call)));
        return;
      }
      c.className = "br-center play";
      const trick = holdTrick ? holdTrick.cards : view.trick;
      const winner = holdTrick ? holdTrick.winner : -1;
      const need = view.contract ? 6 + view.contract.level : 0;
      const declSide = view.declarer % 2;
      const pos = { 0: "s", 1: "w", 2: "n", 3: "e" };
      c.innerHTML =
        '<div class="br-contract">' +
        (view.contract ? contractHTML(view.contract) + " <small>" + esc(T("by {0}", seatLabel(view.declarer))) + "</small>" : "") +
        '<div class="br-tricks"><span>' + esc(T("Us")) + " <b>" + view.tricks[0] + "</b></span><span>" + esc(T("Them")) + " <b>" + view.tricks[1] + "</b></span>" +
        (need ? "<small>" + esc(declSide === 0 ? T("We need {0}", need) : T("They need {0}", need)) + "</small>" : "") + "</div></div>" +
        '<div class="br-trick">' +
        trick.map((x) => '<div class="br-slot ' + pos[x.p] + (x.p === winner ? " win" : "") + '">' + cardHTML(x.card, "small") + "</div>").join("") +
        "</div>";
    }
    function auctionGrid(auction, dealer, toBid, live) {
      const cells = [];
      const startCol = COLUMN_ORDER.indexOf(dealer);
      for (let i = 0; i < startCol; i++) cells.push('<span class="cell empty"></span>');
      auction.forEach((x, i) => cells.push('<button type="button" class="cell" data-call="' + i + '" aria-label="' + esc(T("What does this mean?")) + '">' + callHTML(x.call) + "</button>"));
      if (live && toBid >= 0) cells.push('<span class="cell next" aria-hidden="true">?</span>');
      return (
        '<div class="br-auction" role="table" aria-label="' + esc(T("Bidding")) + '"><div class="head">' +
        COLUMN_ORDER.map((p) => '<span class="' + (p % 2 === 0 ? "us" : "them") + '">' + (p === 0 ? esc(T("You")) : esc(names[p])) + "</span>").join("") +
        '</div><div class="grid">' + cells.join("") + "</div></div>"
      );
    }
    function exposedSeat(view) {
      // The hand shown face up besides your own: dummy (after the lead) or North when you play both hands.
      const seats = Object.keys(view.visible).map(Number);
      return seats.length ? seats[0] : -1;
    }
    function renderExposed(view) {
      const box = $(".br-exposed");
      const p = exposedSeat(view);
      if (p < 0 || view.phase !== "play") {
        box.hidden = true;
        box.innerHTML = "";
        return;
      }
      box.hidden = false;
      const mine = view.actor === 0 && view.seatToPlay === p && !holdTrick;
      const legalIds = new Set(mine ? view.legal.map((a) => a.id) : []);
      const cards = view.visible[p];
      const trump = view.contract && view.contract.strain !== "N" ? STRAIN_SYM[view.contract.strain] : null;
      const order = ["♠", "♥", "♣", "♦"].sort((a, b) => (b === trump) - (a === trump));
      const label = p === view.dummy ? T("{0} — dummy", seatLabel(p)) : T("{0} — you play this hand", seatLabel(p));
      box.className = "br-exposed" + (mine ? " active" : "");
      box.innerHTML = '<div class="br-exhead"><b>' + esc(label) + "</b>" + (mine ? '<em class="tag gold">' + esc(T("Play from here")) + "</em>" : "") + '</div><div class="br-rows"></div>';
      const rows = box.querySelector(".br-rows");
      for (const su of order) {
        const row = document.createElement("div");
        row.className = "br-row";
        row.innerHTML = '<span class="br-suit ' + (RED.includes(su) ? "red" : "") + '">' + su + "</span>";
        const inSuit = cards.filter((c) => c.s === su);
        if (!inSuit.length) row.insertAdjacentHTML("beforeend", '<span class="br-void">—</span>');
        for (const c of inSuit) row.appendChild(cardButton(c, { ok: legalIds.has(c.id), extra: "chip", onClick: () => act({ type: "play", id: c.id }) }));
        rows.appendChild(row);
      }
    }
    function renderHand(view) {
      const hand = $(".br-hand");
      hand.innerHTML = "";
      const all = view.hand;
      const mine = view.phase === "play" && view.actor === 0 && view.seatToPlay === 0 && !holdTrick;
      const legalIds = new Set(mine ? view.legal.map((a) => a.id) : []);
      for (const c of all) hand.appendChild(cardButton(c, { ok: legalIds.has(c.id), onClick: () => act({ type: "play", id: c.id }) }));
      hand.classList.toggle("waiting", !mine);
      $(".br-handhead b").textContent = view.phase === "play" && view.dummy === 0 ? T("Your hand — dummy") : T("Your hand");
      const orig = s.original[0];
      $(".br-hcp").textContent = view.phase === "end" ? "" : T("{0} HCP", B.hcp(orig));
      $(".br-handbox").hidden = view.phase === "end";
    }
    function renderBidBox(view) {
      const box = $(".br-bidbox");
      const mine = view.phase === "auction" && view.actor === 0;
      box.hidden = !mine;
      if (!mine) {
        pickedLevel = 0;
        return;
      }
      const legal = view.legal;
      const bids = legal.filter((a) => a.type === "bid");
      const levels = [...new Set(bids.map((a) => a.level))];
      if (!levels.includes(pickedLevel)) pickedLevel = levels[0] || 0;
      box.innerHTML =
        '<div class="br-levels" role="group" aria-label="' + esc(T("Level")) + '">' +
        [1, 2, 3, 4, 5, 6, 7].map((L) => '<button type="button" data-level="' + L + '" aria-pressed="' + (L === pickedLevel) + '"' + (levels.includes(L) ? "" : " disabled") + ">" + L + "</button>").join("") +
        '</div><div class="br-strains" role="group" aria-label="' + esc(T("Suit")) + '">' +
        ["C", "D", "H", "S", "N"]
          .map((st) => {
            const ok = bids.some((a) => a.level === pickedLevel && a.strain === st);
            return '<button type="button" class="' + (st === "H" || st === "D" ? "red" : "") + '" data-strain="' + st + '"' + (ok ? "" : " disabled") + ">" + (pickedLevel || "") + (st === "N" ? "NT" : STRAIN_SYM[st]) + "</button>";
          })
          .join("") +
        '</div><div class="br-calls"><button type="button" class="primary" data-call="pass">' + esc(T("Pass")) + "</button>" +
        (legal.some((a) => a.type === "double") ? '<button type="button" data-call="double">' + esc(T("Double")) + "</button>" : "") +
        (legal.some((a) => a.type === "redouble") ? '<button type="button" data-call="redouble">' + esc(T("Redouble")) + "</button>" : "") +
        "</div>";
      box.querySelectorAll("[data-level]").forEach(
        (b) =>
          (b.onclick = () => {
            pickedLevel = +b.dataset.level;
            renderBidBox(v());
          }),
      );
      box.querySelectorAll("[data-strain]").forEach((b) => (b.onclick = () => act({ type: "bid", level: pickedLevel, strain: b.dataset.strain })));
      box.querySelectorAll("[data-call]").forEach((b) => (b.onclick = () => act({ type: b.dataset.call })));
    }
    function renderStatus(view) {
      const st = $(".br-status");
      let text = "";
      if (view.phase === "auction") text = view.actor === 0 ? T("Your call. Tap a bid in the auction to see what it means.") : T("{0} is thinking…", names[view.actor]);
      else if (view.phase === "play") {
        if (holdTrick) text = T("{0} wins the trick", holdTrick.winner === 0 ? T("You") : names[holdTrick.winner]);
        else if (view.actor === 0) {
          text = view.seatToPlay === 0 ? T("Your turn: play a card") : T("Your turn: play from {0}'s hand", seatLabel(view.seatToPlay));
          if (!view.trick.length && !view.lastTrick && view.seatToPlay !== 0) text = T("{0} leads", names[view.seatToPlay]);
        } else text = view.trick.length || view.lastTrick ? T("{0} is thinking…", names[view.actor]) : T("{0} makes the opening lead", names[view.seatToPlay]);
      } else text = "";
      st.textContent = text;
    }

    /* ---------- moves ---------- */
    function act(a) {
      if (destroyed || sheetOpen || s.phase === "end") return;
      if (holdTrick && s.actor === 0) clearHold();
      if (s.actor !== 0) return;
      const before = s.history.length,
        trickBefore = s.lastTrick;
      if (!B.apply(s, 0, a)) return;
      opts.onAction?.(v(), a);
      afterMove(before, trickBefore);
    }
    function botMove() {
      if (destroyed || sheetOpen || s.phase === "end" || s.actor === 0) return;
      const p = s.actor;
      const a = B.botAction(s, p);
      const before = s.history.length,
        trickBefore = s.lastTrick;
      if (a) B.apply(s, p, a);
      afterMove(before, trickBefore);
    }
    function afterMove(historyBefore, trickBefore) {
      if (s.history.length > historyBefore) {
        // The deal just ended: show its last trick, then the result.
        const last = s.history[s.history.length - 1];
        if (last.contract && trickBefore !== s.lastTrick) holdTrick = s.lastTrick;
        render();
        const my = epoch;
        timer = setTimeout(() => my === epoch && dealOver(), last.contract ? DELAY.trick : 200);
        return;
      }
      if (s.lastTrick && s.lastTrick !== trickBefore && !s.trick.length) {
        holdTrick = s.lastTrick;
        render();
        const my = epoch;
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (my !== epoch) return;
          clearHold();
          render();
        }, DELAY.trick);
        return;
      }
      render();
    }
    function clearHold() {
      holdTrick = null;
    }
    function schedule() {
      clearTimeout(timer);
      if (destroyed || sheetOpen || holdTrick || s.phase === "end" || s.actor === 0) return;
      const my = epoch;
      timer = setTimeout(() => my === epoch && botMove(), s.phase === "auction" ? DELAY.bid : DELAY.play);
    }

    /* ---------- sheets ---------- */
    function openSheet(html, buttons = []) {
      sheetOpen = true;
      clearTimeout(timer);
      const sh = $(".br-sheet");
      sh.hidden = false;
      const card = sh.querySelector(".br-sheet-card");
      card.innerHTML = html + '<div class="actions br-sheet-actions"></div>';
      const row = card.querySelector(".br-sheet-actions");
      for (const [label, fn, primary] of buttons) {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = label;
        if (primary) b.className = "primary";
        b.onclick = fn;
        row.appendChild(b);
      }
      row.querySelector("button")?.focus();
    }
    function closeSheet() {
      sheetOpen = false;
      const sh = $(".br-sheet");
      if (sh) sh.hidden = true;
    }
    function closeAndGo() {
      closeSheet();
      render();
    }
    function showExplain(i) {
      const x = s.auction[i];
      if (!x) return;
      openSheet(
        '<h3>' + callHTML(x.call) + " " + esc(T("by {0}", x.p === 0 ? T("You") : names[x.p])) + "</h3><p>" + esc(explainText(B.explain(s.auction, i))) + '</p><p class="br-note">' +
          esc(T("This is what the bots read from the call in their bidding system.")) + "</p>",
        [[T("Close"), closeAndGo, true]],
      );
    }
    function showLastTrick() {
      const view = v();
      if (!view.lastTrick) return;
      const pos = { 0: "s", 1: "w", 2: "n", 3: "e" };
      openSheet(
        "<h3>" + esc(T("Last trick")) + '</h3><div class="br-trick review">' +
          view.lastTrick.cards.map((x) => '<div class="br-slot ' + pos[x.p] + (x.p === view.lastTrick.winner ? " win" : "") + '">' + cardHTML(x.card, "small") + "</div>").join("") +
          "</div><p>" + esc(T("{0} won it", seatLabel(view.lastTrick.winner))) + "</p>",
        [[T("Close"), closeAndGo, true]],
      );
    }
    function showGuide() {
      openSheet(
        "<h3>" + esc(T("How the bots bid")) + '</h3><ul class="br-guide">' +
          [
            "Count points: ace 4, king 3, queen 2, jack 1.",
            "Open 1♣/1♦/1♥/1♠ with 12–21 points. 1♥ and 1♠ promise five cards.",
            "1NT = 15–17 balanced · 2NT = 20–21 balanced · 2♣ = 22+ (partner replies 2♦).",
            "2♦/2♥/2♠ opening = six cards, 5–10 points. Three-level opening = seven cards.",
            "Raise partner's suit: 2-level 6–9, 3-level 10–12, game 13–15. A new suit asks partner to bid again.",
            "Over 1NT: 2♦/2♥/2♠ to play, 2NT invites, 3♥/3♠ five cards for game, 3NT to play.",
            "Overcalls show five cards. Double of an opening asks partner to pick a suit.",
            "4NT asks for aces: 5♣ 0 or 4, 5♦ 1, 5♥ 2, 5♠ 3.",
            "Game: 3NT, 4♥, 4♠, 5♣, 5♦. Slam: 6 or 7.",
          ]
            .map((x) => "<li>" + esc(T(x)) + "</li>")
            .join("") +
          "</ul>",
        [[T("Close"), closeAndGo, true]],
      );
    }
    function resultLine(h) {
      if (!h.contract) return T("Everyone passed. No score.");
      const r = h.result;
      return r === 0 ? T("Made exactly") : r > 0 ? T("Made with {0} overtricks", r) : T("Down {0}", -r);
    }
    function handsHTML(h) {
      const order = [2, 1, 3, 0];
      return (
        '<div class="br-deal-hands">' +
        order
          .map((p) => {
            const hand = B.sortHand(h.hands[p]);
            const rows = ["♠", "♥", "♦", "♣"].map((su) => '<span class="' + (RED.includes(su) ? "red" : "") + '">' + su + " " + (hand.filter((c) => c.s === su).map((c) => c.r).join(" ") || "—") + "</span>").join("");
            return '<div class="br-dh ' + ["s", "w", "n", "e"][p] + '"><b>' + (p === 0 ? esc(T("You")) : esc(names[p])) + " <small>" + esc(T("{0} HCP", B.hcp(h.hands[p]))) + "</small></b>" + rows + "</div>";
          })
          .join("") +
        "</div>"
      );
    }
    function dealOver() {
      clearHold();
      const h = s.history[s.history.length - 1];
      seenHistory = s.history.length;
      opts.onDeal?.(h);
      const us = h.score[0],
        them = h.score[1];
      const finalDeal = s.phase === "end";
      const scoreLine = us ? T("+{0} for us", us) : them ? T("+{0} for them", them) : T("No score");
      const body =
        "<h3>" + esc(T("Deal {0} result", h.dealNo + 1)) + '</h3><p class="br-result">' + contractHTML(h.contract) +
        (h.contract ? " " + esc(T("by {0}", h.contract.declarer === 0 ? T("You") : names[h.contract.declarer])) : "") + "<br><b>" + esc(resultLine(h)) +
        '</b><br><span class="' + (us ? "good" : them ? "bad" : "") + '">' + esc(scoreLine) + "</span></p>" +
        (h.contract ? '<details class="br-more"><summary>' + esc(T("See all hands and the bidding")) + "</summary>" + handsHTML(h) + auctionGrid(h.auction, h.dealer, -1, false) + "</details>" : "") +
        '<p class="br-totals">' + esc(T("Match: us {0} · them {1}", s.totals[0], s.totals[1])) + "</p>";
      openSheet(body, [[finalDeal ? T("See final result") : T("Next deal"), finalDeal ? matchOver : closeAndGo, true]]);
    }
    function matchOver() {
      if (ended) return;
      ended = true;
      const won = s.winners.includes(0),
        draw = !s.winners.length;
      const result = {
        game: "bridge",
        won,
        draw,
        totals: s.totals.slice(),
        deals: s.history.length,
        slamsMade: s.history.filter((h) => h.contract && h.contract.level >= 6 && side(h.contract.declarer) === 0 && h.result >= 0).length,
        gamesMade: s.history.filter((h) => h.contract && side(h.contract.declarer) === 0 && h.result >= 0 && h.score[0] >= 300).length,
        doubledSet: s.history.filter((h) => h.contract && h.contract.doubled && side(h.contract.declarer) === 1 && h.result < 0).length,
        declared: s.history.filter((h) => h.contract && h.contract.declarer % 2 === 0).length,
        level,
      };
      openSheet(
        '<h3 class="br-final">' + esc(draw ? T("It's a draw") : won ? T("You win the match!") : T("They win the match")) + "</h3>" +
          '<p class="br-totals big">' + esc(T("Us {0} · Them {1}", s.totals[0], s.totals[1])) + "</p>" +
          '<ol class="br-log">' +
          s.history
            .map(
              (h) =>
                "<li>" + contractHTML(h.contract) + (h.contract ? " " + esc(T("by {0}", h.contract.declarer === 0 ? T("You") : names[h.contract.declarer])) + " · " + esc(resultLine(h)) : "") +
                ' <b class="' + (h.score[0] ? "good" : h.score[1] ? "bad" : "") + '">' + (h.score[0] ? "+" + h.score[0] : h.score[1] ? "−" + h.score[1] : "0") + "</b></li>",
            )
            .join("") +
          "</ol>",
        [
          [T("Play again"), () => start(), true],
          ...(opts.onExit ? [[T("Exit"), () => opts.onExit()]] : []),
        ],
      );
      opts.onEnd?.(result);
    }
    const side = (p) => p % 2;

    start();
    return {
      destroy() {
        destroyed = true;
        epoch++;
        window.removeEventListener("cu-style-change", onStyle);
        clearTimeout(timer);
        root.classList.remove("cu-bridge");
        root.innerHTML = "";
      },
      restart(seed) {
        start(seed);
      },
      view: () => v(),
      state: () => s,
    };
  }

  window.CUBridgeTable = { mount, explainText };
})();

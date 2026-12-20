/* Card Universe 7.2 — Euchre and Pinochle tables for party.html (UI plugins, see party.js "7.2 game modules").
   Both are four-player partnership trick games, so they share one table: a team score strip, a compass trick area
   (you at the bottom, your partner at the top, opponents left and right; the last trick stays on the table with its
   winner until the next card is led), seat badges (dealer, bids, caller, sitting out) and a hand summary with
   Next hand. Your hand is a plain row of cards, so the player's Row / Rows / Fan layout choice applies.
   Euchre: Order up / Pick up / Go alone / Pass on the upcard, then name trump in round two (stick the dealer); the
   dealer taps a card to bury it; tap a glowing card to play it.
   Pinochle: bid with a stepper (Pass, −10, +10, +50, Bid N), name trump with your meld shown for every suit, pick
   four cards and pass them in one go (sent as four moves), everyone's meld is shown during the first trick and
   folds into a summary afterwards.
   Strings use ctx.T(en, ru); English lines with names or cards are written as patterns ("{0} takes the trick")
   so the page translator matches them in the other languages (dev/i18n/out/x17.txt). */
(function (root) {
  "use strict";
  const SU = ["♠", "♥", "♦", "♣"];
  const RED = { "♥": 1, "♦": 1 };
  const fill = (s, args) => String(s).replace(/\{(\d+)\}/g, (m, i) => (args[+i] === undefined ? "" : String(args[+i])));
  const F = (ctx, en, ru, ...args) => fill(ctx.T(en, ru), args);
  const rel = (p, me) => (p - me + 4) % 4; // 0 you, 1 left, 2 partner, 3 right
  const POS = ["bottom", "left", "top", "right"];
  const team = (p) => p % 2;
  const label = (c) => (c ? c.r + c.s : "");
  const signed = (n) => (n > 0 ? "+" + n : n < 0 ? "−" + -n : "0");

  /* ---------- styles (kept here so the shared party.css stays untouched) ---------- */
  const CSS = `
.party-app .ep-scorebar{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.party-app .ep-team{background:linear-gradient(160deg,#10241b,#0a1712);border:1px solid #d7b96a44;border-radius:12px;padding:7px 10px;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:2px 8px;min-width:0}
.party-app .ep-team.us{border-color:#e8cd85aa}
.party-app .ep-team small{font-size:11px;color:#c9d5c6;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.party-app .ep-team strong{font-size:22px;color:#f4dc9c;font-variant-numeric:tabular-nums}
.party-app .ep-team .ep-sub{grid-column:1/-1;font-size:10px}
.party-app .ep-track{grid-column:1/-1;height:4px;border-radius:4px;background:#ffffff14;overflow:hidden}.party-app .ep-track i{display:block;height:100%;background:linear-gradient(90deg,#b8913e,#f2d48b);transition:width .5s}
.party-app .ep-track.neg i{background:linear-gradient(90deg,#8b3a32,#d9735f)}
.party-app .ep-chips{display:flex;flex-wrap:wrap;gap:6px;justify-content:center}
.party-app .ep-chip{font-size:12px;font-weight:800;border-radius:20px;padding:4px 10px;background:#1d2b24;border:1px solid #ffffff22;color:#dfe7dc;white-space:nowrap}
.party-app .ep-chip.gold{background:#f2d48b;color:#1c2a21;border-color:#f2d48b}
.party-app .ep-chip.trump{font-size:13px}
.party-app .ep-suit.red{color:#ff8f86}.party-app .ep-chip.gold .ep-suit.red{color:#b0201a}
.party-app .party-board:has(.ep-scorebar) .seat-grid{grid-template-columns:repeat(4,minmax(0,1fr))}
.party-app .ep-compass{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);grid-template-areas:"left top right" "left bottom right";gap:2px 10px;align-items:center;justify-items:center;padding:4px 0;background:radial-gradient(ellipse at center,#ffffff0d,#0000 70%);border-radius:18px}
.party-app .ep-slot{display:flex;flex-direction:column;align-items:center;gap:2px;min-width:0;max-width:100%;position:relative}
.party-app .ep-slot.top{grid-area:top}.party-app .ep-slot.left{grid-area:left;justify-self:end}.party-app .ep-slot.right{grid-area:right;justify-self:start}.party-app .ep-slot.bottom{grid-area:bottom}
.party-app .ep-slot>small{font-size:10px;color:#c9d5c6;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.party-app .ep-slot.turn>small{color:#f2d48b;font-weight:800}
.party-app .ep-slot .fcard{transition:transform .2s}
.party-app .ep-slot.won .fcard{outline:3px solid #f2d48b;outline-offset:1px;box-shadow:0 0 16px #f2d48b88}
.party-app .ep-slot.old .fcard{filter:saturate(.75) brightness(.86)}
.party-app .ep-slot .ep-tag{position:absolute;top:-6px;left:50%;transform:translateX(-50%);z-index:3;font-size:9px;font-weight:800;padding:1px 6px;border-radius:9px;background:#f2d48b;color:#1c2a21;white-space:nowrap}
.party-app .ep-slot.down .fcard{filter:grayscale(.85) brightness(.55)}
.party-app .ep-hole{width:58px;height:88px;border:2px dashed #ffffff22;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;color:#e9efe6;text-align:center;padding:2px;box-sizing:border-box}
.party-app .ep-hole.turn{border-color:#f2d48b99;animation:cu-gm-glow 1.4s ease-in-out infinite alternate}
.party-app .ep-hole.out{border-style:solid;border-color:#ffffff10;background:#0003;font-weight:600;font-size:10px;color:#c9d5c699}
.party-app .ep-hole.big{font-size:18px;color:#f4dc9c}
.party-app .ep-caption{text-align:center;font-size:12px;color:#d9e2d6;min-height:16px;margin-top:-4px}
.party-app .ep-caption .red{color:#ff8f86}
.party-app .ep-take{font-weight:800;color:#f4dc9c!important}
.party-app .ep-seat{display:inline-block;margin:2px 2px 0 0;font-size:9px!important;padding:1px 6px;border-radius:10px;max-width:100%;overflow-wrap:normal;word-break:normal;line-height:1.3;background:#ffffff18;color:#e4ece1!important;font-weight:800}
.party-app .ep-seat.dealer{background:#f2d48b;color:#1c2a21!important}
.party-app .ep-seat.maker{background:#2f6d4e;color:#fff!important}
.party-app .ep-seat.pass{background:#ffffff10;color:#c9d5c6!important;font-weight:600}
.party-app .ep-seat.out{background:#5a2f2a;color:#ffd9d2!important}
.party-app .ep-summary{display:flex;flex-direction:column;gap:8px;background:#0b1a13d9;border:1px solid #d7b96a66;border-radius:14px;padding:12px}
.party-app .ep-summary-kind{font-size:22px;font-weight:900;color:#f4dc9c;text-align:center;letter-spacing:.5px}
.party-app .ep-summary.bad .ep-summary-kind{color:#ffb9a6}
.party-app .ep-summary.big .ep-summary-kind{text-shadow:0 0 14px #f2d48b99}
.party-app .ep-summary p{text-align:center;margin:0;font-weight:700;line-height:1.35}
.party-app .ep-melds{display:flex;flex-direction:column;gap:6px}
.party-app .ep-meldrow{display:flex;flex-wrap:wrap;gap:4px 6px;align-items:center;padding:5px 6px;border-radius:10px;background:#ffffff08}
.party-app .ep-meldrow.us{background:#d7b96a14}
.party-app .ep-meldrow>b{font-size:12px;color:#ecd59a;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:45%}
.party-app .ep-meldrow>.ep-total{margin-left:auto;font-weight:900;color:#f4dc9c;font-variant-numeric:tabular-nums}
.party-app .ep-meldrow .ep-chip{font-size:11px;padding:2px 8px}
.party-app .ep-meldcards{flex-basis:100%;display:flex;flex-wrap:wrap;gap:6px}
.party-app .ep-meldcards .cu-gm-meld{padding:4px}
.party-app .ep-links{display:flex;flex-wrap:wrap;justify-content:center;gap:4px 14px}.party-app .ep-link{background:none;border:0;color:#f2d48b;text-decoration:underline;font:inherit;font-size:12px;cursor:pointer;padding:4px;align-self:center;min-height:32px}
.party-app .ep-preview{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
.party-app .ep-preview>div{display:flex;flex-direction:column;align-items:center;padding:5px 2px;border-radius:10px;background:#ffffff0a;border:1px solid #ffffff14}
.party-app .ep-preview>div.best{border-color:#f2d48b99;background:#d7b96a1c}
.party-app .ep-preview b{font-size:20px;line-height:1.1}.party-app .ep-preview b.red{color:#ff8f86}
.party-app .ep-preview small{font-size:11px;color:#dfe7dc;font-variant-numeric:tabular-nums;text-align:center;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.party-app .ep-stepper{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;align-items:center}
.party-app .ep-stepper output{min-width:64px;text-align:center;font-size:22px;font-weight:900;color:#f4dc9c;font-variant-numeric:tabular-nums}
.party-app .ep-suits{display:grid;grid-template-columns:repeat(auto-fit,minmax(68px,1fr));gap:6px;width:100%}
.party-app .ep-suits button{min-width:0;white-space:normal;line-height:1.2;margin:0}.party-app .ep-suits button.ep-two{display:flex;flex-direction:column;align-items:center;line-height:1.15;padding-top:6px;padding-bottom:6px}.party-app .ep-suits button.ep-two b{font-size:20px}.party-app .ep-suits button.ep-two small{font-size:11px;color:inherit!important;opacity:.85;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.party-app .ep-suits button .red{color:#ff8f86}
.party-app button.ep-on{background:#f2d48b!important;color:#1c2a21!important;border-color:#f2d48b!important}
.party-app .ep-hint{font-size:12px;color:#d9e2d6;text-align:center;align-self:center}
.party-app .ep-dots{display:inline-flex;gap:4px;vertical-align:middle;margin-left:6px}.party-app .ep-dots i{width:8px;height:8px;border-radius:50%;background:#ffffff26}.party-app .ep-dots i.on{background:#f2d48b}
.party-app #friendHand .fcard.ep-trump{box-shadow:0 0 0 2px #f2d48b77,0 4px 7px #0005}
.party-app #friendHand .fcard.ep-got{box-shadow:0 0 0 2px #7fd3a0,0 4px 12px #0007}
.party-app #friendHand .fcard.ep-pick::after{content:"✓";position:absolute;top:3px;left:50%;transform:translateX(-50%);z-index:4;width:20px;height:20px;border-radius:50%;background:#f2d48b;color:#1c2a21;font-size:13px;font-weight:900;line-height:20px;text-align:center;box-shadow:0 1px 4px #0008}
.party-app .ep-final{display:flex;flex-direction:column;gap:8px;background:linear-gradient(170deg,#12291e,#0a1510);border:1px solid #d7b96a88;border-radius:16px;padding:14px}
.party-app .ep-final-title{font-size:20px;font-weight:900;color:#f4dc9c;text-align:center}
.party-app .ep-history{display:flex;flex-direction:column;gap:2px}.party-app .ep-history small{color:#c9d5c6;font-size:11px}
@media(max-width:600px){.party-app .ep-compass .fcard{width:50px;height:76px}.party-app .ep-hole{width:50px;height:76px}.party-app .ep-team strong{font-size:19px}}
@media(max-width:360px){.party-app .ep-compass .fcard{width:44px;height:66px}.party-app .ep-hole{width:44px;height:66px}}
@media(prefers-reduced-motion:reduce){.party-app .ep-hole.turn{animation:none}}
`;
  function injectCss() {
    const doc = root.document;
    if (!doc || doc.getElementById("ep-ui-style")) return;
    const st = doc.createElement("style");
    st.id = "ep-ui-style";
    st.textContent = CSS;
    (doc.head || doc.documentElement).append(st);
  }
  injectCss();

  /* ---------- shared pieces ---------- */
  function suitSpan(ctx, s, cls = "") {
    const e = ctx.el("span", "ep-suit" + (RED[s] ? " red" : "") + (cls ? " " + cls : ""), s);
    return e;
  }
  function chip(ctx, text, cls = "") {
    return ctx.el("span", "ep-chip" + (cls ? " " + cls : ""), text);
  }
  function trumpChip(ctx, t, extra) {
    const c = ctx.el("span", "ep-chip gold trump");
    c.append(document.createTextNode(ctx.T("Trump ", "Козырь ")), suitSpan(ctx, t));
    if (extra) c.append(document.createTextNode(" · " + extra));
    return c;
  }
  const teamName = (ctx, t) => {
    const a = ctx.name(t),
      b = ctx.name(t + 2);
    return a + " & " + b;
  };
  function scorebar(v, ctx, sub) {
    const strip = ctx.el("div", "ep-scorebar");
    const mine = team(ctx.me);
    for (const t of [mine, 1 - mine]) {
      const b = ctx.el("div", "ep-team" + (t === mine ? " us" : ""));
      const nm = ctx.el("small", "", t === mine ? F(ctx, "You & {0}", "Вы и {0}", ctx.name((ctx.me + 2) % 4)) : "");
      if (t !== mine) {
        // Names stay as typed; only the joining word is translated.
        const who = (p) => {
          const s = ctx.el("span", "", ctx.name(p));
          s.dataset.userText = "";
          return s;
        };
        nm.append(who(t), document.createTextNode(" " + ctx.T("and", "и") + " "), who(t + 2));
      }
      const sc = v.score[t];
      const track = ctx.el("span", "ep-track" + (sc < 0 ? " neg" : ""));
      const bar = ctx.el("i");
      bar.style.width = Math.max(0, Math.min(100, (Math.abs(sc) / v.targetScore) * 100)) + "%";
      track.append(bar);
      b.append(nm, ctx.el("strong", "", String(sc)), track);
      const s = sub ? sub(t) : null;
      if (s) {
        const x = ctx.el("small", "ep-sub", s);
        b.append(x);
      }
      strip.append(b);
    }
    return strip;
  }
  // Compass: plays [{p, card}], who acts next, who won (when showing the last trick), sitting-out seat.
  // o.extra(p) may return {card, tag, down, text} for a seat without a played card (the upcard, a bid).
  function compass(v, ctx, o) {
    const box = ctx.el("div", "ep-compass");
    const by = new Map((o.plays || []).map((x) => [x.p, x.card]));
    for (let p = 0; p < 4; p++) {
      const r = rel(p, ctx.me);
      const x = !by.has(p) && o.extra ? o.extra(p) : null;
      const slot = ctx.el("div", "ep-slot " + POS[r] + (p === o.winner ? " won" : "") + (o.old ? " old" : "") + (p === o.turn ? " turn" : "") + (x && x.down ? " down" : ""));
      const c = by.get(p) || (x && x.card);
      if (c) slot.append(ctx.card(c, { title: label(c) }));
      else if (p === o.out) slot.append(ctx.el("div", "ep-hole out", ctx.T("Sitting out", "Не играет")));
      else slot.append(ctx.el("div", "ep-hole" + (p === o.turn ? " turn" : "") + (x && x.big ? " big" : ""), x && x.text ? x.text : ""));
      if (x && x.tag) slot.append(ctx.el("span", "ep-tag", x.tag));
      const nm = ctx.el("small", "", p === ctx.me ? ctx.T("You", "Вы") : ctx.name(p));
      if (p !== ctx.me) nm.dataset.userText = "";
      slot.append(nm);
      box.append(slot);
    }
    return box;
  }
  function caption(ctx, text) {
    return ctx.el("div", "ep-caption", text || "");
  }
  function seatBadge(ctx, text, cls) {
    return ctx.el("small", "ep-seat " + cls, text);
  }
  // Which trick to show: the current one, or the last finished one (dimmed, winner marked) until a card is led.
  function shownTrick(v) {
    if (v.trick && v.trick.length) return { plays: v.trick, winner: -1, old: false };
    if (v.lastTrick && v.phase === "play") return { plays: v.lastTrick.cards, winner: v.lastTrick.winner, old: true };
    return { plays: [], winner: -1, old: false };
  }
  function nextBtn(ctx) {
    const b = ctx.button(ctx.T("Next hand ▶", "Следующая раздача ▶"), () => ctx.doMove({ type: "next" }), "primary");
    b.disabled = ctx.pending;
    b.dataset.epAction = "next";
    return b;
  }
  function moveBtn(ctx, text, a, cls = "") {
    const b = ctx.button(text, () => {
      ctx.select.clear();
      ctx.doMove(a);
    }, cls);
    b.disabled = ctx.pending;
    b.dataset.epAction = a.type + (a.color ? ":" + a.color : "") + (a.bid ? ":" + a.bid : "");
    return b;
  }
  function historyList(ctx, items) {
    const list = ctx.el("div", "ep-history");
    for (const s of items) list.append(ctx.el("small", "", s));
    return list;
  }
  function finalTitle(v, ctx) {
    const f = v.final;
    if (f.winner < 0) return ctx.T("The match is a draw", "Матч закончился вничью");
    if (f.winner === team(ctx.me)) return ctx.T("Your team wins the match!", "Ваша команда выиграла матч!");
    return F(ctx, "{0} win the match", "{0} выигрывают матч", teamName(ctx, f.winner));
  }
  // Hand cards: a plain list of card faces, so the Row / Rows / Fan choice applies.
  function handCards(v, ctx, sorted, opts) {
    return sorted.map((c) => {
      const o = opts(c) || {};
      return ctx.card(c, {
        onClick: o.onClick || (() => {}),
        disabled: !o.onClick,
        legal: !!o.legal,
        chosen: !!o.chosen,
        cls: o.cls || "",
        title: o.title || label(c),
      });
    });
  }

  /* ==================================== Euchre ==================================== */
  const EL = () => (root.CUEuchre && root.CUEuchre.lib) || (root.PartyEngine && root.PartyEngine.module && root.PartyEngine.module("euchre") && root.PartyEngine.module("euchre").lib) || null;
  const EKIND = {
    made: ["Made it", "Взяли своё"],
    march: ["March!", "Марш!"],
    "alone-march": ["Alone march!", "Марш в одиночку!"],
    euchred: ["Euchred!", "Юкер!"],
  };
  const euchre = {
    meta(v, ctx) {
      return F(ctx, "Hand {0} · Game to {1}", "Раздача {0} · Игра до {1}", Math.max(1, v.handNo), v.targetScore);
    },
    seat(v, i, ctx) {
      const out = [];
      if (v.phase === "end") return out;
      if (i === v.dealer) out.push(seatBadge(ctx, ctx.T("Dealer", "Сдаёт"), "dealer"));
      if (i === v.out) out.push(seatBadge(ctx, ctx.T("Sitting out", "Не играет"), "out"));
      if (v.maker === i && v.trump) {
        const b = seatBadge(ctx, v.alone ? F(ctx, "Alone {0}", "Один {0}", v.trump) : F(ctx, "Called {0}", "Назначил {0}", v.trump), "maker");
        out.push(b);
      } else if (v.phase === "bid1" || v.phase === "bid2") {
        const round = v.phase === "bid1" ? 1 : 2;
        const c = (v.calls || []).filter((x) => x.p === i && x.round === round).pop();
        if (c && c.t === "pass") out.push(seatBadge(ctx, ctx.T("Passed", "Пас"), "pass"));
      }
      if ((v.phase === "play" || v.phase === "hand") && v.tricks[i]) out.push(seatBadge(ctx, F(ctx, "Tricks {0}", "Взяток {0}", v.tricks[i]), "pass"));
      return out;
    },
    status(v, ctx) {
      const T = ctx.T,
        mine = v.actor === ctx.me,
        who = ctx.name(v.actor);
      if (v.phase === "end") return T("Match over", "Матч окончен");
      if (v.phase === "hand") return T("Hand over · Next hand when you are ready", "Раздача окончена · Следующая — когда будете готовы");
      if (v.phase === "bid1") {
        if (mine)
          return ctx.me === v.dealer
            ? F(ctx, "Pick up {0} or pass", "Возьмите {0} или пасуйте", label(v.up))
            : F(ctx, "Order up {0} or pass", "Закажите {0} или пасуйте", label(v.up));
        return F(ctx, "{0} is deciding on {1}", "{0} решает насчёт {1}", who, label(v.up));
      }
      if (v.phase === "discard") return mine ? F(ctx, "You picked up {0} · tap a card to bury it", "Вы взяли {0} · нажмите на карту, чтобы сбросить её", label(v.up)) : F(ctx, "{0} is burying a card", "{0} сбрасывает карту", who);
      if (v.phase === "bid2") {
        if (mine)
          return ctx.me === v.dealer
            ? T("Stick the dealer: you must name trump", "Дилер обязан назвать козырь")
            : F(ctx, "Name trump (not {0}) or pass", "Назовите козырь (не {0}) или пасуйте", v.turnedDown);
        return F(ctx, "{0} is naming trump", "{0} выбирает козырь", who);
      }
      if (v.phase === "play") {
        if (mine) return v.trick.length ? T("Your turn · follow suit if you can", "Ваш ход · ходите в масть, если можете") : T("Your lead", "Ваш заход");
        return F(ctx, "Waiting for {0}", "Ожидаем: {0}", who);
      }
      return null;
    },
    board(v, ctx) {
      const T = ctx.T,
        out = [];
      const phase = v.phase;
      out.push(
        scorebar(v, ctx, (t) => (phase === "play" || phase === "hand" ? F(ctx, "Tricks this hand: {0}", "Взяток в раздаче: {0}", v.teamTricks[t]) : null)),
      );
      if (phase === "hand" || (phase === "end" && v.result)) {
        out.push(euchre.summary(v, ctx));
        return out;
      }
      if (phase === "end") return out;
      // chips: trump, caller, going alone
      if (v.trump) {
        const chips = ctx.el("div", "ep-chips");
        chips.append(trumpChip(ctx, v.trump), chip(ctx, F(ctx, "Called by {0}", "Назначил: {0}", v.maker === ctx.me ? T("you", "вы") : ctx.name(v.maker))));
        if (v.alone) chips.append(chip(ctx, T("Going alone", "Играет один")));
        out.push(chips);
      }
      // the upcard lies in front of the dealer; a seat's latest call shows in its empty place
      const sh = shownTrick(v);
      const bidding = phase === "bid1" || phase === "bid2" || phase === "discard";
      const extra = (p) => {
        if (!bidding) return null;
        if (p === v.dealer && v.up && phase !== "discard") return { card: v.up, tag: phase === "bid1" ? T("Upcard", "Открытая") : T("Turned down", "Отказ"), down: phase === "bid2" };
        const round = phase === "bid1" ? 1 : 2;
        const c = (v.calls || []).filter((x) => x.p === p && x.round === round).pop();
        if (c && c.t === "pass") return { text: T("Passed", "Пас") };
        return null;
      };
      out.push(compass(v, ctx, { plays: sh.plays, winner: sh.winner, old: sh.old, turn: v.actor, out: v.out, extra }));
      let cap = "";
      if (phase === "bid1" && v.up) cap = F(ctx, "Upcard {0} · {1} deals", "Открытая карта {0} · сдаёт {1}", label(v.up), v.dealer === ctx.me ? T("you", "вы") : ctx.name(v.dealer));
      else if (phase === "bid2") cap = F(ctx, "Everyone passed on {0} · name another suit", "Все отказались от {0} · назовите другую масть", label(v.up));
      else if (phase === "discard") cap = v.dealer === ctx.me ? F(ctx, "You pick up {0}", "Вы берёте {0}", label(v.up)) : F(ctx, "{0} picks up {1}", "{0} берёт {1}", ctx.name(v.dealer), label(v.up));
      else if (phase === "play" && sh.old && sh.winner >= 0) cap = sh.winner === ctx.me ? T("You take the trick", "Взятка ваша") : F(ctx, "{0} takes the trick", "{0} берёт взятку", ctx.name(sh.winner));
      out.push(caption(ctx, cap));
      if (phase === "discard" && v.actor === ctx.me) out.push(ctx.el("small", "ep-hint", T("You hold six cards: bury one face down.", "У вас шесть карт: сбросьте одну рубашкой вверх.")));
      return out;
    },
    summary(v, ctx) {
      const T = ctx.T,
        r = v.result || {};
      const box = ctx.el("div", "ep-summary" + (r.kind === "euchred" ? " bad" : r.kind === "made" ? "" : " big"));
      box.append(ctx.el("div", "ep-summary-kind", T(...(EKIND[r.kind] || EKIND.made))));
      const meMaker = r.maker === ctx.me,
        caller = ctx.name(r.maker);
      box.append(
        ctx.el(
          "p",
          "",
          (r.alone
            ? meMaker
              ? F(ctx, "You went alone with {0} trump", "Вы играли в одиночку с козырем {0}", r.trump)
              : F(ctx, "{0} went alone with {1} trump", "{0} играл(а) один с козырем {1}", caller, r.trump)
            : meMaker
              ? F(ctx, "You called {0} trump", "Вы назначили козырь {0}", r.trump)
              : F(ctx, "{0} called {1} trump", "{0} назначил(а) козырь {1}", caller, r.trump)) +
            " · " +
            F(ctx, "Makers took {0} tricks", "Назначившие взяли {0}", r.makerTricks),
        ),
      );
      const winT = r.points[0] ? 0 : 1;
      const pts = r.points[winT];
      box.append(
        ctx.el(
          "p",
          "",
          winT === team(ctx.me)
            ? F(ctx, "Your team scores {0}", "Ваша команда получает {0}", pts)
            : F(ctx, "{0} score {1}", "{0} получают {1}", teamName(ctx, winT), pts),
        ),
      );
      if (r.kind === "euchred") box.append(ctx.el("small", "ep-hint", T("The makers took fewer than three tricks, so the defenders score 2.", "Назначившие взяли меньше трёх взяток, защитники получают 2.")));
      else if (r.kind === "made") box.append(ctx.el("small", "ep-hint", T("Three or four tricks score 1. All five tricks (a march) score 2, or 4 alone.", "Три-четыре взятки дают 1. Все пять (марш) — 2, в одиночку — 4.")));
      return box;
    },
    hand(v, ctx) {
      const L = EL();
      const t = v.trump;
      const sorted = v.hand.slice().sort(L ? L.byHand(t) : (a, b) => SU.indexOf(a.s) - SU.indexOf(b.s) || b.v - a.v);
      const mine = v.actor === ctx.me;
      const acts = new Map();
      for (const a of v.legal) if (a.id !== undefined) acts.set(a.id, a);
      return handCards(v, ctx, sorted, (c) => {
        const a = mine ? acts.get(c.id) : null;
        const isT = t && L && L.isTrump(c, t);
        return {
          onClick: a ? (e) => (ctx.react(e), ctx.doMove(a)) : null,
          legal: !!a,
          cls: isT ? "ep-trump" : "",
          title: label(c) + (isT ? " · " + ctx.T("trump", "козырь") : ""),
        };
      });
    },
    actions(v, ctx) {
      const T = ctx.T,
        out = [];
      if (v.phase === "hand" && ctx.can("next")) return [nextBtn(ctx)];
      if (v.actor !== ctx.me) return out;
      if (v.phase === "bid1") {
        const dealer = ctx.me === v.dealer;
        out.push(
          moveBtn(ctx, dealer ? F(ctx, "Pick up {0}", "Взять {0}", label(v.up)) : F(ctx, "Order up {0}", "Заказать {0}", label(v.up)), { type: "order" }, "primary"),
          moveBtn(ctx, T("Go alone", "Играть одному"), { type: "alone" }),
          moveBtn(ctx, T("Pass", "Пас"), { type: "pass" }),
        );
      } else if (v.phase === "bid2") {
        const alone = !!ctx.data.alone;
        const row = ctx.el("div", "ep-suits");
        for (const s of SU) {
          if (s === v.turnedDown) continue;
          const a = alone ? { type: "callAlone", color: s } : { type: "call", color: s };
          const b = moveBtn(ctx, alone ? F(ctx, "Alone {0}", "Один {0}", s) : F(ctx, "Name {0} trump", "Козырь {0}", s), a, "primary");
          b.onclick = () => {
            ctx.data.alone = false;
            ctx.doMove(a);
          };
          row.append(b);
        }
        out.push(row);
        const tog = ctx.button(T("Go alone", "Играть одному"), () => {
          ctx.data.alone = !ctx.data.alone;
          ctx.rerender();
        }, alone ? "ep-on" : "");
        tog.setAttribute("aria-pressed", String(alone));
        tog.disabled = ctx.pending;
        out.push(tog);
        if (ctx.can("pass")) out.push(moveBtn(ctx, T("Pass", "Пас"), { type: "pass" }));
      } else if (v.phase === "discard") {
        out.push(ctx.el("small", "ep-hint", T("Tap a card in your hand to bury it.", "Нажмите на карту в руке, чтобы сбросить её.")));
      } else if (v.phase === "play") {
        out.push(ctx.el("small", "ep-hint", T("Tap a glowing card to play it.", "Нажмите на подсвеченную карту, чтобы сыграть её.")));
      }
      return out;
    },
    result(v, ctx) {
      const T = ctx.T,
        f = v.final;
      if (!f) return null;
      const box = ctx.el("div", "ep-final");
      box.append(ctx.el("div", "ep-final-title", finalTitle(v, ctx)));
      const mine = team(ctx.me),
        teams = [mine, 1 - mine];
      if (f.shutout) box.append(ctx.el("small", "ep-hint", T("Shutout! The other team never scored.", "Всухую! Соперники не набрали ни очка.")));
      const st = v.stats || { march: [0, 0], euchre: [0, 0], alone: [0, 0, 0, 0] };
      box.append(
        ctx.scores({
          head: ["", T("Your team", "Ваша команда"), T("Opponents", "Соперники")],
          rows: [
            [T("Marches", "Марши"), ...teams.map((t) => String(st.march[t] || 0))],
            [T("Alone marches", "Марши в одиночку"), ...teams.map((t) => String((st.alone[t] || 0) + (st.alone[t + 2] || 0)))],
            [T("Euchres", "Юкеры"), ...teams.map((t) => String(st.euchre[t] || 0))],
          ],
          foot: [T("Score", "Счёт"), ...teams.map((t) => String(f.score[t]))],
          cls: "ep-final-table",
        }),
      );
      box.append(ctx.el("small", "ep-hint", F(ctx, "Hands played: {0}", "Сыграно раздач: {0}", f.hands)));
      const h = (v.history || []).slice(-8);
      if (h.length)
        box.append(
          historyList(
            ctx,
            h.map((x) =>
              F(ctx, "Hand {0}", "Раздача {0}", x.hand) +
              " · " +
              (x.maker === ctx.me ? T("You", "Вы") : ctx.name(x.maker)) +
              " " +
              x.trump +
              " · " +
              T(...(EKIND[x.kind] || EKIND.made)) +
              " · " +
              (x.points[team(ctx.me)] > 0
                ? F(ctx, "Your team {0}", "Ваша команда {0}", "+" + x.points[team(ctx.me)])
                : F(ctx, "Opponents {0}", "Соперники {0}", "+" + x.points[1 - team(ctx.me)])),
            ),
          ),
        );
      return box;
    },
  };

  /* ==================================== Pinochle ==================================== */
  const PL = () => (root.CUPinochle && root.CUPinochle.lib) || (root.PartyEngine && root.PartyEngine.module && root.PartyEngine.module("pinochle") && root.PartyEngine.module("pinochle").lib) || null;
  const R52 = { 7: "9", 8: "10", 9: "J", 10: "Q", 11: "K", 12: "A" };
  const cardOf = (id) => {
    const k = id % 52,
      s = SU[Math.floor(k / 13)],
      v = k % 13;
    return { s, r: R52[v], v, id };
  };
  const MELD_NAME = {
    Run: ["Run", "Последовательность"],
    "Double run": ["Double run", "Двойная последовательность"],
    "Royal marriage": ["Royal marriage", "Королевский брак"],
    Dix: ["Dix", "Дикс"],
    Marriage: ["Marriage", "Брак"],
    "Aces around": ["Aces around", "Тузы по кругу"],
    "Kings around": ["Kings around", "Короли по кругу"],
    "Queens around": ["Queens around", "Дамы по кругу"],
    "Jacks around": ["Jacks around", "Валеты по кругу"],
    "Double aces around": ["Double aces around", "Двойные тузы по кругу"],
    "Double kings around": ["Double kings around", "Двойные короли по кругу"],
    "Double queens around": ["Double queens around", "Двойные дамы по кругу"],
    "Double jacks around": ["Double jacks around", "Двойные валеты по кругу"],
    Pinochle: ["Pinochle", "Пинокль"],
    "Double pinochle": ["Double pinochle", "Двойной пинокль"],
  };
  const meldName = (ctx, n) => ctx.T(...(MELD_NAME[n] || [n, n]));
  const SUITED = { Marriage: 1, "Royal marriage": 1, Dix: 1, Run: 1, "Double run": 1 };
  function meldRows(v, ctx, showCards) {
    const box = ctx.el("div", "ep-melds");
    const order = [0, 1, 2, 3].map((k) => (ctx.me + k) % 4);
    for (const p of order) {
      const m = v.melds && v.melds[p];
      if (!m) continue;
      const row = ctx.el("div", "ep-meldrow" + (team(p) === team(ctx.me) ? " us" : ""));
      const nm = ctx.el("b", "", p === ctx.me ? ctx.T("You", "Вы") : ctx.name(p));
      if (p !== ctx.me) nm.dataset.userText = "";
      row.append(nm);
      if (!m.items.length) row.append(ctx.el("small", "quiet", ctx.T("No meld", "Нет комбинаций")));
      for (const it of m.items) {
        const s = SUITED[it.name] && it.cards.length ? cardOf(it.cards[0]).s : "";
        // name and value in separate text nodes so the page translator matches the name alone
        const ch = chip(ctx, meldName(ctx, it.name));
        ch.append(document.createTextNode((s ? " " + s : "") + " " + it.value));
        row.append(ch);
      }
      row.append(ctx.el("span", "ep-total", String(m.total)));
      if (showCards && m.items.length) {
        const cards = ctx.el("div", "ep-meldcards");
        cards.append(
          ctx.melds(
            m.items.map((it) => ({ cards: it.cards.map(cardOf), card: () => ({ small: true }) })),
            {},
          ),
        );
        row.append(cards);
      }
      box.append(row);
    }
    return box;
  }
  const bidText = (ctx, b) => (b === "pass" ? ctx.T("Passed", "Пас") : F(ctx, "Bid: {0}", "Ставка: {0}", b));
  const pinochle = {
    meta(v, ctx) {
      return F(ctx, "Hand {0} · Game to {1}", "Раздача {0} · Игра до {1}", Math.max(1, v.handNo), v.targetScore);
    },
    seat(v, i, ctx) {
      const out = [];
      if (v.phase === "end") return out;
      if (i === v.dealer) out.push(seatBadge(ctx, ctx.T("Dealer", "Сдаёт"), "dealer"));
      if (v.phase === "bid") {
        const b = v.bids[i];
        if (b !== null && b !== undefined) out.push(seatBadge(ctx, bidText(ctx, b), b === "pass" ? "pass" : "maker"));
      } else if (i === v.bidder && v.bid) out.push(seatBadge(ctx, bidText(ctx, v.bid), "maker"));
      if (v.melds && v.melds[i] && (v.phase === "play" || v.phase === "hand"))
        out.push(seatBadge(ctx, F(ctx, "Meld: {0}", "Комб.: {0}", v.melds[i].total), "pass"));
      return out;
    },
    status(v, ctx) {
      const T = ctx.T,
        mine = v.actor === ctx.me,
        who = ctx.name(v.actor);
      if (v.phase === "end") return T("Match over", "Матч окончен");
      if (v.phase === "hand") return T("Hand over · Next hand when you are ready", "Раздача окончена · Следующая — когда будете готовы");
      if (v.phase === "bid") {
        if (!mine) return F(ctx, "{0} is bidding", "{0} торгуется", who);
        if (!ctx.can("pass")) return F(ctx, "Everyone passed: you must bid {0}", "Все спасовали: вы обязаны заявить {0}", v.minBid);
        return v.bid ? F(ctx, "Raise the bid above {0} or pass", "Повысьте ставку выше {0} или пасуйте", v.bid) : F(ctx, "Open the bidding at {0} or more, or pass", "Откройте торг от {0} или пасуйте", v.minBid);
      }
      if (v.phase === "trump") return mine ? T("You won the bid · name trump", "Вы выиграли торг · назовите козырь") : F(ctx, "{0} is naming trump", "{0} выбирает козырь", who);
      if (v.phase === "pass" && v.giving) {
        if (mine) return F(ctx, "Choose {0} cards to pass to {1}", "Выберите {0} карты для передачи: {1}", v.giving.need - v.giving.count, ctx.name(v.giving.to));
        return v.giving.to === ctx.me ? F(ctx, "{0} is passing cards to you", "{0} передаёт вам карты", who) : F(ctx, "{0} is passing cards to {1}", "{0} передаёт карты: {1}", who, ctx.name(v.giving.to));
      }
      if (v.phase === "play") {
        if (mine) return v.trick.length ? T("Your turn · follow suit and beat the card if you can", "Ваш ход · в масть и старше, если можете") : T("Your lead", "Ваш заход");
        return F(ctx, "Waiting for {0}", "Ожидаем: {0}", who);
      }
      return null;
    },
    board(v, ctx) {
      const T = ctx.T,
        out = [],
        phase = v.phase;
      out.push(
        scorebar(v, ctx, (t) =>
          phase === "play" || phase === "hand" ? F(ctx, "Counters {0} · Tricks {1}", "Очки взяток {0} · Взяток {1}", v.counters[t], v.won[t]) : null,
        ),
      );
      if (phase === "hand" || (phase === "end" && v.result)) {
        out.push(pinochle.summary(v, ctx));
        return out;
      }
      if (phase === "end") return out;
      if (v.trump) {
        const chips = ctx.el("div", "ep-chips");
        if (v.trump) chips.append(trumpChip(ctx, v.trump));
        if (v.bid && v.bidder >= 0 && phase !== "bid")
          chips.append(chip(ctx, F(ctx, "Bid: {0} · {1}", "Ставка: {0} · {1}", v.bid, v.bidder === ctx.me ? T("you", "вы") : ctx.name(v.bidder))));
        out.push(chips);
      }
      if ((phase === "bid" || phase === "trump") && v.meldPreview) {
        const best = Math.max(...v.meldPreview);
        const pv = ctx.el("div", "ep-preview");
        SU.forEach((s, i) => {
          const d = ctx.el("div", v.meldPreview[i] === best && best > 0 ? "best" : "");
          d.append(ctx.el("b", RED[s] ? "red" : "", s), ctx.el("small", "", F(ctx, "Meld: {0}", "Комб.: {0}", v.meldPreview[i])));
          pv.append(d);
        });
        out.push(ctx.panel(T("Your meld for each trump suit", "Ваши комбинации при каждом козыре"), pv));
      }
      if (phase === "pass" && v.giving) {
        const g = v.giving;
        const line = ctx.el("div", "ep-chips");
        const txt = chip(ctx, F(ctx, "{0} → {1}", "{0} → {1}", g.from === ctx.me ? T("You", "Вы") : ctx.name(g.from), g.to === ctx.me ? T("You", "Вы") : ctx.name(g.to)));
        const dots = ctx.el("span", "ep-dots");
        for (let i = 0; i < g.need; i++) dots.append(ctx.el("i", i < g.count ? "on" : ""));
        txt.append(dots);
        line.append(txt);
        out.push(line);
      }
      if (phase === "play") {
        const sh = shownTrick(v);
        out.push(compass(v, ctx, { plays: sh.plays, winner: sh.winner, old: sh.old, turn: v.actor, out: -1 }));
        out.push(caption(ctx, sh.old && sh.winner >= 0 ? (sh.winner === ctx.me ? T("You take the trick", "Взятка ваша") : F(ctx, "{0} takes the trick", "{0} берёт взятку", ctx.name(sh.winner))) : ""));
        // everyone's meld: open during the first trick, then folded to one line
        const first = !v.lastTrick;
        const show = ctx.data.meldOpen !== undefined ? ctx.data.meldOpen : first;
        const us = team(ctx.me);
        const sum = [0, 1].map((t) => (v.melds ? v.melds[t].total + v.melds[t + 2].total : 0));
        const panel = ctx.panel(
          F(ctx, "Meld · your team {0} · opponents {1}", "Комбинации · ваша команда {0} · соперники {1}", sum[us], sum[1 - us]),
          show ? meldRows(v, ctx, !!ctx.data.meldCards) : null,
        );
        const links = ctx.el("div", "ep-links");
        const tog = ctx.el("button", "ep-link", show ? T("Hide meld", "Скрыть комбинации") : T("Show meld", "Показать комбинации"));
        tog.type = "button";
        tog.onclick = () => {
          ctx.data.meldOpen = !show;
          ctx.rerender();
        };
        links.append(tog);
        if (show) {
          const tc = ctx.el("button", "ep-link", ctx.data.meldCards ? T("Hide meld cards", "Скрыть карты комбинаций") : T("Show meld cards", "Показать карты комбинаций"));
          tc.type = "button";
          tc.onclick = () => {
            ctx.data.meldCards = !ctx.data.meldCards;
            ctx.rerender();
          };
          links.append(tc);
        }
        panel.append(links);
        out.push(panel);
      } else if (phase === "bid" || phase === "trump" || phase === "pass") {
        // the auction around the table: each seat's bid in its place
        const extra = (p) => {
          const b = v.bids[p];
          if (b === null || b === undefined) return null;
          return { text: b === "pass" ? T("Passed", "Пас") : String(b), big: b !== "pass" };
        };
        out.push(compass(v, ctx, { plays: [], turn: phase === "bid" ? v.actor : -1, out: -1, extra }));
        out.push(caption(ctx, v.bid ? F(ctx, "High bid {0} · {1}", "Высшая ставка {0} · {1}", v.bid, v.bidder === ctx.me ? T("you", "вы") : ctx.name(v.bidder)) : T("No bid yet · the minimum is 250", "Ставок пока нет · минимум 250")));
      }
      return out;
    },
    summary(v, ctx) {
      const T = ctx.T,
        r = v.result || {};
      const box = ctx.el("div", "ep-summary" + (r.made ? "" : " bad"));
      const bt = team(r.bidder);

      box.append(ctx.el("div", "ep-summary-kind", r.made ? T("Bid made", "Ставка сыграна") : T("Set!", "Недобор!")));
      box.append(ctx.el("p", "", r.bidder === ctx.me ? F(ctx, "You bid {0} with {1} trump", "Ваша ставка {0}, козырь {1}", r.bid, r.trump) : F(ctx, "{0} bid {1} with {2} trump", "{0}: ставка {1}, козырь {2}", ctx.name(r.bidder), r.bid, r.trump)));
      const mine = team(ctx.me),
        teams = [mine, 1 - mine];
      box.append(
        ctx.scores({
          head: ["", T("Your team", "Ваша команда"), T("Opponents", "Соперники")],
          rows: [
            [T("Meld", "Комбинации"), ...teams.map((t) => String(r.meld[t]))],
            [T("Meld kept", "Засчитано комбинаций"), ...teams.map((t) => String(r.kept[t]))],
            [T("Counters", "Очки взяток"), ...teams.map((t) => String(r.counters[t]))],
            [T("Tricks", "Взятки"), ...teams.map((t) => String(r.tricks[t]))],
          ],
          foot: [T("This hand", "За раздачу"), ...teams.map((t) => (r.points[t] > 0 ? "+" : "") + r.points[t])],
          cls: "ep-hand-table",
        }),
      );
      if (!r.made) box.append(ctx.el("small", "ep-hint", F(ctx, "Meld and counters came to {0}, short of the bid, so the bidding side loses {1}.", "Комбинации и очки дали {0} — меньше ставки, поэтому торговавшиеся теряют {1}.", r.kept[bt] + r.counters[bt], r.bid)));
      if (r.kept.some((k, t) => k !== r.meld[t])) box.append(ctx.el("small", "ep-hint", T("A side that takes no trick loses its meld.", "Сторона без взяток теряет свои комбинации.")));
      return box;
    },
    hand(v, ctx) {
      const L = PL();
      const sorted = v.hand.slice().sort(L ? L.byHand(v.trump) : (a, b) => SU.indexOf(a.s) - SU.indexOf(b.s) || b.v - a.v);
      const mine = v.actor === ctx.me;
      const got = new Set(v.phase === "pass" || (v.phase === "play" && v.played.length < 4) ? v.got || [] : []);
      if (v.phase === "pass" && mine) {
        const need = v.giving ? v.giving.need - v.giving.count : 0;
        for (const id of [...ctx.select]) if (!v.hand.some((c) => c.id === id)) ctx.select.delete(id);
        const busy = ctx.data.giveQ && ctx.data.giveQ.length;
        return handCards(v, ctx, sorted, (c) => ({
          onClick: busy ? null : () => ctx.toggle(c.id, need),
          legal: !busy && !ctx.select.has(c.id),
          chosen: ctx.select.has(c.id),
          cls: (ctx.select.has(c.id) ? "ep-pick " : "") + (got.has(c.id) ? "ep-got" : ""),
          title: label(c) + (got.has(c.id) ? " · " + ctx.T("passed to you", "передана вам") : ""),
        }));
      }
      if (v.phase !== "pass" && ctx.select.size) ctx.select.clear();
      const acts = new Map();
      for (const a of v.legal) if (a.id !== undefined && a.type === "play") acts.set(a.id, a);
      return handCards(v, ctx, sorted, (c) => {
        const a = mine ? acts.get(c.id) : null;
        const isT = v.trump && c.s === v.trump;
        return {
          onClick: a ? (e) => (ctx.react(e), ctx.doMove(a)) : null,
          legal: !!a,
          cls: (isT ? "ep-trump " : "") + (got.has(c.id) ? "ep-got" : ""),
          title: label(c) + (got.has(c.id) ? " · " + ctx.T("passed to you", "передана вам") : ""),
        };
      });
    },
    actions(v, ctx) {
      const T = ctx.T,
        out = [];
      if (v.phase === "hand" && ctx.can("next")) return [nextBtn(ctx)];
      // passing: send the chosen cards one move at a time
      const q = ctx.data.giveQ;
      if (q && q.length) {
        if (v.phase !== "pass" || v.actor !== ctx.me) ctx.data.giveQ = null;
        else if (!ctx.pending && ctx.data.giveRev !== v.rev) {
          const id = q[0];
          const a = v.legal.find((x) => x.type === "give" && x.id === id);
          if (!a) ctx.data.giveQ = null;
          else {
            ctx.data.giveRev = v.rev;
            q.shift();
            setTimeout(() => ctx.doMove(a), 0);
          }
        }
        if (ctx.data.giveQ && ctx.data.giveQ.length) {
          out.push(ctx.el("small", "ep-hint", T("Passing cards…", "Передаём карты…")));
          return out;
        }
      }
      if (v.actor !== ctx.me) return out;
      if (v.phase === "bid") {
        const bids = v.legal.filter((a) => a.type === "bid").map((a) => a.bid);
        if (!bids.length) return out;
        const lo = Math.min(...bids),
          hi = Math.max(...bids);
        let val = ctx.data.bidVal;
        if (!(val >= lo && val <= hi) || ctx.data.bidRev !== v.rev) val = lo;
        ctx.data.bidVal = val;
        ctx.data.bidRev = v.rev;
        const step = (d) => {
          ctx.data.bidVal = Math.max(lo, Math.min(hi, val + d));
          ctx.rerender();
        };
        const row = ctx.el("div", "ep-stepper");
        const mk = (txt, d, dis) => {
          const b = ctx.button(txt, () => step(d), "mini-control");
          b.disabled = ctx.pending || dis;
          return b;
        };
        const o = ctx.el("output", "", String(val));
        row.append(mk("−10", -10, val <= lo), o, mk("+10", 10, val >= hi), mk("+50", 50, val >= hi));
        out.push(row);
        out.push(moveBtn(ctx, F(ctx, "Bid {0}", "Ставка {0}", val), { type: "bid", bid: val }, "primary"));
        if (ctx.can("pass")) out.push(moveBtn(ctx, T("Pass", "Пас"), { type: "pass" }));
      } else if (v.phase === "trump") {
        const row = ctx.el("div", "ep-suits");
        const pv = v.meldPreview || [0, 0, 0, 0];
        SU.forEach((s, i) => {
          const a = { type: "trump", color: s };
          const b = moveBtn(ctx, "", a, "ep-two" + (pv[i] === Math.max(...pv) ? " primary" : ""));
          b.textContent = "";
          const big = ctx.el("b", RED[s] ? "red" : "", s);
          b.append(big, ctx.el("small", "", F(ctx, "Meld: {0}", "Комб.: {0}", pv[i])));
          row.append(b);
        });
        out.push(row);
      } else if (v.phase === "pass" && v.giving) {
        const need = v.giving.need - v.giving.count;
        const sel = [...ctx.select].filter((id) => v.hand.some((c) => c.id === id));
        const b = ctx.button(F(ctx, "Pass {0} cards to {1}", "Передать {0} карты: {1}", need, ctx.name(v.giving.to)), () => {
          ctx.data.giveQ = sel.slice(0, need);
          ctx.data.giveRev = null;
          ctx.select.clear();
          ctx.rerender();
        }, "primary");
        b.disabled = ctx.pending || sel.length !== need;
        b.dataset.epAction = "give";
        out.push(b);
        out.push(ctx.el("small", "ep-hint", F(ctx, "Selected {0} of {1}", "Выбрано {0} из {1}", sel.length, need)));
      } else if (v.phase === "play") {
        out.push(ctx.el("small", "ep-hint", T("Tap a glowing card to play it.", "Нажмите на подсвеченную карту, чтобы сыграть её.")));
      }
      return out;
    },
    result(v, ctx) {
      const T = ctx.T,
        f = v.final;
      if (!f) return null;
      const box = ctx.el("div", "ep-final");
      box.append(ctx.el("div", "ep-final-title", finalTitle(v, ctx)));
      const mine = team(ctx.me),
        teams = [mine, 1 - mine];
      const st = v.stats || { made: [0, 0, 0, 0], set: [0, 0], bestMeld: [0, 0, 0, 0] };
      box.append(
        ctx.scores({
          head: ["", T("Your team", "Ваша команда"), T("Opponents", "Соперники")],
          rows: [
            [T("Bids made", "Сыгранные ставки"), ...teams.map((t) => String((st.made[t] || 0) + (st.made[t + 2] || 0)))],
            [T("Bids defeated", "Сорванные ставки"), ...teams.map((t) => String(st.set[t] || 0))],
            [T("Best meld", "Лучшие комбинации"), ...teams.map((t) => String(Math.max(st.bestMeld[t] || 0, st.bestMeld[t + 2] || 0)))],
          ],
          foot: [T("Score", "Счёт"), ...teams.map((t) => String(f.score[t]))],
          cls: "ep-final-table",
        }),
      );
      box.append(ctx.el("small", "ep-hint", F(ctx, "Hands played: {0}", "Сыграно раздач: {0}", f.hands)));
      const h = (v.history || []).slice(-8);
      if (h.length)
        box.append(
          historyList(
            ctx,
            h.map(
              (x) =>
                F(ctx, "Hand {0}", "Раздача {0}", x.hand) +
                " · " +
                (x.bidder === ctx.me ? T("You", "Вы") : ctx.name(x.bidder)) +
                " " +
                x.bid +
                " " +
                x.trump +
                " · " +
                (x.made ? T("Bid made", "Ставка сыграна") : T("Set!", "Недобор!")) +
                " · " +
                F(ctx, "Your team {0}", "Ваша команда {0}", signed(x.points[team(ctx.me)])) +
                " · " +
                F(ctx, "Opponents {0}", "Соперники {0}", signed(x.points[1 - team(ctx.me)])),
            ),
          ),
        );
      return box;
    },
  };

  const P = (root.CUPartyGames = root.CUPartyGames || { ui: {} });
  P.ui = P.ui || {};
  P.ui.euchre = euchre;
  P.ui.pinochle = pinochle;
})(typeof window === "undefined" ? globalThis : window);

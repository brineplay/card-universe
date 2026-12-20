/* Card Universe 7.2 — Contract Bridge table for party.html (UI plugin, see party.js "7.2 game modules").
   Phone-first. The felt is drawn around you: partner across the table, opponents left and right. During the
   auction the middle shows the bidding (tap a call to see what it means in the bots' system) and a bidding box
   (level, then suit); during play it shows the contract, the trick count and the trick, and dummy's hand lies face
   up under the felt. When you declare for a bot partner, you tap partner's cards there. Each deal ends on a summary
   with all four hands; the match ends on a table of the four deals. Styles are added once, under .bridge-*. */
(function (root) {
  "use strict";
  const lib = () => (root.CUBridge && root.CUBridge.lib) || null;
  const SYM = { C: "♣", D: "♦", H: "♥", S: "♠", N: "NT" };
  const RED = (st) => st === "H" || st === "D" || st === "♥" || st === "♦";
  const SEAT_EN = ["South", "West", "North", "East"],
    SEAT_RU = ["Юг", "Запад", "Север", "Восток"];
  const rel = (p, me) => (p - me + 4) % 4; // 0 you, 1 left, 2 across, 3 right
  const POS = ["s", "w", "n", "e"];

  function css() {
    const doc = root.document;
    if (!doc || doc.getElementById("cu-bridge-css")) return;
    const st = doc.createElement("style");
    st.id = "cu-bridge-css";
    st.textContent = `
.bridge-strip{display:flex;gap:8px;align-items:center;justify-content:center;margin:2px 0 8px;flex-wrap:wrap}
.bridge-score{display:flex;align-items:baseline;gap:6px;padding:3px 12px;border-radius:999px;background:#0003;border:1px solid #ffffff1c;min-width:0}
.bridge-score small{font-size:12px;color:#b9c9c0;white-space:nowrap}
.bridge-score strong{font-size:17px;font-variant-numeric:tabular-nums}
.bridge-score.us strong{color:#e9cc89}
.bridge-score.vul small{color:#ff9d9d}
.bridge-felt{display:flex;flex-direction:column;align-items:center;gap:8px}
#seats:has(.bridge-seatline){grid-template-columns:repeat(4,minmax(0,1fr));gap:5px}
#seats:has(.bridge-seatline) .seat{padding:6px 3px}
#seats:has(.bridge-seatline) .seat small{margin-top:2px}
#seats .bridge-seatline{color:#e9e2cc}
#seats .bridge-tags{display:flex;flex-wrap:wrap;justify-content:center;gap:3px;margin-top:3px}
#seats .bridge-tags .bridge-tag{display:inline-block;margin:0}
@media (max-width:520px){#seats:has(.bridge-seatline) .seat b{font-size:11.5px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#seats:has(.bridge-seatline) .lobby-avatar{display:none}#seats:has(.bridge-seatline) .cu-gm-persona{font-size:9.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.bridge-trick{width:136px;height:138px}.bridge-trick .bridge-slot .card,.bridge-trick .bridge-wait{width:40px!important;height:56px!important}.bridge-slot.n,.bridge-slot.s{left:48px}.bridge-slot.w,.bridge-slot.e{top:41px}}
.bridge-tag{font-size:10px;padding:1px 6px;border-radius:999px;background:#0005;border:1px solid #ffffff2a;color:#dfe9e3}
.bridge-tag.gold{background:#e9cc89;color:#21190a;border-color:transparent}
.bridge-tag.vul{color:#ffb1b1;border-color:#ff9d9d66}
.bridge-center{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;min-width:0;width:100%}
.bridge-center.play{flex-direction:row;flex-wrap:wrap;gap:10px}
.bridge-auction{width:100%;max-width:300px;background:#0b1a15cc;border:1px solid #ffffff1c;border-radius:12px;padding:6px;font-size:13px}
.bridge-auction .bridge-ahead,.bridge-auction .bridge-agrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:3px;text-align:center}
.bridge-ahead span{font-size:10.5px;color:#b9c9c0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding-bottom:3px;border-bottom:1px solid #ffffff1c}
.bridge-ahead span.us{color:#e9cc89}
.bridge-agrid{margin-top:4px}
.bridge-auction.live .bridge-agrid{max-height:160px;overflow-y:auto}
.bridge-cell{min-height:28px;display:flex;align-items:center;justify-content:center;border-radius:6px;border:0;background:#ffffff0d;padding:0;color:inherit;font:inherit;font-weight:700;cursor:pointer}
.bridge-cell.empty{background:none;cursor:default}
.bridge-cell.next{background:#e6c88633;color:#e9cc89;cursor:default;animation:bridge-pulse 1.4s ease-in-out infinite}
.bridge-cell.sel{outline:2px solid #e9cc89}
.bridge-cell .red,.bridge-red{color:#ff8a9b}
.bridge-cell .pass{font-weight:500;color:#cfe0d6}
.bridge-cell .dbl{color:#ff9d6e}
@keyframes bridge-pulse{50%{opacity:.45}}
.bridge-explain{font-size:12.5px;line-height:1.4;background:#0b1a15ee;border:1px solid #e9cc8966;border-radius:10px;padding:6px 8px;max-width:300px}
.bridge-contract{display:flex;flex-direction:column;align-items:center;gap:1px;background:#0b1a15aa;border:1px solid #ffffff1c;border-radius:10px;padding:4px 10px;font-size:15px;font-weight:700}
.bridge-contract small{font-size:11px;font-weight:400;color:#b9c9c0}
.bridge-tricks{display:flex;gap:10px;font-size:12px;font-weight:400}
.bridge-tricks b{color:#e9cc89}
.bridge-trick{position:relative;width:148px;height:150px;flex:none}
.bridge-trick .bridge-slot{position:absolute}
.bridge-trick .bridge-slot .card{width:44px!important;height:62px!important;min-width:0}
.bridge-trick .bridge-slot .card .rank{font-size:20px}.bridge-trick .bridge-slot .card .pip{font-size:16px}
.bridge-slot.n{left:52px;top:0}.bridge-slot.s{left:52px;bottom:0}.bridge-slot.w{left:0;top:44px}.bridge-slot.e{right:0;top:44px}
.bridge-slot.win .card{outline:3px solid #e9cc89;outline-offset:1px}
.bridge-wait{width:44px;height:62px;box-sizing:border-box;border:1.5px dashed #ffffff40;border-radius:7px;display:flex;align-items:center;justify-content:center;text-align:center;font-size:9.5px;line-height:1.1;color:#cfdcd4;padding:2px;overflow:hidden}
.bridge-wait span{display:block;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bridge-wait.turn{border-color:#efcf87;color:#efcf87;background:#e6c8861f;animation:bridge-pulse 1.4s ease-in-out infinite}
.bridge-trick.done{opacity:.72}
.bridge-exposed{margin-top:8px;background:#17251fd9;border:1px solid #ffffff1c;border-radius:14px;padding:5px 8px 7px}
.bridge-exposed.active{border-color:#efcf87;box-shadow:0 0 0 2px #e6c88633}
.bridge-exhead{display:flex;align-items:center;gap:8px;font-size:12.5px;margin-bottom:4px;flex-wrap:wrap}
.bridge-rows{display:flex;flex-wrap:wrap;column-gap:10px;row-gap:4px}
.bridge-row{display:flex;align-items:center;gap:3px;min-height:36px;flex-wrap:wrap}
.bridge-suit{width:15px;font-size:15px;text-align:center}
.bridge-chip{min-width:30px;height:36px;padding:0 3px;border-radius:7px;border:1px solid #dbd6cb;background:#faf6ec;color:#18212b;font:700 14px Georgia,serif;box-shadow:0 2px 4px #0005;cursor:default}
.bridge-chip.red{color:#bd2441}
.bridge-chip.legal{outline:2px solid #e9da89;outline-offset:1px;cursor:pointer}
.party-app .bridge-chip:disabled{opacity:1;filter:brightness(.86)}
.bridge-hand-info{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12.5px;margin:0 2px 6px}
.bridge-hand-info .bridge-hcp{font-size:11px;color:#e9cc89;background:#0004;border-radius:999px;padding:1px 8px}
.bridge-hand{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:5px;justify-items:center}
.bridge-hand .card{width:100%!important;max-width:64px;height:auto!important;aspect-ratio:5/7;min-width:0;margin:0!important}
.bridge-hand .card .rank{font-size:clamp(17px,5.4vw,29px)}.bridge-hand .card .pip{font-size:clamp(14px,4.6vw,25px)}
@media (min-width:700px){.bridge-rows{flex-direction:column}.bridge-chip{min-width:36px;height:40px}.bridge-hand{grid-template-columns:repeat(13,minmax(0,1fr));gap:4px}.bridge-trick{width:184px;height:184px}.bridge-trick .bridge-slot .card,.bridge-trick .bridge-wait{width:54px!important;height:76px!important}.bridge-slot.n,.bridge-slot.s{left:65px}.bridge-slot.w,.bridge-slot.e{top:54px}}
.bridge-bidbox{display:flex;flex-direction:column;gap:6px;width:100%}
.bridge-levels,.bridge-strains,.bridge-calls{display:grid;gap:5px}
.bridge-levels{grid-template-columns:repeat(7,minmax(0,1fr))}
.bridge-strains{grid-template-columns:repeat(5,minmax(0,1fr))}
.bridge-calls{grid-template-columns:repeat(auto-fit,minmax(84px,1fr))}
.party-app .actions .bridge-bidbox button{min-height:44px;min-width:0;width:100%;border-radius:10px;font-weight:700;font-size:16px;padding:0 2px;margin:0}
.party-app .actions .bridge-bidbox{flex:1 1 100%}
.party-app .actions .bridge-levels button[aria-pressed="true"]{background:#e9cc89;color:#21190a;border-color:transparent}
.party-app .actions .bridge-strains button{background:#faf6ec;color:#18212b;font-family:Georgia,serif;box-shadow:none}
.party-app .actions .bridge-strains button.red{color:#bd2441}
.bridge-bidbox button:disabled{opacity:.3}
.bridge-summary{display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center}
.bridge-summary .bridge-big{font-size:18px;font-weight:700}
.bridge-good{color:#7ce6af}.bridge-bad{color:#ff9a89}
.bridge-hands{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;width:100%;text-align:left}
.bridge-dh{display:flex;flex-direction:column;font:12.5px Georgia,serif;background:#0003;border-radius:10px;padding:6px 8px}
.bridge-dh b{font:600 12px system-ui,sans-serif;margin-bottom:2px}
.bridge-dh small{color:#b9c9c0;font-weight:400}
.bridge-log{width:100%;font-size:13px}
.party-app:has(.bridge-next) #friendHand:empty,.party-app:has(.bridge-final) #friendHand:empty{display:none}
@media (prefers-reduced-motion:reduce){.bridge-cell.next{animation:none}}
`;
    doc.head.append(st);
  }

  function callNode(ctx, call) {
    if (!call) return "";
    if (call.type === "pass") return ctx.el("span", "pass", ctx.T("Pass", "Пас"));
    if (call.type === "double") return ctx.el("span", "dbl", "X");
    if (call.type === "redouble") return ctx.el("span", "dbl", "XX");
    return ctx.el("span", RED(call.strain) ? "red" : "", call.level + SYM[call.strain]);
  }
  const contractText = (c) => (c ? c.level + SYM[c.strain] + (c.doubled === 1 ? " X" : c.doubled === 2 ? " XX" : "") : "");
  // "by You" reads badly in most languages, so the player's own contracts get their own line
  function byLine(ctx, p) {
    return p === ctx.me ? ctx.T("by you", "играете вы") : ctx.T("by {0}", "играет {0}").replace("{0}", seatName(ctx, p));
  }
  function seatName(ctx, p) {
    return p === ctx.me ? ctx.T("You", "Вы") : ctx.name(p);
  }
  function explainText(ctx, x) {
    if (!x) return "";
    const T = ctx.T,
      parts = [];
    if (x.asksAces) parts.push(T("Blackwood: asks partner how many aces they hold", "Блэквуд: вопрос партнёру о числе тузов"));
    if (x.aces !== null) parts.push(T("Shows {0} aces (or 4 when the reply is 5♣)", "Показывает тузов: {0} (или 4 при ответе 5♣)").replace("{0}", x.aces));
    if (x.min !== null && x.max !== null && x.max < 37) parts.push(T("{0}–{1} points", "{0}–{1} очков").replace("{0}", x.min).replace("{1}", x.max));
    else if (x.min !== null && x.min > 0) parts.push(T("{0}+ points", "{0}+ очков").replace("{0}", x.min));
    else if (x.max !== null && x.max < 37) parts.push(T("At most {0} points", "Не больше {0} очков").replace("{0}", x.max));
    for (const s in x.len) parts.push(T("{0}+ cards in {1}", "{0}+ карт в {1}").replace("{0}", x.len[s]).replace("{1}", s));
    if (x.bal) parts.push(T("Balanced hand", "Ровная рука"));
    if (x.takeout) parts.push(T("Takeout double: asks partner to bid their best suit", "Вызывная контра: партнёр называет свою лучшую масть"));
    if (x.artificial) parts.push(T("Artificial: says nothing about the suit named", "Условная: ничего не говорит о названной масти"));
    return parts.length ? parts.join(" · ") : T("No special meaning", "Без особого значения");
  }
  function auctionGrid(ctx, v, auction, dealer, live) {
    const box = ctx.el("div", "bridge-auction" + (live ? " live" : ""));
    box.setAttribute("aria-label", ctx.T("Bidding", "Торговля"));
    // Columns start with the player on your left, so you are the last column.
    const order = [1, 2, 3, 0].map((k) => (ctx.me + k) % 4);
    const head = ctx.el("div", "bridge-ahead");
    for (const p of order) head.append(ctx.el("span", (p % 2) === (ctx.me % 2) ? "us" : "", seatName(ctx, p)));
    const grid = ctx.el("div", "bridge-agrid");
    for (let i = 0; i < order.indexOf(dealer); i++) grid.append(ctx.el("span", "bridge-cell empty"));
    auction.forEach((x, i) => {
      const b = ctx.el("button", "bridge-cell" + (live && ctx.data.explain === i ? " sel" : ""));
      b.type = "button";
      b.append(callNode(ctx, x.call));
      if (live) {
        b.title = ctx.T("What does this call mean?", "Что значит эта заявка?");
        b.onclick = () => {
          ctx.data.explain = ctx.data.explain === i ? undefined : i;
          ctx.rerender();
        };
      } else b.disabled = true;
      grid.append(b);
    });
    if (live && v.phase === "auction") grid.append(ctx.el("span", "bridge-cell next", "?"));
    box.append(head, grid);
    // a long auction scrolls inside its box: keep the newest calls in view
    if (live && typeof root.requestAnimationFrame === "function") root.requestAnimationFrame(() => (grid.scrollTop = grid.scrollHeight));
    return box;
  }
  // The trick around you: played cards, and an outline with the name of each seat still to play
  // (the one to play now glows).
  function trickNode(ctx, plays, winner, done, toPlay) {
    const t = ctx.el("div", "bridge-trick" + (done ? " done" : ""));
    t.setAttribute("aria-label", done ? ctx.T("Last trick", "Последняя взятка") : ctx.T("Trick", "Взятка"));
    function waitNode(ctx, p, turn) { const w = ctx.el("div", "bridge-wait" + (turn ? " turn" : "")); const n = ctx.el("span", "", seatName(ctx, p)); w.title = n.textContent; w.append(n); return w; }
    for (let p = 0; p < 4; p++) {
      const x = plays.find((y) => y.p === p);
      const s = ctx.el("div", "bridge-slot " + POS[rel(p, ctx.me)] + (x && p === winner ? " win" : ""));
      if (x) s.append(ctx.card(x.card, { small: true }));
      else if (!done) s.append(waitNode(ctx, p, p === toPlay));
      t.append(s);
    }
    return t;
  }
  function chips(ctx, v, p, cards) {
    const mine = v.actor === ctx.me && v.seatToPlay === p;
    const legal = new Set(mine ? v.legal.filter((a) => a.type === "play").map((a) => a.id) : []);
    const trump = v.contract && v.contract.strain !== "N" ? SYM[v.contract.strain] : null;
    const order = ["♠", "♥", "♣", "♦"].sort((a, b) => (b === trump) - (a === trump));
    const rows = ctx.el("div", "bridge-rows");
    for (const su of order) {
      const row = ctx.el("div", "bridge-row");
      row.append(ctx.el("span", "bridge-suit" + (RED(su) ? " bridge-red" : ""), su));
      const inSuit = cards.filter((c) => c.s === su);
      if (!inSuit.length) row.append(ctx.el("small", "quiet", "—"));
      for (const c of inSuit) {
        const ok = legal.has(c.id);
        const b = ctx.el("button", "bridge-chip" + (RED(su) ? " red" : "") + (ok ? " legal" : ""), c.r);
        b.type = "button";
        b.disabled = !ok || ctx.pending;
        b.setAttribute("aria-label", c.r + " " + c.s);
        if (ok)
          b.onclick = (e) => {
            ctx.react(e.currentTarget);
            ctx.doMove({ type: "play", id: c.id });
          };
        row.append(b);
      }
      rows.append(row);
    }
    return rows;
  }
  function handsNode(ctx, hands) {
    const L = lib();
    const box = ctx.el("div", "bridge-hands");
    for (const p of [2, 1, 3, 0].map((k) => (ctx.me + k) % 4)) {
      const h = L ? L.sortHand(hands[p]) : hands[p];
      const d = ctx.el("div", "bridge-dh");
      const hcp = L ? L.features(hands[p]).hcp : 0;
      const head = ctx.el("b", "", seatName(ctx, p) + " ");
      head.append(ctx.el("small", "", hcp + " " + ctx.T("HCP", "о.")));
      d.append(head);
      for (const su of ["♠", "♥", "♦", "♣"])
        d.append(ctx.el("span", RED(su) ? "bridge-red" : "", su + " " + (h.filter((c) => c.s === su).map((c) => c.r).join(" ") || "—")));
      box.append(d);
    }
    return box;
  }
  function resultLine(ctx, h) {
    if (!h.contract) return ctx.T("Everyone passed. No score.", "Все спасовали. Без очков.");
    const r = h.result;
    if (r === 0) return ctx.T("Made exactly", "Ровно выполнен");
    if (r === 1) return ctx.T("Made with an overtrick", "Выполнен, одна лишняя взятка");
    if (r > 0) return ctx.T("Made with {0} overtricks", "Выполнен, лишних взяток: {0}").replace("{0}", r);
    return ctx.T("Down {0}", "Без {0}").replace("{0}", -r);
  }
  function scoreLine(ctx, h) {
    const us = h.score[ctx.me % 2],
      them = h.score[1 - (ctx.me % 2)];
    if (us) return ctx.el("b", "bridge-good", ctx.T("+{0} for us", "+{0} нам").replace("{0}", us));
    if (them) return ctx.el("b", "bridge-bad", ctx.T("+{0} for them", "+{0} им").replace("{0}", them));
    return ctx.el("b", "", ctx.T("No score", "Без очков"));
  }

  const ui = {
    meta(v, ctx) {
      const T = ctx.T;
      const no = Math.min(v.dealNo + (v.phase === "hand" || v.phase === "end" ? 0 : 1), v.deals);
      return T("Deal {0} of {1}", "Сдача {0} из {1}").replace("{0}", Math.max(1, no)).replace("{1}", v.deals) + " · " + T("Dealer: {0}", "Сдаёт: {0}").replace("{0}", seatName(ctx, v.dealer));
    },
    seat(v, i, ctx) {
      const T = ctx.T,
        out = [];
      const seat = ctx.el("small", "bridge-seatline", T(SEAT_EN[i], SEAT_RU[i]) + ((i % 2) === (ctx.me % 2) && i !== ctx.me ? " · " + T("Partner", "Партнёр") : ""));
      out.push(seat);
      const tags = ctx.el("div", "bridge-tags");
      if (v.phase === "play" && i === v.declarer) {
        // The contract itself marks the declarer: short in every language.
        const t = ctx.el("small", "bridge-tag gold", contractText(v.contract));
        t.title = T("Declarer", "Разыгрывающий");
        tags.append(t);
      }
      if (v.phase === "play" && i === v.dummy) tags.append(ctx.el("small", "bridge-tag", T("Dummy", "Болван")));
      if (v.vul && v.vul[i % 2] && v.phase !== "end") tags.append(ctx.el("small", "bridge-tag vul", T("Vul.", "Зона")));
      if (tags.childNodes.length) out.push(tags);
      return out;
    },
    status(v, ctx) {
      const T = ctx.T;
      if (v.phase === "end") return T("Match over", "Матч окончен");
      if (v.phase === "hand") return T("Deal over · Next deal when you are ready", "Сдача окончена · Следующая — когда будете готовы");
      if (v.phase === "auction")
        return v.actor === ctx.me ? T("Your call · tap a call in the bidding to see what it means", "Ваша заявка · нажмите на заявку, чтобы узнать её смысл") : T("Waiting for {0}", "Ожидаем: {0}").replace("{0}", ctx.name(v.actor));
      if (v.actor === ctx.me) {
        if (v.seatToPlay === ctx.me) return v.trick.length ? T("Your turn · follow suit if you can", "Ваш ход · ходите в масть, если можете") : T("Your lead", "Ваш ход первым");
        return T("Play a card from {0}'s hand", "Сыграйте карту из руки: {0}").replace("{0}", seatName(ctx, v.seatToPlay));
      }
      if (!v.played.length) return T("{0} makes the opening lead", "{0} делает первый ход").replace("{0}", ctx.name(v.seatToPlay));
      return T("Waiting for {0}", "Ожидаем: {0}").replace("{0}", ctx.name(v.actor));
    },
    board(v, ctx) {
      css();
      const T = ctx.T,
        L = lib(),
        out = [];
      const us = ctx.me % 2;
      // match score
      const strip = ctx.el("div", "bridge-strip");
      for (const sd of [us, 1 - us]) {
        const b = ctx.el("div", "bridge-score" + (sd === us ? " us" : "") + (v.vul && v.vul[sd] && v.phase !== "end" ? " vul" : ""));
        b.append(ctx.el("small", "", (sd === us ? T("Us", "Мы") : T("Them", "Они")) + (v.vul && v.vul[sd] && v.phase !== "end" ? " · " + T("vulnerable", "в зоне") : "")), ctx.el("strong", "", String(v.sideScore[sd])));
        strip.append(b);
      }
      out.push(strip);
      if ((v.phase === "hand" || v.phase === "end") && v.result) {
        out.push(ui.summary(v, ctx));
        return out;
      }
      // the felt around you
      const felt = ctx.el("div", "bridge-felt");
      const center = ctx.el("div", "bridge-center" + (v.phase === "play" ? " play" : ""));
      if (v.phase === "auction") {
        center.append(auctionGrid(ctx, v, v.auction, v.dealer, true));
        const i = ctx.data.explain;
        if (i !== undefined && v.auction[i] && L) {
          const x = v.auction[i];
          const e = ctx.el("div", "bridge-explain");
          const head = ctx.el("b", "", seatName(ctx, x.p) + ": ");
          head.append(callNode(ctx, x.call));
          e.append(head, ctx.el("div", "", explainText(ctx, L.explain(v.auction, i))));
          center.append(e);
        }
      } else if (v.contract) {
        const need = 6 + v.contract.level;
        const c = ctx.el("div", "bridge-contract");
        const head = ctx.el("span", RED(v.contract.strain) ? "bridge-red" : "", contractText(v.contract));
        c.append(head, ctx.el("small", "", byLine(ctx, v.declarer)));
        const tr = ctx.el("div", "bridge-tricks");
        const declUs = v.declarer % 2 === us;
        tr.append(
          ctx.el("span", "", T("Us {0}", "Мы {0}").replace("{0}", v.tricks[us])),
          ctx.el("span", "", T("Them {0}", "Они {0}").replace("{0}", v.tricks[1 - us])),
          ctx.el("small", "", (declUs ? T("We need {0}", "Нам нужно {0}") : T("They need {0}", "Им нужно {0}")).replace("{0}", need)),
        );
        c.append(tr);
        center.append(c);
        if (v.trick.length || !v.lastTrick) center.append(trickNode(ctx, v.trick, -1, false, v.seatToPlay));
        else center.append(trickNode(ctx, v.lastTrick.cards, v.lastTrick.winner, true));
      }
      felt.append(center);
      out.push(felt);
      // dummy, or partner's hand when you declare for a bot partner
      for (const k in v.visible || {}) {
        const p = +k;
        const active = v.actor === ctx.me && v.seatToPlay === p;
        const box = ctx.el("div", "bridge-exposed" + (active ? " active" : ""));
        const head = ctx.el("div", "bridge-exhead");
        head.append(ctx.el("b", "", seatName(ctx, p) + " — " + (p === v.dummy ? T("dummy", "болван") : T("you play this hand", "вы играете эту руку"))));
        if (active) head.append(ctx.el("small", "bridge-tag gold", T("Play from here", "Ходите отсюда")));
        box.append(head, chips(ctx, v, p, v.visible[k]));
        out.push(box);
      }
      return out;
    },
    summary(v, ctx) {
      const T = ctx.T,
        h = v.result;
      const box = ctx.el("div", "bridge-summary");
      box.append(ctx.el("small", "", T("Deal {0}", "Сдача {0}").replace("{0}", h.dealNo + 1)));
      if (h.contract) {
        const line = ctx.el("div", "bridge-big");
        line.append(ctx.el("span", RED(h.contract.strain) ? "bridge-red" : "", contractText(h.contract)), " " + byLine(ctx, h.contract.declarer));
        box.append(line);
      }
      box.append(ctx.el("div", "", resultLine(ctx, h)), scoreLine(ctx, h));
      if (h.hands) box.append(handsNode(ctx, h.hands));
      if (h.auction && h.auction.length) box.append(auctionGrid(ctx, v, h.auction, h.dealer, false));
      return box;
    },
    hand(v, ctx) {
      const T = ctx.T;
      if (v.phase === "hand" || v.phase === "end") return null;
      const wrap = ctx.el("div", "bridge-handbox");
      const info = ctx.el("div", "bridge-hand-info");
      const label = v.phase === "play" && v.dummy === ctx.me ? T("Your hand — dummy", "Ваша рука — болван") : T("Your hand", "Ваша рука");
      info.append(ctx.el("b", "", label), ctx.el("span", "bridge-hcp", v.hcp + " " + T("HCP", "очк.")));
      wrap.append(info);
      const mine = v.phase === "play" && v.actor === ctx.me && v.seatToPlay === ctx.me;
      const legal = new Set(mine ? v.legal.filter((a) => a.type === "play").map((a) => a.id) : []);
      const grid = ctx.el("div", "bridge-hand");
      for (const c of v.hand) {
        const ok = legal.has(c.id);
        grid.append(
          ctx.card(c, {
            onClick: (e) => {
              if (!ok) return;
              ctx.react(e);
              ctx.doMove({ type: "play", id: c.id });
            },
            legal: ok,
            disabled: !ok,
          }),
        );
      }
      wrap.append(grid);
      return wrap;
    },
    actions(v, ctx) {
      const T = ctx.T;
      if (v.phase === "hand" && ctx.can("next")) {
        const b = ctx.button(T("Next deal ▶", "Следующая сдача ▶"), () => ctx.doMove({ type: "next" }), "primary");
        b.disabled = ctx.pending;
        b.dataset.bridgeAction = "next";
        b.classList.add("bridge-next");
        return [b];
      }
      if (v.phase !== "auction" || v.actor !== ctx.me) return [];
      const bids = v.legal.filter((a) => a.type === "bid").map((a) => ({ a, level: +a.bid[0], strain: a.bid[1] }));
      const levels = [...new Set(bids.map((b) => b.level))];
      let pick = ctx.data.level;
      if (!levels.includes(pick)) pick = levels[0] || 0;
      const box = ctx.el("div", "bridge-bidbox");
      const lv = ctx.el("div", "bridge-levels");
      lv.setAttribute("role", "group");
      lv.setAttribute("aria-label", T("Level", "Уровень"));
      for (let L = 1; L <= 7; L++) {
        const b = ctx.button(String(L), () => {
          ctx.data.level = L;
          ctx.rerender();
        });
        b.setAttribute("aria-pressed", String(L === pick));
        b.disabled = !levels.includes(L);
        lv.append(b);
      }
      const sv = ctx.el("div", "bridge-strains");
      for (const st of ["C", "D", "H", "S", "N"]) {
        const x = bids.find((b) => b.level === pick && b.strain === st);
        const b = ctx.button((pick || "") + SYM[st], () => {
          ctx.data.level = undefined;
          ctx.data.explain = undefined;
          ctx.doMove(x.a);
        }, RED(st) ? "red" : "");
        b.disabled = !x || ctx.pending;
        if (x) b.dataset.bridgeBid = x.a.bid;
        b.setAttribute("aria-label", T("Bid {0}", "Заявка {0}").replace("{0}", (pick || "") + SYM[st]));
        sv.append(b);
      }
      const cv = ctx.el("div", "bridge-calls");
      const call = (type, en, ru, cls) => {
        if (!ctx.can(type)) return;
        const b = ctx.button(T(en, ru), () => {
          ctx.data.level = undefined;
          ctx.data.explain = undefined;
          ctx.doMove({ type });
        }, cls || "");
        b.disabled = ctx.pending;
        b.dataset.bridgeAction = type;
        cv.append(b);
      };
      call("pass", "Pass", "Пас", "primary");
      call("double", "Double", "Контра");
      call("redouble", "Redouble", "Реконтра");
      box.append(lv, sv, cv);
      return [box];
    },
    result(v, ctx) {
      const T = ctx.T,
        f = v.final;
      if (!f) return null;
      const box = ctx.el("div", "bridge-final");
      const us = ctx.me % 2;
      const head = f.winner < 0 ? T("The match is a draw", "Матч закончился вничью") : f.winner === us ? T("Your side wins the match!", "Ваша пара выиграла матч!") : T("The other side wins the match", "Матч выиграла другая пара");
      box.append(ctx.el("div", "bridge-big", head));
      const rows = (v.history || []).map((h) => [
        T("Deal {0}", "Сдача {0}").replace("{0}", h.dealNo + 1),
        h.contract ? contractText(h.contract) + " · " + seatName(ctx, h.contract.declarer) : T("Passed out", "Все пас"),
        h.contract ? resultLine(ctx, h) : "",
        String(h.score[us] || 0),
        String(h.score[1 - us] || 0),
      ]);
      box.append(
        ctx.scores({
          head: ["", T("Contract", "Контракт"), T("Result", "Результат"), T("Us", "Мы"), T("Them", "Они")],
          rows,
          foot: [T("Total", "Итого"), "", "", String(f.totals[us]), String(f.totals[1 - us])],
          cls: "bridge-log",
        }),
      );
      return box;
    },
  };
  const P = (root.CUPartyGames = root.CUPartyGames || { ui: {} });
  P.ui = P.ui || {};
  P.ui.bridge = ui;
})(typeof window === "undefined" ? globalThis : window);

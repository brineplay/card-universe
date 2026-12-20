/* Card Universe 7.2 — Gin Rummy table for party.html (UI plugin, see party.js "7.2 game modules").
   Hand grouped into melds (gold frames) and deadwood with a live deadwood count; stock and discard are tapped to draw;
   tap a card, then Discard, Knock or Gin; after a knock the defender taps a card and then a highlighted meld to lay
   off; every hand ends on a summary with both hands, then Next hand; the match ends on a score table. */
(function (root) {
  "use strict";
  const lib = () => (root.CUGin && root.CUGin.lib) || null;
  const label = (c) => (c ? c.r + c.s : "");
  const KIND = {
    gin: ["Gin!", "Джин!"],
    knock: ["Knock", "Стук"],
    undercut: ["Undercut!", "Подрез!"],
    void: ["Void hand", "Раздача отменена"],
  };
  const dwAfter = (hand, id) => {
    const L = lib();
    return L ? L.arrange(hand.filter((c) => c.id !== id)).dw : null;
  };
  function groups(v, ctx, hand, o = {}) {
    const byId = new Map(hand.map((c) => [c.id, c]));
    const out = [];
    const ids = new Set();
    for (const m of v.mine ? v.mine.melds : []) {
      const cards = m.map((id) => byId.get(id)).filter(Boolean);
      if (cards.length) out.push({ meld: true, cards }), cards.forEach((c) => ids.add(c.id));
    }
    const dead = hand.filter((c) => !ids.has(c.id)).sort((a, b) => b.v - a.v || a.s.localeCompare(b.s));
    if (dead.length) out.push({ meld: false, cards: dead });
    return out;
  }
  function row(ctx, cls, ...kids) {
    const d = ctx.el("div", cls);
    for (const k of kids) if (k) d.append(k);
    return d;
  }
  function arranged(ctx, melds, dead, opts = {}) {
    const lay = new Set(opts.lay || []);
    const box = ctx.el("div", "gin-arranged" + (opts.small ? " small" : ""));
    for (const m of melds || []) {
      const g = ctx.el("div", "gin-group meld");
      for (const c of m) g.append(ctx.card(c, { small: opts.small, cls: lay.has(c.id) ? "gin-laid" : "" }));
      box.append(g);
    }
    if (dead && dead.length) {
      const g = ctx.el("div", "gin-group dead");
      for (const c of dead) g.append(ctx.card(c, { small: opts.small }));
      box.append(g);
    }
    if (!(melds || []).length && !(dead || []).length) box.append(ctx.el("small", "quiet", "—"));
    return box;
  }
  const ui = {
    meta(v, ctx) {
      return (
        ctx.T("Hand ", "Раздача ") +
        Math.max(1, v.handNo) +
        " · " +
        ctx.T("Stock: ", "Колода: ") +
        v.stock +
        " · " +
        ctx.T("Game to ", "Игра до ") +
        v.targetScore
      );
    },
    seat(v, i, ctx) {
      const out = [];
      if (i === v.dealer && v.phase !== "end") out.push(ctx.el("small", "gin-dealer", ctx.T("Dealer", "Сдаёт")));
      return out;
    },
    status(v, ctx) {
      const T = ctx.T,
        mine = v.actor === ctx.me,
        who = ctx.name(v.actor);
      if (v.phase === "end") return T("Match over", "Матч окончен");
      if (v.phase === "hand") return T("Hand over · Next hand when you are ready", "Раздача окончена · Следующая — когда будете готовы");
      if (!mine) {
        if (v.phase === "layoff") return T("Waiting for ", "Ожидаем: ") + who + T(" to lay off", " — подкладывание");
        return T("Waiting for ", "Ожидаем: ") + who;
      }
      if (v.phase === "offer") return T("Take the upcard or pass", "Возьмите открытую карту или пасуйте");
      if (v.phase === "draw")
        return v.forceStock ? T("Draw from the stock", "Возьмите карту из колоды") : T("Draw from the stock or take the discard", "Возьмите карту из колоды или из сброса");
      if (v.phase === "discard")
        return ctx.acts((a) => a.type === "knock" || a.type === "gin").length
          ? T("Discard a card — you can knock", "Сбросьте карту — можно постучать")
          : T("Tap a card, then discard it", "Выберите карту и сбросьте её");
      if (v.phase === "layoff")
        return ctx.name(v.knock.p) + T(" knocked · lay off your cards, then tap Done", " постучал · подложите карты и нажмите «Готово»");
      return T("Your turn", "Ваш ход");
    },
    board(v, ctx) {
      const T = ctx.T,
        out = [];
      // score strip
      const strip = ctx.el("div", "gin-scorebar");
      for (let i = 0; i < 2; i++) {
        const b = ctx.el("div", "gin-score" + (i === ctx.me ? " me" : ""));
        const bar = ctx.el("i");
        bar.style.width = Math.min(100, (v.score[i] / v.targetScore) * 100) + "%";
        const track = ctx.el("span", "gin-track");
        track.append(bar);
        b.append(
          ctx.el("small", "", ctx.name(i) + (i === ctx.me ? T(" (you)", " (вы)") : "")),
          ctx.el("strong", "", String(v.score[i])),
          track,
          ctx.el("small", "gin-boxes", T("Hands won: ", "Выиграно раздач: ") + v.boxes[i]),
        );
        strip.append(b);
      }
      out.push(strip);
      if (v.phase === "hand" || (v.phase === "end" && v.result)) {
        out.push(ui.summary(v, ctx));
        return out;
      }
      // the knocker's melds while laying off
      if (v.phase === "layoff" && v.knock) {
        const sel = [...ctx.select][0];
        const fits = new Set(ctx.acts((a) => a.type === "layoff" && a.id === sel).map((a) => a.meld));
        const lay = new Set(v.knock.lay);
        const groupsK = v.knock.melds.map((m, j) => ({
          cards: m,
          card: (c) => ({ small: true, cls: lay.has(c.id) ? "gin-laid" : "" }),
          cls: fits.has(j) ? "gin-target" : "",
          onClick: fits.has(j) ? () => ctx.doMove({ type: "layoff", id: sel, meld: j }) : null,
        }));
        out.push(
          ctx.panel(
            ctx.name(v.knock.p) + T(" knocked · deadwood ", " постучал · остаток ") + v.knock.dw,
            ctx.melds(groupsK, { cls: "gin-knock-melds" }),
            v.actor === ctx.me
              ? ctx.el(
                  "small",
                  "quiet",
                  sel === undefined
                    ? T("Tap a card in your hand that fits a meld.", "Выберите карту, которая подходит к комбинации.")
                    : fits.size
                      ? T("Tap a glowing meld to lay off.", "Нажмите на подсвеченную комбинацию.")
                      : T("That card does not fit any meld.", "Эта карта не подходит ни к одной комбинации."),
                )
              : null,
          ),
        );
      }
      // piles
      const piles = ctx.el("div", "gin-piles");
      const canDraw = ctx.can("draw"),
        canTake = ctx.can("take");
      const stock = ctx.el("div", "gin-pile");
      const st = ctx.back(canDraw ? { onClick: (e) => (ctx.react(e), ctx.doMove({ type: "draw" })), legal: true, title: T("Draw from the stock", "Взять из колоды") } : {});
      stock.append(st, ctx.el("small", "", T("Stock ", "Колода ") + v.stock));
      const disc = ctx.el("div", "gin-pile");
      const top = v.top[0];
      if (top)
        disc.append(
          ctx.card(top, canTake ? { onClick: (e) => (ctx.react(e), ctx.doMove({ type: "take" })), legal: true, title: T("Take ", "Взять ") + label(top) } : {}),
        );
      else disc.append(ctx.el("div", "gin-empty"));
      disc.append(ctx.el("small", "", v.phase === "offer" ? T("Upcard", "Открытая карта") : T("Discard pile", "Сброс")));
      piles.append(stock, disc);
      out.push(piles);
      if (v.oppKnown && v.oppKnown.length) {
        const opp = 1 - ctx.me;
        const k = ctx.el("div", "gin-known");
        k.append(ctx.el("small", "", ctx.name(opp) + T(" holds (took from the discard):", " держит (взял из сброса):")));
        const r = ctx.el("div", "gin-known-cards");
        v.oppKnown.forEach((c) => r.append(ctx.card(c, { small: true })));
        k.append(r);
        out.push(k);
      }
      if (ctx.data.lastNote && ctx.data.lastNote.rev === v.rev) out.push(ctx.el("small", "gin-note", ctx.data.lastNote.text));
      return out;
    },
    summary(v, ctx) {
      const T = ctx.T,
        r = v.result || {};
      const box = ctx.el("div", "gin-summary kind-" + (r.kind || "void"));
      box.append(ctx.el("div", "gin-summary-kind", T(...(KIND[r.kind] || KIND.void))));
      if (r.kind === "void") {
        box.append(ctx.el("p", "", T("Only two cards were left in the stock. Nobody scores; the same dealer deals again.", "В колоде осталось две карты. Очков нет, сдаёт тот же игрок.")));
        return box;
      }
      const you = r.winner === ctx.me;
      box.append(
        ctx.el(
          "p",
          "gin-summary-points",
          (you ? T("You score ", "Вы получаете ") : ctx.name(r.winner) + T(" scores ", " получает ")) + r.points + T(" points", " очк."),
        ),
      );
      const kp = r.knocker,
        dp = 1 - kp;
      const side = (p, melds, dead, dw) => {
        const d = ctx.el("div", "gin-summary-side" + (p === r.winner ? " won" : ""));
        d.append(
          ctx.el("small", "", ctx.name(p) + " · " + (p === kp ? T("knocked", "стучал") : T("defended", "защищался")) + " · " + T("deadwood ", "остаток ") + dw),
          arranged(ctx, melds, dead, { small: true, lay: p === kp ? r.lay : [] }),
        );
        return d;
      };
      box.append(side(kp, r.knockMelds, r.knockDead, r.kd), side(dp, r.defMelds, r.defDead, r.dd));
      if (r.lay && r.lay.length) box.append(ctx.el("small", "quiet", T("Gold-edged cards were laid off.", "Карты с золотой рамкой были подложены.")));
      return box;
    },
    hand(v, ctx) {
      const T = ctx.T,
        hand = v.hand.slice(),
        L = lib();
      const prev = ctx.data.prevHand || [];
      const fresh = new Set(prev.length && hand.length > prev.length ? hand.filter((c) => !prev.includes(c.id)).map((c) => c.id) : []);
      ctx.data.prevHand = hand.map((c) => c.id);
      const phase = v.phase,
        mine = v.actor === ctx.me;
      if (phase === "hand") {
        const w = ctx.el("div", "gin-hand gin-hand-wait");
        w.append(ctx.el("small", "quiet gin-hint", T("Both hands are shown in the summary above.", "Обе руки показаны в итогах выше.")));
        return w;
      }
      const sel = [...ctx.select][0];
      if (sel !== undefined && !hand.some((c) => c.id === sel)) ctx.select.clear();
      const wrap = ctx.el("div", "gin-hand");
      const info = ctx.el("div", "gin-hand-info");
      const canKnock = ctx.acts((a) => a.type === "knock" || a.type === "gin").length > 0;
      const dw = ctx.el("span", "gin-dw" + (v.deadwood <= 10 ? " low" : "") + (v.deadwood === 0 ? " zero" : ""), T("Deadwood ", "Остаток ") + v.deadwood);
      info.append(dw, ctx.el("span", "gin-melds-count", T("Melds ", "Комбинации ") + v.mine.melds.length));
      if (canKnock) info.append(ctx.el("span", "gin-can-knock", ctx.can("gin") ? T("Gin is on!", "Можно джин!") : T("You can knock", "Можно стучать")));
      wrap.append(info);
      const gbox = ctx.el("div", "gin-groups");
      for (const g of groups(v, ctx, hand)) {
        const gr = ctx.el("div", "gin-group " + (g.meld ? "meld" : "dead"));
        for (const c of g.cards) {
          let can = false;
          if (mine && phase === "discard") can = c.id !== v.taken;
          if (mine && phase === "layoff") can = ctx.acts((a) => a.type === "layoff" && a.id === c.id).length > 0;
          const cls = [c.id === v.taken ? "gin-taken" : "", fresh.has(c.id) ? "gin-fresh" : ""].join(" ");
          const e = ctx.card(c, {
            onClick: () => ctx.toggle(c.id, 1),
            disabled: !can,
            legal: can,
            chosen: sel === c.id,
            cls,
            title: c.id === v.taken ? T("Taken from the discard: you cannot throw it back this turn.", "Взята из сброса: её нельзя сбросить в этот ход.") : "",
          });
          gr.append(e);
        }
        gbox.append(gr);
      }
      wrap.append(gbox);
      if (L && mine && phase === "discard" && sel !== undefined) {
        const after = dwAfter(hand, sel);
        wrap.append(ctx.el("small", "gin-after", T("After this discard: deadwood ", "После сброса: остаток ") + after));
      }
      return wrap;
    },
    actions(v, ctx) {
      const T = ctx.T,
        out = [],
        sel = [...ctx.select][0],
        mine = v.actor === ctx.me;
      const btn = (text, a, cls = "") => {
        const b = ctx.button(text, () => {
          ctx.select.clear();
          ctx.doMove(a);
        }, cls);
        b.disabled = ctx.pending;
        b.dataset.ginAction = a.type;
        return b;
      };
      if (v.phase === "hand" && ctx.can("next")) return [btn(T("Next hand ▶", "Следующая раздача ▶"), { type: "next" }, "primary")];
      if (!mine) return out;
      const top = v.top[0];
      if (v.phase === "offer") {
        out.push(btn(T("Take ", "Взять ") + label(top), { type: "take" }, "primary"), btn(T("Pass", "Пас"), { type: "pass" }));
      } else if (v.phase === "draw") {
        if (ctx.can("draw")) out.push(btn(T("Draw from stock", "Взять из колоды"), { type: "draw" }, "primary"));
        if (ctx.can("take")) out.push(btn(T("Take ", "Взять ") + label(top), { type: "take" }));
      } else if (v.phase === "discard") {
        if (sel === undefined) out.push(ctx.el("small", "quiet gin-hint", T("Tap a card in your hand to choose it.", "Нажмите на карту в руке, чтобы выбрать её.")));
        else {
          const c = v.hand.find((x) => x.id === sel);
          const g = ctx.acts((a) => a.type === "gin" && a.id === sel)[0],
            k = ctx.acts((a) => a.type === "knock" && a.id === sel)[0],
            d = ctx.acts((a) => a.type === "discard" && a.id === sel)[0];
          if (g) out.push(btn(T("Gin! ✨ discard ", "Джин! ✨ сбросить ") + label(c), g, "primary gin-go"));
          if (k) out.push(btn(T("Knock · discard ", "Постучать · сбросить ") + label(c) + " (" + dwAfter(v.hand, sel) + ")", k, "primary gin-knock"));
          if (d) out.push(btn(T("Discard ", "Сбросить ") + label(c), d, g || k ? "" : "primary"));
        }
      } else if (v.phase === "layoff") {
        if (sel !== undefined)
          for (const a of ctx.acts((x) => x.type === "layoff" && x.id === sel))
            out.push(btn(T("Lay off on meld ", "Подложить к комбинации ") + (a.meld + 1), a));
        out.push(btn(T("Done laying off", "Готово"), { type: "done" }, sel === undefined ? "primary" : ""));
      }
      return out;
    },
    result(v, ctx) {
      const T = ctx.T,
        f = v.final;
      if (!f) return null;
      const box = ctx.el("div", "gin-final");
      const head =
        f.winner < 0
          ? T("The match is a draw", "Матч закончился вничью")
          : f.winner === ctx.me
            ? T("You win the match!", "Вы выиграли матч!")
            : ctx.name(f.winner) + T(" wins the match", " выигрывает матч");
      box.append(ctx.el("div", "gin-final-title", head));
      if (f.shutout) box.append(ctx.el("small", "gin-shutout", T("Shutout! The game bonus is doubled.", "Всухую! Бонус за игру удвоен.")));
      const names = [ctx.name(0), ctx.name(1)];
      box.append(
        ctx.scores({
          head: ["", ...names],
          rows: [
            [T("Points", "Очки"), ...f.points.map(String)],
            [T("Hands won × 25", "Раздачи × 25"), ...f.boxes.map(String)],
            [T("Game bonus", "Бонус за игру"), ...[0, 1].map((i) => String(i === f.winner ? f.bonus : 0))],
          ],
          foot: [T("Total", "Итого"), ...f.totals.map(String)],
          cls: "gin-final-table",
        }),
      );
      const h = (v.history || []).slice(-8);
      if (h.length) {
        const list = ctx.el("div", "gin-history");
        for (const x of h)
          list.append(
            ctx.el(
              "small",
              "",
              T("Hand ", "Раздача ") + x.hand + " · " + T(...(KIND[x.kind] || KIND.void)) + (x.winner === null || x.winner === undefined ? "" : " · " + names[x.winner] + " +" + x.points),
            ),
          );
        box.append(list);
      }
      return box;
    },
  };
  const P = (root.CUPartyGames = root.CUPartyGames || { ui: {} });
  P.ui = P.ui || {};
  P.ui.gin = ui;
})(typeof window === "undefined" ? globalThis : window);

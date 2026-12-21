/* Card Universe 7.2 — Cribbage table for party.html (UI plugin, see party.js "7.2 game modules").
   A wooden peg board (one lane of 121 holes per player, front and back pegs) above the felt with the starter, the
   crib and the running count with the cards of this count. Discard: tap one or two cards, then send them to the crib.
   The play: tap a card that fits under 31, or say Go. Every scoring moment appears as a toast line; each hand ends on
   the show (every hand and the crib with its fifteens, pairs and runs), then Next hand. Styles are scoped to .crib-*. */
(function (root) {
  "use strict";
  const COLORS = ["#f2c94c", "#5ec5ff", "#ff7a8a"];
  const KIND = {
    fifteen: ["Fifteen", "Пятнадцать"],
    thirtyone: ["Thirty-one", "Тридцать один"],
    pair: ["Pair", "Пара"],
    pairRoyal: ["Three of a kind", "Тройка"],
    doublePairRoyal: ["Four of a kind", "Четыре одинаковые"],
    run: ["Run", "Серия"],
    go: ["Go", "Пас"],
    lastCard: ["Last card", "Последняя карта"],
    heels: ["His heels", "Валет-стартер"],
    nobs: ["Nobs", "Валет масти"],
    flush: ["Flush", "Флеш"],
  };
  const CSS = `
.party-app .crib-board{background:linear-gradient(180deg,#6b4a2b,#4a321d);border:1px solid #9b7a52;border-radius:14px;padding:8px 10px 10px;box-shadow:inset 0 1px 0 #ffffff22,0 4px 12px #0006}
.party-app .crib-scores{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;margin-bottom:6px;font-size:13px}
.party-app .crib-score{display:flex;align-items:center;gap:6px;min-width:0}
.party-app .crib-score span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:9em}
.party-app .crib-score i{width:10px;height:10px;border-radius:50%;background:var(--who);box-shadow:0 0 0 2px #0004;flex:none}
.party-app .crib-score b{font-size:18px;font-variant-numeric:tabular-nums;min-width:2ch;color:#fff3d6}
.party-app .crib-score em{font-style:normal;font-size:10px;background:#0004;border:1px solid #ffffff30;border-radius:6px;padding:1px 5px;color:#e9cc89}
.party-app .crib-svg{display:block;width:100%;height:calc(var(--lanes,2) * 22px)}
.party-app .crib-svg .lane{fill:#3a2716;stroke:#ffffff1a}
.party-app .crib-svg .hole{fill:#0b0603;stroke:#c9a16a55;stroke-width:.25}
.party-app .crib-svg .hole.mark{fill:#e9cc89}
.party-app .crib-svg .peg{transition:transform .6s cubic-bezier(.3,.7,.3,1)}
.party-app .crib-svg .peg circle{stroke:#0008;stroke-width:.6}
.party-app .crib-svg .peg.back{opacity:.7}
.party-app .crib-felt{display:grid;grid-template-columns:auto 1fr;gap:12px;align-items:center;min-height:130px}
.party-app .crib-side{display:flex;flex-direction:column;gap:10px;align-items:center}
.party-app .crib-pile{display:flex;flex-direction:column;align-items:center;gap:3px}
.party-app .crib-pile small{font-size:10px;color:#d1e2d7;text-align:center;max-width:92px;line-height:1.2;overflow-wrap:anywhere}
.party-app .crib-backs{display:flex;padding-left:16px;min-height:60px;align-items:center}
.party-app .crib-backs .fcard{margin-left:-16px}
.party-app .crib-empty{width:40px;height:60px;border:1px dashed #ffffff40;border-radius:6px}
.party-app .crib-play{display:flex;flex-direction:column;align-items:center;gap:8px;min-width:0}
.party-app .crib-count{display:flex;align-items:baseline;gap:6px;background:#0004;border:1px solid #ffffff22;border-radius:999px;padding:3px 14px}
.party-app .crib-count small{font-size:11px;color:#cfe0d6;text-transform:uppercase;letter-spacing:.06em}
.party-app .crib-count b{font-size:26px;font-variant-numeric:tabular-nums;color:#e9cc89}
.party-app .crib-seq{display:flex;flex-wrap:wrap;justify-content:center;gap:4px;max-width:100%;min-height:62px}
.party-app .crib-seq .fcard{box-shadow:0 -3px 0 var(--who) inset,0 4px 7px #0005}
.party-app .crib-toast{align-self:center;text-align:center;font-size:13px;font-weight:700;color:#1d1608;background:#e9cc89;border-radius:999px;padding:5px 14px;box-shadow:0 3px 10px #0006;max-width:100%;overflow-wrap:anywhere;animation:crib-pop .3s ease both}
@keyframes crib-pop{from{transform:scale(.85);opacity:0}to{transform:none;opacity:1}}
.party-app .crib-show{display:grid;gap:8px}
.party-app .crib-show-head{display:flex;align-items:center;justify-content:center;gap:8px;font-size:13px;color:#d1e2d7}
.party-app .crib-show-item{border:1px solid #ffffff1a;border-left:4px solid var(--who);border-radius:10px;padding:8px;background:#0c1a1499}
.party-app .crib-show-item header{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:6px}
.party-app .crib-show-item header b{font-size:13px;overflow-wrap:anywhere}
.party-app .crib-show-item header strong{font-size:22px;color:#e9cc89;font-variant-numeric:tabular-nums}
.party-app .crib-show-cards{display:flex;flex-wrap:wrap;gap:4px}
.party-app .crib-show-item ul{list-style:none;margin:6px 0 0;padding:0;display:grid;gap:2px;font-size:12px}
.party-app .crib-show-item li{display:flex;gap:8px;justify-content:space-between}
.party-app .crib-show-item li span:nth-child(2){color:#b9c9bc;flex:1;text-align:right}
.party-app .crib-show-item li b{color:#e9cc89;min-width:3ch;text-align:right}
.party-app .crib-show-item p{margin:4px 0 0;font-size:12px;color:#b9c9bc}
.party-app .crib-hand{display:flex;flex-direction:column;gap:6px;width:100%;align-items:center}
.party-app .crib-hand-cards{display:flex;gap:6px;justify-content:center;flex-wrap:wrap}
.party-app .crib-kept{display:flex;flex-wrap:wrap;gap:4px;align-items:center;justify-content:center}
.party-app .crib-kept small{width:100%;text-align:center;color:#b9c9bc;font-size:11px}
.party-app .crib-final{display:grid;gap:10px;text-align:center}
.party-app .crib-final-title{font-size:20px;font-weight:800;color:#e9cc89}
.party-app .crib-skunk{color:#ffb3b3;font-weight:800}
.party-app .crib-tag{display:inline-block;font-size:10px;border:1px solid #e9cc8966;color:#e9cc89;border-radius:6px;padding:1px 5px;margin-top:4px}
@media(max-width:600px){.party-app .crib-felt{gap:8px}.party-app .crib-count b{font-size:22px}}
`;
  function style() {
    if (!root.document || root.document.getElementById("cribbageStyle")) return;
    const s = root.document.createElement("style");
    s.id = "cribbageStyle";
    s.textContent = CSS;
    root.document.head.append(s);
  }
  const NS = "http://www.w3.org/2000/svg";
  const holeX = (i) => 6 + i * 2.2 + Math.floor(Math.max(0, i - 1) / 5);
  function svg(tag, attrs) {
    const e = root.document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  }
  // The board's holes are drawn once per seat count and reused; only the pegs move.
  function boardSvg(v, ctx) {
    const n = v.n;
    const s = svg("svg", { class: "crib-svg", viewBox: "0 0 300 " + (n * 14 + 4), preserveAspectRatio: "none", role: "img" });
    s.setAttribute("aria-label", ctx.T("Cribbage board", "Доска для криббеджа"));
    for (let p = 0; p < n; p++) {
      const y = 9 + p * 14;
      s.append(svg("rect", { x: 1, y: y - 6, width: 298, height: 12, rx: 6, class: "lane" }));
      for (let i = 1; i <= 121; i++) s.append(svg("circle", { cx: holeX(i).toFixed(1), cy: y, r: i % 5 === 0 ? 1 : 0.8, class: "hole" + (i === 61 || i === 91 ? " mark" : "") }));
      const old = ctx.data.pegs && ctx.data.pegs[p];
      for (const [cls, val, r] of [
        ["back", v.prev[p], 2],
        ["front", v.score[p], 3],
      ]) {
        const g = svg("g", { class: "peg " + cls, "data-peg": cls[0] + p });
        g.append(svg("circle", { cx: 0, cy: y, r, fill: COLORS[p] }));
        const x = (val ? holeX(val) : 2).toFixed(1);
        // start from the old spot, then move: the peg slides along the board
        const from = old ? (cls === "front" ? old[1] : old[0]) : x;
        g.style.transform = "translateX(" + from + "px)";
        if (cls === "back" && !val) g.style.opacity = "0";
        if (from !== x) requestAnimationFrame(() => requestAnimationFrame(() => (g.style.transform = "translateX(" + x + "px)")));
        s.append(g);
      }
    }
    ctx.data.pegs = v.score.map((x, p) => [(v.prev[p] ? holeX(v.prev[p]) : 2).toFixed(1), (x ? holeX(x) : 2).toFixed(1)]);
    return s;
  }
  const need = (v) => (v.n === 3 ? 1 : 2);
  const who = (ctx, p) => (p === ctx.me ? ctx.T("You", "Вы") : ctx.name(p));
  const kindText = (ctx, k, len) => (k === "run" && len ? ctx.T("Run of " + len, "Серия из " + len) : ctx.T(...(KIND[k] || [k, k])));
  function eventText(ctx, e) {
    return who(ctx, e.p) + " · " + e.items.map((k) => kindText(ctx, k)).join(" + ") + " · +" + e.pts;
  }
  function showBox(v, ctx) {
    const sh = v.show;
    const box = ctx.el("div", "crib-show");
    const head = ctx.el("div", "crib-show-head");
    head.append(ctx.el("b", "", ctx.T("The show", "Подсчёт")), ctx.el("small", "", ctx.T("Starter", "Стартовая карта")), ctx.card(sh.starter, { small: true }));
    box.append(head);
    for (const x of sh.shows) {
      const item = ctx.el("section", "crib-show-item");
      item.style.setProperty("--who", COLORS[x.p]);
      const title =
        x.kind === "crib"
          ? x.p === ctx.me
            ? ctx.T("Your crib", "Ваш крибб")
            : ctx.T("Crib · " + ctx.name(x.p), "Крибб · " + ctx.name(x.p))
          : x.p === ctx.me
            ? ctx.T("Your hand", "Ваша рука")
            : ctx.name(x.p);
      const hd = ctx.el("header");
      hd.append(ctx.el("b", "", title), ctx.el("strong", "", String(x.total)));
      const cards = ctx.el("div", "crib-show-cards");
      x.cards.forEach((c) => cards.append(ctx.card(c, { small: true })));
      item.append(hd, cards);
      if (x.items.length) {
        const ul = ctx.el("ul");
        const byId = new Map([...x.cards, sh.starter].map((c) => [c.id, c]));
        for (const it of x.items) {
          const li = ctx.el("li");
          li.append(
            ctx.el("span", "", kindText(ctx, it.kind, it.cards.length)),
            ctx.el("span", "", it.cards.map((id) => (byId.get(id) ? byId.get(id).r + byId.get(id).s : "")).join(" ")),
            ctx.el("b", "", "+" + it.pts),
          );
          ul.append(li);
        }
        item.append(ul);
      } else item.append(ctx.el("p", "", ctx.T("Nineteen — no points", "«Девятнадцать» — ни одного очка")));
      box.append(item);
    }
    return box;
  }
  const ui = {
    meta(v, ctx) {
      return ctx.T("Hand ", "Раздача ") + Math.max(1, v.handNo) + " · " + ctx.T("First to 121", "До 121 очка");
    },
    seat(v, i, ctx) {
      const out = [];
      if (i === v.dealer && v.phase !== "end") out.push(ctx.el("small", "crib-tag", ctx.T("Dealer", "Сдаёт")));
      if (v.phase === "peg" && v.go[i]) out.push(ctx.el("small", "crib-tag", ctx.T("Go", "Пас")));
      if (v.phase === "discard" && i !== ctx.me) out.push(ctx.el("small", "quiet", v.discarded[i] ? ctx.T("Ready", "Готов") : ctx.T("Choosing…", "Выбирает…")));
      return out;
    },
    status(v, ctx) {
      const T = ctx.T,
        mine = v.actor === ctx.me;
      if (v.phase === "end") return v.winners.length ? (v.winners[0] === ctx.me ? T("You win!", "Вы победили!") : T("Winner: " + ctx.name(v.winners[0]), "Победитель: " + ctx.name(v.winners[0]))) : T("Round complete", "Партия окончена");
      if (v.phase === "show") return T("The show", "Подсчёт") + " · " + T("Next hand", "Следующая раздача");
      if (v.phase === "discard") {
        if (v.discarded[ctx.me]) return T("Waiting for the others…", "Ждём остальных…");
        const k = need(v),
          own = v.dealer === ctx.me;
        if (!mine) return T("Waiting for the others…", "Ждём остальных…");
        return own
          ? k === 1
            ? T("Choose 1 card for your crib", "Выберите 1 карту в свой крибб")
            : T("Choose 2 cards for your crib", "Выберите 2 карты в свой крибб")
          : k === 1
            ? T("Choose 1 card for the crib", "Выберите 1 карту в крибб")
            : T("Choose 2 cards for the crib", "Выберите 2 карты в крибб");
      }
      if (v.phase === "cut") return mine ? T("Cut the deck to turn up the starter", "Снимите колоду, чтобы открыть стартовую карту") : T(ctx.name(v.actor) + " cuts the deck", ctx.name(v.actor) + " снимает колоду");
      if (v.phase === "peg") {
        if (mine) return ctx.can("go") ? T("No card fits under 31 — say Go", "Ни одна карта не укладывается в 31 — скажите «Пас»") : T("Your turn — play a card", "Ваш ход — сыграйте карту");
        return T("Waiting for ", "Ожидаем: ") + ctx.name(v.actor);
      }
      return "";
    },
    board(v, ctx) {
      style();
      const T = ctx.T,
        out = [];
      // the peg board with the scores
      const board = ctx.el("div", "crib-board");
      const scores = ctx.el("div", "crib-scores");
      for (let p = 0; p < v.n; p++) {
        const d = ctx.el("div", "crib-score");
        d.style.setProperty("--who", COLORS[p]);
        d.append(ctx.el("i"), ctx.el("span", "", who(ctx, p)), ctx.el("b", "", String(v.score[p])));
        if (p === v.dealer && v.phase !== "end") d.append(ctx.el("em", "", T("Dealer", "Сдаёт")));
        scores.append(d);
      }
      board.style.setProperty("--lanes", v.n);
      board.append(scores, boardSvg(v, ctx));
      out.push(board);
      // the latest scoring moment (one line; the show lists the counting itself)
      const ev = (v.events || []).filter((e) => e.why !== "hand" && e.why !== "crib").slice(-1)[0];
      if (ev && ev.hand === v.handNo && (v.phase === "peg" || v.phase === "cut")) {
        const t = ctx.el("div", "crib-toast", eventText(ctx, ev));
        if (ctx.data.toast === ev.n) t.style.animation = "none";
        ctx.data.toast = ev.n;
        out.push(t);
      }
      if ((v.phase === "show" || v.phase === "end") && v.show && v.show.hand === v.handNo) {
        out.push(ctx.panel("", showBox(v, ctx)));
        return out;
      }
      // the felt: starter and crib on the side, the count and its cards in the middle
      const felt = ctx.el("div", "crib-felt");
      const side = ctx.el("div", "crib-side");
      const st = ctx.el("div", "crib-pile");
      st.append(v.starter ? ctx.card(v.starter, { small: true }) : ctx.back({ small: true }), ctx.el("small", "", T("Starter", "Стартовая карта")));
      const cr = ctx.el("div", "crib-pile");
      const backs = ctx.el("div", "crib-backs");
      if (v.cribCount) for (let i = 0; i < Math.min(4, v.cribCount); i++) backs.append(ctx.back({ small: true }));
      else backs.append(ctx.el("div", "crib-empty"));
      cr.append(backs, ctx.el("small", "", v.dealer === ctx.me ? T("Your crib", "Ваш крибб") : T("Crib · " + ctx.name(v.dealer), "Крибб · " + ctx.name(v.dealer))));
      side.append(st, cr);
      const play = ctx.el("div", "crib-play");
      const cnt = ctx.el("div", "crib-count");
      cnt.setAttribute("aria-live", "polite");
      cnt.append(ctx.el("small", "", T("Count", "Сумма")), ctx.el("b", "", v.phase === "peg" ? String(v.count) : "–"));
      const seq = ctx.el("div", "crib-seq");
      (v.seq || []).forEach((c, i) => {
        const e = ctx.card(c, { small: true, title: ctx.name(v.seqBy[i]) });
        e.style.setProperty("--who", COLORS[Math.max(0, v.seqBy[i])]);
        seq.append(e);
      });
      play.append(cnt, seq);
      felt.append(side, play);
      out.push(felt);
      return out;
    },
    hand(v, ctx) {
      const T = ctx.T,
        wrap = ctx.el("div", "crib-hand"),
        row = ctx.el("div", "crib-hand-cards"),
        mine = v.actor === ctx.me;
      const hand = v.hand.slice().sort((a, b) => ((a.v + 1) % 13) - ((b.v + 1) % 13) || a.s.localeCompare(b.s));
      for (const id of [...ctx.select]) if (!hand.some((c) => c.id === id)) ctx.select.delete(id);
      if (v.phase === "discard" && mine) {
        for (const c of hand) row.append(ctx.card(c, { onClick: () => ctx.toggle(c.id, need(v)), legal: true, chosen: ctx.select.has(c.id) }));
      } else if (v.phase === "peg" && mine) {
        for (const c of hand) {
          const a = ctx.acts((x) => x.type === "play" && x.id === c.id)[0];
          row.append(ctx.card(c, a ? { onClick: (e) => (ctx.react(e), ctx.doMove(a)), legal: true } : { disabled: true, onClick: () => {} }));
        }
      } else for (const c of hand) row.append(ctx.card(c));
      wrap.append(row);
      if ((v.phase === "peg" || v.phase === "show") && v.kept && v.kept.length && hand.length < v.kept.length) {
        const k = ctx.el("div", "crib-kept");
        k.append(ctx.el("small", "", T("Your cards this hand", "Ваши карты в этой раздаче")));
        v.kept.forEach((c) => k.append(ctx.card(c, { small: true })));
        wrap.append(k);
      }
      return wrap;
    },
    actions(v, ctx) {
      const T = ctx.T,
        out = [];
      const btn = (text, a, cls = "primary") => {
        const b = ctx.button(text, () => {
          ctx.select.clear();
          ctx.doMove(a);
        }, cls);
        b.disabled = ctx.pending;
        b.dataset.cribAction = a.type;
        return b;
      };
      if (v.phase === "show" && ctx.can("next")) return [btn(T("Next hand", "Следующая раздача") + " ▶", { type: "next" })];
      if (v.actor !== ctx.me) return out;
      if (v.phase === "discard") {
        const k = need(v),
          ids = [...ctx.select].sort((a, b) => a - b);
        const a = k === 1 ? { type: "discard", id: ids[0] } : { type: "discard", id: ids[0], pair: ids[1] };
        const own = v.dealer === ctx.me;
        const text = own
          ? k === 1
            ? T("Send 1 card to your crib", "Отправить 1 карту в свой крибб")
            : T("Send 2 cards to your crib", "Отправить 2 карты в свой крибб")
          : k === 1
            ? T("Send 1 card to the crib", "Отправить 1 карту в крибб")
            : T("Send 2 cards to the crib", "Отправить 2 карты в крибб");
        const b = btn(text, a);
        b.disabled = ctx.pending || ids.length !== k;
        out.push(b);
      }
      if (v.phase === "cut" && ctx.can("cut")) out.push(btn(T("Cut the deck", "Снять колоду"), { type: "cut" }));
      if (v.phase === "peg" && ctx.can("go")) out.push(btn(T("Go", "Пас"), { type: "go" }));
      return out;
    },
    result(v, ctx) {
      const T = ctx.T,
        f = v.final,
        box = ctx.el("div", "crib-final");
      if (!f) {
        if (v.result) box.append(ctx.el("div", "crib-final-title", v.result.winner === ctx.me ? T("You win!", "Вы победили!") : v.result.winner === null ? T("It’s a draw", "Ничья") : T("Winner: " + ctx.name(v.result.winner), "Победитель: " + ctx.name(v.result.winner))));
        return box;
      }
      box.append(ctx.el("div", "crib-final-title", f.winner === ctx.me ? T("You win!", "Вы победили!") : T("Winner: " + ctx.name(f.winner), "Победитель: " + ctx.name(f.winner))));
      if (f.skunk) box.append(ctx.el("div", "crib-skunk", f.skunk === "double" ? T("Double skunk!", "Двойной скунс!") : T("Skunk!", "Скунс!")));
      const names = Array.from({ length: v.n }, (_, i) => ctx.name(i));
      const h = v.history || [];
      const peg = names.map((_, p) => h.reduce((t, x) => t + (x.peg[p] || 0), 0));
      box.append(
        ctx.scores({
          head: ["", ...names],
          rows: [
            [T("Pegging", "Розыгрыш"), ...peg.map(String)],
            [T("Hands and crib", "Руки и крибб"), ...f.score.map((x, p) => String(x - peg[p]))],
            [T("Best hand", "Лучшая рука"), ...((v.stats && v.stats.best) || []).map(String)],
          ],
          foot: [T("Total", "Итого"), ...f.score.map(String)],
          cls: "crib-final-table",
        }),
      );
      box.append(ctx.el("small", "quiet", T("Hands played: ", "Сыграно раздач: ") + f.hands));
      return box;
    },
  };
  const P = (root.CUPartyGames = root.CUPartyGames || { ui: {} });
  P.ui = P.ui || {};
  P.ui.cribbage = ui;
})(typeof window === "undefined" ? globalThis : window);

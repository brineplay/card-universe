/* Card Universe 7.2 — Egyptian Ratscrew table for party.html (UI plugin, see party.js "7.2 game modules").
   Real time and phone first: the centre pile is one big slap target, your face-down stack flips your card, and a
   large Slap button sits under the thumb. Keyboard: Space or S slaps, F or Enter flips (or collects). A banner says
   who won the last pile and why; a slap that came too late says so. Styles are injected once. */
(function (root) {
  "use strict";
  const lib = () => (root.CURatscrew && root.CURatscrew.lib) || null;
  const FACE = { J: ["Jack", "Валет"], Q: ["Queen", "Дама"], K: ["King", "Король"], A: ["Ace", "Туз"] };
  const CSS = `
.party-app .rs-table{display:flex;flex-direction:column;align-items:center;gap:10px;width:100%}
.party-app .rs-banner{min-height:24px;font-size:13px;font-weight:800;text-align:center;color:#f2d48b;padding:3px 12px;border-radius:14px;background:#0b1a1399;border:1px solid #d7b96a33;max-width:100%}
.party-app .rs-banner.bad{color:#ffb4b4;border-color:#ff8f8f55}
.party-app .rs-banner.good{color:#a7f0c1;border-color:#7fd3a055}
.party-app .rs-challenge{display:flex;align-items:center;gap:8px;font-size:12.5px;font-weight:800;color:#1c2a21;background:#f2d48b;border-radius:16px;padding:4px 12px}
.party-app .rs-chances{display:inline-flex;gap:3px}
.party-app .rs-chances i{width:9px;height:9px;border-radius:50%;background:#1c2a21;display:inline-block}
.party-app .rs-chances i.used{background:#1c2a2133}
.party-app .rs-pile{position:relative;width:min(240px,64vw);height:200px;border-radius:22px;border:2px dashed #d7b96a55;background:radial-gradient(circle at 50% 45%,#ffffff12,transparent 70%);display:grid;place-items:center;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;user-select:none}
.party-app .rs-pile:focus-visible{outline:3px solid #88dbfd;outline-offset:3px}
.party-app .rs-pile.can{border-color:#f2d48b99}
.party-app .rs-pile.off{cursor:default;opacity:.85}
.party-app .rs-pile .fcard{position:absolute;width:84px;height:122px;pointer-events:none;transition:transform .12s}
.party-app .rs-pile .fcard .rank{font-size:30px}.party-app .rs-pile .fcard .pip{font-size:26px}
.party-app .rs-pile .rs-count{position:absolute;right:8px;top:8px;min-width:26px;height:26px;border-radius:13px;background:#101522;color:#fff;font-size:12px;font-weight:800;display:grid;place-items:center;border:1px solid #ffffff50;z-index:9}
.party-app .rs-pile .rs-empty{color:#c9d5c6;font-size:12.5px;text-align:center;padding:0 16px}
.party-app .rs-pile.hit{animation:rs-hit .28s ease-out}
@keyframes rs-hit{0%{transform:scale(1)}40%{transform:scale(.94)}100%{transform:scale(1)}}
.party-app .rs-hand{display:flex;align-items:center;gap:14px;width:100%;justify-content:center;flex-wrap:wrap}
.party-app .rs-stack{position:relative;display:flex;flex-direction:column;align-items:center;gap:4px}
.party-app .rs-stack .fcard{width:70px;height:102px}
.party-app .rs-stack .fcard+.fcard{position:absolute;top:-3px;left:3px}
.party-app .rs-stack small{font-size:12px;font-weight:800;color:#dfe7dc}
.party-app .rs-tip{font-size:12px;color:#c9d5c6;max-width:260px;text-align:center}
.party-app .rs-slap{font-size:22px;font-weight:900;letter-spacing:1px;min-height:64px;min-width:160px;border-radius:18px;background:linear-gradient(180deg,#e0475f,#b0233b);color:#fff;border:2px solid #ffffff55;box-shadow:0 6px 18px #0007;touch-action:manipulation}
.party-app .rs-slap:active{transform:scale(.96)}
.party-app .rs-late{color:#ffb4b4;font-weight:800;font-size:13px}
.party-app .rs-sheet{display:flex;flex-direction:column;gap:8px;align-items:center}
.party-app .rs-sheet-title{font-size:18px;font-weight:900;color:#f2d48b;text-align:center}
.party-app .rs-out{color:#ffb4b4;font-weight:800}
.party-app .rs-keys{font-size:11px;color:#9fb3a6}
.party-app:has(.rs-hand) .hand-layout-bar,.party-app:has(.rs-hand) .hand-layout-note{display:none}
@media(max-width:600px){.party-app .rs-pile{height:180px}.party-app .rs-pile .fcard{width:76px;height:110px}.party-app .rs-keys{display:none}}
@media(prefers-reduced-motion:reduce){.party-app .rs-pile.hit{animation:none}.party-app .rs-pile .fcard{transition:none}}
`;
  function css() {
    if (!root.document || root.document.getElementById("rs-ui-css")) return;
    const st = root.document.createElement("style");
    st.id = "rs-ui-css";
    st.textContent = CSS;
    root.document.head.append(st);
  }
  // Keyboard play on computers: the latest table is kept here.
  let cur = null;
  function keys() {
    if (!root.document || root.__rsKeys) return;
    root.__rsKeys = true;
    root.document.addEventListener("keydown", (e) => {
      if (!cur || !cur.ctx || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (!root.document.querySelector(".rs-table")) return;
      const { ctx } = cur;
      const k = e.key.toLowerCase();
      if ((k === " " || k === "s") && ctx.can("slap")) {
        e.preventDefault();
        slap(ctx);
      } else if ((k === "f" || k === "enter") && (ctx.can("flip") || ctx.can("collect"))) {
        e.preventDefault();
        ctx.doMove({ type: ctx.can("collect") ? "collect" : "flip" });
      }
    });
  }
  function slap(ctx, node) {
    const p = root.document && root.document.querySelector(".rs-pile");
    if (p) {
      p.classList.remove("hit");
      void p.offsetWidth;
      p.classList.add("hit");
    }
    if (node) ctx.react(node);
    ctx.doMove({ type: "slap" });
  }
  const fill = (x, a) => String(x).replace(/\{(\d+)\}/g, (m, i) => (a[+i] === undefined ? "" : a[+i]));
  // A whole sentence with numbers or names as one translation key ("{0} collected {1} cards"), Russian inline.
  const F = (ctx, en, ru, ...a) => ctx.T(fill(en, a), fill(ru, a));
  function banner(v, ctx) {
    const T = ctx.T;
    const s = v.lastSlap,
      w = v.lastWon,
      me = (p) => p === ctx.me;
    // the newest event first: a slap, or a pile collected after a challenge
    if (s && (!w || s.rev >= w.rev)) {
      if (s.ok) {
        const dbl = s.why === "double";
        if (me(s.p)) return ["good", dbl ? F(ctx, "You slapped a double and won {0} cards", "Вы прихлопнули пару и забрали {0} карт", s.count) : F(ctx, "You slapped a sandwich and won {0} cards", "Вы прихлопнули сэндвич и забрали {0} карт", s.count)];
        return ["good", dbl ? F(ctx, "{0} slapped a double and won {1} cards", "{0}: пара! Забрано карт: {1}", ctx.name(s.p), s.count) : F(ctx, "{0} slapped a sandwich and won {1} cards", "{0}: сэндвич! Забрано карт: {1}", ctx.name(s.p), s.count)];
      }
      if (s.out) return ["bad", me(s.p) ? T("Wrong slap with no cards: you are out", "Неверный шлепок без карт: вы выбываете") : F(ctx, "{0} slapped wrong with no cards and is out", "{0}: неверный шлепок без карт, выбывает", ctx.name(s.p))];
      return ["bad", me(s.p) ? T("Wrong slap! Your top card went under the pile", "Неверный шлепок! Ваша верхняя карта ушла под стопку") : F(ctx, "{0} slapped wrong and lost a card", "{0}: неверный шлепок, минус карта", ctx.name(s.p))];
    }
    if (w) return ["", me(w.p) ? F(ctx, "You collected {0} cards", "Вы забрали {0} карт", w.count) : F(ctx, "{0} collected {1} cards", "{0}: забрано карт: {1}", ctx.name(w.p), w.count)];
    return ["", T("Flip in turn. Slap doubles and sandwiches!", "Открывайте по очереди. Хлопайте пары и сэндвичи!")];
  }
  const ui = {
    meta(v, ctx) {
      return F(ctx, "Pile {0}", "Стопка {0}", v.pileCount) + " · " + F(ctx, "Flips {0}", "Ходов {0}", v.flips);
    },
    seat(v, i, ctx) {
      if (v.out[i]) return ctx.el("small", "rs-out", ctx.T("Out", "Выбыл"));
      if (!v.counts[i] && v.phase !== "end") return ctx.el("small", "rs-out", ctx.T("No cards: slap to get back in", "Нет карт: хлопните, чтобы вернуться"));
      return null;
    },
    status(v, ctx) {
      const T = ctx.T;
      if (v.phase === "end") return T("Match over", "Матч окончен");
      if (v.phase === "collect") return v.collector === ctx.me ? T("The pile is yours: collect it!", "Стопка ваша: заберите её!") : F(ctx, "{0} wins the challenge", "{0} выигрывает вызов", ctx.name(v.collector));
      if (v.actor === ctx.me) return v.challenge ? F(ctx, "Answer the {0}: {1} chances left", "Ответьте на вызов ({0}): попыток {1}", T(...FACE[v.challenge.face]).toLowerCase(), v.challenge.left) : T("Your turn: flip a card", "Ваш ход: откройте карту");
      return F(ctx, "Flipping: {0}", "Открывает: {0}", ctx.name(v.actor));
    },
    board(v, ctx) {
      css();
      keys();
      cur = { v, ctx };
      const T = ctx.T;
      const box = ctx.el("div", "rs-table");
      const [kind, text] = banner(v, ctx);
      const b = ctx.el("div", "rs-banner" + (kind ? " " + kind : ""), text);
      b.setAttribute("role", "status");
      b.setAttribute("aria-live", "polite");
      box.append(b);
      if (v.challenge && v.phase !== "end") {
        const ch = ctx.el("div", "rs-challenge");
        ch.append(ctx.el("span", "", T(...FACE[v.challenge.face]) + " · " + (v.challenge.by === ctx.me ? T("You", "Вы") : ctx.name(v.challenge.by))));
        const dots = ctx.el("span", "rs-chances");
        const total = (lib() && lib().CHANCES[v.challenge.face]) || v.challenge.left;
        for (let i = 0; i < total; i++) dots.append(ctx.el("i", i < total - v.challenge.left ? "used" : ""));
        dots.title = F(ctx, "Chances left: {0}", "Осталось попыток: {0}", v.challenge.left);
        ch.append(dots);
        box.append(ch);
      }
      const can = ctx.can("slap");
      const pile = ctx.el("div", "rs-pile" + (can ? " can" : " off"));
      pile.tabIndex = can ? 0 : -1;
      pile.setAttribute("role", "button");
      pile.setAttribute("aria-label", F(ctx, "Slap the pile ({0})", "Хлопнуть по стопке ({0})", v.pileCount));
      const cards = v.pile || [];
      if (!cards.length) pile.append(ctx.el("span", "rs-empty", T("The pile is empty", "Стопка пуста")));
      cards.forEach((c, i) => {
        const e = ctx.card(c, {});
        const k = cards.length - 1 - i; // 0 = top
        e.style.transform = `translate(${(i - (cards.length - 1) / 2) * 16}px, ${-k * 2}px) rotate(${[-8, 5, -3, 0][4 - cards.length + i] || 0}deg)`;
        e.style.zIndex = String(i + 1);
        e.setAttribute("aria-hidden", "true");
        pile.append(e);
      });
      if (v.pileCount) pile.append(ctx.el("span", "rs-count", String(v.pileCount)));
      if (can) {
        pile.addEventListener("pointerdown", (e) => {
          if (e.button !== undefined && e.button > 0) return;
          e.preventDefault();
          slap(ctx, pile);
        });
        pile.onkeydown = (e) => {
          if (e.key === "Enter" || e.key === " ") e.preventDefault(), slap(ctx, pile);
        };
      }
      box.append(pile);
      if (ctx.late) box.append(ctx.el("div", "rs-late", T("Too late!", "Поздно!")));
      return box;
    },
    hand(v, ctx) {
      const T = ctx.T;
      const w = ctx.el("div", "rs-hand");
      if (v.phase === "end") return w;
      const mineCount = v.counts[ctx.me] || 0;
      const st = ctx.el("div", "rs-stack");
      const go = ctx.can("collect") ? "collect" : ctx.can("flip") ? "flip" : "";
      if (mineCount) {
        if (mineCount > 1) st.append(ctx.back({}));
        st.append(
          ctx.back(
            go
              ? { onClick: (e) => (ctx.react(e), ctx.doMove({ type: go })), legal: true, title: go === "flip" ? T("Flip your top card", "Открыть верхнюю карту") : T("Collect the pile", "Забрать стопку") }
              : {},
          ),
        );
      }
      st.append(ctx.el("small", "", F(ctx, "Your cards: {0}", "Ваши карты: {0}", mineCount)));
      w.append(st);
      const tip = v.out[ctx.me]
        ? T("You are out. Watch the others finish.", "Вы выбыли. Досмотрите игру.")
        : !mineCount
          ? T("No cards left: slap a double or a sandwich to get back in.", "Карт нет: хлопните пару или сэндвич, чтобы вернуться.")
          : T("Tap your stack to flip. Tap the pile to slap.", "Нажмите на свою колоду, чтобы открыть карту. Нажмите на стопку, чтобы хлопнуть.");
      w.append(ctx.el("small", "rs-tip", tip));
      return w;
    },
    actions(v, ctx) {
      const T = ctx.T,
        out = [];
      if (v.phase === "end") return out;
      if (ctx.can("slap")) {
        const b = ctx.button(T("SLAP!", "ХЛОП!"), () => {}, "rs-slap");
        b.dataset.rsAction = "slap";
        b.addEventListener("pointerdown", (e) => {
          if (e.button !== undefined && e.button > 0) return;
          e.preventDefault();
          slap(ctx, b);
        });
        b.onclick = (e) => {
          // keyboard activation (pointer presses already slapped on pointerdown)
          if (e.detail === 0) slap(ctx, b);
        };
        out.push(b);
      }
      if (ctx.can("collect")) {
        const b = ctx.button(T("Collect the pile", "Забрать стопку"), (e) => (ctx.react(e.currentTarget), ctx.doMove({ type: "collect" })), "primary");
        b.dataset.rsAction = "collect";
        out.push(b);
      } else if (ctx.can("flip")) {
        const b = ctx.button(T("Flip", "Открыть"), (e) => (ctx.react(e.currentTarget), ctx.doMove({ type: "flip" })), "primary");
        b.dataset.rsAction = "flip";
        out.push(b);
      }
      out.push(ctx.el("small", "rs-keys", T("Keys: Space slaps · F flips", "Клавиши: пробел — хлопнуть · F — открыть")));
      return out;
    },
    result(v, ctx) {
      const T = ctx.T;
      const box = ctx.el("div", "rs-sheet");
      const won = v.winners.includes(ctx.me);
      box.append(ctx.el("div", "rs-sheet-title", won ? T("You won every card!", "Все карты ваши!") : v.winners.length ? F(ctx, "{0} wins the match", "{0} выигрывает матч", ctx.name(v.winners[0])) : T("Match over", "Матч окончен")));
      if (v.reason === "limit") box.append(ctx.el("small", "quiet", T("The flip limit was reached: most cards wins.", "Достигнут предел ходов: побеждает тот, у кого больше карт.")));
      const st = v.stats;
      if (st) {
        const n = v.counts.length;
        box.append(
          ctx.scores({
            head: ["", ...Array.from({ length: n }, (_, i) => (i === ctx.me ? T("You", "Вы") : ctx.name(i)))],
            rows: [
              [T("Good slaps", "Верные шлепки"), ...st.slaps.map(String)],
              [T("Wrong slaps", "Неверные шлепки"), ...st.misses.map(String)],
              [T("Piles won", "Выиграно стопок"), ...st.piles.map(String)],
              [T("Challenges won", "Выиграно вызовов"), ...st.challenges.map(String)],
            ],
            foot: [T("Cards", "Карты"), ...v.counts.map(String)],
          }),
        );
      }
      return box;
    },
  };
  const P = (root.CUPartyGames = root.CUPartyGames || { ui: {} });
  P.ui = P.ui || {};
  P.ui.ratscrew = ui;
})(typeof window === "undefined" ? globalThis : window);

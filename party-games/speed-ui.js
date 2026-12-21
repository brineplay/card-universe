/* Card Universe 7.2 — Speed table for party.html (UI plugin, real-time; see party.js "7.2 game modules").
   The opponent's cards at the top, then the side piles and the two center piles, then your five cards. Tap a card:
   if it fits one pile it is played at once; if it fits both, tap the pile you want (both glow). When nobody can
   play, new center cards are turned over by themselves after a moment (or tap "No moves — flip!"). A card that lands
   too late on a pile someone just changed shows "Too late!". Styles are scoped to .speed-*. */
(function (root) {
  "use strict";
  const CSS = `
.party-app .speed-opp{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.party-app .speed-opp-cards{display:flex;padding-left:16px;min-height:60px;align-items:center}
.party-app .speed-opp-cards .fcard{margin-left:-16px}
.party-app .speed-left{display:flex;gap:12px;font-size:12px;color:#d1e2d7}
.party-app .speed-left b{display:block;font-size:22px;color:#e9cc89;font-variant-numeric:tabular-nums;text-align:center}
.party-app .speed-left .me b{color:#9fe0b4}
.party-app .speed-center{display:grid;grid-template-columns:auto 1fr 1fr auto;gap:10px;align-items:center;justify-items:center;padding:6px 0}
.party-app .speed-side{display:flex;flex-direction:column;align-items:center;gap:3px;font-size:10px;color:#cfe0d6}
.party-app .speed-pile{display:flex;flex-direction:column;align-items:center;gap:4px;border-radius:12px;padding:6px;border:2px solid transparent;transition:border-color .15s,background .15s;background:#0a171166;min-width:84px}
.party-app .speed-pile.target{border-color:#f2d48b;background:#f2d48b22;cursor:pointer}
.party-app .speed-pile.hit{animation:speed-hit .3s ease}
.party-app .speed-pile small{font-size:10px;color:#cfe0d6}
.party-app .speed-pile .fcard{width:72px;height:108px}
@keyframes speed-hit{from{transform:scale(1.08)}to{transform:none}}
.party-app .speed-banner{text-align:center;font-weight:800;font-size:14px;color:#1d1608;background:#e9cc89;border-radius:999px;padding:5px 14px;align-self:center;max-width:100%;overflow-wrap:anywhere}
.party-app .speed-banner.late{background:#ffb3b3}
.party-app .speed-hand{display:flex;flex-direction:column;gap:6px;width:100%;align-items:center}
.party-app .speed-hand-cards{display:flex;gap:6px;justify-content:center;flex-wrap:nowrap;max-width:100%}
.party-app .speed-mine{padding:4px 0 2px}
.party-app .speed-mine .fcard{flex:0 1 auto;min-width:0}
.party-app .speed-empty{width:40px;height:60px;border:1px dashed #ffffff40;border-radius:6px}
.party-app .speed-pile .speed-empty{width:72px;height:108px}
.party-app .speed-draw{font-size:11px;color:#b9c9bc}
.party-app .speed-final{display:grid;gap:10px;text-align:center}
.party-app .speed-final-title{font-size:20px;font-weight:800;color:#e9cc89}
@media(max-width:600px){.party-app .speed-mine{gap:4px}.party-app .speed-mine .fcard{width:62px;height:94px}.party-app .speed-opp-cards .fcard{width:30px!important;height:45px!important}.party-app .speed-opp-cards{min-height:45px}.party-app .speed-center{gap:6px}.party-app .speed-pile{min-width:66px;padding:4px}.party-app .speed-pile .fcard{width:60px;height:90px}.party-app .speed-left b{font-size:19px}}
`;
  function style() {
    if (!root.document || root.document.getElementById("speedStyle")) return;
    const s = root.document.createElement("style");
    s.id = "speedStyle";
    s.textContent = CSS;
    root.document.head.append(s);
  }
  // Nobody can play: send our agreement to turn new cards after a short pause (once per state).
  function autoFlip(v, ctx) {
    if (!ctx.can("flip") || ctx.data.flipRev === v.rev) return;
    ctx.data.flipRev = v.rev;
    const rev = v.rev;
    setTimeout(() => {
      if (ctx.data.flipRev === rev && ctx.data.lastRev === rev) ctx.doMove({ type: "flip" });
    }, 900);
  }
  function play(ctx, a) {
    ctx.select.clear();
    ctx.data.hit = a.target;
    ctx.doMove(a);
  }
  // Your five cards, drawn inside the table right under the piles so both fit on a phone screen.
  function mine(v, ctx) {
    const row = ctx.el("div", "speed-hand-cards speed-mine");
    const sel = [...ctx.select][0];
    for (const c of v.hand) {
      const acts = ctx.acts((x) => x.type === "play" && x.id === c.id);
      const can = acts.length > 0;
      // one pile: play at once; two piles: choose the pile (a second tap plays on the left one)
      const onClick = () => {
        if (!can) return;
        if (acts.length === 1 || sel === c.id) return play(ctx, acts[0]);
        ctx.toggle(c.id, 1);
      };
      row.append(ctx.card(c, { onClick, legal: can, chosen: sel === c.id, disabled: !can }));
    }
    if (!v.hand.length) row.append(ctx.el("small", "quiet", "—"));
    return row;
  }
  const ui = {
    meta(v, ctx) {
      return ctx.T("Cards played: ", "Сыграно карт: ") + v.plays[ctx.me] + " · " + ctx.T("Center piles turned: ", "Новых карт в центре: ") + v.flips;
    },
    seat(v, i, ctx) {
      return v.phase === "play" && v.stuck && v.ready[i] ? ctx.el("small", "quiet", ctx.T("Ready", "Готов")) : null;
    },
    status(v, ctx) {
      const T = ctx.T;
      if (v.phase === "end") {
        if (!v.winners.length) return T("It’s a draw", "Ничья");
        return v.winners[0] === ctx.me ? T("You win!", "Вы победили!") : T("Winner: " + ctx.name(v.winners[0]), "Победитель: " + ctx.name(v.winners[0]));
      }
      if (v.stuck) return T("Nobody can play — turning new cards", "Ходов нет — открываем новые карты");
      if (!ctx.legal.length) return T("No card fits — watch the piles", "Ни одна карта не подходит — следите за стопками");
      // 7.4 custom games: the hint follows the house rules (king and ace connecting, same rank playing).
      const r = v.rules || {},
        wrap = r.wrap !== false;
      if (r.same)
        return T("Speed!", "Быстрее!") + " · " + (wrap ? T("Play a card one higher, lower or the same — ace and king connect", "Кладите карту на одну выше, ниже или такую же — туз и король соседние") : T("Play a card one higher, lower or the same — ace and king don’t connect", "Кладите карту на одну выше, ниже или такую же — туз и король не соседние"));
      if (!wrap) return T("Speed!", "Быстрее!") + " · " + T("Play any card one higher or lower — ace and king don’t connect", "Кладите карту на одну выше или ниже — туз и король не соседние");
      return T("Speed!", "Быстрее!") + " · " + T("Play any card one higher or lower — ace and king connect", "Кладите карту на одну выше или ниже — туз и король соседние");
    },
    board(v, ctx) {
      style();
      const T = ctx.T,
        out = [],
        me = ctx.me,
        opp = 1 - me;
      ctx.data.lastRev = v.rev;
      // opponent: hand backs and the race score
      const top = ctx.el("div", "speed-opp");
      const backs = ctx.el("div", "speed-opp-cards");
      for (let i = 0; i < v.oppHand; i++) backs.append(ctx.back({ small: true }));
      const left = ctx.el("div", "speed-left");
      const lm = ctx.el("div", "me"),
        lo = ctx.el("div");
      lm.append(ctx.el("b", "", String(v.left[me])), ctx.el("span", "", T("You", "Вы")));
      lo.append(ctx.el("b", "", String(v.left[opp])), ctx.el("span", "", ctx.name(opp)));
      left.title = T("Cards left", "Осталось карт");
      left.append(lm, lo);
      top.append(backs, left);
      out.push(top);
      // the piles: side piles outside, center piles inside
      const sel = [...ctx.select][0],
        selCard = v.hand.find((c) => c.id === sel) || null;
      if (sel !== undefined && !selCard) ctx.select.clear();
      const center = ctx.el("div", "speed-center");
      const side = (i) => {
        const d = ctx.el("div", "speed-side");
        d.append(v.side[i] ? ctx.back({ small: true }) : ctx.el("div", "speed-empty"), ctx.el("span", "", String(v.side[i])));
        return d;
      };
      const pile = (i) => {
        const a = selCard && ctx.acts((x) => x.type === "play" && x.id === selCard.id && x.target === i)[0];
        const d = ctx.el("div", "speed-pile" + (a ? " target" : "") + (ctx.data.hit === i ? " hit" : ""));
        d.dataset.pile = i;
        const t = v.tops[i];
        d.append(t ? ctx.card(t, a ? { onClick: () => play(ctx, a), legal: true } : {}) : ctx.el("div", "speed-empty"), ctx.el("small", "", i === 0 ? T("Left pile", "Левая стопка") : T("Right pile", "Правая стопка")));
        if (a) d.onclick = (e) => {
          if (e.target === d) play(ctx, a);
        };
        return d;
      };
      center.append(side(0), pile(0), pile(1), side(1));
      ctx.data.hit = -1;
      out.push(center, mine(v, ctx));
      if (ctx.late) out.push(ctx.el("div", "speed-banner late", T("Too late!", "Не успели!")));
      else if (v.stuck && v.phase === "play") out.push(ctx.el("div", "speed-banner", T("No moves — flip!", "Ходов нет — переворачиваем!")));
      if (v.phase === "play") autoFlip(v, ctx);
      return out;
    },
    hand(v, ctx) {
      const T = ctx.T,
        wrap = ctx.el("div", "speed-hand");
      wrap.append(ctx.el("small", "speed-draw", T("Your pile: ", "Ваша колода: ") + v.draw));
      if ([...ctx.select].length) wrap.append(ctx.el("small", "quiet", T("Tap a pile to play your card", "Нажмите на стопку, чтобы положить карту")));
      return wrap;
    },
    actions(v, ctx) {
      if (!ctx.can("flip")) return [];
      const b = ctx.button(ctx.T("No moves — flip!", "Ходов нет — переворачиваем!"), () => ctx.doMove({ type: "flip" }), "primary");
      b.dataset.speedAction = "flip";
      return [b];
    },
    result(v, ctx) {
      const T = ctx.T,
        box = ctx.el("div", "speed-final");
      const head = !v.winners.length ? T("It’s a draw", "Ничья") : v.winners[0] === ctx.me ? T("You win!", "Вы победили!") : T("Winner: " + ctx.name(v.winners[0]), "Победитель: " + ctx.name(v.winners[0]));
      box.append(ctx.el("div", "speed-final-title", head));
      const names = [ctx.name(0), ctx.name(1)];
      box.append(
        ctx.scores({
          head: ["", ...names],
          rows: [
            [T("Cards played", "Сыграно карт"), ...v.plays.map(String)],
            [T("Cards left", "Осталось карт"), ...v.left.map(String)],
          ],
          cls: "speed-final-table",
        }),
      );
      box.append(ctx.el("small", "quiet", T("Center piles turned: ", "Новых карт в центре: ") + v.flips));
      return box;
    },
  };
  const P = (root.CUPartyGames = root.CUPartyGames || { ui: {} });
  P.ui = P.ui || {};
  P.ui.speed = ui;
})(typeof window === "undefined" ? globalThis : window);

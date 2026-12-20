/* Dev-only toy real-time game for tests ("Snap Race"): every round a card is shown and every seat may grab it at
   once; the first grab (as the host orders them) scores, later grabs made against the same state are refused.
   First to 5 wins. Not shipped: dev/games-check.cjs uses it in Node, and the Playwright checks append it to
   party-engine.js so it registers like any module (it also brings its UI plugin). */
(function (root) {
  "use strict";
  const E = root.PartyEngine || (typeof require === "function" ? require("../party-engine.js") : null);
  const mod = {
    id: "race",
    name: "Snap Race",
    nameRu: "Гонка",
    realtime: true,
    compatible: (n) => n >= 2 && n <= 4,
    create(n, H) {
      const deck = H.deck52();
      return { kind: "race", h: Array.from({ length: n }, () => []), deck, discard: [deck.pop()], actor: -1, phase: "play", round: 1, target: 5, points: Array(n).fill(0), log: [], winners: [] };
    },
    legal: (s) => (s.phase === "play" ? [{ type: "grab" }] : []),
    apply(s, p) {
      s.points[p]++;
      s.log.push({ round: s.round, p, rev: s.rev });
      if (s.points[p] >= s.target) {
        s.phase = "end";
        s.winners = [p];
        s.actor = -1;
        return;
      }
      s.round++;
      s.discard.push(s.deck.pop() || s.discard[0]);
    },
    view: (s) => ({ points: s.points.slice(), round: s.round, top: s.discard.slice(-1), log: s.log.slice(-6), goal: s.target }),
    bot: (s, p, legal) => legal[0],
  };
  if (E && !(E.module && E.module("race"))) E.register(mod);
  const P = (root.CUPartyGames = root.CUPartyGames || { ui: {} });
  P.ui = P.ui || {};
  P.ui.race = {
    meta: (v, ctx) => "Round " + v.round + " · first to " + v.goal,
    board(v, ctx) {
      const c = ctx.card(v.top[0], { onClick: (e) => (ctx.react(e), ctx.doMove({ type: "grab" })), legal: ctx.can("grab") });
      c.id = "raceCard";
      const pts = ctx.el("div", "cu-gm-bids", v.points.map((n, i) => ctx.name(i) + " " + n).join(" · "));
      pts.id = "racePoints";
      return [ctx.panel("Grab the card first!", c), pts, ctx.late ? ctx.el("small", "quiet", "Too late!") : null];
    },
    hand: (v, ctx) => ctx.el("small", "quiet", "Tap the card on the table as fast as you can."),
    status: (v, ctx) => (v.phase === "end" ? "Race over" : "Grab!"),
  };
  if (typeof module !== "undefined" && module.exports) module.exports = mod;
})(typeof window === "undefined" ? globalThis : window);

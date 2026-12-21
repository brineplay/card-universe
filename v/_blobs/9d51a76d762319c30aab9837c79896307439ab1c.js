/* Card Universe 7.2 — Canasta table for party.html (UI plugin, see party.js "7.2 game modules").
   Phone first: the side's melds sit above the hand and take selected cards with one tap; the stock and the pile are
   tapped to draw or take; selected cards become melds with Meld, one selected card is thrown with Discard. Between
   hands a score sheet shows every side's points; the match ends on the final table. Styles are injected once. */
(function (root) {
  "use strict";
  const lib = () => (root.CUCanasta && root.CUCanasta.lib) || null;
  const label = (c) => (!c ? "" : c.r === "JK" ? "Joker" : c.r + c.s);
  const fill = (x, a) => String(x).replace(/\{(\d+)\}/g, (m, i) => (a[+i] === undefined ? "" : a[+i]));
  // A whole sentence with numbers or names as one translation key ("Hand {0}"), Russian inline.
  const F = (ctx, en, ru, ...a) => ctx.T(fill(en, a), fill(ru, a));
  const numLang = () => {
    try {
      return (root.CardLocales && root.CardLocales.get && root.CardLocales.get()) || "en";
    } catch (e) {
      return "en";
    }
  };
  const fmt = (n) => (n < 0 ? "−" : "") + Math.abs(n).toLocaleString(numLang() === "en" ? "en-US" : numLang());
  const CSS = `
.party-app .cn-scorebar{display:grid;grid-template-columns:repeat(var(--teams,2),minmax(0,1fr));gap:6px}
.party-app .cn-score{background:linear-gradient(160deg,#10241b,#0a1712);border:1px solid #d7b96a44;border-radius:12px;padding:6px 9px;min-width:0}
.party-app .cn-score.me{border-color:#e8cd85aa}
.party-app .cn-score small{display:block;font-size:11px;color:#c9d5c6;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.party-app .cn-score strong{font-size:19px;color:#f4dc9c;font-variant-numeric:tabular-nums}
.party-app .cn-score .cn-need{font-size:10px;color:#ffd9a3;white-space:normal;line-height:1.2}
.party-app .cn-track{display:block;height:4px;border-radius:4px;background:#ffffff14;overflow:hidden;margin-top:3px}.party-app .cn-track i{display:block;height:100%;background:linear-gradient(90deg,#b8913e,#f2d48b)}
.party-app .cn-side{background:#0d1d16cc;border:1px solid #d7b96a40;border-radius:14px;padding:7px 8px;display:flex;flex-direction:column;gap:5px}
.party-app .cn-side.mine{border-color:#e8cd85aa}
.party-app .cn-side-head{display:flex;align-items:center;gap:6px;font-size:11.5px;color:#ecd59a;font-weight:800;flex-wrap:wrap}
.party-app .cn-side-head .cn-r3{display:inline-flex;gap:2px}
.party-app .cn-side-head .cn-r3 b{background:#faf6ec;color:#bd2441;border-radius:4px;padding:0 3px;font-size:10px;font-family:Georgia,serif}
.party-app .cn-side-head small{margin-left:auto;color:#c9d5c6;font-weight:600}
.party-app .cn-melds{display:flex;flex-wrap:wrap;gap:8px 10px;min-height:52px;align-items:flex-start}
.party-app .cn-empty{font-size:11.5px;color:#bcd0c5;opacity:.8;align-self:center}
.party-app .cn-meld{position:relative;display:flex;border-radius:9px;padding:2px;border:1px solid transparent}
.party-app .cn-meld .fcard{width:36px;height:54px}.party-app .cn-meld .fcard .rank{font-size:15px}.party-app .cn-meld .fcard .pip{font-size:12px}.party-app .cn-meld .fcard .corner{display:none}
.party-app .cn-meld .fcard+.fcard{margin-left:-28px}
.party-app .cn-meld .cn-n{position:absolute;right:-6px;top:-7px;min-width:18px;height:18px;border-radius:9px;background:#101522;color:#fff;font-size:10.5px;font-weight:800;display:grid;place-items:center;border:1px solid #ffffff50;z-index:5}
.party-app .cn-meld.canasta{border-color:#f2d48b;background:#f2d48b1f}
.party-app .cn-meld.canasta.natural{border-color:#ff8fa3;background:#c3304b33}
.party-app .cn-meld .cn-tag{position:absolute;left:0;right:0;bottom:-8px;text-align:center;font-size:8.5px;font-weight:900;letter-spacing:.3px;color:#1c2a21;z-index:5}
.party-app .cn-meld .cn-tag span{background:#f2d48b;border-radius:6px;padding:0 4px}
.party-app .cn-meld.natural .cn-tag span{background:#ff8fa3}
.party-app .cn-meld.target{cursor:pointer;border-color:#f2d48b;animation:cu-gm-glow 1.3s ease-in-out infinite alternate}
.party-app .cn-piles{display:flex;justify-content:center;align-items:flex-end;gap:22px;padding:2px 0}
.party-app .cn-pile{display:flex;flex-direction:column;align-items:center;gap:4px;position:relative}
.party-app .cn-pile small{font-size:11px;color:#d9e2d6;text-align:center}
.party-app .cn-pile .fcard.legal{animation:cu-gm-glow 1.4s ease-in-out infinite alternate}
.party-app .cn-cards .fcard.legal{outline:1px solid #f2d48b99;outline-offset:1px}
.party-app .cn-pile-stack{position:relative}
.party-app .cn-frozen-x{position:absolute;left:50%;top:50%;width:84px;height:40px;margin:-20px 0 0 -42px;border-radius:7px;background:#faf6ec;border:1px solid #cfc8b8;transform:rotate(90deg);box-shadow:0 2px 6px #0006}
.party-app .cn-pile.frozen .fcard{outline:2px solid #8fd8ff;outline-offset:2px}
.party-app .cn-pile.blocked .fcard{outline:2px solid #ff9a9a;outline-offset:2px}
.party-app .cn-badge{font-size:10px;font-weight:800;border-radius:9px;padding:1px 7px}
.party-app .cn-badge.frozen{background:#8fd8ff;color:#0c2230}.party-app .cn-badge.blocked{background:#ff9a9a;color:#300c0c}
.party-app .cn-empty-pile{width:58px;height:88px;border:2px dashed #ffffff2a;border-radius:8px}
.party-app .cn-known{text-align:center;font-size:11px;color:#c9d5c6}
.party-app .cn-known .cn-known-cards{display:flex;justify-content:center;gap:3px;margin-top:3px;flex-wrap:wrap}
.party-app .cn-hand{width:100%;display:flex;flex-direction:column;gap:6px}
.party-app .cn-hand-info{display:flex;gap:6px;flex-wrap:wrap;align-items:center;font-size:12px}
.party-app .cn-hand-info span{font-weight:800;border-radius:20px;padding:3px 10px;background:#1d2b24;border:1px solid #ffffff22;color:#dfe7dc}
.party-app .cn-hand-info .cn-sel{background:#26425a;border-color:#88dbfd88}
.party-app .cn-cards{display:flex;flex-wrap:wrap;row-gap:10px;padding:12px 4px 4px 30px}
.party-app .cn-cards .fcard{margin-left:-30px;transition:transform .15s}
.party-app .cn-cards .fcard.cn-newrank{margin-left:-18px}
.party-app .cn-cards .fcard.chosen{transform:translateY(-12px);outline:3px solid #88dbfd;outline-offset:-2px}
.party-app .cn-cards .fcard.cn-fresh{box-shadow:0 0 0 2px #7fd3a0,0 4px 12px #0007}
.party-app .cn-cards .fcard:disabled{opacity:1;cursor:default}

.party-app .cn-why{font-size:12px;color:#ffd9a3;text-align:center}
.party-app .cn-sheet{display:flex;flex-direction:column;gap:8px;background:#0b1a13d9;border:1px solid #d7b96a66;border-radius:14px;padding:12px}
.party-app .cn-sheet-title{font-size:20px;font-weight:900;color:#f4dc9c;text-align:center}
.party-app .cn-sheet p{margin:0;text-align:center;font-weight:700}
.party-app .cn-sheet .cu-gm-foot td{color:#f4dc9c;font-weight:900}
.party-app .cn-history small{display:block;color:#c9d5c6;font-size:11px}
.party-app:has(.cn-hand) .hand-layout-bar,.party-app:has(.cn-hand) .hand-layout-note{display:none}
.party-app #friendHand:has(.cn-hand){overflow:visible}
@media(max-width:600px){.party-app .cn-cards .fcard{width:52px;height:78px;margin-left:-26px}.party-app .cn-cards .fcard.cn-newrank{margin-left:-16px}.party-app .cn-cards{padding-left:26px}.party-app .cn-cards .fcard .rank{font-size:22px}.party-app .cn-cards .fcard .pip{font-size:18px}}
@media(max-width:370px){.party-app .cn-cards .fcard{width:46px;height:70px;margin-left:-24px}.party-app .cn-cards .fcard.cn-newrank{margin-left:-15px}}
.party-app .fcard.cn-joker,.party-app .cn-cards .fcard.cn-joker{color:#6a3fb5}
.party-app .fcard.cn-joker .rank,.party-app .cn-cards .fcard.cn-joker .rank{font-size:24px}
.party-app .fcard.cn-joker .pip,.party-app .cn-cards .fcard.cn-joker .pip,.party-app .cn-meld .fcard.cn-joker .pip{font-size:11px;font-weight:900;letter-spacing:.5px;white-space:nowrap;overflow:hidden}
@media(prefers-reduced-motion:reduce){.party-app .cn-meld.target,.party-app .cn-pile .fcard.legal{animation:none}.party-app .cn-cards .fcard{transition:none}}
`;
  function css() {
    if (!root.document || root.document.getElementById("cn-ui-css")) return;
    const st = root.document.createElement("style");
    st.id = "cn-ui-css";
    st.textContent = CSS;
    root.document.head.append(st);
  }
  const teamOf = (v, p) => (v.counts.length === 4 ? p % 2 : p);
  function sideName(v, ctx, t) {
    const T = ctx.T;
    if (v.counts.length === 4) {
      const a = t,
        b = t + 2;
      if (teamOf(v, ctx.me) === t) return F(ctx, "You & {0}", "Вы и {0}", ctx.name(a === ctx.me ? b : a));
      return ctx.name(a) + " & " + ctx.name(b);
    }
    return t === ctx.me ? T("You", "Вы") : ctx.name(t);
  }
  // a joker drawn by party.js's card(): star face, its own colour
  function cardEl(ctx, c, o = {}) {
    if (c && c.r === "JK") {
      const e = ctx.card({ ...c, r: "★", s: "JK" }, { ...o, cls: ((o.cls || "") + " cn-joker").trim() });
      e.setAttribute("aria-label", "Joker");
      e.dataset.cnId = c.id;
      return e;
    }
    const e = ctx.card(c, o);
    if (c && c.id) e.dataset.cnId = c.id;
    return e;
  }
  // party.js only sends moves the engine lists in v.legal, so every button maps the player's choice to a listed move.
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  function listed(v, a) {
    const L = v.legal || [];
    if (!a) return null;
    if (a.type === "discard") {
      // two identical cards (two decks) share one listed discard
      const c = v.hand.find((x) => x.id === a.id);
      return (c && L.find((y) => y.type === "discard" && v.hand.some((d) => d.id === y.id && d.r === c.r && d.s === c.s))) || null;
    }
    return L.find((y) => same(y, a)) || null;
  }
  // Selected cards → {a: listed move, n: cards it lays down} or {why}. target: a meld of the side that was tapped.
  // A rank meld lays down every natural card of that rank (and a wild card when a new meld has only two); a wild
  // card is added to a meld one at a time.
  function selMove(v, sel, target) {
    const Lb = lib();
    if (!Lb || !sel.length) return { why: "Choose cards to meld." };
    const nat = sel.filter((c) => !Lb.isWild(c)),
      wild = sel.filter((c) => Lb.isWild(c));
    const ranks = [...new Set(nat.map((c) => c.r))];
    const count = (a) => {
      try {
        const x = Lb.expand(Lb.fromView(v), v.seat, a);
        return x ? (x.melds || []).reduce((t, m) => t + m.length, 0) + (x.adds || []).reduce((t, m) => t + m.ids.length, 0) : 0;
      } catch (e) {
        return 0;
      }
    };
    if (!v.initial[v.team]) {
      const a = listed(v, { type: "initial" });
      return a ? { a, n: count(a), first: true } : { why: check(v, { type: "meld", melds: [nat.concat(wild).map((c) => c.id)], adds: [] }) || "That move is not possible now." };
    }
    if (ranks.length > 1) return { why: "Meld one rank at a time." };
    if (ranks.length === 1) {
      const r = ranks[0];
      if (target !== undefined && v.melds[v.team][target].r !== r) return { why: "That meld is a different rank." };
      const x = { type: "meld", rank: r },
        a = listed(v, x);
      return a ? { a, n: count(a) } : { why: check(v, x) || "That move is not possible now." };
    }
    if (target === undefined) return { why: "Tap one of your melds to add the wild card." };
    const x = { type: "add", id: wild[0].id, meld: target },
      a = listed(v, x);
    return a ? { a, n: 1 } : { why: check(v, x) || "That move is not possible now." };
  }
  // Check a move against a table rebuilt from this seat's view (hidden cards are blanks).
  function check(v, a) {
    const L = lib();
    if (!L || !a) return "That move is not possible now.";
    try {
      return L.actionError(L.fromView(v), v.seat, a);
    } catch (e) {
      return "That move is not possible now.";
    }
  }
  const ui = {
    meta(v, ctx) {
      return F(ctx, "Hand {0}", "Раздача {0}", Math.max(1, v.handNo)) + " · " + F(ctx, "Stock: {0}", "Колода: {0}", v.stock) + " · " + F(ctx, "Game to {0}", "Игра до {0}", fmt(v.targetScore));
    },
    seat(v, i, ctx) {
      const out = [];
      if (v.counts.length === 4 && i !== ctx.me && teamOf(v, i) === teamOf(v, ctx.me)) out.push(ctx.el("small", "gin-dealer", ctx.T("Partner", "Партнёр")));
      return out;
    },
    status(v, ctx) {
      const T = ctx.T,
        mine = v.actor === ctx.me;
      if (v.phase === "end") return T("Match over", "Матч окончен");
      if (v.phase === "hand") return T("Hand over · Next hand when you are ready", "Раздача окончена · Следующая — когда будете готовы");
      if (!mine) return F(ctx, "Waiting for {0}", "Ожидаем: {0}", ctx.name(v.actor));
      if (v.phase === "draw") {
        if (!v.stock) return T("The stock is empty: take the pile or end the hand", "Колода пуста: возьмите сброс или закончите раздачу");
        return T("Draw from the stock or take the pile", "Возьмите карту из колоды или весь сброс");
      }
      if (!v.initial[v.team]) return F(ctx, "Meld at least {0} points, or discard", "Первая выкладка — от {0} очков, или сбросьте карту", v.minimum[v.team]);
      return T("Meld, then discard one card", "Выкладывайте, затем сбросьте одну карту");
    },
    board(v, ctx) {
      css();
      const T = ctx.T,
        out = [],
        L = lib();
      // score strip, one box per side
      const strip = ctx.el("div", "cn-scorebar");
      strip.style.setProperty("--teams", v.teams);
      for (let t = 0; t < v.teams; t++) {
        const b = ctx.el("div", "cn-score" + (t === v.team ? " me" : ""));
        const bar = ctx.el("i");
        bar.style.width = Math.max(0, Math.min(100, (v.totals[t] / v.targetScore) * 100)) + "%";
        const tr = ctx.el("span", "cn-track");
        tr.append(bar);
        b.append(ctx.el("small", "", sideName(v, ctx, t)), ctx.el("strong", "", fmt(v.totals[t])), tr);
        if (!v.initial[t] && v.phase !== "hand" && v.phase !== "end") b.append(ctx.el("small", "cn-need", F(ctx, "First meld {0}+", "Первая выкладка {0}+", v.minimum[t])));
        strip.append(b);
      }
      out.push(strip);
      if (v.phase === "hand" || (v.phase === "end" && v.result)) {
        out.push(ui.summary(v, ctx));
        return out;
      }
      const sel = [...ctx.select],
        mine = v.actor === ctx.me;
      const selCards = v.hand.filter((c) => sel.includes(c.id));
      for (let t = 0; t < v.teams; t++) if (t !== v.team) out.push(side(v, ctx, t, false, []));
      // piles
      const piles = ctx.el("div", "cn-piles");
      const st = ctx.el("div", "cn-pile");
      const canDraw = mine && ctx.can("draw");
      st.append(
        v.stock ? ctx.back(canDraw ? { onClick: (e) => (ctx.react(e), ctx.clear(), ctx.doMove({ type: "draw" })), legal: true, title: T("Draw from the stock", "Взять из колоды") } : {}) : ctx.el("div", "cn-empty-pile"),
        ctx.el("small", "", F(ctx, "Stock {0}", "Колода {0}", v.stock)),
      );
      const top = v.top[v.top.length - 1];
      const pk = mine && v.phase === "draw" ? listed(v, { type: "pickup" }) : null;
      const pkErr = pk ? "" : "x";
      const pl = ctx.el("div", "cn-pile" + (v.frozen ? " frozen" : "") + (top && v.blocked ? " blocked" : ""));
      const stack = ctx.el("div", "cn-pile-stack");
      if (v.frozen && v.pileCount > 1) stack.append(ctx.el("div", "cn-frozen-x"));
      stack.append(
        top
          ? cardEl(ctx, top, !pkErr ? { onClick: (e) => (ctx.react(e), ctx.clear(), ctx.doMove(pk)), legal: true, title: T("Take the pile", "Взять сброс") } : { title: label(top) })
          : ctx.el("div", "cn-empty-pile"),
      );
      pl.append(stack, ctx.el("small", "", F(ctx, "Pile {0}", "Сброс {0}", v.pileCount)));
      if (v.frozen) pl.append(ctx.el("span", "cn-badge frozen", T("Frozen", "Заморожен")));
      else if (top && v.blocked && L && L.isBlack3(top)) pl.append(ctx.el("span", "cn-badge blocked", T("Blocked", "Закрыт")));
      piles.append(st, pl);
      out.push(piles);
      // cards an opponent is known to hold (taken with the pile)
      const known = (v.known || []).map((k, q) => ({ k, q })).filter((x) => x.k.length && teamOf(v, x.q) !== v.team);
      if (known.length) {
        const k = ctx.el("div", "cn-known");
        for (const x of known.slice(0, 2)) {
          k.append(ctx.el("div", "", F(ctx, "{0} took with the pile:", "{0} взял(а) со сбросом:", ctx.name(x.q))));
          const r = ctx.el("div", "cn-known-cards");
          x.k.slice(0, 12).forEach((c) => r.append(cardEl(ctx, c, { small: true })));
          k.append(r);
        }
        out.push(k);
      }
      // own side's melds: tap one to add the selected cards
      const targets = [];
      if (mine && v.phase === "play" && selCards.length)
        v.melds[v.team].forEach((m, i) => {
          if (v.initial[v.team] && selMove(v, selCards, i).a) targets.push(i);
        });
      out.push(side(v, ctx, v.team, true, targets, selCards));
      if (ctx.data.why && ctx.data.why.rev === v.rev) out.push(ctx.el("small", "cn-why", ctx.data.why.text));
      return out;
    },
    summary(v, ctx) {
      const T = ctx.T,
        r = v.result || {};
      const box = ctx.el("div", "cn-sheet");
      const who = r.outBy === undefined || r.outBy < 0 ? T("The stock ran out", "Колода закончилась") : (r.outBy === ctx.me ? T("You went out", "Вы вышли") : F(ctx, "{0} went out", "{0} — выход", ctx.name(r.outBy))) + (r.how === "concealed" ? " " + T("Concealed!", "С руки!") : "");
      box.append(ctx.el("div", "cn-sheet-title", F(ctx, "Hand {0}", "Раздача {0}", v.handNo)), ctx.el("p", "", who));
      if (r.rows) box.append(table(v, ctx, r));
      return box;
    },
    hand(v, ctx) {
      css();
      const T = ctx.T,
        mine = v.actor === ctx.me;
      if (v.phase === "hand" || v.phase === "end") {
        const w = ctx.el("div", "cn-hand");
        w.append(ctx.el("small", "quiet", T("The score sheet is above.", "Итоги раздачи — выше.")));
        return w;
      }
      for (const id of [...ctx.select]) if (!v.hand.some((c) => c.id === id)) ctx.select.delete(id);
      const fresh = new Set(v.drawn || []);
      const wrap = ctx.el("div", "cn-hand");
      const info = ctx.el("div", "cn-hand-info");
      info.append(ctx.el("span", "", F(ctx, "Cards {0}", "Карт {0}", v.hand.length)));
      if (ctx.select.size) info.append(ctx.el("span", "cn-sel", F(ctx, "Selected {0}", "Выбрано {0}", ctx.select.size)));
      if (v.red3[v.team].length) info.append(ctx.el("span", "", F(ctx, "Red threes {0}", "Красные тройки {0}", v.red3[v.team].length)));
      wrap.append(info);
      const row = ctx.el("div", "cn-cards");
      const can = mine && (v.phase === "play" || v.phase === "draw");
      let prevRank = null;
      for (const c of v.hand) {
        const rank = lib() && lib().isWild(c) ? "wild" : c.r;
        const cls = [fresh.has(c.id) ? "cn-fresh" : "", prevRank !== null && rank !== prevRank ? "cn-newrank" : ""].join(" ").trim();
        prevRank = rank;
        row.append(
          cardEl(ctx, c, {
            onClick: () => ctx.toggle(c.id, 40),
            disabled: !can,
            // in the meld-and-discard part of the turn, cards are marked playable until one is picked
            legal: mine && v.phase === "play" && !ctx.select.size,
            chosen: ctx.select.has(c.id),
            cls,
          }),
        );
      }
      wrap.append(row);
      return wrap;
    },
    actions(v, ctx) {
      const T = ctx.T,
        out = [],
        mine = v.actor === ctx.me;
      // a: the move as the player built it; it is sent as the matching listed move, or Max explains why not
      const btn = (text, a, cls = "", keep = false) => {
        const b = ctx.button(text, () => {
          const x = listed(v, a);
          const err = x ? "" : check(v, a) || "That move is not possible now.";
          if (err) {
            ctx.data.why = { rev: v.rev, text: T(err, err) };
            ctx.rerender();
            return;
          }
          // cards left over after a meld (a wild card, say) stay selected for the next tap
          if (!keep) ctx.select.clear();
          ctx.data.why = null;
          ctx.doMove(x);
        }, cls);
        b.disabled = ctx.pending;
        b.dataset.cnAction = a.type;
        return b;
      };
      if (v.phase === "hand" && ctx.can("next")) return [btn(T("Next hand ▶", "Следующая раздача ▶"), { type: "next" }, "primary")];
      if (!mine) return out;
      const sel = v.hand.filter((c) => ctx.select.has(c.id));
      if (v.phase === "draw") {
        if (ctx.can("draw")) out.push(btn(T(v.counts.length === 2 ? "Draw 2" : "Draw", v.counts.length === 2 ? "Взять 2" : "Взять карту"), { type: "draw" }, "primary"));
        if (ctx.can("pickup")) out.push(btn(F(ctx, "Take the pile ({0})", "Взять сброс ({0})", v.pileCount), { type: "pickup" }));
        if (ctx.can("stop")) out.push(btn(T("End the hand", "Закончить раздачу"), { type: "stop" }));
        return out;
      }
      if (v.phase === "play") {
        if (ctx.can("goout")) out.push(btn(T("Go out ✨", "Выйти ✨"), { type: "goout" }, "primary"));
        if (sel.length) {
          const m = selMove(v, sel);
          if (m.a && m.first) out.push(btn(T("First meld (auto)", "Первая выкладка (авто)"), m.a, "primary"));
          else if (m.a) out.push(btn(F(ctx, "Meld {0}", "Выложить {0}", m.n || sel.length), m.a, sel.length >= 2 ? "primary" : "", true));
          else if (sel.length > 1 || !sel.some((c) => !lib().isWild(c))) out.push(ctx.el("small", "quiet gin-hint cn-hint", T(m.why, m.why)));
          if (sel.length === 1) out.push(btn(F(ctx, "Discard {0}", "Сбросить {0}", label(sel[0])), { type: "discard", id: sel[0].id }, "primary"));
          out.push(ctx.button(T("Clear", "Сбросить выбор"), () => ctx.clear()));
        } else {
          if (ctx.can("initial")) out.push(btn(T("First meld (auto)", "Первая выкладка (авто)"), { type: "initial" }));
          out.push(ctx.el("small", "quiet gin-hint", T("Select cards to meld, or one card to discard.", "Выберите карты для выкладки или одну карту для сброса.")));
        }
      }
      return out;
    },
    result(v, ctx) {
      const T = ctx.T,
        f = v.final;
      if (!f) return null;
      const box = ctx.el("div", "cn-sheet");
      const won = f.winners.includes(v.team);
      const head = f.winners.length > 1 ? T("Shared win!", "Общая победа!") : won ? T("Your side wins the match!", "Ваша сторона выиграла матч!") : F(ctx, "{0} win the match", "{0} — победа в матче", sideName(v, ctx, f.winners[0]));
      box.append(ctx.el("div", "cn-sheet-title", head));
      if (v.result && v.result.rows) box.append(table(v, ctx, v.result));
      const h = (v.history || []).slice(-8);
      if (h.length) {
        const list = ctx.el("div", "cn-history");
        for (const x of h) list.append(ctx.el("small", "", F(ctx, "Hand {0}", "Раздача {0}", x.hand) + " · " + x.rows.map((n, t) => sideName(v, ctx, t) + " " + fmt(n)).join(" · ")));
        box.append(list);
      }
      return box;
    },
  };
  function table(v, ctx, r) {
    const T = ctx.T;
    const names = r.rows.map((_, t) => sideName(v, ctx, t));
    const row = (l, k) => [T(...l), ...r.rows.map((x) => fmt(x[k]))];
    return ctx.scores({
      head: ["", ...names],
      rows: [row(["Melded cards", "Карты в выкладках"], "melds"), row(["Canastas", "Канасты"], "canastas"), row(["Red threes", "Красные тройки"], "red3"), row(["Going out", "Выход"], "out"), row(["Cards left in hand", "Карты в руке"], "hand"), row(["This hand", "За раздачу"], "total")],
      foot: [T("Match total", "Всего в матче"), ...r.totals.map(fmt)],
    });
  }
  function side(v, ctx, t, mineSide, targets, selCards) {
    const T = ctx.T,
      L = lib();
    const box = ctx.el("div", "cn-side" + (mineSide ? " mine" : ""));
    const head = ctx.el("div", "cn-side-head");
    head.append(ctx.el("span", "", sideName(v, ctx, t)));
    if (v.red3[t].length) {
      const r3 = ctx.el("span", "cn-r3");
      r3.title = T("Red threes", "Красные тройки");
      v.red3[t].forEach(() => r3.append(ctx.el("b", "", "3♥")));
      head.append(r3);
    }
    const can = v.melds[t].filter((m) => m.canasta).length;
    head.append(ctx.el("small", "", (mineSide ? F(ctx, "Canastas {0} / {1}", "Канасты {0} / {1}", can, v.goOutNeed) : F(ctx, "Canastas {0}", "Канасты {0}", can))));
    box.append(head);
    const melds = ctx.el("div", "cn-melds");
    if (!v.melds[t].length) melds.append(ctx.el("span", "cn-empty", mineSide ? T("Your side's melds appear here", "Здесь появятся ваши выкладки") : T("No melds yet", "Выкладок пока нет")));
    v.melds[t].forEach((m, i) => {
      const w = m.cards.filter((c) => L && L.isWild(c)).length;
      const el = ctx.el("div", "cn-meld" + (m.canasta ? " canasta" + (m.natural ? " natural" : "") : "") + (targets.includes(i) ? " target" : ""));
      // Wild cards sit underneath so the meld's own rank is the face on top.
      const wilds = m.cards.filter((c) => L && L.isWild(c));
      const naturals = m.cards.filter((c) => !(L && L.isWild(c)));
      const show = wilds.length ? [wilds[0], ...naturals.slice(-3)] : naturals.slice(-4);
      show.forEach((c) => el.append(cardEl(ctx, c, {})));
      el.append(ctx.el("span", "cn-n", String(m.cards.length)));
      if (m.canasta) {
        const tag = ctx.el("span", "cn-tag");
        tag.append(ctx.el("span", "", m.natural ? T("NATURAL", "ЧИСТАЯ") : T("MIXED", "СМЕШАННАЯ")));
        el.append(tag);
      }
      el.title = m.r + " · " + m.cards.length + (w ? " · " + F(ctx, "{0} wild", "диких: {0}", w) : "");
      el.setAttribute("aria-label", F(ctx, "Meld of {0}, {1} cards", "Выкладка: {0}, карт: {1}", m.r, m.cards.length));
      if (targets.includes(i)) {
        el.tabIndex = 0;
        el.setAttribute("role", "button");
        const go = () => {
          const m = selMove(v, selCards, i);
          if (m.a) ctx.doMove(m.a);
        };
        el.onclick = go;
        el.onkeydown = (e) => {
          if (e.key === "Enter" || e.key === " ") e.preventDefault(), go();
        };
      }
      melds.append(el);
    });
    box.append(melds);
    return box;
  }
  const P = (root.CUPartyGames = root.CUPartyGames || { ui: {} });
  P.ui = P.ui || {};
  P.ui.canasta = ui;
  P.canastaUI = { listed, selMove };
})(typeof window === "undefined" ? globalThis : window);

/* Card Universe 7.2 — one registry for every game added as a PartyEngine module (window.CUGames).
   Every page gets it: economy.js writes this script right after itself (so Home, Quests and Achievements know the
   new games), pages without economy.js (tutorial.html) include it directly. Lists that derive from it: library tiles
   and counts, party.html picker and rules, economy GAMES / QUEST_GAMES / questDestination / ACH_GROUPS / names,
   coach-entry ids and names, Coach Max lessons, drills and review plugins, the analyser worker.

   define({
     id, name, nameRu,                 engine id (a-z0-9-), English name (translation key) and Russian name
     family,                           'rummy' | 'tricks' | 'shedding' | 'realtime' | 'adding' ... (picker grouping)
     players: {min, max, default},     seats; the engine's compatible(n) stays the authority
     realtime,                         true: players act at the same time (see party.js realtime notes)
     solo, party, local,               offered as solo vs bots / online party / same-device party (default true;
                                       real-time games are never offered for several people on one device)
     icon, art, accent,                emoji for achievements, short tile art, tile colour
     desc: [en, ru],                   one line for tiles
     files: {engine, ui},              party-games/<id>.js (engine + coach content), party-games/<id>-ui.js
     rules: [{t:[en,ru], x:[en,ru]}],  sections of the rules modal (English is the translation key)
     variant: [en, ru],                house-rule note shown under the rules
     quest: {name:[en,ru]},            quest wording (defaults to the names)
     ach: {icon, extra:[{metric, icon, name:[en,ru], desc:[en,ru], targets:[...]}]}
                                       extra achievement lines; stats(view, seat) -> {metric: n} counts them
     stats(view, seat),                at the end of a recorded match (party.js saveResult)
     coach: {tags:[mastery tags]},     Coach Max skills this game trains (lessons/drills/analyser live in the engine file)
     cosmetics: {decks, backs, tables} card styles, card backs and table textures all apply (party.js renders cards
                                       with CUCosmetics.append and the table with .cu-table-surface)
   })
   A game appears only when its entry exists here AND (on pages that load PartyEngine) its module registered, so a
   missing module file never leaves a dead tile, picker entry or quest destination. dev/games-check.cjs verifies that
   every entry has its files and every module has an entry. */
(function (root) {
  "use strict";
  if (root.CUGames && root.CUGames.version) return;
  const META = new Map();
  const BASE_MODES = 18; // library.html modes before 7.2 (games.js + party solo games + poker + solitaire)
  const SELF = (() => {
    try {
      const s = root.document && root.document.currentScript && root.document.currentScript.src;
      return s && /games-meta\.js/.test(s) ? s : "";
    } catch (e) {
      return "";
    }
  })();
  const VERSION = (SELF.match(/[?&]v=([^&#]+)/) || [])[1] || "";
  const asset = (f) => "./" + f + (VERSION ? "?v=" + VERSION : "");
  const lang = () => {
    try {
      return (root.CardLocales && root.CardLocales.get && root.CardLocales.get()) || "en";
    } catch (e) {
      return "en";
    }
  };
  const T = (pair) =>
    !pair ? "" : lang() === "ru" ? pair[1] || pair[0] : root.CardLocales && root.CardLocales.t ? root.CardLocales.t(pair[0]) : pair[0];

  function define(m) {
    if (!m || typeof m.id !== "string" || !/^[a-z0-9-]{2,24}$/.test(m.id) || META.has(m.id)) return null;
    const x = Object.assign(
      { family: "classic", realtime: false, solo: true, party: true, icon: "🃏", art: "♠", accent: "#2f5d4c" },
      m,
    );
    x.players = Object.assign({ min: 2, max: 2, default: 2 }, m.players || {});
    if (m.local === undefined) x.local = !x.realtime;
    x.files = Object.assign({ engine: "party-games/" + m.id + ".js" }, m.files || {});
    x.name = m.name || m.id;
    x.nameRu = m.nameRu || x.name;
    x.href = m.href || "party.html?game=" + encodeURIComponent(m.id) + "&solo=1";
    META.set(x.id, x);
    try {
      if (root.CUEconomy && root.CUEconomy.addGame) root.CUEconomy.addGame(x);
    } catch (e) {}
    return x;
  }
  // On pages that load the engine, a game is available only when its module registered.
  function available(id) {
    if (!META.has(id)) return false;
    const E = root.PartyEngine;
    if (E && typeof E.register === "function") return !!(E.module && E.module(id));
    return true;
  }
  function list(opts = {}) {
    return [...META.values()].filter(
      (m) =>
        available(m.id) &&
        (!opts.solo || m.solo) &&
        (!opts.party || m.party) &&
        (opts.n === undefined || (opts.n >= m.players.min && opts.n <= m.players.max)),
    );
  }
  const get = (id) => META.get(id) || null;
  const name = (id, l) => {
    const m = META.get(id);
    return !m ? id : (l || lang()) === "ru" ? m.nameRu : l ? m.name : T([m.name, m.nameRu]);
  };
  function players(id) {
    const m = META.get(id);
    if (!m) return "";
    const p = m.players,
      ru = lang() === "ru";
    if (p.min === p.max) return ru ? p.min + (p.min < 5 ? " игрока" : " игроков") : root.CardLocales?.t ? root.CardLocales.t(p.min + " players") : p.min + " players";
    const en = p.min + "–" + p.max + " players";
    return ru ? p.min + "–" + p.max + " игроков" : root.CardLocales?.t ? root.CardLocales.t(en) : en;
  }
  // Rules modal content: [{title, text}] in the page language, plus the house-rule note.
  function rules(id) {
    const m = META.get(id);
    if (!m) return [];
    const out = (m.rules || []).map((r) => ({ title: T(r.t), text: T(r.x) }));
    if (m.variant) out.push({ title: T(["House rules", "Правила этой версии"]), text: T(m.variant) });
    return out;
  }
  // Script loader for pages that play the games: party.html ("engine ui"), tutorial.html ("engine").
  function files(parts = "engine") {
    const want = String(parts).split(/\s+/);
    const out = ["party-games/bots.js", "party-games/classic-bots.js"];
    for (const m of META.values()) for (const k of want) if (m.files[k] && !out.includes(m.files[k])) out.push(m.files[k]);
    return out;
  }
  function load(parts = "engine") {
    const doc = root.document;
    if (!doc) return;
    for (const f of files(parts)) {
      if (doc.querySelector('script[data-cu-game-file="' + f + '"]')) continue;
      if (doc.readyState === "loading") doc.write('<script data-cu-game-file="' + f + '" src="' + asset(f) + '"><\/script>');
      else {
        const s = doc.createElement("script");
        s.src = asset(f);
        s.async = false;
        s.dataset.cuGameFile = f;
        doc.head.append(s);
      }
    }
  }
  const modes = () => BASE_MODES + [...META.values()].filter((m) => m.solo).length;
  // Keep "N modes" labels on Home and the library right as games are added.
  function counts() {
    const doc = root.document;
    if (!doc) return;
    const n = modes();
    doc.querySelectorAll('a.cu-launch-tile[href="library.html"] small[data-new-label]').forEach((e) => {
      const ru = lang() === "ru";
      e.dataset.newLabel = n + " modes|" + n + " режимов";
      const t = ru ? n + " режимов" : root.CardLocales?.t ? root.CardLocales.t(n + " modes") : n + " modes";
      if (e.textContent !== t) e.textContent = t;
    });
    doc.querySelectorAll("[data-cu-mode-count]").forEach((e) => {
      e.dataset.en = n + " game modes";
      e.dataset.ru = n + " режимов";
      const t = lang() === "ru" ? n + " режимов" : root.CardLocales?.t ? root.CardLocales.t(n + " game modes") : n + " game modes";
      if (e.textContent !== t) e.textContent = t;
    });
  }
  if (root.document) {
    if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", counts);
    else setTimeout(counts, 0);
    root.addEventListener && root.addEventListener("app-language", () => setTimeout(counts, 0));
  }
  root.CUGames = {
    version: 1,
    BASE_MODES,
    define,
    get,
    list,
    available,
    ids: () => [...META.keys()],
    all: () => [...META.values()],
    name,
    players,
    rules,
    files,
    load,
    asset,
    modes,
    counts,
    T,
  };

  /* ============================== games ============================== */
  // ---- Gin Rummy (7.2) ----
  define({
    id: "gin",
    name: "Gin Rummy",
    nameRu: "Джин рамми",
    family: "rummy",
    players: { min: 2, max: 2, default: 2 },
    icon: "🀄",
    art: "GIN",
    accent: "#2c6a57",
    desc: ["Melds, deadwood and the knock · 2 players", "Комбинации, очки и стук · 2 игрока"],
    files: { engine: "party-games/gin.js", ui: "party-games/gin-ui.js" },
    rules: [
      {
        t: ["Goal", "Цель"],
        x: [
          "Be the first to reach 100 points over several hands. Win a hand by knocking with less deadwood than your opponent, or by going gin.",
          "Первым наберите 100 очков за несколько раздач. Раздачу выигрывает тот, кто постучал с меньшим числом очков в остатке, или собрал джин.",
        ],
      },
      {
        t: ["The deal", "Раздача"],
        x: [
          "Two players, 52 cards, ten cards each. The next card is turned up to start the discard pile. The non-dealer may take it or pass, then the dealer; if both pass, the non-dealer draws from the stock.",
          "Два игрока, 52 карты, по десять карт. Следующая карта открывается и начинает сброс. Сначала её может взять не сдающий, затем сдающий; если оба отказались, не сдающий берёт из колоды.",
        ],
      },
      {
        t: ["Your turn", "Ваш ход"],
        x: [
          "Draw the top card of the stock or the top discard, then discard one card. You may not throw back the discard you just took.",
          "Возьмите верхнюю карту колоды или верхнюю карту сброса, затем сбросьте одну карту. Только что взятую из сброса карту сбросить нельзя.",
        ],
      },
      {
        t: ["Melds and deadwood", "Комбинации и остаток"],
        x: [
          "A meld is a set of three or four cards of one rank, or a run of three or more cards of one suit in order. Ace is low: A-2-3 is a run, K-A-2 is not. Cards outside melds are deadwood: Ace 1, number cards their value, J Q K 10. The game always arranges your melds for the lowest deadwood.",
          "Комбинация — три или четыре карты одного ранга или три и более карты одной масти подряд. Туз младший: A-2-3 — ряд, K-A-2 — нет. Карты вне комбинаций — остаток: туз 1, числовые по номиналу, валет, дама, король по 10. Игра сама раскладывает комбинации с наименьшим остатком.",
        ],
      },
      {
        t: ["Knock and gin", "Стук и джин"],
        x: [
          "When your deadwood after discarding is 10 or less, you may knock to end the hand. With no deadwood at all you go gin.",
          "Если после сброса остаток не больше 10, можно постучать и закончить раздачу. Без остатка вообще — это джин.",
        ],
      },
      {
        t: ["Laying off", "Подкладывание"],
        x: [
          "After a knock the opponent may add cards to the knocker's melds to lower their own deadwood. Nobody may lay off on gin.",
          "После стука соперник может доложить свои карты к комбинациям стучавшего, чтобы уменьшить свой остаток. К джину докладывать нельзя.",
        ],
      },
      {
        t: ["Scoring", "Подсчёт"],
        x: [
          "Knock: the knocker scores the difference in deadwood. Undercut: if the opponent's deadwood is equal or lower, the opponent scores the difference plus 25. Gin: 25 plus the opponent's deadwood.",
          "Стук: стучавший получает разницу остатков. Подрез: если у соперника остаток такой же или меньше, соперник получает разницу и ещё 25. Джин: 25 плюс остаток соперника.",
        ],
      },
      {
        t: ["End of the game", "Конец игры"],
        x: [
          "The first to 100 points wins. Each hand won adds a box worth 25, and the winner gets a game bonus of 100, or 200 if the opponent scored nothing.",
          "Побеждает первый, кто набрал 100 очков. Каждая выигранная раздача добавляет 25 очков бонуса, победитель получает ещё 100, или 200, если соперник не набрал ни одного очка.",
        ],
      },
    ],
    variant: [
      "The deal alternates between hands. If the stock is down to two cards and nobody knocked, the hand is void and the same dealer deals again. No Big Gin bonus.",
      "Сдача переходит по очереди. Если в колоде осталось две карты, а стука не было, раздача отменяется и тот же игрок сдаёт заново. Без бонуса «большой джин».",
    ],
    quest: { name: ["Gin Rummy", "Джин рамми"] },
    ach: {
      icon: "🀄",
      extra: [
        {
          metric: "ginGin",
          icon: "✨",
          name: ["Gin!", "Джин!"],
          desc: ["Go gin {n} times in Gin Rummy.", "Соберите джин {n} раз в Джин рамми."],
          targets: [1, 3, 6, 10, 20, 35],
        },
        {
          metric: "ginUndercut",
          icon: "✂️",
          name: ["Undercut artist", "Мастер подреза"],
          desc: ["Undercut a knock {n} times in Gin Rummy.", "Подрежьте стук {n} раз в Джин рамми."],
          targets: [1, 3, 6, 12],
        },
      ],
    },
    stats(v, seat) {
      const h = (v && v.final && v.history) || [];
      const all = v && v.stats ? v.stats : null;
      if (all) return { ginGin: all.gin[seat] || 0, ginUndercut: all.undercut[seat] || 0 };
      return {
        ginGin: h.filter((x) => x.kind === "gin" && x.winner === seat).length,
        ginUndercut: h.filter((x) => x.kind === "undercut" && x.winner === seat).length,
      };
    },
    coach: { tags: ["deadwood", "knock-timing", "meld-timing", "card-memory"] },
    cosmetics: { decks: true, backs: true, tables: true },
  });
})(typeof window === "undefined" ? globalThis : window);
if (typeof module !== "undefined" && module.exports) module.exports = globalThis.CUGames;

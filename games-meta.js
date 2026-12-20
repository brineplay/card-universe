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
  // On pages that load the game modules, a game is available only when its module registered.
  // Pages that load the engine for other reasons (the library uses it for the classic bots) but
  // no game modules still list every game, since its tile only links to the game page.
  function available(id) {
    if (!META.has(id)) return false;
    const E = root.PartyEngine;
    if (E && typeof E.register === "function" && E.module) {
      for (const k of META.keys()) if (E.module(k)) return !!E.module(id);
    }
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
  // ---- Cribbage, Speed (7.2) ----
  define({
    id: "cribbage",
    name: "Cribbage",
    nameRu: "Криббедж",
    family: "adding",
    players: { min: 2, max: 3, default: 2 },
    icon: "🪵",
    art: "121",
    accent: "#8a5a2b",
    desc: ["Peg to 121 · 1–2 bots", "До 121 очка · 1–2 бота"],
    files: { engine: "party-games/cribbage.js", ui: "party-games/cribbage-ui.js" },
    rules: [
      {
        t: ["Goal", "Цель"],
        x: [
          "Two or three players race to 121 points around the board. Each hand has three parts: the discard, the play and the show.",
          "Двое или трое игроков соревнуются, кто первым наберёт 121 очко на доске. Каждая раздача состоит из трёх частей: сброс, розыгрыш и подсчёт.",
        ],
      },
      {
        t: ["The discard", "Сброс"],
        x: [
          "With two players each gets six cards and puts two face down in the crib; with three players each gets five, puts one in the crib, and one card from the deck joins it. The crib belongs to the dealer.",
          "При двух игроках каждый получает шесть карт и кладёт две рубашкой вверх в крибб; при трёх игроках каждый получает пять, кладёт одну в крибб, и к ним добавляется одна карта из колоды. Крибб принадлежит сдающему.",
        ],
      },
      {
        t: ["Starter", "Стартовая карта"],
        x: [
          "The player on the dealer’s right cuts and the top card is turned up. A jack scores 2 for the dealer (“his heels”).",
          "Игрок справа от сдающего снимает колоду, и верхняя карта открывается. Если это валет, сдающий получает 2 очка («his heels»).",
        ],
      },
      {
        t: ["The play", "Розыгрыш"],
        x: [
          "Starting left of the dealer, players lay cards one at a time and call the running total, which may not pass 31. Score 2 for making 15, 2 for exactly 31, 2 for a pair, 6 for three of a kind, 12 for four of a kind, and 1 point per card for a run of three or more in any order. If you cannot play without passing 31, say “Go”. The last player to lay a card scores 1 for the go (or 2 for 31), and the count starts again. The last card of the play scores 1.",
          "Начиная слева от сдающего, игроки по очереди кладут по одной карте и называют общую сумму, которая не может превышать 31. За сумму 2 очка при 15, 2 — ровно при 31, 2 — за пару, 6 — за тройку, 12 — за четыре одинаковые карты и 1 очко за карту за серию от трёх карт в любом порядке. Если нельзя сыграть, не превысив 31, скажите «Пас». Последний положивший карту получает 1 очко за пас (или 2 за 31), и счёт начинается заново. Последняя карта розыгрыша приносит 1 очко.",
        ],
      },
      {
        t: ["The show", "Подсчёт"],
        x: [
          "Each hand is counted with the starter, from the dealer’s left round to the dealer, then the dealer counts the crib. Score 2 for every combination that adds to 15, 2 for each pair, 1 per card for each run, 4 for a four-card flush in the hand (5 with the starter), 5 for a crib flush including the starter, and 1 for the jack of the starter’s suit (“nobs”). Face cards count 10 and aces 1.",
          "Каждая рука считается вместе со стартовой картой, начиная слева от сдающего и заканчивая сдающим, затем сдающий считает крибб. 2 очка за каждую комбинацию с суммой 15, 2 за каждую пару, 1 за карту в каждой серии, 4 за четыре карты одной масти в руке (5 вместе со стартовой), 5 за крибб одной масти вместе со стартовой и 1 за валета масти стартовой карты («nobs»). Картинки стоят 10, тузы — 1.",
        ],
      },
      {
        t: ["End of the game", "Конец игры"],
        x: [
          "The deal passes to the left each hand. The first player to reach 121 wins at once, even in the middle of the play. Winning while an opponent has under 91 is a skunk; under 61 is a double skunk. The app counts every hand for you.",
          "Сдача переходит к игроку слева после каждой раздачи. Первый, кто набрал 121 очко, сразу побеждает, даже посреди розыгрыша. Победа, когда у соперника меньше 91 очка, — это скунс; меньше 61 — двойной скунс. Приложение считает каждую руку за вас.",
        ],
      },
    ],
    variant: [
      "The first dealer is chosen by a cut (lowest card deals). The app counts every hand and crib for you, so there is no muggins.",
      "Первого сдающего выбирают сниманием колоды (сдаёт младшая карта). Приложение само считает каждую руку и крибб, поэтому правила «маггинс» нет.",
    ],
    quest: { name: ["Cribbage", "Криббедж"] },
    ach: {
      icon: "🪵",
      extra: [
        {
          metric: "cribBigHand",
          icon: "🌟",
          name: ["Big hand", "Крупная рука"],
          desc: ["Count a hand or crib worth 12 or more {n} times in Cribbage.", "Наберите 12 и больше очков за руку или крибб {n} раз в Криббедже."],
          targets: [1, 5, 15, 30, 60],
        },
        {
          metric: "cribFifteen",
          icon: "🔢",
          name: ["Fifteen two", "Пятнадцать — два"],
          desc: ["Make 15 in the play {n} times in Cribbage.", "Наберите 15 в розыгрыше {n} раз в Криббедже."],
          targets: [5, 25, 75, 150, 300],
        },
        {
          metric: "cribSkunk",
          icon: "🦨",
          name: ["Skunked!", "Скунс!"],
          desc: ["Win {n} games of Cribbage by a skunk.", "Выиграйте {n} партий в Криббедж со скунсом."],
          targets: [1, 3, 6, 12],
        },
      ],
    },
    stats(v, seat) {
      const st = (v && v.stats) || {};
      const f = v && v.final;
      return {
        cribBigHand: (st.big && st.big[seat]) || 0,
        cribFifteen: (st.peg15 && st.peg15[seat]) || 0,
        cribSkunk: f && f.winner === seat && f.skunk ? 1 : 0,
      };
    },
    coach: { tags: ["crib-discard", "pegging"] },
    cosmetics: { decks: true, backs: true, tables: true },
  });
  define({
    id: "speed",
    name: "Speed",
    nameRu: "Скорость",
    family: "realtime",
    realtime: true,
    local: false,
    players: { min: 2, max: 2, default: 2 },
    icon: "⚡",
    art: "K·A·2",
    accent: "#b4462f",
    desc: ["Race to empty your cards · 1 bot", "Кто быстрее избавится от карт · 1 бот"],
    files: { engine: "party-games/speed.js", ui: "party-games/speed-ui.js" },
    rules: [
      {
        t: ["Goal", "Цель"],
        x: [
          "Speed is a race for two players. There are no turns: both players play as fast as they can, at the same time.",
          "«Скорость» — это гонка для двух игроков. Ходов по очереди нет: оба играют одновременно и как можно быстрее.",
        ],
      },
      {
        t: ["Setup", "Подготовка"],
        x: [
          "Each player gets 20 cards face down as a draw pile and picks up 5 of them as a hand. Two side piles of 6 cards sit between the players, and the two center piles start empty.",
          "Каждый получает 20 карт рубашкой вверх как свою колоду и берёт из неё 5 карт в руку. Между игроками лежат две боковые стопки по 6 карт, а две центральные стопки сначала пусты.",
        ],
      },
      {
        t: ["The start", "Старт"],
        x: [
          "Both players turn the top card of a side pile onto a center pile at the same time.",
          "Оба игрока одновременно переворачивают верхнюю карту боковой стопки на центральную стопку.",
        ],
      },
      {
        t: ["Playing a card", "Как ходить"],
        x: [
          "Put a card from your hand on either center pile if it is one rank higher or lower than the top card, in any suit. Ace and king are next to each other (K–A–2). After each card, draw from your own pile back up to 5. You may never hold more than 5.",
          "Кладите карту из руки на любую центральную стопку, если она на одно достоинство выше или ниже верхней карты, масть не важна. Туз и король соседние (K–A–2). После каждой карты добирайте из своей колоды до 5. Больше 5 карт держать нельзя.",
        ],
      },
      {
        t: ["When stuck", "Если ходов нет"],
        x: [
          "When neither player can play, both turn a new card from the side piles onto the center piles. When the side piles run out, the center piles (all except their top cards) are shuffled to make new side piles.",
          "Когда никто не может сходить, оба переворачивают новую карту из боковых стопок на центральные. Когда боковые стопки заканчиваются, центральные стопки (кроме верхних карт) перемешиваются и становятся новыми боковыми.",
        ],
      },
      {
        t: ["Who wins", "Кто побеждает"],
        x: [
          "The first player to get rid of every card in their hand and draw pile wins. If no cards are left to turn over and nobody can play, the player with fewer cards left wins.",
          "Побеждает тот, кто первым избавится от всех карт в руке и в своей колоде. Если переворачивать больше нечего и никто не может сходить, побеждает игрок, у которого осталось меньше карт.",
        ],
      },
    ],
    variant: [
      "If two cards land on the same pile at once, the first one counts and the other goes back to your hand if it no longer fits. New center cards are turned over automatically when nobody can play.",
      "Если две карты легли на одну стопку одновременно, засчитывается первая, а вторая возвращается в руку, если больше не подходит. Когда никто не может сходить, новые карты в центре открываются автоматически.",
    ],
    quest: { name: ["Speed", "Скорость"] },
    ach: {
      icon: "⚡",
      extra: [
        {
          metric: "speedCards",
          icon: "🃏",
          name: ["Quick hands", "Быстрые руки"],
          desc: ["Play {n} cards in Speed.", "Сыграйте {n} карт в «Скорости»."],
          targets: [50, 200, 500, 1000, 2500],
        },
        {
          metric: "speedRout",
          icon: "🏁",
          name: ["Lapped", "С отрывом"],
          desc: ["Win {n} Speed races while your opponent still has 10 or more cards.", "Выиграйте {n} гонок в «Скорости», когда у соперника ещё 10 карт или больше."],
          targets: [1, 3, 6, 12],
        },
      ],
    },
    stats(v, seat) {
      const plays = (v && v.plays) || [];
      const won = !!(v && v.phase === "end" && (v.winners || []).includes(seat));
      const other = v && v.left ? v.left[1 - seat] : 0;
      return { speedCards: plays[seat] || 0, speedRout: won && other >= 10 ? 1 : 0 };
    },
    coach: { tags: ["speed-chains"] },
    cosmetics: { decks: true, backs: true, tables: true },
  });

  /* ============================== bridge ============================== */
  // ---- Contract Bridge (7.2) ----
  define({
    id: "bridge",
    name: "Bridge",
    nameRu: "Бридж",
    family: "tricks",
    players: { min: 4, max: 4, default: 4 },
    icon: "🌉",
    art: "1NT",
    accent: "#28507a",
    desc: ["Bid a contract, then make it with your partner · 4 players", "Закажите контракт и выполните его с партнёром · 4 игрока"],
    files: { engine: "party-games/bridge.js", ui: "party-games/bridge-ui.js" },
    rules: [
      {
        t: ["Goal", "Цель"],
        x: [
          "Four players in two partnerships: South and North against West and East. A match is four deals. The side with more points after the fourth deal wins.",
          "Четыре игрока в двух парах: Юг и Север против Запада и Востока. Матч — четыре сдачи. Побеждает пара, набравшая больше очков после четвёртой сдачи.",
        ],
      },
      {
        t: ["The auction", "Торговля"],
        x: [
          "Each player gets 13 cards. Starting with the dealer and going clockwise, each player passes or bids a number of tricks above six (1 to 7) and a trump suit or No Trump. Every bid must be higher than the last: a higher level, or the same level in a higher strain (♣ ♦ ♥ ♠ NT). You may double the opponents' last bid and redouble their double. Three passes in a row after a bid end the auction. If all four players pass, the deal is thrown in and scores nothing.",
          "Каждый получает 13 карт. Начиная со сдающего и по часовой стрелке, игрок пасует или называет число взяток сверх шести (от 1 до 7) и козырную масть или «без козыря». Каждая заявка должна быть выше предыдущей: выше уровнем или того же уровня в старшей деноминации (♣ ♦ ♥ ♠ БК). Можно контровать последнюю заявку соперников и реконтровать их контру. Три паса подряд после заявки завершают торговлю. Если пасуют все четверо, сдача не играется и не приносит очков.",
        ],
      },
      {
        t: ["Declarer and dummy", "Разыгрывающий и болван"],
        x: [
          "The last bid is the contract. The declarer is the player of the winning side who first named its strain. The player on the declarer's left leads the first card, then the declarer's partner lays their hand face up as the dummy, and the declarer plays both hands.",
          "Последняя заявка становится контрактом. Разыгрывающий — тот игрок выигравшей пары, кто первым назвал эту деноминацию. Игрок слева от разыгрывающего делает первый ход, затем партнёр разыгрывающего открывает свои карты — это болван, и разыгрывающий играет за обе руки.",
        ],
      },
      {
        t: ["Tricks", "Взятки"],
        x: [
          "Follow the suit that was led if you can; otherwise play any card. The highest trump wins the trick, or the highest card of the suit led if no trump was played. The winner leads to the next trick. The declarer needs six tricks plus the contract level: 4♠ needs ten tricks.",
          "Ходите в масть первой карты, если можете; иначе — любой картой. Взятку берёт старший козырь, а если козырей не было — старшая карта масти хода. Взявший взятку ходит следующим. Разыгрывающему нужно шесть взяток плюс уровень контракта: для 4♠ нужно десять взяток.",
        ],
      },
      {
        t: ["Scoring", "Подсчёт очков"],
        x: [
          "Each trick bid and made scores 20 in ♣ or ♦, 30 in ♥ or ♠, and in No Trump 40 for the first and 30 for each next one. Doubling multiplies these by 2, redoubling by 4. 100 or more trick points is a game: +300 bonus, or +500 when vulnerable; less is a part score: +50. A small slam (12 tricks) adds 500 or 750, a grand slam (13 tricks) 1000 or 1500. Overtricks score like the strain, or 100 each doubled (200 vulnerable), twice that redoubled; making a doubled contract adds 50, redoubled 100. Each undertrick gives the defenders 50 (100 vulnerable); doubled: 100, 200, 200, then 300 each (vulnerable 200, then 300 each); redoubled is twice that.",
          "Каждая заказанная и взятая взятка стоит 20 в ♣ или ♦, 30 в ♥ или ♠, а в «без козыря» — 40 за первую и по 30 за следующие. Контра удваивает эти очки, реконтра умножает на 4. 100 и более очков за взятки — это гейм: бонус +300, или +500 в зоне; меньше — частичная запись: +50. Малый шлем (12 взяток) добавляет 500 или 750, большой шлем (13 взяток) — 1000 или 1500. Лишние взятки стоят как деноминация, а с контрой — по 100 (200 в зоне), с реконтрой вдвое больше; за выполненный контракт с контрой ещё 50, с реконтрой 100. Каждая недобранная взятка даёт защитникам 50 (100 в зоне); с контрой: 100, 200, 200, затем по 300 (в зоне 200, затем по 300); с реконтрой — вдвое больше.",
        ],
      },
      {
        t: ["Vulnerability", "Зона"],
        x: [
          "Being vulnerable raises both bonuses and penalties. Deal 1: nobody is vulnerable. Deals 2 and 3: the dealer's side. Deal 4: both sides. The dealer moves one seat to the left each deal.",
          "В зоне выше и бонусы, и штрафы. Сдача 1: никто не в зоне. Сдачи 2 и 3: в зоне пара сдающего. Сдача 4: обе пары. Сдающий каждый раз сдвигается на одно место влево.",
        ],
      },
      {
        t: ["How the bots bid", "Как торгуются боты"],
        x: [
          "Bots play a simple standard system. Opening bids: 1♥ or 1♠ shows five or more cards and 12+ points (A=4, K=3, Q=2, J=1); 1NT shows 15–17 points with no short suit; 2NT shows 20–21; 2♣ is a strong 22+ (2♦ is the waiting reply); 2♦ 2♥ 2♠ are weak with a good six-card suit; three of a suit is a preempt with seven cards. A double of a low suit bid asks partner to bid (takeout); 4NT asks for aces (answers 5♣ 0 or 4, 5♦ 1, 5♥ 2, 5♠ 3). Tap any call in the auction to see what it showed.",
          "Боты играют простую стандартную систему. Открытия: 1♥ или 1♠ — пять и более карт и 12+ очков (туз 4, король 3, дама 2, валет 1); 1БК — 15–17 очков без коротких мастей; 2БК — 20–21; 2♣ — сильная рука 22+ (2♦ — ожидающий ответ); 2♦ 2♥ 2♠ — слабые с хорошей шестикартной мастью; трёх в масти — заслон с семью картами. Контра низкой заявки в масти просит партнёра заявиться (вызывная); 4БК спрашивает тузы (ответы 5♣ 0 или 4, 5♦ 1, 5♥ 2, 5♠ 3). Нажмите любую заявку в торговле, чтобы увидеть, что она показала.",
        ],
      },
    ],
    variant: [
      "Chicago: four deals with set vulnerability and duplicate-style scoring for each deal. A deal everyone passes scores nothing. When your bot partner wins the contract, you play its hand from the dummy, so you always play the cards for your side.",
      "Чикаго: четыре сдачи с заранее заданной зоной, каждая сдача считается как в спортивном бридже. Сдача, в которой все спасовали, не приносит очков. Если контракт выиграл ваш партнёр-бот, вы разыгрываете его с руки болвана, так что карты своей пары всегда играете вы.",
    ],
    quest: { name: ["Bridge", "Бридж"] },
    ach: {
      icon: "🌉",
      extra: [
        {
          metric: "bridgeMade",
          icon: "📜",
          name: ["Contract kept", "Слово сдержано"],
          desc: ["Make {n} contracts as declarer in Bridge.", "Выполните {n} контрактов как разыгрывающий в Бридже."],
          targets: [1, 5, 15, 30, 60, 100],
        },
        {
          metric: "bridgeGames",
          icon: "🏛️",
          name: ["Game on", "Гейм взят"],
          desc: ["Make {n} game contracts with your partner in Bridge.", "Выполните {n} контрактов на гейм вместе с партнёром в Бридже."],
          targets: [1, 5, 15, 30, 60],
        },
        {
          metric: "bridgeSlams",
          icon: "🏔️",
          name: ["Slam!", "Шлем!"],
          desc: ["Make {n} slam contracts with your partner in Bridge.", "Выполните {n} шлемов вместе с партнёром в Бридже."],
          targets: [1, 3, 6, 12],
        },
        {
          metric: "bridgeSets",
          icon: "🪓",
          name: ["Doubled and down", "Контра сработала"],
          desc: ["Defeat {n} doubled contracts in Bridge.", "Подсадите {n} контрактов с контрой в Бридже."],
          targets: [1, 3, 6, 12],
        },
      ],
    },
    stats(v, seat) {
      const all = v && v.stats ? v.stats : null;
      if (!all) return { bridgeMade: 0, bridgeGames: 0, bridgeSlams: 0, bridgeSets: 0 };
      return {
        bridgeMade: all.made[seat] || 0,
        bridgeGames: all.games[seat] || 0,
        bridgeSlams: all.slams[seat] || 0,
        bridgeSets: all.sets[seat] || 0,
      };
    },
    coach: { tags: ["bid-accuracy", "cheap-win", "partner-overtake", "card-memory"] },
    cosmetics: { decks: true, backs: true, tables: true },
  });

  /* ---- Euchre and Pinochle (7.2): ids euchre, pinochle · engines party-games/euchre.js, party-games/pinochle.js ·
     one shared table file party-games/euchre-pinochle-ui.js ---- */
  define({
    id: "euchre",
    name: "Euchre",
    nameRu: "Юкер",
    family: "tricks",
    players: { min: 4, max: 4, default: 4 },
    icon: "🎩",
    art: "J♣",
    accent: "#3a5a8c",
    desc: ["Trump, bowers and partners · 4 players", "Козыри, валеты и партнёры · 4 игрока"],
    files: { engine: "party-games/euchre.js", ui: "party-games/euchre-pinochle-ui.js" },
    rules: [
      {
        t: ["Goal", "Цель"],
        x: [
          "Two teams of two; partners sit across from each other. The team that names trump must take at least three of the five tricks. The first team to 10 points wins.",
          "Две команды по двое, партнёры сидят друг напротив друга. Команда, назначившая козырь, должна взять не меньше трёх из пяти взяток. Первая команда, набравшая 10 очков, побеждает.",
        ],
      },
      {
        t: ["Cards", "Карты"],
        x: [
          "24 cards: nine, ten, jack, queen, king and ace of each suit. In trump the jack is highest (the right bower), then the other jack of the same color (the left bower, which counts as a trump), then ace, king, queen, ten and nine. In the other suits the ace is high.",
          "24 карты: девятка, десятка, валет, дама, король и туз каждой масти. В козыре старший — валет (правый бауэр), за ним второй валет того же цвета (левый бауэр, он считается козырем), затем туз, король, дама, десятка и девятка. В остальных мастях старший — туз.",
        ],
      },
      {
        t: ["The upcard", "Открытая карта"],
        x: [
          "Everyone gets five cards and the next card is turned up. Starting left of the dealer, each player may order the dealer to pick it up, which makes its suit trump, or pass. A dealer who picks it up buries one card face down.",
          "Каждый получает пять карт, следующая карта открывается. Начиная слева от сдающего, каждый может заказать её — сдающий забирает карту, и её масть становится козырем, — или спасовать. Сдающий, взявший карту, сбрасывает одну карту рубашкой вверх.",
        ],
      },
      {
        t: ["Naming trump", "Выбор козыря"],
        x: [
          "If all four pass, the upcard is turned down. Each player in turn may name any other suit as trump or pass. The dealer cannot pass in this round and must name a suit (stick the dealer).",
          "Если все четверо спасовали, карта переворачивается. По очереди каждый может назвать козырем любую другую масть или спасовать. Сдающий в этом круге пасовать не может и обязан назвать масть.",
        ],
      },
      {
        t: ["Going alone", "Игра в одиночку"],
        x: [
          "The player who orders up or names trump may go alone. Their partner puts their cards down and sits out the hand, and a lone march is worth 4 points.",
          "Игрок, который заказал карту или назвал козырь, может играть один. Его партнёр откладывает карты и пропускает раздачу, а марш в одиночку приносит 4 очка.",
        ],
      },
      {
        t: ["Playing tricks", "Взятки"],
        x: [
          "The player left of the dealer leads. Follow the suit led if you can; the left bower belongs to the trump suit. If you cannot follow, play any card. The highest trump wins the trick, otherwise the highest card of the suit led, and the winner leads next.",
          "Первым ходит игрок слева от сдающего. Ходите в масть, если можете; левый бауэр относится к козырной масти. Если масти нет, кладите любую карту. Взятку берёт старший козырь, иначе старшая карта масти хода, и взявший ходит следующим.",
        ],
      },
      {
        t: ["Scoring", "Очки"],
        x: [
          "Makers who take three or four tricks score 1 point; all five tricks (a march) score 2, or 4 when going alone. If the makers take fewer than three tricks they are euchred and the defenders score 2.",
          "Назначившие, взявшие три или четыре взятки, получают 1 очко; все пять взяток (марш) — 2, а в одиночку — 4. Если назначившие взяли меньше трёх взяток, это юкер, и защитники получают 2 очка.",
        ],
      },
    ],
    variant: [
      "Stick the dealer: the dealer must name trump in the second round. When the dealer's partner goes alone, the dealer sits out and does not pick up the upcard. Defenders cannot go alone. Game to 10.",
      "Дилер обязан назвать козырь во втором круге. Если партнёр сдающего играет один, сдающий пропускает раздачу и не берёт открытую карту. Защитники не могут играть в одиночку. Игра до 10.",
    ],
    quest: { name: ["Euchre", "Юкер"] },
    ach: {
      icon: "🎩",
      extra: [
        {
          metric: "euchreMarch",
          icon: "🥁",
          name: ["March!", "Марш!"],
          desc: ["Take all five tricks as makers {n} times in Euchre.", "Возьмите все пять взяток, назначив козырь, {n} раз в Юкере."],
          targets: [1, 3, 6, 12, 25, 40],
        },
        {
          metric: "euchreAlone",
          icon: "🦅",
          name: ["Lone wolf", "Одиночка"],
          desc: ["Win all five tricks going alone {n} times in Euchre.", "Возьмите все пять взяток в одиночку {n} раз в Юкере."],
          targets: [1, 3, 6, 12],
        },
        {
          metric: "euchreEuchre",
          icon: "🛡️",
          name: ["Euchred them", "Защита"],
          desc: ["Euchre the makers {n} times in Euchre.", "Оставьте назначивших без нужных взяток {n} раз в Юкере."],
          targets: [1, 3, 6, 12, 25],
        },
      ],
    },
    stats(v, seat) {
      const st = v && v.stats;
      if (!st) return {};
      const t = seat % 2;
      return { euchreMarch: st.march[t] || 0, euchreAlone: st.alone[seat] || 0, euchreEuchre: st.euchre[t] || 0 };
    },
    coach: { tags: ["bid-accuracy", "partner-overtake", "cheap-win", "trump-waste"] },
    cosmetics: { decks: true, backs: true, tables: true },
  });
  define({
    id: "pinochle",
    name: "Pinochle",
    nameRu: "Пинокль",
    family: "tricks",
    players: { min: 4, max: 4, default: 4 },
    icon: "👑",
    art: "Q♠J♦",
    accent: "#7a4a2a",
    desc: ["Bid, meld and count points with a partner · 4 players", "Торг, комбинации и очки с партнёром · 4 игрока"],
    files: { engine: "party-games/pinochle.js", ui: "party-games/euchre-pinochle-ui.js" },
    rules: [
      {
        t: ["Goal", "Цель"],
        x: [
          "Two teams of two; partners sit across from each other. Score points for meld (card combinations in your hand) and for counters taken in tricks. The first team to 1500 points wins.",
          "Две команды по двое, партнёры сидят друг напротив друга. Очки дают комбинации в руке и ценные карты во взятках. Первая команда, набравшая 1500 очков, побеждает.",
        ],
      },
      {
        t: ["Cards", "Карты"],
        x: [
          "48 cards: two of each ace, ten, king, queen, jack and nine in every suit, ranked A, 10, K, Q, J, 9. Everyone gets 12 cards. When two identical cards fall in one trick, the one played first wins.",
          "48 карт: по две каждой из карт туз, десятка, король, дама, валет и девятка в каждой масти, по старшинству A, 10, K, Q, J, 9. Каждый получает 12 карт. Если во взятке две одинаковые карты, сильнее та, что сыграна первой.",
        ],
      },
      {
        t: ["Bidding", "Торг"],
        x: [
          "Starting left of the dealer, bid how many points your team will make, at least 250 and in steps of 10, or pass. A pass is final. If the first three players pass, the dealer must bid 250. The highest bidder names trump.",
          "Начиная слева от сдающего, заявите, сколько очков наберёт ваша команда, — не меньше 250 и с шагом 10, — или спасуйте. Пас окончательный. Если первые трое спасовали, сдающий обязан заявить 250. Выигравший торг называет козырь.",
        ],
      },
      {
        t: ["Passing cards", "Передача карт"],
        x: [
          "After trump is named, the bidder's partner passes four cards to the bidder, then the bidder passes four cards back.",
          "После выбора козыря партнёр выигравшего торг передаёт ему четыре карты, затем выигравший возвращает четыре карты партнёру.",
        ],
      },
      {
        t: ["Meld", "Комбинации"],
        x: [
          "Meld is shown to everyone. Run (A 10 K Q J of trump) 150, double run 1500. Royal marriage (K Q of trump) 40, marriage (K Q of another suit) 20, dix (9 of trump) 10. Aces around (one ace of each suit) 100, kings 80, queens 60, jacks 40; double arounds 1000, 800, 600, 400. Pinochle (Q♠ J♦) 40, double pinochle 300.",
          "Комбинации показываются всем. Последовательность (A 10 K Q J козыря) 150, двойная — 1500. Королевский брак (K Q козыря) 40, брак (K Q другой масти) 20, дикс (девятка козыря) 10. Тузы по кругу (по тузу каждой масти) 100, короли 80, дамы 60, валеты 40; двойные — 1000, 800, 600, 400. Пинокль (Q♠ J♦) 40, двойной пинокль 300.",
        ],
      },
      {
        t: ["Playing tricks", "Взятки"],
        x: [
          "The bidder leads. Follow the suit led and play higher than the best card so far if you can. If you cannot follow, play a trump, higher than any trump already played if you can. Otherwise play any card.",
          "Первым ходит выигравший торг. Ходите в масть и старше лучшей карты во взятке, если можете. Если масти нет, кладите козырь, старше уже сыгранных козырей, если можете. Иначе — любую карту.",
        ],
      },
      {
        t: ["Scoring", "Очки"],
        x: [
          "Aces, tens and kings in your tricks are counters worth 10 each, and the last trick is worth 10: 250 points in a hand. A team keeps its meld only if it takes at least one trick. If the bidding team's meld and counters reach the bid, it scores them all; otherwise it loses the amount of the bid. The other team always scores what it made.",
          "Тузы, десятки и короли во взятках стоят по 10 очков, последняя взятка — ещё 10: всего 250 очков за раздачу. Комбинации засчитываются, только если команда взяла хотя бы одну взятку. Если у торговавшейся команды комбинации и очки взяток достигли ставки, она получает их все, иначе теряет размер ставки. Другая команда всегда получает то, что набрала.",
        ],
      },
    ],
    variant: [
      "Partnership auction with a four-card pass. If both teams reach 1500 on the same hand, the bidding team wins. A match ends after 60 hands at most.",
      "Парный торг с передачей четырёх карт. Если обе команды достигли 1500 в одной раздаче, побеждает торговавшаяся команда. Матч длится не больше 60 раздач.",
    ],
    quest: { name: ["Pinochle", "Пинокль"] },
    ach: {
      icon: "👑",
      extra: [
        {
          metric: "pinochleMade",
          icon: "📈",
          name: ["Bid and made", "Ставка сыграна"],
          desc: ["Win the bid and make it {n} times in Pinochle.", "Выиграйте торг и сыграйте ставку {n} раз в Пинокле."],
          targets: [1, 3, 6, 12, 25, 40],
        },
        {
          metric: "pinochleMeld",
          icon: "💍",
          name: ["Big meld", "Большие комбинации"],
          desc: ["Meld 100 points or more in one hand {n} times in Pinochle.", "Соберите комбинаций на 100 очков и больше {n} раз в Пинокле."],
          targets: [1, 3, 6, 12, 25],
        },
        {
          metric: "pinochleSet",
          icon: "🧱",
          name: ["Set them", "Недобор соперникам"],
          desc: ["Set the bidding team {n} times in Pinochle.", "Не дайте торговавшейся команде сыграть ставку {n} раз в Пинокле."],
          targets: [1, 3, 6, 12],
        },
      ],
    },
    stats(v, seat) {
      const st = v && v.stats;
      if (!st) return {};
      return { pinochleMade: st.made[seat] || 0, pinochleMeld: (st.big && st.big[seat]) || 0, pinochleSet: st.set[seat % 2] || 0 };
    },
    coach: { tags: ["bid-accuracy", "cheap-win", "high-card-loss", "card-memory"] },
    cosmetics: { decks: true, backs: true, tables: true },
  });

  /* ---- Canasta and Egyptian Ratscrew (7.2 · canasta, ratscrew) ---- */
  // ---- Canasta (7.2) ----
  define({
    id: "canasta",
    name: "Canasta",
    nameRu: "Канаста",
    family: "rummy",
    players: { min: 2, max: 4, default: 4 },
    icon: "🃁",
    art: "CAN",
    accent: "#7a2f3b",
    desc: ["Melds, canastas and the pile · 2–4 players", "Комбинации, канасты и прикуп · 2–4 игрока"],
    files: { engine: "party-games/canasta.js", ui: "party-games/canasta-ui.js" },
    rules: [
      {
        t: ["Goal", "Цель"],
        x: [
          "Be the first side to reach 5,000 points over several hands. Points come from melds, canastas, red threes and going out.",
          "Первой наберите 5000 очков за несколько раздач. Очки дают комбинации, канасты, красные тройки и выход из игры.",
        ],
      },
      {
        t: ["Cards and players", "Карты и игроки"],
        x: [
          "Two 52-card decks and four jokers, 108 cards. Two players get 15 cards each, three players 13, four players 11. With four players, partners sit opposite and share their melds.",
          "Две колоды по 52 карты и четыре джокера, всего 108 карт. Двое игроков получают по 15 карт, трое по 13, четверо по 11. Вчетвером партнёры сидят напротив и выкладывают общие комбинации.",
        ],
      },
      {
        t: ["Wild cards and threes", "Дикие карты и тройки"],
        x: [
          "Jokers and twos are wild. A red three is a bonus: it goes face up on the table at once and you draw a replacement. A black three on top of the pile stops the next player from taking it.",
          "Джокеры и двойки — дикие карты. Красная тройка — бонус: она сразу выкладывается на стол, а вы берёте замену. Чёрная тройка сверху сброса не даёт следующему игроку взять прикуп.",
        ],
      },
      {
        t: ["Your turn", "Ваш ход"],
        x: [
          "Draw from the stock (two cards with two players) or take the whole discard pile. Then meld if you can, and end by discarding one card.",
          "Возьмите карту из колоды (вдвоём — две карты) или заберите весь сброс. Затем выложите комбинации, если можете, и закончите ход сбросом одной карты.",
        ],
      },
      {
        t: ["Melds and canastas", "Комбинации и канасты"],
        x: [
          "A meld is three or more cards of one rank, with at least two natural cards and no more than three wild cards. Each side has one meld per rank and can keep adding to it. Seven cards make a canasta: 500 if it has no wild cards, 300 if it does.",
          "Комбинация — три и более карты одного ранга, из них не меньше двух натуральных и не больше трёх диких. У стороны одна комбинация на ранг, к ней можно докладывать. Семь карт — канаста: 500 очков без диких карт, 300 с дикими.",
        ],
      },
      {
        t: ["The first meld", "Первая выкладка"],
        x: [
          "Your side's first meld must be worth a minimum that grows with your score: 15 below zero, 50 from zero, 90 from 1,500 and 120 from 3,000. Jokers count 50, twos and aces 20, eight to king 10, four to seven 5.",
          "Первая выкладка стороны должна стоить не меньше минимума, который растёт со счётом: 15 при минусе, 50 от нуля, 90 от 1500 и 120 от 3000. Джокер стоит 50, двойка и туз 20, от восьмёрки до короля 10, от четвёрки до семёрки 5.",
        ],
      },
      {
        t: ["Taking the pile", "Прикуп"],
        x: [
          "To take the pile you must meld its top card at once, with cards from your hand or on one of your melds. The pile is frozen while it holds a wild card, and for a side that has not melded yet: then you need a natural pair that matches the top card.",
          "Чтобы забрать сброс, нужно сразу выложить его верхнюю карту — с картами из руки или в свою комбинацию. Сброс заморожен, пока в нём есть дикая карта, и для стороны без выкладки: тогда нужна натуральная пара к верхней карте.",
        ],
      },
      {
        t: ["Going out", "Выход"],
        x: [
          "You may go out when your side has a canasta (two with two players): meld or discard your last card. Going out scores 100, or 200 if you meld your whole hand at once without having melded before.",
          "Выйти можно, когда у стороны есть канаста (вдвоём — две): выложите или сбросьте последнюю карту. Выход приносит 100 очков, или 200, если вы выложили всю руку за один ход без прежних выкладок.",
        ],
      },
      {
        t: ["Scoring", "Подсчёт"],
        x: [
          "Each side adds its melded cards, canasta bonuses, 100 per red three (800 for all four) and the going-out bonus, then subtracts the cards left in its hands. Red threes count against a side that has not melded.",
          "Каждая сторона считает выложенные карты, бонусы за канасты, по 100 за красную тройку (800 за все четыре) и бонус за выход, затем вычитает карты, оставшиеся в руках. Красные тройки идут в минус стороне без выкладки.",
        ],
      },
    ],
    variant: [
      "One card in hand cannot take a one-card pile. When the stock runs out, the next player may take the pile if they can; otherwise the hand ends. Black threes can only be melded when going out. No bonus for a concealed hand beyond the 200 for going out.",
      "С одной картой в руке нельзя забрать сброс из одной карты. Когда колода кончилась, следующий игрок может забрать сброс, если может; иначе раздача заканчивается. Чёрные тройки выкладываются только при выходе. Кроме 200 за выход, за скрытую руку бонуса нет.",
    ],
    quest: { name: ["Canasta", "Канаста"] },
    ach: {
      icon: "🃁",
      extra: [
        {
          metric: "canastaMade",
          icon: "🏛️",
          name: ["Canasta builder", "Строитель канаст"],
          desc: ["Complete {n} canastas in Canasta.", "Соберите {n} канаст в Канасте."],
          targets: [1, 5, 15, 30, 60, 100],
        },
        {
          metric: "canastaNatural",
          icon: "💎",
          name: ["Pure canasta", "Чистая канаста"],
          desc: ["Complete {n} natural canastas in Canasta.", "Соберите {n} натуральных канаст в Канасте."],
          targets: [1, 3, 8, 15, 30],
        },
        {
          metric: "canastaOut",
          icon: "🚪",
          name: ["Way out", "Выход найден"],
          desc: ["Go out {n} times in Canasta.", "Выйдите из игры {n} раз в Канасте."],
          targets: [1, 3, 6, 12, 25],
        },
      ],
    },
    stats(v, seat) {
      const st = v && v.stats;
      if (!st) return { canastaMade: 0, canastaNatural: 0, canastaOut: 0 };
      const team = v.n === 4 || (v.counts && v.counts.length === 4) ? seat % 2 : seat;
      return { canastaMade: st.canastas[team] || 0, canastaNatural: st.natural[team] || 0, canastaOut: st.out[seat] || 0 };
    },
    coach: { tags: ["meld-timing", "pile-control", "card-memory"] },
    cosmetics: { decks: true, backs: true, tables: true },
  });
  // ---- Egyptian Ratscrew (7.2) ----
  define({
    id: "ratscrew",
    name: "Egyptian Ratscrew",
    nameRu: "Египетская война",
    family: "realtime",
    players: { min: 2, max: 4, default: 2 },
    realtime: true,
    icon: "🖐️",
    art: "ERS",
    accent: "#8a5a1c",
    desc: ["Flip, slap doubles and win every card · 2–4 players, real time", "Открывайте, хлопайте пары и забирайте все карты · 2–4 игрока, в реальном времени"],
    files: { engine: "party-games/ratscrew.js", ui: "party-games/ratscrew-ui.js" },
    rules: [
      {
        t: ["Goal", "Цель"],
        x: [
          "Win all 52 cards. The deck is dealt face down as evenly as possible, and nobody looks at their stack.",
          "Соберите все 52 карты. Колода раздаётся рубашкой вверх поровну, и никто не смотрит свои карты.",
        ],
      },
      {
        t: ["Flipping", "Ход"],
        x: [
          "In turn, each player flips the top card of their stack face up onto the centre pile.",
          "По очереди каждый открывает верхнюю карту своей колоды и кладёт её в центральную стопку.",
        ],
      },
      {
        t: ["Face cards and aces", "Картинки и тузы"],
        x: [
          "A jack, queen, king or ace starts a challenge. The next player gets 1, 2, 3 or 4 chances to flip a face card or ace of their own. If they do, the challenge passes on to the next player. If they run out of chances, the player who started the challenge collects the pile.",
          "Валет, дама, король или туз начинают вызов. У следующего игрока 1, 2, 3 или 4 попытки открыть свою картинку или туза. Если получилось, вызов переходит к следующему игроку. Если попытки кончились, стопку забирает тот, кто начал вызов.",
        ],
      },
      {
        t: ["Slapping", "Шлепки"],
        x: [
          "Anyone may slap the pile at any moment, whoever's turn it is. A double (the top two cards share a rank) or a sandwich (the top card matches the card two below it) wins the whole pile for the first player to slap.",
          "Хлопнуть по стопке может любой и в любой момент, чей бы ни был ход. Пара (две верхние карты одного ранга) или сэндвич (верхняя карта совпадает с картой через одну) приносит всю стопку тому, кто хлопнул первым.",
        ],
      },
      {
        t: ["Wrong slaps", "Неверные шлепки"],
        x: [
          "A slap when there is no double or sandwich costs you your top card, which goes under the pile.",
          "Шлепок без пары или сэндвича стоит вам верхней карты: она уходит под стопку.",
        ],
      },
      {
        t: ["Running out", "Без карт"],
        x: [
          "With no cards left you are still in while you can slap a correct pile and win it back. A wrong slap with no cards puts you out. The player who ends up with every card wins.",
          "Оставшись без карт, вы ещё в игре, пока можете прихлопнуть верную стопку и вернуть карты. Неверный шлепок без карт выбивает из игры. Побеждает тот, у кого окажутся все карты.",
        ],
      },
    ],
    variant: [
      "Only doubles and sandwiches can be slapped (no marriages, tens or top-and-bottom). Online, the first slap the host receives wins; a slap made against a pile that has already changed is too late. A challenger who wins taps Collect, and the pile can still be slapped until then. After 2,000 flips the player with the most cards wins.",
      "Хлопать можно только пары и сэндвичи (без «свадеб», десяток и «верх-низ»). В онлайне побеждает шлепок, который хост получил первым; шлепок по уже изменившейся стопке опоздал. Выигравший вызов нажимает «Забрать», и до этого стопку ещё можно прихлопнуть. После 2000 ходов побеждает тот, у кого больше карт.",
    ],
    quest: { name: ["Egyptian Ratscrew", "Египетская война"] },
    ach: {
      icon: "🖐️",
      extra: [
        {
          metric: "ratscrewSlaps",
          icon: "⚡",
          name: ["Quick hands", "Быстрые руки"],
          desc: ["Win {n} piles with a slap in Egyptian Ratscrew.", "Выиграйте {n} стопок шлепком в Египетской войне."],
          targets: [1, 10, 30, 75, 150, 300],
        },
        {
          metric: "ratscrewComeback",
          icon: "🔁",
          name: ["Back in the game", "Снова в игре"],
          desc: ["Slap your way back in with no cards {n} times in Egyptian Ratscrew.", "Вернитесь в игру шлепком без карт {n} раз в Египетской войне."],
          targets: [1, 3, 8, 15],
        },
      ],
    },
    stats(v, seat) {
      const st = v && v.stats;
      if (!st) return { ratscrewSlaps: 0, ratscrewComeback: 0 };
      return { ratscrewSlaps: st.slaps[seat] || 0, ratscrewComeback: st.comeback[seat] || 0 };
    },
    coach: { tags: ["slap-timing"] },
    cosmetics: { decks: true, backs: true, tables: true },
  });
})(typeof window === "undefined" ? globalThis : window);
if (typeof module !== "undefined" && module.exports) module.exports = globalThis.CUGames;

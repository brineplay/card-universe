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
})(typeof window === "undefined" ? globalThis : window);
if (typeof module !== "undefined" && module.exports) module.exports = globalThis.CUGames;

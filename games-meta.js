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
    const out = ["party-games/bots.js"];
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

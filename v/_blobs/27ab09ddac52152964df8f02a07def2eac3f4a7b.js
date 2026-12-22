/* Card Universe 7.4: custom games (window.CUCustom; also a Node module for the tests).

   A custom game is a base game (Durak, Crazy Eights, UNO, Hearts, Gin Rummy or Speed) plus house rules. The rules
   object is the single source of truth: the editor (custom.html) builds it, check() validates it, encode() turns it
   into a short share code, and the PartyEngine plays it (PartyEngine.create(id, n, seed, rules) reads every field; see
   the "7.4 custom games" notes in party-engine.js, party-games/gin.js and party-games/speed.js).

   Rules: {v:1, base, name, min, max, timer, ...the base game's fields below}. Every field has a fixed list of
   values, so a share code is one character per field. Unknown or broken values fall back to the default.

   Saved presets sync with the account: cu-profile.customGames = [{id, c (code), u (updated, ms), d? (deleted)}].
   cloud-sync.js merges them per preset with merge(); deleted presets stay as small markers for 60 days so a delete
   on one device is not undone by another device.

   Custom games are never ranked: party.js plays them in solo and party rooms only (not in the Arena, not in
   championships), saves no rating or competitive progress, and pays a small flat reward (economy.js recordCustom). */
(function (root) {
  "use strict";
  const RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  const RANK_OPT = ["", ...RANKS];
  const rankName = (r) => (r === "" ? "None" : r);
  // The default name of a new game is the player's own text afterwards, so it is translated once, here.
  const L = (s) => (root.CardLocales && typeof root.CardLocales.tr === "function" ? root.CardLocales.tr(s) : s);
  const houseName = (b) => L(b.name) + " · " + L("house rules");

  /* ---------- the option catalogue ---------- */
  // type: 'num' (select of numbers), 'pick' (select of named values), 'bool' (switch), 'rank' (card rank or none).
  // show(r): when the option applies (hidden options keep their default and change nothing).
  const COMMON = [
    { key: "min", label: "Fewest players", type: "num", group: "Players and time" },
    { key: "max", label: "Most players", type: "num", group: "Players and time" },
    {
      key: "timer",
      label: "Turn timer",
      type: "pick",
      group: "Players and time",
      values: [0, 15, 30, 60, 90],
      names: { 0: "Off", 15: "15 seconds", 30: "30 seconds", 60: "60 seconds", 90: "90 seconds" },
      help: "When time runs out, the app plays a move for the player.",
      show: (r) => !BASES[r.base].realtime,
    },
  ];
  const BASES = {
    durak: {
      name: "Durak",
      art: "♠",
      accent: "#275d48",
      players: [2, 6],
      engine: (r) => (r.transfer ? "durak-transfer" : "durak-throw"),
      blurb: "Beat the attack or take the cards. The last player holding cards is the fool.",
      options: [
        { key: "deck", label: "Deck", type: "pick", group: "Deck and deal", values: [36, 52], names: { 36: "36 cards (6 to ace)", 52: "52 cards (2 to ace)" } },
        { key: "hand", label: "Starting hand", type: "num", group: "Deck and deal", values: range(4, 10), unit: "cards", help: "Players also refill to this many cards after each bout." },
        { key: "transfer", label: "Transfers", type: "bool", group: "Attack and defense", help: "The defender may pass the attack on with a card of the same rank." },
        {
          key: "limit",
          label: "Cards per bout",
          type: "pick",
          group: "Attack and defense",
          values: ["hand", "six", "first5"],
          names: { hand: "Up to the defender's cards", six: "At most 6", first5: "5 in the first bout, then 6" },
        },
        {
          key: "attackers",
          label: "Who may throw in",
          type: "pick",
          group: "Attack and defense",
          values: ["all", "neighbors"],
          names: { all: "Every other player", neighbors: "Only the defender's neighbors" },
        },
      ],
      defaults: { deck: 36, hand: 6, transfer: false, limit: "hand", attackers: "all" },
    },
    eights: {
      name: "Crazy Eights",
      art: "8♣",
      accent: "#493c85",
      players: [2, 6],
      engine: () => "eights",
      blurb: "Match the suit or rank and be the first to empty your hand.",
      options: [
        { key: "deck", label: "Deck", type: "pick", group: "Deck and deal", values: [52, 36, 54], names: { 52: "52 cards", 36: "36 cards (6 to ace)", 54: "52 cards and 2 jokers" } },
        { key: "hand", label: "Starting hand", type: "num", group: "Deck and deal", values: range(3, 10), unit: "cards" },
        { key: "wild", label: "Wild card", type: "rank", group: "Card effects", help: "Plays on anything; you name the next suit." },
        { key: "skip", label: "Skip card", type: "rank", group: "Card effects", help: "The next player misses a turn." },
        { key: "reverse", label: "Reverse card", type: "rank", group: "Card effects", help: "Play changes direction." },
        { key: "draw2", label: "Draw-two card", type: "rank", group: "Card effects", help: "The next player draws two cards and misses a turn." },
        { key: "again", label: "Play-again card", type: "rank", group: "Card effects", help: "You play another card right away." },
        {
          key: "jokerDraw",
          label: "Jokers",
          type: "pick",
          group: "Card effects",
          values: [0, 2, 4, 5],
          names: { 0: "Wild only", 2: "Wild, next player draws 2", 4: "Wild, next player draws 4", 5: "Wild, next player draws 5" },
          show: (r) => r.deck === 54,
        },
        { key: "stack", label: "Stack draw cards", type: "bool", group: "Drawing", help: "Answer a draw card with another one and the next player draws them all." },
        { key: "draw", label: "When you can't play", type: "pick", group: "Drawing", values: ["one", "until"], names: { one: "Draw one card", until: "Draw until you can play" } },
        {
          key: "target",
          label: "Game length",
          type: "pick",
          group: "Scoring",
          values: [0, 50, 100, 200, 500],
          names: { 0: "One hand", 50: "First to 50 points", 100: "First to 100 points", 200: "First to 200 points", 500: "First to 500 points" },
          help: "The player who goes out scores the cards left in the other hands: wild cards 50, action cards 20, J Q K 10, ace 1, others their number.",
        },
      ],
      defaults: { deck: 52, hand: 5, wild: "8", skip: "", reverse: "", draw2: "", again: "", jokerDraw: 0, stack: false, draw: "one", target: 0 },
    },
    uno: {
      name: "UNO",
      art: "UNO",
      accent: "#a03a3a",
      players: [2, 6],
      engine: () => "classic",
      blurb: "Classic UNO with your own house rules.",
      options: [
        { key: "hand", label: "Starting hand", type: "num", group: "Deck and deal", values: range(3, 10), unit: "cards" },
        { key: "stack", label: "Stack draw cards", type: "bool", group: "Card effects", help: "Draw Two on Draw Two, Wild Draw Four on either; the next player draws them all." },
        { key: "sevenZero", label: "Sevens and zeros", type: "bool", group: "Card effects", help: "A 7 swaps hands with a player you choose; a 0 passes every hand to the next player." },
        { key: "wild4Any", label: "Wild Draw Four any time", type: "bool", group: "Card effects", help: "Play it even when you hold a card of the current color." },
        { key: "draw", label: "When you can't play", type: "pick", group: "Drawing", values: ["one", "until"], names: { one: "Draw one card", until: "Draw until you can play" } },
        {
          key: "target",
          label: "Game length",
          type: "pick",
          group: "Scoring",
          values: [0, 100, 250, 500],
          names: { 0: "One hand", 100: "First to 100 points", 250: "First to 250 points", 500: "First to 500 points" },
          help: "The player who goes out scores the cards left in the other hands: numbers face value, action cards 20, wild cards 50.",
        },
      ],
      defaults: { hand: 7, stack: false, sevenZero: false, wild4Any: false, draw: "one", target: 0 },
    },
    hearts: {
      name: "Hearts",
      art: "♥",
      accent: "#ab3948",
      players: [3, 6],
      defaultPlayers: [4, 4],
      engine: () => "hearts",
      blurb: "Avoid hearts and the queen of spades. The fewest points wins.",
      options: [
        {
          key: "pass",
          label: "Passing",
          type: "pick",
          group: "Deck and deal",
          values: ["none", "left", "right", "across", "rotate"],
          names: { none: "No passing", left: "3 cards to the left", right: "3 cards to the right", across: "3 cards across", rotate: "Left, right, across, keep" },
          help: "With 3, 5 or 6 players the lowest diamonds and clubs leave the deck so everyone gets the same number of cards.",
        },
        { key: "queen", label: "Queen of spades scores 13", type: "bool", group: "Scoring" },
        { key: "jack", label: "Jack of diamonds scores −10", type: "bool", group: "Scoring" },
        { key: "moon", label: "Shooting the moon", type: "bool", group: "Scoring", help: "Take every heart (and the queen) and everyone else scores them instead." },
        { key: "broken", label: "Hearts must be broken", type: "bool", group: "Play", help: "Nobody may lead a heart until a heart has been played." },
        { key: "firstTrick", label: "No points on the first trick", type: "bool", group: "Play" },
        {
          key: "target",
          label: "Game length",
          type: "pick",
          group: "Scoring",
          values: [0, 50, 100],
          names: { 0: "One hand", 50: "Until someone reaches 50", 100: "Until someone reaches 100" },
        },
      ],
      defaults: { pass: "none", queen: true, jack: false, moon: true, broken: true, firstTrick: true, target: 0 },
    },
    gin: {
      name: "Gin Rummy",
      art: "G♦",
      accent: "#2f6b5a",
      players: [2, 2],
      engine: () => "gin",
      blurb: "Build sets and runs, then knock or go gin.",
      options: [
        { key: "hand", label: "Starting hand", type: "num", group: "Deck and deal", values: range(7, 10), unit: "cards" },
        { key: "knock", label: "Knock with deadwood up to", type: "num", group: "Knocking", values: range(0, 10), help: "0 means you can only go gin." },
        { key: "ginBonus", label: "Gin bonus", type: "pick", group: "Scoring", values: [0, 10, 20, 25, 30, 50], unit: "points" },
        { key: "undercut", label: "Undercut bonus", type: "pick", group: "Scoring", values: [0, 10, 20, 25, 30], unit: "points" },
        { key: "boxes", label: "Box and game bonuses", type: "bool", group: "Scoring", help: "25 points for every hand won and 100 for the game (200 for a shutout)." },
        { key: "target", label: "Play to", type: "pick", group: "Scoring", values: [50, 100, 150, 200, 250, 500], unit: "points" },
      ],
      defaults: { hand: 10, knock: 10, ginBonus: 25, undercut: 25, boxes: true, target: 100 },
    },
    speed: {
      name: "Speed",
      art: "⚡",
      accent: "#7a4a1f",
      players: [2, 2],
      realtime: true,
      engine: () => "speed",
      blurb: "A race with no turns: play a card one higher or lower than a center pile.",
      options: [
        { key: "hand", label: "Cards in hand", type: "num", group: "Deck and deal", values: range(3, 7), unit: "cards" },
        { key: "stock", label: "Cards in each draw pile", type: "num", group: "Deck and deal", values: range(10, 20), unit: "cards", help: "Your hand is dealt from this pile." },
        { key: "side", label: "Cards in each side pile", type: "num", group: "Deck and deal", values: range(3, 6), unit: "cards" },
        { key: "wrap", label: "King and ace connect", type: "bool", group: "Play" },
        { key: "same", label: "Same rank also plays", type: "bool", group: "Play", help: "A 7 may go on a 7 as well as on a 6 or an 8." },
      ],
      defaults: { hand: 5, stock: 20, side: 6, wrap: true, same: false },
    },
  };
  const BASE_IDS = Object.keys(BASES);
  const BOOL = [false, true];

  function optionsOf(base) {
    const b = BASES[base];
    return b ? COMMON.concat(b.options) : [];
  }
  function valuesOf(base, o) {
    if (o.type === "bool") return BOOL;
    if (o.type === "rank") return RANK_OPT;
    if (o.key === "min" || o.key === "max") return range(BASES[base].players[0], BASES[base].players[1]);
    return o.values;
  }
  function defaults(base, name) {
    const b = BASES[base] || BASES.durak;
    base = BASES[base] ? base : "durak";
    const pl = b.defaultPlayers || b.players;
    return Object.assign({ v: 1, base, name: name || houseName(b), min: pl[0], max: pl[1], timer: 0 }, b.defaults);
  }
  const cleanName = (s, base) =>
    Array.from(String(s == null ? "" : s).replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim())
      .slice(0, 32)
      .join("") || houseName(BASES[base] || BASES.durak);
  // Every field is one of its listed values; anything else falls back to the default.
  function normalize(raw) {
    const base = raw && BASES[raw.base] ? raw.base : "durak";
    const r = defaults(base);
    if (raw && typeof raw === "object") {
      for (const o of optionsOf(base)) {
        const vals = valuesOf(base, o);
        if (vals.some((x) => x === raw[o.key])) r[o.key] = raw[o.key];
      }
      r.name = cleanName(raw.name, base);
    }
    if (r.min > r.max && raw && raw.max === undefined) r.max = r.min;
    for (const o of optionsOf(base)) if (o.show && !o.show(r)) r[o.key] = o.key === "timer" ? 0 : BASES[base].defaults[o.key];
    return r;
  }

  /* ---------- validation ---------- */
  const deckSize = (r) => (r.base === "durak" ? r.deck : r.base === "eights" ? r.deck : r.base === "uno" ? 108 : 52);
  const EFFECTS = [
    ["wild", "wild card"],
    ["skip", "skip card"],
    ["reverse", "reverse card"],
    ["draw2", "draw-two card"],
    ["again", "play-again card"],
  ];
  // {errors:[{key,text}], warnings:[{key,text}]}. A game with errors cannot be played or shared.
  function check(raw) {
    const r = normalize(raw),
      errors = [],
      warnings = [],
      err = (key, text, args) => errors.push({ key, text, args: args || [] }),
      warn = (key, text, args) => warnings.push({ key, text, args: args || [] });
    if (r.min > r.max) err("min", "The fewest players can't be more than the most players.");
    if (r.base === "durak" || r.base === "eights") {
      const need = r.max * r.hand + (r.base === "eights" ? 1 : 0),
        have = deckSize(r);
      if (need > have)
        err("hand", "Too many cards: {0} players with {1} cards each need {2} cards, but the deck has {3}.", [r.max, r.hand, need, have]);
    }
    if (r.base === "durak" && r.attackers === "neighbors" && r.max < 4)
      warn("attackers", "Only the neighbors throwing in changes nothing with fewer than 4 players.");
    if (r.base === "eights") {
      const seen = {};
      for (const [k, what] of EFFECTS) {
        const rank = r[k];
        if (!rank) continue;
        if (seen[rank]) err(k, "The {0} can't be both the {1} and the {2}.", [rank, seen[rank], what]);
        else seen[rank] = what;
        if (r.deck === 36 && RANKS.indexOf(rank) < 4) err(k, "A 36-card deck has no {0}s. Pick a rank from 6 to ace.", [rank]);
      }
      if (r.stack && !r.draw2 && !(r.deck === 54 && r.jokerDraw)) err("stack", "Stacking needs a draw card: pick a draw-two card or jokers that make the next player draw.");
      if (r.reverse && r.min === 2 && r.max === 2) warn("reverse", "With 2 players, a reverse card works like a skip card.");
      if (!r.wild && r.deck !== 54) warn("wild", "Without a wild card, players will draw more often.");
    }
    if (r.base === "hearts") {
      if (r.pass === "across" && (r.min % 2 || r.max % 2 || (r.min < 5 && r.max > 5)))
        warn("pass", "With 3 or 5 players, cards are passed to the left instead of across.");
      if (r.pass === "rotate" && !r.target) warn("pass", "Passing only rotates between hands. In a one-hand game, cards go to the left.");
      if (r.moon && !r.queen) warn("moon", "Without the queen of spades, shooting the moon means taking all 13 hearts.");
    }
    if (r.base === "gin" && r.knock === 0) warn("knock", "With a knock limit of 0, every hand ends with gin or a draw.");
    if (r.base === "speed") {
      if (r.hand > r.stock) err("hand", "The hand can't hold more cards than the draw pile.");
      if (2 * r.stock + 2 * r.side > 52) err("stock", "Too many cards: the piles need {0} cards, but the deck has 52.", [2 * r.stock + 2 * r.side]);
      if (!r.wrap && !r.same) warn("wrap", "Without king and ace connecting, the piles get stuck more often.");
    }
    return { rules: r, errors, warnings, ok: !errors.length };
  }

  // The text of one problem from check(), with its numbers and names filled in.
  const message = (p) => String(p.text).replace(/\{(\d)\}/g, (_, i) => (p.args && p.args[i] != null ? p.args[i] : ""));

  /* ---------- engine ---------- */
  const engineId = (r) => BASES[normalize(r).base].engine(normalize(r));
  // The rules object the engine reads (the name stays out of the game state).
  function engineRules(raw) {
    const r = normalize(raw),
      out = {};
    for (const k of Object.keys(r)) if (k !== "name") out[k] = r[k];
    return out;
  }
  const realtime = (r) => !!BASES[normalize(r).base].realtime;
  const fits = (r, n) => {
    r = normalize(r);
    return check(r).ok && n >= r.min && n <= r.max;
  };

  /* ---------- share codes ---------- */
  // <base letter><version 1><one base-36 character per field>[.<name, base64url UTF-8>]
  const LETTER = { durak: "D", eights: "E", uno: "U", hearts: "H", gin: "G", speed: "S" };
  const B36 = "0123456789abcdefghijklmnopqrstuvwxyz";
  const b64 = {
    enc(s) {
      const bytes = new TextEncoder().encode(s);
      let bin = "";
      for (const b of bytes) bin += String.fromCharCode(b);
      return (typeof btoa === "function" ? btoa(bin) : Buffer.from(bin, "binary").toString("base64")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    },
    dec(s) {
      const bin = typeof atob === "function" ? atob(s.replace(/-/g, "+").replace(/_/g, "/")) : Buffer.from(s, "base64").toString("binary");
      return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    },
  };
  function encode(raw, withName = true) {
    const r = normalize(raw);
    let out = LETTER[r.base] + "1";
    for (const o of optionsOf(r.base)) out += B36[Math.max(0, valuesOf(r.base, o).indexOf(r[o.key]))];
    return withName ? out + "." + b64.enc(r.name) : out;
  }
  // Accepts a bare code, a code with spaces or dashes, or a whole link (…#play=CODE or …?custom=CODE).
  function decode(text) {
    let s = String(text || "").trim();
    const m = s.match(/(?:[#?&](?:play|custom)=)([A-Za-z0-9._-]+)/);
    if (m) s = m[1];
    s = s.replace(/\s+/g, "");
    // the short form is grouped with dashes (D1AB-CDEF); a name after the dot may contain dashes itself
    const dot = s.indexOf(".");
    s = dot < 0 ? s.replace(/-/g, "") : s.slice(0, dot).replace(/-/g, "") + s.slice(dot);
    const mm = s.match(/^([A-Za-z])1([0-9a-zA-Z]+)(?:\.([A-Za-z0-9_-]*))?$/);
    if (!mm) return null;
    const base = Object.keys(LETTER).find((k) => LETTER[k] === mm[1].toUpperCase());
    if (!base) return null;
    const opts = optionsOf(base),
      body = mm[2].toLowerCase();
    if (body.length !== opts.length) return null;
    const raw = { base };
    for (let i = 0; i < opts.length; i++) {
      const vals = valuesOf(base, opts[i]),
        k = B36.indexOf(body[i]);
      if (k < 0 || k >= vals.length) return null;
      raw[opts[i].key] = vals[k];
    }
    try {
      raw.name = mm[3] ? b64.dec(mm[3]) : "";
    } catch (e) {
      raw.name = "";
    }
    return normalize(raw);
  }
  function link(raw) {
    const here = typeof location !== "undefined" && /^https?:/.test(location.protocol) ? location : null;
    const base = here ? here.href.replace(/[#?].*$/, "").replace(/[^/]*$/, "") : "https://carduniverse.app/";
    return base + "custom.html#play=" + encode(raw);
  }
  // Short form for reading aloud or typing: the code without the name, in groups of four.
  const shortCode = (raw) => encode(raw, false).toUpperCase().replace(/(.{4})(?=.)/g, "$1-");

  /* ---------- describing the rules ---------- */
  function valueName(base, o, v) {
    if (o.type === "bool") return v ? "On" : "Off";
    if (o.type === "rank") return rankName(v);
    if (o.names && o.names[v] != null) return o.names[v];
    return o.unit ? v + " " + o.unit : String(v);
  }
  // [{key, label, value, group}] for every option that applies, in editor order.
  function describe(raw) {
    const r = normalize(raw);
    const out = [];
    for (const o of optionsOf(r.base)) {
      if (o.show && !o.show(r)) continue;
      if (o.key === "max") continue;
      if (o.key === "min")
        out.push({ key: "players", label: "Players", value: r.min === r.max ? String(r.min) : r.min + "–" + r.max, group: o.group });
      else out.push({ key: o.key, label: o.label, value: valueName(r.base, o, r[o.key]), group: o.group });
    }
    return out;
  }
  // A one-line summary: the rules that differ from the standard game.
  function summary(raw) {
    const r = normalize(raw),
      d = defaults(r.base),
      bits = [];
    for (const x of describe(r)) {
      if (x.key === "players") {
        if (r.min !== d.min || r.max !== d.max) bits.push(x.label + ": " + x.value);
        continue;
      }
      if (r[x.key] !== d[x.key]) bits.push(x.label + ": " + x.value);
    }
    return bits.length ? bits.join(" · ") : "Standard rules";
  }

  /* ---------- presets (cu-profile.customGames) ---------- */
  const PROFILE = "cu-profile",
    MAX = 40,
    KEEP_DELETED = 60 * 86400000;
  const store = () => (typeof localStorage !== "undefined" ? localStorage : null);
  function readProfile() {
    try {
      const p = JSON.parse(store().getItem(PROFILE) || "{}");
      return p && typeof p === "object" && !Array.isArray(p) ? p : {};
    } catch (e) {
      return {};
    }
  }
  const validItem = (x) => x && typeof x.id === "string" && /^[a-z0-9]{6,16}$/.test(x.id) && Number.isFinite(x.u) && (x.d === true || (typeof x.c === "string" && x.c.length <= 200));
  function rawItems() {
    const a = readProfile().customGames;
    return Array.isArray(a) ? a.filter(validItem) : [];
  }
  function writeItems(items) {
    const p = readProfile();
    const now = Date.now();
    p.customGames = items.filter((x) => !x.d || now - x.u < KEEP_DELETED).slice(-MAX * 2);
    store().setItem(PROFILE, JSON.stringify(p));
    try {
      root.dispatchEvent(new Event("cu-custom-games"));
    } catch (e) {}
  }
  // Saved presets, newest first: [{id, rules, updated}]
  function list() {
    return rawItems()
      .filter((x) => !x.d)
      .map((x) => ({ id: x.id, rules: decode(x.c), updated: x.u }))
      .filter((x) => x.rules)
      .sort((a, b) => b.updated - a.updated);
  }
  const get = (id) => list().find((x) => x.id === id) || null;
  function newId() {
    let s = "";
    const a = new Uint8Array(10);
    (root.crypto || {}).getRandomValues ? root.crypto.getRandomValues(a) : a.forEach((_, i) => (a[i] = Math.floor(Math.random() * 256)));
    for (const b of a) s += B36[b % 36];
    return s;
  }
  // Saves (or updates when id is given). Returns the id, or null when the preset limit is reached.
  function save(rules, id) {
    const items = rawItems(),
      r = normalize(rules),
      now = Math.max(Date.now(), ...items.map((x) => x.u + 1));
    const i = id ? items.findIndex((x) => x.id === id) : -1;
    if (i < 0 && items.filter((x) => !x.d).length >= MAX) return null;
    const item = { id: i >= 0 ? id : newId(), c: encode(r), u: now };
    if (i >= 0) items.splice(i, 1);
    items.push(item);
    writeItems(items);
    return item.id;
  }
  function rename(id, name) {
    const x = get(id);
    if (!x) return false;
    x.rules.name = cleanName(name, x.rules.base);
    return !!save(x.rules, id);
  }
  function remove(id) {
    const items = rawItems(),
      i = items.findIndex((x) => x.id === id && !x.d);
    if (i < 0) return false;
    items.splice(i, 1, { id, d: true, u: Math.max(Date.now(), items[i].u + 1) });
    writeItems(items);
    return true;
  }
  // Three-way merge for cloud-sync.js: per preset, the newest change wins (a delete is a change too).
  function merge(base, local, remote) {
    const by = new Map();
    for (const list of [base, remote, local])
      for (const x of Array.isArray(list) ? list : []) if (validItem(x) && (!by.has(x.id) || by.get(x.id).u < x.u)) by.set(x.id, x);
    const now = Date.now();
    return [...by.values()].filter((x) => !x.d || now - x.u < KEEP_DELETED).sort((a, b) => a.u - b.u).slice(-MAX * 2);
  }

  /* ---------- page helpers ---------- */
  // The rules from the page address (?custom=CODE or #play=CODE), or null.
  function fromUrl() {
    if (typeof location === "undefined") return null;
    const r = decode(location.search + location.hash);
    return r && check(r).ok ? r : null;
  }
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const players = (r) => (r.min === r.max ? r.min + " players" : r.min + "–" + r.max + " players");
  // Library entry: a short panel with the newest presets and a button to the editor.
  function mountEntry(box) {
    if (!box) return;
    const draw = () => {
      const items = list().slice(0, 3);
      box.className = "cu-custom-entry";
      box.innerHTML =
        '<div class="cu-custom-entry-head"><div><span class="cu-custom-kicker">New in 7.4</span><h2>Custom games</h2>' +
        "<p>Change the rules of Durak, Crazy Eights, UNO, Hearts, Gin Rummy and Speed, then play with bots or friends.</p></div>" +
        '<a class="btn primary" href="custom.html">✎ Create a custom game</a></div>' +
        (items.length
          ? '<div class="cu-custom-entry-list">' +
            items
              .map(
                (x) =>
                  '<a class="cu-custom-chip" href="custom.html#edit=' + esc(x.id) + '" style="--accent:' + BASES[x.rules.base].accent + '"><span class="cu-custom-art">' +
                  esc(BASES[x.rules.base].art) + '</span><span><strong data-user-text data-no-translate>' + esc(x.rules.name) + "</strong><small>" + esc(BASES[x.rules.base].name) + " · " + esc(players(x.rules)) + "</small></span></a>"
              )
              .join("") +
            (list().length > 3 ? '<a class="cu-custom-chip more" href="custom.html">All custom games →</a>' : "") +
            "</div>"
          : "");
    };
    draw();
    root.addEventListener && root.addEventListener("cu-custom-games", draw);
    root.addEventListener && root.addEventListener("storage", (e) => e.key === PROFILE && draw());
  }

  const api = {
    BASES,
    BASE_IDS,
    RANKS,
    COMMON,
    optionsOf,
    valuesOf,
    valueName,
    defaults,
    normalize,
    check,
    message,
    engineId,
    engineRules,
    realtime,
    fits,
    encode,
    decode,
    link,
    shortCode,
    describe,
    summary,
    players,
    list,
    get,
    save,
    rename,
    remove,
    merge,
    fromUrl,
    mountEntry,
    LIMIT: MAX,
  };
  root.CUCustom = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window === "undefined" ? globalThis : window);

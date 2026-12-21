/* Coach Max 2.0: per-game mastery stats and post-match review history.
   Stored inside the existing synced "cu-profile" save under the key "mastery", so older app versions
   keep it untouched (they only rewrite the keys they know) and the cloud save needs no new key.
   Shape (v1, kept small: the whole cloud save is capped at 180 000 characters):
     mastery = { v:1,
       g: { <gameId>: { n, mv, best, good, inacc, mist, blun, acc:[last 20 match accuracies 0-100],
                        t:{ <tag>: count }, xp, at } },
       r: [ last 12 review summaries { id, g, at, acc, mv, mist, blun, won, tags:[tag,...] } ],
       l: { done:[lesson ids], at:{ <lesson id>: timestamp } } }
   Merge rule (cloud-sync mergeProfile): per game keep the record with more analysed matches (n, then xp);
   reviews are a union by id (newest 12); finished lessons are a union.
   Level = the lower of experience level (xp) and skill level (average accuracy of the last 10 matches),
   so grinding alone cannot make a player a Master. */
(function (root) {
  "use strict";
  const KEY = "cu-profile",
    MAX_REVIEWS = 12,
    MAX_ACC = 20,
    MAX_LESSONS = 300;
  // Mistake tags. Each tag has a plain-language title and tip (English text is the translation key)
  // and the games whose lessons practice it. Analysers may only emit tags listed here.
  const TAGS = {
    "trump-waste": { title: "Saving your strongest cards", tip: "Keep trumps and wild cards for when nothing else works.", games: ["durak-throw", "durak-transfer", "durak-combined", "spades", "thousand", "nine", "akulina", "eights", "classic"] },
    "partner-overtake": { title: "Helping your partner", tip: "If your partner is already winning the trick, play a low card instead of beating them.", games: ["spades"] },
    "high-card-loss": { title: "Losing high cards", tip: "Do not throw a high card into a trick you cannot win. Play your lowest card instead.", games: ["spades", "hearts", "thousand", "nine", "war"] },
    "cheap-win": { title: "Winning cheaply", tip: "When you must win, win with the lowest card that is enough.", games: ["spades", "hearts", "thousand", "durak-throw", "durak-transfer", "durak-combined"] },
    "points-dump": { title: "Avoiding penalty cards", tip: "Get rid of dangerous cards like the Queen of spades and hearts when you cannot follow suit.", games: ["hearts"] },
    "suit-switch": { title: "Changing the suit at the right time", tip: "Change the suit or colour to one your opponents are short of.", games: ["eights", "classic", "mercy", "flip", "wild", "attack", "flex", "go", "junior", "party", "teams", "chaos", "101"] },
    "action-timing": { title: "Timing action cards", tip: "Save draw and skip cards for when the next player is close to winning.", games: ["classic", "mercy", "flip", "attack", "flex", "go", "party", "teams", "chaos", "101", "eights"] },
    "hand-size": { title: "Emptying your hand", tip: "Play the cards that are hardest to get rid of first.", games: ["eights", "101", "president", "rummy", "classic", "cheat"] },
    "risky-draw": { title: "Drawing too much", tip: "Count your points before you take another card. Stop when the risk is too high.", games: ["blackjack", "ochko"] },
    "stand-early": { title: "Stopping too early", tip: "With a low total, one more card is usually safe.", games: ["blackjack", "ochko"] },
    "defence-cost": { title: "Defending efficiently", tip: "Beat an attack with the smallest card that works, and avoid using trumps on low cards.", games: ["durak-throw", "durak-transfer", "durak-combined", "akulina"] },
    "take-or-defend": { title: "When to take the cards", tip: "Sometimes taking cards now is cheaper than giving away your best cards.", games: ["durak-throw", "durak-transfer", "durak-combined", "akulina"] },
    "attack-choice": { title: "Choosing an attack", tip: "Attack with low cards and with ranks you hold more than once.", games: ["durak-throw", "durak-transfer", "durak-combined"] },
    "card-memory": { title: "Remembering cards", tip: "Use the cards that have already been played to guess what is still out there.", games: ["fish", "hearts", "spades", "thousand", "cheat", "rummy", "gin", "canasta"] },
    "ask-choice": { title: "Asking smart questions", tip: "Ask for ranks you hold most, and for cards someone recently asked for.", games: ["fish"] },
    "bluff-call": { title: "Calling bluffs", tip: "Call when the claim is impossible or very unlikely from the cards you hold.", games: ["cheat"] },
    "meld-timing": { title: "Laying down sets", tip: "Lay down sets and runs before you get caught with many points in your hand.", games: ["rummy", "gin", "canasta"] },
    // Added with Gin Rummy (7.2).
    "deadwood": { title: "Cutting deadwood", tip: "Throw away high cards that are not in a meld, and keep your melds together.", games: ["gin"] },
    "knock-timing": { title: "Knocking at the right time", tip: "Knock as soon as your deadwood is low enough, unless gin is one card away. Gin cannot be undercut.", games: ["gin"] },
    // Added with Cribbage and Speed (7.2).
    "crib-discard": { title: "Choosing cards for the crib", tip: "Keep the four cards that score together. Give your own crib fives and pairs, and give the dealer's crib cards that do not work together.", games: ["cribbage"] },
    "pegging": { title: "Scoring in the play", tip: "Make 15 and 31, pair the last card, and avoid leaving the count at 5 or 21 for your opponent.", games: ["cribbage"] },
    "speed-chains": { title: "Chaining cards in Speed", tip: "Play the card that lets your next card follow, and keep both piles open for your hand.", games: ["speed"] },
    "bid-accuracy": { title: "Bidding well", tip: "Count your sure winners before you bid.", games: ["spades", "thousand"] },
    "tempo": { title: "Making progress every turn", tip: "Prefer moves that bring you closer to winning, not only safe ones.", games: [] },
    // Added for post-match reviews (7.1): Solitaire checks and Poker.
    "reveal-cards": { title: "Uncovering hidden cards", tip: "Moves that turn over a face-down card usually help most. Make them before you turn a new card from the pile.", games: ["solitaire"] },
    "foundation-timing": { title: "Building the home piles", tip: "Move Aces, twos and other safe cards to the home piles as soon as you can.", games: ["solitaire"] },
    "pot-odds": { title: "Calling the right bets", tip: "Compare the chips you must add with the chips you can win. Give up weak hands when the bet is big.", games: ["poker-holdem", "poker-draw"] },
    "value-bet": { title: "Playing strong hands", tip: "With a strong hand, bet or raise so the pot grows, and do not give up a hand that is likely to win.", games: ["poker-holdem", "poker-draw"] },
    "draw-choice": { title: "Choosing cards to exchange", tip: "Keep pairs and cards that work together. Exchange lonely low cards.", games: ["poker-draw"] },
    // Added with Canasta and Egyptian Ratscrew (7.2).
    "pile-control": { title: "Controlling the pile", tip: "Take the pile when it is big and you can use its top card. Do not throw cards the next player can use to take it.", games: ["canasta"] },
    "slap-timing": { title: "Slapping at the right time", tip: "Slap only a double or a sandwich, and slap it before anyone else. A wrong slap costs you a card.", games: ["ratscrew"] },
  };
  // Mastery levels: [name, experience needed, average accuracy needed over the last 10 analysed matches].
  const LEVELS = [
    ["Newcomer", 0, 0],
    ["Learner", 60, 0],
    ["Skilled", 250, 62],
    ["Advanced", 700, 72],
    ["Expert", 1600, 81],
    ["Master", 3200, 89],
  ];
  const isObj = (x) => x && typeof x === "object" && !Array.isArray(x);
  const int = (x, max = 1e9) => (Number.isFinite(+x) ? Math.max(0, Math.min(max, Math.floor(+x))) : 0);
  const okId = (x) => typeof x === "string" && /^[a-z0-9][a-z0-9-]{0,39}$/i.test(x);
  function cleanGame(x) {
    if (!isObj(x)) return null;
    const t = {};
    if (isObj(x.t)) for (const k of Object.keys(x.t)) if (TAGS[k]) t[k] = int(x.t[k]);
    return {
      n: int(x.n), mv: int(x.mv), best: int(x.best), good: int(x.good), inacc: int(x.inacc),
      mist: int(x.mist), blun: int(x.blun), xp: int(x.xp), at: int(x.at, 9e15),
      acc: (Array.isArray(x.acc) ? x.acc : []).map((a) => int(a, 100)).slice(-MAX_ACC), t,
    };
  }
  function cleanReview(x) {
    if (!isObj(x) || !okId(x.id) || !okId(x.g)) return null;
    return { id: x.id, g: x.g, at: int(x.at, 9e15), acc: int(x.acc, 100), mv: int(x.mv), mist: int(x.mist), blun: int(x.blun), won: !!x.won,
      tags: (Array.isArray(x.tags) ? x.tags : []).filter((k) => TAGS[k]).slice(0, 5) };
  }
  function normalize(m) {
    const out = { v: 1, g: {}, r: [], l: { done: [], at: {} } };
    if (!isObj(m)) return out;
    if (isObj(m.g)) for (const k of Object.keys(m.g)) { const g = okId(k) && cleanGame(m.g[k]); if (g) out.g[k] = g; }
    if (Array.isArray(m.r)) out.r = m.r.map(cleanReview).filter(Boolean).sort((a, b) => b.at - a.at).slice(0, MAX_REVIEWS);
    if (isObj(m.l)) {
      out.l.done = [...new Set((Array.isArray(m.l.done) ? m.l.done : []).filter(okId))].slice(-MAX_LESSONS);
      if (isObj(m.l.at)) for (const k of Object.keys(m.l.at)) if (okId(k)) out.l.at[k] = int(m.l.at[k], 9e15);
    }
    return out;
  }
  function loadProfile() {
    try { const p = JSON.parse(localStorage.getItem(KEY) || "{}"); return isObj(p) ? p : {}; } catch { return {}; }
  }
  function read() { return normalize(loadProfile().mastery); }
  function write(m) {
    const p = loadProfile();
    p.mastery = normalize(m);
    try {
      localStorage.setItem(KEY, JSON.stringify(p));
      root.dispatchEvent?.(new CustomEvent("cu-mastery-change"));
      root.dispatchEvent?.(new CustomEvent("cu-economy-change"));
      return true;
    } catch { return false; }
  }
  const avg = (a) => (a.length ? Math.round(a.reduce((s, x) => s + x, 0) / a.length) : 0);
  function levelOf(g) {
    const recent = (g?.acc || []).slice(-10), skill = recent.length >= 3 ? avg(recent) : 0;
    let i = 0;
    for (let k = 1; k < LEVELS.length; k++) if ((g?.xp || 0) >= LEVELS[k][1] && (LEVELS[k][2] === 0 || skill >= LEVELS[k][2])) i = k;
    const next = LEVELS[i + 1];
    return { index: i, name: LEVELS[i][0], skill, next: next ? { name: next[0], xp: next[1], accuracy: next[2] } : null };
  }
  // summary = { id, acc 0-100, mv, best, good, inacc, mist, blun, tags:{tag:count}, won }
  // Returns the updated game record with its level, or null if this review was already recorded.
  function record(gameId, summary) {
    if (!okId(gameId) || !isObj(summary) || !okId(summary.id)) return null;
    const m = read();
    if (m.r.some((r) => r.id === summary.id)) return null;
    const g = m.g[gameId] || cleanGame({}), now = Date.now(), acc = int(summary.acc, 100), mv = int(summary.mv, 500);
    if (!mv) return null;
    g.n++; g.mv += mv; g.at = now;
    for (const k of ["best", "good", "inacc", "mist", "blun"]) g[k] += int(summary[k], 500);
    g.acc = [...g.acc, acc].slice(-MAX_ACC);
    const tags = isObj(summary.tags) ? summary.tags : {};
    for (const k of Object.keys(tags)) if (TAGS[k]) g.t[k] = (g.t[k] || 0) + int(tags[k], 50);
    g.xp += 10 + Math.min(mv, 40) + Math.round(acc / 5) + (summary.won ? 5 : 0);
    m.g[gameId] = g;
    const top = Object.keys(tags).filter((k) => TAGS[k]).sort((a, b) => tags[b] - tags[a]).slice(0, 5);
    m.r.unshift({ id: summary.id, g: gameId, at: now, acc, mv, mist: int(summary.mist, 500), blun: int(summary.blun, 500), won: !!summary.won, tags: top });
    m.r = m.r.slice(0, MAX_REVIEWS);
    write(m);
    return { ...g, level: levelOf(g) };
  }
  function game(id) { const g = read().g[id]; return g ? { ...g, level: levelOf(g) } : null; }
  // Weak spots: tags ordered by how often they happen per analysed match (most frequent first).
  function weaknesses(id, limit = 3) {
    const m = read(), count = {};
    let n = 0;
    for (const [k, g] of Object.entries(m.g)) {
      if (id && k !== id) continue;
      n += g.n;
      for (const [t, c] of Object.entries(g.t)) count[t] = (count[t] || 0) + c;
    }
    return Object.keys(count).filter((t) => count[t] > 0).sort((a, b) => count[b] - count[a]).slice(0, limit)
      .map((t) => ({ tag: t, perMatch: n ? +(count[t] / n).toFixed(2) : 0, ...TAGS[t] }));
  }
  function lessonDone(lessonId) {
    if (!okId(lessonId)) return false;
    const m = read();
    if (!m.l.done.includes(lessonId)) m.l.done.push(lessonId);
    m.l.at[lessonId] = Date.now();
    return write(m);
  }
  // Pure three-way merge used by cloud-sync for cu-profile.mastery (b = last synced, l = local, r = remote).
  function merge(b, l, r) {
    const L = normalize(l), R = normalize(r), out = { v: 1, g: {}, r: [], l: { done: [], at: {} } };
    for (const k of new Set([...Object.keys(L.g), ...Object.keys(R.g)])) {
      const x = L.g[k], y = R.g[k];
      out.g[k] = !x ? y : !y ? x : x.n !== y.n ? (x.n > y.n ? x : y) : x.xp >= y.xp ? x : y;
    }
    const seen = new Set();
    out.r = [...L.r, ...R.r].sort((a, b2) => b2.at - a.at).filter((x) => !seen.has(x.id) && seen.add(x.id)).slice(0, MAX_REVIEWS);
    out.l.done = [...new Set([...R.l.done, ...L.l.done])].slice(-MAX_LESSONS);
    out.l.at = { ...R.l.at };
    for (const [k, v] of Object.entries(L.l.at)) out.l.at[k] = Math.max(v, out.l.at[k] || 0);
    return out;
  }
  root.CUMastery = { KEY, TAGS, LEVELS, read, write, record, game, levelOf, weaknesses, lessonDone, merge, normalize };
})(typeof window !== "undefined" ? window : globalThis);

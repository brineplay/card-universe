# Adding a game (7.2 game modules)

Gin Rummy (`party-games/gin.js`, `party-games/gin-ui.js`, the `gin` entry in `games-meta.js`) is the reference.
The next seven games use these ids, which `backend/clubs/service.cjs` GAMES already accepts:
`cribbage`, `speed`, `euchre`, `canasta`, `bridge`, `ratscrew`, `pinochle`.
`speed` and `ratscrew` are real-time games (`realtime: true`). The others are turn-based.

A new game touches three new files, plus one entry in each of `games-meta.js`, `sw.js` and
`dev/i18n/out/xNN.txt`. Do not edit party.js, economy.js, the coach-* files, library.html or index.html:
they all read the registry.

## 1. Engine module: `party-games/<id>.js`

- [ ] Wrap the module in an IIFE that works in a page, in the analyser worker and in Node. Get PartyEngine from
      `root.PartyEngine` or from `require("../party-engine.js")`, and get the bot framework from `root.CUBots` or
      from `require("./bots.js")`.
- [ ] Call `E.register(mod)` with `{id, name, nameRu, compatible(n), create(n,H), legal(s,p,H), apply(s,p,a,H),
      view(s,p,H), bot(s,p,legal,H)}`. Optional fields: `valid`, `realtime`, `stale`, `coach`, `analyzer`.
  - [ ] Use only the seeded helpers in `H`: `H.rand`, `H.deck52()`, `H.shuffle`. Never call `Math.random`, so a seed
        replays the same match.
  - [ ] Keep `s.actor`, `s.phase`, `s.winners`, `s.h[]` (hands) and `s.deck` (stock) in the state. The generic view
        adds `id, kind, n, actor, phase, rev, winners, counts, stock, hand, legal, seat`.
  - [ ] Put only what seat `p` may see in `view(s,p)`. Opponents' hands are counts, never cards.
        dev/games-check.cjs has a "view shows no hidden cards" test to copy.
  - [ ] For turn-based games, `legal(s,p)` returns `[]` for every seat except the one that must act. A seat that is
        not the actor may still act when `legal(s,p)` gives it moves (gin's "next hand" button works this way).
  - [ ] For real-time games, set `realtime: true`, let `legal(s,p)` return moves for every seat that may act now, and
        add `stale(s,p,a,seenRev)` only if a move made against an older `rev` can still be valid. Otherwise the host
        refuses it and sends a snapshot with `late: true`, which the UI shows as "Too late!".
- [ ] Bots: `bot(s,p,legal,H)` reads `CUBots.config(s,p)`, which returns `{level, persona, risk, bluff, patience,
      speed, rand}`. Then:
  - [ ] casual: noisy greedy play (`CUBots.choose(items, score, cfg, rand)`)
  - [ ] normal: a sound heuristic
  - [ ] expert: determinised search. Sample the hidden cards with `CUBots.unknown(all, known)` and run
        `CUBots.search({...})` with a time budget of 30–60 ms a move on a phone.
  - [ ] rollout: a fast policy that the search and the drill checker play out with
  - [ ] Personas change how the bot plays through `risk`, `bluff` and `patience`, but they must never cheat.
- [ ] Coach Max: `mod.coach = {seats, board(v,node,K), label(a,v,hide), topics[4], goal, prepare(s), lessons(K),
      drills(K), recommend(v), why(v,a), nudge(v,a), judge(v,a)}`. Gin's `coach` section shows every field.
  - [ ] Write at least 4 lessons with `K.q(title, text, explain, position, options, goodIndex)`. Build positions with
        a seeded `position(spec)` that sets `handOnly: true`. The good answer must equal `recommend(view)`.
  - [ ] Write at least 2 drills per tag. Each drill is `{id:"dr-<tag>-<id>N", tag, game, text, explain, position,
        options, good, check:"rollout", measure?}`. dev/coach-drills-verify.cjs plays every option out with the
        hidden cards reshuffled, and the answer must come out best.
  - [ ] Write `recommend`, `why`, `nudge` and `judge` from the view only.
- [ ] Review: `mod.analyzer = {memory, public:[types], maxSamples, scrub(s,p), score(s,p), tags(...)}` (see gin).
      coach-analyzer.js picks it up lazily and loads the engine files in its worker from `CUGames.files("engine")`.

## 2. Table UI: `party-games/<id>-ui.js`

`window.CUPartyGames.ui[id] = {board(v,ctx), hand?(v,ctx), actions?(v,ctx), status?(v,ctx), meta?(v,ctx),
seat?(v,i,ctx), result?(v,ctx)}`. Each function returns a Node, a string or an array of them.
party.js draws the seats, avatars, persona line and bot level itself.

`ctx` gives:

| Helper | What it does |
| --- | --- |
| `v, room, me, players, lang, T(en,ru), el, button, realtime, late, pending` | Basic view and room data. `T` gives inline Russian (English is the translation key). |
| `name(i), persona(i), mine, legal, can(type), acts(filter)` | Seats and legal moves. |
| `doMove(a)` | Sends a move: host-authoritative online, local otherwise. |
| `rerender()`, `notice(text)` | Redraws the table; shows a notice. |
| `card(c,{onClick,legal,chosen,cls,small,title,disabled})`, `back(o)` | Card faces with the player's cosmetics. |
| `select` (a Set), `data`, `toggle(id,max)`, `clear()` | Multi-card selection that survives rerenders within a round. |
| `react(node)` | An instant pop on tap, before the host replies. |
| `panel(title,...kids)`, `scores({head,rows,foot})`, `trick(plays,{lead,winner})`, `melds(groups)`, `bids({title,options})` | Shared building blocks: bidding panels, tricks, meld tables and score boards. |

- [ ] Check the table at 390x844 and at 1366x900 with long ru, cs and de strings. Card fans must not scroll
      sideways. Use party.css `cu-gm-*` and add game styles under a `.<id>-*` prefix (dark felt and gold).

## 3. Registry entry in `games-meta.js`

- [ ] Add `define({id, name, nameRu, family, players, realtime?, icon, art, accent, desc, files:{engine,ui},
      rules:[{t,x}], variant, quest, ach:{icon, extra}, stats(v,seat), coach:{tags}, cosmetics})`. The field notes
      are at the top of the file.
- [ ] The entry alone gives you all of these:
  - the library tile and mode count, and the Home tile count (`[data-cu-mode-count]`, `data-new-label`)
  - the party picker and "New games" filter
  - the rules modal with a "House rules" section
  - the solo setup with a bot level select
  - economy GAMES, QUEST_GAMES, questDestination, the names, the `game-<id>` achievement set and the extra
    lines counted by `stats`
  - coach-entry, and Coach Max lessons, drills and review
- [ ] If a module file is missing or fails, the game appears nowhere.
- [ ] New mastery tags are only needed when the existing ones do not fit. Add them to coach-mastery.js TAGS with
      the game's id in `games`, add tips to coach-drills.js STEPS, and translate the title and tip.

## 4. Assets, translations, version

- [ ] Add both files to `sw.js` ASSETS with the current `?v=`. Do not bump the version.
- [ ] Add a new `dev/i18n/out/xNN.txt` that covers:
  - the rules, variant, desc and achievement names and descriptions
  - every UI string
  - lessons, drills, topics, goal and why/nudge/judge
  - practice board labels and analyser phrases
- [ ] Write keys with dynamic parts as patterns: `Take {0}`, `{0} scores {1} points` (with plural forms where a
      language needs them).
- [ ] Do not override existing keys. Compare against the built pack before you commit.
- [ ] Run `node dev/i18n/build.cjs`, then play in ru, cs and de, then run `git checkout lang/`. Commit only the .txt.

## 5. Tests

- [ ] `node --test dev/games-check.cjs`: add the game's tests, modelled on the gin ones:
  - rules and scoring edge cases
  - a meld finder or trick-winner test against brute force, where the game has one
  - view privacy
  - more than 1000 bot matches across levels and personas
  - same seed gives the same match
  - expert beats normal over paired deals
  - the expert's time per move
- [ ] `node dev/engine-check.js`: registered modules are bot-played automatically, and the drills are verified.
- [ ] `node dev/coach-drills-verify.cjs`
- [ ] `node dev/games-e2e.cjs`: add a solo walkthrough from library.html to the end with the review, a Coach Max
      lesson, a 2-player party round, and the language fit checks. Real-time games also get the
      host + guest + bot race, like the `race` toy in `dev/toy-realtime.js`.
- [ ] The existing suites must still pass:
  - party-scenarios, party-sweep, pages-smoke, regression-checks and monkey
  - compat-check
  - the coach tests
  - backend `npm test`, `test:arena-logic` and `test:clubs-logic` (only if the backend was touched)
- [ ] `party-engine.js` must stay byte-identical to `backend/arena/party-engine.js`. Never add game files under
      `backend/arena/party-games` (its `index.js` stays empty). Arena play of module games is a separate step.

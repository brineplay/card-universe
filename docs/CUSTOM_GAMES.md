# Custom games (7.4)

A custom game is one of six base games with house rules: Durak, Crazy Eights, UNO, Hearts, Gin Rummy or Speed.
Players make one in the editor, save it, share it by link or code, and play it with bots or friends.
Custom games are just for fun. They are never ranked.

## Where players find it

- **Library**: the "Custom games" panel under the game tiles (`library.html`, `#cuCustomEntry`) shows the
  latest three saved games and links to the editor.
- **Editor**: `custom.html`. Addresses: `custom.html` (my games), `#new=<base>` (standard rules),
  `#edit=<id>` (a saved game), `#play=<code>` (a game a friend shared).
- **Party picker**: the host's **Custom** filter lists saved games, takes a pasted code or link, and links to the
  editor. A chosen custom game is pinned at the top of the picker for everyone in the room.
- **Solo**: `party.html?solo=1&custom=<code>` starts a game with bots. `party.html?custom=<code>` opens the
  party page with the game already chosen.

## What can be changed

Every base game has a turn timer (off, 15, 30, 60 or 90 seconds; Speed has no turns) and the fewest and most
players. Bots fill empty seats. In a party room the custom game's timer replaces the room's turn timer
setting, which is locked while a custom game is chosen. When the timer runs out, the app plays a move for the player.

| Base | Options |
| --- | --- |
| Durak | 36 or 52 cards, starting hand 4 to 10 (also the refill size), transfers, cards per bout (up to the defender's cards, at most 6, or 5 in the first bout then 6), who may throw in (everyone or only the defender's neighbors) |
| Crazy Eights | 52, 36 or 54 cards (2 jokers, which are wild and can make the next player draw 2, 4 or 5), starting hand 3 to 10, wild, skip, reverse, draw-two and play-again ranks, stacking draw cards, draw one or draw until you can play, one hand or first to 50, 100, 200 or 500 points |
| UNO | starting hand 3 to 10, stacking Draw Two and Wild Draw Four, sevens and zeros, Wild Draw Four any time, draw one or draw until you can play, one hand or first to 100, 250 or 500 points |
| Hearts | passing (none, left, right, across, or rotating left, right, across, keep), queen of spades 13, jack of diamonds −10, shooting the moon, hearts must be broken, no points on the first trick, one hand or play until someone reaches 50 or 100 |
| Gin Rummy | starting hand 7 to 10, knock limit 0 to 10 (0 means gin only), gin bonus, undercut bonus, box and game bonuses, play to 50 to 500 points |
| Speed | cards in hand 3 to 7, draw piles of 10 to 20 cards, side piles of 3 to 6 cards, king and ace connect, same rank also plays |

Every option changes how the engine plays: `dev/custom-check.cjs` plays the same seeds with the same
deterministic bots for every value of every option and fails if any value plays exactly like the standard rule.

## Rules that are checked before play

`CUCustom.check(rules)` returns errors, which block playing and sharing, and warnings, which only explain.

- Errors: the fewest players above the most players; more cards dealt than the deck holds; one rank given two
  effects; a rank a 36-card deck doesn't have; stacking without a draw card; a Speed hand bigger than its pile;
  Speed piles that need more than 52 cards.
- Warnings: neighbors-only throwing in with fewer than 4 players; a reverse card with exactly 2 players; no wild
  card; passing across with an odd number of players; rotating passes in a one-hand game; shooting the moon without
  the queen; a knock limit of 0; Speed with neither king and ace connecting nor same-rank plays.

The editor shows each problem next to its option and lists them above the form. A room can't start a custom game
that doesn't fit its number of players; the host sees "This custom game is for 3–4 players."

## Sharing

A share code is `<base letter>1<one base-36 character per option>.<name in base64url>`, for example
`D103016000.QmlnIGR1cmFr`. The short code for typing or reading aloud leaves the name out and groups the rest:
`D103-0160-00`. Links are `custom.html#play=<code>`. The editor's share dialog has the link, the short code, a QR
code and the phone's share sheet. Codes from a newer version, or broken ones, show a clear message.

## Saves

Saved games live in `cu-profile.customGames`: `[{id, c (share code), u (updated, ms), d? (deleted)}]`, at most
40 games. `cloud-sync.js` merges this key per game with `CUCustom.merge()`: the newest change to a game wins, and a
deleted game stays as a small marker for 60 days so another device can't bring it back. No new top-level save key
and no backend change were needed.

## Never ranked: coins, quests and everything else

| | Custom game |
| --- | --- |
| Arena, ranked rating, championships | Not available. Custom games can't be picked during championship rounds, and a random or voted game replaces a custom choice. The Arena only creates standard games. |
| Achievements, quests, daily and weekly goals | Never count. Results are recorded as `kind: "custom"` in the economy history, and every quest, achievement and statistic only reads `kind: "match"`. |
| Game statistics, mastery, Coach Max reviews | Not recorded. The coach and the match analyser are off in custom games. |
| Coins | 5 coins for each finished game, win or lose, for up to 10 games a day (`CUEconomy.recordCustom`). The same game is never paid twice. |

The flat reward keeps custom games worth playing without making them a way to farm coins: rules that make a game
very short pay the same as any other game, and the daily cap stops at 50 coins.

## Code

| File | What it does |
| --- | --- |
| `custom-rules.js` | The rules model (`window.CUCustom`, also a Node module): options, defaults, `normalize`, `check`, share codes, saved games, the library panel |
| `custom.html`, `custom.js`, `custom.css` | The editor page |
| `custom-party.js` | The party page parts: the "Custom game · Unranked" strip with scores, the rules dialog, the picker tiles, the solo notes |
| `party-engine.js` | `create(id, n, seed, rules)` and `compatible(id, n, rules)`; the Durak, Crazy Eights, UNO and Hearts rules. `backend/arena/party-engine.js` is an identical copy. |
| `party-games/gin.js`, `party-games/speed.js` | The Gin Rummy and Speed rules |
| `party-games/classic-bots.js`, `party-games/speed-ui.js` | Bots read `view.rules`; the Speed hint follows the rules |
| `party.js` | Custom games in rooms and solo, the timer, the flat reward, no ranking |

A game without a rules object takes exactly the old code path, so standard games are unchanged.

### Adding an option

1. Add it to the base game's `options` and `defaults` in `custom-rules.js`. Append it at the end of the list: the
   share code is one character per option in list order, so existing codes keep working.
2. Make the engine read it from `s.rules` (or the module's `rules`) and make the bots read it from `view.rules`.
3. Add the label, values and help text to a new `dev/i18n/out/xNN.txt`, with a `Label: {0}` pattern for the
   one-line summary.
4. `node --test dev/custom-check.cjs` must pass: it fails until the new option changes the game.

## Tests

- `node --test dev/custom-check.cjs`: validation, share codes, saved games and their merge, the deal for every
  base, every option changing the game, random valid rules played to the end by every bot level
  (`CUSTOM_N=300` for the long run), and the Arena engine copy.
- `node dev/custom-e2e.cjs [editor|shared|library|solo|party|timer|lang]`: the editor on a phone, a shared link,
  the library panel, each base game played solo with bots to the result and the reward, an online room with a guest
  and a bot, the custom turn timer, and the new screens in Russian, Ukrainian and German. Serve the repo on port 8080 and run
  `node dev/peer-server.cjs` first.

# Card Universe dev tooling

Local test tools. Nothing in this folder is loaded by the game, and the service worker does not cache it.

## Setup (once)

```
cd dev
npm install            # peer server, PeerJS 1.5.5, Playwright
npx playwright install chromium   # skip if a Chromium is already available
```

## Run

Open two terminals from `dev/`:

```
npm run serve          # static site on http://127.0.0.1:8080
npm run peer           # local PeerJS signalling server on 127.0.0.1:9000
```

The browser tests reroute the PeerJS CDN script to the local copy and point it at the local signalling server, and block every other outside host (Firebase stays offline). No live service is touched.

| Command | What it checks |
|---|---|
| `npm run engine` | Coach Max guided routes replay, lesson answers, and bot play of every party mode at every player count (no browser) |
| `npm run party` | Host plus two guests: join, chat, rename, host impersonation, kick, spectator, vote, reconnect mid-match, bot takeover |
| `PLAYERS=3 npm run sweep` | Plays every party game to the end through the UI (`ONLY=hearts,spades PLAYERS=4` to pick games) |
| `npm run pages` | Loads every page on desktop and phone sizes; reports JS errors and horizontal overflow |
| `npm run monkey` | Random clicks on every solo page; reports JS errors |
| `npm run haptics` | Vibration on card plays: Android-style vibrate on your plays only, the Settings switch, and the iPhone tap overlay on playable cards (simulated in Chromium) |
| `npm run regressions` | Browser checks for fixed bugs (plain-HTTP LAN play, UNO styles, reduced motion, profile save, poker resume) |
| `npm run saves` | Cloud-save scenarios on a fake Firebase with two devices: guest to new account, offline play on one device while another plays (merge), damaged local save, reward claimed on one device, account switching, closing the tab right after a win, purchases on two devices, large save size |
| `npm run stats` | Statistics on the 6.1.x Firebase release only. From 6.2.0 statistics run on the account server: see `backend/test/stats.test.js` and the statistics check in `backend/test/e2e/site.e2e.cjs` |
| `node support-check.cjs` | 7.4 Help & feedback and What's new without a server: the What's new data matches the release notes, pages on phone and desktop, the draft is kept, Menu and Settings links and badges, the Home note once after an update |
| `node career-check.cjs` | 7.9 Career (the Card Voyage): the ladder and its reward claims (closed stages refused, a stage pays once, boss items), the cloud merge, every stage's setup starting on its game page, real matches on library, UNO and party pages ending in the career result, and the career without internet |
| `node lounge-check.cjs` | 7.10 lounge and pets: adopting (first pet free), XP, level rewards and titles paid once, the daily treat, looks locked by level, lounge slots take only owned things, lounge codes (round trip, junk refused, QR size), the cloud merge, the pet by your cards in a real game, the lounge page and Home card, the page from the offline copy, two phones in a nearby party room seeing each other's pet and lounge, and a lounge QR code read by a camera |
| `node --test path-check.cjs` | 7.11 Learn step by step (coach-path.js): every step of every game's lesson path builds, the right answers are accepted and the wrong ones refused, lessons are seeded, the saved progress (stars, unlocking, jump tests, streak, daily goal), the cloud merge, and buying infinite hearts |
| `node nearby-check.cjs` | 7.5 nearby play without internet: host and two guests connect by QR code only (no signalling server, every outside address blocked, pages loaded from the offline copy), one guest scans with a fake camera (jsQR), a match runs, and a dropped guest gets their seat back |
| `node host-vanish.js` | A guest notices when the host disappears without closing |
| `PEERPID=<pid> node signal-restart.js` | Host keeps accepting guests after the signalling server restarts (kills and restarts `peer-server.cjs`) |

Set `BASE=http://127.0.0.1:8081` to run the same tests against another checkout. Screenshots go to `dev/out/`.

## Releasing

`python3 dev/bump-version.py 6.1.1 6.1.2` updates every `?v=` cache-busting query, the service-worker cache name and the visible version labels. Add `UPDATE_x_y_z.txt` and a README.txt entry by hand, then run `node dev/build-whats-new.cjs` so the What's new page and the Home note show the new release (`--check` tells you if it is out of date).

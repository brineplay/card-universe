CARD UNIVERSE 7.14.0 — A PREMIUM NEW LOOK

INSTALL: release on top of 7.13.1. Only the game files change: no server changes, no database migration, no new settings, and every account, coin, achievement, save and lesson star is kept. Asset versions are bumped (?v=7140). Two new files: premium.css and premium.js (also in the offline copy). The 7.13 layouts for every device are kept.

NEW:
- A new look everywhere: deep emerald and gold, one typeface, softer glass panels, and the same buttons, cards and headers on every screen. Gold is kept for the main action on each screen.
- Clean line icons in place of emoji on Home, the menu, the Play switcher, settings, quests, profile, the Arena, the admin pages and the game buttons. They follow the colour of the UI style you equip.
- Motion that feels like a real table: screens rise in gently, buttons press in with a spring, new cards slide into your hand, players arriving in a party lobby pop in, coins count up with a "+N", and a win ends with gold confetti and a Victory badge (a loss gets a calm Defeat badge). Nothing waits for an animation, and "Reduced motion" in Settings (or your device's setting) turns all of it off.
- Your turn is impossible to miss: the player whose turn it is glows, and when it is yours your hand lights up and says "Your turn" (in every language), in UNO, Durak, the other card games, Blackjack and Twenty-one.
- Each big game has its own table: UNO a midnight table that glows in the colour in play, Durak a warm lamp over the felt, Blackjack a teal felt with its arc, and Poker an oval table with a leather rail, a turn pill and cards that flip onto the board.
- On iPads and computers the names, card counts, trump and table messages are bigger and easier to read.
- Headers, back buttons and page titles line up the same way on every page. Career and the Story keep their own sea and night colours.

FIXED:
- UNO on a phone turned sideways: the swipe hint printed over the UNO!, Draw and Pass buttons, and the buttons overlapped each other. The buttons now keep to their own space and the table shows both piles in full.
- UNO's fullscreen button showed an empty box on some phones; it has an icon again.

CHECKED: every page at 390×844, 360×740, 844×390, 820×1180, 1180×820 and 1440×900; UNO, Durak, Blackjack and Poker played on phone, sideways phone, iPad and computer; English, Russian, German and Czech. dev/pages-smoke.js, dev/regression-checks.js, dev/phone-nav-check.cjs (3,140 checks), dev/party-scenarios.js and dev/party-sweep.js with 3 players (every party game to the end) pass with no errors. Tested on staging before going live.

CARD UNIVERSE 7.13.1 — WRITE A NAME ON THE ACE

INSTALL: release on top of 7.13.0. Only the game files change: no server changes, no database migration, no new settings, and every account, coin, achievement, save and lesson star is kept. Asset versions are bumped (?v=7131) and the language packs carry the new text (language pack version 7131).

NEW:
- Tear the ace: type a name in "Whose ace?" and the ace becomes that person's. The name is written across the ace in marker and tears with it, and the screen says "Tear Mark's ace" (in Russian "Порвать туза Марка", with the name in the right form: Марк → Марка, Оксана → Оксаны, Дядя Ваня → Дяди Вани). The name stays for "Tear another" until you change or clear it. It works with every card design and in every language, and like the rest of Tear the ace it is never saved or sent.
- Tear the ace on a phone turned sideways: the words and the name are on the left and the ace on the right, so the ace keeps its size instead of shrinking to a stamp.

CHECKED: Tear the ace opened from a match end screen at 390×844, 375×667, 844×390 and 667×375, with no name, a short name, a two-word name and a 20-letter name, on the classic white ace and the Gold Luxury design, in English and Russian (and the name forms in Ukrainian, Polish and Czech): swipe and tap tearing, Tear another keeps the name, ✕ clears it, nothing scrolls sideways and no errors. dev/pages-smoke.js passes.

CARD UNIVERSE 7.13.0 — A NEW LOOK ON EVERY DEVICE

INSTALL: release on top of 7.12.4. Only the game files change: no server changes, no database migration, no new settings, and every account, coin, achievement, save and lesson star is kept. Asset versions are bumped (?v=7130). Two new files: look.css and look.js (also in the offline copy).

NEW:
- Every device gets its own layout. Phones keep the bottom bar. A phone turned sideways gets a slim side rail, and games put your hand on the left and the buttons on the right, so nothing needs scrolling and text keeps its size. An iPad held upright gets a full-width bottom bar and a two-column Home. An iPad held sideways and computers get a side rail on the left and a wider two-column Home, so more fits without scrolling.
- Games fill the screen on every device instead of needing a scroll on iPads and computers. On a bigger screen the table and the cards grow to use the room; on a small one the table shrinks only as far as it stays readable.
- Big hands (Hearts, Spades, President, Cheat and any hand of 8 or more cards) are laid out in two readable rows instead of one row of thin slivers. Covered cards show their rank and suit in the corner.
- "Play with friends" is now in every game setup (Card games and UNO) and second in the Play switcher, so you no longer have to go back to Home to start a party room for the game you picked.
- Home puts Play right under the welcome card, then Your games, the daily challenge and the rest.

FIXED:
- UNO cards and card suits lost their colours when a UI style from the shop was equipped: in UNO Blitz and the other weekly modes, same-device UNO and every party game, every card looked the same. The colours show again with every UI style.
- The party room code showed as a column of digits on phones. The room card is redesigned: the code on one line in large letters, with Invite QR, Copy code, Name and Leave as even buttons under it.
- Party room settings: "05 max" and other labels squashed together on phones are spaced out again.
- During a party match the room header is one slim bar, so the table and your hand get the screen.
- Coach Max's tip during play is a small note in the corner that leaves after 8 seconds instead of covering the table.
- Holiday snow and the hand layout note no longer cover the cards while you play.
- Help notes on Home no longer show behind the game tiles.

CHECKED: every party game solo with bots at 390×844, 844×390 (sideways), 820×1180 (iPad), 1180×820 (iPad sideways) and 1440×900, with no page scrolling while playing; Card games, UNO and every weekly mode, Solitaire, Poker, Puzzles, lessons, career, story, card tricks and replays from their own entry points; same-device UNO with a UI style; online party rooms with two guests; dev/pages-smoke.js, dev/phone-nav-check.cjs (3,140 checks), dev/haptics-check.cjs, dev/regression-checks.js, dev/party-scenarios.js, dev/party-sweep.js and dev/career-check.cjs.

CARD UNIVERSE 7.12.4 — SCROLL AND LEAVE ON EVERY PLAY SCREEN

INSTALL: release on top of 7.12.3. Only the game files change: no server changes, no database migration, no new settings, and every account, coin, achievement, save and lesson star is kept. Asset versions are bumped (?v=7124).

FIXED:
- Lessons on phones: the Check / Continue bar at the bottom (with Max's "Great!" or "Not quite.") covered the cards and the answer choices, and you could not scroll down to them. The lesson now keeps room above that bar, so everything shows, and a long lesson screen scrolls all the way to its end.
- Coach Max's guided match and Rules & examples on phones had no way out: the small ← in the corner that 7.12.2 added to screens without a back button of their own never showed. It shows again, and on the Coach Max page it takes you back to the lessons (the path and the list of games). Replays and Coach Max's match reviews get their ← too.
- A play screen that scrolls keeps where you scrolled it when something on it changes, instead of jumping back to the top.

CHECKED: Coach Max lessons on 375×667 phones (Gin Rummy, Canasta and Bridge at the Expert level, right and wrong answers: nothing hidden under the bar, every part reachable by scrolling), the guided match and Rules & examples (the ← shows and goes back to the lessons), dev/phone-nav-check.cjs, dev/pages-smoke.js, dev/coach-e2e.cjs, dev/puzzles/walkthrough.cjs, dev/replays-check.cjs and dev/magic-check.cjs.

CARD UNIVERSE 7.12.3 — CHEAT PLAYS LIKE «ВЕРЮ — НЕ ВЕРЮ»

INSTALL: release on top of 7.12.2. Only the game files change: no server changes, no database migration, no new settings, and every account, coin, achievement, save and lesson star is kept. Asset versions are bumped (?v=7123) and the language packs carry the new text (language pack version 7123).

NEW:
- Cheat now follows the Russian rules of Верю — не верю. All cards are dealt (36 cards for 2–4 players, 52 for 5–6). On your lead you put 1, 2 or 3 cards face down and say their rank, for example "3 × K". You can tell the truth or fib.
- The next player has three choices: add 1–3 more cards "of the same rank", say "I believe" (the turn passes on to the next player, who decides about the same cards), or say "Don't believe!" and turn the last cards over.
- If any of the turned cards is not the rank that was said, the fibber takes the whole pile and the checker leads the next round. If they were all true, the checker takes the pile and the next player leads.
- If everyone believes, the pile is set aside face down and the player who put the last cards leads again.
- Four cards of one rank leave your hand at once (face up, for everyone to see). The first player with no cards left wins, as long as the cards they put down last are not caught as a fib.
- On the table you see the pile, who said what ("James: 2 × 6"), the cards you are about to put down (only to you), and after a check the turned cards and who took the pile.
- Bots bluff, add and check by the odds from their own hand (how many of that rank they hold), and the bold ones fib more. Coach Max's Cheat lessons, practice drills and guided match teach the new rules.

CHECKED: dev/engine-check.js (guided routes, lessons, bot play of every party mode at every player count), dev/coach-drills-verify.cjs, node --test dev/path-check.cjs, node --test dev/games-check.cjs, node --test dev/bots-classic.cjs, Cheat played to the end against bots on a 390×844 phone in English and Russian, the Coach Max Cheat lesson on a phone, and the new text in all 9 other languages.

CARD UNIVERSE 7.12.2 — NO SCROLLING WHILE YOU PLAY, EVERYWHERE

INSTALL: release on top of 7.12.1. Only the game files change: no server changes, no database migration, no new settings, and every account, coin, achievement, save and lesson star is kept. New files: phone-fit.js and phone-fit.css, kept on the device for playing without internet. Asset versions are bumped (?v=7122).

NEW:
- Every screen where you play now fits one phone screen held upright, not only the card games, UNO and the party table. That covers daily puzzles, lessons and practice hands with Coach Max, card tricks (Watch Max and Perform), Poker (Texas Hold'em and Five-Card Draw), Solitaire, replays, Coach Max's match reviews and Arena matches.
- While you play, the rest of the page and the bottom bar step aside and the page itself never scrolls. When a screen holds more than fits, everything on it is drawn a little smaller so you still see all of it. Only a very long text, too small to read if shrunk further, scrolls inside its own screen.
- A play screen that has no back button of its own gets a small ← in the corner, which takes you back the same way as the page's own back link.

CHECKED: every page of the game on 390×844 and 375×667 phones, with the play screens opened (puzzles at every level, lessons, practice with Max, card tricks, both kinds of poker, Solitaire); dev/pages-smoke.js, dev/phone-nav-check.cjs, dev/puzzles/walkthrough.cjs, dev/magic-check.cjs, dev/magic-show-check.cjs, dev/coach-e2e.cjs, dev/coach-review-walk.js, dev/replays-check.cjs, dev/story-check.cjs, dev/career-check.cjs and dev/offline-all-check.cjs.

CARD UNIVERSE 7.12.1 — ONE SCREEN FOR EVERY GAME

INSTALL: release on top of 7.12.0. Only the game files change: no server changes, no database migration, no new settings, and every account, coin, achievement, save and lesson star is kept. Asset versions are bumped (?v=7121).

NEW:
- No more scrolling in a game on a phone held upright. The game is one screen, like a mobile card game: a slim bar at the top, the table in the middle and your hand with its buttons at the bottom. The page itself never moves. On the Card games page, in UNO and at the party table.
- Your whole hand always fits across the screen. When the cards don't fit side by side they overlap a little, like a hand held in real life, instead of running off the right edge. A card that is mostly covered shows only its clear corner.
- The table makes room for itself: the opponents are a slim strip along the top (name, card count and card backs), and when a table holds more than fits on a short phone, everything on it is drawn a little smaller so you still see all of it.
- While a game is on, the top bar is one slim line: the language picker and version wait on the menu screens, Fullscreen is just its icon, and the scoreboard is one row of names and points with a small ↺ to reset it. At the party table the room bar and the game's title are one slim line each.
- Home has a cleaner look on phones: the Play buttons are tidy rows with the picture on the left and the name on the right, daily challenges and the pet lounge are full-width rows with the streak number as a small tag on the flame, and Clubs is one short row. Nothing sits on top of anything any more.
- Administrators: the bots' cards (👁 and 🛠️ → See other hands) float over the top of the table instead of pushing the table and your hand down, so the screen keeps its size whether they are shown or not.

FIXED:
- Home on phones: the Play buttons' icons covered the game names, and the daily challenges flame and its number covered the heading.
- Durak and other games on phones: the hand could run off the right edge of the screen, hiding the last cards.

CHECKED: every game on the Card games page, UNO and the party games (Gin Rummy, Canasta, Hearts, Spades, Bridge, Cribbage, Euchre, Speed, President, Blackjack and more) on 430×932, 390×844 and 375×667 phones; Home at 430, 390 and 360 wide; dev/party-admin-e2e.cjs, dev/pages-smoke.js, dev/phone-nav-check.cjs, dev/games-check.cjs, dev/offline-all-check.cjs, dev/games-e2e.cjs (all but the Coach Max practice hand, which already failed on 7.12.0), dev/games-canasta-e2e.cjs and dev/bots-e2e.cjs.

CARD UNIVERSE 7.12.0 — EVERYTHING FITS ON YOUR PHONE

INSTALL: release on top of 7.11.1. Only the game files change: no server changes, no database migration, no new settings, and every account, coin, achievement, save and lesson star is kept. New file: phone-compact.css (Home, the Card games page, UNO and the party table), kept on the device for playing without internet. Asset versions are bumped (?v=7120).

NEW:
- Less scrolling on phones: on a phone held upright, a game, its table and your hand fit on one screen. The top bar, the game's title and the scoreboard are slim rows, each seat is a short row with the picture beside the name, and the empty parts of the table are smaller.
- Four players sit in two short rows of two, five or six in two rows of three, so names no longer squeeze into narrow columns.
- Long lists of choices, like the bids in Spades or "Ask James · 6" in Go Fish, are a tight grid instead of a tall column.
- Home is about a quarter shorter on phones: every section is still there, in the same order, in smaller cards. Daily challenges and your pet lounge sit side by side, and This season shows two cards to a row.
- The card layout switch above your hand (Row, Rows, Fan) is a slim row without the help line.
- Administrators: the admin tools are a small 🛠️ button next to the game's title (👁 on the Card games page and in UNO) instead of a big panel. The bots' cards show on the table as small real cards in your own card design, sorted like a sorted hand (suits apart, low to high, trump last; UNO cards by colour). Choosing a card from the deck shows the cards left in the deck the same way: tap one, then Add to my hand. The open view follows the game by itself.

FIXED:
- Gin Rummy: the cards in your melds and deadwood were squeezed together and their big middle marks ran into each other. Now the groups use all the room there is, and a card that is mostly covered shows only its clear corner.
- Canasta: the same for your hand, which also needed fewer rows.

CHECKED: every party game (37 modes), every game on the Card games page and UNO started on 390×844 and 375×667 phones; dev/party-admin-e2e.cjs (admin tools behind the new button, peeking, pranks, Gotcha!), dev/pages-smoke.js, dev/phone-nav-check.cjs.

CARD UNIVERSE 7.11.1 — LESSONS THAT BUILD UP STEP BY STEP

INSTALL: release on top of 7.11.0. Only the game files change: no server changes, no database migration, no new settings, and every account, coin, achievement, save and lesson star is kept. Asset versions are bumped (?v=7111) and the language packs carry the new text (language pack version 7111).

FIXED:
- Lessons asked about things they had not taught yet. For example, the very first Gin Rummy lesson could ask what to do after Max knocks, before any lesson said what knocking is, and the second lesson asked about the stock and the discard pile right after the page about the cards. Every game's lessons now build up step by step.
- Beginner level: the first lesson is the "How to win" page and easy card questions (tap a card with hearts, which card is higher). The second lesson asks only about the cards its page just showed ("Look at these cards. Which sentence is right?"). Questions about moves start in the third lesson, right after the page that explains the moves. Harder game moments start at the Easy level.
- A lesson never uses a game word (knock, trick, trump, bid, meld, attack…) before a page of that game has explained it. When a harder question needs a word that no page explains, Coach Max explains it right there in a "📖 New word" box under the question.
- War: "the same number means a war" now says "a battle", the word the War lessons teach.

CHECKED: dev/path-check.cjs (node --test) now also checks that the Beginner level asks only about what its pages showed and that no lesson in any game uses an untaught game word; all lessons of all games built and every right answer checked; the new text through the real translator in all 9 other languages; dev/pages-smoke.js, dev/regression-checks.js, dev/games-check.cjs, dev/phone-nav-check.cjs and dev/offline-all-check.cjs.

CARD UNIVERSE 7.11.0 — LESSONS FROM BEGINNER TO EXPERT

INSTALL: release on top of 7.10.3. Only the game files change: no server changes, no database migration, no new settings, and every account, coin, achievement and save is kept. New files: coach-path.js, coach-path-ui.js and coach-path.css (Learn with Max page), kept on the device for playing without internet. The Learn with Max page now also loads the coins and shop scripts (economy.js and the files that go with it, as on the other pages) so infinite hearts can be bought there. Asset versions are bumped (?v=7110) and the language packs carry the new text (language pack version 7110).

NEW:
- Learn step by step: every game on the Learn with Max page (36 games; Poker keeps its own lessons on the Poker page) now has its own lesson path, from Beginner to Expert, like a language-learning app.
- Five levels in every game: First steps, Play your cards, Smart moves, Tricky spots and Master. Each level has 3 short lessons and a test. Pass the test to open the next level, or take a level's test early to jump ahead.
- A lesson is a few quick questions: tap the right card, pick the best move, count the cards that fit, name a poker hand and more. Easy lessons teach the cards and the rules, hard ones are real game moments where you choose the move a good player makes.
- Coach Max tells you right away if an answer is right, and why. A wrong answer comes back at the end of the lesson so you can try it again.
- Tests have hearts: 3 mistakes (2 at Master level) and the test stops, so practice a little and try again. Lessons have no hearts.
- Infinite hearts: buy them once for 100,000 coins (tap ❤️ Infinite hearts at the top of the lessons, or on the Out of hearts screen) and a test never stops because of mistakes. Mistakes still cost stars. They are saved with your account like anything else you buy.
- Earn up to 3 stars and XP for every lesson, keep a daily streak and choose a daily goal (Relaxed, Regular, Serious or Super).
- "Play with Max" in every level starts a practice match against Max to try what you learned.
- Lessons are for practice: they give no coins, no season pass XP and do not change your stats or rank.
- Your lesson progress is saved with your account, so it follows you to other devices, and it works without internet.
- All new text is in the app's 10 languages, in the same simple words as the 7.10.3 lessons.

FIXED:
- Other languages: some card names inside Coach Max's longer explanations (for example in Durak) stayed in English after the same card had been shown once. They are now translated every time.

CHECKED: every lesson of every game (all 20 steps of every game) is built and every right answer checked by dev/path-check.cjs (node --test), which also checks the infinite hearts purchase and the save; lessons played to the end on a phone in English and Russian; every lesson sentence through the real translator in all 9 other languages; dev/pages-smoke.js, dev/regression-checks.js, dev/games-check.cjs, dev/phone-nav-check.cjs and dev/offline-all-check.cjs.

CARD UNIVERSE 7.10.3 — LESSONS A YOUNG KID CAN FOLLOW

INSTALL: release on top of 7.10.2. Only the game files change: no server changes, no database migration, no new settings, and every account, coin, achievement and save is kept. Asset versions are bumped (?v=7103) and the language packs carry the new text (language pack version 7103).

NEW:
- Every Learn with Max lesson is rewritten in short, plain sentences that a 5 or 6 year old can follow. Hard words are explained the first time they come up, or replaced with simple ones.
- Gin Rummy, Canasta, Cribbage, Bridge, Euchre, Pinochle, Ratscrew and Speed: new lesson pages, questions, hints and answers. Coach Max now explains each move in simple words.
- Gin Rummy now starts with the lesson pages before the first exercise, like the other games.
- The first lesson pages of all the other games (every UNO version, Durak, Hearts, Spades, Rummy, Go Fish, War, 21, Blackjack, Solitaire and the rest) are written in simple words too.
- Lesson pages show real cards next to the rule, for example a group in Gin Rummy, a beaten card in Durak or the cards that cost points in Hearts.
- All new text is in the app's 10 languages.

CHECKED: every lesson sentence through the real translator in all 9 other languages (nothing left in English), dev/engine-check.js, dev/games-check.cjs, dev/coach-drills-verify.cjs, dev/pages-smoke.js, and the lessons on a phone in English and Russian.

CARD UNIVERSE 7.10.2 — PREDICT AND WIN, INVITE REWARDS AND REPLAYS

INSTALL: release on top of 7.10.1. The server runs database migration 024 by itself when it starts (new tables for predictions and invite rewards, replay links for games played on a device); no new server settings and no paid services, and every existing account, coin, achievement and save is kept. New files: arena-predict.js and predict.css (Arena), invite-rewards.js and invite-rewards.css (loaded on every page), replay-local.js and replay-local.css (party games and the replay page); all of them are kept on the device for playing without internet. Asset versions are bumped (?v=7102) and the language packs carry the new text (language pack version 7102).

NEW:
- Predict and win: in Arena → Live, tap 🔮 Predict on a table that just started and pick who wins, or watch first and tap a player. A right pick pays 20 coins, plus 10 more for every right pick in a row (up to 50). Picks close after move 12, you can make 10 a day, never on your own match, and a draw keeps your streak. While you watch, bars show what everyone else picked. Your right picks, streak and coins are at the top of Live.
- Invite rewards: a new Invite tab on the Friends page with your invite link and QR code. When a friend who is new to Card Universe joins with your link and plays 5 games, you get 300 coins and your friend gets 150. Games with bots, friends, nearby and in the Arena all count. You see each invited friend's progress, and you get a notification when a reward is paid.
- Fair play for invites: only new accounts with a verified email count, never your own second account or the same phone, at most 2 friends from your own home internet, games count at most one every 2 minutes, Arena matches against you count at most twice, friend matches don't count, and there are at most 10 rewards a month.
- Replays of your own games: when a game with bots, a party room, a nearby game without internet or a one-device game ends, tap 🎬 Save replay. A win after being furthest behind is saved as a 🔥 Comeback. Saved replays open from the Replays page (Saved on this device) and play move by move, also without internet.
- Share a replay: mark your best moment (the replay then starts there) and share a link. The whole replay is inside the link, so a friend can watch it even without internet, and save it. With an account you can also send it to a friend in Messages. Other players' names are hidden in shared replays.
- Everyone in a nearby game or party room can save the same replay, each from their own seat.
- All new text is in the app's 10 languages.

NOTE: replays cover games played on the party table (bots, party rooms, nearby, one device) and the Arena. The classic single-player pages (UNO, the card library, solitaire and poker) don't save replays yet.

CHECKED: backend tests (174, including new ones for predictions, invite rewards with every fair-play rule, and replay links), an end-to-end test in the browser with a real server (a spectator predicts on a live Arena table and is paid; a brand-new player joins with an invite link, plays 5 games and both are paid), dev/replays-check.cjs (bot games on phone and desktop saved, replayed and verified, a share link opened and saved by a friend with no internet, two phones in a nearby game without internet both saving the replay), dev/pages-smoke.js on every page.

CARD UNIVERSE 7.10.1 — COACH MAX'S WORLD TOUR

INSTALL: release on top of 7.10.0. No database migration, no new server settings and no paid services; every existing account, coin, item and save is kept. New files: story.html, story-core.js (loaded on every page by career-core.js), story.js and story.css; all of them are kept on the device for playing without internet. Asset versions are bumped (?v=7101) and the language packs carry the new text (language pack version 7101).

NEW:
- Coach Max's World Tour: a story campaign. Max gets a letter from his oldest rival, Silas Crowe: "Come to the Grand Table in Monte Carlo. Bring twelve stamps." Captain Ace from the Card Voyage lends him a ship, and off he goes round the world.
- Twelve chapters in twelve cities: Paris, Rio de Janeiro, Cairo, Moscow, Tokyo, New York, London, Mumbai, Sydney, Mexico City, Reykjavik and Monte Carlo. A new chapter opens every Monday, from 21 December to 8 March. A chapter you miss stays open, and chapters are played in order.
- Every chapter has a new rival: Colette the painter, Lucas the carnival drummer, Professor Amira, Babushka Vera, Kenji, Bella of Broadway, Lord Pembroke, Priya, Surfer Sam, El Gran Leo, Ingrid and, last, Silas Crowe himself.
- A chapter: read the story (Max and the rival talk in speech bubbles), play Max's lesson (a tip and one practice match, any result counts, +25 coins), then duel the rival. Quick games are best of three rounds, long games one match, and the final against Crowe is three different games: UNO, Durak and Crazy Eights. Beat the rival to read how the chapter ends.
- Every rival beaten stamps your passport. Win a duel without losing a round for a gold stamp; a rematch can still turn a stamp gold.
- Rewards: 100 to 500 coins per chapter (about 2,500 in all) and the new World Tour collection that you can only get here: the titles Globetrotter, World Traveler, Jet Setter and Legend of the Grand Table, the Old World Map and Golden Passport card backs, the Carnival Night, City Lights and Northern Lights banners, the Passport Stamp, Postcard Frame and Golden Globe frames, the Travel Trunk and The Grand Table tables, and the Grand Tour Deck.
- Different from the Card Voyage: the career is a ladder of single matches with stars; the World Tour is a story told week by week, with a lesson and a duel in every city. Each links to the other: the Career page shows this week's chapter, and the World Tour page shows your Card Voyage.
- Find it in Menu › Play › World Tour, on the Home card and on the Career page.
- Everything works without internet: chapters open by your phone's date, and your progress goes with your account when you are back online.
- All new text is in the app's 10 languages.

CHECKED: dev/story-check.cjs passes (chapters opening week by week with a fixed clock, claims refused before their chapter or before the lesson, each paying once, gold stamps, all 15 reward items drawn, the cloud merge of two devices, all 26 lesson and duel setups starting on their game page, duels round by round including a lost duel, a draw and the three-game final, a real Crazy Eights lesson played to the end, and the page, a lesson and the Home card opened with the internet blocked). dev/career-check.cjs, dev/pages-smoke.js and dev/phone-nav-check.cjs (390 and 360 px, English, German, Russian and Czech) pass. The World Tour page and its story scenes were read on a phone in Russian, German and Polish with no English left.

CARD UNIVERSE 7.10.0 — YOUR OWN LOUNGE AND A PET AT THE TABLE

INSTALL: release on top of 7.9.5. No database migration, no new server settings and no paid services; every existing account, coin, achievement and save is kept. The server gets three small additions to the social API (share a lounge, open a friend's lounge, leave a heart), stored in the existing social profile. New files: lounge.html, lounge-core.js (loaded on every page by economy.js), lounge.js and lounge.css; all of them are kept on the device for playing without internet. Asset versions are bumped (?v=7100) and the language packs carry the new text (language pack version 7100).

NEW:
- Pets at the table: adopt a cat, puppy or bunny for free, and later a fox, penguin, panda, owl or dragon from the shop. Your pet sits next to your name by your cards, hops when you play, cheers when you win and cheers you up when you lose.
- Pets level up as you play: +10 XP for every finished game, +10 more for a win, +5 for a daily puzzle and a daily treat. Levels unlock looks (a bow, a scarf, a party hat, sunglasses, a crown and glows), tricks (hop, spin, big jump, dance and backflip), coins at levels 5 to 30, and the titles "Pet Pal" (level 10) and "Pet Whisperer" (level 30). During the Winter Festival every pet can wear a Santa hat.
- Your own lounge: a room you decorate with the trophies of your achievements, card backs on the wall, your banner and title, your table and furniture. Eight room themes (Cozy Cabin, Garden Terrace, Casino Night, Winter Lodge, Ocean Liner, Neon Arcade, Royal Hall and Starship) and 17 pieces of furniture to buy with coins, and a free Christmas tree until 7 January.
- Visit friends' lounges: without internet with a QR code (one phone shows it, the other scans it), in a party room (online or nearby, tap 🏠 next to a player), or online from the Friends page, where you can also leave a heart. Lounges you visited are kept on your phone to open again, also offline.
- New achievement line "Pets & lounge": Pet trainer, Animal friend, Treat giver, Decorator and Good guest.
- Find it in the menu under My lounge & pet and on the Home screen.
- Everything works without internet, and your pets and lounge travel with your account when you are back online.
- All new text is in the app's 10 languages.

CHECKED: dev/lounge-check.cjs (50 checks: adopting, XP, level rewards and titles paid once, the daily treat, lounge slots, lounge codes, the cloud merge of two devices, the pet in a real Durak game, the lounge page from the offline copy, two phones in a nearby party room without internet, a lounge QR code read by a camera), the social API test with the new lounge routes on PostgreSQL 18, and dev/phone-nav-check.cjs in English and Russian.

CARD UNIVERSE 7.9.5 — SNOW ON EVERY PAGE

INSTALL: release on top of 7.9.4. No database migration, no new server settings and no paid services. New file: snowfall.js (loaded on every page and kept on the device for playing without internet). Asset versions are bumped (?v=795) and the language pack version is 795 (one new text: "Falling snow").

NEW:
- Winter Festival snow now falls on every page during the festival (22 December to 7 January): Home, the menus, the profile and shop pages, and lightly over game tables. It never catches a tap, stays under the bottom bar and the menu, and works without internet.
- When the phone or Settings → Animations asks for reduced motion, the snowflakes stay still on the screen instead of disappearing.
- The switch on the festival page is now called "Falling snow" and turns the snow off or on everywhere.

FIXED:
- No snow on Home on some iPhones: the flakes now fall in a way every iPhone Safari supports, and they are bigger and brighter, with real snowflake shapes among the dots.

CHECKED: snow falls on 12 pages including UNO, poker, solitaire, party and the tutorial; every flake lets taps through; still flakes with reduced motion; the switch works across pages; no snow after 7 January; snow on the poker page with the internet blocked; full UNO matches against bots on phone and desktop; dev/holiday-check.cjs and dev/pages-smoke.js pass.

CARD UNIVERSE 7.9.4 — WINTER FESTIVAL FIX

INSTALL: release on top of 7.9.3. No database migration, no new server settings and no paid services. Asset versions are bumped (?v=794) and the language pack version is 794 (no new text).

FIXED:
- Winter Festival page on phones: in German (and other languages with long words) the holiday collection could be wider than the screen, so the page scrolled sideways and a locked gift could get in the way of a tap. Long names now wrap inside their tiles.

CHECKED: dev/phone-nav-check.cjs at 390 px in German passes (it failed on the festival page before), no sideways scrolling on the festival page in all 10 languages at 360 px, dev/holiday-check.cjs passes.

CARD UNIVERSE 7.9.3 — DAILY CHALLENGES, CARD ALBUM AND WEEKLY MODES

INSTALL: release on top of 7.9.2. No database migration, no new server settings and no paid services; every existing account, coin, achievement and save is kept. New files: challenges.html, challenges-core.js (loaded on every page by economy.js), challenges.js and challenges.css; all of them are kept on the device for playing without internet. Asset versions are bumped (?v=793) and the language packs carry the new text (language pack version 793).

NEW:
- Daily challenges: three new challenges every day (easy, medium and hard) for 60, 90 and 130 coins, across 11 games, puzzles, magic tricks and games with friends. One free swap a day.
- Streak bonus: finish all three challenges for a bonus that grows every day in a row, up to day 7 (50 to 300 coins), plus a pack of album cards. 7 days in a row unlock the title "Unstoppable".
- Card album: collect all 54 cards (52 plus two jokers). Every finished game finds a card (up to 20 a day), and challenges, perfect days and weekly goals give more. Each full suit pays coins, and the whole deck unlocks the title "Card Collector". A card you already have is worth 5 coins.
- Weekly modes: two twisted versions of familiar games every week (12 modes, such as UNO Blitz, Stack Attack and Big Deck Durak), with three weekly goals and the title "Mode Master". Play them with bots or with friends: online, nearby without internet, or on one device.
- Three new achievement lines: Challenge Champion, Card Album and Mode Explorer.
- Find it all in the menu under Daily challenges, on the Home screen and on the Quests page.
- Everything works without internet, and progress travels with your account when you are back online.
- All new text is in the app's 10 languages.

CHECKED: every one of the 39 challenges completes and pays once, streaks, swaps, the album and weekly goals pay correctly, two devices merge without paying twice, UNO Blitz played to the end, the pages fit phone and desktop screens, and the challenges page and weekly modes open from the offline copy with the internet blocked.

CARD UNIVERSE 7.9.2 — PARTY NIGHT AND MAGIC SHOW

INSTALL: release on top of 7.9.1. No database migration, no new server settings and no paid services; every existing account, coin, item and save is kept. Asset versions are bumped (?v=792) and the language packs carry the new text (language pack version 792). New files: party-night.js, party-night.css and magic-show.js (loaded on the party page); all of them are kept on the device for playing without internet.

NEW:
- Party night: play several games back to back with the same friends. In the party lobby, the host picks 3 to 6 games (Quick & fun, Big classics or Surprise me), swaps or shuffles any of them, and taps Start party night.
- Everyone collects points: 3 for a win, 1 for playing. After every game a scoreboard shows the places, who moved up and what's next, and the host starts the next game or ends the night early.
- At the end, a trophy screen with confetti: the party night champion, a podium, awards (Hot streak, Comeback, Most wins, Showstopper, Sharp eye, Good sport), the final scoreboard and every game played. Each phone keeps count of its party nights and titles.
- Magic show: perform a trick you learned in Card magic for your friends in a party room. Open it in the lobby or between games, pick your trick and your volunteer, and start the show.
- The volunteer picks and shuffles the cards on their own phone. The audience sees the volunteer's choices but never the magician's secrets, and the magician never sees the volunteer's card. Stuck? Coach Max can give the magician a tip.
- After the reveal everyone says if they were fooled or knows how it works. Guess the right secret from three for a point; the magician gets a point for every friend fooled. During a party night these points go on the scoreboard.
- Party night and the magic show work on phones connected with Nearby · no internet (3 to 6 phones), as well as in online party rooms.
- All new text is in the app's 10 languages.

CHECKED: dev/party-night-check.cjs passes with 3 and with 6 phones connected only by the nearby link, pages loaded without internet and every outside address blocked (planning and starting a night, three games played to the end, the scoreboard and points on every phone, a magic show between games with the host and with a guest as the magician, who sees what, reactions and points, the trophy screen and back to the lobby), and again in Russian with no English left on the new screens. dev/magic-show-check.cjs performs every one of the 100 Card magic tricks 25 times as a show with random volunteer choices: all 2,500 shows work, the magician never sees the volunteer's secret and the points add up.

CARD UNIVERSE 7.9.1 — WINTER FESTIVAL

INSTALL: release on top of 7.9.0. No database migration, no new server settings and no paid services; every existing account, coin, item and save is kept. Asset versions are bumped (?v=791) and the language packs carry the new text (language pack version 791). New files: holiday.html, holiday.js and holiday.css (kept on the device for playing without internet).

NEW:
- The Winter Festival, from 22 December to 7 January: open it from the festival card on Home or from Menu → Winter Festival.
- Gift calendar: a new gift every day until New Year. A Santa hat for your avatar on 22 December, the Candy Cane card back on Christmas Eve, the Snowy Pine table and 500 coins on Christmas Day, a Holly Wreath frame, the Silent Night banner, the "Santa's Helper" title, coins on the other days and 1,000 coins with the "Hello 2027" title on New Year's Day.
- Missed a day? Every gift you missed can still be opened until 7 January.
- Snowflakes: every finished match gives 5 snowflakes and a win 3 more, in any game: alone, against bots, in Party and in nearby play without internet (up to 80 a day from matches). Opening a gift gives 10.
- The snowflake track: reindeer antlers at 20 snowflakes, 300 coins at 50, the Fireside Tartan table at 90, the Starlit Tree card back at 140, and the "Snow Champion" title with 500 coins at 200.
- The holiday items are limited: they come only from the festival, are never sold in the shop and are yours to keep. "Wear my holiday look" puts them all on with one tap.
- Friends see your Santa hat or antlers at the table, also in nearby play.
- Falling snow on Home during the festival (switch it off on the festival page; it never shows if your device asks for reduced motion), and a small "+8 ❄" note after each match.
- Everything works without internet: the dates come from your phone, gifts are saved on the device and reach your account the next time you are online.
- All new text is in the app's 10 languages.

CHECKED: dev/holiday-check.cjs (34 checks): the calendar day by day from 22 December to 8 January with a fixed clock, refused claims (future, twice, unknown, after the festival), snowflakes per match and the daily limit, the track, exclusive items, the cloud merge of two devices, Home, the festival page opened and a gift opened with the phone offline, and two phones connected by QR code with no internet where the host sees the guest's Santa hat. dev/nearby-check.cjs and dev/pages-smoke.js still pass, and the festival page was read through in German and Russian on a phone (390 px).

CARD UNIVERSE 7.9.0 — CAREER: THE CARD VOYAGE

INSTALL: release on top of 7.8.2. No database migration, no new server settings and no paid services; every existing account, coin, item and save is kept. Asset versions are bumped (?v=790) and the language packs carry the new text (language pack version 790). New files: career.html, career.js, career.css and career-core.js (loaded on every page after pass-core.js); all of them are kept on the device for playing without internet.

NEW:
- Career mode: the Card Voyage. Sail through six ports, from Sunny Harbor to the Captain's Table. Open it from Menu › Play › Career, the Career card on Home, or the top of Card games.
- Each port has three matches against bots and a boss. Win the three matches to face the boss, and beat the boss to sail on to the next port.
- The bots get tougher on the way: Casual bots in the first ports, then Normal, then Expert, with more opponents at the table.
- 18 matches and 6 bosses across 13 games: Crazy Eights, Go Fish, UNO, Durak (throw-in and transfer), Gin Rummy, Hearts, President, Cheat, Rummy, Spades, Cribbage, Speed and Euchre.
- Every boss has a name and a line: Deckhand Dot, Lagoon Lou, Queen Cora, Keeper Quinn, Storm Witch Wren and, last, Captain Ace.
- Rewards: coins for the first win of every match (30 to 90) and every boss (120 to 500), about 2,550 coins in all. Each boss also gives items from the new Card Voyage collection that you can only get here: the titles Deckhand, First Mate, Sea Captain and Admiral of Cards, the Ship's Wheel card back, the Coral Reef banner, the Lighthouse Ring and Admiral's Crest frames, the Captain's Cabin table and the Captain's Deck card design.
- Stars: win a stage at the first try for 3 stars, within three tries for 2. Replay any stage you have beaten to earn more stars.
- After a career match a card shows the result: the coins and rewards you won, or that you can try again, with a button back to your career.
- The whole career works without internet, like the games themselves. Wins made offline go with your account when you are back online; a stage won on two devices pays once.
- All new text is in the app's 10 languages.

CHECKED: dev/career-check.cjs passes (the ladder and its reward rules, the cloud merge, all 24 stages starting with their exact setup on their game page, real matches played to the end on the Card games, UNO and party pages, wins and losses, a boss win with its reward, and the career page, a career match and the Home card opened without internet on a phone). Every page loads on phone and desktop without errors, and the career page reads in German and Russian with no English left.

CARD UNIVERSE 7.8.2 — READY FOR TRIPS WITHOUT INTERNET

INSTALL: release on top of 7.8.1. No database migration, no new server settings and no paid services. Asset versions are bumped (?v=782) and the language packs carry the new text (language pack version 782).

NEARBY PLAY ON TRIPS:
- Play with friends → Nearby · no internet now shows whether your phone is ready to play without internet, and tells you to open the game once with internet if it isn't.
- On iPhone it reminds you to add Card Universe to your Home Screen, so the offline copy is kept.
- New tips for trips with no Wi-Fi, such as a cruise: turn on an Android phone's hotspot (it works with no SIM, no signal and mobile data off) and everyone joins it. Ship and hotel Wi-Fi may keep phones apart; then use a hotspot.
- When phones can't reach each other, the message now explains that ship and hotel Wi-Fi often keeps phones apart.

CHECKED: three phones connected by QR code with every outside address blocked and the pages opened from the offline copy, a match played, a dropped phone rejoined its seat; the offline check shows on a phone that has the game saved.

CARD UNIVERSE 7.8.1 — SAVED AVATARS AND NEW HAIRSTYLES

INSTALL: release on top of 7.8.0. No database migration, no new server settings and no paid services; every existing account, coin, avatar part, accessory, frame, purchase and save is kept. Asset versions are bumped (?v=781) and the language packs carry the new text (language pack version 781).

NEW:
- Saved avatars: keep up to 3 different avatars and switch between them in the avatar creator. Each one can have its own name (up to 18 letters). Tap "+" to start a new one from the look you have now; the avatar you pick is the one everyone sees.
- 8 new hairstyles: textured fringe, French crop, quiff, man bun, pixie cut, long waves, locs and side-swept fringe.
- 3 new hair colours: ash brown, strawberry blonde and ice blue.
- 2 new beards: circle beard and chin strap.
- New parts are bought with coins in the avatar creator like the others.
- Saved avatars travel with your account to your other devices. If an older version of the app opens your save, your new hairstyle comes back the next time you use this version.
- All new text is in the app's 10 languages.

CHECKED: dev/avatar-slots-check.cjs (6 tests: new parts draw, slots create/name/switch, only owned parts can be used, older-app restore, hostile save data cleaned, cloud merge), pass-check, compat-check, rarity-check, boxes-check and offline-update-check pass. Every page loads without errors, and creating, naming, switching and applying saved avatars was tried on a phone (390 px) with no page errors.

CARD UNIVERSE 7.8.0 — CARD MAGIC IN SLOW MOTION

INSTALL: release on top of 7.7.1. No database migration, no new server settings and no paid services; every existing account, coin, bought trick and save is kept. Asset versions are bumped (?v=780) and the language packs carry the new text (language pack version 780). New file: magic-anim.js (kept on the device for playing without internet). The version archive (v/) gains 7.7.1 (dev/build-archive.cjs).

NEW:
- Card magic now shows every move in slow motion. When Max performs a trick for you, or you perform it for him, each card moves across the table the way it would in real hands, with a white magician's glove showing which cards to take.
- You see exactly what happens: cards dealt one at a time onto their piles, piles picked up in order, a cut packet lifted off and slid underneath, cards turning over, the two halves of a faro weaving together and shuffles riffling.
- Steps that move many cards one by one play every card: spelling a word shows each letter as the card is dealt or moved to the bottom, and counting shows the count.
- "With real cards": every move you make has a short line on how to do it with a real deck in your hands, such as which hand holds the deck, which thumb pushes the card and where it goes. It is under each step in Learn and under the step in Watch Max.
- Slow and Fast speed buttons (Slow is the default and is remembered), "Show again" to replay the last move, and "Play all" in Watch Max, which performs the whole trick by itself with time to read each step. Tap the table to skip a move.
- The result only appears once the last move has finished, so the reveal isn't spoiled.
- On a phone the page keeps Max and the table in view above the buttons.
- If your device asks for reduced motion, the cards don't move and the steps work as before.
- All new text is in the app's 10 languages.

CHECKED: every one of the 100 tricks still works the same (dev/magic-check.cjs: 100 tricks, 0 problems). All 100 tricks watched and performed through the page with the animations on a phone (390 px) and on desktop (1280 px), with no page errors. "Play all" and Pause tested. The Learn, Watch Max and Perform pages read through in Russian and Ukrainian with no English left. Every page loads on phone and desktop without errors, the phone menu check passes and the magic page opens offline.

CARD UNIVERSE 7.7.1 — SHOPS THAT ARE EASY TO FIND

INSTALL: release on top of 7.7.0. No database migration, no new server settings and no paid services; every existing account, coin, purchase and save is kept. Asset versions are bumped (?v=771) and the language packs carry the new text (language pack version 771). The version archive (v/) gains 7.6.3 (dev/build-archive.cjs).

EASIER TO FIND:
- The poker chip shop is in the Menu now ("Poker chips", next to Shop), so you can open it from any page.
- The Shop has buttons for the poker chip shop and for Card magic, next to each other above the shop sections.
- In Poker, choosing Chip Poker without enough chips no longer shows a grey "Not enough chips" button that does nothing. It says "Get chips in the Chip shop →" and opens the Chip shop.
- After a Chip Poker hand that leaves you with too few chips for any table, the result has a "Get more chips →" button.
- In the Shop, an item, bundle or box you can't afford yet says how many coins you are missing, with a link to Quests to earn them, instead of only a grey Buy button.
- Version 7.6 can now be played online too, like 7.0 to 7.5: What's new → "Play earlier versions".

CHECKED: a full pass over 7.6.3 (admin update) and 7.7.0 (card magic) together, on a local server with a fresh database, in Chromium on phone and desktop sizes: every page as a guest and signed in (no errors); the poker chip shop from the Menu, the Shop and the Poker page, in English and German; 1,158 bot games without errors; every game solo, in party rooms and in realtime; bots, custom games, the Menu and back buttons, offline, the version archive with 7.6.

CARD UNIVERSE 7.7.0 — CARD MAGIC WITH COACH MAX

INSTALL: release on top of 7.6.3. No database migration, no new server settings and no paid services. Asset versions are bumped (?v=770) and the language packs carry the new text (language pack version 770). The new page is magic.html with magic.js, magic-engine.js, magic-tricks.js and magic.css; all of them are kept on the device for playing without internet.

NEW:
- Card magic with Coach Max: 100 real card tricks you can do with an ordinary deck of 52 cards. Open it from Learn › Card magic in the menu, or from the "Card magic with Max" card on Coach Max's page.
- Every trick has a rarity and is bought on its own with coins: Common 120, Rare 300, Epic 600, Legendary 1,000 and Mythic 1,600 coins. "The Key Card" is free, so everyone can try one straight away. Buying asks you to confirm first.
- Each trick has four steps. Learn: Max explains the secret and every move, and why it works. Watch Max: Max performs it for you on the table, one step at a time. Set up: start from a plain deck in new-deck order and arrange it yourself; the list of what the deck needs ticks off as you go, and "Ask Max to check" tells you if it is ready. Perform: do the trick for Max, who plays your spectator and checks every move.
- Fool Max without hints for a ★ on the trick. If something goes wrong, Max shows the card he picked, which part of the setup was off and which move was not the one the method needs, so you can fix it and try again.
- The tricks run from easy key-card and counting tricks to classics such as the 21-card trick, the Clock, Si Stebbins and Eight Kings stacks, Gilbreath shuffles, perfect faro shuffles, Fitch Cheney's five-card trick and Mutus Nomen.
- Filter the shop by rarity or show only your tricks. The tricks you bought and your ★ go with your account; the decks you set up are saved on the device.
- Everything is translated into all 10 languages of the app.

FIXED:
- Long paragraphs with several sentences are now translated in full on every page, instead of some sentences staying in English.

CHECKED: in Chromium on phone (390 px) and desktop (1280 px) sizes: every one of the 100 tricks was watched and then performed for Max through the page itself, from the arranged deck, and all 100 ended with "You fooled me!"; an automatic check also runs each trick hundreds of times with random choices from Max and confirms it fails with an unprepared deck. Buying with coins, the setup checks, saving and reopening, offline use and the phone menu were checked, and the whole Card magic page was read through in Russian with every trick to make sure no English was left. No sideways scrolling on phone or desktop, no page errors. Site, page and phone checks still pass.

CARD UNIVERSE 7.6.3 — BUG FIXES AND IMPROVEMENTS

INSTALL: release on top of 7.6.2. No database migration, no new server settings and no paid services. Asset versions are bumped (?v=763) and the language packs carry the new text (language pack version 763). The Arena service gets one new administrator-only operation (adminSees); matches that started before the update keep how they started.

FIXED:
- Smaller fixes and improvements.

FOR ADMINISTRATORS:
- See the bots' cards in the games Play opens from Home: UNO and every game on the Card games page (Durak, Crazy Eights, Go Fish and the rest). A "See bots' cards" button sits above the table and stays up to date as the game goes on. These games still count as usual: a win gives the usual coins, quests and stats. The same now goes for seeing the bots' cards in Party games against bots.
- Arena: "See every hand" is now a switch in Arena › Play, off unless the administrator turns it on. It is fixed for a whole match when the match starts. With it on, the administrator sees every hand in quick matches, ranked duels and private tables, and the other players are told for that whole match ("Admin · sees all hands"). With it off, they see only the plain Admin badge and nothing about cards. Watching a table with every hand also needs the switch. Cups, weekend tournaments and championships never show other hands.
- Party with other people (as host): "See other hands" tells nobody during the game. When the game ends, or a player leaves or loses the connection, every other player sees "Gotcha! I peeked at your cards this game" with the host's table name. That round counts for nobody: no win, coins, quests or stats for anyone.
- Party pranks (as host, during a game): flip a player's cards, make the cards dance, silly card backs, tomatoes, a horn or a fake "You lost" that turns into "Just kidding". Send one to a player or everyone, at most one every 2 seconds. Pranks never change the game, last a few seconds, never cover the buttons and use no strong flashing.

CHECKED: on a local server with a fresh database, in Chromium on phone size: the administrator saw the bots' cards in UNO, Durak and Crazy Eights and in a Party game against bots without the game being marked; a regular player gets no tool. Arena: the switch is off by default, a match started with it off shows only the plain badge and sends no hands, a match started with it on shows the notice and the hands, and turning it on during a match changes nothing for that match. Party between two devices: every prank played on the guest, peeking stayed hidden during the game and "Gotcha!" with the host's name showed at the end and when the guest left early, and the round gave nobody a win. Server, site, page and phone checks still pass.

CARD UNIVERSE 7.6.2 — BUG FIXES AND IMPROVEMENTS

INSTALL: release on top of 7.6.1. No database migration, no new server settings and no paid services. Asset versions are bumped (?v=762) and the language packs carry the new text (language pack version 762).

FIXED:
- Smaller fixes and improvements.

FOR ADMINISTRATORS:
- The Admin panel works without internet on the device where the administrator last signed in: admin perks (unlimited coins, fill up, unlock everything), admin items and the full admin set, the coin grant and quests, and the tools in games against bots. Changes are saved on the device and go to the account with the next sync once back online.
- Without internet the panel says so at the top, and Statistics, Arena, moderation, publishing and reports show "Needs internet" until the connection is back. The Admin panel link in Settings and on Home also shows offline.
- Admin messages translate fully in every language (a few started with a check mark and were only half translated).

CHECKED: on a local server with a fresh database, in Chromium on phone size: the Admin panel opened without internet after signing in online, coins granted and the admin set put on offline, the bots' cards shown in a game against bots offline, the online-only sections disabled; back online the panel is complete and the offline coins are on the account; a device with no administrator sign-in gets no panel even with a forged flag. Server, site, page and phone checks still pass.

CARD UNIVERSE 7.6.1 — BUG FIXES AND IMPROVEMENTS

INSTALL: release on top of 7.6.0. No database migration, no new server settings and no paid services; every existing account, coin, purchase and save is kept. Asset versions are bumped (?v=761) and the language pack version is 761 (no new text). The version archive (v/) gains 7.4.2 and 7.5.3 (dev/build-archive.cjs).

NEW:
- Versions 7.4 and 7.5 can now be played online too, next to 7.0 to 7.3: What's new → "Play earlier versions" (carduniverse.app/v/). Like the other older versions, they keep their own saved data and never change your real coins, items or Arena rating.

FIXED:
- The search box in Achievements is easier to tap on a computer (it was only 27 pixels tall).
- On Profile, the "Unlock banners and titles in the season pass" link is easier to tap on a phone.
- A server test for opening mystery boxes without internet sometimes failed by chance (when the draw was already Mythic). The game itself was not affected.

CHECKED: a full pass over 7.5.2 (no limits without internet) and 7.6.0 (admin tools) together, on a local server with a fresh database, in Chromium on phone and desktop sizes: every page on carduniverse.app (31 pages, no errors); offline play, the daily reward and the shop without internet, and "Keep everything on this device" (68 card designs and 9 languages load offline); the Admin panel, admin items, Arena and party games as an administrator; 1,158 bot games without errors; every game solo, in party rooms with 3 and 4 players and in realtime; bots, custom games, the Menu and back buttons in 9 languages; the version archive with 7.4 and 7.5; server tests.

CARD UNIVERSE 7.6.0 — BUG FIXES AND IMPROVEMENTS

INSTALL: release on top of 7.5.3. No database migration, no new server settings and no paid services. Administrator accounts are the ones already in the admins table. Asset versions are bumped (?v=760) and the language packs carry the new text (language pack version 760). New files: admin-items.js, admin-items.css and admin-perks.js (all cached for offline use).

FIXED:
- With a UI style turned on, the cards you can play in the Arena were drawn dark. They are bright again.
- Smaller fixes and improvements across the game.

FOR ADMINISTRATORS:
- The Admin Command collection, only for administrator accounts: a card design, 2 card backs, 2 tables, 3 profile frames, 3 banners, 4 titles, 2 avatar items and the Admin Command UI style, all Mythic with a red-and-gold Admin chip. Other accounts can't buy, own or wear them.
- Admin perks in the Admin panel: unlimited coins (filled back to 10,000,000 whenever they drop under 1,000,000), fill up now, unlock every item in the game, and wear the full admin set with one tap.
- Arena: see every hand at casual, ranked and private tables you play (with the Arena badge below), and watch any live table with every hand shown ("Watch · all hands").
- Moderation: remove any Arena chat message, mute a player in Arena chat for 1 hour, 24 hours or 7 days (from the chat, their profile or the Admin panel), and unmute them.
- Party games against bots: see the bots' cards and take any card from the deck. That game then gives no rewards or stats.
- The Admin panel has a jump bar to every section: Perks, Admin items, Arena, Party & bots, Moderation, Coins, Quests and Statistics.

FOR ADMINISTRATORS · ARENA BADGE (what other players see in the game itself):
- When an administrator sits at a casual, ranked or private Arena table, everyone sees a red "Admin · sees all hands" badge next to their name: on open tables, in private rooms, at the table and in Live. A note at the top of the table says so too.
- Administrators can see every hand in those matches. The match counts normally.
- If you don't want to play at that table, tap Forfeit before your first move: you leave without losing rank.
- Cups, weekend tournaments and championships never show anyone's hand, administrators included.
- When an administrator watches a table in Live, the players there get a message in the table chat.
- Administrator messages in Arena chat carry an Admin badge. If an administrator mutes you in Arena chat, you see it and until when; you can still play and read the chat.

CHECKED: on a local server with a fresh database, in Chromium on phone and desktop sizes: the admin set and perks on an administrator account; a regular account can't own or wear admin items, even with a forged save; the badge, the note and every hand at casual and ranked tables, no hands in cups and championships, no hands between regular players; watching with the chat notice; chat badge, removing a message, mute and unmute; leaving before the first move without rank change; translations in all 10 languages.

CARD UNIVERSE 7.5.3 — EASIER TO FIND YOUR WAY AROUND

INSTALL: release on top of 7.5.2. No database migration, no new server settings and no paid services; every existing account, coin, purchase and save is kept. Asset versions are bumped (?v=753) and the language packs carry the new text (language pack version 753).

EASIER TO FIND YOUR WAY AROUND:
- Back buttons take you back where you came from, like in other mobile games. Before, every page had its own fixed target: Settings always went to Profile, Help & feedback and What's new went to Settings and the Shop went to Profile, wherever you had opened them from. The back button now says where it goes ("← Arena", "← Card games") and returns you to the page as you left it. The bottom bar's tabs start fresh.
- The game opens in your phone's or computer's language the first time, when the game has it (Русский, Українська, Español, Português, Français, Deutsch, Italiano, Polski, Čeština), instead of always starting in English. A language you choose yourself stays.
- Arena for guests: instead of a short "Online play" box with a "Try again" button, the Arena now shows what it offers (ranked matches, seasons from Bronze to Champion, monthly championships, live tables), a clear "Sign in or create a free account" button, and quick links to play with friends or bots without an account.
- Match history is in the Menu (Learn section).
- In Card games and UNO the button that leaves a match says "All games" instead of "Menu" or "Main menu", so it isn't mixed up with the Menu tab in the bottom bar.
- The shop's tabs are in the same order as in the Menu: Shop, Avatar, Inventory, Achievements.

FIXED:
- Solo games against bots no longer show a "Nearby · no internet" button in their setup; it belongs to Play with friends.
- The Durak for two page showed its title in Russian ("ДУРАК") in every language.
- On a computer, the card games page showed a "Home" bar across the whole width above the games.
- Trick-taking games (Hearts, Spades and others) no longer show a meaningless "Stock: 0" under the table.
- The card games header no longer has a "Motion: on" switch; animations are in Settings → Accessibility.
- "Match history →" and the tour's "Not now" were hard to tap on a phone; they are bigger now.
- Profile: the name field says "Your name" when it is empty.

CHECKED: every page loaded on phone and desktop sizes as a guest and signed in (no page errors); back buttons from the Menu, sub-tabs, the bottom bar and pages opened directly, in English and Russian; first visit in German, Russian, Belarusian, Japanese and British English; the game engine check, bots, custom games, play hub, phone navigation, every newer game, online party, nearby play and the server's site tests.

CARD UNIVERSE 7.5.2 — NO LIMITS WITHOUT INTERNET

INSTALL: release on top of 7.5.1. No database migration, no new server settings and no paid services; every existing account, coin, purchase and save is kept. Asset versions are bumped (?v=752) and the language packs carry the new text (language pack version 752).

NO LIMITS WITHOUT INTERNET:
- Mystery boxes and card packs: open as many as your coins allow without internet. The limit of 5 of each kind is gone. The results sealed by the game server are used first; after that your device opens the box itself with the same chances shown on the box. Everything you open is added to your account when you're back online, and your coins are paid once.
- Coins from rewards arrive right away without internet. The daily reward, quests, badges, collections, the season pass and puzzles pay their coins at once instead of waiting for the connection. If you claimed the same reward on another device in the meantime, it is paid only once when your devices sync.
- Help & feedback: a report written without internet is saved on your device and sent as soon as you're back online.
- Settings → Without internet → Keep everything on this device: saves every card design and every language (about 38 MB), so nothing is missing without internet, not even designs you haven't seen yet.
- The "You are offline" bar now says what still works: bots, nearby play, boxes, packs and rewards.

CHECKED: on a local server with a fresh database, in Chromium: offline openings past the sealed results (the server accepts openings rolled on the device and refuses impossible ones, such as a card pack whose third card is below Epic); a daily reward claimed offline pays at once, can't be claimed twice and reaches the cloud save after reconnecting; a reward claimed on two devices is paid once when they sync, and a quest claimed offline stays claimed; reports written offline are sent after reconnecting; Keep everything saves every card design and language pack.

CARD UNIVERSE 7.5.1 — BOXES THAT ALWAYS OPEN, AND MORE WITHOUT INTERNET

INSTALL: release on top of 7.5.0. One database migration runs automatically when the server starts (023_offline_boxes.sql: a new table of sealed box draws and an audit function for offline openings); every existing account, coin, purchase and save is kept. No new server settings and no paid services. Asset versions are bumped (?v=751) and the language packs carry the new text (language pack version 751).

FIXED:
- Mystery boxes and card packs sometimes didn't open when you were signed in. Tapping Open right after the shop loaded, while the game was saving your progress, or on "Open another" showed "still connecting" or "cloud save in progress" instead. The box now waits a moment for your account and opens every time.
- A new Legendary or Mythic item from a box no longer pops up a second "New in your collection" window over the box while it is still opening.

BOXES AND PACKS WITHOUT INTERNET:
- Signed in, you can now open mystery boxes and card packs without internet: up to 5 of each kind until you reconnect. What you find is yours right away, and it is added to your account when you're back online.
- Fair and safe: the results of these openings are sealed by the game server in advance, while you are online. Turning the internet off, closing the app or reinstalling it can't change what you get, and every offline opening is checked and recorded by the server when you reconnect. Your coins are paid once, never twice.
- The Boxes tab shows when you're offline and how many of each box you can still open.

MORE WITHOUT INTERNET:
- Rewards you claim without internet (daily reward, quests, badges, collections, season pass and puzzles) are kept and claimed for you as soon as you're back online.
- Icons, profile frames, your language and the card design and card back you play with now stay available offline from the start, not only after you have seen them online.

CHECKED: on a local server with a fresh database, in Chromium on phone and desktop sizes: opening right after the page loads, while saving and with "Open another" (all open); offline openings of every box kind, confirmed after reconnecting with the coins matching on the device and the server; an offline opening lost by reloading the cloud copy is added back by the server and paid once; a skipped or reused sealed draw is refused; rewards claimed offline are claimed after reconnecting; pages, icons, frames, card art and the language pack load offline.

CARD UNIVERSE 7.5.0 — PLAY WITH FRIENDS NEARBY, NO INTERNET NEEDED

INSTALL: release on top of 7.4.2. No database migration, no new server settings and no paid services. Asset versions are bumped (?v=750) and the language packs carry the new text (language pack version 750). New files: nearby.js, nearby.css and qr-scan-lib.js (all cached for offline use).

PLAY NEARBY WITHOUT INTERNET:
- A new "Nearby · no internet" option in Play with friends. Phones next to each other play together with no internet: join the same Wi-Fi, or turn on a hotspot on one phone and join it with the others.
- Connect by scanning QR codes: the host shows a code, a friend scans it and shows a code back, and the host scans that. Up to six players, with computer players for the empty seats.
- Every party game works the same as online: game voting, chat, turn timer, championship rounds and bots.
- If a phone loses the connection, its seat is kept: the host taps "Add player nearby" and the friend scans the new code to get back into the game.
- No camera? Copy or send the code and paste it on the other phone.
- The screen stays on while a nearby game is connected.
- Bluetooth isn't possible in a web app: iPhone browsers have no Bluetooth, and Android browsers can't connect two phones over it. Nearby play uses Wi-Fi or a hotspot instead; no data is used and nothing goes over the internet.
- The offline page now links to nearby play.

CHECKED: a host and two guests connected by QR code only, with every outside address blocked and the pages opened from the offline copy; one guest read the host's code with the camera; a match was played and a guest who dropped got the same seat back. The online party, reconnect and page checks still pass.

CARD UNIVERSE 7.4.2 — MYSTERY BOXES, CARD PACKS AND EVERY VERSION ONLINE

INSTALL: release on top of 7.4.1. One database migration runs automatically when the server starts (018_mystery_boxes.sql: a new table of box openings and an audit entry for each one); every existing account, coin, purchase and save is kept. No new server settings and no paid services. Asset versions are bumped (?v=742) and the language packs carry the new text (language pack version 742).

MYSTERY BOXES AND CARD PACKS:
- A new "Boxes & packs" tab opens the shop. Every box is paid with coins only, never real money.
- Mystery Box (400 coins): one exclusive table, avatar frame, profile banner, title or avatar accessory.
- Royal Box (1,000 coins): one exclusive item, always Rare or better, with much better odds for Legendary and Mythic.
- Card Pack (600 coins): three cards, new card designs and card backs. The third card is always Epic or better.
- 136 new exclusive items in 8 collections: Lucky Clover, Clockwork, Thunder Rush, Moonlit Masquerade, Royal Hearts, Phoenix Plume, Crystal Cavern and Starlit Compass. They can't be bought in the shop; you only get them from boxes and packs.
- Clear odds: every box shows the exact chance of each rarity, your collection progress and the coins you get back.
- No duplicates: you always get an item you don't own yet from the rarity you roll. Once you own every item of that rarity, you get coins back instead (60 to 500). A box whose collection is complete can't be opened.
- An opening animation made for phones: the box shakes, bursts open in the color of its best rarity and reveals your items. Tap to skip; calm when your device or the app asks for less motion. Equip a new item right from the result.
- Box titles and banners show to other players at party seats and in the Arena, like season ones.

FAIR AND SAFE:
- Signed in, the box is rolled on the game server and saved to your account in one step. A box can't be opened twice, re-rolled or paid twice, even if the connection drops.

EVERY VERSION, PLAYABLE ONLINE:
- Every version page (carduniverse.app/v/): play 7.0, 7.1, 7.2 or 7.3 exactly as they were released, on phone, tablet or computer.
- Your real game is safe: an older version keeps its own progress on your device, apart from your account. Coins, items, purchases and your Arena rating are never touched, and the Arena, cloud save and online rooms with the newest version only work in the newest version.
- A small badge in an older version shows which one it is and leads back to the newest.
- The What's new page links to the versions you can play.

FIXED:
- Opening the game offline showed an old version (often 6.8.1). Since 6.9.0 one file was listed twice in the offline copy, so the browser refused every update of it. The offline copy now updates with every release, and one missing file can no longer block an update. Your phone gets the newest version the first time it opens the game online after this update.
- Offline, the Custom games, Match history, Help, What's new, Championships, Friends and Replay pages open from the offline copy instead of falling back to Home.

CARD UNIVERSE 7.4.1 — ONLINE PARTY FIX

INSTALL: release on top of 7.4.0, or straight from 7.1.5 together with 7.2.0, 7.3.0 and 7.4.0 (their database migrations run automatically when the server starts). No new migration, no new server settings and no paid services. Asset versions are bumped (?v=741).

FIXED:
- Online party: on a big table, for example Bridge late in a match with four people, one player could silently drop out of the room. Their screen froze and the host was asked to replace them with a bot. Large table updates are now sent in parts and joined again, so every player stays in the game to the end.
- Online party: when the host's connection to a player fails, the player's device now notices it right away and reconnects to their seat on its own.

CHECKED: full check on staging of every page (phone and desktop), all 26 game modes solo and online, Coach Max, custom games, play hub, rarities, championships, friends and the help center. Four people played Teams, Hearts, Spades, Bridge, Euchre and Pinochle online to the end.

CARD UNIVERSE 7.4.0 — CUSTOM GAMES, PLAY HUB, ACCESSIBILITY AND HELP CENTER

INSTALL: release on top of 7.3.0. One database migration runs automatically when the server starts (022_support.sql, new tables for the help center only); every existing account, coin, purchase and save is kept. No new server settings and no paid services. Asset versions are bumped (?v=740) and the language packs carry the new text (language pack version 740). New pages: custom.html, history.html, support.html, whats-new.html and offline.html (all cached for offline use).

CUSTOM GAME EDITOR:
- Make your own version of Durak, Crazy Eights, UNO, Hearts, Gin Rummy or Speed: deck size, starting hand, players, turn timer, what each card does (wild, skip, reverse, draw two, play again), stacking, passing, scoring target and more. Every option really changes the game.
- The editor checks your rules before you play and explains any problem, for example more cards than the deck holds or one card with two effects.
- Save up to 40 games, rename or copy them, and share them by link, short code or QR code. A friend opens the link and can play, save or edit a copy.
- Play a custom game with bots or in a party room with friends (bots fill empty seats). Bots understand the custom rules.
- Custom games are never ranked: they don't count for the Arena, championships, rating, achievements or quests. Each finished game pays 5 coins, up to 10 games a day.

PLAY HUB:
- Favorites: star any game. Your favorites come first in the library and in a new "Your games" row on Home.
- Recently played: your last games with their settings, and "Play again" starts the same setup in one tap.
- Match history: every finished match in every mode (solo, party, friend games, poker, solitaire, Arena), with result, opponents, score, duration and date, filters, stats and links to the Coach Max review or the replay.
- Your equipped banner and title now show at party seats, on your name in games, for Arena opponents and friends, and on the Friends page.

ACCESSIBILITY, SOUND AND POLISH:
- Four-color deck for colorblind players (hearts red, diamonds blue, clubs green, spades black), in every game.
- Text size (Normal, Large, Larger), high contrast and an animation setting that can follow your device's reduced-motion setting.
- Screen readers announce every card by name, in every language, and every control has a clear keyboard focus ring.
- Sound settings: effects on or off, volume and a test button, with one consistent set of card sounds across the games.
- One dropdown style everywhere, matching Back and Home icons, and short, smooth transitions.
- A slim loading bar when a page is slow, an offline banner, and a friendly offline page that links to the games that work without internet.

HELP CENTER AND UPDATE HISTORY:
- What's new: every release with its highlights, and a short "New in this version" note once after an update.
- Send feedback or report a bug from Settings or the Menu, follow your reports and the team's replies, and get a notification when the team answers. You decide whether to attach device details; nothing else is collected.
- Spam protection and rate limits keep the inbox clean. Administrators answer and close reports in the admin page.

CARD UNIVERSE 7.3.0 — CHAMPIONSHIPS, FRIENDS 2.0 AND RARITIES

INSTALL: release on top of 7.2.0. Two database migrations run automatically when the server starts (019_championships.sql and 020_social.sql); they only add new tables and keep every existing account, coin, purchase and save. No new server settings and no paid services. Asset versions are bumped (?v=730) and the language packs carry the new text (language pack version 730). New pages: championships.html, friends.html and replay.html (all cached for offline use).

MONTHLY CHAMPIONSHIPS:
- A championship every month for the Arena games. Qualify during the month by playing Arena matches (up to 8 counted matches a day, and the same two players count at most twice a day and 5 times in the whole championship, so nobody can farm points with a friend).
- Four divisions by Arena rating (Bronze, Silver, Gold and Champion), so you play people at your level.
- The best players of each division reach a seeded knockout final with check-in, deadlines and byes.
- Every result is decided by the server, never by a phone. Disputes go to an administrator, who can pause, disqualify or replay.
- Spectating is fair: watchers never see cards in hand.
- Trophies, a trophy cabinet on your profile and in the Arena, coin prizes, and exclusive championship titles (never sold).

FRIENDS 2.0 AND SOCIAL:
- A new Friends page: friends grouped by online, in a game and offline, pinned favorites, search, requests, challenges and blocks in one inbox, messages, recent opponents and a friends-only activity feed. You choose who sees your status.
- Challenge a friend, see when a match is ready, and accept a rematch from the result screen.
- Replays of finished Arena matches, rebuilt and checked by the server. Each player sees only their own cards, and a share link shows one seat.
- Party rooms reconnect by themselves after a lost connection, with a banner while they do.
- Club week standings on the Friends page.

RARITIES:
- Every card design, card back, table, frame, accessory, banner and title now has a rarity: Common (gray), Rare (blue), Epic (purple), Legendary (gold) and Mythic (animated red and multicolor).
- Rarity shows in the shop, the inventory, the avatar editor, the season pass, your profile, in games and on championship titles. Each tier also has its own shape, so it is clear without color.
- Shop and inventory: filter and sort by rarity, see how many of each you own, and read the rarity guide.
- A special reveal when you get a new Legendary or Mythic item.
- New Collector achievements for owning items of each rarity.
- Everything you already own is kept exactly as it is. Rarity is worked out from the item, never stored in your save.

CARD UNIVERSE 7.2.0 — EIGHT NEW GAMES AND SMARTER BOTS

INSTALL: web-only release on top of 7.1.5. No database migrations, no new server settings, no paid services. Asset versions are bumped (?v=720) and the language packs carry the new text (language pack version 720). New files: games-meta.js, party-games/*.js (the game modules, their tables and the shared bot framework); all of them are in the service-worker cache list.

NEW GAMES (each with full rules, a rules page, a Coach Max course with lessons and practice drills, match review, bots at Casual / Normal / Expert / Adaptive with personalities, solo play, online rooms where bots fill empty seats, stats, achievements, quests and your card, back and table cosmetics, in all 10 languages):
- Gin Rummy (2 players): draw, discard, knock or gin, layoffs, undercuts, match to 100.
- Cribbage (2 or 3 players): the crib, the cut, pegging, the show, his heels and nobs, skunks, peg board to 121.
- Speed (2 players, real time): play one up or one down, K-A-2 wraps, flip the side piles together when both are stuck.
- Euchre (4 players, partners): bowers, order up, going alone, stick the dealer, game to 10.
- Canasta (2 to 4 players, partners at 4): wild cards, red and black threes, the frozen pile, first-meld minimums, natural and mixed canastas, match to 5,000.
- Contract Bridge (4 players, partners): full auction with doubles and redoubles, dummy play, duplicate scoring with Chicago vulnerability over four deals; the bidding box explains every bot call.
- Egyptian Ratscrew (2 to 4 players, real time): face-card challenges, slap doubles and sandwiches, wrong slaps cost a card. Keyboard on desktop, big tap targets on phones.
- Pinochle (4 players, partners): auction from 250, trump, passing four cards to your partner, the full meld table, game to 1,500.

SMARTER BOTS FOR THE GAMES YOU ALREADY HAVE:
- Durak, UNO (all modes), Crazy Eights, 101, Go Fish, Twenty-One, Blackjack, Nines, Cheat, President, Hearts, Spades and Thousand get new bots with four levels: Casual makes human-like slips, Normal plays solid strategy, Expert thinks ahead, and Adaptive starts from your Coach Max level and moves up or down with your results.
- Each bot has a personality (Cautious, Bold, Tricky or Steady) shown on its seat.
- Bots only see what a player in their seat would see. The Arena has no bots, so ranked play is unchanged.

OTHER:
- The library and home now count 26 game modes.
- Fixed: the offline cache listed one file twice, which could stop the app from installing for offline play in Chrome.

CHECKED (twice): every new game's rules and scoring tests, thousands of bot matches per game with no errors, hidden cards never visible to the other side, full solo matches on phone and desktop, Coach Max lessons and practice for every game, online rooms with people and bots, all 92 practice drills, the existing games, saves from 6.10 to 7.1.5, every page on phone and desktop.

CARD UNIVERSE 7.1.5 — VIBRATION WHEN YOU PLAY A CARD

INSTALL: web-only release on top of 7.1.4. No database migrations, no server settings. Asset versions are bumped (?v=715) and the language packs carry the new Settings text (language pack version 715). New file: haptics.js (also in the service-worker cache list).

NEW (requested by Restik):
- A short vibration when you play a card, in every game: card games (Durak, Crazy Eights, Go Fish, War, 21, Blackjack, Nines, Old Maid), UNO, party and friend games, Arena, Solitaire, Poker, Puzzles and Coach Max practice. Only your own plays vibrate, not bots or other players. In War, Old Maid and Go Fish your reveal, pick and ask count as plays; in Blackjack and 21, Hit and Stand; in Poker, every move you make.
- Settings › Preferences › Vibration turns it on or off (on by default). The choice stays on the device and is not part of the cloud save.
- Android (Chrome, Samsung Internet, Firefox, the installed app): the phone vibrates.
- iPhone and iPad: Safari does not let web apps vibrate. Instead you feel the light system tap when your finger taps a card to play it (iOS 17.4 and later, with System Haptics on in iOS Settings). On iOS 26.5 and later, Solitaire moves give no tap.

CHECKED: vibration on your plays only and the Settings switch (simulated Android), the iPhone tap overlay on playable cards only, one click per tap, the card still plays (simulated iPhone), every page on phone and desktop without errors, random taps on every solo page, every party game played to the end with 3 players, regression checks.

CARD UNIVERSE 7.1.4 — LIFELIKE AVATARS

INSTALL: web-only release on top of 7.1.3. No database migrations, no new settings. Asset versions are bumped (?v=714) so phones replace the avatar renderer cached by 7.1.3.

NEW (requested by Restik):
- Player avatars are redrawn as lit studio portraits instead of flat cartoons: soft light from the upper left with warm skin shadows, eyes with lids, crease, a detailed iris and a catchlight, eyebrows and beards drawn hair by hair, hair with volume, shine and a shadow on the forehead, a nose and lips shaped by light rather than outlines, a visible neck, shaded clothing and a softly blurred background.
- Every avatar looks the same as before in its choices: the same face shape, hair, colours, clothing, accessories, frames and backgrounds, only drawn more realistically. Nothing has to be bought again and no save changes.

CHECKED: every combination of parts renders (800 random avatars, full and small size), season pass accessories and frames, saves from 6.10 and 7.0, every page on phone and desktop without errors, the avatar creator, home and profile on a phone.

CARD UNIVERSE 7.1.3 — TEAR THE ACE

INSTALL: web-only release on top of 7.1.2. No database migrations, no new settings. Asset versions are bumped (?v=713) so phones load the new end-of-match button. Two new files: ace-tear.js and ace-tear.css (cached for offline play).

NEW (requested by Restik):
- "Tear the ace" ("Порвать туза") on every end-of-match screen: card games, UNO, party games, friend games, poker hands, Solitaire wins and Arena results (players and spectators).
- It opens the ace of spades in the card design you have equipped. Swipe across the card and it rips along your swipe with a ragged paper edge; the two halves fly apart and fall, bits of paper scatter, with a ripping sound and a short vibration on phones that support it. A short swipe says to go all the way across. A tap (or Enter / Space) rips it along a random line.
- "Tear another" deals another ace. Sound on/off, Close and Escape. With reduced motion the halves simply fade.
- Just for fun: no coins, quests, stats or saves change. Only the sound on/off choice is kept on the device.

CHECKED: phone (iPhone 13 size) and desktop: a full blackjack match on the card games page with the original and Gold Luxury decks in English and Russian, party solo in Russian (swipe, short swipe, tap, keyboard, Escape), UNO to the end (the results stay open behind), a poker practice hand, reduced motion, every game page loads without errors, language packs gain 11 lines and change none.

CARD UNIVERSE 7.1.2 — PHONE NOTIFICATIONS FOR MESSAGES, FRIENDS, CHALLENGES, CLUBS AND NEW QUESTS

INSTALL: database migration 017_push_social.sql runs with the usual pre-deploy step (node db/migrate.js) and must be applied before the new api starts. It uses the same API settings as the 6.10 reminders (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, optional VAPID_SUBJECT); keep the same keys, or every saved notification stops until players turn it on again. No paid services and no Firebase: Web Push goes through Apple's and Google's own free push services. Asset versions are bumped (?v=712) and the language packs are rebuilt.

NOTIFICATIONS (requested by Restik):
- Messages: when someone sends you a private message that you haven't read 20 seconds later. Several messages in a row make one notification ("3 new messages"), and a tap opens that conversation. Never from a player you blocked.
- Friend requests: a new request (if it is still open), and when someone accepts yours.
- Game invitations: when a friend invites you to a game or to their private table, while the invitation is still open.
- Club: when a clubmate finishes a club quest ("Claim your 40 coins" if you helped), when a club invites you, when someone asks to join your club (owners and moderators), and when your request to join is accepted.
- New quests: once a day between noon and 10 PM on your clock, when new daily quests are ready (and weekly quests on Mondays). Skipped if you already claimed today's daily reward.
- Season pass: when a new season starts, and about 3 days before the season ends.
- The daily reward and weekend Arena cup reminders are unchanged.
- Notifications are written in the player's app language (all 10 languages) and open the right page when tapped. On Android a new card-suit badge shows in the status bar.

SETTINGS → NOTIFICATIONS:
- A "Turn on" button, then an On/Off switch for each type in two groups (People and Game), and "Send a test notification".
- Guests get the Game types; messages, friends, invitations and club need a signed-in account with a verified email.
- Signing out unlinks the device from the account, so a shared phone stops getting the previous player's messages.

A FRIENDLY PROMPT:
- On Home, Arena and Clubs a short card explains what notifications are for before the phone asks for permission. It never shows on a player's first day (unless signed in) or during the app tour, waits two weeks after "Not now", stops after three tries, and never shows once notifications are on or blocked.

IPHONE AND IPAD:
- Apple only allows notifications for web apps added to the Home Screen (iOS 16.4 or later). In Safari the prompt shows a 3-step guide (Share → Add to Home Screen → open it from there and turn notifications on), and Settings explains it too. Android works straight from Chrome.

CHECKED: 115 API tests (6 new for notifications), a new phone end-to-end test (Settings, the prompt in German, the iPhone guide, a message notification opening its conversation), the clubs end-to-end test, and every page on phone and desktop sizes.


CARD UNIVERSE 7.1.1 — FIXES BEFORE THE 7.0/7.1 RELEASE

INSTALL: web-only fix release on top of 7.1.0. No database migrations, no new settings. Asset versions are bumped (?v=711) so phones replace files cached by 7.1.0.

FIXES (reported by Restik):
- US English: "Practise" is now "Practice" everywhere in English text (for example "Practice again" when a Coach Max practice is complete, "Practice this", and the Daily puzzles calendar). The language packs follow the new English wording, so translations are unchanged.
- Play tab on phones: a game opened from Quests (a ?quest= link) showed only "Tap a game to set up your match" with no game list, because the list was hidden and the match setup sheet stayed closed. On phones the match setup now opens straight away, and the game list stays underneath, so closing the setup shows all games. Tablet and desktop are unchanged. The same applies to the UNO page.
- With a UI style from the shop equipped, the chosen chip in the Play switcher ("Card games", "UNO", ...) had dark text on a dark chip and looked blank. It now uses the style's accent colour with readable text.

CHECKED: phone and desktop pages with every UI style, quest links to the card games and UNO pages, all 10 language packs load.

CARD UNIVERSE 7.1.0 — COACH MAX 2.0 AND EASIER PHONE NAVIGATION

INSTALL: test on staging first (https://web-staging-0ddf976b.up.railway.app). Web-only release: no database migrations, no new settings and no paid services. Asset versions are bumped (?v=710) and the language packs are rebuilt. Coach data lives in the existing synced profile save (cu-profile, key "mastery"), so older app versions keep it untouched.

POST-MATCH REVIEW WITH COACH MAX (review.html):
- After a match ends, "Review with Coach Max" rates every decision you made: best, good, inaccuracy, mistake or blunder, with an accuracy score from 0 to 100.
- Key moments: the three biggest mistakes, each showing what you could see at the time, what you played, the better move and a plain-language reason.
- A move-by-move timeline with previous/next buttons and arrow keys.
- How it works: each choice is replayed many times with the cards you could not see shuffled again, so the review never uses hidden information. It runs in the background after the match, gives the same result every time for the same match, and keeps the last 10 reviews on the device.
- Covered: every party game (Durak, all UNO modes, Crazy Eights, Go Fish, 21, Blackjack, Devyatka, 101, Cheat, President, Hearts, Spades, Rummy, 1000), the card games page, the UNO page, Poker practice hands, Durak for two (host) and Klondike Solitaire (rule checks). War and Akulina have no real choices to review and say so.
- Fair play: nothing is recorded, analysed or hinted during a match, and there is no coaching in the Arena. Reviews never give coins, quests, season XP or achievements.

COACH MAX'S PAGE (tutorial.html):
- Mastery for every game: Newcomer, Learner, Skilled, Advanced, Expert, Master. A level needs both experience and accuracy over your last 10 reviewed matches, so playing a lot is not enough on its own.
- Accuracy trend, matches reviewed, your best game, your top three weak spots with Max's tip, and links to recent reviews.
- Practice plan from Max: 62 short drills that target your weak spots (at least two for each of the 24 skills, including Solitaire and Poker). Every answer is checked by the game engine. Drills give no coins.
- Adaptive lessons: a wrong answer gets a simpler explanation and an extra similar example; quick right answers let you skip ahead. Practice bots get easier after losses and stronger after wins (Casual to Expert).
- Hints in practice matches only: a nudge first, then the card, then the full reason. After a weak practice move, "Undo and explain" lets you take it back and learn why.

EASIER TO FIND EVERYTHING ON A PHONE (requested by Restik):
- New Menu tab in the bottom bar (Home, Play, Arena, Quests, Menu). It opens a sheet with every part of the app in five groups: Play, Season, Community, Learn, Profile & settings. It shows badges for the daily reward, pass rewards, quests and today's puzzles, includes the language picker and works offline.
- Every feature is at most two taps from any page. Profile is one tap from the avatar on Home.
- Home on phones: a quick-access row (Puzzles, Season pass, Clubs, Coach Max, Shop), a shorter banner, and the game tiles higher up. Tablet and desktop layouts are unchanged.
- Fixes: Profile has a Home button, puzzles are in the Play switcher, the rules open directly, and German and Russian text no longer overflows on small screens. The app tour now points at the Menu.

CHECKED: post-match analyser tests (18), academy tests (12), 62 drills verified by the engine, engine check (774 bot games, 0 errors), review, academy, Coach Max end-to-end and phone navigation walkthroughs (1,940 phone checks on 5 screen sizes and languages), page smoke on phone and desktop, regression checks, monkey test and the 6.10 save compatibility check.

CARD UNIVERSE 7.0.0 — COMMUNITY & SEASONS: DAILY PUZZLES, PLAYER CLUBS AND A FREE SEASON PASS

INSTALL: test on staging first (https://web-staging-0ddf976b.up.railway.app). Database migrations 015_clubs.sql and 016_club_events.sql run with the usual migrate step (pre-deploy node db/migrate.js) and must be applied before the new api starts, because Arena results now also count for clubs. No new settings and no paid services. Asset versions are bumped (?v=700) and the language packs are rebuilt.

HOME (requested by Restik):
- A new "This season" row: the season pass (level, XP bar, time left, rewards waiting), today's daily puzzles (solved count, streak, time until new puzzles) and your club. It reads only data already on the device, so it adds no server requests.
- The personal hub's heading on Home is now "Quests & collection", so it isn't confused with the new player clubs.

DAILY PUZZLES (puzzles.html):
- Four new puzzles every day (UTC), the same for every player: Beginner, Intermediate, Advanced and Expert. They are Durak endgames, Crazy Eights finishes with a known draw pile, and Spades endings played with all hands open.
- Every puzzle is calculated: an exact solver proves a winning line exists and that not every first move wins. Opponents always answer with their best move, and any other winning line the player finds is accepted.
- Coach Max gives up to three optional hints (what to look at, the key idea, then the move). A losing move is played out, Max explains in plain words why it fails, and the position resets. After solving, the full solution is explained step by step, or played again on the table.
- Rewards: 20, 30, 45 and 60 coins, paid once per puzzle and only for today's puzzles, also when the same account plays on two devices. Season pass XP too.
- Streaks (days in a row with at least one solved puzzle), statistics (by level, solved without hints, average tries, best streak), a 30-day calendar to replay past puzzles for practice (no coins), and a new "Puzzle solver" achievement set.
- The puzzle bank runs to January 2028 and works offline.

PLAYER CLUBS (clubs.html, needs a verified account like the Arena):
- Create or join a club: name, description, one of 32 original emblems and two colours. Public clubs are open to everyone; private clubs take requests or invitations (requests and invitations expire after 7 days).
- Roles: owner, up to 6 moderators and members. Clubs start with 10 places and grow to 30 with club levels.
- 3 daily and 3 weekly club quests shared by all members. Finished matches and solved puzzles count (sent in small batches, at most every 2 minutes); Arena matches count automatically. Daily limits per player stop farming, and War wins don't count. Every member who helped can claim the coin reward once.
- 20 club levels with perks (more places, colours, emblems and emblem frames), 13 club achievements, and the new "Club spirit" player achievements.
- All-time club ranking and a weekly competition (Monday 00:00 UTC). Members of the top 3 clubs claim a podium prize once.
- Club chat (members only) with the same filter as the Arena chat. Moderators can delete messages and mute; owners and moderators can kick and ban. Players can report a club, a member or a message; blocked players are hidden.
- Admin: a new "Club reports" section to dismiss a report, clear a description, rename or close a club, remove a message or a member.
- The Arena profile shows the player's club.

FREE SEASON PASS (pass.html):
- A 50-level reward track, completely free. Season 1 "Winter Crown" runs from 21 December 2026 to 28 February 2027; after that every season lasts two months, each with its own theme and rewards (Blossom Court, Coral Tides, Solar Flare, Harvest Moon and Starfall Gala follow in 2027).
- XP from playing (finish +25, win +15 extra, full XP up to 300 a day then less; War, Blackjack and 21 give less), the daily reward, daily and weekly quests, daily puzzles and 8 season challenges per season. About 20 minutes a day reaches level 50 in six to seven weeks.
- Exclusive rewards each season: a card design, 2 card backs, 2 tables, 2 avatar accessories, 3 profile frames, 3 profile banners and 4 titles, with rarity colours (Common, Rare, Epic, Legendary, Mythic), and coins on the other levels. Milestones every 10 levels pay extra and celebrate.
- Countdown, "Claim all", the season history (unclaimed rewards stay claimable for 7 days after a season ends), and everything earned stays owned for good.
- New in the Inventory: Banners and Titles tabs and season card backs. The profile shows the equipped banner and title.

ALSO:
- New achievement sets: Puzzle solver, Season traveller and Club spirit.
- The reward message for gifts and prizes now names coins and items correctly (it used to always say "a new table").
- Developer checks (dev/) run the site in guest mode, so the page check really loads every page again.

FILES: puzzles.html/js/css, puzzle-core.js, puzzle-solver.js, puzzle-coach.js, puzzle-bank.js; pass.html/js/css, pass-core.js; clubs.html/js/css, club-core.js, club-emblem.js, admin-clubs.js; home-hub.js/css; backend/clubs/service.cjs, backend/src/club-store.js, backend/db/migrations/015_clubs.sql; dev/puzzles/, dev/pass-check.js, dev/pass-e2e.cjs, backend/test/clubs.test.js and new e2e tests. economy.js gains extension points (extra reward types, equip slots, progress hooks); cloud-sync.js merges puzzle and season pass progress from two devices.


CARD UNIVERSE 6.10.0 — REMINDERS AND EMAILS IN YOUR LANGUAGE

INSTALL: test on staging first (https://web-staging-0ddf976b.up.railway.app). Database migration 014_push.sql (runs with the usual migrate step). Asset versions are bumped (?v=6100).
New API settings for reminders (without them reminders stay off and the Settings switches are hidden):
  VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY  — one key pair per server; make one with `npx web-push generate-vapid-keys`
  VAPID_SUBJECT                        — optional, for example https://carduniverse.app/ or mailto:you@example.com
Keep the same keys afterwards: new keys make every saved reminder stop working until players turn it on again.

REMINDERS (requested by Restik):
- Settings → Reminders has two switches:
  - Daily reward: a notification at 6 PM on the player's clock when today's reward is still waiting (signed-in players who already claimed it get none).
  - Weekend Arena cup: a notification 10 minutes before the Saturday and Sunday cups.
- Works for guests and signed-in players. Notifications are written in the player's app language and open the right page when tapped.
- iPhone and iPad: Apple only allows notifications for web apps added to the Home Screen (iOS 16.4 or later). Settings explains this when needed.

EMAILS IN YOUR LANGUAGE:
- Sign-up, password reset and new-passkey emails are sent in the language chosen in the app (or the browser's language), in all 10 languages.


CARD UNIVERSE 6.9.0 — THE WHOLE GAME IN ALL 10 LANGUAGES

INSTALL: test on staging first (https://web-staging-0ddf976b.up.railway.app). No database change and no new settings. Asset versions are bumped (?v=690) so phones that already opened 6.8.x get the new files.

TRANSLATION (requested by Restik):
- Every part of the app now switches language, not just English and Russian: English, Russian, Ukrainian, Spanish, Portuguese, French, German, Italian, Polish and Czech.
- About 3,500 lines per language, including the "hidden" text: pop-ups, confirm boxes, error messages, Coach Max hints and lessons, bot and table status messages, quests, shop items, achievements, Arena (seasons, cups, rewards), poker, solitaire, account and sign-in, the app tour, and the admin and stats pages.
- How it works: locales.js loads one language file (lang/<code>.js) and translates the page as it changes, including pop-ups. Player names and chat are never translated.
- Language files are saved for offline play once opened.
- Emails sent by the account server stay in English.
- Translation tools and source files are in dev/i18n/ (see dev/i18n/README.txt) for adding or fixing lines later.

ALSO FIXED:
- English Coach Max hints no longer garble words (for example "avoid" became "aout of that symbol").


CARD UNIVERSE 6.8.1 — SCREEN FIXES AFTER A FULL UI CHECK

INSTALL: test on staging first (https://web-staging-0ddf976b.up.railway.app). No database change and no new settings. Asset versions are bumped (?v=681) so phones that already opened 6.8.0 get the new files.

FIXES (requested by Restik):
- Home: the first line of the banner title ("Game night") was cut off after the app tour. The tour no longer scrolls inside the banner.
- Card games: game descriptions are shown in full instead of being cut after two lines.
- Home: the daily reward button, the Quests / Collection / Inventory tiles and other words no longer run out of their boxes or break in the middle on small phones.
- Durak: the score line no longer sits under the Reset score button.
- Solitaire: the Waste pile label fits on small phones (and reads "Сброс" in Russian).
- Shop: the Poker chip shop button no longer overlaps the category tabs.
- Russian: correct word endings in quests and card counts ("1 игру", "3 карты"), and the card-game tiles, library, club and profile labels are translated.


CARD UNIVERSE 6.8.0 — EASIER NAVIGATION AND A FIRST-TIME APP TOUR

INSTALL: test on staging first (https://web-staging-0ddf976b.up.railway.app). When it looks right, merge into main. No database change and no new settings.

EASIER NAVIGATION (requested by Restik):
- Bottom bar: five tabs instead of seven: Home, Play, Arena (the big middle button), Quests and Profile. Quests shows a red number when a quest reward is ready to claim.
- Play: every game page (card games, UNO, poker, lessons, play with friends) has a bar at the top that jumps between Card games, UNO, Poker, Solitaire, With friends and Learn.
- Phones: tapping a game opens its match setup as a sheet from the bottom (opponents, variant, Start) instead of scrolling down below the game list. Swipe it down, tap outside or tap ✕ to close it. Desktop keeps the setup beside the list.
- Shorter pages on phones:
  - Home: one "Play" grid with every game (Card games, UNO, Arena, Poker, Solitaire, Learn); a smaller banner; the daily reward folds up once claimed.
  - Card games and UNO: compact game list without the big banner.
  - Quests: Daily, Weekly and Endless tabs instead of one long page. A finished quest shows Claim, an unfinished one shows Play.
  - Arena: all nine sections fit in a grid at the top (no sideways scrolling), with a smaller season card.
  - Poker and lessons: smaller headers and a tighter lesson list.

APP TOUR:
- The first time a player opens the game, a short guided tour points out each part of the app: the Play grid, the Play tab and its game bar, playing with friends, Arena, daily rewards, quests, coins, the club (shop, avatar, inventory) and the profile. "Not now" or "Skip tour" closes it.
- Seen once is seen everywhere: the tour is remembered on the device (it stays even after signing out) and in the save, so it follows the account to other devices.
- Profile > Settings > App tour shows it again.

FILES: app-ux.js and app-ux.css (bottom bar layout, game bar, setup sheet, compact phone layouts), tour.js and tour.css (the app tour). nav.js has the new tabs and the quest badge; club.js adds the quest tabs; economy.js and cloud-sync.js remember the tour in the save; daily-reward files are now cached for offline play.


CARD UNIVERSE 6.7.0 — DAILY REWARDS, ARENA SEASONS, PRIVATE TABLES, WEEKEND TOURNAMENTS, PROFILES AND REACTIONS

INSTALL: test on staging first (https://web-staging-0ddf976b.up.railway.app, which deploys from this branch). When it looks right, merge into main. Railway deploys the api and web services from main, and the api's pre-deploy step (node db/migrate.js) applies db/migrations/013_rewards_rooms.sql (server-paid rewards, private tables). Staging also sets ARENA_TEST_MODE=1 on the api, which adds test buttons for seasons and weekend tournaments. Never set ARENA_TEST_MODE on production.

DAILY REWARDS (requested by Restik):
- New card on the home page: claim coins once a day (UTC). Days in a row build a streak over a 7-day track: 50, 75, 100, 125, 150, 200 and 400 coins on day 7, then the track starts again. Missing a day starts again from day 1.
- Signed-in players claim through the server copy of their save, like quests; guests claim locally. The streak is part of the save and follows the account.

ARENA SEASONS:
- Seasons are monthly and end at midnight UTC on the 1st. When a season ends, ranked players get a reward for their final tier on the Ranked tab:
  Bronze 100 coins, Silver 250, Gold 500 and a Gold badge, Platinum 1000, the Platinum Arena table and a badge, Diamond 2000, the Diamond Arena table (plus Platinum Arena) and a badge.
- The rewards are paid by the server once per season (it can't be claimed twice) and arrive in the save like gifts. The two arena tables are exclusive: they can't be bought and only show in Inventory once earned.

PRIVATE TABLES:
- Arena > Play > Private table: create a table for 2, 3 or 4 players in any Arena game and get a short code and a link. Friends join with the code or link, or the host invites them from Friends ("Invite to table") or from a private message (the invite shows as a card with a Join button). The host starts the match when the seats are full. Private matches don't change ranks. Tables close after an hour without a start.

WEEKEND TOURNAMENTS:
- Arena > Weekend: a free knockout cup every Saturday and Sunday at 18:00 UTC, with a different game each day. Register any time before the start (up to 32 players, at least 4 to run). The bracket draws itself at the start time; byes go to the first round.
- Prize pool: 1000 coins or 150 per player, whichever is more. The winner gets half, the runner-up a quarter, and the two semifinalists share the rest. The winner also gets a champion badge. A player who doesn't move in time loses the match.

PLAYER PROFILES:
- Tap any player name (leaderboard, friends, search, chat, opponents, tables, brackets) to see their profile: rank and points this season, win rate, wins per game, favourite game, badges and weekend wins, with buttons to message them, add them as a friend, or invite a friend to a table.

TABLE REACTIONS:
- During an Arena match, a reaction bar sends quick emotes (GG, 👍, 😂, 😮, 😅, 🤔, 😠, 🙏). They show as a bubble by the player's name and are limited so they can't be spammed.

ALSO: Arena matches can now have 3 or 4 players (private tables), and the match screen lists every opponent.

FILES: daily-reward.js and daily.css (home card), cu-texture-platinum-arena.webp and cu-texture-diamond-arena.webp (exclusive tables). economy.js adds the login reward and exclusive items; arena.js/arena.html/arena.css add the new Arena screens; backend/arena/service.cjs adds tables, seasons, weekend cups and profiles; backend/src/arena-chat.js adds reactions.


CARD UNIVERSE 6.6.1 — UI STYLES AND BUNDLES IN THE SHOP

INSTALL: test on staging first (https://web-staging-0ddf976b.up.railway.app, which deploys from this branch). When it looks right, merge into main and Railway deploys the web service. No database change and no new settings.

UI STYLES (requested by Restik):
- The game keeps its original look by default. Nothing changes for a player who doesn't buy a style.
- New shop category: Quests > Shop > 🎨 UI styles. A style restyles the app on every page (home, game menus, Arena, Party, Quests, Profile, Settings, Account and the bottom bar).
- There are 10 styles, one for each card design, and each is made to sit with that deck and one of the existing tables (the table's texture shows through the page banners):
  - Gold Luxury (500): black and gold, with the Black Leather table.
  - Matte Black (400): black and white with a red accent, with Dark Walnut.
  - Classic Casino (400): green, red and cream with serif headings, with Emerald Casino.
  - Neon Cyber (600): dark with magenta and cyan glow, with Carbon Fiber.
  - Dark Marble (500): grey stone with copper, with Slate Stone.
  - Rustic Engraving (450): wood brown and parchment with serif headings, with Honey Oak.
  - Frosted Silver (450): cool silver and ice blue, with White Marble.
  - Royal Sapphire (550): deep blue with serif headings, with Blue Felt.
  - Rose Gold (550): wine red and rose gold, with Burgundy Felt.
  - Aurora Prism (650): dark with a teal-to-violet gradient, with Midnight Denim.
- Each shop card shows a small preview of the style in its own colours and table texture.
- Buying asks for confirmation like other shop items and switches the style on straight away. Owned styles are in Inventory > 🎨 UI styles, and "Use original design" switches back.
- Styles use the Inter font, shipped with the game (Latin and Cyrillic; other alphabets use the device's font).
- Playing cards, card backs, tables and avatars keep their own look; the style changes the app around them.
- The equipped style is part of the save, so it follows the player's account to other devices, and the phone's title bar colour follows it.

BUNDLES:
- New first shop category: 🎁 Bundles. Each bundle is a card design, its matching table and its matching UI style, for 30% less than buying them one by one, and buying it equips all three.
- Full bundle prices: Gold Luxury 1720, Matte Black 940, Classic Casino 980, Neon Cyber 1580, Dark Marble 1370, Rustic Engraving 1190, Frosted Silver 1300, Royal Sapphire 1230, Rose Gold 1160, Aurora Prism 1510.
- Items the player already owns are not charged again: the price drops to 30% off whatever is still missing. When everything is owned, the button becomes "Equip all".

FIX:
- UNO on a wide screen: the "UNO games" banner now sits at the top, above the editions and match setup (before, it dropped below them).

FILES: ui-style.js (puts the equipped style on the page before it is drawn), ui-styles.css (the styles, all scoped to an equipped style), inter-latin.woff2, inter-cyrillic.woff2 and INTER-LICENSE.txt (SIL Open Font License). economy.js adds the ten ui: items, the ui equip slot and bundles; club.js adds the Bundles and UI styles tabs and their previews.

CARD UNIVERSE 6.5.0 — FRIEND INVITE LINKS, FINDING PLAYERS AND PRIVATE MESSAGES

INSTALL: merge into main. Railway deploys the api and web services from main, and the api's pre-deploy step (node db/migrate.js) adds the new tables and their realtime notices (db/migrations/012_friends_messages.sql). No new settings.

FRIENDS (requested by Restik):
- Invite a friend: Arena > Friends shows your invite link, a QR code of it and a short 6-character code. Share link opens the phone's share sheet (or copies the link), Copy link copies it.
- The other person only opens the link or scans the QR code, then taps Accept. They don't type anything. If they are not signed in yet, the invitation waits until they sign in and come back to Arena.
- The short code works too: type it in "Have a code?" (a pasted link also works there).
- The link and code last 7 days. New link replaces them, and the old ones stop working.
- Find players: search by profile name, then Message or Add friend. Add friend sends a request they accept, as before. If they already asked you, it accepts their request.
- The 12-character friend code still works and still sends a request.

PRIVATE MESSAGES (requested by Restik):
- New Messages tab with a count of unread messages. Search a name to start a conversation, or tap Message next to a friend, a friend request, or ✉️ next to someone in Arena chat.
- Messages arrive live. A conversation shows whether you are friends and has Add friend (or Accept) and Block.
- Same safety rules as Arena chat: no links, email addresses, social accounts or phone numbers, swear words masked, one message a second. Players can start conversations with at most 30 new people a day (friends don't count). Messages are kept for 30 days.
- "Who can message me": Everyone (the default) or Friends only.
- Block: removes them from your friends, drops their requests and invitations, and stops their messages and friend requests. They are not told. Blocked players are listed under Friends > Blocked players, with Unblock.

SERVER:
- New Arena operations: friendLink, friendLinkInfo, acceptFriendLink, block, unblock, dmSetting; friendRequest also takes a player tag.
- /v1/arena/players?q=<name> (search, 30 a minute), /v1/dm (conversations), /v1/dm/<tag> (read a conversation, which marks it read, and send).
- Players are addressed by the public tag Arena chat already used, never by account id or email. Wrong invite codes are limited to 20 an hour per player.

CARD UNIVERSE 6.4.2 — DURAK TRUMP CARD

INSTALL: merge into main, then deploy the web service. No database change and no new settings.

CHANGE (reported by Restik):
- In Durak parties and solo Durak, the face-up trump card no longer sits in the same row as the attacks. It now lies sideways under the deck in its own strip at the top of the table, with "Trump ♣ · 9♣ under the deck · 18 left" beside it, and a dashed line and an "On the table" label separate it from the cards to beat. Before, players took it for an attack they had to cover. When the deck runs out, the strip just shows the trump suit.

CARD UNIVERSE 6.4.1 — ARENA TAB AND RANK ORDER

INSTALL: merge into main, then deploy the web and api services. No database change and no new settings.

CHANGES (requested by Restik):
- Arena has its own tab in the centre of the bottom bar, shown as a raised gold button between UNO and Party on every page. On the Arena page it is highlighted, and Party is no longer highlighted there.
- Rank divisions count up: Bronze I is the lowest and Bronze III the highest, then Silver I to III, Gold I to III, Platinum I to III and Diamond I to III. Points per division are unchanged, and nobody's points change.

CARD UNIVERSE 6.4.0 — ARENA CHAT AND CURRENT MATCHES

INSTALL: merge into main. Railway deploys the api and web services from main, and the api's pre-deploy step (node db/migrate.js) adds the chat table and its realtime notices (db/migrations/011_arena_live.sql). No new settings.

ARENA:
- New Live tab: "Open tables" lists players waiting for an opponent, with Join to sit down with that player (a four-player cup shows how many have joined). "Playing now" lists public tables in progress, with Watch. The list updates by itself.
- Watching a table shows the board, whose turn it is, both players' card counts and the timer, live. Spectators never see anyone's cards. Friend matches are never listed and cannot be watched.
- New Chat tab: one chat for everyone in the Arena.
- Table chat under the cards during a match, shared by both players and anyone watching. It folds away, and shows a count of new messages while folded.
- Chat safety: links, email addresses, social account names and phone numbers cannot be sent, common swear words are masked, and each player can send one message a second. The 🔇 button next to a message mutes that player on the device (Unmute all undoes it). Messages show the Arena player name, never an email, and are deleted after two days.

SERVER:
- /v1/arena/live (open and playing tables), /v1/arena/watch/<match> (spectator view without hands), /v1/arena/chat/<lobby or match> (read and send).
- The realtime stream takes ?topics=arena,match:<id> so the lobby and spectators hear about public changes; streams without topics are unchanged.



CARD UNIVERSE 6.3.2 — ARENA AND MULTIPLAYER CHECK

INSTALL: merge into main, then deploy the web and api services. No database change and no new settings.

WHAT WAS CHECKED:
Arena was played by 16 simulated players in Europe (Prague, London, Berlin, Madrid) and the Americas (New York, Chicago, Los Angeles, Sao Paulo), each with its own network delay: every Arena game in Quick match and Ranked duel, four-player cups with two European and two American players, friend requests and invitations across the ocean, double-tapped moves, a move racing a forfeit, 12 players pressing "Find match" at the same moment, 10 players joining a cup at once, the daily ranked limit, timeouts, and a phone reloading in the middle of a match. A phone in Prague (Czech date format) and a desktop in Los Angeles also played full matches through the real pages while their device clocks were 2.5 minutes fast and 1.5 minutes slow. Private online parties were played in all 29 games with every message delayed like a transatlantic link. No server errors were found.

ARENA (reported by Restik):
- Players are shown by their profile name instead of "Player D88EDC". The name also appears in match history, friend lists and the leaderboard. Players without a profile name still get the short code name.
- Ranks have divisions: Bronze III, II, I, then Silver, Gold, Platinum and Diamond, each with III, II and I. The progress bar shows the next division. Before, a player below 1,000 points saw "Next rank · Bronze" while already Bronze.
- Your hand is sorted: Durak by value with trumps last, UNO by color then number, Go Fish by value, other games by suit then value.
- With the original card deck, red suits (hearts and diamonds) are red and UNO cards keep their color on the cards you can play. Before, playable cards turned black and white.

UNO AND OTHER GAMES (reported by Restik):
- Choosing a color in UNO no longer blurs the whole screen. The choice sits at the top, so your hand stays visible while you choose. The same applies to choosing a suit in Crazy Eights, Beat or Transfer in Durak, Ask in Go Fish, and the move list in friend games.

ARENA (found in the check):
- The turn timer and "Finding players" use the server's clock. Before, a phone whose clock was a few minutes off showed the wrong time left, could show the opponent's time as already up, and could drop back to the game picker while still searching.
- "Slow down" no longer appears when you move right after your opponent. The limit is now per player, and a too-fast tap is retried once automatically.
- A searching player who fell out of a busy queue is put back by the next automatic check.
- The game and match type you picked are remembered after a reload, so a reload no longer silently switches you to Classic UNO.
- The "Searching" message disappears when the match opens.
- When a turn timer runs out, the button says whose time ran out: "Opponent ran out of time · claim the win" or "Your time ran out · end the match".
- The Season tab says when the season ends in your own time zone (seasons change at midnight UTC, which is the afternoon of the last day of the month in the Americas).

SERVER:
- Every API answer includes the server time, so pages can correct a wrong device clock. Sign-in tokens are also refreshed on the server's clock.

CARD UNIVERSE 6.3.1 — PHONE CHECK FIXES

INSTALL: merge into main. Railway deploys the web and api services from main. No database change and no new settings.

WHAT WAS CHECKED:
Every screen and every game mode (8 card games, 11 UNO editions, 7 party games, poker, solitaire, Coach Max lessons, friend games, Arena, shop, quests, profile, settings, account, admin, statistics) on iPhone SE, iPhone 15, iPhone 15 Pro Max (Safari engine), Galaxy S24, Galaxy S9+, Pixel 7 (Chrome engine), phones held sideways and desktop Chrome and Safari, against a local copy of the Railway setup (API and PostgreSQL 18). Sign-up, email verification, sign-in, wrong password, password reset, sign-out, guest progress carried into a new account, a purchase saved when the page is left at once, admin coins, announcements and statistics were run on an iPhone. No script errors were found on any screen.

PHONES:
- Your hand and the action buttons now stay at the bottom of the screen in every game when a phone is held upright, and a new game scrolls the table into view. Before, the hand started below the screen in every game, so players scrolled down to see their cards and up to see the table on each turn. Desktop, tablets and phones held sideways are unchanged.
- Long email addresses on the Account and Admin pages wrap onto a second line. Before, they pushed the whole page sideways and cut off the bottom menu.
- Tapping a text box (email, password, names, room code, search) no longer zooms the page in on iPhone.
- Larger touch areas for the poker "Cards" back link, "Reset score", the UNO settings button and the Arena "Private parties still work" link.

SITE AND SERVER:
- The game has a favicon (browser tab icon). Browsers asked for /favicon.ico on every visit and got "not found".
- Opening the API address itself, or its favicon, answers instead of logging "not found".


CARD UNIVERSE 6.3.0 — SIGN IN WITH A PASSKEY (FACE ID, FINGERPRINT)

INSTALL: merge into main. Railway deploys the api and web services from main, and the api's pre-deploy step (node db/migrate.js) adds the two new tables (db/migrations/010_passkeys.sql). No new settings are needed: passkeys use the domain of SITE_URL (carduniverse.app) and the ALLOWED_ORIGINS on it.

PLAYERS:
- Account > Passkeys > Add a passkey. Needs a signed-in account with a verified email. The phone or computer asks for Face ID, Touch ID, a fingerprint, Windows Hello or the screen lock, and saves the passkey.
- Signed out: "Sign in with a passkey" on Account signs in with no email or password. Saved passkeys are also offered in the email field's autofill.
- Works in Safari and Chrome on iPhone and iPad (iOS 16 or newer), Android 9 or newer, Mac, Windows and Chromebook, in the browser and in the installed app. Passkeys in iCloud Keychain, Google Password Manager, Samsung Pass, 1Password, Bitwarden and similar sync to the player's other devices; on a computer, a passkey on a phone can be used by scanning a QR code.
- Each passkey is listed with where it is saved, when it was added and last used, and can be removed. Removed passkeys are also dropped from the device's password manager where the browser supports it.
- Email and password sign-in keep working as before. (Google sign-in stays off, as set with GOOGLE_SIGNIN=off.)

SECURITY:
- Only the public key is stored on the server; the private key never leaves the player's device or password manager.
- The device must verify the player (Face ID, fingerprint, PIN or screen lock) every time.
- The owner gets an email whenever a passkey is added. Resetting the password removes every passkey along with signing out every device, so a player can take back an account someone else got into.
- Each sign-in challenge works once and for five minutes; responses for another website, replayed responses and cloned security keys are refused.

CARD UNIVERSE 6.2.0 — OWN ACCOUNTS SERVER (POSTGRESQL 18)

INSTALL: do not publish this release on its own. It replaces Firebase with the Card Universe API in backend/, so the API must be running, accounts and saves must be imported from Firebase, and account-config.js must hold the API address first. Follow backend/MIGRATION.md. Until then the live site stays on 6.1.3.

ACCOUNTS:
- Signing in shows only that account's progress. Progress already on the device is kept as a recovery copy instead of being mixed in.
- Signing out saves first, then starts a fresh guest profile on the device.
- Purchases and coins are saved within a moment, and again when the page is closed.
- Two devices that change the same account are merged: coin changes from both are added up and owned items are combined.
- Existing accounts keep their email, password and Google sign-in. Everyone signs in once after the switch.

SERVER:
- Party coin gifts and claims are checked by the server; gifts can no longer create coins.
- Arena runs the same match logic on the new server.
- Anonymous statistics are counted by the new server, and only the verified administrator can read them on the Statistics page. No Firestore rules are needed any more.

CARD UNIVERSE 6.1.3 — STATISTICS UPDATE

INSTALL (works over 6.1.2):
1. Upload the changed and new files to the root of the EXISTING GitHub Pages repository, replacing the matching files. Keep the same website address and installed app. Do not clear website data. Accounts, coins, saves, quests and achievements are unchanged.
2. Publish the new Firestore rules (required for statistics): Firebase console > Firestore Database > Rules, replace everything with the contents of firestore.rules from this update, then press Publish. Or, with the Firebase CLI: firebase deploy --only firestore:rules --project card-universe-0. The rules only add the two statistics collections and let the administrator count accounts; every other rule is unchanged.
3. Open Admin panel > Statistics while signed in with the administrator account.
Until the rules are published, the game works normally, nothing is recorded, and the Statistics page says permission is denied.

STATISTICS PAGE (administrator only):
- Live now, refreshed every 20 seconds: how many people are on the website, how many are playing a game, how many are in menus, how many are signed in, and a list with each person's nickname (or Guest), what they are doing, region, device, coins and when they were last active.
- Players: registered cloud accounts, unique visitors ever, active today, last 7 days and last 30 days, new in the last 7 days, and visitors who came back.
- Activity for 7, 30 or 90 days: page views, visits, average visitors per day, pages per visit, matches finished, games started, and a daily chart of visitors, page views, visits or matches. Download CSV saves the daily numbers.
- Breakdowns: pages visited, matches finished by game, games started, regions, languages, phone/tablet/computer, installed app or browser, where visits come from, and busy hours in your own time zone.
- Recent players: the last 100 devices with nickname, last seen, region, device, coins, visits, pages, matches and first visit.

PRIVACY:
- No email address, IP address or cookie is stored. The region comes from the device's time zone (for example "Prague · Europe"). Each device gets a random id kept on that device only.
- Nicknames and coins are what each device last reported, shown only to the administrator.
- Players can turn it off in Settings > Anonymous statistics. Browsers that send Global Privacy Control are never counted.
- Firestore usage: one small write per page view and one every 90 seconds while the game is open and in use (none after 10 idle minutes or in a hidden tab).

LIMITS:
- Counting starts when this update is installed; there is no earlier history.
- Visitors are counted per device and browser, so one person on a phone and a laptop counts twice.
- Anyone can add to the counters (only one at a time and only to known fields), so a determined person could inflate them.

TESTING:
dev/stats-rules.test.cjs runs 37 rules checks on the Firestore emulator. dev/stats-e2e.cjs opens real pages with the Firebase SDK against the Firestore and Auth emulators: two players browse and play, a third turns statistics off, the administrator sees the live list, totals, regions and chart on desktop and phone, and a non-admin account is refused. Pages, regression and random-click tests pass. No live service is touched.


CARD UNIVERSE 6.1.2 — SAVE SAFETY UPDATE

INSTALL (works over 6.1.1):
Upload the changed files to the root of the EXISTING GitHub Pages repository, replacing the matching files. Keep the same website address and installed app. Do not clear website data. Firebase configuration, Firestore rules and the Arena backend are unchanged; nothing needs to be deployed to Firebase. The save format is unchanged, so 6.1.1 and 6.1.2 devices on the same account keep syncing.

SAVE FIXES:
- Playing on two devices no longer throws away progress. Before, when one device played offline (or between syncs) while another device on the same account also played, the first device's coins, matches and purchases were replaced by the other device's save and only kept as a downloadable recovery file. Now both sets of progress are merged: coins earned or spent, purchases, match history, achievement and endless-quest progress, profile games and wins, coach progress, scoreboards, equipment and avatar. Rewards, gifts and chip purchases are already confirmed in the cloud, so they are never paid twice. A recovery copy is still kept.
- A damaged save on the device can no longer reset the account. Before, if the saved coins data on a device could not be read, the game started over at 300 coins and uploaded that over the cloud save. Now the unreadable data is kept on the device and the cloud save is restored instead.
- Recovery copies made at sign-in or when switching accounts are no longer pushed out by routine merge copies.
- Scoreboards add each finished round to the latest saved score, so a score updated in another tab or by cloud sync is not overwritten.
- The game asks the browser once to keep its storage, so saved progress is less likely to be cleared when the device runs low on space.

GAME FIXES:
- UNO Party: the Drawn Together card now links two players for one shared draw, then the link ends. Before, the link lasted for the rest of the game, so in 2-player games every draw was doubled and about 1 game in 70 never finished (it hit the 3,000-move draw). The solo UNO page and party games both use the new rule; Coach Max explains it.

DESIGN FIXES:
- The version now shows on the Home screen under the Card Universe logo.
- Home screen: the tagline no longer runs under the card picture on phones; mode counts are corrected (Card games 18, Play solo 29) after Durak Combined was removed.
- Quests read "Finish 1 Durak match" and "Win 1 match" instead of "matches".
- Arena shows plain messages when it cannot connect, instead of Firebase setup text meant for the site owner.

TESTING:
New dev/save-scenarios.js runs 10 cloud-save checks on two simulated devices with a fake Firebase (dev/mock-firebase.js); 6 of them fail on 6.1.1 (lost offline progress, history, profile stats, an offline purchase, and the damaged-save reset) and all pass on 6.1.2. Coach routes, bot games (UNO Party longest bot game: 3,000 moves before, about 500 now), all pages on desktop and phone sizes, random-click tests, earlier regression checks, the party scenarios and the full party sweep pass. No live service is touched.


CARD UNIVERSE 6.1.1 — FIXES UPDATE

INSTALL (works over 6.1.0):
Upload the changed files to the root of the EXISTING GitHub Pages repository, replacing the matching files. Keep the same website address and installed app. Do not clear website data. Firebase configuration, Firestore rules and the Arena backend are unchanged; nothing needs to be deployed to Firebase. Accounts, coins, chip wallet, cosmetics, quests and achievements are unchanged.

PARTY FIXES:
- A guest can no longer take over host controls by connecting with a crafted peer name.
- When a player vanishes without closing (killed tab, lost network), the room now notices within about 15 seconds, marks the seat as reconnecting and offers the bot replacement. A guest whose host vanishes now sees "Reconnecting" instead of waiting forever.
- The host reconnects to the signalling service after a drop, so new guests can still join.
- Rematch waits until every player is connected and ready.
- Guest names are cleaned and duplicate names get a number. Bot-replacement names stay within the name limit.
- Turn countdown is corrected for clock differences between devices.
- The admin sandbox notice only shows to the admin.
- Players now see who is watching the room ("Watching: …" next to the player count).
- Durak Combined is removed. It played exactly like Transfer; 1,000 bot games with 2 to 6 players matched move for move. Old links to Combined open Transfer instead. Old Combined scoreboards and coach progress stay saved but are no longer shown. Arena no longer offers Combined, and past Combined matches still show in Arena history. Quests and achievements are unaffected because they count all Durak variants together. The party now has 29 games; the default party game is Transfer.
- UNO: when the draw pile runs out during a stacked draw penalty, the penalty is no longer lost.

GAME AND PAGE FIXES:
- Poker: the dealer button now moves between seats instead of always being yours, and bots fold weak hands and raise strong ones instead of calling almost every bet. Coach lessons keep their fixed deal.
- Playing over plain HTTP on a local network (no HTTPS) no longer breaks Solitaire, the classic games, UNO or the two-player Durak page.
- Classic UNO page loads its finishing styles.
- Poker: "Resume your saved hand" is no longer disabled when every chip is on the table; menu navigation is set up before entering a game.
- Solitaire records a win once per deal.
- Arena: stops re-running season setup on every snapshot and tolerates missing profile fields.
- Profile save no longer overwrites stats written by another tab.
- Card details on the two-player Durak page are drawn as text, not HTML.
- Animations follow the system "reduce motion" setting until changed in Settings.
- Background polish timer pauses while the tab is hidden.
- Coach Max picture is 10 times smaller (same file name).
- Result grammar ("You win!", "Ann wins with").

TESTING:
All 29 party games were played to the end through the real interface with 2, 3 and 4 players over a local signalling server. Every page was loaded on desktop and phone sizes and stress-clicked. The dev/ folder holds these tests; see dev/README.md. They do not touch Firebase or any live service.


CARD UNIVERSE 6.1.0 — COMPETITIVE UPDATE

WEBSITE INSTALL (works over version 6.0.0):
1. Extract v6_1_0_Card_Universe_Update.zip. Upload all the contents to the root of the EXISTING GitHub Pages repository and replace the matching files.
2. If coming from an older version, upload the full v6_1_0_Card_Universe.zip instead.
3. Keep the same website address and installed app. Do not clear website data, remove the app, or change Firebase configuration. Existing accounts, coins, chip wallet, cosmetics, quests and achievements are unchanged.
4. Reopen Card Universe. The Arena link appears on Home, Party, Profile and Quests.

ONLINE ARENA SETUP — REQUIRED TO USE THE NEW ONLINE FEATURES:
The Arena uses a trusted Firebase Cloud Function rather than the older peer-hosted party system. The server creates the deck, verifies every move, saves both players' separate private views, and calculates results. The Firebase backend is supplied separately as v6_1_0_Card_Universe_Backend.zip. GitHub Pages cannot run this backend. The existing private parties and solo games continue working without it.

Firebase Cloud Functions deployment requires the Blaze billing-enabled plan, which may incur usage charges; do not enable billing unless the project owner approves. This update does not enable billing, deploy to Firebase, or change remote rules for you. Read BACKEND_SETUP.txt in the backend package to install. No new real-money or virtual-currency wagering is included.

ARENA FEATURES:
- Quick public one-on-one matches for 9 game variants: Throw-in, Transfer and Combined Durak, Classic UNO, Crazy Eights, Go Fish, Devyatka, 101 and Rummy.
- Ranked duels: 1,000 starting points each UTC calendar month. Bronze, Silver, Gold, Platinum, Diamond. Win +25, loss -15 (minimum 0), draw unchanged. Only the first three completed ranked games against the same account per UTC day affect rating; this reduces repeated opponent boosting. Rankings use points, not Elo.
- Four-player elimination cups: two semifinals, a final, draws replay. No entry fee or currency rewards.
- Friends by unique 12-character code, explicit accept/decline, remove friend, invite to a private 1v1 game. Generated aliases protect account names and emails. No free-text chat in Arena; the original private party chat is unchanged.
- Global/friend ranked boards (top 50), online match history (last 30 visible), lifetime record, monthly seasonal missions, five permanent Arena emblem designs with equip/unequip. The emblems are separate from the classic shop inventory.
- Online tables resume on any device signed into the same verified account. Queue tickets expire in two minutes unless renewed while Arena is open. A turn is limited to three minutes; a player can resolve a timed-out turn. If a finalist is waiting on an expired semifinal, Check bracket can resolve that semifinal. Leaving an active game deliberately counts as a forfeit.
- Admin card modifications in private parties do not grant Arena rank, and Arena has no admin card controls. Moves, private views and score changes are server-controlled. This is not a guarantee against human collusion, multiple accounts or bots.
- Arena is currently in English. Competitive matches are restricted to the 9 supported variants; other games and all Poker modes still use the previous menus. Arena does not modify the shop coin wallet or regular achievement counts.
- Automated tests cover engine moves, server logic with a simulated transactional store and the UI with mock Firebase. Actual deployed Cloud Functions, Firestore rules enforcement, multi-device network tests and physical-device layouts must be checked after setup.


CARD UNIVERSE v6.0.0 — Poker Update

INSTALL:
Extract the Update ZIP and upload all files inside it to the root of your EXISTING GitHub Pages repository, replacing the old files. This update is cumulative for v5.6.0 through v5.6.5. If you have an older version, use the full ZIP. Keep the same site address and installed app. Do not clear site data. Existing Firebase configuration and rules are unchanged; no new rules are required.

NEW:
Two original poker modes in Cards: Texas Hold'em and Five-Card Draw.
Casual practice is free. Learn each variant with Coach Max and then practice independently. Four to six-player tables are optional; choose one to five bots.
Chip Poker has a separate virtual wallet. Exchange existing in-game coins at the chip shop (100 coins = 1,000 chips). Chips are never convertible back into coins or money; no real-money purchases, prizes or cashouts are supported. Chip play is against bots only; friend parties use free practice stacks.
Both variants use fixed-limit betting. In Chip Poker the chip wallet, committed buy-in, active hand, unused chip return and stats save to the existing account snapshot. An interrupted hand can be resumed, or folded to leave it. Signed-in wallet operations use cloud-confirmed transactions. Guest wallets save locally. Six separate practice badges track lessons and practice activity.
Existing coin balances, cosmetics, achievement collections and other games use the same save keys.
The new Poker interface is currently in English. Live multiplayer and phone hardware were not tested; game rules, wallet transactions, party engine and button flows were tested in simulation.


CARD UNIVERSE v5.6.5 — Reward Claim Priority Hotfix

Fixes the “Cloud save is still busy” error in Achievements and Quests. Claims reserve priority over background autosave reads, cancel only the wait for stale background reads, and wait safely for any in-flight write. A claim reads the account and saves pending progress, rewards and receipts in a single Firestore transaction whenever the cloud version matches. Concurrent edits are reconciled and retried; receipts prevent duplicate payouts. Timed-out background reads cannot apply stale data later. Claim progress distinguishes queued from saving. No Firebase configuration, Firestore rule, account, coin, inventory or app identity changes. Existing accounts remain signed in as in 5.6.4.

CARD UNIVERSE v5.6.4 — Remembered Sign-in Hotfix

Firebase now initializes with one consistent persistent-storage preference (local storage, with IndexedDB fallback). It no longer changes the persistence method on every page load. Account UI waits for Firebase to restore the session before showing sign-in, and a temporary connection failure retries automatically when online or after ten seconds. Existing Firebase project, app identity, site address, account data, cloud saves and purchase keys remain unchanged.

Upload to your existing GitHub Pages repository and reopen the SAME app or website; do not delete it, clear website data, or change the site address. If the browser has already removed its saved session, or Firebase has revoked/expired the session, sign in once. No Firestore rules changes are required.

CARD UNIVERSE v5.6.3 — Reward Save Hotfix

Signed-in achievement, collection and daily/weekly quest claims now use one confirmed Firestore transaction. The server stores claim receipts and the coin balance together; the interface displays success only after the transaction succeeds. The same reward cannot be paid twice on concurrent devices. Guest claims still save locally. The existing daily/weekly/endless and special quest progression remains in place.

Persistent receipts mirror claim flags and completed collection quest stages without crediting coins again. A previous owner-matched cloud-confirmed record, or an exact matching recovery snapshot, can repair missing reward flags. A missing or ambiguous historical payout cannot be determined from the app code alone. If the old reward was credited but reportedly disappeared from the cabinet, verify balance before attempting a new claim. No Firestore rules changes are required. Reopen the app after deployment. Do not clear browser storage.

CARD UNIVERSE v5.6.2 — Achievement Collections

629 achievements (624 new plus the five original badges), organized into 31 themed collections. Earn badge rewards through normal gameplay and claim them individually, by collection, or all at once. Complete each collection, claim its one-time coin bonus, and unlock a separate three-stage special quest line. Special quest goals use new activity only, grant their rewards automatically, and remain in Quests until finished. Existing daily/weekly/endless quests are retained.

Historical progress: lifetime match and win totals use the existing saved profile; game-specific milestones and days are seeded from the retained recent match history. Purchased cosmetics count immediately. Action and quest counts that were not retained historically start from available recent data and count all future qualifying moves/claims. Practice and modified admin matches remain excluded from normal match rewards. All progress and claimed rewards are stored in the existing cloud-save economy snapshot. No Firestore rule changes are required.

CARD UNIVERSE v5.6.1 — Profile & Quests

Six bottom tabs: Home, Cards, UNO, Party, Quests, Profile. Settings are now accessed using the gear at the upper-right of Profile. Quests have their own screen and preserve existing daily/weekly/infinite progress. The avatar, collection, stats and achievements remain on Profile. Settings retains account, cloud save, language, motion, help and admin access. Existing saves, inventory, coins, party names and database rules are unchanged.

CARD UNIVERSE v5.6.0 — Game Hub & Party Names

NEW GAME HUB: Five bottom tabs (Home, Cards, UNO, Party, Settings) organize the existing games and account features. The dock is shown in menus and party lobbies, and hidden during active matches to keep the playing area clear. Solitaire uses its top back button. Home includes game artwork, party entry, profile/coins, club quests, shop, avatar, inventory and Max tutorials. Settings groups cloud accounts, language, animations, profile, appearance, game rules and the verified admin link. UNO has one difficulty control and edition tiles instead of a second quest-edition dropdown; every enhanced dropdown hides its native source, follows hidden/disabled states and reuses one picker.
PARTY NAMES: From a lobby or between rounds, guests can edit their own display name and hosts can edit any player's or bot's name. The host validates requests and broadcasts the name without changing identities, account records, seats, cards, votes, scores or coins. Name changes apply only to that party. Names are 1–24 characters and duplicate names are rejected. Older hosts must update to 5.6.0 to accept guest rename requests.

The main tutorial now takes the player directly into a guided match. Max names cards in plain language, explains the next move, and highlights the exact card or button to press. The 28 multiplayer modes use deterministic full winning deals; Solitaire uses its calculated 52-card guide. Follow the highlighted path to win. After the first guided win, future visits open free play against Max (other bots join games that require more than two people). Replay the guide or review the optional rules and examples at any time. Practice does not affect coins, wins, or quests. Existing coach progress is retained; new guided wins are saved in the existing owner-scoped profile.

IN-MATCH ADMIN TOOLS: Host an ordinary online party with the verified administrator account. The tools appear during the match without any special mode, toggle or consent. Viewing hands or opening the real deck picker marks only that round as modified and visibly unranked, excluding it from wins, quests, coins and championship scoring. Next round returns to normal. All human players need v5.5.11+ for the admin tools to work; ordinary play is unaffected. Cards can only be taken on your turn if a draw pile exists.

Party gifts, account sync, cosmetics, prior purchases and gameplay remain in place. Firestore rules are unchanged from v5.5.10. If not already published, publish the included rules. Tutorial content is English; existing app language settings remain available.

HISTORICAL RELEASE NOTES (below refer to earlier versions):

CARD UNIVERSE v5.2 — Firebase connected

Public web configuration installed for card-universe-0. Upload all extracted files to the repository root. Ensure the owner has published the included firestore.rules before testing saves. Account sign-in and cloud saves require internet. Saves are manual, not automatic. Guest mode remains available.

CARD UNIVERSE v5.1

New games have individual main-library tiles with direct bot setup. Reactions use a separate emoji dock and frame-driven animation; reduced-motion settings show a static reaction. Real email/password and optional Google sign-in require owner Firebase setup; see ACCOUNT_SETUP.txt. Saves are manual and guest play is unchanged.

CARD UNIVERSE v5.0

Upload all extracted files to your existing GitHub Pages repository root, replacing prior files. Open online after deployment; reload or close/reopen the installed app to pick up the new offline cache.

All non-UNO games now allow 1–3 bots. Twenty-One and Blackjack use a points-only multiplayer house variant; each bot plays its own hand. War supports 2–4 players. A persistent scoreboard records completed rounds, wins and draws per game, player count and Durak variant. Replay retains scores; Reset score clears the current scoreboard. No real-money betting. UNO gameplay is unchanged.

New: explicit opponent buttons and a player-count preview. Rematches preserve the original match configuration. New offline cache and versioned scripts. UNO Teams requires three bots.

Version 2.5: bots use James, Michael and Alex in English, and Иван, Дмитрий and Сергей in Russian. Player slots and saved scores remain unchanged when switching languages.

Version 2.6: UNO Teams empty hands skip turns; transfers round down, and drawing reactivates an empty-handed teammate. Both empty hands win. Open-hand team variant otherwise unchanged.

Version 2.7: Transfer Durak permits transfers with two active players, including the endgame, provided the recipient can defend the entire attack and no card has been beaten. Throw-in rules are unchanged.

Version 2.8: Combined Durak preset uses the existing transfer plus all-player throw-in rules. Extra throw-ins on pickup is enabled by default for all variants: the attack cap becomes six after a defender gives up, regardless of starting hand size. Disable the checkbox to restore the conventional cap. Only matching table ranks can be added.

Version 2.9: smoother card flights, stable randomized discard piles, visible stock stacks, motion for standard card games, and reduced-motion support. Visual only; game rules unchanged.

Version 3.0: frame-driven card flights, visible Skip, Reverse, draw and other action effects. Motion defaults to full and can be reduced with the Motion setting.

Version 3.1: redesigned responsive library, table, cards, scoreboards and dialogs. Upload all files, including design.css. Existing rules and game engine unchanged.

Version 3.2: No Mercy-inspired black-framed playing cards for UNO and all traditional games, custom white action icons and rank/suit faces. Game rules unchanged. Upload every extracted file.

Version 3.3: Durak-only gameplay redesign. Dedicated stock/trump/discard rail, attack progress, readable attack-defense pairs, compact player seats, larger mobile hand. All existing rules, score storage and game modes preserved. Upload all extracted files.

Version 3.4: Durak opening deal is animated card by card, with input locked until complete. Default hand sort is ascending rank with all trumps at the end, also in ascending rank. Sort toggles back to deal order. Reduced Motion skips the opening animation.


Version 3.7: based on v3.4 (not v3.5). Durak attack cap equals the defender’s starting hand size, with no six-card ceiling. Transfer uses the new defender’s hand size. Unlimited throw-ins on pickup (default) removes the numerical limit when the defender takes; only matching table ranks can be added. Uncheck to keep the starting-hand-size limit on pickup. All players still start with and refill to six cards. Updated English/Russian rules, attack counter and offline cache.

Version 3.8: UNO vector card faces and backs, stronger action effects, clearer desktop match spacing and explicit hidden-state handling. Durak and other game mechanics retained.

Version 4.0 — Durak with friends. Select Durak → Play with a friend. Choose Same device (offline pass-and-play, hidden handover screen) or Two devices (WebRTC direct connection). One player hosts, copies invitation code to friend; friend joins, pastes invitation, generates reply and sends it back; host pastes reply and connects. No account, no signaling server. Keep both pages open. Requires working WebRTC; same Wi-Fi recommended, different networks may fail without TURN. Invitation/reply codes may contain network addresses; share only privately. Host controls game state; intended for trusted friends, not competitive anti-cheat. No reconnection to an existing match after a closed page. All three Durak variants, unlimited pickup option, sorted hands and session rematch scores. Offline mode requires first successful site load and service-worker cache. Upload all extracted files, including friend.html, friend.css, friend.js and friend-engine.js.

Version 4.1 — short room codes. Host creates an 8-digit room code and the guest enters it once. No reply code. Uses PeerJS 1.5.5 loaded from cdnjs only when connecting, and the free PeerJS Cloud signaling service. No account or paid hosting. Both players must update to 4.1 and stay online to connect. Share codes only with trusted friends; a code is not an authenticated identity. Direct WebRTC may fail across certain networks; no TURN relay is configured. Local pass-and-play still works offline. The previous 4.0 invitation procedure is superseded.

Version 4.2 — Hand layouts
Choose Row, Rows or Fan above your hand during a game. Row scrolls sideways. Rows wrap and scroll vertically if needed. Fan curves the hand and gently overlaps cards, with sideways scrolling for large hands. The choice is saved on this device and shared between UNO, traditional games and both friend modes. The layout controls are bilingual. Opponent hands and game rules are unchanged. War still shows its face-down stack rather than individual hidden cards. Upload all 17 files, including hand-layout.js and hand-layout.css, to the root of your existing GitHub Pages repository.

Version 4.4 — Party multiplayer
Open Play with friends / Party from the main menu or UNO. Choose same-device (2–6) or create/join an online room. Online rooms use an eight-digit code, PeerJS Cloud and direct WebRTC. Host must remain online; some networks block direct connections; no TURN relay included. Host chooses the game or opens voting. Most votes wins, with host's vote preferred in ties and current game/alphabetical fallback. After a round, the host chooses a rematch or reopens selection. Party scores count one point per winner and stay in the lobby. If a player leaves mid-match, the round is cancelled and others return to lobby. Same-device mode hides cards behind a handover screen. 21 multiplayer modes: all support 2–6 except UNO Teams (4 or 6, paired teams). UNO calls are automatic in party matches; previous digital variant adaptations remain. Twenty-One and Blackjack use points only, not wagers. A 3000-move limit (War also 1000 battles) ends stalled rounds as draws. Solo game code and old two-player friend page are retained. Upload every extracted file to the repository root. Offline local parties require an installed/cached app; online parties need internet. Live remote connectivity has not been verified on physical devices.

4.4 — Room chat
Create or join an online Party to use the Chat button in the lobby, during games and between rounds. Messages use the existing PeerJS connection, are shared with everyone in the room, and are held in memory (last 100). No extra chat server or account. Same-device rooms do not need chat. Both host and guests need 4.4. Chat is not private from other room members. Text is rendered as plain text.

4.5 — Voting indicators
Voted games and their voters are highlighted in gold. A named arrow shows who voted for each game. After three changes within two seconds, only that player's arrows are hidden until they stop changing their vote for three seconds. Their latest choice still counts, and the highlight and name remain. Both host and guests need 4.5 to join the same party.

4.6 — Party lobby refresh
The waiting room and game selection are separate synchronized screens. The host selects the voting method and opens the picker. In voting mode the final valid ballot starts the plurality winner automatically; ties follow the existing host-vote / selected-game / alphabetical rule. The room is locked to new joins during selection and a departure returns everyone to the lobby with ballots cleared. A host may return to the lobby to invite more people. Same-device voting advances to the next unvoted player. Existing chat, anti-spam arrow suppression and rematch flow remain. All players need 4.6 for online parties.

4.7 — Party anti-spam
Host enforces a minimum 700 ms between accepted chat messages, at most five per rolling 10 seconds, and suppresses matching normalized messages for five seconds. Three blocked chat attempts within 10 seconds temporarily mute chat for 10 seconds. The chat countdown and disabled send/quick buttons explain the cooldown. Messages rejected by the host are not broadcast; typed drafts are retained on rejection. Vote changes are paused for three seconds after three switches within two seconds; the last accepted ballot still counts, and only that voter's arrow is hidden. Identical votes and identical host selections do not trigger broadcasts. Host ignores additional packets for two seconds after 40 requests in a rolling two-second window per connection. No permanent bans or account tracking; intended for trusted friends, not a comprehensive anti-abuse or DDoS system. Same-device voting and automatic start are preserved. Everyone must update to 4.7 to join the same online room.

5.0 — Major party update
Create a local party with 1–6 human players, or create/join an online room. In the waiting lobby choose the number of computer players (0–5, limited by available seats). Remove any individual bot using its Remove bot button. Bots play automatically and do not vote; voting starts the winning game after all human players vote. The host may set a 15/30/60-second timer, require human readiness, kick or mute online guests, and invite by QR code. Timeout plays a legal computer-selected action. Guest reconnection reserves the seat while the host remains connected; the host can replace a disconnected active player with a bot. Spectators have a public view and cannot play or see private hands. Automatic host migration is not implemented: keep the host connected. Online features use PeerJS Cloud and direct WebRTC, with no TURN relay; real cross-device connectivity and iPhone behavior are unverified.

Seven new party games: 101, Cheat, President, Hearts, Spades, Rummy and 1000. Choose Party → Same device, one human and the desired bots to play alone. 1000 requires 3 players; Hearts and Spades require 4; President requires at least 3; UNO Teams requires 4 or 6. Digital house variants, generally single rounds rather than full traditional multi-round scoring. Solitaire (Klondike) is single-player and accessible from the main menu. Total: 28 party modes plus Solitaire, alongside existing solo engines.

Championship: choose 3, 5 or 7 rounds in the lobby; choose games by vote, host or random. Round winners receive 3 championship points each. Local profiles count party games and wins, with levels, achievements, avatar selection, unlockable party card backs and table themes. Profile data remains on the device.

Language selector: existing English and Russian plus preview translations for Spanish, Ukrainian, Czech, German, French, Portuguese, Polish and Italian. Preview languages translate common controls only; untranslated text and game rules fall back to English. The eight new languages are not complete localizations.

Upload every file inside this folder to the root of the existing GitHub repository. Reopen online to update the service-worker cache. All players need v5.0. Local games can work offline after successful caching; internet is required for connecting online parties.

Validation: JavaScript syntax checks; Chromium mobile startup for six pages, English/Russian/Spanish language selector changes, local bot addition/removal, automatic voting and tournament scoring. Automated engine matches finished at each supported player count for all 28 party modes. Real-device WebRTC, host migration, full localization, and exhaustive rules fidelity are not verified.

5.3 — Main home screen, separate bot library and party entry, styled dropdowns, autosave every 10 seconds while visible. Cloud save uses existing Firestore owner rules, with transaction-based conflict detection. Saves local profile, existing saved scores, language, layout and motion preferences, not active games or chat. To move devices, sign in and use Restore if a conflict appears. No Firestore rule changes needed.

/* Node loader for PartyEngine game modules (7.2+). Browsers load each module with its own <script> tag
   after party-engine.js (party-games/load.js writes them from games-meta.js); Node (tests, and the server if a
   module is ever offered online) requires them here. One file per line; bots.js first (shared bot framework). */
"use strict";
for (const f of [
  "bots.js",
  "classic-bots.js",
  "gin.js",
  "cribbage.js",
  "speed.js",
  "bridge.js",
  "euchre.js",
  "pinochle.js",
  "canasta.js",
  "ratscrew.js",
]) require("./" + f);

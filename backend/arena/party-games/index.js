/* Node loader for PartyEngine game modules (7.2+). Browsers load each module with its own <script> tag
   after party-engine.js; Node (tests, and the server if a module is ever offered online) requires them here. */
"use strict";
for (const f of []) require("./" + f);

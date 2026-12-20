// Coach Max review: seeds reviews for many games (made in Node with the real analyser), opens
// review.html?id=… in ru / cs / de (and en) and lists visible text that stayed in English.
// BASE=http://127.0.0.1:8091 node dev/coach-review-i18n.js [langs]
"use strict";
const path = require("path");
const fs = require("fs");
const W = path.join(__dirname, "..") + "/";
const store = new Map();
global.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
global.CustomEvent = class { constructor(t) { this.type = t; } };
global.dispatchEvent = () => true;
global.CUPokerEngine = require(W + "poker-engine.js");
global.PartyEngine = require(W + "party-engine.js");
require(W + "coach-mastery.js");
const A = require(W + "coach-analyzer.js");
const E = global.PartyEngine;
const { chromium, newPage, sleep, BASE } = require("./lib");
const SHOTS = process.env.SHOTS || path.join(__dirname, "out", "coach-review");
fs.mkdirSync(SHOTS, { recursive: true });

function review(id, n, seed) {
  const s = E.trainingCreate(id, n, seed);
  A.begin(id, { id: "i18n-" + id.replace(/[^a-z0-9]/g, "") + "-" + seed, names: ["Player 1", "James", "Michael", "Alex"], source: "party" });
  let k = 0;
  while (s.phase !== "end" && k < 3000) {
    const p = s.actor;
    // Seat 0 plays a little randomly so reviews contain mistakes to explain.
    const L = E.legal(s, p);
    const a = p === 0 && L.length > 1 && (k * 7919 + seed) % 3 === 0 ? L[(k * 31 + seed) % L.length] : E.trainingBot(s, p);
    if (p === 0) A.note(s, 0, a);
    E.trainingApply(s, p, a);
    k++;
  }
  const log = A.end({ won: s.winners.includes(0) });
  return A.reviewable(log) ? A.analyzeSync(log, { budget: 150000 }) : null;
}
const games = [["durak-throw", 2], ["classic", 3], ["eights", 3], ["fish", 3], ["hearts", 4], ["spades", 4], ["blackjack", 2], ["cheat", 3], ["rummy", 2], ["poker-holdem", 3], ["101", 3], ["president", 4]];
const reviews = games.map(([g, n], i) => review(g, n, 40 + i)).filter(Boolean);
console.log("seeded", reviews.length, "reviews:", reviews.map((r) => r.g + "(" + r.moves.length + ")").join(" "));

(async () => {
  const langs = (process.argv[2] || "en,ru,cs,de").split(",");
  const browser = await chromium.launch();
  let total = 0;
  const english = new Set();
  for (const lang of langs) {
    const p = await newPage(browser, "i18n-" + lang, { viewport: { width: 1366, height: 900 } });
    await p.addInitScript(([lang, data]) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem("card-universe-app-language", lang);
        localStorage.setItem("cu-coach-reviews-v1", data);
        sessionStorage.setItem("seeded", "1");
      }
    }, [lang, JSON.stringify({ v: 1, list: reviews })]);
    const missing = new Map();
    for (const r of reviews) {
      await p.goto(BASE + "/review.html?id=" + encodeURIComponent(r.id));
      await p.waitForSelector(".crv-ring", { timeout: 10000 });
      await sleep(500);
      // Step through every move so all explanations are rendered once.
      const texts = await p.evaluate(async () => {
        const out = new Set();
        const grab = () => {
          const w = document.createTreeWalker(document.querySelector("#crvRoot"), NodeFilter.SHOW_TEXT);
          let n;
          while ((n = w.nextNode())) {
            const t = n.textContent.trim();
            if (t && /[A-Za-z]{3,}/.test(t) && !n.parentElement.closest("[data-user-text]")) out.add(t);
          }
        };
        grab();
        const next = [...document.querySelectorAll(".crv-step")].at(-1);
        for (let i = 0; i < 200 && next && !next.disabled; i++) {
          next.click();
          await new Promise((r) => setTimeout(r, 30));
          grab();
        }
        return [...out];
      });
      const OK = /\b(XP|UNO|Max|MAX|COACH|Card Universe|James|Michael|Alex|Player|Texas Hold’em|Hold’em|Flip|Mercy|Wild|Go|Mini|Junior|Party|Teams|Attack|Flex|Chaos|Ultimate|Blackjack|Hearts)\b/g;
      if (lang === "en") texts.forEach((t) => english.add(t));
      const latin = /^(cs|de|es|fr|it|pl|pt)$/.test(lang);
      const EN = /\b(the|with|your|you|and|for|move|moves|cards?|times|better|chose|replayed|chance)\b/i;
      for (const t of texts) {
        const rest = t.replace(OK, "");
        if (latin ? english.has(t) && /[A-Za-z]{3,}/.test(rest) && !/^\d|^[^A-Za-z]*$/.test(rest) || EN.test(rest) : /[A-Za-z]{3,}/.test(rest)) missing.set(t, r.g);
      }
      if (r === reviews[0] || r.g === "classic") await p.screenshot({ path: path.join(SHOTS, `i18n-${lang}-${r.g}.png`) });
    }
    if (lang !== "en") {
      console.log(`${lang}: ${missing.size} English text(s)` + (missing.size ? ":" : ""));
      for (const [t, g] of missing) console.log("   [" + g + "] " + t);
      total += missing.size;
    }
    if (p.errors.length) console.log(lang, "page errors:", p.errors.join(" | "));
    total += p.errors.length;
    await p.context().close();
  }
  await browser.close();
  process.exit(total ? 1 : 0);
})();

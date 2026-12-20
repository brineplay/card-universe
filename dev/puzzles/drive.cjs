// Drives the daily puzzle table in a Playwright page like a player (shared by walkthrough.cjs and the
// backend e2e test). Moves are the bank's move codes; the page answers for the opponents by itself.
"use strict";
const S = require("../../puzzle-solver.js");
const BANK = require("../../puzzle-bank.js");
const dayOf = (date) => BANK.days[Math.round((Date.parse(date) - Date.parse(BANK.start)) / 86400000)];
// The player's moves of the recorded line (the opponents answer by themselves in the page).
function playerMoves(p) {
  let s = S.build(p);
  const out = [];
  for (const mc of p.line) {
    const a = S.findMove(s, mc);
    if (S.mine(p, s)) out.push(mc);
    s = S.play(s, a);
  }
  return out;
}
async function myTurn(page) {
  await page.waitForFunction(() => !document.getElementById("pzHint").disabled || !document.getElementById("pzResult").hidden, null, { timeout: 20000 });
  return page.evaluate(() => document.getElementById("pzResult").hidden);
}
// Plays one move code by tapping the table like a player.
async function tap(page, mc) {
  const [kind, rest] = mc.split(":");
  if (!rest) return page.click(`.pz-actions [data-move="${mc}"]`);
  const code = rest.split(/[@=]/)[0];
  await page.click(`button.pz-c.legal[data-card="${code}"]`);
  if (kind === "p" && rest.includes("=")) return page.click(`#pzSuits [data-move="${mc}"]`);
  if (kind === "b") {
    const pair = rest.split("@")[1];
    const target = await page.$(`button[data-pair="${pair}"]`);
    if (target) await target.click();
  }
}
// Plays the suggestion that the third hint shows ("Show the move").
async function tapSuggestion(page) {
  for (let i = 0; i < 3; i++) {
    if (await page.$(".suggest, .suggest-pair")) break;
    await page.click("#pzHint");
  }
  const el = await page.$("button.pz-c.suggest, .pz-actions .suggest");
  if (!el) throw Error("no suggestion shown");
  await el.click();
  const suit = await page.$("#pzSuits[open] .suggest");
  if (suit) await suit.click();
  const pair = await page.$("button.suggest-pair");
  if (pair) await pair.click();
}
async function solveByLine(page, p) {
  for (const mc of playerMoves(p)) {
    if (!(await myTurn(page))) break;
    await tap(page, mc);
  }
  await page.waitForSelector("#pzResult:not([hidden])", { timeout: 20000 });
}

module.exports = { S, BANK, dayOf, playerMoves, myTurn, tap, tapSuggestion, solveByLine };

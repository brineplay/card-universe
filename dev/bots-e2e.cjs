// Smarter bots for the existing games, in the browser (Playwright). Serve the repo first
// (BASE, default http://127.0.0.1:8080). Usage: node dev/bots-e2e.cjs [party|uno|library ...]
// SHOTS=<dir> keeps screenshots (default dev/out).
//  party   - party.html solo: Hearts on a phone, Durak on desktop: level select, persona labels, full match
//  uno     - uno.html: difficulty (with Adaptive), persona labels on bot seats, full match on phone and desktop
//  library - library.html: Durak, Crazy Eights, Go Fish, Blackjack, Devyatka with the level select and
//            persona labels; War hides the level select (its bots have no decisions)
"use strict";
const fs = require("fs"),
  path = require("path");
const { chromium, newPage, sleep, BASE, OUT } = require("./lib");
const SHOTS = process.env.SHOTS || OUT;
fs.mkdirSync(SHOTS, { recursive: true });
const want = process.argv.slice(2);
const run = (k) => !want.length || want.includes(k);
let failures = 0;
const ok = (name, cond, extra = "") => {
  if (!cond) failures++;
  console.log(cond ? "PASS" : "FAIL", name, extra);
};
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 };
const desk = { viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 };
const noCoach = () => {
  try {
    const c = JSON.parse(localStorage.getItem("cu-profile") || "{}");
    c.coach = { seen: ["hearts", "durak-throw", "durak", "classic", "mercy", "eights", "fish", "blackjack", "nine", "war", "cheat", "president"], completed: [], practiced: [], guidedWins: [] };
    localStorage.setItem("cu-profile", JSON.stringify(c));
  } catch (e) {}
};
async function setSelect(p, id, value) {
  await p.evaluate(
    ([id, value]) => {
      const s = document.getElementById(id);
      s.value = value;
      s.dispatchEvent(new Event("change", { bubbles: true }));
    },
    [id, value],
  );
}
const options = (p, id) => p.$$eval("#" + id + " option", (a) => a.map((o) => o.value));
// Click a random enabled control from the first selector group that has one, until done() or the limit.
async function drive(p, sets, done, limit, onStep) {
  for (let k = 0; k < limit; k++) {
    if (await p.evaluate(done)) return k;
    const clicked = await p.evaluate((sets) => {
      document.querySelector("dialog.cu-coach-offer[open] .cu-coach-secondary")?.click();
      const vis = (e) => e.offsetParent !== null || e.closest("dialog[open]");
      for (const s of sets) {
        const c = [...document.querySelectorAll(s)].filter((e) => !e.disabled && vis(e) && !e.classList.contains("cu-review-btn"));
        if (c.length) {
          c[Math.floor(Math.random() * c.length)].click();
          return s;
        }
      }
      return null;
    }, sets);
    if (onStep) await onStep(k);
    await sleep(clicked ? 200 : 300);
  }
  return -1;
}
// Bots really move: the page state changes while the human only watches.
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);

async function partySolo(browser, label, opts, game, level, bots) {
  const p = await newPage(browser, "party-" + game + "-" + label, opts);
  await p.addInitScript(noCoach);
  await p.goto(BASE + "/party.html?game=" + game + "&solo=1");
  await p.waitForSelector("#directStart", { state: "visible" });
  ok(`${label} ${game}: level select offered`, (await options(p, "directLevel")).join() === "casual,normal,expert,adaptive");
  if (bots) await setSelect(p, "directBots", String(bots));
  await setSelect(p, "directLevel", level);
  await p.screenshot({ path: path.join(SHOTS, `bots-party-${game}-${label}-setup.png`) });
  await p.click("#directStart");
  await sleep(400);
  await p.evaluate(() => document.querySelector("dialog.cu-coach-offer[open] .cu-coach-secondary")?.click());
  await sleep(600);
  const personas = await p.$$eval("#seats .cu-gm-persona", (a) => a.map((e) => e.textContent.trim()));
  const want = bots || (game === "hearts" ? 3 : 2);
  ok(`${label} ${game}: every bot seat shows a personality`, personas.length === want, JSON.stringify(personas));
  ok(`${label} ${game}: persona line names the level`, personas.every((t) => /Casual|Normal|Expert/.test(t)));
  ok(`${label} ${game}: no sideways scroll`, (await overflow(p)) <= 1);
  await p.screenshot({ path: path.join(SHOTS, `bots-party-${game}-${label}-table.png`), fullPage: true });
  const n = await drive(p, ["dialog[open] button:not([id^=close])", "#choices button", "#friendHand button.legal, #actions button"], () => !document.querySelector("#result")?.hidden, 1500);
  ok(`${label} ${game}: match played to the end`, n >= 0, `(${n} clicks)`);
  await p.screenshot({ path: path.join(SHOTS, `bots-party-${game}-${label}-end.png`), fullPage: true });
  ok(`${label} ${game}: no page errors`, !p.errors.length, p.errors.slice(0, 3).join(" ; "));
  await p.context().close();
}

async function uno(browser, label, opts, edition, level) {
  const p = await newPage(browser, "uno-" + label, opts);
  await p.addInitScript(noCoach);
  await p.goto(BASE + "/uno.html");
  await p.waitForSelector("#editions [data-mode]");
  await p.click(`#editions [data-mode="${edition}"]`);
  ok(`${label} uno: difficulty includes Adaptive`, (await options(p, "difficulty")).join() === "Casual,Normal,Expert,Adaptive");
  const segs = await p.$$("#opponents button");
  await segs[segs.length - 1].click();
  await setSelect(p, "difficulty", level);
  await p.screenshot({ path: path.join(SHOTS, `bots-uno-${edition}-${label}-setup.png`) });
  await p.click("#start");
  await sleep(700);
  await p.evaluate(() => document.querySelector("dialog.cu-coach-offer[open] .cu-coach-secondary")?.click());
  const personas = await p.$$eval("#bots .bot-persona", (a) => a.map((e) => e.textContent.trim()));
  const seats = await p.$$eval("#bots > *", (a) => a.length);
  ok(`${label} uno: every bot shows a personality`, personas.length === seats && seats > 0, JSON.stringify(personas));
  ok(`${label} uno: persona line names the level`, personas.every((t) => (level === "Adaptive" ? /Casual|Normal|Expert/ : new RegExp(level)).test(t)));
  ok(`${label} uno: no sideways scroll`, (await overflow(p)) <= 1);
  await p.screenshot({ path: path.join(SHOTS, `bots-uno-${edition}-${label}-table.png`), fullPage: true });
  let end = false;
  const t = Date.now();
  for (let k = 0; k < 2500 && !end; k++) {
    const r = await p.evaluate(() => {
      document.querySelector("dialog.cu-coach-offer[open] .cu-coach-secondary")?.click();
      if (document.querySelector("#modal[open] #again")) return "end";
      const ch = document.querySelector("dialog#choice[open]");
      if (ch) {
        const c = [...ch.querySelectorAll("button")].filter((b) => !b.disabled);
        if (c.length) {
          c[Math.floor(Math.random() * c.length)].click();
          return "choice";
        }
      }
      const c = [...document.querySelectorAll("#hand button.card:not([disabled]), #draw:not([disabled]), #pass:not([disabled]), #uno:not([disabled])")];
      if (c.length) c[Math.floor(Math.random() * c.length)].click();
      return "play";
    });
    end = r === "end";
    if (!end) await sleep(150);
  }
  ok(`${label} uno: match played to the end`, end, `(${((Date.now() - t) / 1000).toFixed(0)}s)`);
  await p.screenshot({ path: path.join(SHOTS, `bots-uno-${edition}-${label}-end.png`), fullPage: true });
  ok(`${label} uno: no page errors`, !p.errors.length, p.errors.slice(0, 3).join(" ; "));
  await p.context().close();
}

async function library(browser, label, opts, game, level, bots) {
  const p = await newPage(browser, "library-" + game + "-" + label, opts);
  await p.addInitScript(noCoach);
  await p.goto(BASE + "/library.html");
  await p.waitForSelector(`[data-game="${game}"]`);
  await p.click(`[data-game="${game}"]`);
  await sleep(300);
  const box = await p.isVisible("#botLevelBox");
  if (game === "war") {
    ok(`${label} library war: level select hidden (no decisions)`, !box);
    await p.context().close();
    return;
  }
  ok(`${label} library ${game}: level select offered`, box && (await options(p, "botLevel")).join() === "casual,normal,expert,adaptive");
  await setSelect(p, "botLevel", level);
  if (bots) await p.click(`#botOptions [data-bots="${bots}"]`);
  await p.screenshot({ path: path.join(SHOTS, `bots-library-${game}-${label}-setup.png`) });
  await p.click("#start");
  await sleep(1200);
  await p.evaluate(() => document.querySelector("dialog.cu-coach-offer[open] .cu-coach-secondary")?.click());
  await sleep(300);
  const personas = await p.$$eval("#game .bot-persona", (a) => a.map((e) => e.textContent.trim()));
  ok(`${label} library ${game}: every bot shows a personality`, personas.length === (bots || 2), JSON.stringify(personas));
  ok(`${label} library ${game}: persona line names the level`, personas.every((t) => /Casual|Normal|Expert/.test(t)));
  ok(`${label} library ${game}: no sideways scroll`, (await overflow(p)) <= 1);
  let shot = false;
  const n = await drive(
    p,
    ["#modalBody button:not(#again):not(#backMenu)", "#hand button:not([disabled])", "#actions button"],
    () => !document.getElementById("modal").hidden && !!document.getElementById("again"),
    1500,
    async (k) => {
      if (k === 6 && !shot) {
        shot = true;
        await p.screenshot({ path: path.join(SHOTS, `bots-library-${game}-${label}-table.png`), fullPage: true });
      }
    },
  );
  ok(`${label} library ${game}: match played to the end`, n >= 0, `(${n} clicks)`);
  await p.screenshot({ path: path.join(SHOTS, `bots-library-${game}-${label}-end.png`), fullPage: true });
  ok(`${label} library ${game}: no page errors`, !p.errors.length, p.errors.slice(0, 3).join(" ; "));
  await p.context().close();
}

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    if (run("party")) {
      await partySolo(browser, "phone", phone, "hearts", "expert");
      await partySolo(browser, "desktop", desk, "durak-throw", "adaptive", 2);
      await partySolo(browser, "phone", phone, "president", "casual", 3);
    }
    if (run("uno")) {
      await uno(browser, "phone", phone, "classic", "Expert");
      await uno(browser, "desktop", desk, "mercy", "Adaptive");
    }
    if (run("library")) {
      await library(browser, "phone", phone, "durak", "expert", 2);
      await library(browser, "desktop", desk, "eights", "normal", 3);
      await library(browser, "phone", phone, "fish", "adaptive", 1);
      await library(browser, "phone", phone, "blackjack", "expert", 2);
      await library(browser, "desktop", desk, "nine", "casual", 3);
      await library(browser, "phone", phone, "war", "normal");
    }
  } finally {
    await browser.close();
  }
  console.log(failures ? failures + " check(s) failed" : "all checks passed");
  process.exit(failures ? 1 : 0);
})();

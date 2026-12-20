// Canasta in the browser (Playwright). Serve the repo (BASE, default http://127.0.0.1:8080) and run
// dev/peer-server.cjs (port 9000) first. Usage: node dev/games-canasta-e2e.cjs [solo|coach|party|lang ...]
// SHOTS=<dir> keeps screenshots (default dev/out).
//  solo  - from library.html: a full match to 5,000 against a bot on 390x844, then the review; a 4-player
//          hand on 1366x900
//  coach - Coach Max: the Canasta lesson exercises
//  party - two players in an online party room play a hand of Canasta (and the guest starts the next one)
//  lang  - the table and rules in ru, cs and de on a phone: no overflow, labels fit
"use strict";
const fs = require("fs"),
  path = require("path");
const { chromium, newPage, sleep, waitFor, BASE, OUT } = require("./lib");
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
const seenCoach = () => {
  try {
    const c = JSON.parse(localStorage.getItem("cu-profile") || "{}");
    c.coach = { seen: ["gin", "canasta", "ratscrew"], completed: [], practiced: [], guidedWins: [] };
    localStorage.setItem("cu-profile", JSON.stringify(c));
  } catch (e) {}
};
async function setSelect(p, id, value) {
  await p.evaluate(
    ([id, value]) => {
      const s = document.getElementById(id);
      if (!s) return;
      s.value = value;
      s.dispatchEvent(new Event("change", { bubbles: true }));
    },
    [id, value],
  );
}
// One Canasta decision for the page's player, if it has one: next hand, go out, take the pile or draw, the first
// meld, then melds of three or more natural cards of a rank, then a discard. Returns what it did or null.
async function cnStep(p) {
  const st = await p.evaluate(() => ({
    end: !document.getElementById("result").hidden,
    acts: [...document.querySelectorAll("#actions button")].filter((b) => !b.disabled).map((b) => b.dataset.cnAction || ""),
    play: !!document.querySelector("#actions .gin-hint") || [...document.querySelectorAll("#actions button")].some((b) => !b.dataset.cnAction),
  }));
  if (st.end) return "end";
  const tap = async (k) => {
    const b = await p.$(`#actions button[data-cn-action="${k}"]:not([disabled])`);
    if (!b) return null;
    await b.click({ timeout: 3000 }).catch(() => {});
    await sleep(250);
    return k;
  };
  for (const k of ["next", "goout", "pickup", "draw", "stop", "initial"])
    if (st.acts.includes(k)) {
      const did = await tap(k);
      // a refused move shows Max's reason; then draw instead
      if (k === "pickup" && (await p.$(".cn-why")) && st.acts.includes("draw")) return tap("draw");
      return did;
    }
  if (!st.play) return null;
  const clear = () => p.evaluate(() => [...document.querySelectorAll("#actions button")].find((b) => !b.dataset.cnAction)?.click());
  const pick = (id) => p.click(`.cn-hand [data-cn-id="${id}"]`, { position: { x: 7, y: 30 }, timeout: 3000 }).catch(() => {});
  const rankOf = (id) => (id.startsWith("JK") ? "JK" : id.slice(0, -2));
  const hand = () => p.$$eval(".cn-hand [data-cn-id]", (a) => a.map((e) => e.dataset.cnId));
  await clear();
  let ids = await hand();
  const by = {};
  for (const id of ids) (by[rankOf(id)] = by[rankOf(id)] || []).push(id);
  let laid = false;
  for (const [r, g] of Object.entries(by)) {
    if (r === "2" || r === "JK" || r === "3" || g.length < 3 || g.length >= ids.length) continue;
    for (const id of g) await pick(id);
    const before = (await hand()).length;
    if (!(await tap("meld"))) await clear();
    else {
      await sleep(300);
      if ((await hand()).length < before) laid = true;
    }
  }
  ids = await hand();
  if (!ids.length) return "meld";
  const cnt = {};
  for (const id of ids) cnt[rankOf(id)] = (cnt[rankOf(id)] || 0) + 1;
  const d = ids.find((id) => cnt[rankOf(id)] === 1 && !["2", "JK"].includes(rankOf(id))) || ids.find((id) => !["2", "JK"].includes(rankOf(id))) || ids[0];
  await clear();
  await pick(d);
  await sleep(120);
  if (await tap("discard")) return laid ? "meld" : "discard";
  // the last card cannot go yet (not enough canastas): try the others
  for (const id of ids) {
    await clear();
    await pick(id);
    if (await tap("discard")) return "discard";
  }
  await clear();
  return null;
}

async function solo(browser, label, opts, players, full) {
  const p = await newPage(browser, "cn-solo-" + label, opts);
  await p.addInitScript(seenCoach);
  await p.goto(BASE + "/library.html");
  await sleep(800);
  ok(label + ": library has the Canasta tile", !!(await p.$('[data-cu-game="canasta"]')));
  await p.click('[data-cu-game="canasta"]');
  await p.waitForSelector("#directStart");
  await sleep(400);
  ok(label + ": bot level select in solo setup", (await p.$$eval("#directLevel option", (a) => a.map((o) => o.value))).join() === "casual,normal,expert,adaptive");
  await setSelect(p, "directLevel", "casual");
  await setSelect(p, "directBots", String(players - 1));
  await p.screenshot({ path: path.join(SHOTS, `canasta-${label}-setup.png`) });
  await p.click("#directStart");
  await p.waitForSelector(".cn-hand");
  const seatsShown = await p.$$eval("#seats .seat", (a) => a.length);
  ok(label + ": " + players + " seats at the table", seatsShown === players, String(seatsShown));
  const t0 = Date.now();
  let moves = 0,
    hands = 0,
    melds = 0,
    sheet = false;
  while (Date.now() - t0 < (full ? 900000 : 300000)) {
    const did = await cnStep(p);
    if (did === "end") break;
    if (did) moves++;
    if (did === "meld" || did === "initial") melds++;
    if (did === "next") hands++;
    if (moves === 8) await p.screenshot({ path: path.join(SHOTS, `canasta-${label}-table.png`), fullPage: true });
    if (!sheet && (await p.$(".cn-sheet"))) {
      sheet = true;
      await p.screenshot({ path: path.join(SHOTS, `canasta-${label}-hand-score.png`), fullPage: true });
      if (!full) break;
    }
    await sleep(did ? 120 : 250);
  }
  const sw = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  ok(label + ": no sideways scrolling", sw <= 1, String(sw));
  if (!full) {
    const t = await p.$eval(".cn-sheet", (e) => e.innerText).catch(() => "");
    ok(label + ": a hand is played to its score sheet", /Hand \d+/.test(t) && /Match total/.test(t), `(${moves} moves, ${melds} melds)`);
  } else {
    const res = await p.evaluate(() => ({ title: document.getElementById("resultTitle").textContent, sheet: [...document.querySelectorAll(".cn-sheet")].map((e) => e.innerText).join(" ") }));
    ok(label + ": the player's own melds from selected cards land on the table", melds > 0, "(" + melds + ")");
    ok(label + ": full match to 5,000 finished with a score table", !!res.title && /Total|5,000|Hand/.test(res.sheet), `(${hands + 1} hands, ${moves} moves, ${melds} melds) ${res.title}`);
    await p.screenshot({ path: path.join(SHOTS, `canasta-${label}-final.png`), fullPage: true });
    const review = await p.$("#resultActions .cu-review-btn, #resultActions button:has-text('Review')");
    ok(label + ": review offered", !!review);
    if (review) {
      await review.click();
      const text = await waitFor(async () => {
        const t = await p.evaluate(() => document.body.innerText);
        return /accuracy|Accuracy|Best|best move|Mistake|Good/i.test(t) && /%/.test(t) ? t : null;
      }, 120000).catch(() => "");
      ok(label + ": review opened with grades", !!text);
      await sleep(600);
      await p.screenshot({ path: path.join(SHOTS, `canasta-${label}-review.png`) });
    }
  }
  ok(label + ": no page errors", !p.errors.length, p.errors.slice(0, 3).join(" ; "));
  await p.context().close();
}

async function coach(browser) {
  const p = await newPage(browser, "cn-coach", phone);
  await p.addInitScript(seenCoach);
  await p.goto(BASE + "/tutorial.html?game=canasta");
  await sleep(1200);
  await p.click("#exitPractice").catch(() => {});
  await sleep(600);
  let answered = 0,
    complete = false;
  for (let i = 0; i < 50; i++) {
    const title = await p.$eval("#stepTitle", (e) => e.textContent).catch(() => "");
    if (/Lesson complete/.test(title)) {
      complete = true;
      break;
    }
    const open = await p.$$("#lessonBody .coach-options button:not([disabled])");
    if (open.length) {
      await p.locator("#lessonActions button", { hasText: "Show me" }).first().click({ timeout: 3000 }).catch(() => {});
      await sleep(250);
      const good = await p.$("#lessonBody .coach-options button.guide-focus");
      if (good) {
        await good.click();
        await sleep(400);
        if (await p.$("#lessonBody .coach-options button.correct")) answered++;
        if (answered === 2) await p.screenshot({ path: path.join(SHOTS, "canasta-coach-lesson.png"), fullPage: true });
      }
    }
    const nx = await p.$("#lessonActions button.primary:not([disabled])");
    if (nx) await nx.click().catch(() => {});
    await sleep(400);
  }
  ok("coach: lesson exercises answered", answered >= 5, "(" + answered + ")");
  ok("coach: lesson complete", complete);
  ok("coach: no page errors", !p.errors.length, p.errors.slice(0, 3).join(" ; "));
  await p.context().close();
}

async function room(browser, game, guestName, opts = {}) {
  const host = await newPage(browser, "host", phone),
    guest = await newPage(browser, "guest", phone);
  for (const p of [host, guest]) await p.addInitScript(seenCoach);
  host.on("dialog", (d) => d.accept());
  await host.goto(BASE + "/party.html");
  await host.fill("#name", "Hosty");
  await host.click("#create");
  const code = await waitFor(async () => {
    const c = await host.$eval("#roomCode", (e) => e.textContent.trim()).catch(() => "");
    return /^\d{8}$/.test(c) && c;
  });
  await guest.goto(BASE + "/party.html?join=" + code);
  await guest.fill("#name", guestName);
  await guest.click("#connect");
  await waitFor(async () => (await host.$eval("#roomNote", (e) => e.textContent).catch(() => "")).startsWith("2/6"), 20000);
  if (opts.bots) {
    await host.evaluate((n) => {
      const r = document.getElementById("botCount");
      r.value = n;
      r.dispatchEvent(new Event("input", { bubbles: true }));
      r.dispatchEvent(new Event("change", { bubbles: true }));
    }, opts.bots);
    await sleep(500);
  }
  if (opts.level) await setSelect(host, "botLevel", opts.level);
  await host.click("#openChooser");
  await host.waitForSelector(`[data-game="${game}"]`);
  await host.click(`[data-game="${game}"]`);
  await sleep(300);
  await host.click("#start");
  await waitFor(async () => (await guest.$eval("#gameTitle", (e) => e.textContent).catch(() => "")).length > 0, 15000);
  return { host, guest };
}

async function party(browser) {
  const { host, guest } = await room(browser, "canasta", "Alice");
  await host.waitForSelector(".cn-hand");
  await guest.waitForSelector(".cn-hand");
  ok("party: both players see Canasta", /Canasta/.test(await guest.textContent("#gameTitle")));
  let sheet = false,
    moves = 0,
    melds = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 420000 && !sheet) {
    for (const p of [host, guest]) {
      if (await p.$('#actions button[data-cn-action="next"]')) continue;
      const d = await cnStep(p);
      if (d && d !== "end") moves++;
      if (d === "meld") melds++;
    }
    sheet = !!(await guest.$(".cn-sheet")) && !!(await host.$(".cn-sheet"));
    await sleep(150);
  }
  ok("party: a hand is played to the score sheet on both devices", sheet, "(" + moves + " moves, " + melds + " melds from selected cards)");
  const norm = (t) => t.replace(/\(you\)/g, "").replace(/\s+/g, " ").trim();
  const sh = await host.$eval(".cn-sheet", (e) => e.innerText).catch(() => "a"),
    sg = await guest.$eval(".cn-sheet", (e) => e.innerText).catch(() => "b");
  ok("party: both see the same score sheet", norm(sh).replace(/You|Alice|Hosty/g, "") === norm(sg).replace(/You|Alice|Hosty/g, ""), norm(sh).slice(0, 80));
  await guest.screenshot({ path: path.join(SHOTS, "canasta-party-guest-score.png"), fullPage: true });
  await guest.locator('#actions button[data-cn-action="next"]').click();
  await waitFor(async () => !(await host.$(".cn-sheet")), 10000).catch(() => {});
  ok("party: the guest can start the next hand", !(await host.$(".cn-sheet")));
  ok("party: no page errors", !host.errors.length && !guest.errors.length, [...host.errors, ...guest.errors].slice(0, 3).join(" ; "));
  await host.context().close();
  await guest.context().close();
}

async function langs(browser) {
  for (const lang of ["ru", "cs", "de"]) {
    const p = await newPage(browser, "cn-lang-" + lang, phone);
    await p.addInitScript((l) => {
      localStorage.setItem("card-universe-app-language", l);
      try {
        const c = JSON.parse(localStorage.getItem("cu-profile") || "{}");
        c.coach = { seen: ["canasta"], completed: [], practiced: [], guidedWins: [] };
        localStorage.setItem("cu-profile", JSON.stringify(c));
      } catch (e) {}
    }, lang);
    await p.goto(BASE + "/party.html?game=canasta&solo=1");
    await p.waitForSelector("#directStart");
    await sleep(700);
    await setSelect(p, "directBots", "2");
    await p.click("#directStart");
    await p.waitForSelector(".cn-hand");
    // play to the player's own turn, then select a card so the meld/discard buttons show
    for (let i = 0; i < 30; i++) {
      const b = await p.$('#actions button[data-cn-action="draw"]:not([disabled])');
      if (b) {
        await b.click();
        await sleep(600);
        break;
      }
      await sleep(400);
    }
    const first = await p.$$eval(".cn-hand [data-cn-id]", (a) => a.map((e) => e.dataset.cnId));
    if (first[0]) await p.click(`.cn-hand [data-cn-id="${first[0]}"]`, { position: { x: 7, y: 30 } });
    await sleep(300);
    const ov = await p.evaluate(() => {
      const w = document.documentElement.clientWidth;
      const off = [...document.querySelectorAll(".party-app *")]
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return r.width && r.right > w + 2 && getComputedStyle(e).position !== "fixed" && !e.closest(".friend-hand,.cn-cards");
        })
        .slice(0, 4)
        .map((e) => e.tagName + "." + String(e.className).slice(0, 30));
      const clipped = [...document.querySelectorAll("#actions button, .cn-hand-info span, .cn-score small, .cn-side-head *")]
        .filter((e) => e.children.length === 0 && e.scrollWidth > e.clientWidth + 2)
        .map((e) => e.textContent.slice(0, 30));
      const english = [...document.querySelectorAll("#playArea *")].filter((e) => e.children.length === 0 && /\b(the|your|cards|pile|meld|draw|take|melds)\b/i.test(e.textContent)).map((e) => e.textContent.slice(0, 40));
      return { sw: document.documentElement.scrollWidth, w, off, clipped, english };
    });
    ok(lang + ": Canasta table fits a phone and is translated", ov.sw <= ov.w + 1 && !ov.off.length && !ov.clipped.length && !ov.english.length, JSON.stringify(ov));
    await p.screenshot({ path: path.join(SHOTS, `canasta-${lang}-table.png`), fullPage: true });
    await p.click("#gameRules");
    await sleep(400);
    const rules = await p.$eval("#gmRules", (e) => e.innerText).catch(() => "");
    ok(lang + ": rules modal translated", rules.length > 600 && !/Goal|Wild cards and threes|Taking the pile|Going out/.test(rules), rules.slice(0, 50));
    await p.screenshot({ path: path.join(SHOTS, `canasta-${lang}-rules.png`) });
    ok(lang + ": no page errors", !p.errors.length, p.errors.slice(0, 3).join(" ; "));
    await p.context().close();
  }
}

(async () => {
  const browser = await chromium.launch({ args: ["--disable-features=WebRtcHideLocalIpsWithMdns", "--allow-loopback-in-peer-connection"] });
  try {
    if (run("solo")) {
      await solo(browser, "phone", phone, 2, true);
      await solo(browser, "desktop", desk, 4, false);
    }
    if (run("coach")) await coach(browser);
    if (run("party")) await party(browser);
    if (run("lang")) await langs(browser);
  } catch (e) {
    failures++;
    console.log("FAIL exception", e.stack || e);
  }
  await browser.close();
  console.log(failures ? failures + " failure(s)" : "all passed");
  process.exitCode = failures ? 1 : 0;
})();

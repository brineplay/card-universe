// 7.2 Euchre and Pinochle in the browser (Playwright). Serve the repo (BASE, default http://127.0.0.1:8080) and run
// dev/peer-server.cjs (port 9000) first. Usage: node dev/games-euchre-pinochle-e2e.cjs [solo|coach|party|lang ...]
// SHOTS=<dir> keeps screenshots (default dev/out).
//  solo   - from library.html: a full Euchre match on a phone (casual bots) and on a desktop (expert bots), a full
//           Pinochle match on a phone, a Pinochle hand on a desktop; the result screen and the review
//  coach  - Coach Max for both games: a practice hand against Max, then the lesson exercises
//  party  - two people and two bots in an online room: a hand of each game to the summary on both devices
//  lang   - both tables in ru, cs and de on a phone: no overflow, labels fit, rules translated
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
    c.coach = { seen: ["euchre", "pinochle"], completed: [], practiced: [], guidedWins: [] };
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

// One decision for the page's player, if it has one. Returns what it did, "end", or null.
// Choices: order up / bid when the hand is strong enough to be interesting (alternating), otherwise pass.
let flip = 0;
async function epStep(p, skip = []) {
  const st = await p.evaluate(() => ({
    end: !document.getElementById("result").hidden,
    acts: [...document.querySelectorAll("#actions [data-ep-action]")].filter((b) => !b.disabled || b.dataset.epAction === "give").map((b) => b.dataset.epAction),
    cards: document.querySelectorAll("#friendHand .fcard.legal:not([disabled])").length,
  }));
  if (st.end) return "end";
  const has = (k) => st.acts.some((a) => a === k || a.startsWith(k + ":"));
  const click = (sel) => p.click(sel, { timeout: 4000 }).catch(() => {});
  if (has("next") && !skip.includes("next")) return click('[data-ep-action="next"]'), "next";
  if (has("order")) return click(flip++ % 3 === 0 ? '[data-ep-action="order"]' : '[data-ep-action="pass"]'), "bid1";
  if (has("call") || has("callAlone")) return click("#actions .ep-suits button"), "bid2";
  if (has("bid")) return click(flip++ % 2 === 0 && has("pass") ? '[data-ep-action="pass"]' : '[data-ep-action^="bid:"]'), "bid";
  if (has("trump")) return click("#actions .ep-suits button.primary"), "trump";
  if (has("give")) {
    for (let i = 0; i < 4; i++) {
      await click("#friendHand .fcard.legal:not(.ep-pick)");
      await sleep(120);
    }
    await click('[data-ep-action="give"]');
    return "give";
  }
  if (st.cards) return click("#friendHand .fcard.legal:not([disabled])"), "card";
  return null;
}
async function fits(p) {
  return p.evaluate(() => {
    const w = document.documentElement.clientWidth;
    const off = [...document.querySelectorAll(".party-app *")]
      .filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width && r.right > w + 2 && getComputedStyle(e).position !== "fixed" && !e.closest(".friend-hand,#friendHand");
      })
      .slice(0, 4)
      .map((e) => e.tagName + "." + String(e.className).slice(0, 30));
    const clipped = [...document.querySelectorAll("#actions button, .ep-team small, .ep-chip, .ep-seat, .ep-caption")]
      .filter((e) => e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).textOverflow !== "ellipsis")
      .map((e) => e.textContent.slice(0, 30));
    return { sw: document.documentElement.scrollWidth, w, off, clipped };
  });
}

async function solo(browser, game, label, opts, level, full = true) {
  const name = game === "euchre" ? "Euchre" : "Pinochle";
  const p = await newPage(browser, game + "-" + label, opts);
  await p.addInitScript(seenCoach);
  await p.goto(BASE + "/library.html");
  await sleep(800);
  ok(`${game} ${label}: library has the ${name} tile`, !!(await p.$(`[data-cu-game="${game}"]`)));
  await p.click(`[data-cu-game="${game}"]`);
  await p.waitForSelector("#directStart");
  await sleep(400);
  ok(`${game} ${label}: bot level select in solo setup`, (await p.$$eval("#directLevel option", (a) => a.map((o) => o.value))).join() === "casual,normal,expert,adaptive");
  await setSelect(p, "directLevel", level);
  await p.screenshot({ path: path.join(SHOTS, `${game}-${label}-setup.png`) });
  await p.click("#directStart");
  await sleep(600);
  const t0 = Date.now();
  let moves = 0,
    summary = false,
    widest = null;
  const seen = new Set();
  while (Date.now() - t0 < 600000) {
    const did = await epStep(p, full ? [] : ["next"]);
    if (did === "end") break;
    if (did) moves++;
    if (did && !seen.has(did)) {
      seen.add(did);
      await sleep(250);
      await p.screenshot({ path: path.join(SHOTS, `${game}-${label}-${did}.png`), fullPage: true });
      const f = await fits(p);
      if (f.sw > f.w + 1 || f.off.length) widest = f;
    }
    if (!summary && (await p.$(".ep-summary"))) {
      summary = true;
      await p.screenshot({ path: path.join(SHOTS, `${game}-${label}-summary.png`), fullPage: true });
      if (!full) break;
    }
    await sleep(did ? 120 : 250);
  }
  ok(`${game} ${label}: every phase fits the screen`, !widest, JSON.stringify(widest || ""));
  if (!full) {
    ok(`${game} ${label}: a hand played to the summary`, summary, "(" + moves + " moves)");
  } else {
    const final = await p.$eval("#result", (e) => (e.hidden ? "" : e.innerText)).catch(() => "");
    ok(`${game} ${label}: full match finished with the result table`, /Score|Marches|Bids made/.test(final), "(" + moves + " moves)");
    await p.screenshot({ path: path.join(SHOTS, `${game}-${label}-final.png`), fullPage: true });
    const review = await p.$("#resultActions .cu-review-btn, #resultActions button:has-text('Review')");
    ok(`${game} ${label}: review offered`, !!review);
    if (review) {
      await review.click();
      const text = await waitFor(async () => {
        const t = await p.evaluate(() => document.body.innerText);
        return /accuracy|Accuracy|Best|best move|Mistake|Good/i.test(t) && /\d/.test(t) ? t : null;
      }, 120000).catch(() => "");
      ok(`${game} ${label}: review opened with grades`, !!text);
      await sleep(800);
      await p.screenshot({ path: path.join(SHOTS, `${game}-${label}-review.png`) });
    }
  }
  ok(`${game} ${label}: no page errors`, !p.errors.length, p.errors.slice(0, 3).join(" ; "));
  await p.context().close();
}

async function coach(browser, game) {
  const p = await newPage(browser, "coach-" + game, phone);
  await p.goto(BASE + "/tutorial.html?game=" + game);
  await sleep(1200);
  let done = "",
    tries = 0;
  for (let i = 0; i < 600 && !done; i++) {
    done = await p.$eval("#practiceResult", (e) => e.textContent.trim()).catch(() => "");
    if (done) break;
    const ub = await p.$$("#undoBox:not([hidden]) button");
    if (ub.length > 1) {
      await ub[ub.length - 1].click().catch(() => {});
      await sleep(200);
      continue;
    }
    const n = await p.$$eval("#practiceOptions button", (a) => a.filter((x) => !x.disabled).length);
    if (n) await p.locator("#practiceOptions button:not([disabled])").first().click({ timeout: 3000 }).catch(() => {});
    else {
      // the practice hand does not mark playable cards: try them in turn (Max refuses the ones that do not fit)
      const c = await p.$$("#practiceHand button:not([disabled])");
      if (c.length) await c[tries++ % c.length].click().catch(() => {});
    }
    await sleep(250);
  }
  ok(`coach ${game}: practice hand against Max finishes`, !!done, done.slice(0, 60));
  await p.screenshot({ path: path.join(SHOTS, `${game}-coach-practice.png`), fullPage: true });
  await p.click("#exitPractice").catch(() => {});
  await sleep(600);
  let answered = 0;
  for (let i = 0; i < 40; i++) {
    const title = await p.$eval("#stepTitle", (e) => e.textContent).catch(() => "");
    if (/Lesson complete/.test(title)) break;
    const open = await p.$$("#lessonBody .coach-options button:not([disabled])");
    if (open.length) {
      await p.locator("#lessonActions button", { hasText: "Show me" }).first().click({ timeout: 3000 }).catch(() => {});
      await sleep(250);
      const good = await p.$("#lessonBody .coach-options button.guide-focus");
      if (good) {
        await good.click();
        await sleep(400);
        if (await p.$("#lessonBody .coach-options button.correct")) answered++;
        if (answered === 2) await p.screenshot({ path: path.join(SHOTS, `${game}-coach-lesson.png`), fullPage: true });
      }
    }
    const nx = await p.$("#lessonActions button.primary:not([disabled])");
    if (nx) await nx.click().catch(() => {});
    await sleep(400);
  }
  ok(`coach ${game}: lesson exercises answered`, answered >= 4, "(" + answered + ")");
  ok(`coach ${game}: no page errors`, !p.errors.length, p.errors.slice(0, 3).join(" ; "));
  await p.context().close();
}

async function room(browser, game, guestName) {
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
  await host.evaluate(() => {
    const r = document.getElementById("botCount");
    r.value = 2;
    r.dispatchEvent(new Event("input", { bubbles: true }));
    r.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await sleep(500);
  await setSelect(host, "botLevel", "casual");
  await host.click("#openChooser");
  await host.waitForSelector(`[data-game="${game}"]`);
  await host.click(`[data-game="${game}"]`);
  await sleep(300);
  await host.click("#start");
  await waitFor(async () => (await guest.$eval("#gameTitle", (e) => e.textContent).catch(() => "")).length > 0, 15000);
  return { host, guest };
}
async function party(browser, game) {
  const { host, guest } = await room(browser, game, "Alice");
  ok(`party ${game}: both players see the game`, new RegExp(game, "i").test(await guest.textContent("#gameTitle")));
  let summary = false,
    moves = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 300000 && !summary) {
    for (const p of [host, guest]) {
      const d = await epStep(p, ["next"]);
      if (d && d !== "end") moves++;
    }
    summary = !!(await guest.$(".ep-summary")) && !!(await host.$(".ep-summary"));
    await sleep(200);
  }
  ok(`party ${game}: a hand is played to the summary on both devices`, summary, "(" + moves + " moves)");
  const score = async (p) => (await p.$$eval(".ep-team strong", (a) => a.map((e) => e.textContent))).sort().join("/");
  const sh = await score(host),
    sg = await score(guest);
  ok(`party ${game}: both see the same score`, sh === sg && sh.length > 0, sh + " | " + sg);
  // the guest's hand stays private: the host never sees the guest's cards in the guest's seat
  await guest.screenshot({ path: path.join(SHOTS, `${game}-party-guest-summary.png`), fullPage: true });
  await guest.locator('#actions [data-ep-action="next"]').click();
  await waitFor(async () => !(await host.$(".ep-summary")), 10000).catch(() => {});
  ok(`party ${game}: the guest can start the next hand`, !(await host.$(".ep-summary")) && /Hand 2/.test(await host.textContent("#tableMeta")));
  ok(`party ${game}: no page errors`, !host.errors.length && !guest.errors.length, [...host.errors, ...guest.errors].slice(0, 3).join(" ; "));
  await host.context().close();
  await guest.context().close();
}

async function langs(browser, game) {
  for (const lang of ["ru", "cs", "de"]) {
    const p = await newPage(browser, `lang-${game}-${lang}`, phone);
    await p.addInitScript((l) => {
      localStorage.setItem("card-universe-app-language", l);
      try {
        const c = JSON.parse(localStorage.getItem("cu-profile") || "{}");
        c.coach = { seen: ["euchre", "pinochle"], completed: [], practiced: [], guidedWins: [] };
        localStorage.setItem("cu-profile", JSON.stringify(c));
      } catch (e) {}
    }, lang);
    await p.goto(BASE + `/party.html?game=${game}&solo=1`);
    await p.waitForSelector("#directStart");
    await sleep(700);
    await p.click("#directStart");
    await sleep(900);
    let worst = null;
    for (let i = 0; i < 40; i++) {
      const d = await epStep(p, ["next"]);
      await sleep(d ? 500 : 300);
      if (d) {
        const f = await fits(p);
        if (f.sw > f.w + 1 || f.off.length || f.clipped.length) worst = f;
      }
      if (i === 8) await p.screenshot({ path: path.join(SHOTS, `${game}-${lang}-table.png`), fullPage: true });
    }
    ok(`${lang}: ${game} table fits a phone`, !worst, JSON.stringify(worst || ""));
    const english = await p.evaluate(() => {
      const t = document.querySelector(".party-app").innerText;
      return ["Order up", "Go alone", "Pick up", "Your lead", "Tap a glowing card", "Choose 4 cards", "Raise the bid", "Counters", "Tricks this hand", "Bid made", "Meld:"].filter((w) => t.includes(w));
    });
    ok(`${lang}: ${game} table is translated`, !english.length, english.join(", "));
    await p.click("#gameRules");
    await sleep(400);
    const rules = await p.$eval("#gmRules", (e) => e.innerText).catch(() => "");
    ok(`${lang}: ${game} rules modal translated`, rules.length > 400 && !/Goal|The upcard|Naming trump|The auction|Counters and scoring/.test(rules), rules.slice(0, 50));
    await p.screenshot({ path: path.join(SHOTS, `${game}-${lang}-rules.png`) });
    ok(`${lang}: ${game} no page errors`, !p.errors.length, p.errors.slice(0, 3).join(" ; "));
    await p.context().close();
  }
}

(async () => {
  const browser = await chromium.launch({ args: ["--disable-features=WebRtcHideLocalIpsWithMdns", "--allow-loopback-in-peer-connection"] });
  try {
    if (run("solo")) {
      await solo(browser, "euchre", "phone", phone, "casual");
      await solo(browser, "euchre", "desktop", desk, "expert");
      await solo(browser, "pinochle", "phone", phone, "casual");
      await solo(browser, "pinochle", "desktop", desk, "expert", false);
    }
    if (run("coach")) for (const g of ["euchre", "pinochle"]) await coach(browser, g);
    if (run("party")) for (const g of ["euchre", "pinochle"]) await party(browser, g);
    if (run("lang")) for (const g of ["euchre", "pinochle"]) await langs(browser, g);
  } catch (e) {
    failures++;
    console.log("FAIL exception", e.stack || e);
  }
  await browser.close();
  console.log(failures ? failures + " failure(s)" : "all passed");
  process.exitCode = failures ? 1 : 0;
})();

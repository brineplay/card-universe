// 7.2 game modules in the browser (Playwright). Serve the repo (BASE, default http://127.0.0.1:8080) and run
// dev/peer-server.cjs (port 9000) first. Usage: node dev/games-e2e.cjs [solo|coach|party|realtime|lang ...]
// SHOTS=<dir> keeps screenshots (default dev/out).
//  solo     - Gin Rummy from library.html to the end of a full match on 390x844 and 1366x900, then the review
//  coach    - Coach Max: Gin Rummy lesson exercises and a practice hand
//  party    - two players in an online party room play a hand of Gin Rummy (and press Next hand)
//  realtime - the dev toy real-time module (dev/toy-realtime.js) in an online room: host, guest and a bot
//  lang     - the Gin table in ru, cs and de on a phone: no overflow, labels fit
"use strict";
const fs = require("fs"),
  path = require("path");
const { chromium, newPage, sleep, waitFor, BASE, OUT } = require("./lib");
const SHOTS = process.env.SHOTS || OUT;
fs.mkdirSync(SHOTS, { recursive: true });
const TOY = fs.readFileSync(path.join(__dirname, "toy-realtime.js"), "utf8");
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
    c.coach = { seen: ["gin", "race"], completed: [], practiced: [], guidedWins: [] };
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
// One Gin Rummy decision for the page's player, if it has one. Returns what it did or null.
async function ginStep(p, skip = []) {
  const st = await p.evaluate(() => ({
    end: !document.getElementById("result").hidden,
    acts: [...document.querySelectorAll("#actions button")].filter((b) => !b.disabled).map((b) => b.dataset.ginAction || ""),
    legal: document.querySelectorAll(".gin-group .fcard.legal").length,
  }));
  if (st.end) return "end";
  const order = ["next", "gin", "knock", "layoff", "draw", "pass", "done", "discard", "take"];
  const i = order.filter((k) => !skip.includes(k)).map((k) => st.acts.indexOf(k)).find((x) => x >= 0);
  if (i !== undefined) {
    await p.locator("#actions button:not([disabled])").nth(i).click({ timeout: 4000 }).catch(() => {});
    return st.acts[i];
  }
  if (st.legal) {
    // the highest loose card first (deadwood group is sorted high to low); tap the visible left edge
    let cards = await p.$$(".gin-group.dead .fcard.legal");
    if (!cards.length) cards = await p.$$(".gin-group .fcard.legal");
    await cards[0].click({ position: { x: 8, y: 40 }, timeout: 4000 }).catch(() => {});
    return "select";
  }
  return null;
}

async function soloGin(browser, label, opts) {
  const p = await newPage(browser, "solo-" + label, opts);
  await p.addInitScript(seenCoach);
  await p.goto(BASE + "/library.html");
  await sleep(800);
  ok(label + ": library has the Gin Rummy tile", !!(await p.$('[data-cu-game="gin"]')));
  const modeN = await p.evaluate(() => window.CUGames.modes());
  ok(label + ": library mode count includes it", modeN > 18 && (await p.textContent("[data-cu-mode-count]")).includes(String(modeN)));
  await p.click('[data-cu-game="gin"]');
  await p.waitForSelector("#directStart");
  await sleep(400);
  ok(label + ": bot level select in solo setup", (await p.$$eval("#directLevel option", (a) => a.map((o) => o.value))).join() === "casual,normal,expert,adaptive");
  await setSelect(p, "directLevel", label === "phone" ? "casual" : "expert");
  await p.screenshot({ path: path.join(SHOTS, `gin-${label}-setup.png`) });
  await p.click("#directStart");
  await sleep(500);
  const t0 = Date.now();
  let moves = 0,
    summary = false,
    layoff = false;
  while (Date.now() - t0 < 600000) {
    const did = await ginStep(p);
    if (did === "end") break;
    if (did) moves++;
    if (!summary && (await p.$(".gin-summary"))) {
      summary = true;
      await p.screenshot({ path: path.join(SHOTS, `gin-${label}-summary.png`), fullPage: true });
    }
    if (!layoff && (await p.$(".gin-knock-melds"))) {
      layoff = true;
      await p.screenshot({ path: path.join(SHOTS, `gin-${label}-layoff.png`), fullPage: true });
    }
    if (moves === 3) await p.screenshot({ path: path.join(SHOTS, `gin-${label}-table.png`), fullPage: true });
    await sleep(did ? 120 : 250);
  }
  const final = await p.$eval(".gin-final", (e) => e.innerText).catch(() => "");
  ok(label + ": full match finished with a score table", /Total/.test(final), "(" + moves + " moves)");
  await p.screenshot({ path: path.join(SHOTS, `gin-${label}-final.png`), fullPage: true });
  // post-match review
  const review = await p.$("#resultActions .cu-review-btn, #resultActions button:has-text('Review')");
  ok(label + ": review offered", !!review);
  if (review) {
    await review.click();
    const text = await waitFor(async () => {
      const t = await p.evaluate(() => document.body.innerText);
      return /accuracy|Accuracy|Best|best move|Mistake|Good/i.test(t) && /%/.test(t) ? t : null;
    }, 90000).catch(() => "");
    ok(label + ": review opened with grades", !!text);
    await sleep(800);
    await p.screenshot({ path: path.join(SHOTS, `gin-${label}-review.png`), fullPage: false });
  }
  ok(label + ": no page errors", !p.errors.length, p.errors.slice(0, 3).join(" ; "));
  await p.context().close();
}

async function coach(browser) {
  const p = await newPage(browser, "coach", phone);
  await p.goto(BASE + "/tutorial.html?game=gin");
  await sleep(1200);
  // a practice hand to the end
  let done = "";
  for (let i = 0; i < 400 && !done; i++) {
    done = await p.$eval("#practiceResult", (e) => e.textContent.trim()).catch(() => "");
    if (done) break;
    const ub = await p.$$("#undoBox:not([hidden]) button");
    if (ub.length > 1) {
      await ub[ub.length - 1].click().catch(() => {});
      await sleep(250);
      continue;
    }
    const opts = await p.$$eval("#practiceOptions button", (a) => a.filter((x) => !x.disabled).map((x) => x.textContent.trim()));
    if (opts.length) {
      const k = opts.findIndex((o) => /^Go gin|^Knock/.test(o));
      await p.locator("#practiceOptions button:not([disabled])").nth(k >= 0 ? k : 0).click({ timeout: 3000 }).catch(() => {});
    } else {
      const c = await p.$$("#practiceHand button:not([disabled])");
      if (c.length) await c[0].click().catch(() => {});
    }
    await sleep(300);
  }
  ok("coach: practice hand against Max finishes", !!done, done.slice(0, 60));
  // lesson: rules, then every exercise answered with Max's "Show me" / the right option
  await p.click("#exitPractice").catch(() => {});
  await sleep(600);
  let answered = 0;
  for (let i = 0; i < 40; i++) {
    const title = await p.$eval("#stepTitle", (e) => e.textContent).catch(() => "");
    if (/Lesson complete/.test(title)) break;
    const next = await p.$("#lessonActions button.primary:not([disabled])");
    const open = await p.$$("#lessonBody .coach-options button:not([disabled])");
    if (open.length) {
      // ask Max ("Show me" highlights the right option), then pick it
      await p.locator("#lessonActions button", { hasText: "Show me" }).first().click({ timeout: 3000 }).catch(() => {});
      await sleep(250);
      const good = await p.$("#lessonBody .coach-options button.guide-focus");
      if (good) {
        await good.click();
        await sleep(400);
        if (await p.$("#lessonBody .coach-options button.correct")) answered++;
        if (answered === 4) await p.screenshot({ path: path.join(SHOTS, "gin-coach-lesson.png"), fullPage: true });
      }
    }
    const nx = await p.$("#lessonActions button.primary:not([disabled])");
    if (nx) await nx.click().catch(() => {});
    void next;
    await sleep(400);
  }
  ok("coach: lesson exercises answered", answered >= 4, "(" + answered + ")");
  ok("coach: no page errors", !p.errors.length, p.errors.slice(0, 3).join(" ; "));
  await p.context().close();
}

async function room(browser, game, guestName, opts = {}) {
  const host = await newPage(browser, "host", phone),
    guest = await newPage(browser, "guest", phone);
  for (const p of [host, guest]) {
    await p.addInitScript(seenCoach);
    if (opts.toy)
      await p.route("**/party-engine.js*", async (route) => {
        const r = await route.fetch();
        route.fulfill({ response: r, body: (await r.text()) + "\n;" + TOY, contentType: "application/javascript" });
      });
  }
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

async function partyGin(browser) {
  const { host, guest } = await room(browser, "gin", "Alice");
  await host.screenshot({ path: path.join(SHOTS, "gin-party-picker-host.png") }).catch(() => {});
  ok("party: both players see Gin Rummy", /Gin/.test(await guest.textContent("#gameTitle")));
  let summary = false,
    moves = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 180000 && !summary) {
    for (const p of [host, guest]) {
      const d = await ginStep(p, ["next"]);
      if (d && d !== "end") moves++;
    }
    summary = !!(await guest.$(".gin-summary")) && !!(await host.$(".gin-summary"));
    await sleep(200);
  }
  ok("party: a hand is played to the summary on both devices", summary, "(" + moves + " moves)");
  const sh = await host.$eval(".gin-scorebar", (e) => e.innerText.replace(/\s+/g, " ")).catch(() => "a"),
    sg = await guest.$eval(".gin-scorebar", (e) => e.innerText.replace(/\s+/g, " ")).catch(() => "b");
  const norm = (t) => t.replace(/\(you\)/g, "").replace(/\s+/g, " ").trim();
  ok("party: both see the same score", norm(sh) === norm(sg), sh + " | " + sg);
  await guest.screenshot({ path: path.join(SHOTS, "gin-party-guest-summary.png"), fullPage: true });
  // the guest starts the next hand (any seat may)
  await guest.locator('#actions button[data-gin-action="next"]').click();
  await waitFor(async () => !(await host.$(".gin-summary")), 10000).catch(() => {});
  ok("party: the guest can start the next hand", !(await host.$(".gin-summary")) && /Hand 2/.test(await host.textContent("#tableMeta")));
  ok("party: no page errors", !host.errors.length && !guest.errors.length, [...host.errors, ...guest.errors].slice(0, 3).join(" ; "));
  await host.context().close();
  await guest.context().close();
}

async function realtime(browser) {
  const { host, guest } = await room(browser, "race", "Alice", { toy: true, bots: 1, level: "casual" });
  await host.waitForSelector("#raceCard");
  await guest.waitForSelector("#raceCard");
  await host.screenshot({ path: path.join(SHOTS, "realtime-toy-host.png"), fullPage: true });
  // both humans tap as fast as they can, at the same time; the casual bot reacts in 0.8-1.4 s
  let rounds = 0,
    late = false,
    botScored = false,
    lastPts = "";
  const t0 = Date.now();
  while (Date.now() - t0 < 60000) {
    const end = await host.$eval("#result", (e) => !e.hidden).catch(() => false);
    if (end) break;
    await Promise.all([host.click("#raceCard", { timeout: 2000 }).catch(() => {}), guest.click("#raceCard", { timeout: 2000 }).catch(() => {})]);
    rounds++;
    await sleep(rounds % 4 === 0 ? 1600 : 150); // every 4th round wait so the bot can win one
    for (const p of [host, guest]) if (await p.evaluate(() => /Too late/.test(document.body.innerText))) late = true;
    lastPts = (await host.$eval("#racePoints", (e) => e.textContent).catch(() => "")) || lastPts;
    if (/[1-9]\s*$/.test(lastPts.split("·").find((x) => !/Hosty|Alice/.test(x)) || "")) botScored = true;
  }
  const title = await host.textContent("#resultTitle").catch(() => "");
  ok("realtime: the race ends with one winner", /Winner/.test(title), title);
  ok("realtime: a simultaneous grab was refused as too late on one device", late);
  ok("realtime: the bot grabbed on its own timer", botScored, lastPts);
  ok("realtime: guest and host both stayed in sync", (await guest.textContent("#resultTitle").catch(() => "")) === title);
  ok("realtime: no page errors", !host.errors.length && !guest.errors.length, [...host.errors, ...guest.errors].slice(0, 3).join(" ; "));
  await host.screenshot({ path: path.join(SHOTS, "realtime-toy-end.png"), fullPage: true });
  await host.context().close();
  await guest.context().close();
}

async function langs(browser) {
  for (const lang of ["ru", "cs", "de"]) {
    const p = await newPage(browser, "lang-" + lang, phone);
    await p.addInitScript((l) => {
      localStorage.setItem("card-universe-app-language", l);
      try {
        const c = JSON.parse(localStorage.getItem("cu-profile") || "{}");
        c.coach = { seen: ["gin"], completed: [], practiced: [], guidedWins: [] };
        localStorage.setItem("cu-profile", JSON.stringify(c));
      } catch (e) {}
    }, lang);
    await p.goto(BASE + "/party.html?game=gin&solo=1");
    await p.waitForSelector("#directStart");
    await sleep(700);
    await p.screenshot({ path: path.join(SHOTS, `gin-${lang}-setup.png`) });
    await p.click("#directStart");
    await sleep(900);
    for (let i = 0; i < 6; i++) {
      await ginStep(p);
      await sleep(700);
    }
    const ov = await p.evaluate(() => {
      const w = document.documentElement.clientWidth;
      const off = [...document.querySelectorAll(".party-app *")]
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return r.width && r.right > w + 2 && getComputedStyle(e).position !== "fixed" && !e.closest(".friend-hand,.gin-groups");
        })
        .slice(0, 4)
        .map((e) => e.tagName + "." + String(e.className).slice(0, 30));
      const clipped = [...document.querySelectorAll("#actions button, .gin-hand-info span, .gin-score small")].filter((e) => e.scrollWidth > e.clientWidth + 2).map((e) => e.textContent.slice(0, 30));
      return { sw: document.documentElement.scrollWidth, w, off, clipped };
    });
    ok(lang + ": Gin table fits a phone", ov.sw <= ov.w + 1 && !ov.off.length && !ov.clipped.length, JSON.stringify(ov));
    await p.screenshot({ path: path.join(SHOTS, `gin-${lang}-table.png`), fullPage: true });
    await p.click("#gameRules");
    await sleep(400);
    const rules = await p.$eval("#gmRules", (e) => e.innerText).catch(() => "");
    ok(lang + ": rules modal translated", rules.length > 400 && !/Goal|The deal|Laying off/.test(rules), rules.slice(0, 50));
    await p.screenshot({ path: path.join(SHOTS, `gin-${lang}-rules.png`) });
    ok(lang + ": no page errors", !p.errors.length, p.errors.slice(0, 3).join(" ; "));
    await p.context().close();
  }
}

(async () => {
  const browser = await chromium.launch({ args: ["--disable-features=WebRtcHideLocalIpsWithMdns", "--allow-loopback-in-peer-connection"] });
  try {
    if (run("solo")) {
      await soloGin(browser, "phone", phone);
      await soloGin(browser, "desktop", desk);
    }
    if (run("coach")) await coach(browser);
    if (run("party")) await partyGin(browser);
    if (run("realtime")) await realtime(browser);
    if (run("lang")) await langs(browser);
  } catch (e) {
    failures++;
    console.log("FAIL exception", e.stack || e);
  }
  await browser.close();
  console.log(failures ? failures + " failure(s)" : "all passed");
  process.exitCode = failures ? 1 : 0;
})();

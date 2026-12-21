// 7.2 Cribbage and Speed in the browser (Playwright). Serve the repo (BASE, default http://127.0.0.1:8080) and run
// dev/peer-server.cjs (port 9000) first. Usage: node dev/games-cribbage-speed-e2e.cjs [solo|coach|party|lang ...]
// SHOTS=<dir> keeps screenshots (default dev/out).
//  solo  - from library.html: a full Cribbage match (three players) and a Speed race, on 390x844 and 1366x900
//  coach - Coach Max: every Cribbage and Speed lesson exercise, and a Cribbage practice hand
//  party - an online room: two players and a bot play a Cribbage hand; two players race at Speed (real time)
//  lang  - both tables and rules in ru, cs and de on a phone: no overflow, texts translated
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
    c.coach = { seen: ["cribbage", "speed"], completed: [], practiced: [], guidedWins: [] };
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
async function fits(p) {
  return p.evaluate(() => {
    const w = document.documentElement.clientWidth;
    const off = [...document.querySelectorAll(".party-app *")]
      .filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width && r.right > w + 2 && getComputedStyle(e).position !== "fixed" && !e.closest(".friend-hand");
      })
      .slice(0, 4)
      .map((e) => e.tagName + "." + String(e.className).slice(0, 30));
    const clipped = [...document.querySelectorAll("#actions button, .crib-score, .speed-left, .speed-pile small")].filter((e) => e.scrollWidth > e.clientWidth + 2).map((e) => e.textContent.slice(0, 30));
    return { ok: document.documentElement.scrollWidth <= w + 1 && !off.length && !clipped.length, off, clipped };
  });
}
// One Cribbage decision for the page's player, if it has one.
async function cribStep(p, skip = []) {
  const st = await p.evaluate(() => ({
    end: !document.getElementById("result").hidden,
    acts: [...document.querySelectorAll("#actions button")].filter((b) => !b.disabled).map((b) => b.dataset.cribAction || ""),
    legal: document.querySelectorAll("#friendHand .fcard.legal:not(.chosen)").length,
  }));
  if (st.end) return "end";
  const i = st.acts.findIndex((a) => !skip.includes(a));
  if (i >= 0) {
    await p.locator("#actions button:not([disabled])").nth(i).click({ timeout: 3000 }).catch(() => {});
    return st.acts[i];
  }
  if (st.legal) {
    await p.locator("#friendHand .fcard.legal:not(.chosen)").first().click({ timeout: 3000 }).catch(() => {});
    return "card";
  }
  return null;
}
// One Speed press: a card that fits one pile plays at once; a card that fits both piles asks for the pile.
async function speedStep(p) {
  const st = await p.evaluate(() => ({
    end: !document.getElementById("result").hidden,
    legal: document.querySelectorAll(".speed-mine .fcard.legal").length,
    target: document.querySelectorAll(".speed-pile.target").length,
  }));
  if (st.end) return "end";
  if (st.target) {
    await p.locator(".speed-pile.target").first().click({ timeout: 2000 }).catch(() => {});
    return "pile";
  }
  if (st.legal) {
    await p.locator(".speed-mine .fcard.legal").first().click({ timeout: 2000 }).catch(() => {});
    return "card";
  }
  return null;
}

async function soloCribbage(browser, label, opts) {
  const p = await newPage(browser, "crib-" + label, opts);
  await p.addInitScript(seenCoach);
  await p.goto(BASE + "/library.html");
  await p.waitForSelector('[data-cu-game="cribbage"]');
  ok(label + ": Cribbage tile in the library", true);
  await p.click('[data-cu-game="cribbage"]');
  await p.waitForSelector("#directStart");
  const bots = await p.$$eval("#directBots option", (a) => a.map((o) => o.value));
  ok(label + ": Cribbage offers one or two bots", bots.join() === "1,2", bots.join());
  await p.click("#directStart");
  await sleep(800);
  let moves = 0,
    shown = false,
    checked = false;
  const t0 = Date.now();
  while (Date.now() - t0 < 240000) {
    const d = await cribStep(p);
    if (d === "end") break;
    if (d) moves++;
    if (!shown && (await p.$(".crib-show"))) {
      shown = true;
      ok(label + ": the show lists each hand with its points", /15|Pair|Run|Fifteen/i.test(await p.textContent(".crib-show")));
      await p.screenshot({ path: path.join(SHOTS, `crib-${label}-show.png`), fullPage: true });
    }
    if (moves >= 4 && !checked) {
      checked = true;
      const f = await fits(p);
      ok(label + ": Cribbage table fits the screen", f.ok, JSON.stringify(f));
      ok(label + ": peg board drawn", !!(await p.$(".crib-board svg")));
      await p.screenshot({ path: path.join(SHOTS, `crib-${label}-table.png`), fullPage: true });
    }
    await sleep(d ? 150 : 300);
  }
  const final = await p.$eval(".crib-final", (e) => e.innerText).catch(() => "");
  ok(label + ": full Cribbage match to 121 with a score table", /121/.test(final) && /Total/.test(final), "(" + moves + " moves)");
  await p.screenshot({ path: path.join(SHOTS, `crib-${label}-final.png`), fullPage: true });
  ok(label + ": no page errors (Cribbage)", !p.errors.length, p.errors.slice(0, 3).join(" ; "));
  await p.context().close();
}
async function soloSpeed(browser, label, opts) {
  const p = await newPage(browser, "speed-" + label, opts);
  await p.addInitScript(seenCoach);
  await p.goto(BASE + "/library.html");
  await p.waitForSelector('[data-cu-game="speed"]');
  await p.click('[data-cu-game="speed"]');
  await p.waitForSelector("#directStart");
  await setSelect(p, "directLevel", "casual");
  await p.click("#directStart");
  await p.waitForSelector(".speed-mine");
  let presses = 0,
    checked = false;
  const t0 = Date.now();
  while (Date.now() - t0 < 150000) {
    const d = await speedStep(p);
    if (d === "end") break;
    if (d) presses++;
    if (presses >= 5 && !checked) {
      checked = true;
      const f = await fits(p);
      ok(label + ": Speed table (both piles and the hand) fits the screen", f.ok, JSON.stringify(f));
      const vis = await p.evaluate(() => {
        const r = document.querySelector(".speed-mine").getBoundingClientRect();
        return r.bottom <= innerHeight + 4;
      });
      ok(label + ": hand is visible without scrolling", vis || label === "desktop");
      await p.screenshot({ path: path.join(SHOTS, `speed-${label}-table.png`), fullPage: true });
    }
    await sleep(300);
  }
  const final = await p.$eval(".speed-final", (e) => e.innerText).catch(() => "");
  ok(label + ": Speed race ends with a result table", /Cards played/.test(final), "(" + presses + " presses)");
  await p.screenshot({ path: path.join(SHOTS, `speed-${label}-final.png`), fullPage: true });
  ok(label + ": no page errors (Speed)", !p.errors.length, p.errors.slice(0, 3).join(" ; "));
  await p.context().close();
}

async function coach(browser) {
  for (const game of ["cribbage", "speed"]) {
    const p = await newPage(browser, "coach-" + game, phone);
    await p.addInitScript(seenCoach);
    await p.goto(BASE + "/tutorial.html?game=" + game);
    await sleep(1200);
    {
      // a practice game against Max to the end (Speed is played in turns here)
      let done = "";
      for (let i = 0; i < 300 && !done; i++) {
        done = await p.$eval("#practiceResult", (e) => e.textContent.trim()).catch(() => "");
        if (done) break;
        const ub = await p.$$("#undoBox:not([hidden]) button");
        if (ub.length > 1) {
          await ub[ub.length - 1].click().catch(() => {});
          await sleep(250);
          continue;
        }
        const opts = await p.$$("#practiceOptions button:not([disabled])");
        if (opts.length) await opts[0].click({ timeout: 3000 }).catch(() => {});
        else {
          // try the cards in turn: one that cannot be played now only gets a "cannot be played" note
          const c = await p.$$("#practiceHand button:not([disabled])");
          if (c.length) await c[i % c.length].click().catch(() => {});
        }
        await sleep(300);
      }
      ok(`coach: ${game} practice against Max finishes`, !!done, done.slice(0, 60));
      await p.screenshot({ path: path.join(SHOTS, `${game}-coach-practice.png`), fullPage: true });
      await p.click("#exitPractice").catch(() => {});
      await sleep(600);
    }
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
    const need = game === "cribbage" ? 6 : 4;
    ok(`coach: ${game} lesson exercises answered`, answered >= need, "(" + answered + ")");
    ok(`coach: ${game} no page errors`, !p.errors.length, p.errors.slice(0, 3).join(" ; "));
    await p.context().close();
  }
}

async function room(browser, game, opts = {}) {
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
  await guest.fill("#name", "Alice");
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
async function partyCribbage(browser) {
  const { host, guest } = await room(browser, "cribbage", { bots: 1, level: "normal" });
  ok("party: everyone sees Cribbage", /Cribbage/.test(await guest.textContent("#gameTitle")));
  let moves = 0,
    show = false;
  const t0 = Date.now();
  while (Date.now() - t0 < 180000 && !show) {
    for (const p of [host, guest]) {
      const d = await cribStep(p, ["next"]);
      if (d && d !== "end") moves++;
    }
    show = !!(await guest.$(".crib-show")) && !!(await host.$(".crib-show"));
    await sleep(250);
  }
  ok("party: a hand with a bot is played to the show on both devices", show, "(" + moves + " moves)");
  const scores = (p) => p.$$eval(".crib-scores .crib-score b, .crib-score b", (a) => a.map((x) => x.textContent.trim()).join(","));
  const items = (p) => p.$$eval(".crib-show .crib-show-item", (a) => a.map((x) => x.innerText.replace(/\(you\)|You|Hosty|Alice/g, "").replace(/\s+/g, " ").trim()).length);
  const [sh, sg] = [await scores(host), await scores(guest)];
  ok("party: both devices show the same scores and the same show", !!sh && sh.split(",").sort().join() === sg.split(",").sort().join() && (await items(host)) === (await items(guest)) && (await items(host)) === 4, sh + " | " + sg);
  await guest.screenshot({ path: path.join(SHOTS, "crib-party-guest-show.png"), fullPage: true });
  await guest.locator('#actions button[data-crib-action="next"]').click();
  await waitFor(async () => /Hand 2/.test(await host.textContent("#tableMeta").catch(() => "")), 10000).catch(() => {});
  ok("party: the guest can start the next hand", /Hand 2/.test(await host.textContent("#tableMeta").catch(() => "")));
  ok("party: no page errors (Cribbage)", !host.errors.length && !guest.errors.length, [...host.errors, ...guest.errors].slice(0, 3).join(" ; "));
  await host.context().close();
  await guest.context().close();
}
async function partySpeed(browser) {
  const { host, guest } = await room(browser, "speed");
  await host.waitForSelector(".speed-mine");
  await guest.waitForSelector(".speed-mine");
  ok("party: both players see the Speed table", true);
  let late = false,
    presses = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 150000) {
    const end = await host.$eval("#result", (e) => !e.hidden).catch(() => false);
    if (end) break;
    // both press at the same moment
    const r = await Promise.all([speedStep(host), speedStep(guest)]);
    presses += r.filter((x) => x === "card" || x === "pile").length;
    for (const p of [host, guest]) if (await p.evaluate(() => /Too late/.test(document.body.innerText))) late = true;
    await sleep(presses % 5 === 0 ? 500 : 120);
  }
  const th = await host.$eval(".speed-final", (e) => e.innerText).catch(() => ""),
    tg = await guest.$eval(".speed-final", (e) => e.innerText).catch(() => "");
  const nums = (t) => (t.match(/\d+/g) || []).join(",");
  ok("party: the race ends on both devices with the same numbers", !!th && nums(th) === nums(tg), "(" + presses + " presses) " + nums(th) + " | " + nums(tg));
  ok("party: a simultaneous press was refused as too late on one device", late);
  await host.screenshot({ path: path.join(SHOTS, "speed-party-host-end.png"), fullPage: true });
  ok("party: no page errors (Speed)", !host.errors.length && !guest.errors.length, [...host.errors, ...guest.errors].slice(0, 3).join(" ; "));
  await host.context().close();
  await guest.context().close();
}

async function langs(browser) {
  const english = { cribbage: /The discard|The show|Starter|Pegging/, speed: /Playing a card|When stuck|Who wins/ };
  for (const lang of ["ru", "cs", "de"])
    for (const game of ["cribbage", "speed"]) {
      const p = await newPage(browser, `${game}-${lang}`, phone);
      await p.addInitScript((l) => localStorage.setItem("card-universe-app-language", l), lang);
      await p.addInitScript(seenCoach);
      await p.goto(BASE + `/party.html?game=${game}&solo=1`);
      await p.waitForSelector("#directStart");
      await sleep(600);
      await p.click("#directStart");
      await sleep(900);
      for (let i = 0; i < 6; i++) {
        if (game === "cribbage") await cribStep(p);
        else await speedStep(p);
        await sleep(500);
      }
      const f = await fits(p);
      ok(`${lang}: ${game} table fits a phone`, f.ok, JSON.stringify(f));
      const text = await p.$eval(".party-app", (e) => e.innerText).catch(() => "");
      ok(`${lang}: ${game} table translated`, !/Waiting for|Your cards this hand|Count|Left pile|Right pile|Your pile/.test(text), text.slice(0, 80).replace(/\n/g, " "));
      await p.screenshot({ path: path.join(SHOTS, `${game}-${lang}-table.png`), fullPage: true });
      await p.click("#gameRules");
      await sleep(400);
      const rules = await p.$eval("#gmRules", (e) => e.innerText).catch(() => "");
      ok(`${lang}: ${game} rules translated`, rules.length > 400 && !english[game].test(rules), rules.slice(0, 50));
      await p.screenshot({ path: path.join(SHOTS, `${game}-${lang}-rules.png`) });
      ok(`${lang}: ${game} no page errors`, !p.errors.length, p.errors.slice(0, 3).join(" ; "));
      await p.context().close();
    }
}

(async () => {
  const browser = await chromium.launch({ args: ["--disable-features=WebRtcHideLocalIpsWithMdns", "--allow-loopback-in-peer-connection"] });
  try {
    if (run("solo")) {
      for (const [label, opts] of [["phone", phone], ["desktop", desk]]) {
        await soloCribbage(browser, label, opts);
        await soloSpeed(browser, label, opts);
      }
    }
    if (run("coach")) await coach(browser);
    if (run("party")) {
      await partyCribbage(browser);
      await partySpeed(browser);
    }
    if (run("lang")) await langs(browser);
  } catch (e) {
    failures++;
    console.log("FAIL exception", e.stack || e);
  }
  await browser.close();
  console.log(failures ? failures + " failure(s)" : "all passed");
  process.exitCode = failures ? 1 : 0;
})();

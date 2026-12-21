// Egyptian Ratscrew in the browser (Playwright). Serve the repo (BASE, default http://127.0.0.1:8080) and run
// dev/peer-server.cjs (port 9000) first. Usage: node dev/games-ratscrew-e2e.cjs [solo|coach|race|lang ...]
// SHOTS=<dir> keeps screenshots (default dev/out).
//  solo  - from library.html to the end of a match against a bot on 390x844 and 1366x900, then the review
//  coach - Coach Max: the Ratscrew lesson exercises
//  race  - an online room: host, guest and a bot slap the same piles; one slap wins, the other is too late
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
// What the page's player sees: the end screen, the top pile ranks and the enabled buttons.
const look = (p) =>
  p.evaluate(() => ({
    end: !document.getElementById("result").hidden,
    pile: [...document.querySelectorAll(".rs-pile .fcard")].map((e) => (e.querySelector(".rank") || {}).textContent || ""),
    acts: [...document.querySelectorAll("#actions button")].filter((b) => !b.disabled).map((b) => b.dataset.rsAction || ""),
    late: !!document.querySelector(".rs-late"),
  }));
const pattern = (c) => {
  const L = c.length;
  return L >= 2 && (c[L - 1] === c[L - 2] || (L >= 3 && c[L - 1] === c[L - 3]));
};
// One decision: slap a double or sandwich, collect a won pile, flip in turn. Returns what it did or null.
async function rsStep(p) {
  const st = await look(p);
  if (st.end) return "end";
  const tap = (k) => p.click(`#actions [data-rs-action="${k}"]`, { timeout: 2000 }).then(() => k).catch(() => null);
  if (pattern(st.pile) && st.acts.includes("slap")) return tap("slap");
  if (st.acts.includes("collect")) return tap("collect");
  if (st.acts.includes("flip")) return tap("flip");
  return null;
}

async function solo(browser, label, opts) {
  const p = await newPage(browser, "rs-solo-" + label, opts);
  await p.addInitScript(seenCoach);
  await p.goto(BASE + "/library.html");
  await sleep(800);
  ok(label + ": library has the Egyptian Ratscrew tile", !!(await p.$('[data-cu-game="ratscrew"]')));
  await p.click('[data-cu-game="ratscrew"]');
  await p.waitForSelector("#directStart");
  await sleep(400);
  ok(label + ": bot level select in solo setup", (await p.$$eval("#directLevel option", (a) => a.map((o) => o.value))).join() === "casual,normal,expert,adaptive");
  await setSelect(p, "directLevel", "casual");
  await p.screenshot({ path: path.join(SHOTS, `ratscrew-${label}-setup.png`) });
  await p.click("#directStart");
  await p.waitForSelector(".rs-pile");
  const t0 = Date.now();
  let moves = 0,
    slaps = 0,
    shot = false;
  while (Date.now() - t0 < 420000) {
    const did = await rsStep(p);
    if (did === "end") break;
    if (did) moves++;
    if (did === "slap") {
      slaps++;
      if (!shot) {
        shot = true;
        await sleep(200);
        await p.screenshot({ path: path.join(SHOTS, `ratscrew-${label}-slap.png`), fullPage: true });
      }
    }
    await sleep(did ? 160 : 90);
  }
  const res = await p.evaluate(() => ({ title: document.getElementById("resultTitle").textContent, sheet: (document.querySelector(".rs-sheet") || {}).innerText || "" }));
  ok(label + ": match finished with a results table", /Good slaps/.test(res.sheet) && /Piles won/.test(res.sheet), `(${moves} moves, ${slaps} slaps) ${res.title}`);
  await p.screenshot({ path: path.join(SHOTS, `ratscrew-${label}-final.png`), fullPage: true });
  const sw = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  ok(label + ": no sideways scrolling", sw <= 1, String(sw));
  const review = await p.$("#resultActions .cu-review-btn, #resultActions button:has-text('Review')");
  ok(label + ": review offered", !!review);
  if (review) {
    await review.click();
    const text = await waitFor(async () => {
      const t = await p.evaluate(() => document.body.innerText);
      return /accuracy|Accuracy|Best|best move|Mistake|Good/i.test(t) && /%/.test(t) ? t : null;
    }, 90000).catch(() => "");
    ok(label + ": review opened with grades", !!text);
    await sleep(600);
    await p.screenshot({ path: path.join(SHOTS, `ratscrew-${label}-review.png`) });
  }
  ok(label + ": no page errors", !p.errors.length, p.errors.slice(0, 3).join(" ; "));
  await p.context().close();
}

async function coach(browser) {
  const p = await newPage(browser, "rs-coach", phone);
  await p.addInitScript(seenCoach);
  await p.goto(BASE + "/tutorial.html?game=ratscrew");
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
        if (answered === 2) await p.screenshot({ path: path.join(SHOTS, "ratscrew-coach-lesson.png"), fullPage: true });
      }
    }
    const nx = await p.$("#lessonActions button.primary:not([disabled])");
    if (nx) await nx.click().catch(() => {});
    await sleep(400);
  }
  ok("coach: all six lesson exercises answered", answered >= 6, "(" + answered + ")");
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

async function race(browser) {
  const { host, guest } = await room(browser, "ratscrew", "Alice", { bots: 1, level: "casual" });
  await host.waitForSelector(".rs-pile");
  await guest.waitForSelector(".rs-pile");
  ok("race: both players see Egyptian Ratscrew", /Ratscrew/.test(await guest.textContent("#gameTitle")));
  const seats = (p) => p.$$eval("#seats .seat", (a) => a.map((e) => e.innerText.replace(/\s+/g, " ")));
  const start = await seats(host);
  let both = 0,
    late = false,
    botMoved = false,
    end = false;
  const t0 = Date.now();
  while (Date.now() - t0 < 150000 && !end) {
    const [a, b] = await Promise.all([look(host), look(guest)]);
    if (a.end || b.end) {
      end = true;
      break;
    }
    if (a.late || b.late) late = true;
    if (pattern(a.pile) && a.acts.includes("slap") && b.acts.includes("slap")) {
      // both humans slap the same pile at once: one wins it, the other is told it was too late
      both++;
      await Promise.all([
        host.click('#actions [data-rs-action="slap"]', { timeout: 2000 }).catch(() => {}),
        guest.click('#actions [data-rs-action="slap"]', { timeout: 2000 }).catch(() => {}),
      ]);
      await sleep(250);
      for (const p of [host, guest]) if (await p.$(".rs-late")) late = true;
      continue;
    }
    for (const [p, st] of [
      [host, a],
      [guest, b],
    ]) {
      if (st.acts.includes("collect")) await p.click('#actions [data-rs-action="collect"]', { timeout: 2000 }).catch(() => {});
      else if (st.acts.includes("flip")) await p.click('#actions [data-rs-action="flip"]', { timeout: 2000 }).catch(() => {});
    }
    if (!botMoved) {
      const now = await seats(host);
      botMoved = now[2] !== start[2];
    }
    await sleep(140);
  }
  await host.screenshot({ path: path.join(SHOTS, "ratscrew-race-host.png"), fullPage: true });
  ok("race: the bot plays on its own timer", botMoved, (await seats(host))[2] || "");
  ok("race: a slap made at the same moment on both phones was refused as too late on one", late, "(" + both + " double slaps)");
  // both devices show the same table
  await sleep(800);
  const sync = async () => {
    const [x, y] = await Promise.all([host, guest].map((p) => p.evaluate(() => [(document.querySelector(".rs-count") || {}).textContent || "", document.getElementById("tableMeta").textContent, document.getElementById("resultTitle").textContent].join("|"))));
    return x === y ? x : null;
  };
  const same = await waitFor(sync, 5000).catch(() => null);
  ok("race: host and guest stay in sync", !!same, same || "");
  ok("race: no page errors", !host.errors.length && !guest.errors.length, [...host.errors, ...guest.errors].slice(0, 3).join(" ; "));
  await host.context().close();
  await guest.context().close();
}

async function langs(browser) {
  for (const lang of ["ru", "cs", "de"]) {
    const p = await newPage(browser, "rs-lang-" + lang, phone);
    await p.addInitScript((l) => {
      localStorage.setItem("card-universe-app-language", l);
      try {
        const c = JSON.parse(localStorage.getItem("cu-profile") || "{}");
        c.coach = { seen: ["ratscrew"], completed: [], practiced: [], guidedWins: [] };
        localStorage.setItem("cu-profile", JSON.stringify(c));
      } catch (e) {}
    }, lang);
    await p.goto(BASE + "/party.html?game=ratscrew&solo=1");
    await p.waitForSelector("#directStart");
    await sleep(700);
    await p.click("#directStart");
    await p.waitForSelector(".rs-pile");
    for (let i = 0; i < 12; i++) {
      await rsStep(p);
      await sleep(300);
    }
    const ov = await p.evaluate(() => {
      const w = document.documentElement.clientWidth;
      const off = [...document.querySelectorAll(".party-app *")]
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return r.width && r.right > w + 2 && getComputedStyle(e).position !== "fixed";
        })
        .slice(0, 4)
        .map((e) => e.tagName + "." + String(e.className).slice(0, 30));
      const clipped = [...document.querySelectorAll("#actions button, .rs-banner, .rs-challenge, .rs-tip, #seats .seat *")]
        .filter((e) => e.children.length === 0 && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow !== "visible")
        .map((e) => e.textContent.slice(0, 30));
      const english = [...document.querySelectorAll("#playArea *")].filter((e) => e.children.length === 0 && /\b(the|your|cards|pile|slap|flip|collect)\b/i.test(e.textContent)).map((e) => e.textContent.slice(0, 40));
      return { sw: document.documentElement.scrollWidth, w, off, clipped, english };
    });
    ok(lang + ": Ratscrew table fits a phone and is translated", ov.sw <= ov.w + 1 && !ov.off.length && !ov.clipped.length && !ov.english.length, JSON.stringify(ov));
    await p.screenshot({ path: path.join(SHOTS, `ratscrew-${lang}-table.png`), fullPage: true });
    await p.click("#gameRules");
    await sleep(400);
    const rules = await p.$eval("#gmRules", (e) => e.innerText).catch(() => "");
    ok(lang + ": rules modal translated", rules.length > 400 && !/Goal|Flipping|Face cards and aces|Wrong slaps/.test(rules), rules.slice(0, 50));
    await p.screenshot({ path: path.join(SHOTS, `ratscrew-${lang}-rules.png`) });
    ok(lang + ": no page errors", !p.errors.length, p.errors.slice(0, 3).join(" ; "));
    await p.context().close();
  }
}

(async () => {
  const browser = await chromium.launch({ args: ["--disable-features=WebRtcHideLocalIpsWithMdns", "--allow-loopback-in-peer-connection"] });
  try {
    if (run("solo")) {
      await solo(browser, "phone", phone);
      await solo(browser, "desktop", desk);
    }
    if (run("coach")) await coach(browser);
    if (run("race")) await race(browser);
    if (run("lang")) await langs(browser);
  } catch (e) {
    failures++;
    console.log("FAIL exception", e.stack || e);
  }
  await browser.close();
  console.log(failures ? failures + " failure(s)" : "all passed");
  process.exitCode = failures ? 1 : 0;
})();

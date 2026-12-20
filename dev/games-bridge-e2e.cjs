// Contract Bridge in the browser (Playwright). Serve the repo (BASE, default http://127.0.0.1:8080); for "party" also
// run dev/peer-server.cjs (port 9000). Usage: node dev/games-bridge-e2e.cjs [solo|coach|party|lang ...]
// SHOTS=<dir> keeps screenshots (default dev/out). CHROMIUM=<path> picks the browser binary.
//  solo   - from the library tile through a full four-deal match on a phone, a tablet and a computer, then the review
//  coach  - Coach Max: the Bridge lessons answered with "Show me", and a practice deal against Max
//  party  - two players and two bots in an online room: an auction and the first trick on both devices
//  lang   - the table, the bidding box and the rules in ru, cs and de on a phone: no overflow, nothing left in English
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
const tablet = { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 };
const desk = { viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 };
const prep = (lang) => {
  try {
    if (lang) localStorage.setItem("card-universe-app-language", lang);
    const c = JSON.parse(localStorage.getItem("cu-profile") || "{}");
    c.coach = { seen: ["gin", "bridge"], completed: [], practiced: [], guidedWins: [] };
    localStorage.setItem("cu-profile", JSON.stringify(c));
  } catch (e) {}
};
// One decision for the page's player, if it has one: next deal, a call (the first legal bid now and then, else
// pass), or the first legal card from the hand or from the dummy. Returns what it did, "end" or null.
async function step(p, k) {
  const st = await p.evaluate(() => ({
    end: !document.getElementById("result").hidden,
    bids: [...document.querySelectorAll("[data-bridge-bid]:not([disabled])")].map((b) => b.dataset.bridgeBid),
    acts: [...document.querySelectorAll("[data-bridge-action]:not([disabled])")].map((b) => b.dataset.bridgeAction),
    cards: document.querySelectorAll(".bridge-hand .legal, .bridge-chip.legal").length,
  }));
  if (st.end) return "end";
  if (st.acts.includes("next")) {
    await p.click('[data-bridge-action="next"]', { timeout: 3000 }).catch(() => {});
    return "next";
  }
  if (st.acts.length || st.bids.length) {
    if (st.bids.length && k % 4 === 0) await p.click(`[data-bridge-bid="${st.bids[0]}"]`, { timeout: 3000 }).catch(() => {});
    else await p.click('[data-bridge-action="pass"]', { timeout: 3000 }).catch(() => {});
    return "call";
  }
  if (st.cards) {
    await p.locator(".bridge-hand .legal, .bridge-chip.legal").first().click({ timeout: 3000 }).catch(() => {});
    return "card";
  }
  return null;
}
async function fits(p) {
  return p.evaluate(() => {
    const w = document.documentElement.clientWidth;
    const off = [...document.querySelectorAll(".party-app *")]
      .filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width && r.right > w + 2 && getComputedStyle(e).position !== "fixed";
      })
      .slice(0, 4)
      .map((e) => e.tagName + "." + String(e.className).slice(0, 30));
    const clipped = [...document.querySelectorAll("#actions button, .bridge-tag, .bridge-score small, .bridge-contract")]
      .filter((e) => e.scrollWidth > e.clientWidth + 2)
      .map((e) => e.textContent.slice(0, 30));
    return { sw: document.documentElement.scrollWidth, w, off, clipped };
  });
}

async function solo(browser, label, opts) {
  const p = await newPage(browser, "solo-" + label, opts);
  await p.addInitScript(prep);
  await p.goto(BASE + "/library.html");
  await sleep(800);
  ok(label + ": library has the Bridge tile", !!(await p.$('[data-cu-game="bridge"]')));
  await p.click('[data-cu-game="bridge"]');
  await p.waitForSelector("#directStart");
  await sleep(400);
  await p.screenshot({ path: path.join(SHOTS, `bridge-${label}-setup.png`) });
  await p.click("#directStart");
  await sleep(600);
  const t0 = Date.now();
  let k = 0,
    seen = { call: 0, card: 0, dummy: 0, summary: 0, explain: 0 },
    fitBad = null;
  while (Date.now() - t0 < 600000) {
    const did = await step(p, k);
    if (did === "end") break;
    if (did) {
      k++;
      seen[did] = (seen[did] || 0) + 1;
    }
    if (!seen.explain && (await p.$(".bridge-auction.live .bridge-cell:not(.empty):not(.next)"))) {
      await p.locator(".bridge-auction.live .bridge-cell:not(.empty):not(.next)").first().click().catch(() => {});
      await sleep(300);
      if (await p.$(".bridge-explain")) {
        seen.explain++;
        await p.screenshot({ path: path.join(SHOTS, `bridge-${label}-auction.png`) });
      }
    }
    if (!seen.dummy && (await p.$(".bridge-exposed"))) {
      seen.dummy++;
      await p.screenshot({ path: path.join(SHOTS, `bridge-${label}-play.png`) });
    }
    if (!seen.summary && (await p.$(".bridge-summary"))) {
      seen.summary++;
      await p.screenshot({ path: path.join(SHOTS, `bridge-${label}-deal.png`) });
    }
    if (!fitBad) {
      const f = await fits(p);
      if (f.sw > f.w + 1 || f.off.length || f.clipped.length) fitBad = f;
    }
    await sleep(did ? 150 : 250);
  }
  ok(label + ": the bidding explains a call", seen.explain > 0);
  ok(label + ": calls and cards were played, dummy shown, deal summary", seen.call > 3 && seen.card > 10 && seen.dummy && seen.summary, JSON.stringify(seen));
  ok(label + ": the table fits the screen", !fitBad, JSON.stringify(fitBad || {}));
  const final = await p.$eval(".bridge-final", (e) => e.innerText).catch(() => "");
  ok(label + ": four deals and a final table", /Total/.test(final) && /Deal 4/.test(final), "(" + k + " moves)");
  await p.screenshot({ path: path.join(SHOTS, `bridge-${label}-final.png`), fullPage: true });
  const review = await p.$("#resultActions .cu-review-btn, #resultActions button:has-text('Review')");
  ok(label + ": review offered", !!review);
  if (review && label === "phone") {
    await review.click();
    const text = await waitFor(async () => {
      const t = await p.evaluate(() => document.body.innerText);
      return /accuracy|Accuracy|Best|best move|Mistake|Good/i.test(t) && /%/.test(t) ? t : null;
    }, 120000).catch(() => "");
    ok(label + ": review opened with grades", !!text);
    await sleep(600);
    await p.screenshot({ path: path.join(SHOTS, `bridge-${label}-review.png`) });
  }
  ok(label + ": no page errors", !p.errors.length, p.errors.slice(0, 3).join(" ; "));
  await p.context().close();
}

async function coach(browser) {
  const p = await newPage(browser, "coach", phone);
  await p.goto(BASE + "/tutorial.html?game=bridge");
  await sleep(1200);
  // a practice deal against Max, to the end
  let done = "", bid = false, fromDummy = 0;
  for (let i = 0; i < 300 && !done; i++) {
    done = await p.$eval("#practiceResult", (e) => e.textContent.trim()).catch(() => "");
    if (done) break;
    const ub = await p.$$("#undoBox:not([hidden]) button");
    if (ub.length > 1) {
      await ub[ub.length - 1].click().catch(() => {});
      await sleep(250);
      continue;
    }
    const opts = await p.$$eval("#practiceOptions button", (a) => a.filter((x) => !x.disabled).map((x) => x.textContent.trim()));
    // bid something on the first turn so the deal is played out rather than passed out
    const pick = opts.findIndex((t) => !/^(Pass|Double|Redouble)/.test(t));
    if (opts.length) await p.locator("#practiceOptions button:not([disabled])").nth(!bid && pick >= 0 ? pick : 0).click({ timeout: 3000 }).catch(() => {});
    if (opts.length && pick >= 0) bid = true;
    if (opts.some((t) => /partner’s hand/.test(t))) fromDummy++;
    else {
      // the practice hand does not mark legal cards: try each card until one is accepted
      const c = await p.$$("#practiceHand button:not([disabled])");
      for (let j = 0; j < c.length; j++) {
        await c[j].click().catch(() => {});
        await sleep(120);
        if ((await p.$$("#practiceHand button")).length < c.length) break;
      }
    }
    if (i === 6) await p.screenshot({ path: path.join(SHOTS, "bridge-coach-practice.png"), fullPage: true });
    await sleep(300);
  }
  if (!done) {
    await p.screenshot({ path: path.join(SHOTS, "bridge-coach-stuck.png"), fullPage: true });
    console.log(await p.evaluate(() => ["practiceStatus","history","practiceHand"].map((i) => i + ": " + (document.getElementById(i) || {}).innerHTML).join("\n").slice(0, 4000)));
  }
  ok("coach: practice deal against Max finishes", !!done, done.slice(0, 60) + (fromDummy ? " (played " + fromDummy + " dummy cards as declarer)" : ""));
  await p.click("#exitPractice").catch(() => {});
  await sleep(600);
  let answered = 0;
  for (let i = 0; i < 50; i++) {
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
        if (answered === 5) await p.screenshot({ path: path.join(SHOTS, "bridge-coach-lesson.png"), fullPage: true });
      }
    }
    const nx = await p.$("#lessonActions button.primary:not([disabled])");
    if (nx) await nx.click().catch(() => {});
    await sleep(400);
  }
  ok("coach: all six exercises answered", answered >= 6, "(" + answered + ")");
  ok("coach: no page errors", !p.errors.length, p.errors.slice(0, 3).join(" ; "));
  await p.context().close();
}

async function party(browser) {
  const host = await newPage(browser, "host", phone),
    guest = await newPage(browser, "guest", phone);
  for (const p of [host, guest]) await p.addInitScript(prep);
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
  await host.evaluate(() => {
    const r = document.getElementById("botCount");
    r.value = 2;
    r.dispatchEvent(new Event("input", { bubbles: true }));
    r.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await sleep(500);
  await host.click("#openChooser");
  await host.waitForSelector('[data-game="bridge"]');
  await host.click('[data-game="bridge"]');
  await sleep(300);
  await host.click("#start");
  await waitFor(async () => (await guest.$eval("#gameTitle", (e) => e.textContent).catch(() => "")).length > 0, 15000);
  ok("party: both players see Bridge", /Bridge/.test(await guest.textContent("#gameTitle")));
  // play until the first trick is complete on both devices
  let k = 0;
  const t0 = Date.now();
  let trick = false;
  while (Date.now() - t0 < 180000 && !trick) {
    for (const p of [host, guest]) if (await step(p, k)) k++;
    trick = !!(await host.$(".bridge-trick.done")) && !!(await guest.$(".bridge-trick.done"));
    if (await host.$(".bridge-summary")) trick = true;
    await sleep(250);
  }
  ok("party: an auction and a trick are played on both devices", trick, "(" + k + " moves)");
  const meta = async (p) => (await p.textContent("#tableMeta").catch(() => "")).replace(/\s+/g, " ");
  ok("party: both see the same deal", (await meta(host)).split("·")[0] === (await meta(guest)).split("·")[0]);
  const hostCards = await host.$$eval(".bridge-hand > *", (a) => a.map((x) => x.textContent).join("|"));
  const guestCards = await guest.$$eval(".bridge-hand > *", (a) => a.map((x) => x.textContent).join("|"));
  ok("party: each player sees only their own hand", hostCards && guestCards && hostCards !== guestCards, hostCards.length + " / " + guestCards.length);
  await host.screenshot({ path: path.join(SHOTS, "bridge-party-host.png") });
  await guest.screenshot({ path: path.join(SHOTS, "bridge-party-guest.png") });
  ok("party: no page errors", !host.errors.length && !guest.errors.length, [...host.errors, ...guest.errors].slice(0, 3).join(" ; "));
  await host.context().close();
  await guest.context().close();
}

async function langs(browser) {
  for (const lang of ["ru", "cs", "de"]) {
    // "Partner" is also the Czech and German word
    const english = new RegExp("\\b(Deal \\d|Dealer|Your call|Bidding|Pass|Double|" + (lang === "ru" ? "Partner|" : "") + "Us|Them|Next deal|Declarer|dummy|vulnerable)\\b");
    const p = await newPage(browser, "lang-" + lang, phone);
    await p.addInitScript(prep, lang);
    await p.goto(BASE + "/party.html?game=bridge&solo=1");
    await p.waitForSelector("#directStart");
    await sleep(700);
    await p.click("#directStart");
    await sleep(900);
    let k = 0,
      play = false,
      bad = null,
      eng = "";
    for (let i = 0; i < 120 && !play; i++) {
      const did = await step(p, k);
      if (did) k++;
      if (!bad) {
        const f = await fits(p);
        if (f.sw > f.w + 1 || f.off.length || f.clipped.length) bad = f;
      }
      const t = await p.$eval("#playArea", (e) => e.innerText).catch(() => "");
      const m = english.exec(t);
      if (m && !eng) eng = m[0];
      play = !!(await p.$(".bridge-exposed"));
      if (i === 2) await p.screenshot({ path: path.join(SHOTS, `bridge-${lang}-auction.png`) });
      await sleep(250);
    }
    await p.screenshot({ path: path.join(SHOTS, `bridge-${lang}-play.png`) });
    ok(lang + ": the Bridge table fits a phone", !bad, JSON.stringify(bad || {}));
    ok(lang + ": no English left on the table", !eng, eng);
    await p.click("#gameRules");
    await sleep(400);
    const rules = await p.$eval("#gmRules", (e) => e.innerText).catch(() => "");
    ok(lang + ": rules modal translated", rules.length > 1500 && !/The auction|Declarer and dummy|How the bots bid|Each trick bid/.test(rules), rules.slice(0, 50));
    await p.screenshot({ path: path.join(SHOTS, `bridge-${lang}-rules.png`) });
    ok(lang + ": no page errors", !p.errors.length, p.errors.slice(0, 3).join(" ; "));
    await p.context().close();
  }
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || undefined,
    args: ["--disable-features=WebRtcHideLocalIpsWithMdns", "--allow-loopback-in-peer-connection"],
  });
  try {
    if (run("solo")) {
      await solo(browser, "phone", phone);
      await solo(browser, "tablet", tablet);
      await solo(browser, "desktop", desk);
    }
    if (run("coach")) await coach(browser);
    if (run("party")) await party(browser);
    if (run("lang")) await langs(browser);
  } catch (e) {
    failures++;
    console.log("FAIL exception", e.stack || e);
  }
  await browser.close();
  console.log(failures ? failures + " failed" : "all passed");
  process.exit(failures ? 1 : 0);
})();

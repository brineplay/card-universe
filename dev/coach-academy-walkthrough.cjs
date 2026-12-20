// Browser walkthrough of Coach Max 2.0 (7.1) on tutorial.html: empty and filled mastery dashboard, the practice plan
// and drills (right and wrong answers, re-explanation, extra example), an adaptive lesson exercise, a practice match
// with the layered hint and "Undo and explain", the practice bot level adapting to results and persisting after a
// reload, on a phone (390x844) and a desktop (1366x900), and that Russian, Czech and German text fits.
// Run with the site served: BASE=http://127.0.0.1:8080 [SHOTS=/some/dir] node dev/coach-academy-walkthrough.cjs
"use strict";
const path = require("path");
const { chromium } = require(path.join(__dirname, "node_modules/playwright"));
const BASE = process.env.BASE || "http://127.0.0.1:8080";
const SHOTS = process.env.SHOTS || "";
const results = [];
function check(name, ok, info = "") {
  results.push({ name, ok: !!ok });
  console.log((ok ? "PASS " : "FAIL ") + name + (info ? " — " + info : ""));
}
const now = Date.now(), day = 864e5;
// A player who has had a few matches analysed (the shape coach-mastery.js stores in cu-profile.mastery).
const MASTERY = {
  v: 1,
  g: {
    durak: { n: 14, mv: 420, best: 200, good: 120, inacc: 50, mist: 30, blun: 8, xp: 820, at: now, acc: [58, 61, 66, 64, 70, 73, 71, 76, 78, 80, 79, 83], t: { "trump-waste": 9, "defence-cost": 6, "take-or-defend": 3 } },
    uno: { n: 6, mv: 150, best: 70, good: 40, inacc: 20, mist: 12, blun: 3, xp: 270, at: now - day, acc: [55, 62, 60, 68, 66, 71], t: { "action-timing": 5, "suit-switch": 4, "hand-size": 2 } },
    hearts: { n: 2, mv: 50, best: 20, good: 15, inacc: 8, mist: 5, blun: 2, xp: 90, at: now - 2 * day, acc: [52, 60], t: { "points-dump": 3 } },
    blackjack: { n: 1, mv: 6, best: 4, good: 1, inacc: 1, mist: 0, blun: 0, xp: 70, at: now - 3 * day, acc: [74], t: {} },
  },
  r: [
    { id: "rv-durak-1", g: "durak", at: now - 3600e3, acc: 83, mv: 31, mist: 1, blun: 0, won: true, tags: ["trump-waste"] },
    { id: "rv-uno-1", g: "uno", at: now - day, acc: 71, mv: 24, mist: 2, blun: 1, won: false, tags: ["action-timing"] },
    { id: "rv-hearts-1", g: "hearts", at: now - 2 * day, acc: 60, mv: 25, mist: 3, blun: 1, won: false, tags: ["points-dump"] },
  ],
  l: { done: [], at: {} },
};
// Reviews stored on this device by the post-match analyser: only these get an "Open review" link.
// Reviews kept on this device, in the post-match analyser's format (CUCoachAnalyzer.saveReview / loadReviews).
const REVIEWS = { v: 1, list: [{ id: "rv-durak-1", g: "durak-throw", at: Date.now() - 3600e3, acc: 83, moves: [] }, { id: "rv-uno-1", g: "classic", at: Date.now() - 7200e3, acc: 74, moves: [] }] };

async function context(browser, w, h, lang = "en") {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, serviceWorkers: "block" });
  await ctx.route("**/*", (r) => {
    const u = r.request().url();
    if (u.startsWith(BASE) && /\/account-config\.js(\?|$)/.test(u)) return r.fulfill({ status: 200, contentType: "application/javascript", body: 'window.CARD_UNIVERSE_API = {"url": "", "home": ""};' });
    return u.startsWith(BASE) ? r.continue() : r.abort();
  });
  if (lang !== "en") await ctx.addInitScript((l) => { if (!localStorage.getItem("card-universe-app-language")) localStorage.setItem("card-universe-app-language", l); }, lang);
  const page = await ctx.newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  return { ctx, page };
}
async function seed(page, extra = {}) {
  await page.evaluate(([m, rv, extra]) => {
    const p = JSON.parse(localStorage.getItem("cu-profile") || "{}");
    p.mastery = { ...m, l: p.mastery?.l || m.l }; // keep drills already finished
    Object.assign(p, extra);
    localStorage.setItem("cu-profile", JSON.stringify(p));
    localStorage.setItem("cu-coach-reviews-v1", JSON.stringify(rv));
  }, [MASTERY, REVIEWS, extra]);
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + ".png"), fullPage: true }); };
const text = (page, sel) => page.textContent(sel).then((t) => (t || "").trim());
// Text that does not fit: the page scrolls sideways, or a button, chip or heading is cut.
const overflow = (page) => page.evaluate(() => {
  const bad = [];
  if (document.documentElement.scrollWidth > innerWidth + 1) bad.push("page " + document.documentElement.scrollWidth);
  for (const e of document.querySelectorAll("#academy *, #planArea *, #drillArea *, .ca-practice-head *, #undoBox *")) {
    if (!e.offsetParent || e.closest("svg") || (e.children.length && e.tagName !== "BUTTON")) continue;
    const cs = getComputedStyle(e);
    if (e.scrollWidth > e.clientWidth + 2 && cs.overflowX !== "auto" && cs.overflowX !== "scroll" && e.clientWidth > 0) bad.push((e.className || e.tagName) + ": " + e.textContent.trim().slice(0, 40));
  }
  return bad;
});
// One move for the player in a free practice match, through the real buttons. weak: choose a move Max rates as weak.
async function playerMove(page, weak) {
  const m = await page.evaluate((weak) => {
    const T = CUTutorial, E = PartyEngine, H = CUCoachHints, s = T.practice;
    if (!s || s.phase === "end" || s.actor !== 0) return null;
    const v = E.view(s, 0), single = (x) => x.id !== undefined && v.legal.filter((y) => y.id === x.id).length === 1;
    // A move Max's analyser rates as a mistake, asked exactly as the practice page asks it (real state before the
    // move, hidden cards re-dealt, cards seen so far): the page then offers "Undo and explain".
    const An = window.CUCoachAnalyzer;
    let a = weak ? v.legal.find((x) => single(x) && /^(mist|blun)$/.test(An.rateMove(T.game, v, v.legal, x, { state: JSON.parse(JSON.stringify(s)), seat: 0, seen: T.seen, samples: 12 }).grade)) : null;
    if (weak && !a) return { skip: true };
    a = a || H.recommend(T.game, v);
    return { idx: a.id === undefined ? -1 : v.hand.findIndex((c) => c.id === a.id), label: T.labelAction(a, v), single: single(a) };
  }, weak);
  if (!m || m.skip) return m;
  if (m.idx >= 0) {
    await page.locator("#practiceHand .coach-card").nth(m.idx).click();
    if (!m.single) await page.locator("#practiceOptions button", { hasText: m.label }).first().click();
  } else await page.locator("#practiceOptions button", { hasText: m.label }).first().click();
  return m;
}
const waitTurn = (page) => page.waitForFunction(() => { const s = CUTutorial.practice; return !s || s.phase === "end" || (s.actor === 0 && document.getElementById("undoBox").hidden); }, null, { timeout: 20000 });

async function walk(browser, w, h, tag) {
  const { ctx, page } = await context(browser, w, h);
  // 1. Empty dashboard: a friendly start, no wall of zeros.
  await page.goto(BASE + "/tutorial.html");
  await page.waitForSelector("#academy:not([hidden]) .ca-hero");
  check(tag + " empty dashboard greets the player", /Let’s get you started/.test(await text(page, "#academy")));
  check(tag + " empty dashboard shows no stats or mastery cards", !(await page.$("#academy .ca-stats, #academy .ca-mastery")));
  check(tag + " empty dashboard offers a warm-up", (await page.$$("#academy .ca-cta button")).length === 2);
  await shot(page, "empty-" + tag);
  // 2. Filled dashboard.
  await seed(page);
  await page.reload();
  await page.waitForSelector("#academy .ca-mastery");
  const cards = await page.$$eval(".ca-game", (els) => els.map((e) => ({ name: e.querySelector("h4").textContent, level: e.querySelector(".ca-level-chip").textContent, spark: !!e.querySelector(".ca-spark circle"), line: !!e.querySelector(".ca-spark polyline") })));
  check(tag + " one mastery card per analysed game", cards.length === 4, cards.map((c) => c.name + " " + c.level).join(", "));
  check(tag + " levels computed from XP and accuracy", cards.find((c) => c.name === "Durak")?.level === "Advanced" && cards.find((c) => c.name === "UNO")?.level === "Skilled" && cards.find((c) => c.name === "Hearts")?.level === "Learner");
  check(tag + " accuracy sparkline drawn", cards.filter((c) => c.line).length === 3 && cards.every((c) => c.spark));
  check(tag + " next level shows XP and accuracy needed", /Next: Expert/.test(await text(page, ".ca-game")) && /1600 XP/.test(await text(page, ".ca-game")) && /81% accuracy/.test(await text(page, ".ca-game")));
  const weak = await page.$$eval(".ca-weak-item", (els) => els.map((e) => e.querySelector("h4").textContent + " | " + e.querySelector(".ca-tip").textContent));
  check(tag + " top 3 weak spots with Max's tip", weak.length === 3 && /Saving your strongest cards/.test(weak[0]) && weak.every((x) => /Max’s tip:/.test(x)), weak[0]);
  check(tag + " stats: matches analysed and best game", /23/.test(await text(page, ".ca-stats")) && /Durak/.test(await text(page, ".ca-stat-wide")));
  const links = await page.$$eval(".ca-review-link", (a) => a.map((x) => x.getAttribute("href")));
  check(tag + " review links only for reviews stored on this device", links.length === 2 && links[0] === "./review.html?id=rv-durak-1" && (await page.$$(".ca-review")).length === 3, links.join(" "));
  check(tag + " dashboard fits", !(await overflow(page)).length, (await overflow(page)).join("; "));
  await shot(page, "dashboard-" + tag);

  // 3. Practice plan → drills: one wrong answer, then right.
  await page.click(".ca-cta .primary");
  await page.waitForSelector("#planArea:not([hidden]) .ca-plan-card");
  const groups = await page.$$eval(".ca-plan-card h3", (h) => h.map((x) => x.textContent));
  check(tag + " plan follows the weak spots", groups.length === 3 && groups[0] === "Saving your strongest cards", groups.join(", "));
  check(tag + " plan says no coins are at stake", /never changes coins/.test(await text(page, ".ca-plan-head")));
  check(tag + " plan fits", !(await overflow(page)).length, (await overflow(page)).join("; "));
  await shot(page, "plan-" + tag);
  await page.click(".ca-start");
  await page.waitForSelector("#drillArea:not([hidden]) #drillBody .coach-options button");
  const total = +(await text(page, "#drillLabel")).match(/of (\d+)/)[1];
  const good = await page.evaluate(() => {
    const labels = [...document.querySelectorAll("#drillBody .coach-options button")].map((b) => b.textContent);
    const d = CUCoachDrills.drills.find((d) => d.tag === "trump-waste" && d.options.every((o, i) => o.label === labels[i]));
    return d ? { good: Math.max(0, d.good), id: d.id, step: CUCoachDrills.STEPS[d.tag] } : null;
  });
  check(tag + " first drill is a real trump-waste drill", !!good, good?.id);
  const opts = page.locator("#drillBody .coach-options button");
  await opts.nth(good.good === 0 ? 1 : 0).click();
  const wrong = await text(page, "#drillSpeech");
  check(tag + " wrong answer: simpler re-explanation", /Let me say it more simply/.test(wrong) && wrong.includes(good.step), wrong);
  check(tag + " wrong answer does not finish the drill", await page.isDisabled("#drillNext"));
  await opts.nth(good.good).click();
  check(tag + " right answer praised and explained", /^Exactly!/.test(await text(page, "#drillSpeech")));
  check(tag + " needed help: one more similar example added", /one more like this/i.test(await text(page, "#drillSpeech")) && new RegExp("of " + (total + 1)).test(await text(page, "#drillLabel")));
  const done = await page.evaluate((id) => CUMastery.read().l.done.includes(id), good.id);
  check(tag + " finished drill saved with CUMastery.lessonDone", done);
  await shot(page, "drill-right-" + tag);
  await page.click("#drillNext");
  check(tag + " extra example comes next", (await text(page, "#drillTitle")) === "One more like this");
  check(tag + " drill fits", !(await overflow(page)).length, (await overflow(page)).join("; "));
  await page.click("#drillActions button:has-text('End practice')");
  check(tag + " summary: no coins at stake", /Coins at stake/.test(await text(page, "#drillBody")) && (await text(page, "#drillTitle")) === "Well done!");
  const coins = await page.evaluate(() => JSON.parse(localStorage.getItem("cu-profile")).coins);
  check(tag + " practice gave no coins", coins === undefined || coins === 0, String(coins));
  await page.click("#drillActions .primary");
  await page.waitForSelector("#academy:not([hidden]) .ca-mastery");
  check(tag + " back on the dashboard, drill counted", /1/.test(await text(page, ".ca-stats .ca-stat:last-child")));

  // 4. Adaptive lesson: a wrong exercise answer gets a simpler explanation, then a similar extra example.
  await page.evaluate(() => CUTutorial.open("durak-throw", "lesson"));
  for (let i = 0; i < 4; i++) await page.click("#lessonActions .primary");
  await page.waitForSelector("#lessonBody .coach-options button");
  const ex = await page.evaluate(() => Math.max(0, CUCoachLessons.exercises["durak-throw"][0].good));
  const lopts = page.locator("#lessonBody .coach-options button");
  await lopts.nth(ex === 0 ? 1 : 0).click();
  check(tag + " lesson: wrong answer re-explained simply", /Let me say it more simply|Here is the answer/.test(await text(page, "#speech")), await text(page, "#speech"));
  await lopts.nth(ex).click();
  const nextLabel = await text(page, "#lessonActions .primary");
  check(tag + " lesson: an extra similar example before moving on", nextLabel === "One more example", nextLabel);
  await page.click("#lessonActions .primary");
  check(tag + " lesson: extra example shown", (await text(page, "#stepTitle")) === "One more like this" && (await page.$$("#lessonBody .coach-options button")).length >= 2);
  await shot(page, "lesson-extra-" + tag);

  // 5. Free practice match: layered hint, then "Undo and explain" after a weak move.
  await seed(page, { coach: { seen: ["durak-throw", "blackjack"], completed: [], practiced: [], guidedWins: ["durak-throw", "blackjack"] } });
  await page.goto(BASE + "/tutorial.html");
  await page.waitForSelector("#academy .ca-mastery");
  await page.evaluate(() => CUTutorial.catalog());
  await page.click("#catalogGrid button:has-text('Durak · Throw-in')");
  await page.waitForSelector("#practiceArea:not([hidden])");
  check(tag + " practice shows Max's strength", /^Max plays: (Casual|Normal|Expert)$/.test(await text(page, "#botLevel")), await text(page, "#botLevel"));
  check(tag + " Advanced Durak player starts against Expert", (await text(page, "#botLevel")) === "Max plays: Expert");
  await waitTurn(page);
  const hints = [];
  const marked = [];
  for (let i = 0; i < 3; i++) { await page.click("#hintBtn"); hints.push(await text(page, "#practiceSpeech")); marked.push(!!(await page.$("#practiceHand .coach-card.hint, #practiceOptions button.correct"))); }
  check(tag + " hint 1 is a nudge without marking the card", /^Hint 1 of 3:/.test(hints[0]) && !marked[0], hints[0]);
  check(tag + " hints 2 and 3 mark the card", marked[1] && marked[2]);
  check(tag + " hint 2 highlights the card", /^Hint 2 of 3:/.test(hints[1]), hints[1]);
  check(tag + " hint 3 explains why", /^Hint 3 of 3:/.test(hints[2]), hints[2]);
  await shot(page, "practice-hint-" + tag);
  let undone = false;
  for (let turn = 0; turn < 80 && !undone; turn++) {
    await waitTurn(page);
    if (await page.evaluate(() => !CUTutorial.practice || CUTutorial.practice.phase === "end")) {
      await page.click("#restartPractice");
      continue;
    }
    const tryWeak = await playerMove(page, true);
    if (tryWeak && !tryWeak.skip) {
      const handBefore = tryWeak;
      await page.waitForSelector("#undoBox:not([hidden])", { timeout: 4000 });
      check(tag + " weak move: Max offers Undo and explain", /Max noticed a weaker move/.test(await text(page, "#undoText")));
      const rev = await page.evaluate(() => CUTutorial.practice.rev);
      await page.waitForTimeout(700);
      check(tag + " bots wait while the offer is open", (await page.evaluate(() => CUTutorial.practice.rev)) === rev);
      check(tag + " undo box fits", !(await overflow(page)).length, (await overflow(page)).join("; "));
      await shot(page, "practice-undo-" + tag);
      await page.click("#undoBtn");
      const said = await text(page, "#practiceSpeech");
      check(tag + " undo takes the move back and explains a better one", /^Move taken back\./.test(said) && /A better move here:/.test(said), said);
      check(tag + " the move is back in the hand", await page.evaluate(() => CUTutorial.practice.actor === 0) && !!handBefore);
      check(tag + " the better move is highlighted", !!(await page.$("#practiceHand .coach-card.hint, #practiceOptions button.correct")));
      undone = true;
    } else if (tryWeak && tryWeak.skip) await playerMove(page, false);
  }
  check(tag + " found a weak move to undo", undone);

  // 6. Bot strength adapts to results and the state persists.
  await page.evaluate(() => CUTutorial.catalog());
  await page.click("#catalogGrid button:has-text('Blackjack')");
  await page.waitForSelector("#practiceArea:not([hidden])");
  const lv0 = await text(page, "#botLevel");
  let ended = false;
  for (let i = 0; i < 40 && !ended; i++) {
    await waitTurn(page);
    ended = await page.evaluate(() => CUTutorial.practice.phase === "end");
    if (!ended) await playerMove(page, false);
  }
  await page.waitForFunction(() => /Next match: Max/.test(document.getElementById("practiceSpeech").textContent + document.getElementById("practiceStatus").textContent + document.getElementById("practiceResult").textContent));
  const note = await page.evaluate(() => document.getElementById("practiceStatus").textContent + " " + document.getElementById("practiceResult").textContent + " " + document.getElementById("practiceSpeech").textContent);
  const adapt = await page.evaluate(() => JSON.parse(localStorage.getItem("cu-coach-adapt-v1")));
  check(tag + " match result stored in the adaptive state", /^[WLD]$/.test(adapt?.g?.blackjack?.r || ""), JSON.stringify(adapt?.g?.blackjack));
  await page.click("#restartPractice");
  const lv1 = await text(page, "#botLevel");
  const r = adapt.g.blackjack.r, expect = r === "W" ? lv0 : r === "L" ? "Max plays: Casual" : lv0;
  check(tag + " bot level follows the result", lv1 === expect && /Next match: Max/.test(note), `${lv0} → ${r} → ${lv1}`);
  // Two more wins push Max up; a loss brings him down (results recorded the same way endPractice does).
  await page.evaluate(() => { const st = CUCoachAdapt.read(); CUCoachAdapt.result(st, "blackjack", "W"); CUCoachAdapt.result(st, "blackjack", "W"); CUCoachAdapt.write(st); });
  await page.goto(BASE + "/tutorial.html");
  await page.waitForSelector("#academy .ca-mastery");
  await page.evaluate(() => CUTutorial.catalog());
  await page.click("#catalogGrid button:has-text('Blackjack')");
  check(tag + " after a reload, two wins in a row make Max stronger", (await text(page, "#botLevel")) === "Max plays: Expert", await text(page, "#botLevel"));
  await page.evaluate(() => { const st = CUCoachAdapt.read(); CUCoachAdapt.result(st, "blackjack", "L"); CUCoachAdapt.result(st, "blackjack", "L"); CUCoachAdapt.result(st, "blackjack", "L"); CUCoachAdapt.write(st); });
  await page.click("#restartPractice");
  check(tag + " after losses Max plays easier, never below Casual", (await text(page, "#botLevel")) === "Max plays: Casual");
  const kept = await page.evaluate(() => ({ done: CUMastery.read().l.done.length, adapt: !!localStorage.getItem("cu-coach-adapt-v1") }));
  check(tag + " drills done and adaptive state persist after reload", kept.done >= 1 && kept.adapt);
  // 7. Deep link to the plan.
  await page.goto(BASE + "/tutorial.html#plan");
  check(tag + " #plan opens the practice plan", await page.isVisible("#planArea .ca-plan-head"));
  check(tag + " no page errors", !page.errors.length, page.errors.join(" | "));
  await ctx.close();
}

async function langs(browser) {
  for (const lang of ["ru", "cs", "de"]) {
    for (const [w, h, tag] of [[390, 844, "phone"], [1366, 900, "desk"]]) {
      const { ctx, page } = await context(browser, w, h, lang);
      await page.goto(BASE + "/tutorial.html");
      await page.waitForSelector("#academy .ca-hero");
      const emptyText = await text(page, "#academy");
      check(`${lang} ${tag} empty dashboard translated`, !/Let’s get you started/.test(emptyText), emptyText.slice(0, 60));
      check(`${lang} ${tag} empty dashboard fits`, !(await overflow(page)).length, (await overflow(page)).join("; "));
      await seed(page, { coach: { seen: ["durak-throw"], completed: [], practiced: [], guidedWins: ["durak-throw"] } });
      await page.goto(BASE + "/tutorial.html");
      await page.waitForSelector("#academy .ca-mastery");
      await page.waitForTimeout(300);
      const dash = await text(page, "#academy");
      check(`${lang} ${tag} dashboard translated`, !/Your top 3 weak spots|Mastery by game|Max’s tip/.test(dash), dash.slice(0, 80));
      check(`${lang} ${tag} dashboard fits`, !(await overflow(page)).length, (await overflow(page)).join("; "));
      await shot(page, `dashboard-${lang}-${tag}`);
      await page.click(".ca-cta .primary");
      await page.waitForSelector("#planArea .ca-plan-card");
      await page.waitForTimeout(200);
      check(`${lang} ${tag} plan translated`, !/Practice plan from Max|All skills/.test(await text(page, "#planArea")));
      check(`${lang} ${tag} plan fits`, !(await overflow(page)).length, (await overflow(page)).join("; "));
      await page.click(".ca-start");
      await page.waitForSelector("#drillBody .coach-options button");
      // Answer until the drill is solved: the first try may be right or wrong.
      const btns = page.locator("#drillBody .coach-options button");
      for (let i = 0, n = await btns.count(); i < n && (await page.isDisabled("#drillNext")); i++) {
        if (!(await btns.nth(i).isDisabled())) await btns.nth(i).click();
      }
      await page.waitForTimeout(200);
      const sp = await text(page, "#drillSpeech");
      check(`${lang} ${tag} drill speech translated`, !/^(Exactly|That move)/.test(sp), sp.slice(0, 70));
      check(`${lang} ${tag} drill fits`, !(await overflow(page)).length, (await overflow(page)).join("; "));
      await shot(page, `drill-${lang}-${tag}`);
      await page.evaluate(() => CUTutorial.catalog());
      await page.click("#catalogGrid button >> nth=1");
      await page.waitForSelector("#practiceArea:not([hidden])");
      await waitTurn(page);
      await page.click("#hintBtn");
      await page.waitForTimeout(200);
      check(`${lang} ${tag} practice hint translated`, !/^Hint 1 of 3/.test(await text(page, "#practiceSpeech")) && !/^Max plays/.test(await text(page, "#botLevel")));
      check(`${lang} ${tag} practice fits`, !(await overflow(page)).length, (await overflow(page)).join("; "));
      check(`${lang} ${tag} no page errors`, !page.errors.length, page.errors.join(" | "));
      await ctx.close();
    }
  }
}

(async () => {
  const browser = await chromium.launch();
  try {
    await walk(browser, 390, 844, "phone");
    await walk(browser, 1366, 900, "desk");
    if (!process.env.SKIP_LANGS) await langs(browser);
  } catch (e) {
    check("walkthrough ran to the end", false, e.stack.split("\n").slice(0, 3).join(" "));
  }
  await browser.close();
  const bad = results.filter((r) => !r.ok);
  console.log(`\n${results.length - bad.length}/${results.length} checks passed`);
  process.exitCode = bad.length ? 1 : 0;
})();

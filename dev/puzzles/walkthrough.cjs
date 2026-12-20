// Browser walkthrough of the daily puzzles page as a guest: solves today's puzzles through the real table
// (without hints, with hints, after a mistake), checks coins, statistics, streak, practice replays and that a
// puzzle never pays twice (also across two devices merged by the cloud save).
// Run with the site served: BASE=http://127.0.0.1:8080 node dev/puzzles/walkthrough.cjs
"use strict";
const path = require("path");
const { chromium } = require(path.join(__dirname, "../node_modules/playwright"));
const { S, BANK, myTurn, tap, tapSuggestion, solveByLine } = require("./drive.cjs");
const BASE = process.env.BASE || "http://127.0.0.1:8080";
const SHOTS = process.env.SHOTS || "";
const results = [];
function check(name, ok, info = "") {
  results.push({ name, ok });
  console.log((ok ? "PASS " : "FAIL ") + name + (info ? " — " + info : ""));
}
const today = new Date().toISOString().slice(0, 10);
const dayIndex = Math.round((Date.parse(today) - Date.parse(BANK.start)) / 86400000);
const LEVELS = ["beginner", "intermediate", "advanced", "expert"];

const coins = (page) => page.evaluate(() => CUEconomy.state().coins);
async function open(page, level, date = today) {
  await page.goto(BASE + "/puzzles.html");
  await page.waitForSelector("#pzHome:not([hidden])");
  await page.goto(BASE + "/puzzles.html#play=" + date + ":" + level);
  await page.waitForSelector("#pzPlay:not([hidden])");
}
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, serviceWorkers: "block" });
  // Offline like the other dev checks: only the local site loads (the account server and the
  // game's home address are blocked, so move-home.js keeps the page here).
  await ctx.route("**/*", (r) => { const u = r.request().url(); if (u.startsWith(BASE) && /\/account-config\.js(\?|$)/.test(u)) return r.fulfill({ status: 200, contentType: "application/javascript", body: 'window.CARD_UNIVERSE_API = {"url": "", "home": ""};' }); return u.startsWith(BASE) ? r.continue() : r.abort(); });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(BASE + "/puzzles.html");
  await page.waitForSelector("#pzToday .pz-level");
  check("home shows four puzzles for today", (await page.$$("#pzToday .pz-level")).length === 4);
  const day = BANK.days[dayIndex];

  // 1. Beginner without hints.
  const c0 = await coins(page);
  await open(page, "beginner");
  await solveByLine(page, day[0]);
  await page.waitForFunction(() => /\+20/.test(document.querySelector(".pz-reward-line")?.textContent || ""));
  const rec0 = await page.evaluate((d) => CUPuzzles.solved(CUEconomy.state(), d, "beginner"), today);
  check("beginner solved without hints pays 20 coins", (await coins(page)) === c0 + 20, `coins ${c0} → ${await coins(page)}`);
  check("solve recorded with no hints and one try", rec0 && rec0.h === 0 && rec0.t === 1, JSON.stringify(rec0));
  const ms = await page.evaluate(() => window.__cuPuzzle);
  check("today's beginner proves quickly in the browser", ms.solveMs < 1000, `${ms.solveMs.toFixed(0)} ms, ${ms.positions} positions`);
  if (SHOTS) await page.screenshot({ path: SHOTS + "/walk-solved-phone.png" });
  // Show the solution and step through it on the table.
  await page.click("#pzResult button:has-text('Show the solution')");
  check("solution steps are shown", (await page.$$("#pzSolution li")).length >= 2);

  // 2. The same puzzle again is practice: no coins.
  const c1 = await coins(page);
  await open(page, "beginner");
  check("a solved puzzle replays as practice", /Practice/.test(await page.textContent("#pzPlayMeta")));
  await solveByLine(page, day[0]);
  check("practice gives no coins", (await coins(page)) === c1);

  // 3. Intermediate with hints: follow Coach Max's suggestions.
  await open(page, "intermediate");
  for (let i = 0; i < 30 && (await myTurn(page)); i++) await tapSuggestion(page);
  await page.waitForSelector("#pzResult:not([hidden])");
  await page.waitForFunction(() => /\+30/.test(document.querySelector(".pz-reward-line")?.textContent || ""));
  const rec1 = await page.evaluate((d) => CUPuzzles.solved(CUEconomy.state(), d, "intermediate"), today);
  check("intermediate solved with Max's hints pays 30 and records 3 hints", (await coins(page)) === c1 + 30 && rec1.h === 3, JSON.stringify(rec1));

  // 4. Advanced: a losing first move is stopped, explained and taken back.
  const p2 = day[2];
  const sol = S.Solver(p2);
  const s0 = S.build(p2);
  const losing = sol.moves(s0).find((m) => !m.win);
  await open(page, "advanced");
  await myTurn(page);
  await tap(page, S.moveCode(s0, losing.a));
  await page.waitForSelector("#pzCoachActions button");
  const speech = await page.textContent("#pzSpeech");
  check("a losing move gets a plain explanation", speech.length > 40, speech.slice(0, 160));
  if (SHOTS) await page.screenshot({ path: SHOTS + "/walk-mistake-phone.png" });
  await page.click("#pzCoachActions button");
  check("try counter shows the second try", /2/.test(await page.textContent("#pzTries")));
  await solveByLine(page, p2);
  await page.waitForFunction(() => /\+45/.test(document.querySelector(".pz-reward-line")?.textContent || ""));
  const rec2 = await page.evaluate((d) => CUPuzzles.solved(CUEconomy.state(), d, "advanced"), today);
  check("advanced solved on the second try", rec2 && rec2.t === 2 && rec2.h === 0, JSON.stringify(rec2));

  // 5. Claims are idempotent.
  const c2 = await coins(page);
  const again = await page.evaluate((d) => CUPuzzles.submit({ date: d, level: "beginner", h: 0, t: 1, ms: 5000 }), today);
  const local = await page.evaluate((d) => CUEconomy.claimRewardLocal({ type: "puzzle", date: d, level: "advanced", h: 0, t: 1, ms: 5000 }), today);
  check("claiming a solved puzzle again fails and pays nothing", !again.ok && !local.ok && (await coins(page)) === c2);
  const old = await page.evaluate(() => CUEconomy.claimRewardLocal({ type: "puzzle", date: "2026-01-01", level: "expert", h: 0, t: 1, ms: 5000 }));
  const bad = await page.evaluate((d) => CUEconomy.claimRewardLocal({ type: "puzzle", date: d, level: "expert", h: 9, t: 1, ms: 5000 }), today);
  check("only today's puzzles pay, with valid data", !old.ok && !bad.ok && (await coins(page)) === c2);

  // 6. Two devices paid the same puzzle before syncing: the merged save pays it once.
  const merged = await page.evaluate((d) => {
    const E = CUEconomy,
      base = E.state();
    delete base.puzzles.days[d].e;
    const claimOn = (s) => {
      localStorage.setItem(E.KEY, JSON.stringify(s));
      const r = E.claimRewardLocal({ type: "puzzle", date: d, level: "expert", h: 0, t: 1, ms: 9000 });
      return { r, s: E.state() };
    };
    const A = claimOn(JSON.parse(JSON.stringify(base)));
    const B = claimOn(JSON.parse(JSON.stringify(base)));
    const item = (s) => [{ k: E.KEY, v: JSON.stringify(s) }];
    const out = CUCloud._merge3(JSON.stringify(item(base)), item(A.s), item(B.s));
    const m = JSON.parse(out.find((x) => x.k === E.KEY).v);
    localStorage.setItem(E.KEY, JSON.stringify(base));
    return { a: A.r.ok, b: B.r.ok, base: base.coins, merged: m.coins, solve: [base.achievements.counts.puzzleSolve, m.achievements.counts.puzzleSolve], exp: m.puzzles.days[d].e };
  }, today);
  check("expert paid on two devices is paid once after the merge", merged.a && merged.b && merged.merged === merged.base + 60 && merged.solve[1] === merged.solve[0] + 1 && !!merged.exp, JSON.stringify(merged));

  // 7. Home: statistics, streak and calendar.
  await page.goto(BASE + "/puzzles.html");
  await page.waitForSelector("#pzToday .pz-level");
  const streak = await page.textContent("#pzStreak");
  check("streak shows one day", /1/.test(streak), streak);
  const stats = await page.evaluate(() => CUPuzzles.stats(CUEconomy.state()));
  check("statistics count three solves, two clean", stats.solved === 3 && stats.clean === 2 && stats.current === 1, JSON.stringify(stats));
  check("calendar shows the last 30 days", (await page.$$("#pzCal button")).length === 30);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  await page.click(`#pzCal button[data-date="${yesterday}"]`);
  await page.waitForSelector("#pzDay button");
  check("a past day opens with practice buttons", (await page.$$("#pzDay button")).length === 4);
  check("no page errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

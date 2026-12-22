// Replays from games outside the Arena, in the browser (Playwright). Serve the repo first
// (BASE, default http://127.0.0.1:8080). Usage: node dev/replays-check.cjs [solo|nearby ...]
//  solo   - party.html with bots: play to the end, save the replay, watch it in replay.html,
//           mark a moment, open the share link with no internet and save it there
//  nearby - two phones with no internet: host and guest finish a game and both save it
"use strict";
const path = require("path");
const { chromium, newPage, sleep, waitFor, BASE, OUT } = require("./lib");
const want = process.argv.slice(2);
const run = (k) => !want.length || want.includes(k);
let failures = 0;
const ok = (name, cond, extra = "") => { if (!cond) failures++; console.log(cond ? "PASS" : "FAIL", name, extra); };
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 };
const desk = { viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 };
const noCoach = () => { try { const c = JSON.parse(localStorage.getItem("cu-profile") || "{}"); c.coach = { seen: ["hearts", "durak-throw", "durak", "classic", "mercy", "eights", "fish", "blackjack", "nine", "war", "cheat", "president", "spades", "rummy"], completed: [], practiced: [], guidedWins: [] }; localStorage.setItem("cu-profile", JSON.stringify(c)); } catch (e) {} };
const screen = (p) => p.evaluate(() => document.querySelector(".party-app")?.dataset.screen || "");
const step = (p) => p.evaluate(() => {
  // Bots think for a second like people do; the check only needs the moves.
  if (window.CUBots && !window.CUBots.__fast) { window.CUBots.think = () => 30; window.CUBots.reaction = () => 60; window.CUBots.__fast = 1; }
  document.querySelector("dialog.cu-coach-offer[open] .cu-coach-secondary")?.click();
  const vis = (e) => e && !e.disabled && (e.offsetParent !== null || e.closest("dialog[open]"));
  const pick = (a) => a[(Math.random() * a.length) | 0];
  for (const s of ["#choices button", "#friendHand button.legal, #actions button"]) {
    const c = [...document.querySelectorAll(s)].filter(vis);
    if (c.length) return pick(c).click();
  }
}).catch(() => {});

async function playSolo(p, game) {
  await p.goto(BASE + "/party.html?game=" + game + "&solo=1");
  await p.waitForSelector("#directStart", { state: "visible" });
  await p.click("#directStart");
  await sleep(800);
  const t = Date.now();
  while (Date.now() - t < 300000) { await step(p); await sleep(60); if (!(await p.evaluate(() => document.querySelector("#result")?.hidden ?? true))) break; }
  console.log("   played for", Math.round((Date.now() - t) / 1000) + "s");
  await sleep(600);
}

async function solo(browser, label, opts, game) {
  const p = await newPage(browser, "replay-" + label, opts);
  await p.addInitScript(noCoach);
  await playSolo(p, game);
  ok(`${label} ${game}: match played to the end`, !(await p.evaluate(() => document.querySelector("#result")?.hidden ?? true)));
  const box = await p.evaluate(() => { const b = document.getElementById("cuReplaySave"); return b && !b.hidden ? b.innerText : ""; });
  ok(`${label} ${game}: result screen offers to save the replay`, /replay|Comeback/i.test(box), JSON.stringify(box));
  const last = await p.evaluate(() => { const l = window.CUReplays?.last; return l ? { moves: l.moves.length, kind: l.kind, hash: !!l.hash, mode: l.mode } : null; });
  ok(`${label} ${game}: the game was recorded`, last && last.moves > 5 && last.mode === "solo", JSON.stringify(last));
  await p.screenshot({ path: path.join(OUT, `replay-${game}-${label}-result.png`), fullPage: true });
  await p.click("#cuReplaySave button");
  await sleep(300);
  const id = await p.evaluate(() => window.CUReplays.list()[0]?.id);
  ok(`${label} ${game}: saved on this device`, !!id);
  await p.goto(BASE + "/replay.html?local=" + encodeURIComponent(id));
  await waitFor(() => p.evaluate(() => !document.getElementById("rpViewer").hidden), 10000).catch(() => {});
  const v = await p.evaluate(() => ({ ver: document.getElementById("rpVerified")?.textContent || "", step: document.getElementById("rpStep")?.textContent || "", status: document.getElementById("rpStatus")?.textContent || "" }));
  ok(`${label} ${game}: replay opens and checks out`, /verified|checked|✓/i.test(v.ver), JSON.stringify(v));
  await p.screenshot({ path: path.join(OUT, `replay-${game}-${label}-viewer.png`), fullPage: true });
  // Step to the middle, mark the moment, make a share link.
  const btns = await p.evaluate(() => [...document.querySelectorAll("button")].filter((b) => b.offsetParent).map((b) => b.textContent.trim()));
  console.log("   buttons:", btns.join(" | "));
  const marked = await p.evaluate(() => { const b = [...document.querySelectorAll("button")].find((b) => /Mark this moment/.test(b.textContent)); if (!b) return false; b.click(); return true; });
  ok(`${label} ${game}: mark this moment`, marked);
  await sleep(200);
  const link = await p.evaluate(() => { const r = window.CUReplays.list()[0]; return window.CUReplays.link(window.CUReplays.forShare(r)); });
  ok(`${label} ${game}: share link fits in a URL`, link && link.length < 60000, link ? link.length + " chars" : "");
  // A friend with no internet opens the link.
  const f = await newPage(browser, "friend-" + label, opts);
  // The app was opened once before (the service worker keeps it for offline use), then the internet goes away.
  await f.goto(BASE + "/party.html");
  await f.evaluate(() => navigator.serviceWorker.ready);
  await f.reload();
  ok(`${label}: app kept for offline use`, await f.evaluate(() => !!navigator.serviceWorker.controller));
  await f.context().setOffline(true);
  await f.goto(link.replace(/^https?:\/\/[^/]+/, BASE)).catch((e) => console.log("   offline open:", e.message));
  await waitFor(() => f.evaluate(() => !document.getElementById("rpViewer").hidden), 10000).catch(() => {});
  const fv = await f.evaluate(() => ({ ver: document.getElementById("rpVerified")?.textContent || "", status: document.getElementById("rpStatus")?.textContent || "", hidden: document.getElementById("rpViewer").hidden })).catch((e) => ({ err: e.message }));
  ok(`${label} ${game}: friend opens the link`, fv && !fv.hidden && /verified|checked|✓/i.test(fv.ver), JSON.stringify(fv));
  await f.screenshot({ path: path.join(OUT, `replay-${game}-${label}-link.png`), fullPage: true }).catch(() => {});
  const saved = await f.evaluate(() => { const b = [...document.querySelectorAll("button")].find((b) => /Save to my replays/.test(b.textContent)); if (!b) return false; b.click(); return window.CUReplays.list().length; }).catch(() => 0);
  ok(`${label} ${game}: friend saves it`, saved >= 1);
  ok(`${label} ${game}: no page errors`, !p.errors.length && !f.errors.length, [...p.errors, ...f.errors].slice(0, 4).join(" ; "));
  await f.context().close();
  await p.context().close();
}

// Nearby play with no internet: the app opens from the offline copy, then the phones connect by codes only.
async function openOffline(browser, label) {
  const p = await newPage(browser, label, phone);
  await p.addInitScript(noCoach);
  p.on("dialog", (d) => d.accept());
  await p.goto(BASE + "/party.html");
  await p.evaluate(() => navigator.serviceWorker.ready);
  await sleep(800);
  await p.context().setOffline(true);
  await p.reload();
  await p.waitForSelector("#nearby");
  p.offlineLoad = await p.evaluate(() => !navigator.onLine);
  // Chromium's offline switch also blocks WebRTC between pages on one machine; outside addresses stay blocked by the route.
  await p.context().setOffline(false);
  return p;
}
const code = (p) => p.$eval("dialog.nearby-dialog canvas.nearby-qr", (c) => c.dataset.code).catch(() => null);
async function paste(p, text) {
  await p.evaluate(() => (document.querySelector("dialog.nearby-dialog details.nearby-paste").open = true));
  await p.fill("dialog.nearby-dialog details.nearby-paste textarea", text);
  await p.click("dialog.nearby-dialog details.nearby-paste button");
}
const clickButton = (p, re) => p.evaluate((src) => { const b = [...document.querySelectorAll("dialog.nearby-dialog button")].find((x) => new RegExp(src, "i").test(x.textContent)); if (b) b.click(); return !!b; }, re);

async function nearby(browser) {
  const host = await openOffline(browser, "host"), guest = await openOffline(browser, "guest");
  ok("nearby: both phones open the app with no internet", host.offlineLoad && guest.offlineLoad);
  await host.fill("#name", "Hosty");
  await host.click("#nearby");
  await host.click("#nearbyHost");
  const invite = await waitFor(() => code(host), 10000);
  await guest.fill("#name", "Gina");
  await guest.click("#nearby");
  await guest.click("#nearbyJoin");
  await waitFor(() => guest.$("dialog.nearby-dialog details.nearby-paste"), 5000);
  await paste(guest, invite);
  const reply = await waitFor(() => code(guest), 15000);
  await clickButton(host, "Scan their code");
  await sleep(300);
  await paste(host, reply);
  await waitFor(() => host.$("dialog.nearby-dialog .nearby-ok"), 20000);
  await clickButton(host, "^Done");
  await waitFor(async () => (await screen(guest)) === "waiting", 15000);
  await host.click("#votePick");
  await waitFor(() => host.$eval("#openChooser", (e) => !e.disabled), 8000);
  await host.click("#openChooser");
  await waitFor(async () => (await screen(guest)) === "select", 8000);
  const tiles = await host.$$eval("#library .game-tile", (els) => els.map((e) => e.dataset.game));
  const pick = tiles.includes("eights") ? "eights" : tiles.includes("crazy8") ? "crazy8" : tiles[0];
  for (const p of [host, guest]) { await p.click(`#library .game-tile[data-game="${pick}"]`); await sleep(300); }
  const started = await waitFor(async () => (await screen(guest)) === "match" && (await screen(host)) === "match", 15000).catch(() => false);
  ok("nearby: the match starts on both phones", !!started, pick);
  const t = Date.now();
  while (Date.now() - t < 240000) {
    for (const p of [host, guest]) await step(p);
    await sleep(80);
    if ((await screen(host)) === "end" && (await screen(guest)) === "end") break;
  }
  await sleep(1500);
  ok("nearby: game finished on both phones", (await screen(host)) === "end" && (await screen(guest)) === "end");
  const boxes = await Promise.all([host, guest].map((p) => p.evaluate(() => { const b = document.getElementById("cuReplaySave"); return b && !b.hidden ? b.innerText : ""; })));
  ok("nearby: both phones offer to save the replay", boxes.every((b) => /replay/i.test(b)), JSON.stringify(boxes));
  await host.screenshot({ path: path.join(OUT, "replay-nearby-host.png"), fullPage: true });
  await guest.screenshot({ path: path.join(OUT, "replay-nearby-guest.png"), fullPage: true });
  for (const p of [host, guest]) await p.click("#cuReplaySave button").catch(() => {});
  await sleep(300);
  const recs = await Promise.all([host, guest].map((p) => p.evaluate(() => { const r = window.CUReplays.list()[0]; return r ? { id: r.id, mode: r.mode, seat: r.seat, moves: r.moves.length, names: r.names } : null; })));
  ok("nearby: both saved it as a nearby game, each from their own seat", recs.every((r) => r && r.mode === "nearby") && recs[0].seat !== recs[1].seat && recs[0].moves === recs[1].moves, JSON.stringify(recs));
  // The guest watches it with no internet at all.
  await guest.context().setOffline(true);
  await guest.goto(BASE + "/replay.html?local=" + encodeURIComponent(recs[1].id)).catch(() => {});
  await waitFor(() => guest.evaluate(() => !document.getElementById("rpViewer").hidden), 10000).catch(() => {});
  const v = await guest.evaluate(() => ({ ver: document.getElementById("rpVerified")?.textContent || "", mode: document.getElementById("rpMode")?.textContent || "" }));
  ok("nearby: guest watches it offline and it checks out", /Verified/.test(v.ver) && /Nearby/.test(v.mode), JSON.stringify(v));
  await guest.screenshot({ path: path.join(OUT, "replay-nearby-viewer.png"), fullPage: true });
  ok("nearby: no page errors", !host.errors.length && !guest.errors.length, [...host.errors, ...guest.errors].slice(0, 4).join(" ; "));
  await host.context().close();
  await guest.context().close();
}

(async () => {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  try {
    if (run("solo")) {
      await solo(browser, "phone", phone, "eights");
      await solo(browser, "desk", desk, "classic");
    }
    if (run("nearby")) await nearby(browser);
  } finally { await browser.close(); }
  console.log(failures ? failures + " FAILED" : "ALL PASS");
  process.exit(failures ? 1 : 0);
})();

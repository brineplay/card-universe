// 7.4 custom games in the browser (Playwright). Serve the repo (BASE, default http://127.0.0.1:8080) and run
// dev/peer-server.cjs (port 9000) first. Usage: node dev/custom-e2e.cjs [editor|shared|library|solo|party|timer|lang ...]
// SHOTS=<dir> keeps screenshots (default dev/out).
//  editor  - custom.html on a phone: make a game, see a rules error, fix it, save, rename, copy, delete, share dialog
//  shared  - a friend opens a share link: rules shown, Save, Edit a copy; a broken link explains itself
//  library - the library's custom games panel lists saved games and opens the editor
//  solo    - each of the six base games with house rules, played with bots from the editor to the result:
//            the custom strip shows, the result pays the flat custom reward and nothing else is recorded
//  party   - an online room: the host picks a custom game from the Custom filter (share code), a guest joins,
//            a bot fills the third seat, the game is played to the end on both devices; championships refuse it
//  timer   - a custom turn timer counts down and plays a move for a player who waits too long
//  lang    - the editor and a custom match in ru, uk and de: no English left in the new screens
"use strict";
const fs = require("fs"),
  path = require("path");
const { chromium, newPage, sleep, waitFor, BASE, OUT } = require("./lib");
const C = require(path.join(__dirname, "..", "custom-rules.js"));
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
const quiet = () => {
  try {
    const c = JSON.parse(localStorage.getItem("cu-profile") || "{}");
    c.coach = { seen: ["durak", "eights", "classic", "hearts", "gin", "race", "speed"], completed: [], practiced: [], guidedWins: [] };
    localStorage.setItem("cu-profile", JSON.stringify(c));
  } catch (e) {}
};
async function setSelect(p, sel, value) {
  await p.evaluate(
    ([sel, value]) => {
      const s = document.querySelector(sel);
      s.value = String(value);
      s.dispatchEvent(new Event("change", { bubbles: true }));
    },
    [sel, value]
  );
}
// Editor selects hold the index of the value in the option's list.
const optIndex = (base, key, value) => {
  const o = [...C.COMMON, ...C.optionsOf(base)].find((x) => x.key === key);
  return C.valuesOf(base, o).indexOf(value);
};
const setOpt = (p, base, key, value) => setSelect(p, `#cxForm select[data-key="${key}"]`, optIndex(base, key, value));
const getOpt = async (p, base, key) => {
  const o = [...C.COMMON, ...C.optionsOf(base)].find((x) => x.key === key);
  return C.valuesOf(base, o)[+(await p.$eval(`#cxForm select[data-key="${key}"]`, (s) => s.value))];
};
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
// One move for whoever holds this page, in any of the six games: a dialog choice, a legal card, or an action.
const step = (p) =>
  p
    .evaluate(() => {
      const vis = (e) => e && !e.disabled && (e.offsetWidth || e.offsetHeight);
      const pick = (a) => a[(Math.random() * a.length) | 0];
      const ch = [...document.querySelectorAll("#choices button")].filter(vis).filter((b) => !/cancel/i.test(b.textContent));
      if (ch.length) return pick(ch).click(), 1;
      const c = [...document.querySelectorAll("#friendHand .legal")].filter(vis),
        a = [...document.querySelectorAll("#actions button")].filter(vis);
      if (c.length && (!a.length || Math.random() < 0.8)) return pick(c).click(), 1;
      if (a.length) return pick(a).click(), 1;
      const any = [...document.querySelectorAll(".party-app .legal")].filter(vis);
      if (any.length) return pick(any).click(), 1;
      return 0;
    })
    .catch(() => 0);
const screen = (p) => p.$eval(".party-app", (e) => e.dataset.screen).catch(() => "");
const coins = (p) => p.evaluate(() => CUEconomy.read().coins);

async function editor(browser) {
  const p = await newPage(browser, "editor", phone);
  await p.addInitScript(quiet);
  await p.goto(BASE + "/custom.html");
  await p.waitForSelector("#cxBases .cx-base");
  ok("editor: six base games to start from", (await p.$$("#cxBases .cx-base")).length === 6);
  ok("editor: empty list says so", /No custom games yet/.test(await p.textContent("#cxList")));
  ok("editor: home fits a phone", (await overflow(p)) <= 0);
  await p.screenshot({ path: path.join(SHOTS, "custom-home-phone.png") });
  await p.click('#cxBases a[href="#new=durak"]');
  await p.waitForSelector("#cxEditor:not([hidden])");
  ok("editor: a new game is named after its base", /Durak/.test(await p.inputValue("#cxName")));
  ok("editor: every Durak option has a control", (await p.$$("#cxForm .cx-row")).length >= 7);
  await setOpt(p, "durak", "hand", 10);
  await sleep(200);
  const err = await p.textContent("#cxProblems");
  ok("editor: too many cards is an error with numbers", /6 players with 10 cards each need 60 cards, but the deck has 36/.test(err), err);
  ok("editor: play and share are off while the rules are broken", await p.$eval("#cxSolo", (b) => b.disabled && document.getElementById("cxShareBtn").disabled));
  await p.screenshot({ path: path.join(SHOTS, "custom-editor-error-phone.png") });
  await setOpt(p, "durak", "deck", 52);
  await setOpt(p, "durak", "max", 5);
  await sleep(200);
  ok("editor: the 52-card deck fixes it", !(await p.$("#cxProblems .cx-problem.bad")) && !(await p.$eval("#cxSolo", (b) => b.disabled)));
  await p.fill("#cxName", "Big durak");
  await p.click("#cxSave");
  await sleep(200);
  ok("editor: saved", /Saved to My custom games/.test(await p.textContent("#cxSaved")));
  const saved = await p.evaluate(() => CUCustom.list().map((x) => x.rules));
  ok("editor: the saved game keeps every rule", saved.length === 1 && saved[0].name === "Big durak" && saved[0].hand === 10 && saved[0].deck === 52 && saved[0].max === 5, JSON.stringify(saved));
  ok("editor: stored in cu-profile.customGames", await p.evaluate(() => Array.isArray(JSON.parse(localStorage.getItem("cu-profile")).customGames)));
  // share dialog
  await p.click("#cxShareBtn");
  await p.waitForSelector("#cxShare[open]");
  const link = await p.inputValue("#cxLink"),
    short = await p.inputValue("#cxShort");
  ok("share: link and code", /custom\.html#play=D1/.test(link) && /^D1[0-9A-Z-]+$/.test(short), link + " " + short);
  ok("share: the link decodes to the same rules", JSON.stringify(C.decode(link)) === JSON.stringify(C.normalize(saved[0])));
  ok("share: a QR code is drawn", await p.$eval("#cxQR", (c) => c.toDataURL().length > 2000));
  await p.screenshot({ path: path.join(SHOTS, "custom-share-phone.png") });
  await p.click("#cxShareClose");
  // leave with unsaved changes asks first
  await p.click('#cxForm .cx-row[data-key="transfer"] .cx-switch');
  ok("editor: a switch turns a rule on", (await p.getAttribute('#cxForm .cx-row[data-key="transfer"] .cx-switch', "aria-checked")) === "true");
  await p.click("#cxDone");
  ok("editor: unsaved changes ask before leaving", await p.$eval("#cxAsk", (d) => d.open && /Leave without saving/.test(d.textContent)));
  await p.click("#cxAskOk");
  await p.waitForSelector("#cxHome:not([hidden])");
  // list actions
  ok("list: the game is listed with its summary", /Big durak/.test(await p.textContent("#cxList")) && /Starting hand: 10 cards/.test(await p.textContent("#cxList")));
  await p.click('#cxList button:has-text("Rename")');
  await p.fill("#cxAskInput", "Huge durak");
  await p.click("#cxAskOk");
  await sleep(150);
  ok("list: renamed", /Huge durak/.test(await p.textContent("#cxList")));
  await p.click('#cxList button:has-text("Copy")');
  await sleep(150);
  ok("list: copied", (await p.$$("#cxList .cx-item")).length === 2);
  await p.click('#cxList .cx-item >> nth=1 >> button:has-text("Delete")');
  ok("list: delete asks first", await p.$eval("#cxAsk", (d) => d.open));
  await p.click("#cxAskOk");
  await sleep(150);
  ok("list: deleted", (await p.$$("#cxList .cx-item")).length === 1);
  // the import box takes a code or a whole link
  await p.fill("#cxCode", "nonsense");
  await p.click('#cxImport button[type="submit"]');
  ok("import: a bad code explains itself", /doesn't work/.test(await p.textContent("#cxImportMsg")));
  await p.fill("#cxCode", BASE + "/custom.html#play=" + C.encode({ base: "hearts", name: "Moon", pass: "rotate", target: 50 }));
  await p.click('#cxImport button[type="submit"]');
  await p.waitForSelector("#cxShared:not([hidden])");
  ok("import: a pasted link opens the shared game", (await p.textContent("#cxSharedName")) === "Moon");
  ok("editor: no page errors", !p.errors.length, p.errors.slice(0, 3).join(" ; "));
  await p.context().close();
}

async function shared(browser) {
  const p = await newPage(browser, "shared", phone);
  await p.addInitScript(quiet);
  const rules = C.normalize({ base: "eights", name: "Jacks wild", wild: "J", skip: "Q", draw2: "2", stack: true, target: 100 });
  await p.goto(BASE + "/custom.html#play=" + C.encode(rules));
  await p.waitForSelector("#cxShared:not([hidden])");
  ok("shared: name and base", (await p.textContent("#cxSharedName")) === "Jacks wild" && /Crazy Eights · Custom game · Unranked/.test(await p.textContent("#cxSharedBase")));
  const dl = await p.textContent("#cxSharedRules");
  ok("shared: the rules are listed", /Wild card\s*J/.test(dl) && /Skip card\s*Q/.test(dl) && /Stack draw cards\s*On/.test(dl), dl.slice(0, 200));
  ok("shared: fits a phone", (await overflow(p)) <= 0);
  await p.screenshot({ path: path.join(SHOTS, "custom-shared-phone.png") });
  const solo = await p.$eval("#cxSharedSolo", (b) => b.disabled);
  ok("shared: play with bots is ready", !solo);
  await p.click("#cxSharedSave");
  ok("shared: saved", /Saved to My custom games/.test(await p.textContent("#cxSharedMsg")));
  await p.click("#cxSharedSave");
  ok("shared: saving twice says it is already there", /already in My custom games/.test(await p.textContent("#cxSharedMsg")));
  await p.click("#cxSharedEdit");
  await p.waitForSelector("#cxEditor:not([hidden])");
  ok("shared: Edit a copy opens the editor with the rules", (await getOpt(p, "eights", "wild")) === "J");
  await p.goto(BASE + "/custom.html#play=E1zzzz");
  await sleep(300);
  ok("shared: a broken link explains itself", /This link doesn't work/.test(await p.textContent("#cxSharedName")) && (await p.$eval("#cxSharedSolo", (b) => b.disabled)));
  ok("shared: no page errors", !p.errors.length, p.errors.slice(0, 3).join(" ; "));
  await p.context().close();
}

async function library(browser) {
  for (const [label, opts] of [
    ["phone", phone],
    ["desktop", desk],
  ]) {
    const p = await newPage(browser, "library-" + label, opts);
    await p.addInitScript(quiet);
    await p.goto(BASE + "/library.html");
    await p.waitForSelector("#cuCustomEntry h2");
    ok(label + ": library has the custom games panel", /Custom games/.test(await p.textContent("#cuCustomEntry")));
    await p.evaluate(() => {
      CUCustom.save({ base: "uno", name: "Stacky", stack: true });
      dispatchEvent(new Event("cu-custom-games"));
    });
    await sleep(200);
    ok(label + ": a saved game shows in the panel", /Stacky/.test(await p.textContent("#cuCustomEntry")));
    ok(label + ": library still fits", (await overflow(p)) <= 0);
    await p.locator("#cuCustomEntry").scrollIntoViewIfNeeded();
    await p.screenshot({ path: path.join(SHOTS, `custom-library-${label}.png`) });
    await p.click('#cuCustomEntry a.cu-custom-chip:has-text("Stacky")');
    await p.waitForSelector("#cxEditor:not([hidden])");
    ok(label + ": the chip opens the game in the editor", (await p.inputValue("#cxName")) === "Stacky");
    ok(label + ": no page errors", !p.errors.length, p.errors.slice(0, 3).join(" ; "));
    await p.context().close();
  }
}

const SOLO = [
  { base: "eights", name: "Short eights", hand: 3, wild: "J", skip: "Q", reverse: "K", draw2: "2", stack: true, deck: 54, jokerDraw: 4, draw: "until", max: 3 },
  { base: "uno", name: "Fast UNO", hand: 3, stack: true, sevenZero: true, max: 3 },
  { base: "durak", name: "Small durak", hand: 4, transfer: true, limit: "six", max: 3 },
  { base: "hearts", name: "Jack hearts", jack: true, pass: "left", min: 3, max: 3 },
  { base: "gin", name: "Quick gin", hand: 7, knock: 8, target: 50, boxes: false },
  { base: "speed", name: "Mini speed", hand: 3, stock: 10, side: 3, same: true },
];
async function solo(browser) {
  for (const raw of SOLO) {
    const r = C.normalize(raw);
    const p = await newPage(browser, "solo-" + r.base, phone);
    await p.addInitScript(quiet);
    await p.goto(BASE + "/custom.html");
    await p.evaluate((code) => CUCustom.save(CUCustom.decode(code)), C.encode(r));
    await p.goto(BASE + "/custom.html");
    await p.click('#cxList button:has-text("Play")');
    await p.waitForSelector("#directStart");
    await sleep(300);
    const hint = await p.textContent("#directHint");
    ok(r.base + ": solo setup names the custom game", /Custom game based on/.test(hint) && /Unranked/.test(hint), hint.slice(0, 90));
    const c0 = await coins(p),
      hist0 = await p.evaluate(() => CUEconomy.read().history.length);
    const prof = () => p.evaluate(() => (({ games, wins, seen, mastery }) => JSON.stringify({ games, wins, seen, mastery }))(JSON.parse(localStorage.getItem("cu-profile") || "{}")));
    const prof0 = await prof();
    await p.click("#directStart");
    await waitFor(async () => (await screen(p)) === "match", 15000);
    await sleep(300);
    const strip = await p.textContent("#cxStrip").catch(() => "");
    ok(r.base + ": the match shows Custom game · Unranked", /Custom game/.test(strip) && /Unranked/.test(strip), strip);
    ok(r.base + ": the title is the game's name", (await p.textContent("#gameTitle")).includes(r.name));
    const t0 = Date.now();
    while (Date.now() - t0 < 240000 && (await screen(p)) !== "end") {
      await step(p);
      await sleep(r.base === "speed" ? 40 : 70);
    }
    const ended = (await screen(p)) === "end";
    ok(r.base + ": played to the end", ended);
    if (!ended) await p.screenshot({ path: path.join(SHOTS, `custom-solo-stuck-${r.base}.png`) });
    await sleep(400);
    const c1 = await coins(p),
      hist = await p.evaluate(() => CUEconomy.read().history);
    const added = hist.slice(hist0);
    ok(r.base + ": pays the flat custom reward", c1 - c0 === 5, c0 + " -> " + c1);
    ok(r.base + ": records only a custom entry", added.length === 1 && added[0].kind === "custom", JSON.stringify(added));
    ok(r.base + ": profile games, wins and mastery are untouched", (await prof()) === prof0);
    if (r.base === "eights") await p.screenshot({ path: path.join(SHOTS, "custom-solo-end-phone.png") });
    ok(r.base + ": no page errors", !p.errors.length, p.errors.slice(0, 3).join(" ; "));
    await p.context().close();
  }
}

async function party(browser) {
  const host = await newPage(browser, "host", phone),
    guest = await newPage(browser, "guest", phone);
  for (const p of [host, guest]) await p.addInitScript(quiet);
  host.on("dialog", (d) => d.accept());
  const rules = C.normalize({ base: "eights", name: "Party eights", hand: 4, wild: "8", skip: "Q", reverse: "K", min: 3, max: 3 });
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
  await host.click("#openChooser");
  await host.click('#filters button:has-text("Custom"), button[aria-pressed]:has-text("Custom")');
  await sleep(300);
  ok("party: the Custom filter offers the editor and a code box", /New custom game/.test(await host.textContent("#library")) && !!(await host.$(".cx-party-import input")));
  await host.fill(".cx-party-import input", C.link(rules));
  await host.click('.cx-party-import button[type="submit"]');
  await sleep(400);
  ok("party: the pasted game is pinned as the choice", /Party eights/.test(await host.textContent("#library")));
  await host.screenshot({ path: path.join(SHOTS, "custom-party-picker-host.png") });
  // 2 players can't start a 3-player game
  ok("party: two people can't start a 3-player custom game", await host.$eval("#start", (b) => b.disabled));
  ok("party: the picker says who it is for", /This custom game is for 3 players/.test(await host.textContent("#libraryStatus, .party-app").catch(() => "")));
  // a bot fills the seat
  await host.click("#backLobby");
  await sleep(300);
  ok("party: the room's turn timer gives way to the custom game's", await host.$eval("#turnSeconds", (e) => e.disabled));
  await host.evaluate(() => {
    const r = document.getElementById("botCount");
    r.value = 1;
    r.dispatchEvent(new Event("input", { bubbles: true }));
    r.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await sleep(500);
  await host.click("#openChooser");
  await sleep(300);
  ok("party: the custom game stays chosen", /Party eights/.test(await host.textContent("#library")));
  await host.click("#start");
  await waitFor(async () => (await screen(guest)) === "match", 20000);
  await sleep(500);
  ok("party: both see the custom name", (await guest.textContent("#gameTitle")).includes("Party eights") && (await host.textContent("#gameTitle")).includes("Party eights"));
  ok("party: the guest sees Custom game · Unranked", /Custom game/.test(await guest.textContent("#cxStrip")) && /Unranked/.test(await guest.textContent("#cxStrip")));
  await guest.click("#ruleButton, button:has-text('Rules')").catch(() => {});
  await sleep(300);
  const rulesText = await guest.textContent("#cxRules").catch(() => "");
  ok("party: the rules dialog lists the house rules", /Skip card/.test(rulesText) && /never count for the Arena/.test(rulesText), rulesText.slice(0, 120));
  await guest.keyboard.press("Escape").catch(() => {});
  await guest.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
  const h0 = await coins(host),
    g0 = await coins(guest);
  const t0 = Date.now();
  while (Date.now() - t0 < 240000 && ((await screen(host)) !== "end" || (await screen(guest)) !== "end")) {
    await step(host);
    await step(guest);
    await sleep(80);
  }
  ok("party: played to the end on both devices", (await screen(host)) === "end" && (await screen(guest)) === "end");
  ok("party: same result on both", (await host.textContent("#resultTitle")) === (await guest.textContent("#resultTitle")));
  await sleep(500);
  ok("party: host and guest each get the custom reward", (await coins(host)) - h0 === 5 && (await coins(guest)) - g0 === 5);
  await guest.screenshot({ path: path.join(SHOTS, "custom-party-end-guest.png"), fullPage: true });
  ok("party: no page errors", !host.errors.length && !guest.errors.length, [...host.errors, ...guest.errors].slice(0, 3).join(" ; "));
  await host.context().close();
  await guest.context().close();
}

async function timer(browser) {
  const p = await newPage(browser, "timer", phone);
  await p.addInitScript(quiet);
  const rules = C.normalize({ base: "eights", name: "Hurry up", timer: 15, max: 2 });
  await p.goto(BASE + "/party.html?solo=1&custom=" + C.encode(rules));
  await p.waitForSelector("#directStart");
  await p.click("#directStart");
  await waitFor(async () => (await screen(p)) === "match", 15000);
  const hand = () => p.$$eval("#friendHand .legal, #friendHand button, #friendHand .card", (a) => a.map((e) => e.textContent).join("|")).catch(() => "");
  await waitFor(async () => /Your turn/.test(await p.textContent(".party-app").catch(() => "")), 20000);
  const clock = await waitFor(async () => {
    const t = await p.textContent("#turnClock").catch(() => "");
    return /\d/.test(t) && t;
  }, 5000).catch(() => "");
  const secs = +(clock.match(/\d+/) || [99])[0];
  ok("timer: the custom 15-second clock runs on your turn", secs > 0 && secs <= 15, clock);
  const before = await hand();
  await sleep(18000);
  ok("timer: the app plays for a player who waits", (await hand()) !== before);
  ok("timer: no page errors", !p.errors.length, p.errors.slice(0, 3).join(" ; "));
  await p.context().close();
}

async function lang(browser) {
  const rules = C.normalize({ base: "eights", name: "Jacks wild", wild: "J", skip: "Q", reverse: "K", draw2: "2", stack: true, deck: 54, jokerDraw: 4, target: 50 });
  for (const L of ["ru", "uk", "de"]) {
    const p = await newPage(browser, "lang-" + L, phone);
    await p.addInitScript(quiet);
    await p.addInitScript((l) => localStorage.setItem("card-universe-app-language", l), L);
    const english = async () => {
      const t = await p.evaluate(() => {
        const out = [],
          w = document.createTreeWalker(document.body, 4);
        let n;
        while ((n = w.nextNode())) {
          const e = n.parentElement;
          if (!e || e.closest("[data-user-text],[data-no-translate],script,style,[hidden],dialog:not([open])") || !(e.offsetWidth || e.offsetHeight)) continue;
          const v = n.nodeValue.trim();
          if (/[A-Za-z]{3,}/.test(v)) out.push(v);
        }
        return out;
      });
      const words = ["Custom", "custom", "Unranked", "rules", "cards", "players", "Starting", "Deck", "Wild", "Skip", "First to", "Last hand", "Based on", "Share", "Save"];
      return [...new Set(t)].filter((v) => words.some((w) => v.includes(w)) && !/Card Universe/.test(v));
    };
    const pages = [
      ["home", "/custom.html"],
      ["editor", "/custom.html#new=eights"],
      ["shared", "/custom.html#play=" + C.encode(rules)],
    ];
    for (const [name, url] of pages) {
      await p.goto(BASE + url);
      await sleep(700);
      const left = await english();
      ok(`${L}: ${name} is translated`, !left.length, left.join(" | "));
    }
    ok(`${L}: the game's own name is never translated`, (await p.textContent("#cxSharedName")) === "Jacks wild");
    await p.goto(BASE + "/party.html?solo=1&custom=" + C.encode(rules));
    await p.waitForSelector("#directStart");
    await p.click("#directStart");
    await waitFor(async () => (await screen(p)) === "match", 15000);
    await sleep(700);
    const strip = await p.textContent("#cxStrip");
    ok(`${L}: the match strip is translated`, !/Custom game|Unranked|First to|Based on/.test(strip), strip);
    ok(`${L}: phone layout holds`, (await overflow(p)) <= 0);
    await p.screenshot({ path: path.join(SHOTS, `custom-match-${L}.png`) });
    ok(`${L}: no page errors`, !p.errors.length, p.errors.slice(0, 3).join(" ; "));
    await p.context().close();
  }
}

(async () => {
  const browser = await chromium.launch();
  try {
    if (run("editor")) await editor(browser);
    if (run("shared")) await shared(browser);
    if (run("library")) await library(browser);
    if (run("solo")) await solo(browser);
    if (run("party")) await party(browser);
    if (run("timer")) await timer(browser);
    if (run("lang")) await lang(browser);
  } catch (e) {
    failures++;
    console.log("FAIL crashed:", e && e.stack ? e.stack.split("\n").slice(0, 4).join(" | ") : e);
  }
  await browser.close();
  console.log(failures ? failures + " failure(s)" : "all custom game browser checks passed");
  process.exit(failures ? 1 : 0);
})();

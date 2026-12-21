// 7.4 accessibility, sound and polish (Playwright). Serve the repo first (BASE, default http://127.0.0.1:8080).
// Usage: node dev/access-check.cjs [settings|four|labels|select|icons|motion|text|sound|offline|loading ...]
//  settings - Settings > Accessibility and Sound: switches, text size picker by keyboard, volume, saved per device
//  four     - four-color deck in party games, classic games, poker, puzzles and on bought card designs
//  labels   - screen-reader names on cards ("Queen of hearts"), in English and German
//  select   - the shared dropdown on a page without polish.css (Arena) and keyboard use of the picker
//  icons    - back and home glyphs become line icons; translated text stays
//  motion   - animations follow the device setting until the player chooses, and back to "Match device"
//  text     - larger text: no sideways scrolling on phone pages; high contrast attribute
//  sound    - sound on/off and volume, card sound on your play, win sound from the match record
//  offline  - offline banner and "Back online"; the service worker's offline page for a page not cached
//  loading  - loading bar for a slow page and for slow first data, quiet for fast ones
"use strict";
const { chromium, newPage, sleep, waitFor, BASE, OUT, GUEST_CONFIG } = require("./lib");
const want = process.argv.slice(2);
const run = (k) => !want.length || want.includes(k);
let failures = 0;
const ok = (name, cond, extra = "") => {
  if (!cond) failures++;
  console.log(cond ? "PASS" : "FAIL", name, extra);
};
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 };
const desk = { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 };
const seenCoach = `(() => { try { const c = JSON.parse(localStorage.getItem('cu-profile') || '{}'); c.coach = Object.assign({ seen: [], completed: [], practiced: [], guidedWins: [] }, c.coach || {}); c.coach.seen = ['durak','eights','hearts','gin','poker','solitaire','uno','classic','race','nine']; localStorage.setItem('cu-profile', JSON.stringify(c)); localStorage.setItem('cu-tour-v1', 'done'); } catch (e) {} })()`;
const prefs = (o) => `localStorage.setItem('cu-access-v1', ${JSON.stringify(JSON.stringify(o))})`;
async function playNow(p) {
  await sleep(500);
  await p.evaluate(() => document.querySelector(".cu-coach-offer .cu-coach-secondary")?.click());
}
async function soloParty(p, game) {
  await p.goto(BASE + "/party.html?game=" + game + "&solo=1");
  await sleep(700);
  await p.evaluate(() => document.getElementById("directStart")?.click());
  await playNow(p);
  await waitFor(() => p.evaluate(() => document.querySelectorAll("#friendHand .fcard:not(.back), .party-app .fcard:not(.back)").length > 3), 15000);
  await sleep(400);
}
async function classic(p, game) {
  await p.goto(BASE + "/library.html");
  await sleep(600);
  await p.evaluate((g) => document.querySelector('[data-game="' + g + '"]').click(), game);
  await sleep(200);
  await p.evaluate(() => document.getElementById("start").click());
  await playNow(p);
  await waitFor(() => p.evaluate(() => document.querySelectorAll("#hand .card").length > 2), 15000);
  await sleep(400);
}
const rgb = (s) => (/^#[0-9a-f]{6}$/i.test(s) ? [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)) : (s.match(/\d+/g) || []).slice(0, 3).map(Number));
// Which of the four suit colors a color is closest to: red, blue, green or black.
function family(c) {
  const [r, g, b] = rgb(c);
  if (r + g + b < 150) return "black";
  if (r > g + 40 && r > b + 30) return "red";
  if (b > r + 40 && b >= g) return "blue";
  if (g > r + 30 && g > b) return "green";
  return "other:" + c;
}

(async () => {
  const browser = await chromium.launch();

  if (run("settings")) {
    const p = await newPage(browser, "settings", phone);
    await p.goto(BASE + "/settings.html");
    await sleep(800);
    const at = () => p.evaluate(() => ({ deck: document.documentElement.dataset.cuDeck || "", text: document.documentElement.dataset.cuText || "", contrast: document.documentElement.dataset.cuContrast || "" }));
    ok("settings: accessibility and sound groups", await p.evaluate(() => !!document.getElementById("cuAccessGroup") && !!document.getElementById("cuSoundGroup")));
    ok("settings: defaults are off", JSON.stringify(await at()) === JSON.stringify({ deck: "", text: "", contrast: "" }));
    await p.click("#cuDeckColors");
    await p.click("#cuContrast");
    ok("settings: four-color and contrast on", JSON.stringify(await at()) === JSON.stringify({ deck: "four", text: "", contrast: "high" }), JSON.stringify(await at()));
    ok("settings: switches pressed", (await p.getAttribute("#cuDeckColors", "aria-pressed")) === "true" && (await p.textContent("#cuContrast")).trim() === "On");
    // Text size through the shared dropdown, by keyboard: open, arrow down twice, Enter.
    await p.focus('.cu-select[data-cu-select-for="cuTextSize"]');
    await p.keyboard.press("Enter");
    await waitFor(() => p.evaluate(() => !!document.querySelector("dialog.cu-picker[open]")));
    const focused = await p.evaluate(() => document.activeElement?.getAttribute("aria-selected"));
    ok("settings: picker focuses the chosen option", focused === "true", String(focused));
    await p.keyboard.press("ArrowDown");
    await p.keyboard.press("ArrowDown");
    await p.keyboard.press("Enter");
    await sleep(200);
    ok("settings: text size Larger by keyboard", (await at()).text === "larger", JSON.stringify(await at()));
    ok("settings: picker closed, focus back on the control", await p.evaluate(() => !document.querySelector("dialog.cu-picker") && document.activeElement?.dataset.cuSelectFor === "cuTextSize"));
    // Sound
    ok("settings: sound on by default", (await p.getAttribute("#cuSoundOn", "aria-pressed")) === "true");
    await p.evaluate(() => { const v = document.getElementById("cuVolume"); v.value = 35; v.dispatchEvent(new Event("input", { bubbles: true })); v.dispatchEvent(new Event("change", { bubbles: true })); });
    await p.click("#cuSoundOn");
    const snd = await p.evaluate(() => JSON.parse(localStorage.getItem("cu-sound-v1")));
    ok("settings: volume and switch saved", snd.volume === 0.35 && snd.on === false, JSON.stringify(snd));
    ok("settings: volume shown and disabled while off", (await p.textContent("#cuVolumeValue")) === "35%" && (await p.evaluate(() => document.getElementById("cuVolume").disabled)));
    // Device preferences survive a reload and apply on another page before it is drawn.
    await p.goto(BASE + "/index.html");
    await sleep(300);
    ok("settings: preferences on another page", JSON.stringify(await at()) === JSON.stringify({ deck: "four", text: "larger", contrast: "high" }));
    ok("settings: not part of the cloud save", await p.evaluate(() => !/cu-access|deck":"four/.test(localStorage.getItem("cu-economy-v1") || "") && !/contrast/.test(localStorage.getItem("cu-profile") || "")));
    ok("settings: no page errors", !p.errors.length, p.errors.join(" ; "));
    await p.context().close();
  }

  if (run("four")) {
    const p = await newPage(browser, "four", phone);
    await p.addInitScript(seenCoach);
    await p.addInitScript(prefs({ deck: "four" }));
    // Party game (original deck: colored faces)
    await soloParty(p, "hearts");
    const party = await p.evaluate(() => {
      const out = {};
      for (const e of document.querySelectorAll(".party-app .fcard:not(.back)")) {
        const s = ["hearts", "diamonds", "clubs", "spades"].find((x) => e.classList.contains(x));
        if (s && !out[s]) out[s] = getComputedStyle(e).backgroundColor;
      }
      return out;
    });
    const want4 = { hearts: "red", diamonds: "blue", clubs: "green", spades: "black" };
    ok("four: party cards, one color per suit", Object.keys(party).length >= 3 && Object.entries(party).every(([s, c]) => family(c) === want4[s]), JSON.stringify(party));
    await p.screenshot({ path: OUT + "/access-four-hearts-phone.png" });
    // Classic game
    await classic(p, "eights");
    const cls = await p.evaluate(() => [...document.querySelectorAll("#hand .card,#table .card")].map((e) => [e.className.match(/suit-(\w+)/)?.[1], getComputedStyle(e).getPropertyValue("--suit-color").trim()]));
    const map = { heart: "red", diamond: "blue", club: "green", spade: "black" };
    ok("four: classic cards, one color per suit", cls.length > 3 && cls.every(([s, c]) => !s || family(c) === map[s]), JSON.stringify(cls));
    await p.screenshot({ path: OUT + "/access-four-eights-phone.png" });
    // Poker (white faces: ink color)
    await p.goto(BASE + "/poker.html");
    await sleep(600);
    await p.click("#pkStart").catch(() => {});
    await waitFor(() => p.evaluate(() => document.querySelectorAll(".pk-card.cu-s-h,.pk-card.cu-s-d,.pk-card.cu-s-c,.pk-card.cu-s-s").length >= 2), 15000);
    const pk = await p.evaluate(() => [...document.querySelectorAll(".pk-card[class*=cu-s-]")].map((e) => [e.className.match(/cu-s-(\w)/)[1], getComputedStyle(e).color]));
    const inks = { h: "red", d: "blue", c: "green", s: "black" };
    ok("four: poker cards, ink per suit", pk.every(([s, c]) => family(c) === inks[s]), JSON.stringify(pk));
    // Bought card design: faces show the standard face, backs keep the design.
    await p.addInitScript(() => {
      try {
        const s = JSON.parse(localStorage.getItem("cu-economy-v1") || "null");
        if (s && !s.__skin) { s.owned = (s.owned || []).concat(["deck:gold-luxury", "back:gold-luxury"]); s.equip = Object.assign({}, s.equip, { deck: "gold-luxury", back: "gold-luxury" }); s.__skin = 1; localStorage.setItem("cu-economy-v1", JSON.stringify(s)); }
      } catch (e) {}
    });
    await soloParty(p, "hearts");
    const skin = await p.evaluate(() => {
      const faces = [...document.querySelectorAll(".party-app .fcard:not(.back) > .cu-card-art")];
      const backs = [...document.querySelectorAll(".party-app .fcard.back > .cu-card-art")];
      return { faces: faces.length, shown: faces.filter((e) => getComputedStyle(e).display !== "none").length, backs: backs.length, backsShown: backs.filter((e) => getComputedStyle(e).display !== "none").length };
    });
    ok("four: bought design faces show the four colors, backs keep the design", skin.faces > 0 && skin.shown === 0 && (skin.backs === 0 || skin.backsShown === skin.backs), JSON.stringify(skin));
    await p.evaluate(() => { const s = JSON.parse(localStorage.getItem("cu-access-v1")); s.deck = "standard"; localStorage.setItem("cu-access-v1", JSON.stringify(s)); });
    await p.addInitScript(prefs({ deck: "standard" }));
    await soloParty(p, "hearts");
    const skinOff = await p.evaluate(() => [...document.querySelectorAll(".party-app .fcard:not(.back) > .cu-card-art")].filter((e) => getComputedStyle(e).display !== "none").length);
    ok("four: standard deck keeps the bought design", skinOff > 0, String(skinOff));
    ok("four: no page errors", !p.errors.length, p.errors.join(" ; "));
    await p.context().close();
  }

  if (run("labels")) {
    for (const lang of ["en", "de"]) {
      const p = await newPage(browser, "labels-" + lang, desk);
      await p.addInitScript(seenCoach);
      await p.addInitScript(`localStorage.setItem('card-universe-app-language','${lang}')`);
      await soloParty(p, "hearts");
      const names = await p.evaluate(() => [...document.querySelectorAll(".party-app .fcard:not(.back)")].map((e) => [e.getAttribute("aria-label"), e.getAttribute("role") || e.tagName.toLowerCase(), e.textContent.replace(/\s+/g, "")]));
      const re = lang === "en" ? /^(Ace|King|Queen|Jack|10|[2-9]) of (hearts|diamonds|clubs|spades)$/ : /^(Herz|Karo|Kreuz|Pik)[- ]/;
      ok("labels " + lang + ": every party card has a name", names.length > 5 && names.every(([n]) => n && re.test(n)), JSON.stringify(names.slice(0, 4)));
      ok("labels " + lang + ": cards are images or buttons", names.every(([, r]) => r === "img" || r === "button"));
      await classic(p, "durak");
      const cl = await p.evaluate(() => [...document.querySelectorAll("#hand button.card")].map((e) => e.getAttribute("aria-label")));
      ok("labels " + lang + ": classic hand names", cl.length > 2 && cl.every((n) => re.test(n)), JSON.stringify(cl.slice(0, 3)));
      ok("labels " + lang + ": no page errors", !p.errors.length, p.errors.join(" ; "));
      await p.context().close();
    }
  }

  if (run("select")) {
    const p = await newPage(browser, "select", phone);
    await p.goto(BASE + "/arena.html");
    await sleep(900);
    const st = await p.evaluate(() => {
      const sels = [...document.querySelectorAll("select")];
      return { n: sels.length, mounted: sels.filter((s) => s.classList.contains("cu-native-select") && s.nextElementSibling?.classList.contains("cu-select")).length, kit: document.documentElement.classList.contains("cu-kit-select") };
    });
    ok("select: Arena selects use the shared dropdown", st.n >= 3 && st.mounted === st.n && st.kit, JSON.stringify(st));
    // Programmatic changes without events still show.
    await p.goto(BASE + "/uno.html");
    await sleep(800);
    const prog = await p.evaluate(async () => {
      const s = document.getElementById("difficulty");
      if (!s) return "no select";
      const other = [...s.options].find((o) => !o.selected);
      s.value = other.value;
      await new Promise((r) => setTimeout(r, 450));
      return document.querySelector('.cu-select[data-cu-select-for="difficulty"]').textContent.includes(other.textContent.trim());
    });
    ok("select: value set by code shows in the control", prog === true, String(prog));
    // Mouse: choose an option on the picker; change event fires once.
    const picked = await p.evaluate(async () => {
      const s = document.getElementById("difficulty");
      let changes = 0;
      s.addEventListener("change", () => changes++);
      document.querySelector('.cu-select[data-cu-select-for="difficulty"]').click();
      await new Promise((r) => setTimeout(r, 100));
      const opt = [...document.querySelectorAll(".cu-picker-option")].find((b) => b.getAttribute("aria-selected") === "false");
      const label = opt.textContent;
      opt.click();
      await new Promise((r) => setTimeout(r, 100));
      return { changes, ok: s.selectedOptions[0] && label.includes(s.selectedOptions[0].textContent.trim()), open: !!document.querySelector("dialog.cu-picker") };
    });
    ok("select: tap an option", picked.changes === 1 && picked.ok && !picked.open, JSON.stringify(picked));
    // Escape closes.
    await p.evaluate(() => document.querySelector('.cu-select[data-cu-select-for="difficulty"]').click());
    await sleep(150);
    await p.keyboard.press("Escape");
    await sleep(150);
    ok("select: Escape closes the picker", await p.evaluate(() => !document.querySelector("dialog.cu-picker")));
    ok("select: no page errors", !p.errors.length, p.errors.join(" ; "));
    await p.context().close();
  }

  if (run("icons")) {
    for (const lang of ["en", "ru"]) {
      const p = await newPage(browser, "icons-" + lang, phone);
      await p.addInitScript(`localStorage.setItem('card-universe-app-language','${lang}')`);
      await p.goto(BASE + "/account.html");
      await sleep(900);
      const a = await p.evaluate(() => { const e = document.querySelector("a.cu-back"); return { svg: !!e.querySelector("svg.cu-ico-back"), text: e.textContent.trim() }; });
      ok("icons " + lang + ": back link has the line icon and its text", a.svg && (lang === "en" ? a.text === "Settings" : a.text === "Настройки"), JSON.stringify(a));
      await p.goto(BASE + "/club.html");
      await sleep(900);
      const c = await p.evaluate(() => { const e = document.querySelector("a.club-back"); return e ? { svg: !!e.querySelector("svg.cu-ico"), label: e.getAttribute("aria-label"), text: e.textContent.trim() } : null; });
      ok("icons " + lang + ": icon-only back keeps its name", c && c.svg && c.label && !c.text, JSON.stringify(c));
      await p.context().close();
    }
  }

  if (run("motion")) {
    const p = await newPage(browser, "motion", Object.assign({ reducedMotion: "reduce" }, phone));
    await p.goto(BASE + "/settings.html");
    await sleep(700);
    const m = () => p.evaluate(() => ({ attr: document.documentElement.dataset.cardMotion, saved: localStorage.getItem("card-motion-mode"), sel: document.getElementById("cuMotionMode").value }));
    let s = await m();
    ok("motion: follows the device (reduce)", s.attr === "reduced" && s.saved === null && s.sel === "auto", JSON.stringify(s));
    await p.evaluate(() => { const x = document.getElementById("cuMotionMode"); x.value = "full"; x.dispatchEvent(new Event("change", { bubbles: true })); });
    s = await m();
    ok("motion: player's choice wins", s.attr === "full" && s.saved === "full", JSON.stringify(s));
    await p.evaluate(() => { const x = document.getElementById("cuMotionMode"); x.value = "auto"; x.dispatchEvent(new Event("change", { bubbles: true })); });
    s = await m();
    ok("motion: back to Match device", s.attr === "reduced" && s.saved === null, JSON.stringify(s));
    await p.emulateMedia({ reducedMotion: "no-preference" });
    await sleep(150);
    s = await m();
    ok("motion: device change is followed live", s.attr === "full" && s.saved === null, JSON.stringify(s));
    await p.emulateMedia({ reducedMotion: "reduce" });
    await sleep(150);
    const dur = await p.evaluate(() => getComputedStyle(document.querySelector(".cu-setting-row button")).transitionDuration);
    ok("motion: reduced motion calms transitions", /^(0\.001s|1ms|0s)/.test(dur), dur);
    ok("motion: no page errors", !p.errors.length, p.errors.join(" ; "));
    await p.context().close();
  }

  if (run("text")) {
    for (const size of ["large", "larger"]) {
      const p = await newPage(browser, "text-" + size, phone);
      await p.addInitScript(seenCoach);
      await p.addInitScript(prefs({ text: size, contrast: true, deck: "four" }));
      const bad = [];
      for (const name of ["index", "library", "settings", "profile", "party", "uno", "poker", "solitaire", "arena", "puzzles", "club", "tutorial", "account", "friend", "pass"]) {
        await p.goto(BASE + "/" + name + ".html");
        await sleep(700);
        const r = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: document.documentElement.clientWidth, zoom: getComputedStyle(document.querySelector("main")).zoom, hc: document.documentElement.dataset.cuContrast }));
        if (r.sw > r.w + 1 || String(r.zoom) === "1" || r.hc !== "high") bad.push(name + JSON.stringify(r));
      }
      ok("text " + size + ": pages zoomed, no sideways scrolling", !bad.length, bad.join(" "));
      await classic(p, "durak");
      const r = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: document.documentElement.clientWidth }));
      ok("text " + size + ": Durak table fits", r.sw <= r.w + 1, JSON.stringify(r));
      await p.screenshot({ path: OUT + "/access-text-" + size + "-durak-phone.png" });
      ok("text " + size + ": no page errors", !p.errors.length, p.errors.join(" ; "));
      await p.context().close();
    }
  }

  if (run("sound")) {
    const p = await newPage(browser, "sound", phone);
    await p.addInitScript(seenCoach);
    // Count sounds by wrapping CUSound.play as soon as it exists.
    await p.addInitScript(() => {
      window.__sounds = [];
      let real;
      Object.defineProperty(window, "CUSound", {
        configurable: true,
        get() { return real; },
        set(v) { real = Object.assign({}, v, { play: (n) => { const r = v.play(n); window.__sounds.push(n + ":" + r); return r; } }); },
      });
    });
    await classic(p, "eights");
    await p.evaluate(() => { window.__sounds = []; document.querySelector("#hand button.card.legal")?.click(); });
    await sleep(300);
    let s = await p.evaluate(() => window.__sounds);
    ok("sound: playing a card makes the card sound", s.some((x) => x.startsWith("card:true")), JSON.stringify(s));
    await p.evaluate(() => { window.__sounds = []; window.CUEconomy.record("eights", true, "test:" + Math.random()); });
    s = await p.evaluate(() => window.__sounds);
    ok("sound: a won match plays the win sound", s.includes("win:true"), JSON.stringify(s));
    await p.evaluate(() => window.CUSound.set({ on: false }));
    await p.evaluate(() => { window.__sounds = []; window.CUEconomy.record("eights", false, "test:" + Math.random()); });
    s = await p.evaluate(() => window.__sounds);
    ok("sound: off means silent", s.includes("lose:false"), JSON.stringify(s));
    ok("sound: haptics unchanged (vibration still on)", await p.evaluate(() => window.CardHaptics.enabled()));
    ok("sound: no page errors", !p.errors.length, p.errors.join(" ; "));
    await p.context().close();
  }

  if (run("offline")) {
    const p = await newPage(browser, "offline", phone);
    await p.goto(BASE + "/library.html");
    await sleep(800);
    await p.context().setOffline(true);
    await waitFor(() => p.evaluate(() => !!document.querySelector(".cu-netbar:not(.cu-netbar-ok)")), 5000).catch(() => {});
    const t = await p.evaluate(() => document.querySelector(".cu-netbar")?.textContent || "");
    ok("offline: banner when the network goes", /offline/i.test(t), t);
    await p.screenshot({ path: OUT + "/access-offline-phone.png" });
    await p.context().setOffline(false);
    await waitFor(() => p.evaluate(() => !!document.querySelector(".cu-netbar.cu-netbar-ok")), 5000).catch(() => {});
    ok("offline: back online note", /Back online/.test(await p.evaluate(() => document.querySelector(".cu-netbar")?.textContent || "")));
    await sleep(3000);
    ok("offline: note goes away", await p.evaluate(() => !document.querySelector(".cu-netbar")));
    await p.context().close();
    // Service worker: a page missing from the cache opens the offline page instead of an error.
    const q = await newPage(browser, "sw", phone);
    await q.goto(BASE + "/index.html");
    const ready = await q.evaluate(async (guest) => {
      if (!("serviceWorker" in navigator)) return "no sw";
      navigator.serviceWorker.register("./sw.js").catch(() => {});
      const reg = await navigator.serviceWorker.ready;
      for (let i = 0; i < 100 && !navigator.serviceWorker.controller; i++) await new Promise((r) => setTimeout(r, 100));
      const keys = await caches.keys();
      const c = await caches.open(keys.find((k) => k.startsWith("uno-universe-")));
      for (let i = 0; i < 100 && !(await c.match("./offline.html")); i++) await new Promise((r) => setTimeout(r, 100));
      await c.delete("./party.html");
      // The test serves the site in guest mode; the worker's cached account-config.js is the real one.
      for (const k of await c.keys()) if (/account-config\.js/.test(k.url)) await c.put(k, new Response(guest, { headers: { "content-type": "application/javascript" } }));
      return !!(await c.match("./offline.html")) && !!reg.active;
    }, GUEST_CONFIG);
    ok("offline: offline page cached by the service worker", ready === true, String(ready));
    await q.reload();
    await sleep(500);
    await q.context().setOffline(true);
    await q.goto(BASE + "/party.html").catch(() => {});
    await sleep(500);
    const title = await q.title().catch(() => "");
    ok("offline: uncached page opens the offline page", /Offline/.test(title), title);
    await q.goto(BASE + "/library.html").catch(() => {});
    // Wait for the cached page to replace the offline page; a busy machine can take a few seconds.
    await q.waitForFunction(() => /library\.html/.test(location.pathname) && document.readyState !== "loading" && !/Offline/.test(document.title), null, { timeout: 8000 }).catch(() => {});
    const libTitle = await q.title().catch(() => "");
    ok("offline: cached pages still open", /Card|Universe/.test(libTitle) && !/Offline/.test(libTitle), libTitle + " " + q.url());
    // Back on the offline page, the network returns: it reloads into the page the player asked for.
    await q.goto(BASE + "/party.html").catch(() => {});
    await q.waitForFunction(() => /Offline/.test(document.title), null, { timeout: 8000 }).catch(() => {});
    await q.context().setOffline(false);
    await q.waitForFunction(() => /party\.html/.test(location.pathname) && !/Offline/.test(document.title), null, { timeout: 10000 }).catch(() => {});
    const backTitle = await q.title().catch(() => "");
    ok("offline: offline page reloads when the network is back", !/Offline/.test(backTitle) && /party\.html/.test(q.url()), backTitle);
    await q.context().close();
  }

  if (run("loading")) {
    // Without the service worker, so the slow page comes from the (delayed) network.
    const p = await newPage(browser, "loading", Object.assign({ serviceWorkers: "block" }, phone));
    await p.goto(BASE + "/account.html");
    await sleep(600);
    const fast = await p.evaluate(async () => { const done = window.CULoading.begin(); await new Promise((r) => setTimeout(r, 150)); done(); await new Promise((r) => setTimeout(r, 400)); return !!document.querySelector(".cu-loadbar.on"); });
    ok("loading: quick waits show no bar", fast === false);
    const slow = await p.evaluate(async () => { const done = window.CULoading.first("/v1/test"); await new Promise((r) => setTimeout(r, 700)); const on = !!document.querySelector(".cu-loadbar.on") && document.querySelector("main").getAttribute("aria-busy") === "true"; done(); await new Promise((r) => setTimeout(r, 50)); return { on, off: !document.querySelector(".cu-loadbar.on"), again: window.CULoading.first("/v1/test?x=1") === null }; });
    ok("loading: slow first data shows the bar, repeats stay quiet", slow.on && slow.off && slow.again, JSON.stringify(slow));
    // A slow next page: the bar shows while the browser waits for it.
    await p.route("**/settings.html", async (route) => { await new Promise((r) => setTimeout(r, 1500)); route.continue(); });
    const a = await p.evaluate(() => { const l = document.createElement("a"); l.href = "settings.html"; l.id = "slowLink"; l.textContent = "go"; document.querySelector("main").append(l); return true; });
    // The old page cannot be inspected while the browser waits; it notes the bar in sessionStorage, which survives the navigation.
    await p.evaluate(() => { sessionStorage.removeItem("cu-test-bar"); new MutationObserver(() => { if (document.querySelector(".cu-loadbar.on")) sessionStorage.setItem("cu-test-bar", "shown"); }).observe(document.body, { subtree: true, attributes: true, childList: true }); });
    await p.click("#slowLink", { noWaitAfter: true });
    await p.waitForURL("**/settings.html", { timeout: 10000 });
    ok("loading: slow page navigation shows the bar", a && (await p.evaluate(() => sessionStorage.getItem("cu-test-bar"))) === "shown");
    await p.context().close();
  }

  await browser.close();
  console.log(failures ? failures + " FAILED" : "ALL PASSED");
  process.exit(failures ? 1 : 0);
})();

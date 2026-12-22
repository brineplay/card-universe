/* Card Universe 7.4: custom games at the party table (party.html). party.js calls these helpers; the rules and
   share codes come from custom-rules.js (window.CUCustom).
   strip()    the "Custom game · Unranked" line under the match title, with scores to the target and live notes
   rules()    the rules dialog for a custom game
   pinned()   the chosen custom game above the game picker
   tiles()    the "Custom" filter of the picker: the host's saved games, a share code field and a link to the editor
   soloInfo() / entryNote()  short notes on the solo setup and the party start page */
(function () {
  "use strict";
  const C = window.CUCustom;
  if (!C) return;
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const userText = (e) => (e.setAttribute("data-user-text", ""), e.setAttribute("data-no-translate", ""), e);
  const nameOf = (room, i) => (room.players[i] ? room.players[i].name : "?");

  function strip(anchor, room, view) {
    if (!anchor) return;
    let box = document.getElementById("cxStrip");
    if (!room || !room.custom) {
      if (box) box.remove();
      return;
    }
    if (!box) {
      box = el("div", "cu-custom-strip");
      box.id = "cxStrip";
      anchor.after(box);
    }
    box.replaceChildren();
    const r = room.custom,
      b = C.BASES[r.base];
    box.append(el("span", "cx-badge", "Custom game"), el("span", "cx-badge off", "Unranked"), el("span", "", "Based on " + b.name));
    if (!view) return;
    if (view.totals && r.target) {
      const parts = view.totals.map((t, i) => nameOf(room, i) + ": " + t);
      box.append(el("span", "", "Hand " + (view.handNo || 1)), el("span", "", (r.base === "hearts" ? "Game ends at " : "First to ") + r.target + ":"), userText(el("span", "", parts.join(" · "))));
    }
    if (view.lastHand && view.phase !== "end" && view.handNo > 1 && view.lastHand.winner != null)
      box.append(el("span", "", "Last hand:"), userText(el("span", "", nameOf(room, view.lastHand.winner) + " +" + view.lastHand.points)));
    if (r.base === "eights" && view.phase !== "end") {
      if (r.reverse) box.append(el("span", "", view.dir === -1 ? "Direction ↺" : "Direction ↻"));
      if (view.pen) box.append(el("span", "cx-badge", "Draw " + view.pen + " or stack"));
    }
    if (r.base === "hearts" && view.phase === "pass" && view.passTo != null) {
      const done = view.passed ? view.passed[view.seat] || 0 : 0;
      box.append(el("span", "", "Pass 3 cards to"), userText(el("span", "", nameOf(room, view.passTo) + " (" + done + "/3)")));
    }
  }

  function rules(raw, view) {
    const r = C.normalize(raw),
      b = C.BASES[r.base];
    const title = document.getElementById("ruleTitle"),
      text = document.getElementById("ruleText");
    if (!title || !text) return false;
    title.textContent = r.name;
    userText(title);
    const box = el("div", "cu-gm-rules");
    box.id = "cxRules";
    box.append(el("h3", "", "Custom rules: " + b.name));
    box.append(el("p", "", b.blurb));
    const dl = el("dl", "cx-rules");
    for (const x of C.describe(r)) dl.append(el("dt", "", x.label), el("dd", "", x.value));
    box.append(dl);
    const help = C.optionsOf(r.base).filter((o) => o.help && (!o.show || o.show(r)) && (o.type !== "bool" || r[o.key]) && (o.type !== "rank" || r[o.key]));
    if (help.length) {
      const ul = el("ul");
      for (const o of help) ul.append(el("li", "", o.label + ": " + o.help));
      box.append(ul);
    }
    box.append(el("h3", "", "Unranked"));
    box.append(el("p", "", "Custom games never count for the Arena, championships, ratings, achievements or quests. Each finished game pays 5 coins, up to 10 games a day."));
    text.after(box);
    return true;
  }

  function pinned(lib, room) {
    if (!room || !room.custom) return;
    const r = room.custom,
      b = C.BASES[r.base];
    const box = el("div", "cx-custom-pick");
    const name = userText(el("strong", "", r.name));
    box.append(el("small", "", "Custom game · " + b.name + " · " + C.players(r) + " · Unranked"), name, el("small", "", C.summary(r)));
    lib.append(box);
  }

  function tiles(lib, room, o) {
    const items = C.list(),
      current = room.custom ? C.encode(room.custom) : "";
    if (!items.length) lib.append(el("p", "quiet", "You have no custom games yet. Make one in the editor, or paste a share code below."));
    for (const x of items) {
      const r = x.rules,
        b = C.BASES[r.base],
        ok = C.check(r).ok,
        fits = ok && o.n >= r.min && o.n <= r.max && !room.tournament,
        code = C.encode(r);
      const t = el("button", "game-tile cu-custom-tile" + (code === current ? " selected" : ""));
      t.type = "button";
      t.dataset.custom = x.id;
      t.setAttribute("aria-pressed", String(code === current));
      t.style.setProperty("--accent", b.accent);
      t.append(el("div", "game-art", b.art), userText(el("strong", "game-name", r.name)), el("small", "", b.name + " · " + C.players(r)));
      if (!ok) t.append(el("small", "cx-tile-note", "Fix the rules in the editor first."));
      else if (room.tournament) t.append(el("small", "cx-tile-note", "Not available in championships."));
      else if (!fits) t.append(el("small", "cx-tile-note", "Add or remove players to play it."));
      t.disabled = !o.host || !ok || !!room.tournament;
      t.onclick = () => o.pick(code);
      lib.append(t);
    }
    const form = el("form", "cx-import cx-party-import");
    const input = el("input");
    input.placeholder = "Paste a share code or link";
    input.setAttribute("aria-label", "Share code or link");
    input.autocomplete = "off";
    const go = el("button", "", "Use");
    go.type = "submit";
    const msg = el("p", "quiet cx-party-msg");
    form.append(input, go);
    form.onsubmit = (e) => {
      e.preventDefault();
      const r = C.decode(input.value);
      if (!r) return (msg.textContent = "This code doesn't work. Check that it was copied completely.");
      const res = C.check(r);
      if (!res.ok) return (msg.textContent = C.message(res.errors[0]));
      o.pick(C.encode(r));
    };
    const add = el("a", "game-tile cu-custom-tile cu-custom-new");
    add.href = "custom.html";
    add.target = "_blank";
    add.rel = "noopener";
    add.append(el("div", "game-art", "✎"), el("strong", "game-name", "New custom game"), el("small", "", "Opens the editor in a new tab"));
    lib.append(form, msg, add);
    if (!o.host) form.hidden = true;
  }

  function soloInfo(node, r) {
    if (!node) return;
    // 7.9: this week's game modes (challenges-core.js) are custom rules that count for daily challenges and weekly goals.
    const mode = window.CUChallenges && window.CUChallenges.modeOfRules(r);
    node.textContent = mode ? "Weekly mode based on " + C.BASES[r.base].name + " · Counts for daily challenges and weekly goals. " + C.summary(r) : "Custom game based on " + C.BASES[r.base].name + " · Unranked. " + C.summary(r);
  }
  function entryNote(node, r) {
    if (!node || document.getElementById("cxEntryNote")) return;
    const p = el("p", "cx-custom-pick");
    p.id = "cxEntryNote";
    const mode = window.CUChallenges && window.CUChallenges.modeOfRules(r);
    p.append(el("small", "", (mode ? "Weekly mode ready · " : "Custom game ready · ") + C.BASES[r.base].name + " · " + C.players(r)), userText(el("strong", "", r.name)), el("small", "", mode ? "Host a nearby game without internet, create a room or play on one device; the mode is already chosen." : "Create a room or play on one device; the game is already chosen."));
    node.after(p);
  }

  window.CUCustomParty = { strip, rules, pinned, tiles, soloInfo, entryNote };
})();

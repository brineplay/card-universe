/* Card Universe 7.4: the custom game editor (custom.html). Rules, checks, share codes and saving live in
   custom-rules.js (window.CUCustom); this file only draws the page.
   Address: custom.html (my games) · #new=<base> (editor with standard rules) · #edit=<id> (a saved game)
            #play=<code> (a game someone shared: preview, play, save or edit a copy). */
(function () {
  "use strict";
  const C = window.CUCustom;
  if (!C) return;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const fmt = (text, args) => C.message({ text, args });
  const haptic = () => window.CardHaptics?.tap?.();

  let editing = null; // {id|null, rules}
  let shared = null; // rules opened from a link
  let savedSnapshot = "";

  /* ---------- navigation ---------- */
  function show(view) {
    for (const id of ["cxHome", "cxEditor", "cxShared"]) $(id).hidden = id !== view;
    $("cxTitle").textContent = view === "cxEditor" ? "Edit custom game" : view === "cxShared" ? "Shared custom game" : "Custom games";
    window.scrollTo(0, 0);
  }
  function route() {
    const h = location.hash.slice(1),
      [key, val = ""] = h.split("=");
    if (key === "new" && C.BASES[val]) return openEditor(null, C.defaults(val));
    if (key === "edit") {
      const x = C.get(val);
      if (x) return openEditor(x.id, x.rules);
    }
    if (key === "play") return openShared(val);
    drawHome();
    show("cxHome");
  }
  window.addEventListener("hashchange", route);
  const go = (hash) => {
    if (location.hash === hash || (!hash && !location.hash)) route();
    else if (hash) location.hash = hash;
    else history.pushState("", document.title, location.pathname + location.search), route();
  };

  /* ---------- my custom games ---------- */
  function drawHome() {
    const bases = $("cxBases");
    bases.replaceChildren();
    for (const id of C.BASE_IDS) {
      const b = C.BASES[id],
        a = el("a", "cx-base");
      a.href = "#new=" + id;
      a.style.setProperty("--accent", b.accent);
      a.append(el("span", "cx-base-art", b.art), el("strong", "", b.name), el("small", "", b.blurb), el("small", "cx-base-players", players(b.players[0], b.players[1])));
      bases.append(a);
    }
    const items = C.list(),
      box = $("cxList");
    box.replaceChildren();
    $("cxCount").textContent = items.length ? items.length + " / " + C.LIMIT : "";
    if (!items.length) box.append(el("p", "cx-empty", "No custom games yet. Pick a game above to make your first one."));
    for (const x of items) box.append(row(x));
  }
  const players = (a, b) => (a === b ? a + " players" : a + "–" + b + " players");
  function row(x) {
    const r = x.rules,
      b = C.BASES[r.base],
      bad = !C.check(r).ok;
    const item = el("div", "cx-item" + (bad ? " bad" : ""));
    item.style.setProperty("--accent", b.accent);
    const name = el("strong", "", r.name);
    name.setAttribute("data-user-text", "");
    name.setAttribute("data-no-translate", "");
    const copy = el("div", "cx-item-copy");
    copy.append(name, el("small", "", b.name + " · " + players(r.min, r.max)), el("small", "cx-item-sum", C.summary(r)));
    const acts = el("div", "cx-item-actions");
    const play = button("Play", () => playSolo(r), "primary");
    play.disabled = bad;
    acts.append(
      play,
      button("Edit", () => go("#edit=" + x.id)),
      button("Share", () => openShare(r), "", bad),
      button("Rename", () => askRename(x)),
      button("Copy", () => {
        const copyRules = Object.assign({}, r, { name: (r.name + " (2)").slice(0, 32) });
        if (!C.save(copyRules)) return note($("cxImportMsg"), "You can keep up to " + C.LIMIT + " custom games. Delete one to save another.", true);
        drawHome();
      }),
      button("Delete", () => askDelete(x), "danger")
    );
    item.append(el("span", "cx-base-art", b.art), copy, acts);
    return item;
  }
  function button(text, fn, cls, disabled) {
    const b = el("button", cls || "", text);
    b.type = "button";
    b.onclick = () => {
      haptic();
      fn();
    };
    if (disabled) b.disabled = true;
    return b;
  }

  /* ---------- small dialogs ---------- */
  // Player-written text (game names) must never go through the translators.
  function userName(e, on) {
    e.toggleAttribute("data-user-text", on);
    e.toggleAttribute("data-no-translate", on);
  }
  function ask({ title, text, ok, input, danger, userText }) {
    return new Promise((resolve) => {
      const d = $("cxAsk");
      $("cxAskTitle").textContent = title;
      $("cxAskText").textContent = text || "";
      $("cxAskText").hidden = !text;
      $("cxAskText").toggleAttribute("data-user-text", !!userText);
      $("cxAskText").toggleAttribute("data-no-translate", !!userText);
      const inp = $("cxAskInput");
      inp.hidden = input == null;
      inp.value = input || "";
      $("cxAskOk").textContent = ok;
      $("cxAskOk").classList.toggle("danger", !!danger);
      const done = (v) => {
        d.close();
        resolve(v);
      };
      $("cxAskOk").onclick = () => done(input == null ? true : inp.value);
      $("cxAskCancel").onclick = () => done(null);
      d.onkeydown = (e) => {
        if (e.key === "Enter" && input != null) {
          e.preventDefault();
          done(inp.value);
        }
      };
      d.oncancel = () => resolve(null);
      d.showModal();
      if (input != null) inp.focus(), inp.select();
    });
  }
  async function askRename(x) {
    const v = await ask({ title: "Rename custom game", ok: "Rename", input: x.rules.name });
    if (v == null) return;
    C.rename(x.id, v);
    drawHome();
  }
  async function askDelete(x) {
    const v = await ask({ title: "Delete this custom game?", text: x.rules.name, userText: true, ok: "Delete", danger: true });
    if (!v) return;
    C.remove(x.id);
    drawHome();
  }
  function note(box, text, bad) {
    box.textContent = text;
    box.classList.toggle("bad", !!bad);
    box.hidden = !text;
  }

  $("cxImport").onsubmit = (e) => {
    e.preventDefault();
    const raw = $("cxCode").value.trim();
    if (!raw) return note($("cxImportMsg"), "Paste a share code or link first.", true);
    const r = C.decode(raw);
    if (!r) return note($("cxImportMsg"), "This code doesn't work. Check that it was copied completely.", true);
    note($("cxImportMsg"), "");
    $("cxCode").value = "";
    go("#play=" + C.encode(r));
  };

  /* ---------- editor ---------- */
  function openEditor(id, rules) {
    editing = { id, rules: C.normalize(rules) };
    savedSnapshot = JSON.stringify(editing.rules);
    const b = C.BASES[editing.rules.base];
    $("cxArt").textContent = b.art;
    $("cxArt").style.setProperty("--accent", b.accent);
    $("cxBaseName").textContent = b.name + " · " + (id ? "Custom game" : "New custom game");
    $("cxName").value = editing.rules.name;
    note($("cxSaved"), "");
    drawForm();
    show("cxEditor");
  }
  $("cxName").oninput = () => {
    editing.rules.name = $("cxName").value;
    refresh();
  };
  function drawForm() {
    const r = editing.rules,
      form = $("cxForm");
    form.replaceChildren();
    const groups = new Map();
    for (const o of C.optionsOf(r.base)) {
      if (o.show && !o.show(r)) continue;
      if (o.key === "max") continue;
      if (!groups.has(o.group)) {
        const g = el("section", "cu-settings-group cx-group");
        g.append(el("h2", "", o.group));
        groups.set(o.group, g);
        form.append(g);
      }
      groups.get(o.group).append(o.key === "min" ? playersRow(r) : optionRow(r, o));
    }
    refresh();
  }
  function control(r, o, key) {
    key = key || o.key;
    const vals = C.valuesOf(r.base, o);
    if (o.type === "bool") {
      const b = el("button", "cx-switch");
      b.type = "button";
      b.setAttribute("role", "switch");
      b.setAttribute("aria-checked", String(!!r[key]));
      b.append(el("span", "cx-switch-text", r[key] ? "On" : "Off"));
      b.onclick = () => {
        haptic();
        r[key] = !r[key];
        b.setAttribute("aria-checked", String(!!r[key]));
        b.firstChild.textContent = r[key] ? "On" : "Off";
        changed(o);
      };
      return b;
    }
    const s = el("select", "cx-select");
    s.dataset.key = key;
    vals.forEach((v, i) => {
      const op = el("option", "", C.valueName(r.base, o, v));
      op.value = String(i);
      if (v === r[key]) op.selected = true;
      s.append(op);
    });
    s.onchange = () => {
      r[key] = vals[+s.value];
      changed(o);
    };
    return s;
  }
  function optionRow(r, o) {
    const row = el("div", "cu-setting-row cx-row");
    row.dataset.key = o.key;
    const copy = el("div", "cu-setting-copy");
    const id = "cx-" + o.key;
    const lab = el("label", "", o.label);
    const ctl = control(r, o);
    if (ctl.tagName === "SELECT") {
      ctl.id = id;
      lab.htmlFor = id;
    } else ctl.setAttribute("aria-label", o.label);
    copy.append(lab);
    if (o.help) copy.append(el("small", "", o.help));
    copy.append(el("small", "cx-row-msg"));
    row.append(copy, ctl);
    return row;
  }
  function playersRow(r) {
    const row = el("div", "cu-setting-row cx-row");
    row.dataset.key = "min";
    const copy = el("div", "cu-setting-copy");
    const b = C.BASES[r.base];
    copy.append(el("strong", "", "Players"));
    copy.append(el("small", "", b.players[0] === b.players[1] ? "This game is for exactly " + b.players[0] + " players." : "Bots fill the empty seats."));
    copy.append(el("small", "cx-row-msg"));
    const box = el("div", "cx-pair");
    const lo = control(r, C.COMMON[0], "min"),
      hi = control(r, C.COMMON[1], "max");
    lo.setAttribute("aria-label", "Fewest players");
    hi.setAttribute("aria-label", "Most players");
    lo.disabled = hi.disabled = b.players[0] === b.players[1];
    box.append(lo, el("span", "cx-dash", "–"), hi);
    row.append(copy, box);
    return row;
  }
  function changed(o) {
    // Options can appear or disappear (jokers need the joker deck): redraw when visibility may change.
    if (o.key === "deck" || o.key === "base") drawForm();
    else refresh();
  }
  function refresh() {
    const r = editing.rules,
      res = C.check(r),
      box = $("cxProblems");
    box.replaceChildren();
    document.querySelectorAll("#cxForm .cx-row").forEach((x) => {
      x.classList.remove("bad", "warn");
      const m = x.querySelector(".cx-row-msg");
      if (m) m.textContent = "";
    });
    const mark = (p, cls) => {
      const key = p.key === "max" ? "min" : p.key;
      const rowEl = document.querySelector('#cxForm .cx-row[data-key="' + key + '"]');
      if (rowEl) {
        rowEl.classList.add(cls);
        const m = rowEl.querySelector(".cx-row-msg");
        if (m && !m.textContent) m.textContent = fmt(p.text, p.args);
      }
    };
    res.errors.forEach((p) => mark(p, "bad"));
    res.warnings.forEach((p) => mark(p, "warn"));
    if (res.errors.length) {
      const d = el("div", "cx-problem bad");
      d.append(el("strong", "", "Fix these rules before you play:"));
      const ul = el("ul");
      res.errors.forEach((p) => ul.append(el("li", "", fmt(p.text, p.args))));
      d.append(ul);
      box.append(d);
    }
    if (res.warnings.length) {
      const d = el("div", "cx-problem warn");
      const ul = el("ul");
      res.warnings.forEach((p) => ul.append(el("li", "", fmt(p.text, p.args))));
      d.append(ul);
      box.append(d);
    }
    for (const id of ["cxSolo", "cxParty", "cxShareBtn"]) $(id).disabled = !res.ok;
    const dirty = JSON.stringify(C.normalize(r)) !== savedSnapshot;
    $("cxSave").textContent = editing.id ? (dirty ? "Save changes" : "Saved") : "Save";
    $("cxSave").disabled = !!editing.id && !dirty;
  }
  $("cxSave").onclick = () => {
    haptic();
    const r = C.normalize(editing.rules);
    const id = C.save(r, editing.id || undefined);
    if (!id) return note($("cxSaved"), "You can keep up to " + C.LIMIT + " custom games. Delete one to save another.", true);
    editing.id = id;
    // keep the same object: the form's controls write into it
    for (const k of Object.keys(editing.rules)) if (!(k in r)) delete editing.rules[k];
    Object.assign(editing.rules, r);
    $("cxName").value = r.name;
    savedSnapshot = JSON.stringify(r);
    history.replaceState(null, "", "#edit=" + id);
    $("cxBaseName").textContent = C.BASES[r.base].name + " · Custom game";
    note($("cxSaved"), "Saved to My custom games.");
    refresh();
  };
  $("cxSolo").onclick = () => playSolo(editing.rules);
  $("cxParty").onclick = () => playParty(editing.rules);
  $("cxShareBtn").onclick = () => openShare(editing.rules);
  $("cxReset").onclick = () => {
    haptic();
    const name = editing.rules.name;
    editing.rules = C.defaults(editing.rules.base, name);
    drawForm();
  };
  $("cxDone").onclick = async () => {
    if (editing && JSON.stringify(C.normalize(editing.rules)) !== savedSnapshot) {
      const v = await ask({ title: "Leave without saving?", text: "Your changes to this custom game will be lost.", ok: "Leave", danger: true });
      if (!v) return;
    }
    go("");
  };

  /* ---------- playing ---------- */
  function playSolo(rules) {
    if (!C.check(rules).ok) return;
    location.href = "party.html?solo=1&custom=" + encodeURIComponent(C.encode(rules));
  }
  function playParty(rules) {
    if (!C.check(rules).ok) return;
    location.href = "party.html?custom=" + encodeURIComponent(C.encode(rules));
  }

  /* ---------- sharing ---------- */
  function openShare(rules) {
    if (!C.check(rules).ok) return;
    const url = C.link(rules);
    $("cxLink").value = url;
    $("cxShort").value = C.shortCode(rules);
    note($("cxShareMsg"), "");
    try {
      window.drawInviteQR && window.drawInviteQR($("cxQR"), url);
      $("cxQR").hidden = !window.drawInviteQR;
    } catch (e) {
      $("cxQR").hidden = true;
    }
    $("cxNativeShare").hidden = !navigator.share;
    $("cxNativeShare").onclick = () => navigator.share({ title: rules.name, text: rules.name + " · Card Universe", url }).catch(() => {});
    $("cxShare").showModal();
  }
  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      note($("cxShareMsg"), "Copied.");
    } catch (e) {
      note($("cxShareMsg"), "Copy did not work. Select the text and copy it yourself.", true);
    }
  }
  $("cxCopyLink").onclick = () => copy($("cxLink").value);
  $("cxCopyCode").onclick = () => copy($("cxShort").value);
  $("cxShareClose").onclick = () => $("cxShare").close();

  /* ---------- a shared game ---------- */
  function openShared(code) {
    shared = C.decode(decodeURIComponent(code || ""));
    const bad = $("cxSharedBad");
    show("cxShared");
    note($("cxSharedMsg"), "");
    const dl = $("cxSharedRules");
    dl.replaceChildren();
    if (!shared) {
      $("cxSharedArt").textContent = "?";
      $("cxSharedBase").textContent = "";
      userName($("cxSharedName"), false);
      $("cxSharedName").textContent = "This link doesn't work";
      note(bad, "The share code is incomplete or comes from a newer version of Card Universe. Ask your friend to send it again.", true);
      for (const id of ["cxSharedSolo", "cxSharedParty", "cxSharedSave", "cxSharedEdit"]) $(id).disabled = true;
      return;
    }
    const b = C.BASES[shared.base],
      res = C.check(shared);
    $("cxSharedArt").textContent = b.art;
    $("cxSharedArt").style.setProperty("--accent", b.accent);
    $("cxSharedBase").textContent = b.name + " · Custom game · Unranked";
    userName($("cxSharedName"), true);
    $("cxSharedName").textContent = shared.name;
    note(bad, res.ok ? "" : res.errors.map((p) => fmt(p.text, p.args)).join(" "), true);
    for (const x of C.describe(shared)) dl.append(el("dt", "", x.label), el("dd", "", x.value));
    $("cxSharedSolo").disabled = $("cxSharedParty").disabled = $("cxSharedSave").disabled = !res.ok;
    $("cxSharedEdit").disabled = false;
  }
  $("cxSharedSolo").onclick = () => playSolo(shared);
  $("cxSharedParty").onclick = () => playParty(shared);
  $("cxSharedSave").onclick = () => {
    haptic();
    const code = C.encode(shared);
    if (C.list().some((x) => C.encode(x.rules) === code)) return note($("cxSharedMsg"), "This game is already in My custom games.");
    const id = C.save(shared);
    note($("cxSharedMsg"), id ? "Saved to My custom games." : "You can keep up to " + C.LIMIT + " custom games. Delete one to save another.", !id);
  };
  $("cxSharedEdit").onclick = () => {
    haptic();
    openEditor(null, shared);
    history.replaceState(null, "", "#new=" + shared.base);
  };
  $("cxSharedBack").onclick = () => go("");

  route();
})();

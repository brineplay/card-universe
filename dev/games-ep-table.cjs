// Shared by dev/games-euchre.cjs and dev/games-pinochle.cjs: runs the shared table file
// (party-games/euchre-pinochle-ui.js) in Node with a tiny DOM and a fake party.js context.
"use strict";
const fs = require("fs"),
  vm = require("vm"),
  path = require("path");
const ROOT = path.join(__dirname, "..");

// A tiny DOM so the shared table file can run in Node.
function fakeDom() {
  class Node_ {
    constructor(tag) {
      this.tagName = tag;
      this.children = [];
      this.dataset = {};
      this.style = {};
      this.className = "";
      this.textContent = "";
      this.attributes = {};
    }
    append(...xs) {
      for (const x of xs) this.children.push(typeof x === "string" ? { text: x } : x);
    }
    appendChild(x) {
      this.children.push(x);
      return x;
    }
    prepend(...xs) {
      this.children.unshift(...xs);
    }
    setAttribute(k, v) {
      this.attributes[k] = v;
    }
    addEventListener() {}
    querySelector() {
      return null;
    }
    querySelectorAll() {
      return [];
    }
    get classList() {
      const self = this;
      return { add: (...c) => (self.className += " " + c.join(" ")), remove() {}, toggle() {}, contains: () => false };
    }
  }
  const document = {
    createElement: (t) => new Node_(t),
    createTextNode: (t) => ({ text: t }),
    getElementById: () => null,
    head: new Node_("head"),
    querySelector: () => null,
  };
  return { document, Node_ };
}
function loadUI() {
  const { document } = fakeDom();
  const ctx = { console, Math, JSON, document, setTimeout: () => 0, clearTimeout() {}, CUPartyGames: { ui: {} } };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "party-games", "euchre-pinochle-ui.js"), "utf8"), ctx);
  return ctx.CUPartyGames.ui;
}
function fakeCtx(v) {
  const { document } = fakeDom();
  const el = (t, c, text) => {
    const e = document.createElement(t);
    e.className = c || "";
    if (text !== undefined) e.textContent = String(text);
    return e;
  };
  const data = {};
  return {
    T: (en) => en,
    el,
    button: (label, fn, cls) => el("button", cls || "", label),
    card: (c, o = {}) => el("button", "fcard", c ? c.r + c.s : "?"),
    back: () => el("span", "back"),
    select: new Set(),
    data,
    toggle() {},
    clear() {},
    rerender() {},
    react() {},
    panel: (title, body) => el("div", "panel", title),
    scores: () => el("table", "scores"),
    melds: () => el("div", "melds"),
    can: (t) => v.legal.some((a) => a.type === t),
    acts: (t) => v.legal.filter((a) => a.type === t),
    doMove() {},
    name: (i) => ["You", "West", "North", "East"][i],
    me: v.seat,
    pending: false,
  };
}
function renderAll(u, v, end) {
  const ctx = fakeCtx(v);
  for (const k of ["meta", "status", "board", "hand", "actions"]) if (typeof u[k] === "function") u[k](v, ctx);
  if (typeof u.seat === "function") for (let i = 0; i < 4; i++) u.seat(v, i, ctx);
  if (end && typeof u.result === "function") u.result(v, ctx);
}
module.exports = { loadUI, renderAll };

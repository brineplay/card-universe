/* Card Universe 7.4: accessibility preferences.
   Loaded in <head> right after ui-style.js, before any stylesheet, so the choices are on <html>
   before the page is drawn (no flash of the wrong card colors or text size):
     data-cu-deck="four"        four-color deck: hearts red, diamonds blue, clubs green, spades black
     data-cu-text="large|larger" larger text and controls (access.css zooms the page content)
     data-cu-contrast="high"    brighter text, stronger borders and focus rings
   Reduced motion stays in motion.js (key card-motion-mode). Without a saved choice it follows the
   device setting, and this file keeps it in step when the device setting changes.
   These are device preferences (localStorage cu-access-v1), not part of the cloud save. */
(function () {
  'use strict';
  var KEY = 'cu-access-v1', MOTION = 'card-motion-mode';
  var TEXT = ['normal', 'large', 'larger'];
  var root = document.documentElement;

  function read() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
    s = s && typeof s === 'object' ? s : {};
    return {
      deck: s.deck === 'four' ? 'four' : 'standard',
      text: TEXT.indexOf(s.text) > 0 ? s.text : 'normal',
      contrast: s.contrast === true
    };
  }
  var state = read();

  function attr(name, value) {
    if (value) { if (root.getAttribute(name) !== value) root.setAttribute(name, value); }
    else if (root.hasAttribute(name)) root.removeAttribute(name);
  }
  function apply() {
    attr('data-cu-deck', state.deck === 'four' ? 'four' : '');
    attr('data-cu-text', state.text !== 'normal' ? state.text : '');
    attr('data-cu-contrast', state.contrast ? 'high' : '');
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }
  function set(key, value) {
    if (key === 'deck') state.deck = value === 'four' ? 'four' : 'standard';
    else if (key === 'text') state.text = TEXT.indexOf(value) >= 0 ? value : 'normal';
    else if (key === 'contrast') state.contrast = value === true;
    else return;
    save();
    apply();
    try { window.dispatchEvent(new CustomEvent('cu-access-change', { detail: get() })); } catch (e) {}
  }
  function get() { return { deck: state.deck, text: state.text, contrast: state.contrast }; }

  // Motion: 'auto' (follow the device), 'full' or 'reduced'. motion.js owns the saved key and the
  // data-card-motion attribute; 'auto' simply means no saved key.
  var media = null;
  try { media = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null; } catch (e) {}
  function savedMotion() {
    try { var m = localStorage.getItem(MOTION); return m === 'reduced' || m === 'full' ? m : ''; } catch (e) { return ''; }
  }
  function systemReduced() { return !!(media && media.matches); }
  function motion() { return savedMotion() || 'auto'; }
  function setMotion(mode) {
    var M = window.CardMotion;
    if (mode === 'auto') {
      try { localStorage.removeItem(MOTION); } catch (e) {}
      var now = systemReduced() ? 'reduced' : 'full';
      if (M && M.setMode) {
        M.setMode(now);
        try { localStorage.removeItem(MOTION); } catch (e) {}
      } else root.dataset.cardMotion = now;
    } else if (M && M.setMode) M.setMode(mode === 'reduced' ? 'reduced' : 'full');
    else {
      try { localStorage.setItem(MOTION, mode === 'reduced' ? 'reduced' : 'full'); } catch (e) {}
      root.dataset.cardMotion = mode === 'reduced' ? 'reduced' : 'full';
    }
    try { window.dispatchEvent(new CustomEvent('cu-access-change', { detail: get() })); } catch (e) {}
  }
  // Pages without motion.js still get the attribute, so CSS can calm transitions everywhere.
  if (!root.dataset.cardMotion) root.dataset.cardMotion = (savedMotion() || (systemReduced() ? 'reduced' : 'full'));
  function followSystem() {
    if (savedMotion()) return;
    setMotion('auto');
  }
  if (media) {
    if (media.addEventListener) media.addEventListener('change', followSystem);
    else if (media.addListener) media.addListener(followSystem);
  }

  apply();
  window.CUAccess = { get: get, set: set, apply: apply, motion: motion, setMotion: setMotion, systemReduced: systemReduced, KEY: KEY };
  window.addEventListener('storage', function (e) {
    if (e.key === KEY) { state = read(); apply(); }
  });
})();

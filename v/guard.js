// Card Universe version archive: runs first on every page of an older version (/v/<version>/), added by
// backend/web/serve.js. An older version is for looking back and playing for fun, so it must never touch
// the player's real game:
//  - its saved data lives under its own names ("cu-archive-7.2:…"), apart from the real save, so coins,
//    items, Arena rating and settings on the current version are never read or changed;
//  - the account server is off (serve.js gives archived pages a guest config), so nothing is synced,
//    ranked or bought, and no account data is shown;
//  - it installs no service worker, so the current version's offline copy and notifications stay as they are;
//  - a small badge says which version this is and leads back to the newest one.
(function () {
  'use strict';
  var me = document.currentScript;
  var V = (me && me.getAttribute('data-v')) || (location.pathname.match(/\/v\/(\d+\.\d+)\//) || [])[1] || 'old';
  var FULL = (me && me.getAttribute('data-full')) || V;

  function scoped(real, prefix) {
    if (!real) return real;
    function names() {
      var out = [];
      for (var i = 0; i < real.length; i++) { var k = real.key(i); if (k && k.indexOf(prefix) === 0) out.push(k.slice(prefix.length)); }
      return out;
    }
    var api = {
      getItem: function (k) { return real.getItem(prefix + k); },
      setItem: function (k, v) { real.setItem(prefix + k, String(v)); },
      removeItem: function (k) { real.removeItem(prefix + k); },
      clear: function () { names().forEach(function (k) { real.removeItem(prefix + k); }); },
      key: function (i) { var n = names(); return i >= 0 && i < n.length ? n[i] : null; }
    };
    return new Proxy(api, {
      get: function (t, k) {
        if (k === 'length') return names().length;
        if (Object.prototype.hasOwnProperty.call(api, k)) return api[k];
        if (typeof k !== 'string') return undefined;
        var v = real.getItem(prefix + k);
        return v === null ? undefined : v;
      },
      set: function (t, k, v) { if (typeof k === 'string') real.setItem(prefix + k, String(v)); return true; },
      has: function (t, k) { return Object.prototype.hasOwnProperty.call(api, k) || k === 'length' || (typeof k === 'string' && real.getItem(prefix + k) !== null); },
      deleteProperty: function (t, k) { if (typeof k === 'string') real.removeItem(prefix + k); return true; },
      ownKeys: function () { return names(); },
      getOwnPropertyDescriptor: function (t, k) {
        if (typeof k !== 'string') return undefined;
        var v = real.getItem(prefix + k);
        return v === null ? undefined : { value: v, writable: true, enumerable: true, configurable: true };
      }
    });
  }
  function swap(name) {
    var real;
    try { real = window[name]; } catch (e) { return; }
    var shim = scoped(real, 'cu-archive-' + V + ':');
    try { Object.defineProperty(window, name, { configurable: true, enumerable: true, get: function () { return shim; } }); } catch (e) {}
  }
  swap('localStorage');
  swap('sessionStorage');

  // No service worker: the current version's one keeps the offline copy; an archived one would replace it.
  try {
    var sw = navigator.serviceWorker;
    if (sw) {
      // A promise that never settles: older pages show "Offline setup failed" on a refusal.
      var none = function () { return new Promise(function () {}); };
      Object.defineProperty(sw, 'register', { configurable: true, value: none });
    }
  } catch (e) {}
  // Older versions ask to install the app or turn on notifications; neither applies here.
  try { if (window.Notification) Object.defineProperty(window.Notification, 'requestPermission', { configurable: true, value: function () { return Promise.resolve('denied'); } }); } catch (e) {}
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); e.stopImmediatePropagation(); }, true);

  function badge() {
    if (document.getElementById('cuArchiveBadge')) return;
    var css = document.createElement('style');
    // !important throughout: older pages style every link and button, and the badge must look the same on all of them.
    css.textContent = '#cuArchiveBadge{all:initial;position:fixed!important;z-index:2147483000!important;display:flex!important;align-items:center;gap:6px;box-sizing:border-box;font:700 12px/1.2 Inter,system-ui,-apple-system,sans-serif!important;color:#f6efdf!important;background:#0f2219f0!important;border:1px solid #e5c58299!important;box-shadow:0 6px 18px #0009!important;-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);white-space:nowrap;opacity:1!important;filter:none!important;pointer-events:auto!important;transition:all .25s ease}'
      + '#cuArchiveBadge.open{top:calc(env(safe-area-inset-top) + 8px);left:50%;transform:translateX(-50%);max-width:calc(100vw - 16px);padding:4px 4px 4px 12px;border-radius:999px}'
      + '#cuArchiveBadge.chip{bottom:calc(env(safe-area-inset-bottom) + 96px);left:max(8px,env(safe-area-inset-left));padding:0 10px;height:30px;border-radius:999px;cursor:pointer}'
      + '#cuArchiveBadge .t{all:unset;font:inherit;color:#f6efdf!important}'
      + '#cuArchiveBadge a{all:unset;cursor:pointer;font:800 12px/1 Inter,system-ui,sans-serif!important;color:#1b1405!important;background:#e5c582!important;border-radius:999px;padding:7px 11px;opacity:1!important}'
      + '#cuArchiveBadge a.ghost{background:transparent!important;color:#e5c582!important;border:1px solid #e5c58280}'
      + '#cuArchiveBadge button{all:unset;cursor:pointer;width:26px;height:26px;display:grid;place-items:center;border-radius:50%;color:#c9d6c9!important;font:400 16px/1 system-ui,sans-serif!important}'
      + '#cuArchiveBadge.chip a,#cuArchiveBadge.chip button{display:none}'
      + '@media (prefers-reduced-motion:reduce){#cuArchiveBadge{transition:none}}@media print{#cuArchiveBadge{display:none!important}}';
    var b = document.createElement('div');
    b.id = 'cuArchiveBadge';
    b.className = 'open';
    b.setAttribute('role', 'note');
    b.innerHTML = '<span class="t">Version ' + FULL + ' · archive</span><a class="ghost" href="/v/">Versions</a><a href="/">Latest</a><button type="button" aria-label="Make smaller">×</button>';
    var timer = 0;
    function chip() { clearTimeout(timer); b.className = 'chip'; b.querySelector('.t').textContent = V + ' archive'; b.setAttribute('title', 'Version ' + FULL + ': tap for the newest version'); }
    function open() { b.className = 'open'; b.querySelector('.t').textContent = 'Version ' + FULL + ' · archive'; clearTimeout(timer); timer = setTimeout(chip, 6000); }
    b.querySelector('button').addEventListener('click', function (e) { e.stopPropagation(); chip(); });
    b.addEventListener('click', function () { if (b.className === 'chip') open(); });
    document.documentElement.appendChild(css);
    document.documentElement.appendChild(b);
    timer = setTimeout(chip, 6000);
  }
  if (document.body) badge(); else document.addEventListener('DOMContentLoaded', badge);
})();

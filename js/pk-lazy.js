// ════════════════════════════════════════════════════════════════════
// pk-lazy.js · the code of pages not shown on arrival loads when the page is first opened.
// The site opens on Today: the scripts of the tools, the maps, the game… (≈ 1 MB) no longer load with it.
//   PKLazy.BUNDLES                page id (or name) → its scripts, in order; one list for everything loaded later
//   PKLazy.missing(id)            true while a script of `id` has not run yet
//   PKLazy.load(id)               Promise, resolved once every script of `id` has run (the spinner shows meanwhile)
//   PKLazy.idle()                 Promise, resolved once nothing is loading (a tab to click after a navigation)
//   PKLazy.nav() / still(n)       a navigation's number / whether no other navigation came after it
// Navigation waits for it: js/nav-v2.js go() loads a route's page first, then opens it; window.showPage (search,
// links inside pages, the catalogue's "open page") is gated below once the site has loaded. A widget of the dashboards
// that draws with a page's code loads it the same way (js/dash-widgets.js, fr-spiral).
// A late script that waits for the window 'load' or 'DOMContentLoaded' (both long past) gets its handler called once
// all its bundle has run, as it would have at the site's start.
// tests/test_site_logic.py checks that every script here exists, is not also in index.html, that each page id is a page,
// and that a page, a showPage() call and a widget load their code.
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  const LEAFLET = 'js/vendor/leaflet.js', SPIRAL = 'js/spiral.js', CARBON = 'js/tool-carbon.js', BESS = ['js/bess.js', 'js/bess-boa.js'];
  const BUNDLES = {
    map: [LEAFLET, 'js/power-map.js'],                  // Power system › Map (Leaflet is 0.43 MB)
    fcst: ['js/tool-forecast.js'],                       // Tools › Forecast (a curve file is read with tool-carbon's reader, loaded then)
    carbonfoot: [CARBON],                                // Tools › Carbon footprint; also the curve reader (PKLoadCurve) of the PPA pricer and the forecast
    replay: ['js/replay.js'],                            // Power system › Replay
    bilan: [SPIRAL, 'js/bilan.js'],                      // Power system › Yearly review, with the spiral
    infographics: [SPIRAL],                              // beta › Infographics
    spiral: [SPIRAL],                                    // the fr-spiral widget of the dashboards
    games: ['js/esheep.js'],                             // Games
    bess: BESS, boa: BESS,                               // Batteries (Europe, index) and BESS revenues (bess-boa uses PKBess)
    analysis: ['js/market-analysis.js'],                 // Intelligence › Market analysis
  };
  const state = new Map();   // src → Promise (loading or done)
  const done = new Set();
  let inflight = 0, waiters = [], late = [];
  const T = (fr, en) => (!window.PKI18n || PKI18n.lang !== 'en') ? fr : en;

  // a handler for an event already past, added by a late script: kept, called once the bundle has run
  const lateScript = () => { const s = document.currentScript; return !!(s && s.dataset && s.dataset.pkLazy); };
  const wAdd = window.addEventListener, dAdd = document.addEventListener;
  window.addEventListener = function (type, fn, opt) {
    if (type === 'load' && document.readyState === 'complete' && lateScript()) { late.push([fn, window, 'load']); return; }
    return wAdd.apply(this, arguments);
  };
  document.addEventListener = function (type, fn, opt) {
    if (type === 'DOMContentLoaded' && document.readyState !== 'loading' && lateScript()) { late.push([fn, document, 'DOMContentLoaded']); return; }
    return dAdd.apply(this, arguments);
  };
  const flushLate = () => {
    const q = late; late = [];
    q.forEach(([fn, target, type]) => { try { if (typeof fn === 'function') fn.call(target, new Event(type)); else if (fn && fn.handleEvent) fn.handleEvent(new Event(type)); } catch (e) { console.warn('[PKLazy] ' + type + ' handler', e); } });
  };

  function script(src) {
    if (state.has(src)) return state.get(src);
    const p = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.async = false; s.dataset.pkLazy = '1';   // async false: the scripts run in the order asked
      s.onload = () => { done.add(src); res(); };
      s.onerror = () => { state.delete(src); s.remove(); rej(new Error('script not loaded: ' + src)); };
      document.body.appendChild(s);
    });
    state.set(src, p);
    return p;
  }

  // the site's spinner, over the page, when loading takes more than a moment
  let pill = null, pillT = null;
  const showWait = () => {
    if (pillT || pill) return;
    pillT = setTimeout(() => {
      pillT = null; if (!inflight) return;
      pill = document.createElement('div'); pill.className = 'pk-lazy-wait'; pill.setAttribute('role', 'status');
      pill.innerHTML = '<span class="spinner"></span>' + T('Chargement de la page…', 'Loading the page…');
      document.body.appendChild(pill);
    }, 150);
  };
  const hideWait = () => { if (pillT) { clearTimeout(pillT); pillT = null; } if (pill) { pill.remove(); pill = null; } };
  const notice = () => {
    const n = document.createElement('div'); n.className = 'pk-lazy-wait pk-lazy-err'; n.setAttribute('role', 'alert');
    n.textContent = T('La page n’a pas pu se charger entièrement (réseau ?). Rechargez pour réessayer.', 'The page could not load fully (network?). Reload to try again.');
    document.body.appendChild(n); setTimeout(() => n.remove(), 6000);
  };

  const list = id => BUNDLES[id] || [];
  const missing = id => list(id).some(src => !done.has(src));
  function load(id) {
    const srcs = Array.isArray(id) ? id : list(id);
    if (!srcs.some(src => !done.has(src))) return Promise.resolve();
    inflight++; showWait();
    return Promise.all(srcs.map(script)).then(() => { flushLate(); }, e => { flushLate(); console.warn('[PKLazy]', e); notice(); })
      .then(() => { if (--inflight === 0) { hideWait(); const w = waiters; waiters = []; w.forEach(f => f()); } });
  }
  const idle = () => inflight ? new Promise(res => waiters.push(res)) : Promise.resolve();
  // a navigation asked while a page's code loads wins over it: each navigation takes a number, a waiting one goes on
  // only if no other came after it
  let seq = 0;
  const nav = () => ++seq, still = n => n === seq;

  window.PKLazy = { BUNDLES, missing, load, idle, nav, still };

  // window.showPage for every other caller (search, links inside pages, a dashboard's "open page"): the page's code
  // first, then the page. Installed after js/nav-v2.js has wrapped it (window load + 30 ms), so it is the outer one.
  wAdd.call(window, 'load', () => setTimeout(() => {
    const inner = window.showPage; if (typeof inner !== 'function') return;
    const gate = function (id) {
      const n = nav();
      if (missing(id)) { const self = this, args = arguments; load(id).then(() => { if (still(n)) window.showPage.apply(self, args); }); return; }
      return inner.apply(this, arguments);
    };
    window.showPage = gate;
  }, 40));
})();

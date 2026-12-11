// ════════════════════════════════════════════════════════════════════
// SITE SCOPE — "All" (Europe) or one country (France, Germany, Belgium…).
// Any country: its zone / country selectors preset, zone filters on it, comparisons on it and
// its neighbours. France also has its own landing page and menu order (below).
// The France tab no longer opens a separate dashboard: it switches the
// whole site to a French preset, remembered per browser.
//   · landing page: France Morning;
//   · every page opens on France: zone / country selectors set to FR the
//     first time the page is shown (a selector the user changes is left
//     alone afterwards); zone filters of boards and tables (day-ahead,
//     negative prices, generation mix, news, ticker) on France only;
//     comparison views keep France and its neighbours;
//   · menu: French pages first, pages without French data hidden;
//   · a "France" pill in the top bar to go back to All.
// The previous France dashboard stays reachable from France Morning
// (PKScope.openLegacy) until it is retired.
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  const KEY = 'pk-scope';
  // country → its bidding zone (what the selectors and filters use) and the zones it is coupled with
  const C = {
    FR: { name: 'France', z: 'FR', nb: ['FR', 'DE_LU', 'BE', 'NL', 'CH', 'IT_NORD', 'ES'] },
    DE: { name: 'Germany', z: 'DE_LU', alt: ['DE'], nb: ['DE_LU', 'FR', 'NL', 'BE', 'AT', 'PL', 'CZ', 'DK_W', 'CH'] },
    BE: { name: 'Belgium', z: 'BE', nb: ['BE', 'FR', 'NL', 'DE_LU'] },
    NL: { name: 'Netherlands', z: 'NL', nb: ['NL', 'BE', 'DE_LU', 'DK_W', 'NO_1'] },
    ES: { name: 'Spain', z: 'ES', nb: ['ES', 'PT', 'FR'] },
    PT: { name: 'Portugal', z: 'PT', nb: ['PT', 'ES', 'FR'] },
    IT: { name: 'Italy (North)', z: 'IT_NORD', alt: ['IT', 'IT_NORTH'], nb: ['IT_NORD', 'FR', 'CH', 'AT', 'SI'] },
    CH: { name: 'Switzerland', z: 'CH', nb: ['CH', 'FR', 'DE_LU', 'AT', 'IT_NORD'] },
    AT: { name: 'Austria', z: 'AT', nb: ['AT', 'DE_LU', 'CZ', 'HU', 'SI', 'CH', 'IT_NORD'] },
    PL: { name: 'Poland', z: 'PL', nb: ['PL', 'DE_LU', 'CZ', 'SK'] },
  };
  const FR_ZONES = C.FR.nb;
  const ls = { get() { try { return localStorage.getItem(KEY); } catch (_) { return null; } }, set(v) { try { localStorage.setItem(KEY, v); } catch (_) {} } };
  const valid = v => C[v] ? v : 'all';

  // ── favourite zones (owner, decision D11, 10 Dec. 2026): the reader picks 1 to 3 day-ahead zones once (Settings ›
  // Display, or the prompt on Home), kept in this browser (pk-fav-zones). Home and Today show their prices first, the
  // zone filters open on the first one when the reader has chosen nothing else, new alerts are offered on them. None set:
  // the site as before. The zones are those of the day-ahead files (data/history/daily/<D>.json).
  const FAV_KEY = 'pk-fav-zones', FAV_MAX = 3;
  const FAV_Z = [['FR', 'France', 'France'], ['DE_LU', 'Allemagne', 'Germany'], ['BE', 'Belgique', 'Belgium'], ['NL', 'Pays-Bas', 'Netherlands'],
    ['ES', 'Espagne', 'Spain'], ['PT', 'Portugal', 'Portugal'], ['IT_NORD', 'Italie Nord', 'Italy North'], ['IT_SICI', 'Italie Sicile', 'Italy Sicily'], ['CH', 'Suisse', 'Switzerland'],
    ['AT', 'Autriche', 'Austria'], ['PL', 'Pologne', 'Poland'], ['CZ', 'Tchéquie', 'Czechia'], ['SK', 'Slovaquie', 'Slovakia'], ['HU', 'Hongrie', 'Hungary'], ['SI', 'Slovénie', 'Slovenia'],
    ['HR', 'Croatie', 'Croatia'], ['RO', 'Roumanie', 'Romania'], ['BG', 'Bulgarie', 'Bulgaria'], ['GR', 'Grèce', 'Greece'], ['RS', 'Serbie', 'Serbia'], ['ME', 'Monténégro', 'Montenegro'],
    ['MK', 'Macédoine du Nord', 'North Macedonia'], ['DK_W', 'Danemark Ouest', 'Denmark West'], ['DK_E', 'Danemark Est', 'Denmark East'], ['NO_1', 'Norvège Sud-Est', 'Norway South-East'],
    ['SE', 'Suède', 'Sweden'], ['FI', 'Finlande', 'Finland'], ['EE', 'Estonie', 'Estonia'], ['LV', 'Lettonie', 'Latvia'], ['LT', 'Lituanie', 'Lithuania']];
  const favEN = () => !!(window.PKI18n && PKI18n.lang === 'en');
  const favT = (fr, en) => (favEN() ? en : fr);
  const favName = z => { const r = FAV_Z.find(x => x[0] === z); return r ? r[favEN() ? 2 : 1] : z; };
  const favRead = () => { let v = null; try { v = JSON.parse(localStorage.getItem(FAV_KEY) || 'null'); } catch (_) { v = null; }
    return Array.isArray(v) ? v.filter((z, i) => typeof z === 'string' && FAV_Z.some(x => x[0] === z) && v.indexOf(z) === i).slice(0, FAV_MAX) : []; };
  const favCountry = z => Object.keys(C).find(k => C[k].z === z) || null;   // DE_LU → DE: the country of the zone selector at the top
  const favScope = () => { const f = favRead()[0]; return (f && favCountry(f)) || 'all'; };
  const favEsc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // the picker: the zones chosen (a chip each, ✕ removes it) and a list to add one, up to three
  function favPicker(host, list, onChange) {
    let cur = (list || []).slice(0, FAV_MAX);
    const draw = () => {
      host.innerHTML = `<div class="pk-fav-pick" translate="no"><div class="pk-fav-chips">${cur.map((z, i) => `<span class="pk-fav-chip"><b aria-hidden="true">★</b>${favEsc(favName(z))}<small>${i ? '' : favT('par défaut', 'default')}</small><button type="button" data-fav-rm="${z}" aria-label="${favT('Retirer ', 'Remove ') + favEsc(favName(z))}">✕</button></span>`).join('')}`
        + (cur.length < FAV_MAX ? `<select class="pk-fav-add" aria-label="${favT('Ajouter une zone favorite', 'Add a favourite zone')}"><option value="">${cur.length ? favT('+ Ajouter une zone', '+ Add a zone') : favT('Choisir une zone…', 'Choose a zone…')}</option>${FAV_Z.filter(x => !cur.includes(x[0])).map(x => `<option value="${x[0]}">${favEsc(favName(x[0]))}</option>`).join('')}</select>` : '')
        + `</div><div class="pk-fav-hint">${cur.length ? favT('La première ouvre les filtres de zone. Jusqu’à 3 zones.', 'The first one opens the zone filters. Up to 3 zones.') : favT('1 à 3 zones : leurs prix passent en premier.', '1 to 3 zones: their prices come first.')}</div></div>`;
      host.querySelectorAll('[data-fav-rm]').forEach(b => b.addEventListener('click', () => { cur = cur.filter(z => z !== b.dataset.favRm); draw(); onChange(cur.slice()); }));
      const add = host.querySelector('.pk-fav-add');
      if (add) add.addEventListener('change', () => { if (add.value && !cur.includes(add.value)) { cur.push(add.value); draw(); onChange(cur.slice()); const n = host.querySelector('.pk-fav-add'); if (n) n.focus(); } });
    };
    draw();
  }
  window.PKFav = {
    MAX: FAV_MAX,
    ZONES: FAV_Z.map(x => x[0]),
    list: favRead,
    first: () => favRead()[0] || null,
    has: z => favRead().includes(z),
    name: favName,
    country: favCountry,
    // favourites first, in the reader's order, then the rest as they were
    order(arr, key) { const f = favRead(), k = typeof key === 'function' ? key : (key ? x => x[key] : x => x);
      if (!f.length) return arr.slice();
      return arr.map((x, i) => [x, i]).sort((a, b) => { const fa = f.indexOf(k(a[0])), fb = f.indexOf(k(b[0])); return (fa < 0 ? 99 : fa) - (fb < 0 ? 99 : fb) || a[1] - b[1]; }).map(x => x[0]); },
    set(list) {
      const v = (list || []).filter((z, i, l) => FAV_Z.some(x => x[0] === z) && l.indexOf(z) === i).slice(0, FAV_MAX);
      try { if (v.length) localStorage.setItem(FAV_KEY, JSON.stringify(v)); else localStorage.removeItem(FAV_KEY); } catch (_) {}
      // the zone at the top follows the first favourite while the reader has not chosen one there
      if (!ls.get() && typeof followFav === 'function') followFav();
      document.dispatchEvent(new CustomEvent('pk-fav-change', { detail: v }));
      return v;
    },
    picker: favPicker,
  };

  let scope = (() => { const s = ls.get(); return s ? valid(s) : favScope(); })();
  const one = () => scope === 'all' ? null : new Set([C[scope].z]);   // zone filter of boards and tables
  let preset = new Set();          // pages whose selectors were set for this activation
  const userSet = new WeakSet();   // selectors the user changed by hand
  let legacy = false;

  document.addEventListener('change', e => { if (e.isTrusted && e.target && e.target.tagName === 'SELECT') userSet.add(e.target); }, true);

  function tabs(name) {
    document.querySelectorAll('.nav-tab').forEach(t => t.classList.toggle('active', t.dataset.dash === name));
  }
  function pill() {
    let p = document.getElementById('pk-scope-pill');
    if (scope === 'all' || document.getElementById('pk-zone')) { if (p) p.remove(); return; }
    if (!p) {
      p = document.createElement('button');
      p.id = 'pk-scope-pill'; p.type = 'button'; p.className = 'pk-scope-pill';
      p.title = 'France view: pages open on France. Click to show all of Europe.';
      p.innerHTML = '🇫🇷 France <span aria-hidden="true">×</span>';
      p.addEventListener('click', () => window.switchDashboard('all'));
      const anchor = document.getElementById('pk-status-badge');
      if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(p, anchor); else document.body.appendChild(p);
    }
  }
  function applyChrome() {
    document.body.classList.toggle('pk-scope-fr', scope === 'FR');
    document.body.classList.toggle('pk-scope-c', scope !== 'all');
    pill();
  }
  function priceZones() {
    if (typeof setUserZones !== 'function') return;
    if (scope !== 'all') setUserZones(C[scope].nb);
    else setUserZones(window.PK_DEFAULT_PRICE_ZONES || ['FR', 'DE_LU', 'BE', 'NL', 'ES', 'PT', 'IT_NORD']);
  }
  // Set the page's zone / country selectors to the country (retried while options load).
  function presetPage(id) {
    if (scope === 'all' || preset.has(id)) return;
    const c = C[scope], codes = [c.z, scope].concat(c.alt || []).flatMap(v => [v, v.toLowerCase()]);
    preset.add(id);
    const run = () => {
      const page = document.getElementById('page-' + id); if (!page) return;
      page.querySelectorAll('select').forEach(sel => {
        if (userSet.has(sel)) return;
        const opt = Array.from(sel.options).find(o => codes.includes(o.value));
        if (!opt || sel.value === opt.value) return;
        sel.value = opt.value;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      });
    };
    [60, 900, 2500].forEach(t => setTimeout(run, t));
  }
  // Multi-zone filters that are not comparisons: France only in the France
  // view, back to their defaults in All. Comparison views (cross-zone
  // analysis, daily compare, multi-zone history) use the user zone set:
  // France and its neighbours. Each step is retried while the module loads.
  const FILTERS = {
    prices() {   // day-ahead board table and its key figures
      if (!window._pricesSorted || typeof applyZoneFilter !== 'function') return false;
      window._pricesZoneFilter = one(); applyZoneFilter(); return true;
    },
    negatives() { if (typeof window.negSetZones !== 'function') return false; window.negSetZones(scope === 'all' ? null : [C[scope].z]); return true; },
    genmix() {
      let ok = false;
      // a country without generation data keeps every zone rather than an empty board
      const has = zs => scope === 'all' || zs.includes(C[scope].z);
      if (typeof window.gmApplyZoneFilter === 'function' && (window._gmBoardData || window._genmixData)) { window.gmApplyZoneFilter(has(Object.keys(window._gmBoardData || window._genmixData || {})) ? one() : null); ok = true; }
      if (typeof window.gmhApplyZoneFilter === 'function' && (window._gmhAllZones || []).length) { window.gmhApplyZoneFilter(has(window._gmhAllZones) ? one() : null); ok = true; }
      return ok;
    },
    news() {
      if (typeof filterNews !== 'function') return false;
      const bs = Array.from(document.querySelectorAll('#page-news .filter-btn')), all = bs.find(b => /^(All|Tout)$/.test(b.textContent.trim()));
      const btn = (scope !== 'all' && bs.find(b => b.textContent.trim() === C[scope].name || (scope === 'FR' && /France/.test(b.textContent)))) || all;
      if (!btn) return false; btn.click(); return true;
    },
    compare() { if (typeof setUserZones !== 'function') return false; priceZones(); return true; },
    ticker() {
      try {
        if (typeof renderTicker !== 'function') return false;
        tickerZoneFilter = one();   // ticker.js global
        renderTicker();
        if (typeof buildTickerZoneList === 'function' && typeof pricesData !== 'undefined' && pricesData) buildTickerZoneList(pricesData);
        return true;
      } catch (_) { return false; }
    },
  };
  const PAGE_FILTERS = { prices: ['prices', 'negatives', 'compare'], genmix: ['genmix'], news: ['news'] };
  function runFilter(name) {
    let n = 0;
    const tick = () => { let ok = false; try { ok = FILTERS[name](); } catch (e) { ok = false; } if (!ok && ++n < 12) setTimeout(tick, 700); };
    tick();
  }
  function runFiltersFor(id) { (PAGE_FILTERS[id] || []).forEach(runFilter); }

  function setScope(s) {
    scope = s; ls.set(s); preset = new Set();
    applyChrome(); priceZones();
    Object.keys(FILTERS).forEach(runFilter);
  }
  // favourites changed and no zone chosen at the top: the site's zone becomes the first favourite (nothing stored)
  function followFav() {
    const s = favScope(); if (s === scope) return;
    scope = s; preset = new Set();
    applyChrome(); priceZones();
    Object.keys(FILTERS).forEach(runFilter);
    const p = document.querySelector('.page.active'), id = p ? p.id.replace('page-', '') : null;
    if (id && scope !== 'all') { presetPage(id); preset.add('f:' + id); runFiltersFor(id); }
  }

  window.PKScope = {
    get: () => scope,
    zone: () => scope === 'all' ? null : C[scope].z,
    zones: () => scope === 'all' ? null : C[scope].nb.slice(),
    countries: () => Object.keys(C).map(k => [k, C[k].name]),
    openLegacy() { legacy = true; origSwitch('france'); },
    // zone choice of the top bar (js/nav-v2.js): switch the scope, stay on the page
    set(s) {
      setScope(valid(s));
      const p = document.querySelector('.page.active'), id = p ? p.id.replace('page-', '') : null;
      if (id && scope !== 'all') { presetPage(id); preset.add('f:' + id); runFiltersFor(id); }
    },
  };

  // ── hook into the existing navigation (after news.js has wrapped showPage) ──
  let origSwitch = null;
  window.addEventListener('load', () => setTimeout(() => {
    origSwitch = window.switchDashboard;
    window.switchDashboard = function (tab, btn) {
      if (tab === 'france') { setScope('FR'); legacy = false; window.showPage('morning'); return; }
      if (tab === 'all') { setScope('all'); return origSwitch('all', btn); }
      return origSwitch(tab, btn);
    };
    if (typeof window.prSelectSubdomain === 'function') {
      const innerSub = window.prSelectSubdomain;
      window.prSelectSubdomain = function (d) { const r = innerSub.apply(this, arguments); if (scope !== 'all') runFiltersFor('prices'); return r; };
    }
    const innerShow = window.showPage;
    window.showPage = function (id) {
      innerShow(id);
      if (scope !== 'all') { if (scope === 'FR') tabs('france'); presetPage(id); if (!preset.has('f:' + id)) { preset.add('f:' + id); runFiltersFor(id); } }
    };
    applyChrome();
    if (scope !== 'all') { priceZones(); runFilter('ticker'); if (scope === 'FR' && !window.PKNav) window.showPage('morning'); }
  }, 0));

  const css = document.createElement('style');
  css.textContent = `
  .pk-fav-pick{display:flex;flex-direction:column;gap:6px}
  .pk-fav-chips{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
  .pk-fav-chip{display:inline-flex;align-items:center;gap:6px;padding:4px 4px 4px 10px;border-radius:999px;border:1px solid var(--accent,#FFD166);background:var(--accent-dim,rgba(255,209,102,.12));color:var(--text);font-size:12.5px;font-weight:600;white-space:nowrap}
  .pk-fav-chip b{color:var(--accent,#FFD166);font-size:12px}
  .pk-fav-chip small{font-weight:400;color:var(--text3);font-size:10.5px}
  .pk-fav-chip small:empty{display:none}
  .pk-fav-chip button{border:0;background:none;color:var(--text3);cursor:pointer;font-size:11px;min-width:24px;min-height:24px;border-radius:50%}
  .pk-fav-chip button:hover{color:var(--text);background:var(--bg3)}
  .pk-fav-add{background:var(--bg3);border:1px solid var(--border2);border-radius:999px;color:var(--text);font:inherit;font-size:12.5px;padding:5px 10px;max-width:100%}
  .pk-fav-hint{font-size:11.5px;color:var(--text3)}
  .ob .pk-fav-hint{display:none}
  .pk-fav-star{color:var(--accent,#FFD166);margin-right:3px}
  .pk-scope-pill{display:inline-flex;align-items:center;gap:6px;margin-right:8px;padding:4px 10px;border-radius:999px;border:1px solid rgba(20,211,169,.45);background:rgba(20,211,169,.10);color:#14D3A9;font-size:11px;font-weight:600;cursor:pointer;white-space:nowrap}
  .pk-scope-pill span{opacity:.7;font-size:13px;line-height:1}
  .pk-scope-pill:hover{background:rgba(20,211,169,.18)}
  body.pk-scope-fr #sec-power-items{display:flex;flex-direction:column}
  body.pk-scope-fr #nav-morning{order:-4} body.pk-scope-fr #nav-frsystem{order:-3} body.pk-scope-fr #nav-regions{order:-2}
  body.pk-scope-fr #nav-imbalance{display:none}
  /* Board key figures about other countries: hidden in the France view (the
     comparison sections below keep them) */
  body.pk-scope-fr #kpicard-de, body.pk-scope-fr #kpicard-avg, body.pk-scope-fr #kpicard-max, body.pk-scope-fr #kpicard-min{display:none}
  body.pk-scope-fr .neg-kpi-other{display:none}
  /* Top bar: keep the centred tabs clear of the right-hand badges */
  @media (max-width:1700px){.topbar-right{gap:10px}.pk-status-badge .pk-status-txt{display:none}.pk-status-badge::after{content:attr(data-short)}}
  @media (max-width:1500px) and (min-width:761px){.topbar-right .clock{display:none}}
  @media (max-width:760px){.pk-scope-pill{padding:3px 8px;font-size:10px;margin-right:4px}}
  `;
  document.head.appendChild(css);
})();

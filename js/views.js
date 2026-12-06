// ════════════════════════════════════════════════════════════════════
// PAGE VIEWS — the Prices › Day-Ahead model everywhere: the sticky bar
// carries view tabs (Daily / Historical / …) and only the sections of the
// chosen view are shown, instead of every section stacked on the page.
// Each entry: page id (or "page:subdomain") → [[tab label, [section ids], group?]]. Tabs of the same group
// sit under one tab, as a row of sub-tabs (the PPA pricer's methods).
// The last view chosen on a page is kept for the browser session.
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  const VIEWS = {
    morning: [['Quick look', ['mrn-quick']], ['Discovery', ['mrn-learn']], ['Expert', ['mrn2', 'hs-morning-2', 'hs-morning-fund', 'hs-morning-3', 'hs-morning-4', 'hs-morning-fc', 'hs-morning-idx']]],
    'prices:forward': [['Board', ['hs-prfwd-read', 'hs-prfwd-board']], ['Comparison', ['hs-prfwd-compare']], ['Calendar contracts', ['hs-cal-contracts']]],
    // Spreads: the battery spreads TB1–TB4 first, then the intraday spread, on one page without tabs (note 88)
    'prices:spread': [],
    renewables: [['Daily', ['hs-renewables-0']], ['Historical', ['hs-renewables-1']], ['M0 & tenders', ['hs-renewables-2']], ['Cannibalisation', ['hs-renewables-cannib']], ['Forward capture', ['hs-renewables-capfwd']], ['Europe', ['hs-renewables-eu']]],
    // outages live on Outages & REMIT only (notes 71, 98, 99): Nuclear keeps availability and output, and a link
    nuclear: [['Availability', ['hs-nuclear-0', 'hs-nuclear-1']]],
    capacity: [['By year', ['hs-capacity-0']], ['Comparison', ['hs-capacity-1']]],
    frsystem: [['Daily', ['hs-frsystem-0']], ['Historical', ['hs-frsystem-1']]],
    // Consumption: the day, the grid operators' forecast, the history since 2015 (note 100)
    load: [['Daily', ['hs-load-0']], ['Forecast', ['hs-load-fc']], ['History', ['hs-load-hist']]],
    regions: [['Daily', ['hs-regions-0']], ['Capacity & consumption', ['hs-regions-1']]],
    crossborder: [['Daily', ['hs-crossborder-0']], ['Borders', ['hs-crossborder-1']]],
    // Balancing (owner, 6 Dec. 2026): the imbalance prices with the largest gaps of the day (note 244), the reserve prices
    // (js/reserves.js), the mFRR activations (note 61)
    imbalance: [['Imbalance prices', ['hs-imbalance-0', 'hs-imbalance-1']], ['Reserves', ['hs-imbalance-res']], ['Activations', ['hs-imbalance-fr']]],
    eua: [['Overview', ['hs-eua-0']], ['Gas', ['hs-eua-1']], ['Coal & oil', ['hs-eua-2']]],
    euafwd: [['Curves', ['hs-euafwd-0']], ['TTF contracts & settlements', ['hs-euafwd-ttf', 'hs-euafwd-1']]],   // TTF forwards and settlements together (notes 47, 64)
    spark: [['Daily', ['hs-spark-0']], ['Historical', ['hs-spark-1']]],
    wxcities: [['Daily', ['hs-wxcities-0', 'hs-wxcities-1']], ['5-week outlook', ['hs-wxcities-outlook']], ['Hydro reservoirs', ['hs-wxcities-hydro']]],
    wxhdd: [['Daily', ['hs-wxhdd-0']], ['Weekly', ['hs-wxhdd-1']]],
    remit: [['Outages', ['hs-nuclear-u', 'hs-remit-u']], ['Platforms', ['hs-remit-1']]],
    status: [['Sources', ['hs-status-0']], ['Feed problems', ['hs-status-1']]],
    // the PPA pricer: inputs and the price, the park, one tab per method (grouped under Methods), the comparison
    ppapricer: [['Inputs & price', ['hs-pp-in', 'hs-pp-sum']], ['The park', ['hs-pp-park']],
      ['Past discount', ['hs-pp-price', 'hs-pp-pctrisk'], 'Methods'], ['Capacity trend', ['hs-pp-price', 'hs-pp-mkt', 'hs-pp-mc', 'hs-pp-pctrisk'], 'Methods'],
      ['Forward shape', ['hs-pp-price', 'hs-pp-fpc'], 'Methods'], ['Weather simulation', ['hs-pp-price', 'hs-pp-wx'], 'Methods'],
      ['Short-term (monthly)', ['hs-pp-st'], 'Methods'], ['M0-indexed (complément)', ['hs-pp-cr'], 'Methods'], ['Methodology', ['hs-pp-doc'], 'Methods'],
      ['Compare & price', ['hs-pp-cmp', 'hs-pp-roll']]],
    // the index is a tool (Tools › BESS index opens it, note 87): last here, Batteries opens on Europe
    bess: [['Europe', ['hs-bess-eu']], ['Day-ahead value', ['hs-bess-da', 'hs-bess-years']], ['Reserves', ['hs-bess-res']], ['Revenue streams', ['hs-bess-streams']], ['Capacity mechanism', ['hs-bess-cm']], ['Method', ['hs-bess-method']], ['Index', ['hs-bess-idx']]],
    boa: [['Inputs & result', ['hs-bess-boa-in']], ['The battery', ['hs-bess-boa-batt']], ['Contract structures', ['hs-bess-boa-out']]],
    fcst: [['Site & forecast', ['hs-fc-in', 'hs-fc-out']], ['Price this park', ['hs-fc-price']], ['How good is it', ['hs-fc-bt']]],
    carbonfoot: [['Your data', ['hs-cf-input']], ['Overview', ['hs-cf-ov']], ['Consumption', ['hs-cf-cons']], ['Carbon', ['hs-cf-carbon']], ['Cost & flexibility', ['hs-cf-cost']], ['Solar & coverage', ['hs-cf-solar']], ['Reporting', ['hs-cf-report']]],
  };
  const KEY = 'pk-view-';

  function setup(key, def) {
    const [pid, sub] = key.split(':');
    const root = sub ? document.querySelector(`#page-${pid} [data-subdomain-panel="${sub}"]`) : document.getElementById('page-' + pid);
    if (!root) return;
    const bar = root.querySelector('.pr-tabs-bar');
    const crumb = bar && bar.querySelector('.pr-breadcrumb');
    if (!crumb || bar.querySelector('.pk-views')) return;
    const present = def.filter(([, ids]) => ids.some(id => document.getElementById(id)));
    if (present.length < 2) return;
    const sep = document.createElement('div'); sep.className = 'pr-tabs-separator';
    const nav = document.createElement('div'); nav.className = 'tabs-nav pk-views'; nav.setAttribute('role', 'tablist');
    const subnav = document.createElement('div'); subnav.className = 'tabs-nav pk-views pk-subviews'; subnav.setAttribute('role', 'tablist');
    const top = [], groups = {};   // top-level buttons: a plain tab, or the first tab of a group standing for the group
    present.forEach(([label, , group], i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'tab-btn'; b.textContent = label; b.setAttribute('role', 'tab');
      b.addEventListener('click', () => show(i));
      if (!group) { nav.appendChild(b); top.push({ b, idx: [i] }); return; }
      subnav.appendChild(b);
      if (!groups[group]) {
        const g = document.createElement('button');
        g.type = 'button'; g.className = 'tab-btn'; g.textContent = group; g.setAttribute('role', 'tab');
        groups[group] = { b: g, idx: [], last: i };
        g.addEventListener('click', () => show(groups[group].last));
        nav.appendChild(g); top.push(groups[group]);
      }
      groups[group].idx.push(i); b.dataset.sub = '1';
    });
    crumb.after(sep); sep.after(nav);
    if (subnav.children.length) { bar.after(subnav); subnav.hidden = true; }
    const subs = [...subnav.children];
    // js/nav-v2.js reads the views of the bar from here (an address naming a view: ?view=, or an old ?v= of the current site)
    nav.dataset.pkViewKey = key;
    nav.pkViews = { labels: present.map(x => x[0]), ids: present.map(x => x[1]), groups: present.map(x => x[2] || ''), show: i => show(i), cur: () => cur };
    let cur = 0;
    function show(i) {
      cur = i;
      const on = new Set(present[i][1]);
      present.forEach(([, ids]) => ids.forEach(id => { const el = document.getElementById(id); if (el) el.style.display = on.has(id) ? '' : 'none'; }));
      // a page can follow the view (the PPA pricer prices with the method of the tab)
      root.dispatchEvent(new CustomEvent('pk-view', { bubbles: true, detail: { key, label: present[i][0], index: i } }));
      top.forEach(t => { const a = t.idx.includes(i); t.b.classList.toggle('active', a); t.b.setAttribute('aria-selected', a ? 'true' : 'false'); });
      const g = present[i][2];
      if (g) groups[g].last = i;
      subnav.hidden = !g;
      subs.forEach(b => { const a = b.textContent === present[i][0] || (window.pkEN && pkEN(b.textContent) === present[i][0]); b.classList.toggle('active', a); b.setAttribute('aria-selected', a ? 'true' : 'false'); });
      try { sessionStorage.setItem(KEY + key, String(i)); } catch (_) {}
      // charts drawn while hidden have no size: resize them once visible
      requestAnimationFrame(() => present[i][1].forEach(id => {
        const el = document.getElementById(id);
        if (el && window.Chart) el.querySelectorAll('canvas').forEach(c => { const ch = Chart.getChart(c); if (ch) ch.resize(); });
      }));
    }
    let start = 0;
    // the tab last opened in this session, else the reader's own default for this page (Settings: the Today page's
    // opening view, localStorage pk-view-default-<key>), else the first
    try { const v = sessionStorage.getItem(KEY + key); start = +(v != null ? v : localStorage.getItem(KEY + 'default-' + key) || 0); } catch (_) {}
    show(Math.min(Math.max(0, start), present.length - 1));
  }

  // Today's three views (Quick look, Discovery, Expert) are all in the HTML: set them up as soon as the page is parsed, so the
  // two hidden views never show stacked while the data loads (8 Nov 2026: CLS 1,44 on a phone, 0,36 on a desktop).
  // The other pages keep the window load, as before (setup() is idempotent).
  const EARLY = ['morning'];
  // the beta (js/beta.js) may give a page another set of views (Today: one view)
  const def = k => (window.PKBeta && PKBeta.on && PKBeta.views && PKBeta.views[k]) || VIEWS[k];
  // An old address of the current site (#tools/ppa?v=2) counts the TOP tabs of VIEWS (a group of tabs is one, it opens
  // its first tab). The beta orders and names its views otherwise: the index gives the current site's view, its English
  // label finds the beta's view of that name, else the beta view holding all its sections (the fewest such sections, so
  // the closest view), else the one holding its first section. Returns the index in the beta's views, or -1.
  const present = d => d.filter(([, ids]) => ids.some(id => document.getElementById(id)));
  function legacyView(key, n) {
    if (!VIEWS[key]) return null;
    const top = [], seen = new Set();
    present(VIEWS[key]).forEach(v => { if (!v[2]) top.push(v); else if (!seen.has(v[2])) { seen.add(v[2]); top.push(v); } });
    return top[n] || null;
  }
  function legacyTarget(key, n, labels, ids) {
    const v = legacyView(key, n); if (!v) return -1;
    const exact = labels.indexOf(v[0]); if (exact >= 0) return exact;
    const have = v[1].filter(id => document.getElementById(id));
    const pick = test => { let best = -1; ids.forEach((s, i) => { if (test(s) && (best < 0 || s.length < ids[best].length)) best = i; }); return best; };
    const all = pick(s => have.every(id => s.includes(id)));
    return all >= 0 ? all : pick(s => s.includes(have[0]));
  }
  window.PKViews = { legacy: VIEWS, legacyView, legacyTarget };
  const early = () => EARLY.forEach(k => { if (VIEWS[k]) setup(k, def(k)); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', early); else early();
  window.addEventListener('load', () => setTimeout(() => Object.keys(VIEWS).forEach(k => setup(k, def(k))), 0));
})();

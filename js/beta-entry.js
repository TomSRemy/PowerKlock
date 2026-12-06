// ════════════════════════════════════════════════════════════════════
// BETA · the entry page of each section (« Vue d'ensemble »), loaded by js/beta.js only when the beta is on.
// (owner, 5 Dec. 2026) « La vue d'ensemble est comme une page d'accueil qui donne quelques graphs, chiffres et tuiles
// qui amènent aux sections complètes ». Since 6 Dec. 2026 (model « Cards », chosen among three mockups) the figures
// and the tiles are one card per page, drawn by js/beta-cards.js; this file builds the page and its one or two key
// charts of the site (the dashboard widgets of js/widgets.js) with their source line.
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  if (!window.PKBeta || !PKBeta.on) return;
  const main = document.querySelector('main.main'); if (!main) return;
  const EN = !!(window.PKI18n && PKI18n.lang === 'en');
  const T = (fr, en) => (EN ? en : fr);
  const UI = () => PKBeta.ui || {};
  // ── pieces ──
  // a chart of the site, drawn by its dashboard widget
  const card = c => '<div class="chart-container fuel-card pkb-ec' + (c.wide ? ' pkb-wide' : '') + '"><div class="fuel-card-head"><div><div class="table-title">' + c.title + '</div>' + (c.sub ? '<div class="fuel-card-sub">' + c.sub + '</div>' : '') + '</div>' +
    (c.src ? '<span class="source-badge">' + c.src + '</span>' : '') + '</div>' + (c.box ? '<div class="pkb-ec-box" data-box="' + c.box + '"></div>'
      : '<div class="pkb-ec-c" data-pkb-own-height="1" style="min-height:' + (c.h || 300) + 'px"><canvas id="' + c.cid + '" data-wid="' + c.wid + '" data-p=\'' + JSON.stringify(c.p || {}) + '\'></canvas></div>') +
    (c.line ? '<div class="pkb-src">' + c.line + '</div>' : '') + '</div>';

  function page(def) {
    const pg = document.createElement('div');
    pg.className = 'page pkb-entry'; pg.id = 'page-' + def.page;
    // the cards of the section, one per page (js/beta-cards.js), then one or two key charts
    pg.innerHTML = '<div class="pkb-ovc-host" id="' + def.page + '-cards"></div>' +
      (def.charts ? '<div class="pr-home-section-label">' + T('Les graphiques clés', 'Key charts') + '</div><div class="pkb-os-g pkb-key' + (def.charts.length > 1 ? ' two' : '') + '">' + def.charts.map(card).join('') + '</div>' : '');
    main.appendChild(pg);
    let done = false;
    const run = async () => {
      if (done || !pg.classList.contains('active')) return; done = true;
      // the charts, one after the other
      await drawCharts();
      for (const b of pg.querySelectorAll('[data-box]')) { try { await def.boxes[b.dataset.box](b); } catch (e) { console.warn('entry box', e); } }
      setTimeout(() => pg.querySelectorAll('canvas[data-wid]').forEach(c => { const ch = window.Chart && Chart.getChart(c); if (ch) ch.resize(); }), 300);
    };
    // (owner, note 212) the zone chosen at the top: every chart that has a zone setting follows it (France when « Europe »)
    const zoneOf = () => { const sel = document.getElementById('pk-zone'), v = sel && sel.value; if (!v || v === 'all') return null;
      const c = v.toUpperCase(), BZ = { DE: 'DE_LU', LU: 'DE_LU', IT: 'IT_NORD', SE: 'SE_3', NO: 'NO_1', DK: 'DK_W' }; return BZ[c] || c; };
    async function drawCharts() {
      for (const cv of pg.querySelectorAll('canvas[data-wid]')) {
        const w = window.PKW && PKW.get(cv.dataset.wid); let p = {}; try { p = JSON.parse(cv.dataset.p || '{}'); } catch (_) {}
        const z = zoneOf(), zp = w && (w.params || []).find(x => x.key === 'zone' || x.key === 'cc' || x.key === 'country');
        if (z && zp) { const opts = (zp.options || []).map(o => Array.isArray(o) ? o[0] : o), want = zp.key === 'zone' ? z : z.slice(0, 2); if (!opts.length || opts.includes(want)) p[zp.key] = want; }
        if (!w) { cv.closest('.pkb-ec').remove(); continue; }
        try {
          if (w.kind === 'html') { const box = cv.parentElement; box.style.height = 'auto'; box.classList.add('pkb-ec-html'); cv.remove(); await w.html(box, PKW.params(cv.dataset.wid, p)); }
          else { await PKW.draw(cv.dataset.wid, cv.id, p);
            // the chart fills its box, whose height follows the row (owner, note 238)
            const ch = window.Chart && Chart.getChart(cv), box = cv.parentElement;
            box.style.height = ''; box.style.maxHeight = 'none'; cv.style.height = '100%';   // the site's chart helper fixes 220 px on the box
            if (ch) { ch.options.maintainAspectRatio = false; ch.resize(); } }
        } catch (e) { console.warn('entry chart', cv.dataset.wid, e); }
      }
    }
    document.addEventListener('change', e => { if (done && e.target && /^pk-zone/.test(e.target.id || '')) setTimeout(() => { if (pg.classList.contains('active')) drawCharts(); else done = false; }, 60); });
    new MutationObserver(run).observe(pg, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('load', () => setTimeout(run, 50));
  }

  // ═══ Gaz & CO₂ ═══
  page({ page: 'pkb-fuels', boxes: { fx: b => { b.classList.add('pkb-fx'); return UI().fuelDiagram ? UI().fuelDiagram(b) : null; } },
    charts: [{ title: T('Du combustible au prix', 'From fuel to price'), sub: T('Ce que coûte une centrale aujourd’hui, face au spot', 'What a plant costs to run today, against the spot'), box: 'fx', wide: true,
      line: T('Calcul PowerKlock : TTF, EUA, charbon API2 et spot day-ahead (ENTSO-E) du jour', 'PowerKlock calculation: today’s TTF, EUA, API2 coal and day-ahead spot (ENTSO-E)') },
    { title: T('EUA et TTF · 3 mois', 'EUA and TTF · 3 months'), src: 'Market data', wid: 'fuel-eua-ttf', cid: 'pkb-fu-c1', p: { period: '3M' }, wide: true,
      line: T('Source : données de marché · quota de CO₂ et gaz TTF, chaque jour de cotation', 'Source: market data · CO₂ allowance and TTF gas, every trading day') }]
  });

  // ═══ ENR & PPA ═══
  page({ page: 'pkb-ren',
    charts: [{ title: T('Référence PPA France · 6 mois', 'French PPA benchmark · 6 months'), src: 'PowerKlock', wid: 'ppa-benchmark', cid: 'pkb-re-c1', p: { win: '6M' },
      line: T('Calcul PowerKlock à partir des forwards et de la capture · PPA pay-as-produced, chaque séance', 'PowerKlock calculation from forwards and capture · pay-as-produced PPA, every session') },
    { title: T('Taux de capture éolien et solaire · 12 mois', 'Wind and solar capture rates · 12 months'), src: 'RTE · ENTSO-E', wid: 'ren-cr', cid: 'pkb-re-c3', p: { zone: 'FR', window: '1Y', style: 'bar' },
      line: T('Source : RTE, ENTSO-E · prix capté face au prix moyen, mois par mois', 'Source: RTE, ENTSO-E · captured price against the average price, month by month') }]
  });

  // ═══ Flexibilité ═══
  page({ page: 'pkb-flex',
    charts: [{ title: T('Indice BESS France · 1 an', 'French BESS index · 1 year'), src: 'PowerKlock', wid: 'bess-index', cid: 'pkb-fl-c1',
      line: T('Calcul PowerKlock sur les prix day-ahead ENTSO-E · valeur d’une batterie optimisée, mois par mois', 'PowerKlock calculation on ENTSO-E day-ahead prices · value of an optimised battery, month by month') },
    { title: T('Spreads batterie TB1 à TB4 · 30 jours', 'Battery spreads TB1 to TB4 · 30 days'), src: 'ENTSO-E', wid: 'bess-spreads', cid: 'pkb-fl-c2', p: { zone: 'FR', n: '30' },
      line: T('Source : ENTSO-E · écart entre les heures les plus chères et les moins chères du jour, France', 'Source: ENTSO-E · gap between the dearest and cheapest hours of the day, France') }]
  });

  // ═══ Système ═══
  page({ page: 'pkb-sys',
    charts: [{ title: T('Production par source et consommation · aujourd’hui', 'Generation by source and demand · today'), src: 'RTE', wid: 'fr-sys-prod', cid: 'pkb-sy-c1', h: 300,
      line: T('Source : RTE éCO2mix · production française par filière et consommation, au quart d’heure', 'Source: RTE éCO2mix · French generation by source and demand, by quarter-hour') }]
  });

  // ═══ Analyse ═══
  // (?ana=a or ?ana=b) the mockups draw this page as a gallery themselves: js/beta-ana-gallery.js
  if (!PKBeta.ana) page({ page: 'pkb-ana', boxes: { sk: async b => { b.classList.add('pkb-sk'); if (window.PKDrivers && PKDrivers.mini) await PKDrivers.mini(b); } },
    // the week's moves the pages explain: spot, Cal+1, gas, carbon, each against a week earlier
    charts: [{ title: T('Fondamentaux → échéances · dernière semaine', 'Fundamentals → maturities · latest week'), src: 'PowerKlock', box: 'sk',
      line: T('Calcul PowerKlock (RTE, ENTSO-E, données de marché) · part de chaque fondamental dans le mouvement de la semaine', 'PowerKlock calculation (RTE, ENTSO-E, market data) · each fundamental’s share in the week’s move') }]
  });
})();

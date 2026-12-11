// Beta: the new page layout of docs/ETAT_DES_LIEUX_STRUCTURES.md, behind a switch in the top bar.
// Off by default: visitors see the site as it is. The owner turns it on with the "Bêta" button (or ?beta=1),
// the choice is kept in this browser, and the page reloads so each layout starts from a clean state.
// The beta only MOVES existing blocks (charts, tables, KPI strips) and renames sections: every chart keeps its
// own code, data and interactions, and nothing is removed. Pages are added one by one once validated.
// Since 20 Nov. 2026 the beta also carries a new shell (js/beta-shell.js, css/beta.css, loaded only when it is on):
// menu by job, search field, path and header on every page, site map, origination line on Today, one chart grid.
// scripts/inventory_site.py and scripts/inventory_diff.py prove that every chart, table and figure is still there.
(function () {
  let on = false;
  try { on = localStorage.getItem('pk-beta') === '1'; } catch (e) { /* storage blocked: beta stays off */ }
  const q = /[?&]beta=([01])/.exec(location.search);
  if (q) { on = q[1] === '1'; try { localStorage.setItem('pk-beta', on ? '1' : '0'); } catch (e) { /* ignore */ } }
  window.PKBeta = { on };
  const T = (fr, en) => (!window.PKI18n || PKI18n.lang !== 'en') ? fr : en;
  const esc = x => String(x == null ? '' : x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  if (on) document.documentElement.classList.add('pk-beta');

  // ── Switch in the top bar ──
  function addButton() {
    const right = document.querySelector('.topbar-right');
    if (!right || document.getElementById('pk-beta-btn')) return;
    const b = document.createElement('button');
    b.type = 'button'; b.id = 'pk-beta-btn';
    b.className = 'pk-theme-btn pk-beta-btn' + (on ? ' on' : '');
    b.textContent = T('Bêta', 'Beta');
    b.title = on ? T('Bêta activée : revenir à la version actuelle', 'Beta on: back to the current version')
                 : T('Essayer la nouvelle organisation des pages', 'Try the new page layout');
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.addEventListener('click', () => {
      try { localStorage.setItem('pk-beta', on ? '0' : '1'); } catch (e) { /* ignore */ }
      // the same address with a #page never reloads by itself: clean the address, then reload
      const u = new URL(location.href); u.searchParams.delete('beta');
      try { history.replaceState(history.state, '', u.toString()); } catch (e) { /* keep the address as it is */ }
      location.reload();
    });
    right.insertBefore(b, right.firstChild);
  }
  addButton();
  if (!on) return;
  // the shell: its style sheet is asked for by js/nav-v2.js before the first paint (never on the public page or a
  // shared dashboard); its script comes here, in order
  if (window.pkBetaShell) {
    if (document.readyState === 'loading') document.write('<script src="js/beta-shell.js"><\/script>');
    else { const sc = document.createElement('script'); sc.src = 'js/beta-shell.js'; document.body.appendChild(sc); }
    if (document.readyState === 'loading') document.write('<script src="js/beta-home.js"><\/script>');
    else { const sc = document.createElement('script'); sc.src = 'js/beta-home.js'; document.body.appendChild(sc); }
    if (document.readyState === 'loading') document.write('<script src="js/beta-entry.js"><\/script>');
    else { const sc = document.createElement('script'); sc.src = 'js/beta-entry.js'; document.body.appendChild(sc); }
    // the cards of every section's entry page (owner, 6 Dec. 2026: model « Cards » chosen among three mockups)
    if (document.readyState === 'loading') document.write('<script src="js/beta-cards.js"><\/script>');
    else { const sc = document.createElement('script'); sc.src = 'js/beta-cards.js'; document.body.appendChild(sc); }
    // Analyses & outils › Vue d'ensemble: a gallery of the section's tools and infographics (owner, 6 Dec. 2026, mockup A)
    if (document.readyState === 'loading') document.write('<script src="js/beta-ana-gallery.js"><\/script>');
    else { const sc = document.createElement('script'); sc.src = 'js/beta-ana-gallery.js'; document.body.appendChild(sc); }
    // Day-ahead › Quotidien « J et J+1 »: the 48 h chart, J | J+1 cards and columns (owner, 4 Dec. 2026)
    if (document.readyState === 'loading') document.write('<script src="js/beta-da48.js"><\/script>');
    else { const sc = document.createElement('script'); sc.src = 'js/beta-da48.js'; document.body.appendChild(sc); }
    // Outils › Pricer PPA: 4 tabs, the five fields, the price that counts, the cascade in 8 bars (notes 173 and 174)
    if (document.readyState === 'loading') document.write('<script src="js/beta-ppa.js"><\/script>');
    else { const sc = document.createElement('script'); sc.src = 'js/beta-ppa.js'; document.body.appendChild(sc); }
    // the two carbon pages, linked: Outils › Empreinte carbone and Système › Intensité carbone (owner, notes 29 and 44, 5 Dec. 2026)
    if (document.readyState === 'loading') document.write('<script src="js/beta-carbon.js"><\/script>');
    else { const sc = document.createElement('script'); sc.src = 'js/beta-carbon.js'; document.body.appendChild(sc); }
    // Renouvelables & PPA › Référence PPA (owner, 5 Dec. 2026, mockup « Référence PPA v2 »)
    if (document.readyState === 'loading') document.write('<script src="js/beta-ppa-ref.js"><\/script>');
    else { const sc = document.createElement('script'); sc.src = 'js/beta-ppa-ref.js'; document.body.appendChild(sc); }
    // Électricité › Capacité, and the links between pages used together (6 Dec. 2026)
    // Formation › Vidéos and Fiches (owner, 8 Dec. 2026): js/beta-learn.js
    // js/beta-mockups.js: the pages of the mockups awaiting the owner's go (their code loads when one is opened)
    ['capacity', 'links', 'learn', 'mockups'].forEach(n => { const u = 'js/beta-' + n + '.js'; if (document.readyState === 'loading') document.write('<script src="' + u + '"><\/script>');
      else { const sc = document.createElement('script'); sc.src = u; sc.async = false; document.body.appendChild(sc); } });
  }
  // Système › Régions enriched (region and month in the bar), Compare countries linked to it, GO prices by region
  // (owner, 5 Dec. 2026, notes 72 and 187)
  if (document.readyState === 'loading') document.write('<script src="js/beta-regions.js"><\/script>');
  else { const sc = document.createElement('script'); sc.src = 'js/beta-regions.js'; document.body.appendChild(sc); }
  // Veille › « Suivre un dossier ou une entreprise » in place of « Suivre un sujet » (owner, note 243, 5 Dec. 2026; mockup)
  if (document.readyState === 'loading') document.write('<script src="js/beta-news-follow.js"><\/script>');
  else { const sc = document.createElement('script'); sc.src = 'js/beta-news-follow.js'; document.body.appendChild(sc); }
  // the auction calendar (owner, 6 Dec. 2026: js/beta-auctions.js, data/auction_calendar.json), fetched only when a page
  // that shows it opens: GO, Prix spot (fuels), Capacité, M0 & appels d'offres, Évolutions et événements
  (function () {
    // Methodology loads the script for its paragraph only, not the data
    let S = null;
    const script = () => S || (S = new Promise(res => { const sc = document.createElement('script'); sc.src = 'js/beta-auctions.js';
      sc.onload = () => res(window.PKAuctions || null); sc.onerror = () => res(null); document.body.appendChild(sc); }));
    window.pkAuctions = () => script().then(A => (A ? A.ready : null));
    const want = () => /^#(markets\/go|markets\/fuels\/?$|markets\/fuels\?|markets\/capacity|renewables\/m0|intel\/regulation)/.test(location.hash) ? window.pkAuctions()
      : /^#methodology/.test(location.hash) && script();
    window.addEventListener('hashchange', want); window.addEventListener('load', want);
  })();

  const $ = id => document.getElementById(id);

  // ── Charts follow the type scale (owner, note 241): axes, axis titles and legends at the caption size of
  // css/beta.css (--pk-fs-caption, 11 px), whatever size each chart asked for. The config is set before the chart is
  // built, so every chart of the site gets it; a font given as a function is left to the chart ──
  PKBeta.fsCaption = () => { try { return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--pk-fs-caption')) || 11; } catch (_) { return 11; } };
  (function chartType() {
    const Base = window.Chart; if (!Base || Base._pkBetaType) return;
    const fix = f => (typeof f === 'function' ? f : Object.assign({}, f || {}, { size: PKBeta.fsCaption() }));
    const prep = cfg => {
      const o = cfg && cfg.options; if (!o || typeof o !== 'object') return;
      Object.values(o.scales || {}).forEach(s => {
        if (!s || typeof s !== 'object') return;
        s.ticks = s.ticks || {}; s.ticks.font = fix(s.ticks.font);
        if (s.title) s.title.font = fix(s.title.font);
        if (s.pointLabels) s.pointLabels.font = fix(s.pointLabels.font);
      });
      const lg = o.plugins && o.plugins.legend;
      if (lg && typeof lg === 'object') { lg.labels = lg.labels || {}; lg.labels.font = fix(lg.labels.font); }
    };
    const Typed = class extends Base { constructor(item, cfg) { try { prep(cfg); } catch (e) { console.warn('beta chart type', e); } super(item, cfg); } };
    Typed._pkBetaType = true;
    window.Chart = Typed;
    try { Base.defaults.font.size = PKBeta.fsCaption(); } catch (_) {}
  })();
  const crumbBar = parts => {
    const bar = document.createElement('div');
    bar.className = 'pr-tabs-sticky pk-beta-bar';
    bar.innerHTML = '<div class="pr-tabs-bar"><div class="pr-breadcrumb">' + parts.map((p, i) =>
      (i ? '<span class="pr-breadcrumb-sep">›</span>' : '') +
      `<span class="${i === parts.length - 1 ? 'pr-breadcrumb-current' : i === 0 ? 'pr-breadcrumb-parent' : 'pr-breadcrumb-parent-beta'}">${p}</span>`).join('') + '</div></div>';
    return bar;
  };
  const setTitle = (sectionId, text) => {
    const t = document.querySelector('#' + sectionId + ' .hist-section-title');
    if (!t) return;
    const node = [...t.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
    if (node) node.textContent = text;
  };

  // ── Électricité › Vue d'ensemble = the entry of the section (owner, 29 Nov. 2026, mockup « Électricité · modèle ») ──
  // the same model on every section's entry (js/beta-entry.js): key figures, one tile per page, one or two key charts
  // the zone chosen at the top of the site (France when « Europe »), as bidding zone and as forward-curve country
  const ZONE_BZ = { DE: 'DE_LU', LU: 'DE_LU', IT: 'IT_NORD', SE: 'SE_3', NO: 'NO_1', DK: 'DK_W' };
  const ZONE_FWD = { FR: 'FR', DE: 'DE', NL: 'NL', GB: 'UK', UK: 'UK' };
  function elecZone() {
    const sel = document.getElementById('pk-zone'), v = sel && sel.value, zc = !v || v === 'all' ? 'FR' : v.toUpperCase();
    const o = sel && sel.querySelector('option:checked');
    const name = zc === 'FR' ? 'France' : ((o && o.textContent.trim()) || (() => { try { return new Intl.DisplayNames([T('fr', 'en')], { type: 'region' }).of(zc); } catch (_) { return zc; } })());
    return { zc, bz: ZONE_BZ[zc] || zc, fwd: ZONE_FWD[zc] || null, name };
  }
  // (owner, 5 Dec. 2026) « La vue d'ensemble est comme une page d'accueil qui donne quelques graphs, chiffres et tuiles
  // qui amènent aux sections complètes » : a few key figures, one tile per page, two key charts; nothing of the full
  // pages is repeated here. The market read opens the Day-ahead page (it was at the top of both); the 14-day heatmap
  // and the anomalies, which lived only here, join Day-ahead › Historique.
  (function spotOverview() {
    const p = document.querySelector('[data-subdomain-panel="overview"]');
    if (!p) return;
    const labels = [...p.querySelectorAll(':scope > .pr-home-section-label')];
    const head = p.querySelector(':scope > .pr-overview-header');
    const sub = p.querySelector(':scope > .pr-overview-grid');
    const intra = p.querySelector(':scope > .pr-home-chart-card');
    const grid = p.querySelector(':scope > .fuel-grid-2');
    const anom = p.querySelector(':scope > .pr-home-anomalies-card');
    const kpi = $('pr-home-kpi-strip'), read = $('pr-home-market-read'), fuels = $('pr-home-fuels'), hist = $('prtab-historical');
    if (labels.length !== 5 || !head || !sub || !intra || !grid || !anom || !kpi || !read || !fuels || !hist) return;   // layout changed: leave it as is
    const [subL, snapL, fuelsL, intraL, anomL] = labels;
    [head, sub, read, kpi, snapL, fuels, fuelsL, anomL].forEach(e => { e.style.display = 'none'; });
    subL.textContent = T('Les pages de la rubrique', 'Pages in this section');
    const bar = crumbBar([T('Électricité', 'Power'), T('Vue d’ensemble', 'Overview')]);
    // the cards of the section (owner, 6 Dec. 2026, model « Cards »): drawn by js/beta-cards.js
    const cards = document.createElement('div'); cards.className = 'pkb-ovc-host'; cards.id = 'pkb-elec-cards';
    const [fwdCol, heatCol] = [...grid.children];
    const fwdL = fwdCol && fwdCol.querySelector('.pr-home-section-label'); if (fwdL) fwdL.style.display = 'none';
    const heatL = heatCol && heatCol.querySelector('.pr-home-section-label'); if (heatL) heatL.style.display = 'none';
    // the two key charts: today's quarter-hour prices and the forward curves, each with its source line under it
    const src = (box, txt) => { const s = document.createElement('div'); s.className = 'pkb-src'; s.textContent = txt; box.appendChild(s); };
    intraL.textContent = T('Les graphiques clés', 'Key charts');
    const key = document.createElement('div'); key.className = 'pkb-os-g two pkb-key';
    const fwdCard = fwdCol && fwdCol.querySelector('.chart-container');
    [intra, fwdCard].filter(Boolean).forEach(n => key.appendChild(n));
    src(intra, T('Source : ENTSO-E · prix day-ahead du jour au quart d’heure, zone par zone', 'Source: ENTSO-E · today’s day-ahead prices by quarter-hour, zone by zone'));
    if (fwdCard) src(fwdCard, T('Source : données de marché · contrats base France, Allemagne, Pays-Bas, Royaume-Uni', 'Source: market data · baseload contracts France, Germany, Netherlands, UK'));
    key.dataset.pkbLevel = 'M';   // two key charts of an overview: the standard 300 px (js/beta-shell.js, chartLevel)
    // the heatmap and the anomalies: two sections at the end of Day-ahead › Historique
    const hsec = (id, title, meta, nodes) => {
      const s = document.createElement('div'); s.className = 'hist-section hist-section-strong'; s.id = id;
      s.innerHTML = '<div class="hist-section-header open" onclick="toggleStrongSection(\'' + id + '\')"><div class="hist-section-title">' + title + '<span class="pk-hs-meta">' + meta + '</span></div>' +
        '<svg class="hist-section-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg></div><div class="hist-section-body open"></div>';
      nodes.forEach(n => s.lastChild.appendChild(n)); return s;
    };
    const heatCard = heatCol && heatCol.querySelector('.chart-container');
    if (heatCard) hist.appendChild(hsec('hs-spot-heat', T('France · prix heure par heure, 14 derniers jours', 'France · hour-by-hour prices, last 14 days'), T('Day-ahead €/MWh · ENTSO-E', 'Day-ahead €/MWh · ENTSO-E'), [heatCard]));
    const anomSec = hsec('hs-spot-anom', T('Anomalies récentes · 7 derniers jours', 'Recent anomalies · last 7 days'), T('Zones dont la moyenne du jour s’écarte de leur base de 30 jours · ENTSO-E', 'Zones whose daily average departs from their 30-day baseline · ENTSO-E'), [anom]);
    hist.appendChild(anomSec);
    // they are drawn by the overview's renderer: run it when Historique opens first
    const histDraw = () => { if (!hist.classList.contains('active') || hist.dataset.pkbHome || typeof window.prRenderHome !== 'function') return; hist.dataset.pkbHome = '1'; window.prRenderHome(); };
    new MutationObserver(histDraw).observe(hist, { attributes: true, attributeFilter: ['class'] });
    subL.style.display = 'none';
    [bar, cards, intraL, key].forEach(n => p.appendChild(n));
    grid.style.display = 'none';
    // the anomalies show only when there are some
    const tb = $('pr-home-anomalies-tbody');
    const anomSync = () => { const none = !tb || !tb.querySelector('tr td:nth-child(3)') || /aucune anomalie|no anomal/i.test(tb.textContent); anomSec.style.display = none ? 'none' : ''; };
    if (tb) new MutationObserver(anomSync).observe(tb, { childList: true, subtree: true });
    anomSync();
    // the zone chosen at the top: the cards follow it (js/beta-cards.js), the charts underline it
    const spr = document.createElement('div'); spr.className = 'pkb-spr'; if (fwdCard) fwdCard.appendChild(spr);
    const zoneSync = () => { markZone(); spreadLine(spr); };
    document.addEventListener('change', e => { if (e.target && /^pk-zone/.test(e.target.id || '')) setTimeout(zoneSync, 50); });
    spreadLine(spr); setTimeout(markZone, 2500);
  })();

  // B: a small chart that can be read: its scale (high and low, labelled), its dates, the average dashed
  function chart2(vals, dates, dm, nf, avg, dec = 1) {
    const v = vals.filter(x => x != null); if (v.length < 2) return '';
    const W = 300, H = 70, lo = Math.min(...v), hi = Math.max(...v), r = hi - lo || 1, Y = x => 8 + (hi - x) / r * (H - 16);
    const pts = vals.map((x, i) => [(i / (vals.length - 1)) * W, Y(x)]), line = pts.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ');
    const iH = vals.indexOf(hi), iL = vals.indexOf(lo), pc = (x, y) => 'left:' + (x / W * 100).toFixed(1) + '%;top:' + (y / H * 100).toFixed(1) + '%';
    const al = i => i / (vals.length - 1) > .75 ? ' r' : i / (vals.length - 1) < .2 ? ' l' : '';
    return '<div class="pkb-c2"><div class="pkb-c2w"><svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' +
      (avg != null ? '<line x1="0" x2="' + W + '" y1="' + Y(avg).toFixed(1) + '" y2="' + Y(avg).toFixed(1) + '" class="avg" vector-effect="non-scaling-stroke"/>' : '') +
      '<polyline points="' + line + '" vector-effect="non-scaling-stroke"/></svg>' +
      '<span class="pkb-c2d" style="' + pc(pts[iH][0], pts[iH][1]) + '"></span><span class="pkb-c2t hi' + al(iH) + '" style="' + pc(pts[iH][0], pts[iH][1]) + '">' + nf(hi, dec) + '</span>' +
      '<span class="pkb-c2d" style="' + pc(pts[iL][0], pts[iL][1]) + '"></span><span class="pkb-c2t lo' + al(iL) + '" style="' + pc(pts[iL][0], pts[iL][1]) + '">' + nf(lo, dec) + '</span>' +
      '<span class="pkb-c2d now" style="' + pc(pts[pts.length - 1][0], pts[pts.length - 1][1]) + '"></span>' +
      // (owner, note 218) the last value is always shown, unless it is already the high or the low
      (iH !== vals.length - 1 && iL !== vals.length - 1 ? '<span class="pkb-c2t now r' + ((vals[vals.length - 1] - lo) / r > 0.8 ? ' lo' : '') + '" style="' + pc(pts[pts.length - 1][0], pts[pts.length - 1][1]) + '">' + nf(vals[vals.length - 1], dec) + '</span>' : '') + '</div>' +
      '<div class="pkb-c2x"><span>' + dm(dates[0]) + '</span>' + (avg != null ? '<span>- - ' + T('moyenne ', 'average ') + nf(avg, dec) + '</span>' : '') + '<span>' + dm(dates[dates.length - 1]) + '</span></div></div>';
  }
  function bars2(vals, MON, nf, full) {
    if (!vals.length) return ''; const hi = Math.max(...vals) || 1, dec = hi < 10 ? 1 : 0;   // (owner, note 217) the value above every bar
    return '<div class="pkb-c2"><div class="pkb-b2">' + vals.map((x, i) => '<span' + (i === vals.length - 1 ? ' class="l"' : '') + '><em>' + nf(x, Number.isInteger(x) ? 0 : x < 10 ? 2 : dec) + '</em><s style="height:' +
      Math.max(2, x / hi * 100).toFixed(1) + '%"></s><i>' + (full ? MON[i] : MON[i].slice(0, 1).toUpperCase()) + '</i></span>').join('') + '</div></div>';
  }

  // the chosen zone stands out in the charts of the page (thicker line, its own colour in the ranking)
  function markZone() {
    if (!window.Chart) return; const Z = elecZone();
    const intra = Chart.getChart(document.getElementById('pr-home-intraday-canvas'));
    if (intra) { intra.data.datasets.forEach(d => { const on = d.label === Z.bz; d.borderWidth = on ? 3.5 : 1.5; d.order = on ? 0 : 1; }); intra.update('none'); }
    const nr = Chart.getChart(document.getElementById('pkb-neg-rank'));
    if (nr && nr.data.datasets[0]) { const ds = nr.data.datasets[0], base = Array.isArray(ds.backgroundColor) ? ds.backgroundColor : null;
      if (!ds._pkbBase) ds._pkbBase = base ? base.slice() : nr.data.labels.map(() => ds.backgroundColor);
      ds.backgroundColor = nr.data.labels.map((l, i) => l === Z.bz ? '#7FC8F8' : (ds._pkbBase[i] === '#7FC8F8' || /127, ?200, ?248/.test(String(ds._pkbBase[i])) ? '#ED6965' : ds._pkbBase[i])); nr.update('none'); }
  }

  // « From fuel to price »: what a gas and a coal plant cost to run today, against the spot price. The site's own
  // conventions (js/commodities.js: CCGT 49.13 %, 0.202 tCO2/MWh_th; coal 36 %, 6.978 MWh_th/t, 0.341 tCO2/MWh_th),
  // so the margins are the clean spark and clean dark of the Spreads page.
  async function fuelDiagram(host) {
    const line = host.classList.contains('pkb-fx-line');
    if (!window.PKC) return; await PKC.ready;
    const Z = elecZone();
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const dT = await fetch('data/history/daily/' + day + '.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
    const r = PKC.refsFor(day), F = PKC.FUEL, EN = !T(1, 0);
    const nf = (v, d = 1) => (v == null || isNaN(v)) ? '–' : Number(v).toLocaleString(EN ? 'en-GB' : 'fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
    const sg = v => v == null ? '–' : (v >= 0 ? '+' : '−') + nf(Math.abs(v));
    const L = k => PKC.last(k), pct = l => l && l.pct != null ? ' <span class="' + (l.pct > 0 ? 'pkb-up' : 'pkb-dn') + '">' + (l.pct >= 0 ? '▲ +' : '▼ −') + nf(Math.abs(l.pct), 2) + ' %</span>' : '';
    const spotG = dT && dT.zones && dT.zones[Z.bz] && dT.zones[Z.bz].avg, spotC = dT && dT.zones && dT.zones.DE_LU && dT.zones.DE_LU.avg;
    const gF = r.ttf != null ? PKC.gasCost(r.ttf) : null, gC = r.eua != null ? r.eua * F.gasCO2 : null, gT = gF != null && gC != null ? gF + gC : null;
    const cF = r.coal != null && r.eurusd ? PKC.coalCost(r.coal, r.eurusd) : null, cC = r.eua != null ? r.eua * F.coalCO2 : null, cT = cF != null && cC != null ? cF + cC : null;
    const box = (k, v, u, sub, cls) => '<div class="pkb-fx-b' + (cls ? ' ' + cls : '') + '"><span class="k">' + k + '</span><b>' + v + '</b><span class="u">' + u + '</span>' + (sub ? '<span class="s">' + sub + '</span>' : '') + '</div>';
    const op = (o, sub) => '<div class="pkb-fx-o"><b>' + o + '</b>' + (sub ? '<span>' + sub + '</span>' : '') + '</div>';
    // one line per plant: fuel + carbon = running cost, against the spot, gives the margin
    const row = (title, fuelK, fuelV, fuelU, fuelChg, conv, fuelE, co2conv, co2E, total, spotName, spot, marginName) => {
      const mg = spot != null && total != null ? spot - total : null;
      return '<div class="pkb-fx-r"><div class="pkb-fx-t">' + title + '</div><div class="pkb-fx-f">' +
        box(T('combustible', 'fuel'), nf(fuelE), '€/MWh', fuelK + ' ' + fuelV + ' ' + fuelU + fuelChg + '<br>' + conv) + op('+') +
        box(T('carbone', 'carbon'), nf(co2E), '€/MWh', 'EUA ' + nf(r.eua, 2) + ' €/t' + pct(L('eua')) + '<br>' + co2conv) + op('=') +
        box(T('coût de production', 'running cost'), nf(total), '€/MWh', T('pour 1 MWh produit', 'per MWh generated'), 'tot') + op('vs') +
        box(spotName, nf(spot), '€/MWh', T('prix du jour', 'today’s price'), 'spot') + op('=') +
        box(marginName, sg(mg), '€/MWh', mg == null ? '' : mg >= 0 ? T('la centrale gagne à produire', 'the plant earns by running') : T('la centrale perd à produire', 'the plant loses by running'), 'mg ' + (mg != null && mg < 0 ? 'neg' : 'pos')) + '</div></div>';
    };
    if (line) {
      const mg = spotG != null && gT != null ? spotG - gT : null;
      host.innerHTML = '<span>' + T('Une centrale au gaz coûte ', 'A gas-fired plant costs ') + '<b>' + nf(gT) + ' €/MWh</b>' + T(' à faire tourner aujourd’hui (gaz et CO₂) ; le spot ', ' to run today (gas and CO₂); the spot in ') +
        Z.name + T(' est à ', ' is at ') + '<b>' + nf(spotG) + ' €/MWh</b>' + (mg != null ? T(', soit une marge de ', ', a margin of ') + '<b class="' + (mg >= 0 ? 'pkb-dn' : 'pkb-up') + '">' + sg(mg) + ' €/MWh</b>' : '') + '.</span>' +
        '<a href="#markets/fuels/spreads" data-route="markets/fuels/spreads">' + T('Spark & dark spreads', 'Spark & dark spreads') + ' →</a>';
      return;
    }
    const ag = L('agsi');
    host.innerHTML =
      row(T('Centrale au gaz', 'Gas-fired plant'), 'TTF', nf(r.ttf, 2), '€/MWh', pct(L('ttf')), T('rendement ', 'efficiency ') + nf(F.gasEff * 100) + ' %', gF, nf(F.gasCO2, 2) + T(' t de CO₂ par MWh', ' t CO₂ per MWh'), gC, gT,
        'Spot ' + Z.name, spotG, T('marge gaz (clean spark)', 'gas margin (clean spark)')) +
      row(T('Centrale au charbon', 'Coal-fired plant'), 'API2', nf(r.coal, 2), '$/t', pct(L('coal')), T('rendement ', 'efficiency ') + nf(F.coalEff * 100, 0) + ' %, $ → €', cF, nf(F.coalCO2, 2) + T(' t de CO₂ par MWh', ' t CO₂ per MWh'), cC, cT,
        T('Spot Allemagne', 'Spot Germany'), spotC, T('marge charbon (clean dark)', 'coal margin (clean dark)')) +
      '<div class="pkb-fx-n">' + T('Le prix de l’électricité se fixe souvent sur la centrale la plus chère appelée, le plus souvent une centrale au gaz. Rendements conventionnels : gaz 49 %, charbon 36 %. Prix du gaz de la veille, carbone et charbon à la dernière clôture.',
        'The power price is often set by the most expensive plant running, most often a gas plant. Conventional efficiencies: gas 49 %, coal 36 %. Gas price of the day before, carbon and coal at the last close.') +
      (ag ? ' · ' + T('Stocks de gaz UE ', 'EU gas storage ') + '<b>' + nf(ag.v) + ' %</b> (GIE AGSI, ' + ag.d.slice(8, 10) + '/' + ag.d.slice(5, 7) + ')' : '') + '</div>';
  }

  // « What moves with the forward price »: how closely the zone's Cal+1 has followed gas, carbon, coal and the
  // neighbouring Cal+1, measured like the Comparator (js/compare.js): correlation of day-to-day changes, on the days
  // both are quoted, over 3 months and a year; then the Comparator's own chart of the closest pair
  var corrRun;   // var without a value: the page builder above runs before this line
  async function corrBlock(host) { try { await corrBlock1(host); } catch (e) { console.warn('corr', e); host.innerHTML = ''; } }
  async function corrBlock1(host) {
    if (!window.PKCompare) return; const run = corrRun = (corrRun || 0) + 1;
    const Z = elecZone(), EN = !T(1, 0), fc = Z.fwd || 'FR', y1 = String(+new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date()).slice(0, 4) + 1);
    const base = 'cal:' + fc + ':' + y1;
    // each driver leads to the section where it lives
    const pairs = [['c:ttf', T('Gaz TTF', 'TTF gas'), 'markets/fuels', T('Gaz & CO₂', 'Gas & CO₂')], ['c:eua', T('CO₂ EUA', 'CO₂ EUA'), 'markets/fuels', T('Gaz & CO₂', 'Gas & CO₂')],
      ['c:coal', T('Charbon API2', 'API2 coal'), 'markets/fuels', T('Gaz & CO₂', 'Gas & CO₂')],
      // the neighbouring Cal moves with it by construction (owner, 30 Nov.): its gap is in the Terme section; the 4th driver is French nuclear, or oil elsewhere
      fc === 'FR' ? ['c:fr_nuc_avail', T('Nucléaire disponible', 'Nuclear available'), 'system/generation/nuclear', T('Nucléaire', 'Nuclear')] : ['c:brent', 'Brent', 'markets/fuels', T('Gaz & CO₂', 'Gas & CO₂')]];
    host.innerHTML = '<div class="fuel-note">' + T('Calcul…', 'Computing…') + '</div>';
    const maps = await Promise.all([base].concat(pairs.map(p => p[0])).map(id => PKCompare.load(id)));
    if (run !== corrRun) return;
    const nf = (v, d) => v == null ? '–' : (v < 0 ? '−' : '') + Math.abs(v).toLocaleString(EN ? 'en-GB' : 'fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
    const to = [...maps[0].keys()].sort().pop() || '', back = n => new Date(Date.parse(to) - n * 864e5).toISOString().slice(0, 10);
    const r = (a, b, from) => { const ds = [...a.keys()].filter(d => d >= from && d <= to && b.has(d)).sort(); if (ds.length < 21) return null;
      const x = ds.map(d => a.get(d)), y = ds.map(d => b.get(d)), dx = x.slice(1).map((v, i) => v - x[i]), dy = y.slice(1).map((v, i) => v - y[i]);
      const n = dx.length, mx = dx.reduce((s, v) => s + v, 0) / n, my = dy.reduce((s, v) => s + v, 0) / n; let c = 0, vx = 0, vy = 0;
      for (let i = 0; i < n; i++) { c += (dx[i] - mx) * (dy[i] - my); vx += (dx[i] - mx) ** 2; vy += (dy[i] - my) ** 2; } return vx && vy ? c / Math.sqrt(vx * vy) : null; };
    const word = v => { const a = Math.abs(v || 0); return v == null ? '' : a >= 0.7 ? T('très lié', 'tightly linked') : a >= 0.5 ? T('lié', 'linked') : a >= 0.3 ? T('un peu lié', 'loosely linked') : T('peu ou pas lié', 'little or no link'); };
    const bar = v => v == null ? '' : '<span class="pkb-cor-bar"><s style="width:' + Math.round(Math.abs(v) * 100) + '%"></s></span>';
    const rows = pairs.map((p, i) => ({ id: p[0], name: p[1], route: p[2], where: p[3], r3: r(maps[0], maps[i + 1], back(91)), r12: r(maps[0], maps[i + 1], back(365)) }));
    // ranked by the link over 3 months; the chart shows the row chosen (the first one at the start)
    rows.sort((a, b) => Math.abs(b.r3 || 0) - Math.abs(a.r3 || 0)); const best = rows[0];
    const shift = rows.map(x => x.r3 != null && x.r12 != null && Math.abs(x.r3 - x.r12) >= 0.25 ? x : null).filter(Boolean)[0];
    const low = n => /^(Gaz|Charbon|Nucléaire)/.test(n) ? n.charAt(0).toLowerCase() + n.slice(1) : n;
    const calName = 'Cal ' + y1.slice(2) + ' ' + (Z.fwd ? Z.name : 'France');
    host.innerHTML = '<div class="pkb-cor-g"><div class="pkb-cor-t"><div class="pkb-cor-lead">' +
      (best && best.r3 != null ? T('Sur 3 mois, le ', 'Over 3 months, the ') + calName + T(' a surtout bougé avec le ', ' moved most with ') + '<b>' + (EN ? best.name : low(best.name)) + '</b> (' + nf(best.r3, 2) + ')' + (rows[1] && rows[1].r3 != null ? T(', puis le ', ', then ') + (EN ? rows[1].name : low(rows[1].name)) + ' (' + nf(rows[1].r3, 2) + ')' : '') + '.' : '') +
      (shift ? ' ' + T('Le lien avec ', 'The link with ') + shift.name + (Math.abs(shift.r3) > Math.abs(shift.r12) ? T(' s’est resserré', ' has tightened') : T(' s’est relâché', ' has loosened')) + T(' par rapport à l’année (', ' compared with the year (') + nf(shift.r12, 2) + ' → ' + nf(shift.r3, 2) + ').' : '') + '</div>' +
      '<table><thead><tr><th>' + calName + T(' face à', ' against') + '</th><th>3 ' + T('mois', 'months') + '</th><th>1 ' + T('an', 'year') + '</th><th></th></tr></thead><tbody>' +
      rows.map((x, i) => '<tr data-cor="' + i + '" tabindex="0" role="button" class="' + (i === 0 ? 'on' : '') + '" title="' + T('Voir sur le graphique', 'Show on the chart') + '"><td>' + x.name + '<a class="go" href="#' + x.route + '" data-route="' + x.route + '">' + x.where + ' →</a></td><td><b>' + nf(x.r3, 2) + '</b>' + bar(x.r3) + '</td><td>' + nf(x.r12, 2) + '</td><td class="w">' + word(x.r3) + '</td></tr>').join('') + '</tbody></table>' +
      '<div class="pkb-cor-n">' + T('Corrélation des variations d’un jour à l’autre (1 = bougent ensemble, 0 = aucun lien, négatif = en sens inverse), sur les jours où les deux sont cotés. Même calcul que le Comparateur.',
        'Correlation of day-to-day changes (1 = move together, 0 = no link, negative = opposite ways), on the days both are quoted. Same calculation as the Comparator.') + '</div></div>' +
      '<div class="chart-container fuel-card pkb-cor-c"><div class="fuel-card-head"><div><div class="table-title" id="pkb-cor-tt">' + calName + ' · ' + (best ? best.name : '') + '</div><div class="fuel-card-sub">' + T('12 derniers mois · le Comparateur choisit l’échelle', 'Last 12 months · the Comparator picks the scale') + '</div></div><span class="source-badge">PowerKlock</span></div><div style="position:relative;height:260px"><canvas id="pkb-cor-cv"></canvas></div></div></div>';
    const show = i => { const x = rows[i]; if (!x || !window.PKW || !PKW.get('compare-chart')) return;
      host.querySelectorAll('tr[data-cor]').forEach(tr => tr.classList.toggle('on', +tr.dataset.cor === i));
      const tt = document.getElementById('pkb-cor-tt'); if (tt) tt.textContent = calName + ' · ' + x.name;
      PKW.draw('compare-chart', 'pkb-cor-cv', { s: base + ';' + x.id, per: '1Y' }); };
    const pick = e => { if (e.target.closest('a')) return; const tr = e.target.closest('tr[data-cor]'); if (!tr || (e.type === 'keydown' && e.key !== 'Enter')) return; show(+tr.dataset.cor); };
    host.onclick = pick; host.onkeydown = pick;
    show(0);
  }

  // the gap with the neighbour, which says more than their correlation (owner, 30 Nov.): Cal+1 of the zone against Cal+1
  // Germany (France against Germany when Germany is chosen), today and three months ago, from the site's daily Cal history
  async function spreadLine(host) {
    if (!window.PKCompare) return;
    const Z = elecZone(), EN = !T(1, 0), a = Z.fwd || 'FR', b = a === 'DE' ? 'FR' : 'DE', y1 = String(+new Date().getFullYear() + 1);
    const [ma, mb] = await Promise.all([PKCompare.load('cal:' + a + ':' + y1), PKCompare.load('cal:' + b + ':' + y1)]);
    const ds = [...ma.keys()].filter(d => mb.has(d)).sort(); if (ds.length < 70) { host.innerHTML = ''; return; }
    const last = ds[ds.length - 1], old = ds.filter(d => d <= new Date(Date.parse(last) - 91 * 864e5).toISOString().slice(0, 10)).pop();
    const nf = (v, d = 2) => v == null ? '–' : (v < 0 ? '−' : v > 0 ? '+' : '') + Math.abs(v).toLocaleString(EN ? 'en-GB' : 'fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
    const pv = v => Math.abs(v).toLocaleString(EN ? 'en-GB' : 'fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const nm = c => c === 'FR' ? 'France' : c === 'DE' ? T('Allemagne', 'Germany') : c === 'NL' ? T('Pays-Bas', 'Netherlands') : T('Royaume-Uni', 'United Kingdom');
    const g = ma.get(last) - mb.get(last), g0 = old ? ma.get(old) - mb.get(old) : null, dd = d => d.slice(8, 10) + '/' + d.slice(5, 7);
    const moved = g0 == null ? '' : Math.abs(g - g0) < 1 ? T(', stable sur 3 mois', ', steady over 3 months') : (Math.abs(g) > Math.abs(g0) ? T(', il se creuse', ', widening') : T(', il se resserre', ', narrowing')) + ' (' + nf(g0, 1) + T(' le ', ' on ') + dd(old) + ')';
    const art = c => EN ? nm(c) : (c === 'FR' ? 'la France' : c === 'UK' ? 'le Royaume-Uni' : c === 'NL' ? 'les Pays-Bas' : 'l’Allemagne');
    host.innerHTML = '<span>' + T('Écart avec ', 'Gap with ') + art(b) + ', Cal ' + y1.slice(2) + ' (' + dd(last) + ')' + T(' : ', ': ') + nm(a) + ' <b>' + pv(ma.get(last)) + '</b> · ' + nm(b) + ' <b>' + pv(mb.get(last)) + '</b> · ' + T('écart ', 'gap ') +
      '<b>' + nf(g, 1) + ' €/MWh</b>' + moved + '.' + (a === 'UK' ? T(' · Royaume-Uni en £/MWh', ' · UK in £/MWh') : '') + '</span>';
  }

  // shared with the other sections' entry pages (js/beta-entry.js)
  window.PKBeta.ui = { chart2: (...a) => chart2(...a), bars2: (...a) => bars2(...a), fuelDiagram: h => fuelDiagram(h), zone: () => elecZone(), kpiCards, kpiChg, kpiPct };

  // a key-figure card (.kpi-card) and its comparison: js/kpi-tone.js colours it (rise red, fall green, steady grey)
  function kpiCards(list) {
    return list.filter(k => k && k.v != null && k.v !== '–' && k.v !== '').map(k => '<div class="kpi-card"><div class="kpi-label">' + k.l + '</div><div class="kpi-value">' + k.v +
      (k.u ? '<span class="kpi-unit">' + k.u + '</span>' : '') + '</div><div class="kpi-chg">' + (k.c || '') + '</div>' + (k.s ? '<div class="kpi-meta">' + k.s + '</div>' : '') + '</div>').join('');
  }
  // the change written on those cards: « ▲ +1,2 % vs veille » (pct) or « ▼ −12 h vs 2025 à date » (absolute, unit u)
  function kpiChg(cur, prev, vs, o) {
    o = o || {}; if (cur == null || prev == null || isNaN(cur) || isNaN(prev) || (o.pct && !prev)) return '';
    return kpiPct(o.pct ? (cur / prev - 1) * 100 : cur - prev, vs, o.pct ? null : o);
  }
  function kpiPct(x, vs, o) {
    if (x == null || isNaN(x)) return ''; const d = o && o.dec != null ? o.dec : 1;
    const n = Math.abs(x).toLocaleString(T('fr-FR', 'en-GB'), { minimumFractionDigits: d, maximumFractionDigits: d });
    return (x > 0 ? '▲ +' : x < 0 ? '▼ −' : '= ') + n + (o ? (o.u ? ' ' + o.u : '') : ' %') + ' ' + vs;
  }

  // ── Électricité spot › Day-ahead › Quotidien (structure S2 Analyse) ──
  // one market read at the top · all zones in the table (by price, a click opens the zone) · compared zones · trend
  (function dayAhead() {
    const daily = $('prtab-daily'), main = $('hs-prices-main'), banner = $('cc-analyst-banner-anchor');
    if (!daily || !main) return;
    if (banner) { banner.classList.add('pk-beta-read'); daily.insertBefore(banner, main); }
    setTitle('hs-prices-main', T('Toutes les zones · aujourd’hui', 'All zones · today'));
    setTitle('hs-cc-main', T('Zones comparées', 'Compared zones'));
    // the trend section sits beyond three screens: folded, one click away
    const trend = $('hs-spot-trend');
    if (trend) trend.classList.add('collapsed');
    // the table lists every zone by default (the 7-zone default stays for the compared-zones chart)
    const orig = window.applyDefaultGenMixZones;
    if (typeof orig === 'function') {
      window.applyDefaultGenMixZones = function () {
        orig.apply(this, arguments);
        window._pricesZoneFilter = null;
        if (typeof window.applyZoneFilter === 'function') window.applyZoneFilter();
      };
    }
    if (window._pricesSorted && typeof window.applyZoneFilter === 'function') { window._pricesZoneFilter = null; window.applyZoneFilter(); }
    const tb = $('prices-tbody');
    // (owner, note 205) no highlighted France row any more
    // (owner, note 206) the zone chosen at the top opens its row in the table
    const openZone = () => {
      const sel = document.getElementById('pk-zone'), v = sel && sel.value; if (!v || v === 'all' || typeof togglePriceRow !== 'function') return;
      const BZ = { DE: 'DE_LU', LU: 'DE_LU', IT: 'IT_NORD', SE: 'SE_3', NO: 'NO_1', DK: 'DK_W' }, code = BZ[v.toUpperCase()] || v.toUpperCase();
      const i = (window._pricesSorted || []).findIndex(z => z.code === code); if (i < 0) return;
      const tr = document.querySelector('tr.zone-row[data-row-idx="' + i + '"]'); if (tr && !tr.classList.contains('is-open')) togglePriceRow(i, { stopPropagation: () => {} });
    };
    document.addEventListener('change', e => { if (e.target && /^pk-zone/.test(e.target.id || '') && daily.offsetParent) setTimeout(openZone, 400); });
    if (tb) { let once = false; new MutationObserver(() => { if (!once && tb.querySelector('tr.zone-row')) { once = true; setTimeout(openZone, 300); } }).observe(tb, { childList: true }); }
    // (owner, notes 207 and 210) a zone opened in the table shows, besides its day profile, its last 30 days and its
    // 12 months: a small switch in the opened row; the two charts are no longer under the table nor in Historique
    const T2 = (fr, en) => T(fr, en);
    const origBHD = window.buildHourlyDetail;
    if (typeof origBHD === 'function') {
      window.buildHourlyDetail = function (idx, z) {
        origBHD.apply(this, arguments);
        const inner = document.getElementById('row-detail-inner-' + idx); if (!inner || !z || !window.PKW) return;
        const body = document.createElement('div'); body.className = 'pkb-rd-body'; while (inner.firstChild) body.appendChild(inner.firstChild);
        const bar = document.createElement('div'); bar.className = 'pkb-rd-sw';
        bar.innerHTML = [['day', T2('Profil du jour', 'Day profile')], ['30', T2('30 jours', '30 days')], ['12', T2('12 mois', '12 months')]].map(([k, l], i) => '<button type="button" data-v="' + k + '" class="' + (i ? '' : 'on') + '">' + l + '</button>').join('');
        const alt = document.createElement('div'); alt.className = 'pkb-rd-alt'; alt.hidden = true;
        alt.innerHTML = '<div class="fuel-card-sub pkb-rd-sub"></div><div style="position:relative;height:280px"><canvas id="pkb-rd-cv-' + idx + '"></canvas></div>';
        inner.append(bar, body, alt);
        bar.addEventListener('click', e => {
          const b = e.target.closest('button'); if (!b) return; e.stopPropagation();
          bar.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
          const v = b.dataset.v; body.hidden = v !== 'day'; alt.hidden = v === 'day'; if (v === 'day') return;
          const cid = 'pkb-rd-cv-' + idx, old = window.Chart && Chart.getChart(document.getElementById(cid)); if (old) old.destroy();
          PKW.draw(v === '30' ? 'fr-spot-30d' : 'fr-spot-monthly', cid, { zone: z.code }).then(r => { const s = alt.querySelector('.pkb-rd-sub'); if (s) s.textContent = (r && r.sub) || ''; });
        });
      };
    }
    const hide = el => { if (el) el.style.display = 'none'; };
    const c30 = $('spt-30d'); hide(c30 && c30.closest('.chart-container'));
    hide($('hs-spot-month'));
  })();

  // ── Électricité forwards: one page, no tabs nor sub-section (owner, notes 215 and 219): today's prices, then over time
  // (one product in 4 countries, then the contracts of a country), then what moves it. Every block stays. ──
  (function forwardsOnePage() {
    const ids = ['hs-prfwd-board', 'hs-prfwd-compare', 'hs-cal-contracts', 'hs-prfwd-read'];
    window.PKBeta.views = Object.assign(window.PKBeta.views || {}, { 'prices:forward': [['All', ids]] });
    const els = ids.map(id => $(id)); if (els.some(e => !e)) return;
    const parent = els[0].parentElement; els.forEach(e => parent.appendChild(e));
    setTitle('hs-prfwd-board', T('Les prix du jour', 'Today’s prices'));
    setTitle('hs-prfwd-compare', T('Dans le temps · un produit, quatre pays', 'Over time · one product, four countries'));
    setTitle('hs-cal-contracts', T('Dans le temps · les contrats d’un pays', 'Over time · a country’s contracts'));
    setTitle('hs-prfwd-read', T('Ce qui le fait bouger', 'What moves it'));
    // the comparison's « prices of the day » repeats the board's table of the four countries just above: hidden (kept in the page)
    const dup = $('prfwd-cmp-table-wrap'); if (dup) { dup.style.display = 'none'; const lab = dup.previousElementSibling; if (lab && !lab.querySelector('canvas') && lab.textContent.length < 80) lab.style.display = 'none'; }
  })();

  // ── Capture & cannibalisation (owner, notes 220 and 221): the captured price and the cannibalisation in one view (the
  // rolling capture rate is a captured price, it sat under Cannibalisation); the comparison of countries keeps its tab.
  // (note 49) the views are pages of the menu: Daily is « Production ENR », M0 is « M0 & appels d'offres », the other
  // three are the views of « Capture & cannibalisation » (js/beta-shell.js SPLIT); the order keeps the addresses' tabs. ──
  window.PKBeta.views = Object.assign(window.PKBeta.views || {}, { renewables: [['Daily', ['hs-renewables-0']], ['Capture rates', ['hs-renewables-1', 'hs-renewables-cannib']],
    ['M0 & tenders', ['hs-renewables-2']], ['Forward capture', ['hs-renewables-capfwd']], ['Compare countries', ['hs-renewables-eu']],
    // the regions' capture price, gap to the M0 and capture rate (6 Dec. 2026, js/beta-regions.js)
    ['By region', ['hs-cap-reg', 'hs-reg-m0', 'hs-cap-reg-yr']]] });

  // ── Régions (5 Dec. 2026): the region and month first, then the daily board and the capacity (js/beta-regions.js);
  // the captured price and the gap to the M0 are in Capture › Par région since 6 Dec. 2026 ──
  window.PKBeta.views = Object.assign(window.PKBeta.views || {}, { regions: [['Overview', ['hs-reg-month', 'hs-reg-pc']],
    ['Production & consumption', ['hs-reg-pc', 'hs-regions-0']], ['Capacity & consumption', ['hs-regions-1']]] });

  // ── Consommation (owner, note 232): the forecast tab held one chart; it joins the day, next to the actual load ──
  window.PKBeta.views = Object.assign(window.PKBeta.views || {}, { load: [['Daily', ['hs-load-0', 'hs-load-fc']], ['History', ['hs-load-hist']]] });

  // ── Intensité carbone (owner, note 235: « léger »): France opens on arrival, with its hour-by-hour intensity, its mix
  // and its flows, instead of a bare table; the zone chosen at the top opens instead when it is in the table ──
  (function carbonOpen() {
    const pg = $('page-carbonintensity'); if (!pg) return;
    let done = false;
    const open = () => {
      if (done || !pg.classList.contains('active') || typeof window.toggleCarbonRow !== 'function') return;
      // folded under the new sections (js/beta-carbon.js, note 44): France opens when the reader unfolds the board
      if (pg.querySelector('#carb-board-section.collapsed')) return;
      const sel = document.getElementById('pk-zone'), v = sel && sel.value && sel.value !== 'all' ? sel.value.toUpperCase() : 'FR';
      const BZ = { DE: 'DE_LU', LU: 'DE_LU', IT: 'IT_NORD' }, code = BZ[v] || v;
      const tr = pg.querySelector('tr.zone-row[data-zone="' + code + '"]') || pg.querySelector('tr.zone-row[data-zone="FR"]'); if (!tr) return;
      done = true; if (!pg.querySelector('tr.zone-row.is-open')) toggleCarbonRow(+tr.dataset.rowIdx, { stopPropagation: () => {} });
    };
    new MutationObserver(() => setTimeout(open, 600)).observe(pg, { attributes: true, attributeFilter: ['class'], childList: true, subtree: true });
  })();

  // ── Gaz & CO₂ › Prix spot (owner, note 236): its own « overview » tab repeated the section's entry page; the day's board,
  // EUA & TTF and the coal-to-gas switch join the gas hubs and storage, coal and oil keep their tab ──
  window.PKBeta.views = Object.assign(window.PKBeta.views || {}, { eua: [['Gas & carbon', ['hs-eua-0', 'hs-eua-1']], ['Coal & oil', ['hs-eua-2']]] });

  // ── Mix de production (owner, note 233: « style similaire à Spot »): one reading line at the top, like Spot's market
  // read, written from the figures of the board itself; the cards that are not prices stay neutral (colours say price) ──
  (function genmixRead() {
    const body = $('hs-body-gm-main'), strip = $('gm-main-kpi-strip'), tb = document.querySelector('#gm-table tbody'); if (!body || !strip || !tb) return;
    const read = document.createElement('div'); read.className = 'pkb-read'; read.id = 'pkb-gm-read'; body.insertBefore(read, body.firstChild);
    const num = id => { const e = $(id); const v = e && parseFloat((e.firstChild && e.firstChild.textContent || e.textContent).replace(/\s/g, '').replace(',', '.')); return isNaN(v) ? null : v; };
    const nf = (v, d = 0) => v == null ? '–' : v.toLocaleString(T('fr-FR', 'en-GB'), { minimumFractionDigits: d, maximumFractionDigits: d });
    const draw = () => {
      const tot = num('gm-kpi-fr-total'), ren = num('gm-kpi-fr-ren'), co2 = num('gm-kpi-fr-co2'), eren = num('gm-kpi-eu-ren'), eco2 = num('gm-kpi-eu-co2');
      if (tot == null || ren == null) { read.hidden = true; return; }
      const rows = [...tb.querySelectorAll('tr')].map(tr => [...tr.children].map(td => td.textContent.trim())).filter(r => r.length > 4 && /%/.test(r[3] || ''));
      const pr = x => parseFloat(String(x).replace('%', '').replace(',', '.'));
      const best = rows.filter(r => !isNaN(pr(r[3]))).sort((a, b) => pr(b[3]) - pr(a[3]))[0];
      read.hidden = false;
      read.innerHTML = '<b>' + T('Lecture du mix', 'Mix read') + ' · </b>' + T('La France produit ', 'France generates ') + '<b>' + nf(tot, 1) + ' GW</b>' + T(', dont ', ', of which ') + '<b>' + nf(ren) + ' %</b>' + T(' de renouvelable', ' renewable') +
        (co2 != null ? T(', pour ', ', at ') + '<b>' + nf(co2) + ' g/kWh</b>' : '') + '.' +
        (eren != null ? ' ' + T('Sur les zones chargées : ', 'Across the loaded zones: ') + nf(eren) + T(' % renouvelable en moyenne', ' % renewable on average') + (eco2 != null ? ', ' + nf(eco2) + ' g/kWh' : '') + '.' : '') +
        (best ? ' ' + T('La plus renouvelable : ', 'Most renewable: ') + '<b>' + esc(best[1] || best[0]) + '</b> (' + esc(best[3]) + ').' : '');
    };
    new MutationObserver(() => { clearTimeout(draw.t); draw.t = setTimeout(draw, 200); }).observe(strip, { childList: true, subtree: true, characterData: true });
    new MutationObserver(() => { clearTimeout(draw.t); draw.t = setTimeout(draw, 200); }).observe(tb, { childList: true });
    draw();
  })();

  // ── Mix de production › France en détail · RTE (owner, 1 Dec. 2026): the former France system page became a dashboard; its
  // two charts found nowhere else (production every 15 minutes with consumption and its D-1 forecast, pumped storage and
  // batteries) live here, shown when France (or Europe) is chosen at the top: only RTE publishes this detail.
  // (zero-loss audit, 6 Dec. 2026) what the former page also gave is back here: its six figures with the change from the
  // day before (Consumption, Production, Nuclear, Renewables, CO₂, net exchange: js/fr-system.js _frsKpis), any past
  // day (the page's own date picker in the bar, with ‹ › steps: js/beta.js systemDays), and the series of « this year
  // against previous years » ──
  (function frDetail() {
    const after = $('hs-gmdcz'); if (!after || !window.PKW || !PKW.get('fr-sys-prod')) return;
    const sec = document.createElement('div'); sec.className = 'hist-section hist-section-strong'; sec.id = 'hs-gm-frdetail';
    const card = (cid, title, sub, h, ctl) => '<div class="chart-container fuel-card"><div class="fuel-card-head"><div><div class="table-title">' + title + '</div><div class="fuel-card-sub" id="' + cid + '-sub">' + sub + '</div></div>' + (ctl || '') + '<span class="source-badge">RTE éCO2mix</span></div><div style="position:relative;height:' + h + 'px"><canvas id="' + cid + '" style="width:100%;height:' + h + 'px"></canvas></div></div>';
    // the series of the former page's selector (frs-env-series), French or English
    const ENV = [['nuclear', 'Production nucléaire', 'Nuclear output'], ['load', 'Consommation', 'Consumption'], ['wind', 'Production éolienne', 'Wind output'], ['solar', 'Production solaire', 'Solar output'],
      ['hydro', 'Production hydraulique', 'Hydro output'], ['exch', 'Importations nettes', 'Net import'], ['co2', 'Intensité CO₂', 'CO₂ intensity']];
    const envSel = '<select class="country-select" id="gm-fr-env-series" aria-label="' + T('Série', 'Series') + '">' + ENV.map(([k, f, e]) => '<option value="' + k + '">' + T(f, e) + '</option>').join('') + '</select>';
    sec.innerHTML = '<div class="hist-section-header open" onclick="toggleStrongSection(\'hs-gm-frdetail\')"><div class="hist-section-title">' + T('France en détail', 'France in detail') +
      '<span class="pkb-sec-note">' + T('RTE · tous les quarts d’heure · le jour choisi dans la barre', 'RTE · every quarter-hour · the day chosen in the bar') + '</span></div><svg class="hist-section-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg></div>' +
      '<div class="hist-section-body open" id="hs-body-gm-frdetail"><div class="kpi-strip fuel-kpis" id="gm-fr-kpis"></div>' + card('gm-fr-prod', T('Production par source et consommation · aujourd’hui', 'Production by source and consumption · today'), T('GW, pas de 15 minutes, consommation prévue la veille en pointillé', 'GW, 15-minute steps, consumption forecast the day before dashed'), 360) +
      '<div class="fuel-grid-2" style="margin-top:14px">' + card('gm-fr-flex', T('STEP et batteries', 'Pumped storage and batteries'), T('GW, pompage et charge sous zéro', 'GW, pumping and charging below zero'), 300) +
      card('gm-fr-env', T('Cette année face aux précédentes', 'This year against previous years'), T('Moyennes hebdomadaires', 'Weekly averages'), 300, envSel) + '</div></div>';
    after.after(sec);
    let drawn = null;   // the day drawn ('latest' or a date)
    const sub = id => r => { const e = $(id + '-sub'); if (e && r && r.sub) e.textContent = r.sub; };
    const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });
    // the title names the day shown: today, or the day chosen (or the earlier day the chart fell back to)
    const dayTitle = r => {
      const e = $('gm-fr-prod-sub'), t = e && e.previousElementSibling; if (!t || !r || !r.day) return;
      t.textContent = T('Production par source et consommation · ', 'Production by source and consumption · ') + (r.day === today() ? T('aujourd’hui', 'today')
        : new Date(r.day + 'T12:00:00Z').toLocaleDateString(T('fr-FR', 'en-GB'), { day: 'numeric', month: 'long', year: r.day.slice(0, 4) === today().slice(0, 4) ? undefined : 'numeric', timeZone: 'UTC' }));
    };
    // the day of the page's date picker (js/genmix.js gmSetHistDate: empty = the latest data)
    const want = () => window._gmHistDate || 'latest';
    const drawDay = () => {
      const day = want(); drawn = day;
      PKW.draw('fr-sys-prod', 'gm-fr-prod', { day }).then(r => { if (drawn !== day) return; sub('gm-fr-prod')(r); dayTitle(r); if (typeof _frsKpis === 'function') _frsKpis(r && r.day, r && r.R, 'gm-fr-kpis'); });
      PKW.draw('fr-sys-flex', 'gm-fr-flex', { day }).then(sub('gm-fr-flex'));
    };
    // the line under the title in the language shown (the widget writes it in English)
    const envSub = r => { const e = $('gm-fr-env-sub'), y = r && r.sub && /(\d{4}–\d{4})/.exec(r.sub), o = ENV.find(x => x[0] === (($('gm-fr-env-series') || {}).value || 'nuclear'));
      if (e && y && o) e.textContent = T(o[1] + ' · moyennes hebdomadaires · plage et moyenne ', o[2] + ' · weekly averages · range and mean ') + y[1]; };
    const drawEnv = () => PKW.draw('fr-sys-envelope', 'gm-fr-env', { series: ($('gm-fr-env-series') || {}).value || 'nuclear' }).then(envSub);
    $('gm-fr-env-series').addEventListener('change', drawEnv);
    const show = () => {
      // the zone kept by js/scope.js (the hidden select is synced to it only after load, without a change event)
      const v = window.PKScope && PKScope.get ? PKScope.get() : ($('pk-zone') || {}).value, fr = !v || v === 'all' || v.toUpperCase() === 'FR';
      sec.hidden = !fr;
      if (!fr || !sec.offsetParent) return;
      if (drawn === null) drawEnv();
      if (drawn !== want()) drawDay();
    };
    // a day chosen in the bar redraws the section (once the page's own board has been asked for it)
    window.addEventListener('load', () => { const f = window.gmSetHistDate; if (typeof f !== 'function' || f.pkbFr) return;
      window.gmSetHistDate = function () { const r = f.apply(this, arguments); setTimeout(show, 0); return r; }; window.gmSetHistDate.pkbFr = true; });
    document.addEventListener('change', e => { if (e.target && /^pk-zone/.test(e.target.id || '')) setTimeout(show, 50); });
    if ('IntersectionObserver' in window) new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) show(); }, { rootMargin: '300px' }).observe(sec);
    window.addEventListener('hashchange', () => setTimeout(show, 300)); setTimeout(show, 800);
  })();

  // ── Système: any past day from the page bar, in the Day-ahead page's style (‹ the day ›, Latest) (zero-loss audit,
  // 6 Dec. 2026: the former France system page browsed any day; owner: on the Système pages, not in the dashboard).
  //   · Mix de production: its date picker (js/genmix.js) gets the ‹ › steps; it drives the board and France in detail;
  //   · Consommation: the day (js/market.js loadLoad reads _loadDayOffset) chosen by ‹ › a date and Latest;
  //   · Échanges: its ‹ day › Today (js/market.js cbShiftDay) gets a date to pick any day. ──
  (function systemDays() {
    const today = () => (typeof pkTodayISO === 'function' ? pkTodayISO() : new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' }));
    const add = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
    const step = (dir, id, title) => { const b = document.createElement('button'); b.type = 'button'; b.id = id; b.className = 'pkb-day-step'; b.textContent = dir < 0 ? '‹' : '›'; b.title = title; return b; };
    const dateBox = (id, label) => { const w = document.createElement('span'); w.className = 'pkb-day-date';
      w.innerHTML = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg><input type="date" id="' + id + '" aria-label="' + label + '">';
      return w; };
    const PREV = T('Jour précédent', 'Previous day'), NEXT = T('Jour suivant', 'Next day');
    // Mix de production
    (function genmix() {
      const wrap = $('gm-date-picker-wrap'); if (!wrap || $('pkb-gm-prev')) return;
      const cur = () => window._gmHistDate || today();
      const prev = step(-1, 'pkb-gm-prev', PREV), next = step(1, 'pkb-gm-next', NEXT);
      wrap.parentNode.insertBefore(prev, wrap); wrap.parentNode.insertBefore(next, wrap.nextSibling);
      const sync = () => { next.disabled = !window._gmHistDate || window._gmHistDate >= today(); const i = $('gm-date-picker-input'); if (i) { i.max = today(); if (i.value !== (window._gmHistDate || '')) i.value = window._gmHistDate || ''; } };
      const go = d => { if (typeof window.gmSetHistDate !== 'function') return; window.gmSetHistDate(d >= today() ? '' : d); sync(); };
      prev.addEventListener('click', () => go(add(cur(), -1)));
      next.addEventListener('click', () => { if (!next.disabled) go(add(cur(), 1)); });
      const i = $('gm-date-picker-input'); if (i) i.addEventListener('change', () => setTimeout(sync, 0));
      const l = $('gm-date-latest-btn'); if (l) l.addEventListener('click', () => setTimeout(sync, 0));
      sync();
    })();
    // Consommation
    (function load() {
      const pg = $('page-load'), fl = pg && pg.querySelector('.pr-tabs-bar-filters'); if (!fl || $('pkb-load-day')) return;
      const day = () => add(today(), window._loadDayOffset || 0);
      const prev = step(-1, 'pkb-load-prev', PREV), next = step(1, 'pkb-load-next', NEXT), box = dateBox('pkb-load-day', T('Jour', 'Day'));
      const latest = document.createElement('button'); latest.type = 'button'; latest.className = 'pkb-day-latest'; latest.textContent = T('Dernier', 'Latest'); latest.title = T('Dernières données', 'Latest data');
      const upd = $('load-updated');
      // the day drives the daily section only: the history keeps its 3M–All zoom (js/pk-autotools.js, audit E7 6 Dec. 2026)
      [prev, box, next, latest].forEach(e => { e.dataset.pkDrives = 'hs-load-0'; fl.insertBefore(e, upd || null); });
      const input = box.querySelector('input');
      const sync = () => { const d = day(); input.max = today(); input.value = d; next.disabled = d >= today(); };
      const go = d => {
        if (typeof window.loadLoad !== 'function') return;
        if (d > today()) d = today();
        window._loadDayOffset = Math.round((Date.parse(d + 'T12:00:00Z') - Date.parse(today() + 'T12:00:00Z')) / 864e5);
        window._loadUserPicked = true;
        // the page's own day buttons follow (Today, Yesterday, -2, -7, -14 days)
        document.querySelectorAll('#load-day-btns .day-tab').forEach(b => b.classList.toggle('active', (b.getAttribute('onclick') || '').includes('(' + window._loadDayOffset + ',')));
        window.loadLoad(); sync();
      };
      prev.addEventListener('click', () => go(add(day(), -1)));
      next.addEventListener('click', () => { if (!next.disabled) go(add(day(), 1)); });
      input.addEventListener('change', () => { if (/^\d{4}-\d{2}-\d{2}$/.test(input.value)) go(input.value); });
      latest.addEventListener('click', () => { window._loadUserPicked = false; go(today()); });
      // the page may move to the latest day with data by itself, and its own day buttons change the day: the bar follows
      document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#load-day-btns .day-tab')) setTimeout(sync, 0); });
      const kpi = $('load-updated'); if (kpi) new MutationObserver(sync).observe(kpi, { childList: true, characterData: true, subtree: true });
      sync();
    })();
    // Échanges
    (function flows() {
      const lab = $('cb-day'); if (!lab || $('pkb-cb-day')) return;
      const box = dateBox('pkb-cb-day', T('Jour', 'Day')), input = box.querySelector('input');
      lab.after(box); lab.hidden = true;   // the field shows the day the page drew (js/market.js writes it on the label)
      const sync = () => { input.max = today(); const d = lab.dataset.day || window._cbDay || ''; if (d && input.value !== d) input.value = d; };
      input.addEventListener('change', () => { if (!/^\d{4}-\d{2}-\d{2}$/.test(input.value) || typeof window.loadCrossBorder !== 'function') return;
        window._cbDay = input.value > today() ? today() : input.value; window.loadCrossBorder(); });
      new MutationObserver(sync).observe(lab, { childList: true, characterData: true, subtree: true, attributes: true });
      sync();
    })();
  })();

  // ── The zone chosen at the top reaches the pages' own country selectors (owner, notes 212 and 1 Dec. 2026: the filter at the
  // top applies to as many charts as possible). Only on the open page, when it changes or opens; « Europe » leaves them. ──
  (function zoneBridge() {
    const IDS = ['spt-zone', 'spt-m-zone', 'cal-country', 'hz-neg', 'hz-spread', 'gms-zone', 'gm-single-zone', 'gm-hist-zone', 'cb-country', 'load-country', 'ma-zone',
      'ren-country', 'imb-zone', 'sprh-zone', 'wx-country', 'hydro-country', 'hdd-country', 'cap-country'];
    const sync = () => {
      const top = document.getElementById('pk-zone'), v = top && top.value; if (!v || v === 'all') return;
      const zc = v.toUpperCase(), BZ = { DE: 'DE_LU', LU: 'DE_LU', IT: 'IT_NORD', SE: 'SE_3', NO: 'NO_1', DK: 'DK_W', GB: 'UK' };
      const want = [zc, BZ[zc], zc + '_LU'].filter(Boolean);
      const pg = document.querySelector('.page.active'); if (!pg) return;
      IDS.forEach(id => { const el = pg.querySelector('#' + id); if (!el || el.tagName !== 'SELECT') return;
        const opt = [...el.options].find(o => want.includes(String(o.value).toUpperCase())); if (!opt || el.value === opt.value) return;
        el.value = opt.value; el.dispatchEvent(new Event('change', { bubbles: true })); });
    };
    let t = 0; const later = d => { clearTimeout(t); t = setTimeout(sync, d); };
    document.addEventListener('change', e => { if (e.target && /^pk-zone/.test(e.target.id || '')) later(80); });
    window.addEventListener('hashchange', () => later(1200));
    window.addEventListener('load', () => later(2500));
  })();

  // ── Prix négatifs: two tabs, « Prix » and « Production à prix négatif » (owner, note 214): who still produces
  // below 0 € (support contracts, obligations, wind and solar by support) gets its own tab ──
  (function negTabs() {
    const pn = document.querySelector('[data-subdomain-panel="negative"]'), k = $('flex-kpis'); if (!pn || !k) return;
    const prod = [...pn.children].find(c => c.contains(k)); if (!prod || prod.classList.contains('pr-tabs-sticky')) return;
    const bar = document.createElement('div'); bar.className = 'pkb-ntabs tabs-nav pk-views';
    bar.innerHTML = '<button type="button" class="tab-btn active" data-v="p">' + T('Prix', 'Prices') + '</button><button type="button" class="tab-btn" data-v="g">' + T('Production à prix négatif', 'Output at negative prices') + '</button>';
    const sticky = pn.querySelector(':scope > .pr-tabs-sticky'); (sticky || pn.firstChild).after(bar);
    const rest = () => [...pn.children].filter(c => c !== bar && c !== prod && !c.classList.contains('pr-tabs-sticky') && !c.classList.contains('pkb-head'));
    const show = v => { bar.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.v === v));
      prod.style.display = v === 'g' ? '' : 'none'; rest().forEach(c => { if (v === 'g') { c.dataset.pkbNt = c.style.display; c.style.display = 'none'; } else if (c.dataset.pkbNt !== undefined) { c.style.display = c.dataset.pkbNt; delete c.dataset.pkbNt; } });
      if (v === 'g') window.dispatchEvent(new Event('resize')); };
    bar.addEventListener('click', e => { const b = e.target.closest('.tab-btn'); if (b) show(b.dataset.v); });
    show('p');
  })();

  // ── Today = the Expert view only (owner, note 240, 5 Dec. 2026: « enlever Coup d’œil et Découverte ») ──
  // One view, so js/views.js draws no tabs; Quick look and Discovery stay in the document, hidden (their blocks are
  // still the dashboard widgets « Today · Quick look » and « Today · Discovery »). An old link to one of them
  // (#today?v=0 or ?v=1) opens Expert: with no tabs, js/nav-v2.js drops the ?v= from the address.
  (function todayExpert() {
    if (/[?&]pkbhome=1/.test(location.search)) return;   // the older trial below sets its own Today
    const ids = ['mrn2', 'hs-morning-2', 'hs-morning-fund', 'hs-morning-3', 'hs-morning-4', 'hs-morning-fc', 'hs-morning-idx'];
    window.PKBeta.views = Object.assign(window.PKBeta.views || {}, { morning: [['Expert', ids]] });
    // the first-visit line pointed to Discovery
    ['mrn-quick', 'mrn-learn', 'mrn-first'].forEach(id => { const x = $(id); if (x) { x.style.display = 'none'; x.dataset.pkbOff = '1'; } });
  })();

  // ── Today (structure S1): one view (owner, 23 Nov. 2026: keep the expert view only). Its first screen already holds
  // the six tiles and the three spot days of Quick look; the four "what drives the price" cards of Quick look join it,
  // and Discovery (story, quiz, one sentence, glossary) stays whole in a folded section at the bottom ──
  (function today() {
    // (owner, 29 Nov. 2026: the classic Today stays the home until a new landing page is designed together) off for now
    if (!/[?&]pkbhome=1/.test(location.search)) return;
    const mrn2 = $('mrn2'), kpis = $('mrn-kpis'), drivers = $('mrn-q-drivers'), learn = $('mrn-learn'), last = $('hs-morning-idx');
    if (!mrn2 || !learn || !last) return;
    // same order as Quick look: tiles, the three spot days, then the four driver cards
    const days = mrn2.querySelector('.mrn-3d');
    if (drivers && (days || kpis)) (days || kpis).after(drivers);
    // Quick look's « what moved » list goes along; its tiles and negative-price banner repeat Expert's and stay hidden
    const moved = $('mrn-q-moved'), movedSec = moved && moved.closest('section');
    if (movedSec && drivers) drivers.after(movedSec);
    const quick = $('mrn-quick'); if (quick) quick.style.display = 'none';
    const sec = document.createElement('div');
    sec.className = 'hist-section hist-section-strong collapsed'; sec.id = 'hs-morning-learn';
    sec.innerHTML = '<div class="hist-section-header open" onclick="toggleStrongSection(\'hs-morning-learn\')"><div class="hist-section-title">' +
      T('Découverte · le marché du jour expliqué', 'Discovery · today’s market explained') + '<span class="pk-hs-meta">' +
      T('l’histoire du jour, le quiz, la phrase à retenir, le glossaire', 'the story of the day, the quiz, the one sentence, the glossary') +
      '</span></div><svg class="hist-section-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg></div><div class="hist-section-body open"></div>';
    sec.lastChild.appendChild(learn);
    last.after(sec);
    // (brief of 25 Nov. 2026, owner's choice pending) the first screen keeps six blocks: the day's sentence, the
    // origination benchmarks, the key figures (spot, Cal+1, gas, carbon), what moved, the news. The rest of the day
    // (three spot days, the four driver cards, what moved, the next 4 weeks) waits one click away in a folded
    // section, and the deeper sections start folded: nothing leaves the page
    const fold = (id, fr, en, dfr, den, nodes) => {
      const x = document.createElement('div');
      x.className = 'hist-section hist-section-strong collapsed'; x.id = id;
      x.innerHTML = '<div class="hist-section-header open" onclick="toggleStrongSection(\'' + id + '\')"><div class="hist-section-title">' + T(fr, en) + '<span class="pk-hs-meta">' + T(dfr, den) +
        '</span></div><svg class="hist-section-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg></div><div class="hist-section-body open"></div>';
      nodes.filter(Boolean).forEach(n => x.lastChild.appendChild(n));
      return x;
    };
    const d30 = document.getElementById('mrn-30d'), d30Card = d30 && d30.closest('section');
    const detail = fold('hs-morning-detail', 'Le détail du jour', 'The day in detail',
      'les trois journées spot, ce qui fait le prix, les 4 prochaines semaines', 'the three spot days, what drives the price, the next 4 weeks',
      [days, drivers, movedSec, d30Card]);
    mrn2.after(detail);
    ['hs-morning-fund', 'hs-morning-3', 'hs-morning-4', 'hs-morning-fc'].forEach(id => { const x = $(id); if (x) x.classList.add('collapsed'); });
    window.PKBeta.views = Object.assign(window.PKBeta.views || {}, { morning: [['Expert', ['mrn2', 'hs-morning-detail', 'hs-morning-2', 'hs-morning-fund', 'hs-morning-3', 'hs-morning-4', 'hs-morning-fc', 'hs-morning-idx', 'hs-morning-learn']]] });
  })();

  // ── Batteries › Europe: the co-optimised value is a PowerKlock model, a tool (owner's note 202, 29 Nov. 2026) ──
  (function bessTool() {
    const mark = () => document.querySelectorAll('#page-bess .table-title').forEach(t => {
      const own = [...t.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
      if (t.querySelector('.pk-beta-tool') || (window.pkEN ? pkEN(own) : own) !== 'Co-optimised value by zone') return;
      const b = document.createElement('span'); b.className = 'pk-beta-tool';
      b.textContent = T('Outil · calcul PowerKlock', 'Tool · PowerKlock model'); t.appendChild(b);
    });
    window.addEventListener('load', () => { mark(); setTimeout(mark, 1500); });
    document.addEventListener('click', () => setTimeout(mark, 400));
  })();

  // ── Beta notice ── (not on a shared dashboard or a bare page: no button there to switch, and no site chrome; css/site.css
  // hides it too when the shared board is recognised later)
  if (/^#solo=/.test(location.hash) || document.documentElement.classList.contains('pk-bare') || document.body.classList.contains('pk-solo')) return;
  const main = document.querySelector('main') || document.body;
  const note = document.createElement('div');
  note.className = 'pk-beta-note';
  note.innerHTML = T('<b>Version bêta</b> · nouvelle organisation de <i>Électricité spot › Vue d’ensemble</i> et <i>Day-ahead › Quotidien</i>. Bouton « Bêta » en haut pour revenir à la version actuelle.',
                     '<b>Beta</b> · new layout of <i>Power spot › Overview</i> and <i>Day-ahead › Daily</i>. “Beta” button at the top to go back to the current version.');
  main.insertBefore(note, main.firstChild);
})();

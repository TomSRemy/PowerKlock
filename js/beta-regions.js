// Beta · Système › Régions enriched, ENR & PPA › Capture › « Par région », and GO › France auctions
// with a price chart by region (owner, 5 Dec. 2026, mockups « Régions enrichie » v3 and « GO par région » option B,
// notes 72 and 187). Loaded only when the beta is on (js/beta.js); the current site is untouched.
// (owner, 6 Dec. 2026, plan « données de marché / valorisation », move 2) what a region's output is WORTH (captured
// price, capture rate, gap to the M0) left Régions for ENR & PPA › Capture › « Par région », merged there with the capture
// rate by region that sat under Cannibalisation; Régions keeps what is physical (generation, consumption, capacity, load
// factors). Both pages share the region and the month chosen, and link to each other.
//   · Regions: one region and one month chosen in the bar. Data: data/history/regions/<YYYY-MM>.json (monthly job
//     scripts/fetch_fr_regions_monthly.py, from Sept. 2026), data/history/fr_regional_capture.json (yearly, consolidated)
//     and data/cre_m0.json (national M0, yearly baseload). Every key figure carries its change vs the month before
//     (js/kpi-tone.js colours it), the regional gaps are drawn in the series colours (a gap between regions is not a
//     rise in time), and the method sits in a folded « Méthode et sources » block. The page's own charts (load factors,
//     load factors by month, capacity, gas and power demand, the daily table) all stay, under their own tabs.
//   · The gap to the M0 by region is a PowerKlock calculation: the CRE publishes a national M0 only.
(function () {
  'use strict';
  if (!window.PKBeta || !window.PKBeta.on) return;
  const $ = id => document.getElementById(id);
  const isFr = () => !window.PKI18n || window.PKI18n.lang !== 'en';
  const T = (fr, en) => (isFr() ? fr : en);
  const nf = (v, d) => v == null || !isFinite(v) ? '–' : (isFr() ? (+v).toFixed(d).replace('.', ',') : (+v).toFixed(d));
  const sg = (v, d) => (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v), d);
  const base = () => (typeof DATA_BASE !== 'undefined' && DATA_BASE ? DATA_BASE : 'data/');
  const get = p => fetch(base() + p).then(r => r.ok ? r.json() : null).catch(() => null);
  const WC = '#14D3A9', SC = '#FBBF24';   // wind (mint) and solar (yellow): the site's series colours (js/regions.js); a gap between regions is not a change in time
  const SHORT = { 11: 'IDF', 24: 'CVL', 27: 'BFC', 28: 'NOR', 32: 'HDF', 44: 'GES', 52: 'PDL', 53: 'BRE', 75: 'NAQ', 76: 'OCC', 84: 'ARA', 93: 'PACA' };
  const FIRST = '2026-09';   // first month kept by the monthly job (the consolidated file ends in August 2026)
  const KEY = 'pk-reg-b';
  const esc = x => String(x == null ? '' : x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const monthName = (ym, o) => new Date(ym + '-15T12:00:00Z').toLocaleDateString(isFr() ? 'fr-FR' : 'en-GB', Object.assign({ month: 'long', year: 'numeric', timeZone: 'UTC' }, o || {}));
  const monthShort = ym => monthName(ym, { month: 'short', year: undefined });
  const addMonth = (ym, n) => { const d = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + n, 15)); return d.toISOString().slice(0, 7); };
  const ICON = b => '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + b + '</svg>';
  const CHEV = '<svg class="hist-section-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>';
  const sec = (id, icon, title, meta, body) => `<div class="hist-section hist-section-strong" id="${id}"><div class="hist-section-header open" onclick="toggleStrongSection('${id}')"><div class="hist-section-title">${ICON(icon)}<span class="pkr-t" id="${id}-t">${title}</span><span class="pk-hs-meta" id="${id}-m">${meta}</span></div>${CHEV}</div><div class="hist-section-body open" id="hs-body-${id.slice(3)}">${body}</div></div>`;
  const card = (id, title, sub, src, h) => `<div class="chart-container fuel-card" style="min-width:0"><div class="fuel-card-head"><div><div class="table-title" id="${id}-title">${title}</div><div class="fuel-card-sub" id="${id}-sub">${sub}</div></div><span class="source-badge">${src}</span></div><div style="position:relative;height:${h}px"><canvas id="${id}" style="width:100%;height:${h}px"></canvas></div></div>`;
  const meth = (id, html) => `<details class="pk-meth" id="${id}"><summary>${T('Méthode et sources', 'Method and sources')}</summary><div class="pk-meth-b">${html}</div></details>`;
  // a link to one view of another page (js/reserves.js › pkGoView): the view named in the language on screen
  const xl = (route, view, label, s) => `<a href="#${route}" data-pk-go="${route}" data-pk-view="${esc(view || '')}"${s ? ` data-pk-sec="${s}"` : ''}>${label} ›</a>`;

  // ════════════════ Système › Régions ════════════════
  const pg = $('page-regions');
  if (pg && $('hs-regions-0')) {
    const S = { region: '76', month: null, m0p: 'year', unit: 'eur' };
    try { const v = JSON.parse(sessionStorage.getItem(KEY) || '{}'); if (v.region) S.region = v.region; if (v.month) S.month = v.month; } catch (_) { /* storage blocked */ }
    const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify({ region: S.region, month: S.month })); } catch (_) { /* ignore */ } };
    const I_MAP = '<path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z"/>', I_LINE = '<path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/>', I_BAR = '<rect x="4" y="10" width="4" height="10"/><rect x="10" y="4" width="4" height="16"/><rect x="16" y="13" width="4" height="7"/>';
    const src1 = T('RTE éCO2mix régional · ENTSO-E', 'RTE éCO2mix regional · ENTSO-E');
    const month = sec('hs-reg-month', I_MAP, T('Région · mois', 'Region · month'), T('région et mois choisis dans la barre', 'region and month chosen in the bar'),
      `<div class="kpi-strip fuel-kpis" id="reg-b-kpis"></div>
       <div class="fuel-note" id="reg-b-note1"></div>
       <div class="pk-xlink pk-xlinks">${xl('renewables/capture', T('Par région', 'By region'), T('Ce que vaut la production de chaque région : prix capté et écart au M0 (Capture › Par région)', 'What each region’s output is worth: capture price and gap to the M0 (Capture › By region)'))}${xl('markets/go/auctions', T('Enchères France', 'France auctions'), T('Les garanties d’origine vendues aux enchères, région par région (GO › Enchères France)', 'Guarantees of origin sold at auction, region by region (GO › France auctions)'))}</div>
       ${meth('reg-b-meth1', '')}`);
    // ── ENR & PPA › Capture › Par région: the region's capture price, its gap to national and to the M0, its capture rate ──
    const capMonth = sec('hs-cap-reg', I_MAP, T('Prix capté par région', 'Capture price by region'), T('région et mois choisis ci-dessous', 'region and month chosen below'),
      `<div class="pk-sec-controls"><span class="fuel-toolbar-lbl">${T('Région', 'Region')}</span><select class="country-select" id="reg-c-region" aria-label="${T('Région', 'Region')}"></select><span class="fuel-toolbar-lbl">${T('Mois', 'Month')}</span><select class="country-select" id="reg-c-month" aria-label="${T('Mois', 'Month')}"></select></div>
       <div class="kpi-strip fuel-kpis" id="reg-c-kpis"></div>
       <div class="fuel-grid-2" style="margin-bottom:6px">${card('reg-capgap-w', T('Éolien · prix capté région − national', 'Wind · regional − national capture price'), '', src1, 330)}${card('reg-capgap-s', T('Solaire · prix capté région − national', 'Solar · regional − national capture price'), '', src1, 330)}</div>
       <div class="fuel-note" id="reg-c-note1"></div>
       <div class="pk-xlink pk-xlinks">${xl('system/france/regions', T("Vue d'ensemble", 'Overview'), T('Production, consommation et facteurs de charge de la région (Système › Régions)', 'The region’s generation, consumption and load factors (System › Regions)'))}${xl('renewables/capture', T('Comparer les pays', 'Compare countries'), T('Le taux de capture par pays (Capture › Comparer les pays)', 'Capture rates by country (Capture › Compare countries)'))}</div>
       ${meth('reg-c-meth1', '')}`);
    const m0 = sec('hs-reg-m0', I_LINE, T('Écart au M0 et taux de capture', 'Gap to the M0 and capture rate'), T('par région, calcul PowerKlock', 'by region, a PowerKlock calculation'),
      `<div class="fuel-grid-2" style="margin-bottom:6px">${card('reg-m0gap', T('Écart au M0 par région', 'Gap to the M0 by region'), '', T('RTE · ENTSO-E · CRE', 'RTE · ENTSO-E · CRE'), 360)}${card('reg-caphist', T('Taux de capture · région et France', 'Capture rate · region and France'), '', src1, 360)}</div>
       <div class="fuel-note" id="reg-b-note2"></div>
       ${meth('reg-b-meth2', '')}`);
    const pc = sec('hs-reg-pc', I_BAR, T('Production et consommation par région', 'Generation and consumption by region'), T('moyenne du mois, GW', 'monthly average, GW'),
      `<div class="chart-container fuel-card" style="margin-bottom:6px"><div class="fuel-card-head"><div><div class="table-title" id="reg-pc-title">${T('Production et consommation par région', 'Generation and consumption by region')}</div><div class="fuel-card-sub" id="reg-pc-sub"></div></div><span class="source-badge">${T('RTE éCO2mix régional', 'RTE éCO2mix regional')}</span></div><div style="position:relative;height:${innerWidth < 700 ? 440 : 290}px"><canvas id="reg-pc" style="width:100%;height:${innerWidth < 700 ? 440 : 290}px"></canvas></div></div>
       <div class="fuel-note" id="reg-b-note3"></div>`);
    $('hs-regions-0').insertAdjacentHTML('beforebegin', month + pc);
    // the capture rate by region over one or several years (js/capture-regions.js) leaves Cannibalisation for this view
    const capPg = $('page-renewables'), yrSel = $('cn-reg-year');
    if (capPg) {
      capPg.insertAdjacentHTML('beforeend', capMonth + m0 + sec('hs-cap-reg-yr', I_BAR, T('Taux de capture par région · sur une ou plusieurs années', 'Capture rate by region · over one or several years'),
        T('années complètes, régions classées, avec la France', 'full years, regions ranked, with France'), ''));
      const yb = $('hs-body-cap-reg-yr'), ctl = yrSel && yrSel.closest('.pk-sec-controls'), grid = $('cn-reg') && $('cn-reg').closest('.fuel-grid-2'), note = $('cn-reg-note');
      if (yb) [ctl, grid, note].forEach(e => { if (e) yb.appendChild(e); });
      if (ctl) ctl.style.margin = '0';
    }
    // region and month in the bar, before the « updated » badge; they drive the first two blocks only (data-pk-drives:
    // js/pk-autotools.js then leaves the load factors by month their own 3M–All zoom)
    const fl = pg.querySelector('.pr-tabs-bar-filters');
    if (fl) fl.insertAdjacentHTML('afterbegin', `<select class="country-select" id="reg-b-region" data-pk-drives="hs-reg-month hs-reg-pc" aria-label="${T('Région', 'Region')}"></select><select class="country-select" id="reg-b-month" data-pk-drives="hs-reg-month hs-reg-pc" aria-label="${T('Mois', 'Month')}"></select>`);

    let dataP = null;
    const load = () => dataP || (dataP = (async () => {
      const now = (typeof pkTodayISO === 'function' ? pkTodayISO() : new Date().toISOString()).slice(0, 7), list = [];
      for (let m = FIRST; m <= now; m = addMonth(m, 1)) list.push(m);
      const [files, yr, cre] = await Promise.all([Promise.all(list.map(m => get('history/regions/' + m + '.json'))), get('history/fr_regional_capture.json'), get('cre_m0.json')]);
      const M = {}; files.forEach(f => { if (f && f.regions) M[f.month] = f; });
      return { M, months: Object.keys(M).sort(), yr, cre };
    })());

    const gw = (r, f, k) => r.mwh[k] / (r.rows * f.stepMin / 60) / 1000;   // MWh over the hours covered → mean GW
    const prodMWh = r => ['nuc', 'therm', 'wind', 'solar', 'hydro', 'bio'].reduce((a, k) => a + (r.mwh[k] || 0), 0);
    const prodGW = (r, f) => prodMWh(r) / (r.rows * f.stepMin / 60) / 1000;
    const mLabel = (f, o) => monthName(f.month, o) + (f.complete ? '' : T(' (à date)', ' (to date)'));
    // a change written for js/kpi-tone.js: the % first (its threshold reads the first figure), then the level
    const chgPct = (a, b, d, unit, vs) => b ? (a >= b ? '▲ ' : '▼ ') + sg((a - b) / Math.abs(b) * 100, 1) + ' % · ' + sg(a - b, d) + ' ' + unit + ' vs ' + vs : '';
    const chgPts = (a, b, vs) => (a >= b ? '▲ ' : '▼ ') + sg(a - b, 1) + T(' pt', ' pt') + (Math.abs(a - b) >= 2 ? 's' : '') + ' vs ' + vs;
    const kpi = (label, v, unit, chg, meta, extra, good) => `<div class="kpi-card"${good ? ` data-good="${good}"` : ''}><div class="kpi-label">${label}</div><div class="kpi-value">${v}<span class="kpi-unit">${unit}</span></div>${extra || ''}<div class="kpi-chg">${chg}</div><div class="kpi-meta">${meta}</div></div>`;
    // the capture rate under a capture price: capture price ÷ the month's baseload (mean of the published daily averages)
    const rateLine = (R, F, k) => `<div class="pkr-rate">${T('taux ', 'rate ')}${nf(R.cap[k] / F.base * 100, 1)} % <span>· France ${nf(F.national[k].cap / F.base * 100, 1)} %</span></div>`;

    function yearBase(cre, y) {   // the year's baseload: the CRE M0 file's monthly baseload (all steps), weighted by days
      const ms = cre && cre.estimate ? Object.entries(cre.estimate).filter(([k, v]) => k.slice(0, 4) === y && v && v.baseAll != null) : [];
      if (ms.length < 12) return null;
      const d = ms.reduce((a, [, v]) => a + (v.days || 0), 0);
      return d ? ms.reduce((a, [, v]) => a + v.baseAll * v.days, 0) / d : null;
    }
    function lastFullYear(yr) {
      if (!yr) return null;
      const ys = Object.keys(yr.national).filter(y => Object.values(yr.regions).every(r => r.years[y] && r.years[y].wind && r.years[y].wind.complete !== false && r.years[y].solar && r.years[y].solar.complete !== false)).sort();
      return ys[ys.length - 1] || null;
    }

    // the region and month chosen: one pair of lists in Régions' bar, one in Capture › Par région, both on the same state
    function lists(D, rid, mid, redraw) {
      const rs = $(rid), ms = $(mid), f0 = D.M[D.months[D.months.length - 1]];
      if (rs && !rs.options.length) {
        rs.innerHTML = Object.entries(f0.regions).sort((a, b) => a[1].name.localeCompare(b[1].name, 'fr')).map(([c, r]) => `<option value="${c}">${esc(r.name)}</option>`).join('');
        rs.addEventListener('change', () => { S.region = rs.value; save(); redraw(); syncLf(); });
      }
      if (ms && !ms.options.length) {
        ms.innerHTML = D.months.slice().reverse().map(m => `<option value="${m}">${esc(mLabel(D.M[m]))}</option>`).join('');
        ms.addEventListener('change', () => { S.month = ms.value; save(); redraw(); });
      }
      if (!S.month || !D.M[S.month]) { const full = D.months.filter(m => D.M[m].complete); S.month = full[full.length - 1] || D.months[D.months.length - 1]; }
      if (!f0.regions[S.region]) S.region = '76';
      if (rs) rs.value = S.region; if (ms) ms.value = S.month;
      const F = D.M[S.month], P = D.M[addMonth(S.month, -1)], R = F.regions[S.region], RP = P && P.regions[S.region];
      return { F, P, R, RP, mL: mLabel(F), vs: P ? monthShort(P.month) : '' };
    }
    const srcLine = (F, P) => T('Source : RTE éCO2mix régional (ODRÉ) × prix day-ahead France (ENTSO-E), ', 'Source: RTE éCO2mix regional (ODRÉ) × France day-ahead price (ENTSO-E), ') +
      F.priceDays + T(' jours avec prix. Variations : contre ', ' days with prices. Changes: against ') + (P ? monthName(P.month) : T('la moyenne des 12 régions', 'the mean of the 12 regions')) + '.';
    const srcPara = F => T(`<p>Source : RTE éCO2mix régional sur ODRÉ (licence Etalab), ${F.source.nature === 'real-time' ? 'données temps réel' : 'données consolidées'} ; prix ENTSO-E ; fichier data/history/regions/${F.month}.json (job mensuel scripts/fetch_fr_regions_monthly.py).</p>`,
      `<p>Source: RTE éCO2mix regional on ODRÉ (Etalab licence), ${F.source.nature === 'real-time' ? 'real-time data' : 'consolidated data'}; ENTSO-E prices; file data/history/regions/${F.month}.json (monthly job scripts/fetch_fr_regions_monthly.py).</p>`);

    // ── Système › Régions: what is physical (generation, consumption, load factors), the chosen region and month ──
    async function draw() {
      const D = await load();
      if (!D.months.length) { const k = $('reg-b-kpis'); if (k) k.innerHTML = '<div class="fuel-note">' + T('Données régionales mensuelles indisponibles.', 'Monthly regional data not available.') + '</div>'; return; }
      const { F, P, R, RP, mL, vs } = lists(D, 'reg-b-region', 'reg-b-month', draw);
      const t1 = $('hs-reg-month-t'); if (t1) t1.textContent = R.name + ' · ' + mL;
      // ── key figures: change vs the month before (or vs the 12 regions when there is none), national figure in the meta ──
      const all = Object.values(F.regions), avg = k => all.reduce((a, r) => a + (k(r) || 0), 0) / all.length;
      const rank = k => all.slice().sort((a, b) => k(b) - k(a)).indexOf(R) + 1;
      const rk = n => isFr() ? (n === 1 ? '1re' : n + 'e') : n + ({ 1: 'st', 2: 'nd', 3: 'rd' }[n] || 'th');
      const vsAvg = T('moy. des 12 régions', 'mean of the 12 regions');
      const cons = gw(R, F, 'cons'), prod = prodGW(R, F), consFR = all.reduce((a, r) => a + gw(r, F, 'cons'), 0);
      const c1 = RP ? chgPct(cons, gw(RP, P, 'cons'), 2, 'GW', vs) : chgPct(cons, avg(r => gw(r, F, 'cons')), 2, 'GW', vsAvg);
      const c2 = RP ? chgPct(prod, prodGW(RP, P), 2, 'GW', vs) : chgPct(prod, avg(r => prodGW(r, F)), 2, 'GW', vsAvg);
      const c3 = RP ? chgPts(R.lf.wind, RP.lf.wind, vs) : chgPts(R.lf.wind, avg(r => r.lf.wind), vsAvg);
      const c4 = RP ? chgPts(R.lf.solar, RP.lf.solar, vs) : chgPts(R.lf.solar, avg(r => r.lf.solar), vsAvg);
      $('reg-b-kpis').innerHTML =
        kpi(T('Consommation moyenne', 'Average consumption'), nf(cons, 2), 'GW', c1, nf(cons / consFR * 100, 1) + T(' % de la France', ' % of France'), '', 'down') +
        kpi(T('Production moyenne', 'Average generation'), nf(prod, 2), 'GW', c2, T('couvre ', 'covers ') + nf(prod / cons * 100, 0) + T(' % de la consommation', ' % of consumption'), '', 'up') +
        kpi(T('Facteur de charge éolien', 'Wind load factor'), nf(R.lf.wind, 1), '%', c3, rk(rank(r => r.lf.wind)) + T(' des 12 régions', ' of the 12 regions'), '', 'up') +
        kpi(T('Facteur de charge solaire', 'Solar load factor'), nf(R.lf.solar, 1), '%', c4, rk(rank(r => r.lf.solar)) + T(' des 12 régions', ' of the 12 regions'), '', 'up');
      if (window.PKTone) setTimeout(() => PKTone.run(), 50);
      $('reg-b-note1').textContent = T('Source : RTE éCO2mix régional (ODRÉ). Variations : contre ', 'Source: RTE éCO2mix regional (ODRÉ). Changes: against ') + (P ? monthName(P.month) : T('la moyenne des 12 régions', 'the mean of the 12 regions')) + '.';
      $('reg-b-meth1').querySelector('.pk-meth-b').innerHTML = T(
        `<p>Production et consommation : énergie des quarts d’heure RTE éCO2mix régional (MWh = puissance × pas) ÷ heures couvertes, en GW moyens ; production = nucléaire, thermique, hydraulique, éolien, solaire, bioénergies. Facteur de charge : moyenne du taux de charge (TCH) publié par RTE.</p>
         <p>Le prix capté, le taux de capture et l’écart au M0 de chaque région sont dans ENR &amp; PPA › Capture › Par région.</p>`,
        `<p>Generation and consumption: energy of RTE éCO2mix regional quarter-hours (MWh = power × step) ÷ hours covered, as mean GW; generation = nuclear, thermal, hydro, wind, solar, bioenergy. Load factor: mean of RTE’s published load factor (TCH).</p>
         <p>Each region’s capture price, capture rate and gap to the M0 are under RES &amp; PPA › Capture › By region.</p>`) + srcPara(F);
      drawPc(F, mL);
    }

    // ── ENR & PPA › Capture › Par région: what the region's output is worth, the chosen region and month ──
    async function drawCap() {
      const D = await load();
      if (!D.months.length) { const k = $('reg-c-kpis'); if (k) k.innerHTML = '<div class="fuel-note">' + T('Données régionales mensuelles indisponibles.', 'Monthly regional data not available.') + '</div>'; return; }
      const { F, P, R, RP, mL, vs } = lists(D, 'reg-c-region', 'reg-c-month', drawCap);
      const t1 = $('hs-cap-reg-t'); if (t1) t1.textContent = T('Prix capté · ', 'Capture price · ') + R.name + ' · ' + mL;
      const capChg = k => RP && RP.cap[k] != null ? chgPct(R.cap[k], RP.cap[k], 1, '€', vs) : chgPct(R.cap[k], F.national[k].cap, 1, '€', T('national', 'national'));
      const capMeta = k => sg(R.gapNat[k], 1) + T(' € par rapport au national (', ' € against national (') + nf(F.national[k].cap, 1) + ') · M0 ' + sg(R.gapM0[k], 1) + ' €';
      $('reg-c-kpis').innerHTML =
        kpi(T('Prix capté éolien', 'Wind capture price'), nf(R.cap.wind, 1), '€/MWh', capChg('wind'), capMeta('wind'), rateLine(R, F, 'wind')) +
        kpi(T('Prix capté solaire', 'Solar capture price'), nf(R.cap.solar, 1), '€/MWh', capChg('solar'), capMeta('solar'), rateLine(R, F, 'solar'));
      if (window.PKTone) setTimeout(() => PKTone.run(), 50);
      drawGaps(F, mL);
      // one short source line under the charts (a longer one would be folded into a second « Méthode et sources »)
      $('reg-c-note1').textContent = T('Source : RTE éCO2mix régional (ODRÉ) × day-ahead France (ENTSO-E).', 'Source: RTE éCO2mix regional (ODRÉ) × France day-ahead (ENTSO-E).');
      const miss = F.days.length - F.priceDays;
      $('reg-c-meth1').querySelector('.pk-meth-b').innerHTML = '<p>' + esc(srcLine(F, P)) + '</p>' + T(
        `<p>Prix capté = Σ(production régionale × prix day-ahead France du quart d’heure de livraison, heure de Paris) ÷ Σ production ; national = même calcul sur la somme des 12 régions. La France est une seule zone de prix : l’écart régional vient seulement du profil de production. Taux de capture = prix capté ÷ prix base du mois (moyenne des prix moyens journaliers publiés), la base du reste du site ; en %, l’écart au national est en points de taux.${miss > 0 ? ' ' + miss + ' jour(s) du mois sans prix publié : non comptés.' : ''}</p>
         <p>Écart au M0 = même prix capté sur les seuls pas à prix ≥ 0 (convention CRE) − M0 national de la CRE (${F.m0Ref.windSrc === 'cre' ? 'officiel' : 'estimation PowerKlock'} pour l’éolien, ${F.m0Ref.solarSrc === 'cre' ? 'officiel' : 'estimation PowerKlock'} pour le solaire) : calcul PowerKlock, la CRE ne publie qu’un M0 national.</p>`,
        `<p>Capture price = Σ(regional output × France day-ahead price of the delivery quarter-hour, Paris time) ÷ Σ output; national = the same on the sum of the 12 regions. France is one price zone: a regional gap comes only from the output profile. Capture rate = capture price ÷ the month’s baseload (mean of the published daily averages), the baseload used across the site; in %, the gap to national is in rate points.${miss > 0 ? ' ' + miss + ' day(s) of the month without a published price: left out.' : ''}</p>
         <p>Gap to the M0 = the same capture price on the steps priced ≥ 0 only (CRE convention) − the CRE’s national M0 (${F.m0Ref.windSrc === 'cre' ? 'official' : 'PowerKlock estimate'} for wind, ${F.m0Ref.solarSrc === 'cre' ? 'official' : 'PowerKlock estimate'} for solar): a PowerKlock calculation, the CRE publishes a national M0 only.</p>`) + srcPara(F);
      drawM0(D, F); drawHist(D, R.name);
    }
    // drawn when its view is shown (js/views.js says which), and again when its region or month changes
    document.addEventListener('pk-view', e => { if (e.detail && e.detail.key === 'renewables' && e.detail.label === 'By region') setTimeout(drawCap, 60); });

    // ── regional − national capture price, wind and solar: diverging bars, regions ranked, zero = national; in €/MWh or
    // in points of capture rate (capture price ÷ the month's baseload, the same baseload as the rest of the site) ──
    function drawGaps(F, mL) {
      const pct = S.unit === 'pct', codes = Object.keys(F.regions);
      const yAx = lab => ({ ticks: { color: C_TX3, font: ctx => ({ size: 10, weight: lab[ctx.index] === SHORT[S.region] ? '700' : '400' }), autoSkip: false }, grid: { display: false } });
      const zero = { annotations: { z: { type: 'line', scaleID: 'x', value: 0, borderColor: C_TX2, borderWidth: 1 } } };
      const gap = (r, k) => r.gapNat[k] == null ? null : pct ? (r.cap[k] - F.national[k].cap) / F.base * 100 : r.gapNat[k];
      const div = (id, k, col) => {
        const rows = codes.map(c => [c, gap(F.regions[c], k)]).filter(r => r[1] != null).sort((a, b) => b[1] - a[1]), lab = rows.map(r => SHORT[r[0]]);
        const st = pct ? 2 : 5, m = Math.max(st, Math.ceil(Math.max(...rows.map(r => Math.abs(r[1]))) / st) * st);
        const u = pct ? T(' pt', ' pt') : ' €';
        _fuelChart(id, { type: 'bar', data: { labels: lab, datasets: [{ label: pct ? T('Écart au national (points de taux de capture)', 'Gap to national (capture-rate points)') : T('Écart au national (€/MWh)', 'Gap to national (€/MWh)'), data: rows.map(r => +r[1].toFixed(2)),
          backgroundColor: rows.map(r => rgba(col, r[0] === S.region ? 1 : .6)), borderRadius: 2 }] },
          options: _fuelOpts({ indexAxis: 'y', plugins: { legend: { display: false }, annotation: zero, tooltip: { callbacks: {
            title: it => F.regions[rows[it[0].dataIndex][0]].name,
            label: c => { const r = F.regions[rows[c.dataIndex][0]]; return ' ' + nf(r.cap[k], 1) + ' €/MWh · ' + nf(r.cap[k] / F.base * 100, 1) + ' % · ' + sg(c.parsed.x, pct ? 1 : 1) + u + T(' vs national', ' vs national'); } } } },
          scales: { x: _fuelAxis(pct ? T('points de taux de capture, région − national', 'capture-rate points, region − national') : T('€/MWh, région − national', '€/MWh, region − national'), { min: -m, max: m }), y: yAx(lab) } }) }, 'regions-' + k + '-capture-gap-' + S.unit + '-' + F.month);
        const s = $(id + '-sub');
        if (s) s.textContent = mL + (pct ? T(' · points de taux de capture · zéro = national, ', ' · capture-rate points · zero = national, ') + nf(F.national[k].cap / F.base * 100, 1) + ' %'
          : T(' · €/MWh · zéro = national, ', ' · €/MWh · zero = national, ') + nf(F.national[k].cap, 1) + ' €/MWh');
        PKW.periodButtons(id, [['eur', '€/MWh'], ['pct', '%']], S.unit, v => { S.unit = v; drawGaps(F, mL); });
      };
      div('reg-capgap-w', 'wind', WC); div('reg-capgap-s', 'solar', SC);
    }
    // ── gap to the M0 by region: the chosen month, or the last full year (yearly regional file) ──
    function drawM0(D, F) {
      const Y = lastFullYear(D.yr), b = Y ? yearBase(D.cre, Y) : null;
      if (S.m0p === 'year' && Y && b) S.m0p = Y;   // the last full year first (mockup v3), the chosen month one click away
      if (S.m0p !== 'month' && !(Y && b && S.m0p === Y)) S.m0p = 'month';
      PKW.periodButtons('reg-m0gap', (Y && b ? [[Y, Y]] : []).concat([['month', monthShort(F.month) + ' ' + F.month.slice(0, 4)]]), S.m0p, v => { S.m0p = v; drawM0(D, F); });
      let rows;
      if (S.m0p === 'month') rows = Object.entries(F.regions).map(([c, r]) => [c, r.gapM0.wind, r.gapM0.solar]);
      else rows = Object.entries(D.yr.regions).map(([c, r]) => { const y = r.years[Y]; return [c, y.wind.gap.curt * b, y.solar.gap.curt * b]; });
      rows = rows.filter(r => SHORT[r[0]]).sort((a, b2) => (b2[1] || 0) - (a[1] || 0));
      const lab = rows.map(r => SHORT[r[0]]), r2 = v => v == null ? null : +v.toFixed(2);
      const m = Math.max(2, Math.ceil(Math.max(...rows.flatMap(r => [Math.abs(r[1] || 0), Math.abs(r[2] || 0)])) / 2) * 2);
      const names = Object.fromEntries(Object.entries(F.regions).map(([c, r]) => [c, r.name]));
      _fuelChart('reg-m0gap', { type: 'bar', data: { labels: lab, datasets: [
        { label: T('Éolien', 'Wind'), data: rows.map(r => r2(r[1])), backgroundColor: rgba(WC, .8), borderRadius: 2 },
        { label: T('Solaire', 'Solar'), data: rows.map(r => r2(r[2])), backgroundColor: rgba(SC, .8), borderRadius: 2 }] },
        options: _fuelOpts({ indexAxis: 'y', plugins: { legend: _fuelOpts().plugins.legend, annotation: { annotations: { z: { type: 'line', scaleID: 'x', value: 0, borderColor: C_TX2, borderWidth: 1 } } },
          tooltip: { callbacks: { title: it => names[rows[it[0].dataIndex][0]] || '', label: c => ' ' + c.dataset.label + ' : ' + sg(c.parsed.x, 2) + ' €/MWh' } } },
          scales: { x: _fuelAxis(T('€/MWh, M0 local − M0 national', '€/MWh, local M0 − national M0'), { min: -m, max: m }),
            y: { ticks: { color: C_TX3, font: ctx => ({ size: 10, weight: lab[ctx.index] === SHORT[S.region] ? '700' : '400' }), autoSkip: false }, grid: { display: false } } } }) }, 'regions-m0-gap-' + S.m0p);
      const s = $('reg-m0gap-sub');
      if (s) s.textContent = S.m0p === 'month'
        ? mLabel(F) + T(' · €/MWh · M0 local (pas à prix ≥ 0) − M0 national ', ' · €/MWh · local M0 (steps priced ≥ 0) − national M0 ') + nf(F.m0Ref.wind, 1) + ' / ' + nf(F.m0Ref.solar, 1)
        : Y + T(' · €/MWh · écart de taux de capture (prix > 0) × base ', ' · €/MWh · gap in capture rate (prices > 0) × baseload ') + nf(b, 2) + ' €/MWh';
      $('reg-b-note2').textContent = T('Sources : RTE éCO2mix régional (ODRÉ), day-ahead ENTSO-E, M0 de la CRE.', 'Sources: RTE éCO2mix regional (ODRÉ), ENTSO-E day-ahead, CRE M0.');
      $('reg-b-meth2').querySelector('.pk-meth-b').innerHTML = T('<p>L’écart au M0 par région est un calcul PowerKlock (M0 de la CRE : cre_m0.json).</p>', '<p>The gap to the M0 by region is a PowerKlock calculation (CRE M0: cre_m0.json).</p>') + T(
        `<p>Mois : M0 local = prix capté de la région sur les seuls pas à prix ≥ 0, comme le M0 de la CRE ; on lui retire le M0 national du mois (CRE, ou estimation PowerKlock tant que la CRE n’a pas publié). Données data/history/regions/&lt;mois&gt;.json.</p>
         <p>Année ${Y || ''} : RTE éCO2mix régional consolidé (data/history/fr_regional_capture.json) ; écart = (taux de capture de la région − taux national, production aux pas à prix &gt; 0) × prix base de l’année${b ? ' (' + nf(b, 2) + ' €/MWh, moyenne des bases mensuelles de cre_m0.json pondérée par les jours)' : ''}.</p>
         <p>Taux de capture : prix capté ÷ prix base, toutes heures, années complètes ; la ligne pointillée est la France (somme des 12 régions).</p>`,
        `<p>Month: local M0 = the region’s capture price on the steps priced ≥ 0 only, like the CRE’s M0; the month’s national M0 is taken off (CRE, or the PowerKlock estimate until the CRE publishes). Data data/history/regions/&lt;month&gt;.json.</p>
         <p>Year ${Y || ''}: RTE éCO2mix regional consolidated data (data/history/fr_regional_capture.json); gap = (the region’s capture rate − the national rate, output at steps priced &gt; 0) × the year’s baseload${b ? ' (' + nf(b, 2) + ' €/MWh, mean of the monthly baseloads of cre_m0.json weighted by days)' : ''}.</p>
         <p>Capture rate: capture price ÷ baseload, all hours, full years; the dotted line is France (sum of the 12 regions).</p>`);
    }
    // ── capture rate of the region and of France, full years ──
    function drawHist(D, name) {
      const j = D.yr; if (!j || !j.regions[S.region]) return;
      const ry = j.regions[S.region].years, ys = Object.keys(j.national).filter(y => ry[y] && ry[y].solar && ry[y].wind && ry[y].solar.complete !== false && ry[y].wind.complete !== false).sort();
      const pt = v => v == null ? null : +(v * 100).toFixed(1);
      const short = SHORT[S.region];
      _fuelChart('reg-caphist', { type: 'line', data: { labels: ys, datasets: [
        _fuelLineDs(T('Éolien ', 'Wind ') + short, ys.map(y => pt(ry[y].wind.all)), WC, { borderWidth: 2.2, pointRadius: 2.5 }),
        _fuelLineDs(T('Éolien France', 'Wind France'), ys.map(y => pt(j.national[y].wind.all)), WC, { borderDash: [5, 4], borderWidth: 1.4 }),
        _fuelLineDs(T('Solaire ', 'Solar ') + short, ys.map(y => pt(ry[y].solar.all)), SC, { borderWidth: 2.2, pointRadius: 2.5 }),
        _fuelLineDs(T('Solaire France', 'Solar France'), ys.map(y => pt(j.national[y].solar.all)), SC, { borderDash: [5, 4], borderWidth: 1.4 })] },
        options: _fuelOpts({ scales: { x: _fuelXAxis(), y: _fuelAxis(T('% du prix base', '% of baseload')) } }) }, 'regions-capture-history-' + short);
      const t = $('reg-caphist-title'); if (t) t.textContent = T('Taux de capture · ', 'Capture rate · ') + name + T(' et France', ' and France');
      const s = $('reg-caphist-sub'); if (s) s.textContent = T('% du prix base · années complètes ', '% of baseload · full years ') + (ys[0] || '') + '–' + (ys[ys.length - 1] || '');
    }
    // ── generation and consumption of every region over the month (mean GW) ──
    function drawPc(F, mL) {
      const rows = Object.entries(F.regions).sort((a, b) => prodGW(b[1], F) - prodGW(a[1], F)), lab = rows.map(([c]) => SHORT[c]);
      const small = innerWidth < 700, sel = c => c === S.region;
      const tick = { color: C_TX3, font: ctx => ({ size: 10, weight: lab[ctx.index] === SHORT[S.region] ? '700' : '400' }), autoSkip: false, maxRotation: 0 };
      _fuelChart('reg-pc', { type: 'bar', data: { labels: lab, datasets: [
        { label: T('Production', 'Generation'), data: rows.map(([, r]) => +prodGW(r, F).toFixed(2)), backgroundColor: rows.map(([c]) => rgba('#7FC8F8', sel(c) ? 1 : .7)), borderRadius: 2 },
        { label: T('Consommation', 'Consumption'), data: rows.map(([, r]) => +gw(r, F, 'cons').toFixed(2)), backgroundColor: rgba(C_TX2, .35), borderColor: C_TX2, borderWidth: 1, borderRadius: 2 }] },
        options: small ? _fuelOpts({ indexAxis: 'y', plugins: { legend: _fuelOpts().plugins.legend, tooltip: { callbacks: { title: it => rows[it[0].dataIndex][1].name } } }, scales: { x: _fuelAxis('GW', { beginAtZero: true }), y: { ticks: tick, grid: { display: false } } } })
          : _fuelOpts({ plugins: { legend: _fuelOpts().plugins.legend, tooltip: { callbacks: { title: it => rows[it[0].dataIndex][1].name } } }, scales: { x: Object.assign(_fuelXAxis(), { ticks: tick }), y: _fuelAxis('GW', { beginAtZero: true }) } }) }, 'regions-generation-consumption-' + F.month);
      const s = $('reg-pc-sub'); if (s) s.textContent = mL + T(' · GW moyens · production = nucléaire, thermique, hydraulique, éolien, solaire, bioénergies', ' · mean GW · generation = nuclear, thermal, hydro, wind, solar, bioenergy');
      const t = $('reg-pc-title'); if (t) t.textContent = T('Production et consommation par région · ', 'Generation and consumption by region · ') + mL;
      $('reg-b-note3').textContent = T('Source : RTE éCO2mix régional (ODRÉ, licence Etalab), data/history/regions/', 'Source: RTE éCO2mix regional (ODRÉ, Etalab licence), data/history/regions/') + F.month + '.json.';
    }
    // the load-factor-by-month chart of the daily board follows the region of the bar
    function syncLf() {
      const s = $('reg-region'), name = ($('reg-b-region') || {}).selectedOptions; if (!s || !name || !name[0]) return;
      const v = name[0].textContent; if ([...s.options].some(o => o.value === v) && s.value !== v) { s.value = v; s.dispatchEvent(new Event('change')); }
    }
    const orig = window.renderRegions;
    window.renderRegions = function () { draw().then(() => setTimeout(syncLf, 1500)); return orig ? orig.apply(this, arguments) : undefined; };
  }

  // ════════════════ ENR & PPA › Capture › Compare countries: link to the French regions (Par région) ════════════════
  const eu = $('hs-body-renewables-eu');
  if (eu) eu.insertAdjacentHTML('beforeend', `<div class="pk-xlink pk-xlinks">${xl('renewables/capture', T('Par région', 'By region'), T('Les régions françaises : prix capté et écart au M0 (Capture › Par région)', 'The French regions: capture price and gap to the M0 (Capture › By region)'))}</div>`);

  // ════════════════ GO › France auctions: a price chart by region next to the volume chart (note 187, option B) ════════════════
  const vol = $('go-auct-reg');
  if (vol) {
    const vc = vol.closest('.chart-container'), grid = vc && vc.parentElement, cal = $('go-auct-cal') && $('go-auct-cal').closest('.chart-container');
    if (grid && cal) {
      vc.style.minWidth = '0';
      const t = vc.querySelector('.table-title'); if (t) t.textContent = T('Dernière enchère par région · volume', 'Latest auction by region · volume');
      [vol, vol.parentElement].forEach(e => { e.style.height = '360px'; });
      vc.insertAdjacentHTML('afterend', `<div class="chart-container fuel-card" style="min-width:0"><div class="fuel-card-head"><div><div class="table-title">${T('Dernière enchère par région · prix', 'Latest auction by region · price')}</div><div class="fuel-card-sub" id="go-auct-regp-sub"></div></div><span class="source-badge">${T('Enchères mensuelles EEX', 'EEX monthly auctions')}</span></div><div style="position:relative;height:360px"><canvas id="go-auct-regp" style="width:100%;height:360px"></canvas></div></div>`);
      grid.after(cal); cal.style.marginBottom = '14px';
    }
  }
})();

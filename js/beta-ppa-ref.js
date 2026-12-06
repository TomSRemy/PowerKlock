// ════════════════════════════════════════════════════════════════════
// BETA · Renouvelables & PPA › Référence PPA (#renewables/ppa-ref), loaded by js/beta.js only when the beta is on.
// Mockup « Référence PPA v2 » validated by the owner (5 Dec. 2026), with his changes: an even number of blocks in
// every grid, the « What if… » charts at the bottom of the page in a folded section, the sensitivities computed (not
// typed in), the bridge rebuilt (each Cal on its own, premium, GO, imbalance, the model's residual apart).
//   ① Reference price: 4 key figures, the solar and wind PPA against the weighted forward, from forward to PPA
//   ② What moved the price: the bridge over 7 days, 30 days, since 2 Nov. or a year (widget ppa-bridge, js/dash-widgets.js)
//   ③ Contract length: 1 to 5 years, the years after the last quoted Cal hollow (« not quoted »)
//   ④ Imbalance cost (owner, 6 Dec. 2026, plan « données de marché / valorisation », move 1): what forecast errors cost
//     a wind or solar park per MWh produced, month by month; it was the Électricité overview's « Équilibrage » card
//   ⑤ What if…: the table, then ⑥ the six charts, one input changed at a time (folded)
// Data: data/history/ppa_benchmark.json (the published price, scripts/ppa_daily.py),
// data/history/ppa_sensitivity.json (the same pricer run again with one input changed, scripts/ppa_daily.py --sens) and
// data/history/fr_imbalance_cost.json (scripts/fetch_fr_imbalance_cost.py, the cost the pricer takes off the price).
// No figure is typed in this file: every one is read from those two files.
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  if (!window.PKBeta || !PKBeta.on) return;
  const main = document.querySelector('main.main'); if (!main) return;
  const EN = !!(window.PKI18n && PKI18n.lang === 'en');
  const T = (fr, en) => (EN ? en : fr);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const nf = (v, d = 2) => (v == null || !isFinite(v)) ? '–' : Number(v).toLocaleString(EN ? 'en-GB' : 'fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const sg = (v, d = 2) => (v == null || !isFinite(v)) ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v), d);
  // a change with its arrow (js/kpi-tone.js colours it: a rise red, a fall green, grey when steady)
  const ch = (v, d = 2, unit = '') => (v == null || !isFinite(v)) ? '–' : (Math.abs(v) < 0.005 ? '= ' : v > 0 ? '▲ ' : '▼ ') + sg(v, d) + unit;
  const dm = iso => iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '';
  const BASE = () => (typeof DATA_BASE !== 'undefined' && DATA_BASE ? DATA_BASE : 'data/');
  const get = p => fetch(BASE() + p, { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
  const PID = 'pkb-ppaRef';
  // the site's solar and wind colours (js/pk-chart-system.js recolours a series named after a fuel anyway)
  const fc = (k, d) => (typeof pkFuelColor === 'function' && pkFuelColor(k)) || d;
  const SOL = fc('solaire', '#FBBF24'), WIN = fc('éolien', '#14D3A9'), FWD = '#7A93AB', UP = '#ED6965', DN = '#14D3A9';
  const TECHS = ['solar', 'wind'], TN = t => t === 'solar' ? T('solaire', 'solar') : T('éolien', 'wind');
  const TNc = t => t === 'solar' ? T('Solaire', 'Solar') : T('Éolien', 'Wind');
  const COL = { solar: SOL, wind: WIN };
  const PL = t => EN ? TNc(t) + ' PPA' : 'PPA ' + TN(t);   // « PPA solaire » / « Solar PPA »
  const st = { tech: 'both', win: '30' };

  // ── pieces (the site's classes) ──
  const ICO = { lvl: '<path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/>', bridge: '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>',
    dur: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>', imb: '<path d="M12 3v18M5 8h14M7 8l-3 6h6zM17 8l-3 6h6z"/>', tab: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 10v10"/>', ifs: '<path d="M4 6h16M7 12h10M10 18h4"/>' };
  const chev = '<svg class="hist-section-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>';
  const ico = k => '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + ICO[k] + '</svg>';
  const sec = (id, k, title, meta, body, closed) => '<div class="hist-section hist-section-strong' + (closed ? ' collapsed' : '') + '" id="' + id + '"><div class="hist-section-header open" onclick="toggleStrongSection(\'' + id + '\')">' +
    '<div class="hist-section-title">' + ico(k) + title + '<span class="pk-hs-meta">' + meta + '</span></div>' + chev + '</div><div class="hist-section-body open">' + body + '</div></div>';
  const card = (cid, title, h, note, tech) => '<div class="chart-container fuel-card"' + (tech ? ' data-tech="' + tech + '"' : '') + ' style="position:relative"><div class="fuel-card-head"><div><div class="table-title">' + title + '</div>' +
    '<div class="fuel-card-sub" id="' + cid + '-sub"></div></div><span class="source-badge">PowerKlock</span></div><div style="position:relative;height:' + h + 'px"><canvas id="' + cid + '"></canvas></div>' +
    (note ? '<div class="fuel-note" style="margin-bottom:0">' + note + '</div>' : '') + '</div>';
  const fold = html => '<details class="pp-fold" style="margin-top:4px"><summary>' + T('Méthode et sources', 'Method and sources') + '</summary><div class="fuel-note" style="line-height:1.7">' + html + '</div></details>';
  const kpi = (l, v, u, c, meta) => '<div class="kpi-card"><div class="kpi-label">' + l + '</div><div class="kpi-value">' + v + '<span class="kpi-unit">' + u + '</span></div><div class="kpi-chg">' + c + '</div>' + (meta ? '<div class="kpi-meta">' + meta + '</div>' : '') + '</div>';
  const set = (id, html) => { const e = document.getElementById(id); if (e) e.innerHTML = html; };

  // ── the page ──
  const pg = document.createElement('div');
  pg.className = 'page'; pg.id = 'page-' + PID;
  const SRC1 = T('Source : PowerKlock, pricer PPA (réglages par défaut), forwards EEX Cal pondérés par la production.', 'Source: PowerKlock, PPA pricer (default settings), EEX Cal forwards weighted by output.');
  pg.innerHTML = '<div class="pr-tabs-sticky"><div class="pr-tabs-bar">' +
    '<div class="pr-breadcrumb"><span class="pr-breadcrumb-parent pk-bc-static">' + T('Renouvelables &amp; PPA', 'Renewables &amp; PPA') + '</span><span class="pr-breadcrumb-sep">›</span><span class="pr-breadcrumb-current">' + T('Référence PPA', 'PPA benchmark') + '</span></div>' +
    '<div class="pr-tabs-separator"></div>' +
    '<div class="tabs-nav pk-views" role="tablist" id="ppr-tabs"><button type="button" class="tab-btn active" data-go="ppr-s-ref">' + T('Prix de référence', 'Reference price') + '</button>' +
      '<button type="button" class="tab-btn" data-go="ppr-s-bridge">' + T('Pont', 'Bridge') + '</button><button type="button" class="tab-btn" data-go="ppr-s-dur">' + T('Sensibilité', 'Sensitivity') + '</button>' +
      '<button type="button" class="tab-btn" data-go="ppr-s-imb">' + T('Coût des écarts', 'Imbalance cost') + '</button></div>' +
    '<div class="pr-tabs-bar-filters"><div class="pk-gf-group" id="ppr-tech"><button type="button" class="pk-gf-btn active" data-t="both">' + T('Solaire et éolien', 'Solar and wind') + '</button>' +
      '<button type="button" class="pk-gf-btn" data-t="solar">' + T('Solaire', 'Solar') + '</button><button type="button" class="pk-gf-btn" data-t="wind">' + T('Éolien', 'Wind') + '</button></div>' +
      '<span class="updated-badge" id="ppr-badge"></span></div></div></div>' +
    '<div class="pk-beta-read" id="ppr-read"></div>' +
    sec('ppr-s-ref', 'lvl', T('Le prix de référence', 'The reference price'), T('Solaire et éolien face au forward', 'Solar and wind against the forward'),
      '<div class="kpi-strip ppr-k4" id="ppr-k1"></div>' +
      card('ppr-c-ref', T('PPA solaire et éolien face au forward · 6 mois', 'Solar and wind PPA against the forward · 6 months'), 320,
        SRC1 + T(' Écart entre forward et PPA = profil, cannibalisation, risque et coûts.', ' Gap between forward and PPA = profile, cannibalisation, risk and costs.')) +
      '<div class="fuel-grid-2" style="margin-top:14px">' +
        card('ppr-c-wf-solar', T('Du forward au PPA solaire', 'From forward to solar PPA'), 300, T('Source : PowerKlock, décomposition du prix publié, Cal du ténor.', 'Source: PowerKlock, breakdown of the published price, Cal of the tenor.'), 'solar') +
        card('ppr-c-wf-wind', T('Du forward au PPA éolien', 'From forward to wind PPA'), 300, T('Source : PowerKlock, décomposition du prix publié, Cal du ténor.', 'Source: PowerKlock, breakdown of the published price, Cal of the tenor.'), 'wind') + '</div>' +
      '<div id="ppr-m-ref"></div>') +
    sec('ppr-s-bridge', 'bridge', T('Ce qui a fait bouger le prix', 'What moved the price'), T('Chaque Cal, la prime, GO, écarts ; résidu du modèle à part', 'Each Cal, premium, GO, imbalance; the model’s residual apart'),
      '<div class="pk-gf-group" id="ppr-win" style="margin-bottom:10px;display:inline-flex"><button type="button" class="pk-gf-btn" data-w="7">7 ' + T('j', 'd') + '</button>' +
        '<button type="button" class="pk-gf-btn active" data-w="30">30 ' + T('j', 'd') + '</button><button type="button" class="pk-gf-btn" data-w="since">' + T('Depuis le 2 nov.', 'Since 2 Nov.') + '</button>' +
        '<button type="button" class="pk-gf-btn" data-w="365">' + T('1 an', '1 year') + '</button></div>' +
      '<div class="fuel-grid-2">' +
        card('ppr-c-br-solar', T('Pont du PPA solaire', 'Solar PPA bridge'), 320, '<span id="ppr-br-n-solar"></span>', 'solar') +
        card('ppr-c-br-wind', T('Pont du PPA éolien', 'Wind PPA bridge'), 320, '<span id="ppr-br-n-wind"></span>', 'wind') + '</div>' +
      '<div id="ppr-m-bridge"></div>') +
    sec('ppr-s-dur', 'dur', T('Durée du contrat', 'Contract length'), T('Le prix d’un contrat de 1 à 5 ans', 'The price of a 1- to 5-year contract'),
      '<div class="kpi-strip ppr-k4" id="ppr-k2"></div>' +
      card('ppr-c-dur', T('Prix PPA selon la durée du contrat', 'PPA price by contract length'), 300, '<span id="ppr-dur-n"></span>') +
      '<div id="ppr-m-dur"></div>') +
    sec('ppr-s-imb', 'imb', T('Coût des écarts', 'Imbalance cost'), T('Ce que les erreurs de prévision coûtent à un parc, par MWh produit', 'What forecast errors cost a park, per MWh produced'),
      '<div class="kpi-strip ppr-k4" id="ppr-k3"></div>' +
      card('ppr-c-imb', T('Coût des écarts éolien et solaire · par mois', 'Wind and solar imbalance cost · by month'), 300,
        T('Source : ENTSO-E (prévision J-1, prix des écarts RTE), RTE éCO2mix · calcul PowerKlock.',
          'Source: ENTSO-E (day-ahead forecast, RTE imbalance prices), RTE éCO2mix · PowerKlock calculation.')) +
      '<div class="pk-xlink pk-xlinks" id="ppr-imb-links"><a href="#markets/spot/imbalance" data-pk-go="markets/spot/imbalance" data-pk-view="' + T('Prix des écarts', 'Imbalance prices') + '">' +
        T('Les prix des écarts PRE+ et PRE− du jour (Électricité › Équilibrage)', 'Today’s PRE+ and PRE− imbalance prices (Power › Balancing)') + ' ›</a></div>' +
      '<div id="ppr-m-imb"></div>') +
    sec('ppr-s-tab', 'tab', T('Si un élément change : le tableau', 'If one input changes: the table'), T('Un élément à la fois, le reste inchangé', 'One input at a time, the rest unchanged'),
      '<div class="table-wrap" style="overflow-x:auto;margin-bottom:10px"><table class="data-table" id="ppr-tab"></table></div><div class="fuel-note" id="ppr-tab-n"></div>') +
    sec('ppr-s-if', 'ifs', T('Si un élément change : les graphiques', 'If one input changes: the charts'), T('Six éléments de la méthode, même échelle', 'Six inputs of the method, same scale'),
      '<div class="fuel-grid-2" id="ppr-ifs"></div><div class="fuel-note" id="ppr-if-n" style="margin-top:-4px"></div><div id="ppr-m-if"></div>', true);
  main.appendChild(pg);

  // ── data ──
  let J = null, S = null, ready = null;
  const load = () => ready || (ready = Promise.all([get('history/ppa_benchmark.json'), get('history/ppa_sensitivity.json')]).then(([j, s]) => { J = j; S = s; }));
  const days = () => Object.keys((J && J.days) || {}).sort();
  const lastDay = () => { const ks = days(); return S && S.day && J.days[S.day] ? S.day : ks[ks.length - 1]; };
  const before = (d, n) => { const lim = new Date(Date.parse(d) - n * 864e5).toISOString().slice(0, 10); return days().filter(x => x <= lim).pop(); };
  const baseOk = () => !!(S && S.base && S.day === lastDay());
  const shown = t => st.tech === 'both' || st.tech === t;
  const calLbl = y => 'Cal ' + String(y).slice(2);

  // ── ① the reference price ──
  function drawRef() {
    const d1 = lastDay(), d0 = before(d1, 30), L = J.days[d1], P = d0 && J.days[d0];
    const tenor = (L.tenor || '').split('-');
    set('ppr-badge', 'Cal ' + tenor[0] + '–' + tenor[tenor.length - 1] + ' · ' + dm(d1));
    const vs = T(' vs ', ' vs ') + dm(d0);
    const pct = t => L[t].ppa / L[t].ref * 100, pct0 = t => P && P[t] ? P[t].ppa / P[t].ref * 100 : null;
    const fw = L.fwd || (S && S.base && S.base.solar && Object.fromEntries(S.base.solar.years.map(y => [String(y.y), y.fwd]))) || {};
    set('ppr-k1', TECHS.map(t => kpi(T('PPA ', '') + TN(t) + T('', ' PPA'), nf(L[t].ppa), '€/MWh', P && P[t] ? ch(L[t].ppa - P[t].ppa, 2, ' €/MWh' + vs) : '',
        L[t].genLo != null ? 'P10–P90 ' + nf(L[t].genLo, 1) + ' – ' + nf(L[t].genHi, 1) : '')).join('') +
      kpi(T('Solaire en % du forward', 'Solar as % of the forward'), nf(pct('solar'), 1), '%', pct0('solar') != null ? ch(pct('solar') - pct0('solar'), 1, ' pt' + vs) : '', T('éolien ', 'wind ') + nf(pct('wind'), 1) + ' %') +
      kpi(T('Forward Cal pondéré', 'Weighted Cal forward'), nf(L.solar.ref), '€/MWh', P ? ch(L.solar.ref - P.solar.ref, 2, ' €/MWh' + vs) : '',
        Object.keys(fw).sort().map(y => calLbl(y) + ' ' + nf(fw[y])).join(' · ')));
    // the curve: 6 months, rebuilt days dashed
    const ks = days().filter(d => d >= before(d1, 183) && d <= d1), g = (t, k) => ks.map(d => J.days[d][t] ? J.days[d][t][k] : null);
    const dash = { segment: { borderDash: c => J.days[ks[c.p1DataIndex]] && J.days[ks[c.p1DataIndex]].rebuilt ? [4, 3] : undefined } };
    const ds = [];
    TECHS.filter(shown).forEach(t => ds.push(_fuelLineDs(PL(t), g(t, 'ppa'), COL[t], Object.assign({ borderWidth: 2 }, dash))));
    const ft = st.tech === 'wind' ? 'wind' : 'solar';
    // (no fuel name in the label: the chart system would paint it in that fuel's colour)
    ds.push(_fuelLineDs(T('Forward Cal pondéré', 'Weighted Cal forward'), g(ft, 'ref'), FWD, { borderWidth: 1.2, borderDash: [2, 3] }));
    _fuelChart('ppr-c-ref', { type: 'line', data: { labels: ks, datasets: ds }, options: _fuelOpts({ scales: { x: _fuelDayAxis(ks), y: _fuelAxis('€/MWh') } }) }, 'ppa-reference');
    const nFix = ks.filter(d => J.days[d].fixed).length;
    set('ppr-c-ref-sub', TECHS.filter(shown).map(t => TNc(t) + ' ' + nf(L[t].ppa)).join(' · ') + ' · forward ' + nf(L[ft].ref) + ' €/MWh' + T(' (pondéré par la production ', ' (weighted by ') + TN(ft) + T(')', ' output)') + ' · ' +
      T('pointillés : jours recalculés (forwards du jour, modèle actuel)', 'dashed: recomputed days (that day’s forwards, current model)') + (nFix ? T(', dont ', ', of which ') + nFix + T(' corrigés en novembre', ' corrected in November') : ''));
    // from forward to PPA, on today's inputs
    TECHS.forEach(t => {
      const b = baseOk() && S.base[t];
      if (!b) { set('ppr-c-wf-' + t + '-sub', T('Décomposition pas encore calculée', 'Breakdown not computed yet')); return; }
      // cannibalisation = the value at the generator's capture less the profiled value: closes on the stored value exactly
      const prof = b.years.reduce((a, y) => a + y.wt * y.fwd * (y.prof - 1), 0), can = b.fair - b.refW - prof;
      const steps = [[T('Profil', 'Profile'), prof], [T('Cannib.', 'Cannib.'), can], [T('Prime', 'Premium'), -b.prem], [T('Écarts', 'Imbalance'), -b.imb], ['GO', b.go], [T('Marge', 'Margin'), -b.margin]];
      const rest = b.ppa - (b.refW + steps.reduce((a, s) => a + s[1], 0));
      if (Math.abs(rest) >= 0.05) steps.push([T('Autres', 'Other'), rest]);
      waterfall('ppr-c-wf-' + t, ['Forward', b.refW], steps, 'PPA', COL[t], false);
      set('ppr-c-wf-' + t + '-sub', 'Forward ' + nf(b.refW) + ' → PPA ' + nf(b.ppa) + ' €/MWh · ' + T('profil ', 'profile ') + sg(prof) + ', ' + T('cannibalisation ', 'cannibalisation ') + sg(can));
    });
    read();
  }

  // a waterfall: a rise red, a fall green (site rule); the residual grey
  function waterfall(cid, start, steps, endL, endCol, tight) {
    const small = window.innerWidth < 700;
    const SH = { 'Forward': 'Fwd', 'Profil': 'Prof.', 'Profile': 'Prof.', 'Cannib.': 'Cann.', 'Prime': 'Prm', 'Premium': 'Prm', 'Écarts': 'Éc.', 'Imbalance': 'Imb', 'Marge': 'Mrg', 'Margin': 'Mrg', 'Autres': 'Aut.', 'Other': 'Oth.' };
    let run = start[1]; const bars = [[start[0], [0, start[1]], FWD]];
    steps.forEach(([l, v]) => { bars.push([l, [run, run + v], v >= 0 ? UP : DN]); run += v; });
    bars.push([endL, [0, run], endCol]);
    _fuelChart(cid, { type: 'bar', data: { labels: bars.map(b => small && SH[b[0]] ? SH[b[0]] : b[0]), datasets: [{ label: '€/MWh', data: bars.map(b => b[1]), backgroundColor: bars.map(b => b[2]), borderWidth: 0 }] },
      options: _fuelOpts({ plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => { const v = c.raw; return Array.isArray(v) ? (c.dataIndex === 0 || c.dataIndex === bars.length - 1 ? nf(v[1]) : sg(v[1] - v[0])) + ' €/MWh' : ''; } } } },
        scales: { x: Object.assign(_fuelXAxis(), { ticks: { color: C_TX3, font: { size: small ? 8 : 10 }, maxRotation: 0, autoSkip: false } }), y: _fuelAxis('€/MWh', tight ? {} : { beginAtZero: true }) } }) }, cid);
  }

  // ── ② the bridge (the site's widget, one model for the page and the dashboards) ──
  async function drawBridge() {
    for (const t of TECHS) {
      if (!shown(t)) continue;
      const res = window.PKW ? await PKW.draw('ppa-bridge', 'ppr-c-br-' + t, { tech: t, win: st.win }) : null;
      set('ppr-c-br-' + t + '-sub', res && res.sub ? esc(res.sub) : '');
      const r = window.PKPpaBridge ? await PKPpaBridge(t, st.win) : null;
      set('ppr-br-n-' + t, r ? T('Source : PowerKlock, prix publiés du ', 'Source: PowerKlock, published prices of ') + dm(r.d0) + T(' et du ', ' and ') + dm(r.d1) +
        (r.exact ? T(', le ', ', the ') + dm(r.d0) + T(' recalculé avec le modèle actuel.', ' recomputed with the current model.') : T(' ; recalcul du premier jour absent : forwards en bloc.', '; first day not recomputed: forwards as one block.')) : '');
    }
  }

  // ── ③ contract length ──
  const durRows = t => {   // [[years, end year, ppa, forward]]: the published tenor and the tenor points
    const b = S.base[t], y0 = b.years[0].y, yN = b.years[b.years.length - 1].y, out = [];
    for (let k = 1; k <= 5; k++) { const y = y0 + k - 1, p = y === yN ? b : S.points.tenor && S.points.tenor[String(y)] && S.points.tenor[String(y)][t];
      out.push([k, y, p ? p.ppa : null, p ? p.refW : null, y > yN]); }
    return out;
  };
  function drawDur() {
    if (!baseOk() || !S.points || !S.points.tenor) { set('ppr-k2', ''); set('ppr-c-dur-sub', T('Sensibilités pas encore calculées pour ce jour', 'Sensitivities not computed for this day yet')); return; }
    const n = S.base.solar.years.length, yN = S.base.solar.years[n - 1].y, y0 = S.base.solar.years[0].y;
    const R = { solar: durRows('solar'), wind: durRows('wind') };
    const k = (t, i) => { const r = R[t][i - 1], b = S.base[t]; return kpi(TNc(t) + T(', contrat ', ', ') + i + (i > 1 ? T(' ans', '-year contract') : T(' an', '-year contract')), nf(r[2]), '€/MWh', ch(r[2] - b.ppa, 2, ' €/MWh' + T(' vs ', ' vs ') + n + T(' ans', ' years')),
      i <= n ? (i === 1 ? calLbl(y0) + T(' seul', ' alone') : calLbl(y0) + '–' + String(r[1]).slice(2)) : 'Cal ' + Array.from({ length: i - n }, (_, q) => String(yN + q + 1).slice(2)).join(T(' et ', ' and ')) + T(' non cotés', ' not quoted')); };
    set('ppr-k2', k('solar', 1) + k('solar', 5) + k('wind', 1) + k('wind', 5));
    const small = window.innerWidth < 700;
    const lbl = R.solar.map(([i, y, , , ext]) => small ? [i + (i > 1 ? T(' ans', ' yrs') : T(' an', ' yr')), ext ? T('non coté', 'not quoted') : i === n ? T('(réf.)', '(ref.)') : ''] :
      [i + (i > 1 ? T(' ans', ' years') : T(' an', ' year')) + (i === n ? T(' (réf.)', ' (ref.)') : ''), ext ? '+ ' + calLbl(y) + T(' non coté', ' not quoted') : i === 1 ? calLbl(y0) : String(y0).slice(2) + '–' + String(y).slice(2)]);
    const seg = c => R.solar[c.p1DataIndex] && R.solar[c.p1DataIndex][4] ? [5, 4] : undefined;
    const dds = (lab, v, col, extra) => _fuelLineDs(lab, v, col, Object.assign({ borderWidth: 2, segment: { borderDash: seg }, pointRadius: R.solar.map(r => r[0] === n ? 7 : 4.5), pointBorderWidth: 2,
      pointBackgroundColor: R.solar.map(r => r[4] ? '#0f1419' : col), pointBorderColor: col }, extra || {}));
    const ft = st.tech === 'wind' ? 'wind' : 'solar';
    const ds = TECHS.filter(shown).map(t => dds(PL(t), R[t].map(r => r[2]), COL[t]));
    ds.push(dds(T('Forward pondéré de la durée', 'Weighted forward of the tenor'), R[ft].map(r => r[3]), FWD, { borderWidth: 1.2 }));
    _fuelChart('ppr-c-dur', { type: 'line', data: { labels: lbl, datasets: ds }, options: _fuelOpts({ scales: { x: Object.assign(_fuelXAxis(), { ticks: { color: C_TX3, font: { size: small ? 9 : 10 }, maxRotation: 0, autoSkip: false } }), y: _fuelAxis('€/MWh') } }) }, 'ppa-duration');
    set('ppr-c-dur-sub', T('Départ janvier ', 'Start January ') + y0 + T(' · référence publiée : ', ' · published benchmark: ') + n + T(' ans', ' years') + T(' · points creux : Cal ', ' · hollow points: Cal ') +
      R.solar.filter(r => r[4]).map(r => r[1]).join(T(' et ', ' and ')) + T(' non cotés, pris au niveau du Cal ', ' not quoted, taken at the level of Cal ') + yN);
    set('ppr-dur-n', T('Source : PowerKlock, pricer PPA relancé pour 1 à 5 ans, forwards EEX Cal ', 'Source: PowerKlock, PPA pricer run again for 1 to 5 years, EEX Cal forwards ') + y0 + '–' + yN + T(', données du ', ', data of ') + dm(S.day) + '.');
  }

  // ── ④ the table and ⑤ the charts: one input changed at a time ──
  // the shape of a response, read on its own points: a straight line when no point is off the line through the two ends
  // by more than 1 % of the range
  const linear = (xs, ys) => { const n = xs.length, a = ys[0], b = ys[n - 1], span = Math.abs(b - a) || 1;
    return xs.every((x, i) => Math.abs(a + (b - a) * (x - xs[0]) / (xs[n - 1] - xs[0]) - ys[i]) <= 0.01 * span); };
  function series(kind, t) {   // [[label, x, ppa]] with the current price at its own place
    const b = S.base[t], P = S.points[kind] || {};
    if (kind === 'capture') { const q = S.capture[t] || {}; return [['P10', 10, q.p10], ['P25', 25, q.p25], ['P50', 50, b.ppa], ['P75', 75, q.p75], ['P90', 90, q.p90]]; }
    const rows = Object.keys(P).map(k => [+k, P[k][t] && P[k][t].ppa]);
    const x0 = kind === 'alpha' ? 25 : kind === 'hedge' ? b.hedge : 0;
    if (!rows.some(r => r[0] === x0)) rows.push([x0, b.ppa]);
    rows.sort((x, y) => x[0] - y[0]);
    const lab = x => kind === 'fwd' ? (x ? sg(x, 0) + ' %' : '0') : kind === 'alpha' || kind === 'hedge' ? x + ' %' : (x ? sg(x, 0) : '0');
    return rows.map(([x, v]) => [lab(x), x, v]);
  }
  const IFS = [
    ['fwd', T('Si les forwards Cal bougent', 'If the Cal forwards move'), T('variation des Cal du ténor', 'change of the tenor’s Cal')],
    ['capture', T('Si la capture s’écarte de la prévision', 'If the capture departs from the forecast'), T('capture du générateur, quantile', 'generator’s capture, quantile')],
    ['alpha', T('Si l’acheteur accepte plus ou moins de risque', 'If the buyer accepts more or less risk'), T('risque de perte accepté par l’acheteur', 'risk of loss the buyer accepts')],
    ['hedge', T('Si le ratio de couverture change', 'If the hedge ratio changes'), T('part de la production couverte sur les Cal', 'share of the output hedged on the Cal')],
    ['imb', T('Si le coût d’écarts change', 'If the imbalance cost changes'), T('coût d’écarts, €/MWh vs actuel', 'imbalance cost, €/MWh vs now')],
    ['go', T('Si la valeur des GO change', 'If the GO value changes'), T('valeur GO, €/MWh vs actuel', 'GO value, €/MWh vs now')],
  ];
  function relation(kind) {
    const s = series(kind, 'solar'), w = series(kind, 'wind');
    const lin = [s, w].every(r => linear(r.map(x => x[1]), r.map(x => x[2])));
    const sl = r => (r[r.length - 1][2] - r[0][2]) / (r[r.length - 1][1] - r[0][1]);
    if (kind === 'capture') { const up = s[4][2] - s[2][2], dn = s[2][2] - s[0][2];
      return T('Linéaire en capture ; fourchette ', 'Linear in capture; range ') + (Math.abs(up - dn) > 0.1 * Math.max(up, dn) ? T('asymétrique : P90 ', 'asymmetric: P90 ') + sg(up) + ', P10 ' + sg(-dn) + T(' (solaire)', ' (solar)') : T('symétrique', 'symmetric')); }
    if (kind === 'hedge') { const b = S.base; return T('Pas linéaire : le ratio actuel (', 'Not linear: the current ratio (') + b.solar.hedge + T(' % solaire, ', ' % solar, ') + b.wind.hedge + T(' % éolien) est celui qui donne le meilleur prix', ' % wind) is the one giving the best price'); }
    if (!lin) return kind === 'alpha' ? T('Pas linéaire : chaque point de risque en moins coûte de plus en plus', 'Not linear: each point of risk less costs more and more') : T('Pas linéaire', 'Not linear');
    if (kind === 'fwd') return T('Linéaire : ', 'Linear: ') + sg(sl(s)) + T(' €/MWh solaire et ', ' €/MWh solar and ') + sg(sl(w)) + T(' éolien par % de forward', ' wind per % of forward');
    return T('Linéaire, pente ', 'Linear, slope ') + sg(sl(s), 1).replace(/,0$|\.0$/, '');
  }
  function drawTable() {
    if (!baseOk() || !S.points) { set('ppr-tab', ''); set('ppr-tab-n', T('Sensibilités pas encore calculées pour ce jour.', 'Sensitivities not computed for this day yet.')); return; }
    const b = S.base, P = S.points, n = b.solar.years.length, y0 = b.solar.years[0].y;
    const pt = (kind, k) => P[kind] && P[kind][k] ? [P[kind][k].solar && P[kind][k].solar.ppa, P[kind][k].wind && P[kind][k].wind.ppa] : [null, null];
    const groups = [
      ['fwd', [['-20', T('Forward Cal −20 %', 'Cal forward −20 %')], ['-10', T('Forward Cal −10 %', 'Cal forward −10 %')], ['10', T('Forward Cal +10 %', 'Cal forward +10 %')], ['20', T('Forward Cal +20 %', 'Cal forward +20 %')]].map(([k, l]) => [l, pt('fwd', k)])],
      ['capture', [[T('Capture au P10 du générateur', 'Capture at the generator’s P10'), [S.capture.solar.p10, S.capture.wind.p10]], [T('Capture au P90 du générateur', 'Capture at the generator’s P90'), [S.capture.solar.p90, S.capture.wind.p90]]]],
      ['alpha', [[T('Risque accepté 10 % (actuel 25 %)', 'Risk accepted 10 % (now 25 %)'), pt('alpha', '10')], [T('Risque accepté 40 %', 'Risk accepted 40 %'), pt('alpha', '40')]]],
      ['hedge', [[T('Sans couverture (0 %)', 'No hedge (0 %)'), pt('hedge', '0')], [T('Couverture 100 %', 'Hedge 100 %'), pt('hedge', '100')]]],
      ['imb', [[T('Coût d’écarts +2 €/MWh', 'Imbalance cost +2 €/MWh'), pt('imb', '2')]]],
      ['go', [[T('GO +2 €/MWh', 'GO +2 €/MWh'), pt('go', '2')]]],
      ['tenor', [[T('Contrat 1 an (', '1-year contract (') + calLbl(y0) + ')', pt('tenor', String(y0))], [T('Contrat 5 ans (', '5-year contract (') + y0 + '–' + (y0 + 4) + ')', pt('tenor', String(y0 + 4))]]],
    ];
    const relT = kind => kind === 'tenor' ? T('Pas linéaire : suit la pente de la courbe', 'Not linear: follows the slope of the curve') : relation(kind);
    let body = '';
    groups.forEach(([kind, rows]) => rows.forEach(([l, v], i) => {
      body += '<tr><td style="text-align:left">' + l + '</td><td>' + nf(v[0]) + '</td><td>' + ch(v[0] - b.solar.ppa) + '</td><td>' + nf(v[1]) + '</td><td>' + ch(v[1] - b.wind.ppa) + '</td>' +
        (i === 0 ? '<td style="text-align:left;white-space:normal;min-width:160px" rowspan="' + rows.length + '">' + relT(kind) + '</td>' : '') + '</tr>';
    }));
    set('ppr-tab', '<thead><tr><th style="text-align:left">' + T('Si…', 'If…') + '</th><th>' + T('PPA solaire', 'Solar PPA') + '</th><th>' + T('Écart', 'Change') + '</th><th>' + T('PPA éolien', 'Wind PPA') + '</th><th>' + T('Écart', 'Change') +
      '</th><th style="text-align:left">' + T('Relation', 'Relation') + '</th></tr></thead><tbody>' +
      '<tr><td style="text-align:left"><b>' + T('Prix publié du ', 'Published price of ') + dm(S.day) + '</b></td><td><b>' + nf(b.solar.ppa) + '</b></td><td></td><td><b>' + nf(b.wind.ppa) + '</b></td><td></td><td style="text-align:left">' +
      T('Contrat ', '') + n + T(' ans', '-year contract') + ', ' + T('couverture ', 'hedge ') + b.solar.hedge + ' / ' + b.wind.hedge + ' %</td></tr>' + body + '</tbody>');
    set('ppr-tab-n', T('Source : PowerKlock, pricer PPA relancé avec un seul élément changé, données du ', 'Source: PowerKlock, PPA pricer run again with one input changed, data of ') + dm(S.day) + '. ' +
      T('Les chocs ne se cumulent pas : forward et capture ensemble ne s’additionnent pas exactement.', 'Shocks do not add up: forward and capture together do not sum exactly.'));
  }
  let ifDone = false;
  function drawIfs() {
    const box = document.getElementById('ppr-ifs'); if (!box) return;
    if (!baseOk() || !S.points) { box.innerHTML = ''; set('ppr-if-n', T('Sensibilités pas encore calculées pour ce jour.', 'Sensitivities not computed for this day yet.')); return; }
    if (!box.children.length) box.innerHTML = IFS.map(([k, title]) => '<div class="chart-container fuel-card" style="position:relative"><div class="fuel-card-head"><div><div class="table-title">' + title + '</div><div class="fuel-card-sub" id="ppr-if-' + k + '-sub"></div></div>' +
      '<span class="source-badge">PowerKlock</span></div><div style="position:relative;height:230px"><canvas id="ppr-if-' + k + '"></canvas></div></div>').join('');
    // one vertical scale for the six: the reader compares the slopes
    const all = []; IFS.forEach(([k]) => TECHS.filter(shown).forEach(t => series(k, t).forEach(r => { if (r[2] != null) all.push(r[2]); })));
    const lo = Math.floor(Math.min(...all) / 10) * 10, hi = Math.ceil(Math.max(...all) / 10) * 10;
    const small = window.innerWidth < 700;
    IFS.forEach(([k, , xTitle]) => {
      // the points of both technologies on one axis (their best hedge ratios differ: each is on its own x)
      const s = { solar: series(k, 'solar'), wind: series(k, 'wind') }, xs = [];
      TECHS.forEach(t => s[t].forEach(r => { if (!xs.some(q => q[1] === r[1])) xs.push(r); }));
      xs.sort((a, b) => a[1] - b[1]);
      const labels = xs.map(r => r[0]);
      const cur = t => k === 'capture' ? 50 : k === 'alpha' ? 25 : k === 'hedge' ? S.base[t].hedge : 0;
      const ds = [];
      TECHS.filter(shown).forEach(t => {
        const data = xs.map(([, x]) => { const r = s[t].find(q => q[1] === x); return r ? r[2] : null; });
        ds.push(_fuelLineDs(PL(t), data, COL[t], { borderWidth: 2, pointRadius: xs.map(([, x]) => x === cur(t) ? 5 : 2.5), pointBackgroundColor: COL[t], spanGaps: true }));
        ds.push(_fuelLineDs(T('Prix actuel', 'Current price') + (t === 'wind' ? ' ' + TN(t) : ''), labels.map(() => S.base[t].ppa), FWD, { borderWidth: 1, borderDash: [3, 3], pointRadius: 0 }));
      });
      _fuelChart('ppr-if-' + k, { type: 'line', data: { labels, datasets: ds }, options: _fuelOpts({
        plugins: { legend: { display: true, position: 'bottom', labels: { color: C_TX2, font: { size: 10 }, boxWidth: 10, padding: 10, filter: it => !/ (éolien|wind)$/.test(it.text) || /^PPA/.test(it.text) } } },
        scales: { x: Object.assign(_fuelXAxis(), { title: { display: true, text: xTitle, color: C_TX3, font: { size: 10 } }, ticks: { color: C_TX3, font: { size: small ? 9 : 10 }, maxRotation: 0, autoSkip: false,
          callback(v, i) { return small && labels.length > 7 && i % 2 ? '' : labels[i]; } } }), y: _fuelAxis(T('PPA, €/MWh', 'PPA, €/MWh'), { min: lo, max: hi }) } }) }, 'ppa-if-' + k);
      set('ppr-if-' + k + '-sub', esc(relation(k)));
    });
    set('ppr-if-n', T('Source : PowerKlock, pricer PPA relancé point par point sur les données du ', 'Source: PowerKlock, PPA pricer run again point by point on the data of ') + dm(S.day) +
      T('. Même échelle verticale partout ; pointillé : prix actuel.', '. Same vertical scale everywhere; dotted: current price.'));
    ifDone = true;
  }

  // ── the read at the top: three lines from the figures ──
  async function read() {
    const d1 = lastDay(), L = J.days[d1], B = { solar: window.PKPpaBridge ? await PKPpaBridge('solar', '30') : null, wind: window.PKPpaBridge ? await PKPpaBridge('wind', '30') : null };
    const Bb = s => '<b style="color:var(--text);font-weight:700">' + s + '</b>';
    const pc = t => nf(L[t].ppa / L[t].ref * 100, 0) + ' %';
    let h = TNc('solar') + ' ' + Bb(nf(L.solar.ppa) + ' €/MWh') + ' (' + pc('solar') + T(' du forward), ', ' of the forward), ') + TN('wind') + ' ' + Bb(nf(L.wind.ppa) + ' €/MWh') + ' (' + pc('wind') + ').';
    if (B.solar && B.wind) {
      const top = B.solar.parts.slice().sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]))[0];
      h += T(' Sur 30 jours : solaire ', ' Over 30 days: solar ') + Bb(sg(B.solar.p1 - B.solar.p0)) + T(', éolien ', ', wind ') + Bb(sg(B.wind.p1 - B.wind.p0)) +
        (top ? T(', d’abord par ', ', first through ') + (top[2] === 'res' ? T('le modèle (résidu)', 'the model (residual)') : /^Cal/.test(top[0]) ? T('le ', 'the ') + top[0].replace('Cal ', 'Cal 20') : top[0].toLowerCase()) : '') + '.';
    }
    const lines = [];
    if (baseOk()) {
      const b = S.base.solar, w = S.base.wind, big = b.years.slice().sort((x, y) => y.wt * y.fwd - x.wt * x.fwd)[0];
      const tn = S.points.tenor || {}, y0 = b.years[0].y, two = tn[String(y0 + 1)] && tn[String(y0 + 1)].solar;
      lines.push('<b>1 · ' + T('Ce qui pousse :', 'What pushes:') + '</b> ' + T('le ', 'the ') + 'Cal ' + big.y + ' (' + nf(big.fwd) + ' €/MWh) ' + T('pèse ', 'weighs ') + nf(big.wt * big.fwd / b.refW * 100, 0) +
        T(' % du forward pondéré', ' % of the weighted forward') + (two ? T(' ; la durée choisie compte : ', '; the length chosen matters: ') + nf(Math.abs(two.ppa - b.ppa)) + T(' €/MWh en solaire entre ', ' €/MWh for solar between ') + (b.years.length - 1) + T(' et ', ' and ') + b.years.length + T(' ans', ' years') : '') + '.');
      const can = x => x.years.reduce((a, y) => a + y.wt * y.fwd * (y.cap - y.prof), 0), prof = x => x.years.reduce((a, y) => a + y.wt * y.fwd * (y.prof - 1), 0);
      lines.push('<b>2 · ' + T('Ce qui coûte :', 'What costs:') + '</b> ' + T('la cannibalisation horaire retire ', 'hourly cannibalisation takes ') + nf(-can(b)) + T(' €/MWh au solaire (', ' €/MWh off solar (') + nf(-can(b) / b.refW * 100, 0) +
        T(' % du forward), le profil mensuel ', ' % of the forward), the monthly profile ') + nf(-prof(b)) + T(' ; en éolien le profil ', '; for wind the profile ') + (prof(w) >= 0 ? T('rapporte ', 'adds ') + sg(prof(w)) : T('coûte ', 'costs ') + nf(-prof(w))) +
        T(' et la cannibalisation ', ' and cannibalisation ') + nf(-can(w)) + '.');
      const q = S.capture.solar;
      if (q && q.p10 != null) lines.push('<b>3 · ' + T('Ce qui est incertain :', 'What is uncertain:') + '</b> ' + T('la capture prévue (fourchette P10–P90 du générateur ', 'the expected capture (the generator’s P10–P90 range ') + sg(q.p10 - b.ppa) + ' / ' + sg(q.p90 - b.ppa) +
        T(' €/MWh en solaire) ; GO et écarts passent tels quels dans le prix (1 €/MWh pour 1 €/MWh).', ' €/MWh for solar); GO and imbalance pass into the price as they are (1 €/MWh for 1 €/MWh).'));
    }
    set('ppr-read', '<div class="ho-analyst-banner" style="margin-top:0;margin-bottom:16px;padding:11px 14px;font-size:11.5px;border-radius:3px;color:#FBBF24;background:rgba(251,191,36,0.08);border-left:3px solid #FBBF24;line-height:1.6">' +
      '<span style="font-size:13px;margin-right:6px;vertical-align:-1px">◈</span>' + h + (lines.length ? '<span style="display:block;margin-top:6px;padding-top:6px;border-top:1px dashed rgba(251,191,36,0.22);font-style:italic;color:var(--text2)">' + lines.join('<br>') + '</span>' : '') + '</div>');
  }

  // ── methods (folded) ──
  function methods() {
    set('ppr-m-ref', fold(T(
      '<b>Référence.</b> Prix publié = générateur de scénarios (depuis le 31 oct. 2026) = Σ poids × Cal × capture du générateur − prime de risque − écarts + GO − marge (1 €/MWh). Pay-as-produced, production arrêtée strictement sous 0 €, Cal des trois prochaines années, couverture au ratio qui donne le meilleur prix. Le forward pondéré est Σ poids × Cal, les poids étant la part de production de chaque année. Jours recalculés (pointillés) : Cal du jour, modèle actuel. ' +
      '<b>Du forward au PPA.</b> Profil = valeur de la production aux forwards mensuels ÷ Cal, cannibalisation = capture ÷ profil, lus dans le générateur (data/history/ppa_forecast.json). ' +
      '<b>Correction du 5 déc. 2026.</b> Du 2 au 21 nov. le job datait sa ligne du jour où il tournait alors que le pricer lisait les Cal d’une séance antérieure (le 04/11 portait la cotation du 03/11) ; la date a été corrigée le 21 nov. (forwards_day). Les 12 lignes concernées ont été recalculées sur les Cal de leur propre séance avec le modèle actuel ; leurs anciennes valeurs restent dans le fichier (champ « fixed »), et un test vérifie que chaque ligne porte les forwards de sa date. ' +
      'Fichiers : data/history/ppa_benchmark.json (scripts/ppa_daily.py), data/history/ppa_sensitivity.json (scripts/ppa_daily.py --sens), forwards EEX (data/history/fr_market_calchain.json).',
      '<b>Benchmark.</b> Published price = scenario generator (since 31 Oct. 2026) = Σ weight × Cal × the generator’s capture − risk premium − imbalance + GO − margin (1 €/MWh). Pay-as-produced, output stopped strictly below 0 €, the next three Cal years, hedged at the ratio giving the best price. The weighted forward is Σ weight × Cal, the weights being each year’s share of output. Recomputed days (dashed): that day’s Cal, current model. ' +
      '<b>From forward to PPA.</b> Profile = value of the output at the monthly forwards ÷ Cal, cannibalisation = capture ÷ profile, read in the generator (data/history/ppa_forecast.json). ' +
      '<b>Correction of 5 Dec. 2026.</b> From 2 to 21 Nov. the job dated its record with the day it ran while the pricer read the Cal of an earlier session (4 Nov. carried the close of 3 Nov.); the date was fixed on 21 Nov. (forwards_day). The 12 records concerned were recomputed on the Cal of their own session with the current model; their former values stay in the file (field « fixed »), and a test checks that every record carries the forwards of its date. ' +
      'Files: data/history/ppa_benchmark.json (scripts/ppa_daily.py), data/history/ppa_sensitivity.json (scripts/ppa_daily.py --sens), EEX forwards (data/history/fr_market_calchain.json).')));
    set('ppr-m-bridge', fold(T(
      '<b>Calcul.</b> Le prix du premier jour est recalculé chaque jour par le job avec le modèle d’aujourd’hui et les Cal de sa séance. Sur un même modèle, chaque Cal compte pour poids × variation du Cal × capture de l’année ; la prime de risque est la réaction de la prime au nouveau niveau ; GO et écarts sont les variations entre les deux lignes publiées. Le <b>résidu</b> (gris) est l’écart entre le prix publié du premier jour et ce recalcul : mise à jour hebdomadaire de la capture prévue, changements de code, données relues. La somme retombe exactement sur le prix de fin. Une hausse en rouge, une baisse en vert. ' +
      '<b>Avant le 5 déc. 2026</b>, le pont écrivait le prix comme forward × R et mettait dans « Capture » tout ce qui n’était ni forward, ni GO, ni écarts (prime, mises à jour du modèle, pente de la courbe) ; les hausses y étaient en vert.',
      '<b>Calculation.</b> The first day’s price is recomputed every day by the job with today’s model and the Cal of its session. On one model, each Cal counts for weight × change of the Cal × that year’s capture; the risk premium is the premium’s response to the new level; GO and imbalance are the changes between the two published records. The <b>residual</b> (grey) is the gap between the first day’s published price and that recomputation: weekly update of the expected capture, code changes, data read again. The bars add up exactly to the end price. A rise in red, a fall in green. ' +
      '<b>Before 5 Dec. 2026</b> the bridge wrote the price as forward × R and put in « Capture » all that was neither forward, GO nor imbalance (premium, model updates, slope of the curve); its rises were green.')));
    set('ppr-m-dur', fold(T(
      '<b>Durée.</b> Départ janvier de l’année prochaine, fin un à cinq ans plus tard. Seuls les trois prochains Cal sont cotés (EEX) ; au-delà le pricer reprend le dernier Cal coté à plat et ajoute son risque de liquidité dans la prime ; la capture de ces années vient du générateur, comme les autres. Rien d’autre n’est extrapolé. Le prix baisse avec la durée quand la courbe descend (backwardation).',
      '<b>Length.</b> Start in January next year, end one to five years later. Only the next three Cal are quoted (EEX); beyond, the pricer carries the last quoted Cal flat and adds its liquidity risk to the premium; the capture of those years comes from the generator, like the others. Nothing else is extrapolated. The price falls with the length when the curve slopes down (backwardation).')));
    set('ppr-m-if', fold(T(
      '<b>Calcul.</b> Chaque point est un appel du pricer du site (PKPpa.compute, réglages par défaut) avec un seul élément changé, fait une fois par jour par le job (scripts/ppa_daily.py --sens) : environ 70 calculs de 2 à 4 secondes, trop lourds pour le navigateur. Capture : le prix avec la capture de chaque année du générateur à ses quantiles (P10 à P90 de ses scénarios météo, parc, nucléaire, export), le reste inchangé, comme la fourchette P10–P90 du prix. ' +
      '<b>Pourquoi linéaire ou non.</b> La valeur est Σ poids × Cal × capture : proportionnelle aux Cal et à la capture, et la prime suit le niveau de prix : droites. Risque accepté : le prix est un quantile de 10 000 scénarios, la queue s’étire : courbe. Couverture : le ratio par défaut est celui qui donne le meilleur prix, de part et d’autre le prix baisse. Écarts et GO : retranchés ou ajoutés tels quels. ' +
      '<b>Pas dans la méthode :</b> valeur de capacité, risque de contrepartie (désactivé par défaut), écart régional ou de nœud, indexation, coûts de raccordement.',
      '<b>Calculation.</b> Each point is a call of the site’s pricer (PKPpa.compute, default settings) with one input changed, made once a day by the job (scripts/ppa_daily.py --sens): about 70 runs of 2 to 4 seconds, too heavy for the browser. Capture: the price with each year’s generator capture at its quantiles (P10 to P90 of its weather, fleet, nuclear and export scenarios), the rest unchanged, as the price’s P10–P90 range. ' +
      '<b>Why linear or not.</b> The value is Σ weight × Cal × capture: proportional to the Cal and to the capture, and the premium follows the price level: straight lines. Risk accepted: the price is a quantile of 10,000 scenarios, the tail stretches: a curve. Hedge: the default ratio gives the best price, on either side the price falls. Imbalance and GO: taken off or added as they are. ' +
      '<b>Not in the method:</b> capacity value, counterparty risk (off by default), regional or nodal spread, indexation, connection costs.')));
  }

  // ── ④ the imbalance cost: national day-ahead forecast error settled at the imbalance price, per MWh produced ──
  let IMB = null;
  async function drawImb() {
    if (!IMB) IMB = await get('history/fr_imbalance_cost.json');
    const j = IMB; if (!j || !j.months) { set('ppr-k3', '<div class="fuel-note" style="grid-column:1/-1">' + T('Coût des écarts pas encore calculé.', 'Imbalance cost not computed yet.') + '</div>'); return; }
    // the forecast the pricer uses: the site's own where it erred less over 12 months (j.use), else the TSO's
    const own = k => !j.use || j.use[k] === 'ours';
    const val = (m, k) => { const c0 = j.months[m] && j.months[m][k], c = c0 && (own(k) && c0.ours || c0); return c && c.eurMWh != null ? c.eurMWh : null; };
    const ms = Object.keys(j.months).sort(), mk = k => ms.filter(m => val(m, k) != null);
    const MN = m => new Date(m + '-15T12:00:00Z').toLocaleDateString(EN ? 'en-GB' : 'fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const MS = m => new Date(m + '-15T12:00:00Z').toLocaleDateString(EN ? 'en-GB' : 'fr-FR', { month: 'short', timeZone: 'UTC' });
    const mean = a => { const v = a.filter(x => x != null); return v.length ? v.reduce((p, x) => p + x, 0) / v.length : null; };
    const k3 = [];
    TECHS.forEach(t => { const a = mk(t), l = a[a.length - 1], p = a[a.length - 2];
      k3.push(kpi(T('Écarts ' + TN(t), TNc(t) + ' imbalance') + ' · ' + (l ? MN(l) : ''), nf(val(l, t)), '€/MWh', p ? ch(val(l, t) - val(p, t), 2, ' €/MWh vs ' + MS(p)) : '',
        T('prévision ', 'forecast: ') + (own(t) ? T('PowerKlock', 'PowerKlock') : 'RTE') + (j.months[l][t].ours && own(t) ? T(' · erreur ', ' · error ') + nf(j.months[l][t].ours.errPct, 1) + ' %' : ''))); });
    TECHS.forEach(t => { const a = mk(t), y1 = a.slice(-12), y0 = a.slice(-24, -12), m1 = mean(y1.map(m => val(m, t))), m0 = y0.length >= 6 ? mean(y0.map(m => val(m, t))) : null;
      k3.push(kpi(TNc(t) + T(' · moyenne 12 mois', ' · 12-month average'), nf(m1), '€/MWh', m0 != null ? ch(m1 - m0, 2, T(' €/MWh vs 12 mois avant', ' €/MWh vs prior 12 months')) : '',
        T('le coût que le pricer retire du prix', 'the cost the pricer takes off the price'))); });
    set('ppr-k3', k3.join(''));
    const ks = ms.slice(-24);
    _fuelChart('ppr-c-imb', { type: 'line', data: { labels: ks.map(m => MS(m) + ' ' + m.slice(2, 4)), datasets: TECHS.filter(shown).map(t => _fuelLineDs(TNc(t), ks.map(m => val(m, t)), COL[t], { borderWidth: 2, pointRadius: 2 })) },
      options: _fuelOpts({ scales: { x: _fuelXAxis(), y: _fuelAxis('€/MWh', { beginAtZero: true }) } }) }, 'ppa-imbalance-cost');
    set('ppr-c-imb-sub', T('€ par MWh produit, ', '€ per MWh produced, ') + ks.length + T(' mois · dernier : ', ' months · latest: ') + MN(ks[ks.length - 1]));
    set('ppr-m-imb', fold(T(
      '<b>Calcul.</b> Coût = −Σ (production réalisée − prévision J-1) × (prix des écarts − prix spot) × 0,25 h, divisé par la production du mois : l’erreur de la prévision nationale de la veille, réglée au prix des écarts du quart d’heure (PRE+ pour un surplus, PRE− pour un déficit) plutôt qu’au day-ahead. Prévision : celle de PowerKlock quand elle s’est moins trompée que celle de RTE sur 12 mois, sinon celle de RTE ; c’est le coût que le pricer PPA retire du prix. Un parc réel fait mieux ou moins bien selon sa propre prévision. ' +
      '<b>Sources.</b> ENTSO-E Transparency (prévision J-1 éolien et solaire A69, prix des écarts A85), RTE éCO2mix (production réalisée), day-ahead ENTSO-E ; job scripts/fetch_fr_imbalance_cost.py, fichier data/history/fr_imbalance_cost.json.',
      '<b>Calculation.</b> Cost = −Σ (actual output − day-ahead forecast) × (imbalance price − spot price) × 0.25 h, divided by the month’s output: the error of the national forecast made the day before, settled at the quarter-hour’s imbalance price (PRE+ for a surplus, PRE− for a deficit) instead of the day-ahead. Forecast: PowerKlock’s where it erred less than the TSO’s over 12 months, else the TSO’s; it is the cost the PPA pricer takes off the price. A real park does better or worse with its own forecast. ' +
      '<b>Sources.</b> ENTSO-E Transparency (day-ahead wind and solar forecast A69, imbalance prices A85), RTE éCO2mix (actual output), ENTSO-E day-ahead; job scripts/fetch_fr_imbalance_cost.py, file data/history/fr_imbalance_cost.json.')));
  }

  // ── wiring ──
  function techCards() { pg.querySelectorAll('[data-tech]').forEach(c => { c.hidden = !shown(c.dataset.tech); }); }
  async function drawAll() {
    await load();
    if (!J || !J.days) { set('ppr-read', '<div class="fuel-note">' + T('Référence pas encore calculée.', 'Benchmark not computed yet.') + '</div>'); return; }
    techCards();
    try { drawRef(); } catch (e) { console.warn('[ppa-ref] reference', e); }
    try { await drawBridge(); } catch (e) { console.warn('[ppa-ref] bridge', e); }
    try { drawDur(); } catch (e) { console.warn('[ppa-ref] length', e); }
    try { drawTable(); } catch (e) { console.warn('[ppa-ref] table', e); }
    try { await drawImb(); } catch (e) { console.warn('[ppa-ref] imbalance', e); }
    const ifs = document.getElementById('ppr-s-if');
    if (ifs && !ifs.classList.contains('collapsed')) try { drawIfs(); } catch (e) { console.warn('[ppa-ref] if', e); }
    else ifDone = false;
  }
  methods();
  pg.querySelector('#ppr-tech').addEventListener('click', e => { const b = e.target.closest('.pk-gf-btn'); if (!b) return;
    pg.querySelectorAll('#ppr-tech .pk-gf-btn').forEach(x => x.classList.toggle('active', x === b)); st.tech = b.dataset.t; drawAll(); });
  pg.querySelector('#ppr-win').addEventListener('click', e => { const b = e.target.closest('.pk-gf-btn'); if (!b) return;
    pg.querySelectorAll('#ppr-win .pk-gf-btn').forEach(x => x.classList.toggle('active', x === b)); st.win = b.dataset.w; drawBridge(); });
  // the tabs lead to their section (opened if folded); the page stays one page
  pg.querySelector('#ppr-tabs').addEventListener('click', e => { const b = e.target.closest('.tab-btn'); if (!b) return;
    pg.querySelectorAll('#ppr-tabs .tab-btn').forEach(x => x.classList.toggle('active', x === b));
    const s = document.getElementById(b.dataset.go); if (!s) return;
    if (s.classList.contains('collapsed')) toggleStrongSection(s.id);
    const bar = pg.querySelector('.pr-tabs-sticky'), m = document.querySelector('main.main');
    // the page scrolls inside main.main on a computer, the window on a phone
    if (m && m.scrollHeight > m.clientHeight + 4) m.scrollTo({ top: Math.max(0, m.scrollTop + s.getBoundingClientRect().top - m.getBoundingClientRect().top - (bar ? bar.offsetHeight : 0) - 12), behavior: 'smooth' });
    else window.scrollTo({ top: Math.max(0, s.getBoundingClientRect().top + window.scrollY - (bar ? bar.offsetHeight : 0) - 70), behavior: 'smooth' }); });
  // the « What if » charts are drawn when their section is opened
  new MutationObserver(() => { const s = document.getElementById('ppr-s-if'); if (s && !s.classList.contains('collapsed') && !ifDone && J) setTimeout(() => { try { drawIfs(); } catch (e) { console.warn('[ppa-ref] if', e); } }, 60); })
    .observe(document.getElementById('ppr-s-if'), { attributes: true, attributeFilter: ['class'] });
  let done = false;
  const run = () => { if (done || !pg.classList.contains('active')) return; done = true; drawAll(); };
  new MutationObserver(run).observe(pg, { attributes: true, attributeFilter: ['class'] });
  window.addEventListener('load', () => setTimeout(run, 50));
  let rw = 0, w0 = window.innerWidth;
  window.addEventListener('resize', () => { clearTimeout(rw); rw = setTimeout(() => { if (done && (window.innerWidth < 700) !== (w0 < 700)) { w0 = window.innerWidth; drawAll(); } }, 250); });
})();

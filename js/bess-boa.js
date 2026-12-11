// ════════════════════════════════════════════════════════════════════
// BESS · BOA pricer. Floor + upside, tolling, partial tolling or merchant offtake of a battery: what the developer
// is paid each year, the debt service cover (DSCR) and what is left to the offtaker. k€ per MW per year.
//   · Debt service is a proper annuity: DS = Debt × r(1+r)^n / ((1+r)^n − 1), Debt = CAPEX × LTV.
//   · DSCR = (developer payment − OPEX) / DS, tested year by year (1.20× needed every year).
//   · Floor adjusted = floor at COD × (1 − step-down)^year × (1 − degradation)^year.
// The revenue scenarios (aFRR, day-ahead + intraday, capacity mechanism) are assumptions the user sets; the check
// beside them is what the day-ahead market alone really paid over the last 12 months (data/history/bess_da.json).
// Layout: formulas, the verdict box, three tinted scenario cards, then settings on the left and the DSCR, five
// status tiles and the revenue chart on the right; the P&L, stack and comparison in tabs below, then a short guide.
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const BOA_START = 2028, BASE = 10;
  // own: the floor or toll the reader moved by hand; otherwise both follow the day's bankable break-even (owner, 11 Dec. 2026)
  const S = { struct: 'floor', scen: 'mid', tab: 'pnl', dur: '2h', own: {} };
  // indicative CAPEX by duration (k€ per MW of power): the 2 h value is the reference (Capstone DC, Nov. 2025); 1 h and 4 h
  // follow the usual split between power (~270 k€/MW) and energy (~240 k€/MWh) — replace them with real quotes
  const CAPEX = { '1h': 510, '2h': 750, '4h': 1230 };
  // scenarios: red (low), blue (mid), amber (high); green only means "bankable"
  const COL = { low: '#ED6965', mid: '#7FC8F8', high: '#FBBF24' };
  const OK = '#4ADE80', WARN = '#FBBF24', BAD = '#ED6965';
  const TINT = { ok: 'rgba(74,222,128,.10)', warn: 'rgba(251,191,36,.12)', bad: 'rgba(237,105,101,.12)', info: 'rgba(127,200,248,.12)' };
  const SKEYS = ['afrr', 'fcr', 'mfrr', 'da', 'id', 'cap', 'turpe'];
  const SLABELS = ['aFRR', 'FCR', 'mFRR', 'DA arb.', 'Intraday', 'Cap. mech.', 'TURPE 7'];
  const SCOLORS = ['#7FC8F8', '#8D99AE', '#ED6965', '#FBBF24', '#F2A65A', '#D6C4A8', '#C4A57B'];
  const fr = () => { try { return localStorage.getItem('pk-lang') !== 'en'; } catch (_) { return true; } };
  const T = (en, frs) => fr() ? frs : en;
  const SCEN = {
    low: { name: () => T('Low · bear', 'Bas · bear'), src: () => T('aFRR falls as fast as in Belgium', 'aFRR qui chute à la vitesse belge'), note: () => T('Batteries compress day-ahead spreads sooner.', 'Les batteries compriment plus tôt les spreads day-ahead.'), v: [50, 6, 56, 62, 10] },
    mid: { name: () => T('Mid · base', 'Central · base'), src: () => 'Clean Horizon S2 2025', note: () => T('Central case: aFRR falls to 10 k€ by 2037.', 'Cas central : l’aFRR descend à 10 k€ en 2037.'), v: [65, 10, 66, 74, 19] },
    high: { name: () => T('High · bull', 'Haut · bull'), src: () => T('slower battery build-out', 'déploiement des batteries plus lent'), note: () => T('Slower battery build-out and faster solar widen day-ahead spreads.', 'Moins de batteries et plus de solaire élargissent les spreads day-ahead.'), v: [80, 18, 74, 88, 24] },
  };
  const FIELDS = [['afrr-cod', () => T('aFRR at COD (2028)', 'aFRR au COD (2028)'), 20, 120, 1], ['afrr-end', () => T('aFRR in 2037', 'aFRR en 2037'), 3, 40, 1],
    ['da-cod', () => T('DA + intraday at COD', 'DA + intraday au COD'), 30, 90, 1], ['da-end', () => T('DA + intraday in 2037', 'DA + intraday en 2037'), 40, 110, 1], ['cap-end', () => T('Capacity mechanism 2037', 'Mécanisme de capacité 2037'), 0, 30, 0.1]];
  const PFX = { low: 'l', mid: 'm', high: 'h' };
  // capacity mechanism, new rules (from the 2026-2027 period): certified share of a battery = 0.55 × Kj (RTE parameter
  // report 2026/2027, table 6; same values as js/beta-bess-stack.js KJKH), paid the auction's clearing price per
  // certified MW. The 2037 assumption = that share × a clearing-price path in k€ per certified MW: mid 30 (about today's
  // 28.2 of the 2026-2027 auction), low 20 (more flexibility certified: the flexibility clearing price of 2026-2027 was
  // 15.0; the old mechanism's guarantees fell from 40.1 for 2024 to 14.3 for 2025 and 3.4 for 2026, RTE registry on
  // ODRÉ), high 45 (a tighter margin, above the 2024 guarantees). Year 1 starts at today's clearing price × the share.
  const kc = { '1h': 0.18, '2h': 0.32, '4h': 0.47 };
  const CAP_PRICE = { low: 20, mid: 30, high: 45 }, CAP_NOW_FALLBACK = 28.18;
  const capEnd = k => Math.round(kc[S.dur] * CAP_PRICE[k] * 10) / 10;
  // what the market says today, read in live(): FCR price for 1 MW all year (k€/MW/yr), euro 10-year rate (%),
  // day-ahead value of a 2 h battery at COD scaled by the forward curve (k€/MW/yr). null = no data, the fallbacks apply.
  const LIVE = { fcr: null, fcrN: 0, need: null, r10: null, r10d: '', daCod: null, daSrc: '', capNow: null };
  const FCR_FALLBACK = 180, R10_FALLBACK = 3.25;

  const ss = t => t * t * (3 - 2 * t), lerp = (a, b, t) => a + (b - a) * t;
  const g = id => +$(id).value;
  const f1 = v => { const s = (+v).toFixed(1); return fr() ? s.replace('.', ',') : s; };
  const f2 = v => { const s = (+v).toFixed(2); return fr() ? s.replace('.', ',') : s; };
  const band = d => d >= 1.2 ? 'ok' : d >= 1.1 ? 'warn' : 'bad';
  const bandCol = d => ({ ok: OK, warn: WARN, bad: BAD })[band(d)];

  function row(id, label, min, max, step, val, unit, dec) {
    return '<div class="bess-row"><label for="' + id + '">' + label + '</label><input type="range" id="' + id + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '"><span class="bess-val" id="' + id + '-d" data-u="' + unit + '" data-dec="' + (dec || 0) + '"></span></div>';
  }
  const pill = (attr, v, label, on, cls) => '<button type="button" class="boa-pill' + (cls ? ' ' + cls : '') + (on ? ' active' : '') + '" data-' + attr + '="' + v + '">' + label + '</button>';
  const tile = (id, label, sub) => '<div class="boa-tile" id="' + id + '"><div class="boa-tile-l">' + label + '</div><div class="boa-tile-v" id="' + id + '-v">–</div><div class="boa-tile-s">' + sub + '</div></div>';

  function html() {
    const formulas = '<details class="boa-formulas"><summary>' + T('Formulas and method', 'Formules et méthode') + '</summary><div class="boa-f3">' +
      '<div><b>' + T('Debt service, a proper annuity', 'Service de la dette, une vraie annuité') + '</b><code>DS = Debt × r(1+r)ⁿ ÷ [(1+r)ⁿ − 1]</code>' + T('Debt = CAPEX × LTV, r = rate, n = tenor. Not the shortcut (rate + 1/n), which overstates it by about 15%.', 'Dette = CAPEX × LTV, r = taux, n = maturité. Pas le raccourci (taux + 1/n), qui le surestime d’environ 15 %.') + '</div>' +
      '<div><b>' + T('DSCR, year by year', 'DSCR, année par année') + '</b><code>DSCR = (' + T('Dev. payment', 'Paiement dév.') + ' − OPEX) ÷ DS</code>' + T('≥ 1.20× every year, not on average. 1.10 to 1.20×: cash sweep. Under 1.0×: event of default.', '≥ 1,20× chaque année, pas en moyenne. 1,10 à 1,20× : cash sweep. Sous 1,0× : défaut.') + '</div>' +
      '<div><b>' + T('Live inputs', 'Données réelles') + '</b><code>' + T('rate = 10-yr € (ECB) + margin', 'taux = 10 ans € (BCE) + marge') + '</code>' + T('FCR = French FCR price over the last 12 months × share of the power sold in FCR. Day-ahead at COD = what a 2 h battery earned over 12 months × Cal COD ÷ average day-ahead price of those 12 months.', 'FCR = prix FCR français des 12 derniers mois × part de la puissance vendue en FCR. Day-ahead au COD = gain d’une batterie 2 h sur 12 mois × Cal du COD ÷ prix day-ahead moyen de ces 12 mois.') + '</div>' +
      '<div><b>' + T('Floor adjusted and payment', 'Floor ajusté et paiement') + '</b><code>Fl = floor<sub>COD</sub> × (1−step)<sup>yr</sup> × (1−deg)<sup>yr</sup></code>' + T('Dev. payment = max(Fl, Fl + share × max(market × capacity − Fl, 0)). Offtaker = (1 − share) × the same upside.', 'Paiement dév. = max(Fl, Fl + part × max(marché × capacité − Fl, 0)). Acheteur = (1 − part) × le même upside.') + '</div>' +
      '</div></details>';
    const scen = ['low', 'mid', 'high'].map(k => '<div class="boa-scen boa-scen-' + k + '"><div class="boa-sec">' + SCEN[k].name() + ' <span class="boa-src">(' + SCEN[k].src() + ')</span></div>' +
      FIELDS.map(([f, l, mn, mx, st], i) => row('boa-' + PFX[k] + '-' + f, l(), mn, mx, st, f === 'cap-end' ? capEnd(k) : SCEN[k].v[i], 'k', st < 1 ? 1 : 0)).join('') + '<p class="boa-note">' + SCEN[k].note() + '</p>' + (k === 'mid' ? '<p class="boa-note boa-live" id="boa-live"></p>' : '') + '</div>').join('');
    const left = '<div class="boa-card">' +
      '<div class="boa-sec">' + T('Battery', 'Batterie') + '</div>' +
      '<div class="boa-pills" id="boa-dur">' + pill('d', '1h', T('1 h of storage', '1 h de stockage')) + pill('d', '2h', T('2 h of storage', '2 h de stockage'), 1) + pill('d', '4h', T('4 h of storage', '4 h de stockage')) + '</div>' +
      '<label class="boa-chk"><input type="checkbox" id="boa-real"> <span>' + T('Day-ahead without foresight', 'Day-ahead sans anticipation') + ' <span class="boa-note" id="boa-real-n"></span></span></label>' +
      '<div class="boa-div"></div><div class="boa-sec">' + T('Contract structure', 'Structure du contrat') + '</div>' +
      '<div class="boa-pills" id="boa-struct">' + pill('s', 'floor', 'Floor + upside ★', 1) + pill('s', 'toll', T('Full tolling', 'Tolling complet')) + pill('s', 'partial', T('Partial tolling', 'Tolling partiel')) + pill('s', 'merchant', 'Merchant') + '</div>' +
      '<div id="boa-sp">' +
      '<div id="r-floor">' + row('boa-floor', T('Floor at COD (k€/MW/yr)', 'Floor au COD (k€/MW/an)'), 30, 250, 1, 70, 'k') + '</div>' +
      '<div id="r-step">' + row('boa-step', T('Floor step-down (%/yr)', 'Baisse annuelle du floor (%/an)'), 0, 5, 0.5, 0, '%', 1) + '</div>' +
      '<div id="r-share">' + row('boa-share', T('Developer share of the upside (%)', 'Part de l’upside pour le développeur (%)'), 50, 95, 5, 70, '%') + '</div>' +
      '<div id="r-toll" hidden>' + row('boa-toll', T('Toll price (k€/MW/yr)', 'Prix du toll (k€/MW/an)'), 40, 250, 1, 87, 'k') + '</div>' +
      '<div id="r-pfrac" hidden>' + row('boa-pfrac', T('Tolled fraction (%)', 'Part sous toll (%)'), 20, 80, 5, 60, '%') + '</div><p class="boa-note" id="boa-be-note"></p></div>' +
      '<div class="boa-div"></div><div class="boa-sec">' + T('Financing · optimistic defaults', 'Financement · valeurs par défaut optimistes') + '</div>' +
      row('boa-capex', 'CAPEX (k€/MW)', 400, 1600, 10, 750, 'k') + row('boa-opex', T('OPEX (k€/MW/yr)', 'OPEX (k€/MW/an)'), 8, 25, 1, 12, 'k') + row('boa-ltv', T('Gearing, LTV (%)', 'Gearing, LTV (%)'), 40, 85, 5, 70, '%') +
      row('boa-marg', T('Bank margin over the 10-year rate (%)', 'Marge bancaire sur le taux 10 ans (%)'), 0.5, 4, 0.05, 1.75, '%', 2) + '<p class="boa-note" id="boa-rate-note"></p>' + row('boa-tenor', T('Debt tenor (years)', 'Maturité de la dette (années)'), 5, 15, 1, 10, 'yrs') + row('boa-deg', T('Degradation (%/yr)', 'Dégradation (%/an)'), 1, 4, 0.5, 2, '%', 1) +
      '<div class="boa-div"></div><div class="boa-sec">' + T('Reserves', 'Réserves') + '</div>' +
      row('boa-fcrsh', T('Share of the power sold in FCR (%)', 'Part de la puissance vendue en FCR (%)'), 0, 20, 1, 5, '%') + '<p class="boa-note" id="boa-fcr-note"></p>' +
      '<div class="boa-div"></div><div class="boa-sec">' + T('Scenario shown', 'Scénario affiché') + '</div>' +
      '<div class="boa-pills" id="boa-scen">' + pill('c', 'mid', T('Mid (base)', 'Central (base)'), 1, 'is-mid') + pill('c', 'low', T('Low (bear)', 'Bas (bear)'), 0, 'is-low') + pill('c', 'high', T('High (bull)', 'Haut (bull)'), 0, 'is-high') + pill('c', 'all', T('All three', 'Les trois')) + '</div>' +
      '<p class="boa-note">' + T('Charts and tables follow the scenario shown. CAPEX: lower bound of an HTB2 French project (Capstone DC, November 2025); check it against current quotes.', 'Graphiques et tableaux suivent le scénario affiché. CAPEX : borne basse d’un projet HTB2 en France (Capstone DC, novembre 2025) ; à comparer aux devis actuels.') + '</p></div>';
    const right = '<div class="boa-card">' +
      '<div class="boa-sec">' + T('DSCR year by year over the contract', 'DSCR année par année sur la durée du contrat') + '</div>' +
      '<div class="boa-legend"><span><i style="background:' + OK + '"></i>' + T('≥ 1.20× bankable', '≥ 1,20× finançable') + '</span><span><i style="background:' + WARN + '"></i>' + T('1.10–1.20× cash sweep', '1,10–1,20× cash sweep') + '</span><span><i style="background:' + BAD + '"></i>' + T('< 1.10× restricted or default', '< 1,10× bloqué ou défaut') + '</span></div>' +
      '<div style="position:relative;height:220px"><canvas id="boa-dscr" style="width:100%;height:220px"></canvas></div>' +
      '<p class="boa-note boa-src">' + T('Source: PowerKlock calculation from your inputs and the scenario shown', 'Source : calcul PowerKlock à partir de vos hypothèses et du scénario affiché') + '</p>' +
      '<div class="boa-tiles">' + tile('boa-t-ds', T('Debt service', 'Service de la dette'), T('k€/MW/yr · annuity', 'k€/MW/an · annuité')) + tile('boa-t-min', T('Minimum DSCR', 'DSCR minimum'), T('worst year · binding', 'pire année · contraignante')) +
      tile('boa-t-avg', T('Average DSCR', 'DSCR moyen'), T('for reference', 'pour mémoire')) + tile('boa-t-br', T('First year < 1.20×', 'Première année < 1,20×'), T('low scenario', 'scénario bas')) + tile('boa-t-m', T('Offtaker margin', 'Marge de l’acheteur'), T('average k€/MW/yr', 'moyenne k€/MW/an')) + '</div>' +
      '<div class="boa-sec" style="margin-top:12px">' + T('What the market allows · mid scenario, this financing', 'Ce que le marché permet · scénario central, ce financement') + '</div>' +
      '<div class="boa-tiles boa-tiles3">' + tile('boa-t-fmin', T('Lowest bankable floor', 'Floor minimum finançable'), T('k€/MW/yr · DSCR ≥ 1.20× every year', 'k€/MW/an · DSCR ≥ 1,20× chaque année')) +
      tile('boa-t-tmin', T('Lowest toll for the bank', 'Toll minimum pour la banque'), T('k€/MW/yr · DSCR ≥ 1.20×', 'k€/MW/an · DSCR ≥ 1,20×')) + tile('boa-t-tmax', T('Highest toll for the offtaker', 'Toll maximum pour l’acheteur'), T('k€/MW/yr · margin ≥ 0 on average', 'k€/MW/an · marge ≥ 0 en moyenne')) + '</div>' +
      '<div style="position:relative;height:170px"><canvas id="boa-rev" style="width:100%;height:170px"></canvas></div>' +
      '<p class="boa-note boa-src">' + T('Source: PowerKlock calculation · market revenue from the scenarios (Clean Horizon aFRR trajectory, 2025)', 'Source : calcul PowerKlock · revenu de marché selon les scénarios (trajectoire aFRR Clean Horizon, 2025)') + '</p></div>';
    $('boa-in-root').innerHTML = '<div id="boa-best" class="boa-best"></div><div class="boa-grid2">' + left + right + '</div>' + formulas;
    // the battery and its market: live figures, the three scenarios, the revenue stack
    $('boa-batt-root').innerHTML = '<div class="kpi-strip fuel-kpis" id="boa-anchor"></div><div class="boa-scen-grid">' + scen + '</div>' +
      '<div class="boa-card"><div class="boa-sec">' + T('Revenue stack, scenario shown', 'Empilement des revenus, scénario affiché') + '</div><div style="position:relative;height:260px"><canvas id="boa-stack" style="width:100%;height:260px"></canvas></div><div class="boa-legend">' +
      SLABELS.map((l, i) => '<span><i class="sq" style="background:' + SCOLORS[i] + '"></i>' + l + '</span>').join('') + '</div></div>';
    const tabs = '<div class="boa-card"><div class="boa-tabs" id="boa-tabs">' + pill('t', 'pnl', T('P&L table', 'Tableau de P&L'), 1) + pill('t', 'compare', T('Structure comparison', 'Comparaison des structures')) + '</div>' +
      '<div id="boa-tab-pnl"><p class="boa-note">' + T('DSCR green ≥ 1.20, amber 1.10 to 1.20, red under 1.10.', 'DSCR vert ≥ 1,20, ambre 1,10 à 1,20, rouge sous 1,10.') + ' <button type="button" class="pk-btn-ghost" id="boa-csv">' + T('Download the P&L (CSV)', 'Télécharger le P&L (CSV)') + '</button></p><div class="table-wrap" style="overflow-x:auto"><table class="data-table boa-table" id="boa-pnl"></table></div></div>' +
      '<div id="boa-tab-compare" hidden><p class="boa-note">' + T('Each structure at the day’s bankable break-even (its default terms), mid scenario, current financing. Full tolling is tested on a 7-year debt. Bankable = minimum DSCR ≥ 1.20× every year in the mid scenario.', 'Chaque structure au seuil finançable du jour (ses paramètres par défaut), scénario central, financement actuel. Le tolling complet est testé sur une dette de 7 ans. Finançable = DSCR minimum ≥ 1,20× chaque année dans le scénario central.') + '</p><div class="table-wrap" style="overflow-x:auto"><table class="data-table boa-table" id="boa-cmp"></table></div></div></div>';
    const guide = '<div class="boa-guide"><b>' + T('How to use it', 'Comment s’en servir') + '</b><ol>' +
      '<li id="boa-g1"></li>' +
      '<li>' + T('Switch to the low scenario: the year the DSCR dips under 1.20× is where a reopener clause would bite.', 'Passer en scénario bas : l’année où le DSCR passe sous 1,20× est celle où une clause de révision jouerait.') + '</li>' +
      '<li id="boa-g3"></li>' +
      '<li>' + T('Raise CAPEX by 50 k or the bank margin by one point: debt service rises and the minimum DSCR falls; financing assumptions matter as much as the market.', 'Monter le CAPEX de 50 k ou la marge bancaire d’un point : le service de la dette monte et le DSCR minimum baisse ; les hypothèses de financement pèsent autant que le marché.') + '</li></ol></div>';
    $('boa-out-root').innerHTML = tabs + guide +
      '<div class="fuel-note">' + T('Measured and updated every day: day-ahead value (ENTSO-E prices, PowerKlock optimisation), Cal forward prices, FCR price (regelleistung.net), euro 10-year rate (ECB). Assumptions, not forecasts: aFRR, mFRR and capacity mechanism trajectories, the path to 2037, intraday (no open feed). Sources of those assumptions: Clean Horizon (aFRR trajectory, 2025), Capstone DC (CAPEX, November 2025), RTE (capacity: certified share 0.55 × Kj and the 2026-2027 clearing price, from which the 2037 price path starts).', 'Mesuré et mis à jour chaque jour : valeur day-ahead (prix ENTSO-E, optimisation PowerKlock), prix forward Cal, prix FCR (regelleistung.net), taux 10 ans zone euro (BCE). Hypothèses, pas des prévisions : trajectoires aFRR, mFRR et mécanisme de capacité, chemin jusqu’en 2037, intraday (pas de flux ouvert). Sources de ces hypothèses : Clean Horizon (trajectoire aFRR, 2025), Capstone DC (CAPEX, novembre 2025), RTE (capacité : part certifiée 0,55 × Kj et prix d’équilibre 2026-2027, point de départ du chemin de prix jusqu’en 2037).') + '</div>';
  }

  function buildStack(ac, ae, dc, de, ce, n) {
    return Array.from({ length: n }, (_, i) => {
      const ic = Math.min(i, BASE - 1), t = ic / (BASE - 1), ts = ss(t);
      const afrr = lerp(ac, ae, ts), daid = lerp(dc, de, Math.pow(t, 0.7));
      // FCR: today's French price × the share sold, then down to 4/9 of it by 2037 (more batteries for a fixed need)
      const f0 = (LIVE.fcr == null ? FCR_FALLBACK : LIVE.fcr) * g('boa-fcrsh') / 100;
      const da = daid * 0.6, id = daid * 0.4, fcr = lerp(f0, f0 * 4 / 9, t), mfrr = lerp(14, 13, t);
      // capacity: today's clearing price × the certified share in year 1, then to the 2037 assumption, flat after it
      const cap = lerp(kc[S.dur] * (LIVE.capNow == null ? CAP_NOW_FALLBACK : LIVE.capNow), ce, ts);
      const turpe = ic < 1 ? 0 : 4;
      // years 11 to 15: straight line from the slope of the last modelled years
      const ex = Math.max(i - 9, 0), t8 = ss(7 / (BASE - 1));
      const sa = ((lerp(ac, ae, 1) - lerp(ac, ae, t8)) / 2) * 0.7, sd = ((lerp(dc, de, 1) - lerp(dc, de, t8)) / 2) * 0.4;
      const Af = ex ? Math.max(afrr + ex * sa, 1) : afrr, Fc = ex ? Math.max(fcr - ex * 0.25 * f0 / 9, 0) : fcr, Mf = ex ? Math.max(mfrr - ex * 0.2, 8) : mfrr;
      const Da = ex ? Math.max(da + ex * sd * 0.6, 18) : da, Id = ex ? Math.max(id + ex * sd * 0.4, 12) : id, Ca = cap;
      const o = { afrr: Af, fcr: Fc, mfrr: Mf, da: Da, id: Id, cap: Ca, turpe };
      o.total = Af + Fc + Mf + Da + Id + Ca + turpe;
      return o;
    });
  }
  const cfgOf = k => FIELDS.map(([f]) => g('boa-' + PFX[k] + '-' + f));
  function P() {
    return { floor: g('boa-floor'), step: g('boa-step') / 100, sh: g('boa-share') / 100, toll: g('boa-toll'), pf: g('boa-pfrac') / 100,
      capex: g('boa-capex'), opex: g('boa-opex'), ltv: g('boa-ltv') / 100, rate: ((LIVE.r10 == null ? R10_FALLBACK : LIVE.r10) + g('boa-marg')) / 100, tenor: g('boa-tenor'), deg: g('boa-deg') / 100 };
  }
  function annuity(p) {
    const d = p.capex * p.ltv, r = p.rate, n = p.tenor;
    return d * r * Math.pow(1 + r, n) / (Math.pow(1 + r, n) - 1);
  }
  const floorAdj = (p, i) => p.floor * Math.pow(1 - p.step, i) * Math.pow(1 - p.deg, i);
  function pay(mkt, i, p, s) {
    const cap = Math.pow(1 - p.deg, i);
    if (s === 'toll') return p.toll * cap;
    if (s === 'merchant') return mkt * cap;
    if (s === 'partial') return p.toll * p.pf * cap + mkt * (1 - p.pf) * cap;
    const fl = floorAdj(p, i);
    return Math.max(fl, fl + p.sh * Math.max(mkt * cap - fl, 0));
  }
  function margin(mkt, dev, i, p, s) {
    const cap = Math.pow(1 - p.deg, i);
    if (s === 'merchant') return 0;
    if (s === 'toll' || s === 'partial') return mkt * cap - dev;
    return Math.max(mkt * cap - floorAdj(p, i), 0) * (1 - p.sh);
  }
  function rows(stack, p, ds, s) {
    return stack.slice(0, p.tenor).map((r, i) => {
      const dev = pay(r.total, i, p, s), e = dev - p.opex;
      return { mkt: r.total, dev, stk: margin(r.total, dev, i, p, s), ebitda: e, dscr: e / ds, fl: s === 'floor' ? floorAdj(p, i) : null };
    });
  }
  const SC = k => T(k, { low: 'bas', mid: 'central', high: 'haut' }[k]);

  // the verdict box: tinted by the answer, the reason in one sentence
  function best(s, p, ds, mid) {
    const R = rows(mid, p, ds, s), minD = Math.min(...R.map(r => r.dscr)), avg = R.reduce((a, r) => a + r.stk, 0) / R.length, ok = minD >= 1.2;
    const m = '<b style="color:' + bandCol(minD) + '">' + f2(minD) + '×</b>', dsv = '<b>' + f1(ds) + ' k€</b>', mg = '<b style="color:' + (avg >= 0 ? OK : BAD) + '">' + f1(avg) + ' k€</b>';
    let tone = ok ? 'ok' : 'bad', head, msg;
    if (s === 'floor') {
      head = ok ? T('✓ Floor + upside is bankable', '✓ Floor + upside finançable') : T('✗ Floor + upside is not bankable (mid scenario)', '✗ Floor + upside non finançable (scénario central)');
      msg = T(`floor ${p.floor} k€/MW/yr, ${Math.round(p.sh * 100)}/${Math.round(100 - p.sh * 100)} split, ${Math.round(p.ltv * 100)}% gearing, ${f2(p.rate * 100)}% rate, ${p.tenor} years. Debt service ${dsv} · minimum DSCR ${m} · average offtaker margin ${mg}/MW/yr. `, `floor ${p.floor} k€/MW/an, partage ${Math.round(p.sh * 100)}/${Math.round(100 - p.sh * 100)}, gearing ${Math.round(p.ltv * 100)} %, taux ${f2(p.rate * 100)} %, ${p.tenor} ans. Service de la dette ${dsv} · DSCR minimum ${m} · marge moyenne de l’acheteur ${mg}/MW/an. `) +
        (ok ? T('With a flat floor the DSCR stays at 1.20× or more every year: degradation already lowers the obligation.', 'Avec un floor plat, le DSCR reste à 1,20× ou plus chaque année : la dégradation réduit déjà l’engagement.') : T('The DSCR falls under 1.20× in at least one year; a higher floor or a longer debt lifts it.', 'Le DSCR passe sous 1,20× au moins une année ; un floor plus haut ou une dette plus longue le relèvent.'));
    } else if (s === 'toll') {
      tone = ok && avg > 0 ? 'ok' : 'warn'; head = T('Full tolling', 'Tolling complet');
      msg = T(`toll ${p.toll} k€/MW/yr, ${p.tenor} years. Debt service ${dsv} · minimum DSCR ${m} · average offtaker margin ${mg}. `, `toll ${p.toll} k€/MW/an, ${p.tenor} ans. Service de la dette ${dsv} · DSCR minimum ${m} · marge moyenne de l’acheteur ${mg}. `) +
        (ok ? T('The developer is bankable. ', 'Le développeur est finançable. ') : T('Not bankable: the DSCR falls under 1.20× at this toll. ', 'Non finançable : le DSCR passe sous 1,20× à ce niveau de toll. ')) + (avg > 0 ? '' : T('The offtaker margin is negative: on average the toll paid exceeds what the market earns. ', 'La marge de l’acheteur est négative : en moyenne, le toll payé dépasse ce que rapporte le marché. ')) + T('With a debt of 7 years or less, the offtaker margin holds better in the late years.', 'Avec une dette de 7 ans ou moins, la marge de l’acheteur résiste mieux en fin de contrat.');
    } else if (s === 'partial') {
      tone = ok ? 'info' : 'bad'; head = T(`Partial tolling (${Math.round(p.pf * 100)}% tolled)`, `Tolling partiel (${Math.round(p.pf * 100)} % sous toll)`);
      msg = T(`toll ${p.toll} k€/MW/yr on the tolled share. Debt service ${dsv} · minimum DSCR ${m} · average offtaker margin ${mg}. `, `toll ${p.toll} k€/MW/an sur la part sous toll. Service de la dette ${dsv} · DSCR minimum ${m} · marge moyenne de l’acheteur ${mg}. `) +
        (ok ? T('Bankable: the lender counts the tolled share. ', 'Finançable : le prêteur retient la part sous toll. ') : T('Below 1.20×: a higher toll or tolled share lifts the DSCR. ', 'Sous 1,20× : un toll ou une part sous toll plus hauts relèvent le DSCR. ')) + T('The split needs two separate optimisation contracts.', 'Le partage demande deux contrats d’optimisation distincts.');
    } else {
      tone = 'bad'; head = T('✗ Merchant', '✗ Merchant');
      msg = T(`no guaranteed payment. Debt service ${dsv} · minimum DSCR ${m}. Lenders apply a 40 to 50% haircut to the revenues: not bankable at 1.20× with these terms. Lenders usually reach 1.20× only with gearing of 50 % or less, a 15-year tenor or a 6-month debt service reserve at COD.`, `aucun paiement garanti. Service de la dette ${dsv} · DSCR minimum ${m}. Les prêteurs appliquent une décote de 40 à 50 % sur les revenus : non finançable à 1,20× avec ces paramètres. Les prêteurs n’atteignent en général 1,20× qu’avec un gearing de 50 % ou moins, 15 ans de dette ou une réserve de 6 mois de service de la dette au COD.`);
    }
    const el = $('boa-best'); el.className = 'boa-best boa-' + tone; el.innerHTML = '<b class="boa-best-h">' + head + '</b>' + T(': ', ' : ') + msg;
  }

  // cmp: the comparison line (owner, decision D3, 10 Dec. 2026: every tool result compares), put before the tile's own note
  function setTile(id, value, tone, cmp) {
    const t = $(id), v = $(id + '-v'); if (!t || !v) return;
    v.textContent = value; t.className = 'boa-tile' + (tone ? ' boa-' + tone : '');
    const s = t.querySelector('.boa-tile-s'); if (!s) return;
    if (s.dataset.base == null) s.dataset.base = s.textContent;
    s.textContent = (cmp ? cmp + ' · ' : '') + s.dataset.base;
  }
  // a signed gap, written « +0,15× vs … » (the change first, as on every card)
  const gap = (a, b, d, u) => a == null || b == null || !isFinite(a) || !isFinite(b) ? '' : (a - b >= 0 ? '+' : '−') + (fr() ? Math.abs(a - b).toFixed(d).replace('.', ',') : Math.abs(a - b).toFixed(d)) + u;

  // the danger zone under 1.20×, painted behind the lines
  const zone = { id: 'boaZone', beforeDatasetsDraw(c) {
    const y = c.scales.y, a = c.chartArea; if (!y) return; const g2 = c.ctx, y12 = y.getPixelForValue(1.2), y11 = y.getPixelForValue(1.1);
    g2.save(); g2.fillStyle = 'rgba(237,105,101,.07)'; g2.fillRect(a.left, y11, a.right - a.left, a.bottom - y11);
    g2.fillStyle = 'rgba(251,191,36,.07)'; g2.fillRect(a.left, y12, a.right - a.left, y11 - y12); g2.restore(); } };

  function update() {
    if (!$('boa-in-root') || !$('boa-pnl')) return;
    rateNote();
    let p = P();
    const n = p.tenor, ds = annuity(p), s = S.struct;
    const stacks = {};
    ['low', 'mid', 'high'].forEach(k => { stacks[k] = buildStack(...cfgOf(k), n); });
    // break-evens on the mid scenario: the DSCR rises with the floor or the toll, so a bisection finds the threshold
    // (the debt service is recomputed for the terms tested, e.g. the 7-year debt of the comparison)
    const minDscr = (q, st) => Math.min(...rows(stacks.mid, q, annuity(q), st).map(r => r.dscr));
    const bisect = f => { let lo = 0, hi = 400; if (f(hi) < 1.2) return null; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (f(m) >= 1.2) hi = m; else lo = m; } return hi; };
    const beOf = (st, key, o) => bisect(v => minDscr(Object.assign({}, p, o || {}, { [key]: v }), st));
    const fMin = beOf('floor', 'floor'), tMin = beOf('toll', 'toll'), pMin = beOf('partial', 'toll');
    const capW = stacks.mid.slice(0, n).map((r, i) => Math.pow(1 - p.deg, i)), tMax = stacks.mid.slice(0, n).reduce((a, r, i) => a + r.total * capW[i], 0) / capW.reduce((a, b) => a + b, 0);
    S.be = { fMin, tMin, tMax, pMin };
    // the default floor and toll are the day's bankable break-even, rounded up to the slider's step, so the page opens
    // on a bankable deal; a value the reader set by hand wins
    const follow = (id, v) => { const el = $(id); if (!el || v == null) return; el.value = Math.min(+el.max, Math.max(+el.min, Math.ceil(v - 1e-9))); };
    if (!S.own.floor) follow('boa-floor', fMin);
    if (!S.own.toll) follow('boa-toll', s === 'partial' ? pMin : tMin);
    p = P();
    // what the default is, so a client does not read it as a spot price (owner, 11 Dec. 2026)
    const bn = $('boa-be-note'), bv = s === 'floor' ? fMin : s === 'toll' ? tMin : s === 'partial' ? pMin : null;
    // the lead stays in sight (js/ux-fixes.js folds the rest under « Méthode et sources »)
    const isF = s === 'floor';
    if (bn) bn.textContent = bv == null ? '' : T(`Bankable ${isF ? 'floor' : 'toll'} of the day: ${f1(bv)} k, not a spot price. `, `${isF ? 'Floor' : 'Toll'} finançable du jour : ${f1(bv)} k, pas un prix spot. `) +
      T(`The lowest ${isF ? 'floor' : 'toll'} that keeps the DSCR ≥ 1.20× every year over the whole debt tenor, on long-term assumptions (CAPEX, gearing, ECB 10-year rate + margin, revenue path to 2037); recomputed daily, mainly through the rate and the Cal forward.`,
        `Le ${isF ? 'floor' : 'toll'} le plus bas qui garde un DSCR ≥ 1,20× chaque année sur toute la durée de la dette, avec des hypothèses de long terme (CAPEX, gearing, taux BCE 10 ans + marge, revenus jusqu’en 2037) ; recalculé chaque jour, surtout via le taux et le forward Cal.`);
    document.querySelectorAll('#boa-in-root .bess-val, #boa-batt-root .bess-val').forEach(sp => {
      const v = g(sp.id.slice(0, -2)), d = +sp.dataset.dec; const u = sp.dataset.u;
      const n = fr() ? v.toFixed(d).replace('.', ',') : v.toFixed(d);
      sp.textContent = n + (u === '%' ? (fr() ? ' %' : '%') : u === 'k' ? ' k' : u === 'yrs' ? T(' yrs', ' ans') : ' ' + u);
    });
    const all = {}; ['low', 'mid', 'high'].forEach(k => { all[k] = rows(stacks[k], p, ds, s); });
    const act = S.scen === 'all' ? 'mid' : S.scen, R = all[act];
    const minD = Math.min(...R.map(r => r.dscr)), avgD = R.reduce((a, r) => a + r.dscr, 0) / n;
    const br = all.low.findIndex(r => r.dscr < 1.2), avgM = R.reduce((a, r) => a + r.stk, 0) / n;
    setTile('boa-t-ds', f1(ds) + ' k', null);
    setTile('boa-t-min', f2(minD) + '×', band(minD), gap(minD, 1.2, 2, '×') + T(' vs 1.20× bank minimum', ' vs minimum bancaire 1,20×'));
    setTile('boa-t-avg', f2(avgD) + '×', null, gap(avgD, 1.2, 2, '×') + T(' vs 1.20× bank minimum', ' vs minimum bancaire 1,20×'));
    setTile('boa-t-br', br >= 0 ? String(BOA_START + br) : T('None', 'Aucune'), br >= 0 ? 'warn' : 'ok');
    setTile('boa-t-m', f1(avgM) + ' k', avgM >= 0 ? 'ok' : 'bad');
    best(s, p, ds, stacks.mid);
    // the guide's two figures, from today's break-evens (mid scenario, this financing)
    const g1 = $('boa-g1'), g3 = $('boa-g3');
    if (g1) g1.textContent = fMin == null ? T('Floor + upside: no floor reaches a DSCR of 1.20× every year with this financing; lower the gearing or lengthen the debt.', 'Floor + upside : aucun floor n’atteint un DSCR de 1,20× chaque année avec ce financement ; baisser le gearing ou allonger la dette.')
      : T(`Floor + upside: the DSCR must stay ≥ 1.20× every year in the mid scenario. With today’s market data and this financing that takes a floor of ${f1(fMin)} k at COD (tile « Lowest bankable floor »: click it to apply).`, `Floor + upside : le DSCR doit rester ≥ 1,20× chaque année en scénario central. Avec les données de marché du jour et ce financement, il faut un floor de ${f1(fMin)} k au COD (tuile « Floor minimum finançable » : cliquer pour l’appliquer).`);
    if (g3) g3.textContent = tMin == null ? T('Full tolling: no toll reaches a DSCR of 1.20× with this financing.', 'Tolling complet : aucun toll n’atteint un DSCR de 1,20× avec ce financement.')
      : T(`Full tolling: the bank needs a toll of ${f1(tMin)} k or more, the offtaker keeps a margin below ${f1(tMax)} k. `, `Tolling complet : la banque demande un toll d’au moins ${f1(tMin)} k, l’acheteur garde une marge tant qu’il reste sous ${f1(tMax)} k. `) +
        (tMin <= tMax ? T('A deal exists between the two; the offtaker margin shrinks in the late years.', 'Un accord existe entre les deux ; la marge de l’acheteur fond en fin de contrat.') : T('No toll suits both with this financing.', 'Aucun toll ne convient aux deux avec ce financement.'));
    setTile('boa-t-fmin', fMin == null ? '–' : f1(fMin) + ' k', fMin == null ? 'bad' : s === 'floor' && p.floor >= fMin ? 'ok' : 'warn', fMin == null ? '' : gap(fMin, p.floor, 1, ' k') + T(` vs your floor (${f1(p.floor)} k)`, ` vs votre floor (${f1(p.floor)} k)`));
    setTile('boa-t-tmin', tMin == null ? '–' : f1(tMin) + ' k', tMin == null ? 'bad' : tMin <= tMax ? 'ok' : 'bad', tMin == null ? '' : gap(tMin, p.toll, 1, ' k') + T(` vs your toll (${f1(p.toll)} k)`, ` vs votre toll (${f1(p.toll)} k)`));
    setTile('boa-t-tmax', f1(tMax) + ' k', tMin != null && tMin <= tMax ? 'ok' : 'bad', gap(tMax, p.toll, 1, ' k') + T(` vs your toll (${f1(p.toll)} k)`, ` vs votre toll (${f1(p.toll)} k)`));

    const years = Array.from({ length: n }, (_, i) => String(BOA_START + i)), show = S.scen === 'all' ? ['low', 'mid', 'high'] : [S.scen];
    const dsd = show.map(k => ({ label: 'DSCR (' + SC(k) + ')', data: all[k].map(r => +r.dscr.toFixed(2)), borderColor: COL[k], backgroundColor: 'transparent', borderWidth: 2, pointRadius: 4.5,
      pointBackgroundColor: all[k].map(r => bandCol(r.dscr)), pointBorderColor: all[k].map(r => bandCol(r.dscr)), tension: 0 }));
    dsd.push({ label: T('1.20× minimum', '1,20× minimum'), data: Array(n).fill(1.2), borderColor: BAD, borderWidth: 1.3, borderDash: [5, 3], pointRadius: 0, fill: false });
    dsd.push({ label: T('1.10× cash sweep', '1,10× cash sweep'), data: Array(n).fill(1.1), borderColor: WARN, borderWidth: 1, borderDash: [3, 3], pointRadius: 0, fill: false });
    _fuelChart('boa-dscr', { type: 'line', data: { labels: years, datasets: dsd }, plugins: [zone], options: _fuelOpts({ scales: { x: _fuelXAxis(), y: _fuelAxis('DSCR', { min: 0.5, max: 3, ticks: { color: '#7A93AB', font: { size: 10 }, callback: v => f1(v) + '×' } }) } }) }, 'bess-boa-dscr');
    const rv = [];
    show.forEach(k => {
      rv.push({ label: T('Market revenue', 'Revenu de marché') + ' (' + SC(k) + ')', data: all[k].map(r => +r.mkt.toFixed(1)), borderColor: COL[k], borderWidth: 1.4, borderDash: [4, 3], pointRadius: 0, tension: 0, fill: false });
      rv.push({ label: T('Developer payment', 'Paiement au développeur') + ' (' + SC(k) + ')', data: all[k].map(r => +r.dev.toFixed(1)), borderColor: COL[k], borderWidth: 2.4, pointRadius: 0, tension: 0, fill: false });
    });
    if (s === 'floor') rv.push({ label: T('Floor adjusted', 'Floor ajusté'), data: Array.from({ length: n }, (_, i) => +floorAdj(p, i).toFixed(1)), borderColor: '#C4A57B', borderWidth: 2, borderDash: [6, 3], pointRadius: 0, tension: 0, fill: false });
    _fuelChart('boa-rev', { type: 'line', data: { labels: years, datasets: rv }, options: _fuelOpts({ scales: { x: _fuelXAxis(), y: _fuelAxis(T('k€/MW/yr', 'k€/MW/an'), { min: 30 }) } }) }, 'bess-boa-revenue');
    _fuelChart('boa-stack', { type: 'bar', data: { labels: years, datasets: SKEYS.map((k, i) => ({ label: SLABELS[i], data: stacks[act].slice(0, n).map(r => +r[k].toFixed(1)), backgroundColor: SCOLORS[i], borderWidth: 0, stack: 's' })) },
      options: _fuelOpts({ plugins: { legend: { display: false } }, scales: { x: Object.assign(_fuelXAxis(), { stacked: true }), y: _fuelAxis(SC(act) + ' · ' + T('k€/MW/yr', 'k€/MW/an'), { stacked: true }) } }) }, 'bess-boa-stack');

    const chip = d => '<span class="boa-chip boa-' + band(d) + '">' + f2(d) + '×</span>';
    S.csv = [[T('Year', 'Année'), T('Market revenue', 'Revenu de marché'), T('Capacity left %', 'Capacité restante %'), T('Floor adjusted', 'Floor ajusté'), T('Developer payment', 'Paiement au développeur'), 'OPEX', 'EBITDA', T('Debt service', 'Service de la dette'), 'DSCR', T('Offtaker margin', 'Marge de l’acheteur')]]
      .concat(R.map((r, i) => [BOA_START + i, r.mkt, Math.pow(1 - p.deg, i) * 100, r.fl, r.dev, p.opex, r.ebitda, ds, r.dscr, r.stk].map((v, k) => k === 0 ? v : v == null ? '' : (+v).toFixed(k === 8 ? 3 : 2))));
    S.csvName = `boa-${S.dur}-${S.struct}-${act}.csv`;
    $('boa-pnl').innerHTML = '<thead><tr><th>' + T('Year', 'Année') + '</th><th>' + T('Market revenue', 'Revenu de marché') + '</th><th>' + T('Capacity left', 'Capacité restante') + '</th><th>' + T('Floor adjusted', 'Floor ajusté') + '</th><th>' + T('Developer payment', 'Paiement au développeur') + '</th><th>OPEX</th><th>EBITDA</th><th>' + T('Debt service', 'Service de la dette') + '</th><th>DSCR</th><th>' + T('Offtaker margin', 'Marge de l’acheteur') + '</th></tr></thead><tbody>' +
      R.map((r, i) => '<tr><td>' + (BOA_START + i) + '</td><td class="c-mkt">' + f1(r.mkt) + '</td><td class="c-mut">' + f1(Math.pow(1 - p.deg, i) * 100) + ' %</td><td class="c-fl">' + (r.fl == null ? '–' : f1(r.fl)) + '</td><td><b>' + f1(r.dev) + '</b></td><td class="c-mut">' + p.opex + '</td><td>' + f1(r.ebitda) +
        '</td><td class="c-mut">' + f1(ds) + '</td><td>' + chip(r.dscr) + '</td><td style="font-weight:600;color:' + (r.stk >= 0 ? OK : BAD) + '">' + f1(r.stk) + '</td></tr>').join('') + '</tbody>';

    // each structure on the day's bankable break-even (the old fixed terms when none exists with this financing)
    const up = (v, d) => v == null ? d : Math.min(250, Math.ceil(v - 1e-9));
    const cF = up(fMin, 70), cT = up(beOf('toll', 'toll', { tenor: Math.min(n, 7) }), 87), cP = up(beOf('partial', 'toll', { pf: 0.6 }), 90);
    const defs = [['floor', 'Floor + upside ★', { floor: cF, step: 0, sh: 0.7 }, T(`Floor ${cF} k, no step-down, 70/30`, `Floor ${cF} k, sans baisse, 70/30`)], ['toll', T('Full tolling (7-year debt)', 'Tolling complet (dette de 7 ans)'), { toll: cT, tenor: Math.min(n, 7) }, `Toll ${cT} k`],
      ['partial', T('Partial tolling (60%)', 'Tolling partiel (60 %)'), { toll: cP, pf: 0.6 }, T(`Toll ${cP} k on 60%`, `Toll ${cP} k sur 60 %`)], ['merchant', 'Merchant', {}, T('No guarantee', 'Aucune garantie')]];
    $('boa-cmp').innerHTML = '<thead><tr><th>Structure</th><th>' + T('Terms', 'Paramètres') + '</th><th>' + T('Debt service', 'Service de la dette') + '</th><th>' + T('Minimum DSCR (mid)', 'DSCR minimum (central)') + '</th><th>' + T('Minimum DSCR (low)', 'DSCR minimum (bas)') + '</th><th>' + T('Offtaker margin (mid)', 'Marge de l’acheteur (central)') + '</th><th>' + T('Bankable', 'Finançable') + '</th></tr></thead><tbody>' +
      defs.map(([k, l, o, t]) => {
        const q = Object.assign({}, p, o), d2 = annuity(q), rm = rows(stacks.mid, q, d2, k), rl = rows(stacks.low, q, d2, k);
        const a = Math.min(...rm.map(r => r.dscr)), b = Math.min(...rl.map(r => r.dscr)), m = rm.reduce((x, r) => x + r.stk, 0) / rm.length;
        return '<tr><td><b>' + l + '</b></td><td class="c-mut">' + t + '</td><td>' + f1(d2) + '</td><td>' + chip(a) + '</td><td style="font-weight:600;color:' + bandCol(b) + '">' + f2(b) + '×</td><td style="font-weight:600;color:' + (m >= 0 ? OK : BAD) + '">' + f1(m) + ' k</td><td style="font-weight:600;color:' + (a >= 1.2 ? OK : BAD) + '">' + (a >= 1.2 ? T('Yes', 'Oui') : T('No', 'Non')) + '</td></tr>';
      }).join('') + '</tbody>';
    anchor();
  }

  function anchor() {
    PKBess.load().then(doc => {
      const el = $('boa-anchor'); if (!el || !doc) return;
      const L = doc.summary_ltm[S.dur] || doc.summary_ltm['2h'], daMid = g('boa-m-da-cod'), hh = S.dur.replace('h', ' h');
      // every card compares (owner, decision D3, 10 Dec. 2026), the change first so js/kpi-tone.js colours it: the last
      // 12 months against the 12 before (monthly file, days-weighted), the scenario and FCR against day-ahead, the debt against the ECB rate
      const sg = v => (Math.abs(v) < 0.05 ? '= 0' : (v > 0 ? '+' : '−') + Math.abs(v).toFixed(1));
      const vs = (v, u, en, frs) => v == null || !isFinite(v) ? '' : '<span>' + sg(v) + (u ? ' ' + u : '') + ' vs ' + T(en, frs) + ' · </span>';
      const M = doc.months || [], yr = (a, k) => { const d = a.reduce((s, m) => s + (m.days || 0), 0); return d && a.every(m => m[S.dur]) ? a.reduce((s, m) => s + m[S.dur][k] * m.days, 0) / d : null; };
      const ch = k => { const a = yr(M.slice(-12), k), b = yr(M.slice(-24, -12), k); return M.length >= 24 && a != null && b ? (a / b - 1) * 100 : null; };
      const r10 = LIVE.r10 == null ? R10_FALLBACK : LIVE.r10;
      el.innerHTML = _fuelKpi(T('Day-ahead alone, last 12 months', 'Day-ahead seul, 12 derniers mois'), f1(L.pw), T('k€/MW/yr', 'k€/MW/an'), vs(ch('pw'), '%', 'the 12 months before', 'les 12 mois d’avant') + T(hh + ' battery · perfect schedule · net of wear', 'batterie ' + hh + ' · programme parfait · net d’usure')) +
        _fuelKpi(T('Day-ahead alone, no foresight', 'Day-ahead seul, sans anticipation'), f1(L.nv), T('k€/MW/yr', 'k€/MW/an'), vs(ch('nv'), '%', 'the 12 months before', 'les 12 mois d’avant') + T(hh + ' battery · fixed schedule · before wear', 'batterie ' + hh + ' · programme fixe · avant usure')) +
        _fuelKpi(T('Mid scenario: DA + intraday at COD', 'Scénario central : DA + intraday au COD'), f1(daMid), T('k€/MW/yr', 'k€/MW/an'), vs(L.pw ? (daMid / L.pw - 1) * 100 : null, '%', 'day-ahead alone, 12 months', 'day-ahead seul, 12 mois') + (LIVE.daSrc || T('from the assumptions above', 'd’après les hypothèses ci-dessus'))) +
        _fuelKpi(T('FCR, 1 MW all year', 'FCR, 1 MW toute l’année'), LIVE.fcr == null ? '–' : f1(LIVE.fcr), T('k€/MW/yr', 'k€/MW/an'), vs(LIVE.fcr != null && L.pw ? (LIVE.fcr / L.pw - 1) * 100 : null, '%', 'day-ahead alone, 12 months', 'day-ahead seul, 12 mois') + T(`France · ${LIVE.fcrN} days`, `France · ${LIVE.fcrN} jours`)) +
        _fuelKpi(T('Debt rate', 'Taux de la dette'), f2(P().rate * 100), '%', vs(P().rate * 100 - r10, 'pts', `ECB 10-year rate (${f2(r10)} %)`, `taux BCE 10 ans (${f2(r10)} %)`) + T('10-year € + margin', '10 ans € + marge'));
    });
  }

  function setup() {
    const root = $('page-boa'); if (!root || root.dataset.boa) return; root.dataset.boa = '1';
    html();
    root.addEventListener('input', e => { if (e.target.id === 'boa-floor') S.own.floor = 1; if (e.target.id === 'boa-toll') S.own.toll = 1; }, true);
    root.addEventListener('input', e => { if (e.target.closest('#boa-in-root, #boa-batt-root')) update(); });
    const bind = (gid, attr, key) => $(gid).addEventListener('click', e => {
      const b = e.target.closest('button[data-' + attr + ']'); if (!b) return;
      $(gid).querySelectorAll('button').forEach(x => x.classList.toggle('active', x === b));
      S[key] = b.dataset[attr]; if (key === 'struct') defaults(); update();
    });
    bind('boa-struct', 's', 'struct'); bind('boa-scen', 'c', 'scen');
    $('boa-dur').addEventListener('click', e => {
      const b = e.target.closest('button[data-d]'); if (!b || b.dataset.d === S.dur) return;
      $('boa-dur').querySelectorAll('button').forEach(x => x.classList.toggle('active', x === b));
      S.dur = b.dataset.d; delete root.dataset.daTouched;
      if (!root.dataset.capexTouched) $('boa-capex').value = CAPEX[S.dur];
      live();
    });
    root.addEventListener('input', e => { if (e.target.id === 'boa-capex') root.dataset.capexTouched = '1'; }, true);
    $('boa-real').addEventListener('change', e => { S.real = e.target.checked; delete root.dataset.daTouched; live(); });
    root.addEventListener('input', e => { if (/^boa-[lmh]-da-cod$/.test(e.target.id)) root.dataset.daTouched = '1'; if (/^boa-[lmh]-cap-end$/.test(e.target.id)) root.dataset.capTouched = '1'; }, true);
    live();
    // a break-even tile applies its value: floor + upside with that floor, or full tolling at that toll
    const apply = (struct, id, v) => {
      if (v == null) return;
      const b = $('boa-struct').querySelector('[data-s="' + struct + '"]'); if (b && S.struct !== struct) b.click();
      const el = $(id); el.value = Math.min(+el.max, Math.max(+el.min, Math.ceil(v))); S.own[id === 'boa-floor' ? 'floor' : 'toll'] = 1; update();
    };
    [['boa-t-fmin', 'floor', 'boa-floor', 'fMin'], ['boa-t-tmin', 'toll', 'boa-toll', 'tMin'], ['boa-t-tmax', 'toll', 'boa-toll', 'tMax']].forEach(([tid, st, inp, k]) => {
      const t = $(tid); if (!t) return;
      t.style.cursor = 'pointer'; t.title = T('Click to use this value', 'Cliquer pour utiliser cette valeur');
      t.addEventListener('click', () => apply(st, inp, S.be && S.be[k]));
    });
    $('boa-csv').addEventListener('click', () => {
      if (!S.csv) return;
      const sep = fr() ? ';' : ',', txt = S.csv.map(r => r.map(v => fr() ? String(v).replace('.', ',') : v).join(sep)).join('\n');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + txt], { type: 'text/csv;charset=utf-8' })); a.download = S.csvName || 'boa.csv';
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
    });
    $('boa-tabs').addEventListener('click', e => {
      const b = e.target.closest('button[data-t]'); if (!b) return;
      $('boa-tabs').querySelectorAll('button').forEach(x => x.classList.toggle('active', x === b));
      ['pnl', 'compare'].forEach(t => { $('boa-tab-' + t).hidden = t !== b.dataset.t; });
    });
    update();
  }
  // Market inputs from the data, refreshed every day (nothing is set by hand):
  //  · day-ahead at COD: the 2 h battery, perfect schedule net of wear, last 12 months (data/history/bess_da.json),
  //    scaled to the COD year by the Cal forward over the average day-ahead price of those 12 months (da_path);
  //    the perfect-schedule day-ahead value stands for "DA + intraday": a real battery earns less than the perfect
  //    schedule on the day-ahead and makes some of it up on intraday, which has no open feed. Low and high keep their
  //    gap to the central case (0.85×, 1.12×) and every scenario keeps its 2037 / COD ratio.
  //  · FCR: French price of the last 12 months (data/history/reserves_fr.json) × the share sold (input).
  //  · debt rate: euro area 10-year AAA rate (ECB) + bank margin (input).
  // aFRR, mFRR, capacity mechanism and the path to 2037 stay assumptions.
  const END_RATIO = { m: 74 / 66, l: 62 / 56, h: 88 / 74 };
  function live() {
    const fd = d => d ? new Date(d + 'T12:00:00Z').toLocaleDateString(fr() ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';
    const eu = window.__pkBessEu || (window.__pkBessEu = fetch('data/history/bess_europe.json').then(r => r.ok ? r.json() : null).catch(() => null));
    Promise.all([PKBess.load(), PKBess.loadRes ? PKBess.loadRes() : null, eu]).then(([doc, R, E]) => {
      const fz = E && E.zones && E.zones.FR, ratio = fz && fz.rl_da365 && fz.da365 ? fz.rl_da365 / fz.da365 : null;
      const rn = $('boa-real-n'); if (rn) rn.textContent = ratio ? T(`(${Math.round(ratio * 100)}% of the perfect schedule, France 2 h, 12 months)`, `(${Math.round(ratio * 100)} % du programme parfait, France 2 h, 12 mois)`) : T('(not computed yet)', '(pas encore calculé)');
      const root = $('page-boa'); if (!root) return;
      if (R) {
        const L = PKBess.fcrLtm(R), rt = PKBess.lastRate(R);
        if (L) { LIVE.fcr = PKBess.ann(L.avg); LIVE.fcrN = L.n; LIVE.need = R.fcr_mw && R.fcr_mw[L.to]; }
        if (rt) { LIVE.r10 = rt.v; LIVE.r10d = rt.d; }
      }
      const L2 = doc && doc.summary_ltm && doc.summary_ltm[S.dur], path = doc && doc.da_path && doc.da_path[String(BOA_START)];
      let mid = null, msg = '';
      if (path && path[S.dur] != null) {
        mid = Math.round(path[S.dur]);
        LIVE.daSrc = T(`12 months × Cal ${BOA_START} ÷ day-ahead average`, `12 mois × Cal ${BOA_START} ÷ moyenne day-ahead`);
        msg = T(`day-ahead of a ${S.dur.replace('h', ' h')} battery over 12 months, ${Math.round(L2.pw)} k€/MW/yr (to ${fd(doc.last)}), × Cal ${BOA_START} ${f1(path.cal)} €/MWh ÷ ${f1(doc.base_ltm)} €/MWh average = <b>${mid} k€/MW/yr at COD</b>`,
          `day-ahead d’une batterie ${S.dur.replace('h', ' h')} sur 12 mois, ${Math.round(L2.pw)} k€/MW/an (au ${fd(doc.last)}), × Cal ${BOA_START} ${f1(path.cal)} €/MWh ÷ ${f1(doc.base_ltm)} €/MWh de moyenne = <b>${mid} k€/MW/an au COD</b>`);
      } else if (L2 && L2.pw != null) {
        mid = Math.round(L2.pw);
        LIVE.daSrc = T('last 12 months, no forward', '12 derniers mois, sans forward');
        msg = T(`day-ahead of a ${S.dur.replace('h', ' h')} battery over 12 months, <b>${mid} k€/MW/yr</b> (to ${fd(doc.last)})`, `day-ahead d’une batterie ${S.dur.replace('h', ' h')} sur 12 mois, <b>${mid} k€/MW/an</b> (au ${fd(doc.last)})`);
      }
      if (mid != null && S.real && ratio) mid = Math.round(mid * ratio);
      if (mid != null && !root.dataset.daTouched) {
        [['m', mid], ['l', Math.round(mid * 0.85)], ['h', Math.round(mid * 1.12)]].forEach(([k, v]) => {
          const set = (f, x) => { const el = $('boa-' + k + '-' + f); if (el) el.value = Math.max(+el.min, Math.min(+el.max, x)); };
          set('da-cod', v); set('da-end', Math.round(v * END_RATIO[k]));
        });
      }
      if (msg) $('boa-live').innerHTML = T('<b>From the data:</b> ', '<b>D’après les données :</b> ') + msg + T('; low and high keep their gap. aFRR, mFRR, capacity and the 2037 values remain assumptions.', ' ; bas et haut gardent leur écart. aFRR, mFRR, capacité et valeurs 2037 restent des hypothèses.');
      const de = E && E.zones && E.zones.DE_LU && E.zones.DE_LU.co_afrr30, lv = $('boa-live');
      if (de != null && lv) lv.innerHTML += T(` <br><b>aFRR, German benchmark:</b> a 2 h battery in Germany earned <b>${Math.round(de)} k€/MW/yr</b> from aFRR capacity over the last 30 days (regelleistung.net, co-optimised with day-ahead and FCR). A benchmark only: the French market is less mature and will not behave like the German one, so the three scenarios’ COD values stay French assumptions (France’s own aFRR capacity prices, RTE’s daily auction since 1 Jan. 2026, are in Flexibility › Battery value, market by market).`,
        ` <br><b>aFRR, repère allemand :</b> une batterie 2 h en Allemagne a gagné <b>${Math.round(de)} k€/MW/an</b> en capacité aFRR sur les 30 derniers jours (regelleistung.net, co-optimisé avec day-ahead et FCR). Un repère seulement : le marché français, moins mature, n’aura pas le même comportement que l’allemand ; les valeurs au COD des trois scénarios restent des hypothèses françaises (les prix de capacité aFRR français, enchère journalière de RTE depuis le 1 janv. 2026, sont dans Flexibilité › Valeur d’une batterie, marché par marché).`);
      // capacity mechanism today: the latest RTE clearing price × the certified share of the battery in the new mechanism
      // (0.55 × Kj: RTE parameter report 2026/2027, table 6; same values as js/beta-bess-stack.js KJKH)
      const ca = R && R.capacity && Object.values(R.capacity.auctions || {}).filter(a => a && a.price > 0).sort((a, b) => String(a.date).localeCompare(String(b.date))).pop();
      const kd = kc[S.dur], hh = S.dur.replace('h', ' h');
      if (ca) LIVE.capNow = ca.price / 1000;
      if (!root.dataset.capTouched) ['low', 'mid', 'high'].forEach(k => { const el = $('boa-' + PFX[k] + '-cap-end'); if (el) el.value = capEnd(k); });
      if (ca && kd && lv) lv.innerHTML += T(` <br><b>Capacity, today:</b> a new ${hh} battery is certified ${f2(kd)} MW per MW (0.55 × Kj) and paid the clearing price of ${f1(ca.price / 1000)} k€/MW for ${ca.period}: <b>${f1(kd * ca.price / 1000)} k€/MW/yr</b> (an existing one is capped at 15 k€/MW). <b>In 2037</b>: the same share × a clearing price of ${CAP_PRICE.low} / ${CAP_PRICE.mid} / ${CAP_PRICE.high} k€ per certified MW (low / mid / high: more flexibility certified, about today, a tighter margin) = <b>${f1(capEnd('low'))} / ${f1(capEnd('mid'))} / ${f1(capEnd('high'))} k€/MW/yr</b>, reached step by step from today's value.`,
        ` <br><b>Capacité, aujourd’hui :</b> une batterie neuve de ${hh} est certifiée ${f2(kd)} MW par MW (0,55 × Kj) et payée au prix d’équilibre de ${f1(ca.price / 1000)} k€/MW pour ${ca.period} : <b>${f1(kd * ca.price / 1000)} k€/MW/an</b> (une batterie existante est plafonnée à 15 k€/MW). <b>En 2037</b> : la même part × un prix d’équilibre de ${CAP_PRICE.low} / ${CAP_PRICE.mid} / ${CAP_PRICE.high} k€ par MW certifié (bas / central / haut : plus de flexibilités certifiées, à peu près aujourd’hui, une marge plus tendue) = <b>${f1(capEnd('low'))} / ${f1(capEnd('mid'))} / ${f1(capEnd('high'))} k€/MW/an</b>, atteints pas à pas depuis la valeur d’aujourd’hui.`);
      const fn = $('boa-fcr-note');
      if (fn) fn.innerHTML = LIVE.fcr == null ? T(`No FCR data loaded: ${FCR_FALLBACK} k€/MW/yr assumed for 1 MW all year.`, `Pas de donnée FCR chargée : ${FCR_FALLBACK} k€/MW/an supposés pour 1 MW toute l’année.`)
        : T(`French FCR price, last ${LIVE.fcrN} days: <b>${f1(LIVE.fcr)} k€/MW/yr</b> for 1 MW all year; the French need is ${LIVE.need || '≈ 600'} MW for the whole market, so a battery sells only a share. Falls to 4/9 of it by 2037.`,
          `Prix FCR français, ${LIVE.fcrN} derniers jours : <b>${f1(LIVE.fcr)} k€/MW/an</b> pour 1 MW toute l’année ; le besoin français est de ${LIVE.need || '≈ 600'} MW pour tout le marché, une batterie n’en vend donc qu’une part. Descend à 4/9 de cette valeur en 2037.`);
      const u = $('boa-upd'); if (u && doc && doc.last) u.textContent = T('Market data updated ', 'Données de marché à jour au ') + fd(doc.last);
      update();
    });
  }
  function rateNote() {
    const el = $('boa-rate-note'); if (!el) return;
    const r10 = LIVE.r10 == null ? R10_FALLBACK : LIVE.r10, d = LIVE.r10d ? new Date(LIVE.r10d + 'T12:00:00Z').toLocaleDateString(fr() ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '';
    el.innerHTML = LIVE.r10 == null ? T(`No ECB rate loaded: ${f2(r10)} % assumed. Debt rate <b>${f2(r10 + g('boa-marg'))} %</b>.`, `Pas de taux BCE chargé : ${f2(r10)} % supposés. Taux de la dette <b>${f2(r10 + g('boa-marg'))} %</b>.`)
      : T(`Euro area 10-year rate ${f2(r10)}% (ECB, ${d}) + margin = debt rate <b>${f2(r10 + g('boa-marg'))}%</b>.`, `Taux 10 ans zone euro ${f2(r10)} % (BCE, ${d}) + marge = taux de la dette <b>${f2(r10 + g('boa-marg'))} %</b>.`);
  }
  function defaults() {
    const s = S.struct;
    $('boa-sp').hidden = s === 'merchant';
    $('r-floor').hidden = $('r-step').hidden = s !== 'floor';   // partial tolling has no floor: toll on a share, market on the rest
    $('r-share').hidden = s !== 'floor'; $('r-toll').hidden = !(s === 'toll' || s === 'partial'); $('r-pfrac').hidden = s !== 'partial';
    // a new structure starts on its own defaults: floor and toll back on the day's break-even (set in update())
    S.own = {}; $('boa-floor').value = 70; $('boa-step').value = 0; $('boa-share').value = 70; $('boa-toll').value = s === 'partial' ? 90 : 87; $('boa-pfrac').value = 60;
  }
  if (window.PK && PK.onPage) PK.onPage('boa', () => setTimeout(setup, 0));
})();

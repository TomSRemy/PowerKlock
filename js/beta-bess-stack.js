// ════════════════════════════════════════════════════════════════════
// « Valeur d'une batterie, marché par marché » (#tools/bess-stack, Flexibilité): a page since 11 Dec. 2026 (owner's go,
// with aFRR). Loaded by js/beta-mockups.js the first time the page is opened.
// Everything is computed in the pipeline (scripts/bess_optim.py › build_stack → data/history/bess_stack.json), per
// delivery day and per duration (1 h, 2 h, 4 h), three results for 1 MW:
//   · « Indice de revenu PowerKlock (méthode publiée, v1) » (the headline, ex « réaliste »): since 12 Dec. 2026 the published method of the benchmark indices, rule by rule (owner:
//     « appliquer la même méthode que ces entreprises, pas de correction après »): Modo Energy's three steps for France and
//     Germany, ISEA RWTH / enspired's aFRR energy bid price, no calibration factor (bess_optim.py › PUB, pub_day);
//   · « plafond théorique »: the same programme once all the day's prices are known (perfect foresight, a ceiling);
//   · « stratégie simple »: the MW shared by a fixed rule all day (50 % day-ahead, 25 % FCR, 25 % aFRR).
// Gross per market from the pipeline; wear (pipeline), auxiliaries and the optimiser's fee (set on the page) give the net.
// Availability: 97 % by default (bess_stack.json › params.availability), a derate of the power and energy (95 / 97 / 98 / 100).
// The index is decided on the day's published prices (perfect foresight at step 1, as in Modo's method): an upper reference,
// said near the headline; realised references (enspired) and the saturation of the reserves (bess_saturation.json) as
// context, no factor applied.
// The capacity mechanism stays a yearly line outside the stack (data/history/reserves_fr.json › capacity).
// « Méthode et sources » holds a compact benchmark against published figures, each compared over the same months.
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  if (!window.PKBeta || !PKBeta.on || !PKBeta.mockups) return;
  const EN = !!(window.PKI18n && PKI18n.lang === 'en');
  const T = (fr, en) => (EN ? en : fr);
  const LOC = EN ? 'en-GB' : 'fr-FR';
  const ok = v => v != null && isFinite(v);
  const nf = (v, d = 0) => !ok(v) ? '–' : Number(v).toLocaleString(LOC, { minimumFractionDigits: d, maximumFractionDigits: d });
  const sg = (v, d = 1) => !ok(v) ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v), d);
  // a change with its arrow, in % (js/kpi-tone.js colours it; the cards say data-good="up": more revenue is good news)
  const chg = (a, b, vs) => ok(a) && ok(b) && b ? (Math.abs(a / b - 1) < 0.005 ? '= ' : a > b ? '▲ ' : '▼ ') + sg((a / b - 1) * 100, 1) + ' % ' + vs : '';
  const dmy = (iso, y) => iso ? new Date(iso.slice(0, 10) + 'T12:00:00Z').toLocaleDateString(LOC, Object.assign({ day: 'numeric', month: 'short', timeZone: 'UTC' }, y ? { year: 'numeric' } : {})) : '';
  const my = ym => new Date(ym + '-15T12:00:00Z').toLocaleDateString(LOC, { month: 'short', year: '2-digit', timeZone: 'UTC' });
  const BASE = () => (typeof DATA_BASE !== 'undefined' && DATA_BASE ? DATA_BASE : 'data/');
  const get = p => fetch(BASE() + p, { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
  const C = { da: '#4AA3E0', id: '#94A3B8', fcr: '#F2A65A', up: '#A78BFA', down: '#5EC8B0', en: '#E879A6', ref: '#B8C9D9', net: '#FACC15' };
  const st = { per: '30', h: '2h', avail: null, zone: 'FR', day: null, aux: null, fee: null };
  // certified share by duration in the new capacity mechanism (from PL 2026-2027): battery coefficient 0.55 (standard
  // method) × daily stock coefficient Kj (1 h 0.33, 2 h 0.58, 4 h 0.86): RTE, rapport de paramétrage PL 2026/2027,
  // table 6 (1 h 0.18, 2 h 0.32), CRE deliberation 2026-43. Same values as js/bess.js KJKH.
  const KJKH = { '1h': 0.18, '2h': 0.32, '4h': 0.47 };
  // existing capacities are paid at most the intermediate price cap (PPI, arrêté of 18 March 2026), new ones the clearing
  // price (RTE auction report PL 2026-2027, 3.2.2 and 5.1)
  const PPI = 15000;
  const nodot = t => String(t).replace(/\.$/, '');   // « 9 déc. » before a full stop
  const hTxt = k => k.replace('h', ' h');

  // ── published figures to compare with (benchmark in « Méthode et sources »): name, link, zone, duration, months
  // [from, to] (YYYY-MM), k€/MW/yr, how decided (fc: perfect / imperfect / realised), what it counts; cal: the factor the
  // source multiplies its simulation by (Modo: 0.80, « dividing a published value by 0.80 gives the uncalibrated
  // revenue », methodology §5.9), so the like-for-like figure is v ÷ cal. Our figure is computed over the same months
  // when the stack holds them (gross: before wear, auxiliaries and fee, like theirs).
  const BENCH = [
    { src: 'Modo Energy, French BESS benchmark', url: 'https://modoenergy.com/research/french-bess-benchmark-afrr-revenue', z: 'FR', h: '2h', p: ['2025-11', '2026-10'], v: 328, fc: 'sim', cal: 0.8,
      what: [T('12 mois à oct. 2026 ; aFRR 75 % (capacité ≈ 192)', '12 months to Oct. 2026; aFRR 75 % (capacity ≈ 192)')] },
    { src: 'Modo Energy, French BESS benchmark', url: 'https://modoenergy.com/research/french-bess-benchmark-afrr-revenue', z: 'FR', h: '4h', p: ['2025-11', '2026-10'], v: 417, fc: 'sim', cal: 0.8,
      what: [T('12 mois à oct. 2026', '12 months to Oct. 2026')] },
    { src: 'Clean Horizon, Battery Profitability Index', url: 'https://www.ess-news.com/2026/09/02/battery-revenues-surge-in-spain-and-poland-as-europe-sees-mixed-results/', z: 'FR', h: '2h', p: ['2026-07', '2026-07'], v: 410, fc: 'sim',
      what: [T('juil. 2026 annualisé ; 1,5 cycle/j, 85 %', 'July 2026 annualised; 1.5 cycles/d, 85 %')] },
    { src: 'Clean Horizon, Battery Profitability Index', url: 'https://www.ess-news.com/2026/09/24/battery-revenues-rise-everywhere-in-europe-other-than-baltics-in-august-2026/', z: 'FR', h: '2h', p: ['2026-08', '2026-08'], v: 294, fc: 'sim',
      what: [T('août 2026 annualisé', 'Aug. 2026 annualised')] },
    { src: 'Modo Energy, ME vBESS DE', url: 'https://modoenergy.com/research/en/germany-bess-revenue-benchmark-me-vbess-de-september-2026-gas-prices-afrr-saturation', z: 'DE_LU', h: '2h', p: ['2026-09', '2026-09'], v: 215, fc: 'sim', cal: 0.8,
      what: [T('sept. 2026 ; aFRR capacité 54 %, FCR 16 %, DA + ID 30 %', 'Sept. 2026; aFRR capacity 54 %, FCR 16 %, DA + ID 30 %')] },
    { src: 'Modo Energy, ME vBESS DE', url: 'https://modoenergy.com/research/en/germany-bess-benchmark-report-revenues-wind-autumn-drop-ancillary-saturation', z: 'DE_LU', h: '2h', p: ['2026-10', '2026-10'], v: 149, fc: 'sim', cal: 0.8,
      what: [T('oct. 2026', 'Oct. 2026')] },
    { src: 'Modo Energy, ME vBESS DE', url: 'https://modoenergy.com/research/en/germany-bess-benchmark-revenues-me-vbess-de-august-2026-day-ahead-spreads-gas-prices-wind-solar-production-afrr-fcr-prices', z: 'DE_LU', h: '2h', p: ['2026-08', '2026-08'], v: 191, fc: 'sim', cal: 0.8,
      what: [T('août 2026', 'Aug. 2026')] },
    { src: 'enervis, BESS Index', url: 'https://www.ess-news.com/2026/08/31/german-storage-revenues-remained-high-in-july-says-enervis/', z: 'DE_LU', h: '2h', p: ['2025-08', '2026-07'], v: 155, fc: 'imp',
      what: [T('12 mois à juil. 2026 ; sans énergie aFRR', '12 months to July 2026; no aFRR energy')] },
    { src: 'ISEA RWTH / enspired, Battery Revenue Index', url: 'https://www.pv-magazine.de/2026/04/09/erloespotenziale-fuer-batteriespeicher-im-ersten-quartal-2026-tiefpunkt-im-februar-erholung-im-maerz/', z: 'DE_LU', h: '2h', p: ['2026-01', '2026-03'], v: 132, fc: 'sim',
      what: [T('T1 2026 (févr. 95, mars ≈ 200)', 'Q1 2026 (Feb. 95, March ≈ 200)')] },
    { src: 'ISEA RWTH / enspired, Battery Revenue Index', url: 'https://www.pv-magazine.de/2026/01/23/erloespotenziale-fuer-stationaere-batteriespeicher-in-deutschland-sind-2025-zurueckgegangen/', z: 'DE_LU', h: '2h', p: ['2025-01', '2025-12'], v: 259, fc: 'sim',
      what: [T('année 2025 (2024 : 309) ; 2 cycles/j', 'year 2025 (2024: 309); 2 cycles/d')] },
    { src: 'enspired, realised portfolio', url: 'https://www.enspired-trading.com/blog/monthly-bess-revenues-and-market-trends-q1-2026', z: 'DE_LU', h: '2h', p: ['2026-01', '2026-03'], v: 125, fc: 'real',
      what: [T('T1 2026, résultat réalisé (101, 92, 181)', 'Q1 2026, realised P&L (101, 92, 181)')] },
    { src: 'enspired, realised portfolio', url: 'https://www.enspired-trading.com/blog/monthly-bess-revenues-and-market-trends-q1-2026', z: 'DE_LU', h: '1h', p: ['2026-01', '2026-03'], v: 86, fc: 'real',
      what: [T('T1 2026, résultat réalisé (63, 60, 136)', 'Q1 2026, realised P&L (63, 60, 136)')] },
  ];
  const FC = { sim: T('simulé', 'simulated'), imp: T('prévision imparfaite', 'imperfect foresight'), real: T('réalisé', 'realised') };

  const chev = '<svg class="hist-section-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>';
  const ico = d => '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
  const sec = (id, icon, title, meta, body) => '<div class="hist-section hist-section-strong" id="' + id + '"><div class="hist-section-header open" onclick="toggleStrongSection(\'' + id + '\')">' +
    '<div class="hist-section-title">' + ico(icon) + title + '<span class="pk-hs-meta">' + meta + '</span></div>' + chev + '</div><div class="hist-section-body open" id="hs-body-' + id.slice(3) + '">' + body + '</div></div>';
  const kpi = (l, v, u, c, meta) => '<div class="kpi-card" data-good="up"><div class="kpi-label">' + l + '</div><div class="kpi-value">' + v + '<span class="kpi-unit">' + u + '</span></div><div class="kpi-chg">' + (c || '') + '</div>' + (meta ? '<div class="kpi-meta">' + meta + '</div>' : '') + '</div>';
  const card = (cid, title, sub, h, note, src, head) => '<div class="chart-container fuel-card" style="margin-bottom:6px"><div class="fuel-card-head"><div><div class="table-title">' + title + '</div>' +
    '<div class="fuel-card-sub" id="' + cid + '-sub">' + sub + '</div></div>' + (head || '') + '<span class="source-badge">' + src + '</span></div>' +
    '<div style="position:relative;height:' + h + 'px"><canvas id="' + cid + '"></canvas></div><div class="fuel-note" style="margin-bottom:0" id="' + cid + '-note">' + note + '</div></div>';
  const opt = (v, l, cur) => '<option value="' + v + '"' + (String(v) === String(cur) ? ' selected' : '') + '>' + l + '</option>';
  const xl = (route, label) => '<a href="#' + route + '" data-route="' + route + '">' + label + ' ›</a>';

  // ── data: the pipeline's stack (bess_stack.json) and the capacity mechanism (reserves_fr.json) ──
  let S = null, RES = null, SAT = null, ready = null;
  const load = () => ready || (ready = Promise.all([get('history/bess_stack.json'), get('history/reserves_fr.json'), get('history/bess_saturation.json')]).then(([a, c, d]) => { S = a; RES = c; SAT = d; }));
  // the index's name and version (bess_stack.json › index, from scripts/bess_optim.py › INDEX)
  const IX = () => (S && S.index) || { version: 'v1', date: '2026-12-12', changelog: [] };
  const NAME = () => T('Indice BESS PowerKlock (', 'PowerKlock BESS Index (') + IX().version + ')';
  const Z = () => (S && S.zones && (S.zones[st.zone] || S.zones.FR)) || null;
  const P = () => (S && S.params) || {};
  const zoneName = () => ({ FR: T('France', 'France'), DE_LU: T('Allemagne', 'Germany') })[st.zone] || st.zone;
  // the markets, in drawing order; aFRR energy and the intraday corrections only where the zone counts activation
  const MK = () => [['da', T('Day-ahead (arbitrage)', 'Day-ahead (arbitrage)')], ['fcr', T('FCR (capacité)', 'FCR (capacity)')],
    ['up', T('aFRR hausse (capacité)', 'aFRR up (capacity)')], ['down', T('aFRR baisse (capacité)', 'aFRR down (capacity)')]]
    .concat(Z() && Z().energy ? [['en', T('aFRR énergie activée', 'aFRR activated energy')], ['id', T('Corrections intraday', 'Intraday corrections')]] : []);
  const SRC = () => T('Source : PowerKlock (calcul) · ENTSO-E · regelleistung.net · ', 'Source: PowerKlock (calculation) · ENTSO-E · regelleistung.net · ') + (st.zone === 'DE_LU' ? 'TransnetBW.' : 'RTE · TransnetBW.');
  // sums of the pipeline's daily figures over the days [i0, i1[, € per MW. Availability scales the market revenues and
  // the wear; the auxiliaries run all the time; the fee is a share of the gross market revenue.
  function side(key, i0, i1) {
    const z = Z(), k = z[st.h][key], A = st.avail / 100, h = +st.h[0], o = { gross: 0 };
    Object.keys(k).forEach(m => { let v = 0; for (let i = i0; i < i1; i++) v += k[m][i] || 0; o[m] = v * A; if (m !== 'wear') o.gross += o[m]; });
    let pa = 0; for (let i = i0; i < i1; i++) pa += z.paux[i] || 0;
    o.aux = st.aux / 1000 * h * pa; o.fee = st.fee / 100 * Math.max(o.gross, 0);
    o.net = o.gross - o.wear - o.aux - o.fee;
    if (key === 'simple') { o.up = o.afrr; o.down = 0; o.id = 0; }
    return o;
  }
  const sum = (i0, i1) => ({ n: Math.max(0, i1 - i0), R: side('real', i0, i1), O: side('opt', i0, i1), S: side('simple', i0, i1) });
  const yr = (v, n) => (n ? v / n * 365 / 1000 : null);     // k€ per MW per year at the period's pace
  function windows() {
    const z = Z(), n = z.days.length, w = Math.min(n, 365);
    return { n, last: z.days[n - 1], i30: Math.max(0, n - 30), p30: Math.max(0, n - 60), iw: n - w, full: w >= 365 };
  }
  const perName = W => (st.per === '30' ? T('30 jours', '30 days') : W.full ? T('12 mois', '12 months') : T('depuis le ', 'since ') + dmy(Z().days[W.iw], true));
  // the capacity mechanism, a yearly line: the latest auction of RTE (price per MW of certified capacity for its delivery
  // period) × the certified share of the battery; `otc`: the guarantees of the year before, traded over the counter
  function capLine() {
    if (st.zone !== 'FR') return null;
    const c = (RES && RES.capacity) || {}, au = Object.keys(c.auctions || {}).map(k => Object.assign({ name: k }, c.auctions[k])).filter(a => ok(a.price)).sort((a, b) => String(a.date).localeCompare(String(b.date))).pop();
    if (!au) return null;
    const y = String(au.period || '').slice(0, 4), otc = (c.otc || {})[y], k = KJKH[st.h];
    // a new battery (never certified) is paid the clearing price; the flexibility price is paid only when above it
    const pn = Math.max(au.price, ok(au.flex_price) ? au.flex_price : 0), pe = Math.min(pn, PPI);
    return { au, year: y, k, pn, pe, rev: k * pn, revE: k * pe, otc: otc && ok(otc.price) ? otc : null };
  }

  function html() {
    return { bar: '<div class="pk-gf-group" id="pkmk-bs-per"><button type="button" class="pk-gf-btn active" data-p="30">' + T('30 jours', '30 days') + '</button><button type="button" class="pk-gf-btn" data-p="12" id="pkmk-bs-per12">' + T('12 mois', '12 months') + '</button></div>' +
        '<label class="pkmk-f" id="pkmk-bs-zone-l" style="display:none">' + T('Zone', 'Zone') + ' <select class="country-select" id="pkmk-bs-zone"></select></label>' +
        '<label class="pkmk-f">' + T('Durée', 'Duration') + ' <select class="country-select" id="pkmk-bs-h">' + ['1h', '2h', '4h'].map(v => opt(v, hTxt(v), st.h)).join('') + '</select></label>' +
        '<label class="pkmk-f">' + T('Disponibilité', 'Availability') + ' <select class="country-select" id="pkmk-bs-av">' + [95, 97, 98, 100].map(v => opt(v, v + ' %', st.avail)).join('') + '</select></label>' +
        '<label class="pkmk-f">' + T('Auxiliaires', 'Auxiliaries') + ' <select class="country-select" id="pkmk-bs-aux"></select></label>' +
        '<label class="pkmk-f">' + T('Commission', 'Fee') + ' <select class="country-select" id="pkmk-bs-fee"></select></label>' +
        '<span class="updated-badge" id="pkmk-bs-badge"></span>',
      body: '<div class="pkmk-warn" id="pkmk-bs-fresh" style="display:none"></div>' +
      sec('hs-pkmk-bs-rev', '<rect x="2.5" y="7" width="16.5" height="10" rx="2"/><path d="M22 10.5v3"/><path d="M11.5 9.2 9 12.3h3.6L10 15"/>', T('Indice BESS PowerKlock et plafond en prévision parfaite', 'PowerKlock BESS Index and perfect-foresight ceiling'),
        T('revenue stack merchant co-optimisé selon la méthode publiée des benchmarks, sans calage ; à côté, le plafond en prévision parfaite', 'co-optimised merchant revenue stack by the benchmarks’ published method, with no calibration; beside it, the perfect-foresight ceiling'),
        '<div class="fuel-note" id="pkmk-bs-fore" data-pk-nofold style="margin:0 0 10px"></div>' +
        '<div class="kpi-strip fuel-kpis" id="pkmk-bs-kpis"></div>' +
        '<div class="fuel-note" id="pkmk-bs-realised" data-pk-nofold style="margin:2px 0 4px"></div>' +
        '<div class="fuel-note" id="pkmk-bs-capnote" data-pk-nofold style="margin:2px 0 12px"></div>' +
        card('pkmk-bs-share', T('Revenue stack : indice, plafond en prévision parfaite et stratégie simple', 'Revenue stack: index, perfect-foresight ceiling and simple strategy'), '', 230, '', 'PowerKlock') +
          '<div class="chart-container fuel-card" style="margin:14px 0 6px"><div class="fuel-card-head"><div><div class="table-title">' + T('Du brut au net, marché par marché', 'From gross to net, market by market') + '</div>' +
            '<div class="fuel-card-sub" id="pkmk-bs-tab-sub"></div></div><span class="source-badge">PowerKlock</span></div>' +
            '<div class="table-wrap" style="overflow-x:auto"><table class="data-table" id="pkmk-bs-tab"></table></div>' +
            '<div class="fuel-note" style="margin-bottom:0">' + T('Brut = revenus de marché (part énergie du tarif de réseau déduite). Net = brut − usure − auxiliaires − commission de l’optimiseur.', 'Gross = market revenue (energy part of the grid fee deducted). Net = gross − wear − auxiliaries − optimiser’s fee.') + '</div></div>') +
      sec('hs-pkmk-bs-months', '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>', T('Mois par mois', 'Month by month'), T('l’indice empilé par marché, face au plafond en prévision parfaite', 'the index stacked by market, against the perfect-foresight ceiling'),
        card('pkmk-bs-months', T('Revenu mensuel par marché', 'Monthly revenue by market'), '', 320, '', 'PowerKlock')) +
      sec('hs-pkmk-bs-sat', '<path d="M3 20h18"/><path d="M6 16V9M11 16V5M16 16v-4"/><path d="M3 12h18" stroke-dasharray="2 2"/>', T('Saturation des réserves', 'Reserve saturation'),
        T('les batteries en service face aux volumes de FCR et d’aFRR achetés : le contexte que l’indice ne modélise pas', 'batteries in service against the FCR and aFRR volumes bought: the context the index does not model'),
        card('pkmk-bs-sat', T('Batteries en service et réserves achetées', 'Batteries in service and reserves bought'), '', 280, '', 'ODRÉ · MaStR · RTE · regelleistung.net')) +
      sec('hs-pkmk-bs-alloc', '<path d="M3 12h4V6h5v12h5v-8h4"/>', T('Le partage du MW dans la journée', 'The share of the MW through the day'), T('où va la puissance, quart d’heure par quart d’heure, dans le programme du plafond en prévision parfaite', 'where the power goes, quarter-hour by quarter-hour, in the perfect-foresight ceiling’s schedule'),
        card('pkmk-bs-alloc', T('Puissance engagée par marché', 'Power committed by market'), '', 320, '', 'PowerKlock',
          '<label class="pkmk-f">' + T('Jour', 'Day') + ' <select class="country-select" id="pkmk-bs-day"></select></label>')) +
      sec('hs-pkmk-bs-days', '<path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/>', T('Jour par jour', 'Day by day'), T('les 30 derniers jours : indice et plafond en prévision parfaite', 'the last 30 days: index and perfect-foresight ceiling'),
        card('pkmk-bs-days', T('Revenu par jour de livraison', 'Revenue per delivery day'), T('€ par MW et par jour, brut, empilé par marché', '€ per MW per day, gross, stacked by market'), 300, '', 'PowerKlock')) +
      sec('hs-pkmk-bs-out', '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16.5v.01"/>', T('Ce qui n’est pas compté', 'What is not counted'), T('les marchés sans donnée ou sans règle honnête', 'markets without data or without an honest rule'),
        '<div class="table-wrap" style="overflow-x:auto;margin-bottom:10px"><table class="data-table" id="pkmk-bs-out"></table></div>' +
        '<details class="pk-meth"><summary>' + T('Méthode et sources', 'Method and sources') + '</summary><div class="pk-meth-b" id="pkmk-bs-meth"></div></details>') };
  }

  function fresh(W) {
    const el = document.getElementById('pkmk-bs-fresh'), bd = document.getElementById('pkmk-bs-badge'); if (!el) return;
    const late = Math.round((Date.now() - Date.parse(W.last + 'T12:00:00Z')) / 864e5);
    const h = late > 3 ? '<b>' + T('Calcul en retard.', 'The calculation is late.') + '</b> ' + T('Dernier jour de livraison calculé : ' + dmy(W.last, true) + ' (prix de réserve ou day-ahead manquants ensuite).', 'Last delivery day computed: ' + dmy(W.last, true) + ' (reserve or day-ahead prices missing after it).') : '';
    el.innerHTML = h; el.style.display = h ? '' : 'none';
    if (bd) bd.textContent = T('Jusqu’au ', 'Up to ') + dmy(W.last, true);
    const b12 = document.getElementById('pkmk-bs-per12'); if (b12) b12.textContent = W.full ? T('12 mois', '12 months') : T('Depuis ', 'Since ') + nodot(dmy(Z().days[W.iw])) + ' ' + Z().days[W.iw].slice(0, 4);
  }
  const cur = W => (st.per === '30' ? sum(W.i30, W.n) : sum(W.iw, W.n));

  function kpis(W) {
    const host = document.getElementById('pkmk-bs-kpis'); if (!host) return;
    const is30 = st.per === '30', c = cur(W), pre = sum(W.p30, W.i30), s30 = sum(W.i30, W.n), sw = sum(W.iw, W.n);
    const u = T('k€/MW/an', 'k€/MW/yr'), per = perName(W), R = c.R, O = c.O;
    const share = v => (R.gross ? nf(v / R.gross * 100, 0) + ' %' : '–');
    // a market's card: the 30 days against the 30 before; the long period: the pace of the last 30 days against it
    // a negative figure (intraday corrections, energy bought back) has no meaningful % change: the difference in k€
    const dlt = (a, b, vs) => ok(a) && ok(b) ? (a <= 0 || b <= 0 ? (Math.abs(a - b) < 0.5 ? '= ' : a > b ? '▲ ' : '▼ ') + sg(a - b, 0) + T(' k€/MW/an ', ' k€/MW/yr ') + vs : chg(a, b, vs)) : '';
    const cmp = m => is30 ? dlt(yr(R[m], c.n), yr(pre.R[m], pre.n), T('vs 30 j avant', 'vs 30 d before')) : dlt(yr(s30.R[m], s30.n), yr(sw.R[m], sw.n), T('30 j vs période', '30 d vs period'));
    const cut = o => T('brut ', 'gross ') + nf(yr(o.gross, c.n), 0) + ' − ' + T('usure ', 'wear ') + nf(yr(o.wear, c.n), 0) + ' − ' + T('aux. ', 'aux. ') + nf(yr(o.aux, c.n), 0) + ' − ' + T('commission ', 'fee ') + nf(yr(o.fee, c.n), 0);
    const cap = capLine();
    host.innerHTML =
      kpi(NAME() + T(', net · ', ', net · ') + per, nf(yr(R.net, c.n), 0), u, chg(R.net, O.net, T('vs plafond en prévision parfaite', 'vs perfect-foresight ceiling')),
        T('disponibilité ', 'availability ') + st.avail + ' % · ' + cut(R)) +
      kpi(T('Plafond en prévision parfaite, net · ', 'Perfect-foresight ceiling, net · ') + per, nf(yr(O.net, c.n), 0), u, chg(O.net, c.S.net, T('vs stratégie simple', 'vs simple strategy')),
        T('tous les prix connus d’avance · ', 'all prices known in advance · ') + cut(O)) +
      MK().map(([m, name]) => kpi(name + T(' · indice', ' · index'), nf(yr(R[m], c.n), 0), u, cmp(m),
        m === 'id' ? T('charge ramenée après les appels aFRR, au prix day-ahead', 'state of charge brought back after aFRR calls, at the day-ahead price') : share(R[m]) + T(' du brut de l’indice', ' of the index’s gross'))).join('') +
      kpi(T('Stratégie simple, net · ', 'Simple strategy, net · ') + per, nf(yr(c.S.net, c.n), 0), u, chg(c.S.net, R.net, T('vs indice', 'vs index')),
        T('50 % day-ahead, 25 % FCR, 25 % aFRR, tous les jours, prix connus', '50 % day-ahead, 25 % FCR, 25 % aFRR, every day, prices known')) +
      (cap ? kpi(T('Mécanisme de capacité · ', 'Capacity mechanism · ') + cap.au.period, nf(cap.rev / 1000, 1), u,
        (cap.rev > cap.revE ? '▲ ' : '= ') + sg((cap.rev - cap.revE) / 1000, 1) + T(' k€/MW vs batterie existante (plafond ', ' k€/MW vs an existing battery (cap ') + nf(cap.pe / 1000, 0) + T(' k€)', ' k€)'),
        T('batterie neuve, ligne annuelle hors pile · ', 'new battery, yearly line outside the stack · ') + nf(cap.pn / 1000, 1) + T(' k€/MW certifié × ', ' k€ per certified MW × ') + nf(cap.k, 2)) : '');
    const fo = document.getElementById('pkmk-bs-fore');
    if (fo) fo.innerHTML = '<b>' + NAME() + '</b>' + T(', ' + nodot(dmy(IX().date, true)) + '. Day-ahead, FCR et capacité aFRR co-optimisés sur les prix publiés du jour (prévision parfaite, comme dans la méthode de Modo) : l’indice est une référence haute de ce qu’une batterie pourrait capturer en revenus merchant, pas un revenu fondé sur des prévisions.',
      ', ' + nodot(dmy(IX().date, true)) + '. Day-ahead, FCR and aFRR capacity co-optimised on the day’s published prices (perfect foresight, as in Modo’s method): the index is an upper reference of the merchant revenues a battery could capture, not a forecast-based revenue.');
    const rl = document.getElementById('pkmk-bs-realised');
    if (rl) {
      const re = BENCH.filter(b => b.fc === 'real').map(b => { const o = ours(b); return T('enspired, portefeuille allemand ', 'enspired, German portfolio ') + hTxt(b.h) + T(', T1 2026 : ', ', Q1 2026: ') + nf(b.v, 0) + T(' (indice brut, mêmes mois : ', ' (index gross, same months: ') + (o ? nf(o.r, 0) : '–') + ')'; });
      rl.innerHTML = T('Benchmarks réalisés, k€/MW/an : ', 'Realised benchmarks, k€/MW/yr: ') + re.join(' · ') + T('. Les revenus réalisés se situent d’ordinaire sous les indices simulés : Modo multiplie lui-même sa simulation par 0,80, calé sur les revenus réalisés des batteries britanniques (<a href="' + MODO.DE_LU + '" target="_blank" rel="noopener">méthodologie <span translate="no">§5.9</span></a>). Aucun facteur n’est appliqué ici.',
        '. Realised revenues usually sit below simulated indices: Modo itself multiplies its simulation by 0.80, set on the realised revenues of British batteries (<a href="' + MODO.DE_LU + '" target="_blank" rel="noopener">methodology <span translate="no">§5.9</span></a>). No factor is applied here.');
    }
    const cn = document.getElementById('pkmk-bs-capnote');
    if (cn) cn.innerHTML = st.zone === 'FR'
      ? T('Capacité aFRR : réserve d’équilibrage, en €/MW/h, dans la pile. Mécanisme de capacité : sécurité d’approvisionnement, en €/MW/an par MW certifié, ligne annuelle à part.',
        'aFRR capacity: a balancing reserve, in €/MW/h, in the stack. Capacity mechanism: security of supply, in €/MW/yr per certified MW, a separate yearly line.')
      : T('Capacité FCR et aFRR : réserves d’équilibrage, en €/MW/h. Pas de mécanisme de capacité en Allemagne : aucune ligne annuelle.', 'FCR and aFRR capacity: balancing reserves, in €/MW/h. No capacity mechanism in Germany: no yearly line.');
    if (window.pkKpiTone) try { pkKpiTone(); } catch (_) { /* the observer of js/kpi-tone.js colours the cards anyway */ }
  }

  function table(W) {
    const el = document.getElementById('pkmk-bs-tab'), sub = document.getElementById('pkmk-bs-tab-sub'); if (!el) return;
    const o = cur(W), cap = capLine(), z = Z(), i0 = st.per === '30' ? W.i30 : W.iw, y = v => nf(yr(v, o.n), 1), R = o.R;
    if (sub) sub.textContent = zoneName() + ' · 1 MW / ' + hTxt(st.h) + T(' · du ', ' · from ') + dmy(z.days[i0], true) + T(' au ', ' to ') + dmy(W.last, true) + ' · ' + o.n + T(' jours de livraison · k€ par MW et par an à ce rythme', ' delivery days · k€ per MW per year at this pace');
    const td = (v, b) => '<td class="num"' + (b ? ' style="font-weight:700"' : '') + '>' + v + '</td>';
    const row = (name, f, bold, minus) => '<tr' + (bold ? ' style="font-weight:700"' : '') + '><td style="white-space:normal">' + name + '</td>' +
      [o.R, o.O, o.S].map(x => { const v = f(x); return td(v == null ? '' : (minus ? '−' + nf(Math.abs(yr(v, o.n)), 1) : y(v))); }).join('') +
      td(f(R) != null && R.gross && !minus && !bold ? nf(f(R) / R.gross * 100, 0) + ' %' : '') + '</tr>';
    el.innerHTML = '<thead><tr><th>' + T('Marché', 'Market') + '</th><th class="num">' + T('Indice', 'Index') + '</th><th class="num">' + T('Plafond en prévision parfaite', 'Perfect-foresight ceiling') + '</th><th class="num">' + T('Stratégie simple', 'Simple strategy') +
      '</th><th class="num">' + T('Part (indice)', 'Share (index)') + '</th></tr></thead><tbody>' +
      MK().map(([m, name]) => m === 'up' ? row(T('aFRR (capacité), hausse + baisse', 'aFRR (capacity), up + down'), x => x.up + x.down) : m === 'down' ? '' : row(name, x => (m === 'id' && x === o.O ? null : x[m]))).join('') +
      row(T('Brut', 'Gross'), x => x.gross, true) +
      row(T('Usure (', 'Wear (') + nf(P().wear, 0) + T(' €/MWh déchargé)', ' €/MWh discharged)'), x => x.wear, false, true) +
      row(T('Auxiliaires (', 'Auxiliaries (') + nf(st.aux, 0) + T(' kW par MWh, au prix day-ahead)', ' kW per MWh, at the day-ahead price)'), x => x.aux, false, true) +
      row(T('Commission de l’optimiseur (', 'Optimiser’s fee (') + st.fee + T(' % du brut)', ' % of gross)'), x => x.fee, false, true) +
      row(T('Net, disponibilité ', 'Net, availability ') + st.avail + ' %', x => x.net, true) +
      '<tr><td style="white-space:normal">' + T('dont aFRR hausse / baisse', 'of which aFRR up / down') + '</td>' + td(y(R.up) + ' / ' + y(R.down)) + td(y(o.O.up) + ' / ' + y(o.O.down)) + td('') + td('') + '</tr>' +
      (cap ? '<tr><td style="white-space:normal">' + T('Mécanisme de capacité, période ', 'Capacity mechanism, period ') + cap.au.period + T(' (ligne annuelle, hors pile)', ' (yearly line, outside the stack)') + '</td>' + td(nf(cap.rev / 1000, 1)) + td(nf(cap.rev / 1000, 1)) + td(nf(cap.rev / 1000, 1)) + td('') + '</tr>' +
        '<tr style="font-weight:700"><td style="white-space:normal">' + T('Net annuel, capacité comprise', 'Yearly net, capacity included') + '</td>' + [R, o.O, o.S].map(x => td(nf(yr(x.net, o.n) + cap.rev / 1000, 1))).join('') + td('') + '</tr>' : '') + '</tbody>';
  }

  const legendBottom = () => ({ display: true, position: 'bottom', labels: { color: C_TX2, font: { size: 10 }, boxWidth: 10, padding: 10 } });
  function shareChart(W) {
    const o = cur(W), y = v => +(yr(v, o.n) || 0).toFixed(1), rows = [o.R, o.O, o.S];
    const labels = [T('Indice', 'Index'), T('Plafond', 'Ceiling'), T('Stratégie simple', 'Simple strategy')];   // short: never cut on a phone (the title names the perfect-foresight ceiling)
    _fuelChart('pkmk-bs-share', { type: 'bar', data: { labels, datasets: MK().map(([m, name]) => ({ label: name, data: rows.map(x => y(x[m] || 0)), backgroundColor: C[m], borderWidth: 0, pkKeepColor: true })) },
      options: _fuelOpts({ indexAxis: 'y', scales: { x: _fuelAxis(T('k€ par MW et par an, brut', 'k€ per MW per year, gross'), { stacked: true }), y: _fuelAxis('', { stacked: true }) },
        plugins: { legend: legendBottom(), zoom: false, tooltip: { callbacks: {
          label: c => (c.dataIndex === 2 && MK()[c.datasetIndex][0] === 'up' ? T('aFRR hausse + baisse', 'aFRR up + down') : c.dataset.label) + T(' : ', ': ') + nf(c.parsed.x, 1) + T(' k€/MW/an', ' k€/MW/yr'),
          footer: it => { const x = rows[it[0].dataIndex]; return T('Brut : ', 'Gross: ') + nf(yr(x.gross, o.n), 1) + T(' · net : ', ' · net: ') + nf(yr(x.net, o.n), 1) + T(' k€/MW/an', ' k€/MW/yr'); } } } } }) }, 'bess-stack-share');
    const sub = document.getElementById('pkmk-bs-share-sub'), note = document.getElementById('pkmk-bs-share-note');
    if (sub) sub.textContent = zoneName() + ' · 1 MW / ' + hTxt(st.h) + ' · ' + perName(W) + T(' · k€ par MW et par an, brut (net dans l’infobulle)', ' · k€ per MW per year, gross (net in the tooltip)');
    if (note) note.textContent = SRC();
  }
  // months from the daily figures, so the auxiliaries and the fee set on the page apply to them too
  function months() {
    const z = Z(), by = {}; z.days.forEach((d, i) => { (by[d.slice(0, 7)] = by[d.slice(0, 7)] || []).push(i); });
    return Object.keys(by).sort().map(m => { const ix = by[m]; return { m, days: ix.length, R: side('real', ix[0], ix[ix.length - 1] + 1), O: side('opt', ix[0], ix[ix.length - 1] + 1) }; });
  }
  function monthChart(W) {
    const rows = months(), lastFull = rows.length && rows[rows.length - 1].m === W.last.slice(0, 7) && +W.last.slice(8) < 28, k = v => +(v / 1000).toFixed(2);
    const line = (label, data, col, dash) => ({ label, type: 'line', data, borderColor: col, backgroundColor: col, borderWidth: 1.8, borderDash: dash, pointRadius: 2, tension: 0, pkKeepColor: true, order: 0 });
    _fuelChart('pkmk-bs-months', { type: 'bar', data: { labels: rows.map((r, i) => my(r.m) + (lastFull && i === rows.length - 1 ? '*' : '')), datasets: [
      line(T('Indice, net', 'Index, net'), rows.map(r => k(r.R.net)), C.net, []), line(T('Plafond en prévision parfaite, net', 'Perfect-foresight ceiling, net'), rows.map(r => k(r.O.net)), C.ref, [5, 4])]
      .concat(MK().map(([m, name]) => ({ label: name, data: rows.map(r => k(r.R[m] || 0)), backgroundColor: C[m], borderWidth: 0, stack: 'r', pkKeepColor: true, order: 1 }))) },
      options: _fuelOpts({ scales: { x: Object.assign(_fuelXAxis(), { stacked: true }), y: _fuelAxis(T('k€ par MW et par mois', 'k€ per MW per month'), { stacked: true }) },
        plugins: { legend: legendBottom(), zoom: false, tooltip: { callbacks: {
          label: c => c.dataset.label + T(' : ', ': ') + nf(c.parsed.y, 1) + T(' k€/MW', ' k€/MW'),
          footer: it => { const r = rows[it[0].dataIndex]; return T('Indice brut : ', 'Index gross: ') + nf(r.R.gross / 1000, 1) + T(' k€/MW · ', ' k€/MW · ') + r.days + T(' jours', ' days'); } } } } }) }, 'bess-stack-months');
    const n = document.getElementById('pkmk-bs-months-sub'), note = document.getElementById('pkmk-bs-months-note');
    if (n) n.textContent = zoneName() + ' · 1 MW / ' + hTxt(st.h) + T(' · k€ par MW et par mois depuis ', ' · k€ per MW per month since ') + my(rows[0].m) + T(' · barres : indice brut par marché', ' · bars: index gross by market') + (lastFull ? T(' (* jusqu’au ', ' (* up to ') + dmy(W.last) + ')' : '');
    if (note) note.textContent = SRC();
  }
  function dayChart(W) {
    const z = Z(), k = z[st.h], A = st.avail / 100, ix = []; for (let i = W.i30; i < W.n; i++) ix.push(i);
    const ds = ix.map(i => z.days[i]), ceil = i => ['da', 'fcr', 'up', 'down', 'en'].reduce((a, m) => a + (k.opt[m][i] || 0), 0);
    _fuelChart('pkmk-bs-days', { type: 'bar', data: { labels: ds, datasets: [
      { label: T('Plafond en prévision parfaite, brut', 'Perfect-foresight ceiling, gross'), type: 'line', data: ix.map(i => +(ceil(i) * A).toFixed(1)), borderColor: C.ref, backgroundColor: C.ref, borderWidth: 1.5, borderDash: [5, 4], pointRadius: 2, tension: 0, pkKeepColor: true, order: 0 }]
      .concat(MK().map(([m, name]) => ({ label: name, data: ix.map(i => +((k.real[m][i] || 0) * A).toFixed(1)), backgroundColor: C[m], borderWidth: 0, stack: 'r', pkKeepColor: true, order: 1 }))) },
      options: _fuelOpts({ scales: { x: Object.assign(_fuelDayAxis(ds), { stacked: true }), y: _fuelAxis(T('€ par MW et par jour', '€ per MW per day'), { stacked: true }) },
        plugins: { legend: legendBottom(), zoom: false, tooltip: { callbacks: { title: it => dmy(it[0].label, true), label: c => c.dataset.label + T(' : ', ': ') + nf(c.parsed.y, 0) + T(' €/MW', ' €/MW') } } } }) }, 'bess-stack-days');
    const sub = document.getElementById('pkmk-bs-days-sub'); if (sub) sub.textContent = zoneName() + ' · 1 MW / ' + hTxt(st.h) + T(' · € par MW et par jour, brut : barres indice par marché, ligne plafond en prévision parfaite', ' · € per MW per day, gross: bars index by market, line perfect-foresight ceiling');
    const note = document.getElementById('pkmk-bs-days-note'); if (note) note.textContent = SRC();
  }
  // the ceiling's schedule of one day: MW committed upward (above zero: day-ahead discharge, FCR, aFRR up) and downward
  // (below zero: day-ahead charge, FCR, aFRR down), one bar per quarter-hour, so every product period is drawn flat
  function allocChart() {
    const z = Z(), det = z.detail || {}, dl = Object.keys(det).sort(), sel = document.getElementById('pkmk-bs-day');
    if (!dl.length) return;
    if (!st.day || !det[st.day]) st.day = dl[dl.length - 1];
    if (sel) sel.innerHTML = dl.slice().reverse().map(d => opt(d, dmy(d, true), st.day)).join('');
    const x = det[st.day][st.h], T96 = x.d.length, rep = a => { const n = T96 / a.length, o = []; a.forEach(v => { for (let i = 0; i < n; i++) o.push(v); }); return o; };
    const f = rep(x.f), u = rep(x.u), w = rep(x.w), neg = a => a.map(v => (v ? -v : 0));
    const lab = Array.from({ length: T96 }, (_, i) => String(Math.floor(i / 4)).padStart(2, '0') + ':' + String(i % 4 * 15).padStart(2, '0'));
    const bar = (label, data, col, stack, hide) => ({ label, data, backgroundColor: col, borderWidth: 0, stack, barPercentage: 1, categoryPercentage: 1, pkKeepColor: true, pkLegendHide: hide });
    _fuelChart('pkmk-bs-alloc', { type: 'bar', data: { labels: lab, datasets: [
      bar(T('Day-ahead (vente au-dessus, achat en dessous)', 'Day-ahead (selling above, buying below)'), x.d, C.da, 'a'), bar('FCR', f, C.fcr, 'a'), bar(T('aFRR hausse', 'aFRR up'), u, C.up, 'a'),
      bar(T('Day-ahead, achat', 'Day-ahead, buying'), neg(x.c), C.da, 'a', true), bar(T('FCR, sens baisse', 'FCR, downward'), neg(f), C.fcr, 'a', true), bar(T('aFRR baisse', 'aFRR down'), neg(w), C.down, 'a')] },
      options: _fuelOpts({ scales: { x: Object.assign(_fuelXAxis(), { stacked: true, ticks: Object.assign({}, _fuelXAxis().ticks, { autoSkip: false, callback(v, i) { return i % 16 === 0 ? lab[i] : null; } }) }),
        y: _fuelAxis(T('MW : hausse (+), baisse (−)', 'MW: upward (+), downward (−)'), { stacked: true, min: -1, max: 1 }) },
        plugins: { legend: Object.assign(legendBottom(), { labels: Object.assign({}, legendBottom().labels, { filter: (it, d) => !d.datasets[it.datasetIndex].pkLegendHide }) }), zoom: false,
          tooltip: { filter: c => Math.abs(c.parsed.y) > 0.0005, callbacks: { label: c => c.dataset.label + T(' : ', ': ') + nf(Math.abs(c.parsed.y), 2) + ' MW' } } } }) }, 'bess-stack-alloc');
    const i = z.days.indexOf(st.day), k = z[st.h], sub = document.getElementById('pkmk-bs-alloc-sub'), note = document.getElementById('pkmk-bs-alloc-note');
    if (sub) sub.textContent = zoneName() + ' · 1 MW / ' + hTxt(st.h) + ' · ' + dmy(st.day, true) + T(' · plafond en prévision parfaite, revenu brut du jour : ', ' · perfect-foresight ceiling, gross revenue of the day: ') +
      MK().filter(([m]) => m !== 'id').map(([m, name]) => name.replace(/ \(.*\)/, '') + ' ' + nf(k.opt[m][i], 0)).join(' · ') + T(' €/MW', ' €/MW');
    if (note) note.textContent = SRC();
  }

  // saturation: the battery fleet (≥ 1 MW, in service, cumulative by month of commissioning) against the reserves the grid
  // operator buys (FCR need + aFRR, mean of up and down: one symmetric MW serves both), monthly means
  function satChart() {
    const z = SAT && SAT.zones && SAT.zones[st.zone], el = document.getElementById('pkmk-bs-sat'), sub = document.getElementById('pkmk-bs-sat-sub'), note = document.getElementById('pkmk-bs-sat-note');
    if (!el) return;
    const fl = z && z.fleet, rs = (z && z.reserves) || {};
    if (!fl || !fl.months || !fl.months.length) { if (sub) sub.textContent = T('Données de parc indisponibles.', 'Fleet data not available.'); return; }
    const vol = r => r.fcr + (r.up + r.down) / 2, byM = {};
    Object.keys(rs).forEach(d => { (byM[d.slice(0, 7)] = byM[d.slice(0, 7)] || []).push(rs[d]); });
    const ms = fl.months.map(x => x[0]).filter(m => m >= '2022-01');
    Object.keys(byM).forEach(m => { if (!ms.includes(m)) ms.push(m); }); ms.sort();
    const fm = {}; fl.months.forEach(x => { fm[x[0]] = x[1]; });
    let lastMW = null; const fleet = ms.map(m => { if (fm[m] != null) lastMW = fm[m]; return m <= fl.months[fl.months.length - 1][0] ? lastMW : null; });
    const res = ms.map(m => byM[m] ? Math.round(byM[m].reduce((a, r) => a + vol(r), 0) / byM[m].length) : null);
    const line = (label, data, col, dash) => ({ label, data, borderColor: col, backgroundColor: col, borderWidth: 2, borderDash: dash, pointRadius: 0, pointHoverRadius: 3, tension: 0, spanGaps: true, pkKeepColor: true });
    _fuelChart('pkmk-bs-sat', { type: 'line', data: { labels: ms.map(my), datasets: [
      line(T('Batteries en service (≥ 1 MW)', 'Batteries in service (≥ 1 MW)'), fleet, C.net, []),
      line(T('Réserves achetées : FCR + aFRR', 'Reserves bought: FCR + aFRR'), res, C.up, [5, 4])] },
      options: _fuelOpts({ scales: { x: _fuelXAxis(), y: _fuelAxis('MW', { beginAtZero: true }) },
        plugins: { legend: legendBottom(), zoom: false, tooltip: { callbacks: { label: c => c.dataset.label + T(' : ', ': ') + nf(c.parsed.y, 0) + ' MW' } } } }) }, 'bess-stack-sat');
    const days = Object.keys(rs).sort().slice(-30), last = days.map(d => rs[d]), mean = f => last.length ? last.reduce((a, r) => a + f(r), 0) / last.length : null;
    const v = mean(vol), ratio = v ? fl.mw / v : null, off = st.zone === 'DE_LU' ? mean(r => (r.off_up + r.off_down) / (r.up + r.down)) : null;
    if (sub) sub.innerHTML = zoneName() + T(' · MW · batteries ', ' · MW · batteries ') + nf(fl.mw, 0) + ' MW (' + nf(fl.n, 0) + T(' sites, ', ' sites, ') + nf(fl.mwh, 0) + T(' MWh, au ', ' MWh, as of ') + (/^\d{4}-\d\d-\d\d$/.test(fl.asof || '') ? dmy(fl.asof, true) : (fl.asof || '')) + ')' +
      (v ? T(' ; réserves achetées sur 30 jours : FCR ', '; reserves bought over 30 days: FCR ') + nf(mean(r => r.fcr), 0) + T(' + aFRR ', ' + aFRR ') + nf(mean(r => (r.up + r.down) / 2), 0) + ' = ' + nf(v, 0) + ' MW ; <b>' + nf(ratio, 1) + T(' MW de batteries par MW de réserve</b>', ' MW of batteries per MW of reserve</b>') : '') +
      (ok(off) ? T(' ; aFRR offerte ÷ retenue : ', '; aFRR offered ÷ accepted: ') + nf(off, 1) + ' ×' : '');
    if (note) note.innerHTML = T('Source : ', 'Source: ') + (st.zone === 'DE_LU' ? 'Marktstammdatenregister (Bundesnetzagentur) · regelleistung.net.' : T('ODRÉ, registre national des installations · RTE · regelleistung.net.', 'ODRÉ, national installations registry · RTE · regelleistung.net.')) +
      T(' Batteries en service (≥ 1 MW) face à FCR + aFRR achetées.', ' Batteries in service (≥ 1 MW) against FCR + aFRR bought.');
  }

  function outTable() {
    const el = document.getElementById('pkmk-bs-out'); if (!el) return;
    const row = (a, b, c) => '<tr><td style="white-space:normal;min-width:150px"><b>' + a + '</b></td><td class="pkmk-txt">' + b + '</td><td class="pkmk-txt">' + c + '</td></tr>';
    el.innerHTML = '<thead><tr><th>' + T('Marché', 'Market') + '</th><th class="pkmk-txt">' + T('Ce que le site a', 'What the site has') + '</th><th class="pkmk-txt">' + T('Pourquoi il n’est pas dans la pile', 'Why it is not in the stack') + '</th></tr></thead><tbody>' +
      (Z().energy ? '' : row(T('aFRR · énergie activée', 'aFRR · activated energy'), T('Prix PICASSO de la zone (TransnetBW) : collecte en cours.', 'PICASSO prices of the area (TransnetBW): collection under way.'), T('Pas encore de niveaux d’offre calculés pour ces jours.', 'No bid levels computed for these days yet.'))) +
      row(T('Intraday comme marché', 'Intraday as a market'), T('Aucune série de prix intraday gratuite (EPEX : enchère IDA2, indices ID3 et ID1). Les échanges qui ramènent la charge après les appels aFRR sont comptés au prix day-ahead du quart d’heure.', 'No free intraday price series (EPEX: IDA2 auction, ID3 and ID1 indices). The trades that bring the state of charge back after aFRR calls are counted at the quarter-hour’s day-ahead price.'),
        T('Le négoce infrajournalier pour lui-même n’est pas compté, ni l’enchère IDA2 que Modo compte dans son étape 2 : c’est là qu’un bon optimiseur gagne au-delà de l’indice.', 'Intraday trading for its own sake is not counted, nor the IDA2 auction Modo counts in its step 2: that is where a good optimiser earns beyond the index.')) +
      row(T('Écarts (règlement des écarts)', 'Imbalance (settlement)'),
        T('Prix de règlement des écarts au quart d’heure (ENTSO-E, A85) : ', 'Imbalance settlement prices by quarter-hour (ENTSO-E, A85): ') + xl('markets/spot/imbalance', T('Équilibrage', 'Balancing')),
        T('Gagner sur les écarts suppose de prévoir le sens du système : aucune règle simple et honnête.', 'Earning on imbalance means forecasting the system’s direction: no simple, honest rule.')) +
      (st.zone === 'FR' ? row('mFRR', T('Pas de série de prix mFRR sur le site.', 'No mFRR price series on the site.'), T('Pas de donnée.', 'No data.')) : '') + '</tbody>';
  }

  // the benchmark: each published figure against ours over the same months (gross, at the page's availability, no fee)
  function ours(b) {
    const z = S && S.zones && S.zones[b.z]; if (!z) return null;
    const ix = z.days.map((d, i) => [d.slice(0, 7), i]).filter(([m]) => m >= b.p[0] && m <= b.p[1]).map(([, i]) => i);
    if (!ix.length) return null;
    const A = (st.avail == null ? 97 : st.avail) / 100;
    const k = z[b.h], g = key => A * ix.reduce((a, i) => a + Object.keys(k[key]).filter(m => m !== 'wear').reduce((s, m) => s + (k[key][m][i] || 0), 0), 0) / ix.length * 0.365;
    return { r: g('real'), o: g('opt'), n: ix.length, from: z.days[ix[0]], to: z.days[ix[ix.length - 1]] };
  }
  function benchTable() {
    const td = (v, num) => '<td' + (num ? ' class="num"' : ' style="white-space:normal"') + '>' + v + '</td>';
    return '<div class="table-wrap" style="overflow-x:auto;margin:8px 0 10px"><table class="data-table"><thead><tr><th>' + T('Source publiée', 'Published source') + '</th><th>' + T('Zone, durée', 'Zone, duration') + '</th><th>' + T('Période, périmètre', 'Period, scope') + '</th><th class="num">' + T('Publié', 'Published') +
      '</th><th class="num">' + T('Publié sans calage', 'Published, uncalibrated') + '</th><th class="num">' + T('Indice PowerKlock', 'PowerKlock index') + '</th><th class="num">' + T('PowerKlock plafond', 'PowerKlock ceiling') + '</th></tr></thead><tbody>' +
      BENCH.map(b => { const o = ours(b), part = o && (o.from.slice(0, 7) > b.p[0] || o.to.slice(0, 7) < b.p[1]);
        return '<tr>' + td('<a href="' + b.url + '" target="_blank" rel="noopener">' + b.src + '</a> (' + FC[b.fc] + ')') + td((b.z === 'FR' ? 'FR' : 'DE') + ' ' + hTxt(b.h)) + td(b.what[0]) + td(nf(b.v, 0), 1) + td(b.cal ? nf(b.v / b.cal, 0) : '–', 1) +
          td(o ? nf(o.r, 0) + (part ? '*' : '') : '–', 1) + td(o ? nf(o.o, 0) + (part ? '*' : '') : '–', 1) + '</tr>'; }).join('') + '</tbody></table></div>' +
      '<p>' + T('k€ par MW et par an, brut (avant usure, auxiliaires et commission, comme les sources), à la disponibilité choisie plus haut (' + st.avail + ' %), sur les mêmes mois ; * : seulement les mois que la pile couvre (depuis le ', 'k€ per MW per year, gross (before wear, auxiliaries and fee, like the sources), at the availability chosen above (' + st.avail + ' %), over the same months; *: only the months the stack covers (from ') + dmy(Z().first, true) +
      T('). – : période avant le calcul. « Publié sans calage » : Modo multiplie sa simulation par 0,80, calé sur les revenus réalisés britanniques (méthodologie <span translate="no">§5.9</span> : « diviser une valeur publiée par 0,80 donne le revenu non calé ») ; c’est la comparaison juste, puisque l’indice applique sa méthode sans ce facteur. Écarts à 97 % de disponibilité, expliqués et non corrigés : <b>Modo, France</b> : l’indice est à 1 à 2 % au-dessus (2 h et 4 h ; 4 à 5 % à 100 %). Restent : nos mois (janv.-oct. 2026, l’enchère journalière aFRR de RTE commence le 1 janv. 2026) contre nov. 2025-oct. 2026 ; Modo prend le prix de l’énergie aFRR à la profondeur de l’échelle d’offres de RTE et compte l’enchère IDA2, l’énergie FCR et 88 % de rendement, sans tarif de réseau ni facteur de disponibilité à part (nous : règle de prix de l’ISEA, pas d’IDA2, 85 %, TURPE déduit, 97 %). <b>Modo, Allemagne</b> (août-oct. 2026) : 4 à 9 % au-dessus. Modo limite l’énergie aFRR au taux d’activation du système (énergie activée ÷ capacité demandée, Netztransparenz), sans accès libre ici ; la règle de prix de l’ISEA que nous prenons appelle l’offre plus souvent. Modo ne garde l’énergie que dans le sens décharge ; nous suivons la règle officielle (les deux sens), ce qui joue dans l’autre sens. <b>Clean Horizon</b> (France, juil. et août 2026) : 35 et 91 % au-dessus. Depuis sa révision de 2026, l’indice partage les occasions de marché selon la capacité installée moyenne (cannibalisation) au lieu de les donner toutes à chaque batterie ; cette règle n’est pas publiée en détail, nous ne pouvons pas l’appliquer (la section Saturation des réserves montre ce qu’elle recouvre). <b>enervis</b> : 58 % au-dessus ; prévision imparfaite, sans énergie aFRR, méthode non publiée ; nos mois ne couvrent que janv.-juil. 2026. <b>ISEA / enspired</b> (T1 2026) : 25 % au-dessus. L’ISEA partage la batterie par parts fixes (FCR 50 % de la puissance, capacité aFRR un quart de l’énergie, énergie aFRR la moitié du reste) au lieu d’optimiser, puis applique des taux de capture (90 % sur le marché de gros). <b>enspired, réalisé</b> (T1 2026) : le réalisé est 24 % (2 h) et 32 % (1 h) sous l’indice : erreurs de prévision (l’indice décide sur les prix publiés), qualification progressive, saturation de l’aFRR, quand l’indice reste preneur de prix et toujours retenu ; c’est l’ordre de grandeur du facteur 0,80 de Modo. Aucun de ces écarts n’est corrigé après coup.',
        '). –: period before the calculation. « Published, uncalibrated »: Modo multiplies its simulation by 0.80, set on realised British revenues (methodology <span translate="no">§5.9</span>: « dividing a published value by 0.80 gives the uncalibrated revenue »); that is the fair comparison, since the index applies its method without the factor. Gaps at 97 % availability, explained and not corrected: <b>Modo, France</b>: the index is 1 to 2 % above (2 h and 4 h; 4 to 5 % at 100 %). What remains: our months (Jan.-Oct. 2026, RTE’s daily aFRR auction starts on 1 Jan. 2026) against Nov. 2025-Oct. 2026; Modo prices aFRR energy at the depth of RTE’s bid ladder and counts the IDA2 auction, FCR energy and 88 % efficiency, with no grid fee and no separate availability factor (we: ISEA’s price rule, no IDA2, 85 %, TURPE deducted, 97 %). <b>Modo, Germany</b> (Aug.-Oct. 2026): 4 to 9 % above. Modo caps aFRR energy at the system’s activation ratio (energy activated ÷ capacity demanded, Netztransparenz), with no free access here; ISEA’s price rule, which we use, calls the bid more often. Modo keeps energy in the discharge direction only; we follow the official rule (both ways), which works the other way. <b>Clean Horizon</b> (France, July and Aug. 2026): 35 and 91 % above. Since its 2026 revision the index shares market opportunities by the average installed capacity (cannibalisation) instead of giving all of them to every battery; that rule is not published in detail, so we cannot apply it (the Reserve saturation section shows what it covers). <b>enervis</b>: 58 % above; imperfect foresight, no aFRR energy, method not published; our months only cover Jan.-July 2026. <b>ISEA / enspired</b> (Q1 2026): 25 % above. ISEA shares the battery by fixed parts (FCR 50 % of the power, aFRR capacity a quarter of the energy, aFRR energy half of the rest) instead of optimising, then applies capture rates (90 % on the wholesale market). <b>enspired, realised</b> (Q1 2026): realised revenue is 24 % (2 h) and 32 % (1 h) below the index: forecast errors (the index decides on published prices), gradual prequalification, aFRR saturation, while the index stays a price taker always accepted; that is the order of Modo’s 0.80 factor. None of these gaps is corrected afterwards.') + '</p>';
  }

  // the « Méthode » table of the index: each rule, its value for the zone shown and where it comes from
  // (bess_stack.json › method, from scripts/bess_optim.py › PUB / PUB_ZONE)
  const MODO = { FR: 'https://modoenergy.com/benchmarks/methodology/virtual-asset/france', DE_LU: 'https://modoenergy.com/benchmarks/methodology/virtual-asset/germany' };
  const ISEA = 'https://battery-revenue-index-96345f.pages.rwth-aachen.de/methodology/single_markets/afrr/';
  // availability: public guarantee terms and a measured fleet figure
  const AV = { fluence: 'https://info.fluenceenergy.com/hubfs/Smart_Service_Plans_BR-057-02-EN.pdf',
    entergy: 'https://rfp.entergy.com/ENTRFP/SEND/2021ETIRenewablesRFP/Documents/07152021/RFP%20Docs/Appendix%20H%20(OM%20Agreement)%20(Exhibit%20G-2%20-%20Guaranteed%20BESS%20Availability)_final.pdf',
    ercot: 'https://modoenergy.com/research/ercot-battery-energy-storage-systems-availability-revenues-' };
  const CLH = 'https://nordpoolgroup.com/en/services/power-market-data-services/bess-market-clean-horizon-storage-index/';
  function methTable() {
    const M = (S && S.method) || {}, pb = M.pub || {}, fr = st.zone === 'FR', zr = (M.zones || {})[st.zone] || {};
    const a = (u, t) => '<a href="' + u + '" target="_blank" rel="noopener">' + t + '</a>';
    const modo = sec_ => a(MODO[fr ? 'FR' : 'DE_LU'], 'Modo ' + (fr ? 'FR' : 'DE')) + ' <span translate="no">' + sec_ + '</span>';
    const pc = v => nf(v * 100, 0) + ' %';
    const sum = zr.afrr_sum ? ['1', '2', '4'].map(k => pc(zr.afrr_sum[k])).join(' / ') : null;
    const rows = [
      [T('Étapes de décision', 'Decision steps'), T('1) la veille : FCR, capacité aFRR et day-ahead ensemble, sur les prix publiés du jour (prévision parfaite : référence haute, pas une prévision) ; 2) enchère IDA2 : non modélisée (pas de source gratuite) ; 3) énergie aFRR, fenêtres de 2 h', '1) the day before: FCR, aFRR capacity and day-ahead together, on the day’s published prices (perfect foresight: an upper reference, not a forecast); 2) IDA2 auction: not modelled (no free source); 3) aFRR energy, 2-hour windows'), modo('§5.3')],
      [T('Prix de la capacité', 'Capacity price'), fr ? T('prix d’équilibre horaire de RTE (paiement au prix marginal)', 'RTE’s hourly clearing price (pay-as-cleared)') : T('prix moyen des offres retenues (enchère au prix offert), plafonné à ', 'average accepted bid (pay-as-bid auction), capped at ') + nf(zr.afrr_clip || 50, 0) + ' €/MW/h', modo(fr ? '§3.1' : '§5.8')],
      [T('Acceptation des offres de capacité', 'Capacity bids accepted'), T('toujours en entier (preneur de prix)', 'always in full (price taker)'), modo(fr ? '§9' : '§2')],
      ['FCR', T('symétrique, au plus ', 'symmetric, at most ') + pc(pb.fcr_cap || 0.8) + T(' de la puissance', ' of the power'), modo(fr ? '§5.8' : '§5.7') + ' ; ' + a(ISEA.replace('afrr', 'fcr'), 'ISEA') + T(' (préqualification, formule <span translate="no">3.9</span>)', ' (prequalification, formula <span translate="no">3.9</span>)')],
      [T('aFRR hausse + baisse', 'aFRR up + down'), fr ? T('au plus ', 'at most ') + sum + T(' (1 h / 2 h / 4 h), décroissant jusqu’à 0 quand la FCR atteint 160 %', ' (1 h / 2 h / 4 h), falling to 0 when FCR reaches 160 %') : T('pas de plafond commun ; chaque sens ≤ 100 %', 'no combined cap; each direction ≤ 100 %'), modo(fr ? '§5.4.2' : '§3')],
      [T('Énergie gardée par MW tenu', 'Energy kept per MW held'), fr ? T('FCR 15 min ; aFRR 2 h à :00 → 1,25 h à :45 jusqu’au 27 janv. 2026, puis 1,25 h ; dans les deux sens', 'FCR 15 min; aFRR 2 h at :00 → 1.25 h at :45 until 27 Jan. 2026, then 1.25 h; both ways') : T('FCR 30 min ; aFRR 60 min ; dans les deux sens (Modo : sens décharge seulement)', 'FCR 30 min; aFRR 60 min; both ways (Modo: discharge direction only)'), modo('§5.4') + (fr ? '' : T(' ; deux sens : conditions de préqualification, art. 2.7.1 (la règle officielle l’emporte)', '; both ways: prequalification conditions, art. 2.7.1 (the official rule wins)'))],
      [T('Capacité aFRR et énergie', 'aFRR capacity and energy'), T('la capacité seule ne déplace pas la charge ; l’énergie est un produit à part, sans lien avec la capacité gagnée', 'capacity alone does not move the state of charge; energy is a separate product, independent of the capacity won'), modo('§5.6')],
      [T('Prix de l’offre d’énergie aFRR', 'aFRR energy bid price'), T('day-ahead ± ', 'day-ahead ± ') + pc(pb.rel || 0.5) + T(' de sa valeur absolue (l’ISEA prend l’enchère IDA1, sans source gratuite)', ' of its absolute value (ISEA takes the IDA1 auction, no free source)'), a(ISEA, 'ISEA, aFRR Energy')],
      [T('Appel de l’offre d’énergie', 'Energy bid called'), T('quand le prix marginal PICASSO de la zone l’atteint (part des cycles de 4 s), payé ce prix ; volume ≤ cette part × puissance libre après day-ahead et FCR', 'when PICASSO’s marginal price for the area reaches it (share of 4-s cycles), paid that price; volume ≤ that share × power free after day-ahead and FCR'), a(ISEA, 'ISEA') + ' ; ' + modo('§5.6')],
      [T('Prévision dans l’étape 3', 'Foresight in step 3'), T('prix publiés dans la fenêtre de 2 h, moyenne mobile centrée sur 2 h au-delà', 'published prices inside the 2-hour window, centred 2-hour rolling mean beyond'), a(MODO.DE_LU, 'Modo DE') + ' <span translate="no">§5.3.3</span>' + (fr ? T(' (Modo FR prend la profondeur de l’échelle d’offres de RTE, sans source gratuite)', ' (Modo FR uses the depth of RTE’s bid ladder, no free source)') : '')],
      [T('Intraday', 'Intraday'), T('seulement pour ramener la charge, au prix day-ahead du quart d’heure ; ', 'only to bring the state of charge back, at the quarter-hour’s day-ahead price; ') + nf(pb.id_cost || 50, 0) + T(' €/MWh dans l’optimiseur seulement', ' €/MWh in the optimiser only'), a(MODO.FR, 'Modo FR') + ' <span translate="no">§5.3.3</span>'],
      [T('Cycles', 'Cycles'), T('au plus ', 'at most ') + nf(pb.cycles_day || 1.5, 1) + T(' par jour, activation comprise', ' a day, activation included'), modo('§5.5') + ' ; ' + a(CLH, 'Clean Horizon')],
      [T('Rendement aller-retour', 'Round-trip efficiency'), pc(pb.rte || 0.85) + T(' (Modo : 88 %)', ' (Modo: 88 %)'), a(CLH, 'Clean Horizon')],
      [T('État de charge', 'State of charge'), T('50 % à minuit, plage 0-100 %', '50 % at midnight, range 0-100 %'), modo('§5.5')],
      [T('Disponibilité', 'Availability'), nf((P().availability || 0.97) * 100, 0) + T(' % par défaut (95 / 97 / 98 / 100 % réglable plus haut) : la puissance et l’énergie réduites d’autant, revenus et usure aussi ; les auxiliaires tournent toujours', ' % by default (95 / 97 / 98 / 100 % adjustable above): power and energy derated by as much, revenues and wear too; auxiliaries always run'),
        T('mesuré : ', 'measured: ') + a(AV.ercot, T('Modo, batteries de l’ERCOT en 2023', 'Modo, ERCOT batteries in 2023')) + ' 97 % ; ' + T('garanties : ', 'guarantees: ') + a(AV.entergy, T('contrat type d’exploitation Entergy', 'Entergy O&M agreement template')) + ' 98 %, ' + a(AV.fluence, 'Fluence') + T(' 99 % (parc : environ 98 % en 2024) ; ', ' 99 % (fleet: about 98 % in 2024); ') + a(MODO.DE_LU, 'Modo') + ' <span translate="no">§5.9</span> : ' + T('« environ 98 % »', '« ~98 % »')],
      [T('Calage après coup', 'Calibration afterwards'), T('aucun (Modo × 0,80, ISEA « taux de capture » : non appliqués)', 'none (Modo × 0.80, ISEA « capture rates »: not applied)'), T('décision du propriétaire, 12 déc. 2026', 'owner’s decision, 12 Dec. 2026')],
      [T('Tarif de réseau', 'Grid fee'), fr ? T('TURPE 7 HTB, part énergie (Modo : 0 dans son indice)', 'TURPE 7 HTB, energy part (Modo: 0 in its index)') : T('0 : stockage exonéré', '0: storage exempt'), fr ? T('tarif officiel (CRE)', 'official tariff (CRE)') : '§ 118 (6) EnWG'],
    ];
    return '<div class="table-wrap" style="overflow-x:auto;margin:8px 0 10px"><table class="data-table"><thead><tr><th>' + T('Règle de l’indice', 'Index rule') + '</th><th class="pkmk-txt">' + T('Valeur', 'Value') + '</th><th class="pkmk-txt">' + T('Source', 'Source') + '</th></tr></thead><tbody>' +
      rows.map(r => '<tr><td style="white-space:normal;min-width:120px"><b>' + r[0] + '</b></td><td class="pkmk-txt" style="white-space:normal">' + r[1] + '</td><td class="pkmk-txt" style="white-space:normal">' + r[2] + '</td></tr>').join('') + '</tbody></table></div>';
  }

  function method() {
    const el = document.getElementById('pkmk-bs-meth'); if (!el) return;
    const z = Z(), p = Object.assign({}, P(), z.grid ? { grid_withdrawal: z.grid.withdrawal, grid_injection: z.grid.injection } : {}),
      R = Object.assign({}, (S && S.rules) || {}, z.rules || {}), cap = capLine(), sm = z.summary || {}, s2 = sm['2h'] || {}, sens = s2.afrr_h || {};
    const tr = (a, b) => '<tr><td style="white-space:normal">' + a + '</td><td class="num" style="white-space:normal">' + b + '</td></tr>';
    const fh = nf((R.fcr_h || 0.25) * 60, (R.fcr_h || 0.25) * 60 % 1 ? 1 : 0), ah = nf(R.afrr_h || 1, 0);
    const sp = R.simple || { da: 0.5, fcr: 0.25, afrr: 0.25 }, pc = v => nf(v * 100, 0) + ' %', fr = st.zone === 'FR', bids = (z.bids || [0, 50, 100, 200]).join(', ');
    const cyc = k => (sm[k] ? nf(sm[k].cycles_day_real, 2) + ' / ' + nf(sm[k].cycles_day, 2) : '–');
    // the index's version and its changelog (bess_stack.json › index)
    const ver = '<p><b>' + NAME() + '</b>' + T(' : version ', ': version ') + IX().version + T(' du ', ' of ') + dmy(IX().date, true) + T('. Une nouvelle version à chaque règle qui change les chiffres ; tout l’historique est recalculé avec elle.', '. A new version whenever a rule changes the figures; the whole history is recomputed with it.') + '</p>' +
      '<ul>' + (IX().changelog || []).slice().reverse().map(c => '<li><b>' + c.v + '</b>, ' + dmy(c.date, true) + T(' : ', ': ') + (EN ? c.en : c.fr) + '</li>').join('') + '</ul>';
    const fl = SAT && SAT.zones && SAT.zones[st.zone] && SAT.zones[st.zone].fleet;
    el.innerHTML = '<div class="table-wrap" style="overflow-x:auto;margin:8px 0 10px"><table class="data-table"><thead><tr><th>' + T('Hypothèse', 'Assumption') + '</th><th class="num">' + T('Valeur', 'Value') + '</th></tr></thead><tbody>' +
      tr(T('Batterie', 'Battery'), T('1 MW de puissance ; 1 h, 2 h ou 4 h d’énergie', '1 MW of power; 1 h, 2 h or 4 h of energy')) +
      tr(T('Puissance, à chaque quart d’heure (les deux)', 'Power, at every quarter-hour (both)'), T('vente + FCR + aFRR hausse ≤ 1 MW ; achat + FCR + aFRR baisse ≤ 1 MW', 'selling + FCR + aFRR up ≤ 1 MW; buying + FCR + aFRR down ≤ 1 MW')) +
      tr(T('Énergie gardée pour la FCR / l’aFRR (plafond)', 'Energy kept for FCR / aFRR (ceiling)'), fh + T(' min / ', ' min / ') + ah + T(' h de pleine activation, par sens', ' h of full activation, each way')) +
      tr(T('Rendement aller-retour', 'Round-trip efficiency'), nf((p.rte || 0.85) * 100, 0) + ' %') +
      tr(T('Budget de cycles (plafond)', 'Cycle budget (ceiling)'), nf(p.cycles_year || 550, 0) + T(' cycles complets par an (≈ ', ' full cycles a year (≈ ') + nf((p.cycles_year || 550) / 365, 1) + T(' par jour, au plus ', ' a day, at most ') + nf(p.max_cycles_day || 2, 0) + T(' un jour donné)', ' on any day)')) +
      tr(T('Cycles par jour : indice / plafond', 'Cycles a day: index / ceiling'), ['1h', '2h', '4h'].map(k => hTxt(k) + ' : ' + cyc(k)).join(' · ')) +
      tr(T('Usure, par MWh déchargé', 'Wear, per MWh discharged'), nf(p.wear, 0) + ' €/MWh') +
      tr(T('Auxiliaires (réglable)', 'Auxiliaries (adjustable)'), nf(st.aux, 0) + T(' kW par MWh installé, en continu, au prix day-ahead', ' kW per MWh installed, all the time, at the day-ahead price')) +
      tr(T('Commission de l’optimiseur (réglable)', 'Optimiser’s fee (adjustable)'), st.fee + T(' % du revenu brut', ' % of gross revenue')) +
      tr(T('Tarif de réseau, par MWh soutiré', 'Grid fee, per MWh drawn'), fr ? nf(p.grid_withdrawal, 0) + T(' €/MWh (TURPE 7 HTB, part énergie)', ' €/MWh (TURPE 7 HTB, energy part)') : T('0 : stockage exonéré (§ 118 (6) EnWG)', '0: storage exempt (§ 118 (6) EnWG)')) +
      tr(T('Niveaux d’offre d’énergie aFRR (plafond)', 'aFRR energy bid levels (ceiling)'), T('day-ahead ± ', 'day-ahead ± ') + bids + T(' €/MWh, ou jamais appelée', ' €/MWh, or never called')) +
      tr(T('Disponibilité (réglable)', 'Availability (adjustable)'), st.avail + ' %') +
      (fr ? tr(T('Mécanisme de capacité : part certifiée (1 h / 2 h / 4 h)', 'Capacity mechanism: certified share (1 h / 2 h / 4 h)'), ['1h', '2h', '4h'].map(k => nf(KJKH[k] * 100, 0) + ' %').join(' / ') + T(' (0,55 × Kj)', ' (0.55 × Kj)')) : '') +
      '</tbody></table></div>' +
      T(ver + '<p><b>Prévision parfaite à l’étape 1, dite.</b> L’indice décide FCR, capacité aFRR et day-ahead sur les prix publiés du jour, comme la méthode de Modo (<span translate="no">§5.3</span>) : c’est une référence haute de ce qu’une batterie pourrait capter, pas un revenu fondé sur des prévisions : l’indice ne dépend d’aucune règle de prévision. Le plafond en prévision parfaite va plus loin : il connaît aussi les appels aFRR (énergie) de toute la journée.</p>' +
        '<p><b>Disponibilité.</b> ' + nf((P().availability || 0.97) * 100, 0) + ' % par défaut : la puissance et l’énergie disponibles sont réduites d’autant (1 MW × disponibilité, h × disponibilité MWh) ; les programmes étant linéaires, chaque revenu, l’énergie déchargée et l’usure baissent exactement dans la même proportion (vérifié par les tests) ; les auxiliaires tournent toujours. 97 % : la moyenne mesurée des batteries de l’ERCOT en 2023 (Modo), sous les garanties courantes de 98 à 99 % (contrat type Entergy, Fluence) ; Modo, <span translate="no">§5.9</span>, écrit « environ 98 % » sans facteur à part. Ce n’est pas un calage : aucun chiffre publié n’a servi à le choisir.</p>' +
        '<p><b>Benchmarks réalisés et saturation.</b> Les revenus réalisés (portefeuille d’enspired) sont montrés à côté de l’indice, sans facteur appliqué. La saturation compare les batteries en service de 1 MW et plus (France : registre national des installations sur ODRÉ' + (fl && fl.asof ? ', au ' + fl.asof : '') + ' ; Allemagne : Marktstammdatenregister, stockage « Batterie » en service) aux réserves achetées par le gestionnaire de réseau (besoin FCR de la zone dans l’enchère commune + moyenne des capacités aFRR à la hausse et à la baisse, un MW symétrique servant les deux). Une batterie n’est pas forcément qualifiée pour la réserve ; au-delà d’un MW de batteries par MW de réserve, les prix de capacité baissent : l’indice prend les prix publiés tels quels et ne le modélise pas. Les batteries mises hors service ne sont plus au registre : le passé du parc est un minimum.</p>' +
        '<p><b>Méthode de l’indice, règle par règle.</b></p>' + methTable() + '<p><b>Indice BESS PowerKlock (le chiffre principal) : la méthode publiée des benchmarks.</b> Chaque règle du tableau ci-dessus vient d’une méthodologie publiée (Modo Energy pour la France et l’Allemagne, ISEA RWTH / enspired pour le prix de l’offre d’énergie aFRR, Clean Horizon pour le rendement et les cycles) ou d’une règle officielle ; aucun paramètre n’est réglé sur nos résultats ni sur les chiffres publiés, et aucun facteur de calage n’est appliqué après (Modo multiplie sa simulation par 0,80, calé sur la Grande-Bretagne ; l’ISEA applique des « taux de capture » : nous ne le faisons pas). Étape 1, la veille : FCR, capacité aFRR et programme day-ahead sont optimisés ensemble avec les prix du jour connus, comme chez Modo (les trois guichets ferment à 8 h, 9 h et 12 h la veille ; Modo leur donne la connaissance mutuelle des prix). Étape 2, l’enchère intraday IDA2, que Modo compte : pas de source gratuite, non modélisée. Étape 3, l’énergie aFRR, par fenêtres de 2 heures : la batterie offre son énergie au prix day-ahead ± 50 % de sa valeur absolue (règle de l’ISEA) ; elle est appelée quand le prix marginal PICASSO de la zone atteint son offre, pour la part des cycles de 4 secondes où c’est le cas, sur la puissance encore libre après le day-ahead et la FCR (Modo) ; dans la fenêtre les prix publiés sont connus, au-delà leur moyenne mobile centrée sur 2 heures (Modo). Les appels déplacent la charge ; des échanges intraday, au prix day-ahead du quart d’heure (ID3 et ID1 n’ont pas de source gratuite), la ramènent dans les limites que la capacité tenue exige, avec 50 €/MWh comptés dans l’optimiseur seulement (Modo).</p>' +
        '<p><b>Plafond en prévision parfaite.</b> Pour chaque jour et chaque durée, le même programme linéaire (solveur HiGHS) choisit le partage du MW une fois tous les prix du jour connus, appels aFRR compris. Personne ne fait cela : c’est la limite haute. Chaque jour est calculé seul (aucune énergie reportée d’un jour sur l’autre).</p>' +
        '<p><b>Budget de cycles du plafond.</b> Comme une garantie : jour après jour, les cycles utilisés depuis le premier jour ne dépassent jamais le prorata du budget annuel (les cycles non utilisés se reportent, aucun ne s’emprunte), dans la limite de ' + nf(p.max_cycles_day || 2, 0) + ' par jour (l’indice suit la règle de Modo : 1,5 cycle au plus chaque jour). 550 par an, soit environ 1,5 par jour : l’hypothèse de l’indice de Clean Horizon ; les garanties d’intégrateurs vont couramment de 1 à 2 cycles par jour.</p>' +
        '<p><b>Brut et net.</b> Brut : revenus de marché, part énergie du tarif de réseau déduite. Net : brut − usure (' + nf(p.wear, 0) + ' € par MWh déchargé, dans l’objectif du plafond ; compté après coup pour l’indice, la méthode de Modo n’ayant pas de coût d’usure) − auxiliaires (refroidissement, contrôle : de l’ordre de 2 à 4 kW par MWh installé pour des conteneurs à refroidissement liquide ; les essais du PNNL les mesurent à part) − commission de l’optimiseur (partage de revenus : 5 à 15 % couramment cités, les contrats ne sont pas publics ; certains contrats sont un plancher ou un péage, voir le pricer BOA). Non déduits : ' + (fr ? 'la part puissance du tarif de réseau (TURPE 7 HTB 2 : 3,60 €/kW/an en courte utilisation), ' : '') + 'les coûts fixes et la fiscalité.</p>' +
        '<p><b>Règles de réserve (celles du gestionnaire de réseau).</b> À chaque quart d’heure, la batterie garde, par MW vendu, l’énergie d’une pleine activation, pertes comprises. ' + (fr
          ? 'France, règles Services Système fréquence de RTE (délibération CRE 2024-44) : FCR ' + fh + ' minutes dans chaque sens (art. 4.G.2 et 4.L.3.2.4.1) ; aFRR ' + ah + ' heure dans le sens vendu, toute la période programmée du produit horaire (art. 4.H.4.2) ; offres symétriques permises (art. 4.H.4.2.2.1). '
          : 'Allemagne, conditions de préqualification (regelleistung.net, 5 juil. 2024) : FCR ' + fh + ' minutes dans chaque sens (art. 3.1.5) ; aFRR ' + ah + ' heure de la puissance commercialisable par sens (art. 2.7.1). ') +
          'Un optimiseur prudent garde davantage : pour 2 h, plafond net d’usure ' + nf(sens['2'], 0) + ' k€/MW/an avec 2 heures gardées par MW d’aFRR, ' + nf(sens['4'], 0) + ' avec 4 heures.</p>' +
        '<p><b>Énergie d’activation aFRR.</b> Sur PICASSO, les offres d’énergie sont appelées par ordre de prix et toutes payées au prix marginal du cycle de 4 secondes. Une offre à la hausse au prix b est appelée à chaque cycle où le prix marginal de la zone ' + (fr ? 'RTE' : 'allemande') + ' atteint b, et payée ce prix ; à la baisse, la batterie se charge quand le prix descend sous son offre et paie ce prix. Le prix suffit à dire quelles offres sont appelées, sans volume par acteur (fichiers PICASSO de TransnetBW, gratuits).</p>' +
        '<p><b>Prix payés.</b> FCR : prix de règlement ' + (fr ? 'français' : 'allemand') + ' de l’enchère commune (regelleistung.net' + (fr ? ' ; avant le 20 janv. 2026, RTE' : '') + '). Capacité aFRR : ' + (fr ? 'enchère journalière de RTE (Portail Services), un prix par heure et par sens, depuis le 1 janv. 2026' : 'prix moyen des offres retenues (regelleistung.net), par bloc de 4 heures et par sens') + '. La batterie ne déplace pas les prix.</p>' +
        '<p><b>Stratégie simple.</b> ' + pc(sp.da) + ' day-ahead, ' + pc(sp.fcr) + ' FCR, ' + pc(sp.afrr) + ' aFRR dans les deux sens, tous les jours, la part day-ahead programmée prix connus.</p>' +
        (fr ? '<p><b>Mécanisme de capacité.</b> Ligne annuelle, hors pile : puissance certifiée = puissance × 0,55 × Kj (0,33 pour 1 h, 0,58 pour 2 h, 0,86 pour 4 h), soit ' + ['1h', '2h', '4h'].map(k => nf(KJKH[k], 2) + ' pour ' + hTxt(k)).join(', ') + ' (RTE, rapport de paramétrage 2026/2027, tableau 6 ; délibération CRE 2026-43). Batterie neuve : prix d’équilibre ; batterie en service : plafonnée à ' + nf(PPI, 0) + ' €/MW (arrêté du 18 mars 2026). ' + (cap ? 'Dernière enchère : ' + cap.au.name + ' du ' + dmy(cap.au.date, true) + ', ' + cap.au.period + ', ' + nf(cap.au.price, 0) + ' €/MW certifié ; batterie neuve de ' + hTxt(st.h) + ' : ' + nf(cap.rev, 0) + ' €/MW installé. ' + (cap.otc ? 'Garanties ' + cap.year + ' de l’ancien mécanisme, de gré à gré : ' + nf(cap.otc.price, 0) + ' €/MW/an (registre RTE sur ODRÉ). ' : '') : '') + '</p>' : '') +
        '<p><b>Benchmark : comparaison avec les chiffres publiés.</b></p>' + benchTable() +
        '<p><b>Périodes.</b> 30 jours : les 30 derniers jours calculés. Période longue : les 365 derniers jours au plus, depuis le ' + dmy(z.first, true) + '. k€/MW/an = revenu moyen par jour × 365.</p>' +
        '<p><b>Sources.</b> Prix day-ahead : ENTSO-E. FCR : regelleistung.net' + (fr ? ' et RTE. Capacité aFRR et enchères de capacité : RTE, Portail Services. Garanties de capacité : registre RTE sur ODRÉ' : '. Capacité aFRR : regelleistung.net') + '. Énergie aFRR : prix marginaux PICASSO, TransnetBW. Calculs : PowerKlock (scripts/bess_optim.py, scripts/fetch_reserves.py).</p>',
        ver + '<p><b>Perfect foresight at step 1, stated.</b> The index decides FCR, aFRR capacity and day-ahead on the day’s published prices, like Modo’s method (<span translate="no">§5.3</span>): it is an upper reference of what a battery could capture, not a forecast-based revenue: the index depends on no forecast rule. The perfect-foresight ceiling goes further: it also knows the whole day’s aFRR (energy) calls.</p>' +
        '<p><b>Availability.</b> ' + nf((P().availability || 0.97) * 100, 0) + ' % by default: the power and energy available are derated by as much (1 MW × availability, h × availability MWh); the programmes being linear, every revenue, the energy discharged and the wear fall in exactly the same proportion (checked by the tests); auxiliaries always run. 97 %: the measured average of ERCOT batteries in 2023 (Modo), below the usual 98 to 99 % guarantees (Entergy template, Fluence); Modo, <span translate="no">§5.9</span>, writes « ~98 % » with no separate factor. It is not a calibration: no published figure was used to choose it.</p>' +
        '<p><b>Realised benchmarks and saturation.</b> Realised revenues (enspired’s portfolio) are shown beside the index, with no factor applied. Saturation compares batteries in service of 1 MW and above (France: national installations registry on ODRÉ' + (fl && fl.asof ? ', as of ' + fl.asof : '') + '; Germany: Marktstammdatenregister, « Batterie » storage in operation) with the reserves the grid operator buys (the zone’s FCR need in the common auction + the mean of aFRR capacity up and down, one symmetric MW serving both). Not every battery is prequalified for reserves; beyond one MW of batteries per MW of reserve, capacity prices fall: the index takes the published prices as they are and does not model it. Batteries taken out of service leave the registry: the fleet’s past is a lower bound.</p>' +
        '<p><b>Method of the index, rule by rule.</b></p>' + methTable() + '<p><b>PowerKlock BESS Index (the headline figure): the benchmarks’ published method.</b> Every rule of the table above comes from a published methodology (Modo Energy for France and Germany, ISEA RWTH / enspired for the price of the aFRR energy bid, Clean Horizon for efficiency and cycles) or from an official rule; no parameter is tuned on our results or on published figures, and no calibration factor is applied afterwards (Modo multiplies its simulation by 0.80, set on Great Britain; ISEA applies « capture rates »: we do not). Step 1, the day before: FCR, aFRR capacity and the day-ahead programme are optimised together with the day’s prices known, as Modo does (the three gates close at 8:00, 9:00 and 12:00 the day before; Modo gives them full mutual knowledge of prices). Step 2, the IDA2 intraday auction, which Modo counts: no free source, not modelled. Step 3, aFRR energy, in 2-hour windows: the battery bids its energy at the day-ahead price ± 50 % of its absolute value (ISEA’s rule); it is called when PICASSO’s marginal price for the area reaches its bid, for the share of the 4-second cycles in which it does, on the power still free after day-ahead and FCR (Modo); inside the window the published prices are known, beyond it their centred 2-hour rolling mean (Modo). The calls move the state of charge; intraday trades at the quarter-hour’s day-ahead price (ID3 and ID1 have no free source) bring it back within what the capacity held requires, with €50/MWh counted in the optimiser only (Modo).</p>' +
        '<p><b>Perfect-foresight ceiling.</b> For each day and duration, the same linear programme (HiGHS solver) picks the share of the MW once all the day’s prices are known, aFRR calls included. Nobody does this: it is the upper limit. Each day is computed alone (no energy carried over).</p>' +
        '<p><b>The ceiling’s cycle budget.</b> Like a warranty: day after day, the cycles used since the first day never exceed the pro-rata of the yearly budget (unused cycles carry forward, none is borrowed), within ' + nf(p.max_cycles_day || 2, 0) + ' a day (the index follows Modo’s rule: at most 1.5 cycles each day). 550 a year, about 1.5 a day: the assumption of Clean Horizon’s index; integrators’ warranties commonly run from 1 to 2 cycles a day.</p>' +
        '<p><b>Gross and net.</b> Gross: market revenue, energy part of the grid fee deducted. Net: gross − wear (€' + nf(p.wear, 0) + ' per MWh discharged, inside the ceiling’s objective; counted afterwards for the index, Modo’s method having no wear cost) − auxiliaries (cooling, control: about 2 to 4 kW per MWh installed for liquid-cooled containers; PNNL’s tests measure them apart) − the optimiser’s fee (a revenue share: 5 to 15 % commonly quoted, contracts are not public; some contracts are a floor or a toll, see the BOA pricer). Not deducted: ' + (fr ? 'the power part of the grid fee (TURPE 7 HTB 2: €3.60/kW/yr in short use), ' : '') + 'fixed costs and tax.</p>' +
        '<p><b>Reserve rules (the grid operator’s).</b> At every quarter-hour the battery keeps, per MW sold, the energy of a full activation, losses included. ' + (fr
          ? 'France, RTE’s frequency ancillary-services rules (CRE deliberation 2024-44): FCR ' + fh + ' minutes each way (art. 4.G.2 and 4.L.3.2.4.1); aFRR ' + ah + ' hour in the direction sold, the whole programmed period of the hourly product (art. 4.H.4.2); symmetric offers allowed (art. 4.H.4.2.2.1). '
          : 'Germany, prequalification conditions (regelleistung.net, 5 July 2024): FCR ' + fh + ' minutes each way (art. 3.1.5); aFRR ' + ah + ' hour of the marketable power per direction (art. 2.7.1). ') +
          'A cautious optimiser keeps more: for 2 h, the ceiling net of wear is ' + nf(sens['2'], 0) + ' k€/MW/yr with 2 hours kept per MW of aFRR, ' + nf(sens['4'], 0) + ' with 4 hours.</p>' +
        '<p><b>aFRR activation energy.</b> On PICASSO, energy bids are called in price order and all paid the marginal price of the 4-second cycle. An upward bid at price b is called in every cycle in which the marginal price of the ' + (fr ? 'RTE' : 'German') + ' area reaches b, and paid that price; downward, the battery charges when the price falls below its bid and pays that price. The price is enough to say which bids are called, with no volume per provider (TransnetBW’s free PICASSO files).</p>' +
        '<p><b>Prices paid.</b> FCR: ' + (fr ? 'French' : 'German') + ' settlement price of the common auction (regelleistung.net' + (fr ? '; before 20 Jan. 2026, RTE' : '') + '). aFRR capacity: ' + (fr ? 'RTE’s daily auction (Services Portal), one price per hour and direction, since 1 Jan. 2026' : 'average price of the accepted bids (regelleistung.net), per 4-hour block and direction') + '. The battery does not move prices.</p>' +
        '<p><b>Simple strategy.</b> ' + pc(sp.da) + ' day-ahead, ' + pc(sp.fcr) + ' FCR, ' + pc(sp.afrr) + ' aFRR both ways, every day, the day-ahead share scheduled with prices known.</p>' +
        (fr ? '<p><b>Capacity mechanism.</b> A yearly line, outside the stack: certified power = power × 0.55 × Kj (0.33 for 1 h, 0.58 for 2 h, 0.86 for 4 h), i.e. ' + ['1h', '2h', '4h'].map(k => nf(KJKH[k], 2) + ' for ' + hTxt(k)).join(', ') + ' (RTE parameter report 2026/2027, table 6; CRE deliberation 2026-43). New battery: the clearing price; a battery in service: capped at €' + nf(PPI, 0) + '/MW (order of 18 March 2026). ' + (cap ? 'Latest auction: ' + cap.au.name + ' of ' + dmy(cap.au.date, true) + ', ' + cap.au.period + ', €' + nf(cap.au.price, 0) + ' per certified MW; new ' + hTxt(st.h) + ' battery: €' + nf(cap.rev, 0) + ' per installed MW. ' + (cap.otc ? cap.year + ' guarantees of the old mechanism, over the counter: €' + nf(cap.otc.price, 0) + '/MW/yr (RTE registry on ODRÉ). ' : '') : '') + '</p>' : '') +
        '<p><b>Benchmark: comparison with published figures.</b></p>' + benchTable() +
        '<p><b>Periods.</b> 30 days: the last 30 days computed. Long period: the last 365 days at most, from ' + dmy(z.first, true) + '. k€/MW/yr = average revenue per day × 365.</p>' +
        '<p><b>Sources.</b> Day-ahead prices: ENTSO-E. FCR: regelleistung.net' + (fr ? ' and RTE. aFRR capacity and capacity auctions: RTE, Services Portal. Capacity guarantees: RTE registry on ODRÉ' : '. aFRR capacity: regelleistung.net') + '. aFRR energy: PICASSO marginal prices, TransnetBW. Calculations: PowerKlock (scripts/bess_optim.py, scripts/fetch_reserves.py).</p>');
  }

  function draw() {
    if (!Z() || !Z().days || !Z().days.length || !Z()[st.h] || !Z()[st.h].real) { const h = document.getElementById('pkmk-bs-kpis'); if (h) h.innerHTML = '<div class="fuel-note" style="grid-column:1/-1">' + T('Calcul de la pile de revenus indisponible.', 'Revenue stack calculation not available.') + '</div>'; return; }
    const zs = Object.keys(S.zones), zl = document.getElementById('pkmk-bs-zone-l'), zsel = document.getElementById('pkmk-bs-zone');
    if (zl && zs.length > 1) { zl.style.display = ''; zsel.innerHTML = zs.map(k => opt(k, ({ FR: T('France', 'France'), DE_LU: T('Allemagne', 'Germany') })[k] || k, st.zone)).join(''); }
    if (st.aux == null) st.aux = ok(P().aux_kw_mwh) ? P().aux_kw_mwh : 3;
    if (st.avail == null) { st.avail = ok(P().availability) ? Math.round(P().availability * 100) : 97; const av = document.getElementById('pkmk-bs-av'); if (av) av.value = String(st.avail); }
    if (st.fee == null) st.fee = ok(P().fee) ? Math.round(P().fee * 100) : 10;
    const sa = document.getElementById('pkmk-bs-aux'), sf = document.getElementById('pkmk-bs-fee');
    if (sa) sa.innerHTML = [0, 2, 3, 4, 6].map(v => opt(v, v + T(' kW/MWh', ' kW/MWh'), st.aux)).join('');
    if (sf) sf.innerHTML = [0, 5, 10, 15, 20].map(v => opt(v, v + ' %', st.fee)).join('');
    const W = windows();
    fresh(W); kpis(W); table(W); shareChart(W); monthChart(W); allocChart(); dayChart(W); satChart(); outTable(); method();
  }

  PKBeta.mockups['pkmk-bess'] = pg => {
    const h = html(), w = pg.querySelector('.pkmk-wait');
    pg.querySelector('.pr-tabs-bar-filters').innerHTML = h.bar;
    if (w) w.remove();
    pg.insertAdjacentHTML('beforeend', h.body);
    pg.addEventListener('click', e => { const b = e.target.closest('#pkmk-bs-per .pk-gf-btn'); if (!b || !Z()) return;
      st.per = b.dataset.p === '12' ? '12' : '30'; pg.querySelectorAll('#pkmk-bs-per .pk-gf-btn').forEach(x => x.classList.toggle('active', x === b));
      const W = windows(); kpis(W); table(W); shareChart(W); });
    pg.addEventListener('change', e => {
      if (e.target.id === 'pkmk-bs-h') st.h = e.target.value; else if (e.target.id === 'pkmk-bs-av') st.avail = +e.target.value;
      else if (e.target.id === 'pkmk-bs-aux') st.aux = +e.target.value; else if (e.target.id === 'pkmk-bs-fee') st.fee = +e.target.value;
      else if (e.target.id === 'pkmk-bs-zone') { st.zone = e.target.value; st.day = null; }
      else if (e.target.id === 'pkmk-bs-day') { st.day = e.target.value; allocChart(); return; } else return;
      draw(); });
    load().then(draw);
  };
})();

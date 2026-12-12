// ════════════════════════════════════════════════════════════════════
// « Valeur d'une batterie, marché par marché » (#tools/bess-stack, Flexibilité): a page since 11 Dec. 2026 (owner's go,
// with aFRR). Loaded by js/beta-mockups.js the first time the page is opened.
// Everything is computed in the pipeline (scripts/bess_optim.py › build_stack → data/history/bess_stack.json), per
// delivery day and per duration (1 h, 2 h, 4 h), three results for 1 MW:
//   · « réaliste » (the headline, owner 11 Dec. 2026: « fais ce qui te paraît le mieux »): reserve capacity, energy bids
//     and the day-ahead programme decided D-1 on forecasts (mean of the previous days), then paid at the real prices,
//     the state of charge put right on intraday when the real aFRR calls move it;
//   · « plafond théorique »: the same programme once all the day's prices are known (perfect foresight, a ceiling);
//   · « stratégie simple »: the MW shared by a fixed rule all day (50 % day-ahead, 25 % FCR, 25 % aFRR).
// Gross per market from the pipeline; wear (pipeline), auxiliaries and the optimiser's fee (set on the page) give the net.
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
  const st = { per: '30', h: '2h', avail: 95, zone: 'FR', day: null, aux: null, fee: null };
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
  // [from, to] (YYYY-MM), k€/MW/yr, how decided (fc: perfect / imperfect / realised), what it counts. Our figure is
  // computed over the same months when the stack holds them (gross: before wear, auxiliaries and fee, like theirs).
  const BENCH = [
    { src: 'Modo Energy, French BESS benchmark', url: 'https://modoenergy.com/research/french-bess-benchmark-afrr-revenue', z: 'FR', h: '2h', p: ['2025-11', '2026-10'], v: 328, fc: 'sim',
      what: [T('12 mois à oct. 2026 ; aFRR 75 % (capacité ≈ 192)', '12 months to Oct. 2026; aFRR 75 % (capacity ≈ 192)')] },
    { src: 'Modo Energy, French BESS benchmark', url: 'https://modoenergy.com/research/french-bess-benchmark-afrr-revenue', z: 'FR', h: '4h', p: ['2025-11', '2026-10'], v: 417, fc: 'sim',
      what: [T('12 mois à oct. 2026', '12 months to Oct. 2026')] },
    { src: 'Clean Horizon, Battery Profitability Index', url: 'https://www.ess-news.com/2026/09/02/battery-revenues-surge-in-spain-and-poland-as-europe-sees-mixed-results/', z: 'FR', h: '2h', p: ['2026-07', '2026-07'], v: 410, fc: 'sim',
      what: [T('juil. 2026 annualisé ; 1,5 cycle/j, 85 %', 'July 2026 annualised; 1.5 cycles/d, 85 %')] },
    { src: 'Clean Horizon, Battery Profitability Index', url: 'https://www.ess-news.com/2026/09/24/battery-revenues-rise-everywhere-in-europe-other-than-baltics-in-august-2026/', z: 'FR', h: '2h', p: ['2026-08', '2026-08'], v: 294, fc: 'sim',
      what: [T('août 2026 annualisé', 'Aug. 2026 annualised')] },
    { src: 'Modo Energy, ME vBESS DE', url: 'https://modoenergy.com/research/en/germany-bess-revenue-benchmark-me-vbess-de-september-2026-gas-prices-afrr-saturation', z: 'DE_LU', h: '2h', p: ['2026-09', '2026-09'], v: 215, fc: 'sim',
      what: [T('sept. 2026 ; aFRR capacité 54 %, FCR 16 %, DA + ID 30 %', 'Sept. 2026; aFRR capacity 54 %, FCR 16 %, DA + ID 30 %')] },
    { src: 'Modo Energy, ME vBESS DE', url: 'https://modoenergy.com/research/en/germany-bess-benchmark-report-revenues-wind-autumn-drop-ancillary-saturation', z: 'DE_LU', h: '2h', p: ['2026-10', '2026-10'], v: 149, fc: 'sim',
      what: [T('oct. 2026', 'Oct. 2026')] },
    { src: 'Modo Energy, ME vBESS DE', url: 'https://modoenergy.com/research/en/germany-bess-benchmark-revenues-me-vbess-de-august-2026-day-ahead-spreads-gas-prices-wind-solar-production-afrr-fcr-prices', z: 'DE_LU', h: '2h', p: ['2026-08', '2026-08'], v: 191, fc: 'sim',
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
  let S = null, RES = null, ready = null;
  const load = () => ready || (ready = Promise.all([get('history/bess_stack.json'), get('history/reserves_fr.json')]).then(([a, c]) => { S = a; RES = c; }));
  const Z = () => (S && S.zones && (S.zones[st.zone] || S.zones.FR)) || null;
  const P = () => (S && S.params) || {};
  const zoneName = () => ({ FR: T('France', 'France'), DE_LU: T('Allemagne', 'Germany') })[st.zone] || st.zone;
  // the markets, in drawing order; aFRR energy and the intraday corrections only where the zone counts activation
  const MK = () => [['da', T('Day-ahead (arbitrage)', 'Day-ahead (arbitrage)')], ['fcr', T('FCR (capacité)', 'FCR (capacity)')],
    ['up', T('aFRR hausse (capacité)', 'aFRR up (capacity)')], ['down', T('aFRR baisse (capacité)', 'aFRR down (capacity)')]]
    .concat(Z() && Z().energy ? [['en', T('aFRR énergie activée', 'aFRR activated energy')], ['id', T('Corrections infrajournalières', 'Intraday corrections')]] : []);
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
        '<label class="pkmk-f">' + T('Disponibilité', 'Availability') + ' <select class="country-select" id="pkmk-bs-av">' + [90, 95, 100].map(v => opt(v, v + ' %', st.avail)).join('') + '</select></label>' +
        '<label class="pkmk-f">' + T('Auxiliaires', 'Auxiliaries') + ' <select class="country-select" id="pkmk-bs-aux"></select></label>' +
        '<label class="pkmk-f">' + T('Commission', 'Fee') + ' <select class="country-select" id="pkmk-bs-fee"></select></label>' +
        '<span class="updated-badge" id="pkmk-bs-badge"></span>',
      body: '<div class="pkmk-warn" id="pkmk-bs-fresh" style="display:none"></div>' +
      sec('hs-pkmk-bs-rev', '<rect x="2.5" y="7" width="16.5" height="10" rx="2"/><path d="M22 10.5v3"/><path d="M11.5 9.2 9 12.3h3.6L10 15"/>', T('Revenu réaliste et plafond théorique', 'Realistic revenue and theoretical ceiling'),
        T('décidé la veille sur prévisions, payé aux vrais prix ; à côté, le plafond une fois tous les prix connus', 'decided the day before on forecasts, paid at the real prices; beside it, the ceiling once all prices are known'),
        '<div class="kpi-strip fuel-kpis" id="pkmk-bs-kpis"></div>' +
        '<div class="fuel-note" id="pkmk-bs-capnote" data-pk-nofold style="margin:2px 0 12px"></div>' +
        card('pkmk-bs-share', T('Revenu par marché : réaliste, plafond théorique et stratégie simple', 'Revenue by market: realistic, theoretical ceiling and simple strategy'), '', 230, '', 'PowerKlock') +
          '<div class="chart-container fuel-card" style="margin:14px 0 6px"><div class="fuel-card-head"><div><div class="table-title">' + T('Du brut au net, marché par marché', 'From gross to net, market by market') + '</div>' +
            '<div class="fuel-card-sub" id="pkmk-bs-tab-sub"></div></div><span class="source-badge">PowerKlock</span></div>' +
            '<div class="table-wrap" style="overflow-x:auto"><table class="data-table" id="pkmk-bs-tab"></table></div>' +
            '<div class="fuel-note" style="margin-bottom:0">' + T('Brut = revenus de marché (part énergie du tarif de réseau déduite). Net = brut − usure − auxiliaires − commission de l’optimiseur.', 'Gross = market revenue (energy part of the grid fee deducted). Net = gross − wear − auxiliaries − optimiser’s fee.') + '</div></div>') +
      sec('hs-pkmk-bs-months', '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>', T('Mois par mois', 'Month by month'), T('le réaliste empilé par marché, face au plafond théorique', 'the realistic result stacked by market, against the theoretical ceiling'),
        card('pkmk-bs-months', T('Revenu mensuel par marché', 'Monthly revenue by market'), '', 320, '', 'PowerKlock')) +
      sec('hs-pkmk-bs-alloc', '<path d="M3 12h4V6h5v12h5v-8h4"/>', T('Le partage du MW dans la journée', 'The share of the MW through the day'), T('où va la puissance, quart d’heure par quart d’heure, dans le programme du plafond théorique', 'where the power goes, quarter-hour by quarter-hour, in the theoretical ceiling’s schedule'),
        card('pkmk-bs-alloc', T('Puissance engagée par marché', 'Power committed by market'), '', 320, '', 'PowerKlock',
          '<label class="pkmk-f">' + T('Jour', 'Day') + ' <select class="country-select" id="pkmk-bs-day"></select></label>')) +
      sec('hs-pkmk-bs-days', '<path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/>', T('Jour par jour', 'Day by day'), T('les 30 derniers jours : réaliste et plafond théorique', 'the last 30 days: realistic and theoretical ceiling'),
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
      kpi(T('Réaliste, net · ', 'Realistic, net · ') + per, nf(yr(R.net, c.n), 0), u, chg(R.net, O.net, T('vs plafond théorique', 'vs theoretical ceiling')),
        T('décidé la veille sur prévisions · ', 'decided the day before on forecasts · ') + cut(R)) +
      kpi(T('Plafond théorique, net · ', 'Theoretical ceiling, net · ') + per, nf(yr(O.net, c.n), 0), u, chg(O.net, c.S.net, T('vs stratégie simple', 'vs simple strategy')),
        T('tous les prix connus d’avance · ', 'all prices known in advance · ') + cut(O)) +
      MK().map(([m, name]) => kpi(name + T(' · réaliste', ' · realistic'), nf(yr(R[m], c.n), 0), u, cmp(m),
        m === 'id' ? T('remise à niveau de la charge après les appels aFRR', 'state of charge put right after aFRR calls') : share(R[m]) + T(' du brut réaliste', ' of the realistic gross'))).join('') +
      kpi(T('Stratégie simple, net · ', 'Simple strategy, net · ') + per, nf(yr(c.S.net, c.n), 0), u, chg(c.S.net, R.net, T('vs réaliste', 'vs realistic')),
        T('50 % day-ahead, 25 % FCR, 25 % aFRR, tous les jours, prix connus', '50 % day-ahead, 25 % FCR, 25 % aFRR, every day, prices known')) +
      (cap ? kpi(T('Mécanisme de capacité · ', 'Capacity mechanism · ') + cap.au.period, nf(cap.rev / 1000, 1), u,
        (cap.rev > cap.revE ? '▲ ' : '= ') + sg((cap.rev - cap.revE) / 1000, 1) + T(' k€/MW vs batterie existante (plafond ', ' k€/MW vs an existing battery (cap ') + nf(cap.pe / 1000, 0) + T(' k€)', ' k€)'),
        T('batterie neuve, ligne annuelle hors pile · ', 'new battery, yearly line outside the stack · ') + nf(cap.pn / 1000, 1) + T(' k€/MW certifié × ', ' k€ per certified MW × ') + nf(cap.k, 2)) : '');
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
    el.innerHTML = '<thead><tr><th>' + T('Marché', 'Market') + '</th><th class="num">' + T('Réaliste', 'Realistic') + '</th><th class="num">' + T('Plafond théorique', 'Theoretical ceiling') + '</th><th class="num">' + T('Stratégie simple', 'Simple strategy') +
      '</th><th class="num">' + T('Part (réaliste)', 'Share (realistic)') + '</th></tr></thead><tbody>' +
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
    const labels = [T('Réaliste', 'Realistic'), T('Plafond théorique', 'Theoretical ceiling'), T('Stratégie simple', 'Simple strategy')];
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
      line(T('Réaliste, net', 'Realistic, net'), rows.map(r => k(r.R.net)), C.net, []), line(T('Plafond théorique, net', 'Theoretical ceiling, net'), rows.map(r => k(r.O.net)), C.ref, [5, 4])]
      .concat(MK().map(([m, name]) => ({ label: name, data: rows.map(r => k(r.R[m] || 0)), backgroundColor: C[m], borderWidth: 0, stack: 'r', pkKeepColor: true, order: 1 }))) },
      options: _fuelOpts({ scales: { x: Object.assign(_fuelXAxis(), { stacked: true }), y: _fuelAxis(T('k€ par MW et par mois', 'k€ per MW per month'), { stacked: true }) },
        plugins: { legend: legendBottom(), zoom: false, tooltip: { callbacks: {
          label: c => c.dataset.label + T(' : ', ': ') + nf(c.parsed.y, 1) + T(' k€/MW', ' k€/MW'),
          footer: it => { const r = rows[it[0].dataIndex]; return T('Réaliste brut : ', 'Realistic gross: ') + nf(r.R.gross / 1000, 1) + T(' k€/MW · ', ' k€/MW · ') + r.days + T(' jours', ' days'); } } } } }) }, 'bess-stack-months');
    const n = document.getElementById('pkmk-bs-months-sub'), note = document.getElementById('pkmk-bs-months-note');
    if (n) n.textContent = zoneName() + ' · 1 MW / ' + hTxt(st.h) + T(' · k€ par MW et par mois depuis ', ' · k€ per MW per month since ') + my(rows[0].m) + T(' · barres : réaliste brut par marché', ' · bars: realistic gross by market') + (lastFull ? T(' (* jusqu’au ', ' (* up to ') + dmy(W.last) + ')' : '');
    if (note) note.textContent = SRC();
  }
  function dayChart(W) {
    const z = Z(), k = z[st.h], A = st.avail / 100, ix = []; for (let i = W.i30; i < W.n; i++) ix.push(i);
    const ds = ix.map(i => z.days[i]), ceil = i => ['da', 'fcr', 'up', 'down', 'en'].reduce((a, m) => a + (k.opt[m][i] || 0), 0);
    _fuelChart('pkmk-bs-days', { type: 'bar', data: { labels: ds, datasets: [
      { label: T('Plafond théorique, brut', 'Theoretical ceiling, gross'), type: 'line', data: ix.map(i => +(ceil(i) * A).toFixed(1)), borderColor: C.ref, backgroundColor: C.ref, borderWidth: 1.5, borderDash: [5, 4], pointRadius: 2, tension: 0, pkKeepColor: true, order: 0 }]
      .concat(MK().map(([m, name]) => ({ label: name, data: ix.map(i => +((k.real[m][i] || 0) * A).toFixed(1)), backgroundColor: C[m], borderWidth: 0, stack: 'r', pkKeepColor: true, order: 1 }))) },
      options: _fuelOpts({ scales: { x: Object.assign(_fuelDayAxis(ds), { stacked: true }), y: _fuelAxis(T('€ par MW et par jour', '€ per MW per day'), { stacked: true }) },
        plugins: { legend: legendBottom(), zoom: false, tooltip: { callbacks: { title: it => dmy(it[0].label, true), label: c => c.dataset.label + T(' : ', ': ') + nf(c.parsed.y, 0) + T(' €/MW', ' €/MW') } } } }) }, 'bess-stack-days');
    const sub = document.getElementById('pkmk-bs-days-sub'); if (sub) sub.textContent = zoneName() + ' · 1 MW / ' + hTxt(st.h) + T(' · € par MW et par jour, brut : barres réaliste par marché, ligne plafond théorique', ' · € per MW per day, gross: bars realistic by market, line theoretical ceiling');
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
    if (sub) sub.textContent = zoneName() + ' · 1 MW / ' + hTxt(st.h) + ' · ' + dmy(st.day, true) + T(' · plafond théorique, revenu brut du jour : ', ' · theoretical ceiling, gross revenue of the day: ') +
      MK().filter(([m]) => m !== 'id').map(([m, name]) => name.replace(/ \(.*\)/, '') + ' ' + nf(k.opt[m][i], 0)).join(' · ') + T(' €/MW', ' €/MW');
    if (note) note.textContent = SRC();
  }

  function outTable() {
    const el = document.getElementById('pkmk-bs-out'); if (!el) return;
    const row = (a, b, c) => '<tr><td style="white-space:normal;min-width:150px"><b>' + a + '</b></td><td class="pkmk-txt">' + b + '</td><td class="pkmk-txt">' + c + '</td></tr>';
    el.innerHTML = '<thead><tr><th>' + T('Marché', 'Market') + '</th><th class="pkmk-txt">' + T('Ce que le site a', 'What the site has') + '</th><th class="pkmk-txt">' + T('Pourquoi il n’est pas dans la pile', 'Why it is not in the stack') + '</th></tr></thead><tbody>' +
      (Z().energy ? '' : row(T('aFRR · énergie activée', 'aFRR · activated energy'), T('Prix PICASSO de la zone (TransnetBW) : collecte en cours.', 'PICASSO prices of the area (TransnetBW): collection under way.'), T('Pas encore de niveaux d’offre calculés pour ces jours.', 'No bid levels computed for these days yet.'))) +
      row(T('Infrajournalier (intraday) comme marché', 'Intraday as a market'), T('Aucune série de prix infrajournaliers sur le site. Les corrections de l’état de charge après les appels aFRR sont comptées au prix day-ahead ± 5 €/MWh.', 'No intraday price series on the site. The state-of-charge corrections after aFRR calls are counted at the day-ahead price ± €5/MWh.'),
        T('Le négoce infrajournalier pour lui-même (revente d’écarts de prix) n’est pas compté : c’est là qu’un bon optimiseur gagne au-delà du réaliste.', 'Intraday trading for its own sake (price spreads) is not counted: that is where a good optimiser earns beyond the realistic figure.')) +
      row(T('Écarts (règlement des écarts)', 'Imbalance (settlement)'),
        T('Prix de règlement des écarts au quart d’heure (ENTSO-E, A85) : ', 'Imbalance settlement prices by quarter-hour (ENTSO-E, A85): ') + xl('markets/spot/imbalance', T('Équilibrage', 'Balancing')),
        T('Gagner sur les écarts suppose de prévoir le sens du système : aucune règle simple et honnête.', 'Earning on imbalance means forecasting the system’s direction: no simple, honest rule.')) +
      (st.zone === 'FR' ? row('mFRR', T('Pas de série de prix mFRR sur le site.', 'No mFRR price series on the site.'), T('Pas de donnée.', 'No data.')) : '') + '</tbody>';
  }

  // the benchmark: each published figure against ours over the same months (gross, availability 100 %, no fee)
  function ours(b) {
    const z = S && S.zones && S.zones[b.z]; if (!z) return null;
    const ix = z.days.map((d, i) => [d.slice(0, 7), i]).filter(([m]) => m >= b.p[0] && m <= b.p[1]).map(([, i]) => i);
    if (!ix.length) return null;
    const k = z[b.h], g = key => ix.reduce((a, i) => a + Object.keys(k[key]).filter(m => m !== 'wear').reduce((s, m) => s + (k[key][m][i] || 0), 0), 0) / ix.length * 0.365;
    return { r: g('real'), o: g('opt'), n: ix.length, from: z.days[ix[0]], to: z.days[ix[ix.length - 1]] };
  }
  function benchTable() {
    const td = (v, num) => '<td' + (num ? ' class="num"' : ' style="white-space:normal"') + '>' + v + '</td>';
    return '<div class="table-wrap" style="overflow-x:auto;margin:8px 0 10px"><table class="data-table"><thead><tr><th>' + T('Source publiée', 'Published source') + '</th><th>' + T('Zone, durée', 'Zone, duration') + '</th><th>' + T('Période, périmètre', 'Period, scope') + '</th><th class="num">' + T('Publié', 'Published') +
      '</th><th class="num">' + T('PowerKlock réaliste', 'PowerKlock realistic') + '</th><th class="num">' + T('PowerKlock plafond', 'PowerKlock ceiling') + '</th></tr></thead><tbody>' +
      BENCH.map(b => { const o = ours(b), part = o && (o.from.slice(0, 7) > b.p[0] || o.to.slice(0, 7) < b.p[1]);
        return '<tr>' + td('<a href="' + b.url + '" target="_blank" rel="noopener">' + b.src + '</a> (' + FC[b.fc] + ')') + td((b.z === 'FR' ? 'FR' : 'DE') + ' ' + hTxt(b.h)) + td(b.what[0]) + td(nf(b.v, 0), 1) +
          td(o ? nf(o.r, 0) + (part ? '*' : '') : '–', 1) + td(o ? nf(o.o, 0) + (part ? '*' : '') : '–', 1) + '</tr>'; }).join('') + '</tbody></table></div>' +
      '<p>' + T('k€ par MW et par an, brut (avant usure, auxiliaires et commission, comme les sources), disponibilité 100 %, sur les mêmes mois ; * : seulement les mois que la pile couvre (depuis le ', 'k€ per MW per year, gross (before wear, auxiliaries and fee, like the sources), availability 100 %, over the same months; *: only the months the stack covers (from ') + dmy(Z().first, true) +
      T('). – : période avant le calcul. Nos chiffres sont au-dessus de toutes les sources publiées, le réaliste compris. Pourquoi : (1) la capacité aFRR, de loin le premier poste, est prise ici sur le MW entier à la hausse et à la baisse à toutes les heures, toujours retenue, sans effet du parc qui grandit (preneur de prix) ; en Allemagne l’enchère paie chaque offre à son prix (paiement au prix offert) et nous comptons le prix moyen des offres retenues comme si chaque offre l’était, ce qu’un acteur réel n’obtient pas ; (2) l’énergie aFRR : une offre qui ne peut pas être suivie est retirée sans coût, et le plafond voit les pointes à l’avance ; (3) la disponibilité (ici 100 %, quand un actif réel s’arrête) et la qualification progressive des MW. En sens inverse, nous ne comptons ni le négoce infrajournalier pour lui-même ni la mFRR, que plusieurs sources comptent. Les résultats réalisés d’enspired, nets d’indisponibilités et de risques réels, sont le repère le plus dur : notre réaliste les dépasse d’environ un tiers.',
        '). –: period before the calculation. Our figures are above every published source, the realistic one included. Why: (1) aFRR capacity, by far the largest item, is taken here on the whole MW up and down at every hour, always accepted, with no effect of a growing fleet (price taker); in Germany the auction pays each bid its own price (pay-as-bid) and we count the average accepted price as if every bid were accepted, which a real provider does not get; (2) aFRR energy: a call the battery cannot follow is withdrawn at no cost, and the ceiling sees the spikes in advance; (3) availability (100 % here, when a real asset stops) and the gradual prequalification of MW. The other way, we count neither intraday trading for its own sake nor mFRR, which several sources count. enspired’s realised results, net of outages and real risks, are the hardest reference: our realistic figure is about a third above them.') + '</p>';
  }

  function method() {
    const el = document.getElementById('pkmk-bs-meth'); if (!el) return;
    const z = Z(), p = Object.assign({}, P(), z.grid ? { grid_withdrawal: z.grid.withdrawal, grid_injection: z.grid.injection } : {}),
      R = Object.assign({}, (S && S.rules) || {}, z.rules || {}), cap = capLine(), sm = z.summary || {}, s2 = sm['2h'] || {}, sens = s2.afrr_h || {};
    const tr = (a, b) => '<tr><td style="white-space:normal">' + a + '</td><td class="num" style="white-space:normal">' + b + '</td></tr>';
    const fh = nf((R.fcr_h || 0.25) * 60, (R.fcr_h || 0.25) * 60 % 1 ? 1 : 0), ah = nf(R.afrr_h || 1, 0);
    const sp = R.simple || { da: 0.5, fcr: 0.25, afrr: 0.25 }, pc = v => nf(v * 100, 0) + ' %', fr = st.zone === 'FR', bids = (z.bids || [0, 50, 100, 200]).join(', ');
    const cyc = k => (sm[k] ? nf(sm[k].cycles_day_real, 2) + ' / ' + nf(sm[k].cycles_day, 2) : '–');
    el.innerHTML = '<div class="table-wrap" style="overflow-x:auto;margin:8px 0 10px"><table class="data-table"><thead><tr><th>' + T('Hypothèse', 'Assumption') + '</th><th class="num">' + T('Valeur', 'Value') + '</th></tr></thead><tbody>' +
      tr(T('Batterie', 'Battery'), T('1 MW de puissance ; 1 h, 2 h ou 4 h d’énergie', '1 MW of power; 1 h, 2 h or 4 h of energy')) +
      tr(T('Puissance, à chaque quart d’heure', 'Power, at every quarter-hour'), T('vente + FCR + aFRR hausse ≤ 1 MW ; achat + FCR + aFRR baisse ≤ 1 MW', 'selling + FCR + aFRR up ≤ 1 MW; buying + FCR + aFRR down ≤ 1 MW')) +
      tr(T('Énergie gardée pour la FCR / l’aFRR', 'Energy kept for FCR / aFRR'), fh + T(' min / ', ' min / ') + ah + T(' h de pleine activation, par sens', ' h of full activation, each way')) +
      tr(T('Rendement aller-retour', 'Round-trip efficiency'), nf((p.rte || 0.85) * 100, 0) + ' %') +
      tr(T('Budget de cycles', 'Cycle budget'), nf(p.cycles_year || 550, 0) + T(' cycles complets par an (≈ ', ' full cycles a year (≈ ') + nf((p.cycles_year || 550) / 365, 1) + T(' par jour, au plus ', ' a day, at most ') + nf(p.max_cycles_day || 2, 0) + T(' un jour donné)', ' on any day)')) +
      tr(T('Cycles par jour : réaliste / plafond', 'Cycles a day: realistic / ceiling'), ['1h', '2h', '4h'].map(k => hTxt(k) + ' : ' + cyc(k)).join(' · ')) +
      tr(T('Usure, par MWh déchargé', 'Wear, per MWh discharged'), nf(p.wear, 0) + ' €/MWh') +
      tr(T('Auxiliaires (réglable)', 'Auxiliaries (adjustable)'), nf(st.aux, 0) + T(' kW par MWh installé, en continu, au prix day-ahead', ' kW per MWh installed, all the time, at the day-ahead price')) +
      tr(T('Commission de l’optimiseur (réglable)', 'Optimiser’s fee (adjustable)'), st.fee + T(' % du revenu brut', ' % of gross revenue')) +
      tr(T('Tarif de réseau, par MWh soutiré', 'Grid fee, per MWh drawn'), fr ? nf(p.grid_withdrawal, 0) + T(' €/MWh (TURPE 7 HTB, part énergie)', ' €/MWh (TURPE 7 HTB, energy part)') : T('0 : stockage exonéré (§ 118 (6) EnWG)', '0: storage exempt (§ 118 (6) EnWG)')) +
      tr(T('Niveaux d’offre d’énergie aFRR', 'aFRR energy bid levels'), T('day-ahead ± ', 'day-ahead ± ') + bids + T(' €/MWh, ou jamais appelée', ' €/MWh, or never called')) +
      tr(T('Disponibilité (réglable)', 'Availability (adjustable)'), st.avail + ' %') +
      (fr ? tr(T('Mécanisme de capacité : part certifiée (1 h / 2 h / 4 h)', 'Capacity mechanism: certified share (1 h / 2 h / 4 h)'), ['1h', '2h', '4h'].map(k => nf(KJKH[k] * 100, 0) + ' %').join(' / ') + T(' (0,55 × Kj)', ' (0.55 × Kj)')) : '') +
      '</tbody></table></div>' +
      T('<p><b>Réaliste (le chiffre principal).</b> Chaque jour de livraison J est décidé la veille avec ce qui est connu alors : les prévisions sont la moyenne des 7 jours précédents, quart d’heure par quart d’heure ou période par période (prix day-ahead, prix FCR par bloc et prix de capacité aFRR de J-1 à J-7, tous publiés le matin de J-1 ; pour l’énergie aFRR, la part appelée de chaque niveau d’offre et son prix, de J-2 à J-8, car J-1 n’est pas fini). Le même programme linéaire que le plafond, lancé sur ces prévisions, fixe les MW en FCR, en aFRR hausse et baisse, leur partage entre niveaux d’offre d’énergie (en demandant à chaque MWh appelé 30 €/MWh de plus que sa prévision : un appel n’est jamais là où on l’attend et se corrige ensuite) et le programme day-ahead. Le jour J, tout est payé aux vrais prix : capacité au prix d’équilibre (preneur de prix), programme day-ahead au vrai prix, énergie aFRR comme les vrais prix PICASSO l’appellent (les offres sont posées contre le vrai prix day-ahead, publié avant le guichet de l’énergie). Les vrais appels déplacent la charge : la batterie la remet d’aplomb avec le moins d’énergie possible, achetée ou vendue en infrajournalier au prix day-ahead ± 5 €/MWh, choisie sans regarder les prix et le plus tard possible (elle réagit, elle ne devine pas) ; un appel qu’elle ne peut pas suivre (vide, pleine, plus de puissance libre) voit son offre retirée à temps et n’est pas payé.</p>' +
        '<p><b>Plafond théorique.</b> Pour chaque jour et chaque durée, le même programme linéaire (solveur HiGHS) choisit le partage du MW une fois tous les prix du jour connus, appels aFRR compris. Personne ne fait cela : c’est la limite haute. Chaque jour est calculé seul (aucune énergie reportée d’un jour sur l’autre).</p>' +
        '<p><b>Budget de cycles.</b> Comme une garantie : jour après jour, les cycles utilisés depuis le premier jour ne dépassent jamais le prorata du budget annuel (les cycles non utilisés se reportent, aucun ne s’emprunte), dans la limite de ' + nf(p.max_cycles_day || 2, 0) + ' par jour ; le réaliste et le plafond tiennent chacun leur compte. 550 par an, soit environ 1,5 par jour : l’hypothèse de l’indice de Clean Horizon ; les garanties d’intégrateurs vont couramment de 1 à 2 cycles par jour.</p>' +
        '<p><b>Brut et net.</b> Brut : revenus de marché, part énergie du tarif de réseau déduite. Net : brut − usure (' + nf(p.wear, 0) + ' € par MWh déchargé, dans l’objectif du programme) − auxiliaires (refroidissement, contrôle : de l’ordre de 2 à 4 kW par MWh installé pour des conteneurs à refroidissement liquide ; les essais du PNNL les mesurent à part) − commission de l’optimiseur (partage de revenus : 5 à 15 % couramment cités, les contrats ne sont pas publics ; certains contrats sont un plancher ou un péage, voir le pricer BOA). Non déduits : ' + (fr ? 'la part puissance du tarif de réseau (TURPE 7 HTB 2 : 3,60 €/kW/an en courte utilisation), ' : '') + 'les coûts fixes et la fiscalité.</p>' +
        '<p><b>Règles de réserve (celles du gestionnaire de réseau).</b> À chaque quart d’heure, la batterie garde, par MW vendu, l’énergie d’une pleine activation, pertes comprises. ' + (fr
          ? 'France, règles Services Système fréquence de RTE (délibération CRE 2024-44) : FCR ' + fh + ' minutes dans chaque sens (art. 4.G.2 et 4.L.3.2.4.1) ; aFRR ' + ah + ' heure dans le sens vendu, toute la période programmée du produit horaire (art. 4.H.4.2) ; offres symétriques permises (art. 4.H.4.2.2.1). '
          : 'Allemagne, conditions de préqualification (regelleistung.net, 5 juil. 2024) : FCR ' + fh + ' minutes dans chaque sens (art. 3.1.5) ; aFRR ' + ah + ' heure de la puissance commercialisable par sens (art. 2.7.1). ') +
          'Un optimiseur prudent garde davantage : pour 2 h, plafond net d’usure ' + nf(sens['2'], 0) + ' k€/MW/an avec 2 heures gardées par MW d’aFRR, ' + nf(sens['4'], 0) + ' avec 4 heures.</p>' +
        '<p><b>Énergie d’activation aFRR.</b> Sur PICASSO, les offres d’énergie sont appelées par ordre de prix et toutes payées au prix marginal du cycle de 4 secondes. Une offre à la hausse au prix b est appelée à chaque cycle où le prix marginal de la zone ' + (fr ? 'RTE' : 'allemande') + ' atteint b, et payée ce prix ; à la baisse, la batterie se charge quand le prix descend sous son offre et paie ce prix. Le prix suffit à dire quelles offres sont appelées, sans volume par acteur (fichiers PICASSO de TransnetBW, gratuits).</p>' +
        '<p><b>Prix payés.</b> FCR : prix de règlement ' + (fr ? 'français' : 'allemand') + ' de l’enchère commune (regelleistung.net' + (fr ? ' ; avant le 20 janv. 2026, RTE' : '') + '). Capacité aFRR : ' + (fr ? 'enchère journalière de RTE (Portail Services), un prix par heure et par sens, depuis le 1 janv. 2026' : 'prix moyen des offres retenues (regelleistung.net), par bloc de 4 heures et par sens') + '. La batterie ne déplace pas les prix.</p>' +
        '<p><b>Stratégie simple.</b> ' + pc(sp.da) + ' day-ahead, ' + pc(sp.fcr) + ' FCR, ' + pc(sp.afrr) + ' aFRR dans les deux sens, tous les jours, la part day-ahead programmée prix connus.</p>' +
        (fr ? '<p><b>Mécanisme de capacité.</b> Ligne annuelle, hors pile : puissance certifiée = puissance × 0,55 × Kj (0,33 pour 1 h, 0,58 pour 2 h, 0,86 pour 4 h), soit ' + ['1h', '2h', '4h'].map(k => nf(KJKH[k], 2) + ' pour ' + hTxt(k)).join(', ') + ' (RTE, rapport de paramétrage 2026/2027, tableau 6 ; délibération CRE 2026-43). Batterie neuve : prix d’équilibre ; batterie en service : plafonnée à ' + nf(PPI, 0) + ' €/MW (arrêté du 18 mars 2026). ' + (cap ? 'Dernière enchère : ' + cap.au.name + ' du ' + dmy(cap.au.date, true) + ', ' + cap.au.period + ', ' + nf(cap.au.price, 0) + ' €/MW certifié ; batterie neuve de ' + hTxt(st.h) + ' : ' + nf(cap.rev, 0) + ' €/MW installé. ' + (cap.otc ? 'Garanties ' + cap.year + ' de l’ancien mécanisme, de gré à gré : ' + nf(cap.otc.price, 0) + ' €/MW/an (registre RTE sur ODRÉ). ' : '') : '') + '</p>' : '') +
        '<p><b>Comparaison avec les chiffres publiés.</b></p>' + benchTable() +
        '<p><b>Périodes.</b> 30 jours : les 30 derniers jours calculés. Période longue : les 365 derniers jours au plus, depuis le ' + dmy(z.first, true) + '. k€/MW/an = revenu moyen par jour × 365.</p>' +
        '<p><b>Sources.</b> Prix day-ahead : ENTSO-E. FCR : regelleistung.net' + (fr ? ' et RTE. Capacité aFRR et enchères de capacité : RTE, Portail Services. Garanties de capacité : registre RTE sur ODRÉ' : '. Capacité aFRR : regelleistung.net') + '. Énergie aFRR : prix marginaux PICASSO, TransnetBW. Calculs : PowerKlock (scripts/bess_optim.py, scripts/fetch_reserves.py).</p>',
        '<p><b>Realistic (the headline figure).</b> Each delivery day D is decided the day before with what is known then: the forecasts are the mean of the 7 previous days, quarter-hour by quarter-hour or period by period (day-ahead prices, FCR block prices and aFRR capacity prices of D-1 to D-7, all published on the morning of D-1; for aFRR energy, the share of each bid level called and its price, D-2 to D-8, since D-1 is not over). The same linear programme as the ceiling, run on these forecasts, sets the MW in FCR, in aFRR up and down, their split between energy bid levels (asking every MWh called to earn €30/MWh more than its forecast: a call is never where it is expected and is corrected afterwards) and the day-ahead programme. On day D everything is paid at the real prices: capacity at the clearing price (price taker), the day-ahead programme at the real price, aFRR energy as the real PICASSO prices call it (bids are set against the real day-ahead price, published before the energy gate). The real calls move the state of charge: the battery puts it right with as little energy as possible, bought or sold on intraday at the day-ahead price ± €5/MWh, chosen without looking at prices and as late as possible (it reacts, it does not guess); a call it cannot follow (empty, full, no free power) has its bid taken back in time and is not paid.</p>' +
        '<p><b>Theoretical ceiling.</b> For each day and duration, the same linear programme (HiGHS solver) picks the share of the MW once all the day’s prices are known, aFRR calls included. Nobody does this: it is the upper limit. Each day is computed alone (no energy carried over).</p>' +
        '<p><b>Cycle budget.</b> Like a warranty: day after day, the cycles used since the first day never exceed the pro-rata of the yearly budget (unused cycles carry forward, none is borrowed), within ' + nf(p.max_cycles_day || 2, 0) + ' a day; the realistic battery and the ceiling each keep their own count. 550 a year, about 1.5 a day: the assumption of Clean Horizon’s index; integrators’ warranties commonly run from 1 to 2 cycles a day.</p>' +
        '<p><b>Gross and net.</b> Gross: market revenue, energy part of the grid fee deducted. Net: gross − wear (€' + nf(p.wear, 0) + ' per MWh discharged, inside the programme’s objective) − auxiliaries (cooling, control: about 2 to 4 kW per MWh installed for liquid-cooled containers; PNNL’s tests measure them apart) − the optimiser’s fee (a revenue share: 5 to 15 % commonly quoted, contracts are not public; some contracts are a floor or a toll, see the BOA pricer). Not deducted: ' + (fr ? 'the power part of the grid fee (TURPE 7 HTB 2: €3.60/kW/yr in short use), ' : '') + 'fixed costs and tax.</p>' +
        '<p><b>Reserve rules (the grid operator’s).</b> At every quarter-hour the battery keeps, per MW sold, the energy of a full activation, losses included. ' + (fr
          ? 'France, RTE’s frequency ancillary-services rules (CRE deliberation 2024-44): FCR ' + fh + ' minutes each way (art. 4.G.2 and 4.L.3.2.4.1); aFRR ' + ah + ' hour in the direction sold, the whole programmed period of the hourly product (art. 4.H.4.2); symmetric offers allowed (art. 4.H.4.2.2.1). '
          : 'Germany, prequalification conditions (regelleistung.net, 5 July 2024): FCR ' + fh + ' minutes each way (art. 3.1.5); aFRR ' + ah + ' hour of the marketable power per direction (art. 2.7.1). ') +
          'A cautious optimiser keeps more: for 2 h, the ceiling net of wear is ' + nf(sens['2'], 0) + ' k€/MW/yr with 2 hours kept per MW of aFRR, ' + nf(sens['4'], 0) + ' with 4 hours.</p>' +
        '<p><b>aFRR activation energy.</b> On PICASSO, energy bids are called in price order and all paid the marginal price of the 4-second cycle. An upward bid at price b is called in every cycle in which the marginal price of the ' + (fr ? 'RTE' : 'German') + ' area reaches b, and paid that price; downward, the battery charges when the price falls below its bid and pays that price. The price is enough to say which bids are called, with no volume per provider (TransnetBW’s free PICASSO files).</p>' +
        '<p><b>Prices paid.</b> FCR: ' + (fr ? 'French' : 'German') + ' settlement price of the common auction (regelleistung.net' + (fr ? '; before 20 Jan. 2026, RTE' : '') + '). aFRR capacity: ' + (fr ? 'RTE’s daily auction (Services Portal), one price per hour and direction, since 1 Jan. 2026' : 'average price of the accepted bids (regelleistung.net), per 4-hour block and direction') + '. The battery does not move prices.</p>' +
        '<p><b>Simple strategy.</b> ' + pc(sp.da) + ' day-ahead, ' + pc(sp.fcr) + ' FCR, ' + pc(sp.afrr) + ' aFRR both ways, every day, the day-ahead share scheduled with prices known.</p>' +
        (fr ? '<p><b>Capacity mechanism.</b> A yearly line, outside the stack: certified power = power × 0.55 × Kj (0.33 for 1 h, 0.58 for 2 h, 0.86 for 4 h), i.e. ' + ['1h', '2h', '4h'].map(k => nf(KJKH[k], 2) + ' for ' + hTxt(k)).join(', ') + ' (RTE parameter report 2026/2027, table 6; CRE deliberation 2026-43). New battery: the clearing price; a battery in service: capped at €' + nf(PPI, 0) + '/MW (order of 18 March 2026). ' + (cap ? 'Latest auction: ' + cap.au.name + ' of ' + dmy(cap.au.date, true) + ', ' + cap.au.period + ', €' + nf(cap.au.price, 0) + ' per certified MW; new ' + hTxt(st.h) + ' battery: €' + nf(cap.rev, 0) + ' per installed MW. ' + (cap.otc ? cap.year + ' guarantees of the old mechanism, over the counter: €' + nf(cap.otc.price, 0) + '/MW/yr (RTE registry on ODRÉ). ' : '') : '') + '</p>' : '') +
        '<p><b>Comparison with published figures.</b></p>' + benchTable() +
        '<p><b>Periods.</b> 30 days: the last 30 days computed. Long period: the last 365 days at most, from ' + dmy(z.first, true) + '. k€/MW/yr = average revenue per day × 365.</p>' +
        '<p><b>Sources.</b> Day-ahead prices: ENTSO-E. FCR: regelleistung.net' + (fr ? ' and RTE. aFRR capacity and capacity auctions: RTE, Services Portal. Capacity guarantees: RTE registry on ODRÉ' : '. aFRR capacity: regelleistung.net') + '. aFRR energy: PICASSO marginal prices, TransnetBW. Calculations: PowerKlock (scripts/bess_optim.py, scripts/fetch_reserves.py).</p>');
  }

  function draw() {
    if (!Z() || !Z().days || !Z().days.length || !Z()[st.h] || !Z()[st.h].real) { const h = document.getElementById('pkmk-bs-kpis'); if (h) h.innerHTML = '<div class="fuel-note" style="grid-column:1/-1">' + T('Calcul de la pile de revenus indisponible.', 'Revenue stack calculation not available.') + '</div>'; return; }
    const zs = Object.keys(S.zones), zl = document.getElementById('pkmk-bs-zone-l'), zsel = document.getElementById('pkmk-bs-zone');
    if (zl && zs.length > 1) { zl.style.display = ''; zsel.innerHTML = zs.map(k => opt(k, ({ FR: T('France', 'France'), DE_LU: T('Allemagne', 'Germany') })[k] || k, st.zone)).join(''); }
    if (st.aux == null) st.aux = ok(P().aux_kw_mwh) ? P().aux_kw_mwh : 3;
    if (st.fee == null) st.fee = ok(P().fee) ? Math.round(P().fee * 100) : 10;
    const sa = document.getElementById('pkmk-bs-aux'), sf = document.getElementById('pkmk-bs-fee');
    if (sa) sa.innerHTML = [0, 2, 3, 4, 6].map(v => opt(v, v + T(' kW/MWh', ' kW/MWh'), st.aux)).join('');
    if (sf) sf.innerHTML = [0, 5, 10, 15, 20].map(v => opt(v, v + ' %', st.fee)).join('');
    const W = windows();
    fresh(W); kpis(W); table(W); shareChart(W); monthChart(W); allocChart(); dayChart(W); outTable(); method();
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

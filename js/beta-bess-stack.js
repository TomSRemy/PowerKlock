// ════════════════════════════════════════════════════════════════════
// « Valeur d'une batterie, marché par marché » (#tools/bess-stack, Flexibilité): a page since 11 Dec. 2026 (owner's go,
// with aFRR); « Optimal ex post » as the headline since 11 Dec. 2026 (owner). Loaded by js/beta-mockups.js the first
// time the page is opened.
// Everything is computed in the pipeline (scripts/bess_optim.py › build_stack → data/history/bess_stack.json), one
// linear programme per delivery day with the day's published prices known (a ceiling, perfect foresight): the MW of
// a 1 h, 2 h or 4 h battery is shared, period by period, between FCR, aFRR capacity upward, aFRR capacity downward
// and day-ahead arbitrage. Beside it, the « stratégie simple »: the MW shared by a fixed rule all day (50 % day-ahead,
// 25 % FCR, 25 % aFRR), under the same rules; the gap between the two is the value of optimisation.
//   · the capacity mechanism stays a yearly line outside the stack (data/history/reserves_fr.json › capacity);
//   · aFRR activation energy is in the stack only for a zone whose file says `energy` (volumes and prices published);
//   · imbalance and intraday: listed with what the site has, not added.
// This script only sums the pipeline's daily figures over the chosen period and draws them.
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
  // a change with its arrow, in % (js/kpi-tone.js colours it: a rise red, a fall green, grey under 0.5 %)
  const chg = (a, b, vs) => ok(a) && ok(b) && b ? (Math.abs(a / b - 1) < 0.005 ? '= ' : a > b ? '▲ ' : '▼ ') + sg((a / b - 1) * 100, 1) + ' % ' + vs : '';
  const dmy = (iso, y) => iso ? new Date(iso.slice(0, 10) + 'T12:00:00Z').toLocaleDateString(LOC, Object.assign({ day: 'numeric', month: 'short', timeZone: 'UTC' }, y ? { year: 'numeric' } : {})) : '';
  const my = ym => new Date(ym + '-15T12:00:00Z').toLocaleDateString(LOC, { month: 'short', year: '2-digit', timeZone: 'UTC' });
  const BASE = () => (typeof DATA_BASE !== 'undefined' && DATA_BASE ? DATA_BASE : 'data/');
  const get = p => fetch(BASE() + p, { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
  const C = { da: '#4AA3E0', fcr: '#F2A65A', up: '#A78BFA', down: '#5EC8B0', en: '#E879A6', ref: '#B8C9D9' };
  const st = { per: '30', h: '2h', avail: 95, zone: 'FR', day: null };
  // certified share by duration in the new capacity mechanism (from PL 2026-2027): battery coefficient 0.55 (standard
  // method) × daily stock coefficient Kj (1 h 0.33, 2 h 0.58, 4 h 0.86): RTE, rapport de paramétrage PL 2026/2027,
  // table 6 (1 h 0.18, 2 h 0.32), CRE deliberation 2026-43. Same values as js/bess.js KJKH.
  const KJKH = { '1h': 0.18, '2h': 0.32, '4h': 0.47 };
  // existing capacities are paid at most the intermediate price cap (PPI, arrêté of 18 March 2026), new ones the clearing
  // price (RTE auction report PL 2026-2027, 3.2.2 and 5.1)
  const PPI = 15000;
  const nodot = t => String(t).replace(/\.$/, '');   // « 9 déc. » before a full stop
  const hTxt = k => k.replace('h', ' h');

  const chev = '<svg class="hist-section-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>';
  const ico = d => '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
  const sec = (id, icon, title, meta, body) => '<div class="hist-section hist-section-strong" id="' + id + '"><div class="hist-section-header open" onclick="toggleStrongSection(\'' + id + '\')">' +
    '<div class="hist-section-title">' + ico(icon) + title + '<span class="pk-hs-meta">' + meta + '</span></div>' + chev + '</div><div class="hist-section-body open" id="hs-body-' + id.slice(3) + '">' + body + '</div></div>';
  const kpi = (l, v, u, c, meta) => '<div class="kpi-card"><div class="kpi-label">' + l + '</div><div class="kpi-value">' + v + '<span class="kpi-unit">' + u + '</span></div><div class="kpi-chg">' + (c || '') + '</div>' + (meta ? '<div class="kpi-meta">' + meta + '</div>' : '') + '</div>';
  const card = (cid, title, sub, h, note, src, head) => '<div class="chart-container fuel-card" style="margin-bottom:6px"><div class="fuel-card-head"><div><div class="table-title">' + title + '</div>' +
    '<div class="fuel-card-sub" id="' + cid + '-sub">' + sub + '</div></div>' + (head || '') + '<span class="source-badge">' + src + '</span></div>' +
    '<div style="position:relative;height:' + h + 'px"><canvas id="' + cid + '"></canvas></div><div class="fuel-note" style="margin-bottom:0" id="' + cid + '-note">' + note + '</div></div>';
  const opt = (v, l, cur) => '<option value="' + v + '"' + (String(v) === String(cur) ? ' selected' : '') + '>' + l + '</option>';
  const xl = (route, label) => '<a href="#' + route + '" data-route="' + route + '">' + label + ' ›</a>';

  // ── data: the pipeline's stack (bess_stack.json) and the capacity mechanism (reserves_fr.json) ──
  let S = null, RES = null, ready = null;
  const load = () => ready || (ready = Promise.all([get('history/bess_stack.json'), get('history/reserves_fr.json')]).then(([a, c]) => { S = a; RES = c; }));
  const Z = () => (S && S.zones && (S.zones[st.zone] || S.zones.FR)) || null;
  const zoneName = () => ({ FR: T('France', 'France'), DE_LU: T('Allemagne', 'Germany') })[st.zone] || st.zone;
  // the markets of the stack, in drawing order; aFRR energy only where the zone's file counts it
  const MK = () => [['da', T('Day-ahead (arbitrage)', 'Day-ahead (arbitrage)')], ['fcr', T('FCR (capacité)', 'FCR (capacity)')],
    ['up', T('aFRR hausse (capacité)', 'aFRR up (capacity)')], ['down', T('aFRR baisse (capacité)', 'aFRR down (capacity)')]]
    .concat(Z() && Z().energy ? [['en', T('aFRR énergie activée', 'aFRR activated energy')]] : []);
  const SRC = () => st.zone === 'DE_LU'
    ? T('Source : PowerKlock (calcul) · ENTSO-E · regelleistung.net · TransnetBW.', 'Source: PowerKlock (calculation) · ENTSO-E · regelleistung.net · TransnetBW.')
    : T('Source : PowerKlock (calcul) · ENTSO-E · regelleistung.net · RTE.', 'Source: PowerKlock (calculation) · ENTSO-E · regelleistung.net · RTE.');
  // sums of the pipeline's daily figures over the days [i0, i1[, € per MW, availability applied
  function sum(i0, i1) {
    const z = Z(), k = z[st.h], A = st.avail / 100, o = { n: Math.max(0, i1 - i0), tot: 0, simple: 0, s: {} };
    MK().forEach(([m]) => { let v = 0; for (let i = i0; i < i1; i++) v += k.opt[m][i] || 0; o[m] = v * A; o.tot += o[m]; });
    Object.keys(k.simple).forEach(m => { let v = 0; for (let i = i0; i < i1; i++) v += k.simple[m][i] || 0; o.s[m] = v * A; o.simple += v * A; });
    return o;
  }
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
        '<span class="updated-badge" id="pkmk-bs-badge"></span>',
      body: '<div class="pkmk-warn" id="pkmk-bs-fresh" style="display:none"></div>' +
      sec('hs-pkmk-bs-rev', '<rect x="2.5" y="7" width="16.5" height="10" rx="2"/><path d="M22 10.5v3"/><path d="M11.5 9.2 9 12.3h3.6L10 15"/>', T('Optimal ex post', 'Ex-post optimum'),
        T('le plafond : chaque jour, le meilleur partage du MW une fois tous les prix connus, face à une stratégie simple', 'the ceiling: each day, the best share of the MW once all prices are known, against a simple strategy'),
        '<div class="kpi-strip fuel-kpis" id="pkmk-bs-kpis"></div>' +
        '<div class="fuel-note" id="pkmk-bs-capnote" data-pk-nofold style="margin:2px 0 12px"></div>' +
        card('pkmk-bs-share', T('Revenu par marché : optimal ex post et stratégie simple', 'Revenue by market: ex-post optimum and simple strategy'), '', 190, '', 'PowerKlock') +
          '<div class="chart-container fuel-card" style="margin:14px 0 6px"><div class="fuel-card-head"><div><div class="table-title">' + T('Le détail par marché', 'The detail by market') + '</div>' +
            '<div class="fuel-card-sub" id="pkmk-bs-tab-sub"></div></div><span class="source-badge">PowerKlock</span></div>' +
            '<div class="table-wrap" style="overflow-x:auto"><table class="data-table" id="pkmk-bs-tab"></table></div>' +
            '<div class="fuel-note" style="margin-bottom:0">' + T('Écart = ce que l’optimisation ajoute à la stratégie simple, les prix étant tous connus.', 'Gap = what optimisation adds to the simple strategy, all prices being known.') + '</div></div>') +
      sec('hs-pkmk-bs-months', '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>', T('Mois par mois', 'Month by month'), T('l’optimal ex post empilé par marché, face à la stratégie simple', 'the ex-post optimum stacked by market, against the simple strategy'),
        card('pkmk-bs-months', T('Revenu mensuel par marché', 'Monthly revenue by market'), '', 320, '', 'PowerKlock')) +
      sec('hs-pkmk-bs-alloc', '<path d="M3 12h4V6h5v12h5v-8h4"/>', T('Le partage du MW dans la journée', 'The share of the MW through the day'), T('où va la puissance, quart d’heure par quart d’heure, dans le programme optimal', 'where the power goes, quarter-hour by quarter-hour, in the optimal schedule'),
        card('pkmk-bs-alloc', T('Puissance engagée par marché', 'Power committed by market'), '', 320, '', 'PowerKlock',
          '<label class="pkmk-f">' + T('Jour', 'Day') + ' <select class="country-select" id="pkmk-bs-day"></select></label>')) +
      sec('hs-pkmk-bs-days', '<path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/>', T('Jour par jour', 'Day by day'), T('les 30 derniers jours : optimal ex post et stratégie simple', 'the last 30 days: ex-post optimum and simple strategy'),
        card('pkmk-bs-days', T('Revenu par jour de livraison', 'Revenue per delivery day'), T('€ par MW et par jour, empilé par marché', '€ per MW per day, stacked by market'), 300, '', 'PowerKlock')) +
      sec('hs-pkmk-bs-out', '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16.5v.01"/>', T('Ce qui n’est pas compté', 'What is not counted'), T('les marchés sans volume ou sans règle honnête', 'markets without volumes or without an honest rule'),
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
    const u = T('k€/MW/an', 'k€/MW/yr'), per = perName(W);
    const share = v => (c.tot ? nf(v / c.tot * 100, 0) + ' %' : '–');
    // a market's card: the 30 days against the 30 before; the long period: the pace of the last 30 days against it
    // a negative figure (day-ahead bought to feed aFRR energy) has no meaningful % change: the difference in k€ instead
    const dlt = (a, b, vs) => ok(a) && ok(b) ? (a <= 0 || b <= 0 ? (Math.abs(a - b) < 0.5 ? '= ' : a > b ? '▲ ' : '▼ ') + sg(a - b, 0) + T(' k€/MW/an ', ' k€/MW/yr ') + vs : chg(a, b, vs)) : '';
    const cmp = m => is30 ? dlt(yr(c[m], c.n), yr(pre[m], pre.n), T('vs 30 j avant', 'vs 30 d before')) : dlt(yr(s30[m], s30.n), yr(sw[m], sw.n), T('30 j vs période', '30 d vs period'));
    const cap = capLine();
    host.innerHTML =
      kpi(T('Optimal ex post · ', 'Ex-post optimum · ') + per, nf(yr(c.tot, c.n), 0), u, chg(c.tot, c.simple, T('vs stratégie simple', 'vs simple strategy')),
        T('plafond, prix tous connus · ', 'ceiling, all prices known · ') + nf(c.tot / 1000, 1) + T(' k€/MW sur ', ' k€/MW over ') + c.n + T(' j', ' d')) +
      MK().map(([m, name]) => kpi(name, nf(yr(c[m], c.n), 0), u, cmp(m), c[m] < 0 && m === 'da' ? T('négatif : énergie achetée pour être revendue en aFRR', 'negative: energy bought to be sold in aFRR')
        : share(c[m]) + T(' du revenu optimal', ' of the optimal revenue'))).join('') +
      kpi(T('Stratégie simple · ', 'Simple strategy · ') + per, nf(yr(c.simple, c.n), 0), u, chg(c.simple, c.tot, T('vs optimal ex post', 'vs ex-post optimum')),
        T('50 % day-ahead, 25 % FCR, 25 % aFRR, tous les jours', '50 % day-ahead, 25 % FCR, 25 % aFRR, every day')) +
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
    const o = cur(W), cap = capLine(), z = Z(), i0 = st.per === '30' ? W.i30 : W.iw, y = v => nf(yr(v, o.n), 1);
    if (sub) sub.textContent = zoneName() + ' · 1 MW / ' + hTxt(st.h) + T(' · du ', ' · from ') + dmy(z.days[i0], true) + T(' au ', ' to ') + dmy(W.last, true) + ' · ' + o.n + T(' jours de livraison · k€ par MW et par an à ce rythme', ' delivery days · k€ per MW per year at this pace');
    const sm = { da: o.s.da, fcr: o.s.fcr, up: null, down: null, en: o.s.en };
    const row = (name, a, b, bTxt) => '<tr><td style="white-space:normal">' + name + '</td><td class="num">' + y(a) + '</td><td class="num">' + (o.tot ? nf(a / o.tot * 100, 0) + ' %' : '–') + '</td><td class="num">' + (bTxt != null ? bTxt : y(b)) + '</td><td class="num">' + (ok(b) ? sg(yr(a - b, o.n), 1) : '') + '</td></tr>';
    el.innerHTML = '<thead><tr><th>' + T('Marché', 'Market') + '</th><th class="num">' + T('Optimal ex post', 'Ex-post optimum') + '</th><th class="num">' + T('Part', 'Share') + '</th><th class="num">' + T('Stratégie simple', 'Simple strategy') +
      '</th><th class="num">' + T('Écart', 'Gap') + '</th></tr></thead><tbody>' +
      MK().map(([m, name]) => m === 'up' ? row(T('aFRR (capacité), hausse + baisse', 'aFRR (capacity), up + down'), o.up + o.down, o.s.afrr) : m === 'down' ? '' : row(name, o[m], sm[m])).join('') +
      '<tr style="font-weight:700"><td style="white-space:normal">' + T('Total, disponibilité ', 'Total, availability ') + st.avail + ' %</td><td class="num">' + y(o.tot) + '</td><td class="num">100 %</td><td class="num">' + y(o.simple) + '</td><td class="num">' + sg(yr(o.tot - o.simple, o.n), 1) + '</td></tr>' +
      '<tr><td style="white-space:normal">' + T('dont aFRR hausse / baisse (optimal)', 'of which aFRR up / down (optimum)') + '</td><td class="num">' + y(o.up) + ' / ' + y(o.down) + '</td><td class="num"></td><td class="num"></td><td class="num"></td></tr>' +
      (cap ? '<tr><td style="white-space:normal">' + T('Mécanisme de capacité, période ', 'Capacity mechanism, period ') + cap.au.period + T(' (ligne annuelle, hors pile)', ' (yearly line, outside the stack)') + '</td><td class="num">' + nf(cap.rev / 1000, 1) + '</td><td class="num"></td><td class="num">' + nf(cap.rev / 1000, 1) + '</td><td class="num"></td></tr>' +
        '<tr style="font-weight:700"><td style="white-space:normal">' + T('Rythme annuel, capacité comprise', 'Yearly pace, capacity included') + '</td><td class="num">' + nf(yr(o.tot, o.n) + cap.rev / 1000, 1) + '</td><td class="num"></td><td class="num">' + nf(yr(o.simple, o.n) + cap.rev / 1000, 1) + '</td><td class="num"></td></tr>' : '') + '</tbody>';
  }

  const legendBottom = () => ({ display: true, position: 'bottom', labels: { color: C_TX2, font: { size: 10 }, boxWidth: 10, padding: 10 } });
  function shareChart(W) {
    const o = cur(W), y = v => +(yr(v, o.n) || 0).toFixed(1);
    // one row per strategy, the same colour per market; the simple strategy's aFRR (both directions) sits on the upward row
    const sv = m => (m === 'up' ? o.s.afrr : m === 'down' ? 0 : o.s[m]) || 0;
    _fuelChart('pkmk-bs-share', { type: 'bar', data: { labels: [T('Optimal ex post', 'Ex-post optimum'), T('Stratégie simple', 'Simple strategy')],
      datasets: MK().map(([m, name]) => ({ label: name, data: [y(o[m]), y(sv(m))], backgroundColor: C[m], borderWidth: 0, pkKeepColor: true })) },
      options: _fuelOpts({ indexAxis: 'y', scales: { x: _fuelAxis(T('k€ par MW et par an', 'k€ per MW per year'), { stacked: true, beginAtZero: true }), y: _fuelAxis('', { stacked: true }) },
        plugins: { legend: legendBottom(), zoom: false, tooltip: { callbacks: {
          label: c => { const tot = c.dataIndex ? o.simple : o.tot, v = c.dataIndex ? sv(MK()[c.datasetIndex][0]) : o[MK()[c.datasetIndex][0]];
            return (c.dataIndex && MK()[c.datasetIndex][0] === 'up' ? T('aFRR hausse + baisse', 'aFRR up + down') : c.dataset.label) + T(' : ', ': ') + nf(c.parsed.x, 1) + T(' k€/MW/an', ' k€/MW/yr') + (tot ? ' · ' + nf(v / tot * 100, 0) + ' %' : ''); },
          footer: it => T('Total : ', 'Total: ') + nf(yr(it[0].dataIndex ? o.simple : o.tot, o.n), 1) + T(' k€/MW/an', ' k€/MW/yr') } } } }) }, 'bess-stack-share');
    const sub = document.getElementById('pkmk-bs-share-sub'), note = document.getElementById('pkmk-bs-share-note');
    if (sub) sub.textContent = zoneName() + ' · 1 MW / ' + hTxt(st.h) + ' · ' + perName(W) + T(' · k€ par MW et par an, net d’usure', ' · k€ per MW per year, net of wear');
    if (note) note.textContent = SRC();
  }
  function monthChart(W) {
    const z = Z(), A = st.avail / 100, rows = z.months[st.h], lastFull = rows.length && rows[rows.length - 1].m === W.last.slice(0, 7) && +W.last.slice(8) < 28;
    _fuelChart('pkmk-bs-months', { type: 'bar', data: { labels: rows.map((r, i) => my(r.m) + (lastFull && i === rows.length - 1 ? '*' : '')), datasets: [
      { label: T('Stratégie simple', 'Simple strategy'), type: 'line', data: rows.map(r => +(r.simple * A).toFixed(2)), borderColor: C.ref, backgroundColor: C.ref, borderWidth: 1.5, borderDash: [5, 4], pointRadius: 2, tension: 0, pkKeepColor: true, order: 0 }]
      .concat(MK().map(([m, name]) => ({ label: name, data: rows.map(r => +((r[m] || 0) * A).toFixed(2)), backgroundColor: C[m], borderWidth: 0, stack: 'r', pkKeepColor: true, order: 1 }))) },
      options: _fuelOpts({ scales: { x: Object.assign(_fuelXAxis(), { stacked: true }), y: _fuelAxis(T('k€ par MW et par mois', 'k€ per MW per month'), { stacked: true, beginAtZero: true }) },
        plugins: { legend: legendBottom(), zoom: false, tooltip: { callbacks: {
          label: c => c.dataset.label + T(' : ', ': ') + nf(c.parsed.y, 1) + T(' k€/MW', ' k€/MW'),
          footer: it => { const r = rows[it[0].dataIndex], t = MK().reduce((a, [m]) => a + (r[m] || 0), 0) * A; return T('Optimal ex post : ', 'Ex-post optimum: ') + nf(t, 1) + T(' k€/MW · ', ' k€/MW · ') + r.days + T(' jours', ' days'); } } } } }) }, 'bess-stack-months');
    const n = document.getElementById('pkmk-bs-months-sub'), note = document.getElementById('pkmk-bs-months-note');
    if (n) n.textContent = zoneName() + ' · 1 MW / ' + hTxt(st.h) + T(' · k€ par MW et par mois depuis ', ' · k€ per MW per month since ') + my(rows[0].m) + (lastFull ? T(' (* jusqu’au ', ' (* up to ') + dmy(W.last) + ')' : '');
    if (note) note.textContent = SRC();
  }
  function dayChart(W) {
    const z = Z(), k = z[st.h], A = st.avail / 100, ix = []; for (let i = W.i30; i < W.n; i++) ix.push(i);
    const ds = ix.map(i => z.days[i]), simple = i => Object.keys(k.simple).reduce((a, m) => a + (k.simple[m][i] || 0), 0);
    _fuelChart('pkmk-bs-days', { type: 'bar', data: { labels: ds, datasets: [
      { label: T('Stratégie simple', 'Simple strategy'), type: 'line', data: ix.map(i => +(simple(i) * A).toFixed(1)), borderColor: C.ref, backgroundColor: C.ref, borderWidth: 1.5, borderDash: [5, 4], pointRadius: 2, tension: 0, pkKeepColor: true, order: 0 }]
      .concat(MK().map(([m, name]) => ({ label: name, data: ix.map(i => +((k.opt[m][i] || 0) * A).toFixed(1)), backgroundColor: C[m], borderWidth: 0, stack: 'r', pkKeepColor: true, order: 1 }))) },
      options: _fuelOpts({ scales: { x: Object.assign(_fuelDayAxis(ds), { stacked: true }), y: _fuelAxis(T('€ par MW et par jour', '€ per MW per day'), { stacked: true }) },
        plugins: { legend: legendBottom(), zoom: false, tooltip: { callbacks: { title: it => dmy(it[0].label, true), label: c => c.dataset.label + T(' : ', ': ') + nf(c.parsed.y, 0) + T(' €/MW', ' €/MW') } } } }) }, 'bess-stack-days');
    const note = document.getElementById('pkmk-bs-days-note'); if (note) note.textContent = SRC();
  }
  // the optimal schedule of one day: MW committed upward (above zero: day-ahead discharge, FCR, aFRR up) and downward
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
    if (sub) sub.textContent = zoneName() + ' · 1 MW / ' + hTxt(st.h) + ' · ' + dmy(st.day, true) + T(' · revenu du jour : ', ' · revenue of the day: ') +
      MK().map(([m, name]) => name.replace(/ \(.*\)/, '') + ' ' + nf(k.opt[m][i], 0)).join(' · ') + T(' €/MW (disponibilité 100 %)', ' €/MW (availability 100 %)');
    if (note) note.textContent = SRC();
  }

  function outTable() {
    const el = document.getElementById('pkmk-bs-out'); if (!el) return;
    const row = (a, b, c) => '<tr><td style="white-space:normal;min-width:150px"><b>' + a + '</b></td><td class="pkmk-txt">' + b + '</td><td class="pkmk-txt">' + c + '</td></tr>';
    const nE = RES && RES.afrr_energy ? Object.keys(RES.afrr_energy).length : 0;
    el.innerHTML = '<thead><tr><th>' + T('Marché', 'Market') + '</th><th class="pkmk-txt">' + T('Ce que le site a', 'What the site has') + '</th><th class="pkmk-txt">' + T('Pourquoi il n’est pas dans la pile', 'Why it is not in the stack') + '</th></tr></thead><tbody>' +
      (Z().energy ? '' : row(T('aFRR · énergie activée', 'aFRR · activated energy'),
        T('Prix de l’énergie aFRR de la zone RTE sur la plateforme PICASSO, toutes les 4 secondes (TransnetBW)', 'aFRR energy prices of the RTE area on the PICASSO platform, every 4 seconds (TransnetBW)') + (nE ? T(' : ' + nE + ' jours collectés.', ': ' + nE + ' days collected.') : T(' : collecte en cours.', ': collection under way.')),
        T('<b>Non comptée.</b> Le prix ne dit pas combien de MWh une batterie est appelée à fournir : aucune source gratuite ne publie les volumes activés en France au pas du prix. Sans volume, pas de revenu honnête : seule la capacité aFRR est dans la pile.', '<b>Not counted.</b> The price does not say how many MWh a battery is called to deliver: no free source publishes the volumes activated in France at the step of the price. Without volumes, no honest revenue: only aFRR capacity is in the stack.'))) +
      row(T('Écarts (règlement des écarts)', 'Imbalance (settlement)'),
        T('Prix de règlement des écarts au quart d’heure (ENTSO-E, A85) : ', 'Imbalance settlement prices by quarter-hour (ENTSO-E, A85): ') + xl('markets/spot/imbalance', T('Équilibrage', 'Balancing')),
        T('La série existe, mais gagner sur les écarts suppose de prévoir le sens du système : aucune règle simple et honnête.', 'The series exists, but earning on imbalance means forecasting the system’s direction: no simple, honest rule.')) +
      row(T('Infrajournalier (intraday)', 'Intraday'), T('Aucune série de prix infrajournaliers sur le site.', 'No intraday price series on the site.'), T('Pas de donnée.', 'No data.')) + '</tbody>';
  }
  function method(W) {
    const el = document.getElementById('pkmk-bs-meth'); if (!el) return;
    const z = Z(), p = Object.assign({}, (S && S.params) || {}, z.grid ? { grid_withdrawal: z.grid.withdrawal, grid_injection: z.grid.injection } : {}),
      R = Object.assign({}, (S && S.rules) || {}, z.rules || {}), cap = capLine(), sm = z.summary || {}, w = z.window || {};
    const tr = (a, b) => '<tr><td style="white-space:normal">' + a + '</td><td class="num" style="white-space:normal">' + b + '</td></tr>';
    const fh = nf((R.fcr_h || 0.25) * 60, (R.fcr_h || 0.25) * 60 % 1 ? 1 : 0), ah = nf(R.afrr_h || 1, 0), s2 = sm['2h'] || {}, sens = s2.afrr_h || {};
    const sp = R.simple || { da: 0.5, fcr: 0.25, afrr: 0.25 }, pc = v => nf(v * 100, 0) + ' %';
    const fr = st.zone === 'FR';
    el.innerHTML = '<div class="table-wrap" style="overflow-x:auto;margin:8px 0 10px"><table class="data-table"><thead><tr><th>' + T('Hypothèse', 'Assumption') + '</th><th class="num">' + T('Valeur', 'Value') + '</th></tr></thead><tbody>' +
      tr(T('Batterie', 'Battery'), T('1 MW de puissance ; 1 h, 2 h ou 4 h d’énergie', '1 MW of power; 1 h, 2 h or 4 h of energy')) +
      tr(T('Puissance, à chaque quart d’heure', 'Power, at every quarter-hour'), T('vente + FCR + aFRR hausse ≤ 1 MW ; achat + FCR + aFRR baisse ≤ 1 MW', 'selling + FCR + aFRR up ≤ 1 MW; buying + FCR + aFRR down ≤ 1 MW')) +
      tr(T('Énergie gardée pour la FCR', 'Energy kept for FCR'), fh + T(' min de pleine activation, dans chaque sens', ' min of full activation, each way')) +
      tr(T('Énergie gardée pour l’aFRR', 'Energy kept for aFRR'), ah + T(' h de pleine activation, dans le sens vendu', ' h of full activation, in the direction sold')) +
      tr(T('Rendement aller-retour', 'Round-trip efficiency'), nf((p.rte || 0.85) * 100, 0) + ' %') +
      tr(T('Cycles par jour : plafond', 'Cycles per day: cap'), nf(p.max_cycles_day || 2, 0)) +
      tr(T('Cycles par jour : constatés, optimal ex post', 'Cycles per day: observed, ex-post optimum'), ['1h', '2h', '4h'].map(k => hTxt(k) + ' : ' + (sm[k] ? nf(sm[k].cycles_day, 2) : '–')).join(' · ')) +
      tr(T('Usure, par MWh déchargé', 'Wear, per MWh discharged'), nf(p.wear, 0) + ' €/MWh') +
      tr(T('Tarif de réseau, par MWh soutiré', 'Grid fee, per MWh drawn'), fr ? nf(p.grid_withdrawal, 0) + T(' €/MWh (TURPE 7 HTB, part énergie)', ' €/MWh (TURPE 7 HTB, energy part)') : T('0 : stockage exonéré (§ 118 (6) EnWG)', '0: storage exempt (§ 118 (6) EnWG)')) +
      tr(T('État de charge', 'State of charge'), T('50 % au début et à la fin de chaque jour', '50 % at the start and at the end of every day')) +
      tr(T('Stratégie simple', 'Simple strategy'), pc(sp.da) + T(' day-ahead, ', ' day-ahead, ') + pc(sp.fcr) + T(' FCR, ', ' FCR, ') + pc(sp.afrr) + T(' aFRR (hausse et baisse), toute la journée', ' aFRR (up and down), all day')) +
      tr(T('Disponibilité (réglable)', 'Availability (adjustable)'), st.avail + ' %') +
      (fr ? tr(T('Mécanisme de capacité : part certifiée (1 h / 2 h / 4 h)', 'Capacity mechanism: certified share (1 h / 2 h / 4 h)'), ['1h', '2h', '4h'].map(k => nf(KJKH[k] * 100, 0) + ' %').join(' / ') + T(' (0,55 × Kj)', ' (0.55 × Kj)')) : '') +
      '</tbody></table></div>' +
      T('<p><b>Optimal ex post.</b> Pour chaque jour de livraison (heure de Paris) et chaque durée, un programme linéaire (solveur HiGHS) choisit, une fois tous les prix du jour publiés, le partage du MW qui rapporte le plus : MW en FCR par bloc de 4 heures, MW en aFRR hausse et en aFRR baisse par période de produit (' + (fr ? 'en France l’heure : l’enchère journalière de RTE donne un prix par heure et par sens' : 'en Allemagne le bloc de 4 heures') + '), achat et vente en day-ahead sur les 96 quarts d’heure. C’est un <b>plafond</b> : personne ne connaît tous les prix avant d’enchérir. Chaque jour est calculé seul (aucune énergie reportée d’un jour sur l’autre).</p>' +
        '<p><b>Règles de réserve (celles du gestionnaire de réseau).</b> À chaque quart d’heure, la batterie garde, par MW vendu, l’énergie d’une pleine activation, pertes comprises (le MWh livré au réseau sort des cellules divisé par la racine du rendement). ' + (fr
          ? 'France, règles Services Système fréquence de RTE (approuvées par la CRE, délibération 2024-44) : FCR, ' + fh + ' minutes dans chaque sens (état d’alerte, art. 4.G.2 et 4.L.3.2.4.1) ; aFRR, ' + ah + ' heure dans le sens vendu, car l’énergie doit être fournie « durant toute la période pendant laquelle la Réserve Secondaire est programmée » et le produit de capacité est l’heure (art. 4.H.4.2). Les offres symétriques existent (art. 4.H.4.2.2.1) : une batterie de 2 h à mi-charge tient 1 MW à la hausse et 1 MW à la baisse en même temps. '
          : 'Allemagne, conditions de préqualification des gestionnaires de réseau (regelleistung.net, 5 juil. 2024) : FCR, ' + fh + ' minutes dans chaque sens (art. 3.1.5 : 15 min d’état d’alerte + 7,5 min pour une activation antérieure ou le délai de recharge + 5 min de bascule) ; aFRR, ' + ah + ' heure de la puissance commercialisable dans chaque sens vendu (art. 2.7.1), le reste du bloc de 4 heures étant couvert par la recharge (achats infrajournaliers, art. 2.7.2). ') +
          'La batterie est supposée se recharger entre deux périodes. Un optimiseur prudent garde davantage : pour 2 h, ' + (ok(sens['2']) ? nf(sens['2'], 0) + ' k€/MW/an avec 2 heures gardées par MW d’aFRR' : '') + (ok(sens['4']) ? ', ' + nf(sens['4'], 0) + ' avec 4 heures' : '') + ', contre ' + nf(s2.total, 0) + ' ici (disponibilité 100 %).</p>' +
        '<p><b>Prix payés.</b> FCR : prix de règlement ' + (fr ? 'français' : 'allemand') + ' de l’enchère commune (regelleistung.net' + (fr ? ' ; avant le 20 janv. 2026, la publication de la même enchère par RTE' : '') + '), en € par MW et par bloc. aFRR : ' + (fr ? 'prix de l’enchère journalière de RTE (Portail Services, « Capacités d’équilibrage »), en €/MW/h, un prix par heure et par sens, depuis le 1 janv. 2026' : 'prix moyen des offres de capacité retenues en Allemagne (regelleistung.net), en €/MW/h par bloc de 4 heures et par sens : l’enchère paie chaque offre à son prix, la moyenne est ce que touche un acteur moyen') + '. La batterie ne déplace pas les prix (petite devant le besoin).</p>' +
        '<p><b>Day-ahead.</b> Mêmes règles que l’indice BESS du site (Flexibilité › Indice BESS) : rendement sur les deux trajets, tarif de réseau sur l’énergie soutirée, usure par MWh déchargé dans l’objectif, plafond de cycles. Un jour sans prix de réserve n’est pas calculé ; un jour sans prix de réserve intéressants redonne exactement l’optimum day-ahead.</p>' +
        (z.energy ? '<p><b>Énergie d’activation aFRR.</b> Sur la plateforme européenne PICASSO, les offres d’énergie sont appelées par ordre de prix et toutes payées au prix marginal du cycle de 4 secondes (paiement au prix marginal, pas au prix offert). Une offre à la hausse au prix b est donc appelée à chaque cycle où le prix marginal de la zone allemande atteint b, et payée ce prix ; à la baisse, la batterie se recharge quand le prix descend sous son offre et paie ce prix. Le prix suffit : il dit quelles offres ont été appelées, sans volume par acteur. Niveaux d’offre : prix day-ahead du quart d’heure ± ' + (z.bids || [0, 50, 100, 200]).join(', ') + ' €/MWh, ou une offre au plafond, jamais appelée ; le programme répartit les MW tenus entre ces niveaux, bloc par bloc. L’énergie appelée vide ou remplit la batterie dans le programme, l’use et compte dans le plafond de cycles. Un day-ahead négatif veut dire que la batterie achète en day-ahead l’énergie qu’elle revend en aFRR. <b>C’est ici que le plafond s’éloigne le plus du réel</b> : il suppose connus à l’avance les prix d’activation, pointes comprises (quelques quarts d’heure près du plafond de 15 000 €/MWh pèsent lourd).</p>' +
          '<p><b>Ordre de grandeur.</b> Référence externe, non reprise ici : le benchmark allemand de Modo Energy pour une batterie de 2 h (étape J-1 à prévision parfaite, puis temps réel à prévision imparfaite) se situe, selon ses notes mensuelles publiques, entre environ 100 et 240 k€/MW/an de juin à novembre 2026, dont à peu près la moitié de capacité aFRR. Ici, pour 2 h, disponibilité 100 %, du ' + dmy(w.first, true) + ' au ' + dmy(w.last, true) + ' (' + w.days + ' jours) : ' + nf(s2.total, 0) + ' k€/MW/an, dont ' + nf((s2.up || 0) + (s2.down || 0), 0) + ' de capacité aFRR, ' + nf(s2.fcr, 0) + ' de FCR, ' + nf(s2.en, 0) + ' d’énergie aFRR et ' + nf(s2.da, 0) + ' de day-ahead ; la stratégie simple donne ' + nf(s2.simple, 0) + '. L’écart vient d’abord de la capacité aFRR et de la règle d’énergie (1 heure gardée par MW, le minimum des conditions allemandes ; avec 4 heures, la durée du bloc, le total tombe à ' + nf(sens['4'], 0) + '), puis de l’énergie aFRR à prévision parfaite ; l’infrajournalier et les écarts, comptés dans la référence, manquent ici.</p>'
          : '<p><b>Énergie d’activation aFRR : non comptée.</b> Le site collecte les prix de l’énergie aFRR (PICASSO), mais aucune source gratuite ne donne les volumes activés en France : rien n’est ajouté. L’activation n’est pas non plus modélisée dans l’état de charge : tenir la réserve ne vide ni ne remplit la batterie, ce qui avantage le calcul.</p>') +
        '<p><b>Stratégie simple.</b> Le MW est partagé de la même façon tous les jours (' + pc(sp.da) + ' day-ahead, ' + pc(sp.fcr) + ' FCR, ' + pc(sp.afrr) + ' aFRR dans les deux sens), sous les mêmes règles de puissance et d’énergie ; seule la part day-ahead est programmée au mieux. C’est un cas particulier du programme optimal : l’optimal ne peut pas être en dessous, et l’écart mesure la valeur de l’optimisation (avec prévision parfaite : la valeur réelle d’un bon optimiseur est entre les deux).</p>' +
        (fr ? '<p><b>Ordre de grandeur.</b> Référence externe, non reprise ici : le benchmark français simulé de Modo Energy donne environ 328 k€/MW/an pour une batterie de 2 h sur les douze mois à oct. 2026, dont 75 % d’aFRR (59 % capacité, soit environ 194 k€, et 16 % énergie). Ici, pour 2 h, disponibilité 100 %, du ' + dmy(w.first, true) + ' au ' + dmy(w.last, true) + ' (' + w.days + ' jours) : ' + nf(s2.total, 0) + ' k€/MW/an dont ' + nf((s2.up || 0) + (s2.down || 0), 0) + ' de capacité aFRR, sans énergie d’activation ; la stratégie simple donne ' + nf(s2.simple, 0) + '. Pourquoi notre plafond est plus haut sur la capacité : (1) prévision parfaite de tous les prix à la fois, y compris le prix horaire de l’aFRR, quand un benchmark simulé décide avec une prévision imparfaite ; (2) la règle d’énergie : celle de RTE, 1 heure gardée par MW et par sens, laisse une batterie de 2 h vendre 1 MW à la hausse et 1 MW à la baisse en même temps ; un optimiseur qui garde 2 heures obtient ' + nf(sens['2'], 0) + ', avec 4 heures ' + nf(sens['4'], 0) + ' ; (3) l’activation ne coûte rien ici (ni énergie à racheter, ni usure) ; (4) périodes différentes (ici depuis le début de l’enchère journalière, le 1 janv. 2026) ; (5) preneur de prix : RTE achète environ 600 à 900 MW par sens, un parc de batteries qui grandit fait baisser ces prix. Ce qui manque ici en sens inverse : l’énergie d’activation aFRR (environ 50 k€ dans la référence), l’infrajournalier et les écarts.</p>' : '') +
        (fr ? '<p><b>Mécanisme de capacité.</b> Une ligne annuelle, hors pile : il rémunère la sécurité d’approvisionnement (€ par MW certifié et par an), pas une réserve d’équilibrage ; il s’ajoute aux autres revenus, la batterie devant être disponible aux heures de pointe désignées. <b>Puissance certifiée</b> (nouveau mécanisme, depuis la période 2026-2027) : puissance × coefficient de la filière batterie 0,55 × coefficient de stock journalier Kj (0,33 pour 1 h, 0,58 pour 2 h, 0,86 pour 4 h), soit ' + ['1h', '2h', '4h'].map(k => nf(KJKH[k], 2) + ' pour ' + hTxt(k)).join(', ') + ' (RTE, rapport de paramétrage de la période 2026/2027, tableau 6 ; délibération CRE 2026-43). <b>Prix</b> : une batterie neuve, jamais certifiée, touche le prix d’équilibre de l’enchère ; une batterie déjà en service est plafonnée au prix plafond intermédiaire, ' + nf(PPI, 0) + ' €/MW (arrêté du 18 mars 2026). Le prix d’équilibre des flexibilités (volume réservé aux batteries, effacements et STEP) n’est payé que s’il dépasse le prix d’équilibre : ce n’était pas le cas. ' + (cap ? 'Dernière enchère : ' + cap.au.name + ' du ' + dmy(cap.au.date, true) + ', période de livraison ' + cap.au.period + ', prix d’équilibre ' + nf(cap.au.price, 0) + ' €/MW certifié' + (ok(cap.au.flex_price) ? ', prix des flexibilités ' + nf(cap.au.flex_price, 0) + ' €/MW' : '') + ' ; batterie neuve de ' + hTxt(st.h) + ' : ' + nf(cap.pn, 0) + ' × ' + nf(cap.k, 2) + ' = ' + nf(cap.rev, 0) + ' €/MW installé (existante : ' + nf(cap.revE, 0) + '). Avant le 1 nov. 2026, l’ancien mécanisme comptait une batterie de 2 h pour 0,93 MW certifié par MW : le nouveau la divise par près de trois. ' + (cap.otc ? 'Pour mémoire, garanties de capacité ' + cap.year + ' de l’ancien mécanisme échangées de gré à gré : ' + nf(cap.otc.price, 0) + ' €/MW/an en moyenne pondérée (' + cap.otc.n + ' transactions, registre RTE sur ODRÉ). ' : '') : 'Aucune enchère publiée pour l’instant. ') + 'Source : RTE, rapport d’enchère de la période 2026/2027.</p>' : '') +
        '<p><b>Périodes.</b> 30 jours : les 30 derniers jours de livraison calculés. Période longue : les 365 derniers jours au plus, depuis le premier jour où tous les prix existent (' + dmy(z.first, true) + '). Les k€/MW/an sont le revenu moyen par jour × 365. Revenus bruts de marché par MW de puissance, nets d’usure et de la part énergie du tarif de réseau. Non déduits : la commission de l’optimiseur (partage de revenus, ou prix plancher et péage selon le contrat), ' + (fr ? 'la part puissance du tarif de réseau (TURPE 7 HTB 2 : 3,60 €/kW/an en courte utilisation, plus en HTB 1), ' : '') + 'la consommation des auxiliaires (climatisation, contrôle), les coûts fixes et la fiscalité' + (fr ? ' ; le chargement est exonéré d’accise (art. L. 312-32 du code des impositions sur les biens et services)' : ' ; en Allemagne, le stockage mis en service avant le 4 août 2029 est exonéré de tarif de réseau pendant 20 ans (§ 118 (6) EnWG)') + '.</p>' +
        '<p><b>Sources.</b> Prix day-ahead : ENTSO-E Transparency. FCR : regelleistung.net' + (fr ? ' et RTE. aFRR et enchères de capacité : RTE, Portail Services (données publiques, réutilisation permise en citant la source). Garanties de capacité : registre RTE sur ODRÉ (licence ouverte)' : '. Capacité aFRR : regelleistung.net. Énergie aFRR : prix marginaux PICASSO de la zone allemande, TransnetBW') + '. Calculs : PowerKlock (scripts/bess_optim.py, scripts/fetch_reserves.py).</p>',
        '<p><b>Ex-post optimum.</b> For each delivery day (Paris time) and each duration, a linear programme (HiGHS solver) picks, once all the day’s prices are published, the share of the MW that pays most: MW in FCR per 4-hour block, MW in aFRR up and in aFRR down per product period (' + (fr ? 'in France the hour: RTE’s daily auction gives one price per hour and direction' : 'in Germany the 4-hour block') + '), buying and selling on day-ahead over the 96 quarter-hours. It is a <b>ceiling</b>: nobody knows all prices before bidding. Each day is computed alone (no energy carried from one day to the next).</p>' +
        '<p><b>Reserve rules (the grid operator’s).</b> At every quarter-hour the battery keeps, per MW sold, the energy of a full activation, losses included (a MWh delivered to the grid leaves the cells divided by the square root of the efficiency). ' + (fr
          ? 'France, RTE’s frequency ancillary-services rules (approved by CRE, deliberation 2024-44): FCR, ' + fh + ' minutes each way (alert state, art. 4.G.2 and 4.L.3.2.4.1); aFRR, ' + ah + ' hour in the direction sold, since the energy must be delivered “throughout the period in which secondary reserve is scheduled” and the capacity product is the hour (art. 4.H.4.2). Symmetric offers exist (art. 4.H.4.2.2.1): a 2-hour battery at half charge holds 1 MW up and 1 MW down at once. '
          : 'Germany, the TSOs’ prequalification conditions (regelleistung.net, 5 July 2024): FCR, ' + fh + ' minutes each way (art. 3.1.5: 15 min of alert state + 7.5 min for a previous activation or the recharge lag + 5 min to switch over); aFRR, ' + ah + ' hour of the marketable power in each direction sold (art. 2.7.1), the rest of the 4-hour block covered by recharging (intraday trades, art. 2.7.2). ') +
          'The battery is taken to recharge between two periods. A cautious optimiser keeps more: for 2 h, ' + (ok(sens['2']) ? nf(sens['2'], 0) + ' k€/MW/yr with 2 hours kept per MW of aFRR' : '') + (ok(sens['4']) ? ', ' + nf(sens['4'], 0) + ' with 4 hours' : '') + ', against ' + nf(s2.total, 0) + ' here (availability 100 %).</p>' +
        '<p><b>Prices paid.</b> FCR: ' + (fr ? 'French' : 'German') + ' settlement price of the common auction (regelleistung.net' + (fr ? '; before 20 Jan. 2026, RTE’s publication of the same auction' : '') + '), in € per MW per block. aFRR: ' + (fr ? 'price of RTE’s daily auction (Services Portal, “Capacités d’équilibrage”), in €/MW/h, one price per hour and direction, since 1 Jan. 2026' : 'average price of the capacity bids accepted in Germany (regelleistung.net), in €/MW/h per 4-hour block and direction: the auction pays each bid its own price, the average is what an average provider is paid') + '. The battery does not move prices (small against the need).</p>' +
        '<p><b>Day-ahead.</b> Same rules as the site’s BESS index (Flexibility › BESS index): efficiency on both legs, grid fee on the energy drawn, wear per MWh discharged inside the objective, cycle cap. A day without reserve prices is not computed; a day whose reserve prices are not worth taking gives back exactly the day-ahead optimum.</p>' +
        (z.energy ? '<p><b>aFRR activation energy.</b> On the European PICASSO platform, energy bids are called in price order and all paid the marginal price of the 4-second cycle (pay-as-cleared, not pay-as-bid). An upward bid at price b is therefore called in every cycle in which the marginal price of the German area reaches b, and is paid that price; downward, the battery charges when the price falls below its bid and pays that price. The price is enough: it says which bids were called, with no volume per provider. Bid levels: day-ahead price of the quarter-hour ± ' + (z.bids || [0, 50, 100, 200]).join(', ') + ' €/MWh, or a bid at the cap, never called; the programme splits the MW held between these levels, block by block. The energy called empties or fills the battery in the programme, wears it and counts in the cycle cap. A negative day-ahead means the battery buys on day-ahead the energy it sells in aFRR. <b>This is where the ceiling is furthest from reality</b>: it takes activation prices as known in advance, spikes included (a few quarter-hours near the €15,000/MWh cap weigh a lot).</p>' +
          '<p><b>Order of magnitude.</b> Outside reference, not reproduced here: Modo Energy’s German benchmark for a 2-hour battery (a day-ahead stage with perfect foresight, then real time with imperfect foresight) sits, in its public monthly notes, between about 100 and 240 k€/MW/yr from June to November 2026, roughly half of it from aFRR capacity. Here, for 2 h, availability 100 %, from ' + dmy(w.first, true) + ' to ' + dmy(w.last, true) + ' (' + w.days + ' days): ' + nf(s2.total, 0) + ' k€/MW/yr, of which ' + nf((s2.up || 0) + (s2.down || 0), 0) + ' from aFRR capacity, ' + nf(s2.fcr, 0) + ' from FCR, ' + nf(s2.en, 0) + ' from aFRR energy and ' + nf(s2.da, 0) + ' from day-ahead; the simple strategy gives ' + nf(s2.simple, 0) + '. The gap comes first from aFRR capacity and the energy rule (1 hour kept per MW, the minimum of the German conditions; with 4 hours, the length of the block, the total falls to ' + nf(sens['4'], 0) + '), then from aFRR energy under perfect foresight; intraday and imbalance, counted in the reference, are missing here.</p>'
          : '<p><b>aFRR activation energy: not counted.</b> The site collects aFRR energy prices (PICASSO), but no free source gives the volumes activated in France: nothing is added. Activation is not modelled in the state of charge either: holding the reserve neither empties nor fills the battery, which flatters the calculation.</p>') +
        '<p><b>Simple strategy.</b> The MW is shared the same way every day (' + pc(sp.da) + ' day-ahead, ' + pc(sp.fcr) + ' FCR, ' + pc(sp.afrr) + ' aFRR both ways), under the same power and energy rules; only the day-ahead share is scheduled at best. It is a special case of the optimal programme: the optimum cannot be below it, and the gap measures the value of optimisation (with perfect foresight: the real value of a good optimiser lies between the two).</p>' +
        (fr ? '<p><b>Order of magnitude.</b> Outside reference, not reproduced here: Modo Energy’s simulated French benchmark gives about 328 k€/MW/yr for a 2-hour battery over the twelve months to Oct. 2026, 75 % of it from aFRR (59 % capacity, about 194 k€, and 16 % energy). Here, for 2 h, availability 100 %, from ' + dmy(w.first, true) + ' to ' + dmy(w.last, true) + ' (' + w.days + ' days): ' + nf(s2.total, 0) + ' k€/MW/yr of which ' + nf((s2.up || 0) + (s2.down || 0), 0) + ' from aFRR capacity, without activation energy; the simple strategy gives ' + nf(s2.simple, 0) + '. Why our ceiling is higher on capacity: (1) perfect foresight of all prices at once, the hourly aFRR price included, where a simulated benchmark decides on an imperfect forecast; (2) the energy rule: RTE’s, 1 hour kept per MW and per direction, lets a 2-hour battery sell 1 MW up and 1 MW down at the same time; an optimiser keeping 2 hours gets ' + nf(sens['2'], 0) + ', with 4 hours ' + nf(sens['4'], 0) + '; (3) activation costs nothing here (no energy to buy back, no wear); (4) different periods (here since the start of the daily auction, 1 Jan. 2026); (5) price taker: RTE buys about 600 to 900 MW per direction, a growing battery fleet pushes these prices down. What is missing here the other way: aFRR activation energy (about 50 k€ in the reference), intraday and imbalance.</p>' : '') +
        (fr ? '<p><b>Capacity mechanism.</b> A yearly line, outside the stack: it pays for security of supply (€ per certified MW per year), not a balancing reserve; it adds to the other revenues, the battery having to be available at the designated peak hours. <b>Certified power</b> (new mechanism, from the 2026-2027 period): power × battery coefficient 0.55 × daily stock coefficient Kj (0.33 for 1 h, 0.58 for 2 h, 0.86 for 4 h), i.e. ' + ['1h', '2h', '4h'].map(k => nf(KJKH[k], 2) + ' for ' + hTxt(k)).join(', ') + ' (RTE, parameter report for the 2026/2027 period, table 6; CRE deliberation 2026-43). <b>Price</b>: a new battery, never certified, is paid the auction’s clearing price; a battery already in service is capped at the intermediate price cap, ' + nf(PPI, 0) + ' €/MW (order of 18 March 2026). The flexibility clearing price (the volume reserved for batteries, demand response and pumped storage) is paid only when above the clearing price: it was not. ' + (cap ? 'Latest auction: ' + cap.au.name + ' of ' + dmy(cap.au.date, true) + ', delivery period ' + cap.au.period + ', clearing price ' + nf(cap.au.price, 0) + ' € per certified MW' + (ok(cap.au.flex_price) ? ', flexibility price ' + nf(cap.au.flex_price, 0) + ' €/MW' : '') + '; new ' + hTxt(st.h) + ' battery: ' + nf(cap.pn, 0) + ' × ' + nf(cap.k, 2) + ' = ' + nf(cap.rev, 0) + ' € per installed MW (existing: ' + nf(cap.revE, 0) + '). Before 1 Nov. 2026 the old mechanism counted a 2-hour battery as 0.93 certified MW per MW: the new one divides it by nearly three. ' + (cap.otc ? 'For reference, ' + cap.year + ' capacity guarantees of the old mechanism traded over the counter: ' + nf(cap.otc.price, 0) + ' €/MW/yr volume-weighted (' + cap.otc.n + ' trades, RTE registry on ODRÉ). ' : '') : 'No auction published yet. ') + 'Source: RTE, auction report for the 2026/2027 period.</p>' : '') +
        '<p><b>Periods.</b> 30 days: the last 30 delivery days computed. Long period: the last 365 days at most, from the first day on which all prices exist (' + dmy(z.first, true) + '). The k€/MW/yr are the average revenue per day × 365. Gross market revenues per MW of power, net of wear and of the energy part of the grid fee. Not deducted: the optimiser’s fee (revenue share, or floor and toll depending on the contract), ' + (fr ? 'the power part of the grid fee (TURPE 7 HTB 2: €3.60/kW/yr in short use, more at HTB 1), ' : '') + 'auxiliary consumption (cooling, control), fixed costs and tax' + (fr ? '; charging is exempt from excise (art. L. 312-32 of the French tax code on goods and services)' : '; in Germany, storage commissioned before 4 August 2029 pays no grid fee for 20 years (§ 118 (6) EnWG)') + '.</p>' +
        '<p><b>Sources.</b> Day-ahead prices: ENTSO-E Transparency. FCR: regelleistung.net' + (fr ? ' and RTE. aFRR and capacity auctions: RTE, Services Portal (public data, reuse allowed with the source named). Capacity guarantees: RTE registry on ODRÉ (open licence)' : '. aFRR capacity: regelleistung.net. aFRR energy: PICASSO marginal prices of the German area, TransnetBW') + '. Calculations: PowerKlock (scripts/bess_optim.py, scripts/fetch_reserves.py).</p>');
  }

  function draw() {
    if (!Z() || !Z().days || !Z().days.length) { const h = document.getElementById('pkmk-bs-kpis'); if (h) h.innerHTML = '<div class="fuel-note" style="grid-column:1/-1">' + T('Calcul de la pile de revenus indisponible.', 'Revenue stack calculation not available.') + '</div>'; return; }
    const zs = Object.keys(S.zones), zl = document.getElementById('pkmk-bs-zone-l'), zsel = document.getElementById('pkmk-bs-zone');
    if (zl && zs.length > 1) { zl.style.display = ''; zsel.innerHTML = zs.map(k => opt(k, ({ FR: T('France', 'France'), DE_LU: T('Allemagne', 'Germany') })[k] || k, st.zone)).join(''); }
    const W = windows();
    fresh(W); kpis(W); table(W); shareChart(W); monthChart(W); allocChart(); dayChart(W); outTable(); method(W);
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
      else if (e.target.id === 'pkmk-bs-zone') { st.zone = e.target.value; st.day = null; }
      else if (e.target.id === 'pkmk-bs-day') { st.day = e.target.value; allocChart(); return; } else return;
      draw(); });
    load().then(draw);
  };
})();

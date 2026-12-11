// ════════════════════════════════════════════════════════════════════
// « Ma courbe de charge » (#tools/load-cost), Analyses › Calculer. Mockup of 11 Dec. 2026, a page since the owner's
// answer of the same day: « show BOTH the past replay and next year projected on the forward curve ».
// Loaded by js/beta-mockups.js the first time the page is opened.
// A buyer drops the CSV of a consumption (15 min or hourly, kWh or kW) or picks a sample profile; the page prices it
// three ways, twice:
//   RÉALISÉ, over the curve's own period
//   · on the day-ahead spot: each quarter-hour of the curve at the French day-ahead price of the same quarter-hour
//     (data/history/fr_prices/<year>.json, delivery days in Paris time, 96 prices a day);
//   · at a fixed price: each quarter's baseload forward at its last quote before delivery
//     (data/history/fr_market_contracts_FR.json) + the profile premium of the curve, or the price entered;
//   · with a pay-as-produced solar PPA covering x % of the volume (default price: the PowerKlock PPA benchmark,
//     data/history/ppa_benchmark.json; shape: the French solar output hour by hour, data/history/fr_hourly), the rest
//     bought on the spot, the surplus sold on the spot.
//   PROJETÉ, over next calendar year, on the forward curve of the day
//   · the baseload price of each month: the site's monthly forward curve (data/history/fr_forward_monthly.json, the
//     one the PPA pricer and the Carbon tool read), Cal+1 from data/fr_market.json;
//   · the shape inside the month: every day of next year takes the 96 day-ahead prices of a real day of the same
//     calendar month in the last 12 full months (same weekday, nearest day of the month; a public holiday takes a
//     Sunday), and the month is scaled by one factor so that its average is the month's forward;
//   · the consumption: the same rule applied to the reader's own curve (same month, same weekday, nearest day);
//   · the solar PPA: the French solar output of the day the prices come from (a sunny day keeps its low prices);
//   · fixed price = Cal+1 baseload + profile premium (volume-weighted projected price − Cal+1), or the price entered.
// Everything is computed in the browser: the file is read by the page (PKLoadCurve, js/tool-carbon.js) and never sent.
// The sample profiles: two synthetic ones (an office, a two-shift plant: invented shapes, said so everywhere) and the
// two Enedis standard profiles the site already holds (data/enedis_profiles, open data, year 2025).
// Energy only: no grid tariff, tax, capacity, guarantee of origin or supplier margin.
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
  const nodot = t => String(t).replace(/\.$/, '');
  const addMonths = (ym, n) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + n, 15)).toISOString().slice(0, 7);
  const BASE = () => (typeof DATA_BASE !== 'undefined' && DATA_BASE ? DATA_BASE : 'data/');
  const get = p => fetch(BASE() + p, { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
  const $ = id => document.getElementById(id);
  const C = { spot: '#4AA3E0', fix: '#B8C9D9', ppa: '#FBBF24', load: '#E6EDF3' };
  const a55 = c => c + '8C';   // the same colour, lighter: a projected figure
  // an amount in euros, written in €, k€ or M€
  const money = v => !ok(v) ? ['–', ''] : Math.abs(v) >= 1e6 ? [nf(v / 1e6, 2), 'M€'] : Math.abs(v) >= 1e4 ? [nf(v / 1e3, 1), 'k€'] : [nf(v, 0), '€'];
  const st = { src: 'office', mwh: 1000, unit: 'auto', fix: null, share: 30, ppa: null, curve: null, info: null, file: null, res: null, next: null };   // fix null = automatic

  const chev = '<svg class="hist-section-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>';
  const ico = d => '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
  const sec = (id, icon, title, meta, body) => '<div class="hist-section hist-section-strong" id="' + id + '"><div class="hist-section-header open" onclick="toggleStrongSection(\'' + id + '\')">' +
    '<div class="hist-section-title">' + ico(icon) + title + '<span class="pk-hs-meta">' + meta + '</span></div>' + chev + '</div><div class="hist-section-body open" id="hs-body-' + id.slice(3) + '">' + body + '</div></div>';
  const kpi = (l, v, u, c, meta) => '<div class="kpi-card"><div class="kpi-label">' + l + '</div><div class="kpi-value">' + v + '<span class="kpi-unit">' + u + '</span></div><div class="kpi-chg">' + (c || '') + '</div>' + (meta ? '<div class="kpi-meta">' + meta + '</div>' : '') + '</div>';
  const card = (cid, title, sub, h, note) => '<div class="chart-container fuel-card" style="margin-bottom:6px"><div class="fuel-card-head"><div><div class="table-title" id="' + cid + '-t">' + title + '</div>' +
    '<div class="fuel-card-sub" id="' + cid + '-sub">' + sub + '</div></div><span class="source-badge">PowerKlock</span></div>' +
    '<div style="position:relative;height:' + h + 'px"><canvas id="' + cid + '"></canvas></div><div class="fuel-note" style="margin-bottom:0">' + note + '</div></div>';
  const opt = (v, l, cur) => '<option value="' + v + '"' + (String(v) === String(cur) ? ' selected' : '') + '>' + l + '</option>';
  const SRC = T('Source : votre courbe · prix day-ahead France (ENTSO-E).', 'Source: your curve · France day-ahead prices (ENTSO-E).');
  const SRC_N = T('Source : votre courbe · prix à terme France (EEX) · forme du day-ahead (ENTSO-E).', 'Source: your curve · France forwards (EEX) · day-ahead shape (ENTSO-E).');
  const SRC_B = T('Source : votre courbe · day-ahead France (ENTSO-E) · prix à terme France (EEX).', 'Source: your curve · France day-ahead (ENTSO-E) · France forwards (EEX).');
  const PROFILES = () => [
    ['office', T('Bureau · profil synthétique', 'Office · synthetic profile')],
    ['plant', T('Usine en 2×8 · profil synthétique', 'Two-shift plant · synthetic profile')],
    ['PRO1', T('Commerce ou bureau ≤ 36 kVA · profil type Enedis 2025', 'Shop or office ≤ 36 kVA · Enedis standard profile 2025')],
    ['RES1', T('Logement · profil type Enedis 2025', 'Home · Enedis standard profile 2025')],
  ];

  function html() {
    return { bar: '<span class="updated-badge" id="pkmk-lc-badge"></span>',
      body:
      sec('hs-pkmk-lc-in', '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>', T('Votre courbe', 'Your curve'), T('un fichier CSV ou un profil d’exemple ; rien ne quitte votre navigateur', 'a CSV file or a sample profile; nothing leaves your browser'),
        '<div class="pkmk-in"><div>' +
          '<label class="cf-drop" id="pkmk-lc-drop"><input type="file" id="pkmk-lc-file" accept=".csv,.txt,.xlsx,.xls" hidden>' +
            '<span class="cf-drop-t">' + T('Déposez votre courbe de consommation ici, ou cliquez pour choisir un fichier', 'Drop your consumption curve here, or click to choose a file') + '</span>' +
            '<span class="cf-drop-s">' + T('CSV ou Excel · deux colonnes : date-heure et valeur · pas de 15 min ou horaire · kWh ou kW · jusqu’à un an', 'CSV or Excel · two columns: date-time and value · 15-min or hourly step · kWh or kW · up to one year') + '</span></label>' +
          '<p class="pkmk-priv">' + T('Le fichier est lu par cette page, dans votre navigateur : il n’est envoyé à aucun serveur et n’est pas conservé.', 'The file is read by this page, in your browser: it is sent to no server and is not kept.') +
            ' <a href="#" id="pkmk-lc-dl">' + T('Télécharger un fichier d’exemple (profil synthétique, CSV)', 'Download a sample file (synthetic profile, CSV)') + '</a></p>' +
          '<p class="pkmk-priv" id="pkmk-lc-info"></p></div>' +
        '<div class="pkmk-fields">' +
          '<label>' + T('Profil d’exemple', 'Sample profile') + '<select id="pkmk-lc-src">' + PROFILES().map(p => opt(p[0], p[1], st.src)).join('') + '</select><small id="pkmk-lc-src-n"></small></label>' +
          '<label>' + T('Volume annuel du profil, MWh', 'Yearly volume of the profile, MWh') + '<input type="number" id="pkmk-lc-mwh" min="1" step="10" value="' + st.mwh + '"><small>' + T('Sans effet sur un fichier déposé.', 'No effect on a dropped file.') + '</small></label>' +
          '<label>' + T('Unité du fichier', 'Unit of the file') + '<select id="pkmk-lc-unit">' + opt('auto', T('automatique (en-tête)', 'automatic (header)'), st.unit) + opt('kwh', 'kWh', st.unit) + opt('kw', 'kW', st.unit) + opt('mwh', 'MWh', st.unit) + opt('w', 'W', st.unit) + '</select><small>&nbsp;</small></label>' +
          '<label>' + T('Prix fixe proposé, €/MWh (facultatif)', 'Fixed price offered, €/MWh (optional)') + '<input type="number" id="pkmk-lc-fix" min="0" step="0.5" placeholder="' + T('automatique', 'automatic') + '"><small id="pkmk-lc-fix-n"></small></label>' +
          '<label>' + T('PPA solaire : part couverte, %', 'Solar PPA: share covered, %') + '<input type="number" id="pkmk-lc-share" min="0" max="100" step="5" value="' + st.share + '"><small>' + T('Part du volume annuel, payée à la production.', 'Share of the yearly volume, paid as produced.') + '</small></label>' +
          '<label>' + T('Prix du PPA solaire, €/MWh', 'Solar PPA price, €/MWh') + '<input type="number" id="pkmk-lc-ppa" min="0" step="0.5"><small id="pkmk-lc-ppa-n"></small></label>' +
        '</div></div>') +
      sec('hs-pkmk-lc-cost', '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>', T('Le coût, trois façons d’acheter', 'The cost, three ways to buy'), T('énergie seule · réalisé sur votre période, projeté sur l’an prochain', 'energy only · actual over your period, projected over next year'),
        '<div class="pklc-duo">' +
          '<div class="pklc-col"><div class="pklc-h" id="pkmk-lc-h-r"><b>' + T('Réalisé', 'Actual') + '</b></div><div class="kpi-strip fuel-kpis" id="pkmk-lc-kpis"></div></div>' +
          '<div class="pklc-col"><div class="pklc-h pklc-h-n" id="pkmk-lc-h-n"><b>' + T('Projeté', 'Projected') + '</b></div><div class="kpi-strip fuel-kpis" id="pkmk-lc-kpis-n"></div></div>' +
        '</div>' +
        '<div class="fuel-grid-2">' +
          card('pkmk-lc-months', T('Coût mensuel · réalisé', 'Monthly cost · actual'), T('k€ par mois : au spot, au prix fixe, avec le PPA solaire', 'k€ per month: on the spot, at the fixed price, with the solar PPA'), 320, SRC_B) +
          card('pkmk-lc-months-n', T('Coût mensuel · projeté', 'Monthly cost · projected'), T('k€ par mois, même échelle : spot attendu, prix fixe, PPA solaire', 'k€ per month, same scale: expected spot, fixed price, solar PPA'), 320, SRC_N) +
        '</div>') +
      sec('hs-pkmk-lc-hours', '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>', T('Les heures qui coûtent le plus', 'The hours that cost most'), T('réalisé · au prix spot, quart d’heure par quart d’heure', 'actual · at the spot price, quarter-hour by quarter-hour'),
        '<div class="fuel-grid-2">' +
          card('pkmk-lc-hod', T('La facture spot par heure de la journée', 'The spot bill by hour of the day'), T('part de la facture (barres) et prix moyen payé (trait)', 'share of the bill (bars) and average price paid (line)'), 300, SRC) +
          card('pkmk-lc-day', T('La journée la plus chère', 'The most expensive day'), '', 300, SRC) +
        '</div>' +
        '<div class="chart-container fuel-card" style="margin:14px 0 6px"><div class="fuel-card-head"><div><div class="table-title">' + T('Les dix heures les plus chères', 'The ten most expensive hours') + '</div>' +
          '<div class="fuel-card-sub">' + T('consommation de l’heure × prix spot de ses quatre quarts d’heure', 'consumption of the hour × spot price of its four quarter-hours') + '</div></div><span class="source-badge">PowerKlock</span></div>' +
          '<div class="table-wrap" style="overflow-x:auto"><table class="data-table" id="pkmk-lc-top"></table></div><div class="fuel-note" style="margin-bottom:0">' + SRC + '</div></div>') +
      sec('hs-pkmk-lc-hedge', '<path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/>', T('L’effet de la couverture', 'The hedge effect'), T('le prix payé chaque mois, avec et sans couverture, réalisé puis projeté', 'the price paid each month, with and without a hedge, actual then projected'),
        card('pkmk-lc-price', T('Prix moyen payé chaque mois', 'Average price paid each month'), T('€/MWh consommé : spot, prix fixe, PPA solaire et spot', '€/MWh consumed: spot, fixed price, solar PPA and spot'), 300, SRC_B) +
        '<details class="pk-meth"><summary>' + T('Méthode et sources', 'Method and sources') + '</summary><div class="pk-meth-b" id="pkmk-lc-meth"></div></details>') };
  }

  // ── Paris time of a UTC instant (summer time from the last Sunday of March to the last Sunday of October, 01:00 UTC) ──
  const lastSun = (y, m) => { const d = new Date(Date.UTC(y, m + 1, 0)); return Date.UTC(y, m, d.getUTCDate() - d.getUTCDay(), 1); };
  const parisOff = ms => { const y = new Date(ms).getUTCFullYear(); return ms >= lastSun(y, 2) && ms < lastSun(y, 9) ? 7200e3 : 3600e3; };

  // ── data of the site ──
  const cache = {};
  const once = (k, f) => cache[k] || (cache[k] = f());
  const prices = y => once('p' + y, () => get('history/fr_prices/' + y + '.json').then(j => (j && j.days) || {}));
  const hourly = y => once('h' + y, () => get('history/fr_hourly/' + y + '.json').then(j => (j && j.days) || {}));
  const dayAvg = () => once('avg', () => get('history/summary_fr.json').then(j => { const o = {}; (((j || {}).zones || {}).FR || []).forEach(r => { o[r.d] = r.avg; }); return o; }));
  const calName = c => String(c || '').replace(/^FR\s+/, '').replace(/\s*base$/i, '').replace(/^Cal(\d{4})$/, 'Cal $1');
  const market = () => once('mkt', () => Promise.all([get('fr_market.json'), get('history/ppa_benchmark.json')]).then(([m, b]) => {
    const y1 = ((m && m.forwardCurve) || []).find(x => x.tenor === 'Y+1'), ks = Object.keys((b && b.days) || {}).sort(), last = ks[ks.length - 1], bd = last ? b.days[last] : null;
    const yr = y1 && (String(y1.contract).match(/(20\d\d)/) || [])[1];
    return { cal: y1 && ok(y1.value) && yr ? { v: y1.value, name: calName(y1.contract), d: y1.date, year: +yr } : null,
      ppa: bd && bd.solar && ok(bd.solar.ppa) ? { v: bd.solar.ppa, d: last, tenor: bd.tenor } : null }; }));
  // the site's forward curve month by month (scripts/build_forward_monthly.py): the month contract when liquid, else its
  // quarter or its Cal spread by day-ahead ratios, every listed contract matched again
  const fwdMonths = () => once('fm', () => get('history/fr_forward_monthly.json').then(j => (j && j.months ? j : null)));
  // baseload quarters at their last quote before delivery ('2026Q1' → { v, d }): the fixed price of the past
  const quarters = () => once('qc', () => get('history/fr_market_contracts_FR.json').then(j => { const o = {};
    Object.entries((j && j.FR) || {}).forEach(([k, c]) => {
      if (!c || c.kind !== 'quarter' || /Peak$/.test(k) || !c.points || !c.deliveryStart) return;
      const ks = Object.keys(c.points).filter(d => d < c.deliveryStart).sort(), d = ks[ks.length - 1];
      if (d && ok(c.points[d])) o[c.deliveryStart.slice(0, 4) + 'Q' + (Math.floor((+c.deliveryStart.slice(5, 7) - 1) / 3) + 1)] = { v: c.points[d], d };
    });
    return o; }));
  const qKey = d => d.slice(0, 4) + 'Q' + (Math.floor((+d.slice(5, 7) - 1) / 3) + 1);

  // ── the calendar: French public holidays (a holiday is priced, and consumed, like a Sunday) ──
  const easter = y => { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30,
    i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451); return Date.UTC(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, (h + l - 7 * m + 114) % 31 + 1); };
  const HOL = {};
  const holidays = y => HOL[y] || (HOL[y] = new Set(['01-01', '05-01', '05-08', '07-14', '08-15', '11-01', '11-11', '12-25'].map(x => y + '-' + x)
    .concat([1, 39, 50].map(n => new Date(easter(y) + n * 864e5).toISOString().slice(0, 10)))));   // Easter Monday, Ascension, Whit Monday
  const dayClass = d => (holidays(+d.slice(0, 4)).has(d) ? 0 : new Date(d + 'T12:00:00Z').getUTCDay());   // 0 Sunday or holiday … 6 Saturday
  const tag = d => ({ d, dom: +d.slice(8, 10), c: dayClass(d) });
  // the day of a month that stands for another: same weekday (a holiday = a Sunday), nearest day of the month
  const pick = (cands, c, dom) => { let best = null, bs = Infinity;
    cands.forEach(x => { const s = (x.c === c ? 0 : (x.c > 0 && x.c < 6) === (c > 0 && c < 6) ? 100 : 1000) + Math.abs(x.dom - dom); if (s < bs) { bs = s; best = x; } });
    return best; };

  // ── sample profiles ──
  // the two synthetic shapes: invented, not a measured consumption (said in the list, under the list and in the file)
  const SYN = {
    office: (dow, h, doy) => { const heat = 1 + 0.45 * Math.max(0, Math.cos((doy - 15) / 365 * 2 * Math.PI)), cool = 1 + 0.25 * Math.max(0, Math.cos((doy - 200) / 365 * 2 * Math.PI) - 0.4);
      const wd = dow > 0 && dow < 6, open = wd && h >= 7 && h < 19.5;
      return 55 + (open ? 150 * (h < 8 || h > 18.5 ? 0.55 : 1) * heat * cool : 0) + (wd && h >= 5 && h < 7 ? 60 * heat : 0); },
    plant: (dow, h, doy) => { const wd = dow > 0 && dow < 6, shift = wd && h >= 5 && h < 21, aug = doy >= 213 && doy < 228;
      return aug ? 22 : shift ? 100 * (h < 5.5 || h >= 20.5 ? 0.7 : 1) * (h >= 12.5 && h < 13.25 ? 0.8 : 1) : wd ? 30 : 20; },
  };
  // the last 12 full months that have day-ahead prices
  async function lastMonths() {
    const y = new Date().getUTCFullYear(), all = Object.assign({}, await prices(y - 1), await prices(y)), ks = Object.keys(all).sort();
    if (!ks.length) return [];
    const m0 = ks[ks.length - 1].slice(0, 7), a = addMonths(m0, -12), b = addMonths(m0, -1);
    return ks.filter(d => d.slice(0, 7) >= a && d.slice(0, 7) <= b);
  }
  async function synthetic(kind, mwh) {
    const ds = await lastMonths(), f = SYN[kind], cv = new Map(); let tot = 0;
    ds.forEach(d => { const t = new Date(d + 'T12:00:00Z'), dow = t.getUTCDay(), doy = Math.floor((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5), a = new Float64Array(96);
      for (let q = 0; q < 96; q++) { a[q] = f(dow, q / 4, doy) / 4; tot += a[q]; }
      cv.set(d, a); });
    const k = tot ? mwh * 1000 * (ds.length / 365) / tot : 0;
    cv.forEach(a => { for (let q = 0; q < 96; q++) a[q] *= k; });
    return cv;
  }
  async function enedis(code, mwh) {
    const j = await get('enedis_profiles/' + code + '.json'); if (!j || !j.v) return null;
    const t0 = Date.parse(j.t0), step = (j.step_min || 15) * 60000, cv = new Map(); let tot = 0;
    j.v.forEach((v, i) => { if (!ok(v)) return; const loc = new Date(t0 + i * step + parisOff(t0 + i * step)), d = loc.toISOString().slice(0, 10), q = Math.floor((loc.getUTCHours() * 60 + loc.getUTCMinutes()) / 15);
      let a = cv.get(d); if (!a) { a = new Float64Array(96); cv.set(d, a); } a[q] += v; tot += v; });
    const k = tot ? mwh * 1000 / tot : 0;
    cv.forEach(a => { for (let q = 0; q < 96; q++) a[q] *= k; });
    return cv;
  }
  async function sampleCurve() {
    const mwh = Math.max(1, +st.mwh || 1000);
    return SYN[st.src] ? synthetic(st.src, mwh) : enedis(st.src, mwh);
  }
  // the downloadable sample: the synthetic office over the last 12 full months, quarter-hours, kWh
  async function download() {
    const cv = await synthetic('office', 1000), rows = ['PROFIL SYNTHETIQUE PowerKlock - bureau fictif - pas une consommation mesuree / SYNTHETIC profile - made-up office - not a metered consumption', 'timestamp;kWh'];
    [...cv.keys()].sort().forEach(d => { const a = cv.get(d); for (let q = 0; q < 96; q++) rows.push(d + ' ' + String(Math.floor(q / 4)).padStart(2, '0') + ':' + String(q % 4 * 15).padStart(2, '0') + ';' + a[q].toFixed(2)); });
    const url = URL.createObjectURL(new Blob([rows.join('\n') + '\n'], { type: 'text/csv;charset=utf-8' })), a = document.createElement('a');
    a.href = url; a.download = 'powerklock_exemple_synthetique_bureau.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  // ── the computation: every quarter-hour of a consumption at the price of the same quarter-hour ──
  // items: one per delivery day { d, a: kWh of its 96 quarter-hours, p: its 96 prices, s: French solar output of its
  // 24 hours, base: its baseload price, fq: the forward quarter of the day (réalisé only) }
  function tally(items, share, ppaP, detail) {
    // solar shape: the French output of the hour (MW), nil when the price is negative (output stopped and not paid)
    let E = 0, raw = 0, noSolar = 0;
    items.forEach(it => { const a = it.a, p = it.p, s = it.s; if (!s) noSolar++;
      for (let q = 0; q < 96; q++) { if (!ok(p[q])) continue; E += a[q]; if (s && p[q] >= 0) raw += Math.max(0, s[q >> 2] || 0); } });
    const k = raw ? share * E / raw : 0;
    const months = {}, hod = Array.from({ length: 24 }, () => ({ e: 0, c: 0 })), hrs = [];
    let spot = 0, ppaPay = 0, resid = 0, cover = 0, surplus = 0, sVol = 0, best = null, baseS = 0, baseN = 0, slots = 0;
    items.forEach(it => {
      const d = it.d, a = it.a, p = it.p, s = it.s, m = months[d.slice(0, 7)] || (months[d.slice(0, 7)] = { e: 0, spot: 0, ppa: 0, n: 0, fqE: 0, fqMiss: 0 });
      let dc = 0, de = 0; m.n++;
      if (ok(it.base)) { baseS += it.base; baseN++; }
      for (let h = 0; h < 24; h++) {
        let he = 0, hc = 0;
        for (let q = h * 4; q < h * 4 + 4; q++) {
          if (!ok(p[q])) continue;
          const e = a[q], c = e * p[q] / 1000, sv = s && p[q] >= 0 ? k * Math.max(0, s[h] || 0) : 0;
          const pc = sv * ppaP / 1000 + (e - sv) * p[q] / 1000;
          he += e; hc += c; slots++; sVol += sv; cover += Math.min(e, sv); surplus += Math.max(0, sv - e);
          ppaPay += sv * ppaP / 1000; resid += (e - sv) * p[q] / 1000; m.ppa += pc;
        }
        hod[h].e += he; hod[h].c += hc; m.e += he; m.spot += hc; dc += hc; de += he; spot += hc;
        if (detail && he > 0) hrs.push({ d, h, e: he, c: hc });
      }
      if (ok(it.fq)) m.fqE += de * it.fq; else m.fqMiss += de;
      if (!best || dc > best.c) best = { d, c: dc };
    });
    hrs.sort((x, y) => y.c - x.c);
    const ms = Object.keys(months).sort().map(mk => { const m = months[mk], dim = new Date(Date.UTC(+mk.slice(0, 4), +mk.slice(5, 7), 0)).getUTCDate();
      return Object.assign(m, { m: mk, full: m.n >= dim - 1, uSpot: m.e ? m.spot / m.e * 1000 : null, uPpa: m.e ? m.ppa / m.e * 1000 : null }); });
    const amp = key => { const v = ms.filter(m => m.full && ok(m[key])).map(m => m[key]); return v.length > 1 ? Math.max(...v) - Math.min(...v) : null; };
    return { E, spot, unit: E ? spot / E * 1000 : null, ppa: ppaPay + resid, ppaPay, resid, sVol, cover, surplus, noSolar,
      base: baseN ? baseS / baseN : null, months: ms, hod, top: hrs.slice(0, 10), best, k, ampSpot: amp('uSpot'), ampPpa: amp('uPpa'), slots };
  }
  const inputs = () => ({ fix: ok(st.fix) && st.fix !== '' && +st.fix > 0 ? +st.fix : null, share: Math.min(100, Math.max(0, +st.share || 0)) / 100, ppaP: +st.ppa });

  // RÉALISÉ: the curve on its own days
  async function compute(mk) {
    const cv = st.curve; if (!cv || !cv.size) return null;
    const all = [...cv.keys()].sort(), years = [...new Set(all.map(d => +d.slice(0, 4)))];
    const P = {}, H = {}, inp = inputs();
    (await Promise.all(years.map(prices))).forEach(o => Object.assign(P, o));
    (await Promise.all(years.map(hourly))).forEach(o => Object.assign(H, o));
    const avg = await dayAvg(), Q = inp.fix == null ? await quarters() : {};
    const days = all.filter(d => Array.isArray(P[d]) && P[d].length === 96 && P[d].some(ok));
    if (!days.length) return { none: true, from: all[0], to: all[all.length - 1] };
    const r = tally(days.map(d => ({ d, a: cv.get(d), p: P[d], s: H[d] && H[d].s, base: avg[d], fq: Q[qKey(d)] ? Q[qKey(d)].v : null })), inp.share, inp.ppaP, true);
    // fixed price: the one entered, else each quarter's baseload forward at its last quote before delivery + the
    // profile premium of the curve (its volume-weighted spot price − the period's baseload price); a quarter without
    // a quote (before the end of 2022) takes today's Cal+1
    const cal = mk.cal ? mk.cal.v : null;
    r.prem = ok(r.unit) && ok(r.base) ? r.unit - r.base : null;
    r.userFix = inp.fix != null;
    let fqE = 0, miss = 0;
    r.months.forEach(m => { fqE += m.fqE; miss += m.fqMiss;
      m.fixed = r.userFix ? m.e * inp.fix / 1000 : ok(r.prem) && (m.fqMiss < 1e-9 || ok(cal)) ? (m.fqE + m.fqMiss * (cal || 0) + m.e * r.prem) / 1000 : null;
      m.uFix = m.e && ok(m.fixed) ? m.fixed / m.e * 1000 : null; });
    r.fixed = r.months.every(m => ok(m.fixed)) ? r.months.reduce((s, m) => s + m.fixed, 0) : null;
    r.fixU = r.E && ok(r.fixed) ? r.fixed / r.E * 1000 : null;
    r.fwd = r.userFix || !r.E || (miss > 1e-9 && !ok(cal)) ? null : (fqE + miss * (cal || 0)) / r.E;   // the average forward quarter, volume-weighted
    r.fqMiss = r.E ? miss / r.E : 0;
    const qs = [...new Set(days.map(qKey))].filter(k => Q[k]);
    r.quarters = qs.map(k => ({ k, v: Q[k].v, d: Q[k].d }));
    return Object.assign(r, { days, from: days[0], to: days[days.length - 1], skipped: all.length - days.length, P, H });
  }

  // PROJETÉ: the same consumption over next calendar year, on the forward curve of the day
  async function project(mk) {
    const cv = st.curve, fm = await fwdMonths();
    if (!cv || !cv.size) return null;
    if (!fm || !mk.cal) return { none: 'fwd' };
    const N = mk.cal.year, inp = inputs(), ref = await lastMonths();
    if (!ref.length) return { none: 'shape' };
    const ry = [...new Set(ref.map(d => +d.slice(0, 4)))], P = {}, H = {};
    (await Promise.all(ry.map(prices))).forEach(o => Object.assign(P, o));
    (await Promise.all(ry.map(hourly))).forEach(o => Object.assign(H, o));
    // per calendar month: the days the prices come from, and the reader's own days (the most recent year that has
    // at least a week of that month)
    const refBy = {}, own = {};
    ref.forEach(d => { if (Array.isArray(P[d]) && P[d].length === 96 && P[d].some(ok)) (refBy[+d.slice(5, 7)] || (refBy[+d.slice(5, 7)] = [])).push(tag(d)); });
    [...cv.keys()].sort().forEach(d => { const m = +d.slice(5, 7), y = d.slice(0, 4), o = own[m] || (own[m] = {}); (o[y] || (o[y] = [])).push(tag(d)); });
    const items = [], rows = [], left = [];
    for (let m = 1; m <= 12; m++) {
      const mk2 = N + '-' + String(m).padStart(2, '0'), F = fm.months[mk2], rb = refBy[m];
      const oy = own[m] ? Object.keys(own[m]).sort().reverse().find(y => own[m][y].length >= 7) : null;
      if (!F || !ok(F.value) || !rb || !oy) { left.push(mk2); continue; }
      const dim = new Date(Date.UTC(N, m, 0)).getUTCDate(), mine = [];
      let S = 0, n = 0;
      for (let dd = 1; dd <= dim; dd++) {
        const d = mk2 + '-' + String(dd).padStart(2, '0'), c = dayClass(d), rp = pick(rb, c, dd), rl = pick(own[m][oy], c, dd);
        P[rp.d].forEach(v => { if (ok(v)) { S += v; n++; } });
        mine.push({ d, a: cv.get(rl.d), p0: P[rp.d], s: H[rp.d] && H[rp.d].s });
      }
      // one factor for the month: the average of its shaped prices is the month's forward
      const avg0 = n ? S / n : null, k = ok(avg0) && avg0 > 0 ? F.value / avg0 : null;
      mine.forEach(it => { it.p = k == null ? it.p0.map(v => (ok(v) ? F.value : null)) : it.p0.map(v => (ok(v) ? v * k : null));
        let s = 0, c = 0; it.p.forEach(v => { if (ok(v)) { s += v; c++; } }); it.base = c ? s / c : null; items.push(it); });
      rows.push({ m: mk2, F: F.value, from: F.from, ref: rb[0].d.slice(0, 7), k, own: oy + '-' + String(m).padStart(2, '0') });
    }
    if (!items.length) return { none: 'months', left };
    const r = tally(items, inp.share, inp.ppaP, false);
    // fixed price: the one entered, else Cal+1 baseload + the profile premium (what this consumption is worth on the
    // forward curve − Cal+1), split between the season (more volume in dear months) and the shape inside the month
    const byM = {}; rows.forEach(x => { byM[x.m] = x; });
    let eF = 0; r.months.forEach(m => { m.F = byM[m.m].F; eF += m.e * m.F; byM[m.m].e = m.e; byM[m.m].u = m.uSpot; });
    r.cal = mk.cal.v; r.prem = ok(r.unit) ? r.unit - r.cal : null;
    r.season = r.E ? eF / r.E - r.cal : null; r.shape = ok(r.prem) && ok(r.season) ? r.prem - r.season : null;
    r.userFix = inp.fix != null; r.fixU = r.userFix ? inp.fix : r.unit;
    r.months.forEach(m => { m.fixed = ok(r.fixU) ? m.e * r.fixU / 1000 : null; m.uFix = r.fixU; });
    r.fixed = ok(r.fixU) ? r.E * r.fixU / 1000 : null;
    const ks = rows.map(x => x.k).filter(ok);
    return Object.assign(r, { year: N, asOf: fm.asOf || mk.cal.d, rows, left, kMin: ks.length ? Math.min(...ks) : null, kMax: ks.length ? Math.max(...ks) : null,
      refFrom: ref[0].slice(0, 7), refTo: ref[ref.length - 1].slice(0, 7) });
  }

  // ── drawing ──
  const unitOf = (r, v) => nf(r.E ? v / r.E * 1000 : null, 1) + ' €/MWh';
  const VS_R = () => T('vs réalisé', 'vs actual');
  function kpis(r, n) {
    const host = $('pkmk-lc-kpis'); if (!host) return;
    const mS = money(r.spot), mF = money(r.fixed), mP = money(r.ppa), sh = Math.round(+st.share || 0);
    const vsS = T('vs spot', 'vs spot');
    host.innerHTML =
      kpi(T('Au spot day-ahead', 'On the day-ahead spot'), mS[0], mS[1], chg(r.unit, r.base, T('vs prix base de la période', 'vs the period’s baseload price')),
        unitOf(r, r.spot) + T(' · base ', ' · baseload ') + nf(r.base, 1) + ' €/MWh') +
      kpi(r.userFix ? T('Au prix fixe saisi', 'At the fixed price entered') : T('Au prix fixe · trimestres à terme', 'At a fixed price · forward quarters'), mF[0], mF[1], chg(r.fixed, r.spot, vsS),
        r.userFix ? nf(r.fixU, 2) + ' €/MWh' : !ok(r.fixed) ? T('prix à terme indisponible', 'forward price not available')
          : nf(r.fixU, 1) + T(' €/MWh : trimestres base ', ' €/MWh: baseload quarters ') + nf(r.fwd, 1) + T(', prime de profil ', ', profile premium ') + sg(r.prem, 1)) +
      kpi(T('PPA solaire ', 'Solar PPA ') + sh + T(' % + spot', ' % + spot'), mP[0], mP[1], chg(r.ppa, r.spot, vsS),
        unitOf(r, r.ppa) + T(' · PPA ', ' · PPA ') + nf(+st.ppa, 2) + ' €/MWh') +
      kpi(T('Amplitude mensuelle du prix · avec PPA', 'Monthly price range · with PPA'), nf(r.ampPpa, 1), '€/MWh', chg(r.ampPpa, r.ampSpot, T('vs tout au spot', 'vs all on spot')),
        T('mois le plus cher − le moins cher · ', 'dearest − cheapest month · ') + nf(r.E ? r.cover / r.E * 100 : null, 0) + T(' % de la consommation couverte à l’heure près', ' % of the consumption covered hour by hour'));
    const hr = $('pkmk-lc-h-r');
    if (hr) hr.innerHTML = '<b>' + T('Réalisé', 'Actual') + '</b> ' + nodot(dmy(r.from, true)) + ' – ' + nodot(dmy(r.to, true)) + ' · ' + nf(r.E / 1000, 0) + ' MWh';
    // next year: every card against the same option over the reader's own period (in €/MWh: the volumes can differ)
    const hn = $('pkmk-lc-kpis-n'), hh = $('pkmk-lc-h-n'); if (!hn) return;
    if (!n || n.none) {
      if (hh) hh.innerHTML = '<b>' + T('Projeté', 'Projected') + '</b>';
      hn.innerHTML = '<p class="fuel-note pklc-none" data-pk-nofold>' + (n && n.none === 'months' ? T('Aucun mois à projeter : il faut au moins une semaine de consommation dans un mois.', 'No month to project: a month needs at least a week of consumption.')
        : n && n.none === 'shape' ? T('Projection indisponible : pas de prix day-ahead récents pour la forme horaire.', 'Projection not available: no recent day-ahead prices for the hourly shape.')
          : T('Projection indisponible : les prix à terme ne sont pas lisibles (ils sont réservés aux comptes connectés).', 'Projection not available: the forward prices cannot be read (they are for signed-in accounts).')) + '</p>';
      return;
    }
    const nS = money(n.spot), nF = money(n.fixed), nP = money(n.ppa), calN = mkName(n);
    if (hh) hh.innerHTML = '<b>' + T('Projeté ', 'Projected ') + n.year + '</b> ' + T('sur les forwards au ', 'on the forwards of ') + nodot(dmy(n.asOf, true)) + ' · ' + nf(n.E / 1000, 0) + ' MWh' +
      (n.left.length ? ' · ' + n.months.length + T(' mois sur 12', n.months.length > 1 ? ' months of 12' : ' month of 12') : '');
    hn.innerHTML =
      kpi(T('Spot attendu', 'Expected spot'), nS[0], nS[1], chg(n.unit, r.unit, VS_R()), unitOf(n, n.spot) + ' · ' + calN + T(' base ', ' baseload ') + nf(n.cal, 2) + ' €/MWh') +
      kpi(n.userFix ? T('Au prix fixe saisi', 'At the fixed price entered') : T('Prix fixe · ', 'Fixed price · ') + calN + T(' + prime de profil', ' + profile premium'), nF[0], nF[1], chg(n.fixU, r.fixU, VS_R()),
        n.userFix ? nf(n.fixU, 2) + T(' €/MWh · valeur de votre profil sur les forwards : ', ' €/MWh · value of your profile on the forwards: ') + nf(n.unit, 1) + ' €/MWh'
          : nf(n.fixU, 1) + ' €/MWh : ' + calN + ' ' + nf(n.cal, 2) + T(', prime ', ', premium ') + sg(n.prem, 1) + T(' (saison ', ' (season ') + sg(n.season, 1) + T(', forme ', ', shape ') + sg(n.shape, 1) + ')') +
      kpi(T('PPA solaire ', 'Solar PPA ') + sh + T(' % + spot attendu', ' % + expected spot'), nP[0], nP[1], chg(n.E ? n.ppa / n.E : null, r.E ? r.ppa / r.E : null, VS_R()),
        unitOf(n, n.ppa) + T(' · spot attendu ', ' · expected spot ') + nf(n.unit, 1) + ' €/MWh') +
      kpi(T('Amplitude mensuelle du prix · avec PPA', 'Monthly price range · with PPA'), nf(n.ampPpa, 1), '€/MWh', chg(n.ampPpa, r.ampPpa, VS_R()),
        T('tout au spot attendu : ', 'all on expected spot: ') + nf(n.ampSpot, 1) + ' €/MWh · ' + nf(n.E ? n.cover / n.E * 100 : null, 0) + T(' % couverts à l’heure près', ' % covered hour by hour'));
  }
  const mkName = n => 'Cal ' + n.year;
  const legendBottom = extra => ({ display: true, position: 'bottom', labels: Object.assign({ color: C_TX2, font: { size: 10 }, boxWidth: 10, padding: 10 }, extra || {}) });
  const mLab = m => nodot(my(m.m)) + (m.full ? '' : '*');
  // the two monthly charts share one scale: a bar of the same height is the same cost on both
  const kMax = (r, n) => { const v = []; [r, n].forEach(x => { if (x && x.months) x.months.forEach(m => ['spot', 'fixed', 'ppa'].forEach(k => { if (ok(m[k])) v.push(m[k] / 1000); })); }); return v.length ? Math.max(...v) * 1.05 : undefined; };
  function monthChart(id, r, top, proj, file) {
    const sh = Math.round(+st.share || 0), ds = (label, key, col) => ({ label, data: r.months.map(m => (ok(m[key]) ? +(m[key] / 1000).toFixed(2) : null)), backgroundColor: proj ? a55(col) : col, borderColor: col, borderWidth: proj ? 1 : 0, pkKeepColor: true });
    _fuelChart(id, { type: 'bar', data: { labels: r.months.map(mLab), datasets: [ds(proj ? T('Spot attendu', 'Expected spot') : T('Spot day-ahead', 'Day-ahead spot'), 'spot', C.spot), ds(T('Prix fixe', 'Fixed price'), 'fixed', C.fix), ds(T('PPA solaire ', 'Solar PPA ') + sh + ' % + spot', 'ppa', C.ppa)] },
      options: _fuelOpts({ scales: { x: _fuelXAxis(), y: _fuelAxis('k€', { beginAtZero: true, suggestedMax: top }) },
        plugins: { legend: legendBottom(), zoom: false, tooltip: { callbacks: { label: c => c.dataset.label + T(' : ', ': ') + nf(c.parsed.y, 1) + ' k€',
          footer: it => { const m = r.months[it[0].dataIndex]; return nf(m.e / 1000, 1) + ' MWh · ' + m.n + T(' jours', ' days') + (proj ? T(' · prix à terme ', ' · forward ') + nf(m.F, 2) + ' €/MWh' : ''); } } } } }) }, file);
  }
  function monthCharts(r, n) {
    const top = kMax(r, n);
    monthChart('pkmk-lc-months', r, top, false, 'load-cost-months');
    const t = $('pkmk-lc-months-t'), sub = $('pkmk-lc-months-sub');
    if (t) t.textContent = T('Coût mensuel · réalisé', 'Monthly cost · actual');
    if (sub) sub.textContent = T('k€ par mois : au spot, au prix fixe, avec le PPA solaire', 'k€ per month: on the spot, at the fixed price, with the solar PPA') + (r.months.some(m => !m.full) ? T(' (* mois incomplet)', ' (* partial month)') : '');
    const tn = $('pkmk-lc-months-n-t'), sn = $('pkmk-lc-months-n-sub'), cn = $('pkmk-lc-months-n');
    if (!n || n.none) { const c = cn && window.Chart && Chart.getChart && Chart.getChart(cn); if (c) c.destroy();   // no forward curve: no chart
      if (sn) sn.textContent = T('Projection indisponible.', 'Projection not available.'); return; }
    monthChart('pkmk-lc-months-n', n, top, true, 'load-cost-months-next');
    if (tn) tn.textContent = T('Coût mensuel · projeté ', 'Monthly cost · projected ') + n.year;
    if (sn) sn.textContent = T('k€ par mois, même échelle · sur les forwards au ', 'k€ per month, same scale · on the forwards of ') + nodot(dmy(n.asOf, true));
  }
  function hodChart(r) {
    const labels = r.hod.map((_, h) => h + ' h');
    _fuelChart('pkmk-lc-hod', { type: 'bar', data: { labels, datasets: [
      { label: T('Prix moyen payé, €/MWh', 'Average price paid, €/MWh'), type: 'line', yAxisID: 'y1', data: r.hod.map(x => x.e ? +(x.c / x.e * 1000).toFixed(2) : null), borderColor: C.load, backgroundColor: C.load, borderWidth: 1.5, pointRadius: 0, pkSteps: true, pkKeepColor: true, order: 0 },
      { label: T('Part de la facture spot, %', 'Share of the spot bill, %'), yAxisID: 'y', data: r.hod.map(x => +(r.spot ? x.c / r.spot * 100 : 0).toFixed(2)), backgroundColor: C.spot, borderWidth: 0, pkKeepColor: true, order: 1 }] },
      options: _fuelOpts({ scales: { x: Object.assign(_fuelXAxis(), { title: { display: true, text: T('heure de la journée (Paris)', 'hour of the day (Paris)'), color: C_TX3, font: { size: 10 } } }),
        y: _fuelAxis(T('% de la facture', '% of the bill'), { beginAtZero: true }), y1: _fuelAxis('€/MWh', { position: 'right', grid: { drawOnChartArea: false } }) },
        plugins: { legend: legendBottom(), zoom: false } }) }, 'load-cost-hours');
  }
  function dayChart(r) {
    const d = r.best.d, a = st.curve.get(d), p = r.P[d], s = r.H[d] && r.H[d].s;
    const labels = Array.from({ length: 96 }, (_, q) => String(q >> 2).padStart(2, '0') + ':' + String(q % 4 * 15).padStart(2, '0'));
    const sets = [
      { label: T('Prix spot, €/MWh', 'Spot price, €/MWh'), yAxisID: 'y1', data: p.map(v => (ok(v) ? v : null)), borderColor: C.spot, backgroundColor: C.spot, borderWidth: 1.5, pointRadius: 0, pkSteps: true, pkKeepColor: true },
      { label: T('Consommation, kW', 'Consumption, kW'), yAxisID: 'y', data: Array.from(a, v => +(v * 4).toFixed(2)), borderColor: C.load, backgroundColor: C.load, borderWidth: 1.5, pointRadius: 0, tension: 0, pkKeepColor: true }];
    if (s && r.k) sets.push({ label: T('Production du PPA solaire, kW', 'Solar PPA output, kW'), yAxisID: 'y', data: labels.map((_, q) => (ok(p[q]) && p[q] >= 0 ? +(r.k * Math.max(0, s[q >> 2] || 0) * 4).toFixed(2) : 0)), borderColor: C.ppa, backgroundColor: C.ppa, borderWidth: 1.5, pointRadius: 0, tension: 0, pkKeepColor: true });
    _fuelChart('pkmk-lc-day', { type: 'line', data: { labels, datasets: sets },
      options: _fuelOpts({ scales: { x: _fuelXAxis(), y: _fuelAxis('kW', { beginAtZero: true }), y1: _fuelAxis('€/MWh', { position: 'right', grid: { drawOnChartArea: false } }) }, plugins: { legend: legendBottom(), zoom: false } }) }, 'load-cost-day');
    const m = money(r.best.c), t = $('pkmk-lc-day-t'), sub = $('pkmk-lc-day-sub');
    if (t) t.textContent = T('La journée la plus chère : ', 'The most expensive day: ') + dmy(d, true);
    if (sub) sub.textContent = m[0] + ' ' + m[1] + T(' au spot ce jour-là · consommation, prix au quart d’heure', ' on the spot that day · consumption, quarter-hour price') + (s && r.k ? T(', production du PPA', ', PPA output') : '');
  }
  function topTable(r) {
    const el = $('pkmk-lc-top'); if (!el) return;
    el.innerHTML = '<thead><tr><th>' + T('Jour de livraison', 'Delivery day') + '</th><th class="num">' + T('Heure', 'Hour') + '</th><th class="num">' + T('Prix spot moyen, €/MWh', 'Average spot price, €/MWh') + '</th><th class="num">' + T('Consommation, kWh', 'Consumption, kWh') +
      '</th><th class="num">' + T('Coût, €', 'Cost, €') + '</th><th class="num">' + T('Part de la facture', 'Share of the bill') + '</th></tr></thead><tbody>' +
      r.top.map(x => '<tr><td>' + dmy(x.d, true) + '</td><td class="num">' + x.h + ' h – ' + (x.h + 1) + ' h</td><td class="num">' + nf(x.e ? x.c / x.e * 1000 : null, 1) + '</td><td class="num">' + nf(x.e, 0) + '</td><td class="num">' + nf(x.c, 0) +
        '</td><td class="num">' + nf(r.spot ? x.c / r.spot * 100 : null, 2) + ' %</td></tr>').join('') + '</tbody>';
  }
  function unitChart(r, n) {
    const sh = Math.round(+st.share || 0), pm = r.months, nm = n && !n.none ? n.months : [];
    const past = key => pm.map(m => (ok(m[key]) ? +m[key].toFixed(2) : null)).concat(nm.map(() => null));
    const next = key => pm.map(() => null).concat(nm.map(m => (ok(m[key]) ? +m[key].toFixed(2) : null)));
    const ln = (label, data, col, proj) => ({ label, data, borderColor: col, backgroundColor: col, borderWidth: 1.8, pointRadius: 2.5, tension: 0, borderDash: proj ? [5, 4] : [], spanGaps: false, pkKeepColor: true, pkProj: !!proj });
    const names = [[T('Spot day-ahead', 'Day-ahead spot'), 'uSpot', C.spot], [T('PPA solaire ', 'Solar PPA ') + sh + ' % + spot', 'uPpa', C.ppa], [T('Prix fixe', 'Fixed price'), 'uFix', C.fix]];
    const sets = names.map(x => ln(x[0], past(x[1]), x[2], false)).concat(nm.length ? names.map(x => ln(x[0] + T(' · projeté', ' · projected'), next(x[1]), x[2], true)) : []);
    _fuelChart('pkmk-lc-price', { type: 'line', data: { labels: pm.map(mLab).concat(nm.map(mLab)), datasets: sets },
      options: _fuelOpts({ scales: { x: _fuelXAxis(), y: _fuelAxis(T('€/MWh consommé', '€/MWh consumed')) }, plugins: { legend: legendBottom({ filter: (it, d) => !d.datasets[it.datasetIndex].pkProj }), zoom: false, pkSteps: false,
        tooltip: { callbacks: { label: c => c.dataset.label + T(' : ', ': ') + nf(c.parsed.y, 1) + ' €/MWh' } } } }) }, 'load-cost-unit');
    const sub = $('pkmk-lc-price-sub');
    if (sub) sub.textContent = T('€/MWh consommé · trait plein : réalisé', '€/MWh consumed · solid: actual') + (nm.length ? T(' ; tirets : projeté ', '; dashed: projected ') + n.year + T(' sur les forwards au ', ' on the forwards of ') + nodot(dmy(n.asOf, true)) : '');
  }
  function method(r, n, mk) {
    const el = $('pkmk-lc-meth'); if (!el) return;
    const cal = mk.cal ? mk.cal.name + T(' base, ', ' baseload, ') + nf(mk.cal.v, 2) + T(' €/MWh au ', ' €/MWh on ') + dmy(mk.cal.d, true) : '–';
    const pb = mk.ppa ? nf(mk.ppa.v, 2) + T(' €/MWh au ', ' €/MWh on ') + dmy(mk.ppa.d, true) + T(', livraison ', ', delivery ') + String(mk.ppa.tenor || '').replace(/-/g, '–') : '–';
    const qs = (r.quarters || []).map(q => 'T' + q.k.slice(5) + ' ' + q.k.slice(0, 4) + T(' : ', ': ') + nf(q.v, 2) + ' (' + nodot(dmy(q.d, true)) + ')').join(T(' ; ', '; '));
    const qsEn = (r.quarters || []).map(q => 'Q' + q.k.slice(5) + ' ' + q.k.slice(0, 4) + ': ' + nf(q.v, 2) + ' (' + nodot(dmy(q.d, true)) + ')').join('; ');
    const has = n && !n.none, Y = has ? n.year : (mk.cal ? mk.cal.year : ''), asOf = has ? dmy(n.asOf, true) : '';
    const refP = has ? nodot(my(n.refFrom)) + ' – ' + nodot(my(n.refTo)) : '';
    const kR = has && ok(n.kMin) ? '×' + nf(n.kMin, 2) + T(' à ', ' to ') + '×' + nf(n.kMax, 2) : '';
    const tbl = !has ? '' : '<div class="table-wrap" style="overflow-x:auto;margin:6px 0 10px"><table class="data-table"><thead><tr><th>' + T('Mois de livraison', 'Delivery month') + '</th><th class="num">' + T('Prix à terme base, €/MWh', 'Baseload forward, €/MWh') +
      '</th><th>' + T('Contrat', 'Contract') + '</th><th>' + T('Mois dont vient la forme', 'Month the shape comes from') + '</th><th class="num">' + T('Facteur d’échelle', 'Scale factor') + '</th><th class="num">' + T('Votre consommation, MWh', 'Your consumption, MWh') +
      '</th><th class="num">' + T('Votre prix attendu, €/MWh', 'Your expected price, €/MWh') + '</th></tr></thead><tbody>' +
      n.rows.map(x => '<tr><td>' + nodot(my(x.m)) + '</td><td class="num">' + nf(x.F, 2) + '</td><td>' + String(x.from || '').replace(/[<>&]/g, '') + '</td><td>' + nodot(my(x.ref)) + '</td><td class="num">' + (ok(x.k) ? '×' + nf(x.k, 2) : '–') + '</td><td class="num">' + nf(x.e / 1000, 1) + '</td><td class="num">' + nf(x.u, 1) + '</td></tr>').join('') +
      '</tbody></table></div>';
    el.innerHTML = T(
      '<p><b>Réalisé et projeté.</b> « Réalisé » rejoue votre courbe sur ses propres jours, aux prix publiés. « Projeté » applique la même consommation à l’année ' + Y + ', aux prix à terme' + (asOf ? ' du ' + asOf : '') + ' : ce n’est pas une prévision, c’est ce que le marché cote aujourd’hui.</p>' +
      '<p><b>Spot réalisé.</b> Chaque quart d’heure de la courbe est payé au prix day-ahead français du même quart d’heure (jour de livraison, heure de Paris ; ENTSO-E). Une courbe horaire est répartie sur ses quatre quarts d’heure. Le « prix base de la période » est la moyenne des prix moyens publiés de chaque jour de livraison : l’écart avec le prix payé est le coût de la forme de la courbe (la prime de profil).</p>' +
      '<p><b>Prix fixe réalisé.</b> Sans prix saisi : chaque trimestre est acheté au prix à terme base du trimestre, à sa dernière cotation avant livraison' + (qs ? ' (' + qs + ' €/MWh)' : '') + ', plus la prime de profil mesurée sur la période. C’est un achat à terme trimestre par trimestre, sans marge ni prime de risque de fournisseur ; un trimestre sans cotation (avant fin 2022) prend le ' + cal + '. Avec un prix saisi : volume × ce prix.</p>' +
      '<p><b>Courbe à terme ' + Y + '.</b> Le prix base de chaque mois est celui de la courbe à terme mensuelle du site (Électricité › Prix à terme, derniers cours) : le contrat mensuel quand il est liquide, sinon son trimestre ou son calendaire réparti par les ratios mensuels du spot, puis recalé pour que chaque contrat coté retrouve son prix. Le tableau ci-dessous donne le contrat de chaque mois.</p>' +
      '<p><b>Forme heure par heure.</b> Chaque jour de ' + Y + ' reprend les 96 prix day-ahead d’un jour réel du même mois, pris dans les douze derniers mois complets' + (refP ? ' (' + refP + ')' : '') + ' : même jour de la semaine, quantième le plus proche ; un jour férié reprend un dimanche. Les prix du mois sont ensuite multipliés par un même facteur pour que leur moyenne soit exactement le prix à terme du mois' + (kR ? ' (facteurs de ' + kR + ')' : '') + '. Les creux solaires, les heures négatives et les pointes sont donc ceux des douze derniers mois, mis à l’échelle : un mois dont le prix à terme est loin du prix réalisé voit ses écarts horaires grossis ou réduits d’autant.</p>' +
      '<p><b>Votre consommation en ' + Y + '.</b> La même règle, sur votre propre courbe : chaque jour de ' + Y + ' reprend votre jour du même mois, même jour de la semaine, quantième le plus proche. Un mois dont votre courbe a moins d’une semaine n’est pas projeté.</p>' +
      '<p><b>Spot attendu et prix fixe ' + Y + '.</b> Spot attendu = consommation × prix ainsi formés. Prix fixe = ' + cal + ' + prime de profil ; la prime est le prix moyen pondéré par votre consommation moins le calendaire, séparée entre la saison (plus de volume les mois chers) et la forme dans le mois. Ce prix fixe vaut donc, par construction, le spot attendu : un fournisseur y ajoute sa marge et sa prime de risque. Saisissez le prix qu’on vous propose pour le comparer.</p>' +
      tbl +
      '<p><b>PPA solaire.</b> Un PPA payé à la production (pay-as-produced) dont le volume annuel vaut la part saisie de la consommation. Sa forme est la production solaire française heure par heure (RTE éCO2mix) ; la production est arrêtée et non payée quand le prix est négatif, comme dans la référence PPA du site. Coût = production × prix du PPA + (consommation − production) × spot : le manque est acheté au spot, le surplus revendu au spot. En projeté, la production est celle du jour dont viennent les prix : un jour ensoleillé garde ses prix bas. Prix par défaut : la référence PPA solaire de PowerKlock (' + pb + ', ENR & PPA › Référence PPA).</p>' +
      '<p><b>Effet de la couverture.</b> L’écart entre le mois le plus cher et le moins cher (prix moyen payé, mois complets) avec le PPA, face au même écart tout au spot ; et la part de la consommation couverte par le PPA au moment où elle a lieu.</p>' +
      '<p><b>Écart avec Outils › Empreinte carbone.</b> Cet outil donne aussi une « valeur à terme » de la même courbe, sur la même courbe à terme mensuelle. Les deux chiffres peuvent différer : là-bas, la forme est votre jour moyen de chaque mois (jours ouvrés et week-ends) valorisé sur deux années civiles complètes de prix ; ici, chaque jour est rejoué sur les douze derniers mois.</p>' +
      '<p><b>Limites.</b> Énergie seule : ni acheminement (TURPE), ni taxes, ni capacité, ni garanties d’origine, ni marge du fournisseur, ni coût des écarts. Profils d’exemple : « synthétique » = forme inventée, pas une consommation mesurée ; profils types Enedis = coefficients publiés pour 2025 (open data). Le jour du passage à l’heure d’hiver garde 96 quarts d’heure ; l’heure qui manque au passage à l’heure d’été n’est pas comptée.</p>' +
      '<p><b>Confidentialité.</b> Le fichier est lu par le navigateur ; aucune donnée de la courbe n’est envoyée ni enregistrée.</p>',
      '<p><b>Actual and projected.</b> “Actual” replays your curve on its own days, at the published prices. “Projected” applies the same consumption to the year ' + Y + ', at the forward prices' + (asOf ? ' of ' + asOf : '') + ': it is not a forecast, it is what the market quotes today.</p>' +
      '<p><b>Actual spot.</b> Each quarter-hour of the curve is paid at the French day-ahead price of the same quarter-hour (delivery day, Paris time; ENTSO-E). An hourly curve is spread over its four quarter-hours. The “period’s baseload price” is the mean of the published daily average prices of each delivery day: the gap with the price paid is the cost of the curve’s shape (the profile premium).</p>' +
      '<p><b>Actual fixed price.</b> With no price entered: each quarter is bought at the quarter’s baseload forward, at its last quote before delivery' + (qsEn ? ' (' + qsEn + ' €/MWh)' : '') + ', plus the profile premium measured over the period. It is a forward purchase quarter by quarter, without a supplier’s margin or risk premium; a quarter without a quote (before the end of 2022) takes the ' + cal + '. With a price entered: volume × that price.</p>' +
      '<p><b>Forward curve ' + Y + '.</b> The baseload price of each month is the one of the site’s monthly forward curve (Power › Forwards, last closes): the month contract when it is liquid, else its quarter or its calendar spread by the spot’s monthly ratios, then matched again so that every listed contract finds its price. The table below gives each month’s contract.</p>' +
      '<p><b>Hour-by-hour shape.</b> Each day of ' + Y + ' takes the 96 day-ahead prices of a real day of the same month, in the last twelve full months' + (refP ? ' (' + refP + ')' : '') + ': same weekday, nearest day of the month; a public holiday takes a Sunday. The month’s prices are then multiplied by one factor so that their average is exactly the month’s forward' + (kR ? ' (factors from ' + kR + ')' : '') + '. The solar dips, negative hours and peaks are therefore those of the last twelve months, scaled: a month whose forward is far from its actual price has its hourly spreads stretched or shrunk as much.</p>' +
      '<p><b>Your consumption in ' + Y + '.</b> The same rule, on your own curve: each day of ' + Y + ' takes your day of the same month, same weekday, nearest day of the month. A month with less than a week in your curve is not projected.</p>' +
      '<p><b>Expected spot and fixed price ' + Y + '.</b> Expected spot = consumption × the prices shaped this way. Fixed price = ' + cal + ' + profile premium; the premium is the price weighted by your consumption minus the calendar, split between the season (more volume in dear months) and the shape inside the month. By construction this fixed price equals the expected spot: a supplier adds its margin and risk premium. Enter the price you are offered to compare.</p>' +
      tbl +
      '<p><b>Solar PPA.</b> A pay-as-produced PPA whose yearly volume equals the entered share of the consumption. Its shape is the French solar output hour by hour (RTE éCO2mix); output is stopped and not paid when the price is negative, as in the site’s PPA benchmark. Cost = output × PPA price + (consumption − output) × spot: the shortfall is bought on the spot, the surplus sold on the spot. When projected, the output is that of the day the prices come from: a sunny day keeps its low prices. Default price: the PowerKlock solar PPA benchmark (' + pb + ', RES & PPA › PPA benchmark).</p>' +
      '<p><b>Hedge effect.</b> The gap between the dearest and the cheapest month (average price paid, full months) with the PPA, against the same gap all on spot; and the share of the consumption covered by the PPA when it happens.</p>' +
      '<p><b>Gap with Tools › Carbon footprint.</b> That tool also gives a “forward value” of the same curve, on the same monthly forward curve. The two figures can differ: there, the shape is your average day of each month (working days and weekends) valued on two full calendar years of prices; here, each day is replayed on the last twelve months.</p>' +
      '<p><b>Limits.</b> Energy only: no grid tariff (TURPE), tax, capacity, guarantees of origin, supplier margin or imbalance cost. Sample profiles: “synthetic” = a made-up shape, not a metered consumption; Enedis standard profiles = coefficients published for 2025 (open data). The day the clocks go back keeps 96 quarter-hours; the hour missing when the clocks go forward is not counted.</p>' +
      '<p><b>Privacy.</b> The file is read by the browser; no data of the curve is sent or stored.</p>');
  }

  let seq = 0;
  async function run() {
    const my0 = ++seq, mk = await market();
    if (st.ppa == null && mk.ppa) { st.ppa = mk.ppa.v; $('pkmk-lc-ppa').value = mk.ppa.v; }
    $('pkmk-lc-fix-n').textContent = mk.cal ? T('Vide : calculé. Réalisé : trimestres à terme avant livraison ; projeté : ', 'Empty: computed. Actual: forward quarters before delivery; projected: ') + mk.cal.name + T(' base (', ' baseload (') + nf(mk.cal.v, 2) + T(' €/MWh au ', ' €/MWh on ') + nodot(dmy(mk.cal.d)) + T(') + prime de profil.', ') + profile premium.')
      : T('Prix à terme indisponible : saisissez un prix.', 'Forward price not available: enter a price.');
    $('pkmk-lc-ppa-n').textContent = mk.ppa ? T('Par défaut : référence PPA solaire PowerKlock, ', 'Default: PowerKlock solar PPA benchmark, ') + nf(mk.ppa.v, 2) + T(' €/MWh au ', ' €/MWh on ') + nodot(dmy(mk.ppa.d)) + '.' : T('Référence PPA indisponible : saisissez un prix.', 'PPA benchmark not available: enter a price.');
    if (!st.file) { st.curve = await sampleCurve(); if (my0 !== seq) return; }
    const info = $('pkmk-lc-info'), syn = !st.file && SYN[st.src];
    $('pkmk-lc-src-n').textContent = st.file ? T('Remplacé par votre fichier ; choisissez un profil pour y revenir.', 'Replaced by your file; pick a profile to go back.')
      : syn ? T('Forme inventée pour l’exemple : pas une consommation mesurée.', 'A shape made up for the example: not a metered consumption.') : T('Source : Enedis, coefficients des profils (open data).', 'Source: Enedis, profile coefficients (open data).');
    const [r, n] = await Promise.all([compute(mk), project(mk).catch(e => { console.warn('[load-cost] projection', e); return { none: 'fwd' }; })]); if (my0 !== seq) return;
    st.res = r; st.next = n;
    const bd = $('pkmk-lc-badge');
    if (!r || r.none) {
      if (info) info.innerHTML = '<b>' + (r && r.none ? T('Aucun prix day-ahead pour les jours de cette courbe (du ' + dmy(r.from, true) + ' au ' + dmy(r.to, true) + ') : les prix du site vont de 2016 à hier.', 'No day-ahead price for the days of this curve (' + dmy(r.from, true) + ' to ' + dmy(r.to, true) + '): the site’s prices run from 2016 to yesterday.')
        : T('Courbe indisponible.', 'Curve not available.')) + '</b>';
      $('pkmk-lc-kpis').innerHTML = ''; $('pkmk-lc-kpis-n').innerHTML = ''; if (bd) bd.textContent = '';
      return;
    }
    const has = n && !n.none;
    const what = st.file ? T('Fichier « ', 'File “') + String(st.file.name).replace(/[<>&"]/g, '') + T(' » : ', '”: ') + nf(st.file.rows) + T(' lignes, pas de ', ' rows, step of ') + st.file.step + ' min, ' + T('unité lue : ', 'unit read: ') + String(st.file.unit).toUpperCase().replace('KWH', 'kWh').replace('KW', 'kW').replace('MWH', 'MWh') + '. '
      : (syn ? T('Profil synthétique. ', 'Synthetic profile. ') : T('Profil type Enedis. ', 'Enedis standard profile. '));
    if (info) info.textContent = what + nf(r.E / 1000, 1) + T(' MWh du ', ' MWh from ') + dmy(r.from, true) + T(' au ', ' to ') + dmy(r.to, true) + T(' (', ' (') + r.days.length + T(' jours de livraison', ' delivery days') +
      (r.skipped ? T(', ' + r.skipped + ' sans prix écartés', ', ' + r.skipped + ' without a price left out') : '') + ').' +
      (has ? T(' Projeté sur ', ' Projected over ') + n.year + T(' : ', ': ') + nf(n.E / 1000, 1) + ' MWh, ' + n.months.length + T(' mois', n.months.length > 1 ? ' months' : ' month') + (n.left.length ? T(' (non projetés, faute de consommation ce mois-là : ', ' (not projected, for want of consumption in that month: ') + n.left.map(m => nodot(my(m))).join(', ') + ')' : '') + '.' : '');
    if (bd) bd.textContent = nf(r.E / 1000, 0) + ' MWh · ' + T('réalisé ', 'actual ') + nodot(dmy(r.from, true)) + ' – ' + nodot(dmy(r.to, true)) + (has ? T(' · projeté ', ' · projected ') + n.year : '');
    const meta = document.querySelector('#hs-pkmk-lc-cost .pk-hs-meta');
    if (meta) meta.textContent = T('énergie seule · réalisé sur votre période', 'energy only · actual over your period') + (has ? T(', projeté ', ', projected ') + n.year + T(' sur les forwards au ', ' on the forwards of ') + nodot(dmy(n.asOf, true)) : '');
    kpis(r, n); monthCharts(r, n); hodChart(r); dayChart(r); topTable(r); unitChart(r, n); method(r, n, mk);
  }
  async function readFile(f) {
    const info = $('pkmk-lc-info');
    try {
      if (info) info.textContent = T('Lecture du fichier…', 'Reading the file…');
      if (!window.PKLoadCurve && window.PKLazy) await PKLazy.load('carbonfoot');   // the curve reader of Outils › Empreinte carbone (js/pk-lazy.js)
      if (!window.PKLoadCurve) throw new Error(T('lecteur de courbe non chargé', 'curve reader not loaded'));
      const cv = window.PKLoadCurve.build(await window.PKLoadCurve.readFile(f), { unit: st.unit, stamp: 'auto' });
      st.curve = cv.slots; st.file = { name: f.name, rows: cv.info.rows, step: cv.info.step, unit: cv.info.unit, raw: f };
      run();
    } catch (e) { if (info) info.innerHTML = '<b>' + T('Fichier illisible : ', 'File not readable: ') + String(e && e.message || e).replace(/[<>&]/g, '') + '</b>'; }
  }

  PKBeta.mockups['pkmk-load'] = pg => {
    const h = html(), w = pg.querySelector('.pkmk-wait');
    pg.querySelector('.pr-tabs-bar-filters').innerHTML = h.bar;
    if (w) w.remove();
    pg.insertAdjacentHTML('beforeend', h.body);
    const drop = $('pkmk-lc-drop'), file = $('pkmk-lc-file');
    file.addEventListener('change', () => { if (file.files[0]) readFile(file.files[0]); });
    ['dragover', 'dragenter'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('on'); }));
    ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('on'); }));
    drop.addEventListener('drop', e => { const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) readFile(f); });
    $('pkmk-lc-dl').addEventListener('click', e => { e.preventDefault(); download(); });
    let timer = null;
    const later = () => { clearTimeout(timer); timer = setTimeout(run, 250); };
    pg.addEventListener('change', e => {
      const id = e.target.id;
      if (id === 'pkmk-lc-src') { st.src = e.target.value; st.file = null; file.value = ''; later(); }
      else if (id === 'pkmk-lc-mwh') { st.mwh = +e.target.value; if (!st.file) later(); }
      else if (id === 'pkmk-lc-unit') { st.unit = e.target.value; if (st.file) readFile(st.file.raw); }
      else if (id === 'pkmk-lc-fix') { st.fix = e.target.value === '' ? null : +e.target.value; later(); }
      else if (id === 'pkmk-lc-share') { st.share = +e.target.value; later(); }
      else if (id === 'pkmk-lc-ppa') { st.ppa = +e.target.value; later(); }
    });
    run();
  };
  PKBeta.mockups['pkmk-load'].state = st;
})();

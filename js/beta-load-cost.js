// ════════════════════════════════════════════════════════════════════
// BETA · MOCKUP « Ma courbe de charge » (#tools/load-cost), 11 Dec. 2026, awaiting the owner's go.
// Loaded by js/beta-mockups.js the first time the page is opened. Not in the menu, the search or the site map.
// A buyer drops the CSV of a consumption (15 min or hourly, kWh or kW) or picks a sample profile; the page prices it:
//   · on the day-ahead spot: each quarter-hour of the curve at the French day-ahead price of the same quarter-hour
//     (data/history/fr_prices/<year>.json, delivery days in Paris time, 96 prices a day);
//   · at a fixed price (default: the Cal+1 baseload of the site's forwards, data/fr_market.json);
//   · with a pay-as-produced solar PPA covering x % of the volume (default price: the PowerKlock PPA benchmark,
//     data/history/ppa_benchmark.json; shape: the French solar output hour by hour, data/history/fr_hourly), the rest
//     bought on the spot, the surplus sold on the spot.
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
  // an amount in euros, written in €, k€ or M€
  const money = v => !ok(v) ? ['–', ''] : Math.abs(v) >= 1e6 ? [nf(v / 1e6, 2), 'M€'] : Math.abs(v) >= 1e4 ? [nf(v / 1e3, 1), 'k€'] : [nf(v, 0), '€'];
  const st = { src: 'office', mwh: 1000, unit: 'auto', fix: null, share: 30, ppa: null, curve: null, info: null, file: null, res: null };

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
  const PROFILES = () => [
    ['office', T('Bureau · profil synthétique', 'Office · synthetic profile')],
    ['plant', T('Usine en 2×8 · profil synthétique', 'Two-shift plant · synthetic profile')],
    ['PRO1', T('Commerce ou bureau ≤ 36 kVA · profil type Enedis 2025', 'Shop or office ≤ 36 kVA · Enedis standard profile 2025')],
    ['RES1', T('Logement · profil type Enedis 2025', 'Home · Enedis standard profile 2025')],
  ];

  function html() {
    return { bar: '<span class="updated-badge" id="pkmk-lc-badge"></span><span class="pkb-tpl pkmk-badge">' + T('Maquette', 'Mockup') + '</span>',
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
          '<label>' + T('Prix fixe, €/MWh', 'Fixed price, €/MWh') + '<input type="number" id="pkmk-lc-fix" min="0" step="0.5"><small id="pkmk-lc-fix-n"></small></label>' +
          '<label>' + T('PPA solaire : part couverte, %', 'Solar PPA: share covered, %') + '<input type="number" id="pkmk-lc-share" min="0" max="100" step="5" value="' + st.share + '"><small>' + T('Part du volume annuel, payée à la production.', 'Share of the yearly volume, paid as produced.') + '</small></label>' +
          '<label>' + T('Prix du PPA solaire, €/MWh', 'Solar PPA price, €/MWh') + '<input type="number" id="pkmk-lc-ppa" min="0" step="0.5"><small id="pkmk-lc-ppa-n"></small></label>' +
        '</div></div>') +
      sec('hs-pkmk-lc-cost', '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>', T('Le coût, trois façons d’acheter', 'The cost, three ways to buy'), T('énergie seule : spot day-ahead, prix fixe, PPA solaire et spot', 'energy only: day-ahead spot, fixed price, solar PPA and spot'),
        '<div class="kpi-strip fuel-kpis" id="pkmk-lc-kpis"></div>' +
        card('pkmk-lc-months', T('Coût mensuel de l’énergie', 'Monthly energy cost'), T('k€ par mois : au spot, au prix fixe, avec le PPA solaire', 'k€ per month: on the spot, at the fixed price, with the solar PPA'), 320, SRC)) +
      sec('hs-pkmk-lc-hours', '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>', T('Les heures qui coûtent le plus', 'The hours that cost most'), T('au prix spot, quart d’heure par quart d’heure', 'at the spot price, quarter-hour by quarter-hour'),
        '<div class="fuel-grid-2">' +
          card('pkmk-lc-hod', T('La facture spot par heure de la journée', 'The spot bill by hour of the day'), T('part de la facture (barres) et prix moyen payé (trait)', 'share of the bill (bars) and average price paid (line)'), 300, SRC) +
          card('pkmk-lc-day', T('La journée la plus chère', 'The most expensive day'), '', 300, SRC) +
        '</div>' +
        '<div class="chart-container fuel-card" style="margin:14px 0 6px"><div class="fuel-card-head"><div><div class="table-title">' + T('Les dix heures les plus chères', 'The ten most expensive hours') + '</div>' +
          '<div class="fuel-card-sub">' + T('consommation de l’heure × prix spot de ses quatre quarts d’heure', 'consumption of the hour × spot price of its four quarter-hours') + '</div></div><span class="source-badge">PowerKlock</span></div>' +
          '<div class="table-wrap" style="overflow-x:auto"><table class="data-table" id="pkmk-lc-top"></table></div><div class="fuel-note" style="margin-bottom:0">' + SRC + '</div></div>') +
      sec('hs-pkmk-lc-hedge', '<path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/>', T('L’effet de la couverture', 'The hedge effect'), T('le prix payé chaque mois, avec et sans couverture', 'the price paid each month, with and without a hedge'),
        card('pkmk-lc-price', T('Prix moyen payé chaque mois', 'Average price paid each month'), T('€/MWh consommé : spot, prix fixe, PPA solaire et spot', '€/MWh consumed: spot, fixed price, solar PPA and spot'), 300, SRC) +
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
  const market = () => once('mkt', () => Promise.all([get('fr_market.json'), get('history/ppa_benchmark.json')]).then(([m, b]) => {
    const y1 = ((m && m.forwardCurve) || []).find(x => x.tenor === 'Y+1'), ks = Object.keys((b && b.days) || {}).sort(), last = ks[ks.length - 1], bd = last ? b.days[last] : null;
    return { cal: y1 ? { v: y1.value, name: String(y1.contract || '').replace(/^FR\s+/, '').replace(/\s*base$/i, '').replace(/^Cal(\d{4})$/, 'Cal $1'), d: y1.date } : null,
      ppa: bd && bd.solar && ok(bd.solar.ppa) ? { v: bd.solar.ppa, d: last, tenor: bd.tenor } : null }; }));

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

  // ── the computation: every quarter-hour of the curve at the day-ahead price of the same quarter-hour ──
  async function compute() {
    const cv = st.curve; if (!cv || !cv.size) return null;
    const all = [...cv.keys()].sort(), years = [...new Set(all.map(d => +d.slice(0, 4)))];
    const P = {}, H = {};
    (await Promise.all(years.map(prices))).forEach(o => Object.assign(P, o));
    (await Promise.all(years.map(hourly))).forEach(o => Object.assign(H, o));
    const avg = await dayAvg();
    const days = all.filter(d => Array.isArray(P[d]) && P[d].length === 96 && P[d].some(ok));
    if (!days.length) return { none: true, from: all[0], to: all[all.length - 1] };
    const fix = +st.fix, share = Math.min(100, Math.max(0, +st.share || 0)) / 100, ppaP = +st.ppa;
    // solar shape: the French output of the hour (MW), nil when the price is negative (output stopped and not paid)
    let E = 0, raw = 0, noSolar = 0;
    days.forEach(d => { const a = cv.get(d), p = P[d], s = H[d] && H[d].s; if (!s) noSolar++;
      for (let q = 0; q < 96; q++) { if (!ok(p[q])) continue; E += a[q]; if (s && p[q] >= 0) raw += Math.max(0, s[q >> 2] || 0); } });
    const k = raw ? share * E / raw : 0;
    const months = {}, hod = Array.from({ length: 24 }, () => ({ e: 0, c: 0 })), hrs = [];
    let spot = 0, ppaPay = 0, resid = 0, cover = 0, surplus = 0, sVol = 0, best = null, baseS = 0, baseN = 0, slots = 0;
    days.forEach(d => {
      const a = cv.get(d), p = P[d], s = H[d] && H[d].s, m = months[d.slice(0, 7)] || (months[d.slice(0, 7)] = { e: 0, spot: 0, ppa: 0, n: 0 });
      let dc = 0; m.n++;
      if (ok(avg[d])) { baseS += avg[d]; baseN++; }
      for (let h = 0; h < 24; h++) {
        let he = 0, hc = 0;
        for (let q = h * 4; q < h * 4 + 4; q++) {
          if (!ok(p[q])) continue;
          const e = a[q], c = e * p[q] / 1000, sv = s && p[q] >= 0 ? k * Math.max(0, s[h] || 0) : 0;
          const pc = sv * ppaP / 1000 + (e - sv) * p[q] / 1000;
          he += e; hc += c; slots++; sVol += sv; cover += Math.min(e, sv); surplus += Math.max(0, sv - e);
          ppaPay += sv * ppaP / 1000; resid += (e - sv) * p[q] / 1000; m.ppa += pc;
        }
        hod[h].e += he; hod[h].c += hc; m.e += he; m.spot += hc; dc += hc; spot += hc;
        if (he > 0) hrs.push({ d, h, e: he, c: hc });
      }
      if (!best || dc > best.c) best = { d, c: dc };
    });
    hrs.sort((x, y) => y.c - x.c);
    const ms = Object.keys(months).sort().map(mk => { const m = months[mk], dim = new Date(Date.UTC(+mk.slice(0, 4), +mk.slice(5, 7), 0)).getUTCDate();
      return Object.assign(m, { m: mk, full: m.n >= dim - 1, fixed: m.e * fix / 1000, uSpot: m.e ? m.spot / m.e * 1000 : null, uPpa: m.e ? m.ppa / m.e * 1000 : null }); });
    const amp = key => { const v = ms.filter(m => m.full && ok(m[key])).map(m => m[key]); return v.length > 1 ? Math.max(...v) - Math.min(...v) : null; };
    return { days, from: days[0], to: days[days.length - 1], skipped: all.length - days.length, E, spot, fixed: E * fix / 1000, ppa: ppaPay + resid, ppaPay, resid, sVol, cover, surplus, noSolar,
      base: baseN ? baseS / baseN : null, months: ms, hod, top: hrs.slice(0, 10), best, P, H, k, ampSpot: amp('uSpot'), ampPpa: amp('uPpa'), slots };
  }

  // ── drawing ──
  function kpis(r) {
    const host = $('pkmk-lc-kpis'); if (!host) return;
    const u = v => nf(r.E ? v / r.E * 1000 : null, 1) + ' €/MWh', mS = money(r.spot), mF = money(r.fixed), mP = money(r.ppa), sh = Math.round(+st.share || 0);
    const vsS = T('vs spot', 'vs spot');
    host.innerHTML =
      kpi(T('Au spot day-ahead', 'On the day-ahead spot'), mS[0], mS[1], chg(r.E ? r.spot / r.E * 1000 : null, r.base, T('vs prix base de la période', 'vs the period’s baseload price')),
        u(r.spot) + T(' · base ', ' · baseload ') + nf(r.base, 1) + ' €/MWh') +
      kpi(T('Au prix fixe de ', 'At the fixed price of ') + nf(+st.fix, 2) + ' €/MWh', mF[0], mF[1], chg(r.fixed, r.spot, vsS), T('prix d’aujourd’hui appliqué à la période', 'today’s price applied to the period')) +
      kpi(T('PPA solaire ', 'Solar PPA ') + sh + T(' % + spot', ' % + spot'), mP[0], mP[1], chg(r.ppa, r.spot, vsS),
        u(r.ppa) + T(' · PPA ', ' · PPA ') + nf(+st.ppa, 2) + ' €/MWh') +
      kpi(T('Amplitude mensuelle du prix · avec PPA', 'Monthly price range · with PPA'), nf(r.ampPpa, 1), '€/MWh', chg(r.ampPpa, r.ampSpot, T('vs tout au spot', 'vs all on spot')),
        T('mois le plus cher − le moins cher · ', 'dearest − cheapest month · ') + nf(r.E ? r.cover / r.E * 100 : null, 0) + T(' % de la consommation couverte à l’heure près', ' % of the consumption covered hour by hour'));
  }
  const legendBottom = () => ({ display: true, position: 'bottom', labels: { color: C_TX2, font: { size: 10 }, boxWidth: 10, padding: 10 } });
  const mLab = m => nodot(my(m.m)) + (m.full ? '' : '*');
  function monthChart(r) {
    const sh = Math.round(+st.share || 0), ds = (label, key, col) => ({ label, data: r.months.map(m => +(m[key] / 1000).toFixed(2)), backgroundColor: col, borderWidth: 0, pkKeepColor: true });
    _fuelChart('pkmk-lc-months', { type: 'bar', data: { labels: r.months.map(mLab), datasets: [ds(T('Spot day-ahead', 'Day-ahead spot'), 'spot', C.spot), ds(T('Prix fixe', 'Fixed price'), 'fixed', C.fix), ds(T('PPA solaire ', 'Solar PPA ') + sh + ' % + spot', 'ppa', C.ppa)] },
      options: _fuelOpts({ scales: { x: _fuelXAxis(), y: _fuelAxis('k€', { beginAtZero: true }) },
        plugins: { legend: legendBottom(), zoom: false, tooltip: { callbacks: { label: c => c.dataset.label + T(' : ', ': ') + nf(c.parsed.y, 1) + ' k€',
          footer: it => { const m = r.months[it[0].dataIndex]; return nf(m.e / 1000, 1) + ' MWh · ' + m.n + T(' jours', ' days'); } } } } }) }, 'load-cost-months');
    const sub = $('pkmk-lc-months-sub');
    if (sub) sub.textContent = T('k€ par mois : au spot, au prix fixe, avec le PPA solaire', 'k€ per month: on the spot, at the fixed price, with the solar PPA') + (r.months.some(m => !m.full) ? T(' (* mois incomplet)', ' (* partial month)') : '');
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
  function unitChart(r) {
    const sh = Math.round(+st.share || 0), ln = (label, data, col, dash) => ({ label, data, borderColor: col, backgroundColor: col, borderWidth: 1.8, pointRadius: 2.5, tension: 0, borderDash: dash || [], pkKeepColor: true });
    _fuelChart('pkmk-lc-price', { type: 'line', data: { labels: r.months.map(mLab), datasets: [
      ln(T('Spot day-ahead', 'Day-ahead spot'), r.months.map(m => (ok(m.uSpot) ? +m.uSpot.toFixed(2) : null)), C.spot),
      ln(T('PPA solaire ', 'Solar PPA ') + sh + ' % + spot', r.months.map(m => (ok(m.uPpa) ? +m.uPpa.toFixed(2) : null)), C.ppa),
      ln(T('Prix fixe', 'Fixed price'), r.months.map(() => +st.fix), C.fix, [5, 4])] },
      options: _fuelOpts({ scales: { x: _fuelXAxis(), y: _fuelAxis(T('€/MWh consommé', '€/MWh consumed')) }, plugins: { legend: legendBottom(), zoom: false, pkSteps: false,
        tooltip: { callbacks: { label: c => c.dataset.label + T(' : ', ': ') + nf(c.parsed.y, 1) + ' €/MWh' } } } }) }, 'load-cost-unit');
  }
  function method(r, mk) {
    const el = $('pkmk-lc-meth'); if (!el) return;
    const cal = mk.cal ? mk.cal.name + T(' base, ', ' baseload, ') + nf(mk.cal.v, 2) + T(' €/MWh au ', ' €/MWh on ') + dmy(mk.cal.d, true) : '–';
    const pb = mk.ppa ? nf(mk.ppa.v, 2) + T(' €/MWh au ', ' €/MWh on ') + dmy(mk.ppa.d, true) + T(', livraison ', ', delivery ') + String(mk.ppa.tenor || '').replace(/-/g, '–') : '–';
    el.innerHTML = T(
      '<p><b>Spot.</b> Chaque quart d’heure de la courbe est payé au prix day-ahead français du même quart d’heure (jour de livraison, heure de Paris ; ENTSO-E). Une courbe horaire est répartie sur ses quatre quarts d’heure. Le « prix base de la période » est la moyenne des prix moyens publiés de chaque jour de livraison : l’écart avec le prix payé est le coût de la forme de la courbe.</p>' +
      '<p><b>Prix fixe.</b> Volume × prix saisi. Par défaut : le calendaire de l’an prochain (' + cal + ', Électricité › Prix à terme). C’est un prix d’aujourd’hui appliqué à une consommation passée : il dit ce que coûterait le même volume acheté à terme aujourd’hui, pas ce qu’un contrat signé à l’époque aurait coûté.</p>' +
      '<p><b>PPA solaire.</b> Un PPA payé à la production (pay-as-produced) dont le volume annuel vaut la part saisie de la consommation. Sa forme est la production solaire française heure par heure (RTE éCO2mix) ; la production est arrêtée et non payée quand le prix est négatif, comme dans la référence PPA du site. Coût = production × prix du PPA + (consommation − production) × spot : le manque est acheté au spot, le surplus revendu au spot. Prix par défaut : la référence PPA solaire de PowerKlock (' + pb + ', ENR & PPA › Référence PPA).</p>' +
      '<p><b>Effet de la couverture.</b> L’écart entre le mois le plus cher et le moins cher (prix moyen payé, mois complets) avec le PPA, face au même écart tout au spot ; et la part de la consommation couverte par le PPA au moment où elle a lieu.</p>' +
      '<p><b>Limites.</b> Énergie seule : ni acheminement (TURPE), ni taxes, ni capacité, ni garanties d’origine, ni marge du fournisseur, ni coût des écarts. Profils d’exemple : « synthétique » = forme inventée, pas une consommation mesurée ; profils types Enedis = coefficients publiés pour 2025 (open data). Le jour du passage à l’heure d’hiver garde 96 quarts d’heure ; l’heure qui manque au passage à l’heure d’été n’est pas comptée.</p>' +
      '<p><b>Confidentialité.</b> Le fichier est lu par le navigateur ; aucune donnée de la courbe n’est envoyée ni enregistrée.</p>',
      '<p><b>Spot.</b> Each quarter-hour of the curve is paid at the French day-ahead price of the same quarter-hour (delivery day, Paris time; ENTSO-E). An hourly curve is spread over its four quarter-hours. The “period’s baseload price” is the mean of the published daily average prices of each delivery day: the gap with the price paid is the cost of the curve’s shape.</p>' +
      '<p><b>Fixed price.</b> Volume × the price entered. Default: next year’s calendar (' + cal + ', Power › Forwards). It is today’s price applied to a past consumption: it tells what the same volume would cost bought forward today, not what a contract signed at the time would have cost.</p>' +
      '<p><b>Solar PPA.</b> A pay-as-produced PPA whose yearly volume equals the entered share of the consumption. Its shape is the French solar output hour by hour (RTE éCO2mix); output is stopped and not paid when the price is negative, as in the site’s PPA benchmark. Cost = output × PPA price + (consumption − output) × spot: the shortfall is bought on the spot, the surplus sold on the spot. Default price: the PowerKlock solar PPA benchmark (' + pb + ', RES & PPA › PPA benchmark).</p>' +
      '<p><b>Hedge effect.</b> The gap between the dearest and the cheapest month (average price paid, full months) with the PPA, against the same gap all on spot; and the share of the consumption covered by the PPA when it happens.</p>' +
      '<p><b>Limits.</b> Energy only: no grid tariff (TURPE), tax, capacity, guarantees of origin, supplier margin or imbalance cost. Sample profiles: “synthetic” = a made-up shape, not a metered consumption; Enedis standard profiles = coefficients published for 2025 (open data). The day the clocks go back keeps 96 quarter-hours; the hour missing when the clocks go forward is not counted.</p>' +
      '<p><b>Privacy.</b> The file is read by the browser; no data of the curve is sent or stored.</p>');
  }

  let seq = 0;
  async function run() {
    const my0 = ++seq, mk = await market();
    if (st.fix == null && mk.cal) { st.fix = mk.cal.v; $('pkmk-lc-fix').value = mk.cal.v; }
    if (st.ppa == null && mk.ppa) { st.ppa = mk.ppa.v; $('pkmk-lc-ppa').value = mk.ppa.v; }
    $('pkmk-lc-fix-n').textContent = mk.cal ? T('Par défaut : ', 'Default: ') + mk.cal.name + T(' base, ', ' baseload, ') + nf(mk.cal.v, 2) + T(' €/MWh au ', ' €/MWh on ') + nodot(dmy(mk.cal.d)) + '.' : T('Prix à terme indisponible : saisissez un prix.', 'Forward price not available: enter a price.');
    $('pkmk-lc-ppa-n').textContent = mk.ppa ? T('Par défaut : référence PPA solaire PowerKlock, ', 'Default: PowerKlock solar PPA benchmark, ') + nf(mk.ppa.v, 2) + T(' €/MWh au ', ' €/MWh on ') + nodot(dmy(mk.ppa.d)) + '.' : T('Référence PPA indisponible : saisissez un prix.', 'PPA benchmark not available: enter a price.');
    if (!st.file) { st.curve = await sampleCurve(); if (my0 !== seq) return; }
    const info = $('pkmk-lc-info'), syn = !st.file && SYN[st.src];
    $('pkmk-lc-src-n').textContent = st.file ? T('Remplacé par votre fichier ; choisissez un profil pour y revenir.', 'Replaced by your file; pick a profile to go back.')
      : syn ? T('Forme inventée pour l’exemple : pas une consommation mesurée.', 'A shape made up for the example: not a metered consumption.') : T('Source : Enedis, coefficients des profils (open data).', 'Source: Enedis, profile coefficients (open data).');
    const r = await compute(); if (my0 !== seq) return;
    st.res = r;
    const bd = $('pkmk-lc-badge');
    if (!r || r.none) {
      if (info) info.innerHTML = '<b>' + (r && r.none ? T('Aucun prix day-ahead pour les jours de cette courbe (du ' + dmy(r.from, true) + ' au ' + dmy(r.to, true) + ') : les prix du site vont de 2016 à hier.', 'No day-ahead price for the days of this curve (' + dmy(r.from, true) + ' to ' + dmy(r.to, true) + '): the site’s prices run from 2016 to yesterday.')
        : T('Courbe indisponible.', 'Curve not available.')) + '</b>';
      $('pkmk-lc-kpis').innerHTML = ''; if (bd) bd.textContent = '';
      return;
    }
    const what = st.file ? T('Fichier « ', 'File “') + String(st.file.name).replace(/[<>&"]/g, '') + T(' » : ', '”: ') + nf(st.file.rows) + T(' lignes, pas de ', ' rows, step of ') + st.file.step + ' min, ' + T('unité lue : ', 'unit read: ') + String(st.file.unit).toUpperCase().replace('KWH', 'kWh').replace('KW', 'kW').replace('MWH', 'MWh') + '. '
      : (syn ? T('Profil synthétique. ', 'Synthetic profile. ') : T('Profil type Enedis. ', 'Enedis standard profile. '));
    if (info) info.textContent = what + nf(r.E / 1000, 1) + T(' MWh du ', ' MWh from ') + dmy(r.from, true) + T(' au ', ' to ') + dmy(r.to, true) + T(' (', ' (') + r.days.length + T(' jours de livraison', ' delivery days') +
      (r.skipped ? T(', ' + r.skipped + ' sans prix écartés', ', ' + r.skipped + ' without a price left out') : '') + ').';
    if (bd) bd.textContent = nf(r.E / 1000, 0) + ' MWh · ' + nodot(dmy(r.from, true)) + ' – ' + nodot(dmy(r.to, true));
    kpis(r); monthChart(r); hodChart(r); dayChart(r); topTable(r); unitChart(r); method(r, mk);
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
      else if (id === 'pkmk-lc-fix') { st.fix = +e.target.value; later(); }
      else if (id === 'pkmk-lc-share') { st.share = +e.target.value; later(); }
      else if (id === 'pkmk-lc-ppa') { st.ppa = +e.target.value; later(); }
    });
    run();
  };
  PKBeta.mockups['pkmk-load'].state = st;
})();

// ════════════════════════════════════════════════════════════════════
// « Intraday : enchères IDA » (#markets/intraday), Électricité. MOCKUP of 18 Dec. 2026, awaiting the owner's go.
// The prices of the three SIDC intraday auctions (IDA1 15:00 D-1, IDA2 22:00 D-1, IDA3 10:00 D for 12:00-24:00) for
// France and the Core zones, against the day-ahead price of the same quarter-hours. The French price is not published
// by any free source: it is REBUILT from JAO's Core price spreads and OMIE's Spanish price (FR = ES - border_FR_ES),
// scripts/fetch_ida.py. Shown free, for teaching (owner, 18 Dec. 2026). Loaded by js/beta-mockups.js on first opening.
// Data: data/history/ida/summary.json (history), data/history/ida/YYYY-MM.json (the day's quarter-hours),
// data/history/daily/<D>.json (day-ahead, not copied into the IDA files).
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
  const esc = s => String(s == null ? '' : s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  const dmy = iso => iso ? new Date(iso.slice(0, 10) + 'T12:00:00Z').toLocaleDateString(LOC, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';
  const dm = iso => iso ? new Date(iso.slice(0, 10) + 'T12:00:00Z').toLocaleDateString(LOC, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';
  const monthName = ym => new Date(ym + '-15T12:00:00Z').toLocaleDateString(LOC, { month: 'short', year: 'numeric', timeZone: 'UTC' });
  const BASE = () => (typeof DATA_BASE !== 'undefined' && DATA_BASE ? DATA_BASE : 'data/');
  const $ = id => document.getElementById(id);
  const U = '€/MWh';
  // a change in % against a reference, with its arrow (js/kpi-tone.js: a price that rises is red, falls green)
  const chgPct = (a, b, vs) => ok(a) && ok(b) && b ? (Math.abs(a / b - 1) < 0.005 ? '= ' : a > b ? '▲ ' : '▼ ') + sg((a / b - 1) * 100, 1) + ' % ' + vs : '';
  const ZONES = ['FR', 'BE', 'DE_LU', 'NL', 'AT', 'CZ', 'PL', 'ES'];
  const ZN = { FR: ['France', 'France'], BE: ['Belgique', 'Belgium'], DE_LU: ['Allemagne-Lux.', 'Germany-Lux.'], NL: ['Pays-Bas', 'Netherlands'], AT: ['Autriche', 'Austria'],
    CZ: ['Tchéquie', 'Czechia'], PL: ['Pologne', 'Poland'], ES: ['Espagne', 'Spain'] };
  const zName = z => (ZN[z] || [z, z])[EN ? 1 : 0];
  const AUC = ['ida1', 'ida2', 'ida3'];
  const ALAB = { ida1: 'IDA1', ida2: 'IDA2', ida3: 'IDA3' };
  const AWHEN = { ida1: T('15:00 la veille', '15:00 the day before'), ida2: T('22:00 la veille', '22:00 the day before'), ida3: T('10:00 le jour même, 12:00–24:00', '10:00 on the day, 12:00–24:00') };
  const COL = { da: '#E6EDF3', ida1: '#4AA3E0', ida2: '#FBBF24', ida3: '#F472B6' };
  const SRC = T('Sources : JAO (écarts de prix Core), OMIE (prix IDA Espagne) · calcul PowerKlock', 'Sources: JAO (Core price spreads), OMIE (Spanish IDA prices) · PowerKlock calculation');
  const SRC_DA = T(' · day-ahead ENTSO-E', ' · ENTSO-E day-ahead');
  const SLOT = Array.from({ length: 96 }, (_, k) => String(Math.floor(k / 4)).padStart(2, '0') + ':' + String((k % 4) * 15).padStart(2, '0'));
  const st = { zone: 'FR', day: null, gapAuc: 'ida2', sum: null, months: {}, da: {} };
  try { const z = localStorage.getItem('pk-ida-zone'); if (z && ZONES.includes(z)) st.zone = z; } catch (_) {}

  const chev = '<svg class="hist-section-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>';
  const ico = d => '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
  const sec = (id, icon, title, meta, body) => '<div class="hist-section hist-section-strong" id="' + id + '"><div class="hist-section-header open" onclick="toggleStrongSection(\'' + id + '\')">' +
    '<div class="hist-section-title">' + ico(icon) + title + '<span class="pk-hs-meta" id="' + id + '-meta">' + meta + '</span></div>' + chev + '</div><div class="hist-section-body open" id="hs-body-' + id.slice(3) + '">' + body + '</div></div>';
  // a key figure in €/MWh: prices keep the price rule (rise red, fall green), no data-good
  const kpi = (l, v, u, c, meta) => '<div class="kpi-card"><div class="kpi-label">' + l + '</div><div class="kpi-value">' + v + '<span class="kpi-unit">' + u + '</span></div><div class="kpi-chg">' + (c || '') + '</div>' + (meta ? '<div class="kpi-meta">' + meta + '</div>' : '') + '</div>';
  const card = (cid, title, sub, h, extra) => '<div class="chart-container fuel-card" style="margin-bottom:6px"><div class="fuel-card-head"><div><div class="table-title" id="' + cid + '-t">' + title + '</div>' +
    '<div class="fuel-card-sub" id="' + cid + '-sub">' + sub + '</div></div>' + (extra || '<span class="source-badge" id="' + cid + '-b">PowerKlock</span>') + '</div>' +
    '<div style="position:relative;height:' + h + 'px"><canvas id="' + cid + '"></canvas></div><div class="fuel-note" style="margin-bottom:0" id="' + cid + '-n"></div></div>';
  const opt = (v, l, cur) => '<option value="' + esc(v) + '"' + (String(v) === String(cur) ? ' selected' : '') + '>' + esc(l) + '</option>';

  // ── data ──
  const getJSON = p => fetch(BASE() + p, { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
  const month = ym => (ym in st.months ? Promise.resolve(st.months[ym]) : getJSON('history/ida/' + ym + '.json').then(d => (st.months[ym] = d)));
  const daily = d => (d in st.da ? Promise.resolve(st.da[d]) : getJSON('history/daily/' + d + '.json').then(j => (st.da[d] = j)));
  const days = () => Object.keys(((st.sum || {}).zones || {}).FR || {}).sort();
  const rec = () => { const m = st.months[st.day.slice(0, 7)]; return m && m.days ? m.days[st.day] : null; };
  const series = k => { const r = rec(); return r && r[k] && r[k][st.zone] ? r[k][st.zone] : null; };
  const daSeries = () => { const j = st.da[st.day], z = j && j.zones && j.zones[st.zone]; return z && Array.isArray(z.hourly) && z.hourly.length === 96 ? z.hourly : null; };
  // an auction against the day-ahead on the quarter-hours both priced
  function pairStats(ida, da) {
    if (!ida || !da) return null;
    const p = []; ida.forEach((v, k) => { if (ok(v) && ok(da[k])) p.push([v, da[k], k]); });
    if (!p.length) return null;
    const n = p.length, mean = f => p.reduce((s, x) => s + f(x), 0) / n;
    let big = p[0]; p.forEach(x => { if (Math.abs(x[0] - x[1]) > Math.abs(big[0] - big[1])) big = x; });
    const iv = p.map(x => x[0]), dv = p.map(x => x[1]);
    return { n, ida: mean(x => x[0]), da: mean(x => x[1]), abs: mean(x => Math.abs(x[0] - x[1])), big: big[0] - big[1], bigK: big[2],
      sprI: Math.max(...iv) - Math.min(...iv), sprD: Math.max(...dv) - Math.min(...dv) };
  }

  function html() {
    return { bar: '<label class="pkmk-f">' + T('Zone', 'Zone') + ' <select id="pkmk-ida-zone" class="pk-select">' + ZONES.map(z => opt(z, zName(z), st.zone)).join('') + '</select></label>' +
        '<span class="pkmk-f"><button type="button" class="pkmk-btn" id="pkmk-ida-prev" aria-label="' + T('Jour précédent', 'Previous day') + '">‹</button>' +
        '<input type="date" id="pkmk-ida-day" class="pkmk-date" aria-label="' + T('Jour de livraison', 'Delivery day') + '">' +
        '<button type="button" class="pkmk-btn" id="pkmk-ida-next" aria-label="' + T('Jour suivant', 'Next day') + '">›</button></span>' +
        '<span class="updated-badge" id="pkmk-ida-badge"></span>',
      body:
      '<p class="pkmk-warn" id="pkmk-ida-cov"></p>' +
      sec('hs-pkmk-ida-kpi', '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>', T('Le jour en chiffres', 'The day in figures'), '',
        '<div class="kpi-strip fuel-kpis" id="pkmk-ida-kpis"></div>') +
      sec('hs-pkmk-ida-ten', '<path d="M3 3v18h18"/><path d="M6 15l3-4 3 2 4-6 4 3"/>', T('Spot et enchères intraday · 10 derniers jours', 'Spot and intraday auctions · last 10 days'), '',
        card('pkmk-ida-ten', T('Day-ahead et enchères intraday, 10 jours', 'Day-ahead and intraday auctions, 10 days'), T('€/MWh par quart d’heure, heure de Paris · cliquer une légende pour isoler une enchère', '€/MWh per quarter-hour, Paris time · click a legend item to isolate an auction'), 340) +
        '<div class="chart-container fuel-card" style="margin-bottom:6px"><div class="table-title">' + T('Moyennes du jour : enchère et écart avec le day-ahead sur les mêmes quarts d’heure', 'Daily averages: auction and gap with day-ahead over the same quarter-hours') + '</div>' +
        '<div class="table-wrap" style="overflow-x:auto"><table class="data-table" id="pkmk-ida-tentbl"></table></div><div class="fuel-note" style="margin-bottom:0" id="pkmk-ida-tentbl-n"></div></div>') +
      sec('hs-pkmk-ida-day', '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>', T('Les enchères du jour, au quart d’heure', 'The day’s auctions, quarter-hour by quarter-hour'), '',
        '<div class="fuel-grid-2">' +
          card('pkmk-ida-main', T('Day-ahead et enchères intraday', 'Day-ahead and intraday auctions'), T('€/MWh par quart d’heure, heure de Paris', '€/MWh per quarter-hour, Paris time'), 320) +
          card('pkmk-ida-gap', T('Écart enchère − day-ahead', 'Auction − day-ahead gap'), '', 320,
            '<span class="pkmk-f" id="pkmk-ida-gapsel">' + AUC.map(k => '<button type="button" class="pkmk-btn' + (k === st.gapAuc ? ' active' : '') + '" data-auc="' + k + '">' + ALAB[k] + '</button>').join('') + '</span>') +
        '</div>') +
      sec('hs-pkmk-ida-hist', '<path d="M3 3v18h18"/><path d="M7 14l4-4 4 4 5-6"/>', T('Historique depuis juin 2024', 'History since June 2024'), '',
        card('pkmk-ida-hist', T('Écart moyen du jour avec le day-ahead', 'Daily mean gap with the day-ahead'), T('€/MWh, moyenne des quarts d’heure de chaque enchère', '€/MWh, mean over each auction’s quarter-hours'), 300) +
        '<div class="chart-container fuel-card" style="margin-bottom:6px"><div class="table-title">' + T('Mois par mois', 'Month by month') + '</div>' +
        '<div class="table-wrap" style="overflow-x:auto"><table class="data-table" id="pkmk-ida-table"></table></div><div class="fuel-note" style="margin-bottom:0" id="pkmk-ida-table-n"></div></div>' +
        '<details class="pk-meth"><summary>' + T('Méthode et sources', 'Method and sources') + '</summary><div class="pk-meth-b" id="pkmk-ida-meth"></div></details>') };
  }

  function coverage() {
    const ds = days(), chk = Object.keys((st.sum && st.sum.checked) || {}).length;
    $('pkmk-ida-cov').innerHTML = '<b>' + T('Maquette', 'Mockup') + '</b> · ' + T('Le prix français des enchères intraday n’est publié par aucune source gratuite : il est <b>reconstitué</b> à partir des écarts de prix publiés par JAO et du prix espagnol publié par OMIE (méthode en bas de page). ',
      'No free source publishes the French price of the intraday auctions: it is <b>rebuilt</b> from the price spreads JAO publishes and the Spanish price OMIE publishes (method at the foot of the page). ') +
      (ds.length ? T('Données du ', 'Data from ') + dm(ds[0]) + T(' au ', ' to ') + dm(ds[ds.length - 1]) + ' (' + ds.length + T(' jours', ' days') + ')' +
        (chk ? T(', dont ', ', of which ') + chk + T(' recoupés par une deuxième source', ' checked against a second source') : T(', aucun jour encore recoupé par une deuxième source', ', no day checked against a second source yet')) + '. ' : '') +
      T('Contenu gratuit, à visée pédagogique.', 'Free content, for teaching.') +
      '<br>' + T('Enchères seulement : le marché intraday continu n’est pas couvert (aucune source gratuite pour la France).', 'Auctions only: the continuous intraday market is not covered (no free source for France).');
  }

  function kpis() {
    const da = daSeries(), r = rec();
    let h = '', latest = null;
    AUC.forEach(k => {
      const s = pairStats(series(k), da);
      if (s) latest = { k, s };
      h += kpi(ALAB[k] + T(' · moyenne', ' · average'), s ? nf(s.ida, 2) : '–', U, s ? chgPct(s.ida, s.da, T('vs day-ahead (', 'vs day-ahead (') + nf(s.da, 2) + ')') : '',
        AWHEN[k] + (s ? '' : r && r[k] === null ? T(' · pas de résultat (enchère annulée ou non publiée)', ' · no result (auction cancelled or not published)') : T(' · pas encore de résultat', ' · no result yet')));
    });
    // the largest quarter-hour gap of the day, all auctions, against the day's mean gap
    let big = null;
    AUC.forEach(k => { const s = pairStats(series(k), da); if (s && (!big || Math.abs(s.big) > Math.abs(big.s.big))) big = { k, s }; });
    h += kpi(T('Plus grand écart au quart d’heure', 'Largest quarter-hour gap'), big ? sg(big.s.big, 2) : '–', U,
      big ? chgPct(Math.abs(big.s.big), big.s.abs, T('vs écart moyen ', 'vs mean gap ') + ALAB[big.k] + ' (' + nf(big.s.abs, 2) + ')') : '',
      big ? ALAB[big.k] + ' − day-ahead · ' + SLOT[big.s.bigK] : '');
    h += kpi(T('Écart max − min, ', 'Max − min spread, ') + (latest ? ALAB[latest.k] : T('dernière enchère', 'latest auction')), latest ? nf(latest.s.sprI, 2) : '–', U,
      latest ? chgPct(latest.s.sprI, latest.s.sprD, T('vs day-ahead (', 'vs day-ahead (') + nf(latest.s.sprD, 2) + ')') : '',
      T('dernière enchère du jour, sur ses quarts d’heure', 'latest auction of the day, over its quarter-hours'));
    $('pkmk-ida-kpis').innerHTML = h;
    const m = $('hs-pkmk-ida-kpi-meta');
    if (m) m.textContent = zName(st.zone) + ' · ' + dmy(st.day) + T(' · comparé au day-ahead sur les mêmes quarts d’heure', ' · compared with day-ahead on the same quarter-hours');
  }

  const legendBottom = () => ({ display: true, position: 'bottom', labels: { color: C_TX2, font: { size: 10 }, boxWidth: 10, padding: 10 } });
  const xSlot = () => Object.assign(_fuelXAxis(), { title: { display: true, text: T('heure de Paris', 'Paris time'), color: C_TX3, font: { size: 10 } } });

  function mainChart() {
    const da = daSeries();
    const ds = [{ label: 'Day-ahead', data: da || [], borderColor: COL.da, backgroundColor: COL.da, borderWidth: 1.4, borderDash: [5, 4], pointRadius: 0, tension: 0, spanGaps: false, pkKeepColor: true }]
      .concat(AUC.filter(k => series(k)).map(k => ({ label: ALAB[k], data: series(k), borderColor: COL[k], backgroundColor: COL[k], borderWidth: k === 'ida2' ? 2 : 1.6, pointRadius: 0, tension: 0, spanGaps: false, pkKeepColor: true })));
    _fuelChart('pkmk-ida-main', { type: 'line', data: { labels: SLOT, datasets: ds },
      options: _fuelOpts({ scales: { x: xSlot(), y: _fuelAxis(U) }, plugins: { legend: legendBottom(), zoom: false,
        tooltip: { callbacks: { label: c => c.dataset.label + T(' : ', ': ') + nf(c.parsed.y, 2) + ' ' + U } } } }) }, 'ida-' + st.zone + '-' + st.day);
    $('pkmk-ida-main-t').textContent = T('Day-ahead et enchères intraday · ', 'Day-ahead and intraday auctions · ') + zName(st.zone);
    $('pkmk-ida-main-n').textContent = SRC + SRC_DA + '.';
  }

  function gapChart() {
    const da = daSeries(), s = series(st.gapAuc);
    const gap = s && da ? s.map((v, k) => (ok(v) && ok(da[k]) ? Math.round((v - da[k]) * 100) / 100 : null)) : [];
    _fuelChart('pkmk-ida-gap', { type: 'bar', data: { labels: SLOT, datasets: [{ label: ALAB[st.gapAuc] + ' − day-ahead', data: gap, pkKeepColor: true, barPercentage: 1, categoryPercentage: 0.9,
      backgroundColor: gap.map(v => (v > 0 ? 'rgba(239,83,80,.8)' : 'rgba(38,166,154,.8)')) }] },
      options: _fuelOpts({ scales: { x: xSlot(), y: _fuelAxis(U) }, plugins: { legend: { display: false }, zoom: false,
        tooltip: { callbacks: { label: c => c.dataset.label + T(' : ', ': ') + sg(c.parsed.y, 2) + ' ' + U } } } }) }, 'ida-gap-' + st.zone + '-' + st.day);
    $('pkmk-ida-gap-sub').textContent = ALAB[st.gapAuc] + T(' moins day-ahead, €/MWh : rouge quand l’enchère est plus chère', ' minus day-ahead, €/MWh: red when the auction is dearer') +
      (s ? '' : T(' · pas de résultat ce jour', ' · no result this day'));
    $('pkmk-ida-gap-n').textContent = SRC + SRC_DA + '.';
    document.querySelectorAll('#pkmk-ida-gapsel button').forEach(b => b.classList.toggle('active', b.dataset.auc === st.gapAuc));
  }

  // history: [i1, d1, a1, i2, d2, a2, i3, d3, a3] per day
  const gapOf = (r, k) => { const i = AUC.indexOf(k) * 3; return r && ok(r[i]) && ok(r[i + 1]) ? r[i] - r[i + 1] : null; };
  const absOf = (r, k) => { const i = AUC.indexOf(k) * 3; return r && ok(r[i + 2]) ? r[i + 2] : null; };
  function histChart() {
    const z = (st.sum.zones || {})[st.zone] || {}, ds = Object.keys(z).sort();
    const line = (lab, f, c, extra) => Object.assign({ label: lab, data: ds.map(d => { const v = f(z[d]); return ok(v) ? Math.round(v * 100) / 100 : null; }),
      borderColor: c, backgroundColor: c, borderWidth: 1.2, pointRadius: 0, tension: 0, spanGaps: false, pkKeepColor: true }, extra || {});
    _fuelChart('pkmk-ida-hist', { type: 'line', data: { labels: ds, datasets: [
      line('IDA2 − day-ahead', r => gapOf(r, 'ida2'), COL.ida2), line('IDA3 − day-ahead', r => gapOf(r, 'ida3'), COL.ida3),
      line(T('|IDA2 − day-ahead| moyen', 'mean |IDA2 − day-ahead|'), r => absOf(r, 'ida2'), COL.da, { borderDash: [4, 3], borderWidth: 1 })] },
      options: _fuelOpts({ scales: { x: _fuelDayAxis(ds), y: _fuelAxis(U) }, plugins: { legend: legendBottom(),
        tooltip: { callbacks: { label: c => c.dataset.label + T(' : ', ': ') + sg(c.parsed.y, 2) + ' ' + U } } } }) }, 'ida-history-' + st.zone);
    $('pkmk-ida-hist-n').textContent = SRC + SRC_DA + '.';
    const m = $('hs-pkmk-ida-hist-meta'); if (m) m.textContent = zName(st.zone) + (ds.length ? T(' · depuis le ', ' · since ') + dm(ds[0]) : '');
  }

  function table() {
    const z = (st.sum.zones || {})[st.zone] || {}, by = {};
    Object.keys(z).forEach(d => { (by[d.slice(0, 7)] = by[d.slice(0, 7)] || []).push(z[d]); });
    const mean = (rows, f) => { const v = rows.map(f).filter(ok); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    const cell = v => '<td class="num">' + (ok(v) ? sg(v, 2) : '–') + '</td>', cellA = v => '<td class="num">' + (ok(v) ? nf(v, 2) : '–') + '</td>';
    $('pkmk-ida-table').innerHTML = '<thead><tr><th>' + T('Mois', 'Month') + '</th><th class="num">' + T('Jours', 'Days') + '</th>' +
      AUC.map(k => '<th class="num">' + ALAB[k] + ' − DA</th>').join('') + AUC.map(k => '<th class="num">|' + ALAB[k] + ' − DA|</th>').join('') + '</tr></thead><tbody>' +
      Object.keys(by).sort().reverse().map(ym => { const rows = by[ym];
        return '<tr><td>' + monthName(ym) + '</td><td class="num">' + rows.length + '</td>' + AUC.map(k => cell(mean(rows, r => gapOf(r, k)))).join('') + AUC.map(k => cellA(mean(rows, r => absOf(r, k)))).join('') + '</tr>'; }).join('') + '</tbody>';
    $('pkmk-ida-table-n').textContent = T('€/MWh, moyenne des jours du mois (chaque jour compte une fois). ', '€/MWh, mean of the month’s days (each day counts once). ') + SRC + SRC_DA + '.';
  }

  function method() {
    $('pkmk-ida-meth').innerHTML =
      '<p>' + T('<b>Les enchères.</b> Depuis le 13 juin 2024, le couplage intraday européen (SIDC) tient trois enchères paneuropéennes : IDA1 à 15:00 la veille et IDA2 à 22:00 la veille, pour les 96 quarts d’heure du lendemain, et IDA3 à 10:00 le jour même, pour les 48 quarts d’heure de 12:00 à 24:00.',
        '<b>The auctions.</b> Since 13 June 2024, the European intraday coupling (SIDC) runs three pan-European auctions: IDA1 at 15:00 and IDA2 at 22:00 the day before, for the next day’s 96 quarter-hours, and IDA3 at 10:00 on the day, for the 48 quarter-hours from 12:00 to 24:00.') + '</p>' +
      '<p>' + T('<b>Un prix reconstitué, pas publié.</b> Aucune source gratuite ne publie le prix français de ces enchères. JAO publie, pour chaque enchère et chaque quart d’heure, l’écart de prix de chaque frontière de la région Core (écart A→B = prix de B − prix de A) ; OMIE publie le prix espagnol de chaque enchère. D’où : France = Espagne − écart France→Espagne, puis chaque zone voisine = France + l’écart de la frontière qui l’y relie (Allemagne-Lux., Belgique, Pays-Bas, Autriche, Tchéquie, Pologne).',
        '<b>A rebuilt price, not a published one.</b> No free source publishes the French price of these auctions. JAO publishes, for each auction and quarter-hour, the price spread of every border of the Core region (spread A→B = price of B − price of A); OMIE publishes the Spanish price of each auction. Hence: France = Spain − spread France→Spain, then each neighbouring zone = France + the spread of the border linking it (Germany-Lux., Belgium, the Netherlands, Austria, Czechia, Poland).') + '</p>' +
      '<p>' + T('<b>Contrôles.</b> La même identité appliquée aux écarts day-ahead de JAO redonne exactement les prix day-ahead publiés (ENTSO-E). Le 17 déc. 2026, le prix reconstitué est exact au centime sur chaque quart d’heure. Chaque jour, quand le prix tchèque de l’enchère est disponible sur ENTSO-E, le prix tchèque reconstitué lui est comparé et le plus grand écart est enregistré ; un jour sans deuxième source est marqué « non recoupé ».',
        '<b>Checks.</b> The same identity applied to JAO’s day-ahead spreads gives back the published day-ahead prices exactly (ENTSO-E). On 17 Dec. 2026 the rebuilt price is exact to the cent on every quarter-hour. Each day, when the Czech auction price is available on ENTSO-E, the rebuilt Czech price is compared with it and the largest gap recorded; a day without a second source is marked « not checked ».') + '</p>' +
      '<p>' + T('<b>Limites.</b> Une enchère annulée, ou un quart d’heure sans écart JAO ou sans prix OMIE, reste vide : aucune valeur n’est inventée. OMIE dépose ses fichiers le lendemain : sans le prix espagnol d’ENTSO-E, le prix du jour paraît le matin suivant. Les comparaisons au day-ahead se font sur les mêmes quarts d’heure (IDA3 : 12:00–24:00). Jours de changement d’heure : l’heure jouée deux fois en octobre est moyennée sur ses quatre quarts d’heure, l’heure sautée en mars reste vide, comme pour le day-ahead.',
        '<b>Limits.</b> A cancelled auction, or a quarter-hour without a JAO spread or an OMIE price, stays empty: no value is invented. OMIE files its prices the next day: without ENTSO-E’s Spanish price, the day’s price appears the following morning. Comparisons with day-ahead use the same quarter-hours (IDA3: 12:00–24:00). Clock-change days: the hour played twice in October is averaged over its four quarter-hours, the skipped hour in March stays empty, as for day-ahead.') + '</p>' +
      '<p>' + T('<b>Sources et crédits.</b> JAO, outil de publication Core intraday (publicationtool.jao.eu) : écarts de prix par frontière ; OMIE (omie.es) : prix marginaux des enchères intraday, « source : OMIE » ; ENTSO-E Transparency : day-ahead et deuxième source. Calcul PowerKlock (scripts/fetch_ida.py). Contenu gratuit, à visée pédagogique.',
        '<b>Sources and credits.</b> JAO, Core intraday publication tool (publicationtool.jao.eu): price spreads per border; OMIE (omie.es): marginal prices of the intraday auctions, « source: OMIE »; ENTSO-E Transparency: day-ahead and second source. PowerKlock calculation (scripts/fetch_ida.py). Free content, for teaching.') + '</p>';
  }

  // the 10 delivery days ending at the chosen day, quarter-hour by quarter-hour
  // ten CALENDAR days: a day without data keeps its place on the axis, empty, never skipped
  const tenDays = () => Array.from({ length: 10 }, (_, i) => new Date(Date.parse(st.day + 'T12:00:00Z') - (9 - i) * 864e5).toISOString().slice(0, 10));
  const ddmm = iso => iso.slice(8, 10) + '/' + iso.slice(5, 7);
  function tenChart() {
    const ds = tenDays(), labels = [], cols = { da: [], ida1: [], ida2: [], ida3: [] };
    ds.forEach(d => {
      const m = st.months[d.slice(0, 7)], r = m && m.days ? m.days[d] : null, j = st.da[d], z = j && j.zones && j.zones[st.zone];
      const da = z && Array.isArray(z.hourly) && z.hourly.length === 96 ? z.hourly : null;
      for (let k = 0; k < 96; k++) {
        labels.push(ddmm(d) + ' ' + SLOT[k]);
        cols.da.push(da ? da[k] : null);
        AUC.forEach(a => cols[a].push(r && r[a] && r[a][st.zone] ? r[a][st.zone][k] : null));
      }
    });
    const line = (lab, data, c, extra) => Object.assign({ label: lab, data, borderColor: c, backgroundColor: c, borderWidth: 1.3, pointRadius: 0, tension: 0, spanGaps: false, pkKeepColor: true }, extra || {});
    // IDA1 starts hidden: four lines over 960 quarter-hours do not read; one click on its legend shows it
    _fuelChart('pkmk-ida-ten', { type: 'line', data: { labels, datasets: [line('Day-ahead', cols.da, COL.da, { borderDash: [5, 4], borderWidth: 1.1 }),
      line('IDA1', cols.ida1, COL.ida1, { hidden: true }), line('IDA2', cols.ida2, COL.ida2, { borderWidth: 1.6 }), line('IDA3', cols.ida3, COL.ida3)] },
      options: _fuelOpts({ scales: {
        x: Object.assign(_fuelXAxis(), { grid: { color: c => (c.index % 96 === 0 ? 'rgba(184,201,217,.35)' : 'transparent'), drawTicks: false },
          ticks: { color: C_TX3, font: { size: 10 }, autoSkip: false, maxTicksLimit: 960, maxRotation: 0, callback: (v, i) => (i % 96 === 48 && (window.innerWidth >= 700 || Math.floor(i / 96) % 2 === 1) ? labels[i].slice(0, 5) : '') } }),
        y: _fuelAxis(U) },
        plugins: { legend: legendBottom(), zoom: false, tooltip: { callbacks: { label: c => c.dataset.label + T(' : ', ': ') + nf(c.parsed.y, 2) + ' ' + U } } } }) }, 'ida-10days-' + st.zone + '-' + st.day);
    $('pkmk-ida-ten-n').textContent = SRC + SRC_DA + '.';
    const m = $('hs-pkmk-ida-ten-meta'); if (m) m.textContent = zName(st.zone) + (ds.length ? ' · ' + dm(ds[0]) + ' – ' + dm(ds[ds.length - 1]) : '');
    // daily averages: day-ahead over the day, each auction with its gap over the same quarter-hours (▲ red: auction dearer)
    const z = ((st.sum || {}).zones || {})[st.zone] || {};
    const gapCell = (r, a) => { const i = AUC.indexOf(a) * 3; if (!r || !ok(r[i]) || !ok(r[i + 1])) return '<td class="num">–</td>';
      const g = r[i] - r[i + 1]; return '<td class="num">' + nf(r[i], 2) + ' <span class="pkmk-gap">' + (Math.abs(g) < 0.005 ? '= ' : g > 0 ? '▲ ' : '▼ ') + sg(g, 2) + '</span>' +
        '<div class="pkmk-da">DA ' + nf(r[i + 1], 2) + '</div></td>'; };
    $('pkmk-ida-tentbl').innerHTML = '<thead><tr><th>' + T('Jour', 'Day') + '</th><th class="num">Day-ahead</th>' + AUC.map(a => '<th class="num">' + ALAB[a] + T(' (écart)', ' (gap)') + '</th>').join('') + '</tr></thead><tbody>' +
      ds.slice().reverse().map(d => { const j = st.da[d], zz = j && j.zones && j.zones[st.zone];
        return '<tr><td>' + dm(d) + '</td><td class="num">' + (zz && ok(zz.avg) ? nf(zz.avg, 2) : '–') + '</td>' + AUC.map(a => gapCell(z[d], a)).join('') + '</tr>'; }).join('') + '</tbody>';
    $('pkmk-ida-tentbl-n').textContent = T('€/MWh. Day-ahead : moyenne publiée du jour ; sous chaque enchère, « DA » : le day-ahead sur ses propres quarts d’heure (IDA3 : 12:00–24:00), base de l’écart, rouge quand l’enchère est plus chère. Jour sans donnée : –. ',
      '€/MWh. Day-ahead: the day’s published average; under each auction, « DA »: day-ahead over that auction’s own quarter-hours (IDA3: 12:00–24:00), the base of its gap, red when the auction is dearer. Day without data: –. ') + SRC + SRC_DA + '.';
  }
  function drawTen() {
    const ds = tenDays(), want = st.day;
    Promise.all([...new Set(ds.map(d => d.slice(0, 7)))].map(month).concat(ds.map(daily))).then(() => { if (st.day === want) tenChart(); });
  }

  function drawDay() {
    kpis(); mainChart(); gapChart();
    const hm = $('hs-pkmk-ida-day-meta'); if (hm) hm.textContent = zName(st.zone) + ' · ' + dmy(st.day);
    const inp = $('pkmk-ida-day'); if (inp) inp.value = st.day;
  }
  function setDay(d) {
    const ds = days(); if (!ds.length) return;
    if (!d || d < ds[0]) d = ds[0]; if (d > ds[ds.length - 1]) d = ds[ds.length - 1];
    st.day = d;
    Promise.all([month(d.slice(0, 7)), daily(d)]).then(() => { if (st.day === d) drawDay(); });
    drawTen();
  }
  function render() {
    coverage(); histChart(); table(); method();
    const ds = days(), b = $('pkmk-ida-badge');
    if (b && ds.length) b.textContent = T('Données au ', 'Data to ') + dm(ds[ds.length - 1]);
    const inp = $('pkmk-ida-day'); if (inp && ds.length) { inp.min = ds[0]; inp.max = ds[ds.length - 1]; }
    setDay(st.day);
  }
  const shift = n => { const ds = days(), i = ds.indexOf(st.day); if (i >= 0 && ds[i + n]) setDay(ds[i + n]); };

  PKBeta.mockups['pkmk-ida'] = pg => {
    const h = html(), w = pg.querySelector('.pkmk-wait');
    pg.querySelector('.pr-tabs-bar-filters').insertAdjacentHTML('beforeend', h.bar);
    pg.insertAdjacentHTML('beforeend', h.body);
    getJSON('history/ida/summary.json').then(d => {
      if (!d || !d.zones || !d.zones.FR) { if (w) w.textContent = T('Les prix des enchères intraday ne sont pas disponibles.', 'The intraday auction prices are not available.'); return; }
      if (w) w.remove();
      st.sum = d;
      const ds = days(), today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });
      st.day = ds.filter(x => x <= today).pop() || ds[ds.length - 1];
      render();
    });
    pg.addEventListener('change', e => {
      if (e.target.id === 'pkmk-ida-zone') { st.zone = e.target.value; try { localStorage.setItem('pk-ida-zone', st.zone); } catch (_) {} render(); }
      else if (e.target.id === 'pkmk-ida-day' && e.target.value) setDay(e.target.value);
    });
    pg.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.id === 'pkmk-ida-prev') shift(-1);
      else if (b.id === 'pkmk-ida-next') shift(1);
      else if (b.dataset.auc) { st.gapAuc = b.dataset.auc; gapChart(); }
    });
  };
  PKBeta.mockups['pkmk-ida'].state = st;
})();

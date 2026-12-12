// ════════════════════════════════════════════════════════════════════
// « Flotte BESS : dispatch mesuré » (#markets/bess-fleet), Électricité. MOCKUP of 12 Dec. 2026, awaiting the owner's go.
// Asked by the owner after an analyst's post on Belgian battery injection (Elia data): « si tu trouves les data,
// j'aimerais bien les avoir sur le site ». How the grid batteries of a zone actually behave, from the metered figures
// the operators publish: what they inject (discharge) and, where published, what they draw (charge), quarter-hour by
// quarter-hour, by semester. Loaded by js/beta-mockups.js the first time the page is opened.
// Data: data/history/bess_fleet.json, written by scripts/fetch_bess_fleet.py (RTE éCO2mix for France, Energy-Charts
// for the other zones, ENTSO-E B25 where Energy-Charts has nothing), with the day-ahead prices of data/history/daily.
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
  const dmy = iso => iso ? new Date(iso.slice(0, 10) + 'T12:00:00Z').toLocaleDateString(LOC, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';
  const BASE = () => (typeof DATA_BASE !== 'undefined' && DATA_BASE ? DATA_BASE : 'data/');
  const $ = id => document.getElementById(id);
  // a change in % with its arrow, or in points for a share or a correlation (js/kpi-tone.js colours it)
  const chgPct = (a, b, vs) => ok(a) && ok(b) && b ? (Math.abs(a / b - 1) < 0.005 ? '= ' : a > b ? '▲ ' : '▼ ') + sg((a / b - 1) * 100, 1) + ' % ' + vs : '';
  const chgPt = (a, b, vs, d, u) => ok(a) && ok(b) ? (Math.abs(a - b) < 0.005 ? '= ' : a > b ? '▲ ' : '▼ ') + sg(a - b, d) + (u || '') + ' ' + vs : '';
  const semName = s => !s ? '' : EN ? s : 'S' + s.slice(-1) + ' ' + s.slice(0, 4);
  const CITY = { 'Europe/Paris': ['Paris', 'Paris'], 'Europe/Brussels': ['Bruxelles', 'Brussels'], 'Europe/Rome': ['Rome', 'Rome'], 'Europe/Madrid': ['Madrid', 'Madrid'],
    'Europe/Athens': ['Athènes', 'Athens'], 'Europe/Sofia': ['Sofia', 'Sofia'], 'Europe/Warsaw': ['Varsovie', 'Warsaw'], 'Europe/Helsinki': ['Helsinki', 'Helsinki'],
    'Europe/Tallinn': ['Tallinn', 'Tallinn'], 'Europe/Riga': ['Riga', 'Riga'], 'Europe/Vilnius': ['Vilnius', 'Vilnius'], 'Europe/Zagreb': ['Zagreb', 'Zagreb'],
    'Europe/Bucharest': ['Bucarest', 'Bucharest'], 'Europe/Berlin': ['Berlin', 'Berlin'], 'Europe/Amsterdam': ['Amsterdam', 'Amsterdam'], 'Europe/Lisbon': ['Lisbonne', 'Lisbon'],
    'Europe/London': ['Londres', 'London'], 'Europe/Vienna': ['Vienne', 'Vienna'], 'Europe/Zurich': ['Zurich', 'Zurich'], 'Europe/Prague': ['Prague', 'Prague'],
    'Europe/Bratislava': ['Bratislava', 'Bratislava'], 'Europe/Budapest': ['Budapest', 'Budapest'], 'Europe/Ljubljana': ['Ljubljana', 'Ljubljana'],
    'Europe/Copenhagen': ['Copenhague', 'Copenhagen'], 'Europe/Stockholm': ['Stockholm', 'Stockholm'] };
  const city = tz => (CITY[tz] || [tz, tz])[EN ? 1 : 0];
  // one colour per semester, oldest the palest; the current one in the brand yellow
  const SEM_C = ['#5B6B7D', '#7F8FA3', '#4AA3E0', '#2DD4BF', '#A78BFA', '#F472B6', '#FB923C'];
  const CUR_C = '#FBBF24';
  const st = { zone: null, sem: null, data: null };
  try { const z = localStorage.getItem('pk-bessfleet-zone'); if (z) st.zone = z; } catch (_) {}

  const chev = '<svg class="hist-section-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>';
  const ico = d => '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
  const sec = (id, icon, title, meta, body) => '<div class="hist-section hist-section-strong" id="' + id + '"><div class="hist-section-header open" onclick="toggleStrongSection(\'' + id + '\')">' +
    '<div class="hist-section-title">' + ico(icon) + title + '<span class="pk-hs-meta" id="' + id + '-meta">' + meta + '</span></div>' + chev + '</div><div class="hist-section-body open" id="hs-body-' + id.slice(3) + '">' + body + '</div></div>';
  // a key figure; data-good="up": more battery activity, sharper timing on the prices is read as good news (CLAUDE.md › D2)
  const kpi = (l, v, u, c, meta) => '<div class="kpi-card" data-good="up"><div class="kpi-label">' + l + '</div><div class="kpi-value">' + v + '<span class="kpi-unit">' + u + '</span></div><div class="kpi-chg">' + (c || '') + '</div>' + (meta ? '<div class="kpi-meta">' + meta + '</div>' : '') + '</div>';
  const card = (cid, title, sub, h, note) => '<div class="chart-container fuel-card" style="margin-bottom:6px"><div class="fuel-card-head"><div><div class="table-title" id="' + cid + '-t">' + title + '</div>' +
    '<div class="fuel-card-sub" id="' + cid + '-sub">' + sub + '</div></div><span class="source-badge" id="' + cid + '-b"></span></div>' +
    '<div style="position:relative;height:' + h + 'px"><canvas id="' + cid + '"></canvas></div><div class="fuel-note" style="margin-bottom:0" id="' + cid + '-n">' + note + '</div></div>';
  const opt = (v, l, cur) => '<option value="' + esc(v) + '"' + (String(v) === String(cur) ? ' selected' : '') + '>' + esc(l) + '</option>';

  const Z = () => st.data && st.data.zones[st.zone];
  const zName = z => (st.data.zones[z] || {})[EN ? 'en' : 'fr'] || z;
  const sems = z => Object.keys(z.semesters).sort();
  // the source line under a chart: who publishes the figures, who republishes them
  function srcLine(z) {
    const s = z.sources || {}, parts = [];
    if (s.rte) parts.push('RTE éCO2mix');
    if (s.ec) parts.push('Energy-Charts (Fraunhofer ISE, CC BY 4.0)' + (z.original && z.original !== 'RTE' ? T(', d’après ', ', from ') + z.original : z.original === 'RTE' && !s.rte ? T(', d’après RTE', ', from RTE') : ''));
    if (s.entsoe) parts.push('ENTSO-E Transparency');
    return T('Source : ', 'Source: ') + parts.join(' · ') + (z.priceZone ? T(' · prix day-ahead ENTSO-E', ' · ENTSO-E day-ahead prices') : '') + '.';
  }

  function html() {
    return { bar: '<label class="pkmk-f">' + T('Zone', 'Zone') + ' <select id="pkmk-bf-zone" class="pk-select"></select></label>' +
        '<label class="pkmk-f">' + T('Semestre', 'Semester') + ' <select id="pkmk-bf-semsel" class="pk-select"></select></label>' +
        '<span class="updated-badge" id="pkmk-bf-badge"></span>',
      body:
      '<p class="pkmk-warn" id="pkmk-bf-cov"></p>' +
      sec('hs-pkmk-bf-kpi', '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>', T('Le semestre en chiffres', 'The semester in figures'), '',
        '<div class="kpi-strip fuel-kpis" id="pkmk-bf-kpis"></div>') +
      sec('hs-pkmk-bf-hours', '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>', T('Quand les batteries injectent', 'When the batteries inject'), '',
        '<div class="fuel-grid-2">' +
          card('pkmk-bf-sem', T('Injection moyenne par heure, semestre par semestre', 'Mean injection by hour, semester by semester'), '', 320, '') +
          card('pkmk-bf-fan', T('Dispersion par heure', 'Spread by hour'), '', 320, '') +
        '</div>') +
      sec('hs-pkmk-bf-tbl', '<path d="M3 3h18v18H3zM3 9h18M3 15h18M9 3v18"/>', T('Tous les semestres', 'Every semester'), '',
        '<div class="chart-container fuel-card" style="margin-bottom:6px"><div class="table-wrap" style="overflow-x:auto"><table class="data-table" id="pkmk-bf-table"></table></div><div class="fuel-note" style="margin-bottom:0" id="pkmk-bf-table-n"></div></div>') +
      sec('hs-pkmk-bf-zones', '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>', T('Les zones couvertes', 'The zones covered'), T('qui publie quoi, depuis quand', 'who publishes what, since when'),
        '<div class="chart-container fuel-card" style="margin-bottom:6px"><div class="table-wrap" style="overflow-x:auto"><table class="data-table" id="pkmk-bf-zones"></table></div>' +
        '<div class="fuel-note" style="margin-bottom:0">' + T('Source : Energy-Charts, RTE éCO2mix, ENTSO-E Transparency.', 'Source: Energy-Charts, RTE éCO2mix, ENTSO-E Transparency.') + '</div></div>' +
        '<details class="pk-meth"><summary>' + T('Méthode et sources', 'Method and sources') + '</summary><div class="pk-meth-b" id="pkmk-bf-meth"></div></details>') };
  }

  function fillSelects() {
    const d = st.data, zs = $('pkmk-bf-zone'), ss = $('pkmk-bf-semsel');
    zs.innerHTML = d.order.map(z => opt(z, zName(z), st.zone)).join('');
    const list = sems(Z()).slice().reverse();
    if (!st.sem || !Z().semesters[st.sem]) st.sem = list[0];
    ss.innerHTML = list.map(s => opt(s, semName(s) + (Z().semesters[s].last < (s.slice(0, 4) + (s.endsWith('1') ? '-06-30' : '-12-31')) ? T(' (en cours)', ' (so far)') : ''), st.sem)).join('');
  }

  function kpis() {
    const z = Z(), list = sems(z), i = list.indexOf(st.sem), s = z.semesters[st.sem], p = i > 0 ? z.semesters[list[i - 1]] : null;
    const vs = p ? 'vs ' + semName(list[i - 1]) : '';
    const peakU = s.max && s.max.r === 60 ? T('heure de pointe', 'peak hour') : T('quart d’heure de pointe', 'peak quarter-hour');
    const pkWhen = s.max && s.max.t ? (dmy(s.max.t) + ' ' + s.max.t.slice(11) + ' (' + city(z.tz) + ')') : '';
    let h = kpi(T('Injection moyenne', 'Mean injection'), nf(s.mean, s.mean < 20 ? 1 : 0), 'MW', p ? chgPct(s.mean, p.mean, vs) : '', nf(s.energyGWh, 0) + T(' GWh injectés · ', ' GWh injected · ') + s.days + T(' jours', ' days')) +
      kpi(T('Pointe d’injection', 'Peak injection'), nf(s.max && s.max.v, 0), 'MW', p ? chgPct(s.max && s.max.v, p.max && p.max.v, vs) : '', peakU + ' · ' + pkWhen) +
      kpi(T('Pointe ÷ moyenne', 'Peak ÷ mean'), nf(s.ratio, 1), '×', p ? chgPct(s.ratio, p.ratio, vs) : '', T('heure la plus forte du profil moyen ÷ moyenne', 'strongest hour of the mean profile ÷ mean'));
    if (ok(s.top4)) h += kpi(T('Injection aux 4 heures les plus chères', 'Injection in the 4 dearest hours'), nf(s.top4, 0), '%', p && ok(p.top4) ? chgPt(s.top4, p.top4, vs, 1, ' pts') : '', T('part de l’énergie injectée chaque jour pendant ses 4 heures day-ahead les plus chères (17 % si l’injection était plate)', 'share of each day’s energy injected in its 4 dearest day-ahead hours (17 % if injection were flat)'));
    if (ok(s.corr)) h += kpi(T('Corrélation avec le prix', 'Correlation with the price'), nf(s.corr, 2), '', p && ok(p.corr) ? chgPt(s.corr, p.corr, vs, 2) : '', T('dans la journée, injection et prix day-ahead · moyenne de ', 'within the day, injection and day-ahead price · mean of ') + s.corrDays + T(' jours', ' days'));
    const fullChg = ok(s.chgMean) && !s.chgPartial && !(p && p.chgPartial);   // a charge series with holes at the source: no card (said in the coverage line)
    if (fullChg) h += kpi(T('Charge moyenne', 'Mean charging'), nf(s.chgMean, s.chgMean < 20 ? 1 : 0), 'MW', p && ok(p.chgMean) ? chgPct(s.chgMean, p.chgMean, vs) : '', nf(s.chgGWh, 0) + T(' GWh soutirés', ' GWh drawn'));
    if (fullChg && ok(s.roundTrip)) h += kpi(T('Restitué ÷ soutiré', 'Returned ÷ drawn'), nf(s.roundTrip, 0), '%', p && ok(p.roundTrip) ? chgPt(s.roundTrip, p.roundTrip, vs, 1, ' pts') : '', T('énergie injectée ÷ énergie soutirée sur le semestre (rendement apparent du parc)', 'energy injected ÷ energy drawn over the semester (apparent fleet efficiency)'));
    $('pkmk-bf-kpis').innerHTML = h;
    const m = $('hs-pkmk-bf-kpi-meta');
    if (m) m.textContent = zName(st.zone) + ' · ' + semName(st.sem) + ' · ' + dmy(s.first) + ' – ' + dmy(s.last) + (p ? T(' · comparé à ', ' · compared with ') + semName(list[i - 1]) : '');
  }

  const legendBottom = extra => ({ display: true, position: 'bottom', labels: Object.assign({ color: C_TX2, font: { size: 10 }, boxWidth: 10, padding: 10 }, extra || {}) });
  const HOURS = Array.from({ length: 24 }, (_, h) => h + ' h');
  const xHour = z => Object.assign(_fuelXAxis(), { title: { display: true, text: T('heure de la journée (', 'hour of the day (') + city(z.tz) + ')', color: C_TX3, font: { size: 10 } } });

  function semChart() {
    const z = Z(), list = sems(z), last = list[list.length - 1];
    const ds = list.map((s, k) => {
      const c = s === last ? CUR_C : SEM_C[Math.max(0, SEM_C.length - list.length + k)] || SEM_C[k % SEM_C.length];
      return { label: semName(s) + (z.semesters[s].days < 150 ? ' (' + z.semesters[s].days + T(' j)', ' d)') : ''), data: z.semesters[s].hourMean, borderColor: c, backgroundColor: c,
        borderWidth: s === last ? 2.4 : 1.5, pointRadius: 0, tension: 0, pkKeepColor: true, spanGaps: true };
    });
    _fuelChart('pkmk-bf-sem', { type: 'line', data: { labels: HOURS, datasets: ds },
      options: _fuelOpts({ scales: { x: xHour(z), y: _fuelAxis('MW', { beginAtZero: true }) }, plugins: { legend: legendBottom(), zoom: false, pkSteps: false,
        tooltip: { callbacks: { label: c => c.dataset.label + T(' : ', ': ') + nf(c.parsed.y, 1) + ' MW' } } } }) }, 'bess-fleet-hours-' + st.zone);
    $('pkmk-bf-sem-sub').textContent = T('MW injectés en moyenne à chaque heure, une ligne par semestre', 'MW injected on average at each hour, one line per semester');
    $('pkmk-bf-sem-n').textContent = srcLine(z);
    $('pkmk-bf-sem-b').textContent = 'PowerKlock';
  }

  function fanChart() {
    const z = Z(), s = z.semesters[st.sem], f = s.fan;
    const band = (lo, hi, a, lab) => [
      { label: lab, data: f[hi], borderWidth: 0, pointRadius: 0, tension: 0, backgroundColor: 'rgba(251,191,36,' + a + ')', borderColor: 'transparent', fill: '+1', pkKeepColor: true, pkBand: 1 },
      { label: lab + ' ', data: f[lo], borderWidth: 0, pointRadius: 0, tension: 0, backgroundColor: 'transparent', borderColor: 'transparent', fill: false, pkKeepColor: true, pkHide: 1 }];
    const ds = [].concat(band('p1', 'p99', 0.10, 'P1–P99'), band('p5', 'p95', 0.16, 'P5–P95'), band('p10', 'p90', 0.24, 'P10–P90'), band('p25', 'p75', 0.36, 'P25–P75'),
      [{ label: T('Médiane', 'Median'), data: f.p50, borderColor: CUR_C, backgroundColor: CUR_C, borderWidth: 2, pointRadius: 0, tension: 0, fill: false, pkKeepColor: true },
        { label: T('Moyenne', 'Mean'), data: s.hourMean, borderColor: '#E6EDF3', backgroundColor: '#E6EDF3', borderWidth: 1.5, borderDash: [5, 4], pointRadius: 0, tension: 0, fill: false, pkKeepColor: true }]);
    _fuelChart('pkmk-bf-fan', { type: 'line', data: { labels: HOURS, datasets: ds },
      options: _fuelOpts({ scales: { x: xHour(z), y: _fuelAxis('MW', { beginAtZero: true }) },
        plugins: { legend: legendBottom({ filter: (it, d) => !d.datasets[it.datasetIndex].pkHide }), zoom: false, pkSteps: false,
          tooltip: { filter: it => !it.dataset.pkHide, callbacks: { label: c => c.dataset.label + T(' : ', ': ') + nf(c.parsed.y, 0) + ' MW' } } } }) }, 'bess-fleet-fan-' + st.zone);
    $('pkmk-bf-fan-t').textContent = T('Dispersion par heure · ', 'Spread by hour · ') + semName(st.sem);
    $('pkmk-bf-fan-sub').textContent = T('MW injectés : percentiles de toutes les valeurs publiées à cette heure (', 'MW injected: percentiles of every value published at that hour (') +
      (s.res.indexOf(15) >= 0 ? T('quarts d’heure', 'quarter-hours') : T('heures', 'hours')) + ')';
    $('pkmk-bf-fan-n').textContent = srcLine(z);
    $('pkmk-bf-fan-b').textContent = 'PowerKlock';
  }

  function table() {
    const z = Z(), list = sems(z).slice().reverse(), chg = z.charge;
    const th = '<thead><tr><th>' + T('Semestre', 'Semester') + '</th><th class="num">' + T('Jours', 'Days') + '</th><th class="num">' + T('Moyenne, MW', 'Mean, MW') + '</th><th class="num">' + T('Pointe, MW', 'Peak, MW') +
      '</th><th class="num">' + T('Pointe ÷ moyenne', 'Peak ÷ mean') + '</th><th class="num">' + T('4 h les plus chères', '4 dearest hours') + '</th><th class="num">' + T('Corrélation', 'Correlation') + '</th>' +
      (chg ? '<th class="num">' + T('Charge, MW', 'Charging, MW') + '</th><th class="num">' + T('Restitué ÷ soutiré', 'Returned ÷ drawn') + '</th>' : '') + '</tr></thead>';
    $('pkmk-bf-table').innerHTML = th + '<tbody>' + list.map(k => { const s = z.semesters[k];
      return '<tr><td>' + semName(k) + '</td><td class="num">' + s.days + '</td><td class="num">' + nf(s.mean, 1) + '</td><td class="num">' + nf(s.max && s.max.v, 0) + '</td><td class="num">' + nf(s.ratio, 1) +
        '</td><td class="num">' + (ok(s.top4) ? nf(s.top4, 0) + ' %' : '–') + '</td><td class="num">' + nf(s.corr, 2) + '</td>' +
        (chg ? '<td class="num">' + nf(s.chgMean, 1) + (s.chgPartial ? '*' : '') + '</td><td class="num">' + (ok(s.roundTrip) ? nf(s.roundTrip, 0) + ' %' + (s.chgPartial ? '*' : '') : '–') + '</td>' : '') + '</tr>'; }).join('') + '</tbody>';
    const part = chg && list.some(k => z.semesters[k].chgPartial);
    $('pkmk-bf-table-n').textContent = srcLine(z) + (part ? T(' * Charge publiée de façon incomplète par la source (jours manquants, ou plus d’énergie restituée que soutirée) : chiffre non représentatif.', ' * Charging published incompletely by the source (missing days, or more energy returned than drawn): figure not representative.') : '');
    const m = $('hs-pkmk-bf-tbl-meta'); if (m) m.textContent = zName(st.zone) + T(' · depuis ', ' · since ') + dmy(z.first);
  }

  const SRC_S = k => ({ rte: 'RTE éCO2mix', ec: 'Energy-Charts', entsoe: 'ENTSO-E' }[k] || k);
  function zones() {
    const d = st.data;
    $('pkmk-bf-zones').innerHTML = '<thead><tr><th>' + T('Zone', 'Zone') + '</th><th>' + T('Source', 'Source') + '</th><th>' + T('Données d’origine', 'Original data') + '</th><th>' + T('Depuis', 'Since') +
      '</th><th>' + T('Pas', 'Step') + '</th><th>' + T('Mesuré', 'Metered') + '</th></tr></thead><tbody>' +
      d.order.map(k => { const z = d.zones[k];
        return '<tr><td>' + esc(zName(k)) + '</td><td class="pkbf-t">' + Object.keys(z.sources).map(s => SRC_S(s) + ' (' + dmy(z.sources[s].first) + ' – ' + dmy(z.sources[s].last) + ')').join('<br>') + '</td><td class="pkbf-t">' +
          esc(z.original || T('non précisé par la source', 'not stated by the source')) + '</td><td>' + dmy(z.first) + '</td><td class="pkbf-t">' + steps(z, 1) + '</td><td class="pkbf-t">' +
          (z.charge ? T('injection et charge', 'injection and charging') : T('injection seule', 'injection only')) + '</td></tr>'; }).join('') + '</tbody>';
  }

  // the steps of the published series, in time order (« 60 min jusqu’au 30 juin 2025 puis 15 min »)
  const steps = (z, short) => { const rf = z.resFrom || {}, rs = z.res.slice().sort((a, b) => String(rf[a] || '').localeCompare(String(rf[b] || '')));
    if (short) return rs.join(' → ') + ' min';
    return rs.map((r, k) => r + ' min' + (k < rs.length - 1 && rf[rs[k + 1]] ? T(' jusqu’au ', ' until ') + dmy(rf[rs[k + 1]]) : '')).join(T(' puis ', ' then ')); };
  function coverage() {
    const z = Z(), el = $('pkmk-bf-cov');
    el.innerHTML = '<b>' + T('Maquette', 'Mockup') + '</b> · ' + esc(zName(st.zone)) + T(' : données publiées du ', ': data published from ') + dmy(z.first) + T(' au ', ' to ') + dmy(z.last) +
      ' (' + z.days + T(' jours), ', ' days), ') + (z.charge ? T('injection et charge', 'injection and charging') : T('injection seule : la charge des batteries n’est pas publiée', 'injection only: battery charging is not published')) +
      T(', pas de ', ', step of ') + steps(z) + '. ' +
      (z.charge && Z().semesters[st.sem] && Z().semesters[st.sem].chgPartial ? T('La charge est publiée de façon incomplète ce semestre : charge et restitué ÷ soutiré ne sont pas montrés en chiffres clés. ', 'Charging is published incompletely this semester: charging and returned ÷ drawn are not shown as key figures. ') : '') +
      (!z.priceZone ? T('Pas de prix day-ahead national unique (plusieurs zones de prix) : part aux heures chères et corrélation non calculées. ', 'No single national day-ahead price (several price zones): share in the dear hours and correlation not computed. ') : '') + esc(srcLine(z));
  }

  function method() {
    const z = Z(), el = $('pkmk-bf-meth');
    el.innerHTML = '<p>' + T('<b>Ce qui est mesuré.</b> La puissance que les batteries raccordées au réseau injectent (décharge) et, là où l’opérateur la publie, celle qu’elles soutirent (charge), telle que publiée par le gestionnaire de réseau : RTE pour la France (éCO2mix, données temps réel, depuis le 1er septembre 2026 ; avant, la même série republiée par Energy-Charts), Elia pour la Belgique (republiée par Energy-Charts ; l’API d’Elia interdit les robots, elle n’est pas lue), les gestionnaires nationaux ailleurs (republiés par Energy-Charts, ou ENTSO-E, type de production B25 « Energy storage »). La Belgique ne publie que l’injection.',
        '<b>What is metered.</b> The power that grid-connected batteries inject (discharge) and, where the operator publishes it, the power they draw (charge), as published by the grid operator: RTE for France (éCO2mix real-time data, since 1 September 2026; before, the same series republished by Energy-Charts), Elia for Belgium (republished by Energy-Charts; Elia’s API forbids robots, it is not read), the national operators elsewhere (republished by Energy-Charts, or ENTSO-E, production type B25 « Energy storage »). Belgium publishes injection only.') + '</p>' +
      '<p>' + T('<b>Heures.</b> Chaque valeur est placée à l’heure locale de la zone (', '<b>Hours.</b> Each value is placed at the zone’s local time (') + city(z.tz) + T(') du jour de livraison. Le jour du passage à l’heure d’été, l’heure sautée reste vide ; à l’heure d’hiver, l’heure répétée est moyennée.', ') on the delivery day. On the day clocks go forward, the skipped hour stays empty; when they go back, the repeated hour is averaged.') + '</p>' +
      '<p>' + T('<b>Définitions.</b> Injection moyenne : moyenne de toutes les valeurs du semestre, pondérée par leur durée. Pointe : la plus forte valeur publiée (un quart d’heure, ou une heure là où la source est horaire). Pointe ÷ moyenne : l’heure la plus forte du profil moyen (premier graphique) divisée par la moyenne du semestre ; elle dit à quel point l’injection se concentre sur quelques heures. Injection aux 4 heures les plus chères : chaque jour, les 4 heures dont le prix day-ahead moyen est le plus élevé ; l’énergie injectée pendant ces heures, rapportée à toute l’énergie injectée (cumul du semestre ; 4/24 = 17 % si l’injection était plate). Corrélation : pour chaque jour, le coefficient de Pearson entre l’injection et le prix day-ahead (au quart d’heure quand la source l’est, à l’heure sinon), puis la moyenne des jours. Restitué ÷ soutiré : énergie injectée ÷ énergie soutirée sur le semestre, un rendement apparent qui inclut les pertes et le stock en début et fin de période.',
        '<b>Definitions.</b> Mean injection: mean of every value of the semester, weighted by its duration. Peak: the highest value published (a quarter-hour, or an hour where the source is hourly). Peak ÷ mean: the strongest hour of the mean profile (first chart) divided by the semester’s mean; it says how much injection concentrates on a few hours. Injection in the 4 dearest hours: each day, the 4 hours with the highest average day-ahead price; the energy injected in those hours over all energy injected (semester total; 4/24 = 17 % if injection were flat). Correlation: for each day, Pearson’s coefficient between injection and the day-ahead price (per quarter-hour where the source has them, per hour otherwise), then the mean over days. Returned ÷ drawn: energy injected ÷ energy drawn over the semester, an apparent efficiency that includes losses and the stored energy at the start and end of the period.') + '</p>' +
      '<p>' + T('<b>Écarts avec d’autres analyses.</b> Les chiffres publiés sur la Belgique à partir de l’API d’Elia peuvent différer : Energy-Charts republie la série d’Elia au pas horaire (une pointe horaire est plus basse qu’une pointe au quart d’heure), et les définitions de la pointe ÷ moyenne ou de la corrélation (quotidienne ou sur tout le semestre) varient d’une analyse à l’autre.',
        '<b>Gaps with other analyses.</b> Figures published on Belgium from Elia’s API may differ: Energy-Charts republishes Elia’s series hourly (an hourly peak is lower than a quarter-hour peak), and the definitions of peak ÷ mean or of the correlation (daily or over the whole semester) vary between analyses.') + '</p>' +
      '<p>' + T('Prix : day-ahead de la zone (ENTSO-E), fichiers quotidiens du site. Calcul : scripts/fetch_bess_fleet.py, chaque matin.', 'Prices: the zone’s day-ahead (ENTSO-E), the site’s daily files. Computed by scripts/fetch_bess_fleet.py, every morning.') + '</p>';
  }

  function render() {
    if (!st.data) return;
    if (!st.data.zones[st.zone]) st.zone = st.data.order[0];
    fillSelects(); coverage(); kpis(); semChart(); fanChart(); table(); zones(); method();
    const b = $('pkmk-bf-badge'); if (b) b.textContent = T('Données au ', 'Data to ') + dmy(Z().last);
    const hm = $('hs-pkmk-bf-hours-meta'); if (hm) hm.textContent = zName(st.zone) + T(' · heure locale de ', ' · local time of ') + city(Z().tz);
  }

  PKBeta.mockups['pkmk-fleet'] = pg => {
    const h = html(), w = pg.querySelector('.pkmk-wait');
    pg.querySelector('.pr-tabs-bar-filters').insertAdjacentHTML('beforeend', h.bar);
    pg.insertAdjacentHTML('beforeend', h.body);
    fetch(BASE() + 'history/bess_fleet.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null).then(d => {
      if (!d || !d.zones || !d.order || !d.order.length) { if (w) w.textContent = T('Les données des batteries ne sont pas disponibles.', 'The battery data is not available.'); return; }
      if (w) w.remove();
      st.data = d; render();
    });
    pg.addEventListener('change', e => {
      if (e.target.id === 'pkmk-bf-zone') { st.zone = e.target.value; st.sem = null; try { localStorage.setItem('pk-bessfleet-zone', st.zone); } catch (_) {} render(); }
      else if (e.target.id === 'pkmk-bf-semsel') { st.sem = e.target.value; render(); }
    });
  };
  PKBeta.mockups['pkmk-fleet'].state = st;
})();

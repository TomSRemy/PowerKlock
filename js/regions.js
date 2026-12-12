// ════════════════════════════════════════════════════════════════════
// FRANCE REGIONS — RTE éCO2mix regional, from the site's file
//   data/history/regions/live.json (scripts/fetch_fr_regions_monthly.py, RTE's éCO2mix files, every morning):
//   the regions' daily averages of the last 45 days (consumption, production per technology, load factors TCH %)
//   and their monthly load factors since 2020.
// Until 12 Dec. 2026 the browser read ODRÉ's API; ODRÉ's robots.txt forbids scripts there. Two charts had no other
// source and are stopped, saying so: the installed capacity of the national registry of installations and the
// daily gas and electricity consumption (NaTran, Teréga, RTE).
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  const T = (fr, en) => (!window.PKI18n || PKI18n.lang !== 'en') ? fr : en;
  const base = () => (typeof DATA_BASE !== 'undefined' && DATA_BASE ? DATA_BASE : 'data/');
  let liveP = null;
  function live() {
    return liveP || (liveP = fetch(base() + 'history/regions/live.json').then(r => r.ok ? r.json() : null).catch(() => null));
  }
  const STOPPED = () => T('Non lu depuis le 12 déc. 2026 : ODRÉ, seul à publier ces données, interdit leur lecture par des scripts. Elles reviendront avec l’accès au portail de données de RTE.',
    'Not read since 12 Dec. 2026: ODRÉ, the only publisher of these data, forbids scripts from reading them. They will come back with access to RTE’s data portal.');
  const SHORT = { 'Auvergne-Rhône-Alpes': 'ARA', 'Bourgogne-Franche-Comté': 'BFC', 'Bretagne': 'BRE', 'Centre-Val de Loire': 'CVL', 'Grand Est': 'GES',
    'Hauts-de-France': 'HDF', 'Normandie': 'NOR', 'Nouvelle-Aquitaine': 'NAQ', 'Occitanie': 'OCC', 'Pays de la Loire': 'PDL',
    "Provence-Alpes-Côte d'Azur": 'PACA', 'Île-de-France': 'IDF' };
  const f1 = v => v == null || isNaN(v) ? '–' : (+v).toFixed(1);

  // Daily averages per region for one Paris day.
  async function regionDay(day) {
    const L = await live(), D = L && L.days && L.days[day];
    return D ? Object.entries(D).map(([r, o]) => Object.assign({ libelle_region: r }, o)) : null;
  }
  // Latest day with (nearly) complete regional data, within 5 days.
  async function latestDay() {
    for (let k = 1; k <= 5; k++) {
      const d = _renAdd(pkTodayISO(), -k), r = await regionDay(d);
      if (r && r.every(x => x.n >= 90)) return { day: d, rows: r };
    }
    return null;
  }

  function reg(def) {
    if (!window.PKW) return;
    PKW.register(Object.assign({ category: 'france', page: 'regions', source: 'RTE éCO2mix', size: { w: 6, h: 5 } }, def));
  }

  // Load factors over a window: the latest day, rolling 7 or 30 days, the year to date or a past calendar year (note 104).
  // Days come from the real-time regional data; years from the monthly averages of the consolidated and real-time data,
  // weighted by the number of quarter-hours behind each month.
  const LF_Y = new Date().getFullYear();
  const LF_WIN = { key: 'win', label: 'Window', options: [['day', 'Latest day'], ['7', '7 days'], ['30', '30 days'], ['ytd', 'Year to date'],
    [String(LF_Y - 1), String(LF_Y - 1)], [String(LF_Y - 2), String(LF_Y - 2)], [String(LF_Y - 3), String(LF_Y - 3)]] };
  // monthly load factors of every region: [{libelle_region, ym, wind, solar, n}]
  async function lfMonthsAll() {
    const L = await live(), out = [];
    Object.entries((L && L.lf) || {}).forEach(([r, ms]) => Object.entries(ms).forEach(([ym, v]) => out.push({ libelle_region: r, ym, wind: v[0], solar: v[1], n: v[2] || v[3] })));
    return out;
  }
  async function lfWindow(win, L) {
    if (win === '7' || win === '30') {
      const J = await live(), from = _renAdd(L.day, 1 - +win), by = {};
      Object.entries((J && J.days) || {}).forEach(([d, D]) => { if (d < from || d > L.day) return;
        Object.entries(D).forEach(([r, o]) => { const b = by[r] = by[r] || { libelle_region: r, w: 0, nw: 0, s: 0, ns: 0 }, n = o.n || 0;
          if (o.lf_wind != null) { b.w += o.lf_wind * n; b.nw += n; } if (o.lf_solar != null) { b.s += o.lf_solar * n; b.ns += n; } }); });
      const rows = Object.values(by).map(b => ({ libelle_region: b.libelle_region, lf_wind: b.nw ? b.w / b.nw : null, lf_solar: b.ns ? b.s / b.ns : null }));
      return rows.length ? { rows, label: _renFmtDay(from) + ' → ' + _renFmtDay(L.day) } : null;
    }
    const y = win === 'ytd' ? String(LF_Y) : win, all = (await lfMonthsAll()).filter(r => r.ym.slice(0, 4) === y);
    if (!all.length) return null;
    const by = {};
    all.forEach(r => { const o = by[r.libelle_region] = by[r.libelle_region] || { libelle_region: r.libelle_region, w: 0, s: 0, n: 0 }; const n = +r.n || 0; o.w += (+r.wind || 0) * n; o.s += (+r.solar || 0) * n; o.n += n; });
    const rows = Object.values(by).filter(o => o.n).map(o => ({ libelle_region: o.libelle_region, lf_wind: o.w / o.n, lf_solar: o.s / o.n }));
    return { rows, label: win === 'ytd' ? y + ' → ' + _renFmtDay(L.day) : y };
  }
  reg({
    id: 'fr-reg-lf', title: 'France regions · wind & solar load factors', pageCanvas: 'reg-lf',
    desc: 'Average load factor (output ÷ installed capacity) of wind and solar per region, over the latest complete day, 7 or 30 days, the year to date or a past year.',
    params: [LF_WIN], defaults: { win: 'day' },
    async draw(cid, p) {
      const L = await latestDay();
      if (!L) { noDataMsg(cid, T('Pas de données régionales récentes', 'No recent regional data'), 'RTE éCO2mix'); return null; }
      const win = (p && p.win) || 'day', W = win === 'day' ? { rows: L.rows, label: _renFmtDay(L.day) } : await lfWindow(win, L);
      if (!W) { noDataMsg(cid, T('Pas de facteurs de charge régionaux sur cette période', 'No regional load factors for this window'), 'RTE éCO2mix'); return { L }; }
      const rows = W.rows.slice().sort((x, y) => (y.lf_wind || 0) - (x.lf_wind || 0));
      _fuelChart(cid, { type: 'bar', data: { labels: rows.map(r => SHORT[r.libelle_region] || r.libelle_region), datasets: [
        { label: 'Wind load factor (%)', data: rows.map(r => r.lf_wind == null ? null : +(+r.lf_wind).toFixed(1)), backgroundColor: rgba('#14D3A9', .75), borderRadius: 2 },
        { label: 'Solar load factor (%)', data: rows.map(r => r.lf_solar == null ? null : +(+r.lf_solar).toFixed(1)), backgroundColor: rgba('#FBBF24', .75), borderRadius: 2 },
      ] }, options: _fuelOpts({ scales: { x: _fuelXAxis(), y: _fuelAxis('% of installed capacity', { beginAtZero: true }) } }) }, 'regional-load-factors-' + win + '-' + L.day);
      return { sub: W.label, label: W.label, L };
    },
  });

  // Installed capacity per region and technology from the national registry (kW → GW): ODRÉ only, stopped (STOPPED).
  function regionCapacity() { return Promise.resolve(null); }
  const FIL = [['Nucléaire', 'Nuclear', '#7B4B9C'], ['Hydraulique', 'Hydro', '#3FA6B4'], ['Eolien', 'Wind', '#14D3A9'], ['Solaire', 'Solar', '#FBBF24'],
    ['Thermique non renouvelable', 'Fossil thermal', '#ED6965'], ['Bioénergies', 'Bioenergy', '#94D2BD'], ['Stockage non hydraulique', 'Storage (non-hydro)', '#2C7DA0']];
  reg({
    id: 'fr-reg-cap', title: 'France regions · installed capacity', pageCanvas: 'reg-cap', size: { w: 12, h: 6 },
    desc: 'Installed capacity per region and technology from the national registry of installations (GW).',
    async draw(cid) {
      const rows = await regionCapacity();
      if (!rows) { noDataMsg(cid, T('Registre national des installations · ', 'National registry of installations · ') + STOPPED(), ''); return null; }
      const regions = [...new Set(rows.map(r => r.region).filter(r => SHORT[r]))];
      const tot = rg => rows.filter(r => r.region === rg).reduce((a, r) => a + (r.kw || 0), 0);
      regions.sort((x, y) => tot(y) - tot(x));
      const val = (rg, fil) => { const r = rows.find(x => x.region === rg && x.filiere === fil); return r && r.kw ? +(r.kw / 1e6).toFixed(2) : 0; };
      _fuelChart(cid, { type: 'bar', data: { labels: regions.map(r => SHORT[r] || r), datasets: FIL.map(([fr, en, col]) => ({
        label: PK.fr() ? fr.replace(/^Eolien$/, 'Éolien') : en, data: regions.map(rg => val(rg, fr)), backgroundColor: rgba(col, .8), borderWidth: 0, stack: 'c' })) },
        options: _fuelOpts({ scales: { x: Object.assign(_fuelXAxis(), { stacked: true }), y: _fuelAxis('GW', { stacked: true, beginAtZero: true }) } }) }, 'regional-capacity');
      return { sub: 'registry of installations · ' + regions.length + ' regions' };
    },
  });

  // Monthly wind / solar load factor of one region since load factors exist
  // (final, consolidated and real-time months, data/history/regions/live.json).
  const REGIONS = Object.keys(SHORT).sort((a, b) => a.localeCompare(b, 'fr'));
  const REGION_PARAM = { key: 'region', label: 'Region', inTitle: true, options: REGIONS.map(r => [r, r]) };
  async function lfMonthly(region) {
    const L = await live(), ms = (L && L.lf && L.lf[region]) || {};
    return Object.entries(ms).filter(([, v]) => v[0] != null || v[1] != null).map(([ym, v]) => ({ ym, wind: v[0], solar: v[1] })).sort((a, b) => a.ym < b.ym ? -1 : 1);
  }
  reg({
    id: 'fr-reg-lf-history', title: 'Regional load factors, monthly', pageCanvas: 'reg-lf-hist', size: { w: 12, h: 5 },
    desc: 'Monthly average wind and solar load factor of one French region since RTE publishes them: a yield reference for regional PPAs.',
    params: [REGION_PARAM], defaults: { region: 'Occitanie' },
    async draw(cid, p) {
      const rows = await lfMonthly(p.region);
      if (!rows.length) { noDataMsg(cid, ((!window.PKI18n || PKI18n.lang !== 'en') ? 'Pas de facteurs de charge pour ' : 'No load factors for ') + p.region, 'RTE éCO2mix'); return null; }
      const r1 = v => v == null ? null : +(+v).toFixed(1);
      _fuelChart(cid, { type: 'line', data: { labels: rows.map(r => r.ym), datasets: [
        _fuelLineDs('Wind load factor (%)', rows.map(r => r1(r.wind)), '#14D3A9', { borderWidth: 1.8 }),
        _fuelLineDs('Solar load factor (%)', rows.map(r => r1(r.solar)), '#FBBF24', { borderWidth: 1.8 }),
      ] }, options: _fuelOpts({ scales: { x: _fuelXAxis(), y: _fuelAxis('% of installed capacity', { beginAtZero: true }) } }) }, 'load-factor-' + p.region);
      return { sub: p.region + ' · ' + rows[0].ym + ' → ' + rows[rows.length - 1].ym };
    },
  });

  // France daily gas and electricity consumption (GW, daily averages).
  const DEM_PERIOD = { key: 'years', label: 'History', options: [['1', '1 year'], ['3', '3 years'], ['5', '5 years'], ['14', 'Since 2012']] };
  reg({
    id: 'fr-gas-elec', title: 'France · daily gas and electricity consumption', pageCanvas: 'reg-gas-elec', size: { w: 12, h: 5 },
    desc: 'Daily average consumption in GW: gas (NaTran + Teréga, PCS) and electricity (RTE), consolidated data.',
    params: [DEM_PERIOD], defaults: { years: '3' },
    async draw(cid, p) {
      // ODRÉ's consommation-quotidienne-brute, the only publisher of this series: stopped since 12 Dec. 2026 (STOPPED)
      const raw = null;
      if (!raw || !raw.length) { noDataMsg(cid, T('Consommation quotidienne de gaz et d’électricité · ', 'Daily gas and electricity consumption · ') + STOPPED(), ''); return null; }
      const rows = raw.map(r => ({ d: r.date.split('/').reverse().join('-'), gas: r.gas, elec: r.elec }))
        .filter(r => r.gas != null || r.elec != null).sort((a, b) => a.d < b.d ? -1 : 1);
      const gw = v => v == null ? null : +(v / 1000).toFixed(2);
      _fuelChart(cid, { type: 'line', data: { labels: rows.map(r => r.d), datasets: [
        _fuelLineDs('Gas (GW, PCS)', rows.map(r => gw(r.gas)), '#C4A57B', { borderWidth: 1.4 }),
        _fuelLineDs('Electricity (GW)', rows.map(r => gw(r.elec)), '#14D3A9', { borderWidth: 1.4 }),
      ] }, options: _fuelOpts({ scales: { x: _fuelXAxis(), y: _fuelAxis('GW', { beginAtZero: true }) } }) }, 'fr-gas-elec');
      return { sub: rows[0].d + ' → ' + rows[rows.length - 1].d + ' (consolidated, ~6-week lag)' };
    },
  });

  window.renderRegions = async function () {
    const upd = document.getElementById('reg-upd');
    const lw = window._regLfWin || 'day';
    const lf = await PKW.draw('fr-reg-lf', 'reg-lf', { win: lw });
    PKW.periodButtons('reg-lf', LF_WIN.options.map(o => [o[0], { day: 'D', '7': '7D', '30': '30D', ytd: 'YTD' }[o[0]] || o[0]]), lw, v => {
      window._regLfWin = v;
      PKW.draw('fr-reg-lf', 'reg-lf', { win: v }).then(r => { if (r && r.label) document.getElementById('reg-lf-title').textContent = 'Wind & solar load factors · ' + r.label; });
    });
    const sel = document.getElementById('reg-region');
    if (sel && !sel.options.length) { sel.innerHTML = REGIONS.map(r => `<option value="${r}">${r}</option>`).join(''); sel.value = 'Occitanie'; }
    const drawHist = () => PKW.draw('fr-reg-lf-history', 'reg-lf-hist', { region: sel ? sel.value : 'Occitanie' }).then(r => {
      addFullscreen('reg-lf-hist'); addDownload('reg-lf-hist', 'regional-load-factor');
      const t = document.getElementById('reg-lf-hist-sub'); if (t && r) t.textContent = (window.PKI18n && PKI18n.lang !== 'en' ? 'Moyenne mensuelle (%) · ' : 'Monthly average (%) · ') + r.sub;
    });
    if (sel && !sel._wired) { sel._wired = true; sel.addEventListener('change', drawHist); }
    drawHist();
    PKW.draw('fr-reg-cap', 'reg-cap').then(() => { addFullscreen('reg-cap'); addDownload('reg-cap', 'regional-capacity'); });
    const yrs = window._regYears || '3';
    PKW.draw('fr-gas-elec', 'reg-gas-elec', { years: yrs }).then(r => {
      addFullscreen('reg-gas-elec'); addDownload('reg-gas-elec', 'fr-gas-elec');
      const s = document.getElementById('reg-gas-elec-sub'); if (s && r) s.textContent = 'Daily averages, GW · ' + r.sub;
    });
    PKW.periodButtons('reg-gas-elec', DEM_PERIOD.options.map(o => [o[0], o[0] === '14' ? 'All' : o[0] + 'Y']), yrs, v => { window._regYears = v; PKW.draw('fr-gas-elec', 'reg-gas-elec', { years: v }); });
    setTimeout(() => { addFullscreen('reg-lf'); addDownload('reg-lf', 'regional-load-factors'); }, 100);
    const L = lf && lf.L;
    if (!L) { if (upd) upd.textContent = 'Regional éCO2mix not reachable'; return; }
    if (upd) upd.textContent = 'RTE éCO2mix régional · ' + _renFmtDay(L.day);
    document.getElementById('reg-lf-title').textContent = 'Wind & solar load factors · ' + (lf.label || _renFmtDay(L.day));
    document.getElementById('reg-table-title').textContent = 'Regions · daily averages · ' + _renFmtDay(L.day);
    const rows = L.rows.slice().sort((a, b) => (b.cons || 0) - (a.cons || 0));
    const sum = k => rows.reduce((a, r) => a + (+r[k] || 0), 0);
    // the best region against the average of all regions (the national reference of the card)
    const vsReg = k => { const v = rows.map(r => +r[k]).filter(x => isFinite(x)); if (!v.length) return ''; const d = Math.max(...v) - v.reduce((a, b) => a + b, 0) / v.length;
      return `<span>${d >= 0 ? '+' : ''}${f1(d)} pts vs regions' average · </span>`; };
    document.getElementById('reg-kpis').innerHTML =
      _fuelKpi('Consumption', f1(sum('cons') / 1000), 'GW', 'sum of regions, day average', null, 'down') +
      _fuelKpi('Wind', f1(sum('wind') / 1000), 'GW', (window.PKI18n && PKI18n.lang !== 'en' ? 'région en tête : ' : 'top region ') + (SHORT[rows.slice().sort((a, b) => b.wind - a.wind)[0].libelle_region] || ''), null, 'up') +
      _fuelKpi('Solar', f1(sum('solar') / 1000), 'GW', (window.PKI18n && PKI18n.lang !== 'en' ? 'région en tête : ' : 'top region ') + (SHORT[rows.slice().sort((a, b) => b.solar - a.solar)[0].libelle_region] || ''), null, 'up') +
      _fuelKpi('Best wind load factor', f1(Math.max(...rows.map(r => +r.lf_wind || 0))), '%', vsReg('lf_wind') + (SHORT[rows.slice().sort((a, b) => b.lf_wind - a.lf_wind)[0].libelle_region] || ''), null, 'up') +
      _fuelKpi('Best solar load factor', f1(Math.max(...rows.map(r => +r.lf_solar || 0))), '%', vsReg('lf_solar') + (SHORT[rows.slice().sort((a, b) => b.lf_solar - a.lf_solar)[0].libelle_region] || ''), null, 'up');
    const g = v => v == null ? '–' : (v / 1000).toFixed(2);
    document.getElementById('reg-tbody').innerHTML = rows.map(r =>
      `<tr><td class="l">${r.libelle_region}</td><td>${g(r.cons)}</td><td>${g(r.nuc)}</td><td>${g(r.wind)}</td><td>${f1(r.lf_wind)}%</td><td>${g(r.solar)}</td><td>${f1(r.lf_solar)}%</td>` +
      `<td>${g(r.hydro)}</td><td>${g(r.thermal)}</td><td style="color:${(r.exch || 0) > 0 ? 'var(--down)' : 'var(--up)'}">${(r.exch || 0) > 0 ? '+' : ''}${g(r.exch)}</td></tr>`).join('');
  };
})();

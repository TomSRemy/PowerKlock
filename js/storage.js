// ── NUCLEAR (France) ──────────────────────────────────────────────────
// Available capacity (actual + operator forecast) from PowerKlock's cockpit via
// window.PKC; output from the daily ENTSO-E generation files.
// Installed capacity: 57 reactors incl. Flamanville 3 (RTE, 2025).
const FR_NUC_INSTALLED_MW = 63000;

async function drawNuclear() {
  await PKC.ready; await PKC.loadFull();
  const av = PKC.pts('fr_nuc_avail', true), fc = PKC.pts('fr_nuc_avail_fc', true);
  if (!av.length) { document.getElementById('nuc-kpis').innerHTML = '<div class="fuel-note">No availability data.</div>'; return; }
  const last = av[av.length - 1], prev = av[av.length - 2];
  const lyISO = _renAdd(last[0], -364);
  const ly = PKC.valueOn('fr_nuc_avail', lyISO, true);
  const ytd = av.filter(p => p[0] >= last[0].slice(0, 4) + '-01-01'), ytdAvg = ytd.reduce((s, p) => s + p[1], 0) / ytd.length;
  const fcLast = fc[fc.length - 1];
  const GW = v => v == null ? '–' : (v / 1000).toFixed(1);
  const chg = prev ? last[1] - prev[1] : null;
  document.getElementById('nuc-upd').textContent = 'Operator data · ' + _fuelDate(last[0]);
  document.getElementById('nuc-kpis').innerHTML =
    _fuelKpi('Available', GW(last[1]), 'GW', chg == null ? '' : `<span style="color:${chg > 0 ? 'var(--down)' : 'var(--up)'}">${chg >= 0 ? '▲' : '▼'} ${(Math.abs(chg) / 1000).toFixed(2)} GW</span> d/d`, null, 'up') +
    _fuelKpi('Unavailable', GW(FR_NUC_INSTALLED_MW - last[1]), 'GW', `of ${GW(FR_NUC_INSTALLED_MW)} GW installed`, 'down', 'down') +
    _fuelKpi('Availability factor', (last[1] / FR_NUC_INSTALLED_MW * 100).toFixed(1), '%', _fuelDate(last[0]), null, 'up') +
    _fuelKpi('vs last year', ly == null ? '–' : _fuelSigned((last[1] - ly) / 1000, 1), 'GW', ly == null ? '' : `same weekday ${_fuelDate(lyISO)}: ${GW(ly)} GW`, ly == null ? null : (last[1] > ly ? 'down' : 'up'), 'up') +
    _fuelKpi('YTD average', GW(ytdAvg), 'GW', (ytdAvg / FR_NUC_INSTALLED_MW * 100).toFixed(1) + '% availability', null, 'up') +
    _fuelKpi('Operator forecast', GW(fcLast && fcLast[1]), 'GW', fcLast ? 'as published ' + _fuelDate(fcLast[0]) : '', null, 'up');

  const P = _fuelPageP('nuc');
  PKW.draw('nuc-hist', 'nuc-hist', P);
  PKW.draw('nuc-season', 'nuc-season');
  PKW.draw('nuc-mod', 'nuc-mod', P).then(r => {
    document.getElementById('nuc-mod-sub').textContent = r && r.modSub ? r.modSub : 'Daily average output vs available capacity (GW)';
  });
  document.getElementById('nuc-note').textContent =
    `Available capacity = daily average of the capacity declared available by the operator (from ${_fuelDate(av[0][0])}); the forecast series is the operator's day-ahead view as published each day. ` +
    `Installed capacity ${GW(FR_NUC_INSTALLED_MW)} GW (57 reactors, incl. Flamanville 3). Output − availability gap = modulation / load-following.`;
}

// ── Nuclear charts (page + dashboard) ───────────────────────────────
async function _nucData() {
  await PKC.ready; await PKC.loadFull();
  const av = PKC.pts('fr_nuc_avail', true);
  if (!av.length) throw new Error('No availability data');
  return av;
}
const _nucGW = v => v == null ? '–' : (v / 1000).toFixed(1);
function _nucReg(def) {
  if (!window.PKW) return;
  PKW.register(Object.assign({ category: 'france', page: 'nuclear', source: 'Market data', size: { w: 6, h: 5 } }, def));
}

_nucReg({
  id: 'nuc-hist', title: 'France · nuclear availability', pageCanvas: 'nuc-hist',
  desc: 'Available nuclear capacity, operator forecast and installed capacity (GW).',
  params: [PKW.PERIOD_PARAM], defaults: { period: '1Y' },
  async draw(cid, p) {
    await _nucData();
    const [from, to] = _fuelRange(p);
    const j = _fuelJoin([PKC.asMap('fr_nuc_avail', true), PKC.asMap('fr_nuc_avail_fc', true)], from, to);
    const g = a => a.map(v => v == null ? null : Math.round(v / 10) / 100);
    _fuelChart(cid, { type: 'line', data: { labels: j.labels, datasets: [
      _fuelLineDs('Available (actual)', g(j.cols[0]), C_NUC, { borderWidth: 2, fill: true, backgroundColor: rgba('#7B4B9C', .12) }),
      _fuelLineDs('Operator forecast', g(j.cols[1]), '#AEB8C6', { borderDash: [5, 4], borderWidth: 1.3 }),
    ] }, options: _fuelOpts({ scales: { x: _fuelXAxis(), y: _fuelAxis('GW', { min: 0, suggestedMax: 66 }) },
      plugins: { legend: { display: true, position: 'bottom', labels: { color: C_TX2, font: { size: 10 }, boxWidth: 10, padding: 10 } }, zoom: ZOOM_CFG,
        annotation: { annotations: { inst: { type: 'line', yMin: FR_NUC_INSTALLED_MW / 1000, yMax: FR_NUC_INSTALLED_MW / 1000, borderColor: 'rgba(184,201,217,.45)', borderWidth: 1, borderDash: [4, 4],
          label: { display: true, content: 'Installed ' + _nucGW(FR_NUC_INSTALLED_MW) + ' GW', position: 'start', color: C_TX2, backgroundColor: 'rgba(10,14,22,.8)', font: { size: 9 } } } } } } }) }, 'fr-nuclear-availability');
  },
});

// Current year against the previous five, by day of year.
_nucReg({
  id: 'nuc-season', title: 'France · nuclear availability, seasonal', pageCanvas: 'nuc-season',
  desc: 'Current year against the range and average of the previous five years.',
  async draw(cid) {
    const av = await _nucData();
    const last = av[av.length - 1];
    const by = {};
    av.forEach(([d, v]) => { const y = d.slice(0, 4); const doy = Math.floor((Date.parse(d) - Date.parse(y + '-01-01')) / 864e5); (by[y] = by[y] || [])[doy] = v; });
    const cy = +last[0].slice(0, 4), prevY = []; for (let y = cy - 5; y < cy; y++) if (by[y]) prevY.push(by[y]);
    const labels = [], mn = [], mx = [], avg = [], cur = [];
    for (let i = 0; i < 366; i++) {
      labels.push(new Date(Date.UTC(2024, 0, 1 + i)).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' }));
      const v = prevY.map(a => a[i]).filter(x => x != null);
      mn.push(v.length ? Math.min(...v) / 1000 : null); mx.push(v.length ? Math.max(...v) / 1000 : null);
      avg.push(v.length ? v.reduce((a, b) => a + b, 0) / v.length / 1000 : null);
      cur.push(by[cy] && by[cy][i] != null ? by[cy][i] / 1000 : null);
    }
    _fuelChart(cid, { type: 'line', data: { labels, datasets: [
      _fuelLineDs(`${cy - 5}–${cy - 1} range`, mx, C_TX3, { borderWidth: 0, fill: '+1', backgroundColor: 'rgba(122,147,171,.14)' }),
      _fuelLineDs('min', mn, C_TX3, { borderWidth: 0 }),
      _fuelLineDs('5-year average', avg, C_TX2, { borderDash: [4, 3], borderWidth: 1.2 }),
      _fuelLineDs(String(cy), cur, C_NUC, { borderWidth: 2 }),
    ] }, options: _fuelOpts({
      plugins: { legend: { display: true, position: 'bottom', labels: { color: C_TX2, font: { size: 10 }, boxWidth: 10, padding: 10, filter: it => it.text !== 'min' } }, zoom: ZOOM_CFG },
      scales: { x: Object.assign(_fuelXAxis(), { ticks: { color: C_TX3, font: { size: 10 }, maxTicksLimit: 12, maxRotation: 0 } }), y: _fuelAxis('GW', { suggestedMin: 25 }) } }) }, 'fr-nuclear-seasonal');
  },
});

// Output vs availability over the days with ENTSO-E generation data.
_nucReg({
  id: 'nuc-mod', title: 'France · nuclear output vs availability', pageCanvas: 'nuc-mod', source: 'Market data · ENTSO-E',
  desc: 'Daily nuclear output against available capacity: the gap is modulation.',
  params: [PKW.PERIOD_PARAM], defaults: { period: '1Y' },
  async draw(cid, p) {
    await _nucData();
    const [from, to] = _fuelRange(p);
    const days = (await _renDaysWithGen('FR')).filter(d => d >= from && d <= to);
    const files = await Promise.all(days.map(_renDaily));
    const rows = days.map((d, i) => {
      const z = files[i] && files[i].zones && files[i].zones.FR;
      const out = z && _renMean(z.nuclear);
      return out ? { d, out: out / 1000, avail: (PKC.valueOn('fr_nuc_avail', d, true) || 0) / 1000 } : null;
    }).filter(Boolean);
    if (!rows.length) { noDataMsg(cid, 'No ENTSO-E nuclear output archived in this period', 'Output history exists for the days with generation data (see Renewables coverage).'); return null; }
    _fuelChart(cid, { type: 'line', data: { labels: rows.map(r => r.d), datasets: [
      _fuelLineDs('Available', rows.map(r => +r.avail.toFixed(2)), '#AEB8C6', { borderWidth: 1.5, pointRadius: 2 }),
      _fuelLineDs('Output', rows.map(r => +r.out.toFixed(2)), C_NUC, { borderWidth: 2, pointRadius: 2, fill: true, backgroundColor: rgba('#7B4B9C', .14) }),
    ] }, options: _fuelOpts({ scales: { x: _fuelXAxis(), y: _fuelAxis('GW', { suggestedMin: 25 }) } }) }, 'fr-nuclear-modulation');
    const mod = rows.map(r => r.avail - r.out).filter(v => v > 0);
    const m = (mod.reduce((a, b) => a + b, 0) / (mod.length || 1)).toFixed(1);
    const fr = !window.PKI18n || PKI18n.lang !== 'en';
    return { sub: fr ? `modulation moyenne ${m} GW · ${rows.length} jours` : `mean modulation ${m} GW · ${rows.length} days`, modSub: fr ? `Production moyenne du jour vs capacité disponible (GW) · modulation moyenne ${m} GW sur ${rows.length} jours` : `Daily average output vs available capacity (GW) · mean modulation ${m} GW over ${rows.length} days` };
  },
});

_nucReg({
  id: 'remit-unavail', title: 'France · nuclear unavailability', page: 'remit', pageCanvas: 'remit-unavail', category: 'balancing',
  desc: 'Unavailable French nuclear capacity, actual and operator forecast (GW).',
  params: [PKW.PERIOD_PARAM], defaults: { period: '6M' },
  async draw(cid, p) {
    await _nucData();
    const I = FR_NUC_INSTALLED_MW;
    const un = v => v == null ? null : (I - v) / 1000;
    const [from, to] = _fuelRange(p);
    const j = _fuelJoin([PKC.asMap('fr_nuc_avail', true), PKC.asMap('fr_nuc_avail_fc', true)], from, to);
    _fuelChart(cid, { type: 'line', data: { labels: j.labels, datasets: [
      _fuelLineDs('Unavailable (actual)', j.cols[0].map(v => v == null ? null : +un(v).toFixed(2)), C_NUC, { borderWidth: 2, fill: true, backgroundColor: rgba('#7B4B9C', .14) }),   // nuclear is violet across the site
      _fuelLineDs('Unavailable (operator forecast)', j.cols[1].map(v => v == null ? null : +un(v).toFixed(2)), '#A98BD4', { borderDash: [5, 4], borderWidth: 1.3 }),
    ] }, options: _fuelOpts({ scales: { x: _fuelXAxis(), y: _fuelAxis('GW', { beginAtZero: true }) } }) }, 'fr-nuclear-unavailability');
  },
});

// ── IMBALANCE PRICES ──────────────────────────────────────────────────
// France: RTE settles a BRP's imbalance at two prices (owner, note 244: « il y en a deux, PRE+ et PRE- »):
// PRE+ for a positive imbalance (more injected than taken: surplus, long) and PRE− for a negative one (deficit,
// short). ENTSO-E publishes both for each quarter-hour (A85, categories A04 excess and A05 insufficient); the job
// scripts/fetch_fr_imbalance_cost.py keeps them in data/history/fr_imbalance_price/YYYY-MM.json as long / short.
// Belgium: Elia open data (Opendatasoft, CORS-enabled, no key) — ods162 = today near real time, ods134 = validated
// history; Belgium has a single imbalance price (the same for a surplus and a deficit: the marginal activation price
// in the direction the system is in, MIP when short and MDP when long, plus the alpha component), the system
// imbalance (MW, negative = short) and the two marginal prices it is taken from.
// Day-ahead reference: the zone's daily history files (ENTSO-E).
// Not read since 12 Dec. 2026: Elia's open data portal forbids scripts on its API in its robots.txt (ELIA_ALLOWED); the
// Belgian choice of the zone menu is greyed out until an allowed source carries the same series.
const ELIA = 'https://opendata.elia.be/api/explore/v2.1/catalog/datasets/';
const ELIA_ALLOWED = false;
const IMB = { day: null, cache: new Map() };
const _imbT = (fr, en) => (!window.PKI18n || PKI18n.lang !== 'en') ? fr : en;
const _imbZone = () => { const s = document.getElementById('imb-zone'); return ELIA_ALLOWED && s && s.value === 'BE' ? 'BE' : 'FR'; };
function imbShiftDay(n) {
  const t = pkTodayISO();
  IMB.day = n === 0 ? null : _renAdd(IMB.shown || IMB.day || t, n);
  if (IMB.day && IMB.day > t) IMB.day = t;
  drawImbalance();
}
function _eliaRange(ds, fromUTC, toUTC) {
  if (!ELIA_ALLOWED) return Promise.resolve(null);
  const k = ds + fromUTC + toUTC;
  if (!IMB.cache.has(k)) {
    const where = `datetime>="${fromUTC}" and datetime<"${toUTC}"`;
    const url = ELIA + ds + '/exports/json?select=datetime,imbalanceprice,systemimbalance,marginalincrementalprice,marginaldecrementalprice&where=' + encodeURIComponent(where) + '&order_by=datetime';
    IMB.cache.set(k, fetch(url).then(r => r.ok ? r.json() : null).catch(() => null));
  }
  return IMB.cache.get(k);
}
async function _imbDay(dateISO) {
  const [a, b] = PK_E2M.dayBoundsUTC(dateISO);
  let rows = await _eliaRange('ods134', a, b);
  if (!rows || !rows.length) rows = await _eliaRange('ods162', a, b);
  if (!rows || !rows.length) return null;
  const t0 = Date.parse(a + 'Z'), nul = () => new Array(96).fill(null), price = nul(), sys = nul(), mip = nul(), mdp = nul();
  rows.forEach(r => { const i = Math.round((Date.parse(r.datetime) - t0) / 900e3); if (i >= 0 && i < 96) { price[i] = r.imbalanceprice; sys[i] = r.systemimbalance; mip[i] = r.marginalincrementalprice ?? null; mdp[i] = r.marginaldecrementalprice ?? null; } });
  return { price, sys, mip, mdp };
}
// France: the two prices of a Paris delivery day (96 quarter-hours each), or null
const _imbFrFiles = new Map();
function _imbFrMonth(m) {
  if (!_imbFrFiles.has(m)) _imbFrFiles.set(m, fetchJSON('history/fr_imbalance_price/' + m + '.json').catch(() => null));
  return _imbFrFiles.get(m);
}
async function _imbFrDay(dateISO) {
  const j = await _imbFrMonth(dateISO.slice(0, 7)), v = j && j.days && j.days[dateISO];
  return v && Array.isArray(v.long) && Array.isArray(v.short) ? { long: v.long, short: v.short } : null;
}
// Latest day Elia serves: today from its first published quarter-hour
// (near-real-time set, today only), else the last validated day (the
// validated history lags by a day, so yesterday can be missing at night).
async function _imbLatestDay() {
  for (let k = 0; k < 4; k++) {
    const d = _renAdd(pkTodayISO(), -k), im = await _imbDay(d);
    if (im && im.price.some(v => v != null)) return d;
  }
  return pkTodayISO();
}
// France: ENTSO-E publishes the day once it is settled, so the latest day is usually yesterday
async function _imbFrLatestDay() {
  for (let k = 0; k < 10; k++) { const d = _renAdd(pkTodayISO(), -k); if (await _imbFrDay(d)) return d; }
  return _renAdd(pkTodayISO(), -1);
}
async function _daDay(zone, dateISO) {
  const j = await _renDaily(dateISO);
  const z = j && j.zones && j.zones[zone];
  if (!z || !z.hourly) return null;
  const h = z.hourly; return h.length === 96 ? h : (typeof upsampleHourly === 'function' ? upsampleHourly(h) : null);
}

// ── Imbalance charts (page + dashboard) ─────────────────────────────
function _imbReg(def) {
  if (!window.PKW) return;
  PKW.register(Object.assign({ category: 'balancing', page: 'imbalance', source: 'Elia · ENTSO-E', size: { w: 6, h: 5 } }, def));
}
// Quarter-hour imbalance prices of the 30 days before `day` (validated) with the DA of each day.
const _imbHist = new Map();
const IMB_N_PARAM = { key: 'n', label: 'Window', options: [['30', '30 days'], ['90', '90 days'], ['180', '180 days'], ['365', '1 year']] };
function _imbHistory(day, n) {
  n = +n || 30;
  const key = day + '|' + n;
  if (!_imbHist.has(key)) _imbHist.set(key, (async () => {
    const from = PK_E2M.dayBoundsUTC(_renAdd(day, -n))[0], to = PK_E2M.dayBoundsUTC(_renAdd(day, -1))[1];
    const rows = await _eliaRange('ods134', from, to) || [];
    const byDay = {};
    rows.forEach(r => { const d = new Date(r.datetime).toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' }); (byDay[d] = byDay[d] || []).push(r); });
    const days = Object.keys(byDay).sort();
    const das = await Promise.all(days.map(d => _daDay('BE', d)));
    return { rows, byDay, days, das };
  })());
  return _imbHist.get(key);
}
// France: the n days up to `day` included, both prices and the day-ahead of each day
function _imbFrHistory(day, n) {
  n = +n || 30;
  const key = 'FR|' + day + '|' + n;
  if (!_imbHist.has(key)) _imbHist.set(key, (async () => {
    const all = []; for (let k = n - 1; k >= 0; k--) all.push(_renAdd(day, -k));
    const got = await Promise.all(all.map(_imbFrDay));
    const days = all.filter((d, k) => got[k]), byDay = {};
    all.forEach((d, k) => { if (got[k]) byDay[d] = got[k]; });
    const das = await Promise.all(days.map(d => _daDay('FR', d)));
    return { days, byDay, das };
  })());
  return _imbHist.get(key);
}
const _imbMean = a => { const v = (a || []).filter(x => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
// series names (French by default, English with the EN button)
const IMB_L = {
  short: () => _imbT('Prix des écarts négatifs (PRE−, déficit)', 'Short imbalance price (PRE−, deficit)'),
  long: () => _imbT('Prix des écarts positifs (PRE+, surplus)', 'Long imbalance price (PRE+, surplus)'),
  single: () => _imbT('Prix unique des déséquilibres (Elia)', 'Single imbalance price (Elia)'),
  mip: () => _imbT('Prix marginal d’activation à la hausse (MIP)', 'Marginal upward activation price (MIP)'),
  mdp: () => _imbT('Prix marginal d’activation à la baisse (MDP)', 'Marginal downward activation price (MDP)'),
};

_imbReg({
  id: 'imb-intraday', title: 'Belgium · imbalance price vs day-ahead', pageCanvas: 'imb-intraday', size: { w: 12, h: 5 },
  desc: 'Quarter-hour single imbalance price (the same for a surplus and a deficit), the marginal up and down activation prices it is taken from, day-ahead price and system imbalance (MW, negative = short).',
  async draw(cid, p) {
    const day = p.day || await _imbLatestDay();
    const [im, da] = p.im ? [p.im, p.da] : await Promise.all([_imbDay(day), _daDay('BE', day)]);
    if (!im) { noDataMsg(cid, 'No Elia imbalance data for ' + _renFmtDay(day), ''); return null; }
    const lbl = makeTimeLabels(96);
    const a = nowLineAnnotation({ slots: 96, labels: lbl, chartDate: day });
    _fuelChart(cid, { type: 'bar', data: { labels: lbl, datasets: [
      { type: 'line', label: IMB_L.single(), data: im.price, borderColor: '#ED6965', borderWidth: 1.8, pointRadius: 0, tension: 0, yAxisID: 'y', order: -3 },
      { type: 'line', label: IMB_L.mip(), data: im.mip || [], borderColor: 'rgba(237,105,101,.45)', borderWidth: 1, borderDash: [2, 3], pointRadius: 0, tension: 0, yAxisID: 'y', order: -2 },
      { type: 'line', label: IMB_L.mdp(), data: im.mdp || [], borderColor: 'rgba(20,211,169,.55)', borderWidth: 1, borderDash: [2, 3], pointRadius: 0, tension: 0, yAxisID: 'y', order: -2 },
      { type: 'line', label: 'Day-ahead', data: da || [], borderColor: '#FFFFFF', borderWidth: 1.4, borderDash: [4, 3], pointRadius: 0, tension: 0, yAxisID: 'y', order: -1 },
      { label: 'System imbalance (MW)', data: im.sys, backgroundColor: im.sys.map(v => v == null ? 'transparent' : v < 0 ? 'rgba(237,105,101,.28)' : 'rgba(20,211,169,.28)'), yAxisID: 'y1', barPercentage: 1, categoryPercentage: 1 },
    ] }, options: _fuelOpts({ scales: { x: Object.assign(_fuelXAxis(), { ticks: { color: C_TX3, font: { size: 10 }, maxTicksLimit: 13, maxRotation: 0 } }),
      y: _fuelAxis('€/MWh', { position: 'left' }), y1: _fuelAxis('MW', { position: 'right', grid: { display: false } }) },
      plugins: { legend: { display: true, position: 'bottom', labels: { color: C_TX2, font: { size: 10 }, boxWidth: 10, padding: 10 } }, zoom: ZOOM_CFG,
        annotation: { annotations: a ? { nowLine: a } : {} } } }) }, 'be-imbalance-' + day);
    return { sub: _renFmtDay(day) };
  },
});

_imbReg({
  id: 'imb-fr-intraday', title: 'France · imbalance prices (PRE+ and PRE−) vs day-ahead', pageCanvas: 'imb-fr-intraday', size: { w: 12, h: 5 }, source: 'ENTSO-E',
  desc: 'The two prices RTE settles imbalances at, per quarter-hour: PRE+ for a surplus (long) and PRE− for a deficit (short), against the day-ahead price.',
  async draw(cid, p) {
    const day = p.day || await _imbFrLatestDay();
    const [im, da] = p.im ? [p.im, p.da] : await Promise.all([_imbFrDay(day), _daDay('FR', day)]);
    if (!im) { noDataMsg(cid, _imbT('Pas de prix des écarts pour le ', 'No imbalance prices for ') + _renFmtDay(day), ''); return null; }
    const lbl = makeTimeLabels(96);
    _fuelChart(cid, { type: 'line', data: { labels: lbl, datasets: [
      { label: IMB_L.short(), data: im.short, borderColor: '#ED6965', borderWidth: 1.8, pointRadius: 0, tension: 0 },
      { label: IMB_L.long(), data: im.long, borderColor: '#14D3A9', borderWidth: 1.8, pointRadius: 0, tension: 0 },
      { label: 'Day-ahead', data: da || [], borderColor: '#FFFFFF', borderWidth: 1.4, borderDash: [4, 3], pointRadius: 0, tension: 0 },
    ] }, options: _fuelOpts({ scales: { x: Object.assign(_fuelXAxis(), { ticks: { color: C_TX3, font: { size: 10 }, maxTicksLimit: 13, maxRotation: 0 } }), y: _fuelAxis('€/MWh') },
      plugins: { legend: { display: true, position: 'bottom', labels: { color: C_TX2, font: { size: 10 }, boxWidth: 10, padding: 10 } }, zoom: ZOOM_CFG,
        // imbalance prices arrive the day after (fetched every morning about 10:20 Paris): late only beyond 36 h (js/pk-chart-system.js)
        pkFresh: { rhythm: 'sub', hours: 36 } } }) }, 'fr-imbalance-' + day);
    return { sub: _renFmtDay(day) };
  },
});

_imbReg({
  id: 'imb-days', title: 'Belgium · imbalance, daily', pageCanvas: 'imb-days',
  desc: 'Daily average imbalance price, day-ahead average and imbalance volatility.',
  params: [IMB_N_PARAM], defaults: { n: '30' },
  async draw(cid, p) {
    const H = await _imbHistory(p.day || await _imbLatestDay(), p.n);
    if (!H.days.length) { noDataMsg(cid, 'Elia history not reachable', ''); return null; }
    const avgs = H.days.map(d => { const v = H.byDay[d].map(r => r.imbalanceprice).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; });
    const sds = H.days.map((d, k) => { const v = H.byDay[d].map(r => r.imbalanceprice).filter(x => x != null); const m = avgs[k]; return v.length ? Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / v.length) : null; });
    _fuelChart(cid, { type: 'line', data: { labels: H.days, datasets: [
      _fuelLineDs('Imbalance avg', avgs.map(_r2), '#ED6965', { borderWidth: 2, pointRadius: 2 }),
      _fuelLineDs('Day-ahead avg', H.das.map(a => _r2(a ? _renMean(a) : null)), '#FFFFFF', { borderDash: [4, 3], pointRadius: 2 }),
      _fuelLineDs('Imbalance std dev', sds.map(_r2), '#FBBF24', { borderWidth: 1.2, pointRadius: 0 }),
    ] }, options: _fuelOpts({ scales: { x: _fuelXAxis(), y: _fuelAxis('€/MWh') } }) }, 'be-imbalance-' + p.n + 'd');
    return { sub: H.days.length + ' days' };
  },
});

_imbReg({
  id: 'imb-fr-days', title: 'France · imbalance prices, daily', pageCanvas: 'imb-fr-days', source: 'ENTSO-E',
  desc: 'Daily average of the two French imbalance prices (PRE− deficit, PRE+ surplus) against the day-ahead average.',
  params: [IMB_N_PARAM], defaults: { n: '30' },
  async draw(cid, p) {
    const H = await _imbFrHistory(p.day || await _imbFrLatestDay(), p.n);
    if (!H.days.length) { noDataMsg(cid, _imbT('Pas de prix des écarts sur la période', 'No imbalance prices over the window'), ''); return null; }
    const avg = side => H.days.map(d => _r2(_imbMean(H.byDay[d][side])));
    _fuelChart(cid, { type: 'line', data: { labels: H.days, datasets: [
      _fuelLineDs(IMB_L.short(), avg('short'), '#ED6965', { borderWidth: 2, pointRadius: 2 }),
      _fuelLineDs(IMB_L.long(), avg('long'), '#14D3A9', { borderWidth: 2, pointRadius: 2 }),
      _fuelLineDs('Day-ahead avg', H.das.map(a => _r2(a ? _renMean(a) : null)), '#FFFFFF', { borderDash: [4, 3], pointRadius: 2 }),
    ] }, options: _fuelOpts({ scales: { x: _fuelXAxis(), y: _fuelAxis('€/MWh') } }) }, 'fr-imbalance-' + p.n + 'd');
    return { sub: H.days.length + _imbT(' jours', ' days') };
  },
});

_imbReg({
  id: 'imb-dist', title: 'Belgium · imbalance − DA distribution', pageCanvas: 'imb-dist',
  desc: 'Distribution of quarter-hour imbalance minus day-ahead spreads over the window.',
  params: [IMB_N_PARAM], defaults: { n: '30' },
  async draw(cid, p) {
    const H = await _imbHistory(p.day || await _imbLatestDay(), p.n);
    if (!H.days.length) { noDataMsg(cid, 'Elia history not reachable', ''); return null; }
    const spreads = [];
    H.days.forEach((d, k) => {
      const da = H.das[k]; if (!da) return;
      const t0 = Date.parse(PK_E2M.dayBoundsUTC(d)[0] + 'Z');
      H.byDay[d].forEach(r => { if (r.imbalanceprice == null) return; const i = Math.round((Date.parse(r.datetime) - t0) / 900e3); if (da[i] != null) spreads.push(r.imbalanceprice - da[i]); });
    });
    const edges = [-300, -150, -100, -50, -25, 0, 25, 50, 100, 150, 300];
    const bins = new Array(edges.length + 1).fill(0);
    spreads.forEach(v => { let k = 0; while (k < edges.length && v >= edges[k]) k++; bins[k]++; });
    const blabels = ['< -300'].concat(edges.slice(0, -1).map((e, k) => `${e} … ${edges[k + 1]}`)).concat(['> 300']);
    _fuelChart(cid, { type: 'bar', data: { labels: blabels, datasets: [{ label: 'Quarter-hours', data: bins,
      backgroundColor: blabels.map((_, k) => k <= 5 ? rgba('#14D3A9', .6) : rgba('#ED6965', .6)), borderRadius: 2 }] },
      options: _fuelOpts({ plugins: { legend: { display: false }, zoom: ZOOM_CFG }, scales: { x: Object.assign(_fuelXAxis(), { ticks: { color: C_TX3, font: { size: 9 }, autoSkip: false, maxRotation: 45 } }), y: _fuelAxis('quarter-hours', { beginAtZero: true }) } }) }, 'be-imbalance-spread-dist');
    const med = spreads.slice().sort((a, b) => a - b)[Math.floor(spreads.length / 2)];
    return { sub: `${spreads.length} quarter-hours over ${H.days.length} days · median ${med == null ? '–' : med.toFixed(1)} €/MWh` };
  },
});

_imbReg({
  id: 'imb-fr-dist', title: 'France · imbalance prices − day-ahead, distribution', pageCanvas: 'imb-fr-dist', source: 'ENTSO-E',
  desc: 'How far each French imbalance price sat from the day-ahead price, quarter-hour by quarter-hour, over the window: PRE− (deficit) and PRE+ (surplus).',
  params: [IMB_N_PARAM], defaults: { n: '30' },
  async draw(cid, p) {
    const H = await _imbFrHistory(p.day || await _imbFrLatestDay(), p.n);
    if (!H.days.length) { noDataMsg(cid, _imbT('Pas de prix des écarts sur la période', 'No imbalance prices over the window'), ''); return null; }
    const edges = [-300, -150, -100, -50, -25, 0, 25, 50, 100, 150, 300];
    const sp = { short: [], long: [] };
    H.days.forEach((d, k) => { const da = H.das[k]; if (!da) return;
      ['short', 'long'].forEach(s => H.byDay[d][s].forEach((v, i) => { if (v != null && da[i] != null) sp[s].push(v - da[i]); })); });
    const bin = a => { const b = new Array(edges.length + 1).fill(0); a.forEach(v => { let k = 0; while (k < edges.length && v >= edges[k]) k++; b[k]++; }); return b; };
    const blabels = ['< -300'].concat(edges.slice(0, -1).map((e, k) => `${e} … ${edges[k + 1]}`)).concat(['> 300']);
    _fuelChart(cid, { type: 'bar', data: { labels: blabels, datasets: [
      { label: IMB_L.short(), data: bin(sp.short), backgroundColor: rgba('#ED6965', .65), borderRadius: 2 },
      { label: IMB_L.long(), data: bin(sp.long), backgroundColor: rgba('#14D3A9', .65), borderRadius: 2 },
    ] }, options: _fuelOpts({ plugins: { legend: { display: true, position: 'bottom', labels: { color: C_TX2, font: { size: 10 }, boxWidth: 10, padding: 10 } }, zoom: ZOOM_CFG },
      scales: { x: Object.assign(_fuelXAxis(), { ticks: { color: C_TX3, font: { size: 9 }, autoSkip: false, maxRotation: 45 } }), y: _fuelAxis('quarter-hours', { beginAtZero: true }) } }) }, 'fr-imbalance-spread-dist');
    const med = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
    const f = v => v == null ? '–' : (v >= 0 ? '+' : '') + v.toFixed(1);
    return { sub: _imbT(`${sp.short.length} quarts d’heure sur ${H.days.length} jours · médiane PRE− ${f(med(sp.short))}, PRE+ ${f(med(sp.long))} €/MWh par rapport au day-ahead`,
      `${sp.short.length} quarter-hours over ${H.days.length} days · median PRE− ${f(med(sp.short))}, PRE+ ${f(med(sp.long))} €/MWh against the day-ahead`) };
  },
});

// the page: one zone at a time (France by default), its own charts shown, the other's hidden
function _imbShowZone(zone) {
  document.querySelectorAll('#page-imbalance [data-imb-z]').forEach(e => { e.hidden = e.getAttribute('data-imb-z') !== zone; });
  const meta = document.getElementById('imb-meta');
  if (meta) meta.textContent = zone === 'FR' ? _imbT('Deux prix par quart d’heure, PRE+ et PRE−, vs day-ahead · règlement au quart d’heure', 'Two prices per quarter-hour, PRE+ and PRE−, vs day-ahead · 15-min settlement')
    : _imbT('Prix unique des déséquilibres vs day-ahead · déséquilibre du système · règlement au quart d’heure', 'Single imbalance price vs day-ahead · system imbalance · 15-min settlement');
  const note = document.getElementById('imb-note');
  if (note) note.innerHTML = zone === 'FR'
    ? _imbT('Source : ENTSO-E (prix des écarts publiés par RTE). Deux prix par quart d’heure : PRE+ règle un écart positif (surplus), PRE− un écart négatif (déficit).',
      'Source: ENTSO-E (imbalance prices published by RTE). Two prices per quarter-hour: PRE+ settles a positive imbalance (surplus), PRE− a negative one (deficit).') +
      '<details class="pk-meth"><summary>' + _imbT('Méthode et sources', 'Method and sources') + '</summary><div class="pk-meth-b">' +
      _imbT('ENTSO-E Transparency, prix des déséquilibres France (document A85) : catégorie « excédent » = PRE+, « déficit » = PRE−, au pas de 15 minutes, en heure de Paris ; relevés chaque jour par le site (scripts/fetch_fr_imbalance_cost.py). Le jour publié est en général la veille. Day-ahead = prix France ENTSO-E du même quart d’heure. Les prix d’activation mFRR sont dans la section suivante.',
        'ENTSO-E Transparency, imbalance prices France (document A85): category “excess” = PRE+, “insufficient” = PRE−, 15-minute steps, Paris time; collected every day by the site (scripts/fetch_fr_imbalance_cost.py). The latest day is usually yesterday. Day-ahead = ENTSO-E France price for the same quarter-hour. The mFRR activation prices are in the next section.') + '</div></details>'
    : _imbT('Source : Elia open data. La Belgique a un seul prix des déséquilibres par quart d’heure, le même pour un surplus et un déficit.',
      'Source: Elia open data. Belgium has a single imbalance price per quarter-hour, the same for a surplus and a deficit.') +
      '<details class="pk-meth"><summary>' + _imbT('Méthode et sources', 'Method and sources') + '</summary><div class="pk-meth-b">' +
      _imbT('Le prix unique est le prix marginal d’activation dans le sens du système : MIP (hausse) quand le système est court, MDP (baisse) quand il est long, plus la composante alpha en cas de grand déséquilibre. Aujourd’hui : jeu de données en quasi temps réel (non validé) ; les jours passés : historique validé. Day-ahead = prix Belgique ENTSO-E du même quart d’heure. Allemagne (reBAP) et Pays-Bas (TenneT) : pas encore relevés.',
        'The single price is the marginal activation price in the system’s direction: MIP (upward) when the system is short, MDP (downward) when it is long, plus the alpha component when the imbalance is large. Today: near-real-time dataset (not validated); earlier days: validated history. Day-ahead = ENTSO-E Belgium price for the same quarter-hour. Germany (reBAP) and the Netherlands (TenneT): not collected yet.') + '</div></details>';
}

async function drawImbalance() {
  const zone = _imbZone();
  _imbShowZone(zone);
  if (zone === 'FR') return _drawImbalanceFR();
  const day = IMB.day || await _imbLatestDay();
  document.getElementById('imb-day').textContent = _renFmtDay(day); IMB.shown = day;
  const [im, da] = await Promise.all([_imbDay(day), _daDay(zone, day)]);
  document.getElementById('imb-thead').innerHTML = '<tr><th style="text-align:left">Quarter-hour</th><th>Imbalance</th><th>Day-ahead</th><th>Spread</th><th>System imbalance</th><th style="text-align:left">Position</th></tr>';
  if (!im) {
    document.getElementById('imb-kpis').innerHTML = `<div class="fuel-note" style="grid-column:1/-1">No Elia imbalance data for ${_renFmtDay(day)}.</div>`;
    noDataMsg('imb-intraday', 'No data for this day', '');
    document.getElementById('imb-tbody').innerHTML = '';
  } else {
    const lbl = makeTimeLabels(96), ip = im.price, vI = ip.filter(v => v != null);
    const lastI = ip.map((v, i) => v != null ? i : -1).filter(i => i >= 0).pop();
    const avgI = vI.reduce((a, b) => a + b, 0) / vI.length;
    const pairs = ip.map((v, i) => v != null && da && da[i] != null ? v - da[i] : null);
    const vp = pairs.filter(v => v != null);
    const avgDA = da ? _renMean(da.slice(0, lastI + 1)) : null;
    const short = im.sys.filter(v => v != null && v < 0).length, nS = im.sys.filter(v => v != null).length;
    const sd = Math.sqrt(vI.reduce((s, v) => s + (v - avgI) ** 2, 0) / vI.length);
    document.getElementById('imb-kpis').innerHTML =
      _fuelKpi('Latest imbalance price', _fuelFmt(ip[lastI]), '€/MWh', `${lbl[lastI]} · system ${im.sys[lastI] < 0 ? 'short' : 'long'} ${Math.abs(im.sys[lastI]).toFixed(0)} MW`) +
      _fuelKpi('Average', _fuelFmt(avgI), '€/MWh', avgDA != null ? `<span>${_fuelSigned(avgI - avgDA)} € vs day-ahead · </span>${vI.length}/96 quarter-hours` : `${vI.length}/96 quarter-hours`) +
      _fuelKpi('Day-ahead (same slots)', _fuelFmt(avgDA), '€/MWh', 'BE, ENTSO-E') +
      _fuelKpi('Imbalance − DA', vp.length ? _fuelSigned(vp.reduce((a, b) => a + b, 0) / vp.length) : '–', '€/MWh', vp.length ? `max |spread| ${Math.max(...vp.map(Math.abs)).toFixed(0)} €/MWh` : '') +
      _fuelKpi('Volatility', sd.toFixed(1), '€/MWh', 'std dev of quarter-hour prices') +
      _fuelKpi('System short', nS ? (short / nS * 100).toFixed(0) : '–', '%', `${short} of ${nS} quarter-hours`);
    PKW.draw('imb-intraday', 'imb-intraday', { day, im, da });
    document.getElementById('imb-intraday-title').textContent = 'Imbalance price vs day-ahead · Belgium · ' + _renFmtDay(day);
    const top = ip.map((v, i) => ({ i, v, d: da && da[i], s: pairs[i] })).filter(x => x.s != null).sort((a, b) => Math.abs(b.s) - Math.abs(a.s)).slice(0, 10);
    document.getElementById('imb-tbody').innerHTML = top.map(x =>
      `<tr><td>${lbl[x.i]}</td><td>${_fuelFmt(x.v)}</td><td>${_fuelFmt(x.d)}</td><td style="color:${x.s > 0 ? 'var(--down)' : 'var(--up)'};font-weight:600">${_fuelSigned(x.s)}</td>` +
      `<td>${im.sys[x.i] == null ? '–' : im.sys[x.i].toFixed(0) + ' MW'}</td><td class="l" style="text-align:left">${im.sys[x.i] < 0 ? '<span style="color:var(--down)">System short</span>' : '<span style="color:var(--up)">System long</span>'}</td></tr>`).join('');
  }

  const imbHist = n => {
    PKW.draw('imb-days', 'imb-days', { day, n });
    PKW.draw('imb-dist', 'imb-dist', { day, n }).then(r => {
      document.getElementById('imb-dist-sub').textContent = r && r.sub ? 'Imbalance − day-ahead, ' + r.sub : '';
    });
  };
  const imbN = IMB.n || '30', imbOpts = [['30', '30D'], ['90', '90D'], ['180', '180D'], ['365', '1Y']];
  imbHist(imbN);
  ['imb-days', 'imb-dist'].forEach(id => PKW.periodButtons(id, imbOpts, imbN, v => { IMB.n = v; drawImbalance(); }));
}

// France: both prices, the day-ahead, the gap between them; each card compared with the day-ahead or the day before
async function _drawImbalanceFR() {
  const latest = await _imbFrLatestDay();
  let day = IMB.day || latest;
  if (day > latest) day = latest;
  document.getElementById('imb-day').textContent = _renFmtDay(day); IMB.shown = day;
  const prev = _renAdd(day, -1);
  const [im, da, imP, daP] = await Promise.all([_imbFrDay(day), _daDay('FR', day), _imbFrDay(prev), _daDay('FR', prev)]);
  const T = _imbT, f1 = v => v == null ? '–' : (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1);
  document.getElementById('imb-thead').innerHTML = `<tr><th style="text-align:left">${T('Quart d’heure', 'Quarter-hour')}</th><th>PRE−</th><th>PRE+</th><th>Day-ahead</th><th>PRE− − DA</th><th>PRE+ − DA</th></tr>`;
  document.getElementById('imb-fr-intraday-title').textContent = T('Prix des écarts PRE+ et PRE− vs day-ahead · France · ', 'Imbalance prices PRE+ and PRE− vs day-ahead · France · ') + _renFmtDay(day);
  if (!im) {
    document.getElementById('imb-kpis').innerHTML = `<div class="fuel-note" style="grid-column:1/-1">${T('Pas de prix des écarts pour le ', 'No imbalance prices for ')}${_renFmtDay(day)}.</div>`;
    noDataMsg('imb-fr-intraday', T('Pas de données pour ce jour', 'No data for this day'), '');
    document.getElementById('imb-tbody').innerHTML = '';
  } else {
    const lbl = makeTimeLabels(96), M = _imbMean;
    const sS = M(im.short), sL = M(im.long), dA = M(da), gap = M(im.short.map((v, i) => v != null && im.long[i] != null ? v - im.long[i] : null));
    const pS = imP ? M(imP.short) : null, pL = imP ? M(imP.long) : null, pD = M(daP);
    const pGap = imP ? M(imP.short.map((v, i) => v != null && imP.long[i] != null ? v - imP.long[i] : null)) : null;
    const vsDA = (a, b) => a != null && b != null ? `${f1(a - b)} € vs day-ahead` : '';
    const vsPrev = (a, b) => a != null && b != null ? `${f1(a - b)} € vs ${T('veille', 'day before')}` : '';
    const n = im.short.filter(v => v != null).length;
    document.getElementById('imb-kpis').innerHTML =
      _fuelKpi(T('PRE− (déficit), moyenne', 'PRE− (deficit), average'), _fuelFmt(sS, 1), '€/MWh', vsDA(sS, dA)) +
      _fuelKpi(T('PRE+ (surplus), moyenne', 'PRE+ (surplus), average'), _fuelFmt(sL, 1), '€/MWh', vsDA(sL, dA)) +
      _fuelKpi(T('Écart PRE− − PRE+', 'Gap PRE− − PRE+'), _fuelFmt(gap, 1), '€/MWh', vsPrev(gap, pGap)) +
      _fuelKpi(T('Day-ahead France', 'Day-ahead France'), _fuelFmt(dA, 1), '€/MWh', vsPrev(dA, pD)) +
      _fuelKpi(T('PRE− la veille', 'PRE− the day before'), _fuelFmt(pS, 1), '€/MWh', vsPrev(sS, pS) ? T('ce jour ', 'this day ') + vsPrev(sS, pS) : '') +
      _fuelKpi(T('PRE+ la veille', 'PRE+ the day before'), _fuelFmt(pL, 1), '€/MWh', vsPrev(sL, pL) ? T('ce jour ', 'this day ') + vsPrev(sL, pL) : '');
    if (n < 96) document.getElementById('imb-kpis').insertAdjacentHTML('beforeend', `<div class="fuel-note" style="grid-column:1/-1">${n}/96 ${T('quarts d’heure publiés', 'quarter-hours published')}</div>`);
    PKW.draw('imb-fr-intraday', 'imb-fr-intraday', { day, im, da });
    const rows = lbl.map((l, i) => ({ l, s: im.short[i], g: im.long[i], d: da && da[i] })).filter(x => x.s != null && x.d != null)
      .sort((a, b) => Math.max(Math.abs(b.s - b.d), Math.abs(b.g - b.d)) - Math.max(Math.abs(a.s - a.d), Math.abs(a.g - a.d))).slice(0, 10);
    const c = v => `<td style="color:${v > 0 ? 'var(--down)' : 'var(--up)'};font-weight:600">${_fuelSigned(v)}</td>`;
    document.getElementById('imb-tbody').innerHTML = rows.map(x => `<tr><td>${x.l}</td><td>${_fuelFmt(x.s)}</td><td>${_fuelFmt(x.g)}</td><td>${_fuelFmt(x.d)}</td>${c(x.s - x.d)}${x.g != null ? c(x.g - x.d) : '<td>–</td>'}</tr>`).join('');
  }
  const imbN = IMB.n || '30', imbOpts = [['30', '30D'], ['90', '90D'], ['180', '180D'], ['365', '1Y']];
  PKW.draw('imb-fr-days', 'imb-fr-days', { day, n: imbN });
  PKW.draw('imb-fr-dist', 'imb-fr-dist', { day, n: imbN }).then(r => { const e = document.getElementById('imb-fr-dist-sub'); if (e && r && r.sub) e.textContent = r.sub; });
  ['imb-fr-days', 'imb-fr-dist'].forEach(id => PKW.periodButtons(id, imbOpts, imbN, v => { IMB.n = v; drawImbalance(); }));
}

// ── OUTAGES & REMIT ───────────────────────────────────────────────────
async function renderRemit() {
  await PKC.ready; await PKC.loadFull();
  const av = PKC.pts('fr_nuc_avail', true), fc = PKC.pts('fr_nuc_avail_fc', true);
  if (!av.length) return;
  const I = FR_NUC_INSTALLED_MW, last = av[av.length - 1];
  const un = v => v == null ? null : (I - v) / 1000;
  // Same calendar day, previous 5 years
  const prevYears = [1, 2, 3, 4, 5].map(k => PKC.valueOn('fr_nuc_avail', (+last[0].slice(0, 4) - k) + last[0].slice(4), true)).filter(v => v != null);
  const avg5 = prevYears.length ? prevYears.reduce((a, b) => a + b, 0) / prevYears.length : null;
  const fcLast = fc[fc.length - 1], prevD = av.length > 1 ? av[av.length - 2] : null;
  const T = (fr, en) => (!window.PKI18n || PKI18n.lang !== 'en') ? fr : en;
  const upd = document.getElementById('remit-upd'); if (upd) upd.textContent = T('Données exploitant · ', 'Operator data · ') + _fuelDate(last[0]);
  const kp = document.getElementById('remit-kpis'); if (!kp) return;
  kp.innerHTML =
    _fuelKpi(T('Nucléaire FR indisponible', 'FR nuclear unavailable'), un(last[1]).toFixed(1), 'GW', prevD ? `${_fuelSigned(un(last[1]) - un(prevD[1]), 1)} GW vs ${_fuelDate(prevD[0])} · ${_fuelDate(last[0])}` : _fuelDate(last[0]), null, 'down') +
    _fuelKpi(T('Part du parc', 'Share of fleet'), ((I - last[1]) / I * 100).toFixed(1), '%', T('sur 63,0 GW installés', 'of 63.0 GW installed'), null, 'down') +
    _fuelKpi(T('vs même date sur 5 ans', 'vs 5-year same date'), avg5 == null ? '–' : _fuelSigned(un(last[1]) - un(avg5), 1), 'GW', avg5 == null ? '' : T(`${_fuelSigned(un(last[1]) - un(avg5), 1)} GW vs moyenne 5 ans (${un(avg5).toFixed(1)} GW indisponibles)`, `${_fuelSigned(un(last[1]) - un(avg5), 1)} GW vs 5y avg (${un(avg5).toFixed(1)} GW unavailable)`), null, 'down') +
    _fuelKpi(T('Prévision de l’exploitant', 'Operator forecast'), fcLast ? un(fcLast[1]).toFixed(1) : '–', 'GW', fcLast ? T('indisponibles, au ', 'unavailable, as of ') + _fuelDate(fcLast[0]) : '', null, 'down') +
    _fuelKpi(T('Max sur 180 jours', '180-day max'), Math.max(...av.slice(-180).map(p => un(p[1]))).toFixed(1), 'GW', T('indisponibles', 'unavailable'), null, 'down') +
    _fuelKpi(T('Min sur 180 jours', '180-day min'), Math.min(...av.slice(-180).map(p => un(p[1]))).toFixed(1), 'GW', T('indisponibles', 'unavailable'), null, 'down');
  const rp = window._remitPeriod || '6M';
  PKW.draw('remit-unavail', 'remit-unavail', { period: rp });
  PKW.periodButtons('remit-unavail', PKW.PERIOD_PARAM.options, rp, v => { window._remitPeriod = v; PKW.draw('remit-unavail', 'remit-unavail', { period: v }); });
}


// ── France: prices of the activated balancing energy (ENTSO-E A84, data/history/fr_activation.json) ──
//    what RTE paid for upward energy and received for downward energy, day by day, against the day-ahead
if (window.PKW) {
  PKW.register({
    id: 'fr-activation', title: 'France · mFRR activation prices vs day-ahead', category: 'balancing', page: 'imbalance', pageCanvas: 'imb-fr-act',
    source: 'ENTSO-E', size: { w: 12, h: 5 },
    desc: 'Daily average price of the balancing energy RTE activated (mFRR): upward (RTE pays) and downward (RTE is paid), with the most extreme quarter-hour of each side, against the day-ahead baseload. aFRR is not published for France on ENTSO-E.',
    params: [{ key: 'win', label: 'Window', options: [['30', '30 days'], ['90', '90 days'], ['365', '1 year']] }], defaults: { win: '90' },
    async draw(cid, p) {
      const j = await fetchJSON('history/fr_activation.json');
      const ks = j && j.days ? Object.keys(j.days).sort().slice(-(+(p.win || 90))) : [];
      if (!ks.length) { noDataMsg(cid, 'Activation prices not available', ''); return null; }
      const D = k => j.days[k].mfrr || {}, L = k => +k.slice(8) + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+k.slice(5, 7) - 1];
      _fuelChart(cid, { type: 'line', data: { labels: ks.map(L), datasets: [
        _fuelLineDs('Upward, highest quarter-hour', ks.map(k => D(k).upMax ?? null), 'rgba(237,105,101,.35)', { borderWidth: 1, borderDash: [3, 3], pointRadius: 0 }),
        _fuelLineDs('Upward, daily average', ks.map(k => D(k).up ?? null), '#ED6965', { borderWidth: 2, pointRadius: 0 }),
        _fuelLineDs('Day-ahead baseload', ks.map(k => j.days[k].spot ?? null), '#B8C9D9', { borderWidth: 1.6, pointRadius: 0 }),
        _fuelLineDs('Downward, daily average', ks.map(k => D(k).down ?? null), '#14D3A9', { borderWidth: 2, pointRadius: 0 }),
        _fuelLineDs('Downward, lowest quarter-hour', ks.map(k => D(k).downMin ?? null), 'rgba(20,211,169,.35)', { borderWidth: 1, borderDash: [3, 3], pointRadius: 0 }),
      ] }, options: _fuelOpts({ scales: { x: _fuelXAxis(), y: _fuelAxis('€/MWh') }, plugins: { legend: { labels: { color: C_TX2, font: { size: 10 }, boxWidth: 14 } } } }) }, 'fr-activation');
      const mean = a => { const v = a.filter(x => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
      const up = mean(ks.map(k => D(k).up)), sp = mean(ks.map(k => j.days[k].spot)), dn = mean(ks.map(k => D(k).down));
      return { sub: `${ks.length} days · upward ${up != null ? up.toFixed(0) : '–'} €/MWh, downward ${dn != null ? dn.toFixed(0) : '–'}, day-ahead ${sp != null ? sp.toFixed(0) : '–'} (averages) · upward energy costs ${up != null && sp ? (up / sp).toFixed(1) : '–'}× the spot` };
    },
  });
  (function () {
    const go = () => { const c = document.getElementById('imb-fr-act'); if (!c) return;
      const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect();
        PKW.draw('fr-activation', 'imb-fr-act', { win: '90' }).then(r => { const e = document.getElementById('imb-fr-act-sub'); if (e && r && r.sub) e.textContent = r.sub; }); } }, { rootMargin: '200px' });
      io.observe(c); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
  })();
}

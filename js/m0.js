// ════════════════════════════════════════════════════════════════════
// France M0 — reference prices of the complément de rémunération
// (scripts/fetch_cre_m0.py → data/cre_m0.json)
//   CRE M0 (official)        — CRE open data, published 5 working days
//                              (base) / 4 weeks (wind, solar) after the month
//   Estimated M0 (PowerKlock) — the CRE method on PowerKlock data, for the
//                              month to date and months not yet published:
//                              prices ≥ 0 weighted by the output of the parks under
//                              complément de rémunération (ODRÉ) once published, else
//                              by RTE national output
//   Forecast M0              — forward baseload × M0 / mean price ratio of
//                              the same month over the last three years
// ════════════════════════════════════════════════════════════════════
let _m0Data = null;
async function _m0Load() {
  if (!_m0Data) _m0Data = fetchJSON('cre_m0.json').then(j => j && j.official ? j : null);
  return _m0Data;
}
const M0_FR = () => !window.PKI18n || PKI18n.lang !== 'en';   // French by default
const M0_FMT_MONTH = ym => { const [y, m] = ym.split('-'); return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m - 1] + ' ' + y; };
const M0_TECH = { solar: ['Solar', C_SOL], wind: ['Wind', C_WOFF], base: ['Base', '#B8C9D9'] };
const M0_OFF = (j, tech) => tech === 'base' ? j.official.monthly : j.official[tech];

// Timeline of one M0: official, estimate where the CRE has not published, forecast with its range
function _m0Series(j, tech, win) {
  const off = M0_OFF(j, tech) || {}, est = j.estimate || {}, fc = j.forecast || [];
  const allM = [...new Set([...Object.keys(off), ...Object.keys(est), ...fc.map(r => r.month)])].sort();
  const n = { '2Y': 24, '4Y': 48, 'All': 9999 }[win] || 36;
  const lastOff = Object.keys(off).sort().pop();
  const months = allM.filter(m => m >= (allM[allM.length - 1 - fc.length - n] || allM[0]));
  const fcM = new Map(fc.map(r => [r.month, r]));
  return { months, lastOff, off, est, fcM };
}

if (window.PKW) {
  const TECH = { key: 'tech', label: 'Technology', options: [['solar', 'Solar'], ['wind', 'Wind'], ['base', 'Base (all hours ≥ 0)']], inTitle: true };
  PKW.register({
    id: 'fr-m0', title: 'France M0', category: 'renewables', page: 'renewables', pageCanvas: 'ren-m0',
    source: 'CRE · PowerKlock', size: { w: 12, h: 5 },
    desc: 'Monthly M0 of the complément de rémunération: CRE official values, PowerKlock estimate for months not yet published, forecast from the forwards with its range, and the capture price with negative prices included.',
    params: [TECH, { key: 'view', label: 'View', options: [['price', '€/MWh'], ['ratio', '% of the mean day-ahead price']] }, { key: 'win', label: 'History', options: [['2Y', '2 years'], ['4Y', '4 years'], ['All', 'Since 2017']] }],
    defaults: { tech: 'solar', view: 'price', win: '2Y' },
    titleFn: p => 'France M0 · ' + M0_TECH[p.tech || 'solar'][0].toLowerCase(),
    pageParams: () => ({ tech: (document.getElementById('m0-tech') || {}).value || 'solar', view: (document.querySelector('#m0-view .pk-gf-btn.active') || {}).dataset?.v || 'price', win: '2Y' }),
    async draw(cid, p) {
      const j = await _m0Load();
      if (!j) { noDataMsg(cid, 'M0 not available', ''); return null; }
      const tech = p.tech || 'solar', [lbl, col] = M0_TECH[tech], ratio = p.view === 'ratio';
      const { months, lastOff, off, est, fcM } = _m0Series(j, tech, p.win);
      const baseAll = m => (est[m] && est[m].baseAll) || (fcM.get(m) && fcM.get(m).forward) || null;
      const v = x => x == null ? null : ratio ? null : Math.round(x * 100) / 100;
      const conv = (m, x) => x == null ? null : ratio ? (baseAll(m) ? Math.round(x / baseAll(m) * 1000) / 10 : null) : Math.round(x * 100) / 100;
      const estOnly = m => !off[m] && est[m] ? (tech === 'base' ? est[m].base : est[m][tech]) : null;
      const firstFc = months.find(m => fcM.has(m));
      const ds = [
        { label: '_lo', data: months.map(m => fcM.has(m) ? conv(m, fcM.get(m)[tech + 'Lo']) : null), borderWidth: 0, pointRadius: 0, fill: false },
        { label: 'Forecast range (3 years)', data: months.map(m => fcM.has(m) ? conv(m, fcM.get(m)[tech + 'Hi']) : null), borderWidth: 0, pointRadius: 0, backgroundColor: 'rgba(95,168,211,.18)', fill: '-1' },
        { label: 'CRE M0 (official)', data: months.map(m => conv(m, off[m])), borderColor: col, backgroundColor: col, borderWidth: 2.4, pointRadius: 2.5, fill: false },
        { label: 'Estimated M0 (PowerKlock)', data: months.map(m => m === lastOff ? conv(m, off[m]) : conv(m, estOnly(m))), borderColor: col, borderDash: [2, 3], borderWidth: 1.8, pointRadius: months.map(m => estOnly(m) != null ? 3 : 0), pointStyle: 'rectRot', fill: false, spanGaps: true },
        { label: 'Forecast M0', data: months.map(m => fcM.has(m) ? conv(m, fcM.get(m)[tech]) : m === months[months.indexOf(firstFc) - 1] ? conv(m, off[m] != null ? off[m] : estOnly(m)) : null), borderColor: '#5FA8D3', borderDash: [6, 4], borderWidth: 2, pointRadius: months.map(m => fcM.has(m) ? 2.5 : 0), fill: false, spanGaps: true },
        ...(tech !== 'base' ? [
          { label: 'Capture price (negative prices included)', data: months.map(m => est[m] ? conv(m, est[m][tech + 'Cap']) : null), borderColor: '#ED6965', borderWidth: 1.6, pointRadius: 1.5, fill: false, spanGaps: true },
          { label: 'Capture price forecast', data: months.map(m => fcM.has(m) ? conv(m, fcM.get(m)[tech + 'Cap']) : null), borderColor: '#ED6965', borderDash: [6, 4], borderWidth: 1.4, pointRadius: 0, fill: false, spanGaps: true },
        ] : []),
        ...(!ratio && tech !== 'base' ? [{ label: 'Mean day-ahead price / forward', data: months.map(m => v(baseAll(m))), borderColor: 'rgba(184,201,217,.55)', borderWidth: 1.2, pointRadius: 0, fill: false, spanGaps: true }] : []),
      ];
      _fuelChart(cid, { type: 'line', data: { labels: months.map(M0_FMT_MONTH), datasets: ds },
        options: _fuelOpts({ plugins: { legend: { display: true, position: 'bottom', labels: { color: C_TX2, font: { size: 10 }, boxWidth: 10, padding: 10, filter: it => !/^_/.test(it.text) } } },
          scales: { x: _fuelXAxis(), y: _fuelAxis(ratio ? '% of the mean day-ahead price' : '€/MWh') } }) }, 'fr-m0-' + tech);
      const lastEst = Object.keys(est).sort().filter(m => !off[m] && (!lastOff || m > lastOff));
      return { sub: `${lbl} · CRE official to ${lastOff ? M0_FMT_MONTH(lastOff) : '–'}${lastEst.length ? ' · PowerKlock estimate for ' + lastEst.map(M0_FMT_MONTH).join(', ') : ''} · forecast from the forwards of ${j.forwardDate || '–'}` };
    },
  });
  PKW.register({
    id: 'fr-m0-forecast', kind: 'html', title: 'France M0 forecast', category: 'renewables', page: 'renewables', source: 'PowerKlock', size: { w: 12, h: 6 },
    desc: 'Coming months: forward baseload and the base, wind and solar M0 it implies with the ratios of the last three years (range low–high).',
    async html(host) {
      const j = await _m0Load(); if (!j) { host.innerHTML = '<div class="fuel-note">Not available.</div>'; return; }
      const f = v => v == null ? '–' : v.toFixed(2), est = j.estimate || {}, cur = j.currentMonth, e = est[cur];
      const row = r => `<tr><td style="text-align:left">${M0_FMT_MONTH(r.month)} <span class="mu-kind">${r.from}</span></td><td>${f(r.forward)}</td><td>${f(r.base)}</td>` +
        ['wind', 'windCap', 'solar', 'solarCap'].map(t => `<td${/Cap/.test(t) ? ' class="m0-cap"' : ''}><b>${f(r[t])}</b><span class="m0-rng">${f(r[t + 'Lo'])}–${f(r[t + 'Hi'])}</span></td>`).join('') + '</tr>';
      host.innerHTML = `<div style="overflow-x:auto"><table class="fuel-table"><thead><tr><th style="text-align:left">Month</th><th>Forward base</th><th>Base M0</th><th>Wind M0</th><th>Wind capture</th><th>Solar M0</th><th>Solar capture</th></tr></thead><tbody>` +
        (e ? `<tr class="m0-now"><td style="text-align:left">${M0_FMT_MONTH(cur)} <span class="mu-kind">to date · ${e.days} days</span></td><td>${f(e.baseAll)}</td><td>${f(e.base)}</td><td><b>${f(e.wind)}</b></td><td class="m0-cap"><b>${f(e.windCap)}</b></td><td><b>${f(e.solar)}</b></td><td class="m0-cap"><b>${f(e.solarCap)}</b></td></tr>` : '') +
        (j.forecast || []).map(row).join('') + `</tbody></table></div><div class="fuel-note">€/MWh. Current month: PowerKlock estimate to date with the CRE method (prices ≥ 0, RTE national output until the parks' own output is published). Coming months: forward baseload of the month (month contract, else what its quarter or year leaves) × the M0 / mean day-ahead price ratio of the same month over the last three years; range = lowest and highest year. M0 = prices ≥ 0 only (CRE); capture = every step, negative prices included (what an asset producing through negative hours earns on the spot). Forwards of ${j.forwardDate || '–'}.</div>`;
    },
  });
  PKW.register({
    id: 'fr-m0-official', kind: 'html', title: 'France M0 · CRE and PowerKlock estimate', category: 'renewables', page: 'renewables', source: 'CRE · PowerKlock', size: { w: 12, h: 6 },
    desc: 'Last 12 months: official CRE M0 (base, wind, solar), the PowerKlock estimate with the same method and the hours with a negative price.',
    async html(host) {
      const j = await _m0Load(); if (!j) { host.innerHTML = '<div class="fuel-note">Not available.</div>'; return; }
      const o = j.official, est = j.estimate || {}, f = v => v == null ? '–' : v.toFixed(2);
      const ms = [...new Set([...Object.keys(o.monthly), ...Object.keys(est)])].sort().slice(-12).reverse();
      // record of the estimate since 2023: mean absolute gap and bias against the CRE, per technology
      const rec = k => { const g = Object.keys(o[k] || {}).filter(m => m >= '2023' && est[m] && est[m][k === 'monthly' ? 'base' : k] != null).map(m => est[m][k === 'monthly' ? 'base' : k] - o[k][m]);
        const fr = M0_FR(), n2 = v => fr ? v.toFixed(2).replace('.', ',') : v.toFixed(2), mae = g.reduce((s, x) => s + Math.abs(x), 0) / g.length, bias = g.reduce((s, x) => s + x, 0) / g.length;
        return g.length ? `${k === 'monthly' ? 'base' : fr ? (k === 'wind' ? 'éolien' : 'solaire') : k} ${n2(mae)} €/MWh (${fr ? 'biais' : 'bias'} ${bias >= 0 ? '+' : ''}${n2(bias)}, ${g.length} ${fr ? 'mois' : 'months'})` : ''; };
      const record = ['monthly', 'wind', 'solar'].map(rec).filter(Boolean).join(' · ');
      const gap = (a, b) => a == null || b == null ? '' : `<span class="m0-gap">${(b - a >= 0 ? '+' : '') + (b - a).toFixed(2)}</span>`;
      host.innerHTML = `<div style="overflow-x:auto"><table class="fuel-table"><thead><tr><th style="text-align:left">Month</th><th>Base M0</th><th>Wind M0</th><th>Wind capture</th><th>Solar M0</th><th>Solar capture</th><th>Negative hours</th></tr></thead><tbody>` +
        ms.map(m => { const e = est[m] || {}, cell = (cre, es) => cre != null ? `<b>${f(cre)}</b>${gap(cre, es)}` : es != null ? `<span class="m0-est" title="PowerKlock estimate, CRE not published yet">${f(es)} est.</span>` : '–';
          const neg = o.negSteps[m] ? o.negSteps[m].hours : e.negHours;
          return `<tr><td style="text-align:left">${M0_FMT_MONTH(m)}</td><td>${cell(o.monthly[m], e.base)}</td><td>${cell(o.wind[m], e.wind)}</td><td class="m0-cap">${f(e.windCap)}</td><td>${cell(o.solar[m], e.solar)}</td><td class="m0-cap">${f(e.solarCap)}</td><td>${neg == null ? '–' : neg.toFixed(neg % 1 ? 2 : 0) + ' h'}</td></tr>`; }).join('') +
        `</tbody></table></div><div class="fuel-note">${M0_FR()
          ? `En gras : valeur officielle de la CRE ; petit chiffre : écart de l’estimation PowerKlock (même méthode, pondérée par la production des parcs sous complément de rémunération publiée par ODRÉ, à quelques centimes de la CRE ; production nationale RTE pour les dernières semaines). « est. » : pas encore publié par la CRE (base 5 jours ouvrés, éolien et solaire 4 semaines après le mois). Le profil solaire de la CRE couvre les centrales de plus de 250 kWc, PowerKlock utilise tout le solaire national : attendre 1 à 3 €/MWh d’écart sur le solaire.${record ? ' <b>Bilan de l’estimation depuis 2023</b>, écart moyen à la CRE : ' + record + '.' : ''} Capture (en rouge) : PowerKlock, même pondération avec tous les pas, prix négatifs compris.`
          : `Bold: CRE official value; small figure: gap of the PowerKlock estimate (same method, weighted by the output of the parks under complément de rémunération published by ODRÉ, a few cents from the CRE; RTE national output for the latest weeks). "est.": not published by the CRE yet (base 5 working days, wind and solar 4 weeks after the month). The CRE solar profile covers plants above 250 kWc, PowerKlock uses all national solar: expect 1–3 €/MWh of gap on solar.${record ? ' <b>Record of the estimate since 2023</b>, mean gap to the CRE: ' + record + '.' : ''} Capture (red): PowerKlock, same weighting with every step, negative prices included.`}</div>`;
    },
  });
}

// ── CRE renewable tenders (data/cre_tenders.json): the price kept at each period, against the M0 the market paid
//    the same technology over the 12 months before the result (CRE official monthly M0) ──
const M0_AO = [['Photovoltaïque sol', 'Solar, ground', '#FBBF24', 'solar'], ['Photovoltaïque bâtiment', 'Solar, rooftop', '#F59E0B', 'solar'], ['Éolien terrestre', 'Onshore wind', '#7FC8F8', 'wind'], ['Neutre', 'Technology-neutral', '#C4A57B', 'solar']];
let _aoData = null;
const _aoLoad = () => _aoData || (_aoData = fetchJSON('cre_tenders.json').then(j => j && j.rows ? j : null));
const _m0Trail = (off, ym) => { const ks = Object.keys(off || {}).filter(k => k < ym).sort().slice(-12); return ks.length >= 6 ? ks.reduce((a, k) => a + off[k], 0) / ks.length : null; };
if (window.PKW) {
  PKW.register({
    id: 'cre-tenders', title: 'CRE tenders · price kept vs M0', category: 'renewables', page: 'renewables', pageCanvas: 'ren-ao',
    source: 'CRE open data', size: { w: 12, h: 5 },
    desc: 'Average price kept at each period of the CRE renewable tenders (ground and rooftop solar, onshore wind, technology-neutral), against the M0 the market paid the same technology over the 12 months before the result.',
    async draw(cid) {
      const [ao, j] = await Promise.all([_aoLoad(), _m0Load()]);
      if (!ao) { noDataMsg(cid, 'Tender results not available', ''); return null; }
      const rows = ao.rows.filter(r => r.result && M0_AO.some(t => t[0] === r.tech));
      const first = rows.reduce((a, r) => r.result < a ? r.result : a, '9999').slice(0, 7), now = new Date().toISOString().slice(0, 7);
      const months = []; for (let d = new Date(first + '-01T12:00:00Z'); d.toISOString().slice(0, 7) <= now; d.setUTCMonth(d.getUTCMonth() + 1)) months.push(d.toISOString().slice(0, 7));
      const ds = M0_AO.map(([k, lab, col]) => { const by = {}; rows.filter(r => r.tech === k).forEach(r => { by[r.result.slice(0, 7)] = r.price; });
        // a short key (the title says « price kept vs M0 »); four sparse series of points and two references: the standard
        // 300 px (pkHeight 'M', js/beta-shell.js), beside the four bars of the renewable support
        return _fuelLineDs(lab, months.map(m => by[m] ?? null), col, { spanGaps: true, pointRadius: 3, borderWidth: 1.5 }); });
      if (j) [['solar', 'M0 solar 12 mo.', '#FDE68A'], ['wind', 'M0 wind 12 mo.', '#BAE6FD']].forEach(([t, lab, col]) =>
        ds.push(_fuelLineDs(lab, months.map(m => { const v = _m0Trail(j.official[t], m); return v == null ? null : +v.toFixed(2); }), col, { borderDash: [5, 4], borderWidth: 1.2, pointRadius: 0 })));
      _fuelChart(cid, { type: 'line', data: { labels: months, datasets: ds }, options: _fuelOpts({ pkHeight: 'M', scales: { x: Object.assign(_fuelXAxis(), { ticks: Object.assign(_fuelXAxis().ticks, { maxTicksLimit: Math.min(6, _fuelXAxis().ticks.maxTicksLimit) }) }), y: _fuelAxis('€/MWh') }, plugins: { legend: { labels: { color: C_TX2, font: { size: 10 }, boxWidth: 10 } } } }) }, 'cre-tenders');
      const last = rows[rows.length - 1];
      return { sub: `${rows.length} periods since ${first.slice(0, 4)} · last: ${last.tech} ${last.ao} ${last.period}, ${last.price.toFixed(2)} €/MWh (${last.result})` };
    },
  });
  // every tender of the CRE file (data/cre_tenders.json › tech): English label, technology group, M0 to compare with
  // (null: no market reference — self-consumption is a premium on self-consumed power, not a full price)
  const AO_TECH = {
    'Photovoltaïque sol': ['Solar, ground', 'solar', 'solar'], 'Photovoltaïque bâtiment': ['Solar, rooftop', 'solar', 'solar'],
    'Petit Photovoltaïque bâtiment': ['Solar, small rooftop', 'solar', 'solar'], 'Solaire innovant': ['Innovative solar (CRE4)', 'solar', 'solar'],
    'Innovant': ['Innovative solar (PPE2)', 'solar', 'solar'], 'Fessenheim': ['Solar, Fessenheim area', 'solar', 'solar'],
    'Éolien terrestre': ['Onshore wind', 'wind', 'wind'], 'Neutre': ['Technology-neutral', 'neutral', 'solar'], 'Photovoltaïque/éolien': ['Solar or wind (2018)', 'neutral', 'solar'],
    'Hydroélectricité 1': ['Hydro 1', 'hydro', null], 'Hydroélectricité 2': ['Hydro 2', 'hydro', null], 'Biomasse': ['Biomass', 'biomass', null],
    'Autoconsommation 1': ['Self-consumption 1', 'self', null], 'Autoconsommation 2': ['Self-consumption 2', 'self', null], 'Autoconsommation ZNI': ['Self-consumption, island grids', 'self', null],
    'ZNI': ['Island grids (PPE)', 'zni', null], 'ZNI 1': ['Island grids 1', 'zni', null], 'ZNI 2': ['Island grids 2', 'zni', null], 'Photovoltaïque ZNI avec stockage': ['Solar with storage, island grids', 'zni', null],
  };
  const AO_GROUP = [['solar', 'Solar'], ['wind', 'Onshore wind'], ['neutral', 'Technology-neutral'], ['hydro', 'Hydro'], ['biomass', 'Biomass'], ['self', 'Self-consumption'], ['zni', 'Island grids']];
  const _aoTech = k => AO_TECH[k] || [k, 'other', null];
  PKW.register({
    id: 'cre-tenders-table', kind: 'html', title: 'CRE tenders · latest results', category: 'renewables', page: 'renewables', source: 'CRE open data', size: { w: 12, h: 5 },
    desc: 'Latest period of each CRE renewable tender: date, volume offered and kept, average price kept, and its gap to the M0 of the 12 months before (negative: the market paid more than the tender price, the contract pays back). The full history of every period since 2016 opens below, sortable and filtered by technology.',
    async html(host) {
      const [ao, j] = await Promise.all([_aoLoad(), _m0Load()]);
      if (!ao) { host.innerHTML = '<div class="fuel-note">Tender results not available.</div>'; return; }
      const f = v => v == null ? '–' : v.toFixed(2), sg = v => v == null ? '–' : (v > 0 ? '+' : '') + f(v), cls = v => v > 0 ? 'mu-up' : v < 0 ? 'mu-dn' : '';
      const fresh = new Date(Date.now() - 45 * 864e5).toISOString().slice(0, 10);
      const all = ao.rows.filter(r => r.result).sort((a, b) => a.result < b.result ? -1 : a.result > b.result ? 1 : 0);
      // each period with its technology, the price of the period before in the same tender and the M0 of the 12 months before
      const prev = {};
      const H = all.map(r => { const [lab, grp, t] = _aoTech(r.tech), p = prev[r.tech]; prev[r.tech] = r;
        const m0 = j && t ? _m0Trail(j.official[t], r.result.slice(0, 7)) : null;
        return { r, lab, grp, m0, gap: m0 != null && r.price != null ? r.price - m0 : null, dp: p && r.price != null && p.price != null ? r.price - p.price : null }; });
      // the latest result of each technology, newest first (note 191)
      const last = Object.values(H.reduce((o, h) => (o[h.r.tech] = h, o), {})).sort((a, b) => a.r.result < b.r.result ? 1 : -1);
      const mw = r => `${r.kept_mw != null ? Math.round(r.kept_mw) : '–'} / ${r.offered_mw != null ? Math.round(r.offered_mw) : '–'}`;
      const round = r => `${r.ao || ''}${r.ao && r.period ? ' ' : ''}${r.period || ''}` || '–';
      const first = all.length ? all.reduce((a, r) => r.deposit && r.deposit < a ? r.deposit : a, all[0].result).slice(0, 4) : '';
      host.innerHTML = `<div style="overflow-x:auto"><table class="fuel-table"><thead><tr><th style="text-align:left">Tender</th><th style="text-align:left">Period</th><th>Result</th><th>MW kept / offered</th><th>Price kept</th><th>vs previous</th><th>M0, 12 months</th><th>Price − M0</th></tr></thead><tbody>` +
        last.map(h => `<tr><td style="text-align:left">${h.lab}${h.r.result >= fresh ? ' <span class="mu-new">NEW</span>' : ''}</td><td style="text-align:left">${round(h.r)}</td><td>${h.r.result}</td><td>${mw(h.r)}</td><td><b>${f(h.r.price)}</b></td><td class="${cls(h.dp)}">${sg(h.dp)}</td><td>${f(h.m0)}</td><td class="${cls(h.gap)}">${sg(h.gap)}</td></tr>`).join('') +
        `</tbody></table></div>` +
        `<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:10px 0 4px"><button type="button" class="pk-gf-btn m0-ao-more" aria-expanded="false">Show the full history</button><span class="fuel-note" style="margin:0">${all.length} periods since ${first}</span></div>` +
        `<div class="m0-ao-hist" hidden><div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:6px 0"><span class="fuel-toolbar-lbl">Technology</span><select class="country-select m0-ao-grp" aria-label="Technology"><option value="">All technologies</option>` +
        AO_GROUP.filter(([g]) => H.some(h => h.grp === g)).map(([g, l]) => `<option value="${g}">${l}</option>`).join('') + `</select><span class="fuel-note m0-ao-n" style="margin:0"></span></div>` +
        `<div style="overflow-x:auto"><table class="fuel-table m0-ao-htab"><thead><tr></tr></thead><tbody></tbody></table></div></div>` +
        `<div class="fuel-note">€/MWh. Price kept: average of the projects the CRE proposes to keep. vs previous: gap to the period before in the same tender. Price − M0 below zero: over the 12 months before the result the market paid that technology more than the tender price, so the contract would pay back (solar M0 for solar and technology-neutral tenders, wind M0 for wind; none for hydro, biomass, island grids and self-consumption, whose price is a premium). Source: CRE open data, updated at each result.</div>`;
      // full history: click a column title to sort (again to reverse), filter by technology
      const COLS = [['result', 'Result', h => h.r.result, 1], ['lab', 'Tender', h => h.lab, 0], ['round', 'Period', h => round(h.r), 0], ['deposit', 'Deposit', h => h.r.deposit || '', 1],
        ['n', 'Projects', h => h.r.kept_n, 1], ['mw', 'MW kept / offered', h => h.r.kept_mw, 1], ['price', 'Price kept', h => h.r.price, 1], ['dp', 'vs previous', h => h.dp, 1],
        ['m0', 'M0, 12 months', h => h.m0, 1], ['gap', 'Price − M0', h => h.gap, 1], ['years', 'Years', h => h.r.years, 1]];
      let key = 'result', dir = -1;
      const tab = host.querySelector('.m0-ao-htab'), sel = host.querySelector('.m0-ao-grp'), nEl = host.querySelector('.m0-ao-n');
      const draw = () => {
        const c = COLS.find(x => x[0] === key), g = sel.value;
        const rows = H.filter(h => !g || h.grp === g).sort((a, b) => { const x = c[2](a), y = c[2](b);
          if (x == null || x === '') return y == null || y === '' ? 0 : 1; if (y == null || y === '') return -1;   // blanks last, whatever the order
          return (x < y ? -1 : x > y ? 1 : 0) * dir || (a.r.result < b.r.result ? 1 : -1); });
        tab.tHead.rows[0].innerHTML = COLS.map(([k, t, , num]) => `<th style="text-align:${num ? 'right' : 'left'}" aria-sort="${k === key ? (dir > 0 ? 'ascending' : 'descending') : 'none'}"><button type="button" data-k="${k}" title="Sort" style="all:unset;cursor:pointer">${t}</button>${k === key ? (dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('');
        tab.tBodies[0].innerHTML = rows.map(h => `<tr><td>${h.r.result}</td><td class="l">${h.lab}</td><td class="l">${round(h.r)}</td><td>${h.r.deposit || '–'}</td><td>${h.r.kept_n != null ? Math.round(h.r.kept_n) : '–'}</td><td>${mw(h.r)}</td><td><b>${f(h.r.price)}</b></td><td class="${cls(h.dp)}">${sg(h.dp)}</td><td>${f(h.m0)}</td><td class="${cls(h.gap)}">${sg(h.gap)}</td><td>${h.r.years != null ? Math.round(h.r.years) : '–'}</td></tr>`).join('');
        nEl.textContent = `${rows.length} periods`;
      };
      tab.tHead.addEventListener('click', e => { const b = e.target.closest('button[data-k]'); if (!b) return; const k = b.dataset.k; if (k === key) dir = -dir; else { key = k; dir = COLS.find(x => x[0] === k)[3] ? -1 : 1; } draw(); });
      sel.addEventListener('change', draw);
      const more = host.querySelector('.m0-ao-more'), box = host.querySelector('.m0-ao-hist');
      more.addEventListener('click', () => { const open = box.hidden; box.hidden = !open; more.setAttribute('aria-expanded', String(open)); more.classList.toggle('active', open);
        more.textContent = open ? 'Hide the full history' : 'Show the full history'; if (open) draw(); });
    },
  });
}

// ── public cost of the support to renewables by technology (CRE deliberation each July, data/cspe.json) ──
if (window.PKW) PKW.register({
  id: 'cspe-enr', title: 'Public cost of renewable support', category: 'renewables', page: 'renewables', pageCanvas: 'ren-cspe',
  source: 'CRE deliberation', size: { w: 6, h: 5 },
  desc: 'Charges of public service paid to support renewable power in mainland France, by technology (M€): observed for past years, CRE forecast for the coming ones. Negative: the market paid more than the support contracts.',
  async draw(cid) {
    const j = await fetchJSON('cspe.json');
    const Y = j && j.years ? Object.keys(j.years).sort() : [];
    if (!Y.length) { noDataMsg(cid, 'CSPE not available', ''); return null; }
    const pick = y => j.years[y].observed ? ['observed', j.years[y].observed] : ['forecast', j.years[y].forecast];
    const F = (window.PK_PAL && PK_PAL.fuel) || { solar: '#FBBF24', wind: '#14D3A9', windOff: '#0B8F7E', biomass: '#4E8A2C', other: '#8D99AE' };   // the site's fuel colours
    const T = [['solar', 'Solar', F.solar], ['onshore', 'Onshore wind', F.wind], ['offshore', 'Offshore wind', F.windOff], ['bio', 'Bioenergy', F.biomass], ['other', 'Other', F.other]];
    const ds = T.map(([k, lab, col]) => ({ label: lab, data: Y.map(y => (pick(y)[1] || {})[k] ?? null), backgroundColor: Y.map(y => pick(y)[0] === 'forecast' ? col + '66' : col), borderColor: col, borderWidth: Y.map(y => pick(y)[0] === 'forecast' ? 1 : 0), stack: 's' }));
    _fuelChart(cid, { type: 'bar', data: { labels: Y.map(y => y + (pick(y)[0] === 'forecast' ? (M0_FR() ? ' (prévu)' : ' (forecast)') : '')), datasets: ds },
      options: _fuelOpts({ scales: { x: Object.assign(_fuelXAxis(), { stacked: true }), y: Object.assign(_fuelAxis('M€'), { stacked: true }) }, plugins: { legend: { labels: { color: C_TX2, font: { size: 10 }, boxWidth: 10 } } } }) }, 'cspe-enr');
    const ly = Y[Y.length - 1], lo = Y.filter(y => j.years[y].observed).pop(), tot = y => (pick(y)[1] || {}).total_power;
    return { sub: `${lo ? `Observed ${lo}: ${Math.round(tot(lo)).toLocaleString('en-GB')} M€` : ''}${ly !== lo ? ` · forecast ${ly}: ${Math.round(tot(ly)).toLocaleString('en-GB')} M€` : ''} · renewable power, mainland France` };
  },
});

async function renderM0() {
  if (!document.getElementById('ren-m0')) return;
  const p = PKW.get('fr-m0').pageParams();
  PKW.draw('fr-m0', 'ren-m0', p).then(res => { const sub = document.getElementById('ren-m0-sub'); if (sub && res && res.sub) sub.textContent = res.sub; });
  const fc = document.getElementById('m0-forecast'); if (fc) { await PKW.get('fr-m0-forecast').html(fc); PKW.star('fr-m0-forecast', 'm0-forecast'); }
  const of = document.getElementById('m0-official'); if (of) { await PKW.get('fr-m0-official').html(of); PKW.star('fr-m0-official', 'm0-official'); }
  if (document.getElementById('ren-ao')) PKW.draw('cre-tenders', 'ren-ao', {}).then(res => { const e = document.getElementById('ren-ao-sub'); if (e && res && res.sub) e.textContent = res.sub; });
  if (document.getElementById('ren-cspe')) PKW.draw('cspe-enr', 'ren-cspe', {}).then(res => { const e = document.getElementById('ren-cspe-sub'); if (e && res && res.sub) e.textContent = res.sub; });
  const aot = document.getElementById('m0-ao'); if (aot) { await PKW.get('cre-tenders-table').html(aot); PKW.star('cre-tenders-table', 'm0-ao'); }
  const j = await _m0Load(), ann = document.getElementById('m0-annual');
  if (j && ann) {
    const a = j.official.annual, w = j.official.winter, f = v => v == null ? '–' : v.toFixed(2);
    ann.innerHTML = `<div style="overflow-x:auto"><table class="fuel-table"><thead><tr><th style="text-align:left">Year</th><th>${PK.fr() ? 'M0 annuel' : 'Annual M0'}</th><th style="text-align:left">${PK.fr() ? 'Hiver contractuel' : 'Contractual winter'}</th><th>${PK.fr() ? 'M0 d’hiver' : 'Winter M0'}</th></tr></thead><tbody>` +
      Object.keys(a).sort().reverse().map((y, i) => { const wk = Object.keys(w).sort().reverse()[i]; return `<tr><td style="text-align:left">${y}</td><td>${f(a[y])}</td><td style="text-align:left">${wk || ''}</td><td>${wk ? f(w[wk]) : ''}</td></tr>`; }).join('') +
      `</tbody></table></div><div class="fuel-note">${PK.fr() ? 'CRE : M0 annuel = moyenne des prix day-ahead ≥ 0 de l’année ; M0 d’hiver = 20 % spot (≥ 0) de l’hiver + 15 % M11 + 15 % M12 + 50 % Q1 à terme.' : 'CRE: annual M0 = mean of the day-ahead prices ≥ 0 of the year; winter M0 = 20 % spot (≥ 0) of the winter + 15 % M11 + 15 % M12 + 50 % Q1 forwards.'}</div>`;
  }
}
function m0SetView(v, btn) {
  btn.parentNode.querySelectorAll('.pk-gf-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  renderM0();
}

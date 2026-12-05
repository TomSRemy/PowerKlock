// EU gas storage (Carbon & Fuels › Gas): GIE AGSI+ per country, written by scripts/fetch_gas_storage.py into
// data/gas_storage.json. Key figures, the EU filling level by gas year (1 April → 31 March) with the projection to
// 31 March, the EU daily net withdrawal and the six largest storage countries. Until the file exists the page keeps
// the year-by-year chart from the market-data feed (#fuel-gas-years).
(function () {
  const fr = () => !window.PKI18n || PKI18n.lang !== 'en';
  const T = (f, e) => fr() ? f : e;
  const N = 365;
  const C_CUR = '#14D3A9', C_LAST = '#7FC8F8', C_BAND = 'rgba(122,147,171,.18)', C_MEAN = 'rgba(184,201,217,.7)', C_TGT = '#F5B841';
  const NAMES = { EU: ['Union européenne', 'European Union'], DE: ['Allemagne', 'Germany'], FR: ['France', 'France'], IT: ['Italie', 'Italy'],
    NL: ['Pays-Bas', 'Netherlands'], AT: ['Autriche', 'Austria'], ES: ['Espagne', 'Spain'] };
  const MON_FR = ['avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.', 'janv.', 'févr.', 'mars'];
  const MON_EN = ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar'];
  // slot i of a gas year = 1 April + i days (29 February left out)
  const slotDate = i => new Date(Date.UTC(2001, 3, 1 + i));
  const labels = () => Array.from({ length: N }, (_, i) => { const d = slotDate(i); return d.getUTCDate() === 1 ? (fr() ? MON_FR : MON_EN)[(d.getUTCMonth() + 9) % 12] : ''; });
  const OCT1 = 183, DEC1 = 244;
  const nf = (v, d) => v == null || isNaN(v) ? '–' : Number(v).toLocaleString(fr() ? 'fr-FR' : 'en-GB', { minimumFractionDigits: d, maximumFractionDigits: d });
  const sg = (v, d) => v == null || isNaN(v) ? '–' : (v >= 0 ? '+' : '−') + nf(Math.abs(v), d);
  const gy = g => `${g}-${String(+g + 1).slice(2)}`;
  const day = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString(fr() ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  // the projection runs from today's slot; pad it to the 365 slots of the axis
  const pad = (a, from) => from == null || !a ? [] : new Array(from).fill(null).concat(a);

  let DATA = null;
  async function load() {
    if (DATA) return DATA;
    try {
      const r = await fetch('data/gas_storage.json', { cache: 'no-cache' });
      if (!r.ok) return null;
      const j = await r.json();
      DATA = j && j.areas && j.areas.EU ? j : null;
    } catch (e) { DATA = null; }
    return DATA;
  }

  // one month in two or three when the twelve do not fit side by side (phone, narrow card)
  const monthStep = () => window.innerWidth < 560 ? 3 : window.innerWidth < 800 ? 2 : 0;
  function xAxis(lbl, every) {
    return { grid: { color: c => lbl[c.index] ? 'rgba(26,45,63,.5)' : 'transparent', drawTicks: false },
      ticks: { color: C_TX3, font: { size: every ? 9 : 10 }, autoSkip: false, maxRotation: 0,
        callback: (v, i) => !lbl[i] ? '' : !every ? lbl[i] : (slotDate(i).getUTCMonth() % every === 0 ? lbl[i] : '') } };
  }

  // the EU target (90 % between 1 October and 1 December), today's point and the 31 March figure, drawn over the lines
  function marks(a, target, showEnd) {
    return { id: 'gstoMarks', afterDatasetsDraw(c) {
      const { ctx, scales: { x, y } } = c, font = '10px ' + ((window.Chart && Chart.defaults.font.family) || 'sans-serif');
      ctx.save();
      if (target) {
        const yy = y.getPixelForValue(target), x0 = x.getPixelForValue(OCT1), x1 = x.getPixelForValue(DEC1);
        ctx.setLineDash([2, 3]); ctx.strokeStyle = C_TGT; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x0, yy); ctx.lineTo(x1, yy); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = C_TGT; ctx.font = font; ctx.textAlign = 'center';
        ctx.fillText(T('Objectif UE ', 'EU target ') + target + ' %', (x0 + x1) / 2, yy - 6);
      }
      const px = x.getPixelForValue(a.slot), py = y.getPixelForValue(a.full);
      ctx.fillStyle = C_CUR; ctx.beginPath(); ctx.arc(px, py, showEnd ? 3.5 : 2.5, 0, 7); ctx.fill();
      ctx.font = font; ctx.fillStyle = C_TX2; ctx.textAlign = 'left';
      if (showEnd) ctx.fillText(nf(a.full, 1) + ' %', px + 7, py + 14);   // the small country charts give it in their title
      const p = a.projection;
      if (showEnd && p) {
        const ex = x.getPixelForValue(N - 1), ey = y.getPixelForValue(p.min[p.min.length - 1]);
        ctx.fillStyle = C_CUR; ctx.textAlign = 'right';
        ctx.fillText(T('31 mars : ', '31 March: ') + nf(p.median[p.median.length - 1], 0) + ' % (min ' + nf(p.tightest.end, 0) + ' %)', ex, Math.min(ey + 14, y.bottom - 4));
      }
      ctx.restore();
    } };
  }

  function storageDatasets(a, thin) {
    const cur = String(a.gasYear), last = String(a.gasYear - 1), b = a.band, p = a.projection, by = a.bandYears;
    const r = by.length ? gy(by[0]) + ' → ' + gy(by[by.length - 1]) : '';
    const w = thin ? .7 : 1;
    const ds = [
      { label: T('Min-max ', 'Min-max ') + r, data: b.max, borderWidth: 0, pointRadius: 0, fill: '+1', backgroundColor: C_BAND },
      { label: '_min', data: b.min, borderWidth: 0, pointRadius: 0, fill: false },
      { label: T('Moyenne 5 ans', '5-year mean'), data: b.mean, borderColor: C_MEAN, borderDash: [5, 4], borderWidth: 1.3 * w, pointRadius: 0, fill: false },
      { label: gy(last), data: a.years[last] || [], borderColor: C_LAST, borderWidth: 1.5 * w, pointRadius: 0, fill: false },
      { label: gy(cur), data: (a.years[cur] || []).slice(0, a.slot + 1), borderColor: C_CUR, borderWidth: 2.6 * w, pointRadius: 0, fill: false },
    ];
    if (p) {
      if (!thin) ds.push(
        { label: T('Scénario : min-max des hivers rejoués', 'Scenario: min-max of the replayed winters'), data: pad(p.max, p.from), borderWidth: 0, pointRadius: 0, fill: '+1', backgroundColor: 'rgba(20,211,169,.13)' },
        { label: '_pmin', data: pad(p.min, p.from), borderWidth: 0, pointRadius: 0, fill: false });
      ds.push({ label: T('Scénario médian', 'Median scenario'), data: pad(p.median, p.from), borderColor: C_CUR, borderDash: [5, 4], borderWidth: 1.8 * w, pointRadius: 0, fill: false });
    }
    return ds;
  }

  function kpis(j) {
    const a = j.areas.EU, p = a.projection, w = a.withdrawal, gap = a.mean5 == null ? null : a.full - a.mean5;
    const by = a.bandYears, r = by.length ? gy(by[0]) + ' → ' + gy(by[by.length - 1]) : '';
    const twh = v => v == null || !a.wgv ? '' : Math.round(v / 100 * a.wgv);
    const ly = a.lastYear == null ? null : a.full - a.lastYear;
    document.getElementById('gsto-kpis').innerHTML =
      _fuelKpi(T('Remplissage UE', 'EU filling level'), nf(a.full, 1), '%',
        (a.twh != null && a.wgv ? `${nf(a.twh, 0)} TWh ${T('sur', 'of')} ${nf(a.wgv, 0)} TWh · ` : '') + day(a.date)) +
      _fuelKpi(T('Écart à la moyenne 5 ans', 'Gap to the 5-year mean'), sg(gap, 1), 'pts',
        gap == null ? '' : `${sg(twh(gap), 0)} TWh vs ${nf(a.mean5, 1)} % (${r})`, gap == null ? null : gap >= 0 ? 'up' : 'down') +
      _fuelKpi(T('Un an plus tôt', 'A year earlier'), nf(a.lastYear, 1), '%',
        ly == null ? '' : `${T('même jour', 'same day')}, ${gy(a.gasYear - 1)} · ${sg(ly, 1)} pts`) +
      _fuelKpi(T('Scénario au 31 mars', 'Scenario to 31 March'), p ? nf(p.median[p.median.length - 1], 0) : '–', '%',
        p ? `${T('médiane de', 'median of')} ${p.winters.length} ${T('hivers rejoués', 'replayed winters')} · ${T('plus tendu', 'tightest')} (${gy(p.tightest.year)}) : ${nf(p.tightest.end, 0)} %` : '') +
      _fuelKpi(T('Soutirage net (7 j)', 'Net withdrawal (7 d)'), w ? nf(w.last7, 0) : '–', T('GWh/j', 'GWh/d'),
        w && w.mean5 != null ? `${T('moyenne 5 ans au même jour', '5-year mean, same day')} : ${nf(w.mean5, 0)} ${T('GWh/j', 'GWh/d')}` : '',
        w && w.mean5 != null && w.last7 != null ? (w.last7 > w.mean5 ? 'down' : 'up') : null);
  }

  function drawEU(j) {
    const a = j.areas.EU, lbl = labels(), ly = a.lastYear == null ? null : a.full - a.lastYear;
    document.getElementById('gsto-eu-sub').textContent = `${nf(a.full, 1)} % ${T('au', 'on')} ${day(a.date)} (${T('fin de journée gazière', 'end of gas day')})` +
      (ly == null ? '' : ` · ${sg(ly, 1)} pts vs ${gy(a.gasYear - 1)}`);
    _fuelChart('gsto-eu', { type: 'line', plugins: [marks(a, j.target, true)], data: { labels: lbl, datasets: storageDatasets(a) },
      options: _fuelOpts({ elements: { line: { tension: 0 } }, scales: { x: xAxis(lbl, monthStep()), y: _fuelAxis(T('% de remplissage', '% full'), { min: 0, max: 100 }) },
        plugins: { legend: _muLegend(), zoom: undefined } }) }, 'eu-gas-storage');
  }

  function drawWithdrawal(j) {
    const a = j.areas.EU, w = a.withdrawal, lbl = labels();
    if (!w) return;
    const cur = String(a.gasYear), last = String(a.gasYear - 1);
    _fuelChart('gsto-wd', { type: 'line', data: { labels: lbl, datasets: [
      { label: T('Min-max 5 ans', '5-year min-max'), data: w.band.max, borderWidth: 0, pointRadius: 0, fill: '+1', backgroundColor: C_BAND },
      { label: '_min', data: w.band.min, borderWidth: 0, pointRadius: 0, fill: false },
      { label: T('Moyenne 5 ans', '5-year mean'), data: w.band.mean, borderColor: C_MEAN, borderDash: [5, 4], borderWidth: 1.3, pointRadius: 0, fill: false },
      { label: gy(last), data: w.years[last] || [], borderColor: C_LAST, borderWidth: 1.3, pointRadius: 0, fill: false },
      { label: gy(cur), data: (w.years[cur] || []).slice(0, a.slot + 1), borderColor: C_CUR, borderWidth: 2.2, pointRadius: 0, fill: false },
    ] }, options: _fuelOpts({ elements: { line: { tension: 0 } }, scales: { x: xAxis(lbl, monthStep()), y: _fuelAxis(T('GWh/j', 'GWh/d')) },
      plugins: { legend: _muLegend(), zoom: undefined } }) }, 'eu-gas-withdrawal');
  }

  function drawCountries(j) {
    const codes = ['DE', 'FR', 'IT', 'NL', 'AT', 'ES'].filter(c => j.areas[c]);
    const box = document.getElementById('gsto-ctry'), lbl = labels();
    box.innerHTML = codes.map(c => {
      const a = j.areas[c], gap = a.mean5 == null ? null : a.full - a.mean5;
      return `<div><div class="gsto-c-name">${NAMES[c][fr() ? 0 : 1]}<b>${nf(a.full, 1)} %</b><i>${gap == null ? '' : sg(gap, 1) + ' pts ' + T('vs moy. 5 ans', 'vs 5-y mean')}</i></div>` +
        `<div style="position:relative;height:170px"><canvas id="gsto-c-${c}" style="width:100%;height:170px"></canvas></div></div>`;
    }).join('');
    codes.forEach(c => {
      const a = j.areas[c];
      mkChart('gsto-c-' + c, { type: 'line', plugins: [marks(a, null, false)], data: { labels: lbl, datasets: storageDatasets(a, true) },
        options: { responsive: true, maintainAspectRatio: false, animation: false, elements: { line: { tension: 0 } },
          interaction: { mode: 'index', intersect: false },
          scales: { x: xAxis(lbl, 3), y: _fuelAxis('', { min: 0, max: 100, ticks: { color: C_TX3, font: { size: 9 }, stepSize: 50 } }) },
          plugins: { legend: { display: false }, tooltip: { filter: it => !/^_|Min-max|min-max/.test(it.dataset.label) } } } });
    });
  }

  function note(j) {
    const p = j.areas.EU.projection, w = p ? p.winters : [];
    const span = w.length ? `${gy(w[0])} → ${gy(w[w.length - 1])}` : '';
    document.getElementById('gsto-note').textContent = T(
      `Source : GIE AGSI+ (agsi.gie.eu), journée gazière de 6 h à 6 h. Taux = stock ÷ volume utile. Scénario au 31 mars (UE seulement) : les variations jour par jour du stock (TWh) de chacun des ${w.length} hivers passés complets (${span}) rejouées depuis le stock du jour, en % du volume utile actuel ; c'est un scénario de météo et de demande passées, pas une prévision. Bande et moyenne : les 5 années gazières précédentes. Soutirage net = soutirage − injection.`,
      `Source: GIE AGSI+ (agsi.gie.eu), gas day from 6:00 to 6:00. Level = stock ÷ working gas volume. Scenario to 31 March (EU only): the day-by-day change in stock (TWh) of each of the ${w.length} complete past winters (${span}) replayed from today's stock, as % of today's working gas volume; a scenario of past weather and demand, not a forecast. Band and mean: the 5 previous gas years. Net withdrawal = withdrawal − injection.`);
  }

  // called when the Gas tab of Carbon & Fuels is drawn; true when the AGSI+ view is shown
  window.drawGasStorage = async function () {
    const box = document.getElementById('gsto');
    if (!box) return false;
    const j = await load();
    if (!j) return false;
    box.hidden = false;
    const old = document.getElementById('fuel-gas-years-card');
    if (old) old.style.display = 'none';
    kpis(j); drawEU(j); drawWithdrawal(j); drawCountries(j); note(j);
    return true;
  };
})();

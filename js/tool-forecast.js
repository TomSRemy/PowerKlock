// ════════════════════════════════════════════════════════════════════
// TOOLS › PRODUCTION FORECAST — solar or wind, from coordinates only
//   weather   Open-Meteo forecast (best model, 16 days, hourly, Paris clock)
//             + GFS ensemble (31 members) for the P10–P90 band
//   solar     irradiance on the panel plane (tilt, azimuth) → DC power with
//             the cell temperature (NOCT 45 °C, −0.4 %/°C), minus losses,
//             clipped at the capacity
//   wind      wind at hub height (80 / 120 / 180 m interpolated; ensemble:
//             100 m with a 0.14 shear) → generic power curve of the turbine
//             class chosen (low, medium, high wind), minus losses
//   market    today and tomorrow: production × day-ahead price of the zone
//             (when published), revenue, capture price, hours ≤ 0 €
//   improvements kept from the backtest on RTE regional data (scripts/
//   fcst_backtest.py, data/history/fcst_backtest.json): average of several
//   weather models, monthly solar correction learned on French production,
//   curtailment at prices ≤ 0, calibration on the site's own metered output
//   regional fleet mode: a region's whole fleet, generic model on a 3 × 3 grid, then the correction
//   relearned every week on RTE's regional output (data/history/fcst_calib.json, scripts/
//   fcst_backtest.py, v3h), × the region's installed capacity
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const S = { scope: 'site', useP50: false, tech: 'solar', lat: 49.44, lon: 1.10, mw: 10, tilt: 30, az: 0, lossS: 14, hub: 120, cls: 'medium', lossW: 12, zone: 'FR', calFr: false, curt: false, cal: {}, inj: '', p50: '', p50cache: {} };
  try { Object.assign(S, JSON.parse(localStorage.getItem('pk-fcst') || '{}')); } catch (_) {}
  const save = () => { try { localStorage.setItem('pk-fcst', JSON.stringify(S)); } catch (_) {} };
  const f1 = v => v == null || !isFinite(v) ? '–' : v.toLocaleString('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const f0 = v => v == null || !isFinite(v) ? '–' : Math.round(v).toLocaleString('en-GB');
  const f2 = v => v == null || !isFinite(v) ? '–' : v.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const q = (a, p) => { const v = a.filter(x => x != null).sort((x, y) => x - y); if (!v.length) return null; const r = p * (v.length - 1), lo = Math.floor(r), hi = Math.ceil(r); return v[lo] + (v[hi] - v[lo]) * (r - lo); };

  // generic power curves, share of rated power at 0, 1, … 25 m/s (cut-out above 25)
  const CURVES = {
    low:    [0, 0, 0, .02, .06, .13, .23, .37, .54, .72, .88, .97, 1],
    medium: [0, 0, 0, .015, .045, .10, .18, .29, .43, .59, .75, .88, .96, 1],
    high:   [0, 0, 0, .01, .035, .08, .14, .23, .34, .47, .61, .74, .85, .93, .98, 1],
  };
  const CLS_T = { low: 'low-wind class (large rotor, rated ≈ 12 m/s)', medium: 'medium-wind class (rated ≈ 13 m/s)', high: 'high-wind class (rated ≈ 15 m/s)' };
  function curve(v, cls) {
    if (v == null || v < 0) return null;
    if (v >= 25) return 0;
    const c = CURVES[cls] || CURVES.medium, i = Math.floor(v);
    if (i >= c.length - 1) return 1;
    return c[i] + (c[i + 1] - c[i]) * (v - i);
  }
  const solarMW = (gti, t) => {
    if (gti == null) return null;
    const tc = (t == null ? 15 : t) + gti * (45 - 20) / 800;
    const cap = S.inj !== '' && +S.inj > 0 ? Math.min(S.mw, +S.inj) : S.mw;   // injection limit clips the output
    return Math.max(0, Math.min(cap, S.mw * gti / 1000 * (1 - 0.004 * (tc - 25)) * (1 - S.lossS / 100)));
  };
  // the site's own calibration (from its metered output), keyed by technology and coordinates
  const siteKey = () => `${S.tech}|${(+S.lat).toFixed(3)}|${(+S.lon).toFixed(3)}`;
  const siteCal = () => (S.cal || {})[siteKey()] || null;
  function windMW(v) {
    if (v == null) return null;
    const c = siteCal();
    if (c && c.bins) {   // empirical curve of the site: share of capacity by forecast wind speed (0.5 m/s bins)
      const b = Math.min(c.bins.length - 1, Math.max(0, Math.floor(v * 2)));
      let k = b; while (k > 0 && c.bins[k] == null) k--;
      return S.mw * (c.bins[k] == null ? 0 : c.bins[k]);
    }
    const r = curve(v, S.cls); return r == null ? null : S.mw * r * (1 - S.lossW / 100);
  }
  let CAL = null, LAST_ACT = null, ERA = null;
  const calFr = () => CAL || (CAL = fetch(DATA_BASE + 'history/fcst_calib.json').then(r => r.ok ? r.json() : null).catch(() => null));
  const OTHER = { solar: ['meteofrance_seamless', 'icon_seamless', 'gfs_seamless'], wind: ['icon_seamless', 'gfs_seamless'] };
  // wind at hub height from the 80 / 120 / 180 m levels (log-height interpolation)
  function hubWind(h, i) {
    const L = [[80, h.wind_speed_80m], [120, h.wind_speed_120m], [180, h.wind_speed_180m]].filter(x => x[1] && x[1][i] != null);
    if (!L.length) return h.wind_speed_100m ? h.wind_speed_100m[i] * Math.pow(S.hub / 100, 0.14) : null;
    if (S.hub <= L[0][0]) return L[0][1][i] * Math.pow(S.hub / L[0][0], 0.14);
    for (let k = 0; k < L.length - 1; k++) {
      const [z0, a] = L[k], [z1, b] = L[k + 1];
      if (S.hub <= z1) { const t = Math.log(S.hub / z0) / Math.log(z1 / z0); return a[i] + (b[i] - a[i]) * t; }
    }
    const [zl, a] = L[L.length - 1]; return a[i] * Math.pow(S.hub / zl, 0.14);
  }

  // ── regional fleet mode (same model as scripts/fcst_backtest.py v1 + v3h) ──
  const TT = (f, e) => !window.PKI18n || PKI18n.lang !== 'en' ? f : e;
  const pct1 = v => v == null ? '–' : (v * 100).toFixed(1).replace('.', TT(',', '.'));
  const fleetLF = {
    solar: (g, t) => { if (g == null) return null; const tc = (t == null ? 15 : t) + g * 25 / 800; return Math.max(0, Math.min(1, g / 1000 * (1 - 0.004 * (tc - 25)) * 0.86)); },
    wind: v => { const c = curve(v, 'medium'); return c == null ? null : c * 0.88; },
  };
  const fleetOf = C => { const R = S.scope && S.scope !== 'site' && C && C.regional && C.regional.regions && C.regional.regions[S.scope];
    return R && R[S.tech] && R[S.tech].capacityMW ? { name: S.scope, box: R.box, m: R[S.tech] } : null; };
  const gridPts = b => { const out = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) out.push([+(b[0] + (b[1] - b[0]) * i / 2).toFixed(3), +(b[2] + (b[3] - b[2]) * j / 2).toFixed(3)]); return out; };
  function fleetCorr(M, t, v1, ws) {
    if (S.tech === 'solar') { if (!(v1 > 0)) return 0; const m = +t.slice(5, 7), h = +t.slice(11, 13), k = M.f[m + '|' + h] != null ? M.f[m + '|' + h] : M.fm[String(m)] != null ? M.fm[String(m)] : M.s; return Math.min(1, Math.max(0, v1 * k)); }
    const c = M.lf; if (!c || !c.length) return v1;
    const b = Math.min(c.length - 1, Math.floor(ws * 2)); let lo = b, hi = b;
    while (lo > 0 && c[lo] == null) lo--; while (hi < c.length - 1 && c[hi] == null) hi++;
    const v = c[lo] != null ? c[lo] : c[hi]; return v != null ? v : v1;
  }
  async function runFleet(F, st, tok) {
    const pts = gridPts(F.box), cap = F.m.capacityMW;
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${pts.map(p => p[0]).join(',')}&longitude=${pts.map(p => p[1]).join(',')}&timezone=Europe%2FParis&wind_speed_unit=ms&forecast_days=16&past_days=2&hourly=`
      + (S.tech === 'solar' ? 'global_tilted_irradiance,temperature_2m&tilt=30&azimuth=0' : 'wind_speed_120m');
    let J; try { J = await getJSON(url); } catch (e) { if (tok === RUN) noForecast(st, e); return; }
    if (tok !== RUN) return;
    J = Array.isArray(J) ? J : [J];
    if (!J.length || !J.every(x => hasHours(x, S.tech === 'solar' ? ['global_tilted_irradiance', 'temperature_2m'] : ['wind_speed_120m']))) { noForecast(st, 'empty'); return; }
    const T = J[0].hourly.time, n = T.length;
    const P = T.map((t, i) => {
      if (S.tech === 'solar') { const v = J.map(x => fleetLF.solar(x.hourly.global_tilted_irradiance[i], x.hourly.temperature_2m[i])); if (v.some(x => x == null)) return null; return cap * fleetCorr(F.m.model, t, v.reduce((a, b) => a + b, 0) / v.length); }
      const w = J.map(x => x.hourly.wind_speed_120m[i]); if (w.some(x => x == null)) return null;
      const v1 = w.map(fleetLF.wind).reduce((a, b) => a + b, 0) / w.length;
      return cap * fleetCorr(F.m.model, t, v1, w.reduce((a, b) => a + b, 0) / w.length);
    });
    if (!P.some(v => v != null)) { noForecast(st, 'empty'); return; }   // hours without values: axes alone are not a forecast
    const band = { lo: new Array(n).fill(null), hi: new Array(n).fill(null) };
    const now = new Date(), nowKey = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false }).format(now).replace(' ', 'T').slice(0, 13) + ':00';
    render({ T, P, band, iNow: T.indexOf(nowKey), cap });
    const tech = S.tech === 'solar' ? TT('Solaire', 'Solar') : TT('Éolien', 'Wind'), E = F.m.error || {}, e3 = E.v3h, e1 = E.v1;
    if (st) st.textContent = TT(`${tech} · parc régional ${F.name} · ${f0(cap)} MW installés (RTE) · grille de 9 points, correction apprise jusqu’au ${F.m.learnedTo} · prévision du ${now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })}`,
      `${tech} · regional fleet ${F.name} · ${f0(cap)} MW installed (RTE) · 9-point grid, correction learnt up to ${F.m.learnedTo} · fetched ${now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })}`);
    const fi = $('fc-fleetinfo');
    if (fi) fi.innerHTML = e3 && E.months ? TT(`<b>Fiabilité de ce mode</b>, ${E.months[0]} → ${E.months[1]} (chaque mois prévu avec la prévision de la veille et une correction apprise sur les mois d’avant) : erreur horaire <b>${pct1(e3.nmae)} %</b> de la puissance installée${S.tech === 'solar' ? ' (heures de jour)' : ''}, contre ${pct1(e1 && e1.nmae)} % avec la grille seule ; biais ${e3.bias >= 0 ? '+' : '−'}${pct1(Math.abs(e3.bias))} % ; erreur sur l’énergie du jour ${pct1(e3.nmae_day)} %. Pas de bande P10–P90 dans ce mode.`,
      `<b>How good this mode is</b>, ${E.months[0]} → ${E.months[1]} (each month predicted with the day-before forecast and a correction learnt on the months before): hourly error <b>${pct1(e3.nmae)} %</b> of installed capacity${S.tech === 'solar' ? ' (daylight hours)' : ''}, against ${pct1(e1 && e1.nmae)} % with the grid alone; bias ${e3.bias >= 0 ? '+' : '−'}${pct1(Math.abs(e3.bias))} %; error on the day's energy ${pct1(e3.nmae_day)} %. No P10–P90 band in this mode.`) : '';
  }
  function fleetOptions(C) {
    const sel = $('fc-scope'); if (!sel) return;
    const regs = C && C.regional && C.regional.regions ? Object.keys(C.regional.regions).filter(r => C.regional.regions[r][S.tech] && C.regional.regions[r][S.tech].capacityMW) : [];
    if (S.scope !== 'site' && !regs.includes(S.scope)) S.scope = 'site';
    sel.innerHTML = `<option value="site">${TT('Votre parc (coordonnées)', 'Your park (coordinates)')}</option>` + regs.map(r => `<option value="${r}">${TT('Parc régional · ', 'Regional fleet · ')}${r}</option>`).join('');
    sel.value = S.scope;
  }

  // Open-Meteo stamps radiation at the END of its hour (« Preceding hour mean »; temperature and wind are instantaneous):
  // the tool keys an hour by its start, so the value stamped T + 1 h moves to T (tests/test_sources.py)
  const hourStart = j => { (Array.isArray(j) ? j : [j]).forEach(r => { const h = r && (r.hourly || (r.time && r)); if (!h) return;
    Object.keys(h).forEach(k => { if (/^(shortwave_radiation|global_tilted_irradiance|direct_radiation|diffuse_radiation)/.test(k) && Array.isArray(h[k])) h[k] = h[k].slice(1).concat([null]); }); }); return j; };
  async function getJSON(url) { const r = await fetch(url); if (!r.ok) throw new Error('weather service ' + r.status); const j = await r.json(); return /open-meteo\.com/.test(url) ? hourStart(j) : j; }
  // No forecast: Open-Meteo refused (429 = too many requests), was not reached, or answered without the hours. The status
  // line says why, both chart cards say it inside their frame (STYLEGUIDE § 3, never an empty frame), and the figures
  // of an earlier forecast (another park, another hour) are cleared so they are not read as this one.
  const hasHours = (j, keys) => !!(j && j.hourly && Array.isArray(j.hourly.time) && j.hourly.time.length && keys.every(k => Array.isArray(j.hourly[k])));
  function noForecast(st, e) {
    const empty = e === 'empty', code = !empty && /\b(\d{3})\b/.exec((e && e.message) || '');
    if (st) st.textContent = TT('Prévision météo indisponible : ', 'Weather forecast not available: ') + (empty ? TT('Open-Meteo n’a renvoyé aucune donnée', 'Open-Meteo sent no data')
      : code ? TT('Open-Meteo a répondu ', 'Open-Meteo answered ') + code[1] + (code[1] === '429' ? TT(' (trop de demandes)', ' (too many requests)') : '') : TT('Open-Meteo injoignable (réseau)', 'Open-Meteo not reachable (network)'));
    const k = $('fc-kpis'); if (k) k.innerHTML = '';
    const m = $('fc-market'); if (m) m.innerHTML = '';
    S.csvRows = null;
    if (typeof noDataMsg === 'function') ['fc-hourly', 'fc-daily'].forEach(id => empty ? noDataMsg(id, 'Open-Meteo sent no data', 'Empty answer; retry later.')
      : noDataMsg(id, 'Open-Meteo did not respond', 'Rate limit or network; retry later.'));
  }
  let RUN = 0;   // the latest forecast asked for: an older one answering later (or failing later) must not replace it
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
  const addDay = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
  async function dayPrices(iso, zone) {
    try {
      const r = await fetch(DATA_BASE + 'history/daily/' + iso + '.json', { cache: 'no-cache' }); if (!r.ok) return null;
      const j = await r.json(), a = j.zones && j.zones[zone] && j.zones[zone].hourly;
      if (!Array.isArray(a) || !a.some(v => v != null)) return null;
      const k = a.length / 24, out = Array.from({ length: 24 }, (_, h) => { const v = a.slice(h * k, h * k + k).filter(x => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; });
      out.avg = j.zones[zone].avg;   // the published daily average (a 25-hour day keeps 96 quarter-hours: their mean is not the day's price)
      return out;
    } catch (_) { return null; }
  }

  async function run() {
    const tok = ++RUN;
    priceSite();
    const st = $('fc-status'); if (st) st.textContent = TT('Prévision météo en cours de chargement…', 'Fetching the weather forecast…');
    save();
    const fi = $('fc-fleetinfo'); if (fi) fi.innerHTML = '';
    if (S.scope !== 'site') { const F = fleetOf(await calFr()); if (tok !== RUN) return; if (F) return runFleet(F, st, tok); S.scope = 'site'; vis(); }
    const base = `latitude=${S.lat}&longitude=${S.lon}&timezone=Europe%2FParis&wind_speed_unit=ms&forecast_days=16`;
    const det = S.tech === 'solar'
      ? `https://api.open-meteo.com/v1/forecast?${base}&past_days=2&hourly=global_tilted_irradiance,shortwave_radiation,temperature_2m&tilt=${S.tilt}&azimuth=${S.az}`
      : `https://api.open-meteo.com/v1/forecast?${base}&past_days=2&hourly=wind_speed_80m,wind_speed_100m,wind_speed_120m,wind_speed_180m`;
    const ens = `https://ensemble-api.open-meteo.com/v1/ensemble?${base}&models=gfs_seamless&hourly=` + (S.tech === 'solar' ? 'shortwave_radiation,temperature_2m' : 'wind_speed_100m');
    const oth = `https://api.open-meteo.com/v1/forecast?${base}&past_days=2&models=${OTHER[S.tech].join(',')}&hourly=` + (S.tech === 'solar' ? `global_tilted_irradiance&tilt=${S.tilt}&azimuth=${S.az}` : 'wind_speed_100m');
    let D, E, O, C;
    try { [D, E, O, C] = await Promise.all([getJSON(det), getJSON(ens).catch(() => null), getJSON(oth).catch(() => null), calFr()]); }
    catch (e) { if (tok === RUN) noForecast(st, e); return; }
    if (tok !== RUN) return;
    if (!hasHours(D, S.tech === 'solar' ? ['global_tilted_irradiance', 'shortwave_radiation', 'temperature_2m'] : [])) { noForecast(st, 'empty'); return; }
    const h = D.hourly, T = h.time, n = T.length;
    // central forecast: average of the weather models available for the hour (best model + Météo-France, ICON, GFS)
    const oh = O && O.hourly, oIdx = oh ? new Map(oh.time.map((t, k) => [t, k])) : null;
    let nModels = 1;
    const P = T.map((t, i) => {
      const own = S.tech === 'solar' ? solarMW(h.global_tilted_irradiance[i], h.temperature_2m[i]) : windMW(hubWind(h, i));
      const vals = own == null ? [] : [own];
      if (oh) { const k = oIdx.get(t); if (k != null) OTHER[S.tech].forEach(m => {
        const x = oh[(S.tech === 'solar' ? 'global_tilted_irradiance_' : 'wind_speed_100m_') + m]; if (!x || x[k] == null) return;
        vals.push(S.tech === 'solar' ? solarMW(x[k], h.temperature_2m[i]) : windMW(x[k] * Math.pow(S.hub / 100, 0.14)));
      }); }
      nModels = Math.max(nModels, vals.length);
      return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    });
    // P50 entered (kWh/kWc a year): the level is set so the model's yield over last year matches it
    let p50k = null;
    if (S.tech === 'solar' && S.p50 !== '' && +S.p50 > 0 && !siteCal()) {
      const key = `${siteKey()}|${S.tilt}|${S.az}|${S.lossS}|${S.inj}`;
      if (S.p50cache[key] == null) {
        try {
          const y = new Date().getUTCFullYear() - 1;
          const A = (await getJSON(`https://historical-forecast-api.open-meteo.com/v1/forecast?latitude=${S.lat}&longitude=${S.lon}&timezone=Europe%2FParis&start_date=${y}-01-01&end_date=${y}-12-31&hourly=global_tilted_irradiance,temperature_2m&tilt=${S.tilt}&azimuth=${S.az}`)).hourly;
          let e = 0; A.time.forEach((t, i) => { const v = solarMW(A.global_tilted_irradiance[i], A.temperature_2m[i]); if (v != null) e += v * ((C && C.solar_month && C.solar_month[String(+t.slice(5, 7))]) || 1); });
          S.p50cache[key] = e / S.mw;   // kWh/kWc of the model over a full year
          save();
        } catch (_) {}
      }
      if (S.p50cache[key]) p50k = +S.p50 / S.p50cache[key];
    }
    // corrections: the site's own calibration first, else the monthly French solar correction
    const sc = siteCal(), fr = C && C.solar_month;
    const corr = t => S.tech !== 'solar' ? 1 : sc && sc.scale ? sc.scale : ((S.calFr && fr && fr[String(+t.slice(5, 7))]) || 1) * (p50k || 1);
    const capOut = S.inj !== '' && +S.inj > 0 ? Math.min(S.mw, +S.inj) : S.mw;
    T.forEach((t, i) => { if (P[i] != null) P[i] = Math.min(capOut, P[i] * corr(t)); });
    if (S.tech === 'wind' && sc && sc.scale) T.forEach((t, i) => { if (P[i] != null) P[i] = Math.min(S.mw, P[i] * sc.scale); });
    // ensemble members on the same hours
    const band = { lo: new Array(n).fill(null), hi: new Array(n).fill(null) };
    if (E && E.hourly) {
      const eh = E.hourly, idx = new Map(eh.time.map((t, k) => [t, k]));
      const key = S.tech === 'solar' ? 'shortwave_radiation' : 'wind_speed_100m';
      const mem = Object.keys(eh).filter(k => k === key || k.startsWith(key + '_member'));
      T.forEach((t, i) => {
        const k = idx.get(t); if (k == null) return;
        const vals = mem.map(m => {
          const x = eh[m][k]; if (x == null) return null;
          if (S.tech === 'solar') {
            const ghi = h.shortwave_radiation[i], gti = h.global_tilted_irradiance[i];
            const ratio = ghi > 20 ? gti / ghi : 1;
            return solarMW(x * ratio, eh.temperature_2m ? eh.temperature_2m[k] : h.temperature_2m[i]);
          }
          return windMW(x * Math.pow(S.hub / 100, 0.14));
        }).filter(v => v != null);
        // the ensemble gives the spread; it is centred on the best-model forecast (other model, other resolution)
        if (vals.length >= 5 && P[i] != null) {
          const c = corr(t);
          vals.forEach((v, j) => { vals[j] = v * c; });
          const m = q(vals, 0.5);
          band.lo[i] = Math.max(0, Math.min(S.mw, P[i] + q(vals, 0.10) - m));
          band.hi[i] = Math.max(0, Math.min(S.mw, P[i] + q(vals, 0.90) - m));
        }
      });
    }
    const now = new Date(), nowKey = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false }).format(now).replace(' ', 'T').slice(0, 13) + ':00';
    const iNow = T.indexOf(nowKey);
    if (tok !== RUN) return;   // the P50 look-up above waits for Open-Meteo too
    if (!P.some(v => v != null)) { noForecast(st, 'empty'); return; }   // hours without values: axes alone are not a forecast
    render({ T, P, band, iNow });
    // in French by default (the status line mixes figures and words: the page translation could not match it)
    const calTxt = !sc && p50k ? TT(`niveau calé sur le P50 saisi (${S.p50} kWh/kWc, modèle ×${p50k.toFixed(2)})`, `level set on the P50 entered (${S.p50} kWh/kWc, model ×${p50k.toFixed(2)})`)
      : sc ? TT(`calé sur la production mesurée du site (${sc.period}, erreur ${(sc.nmae0 * 100).toFixed(1)} → ${(sc.nmae1 * 100).toFixed(1)} % de la capacité)`, `calibrated on the site’s metered output (${sc.period}, error ${(sc.nmae0 * 100).toFixed(1)} → ${(sc.nmae1 * 100).toFixed(1)} % of capacity)`)
      : S.tech === 'solar' && S.calFr ? TT('correction mensuelle apprise sur la production solaire française', 'monthly correction learned on French solar output') : TT('modèle générique', 'generic model');
    if (st) st.textContent = `${S.tech === 'solar' ? TT('Solaire', 'Solar') : TT('Éolien', 'Wind')} · ${f2(S.lat)}, ${f2(S.lon)} · ${f1(S.mw)} MW · ${nModels > 1 ? TT('moyenne de', 'average of') + ' ' + nModels + ' ' + TT('modèles météo', 'weather models') : TT('1 modèle météo', '1 weather model')} · ${calTxt} · ${TT('relevé à', 'fetched')} ${now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })}`;
  }

  function render(R) {
    const { T, P, band, iNow } = R, n = T.length;
    const t0 = today(), t1 = addDay(t0, 1);
    const dayOf = t => t.slice(0, 10);
    const sumDay = (arr, d) => arr.reduce((s, v, i) => s + (dayOf(T[i]) === d && v != null ? v : 0), 0);
    // daily energy (MWh): central and band
    const days = [...new Set(T.map(dayOf))];
    const daily = days.map(d => ({ d, p: sumDay(P, d), lo: sumDay(band.lo, d), hi: sumDay(band.hi, d), past: d < t0 }));
    const fut = daily.filter(x => !x.past);
    const wk = fut.slice(0, 7), e7 = wk.reduce((s, x) => s + x.p, 0), e7lo = wk.reduce((s, x) => s + x.lo, 0), e7hi = wk.reduce((s, x) => s + x.hi, 0);
    const dT = daily.find(x => x.d === t1) || {}, dN = daily.find(x => x.d === t0) || {};
    const capR = R.cap || S.mw, cf7 = capR ? e7 / (capR * 24 * wk.length) : null;
    const kpi = $('fc-kpis'), hasBand = band.hi.some(v => v != null);
    // every card compares (owner, decision D3, 10 Dec. 2026), the change first so js/kpi-tone.js colours it: today against
    // yesterday (the same model's output), tomorrow and the week against today
    const frL = !window.PKI18n || PKI18n.lang !== 'en', TT = (f, e) => frL ? f : e;
    const vsP = (a, b, f, e) => a == null || !b ? '' : `<span>${Math.abs(a / b - 1) < 0.0005 ? '= 0' : (a >= b ? '+' : '−') + Math.abs((a / b - 1) * 100).toFixed(1)} % vs ${TT(f, e)} · </span>`;
    const dY = daily.find(x => x.d === addDay(t0, -1)) || {}, cfN = capR && dN.p != null ? dN.p / (capR * 24) : null;
    if (kpi) kpi.innerHTML = [
      _fuelKpi('Today', f1(dN.p), 'MWh', vsP(dN.p, dY.p, 'hier', 'yesterday') + (hasBand ? `band ${f1(dN.lo)}–${f1(dN.hi)} MWh` : ''), null, 'up'),
      _fuelKpi('Tomorrow', f1(dT.p), 'MWh', vsP(dT.p, dN.p, 'aujourd’hui', 'today') + (hasBand ? `band ${f1(dT.lo)}–${f1(dT.hi)} MWh` : ''), null, 'up'),
      _fuelKpi('Next 7 days', f0(e7), 'MWh', vsP(wk.length ? e7 / wk.length : null, dN.p, 'aujourd’hui, par jour', 'today, per day') + (hasBand ? `band ${f0(e7lo)}–${f0(e7hi)} MWh` : ''), null, 'up'),
      _fuelKpi('Load factor, 7 days', cf7 == null ? '–' : (cf7 * 100).toFixed(1), '%', (cf7 != null && cfN ? `<span>${Math.abs(cf7 - cfN) < 0.0005 ? '= 0' : (cf7 >= cfN ? '+' : '−') + Math.abs((cf7 - cfN) * 100).toFixed(1)} pts vs ${TT('aujourd’hui', 'today')} (${(cfN * 100).toFixed(1)} %) · </span>` : '') + `${f1(capR)} MW`, null, 'up'),
    ].join('');
    // every hour of the forecast, kept for the CSV download (MW, P10 / forecast / P90)
    S.csvRows = T.map((t, i) => [t, P[i], band.lo[i], band.hi[i]]).filter(r => r[1] != null);
    // hourly chart: 2 past days + 7 days ahead
    const iEnd = Math.min(n, T.findIndex(t => dayOf(t) === addDay(t0, 7)) > 0 ? T.findIndex(t => dayOf(t) === addDay(t0, 7)) : n);
    const sl = a => a.slice(0, iEnd).map(v => v == null ? null : Math.round(v * 100) / 100);
    const lbl = T.slice(0, iEnd).map(t => t.slice(11, 13) === '00' ? new Date(t.slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', timeZone: 'UTC' }) : t.slice(11, 16));
    const col = S.tech === 'solar' ? '#FBBF24' : '#14D3A9';
    _fuelChart('fc-hourly', { type: 'line', data: { labels: lbl, datasets: [
      { label: '_hi', data: sl(band.hi), borderWidth: 0, pointRadius: 0, fill: '+1', backgroundColor: 'rgba(127,200,248,.18)' },
      { label: 'P10–P90 (31 weather scenarios)', data: sl(band.lo), borderWidth: 0, pointRadius: 0, fill: false, backgroundColor: 'rgba(127,200,248,.18)' },
      { label: 'Forecast (average of the weather models)', data: sl(P), borderColor: col, backgroundColor: col, borderWidth: 2.2, pointRadius: 0, tension: 0, fill: false },
    ] }, options: _fuelOpts({ plugins: { pkFcZone: { from: Math.max(0, iNow), now: iNow, label: 'FORECAST' }, legend: { display: true, position: 'bottom', labels: { color: C_TX2, font: { size: 10 }, boxWidth: 10, padding: 8, filter: it => !/^_/.test(it.text) } } },
      scales: { x: Object.assign(_fuelXAxis(), { ticks: { color: C_TX3, font: { size: 10 }, autoSkip: false, maxRotation: 0, callback: (v, i) => /^[A-Z]/.test(lbl[i]) ? lbl[i] : '' } }), y: _fuelAxis('MW', { beginAtZero: true }) } }) }, 'production-forecast-hourly');
    // daily chart, 16 days
    const DL = daily.map(x => new Date(x.d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', timeZone: 'UTC' }));
    _fuelChart('fc-daily', { type: 'bar', data: { labels: DL, datasets: [
      { label: 'Daily energy (MWh)', data: daily.map(x => +x.p.toFixed(1)), backgroundColor: daily.map(x => x.past ? 'rgba(122,147,171,.45)' : col + 'CC'), borderRadius: 3, order: 2 },
      { type: 'line', label: 'P90 (low)', data: daily.map(x => x.lo ? +x.lo.toFixed(1) : null), borderColor: 'rgba(127,200,248,.9)', borderDash: [4, 3], borderWidth: 1.4, pointRadius: 2, fill: false, order: 1 },
      { type: 'line', label: 'P10 (high)', data: daily.map(x => x.hi ? +x.hi.toFixed(1) : null), borderColor: 'rgba(237,105,101,.8)', borderDash: [4, 3], borderWidth: 1.4, pointRadius: 2, fill: false, order: 1 },
    ] }, options: _fuelOpts({ plugins: { pkFcZone: { from: daily.findIndex(x => !x.past), now: daily.findIndex(x => x.d === t0), nowLabel: 'today', label: 'FORECAST' }, legend: { display: true, position: 'bottom', labels: { color: C_TX2, font: { size: 10 }, boxWidth: 10, padding: 8 } } },
      scales: { x: _fuelXAxis(), y: _fuelAxis('MWh per day', { beginAtZero: true }) } }) }, 'production-forecast-daily');
    market(R, t0, t1);
  }

  async function market(R, t0, t1) {
    const host = $('fc-market'); if (!host) return;
    const { T, P } = R;
    const rows = [];
    for (const d of [t0, t1]) {
      const pr = await dayPrices(d, S.zone);
      const prod = Array.from({ length: 24 }, (_, hh) => { const i = T.indexOf(d + 'T' + String(hh).padStart(2, '0') + ':00'); return i >= 0 ? P[i] : null; });
      const E = prod.reduce((s, v) => s + (v || 0), 0);
      if (!pr) { rows.push({ d, E, none: true }); continue; }
      let rev = 0, neg = 0, negE = 0; prod.forEach((v, hh) => { if (v == null || pr[hh] == null) return; if (pr[hh] <= 0) { neg++; negE += v; if (S.curt) { const k = siteCal() && siteCal().curtRatio != null ? siteCal().curtRatio : 0; negE -= v * k; rev += v * k * pr[hh]; return; } } rev += v * pr[hh]; });
      const base = pr.avg != null ? pr.avg : pr.filter(x => x != null).reduce((s, x) => s + x, 0) / pr.filter(x => x != null).length;
      const Ep = S.curt ? E - negE : E;
      rows.push({ d, E: Ep, rev, cap: Ep ? rev / Ep : null, base, neg, negE });
    }
    const name = d => d === t0 ? 'Today' : 'Tomorrow';
    host.innerHTML = `<div style="overflow-x:auto"><table class="fuel-table"><thead><tr><th style="text-align:left">Day</th><th>Production MWh</th><th>Day-ahead base €/MWh</th><th>Capture price €/MWh</th><th translate="no">${TT('Revenu €', 'Revenue €')}</th><th>Hours ≤ 0 €</th><th>Output in those hours MWh</th></tr></thead><tbody>` +
      rows.map(r => r.none ? `<tr><td style="text-align:left">${name(r.d)}</td><td>${f1(r.E)}</td><td colspan="5" style="text-align:left;color:var(--tx3)">day-ahead prices not published yet (around 13:00 the day before)</td></tr>`
        : `<tr><td style="text-align:left">${name(r.d)}</td><td>${f1(r.E)}</td><td>${f2(r.base)}</td><td><b>${f2(r.cap)}</b></td><td>${f0(r.rev)}</td><td>${r.neg}</td><td>${f1(r.negE)}${r.negE > 0 ? (S.curt ? ' <span style="color:var(--tx3)">· curtailed</span>' : ' <span style="color:#ED6965">· curtail?</span>') : ''}</td></tr>`).join('') +
      `</tbody></table></div><div class="fuel-note">Zone ${S.zone} · forecast production × the hourly day-ahead price of the zone. Hours at zero or negative prices: output there is paid nothing or costs money, the hours to curtail under a contract that allows it.</div>`;
  }

  // ── the map of the site: Europe's outlines (data/geo/europe.json), the park as a dot; a click moves it ──
  let GEO = null;
  const MAP = { x0: -10.5, x1: 21, y0: 36, y1: 56.5, W: 520 };
  const mapK = Math.cos(47 * Math.PI / 180);
  const mapH = () => MAP.W * (MAP.y1 - MAP.y0) / ((MAP.x1 - MAP.x0) * mapK);
  function drawMap() {
    const host = $('fc-map'); if (!host) return;
    if (!GEO) { fetch(DATA_BASE + 'geo/europe.json').then(r => r.ok ? r.json() : null).then(j => { if (j) { GEO = j; drawMap(); } }).catch(() => {}); return; }
    const W = MAP.W, H = mapH(), sx = v => (v - MAP.x0) / (MAP.x1 - MAP.x0) * W, sy = v => H - (v - MAP.y0) / (MAP.y1 - MAP.y0) * H;
    const ring = r => 'M' + r.map(([a, b]) => sx(a).toFixed(1) + ',' + sy(b).toFixed(1)).join('L') + 'Z';
    const paths = GEO.features.map(f => { const P = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
      return `<path d="${P.map(p => ring(p[0])).join('')}" fill="${f.properties.iso === 'FR' ? 'var(--bg3)' : 'var(--bg2)'}" stroke="var(--text3)" stroke-width="0.7" stroke-opacity=".6"/>`; }).join('');
    const px = sx(+S.lon), py = sy(+S.lat);
    host.innerHTML = `<svg viewBox="0 0 ${W} ${H.toFixed(0)}" style="width:100%;height:auto;display:block;cursor:crosshair">${paths}` +
      `<circle cx="${px}" cy="${py}" r="13" fill="#14D3A933"/><circle cx="${px}" cy="${py}" r="5" fill="#14D3A9" stroke="#0B0F14" stroke-width="1.5"/></svg>`;
    const svg = host.querySelector('svg');
    svg.addEventListener('click', e => {
      const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W, y = (e.clientY - r.top) / r.height * H;
      S.lat = +(MAP.y0 + (H - y) / H * (MAP.y1 - MAP.y0)).toFixed(3); S.lon = +(MAP.x0 + x / W * (MAP.x1 - MAP.x0)).toFixed(3);
      const la = $('fc-lat'), lo = $('fc-lon'); if (la) la.value = S.lat; if (lo) lo.value = S.lon;
      drawMap(); run();
    });
  }
  // the park being priced, recalled at the top of the Price this park tab (its settings live in the first tab)
  function priceSite() {
    const el = $('fc-price-site'); if (!el || typeof _fuelKpi !== 'function') return;
    const fr = !window.PKI18n || PKI18n.lang !== 'en', T = (f, e) => fr ? f : e, n = (v, d) => (+v).toFixed(d).replace('.', fr ? ',' : '.');
    const c = siteCal();
    el.innerHTML = _fuelKpi(T('Parc', 'Park'), S.tech === 'wind' ? T('Éolien', 'Wind') : T('Solaire', 'Solar'), '', T('choisi dans Site et prévision', 'set in Site & forecast')) +
      _fuelKpi(T('Puissance', 'Capacity'), n(S.mw, 1), 'MW', S.inj ? T('injection limitée à ', 'injection capped at ') + n(S.inj, 1) + ' MW' : T('sans limite d’injection', 'no injection limit')) +
      _fuelKpi(T('Coordonnées', 'Coordinates'), n(S.lat, 2) + ', ' + n(S.lon, 2), '', T('zone de prix ', 'price zone ') + S.zone) +
      _fuelKpi(T('Calage', 'Calibration'), c ? T('oui', 'yes') : T('non', 'no'), '', c ? T('sur la production mesurée du site', 'on the site’s metered output') : T('modèle générique', 'generic model'));
  }
  function downloadCsv() {
    if (!S.csvRows || !S.csvRows.length) return;
    const fr = !window.PKI18n || PKI18n.lang !== 'en', sep = fr ? ';' : ',', n = v => v == null ? '' : fr ? (+v).toFixed(3).replace('.', ',') : (+v).toFixed(3);
    const head = fr ? ['heure (Europe/Paris)', 'prévision MW', 'P10 MW', 'P90 MW'] : ['hour (Europe/Paris)', 'forecast MW', 'P10 MW', 'P90 MW'];
    const txt = [head.join(sep)].concat(S.csvRows.map(r => [r[0], n(r[1]), n(r[2]), n(r[3])].join(sep))).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + txt], { type: 'text/csv;charset=utf-8' }));
    a.download = `forecast-${S.tech}-${(+S.lat).toFixed(2)}-${(+S.lon).toFixed(2)}-${S.mw}MW.csv`;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
  }
  function wire() {
    const page = $('page-fcst'); if (!page || page.dataset.wired) return; page.dataset.wired = '1';
    // the units beside the fields in the reader's language (kWc and /an in French, kWp and /yr in English)
    { const em = $('fc-p50') && $('fc-p50').parentNode.querySelector('em'); if (em) { em.setAttribute('translate', 'no'); em.textContent = TT('kWh/kWc/an', 'kWh/kWp/yr'); } }
    const ids = { 'fc-inj': 'inj', 'fc-p50': 'p50', 'fc-tech': 'tech', 'fc-lat': 'lat', 'fc-lon': 'lon', 'fc-mw': 'mw', 'fc-tilt': 'tilt', 'fc-az': 'az', 'fc-loss-s': 'lossS', 'fc-hub': 'hub', 'fc-cls': 'cls', 'fc-loss-w': 'lossW', 'fc-zone': 'zone' };
    // sane ranges: a value outside is brought back to the nearest limit, and said so
    const RANGE = { lat: [-90, 90, 'latitude'], lon: [-180, 180, 'longitude'], mw: [0.01, 5000, 'capacity (MW)'], tilt: [0, 90, 'tilt (°)'], az: [-180, 180, 'azimuth (°)'],
      lossS: [0, 60, 'losses (%)'], lossW: [0, 60, 'losses (%)'], hub: [20, 250, 'hub height (m)'], inj: [0, 5000, 'injection limit (MW)'], p50: [0, 3000, 'P50 (kWh/kWc)'] };
    Object.entries(ids).forEach(([id, k]) => { const e = $(id); if (!e) return; e.value = S[k]; e.addEventListener('change', () => {
      let v = e.type === 'number' ? (e.value === '' ? (k === 'inj' || k === 'p50' ? '' : S[k]) : +e.value) : e.value;
      const r = RANGE[k], note = $('fc-range-note');
      if (r && v !== '' && typeof v === 'number' && (v < r[0] || v > r[1] || !isFinite(v))) { const was = v; v = Math.min(r[1], Math.max(r[0], isFinite(v) ? v : r[0])); e.value = v; if (note) { note.textContent = `${r[2]} ${was} is outside ${r[0]}–${r[1]}: set to ${v}.`; note.hidden = false; setTimeout(() => { note.hidden = true; }, 6000); } }
      S[k] = v; vis(); run(); }); });
    [['fc-calfr', 'calFr'], ['fc-curt', 'curt']].forEach(([id, k]) => { const e = $(id); if (!e) return; e.checked = !!S[k]; e.addEventListener('change', () => { S[k] = e.checked; run(); }); });
    const cf = $('fc-calfile'); if (cf) cf.addEventListener('change', async () => { const f = cf.files[0]; cf.value = ''; if (f) await calibrate(f); });
    const hb = $('fc-hist-btn'); if (hb) hb.addEventListener('click', buildHistory); const up = $('fc-hist-p50'); if (up) { up.checked = S.useP50; up.addEventListener('change', () => { S.useP50 = up.checked; if (ERA_LAST) buildHistory(); }); } const hp = $('fc-hist-pptx'); if (hp) hp.addEventListener('click', parkSheet);
    const csvb = $('fc-csv'); if (csvb) csvb.addEventListener('click', downloadCsv);
    const sbt = $('fc-hist-send'); if (sbt) sbt.addEventListener('click', sendToPricer);
    const cr = $('fc-calreset'); if (cr) cr.addEventListener('click', () => { delete S.cal[siteKey()]; save(); calInfo(); run(); });
    const pasteBox = $('fc-paste');
    if (pasteBox) pasteBox.addEventListener('change', () => { const m = pasteBox.value.match(/(-?\d+(?:[.,]\d+)?)\s*[,; ]\s*(-?\d+(?:[.,]\d+)?)/); if (m) { S.lat = +m[1].replace(',', '.'); S.lon = +m[2].replace(',', '.'); $('fc-lat').value = S.lat; $('fc-lon').value = S.lon; pasteBox.value = ''; run(); } });
    // Solar / Wind tabs of the top bar: they drive the (hidden) technology selector
    const tt = $('fc-tech-tabs'), syncTabs = () => tt && tt.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === S.tech));
    if (tt) tt.addEventListener('click', e => { const b = e.target.closest('.tab-btn'); const t = $('fc-tech'); if (!b || !t || b.dataset.tab === S.tech) return; t.value = b.dataset.tab; t.dispatchEvent(new Event('change')); syncTabs(); });
    syncTabs();
    const sc = $('fc-scope'); if (sc) sc.addEventListener('change', () => { S.scope = sc.value; vis(); run(); });
    calFr().then(fleetOptions);
    vis(); calInfo(); run(); backtest(); drawMap();
    ['fc-lat', 'fc-lon'].forEach(id => { const e = $(id); if (e) e.addEventListener('change', () => setTimeout(drawMap, 0)); });
  }
  function calInfo() {
    const el = $('fc-calinfo'); if (!el) return;
    const c = siteCal();
    el.innerHTML = c ? `<b>Calibrated on this site:</b> ${c.n.toLocaleString('en-GB')} hours (${c.period}) · ${c.bins ? 'empirical power curve' : c.scale ? 'scale factor ' + c.scale.toFixed(3) : 'level kept (less than 9 months to fit it)'}${c.curtRatio != null ? ` · at prices ≤ 0 the site kept ${Math.round(c.curtRatio * 100)} % of its output (curtailment)` : ''}${c.shift && (c.shift.winter || c.shift.summer) ? ` · clock of the file corrected (${c.shift.winter >= 0 ? '+' : ''}${c.shift.winter} h winter, ${c.shift.summer >= 0 ? '+' : ''}${c.shift.summer} h summer)` : ''}. Tested on the last third, never used to fit: hourly error ${(c.nmae0 * 100).toFixed(1)} % of capacity before, <b>${(c.nmae1 * 100).toFixed(1)} %</b> after.`
      : 'Not calibrated on this site yet: load its metered output to adjust the model to it.';
  }

  // Calibration on the site's metered output (lessons of the backtest on real sites):
  //  · the clock of metered files is checked: the shift between the file and the forecast is found
  //    separately for summer and winter time (Enedis curves were 2 h behind in winter, 1 h in summer)
  //  · the fit uses only hours priced above 5 €/MWh, so the site's curtailment at negative prices
  //    does not bias it; that curtailment is learned apart (share of the output kept at prices ≤ 0)
  //  · a scale factor needs 9 months of data or more, else the monthly French correction stays
  //  · fitted on the first two thirds, tested on the last third, applied only if it beats the model
  const isDST = t => { const y = +t.slice(0, 4), m = +t.slice(5, 7), d = +t.slice(8, 10);
    const lastSun = mm => { const x = new Date(Date.UTC(y, mm, 0)); return x.getUTCDate() - x.getUTCDay(); };
    return (m > 3 && m < 10) || (m === 3 && d >= lastSun(3)) || (m === 10 && d < lastSun(10)); };
  const shiftKey = (t, h) => { const d = new Date(Date.UTC(+t.slice(0, 4), +t.slice(5, 7) - 1, +t.slice(8, 10), +t.slice(11, 13) + h)); return d.toISOString().slice(0, 13) + ':00'; };
  const corrOf = (a, b) => { const n = a.length; if (n < 50) return -1; const ma = a.reduce((s, x) => s + x, 0) / n, mb = b.reduce((s, x) => s + x, 0) / n;
    let sab = 0, saa = 0, sbb = 0; for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; sab += x * y; saa += x * x; sbb += y * y; } return saa && sbb ? sab / Math.sqrt(saa * sbb) : -1; };
  async function frPrices(years) {
    const P = {};
    for (const y of years) { try { const r = await fetch(DATA_BASE + 'history/fr_prices/' + y + '.json'); if (r.ok) Object.assign(P, (await r.json()).days || {}); } catch (_) {} }
    return t => { const a = P[t.slice(0, 10)]; if (!a) return null; const k = a.length / 24, h = +t.slice(11, 13); const v = a.slice(h * k, h * k + k).filter(x => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
  }
  async function calibrate(file) {
    const el = $('fc-calinfo'); if (el) el.textContent = 'Reading the file…';
    try {
      if (!window.PKLoadCurve && window.PKLazy) await PKLazy.load('carbonfoot');   // the reader of Tools › Carbon footprint (js/pk-lazy.js)
      if (!window.PKLoadCurve) throw new Error('reader not loaded');
      const cv = window.PKLoadCurve.build(await window.PKLoadCurve.readFile(file));
      const act = new Map();   // file label 'YYYY-MM-DDTHH:00' → MW (hourly average)
      LAST_ACT = { key: siteKey(), act };
      [...cv.slots.keys()].sort().forEach(d => { const e = cv.slots.get(d); for (let hh = 0; hh < 24; hh++) { let s = 0, k = 0; for (let q4 = 0; q4 < 4; q4++) { const v = e[hh * 4 + q4]; if (v != null) { s += v; k++; } } if (k) act.set(`${d}T${String(hh).padStart(2, '0')}:00`, s * 4 / k / 1000); } });
      const days = [...cv.slots.keys()].sort(); if (days.length < 30) throw new Error('at least 30 days of output are needed');
      const d0 = days[0] < '2022-01-01' ? '2022-01-01' : days[0], d1 = days[days.length - 1];
      if (el) el.textContent = `Fetching the forecast archive ${d0} → ${d1}…`;
      const v = S.tech === 'solar' ? `global_tilted_irradiance,temperature_2m&tilt=${S.tilt}&azimuth=${S.az}` : 'wind_speed_80m,wind_speed_100m,wind_speed_120m,wind_speed_180m';
      const [Hj, C, price] = await Promise.all([
        getJSON(`https://historical-forecast-api.open-meteo.com/v1/forecast?latitude=${S.lat}&longitude=${S.lon}&timezone=Europe%2FParis&wind_speed_unit=ms&start_date=${d0}&end_date=${d1}&hourly=${v}`),
        calFr(), S.zone === 'FR' ? frPrices([...new Set(days.map(d => d.slice(0, 4)))]) : Promise.resolve(() => null)]);
      const H = Hj.hourly;
      const keep = S.cal[siteKey()]; delete S.cal[siteKey()];   // the raw model, without any earlier calibration
      const X = new Map();
      H.time.forEach((t, i) => { const x = S.tech === 'solar' ? (H.global_tilted_irradiance[i] == null ? null : solarMW(H.global_tilted_irradiance[i], H.temperature_2m[i])) : windMW(hubWind(H, i));
        if (x != null) X.set(t, { x, ws: S.tech === 'wind' ? hubWind(H, i) : null }); });
      if (keep) S.cal[siteKey()] = keep;
      // the clock of the file: best shift (−3 … +3 h) for summer time and for winter time apart
      const shift = {};
      for (const dst of [true, false]) {
        let best = 0, bc = -2;
        for (let h = -3; h <= 3; h++) {
          const a = [], b = [];
          act.forEach((y, t) => { if (isDST(t) !== dst) return; const m = X.get(shiftKey(t, h)); if (m && (m.x > 0 || y > 0)) { a.push(y); b.push(m.x); } });
          const c = corrOf(a, b); if (c > bc + 0.005) { bc = c; best = h; }
        }
        shift[dst ? 'summer' : 'winter'] = best;
      }
      const fr = C && C.solar_month, frc = t => S.tech === 'solar' && fr ? (fr[String(+t.slice(5, 7))] || 1) : 1;
      const rows = [];
      act.forEach((y, t) => { const tm = shiftKey(t, shift[isDST(t) ? 'summer' : 'winter']); const m = X.get(tm); if (m) rows.push({ t: tm, y, x: m.x, ws: m.ws, p: price(tm) }); });
      rows.sort((a, b) => a.t < b.t ? -1 : 1);
      if (rows.length < 500) throw new Error('too few hours match the forecast archive');
      const cut = Math.floor(rows.length * 2 / 3), tr = rows.slice(0, cut), te = rows.slice(cut);
      const span = (Date.parse(tr[tr.length - 1].t.slice(0, 10)) - Date.parse(tr[0].t.slice(0, 10))) / 864e5;
      const err = (arr, f) => arr.reduce((s, r) => s + Math.abs(f(r) - r.y), 0) / arr.length / S.mw;
      const daylight = r => S.tech !== 'solar' || r.x > 0 || r.y > 0;
      const free = r => r.p == null || r.p > 5, neg = r => r.p != null && r.p <= 0;
      const trF = tr.filter(r => daylight(r) && free(r)), teD = te.filter(daylight);
      const base = r => Math.min(S.mw, r.x * frc(r.t));   // what the tool shows without calibration
      let scale = null;
      if (span >= 270) scale = trF.reduce((s, r) => s + r.y, 0) / Math.max(1e-9, trF.reduce((s, r) => s + r.x, 0));
      let fitU = r => scale ? Math.min(S.mw, r.x * scale) : base(r), bins = null;
      if (S.tech === 'wind' && trF.length >= 1500) {
        const sum = [], cnt = []; trF.forEach(r => { const b = Math.min(59, Math.floor(r.ws * 2)); sum[b] = (sum[b] || 0) + r.y / S.mw; cnt[b] = (cnt[b] || 0) + 1; });
        const bb = Array.from({ length: 60 }, (_, b) => cnt[b] >= 10 ? sum[b] / cnt[b] : null);
        for (let b = 1; b < 40; b++) if (bb[b] != null && bb[b - 1] != null && bb[b] < bb[b - 1]) bb[b] = bb[b - 1];
        const at = w => { let k = Math.min(59, Math.floor(w * 2)); while (k > 0 && bb[k] == null) k--; return bb[k] == null ? 0 : bb[k]; };
        const fb = r => S.mw * at(r.ws), teF = te.filter(free);
        if (err(teF, fb) < err(teF, fitU)) { bins = bb; fitU = fb; scale = null; }
      }
      const trN = tr.filter(r => neg(r) && daylight(r));
      const curtRatio = trN.length >= 30 ? Math.min(1, trN.reduce((s, r) => s + r.y, 0) / Math.max(1e-9, trN.reduce((s, r) => s + fitU(r), 0))) : null;
      const fit = r => neg(r) && curtRatio != null ? fitU(r) * curtRatio : fitU(r);
      const cal = { n: rows.length, period: `${rows[0].t.slice(0, 10)} → ${rows[rows.length - 1].t.slice(0, 10)}`, shift, curtRatio, span: Math.round(span) };
      if (bins) cal.bins = bins; else if (scale) cal.scale = scale;
      cal.nmae0 = err(teD, base); cal.nmae1 = err(teD, fit);
      try { perfCheck(rows, r => daylight(r) && free(r), cal.nmae1 < cal.nmae0 ? fit : base); } catch (e) { console.warn('[fcst] perf', e); }
      if (!(cal.nmae1 < cal.nmae0)) { if (el) el.innerHTML = `Calibration not applied: on the test third it does not beat the model (${(cal.nmae0 * 100).toFixed(1)} % → ${(cal.nmae1 * 100).toFixed(1)} % of capacity). Clock of the file: ${shift.winter >= 0 ? '+' : ''}${shift.winter} h in winter, ${shift.summer >= 0 ? '+' : ''}${shift.summer} h in summer. Check the technology, the coordinates and the capacity entered.`; return; }
      S.cal[siteKey()] = cal; save(); calInfo(); run();
    } catch (e) { if (el) el.textContent = 'Calibration failed: ' + e.message; }
  }

  // ── Performance check: the park against what the weather allowed, week by week; days it stopped ──
  //   ratio = metered output ÷ modelled output on hours priced above 5 €/MWh (no curtailment); a week below the
  //   usual ratio by more than 15 % (or 2.5 robust deviations) is flagged; a day is "stopped" when the model
  //   expected a real output and the park gave less than 5 % of it
  function perfCheck(rows, use, model) {
    const host = $('fc-perf'); if (!host) return;
    const wk = {}, dy = {};
    const monday = t => { const d = new Date(t.slice(0, 10) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); };
    rows.forEach(r => { if (!use(r)) return; const m = model(r), w = monday(r.t), d = r.t.slice(0, 10);
      const a = wk[w] || (wk[w] = [0, 0]); a[0] += r.y; a[1] += m; const b = dy[d] || (dy[d] = [0, 0]); b[0] += r.y; b[1] += m; });
    const W = Object.keys(wk).sort().filter(w => wk[w][1] > 0.02 * S.mw * 24);
    if (W.length < 8) { host.innerHTML = ''; return; }
    const R = W.map(w => wk[w][0] / wk[w][1]), srt = R.slice().sort((a, b) => a - b), med = srt[Math.floor(srt.length / 2)];
    const mad = R.map(x => Math.abs(x - med)).sort((a, b) => a - b)[Math.floor(R.length / 2)] * 1.4826;
    // usual ratio of the same calendar month when it has 3 weeks or more (the model is weaker in winter: low sun, fog, snow)
    const byM = {}; W.forEach((w, i) => (byM[w.slice(5, 7)] = byM[w.slice(5, 7)] || []).push(R[i]));
    const usual = w => { const a = byM[w.slice(5, 7)]; if (!a || a.length < 3) return med; const b = a.slice().sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
    const limW = w => Math.min(usual(w) * 0.85, usual(w) - 2.5 * mad), lim = Math.min(med * 0.85, med - 2.5 * mad);
    const flags = W.map((w, i) => R[i] < limW(w) ? { w, r: R[i] / usual(w), lost: (wk[w][1] * usual(w) - wk[w][0]) } : null).filter(Boolean);
    const typDay = Object.values(dy).map(x => x[1]).sort((a, b) => a - b)[Math.floor(Object.keys(dy).length / 2)] || 0;
    const stops = Object.keys(dy).sort().filter(d => dy[d][1] > 0.3 * typDay && dy[d][0] < 0.05 * dy[d][1]);
    const lostTot = flags.reduce((s, x) => s + x.lost, 0) + stops.reduce((s, d) => s + dy[d][1] * usual(d) - dy[d][0], 0);
    const totE = W.reduce((s, w) => s + wk[w][0], 0);
    host.innerHTML = `<div class="chart-container fuel-card" style="margin-top:10px"><div class="fuel-card-head"><div><div class="table-title">Performance check · the park against its weather</div><div class="fuel-card-sub">Metered ÷ modelled output each week, hours priced above 5 €/MWh (no curtailment) · usual ratio ${med.toFixed(2)} (by month when known), alert 15 % below it</div></div><span class="source-badge">Your file · Open-Meteo</span></div>
      <div style="position:relative;height:220px"><canvas id="fc-perf-c" style="width:100%;height:220px"></canvas></div>
      <div class="fuel-note">${flags.length || stops.length ? `<b>${flags.length} week${flags.length === 1 ? '' : 's'} under the usual level</b>${flags.length ? ' (' + flags.slice(-6).map(x => x.w + ' ' + Math.round((x.r - 1) * 100) + ' %').join(', ') + (flags.length > 6 ? '…' : '') + ')' : ''} and <b>${stops.length} day${stops.length === 1 ? '' : 's'} stopped</b> while the weather allowed output${stops.length ? ' (' + stops.slice(-6).join(', ') + (stops.length > 6 ? '…' : '') + ')' : ''}: about <b>${(lostTot).toLocaleString('en-GB', { maximumFractionDigits: 0 })} MWh</b> not produced, ${(lostTot / Math.max(1e-9, totE) * 100).toFixed(1)} % of the output over the period. Worth checking with the operator: outages, inverter faults, grid works, soiling, shading.` : 'No week below the usual level and no stopped day: the park produced what its weather allowed.'} The model is the forecast archive of the place, so a week with poor forecasts can also look low; a flag that repeats or a stopped day is the signal.</div></div>`;
    _fuelChart('fc-perf-c', { type: 'bar', data: { labels: W, datasets: [
      { label: 'Metered ÷ modelled', data: R.map(x => +x.toFixed(3)), backgroundColor: R.map((x, i) => x < limW(W[i]) ? 'rgba(237,105,101,.75)' : 'rgba(127,200,248,.5)'), borderRadius: 2 },
      { type: 'line', label: 'Usual for the month', data: W.map(w => +usual(w).toFixed(3)), borderColor: '#E6EDF3', borderDash: [5, 4], borderWidth: 1.2, pointRadius: 0 },
      { type: 'line', label: 'Alert', data: W.map(w => +limW(w).toFixed(3)), borderColor: '#ED6965', borderDash: [3, 3], borderWidth: 1.2, pointRadius: 0 }] },
      options: _fuelOpts({ scales: { x: _fuelXAxis(), y: _fuelAxis('ratio', { beginAtZero: true }) } }) }, 'park-performance');
  }
  function vis() {
    document.querySelectorAll('#page-fcst .fc-solar').forEach(e => { e.hidden = S.tech !== 'solar'; });
    document.querySelectorAll('#page-fcst .fc-wind').forEach(e => { e.hidden = S.tech !== 'wind'; });
    // regional fleet: the settings of a single park do not apply
    const fleet = S.scope !== 'site';
    if (fleet) document.querySelectorAll('#page-fcst .fc-site').forEach(e => { e.hidden = true; });
    else document.querySelectorAll('#page-fcst .fc-site').forEach(e => { if (!e.classList.contains('fc-solar') && !e.classList.contains('fc-wind')) e.hidden = false; });
    if (CAL) CAL.then(fleetOptions);
    if (fleet) { const m = $('fc-method'); if (m) m.innerHTML = TT(`Parc régional : prévision Open-Meteo (meilleur modèle) en 9 points de la région, modèle générique (solaire : plan incliné à 30° plein sud ; éolien : courbe de classe moyenne à 120 m), puis la correction apprise chaque semaine sur la production régionale de RTE (solaire : réel ÷ modèle par mois × heure ; éolien : facteur de charge réel par tranche de 0,5 m/s du vent moyen prévu), les mois récents pesant plus (demi-vie 6 mois) ; × la puissance installée de la région (RTE, temps réel). Les réglages d’un parc (coordonnées, puissance, calage) ne s’appliquent pas.`,
      `Regional fleet: Open-Meteo forecast (best model) at 9 points of the region, generic model (solar: 30° south-facing plane; wind: medium-class curve at 120 m), then the correction relearnt every week on RTE's regional output (solar: actual ÷ model by month × hour; wind: actual load factor by 0.5 m/s bin of the mean forecast wind), recent months weighing more (half-life 6 months); × the region's installed capacity (RTE, real time). A park's settings (coordinates, capacity, calibration) do not apply.`); return; }
    const m = $('fc-method'); if (m) m.innerHTML = S.tech === 'solar'
      ? `Irradiance on the panel plane (tilt ${S.tilt}°, azimuth ${S.az}°, 0 = south, −90 = east, 90 = west) from Open-Meteo, converted with the cell temperature (NOCT 45 °C, −0.4 % per °C above 25 °C), minus ${S.lossS} % losses (inverter, cabling, soiling), capped at the capacity. Band: spread of the 31 members of the GFS ensemble (10th to 90th percentile around their median), centred on the forecast.`
      : `Wind at ${S.hub} m interpolated between the 80, 120 and 180 m levels of Open-Meteo, through a generic power curve, ${CLS_T[S.cls]}, cut-out at 25 m/s, minus ${S.lossW} % losses (wake, availability, electrical). Band: spread of the 31 members of the GFS ensemble (100 m wind, 0.14 shear to hub height), centred on the forecast.`;
  }
  // ── Backtest on real data (scripts/fcst_backtest.py) ──
  const STEP = { v0: 'Tool', v1: 'Grid', v2: '+ bias', v3: '+ shape', v3h: 'Fleet mode', v4: '+ MOS', v5: '+ price', v6: '+ models' };
  async function backtest() {
    const host = $('fc-bt'); if (!host || host.dataset.done) return;
    let j; try { const r = await fetch(DATA_BASE + 'history/fcst_backtest.json'); j = r.ok ? await r.json() : null; } catch (_) { j = null; }
    if (!j) { host.innerHTML = '<div class="fuel-note">Backtest not available.</div>'; return; }
    host.dataset.done = '1';
    const keys = Object.keys(j.results), vs = Object.keys(STEP);
    host.innerHTML = `<div style="overflow-x:auto"><table class="fuel-table"><thead><tr><th style="text-align:left">Regional fleet tested</th>${vs.map(v => `<th>${STEP[v]}</th>`).join('')}</tr></thead><tbody>` +
      keys.map(k => { const [t, reg] = k.split('|'), r = j.results[k], best = Math.min(...vs.map(v => r[v] ? r[v].nmae : 9));
        return `<tr><td style="text-align:left">${t === 'solar' ? TT('Solaire', 'Solar') : TT('Éolien', 'Wind')} · ${reg}</td>${vs.map(v => r[v] ? `<td${r[v].nmae === best ? ' style="font-weight:700;color:var(--acc)"' : ''}>${(r[v].nmae * 100).toFixed(1)}</td>` : '<td>–</td>').join('')}</tr>`; }).join('') +
      `</tbody></table></div><div class="fuel-note">${TT(`Étapes, chacune s’ajoutant à la précédente : Outil = la première version en un point · Grille = moyenne sur 9 points de la région · + biais = facteur d’échelle mensuel · + forme = correction solaire par mois × heure, courbe de puissance empirique pour l’éolien · + MOS = régression sur plusieurs variables de prévision · + prix = écrêtement aux prix day-ahead ≤ 0 · + modèles = Météo-France, ICON et GFS à côté du meilleur modèle, les mois récents pesant plus. Erreur horaire en % de la capacité installée (solaire : heures de jour), ${j.period[0]} → ${j.period[1]}, chaque mois prévu avec la prévision émise la veille et des corrections apprises seulement sur les mois précédents. L’outil pour un site seul utilise les étapes qui se transposent à un site : plusieurs modèles météo, la correction solaire mensuelle française, l’écrêtement aux prix négatifs et le calage sur la production du site.`,
        `Steps, each adding to the previous one: Tool = the first version at one point · Grid = averaged over 9 points of the region · + bias = monthly scale factor · + shape = solar correction by month × hour, wind empirical power curve · + MOS = regression on several forecast variables · + price = curtailment at day-ahead prices ≤ 0 · + models = Météo-France, ICON and GFS next to the best model, recent months weighing more. Hourly error in % of installed capacity (solar: daylight hours), ${j.period[0]} → ${j.period[1]}, each month predicted with the forecast issued the day before and corrections learned only on the months before it. The tool for a single site uses the steps that carry over to one site: several weather models, the monthly French solar correction, curtailment at negative prices, and the calibration on the site’s own output.`)}</div>${'<div class="fuel-note">' + TT('Mode parc régional (choix « Prévision » en haut de page) : la grille, puis la forme apprise (solaire mois × heure, courbe de puissance éolienne) réapprise chaque semaine jusqu’à la veille, les mois récents pesant plus (demi-vie 6 mois).', 'Fleet mode (the « Forecast » choice at the top): the grid, then the learnt shape (solar month × hour, wind power curve) relearnt every week up to yesterday, recent months weighing more (half-life 6 months).') + '</div>'}`;
    const draw = (cid, key, col) => { const a = j.samples[key]; if (!a || !a.length) return;
      const L = a.map(r => r[0].slice(11, 13) === '00' ? new Date(r[0].slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', timeZone: 'UTC' }) : r[0].slice(11, 16));
      _fuelChart(cid, { type: 'line', data: { labels: L, datasets: [
        { label: 'Actual (RTE)', data: a.map(r => r[1] * 100), borderColor: '#E6EDF3', borderWidth: 2, pointRadius: 0, fill: false },
        { label: 'Tool, first version', data: a.map(r => r[2] == null ? null : r[2] * 100), borderColor: 'rgba(122,147,171,.8)', borderDash: [4, 3], borderWidth: 1.3, pointRadius: 0, fill: false },
        { label: 'Best version (v6)', data: a.map(r => r[3] == null ? null : r[3] * 100), borderColor: col, borderWidth: 2, pointRadius: 0, fill: false },
      ] }, options: _fuelOpts({ plugins: { legend: { display: true, position: 'bottom', labels: { color: C_TX2, font: { size: 10 }, boxWidth: 10, padding: 8 } } },
        scales: { x: Object.assign(_fuelXAxis(), { ticks: { color: C_TX3, font: { size: 10 }, autoSkip: false, maxRotation: 0, callback: (v, i) => /^[A-Z]/.test(L[i]) ? L[i] : '' } }), y: _fuelAxis('load factor, %', { beginAtZero: true }) } }) }, cid); };
    nationalBlock();
    draw('fc-bt-solar', 'solar|Occitanie|summer', '#FBBF24');
    draw('fc-bt-wind', 'wind|Hauts-de-France|winter', '#14D3A9');
  }
  // France as a whole: our model vs the TSO day-ahead forecast published on ENTSO-E (scripts/fcst_national.py)
  async function nationalBlock() {
    const host = $('fc-nat'); if (!host) return;
    let j; try { const r = await fetch(DATA_BASE + 'history/fcst_national.json'); j = r.ok ? await r.json() : null; } catch (_) { j = null; }
    if (!j) { host.innerHTML = ''; return; }
    const N = { ent: 'ENTSO-E (TSO day-ahead)', n0: 'Ours · generic', n1: 'Ours · + monthly level', n2: 'Ours · full (regression, price, several models)', n3: 'Ours · + learned weights of regions and models', mix: 'Average of ENTSO-E and ours', stack: 'PowerKlock combined (ours with ENTSO-E as an input) · shown live' };
    const R = j.results, pc = v => (v * 100).toFixed(2);
    host.innerHTML = `<div style="overflow-x:auto"><table class="fuel-table"><thead><tr><th style="text-align:left">Forecast issued the day before</th><th>Solar · hourly error</th><th>Solar · bias</th><th>Wind · hourly error</th><th>Wind · bias</th></tr></thead><tbody>` +
      Object.keys(N).filter(k => R.solar[k] && R.wind[k]).map(k => { const b = ['solar', 'wind'].map(t => Math.min(...Object.keys(N).filter(x => R[t][x]).map(x => R[t][x].nmae)));
        return `<tr><td style="text-align:left">${N[k]}</td>${['solar', 'wind'].map((t, i) => `<td${R[t][k].nmae === b[i] ? ' style="font-weight:700;color:var(--acc)"' : ''}>${pc(R[t][k].nmae)} %</td><td>${R[t][k].bias >= 0 ? '+' : ''}${pc(R[t][k].bias)}</td>`).join('')}</tr>`; }).join('') +
      `</tbody></table></div><div class="fuel-note">${TT(`France, ${j.period[0]} → ${j.period[1]} : erreur sur la production nationale solaire et éolienne en % de la capacité installée (solaire : heures de jour), chaque mois prévu avec des corrections apprises seulement sur les mois précédents. Production réelle : RTE éCO2mix. La nôtre : un point par région pondéré par sa capacité installée, parcs en mer à part.`,
        `France, ${j.period[0]} → ${j.period[1]}: error of the national solar and wind output in % of installed capacity (solar: daylight hours), each month predicted with corrections learned only on the months before. Actual output: RTE éCO2mix. Ours: one point per region weighted by its installed capacity, offshore farms apart.`)}</div>`;
    const draw = (cid, t) => { const m = j.monthly[t]; if (!m) return; const L = Object.keys(m);
      _fuelChart(cid, { type: 'line', data: { labels: L, datasets: [
        { label: 'ENTSO-E', data: L.map(k => m[k].ent), borderColor: 'rgba(122,147,171,.9)', borderWidth: 1.6, pointRadius: 2, fill: false },
        { label: 'Ours', data: L.map(k => m[k].n2), borderColor: t === 'solar' ? '#FBBF24' : '#14D3A9', borderWidth: 2, pointRadius: 2, fill: false },
        { label: 'Average of both', data: L.map(k => m[k].mix), borderColor: '#5FA8D3', borderDash: [5, 4], borderWidth: 1.6, pointRadius: 0, fill: false },
        ...(L.some(k => m[k].stack != null) ? [{ label: 'PowerKlock combined', data: L.map(k => m[k].stack), borderColor: '#E6EDF3', borderWidth: 2, pointRadius: 0, fill: false }] : []),
      ] }, options: _fuelOpts({ plugins: { legend: { display: true, position: 'bottom', labels: { color: C_TX2, font: { size: 10 }, boxWidth: 10, padding: 8 } } }, scales: { x: _fuelXAxis(), y: _fuelAxis('hourly error, % of capacity', { beginAtZero: true }) } }) }, cid); };
    draw('fc-nat-solar', 'solar'); draw('fc-nat-wind', 'wind');
  }
  document.addEventListener('pk-view', () => {});

  window.addEventListener('load', () => setTimeout(() => {
    PK.onPage('fcst', wire);
    if (document.querySelector('#page-fcst.active')) wire();
  }, 0));
  // ════════════════════════════════════════════════════════════════
  // PRICE A PARK — its synthetic history, with or without its own data
  //   1  weather of every hour 2005 → last year at the park: ERA5 reanalysis
  //   2  the tool's physical model (panels, injection limit, power curve)
  //   3  prior correction learned on the real output of the park's region
  //      (RTE vs ERA5, month by month, 2020 → 2025: data/history/era5_calib.json)
  //   4  the park's own evidence, pooled with the prior (empirical Bayes):
  //      metered output → level fitted on the same hours (priced > 5 €/MWh),
  //      weight n days ÷ (n + 180); else the P50 entered sets the level
  //   5  every weather year is a scenario: P50 / P90 of the yearly output from
  //      21 years, model uncertainty added (spread of the regional factor)
  //   6  priced on the real hourly day-ahead price of the same hour (2016 →):
  //      capture rate and output at prices ≤ 0 year by year, the real link
  //      between weather and price kept; then sent to the PPA pricer
  // ════════════════════════════════════════════════════════════════
  const Y_FROM = 2005;
  async function regionOf(lat, lon) {
    try { const r = await fetch(`https://geo.api.gouv.fr/communes?lat=${lat}&lon=${lon}&fields=nom,codeRegion&format=json`); const j = r.ok ? await r.json() : []; return j[0] || null; } catch (_) { return null; }
  }
  async function buildHistory() {
    const host = $('fc-hist'), st = $('fc-hist-status'); if (!host) return;
    const yEnd = new Date().getUTCFullYear() - 1;
    if (st) st.textContent = `Fetching ${yEnd - Y_FROM + 1} years of hourly weather at the park (ERA5)…`;
    try {
      const v = S.tech === 'solar' ? `global_tilted_irradiance,temperature_2m&tilt=${S.tilt}&azimuth=${S.az}` : 'wind_speed_100m';
      const [A, EC, com, prY] = await Promise.all([
        getJSON(`https://archive-api.open-meteo.com/v1/archive?latitude=${S.lat}&longitude=${S.lon}&timezone=Europe%2FParis&wind_speed_unit=ms&models=era5&start_date=${Y_FROM}-01-01&end_date=${yEnd}-12-31&hourly=${v}`),
        ERA || (ERA = fetch(DATA_BASE + 'history/era5_calib.json').then(r => r.ok ? r.json() : null).catch(() => null)),
        regionOf(S.lat, S.lon),
        S.zone === 'FR' ? frPrices(Array.from({ length: yEnd - 2016 + 1 }, (_, i) => 2016 + i)) : Promise.resolve(() => null)]);
      price = prY;
      const H = A.hourly;
      // 1–2 raw model, MW
      const raw = H.time.map((t, i) => S.tech === 'solar' ? solarMW(H.global_tilted_irradiance[i], H.temperature_2m[i]) : (H.wind_speed_100m[i] == null ? null : windMW(H.wind_speed_100m[i] * Math.pow(S.hub / 100, 0.14))));
      // 3 prior: regional monthly factor (national when the region is unknown)
      const regName = com && EC ? Object.keys(EC.codes || {}).find(r => EC.codes[r] === com.codeRegion) : null;
      const fac = EC ? ((regName && EC[S.tech][regName]) || EC.national[S.tech]) : null;
      const sdModel = EC && regName && EC.stability[S.tech] && EC.stability[S.tech][regName] ? EC.stability[S.tech][regName].sd : 0.05;
      const capOut = S.inj !== '' && +S.inj > 0 ? Math.min(S.mw, +S.inj) : S.mw;
      let P = raw.map((x, i) => x == null ? null : Math.min(capOut, x * (fac ? fac[String(+H.time[i].slice(5, 7))] || 1 : 1)));
      // 4 the park's evidence. Prior level of a single solar park: 0.887 of its region's fleet in the same weather
      //   (four metered parks, 2024–2026: 0.881–0.892; left out one at a time, the value of the second year came within
      //   −4.8 … +3.3 %, against +7.5 … +16.4 % at the fleet level and −12.5 … −22 % on the annex P50s)
      const PRIOR = S.tech === 'solar' ? 0.887 : 1;
      let level = PRIOR, how = (regName ? `prior: real output of ${regName} vs the same simulation (RTE, 2020–2025)` : 'prior: national factor') + (S.tech === 'solar' ? ', × 0.887 for a single park (four metered parks)' : ''), wSite = 0;
      const sc = siteCal();
      const p50Level = () => { const yrs = new Set(H.time.map(t => t.slice(0, 4))).size, e = P.reduce((s, x) => s + (x || 0), 0) / yrs / S.mw; return e > 0 ? +S.p50 / e : null; };
      if (LAST_ACT && LAST_ACT.key === siteKey() && sc) {
        const idx = new Map(H.time.map((t, i) => [t, i]));
        let sy = 0, sp = 0; const days = new Set();
        LAST_ACT.act.forEach((y, t) => { const tm = shiftKey(t, (sc.shift || {})[isDST(t) ? 'summer' : 'winter'] || 0); const i = idx.get(tm); if (i == null || P[i] == null) return;
          const p = price(tm); if (p != null && p <= 5) return; if (S.tech === 'solar' && P[i] <= 0 && y <= 0) return; sy += y; sp += P[i]; days.add(tm.slice(0, 10)); });
        if (sp > 0 && days.size >= 30) { const site = sy / sp; wSite = days.size / (days.size + 180); level = wSite * site + (1 - wSite) * PRIOR; how = `park’s metered output (${days.size} days, weight ${Math.round(wSite * 100)} %) pooled with the prior`; }
      } else if (S.tech === 'solar' && S.p50 !== '' && +S.p50 > 0) {
        const l = p50Level();
        if (l && S.useP50) { level = l; how = `level set on the P50 entered (${S.p50} kWh/kWc), regional prior for the shape`; }
        else if (l) how += ` · the P50 entered (${S.p50} kWh/kWc) would give ${Math.round((l / PRIOR - 1) * 100)} % (not used: the annex P50s of four metered parks were 8–17 % below their real output; tick “level from the P50” to use it)`;
      }
      if (level !== 1) P = P.map(x => x == null ? null : Math.min(capOut, x * level));
      // 5 yearly output, P50 / P90
      const Y = {}; H.time.forEach((t, i) => { if (P[i] == null) return; const y = t.slice(0, 4); Y[y] = (Y[y] || 0) + P[i]; });
      const ys = Object.keys(Y).sort(), E = ys.map(y => Y[y]);
      const mean = E.reduce((a, b) => a + b, 0) / E.length, sdW = Math.sqrt(E.reduce((a, b) => a + (b - mean) ** 2, 0) / (E.length - 1));
      const sdTot = Math.sqrt(sdW ** 2 + (mean * sdModel * (1 - wSite)) ** 2);
      const p90 = mean - 1.2816 * sdTot, p50 = mean;
      // 6 capture rate year by year on the real day-ahead prices
      //   at prices ≤ 0 the park keeps only part of its output: the share learned on its metered data, else 35 %
      //   (two metered parks, 2024–2026: 31–46 %; counting every hour produced put the capture rate 19–25 points too low)
      const kNeg = sc && sc.curtRatio != null ? sc.curtRatio : 0.35, kHow = sc && sc.curtRatio != null ? 'learned on the park' : 'typical of French parks';
      const cap = {};
      H.time.forEach((t, i) => { if (P[i] == null || +t.slice(0, 4) < 2016) return; const p = price(t); if (p == null) return; const y = t.slice(0, 4);
        const o = cap[y] || (cap[y] = { e: 0, v: 0, b: 0, n: 0, neg: 0 }); const x = p <= 0 ? P[i] * kNeg : P[i]; o.e += x; o.v += x * p; o.b += p; o.n++; if (p <= 0) o.neg += P[i]; });
      const capY = Object.keys(cap).sort().filter(y => cap[y].n > 8000);
      const series = { time: H.time, P };
      ERA_LAST = { series, ys, E, p50, p90, how, regName, capY, cap, sdTot };
      // render
      const f = v => (v / 1000).toLocaleString('en-GB', { maximumFractionDigits: 2 });
      // every card compares (owner, decision D3): the P50 against the last weather year, the P90 against the P50, the
      // capture rate and the output at prices ≤ 0 of the last year against the year before
      const frL = !window.PKI18n || PKI18n.lang !== 'en', sgn = (v, u, f2, e2, d = 1) => v == null || !isFinite(v) ? '' : `<span>${Math.abs(v) < 0.5 * Math.pow(10, -d) ? '= 0' : (v > 0 ? '+' : '−') + Math.abs(v).toFixed(d)} ${u} vs ${frL ? f2 : e2} · </span>`;
      const rate = y => cap[y].v / cap[y].e / (cap[y].b / cap[y].n), negSh = y => cap[y].neg / Y[y] * 100;
      const yL = capY[capY.length - 1], yP = capY[capY.length - 2], r3 = capY.length ? capY.slice(-3).reduce((s, y) => s + rate(y), 0) / Math.min(3, capY.length) * 100 : null;
      const eL = E[E.length - 1], yW = ys[ys.length - 1];
      host.innerHTML = `<div class="kpi-strip fuel-kpis" style="grid-template-columns:repeat(4,1fr);margin-bottom:10px">${[
        _fuelKpi('P50 yearly output', f(p50), 'GWh', (eL ? sgn((p50 / eL - 1) * 100, '%', `année météo ${yW} (${f(eL)} GWh)`, `weather year ${yW} (${f(eL)} GWh)`) : '') + `${Math.round(p50 / S.mw)} kWh/kWc · ${ys.length} weather years`, null, 'up'),
        _fuelKpi('P90 yearly output', f(p90), 'GWh', sgn((p90 / p50 - 1) * 100, '%', 'P50', 'P50') + 'weather + model uncertainty', null, 'up'),
        _fuelKpi('Capture rate, last 3 years', r3 == null ? '–' : r3.toFixed(1), '%', (yP ? sgn((rate(yL) - rate(yP)) * 100, 'pts', `${yP} (en ${yL})`, `${yP} (in ${yL})`) : '') + 'on the real day-ahead price of each hour', null, 'up'),
        _fuelKpi('Output at prices ≤ 0, last year', capY.length ? negSh(yL).toFixed(1) : '–', '%', (yP ? sgn(negSh(yL) - negSh(yP), 'pts', `${yP} (${negSh(yP).toFixed(1)} %)`, `${yP} (${negSh(yP).toFixed(1)} %)`) : '') + `${Math.round(kNeg * 100)} % of it kept (${kHow})`, null, 'down')].join('')}</div>
        <div class="fuel-grid-2"><div class="chart-container fuel-card"><div class="fuel-card-head"><div><div class="table-title">Yearly output, ${ys[0]}–${ys[ys.length - 1]}</div><div class="fuel-card-sub">GWh · each weather year replayed on today’s park</div></div><span class="source-badge">ERA5 · RTE</span></div><div style="position:relative;height:260px"><canvas id="fc-hist-y" style="width:100%;height:260px"></canvas></div></div>
        <div class="chart-container fuel-card"><div class="fuel-card-head"><div><div class="table-title">Capture rate year by year</div><div class="fuel-card-sub">the park’s simulated output on the real day-ahead price of each hour</div></div><span class="source-badge">ERA5 · ENTSO-E</span></div><div style="position:relative;height:260px"><canvas id="fc-hist-c" style="width:100%;height:260px"></canvas></div></div></div>
        <div class="fuel-note">How the level is set: ${how}. P90 = P50 − 1.28 σ, σ combining the spread of the ${ys.length} weather years and the uncertainty of the correction (${(sdModel * 100).toFixed(1)} % a year, less as the park’s own data weighs more). Capture rate: at prices ≤ 0 the park keeps ${Math.round(kNeg * 100)} % of its output (${kHow}); checked on four metered parks over their second year: output value within −0.3 … +7 % with 12 months of metering, −5 … +3 % with none (single-park factor), against +8 … +16 % on the regional prior alone and −12 … −22 % on the annex P50s; the capture rate came out 3–6 points below the real one (the model produces a little more in the cheapest hours).</div>`;
      _fuelChart('fc-hist-y', { type: 'bar', data: { labels: ys, datasets: [
        { label: 'Yearly output (GWh)', data: E.map(x => +(x / 1000).toFixed(2)), backgroundColor: S.tech === 'solar' ? 'rgba(244,196,48,.7)' : 'rgba(20,211,169,.7)', borderRadius: 3 },
        { type: 'line', label: 'P50', data: ys.map(() => +(p50 / 1000).toFixed(2)), borderColor: '#E6EDF3', borderDash: [5, 4], borderWidth: 1.4, pointRadius: 0 },
        { type: 'line', label: 'P90', data: ys.map(() => +(p90 / 1000).toFixed(2)), borderColor: '#ED6965', borderDash: [5, 4], borderWidth: 1.4, pointRadius: 0 }] },
        options: _fuelOpts({ scales: { x: _fuelXAxis(), y: _fuelAxis('GWh', { beginAtZero: true }) } }) }, 'park-yearly-output');
      _fuelChart('fc-hist-c', { type: 'line', data: { labels: capY, datasets: [
        { label: 'Capture rate (%)', data: capY.map(y => +(cap[y].v / cap[y].e / (cap[y].b / cap[y].n) * 100).toFixed(1)), borderColor: '#FBBF24', borderWidth: 2.2, pointRadius: 3, yAxisID: 'y' },
        { type: 'bar', label: 'Output at prices ≤ 0 (%)', data: capY.map(y => +(cap[y].neg / Y[y] * 100).toFixed(1)), backgroundColor: 'rgba(237,105,101,.45)', borderRadius: 3, yAxisID: 'y1' }] },
        options: _fuelOpts({ scales: { x: _fuelXAxis(), y: _fuelAxis('capture rate, %'), y1: _fuelAxis('% of output', { position: 'right', beginAtZero: true, grid: { display: false } }) } }) }, 'park-capture-rate');
      if (st) st.textContent = `${S.tech === 'solar' ? TT('Parc solaire', 'Solar park') : TT('Parc éolien', 'Wind park')} ${TT('à', 'at')} ${(+S.lat).toFixed(3)}, ${(+S.lon).toFixed(3)}${com ? ' (' + com.nom + ')' : ''} · ${S.mw} MW · ${TT('historique construit à', 'history built')} ${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })}`;
      const sb = $('fc-hist-send'); if (sb) sb.hidden = false; const pb = $('fc-hist-pptx'); if (pb) pb.hidden = !window.PKExport;
    } catch (e) { if (st) st.textContent = 'History not built: ' + e.message; }
  }
  let ERA_LAST = null;
  let price = () => null;
  // the synthetic years with prices go to the PPA pricer as the asset curve (kWh per quarter-hour, Paris days)
  function sendToPricer() {
    if (!ERA_LAST || !window.PKPpa) return;
    const slots = new Map(), { time, P } = ERA_LAST.series;
    time.forEach((t, i) => { if (+t.slice(0, 4) < 2016 || P[i] == null) return; const d = t.slice(0, 10), h = +t.slice(11, 13);
      let a = slots.get(d); if (!a) { a = new Array(96).fill(0); slots.set(d, a); } const q = P[i] * 1000 / 4; for (let k = 0; k < 4; k++) a[h * 4 + k] = q; });
    const st = window.PKPpa.state;
    st.asset = { slots, info: { rows: slots.size * 24, step: 60, unit: 'kwh', stamp: 'start' } };
    st.assetName = `Park ${(+S.lat).toFixed(3)}, ${(+S.lon).toFixed(3)} (synthetic ${[...slots.keys()][0].slice(0, 4)}–${[...slots.keys()].pop().slice(0, 4)})`;
    st.tech = S.tech; st.years = null; st.volume = Math.round(ERA_LAST.p50); st.mw = S.mw; st.loc = { lat: +S.lat, lon: +S.lon };
    showPage('ppapricer'); setTimeout(() => { try { const e = document.getElementById('pp-tech'); if (e) e.value = S.tech; const c = document.getElementById('pp-asset-clear'); if (c) c.hidden = false; window.PKPpa.run(); } catch (_) {} }, 300);
  }

  // the park on a few slides: what it produces, what it captures, and the prices from the pricer when they were run for it
  async function parkSheet() {
    if (!ERA_LAST || !window.PKExport || !PKExport.deck) return;
    const btn = $('fc-hist-pptx'), lab = btn.textContent; btn.disabled = true; btn.textContent = 'Preparing…';
    try {
      const L = ERA_LAST, f = v => (v / 1000).toLocaleString('en-GB', { maximumFractionDigits: 2 }), c3 = L.capY.slice(-3);
      const capAvg = c3.length ? c3.reduce((s, y) => s + L.cap[y].v / L.cap[y].e / (L.cap[y].b / L.cap[y].n), 0) / c3.length * 100 : null;
      const where = `${(+S.lat).toFixed(3)}, ${(+S.lon).toFixed(3)}${L.regName ? ' · ' + L.regName : ''}`;
      const lines = [`${S.tech === 'solar' ? 'Solar' : 'Wind'} park · ${S.mw} MW${S.inj !== '' && +S.inj > 0 ? ' (injection ' + S.inj + ' MW)' : ''} · ${where}`,
        `Yearly output: P50 ${f(L.p50)} GWh (${Math.round(L.p50 / S.mw)} kWh/kW), P90 ${f(L.p90)} GWh, from ${L.ys.length} weather years ${L.ys[0]}–${L.ys[L.ys.length - 1]}`,
        `Capture rate, last three years: ${capAvg == null ? '–' : capAvg.toFixed(1) + ' %'} of the baseload, on the real day-ahead price of each hour`,
        `How the level is set: ${L.how}`];
      const P = window.PKPpa && PKPpa.state, o = P && P.last;
      if (o && P.assetName && /^Park /.test(P.assetName)) lines.push(`PPA pricer (${P.assetName}): ${o.ppa != null ? o.ppa.toFixed(2) + ' €/MWh' : '–'} over ${o.tenor ? o.tenor[0] + '–' + o.tenor[o.tenor.length - 1] : '–'}`);
      const cr = window.PKPpaCR && PKPpaCR.last();
      if (cr && cr.P && cr.P.own) { const x = cr.sol.out[PKPpaCR.state.formula];
        lines.push(`Aggregation contract under complément de rémunération: ${PKPpaCR.state.formula === 'a' ? (x.A * 100).toFixed(1) + ' % × M0' : PKPpaCR.state.formula === 'b' ? 'M0 − ' + x.B.toFixed(2) + ' €/MWh' : (x.A * 100).toFixed(1) + ' % × M0 − ' + x.B.toFixed(2) + ' €/MWh'} (park ${((cr.sol.ratio - 1) * 100).toFixed(1)} % vs M0, costs ${cr.cost.toFixed(2)} €/MWh)`); }
      const specs = [{ k: 'note', title: 'The park in brief', text: lines.join('\n') }];
      for (const [id, title, sub] of [['fc-hist-y', 'Yearly output', 'GWh · each weather year replayed on today’s park'], ['fc-hist-c', 'Capture rate year by year', 'On the real day-ahead price of each hour']]) {
        const el = $(id) && $(id).closest('.chart-container'); if (el && el.offsetHeight) specs.push({ k: 'card', title, sub, src: 'PowerKlock · ERA5 · RTE · ENTSO-E', r: await PKExport.snap(el) }); }
      specs.push({ k: 'note', title: 'Method and limits', text: 'Hourly weather of the reanalysis ERA5 at the park since 2005 through the physical model of the production forecast tool, corrected month by month on the real output of the region (RTE, 2020–2025); a single park at 0.887 of the regional fleet, the park’s metering pooled with that prior, or its P50 when asked. P90 = P50 − 1.28 σ (weather years and model uncertainty). Checked on four metered parks over their second year (ERA5 chain): output value within −0.3 … +7 % with 12 months of metering, within −5 … +3 % with no metering at all (single-park factor, each park left out of its own factor), against +8 … +16 % on the regional prior alone and −12 … −22 % on the annex P50s. Not included: availability losses beyond those in the metering, degradation, future curtailment rules.' });
      await PKExport.deck(`Park sheet · ${S.tech} ${S.mw} MW · ${where}`, specs);
    } catch (e) { const st = $('fc-hist-status'); if (st) st.textContent = 'Park sheet failed: ' + (e.message || e); }
    btn.disabled = false; btn.textContent = lab;
  }
  window.PKFcst = { run, state: S, buildHistory, sendToPricer, parkSheet, perfCheck };
})();

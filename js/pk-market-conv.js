// ════════════════════════════════════════════════════════════════════
// MARKET CONVENTIONS — one set of rules for every written market analysis
// (Today: tiles, « What moved », Discovery, « What moved and why »; the next 30
// days widget; Forward › Cal+1 analyst read; What drives the price). Loaded
// before js/forward-read.js, js/morning.js, js/market-brief.js, js/drivers.js.
//   gasPlantCost(ttf, eua)  cost of running a gas plant, €/MWh: TTF ÷ 0.4913 + 0.411 × EUA
//                           (the market's clean spark convention, EEX: efficiency 49.13 %,
//                           0.202 t CO₂ per MWh of gas = 0.411 t per MWh produced), the same
//                           as the clean spark spread of the fuel pages (owner, 18 Dec. 2026:
//                           one convention, the best one; it was TTF ÷ 0.5 + 0.37 × EUA).
//   effect(driver, delta)   the sign a cause has on the power price: more nuclear,
//                           wind, solar, hydro, imports, low-carbon cover, gas storage
//                           or a milder temperature → 'down'; more demand, dearer gas,
//                           CO₂, coal or oil, more exports → 'up'; 'flat' within eps.
//   nuclear(avail, fc)      THE nuclear signal: available capacity against the
//                           operator's forecast (fr_nuc_avail vs fr_nuc_avail_fc).
//                           Below the forecast = less nuclear than planned = supports
//                           prices ('up'); above = weighs on them ('down'); within
//                           ±1 GW = in line.
//   dir(pct, kind)          up / down / flat of a change in %: spot averages (day,
//                           week, month) ±5 % (the Expert rule, 7-day averages); forward
//                           and fuel settlements over a week ±1 % (the Expert chips).
//   HZ                      the horizon words: « sur la journée », « sur la semaine »,
//                           « sur un mois », « sur 7 jours », « sur un an ».
//   calGas()                how the French Cal follows gas, from the site's data: daily
//                           changes of the next calendar year (fr_market_calchain.json)
//                           regressed on the changes of TTF for the same delivery year
//                           and of the EUA (commodities_series.json), last 12 months;
//                           x = €/MWh added to the Cal by 10 €/MWh more on gas. Fallback:
//                           the forward read's pass-through β (6 months, on the gas
//                           plant cost) × 10 ÷ 0.4913. calGasText() writes the one sentence
//                           the site uses for it.
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  const isFr = () => !window.PKI18n || PKI18n.lang !== 'en';
  const T = (fr, en) => isFr() ? fr : en;
  const ok = v => v != null && isFinite(v);
  const EFF = 0.4913, CO2 = 0.411;   // EEX clean spark: js/commodities.js gasEff, gasEF ÷ gasEff
  const fuelCost = ttf => ok(ttf) ? ttf / EFF : null;
  const co2Cost = eua => ok(eua) ? CO2 * eua : null;
  const gasPlantCost = (ttf, eua) => ok(ttf) && ok(eua) ? ttf / EFF + CO2 * eua : null;

  // +1: a rise pushes the French power price up; −1: a rise pulls it down
  const SIGN = { load: 1, demand: 1, cold: 1, gas: 1, ttf: 1, co2: 1, eua: 1, coal: 1, oil: 1, brent: 1, exports: 1, spot: 1,
    nuclear: -1, nuc: -1, wind: -1, solar: -1, sol: -1, hydro: -1, imports: -1, renewables: -1, cover: -1, storage: -1, temp: -1 };
  const effect = (driver, delta, eps) => { const s = SIGN[driver]; if (!s || !ok(delta)) return 'flat'; const v = s * delta; return v > (eps || 0) ? 'up' : v < -(eps || 0) ? 'down' : 'flat'; };
  const effectText = d => d === 'up' ? T('soutient les prix', 'supports prices') : d === 'down' ? T('pèse sur les prix', 'weighs on prices') : T('sans effet net sur les prix', 'no net effect on prices');

  const NUC_EPS = 1000;   // MW: within ±1 GW of the operator's forecast = in line
  const nuclear = (avail, fc) => { if (!ok(avail) || !ok(fc)) return null; const gap = avail - fc; return { gap, dir: effect('nuclear', gap, NUC_EPS) }; };

  const STABLE = { spot: 5, fwd: 1 };
  const dir = (pct, kind) => !ok(pct) ? null : Math.abs(pct) < (STABLE[kind] || STABLE.spot) ? 'flat' : pct > 0 ? 'up' : 'down';
  const HZ = { get day() { return T('sur la journée', 'over the day'); }, get week() { return T('sur la semaine', 'over the week'); }, get month() { return T('sur un mois', 'over a month'); },
    get d7() { return T('sur 7 jours', 'over 7 days'); }, get year() { return T('sur un an', 'over a year'); } };

  const num = (v, d) => { const s = Math.abs(v).toFixed(d); return (v < 0 ? '−' : '') + (isFr() ? s.replace('.', ',') : s); };

  // ── how the Cal follows gas ──
  let cg = null, cgP = null;
  const base = () => (typeof DATA_BASE === 'string' && DATA_BASE ? DATA_BASE : './data/');
  const get = p => fetch(base() + p).then(r => r.ok ? r.json() : null).catch(() => null);
  function fit(chain, cs) {
    const yrs = chain && chain.FR && chain.FR.years, gy = cs && cs.calYears && cs.calYears.ttf, eua = cs && cs.series && cs.series.eua && cs.series.eua.points;
    if (!yrs || !gy || !eua) return null;
    const y0 = new Date().getUTCFullYear(), k = Object.keys(yrs).map(Number).sort().find(y => y > y0 && gy[y]);
    if (!k) return null;
    const C = yrs[k], G = gy[k], from = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
    const asOf = (ds, vs) => { let i = 0, v = null; return d => { while (i < ds.length && ds[i] <= d) { if (vs[i] != null) v = vs[i]; i++; } return v; }; };
    const g = asOf(G.dates, G.values), e = asOf(eua.map(p => p[0]), eua.map(p => p[1]));
    const R = []; C.dates.forEach((d, i) => { const gv = g(d), ev = e(d); if (C.values[i] != null && gv != null && ev != null) R.push([d, C.values[i], gv, ev]); });
    const X1 = [], X2 = [], Y = [];
    for (let i = 1; i < R.length; i++) if (R[i][0] >= from) { Y.push(R[i][1] - R[i - 1][1]); X1.push(R[i][2] - R[i - 1][2]); X2.push(R[i][3] - R[i - 1][3]); }
    const n = Y.length; if (n < 60) return null;
    const m = a => a.reduce((s, x) => s + x, 0) / n, m1 = m(X1), m2 = m(X2), my = m(Y);
    let s11 = 0, s22 = 0, s12 = 0, s1y = 0, s2y = 0;
    for (let i = 0; i < n; i++) { const a = X1[i] - m1, b = X2[i] - m2, y = Y[i] - my; s11 += a * a; s22 += b * b; s12 += a * b; s1y += a * y; s2y += b * y; }
    const det = s11 * s22 - s12 * s12; if (!det) return null;
    const b = (s22 * s1y - s12 * s2y) / det;   // €/MWh of Cal per €/MWh of gas, CO₂ held apart
    return { b, x: 10 * b, months: 12, year: k, n, src: 'calchain' };
  }
  function calGas() {
    if (cg) return Promise.resolve(cg);
    if (!cgP) cgP = Promise.all([get('history/fr_market_calchain.json'), get('history/commodities_series.json')]).then(async ([ch, cs]) => {
      let o = null; try { o = fit(ch, cs); } catch (_) { o = null; }
      if (!o && window.PKFwdRead) { try { const f = await PKFwdRead.compute('1W'); if (f && f.beta != null) o = { b: f.beta / EFF, x: 10 * f.beta / EFF, months: 6, year: f.k, src: 'fwdread' }; } catch (_) { o = null; } }
      cg = o; return o;
    }).catch(() => null);
    return cgP;
  }
  const calGasNow = () => cg;
  // the one sentence, without its final full stop
  function calGasText(o) {
    o = o || cg;
    if (!o) return T('Le Cal France suit en partie le gaz livré la même année : la part est mesurée chaque jour sur les 12 derniers mois', 'French Cal partly follows gas for the same delivery year: the share is measured each day over the last 12 months');
    const x = num(o.x, Math.abs(o.x) >= 3 ? 0 : 1);
    return T(`Sur les ${o.months} derniers mois, 10 €/MWh de gaz en plus (TTF ${o.year}) ont ajouté environ ${x} €/MWh au Cal ${o.year} France`,
      `Over the last ${o.months} months, 10 €/MWh more on gas (TTF ${o.year}) added about ${x} €/MWh to French Cal ${o.year}`);
  }
  // what the gas move alone would have done to the Cal (€/MWh)
  const gasPart = dTTF => cg && ok(dTTF) ? cg.b * dTTF : null;
  // the gas move over the Cal's own 7 days (both [date, value] series): the gas file can hold a day more than the Cal
  // chain, and comparing Cal 1 → 8 Dec with gas 2 → 9 Dec read a gas fall of −5.7 instead of −1.4 (Dec. 2026)
  const asOf = (pts, d) => { let v = null; for (const [x, y] of pts) { if (x > d) break; if (y != null) v = y; } return v; };
  function gasWeek(gasPts, calPts) {
    if (!gasPts || !gasPts.length || !calPts || !calPts.length) return null;
    const d = calPts[calPts.length - 1][0], d0 = new Date(Date.parse(d + 'T12:00:00Z') - 7 * 864e5).toISOString().slice(0, 10);
    const a = asOf(gasPts, d), b = asOf(gasPts, d0); return a != null && b != null ? a - b : null;
  }

  window.PKConv = { EFF, CO2, gasPlantCost, fuelCost, co2Cost, effect, effectText, nuclear, NUC_EPS, dir, STABLE, HZ, calGas, calGasNow, calGasText, gasPart, gasWeek, num };
  calGas();   // started at once: the pages that use it read it when they draw
})();

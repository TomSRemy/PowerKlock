// ════════════════════════════════════════════════════════════════════
// PPA PRICER · AGGREGATION CONTRACT FOR A PARK UNDER COMPLÉMENT DE RÉMUNÉRATION
//   The State pays the producer the complément (reference tariff − M0); Selfee
//   sells the output on the market and pays the producer an amount indexed on
//   the M0 of the technology, each month:  A % × M0  ·  M0 − B  ·  A % × M0 − B (A: all that moves with the market, B: fixed)
//   Selfee's margin per MWh = what the park earns on the day-ahead market
//                             − payment to the producer − imbalance − fixed costs
//   Index: the M0 of the technology (PPE2 tenders and earlier), or the unweighted M0 of the AO PPE3 Neutre (« super
//   neutre »: the mean of the day-ahead prices ≥ 0 of the month, the same for solar, wind and hydro; CRE délibération
//   2026-214): there the park's whole capture gap sits between its market value and the index.
//   A and B come from the market (the park's gap to the M0, the imbalance cost)
//   and from the fixed costs, margin included.
//   Data: data/cre_m0.json (official M0 by technology, CRE; PowerKlock estimate
//   for the months not yet published), data/history/fr_hourly/YYYY.json (prices,
//   national output), data/history/fr_imbalance_cost.json, the park's own curve
//   when one is loaded in the pricer (file, or Production forecast › Price this park).
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const f2 = v => v == null || !isFinite(v) ? '–' : (+v).toFixed(2);
  const f1 = v => v == null || !isFinite(v) ? '–' : (+v).toFixed(1);
  const f0 = v => v == null || !isFinite(v) ? '–' : Math.round(v).toLocaleString('en-GB');
  const esc = PK.esc;   // js/pk-core.js
  const FRL = () => !window.PKI18n || PKI18n.lang !== 'en';
  // every result card carries a comparison (owner, decision D3, 10 Dec. 2026): the change first, in a span, so
  // js/kpi-tone.js reads and colours it
  const _fr = () => !window.PKI18n || PKI18n.lang !== 'en';
  const sgC = (v, d) => Math.abs(v) < 0.5 * Math.pow(10, -d) ? '= 0' : (v > 0 ? '+' : '−') + Math.abs(v).toFixed(d);
  const vsC = (v, unit, fr, en, d = 2) => v == null || !isFinite(v) ? '' : `<span>${sgC(v, d)}${unit ? ' ' + unit : ''} vs ${_fr() ? fr : en} · </span>`;
  const vsCp = (cur, ref, fr, en, d = 1) => cur == null || !ref ? '' : vsC((cur / ref - 1) * 100, '%', fr, en, d);
  const Y0 = 2017;
  // margin 0.5 €/MWh and the national imbalance cost as it is (× 1, as the PPA pricer; owner, 18 Dec. 2026)
  const S = { ref: 'tech', region: '', formula: 'ab', margin: 0.5, feeMWh: 0.5, feeMonth: 0, imbF: 1, imb: null, stop: true, years: 'recent', vol: null };
  let M0 = null, IMB = null, REG = null, HOURLY = {}, loading = null, LAST = null;

  function load() {
    if (loading) return loading;
    const get = p => fetch(DATA_BASE + p).then(r => r.ok ? r.json() : null).catch(() => null);
    const yNow = new Date().getUTCFullYear();
    loading = Promise.all([get('cre_m0.json'), get('history/fr_imbalance_cost.json'), get('history/fr_regional_capture.json').then(j => { REG = j; }),
      ...Array.from({ length: yNow - Y0 + 1 }, (_, i) => get(`history/fr_hourly/${Y0 + i}.json`).then(j => { if (j) HOURLY[Y0 + i] = j.days; }))])
      .then(([m, i]) => { M0 = m; IMB = i; fillRegions(); });
    return loading;
  }
  // M0 of the technology for a month: official (CRE), else PowerKlock estimate
  //   tech 'base': the unweighted M0 (CRE « M0 mensuels »), the index of the AO PPE3 Neutre
  function m0(tech, ym) {
    const o = M0 && M0.official && M0.official[tech === 'base' ? 'monthly' : tech] && M0.official[tech === 'base' ? 'monthly' : tech][ym];
    if (o != null) return { v: o, src: 'CRE' };
    const e = M0 && M0.estimate && M0.estimate[ym];
    return e && e[tech] != null ? { v: e[tech], src: 'estimate' } : null;
  }
  const BASE = () => S.ref === 'base';
  // the region's capture against the national one (data/history/fr_regional_capture.json: RTE regional output × the French
  // day-ahead price), on the years of the months kept, weighted by the region's output; prices < 0 left out when the
  // park stops there (as the M0), all hours otherwise. Used when the park has no curve of its own
  function regionRel(tech, years, key = S.region) {
    const r = REG && REG.regions && REG.regions[key]; if (!r) return null;
    const f = S.stop ? 'pos' : 'all', byY = {}; let a = 0, w = 0;
    // reference = the regions' own output-weighted mean of the year (their sum on the same data): the file's national
    // figure for the current year is not on the same hours as the regions (2026: 3 points lower), which lifted every region
    years.forEach(y => { const x = r.years[y] && r.years[y][tech]; if (!x || x[f] == null || !(x.twh > 0)) return;
      let ns = 0, nw = 0; Object.values(REG.regions).forEach(q => { const z = q.years[y] && q.years[y][tech]; if (z && z[f] != null && z.twh > 0) { ns += z[f] * z.twh; nw += z.twh; } });
      if (nw > 0 && ns > 0) { byY[y] = x[f] / (ns / nw); a += byY[y] * x.twh; w += x.twh; } });
    return w > 0 ? { v: a / w, name: r.name, byY, twh: w / Object.keys(byY).length } : null;
  }
  function fillRegions() {
    const e = $('pp-cr-region'); if (!e || e.options.length > 1 || !REG || !REG.regions) return;
    Object.keys(REG.regions).sort((a, b) => REG.regions[a].name.localeCompare(REG.regions[b].name, 'fr')).forEach(k => { const o = document.createElement('option'); o.value = k; o.textContent = REG.regions[k].name; o.setAttribute('translate', 'no'); e.appendChild(o); });
    e.value = S.region;
  }
  // national imbalance cost of the technology over the last 12 months (€/MWh produced)
  function imbNational(tech) {
    if (!IMB || !IMB.months) return tech === 'solar' ? 3.5 : 2.3;
    // with our own forecast when 3 months or more have it (as the PPA pricer), else the TSO's
    const all = Object.keys(IMB.months).sort().slice(-12), withO = all.filter(k => (IMB.months[k][tech] || {}).ours), own = withO.length >= 3 && (!IMB.use || IMB.use[tech] === 'ours');
    let c = 0, e = 0;
    (own ? withO : all).forEach(k => { const x0 = IMB.months[k][tech], x = x0 && (own ? x0.ours : x0); if (x) { c += x.costEur; e += x.mwh; } });
    return e > 0 ? c / e : (tech === 'solar' ? 3.5 : 2.3);
  }
  // hourly output of the park: its own curve when the pricer has one, else the national profile of the technology
  function profile(st) {
    const tech = st.tech === 'wind' ? 'wind' : 'solar';
    if (st.asset && st.asset.slots && st.asset.slots.size) {
      const out = new Map();
      st.asset.slots.forEach((a, d) => { const h = new Array(24).fill(0); for (let q = 0; q < 96; q++) h[q >> 2] += (+a[q] || 0) / 1000; out.set(d, h); });
      return { tech, get: d => out.get(d) || null, own: true, name: st.assetName || (FRL() ? 'votre courbe' : 'your curve') };
    }
    const k = tech === 'solar' ? 's' : 'w';
    return { tech, own: false, name: FRL() ? `profil ${tech === 'solar' ? 'solaire' : tech === 'wind' ? 'éolien' : tech} national` : `national ${tech} profile`, get: d => { const y = HOURLY[+d.slice(0, 4)]; const r = y && y[d]; return r && r[k] ? r[k] : null; } };
  }
  // the stop threshold of the pricer (0 by default: the park stops strictly below 0 €/MWh, as the M0 leaves those hours out)
  const stopT = st => st && st.stopT != null && st.stopT !== '' && isFinite(+st.stopT) ? +st.stopT : 0;
  // month by month: what the park earned on the market against the M0
  function monthly(st) {
    const P = profile(st), rows = {};
    Object.keys(HOURLY).sort().forEach(y => Object.keys(HOURLY[y]).forEach(d => {
      const pr = HOURLY[y][d].p, g = P.get(d); if (!pr || !g) return;
      const ym = d.slice(0, 7), o = rows[ym] || (rows[ym] = { ym, e: 0, v: 0, eNeg: 0, days: 0, pS: 0, pN: 0 }); o.days++;
      for (let h = 0; h < 24; h++) { const x = +g[h] || 0, p = pr[h]; if (p == null) continue; o.pS += p; o.pN++; if (!x) continue;
        if (p < stopT(st)) { o.eNeg += x; if (S.stop) continue; } o.e += x; o.v += x * p; }
    }));
    return Object.values(rows).filter(r => r.e > 0 && r.days >= 25).map(r => { const mt = m0(P.tech, r.ym), mb = m0('base', r.ym), m = BASE() ? mb : mt;   // both kept: the products table prices the two indexes
      return m ? Object.assign(r, { price: r.v / r.e, m0: m.v, m0t: mt ? mt.v : null, m0b: mb ? mb.v : null, src: m.src, ratio: r.v / r.e / m.v }) : null; }).filter(Boolean).sort((a, b) => a.ym < b.ym ? -1 : 1);
  }
  // weighted least squares: park price = a × M0 + c, weights = output (the share of the M0 that hedges Selfee best)
  function wls(rows) {
    const W = rows.reduce((s, r) => s + r.e, 0), mx = rows.reduce((s, r) => s + r.e * r.m0, 0) / W, my = rows.reduce((s, r) => s + r.e * r.price, 0) / W;
    let sxy = 0, sxx = 0; rows.forEach(r => { sxy += r.e * (r.m0 - mx) * (r.price - my); sxx += r.e * (r.m0 - mx) ** 2; });
    const a = sxx > 0 ? sxy / sxx : 1; return { a, c: my - a * mx, mx, my };
  }
  // Selfee's margin per MWh in a month under a formula
  const pay = (f, A, B, m) => f === 'a' ? A * m : f === 'b' ? m - B : A * m - B;
  //   ratioF: the park's value ÷ the index expected over the tenor (else the ratio of the months kept)
  //   mixed formula A1 % × M0 + A2 (owner, 18 Dec. 2026): A1 holds everything that moves with the market (the park's gap
  //   to the index, capture included, and the imbalance cost); A2 = −(margin + fees), fixed whatever the market does
  function solve(rows, cost, mLevel, ratioF, imb, rel = 1) {
    const W = rows.reduce((s, r) => s + r.e, 0), my = rows.reduce((s, r) => s + r.e * r.price, 0) / W, mx = rows.reduce((s, r) => s + r.e * r.m0, 0) / W;
    const r0 = ratioF || my / mx, ratio = r0 * rel;                      // the park earns ratio × M0 on average (volume-weighted)
    const L = mLevel || mx;                                  // M0 level the contract is priced at
    const out = {};
    out.a = { A: (ratio * L - cost) / L, B: 0 };
    out.b = { A: 1, B: L - (ratio * L - cost) };             // = cost + gap, the gap scaled to the M0 level
    out.ab = { A: (ratio * L - imb) / L, B: cost - imb };
    return { out, ratio, r0, rel, mx, my, L, hedge: wls(rows), fwd: !!ratioF };
  }
  // Monte Carlo: a contract year = for each calendar month, a month drawn from the years kept (park price and M0 of the SAME month)
  function simulate(rows, f, A, B, imb, feeMWh, feeMonthMWh, k = 1, kp = k) {   // k scales the M0, kp the park's price
    const byM = {}; rows.forEach(r => (byM[+r.ym.slice(5, 7)] = byM[+r.ym.slice(5, 7)] || []).push(r));
    const ms = Object.keys(byM).map(Number); if (ms.length < 12) return null;
    const res = []; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let it = 0; it < 4000; it++) { let e = 0, mg = 0;
      ms.forEach(m => { const a = byM[m], r = a[Math.floor(rnd() * a.length)], scale = r.eTyp || 1;
        const em = r.e / scale; e += em; mg += em * (kp * r.price - pay(f, A, B, k * r.m0) - imb - feeMWh - feeMonthMWh); });   // fixed costs per month: spread over a typical year's output
      res.push(mg / e); }
    res.sort((a, b) => a - b); const q = p => res[Math.floor(p * (res.length - 1))];
    return { p10: q(0.1), p50: q(0.5), p90: q(0.9), loss: res.filter(x => x < 0).length / res.length };
  }

  async function run() {
    const host = $('pp-cr-body'); if (!host) return;
    const st = window.PKPpa && window.PKPpa.state; if (!st) return;
    await load();
    const P = profile(st), tech = P.tech;
    const all = monthly(st);
    if (all.length < 12) { host.innerHTML = '<div class="fuel-note">Not enough months with prices, output and an M0 to price the contract.</div>'; return; }
    const yNow = new Date().getUTCFullYear();
    const keep = r => { const y = +r.ym.slice(0, 4); return S.years === 'recent' ? y >= yNow - 3 : S.years === 'no2022' ? y !== 2022 : true; };
    const rows = all.filter(keep);
    // output scale: months of the same calendar month weigh like a typical year
    const mean = {}; rows.forEach(r => { const m = +r.ym.slice(5, 7); (mean[m] = mean[m] || []).push(r.e); });
    rows.forEach(r => { const a = mean[+r.ym.slice(5, 7)]; r.eTyp = r.e / (a.reduce((s, x) => s + x, 0) / a.length); });
    const yearE = Object.values(mean).reduce((s, a) => s + a.reduce((t, x) => t + x, 0) / a.length, 0);   // MWh in a typical year
    S.vol = S.volIn > 0 ? S.volIn : (P.own ? yearE : (st.volume || 10000));
    const nat = imbNational(tech), imb = S.imb != null ? S.imb : nat * S.imbF;
    const feeMonthMWh = S.vol > 0 ? S.feeMonth * 12 / S.vol : 0;
    const cost = imb + S.feeMWh + feeMonthMWh + S.margin;
    // M0 level for the contract: the M0 expected from the forwards (next 12 months, CRE method), else the average of the years kept
    //   weighted by the park's typical output of each calendar month (a winter M0 weighs little for solar)
    const typ = m => { const a = mean[m]; return a ? a.reduce((s, x) => s + x, 0) / a.length : 0; };
    const fcOf = fk => { const a = (M0 && M0.forecast || []).filter(x => x[fk] != null).slice(0, 12).map(x => ({ v: x[fk], w: typ(+x.month.slice(5, 7)) })).filter(x => x.w > 0), w = a.reduce((s, x) => s + x.w, 0);
      return { n: a.length, v: a.length >= 6 && w > 0 ? a.reduce((s, x) => s + x.v * x.w, 0) / w : null }; };
    const fcT = fcOf(tech), fcB = fcOf('base'), fc = BASE() ? fcB : fcT;
    // 'v2': the M0 of each delivery year of the pricer's tenor = the published generator's national capture × the Cal
    // (window.PKPpa.m0Years), the years weighted as in the pricer; the contract then prices the cannibalisation to come
    let M0T = null;
    if (S.level === 'v2' && window.PKPpa && PKPpa.m0Years) { try { M0T = await PKPpa.m0Years(); } catch (e) { M0T = null; } }
    // unweighted M0 per euro of Cal, as the park meets it: the M0 of each month weighted by the park's output ÷ the mean
    // price of all hours, on the months kept (a solar park produces in the months when the M0 is low; prices < 0 are
    // left out of the M0, so it sits a little above the mean price)
    const kB = (() => { let a = 0, e = 0, ps = 0, pn = 0; rows.forEach(r => { if (r.m0b == null) return; a += r.e * r.m0b; e += r.e; ps += r.pS; pn += r.pN; }); return e > 0 && ps > 0 ? a / e / (ps / pn) : null; })();
    const M0Y = !M0T ? null : !BASE() ? M0T : kB ? M0T.map(r => ({ y: r.y, fwd: r.fwd, capture: kB, m0: r.fwd * kB, m0t: r.m0, w: r.w })) : null;
    const wY = M0Y ? M0Y.reduce((s, r) => s + r.w, 0) : 0, wAvg = k => M0Y.reduce((s, r) => s + r[k] * r.w, 0) / wY;
    const L = M0Y && wY > 0 ? wAvg('m0') : (S.level === 'fwd' || S.level === 'v2') ? fc.v : null;
    // unweighted M0: the park's value over the tenor = its past ratio to the M0 of its technology × that M0 as expected
    // (generator or forwards), so the cannibalisation to come is priced as for the M0 of the technology
    const Lt = !BASE() ? null : M0Y && wY > 0 ? wAvg('m0t') : L != null ? fcT.v : null;
    const rT = (() => { let v = 0, m = 0; rows.forEach(r => { if (r.m0t == null) return; v += r.e * r.price; m += r.e * r.m0t; }); return m > 0 ? v / m : null; })();
    const ratioF = BASE() && L && Lt && rT ? rT * Lt / L : null;
    const yrsK = [...new Set(rows.map(r => r.ym.slice(0, 4)))];
    const RG = P.own ? null : regionRel(tech, yrsK);
    const sol = solve(rows, cost, L, ratioF, imb, RG ? RG.v : 1);
    // what the discount of M0 − B is made of (owner, 18 Dec. 2026): the fixed costs, then the gaps in € at the M0 level priced
    const Lg = sol.fwd ? Lt : sol.L, rg = sol.fwd ? rT : sol.r0;      // level and ratio the park's own gap is read on
    const parts = [
      [FRL() ? 'Écarts' : 'Imbalance', imb, FRL() ? `coût national ${f2(nat).replace('.', ',')} €/MWh sur 12 mois${S.imb != null ? ', valeur saisie' : ` × ${f1(S.imbF).replace('.', ',')}`}` : `national cost ${f2(nat)} €/MWh over 12 months${S.imb != null ? ', value entered' : ` × ${f1(S.imbF)}`}`],
      [FRL() ? 'Frais' : 'Fees', S.feeMWh + feeMonthMWh, FRL() ? 'accès au marché, gestion' : 'market access, management'],
      [FRL() ? 'Marge' : 'Margin', S.margin, FRL() ? 'marge visée' : 'target margin'],
      ...(sol.fwd ? [[FRL() ? 'Capture de la filière' : 'Capture of the technology', sol.L - Lt, FRL() ? `M0 non pondéré ${f2(sol.L).replace('.', ',')} − M0 de la filière ${f2(Lt).replace('.', ',')} attendus` : `unweighted M0 ${f2(sol.L)} − M0 of the technology ${f2(Lt)}, as expected`]] : []),
      [P.own ? (FRL() ? 'Écart du parc au M0' : 'Park’s gap to the M0') : (FRL() ? 'Écart du profil national au M0' : 'National profile’s gap to the M0'), Lg * (1 - rg), FRL() ? `il capte ${f1(rg * 100).replace('.', ',')} % du M0${sol.fwd ? ' de la filière' : ''} sur les mois retenus` : `it captures ${f1(rg * 100)} % of the M0${sol.fwd ? ' of the technology' : ''} on the months kept`],
      ...(RG ? [[FRL() ? `Écart de la région (${RG.name})` : `Region’s gap (${RG.name})`, Lg * rg * (1 - RG.v), FRL() ? `capture régionale ${sgC((RG.v - 1) * 100, 1).replace('.', ',')} % face au national, ${yrsK[0]}–${yrsK[yrsK.length - 1]}` : `regional capture ${sgC((RG.v - 1) * 100, 1)} % against the national one, ${yrsK[0]}–${yrsK[yrsK.length - 1]}`]] : [])];

    const kL = sol.L / sol.mx, kP = sol.ratio * sol.L / sol.my, ab = sol.out[S.formula], sim = simulate(rows, S.formula, ab.A, ab.B, imb, S.feeMWh, feeMonthMWh, kL, kP);
    const simAll = Object.fromEntries(['a', 'b', 'ab'].map(f => [f, simulate(rows, f, sol.out[f].A, sol.out[f].B, imb, S.feeMWh, feeMonthMWh, kL, kP)]));
    const sB = b => (b >= 0 ? '− ' : '+ ') + f2(Math.abs(b));
    // every region side by side (owner, 18 Dec. 2026): same costs and same M0 level, only the region's capture gap changes
    const pct = v => (FRL() ? sgC(v, 1).replace('.', ',') : sgC(v, 1)) + ' %', fN = v => FRL() ? f2(v).replace('.', ',') : f2(v), fP = v => FRL() ? f1(v).replace('.', ',') : f1(v);
    const regs = P.own || !REG || !REG.regions ? [] : Object.keys(REG.regions).map(k => { const g = regionRel(tech, yrsK, k); return g ? { k, g, o: solve(rows, cost, L, ratioF, imb, g.v).out } : null; }).filter(Boolean).sort((a, b) => b.g.v - a.g.v);
    const natO = solve(rows, cost, L, ratioF, imb, 1).out;
    const regRow = (name, g, o, on) => `<tr${on ? ' style="font-weight:600"' : ''}><td style="text-align:left" translate="no">${esc(name)}</td>${yrsK.map(y => `<td>${g ? (g.byY[y] != null ? pct((g.byY[y] - 1) * 100) : '–') : '= 0 %'}</td>`).join('')}<td>${g ? pct((g.v - 1) * 100) : '= 0 %'}</td><td>${g ? fN(Lg * rg * (1 - g.v)) : fN(0)}</td><td>M0 ${sB(o.b.B).replace('.', FRL() ? ',' : '.')}</td><td>${fP(o.a.A * 100)} %</td><td>${fP(o.ab.A * 100)} % ${sB(o.ab.B).replace('.', FRL() ? ',' : '.')}</td></tr>`;
    const regTable = !regs.length ? '' : `<div class="chart-container fuel-card" style="margin-top:12px"><div class="fuel-card-head"><div><div class="table-title">${FRL() ? 'Région par région' : 'Region by region'}</div><div class="fuel-card-sub">${FRL() ? `${tech === 'solar' ? 'Solaire' : 'Éolien'} · capture de la région face au national par année, puis les trois formules en €/MWh et en % du M0` : `${tech === 'solar' ? 'Solar' : 'Wind'} · the region's capture against the national one by year, then the three formulas in €/MWh and % of the M0`}</div></div><span class="source-badge">RTE · ODRÉ · ENTSO-E</span></div>
      <div class="table-scroll"><table class="data-table"><thead><tr><th style="text-align:left">${FRL() ? 'Région' : 'Region'}</th>${yrsK.map(y => `<th>${y}</th>`).join('')}<th>${FRL() ? 'Moyenne' : 'Average'}</th><th>${FRL() ? 'Écart de la région €/MWh' : 'Region’s gap €/MWh'}</th><th>M0 − B</th><th>A % × M0</th><th>A % × M0 − B</th></tr></thead><tbody>${regs.slice(0, regs.findIndex(r => r.g.v < 1) < 0 ? regs.length : regs.findIndex(r => r.g.v < 1)).map(r => regRow(r.g.name, r.g, r.o, r.k === S.region)).join('')}${regRow(FRL() ? 'France (profil national)' : 'France (national profile)', null, natO, !RG)}${regs.filter(r => r.g.v < 1).map(r => regRow(r.g.name, r.g, r.o, r.k === S.region)).join('')}</tbody></table></div>
      <div class="fuel-note">${FRL() ? `Écarts, frais, marge${sol.fwd ? ', capture de la filière' : ''} et écart du profil national au M0 sont les mêmes partout : seule la ligne « écart de la région » change. Capture = production régionale RTE éCO2mix × prix day-ahead, face à la moyenne des régions pondérée par leur production${S.stop ? ', heures à prix négatif écartées' : ''} ; moyenne pondérée par la production de la région. La dernière année s’appuie sur des données régionales provisoires. Une région est un profil moyen : un parc seul s’en écarte.` : `Imbalance, fees, margin${sol.fwd ? ', capture of the technology' : ''} and the national profile's gap to the M0 are the same everywhere: only the line “region's gap” changes. Capture = RTE éCO2mix regional output × day-ahead price, against the regions' mean weighted by their output${S.stop ? ', hours at negative prices left out' : ''}; average weighted by the region's output. The last year rests on provisional regional data. A region is an average profile: a single park differs from it.`}</div></div>`;
    LAST = { rows, all, sol, sim, cost, imb, nat, feeMonthMWh, tech, P, kB, Lt, rT, parts, region: RG, regs, ref: BASE() ? 'base' : 'tech' };
    const fm = f => f === 'a' ? `${f1(sol.out.a.A * 100)} % × M0` : f === 'b' ? `M0 ${sB(sol.out.b.B)} €/MWh` : `${f1(sol.out.ab.A * 100)} % × M0 ${sB(sol.out.ab.B)} €/MWh`;
    const yrs = [...new Set(rows.map(r => r.ym.slice(0, 4)))];
    const calW = M0Y && wY > 0 && M0Y.every(r => r.fwd != null) ? M0Y.reduce((s, r) => s + r.fwd * r.w, 0) / wY : null;
    $('pp-cr-kpis').innerHTML = [
      _fuelKpi('Formula to offer', S.formula === 'a' ? f1(ab.A * 100) + ' %' : S.formula === 'b' ? sB(ab.B) : f1(ab.A * 100) + ' % ' + sB(ab.B), S.formula === 'a' ? '× M0' : '€/MWh', (S.formula === 'b' ? vsC(-ab.B, '€', 'M0', 'M0') : vsC((ab.A - 1) * 100, 'pts', 'M0 (100 %)', 'M0 (100 %)', 1)) + fm(S.formula)),
      _fuelKpi('Park vs M0', f1((sol.ratio - 1) * 100), '%', vsC((sol.ratio - 1) * 100, '%', 'M0', 'M0', 1) + (sol.fwd ? (FRL() ? `le parc gagne ${f1(sol.ratio * 100).replace('.', ',')} % du M0 non pondéré` : `the park earns ${f1(sol.ratio * 100)} % of the unweighted M0`) : `the park earns ${f1(sol.ratio * 100)} % of the M0 (${yrs[0]}–${yrs[yrs.length - 1]}, ${P.own ? 'its own curve' : 'national profile'})`) + (!BASE() ? '' : sol.fwd ? (FRL() ? ` · attendu sur la période pricée : M0 de la filière ${f2(Lt).replace('.', ',')} € × écart du parc ${f1(rT * 100).replace('.', ',')} % ÷ M0 non pondéré ${f2(sol.L).replace('.', ',')} €` : ` · expected over the period priced: M0 of the technology ${f2(Lt)} € × the park's gap ${f1(rT * 100)} % ÷ unweighted M0 ${f2(sol.L)} €`) : (FRL() ? ' · M0 non pondéré : l’écart est la capture de la filière' : ' · unweighted M0: the gap is the technology’s capture')) + (RG ? `<span translate="no">${FRL() ? ` · ${esc(RG.name)} : ${sgC((RG.v - 1) * 100, 1).replace('.', ',')} % face au national` : ` · ${esc(RG.name)}: ${sgC((RG.v - 1) * 100, 1)} % against the national profile`}</span>` : '')),
      _fuelKpi('Costs to cover', f2(cost), '€/MWh', vsC(imb - nat, '€', `écarts, moyenne nationale (${f2(nat)})`, `imbalance, national average (${f2(nat)})`) + `imbalance ${f2(imb)} + fees ${f2(S.feeMWh + feeMonthMWh)} + margin ${f2(S.margin)}`),
      _fuelKpi('Selfee margin, P10', sim ? f2(sim.p10) : '–', '€/MWh', sim ? vsC(sim.p10 - S.margin, '€', `marge visée (${f2(S.margin)})`, `target margin (${f2(S.margin)})`) + `P50 ${f2(sim.p50)} · P90 ${f2(sim.p90)} · loss in ${Math.round(sim.loss * 100)} % of years` : '', null, 'up'),
      _fuelKpi('M0 level priced', f2(sol.L), '€/MWh', vsCp(sol.L, calW, `Cal pondéré (${f2(calW)})`, `weighted Cal (${f2(calW)})`) + (M0Y && BASE() ? (FRL() ? `M0 non pondéré (AO PPE3 Neutre) : Cal ${M0Y[0].y}–${M0Y[M0Y.length - 1].y} × ${f1(kB * 100).replace('.', ',')} %` : `unweighted M0 (AO PPE3 Neutre): Cal ${M0Y[0].y}–${M0Y[M0Y.length - 1].y} × ${f1(kB * 100)} %`)
        : M0Y ? (FRL() ? `Cal ${M0Y[0].y}–${M0Y[M0Y.length - 1].y} × capture nationale du générateur (v2)` : `Cal ${M0Y[0].y}–${M0Y[M0Y.length - 1].y} × national capture of the generator (v2)`) : L ? `expected from the forwards, next ${fc.n} months, weighted by output` : 'average of the months used'))].join('');
    const m0t = $('pp-cr-m0y');
    if (m0t) m0t.innerHTML = M0Y && BASE() ? `<div class="table-scroll"><table class="data-table"><thead><tr><th style="text-align:left">${FRL() ? 'Année' : 'Year'}</th><th>Cal €/MWh</th><th>${FRL() ? 'M0 non pondéré attendu' : 'Unweighted M0 expected'}</th><th>${FRL() ? 'M0 de la filière attendu' : 'M0 of the technology expected'}</th><th>${FRL() ? 'Filière ÷ non pondéré' : 'Technology ÷ unweighted'}</th></tr></thead><tbody>${M0Y.map(r => `<tr><td style="text-align:left">${r.y}</td><td>${f2(r.fwd)}</td><td>${f2(r.m0)}</td><td>${f2(r.m0t)}</td><td>${f1(r.m0t / r.m0 * 100)} %</td></tr>`).join('')}</tbody></table></div><div class="fuel-note">${FRL() ? `M0 non pondéré attendu = le Cal de l’année × ${f1(kB * 100).replace('.', ',')} % : le rapport constaté sur les mois retenus entre le M0 non pondéré de chaque mois, pondéré par la production du parc, et le prix moyen de toutes les heures (le M0 écarte les prix négatifs ; un parc solaire produit surtout les mois où il est bas). M0 de la filière attendu = le Cal × le taux de capture national du générateur de scénarios (la méthode publiée) : c’est lui qui porte la cannibalisation à venir. Le parc est valorisé à son écart passé au M0 de sa filière × ce M0 attendu ; A et B sont fixés sur la moyenne de la période pricée.` : `Unweighted M0 expected = the Cal of the year × ${f1(kB * 100)} %: the ratio seen on the months kept between each month's unweighted M0, weighted by the park's output, and the mean price of all hours (the M0 leaves negative prices out; a solar park produces mostly in the months when it is low). M0 of the technology expected = the Cal × the national capture rate of the scenario generator (the published method): it carries the cannibalisation to come. The park is valued at its past gap to the M0 of its technology × that expected M0; A and B are set at the average of the period priced.`}</div>`
      : M0Y ? `<div class="table-scroll"><table class="data-table"><thead><tr><th style="text-align:left">Year</th><th>Cal €/MWh</th><th>National capture</th><th>M0 expected</th><th>M0 P10</th><th>M0 P90</th></tr></thead><tbody>${M0Y.map(r => `<tr><td style="text-align:left">${r.y}</td><td>${f2(r.fwd)}</td><td>${f1(r.capture * 100)} %</td><td>${f2(r.m0)}</td><td>${f2(r.p10)}</td><td>${f2(r.p90)}</td></tr>`).join('')}</tbody></table></div><div class="fuel-note">${FRL() ? `M0 attendu = le Cal de l’année (lu mois par mois) × le taux de capture national de la filière donné par le générateur de scénarios (la méthode publiée), avec arrêt sous ${f2(stopT(st)).replace('.', ',')} €/MWh ; P10 et P90 tirés de son Monte-Carlo complet. Les A et B du contrat sont fixés sur la moyenne du ténor.` : `M0 expected = the Cal of the year (read month by month) × the national capture rate of the technology from the scenario generator (the published method), stopping below ${f2(stopT(st))} €/MWh; P10 and P90 from its full Monte Carlo. The contract's A and B are set at the tenor's average.`}</div>` : '';
    // the three formulas side by side
    const fx = f => { const s = simAll[f]; return `<tr${f === S.formula ? ' style="font-weight:600"' : ''}><td style="text-align:left">${f === 'a' ? 'A % × M0' : f === 'b' ? 'M0 − B' : 'A % × M0 − B'}</td><td>${fm(f)}</td><td>${s ? f2(s.p10) : '–'}</td><td>${s ? f2(s.p50) : '–'}</td><td>${s ? f2(s.p90) : '–'}</td><td>${s ? f2(s.p90 - s.p10) : '–'}</td><td>${s ? Math.round(s.loss * 100) + ' %' : '–'}</td></tr>`; };
    host.innerHTML = `<div class="fuel-grid-2"><div class="chart-container fuel-card"><div class="fuel-card-head"><div><div class="table-title">The three formulas, same expected margin</div><div class="fuel-card-sub">Selfee margin per MWh in a contract year · 4,000 years drawn month by month from ${esc(yrs.join(', '))}, scaled to the M0 level priced</div></div></div>
      <div class="table-scroll"><table class="data-table"><thead><tr><th style="text-align:left">Formula</th><th>Parameters</th><th>P10</th><th>P50</th><th>P90</th><th>Spread</th><th>Loss years</th></tr></thead><tbody>${['a', 'b', 'ab'].map(fx).join('')}</tbody></table></div>
      <div class="fuel-note">Same target margin for the three: they differ by who carries what. <b>A % × M0</b>: Selfee keeps a share of every euro, its margin rises and falls with prices. <b>M0 − B</b>: fixed discount, Selfee carries the gap between the park and the M0 in euros, which widens when prices are high. <b>A % × M0 − B</b>${FRL() ? ` : A porte tout ce qui varie avec le marché (l’écart du parc à l’indice, capture comprise, et les écarts : ${f1(sol.out.ab.A * 100).replace('.', ',')} %), B ce qui reste fixe (marge et frais : ${f2(sol.out.ab.B).replace('.', ',')} €/MWh). Sur les mois retenus, le prix du parc suit ${f1(sol.hedge.a * 100).replace('.', ',')} % du M0 (régression).` : `: A holds everything that moves with the market (the park's gap to the index, capture included, and imbalance: ${f1(sol.out.ab.A * 100)} %), B what stays fixed (margin and fees: ${f2(sol.out.ab.B)} €/MWh). On the months kept the park's price follows ${f1(sol.hedge.a * 100)} % of the M0 (regression).`}</div></div>
      <div class="chart-container fuel-card"><div class="fuel-card-head"><div><div class="table-title">Park price against the M0, month by month</div><div class="fuel-card-sub">€/MWh · ${esc(P.name)}${BASE() ? (FRL() ? ' · M0 non pondéré (AO PPE3 Neutre)' : ' · unweighted M0 (AO PPE3 Neutre)') : ''}${S.stop ? (FRL() ? ' · parc arrêté aux prix < 0' : ' · park stopped at prices < 0') : ''}</div></div><span class="source-badge">CRE · ENTSO-E</span></div><div style="position:relative;height:280px"><canvas id="pp-cr-chart" style="width:100%;height:280px"></canvas></div></div></div>
      <div class="chart-container fuel-card" style="margin-top:12px"><div class="fuel-card-head"><div><div class="table-title">${FRL() ? 'De quoi est faite la décote de M0 − B' : 'What the discount of M0 − B is made of'}</div><div class="fuel-card-sub">${FRL() ? `€/MWh · au niveau de M0 valorisé (${f2(sol.L).replace('.', ',')} €/MWh)` : `€/MWh · at the M0 level priced (${f2(sol.L)} €/MWh)`}</div></div></div>
      <div class="table-scroll"><table class="data-table"><thead><tr><th style="text-align:left">${FRL() ? 'Composante' : 'Component'}</th><th>€/MWh</th><th style="text-align:left">${FRL() ? 'Lecture' : 'Reading'}</th></tr></thead><tbody>${parts.map(x => `<tr><td style="text-align:left">${esc(x[0])}</td><td>${f2(x[1])}</td><td style="text-align:left">${esc(x[2])}</td></tr>`).join('')}<tr style="font-weight:600"><td style="text-align:left">B</td><td>${f2(sol.out.b.B)}</td><td style="text-align:left">M0 ${sB(sol.out.b.B)} €/MWh</td></tr></tbody></table></div>
      <div class="fuel-note">${FRL() ? 'Écarts, frais et marge ne dépendent pas des prix ; les autres lignes sont des écarts de capture en euros, qui grossissent quand les prix montent.' : 'Imbalance, fees and margin do not depend on prices; the other lines are capture gaps in euros, which widen when prices rise.'}${S.region && P.own ? (FRL() ? ' Région ignorée : la courbe du parc porte déjà son lieu.' : ' Region ignored: the park’s curve already carries its location.') : ''}</div></div>
      ${regTable}
      <details class="pp-fold" style="margin-top:12px"><summary>Year by year: what each formula would have paid and earned</summary>${yearTable(all, sol, imb, feeMonthMWh)}</details>
      <div class="fuel-note">${FRL() ? `Comment A et B sont fixés : la valeur de marché du parc par MWh (production × prix day-ahead de chaque heure${S.stop ? ', heures à prix négatif non produites, comme le M0 les écarte (les heures à 0 € comptent, à 0)' : ''}) face au ${BASE() ? 'M0 non pondéré de l’AO PPE3 Neutre (moyenne des prix day-ahead positifs ou nuls du mois, la même pour toutes les filières ; ' : 'M0 de la filière ('}CRE, estimation PowerKlock pour les mois pas encore publiés), sur les mois retenus ; l’écart est appliqué en proportion du niveau de M0 retenu, pour qu’une décote B apprise sur des prix hauts ne soit pas reportée sur un marché moins cher. Écarts : coût national ${tech === 'solar' ? 'solaire' : tech === 'wind' ? 'éolien' : tech} sur les 12 derniers mois (${f2(nat)} €/MWh, ENTSO-E) × ${f1(S.imbF)} pour un parc seul, sauf saisie.${RG ? ` Région : l’écart de capture ${tech === 'solar' ? 'solaire' : 'éolien'} de ${RG.name} face au national (production régionale RTE éCO2mix × prix day-ahead, ODRÉ, ${yrsK[0]}–${yrsK[yrsK.length - 1]}, dernière année provisoire) est appliqué au profil national ; un parc seul s’écarte de sa région.` : ''} Les coûts fixes mensuels sont répartis sur ${f0(S.vol)} MWh par an. Non modélisés : le complément lui-même (versé par l’État au producteur), les règles de chaque génération de contrat aux prix négatifs (indemnisation de l’arrêt), les garanties de capacité et les GO (celles d’un parc soutenu reviennent à l’État).${BASE() ? ' AO PPE3 Neutre : la prime pour prix négatifs et sa franchise ne sont pas modélisées, et les mois passés sont rejoués avec le M0 non pondéré publié par la CRE, comme si le contrat avait existé.' : ''}` : `How A and B are set: the park's market value per MWh (output × day-ahead price of each hour${S.stop ? ', hours at negative prices not produced, as the M0 leaves them out (hours at 0 € count, at 0)' : ''}) against the ${BASE() ? 'unweighted M0 of the AO PPE3 Neutre (mean of the month’s day-ahead prices at or above zero, the same for every technology; ' : 'M0 of the technology ('}CRE, PowerKlock estimate for months not yet published), on the months kept; the gap is applied as a ratio to the M0 level priced, so a discount B learned on high prices is not carried into a cheaper market. Imbalance: national ${tech} cost over the last 12 months (${f2(nat)} €/MWh, ENTSO-E) × ${f1(S.imbF)} for a single park, unless entered.${RG ? ` Region: the ${tech} capture gap of ${RG.name} against the national one (RTE éCO2mix regional output × day-ahead price, ODRÉ, ${yrsK[0]}–${yrsK[yrsK.length - 1]}, last year provisional) is applied to the national profile; a single park differs from its region.` : ''} Fixed costs per month are spread over ${f0(S.vol)} MWh a year. Not modelled: the complément itself (paid by the State to the producer), the rules of each contract generation at negative prices (compensation for stopping), capacity guarantees and GOs (those of a supported park belong to the State).${BASE() ? ' AO PPE3 Neutre: the negative-price premium and its allowance are not modelled, and past months are replayed with the unweighted M0 published by the CRE, as if the contract had existed.' : ''}`}</div>`;
    chart(all, rows);
  }
  function yearTable(all, sol, imb, feeMonthMWh) {
    const Y = {}; all.forEach(r => { const y = r.ym.slice(0, 4), o = Y[y] || (Y[y] = { e: 0, v: 0, m: 0, n: 0, neg: 0, est: false }); o.e += r.e; o.v += r.v; o.m += r.m0 * r.e; o.n++; o.neg += r.eNeg; if (r.src !== 'CRE') o.est = true; });
    const mg = (y, f) => { let e = 0, g = 0; all.filter(r => r.ym.startsWith(y)).forEach(r => { e += r.e; g += r.e * (r.price * sol.rel - pay(f, sol.out[f].A, sol.out[f].B, r.m0) - imb - S.feeMWh - feeMonthMWh); }); return g / e; };
    return `<div class="table-scroll"><table class="data-table"><thead><tr><th style="text-align:left">Year</th><th>Months</th><th>Park €/MWh</th><th>M0 €/MWh</th><th>Park ÷ M0</th><th>Output at < 0 €</th><th>Margin A %</th><th>Margin M0 − B</th><th>Margin A % − B</th></tr></thead><tbody>${Object.keys(Y).sort().map(y => { const o = Y[y];
      return `<tr><td style="text-align:left">${y}${o.est ? ' <span style="color:var(--tx3)">· M0 partly estimated</span>' : ''}</td><td>${o.n}</td><td>${f2(o.v / o.e)}</td><td>${f2(o.m / o.e)}</td><td>${f1(o.v / o.m * 100)} %</td><td>${f1(o.neg / (o.e + (S.stop ? o.neg : 0)) * 100)} %</td>${['a', 'b', 'ab'].map(f => { const v = mg(y, f); return `<td style="color:${v < 0 ? '#ED6965' : 'inherit'}">${f2(v)}</td>`; }).join('')}</tr>`; }).join('')}</tbody></table></div>
      <div class="fuel-note">Margins in €/MWh with the parameters above, replayed on each past year (2022: prices of the gas crisis). Years outside the window used for A and B show how the formula would have held in another market.</div>`;
  }
  function chart(all, rows) {
    const kept = new Set(rows.map(r => r.ym));
    (window.pkPpaChart || _fuelChart)('pp-cr-chart', { type: 'line', data: { labels: all.map(r => r.ym), datasets: [
      { label: 'Park market value (€/MWh)', data: all.map(r => +r.price.toFixed(2)), borderColor: LAST.tech === 'solar' ? '#FBBF24' : '#14D3A9', borderWidth: 2, pointRadius: all.map(r => kept.has(r.ym) ? 2 : 0) },
      { label: 'M0 (€/MWh)', data: all.map(r => +r.m0.toFixed(2)), borderColor: '#7FC8F8', borderWidth: 1.6, borderDash: [5, 3], pointRadius: 0 },
      { type: 'bar', label: 'Park ÷ M0 − 1 (%)', data: all.map(r => +((r.ratio - 1) * 100).toFixed(1)), backgroundColor: all.map(r => r.ratio < 1 ? 'rgba(237,105,101,.45)' : 'rgba(20,211,169,.4)'), yAxisID: 'y1' }] },
      options: _fuelOpts({ scales: { x: _fuelXAxis(), y: _fuelAxis('€/MWh'), y1: _fuelAxis('% vs M0', { position: 'right', grid: { display: false } }) } }) }, 'cr-park-vs-m0');
  }
  function bind() {
    const num = (id, k) => { const e = $(id); if (!e) return; e.value = S[k] == null ? '' : S[k]; e.addEventListener('change', () => { S[k] = e.value === '' ? null : +e.value; run(); }); };
    const sel = (id, k) => { const e = $(id); if (!e) return; e.value = S[k]; e.addEventListener('change', () => { S[k] = e.value; run(); }); };
    num('pp-cr-margin', 'margin'); num('pp-cr-fee', 'feeMWh'); num('pp-cr-feem', 'feeMonth'); num('pp-cr-imb', 'imb'); num('pp-cr-imbf', 'imbF'); num('pp-cr-vol', 'volIn');
    sel('pp-cr-formula', 'formula'); sel('pp-cr-years', 'years'); sel('pp-cr-level', 'level'); sel('pp-cr-ref', 'ref'); sel('pp-cr-region', 'region');
    const st = $('pp-cr-stop'); if (st) { st.checked = S.stop; st.addEventListener('change', () => { S.stop = st.checked; run(); }); }
  }
  S.level = 'v2'; S.volIn = null;
  document.addEventListener('DOMContentLoaded', bind);
  document.addEventListener('pk-ppa-run', () => { if ($('hs-pp-cr') && $('hs-pp-cr').offsetParent) run(); });
  document.addEventListener('pk-view', e => { if (e.detail && e.detail.key === 'ppapricer' && /M0/.test(e.detail.label)) setTimeout(run, 50); });
  window.PKPpaCR = { run, state: S, last: () => LAST };
})();

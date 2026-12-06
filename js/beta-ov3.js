// ════════════════════════════════════════════════════════════════════
// BETA · three mockups of a section's entry page (owner, 6 Dec. 2026: the current overviews do not convince; « plusieurs
// maquettes inspirées de sites similaires »). Loaded by js/beta.js only with ?beta=1&ov=a|b|c, on two sections:
// Électricité (#markets/spot/overview) and ENR & PPA (#renewables/overview). Without ?ov= the current version stays.
//   a « Monitor » (terminal style): what moved, one watch table (one row per figure, grouped by page), what to watch
//   b « Cards » (grid style): what moved, one card per page with its big figure, change and a small chart
//   c « Story » (editorial style): one headline sentence, four key figures, one hero chart, a short « Explorer » list
// Every figure comes from the data files the pages already read (named in each block and in « Méthode et sources »).
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  if (!window.PKBeta || !PKBeta.on) return;
  const OV = (/[?&]ov=([abc])\b/.exec(location.search) || [])[1];
  if (!OV) return;
  const EN = !!(window.PKI18n && PKI18n.lang === 'en');
  const T = (fr, en) => (EN ? en : fr);
  const LOC = EN ? 'en-GB' : 'fr-FR';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ok = v => v != null && isFinite(v);
  const nf = (v, d = 1) => !ok(v) ? '–' : Number(v).toLocaleString(LOC, { minimumFractionDigits: d, maximumFractionDigits: d });
  const sg = (v, d = 1) => !ok(v) ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v), d);
  const get = u => fetch(u, { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
  const getText = u => fetch(u, { cache: 'no-cache' }).then(r => (r.ok ? r.text() : '')).catch(() => '');
  const dm = iso => iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '';
  const dmy = iso => iso ? dm(iso) + '/' + iso.slice(0, 4) : '';
  const day = (off = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() + off * 864e5));
  const shift = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);
  const MON = EN ? ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
    : ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const MS = EN ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] : ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  const monName = k => MON[+k.slice(5, 7) - 1];
  const mfmt = k => MS[+k.slice(5, 7) - 1] + ' ' + k.slice(2, 4);
  const UI = () => PKBeta.ui || {};
  const avg = a => { const v = a.filter(ok); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
  const pct = (a, b) => ok(a) && ok(b) && b ? (a / b - 1) * 100 : null;
  // a change as the site writes it (« ▲ +1,2 % »): js/kpi-tone.js colours it (rise red, fall green, grey under 0.5 %)
  const chgP = x => ok(x) ? (x > 0 ? '▲ +' : x < 0 ? '▼ −' : '= ') + nf(Math.abs(x), Math.abs(x) < 10 ? 2 : 1) + ' %' : '';
  const chgA = (x, u, d = 1) => ok(x) ? (x > 0 ? '▲ +' : x < 0 ? '▼ −' : '= ') + nf(Math.abs(x), d) + (u ? ' ' + u : '') : '';
  const chgSpan = (txt, vs) => txt ? '<span class="pkb-ov3-c">' + txt + '</span>' + (vs ? '<span class="pkb-ov3-vs">' + vs + '</span>' : '') : '<span class="pkb-ov3-vs">–</span>';
  // a change inside a sentence: the figure coloured, steady (under 0.5 %) left plain
  const inl = (x, txt) => '<b class="' + (!ok(x) || Math.abs(x) < 0.5 ? '' : x > 0 ? 'pkb-up' : 'pkb-dn') + '">' + txt + '</b>';
  const verbP = (x, f) => !ok(x) ? '' : Math.abs(x) < 0.5 ? T('est stable', 'is steady') : (x > 0 ? T(f ? 'gagne ' : 'progresse de ', f ? 'gains ' : 'rises ') : T(f ? 'perd ' : 'recule de ', f ? 'loses ' : 'falls ')) + inl(x, nf(Math.abs(x), Math.abs(x) < 10 ? 1 : 0) + ' %');
  const ZN = { FR: ['France', 'France'], DE_LU: ['Allemagne', 'Germany'], BE: ['Belgique', 'Belgium'], NL: ['Pays-Bas', 'Netherlands'], ES: ['Espagne', 'Spain'], PT: ['Portugal', 'Portugal'],
    IT_NORD: ['Italie Nord', 'Italy North'], IT_SICI: ['Sicile', 'Sicily'], CH: ['Suisse', 'Switzerland'], AT: ['Autriche', 'Austria'], DK_W: ['Danemark Ouest', 'Denmark West'], DK_E: ['Danemark Est', 'Denmark East'],
    NO_1: ['Norvège NO1', 'Norway NO1'], SE: ['Suède', 'Sweden'], FI: ['Finlande', 'Finland'], PL: ['Pologne', 'Poland'], CZ: ['Tchéquie', 'Czechia'], SK: ['Slovaquie', 'Slovakia'], HU: ['Hongrie', 'Hungary'],
    SI: ['Slovénie', 'Slovenia'], HR: ['Croatie', 'Croatia'], RO: ['Roumanie', 'Romania'], BG: ['Bulgarie', 'Bulgaria'], GR: ['Grèce', 'Greece'], RS: ['Serbie', 'Serbia'], ME: ['Monténégro', 'Montenegro'],
    MK: ['Macédoine du Nord', 'North Macedonia'], LT: ['Lituanie', 'Lithuania'], LV: ['Lettonie', 'Latvia'], EE: ['Estonie', 'Estonia'] };
  const zn = c => ZN[c] ? T(ZN[c][0], ZN[c][1]) : c;
  const zcol = c => (typeof window.zoneColor === 'function' ? window.zoneColor(c) : null) || '#B8C9D9';
  const css = n => { try { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); } catch (_) { return ''; } };
  const ICO = {
    spot: '<path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/>', eu: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    neg: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>', fwd: '<polyline points="3 17 9 11 13 15 21 7"/><polyline points="14 7 21 7 21 14"/>',
    ppa: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h2M12 11h2M8 15h2M12 15h2"/>', capture: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4"/>',
    m0: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>', go: '<path d="M12 3 4 7v5c0 5 3.5 8 8 9 4.5-1 8-4 8-9V7z"/><path d="m9 12 2 2 4-4"/>',
    cap: '<rect x="3" y="12" width="4" height="8"/><rect x="10" y="8" width="4" height="12"/><rect x="17" y="4" width="4" height="16"/>', prod: '<path d="M12 3v9l7 4"/><circle cx="12" cy="12" r="9"/>',
  };
  const svg = (k, s = 16) => '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="var(--cat-power)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICO[k] || '') + '</svg>';
  // a sparkline: straight lines between the points that exist, the last point marked
  function spark(vals, w = 104, h = 26) {
    const pts = vals.map((v, i) => [i, v]).filter(p => ok(p[1])); if (pts.length < 2) return '';
    const lo = Math.min(...pts.map(p => p[1])), hi = Math.max(...pts.map(p => p[1])), r = hi - lo || 1, n = vals.length - 1 || 1;
    const xy = pts.map(([i, v]) => [(i / n * (w - 4) + 2).toFixed(1), (3 + (hi - v) / r * (h - 6)).toFixed(1)]);
    const l = xy[xy.length - 1];
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" aria-hidden="true"><polyline points="' + xy.map(p => p.join(',')).join(' ') + '" fill="none" stroke="var(--cat-power)" stroke-width="1.4" stroke-linejoin="round"/>' +
      '<circle cx="' + l[0] + '" cy="' + l[1] + '" r="2.2" fill="var(--cat-power)"/></svg>';
  }
  // the « value n days ago » of a dated series [[iso, v]…]: the nearest earlier point
  const before = (pts, n) => { if (!pts.length) return null; const d = shift(pts[pts.length - 1][0], -n), e = pts.filter(x => x[0] <= d); return e.length ? e[e.length - 1] : null; };
  // « the highest since … »: the last earlier point at least as high (or low) as the last one
  const since = (pts, up) => { const l = pts[pts.length - 1]; if (!l) return null; for (let i = pts.length - 2; i >= 0; i--) if (up ? pts[i][1] >= l[1] : pts[i][1] <= l[1]) return pts[i][0]; return 'all'; };

  // ═══ Électricité: the data ═══
  async function elecData() {
    const Z = UI().zone ? UI().zone() : { zc: 'FR', bz: 'FR', fwd: 'FR', name: 'France' };
    const bz = Z.bz, nb = bz === 'DE_LU' ? 'FR' : 'DE_LU', fwdC = Z.fwd || 'FR', fwdName = Z.fwd ? Z.name : 'France', fwdU = fwdC === 'UK' ? '£/MWh' : '€/MWh';
    const d0 = day(0), Y = +d0.slice(0, 4), m = +d0.slice(5, 7);
    const months = [...Array(13)].map((_, i) => new Date(Date.UTC(Y, m - 1 - i, 15)).toISOString().slice(0, 7)).reverse();
    const [dT, dTm, dY, neg, fm, chain, gm, ev, ...mon] = await Promise.all([get('data/history/daily/' + d0 + '.json'), get('data/history/daily/' + day(1) + '.json'),
      get('data/history/daily/' + day(-1) + '.json'), get('data/history/neg_profile.json'), get('data/fr_market.json'), get('data/history/fr_market_calchain.json'),
      get('data/history/genmix_daily/' + Y + '.json'), get('data/events.json')].concat(months.map(k => get('data/history/monthly/' + k + '.json'))));
    // every zone, day by day over 13 months (delivery days, Paris time; the published daily average)
    const ser = {};
    mon.forEach(f => f && f.zones && Object.entries(f.zones).forEach(([k, a]) => { (ser[k] = ser[k] || []).push(...(a || []).filter(x => x.d <= d0)); }));
    Object.values(ser).forEach(a => a.sort((x, y) => x.d < y.d ? -1 : 1));
    if (dT && dT.zones) Object.entries(dT.zones).forEach(([k, z]) => { if (!z || !ok(z.avg)) return; const a = ser[k] = ser[k] || []; if (!a.length || a[a.length - 1].d < d0) a.push({ d: d0, avg: z.avg, negH: z.negH, min: z.min, max: z.max }); });
    const zt = (d, k) => d && d.zones && d.zones[k] && ok(d.zones[k].avg) ? d.zones[k].avg : null;
    const t = zt(dT, bz), y = zt(dY, bz), tm = zt(dTm, bz), tN = zt(dT, nb), yN = zt(dY, nb);
    const both = dT && dY && dT.zones && dY.zones ? Object.keys(dT.zones).filter(k => ok(zt(dT, k)) && ok(zt(dY, k))) : [];
    const eu = avg(both.map(k => zt(dT, k))), euY = avg(both.map(k => zt(dY, k)));
    const pts = k => (ser[k] || []).map(x => [x.d, x.avg]);
    const main = pts(bz), main30 = main.slice(-30), main60 = main.slice(-60, -30);
    const nbMap = new Map(pts(nb)), gapPts = main.filter(p => nbMap.has(p[0])).map(p => [p[0], p[1] - nbMap.get(p[0])]), gap30 = gapPts.slice(-30);
    // Europe: the mean of the zones day by day
    const euDays = {}; Object.values(ser).forEach(a => a.forEach(x => { if (ok(x.avg)) (euDays[x.d] = euDays[x.d] || []).push(x.avg); }));
    const euPts = Object.keys(euDays).sort().map(d => [d, avg(euDays[d])]).slice(-30);
    // the neighbours over 30 days (the hero chart of Story)
    const NB = ['FR', 'DE_LU', 'BE', 'NL', 'ES', 'IT_NORD', 'CH'].filter(k => k !== bz).slice(0, 6);
    const days30 = main30.map(p => p[0]);
    const nbMean = days30.map(d => avg(NB.map(k => { const x = (ser[k] || []).find(q => q.d === d); return x ? x.avg : null; })));
    const nb60 = main60.map(p => avg(NB.map(k => { const x = (ser[k] || []).find(q => q.d === p[0]); return x ? x.avg : null; })));
    // the biggest move of the day among the zones
    // the biggest move of the day among the zones, in €/MWh (a zone near zero would win every ranking in %)
    const mover = both.map(k => ({ k, v: zt(dT, k), a: zt(dT, k) - zt(dY, k), x: Math.abs(zt(dY, k)) > 5 ? pct(zt(dT, k), zt(dY, k)) : null })).filter(o => ok(o.x)).sort((a, b) => Math.abs(b.a) - Math.abs(a.a))[0];
    // records: zones at their highest or lowest of 13 months today
    const rec = Object.keys(ser).map(k => { const p = pts(k); if (p.length < 200 || p[p.length - 1][0] !== d0) return null; const hiS = since(p, true), loS = since(p, false);
      const old = s => s === 'all' || (s && s < shift(d0, -90)); return old(hiS) ? { k, up: true, s: hiS, v: p[p.length - 1][1] } : old(loS) ? { k, up: false, s: loS, v: p[p.length - 1][1] } : null; }).filter(Boolean);
    // unusual: today more than two standard deviations away from the zone's 30 previous days
    const odd = Object.keys(ser).map(k => { const p = pts(k); if (p.length < 31 || p[p.length - 1][0] !== d0) return null; const b = p.slice(-31, -1).map(x => x[1]), mu = avg(b), sd = Math.sqrt(avg(b.map(v => (v - mu) ** 2)));
      const zz = sd > 1 ? (p[p.length - 1][1] - mu) / sd : 0; return Math.abs(zz) >= 2 ? { k, z: zz, v: p[p.length - 1][1], mu } : null; }).filter(Boolean).sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
    // negative hours
    const nz = neg && neg.zones && neg.zones[bz], nzD = neg && neg.zones && neg.zones.DE_LU;
    const ytd = (z, yr) => z && z[yr] && z[yr].mh ? z[yr].mh.slice(0, m).flat().reduce((s, v) => s + (+v || 0), 0) : null;
    const nY = ytd(nz, Y), nP = ytd(nz, Y - 1), dY_ = ytd(nzD, Y), dP = ytd(nzD, Y - 1);
    const mSum = (z, yr, mi) => z && z[yr] && z[yr].mh && z[yr].mh[mi] ? z[yr].mh[mi].reduce((s, v) => s + (+v || 0), 0) : null;
    const neg12 = months.slice(1).map(k => [k + '-15', mSum(nz, +k.slice(0, 4), +k.slice(5, 7) - 1)]);
    const dd = d0.slice(8, 10), ly = (Y - 1) + d0.slice(4, 8);
    const mtd = (ser[bz] || []).filter(x => x.d.slice(0, 7) === d0.slice(0, 7)).reduce((s, x) => s + (+x.negH || 0), 0);
    const mtdLY = (ser[bz] || []).filter(x => x.d.slice(0, 8) === ly && x.d.slice(8, 10) <= dd).reduce((s, x) => s + (+x.negH || 0), 0);
    const lastNeg = [...(ser[bz] || [])].reverse().find(x => +x.negH > 0);
    const negToday = dT && dT.zones ? Object.entries(dT.zones).filter(([, z]) => z && +z.negH > 0).map(([k, z]) => [k, +z.negH]).sort((a, b) => b[1] - a[1]) : [];
    const negTom = dTm && dTm.zones ? Object.entries(dTm.zones).filter(([, z]) => z && +z.negH > 0).map(([k, z]) => [k, +z.negH]).sort((a, b) => b[1] - a[1]) : [];
    // forwards
    const curve = c => { const o = {}; ((fm && ((fm.countries && fm.countries[c] && fm.countries[c].forwardCurve) || (c === 'FR' && fm.forwardCurve))) || []).forEach(x => { o[x.tenor] = x; }); return o; };
    const fc = curve(fwdC), fcD = curve(fwdC === 'DE' ? 'FR' : 'DE');
    const chainPts = (c, yr) => { const s = chain && chain[c] && chain[c].years && chain[c].years[String(yr)]; return s ? s.dates.map((d, i) => [d, s.values[i]]).filter(p => ok(p[1])) : []; };
    const cal = chainPts(fwdC, Y + 1), calD = chainPts(fwdC === 'DE' ? 'FR' : 'DE', Y + 1), cal2 = chainPts(fwdC, Y + 2);
    const lab = c => c && c.contract ? c.contract.replace(/^\S+\s+/, '').replace(/\s+base$/, '').replace(/^Cal(\d)/, 'Cal $1') : '';
    // the French mix of yesterday (the last whole day), Energy-Charts
    const gz = gm && gm.zones && gm.zones[bz], gi = gz ? gz.days.lastIndexOf(day(-1)) : -1;
    const mix = gi >= 0 ? (gm.fuels || []).map(f => [f, gz[f] && gz[f][gi]]).filter(x => ok(x[1]) && x[1] > 0) : [];
    const evs = ((ev && ev.items) || []).filter(x => x.date >= d0).sort((a, b) => a.date < b.date ? -1 : 1);
    return { Z, bz, nb, fwdC, fwdName, fwdU, d0, Y, m, t, y, tm, tN, yN, eu, euY, both, main30, main60, gap30, euPts, NB, days30, nbMean, nb60, ser, mover, rec, odd,
      nY, nP, dY_, dP, neg12, mtd, mtdLY, lastNeg, negToday, negTom, fc, fcD, cal, calD, cal2, lab, mix, mixDay: day(-1), evs };
  }

  // ═══ Électricité: the model drawn by the three variants ═══
  function elecModel(D) {
    const { Z, d0, Y, fc, fcD, fwdName, fwdU } = D, y1 = fc['Y+1'], m1 = fc['M+1'], y2 = fc['Y+2'], yD = fcD['Y+1'];
    const nbName = zn(D.nb), dName = D.fwdC === 'DE' ? 'France' : T('Allemagne', 'Germany');
    const gT = ok(D.t) && ok(D.tN) ? D.t - D.tN : null, gY = ok(D.y) && ok(D.yN) ? D.y - D.yN : null;
    const R = 'markets/spot', RN = 'markets/spot/negative', RF = 'markets/forwards';
    const last = a => a.length ? a[a.length - 1] : null;
    const rows = [
      { page: 'Day-ahead', route: R, l: T('Spot ', 'Spot ') + Z.name + ' · ' + dm(d0), v: nf(D.t), u: '€/MWh', c: chgP(pct(D.t, D.y)), vs: T('vs veille', 'vs day before'), s: D.main30.map(p => p[1]), per: T('30 j', '30 d') },
      { page: 'Day-ahead', route: R, l: T('Spot ', 'Spot ') + Z.name + T(' · demain ', ' · tomorrow ') + dm(day(1)), v: ok(D.tm) ? nf(D.tm) : T('vers 13 h', 'about 1 pm'), u: ok(D.tm) ? '€/MWh' : '', c: chgP(pct(D.tm, D.t)), vs: ok(D.tm) ? T('vs aujourd’hui', 'vs today') : '' },
      { page: 'Day-ahead', route: R, l: T('Spot ', 'Spot ') + nbName + ' · ' + dm(d0), v: nf(D.tN), u: '€/MWh', c: chgP(pct(D.tN, D.yN)), vs: T('vs veille', 'vs day before'), s: (D.ser[D.nb] || []).slice(-30).map(x => x.avg), per: T('30 j', '30 d') },
      { page: 'Day-ahead', route: R, l: T('Europe · moyenne de ', 'Europe · average of ') + D.both.length + ' zones', v: nf(D.eu), u: '€/MWh', c: chgP(pct(D.eu, D.euY)), vs: T('vs veille', 'vs day before'), s: D.euPts.map(p => p[1]), per: T('30 j', '30 d') },
      { page: 'Day-ahead', route: R, l: T('Écart ', 'Gap ') + Z.name + ' − ' + nbName, v: sg(gT), u: '€/MWh', c: chgA(ok(gT) && ok(gY) ? gT - gY : null, '€/MWh'), vs: T('vs veille', 'vs day before'), s: D.gap30.map(p => p[1]), per: T('30 j', '30 d') },
      { page: T('Prix négatifs', 'Negative prices'), route: RN, l: T('Heures négatives ', 'Negative hours ') + Z.name + T(' depuis janvier', ' since January'), v: nf(D.nY, 0), u: 'h', c: chgA(ok(D.nY) && ok(D.nP) ? D.nY - D.nP : null, 'h', 0), vs: T('vs ', 'vs ') + (Y - 1) + T(' à date', ' to date'), s: D.neg12.map(p => p[1]), per: T('12 mois', '12 mo') },
      { page: T('Prix négatifs', 'Negative prices'), route: RN, l: T('Heures négatives ', 'Negative hours ') + Z.name + ' · ' + MON[D.m - 1], v: nf(D.mtd, 0), u: 'h', c: chgA(D.mtd - D.mtdLY, 'h', 0), vs: T('vs ', 'vs ') + MS[D.m - 1] + ' ' + (Y - 1) + T(' à date', ' to date') },
      { page: T('Prix négatifs', 'Negative prices'), route: RN, l: T('Heures négatives Allemagne depuis janvier', 'Negative hours Germany since January'), v: nf(D.dY_, 0), u: 'h', c: chgA(ok(D.dY_) && ok(D.dP) ? D.dY_ - D.dP : null, 'h', 0), vs: T('vs ', 'vs ') + (Y - 1) + T(' à date', ' to date') },
      { page: T('Prix à terme', 'Forwards'), route: RF, l: (D.lab(y1) || 'Cal+1') + ' · ' + fwdName, v: nf(y1 && y1.value, 2), u: fwdU, c: chgP(y1 && y1.varD1Pct), vs: T('vs séance préc.', 'vs prev. session'), s: D.cal.slice(-30).map(p => p[1]), per: T('30 séances', '30 sessions') },
      { page: T('Prix à terme', 'Forwards'), route: RF, l: (D.lab(m1) || 'M+1') + ' · ' + fwdName, v: nf(m1 && m1.value, 2), u: fwdU, c: chgP(m1 && m1.varD1Pct), vs: T('vs séance préc.', 'vs prev. session') },
      { page: T('Prix à terme', 'Forwards'), route: RF, l: (D.lab(y2) || 'Cal+2') + ' · ' + fwdName, v: nf(y2 && y2.value, 2), u: fwdU, c: chgP(y2 && y2.varD1Pct), vs: T('vs séance préc.', 'vs prev. session'), s: D.cal2.slice(-30).map(p => p[1]), per: T('30 séances', '30 sessions') },
      { page: T('Prix à terme', 'Forwards'), route: RF, l: (D.lab(yD) || 'Cal+1') + ' · ' + dName, v: nf(yD && yD.value, 2), u: '€/MWh', c: chgP(yD && yD.varD1Pct), vs: T('vs séance préc.', 'vs prev. session'), s: D.calD.slice(-30).map(p => p[1]), per: T('30 séances', '30 sessions') },
    ];
    // what moved: today's spot first, then the biggest of the other moves
    const lead = ok(D.t) ? T('Le spot ', 'The ') + Z.name + T(' du ' + dm(d0) + ' ', ' spot for ' + dm(d0) + ' ') + verbP(pct(D.t, D.y)) + T(' sur la veille, à ', ' from the day before, to ') + '<b>' + nf(D.t) + ' €/MWh</b>' +
      (ok(D.tm) ? T(' ; pour demain, il ', '; for tomorrow it ') + verbP(pct(D.tm, D.t)) + T(' à ', ' to ') + '<b>' + nf(D.tm) + ' €/MWh</b>' : '') + '.' : '';
    const more = [];
    if (D.mover && D.mover.k !== D.bz) more.push([D.mover.x, T('En Europe, le plus fort mouvement du jour : ', 'The biggest move in Europe today: ') + zn(D.mover.k) + ' (' + inl(D.mover.x, sg(D.mover.a) + ' €/MWh') + T(', soit ', ', ') + sg(D.mover.x) + T(' %, à ', ' %, to ') + nf(D.mover.v) + ' €/MWh).']);
    if (y1 && ok(y1.varW1Pct)) more.push([y1.varW1Pct, T('Sur une semaine, le ', 'Over a week, ') + D.lab(y1) + ' ' + fwdName + ' ' + verbP(y1.varW1Pct, true) + ' (' + nf(y1.value, 2) + ' ' + fwdU + ').']);
    if (m1 && ok(m1.varW1Pct)) more.push([m1.varW1Pct, T('Le mois prochain (', 'Next month (') + D.lab(m1) + T(') ', ') ') + verbP(m1.varW1Pct, true) + T(' en une semaine.', ' in a week.')]);
    const eu = pct(D.eu, D.euY); if (ok(eu)) more.push([eu, T('La moyenne européenne ', 'The European average ') + verbP(eu) + T(' sur la veille (', ' from the day before (') + nf(D.eu) + ' €/MWh).']);
    more.sort((a, b) => Math.abs(b[0]) - Math.abs(a[0]));
    const moved = lead + ' ' + more.slice(0, 2).map(x => x[1]).join(' ');
    // to watch
    const watch = [];
    const recM = D.rec.find(r => r.k === D.bz); const recO = D.rec.filter(r => r.k !== D.bz).slice(0, 3);
    if (recM) watch.push(['rec', T('Record', 'Record'), T('Spot ', 'Spot ') + zn(recM.k) + ' ' + T('à ', 'at ') + '<b>' + nf(recM.v) + ' €/MWh</b> : ' + (recM.up ? T('le plus haut', 'the highest') : T('le plus bas', 'the lowest')) + (recM.s === 'all' ? T(' des 13 derniers mois', ' of the last 13 months') : T(' depuis le ', ' since ') + dmy(recM.s)) + '.', 'markets/spot']);
    if (recO.length) watch.push(['rec', T('Record', 'Record'), recO.map(r => zn(r.k) + ' ' + (r.up ? T('au plus haut', 'at its highest') : T('au plus bas', 'at its lowest')) + (r.s === 'all' ? T(' sur 13 mois', ' in 13 months') : T(' depuis le ', ' since ') + dmy(r.s)) + ' (' + nf(r.v) + ')').join(' · ') + '.', 'markets/spot']);
    if (!recM && D.main30.length) { const p = D.main30, hi = Math.max(...p.map(x => x[1])), lo = Math.min(...p.map(x => x[1]));
      watch.push(['rec', T('Niveau', 'Level'), T('Spot ', 'Spot ') + Z.name + T(' sur 30 jours : de ', ' over 30 days: from ') + '<b>' + nf(lo) + '</b>' + T(' à ', ' to ') + '<b>' + nf(hi) + ' €/MWh</b>' + T(' ; aujourd’hui ', '; today ') + nf(D.t) + '.', 'markets/spot']); }
    const nl = a => a.slice(0, 4).map(([k, h]) => zn(k) + ' ' + nf(h, h % 1 ? 2 : 0).replace(/[,.]00$/, '') + ' h').join(', ');
    watch.push(['neg', T('Prix négatifs', 'Negative prices'), (D.negToday.length ? T('Aujourd’hui : ', 'Today: ') + nl(D.negToday) + (D.negToday.length > 4 ? T(' et ', ' and ') + (D.negToday.length - 4) + T(' autres zones', ' other zones') : '') : T('Aucune heure négative aujourd’hui dans les ', 'No negative hour today in the ') + D.both.length + ' zones') +
      (D.negTom.length ? T(' · demain : ', ' · tomorrow: ') + nl(D.negTom) : '') + (D.lastNeg && !D.negToday.some(x => x[0] === D.bz) ? T(' · dernière heure négative en ', ' · last negative hour in ') + Z.name + T(' le ', ' on ') + dmy(D.lastNeg.d) : '') + '.', 'markets/spot/negative']);
    D.odd.filter(o => o.k !== D.bz).slice(0, 3).forEach(o => watch.push(['gap', T('Écart inhabituel', 'Unusual gap'), zn(o.k) + T(' à ', ' at ') + '<b>' + nf(o.v) + ' €/MWh</b>, ' + nf(Math.abs(o.z)) + T(' écarts-types ', ' standard deviations ') + (o.z > 0 ? T('au-dessus', 'above') : T('en dessous', 'below')) + T(' de sa moyenne des 30 jours précédents (', ' its 30 previous days’ average (') + nf(o.mu) + ').', 'markets/spot']));
    if (D.gap30.length > 10) { const g = D.gap30.map(p => p[1]), mu = avg(g.slice(0, -1)), l = g[g.length - 1];
      if (ok(mu) && Math.abs(l - mu) > 15) watch.push(['gap', T('Écart', 'Gap'), T('Écart ', 'Gap ') + Z.name + ' − ' + nbName + T(' à ', ' at ') + '<b>' + sg(l) + ' €/MWh</b>' + T(' contre ', ' against ') + sg(mu) + T(' en moyenne sur 30 jours.', ' on average over 30 days.'), 'markets/spot']); }
    if (!ok(D.tm)) watch.push(['ag', T('Agenda', 'Agenda'), T('Prix day-ahead de demain (', 'Tomorrow’s day-ahead prices (') + dm(day(1)) + T(') : publication vers 13 h.', '): published about 1 pm.'), 'markets/spot']);
    D.evs.slice(0, 3).forEach(e => watch.push(['ag', dmy(e.date), esc(T(e.title[0], e.title[1] || e.title[0])) + ' <span class="pkb-ov3-vs">· ' + esc((e.source && e.source[0]) || '') + '</span>', 'intel/regulation']));
    // cards (Cards): one per page, Day-ahead in two (France with its mix, Europe with its range)
    const mixDef = window.GM_FUEL_META || {}, FUELN = { nuclear: T('nucléaire', 'nuclear'), hydro: T('hydraulique', 'hydro'), wind: T('éolien', 'wind'), solar: T('solaire', 'solar'), fossil: T('fossile', 'fossil'), biomass: T('biomasse', 'biomass'), other: T('autres', 'other') };
    const mixTot = D.mix.reduce((s, x) => s + x[1], 0);
    const mixHTML = D.mix.length ? '<div class="pkb-ovc-mix" title="' + T('Production ', 'Generation ') + Z.name + ' · ' + dm(D.mixDay) + '">' + D.mix.map(([f, v]) => '<s style="flex:' + (v / mixTot).toFixed(4) + ';background:' + ((mixDef[f] && mixDef[f].color) || css('--gen-' + f) || '#8D99AE') + '"></s>').join('') + '</div>' +
      '<div class="pkb-ovc-mixl">' + D.mix.filter(x => x[1] / mixTot >= 0.04).map(([f, v]) => '<span><i style="background:' + ((mixDef[f] && mixDef[f].color) || css('--gen-' + f) || '#8D99AE') + '"></i>' + (FUELN[f] || f) + ' ' + nf(v / mixTot * 100, 0) + ' %</span>').join('') + '</div>' : '';
    const zs = D.both.map(k => [k, D.ser[k] && D.ser[k].length ? D.ser[k][D.ser[k].length - 1].avg : null]).filter(x => ok(x[1])).sort((a, b) => a[1] - b[1]);
    const zLo = zs[0], zHi = zs[zs.length - 1];
    const rngHTML = zLo && zHi && ok(D.t) ? '<div class="pkb-ovc-rng"><div class="bar"><s style="left:' + ((D.t - zLo[1]) / ((zHi[1] - zLo[1]) || 1) * 100).toFixed(1) + '%"></s></div><div class="lb"><span>' + zn(zLo[0]) + ' ' + nf(zLo[1]) + '</span><span>' + Z.name + ' ' + nf(D.t) + '</span><span>' + zn(zHi[0]) + ' ' + nf(zHi[1]) + '</span></div></div>' : '';
    const ch2 = (p, avgv, dec, fmt) => UI().chart2 && p.length > 1 ? UI().chart2(p.map(x => x[1]), p.map(x => x[0]), fmt || dm, nf, avgv, dec) : '';
    const cards = [
      { ico: 'spot', title: 'Day-ahead · ' + Z.name, route: R, lab: T('Prix moyen du ', 'Average price for ') + dm(d0), big: nf(D.t), u: '€/MWh', c: chgP(pct(D.t, D.y)), vs: T('vs veille', 'vs day before'),
        sub: ok(D.tm) ? T('Demain ', 'Tomorrow ') + nf(D.tm) + ' €/MWh' : T('Demain : publication vers 13 h', 'Tomorrow: published about 1 pm'), chart: ch2(D.main30, avg(D.main30.map(p => p[1]))), extra: mixHTML,
        src: T('ENTSO-E · 30 jours, moyenne en tirets', 'ENTSO-E · 30 days, average dashed') + (mixHTML ? T(' · mix du ', ' · mix of ') + dm(D.mixDay) + ' Energy-Charts' : '') },
      { ico: 'eu', title: T('Day-ahead · Europe', 'Day-ahead · Europe'), route: R, lab: T('Moyenne de ', 'Average of ') + D.both.length + ' zones · ' + dm(d0), big: nf(D.eu), u: '€/MWh', c: chgP(pct(D.eu, D.euY)), vs: T('vs veille', 'vs day before'),
        sub: T('Où se place ', 'Where ') + Z.name + T(' entre la zone la moins chère et la plus chère', ' sits between the cheapest and the dearest zone'), chart: ch2(D.euPts, null), extra: rngHTML, src: T('ENTSO-E · moyenne simple des zones, 30 jours', 'ENTSO-E · simple average of the zones, 30 days') },
      { ico: 'neg', title: T('Prix négatifs', 'Negative prices'), route: RN, lab: T('Heures négatives ', 'Negative hours ') + Z.name + T(' depuis janvier', ' since January'), big: nf(D.nY, 0), u: 'h', c: chgA(ok(D.nY) && ok(D.nP) ? D.nY - D.nP : null, 'h', 0), vs: T('vs ', 'vs ') + (Y - 1) + T(' à date', ' to date'),
        sub: MON[D.m - 1] + T(' à date : ', ' to date: ') + nf(D.mtd, 0) + ' h (' + (Y - 1) + ' : ' + nf(D.mtdLY, 0) + ' h)', chart: ch2(D.neg12.filter(p => ok(p[1])), null, 0, k => mfmt(k)), src: T('ENTSO-E · heures par mois, 12 mois', 'ENTSO-E · hours per month, 12 months') },
      { ico: 'fwd', title: T('Prix à terme', 'Forwards'), route: RF, lab: (D.lab(y1) || 'Cal+1') + ' · ' + fwdName + ' · base', big: nf(y1 && y1.value, 2), u: fwdU, c: chgP(y1 && y1.varD1Pct), vs: T('vs séance préc.', 'vs prev. session'),
        sub: (D.lab(m1) || 'M+1') + ' ' + nf(m1 && m1.value, 2) + ' (' + sg(m1 && m1.varD1Pct, 2) + ' %) · ' + (D.lab(y2) || 'Cal+2') + ' ' + nf(y2 && y2.value, 2), chart: ch2(D.cal.slice(-30), null, 2), src: T('Données de marché · 30 séances · ', 'Market data · 30 sessions · ') + dm(y1 && y1.date) },
    ];
    // story
    const a30 = avg(D.main30.map(p => p[1])), a30p = avg(D.main60.map(p => p[1])), n30 = avg(D.nbMean), n30p = avg(D.nb60), g30 = ok(a30) && ok(n30) ? a30 - n30 : null, g30p = ok(a30p) && ok(n30p) ? a30p - n30p : null;
    const head = ok(D.t) ? T('Le spot ', 'The ') + Z.name + T(' est à ', ' spot is at ') + nf(D.t, 0) + T(' €/MWh aujourd’hui', ' €/MWh today') + (ok(pct(D.t, D.y)) && Math.abs(pct(D.t, D.y)) >= 0.5 ? ', ' + nf(Math.abs(pct(D.t, D.y)), 0) + T(' % ', ' % ') + (D.t > D.y ? T('de plus', 'more') : T('de moins', 'less')) + T(' qu’hier', ' than yesterday') : '') +
      (ok(g30) ? T(' ; sur 30 jours, il se tient en moyenne ', '; over 30 days it has averaged ') + nf(Math.abs(g30), 0) + ' €/MWh ' + (g30 >= 0 ? T('au-dessus', 'above') : T('en dessous', 'below')) + T(' de ses voisins.', ' its neighbours.') : '.') : '';
    const figs = [
      { l: T('Spot ', 'Spot ') + Z.name + ' · ' + dm(d0), v: nf(D.t), u: '€/MWh', c: UI().kpiChg ? UI().kpiChg(D.t, D.y, T('vs veille', 'vs day before'), { pct: true }) : '' },
      { l: T('Moyenne 30 jours · ', '30-day average · ') + Z.name, v: nf(a30), u: '€/MWh', c: UI().kpiChg ? UI().kpiChg(a30, a30p, T('vs 30 jours précédents', 'vs previous 30 days'), { pct: true }) : '' },
      { l: T('Écart 30 jours avec les voisins', '30-day gap with neighbours'), v: sg(g30), u: '€/MWh', c: UI().kpiChg ? UI().kpiChg(g30, g30p, T('vs 30 jours précédents', 'vs previous 30 days'), { dec: 1, u: '€/MWh' }) : '', s: D.NB.map(zn).join(', ') },
      { l: (D.lab(y1) || 'Cal+1') + ' · ' + fwdName, v: nf(y1 && y1.value, 2), u: fwdU, c: UI().kpiPct ? UI().kpiPct(y1 && y1.varD1Pct, T('vs séance précédente', 'vs previous session')) : '' },
    ];
    const hero = { title: T('Day-ahead ', 'Day-ahead ') + Z.name + T(' face à ses voisins · 30 jours', ' against its neighbours · 30 days'), sub: T('Prix moyen du jour de livraison, €/MWh', 'Average price of the delivery day, €/MWh'),
      src: T('Source : ENTSO-E · moyenne publiée de chaque jour de livraison (heure de Paris)', 'Source: ENTSO-E · published average of each delivery day (Paris time)'),
      draw: cv => new Chart(cv, { type: 'line', data: { labels: D.days30.map(dm), datasets: [D.bz].concat(D.NB).map(k => ({ label: zn(k), data: D.days30.map(d => { const x = (D.ser[k] || []).find(q => q.d === d); return x ? x.avg : null; }),
        borderColor: zcol(k), backgroundColor: zcol(k), borderWidth: k === D.bz ? 3.2 : 1.4, pointRadius: 0, pointHoverRadius: 3, tension: 0, pkSteps: false, order: k === D.bz ? 0 : 1 })) }, options: lineOpts('€/MWh') }) };
    const explore = [
      { ico: 'spot', route: R, title: 'Day-ahead', line: T('Toutes les zones pour un jour de livraison, l’historique et la comparaison de zones', 'Every zone for a delivery day, history and zone comparison'), fig: nf(D.t) + ' €/MWh', c: chgP(pct(D.t, D.y)) },
      { ico: 'neg', route: RN, title: T('Prix négatifs', 'Negative prices'), line: T('Heures à prix négatif par zone : le jour, la période, les profils, la prévision', 'Negative-price hours by zone: the day, the period, profiles, forecast'), fig: nf(D.nY, 0) + T(' h depuis janvier', ' h since January'), c: chgA(ok(D.nY) && ok(D.nP) ? D.nY - D.nP : null, 'h', 0) },
      { ico: 'fwd', route: RF, title: T('Prix à terme', 'Forwards'), line: T('La courbe à terme de la France et de ses voisins, contrats calendaires', 'The forward curve of France and its neighbours, calendar contracts'), fig: (D.lab(y1) || 'Cal+1') + ' ' + nf(y1 && y1.value, 2), c: chgP(y1 && y1.varD1Pct) },
    ];
    const meth = [
      T('Prix day-ahead : ENTSO-E, moyenne publiée de chaque jour de livraison (heure de Paris), jamais la moyenne des quarts d’heure.', 'Day-ahead prices: ENTSO-E, the published average of each delivery day (Paris time), never the mean of the quarter-hours.'),
      T('Europe : moyenne simple des zones publiées le jour même et la veille. Écart inhabituel : plus de deux écarts-types de la moyenne des 30 jours précédents. Record : plus haut ou plus bas depuis plus de 90 jours, sur 13 mois de fichiers mensuels.', 'Europe: simple average of the zones published on the day and the day before. Unusual gap: more than two standard deviations from the 30 previous days’ average. Record: highest or lowest for more than 90 days, over 13 months of monthly files.'),
      T('Heures négatives : ENTSO-E, comme la page Prix négatifs (janvier au mois en cours, comparé à la même période de l’an passé).', 'Negative hours: ENTSO-E, as on the Negative prices page (January to the current month, against the same period a year earlier).'),
      T('Prix à terme : données de marché, contrats base, variation sur la séance précédente et sur une semaine ; Cal sur 30 séances. Mix : Energy-Charts (Fraunhofer ISE), moyenne de la veille. Agenda : événements datés du site (data/events.json).', 'Forwards: market data, baseload contracts, change on the previous session and over a week; Cal over 30 sessions. Mix: Energy-Charts (Fraunhofer ISE), the day before’s average. Agenda: the site’s dated events (data/events.json).'),
    ];
    return { rows, moved, watch, cards, head, figs, hero, explore, meth, date: d0, badge: 'ENTSO-E', src: 'ENTSO-E · ' + T('données de marché', 'market data') + ' · Energy-Charts' };
  }

  // ═══ ENR & PPA: the data and the model ═══
  async function renData() {
    const d0 = day(0), Y = +d0.slice(0, 4);
    const [b, m0, csv, au, cpy, gm, gmP, ev] = await Promise.all([get('data/history/ppa_benchmark.json'), get('data/m0.json'), getText('data/go_prices.csv'), get('data/go_auctions.json'),
      get('data/history/capacity.json'), get('data/history/genmix_daily/' + Y + '.json'), +d0.slice(5, 7) <= 2 ? get('data/history/genmix_daily/' + (Y - 1) + '.json') : null, get('data/events.json')]);
    const ks = Object.keys((b && b.days) || {}).sort();
    const ppa = f => ks.map(k => [k, b.days[k] && b.days[k][f] && b.days[k][f].ppa]).filter(p => ok(p[1]));
    const ms = ((m0 && m0.months) || []).filter(x => x.complete), l = ms[ms.length - 1], ly = l && ms.find(x => x.month === (+l.month.slice(0, 4) - 1) + l.month.slice(4)), l0 = ms[ms.length - 2];
    const rows = csv ? csv.trim().split('\n').map(r => r.split(',')) : [], H = rows.shift() || [], ix = n => H.indexOf(n);
    // one quote a week, dated by its mail (parsed_date is the day a back-filled file was read: several weeks share it)
    const go = rows.filter(r => r[ix('product')] === 'GO AIB Renewable' && r[ix('year')] === String(Y + 1)).map(r => [r[ix('mail_date')] || r[ix('parsed_date')], (+r[ix('bid')] + +r[ix('ask')]) / 2]).filter(x => x[0] && ok(x[1])).sort((a, c) => a[0] < c[0] ? -1 : 1);
    const auc = ((au && au.auctions) || []).map(a => [a.auction_month + '-15', ((a.by_technology || []).find(x => x.technology === 'Solar') || {}).price_eur_mwh]).filter(p => ok(p[1]));
    const f = cpy && cpy.countries && cpy.countries.FR, ty = f ? f.types : {}, sol = ty['Solar AC'] || ty.Solar || [], wnd = (ty['Wind onshore'] || []).map((v, i) => (v || 0) + ((ty['Wind offshore'] || [])[i] || 0));
    const capS = f ? f.years.map((yy, i) => [yy + '-07-01', sol[i]]).filter(p => ok(p[1]) && p[1] > 0) : [], capW = f ? f.years.map((yy, i) => [yy + '-07-01', wnd[i]]).filter(p => ok(p[1]) && p[1] > 0) : [];
    // wind and solar output, day by day (the last whole day: yesterday), Energy-Charts
    const gser = fuel => { const out = []; [gmP, gm].forEach(g => { const z = g && g.zones && g.zones.FR; if (z) z.days.forEach((d, i) => { if (d < d0 && ok(z[fuel] && z[fuel][i])) out.push([d, z[fuel][i] / 1000]); }); }); return out; };
    const evs = ((ev && ev.items) || []).filter(x => x.date >= d0 && (x.theme === 'enr' || (x.tags || []).some(t => /ppa|solar|wind|res|go/.test(t)))).sort((a, c) => a.date < c.date ? -1 : 1);
    return { d0, Y, ks, solar: ppa('solar'), wind: ppa('wind'), last: ks.length ? b.days[ks[ks.length - 1]] : null, ms, l, ly, l0, go, auc, capS, capW, years: f ? f.years : [], ws: gser('wind'), ss: gser('solar'), evs };
  }
  function renModel(D) {
    const { l, ly, l0 } = D, last = a => a.length ? a[a.length - 1] : null, prev = a => a.length > 1 ? a[a.length - 2] : null;
    const sL = last(D.solar), sP = prev(D.solar), wL = last(D.wind), wP = prev(D.wind), sW = before(D.solar, 7), wW = before(D.wind, 7);
    const gL = last(D.go), gP = prev(D.go), aL = last(D.auc), aP = prev(D.auc), cS = last(D.capS), cS0 = prev(D.capS), cW = last(D.capW), cW0 = prev(D.capW);
    const wy = last(D.ws), wy0 = prev(D.ws), sy = last(D.ss), sy0 = prev(D.ss);
    const m12 = D.ms.slice(-12), vsLY = ly ? T('vs ', 'vs ') + MS[+ly.month.slice(5, 7) - 1] + ' ' + ly.month.slice(0, 4) : '';
    const yr = String(D.Y + 1).slice(2), tenor = String((D.last && D.last.tenor) || '').replace(/-/g, '–');
    const RP = 'renewables/ppa-ref', RC = 'renewables/capture', RM = 'renewables/m0', RG = 'markets/go', RK = 'renewables/capacity', RD = 'renewables/production';
    const PREV = T('vs séance préc.', 'vs prev. session');
    const rows = [
      { page: T('Référence PPA', 'PPA benchmark'), route: RP, l: T('PPA solaire France · ', 'French solar PPA · ') + dm(sL && sL[0]), v: nf(sL && sL[1], 2), u: '€/MWh', c: chgP(pct(sL && sL[1], sP && sP[1])), vs: PREV, s: D.solar.slice(-30).map(p => p[1]), per: T('30 séances', '30 sessions') },
      { page: T('Référence PPA', 'PPA benchmark'), route: RP, l: T('PPA éolien France · ', 'French wind PPA · ') + dm(wL && wL[0]), v: nf(wL && wL[1], 2), u: '€/MWh', c: chgP(pct(wL && wL[1], wP && wP[1])), vs: PREV, s: D.wind.slice(-30).map(p => p[1]), per: T('30 séances', '30 sessions') },
      { page: T('Capture & cannibalisation', 'Capture & cannibalisation'), route: RC, l: T('Capture solaire · ', 'Solar capture · ') + (l ? monName(l.month) : ''), v: nf(l && l.solarRatio * 100, 0), u: '%', c: ly ? chgA((l.solarRatio - ly.solarRatio) * 100, 'pts', 0) : '', vs: vsLY, s: m12.map(x => x.solarRatio * 100), per: T('12 mois', '12 mo') },
      { page: T('Capture & cannibalisation', 'Capture & cannibalisation'), route: RC, l: T('Capture éolien · ', 'Wind capture · ') + (l ? monName(l.month) : ''), v: nf(l && l.windRatio * 100, 0), u: '%', c: ly ? chgA((l.windRatio - ly.windRatio) * 100, 'pts', 0) : '', vs: vsLY, s: m12.map(x => x.windRatio * 100), per: T('12 mois', '12 mo') },
      { page: T('M0 & appels d’offres CRE', 'M0 & CRE tenders'), route: RM, l: T('M0 solaire · ', 'Solar M0 · ') + (l ? monName(l.month) : ''), v: nf(l && l.solarM0), u: '€/MWh', c: ly ? chgP(pct(l.solarM0, ly.solarM0)) : '', vs: vsLY, s: m12.map(x => x.solarM0), per: T('12 mois', '12 mo') },
      { page: T('M0 & appels d’offres CRE', 'M0 & CRE tenders'), route: RM, l: T('M0 éolien · ', 'Wind M0 · ') + (l ? monName(l.month) : ''), v: nf(l && l.windM0), u: '€/MWh', c: ly ? chgP(pct(l.windM0, ly.windM0)) : '', vs: vsLY, s: m12.map(x => x.windM0), per: T('12 mois', '12 mo') },
      { page: T('Garanties d’origine', 'Guarantees of origin'), route: RG, l: T('GO renouvelables Cal ', 'Renewable GOs Cal ') + yr + ' · ' + dm(gL && gL[0]), v: nf(gL && gL[1], 2), u: '€/MWh', c: chgP(pct(gL && gL[1], gP && gP[1])), vs: T('vs semaine préc.', 'vs prev. week'), s: D.go.slice(-26).map(p => p[1]), per: T('26 sem.', '26 wks') },
      { page: T('Garanties d’origine', 'Guarantees of origin'), route: RG, l: T('Enchère FR solaire · ', 'FR solar auction · ') + (aL ? monName(aL[0]) + ' ' + aL[0].slice(0, 4) : ''), v: nf(aL && aL[1], 2), u: '€/MWh', c: chgP(pct(aL && aL[1], aP && aP[1])), vs: T('vs enchère préc.', 'vs prev. auction'), s: D.auc.slice(-12).map(p => p[1]), per: T('12 enchères', '12 auctions') },
      { page: T('Capacité installée', 'Installed capacity'), route: RK, l: T('Solaire installé France · ', 'Solar installed France · ') + (cS ? cS[0].slice(0, 4) : ''), v: nf(cS && cS[1]), u: 'GW', c: chgA(cS && cS0 ? cS[1] - cS0[1] : null, 'GW'), vs: T('vs an préc.', 'vs prev. year'), s: D.capS.slice(-8).map(p => p[1]), per: T('8 ans', '8 yrs') },
      { page: T('Capacité installée', 'Installed capacity'), route: RK, l: T('Éolien installé France · ', 'Wind installed France · ') + (cW ? cW[0].slice(0, 4) : ''), v: nf(cW && cW[1]), u: 'GW', c: chgA(cW && cW0 ? cW[1] - cW0[1] : null, 'GW'), vs: T('vs an préc.', 'vs prev. year'), s: D.capW.slice(-8).map(p => p[1]), per: T('8 ans', '8 yrs') },
      { page: T('Production ENR', 'RES output'), route: RD, l: T('Éolien France · ', 'Wind France · ') + dm(wy && wy[0]), v: nf(wy && wy[1]), u: T('GW moy.', 'GW avg'), c: chgP(pct(wy && wy[1], wy0 && wy0[1])), vs: T('vs veille', 'vs day before'), s: D.ws.slice(-30).map(p => p[1]), per: T('30 j', '30 d') },
      { page: T('Production ENR', 'RES output'), route: RD, l: T('Solaire France · ', 'Solar France · ') + dm(sy && sy[0]), v: nf(sy && sy[1]), u: T('GW moy.', 'GW avg'), c: chgP(pct(sy && sy[1], sy0 && sy0[1])), vs: T('vs veille', 'vs day before'), s: D.ss.slice(-30).map(p => p[1]), per: T('30 j', '30 d') },
    ];
    // what moved
    const lead = wL ? T('Le PPA éolien de référence (séance du ', 'The wind PPA benchmark (session of ') + dm(wL[0]) + ') ' + verbP(pct(wL[1], wP && wP[1])) + T(' sur la séance précédente, à ', ' on the previous session, to ') + '<b>' + nf(wL[1], 2) + ' €/MWh</b>' +
      (sL ? T(' ; le solaire ', '; solar ') + verbP(pct(sL[1], sP && sP[1])) + T(', à ', ', to ') + '<b>' + nf(sL[1], 2) + ' €/MWh</b>' : '') + '.' : '';
    const more = [];
    if (sL && sW) more.push([pct(sL[1], sW[1]), T('Sur une semaine, le PPA solaire ', 'Over a week, the solar PPA ') + verbP(pct(sL[1], sW[1]), true) + '.']);
    if (wL && wW) more.push([pct(wL[1], wW[1]), T('Sur une semaine, le PPA éolien ', 'Over a week, the wind PPA ') + verbP(pct(wL[1], wW[1]), true) + '.']);
    if (gL && gP) more.push([pct(gL[1], gP[1]), T('Le prix des GO renouvelables Cal ', 'The price of renewable GOs Cal ') + yr + ' ' + verbP(pct(gL[1], gP[1])) + T(' en une semaine (', ' in a week (') + nf(gL[1], 2) + ' €/MWh).']);
    if (wy && wy0) more.push([pct(wy[1], wy0[1]), T('Le ', 'On ') + dm(wy[0]) + T(', l’éolien a produit en moyenne ', ', wind generated on average ') + '<b>' + nf(wy[1]) + ' GW</b>' + T(' en France, ', ' in France, ') + inl(pct(wy[1], wy0[1]), sg(pct(wy[1], wy0[1]), 0) + ' %') + T(' sur la veille.', ' on the day before.')]);
    more.sort((a, b) => Math.abs(b[0]) - Math.abs(a[0]));
    const moved = lead + ' ' + more.slice(0, 2).map(x => x[1]).join(' ');
    // to watch
    const watch = [];
    const rs = (pts, name, u, dec, route) => { const s = since(pts, true), s2 = since(pts, false), lp = pts[pts.length - 1]; if (!lp) return;
      const old = x => x === 'all' || (x && x < shift(lp[0], -60));
      if (old(s)) watch.push(['rec', T('Record', 'Record'), name + T(' à ', ' at ') + '<b>' + nf(lp[1], dec) + ' ' + u + '</b> : ' + T('le plus haut', 'the highest') + (s === 'all' ? T(' de la série', ' of the series') : T(' depuis le ', ' since ') + dmy(s)) + '.', route]);
      else if (old(s2)) watch.push(['rec', T('Record', 'Record'), name + T(' à ', ' at ') + '<b>' + nf(lp[1], dec) + ' ' + u + '</b> : ' + T('le plus bas', 'the lowest') + (s2 === 'all' ? T(' de la série', ' of the series') : T(' depuis le ', ' since ') + dmy(s2)) + '.', route]); };
    rs(D.solar, T('PPA solaire', 'Solar PPA'), '€/MWh', 2, RP); rs(D.wind, T('PPA éolien', 'Wind PPA'), '€/MWh', 2, RP); rs(D.go, T('GO renouvelables Cal ', 'Renewable GOs Cal ') + yr, '€/MWh', 2, RG);
    rs(D.ws, T('Éolien France (moyenne du jour)', 'Wind France (daily average)'), 'GW', 1, RD);
    if (l) watch.push(['neg', T('Prix négatifs', 'Negative prices'), T('En ', 'In ') + monName(l.month) + ', <b>' + nf(l.solarNegShare * 100) + ' %</b>' + T(' de la production solaire est tombée sur des prix négatifs, ', ' of solar output fell on negative prices, ') + nf(l.windNegShare * 100) + T(' % pour l’éolien', ' % for wind') +
      (l0 ? T(' (', ' (') + monName(l0.month) + T(' : ', ': ') + nf(l0.solarNegShare * 100) + ' % ' + T('et', 'and') + ' ' + nf(l0.windNegShare * 100) + ' %)' : '') + '.', RC]);
    if (l && ly) { const d = (l.solarRatio - ly.solarRatio) * 100; if (Math.abs(d) >= 5) watch.push(['gap', T('Écart', 'Gap'), T('Capture solaire de ', 'Solar capture in ') + monName(l.month) + ' ' + (d > 0 ? T('supérieure', 'higher') : T('inférieure', 'lower')) + T(' de ', ' by ') + '<b>' + nf(Math.abs(d), 0) + ' pts</b>' + T(' à celle de ', ' than in ') + monName(ly.month) + ' ' + ly.month.slice(0, 4) + ' (' + nf(ly.solarRatio * 100, 0) + ' %).', RC]); }
    if (D.last && ok(D.last.solar && D.last.solar.lo) && ok(D.last.solar.hi)) watch.push(['gap', T('Fourchette', 'Range'), T('PPA solaire ', 'Solar PPA ') + tenor + T(' : fourchette des méthodes de ', ': range of the methods from ') + nf(D.last.solar.lo, 2) + T(' à ', ' to ') + nf(D.last.solar.hi, 2) + ' €/MWh' + (D.last.wind && ok(D.last.wind.lo) ? T(' ; éolien de ', '; wind from ') + nf(D.last.wind.lo, 2) + T(' à ', ' to ') + nf(D.last.wind.hi, 2) : '') + '.', RP]);
    D.evs.slice(0, 3).forEach(e => watch.push(['ag', dmy(e.date), esc(T(e.title[0], e.title[1] || e.title[0])) + ' <span class="pkb-ov3-vs">· ' + esc((e.source && e.source[0]) || '') + '</span>', 'intel/regulation']));
    // cards: the first two (PPA, capture) twice as wide, then four
    const ch2 = (p, avgv, dec, fmt) => UI().chart2 && p.length > 1 ? UI().chart2(p.map(x => x[1]), p.map(x => x[0]), fmt || dm, nf, avgv, dec) : '';
    const mPts = (f, k = 1) => m12.map(x => [x.month + '-15', x[f] * k]);
    const cards = [
      { span: 2, ico: 'ppa', title: T('Référence PPA', 'PPA benchmark'), route: RP, lab: T('PPA solaire pay-as-produced · ', 'Solar pay-as-produced PPA · ') + tenor, big: nf(sL && sL[1], 2), u: '€/MWh', c: chgP(pct(sL && sL[1], sP && sP[1])), vs: PREV,
        sub: T('Éolien ', 'Wind ') + nf(wL && wL[1], 2) + ' €/MWh (' + sg(pct(wL && wL[1], wP && wP[1]), 2) + ' %)', chart: ch2(D.solar.slice(-30), null, 2), src: T('Calcul PowerKlock · 30 séances · ', 'PowerKlock calculation · 30 sessions · ') + dm(sL && sL[0]) },
      { span: 2, ico: 'capture', title: T('Capture & cannibalisation', 'Capture & cannibalisation'), route: RC, lab: T('Taux de capture solaire · ', 'Solar capture rate · ') + (l ? monName(l.month) : ''), big: nf(l && l.solarRatio * 100, 0), u: '%', c: ly ? chgA((l.solarRatio - ly.solarRatio) * 100, 'pts', 0) : '', vs: vsLY,
        sub: T('Éolien ', 'Wind ') + nf(l && l.windRatio * 100, 0) + ' %' + (ly ? ' (' + sg((l.windRatio - ly.windRatio) * 100, 0) + ' pts)' : ''), chart: ch2(mPts('solarRatio', 100), null, 0, mfmt), src: T('RTE, ENTSO-E · prix capté / prix moyen, 12 mois', 'RTE, ENTSO-E · captured / average price, 12 months') },
      { ico: 'm0', title: T('M0 & appels d’offres', 'M0 & tenders'), route: RM, lab: T('M0 solaire · ', 'Solar M0 · ') + (l ? monName(l.month) : ''), big: nf(l && l.solarM0), u: '€/MWh', c: ly ? chgP(pct(l.solarM0, ly.solarM0)) : '', vs: vsLY,
        sub: T('M0 éolien ', 'Wind M0 ') + nf(l && l.windM0) + ' €/MWh', chart: ch2(mPts('solarM0'), null, 0, mfmt), src: T('Estimation PowerKlock avant la CRE · 12 mois', 'PowerKlock estimate before the CRE · 12 months') },
      { ico: 'go', title: T('Garanties d’origine', 'Guarantees of origin'), route: RG, lab: T('GO renouvelables Cal ', 'Renewable GOs Cal ') + yr, big: nf(gL && gL[1], 2), u: '€/MWh', c: chgP(pct(gL && gL[1], gP && gP[1])), vs: T('vs semaine préc.', 'vs prev. week'),
        sub: T('Enchère FR solaire ', 'FR solar auction ') + nf(aL && aL[1], 2) + ' €/MWh', chart: ch2(D.go.slice(-26), null, 2), src: T('Commerg · EEX · 26 semaines', 'Commerg · EEX · 26 weeks') },
      { ico: 'cap', title: T('Capacité installée', 'Installed capacity'), route: RK, lab: T('Solaire installé France · ', 'Solar installed France · ') + (cS ? cS[0].slice(0, 4) : ''), big: nf(cS && cS[1]), u: 'GW', c: chgA(cS && cS0 ? cS[1] - cS0[1] : null, 'GW'), vs: T('vs an préc.', 'vs prev. year'),
        sub: T('Éolien ', 'Wind ') + nf(cW && cW[1]) + ' GW', chart: ch2(D.capS.slice(-8), null, 1, k => k.slice(0, 4)), src: T('Energy-Charts · 8 ans', 'Energy-Charts · 8 years') },
      { ico: 'prod', title: T('Production ENR', 'RES output'), route: RD, lab: T('Éolien France · moyenne du ', 'Wind France · average of ') + dm(wy && wy[0]), big: nf(wy && wy[1]), u: 'GW', c: chgP(pct(wy && wy[1], wy0 && wy0[1])), vs: T('vs veille', 'vs day before'),
        sub: T('Solaire ', 'Solar ') + nf(sy && sy[1]) + ' GW', chart: ch2(D.ws.slice(-30), null, 1), src: T('Energy-Charts · 30 jours', 'Energy-Charts · 30 days') },
    ];
    // story
    const head = l && sL && wL ? T('En ', 'In ') + monName(l.month) + T(', le MWh solaire a capté ', ', a solar MWh captured ') + nf(l.solarRatio * 100, 0) + T(' % du prix moyen et l’éolien ', ' % of the average price and wind ') + nf(l.windRatio * 100, 0) + T(' % ; le PPA de référence vaut ', ' %; the benchmark PPA is worth ') + nf(sL[1], 0) + T(' €/MWh en solaire et ', ' €/MWh for solar and ') + nf(wL[1], 0) + T(' €/MWh en éolien.', ' €/MWh for wind.') : '';
    const K = UI();
    const figs = [
      { l: T('PPA solaire · ', 'Solar PPA · ') + dm(sL && sL[0]), v: nf(sL && sL[1], 2), u: '€/MWh', c: K.kpiChg ? K.kpiChg(sL && sL[1], sP && sP[1], T('vs séance précédente', 'vs previous session'), { pct: true }) : '' },
      { l: T('PPA éolien · ', 'Wind PPA · ') + dm(wL && wL[0]), v: nf(wL && wL[1], 2), u: '€/MWh', c: K.kpiChg ? K.kpiChg(wL && wL[1], wP && wP[1], T('vs séance précédente', 'vs previous session'), { pct: true }) : '' },
      { l: T('Capture solaire · ', 'Solar capture · ') + (l ? monName(l.month) : ''), v: nf(l && l.solarRatio * 100, 0), u: '%', c: ly && K.kpiChg ? K.kpiChg(l.solarRatio * 100, ly.solarRatio * 100, T('pts ', 'pts ') + vsLY, { dec: 0 }) : '' },
      { l: T('Capture éolien · ', 'Wind capture · ') + (l ? monName(l.month) : ''), v: nf(l && l.windRatio * 100, 0), u: '%', c: ly && K.kpiChg ? K.kpiChg(l.windRatio * 100, ly.windRatio * 100, T('pts ', 'pts ') + vsLY, { dec: 0 }) : '' },
    ];
    // the hero: 12 months of capture rates (bars of the left axis would hide the PPA: lines, monthly points) and the PPA's monthly average
    const d0 = D.d0, mk = [...Array(12)].map((_, i) => new Date(Date.UTC(+d0.slice(0, 4), +d0.slice(5, 7) - 12 + i, 15)).toISOString().slice(0, 7));
    const cap = (f, k) => { const x = D.ms.find(q => q.month === k); return x ? Math.round(x[f] * 1000) / 10 : null; };
    const pm = (pts, k) => avg(pts.filter(p => p[0].slice(0, 7) === k).map(p => p[1]));
    const SOL = css('--gen-solar') || '#FBBF24', WIN = css('--gen-wind') || '#14D3A9';
    const hero = { title: T('Capture et PPA · 12 mois', 'Capture and PPA · 12 months'), sub: T('Taux de capture (%, axe de gauche) et PPA de référence, moyenne du mois (€/MWh, axe de droite)', 'Capture rate (%, left axis) and benchmark PPA, monthly average (€/MWh, right axis)'),
      src: T('Sources : RTE, ENTSO-E (capture) · calcul PowerKlock (PPA pay-as-produced, ', 'Sources: RTE, ENTSO-E (capture) · PowerKlock calculation (pay-as-produced PPA, ') + tenor + ')',
      draw: cv => new Chart(cv, { type: 'line', data: { labels: mk.map(mfmt), datasets: [
        { label: T('Capture solaire', 'Solar capture'), data: mk.map(k => cap('solarRatio', k)), borderColor: SOL, backgroundColor: SOL, borderWidth: 2.6, pointRadius: 2.5, tension: 0, yAxisID: 'y', pkSteps: false },
        { label: T('Capture éolien', 'Wind capture'), data: mk.map(k => cap('windRatio', k)), borderColor: WIN, backgroundColor: WIN, borderWidth: 2.6, pointRadius: 2.5, tension: 0, yAxisID: 'y', pkSteps: false },
        { label: T('PPA solaire', 'Solar PPA'), data: mk.map(k => pm(D.solar, k)), borderColor: SOL, backgroundColor: SOL, borderDash: [5, 4], borderWidth: 1.6, pointRadius: 0, tension: 0, yAxisID: 'y1', pkSteps: false },
        { label: T('PPA éolien', 'Wind PPA'), data: mk.map(k => pm(D.wind, k)), borderColor: WIN, backgroundColor: WIN, borderDash: [5, 4], borderWidth: 1.6, pointRadius: 0, tension: 0, yAxisID: 'y1', pkSteps: false },
      ] }, options: lineOpts('%', '€/MWh') }) };
    const explore = [
      { ico: 'ppa', route: RP, title: T('Référence PPA', 'PPA benchmark'), line: T('Le prix d’un PPA France pay-as-produced, recalculé chaque jour', 'The price of a French pay-as-produced PPA, recomputed every day'), fig: T('solaire ', 'solar ') + nf(sL && sL[1], 2), c: chgP(pct(sL && sL[1], sP && sP[1])) },
      { ico: 'capture', route: RC, title: T('Capture & cannibalisation', 'Capture & cannibalisation'), line: T('Ce que vaut le MWh solaire et éolien face au prix moyen', 'What a solar and wind MWh is worth against the average price'), fig: T('solaire ', 'solar ') + nf(l && l.solarRatio * 100, 0) + ' %', c: ly ? chgA((l.solarRatio - ly.solarRatio) * 100, 'pts', 0) : '' },
      { ico: 'm0', route: RM, title: T('M0 & appels d’offres CRE', 'M0 & CRE tenders'), line: T('Le prix de marché de référence, estimé avant la CRE, et les appels d’offres', 'The reference market price, estimated before the CRE, and the tenders'), fig: 'M0 ' + T('solaire ', 'solar ') + nf(l && l.solarM0), c: ly ? chgP(pct(l.solarM0, ly.solarM0)) : '' },
      { ico: 'go', route: RG, title: T('Garanties d’origine', 'Guarantees of origin'), line: T('Prix européens des GO et enchères françaises', 'European GO prices and French auctions'), fig: 'Cal ' + yr + ' ' + nf(gL && gL[1], 2), c: chgP(pct(gL && gL[1], gP && gP[1])) },
      { ico: 'cap', route: RK, title: T('Capacité installée', 'Installed capacity'), line: T('Le parc solaire et éolien, année par année et par pays', 'The solar and wind fleet, year by year and by country'), fig: T('solaire ', 'solar ') + nf(cS && cS[1]) + ' GW', c: chgA(cS && cS0 ? cS[1] - cS0[1] : null, 'GW') },
      { ico: 'prod', route: RD, title: T('Production ENR et prévision', 'RES output and forecast'), line: T('L’éolien et le solaire du jour face au prix, la prévision face au réalisé', 'Today’s wind and solar against the price, forecast against actual'), fig: T('éolien ', 'wind ') + nf(wy && wy[1]) + ' GW', c: chgP(pct(wy && wy[1], wy0 && wy0[1])) },
    ];
    const meth = [
      T('PPA de référence : calcul PowerKlock, PPA France pay-as-produced (', 'Benchmark PPA: PowerKlock calculation, French pay-as-produced PPA (') + tenor + T('), recalculé à chaque séance à partir des forwards et de la capture (page Référence PPA).', '), recomputed every session from forwards and capture (PPA benchmark page).'),
      T('Capture et M0 : prix capté par la production solaire ou éolienne face au prix moyen du mois, au pas de 15 minutes (RTE, ENTSO-E), mois complets seulement.', 'Capture and M0: price captured by solar or wind output against the month’s average price, at 15-minute steps (RTE, ENTSO-E), complete months only.'),
      T('GO : milieu achat-vente des GO renouvelables AIB, millésime ', 'GOs: bid-ask mid of AIB renewable GOs, vintage ') + (D.Y + 1) + T(' (Commerg), enchères françaises (EEX). Capacité : Energy-Charts. Production : Energy-Charts, moyenne de la veille. Agenda : événements datés du site.', ' (Commerg), French auctions (EEX). Capacity: Energy-Charts. Output: Energy-Charts, the day before’s average. Agenda: the site’s dated events.'),
    ];
    return { rows, moved, watch, cards, head, figs, hero, explore, meth, date: D.d0, badge: 'RTE · ENTSO-E', src: 'RTE · ENTSO-E · PowerKlock · Commerg · Energy-Charts' };
  }

  // a line chart in the site's colours: straight lines, the axes in the caption size
  function lineOpts(u, u2) {
    const tx = css('--text3') || '#7A93AB', gr = css('--border') || '#1e2d3d';
    const ax = (t, pos) => ({ position: pos || 'left', grid: { color: gr, drawOnChartArea: pos !== 'right' }, ticks: { color: tx }, title: { display: true, text: t, color: tx } });
    const o = { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, spanGaps: false,
      plugins: { legend: { position: 'bottom', labels: { color: css('--text2') || '#B8C9D9', boxWidth: 14, boxHeight: 2, padding: 12 } },
        tooltip: { callbacks: { label: c => c.dataset.label + ' : ' + nf(c.parsed.y, 1) + ' ' + (c.dataset.yAxisID === 'y1' ? u2 : u) } } },
      scales: { x: { grid: { display: false }, ticks: { color: tx, maxRotation: 0, autoSkip: true, maxTicksLimit: 10 } }, y: ax(u) } };
    if (u2) o.scales.y1 = ax(u2, 'right');
    return o;
  }

  // ═══ the three layouts ═══
  const goto = r => { if (window.pkGo) pkGo(r); else location.hash = '#' + r; };
  const label = t => '<div class="pr-home-section-label">' + t + '</div>';
  const movedHTML = M => '<div class="pkb-ov3-moved"><span class="k">' + T('Ce qui a bougé', 'What moved') + ' · ' + dm(M.date) + '</span><p>' + M.moved + '</p></div>';
  const methHTML = M => '<details class="pkb-ov3-meth"><summary>' + T('Méthode et sources', 'Method and sources') + '</summary><ul>' + M.meth.map(x => '<li>' + x + '</li>').join('') + '</ul></details>';
  const watchHTML = M => label(T('À surveiller', 'To watch')) + '<ul class="pkb-watch">' + M.watch.map(([k, tag, txt, r]) => '<li data-route="' + r + '" tabindex="0" role="button"><span class="tag t-' + k + '">' + tag + '</span><span class="tx">' + txt + '</span></li>').join('') + '</ul>';

  function monitor(M) {
    let pg = '';
    const rows = M.rows.map(r => { const g = r.page !== pg ? (pg = r.page, '<div class="pkb-mon-g" data-route="' + r.route + '" role="button" tabindex="0"><span>' + esc(r.page) + '</span><a href="#' + r.route + '" data-route="' + r.route + '">' + T('Ouvrir', 'Open') + ' →</a></div>') : '';
      return g + '<div class="pkb-mon-r" data-route="' + r.route + '" role="button" tabindex="0" title="' + T('Ouvrir la page', 'Open the page') + '"><span class="n">' + r.l + '</span><span class="v">' + r.v + (r.u ? '<u>' + r.u + '</u>' : '') + '</span>' +
        '<span class="c">' + chgSpan(r.c, r.vs) + '</span><span class="s">' + (r.s ? spark(r.s) + '<i>' + (r.per || '') + '</i>' : '') + '</span><span class="a">›</span></div>'; }).join('');
    return movedHTML(M) + label(T('Tableau de veille', 'Watch table')) + '<div class="pkb-mon"><div class="pkb-mon-h"><span>' + T('Indicateur', 'Indicator') + '</span><span class="v">' + T('Valeur', 'Value') + '</span><span class="c">' + T('Variation', 'Change') + '</span><span class="s">' + T('Tendance', 'Trend') + '</span><span></span></div>' + rows + '</div>' +
      watchHTML(M) + methHTML(M);
  }
  function cardsV(M) {
    return movedHTML(M) + label(T('Les pages de la rubrique', 'Pages in this section')) + '<div class="pkb-ovc-g">' + M.cards.map(c => '<div class="pkb-ovc' + (c.span ? ' span2' : '') + '" data-route="' + c.route + '" role="button" tabindex="0" title="' + T('Ouvrir la page', 'Open the page') + '">' +
      '<div class="hd">' + svg(c.ico) + '<span>' + esc(c.title) + '</span></div><div class="lab">' + c.lab + '</div><div class="big">' + c.big + (c.u ? '<u>' + c.u + '</u>' : '') + '</div><div class="ch">' + chgSpan(c.c, c.vs) + '</div>' +
      (c.sub ? '<div class="sub">' + c.sub + '</div>' : '') + (c.extra || '') + (c.chart || '') + '<div class="src">' + c.src + '</div><a class="lk" href="#' + c.route + '" data-route="' + c.route + '">' + T('Ouvrir', 'Open') + ' →</a></div>').join('') + '</div>' + methHTML(M);
  }
  function story(M, id) {
    return '<h2 class="pkb-st-h">' + M.head + '</h2><div class="pkb-st-m">' + T('Mis à jour le ', 'Updated ') + dmy(M.date) + ' · ' + (M.src || 'RTE · ENTSO-E · PowerKlock') + '</div>' +
      '<div class="kpi-strip pkb-ek pkb-st-k">' + (UI().kpiCards ? UI().kpiCards(M.figs) : '') + '</div>' +
      '<div class="chart-container fuel-card pkb-st-hero"><div class="fuel-card-head"><div><div class="table-title">' + M.hero.title + '</div><div class="fuel-card-sub">' + M.hero.sub + '</div></div><span class="source-badge">' + M.badge + '</span></div>' +
      '<div class="pkb-st-cv"><canvas id="' + id + '-hero"></canvas></div><div class="pkb-src">' + M.hero.src + '</div>' + methHTML(M) + '</div>' +
      label(T('Explorer', 'Explore')) + '<div class="pkb-exp">' + M.explore.map(e => '<a class="pkb-exp-r" href="#' + e.route + '" data-route="' + e.route + '">' + svg(e.ico, 18) + '<span class="t">' + esc(e.title) + '</span><span class="l">' + e.line + '</span><span class="f">' + e.fig + (e.c ? ' ' + chgSpan(e.c) : '') + '</span><span class="a">→</span></a>').join('') + '</div>';
  }

  // ═══ mount on the two entry pages ═══
  function mount(id, host, isOn, load, build) {
    if (!host) return;
    host.classList.add('pkb-ov3-host');
    const box = document.createElement('div'); box.className = 'pkb-ov3 pkb-ov3-' + OV; box.id = id;
    box.innerHTML = '<div class="fuel-note">' + T('Chargement…', 'Loading…') + '</div>';
    host.appendChild(box);
    const go = e => { const t = e.target.closest('[data-route]'); if (!t || !box.contains(t)) return; if (e.type === 'keydown' && e.key !== 'Enter') return; e.preventDefault(); goto(t.dataset.route); };
    box.addEventListener('click', go); box.addEventListener('keydown', go);
    let done = false;
    const run = async () => {
      if (done || !isOn()) return; done = true;
      try {
        const M = build(await load());
        box.innerHTML = OV === 'a' ? monitor(M) : OV === 'b' ? cardsV(M) : story(M, id);
        if (OV === 'c' && window.Chart) { const cv = document.getElementById(id + '-hero'); if (cv) M.hero.draw(cv); }
        if (window.PKTone) setTimeout(() => PKTone.run(), 50);
      } catch (e) { console.warn('ov3', id, e); box.innerHTML = '<div class="fuel-note">' + T('Données indisponibles', 'Data unavailable') + '</div>'; }
    };
    const watchEl = [host, host.closest('.page')].filter(Boolean);
    watchEl.forEach(el => new MutationObserver(run).observe(el, { attributes: true, attributeFilter: ['class'] }));
    window.addEventListener('load', () => setTimeout(run, 80));
    setTimeout(run, 300);
  }
  const elecPanel = document.querySelector('[data-subdomain-panel="overview"]');
  mount('pkb-ov3-elec', elecPanel, () => elecPanel.classList.contains('active') && !!elecPanel.closest('.page.active'), elecData, elecModel);
  // the ENR page is built by js/beta-entry.js: wait for it when this script came first
  (function ren(n) { const pg = document.getElementById('page-pkb-ren'); if (!pg) { if (n < 50) setTimeout(() => ren(n + 1), 200); return; }
    mount('pkb-ov3-ren', pg, () => pg.classList.contains('active'), renData, renModel); })(0);
})();

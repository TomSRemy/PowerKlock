// ════════════════════════════════════════════════════════════════════
// BETA · the cards of every section's entry page (« Vue d'ensemble »). The owner chose the model « Cards » among three
// mockups (6 Dec. 2026, « en s'assurant que c'est bien aligné »): one sentence « Ce qui a bougé », then one card per page
// of the section: its big figure and the change (coloured by js/kpi-tone.js: rise red, fall green, grey when steady),
// one line of context, a small chart (straight lines, high and low labelled) and its source; a click opens the page.
// Alignment: each card is a subgrid of nine rows (title, label, figure, change, context, extra, chart, source, link),
// so in a row of cards every part starts at the same height; the spans of each section fill every row at 4, 2 and 1
// columns (no empty slot). Every figure comes from the data files the pages already read.
// The hosts are made by js/beta.js (Électricité) and js/beta-entry.js (the other sections).
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  if (!window.PKBeta || !PKBeta.on) return;
  const EN = !!(window.PKI18n && PKI18n.lang === 'en');
  const T = (fr, en) => (EN ? en : fr);
  const LOC = EN ? 'en-GB' : 'fr-FR';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ok = v => v != null && v !== '' && isFinite(v);
  const nf = (v, d = 1) => !ok(v) ? '–' : Number(v).toLocaleString(LOC, { minimumFractionDigits: d, maximumFractionDigits: d });
  const sg = (v, d = 1) => !ok(v) ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v), d);
  const once = {};
  const get = u => once[u] || (once[u] = fetch(u, { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null));
  const getText = u => once[u] || (once[u] = fetch(u, { cache: 'no-cache' }).then(r => (r.ok ? r.text() : '')).catch(() => ''));
  const fresh = u => { delete once[u]; return get(u); };
  const dm = iso => iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '';
  const dmy = iso => iso ? dm(iso) + '/' + iso.slice(0, 4) : '';
  const day = (off = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() + off * 864e5));
  const shift = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);
  const monthsBack = (d0, n) => [...Array(n)].map((_, i) => new Date(Date.UTC(+d0.slice(0, 4), +d0.slice(5, 7) - 1 - i, 15)).toISOString().slice(0, 7)).reverse();
  const MON = EN ? ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
    : ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const MS = EN ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] : ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  const monName = k => MON[+k.slice(5, 7) - 1];
  const mfmt = k => MS[+k.slice(5, 7) - 1] + ' ' + k.slice(2, 4);
  const yfmt = k => k.slice(0, 4);
  const UI = () => PKBeta.ui || {};
  const avg = a => { const v = a.filter(ok); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
  const pct = (a, b) => ok(a) && ok(b) && b ? (a / b - 1) * 100 : null;
  const last = a => a && a.length ? a[a.length - 1] : null;
  const prev = a => a && a.length > 1 ? a[a.length - 2] : null;
  // the value of a dated series [[iso, v]…] about n days before its last point (the nearest earlier point)
  const before = (pts, n) => { if (!pts.length) return null; const d = shift(pts[pts.length - 1][0], -n), e = pts.filter(x => x[0] <= d); return e.length ? e[e.length - 1] : null; };
  // a change as the site writes it (« ▲ +1,2 % »): js/kpi-tone.js colours it
  const chgP = x => ok(x) ? (x > 0 ? '▲ +' : x < 0 ? '▼ −' : '= ') + nf(Math.abs(x), Math.abs(x) < 10 ? 2 : 1) + ' %' : '';
  const chgA = (x, u, d = 1) => ok(x) ? (x > 0 ? '▲ +' : x < 0 ? '▼ −' : '= ') + nf(Math.abs(x), d) + (u ? ' ' + u : '') : '';
  // a change inside a sentence: the figure coloured, steady (under 0.5 %) left plain
  const inl = (x, txt) => '<b class="' + (!ok(x) || Math.abs(x) < 0.5 ? '' : x > 0 ? 'pkb-up' : 'pkb-dn') + '">' + txt + '</b>';
  const verbP = (x, f) => !ok(x) ? '' : Math.abs(x) < 0.5 ? T('est stable', 'is steady') : (x > 0 ? T(f ? 'gagne ' : 'progresse de ', f ? 'gains ' : 'rises ') : T(f ? 'perd ' : 'recule de ', f ? 'loses ' : 'falls ')) + inl(x, nf(Math.abs(x), Math.abs(x) < 10 ? 1 : 0) + ' %');
  const cap1 = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  const ZN = { FR: ['France', 'France'], DE_LU: ['Allemagne', 'Germany'], BE: ['Belgique', 'Belgium'], NL: ['Pays-Bas', 'Netherlands'], ES: ['Espagne', 'Spain'], PT: ['Portugal', 'Portugal'],
    IT_NORD: ['Italie Nord', 'Italy North'], IT_SICI: ['Sicile', 'Sicily'], CH: ['Suisse', 'Switzerland'], AT: ['Autriche', 'Austria'], DK_W: ['Danemark Ouest', 'Denmark West'], DK_E: ['Danemark Est', 'Denmark East'],
    NO_1: ['Norvège NO1', 'Norway NO1'], SE: ['Suède', 'Sweden'], FI: ['Finlande', 'Finland'], PL: ['Pologne', 'Poland'], CZ: ['Tchéquie', 'Czechia'], SK: ['Slovaquie', 'Slovakia'], HU: ['Hongrie', 'Hungary'],
    SI: ['Slovénie', 'Slovenia'], HR: ['Croatie', 'Croatia'], RO: ['Roumanie', 'Romania'], BG: ['Bulgarie', 'Bulgaria'], GR: ['Grèce', 'Greece'], RS: ['Serbie', 'Serbia'], ME: ['Monténégro', 'Montenegro'],
    MK: ['Macédoine du Nord', 'North Macedonia'], LT: ['Lituanie', 'Lithuania'], LV: ['Lettonie', 'Latvia'], EE: ['Estonie', 'Estonia'] };
  const zn = c => ZN[c] ? T(ZN[c][0], ZN[c][1]) : c;
  const css = n => { try { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); } catch (_) { return ''; } };
  const ICO = {
    spot: '<path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/>', eu: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    neg: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>', fwd: '<polyline points="3 17 9 11 13 15 21 7"/><polyline points="14 7 21 7 21 14"/>',
    spread: '<rect x="3" y="12" width="4" height="9"/><rect x="10" y="7" width="4" height="14"/><rect x="17" y="3" width="4" height="18"/>',
    ppa: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h2M12 11h2M8 15h2M12 15h2"/>', capture: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4"/>',
    note: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>', go: '<path d="M12 3 4 7v5c0 5 3.5 8 8 9 4.5-1 8-4 8-9V7z"/><path d="m9 12 2 2 4-4"/>',
    cap: '<rect x="3" y="12" width="4" height="8"/><rect x="10" y="8" width="4" height="12"/><rect x="17" y="4" width="4" height="16"/>', prod: '<path d="M12 3v9l7 4"/><circle cx="12" cy="12" r="9"/>',
    bess: '<rect x="2.5" y="7" width="16.5" height="10" rx="2"/><path d="M22 10.5v3"/><path d="M11.5 9.2 9 12.3h3.6L10 15"/>', imb: '<path d="M12 3v18M5 8h14M7 8l-3 6h6zM17 8l-3 6h6z"/>',
    nuc: '<circle cx="12" cy="12" r="2"/><path d="M12 10a7 7 0 0 1 6 3.5M12 14a7 7 0 0 1-6-3.5M10.3 12.9 6.5 19M13.7 12.9l3.8 6.1M13.7 11.1 17.5 5M10.3 11.1 6.5 5"/>',
    load: '<path d="M7 7h11l-3-3M17 17H6l3 3"/>', flows: '<path d="M4 12h16M14 6l6 6-6 6"/>', drivers: '<path d="M3 6h5c4 0 4 12 8 12h5"/><path d="M3 18h5c4 0 4-12 8-12h5"/>',
    bilan: '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>', cmp: '<path d="M3 17 9 11l4 4 8-8"/><path d="M3 7h6M15 17h6"/>', out: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.5"/>',
    map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>', co2: '<path d="M7 17.5h10a4 4 0 0 0 .6-8A6 6 0 0 0 6 10a3.8 3.8 0 0 0 1 7.5z"/>',
    reg: '<path d="M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/>', replay: '<polygon points="6 4 20 12 6 20 6 4"/>', spiral: '<path d="M12 12a2 2 0 1 1 2-2 4 4 0 1 1-4-4 6 6 0 1 1-6 6"/>',
  };
  const svg = (k, s = 16) => '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="var(--cat-power)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICO[k] || '') + '</svg>';
  // the small chart of a card (js/beta.js › chart2): days without a value are left out, straight lines between the others
  const ch2 = (p, avgv, dec, fmt) => { const k = (p || []).filter(x => x && ok(x[1])); return UI().chart2 && k.length > 1 ? UI().chart2(k.map(x => x[1]), k.map(x => x[0]), fmt || dm, nf, avgv, dec == null ? 1 : dec) : ''; };
  // the generation mix as one stacked bar with its legend (colours of the Generation mix page)
  const FUELN = () => ({ nuclear: T('nucléaire', 'nuclear'), hydro: T('hydraulique', 'hydro'), wind: T('éolien', 'wind'), solar: T('solaire', 'solar'), fossil: T('fossile', 'fossil'), biomass: T('biomasse', 'biomass'), other: T('autres', 'other') });
  const gc = f => (window.GM_FUEL_META && GM_FUEL_META[f] && GM_FUEL_META[f].color) || css('--gen-' + f) || '#8D99AE';
  function mixBar(mix, title) {
    const F = FUELN(), tot = mix.reduce((s, x) => s + x[1], 0);
    return stackBar(mix.map(([f, v]) => [F[f] || f, v, gc(f), nf(v / tot * 100, 0) + ' %']), title);
  }
  // ── the thin coloured bars of the cards (owner, 6 Dec. 2026: « les barres horizontales colorées… partout où ça a du sens »).
  // They all go in the card's « ex » row of the subgrid, so the parts of a row of cards stay at the same height (a card
  // without a bar leaves the row empty). Colours: the fuel colours, and red for a rise, green for a fall (js/kpi-tone.js).
  const RISE = 'var(--down)', FALL = 'var(--up)', FLAT = '#8D99AE', ACC = 'var(--accent)';
  const tone = (a, b) => !ok(a) || !ok(b) || !b || Math.abs(a / b - 1) < 0.005 ? FLAT : a > b ? RISE : FALL;
  // parts of one whole as one stacked bar, with its legend: parts [label, value, colour, text]
  function stackBar(parts, title, all) {
    parts = parts.filter(p => ok(p[1]) && p[1] > 0); if (!parts.length) return ''; const tot = parts.reduce((s, x) => s + x[1], 0);
    return '<div class="pkb-ovc-mix"' + (title ? ' title="' + esc(title) + '"' : '') + '>' + parts.map(p => '<s style="flex:' + (p[1] / tot).toFixed(4) + ';background:' + p[2] + '"></s>').join('') + '</div>' +
      '<div class="pkb-ovc-mixl">' + parts.filter(p => all || p[1] / tot >= 0.04).map(p => '<span><i style="background:' + p[2] + '"></i>' + p[0] + ' ' + p[3] + '</span>').join('') + '</div>';
  }
  // where a value sits between a low and a high: green at the low end, red at the high end (as the Day-ahead card)
  const rngBar = (lo, hi, v, l0, lv, l1) => !ok(lo) || !ok(hi) || !ok(v) ? '' : '<div class="pkb-ovc-rng"><div class="bar"><s style="left:' +
    Math.max(0, Math.min(100, (v - lo) / ((hi - lo) || 1) * 100)).toFixed(1) + '%"></s></div><div class="lb"><span>' + l0 + '</span><span>' + lv + '</span><span>' + l1 + '</span></div></div>';
  // the low and high of a dated series over its last 52 weeks
  const yrRange = pts => { const p = (pts || []).filter(x => ok(x[1])); if (!p.length) return null; const d = shift(last(p)[0], -364), v = p.filter(x => x[0] >= d).map(x => x[1]); return [Math.min(...v), Math.max(...v)]; };
  const rng52 = (pts, v, lab, dec) => { const r = yrRange(pts); return r ? rngBar(r[0], r[1], v, T('bas 52 sem. ', '52-wk low ') + nf(r[0], dec), lab + ' ' + nf(v, dec), T('haut ', 'high ') + nf(r[1], dec)) : ''; };
  // two or three values side by side, each a bar from zero (from a centre line when one is negative): rows [label, value, colour, text]
  function cmpBar(rows, max) {
    rows = rows.filter(r => ok(r[1])); if (rows.length < 2) return '';
    const neg = rows.some(r => r[1] < 0), m = max || Math.max(...rows.map(r => Math.abs(r[1]))) || 1;
    return '<div class="pkb-ovc-cmp">' + rows.map(([l, v, c, txt]) => '<span class="n">' + l + '</span><span class="t' + (neg ? ' z' : '') + '"><s style="width:' +
      Math.min(100, Math.abs(v) / m * (neg ? 50 : 100)).toFixed(1) + '%;' + (neg ? (v < 0 ? 'right:50%' : 'left:50%') : 'left:0') + ';background:' + c + '"></s></span><span class="v">' + txt + '</span>').join('') + '</div>';
  }
  // several values as ticks on one scale, with a legend: rows [label, value, colour, text]
  function tickBar(rows) {
    rows = rows.filter(r => ok(r[1])); if (rows.length < 2) return '';
    const v = rows.map(r => r[1]), lo = Math.min(...v), hi = Math.max(...v), pad = (hi - lo) * 0.12 || 1, a = lo - pad, b = hi + pad;
    return '<div class="pkb-ovc-tk"><div class="bar">' + rows.map(r => '<s style="left:' + ((r[1] - a) / (b - a) * 100).toFixed(1) + '%;background:' + r[2] + '"></s>').join('') + '</div>' +
      '<div class="pkb-ovc-mixl">' + rows.map(r => '<span><i style="background:' + r[2] + '"></i>' + r[0] + ' ' + r[3] + '</span>').join('') + '</div></div>';
  }
  // TB1 to TB4 of one day: the mean of the n dearest hours minus the mean of the n cheapest (hours = means of the quarter-hours)
  function tbs(series) {
    const s = (series || []).filter(ok); if (s.length < 20) return null; const k = s.length >= 90 ? 4 : 1, h = [];
    for (let i = 0; i + k <= s.length; i += k) h.push(avg(s.slice(i, i + k)));
    const o = h.slice().sort((x, y) => x - y), mn = n => avg(o.slice(-n)) - avg(o.slice(0, n));
    return [1, 2, 3, 4].map(mn);
  }
  // the French mix of the last whole day (Energy-Charts, data/history/genmix_daily)
  async function frMix(zone) {
    const d1 = day(-1), y = +d1.slice(0, 4), gm = await get('data/history/genmix_daily/' + y + '.json'), gz = gm && gm.zones && gm.zones[zone || 'FR'];
    const i = gz ? gz.days.lastIndexOf(d1) : -1, fuels = (gm && gm.fuels) || [];
    const tot = j => fuels.reduce((s, f) => s + ((gz[f] && gz[f][j]) || 0), 0);
    return { d: d1, mix: i >= 0 ? fuels.map(f => [f, gz[f] && gz[f][i]]).filter(x => ok(x[1]) && x[1] > 0) : [], tot: gz ? gz.days.map((d, j) => [d, tot(j) / 1000]).filter(x => x[0] <= d1) : [], gz, fuels };
  }
  const monthly = async (k, zone) => { const f = await get('data/history/monthly/' + k + '.json'); return zone ? ((f && f.zones && f.zones[zone]) || []) : f; };
  const pkc = async () => { if (!window.PKC) return null; await PKC.ready; return PKC; };

  // ═══ Électricité ═══
  async function elecCards() {
    const Z = UI().zone ? UI().zone() : { zc: 'FR', bz: 'FR', fwd: 'FR', name: 'France' };
    const bz = Z.bz, fwdC = Z.fwd || 'FR', fwdName = Z.fwd ? Z.name : 'France', fwdU = fwdC === 'UK' ? '£/MWh' : '€/MWh';
    const d0 = day(0), Y = +d0.slice(0, 4), m = +d0.slice(5, 7), ms = monthsBack(d0, 3), lyM = (Y - 1) + d0.slice(4, 7);
    const [dT, dTm, dY, neg, fm, chain, lyF, imA, imB, ...mon] = await Promise.all([fresh('data/history/daily/' + d0 + '.json'), fresh('data/history/daily/' + day(1) + '.json'),
      get('data/history/daily/' + day(-1) + '.json'), get('data/history/neg_profile.json'), get('data/fr_market.json'), get('data/history/fr_market_calchain.json'),
      monthly(lyM), get('data/history/fr_imbalance_price/' + ms[1] + '.json'), get('data/history/fr_imbalance_price/' + ms[2] + '.json')].concat(ms.map(k => monthly(k))));
    const ser = {};
    mon.forEach(f => f && f.zones && Object.entries(f.zones).forEach(([k, a]) => { (ser[k] = ser[k] || []).push(...(a || []).filter(x => x.d <= d0)); }));
    Object.values(ser).forEach(a => a.sort((x, y) => x.d < y.d ? -1 : 1));
    if (dT && dT.zones) Object.entries(dT.zones).forEach(([k, z]) => { if (!z || !ok(z.avg)) return; const a = ser[k] = ser[k] || []; if (!a.length || a[a.length - 1].d < d0) a.push({ d: d0, avg: z.avg, negH: z.negH }); });
    const zt = (d, k) => d && d.zones && d.zones[k] && ok(d.zones[k].avg) ? d.zones[k].avg : null;
    const t = zt(dT, bz), y = zt(dY, bz), tm = zt(dTm, bz);
    const both = dT && dY && dT.zones && dY.zones ? Object.keys(dT.zones).filter(k => ok(zt(dT, k)) && ok(zt(dY, k))) : [];
    const eu = avg(both.map(k => zt(dT, k))), euY = avg(both.map(k => zt(dY, k)));
    const main30 = (ser[bz] || []).map(x => [x.d, x.avg]).slice(-30);
    const euDays = {}; Object.values(ser).forEach(a => a.forEach(x => { if (ok(x.avg)) (euDays[x.d] = euDays[x.d] || []).push(x.avg); }));
    const euPts = Object.keys(euDays).sort().map(d => [d, avg(euDays[d])]).slice(-30);
    const mover = both.map(k => ({ k, v: zt(dT, k), a: zt(dT, k) - zt(dY, k), x: Math.abs(zt(dY, k)) > 5 ? pct(zt(dT, k), zt(dY, k)) : null })).filter(o => ok(o.x)).sort((a, b) => Math.abs(b.a) - Math.abs(a.a))[0];
    // negative hours (as the Negative prices page: January to the current month against the same months a year earlier)
    const nz = neg && neg.zones && neg.zones[bz];
    const ytd = yr => nz && nz[yr] && nz[yr].mh ? nz[yr].mh.slice(0, m).flat().reduce((s, v) => s + (+v || 0), 0) : null;
    const nY = ytd(Y), nP = ytd(Y - 1);
    const mSum = (yr, mi) => nz && nz[yr] && nz[yr].mh && nz[yr].mh[mi] ? nz[yr].mh[mi].reduce((s, v) => s + (+v || 0), 0) : null;
    const neg12 = monthsBack(d0, 12).map(k => [k + '-15', mSum(+k.slice(0, 4), +k.slice(5, 7) - 1)]);
    const mtd = (ser[bz] || []).filter(x => x.d.slice(0, 7) === d0.slice(0, 7)).reduce((s, x) => s + (+x.negH || 0), 0);
    const mtdLY = ((lyF && lyF.zones && lyF.zones[bz]) || []).filter(x => x.d.slice(8, 10) <= d0.slice(8, 10)).reduce((s, x) => s + (+x.negH || 0), 0);
    // forwards
    const fc = {}; ((fm && ((fm.countries && fm.countries[fwdC] && fm.countries[fwdC].forwardCurve) || (fwdC === 'FR' && fm.forwardCurve))) || []).forEach(x => { fc[x.tenor] = x; });
    const cs = chain && chain[fwdC] && chain[fwdC].years && chain[fwdC].years[String(Y + 1)], cal = cs ? cs.dates.map((d, i) => [d, cs.values[i]]) : [];
    const lab = c => c && c.contract ? c.contract.replace(/^\S+\s+/, '').replace(/\s+base$/, '').replace(/^Cal(\d)/, 'Cal $1') : '';
    const y1 = fc['Y+1'], m1 = fc['M+1'], y2 = fc['Y+2'];
    const zs = both.map(k => [k, zt(dT, k)]).sort((a, b) => a[1] - b[1]), zLo = zs[0], zHi = last(zs);
    const rng = zLo && zHi && ok(t) ? '<div class="pkb-ovc-rng"><div class="bar"><s style="left:' + ((t - zLo[1]) / ((zHi[1] - zLo[1]) || 1) * 100).toFixed(1) + '%"></s></div><div class="lb"><span>' + zn(zLo[0]) + ' ' + nf(zLo[1]) + '</span><span>' + Z.name + ' ' + nf(t) + '</span><span>' + zn(zHi[0]) + ' ' + nf(zHi[1]) + '</span></div></div>' : '';
    // imbalance (France, owner 6 Dec. 2026: a price, not the wind cost, which went to ENR › Référence PPA): the daily mean of the
    // two prices RTE settles at, PRE− (deficit) and PRE+ (surplus), as the Balancing page (ENTSO-E A85), against the day-ahead
    const iD = Object.assign({}, (imA && imA.days) || {}, (imB && imB.days) || {}), mean = a => avg((a || []).filter(ok));
    const daAvg = {}; (ser.FR || []).forEach(x => { daAvg[x.d] = x.avg; });
    const iPts = Object.keys(iD).sort().filter(d => d <= d0).map(d => ({ d, s: mean(iD[d].short), l: mean(iD[d].long), da: daAvg[d] })).filter(x => ok(x.s));
    const iL = last(iPts), iP = prev(iPts);
    const R = 'markets/spot', RN = 'markets/spot/negative', RF = 'markets/forwards';
    const cards = [
      { ico: 'spot', title: 'Day-ahead · ' + Z.name, route: R, lab: T('Prix moyen du ', 'Average price for ') + dm(d0), big: nf(t), u: '€/MWh', c: chgP(pct(t, y)), vs: T('vs veille', 'vs day before'),
        sub: ok(tm) ? T('Demain ', 'Tomorrow ') + nf(tm) + ' €/MWh (' + sg(pct(tm, t)) + ' %)' : T('Demain : publication vers 13 h', 'Tomorrow: published about 1 pm'),
        extra: rng, chart: ch2(main30, avg(main30.map(p => p[1]))),
        src: T('ENTSO-E · 30 jours, moyenne en tirets · barre : ', 'ENTSO-E · 30 days, average dashed · bar: ') + both.length + T(' zones du jour', ' zones of the day') },
      { ico: 'imb', title: T('Équilibrage', 'Balancing'), route: 'markets/spot/imbalance', lab: T('Prix des écarts PRE− France · moyenne du ', 'France PRE− imbalance price · average of ') + dm(iL && iL.d), big: nf(iL && iL.s), u: '€/MWh',
        c: chgP(pct(iL && iL.s, iP && iP.s)), vs: T('vs veille', 'vs day before'),
        sub: 'PRE+ ' + nf(iL && iL.l) + ' · day-ahead ' + nf(iL && iL.da) + ' €/MWh' + (iL && ok(iL.s) && ok(iL.da) ? T(' · écart PRE− ', ' · PRE− spread ') + sg(iL.s - iL.da) : ''),
        extra: iL ? tickBar([['PRE+', iL.l, FALL, nf(iL.l)], ['day-ahead', iL.da, 'var(--text)', nf(iL.da)], ['PRE−', iL.s, RISE, nf(iL.s)]]) : '',
        chart: ch2(iPts.slice(-30).map(x => [x.d, x.s]), avg(iPts.slice(-30).map(x => x.s))), src: T('ENTSO-E (prix des écarts RTE) · moyenne du jour, 30 jours · barre : PRE+, day-ahead et PRE− du jour', 'ENTSO-E (RTE imbalance prices) · daily average, 30 days · bar: the day’s PRE+, day-ahead and PRE−') },
      { ico: 'neg', title: T('Prix négatifs', 'Negative prices'), route: RN, lab: T('Heures négatives ', 'Negative hours ') + Z.name + T(' depuis janvier', ' since January'), big: nf(nY, 0), u: 'h',
        c: chgA(ok(nY) && ok(nP) ? nY - nP : null, 'h', 0), vs: T('vs ', 'vs ') + (Y - 1) + T(' à date', ' to date'),
        sub: cap1(MON[m - 1]) + T(' à date : ', ' to date: ') + nf(mtd, 0) + ' h (' + (Y - 1) + T(' : ', ': ') + nf(mtdLY, 0) + ' h)',
        extra: cmpBar([[String(Y), nY, tone(nY, nP), nf(nY, 0) + ' h'], [String(Y - 1), nP, FLAT, nf(nP, 0) + ' h']]), chart: ch2(neg12, null, 0, mfmt),
        src: T('ENTSO-E · heures par mois, 12 mois · barre : janvier à ', 'ENTSO-E · hours per month, 12 months · bar: January to ') + MON[m - 1] + T(', cette année et l’an passé', ', this year and last') },
      { ico: 'fwd', title: T('Prix à terme', 'Forwards'), route: RF, lab: (lab(y1) || 'Cal+1') + ' · ' + fwdName + ' · base', big: nf(y1 && y1.value, 2), u: fwdU, c: chgP(y1 && y1.varD1Pct), vs: T('vs séance préc.', 'vs prev. session'),
        sub: (lab(m1) || 'M+1') + ' ' + nf(m1 && m1.value, 2) + ' (' + sg(m1 && m1.varD1Pct, 2) + ' %) · ' + (lab(y2) || 'Cal+2') + ' ' + nf(y2 && y2.value, 2),
        extra: rng52(cal, y1 && y1.value, lab(y1) || 'Cal+1', 1), chart: ch2(cal.slice(-30), null, 2),
        src: T('Données de marché · 30 séances · ', 'Market data · 30 sessions · ') + dm(y1 && y1.date) + T(' · barre : plus bas et plus haut sur 52 semaines', ' · bar: 52-week low and high') },
    ];
    // what moved: today's spot first, then the two biggest of the other moves
    const lead = ok(t) ? T('Le spot ', 'The ') + Z.name + T(' du ' + dm(d0) + ' ', ' spot for ' + dm(d0) + ' ') + verbP(pct(t, y)) + T(' sur la veille, à ', ' from the day before, to ') + '<b>' + nf(t) + ' €/MWh</b>' +
      (ok(tm) ? T(' ; pour demain, il ', '; for tomorrow it ') + verbP(pct(tm, t)) + T(' à ', ' to ') + '<b>' + nf(tm) + ' €/MWh</b>' : '') + '.' : '';
    const more = [];
    if (mover && mover.k !== bz) more.push([mover.x, T('En Europe, le plus fort mouvement du jour : ', 'The biggest move in Europe today: ') + zn(mover.k) + ' (' + inl(mover.x, sg(mover.a) + ' €/MWh') + T(', soit ', ', ') + sg(mover.x) + T(' %, à ', ' %, to ') + nf(mover.v) + ' €/MWh).']);
    if (y1 && ok(y1.varW1Pct)) more.push([y1.varW1Pct, T('Sur une semaine, le ', 'Over a week, ') + lab(y1) + ' ' + fwdName + ' ' + verbP(y1.varW1Pct, true) + ' (' + nf(y1.value, 2) + ' ' + fwdU + ').']);
    if (m1 && ok(m1.varW1Pct)) more.push([m1.varW1Pct, T('Le mois prochain (', 'Next month (') + lab(m1) + ') ' + verbP(m1.varW1Pct, true) + T(' en une semaine.', ' in a week.')]);
    const e = pct(eu, euY); if (ok(e)) more.push([e, T('La moyenne européenne ', 'The European average ') + verbP(e) + T(' sur la veille (', ' from the day before (') + nf(eu) + ' €/MWh).']);
    more.sort((a, b) => Math.abs(b[0]) - Math.abs(a[0]));
    return { date: d0, cards, moved: lead + ' ' + more.slice(0, 2).map(x => x[1]).join(' '),
      meth: [T('Prix day-ahead : ENTSO-E, moyenne publiée de chaque jour de livraison (heure de Paris). Europe : moyenne simple des zones publiées le jour même et la veille.', 'Day-ahead prices: ENTSO-E, the published average of each delivery day (Paris time). Europe: simple average of the zones published on the day and the day before.'),
        T('La barre place la zone choisie entre la zone la moins chère et la plus chère du jour (ENTSO-E). Équilibrage : moyenne du jour des prix des écarts France, PRE− (déficit) et PRE+ (surplus), au quart d’heure (ENTSO-E, prix publiés par RTE), face au day-ahead ; le dernier jour publié est en général la veille. Heures négatives : ENTSO-E, comme la page Prix négatifs. Prix à terme : données de marché, contrats base.', 'The bar places the chosen zone between the cheapest and the dearest zone of the day (ENTSO-E). Balancing: daily average of the French imbalance prices, PRE− (deficit) and PRE+ (surplus), by quarter-hour (ENTSO-E, prices published by RTE), against the day-ahead; the latest day published is usually yesterday. Negative hours: ENTSO-E, as on the Negative prices page. Forwards: market data, baseload contracts.')] };
  }

  // ═══ Gaz & CO₂ ═══
  async function fuelsCards() {
    const C = await pkc(); if (!C) return null;
    const d0 = day(0), Y = +d0.slice(0, 4), yr = String(Y + 1);
    const t = C.last('ttf'), e = C.last('eua'), p = C.last('peg'), ag = C.last('agsi'), ttf = (C.pts('ttf') || []).filter(x => ok(x[1])).slice(-30);
    const com = await get('data/commodities.json'), cy = com && com.calYears && com.calYears.ttf && com.calYears.ttf[yr];
    const tc = cy ? cy.dates.map((d, i) => [d, cy.values[i]]).filter(x => ok(x[1])) : [], tl = last(tc), tp = prev(tc);
    const ed = com && com.curves && (com.curves.eua || []).find(x => x.tenor === 'Dec-' + yr.slice(2));
    const days = [].concat(...(await Promise.all(monthsBack(d0, 2).map(k => monthly(k, 'FR'))))).filter(x => x.d <= d0);
    const dT = await get('data/history/daily/' + d0 + '.json'), fr = dT && dT.zones && dT.zones.FR && dT.zones.FR.avg, de = dT && dT.zones && dT.zones.DE_LU && dT.zones.DE_LU.avg;
    if (ok(fr) && (!days.length || last(days).d < d0)) days.push({ d: d0, avg: fr });
    const ss = days.slice(-30).map(x => { const r = C.refsFor(x.d); return [x.d, C.cleanSpark(x.avg, r.ttf, r.eua)]; }), sL = last(ss), sP = prev(ss);
    const r0 = C.refsFor(d0), cd = C.cleanDark(de, r0.coal, r0.eurusd, r0.eua);
    const cards = [
      { ico: 'spot', title: T('Prix spot', 'Fuel spot prices'), route: 'markets/fuels', lab: T('Gaz TTF day-ahead · ', 'TTF day-ahead gas · ') + dm(t && t.d), big: nf(t && t.v, 2), u: '€/MWh', c: chgP(t && t.pct), vs: T('vs séance préc.', 'vs prev. session'), x: t && t.pct, mv: T('le gaz TTF', 'TTF gas'),
        sub: 'EUA ' + C.contractLabel('eua') + ' ' + nf(e && e.v, 2) + ' €/t (' + sg(e && e.pct, 2) + ' %)' + (p ? ' · PEG ' + nf(p.v, 2) : '') + (ag ? T(' · stockage UE ', ' · EU storage ') + nf(ag.v) + ' %' : ''),
        extra: rng52(C.pts('ttf'), t && t.v, 'TTF', 1),
        chart: ch2(ttf, avg(ttf.map(x => x[1])), 2), src: T('Données de marché · TTF, 30 séances, moyenne en tirets · barre : 52 semaines · GIE AGSI', 'Market data · TTF, 30 sessions, average dashed · bar: 52 weeks · GIE AGSI') },
      { ico: 'fwd', title: T('Prix à terme', 'Forwards'), route: 'markets/fuels/forwards', lab: 'TTF Cal ' + yr.slice(2) + ' · ' + dm(tl && tl[0]), big: nf(tl && tl[1], 2), u: '€/MWh', c: chgP(pct(tl && tl[1], tp && tp[1])), vs: T('vs séance préc.', 'vs prev. session'),
        x: pct(tl && tl[1], tp && tp[1]), mv: T('le TTF Cal ', 'TTF Cal ') + yr.slice(2),
        sub: 'EUA ' + (ed ? ed.label : 'Dec-' + yr.slice(2)) + ' ' + nf(ed && ed.value, 2) + ' €/t (' + sg(ed && ed.varD1Pct, 2) + ' %)', extra: rng52(tc, tl && tl[1], 'Cal ' + yr.slice(2), 1),
        chart: ch2(tc.slice(-30), null, 2), src: T('ICE Endex · 30 séances · barre : 52 semaines', 'ICE Endex · 30 sessions · bar: 52 weeks') },
      { ico: 'spread', title: 'Spark & dark spreads', route: 'markets/fuels/spreads', lab: T('Clean spark France · ', 'France clean spark · ') + dm(sL && sL[0]), big: sg(sL && sL[1]), u: '€/MWh',
        c: chgA(sL && sP && ok(sL[1]) && ok(sP[1]) ? sL[1] - sP[1] : null, '€/MWh'), vs: T('vs veille', 'vs day before'),
        sub: T('Clean dark Allemagne ', 'Germany clean dark ') + sg(cd) + ' €/MWh',
        extra: cmpBar([[T('spark FR', 'spark FR'), sL && sL[1], gc('gas'), sg(sL && sL[1])], [T('dark DE', 'dark DE'), cd, gc('coal'), sg(cd)]]),
        chart: ch2(ss, null, 1), src: T('Calcul PowerKlock · spot ENTSO-E, TTF, EUA · 30 jours · barre : spark et dark du jour', 'PowerKlock calculation · ENTSO-E spot, TTF, EUA · 30 days · bar: the day’s spark and dark') },
    ];
    return { date: d0, cards,
      meth: [T('TTF et EUA : données de marché, dernière clôture et variation sur la clôture précédente différente. Stockage : GIE AGSI.', 'TTF and EUA: market data, last close and change on the previous different close. Storage: GIE AGSI.'),
        T('Clean spark : spot day-ahead France (ENTSO-E) moins le coût du gaz (rendement 49 %) et du CO₂ (0,202 t/MWh thermique), comme la page Spark & dark spreads.', 'Clean spark: French day-ahead spot (ENTSO-E) minus the cost of gas (49 % efficiency) and CO₂ (0.202 t/MWh thermal), as on the Spark & dark spreads page.')] };
  }

  // ═══ ENR & PPA ═══
  async function renCards() {
    const d0 = day(0), Y = +d0.slice(0, 4), yr = String(Y + 1).slice(2);
    const [b, m0, csv, au, cpy, mixD] = await Promise.all([get('data/history/ppa_benchmark.json'), get('data/m0.json'), getText('data/go_prices.csv'), get('data/go_auctions.json'), get('data/history/capacity.json'), frMix('FR')]);
    const ks = Object.keys((b && b.days) || {}).sort(), ppa = f => ks.map(k => [k, b.days[k] && b.days[k][f] && b.days[k][f].ppa]).filter(p => ok(p[1]));
    const solar = ppa('solar'), wind = ppa('wind'), lastDay = ks.length ? b.days[last(ks)] : null, tenor = String((lastDay && lastDay.tenor) || '').replace(/-/g, '–');
    const ms = ((m0 && m0.months) || []).filter(x => x.complete), l = last(ms), ly = l && ms.find(x => x.month === (+l.month.slice(0, 4) - 1) + l.month.slice(4)), m12 = ms.slice(-12);
    const go = goSeries(csv, String(Y + 1)), g0L = last(goSeries(csv, String(Y)));
    const auc = ((au && au.auctions) || []).map(a => [a.auction_month + '-15', ((a.by_technology || []).find(x => x.technology === 'Solar') || {}).price_eur_mwh]).filter(p => ok(p[1]));
    const f = cpy && cpy.countries && cpy.countries.FR, ty = f ? f.types : {}, sol = ty['Solar AC'] || ty.Solar || [], wnd = (ty['Wind onshore'] || []).map((v, i) => (v || 0) + ((ty['Wind offshore'] || [])[i] || 0));
    const capS = f ? f.years.map((yy, i) => [yy + '-07-01', sol[i]]).filter(p => ok(p[1]) && p[1] > 0) : [], capW = f ? f.years.map((yy, i) => [yy + '-07-01', wnd[i]]).filter(p => ok(p[1]) && p[1] > 0) : [];
    const gz = mixD.gz, ser = fuel => gz ? gz.days.map((d, i) => [d, ok(gz[fuel] && gz[fuel][i]) ? gz[fuel][i] / 1000 : null]).filter(x => x[0] < d0 && ok(x[1])) : [];
    const ws = ser('wind'), ss = ser('solar');
    const sL = last(solar), sP = prev(solar), wL = last(wind), wP = prev(wind), sW = before(solar, 7), wW = before(wind, 7);
    const gL = last(go), gP = prev(go), aL = last(auc), cS = last(capS), cS0 = prev(capS), cW = last(capW), wy = last(ws), wy0 = prev(ws), sy = last(ss);
    const vsLY = ly ? T('vs ', 'vs ') + MS[+ly.month.slice(5, 7) - 1] + ' ' + ly.month.slice(0, 4) : '';
    const mPts = (fl, k = 1) => m12.map(x => [x.month + '-15', x[fl] * k]);
    const cards = [
      { ico: 'ppa', title: T('Référence PPA', 'PPA benchmark'), route: 'renewables/ppa-ref', lab: T('PPA solaire pay-as-produced · ', 'Solar pay-as-produced PPA · ') + tenor, big: nf(sL && sL[1], 2), u: '€/MWh', c: chgP(pct(sL && sL[1], sP && sP[1])), vs: T('vs séance préc.', 'vs prev. session'),
        sub: T('Éolien ', 'Wind ') + nf(wL && wL[1], 2) + ' €/MWh (' + sg(pct(wL && wL[1], wP && wP[1]), 2) + ' %)',
        extra: cmpBar([[T('solaire', 'solar'), sL && sL[1], gc('solar'), nf(sL && sL[1], 2)], [T('éolien', 'wind'), wL && wL[1], gc('wind'), nf(wL && wL[1], 2)]]),
        chart: ch2(solar.slice(-30), null, 2), src: T('Calcul PowerKlock · 30 séances · ', 'PowerKlock calculation · 30 sessions · ') + dm(sL && sL[0]) + T(' · barre : solaire et éolien', ' · bar: solar and wind') },
      { ico: 'capture', title: T('Capture & cannibalisation', 'Capture & cannibalisation'), route: 'renewables/capture', lab: T('Taux de capture solaire · ', 'Solar capture rate · ') + (l ? monName(l.month) : ''), big: nf(l && l.solarRatio * 100, 0), u: '%',
        c: ly ? chgA((l.solarRatio - ly.solarRatio) * 100, 'pts', 0) : '', vs: vsLY, sub: T('Éolien ', 'Wind ') + nf(l && l.windRatio * 100, 0) + ' %' + (ly ? ' (' + sg((l.windRatio - ly.windRatio) * 100, 0) + ' pts)' : ''),
        extra: l ? cmpBar([[T('solaire', 'solar'), l.solarRatio * 100, gc('solar'), nf(l.solarRatio * 100, 0) + ' %'], [T('éolien', 'wind'), l.windRatio * 100, gc('wind'), nf(l.windRatio * 100, 0) + ' %']], 100) : '',
        chart: ch2(mPts('solarRatio', 100), null, 0, mfmt), src: T('RTE, ENTSO-E · prix capté / prix moyen, 12 mois · barre : 0 à 100 %', 'RTE, ENTSO-E · captured / average price, 12 months · bar: 0 to 100 %') },
      { ico: 'note', title: T('M0 & appels d’offres', 'M0 & tenders'), route: 'renewables/m0', lab: T('M0 solaire · ', 'Solar M0 · ') + (l ? monName(l.month) : ''), big: nf(l && l.solarM0), u: '€/MWh', c: ly ? chgP(pct(l.solarM0, ly.solarM0)) : '', vs: vsLY,
        sub: T('M0 éolien ', 'Wind M0 ') + nf(l && l.windM0) + ' €/MWh',
        extra: l ? cmpBar([[T('base', 'base'), l.base, FLAT, nf(l.base)], [T('éolien', 'wind'), l.windM0, gc('wind'), nf(l.windM0)], [T('solaire', 'solar'), l.solarM0, gc('solar'), nf(l.solarM0)]]) : '',
        chart: ch2(mPts('solarM0'), null, 0, mfmt), src: T('Estimation PowerKlock avant la CRE · 12 mois · barre : M0 face au prix moyen (base) du mois', 'PowerKlock estimate before the CRE · 12 months · bar: M0 against the month’s average (base) price') },
      { ico: 'prod', title: T('Production ENR', 'RES output'), route: 'renewables/production', lab: T('Éolien France · moyenne du ', 'Wind France · average of ') + dm(wy && wy[0]), big: nf(wy && wy[1]), u: 'GW', c: chgP(pct(wy && wy[1], wy0 && wy0[1])), vs: T('vs veille', 'vs day before'),
        sub: T('Solaire ', 'Solar ') + nf(sy && sy[1]) + ' GW', extra: cmpBar([[T('éolien', 'wind'), wy && wy[1], gc('wind'), nf(wy && wy[1]) + ' GW'], [T('solaire', 'solar'), sy && sy[1], gc('solar'), nf(sy && sy[1]) + ' GW']]),
        chart: ch2(ws.slice(-30), null, 1), src: T('Energy-Charts · 30 jours · barre : éolien et solaire de la veille', 'Energy-Charts · 30 days · bar: wind and solar the day before') },
      { ico: 'cap', title: T('Capacité installée', 'Installed capacity'), route: 'renewables/capacity', lab: T('Solaire installé France · ', 'Solar installed France · ') + (cS ? cS[0].slice(0, 4) : ''), big: nf(cS && cS[1]), u: 'GW',
        c: chgA(cS && cS0 ? cS[1] - cS0[1] : null, 'GW'), vs: T('vs an préc.', 'vs prev. year'), sub: T('Éolien ', 'Wind ') + nf(cW && cW[1]) + ' GW',
        extra: cmpBar([[T('solaire', 'solar'), cS && cS[1], gc('solar'), nf(cS && cS[1]) + ' GW'], [T('éolien', 'wind'), cW && cW[1], gc('wind'), nf(cW && cW[1]) + ' GW']]),
        chart: ch2(capS.slice(-8), null, 1, yfmt), src: T('Energy-Charts · 8 ans · barre : solaire et éolien installés', 'Energy-Charts · 8 years · bar: solar and wind installed') },
      { ico: 'go', title: T('Garanties d’origine', 'Guarantees of origin'), route: 'markets/go', lab: T('GO renouvelables Cal ', 'Renewable GOs Cal ') + yr, big: nf(gL && gL[1], 2), u: '€/MWh', c: chgP(pct(gL && gL[1], gP && gP[1])), vs: T('vs semaine préc.', 'vs prev. week'),
        sub: T('Enchère FR solaire ', 'FR solar auction ') + nf(aL && aL[1], 2) + ' €/MWh' + (aL ? ' (' + MS[+aL[0].slice(5, 7) - 1] + ')' : ''),
        extra: cmpBar([['Cal ' + yr, gL && gL[1], ACC, nf(gL && gL[1], 2)], ['Cal ' + String(Y).slice(2), g0L && g0L[1], FLAT, nf(g0L && g0L[1], 2)]]),
        chart: ch2(go.slice(-26), null, 2), src: T('Commerg · EEX · 26 semaines · barre : millésimes ', 'Commerg · EEX · 26 weeks · bar: vintages ') + (Y + 1) + T(' et ', ' and ') + Y },
    ];
    const lead = wL ? T('Le PPA éolien de référence (séance du ', 'The wind PPA benchmark (session of ') + dm(wL[0]) + ') ' + verbP(pct(wL[1], wP && wP[1])) + T(' sur la séance précédente, à ', ' on the previous session, to ') + '<b>' + nf(wL[1], 2) + ' €/MWh</b>' +
      (sL ? T(' ; le solaire ', '; solar ') + verbP(pct(sL[1], sP && sP[1])) + T(', à ', ', to ') + '<b>' + nf(sL[1], 2) + ' €/MWh</b>' : '') + '.' : '';
    const more = [];
    if (sL && sW) more.push([pct(sL[1], sW[1]), T('Sur une semaine, le PPA solaire ', 'Over a week, the solar PPA ') + verbP(pct(sL[1], sW[1]), true) + '.']);
    if (wL && wW) more.push([pct(wL[1], wW[1]), T('Sur une semaine, le PPA éolien ', 'Over a week, the wind PPA ') + verbP(pct(wL[1], wW[1]), true) + '.']);
    if (gL && gP) more.push([pct(gL[1], gP[1]), T('Le prix des GO renouvelables Cal ', 'The price of renewable GOs Cal ') + yr + ' ' + verbP(pct(gL[1], gP[1])) + T(' en une semaine (', ' in a week (') + nf(gL[1], 2) + ' €/MWh).']);
    if (wy && wy0) more.push([pct(wy[1], wy0[1]), T('Le ', 'On ') + dm(wy[0]) + T(', l’éolien a produit en moyenne ', ', wind generated on average ') + '<b>' + nf(wy[1]) + ' GW</b>' + T(' en France, ', ' in France, ') + inl(pct(wy[1], wy0[1]), sg(pct(wy[1], wy0[1]), 0) + ' %') + T(' sur la veille.', ' on the day before.')]);
    more.sort((a, c) => Math.abs(c[0]) - Math.abs(a[0]));
    return { date: d0, cards, moved: lead + ' ' + more.slice(0, 2).map(x => x[1]).join(' '),
      meth: [T('PPA de référence : calcul PowerKlock, PPA France pay-as-produced (', 'Benchmark PPA: PowerKlock calculation, French pay-as-produced PPA (') + tenor + T('), recalculé à chaque séance (page Référence PPA). Capture et M0 : RTE, ENTSO-E, mois complets.', '), recomputed every session (PPA benchmark page). Capture and M0: RTE, ENTSO-E, complete months.'),
        T('GO : milieu achat-vente des GO renouvelables AIB, millésime ', 'GOs: bid-ask mid of AIB renewable GOs, vintage ') + (Y + 1) + T(', une cotation par semaine datée de son envoi (Commerg) ; enchères françaises (EEX). Capacité et production : Energy-Charts.', ', one quote a week dated by its mail (Commerg); French auctions (EEX). Capacity and output: Energy-Charts.')] };
  }
  // the GO prices of one vintage, one quote a week dated by its mail: parsed_date is the day a back-filled file was read,
  // several weeks share it (the GO page and the former tile sorted on it)
  function goSeries(csv, year) {
    const rows = csv ? csv.trim().split('\n').map(r => r.split(',')) : [], H = rows.shift() || [], ix = n => H.indexOf(n);
    const by = {}; rows.filter(r => r[ix('product')] === 'GO AIB Renewable' && r[ix('year')] === year).forEach(r => { const d = r[ix('mail_date')] || r[ix('parsed_date')], v = (+r[ix('bid')] + +r[ix('ask')]) / 2; if (d && ok(v)) by[d] = v; });
    return Object.keys(by).sort().map(d => [d, by[d]]);
  }

  // ═══ Flexibilité ═══
  async function flexCards() {
    const d0 = day(0);
    const [b, idx, ...mon] = await Promise.all([get('data/history/bess_da.json'), get('data/history/bess_index.json')].concat(monthsBack(d0, 2).map(k => monthly(k, 'FR'))));
    const bm = ((b && b.months) || []).filter(x => String(x.m) < d0.slice(0, 7)), bl = last(bm), bp = prev(bm), pf = (x, h) => x && x[h] && x[h].pf;
    const days = [].concat(...mon).filter(x => x.d <= d0 && ok(x.max) && ok(x.min)), sp = days.map(x => [x.d, x.max - x.min]).slice(-30), spL = last(sp), spP = prev(sp);
    const fw = idx && idx.forward ? Object.keys(idx.forward).sort().map(d => [d, idx.forward[d].v]).filter(x => ok(x[1])) : [], fL = last(fw), f7 = before(fw, 7);
    // TB1 to TB4 of the latest day, from its quarter-hours (data/history/daily, ENTSO-E), as nested segments: each boundary is one TBn
    const dL = spL ? await get('data/history/daily/' + spL[0] + '.json') : null, tb = tbs(dL && dL.zones && dL.zones.FR && dL.zones.FR.hourly);
    const tbBar = tb && tb[0] > 0 ? stackBar([3, 2, 1, 0].map((i, j) => ['TB' + (i + 1), tb[i] - (i < 3 ? tb[i + 1] : 0), 'color-mix(in srgb, ' + gc('battery') + ' ' + (100 - j * 22) + '%, transparent)', nf(tb[i], 0)]), 'TB1–TB4', true) : '';
    const fLtm = fL && idx.forward[fL[0]].ltm;
    const cards = [
      { ico: 'spread', title: T('Spreads batterie', 'Battery spreads'), route: 'markets/spot/spread', lab: T('Max − min France · ', 'France max − min · ') + dm(spL && spL[0]), big: nf(spL && spL[1]), u: '€/MWh',
        c: chgP(pct(spL && spL[1], spP && spP[1])), vs: T('vs veille', 'vs day before'), x: pct(spL && spL[1], spP && spP[1]), mv: T('l’écart entre heures chères et bon marché', 'the gap between dear and cheap hours'), per: T('sur la veille', 'from the day before'),
        sub: T('Moyenne 30 jours ', '30-day average ') + nf(avg(sp.map(x => x[1]))) + ' €/MWh', extra: tbBar,
        chart: ch2(sp, avg(sp.map(x => x[1]))), src: T('ENTSO-E · écart du jour, 30 jours · barre : TB4 à TB1 du jour (€/MWh)', 'ENTSO-E · daily gap, 30 days · bar: the day’s TB4 to TB1 (€/MWh)') },
      { ico: 'bess', title: T('Indice BESS', 'BESS index'), route: 'tools/bess-index', lab: T('Batterie 2 h à terme · ', 'Forward 2 h battery · ') + dm(fL && fL[0]), big: nf(fL && fL[1]), u: T('k€/MW/an', 'k€/MW/yr'),
        c: chgP(pct(fL && fL[1], f7 && f7[1])), vs: T('vs 7 jours avant', 'vs 7 days earlier'), x: pct(fL && fL[1], f7 && f7[1]), mv: T('l’indice BESS à terme', 'the forward BESS index'), per: T('en une semaine', 'in a week'),
        sub: T('Bande ', 'Strip ') + esc(String((idx && idx.strip) || '').replace(/-/g, '–')) + T(' · 12 mois réalisés ', ' · last 12 months ') + nf(fLtm),
        extra: cmpBar([[T('à terme', 'forward'), fL && fL[1], tone(fL && fL[1], fLtm), nf(fL && fL[1])], [T('12 mois', '12 months'), fLtm, FLAT, nf(fLtm)]]),
        chart: ch2(fw.slice(-30), null, 1), src: T('Calcul PowerKlock · batterie 1 MW, 2 h · 30 points · barre : à terme face aux 12 mois réalisés', 'PowerKlock calculation · 1 MW, 2 h battery · 30 points · bar: forward against the last 12 months') },
      { ico: 'bess', title: T('Batteries', 'Batteries'), route: 'markets/bess', lab: T('Batterie 2 h · ', '2 h battery · ') + (bl ? monName(String(bl.m)) : ''), big: nf(pf(bl, '2h')), u: T('k€/MW/an', 'k€/MW/yr'),
        c: chgP(pct(pf(bl, '2h'), pf(bp, '2h'))), vs: bp ? T('vs ', 'vs ') + MS[+String(bp.m).slice(5, 7) - 1] : '', x: pct(pf(bl, '2h'), pf(bp, '2h')), mv: T('la valeur d’une batterie 2 h', 'the value of a 2 h battery'), per: T('sur un mois', 'over a month'),
        sub: T('Batterie 4 h ', '4 h battery ') + nf(pf(bl, '4h')) + T(' k€/MW/an', ' k€/MW/yr'),
        extra: cmpBar([['1 h', pf(bl, '1h'), FLAT, nf(pf(bl, '1h'))], ['2 h', pf(bl, '2h'), gc('battery'), nf(pf(bl, '2h'))], ['4 h', pf(bl, '4h'), FLAT, nf(pf(bl, '4h'))]]),
        chart: ch2(bm.slice(-12).map(x => [x.m + '-15', pf(x, '2h')]), null, 0, mfmt),
        src: T('Calcul PowerKlock · day-ahead ENTSO-E · 12 mois · barre : 1 h, 2 h et 4 h du mois', 'PowerKlock calculation · ENTSO-E day-ahead · 12 months · bar: 1 h, 2 h and 4 h for the month') },
    ];
    return { date: d0, cards,
      meth: [T('Batteries et indice BESS : batterie optimisée chaque jour sur le day-ahead France (ENTSO-E), en k€ par MW et par an ; l’indice à terme rejoue la bande calendaire des forwards.', 'Batteries and BESS index: a battery optimised every day on the French day-ahead (ENTSO-E), in k€ per MW per year; the forward index replays the calendar strip of forwards.'),
        T('Spreads batterie : prix le plus haut moins le plus bas du jour, France (ENTSO-E) ; la barre montre TB4 à TB1 du même jour : moyenne des n heures les plus chères moins celle des n heures les moins chères (n = 4 à 1, une heure = moyenne de ses quarts d’heure).', 'Battery spreads: highest minus lowest price of the day, France (ENTSO-E); the bar shows TB4 to TB1 of the same day: the mean of the n dearest hours minus that of the n cheapest (n = 4 to 1, an hour = the mean of its quarter-hours).')] };
  }

  // ═══ Système ═══
  async function sysCards() {
    const d0 = day(0), C = await pkc();
    const [mixD, out, ci, ld, dY, cb, bil] = await Promise.all([frMix('FR'), get('data/history/fr_outages.json'), get('data/carbon_insights.json'), get('data/load.json'), get('data/history/daily/' + day(-1) + '.json'),
      get('data/crossborder.json'), get('data/history/bilan.json')]);
    // generation (Energy-Charts)
    const tot = mixD.tot.slice(-30), pL = last(tot), pP = prev(tot), mt = mixD.mix.reduce((s, x) => s + x[1], 0), sh = f => { const x = mixD.mix.find(q => q[0] === f); return x && mt ? x[1] / mt * 100 : null; };
    // nuclear available
    const nuc = C ? (C.pts('fr_nuc_avail') || []).filter(x => ok(x[1])).map(x => [x[0], x[1] / 1000]) : [], nL = last(nuc), n7 = before(nuc, 7);
    // outages: the latest revision of each event, the power unavailable at noon each day (ENTSO-E, REMIT)
    const evs = {}; ((out && out.events) || []).forEach(e => { if (!evs[e.id] || e.rev > evs[e.id].rev) evs[e.id] = e; });
    const evl = Object.values(evs), unav = iso => { const t = iso + 'T11:00Z'; let s = 0; evl.forEach(e => { if (e.start <= t && e.end > t && ok(e.unavail)) s += e.unavail; }); return s / 1000; };
    const nucNow = evl.filter(e => e.fuel === 'nuclear' && e.start <= d0 + 'T11:00Z' && e.end > d0 + 'T11:00Z').reduce((s, e) => s + (e.unavail || 0), 0) / 1000;
    const units = new Set(evl.filter(e => e.fuel === 'nuclear' && e.start <= d0 + 'T11:00Z' && e.end > d0 + 'T11:00Z').map(e => e.unit)).size, oNow = unav(d0);
    // carbon intensity (data/carbon_insights.json, RTE and the IPCC factors)
    const rows = (ci && ci.countries && ci.countries.rows) || [], cf = rows.find(r => r.z === 'FR'), cde = rows.find(r => r.z === 'DE_LU');
    const cRows = rows.filter(r => ok(r.day)).sort((a, b) => a.day - b.day), cLo = cRows[0], cHi = last(cRows);
    const yrs = bil && bil.years ? Object.keys(bil.years).sort() : [], co2y = yrs.map(yy => [yy + '-07-01', bil.years[yy].co2_g_kwh]).concat(bil && bil.current ? [[bil.current.year + '-07-01', bil.current.now.co2_g_kwh]] : []);
    // demand: the last quarter-hour published against the same quarter-hour the day before (RTE)
    const fr = ld && ld.countries && ld.countries.FR, act = (fr && fr.actual) || [], li = act.map((v, i) => ok(v) ? i : -1).filter(i => i >= 0).pop();
    const cur = li != null && li >= 0 ? act[li] : null, yl = dY && dY.zones && dY.zones.FR && dY.zones.FR.load, ycur = yl && li != null ? yl[li] : null;
    const hh = i => { const q = Math.floor(i * 24 / (act.length || 96)); return String(q).padStart(2, '0') + ' h'; };
    const fcs = ((fr && fr.forecast) || []).map((v, i) => [i, ok(v) ? v / 1000 : null]), fcur = li != null && li >= 0 && fr.forecast ? fr.forecast[li] : null;
    // exchanges and the year's review (RTE éCO2mix, data/history/bilan.json)
    const now = bil && bil.current && bil.current.now, pr = bil && bil.current && bil.current.prev_same_period, frx = (cb && cb.countries && cb.countries.FR) || [];
    const xE = frx.reduce((s, x) => s + (x.exports || 0), 0) / 1000, xI = frx.reduce((s, x) => s + (x.imports || 0), 0) / 1000, net = xE - xI;
    const inst = now && now.capacityEst && now.capacityEst.nuclear;
    const nx = yrs.map(yy => [yy + '-07-01', bil.years[yy].net_export]);
    const bm = bil && bil.months ? [].concat(...Object.keys(bil.months).sort().map(yy => Object.keys(bil.months[yy]).sort().map(mm => [mm + '-15', bil.months[yy][mm].load]))).filter(x => ok(x[1]) && x[0] < d0.slice(0, 7)).slice(-12) : [];
    const cards = [
      { ico: 'prod', title: T('Production', 'Generation'), route: 'system/generation', lab: T('Production France · moyenne du ', 'French generation · average of ') + dm(pL && pL[0]), big: nf(pL && pL[1]), u: 'GW', c: chgP(pct(pL && pL[1], pP && pP[1])), vs: T('vs veille', 'vs day before'),
        x: pct(pL && pL[1], pP && pP[1]), mv: T('la production française', 'French generation'), per: T('sur la veille', 'from the day before'),
        sub: T('Nucléaire ', 'Nuclear ') + nf(sh('nuclear'), 0) + ' % · ' + T('éolien et solaire ', 'wind and solar ') + nf((sh('wind') || 0) + (sh('solar') || 0), 0) + ' %', extra: mixBar(mixD.mix, T('Production du ', 'Generation on ') + dm(mixD.d)),
        chart: ch2(tot, null, 1), src: T('Energy-Charts (Fraunhofer ISE) · 30 jours', 'Energy-Charts (Fraunhofer ISE) · 30 days') },
      { ico: 'load', title: T('Consommation', 'Demand'), route: 'system/demand', lab: T('France · ', 'France · ') + (li != null && li >= 0 ? hh(li) : ''), big: nf(cur / 1000), u: 'GW', c: chgP(pct(cur, ycur)), vs: T('vs veille même heure', 'vs same hour yesterday'),
        x: pct(cur, ycur), mv: T('la consommation française', 'French demand'), per: T('sur la veille à la même heure', 'from the same hour yesterday'),
        sub: T('Pointe prévue ', 'Forecast peak ') + nf(fr && fr.peak / 1000) + ' GW',
        extra: cmpBar([[T('réalisé', 'actual'), cur / 1000, tone(cur, fcur), nf(cur / 1000) + ' GW'], [T('prévu', 'forecast'), fcur / 1000, FLAT, nf(fcur / 1000) + ' GW']]),
        chart: ch2(fcs, null, 1, i => hh(+i)), src: T('RTE · prévision du jour, heure par heure · barre : réalisé et prévu au même quart d’heure', 'RTE · today’s forecast, hour by hour · bar: actual and forecast for the same quarter-hour') },
      { ico: 'flows', title: T('Échanges', 'Exchanges'), route: 'system/demand/flows', lab: T('Solde exportateur ', 'Net exports ') + (now ? bil.current.year + T(' à date', ' to date') : ''), big: nf(now && now.net_export), u: 'TWh',
        c: chgP(pct(now && now.net_export, pr && pr.net_export)), vs: T('vs ', 'vs ') + (bil && bil.current ? bil.current.year - 1 : '') + T(' à date', ' to date'),
        sub: (net >= 0 ? T('En ce moment : export ', 'Right now: exporting ') : T('En ce moment : import ', 'Right now: importing ')) + nf(Math.abs(net), 1) + ' GW',
        extra: stackBar([[T('export', 'exports'), xE, gc('hydro'), nf(xE, 1) + ' GW'], [T('import', 'imports'), xI, gc('other'), nf(xI, 1) + ' GW']], '', true),
        chart: ch2(nx.slice(-10), null, 0, yfmt), src: T('RTE éCO2mix · ENTSO-E · par an · barre : exports et imports en ce moment', 'RTE éCO2mix · ENTSO-E · yearly · bar: exports and imports right now') },
      { ico: 'nuc', title: T('Nucléaire', 'Nuclear'), route: 'system/generation/nuclear', lab: T('Puissance disponible · ', 'Power available · ') + dm(nL && nL[0]), big: nf(nL && nL[1]), u: 'GW', c: chgP(pct(nL && nL[1], n7 && n7[1])), vs: T('vs 7 jours avant', 'vs 7 days earlier'),
        x: pct(nL && nL[1], n7 && n7[1]), mv: T('le nucléaire disponible', 'available nuclear'), per: T('en une semaine', 'in a week'),
        sub: T('Arrêts en cours : ', 'Outages in progress: ') + nf(nucNow) + T(' GW nucléaire (', ' GW nuclear (') + units + T(' réacteurs), ', ' reactors), ') + nf(oNow) + T(' GW toutes filières', ' GW all sources'),
        extra: nL && ok(inst) && inst > nL[1] ? stackBar([[T('disponible', 'available'), nL[1], gc('nuclear'), nf(nL[1]) + ' GW'], [T('parc installé', 'installed fleet'), inst - nL[1], FLAT, nf(inst) + ' GW']], '', true) : '',
        chart: ch2(nuc.slice(-30), null, 1), src: T('PowerKlock (RTE, EDF) · arrêts ENTSO-E (REMIT) · 30 jours · barre : sur ', 'PowerKlock (RTE, EDF) · ENTSO-E outages (REMIT) · 30 days · bar: out of ') + nf(inst) + T(' GW installés (RTE éCO2mix)', ' GW installed (RTE éCO2mix)') },
      { ico: 'co2', title: T('Intensité carbone', 'Carbon intensity'), route: 'system/carbon', lab: T('France · ', 'France · ') + dm(ci && ci.countries && ci.countries.day), big: nf(cf && cf.day, 0), u: 'g/kWh',
        c: chgA(cf ? cf.day - cf.m30 : null, 'g', 0), vs: T('vs moyenne 30 j', 'vs 30-day average'), sub: cde ? T('Allemagne ', 'Germany ') + nf(cde.day, 0) + ' g/kWh' : '',
        extra: cf && cLo && cHi ? rngBar(cLo.day, cHi.day, cf.day, cLo.z === 'FR' ? T('le plus bas', 'the lowest') : zn(cLo.z) + ' ' + nf(cLo.day, 0), 'France ' + nf(cf.day, 0), cHi.z === 'FR' ? T('le plus haut', 'the highest') : zn(cHi.z) + ' ' + nf(cHi.day, 0)) : '',
        chart: ch2(co2y.slice(-10), null, 0, yfmt), src: T('RTE éCO2mix · facteurs GIEC · par an depuis ', 'RTE éCO2mix · IPCC factors · yearly since ') + (co2y.slice(-10)[0] || [''])[0].slice(0, 4) + T(' · barre : les ', ' · bar: the ') + cRows.length + T(' pays suivis, ENTSO-E', ' countries followed, ENTSO-E') },
      { ico: 'bilan', title: T('Bilan électrique', 'Power review'), route: 'system/bilan', lab: T('Consommation ', 'Demand ') + (now ? bil.current.year + T(' à date', ' to date') : ''), big: nf(now && now.load), u: 'TWh',
        c: chgP(pct(now && now.load, pr && pr.load)), vs: T('vs ', 'vs ') + (bil && bil.current ? bil.current.year - 1 : '') + T(' à date', ' to date'),
        sub: T('Production ', 'Generation ') + nf(now && now.production) + T(' TWh, bas carbone ', ' TWh, low-carbon ') + nf(now && now.low_carbon_pct) + ' %',
        extra: now && ok(now.low_carbon_pct) ? stackBar([[T('bas carbone', 'low-carbon'), now.low_carbon_pct, gc('nuclear'), nf(now.low_carbon_pct) + ' %'], [T('fossile', 'fossil'), 100 - now.low_carbon_pct, gc('fossil'), nf(100 - now.low_carbon_pct) + ' %']], '', true) : '',
        chart: ch2(bm, null, 1, mfmt), src: T('RTE éCO2mix · consommation par mois, 12 mois · barre : production de l’année', 'RTE éCO2mix · demand per month, 12 months · bar: the year’s generation') },
    ];
    return { date: d0, cards,
      meth: [T('Production et mix : Energy-Charts (Fraunhofer ISE), moyenne de la veille. Consommation : RTE, dernier quart d’heure publié face au même quart d’heure la veille. Échanges et bilan : RTE éCO2mix, année à date face à la même période l’an passé.', 'Generation and mix: Energy-Charts (Fraunhofer ISE), the day before’s average. Demand: RTE, the last quarter-hour published against the same quarter-hour the day before. Exchanges and review: RTE éCO2mix, year to date against the same period last year.'),
        T('Nucléaire : puissance disponible du parc (PowerKlock d’après RTE et EDF) ; arrêts en cours : dernière révision de chaque arrêt déclaré (ENTSO-E, REMIT), puissance indisponible à midi. Intensité carbone : RTE éCO2mix et facteurs GIEC. La carte d’Europe et les régions restent dans le menu.', 'Nuclear: available fleet capacity (PowerKlock from RTE and EDF); outages in progress: latest revision of each declared outage (ENTSO-E, REMIT), power unavailable at noon. Carbon intensity: RTE éCO2mix and IPCC factors. The Europe map and the regions stay in the menu.')] };
  }

  // ═══ the cards ═══
  const goto = r => { if (window.pkGo) pkGo(r); else location.hash = '#' + r; };
  // nine rows per card, always all nine, so that the subgrid lines up every card of a row
  const cardHTML = c => '<div class="pkb-ovc" data-route="' + c.route + '" role="button" tabindex="0" title="' + T('Ouvrir la page', 'Open the page') + '">' +
    '<div class="hd">' + svg(c.ico) + '<span>' + esc(c.title) + '</span></div><div class="lab">' + c.lab + '</div><div class="big">' + c.big + (c.u ? '<u>' + c.u + '</u>' : '') + '</div>' +
    '<div class="ch">' + (c.c ? '<span class="pkb-ovc-c">' + c.c + '</span>' + (c.vs ? '<span class="pkb-ovc-vs">' + c.vs + '</span>' : '') : '<span class="pkb-ovc-vs">–</span>') + '</div>' +
    '<div class="sub">' + (c.sub || '') + '</div><div class="ex">' + (c.extra || '') + '</div><div class="cv">' + (c.chart || '') + '</div><div class="src">' + c.src + '</div>' +
    '<a class="lk" href="#' + c.route + '" data-route="' + c.route + '">' + T('Ouvrir', 'Open') + ' →</a></div>';
  // what moved, for the sections without a sentence of their own: the three biggest changes of the cards
  const movedOf = M => { const mv = M.cards.filter(c => ok(c.x) && c.mv).sort((a, b) => Math.abs(b.x) - Math.abs(a.x)).slice(0, 3);
    return mv.map(c => cap1(c.mv) + ' ' + verbP(c.x) + (c.per ? ' ' + c.per : '') + T(', à ', ', to ') + '<b>' + c.big + ' ' + c.u + '</b>.').join(' '); };
  function render(box, M) {
    const moved = M.moved || movedOf(M);
    box.innerHTML = (moved ? '<div class="pkb-ov3-moved"><span class="k">' + T('Ce qui a bougé', 'What moved') + ' · ' + dm(M.date) + '</span><p>' + moved + '</p></div>' : '') +
      '<div class="pr-home-section-label">' + T('Les pages de la rubrique', 'Pages in this section') + '</div>' +
      '<div class="pkb-ovc-g n' + M.cards.length + '">' + M.cards.map(cardHTML).join('') + '</div>' +
      '<details class="pkb-ov3-meth"><summary>' + T('Méthode et sources', 'Method and sources') + '</summary><ul>' + M.meth.map(x => '<li>' + x + '</li>').join('') + '</ul></details>';
    if (window.PKTone) setTimeout(() => PKTone.run(), 50);
  }
  function mount(host, isOn, build, live) {
    if (!host) return;
    host.classList.add('pkb-ovc-box');
    host.innerHTML = '<div class="fuel-note">' + T('Chargement…', 'Loading…') + '</div>';
    const go = e => { const t = e.target.closest('[data-route]'); if (!t || !host.contains(t) || e.target.closest('summary, details')) return; if (e.type === 'keydown' && e.key !== 'Enter') return; e.preventDefault(); goto(t.dataset.route); };
    host.addEventListener('click', go); host.addEventListener('keydown', go);
    let done = false, busy = false;
    const draw = async () => { if (busy) return; busy = true;
      try { const M = await build(); if (M) render(host, M); else host.innerHTML = ''; } catch (e) { console.warn('cards', host.id, e); host.innerHTML = '<div class="fuel-note">' + T('Données indisponibles', 'Data unavailable') + '</div>'; } finally { busy = false; } };
    const run = () => { if (done || !isOn()) return; done = true; draw(); };
    [host.closest('.page'), host.closest('[data-subdomain-panel]')].filter(Boolean).forEach(el => new MutationObserver(run).observe(el, { attributes: true, attributeFilter: ['class'] }));
    window.addEventListener('load', () => setTimeout(run, 80));
    setTimeout(run, 300);
    // the zone chosen at the top (Électricité): the cards follow it
    if (live) {
      document.addEventListener('change', e => { if (e.target && /^pk-zone/.test(e.target.id || '')) { if (isOn()) setTimeout(draw, 60); else done = false; } });
      // tomorrow's day-ahead is published around 1 pm: the cards fill themselves, without reloading the page
      setInterval(() => { if (!document.hidden && isOn()) draw(); }, 5 * 60 * 1000);
    }
  }
  const elec = document.getElementById('pkb-elec-cards'), elecP = elec && elec.closest('[data-subdomain-panel]');
  mount(elec, () => !!elecP && elecP.classList.contains('active') && !!elecP.closest('.page.active'), elecCards, true);
  // the other entry pages are built by js/beta-entry.js: wait for them when this script came first
  const SEC = { 'pkb-fuels': fuelsCards, 'pkb-ren': renCards, 'pkb-flex': flexCards, 'pkb-sys': sysCards };
  Object.entries(SEC).forEach(([id, build]) => (function wait(n) { const h = document.getElementById(id + '-cards'); if (!h) { if (n < 50) setTimeout(() => wait(n + 1), 200); return; }
    const pg = h.closest('.page'); mount(h, () => pg.classList.contains('active'), build, false); })(0));
})();

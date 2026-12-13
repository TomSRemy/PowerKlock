/* « 7 décembre : quand la prévision décroche » : film dessiné sur un canevas 1920 × 1080.
   Données : film_data.json (build_data.py). Rythme : rythme.js. ?capture=1 expose __ready, __seek, __info, __duration. */
'use strict';
(async function () {
  const W = 1920, H = 1080;
  const Q = new URLSearchParams(location.search);
  const CAPTURE = Q.get('capture') === '1';
  const SCALE = parseFloat(Q.get('scale') || '1');
  const cv = document.getElementById('c');
  cv.width = Math.round(W * SCALE); cv.height = Math.round(H * SCALE);
  if (CAPTURE) document.documentElement.classList.add('capture');
  const ctx = cv.getContext('2d');

  // ---------- palette (DA § 1)
  const C = {
    bg: '#0a0e13', panel: '#0d1319', grid: '#1a2633', axis: '#243447', txt: '#FFFFFF', sec: '#B8C9D9',
    dis: '#7A93AB', tdis: '#4A6280', y: '#FFFD82', g: '#14D3A9', r: 'rgb(237,105,101)',
    nuc: 'rgb(167,139,250)', hyd: 'rgb(76,141,246)', gas: 'rgb(226,163,59)', wind: 'rgb(127,200,248)',
    sol: 'rgb(245,196,81)', orange: 'rgb(226,140,59)',
  };
  const rgba = (c, a) => c.startsWith('#')
    ? `rgba(${parseInt(c.slice(1, 3), 16)},${parseInt(c.slice(3, 5), 16)},${parseInt(c.slice(5, 7), 16)},${a})`
    : c.replace('rgb(', 'rgba(').replace(')', `,${a})`);

  // ---------- load
  const D = await (await fetch('film_data.json')).json();
  const logo = new Image();
  logo.src = '../../assets/logo-header-beta.png';
  await new Promise((ok) => { logo.onload = ok; logo.onerror = ok; });
  await Promise.all(['400', '600', '700'].map((w) => document.fonts.load(`${w} 40px Outfit`)));
  await document.fonts.ready;
  const CAP = Object.fromEntries(D.captions);

  // ---------- helpers
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, u) => a + (b - a) * u;
  const ease = (u) => { u = clamp(u); return u * u * (3 - 2 * u); };
  const P = (t, a, b) => clamp((t - a) / (b - a));
  const nf = (v, d = 0) => {
    const s = Math.abs(v).toFixed(d).replace('.', ',');
    const [i, f] = s.split(',');
    const g = i.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    return (v < 0 ? '− ' : '') + g + (f ? ',' + f : '');
  };
  const F = (w, s) => `${w} ${s}px Outfit, sans-serif`;
  let MEASURE = null; // collects drawn text while measuring a scene
  function txt(s, x, y, o = {}) {
    const { size = 24, w = 400, col = C.txt, align = 'left', base = 'alphabetic', alpha = 1, tick = false, knock = false } = o;
    if (alpha <= 0.002) return 0;
    if (MEASURE && !tick) MEASURE.push(s);
    ctx.save();
    ctx.font = F(w, size); ctx.textAlign = align; ctx.textBaseline = base;
    ctx.globalAlpha *= alpha;
    const wd = ctx.measureText(s).width;
    if (knock) {
      const x0 = align === 'center' ? x - wd / 2 : align === 'right' ? x - wd : x;
      ctx.fillStyle = rgba(C.bg, 0.82);
      const top = base === 'middle' ? y - size * 0.62 : base === 'top' ? y - 4 : y - size * 0.95;
      ctx.fillRect(x0 - 8, top, wd + 16, size * 1.25);
    }
    ctx.fillStyle = col; ctx.fillText(s, x, y);
    ctx.restore();
    return wd;
  }
  const tw = (s, size, w = 400) => { ctx.save(); ctx.font = F(w, size); const v = ctx.measureText(s).width; ctx.restore(); return v; };
  function line(pts, col, lw = 3, dash = null, alpha = 1) {
    if (pts.length < 2) return;
    ctx.save(); ctx.globalAlpha *= alpha; ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); ctx.restore();
  }
  function poly(pts, fill, alpha = 1) {
    if (pts.length < 3) return;
    ctx.save(); ctx.globalAlpha *= alpha; ctx.fillStyle = fill; ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill(); ctx.restore();
  }
  function dot(x, y, r, col, glow = 0) {
    ctx.save(); if (glow) { ctx.shadowColor = col; ctx.shadowBlur = glow; }
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.restore();
  }
  function arrow(x0, y0, x1, y1, col, lw = 4, head = 16, alpha = 1) {
    const a = Math.atan2(y1 - y0, x1 - x0);
    ctx.save(); ctx.globalAlpha *= alpha; ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = lw; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1 - Math.cos(a) * head * 0.8, y1 - Math.sin(a) * head * 0.8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x1, y1);
    ctx.lineTo(x1 - head * Math.cos(a - 0.45), y1 - head * Math.sin(a - 0.45));
    ctx.lineTo(x1 - head * Math.cos(a + 0.45), y1 - head * Math.sin(a + 0.45)); ctx.closePath(); ctx.fill(); ctx.restore();
  }
  function rrect(x, y, w, h, r, fill, stroke) {
    ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
  }

  // chart frame: box {x,y,w,h}, x range in hours (or anything), y range; log option
  function chart(box, x0, x1, y0, y1, o = {}) {
    const ly = !!o.log;
    const X = (v) => box.x + (v - x0) / (x1 - x0) * box.w;
    const Y = ly ? (v) => box.y + box.h - (Math.log10(v) - Math.log10(y0)) / (Math.log10(y1) - Math.log10(y0)) * box.h
      : (v) => box.y + box.h - (v - y0) / (y1 - y0) * box.h;
    return { box, X, Y, x0, x1, y0, y1 };
  }
  function grid(ch, yt, fy, xt, fx, unit, o = {}) {
    const { box, X, Y } = ch; const a = o.alpha ?? 1;
    ctx.save(); ctx.globalAlpha *= a; ctx.lineWidth = 1.5;
    for (const v of yt) { const y = Y(v); ctx.strokeStyle = C.grid; ctx.beginPath(); ctx.moveTo(box.x, y); ctx.lineTo(box.x + box.w, y); ctx.stroke(); txt(fy(v), box.x - 14, y, { size: 20, col: C.dis, align: 'right', base: 'middle', tick: true }); }
    ctx.strokeStyle = C.axis; ctx.beginPath(); ctx.moveTo(box.x, box.y + box.h); ctx.lineTo(box.x + box.w, box.y + box.h); ctx.stroke();
    for (const v of xt) txt(fx(v), X(v), box.y + box.h + 30, { size: 20, col: C.dis, align: 'center', tick: true });
    if (unit) txt(unit, box.x - 14, box.y - 22, { size: 20, col: C.sec, align: 'right', w: 600, tick: true });
    ctx.restore();
  }
  const hh = (v) => `${Math.floor(v)} h`;
  // series of 96 quarter-hours -> points; step = flat over the quarter-hour; upto in hours
  function qpts(ch, arr, { step = false, upto = 24, from = 0, to = 24 } = {}) {
    const pts = []; const segs = [pts];
    for (let q = Math.floor(from * 4); q < Math.min(96, Math.ceil(to * 4)); q++) {
      const v = arr[q]; const xa = q / 4;
      if (xa > upto) break;
      if (v === null || v === undefined) { if (segs[segs.length - 1].length) segs.push([]); continue; }
      const cur = segs[segs.length - 1];
      if (step) {
        cur.push([ch.X(xa), ch.Y(v)]);
        cur.push([ch.X(Math.min(xa + 0.25, upto)), ch.Y(v)]);
      } else {
        const xm = xa; // instant value at the start of the quarter-hour (éCO2mix convention)
        cur.push([ch.X(xm), ch.Y(v)]);
      }
    }
    if (!step) {
      // straight line: interpolate last partial segment up to `upto`
      const last = segs[segs.length - 1]; const qn = Math.floor(upto * 4);
      if (last.length && qn + 1 < 96 && arr[qn] != null && arr[qn + 1] != null && upto * 4 > qn) {
        const u = upto * 4 - qn; last.push([ch.X(upto), ch.Y(lerp(arr[qn], arr[qn + 1], u))]);
      }
    }
    return segs.filter((s) => s.length > 1);
  }
  const lines = (segs, col, lw, dash, alpha) => segs.forEach((s) => line(s, col, lw, dash, alpha));
  const valAt = (arr, h) => { const q = Math.floor(h * 4); const u = h * 4 - q; return arr[q + 1] == null ? arr[q] : lerp(arr[q], arr[q + 1], u); };
  function fillBetween(ch, a, b, upto, col, alpha, from = 0, cond = (x, y) => x > y) {
    // area where cond(a,b) between straight-line series a and b, from..upto hours
    let seg = [];
    const flush = () => { if (seg.length > 1) poly([...seg.map((p) => [p[0], p[1]]), ...seg.slice().reverse().map((p) => [p[0], p[2]])], col, alpha); seg = []; };
    for (let h = from; h <= upto + 1e-9; h += 1 / 16) {
      const va = valAt(a, h), vb = valAt(b, h);
      if (va == null || vb == null || !cond(va, vb)) { flush(); continue; }
      seg.push([ch.X(h), ch.Y(va), ch.Y(vb)]);
    }
    flush();
  }

  // one drawn text at a time (plan v11): alpha of annotation i among start times ts
  const one = (S, ts, i) => ease(P(S.lt, ts[i], ts[i] + 0.4)) * (i + 1 < ts.length ? 1 - ease(P(S.lt, ts[i + 1] - 0.3, ts[i + 1])) : 1);
  const V = D.v11;

  // ---------- France map
  const FR = { lon0: -5.2, lon1: 9.8, lat0: 41.2, lat1: 51.3 };
  function mapProj(box) {
    const k = Math.cos(46.5 * Math.PI / 180);
    const sx = box.w / ((FR.lon1 - FR.lon0) * k), sy = box.h / (FR.lat1 - FR.lat0);
    const s = Math.min(sx, sy);
    const ox = box.x + (box.w - (FR.lon1 - FR.lon0) * k * s) / 2, oy = box.y + (box.h - (FR.lat1 - FR.lat0) * s) / 2;
    return (lon, lat) => [ox + (lon - FR.lon0) * k * s, oy + (FR.lat1 - lat) * s];
  }
  function drawFrance(box, alpha = 1) {
    const pr = mapProj(box);
    ctx.save(); ctx.globalAlpha *= alpha;
    for (const ring of D.franceOutline) {
      ctx.beginPath(); ring.forEach(([lo, la], i) => { const [x, y] = pr(lo, la); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.closePath(); ctx.fillStyle = '#121b25'; ctx.fill(); ctx.strokeStyle = C.axis; ctx.lineWidth = 2; ctx.stroke();
    }
    ctx.restore();
    return pr;
  }

  // ---------- frequency decimation (min / max per column)
  const FM = D.freqMilli; // seconds from 12:00:00, mHz from 50 Hz
  const fBins = (n, s0, s1) => {
    const out = []; const step = (s1 - s0) / n;
    for (let i = 0; i < n; i++) {
      let mn = 1e9, mx = -1e9;
      for (let s = Math.floor(s0 + i * step); s < Math.floor(s0 + (i + 1) * step); s++) { const v = FM[s]; if (v != null) { if (v < mn) mn = v; if (v > mx) mx = v; } }
      out.push(mn > 1e8 ? null : [mn, mx]);
    }
    return out;
  };
  const FBINS = fBins(1100, 0, 18000);
  let FMIN_S = 0; FM.forEach((v, i) => { if (v != null && v < FM[FMIN_S]) FMIN_S = i; });
  // exact minimum time comes from build_data (raw values)
  const minAt = D.chk.freqMinAt.split(':').map(Number); FMIN_S = (minAt[0] - 12) * 3600 + minAt[1] * 60 + minAt[2];

  // ---------- layout
  const PANEL = { x: 40, y: 104, w: 1840, h: 756 };
  const BAND = { x: 40, y: 876, w: 1840, h: 184 };
  const BOX = { x: 190, y: 190, w: 1560, h: 520 }; // default chart box inside the panel

  // ---------- scenes
  const SRC = {
    a1: 'Source : RTE via ENTSO-E (prix des écarts, provisoires) et ENTSO-E (marché de la veille, France) · prix au quart d\'heure, 7 déc. 2026',
    b1: 'Source : RTE, éCO2mix (ODRÉ) · consommation réalisée et prévision de la veille, au quart d\'heure, 7 déc. 2026',
    t1: 'Source : Open-Meteo (CEPMMT), prévision de la veille et du jour même, 14–15 h · Weather data by Open-Meteo.com',
    b2: 'Source : RTE éCO2mix (réalisé), Energy-Charts / ENTSO-E (prévision de la veille) · solaire France, au quart d\'heure',
    w1: 'Source : Open-Meteo (CEPMMT, Météo-France), couverture nuageuse moyenne 11–16 h · Weather data by Open-Meteo.com',
    b3: 'Source : calcul PowerKlock (éCO2mix, Energy-Charts) · écarts aux prévisions de la veille, éolien compris dans le total',
    w2: 'Schéma illustratif',
    c1: 'Source : calcul PowerKlock (écart aux prévisions de la veille) et RTE (déséquilibre du système) · ordres de grandeur, 15 h 15',
    c2: 'Schéma illustratif · source : RTE éCO2mix (fioul et charbon en service le 7 déc.)',
    c3: 'Schéma illustratif · source : déclarations REMIT d\'Engie (Combigolfe, Cycofos), RTE',
    e1: 'Source : RTE, réserve secondaire activée et secours entre gestionnaires de réseau, 7 déc. 2026 · 1 carré = 50 MW',
    e2: 'Source : RTE, réserve secondaire activée et secours entre gestionnaires de réseau, 7 déc. 2026 · 1 carré = 50 MW',
    p2: 'Source : PICASSO via TransnetBW · prix de l\'énergie de réserve secondaire (aFRR) pour la France, au quart d\'heure',
    f1: 'Source : RTE, énergies d\'équilibrage activées et prix des écarts (provisoire), quart d\'heure de 15 h 15',
    q1: 'Source : Energy-Charts / Fraunhofer ISE, fréquence mesurée à Fribourg (Allemagne), même fréquence en France (réseau européen synchrone)',
    q3: 'Source : Energy-Charts / Fraunhofer ISE, fréquence mesurée à Fribourg (Allemagne), même fréquence en France (réseau européen synchrone)',
    x1: 'Source : RTE via ENTSO-E · prix des écarts des acteurs en manque, quarts d\'heure ≥ 1 000 €/MWh par jour',
    x1: 'Source : RTE, services-rte.com (prix des écarts 2016–2024, plus longs épisodes) et RTE via ENTSO-E (depuis oct. 2024) · taille et hauteur = durée',
    s1: 'Source : RTE, éCO2mix (ODRÉ) · échanges physiques de la France, au quart d\'heure, 1er–7 déc. 2026',
    w1: 'Source : Open-Meteo (CEPMMT), prévisions de la veille et du jour même · Weather data by Open-Meteo.com · RTE, Bilan électrique 2020',
    w3: 'Source : RTE, éCO2mix (ODRÉ) · consommation, prévisions de la veille et du jour même, au quart d\'heure',
    m1: 'Source : RTE, éCO2mix (ODRÉ, données définitives pour le 5 janv., temps réel pour le 7 déc.) · même échelle',
    m2: 'Source : RTE, éCO2mix (ODRÉ, données définitives pour le 5 janv., temps réel pour le 7 déc.) · même échelle',
    c1: 'Source : RTE, données de déséquilibre du système, quart d\'heure de 15 h 15',
    c2: 'Source : RTE, éCO2mix ; déclarations REMIT d\'Engie (Combigolfe, Cycofos)',
    e1: 'Source : RTE / PICASSO (réserve secondaire importée), RTE (secours) · valeurs reprises, à confirmer',
    f1: 'Source : RTE via ENTSO-E, prix des écarts (provisoires) ; PICASSO via TransnetBW · 15 h 15',
    k2: 'Source : ENTSO-E, prix de la veille France et Allemagne (3 déc.) ; RTE, PICASSO (7 déc., valeurs reprises)',
    k4: 'Source : ENTSO-E, prix de la veille France et Allemagne (3 déc.) ; RTE, PICASSO (7 déc., valeurs reprises)',
    gp1: 'Calcul illustratif PowerKlock ; l\'écart est payé par le responsable d\'équilibre, en général l\'agrégateur',
    gp2: 'Calcul illustratif PowerKlock ; l\'écart est payé par le responsable d\'équilibre, en général l\'agrégateur',
    gp3: 'Calcul illustratif PowerKlock ; l\'écart est payé par le responsable d\'équilibre, en général l\'agrégateur',
  };

  // a1 / end / title share the imbalance price curve
  function aChart(box) { return chart(box, 0, 24, 0, 5000); }
  function drawA1(S, box = BOX) {
    const ch = aChart(box);
    grid(ch, [0, 1000, 2000, 3000, 4000, 5000], (v) => nf(v), [0, 3, 6, 9, 12, 15, 18, 21, 24], hh, '€/MWh');
    lines(qpts(ch, D.da, { step: true }), C.txt, 2.5);
    lines(qpts(ch, D.imbShort, { step: true }), C.y, 2.5);
    txt('— prix fixé la veille', box.x + 20, box.y + 6, { size: 22, col: C.txt });
    txt('— prix des écarts, acteurs en manque', box.x + 20, box.y + 38, { size: 22, col: C.y });
    const xp = ch.X(15.375), yp = ch.Y(D.chk.imb1515), yd = ch.Y(D.chk.da1515);
    dot(xp, yp, 8, C.r, 18);
    txt(nf(D.chk.imb1515) + ' €/MWh', xp + 40, yp + 26, { size: 64, w: 700, col: C.r });
    const ts = [0, S.at('14 fois') + 0.6, S.at('14 fois') + 3.2];
    const a = one(S, ts, 0);
    txt('× ' + nf(Math.round(D.chk.ratio)) + ' le prix fixé la veille', xp - 30, yp + 60, { size: 44, w: 700, col: C.txt, alpha: a, align: 'right' });
    const b = one(S, ts, 1);
    if (b) { dot(xp, yd, 8, C.txt, 12 * b); txt(nf(Math.round(D.chk.da1515)) + ' €/MWh, fixé la veille', ch.X(3), ch.Y(1900), { size: 40, w: 700, col: C.txt, alpha: b }); line([[ch.X(9.5), ch.Y(1800)], [xp - 10, yd - 8]], C.dis, 1.5, [4, 5], b); }
    const c = one(S, ts, 2);
    txt('acteur en manque : a produit moins, ou consommé plus,', ch.X(1), ch.Y(2700), { size: 30, w: 600, col: C.sec, alpha: c });
    txt('qu\'il ne l\'avait annoncé', ch.X(1), ch.Y(2700) + 40, { size: 30, w: 600, col: C.sec, alpha: c });
  }

  function drawS1(S) {
    const days = Object.keys(V.ech).sort();
    const ch = chart(BOX, 0, 7 * 24, -10000, 10000);
    grid(ch, [-10000, -5000, 0, 5000, 10000], (v) => (v > 0 ? '+ ' : '') + nf(v / 1000) + ' GW', [12, 36, 60, 84, 108, 132, 156],
      (v) => ['1er déc.', '2', '3', '4', '5', '6', '7 déc.'][Math.floor(v / 24)], '');
    const all = days.flatMap((d) => V.ech[d]);
    const tr = lerp(0, 168, ease(P(S.lt, 0.2, 2.4)));
    const pts = []; all.forEach((v, i) => { if (v != null && i / 4 <= tr) pts.push([ch.X(i / 4), ch.Y(v)]); });
    // import side filled red
    const zero = ch.Y(0);
    ctx.save(); ctx.beginPath(); ctx.rect(BOX.x, BOX.y, BOX.w, zero - BOX.y); ctx.clip();
    poly([[pts[0][0], zero], ...pts, [pts[pts.length - 1][0], zero]], C.r, 0.45); ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.rect(BOX.x, zero, BOX.w, BOX.y + BOX.h - zero); ctx.clip();
    poly([[pts[0][0], zero], ...pts, [pts[pts.length - 1][0], zero]], C.g, 0.3); ctx.restore();
    line(pts, C.txt, 2);
    line([[BOX.x, zero], [BOX.x + BOX.w, zero]], C.sec, 1.5);
    txt('import ↑', BOX.x + 16, BOX.y + 24, { size: 22, w: 600, col: C.r, tick: true });
    txt('export ↓', BOX.x + 16, BOX.y + BOX.h - 12, { size: 22, w: 600, col: C.g, tick: true });
    const ts = [S.at('la France'), S.at('alors'), S.at('alors') + 2.0, S.at('alors') + 3.6];
    const x7 = ch.X(144 + V.importFrom);
    let a = one(S, ts, 0); if (a) { dot(x7, zero, 8, C.r, 14 * a); txt('importe à partir de midi', x7 - 16, ch.Y(7000), { size: 34, w: 700, col: C.r, alpha: a, align: 'right' }); }
    a = one(S, ts, 1); txt('du 1er au 6 : export jusqu\'à ' + nf(Math.round(-Math.min(...V.exportPrevDays) / 1000)) + ' GW', ch.X(20), ch.Y(-7600), { size: 30, w: 700, col: C.g, alpha: a });
    a = one(S, ts, 2); txt('le 7 : éolien ≈ ' + nf(Math.round(V.windMean / 1000)) + ' GW', ch.X(100), ch.Y(7000), { size: 34, w: 700, col: C.wind, alpha: a });
    a = one(S, ts, 3); txt('fioul en service dès 8 h (≈ ' + nf(V.fioulMax / 1000, 1) + ' GW)', ch.X(84), ch.Y(7000), { size: 34, w: 700, col: C.orange, alpha: a });
  }

  function bChart(box) { return chart(box, 0, 24, 40000, 85000); }
  function drawB1(S, box = BOX, full = false) {
    const ch = bChart(box);
    const small = box.w < 1000;
    grid(ch, [40000, 50000, 60000, 70000, 80000], (v) => nf(v), small ? [0, 6, 12, 18, 24] : [0, 3, 6, 9, 12, 15, 18, 21, 24], hh, 'MW');
    const tr = full ? 24 : lerp(0, 24, ease(P(S.lt, 0.3, S.dur * 0.62)));
    fillBetween(ch, D.cons, D.consFc, tr, C.r, 0.35, 9);
    lines(qpts(ch, D.consFc, { upto: tr }), C.sec, 2.5, [9, 8]);
    lines(qpts(ch, D.cons, { upto: tr }), C.txt, 3);
    txt('— consommation réalisée', box.x + 20, box.y + 6, { size: small ? 20 : 22, col: C.txt });
    txt('- - prévision de la veille (RTE)', box.x + 20, box.y + 36, { size: small ? 20 : 22, col: C.sec });
    const a = full ? 1 : ease(P(S.lt, S.dur * 0.62, S.dur * 0.62 + 0.8));
    if (a > 0) {
      const x = ch.X(16), y1 = ch.Y(D.cons[64]), y0 = ch.Y(D.consFc[64]);
      arrow(x, y0, x, y1 + 4, C.r, 3, 14, a);
      const yl = ch.Y(small ? 60000 : 62000);
      line([[x, yl - (small ? 36 : 50)], [x, y0 + 8]], C.r, 1.5, [4, 5], a);
      txt('+ ' + nf(Math.round(D.chk.consGap16 / 100) * 100) + ' MW', x, yl, { size: small ? 34 : 48, w: 700, col: C.r, alpha: a, align: 'center' });
      txt('à 16 h', x, yl + 30, { size: 22, col: C.sec, alpha: a, align: 'center' });
    }
  }

  function slideBox(S) {
    const u = ease(P(S.lt, 0, 1.0));
    const to = { x: 170, y: 200, w: 740, h: 500 };
    return { x: lerp(BOX.x, to.x, u), y: lerp(BOX.y, to.y, u), w: lerp(BOX.w, to.w, u), h: lerp(BOX.h, to.h, u) };
  }
  const MAPBOX = { x: 1010, y: 190, w: 820, h: 560 };

  function drawT1(S) {
    drawB1(S, slideBox(S), true);
    const a = ease(P(S.lt, 0.6, 1.4));
    const pr = drawFrance(MAPBOX, a);
    txt('Température prévue l\'après-midi (CEPMMT, 14–15 h)', MAPBOX.x + MAPBOX.w / 2, MAPBOX.y - 30, { size: 24, w: 600, col: C.sec, align: 'center', alpha: a });
    txt('prévue la veille → prévue le jour même', MAPBOX.x + MAPBOX.w / 2, MAPBOX.y, { size: 21, col: C.dis, align: 'center', alpha: a });
    ctx.save(); ctx.globalAlpha *= a; for (const [c, [lo, la]] of Object.entries(D.cities)) { const [x, y] = pr(lo, la); dot(x, y, 5, C.dis); } ctx.restore();
    const cards = [
      ['Paris', `${nf(D.reprise.tempParis[0], 1)} → ${nf(D.reprise.tempParis[1], 1)} °C`, '− 1,9 °C à Paris, l\'après-midi', 1.6, [40, -90]],
      ['Nantes', '− 2,2 °C', '', 2.6, [-30, 60]],
      ['Bordeaux', '− 2,2 °C', '', 3.2, [30, 40]],
    ];
    for (const [c, v, sub, t, [dx, dy]] of cards) {
      const b = ease(P(S.lt, t, t + 0.7)); if (!b) continue;
      const [x, y] = pr(...D.cities[c]);
      dot(x, y, 9, C.wind, 14 * b);
      const al = dx < 0 ? 'right' : 'left';
      txt(c, x + dx, y + dy, { size: 22, col: C.sec, alpha: b, align: al, knock: true });
      txt(v, x + dx, y + dy + 34, { size: c === 'Paris' ? 34 : 28, w: 700, col: C.wind, alpha: b, align: al, knock: true });
      if (sub) txt(sub, x + dx, y + dy + 66, { size: 24, w: 600, col: C.r, alpha: b, align: al, knock: true });
    }
    const b = ease(P(S.lt, 3.8, 4.5));
    txt('moyenne des 9 villes : − 0,7 °C (CEPMMT)', MAPBOX.x + MAPBOX.w / 2, MAPBOX.y + MAPBOX.h + 20, { size: 22, col: C.sec, align: 'center', alpha: b });
  }

  function sChart(box) { return chart(box, 6, 20, 0, 11000); }
  function drawB2(S, box = BOX, full = false) {
    const ch = sChart(box); const small = box.w < 1000;
    grid(ch, [0, 2000, 4000, 6000, 8000, 10000], (v) => nf(v / 1000) + ' GW', small ? [6, 9, 12, 15, 18] : [6, 8, 10, 12, 14, 16, 18, 20], hh, '');
    const tr = full ? 20 : lerp(6, 20, ease(P(S.lt, 0.3, S.dur * 0.6)));
    fillBetween(ch, D.solarFc, D.solar, tr, C.r, 0.38, 6);
    lines(qpts(ch, D.solarFc, { upto: tr, from: 6, to: 20 }), C.sol, 2.5, [9, 8], 0.75);
    lines(qpts(ch, D.solar, { upto: tr, from: 6, to: 20 }), C.sol, 3.5);
    txt('— solaire réalisé', box.x + 20, box.y + 6, { size: small ? 20 : 22, col: C.sol });
    txt('- - prévu la veille', box.x + 20, box.y + 36, { size: small ? 20 : 22, col: rgba(C.sol, 0.8) });
    const a = full ? 1 : ease(P(S.lt, S.at('5,8'), S.at('5,8') + 0.7));
    if (a > 0) {
      const x = ch.X(14), y = ch.Y(D.chk.solar14), yf = ch.Y(D.chk.solarFc14);
      dot(x, y, 7, C.r); dot(x, yf, 6, C.sol);
      const lx = ch.X(12.3), ly = ch.Y(2600);
      line([[lx + 10, ly - (small ? 30 : 44)], [x - 4, y + 6]], C.r, 1.5, [4, 5], a);
      txt(nf(D.chk.solar14 / 1000, 1) + ' GW à 14 h', lx, ly, { size: small ? 28 : 44, w: 700, col: C.r, alpha: a, align: 'center' });
    }
    const b = full ? 1 : ease(P(S.lt, S.at('au lieu'), S.at('au lieu') + 0.7));
    if (b > 0) {
      const x = ch.X(14), yf = ch.Y(D.chk.solarFc14);
      txt('pour ' + nf(D.chk.solarFc14 / 1000, 1) + ' GW attendus', x + (small ? 14 : 22), yf - 22, { size: small ? 20 : 28, w: 600, col: C.sol, alpha: b });
    }
  }

  function drawW1(S) {
    const box = { x: 560, y: 170, w: 800, h: 560 };
    const pr = drawFrance(box);
    const T = S.dur; const ts = [0, T * 0.42, T * 0.68, T * 0.84];
    const a = one(S, ts, 0);
    txt('Part du ciel couverte, prévue la veille → le jour même (CEPMMT, 11–16 h)', W / 2, 150, { size: 24, w: 600, col: C.sec, align: 'center', alpha: a });
    Object.keys(D.cities).forEach((c, i) => {
      const [x, y] = pr(...D.cities[c]); const [v0, v1] = D.reprise.clouds[c];
      const m = ease(P(S.lt, 0.6 + i * 0.12, 2.4 + i * 0.12)); const v = lerp(v0, v1, m); const r = 26;
      ctx.save(); ctx.globalAlpha *= a; dot(x, y, r, '#16222e');
      ctx.fillStyle = '#c9d6e3'; ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * v / 100); ctx.closePath(); ctx.fill(); ctx.restore();
      const off = { Montpellier: [-r - 8, 8, 'right'], Marseille: [r + 8, 8, 'left'], Toulouse: [-r - 8, 8, 'right'] }[c] || [0, r + 24, 'center'];
      txt(`${v0} → ${v1} %`, x + off[0], y + off[1], { size: 20, w: 600, col: C.txt, align: off[2], alpha: a, tick: true });
    });
    const b = one(S, ts, 1);
    if (b) {
      txt('Température l\'après-midi, prévue la veille → le jour même (CEPMMT)', W / 2, 150, { size: 24, w: 600, col: C.sec, align: 'center', alpha: b });
      const [x, y] = pr(...D.cities.Paris); dot(x, y, 9, C.wind, 14 * b);
      txt('Paris : 2,8 → 0,9 °C', x + 30, y - 10, { size: 36, w: 700, col: C.wind, alpha: b });
      txt('− 1,9 °C l\'après-midi', x + 30, y + 30, { size: 28, w: 600, col: C.r, alpha: b });
    }
    const c = one(S, ts, 2);
    txt('RTE : en hiver, environ 2 400 MW de consommation', W / 2, 400, { size: 36, w: 700, col: C.txt, align: 'center', alpha: c, knock: true });
    txt('en plus par degré en moins', W / 2, 446, { size: 36, w: 700, col: C.txt, align: 'center', alpha: c, knock: true });
    const d = one(S, ts, 3);
    txt('après la nuit tombée, l\'écart de consommation reste de ' + nf(Math.floor(Math.min(...V.consGapEvening) / 1000)) + ' GW :', W / 2, 400, { size: 34, w: 700, col: C.txt, align: 'center', alpha: d, knock: true });
    txt('la météo n\'explique pas tout', W / 2, 446, { size: 34, w: 700, col: C.y, align: 'center', alpha: d, knock: true });
  }

  function drawW3(S) {
    const ch = bChart(BOX);
    grid(ch, [40000, 50000, 60000, 70000, 80000], (v) => nf(v), [0, 3, 6, 9, 12, 15, 18, 21, 24], hh, 'MW');
    const tr = lerp(0, 24, ease(P(S.lt, 0.2, 2.2)));
    lines(qpts(ch, D.consFc, { upto: tr }), C.sec, 2.5, [9, 8]);
    lines(qpts(ch, V.consFcJ, { upto: tr }), C.g, 2.5, [3, 6]);
    lines(qpts(ch, D.cons, { upto: tr }), C.txt, 3);
    txt('— consommation réalisée', BOX.x + 20, BOX.y + 6, { size: 22, col: C.txt });
    txt('- - prévision de la veille', BOX.x + 20, BOX.y + 36, { size: 22, col: C.sec });
    txt('··· prévision du jour même (RTE)', BOX.x + 20, BOX.y + 66, { size: 22, col: C.g });
    const a = ease(P(S.lt, S.at('environ 2'), S.at('environ 2') + 0.5));
    if (a) {
      const x = ch.X(15), y1 = ch.Y(D.cons[60]), y0 = ch.Y(V.consFcJ[60]);
      line([[x, y0], [x, y1]], C.g, 4, null, a);
      txt('≈ ' + nf(Math.round(V.errJ15 / 1000)) + ' GW à 15 h', x, ch.Y(62000), { size: 44, w: 700, col: C.g, align: 'center', alpha: a });
      line([[x, ch.Y(63500)], [x, y0 + 8]], C.g, 1.5, [4, 5], a);
    }
  }

  function drawM(S, phase) {
    const pans = [['5 janvier 2026', '2026-01-05', V.jan.gap, V.jan.ech, 'la France exporte', '1 h 45 au-dessus de 1 000 €/MWh', C.g],
                  ['7 décembre 2026', D.day, D.gapCons, V.ech[D.day], 'la France importe', '7 h 15 au-dessus de 1 000 €/MWh', C.r]];
    pans.forEach(([t, k, gap, ech, s1, s2, col], i) => {
      const box = { x: 190 + i * 860, y: 230, w: 720, h: 430 };
      const ch = chart(box, 6, 22, -4000, 9000);
      const al = phase === 1 ? (i === 0 ? 1 : 0.25) : (i === 1 ? 1 : 0.5);
      ctx.save(); ctx.globalAlpha *= al;
      grid(ch, [-4000, 0, 4000, 8000], (v) => (v > 0 ? '+ ' : '') + nf(v / 1000) + ' GW', [6, 10, 14, 18, 22], hh, '');
      txt(t, box.x, box.y - 50, { size: 32, w: 700, col: C.txt, tick: true });
      const tr = lerp(6, 22, ease(P(S.lt, 0.2, 2)));
      fillBetween(ch, gap, gap.map(() => 0), tr, C.r, 0.4, 6, (a, b) => a > b);
      lines(qpts(ch, gap, { upto: tr, from: 6, to: 22 }), C.r, 2.5);
      lines(qpts(ch, ech, { upto: tr, from: 6, to: 22 }), C.hyd, 3);
      ctx.restore();
      if (i === phase - 1) {
        const a = ease(P(S.lt, S.at(i ? 'importait' : 'n\'avait'), S.at(i ? 'importait' : 'n\'avait') + 0.5));
        txt(s1 + ' · ' + s2, box.x, box.y + box.h + 70, { size: 26, w: 700, col: col, alpha: a });
      }
    });
    txt('— écart de consommation à la prévision de la veille   — échanges (import > 0)', 190, 790, { size: 20, col: C.sec, tick: true });
    ctx.save(); ctx.fillStyle = C.r; ctx.fillRect(190, 776, 1, 1); ctx.restore();
  }

  function drawB3(S) {
    const ch = chart({ x: 190, y: 190, w: 900, h: 520 }, 0, 24, -2000, 12000);
    grid(ch, [0, 4000, 8000, 12000], (v) => nf(v / 1000) + ' GW', [0, 6, 12, 18, 24], hh, '');
    const tr = lerp(0, 24, ease(P(S.lt, 0.2, 1.8)));
    const cons = D.gapCons.map((v) => Math.max(0, v ?? 0));
    const stack = cons.map((v, q) => v + Math.max(0, D.gapSolar[q] ?? 0));
    fillBetween(ch, cons, cons.map(() => 0), tr, C.r, 0.55, 0, (a, b) => a >= b);
    fillBetween(ch, stack, cons, tr, C.sol, 0.6, 0, (a, b) => a > b);
    lines(qpts(ch, D.gapOthersMedianAbs, { upto: tr }), C.sec, 2.5, [8, 8]);
    lines(qpts(ch, D.gap, { upto: tr }), C.txt, 2.5);
    line([[ch.X(14), ch.box.y], [ch.X(14), ch.box.y + ch.box.h]], C.dis, 1.5, [5, 6]);
    txt('- - autres jours (médiane)', ch.box.x + 16, ch.box.y + 6, { size: 20, col: C.sec, tick: true });
    const b3 = V.b3, x = 1200; const g = (v) => nf(Math.abs(v) / 1000, 1);
    const ts = [S.at('À 14'), S.at('l\'écart total'), S.at('cinq')];
    const a = one(S, ts, 0) + one(S, ts, 1);
    txt('à 14 h', x, 240, { size: 26, w: 600, col: C.sec, alpha: a });
    txt('consommation  + ' + g(b3.cons) + ' GW', x, 300, { size: 34, w: 700, col: C.r, alpha: a });
    txt('solaire  − ' + g(b3.solar) + ' GW (produit en moins)', x, 350, { size: 34, w: 700, col: C.sol, alpha: a });
    txt('éolien  ' + g(b3.wind) + ' GW de plus que prévu', x, 400, { size: 26, col: C.wind, alpha: a });
    const b = one(S, ts, 1) + one(S, ts, 2);
    line([[x, 430], [x + 520, 430]], C.sec, 2, null, b);
    txt('écart total ≈ ' + g(b3.total) + ' GW', x, 486, { size: 44, w: 700, col: C.txt, alpha: b });
    const c = one(S, ts, 2);
    txt('× ' + nf(Math.round(D.chk.times)), x, 640, { size: 120, w: 700, col: C.y, alpha: c });
    txt('écart moyen de 8 h à 18 h, comparé', x + 230, 600, { size: 22, col: C.sec, alpha: c });
    txt('à la médiane des autres jours (1er–12 déc.)', x + 230, 630, { size: 22, col: C.sec, alpha: c });
  }

  function drawW2(S) {
    const rows = [
      { y: 200, lab: 'Un jour ordinaire', dirs: [1, -1, 0.8, -1, -0.6, 1, -0.8, 0.9], tot: 'au total : un petit écart', col: C.sec },
      { y: 500, lab: 'Le 7 décembre', dirs: [1, 1, 1, 1, 1, 1, 1, 1], tot: 'au total : elles s\'additionnent', col: C.r },
    ];
    const t0 = 0.6, per = (S.dur - 3.6) / 18, L = 105, X0 = 540;
    rows.forEach((r, ri) => {
      txt(r.lab, 140, r.y + 56, { size: 30, w: 600, col: C.txt });
      line([[X0, r.y - 10], [X0, r.y + 190]], C.axis, 2);
      let x = X0;
      r.dirs.forEach((d, i) => {
        const t = t0 + (ri * 9 + i) * per; const u = ease(P(S.lt, t, t + per * 0.9));
        const y = r.y + i * 18;
        if (u) arrow(x, y, x + d * L * u, y, d > 0 ? C.wind : C.sol, 6, 16);
        x += d * L;
      });
      const tt = t0 + (ri * 9 + 8) * per; const u = ease(P(S.lt, tt, tt + per * 1.2));
      if (u) {
        const end = X0 + r.dirs.reduce((a, b) => a + b, 0) * L;
        const yy = r.y + 8 * 18 + 26;
        arrow(X0, yy, lerp(X0, end, u), yy, r.col, ri ? 12 : 8, ri ? 30 : 22);
        txt(r.tot, Math.max(end, X0 + 120) + 30, yy + 10, { size: 30, w: 600, col: r.col, alpha: u });
      }
    });
    txt('chaque flèche : l\'erreur de prévision d\'un acteur de marché', 140, 790, { size: 22, col: C.dis });
  }

  function drawC(S, phase) {
    const R = V.reprise, tot = R.imbalanceMW, k = 1400 / 4500, x0 = 260, y0 = 380, h = 130;
    const u = phase === 1 ? ease(P(S.lt, 0.2, 1.4)) : 1;
    txt('Manque à couvrir par RTE, 15 h 15', x0, y0 - 40, { size: 28, w: 600, col: C.sec });
    if (phase < 3) {
      ctx.save(); ctx.globalAlpha = 0.9; ctx.fillStyle = C.r; ctx.fillRect(x0, y0, tot * k * u, h); ctx.restore();
    } else {
      const parts = [[tot - R.afrrImportMW - R.emergency1515MW, '#5b6f86', 'France'], [R.afrrImportMW, C.y, 'réserve secondaire importée (PICASSO) ≈ 0,67 GW'], [R.emergency1515MW, C.hyd, 'secours des voisins ≈ 2 GW']];
      let x = x0; const m = ease(P(S.lt, 0.2, 1.2));
      parts.forEach(([v, c, s], i) => {
        ctx.save(); ctx.fillStyle = c; ctx.fillRect(x, y0, v * k - 3, h); ctx.restore();
        if (i) { const a = one(S, [S.at('réserve'), S.at('secours')], i - 1) * m; txt(s, x, y0 + h + 50, { size: 30, w: 700, col: c, alpha: a }); }
        x += v * k;
      });
      const a = ease(P(S.lt, S.at('Plus de'), S.at('Plus de') + 0.5));
      const xe = x0 + (tot - R.afrrImportMW - R.emergency1515MW) * k;
      line([[xe, y0 - 14], [x0 + tot * k, y0 - 14]], C.txt, 3, null, a);
      txt('de l\'étranger : plus de la moitié', xe, y0 - 70, { size: 30, w: 700, col: C.txt, alpha: a });
    }
    if (phase === 1 || phase === 2) txt('≈ ' + nf(tot / 1000, 1) + ' GW', x0 + tot * k + 24, y0 + h / 2, { size: 56, w: 700, col: C.r, base: 'middle', alpha: u });
    if (phase === 2) {
      const ts = [S.at('Fioul'), S.at('853'), S.at('RTE puise')];
      txt('fioul et charbon : en service depuis le matin', x0, y0 + h + 60, { size: 30, w: 600, col: C.orange, alpha: one(S, ts, 0) });
      txt('853 MW de centrales à gaz en grève (Engie, Fos-sur-Mer)', x0, y0 + h + 60, { size: 30, w: 600, col: C.dis, alpha: one(S, ts, 1) });
      txt('réserves, offres d\'ajustement, voisins', x0, y0 + h + 60, { size: 30, w: 600, col: C.txt, alpha: one(S, ts, 2) });
    }
  }

  // merit order  // merit order (schéma illustratif)
  const MO = [
    { n: 'nucléaire', w: 46, h: 1.0, c: C.nuc }, { n: 'hydraulique', w: 12, h: 1.9, c: C.hyd },
    { n: 'gaz', w: 10, h: 3.0, c: C.gas }, { n: 'charbon', w: 3.2, h: 4.0, c: C.orange }, { n: 'fioul', w: 3.2, h: 5.0, c: C.orange },
    { n: 'réserves et étranger', w: 9, h: 6.4, c: '#5b6f86' },
  ];
  const MOW = MO.reduce((a, b) => a + b.w, 0);
  function drawMO(S, phase) {
    const bx = 200, by = 760, bw = 1500, bh = 520; const kx = bw / MOW, ky = bh / 7;
    line([[bx, by], [bx + bw + 30, by]], C.axis, 2); line([[bx, by], [bx, by - bh - 20]], C.axis, 2);
    txt('centrales disponibles, du moins cher au plus cher →', bx, by + 40, { size: 22, col: C.sec });
    txt('coût ↑', bx - 14, by - bh - 30, { size: 20, col: C.sec, align: 'right' });
    let x = bx; const u = phase === 2 ? 1 : ease(P(S.lt, 0.3, S.dur * 0.5));
    const xlim = bx + bw * u;
    const strike = phase === 2 ? ease(P(S.lt, S.at('853'), S.at('853') + 0.7)) : 0;
    const shift = phase === 2 ? ease(P(S.lt, S.at('Sans elles'), S.at('Sans elles') + 1.2)) : 0;
    MO.forEach((b, i) => {
      const w = b.w * kx, h = b.h * ky;
      if (x < xlim) {
        const ww = Math.min(w, xlim - x);
        let col = b.c;
        if (i === 5 && shift) col = C.r;
        ctx.save(); ctx.globalAlpha = 0.85; ctx.fillStyle = col; ctx.fillRect(x + 1, by - h, ww - 2, h); ctx.restore();
        if (i === 2 && strike) {
          const sw = 0.853 * kx * 1.8; // élargi pour être visible (schéma)
          const sx = x + w - sw;
          ctx.save(); ctx.globalAlpha = strike; ctx.fillStyle = '#3a4654'; ctx.fillRect(sx, by - h, sw - 2, h);
          ctx.strokeStyle = C.r; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(sx, by - h); ctx.lineTo(sx + sw - 2, by); ctx.moveTo(sx + sw - 2, by - h); ctx.lineTo(sx, by); ctx.stroke(); ctx.restore();
          line([[sx + sw / 2, by - h - 8], [sx + sw / 2 - 60, by - h - 150]], C.dis, 1.5, null, strike);
          txt('853 MW, grève', sx + sw / 2 - 70, by - h - 186, { size: 30, w: 700, col: C.r, alpha: strike, align: 'right' });
          txt('démarrage d\'ordinaire en quelques dizaines de minutes', sx + sw / 2 - 70, by - h - 156, { size: 21, col: C.sec, alpha: strike, align: 'right' });
        }
      }
      const la = ease(P(xlim, x + w * 0.3, x + w * 0.6));
      const lc = i >= 3 && i <= 4 ? C.orange : C.txt;
      if (i <= 2) {
        txt(b.n, x + w / 2, by - h - 16, { size: 24, w: 600, col: lc, align: 'center', alpha: la });
        if (phase === 1) txt('en service', x + w / 2, by - h / 2, { size: 20, col: C.bg, align: 'center', alpha: la * ease(P(S.lt, S.at('tournent'), S.at('tournent') + 0.6)), base: 'middle', w: 600 });
      } else if (i <= 4) {
        ctx.save(); ctx.translate(x + w / 2, by - 14); ctx.rotate(-Math.PI / 2);
        txt(b.n, 0, 0, { size: 20, w: 600, col: C.bg, base: 'middle', alpha: la }); ctx.restore();
      } else {
        txt('réserves et étranger', x + w / 2, by - h - 16, { size: 22, w: 600, col: shift ? C.r : C.txt, align: 'center', alpha: la });
      }
      x += w;
    });
    if (phase === 1) {
      const a = ease(P(S.lt, S.at('au fioul'), S.at('au fioul') + 0.7));
      const xc = bx + (MO[0].w + MO[1].w + MO[2].w) * kx;
      const yb = by - 5 * ky - 18, xr = xc + (MO[3].w + MO[4].w) * kx;
      line([[xc + 2, yb + 10], [xc + 2, yb], [xr - 2, yb], [xr - 2, yb + 10]], C.orange, 2, null, a);
      txt('en service depuis le matin', xc - 12, yb + 6, { size: 22, w: 600, col: C.orange, align: 'right', alpha: a, base: 'middle' });
    }
    // demand line
    const d0 = MO[0].w + MO[1].w + MO[2].w + MO[3].w + MO[4].w - 0.4;
    const dGW = d0 + 4.3 * shift;
    const da = phase === 2 ? 1 : ease(P(S.lt, S.dur * 0.55, S.dur * 0.55 + 0.8));
    const xd = bx + dGW * kx;
    line([[xd, by + 14], [xd, by - bh - 10]], C.y, 3, [10, 8], da);
    txt('demande à couvrir', xd + 10, by + 40, { size: 22, w: 600, col: C.y, alpha: da });
    if (shift) { const yy = by - bh - 40; arrow(bx + d0 * kx, yy, xd, yy, C.r, 3, 12, shift); txt('+ 4,3 GW', bx + d0 * kx - 12, yy, { size: 30, w: 700, col: C.r, alpha: shift, align: 'right', base: 'middle' }); }
  }

  // aFRR and emergency: unit squares (no published per-quarter-hour series here)
  function drawE(S, phase) {
    const tl = chart({ x: 200, y: 200, w: 1520, h: 10 }, 0, 24, 0, 1);
    line([[tl.X(0), 210], [tl.X(24), 210]], C.axis, 2);
    for (let h = 0; h <= 24; h += 3) txt(hh(h), tl.X(h), 244, { size: 18, col: C.dis, align: 'center', tick: true });
    const m1 = tl.X(15.25);
    dot(m1, 210, 8, C.y); txt('15 h 15', m1, 186, { size: 22, w: 600, col: C.y, align: 'center' });
    const sq = 44, gap = 7, cols = 8;
    const grid1 = (n, x0, y0, colf, t0, t1) => {
      for (let i = 0; i < n; i++) {
        const u = ease(P(S.lt, t0 + (t1 - t0) * i / n, t0 + (t1 - t0) * i / n + 0.25)); if (!u) continue;
        const cx = x0 + (i % cols) * (sq + gap), cy = y0 - Math.floor(i / cols) * (sq + gap);
        ctx.save(); ctx.globalAlpha = u; ctx.fillStyle = colf(i); ctx.fillRect(cx, cy - sq, sq, sq); ctx.restore();
      }
    };
    const nA = Math.round(D.reprise.afrrMW / 50), nI = Math.round(D.reprise.afrrImportMW / 50);
    const x1 = 240, y1 = 740;
    const e1end = phase === 1 ? S.dur * 0.55 : -1;
    grid1(nA, x1, y1, (i) => (i < nA - nI ? C.y : rgba(C.y, 0.45)), 0.4, phase === 1 ? e1end : 0);
    const a = phase === 1 ? ease(P(S.lt, S.at('jusqu'), S.at('jusqu') + 0.7)) : 1;
    const gx = x1 + cols * (sq + gap) + 30;
    txt(nf(D.reprise.afrrMW) + ' MW à 15 h 15', gx, 520, { size: 44, w: 700, col: C.y, alpha: a });
    txt('réserve secondaire (aFRR) activée', gx, 556, { size: 22, col: C.sec, alpha: a });
    const b = phase === 1 ? ease(P(S.lt, S.at('dont'), S.at('dont') + 0.7)) : 1;
    ctx.save(); ctx.globalAlpha = b; ctx.fillStyle = rgba(C.y, 0.45); ctx.fillRect(gx, 600, 26, 26); ctx.restore();
    txt('dont ' + nf(D.reprise.afrrImportMW) + ' MW de l\'étranger (PICASSO)', gx + 40, 622, { size: 26, w: 600, col: C.txt, alpha: b });
    if (phase === 2) {
      const ms = ease(P(S.lt, 0.3, 1.0));
      const x11 = tl.X(11), x17 = tl.X(17);
      ctx.save(); ctx.globalAlpha = ms; ctx.fillStyle = rgba(C.hyd, 0.5); ctx.fillRect(x11, 203, lerp(0, tl.X(24) - x11, ease(P(S.lt, 0.3, 1.6))), 14); ctx.restore();
      txt('dès 11 h', x11, 186, { size: 22, w: 600, col: C.hyd, align: 'center', alpha: ms });
      dot(x17, 210, 8, C.hyd); txt('17 h', x17 + 40, 186, { size: 22, w: 600, col: C.hyd, align: 'center', alpha: ms });
      const x2 = 1180;
      grid1(Math.round(D.reprise.emergencyMW / 50), x2, y1, () => C.hyd, 0.8, S.dur * 0.55);
      const c = ease(P(S.lt, S.at('jusqu'), S.at('jusqu') + 0.7));
      const lx2 = x2 + cols * (sq + gap) + 30;
      txt('jusqu\'à ' + nf(D.reprise.emergencyMW) + ' MW', lx2, 520, { size: 44, w: 700, col: C.hyd, alpha: c });
      txt('à 17 h : secours des voisins', lx2, 556, { size: 22, col: C.sec, alpha: c });
    }
  }

  function drawP2(S) {
    const ch = chart(BOX, 13, 18, 100, 22000, { log: true });
    grid(ch, [100, 200, 500, 1000, 2000, 5000, 15000], (v) => nf(v), [13, 14, 15, 16, 17, 18], hh, '€/MWh');
    txt('échelle logarithmique', BOX.x + BOX.w, BOX.y - 22, { size: 20, col: C.dis, align: 'right' });
    // usual band
    const a0 = ease(P(S.lt, 0.3, 1.0));
    ctx.save(); ctx.globalAlpha = a0 * 0.18; ctx.fillStyle = C.g; ctx.fillRect(BOX.x, ch.Y(260), BOX.w, ch.Y(170) - ch.Y(260)); ctx.restore();
    txt('d\'ordinaire ≈ 200 €/MWh', BOX.x + 16, ch.Y(170) + 28, { size: 22, col: C.g, alpha: a0 });
    line([[BOX.x, ch.Y(15000)], [BOX.x + BOX.w, ch.Y(15000)]], C.r, 2, [10, 8], a0);
    txt('15 000 €/MWh : prix maximal des offres d\'équilibrage', BOX.x + BOX.w - 10, ch.Y(15000) - 14, { size: 22, col: C.r, align: 'right', alpha: a0 });
    const tr = lerp(13, 18, ease(P(S.lt, 0.2, 2.0)));
    lines(qpts(ch, D.afrr, { step: true, upto: tr, from: 13, to: 18 }), C.y, 3);
    const b = ease(P(S.lt, S.at('monte'), S.at('monte') + 0.5));
    if (b && tr > 15.4) {
      // value recomputed from the site file differs from the caption figure: only the time is labelled (see sources.md)
      const x = ch.X(15.375), y = ch.Y(D.chk.afrr1515);
      dot(x, y, 8, C.r, 16);
      txt(nf(D.chk.afrr1515) + ' €/MWh à 15 h 15', x + 70, y + 60, { size: 40, w: 700, col: C.r, alpha: b, knock: true });
      line([[x + 6, y + 6], [x + 64, y + 46]], C.r, 2, null, b);
    }
    txt('— prix de l\'énergie de réserve secondaire (aFRR), France', BOX.x + 16, ch.Y(650), { size: 22, col: C.y });
  }

  function drawF1(S) {
    const ch = chart({ x: 260, y: 200, w: 1300, h: 60 }, 0, 15000, 0, 1);
    const ts = [0, S.at('d\'où'), S.at('Les acteurs')];
    const rows = [
      [0, 260, D.chk.afrr1515, C.y, 'réserve secondaire (PICASSO) : ' + nf(D.chk.afrr1515) + ' €/MWh'],
      [0, 400, null, '#5b6f86', 'autres énergies activées par RTE, dont secours (prix non publié)'],
    ];
    const a = one(S, ts, 0);
    rows.forEach(([_, y, v, c, s], i) => {
      ctx.save(); ctx.globalAlpha *= a; ctx.fillStyle = c; ctx.fillRect(260, y, v ? ch.X(v) - 260 : 420, 70); ctx.restore();
      txt(s, 260, y - 14, { size: 26, w: 600, col: c, alpha: a });
    });
    const b = one(S, ts, 1) + one(S, ts, 2);
    const w = ease(P(S.lt, ts[1], ts[1] + 0.8));
    ctx.save(); ctx.globalAlpha *= b; ctx.fillStyle = C.r; ctx.fillRect(260, 330, (ch.X(D.chk.imb1515) - 260) * w, 80); ctx.restore();
    txt('prix des écarts, acteurs en manque : ' + nf(D.chk.imb1515) + ' €/MWh', 260, 316, { size: 34, w: 700, col: C.r, alpha: b });
    const c = one(S, ts, 2);
    ctx.save(); ctx.globalAlpha *= c; ctx.fillStyle = C.y; ctx.fillRect(260, 520, (ch.X(D.chk.imbLong1515) - 260) * ease(P(S.lt, ts[2], ts[2] + 0.8)), 80); ctx.restore();
    txt('acteurs en excédent : reçoivent ' + nf(D.chk.imbLong1515) + ' €/MWh', 260, 506, { size: 34, w: 700, col: C.y, alpha: c });
    txt('15 h 15, prix provisoires', 260, 700, { size: 22, col: C.dis, tick: true });
  }

  // frequency:  // frequency: chart (2/3) + gauge (right), same linear scale, synced cursor
  function drawQ(S, phase) {
    const box = { x: 200, y: 180, w: 1100, h: 560 };
    const open = phase === 2 ? ease(P(S.lt, 0.3, 2.0)) : 0;
    const ymin = lerp(49.85, 48.95, open);
    const ch = chart(box, 0, 18000, ymin, 50.1);
    const ticks = open < 0.5 ? [49.85, 49.9, 49.95, 50, 50.05, 50.1] : [49.0, 49.2, 49.4, 49.6, 49.8, 50.0];
    grid(ch, ticks, (v) => nf(v, 2) + ' Hz', [0, 3600, 7200, 10800, 14400, 18000], (s) => hh(12 + s / 3600), '');
    const gb = { x: 1500, w: 70 };
    // green band
    ctx.save(); ctx.fillStyle = rgba(C.g, 0.13);
    ctx.fillRect(box.x, ch.Y(50.05), box.w, ch.Y(49.95) - ch.Y(50.05)); ctx.fillRect(gb.x, ch.Y(50.05), gb.w, ch.Y(49.95) - ch.Y(50.05)); ctx.restore();
    txt('plage normale 49,95–50,05 Hz', box.x + 14, ch.Y(50.05) - 10, { size: 20, col: C.g, tick: true });
    if (phase === 1) txt('50 Hz : production = consommation', box.x + box.w - 10, ch.Y(50.07), { size: 26, w: 600, col: C.txt, align: 'right', alpha: 1 - ease(P(S.lt, S.at('49,889') - 0.4, S.at('49,889'))) });
    // red zone
    const [r0, r1] = D.freqLongest;
    const cur = phase === 1 ? lerp(0, 18000, ease(P(S.lt, 0.3, S.dur * 0.75))) : 18000;
    const ra = phase === 1 ? ease(P(S.lt, S.at('27'), S.at('27') + 0.7)) : 1;
    if (cur > r0) {
      ctx.save(); ctx.globalAlpha = 0.2 * Math.max(ra, 0.4); ctx.fillStyle = C.r; ctx.fillRect(ch.X(r0), box.y, ch.X(Math.min(cur, r1)) - ch.X(r0), box.h); ctx.restore();
      const ro = 1 - open;
      txt('27 min', ch.X((r0 + r1) / 2), box.y + 30, { size: 28, w: 700, col: C.r, align: 'center', alpha: ra * ro });
      txt('14 h 33 – 15 h 00', ch.X((r0 + r1) / 2), box.y + 58, { size: 18, col: C.sec, align: 'center', alpha: ra * ro });
    }
    // curve (min/max envelope per column)
    const n = FBINS.length; const top = [], bot = [];
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) / n * 18000; if (s > cur) break; const b = FBINS[i]; if (!b) continue;
      top.push([ch.X(s), ch.Y(50 + b[1] / 1000)]); bot.push([ch.X(s), ch.Y(50 + b[0] / 1000)]);
    }
    if (top.length > 1) { poly([...top, ...bot.reverse()], C.txt, 0.85); line(top, C.txt, 1.2); }
    // cursor and gauge
    const sCur = phase === 1 ? cur : lerp(18000, FMIN_S, ease(P(S.lt, 0, 0.8)));
    const vCur = phase === 1 ? 50 + (FM[Math.min(17999, Math.floor(sCur))] ?? 0) / 1000 : 50 + FM[FMIN_S] / 1000;
    const shown = phase === 1 ? vCur : lerp(50 + (FM[17999] ?? 0) / 1000, D.chk.freqMin, ease(P(S.lt, 0, 0.8)));
    line([[ch.X(sCur), box.y], [ch.X(sCur), box.y + box.h]], C.y, 1.5, [6, 6], 0.8);
    line([[ch.X(sCur), ch.Y(shown)], [gb.x - 10, ch.Y(shown)]], C.y, 1, [3, 6], 0.5);
    rrect(gb.x, box.y, gb.w, box.h, 8, '#101820', C.axis);
    ctx.save(); ctx.fillStyle = rgba(C.g, 0.13); ctx.fillRect(gb.x, ch.Y(50.05), gb.w, ch.Y(49.95) - ch.Y(50.05)); ctx.restore();
    for (const v of ticks) { line([[gb.x + gb.w, ch.Y(v)], [gb.x + gb.w + 10, ch.Y(v)]], C.dis, 2); txt(nf(v, 2), gb.x + gb.w + 16, ch.Y(v), { size: 18, col: C.dis, base: 'middle', tick: true }); }
    const yn = ch.Y(shown);
    arrow(gb.x - 30, yn, gb.x + gb.w - 6, yn, C.y, 5, 18);
    txt(nf(shown, 3) + ' Hz', gb.x + gb.w / 2, box.y + box.h + 44, { size: 30, w: 700, col: C.y, align: 'center' });
    txt('jauge, même échelle', gb.x + gb.w / 2, box.y - 22, { size: 18, col: C.dis, align: 'center', tick: true });
    // minimum label
    const reached = phase === 2 || cur >= FMIN_S;
    const ma = phase === 1 ? ease(P(S.lt, S.at('49,889'), S.at('49,889') + 0.6)) * (reached ? 1 : 0) : 1;
    if (ma) {
      const x = ch.X(FMIN_S), y = ch.Y(D.chk.freqMin); dot(x, y, 7, C.y, 14);
      txt(nf(D.chk.freqMin, 3) + ' Hz', x - 24, y + 50, { size: 40, w: 700, col: C.y, align: 'right', alpha: ma, knock: true });
      txt('à 14 h 52 min 17 s', x - 24, y + 82, { size: 22, col: C.sec, align: 'right', alpha: ma, knock: true });
    }
    if (phase === 2) {
      const a = ease(P(S.lt, 1.4, 2.2));
      line([[box.x, ch.Y(49.0)], [gb.x + gb.w, ch.Y(49.0)]], C.r, 3, null, a);
      txt('49,0 Hz : début des délestages automatiques', box.x + 14, ch.Y(49.0) - 14, { size: 26, w: 600, col: C.r, alpha: a });
      const b = ease(P(S.lt, 2.2, 3.0));
      const xa = ch.X(FMIN_S) + 40;
      arrow(xa, ch.Y(D.chk.freqMin) + 8, xa, ch.Y(49.0) - 8, C.g, 5, 20, b);
      txt('près de 0,9 Hz de marge', xa + 20, (ch.Y(D.chk.freqMin) + ch.Y(49.0)) / 2, { size: 30, w: 700, col: C.g, alpha: b, base: 'middle' });
      const c = ease(P(S.lt, S.at('le réseau'), S.at('le réseau') + 0.7));
      txt('Le réseau a tenu', box.x + box.w - 20, ch.Y(49.17), { size: 46, w: 700, col: C.txt, align: 'right', alpha: c });
    }
  }

  function drawX1(S) {
    const d0 = Date.UTC(2016, 0, 1), d1 = Date.UTC(2027, 0, 1);
    const ch = chart({ x: 200, y: 200, w: 1520, h: 460 }, d0, d1, 0, 8);
    const ms = (k) => Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10));
    const yrs = []; for (let y = 2016; y <= 2026; y++) yrs.push(Date.UTC(y, 0, 1));
    grid(ch, [0, 2, 4, 6, 8], (v) => v + ' h', yrs, (v) => String(new Date(v).getUTCFullYear()), '');
    txt('durée au-dessus de 1 000 €/MWh (prix des écarts, acteurs en manque)', 200, 170, { size: 20, col: C.sec, tick: true });
    // before Oct. 2024 only RTE's few longest days are embedded
    ctx.save(); ctx.fillStyle = rgba(C.grid, 0.35); ctx.fillRect(ch.X(d0), ch.box.y, ch.X(Date.UTC(2024, 9, 1)) - ch.X(d0), ch.box.h); ctx.restore();
    txt('2016 – sept. 2024 : seuls les plus longs épisodes sont repris (RTE)', ch.X(d0) + 14, ch.box.y + 26, { size: 18, col: C.dis, tick: true });
    const u = ease(P(S.lt, 0.2, 2.2)); const lim = lerp(d0, d1, u);
    const pts = Object.entries(V.timeline).concat(Object.entries(V.timelineRTE));
    for (const [k, n] of pts) {
      const x = ms(k); if (x > lim) continue; const h = n / 4;
      const big = k === D.day;
      dot(ch.X(x), ch.Y(h), 3 + 2.2 * h, big ? C.r : h >= 1.5 ? C.gas : rgba(C.y, 0.6), big ? 20 : 0);
    }
    const ts = [S.at('7') , S.at('du jamais') , S.at('qui remontent') + 0.4];
    const marks = [['2026-12-07', '7 déc. 2026 : 7 h 15', C.r], ['2022-07-20', '20 juil. 2022 : 6 h', C.gas], ['2026-01-05', '5 janv. 2026 : 1 h 45', C.gas]];
    marks.forEach(([k, s, c], i) => {
      const a = one(S, ts, i); if (!a) return; const n = (V.timeline[k] ?? V.timelineRTE[k]) / 4;
      const x = ch.X(ms(k)), y = ch.Y(n);
      line([[x, y - 12], [x, y - 60]], c, 1.5, null, a);
      const L = k >= '2025'; txt(s, x + (L ? -10 : 10), y - 72, { size: 34, w: 700, col: c, alpha: a, align: L ? 'right' : 'left' });
    });
  }

  // solar park
  // solar park
  function drawGP(S, phase) {
    const pk = D.park;
    const top = chart({ x: 190, y: 170, w: 1080, h: 270 }, 7, 19, 0, 4);
    const bot = chart({ x: 190, y: 530, w: 1080, h: 230 }, 7, 19, 0, 5000);
    grid(top, [0, 1, 2, 3, 4], (v) => nf(v) + ' MW', [7, 9, 11, 13, 15, 17, 19], hh, '');
    txt('Parc solaire de 10 MWc', top.box.x, top.box.y - 30, { size: 24, w: 600, col: C.sol });
    txt('- - production prévue la veille   — réalisée', top.box.x + 290, top.box.y - 30, { size: 21, col: C.sec });
    const t1 = phase === 1 ? lerp(7, 19, ease(P(S.lt, 0.3, S.dur * 0.55))) : 19;
    lines(qpts(top, pk.fc, { upto: t1, from: 7, to: 19 }), C.sol, 2.5, [8, 7], 0.8);
    if (phase >= 2) {
      const t2 = phase === 2 ? lerp(7, 19, ease(P(S.lt, 0.3, S.dur * 0.6))) : 19;
      fillBetween(top, pk.fc, pk.real, t2, C.r, 0.4, 7);
      lines(qpts(top, pk.real, { upto: t2, from: 7, to: 19 }), C.sol, 3.5);
      grid(bot, [0, 1000, 2000, 3000, 4000, 5000], (v) => nf(v), [7, 9, 11, 13, 15, 17, 19], hh, '€/MWh');
      txt('prix des écarts, acteurs en manque', bot.box.x + 16, bot.box.y + 4, { size: 21, col: C.y });
      lines(qpts(bot, D.imbShort, { step: true, upto: t2, from: 7, to: 19 }), C.y, 2.5);
      const a = phase === 2 ? ease(P(S.lt, S.at('34'), S.at('34') + 0.6)) : 1;
      txt('− ' + nf(pk.deficitPct) + ' %', top.X(11.5), top.Y(3.6), { size: 40, w: 700, col: C.r, alpha: a, align: 'center', knock: true });
      const b = phase === 2 ? ease(P(S.lt, S.at('jusqu'), S.at('jusqu') + 0.6)) : 1;
      if (t2 > 15.4) {
        const x = bot.X(15.375), y = bot.Y(D.chk.imb1515);
        dot(x, y, 6, C.r);
        txt(nf(D.chk.imb1515) + ' €/MWh à 15 h 15', x - 26, y + 12, { size: 30, w: 700, col: C.r, alpha: b, align: 'right' });
      }
    }
    // right column: one figure at a time
    const rx = 1400;
    const ts = phase === 1 ? [S.at('La veille')] : phase === 2 ? [S.at('facturé')] : [S.at('dans le rouge'), S.at('soit environ')];
    if (phase === 1) { const a = one(S, ts, 0); txt('vente de la veille', rx, 300, { size: 24, col: C.sec, alpha: a }); txt(nf(Math.round(pk.fcMWh)) + ' MWh · ≈ ' + nf(Math.round(pk.sale / 100) * 100) + ' €', rx, 350, { size: 40, w: 700, col: C.y, alpha: a }); }
    if (phase === 2) {
      const tc = lerp(7, 19, ease(P(S.lt, ts[0], ts[0] + 2.2)));
      line([[top.X(tc), top.box.y], [top.X(tc), bot.box.y + bot.box.h]], C.txt, 1.5, [5, 6], 0.6);
      const v = Math.max(0, pk.cumCost[Math.min(95, Math.floor(tc * 4))]);
      const a = ease(P(S.lt, ts[0], ts[0] + 0.4));
      txt('écarts facturés, cumulés', rx, 300, { size: 24, col: C.sec, alpha: a });
      txt('≈ ' + nf(Math.round(v / 100) * 100) + ' €', rx, 360, { size: 56, w: 700, col: C.r, alpha: a });
    }
    if (phase === 3) {
      const a = one(S, ts, 0);
      txt('bilan de la journée', rx, 300, { size: 24, col: C.sec, alpha: a });
      txt('≈ − ' + nf(Math.round(-V.annual.net / 100) * 100) + ' €', rx, 360, { size: 56, w: 700, col: C.r, alpha: a });
      const b = one(S, ts, 1);
      txt('revenu annuel ≈ ' + nf(Math.round(V.annual.revenue / 10000) * 10000) + ' €', rx, 300, { size: 24, col: C.sec, alpha: b });
      txt('≈ ' + nf(V.annual.pct, 2) + ' %', rx, 360, { size: 56, w: 700, col: C.r, alpha: b });
    }
  }

  // À retenir
  function drawK(S, n) {
    // n: 1 = k1, 3 = k3 (typographic rows), 2 = k2 (two vignettes), 4 = k4 (vignettes + closing line)
    if (n === 1 || n === 3) {
      const rows = [
        { y: 250, t: 'Un système déjà tendu, une erreur partagée', k: 'plus de 7 heures au-dessus de 1 000 €/MWh', kc: C.r },
        { y: 520, t: 'Ont perdu : les acteurs en manque', k: 'ont gagné : ceux en excédent et les moyens flexibles', kc: C.y },
      ];
      rows.forEach((r, i) => {
        if (n === 1 && i) return;
        const a = n === 3 && i === 0 ? 0.45 : ease(P(S.lt, 0.1, 0.6));
        line([[140, r.y - 50], [1780, r.y - 50]], C.grid, 1.5, null, a);
        txt(String(i + 1), 150, r.y + 60, { size: 110, w: 700, col: C.y, alpha: a });
        txt(r.t, 270, r.y + 30, { size: 40, w: 600, col: C.txt, alpha: a });
        txt(r.k, 270, r.y + 86, { size: 30, w: 700, col: r.kc, alpha: a });
      });
      return;
    }
    const dk = V.dunkel['2026-12-03'], R = V.reprise;
    const a = n === 4 ? 1 : ease(P(S.lt, 0.1, 0.8));
    const b = n === 4 ? 1 : ease(P(S.lt, S.at('Le 7'), S.at('Le 7') + 0.6));
    // left vignette: 3 Dec, FR and DE day-ahead
    txt('3 décembre', 200, 200, { size: 32, w: 700, col: C.txt, alpha: a });
    const ch = chart({ x: 200, y: 250, w: 680, h: 230 }, 0, 24, 0, 900);
    lines(qpts(ch, dk.de, { step: true, upto: lerp(0, 24, a) }), C.sec, 2, null, a);
    lines(qpts(ch, dk.fr, { step: true, upto: lerp(0, 24, a) }), C.y, 2.5, null, a);
    txt('— France  — Allemagne (prix de la veille)', 200, 520, { size: 20, col: C.sec, alpha: a, tick: true });
    if (n === 2) txt('jusqu\'à ' + nf(Math.round(dk.peak)) + ' €/MWh', ch.X(0.5), ch.Y(650), { size: 32, w: 700, col: C.r, alpha: ease(P(S.lt, S.at('865'), S.at('865') + 0.5)) });
    // right vignette: 7 Dec, shortfall covered by neighbours
    txt('7 décembre, 15 h 15', 1040, 200, { size: 32, w: 700, col: C.txt, alpha: b });
    const k = 680 / R.imbalanceMW, fr = R.imbalanceMW - R.afrrImportMW - R.emergency1515MW;
    ctx.save(); ctx.globalAlpha *= b;
    ctx.fillStyle = '#5b6f86'; ctx.fillRect(1040, 320, fr * k - 3, 90);
    ctx.fillStyle = C.y; ctx.fillRect(1040 + fr * k, 320, R.afrrImportMW * k - 3, 90);
    ctx.fillStyle = C.hyd; ctx.fillRect(1040 + (fr + R.afrrImportMW) * k, 320, R.emergency1515MW * k, 90);
    ctx.restore();
    txt('manque français ≈ 4,3 GW', 1040, 300, { size: 22, col: C.sec, alpha: b });
    txt('réserves partagées et secours des voisins :', 1040, 460, { size: 26, w: 600, col: C.txt, alpha: b });
    txt('plus de la moitié', 1040, 500, { size: 30, w: 700, col: C.hyd, alpha: b });
    if (n === 4) {
      const c = ease(P(S.lt, 0.1, 0.7));
      txt('Deux faces de l\'interconnexion européenne', W / 2, 660, { size: 58, w: 700, col: C.txt, align: 'center', alpha: c });
      txt('en moins d\'une semaine', W / 2, 735, { size: 58, w: 700, col: C.y, align: 'center', alpha: c });
    }
  }

  // title and end  // title and end use the imbalance price curve as a backdrop
  function priceTrace(box, upto, col, alpha, lw = 3) {
    const ch = chart(box, 0, 24, 0, 5000);
    lines(qpts(ch, D.imbShort, { step: true, upto }), col, lw, null, alpha);
    return ch;
  }
  function drawTitle(lt, dur) {
    const box = { x: 0, y: 420, w: W, h: 520 };
    priceTrace(box, lerp(0, 24, ease(P(lt, 0.2, dur - 0.6))), C.y, 0.35);
    const a = ease(P(lt, 0.3, 1.1));
    txt('7 décembre : quand la prévision décroche', W / 2, 470, { size: 84, w: 700, col: C.txt, align: 'center', alpha: a });
    txt('Équilibrage du réseau électrique français', W / 2, 550, { size: 40, col: C.sec, align: 'center', alpha: ease(P(lt, 0.9, 1.7)) });
  }
  function drawEnd(lt, dur) {
    const box = { x: 0, y: 330, w: W, h: 560 };
    const draw = ease(P(lt, 0, 2.6));
    const ch = priceTrace(box, lerp(0, 24, draw), C.y, 0.4, 2.5);
    // ball travels with the drawing tip, then bounces three times on the peak
    const peakX = ch.X(15.375), peakY = ch.Y(D.chk.imb1515);
    let bx, by;
    if (lt < 2.6) { const h = lerp(0, 24, draw); bx = ch.X(h); by = ch.Y(D.imbShort[Math.min(95, Math.floor(h * 4))] ?? 0); if (h > 15.5) { bx = peakX + 6; by = peakY; } }
    else {
      bx = peakX + 6; const u = lt - 2.6; const hs = [70, 38, 16], ds = [0.55, 0.42, 0.3]; let t = u, off = 0;
      for (let i = 0; i < 3; i++) { if (t < ds[i]) { const v = t / ds[i]; off = hs[i] * 4 * v * (1 - v); break; } t -= ds[i]; }
      by = peakY - off;
    }
    if (lt < 2.6 && lerp(0, 24, draw) <= 15.5) { /* travelling */ }
    dot(bx, by - 9, 9, C.y, 26);
    const a = ease(P(lt, 3.6, 4.6));
    const lw = 620, lh = lw * (logo.naturalHeight || 80) / (logo.naturalWidth || 481);
    if (a && logo.naturalWidth) { ctx.save(); ctx.globalAlpha = a; ctx.drawImage(logo, peakX - 80 - lw, 470, lw, lh); ctx.restore(); }
    const tx = peakX - 80 - lw + 120;
    const w1 = txt('Les marchés de l\'électricité, ', tx, 470 + lh + 50, { size: 34, col: C.txt, alpha: a });
    txt('en clair.', tx + w1, 470 + lh + 50, { size: 34, w: 700, col: C.y, alpha: a });
  }

  // ---------- header, caption band, act card
  function drawHeader(title) {
    if (logo.naturalWidth) ctx.drawImage(logo, 44, 30, 222, 222 * logo.naturalHeight / logo.naturalWidth);
    txt(title, 300, 52, { size: 30, w: 700, col: C.txt, tick: true });
    txt('7 décembre : quand la prévision décroche · décembre 2026', 300, 80, { size: 18, col: C.dis, tick: true });
  }
  const gapOf = (w, sp) => (!w.sp ? 0 : w.thin ? sp * 0.45 : sp);
  function layoutCaption(cap, dur, size = 38) {
    const wt = Rythme.wordTimes(cap, dur);
    const maxw = BAND.w - 120, sp = tw(' ', size, 600);
    const lines_ = [[]]; let cw = 0;
    wt.units.forEach((u, ui) => {
      const words = wt.words.filter((w) => w.unit === ui);
      const uw = words.reduce((a, w, i) => a + tw(w.w, size, 600) + (i ? gapOf(w, sp) : 0), 0);
      if (cw && cw + sp + uw > maxw) { lines_.push([]); cw = 0; }
      lines_[lines_.length - 1].push({ words, uw }); cw += (cw ? sp : 0) + uw;
    });
    // no single short unit alone on the last line
    if (lines_.length > 1 && lines_[lines_.length - 1].length === 1) { const prev = lines_[lines_.length - 2]; if (prev.length > 2) lines_[lines_.length - 1].unshift(prev.pop()); }
    if (lines_.length > 3 && size > 31) return layoutCaption(cap, dur, 31);
    return { wt, lines: lines_, size, sp };
  }
  const capCache = {};
  function drawCaption(id, lt, dur) {
    const key = id + dur; const L = capCache[key] || (capCache[key] = layoutCaption(CAP[id], dur));
    rrect(BAND.x, BAND.y, BAND.w, BAND.h, 10, '#0e151c', '#162231');
    ctx.fillStyle = C.y; ctx.fillRect(BAND.x, BAND.y, 6, BAND.h);
    const lh = L.size * 1.4; const y0 = BAND.y + BAND.h / 2 - (L.lines.length - 1) * lh / 2 + 13;
    L.lines.forEach((ln, li) => {
      let x = BAND.x + 50; const y = y0 + li * lh;
      ln.forEach((u, ui) => {
        if (ui) x += L.sp;
        u.words.forEach((w, wi) => {
          if (wi) x += gapOf(w, L.sp);
          const a = ease(P(lt, w.t, w.t + 0.18));
          const done = w.g >= 0 && lt >= L.wt.groupDone[w.g] + 0.05;
          const hu = w.g >= 0 ? ease(P(lt, L.wt.groupDone[w.g], L.wt.groupDone[w.g] + 0.35)) : 0;
          const col = w.c === 'r' ? C.r : w.c === 'y' ? C.y : C.txt;
          const ww = tw(w.w, L.size, 600);
          ctx.save(); ctx.globalAlpha = a;
          ctx.font = F(600, L.size); ctx.fillStyle = w.c && hu > 0 ? col : C.txt; ctx.fillText(w.w, x, y);
          if (w.c && hu > 0) { ctx.fillStyle = col; ctx.globalAlpha = a * hu; const nxt = u.words[wi + 1]; const ext = nxt && nxt.g === w.g ? gapOf(nxt, L.sp) : 0; ctx.fillRect(x, y + 8, (ww + ext) * (done ? 1 : hu), 3); }
          ctx.restore();
          x += ww;
        });
      });
    });
  }

  // ---------- plan
  const SCENES = {
    a1: { draw: (S) => drawA1(S), anim: 1 }, x1: { draw: drawX1, anim: 3 }, s1: { draw: drawS1, anim: 3 },
    b1: { draw: (S) => drawB1(S), anim: 3 }, b2: { draw: (S) => drawB2(S), anim: 3 }, b3: { draw: drawB3, anim: 3 },
    w1: { draw: drawW1, anim: 8 }, w2: { draw: drawW2, anim: 5 }, w3: { draw: drawW3, anim: 3 },
    m1: { draw: (S) => drawM(S, 1), anim: 3 }, m2: { draw: (S) => drawM(S, 2), anim: 2 },
    c1: { draw: (S) => drawC(S, 1), anim: 2 }, c2: { draw: (S) => drawC(S, 2), anim: 2 }, e1: { draw: (S) => drawC(S, 3), anim: 2 },
    p2: { draw: drawP2, anim: 3 }, f1: { draw: drawF1, anim: 3 }, q1: { draw: (S) => drawQ(S, 1), anim: 6 },
    gp1: { draw: (S) => drawGP(S, 1), anim: 3 }, gp2: { draw: (S) => drawGP(S, 2), anim: 3 }, gp3: { draw: (S) => drawGP(S, 3), anim: 3 },
    k1: { draw: (S) => drawK(S, 1), anim: 1 }, k3: { draw: (S) => drawK(S, 3), anim: 1 }, k2: { draw: (S) => drawK(S, 2), anim: 2 }, k4: { draw: (S) => drawK(S, 4), anim: 1 },
  };
  const ACTS = [
    ['Le constat', ['a1', 'x1']], ['Un système déjà tendu', ['s1']], ['L\'erreur', ['b1', 'b2', 'b3']], ['Pourquoi', ['w1', 'w2', 'w3']],
    ['Même erreur, deux issues', ['m1', 'm2']], ['RTE en temps réel', ['c1', 'c2', 'e1']], ['Le prix', ['p2', 'f1']],
    ['Le réseau a tenu', ['q1']], ['Ce que ça coûte', ['gp1', 'gp2', 'gp3']], ['À retenir', ['k1', 'k3', 'k2', 'k4']],
  ];
  // measure the text each scene really draws (DA § 2: timing measured on the real scene)
  function measure(id) {
    MEASURE = [];
    const S = { lt: 999, dur: 1000, at: () => 0, id };
    ctx.save(); SCENES[id].draw(S); ctx.restore();
    const s = MEASURE.slice(); MEASURE = null; ctx.clearRect(0, 0, cv.width, cv.height);
    return s;
  }
  const plan = [];
  for (const [act, ids] of ACTS) {
    if (plan.length) plan.push({ kind: 'act', id: 'acte:' + act, dur: Rythme.R.ACT_CARD, act }); // first frame = the price spike
    let prev = [];
    for (const id of ids) {
      const m = measure(id); const fresh = m.filter((x) => !prev.includes(x)); prev = m; // text already read in the previous scene is not counted
      plan.push({ kind: 'scene', id, act, caption: CAP[id], drawnText: fresh.join(' '), anim: SCENES[id].anim });
    }
  }
  plan.push({ kind: 'end', id: 'fin', dur: Rythme.R.END, act: '' });
  const TL = Rythme.timeline(plan);

  function sceneCtx(it, lt) {
    const wt = Rythme.wordTimes(it.caption, it.dur);
    const at = (frag) => {
      const ws = wt.words; const fw = frag.split(' ');
      for (let i = 0; i < ws.length; i++) if (fw.every((f, j) => ws[i + j] && ws[i + j].w.startsWith(f))) return ws[i].t;
      return 0;
    };
    return { lt, dur: it.dur, at, id: it.id };
  }

  function render(t) {
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    const it = TL.items.find((x) => t >= x.start && t < x.start + x.dur) || TL.items[TL.items.length - 1];
    const lt = t - it.start;
    const fadeIn = it.start === 0 ? 1 : ease(P(lt, 0, 0.35)), fadeOut = 1 - ease(P(lt, it.dur - 0.25, it.dur));
    if (it.kind === 'end') { drawEnd(lt, it.dur); return; }
    drawHeader(it.act);
    if (it.kind === 'title') { ctx.save(); ctx.globalAlpha = fadeOut; drawTitle(lt, it.dur); ctx.restore(); return; }
    if (it.kind === 'act') {
      const u = lt / it.dur; const wipe = ease(P(u, 0, 0.45)), out = ease(P(u, 0.75, 1));
      ctx.save(); ctx.beginPath(); ctx.rect(W / 2 - 900 + 1800 * out, 380, 1800 * (wipe - out), 200); ctx.clip(); ctx.translate(W / 2, 480);
      txt(it.act, 0, 0, { size: 76, w: 700, col: C.txt, align: 'center', base: 'middle' });
      ctx.fillStyle = C.y; ctx.fillRect(-50, 56, 100, 5);
      ctx.restore(); return;
    }
    // scene: panel with slow push-in and drift, source line, caption band
    rrect(PANEL.x, PANEL.y, PANEL.w, PANEL.h, 12, C.panel, '#151f2a');
    ctx.save();
    ctx.beginPath(); ctx.rect(PANEL.x, PANEL.y, PANEL.w, PANEL.h - 44); ctx.clip();
    const u = lt / it.dur; const z = 1 + 0.035 * u;
    const cx = PANEL.x + PANEL.w / 2, cy = PANEL.y + PANEL.h / 2;
    ctx.translate(cx + 6 * Math.sin(u * 2), cy + 4 * u); ctx.scale(z, z); ctx.translate(-cx, -cy);
    ctx.globalAlpha = fadeIn;
    SCENES[it.id].draw(sceneCtx(it, lt));
    ctx.restore();
    txt(SRC[it.id] || '', PANEL.x + 30, PANEL.y + PANEL.h - 18, { size: 18, col: C.dis, tick: true });
    drawCaption(it.id, lt, it.dur);
  }

  // ---------- capture API / playback
  window.__duration = TL.duration;
  window.__info = TL.items.map((x) => [x.id, x.start, x.dur]);
  window.__pacing = TL.items.filter((x) => x.pacing).map((x) => ({ id: x.id, dur: x.dur, why: x.pacing.why, caption: +x.pacing.c.toFixed(2), drawn: +x.pacing.d.toFixed(2), anim: +x.pacing.a.toFixed(2), drawnText: x.drawnText }));
  window.__seek = (t) => { render(clamp(t, 0, TL.duration - 1e-3)); return true; };
  window.__ready = true;
  if (!CAPTURE) {
    let t0 = performance.now() - (parseFloat(Q.get('t') || '0') * 1000), paused = false, tp = 0;
    const loop = () => { const t = paused ? tp : (performance.now() - t0) / 1000; render(t % TL.duration); requestAnimationFrame(loop); };
    addEventListener('keydown', (e) => {
      const now = paused ? tp : (performance.now() - t0) / 1000;
      if (e.key === ' ') { if (paused) t0 = performance.now() - tp * 1000; else tp = now; paused = !paused; }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const nt = clamp(now + (e.key === 'ArrowRight' ? 5 : -5), 0, TL.duration); tp = nt; t0 = performance.now() - nt * 1000; }
      if (/^[0-9]$/.test(e.key)) { const nt = TL.duration * (+e.key) / 10; tp = nt; t0 = performance.now() - nt * 1000; }
    });
    loop();
  }
})();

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
    const { size = 24, w = 400, col = C.txt, align = 'left', base = 'alphabetic', alpha = 1, tick = false, knock = false, ls = 0 } = o;
    if (alpha <= 0.002) return 0;
    if (MEASURE && !tick) MEASURE.push(s);
    ctx.save();
    ctx.font = F(w, size); ctx.textAlign = align; ctx.textBaseline = base; ctx.letterSpacing = ls ? ls + 'px' : '0px';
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

  // ---------- v13 grammar (Dunkelflaute): progress, gradients, pills, leaders, KPI column
  const lin = (u) => { u = clamp(u); return 0.7 * u + 0.3 * u * u * (3 - 2 * u); };
  const PR = (S, a, b) => lin(P(S.lt, a, b));
  const ON = (S, t, d = 0.55) => ease(P(S.lt, t, t + d));
  const BEND = (S) => Math.max(2.4, S.dur * 0.78); // charts keep building until ~80 % of the scene
  const fit = (s, size, w, maxw, min = 16) => { while (size > min && tw(s, size, w) > maxw) size -= 1; return size; };
  function vgrad(y0, y1, col, a0, a1) { const g = ctx.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, rgba(col, a0)); g.addColorStop(1, rgba(col, a1)); return g; }
  // filled area under each segment, soft gradient down to the base line
  function areaS(ch, segs, col, a0 = 0.42, base = null, a1 = 0.02) {
    const yb = base ?? ch.box.y + ch.box.h;
    for (const s of segs) { if (s.length < 2) continue; poly([...s, [s[s.length - 1][0], yb], [s[0][0], yb]], vgrad(ch.box.y, yb, col, a0, a1)); }
  }
  function grid2(ch, yt, fy, xt, fx, o = {}) {
    const { box, X, Y } = ch; const a = o.alpha ?? 1;
    ctx.save(); ctx.globalAlpha *= a; ctx.lineWidth = 1;
    for (const v of yt) { const y = Y(v); ctx.strokeStyle = C.grid; ctx.beginPath(); ctx.moveTo(box.x, y); ctx.lineTo(box.x + box.w, y); ctx.stroke(); txt(fy(v), box.x - 12, y, { size: o.ys || 20, col: C.dis, align: 'right', base: 'middle', tick: true }); }
    if (o.vlines) for (const v of xt) { const x = X(v); ctx.strokeStyle = rgba(C.grid, 0.7); ctx.beginPath(); ctx.moveTo(x, box.y); ctx.lineTo(x, box.y + box.h); ctx.stroke(); }
    ctx.strokeStyle = C.axis; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(box.x, box.y + box.h); ctx.lineTo(box.x + box.w, box.y + box.h); ctx.stroke();
    if (fx) for (const v of xt) txt(fx(v), X(v), box.y + box.h + 30, { size: 20, col: C.dis, align: 'center', tick: true });
    if (o.unit) txt(o.unit, box.x - 12, box.y - 18, { size: 19, col: C.sec, align: 'right', w: 600, tick: true });
    ctx.restore();
  }
  function pill(s, x, y, col, o = {}) {
    const size = o.size || 26, a = o.alpha ?? 1; if (a <= 0.002) return;
    const w = tw(s, size, 700), pad = 14, h = size * 1.55;
    const x0 = o.align === 'right' ? x - w - 2 * pad : o.align === 'left' ? x : x - w / 2 - pad;
    ctx.save(); ctx.globalAlpha *= a;
    ctx.beginPath(); ctx.roundRect(x0, y - h / 2, w + 2 * pad, h, h / 2); ctx.fillStyle = rgba(C.bg, 0.92); ctx.fill();
    ctx.fillStyle = rgba(col, 0.16); ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
    txt(s, x0 + pad, y + 1, { size, w: 700, col: o.tc || col, base: 'middle', alpha: a });
    return { x0, x1: x0 + w + 2 * pad, w: w + 2 * pad };
  }
  function leader(x0, y0, x1, y1, col, a = 1, r = 6) {
    if (a <= 0.002) return;
    line([[x0, y0], [x1, y1]], col, 1.6, [5, 5], a * 0.9);
    ctx.save(); ctx.globalAlpha *= a; dot(x0, y0, r, col, 12); ctx.restore();
  }
  function legend(x, y, items, o = {}) {
    const size = o.size || 21, a = o.alpha ?? 1; let cx = x;
    for (const [s, col, dash, row] of items) {
      if (row) { cx = x; y += size * 1.5; }
      line([[cx, y - size * 0.32], [cx + 30, y - size * 0.32]], col, 3, dash || null, a);
      cx += 40 + txt(s, cx + 40, y, { size, col: C.sec, alpha: a, tick: true }) + 34;
    }
  }
  function wrapTxt(s, x, y, maxw, o = {}) {
    const size = o.size || 22, lh = o.lh || size * 1.35; const words = s.split(' '); let ln = '', yy = y;
    for (const w of words) { const t = ln ? ln + ' ' + w : w; if (ln && tw(t, size, o.w || 400) > maxw) { txt(ln, x, yy, o); ln = w; yy += lh; } else ln = t; }
    if (ln) txt(ln, x, yy, o); return yy;
  }
  // left KPI column (Dunkelflaute « Samedi 244 €/MWh … »): fixed slots, filled line by line
  const KX = 80, KW = 440;
  function kpi(S, head, rows, o = {}) {
    const x = o.x ?? KX, w = o.w ?? KW; let y = o.y ?? 168;
    const ha = o.headA ?? ON(S, 0.05, 0.5);
    txt(head, x, y, { size: 19, w: 600, col: C.dis, alpha: ha, ls: 1.5 }); y += 16;
    line([[x, y], [x + w, y]], C.axis, 1.5, null, ha); y += 12;
    for (const r of rows) {
      const vs = fit(r.val, r.vs || 42, 700, w - 8, 22);
      const h = 30 + vs * 1.05 + (r.note ? 30 : 0) + 22;
      if (r.sep) { y += 6; line([[x, y - 4], [x + w, y - 4]], C.sec, 2, null, r.sep); y += 6; }
      const a = r.a ?? ON(S, r.t, 0.55);
      if (a > 0.002) {
        ctx.save(); ctx.translate((1 - a) * 16, 0);
        if (r.hl) { ctx.save(); ctx.globalAlpha *= a; ctx.fillStyle = r.col || C.y; ctx.fillRect(x - 18, y + 8, 4, h - 22); ctx.restore(); }
        txt(r.lab, x, y + 24, { size: fit(r.lab, 22, 400, w, 16), col: C.sec, alpha: a });
        txt(r.val, x, y + 30 + vs * 0.95, { size: vs, w: 700, col: r.col || C.txt, alpha: a });
        if (r.note) txt(r.note, x, y + 30 + vs * 1.05 + 24, { size: fit(r.note, 20, 400, w, 15), col: C.dis, alpha: a });
        ctx.restore();
      }
      y += h;
      if (!r.nosep) line([[x, y - 10], [x + w, y - 10]], C.grid, 1, null, a);
    }
    return y;
  }
  const CH = { x: 640, y: 175, w: 1180, h: 545 }; // chart to the right of the KPI column
  const g1 = (v) => nf(Math.abs(v) / 1000, 1);

  // ---------- France map
  const FR = { lon0: -5.2, lon1: 9.8, lat0: 41.2, lat1: 51.3 };
  function mapProj(box) {
    const k = Math.cos(46.5 * Math.PI / 180);
    const sx = box.w / ((FR.lon1 - FR.lon0) * k), sy = box.h / (FR.lat1 - FR.lat0);
    const s = Math.min(sx, sy);
    const ox = box.x + (box.w - (FR.lon1 - FR.lon0) * k * s) / 2, oy = box.y + (box.h - (FR.lat1 - FR.lat0) * s) / 2;
    return (lon, lat) => [ox + (lon - FR.lon0) * k * s, oy + (FR.lat1 - lat) * s];
  }
  function drawFrance(box, alpha = 1, tint = null) {
    const pr = mapProj(box);
    ctx.save(); ctx.globalAlpha *= alpha;
    for (const ring of D.franceOutline) {
      ctx.beginPath(); ring.forEach(([lo, la], i) => { const [x, y] = pr(lo, la); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.closePath(); ctx.fillStyle = '#131d28'; ctx.fill();
      if (tint) { ctx.fillStyle = vgrad(box.y, box.y + box.h, tint, 0.22, 0.06); ctx.fill(); }
      ctx.strokeStyle = '#2c4058'; ctx.lineWidth = 2; ctx.stroke();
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
  const FBINS = fBins(900, 0, 18000);
  const minAt = D.chk.freqMinAt.split(':').map(Number); const FMIN_S = (minAt[0] - 12) * 3600 + minAt[1] * 60 + minAt[2];

  // ---------- layout
  const PANEL = { x: 40, y: 104, w: 1840, h: 756 };
  const TALL = { x: 40, y: 104, w: 1840, h: 956 };
  const BAND = { x: 40, y: 876, w: 1840, h: 184 };

  const SRC = {
    big: 'Source : RTE via ENTSO-E (prix des écarts, provisoires ; marché de la veille) · RTE, services-rte.com (historique depuis 2016)',
    a1: 'Source : RTE via ENTSO-E (prix des écarts, provisoires) et ENTSO-E (marché de la veille, France) · prix au quart d\'heure, 7 déc. 2026',
    x1: 'Source : RTE, services-rte.com (prix des écarts 2016–2024, plus longs épisodes) et RTE via ENTSO-E (depuis oct. 2024) · durée par jour',
    s1: 'Source : RTE, éCO2mix (ODRÉ) · échanges physiques de la France, au quart d\'heure, 1er–7 déc. 2026 ; éolien et fioul le 7',
    b1: 'Source : RTE, éCO2mix (ODRÉ) · consommation réalisée et prévision de la veille, au quart d\'heure, 7 déc. 2026',
    b2: 'Source : RTE éCO2mix (réalisé), Energy-Charts / ENTSO-E (solaire prévu la veille) · au quart d\'heure, 7 déc. 2026',
    b3: 'Source : calcul PowerKlock (éCO2mix, Energy-Charts) · écarts aux prévisions de la veille, éolien compris dans le total',
    w1: 'Source : Open-Meteo (CEPMMT, Météo-France), prévisions de la veille et du jour même · Weather data by Open-Meteo.com · RTE, Bilan électrique 2020',
    w2: 'Schéma illustratif',
    w3: 'Source : RTE, éCO2mix (ODRÉ) · consommation, prévisions de la veille et du jour même, au quart d\'heure',
    m1: 'Source : RTE, éCO2mix (ODRÉ, données définitives pour le 5 janv., temps réel pour le 7 déc.) · même échelle',
    m2: 'Source : RTE, éCO2mix (ODRÉ, données définitives pour le 5 janv., temps réel pour le 7 déc.) · même échelle',
    c1: 'Source : RTE, données de déséquilibre du système et prix des écarts (provisoire), quart d\'heure de 15 h 15',
    c2: 'Schéma illustratif (ordre d\'appel des moyens) · sources : RTE éCO2mix (fioul, charbon) ; déclarations REMIT d\'Engie (Combigolfe, Cycofos)',
    e1: 'Source : RTE / PICASSO (réserve secondaire activée et importée), RTE (secours entre gestionnaires de réseau) · 15 h 15, valeurs reprises',
    p2: 'Source : PICASSO via TransnetBW · prix de l\'énergie de réserve secondaire (aFRR) pour la France, au quart d\'heure · échelle logarithmique',
    f1: 'Source : RTE, énergies d\'équilibrage activées et prix des écarts (provisoires) ; PICASSO via TransnetBW · quart d\'heure de 15 h 15',
    q1: 'Source : Energy-Charts / Fraunhofer ISE, fréquence mesurée à Fribourg (Allemagne), même fréquence en France (réseau européen synchrone)',
    gp1: 'Calcul illustratif PowerKlock (profil solaire national ramené à 10 MWc) ; l\'écart est payé par le responsable d\'équilibre, en général l\'agrégateur',
    gp2: 'Calcul illustratif PowerKlock (profil solaire national ramené à 10 MWc) ; l\'écart est payé par le responsable d\'équilibre, en général l\'agrégateur',
    gp3: 'Calcul illustratif PowerKlock (profil solaire national ramené à 10 MWc) ; l\'écart est payé par le responsable d\'équilibre, en général l\'agrégateur',
    k1: 'Source : RTE via ENTSO-E, prix des écarts des acteurs en manque (provisoires), 7 déc. 2026',
    k3: 'Source : RTE via ENTSO-E, prix des écarts (provisoires), quart d\'heure de 15 h 15',
    k2: 'Source : ENTSO-E, prix de la veille France et Allemagne (3 déc.) ; RTE, PICASSO (7 déc., valeurs reprises)',
    k4: 'Source : ENTSO-E, prix de la veille France et Allemagne (3 déc.) ; RTE, PICASSO (7 déc., valeurs reprises)',
  };

  // ---------- title (question) and big number
  function drawTitle(lt, dur) {
    const tr = lerp(0, 24, lin(P(lt, 0.2, dur)));
    const ch = chart({ x: 80, y: 640, w: 1760, h: 380 }, 0, 24, 0, 5000);
    const segs = qpts(ch, D.imbShort, { step: true, upto: tr });
    areaS(ch, segs, C.r, 0.12); lines(segs, C.r, 2, null, 0.3);
    const a = ease(P(lt, 0.25, 1.0)), b = ease(P(lt, 0.9, 1.6)), c = ease(P(lt, 1.3, 2.0));
    txt('Pourquoi les écarts ont-ils coûté', W / 2, 400 + 8 * (1 - a), { size: 66, w: 700, col: C.txt, align: 'center', alpha: a });
    const s2 = '4 711 €/MWh';
    txt(s2, W / 2, 500 + 8 * (1 - b), { size: 80, w: 700, col: C.y, align: 'center', alpha: b });
    txt('le 7 décembre à 15 h 15 ?', W / 2, 584 + 8 * (1 - c), { size: 60, w: 700, col: C.y, align: 'center', alpha: c });
    const u = ease(P(lt, 2.1, 2.9)); const w2 = tw(s2, 80, 700);
    if (u) { ctx.fillStyle = C.y; ctx.fillRect(W / 2 - w2 / 2, 516, w2 * u, 4); }
  }
  function drawBig(lt, dur) {
    const u = ease(P(lt, 0.3, 2.4));
    const v = lerp(D.chk.da1515, D.chk.imb1515, u * u);
    const col = `rgb(${Math.round(lerp(255, 237, u))},${Math.round(lerp(255, 105, u))},${Math.round(lerp(255, 101, u))})`;
    txt('Lundi 7 décembre 2026 · 15 h 15 · France', W / 2, 300, { size: 28, col: C.sec, align: 'center', alpha: ease(P(lt, 0, 0.5)) });
    txt(nf(Math.round(v / 1) ) + ' €/MWh', W / 2, 500, { size: 200, w: 700, col, align: 'center' });
    txt('prix des écarts payé par les acteurs en manque, pour un quart d\'heure (provisoire)', W / 2, 580, { size: 30, col: C.dis, align: 'center', alpha: ease(P(lt, 1.6, 2.3)) });
    const tiles = [
      ['DEPUIS 2016', 'Jamais vu', 'dans les données publiques de RTE', 2.6],
      ['LE PRIX FIXÉ LA VEILLE', '× ' + nf(Math.round(D.chk.ratio)), nf(Math.round(D.chk.da1515)) + ' €/MWh à 15 h 15', 3.4],
      ['AU-DESSUS DE 1 000 €/MWh', '7 h 15', 'de 10 h 15 à 18 h 45', 4.2],
    ];
    const tw_ = 520, gap = 30, x0 = W / 2 - (3 * tw_ + 2 * gap) / 2;
    tiles.forEach(([h, b, s, t], i) => {
      const a = ease(P(lt, t, t + 0.6)); if (!a) return;
      const x = x0 + i * (tw_ + gap), y = 660 + (1 - a) * 14;
      ctx.save(); ctx.globalAlpha *= a; rrect(x, y, tw_, 170, 8, '#121a23'); ctx.fillStyle = i ? C.r : C.y; ctx.fillRect(x, y, 5, 170); ctx.restore();
      txt(h, x + 32, y + 44, { size: 20, w: 600, col: C.dis, alpha: a, ls: 1.5 });
      txt(b, x + 32, y + 104, { size: 54, w: 700, col: i ? C.r : C.txt, alpha: a });
      txt(s, x + 32, y + 144, { size: 22, col: C.sec, alpha: a });
    });
  }

  // ---------- 1. a1: price curve
  function drawA1(S) {
    const ch = chart(CH, 0, 24, 0, 5000);
    grid2(ch, [0, 1000, 2000, 3000, 4000, 5000], (v) => nf(v), [0, 3, 6, 9, 12, 15, 18, 21, 24], hh, { unit: '€/MWh' });
    const tr = lerp(0, 24, PR(S, 0.15, BEND(S)));
    line([[ch.box.x, ch.Y(1000)], [ch.box.x + ch.box.w, ch.Y(1000)]], C.r, 1.5, [6, 6], 0.55);
    txt('1 000 €/MWh', ch.box.x + ch.box.w - 6, ch.Y(1000) - 12, { size: 19, col: C.r, align: 'right', alpha: 0.85, tick: true });
    const da = qpts(ch, D.da, { step: true, upto: tr }), im = qpts(ch, D.imbShort, { step: true, upto: tr });
    areaS(ch, da, C.sec, 0.16); areaS(ch, im, C.r, 0.5);
    lines(da, C.txt, 2.5); lines(im, C.r, 3);
    legend(ch.box.x + 24, ch.box.y + 20, [['prix des écarts, acteurs en manque', C.r], ['prix fixé la veille', C.txt]]);
    const xp = ch.X(15.375), yp = ch.Y(D.chk.imb1515), yd = ch.Y(D.chk.da1515);
    const a = tr > 15.5 ? ON(S, Math.max(S.at('4 711'), 0.1)) : 0;
    if (a) { leader(xp, yp, xp - 70, yp + 34, C.r, a, 8); pill(nf(D.chk.imb1515) + ' €/MWh à 15 h 15', xp - 70, yp + 34, C.r, { size: 30, align: 'right', alpha: a }); }
    const b = tr > 15.5 ? ON(S, S.at('14 fois')) : 0;
    if (b) { leader(xp, yd, ch.X(19.6), ch.Y(1700), C.txt, b); pill(nf(Math.round(D.chk.da1515)) + ' €/MWh, fixé la veille', ch.X(19.6), ch.Y(1700), C.txt, { size: 24, alpha: b }); }
    const y = kpi(S, 'LUNDI 7 DÉCEMBRE · 15 H 15', [
      { t: 0.5, lab: 'prix des écarts, acteurs en manque', val: nf(D.chk.imb1515) + ' €/MWh', col: C.r, note: 'prix provisoire', hl: 1 },
      { t: S.at('14 fois'), lab: 'prix fixé la veille, même quart d\'heure', val: nf(Math.round(D.chk.da1515)) + ' €/MWh' },
      { t: S.at('14 fois') + 0.5, lab: 'rapport', val: '× ' + nf(Math.round(D.chk.ratio)), col: C.y, vs: 56, nosep: 1 },
    ]);
    const c = ON(S, Math.max(S.at('fixé') + 0.4, S.dur * 0.55));
    wrapTxt('acteur en manque : a produit moins, ou consommé plus, qu\'il ne l\'avait annoncé', KX, y + 30, KW, { size: 23, col: C.sec, alpha: c, w: 400 });
  }

  // ---------- x1: history 2016-2026 (lollipops)
  function drawX1(S) {
    const d0 = Date.UTC(2016, 0, 1), d1 = Date.UTC(2027, 0, 1);
    const ch = chart({ x: 640, y: 190, w: 1160, h: 530 }, d0, d1, 0, 8);
    const ms = (k) => Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10));
    const yrs = []; for (let y = 2016; y <= 2026; y += 2) yrs.push(Date.UTC(y, 0, 1));
    ctx.save(); ctx.fillStyle = rgba(C.grid, 0.45); ctx.fillRect(ch.X(d0), ch.box.y, ch.X(Date.UTC(2024, 9, 1)) - ch.X(d0), ch.box.h); ctx.restore();
    grid2(ch, [0, 2, 4, 6, 8], (v) => v + ' h', yrs, (v) => String(new Date(v).getUTCFullYear()));
    txt('2016 – sept. 2024 : seuls les plus longs épisodes sont repris (RTE)', ch.X(d0) + 16, ch.box.y + 28, { size: 19, col: C.dis, tick: true });
    const lim = lerp(d0, d1, PR(S, 0.15, BEND(S) * 0.8));
    const pts = Object.entries(V.timeline).concat(Object.entries(V.timelineRTE));
    for (const [k, n] of pts) {
      const x = ms(k); if (x > lim) continue; const h = n / 4; const big = k === D.day;
      const col = big ? C.r : h >= 1.5 ? C.gas : C.y; const X = ch.X(x), Y = ch.Y(h), Y0 = ch.Y(0);
      ctx.save(); ctx.strokeStyle = vgrad(Y, Y0, col, 0.95, 0.15); ctx.lineWidth = big ? 6 : 3; ctx.beginPath(); ctx.moveTo(X, Y0); ctx.lineTo(X, Y); ctx.stroke(); ctx.restore();
      dot(X, Y, big ? 12 : h >= 1.5 ? 7 : 4.5, col, big ? 24 : 0);
    }
    const marks = [['2026-12-07', '7 déc. 2026 : 7 h 15', C.r, 'right', -24, 0, S.at('7')], ['2022-07-20', '20 juil. 2022 : 6 h', C.gas, 'left', 22, 0, S.at('du jamais')], ['2026-01-05', '5 janv. 2026 : 1 h 45', C.gas, 'right', -24, -70, S.at('qui remontent')]];
    for (const [k, s, c, al, dx, dy, t] of marks) {
      const x = ms(k); if (x > lim) continue; const a = ON(S, t); if (!a) continue;
      const n = (V.timeline[k] ?? V.timelineRTE[k]) / 4; const X = ch.X(x), Y = ch.Y(n);
      leader(X, Y, X + dx, Y + dy, c, a, 0); pill(s, X + dx, Y + dy, c, { size: 26, align: al, alpha: a });
    }
    kpi(S, 'AU-DESSUS DE 1 000 €/MWh, EN UN JOUR', [
      { t: S.at('7'), lab: '7 décembre 2026', val: '7 h 15', col: C.r, note: nf(D.chk.cal7) + ' quarts d\'heure', hl: 1 },
      { t: S.at('du jamais'), lab: '20 juillet 2022, plus long avant', val: '6 h', col: C.gas },
      { t: S.at('qui remontent'), lab: '5 janvier 2026', val: '1 h 45', col: C.gas },
    ]);
  }

  // ---------- 2. s1: exchanges 1-7 Dec
  function drawS1(S) {
    const days = Object.keys(V.ech).sort();
    const ch = chart(CH, 0, 7 * 24, -10000, 10000);
    grid2(ch, [-10000, -5000, 0, 5000, 10000], (v) => (v > 0 ? '+ ' : v < 0 ? '− ' : '') + nf(Math.abs(v) / 1000) + ' GW', [0, 24, 48, 72, 96, 120, 144], null, { vlines: 1 });
    ['1er déc.', '2', '3', '4', '5', '6', '7 déc.'].forEach((s, i) => txt(s, ch.X(i * 24 + 12), ch.box.y + ch.box.h + 30, { size: 20, col: i === 6 ? C.txt : C.dis, align: 'center', tick: true, w: i === 6 ? 700 : 400 }));
    const all = days.flatMap((d) => V.ech[d]);
    const tr = lerp(0, 168, PR(S, 0.15, BEND(S) * 0.85));
    const pts = []; all.forEach((v, i) => { if (v != null && i / 4 <= tr) pts.push([ch.X(i / 4), ch.Y(v)]); });
    const zero = ch.Y(0), bx = ch.box;
    if (pts.length > 1) {
      ctx.save(); ctx.beginPath(); ctx.rect(bx.x, bx.y, bx.w, zero - bx.y); ctx.clip();
      poly([[pts[0][0], zero], ...pts, [pts[pts.length - 1][0], zero]], vgrad(bx.y, zero, C.r, 0.7, 0.12)); ctx.restore();
      ctx.save(); ctx.beginPath(); ctx.rect(bx.x, zero, bx.w, bx.y + bx.h - zero); ctx.clip();
      poly([[pts[0][0], zero], ...pts, [pts[pts.length - 1][0], zero]], vgrad(zero, bx.y + bx.h, C.g, 0.1, 0.55)); ctx.restore();
      line(pts, C.txt, 2.5);
    }
    line([[bx.x, zero], [bx.x + bx.w, zero]], C.sec, 1.5);
    txt('importe ↑', bx.x + 16, bx.y + 28, { size: 22, w: 600, col: C.r, tick: true });
    txt('exporte ↓', bx.x + 16, bx.y + bx.h - 14, { size: 22, w: 600, col: C.g, tick: true });
    const x7 = ch.X(144 + V.importFrom);
    const a = tr > 144 + V.importFrom ? ON(S, S.at('importe')) : 0;
    if (a) { leader(x7, zero, x7 - 30, ch.Y(7200), C.r, a, 7); pill('importe à partir de midi', x7 - 30, ch.Y(7200), C.r, { size: 26, align: 'right', alpha: a }); }
    kpi(S, 'LA FRANCE, DU 1ER AU 7 DÉCEMBRE', [
      { t: S.at('vent'), lab: 'éolien, le 7 décembre', val: '≈ ' + nf(Math.round(V.windMean / 1000)) + ' GW', col: C.wind },
      { t: S.at('importe'), lab: 'échanges, le 7 décembre', val: 'importe dès midi', col: C.r, hl: 1 },
      { t: S.at('alors'), lab: 'du 1er au 6 décembre', val: 'exporte jusqu\'à ' + nf(Math.round(-Math.min(...V.exportPrevDays) / 1000)) + ' GW', col: C.g },
      { t: S.at('précédents'), lab: 'fioul en service dès 8 h, le 7', val: '≈ ' + nf(V.fioulMax / 1000, 1) + ' GW', col: C.orange },
    ]);
  }

  // ---------- 3. forecast stack b1/b2/b3: consumption, solar, total gap on one hour axis
  const SR = { x: 640, y: 160, w: 1180, h: 610 };
  function stackBoxes(n) {
    const gap = 44, top = SR.y, hh_ = (SR.h - 40 - gap * (n - 1)) / n;
    return Array.from({ length: n }, (_, i) => ({ x: SR.x, y: top + i * (hh_ + gap), w: SR.w, h: hh_ }));
  }
  const lerpBox = (a, b, u) => ({ x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), w: lerp(a.w, b.w, u), h: lerp(a.h, b.h, u) });
  function panelTitle(box, items, a = 1) {
    let x = box.x;
    for (const [s, col, w] of items) x += txt(s, x, box.y - 12, { size: 21, w: w || 600, col, alpha: a, tick: true }) + 8;
  }
  function consPanel(box, tr, a, ann) {
    const ch = chart(box, 0, 24, 40000, 88000); const big = box.h > 300;
    ctx.save(); ctx.globalAlpha *= a;
    grid2(ch, big ? [40000, 50000, 60000, 70000, 80000] : [50000, 65000, 80000], (v) => nf(v / 1000) + ' GW', [0, 3, 6, 9, 12, 15, 18, 21, 24], null, { vlines: 1 });
    panelTitle(box, [['Consommation', C.txt], ['— réalisée', C.txt, 400], ['- - prévue la veille', C.sec, 400]]);
    const real = qpts(ch, D.cons, { upto: tr });
    areaS(ch, real, C.txt, 0.08);
    fillBetween(ch, D.cons, D.consFc, tr, C.r, 0.5, 9);
    lines(qpts(ch, D.consFc, { upto: tr }), C.sec, 2.5, [9, 7]);
    lines(real, C.txt, 3);
    if (ann > 0 && tr >= 16) {
      const x = ch.X(16), y1 = ch.Y(D.cons[64]), y0 = ch.Y(D.consFc[64]);
      arrow(x, y0, x, y1 + 2, C.r, 3, 12, ann);
      const px = ch.X(11.5), py = ch.Y(big ? 50000 : 52000);
      leader((y0 + y1) / 2 > 0 ? x : x, (y0 + y1) / 2, px + 4, py, C.r, ann, 0);
      pill('+ ' + nf(Math.round(D.chk.consGap16 / 100) * 100) + ' MW à 16 h', px, py, C.r, { size: big ? 30 : 24, align: 'right', alpha: ann });
    }
    ctx.restore(); return ch;
  }
  function solarPanel(box, tr, a, ann) {
    const ch = chart(box, 0, 24, 0, 11000); const big = box.h > 230;
    ctx.save(); ctx.globalAlpha *= a;
    grid2(ch, big ? [0, 3000, 6000, 9000] : [0, 5000, 10000], (v) => nf(v / 1000) + ' GW', [0, 3, 6, 9, 12, 15, 18, 21, 24], null, { vlines: 1 });
    panelTitle(box, [['Solaire', C.sol], ['— réalisé', C.sol, 400], ['- - prévu la veille', rgba(C.sol, 0.75), 400]]);
    const real = qpts(ch, D.solar, { upto: tr });
    areaS(ch, real, C.sol, 0.45);
    fillBetween(ch, D.solarFc, D.solar, tr, C.r, 0.55, 6);
    lines(qpts(ch, D.solarFc, { upto: tr }), C.sol, 2.5, [9, 7], 0.8);
    lines(real, C.sol, 3);
    if (ann > 0 && tr >= 14) {
      const x = ch.X(14), y = ch.Y(D.chk.solar14), yf = ch.Y(D.chk.solarFc14);
      dot(x, yf, 6, C.sol);
      txt(nf(D.chk.solarFc14 / 1000, 1) + ' GW prévus', x + 16, yf - 8, { size: big ? 24 : 20, w: 600, col: C.sol, alpha: ann, knock: true });
      leader(x, y, ch.X(19.2), ch.Y(big ? 6500 : 6000), C.r, ann);
      pill(nf(D.chk.solar14 / 1000, 1) + ' GW à 14 h', ch.X(19.2), ch.Y(big ? 6500 : 6000), C.r, { size: big ? 30 : 24, align: 'left', alpha: ann });
    }
    ctx.restore(); return ch;
  }
  function gapPanel(box, tr, a, ann) {
    const ch = chart(box, 0, 24, -2000, 12000);
    ctx.save(); ctx.globalAlpha *= a;
    grid2(ch, [0, 5000, 10000], (v) => nf(v / 1000) + ' GW', [0, 3, 6, 9, 12, 15, 18, 21, 24], null, { vlines: 1 });
    panelTitle(box, [['Écart total', C.txt], ['consommation', C.r, 400], ['+ solaire', C.sol, 400], ['- - autres jours (médiane)', C.sec, 400]]);
    const cons = D.gapCons.map((v) => Math.max(0, v ?? 0));
    const stack = cons.map((v, q) => v + Math.max(0, D.gapSolar[q] ?? 0));
    fillBetween(ch, cons, cons.map(() => 0), tr, C.r, 0.6, 0, (p, q) => p >= q);
    fillBetween(ch, stack, cons, tr, C.sol, 0.65, 0, (p, q) => p > q);
    lines(qpts(ch, D.gapOthersMedianAbs, { upto: tr }), C.sec, 2.5, [8, 7]);
    lines(qpts(ch, D.gap, { upto: tr }), C.txt, 2.5);
    if (ann > 0 && tr >= 14) {
      const x = ch.X(14), y = ch.Y(D.chk.gap14);
      leader(x, y, ch.X(18.6), ch.Y(9500), C.txt, ann);
      pill('≈ ' + g1(V.b3.total) + ' GW à 14 h', ch.X(18.6), ch.Y(9500), C.txt, { size: 26, align: 'left', alpha: ann });
    }
    ctx.restore(); return ch;
  }
  function drawStack(S, phase) {
    const u = phase === 1 ? 1 : ease(P(S.lt, 0, 0.9));
    const Lp = stackBoxes(Math.max(1, phase - 1)), Ln = stackBoxes(phase);
    const boxes = Ln.map((b, i) => (i < phase - 1 ? lerpBox(Lp[i], b, u) : b));
    const na = phase === 1 ? 1 : ease(P(S.lt, 0.45, 1.1));
    const tr = (i) => (i === phase - 1 ? lerp(0, 24, PR(S, phase === 1 ? 0.15 : 0.6, BEND(S))) : 24);
    const al = (i) => (i === phase - 1 ? na : 1);
    const ann = [ON(S, phase === 1 ? S.at('jusqu') : -1), phase >= 2 ? ON(S, phase === 2 ? S.at('5,8') : -1) : 0, phase === 3 ? ON(S, S.at('atteint')) : 0];
    const chs = [consPanel(boxes[0], tr(0), al(0), ann[0])];
    if (phase >= 2) chs.push(solarPanel(boxes[1], tr(1), al(1), ann[1]));
    if (phase >= 3) chs.push(gapPanel(boxes[2], tr(2), al(2), ann[2]));
    const lastB = boxes[boxes.length - 1], lc = chs[chs.length - 1];
    for (const v of [0, 3, 6, 9, 12, 15, 18, 21, 24]) txt(hh(v), lc.X(v), lastB.y + lastB.h + 30, { size: 20, col: C.dis, align: 'center', tick: true });
    if (phase === 3) { const x = lc.X(14), a = ON(S, S.at('À 14')); line([[x, boxes[0].y], [x, lastB.y + lastB.h]], C.y, 1.5, [6, 6], a * 0.8); txt('14 h', x, boxes[0].y - 12, { size: 21, w: 700, col: C.y, align: 'center', alpha: a, knock: true }); }
    const b3 = V.b3, rows = [];
    if (phase < 3) {
      rows.push({ t: phase === 1 ? S.at('jusqu') : -1, lab: 'consommation, à 16 h', val: '+ ' + nf(Math.round(D.chk.consGap16 / 100) * 100) + ' MW', col: C.r, note: 'au-dessus de la prévision de la veille' });
      if (phase === 2) rows.push({ t: S.at('5,8'), lab: 'solaire, à 14 h', val: nf(D.chk.solar14 / 1000, 1) + ' GW', col: C.r, note: 'au lieu des ' + nf(D.chk.solarFc14 / 1000, 1) + ' GW prévus', hl: 1 });
    } else {
      rows.push({ t: 0.2, lab: 'consommation au-dessus de la prévision', val: '+ ' + g1(b3.cons) + ' GW', col: C.r, vs: 36 });
      rows.push({ t: 0.5, lab: 'solaire : produit en moins', val: '+ ' + g1(b3.solar) + ' GW', col: C.sol, vs: 36 });
      rows.push({ t: 0.8, lab: 'éolien : produit en plus', val: '− ' + g1(b3.wind) + ' GW', col: C.wind, vs: 36, nosep: 1 });
      rows.push({ t: S.at('atteint'), lab: 'écart total aux prévisions', val: '≈ ' + g1(b3.total) + ' GW', vs: 46, sep: ON(S, S.at('atteint')), hl: 1, col: C.txt });
      rows.push({ t: S.at('cinq'), lab: 'comparé aux autres jours', val: '× ' + nf(Math.round(D.chk.times)), col: C.y, vs: 50, note: 'écart moyen 8–18 h, médiane 1er–12 déc.' });
    }
    kpi(S, phase < 3 ? 'ÉCART AUX PRÉVISIONS DE LA VEILLE' : 'À 14 H, ÉCART AUX PRÉVISIONS', rows, { headA: 1 });
  }

  // ---------- 4. w1: two maps (clouds, temperature) + KPI column
  function drawW1(S) {
    const cl = { x: 560, y: 180, w: 630, h: 580 }, tm = { x: 1200, y: 180, w: 630, h: 580 };
    const a = ON(S, 0.1, 0.6), b = ON(S, S.at('un après-midi'), 0.7);
    const p1 = drawFrance(cl, a, '#c9d6e3'), p2 = drawFrance(tm, b, C.wind);
    txt('Ciel couvert, prévu la veille → le jour même', cl.x + cl.w / 2, 150, { size: 22, w: 600, col: C.sec, align: 'center', alpha: a });
    txt('(CEPMMT, 11–16 h)', cl.x + cl.w / 2, 176, { size: 19, col: C.dis, align: 'center', alpha: a });
    txt('Température l\'après-midi, veille → jour même', tm.x + tm.w / 2, 150, { size: 22, w: 600, col: C.sec, align: 'center', alpha: b });
    txt('(CEPMMT, 14–15 h)', tm.x + tm.w / 2, 176, { size: 19, col: C.dis, align: 'center', alpha: b });
    const t0 = Math.max(0.4, S.at('ciel')) - 1.2;
    Object.keys(D.cities).forEach((c, i) => {
      const [x, y] = p1(...D.cities[c]); const [v0, v1] = D.reprise.clouds[c];
      const m = PR(S, t0 + i * 0.15, t0 + 1.6 + i * 0.15); const v = lerp(v0, v1, m); const r = 25;
      ctx.save(); ctx.globalAlpha *= a; dot(x, y, r + 3, '#0c131a'); dot(x, y, r, '#22303e');
      ctx.fillStyle = '#dfe8f1'; ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * v / 100); ctx.closePath(); ctx.fill(); ctx.restore();
      const off = { Montpellier: [-r - 6, 30, 'right'], Marseille: [r + 6, 30, 'left'], Toulouse: [-r - 6, 6, 'right'], Lyon: [r + 8, 6, 'left'], Strasbourg: [0, -r - 10, 'center'], Lille: [r + 8, 6, 'left'] }[c] || [0, r + 24, 'center'];
      txt(`${v0} → ${v1} %`, x + off[0], y + off[1], { size: 19, w: 600, col: C.txt, align: off[2], alpha: a, tick: true, knock: true });
    });
    const temps = { Paris: ['− 1,9 °C', '2,8 → 0,9 °C'], Nantes: ['− 2,2 °C', ''], Bordeaux: ['− 2,2 °C', ''] };
    Object.keys(D.cities).forEach((c, i) => {
      const [x, y] = p2(...D.cities[c]);
      if (!temps[c]) { ctx.save(); ctx.globalAlpha *= b * 0.6; dot(x, y, 5, C.dis); ctx.restore(); return; }
      const k = ON(S, S.at('un après-midi') + 0.3 + i * 0.25, 0.6);
      ctx.save(); ctx.globalAlpha *= k; dot(x, y, 22, rgba(C.wind, 0.25)); dot(x, y, 10, C.wind, 18); ctx.restore();
      const al = c === 'Bordeaux' ? 'left' : c === 'Nantes' ? 'right' : 'left'; const dx = al === 'left' ? 30 : -30;
      txt(temps[c][0], x + dx, y + 10, { size: c === 'Paris' ? 34 : 28, w: 700, col: C.wind, align: al, alpha: k, knock: true });
      if (temps[c][1]) txt(temps[c][1], x + dx, y + 44, { size: 22, w: 600, col: C.sec, align: al, alpha: k, knock: true });
    });
    txt('moyenne des 9 villes : − 0,7 °C (CEPMMT)', tm.x + tm.w / 2, tm.y + tm.h + 8, { size: 21, col: C.sec, align: 'center', alpha: ON(S, S.at('que la veille')) });
    kpi(S, 'PRÉVU LA VEILLE → PRÉVU LE JOUR MÊME', [
      { t: S.at('CEPMMT'), lab: 'ciel couvert, CEPMMT (9 villes)', val: nf(D.reprise.cloudsMean.ecmwf[0], 1) + ' → ' + nf(D.reprise.cloudsMean.ecmwf[1], 1) + ' %', vs: 38 },
      { t: S.at('Météo-France'), lab: 'ciel couvert, Météo-France', val: nf(D.reprise.cloudsMean.meteofrance[0], 1) + ' → ' + nf(D.reprise.cloudsMean.meteofrance[1], 1) + ' %', vs: 38 },
      { t: S.at('plus froid'), lab: 'Paris, l\'après-midi', val: nf(D.reprise.tempParis[0], 1) + ' → ' + nf(D.reprise.tempParis[1], 1) + ' °C', col: C.wind, vs: 38 },
      { t: S.dur * 0.7, lab: 'RTE : en hiver, par degré en moins', val: '≈ + ' + nf(V.reprise.mwPerDegree) + ' MW', col: C.r, vs: 38, note: 'de consommation (Bilan électrique 2020)' },
      { t: S.dur * 0.82, lab: 'après la nuit tombée, l\'écart reste', val: nf(Math.floor(Math.min(...V.consGapEvening) / 1000)) + ' GW', col: C.y, vs: 38, note: 'la météo n\'explique pas tout', hl: 1 },
    ], { y: 150 });
  }

  // ---------- w2: errors add up (illustrative)
  function drawW2(S) {
    const rows = [
      { y: 170, lab: 'Un jour ordinaire', sub: 'les erreurs se compensent en partie', dirs: [1, -1, 0.8, -1, -0.6, 1, -0.8, 0.9], tot: 'au total : un petit écart', col: C.g },
      { y: 470, lab: 'Le 7 décembre', sub: 'mêmes modèles météo, même sens', dirs: [1, 1, 1, 1, 1, 1, 1, 1], tot: 'elles s\'additionnent', col: C.r },
    ];
    const t0 = 0.4, per = (BEND(S) - t0) / 18, L = 95, X0 = 760;
    rows.forEach((r, ri) => {
      ctx.save(); rrect(80, r.y - 20, 1760, 270, 10, '#111a23'); ctx.fillStyle = r.col; ctx.fillRect(80, r.y - 20, 5, 270); ctx.restore();
      txt(r.lab, 120, r.y + 60, { size: 38, w: 700, col: C.txt });
      txt(r.sub, 120, r.y + 102, { size: 24, col: C.sec });
      line([[X0, r.y - 4], [X0, r.y + 228]], C.axis, 2);
      let x = X0;
      r.dirs.forEach((d, i) => {
        const t = t0 + (ri * 9 + i) * per; const u = ease(P(S.lt, t, t + per * 1.2));
        const y = r.y + 10 + i * 20;
        if (u) arrow(x, y, x + d * L * u, y, d > 0 ? C.wind : C.sol, 7, 18);
        x += d * L;
      });
      const tt = t0 + (ri * 9 + 8) * per; const u = ease(P(S.lt, tt, tt + per * 1.5));
      if (u) {
        const end = X0 + r.dirs.reduce((p, q) => p + q, 0) * L, yy = r.y + 10 + 8 * 20 + 30;
        arrow(X0, yy, lerp(X0, end, u), yy, r.col, ri ? 14 : 9, ri ? 32 : 22);
        pill(r.tot, Math.max(end, X0 + 140) + 34, yy, r.col, { size: 28, align: 'left', alpha: u });
      }
    });
    legend(120, 790, [['chaque flèche : l\'erreur de prévision d\'un acteur de marché', C.wind]], { size: 21 });
  }

  // ---------- w3: RTE intraday forecast
  function drawW3(S) {
    const ch = chart(CH, 0, 24, 40000, 88000);
    grid2(ch, [40000, 50000, 60000, 70000, 80000], (v) => nf(v / 1000) + ' GW', [0, 3, 6, 9, 12, 15, 18, 21, 24], hh, { vlines: 1 });
    const tr = lerp(0, 24, PR(S, 0.15, BEND(S)));
    const real = qpts(ch, D.cons, { upto: tr });
    areaS(ch, real, C.txt, 0.08);
    fillBetween(ch, D.cons, D.consFc, tr, C.r, 0.32, 9);
    fillBetween(ch, D.cons, V.consFcJ, tr, C.g, 0.35, 9);
    lines(qpts(ch, D.consFc, { upto: tr }), C.sec, 2.5, [9, 7]);
    lines(qpts(ch, V.consFcJ, { upto: tr }), C.g, 3, [3, 6]);
    lines(real, C.txt, 3);
    legend(ch.box.x + 24, ch.box.y + 22, [['réalisée', C.txt], ['prévue la veille', C.sec, [9, 7]], ['prévue le jour même (RTE)', C.g, [3, 6]]]);
    const a = tr >= 15 ? ON(S, S.at('environ 2')) : 0;
    if (a) {
      const x = ch.X(15), y1 = ch.Y(D.cons[60]), y0 = ch.Y(V.consFcJ[60]);
      line([[x, y0], [x, y1]], C.g, 5, null, a);
      leader(x, (y0 + y1) / 2, ch.X(11), ch.Y(52000), C.g, a, 0);
      pill('≈ ' + nf(Math.round(V.errJ15 / 1000)) + ' GW à 15 h', ch.X(11), ch.Y(52000), C.g, { size: 30, align: 'right', alpha: a });
    }
    kpi(S, 'ERREUR DE PRÉVISION, CONSOMMATION', [
      { t: 0.4, lab: 'prévision de la veille, à 16 h', val: '+ ' + nf(Math.round(D.chk.consGap16 / 100) * 100) + ' MW', col: C.r },
      { t: S.at('environ 2'), lab: 'prévision du jour même (RTE), à 15 h', val: '≈ ' + nf(Math.round(V.errJ15 / 1000)) + ' GW', col: C.g, hl: 1 },
      { t: S.at('environ 2') + 0.7, lab: 'prévision du jour même, au plus', val: nf(V.errJmax / 1000, 1) + ' GW', col: C.g },
      { t: S.at('l\'information'), lab: 'l\'information existait', val: 'dès le matin', col: C.y, vs: 38 },
    ]);
  }

  // ---------- 5. m1/m2: 5 Jan vs 7 Dec
  function drawM(S, phase) {
    const pans = [
      ['5 janvier 2026', V.jan.gap, V.jan.ech, C.g, [['ÉCHANGES, 13–15 H', 'exporte 1,6 à 2,9 GW', C.g], ['AU-DESSUS DE 1 000 €/MWh', '1 h 45', C.gas]], 13.5, '≈ 5 GW'],
      ['7 décembre 2026', D.gapCons, V.ech[D.day], C.r, [['ÉCHANGES, L\'APRÈS-MIDI', 'importe 0,8 à 1,6 GW', C.r], ['AU-DESSUS DE 1 000 €/MWh', '7 h 15', C.r]], 16, '+ 7,2 GW'],
    ];
    legend(160, 160, [['écart de consommation à la prévision de la veille', C.r], ['échanges (import au-dessus de 0)', C.hyd]]);
    pans.forEach(([t, gap, ech, col, tiles, ph, pv], i) => {
      const box = { x: 170 + i * 880, y: 250, w: 760, h: 360 };
      const ch = chart(box, 6, 22, -4000, 10000);
      const act = phase === i + 1;
      const al = act ? 1 : phase === 1 ? 0.22 : 0.5;
      const tr = act ? lerp(6, 22, PR(S, 0.2, BEND(S) * 0.8)) : 22;
      ctx.save(); ctx.globalAlpha *= al;
      grid2(ch, [-4000, 0, 4000, 8000], (v) => (v > 0 ? '+ ' : v < 0 ? '− ' : '') + nf(Math.abs(v) / 1000) + ' GW', [6, 10, 14, 18, 22], hh, { vlines: 1 });
      txt(t, box.x, box.y - 22, { size: 34, w: 700, col: C.txt, tick: true });
      const gs = qpts(ch, gap.map((v) => (v == null ? null : Math.max(0, v))), { upto: tr, from: 6, to: 22 });
      areaS(ch, gs, C.r, 0.55, ch.Y(0), 0.1);
      lines(qpts(ch, gap, { upto: tr, from: 6, to: 22 }), C.r, 2.5);
      const es = qpts(ch, ech, { upto: tr, from: 6, to: 22 });
      lines(es, C.hyd, 3.5);
      line([[box.x, ch.Y(0)], [box.x + box.w, ch.Y(0)]], C.sec, 1.2);
      const pa = act ? ON(S, BEND(S) * 0.55) : 1;
      if (tr >= ph) { const x = ch.X(ph), y = ch.Y(valAt(gap, ph)); leader(x, y, x - 40, ch.Y(9300), C.r, pa, 6); pill(pv, x - 40, ch.Y(9300), C.r, { size: 24, align: 'right', alpha: pa }); }
      ctx.restore();
      tiles.forEach(([h, v, c], j) => {
        const k = act ? ON(S, j ? S.at(i ? 'plus de marge' : 'que 1 h') : S.at(i ? 'importait' : 'exportait')) : phase === 2 ? 0.5 : 0;
        if (!k) return; const x = box.x + j * 390, y = 690;
        ctx.save(); ctx.globalAlpha *= k; rrect(x, y, 370, 112, 8, '#121a23'); ctx.fillStyle = c; ctx.fillRect(x, y, 5, 112); ctx.restore();
        txt(h, x + 24, y + 36, { size: 18, w: 600, col: C.dis, alpha: k, ls: 1.2 });
        txt(v, x + 24, y + 86, { size: fit(v, 40, 700, 330), w: 700, col: c, alpha: k });
      });
    });
  }

  // ---------- 6. c1 / e1: ring of the 4.3 GW shortfall; c2: merit order
  const RING = { x: 1230, y: 455, r: 235, t: 62 };
  function ringArc(a0, a1, col, ring = RING, alpha = 1) {
    ctx.save(); ctx.globalAlpha *= alpha; ctx.beginPath(); ctx.arc(ring.x, ring.y, ring.r, a0, a1); ctx.arc(ring.x, ring.y, ring.r - ring.t, a1, a0, true); ctx.closePath(); ctx.fillStyle = col; ctx.fill(); ctx.restore();
  }
  function drawRing(S, split, ring = RING, scale = 1) {
    const R = V.reprise, tot = R.imbalanceMW; const A0 = -Math.PI / 2;
    ctx.save(); ctx.beginPath(); ctx.arc(ring.x, ring.y, ring.r, 0, 7); ctx.arc(ring.x, ring.y, ring.r - ring.t, 7, 0, true); ctx.fillStyle = '#16212c'; ctx.fill(); ctx.restore();
    const fill = split ? 1 : PR(S, 0.2, BEND(S) * 0.6);
    if (!split) ringArc(A0, A0 + 2 * Math.PI * fill, C.r, ring);
    else {
      const parts = [[R.afrrImportMW, C.y], [R.emergency1515MW, C.hyd], [tot - R.afrrImportMW - R.emergency1515MW, '#5b6f86']];
      let a = A0; const m = split === true ? 1 : split;
      ringArc(A0, A0 + 2 * Math.PI, C.r, ring, 1 - m);
      parts.forEach(([v, c]) => { const da = 2 * Math.PI * v / tot; ringArc(a + 0.012, a + da - 0.012, c, ring, m); a += da; });
    }
    txt('≈ ' + nf(tot / 1000, 1) + ' GW', ring.x, ring.y + 8 * scale, { size: 72 * scale, w: 700, col: C.r, align: 'center', base: 'middle', alpha: split ? 1 : ON(S, 0.3) });
  }
  function drawC1(S) {
    drawRing(S, false);
    txt('manque à couvrir par RTE', RING.x, RING.y + 70, { size: 24, col: C.sec, align: 'center', alpha: ON(S, 0.5) });
    const a = ON(S, S.at('garant'));
    pill('RTE, garant de l\'équilibre en temps réel', RING.x, RING.y + RING.r + 52, C.txt, { size: 24, alpha: a });
    kpi(S, 'QUART D\'HEURE DE 15 H 15', [
      { t: S.at('4,3'), lab: 'déséquilibre du système', val: '≈ ' + nf(V.reprise.imbalanceMW) + ' MW', col: C.r, note: 'en manque', hl: 1 },
      { t: S.at('4,3') + 0.6, lab: 'sur le quart d\'heure', val: '≈ 1 072 MWh', col: C.r, note: 'à trouver en temps réel' },
      { t: S.at('garant'), lab: 'prix des écarts à ce moment', val: nf(D.chk.imb1515) + ' €/MWh', col: C.r, note: 'prix provisoire' },
    ]);
  }
  const MO = [
    { n: 'nucléaire', w: 46, h: 1.0, c: C.nuc }, { n: 'hydraulique', w: 12, h: 1.9, c: C.hyd },
    { n: 'gaz', w: 10, h: 3.0, c: C.gas }, { n: 'charbon', w: 3.2, h: 4.0, c: C.orange }, { n: 'fioul', w: 3.2, h: 5.0, c: C.r },
    { n: 'réserves et étranger', w: 9, h: 6.4, c: '#5b6f86' },
  ];
  const MOW = MO.reduce((a, b) => a + b.w, 0);
  function drawC2(S) {
    const bx = 660, by = 730, bw = 1140, bh = 520; const kx = bw / MOW, ky = bh / 7;
    line([[bx, by], [bx + bw + 20, by]], C.axis, 2); line([[bx, by], [bx, by - bh - 10]], C.axis, 2);
    txt('moyens de production disponibles, du moins cher au plus cher →', bx, by + 36, { size: 21, col: C.sec, tick: true });
    txt('coût ↑', bx - 12, by - bh, { size: 20, col: C.sec, align: 'right', tick: true });
    txt('schéma illustratif : chaque bloc, des centrales classées par coût', bx + 20, by - bh + 20, { size: 20, col: C.dis, tick: true });
    const xlim = bx + bw * PR(S, 0.15, Math.max(1.8, S.dur * 0.35));
    const strike = ON(S, S.at('853'), 0.7), shift = ON(S, S.at('RTE puise'), 1.2), nb = ON(S, S.at('appelle'), 0.7);
    let x = bx; const xs = [];
    MO.forEach((b, i) => {
      const w = b.w * kx, h = b.h * ky; xs.push(x);
      if (x < xlim) {
        const ww = Math.min(w, xlim - x);
        const col = i === 5 && shift ? C.r : b.c;
        ctx.save(); ctx.fillStyle = vgrad(by - h, by, col, 0.95, 0.35); ctx.fillRect(x + 1, by - h, ww - 2, h); ctx.restore();
        line([[x + 1, by - h], [x + ww - 1, by - h]], col, 3);
        const la = ease(P(xlim, x + w * 0.3, x + w * 0.7));
        if (i <= 2) txt(b.n, x + w / 2, by - h - 14, { size: 24, w: 600, col: C.txt, align: 'center', alpha: la });
        else if (i <= 4) { ctx.save(); ctx.translate(x + w / 2, by - 14); ctx.rotate(-Math.PI / 2); txt(b.n, 0, 0, { size: 20, w: 700, col: C.bg, base: 'middle', alpha: la }); ctx.restore(); }
        else txt(b.n, x + w / 2, by - h - 14, { size: 22, w: 600, col: shift ? C.r : C.txt, align: 'center', alpha: la });
        if (i === 2 && strike) {
          const sw = 0.853 * kx * 2; const sx = x + w - sw;
          ctx.save(); ctx.globalAlpha = strike; ctx.fillStyle = '#2a3440'; ctx.fillRect(sx, by - h, sw - 2, h);
          ctx.strokeStyle = C.r; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(sx, by - h); ctx.lineTo(sx + sw - 2, by); ctx.moveTo(sx + sw - 2, by - h); ctx.lineTo(sx, by); ctx.stroke(); ctx.restore();
          leader(sx + sw / 2, by - h - 4, sx - 30, by - h - 120, C.r, strike, 0);
          pill('853 MW de gaz en grève', sx - 30, by - h - 120, C.r, { size: 26, align: 'right', alpha: strike });
        }
      }
      x += w;
    });
    const tb = ON(S, S.at('tournent'), 0.6);
    if (tb) { const x0 = xs[3], x1 = xs[5], yb = by - 5 * ky - 22; line([[x0 + 2, yb + 10], [x0 + 2, yb], [x1 - 2, yb], [x1 - 2, yb + 10]], C.orange, 2.5, null, tb); pill('en service depuis le matin', x1 + 0, yb - 40, C.orange, { size: 22, align: 'right', alpha: tb }); }
    const d0 = MO[0].w + MO[1].w + MO[2].w + MO[3].w + MO[4].w - 0.4;
    const da = ON(S, S.dur * 0.3, 0.8); const xd = bx + (d0 + 4.3 * shift) * kx;
    line([[xd, by + 8], [xd, by - bh - 6]], C.y, 3, [10, 8], da);
    txt('demande à couvrir', xd - 10, by + 36, { size: 21, w: 600, col: C.y, alpha: da, align: 'right' });
    if (shift) { const yy = by - bh - 26; arrow(bx + d0 * kx, yy, xd, yy, C.r, 3, 12, shift); txt('+ 4,3 GW', bx + d0 * kx - 12, yy, { size: 28, w: 700, col: C.r, alpha: shift, align: 'right', base: 'middle' }); }
    if (nb) pill('appel aux voisins', xs[5] + MO[5].w * kx / 2, by - 6.4 * ky / 2, C.hyd, { size: 20, alpha: nb, tc: C.txt });
    kpi(S, 'MOYENS LES PLUS CHERS, 7 DÉCEMBRE', [
      { t: S.at('Fioul'), lab: 'fioul, en service dès 8 h', val: '≈ ' + nf(V.fioulMax / 1000, 1) + ' GW', col: C.orange },
      { t: S.at('charbon'), lab: 'charbon', val: 'en service', col: C.orange, note: 'depuis le matin' },
      { t: S.at('853'), lab: 'gaz en grève (Engie, Fos-sur-Mer)', val: '853 MW', col: C.r, note: 'Combigolfe 425 MW + Cycofos 428 MW', hl: 1 },
      { t: S.at('RTE puise'), lab: 'reste à couvrir à 15 h 15', val: '≈ 4,3 GW', col: C.r },
    ]);
  }
  function drawE1(S) {
    const m = ease(P(S.lt, 0.2, 1.2));
    drawRing(S, Math.max(m, 1e-3));
    const R = V.reprise, tot = R.imbalanceMW, A0 = -Math.PI / 2;
    const ang = (v) => A0 + 2 * Math.PI * v / tot;
    const lab = (a, c, l1, l2, t, al) => {
      const k = ON(S, t); if (!k) return; const r = RING.r + 16;
      const x0 = RING.x + Math.cos(a) * r, y0 = RING.y + Math.sin(a) * r;
      const x1 = RING.x + Math.cos(a) * (r + 60) + (al === 'left' ? 30 : -30), y1 = RING.y + Math.sin(a) * (r + 60);
      leader(x0, y0, x1, y1, c, k, 5);
      const tx = x1 + (al === 'left' ? 10 : -10);
      txt(l1, tx, y1 - 4, { size: 26, w: 700, col: c, align: al, alpha: k, knock: true });
      txt(l2, tx, y1 + 28, { size: 22, col: C.sec, align: al, alpha: k, knock: true });
    };
    lab(ang(R.afrrImportMW / 2), C.y, 'réserve secondaire importée', 'PICASSO · ≈ ' + nf(R.afrrImportMW / 1000, 2) + ' GW', S.at('réserve'), 'left');
    lab(ang(R.afrrImportMW + R.emergency1515MW / 2), C.hyd, 'secours des voisins', '≈ ' + nf(R.emergency1515MW / 1000) + ' GW', S.at('secours'), 'left');
    lab(ang(R.afrrImportMW + R.emergency1515MW + (tot - R.afrrImportMW - R.emergency1515MW) / 2), '#8fa3b8', 'moyens français', 'réserves, ajustements', 0.6, 'right');
    const k = ON(S, S.at('Plus de'));
    txt('plus de la moitié', RING.x, RING.y + 66, { size: 26, w: 700, col: C.txt, align: 'center', alpha: k });
    txt('vient de l\'étranger', RING.x, RING.y + 98, { size: 24, col: C.sec, align: 'center', alpha: k });
    ctx.save(); ctx.globalAlpha *= k; ctx.strokeStyle = C.txt; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(RING.x, RING.y, RING.r + 10, A0, ang(R.afrrImportMW + R.emergency1515MW)); ctx.stroke(); ctx.restore();
    kpi(S, 'RÉSERVES ET SECOURS, 15 H 15', [
      { t: 0.3, lab: 'réserve secondaire activée', val: nf(D.reprise.afrrMW) + ' MW', col: C.y },
      { t: S.at('réserve'), lab: 'dont importée par PICASSO', val: nf(R.afrrImportMW) + ' MW', col: C.y, hl: 1 },
      { t: S.at('secours'), lab: 'secours des voisins, à 15 h 15', val: '≈ ' + nf(R.emergency1515MW) + ' MW', col: C.hyd, note: 'jusqu\'à ≈ ' + nf(D.reprise.emergencyMW) + ' MW vers 17 h' },
    ]);
  }

  // ---------- 7. p2: aFRR price (log), f1: average of activated energies
  function drawP2(S) {
    const ch = chart(CH, 8, 18, 100, 22000, { log: true });
    grid2(ch, [100, 200, 500, 1000, 2000, 5000, 15000], (v) => nf(v), [8, 10, 12, 14, 16, 18], hh, { unit: '€/MWh', vlines: 1 });
    const a0 = ON(S, 0.2, 0.6);
    ctx.save(); ctx.globalAlpha = a0 * 0.22; ctx.fillStyle = C.g; ctx.fillRect(ch.box.x, ch.Y(270), ch.box.w, ch.Y(160) - ch.Y(270)); ctx.restore();
    txt('d\'ordinaire ≈ 200 €/MWh', ch.box.x + 16, ch.Y(160) + 26, { size: 22, w: 600, col: C.g, alpha: ON(S, S.at('d\'ordinaire')) });
    line([[ch.box.x, ch.Y(15000)], [ch.box.x + ch.box.w, ch.Y(15000)]], C.r, 2, [10, 8], a0);
    txt('15 000 €/MWh : maximum autorisé', ch.box.x + 16, ch.Y(15000) - 14, { size: 22, w: 600, col: C.r, alpha: a0 });
    const tr = lerp(8, 18, PR(S, 0.15, BEND(S)));
    const segs = qpts(ch, D.afrr, { step: true, upto: tr, from: 8, to: 18 });
    areaS(ch, segs, C.y, 0.4); lines(segs, C.y, 3);
    legend(ch.box.x + 460, ch.Y(15000) - 22, [['prix de l\'énergie de réserve secondaire, France', C.y]], { size: 20 });
    const b = tr > 15.4 ? ON(S, S.at('monte')) : 0;
    if (b) { const x = ch.X(15.375), y = ch.Y(D.chk.afrr1515); leader(x, y, x - 60, ch.Y(3000), C.r, b, 8); pill(nf(D.chk.afrr1515) + ' €/MWh à 15 h 15', x - 60, ch.Y(3000), C.r, { size: 30, align: 'right', alpha: b }); }
    kpi(S, 'RÉSERVE SECONDAIRE, PRIX DE L\'ÉNERGIE', [
      { t: S.at('d\'ordinaire'), lab: 'médiane, 1er–12 décembre', val: nf(D.chk.afrrDecMedian) + ' €/MWh', col: C.g },
      { t: S.at('monte'), lab: '7 décembre, 15 h 15', val: nf(D.chk.afrr1515) + ' €/MWh', col: C.r, hl: 1 },
      { t: S.at('maximum'), lab: 'maximum autorisé des offres', val: '15 000 €/MWh' },
    ]);
  }
  function drawF1(S) {
    const ax = { x: 660, w: 1120, y: 470 }; const X = (v) => ax.x + v / 15000 * ax.w;
    const a = ON(S, 0.1, 0.6);
    line([[ax.x, ax.y], [ax.x + ax.w, ax.y]], C.axis, 2, null, a);
    for (const v of [0, 10000, 15000]) { line([[X(v), ax.y], [X(v), ax.y + 10]], C.dis, 2, null, a); txt(nf(v) + (v === 15000 ? ' €/MWh' : ''), X(v), ax.y + 36, { size: 20, col: C.dis, align: v === 15000 ? 'right' : 'center', alpha: a, tick: true }); }
    const bub = [[14458.14, 363, C.y, 'réserve secondaire · 363 MWh', 'right', 0.3], [857, 273, C.orange, 'reconstitution des marges · 273 MWh', 'left', 0.8]];
    for (const [v, mwh, c, s, al, t] of bub) {
      const k = ON(S, t, 0.7); const r = 4.2 * Math.sqrt(mwh) * k; if (!k) continue;
      ctx.save(); ctx.fillStyle = rgba(c, 0.55); ctx.strokeStyle = c; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(X(v), ax.y - r, r, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore();
      txt(s, al === 'right' ? ax.x + ax.w + 40 : ax.x - 20, ax.y - 2 * 4.2 * Math.sqrt(mwh) - 18, { size: 22, w: 600, col: c, align: al, alpha: k });
    }
    const uk = ON(S, 1.4, 0.7);
    ctx.save(); ctx.globalAlpha *= uk; ctx.setLineDash([6, 6]); ctx.strokeStyle = C.dis; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(960, 190, 620, 76, 10); ctx.stroke(); ctx.restore();
    txt('également activés, sans prix publié ici :', 984, 222, { size: 20, col: C.dis, alpha: uk });
    txt('secours des voisins · offres manuelles (petit volume)', 984, 252, { size: 22, w: 600, col: C.sec, alpha: uk });
    const m = ease(P(S.lt, S.at('d\'où') - 0.6, S.at('d\'où') + 0.4));
    if (m) {
      const xv = lerp(X(15000 / 2), X(D.chk.imb1515), m);
      line([[xv, ax.y - 120], [xv, ax.y + 150]], C.r, 3, null, m);
      dot(xv, ax.y, 9, C.r, 16);
      pill(nf(D.chk.imb1515) + ' €/MWh · prix des écarts, acteurs en manque', xv - 14, ax.y + 150, C.r, { size: 26, align: 'left', alpha: m });
    }
    const n = ON(S, S.at('Les acteurs'));
    if (n) { const xl = X(D.chk.imbLong1515); line([[xl, ax.y], [xl, ax.y + 230]], C.y, 3, [6, 5], n); dot(xl, ax.y, 7, C.y); pill(nf(D.chk.imbLong1515) + ' €/MWh · reçus par les acteurs en excédent', xl - 14, ax.y + 230, C.y, { size: 26, align: 'left', alpha: n }); }
    kpi(S, 'ÉNERGIES ACTIVÉES PAR RTE, 15 H 15', [
      { t: 0.3, lab: 'réserve secondaire (363 MWh)', val: nf(D.chk.afrr1515) + ' €/MWh', col: C.y, vs: 36 },
      { t: 0.8, lab: 'reconstitution des marges (273 MWh)', val: '857 €/MWh', col: C.orange, vs: 36 },
      { t: 1.4, lab: 'secours des voisins', val: 'prix non publié', col: C.dis, vs: 32 },
      { t: S.at('d\'où'), lab: 'moyenne : prix des écarts, en manque', val: nf(D.chk.imb1515) + ' €/MWh', col: C.r, vs: 40, hl: 1, sep: ON(S, S.at('d\'où')) },
      { t: S.at('Les acteurs'), lab: 'acteurs en excédent : reçoivent', val: nf(D.chk.imbLong1515) + ' €/MWh', col: C.y, vs: 40 },
    ], { y: 150 });
  }

  // ---------- 8. q1: frequency curve + synced dial
  const DIAL = { x: 1520, y: 450, r: 235, v0: 49.0, v1: 50.2 };
  const dAng = (v) => (150 + 240 * (v - DIAL.v0) / (DIAL.v1 - DIAL.v0)) * Math.PI / 180;
  function drawQ(S) {
    const box = { x: 160, y: 190, w: 1020, h: 520 };
    const ch = chart(box, 0, 18000, 49.85, 50.1);
    grid2(ch, [49.85, 49.9, 49.95, 50, 50.05, 50.1], (v) => nf(v, 2) + ' Hz', [0, 3600, 7200, 10800, 14400, 18000], (s) => hh(12 + s / 3600), { vlines: 1 });
    ctx.save(); ctx.fillStyle = rgba(C.g, 0.12); ctx.fillRect(box.x, ch.Y(50.05), box.w, ch.Y(49.95) - ch.Y(50.05)); ctx.restore();
    txt('plage normale 49,95–50,05 Hz', box.x + 14, ch.Y(50.05) - 10, { size: 20, w: 600, col: C.g, tick: true });
    txt('50 Hz : production = consommation', box.x + box.w - 10, ch.Y(50.0) - 10, { size: 22, w: 600, col: C.txt, align: 'right', alpha: 1 - ON(S, S.at('49,889') - 0.5, 0.5) });
    const [r0, r1] = D.freqLongest;
    const cur = lerp(0, 18000, PR(S, 0.2, BEND(S)));
    const ra = ON(S, S.at('27'), 0.7);
    if (cur > r0) {
      ctx.save(); ctx.fillStyle = vgrad(box.y, box.y + box.h, C.r, 0.32 * Math.max(ra, 0.4), 0.06); ctx.fillRect(ch.X(r0), box.y, ch.X(Math.min(cur, r1)) - ch.X(r0), box.h); ctx.restore();
      pill('27 min sous 49,95 Hz', ch.X((r0 + r1) / 2), box.y + 26, C.r, { size: 22, alpha: ra });
    }
    const n = FBINS.length; const top = [], bot = [];
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) / n * 18000; if (s > cur) break; const b = FBINS[i]; if (!b) continue;
      top.push([ch.X(s), ch.Y(50 + b[1] / 1000)]); bot.push([ch.X(s), ch.Y(50 + b[0] / 1000)]);
    }
    if (bot.length > 1) {
      const y50 = ch.Y(50);
      ctx.save(); ctx.beginPath(); ctx.rect(box.x, y50, box.w, box.y + box.h - y50); ctx.clip();
      poly([[bot[0][0], y50], ...bot, [bot[bot.length - 1][0], y50]], vgrad(y50, box.y + box.h, C.r, 0.15, 0.6)); ctx.restore();
      ctx.save(); ctx.beginPath(); ctx.rect(box.x, box.y, box.w, y50 - box.y); ctx.clip();
      poly([[top[0][0], y50], ...top, [top[top.length - 1][0], y50]], vgrad(box.y, y50, C.g, 0.5, 0.1)); ctx.restore();
      poly([...top, ...bot.slice().reverse()], C.txt, 0.9); line(bot, C.txt, 1.5);
    }
    const vCur = 50 + (FM[Math.min(17999, Math.floor(cur))] ?? 0) / 1000;
    line([[ch.X(cur), box.y], [ch.X(cur), box.y + box.h]], C.y, 1.5, [6, 6], 0.8);
    // dial
    const D_ = DIAL; const ri = D_.r - 46;
    const band = (v0, v1, col, al) => { ctx.save(); ctx.beginPath(); ctx.arc(D_.x, D_.y, D_.r, dAng(v0), dAng(v1)); ctx.arc(D_.x, D_.y, ri, dAng(v1), dAng(v0), true); ctx.closePath(); ctx.fillStyle = rgba(col, al); ctx.fill(); ctx.restore(); };
    band(49.0, 50.2, '#16212c', 1); band(49.0, 49.8, C.r, 0.45); band(49.8, 49.95, C.orange, 0.4); band(49.95, 50.05, C.g, 0.6);
    for (let v = 49.0; v <= 50.21; v += 0.2) {
      const a = dAng(v), c = Math.cos(a), s = Math.sin(a);
      line([[D_.x + c * (D_.r + 4), D_.y + s * (D_.r + 4)], [D_.x + c * (D_.r + 16), D_.y + s * (D_.r + 16)]], C.dis, 2);
      txt(nf(v, 1), D_.x + c * (D_.r + 42), D_.y + s * (D_.r + 42), { size: 19, col: C.dis, align: 'center', base: 'middle', tick: true });
    }
    const dl = ON(S, S.at('délestage'), 0.6);
    pill('49,0 Hz : début des délestages', D_.x + Math.cos(dAng(49.0)) * (D_.r + 30) - 10, D_.y + Math.sin(dAng(49.0)) * (D_.r + 30) + 58, C.r, { size: 20, align: 'left', alpha: dl });
    const lo = ON(S, S.at('loin'), 0.8);
    if (lo) { ctx.save(); ctx.globalAlpha *= lo; ctx.strokeStyle = C.g; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(D_.x, D_.y, ri - 16, dAng(49.0), dAng(D.chk.freqMin)); ctx.stroke(); ctx.restore(); txt('près de 0,9 Hz de marge', D_.x, D_.y + 150, { size: 26, w: 700, col: C.g, align: 'center', alpha: lo }); }
    const an = dAng(vCur);
    line([[D_.x, D_.y], [D_.x + Math.cos(an) * (D_.r - 20), D_.y + Math.sin(an) * (D_.r - 20)]], C.y, 6);
    dot(D_.x, D_.y, 14, C.y, 16);
    txt(nf(vCur, 3) + ' Hz', D_.x, D_.y + 98, { size: 50, w: 700, col: C.y, align: 'center' });
    txt('jauge synchronisée avec la courbe', D_.x, 140, { size: 19, col: C.dis, align: 'center', tick: true });
    const ma = cur >= FMIN_S ? ON(S, S.at('49,889'), 0.6) : 0;
    if (ma) { const x = ch.X(FMIN_S), y = ch.Y(D.chk.freqMin); leader(x, y, x - 60, y - 20, C.y, ma, 7); pill(nf(D.chk.freqMin, 3) + ' Hz à 14 h 52 min 17 s', x - 60, y - 20, C.y, { size: 24, align: 'right', alpha: ma }); }
  }

  // ---------- 9. gp: solar park, three panels on one hour axis + KPI column
  const GR = { x: 640, y: 160, w: 1180, h: 610 };
  function gpBoxes(n) {
    if (n === 1) return [{ x: GR.x, y: GR.y, w: GR.w, h: GR.h - 40 }];
    const hs = [210, 140, 150], gap = 40; let y = GR.y;
    return hs.map((h) => { const b = { x: GR.x, y, w: GR.w, h }; y += h + gap; return b; });
  }
  function drawGP(S, phase) {
    const pk = D.park;
    const u = phase === 2 ? ease(P(S.lt, 0, 0.9)) : 1;
    const B1 = gpBoxes(1), B3 = gpBoxes(3);
    const pb = phase === 1 ? B1[0] : lerpBox(B1[0], B3[0], u);
    const na = phase === 2 ? ease(P(S.lt, 0.45, 1.1)) : 1;
    const top = chart(pb, 7, 19, 0, 4);
    const big = pb.h > 300;
    const tc = phase === 2 ? lerp(7, 19, PR(S, 0.6, BEND(S))) : 19;
    const t1 = phase === 1 ? lerp(7, 19, PR(S, 0.15, BEND(S))) : 19;
    grid2(top, big ? [0, 1, 2, 3, 4] : [0, 2, 4], (v) => nf(v) + ' MW', [7, 9, 11, 13, 15, 17, 19], phase === 1 ? hh : null, { vlines: 1 });
    panelTitle(pb, [['Parc solaire de 10 MWc', C.sol], ['- - production vendue la veille', rgba(C.sol, 0.8), 400], ...(phase > 1 ? [['— réalisée', C.sol, 400]] : [])]);
    const fc = qpts(top, pk.fc, { upto: t1, from: 7, to: 19 });
    if (phase === 1) areaS(top, fc, C.sol, 0.35);
    lines(fc, C.sol, 2.5, [8, 7], 0.85);
    if (phase === 1 && t1 > 13) { const a = ON(S, S.at('La veille')); pill('18 MWh vendus · ≈ ' + nf(Math.round(pk.sale / 100) * 100) + ' €', top.X(13), top.Y(1.2), C.y, { size: 30, alpha: a }); }
    if (phase >= 2) {
      const rl = qpts(top, pk.real, { upto: tc, from: 7, to: 19 });
      areaS(top, rl, C.sol, 0.45); fillBetween(top, pk.fc, pk.real, tc, C.r, 0.5, 7); lines(rl, C.sol, 3);
      const a = phase === 2 ? ON(S, S.at('34')) : 1;
      if (tc > 12) pill('− ' + nf(pk.deficitPct) + ' % de production', top.X(16.6), top.Y(3.2), C.r, { size: 24, alpha: a });
      ctx.save(); ctx.globalAlpha *= na;
      const mid = chart(B3[1], 7, 19, 0, 5000), bot = chart(B3[2], 7, 19, 0, 9000);
      grid2(mid, [0, 2500, 5000], (v) => nf(v), [7, 9, 11, 13, 15, 17, 19], null, { vlines: 1 });
      panelTitle(B3[1], [['Prix des écarts, acteurs en manque (€/MWh)', C.r]]);
      const ps = qpts(mid, D.imbShort, { step: true, upto: tc, from: 7, to: 19 });
      areaS(mid, ps, C.r, 0.45); lines(ps, C.r, 2.5);
      if (tc > 15.5) { const x = mid.X(15.375), y = mid.Y(D.chk.imb1515); leader(x, y, x - 40, y + 30, C.r, 1, 6); pill(nf(D.chk.imb1515) + ' €/MWh à 15 h 15', x - 40, y + 30, C.r, { size: 20, align: 'right' }); }
      grid2(bot, [0, 3000, 6000, 9000], (v) => nf(v) + ' €', [7, 9, 11, 13, 15, 17, 19], hh, { vlines: 1 });
      panelTitle(B3[2], [['Coût cumulé des écarts', C.r], ['- - vente de la veille', C.y, 400]]);
      const yS = bot.Y(pk.sale);
      line([[bot.box.x, yS], [bot.box.x + bot.box.w, yS]], C.y, 2, [8, 6]);
      const cc = pk.cumCost.map((v) => Math.max(0, v));
      const cs = qpts(bot, cc, { upto: tc, from: 7, to: 19 });
      areaS(bot, cs, C.r, 0.5); lines(cs, C.r, 3);
      if (phase === 3) {
        const k = ON(S, S.at('dans le rouge'));
        fillBetween(bot, cc, cc.map(() => pk.sale), 19, C.r, 0.55 * k, 7);
        pill('≈ − ' + nf(Math.round(-V.annual.net / 100) * 100) + ' €', bot.X(18.2), bot.Y(4200), C.r, { size: 26, alpha: k });
      }
      ctx.restore();
      if (phase === 2) line([[top.X(tc), pb.y], [top.X(tc), B3[2].y + B3[2].h]], C.txt, 1.5, [5, 6], 0.5 * na);
    }
    const cost = phase === 2 ? Math.max(0, pk.cumCost[Math.min(95, Math.floor(tc * 4))]) : pk.cumCost[95];
    const rows = [{ t: phase === 1 ? S.at('La veille') : -1, lab: 'vendu la veille', val: '18 MWh · ≈ ' + nf(Math.round(pk.sale / 100) * 100) + ' €', col: C.y, vs: 38 }];
    if (phase >= 2) {
      rows.push({ t: phase === 2 ? S.at('34') : -1, lab: 'production réelle', val: '− ' + nf(pk.deficitPct) + ' %', col: C.r, note: '≈ ' + nf(Math.round(pk.realMWh)) + ' MWh produits' });
      rows.push({ t: phase === 2 ? S.at('facturé') : -1, lab: 'manque facturé au prix des écarts', val: '≈ ' + nf(Math.round(cost / 100) * 100) + ' €', col: C.r, hl: phase === 2 });
    }
    if (phase === 3) {
      rows.push({ t: S.at('dans le rouge'), lab: 'bilan de la journée', val: '≈ − ' + nf(Math.round(-V.annual.net / 100) * 100) + ' €', col: C.r, hl: 1, sep: ON(S, S.at('dans le rouge')) });
      rows.push({ t: S.at('soit'), lab: 'part du revenu annuel (≈ ' + nf(Math.round(V.annual.revenue / 10000) * 10000) + ' €)', val: '≈ ' + nf(V.annual.pct, 2) + ' %', col: C.txt, note: 'cas défavorable : la plupart sont en obligation d\'achat' });
    }
    kpi(S, 'PARC SOLAIRE DE 10 MWc, 7 DÉCEMBRE', rows, { headA: phase === 1 ? undefined : 1 });
  }

  // ---------- 10. À retenir
  function drawK(S, n) {
    if (n === 1 || n === 3) {
      const u = n === 3 ? ease(P(S.lt, 0, 0.9)) : 0;
      const c1 = { x: 80, y: lerp(230, 150, u), w: 1760, h: lerp(400, 300, u) };
      rrect(c1.x, c1.y, c1.w, c1.h, 12, '#111a23'); ctx.fillStyle = C.r; ctx.fillRect(c1.x, c1.y, 5, c1.h);
      const ch = chart({ x: c1.x + 1200, y: c1.y + 40, w: 520, h: c1.h - 80 }, 0, 24, 0, 5000);
      const tr = n === 1 ? lerp(0, 24, PR(S, 0.2, BEND(S))) : 24;
      const segs = qpts(ch, D.imbShort, { step: true, upto: tr }); areaS(ch, segs, C.r, 0.45); lines(segs, C.r, 2.5);
      line([[ch.box.x, ch.Y(1000)], [ch.box.x + ch.box.w, ch.Y(1000)]], C.r, 1.5, [6, 6], 0.5);
      const a = n === 1 ? ON(S, 0.1, 0.6) : 1;
      txt('7 h 15', c1.x + 50, c1.y + c1.h / 2 + 50, { size: lerp(130, 110, u), w: 700, col: C.r, alpha: a });
      txt('Un système déjà tendu,', c1.x + 520, c1.y + c1.h / 2 - 30, { size: 40, w: 700, col: C.txt, alpha: a });
      txt('une erreur de prévision partagée', c1.x + 520, c1.y + c1.h / 2 + 20, { size: 40, w: 700, col: C.txt, alpha: a });
      txt('plus de 7 heures au-dessus de 1 000 €/MWh', c1.x + 520, c1.y + c1.h / 2 + 70, { size: 26, w: 600, col: C.r, alpha: n === 1 ? ON(S, S.at('plus de')) : 1 });
      if (n === 3) {
        const cy = 490, k1 = ON(S, S.at('Ont perdu')), k2 = ON(S, S.at('Ont gagné'));
        [[80, C.r, 'Ont perdu', 'les acteurs en manque', 'payaient ' + nf(D.chk.imb1515) + ' €/MWh à 15 h 15', k1], [970, C.g, 'Ont gagné', 'ceux en excédent et les moyens flexibles', 'excédent payé ' + nf(D.chk.imbLong1515) + ' €/MWh à 15 h 15', k2]].forEach(([x, c, h, l, s, k]) => {
          ctx.save(); ctx.globalAlpha *= k; rrect(x, cy, 870, 270, 12, '#111a23'); ctx.fillStyle = c; ctx.fillRect(x, cy, 5, 270); ctx.restore();
          txt(h, x + 40, cy + 80, { size: 52, w: 700, col: c, alpha: k });
          txt(l, x + 40, cy + 140, { size: fit(l, 34, 600, 800), w: 600, col: C.txt, alpha: k });
          txt(s, x + 40, cy + 200, { size: 26, col: C.sec, alpha: k });
        });
      }
      return;
    }
    const u = n === 4 ? ease(P(S.lt, 0, 0.9)) : 0;
    const dk = V.dunkel['2026-12-03'];
    const a = n === 4 ? 1 : ON(S, 0.1, 0.7), b = n === 4 ? 1 : ON(S, S.at('Le 7'), 0.7);
    const vy = lerp(170, 150, u), vh = lerp(560, 360, u);
    // left: 3 Dec, FR and DE day-ahead
    rrect(80, vy, 860, vh, 12, '#111a23'); rrect(980, vy, 860, vh, 12, '#111a23');
    txt('3 décembre : Dunkelflaute', 120, vy + 52, { size: 32, w: 700, col: C.txt, alpha: a });
    const ch = chart({ x: 180, y: vy + 110, w: 720, h: vh - 170 }, 0, 24, 0, 900);
    grid2(ch, [0, 300, 600, 900], (v) => nf(v), [0, 6, 12, 18, 24], hh, { alpha: a });
    const tr = n === 2 ? lerp(0, 24, PR(S, 0.2, S.at('Le 7'))) : 24;
    const fr = qpts(ch, dk.fr, { step: true, upto: tr }); areaS(ch, fr, C.y, 0.35);
    lines(qpts(ch, dk.de, { step: true, upto: tr }), C.sec, 2.5, [7, 5], a); lines(fr, C.y, 3, null, a);
    legend(560, vy + 50, [['France', C.y], ['Allemagne', C.sec, [7, 5]]], { size: 20, alpha: a });
    const pk = n === 2 ? ON(S, S.at('865')) : 1;
    if (tr >= dk.peakAt) { const x = ch.X(dk.peakAt), y = ch.Y(dk.peak); leader(x, y, x - 50, y + 10, C.r, pk, 6); pill('865 €/MWh, même prix en France et en Allemagne', x - 50, y + 10, C.r, { size: 20, align: 'right', alpha: pk }); }
    // right: 7 Dec ring
    txt('7 décembre, 15 h 15', 1020, vy + 52, { size: 32, w: 700, col: C.txt, alpha: b });
    ctx.save(); ctx.globalAlpha *= b;
    const ring = { x: 1220, y: vy + vh / 2 + 30, r: lerp(170, 120, u), t: lerp(46, 34, u) };
    drawRing({ lt: 99, dur: 100, at: () => 0 }, true, ring, lerp(0.62, 0.45, u));
    txt('réserves partagées et', 1430, ring.y - 30, { size: 26, w: 600, col: C.txt, alpha: b });
    txt('secours des voisins :', 1430, ring.y + 4, { size: 26, w: 600, col: C.txt, alpha: b });
    txt('plus de la moitié', 1430, ring.y + 50, { size: 34, w: 700, col: C.hyd, alpha: b });
    txt('du manque français', 1430, ring.y + 86, { size: 24, col: C.sec, alpha: b });
    ctx.restore();
    if (n === 4) {
      const c = ON(S, 0.5, 0.8);
      txt('Deux faces de l\'interconnexion européenne', W / 2, 640 + 10 * (1 - c), { size: 60, w: 700, col: C.txt, align: 'center', alpha: c });
      txt('en moins d\'une semaine', W / 2, 720 + 10 * (1 - c), { size: 60, w: 700, col: C.y, align: 'center', alpha: c });
    }
  }

  // ---------- end (Dunkelflaute ending)
  function priceTrace(box, upto, col, alpha, lw = 3) {
    const ch = chart(box, 0, 24, 0, 5000);
    lines(qpts(ch, D.imbShort, { step: true, upto }), col, lw, null, alpha);
    return ch;
  }
  function drawEnd(lt, dur) {
    const box = { x: 0, y: 330, w: W, h: 560 };
    const draw = ease(P(lt, 0, 2.6));
    const ch = priceTrace(box, lerp(0, 24, draw), C.y, 0.4, 2.5);
    const peakX = ch.X(15.375), peakY = ch.Y(D.chk.imb1515);
    let bx, by;
    if (lt < 2.6) { const h = lerp(0, 24, draw); bx = ch.X(h); by = ch.Y(D.imbShort[Math.min(95, Math.floor(h * 4))] ?? 0); if (h > 15.5) { bx = peakX + 6; by = peakY; } }
    else {
      bx = peakX + 6; const u = lt - 2.6; const hs = [70, 38, 16], ds = [0.55, 0.42, 0.3]; let t = u, off = 0;
      for (let i = 0; i < 3; i++) { if (t < ds[i]) { const v = t / ds[i]; off = hs[i] * 4 * v * (1 - v); break; } t -= ds[i]; }
      by = peakY - off;
    }
    dot(bx, by - 9, 9, C.y, 26);
    const a = ease(P(lt, 3.6, 4.6));
    const lw = 620, lh = lw * (logo.naturalHeight || 80) / (logo.naturalWidth || 481);
    if (a && logo.naturalWidth) { ctx.save(); ctx.globalAlpha = a; ctx.drawImage(logo, peakX - 80 - lw, 470, lw, lh); ctx.restore(); }
    const tx = peakX - 80 - lw + 120;
    const w1 = txt('Les marchés de l\'électricité, ', tx, 470 + lh + 50, { size: 34, col: C.txt, alpha: a });
    txt('en clair.', tx + w1, 470 + lh + 50, { size: 34, w: 700, col: C.y, alpha: a });
  }

  // ---------- header, caption band (smooth word reveal), act card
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
    if (lines_.length > 1 && lines_[lines_.length - 1].length === 1) { const prev = lines_[lines_.length - 2]; if (prev.length > 2) lines_[lines_.length - 1].unshift(prev.pop()); }
    if (lines_.length > 3 && size > 31) return layoutCaption(cap, dur, 31);
    // absolute positions, and underline spans per highlighted group (one span per line)
    const lh = size * 1.4, y0 = BAND.y + BAND.h / 2 - (lines_.length - 1) * lh / 2 + 13;
    const placed = [], spans = {};
    lines_.forEach((ln, li) => {
      let x = BAND.x + 50; const y = y0 + li * lh;
      ln.forEach((u, ui) => {
        if (ui) x += sp;
        u.words.forEach((w, wi) => {
          if (wi) x += gapOf(w, sp);
          const ww = tw(w.w, size, 600); placed.push({ ...w, x, y, ww });
          if (w.g >= 0) {
            const arr = spans[w.g] || (spans[w.g] = []); const last = arr[arr.length - 1];
            if (last && last.y === y) last.x1 = x + ww; else arr.push({ x0: x, x1: x + ww, y });
          }
          x += ww;
        });
      });
    });
    return { wt, size, placed, spans };
  }
  const capCache = {};
  const easeOut = (u) => { u = clamp(u); return 1 - Math.pow(1 - u, 3); };
  function drawCaption(id, lt, dur) {
    const key = id + dur; const L = capCache[key] || (capCache[key] = layoutCaption(CAP[id], dur));
    rrect(BAND.x, BAND.y, BAND.w, BAND.h, 10, '#0e151c', '#162231');
    ctx.fillStyle = C.y; ctx.fillRect(BAND.x, BAND.y, 6, BAND.h);
    const FADE = 0.5, gdone = (g) => L.wt.groupDone[g] + 0.15;
    ctx.save(); ctx.font = F(600, L.size); ctx.textBaseline = 'alphabetic';
    for (const w of L.placed) {
      const u = P(lt, w.t - 0.05, w.t - 0.05 + FADE); if (u <= 0) continue;
      const a = ease(u), dy = 6 * (1 - easeOut(u));
      const hu = w.g >= 0 ? ease(P(lt, gdone(w.g), gdone(w.g) + 0.5)) : 0;
      const col = w.c === 'r' ? C.r : C.y;
      if (hu < 1) { ctx.globalAlpha = a * (1 - hu); ctx.fillStyle = C.txt; ctx.fillText(w.w, w.x, w.y + dy); }
      if (hu > 0) { ctx.globalAlpha = a * hu; ctx.fillStyle = col; ctx.fillText(w.w, w.x, w.y + dy); }
    }
    // underline sweeps once across the whole group (across lines if it wraps)
    for (const [g, spans] of Object.entries(L.spans)) {
      const p = easeOut(P(lt, gdone(+g), gdone(+g) + 0.55)); if (p <= 0) continue;
      const w0 = L.placed.find((w) => w.g === +g); const col = w0.c === 'r' ? C.r : C.y;
      const total = spans.reduce((s, sp) => s + sp.x1 - sp.x0, 0); let left = total * p;
      ctx.globalAlpha = 1; ctx.fillStyle = col;
      for (const sp of spans) { const l = Math.min(left, sp.x1 - sp.x0); if (l <= 0) break; ctx.fillRect(sp.x0, sp.y + 8, l, 3); left -= l; }
    }
    ctx.restore();
  }

  // ---------- plan
  const SCENES = {
    a1: { draw: drawA1, anim: 1 }, x1: { draw: drawX1, anim: 3 }, s1: { draw: drawS1, anim: 3 },
    b1: { draw: (S) => drawStack(S, 1), anim: 3 }, b2: { draw: (S) => drawStack(S, 2), anim: 3 }, b3: { draw: (S) => drawStack(S, 3), anim: 3 },
    w1: { draw: drawW1, anim: 8 }, w2: { draw: drawW2, anim: 5 }, w3: { draw: drawW3, anim: 3 },
    m1: { draw: (S) => drawM(S, 1), anim: 3 }, m2: { draw: (S) => drawM(S, 2), anim: 2 },
    c1: { draw: drawC1, anim: 2 }, c2: { draw: drawC2, anim: 4 }, e1: { draw: drawE1, anim: 2 },
    p2: { draw: drawP2, anim: 3 }, f1: { draw: drawF1, anim: 3 }, q1: { draw: drawQ, anim: 6 },
    gp1: { draw: (S) => drawGP(S, 1), anim: 3 }, gp2: { draw: (S) => drawGP(S, 2), anim: 3 }, gp3: { draw: (S) => drawGP(S, 3), anim: 3 },
    k1: { draw: (S) => drawK(S, 1), anim: 1 }, k3: { draw: (S) => drawK(S, 3), anim: 1 }, k2: { draw: (S) => drawK(S, 2), anim: 2 }, k4: { draw: (S) => drawK(S, 4), anim: 1 },
  };
  const ACTS = [
    ['Le constat', ['a1', 'x1']], ['Un système déjà tendu', ['s1']], ['L\'erreur', ['b1', 'b2', 'b3']], ['Pourquoi', ['w1', 'w2', 'w3']],
    ['Même erreur, deux issues', ['m1', 'm2']], ['RTE en temps réel', ['c1', 'c2', 'e1']], ['Le prix', ['p2', 'f1']],
    ['Le réseau a tenu', ['q1']], ['Ce que ça coûte', ['gp1', 'gp2', 'gp3']], ['À retenir', ['k1', 'k3', 'k2', 'k4']],
  ];
  function measure(id) {
    MEASURE = [];
    const S = { lt: 999, dur: 1000, at: () => 0, id };
    ctx.save(); SCENES[id].draw(S); ctx.restore();
    const s = MEASURE.slice(); MEASURE = null; ctx.clearRect(0, 0, cv.width, cv.height);
    return s;
  }
  const plan = [
    { kind: 'title', id: 'titre', dur: Rythme.R.TITLE, act: 'Le décryptage' },
    { kind: 'big', id: 'big', dur: Rythme.R.BIG, act: 'Le constat' },
  ];
  for (const [act, ids] of ACTS) {
    if (act !== 'Le constat') plan.push({ kind: 'act', id: 'acte:' + act, dur: Rythme.R.ACT_CARD, act }); // the big number already opens « Le constat »
    let prev = [];
    for (const id of ids) {
      const m = measure(id); const fresh = m.filter((x) => !prev.includes(x)); prev = m;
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

  function pushIn(box, u) {
    const z = 1 + 0.03 * u; const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    ctx.translate(cx + 6 * Math.sin(u * 2), cy + 4 * u); ctx.scale(z, z); ctx.translate(-cx, -cy);
  }
  function render(t) {
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    const it = TL.items.find((x) => t >= x.start && t < x.start + x.dur) || TL.items[TL.items.length - 1];
    const lt = t - it.start;
    const fadeIn = it.start === 0 ? 1 : ease(P(lt, 0, 0.35)), fadeOut = 1 - ease(P(lt, it.dur - 0.25, it.dur));
    if (it.kind === 'end') { drawEnd(lt, it.dur); return; }
    drawHeader(it.act);
    if (it.kind === 'title' || it.kind === 'big') {
      rrect(TALL.x, TALL.y, TALL.w, TALL.h, 12, C.panel, '#151f2a');
      ctx.save(); ctx.beginPath(); ctx.rect(TALL.x, TALL.y, TALL.w, TALL.h - 44); ctx.clip();
      pushIn(TALL, lt / it.dur); ctx.globalAlpha = fadeIn * fadeOut;
      (it.kind === 'title' ? drawTitle : drawBig)(lt, it.dur);
      ctx.restore();
      if (it.kind === 'big') txt(SRC.big, TALL.x + 30, TALL.y + TALL.h - 18, { size: 18, col: C.dis, tick: true, alpha: fadeIn });
      return;
    }
    if (it.kind === 'act') {
      const u = lt / it.dur; const wipe = ease(P(u, 0, 0.45)), out = ease(P(u, 0.75, 1));
      ctx.save(); ctx.beginPath(); ctx.rect(W / 2 - 900 + 1800 * out, 380, 1800 * (wipe - out), 200); ctx.clip(); ctx.translate(W / 2, 480);
      txt(it.act, 0, 0, { size: 76, w: 700, col: C.txt, align: 'center', base: 'middle' });
      ctx.fillStyle = C.y; ctx.fillRect(-50, 56, 100, 5);
      ctx.restore(); return;
    }
    rrect(PANEL.x, PANEL.y, PANEL.w, PANEL.h, 12, C.panel, '#151f2a');
    ctx.save();
    ctx.beginPath(); ctx.rect(PANEL.x, PANEL.y, PANEL.w, PANEL.h - 44); ctx.clip();
    pushIn(PANEL, lt / it.dur);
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

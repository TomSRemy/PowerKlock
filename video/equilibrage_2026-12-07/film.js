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
    c1: 'Source : RTE via ENTSO-E (prix des écarts, provisoires) et ENTSO-E (marché de la veille, France) · prix au quart d\'heure, 7 déc. 2026',
    c2: 'Source : RTE via ENTSO-E (prix des écarts, provisoires) ; RTE, services-rte.com (prix des écarts depuis 2016)',
    c3: 'Source : RTE éCO2mix (consommation, solaire réalisé), Energy-Charts / ENTSO-E (solaire prévu la veille) · 7 déc. 2026',
    e1: 'Source : RTE, éCO2mix (ODRÉ) · consommation réalisée et prévision de la veille, au quart d\'heure, 7 déc. 2026',
    e2: 'Source : Open-Meteo (CEPMMT), prévisions de la veille et du jour même · Weather data by Open-Meteo.com · RTE, Bilan électrique 2020',
    s1: 'Source : RTE éCO2mix (réalisé), Energy-Charts / ENTSO-E (solaire prévu la veille) · au quart d\'heure, 7 déc. 2026',
    s2: 'Weather data by Open-Meteo.com · modèles CEPMMT et Météo-France, prévisions de la veille et du jour même, 9 villes, 11–16 h',
    a1: 'Source : calcul PowerKlock (éCO2mix, Energy-Charts) · écarts aux prévisions de la veille, éolien compris dans le total',
    a2: 'Schéma illustratif',
    t1: 'Schéma illustratif · RTE, données de déséquilibre du système (≈ 4,3 GW en manque à 15 h 15)',
    r1: 'Schéma illustratif (ordre d\'appel des moyens) · sources : RTE éCO2mix (fioul, charbon, échanges) ; déclarations REMIT d\'Engie (Combigolfe, Cycofos)',
    r2: 'Source : RTE / PICASSO (réserve secondaire importée), RTE (secours entre gestionnaires de réseau) · 15 h 15, valeurs reprises',
    p1: 'Source : PICASSO via TransnetBW · prix de l\'énergie de réserve secondaire (aFRR) pour la France, au quart d\'heure · échelle logarithmique',
    p2: 'Schéma illustratif · règle de PICASSO : prix marginal, plafonné à 15 000 €/MWh',
    p3: 'Source : RTE, énergies d\'équilibrage activées et prix des écarts (provisoires) ; PICASSO via TransnetBW · quart d\'heure de 15 h 15',
    f1: 'Source : Energy-Charts / Fraunhofer ISE, fréquence mesurée à Fribourg (Allemagne), même fréquence en France (réseau européen synchrone)',
    g1: 'Calcul illustratif PowerKlock (profil solaire national ramené à 10 MWc) ; l\'écart est payé par le responsable d\'équilibre, en général l\'agrégateur',
    g2: 'Calcul illustratif PowerKlock (profil solaire national ramené à 10 MWc) ; l\'écart est payé par le responsable d\'équilibre, en général l\'agrégateur',
    g3: 'Calcul illustratif PowerKlock (profil solaire national ramené à 10 MWc) ; l\'écart est payé par le responsable d\'équilibre, en général l\'agrégateur',
    k1: 'Source : ENTSO-E, prix de la veille France et Allemagne (3 déc.) ; RTE, PICASSO (7 déc., valeurs reprises)',
    k2: 'Source : ENTSO-E, prix de la veille France et Allemagne (3 déc.) ; RTE, PICASSO (7 déc., valeurs reprises)',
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
  // ---------- 1. a1: price curve
  // ---------- x1: history 2016-2026 (lollipops)
  // ---------- 2. s1: exchanges 1-7 Dec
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
  // ---------- 4. w1: two maps (clouds, temperature) + KPI column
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
  // ---------- 5. m1/m2: 5 Jan vs 7 Dec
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
  const MO = [
    { n: 'nucléaire', w: 46, h: 1.0, c: C.nuc }, { n: 'hydraulique', w: 12, h: 1.9, c: C.hyd },
    { n: 'gaz', w: 10, h: 3.0, c: C.gas }, { n: 'charbon', w: 3.2, h: 4.0, c: C.orange }, { n: 'fioul', w: 3.2, h: 5.0, c: C.r },
    { n: 'réserves et étranger', w: 9, h: 6.4, c: '#5b6f86' },
  ];
  const MOW = MO.reduce((a, b) => a + b.w, 0);
  // ---------- 7. p2: aFRR price (log), f1: average of activated energies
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
    const ra = 0.5;
    if (cur > r0) {
      ctx.save(); ctx.fillStyle = vgrad(box.y, box.y + box.h, C.r, 0.32 * Math.max(ra, 0.4), 0.06); ctx.fillRect(ch.X(r0), box.y, ch.X(Math.min(cur, r1)) - ch.X(r0), box.h); ctx.restore();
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
    if (phase === 1 && t1 > 13) { const a = ON(S, S.at('vend')); pill('18 MWh vendus · ≈ ' + nf(Math.round(pk.sale / 100) * 100) + ' €', top.X(13), top.Y(1.2), C.y, { size: 30, alpha: a }); }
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
        const k = ON(S, S.at('rouge') - 0.3);
        fillBetween(bot, cc, cc.map(() => pk.sale), 19, C.r, 0.55 * k, 7);
        pill('≈ − ' + nf(Math.round(-V.annual.net / 100) * 100) + ' €', bot.X(18.2), bot.Y(4200), C.r, { size: 26, alpha: k });
      }
      ctx.restore();
      if (phase === 2) line([[top.X(tc), pb.y], [top.X(tc), B3[2].y + B3[2].h]], C.txt, 1.5, [5, 6], 0.5 * na);
    }
    const rows = [{ t: phase === 1 ? S.at('vend') : -1, lab: 'vendu la veille', val: '18 MWh · ≈ ' + nf(Math.round(pk.sale / 100) * 100) + ' €', col: C.y, vs: 38 }];
    if (phase >= 2) rows.push({ t: phase === 2 ? S.at('34') : -1, lab: 'production réelle', val: '− ' + nf(pk.deficitPct) + ' %', col: C.r, note: 'manque racheté au prix des écarts', hl: phase === 2 });
    if (phase === 3) rows.push({ t: S.at('rouge') - 0.3, lab: 'bilan de la journée', val: '≈ − ' + nf(Math.round(-V.annual.net / 100) * 100) + ' €', col: C.r, hl: 1, sep: ON(S, S.at('rouge') - 0.3) });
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
    txt('plus de la moitié', 1430, ring.y + 50, { size: 34, w: 700, col: n === 2 ? (S.lt >= S.at('plus de la') ? C.y : C.hyd) : C.y, alpha: b });
    txt('du manque français', 1430, ring.y + 86, { size: 24, col: C.sec, alpha: b });
    ctx.restore();
    if (n === 4) {
      const c = ON(S, 0.5, 0.8);
      txt('Deux faces de l\'interconnexion européenne', W / 2, 640 + 10 * (1 - c), { size: 60, w: 700, col: C.txt, align: 'center', alpha: c });
      txt('en moins d\'une semaine', W / 2, 720 + 10 * (1 - c), { size: 60, w: 700, col: C.y, align: 'center', alpha: c });
    }
  }

  // ================= v14 scenes (plan_v14.md): one idea per scene =================
  const FULL = { x: 640, y: 175, w: 1180, h: 560 };
  // 1. price curve; phase 2 adds the « 7 h 15 » tile and the ≥ 1 000 €/MWh zone
  function sPrice(S, phase) {
    const ch = chart(CH, 0, 24, 0, 5000);
    grid2(ch, [0, 1000, 2000, 3000, 4000, 5000], (v) => nf(v), [0, 3, 6, 9, 12, 15, 18, 21, 24], hh, { unit: '€/MWh' });
    const tr = phase === 1 ? lerp(0, 24, PR(S, 0.15, BEND(S))) : 24;
    if (phase === 2) {
      const k = ON(S, 0.2, 0.8);
      ctx.save(); ctx.fillStyle = vgrad(ch.box.y, ch.Y(1000), C.r, 0.2 * k, 0.04 * k); ctx.fillRect(ch.X(V.qh1000From), ch.box.y, ch.X(V.qh1000To) - ch.X(V.qh1000From), ch.Y(1000) - ch.box.y); ctx.restore();
      const yb = ch.Y(1000) + 22; line([[ch.X(V.qh1000From), yb - 8], [ch.X(V.qh1000From), yb], [ch.X(V.qh1000To), yb], [ch.X(V.qh1000To), yb - 8]], C.r, 2.5, null, k);
    }
    line([[ch.box.x, ch.Y(1000)], [ch.box.x + ch.box.w, ch.Y(1000)]], C.r, 1.5, [6, 6], 0.55);
    txt('1 000 €/MWh', ch.box.x + ch.box.w - 6, ch.Y(1000) - 12, { size: 19, col: C.r, align: 'right', alpha: 0.85, tick: true });
    const da = qpts(ch, D.da, { step: true, upto: tr }), im = qpts(ch, D.imbShort, { step: true, upto: tr });
    areaS(ch, da, C.sec, 0.16); areaS(ch, im, C.r, 0.5);
    lines(da, C.txt, 2.5); lines(im, C.r, 3);
    legend(ch.X(19.3), ch.Y(3300), [['prix des écarts (manque)', C.r], ['prix fixé la veille', C.txt, null, 1]], { size: 20 });
    const xp = ch.X(15.375), yp = ch.Y(D.chk.imb1515), yd = ch.Y(D.chk.da1515);
    const t47 = phase === 1 ? S.at('4 711') : 0, t14 = phase === 1 ? S.at('quatorze') : 0;
    const cu = ease(P(S.lt, t47 - 0.6, t47 + 0.6));
    const v = phase === 1 ? Math.round(lerp(D.chk.da1515, D.chk.imb1515, cu)) : Math.round(D.chk.imb1515);
    if (phase === 1) {
      const a = tr > 15.5 ? ON(S, S.at('4 711') - 0.6) : 0;
      if (a) { leader(xp, yp, xp - 70, yp + 34, C.r, a, 8); pill(nf(v) + ' €/MWh à 15 h 15', xp - 70, yp + 34, C.r, { size: 30, align: 'right', alpha: a }); }
      const b = tr > 15.5 ? ON(S, S.at('quatorze')) : 0;
      if (b) { leader(xp, yd, ch.X(19.6), ch.Y(1700), C.txt, b); pill(nf(Math.round(D.chk.da1515)) + ' €/MWh, fixé la veille', ch.X(19.6), ch.Y(1700), C.txt, { size: 24, alpha: b }); }
    } else {
      dot(xp, yp, 8, C.r, 14);
      const k = ON(S, S.at('jamais'), 0.6), x = ch.X(1), y = ch.Y(4700);
      ctx.save(); ctx.globalAlpha *= k; rrect(x, y, 460, 190, 10, '#121a23'); ctx.fillStyle = C.y; ctx.fillRect(x, y, 5, 190); ctx.restore();
      txt('AU-DESSUS DE 1 000 €/MWh', x + 30, y + 40, { size: 19, w: 600, col: C.dis, ls: 1.5, alpha: k });
      txt('7 h 15', x + 30, y + 112, { size: 70, w: 700, col: C.r, alpha: k });
      txt('jamais vu depuis 2016 (données RTE)', x + 30, y + 160, { size: 23, w: 600, col: C.y, alpha: k });
    }
    kpi(S, 'LUNDI 7 DÉCEMBRE · 15 H 15', [
      { t: t47 - 0.6, lab: 'prix des écarts, acteurs en manque', val: nf(v) + ' €/MWh', col: C.r, note: 'prix provisoire', hl: 1, a: phase === 2 ? 1 : undefined },
      { t: t14, lab: 'prix fixé la veille, même quart d\'heure', val: nf(Math.round(D.chk.da1515)) + ' €/MWh', a: phase === 2 ? 1 : undefined },
      { t: t14 + 0.4, lab: 'rapport', val: '× ' + nf(Math.round(D.chk.ratio)), col: C.y, vs: 56, nosep: 1, a: phase === 2 ? 1 : undefined },
    ], { headA: phase === 2 ? 1 : undefined });
  }
  // c3: two errors, two cards
  function sTwo(S) {
    const cards = [[80, 'Erreur n° 1 : la consommation', S.at('trompée'), consPanel], [980, 'Erreur n° 2 : le solaire', S.at('deux'), solarPanel]];
    cards.forEach(([x, t, t0, fn], i) => {
      const k = ON(S, Math.max(0.2, t0 - 0.4), 0.6); if (!k) return;
      ctx.save(); ctx.globalAlpha *= k; rrect(x, 150, 860, 620, 12, '#111a23'); ctx.fillStyle = C.y; ctx.fillRect(x, 150, 5, 620); ctx.restore();
      txt(t, x + 40, 205, { size: 34, w: 700, col: C.txt, alpha: k });
      ctx.save(); ctx.globalAlpha *= k;
      fn({ x: x + 110, y: 300, w: 710, h: 380 }, lerp(0, 24, PR(S, t0 - 0.2, t0 + 2.4)), 1, 0, true);
      ctx.restore();
    });
  }
  const P1 = () => stackBoxes(1)[0];
  function sCons(S) {
    const b = P1(); const tr = lerp(0, 24, PR(S, 0.15, BEND(S)));
    const ch = consPanel(b, tr, 1, ON(S, S.at('7 200') - 0.3));
    for (const v of [0, 3, 6, 9, 12, 15, 18, 21, 24]) txt(hh(v), ch.X(v), b.y + b.h + 30, { size: 20, col: C.dis, align: 'center', tick: true });
    kpi(S, 'CONSOMMATION, 7 DÉCEMBRE', [
      { t: S.at('7 200') - 0.3, lab: 'au-dessus de la prévision de la veille', val: '+ ' + nf(Math.round(D.chk.consGap16 / 100) * 100) + ' MW', col: C.r, note: 'à 16 h', hl: 1 },
    ]);
  }
  function sSolar(S) {
    const b = P1(); const tr = lerp(0, 24, PR(S, 0.15, BEND(S)));
    const ch = solarPanel(b, tr, 1, ON(S, S.at('5,8') - 0.3));
    for (const v of [0, 3, 6, 9, 12, 15, 18, 21, 24]) txt(hh(v), ch.X(v), b.y + b.h + 30, { size: 20, col: C.dis, align: 'center', tick: true });
    kpi(S, 'SOLAIRE, 7 DÉCEMBRE', [
      { t: S.at('5,8') - 0.3, lab: 'production à 14 h', val: nf(D.chk.solar14 / 1000, 1) + ' GW', col: C.r, note: 'au lieu des ' + nf(D.chk.solarFc14 / 1000, 1) + ' GW prévus la veille', hl: 1 },
    ]);
  }
  function sGap(S) {
    const b = P1(); const tr = lerp(0, 24, PR(S, 0.15, BEND(S)));
    const ch = gapPanel(b, tr, 1, ON(S, S.at('environ 10') - 0.3));
    for (const v of [0, 3, 6, 9, 12, 15, 18, 21, 24]) txt(hh(v), ch.X(v), b.y + b.h + 30, { size: 20, col: C.dis, align: 'center', tick: true });
    kpi(S, 'ÉCART TOTAL AUX PRÉVISIONS', [
      { t: S.at('environ 10') - 0.3, lab: 'à 14 h, consommation et solaire', val: '≈ ' + g1(V.b3.total) + ' GW', col: C.r, hl: 1 },
      { t: S.at('cinq'), lab: 'comparé à un jour ordinaire', val: '× ' + nf(Math.round(D.chk.times)), col: C.y, vs: 56, note: 'écart moyen 8–18 h, médiane 1er–12 déc.' },
    ]);
  }
  // e2: temperature map
  function sTemp(S) {
    const box = { x: 620, y: 165, w: 1200, h: 600 }, a = ON(S, 0.1, 0.6);
    const pr = drawFrance(box, a, C.wind);
    txt('Température l\'après-midi, prévue la veille → prévue le jour même (CEPMMT, 14–15 h)', box.x + box.w / 2, 150, { size: 22, w: 600, col: C.sec, align: 'center', alpha: a });
    for (const c of Object.keys(D.cities)) { if (c === 'Paris') continue; const [x, y] = pr(...D.cities[c]); ctx.save(); ctx.globalAlpha *= a * 0.5; dot(x, y, 5, C.dis); ctx.restore(); }
    const k = ON(S, S.at('Paris') - 0.4, 0.7), [x, y] = pr(...D.cities.Paris);
    ctx.save(); ctx.globalAlpha *= k; dot(x, y, 30, rgba(C.wind, 0.22)); dot(x, y, 12, C.wind, 20); ctx.restore();
    leader(x + 12, y, x + 70, y - 40, C.wind, k, 0);
    pill('Paris : ' + nf(D.reprise.tempParis[0], 1) + ' → ' + nf(D.reprise.tempParis[1], 1) + ' °C', x + 70, y - 40, C.wind, { size: 30, align: 'left', alpha: k });
    kpi(S, 'PLUS FROID QUE PRÉVU', [
      { t: S.at('Paris') - 0.4, lab: 'Paris, l\'après-midi', val: '− 1,9 °C', col: C.wind, note: 'prévision du jour même contre celle de la veille' },
      { t: S.at('2 400') - 0.3, lab: 'en hiver, par degré en moins (RTE)', val: '≈ + ' + nf(V.reprise.mwPerDegree) + ' MW', col: C.y, note: 'de consommation', hl: 1 },
    ]);
  }
  // s2: cloud cover, day before vs same day (11–16 h means; no hourly series in film_data.json) + city icons
  function wIcon(x, y, v, a, s = 1) {
    if (a <= 0.01) return;
    ctx.save(); ctx.globalAlpha *= a; ctx.translate(x, y); ctx.scale(s, s);
    const sun = (cx, cy, r) => { ctx.fillStyle = C.sol; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill(); ctx.strokeStyle = C.sol; ctx.lineWidth = 3; for (let i = 0; i < 8; i++) { const t = i * Math.PI / 4; ctx.beginPath(); ctx.moveTo(cx + Math.cos(t) * (r + 5), cy + Math.sin(t) * (r + 5)); ctx.lineTo(cx + Math.cos(t) * (r + 11), cy + Math.sin(t) * (r + 11)); ctx.stroke(); } };
    const cloud = (cx, cy, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(cx - 12, cy + 4, 11, 0, 7); ctx.arc(cx + 2, cy - 4, 15, 0, 7); ctx.arc(cx + 16, cy + 4, 11, 0, 7); ctx.fill(); ctx.fillRect(cx - 12, cy + 2, 28, 13); };
    if (v < 40) sun(0, 0, 13);
    else if (v <= 70) { sun(-8, -8, 11); cloud(6, 6, '#dfe8f1'); }
    else cloud(0, 0, '#b8c6d4');
    ctx.restore();
  }
  function sClouds(S) {
    const M = D.reprise.cloudsMean, mean = [(M.ecmwf[0] + M.meteofrance[0]) / 2, (M.ecmwf[1] + M.meteofrance[1]) / 2];
    const ch = chart({ x: 200, y: 200, w: 820, h: 500 }, 0, 1, 0, 100);
    grid2(ch, [0, 25, 50, 75, 100], (v) => v + ' %', [], null);
    const xs = [ch.X(0.12), ch.X(0.88)];
    txt('prévu la veille', xs[0], ch.box.y + ch.box.h + 34, { size: 22, w: 600, col: C.sec, align: 'center' });
    txt('prévu le jour même', xs[1], ch.box.y + ch.box.h + 34, { size: 22, w: 600, col: C.txt, align: 'center' });
    const u = PR(S, S.at('La veille'), S.at('aux trois') + 0.6);
    const xe = lerp(xs[0], xs[1], u), at = (p) => lerp(p[0], p[1], u);
    // gap between the day-before level (dashed) and the same-day forecast, filled grey-blue
    poly([[xs[0], ch.Y(mean[0])], [xe, ch.Y(mean[0])], [xe, ch.Y(at(mean))]], rgba('#8fb0d0', 0.35));
    line([[xs[0], ch.Y(mean[0])], [xs[1], ch.Y(mean[0])]], C.sec, 2.5, [9, 7], ON(S, 0.3));
    line([[xs[0], ch.Y(M.ecmwf[0])], [xe, ch.Y(at(M.ecmwf))]], C.wind, 2, null, 0.6);
    line([[xs[0], ch.Y(M.meteofrance[0])], [xe, ch.Y(at(M.meteofrance))]], C.hyd, 2, null, 0.6);
    line([[xs[0], ch.Y(mean[0])], [xe, ch.Y(at(mean))]], C.txt, 3.5);
    dot(xs[0], ch.Y(mean[0]), 8, C.txt); dot(xe, ch.Y(at(mean)), 8, C.txt, 12);
    legend(ch.box.x + 20, ch.box.y + 24, [['moyenne', C.txt], ['CEPMMT', C.wind], ['Météo-France', C.hyd]], { size: 20 });
    pill('≈ ' + nf(mean[0], 1) + ' %', xs[0] + 20, ch.Y(mean[0]) + 44, C.sec, { size: 28, align: 'left', alpha: ON(S, S.at('moitié') - 0.3) });
    pill('≈ ' + nf(mean[1], 1) + ' %', xs[1] - 20, ch.Y(mean[1]) - 44, C.r, { size: 30, align: 'right', alpha: u >= 0.98 ? ON(S, S.at('aux trois')) : 0 });
    txt('Part du ciel couverte (%) · 9 villes, moyenne 11–16 h, CEPMMT et Météo-France', ch.box.x - 80, ch.box.y - 46, { size: 21, w: 600, col: C.sec });
    // map with one icon per city, day before → same day (CEPMMT)
    const mb = { x: 1120, y: 190, w: 700, h: 530 }; const pr = drawFrance(mb, ON(S, 0.2, 0.6), '#c9d6e3');
    const m = ease(P(S.lt, S.at('le jour') - 0.3, S.at('le jour') + 1.2));
    for (const c of Object.keys(D.cities)) {
      const [x, y] = pr(...D.cities[c]); const [v0, v1] = D.reprise.clouds[c];
      const cl = (v) => (v < 40 ? 0 : v <= 70 ? 1 : 2);
      if (cl(v0) === cl(v1)) wIcon(x, y, v0, ON(S, 0.4), 0.9);
      else { wIcon(x, y, v0, (1 - m) * ON(S, 0.4), 0.9 * (1 - 0.2 * m)); wIcon(x, y, v1, m, 0.9 * (0.8 + 0.2 * m)); }
    }
    txt('icône = ciel prévu par ville, moyenne 11–16 h (CEPMMT)', mb.x + mb.w / 2, mb.y + mb.h + 30, { size: 20, col: C.sec, align: 'center' });
    txt(m < 0.5 ? 'prévu la veille' : 'prévu le jour même', mb.x + mb.w / 2, mb.y - 10, { size: 24, w: 700, col: m < 0.5 ? C.sec : C.txt, align: 'center' });
  }
  // t1: day before → same day → real time
  function sTimeline(S) {
    const st = [
      { x: 330, when: 'La veille', what: 'marché de la veille', sub: ['positions prises sur', 'la météo de la veille'], t: 0.2, col: C.sec },
      { x: 960, when: 'Le jour même', what: 'marché infrajournalier', sub: ['n\'en corrige', 'qu\'une partie'], t: S.at('Le jour'), col: C.g },
      { x: 1590, when: '15 h 15, temps réel', what: 'RTE', sub: ['comble le reste'], t: S.at('À 15'), col: C.r },
    ];
    const y = 250, prog = PR(S, 0.2, Math.max(1, S.at('À 15')));
    line([[st[0].x, y], [lerp(st[0].x, st[2].x, prog), y]], C.axis, 4);
    st.forEach((s, i) => {
      const k = ON(S, s.t, 0.6); if (!k) return;
      dot(s.x, y, 14, s.col, 16 * k);
      txt(s.when, s.x, y - 40, { size: 28, w: 700, col: C.txt, align: 'center', alpha: k });
      txt(s.what, s.x, y + 62, { size: 32, w: 700, col: s.col, align: 'center', alpha: k });
      s.sub.forEach((l, j) => txt(l, s.x, y + 102 + j * 32, { size: 24, col: C.sec, align: 'center', alpha: k }));
      if (i) arrow(st[i - 1].x + 30, y, s.x - 30, y, C.dis, 3, 14, k);
    });
    // illustrative bars: what is left to cover after each step
    const by = 720, H = 260, bw = 200;
    const k1 = ON(S, S.at('Le jour') + 0.6, 0.8), k2 = ON(S, S.at('À 15'), 0.8);
    ctx.save(); ctx.globalAlpha *= k1;
    rrect(st[1].x - bw / 2, by - H, bw, H, 6, null, C.sec); ctx.fillStyle = rgba(C.g, 0.35); ctx.fillRect(st[1].x - bw / 2, by - H, bw, H * 0.4);
    ctx.fillStyle = vgrad(by - H * 0.6, by, C.r, 0.75, 0.35); ctx.fillRect(st[1].x - bw / 2, by - H * 0.6, bw, H * 0.6); ctx.restore();
    txt('corrigé', st[1].x + bw / 2 + 16, by - H * 0.78, { size: 22, w: 600, col: C.g, alpha: k1 });
    txt('reste', st[1].x + bw / 2 + 16, by - H * 0.28, { size: 22, w: 600, col: C.r, alpha: k1 });
    ctx.save(); ctx.globalAlpha *= k2; ctx.fillStyle = vgrad(by - H * 0.6, by, C.r, 0.95, 0.4); ctx.fillRect(st[2].x - bw / 2, by - H * 0.6, bw, H * 0.6); ctx.restore();
    if (k2) { arrow(st[1].x + bw / 2 + 90, by - H * 0.3, st[2].x - bw / 2 - 20, by - H * 0.3, C.r, 3, 14, k2); pill('≈ ' + nf(V.reprise.imbalanceMW / 1000, 1) + ' GW à combler', st[2].x, by - H * 0.6 - 36, C.r, { size: 28, alpha: k2 }); }
    txt('schéma illustratif : la part corrigée le jour même n\'est pas chiffrée', 120, by + 50, { size: 20, col: C.dis, alpha: k1 });
  }
  // r1: merit order (illustrative)
  function sMerit(S) {
    const bx = 660, by = 730, bw = 1140, bh = 520; const kx = bw / MOW, ky = bh / 7;
    line([[bx, by], [bx + bw + 20, by]], C.axis, 2); line([[bx, by], [bx, by - bh - 10]], C.axis, 2);
    txt('moyens disponibles, du moins cher au plus cher →', bx, by + 36, { size: 21, col: C.sec, tick: true });
    txt('coût ↑', bx - 12, by - bh, { size: 20, col: C.sec, align: 'right', tick: true });
    txt('schéma illustratif', bx + 20, by - bh + 20, { size: 20, col: C.dis, tick: true });
    const xlim = bx + bw * PR(S, 0.15, Math.max(1.8, S.dur * 0.3));
    const strike = ON(S, S.at('853') - 0.3, 0.7), imp = ON(S, S.at('importe'), 0.7);
    let x = bx; const xs = [];
    MO.forEach((b, i) => {
      const w = b.w * kx, h = b.h * ky; xs.push(x);
      if (x < xlim) {
        const ww = Math.min(w, xlim - x), col = i === 5 && imp ? C.hyd : b.c;
        ctx.save(); ctx.fillStyle = vgrad(by - h, by, col, 0.95, 0.35); ctx.fillRect(x + 1, by - h, ww - 2, h); ctx.restore();
        line([[x + 1, by - h], [x + ww - 1, by - h]], col, 3);
        const la = ease(P(xlim, x + w * 0.3, x + w * 0.7));
        if (i <= 2) txt(b.n, x + w / 2, by - h - 14, { size: 24, w: 600, col: C.txt, align: 'center', alpha: la });
        else if (i <= 4) { ctx.save(); ctx.translate(x + w / 2, by - 14); ctx.rotate(-Math.PI / 2); txt(b.n, 0, 0, { size: 20, w: 700, col: C.bg, base: 'middle', alpha: la }); ctx.restore(); }
        else txt(imp ? 'importations et réserves' : 'réserves', x + w, by - h - 14, { size: 22, w: 600, col: imp ? C.hyd : C.txt, align: 'right', alpha: la });
        if (i === 2 && strike) {
          const sw = 0.853 * kx * 2, sx = x + w - sw;
          ctx.save(); ctx.globalAlpha = strike; ctx.fillStyle = '#2a3440'; ctx.fillRect(sx, by - h, sw - 2, h);
          ctx.strokeStyle = C.r; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(sx, by - h); ctx.lineTo(sx + sw - 2, by); ctx.moveTo(sx + sw - 2, by - h); ctx.lineTo(sx, by); ctx.stroke(); ctx.restore();
          leader(sx + sw / 2, by - h - 4, sx - 30, by - h - 120, C.r, strike, 0);
          pill('853 MW de gaz en grève', sx - 30, by - h - 120, C.r, { size: 26, align: 'right', alpha: strike });
        }
      }
      x += w;
    });
    const tb = ON(S, S.at('tournent') - 0.3, 0.6);
    if (tb) { const x0 = xs[3], x1 = xs[5], yb = by - 5 * ky - 22; line([[x0 + 2, yb + 10], [x0 + 2, yb], [x1 - 2, yb], [x1 - 2, yb + 10]], C.orange, 2.5, null, tb); pill('tournent déjà', x0 - 10, yb - 4, C.orange, { size: 22, align: 'right', alpha: tb }); }
    kpi(S, 'MOYENS LES PLUS CHERS, 7 DÉCEMBRE', [
      { t: S.at('fioul') - 0.3, lab: 'fioul et charbon', val: 'en service', col: C.orange, note: 'depuis le matin' },
      { t: S.at('853') - 0.3, lab: 'gaz en grève (Engie, Fos-sur-Mer)', val: '853 MW', col: C.r, hl: 1 },
      { t: S.at('importe'), lab: 'la France importe', val: 'depuis midi', col: C.hyd },
    ]);
  }
  // r2: ring, mostly from abroad
  function sRing(S) {
    const m = ease(P(S.lt, 0.2, 1.2)); drawRing(S, Math.max(m, 1e-3));
    const R = V.reprise, tot = R.imbalanceMW, A0 = -Math.PI / 2, ang = (v) => A0 + 2 * Math.PI * v / tot;
    const lab = (a, c, l1, l2, t, al) => {
      const k = ON(S, t); if (!k) return; const r = RING.r + 16;
      const x0 = RING.x + Math.cos(a) * r, y0 = RING.y + Math.sin(a) * r;
      const x1 = RING.x + Math.cos(a) * (r + 60) + (al === 'left' ? 30 : -30), y1 = RING.y + Math.sin(a) * (r + 60);
      leader(x0, y0, x1, y1, c, k, 5); const tx = x1 + (al === 'left' ? 10 : -10);
      txt(l1, tx, y1 - 4, { size: 26, w: 700, col: c, align: al, alpha: k, knock: true });
      txt(l2, tx, y1 + 28, { size: 22, col: C.sec, align: al, alpha: k, knock: true });
    };
    lab(ang(R.afrrImportMW / 2), C.y, 'réserve importée par PICASSO', '≈ ' + nf(R.afrrImportMW) + ' MW', S.at('PICASSO') - 0.3, 'left');
    lab(ang(R.afrrImportMW + R.emergency1515MW / 2), C.hyd, 'secours des voisins', '≈ ' + nf(R.emergency1515MW) + ' MW', S.at('secours') - 0.3, 'left');
    lab(ang(R.afrrImportMW + R.emergency1515MW + (tot - R.afrrImportMW - R.emergency1515MW) / 2), '#8fa3b8', 'réserves françaises', '', S.at('ses réserves'), 'right');
    const k = ON(S, S.at('l\'étranger'));
    txt('à combler à 15 h 15', RING.x, RING.y + 66, { size: 22, col: C.sec, align: 'center', alpha: 1 - k });
    txt('en grande partie', RING.x, RING.y + 66, { size: 24, w: 700, col: C.txt, align: 'center', alpha: k });
    txt('de l\'étranger', RING.x, RING.y + 96, { size: 24, col: C.sec, align: 'center', alpha: k });
    ctx.save(); ctx.globalAlpha *= k; ctx.strokeStyle = C.txt; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(RING.x, RING.y, RING.r + 10, A0, ang(R.afrrImportMW + R.emergency1515MW)); ctx.stroke(); ctx.restore();
    kpi(S, 'MANQUE À 15 H 15 : ≈ 4,3 GW', [
      { t: S.at('PICASSO') - 0.3, lab: 'réserve importée par PICASSO', val: nf(R.afrrImportMW) + ' MW', col: C.y, hl: 1 },
      { t: S.at('secours') - 0.3, lab: 'secours des voisins', val: '≈ ' + nf(R.emergency1515MW) + ' MW', col: C.hyd },
    ]);
  }
  // p1: aFRR price (log)
  function sAfrr(S) {
    const ch = chart(CH, 8, 18, 100, 22000, { log: true });
    grid2(ch, [100, 200, 500, 1000, 2000, 5000, 15000], (v) => nf(v), [8, 10, 12, 14, 16, 18], hh, { unit: '€/MWh', vlines: 1 });
    const a0 = ON(S, S.at('d\'ordinaire') - 0.3, 0.6);
    ctx.save(); ctx.globalAlpha = a0 * 0.22; ctx.fillStyle = C.g; ctx.fillRect(ch.box.x, ch.Y(270), ch.box.w, ch.Y(160) - ch.Y(270)); ctx.restore();
    txt('d\'ordinaire ≈ 200 €/MWh', ch.box.x + 16, ch.Y(160) + 26, { size: 22, w: 600, col: C.g, alpha: a0 });
    const a1 = ON(S, S.at('maximum') - 0.3, 0.6);
    line([[ch.box.x, ch.Y(15000)], [ch.box.x + ch.box.w, ch.Y(15000)]], C.r, 2, [10, 8], a1);
    txt('15 000 €/MWh : maximum autorisé', ch.box.x + 16, ch.Y(15000) - 14, { size: 22, w: 600, col: C.r, alpha: a1 });
    const tr = lerp(8, 18, PR(S, 0.15, BEND(S)));
    const segs = qpts(ch, D.afrr, { step: true, upto: tr, from: 8, to: 18 });
    areaS(ch, segs, C.y, 0.4); lines(segs, C.y, 3);
    legend(ch.box.x + 460, ch.Y(15000) - 22, [['prix de l\'énergie de réserve secondaire, France', C.y]], { size: 20 });
    const b = tr > 15.4 ? ON(S, S.at('14 458') - 0.3) : 0;
    if (b) { const x = ch.X(15.375), y = ch.Y(D.chk.afrr1515); leader(x, y, x - 60, ch.Y(3000), C.r, b, 8); pill(nf(D.chk.afrr1515) + ' €/MWh à 15 h 15', x - 60, ch.Y(3000), C.r, { size: 30, align: 'right', alpha: b }); }
    kpi(S, 'RÉSERVE SECONDAIRE (PICASSO), FRANCE', [
      { t: S.at('14 458') - 0.3, lab: '7 décembre, 15 h 15', val: nf(D.chk.afrr1515) + ' €/MWh', col: C.r, hl: 1 },
      { t: S.at('maximum') - 0.3, lab: 'maximum autorisé des offres', val: '15 000 €/MWh' },
    ]);
  }
  // p2: offers sorted by price, need line moving right (illustrative)
  const OFF = (() => { const out = []; let x = 0; const p = [];
    for (let i = 0; i < 26; i++) p.push(Math.round(90 * Math.pow(7, i / 25)));
    p.push(900, 1300, 1900, 2800, 4000, 5600, 7600, 10000, 12400, 14458, 15000);
    p.forEach((v, i) => { const w = i < 26 ? 1 + 0.6 * ((i * 37) % 5) / 4 : 0.9; out.push({ x0: x, x1: x + w, v }); x += w; });
    return { b: out, tot: x }; })();
  function sOffers(S) {
    const ch = chart({ x: 220, y: 185, w: 1560, h: 470 }, 0, OFF.tot, 0, 16500);
    grid2(ch, [0, 5000, 10000, 15000], (v) => nf(v), [], null, { unit: '€/MWh' });
    txt('offres de réserve, classées de la moins chère à la plus chère →', ch.box.x, ch.box.y + ch.box.h + 34, { size: 21, col: C.sec });
    txt('schéma illustratif', ch.box.x + ch.box.w, ch.box.y + ch.box.h + 34, { size: 20, col: C.dis, align: 'right' });
    line([[ch.box.x, ch.Y(15000)], [ch.box.x + ch.box.w, ch.Y(15000)]], C.r, 2, [10, 8]);
    txt('maximum autorisé : 15 000 €/MWh', ch.box.x + 16, ch.Y(15000) - 12, { size: 21, w: 600, col: C.r });
    const build = PR(S, 0.2, Math.max(1.5, S.at('la dernière') - 0.3)) * OFF.tot;
    const xA = OFF.tot * 0.42, xF = OFF.tot * 0.7;
    const mv = ease(P(S.lt, S.at('la France'), S.at('jusqu') + 0.4));
    const xn = S.lt < S.at('la France') ? xA : lerp(xA, OFF.tot - 0.45, mv);
    const showN = ON(S, S.at('la dernière') - 0.3, 0.6);
    for (const o of OFF.b) {
      if (o.x0 > build) break;
      const on = showN && o.x0 < xn; const col = on ? C.y : '#5b6f86';
      const x0 = ch.X(o.x0) + 1, x1 = ch.X(Math.min(o.x1, build)) - 1, y = ch.Y(Math.max(o.v, 120));
      ctx.save(); ctx.fillStyle = vgrad(y, ch.Y(0), col, 0.9, 0.3); ctx.fillRect(x0, y, x1 - x0, ch.Y(0) - y); ctx.restore();
    }
    if (showN) {
      const cur = OFF.b.find((o) => xn >= o.x0 && xn < o.x1) || OFF.b[OFF.b.length - 1];
      const X = ch.X(xn), Y = ch.Y(Math.max(cur.v, 120));
      line([[X, ch.box.y - 10], [X, ch.Y(0)]], C.txt, 3, [10, 7], showN);
      txt('besoin', X + 10, ch.box.y + 10, { size: 22, w: 700, col: C.txt, alpha: showN });
      line([[ch.box.x, Y], [X, Y]], C.r, 2, [6, 5], showN);
      dot(X, Y, 9, C.r, 16);
      pill('la dernière offre appelée fixe le prix pour tous', X - 30, Math.min(Y - 40, ch.Y(9000)), C.r, { size: 24, align: 'right', alpha: showN });
      const kb = ON(S, S.at('la France'), 0.6), yb = ch.Y(0) + 66;
      if (kb) {
        const xa = ch.X(0), xb = ch.X(Math.min(xn, xF)), xc = ch.X(xn);
        ctx.save(); ctx.globalAlpha *= kb; ctx.fillStyle = C.hyd; ctx.fillRect(xa, yb - 8, xb - xa, 10); if (xc > xb) { ctx.fillStyle = C.wind; ctx.fillRect(xb, yb - 8, xc - xb, 10); } ctx.restore();
        txt('besoin de la France', xa, yb + 30, { size: 21, w: 600, col: C.hyd, alpha: kb });
        if (xc > xb + 20) txt('+ besoin de l\'Allemagne', xb + 10, yb + 30, { size: 21, w: 600, col: C.wind, alpha: kb });
      }
    }
  }
  // p3: imbalance price = average, below the marginal price
  function sAvg(S) {
    const ax = { x: 220, w: 1560, y: 470 }; const X = (v) => ax.x + v / 15000 * ax.w;
    const a = ON(S, 0.1, 0.6);
    line([[ax.x, ax.y], [ax.x + ax.w, ax.y]], C.axis, 3, null, a);
    for (const v of [0, 10000, 15000]) { line([[X(v), ax.y], [X(v), ax.y + 10]], C.dis, 2, null, a); txt(nf(v) + (v === 15000 ? ' €/MWh' : ''), X(v), ax.y + 38, { size: 20, col: C.dis, align: v === 15000 ? 'right' : 'center', alpha: a, tick: true }); }
    const k1 = ON(S, 0.3, 0.6);
    dot(X(D.chk.afrr1515), ax.y, 12, C.y, 18 * k1);
    leader(X(D.chk.afrr1515), ax.y, X(D.chk.afrr1515) - 20, ax.y - 110, C.y, k1, 0);
    pill('dernière offre appelée (PICASSO) : ' + nf(D.chk.afrr1515) + ' €/MWh', X(D.chk.afrr1515) - 20, ax.y - 110, C.y, { size: 26, align: 'right', alpha: k1 });
    const k2 = ON(S, S.at('tout') - 0.3, 0.6);
    dot(X(857), ax.y, 10, C.orange, 12 * k2);
    leader(X(857), ax.y, X(857) + 10, ax.y - 200, C.orange, k2, 0);
    pill('autres énergies activées par RTE, dont 857 €/MWh', X(857) + 10, ax.y - 200, C.orange, { size: 24, align: 'left', alpha: k2 });
    txt('et le secours des voisins, à un prix non publié', X(857) + 24, ax.y - 150, { size: 21, col: C.sec, alpha: k2 });
    const m = ease(P(S.lt, S.at('la moyenne') - 0.2, S.at('d\'où') + 0.4));
    if (m) {
      const xv = lerp(X(D.chk.afrr1515), X(D.chk.imb1515), m);
      line([[xv, ax.y - 30], [xv, ax.y + 140]], C.r, 3, null, ON(S, S.at('la moyenne') - 0.2));
      dot(xv, ax.y, 11, C.r, 18);
      pill('moyenne = prix des écarts' + (m > 0.97 ? ' : ' + nf(D.chk.imb1515) + ' €/MWh' : ''), xv - 14, ax.y + 150, C.r, { size: 30, align: 'left', alpha: ON(S, S.at('la moyenne') - 0.2) });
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
    c1: { draw: (S) => sPrice(S, 1), anim: 2, fam: 'prix' }, c2: { draw: (S) => sPrice(S, 2), anim: 1, fam: 'prix' }, c3: { draw: sTwo, anim: 3 },
    e1: { draw: sCons, anim: 3 }, e2: { draw: sTemp, anim: 2 }, s1: { draw: sSolar, anim: 3 }, s2: { draw: sClouds, anim: 3 },
    a1: { draw: sGap, anim: 3 }, a2: { draw: drawW2, anim: 5 }, t1: { draw: sTimeline, anim: 4 },
    r1: { draw: sMerit, anim: 3 }, r2: { draw: sRing, anim: 2 }, p1: { draw: sAfrr, anim: 3 }, p2: { draw: sOffers, anim: 6 }, p3: { draw: sAvg, anim: 3 },
    f1: { draw: drawQ, anim: 6 },
    g1: { draw: (S) => drawGP(S, 1), anim: 3, fam: 'parc' }, g2: { draw: (S) => drawGP(S, 2), anim: 3, fam: 'parc' }, g3: { draw: (S) => drawGP(S, 3), anim: 2, fam: 'parc' },
    k1: { draw: (S) => drawK(S, 2), anim: 2, fam: 'fin' }, k2: { draw: (S) => drawK(S, 4), anim: 1, fam: 'fin' },
  };
  const ACTS = [
    ['Le constat', ['c1', 'c2', 'c3']], ['Erreur n° 1 : la consommation', ['e1', 'e2']], ['Erreur n° 2 : le solaire', ['s1', 's2']],
    ['Les deux erreurs s\'additionnent', ['a1', 'a2']], ['Pourquoi ce n\'est pas corrigé à temps', ['t1']], ['Comment RTE comble le manque', ['r1', 'r2']],
    ['Le prix', ['p1', 'p2', 'p3']], ['Le réseau a tenu', ['f1']], ['Ce que ça coûte', ['g1', 'g2', 'g3']], ['Conclusion', ['k1', 'k2']],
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
  ];
  for (const [act, ids] of ACTS) {
    // v14: no full-page act cards, the act title stays in the header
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
      console.error('fragment not found in ' + it.id + ': ' + frag); return 0;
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
    const pi = TL.items[TL.items.indexOf(it) - 1];
    const same = pi && SCENES[pi.id] && SCENES[it.id] && SCENES[pi.id].fam && SCENES[pi.id].fam === SCENES[it.id].fam;
    const fadeIn = it.start === 0 || same ? 1 : ease(P(lt, 0, 0.35)), fadeOut = 1 - ease(P(lt, it.dur - 0.25, it.dur));
    if (it.kind === 'end') { drawEnd(lt, it.dur); return; }
    drawHeader(it.act);
    if (it.kind === 'title') {
      rrect(TALL.x, TALL.y, TALL.w, TALL.h, 12, C.panel, '#151f2a');
      ctx.save(); ctx.beginPath(); ctx.rect(TALL.x, TALL.y, TALL.w, TALL.h - 44); ctx.clip();
      pushIn(TALL, lt / it.dur); ctx.globalAlpha = fadeIn * fadeOut;
      drawTitle(lt, it.dur);
      ctx.restore();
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

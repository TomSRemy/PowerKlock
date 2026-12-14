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
  const vig = new Image(); vig.src = 'vignette_equilibrage.png';
  await new Promise((ok) => { vig.onload = ok; vig.onerror = ok; });
  await Promise.all(['400', '600', '700'].map((w) => document.fonts.load(`${w} 40px Outfit`)));
  await document.fonts.ready;
  const CAP = Object.fromEntries(D.captions);
  const EU = await (await fetch('../../data/geo/europe_simple.json')).json();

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
    let { size = 26, w = 400, col = C.txt, align = 'left', base = 'alphabetic', alpha = 1, tick = false, knock = false, ls = 0 } = o;
    if (alpha <= 0.002) return 0;
    if (!o.small && size < 26) size = 26;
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
  const BEND = (S) => Math.max(2.0, Math.min(S.dur * 0.7, 3.2)); // charts finish building early, under the first caption line // charts keep building until ~80 % of the scene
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
    for (const v of yt) { const y = Y(v); ctx.strokeStyle = C.grid; ctx.beginPath(); ctx.moveTo(box.x, y); ctx.lineTo(box.x + box.w, y); ctx.stroke(); txt(fy(v), box.x - 14, y, { size: 30, col: C.dis, align: 'right', base: 'middle', tick: true }); }
    if (o.vlines) for (const v of xt) { const x = X(v); ctx.strokeStyle = rgba(C.grid, 0.7); ctx.beginPath(); ctx.moveTo(x, box.y); ctx.lineTo(x, box.y + box.h); ctx.stroke(); }
    ctx.strokeStyle = C.axis; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(box.x, box.y + box.h); ctx.lineTo(box.x + box.w, box.y + box.h); ctx.stroke();
    if (fx) for (const v of xt) txt(fx(v), X(v), box.y + box.h + 38, { size: 30, col: C.dis, align: 'center', tick: true });
    if (o.unit) txt(o.unit, box.x - 14, box.y - 20, { size: 30, col: C.sec, align: 'right', w: 600, tick: true });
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
    const size = o.size || 26, a = o.alpha ?? 1; let cx = x;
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

  const RING = { x: 960, y: 455, r: 235, t: 62 };
  function ringArc(a0, a1, col, ring = RING, alpha = 1) {
    ctx.save(); ctx.globalAlpha *= alpha; ctx.beginPath(); ctx.arc(ring.x, ring.y, ring.r, a0, a1); ctx.arc(ring.x, ring.y, ring.r - ring.t, a1, a0, true); ctx.closePath(); ctx.fillStyle = col; ctx.fill(); ctx.restore();
  }

  // ================= v15 (texte/texte_final.md): one idea per screen, annotations on the chart, ≥ 26 px =================
  const FW = { x: 210, y: 185, w: 1610, h: 540 };            // full-width chart (no side column)
  const HRS = [0, 3, 6, 9, 12, 15, 18, 21, 24];
  const hAxis = (ch, xs, y) => { for (const v of xs) txt(hh(v), ch.X(v), y ?? ch.box.y + ch.box.h + 38, { size: 30, col: C.dis, align: 'center', tick: true }); };
  const g1 = (v) => nf(Math.abs(v) / 1000, 1);
  const lerpBox = (a, b, u) => ({ x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), w: lerp(a.w, b.w, u), h: lerp(a.h, b.h, u) });
  const V15 = D.v15, MET = D.meteo;
  const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  function panelTitle(box, items, a = 1) { let x = box.x; for (const [s, col, w] of items) x += txt(s, x, box.y - 16, { size: 30, w: w || 600, col, alpha: a, tick: true }) + 14; }

  // ---------- title page
  function drawTitle(lt, dur) {
    const ch = chart({ x: 80, y: 660, w: 1760, h: 360 }, 0, 24, 0, 5000);
    const tr = lerp(0, 24, lin(P(lt, 0.1, Math.min(dur * 0.8, 4.2)))), segs = qpts(ch, V15.priceShort, { step: true, upto: tr });
    const all = qpts(ch, V15.priceShort, { step: true, upto: 24 }); lines(all, C.r, 2, null, 0.22 * ease(P(lt, 0, 0.6)));
    areaS(ch, segs, C.r, 0.3); lines(segs, C.r, 2.5, null, 0.7);
    if (tr > 15.5) dot(ch.X(15.375), ch.Y(D.chk.imb1515), 9, C.r, 22);
    const a = ease(P(lt, 0.2, 0.9)), b = ease(P(lt, 0.7, 1.4)), c = ease(P(lt, 1.1, 1.8));
    txt('Pourquoi les écarts ont-ils coûté', W / 2, 360, { size: 66, w: 700, col: C.txt, align: 'center', alpha: a });
    txt('4 711 €/MWh', W / 2, 450, { size: 80, w: 700, col: C.y, align: 'center', alpha: b });
    txt('le 7 décembre à 15 h 15 ?', W / 2, 535, { size: 62, w: 700, col: C.y, align: 'center', alpha: c });
  }

  // ---------- 1. price curve (c1, c2)
  function priceChart(S, phase) {
    const ch = chart(FW, 0, 24, 0, 5000);
    grid2(ch, [0, 1000, 2000, 3000, 4000, 5000], (v) => nf(v), HRS, hh, { unit: '€/MWh' });
    const tr = phase === 1 ? lerp(0, 24, PR(S, 0.15, BEND(S))) : 24;
    if (phase === 2) {
      const k = ON(S, 0.3, 1.0), x0 = ch.X(V.qh1000From), x1 = lerp(x0, ch.X(V.qh1000To), ease(P(S.lt, 0.3, 2.0)));
      ctx.save(); ctx.fillStyle = rgba(C.sec, 0.16 * k); ctx.fillRect(x0, ch.box.y, x1 - x0, ch.box.h); ctx.restore();
      const yb = ch.box.y + 26; line([[x0, yb + 10], [x0, yb], [x1, yb], [x1, yb + 10]], C.txt, 2.5, null, k);
    }
    line([[ch.box.x, ch.Y(1000)], [ch.box.x + ch.box.w, ch.Y(1000)]], C.r, 1.5, [6, 6], 0.6);
    const da = qpts(ch, D.da, { step: true, upto: tr }), im = qpts(ch, V15.priceShort, { step: true, upto: tr });
    areaS(ch, da, C.sec, 0.16); areaS(ch, im, C.r, 0.5);
    lines(da, C.txt, 2.5); lines(im, C.r, 3);
    legend(ch.box.x + 30, ch.Y(2900), [['prix des écarts', C.r], ['prix fixé la veille', C.txt, null, 1]], { size: 26 });
    const xp = ch.X(15.375), yp = ch.Y(D.chk.imb1515), yd = ch.Y(D.chk.da1515);
    if (phase === 1) {
      const a = tr > 15.5 ? ON(S, S.at('4 711') - 0.5) : 0;
      const v = Math.round(lerp(D.chk.da1515, D.chk.imb1515, ease(P(S.lt, S.at('4 711') - 0.5, S.at('4 711') + 0.7))));
      if (a) { leader(xp, yp, xp - 60, yp + 40, C.r, a, 8); pill(nf(v) + ' €/MWh · prix provisoire, encore révisable par RTE', xp - 60, yp + 40, C.r, { size: 28, align: 'right', alpha: a }); }
      const b = tr > 15.5 ? ON(S, S.at('333') - 0.3) : 0;
      if (b) { leader(xp, yd, ch.X(19.8), ch.Y(1800), C.txt, b); pill('333 €/MWh, fixé la veille', ch.X(19.8), ch.Y(1800), C.txt, { size: 28, alpha: b }); }
      const k7 = tr > 20 ? ON(S, S.at('La veille') - 0.2, 0.7) : 0;
      if (k7) { const x0 = ch.X(V.qh1000From), x1 = ch.X(V.qh1000To), yb = ch.box.y + 26;
        ctx.save(); ctx.fillStyle = rgba(C.sec, 0.14 * k7); ctx.fillRect(x0, ch.box.y, x1 - x0, ch.box.h); ctx.restore();
        line([[x0, yb + 10], [x0, yb], [x1, yb], [x1, yb + 10]], C.txt, 2.5, null, k7);
        pill('plus de 7 h au-dessus de 1 000 €/MWh, jamais vu depuis 2016', ch.X(8.6), ch.Y(3500), C.y, { size: 30, alpha: k7 }); }
    } else {
      dot(xp, yp, 8, C.r, 14);
      const k = ON(S, S.at('plus de 7'), 0.6), xm = (ch.X(V.qh1000From) + ch.X(V.qh1000To)) / 2;
      pill('plus de 7 h au-dessus de 1 000 €/MWh', xm, ch.box.y - 4, C.txt, { size: 28, alpha: k });
      const j = ON(S, S.at('du jamais'), 0.6);
      pill('du jamais vu depuis au moins 2016', ch.X(5), ch.Y(3800), C.y, { size: 30, alpha: j });
    }
  }
  // c1b: bought in advance vs real; difference = imbalance, paid to RTE (illustrative)
  function drawC1b(S) {
    const base = 690, k = 2.6, xs = [400, 720], hb = 150 * k * 0.6, hr = 150 * k * 0.8, bw = 240;
    const a1 = ON(S, 0.2, 0.7), a2 = ON(S, S.at('La différence') - 0.6, 0.7), a3 = ON(S, S.at('Celui qui') - 0.3, 0.7);
    txt('un acteur du marché, pour un quart d\'heure', xs[0] - bw / 2, 210, { size: 28, w: 600, col: C.sec, alpha: a1 });
    ctx.save(); ctx.globalAlpha *= a1; ctx.fillStyle = vgrad(base - hb, base, C.hyd, 0.95, 0.4); ctx.fillRect(xs[0] - bw / 2, base - hb * a1, bw, hb * a1); ctx.restore();
    txt('acheté à l\'avance', xs[0], base + 44, { size: 28, w: 700, col: C.hyd, align: 'center', alpha: a1 });
    const u = PR(S, S.at('La différence') - 0.6, S.at('La différence') + 1.2);
    ctx.save(); ctx.globalAlpha *= a2; ctx.fillStyle = vgrad(base - hr, base, C.txt, 0.85, 0.35); ctx.fillRect(xs[1] - bw / 2, base - hr * u, bw, hr * u); ctx.restore();
    txt('réellement consommé', xs[1], base + 44, { size: 28, w: 700, col: C.txt, align: 'center', alpha: a2 });
    if (u > 0.99) {
      const y0 = base - hr, y1 = base - hb; line([[xs[0] - bw / 2, y1], [xs[1] + bw / 2, y1]], C.sec, 2, [6, 6], a2);
      ctx.save(); ctx.globalAlpha *= a2; ctx.fillStyle = rgba(C.r, 0.8); ctx.fillRect(xs[1] - bw / 2, y0, bw, y1 - y0); ctx.restore();
      line([[xs[1] + bw / 2 + 20, y0], [xs[1] + bw / 2 + 30, y0], [xs[1] + bw / 2 + 30, y1], [xs[1] + bw / 2 + 20, y1]], C.r, 3, null, a2);
      pill('écart : il manque', xs[1] + bw / 2 + 50, (y0 + y1) / 2, C.r, { size: 30, align: 'left', alpha: a2 });
    }
    if (a3) {
      const bx = 1480, by = 430;
      arrow(xs[1] + bw / 2 + 330, (base - hr + base - hb) / 2, bx - 20, by, C.r, 5, 22, a3);
      ctx.save(); ctx.globalAlpha *= a3; rrect(bx, by - 90, 320, 180, 14, '#121a23', C.r); ctx.restore();
      txt('RTE', bx + 160, by - 10, { size: 56, w: 700, col: C.txt, align: 'center', alpha: a3 });
      txt('payé au prix des écarts', bx + 160, by + 46, { size: 26, w: 600, col: C.r, align: 'center', alpha: a3 });
    }
  }
  // c3: two errors announced
  const CARDS = [{ x: 80, y: 150, w: 860, h: 620 }, { x: 980, y: 150, w: 860, h: 620 }];
  const cardBox = (c) => ({ x: c.x + 120, y: c.y + 150, w: c.w - 160, h: c.h - 230 });
  function drawCard(c, title, k) {
    ctx.save(); ctx.globalAlpha *= k; rrect(c.x, c.y, c.w, c.h, 12, '#111a23'); ctx.fillStyle = C.y; ctx.fillRect(c.x, c.y, 5, c.h); ctx.restore();
    txt(title, c.x + 40, c.y + 62, { size: 36, w: 700, col: C.txt, alpha: k });
  }
  function drawC3(S) {
    const k1 = ON(S, S.at('deux fois') - 1.2, 0.6), k2 = ON(S, S.at('deux fois') - 0.4, 0.6);
    const tr = lerp(0, 24, PR(S, S.at('deux fois') - 1.2, S.dur * 0.85));
    if (k1) { drawCard(CARDS[0], '1 · la consommation', k1); ctx.save(); ctx.globalAlpha *= k1; consPanel(cardBox(CARDS[0]), tr, 1, 0, true); ctx.restore(); }
    if (k2) { drawCard(CARDS[1], '2 · le solaire', k2); ctx.save(); ctx.globalAlpha *= k2; solarPanel(cardBox(CARDS[1]), tr, 1, 0, true); ctx.restore(); }
    const q = 1 - ON(S, S.at('deux fois') - 1.4, 0.6);
    if (q > 0) txt('La veille, tout le monde s\'engage sur les prévisions', W / 2, 460, { size: 44, w: 700, col: C.sec, align: 'center', alpha: q * ON(S, 0.3, 0.6) });
  }

  // ---------- panels shared by the forecast sequence
  function consPanel(box, tr, a, ann, small) {
    const ch = chart(box, 0, 24, 40000, 88000);
    ctx.save(); ctx.globalAlpha *= a;
    grid2(ch, small ? [50000, 70000] : [40000, 50000, 60000, 70000, 80000], (v) => nf(v / 1000) + ' GW', HRS, null, { vlines: 1 });
    if (!small) panelTitle(box, [['Consommation', C.txt], ['— réalisée', C.txt, 400], ['- - prévue la veille', C.sec, 400]]);
    const real = qpts(ch, D.cons, { upto: tr });
    areaS(ch, real, C.txt, 0.08);
    fillBetween(ch, D.cons, D.consFc, tr, C.r, 0.55, 9);
    lines(qpts(ch, D.consFc, { upto: tr }), C.sec, 2.5, [9, 7]);
    lines(real, C.txt, 3);
    if (small) hAxis(ch, [0, 12, 24]);
    if (ann > 0 && tr >= 14) {
      const x = ch.X(14), y1 = ch.Y(D.cons[56]), y0 = ch.Y(D.consFc[56]);
      line([[x, ch.box.y], [x, ch.box.y + ch.box.h]], C.y, 1.5, [6, 6], ann * 0.8);
      arrow(x, y0, x, y1 + 2, C.r, 4, 14, ann);
      leader(x, (y0 + y1) / 2, ch.X(10.5), ch.Y(52000), C.r, ann, 0);
      pill('14 h : + 7,2 GW par rapport à la prévision', ch.X(10.5), ch.Y(52000), C.r, { size: 32, align: 'right', alpha: ann });
    }
    ctx.restore(); return ch;
  }
  function solarPanel(box, tr, a, ann, small) {
    const ch = chart(box, 0, 24, 0, 11000);
    ctx.save(); ctx.globalAlpha *= a;
    grid2(ch, small ? [0, 5000, 10000] : [0, 3000, 6000, 9000], (v) => nf(v / 1000) + ' GW', HRS, null, { vlines: 1 });
    if (!small) panelTitle(box, [['Solaire', C.sol], ['— réalisé', C.sol, 400], ['- - prévu la veille', rgba(C.sol, 0.75), 400]]);
    const real = qpts(ch, D.solar, { upto: tr });
    areaS(ch, real, C.sol, 0.45);
    fillBetween(ch, D.solarFc, D.solar, tr, C.r, 0.55, 6);
    lines(qpts(ch, D.solarFc, { upto: tr }), C.sol, 2.5, [9, 7], 0.8);
    lines(real, C.sol, 3);
    if (small) hAxis(ch, [0, 12, 24]);
    if (ann > 0 && tr >= 14) {
      const x = ch.X(14), y = ch.Y(D.chk.solar14), yf = ch.Y(D.chk.solarFc14);
      line([[x, ch.box.y], [x, ch.box.y + ch.box.h]], C.y, 1.5, [6, 6], ann * 0.8);
      dot(x, yf, 7, C.sol); dot(x, y, 8, C.r, 12);
      leader(x, y, ch.X(15.6), ch.Y(10300), C.r, ann, 0);
      pill('14 h : 5,8 GW produits, 9,3 GW prévus', ch.X(15.6), ch.Y(10300), C.r, { size: 32, align: 'left', alpha: ann });
    }
    ctx.restore(); return ch;
  }
  function gapPanel(box, trC, trS, a) {
    const ch = chart(box, 0, 24, -2000, 12000);
    ctx.save(); ctx.globalAlpha *= a;
    grid2(ch, [0, 5000, 10000], (v) => nf(v / 1000) + ' GW', HRS, null, { vlines: 1 });
    panelTitle(box, [['Écart aux prévisions de la veille', C.txt], ['consommation', C.r, 400], ['+ solaire', C.sol, 400]]);
    const cons = D.gapCons.map((v) => Math.max(0, v ?? 0));
    const stack = cons.map((v, q) => v + Math.max(0, D.gapSolar[q] ?? 0));
    fillBetween(ch, cons, cons.map(() => 0), trC, C.r, 0.65, 0, (p, q) => p >= q);
    fillBetween(ch, stack, cons, trS, C.sol, 0.7, 0, (p, q) => p > q);
    if (trS > 0.1) lines(qpts(ch, D.gap, { upto: trS }), C.txt, 2.5);
    ctx.restore(); return ch;
  }
  // e1: consumption (grows out of the c3 card)
  function drawE1(S) {
    const u = ease(P(S.lt, 0, 0.9)); const box = lerpBox(cardBox(CARDS[0]), FW, u);
    const sv = 1 - ease(P(S.lt, 0, 0.4));
    if (u < 1) { drawCard(CARDS[1], '2 · le solaire', sv); ctx.save(); ctx.globalAlpha *= sv; solarPanel(cardBox(CARDS[1]), 24, 1, 0, true); ctx.restore(); drawCard(CARDS[0], '1 · la consommation', 1 - u); }
    const ch = consPanel(box, 24, 1, ON(S, S.at('7,2') - 0.4), u < 0.6);
    if (u >= 0.6) hAxis(ch, HRS);
  }
  // e2: chart moves left, temperature map on the right, then the evening
  const TB = { x: 210, y: 185, w: 860, h: 540 }, TMAP = { x: 1130, y: 160, w: 700, h: 600 };
  function tempDelta(c) { const P_ = MET.models.ecmwf_ifs025[c]; return avg(P_.temperature_2m.slice(14, 16)) - avg(P_.temperature_2m_previous_day1.slice(14, 16)); }
  function drawE2(S) {
    const u = ease(P(S.lt, 0, 0.9)); const box = lerpBox(FW, TB, u);
    const ch = consPanel(box, 24, 1, 0); hAxis(ch, [0, 6, 12, 18, 24]);
    const ev = 0;
    if (ev) { ctx.save(); ctx.fillStyle = rgba(C.hyd, 0.14 * ev); ctx.fillRect(ch.X(17.5), ch.box.y, ch.X(24) - ch.X(17.5), ch.box.h); ctx.restore(); pill('la nuit tombée, l\'écart dure', ch.X(20.7), ch.Y(48000), C.hyd, { size: 28, alpha: ev, tc: C.txt }); }
    const a = ON(S, 0.5, 0.7); const pr = drawFrance(TMAP, a, C.wind);
    const names = Object.keys(D.cities), ds = names.map(tempDelta);
    names.forEach((c, i) => {
      const [x, y] = pr(...D.cities[c]); const d = ds[i], k = ON(S, S.at('froid') + i * 0.08, 0.5);
      const t = clamp(-d / 2.2); ctx.save(); ctx.globalAlpha *= k * a;
      dot(x, y, 14 + 14 * t, `rgba(${Math.round(lerp(140, 60, t))},${Math.round(lerp(160, 140, t))},${Math.round(lerp(190, 246, t))},0.9)`); ctx.restore();
    });
    txt('température prévue le jour même − la veille, 14–15 h', TMAP.x + TMAP.w / 2, TMAP.y - 4, { size: 26, w: 600, col: C.sec, align: 'center', alpha: a });
    const mean = avg(ds), k1 = ON(S, S.at('plus froid') - 0.2, 0.6), k2 = ON(S, S.at('jusqu') - 0.2, 0.6);
    const k3 = 0;
    pill('en moyenne ' + nf(mean, 1) + ' °C', TMAP.x + TMAP.w / 2, TMAP.y + TMAP.h + 10, C.wind, { size: 28, alpha: k1 * (1 - ev) * (1 - k3) });
    const imin = ds.indexOf(Math.min(...ds)), [mx, my] = pr(...D.cities[names[imin]]);
    leader(mx, my, mx + 70, my - 70, C.wind, k2 * (1 - ev), 0); pill('jusqu\'à ' + nf(ds[imin], 1) + ' °C (' + names[imin] + ')', mx + 70, my - 70, C.wind, { size: 28, align: 'left', alpha: k2 * (1 - ev) });
    pill('chaque degré en moins : ≈ + 2,4 GW (RTE)', TMAP.x + TMAP.w / 2, TMAP.y + TMAP.h + 10, C.y, { size: 28, alpha: k3 * (1 - ev) });
  }
  // s1 / s2: solar, then the clouds
  function drawS1(S) { const ch = solarPanel(FW, lerp(0, 24, PR(S, 0.15, BEND(S) * 0.7)), 1, ON(S, S.at('5,8') - 0.4)); hAxis(ch, HRS); }
  const CB = { x: 210, y: 200, w: 900, h: 520 }, CMAP = { x: 1180, y: 170, w: 660, h: 580 };
  function cloudMean(key, h) { return avg(['ecmwf_ifs025', 'meteofrance_seamless'].map((m) => avg(Object.keys(D.cities).map((c) => MET.models[m][c][key][h])))); }
  function drawS2(S) {
    const ch = chart(CB, 8, 18, 0, 100);
    grid2(ch, [0, 25, 50, 75, 100], (v) => v + ' %', [8, 10, 12, 14, 16, 18], hh, { vlines: 1 });
    panelTitle(CB, [['Part du ciel couverte', C.txt], ['- - prévue la veille', C.sec, 400], ['— le jour même', C.txt, 400]]);
    const prev = [], same = []; for (let h = 8; h <= 18; h++) { prev.push([ch.X(h), ch.Y(cloudMean('cloud_cover_previous_day1', h))]); same.push([ch.X(h), ch.Y(cloudMean('cloud_cover', h))]); }
    const u = PR(S, 0.3, S.at('couvert aux') + 0.6), n = Math.max(2, Math.round(lerp(1, 11, u)));
    const pv = prev.slice(0, n), sm = same.slice(0, n);
    poly([...sm, ...pv.slice().reverse()], vgrad(CB.y, CB.y + CB.h, '#8fb0d0', 0.5, 0.15));
    line(pv, C.sec, 3, [9, 7]); line(sm, C.txt, 3.5);
    const a = ON(S, S.at('moitié') - 0.4, 0.6), b = ON(S, S.at('couvert aux') - 0.4, 0.6);
    const v0 = cloudMean('cloud_cover_previous_day1', 14), v1 = cloudMean('cloud_cover', 14);
    if (n >= 7) { dot(ch.X(14), ch.Y(v0), 7, C.sec); dot(ch.X(14), ch.Y(v1), 8, C.txt, 12); }
    pill('veille : ≈ ' + nf(Math.round(v0)) + ' % à 14 h', ch.X(14), ch.Y(v0) + 48, C.sec, { size: 28, alpha: n >= 7 ? a : 0 });
    pill('jour même : ≈ ' + nf(Math.round(v1)) + ' %', ch.X(14), ch.Y(v1) - 46, C.txt, { size: 28, alpha: n >= 7 ? b : 0 });
    const pr = drawFrance(CMAP, ON(S, 0.2, 0.6), '#c9d6e3');
    const m = ease(P(S.lt, S.at('le jour même') - 0.3, S.at('le jour même') + 1.3));
    for (const c of Object.keys(D.cities)) {
      const [x, y] = pr(...D.cities[c]);
      const mv = (key) => avg(['ecmwf_ifs025', 'meteofrance_seamless'].map((mm) => MET.models[mm][c][key][14]));
      const c0 = mv('cloud_cover_previous_day1'), c1 = mv('cloud_cover'), cl = (v) => (v < 40 ? 0 : v <= 70 ? 1 : 2);
      if (cl(c0) === cl(c1)) wIcon(x, y, c0, ON(S, 0.4), 1.1);
      else { wIcon(x, y, c0, (1 - m) * ON(S, 0.4), 1.1); wIcon(x, y, c1, m, 1.1); }
    }
    txt(m < 0.5 ? 'ciel prévu à 14 h, la veille' : 'ciel prévu à 14 h, le jour même', CMAP.x + CMAP.w / 2, CMAP.y + CMAP.h + 40, { size: 26, w: 600, col: m < 0.5 ? C.sec : C.txt, align: 'center' });
  }
  function wIcon(x, y, v, a, s = 1) {
    if (a <= 0.01) return;
    ctx.save(); ctx.globalAlpha *= a; ctx.translate(x, y); ctx.scale(s, s);
    const sun = (cx, cy, r) => { ctx.fillStyle = C.sol; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill(); ctx.strokeStyle = C.sol; ctx.lineWidth = 3; for (let i = 0; i < 8; i++) { const t = i * Math.PI / 4; ctx.beginPath(); ctx.moveTo(cx + Math.cos(t) * (r + 5), cy + Math.sin(t) * (r + 5)); ctx.lineTo(cx + Math.cos(t) * (r + 11), cy + Math.sin(t) * (r + 11)); ctx.stroke(); } };
    const cloud = (cx, cy, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(cx - 12, cy + 4, 11, 0, 7); ctx.arc(cx + 2, cy - 4, 15, 0, 7); ctx.arc(cx + 16, cy + 4, 11, 0, 7); ctx.fill(); ctx.fillRect(cx - 12, cy + 2, 28, 13); };
    if (v < 40) sun(0, 0, 13); else if (v <= 70) { sun(-8, -8, 11); cloud(6, 6, '#dfe8f1'); } else cloud(0, 0, '#b8c6d4');
    ctx.restore();
  }
  // a1: the two gap areas stack into one
  function drawA1(S) {
    const tC = lerp(0, 24, PR(S, 0.1, 2.0)), tS = lerp(0, 24, PR(S, S.at('moins de') - 0.3, S.at('plus de 10') + 0.3));
    const ch = gapPanel(FW, tC, tS, 1); hAxis(ch, HRS);
    const md = ON(S, S.at('En journée') - 0.4, 0.6);
    lines(qpts(ch, D.gapOthersMedianAbs, { upto: 24 }), C.sec, 2.5, [8, 7], md);
    const k = tS >= 14 ? ON(S, S.at('plus de 10') - 0.4) : 0;
    if (k) { const x = ch.X(14), y = ch.Y(D.chk.gap14); leader(x, y, ch.X(18.6), ch.Y(10500), C.r, k); pill('≈ ' + g1(V.b3.total) + ' GW à 14 h', ch.X(18.6), ch.Y(10500), C.r, { size: 32, align: 'left', alpha: k }); }
    pill('× ' + nf(Math.round(D.chk.times)) + ' l\'erreur habituelle (médiane, 1er–12 déc.)', ch.X(5), ch.Y(4600), C.sec, { size: 28, alpha: md, tc: C.txt });
  }
  // a2: arrows (illustrative)
  function drawA2(S) {
    const rows = [
      { y: 170, lab: 'Un jour ordinaire', dirs: [1, -1, 0.8, -1, -0.6, 1, -0.8, 0.9], tot: 'elles se compensent', col: C.g, t: S.at('D\'habitude') - 0.8 },
      { y: 470, lab: 'Le 7 décembre', dirs: [1, 1, 1, 1, 1, 1, 1, 1], tot: 'elles s\'alignent', col: C.r, t: S.at('Là,') - 0.6 },
    ];
    const L = 95, X0 = 720;
    rows.forEach((r, ri) => {
      const k = ON(S, ri ? r.t : 0.2, 0.6); if (!k) return;
      ctx.save(); ctx.globalAlpha *= k; rrect(80, r.y - 20, 1760, 270, 10, '#111a23'); ctx.fillStyle = r.col; ctx.fillRect(80, r.y - 20, 5, 270); ctx.restore();
      txt(r.lab, 130, r.y + 110, { size: 42, w: 700, col: C.txt, alpha: k });
      line([[X0, r.y - 4], [X0, r.y + 228]], C.axis, 2, null, k);
      const t0 = r.t, per = ri ? (S.dur * 0.82 - t0) / 10 : (rows[1].t - t0) / 10; let x = X0;
      r.dirs.forEach((d, i) => { const u = ease(P(S.lt, t0 + i * per, t0 + (i + 1.2) * per)); if (u) arrow(x, r.y + 10 + i * 20, x + d * L * u, r.y + 10 + i * 20, d > 0 ? C.wind : C.sol, 7, 18); x += d * L; });
      const u = ease(P(S.lt, t0 + 8 * per, t0 + 9.5 * per));
      if (u) { const end = X0 + r.dirs.reduce((p, q) => p + q, 0) * L, yy = r.y + 200; arrow(X0, yy, lerp(X0, end, u), yy, r.col, ri ? 14 : 9, ri ? 32 : 22); pill(r.tot, Math.max(end, X0 + 140) + 34, yy, r.col, { size: 30, align: 'left', alpha: u }); }
    });
  }
  // t1: timeline + day-before vs same-day forecast
  function drawT1(S) {
    const st = [{ x: 330, when: 'La veille', what: 'engagements sur les prévisions', col: C.sec, t: 0.2 },
      { x: 960, when: 'Le jour même', what: 'prévisions meilleures, rachats difficiles', col: C.g, t: S.at('Le jour même') - 0.3 },
      { x: 1590, when: 'Temps réel', what: 'RTE comble le reste', col: C.r, t: S.dur * 0.82 }];
    const y = 200, prog = PR(S, 0.2, S.dur * 0.85);
    line([[st[0].x, y], [lerp(st[0].x, st[2].x, prog), y]], C.axis, 4);
    st.forEach((s, i) => { const k = ON(S, s.t, 0.6); if (!k) return; dot(s.x, y, 14, s.col, 16 * k); txt(s.when, s.x, y - 34, { size: 32, w: 700, col: C.txt, align: 'center', alpha: k }); txt(s.what, s.x, y + 54, { size: 28, w: 600, col: s.col, align: 'center', alpha: k }); });
    const ch = chart({ x: 210, y: 330, w: 1610, h: 380 }, 6, 22, 55000, 88000);
    const k = ON(S, S.at('Le jour même') - 0.3, 0.7); if (!k) return;
    ctx.save(); ctx.globalAlpha *= k;
    grid2(ch, [60000, 70000, 80000], (v) => nf(v / 1000) + ' GW', [6, 10, 14, 18, 22], hh, { vlines: 1 });
    const tr = lerp(6, 22, PR(S, S.at('Le jour même'), S.at('sous-estime') + 1.5));
    fillBetween(ch, D.cons, D.consFc, tr, C.r, 0.3, 9); fillBetween(ch, D.cons, V.consFcJ, tr, C.orange, 0.55, 9);
    lines(qpts(ch, D.consFc, { upto: tr, from: 6, to: 22 }), C.sec, 2.5, [9, 7]);
    lines(qpts(ch, V.consFcJ, { upto: tr, from: 6, to: 22 }), C.orange, 3, [3, 6]);
    lines(qpts(ch, D.cons, { upto: tr, from: 6, to: 22 }), C.txt, 3);
    legend(ch.box.x + 24, ch.box.y + 34, [['réalisée', C.txt], ['prévue la veille', C.sec, [9, 7]], ['prévue le jour même (RTE)', C.orange, [3, 6]]], { size: 26 });
    ctx.restore();
    const a = tr >= 15 ? ON(S, S.at('sous-estime') - 0.3) : 0;
    if (a) { const x = ch.X(15), y1 = ch.Y(D.cons[60]), y0 = ch.Y(V.consFcJ[60]); line([[x, y0], [x, y1]], C.orange, 5, null, a); leader(x, (y0 + y1) / 2, ch.X(18.5), ch.Y(62000), C.orange, a, 0); pill('jour même (RTE) : encore ≈ ' + nf(Math.round(V.errJ15 / 1000)) + ' GW sous la réalité à 15 h', ch.X(18.5), ch.Y(62000), C.orange, { size: 28, alpha: a }); }
  }
  // t2: balance + shortage on the grid (RTE) against the day-before forecast error
  const BAL = { x: 520, y: 470 };
  function balance(tilt, k, blockA, blockXY) {
    const L = 300; ctx.save(); ctx.globalAlpha *= k; ctx.translate(BAL.x, BAL.y);
    ctx.fillStyle = C.axis; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-40, 180); ctx.lineTo(40, 180); ctx.closePath(); ctx.fill();
    ctx.rotate(tilt); ctx.strokeStyle = C.sec; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(-L, 0); ctx.lineTo(L, 0); ctx.stroke();
    ctx.fillStyle = C.g; ctx.fillRect(-L - 60, -16, 120, 14); ctx.fillStyle = C.r; ctx.fillRect(L - 60, -16, 120, 14);
    ctx.restore();
    const ly = BAL.y + 230; txt('production', BAL.x - L, ly, { size: 28, w: 600, col: C.g, align: 'center', alpha: k }); txt('consommation', BAL.x + L, ly, { size: 28, w: 600, col: C.r, align: 'center', alpha: k });
    dot(BAL.x, BAL.y, 10, C.txt);
  }
  const BLOCK = { w: 200, h: 150 };
  function drawBlock(x, y, a, s = 1) { if (a <= 0.01) return; ctx.save(); ctx.globalAlpha *= a; ctx.fillStyle = vgrad(y - BLOCK.h * s, y, C.r, 0.95, 0.55); ctx.fillRect(x - BLOCK.w * s / 2, y - BLOCK.h * s, BLOCK.w * s, BLOCK.h * s); ctx.restore(); txt('≈ 4,3 GW', x, y - BLOCK.h * s / 2 + 12 * s, { size: Math.max(26, 44 * s), w: 700, col: C.txt, align: 'center', alpha: a }); }
  function drawT2(S) {
    const k = ON(S, 0.2, 0.6), drop = ease(P(S.lt, S.at('c\'est à RTE') - 0.5, S.at('c\'est à RTE') + 0.6));
    const tilt = 0.16 * drop; balance(tilt, k);
    const bx = BAL.x + 300 * Math.cos(tilt), by = BAL.y + 300 * Math.sin(tilt) - 18;
    drawBlock(bx, lerp(180 + BLOCK.h, by, drop), ON(S, S.at('manque sur') - 0.3, 0.6));
    const ch = chart({ x: 1010, y: 200, w: 810, h: 470 }, 10, 19, 0, 11000);
    const a = ON(S, S.at('En début') - 0.6, 0.7); if (!a) return;
    ctx.save(); ctx.globalAlpha *= a;
    grid2(ch, [0, 5000, 10000], (v) => nf(v / 1000) + ' GW', [10, 13, 16, 19], hh, { vlines: 1 });
    const tr = lerp(10, 19, PR(S, S.at('En début') - 0.4, S.at('4,3') + 0.4));
    lines(qpts(ch, D.gap, { upto: tr, from: 10, to: 19 }), C.sec, 2.5, [8, 7]);
    const sm = qpts(ch, V15.shortMW, { step: true, upto: tr, from: 10, to: 19 }); areaS(ch, sm, C.r, 0.6); lines(sm, C.r, 3);
    legend(ch.box.x + 10, ch.box.y - 16, [['manque sur le réseau (RTE)', C.r], ['erreur des prévisions de la veille', C.sec, [8, 7], 1]], { size: 26 });
    ctx.restore();
    const b = tr >= 15.4 ? ON(S, S.at('4,3') - 0.4) : 0;
    if (b) { const x = ch.X(15.375), y = ch.Y(V15.shortMW[61]); leader(x, y, x + 40, ch.Y(1800), C.r, b, 7); pill('4,3 GW à 15 h 15', x + 40, ch.Y(1800), C.r, { size: 30, align: 'left', alpha: b }); }
  }
  // r1: ring (the block turns into the ring)
  const SEC = 1950; // aide d'urgence des voisins à 15 h 15 (RTE, tso_mutual_emergency 487,5 MWh)
  function ring15(S, u, ring = RING, scale = 1, labels = true) {
    const tot = V.reprise.imbalanceMW, A0 = -Math.PI / 2, ang = (v) => A0 + 2 * Math.PI * v / tot;
    ctx.save(); ctx.beginPath(); ctx.arc(ring.x, ring.y, ring.r, 0, 7); ctx.arc(ring.x, ring.y, ring.r - ring.t, 7, 0, true); ctx.fillStyle = '#16212c'; ctx.fill(); ctx.restore();
    const f = u.fill, s = u.split;
    ringArc(A0, A0 + 2 * Math.PI * f, C.r, ring, 1 - s);
    if (s > 0) { ringArc(A0 + 0.012, ang(SEC) - 0.012, C.hyd, ring, s); ringArc(ang(SEC) + 0.012, A0 + 2 * Math.PI - 0.012, '#5b6f86', ring, s); }
    const la = ease(P(f, 0.7, 1));
    txt('4,3 GW', ring.x, ring.y + 4 * scale, { size: Math.max(26, 72 * scale), w: 700, col: C.r, align: 'center', base: 'middle', alpha: la });
    if (scale >= 1) txt('manque à 15 h 15', ring.x, ring.y + 62, { size: 26, col: C.sec, align: 'center', alpha: la });
    return ang;
  }
  function drawR1(S) {
    const u = ease(P(S.lt, 0, 1.0));
    drawBlock(lerp(BAL.x + 300, RING.x, u), lerp(BAL.y - 18, RING.y + 75, u), 1 - ease(P(u, 0.3, 0.75)), 1 - 0.5 * u);
    const sp = ON(S, S.at('Une bonne part') - 0.5, 0.9), ang = ring15(S, { fill: u, split: sp });
    const la = (a, r, dx, dy) => [RING.x + Math.cos(a) * r, RING.y + Math.sin(a) * r, RING.x + Math.cos(a) * r + dx, RING.y + Math.sin(a) * r + dy];
    const k1 = ON(S, S.at('des producteurs') - 0.3, 0.6) * (1 - sp) + sp;
    let [x0, y0, x1, y1] = la(ang((SEC + V.reprise.imbalanceMW) / 2), RING.r + 14, -40, -40);
    leader(x0, y0, x1, y1, '#8fa3b8', k1, 5); pill('moyens français et réserves, dont PICASSO', x1, y1, '#8fa3b8', { size: 28, align: 'right', alpha: k1, tc: C.txt });
    [x0, y0, x1, y1] = la(ang(SEC / 2), RING.r + 14, 80, 0);
    const k2 = ON(S, S.at('aide d\'urgence') - 0.3, 0.6);
    leader(x0, y0, x1, y1, C.hyd, k2, 5); pill('aide d\'urgence des voisins ≈ 1,95 GW', x1, y1, C.hyd, { size: 28, align: 'left', alpha: k2, tc: C.txt });
    const k3 = ON(S, S.at('par PICASSO') - 0.3, 0.6);
    pill('PICASSO : les réserves automatiques échangées en Europe', RING.x, RING.y - RING.r - 50, C.y, { size: 28, alpha: k3 });
  }
  // r2: merit order (illustrative)
  const MO = [
    { n: 'nucléaire', w: 46, h: 1.0, c: C.nuc }, { n: 'hydraulique', w: 12, h: 1.9, c: C.hyd },
    { n: 'gaz', w: 10, h: 3.0, c: C.gas }, { n: 'charbon', w: 3.2, h: 4.0, c: C.orange }, { n: 'fioul', w: 3.2, h: 5.0, c: C.r },
    { n: 'importations', w: 9, h: 6.4, c: '#5b6f86' },
  ];
  const MOW = MO.reduce((a, b) => a + b.w, 0);
  function drawR2(S) {
    const bx = 260, by = 730, bw = 1540, bh = 520, kx = bw / MOW, ky = bh / 7;
    line([[bx, by], [bx + bw + 20, by]], C.axis, 2); line([[bx, by], [bx, by - bh - 10]], C.axis, 2);
    txt('moyens disponibles, du moins cher au plus cher →', bx, by + 40, { size: 26, col: C.sec, tick: true });
    txt('coût ↑', bx - 14, by - bh + 10, { size: 26, col: C.sec, align: 'right', tick: true });
    const xlim = bx + bw * PR(S, 0.15, Math.max(1.8, S.dur * 0.3));
    const imp = ON(S, S.at('la France importe') - 0.3, 0.7), tb = ON(S, S.at('fioul') - 0.3, 0.6), strike = ON(S, S.at('853') - 0.4, 0.7);
    let x = bx; const xs = [];
    MO.forEach((b, i) => {
      const w = b.w * kx, h = b.h * ky; xs.push(x);
      if (x < xlim) {
        const ww = Math.min(w, xlim - x), on = (i === 5 && imp) || ((i === 3 || i === 4) && tb), col = i === 5 && imp ? C.hyd : b.c;
        ctx.save(); ctx.fillStyle = vgrad(by - h, by, col, on ? 1 : 0.8, 0.3); ctx.fillRect(x + 1, by - h, ww - 2, h); ctx.restore();
        line([[x + 1, by - h], [x + ww - 1, by - h]], col, 3);
        const la = ease(P(xlim, x + w * 0.3, x + w * 0.7));
        if (i <= 2 || i === 5) txt(b.n, x + w / 2, by - h - 16, { size: 28, w: 600, col: i === 5 && imp ? C.hyd : C.txt, align: 'center', alpha: la });
        else { ctx.save(); ctx.translate(x + w / 2, by - 16); ctx.rotate(-Math.PI / 2); txt(b.n, 0, 0, { size: 26, w: 700, col: C.bg, base: 'middle', alpha: la }); ctx.restore(); }
        if (i === 2 && strike) {
          const sw = 0.853 * kx * 2, sx = x + w - sw;
          ctx.save(); ctx.globalAlpha = strike; ctx.fillStyle = '#2a3440'; ctx.fillRect(sx, by - h, sw - 2, h);
          ctx.strokeStyle = C.r; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(sx, by - h); ctx.lineTo(sx + sw - 2, by); ctx.moveTo(sx + sw - 2, by - h); ctx.lineTo(sx, by); ctx.stroke(); ctx.restore();
          leader(sx + sw / 2, by - h - 4, sx - 40, by - h - 110, C.r, strike, 0);
          pill('853 MW de gaz en grève', sx - 40, by - h - 110, C.r, { size: 30, align: 'right', alpha: strike });
        }
      }
      x += w;
    });
    if (tb) { const x0 = xs[3], x1 = xs[5], yb = by - 5 * ky - 26; line([[x0 + 2, yb + 10], [x0 + 2, yb], [x1 - 2, yb], [x1 - 2, yb + 10]], C.orange, 3, null, tb); pill('fioul et charbon tournent depuis le matin', x0 - 16, yb - 50, C.orange, { size: 28, align: 'right', alpha: tb }); }
    if (imp) pill('la France importe', xs[5] + MO[5].w * kx / 2, by - 6.4 * ky / 2, C.hyd, { size: 26, alpha: imp, tc: C.txt });
  }
  // ---------- 7. price: p0 afternoon, p1 PICASSO, p2 offers, p3 average
  const PB = { x: 210, y: 190, w: 1610, h: 310 }, MB = { x: 210, y: 590, w: 1610, h: 165 };
  function drawP0(S) {
    const ch = chart(PB, 12, 19, 0, 5000), mh = chart(MB, 12, 19, 0, 8000);
    grid2(ch, [0, 2500, 5000], (v) => nf(v), [12, 13, 14, 15, 16, 17, 18, 19], null, { unit: '€/MWh', vlines: 1 });
    const band = ON(S, S.at('entre 700') - 0.4, 0.6);
    ctx.save(); ctx.fillStyle = rgba(C.y, 0.14 * band); ctx.fillRect(ch.box.x, ch.Y(1700), ch.box.w, ch.Y(700) - ch.Y(1700)); ctx.restore();
    txt('700 – 1 700 €/MWh', ch.box.x + 16, ch.Y(700) - 14, { size: 26, w: 700, col: C.y, alpha: band });
    const tr = lerp(12, 19, PR(S, 0.2, Math.max(2, S.at('Mais'))));
    const ps = qpts(ch, V15.priceShort, { step: true, upto: tr, from: 12, to: 19 }); areaS(ch, ps, C.r, 0.5); lines(ps, C.r, 3);
    panelTitle(PB, [['Prix des écarts, acteurs en manque', C.r]]);
    grid2(mh, [0, 5000], (v) => nf(v / 1000) + ' GW', [12, 13, 14, 15, 16, 17, 18, 19], hh, { vlines: 1 });
    panelTitle(MB, [['Manque sur le réseau (RTE)', C.r]]);
    const ms = qpts(mh, V15.shortMW, { step: true, upto: tr, from: 12, to: 19 }); areaS(mh, ms, C.r, 0.55); lines(ms, C.r, 2.5);
    const a = tr > 15.5 ? ON(S, S.at('4 711') - 0.4) : 0, b = ON(S, S.at('15 h 30') - 0.4), c = ON(S, S.at('14 h 15') - 0.4);
    if (a) { const x = ch.X(15.375), y = ch.Y(V15.priceShort[61]); leader(x, y, x - 50, y + 20, C.r, a, 7); pill('4 711 €/MWh à 15 h 15', x - 50, y + 20, C.r, { size: 30, align: 'right', alpha: a }); }
    if (b && tr > 15.75) { const x = ch.X(15.625), y = ch.Y(V15.priceShort[62]); leader(x, y, x + 60, y + 30, C.r, b, 7); pill(nf(Math.round(V15.priceShort[62])) + ' €/MWh à 15 h 30', x + 60, y + 30, C.r, { size: 28, align: 'left', alpha: b }); }
    if (c) { const x = mh.X(14.25), y = mh.Y(V15.shortMW[57]); dot(x, y, 7, C.r, 12); leader(x, y, x + 60, mh.Y(7000), C.r, c, 0); pill('manque le plus fort : 4,7 GW à 14 h 15', x + 60, mh.Y(7000), C.r, { size: 28, align: 'left', alpha: c }); }
  }
  function drawP1(S) {
    const ch = chart(FW, 10, 18, 100, 22000, { log: true });
    grid2(ch, [100, 200, 500, 1000, 2000, 5000, 15000], (v) => nf(v), [10, 12, 14, 16, 18], hh, { unit: '€/MWh', vlines: 1 });
    const a0 = ON(S, S.at('D\'ordinaire') - 0.3, 0.6);
    ctx.save(); ctx.globalAlpha = a0 * 0.22; ctx.fillStyle = C.g; ctx.fillRect(ch.box.x, ch.Y(270), ch.box.w, ch.Y(150) - ch.Y(270)); ctx.restore();
    txt('d\'ordinaire ≈ 200 €/MWh', ch.box.x + 16, ch.Y(150) + 32, { size: 28, w: 700, col: C.g, alpha: a0 });
    const a1 = ON(S, S.at('plafond') - 0.3, 0.6);
    line([[ch.box.x, ch.Y(15000)], [ch.box.x + ch.box.w, ch.Y(15000)]], C.r, 2.5, [10, 8], a1);
    txt('plafond européen : 15 000 €/MWh', ch.box.x + ch.box.w - 10, ch.Y(15000) + 36, { align: 'right', size: 28, w: 700, col: C.r, alpha: a1 });
    const tr = lerp(10, 18, PR(S, 0.15, BEND(S)));
    const segs = qpts(ch, D.afrr, { step: true, upto: tr, from: 10, to: 18 }); areaS(ch, segs, C.y, 0.4); lines(segs, C.y, 3);
    panelTitle(FW, [['Prix de l\'énergie de réserve automatique sur PICASSO, France', C.y]]);
    const hb = tr > 15 ? ON(S, S.at('déjà autour') - 0.3) : 0;
    if (hb) { const x0 = ch.X(14), x1 = ch.X(15), y = ch.Y(2600); line([[x0, y + 10], [x0, y], [x1, y], [x1, y + 10]], C.y, 2.5, null, hb); pill('1 400 à 2 000 €/MWh', (x0 + x1) / 2, y - 34, C.y, { size: 28, alpha: hb }); }
    const b = tr > 15.4 ? ON(S, S.at('14 458') - 0.4) : 0;
    if (b) { const x = ch.X(15.375), y = ch.Y(D.chk.afrr1515); leader(x, y, x + 70, ch.Y(4300), C.r, b, 8); pill(nf(D.chk.afrr1515) + ' €/MWh à 15 h 15', x + 70, ch.Y(4300), C.r, { size: 30, align: 'left', alpha: b }); }
  }
  const OFF = (() => { const out = []; let x = 0; const p = [];
    for (let i = 0; i < 26; i++) p.push(Math.round(90 * Math.pow(7, i / 25)));
    p.push(900, 1300, 1900, 2800, 4000, 5600, 7600, 10000, 12400, 14458, 15000);
    p.forEach((v, i) => { const w = i < 26 ? 1 + 0.6 * ((i * 37) % 5) / 4 : 0.9; out.push({ x0: x, x1: x + w, v }); x += w; });
    return { b: out, tot: x }; })();
  function drawP2(S) {
    // left: France and Germany pay the same PICASSO price at 15 h 15 and 15 h 30
    const lc = chart({ x: 210, y: 200, w: 560, h: 470 }, 13, 17, 100, 22000, { log: true });
    grid2(lc, [200, 1000, 5000, 15000], (v) => nf(v), [13, 15, 17], hh, { vlines: 1 });
    panelTitle(lc.box, [['France', C.y], ['Allemagne', C.wind, 400]]);
    const k = ON(S, S.at('l\'Allemagne') - 1.0, 0.8);
    const fr = [], de = []; for (const [q, f, d] of V15.picasso) { const h = q / 4; if (h >= 17) continue; if (f != null) fr.push([[lc.X(h), lc.Y(f)], [lc.X(h + 0.25), lc.Y(f)]]); if (d != null) de.push([[lc.X(h), lc.Y(d)], [lc.X(h + 0.25), lc.Y(d)]]); }
    line(fr.flat(), C.y, 3.5); line(de.flat(), C.wind, 2.5, [7, 5], k);
    pill('même prix : 14 458 €/MWh', lc.X(15), lc.Y(5200), C.txt, { size: 28, alpha: ON(S, S.at('exactement') - 0.3) });
    // right: offers sorted by price (illustrative), the need of the whole zone moves right
    const ch = chart({ x: 900, y: 200, w: 920, h: 470 }, 0, OFF.tot, 0, 16500);
    grid2(ch, [0, 5000, 10000, 15000], (v) => nf(v), [], null, { unit: '€/MWh' });
    txt('offres classées par prix (schéma illustratif) →', ch.box.x, ch.box.y + ch.box.h + 40, { size: 26, col: C.sec });
    const build = PR(S, 0.2, Math.max(1.5, S.at('et la dernière') - 0.2)) * OFF.tot;
    const xA = OFF.tot * 0.34, mv = ease(P(S.lt, S.at('La demande') - 0.3, S.at('les plus chères') + 0.3));
    const xn = lerp(xA, OFF.tot - 0.45, mv), showN = ON(S, S.at('et la dernière') - 0.3, 0.6);
    for (const o of OFF.b) {
      if (o.x0 > build) break;
      const col = showN && o.x0 < xn ? C.y : '#5b6f86';
      const x0 = ch.X(o.x0) + 1, x1 = ch.X(Math.min(o.x1, build)) - 1, y = ch.Y(Math.max(o.v, 120));
      ctx.save(); ctx.fillStyle = vgrad(y, ch.Y(0), col, 0.9, 0.3); ctx.fillRect(x0, y, x1 - x0, ch.Y(0) - y); ctx.restore();
    }
    if (showN) {
      const cur = OFF.b.find((o) => xn >= o.x0 && xn < o.x1) || OFF.b[OFF.b.length - 1];
      const X = ch.X(xn), Y = ch.Y(Math.max(cur.v, 120));
      line([[X, ch.box.y - 10], [X, ch.Y(0)]], C.txt, 3, [10, 7], showN);
      line([[ch.box.x, Y], [X, Y]], C.r, 2, [6, 5], showN); dot(X, Y, 9, C.r, 16);
      pill('la dernière offre appelée fixe le prix', X - 24, Math.min(Y - 44, ch.Y(9000)), C.r, { size: 28, align: 'right', alpha: showN });
      const kb = ON(S, S.at('1,5') - 0.3, 0.6), yb = ch.Y(0) + 80, xF = Math.min(xn, xA);
      if (kb) { ctx.save(); ctx.globalAlpha *= kb; ctx.fillStyle = C.y; ctx.fillRect(ch.X(0), yb - 10, ch.X(xF) - ch.X(0), 12); if (xn > xA) { ctx.fillStyle = C.wind; ctx.fillRect(ch.X(xA), yb - 10, ch.X(xn) - ch.X(xA), 12); } ctx.restore();
        txt('France ≈ 1,5 GW', ch.X(0), yb + 34, { size: 26, w: 700, col: C.y, alpha: kb });
        if (xn > xA + 3) txt('+ Allemagne et zone reliée', ch.X(xA) + 10, yb + 34, { size: 26, w: 700, col: C.wind, alpha: kb }); }
    }
  }
  function drawP3(S) {
    // generic blocks of energy activated by RTE (no price, no composition)
    const bx = 260, bw = 1400, by = 230, bh = 130, ws = [0.12, 0.09, 0.2, 0.07, 0.16, 0.11, 0.25];
    const kb = ON(S, S.at('l\'énergie activée') - 0.6, 0.6); let x = bx;
    ws.forEach((w, i) => { const hot = i === 4; const k = kb * ON(S, S.at('l\'énergie activée') - 0.6 + i * 0.12, 0.4); ctx.save(); ctx.globalAlpha *= k; ctx.fillStyle = vgrad(by, by + bh, hot && ON(S, S.at('La réserve') - 0.3) > 0 ? C.y : '#5b6f86', 0.95, 0.5); ctx.fillRect(x + 2, by, w * bw - 4, bh); ctx.restore(); x += w * bw; });
    txt('énergie activée par RTE à 15 h 15', bx, by - 20, { size: 28, w: 700, col: C.sec, alpha: kb });
    const hx = bx + (0.12 + 0.09 + 0.2 + 0.07 + 0.08) * bw, ka = ON(S, S.at('La réserve') - 0.3, 0.6);
    pill('réserve au prix fort : une partie seulement', hx, by + bh + 44, C.y, { size: 28, alpha: ka });
    // price axis and cursor
    const ax = { x: 260, w: 1400, y: 560 }, X = (v) => ax.x + v / 15000 * ax.w;
    line([[ax.x, ax.y], [ax.x + ax.w, ax.y]], C.axis, 3);
    for (const v of [0, 5000, 10000, 15000]) { line([[X(v), ax.y], [X(v), ax.y + 10]], C.dis, 2); txt(nf(v) + (v === 15000 ? ' €/MWh' : ''), X(v), ax.y + 44, { size: 26, col: C.dis, align: v === 15000 ? 'right' : 'center', tick: true }); }
    dot(X(D.chk.afrr1515), ax.y, 12, C.y, 16);
    pill('14 458 : dernière offre PICASSO', X(D.chk.afrr1515), ax.y - 56, C.y, { size: 28, align: 'right', alpha: 1 - ON(S, S.at('d\'où') - 0.3) * 0.6 });
    const m1 = ease(P(S.lt, S.at('la moyenne') - 0.2, S.at('la moyenne') + 1.4)), pmp = V15.pmpUp[61];
    const m2 = ease(P(S.lt, S.at('majorée') - 0.2, S.at('majorée') + 0.8));
    if (m1) {
      const xv = lerp(X(D.chk.afrr1515), X(pmp), m1) + (X(D.chk.imb1515) - X(pmp)) * m2;
      line([[xv, ax.y - 30], [xv, ax.y + 90]], C.r, 3); dot(xv, ax.y, 11, C.r, 18);
      if (m1 > 0.97 && m2 < 0.05) pill('moyenne pondérée : ' + nf(Math.round(pmp)) + ' €/MWh', xv, ax.y + 120, C.sec, { size: 28, tc: C.txt });
      if (m2 > 0.97) pill('+ ≈ 5 % : ' + nf(Math.round(D.chk.imb1515)) + ' €/MWh, le prix des écarts', xv - 14, ax.y + 120, C.r, { size: 32, align: 'left' });
    }
  }
  // ---------- 8. frequency + dial
  const DIAL = { x: 1530, y: 440, r: 230, v0: 49.0, v1: 50.2 };
  const dAng = (v) => (150 + 240 * (v - DIAL.v0) / (DIAL.v1 - DIAL.v0)) * Math.PI / 180;
  function drawF1(S) {
    const box = { x: 210, y: 190, w: 980, h: 520 };
    const ch = chart(box, 0, 18000, 49.85, 50.1);
    grid2(ch, [49.85, 49.9, 49.95, 50, 50.05, 50.1], (v) => nf(v, 2), [0, 7200, 14400], (s) => hh(12 + s / 3600), { vlines: 1, unit: 'Hz' });
    ctx.save(); ctx.fillStyle = rgba(C.g, 0.12); ctx.fillRect(box.x, ch.Y(50.05), box.w, ch.Y(49.95) - ch.Y(50.05)); ctx.restore();
    const cur = lerp(0, 18000, PR(S, 0.2, BEND(S)));
    const n = FBINS.length, top = [], bot = [];
    for (let i = 0; i < n; i++) { const s = (i + 0.5) / n * 18000; if (s > cur) break; const b = FBINS[i]; if (!b) continue; top.push([ch.X(s), ch.Y(50 + b[1] / 1000)]); bot.push([ch.X(s), ch.Y(50 + b[0] / 1000)]); }
    if (bot.length > 1) {
      const y50 = ch.Y(50);
      ctx.save(); ctx.beginPath(); ctx.rect(box.x, y50, box.w, box.y + box.h - y50); ctx.clip(); poly([[bot[0][0], y50], ...bot, [bot[bot.length - 1][0], y50]], vgrad(y50, box.y + box.h, C.r, 0.15, 0.6)); ctx.restore();
      ctx.save(); ctx.beginPath(); ctx.rect(box.x, box.y, box.w, y50 - box.y); ctx.clip(); poly([[top[0][0], y50], ...top, [top[top.length - 1][0], y50]], vgrad(box.y, y50, C.g, 0.5, 0.1)); ctx.restore();
      poly([...top, ...bot.slice().reverse()], C.txt, 0.9); line(bot, C.txt, 1.5);
    }
    const vCur = 50 + (FM[Math.min(17999, Math.floor(cur))] ?? 0) / 1000;
    line([[ch.X(cur), box.y], [ch.X(cur), box.y + box.h]], C.y, 1.5, [6, 6], 0.8);
    const D_ = DIAL, ri = D_.r - 46;
    const band = (v0, v1, col, al) => { ctx.save(); ctx.beginPath(); ctx.arc(D_.x, D_.y, D_.r, dAng(v0), dAng(v1)); ctx.arc(D_.x, D_.y, ri, dAng(v1), dAng(v0), true); ctx.closePath(); ctx.fillStyle = rgba(col, al); ctx.fill(); ctx.restore(); };
    band(49.0, 50.2, '#16212c', 1); band(49.0, 49.8, C.r, 0.45); band(49.8, 49.95, C.orange, 0.4); band(49.95, 50.05, C.g, 0.6);
    for (const v of [49.0, 49.4, 49.8, 50.2]) { const a = dAng(v), c = Math.cos(a), s = Math.sin(a); line([[D_.x + c * (D_.r + 4), D_.y + s * (D_.r + 4)], [D_.x + c * (D_.r + 16), D_.y + s * (D_.r + 16)]], C.dis, 2); txt(nf(v, 1), D_.x + c * (D_.r + 48), D_.y + s * (D_.r + 48), { size: 26, col: C.dis, align: 'center', base: 'middle', tick: true }); }
    const dl = 0;
    pill('49,0 Hz : premières coupures automatiques', D_.x - 30, D_.y + 186, C.r, { size: 26, alpha: dl });
    const an = dAng(vCur);
    line([[D_.x, D_.y], [D_.x + Math.cos(an) * (D_.r - 20), D_.y + Math.sin(an) * (D_.r - 20)]], C.y, 6); dot(D_.x, D_.y, 14, C.y, 16);
    txt(nf(vCur, 3) + ' Hz', D_.x, D_.y + 100, { size: 52, w: 700, col: C.y, align: 'center' });
    const ma = cur >= FMIN_S ? ON(S, S.at('49,889') - 0.4, 0.6) : 0;
    if (ma) { const x = ch.X(FMIN_S), y = ch.Y(D.chk.freqMin); leader(x, y, x - 50, y - 10, C.y, ma, 7); pill('49,889 Hz vers 14 h 50', x - 50, y - 10, C.y, { size: 28, align: 'right', alpha: ma }); }
    const pn = ON(S, S.at('plage normale') - 0.4, 0.6);
    txt('plage normale', box.x + box.w - 16, ch.Y(49.95) + 36, { size: 30, w: 700, col: C.g, align: 'right', alpha: pn });
    const hs = (t) => { const [a, b, c] = t.split(':').map(Number); return (a - 12) * 3600 + b * 60 + c; };
    const s0 = hs(D.chk.freqLongestFrom), s1 = hs(D.chk.freqLongestTo), kd = cur > s0 ? ON(S, S.at('demi-heure') - 0.4, 0.6) : 0;
    if (kd) { ctx.save(); ctx.fillStyle = rgba(C.r, 0.22 * kd); ctx.fillRect(ch.X(s0), box.y, ch.X(Math.min(cur, s1)) - ch.X(s0), box.h); ctx.restore();
      pill('≈ ' + nf(Math.round(D.chk.freqLongestMin)) + ' min sous 49,95 Hz', ch.X(s0) - 20, ch.Y(50.075), C.r, { size: 30, align: 'right', alpha: kd }); }
  }
  // ---------- 9. solar park (g1, g2, g3)
  const GB = [{ x: 210, y: 175, w: 1610, h: 220 }, { x: 210, y: 445, w: 1610, h: 110 }, { x: 210, y: 605, w: 1610, h: 130 }];
  function drawG(S, phase) {
    const pk = D.park, u = phase === 2 ? ease(P(S.lt, 0, 0.9)) : 1;
    const pb = phase === 1 ? { x: 210, y: 185, w: 1610, h: 540 } : lerpBox({ x: 210, y: 185, w: 1610, h: 540 }, GB[0], u);
    const top = chart(pb, 7, 19, 0, 4), na = phase === 2 ? ease(P(S.lt, 0.45, 1.1)) : 1;
    const tc = phase === 2 ? lerp(7, 19, PR(S, 0.8, S.at('7 950') - 0.2)) : 19;
    grid2(top, phase === 1 ? [0, 1, 2, 3, 4] : [0, 2, 4], (v) => nf(v) + ' MW', [7, 9, 11, 13, 15, 17, 19], phase === 1 ? hh : null, { vlines: 1 });
    panelTitle(pb, [['Parc solaire de 10 MWc', C.sol], ['- - production prévue', rgba(C.sol, 0.85), 400], ...(phase > 1 ? [['— réalisée', C.sol, 400]] : [])]);
    const fc = qpts(top, pk.fc, { upto: phase === 1 ? lerp(7, 19, PR(S, 0.2, BEND(S) * 0.6)) : 19, from: 7, to: 19 });
    if (phase === 1) areaS(top, fc, C.sol, 0.4);
    lines(fc, C.sol, 2.5, [8, 7], 0.9);
    if (phase === 1) pill('vendus la veille : 18 MWh, ≈ ' + nf(Math.round(pk.sale / 100) * 100) + ' €', top.X(13), top.Y(1.2), C.y, { size: 32, alpha: ON(S, S.at('18 MWh') - 0.4) });
    if (phase === 1) return;
    const rl = qpts(top, pk.real, { upto: tc, from: 7, to: 19 });
    areaS(top, rl, C.sol, 0.45); fillBetween(top, pk.fc, pk.real, tc, C.r, 0.5, 7); lines(rl, C.sol, 3);
    pill('− ' + nf(pk.deficitPct) + ' %', top.X(9.2), top.Y(3.0), C.r, { size: 30, alpha: phase === 2 ? ON(S, S.at('34') - 0.4) : 1 });
    ctx.save(); ctx.globalAlpha *= na;
    const mid = chart(GB[1], 7, 19, 0, 5000), bot = chart(GB[2], 7, 19, 0, 9000);
    grid2(mid, [0, 5000], (v) => nf(v), [], null, { vlines: 1 });
    panelTitle(GB[1], [['Prix des écarts (€/MWh), quart d\'heure par quart d\'heure', C.r]]);
    const ps = qpts(mid, V15.priceShort, { step: true, upto: tc, from: 7, to: 19 }); areaS(mid, ps, C.r, 0.45); lines(ps, C.r, 2.5);
    const wavg = pk.cumCost[95] / (pk.fcMWh - pk.realMWh);
    const ka = phase === 2 ? ON(S, S.at('prix des écarts') - 0.4) : 1;
    line([[mid.box.x, mid.Y(wavg)], [mid.box.x + mid.box.w, mid.Y(wavg)]], C.y, 2, [8, 6], ka);
    if (phase === 2) pill('en moyenne ≈ ' + nf(Math.round(wavg / 100) * 100) + ' €/MWh', mid.X(9.5), mid.Y(wavg) - 30, C.y, { size: 26, alpha: ka });
    grid2(bot, [0, 4500, 9000], (v) => nf(v) + ' €', [7, 9, 11, 13, 15, 17, 19], hh, { vlines: 1 });
    panelTitle(GB[2], [['Écarts payés, cumulés', C.r], ...(phase === 3 ? [['- - vente de la veille', C.y, 400]] : [])]);
    const cc = pk.cumCost.map((v) => Math.max(0, v)), cs = qpts(bot, cc, { upto: tc, from: 7, to: 19 });
    areaS(bot, cs, C.r, 0.5); lines(cs, C.r, 3);
    ctx.restore();
    if (phase === 2) line([[top.X(tc), pb.y], [top.X(tc), GB[2].y + GB[2].h]], C.txt, 1.5, [5, 6], 0.5 * na);
    // counter (the one big number)
    const cost = phase === 2 ? Math.max(0, pk.cumCost[Math.min(95, Math.floor(tc * 4))]) : pk.cumCost[95];
    const k3 = phase === 3 ? ON(S, S.at('dans le rouge') - 0.4, 0.8) : 0;
    if (phase === 3) {
      const yS = bot.Y(pk.sale); line([[bot.box.x, yS], [bot.box.x + bot.box.w, yS]], C.y, 2.5, [8, 6]);
      fillBetween(bot, cc, cc.map(() => pk.sale), 19, C.r, 0.6 * k3, 7);
    }
    const CY = GB[2].y - 8, CX = 720; ctx.save(); rrect(CX - 490, CY, 480, 128, 10, rgba(C.bg, 0.85)); ctx.restore();
    if (phase === 2 || k3 < 1) txt('écarts : ≈ ' + nf(Math.round(cost / 50) * 50) + ' €', CX - 20, CY + 82, { size: 54, w: 700, col: C.r, align: 'right', alpha: 1 - k3 });
    if (k3) { txt('6 100 € − 7 950 €', CX - 20, CY + 42, { size: 30, w: 600, col: C.sec, align: 'right', alpha: k3 }); txt('≈ − ' + nf(-V.annual.net) + ' €', CX - 20, CY + 110, { size: 60, w: 700, col: C.r, align: 'right', alpha: k3 }); }
  }
  // ---------- 10. opening: 3 Dec vs 7 Dec
  const DK = V.dunkel['2026-12-03'];
  function dunkelChart(box, tr, a, big) {
    const ch = chart(box, 0, 24, 0, 1200);
    ctx.save(); ctx.globalAlpha *= a;
    grid2(ch, big ? [0, 300, 600, 900, 1200] : [0, 600, 1200], (v) => nf(v), big ? HRS : [0, 12, 24], hh, { vlines: 1, unit: big ? '€/MWh' : null });
    const fr = qpts(ch, DK.fr, { step: true, upto: tr }); areaS(ch, fr, C.y, 0.35);
    lines(qpts(ch, DK.de, { step: true, upto: tr }), C.wind, 2.5, [7, 5]); lines(fr, C.y, 3);
    panelTitle(box, [['3 décembre, prix fixés la veille :', C.txt], ['France', C.y, 400], ['- - Allemagne', C.wind, 400]]);
    ctx.restore(); return ch;
  }
  const K1B = { x: 210, y: 200, w: 1080, h: 500 }, K3L = { x: 180, y: 220, w: 720, h: 300 }, K3R = { x: 1400, y: 380, r: 150, t: 42 };
  function exportArrow(x, y, k, s = 1) {
    if (!k) return; const v = -V.ech['2026-12-03'][75];
    txt('France', x, y, { size: 30 * s < 26 ? 26 : 30 * s, w: 700, col: C.y, align: 'center', alpha: k }); txt('Allemagne', x + 330 * s, y, { size: 30 * s < 26 ? 26 : 30 * s, w: 700, col: C.wind, align: 'center', alpha: k });
    arrow(x + 70 * s, y - 10, x + 240 * s, y - 10, C.y, 8 * s, 26 * s, k);
    if (s >= 1) pill('la France exporte ≈ ' + nf(v / 1000, 1) + ' GW à 18 h 45', x + 165, y + 70, C.y, { size: 28, alpha: k });
  }
  function drawK1(S) {
    const tr = lerp(0, 24, PR(S, 0.2, S.at('865') + 0.2)), ch = dunkelChart(K1B, tr, 1, true);
    exportArrow(1450, 380, ON(S, S.at('exportait') - 0.4, 0.7));
    const k = tr >= DK.peakAt ? ON(S, S.at('865') - 0.4) : 0;
    if (k) { const x = ch.X(DK.peakAt), y = ch.Y(DK.peak); leader(x, y, x - 40, ch.Y(1090), C.r, k, 7); pill('865 €/MWh, même prix en France et en Allemagne', x - 40, ch.Y(1090), C.r, { size: 28, align: 'right', alpha: k }); }
  }
  function drawK2(S) {
    const u = ease(P(S.lt, 0, 0.9));
    ctx.save(); ctx.globalAlpha *= 1 - u; dunkelChart(K1B, 24, 1, true); exportArrow(1450, 380, 1); ctx.restore();
    ring15(S, { fill: 1, split: 1 }, RING, 1);
    const k = ON(S, S.at('nos voisins') - 0.3, 0.6) * u, tot = V.reprise.imbalanceMW, a = -Math.PI / 2 + Math.PI * SEC / tot;
    const x0 = RING.x + Math.cos(a) * (RING.r + 14), y0 = RING.y + Math.sin(a) * (RING.r + 14);
    leader(x0, y0, x0 + 80, y0, C.hyd, k, 5); pill('aide des voisins ≈ 1,95 GW', x0 + 80, y0, C.hyd, { size: 30, align: 'left', alpha: k, tc: C.txt });
    txt('7 décembre, 15 h 15', RING.x, RING.y - RING.r - 50, { size: 34, w: 700, col: C.txt, align: 'center', alpha: u });
  }
  function drawK3(S) {
    const u = ease(P(S.lt, 0, 1.0));
    ctx.save(); ctx.globalAlpha *= u; dunkelChart(K3L, 24, 1, false); ctx.restore();
    const ring = { x: lerp(RING.x, K3R.x, u), y: lerp(RING.y, K3R.y, u), r: lerp(RING.r, K3R.r, u), t: lerp(RING.t, K3R.t, u) };
    ring15(S, { fill: 1, split: 1 }, ring, lerp(1, 0.55, u));
    txt('3 décembre', 540, 640, { size: 34, w: 700, col: C.y, align: 'center', alpha: u }); txt('7 décembre', K3R.x, 640, { size: 34, w: 700, col: C.hyd, align: 'center', alpha: u });
    const c = ON(S, 0.6, 0.9);
    txt('Deux faces de l\'interconnexion européenne', W / 2, 735 + 10 * (1 - c), { size: 56, w: 700, col: C.txt, align: 'center', alpha: c });
    txt('en moins d\'une semaine', W / 2, 800 + 10 * (1 - c), { size: 56, w: 700, col: C.y, align: 'center', alpha: c });
  }

  // ================= v16 (texte/texte_v16.md): 17 captions, one idea per screen =================
  // a1: errors in the same direction (arrows), then the two gap areas stacked
  function drawA1v16(S) {
    const tSw = S.at('Les erreurs') - 0.5, sw = ON(S, tSw, 0.7);
    if (sw < 1) {
      ctx.save(); ctx.globalAlpha *= 1 - sw;
      const X0 = 330, y0 = 250, L = 150, labs = ['consommation', 'solaire', 'consommation', 'solaire', 'consommation', 'solaire'];
      txt('Erreurs des prévisions de la veille, acteur par acteur', X0, 210, { size: 32, w: 700, col: C.txt });
      const per = Math.max(0.35, (tSw - 0.6) / 8);
      labs.forEach((lb, i) => {
        const u = ease(P(S.lt, 0.3 + i * per, 0.3 + (i + 1.2) * per)); if (!u) return;
        const y = y0 + 50 + i * 56, x = X0 + i * L * 0.55;
        arrow(x, y, x + L * u, y, i % 2 ? C.sol : C.r, 9, 24);
      });
      const ut = ease(P(S.lt, 0.3 + 6.2 * per, 0.3 + 7.6 * per));
      if (ut) { const y = y0 + 400; arrow(X0, y, X0 + (5 * L * 0.55 + L) * ut, y, C.r, 16, 36); pill('tous dans le même sens', X0 + 5 * L * 0.55 + L + 40, y, C.r, { size: 32, align: 'left', alpha: ut }); }
      const km = ON(S, S.at('mêmes modèles') - 0.4, 0.6);
      pill('les mêmes modèles météo', 1460, 330, C.wind, { size: 32, alpha: km, tc: C.txt });
      ctx.restore();
    }
    if (!sw) return;
    ctx.save(); ctx.globalAlpha *= sw;
    const tC = lerp(0, 24, PR(S, tSw, tSw + 1.6)), tS = lerp(0, 24, PR(S, tSw + 0.8, S.at('plus de 10') + 0.3));
    const ch = gapPanel(FW, tC, tS, 1); hAxis(ch, HRS);
    const md = ON(S, S.at('cinq fois') - 0.4, 0.6);
    lines(qpts(ch, D.gapOthersMedianAbs, { upto: 24 }), C.sec, 2.5, [8, 7], md);
    const k = tS >= 14 ? ON(S, S.at('plus de 10') - 0.4) : 0;
    if (k) { const x = ch.X(14), y = ch.Y(D.chk.gap14); leader(x, y, ch.X(18.6), ch.Y(10500), C.r, k); pill('≈ ' + g1(V.b3.total) + ' GW à 14 h', ch.X(18.6), ch.Y(10500), C.r, { size: 34, align: 'left', alpha: k }); }
    pill('× ' + nf(Math.round(D.chk.times)) + ' l\'erreur habituelle', ch.X(5), ch.Y(4600), C.sec, { size: 32, alpha: md, tc: C.txt });
    ctx.restore();
  }
  // a2: the >10 GW gap shrinks into a 4.3 GW block; shortage on the grid (RTE) beside it
  function drawA2v16(S) {
    const base = 700, cx = 470, bw = 380, kpx = 40, g0 = V.b3.total / 1000, g1v = V15.shortMW[61] / 1000;
    const sh = ease(P(S.lt, S.at('impossible') - 0.3, S.at('il manque') + 0.6));
    const hv = lerp(g0, g1v, sh), h = hv * kpx;
    rrect(cx - bw / 2, base - g0 * kpx, bw, g0 * kpx, 6, null, rgba(C.r, 0.5 * sh)); // ghost of the 14 h gap
    ctx.save(); ctx.fillStyle = vgrad(base - h, base, C.r, 0.95, 0.5); ctx.fillRect(cx - bw / 2, base - h, bw, h); ctx.restore();
    line([[cx - bw / 2 - 30, base], [cx + bw / 2 + 30, base]], C.axis, 3);
    txt(sh < 0.5 ? '≈ ' + nf(g0, 1) + ' GW à 14 h' : nf(g1v, 1) + ' GW', cx, base - h / 2 + 18, { size: 52, w: 700, col: C.txt, align: 'center', alpha: Math.abs(sh - 0.5) * 2 });
    txt('écart aux prévisions de la veille', cx, base - g0 * kpx - 24, { size: 28, w: 600, col: C.sec, align: 'center', alpha: 1 - sh });
    txt('il manque encore, à 15 h 15', cx, base + 48, { size: 30, w: 700, col: C.r, align: 'center', alpha: sh });
    const ch = chart({ x: 1010, y: 220, w: 810, h: 470 }, 10, 19, 0, 11000);
    grid2(ch, [0, 5000, 10000], (v) => nf(v / 1000) + ' GW', [10, 13, 16, 19], hh, { vlines: 1 });
    const tr = lerp(10, 19, PR(S, 0.3, S.at('4,3') + 0.4));
    lines(qpts(ch, D.gap, { upto: tr, from: 10, to: 19 }), C.sec, 2.5, [8, 7]);
    const sm = qpts(ch, V15.shortMW, { step: true, upto: tr, from: 10, to: 19 }); areaS(ch, sm, C.r, 0.6); lines(sm, C.r, 3);
    legend(ch.box.x + 10, ch.box.y - 20, [['manque sur le réseau (RTE)', C.r], ['écart aux prévisions de la veille', C.sec, [8, 7], 1]], { size: 26 });
    const b = tr >= 15.4 ? ON(S, S.at('4,3') - 0.4) : 0;
    if (b) { const x = ch.X(15.375), y = ch.Y(V15.shortMW[61]); leader(x, y, x + 40, ch.Y(1800), C.r, b, 7); pill('4,3 GW à 15 h 15', x + 40, ch.Y(1800), C.r, { size: 32, align: 'left', alpha: b }); }
  }
  // p1: ladder of means lighting up, cheapest to most expensive (illustrative, no prices)
  const LAD = [
    { n: 'nucléaire', c: C.nuc }, { n: 'hydraulique', c: C.hyd }, { n: 'gaz', c: C.gas }, { n: 'charbon', c: C.orange },
    { n: 'fioul', c: C.r }, { n: 'importations', c: C.wind }, { n: 'réserves de RTE', c: C.y },
  ];
  function drawP1v16(S) {
    const bx = 260, by = 720, sw = 220, k = ON(S, 0.1, 0.5);
    line([[bx, by], [bx + sw * 7 + 20, by]], C.axis, 2, null, k); line([[bx, by], [bx, by - 520]], C.axis, 2, null, k);
    txt('moyens, du moins cher au plus cher →', bx, by + 44, { size: 28, col: C.sec, tick: true, alpha: k });
    txt('coût ↑', bx - 14, by - 500, { size: 28, col: C.sec, align: 'right', tick: true, alpha: k });
    const tOr = S.at('Or'), lights = [0.4, 0.4 + (tOr - 0.4) / 3, 0.4 + 2 * (tOr - 0.4) / 3, S.at('fioul') - 0.3, S.at('fioul'), S.at('importe') - 0.3, S.at('réserves') - 0.3];
    LAD.forEach((s, i) => {
      const x = bx + i * sw, h = 90 + i * 66, on = ON(S, lights[i], 0.5), sk = ON(S, 0.1 + i * 0.08, 0.4);
      ctx.save(); ctx.globalAlpha *= sk; ctx.fillStyle = vgrad(by - h, by, on > 0.01 ? s.c : '#3a4a5c', 0.35 + 0.6 * on, 0.25); ctx.fillRect(x + 6, by - h, sw - 12, h); ctx.restore();
      if (on) { ctx.save(); ctx.globalAlpha *= on; ctx.shadowColor = s.c; ctx.shadowBlur = i === 6 ? 40 : 18; ctx.fillStyle = s.c; ctx.fillRect(x + 6, by - h, sw - 12, 6); ctx.restore(); }
      txt(s.n, x + sw / 2, by - h - 22, { size: 30, w: 700, col: on > 0.5 ? (i === 6 ? C.y : C.txt) : C.dis, align: 'center', alpha: sk });
      if (i === 2) {
        const st = ON(S, S.at('grève') - 0.4, 0.6); if (!st) return;
        const x0 = x + sw * 0.5, x1 = x + sw - 6;
        ctx.save(); ctx.globalAlpha *= st; ctx.fillStyle = '#2a3440'; ctx.fillRect(x0, by - h, x1 - x0, h);
        ctx.strokeStyle = C.r; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x0, by - h); ctx.lineTo(x1, by); ctx.moveTo(x1, by - h); ctx.lineTo(x0, by); ctx.stroke(); ctx.restore();
        pill('grève', (x0 + x1) / 2, by - h / 2, C.r, { size: 28, alpha: st });
      }
    });
  }
  // p2: secondary reserve price (PICASSO, France), log scale
  function drawP2v16(S) {
    const ch = chart(FW, 10, 18, 100, 22000, { log: true });
    grid2(ch, [100, 200, 500, 1000, 2000, 5000, 15000], (v) => nf(v), [10, 12, 14, 16, 18], hh, { unit: '€/MWh', vlines: 1 });
    const a0 = ON(S, 0.4, 0.6);
    ctx.save(); ctx.globalAlpha = a0 * 0.22; ctx.fillStyle = C.g; ctx.fillRect(ch.box.x, ch.Y(270), ch.box.w, ch.Y(150) - ch.Y(270)); ctx.restore();
    txt('d\'ordinaire ≈ 200 €/MWh', ch.box.x + 16, ch.Y(150) + 34, { size: 32, w: 700, col: C.g, alpha: a0 });
    const a1 = ON(S, S.at('plafond') - 0.4, 0.6);
    line([[ch.box.x, ch.Y(15000)], [ch.box.x + ch.box.w, ch.Y(15000)]], C.r, 2.5, [10, 8], a1);
    txt('plafond : 15 000 €/MWh', ch.box.x + 16, ch.Y(15000) - 14, { size: 32, w: 700, col: C.r, alpha: a1 });
    const tr = lerp(10, 18, PR(S, 0.15, BEND(S)));
    const segs = qpts(ch, D.afrr, { step: true, upto: tr, from: 10, to: 18 }); areaS(ch, segs, C.y, 0.4); lines(segs, C.y, 3);
    panelTitle(FW, [['Prix de l\'énergie de la réserve secondaire, France (PICASSO)', C.y]]);
    const b = tr > 15.4 ? ON(S, S.at('14 458') - 0.4) : 0;
    if (b) { const x = ch.X(15.375), y = ch.Y(D.chk.afrr1515); leader(x, y, x + 70, ch.Y(4300), C.r, b, 8); pill(nf(D.chk.afrr1515) + ' €/MWh à 15 h 15', x + 70, ch.Y(4300), C.r, { size: 34, align: 'left', alpha: b }); }
  }
  // p3: energy paid by RTE -> imbalance price paid by those short; a bar settles at 4 711
  function drawP3v16(S) {
    const kA = ON(S, 0.2, 0.6), kB = ON(S, S.at('au prix') - 0.4, 0.6);
    const box = (x, s, col, k) => { if (!k) return; ctx.save(); ctx.globalAlpha *= k; rrect(x, 190, 620, 150, 14, '#121a23', col); ctx.restore(); wrapTxt(s, x + 310, 255, 560, { size: 36, w: 700, col, align: 'center', alpha: k, lh: 46 }); };
    box(200, 'énergie payée par RTE', C.sec, kA);
    if (kB) arrow(840, 265, 840 + 220 * kB, 265, C.r, 7, 26);
    box(1100, 'prix des écarts payé par ceux en manque', C.r, kB);
    const ax = { x: 260, w: 1400, y: 620 }, X = (v) => ax.x + v / 15000 * ax.w, ka = ON(S, S.at('la moyenne') - 0.6, 0.5);
    if (!ka) return;
    line([[ax.x, ax.y + 50], [ax.x + ax.w, ax.y + 50]], C.axis, 3, null, ka);
    for (const v of [0, 5000, 10000, 15000]) txt(nf(v) + (v === 15000 ? ' €/MWh' : ''), X(v), ax.y + 92, { size: 28, col: C.dis, align: v === 15000 ? 'right' : 'center', tick: true, alpha: ka });
    const pmp = V15.pmpUp[61], t1 = S.at('la moyenne') - 0.2, u = clamp((S.lt - t1) / 1.6);
    const settle = u <= 0 ? 0 : 1 - Math.exp(-4 * u) * Math.cos(9 * u); // grows, overshoots, settles
    const m2 = ease(P(S.lt, S.at('majorée') - 0.2, S.at('majorée') + 0.8)), v = pmp * settle + (D.chk.imb1515 - pmp) * m2;
    const kr = ON(S, S.at('La réserve') - 0.3, 0.6);
    if (kr) { const xr = X(D.chk.afrr1515); line([[xr, ax.y - 60], [xr, ax.y + 50]], C.y, 4, null, kr); txt('réserve secondaire : 14 458', xr, ax.y - 76, { size: 30, w: 700, col: C.y, align: 'right', alpha: kr }); arrow(X(v) + 30, ax.y + 5, X(v) + 30 + 260 * kr, ax.y + 5, C.y, 5, 18, kr * 0.8); }
    ctx.save(); ctx.fillStyle = vgrad(ax.y - 40, ax.y + 50, m2 > 0.5 ? C.r : C.sec, 0.95, 0.5); ctx.fillRect(ax.x, ax.y - 40, Math.max(0, X(v) - ax.x), 90); ctx.restore();
    if (m2 < 0.5) pill('moyenne payée par RTE : ' + nf(Math.round(pmp)) + ' €/MWh', X(pmp), ax.y - 90, C.sec, { size: 30, tc: C.txt, alpha: ON(S, t1 + 1.2, 0.5) * (1 - m2 * 2) });
    else pill('+ ≈ 5 % : ' + nf(Math.round(D.chk.imb1515)) + ' €/MWh', X(v), ax.y - 90, C.r, { size: 36, alpha: (m2 - 0.5) * 2 });
  }
  // k1 / k2 / k3: two vignettes, then the closing sentence large
  function vignette3(k) {
    drawCard(CARDS[0], '3 décembre · Dunkelflaute', k); if (!k) return;
    const b = cardBox(CARDS[0]); ctx.save(); ctx.globalAlpha *= k; const ch = chart(b, 0, 24, 0, 1200);
    grid2(ch, [0, 600, 1200], (v) => nf(v), [0, 12, 24], hh, { vlines: 1, unit: '€/MWh' });
    const fr = qpts(ch, DK.fr, { step: true, upto: 24 }); areaS(ch, fr, C.y, 0.35);
    lines(qpts(ch, DK.de, { step: true, upto: 24 }), C.wind, 2.5, [7, 5]); lines(fr, C.y, 3);
    legend(b.x, b.y - 20, [['France', C.y], ['Allemagne', C.wind, [7, 5]]], { size: 26 });
    ctx.restore(); return ch;
  }
  function vignette7(k, ka) {
    drawCard(CARDS[1], '7 décembre · 15 h 15', k); if (!k) return;
    const b = { x: CARDS[1].x + 160, y: CARDS[1].y + 110, w: CARDS[1].w - 320, h: CARDS[1].h - 160 };
    const pr = drawFrance(b, k, C.r);
    const arr = [[[10.5, 51.6], [5.0, 48.6]], [[3.0, 52.2], [3.0, 50.2]], [[10.6, 45.3], [6.4, 45.6]], [[-3.5, 41.0], [-0.3, 43.0]]];
    arr.forEach(([a, z], i) => { const [x0, y0] = pr(...a), [x1, y1] = pr(...z), u = ease(P(ka, i * 0.15, 0.4 + i * 0.15)); if (u) arrow(x0, y0, lerp(x0, x1, u), lerp(y0, y1, u), C.hyd, 9, 26, k); });
    pill('les voisins en renfort', CARDS[1].x + CARDS[1].w / 2, CARDS[1].y + CARDS[1].h - 40, C.hyd, { size: 32, tc: C.txt, alpha: k * ease(P(ka, 0.6, 1)) });
  }
  function drawK1v16(S) {
    const ch = vignette3(ON(S, 0.1, 0.6));
    const k = ON(S, S.at('865') - 0.4);
    if (k && ch) { const x = ch.X(DK.peakAt), y = ch.Y(DK.peak); leader(x, y, x - 30, ch.Y(1150), C.r, k, 7); pill('865 €/MWh, France = Allemagne', x - 30, ch.Y(1150), C.r, { size: 28, align: 'right', alpha: k }); }
    drawCard(CARDS[1], '7 décembre · 15 h 15', 0.25);
  }
  function drawK2v16(S) {
    vignette3(1);
    vignette7(1, clamp((S.lt - S.at('nos voisins') + 0.6) / 1.6));
  }
  function drawK3v16(S) {
    const d = 1 - 0.7 * ON(S, 0.1, 0.8);
    ctx.save(); ctx.globalAlpha *= d; vignette3(1); vignette7(1, 1); ctx.restore();
    const c = ON(S, 0.4, 0.9);
    txt('Deux faces de l\'interconnexion européenne', W / 2, 420 + 12 * (1 - c), { size: 72, w: 700, col: C.txt, align: 'center', alpha: c });
    txt('en moins d\'une semaine', W / 2, 520 + 12 * (1 - c), { size: 72, w: 700, col: C.y, align: 'center', alpha: c });
  }

  // ================= v18 (texte/texte_v18.md): one caption line at a time, bubbles from the « Visuel » lines (≤ 3 per screen) =================
  const BIG = 32; // bubble size
  // c1 / c2: imbalance price and day-ahead price (steps)
  function drawC18(S, phase) {
    const ch = chart(FW, 0, 24, 0, 5000);
    grid2(ch, [0, 1000, 2000, 3000, 4000, 5000], (v) => nf(v), HRS, hh, { unit: '€/MWh' });
    const tr = phase === 1 ? lerp(0, 24, PR(S, 0.15, BEND(S))) : 24;
    const kz = phase === 1 ? (tr > 19 ? ON(S, Math.max(S.at('4 711') + 0.8, S.dur * 0.62), 0.6) : 0) : 1, kzl = phase === 1 ? kz : 1 - ON(S, S.at('333') - 0.9, 0.5);
    if (kz) { const x0 = ch.X(V.qh1000From), x1 = ch.X(V.qh1000To); ctx.save(); ctx.fillStyle = rgba(C.r, 0.16 * kz); ctx.fillRect(x0, ch.box.y, x1 - x0, ch.box.h); ctx.restore();
      line([[x0, ch.box.y + 10], [x0, ch.box.y], [x1, ch.box.y], [x1, ch.box.y + 10]], C.r, 2.5, null, kz); }
    line([[ch.box.x, ch.Y(1000)], [ch.box.x + ch.box.w, ch.Y(1000)]], C.r, 1.5, [6, 6], 0.6);
    const da = qpts(ch, D.da, { step: true, upto: tr }), im = qpts(ch, V15.priceShort, { step: true, upto: tr });
    if (phase === 1 && tr < 24) { lines(qpts(ch, D.da, { step: true }), C.txt, 2, null, 0.18); lines(qpts(ch, V15.priceShort, { step: true }), C.r, 2, null, 0.25); } // the title's curve, faint, while it redraws
    areaS(ch, da, C.sec, 0.16); areaS(ch, im, C.r, 0.5); lines(da, C.txt, 2.5); lines(im, C.r, 3);
    legend(ch.box.x + 30, ch.Y(3300), [['prix des écarts', C.r], ['prix spot fixé la veille', C.txt, null, 1]], { size: 26 });
    const xp = ch.X(15.375), yp = ch.Y(D.chk.imb1515), yd = ch.Y(D.chk.da1515);
    const k1 = phase === 1 ? (tr > 15.5 ? ON(S, S.at('4 711') - 0.6) : 0) : 1;
    if (k1) { leader(xp, yp, xp - 70, yp + 34, C.r, k1, 8); pill('Prix des écarts, 15 h 15 : 4 711 €/MWh', xp - 70, yp + 34, C.r, { size: BIG, align: 'right', alpha: k1 }); }
    if (phase === 2) {
      const k2 = ON(S, S.at('333') - 0.6);
      dot(xp, yd, 8, C.txt, 12 * k2); leader(xp, yd, ch.X(16.2), ch.Y(1250), C.txt, k2, 0);
      pill('Prix spot fixé la veille : 333 €/MWh', ch.X(16.2), ch.Y(1250), C.txt, { size: BIG, align: 'left', alpha: k2 });
      const k3 = ON(S, S.at('333') + 0.2), xm = xp + 34;
      if (k3) { line([[xm, yd - 8], [xm, yp + 8]], C.y, 3, null, k3); arrow(xm, yd - 8, xm, yp + 4, C.y, 3, 14, k3); pill('× 14', xm + 14, ch.Y(2400), C.y, { size: 36, align: 'left', alpha: k3 }); }
    }
    pill('Plus de 7 h au-dessus de 1 000 €/MWh', (ch.X(V.qh1000From) + ch.X(V.qh1000To)) / 2, ch.box.y - 40, C.r, { size: BIG, alpha: kzl });
  }
  // f1: frequency curve and dial together
  function drawF18(S) {
    const box = { x: 210, y: 190, w: 980, h: 520 };
    const ch = chart(box, 0, 18000, 49.85, 50.1);
    grid2(ch, [49.85, 49.9, 49.95, 50, 50.05, 50.1], (v) => nf(v, 2), [0, 7200, 14400], (s) => hh(12 + s / 3600), { vlines: 1, unit: 'Hz' });
    ctx.save(); ctx.fillStyle = rgba(C.g, 0.14); ctx.fillRect(box.x, ch.Y(50.05), box.w, ch.Y(49.95) - ch.Y(50.05)); ctx.restore();
    const cur = lerp(0, 18000, PR(S, 0.2, BEND(S)));
    const hs = (t) => { const [a, b, c] = t.split(':').map(Number); return (a - 12) * 3600 + b * 60 + c; };
    const s0 = hs(D.chk.freqLongestFrom), s1 = hs(D.chk.freqLongestTo);
    if (cur > s0) { ctx.save(); ctx.fillStyle = rgba(C.r, 0.22); ctx.fillRect(ch.X(s0), box.y, ch.X(Math.min(cur, s1)) - ch.X(s0), box.h); ctx.restore(); }
    const n = FBINS.length, top = [], bot = [];
    for (let i = 0; i < n; i++) { const s = (i + 0.5) / n * 18000; if (s > cur) break; const b = FBINS[i]; if (!b) continue; top.push([ch.X(s), ch.Y(50 + b[1] / 1000)]); bot.push([ch.X(s), ch.Y(50 + b[0] / 1000)]); }
    if (bot.length > 1) { poly([...top, ...bot.slice().reverse()], C.txt, 0.9); line(bot, C.txt, 1.5); }
    const vCur = 50 + (FM[Math.min(17999, Math.floor(cur))] ?? 0) / 1000;
    line([[ch.X(cur), box.y], [ch.X(cur), box.y + box.h]], C.y, 1.5, [6, 6], 0.8);
    const D_ = DIAL, ri = D_.r - 46;
    const band = (v0, v1, col, al) => { ctx.save(); ctx.beginPath(); ctx.arc(D_.x, D_.y, D_.r, dAng(v0), dAng(v1)); ctx.arc(D_.x, D_.y, ri, dAng(v1), dAng(v0), true); ctx.closePath(); ctx.fillStyle = rgba(col, al); ctx.fill(); ctx.restore(); };
    band(49.0, 50.2, '#16212c', 1); band(49.0, 49.8, C.r, 0.45); band(49.8, 49.95, C.orange, 0.4); band(49.95, 50.05, C.g, 0.6);
    for (const v of [49.0, 49.4, 49.8, 50.2]) { const a = dAng(v), c = Math.cos(a), s = Math.sin(a); line([[D_.x + c * (D_.r + 4), D_.y + s * (D_.r + 4)], [D_.x + c * (D_.r + 16), D_.y + s * (D_.r + 16)]], C.dis, 2); txt(nf(v, 1), D_.x + c * (D_.r + 48), D_.y + s * (D_.r + 48), { size: 26, col: C.dis, align: 'center', base: 'middle', tick: true }); }
    const an = dAng(vCur);
    line([[D_.x, D_.y], [D_.x + Math.cos(an) * (D_.r - 20), D_.y + Math.sin(an) * (D_.r - 20)]], C.y, 6); dot(D_.x, D_.y, 14, C.y, 16);
    const kc = ON(S, S.dur * 0.74, 0.6), kp = ON(S, 0.5, 0.6) * (1 - kc);
    pill('Plage normale', box.x + box.w - 16, ch.Y(50.05) - 30, C.g, { size: BIG, align: 'right', alpha: kp });
    const ka = cur > s1 ? ON(S, Math.max(S.at('demi-heure') - 0.5, 0.2)) : 0;
    pill('27 min sous la plage', ch.X(s0) - 16, ch.Y(50.075), C.r, { size: BIG, align: 'right', alpha: ka });
    const km = cur >= FMIN_S + 600 ? 1 : 0;
    if (km) { const x = ch.X(FMIN_S), y = ch.Y(D.chk.freqMin); dot(x, y, 7, C.y, 12); leader(x, y, x - 60, y - 6, C.y, 1, 0); pill('Creux : 49,889 Hz à 14 h 52', x - 60, y - 6, C.y, { size: BIG, align: 'right' }); }
    // dial: 49,0 Hz mark at the bottom left of the dial
    const a49 = dAng(49.0); line([[D_.x + Math.cos(a49) * (ri - 4), D_.y + Math.sin(a49) * (ri - 4)], [D_.x + Math.cos(a49) * (D_.r + 4), D_.y + Math.sin(a49) * (D_.r + 4)]], C.r, 5, null, 0.4 + 0.6 * kc);
    pill('Coupures à 49,0 Hz', D_.x, D_.y + D_.r + 40, C.r, { size: BIG, alpha: kc });
  }
  // v1 / v2: two vignettes, consumption and solar (forecast first, then actual and the gap in red)
  function vigPanel(kind, box, trF, trR) {
    const cons = kind === 'c', ch = chart(box, 0, 24, cons ? 40000 : 0, cons ? 88000 : 11000);
    grid2(ch, cons ? [50000, 70000] : [0, 5000, 10000], (v) => nf(v / 1000) + ' GW', HRS, null, { vlines: 1 });
    const real = cons ? D.cons : D.solar, fc = cons ? D.consFc : D.solarFc, col = cons ? C.txt : C.sol;
    if (trR > 0) { const r = qpts(ch, real, { upto: trR }); areaS(ch, r, col, cons ? 0.08 : 0.4); if (cons) fillBetween(ch, real, fc, trR, C.r, 0.6, 9); else fillBetween(ch, fc, real, trR, C.r, 0.6, 6); }
    lines(qpts(ch, fc, { upto: trF }), cons ? C.sec : C.sol, 3, [9, 7], 0.9);
    if (trR > 0) lines(qpts(ch, real, { upto: trR }), col, 3);
    hAxis(ch, [0, 12, 24]); return ch;
  }
  function drawV18(S, phase) {
    const k1 = phase === 1 ? ON(S, 0.1, 0.6) : 1, k2 = phase === 1 ? ON(S, 0.4, 0.6) : 1;
    const trF = phase === 1 ? lerp(0, 24, PR(S, 0.4, S.dur * 0.8)) : 24, trR = phase === 2 ? lerp(0, 24, PR(S, 0.3, S.dur * 0.8)) : 0;
    drawCard(CARDS[0], 'Consommation', k1); ctx.save(); ctx.globalAlpha *= k1; vigPanel('c', cardBox(CARDS[0]), trF, trR); ctx.restore();
    drawCard(CARDS[1], 'Solaire', k2); ctx.save(); ctx.globalAlpha *= k2; vigPanel('s', cardBox(CARDS[1]), trF, trR); ctx.restore();
    for (const c of CARDS) legend(c.x + 40, c.y + 112, phase === 1 ? [['prévu la veille', C.sec, [9, 7]]] : [['prévu la veille', C.sec, [9, 7]], ['réalisé', C.txt]], { size: 26, alpha: k1 });
  }
  // e1: consumption (grows out of the vignette)
  function drawE18(S) {
    const u = ease(P(S.lt, 0, 0.9)); const box = lerpBox(cardBox(CARDS[0]), FW, u);
    const sv = 1 - ease(P(S.lt, 0, 0.4));
    if (u < 1) { drawCard(CARDS[1], 'Solaire', sv); ctx.save(); ctx.globalAlpha *= sv; vigPanel('s', cardBox(CARDS[1]), 24, 24); ctx.restore(); drawCard(CARDS[0], 'Consommation', 1 - u); }
    const ch = consPanel(box, 24, 1, ON(S, S.at('7,2') - 0.5), u < 0.6);
    if (u >= 0.6) hAxis(ch, HRS);
  }
  // e2: consumption on the left, temperature map on the right (day-before forecast, then same-day forecast)
  function drawE2v18(S) {
    const u = ease(P(S.lt, 0, 0.9)); const box = lerpBox(FW, TB, u);
    const ch = consPanel(box, 24, 1, 0); hAxis(ch, [0, 6, 12, 18, 24]);
    const a = ON(S, 0.5, 0.7); const pr = drawFrance(TMAP, a, C.wind);
    const names = Object.keys(D.cities), ds = names.map(tempDelta), m = ease(P(S.lt, S.at('plus froid') - 0.6, S.at('plus froid') + 0.6));
    names.forEach((c, i) => {
      const [x, y] = pr(...D.cities[c]), t = clamp(-ds[i] / 2.2) * m; ctx.save(); ctx.globalAlpha *= a;
      dot(x, y, 12 + 14 * t, `rgba(${Math.round(lerp(150, 60, t))},${Math.round(lerp(165, 140, t))},${Math.round(lerp(185, 246, t))},0.9)`); ctx.restore();
    });
    pill('Plus froid que prévu la veille', TMAP.x + TMAP.w / 2, TMAP.y - 6, C.wind, { size: BIG, alpha: ON(S, S.at('plus froid') - 0.4), tc: C.txt });
    const kp = ON(S, S.at('plus froid') + 0.3), kn = ON(S, S.at('plus froid') + 0.8);
    const [px, py] = pr(...D.cities.Paris), [qx, qy] = pr(...D.cities.Nantes);
    leader(px, py, px + 60, py - 50, C.wind, kp, 0); pill('Paris : − 1,9 °C', px + 60, py - 50, C.wind, { size: BIG, align: 'left', alpha: kp, tc: C.txt });
    leader(qx, qy, qx - 30, qy + 80, C.wind, kn, 0); pill('Nantes : − 2,2 °C', qx - 30, qy + 80, C.wind, { size: BIG, align: 'right', alpha: kn, tc: C.txt });
  }
  // s1: solar
  function drawS18(S) { const ch = solarPanel(FW, lerp(0, 24, PR(S, 0.15, BEND(S) * 0.7)), 1, ON(S, S.at('5,8') - 0.5)); hAxis(ch, HRS); }
  // s2 / s3: cloud cover, day-before then same-day; map with sun then cloud icons
  function drawS2v18(S, phase) {
    const ch = chart(CB, 8, 18, 0, 100);
    grid2(ch, [0, 25, 50, 75, 100], (v) => v + ' %', [8, 10, 12, 14, 16, 18], hh, { vlines: 1 });
    panelTitle(CB, [['Part du ciel couverte', C.txt], ['- - prévue la veille', C.sec, 400], ...(phase === 2 ? [['— le jour même', C.txt, 400]] : [])]);
    const prev = [], same = []; for (let h = 8; h <= 18; h++) { prev.push([ch.X(h), ch.Y(cloudMean('cloud_cover_previous_day1', h))]); same.push([ch.X(h), ch.Y(cloudMean('cloud_cover', h))]); }
    const nP = phase === 1 ? Math.max(2, Math.round(lerp(1, 11, PR(S, 0.3, S.dur * 0.7)))) : 11;
    const nS = phase === 2 ? Math.max(2, Math.round(lerp(1, 11, PR(S, S.at('le jour même') - 0.4, S.at('couvert aux') + 0.6)))) : 0;
    if (nS > 1) poly([...same.slice(0, nS), ...prev.slice(0, nS).reverse()], vgrad(CB.y, CB.y + CB.h, '#8fb0d0', 0.5, 0.15));
    line(prev.slice(0, nP), C.sec, 3, [9, 7]); if (nS > 1) line(same.slice(0, nS), C.txt, 3.5);
    const pr = drawFrance(CMAP, phase === 1 ? ON(S, 0.2, 0.6) : 1, '#c9d6e3');
    const m = phase === 2 ? ease(P(S.lt, S.at('le jour même') - 0.3, S.at('le jour même') + 1.3)) : 0;
    for (const c of Object.keys(D.cities)) {
      const [x, y] = pr(...D.cities[c]);
      const mv = (key) => avg(['ecmwf_ifs025', 'meteofrance_seamless'].map((mm) => MET.models[mm][c][key][14]));
      const c0 = Math.min(mv('cloud_cover_previous_day1'), 39), c1 = Math.max(mv('cloud_cover'), 71), a0 = phase === 1 ? ON(S, 0.4) : 1;
      wIcon(x, y, c0, (1 - m) * a0, 1.1); wIcon(x, y, c1, m, 1.1);
    }
    txt(m < 0.5 ? 'la veille' : 'le jour même', CMAP.x + CMAP.w / 2, CMAP.y + CMAP.h + 40, { size: 28, w: 600, col: m < 0.5 ? C.sec : C.txt, align: 'center' });
    if (phase === 2) pill('Ciel couvert : 50 % prévu la veille, 77 % le jour même', CB.x + CB.w / 2 + 120, CB.y + 40, C.txt, { size: BIG, alpha: ON(S, S.at('couvert aux') - 0.2) });
  }
  // a1 / a2 / a3: the two red areas stack; then the ordinary-day bar
  const AB = { x: 210, y: 185, w: 1610, h: 540 }, AB3 = { x: 210, y: 185, w: 1150, h: 540 };
  const consPos = D.gapCons.map((v) => Math.max(0, v ?? 0)), stackPos = consPos.map((v, q) => v + Math.max(0, D.gapSolar[q] ?? 0));
  function gap18(box, trC, trS, kGrey = 0) {
    const ch = chart(box, 0, 24, -2000, 14000);
    grid2(ch, [0, 5000, 10000], (v) => nf(v / 1000) + ' GW', HRS, null, { vlines: 1 });
    panelTitle(box, [['Écart aux prévisions de la veille', C.txt], ['consommation', C.r, 400], ['+ solaire', C.orange, 400]]);
    fillBetween(ch, consPos, consPos.map(() => 0), trC, kGrey ? '#3a4a5c' : C.r, kGrey ? 0.6 : 0.65, 0, (p, q) => p >= q);
    fillBetween(ch, stackPos, consPos, trS, kGrey ? '#3a4a5c' : C.orange, kGrey ? 0.6 : 0.7, 0, (p, q) => p > q);
    if (trS > 0.1) lines(qpts(ch, D.gap, { upto: trS }), kGrey ? '#5b6f86' : C.txt, 2.5);
    hAxis(ch, HRS); return ch;
  }
  function sumRow(ch, k1, k2, k3, a = 1) { // « Consommation : + 7,2 GW » + « Solaire : − 3,5 GW » = « Plus de 10 GW d'écart à 14 h »
    const y = ch.box.y + 26; let x = ch.box.x + 30;
    const p1 = pill('Consommation : + 7,2 GW', x, y, C.r, { size: BIG, align: 'left', alpha: k1 * a }); x = (p1 ? p1.x1 : x + 420) + 16;
    txt('+', x, y + 1, { size: 40, w: 700, col: C.txt, base: 'middle', alpha: k2 * a }); x += 44;
    const p2 = pill('Solaire : − 3,5 GW', x, y, C.orange, { size: BIG, align: 'left', alpha: k2 * a }); x = (p2 ? p2.x1 : x + 320) + 16;
    txt('=', x, y + 1, { size: 40, w: 700, col: C.txt, base: 'middle', alpha: k3 * a }); x += 44;
    return [x, y];
  }
  function drawA18(S, phase) {
    const u3 = phase === 3 ? ease(P(S.lt, 0.1, 0.9)) : 0, box = lerpBox(AB, AB3, u3);
    const trC = phase === 1 ? lerp(0, 24, PR(S, 0.1, 1.9)) : 24, trS = phase === 1 ? lerp(0, 24, PR(S, 1.6, S.at('même sens') + 0.4)) : 24;
    const ch = gap18(box, trC, trS);
    const x14 = ch.X(14); line([[x14, ch.box.y + 50], [x14, ch.box.y + ch.box.h]], C.y, 1.5, [6, 6], phase === 1 ? ON(S, 1.6) * 0.8 : 0.8);
    const k1 = phase === 1 ? ON(S, 1.4) : 1, k2 = phase === 1 ? ON(S, S.at('même sens') - 0.2) : 1, k3 = phase === 1 ? 0 : phase === 2 ? ON(S, S.at('plus de 10') - 0.5) : 1;
    const fade = 1 - u3;
    const [xe, ye] = sumRow(ch, k1 * fade, k2 * fade, k3 * fade);
    const pt = pill('Plus de 10 GW d\'écart à 14 h', phase === 3 ? lerp(xe, ch.box.x + 30, u3) : xe, ye, C.txt, { size: 34, align: 'left', alpha: k3 });
    if (phase === 3) { // bars: daytime gap on 7 Dec. and on an ordinary day (≈ 5 times shorter)
      const kb = u3, base = AB.y + AB.h, hT = 420, hO = hT * D.chk.othersMedian / D.chk.gapMeanAbs8to18;
      ctx.save(); ctx.globalAlpha *= kb;
      ctx.fillStyle = vgrad(base - hT, base, C.r, 0.95, 0.45); ctx.fillRect(1450, base - hT * kb, 120, hT * kb);
      ctx.fillStyle = vgrad(base - hO, base, '#dfe8f1', 1, 0.7); ctx.fillRect(1680, base - hO, 120, hO);
      ctx.restore(); rrect(1680, base - hO, 120, hO, 2, null, rgba(C.txt, kb));
      line([[1420, base], [1830, base]], C.axis, 2, null, kb);
      txt('7 décembre', 1510, base + 40, { size: 28, w: 700, col: C.r, align: 'center', alpha: kb });
      pill('Un jour ordinaire', 1740, base + 36, C.sec, { size: 28, alpha: kb, tc: C.txt });
      line([[1580, base - hT], [1740, base - hT], [1740, base - hO - 14]], C.y, 2.5, [7, 6], kb); arrow(1740, base - hT + 40, 1740, base - hO - 6, C.y, 3, 14, kb);
      pill('× 5', 1660, base - hT - 44, C.y, { size: 44, alpha: ON(S, S.at('cinq fois') - 0.2) });
    }
  }
  // r1 / r2: part of the gap is caught up the same day; what is left is short on the grid (RTE)
  function drawR18(S, phase) {
    const x0 = 230, y = 300, h = 170, L = 1440, fc = V.b3.cons / (V.b3.cons - V.b3.solar), keep = 0.42;
    const sh = phase === 1 ? ease(P(S.lt, S.at('rattrapent') - 0.5, S.at('une partie') + 0.6)) : 1;
    // stacked bar (consumption + solar), fading where it is caught up
    ctx.save(); ctx.globalAlpha *= 1 - sh;
    ctx.fillStyle = vgrad(y, y + h, C.r, 0.95, 0.6); ctx.fillRect(x0, y, L * fc, h);
    ctx.fillStyle = vgrad(y, y + h, C.orange, 0.95, 0.6); ctx.fillRect(x0 + L * fc, y, L * (1 - fc), h); ctx.restore();
    txt('consommation', x0 + 24, y + h - 24, { size: 30, w: 700, col: C.txt, alpha: 1 - sh });
    txt('solaire', x0 + L * fc + 24, y + h - 24, { size: 30, w: 700, col: C.txt, alpha: 1 - sh });
    // caught up the same day: ghost; what is left: solid red block
    ctx.save(); ctx.globalAlpha *= sh; ctx.fillStyle = rgba('#5b6f86', 0.25); ctx.fillRect(x0 + L * keep, y, L * (1 - keep), h);
    ctx.setLineDash([10, 8]); ctx.strokeStyle = '#7A93AB'; ctx.lineWidth = 2.5; ctx.strokeRect(x0 + L * keep, y, L * (1 - keep), h); ctx.restore();
    ctx.save(); ctx.fillStyle = vgrad(y, y + h, C.r, 1, 0.8); ctx.globalAlpha *= sh; ctx.fillRect(x0, y, L * keep, h); ctx.restore();
    pill('Plus de 10 GW d\'écart à 14 h', x0, y - 50, C.txt, { size: 36, align: 'left', alpha: 1 - sh });
    pill('Rattrapé le jour même', x0 + L * (keep + 1) / 2, y + h / 2, '#7A93AB', { size: 36, alpha: phase === 1 ? ON(S, S.at('une partie') - 0.2) : 1, tc: C.txt });
    const kr = phase === 2 ? ON(S, S.at('4,3') - 0.6) : 0;
    if (kr) { line([[x0, y + h + 18], [x0, y + h + 40]], C.r, 3, null, kr); line([[x0 + L * keep, y + h + 18], [x0 + L * keep, y + h + 40]], C.r, 3, null, kr); line([[x0, y + h + 29], [x0 + L * keep, y + h + 29]], C.r, 3, null, kr);
      txt('Reste à combler à 15 h 15 : 4,3 GW', x0, y + h + 120, { size: 60, w: 700, col: C.r, alpha: kr }); }
  }
  // m1 / m2 / m3: ladder of means (illustrative); imports beside it; two gas plants on strike
  const LAD18 = [
    { n: 'nucléaire', c: C.nuc, h: 90 }, { n: 'hydraulique', c: C.hyd, h: 150 }, { n: 'gaz', c: C.gas, h: 215, gas: 1 },
    { n: 'charbon', c: C.orange, h: 285 }, { n: 'fioul', c: C.r, h: 355 }, { n: 'Réserves', c: C.y, h: 440 },
  ];
  function drawM18(S, phase) {
    const bx = 250, by = 730, sw = 190, k = phase === 1 ? ON(S, 0.1, 0.5) : 1;
    line([[bx, by], [bx + sw * 6 + 20, by]], C.axis, 2, null, k); line([[bx, by], [bx, by - 500]], C.axis, 2, null, k);
    txt('moyens, du moins cher au plus cher → (schéma illustratif)', bx, by + 44, { size: 28, col: C.sec, tick: true, alpha: k });
    txt('coût ↑', bx - 14, by - 480, { size: 28, col: C.sec, align: 'right', tick: true, alpha: k });
    const lit = [phase === 1 ? ON(S, 0.6) : 1, phase === 1 ? ON(S, 1.0) : 1, phase === 1 ? ON(S, S.at('de plus en plus') - 0.3) : 1,
      phase === 1 ? 0 : phase === 2 ? ON(S, S.at('fioul') - 0.3) : 1, phase === 1 ? 0 : phase === 2 ? ON(S, S.at('fioul') - 0.1) : 1, phase === 3 ? ON(S, S.at('les réserves') - 0.4) : 0];
    const st = phase === 1 ? 0 : phase === 2 ? ON(S, S.at('853') - 0.4, 0.6) : 1;
    LAD18.forEach((s, i) => {
      const x = bx + i * sw, h = s.h, on = lit[i], sk = phase === 1 ? ON(S, 0.1 + i * 0.1, 0.4) : 1;
      if (s.gas) { // gas fleet: six plants, the last two greyed and struck through
        for (let j = 0; j < 6; j++) {
          const x0 = x + 8 + j * (sw - 16) / 6, w = (sw - 16) / 6 - 4, off = j >= 4 ? st : 0;
          ctx.save(); ctx.globalAlpha *= sk; ctx.fillStyle = vgrad(by - h, by, off > 0.5 ? '#2a3440' : on > 0.01 ? s.c : '#3a4a5c', 0.35 + 0.6 * on * (1 - off), 0.25); ctx.fillRect(x0, by - h, w, h); ctx.restore();
          if (off) { ctx.save(); ctx.globalAlpha *= off; ctx.strokeStyle = C.r; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x0, by - h); ctx.lineTo(x0 + w, by); ctx.moveTo(x0 + w, by - h); ctx.lineTo(x0, by); ctx.stroke(); ctx.restore(); }
        }
      } else {
        ctx.save(); ctx.globalAlpha *= sk; ctx.fillStyle = vgrad(by - h, by, on > 0.01 ? s.c : '#3a4a5c', 0.35 + 0.6 * on, 0.25); ctx.fillRect(x + 6, by - h, sw - 12, h); ctx.restore();
      }
      if (on) { ctx.save(); ctx.globalAlpha *= on; ctx.shadowColor = s.c; ctx.shadowBlur = i === 5 ? 40 : 18; ctx.fillStyle = s.c; ctx.fillRect(x + 6, by - h, sw - 12, 6); ctx.restore(); }
      if (i < 5) txt(s.n, x + sw / 2, by - h - 20, { size: 30, w: 700, col: on > 0.5 ? C.txt : C.dis, align: 'center', alpha: sk });
    });
    pill('Réserves', bx + 5 * sw + sw / 2, by - 440 - 34, C.y, { size: 34, alpha: Math.max(lit[5], 0), tc: C.y });
    if (lit[5] < 0.5) txt('réserves', bx + 5 * sw + sw / 2, by - 440 - 20, { size: 30, w: 700, col: C.dis, align: 'center', alpha: (phase === 1 ? ON(S, 0.6, 0.4) : 1) * (1 - lit[5] * 2) });
    if (st) { const gx = bx + 2 * sw + 8 + 4 * (sw - 16) / 6, gy = by - 215; leader(gx + 25, gy - 4, bx + 40, by - 560 + 24, C.r, st, 0);
      pill('Grève : Combigolfe et Cycofos (Engie, Fos-sur-Mer), 853 MW', bx, by - 560, C.r, { size: 30, align: 'left', alpha: st }); }
    // imports, beside the ladder
    const ki = phase === 1 ? 0 : phase === 2 ? ON(S, S.at('importe') - 0.4) : 1;
    if (ki) { const ix = 1530, iy = 330; ctx.save(); ctx.globalAlpha *= ki; rrect(ix, iy, 290, 300, 14, '#121a23', C.wind); ctx.restore();
      for (let j = 0; j < 3; j++) arrow(ix + 250, iy + 90 + j * 70, ix + 60, iy + 90 + j * 70, C.wind, 8, 24, ki);
      pill('La France importe déjà', ix + 145, iy - 36, C.wind, { size: BIG, alpha: ki, tc: C.txt }); }
  }
  // p1 / p2: shared offer curve of the secondary reserve (illustrative), then the price at 15 h 15
  const OFB = { x: 230, y: 185, w: 1590, h: 520 };
  function offers(S, build, xn, showN, kk = 1) {
    const ch = chart(OFB, 0, OFF.tot, 0, 16500);
    ctx.save(); ctx.globalAlpha *= kk;
    grid2(ch, [0, 5000, 10000, 15000], (v) => nf(v), [], null, { unit: '€/MWh' });
    txt('offres de réserve secondaire, classées par prix croissant (schéma illustratif) →', ch.box.x, ch.box.y + ch.box.h + 40, { size: 26, col: C.sec });
    legend(ch.box.x + 30, ch.box.y + 30, [['France', C.y], ['voisins', C.wind]], { size: 28 });
    OFF.b.forEach((o, i) => {
      if (o.x0 > build) return;
      const mine = (i * 7) % 3 === 0, col = mine ? C.y : C.wind, lit = showN && o.x0 < xn;
      const x0 = ch.X(o.x0) + 1, x1 = ch.X(Math.min(o.x1, build)) - 1, y = ch.Y(Math.max(o.v, 120));
      ctx.save(); ctx.fillStyle = vgrad(y, ch.Y(0), col, lit ? 1 : showN ? 0.35 : 0.8, 0.25); ctx.fillRect(x0, y, x1 - x0, ch.Y(0) - y); ctx.restore();
    });
    if (showN) {
      const cur = OFF.b.find((o) => xn >= o.x0 && xn < o.x1) || OFF.b[OFF.b.length - 1];
      const X = ch.X(xn), Y = ch.Y(Math.max(cur.v, 120));
      line([[X, ch.box.y - 10], [X, ch.Y(0)]], C.txt, 3, [10, 7], showN);
      txt('demande de toute la zone', X - 14, ch.box.y - 18, { size: 28, w: 700, col: C.txt, align: 'right', alpha: showN });
    }
    ctx.restore(); return ch;
  }
  function drawP18(S, phase) {
    const ch = chart(FW, 10, 18, 100, 22000, { log: true });
    grid2(ch, [100, 200, 500, 1000, 2000, 5000, 15000], (v) => nf(v), [10, 12, 14, 16, 18], hh, { unit: '€/MWh', vlines: 1 });
    panelTitle(FW, [['Prix de l\'énergie de la réserve secondaire, France (PICASSO)', C.y]]);
    ctx.save(); ctx.globalAlpha *= 0.22; ctx.fillStyle = C.g; ctx.fillRect(ch.box.x, ch.Y(270), ch.box.w, ch.Y(150) - ch.Y(270)); ctx.restore();
    const km = phase === 2 ? ON(S, S.at('Le prix marginal') - 0.4) : 0;
    pill('D\'ordinaire : environ 200 €/MWh', ch.box.x + 20, ch.Y(122), C.g, { size: BIG, align: 'left', tc: C.txt, alpha: (phase === 1 ? ON(S, 0.4) : 1) * (1 - km) });
    const tr = phase === 1 ? lerp(10, 15.1, PR(S, 0.2, Math.min(S.dur * 0.6, 4.5))) : lerp(15.1, 18, PR(S, 0.1, 2.6));
    const segs = qpts(ch, D.afrr, { step: true, upto: tr, from: 10, to: 18 }); areaS(ch, segs, C.y, 0.4); lines(segs, C.y, 3);
    const x = ch.X(15.375), y = ch.Y(D.chk.afrr1515);
    if (tr > 15.4) dot(x, y, 9, C.r, 16);
    if (km) { leader(x, y, x - 60, y + 70, C.r, km, 0); pill('prix marginal', x - 60, y + 70, C.r, { size: 34, align: 'right', alpha: km }); }
    const kp = phase === 2 ? ON(S, S.at('14 458') - 0.5) : 0;
    if (kp) { leader(x, y, x + 70, ch.Y(4000), C.r, kp, 0); pill('15 h 15 : 14 458 €/MWh', x + 70, ch.Y(4000), C.r, { size: 34, align: 'left', alpha: kp }); }
    const kc = phase === 2 ? ON(S, S.at('plafond') - 0.5) : 0;
    line([[ch.box.x, ch.Y(15000)], [ch.box.x + ch.box.w, ch.Y(15000)]], C.r, 2.5, [10, 8], kc);
    pill('Plafond : 15 000 €/MWh', ch.box.x + 20, ch.Y(15000) + 2, C.r, { size: BIG, align: 'left', alpha: kc });
  }
  // q1 / q2: one bar in three steps (4 476 → + 5 % → 4 711), paid by those short
  function drawQ18(S, phase) {
    const ax = { x: 260, w: 1450, y: 500 }, X = (v) => ax.x + v / 5000 * ax.w, pmp = 4476, imb = 4711;
    const k = phase === 1 ? ON(S, 0.1, 0.5) : 1;
    line([[ax.x, ax.y + 50], [ax.x + ax.w, ax.y + 50]], C.axis, 3, null, k);
    for (const v of [0, 1000, 2000, 3000, 4000, 5000]) txt(nf(v) + (v === 5000 ? ' €/MWh' : ''), X(v), ax.y + 92, { size: 28, col: C.dis, align: v === 5000 ? 'right' : 'center', tick: true, alpha: k });
    txt('15 h 15, acteurs en manque', ax.x, ax.y - 300, { size: 30, w: 600, col: C.sec, alpha: k });
    const g = phase === 1 ? ease(P(S.lt, 0, 0.5)) : 1;
    const m = phase === 1 ? ease(P(S.lt, S.at('majorée') - 0.3, S.at('majorée') + 0.7)) : 1;
    ctx.save(); ctx.fillStyle = vgrad(ax.y - 40, ax.y + 50, C.sec, 0.95, 0.5); ctx.fillRect(ax.x, ax.y - 40, X(pmp * g) - ax.x, 90); ctx.restore();
    if (m) { ctx.save(); ctx.fillStyle = vgrad(ax.y - 40, ax.y + 50, C.r, 0.95, 0.5); ctx.fillRect(X(pmp), ax.y - 40, (X(imb) - X(pmp)) * m, 90); ctx.restore(); }
    pill('Ce que RTE a payé en moyenne : 4 476 €/MWh', X(pmp) - 10, ax.y - 100, C.sec, { size: BIG, align: 'right', tc: C.txt, alpha: phase === 1 ? ON(S, 0.2) : 1 });
    const kf = phase === 2 ? ON(S, S.at('4 711') - 0.5) : 0;
    pill('+ 5 %', X(pmp) + 14, ax.y - 100, C.r, { size: BIG, align: 'left', alpha: m * (1 - kf) });
    if (kf) {
      line([[X(imb), ax.y - 40], [X(imb), ax.y - 190]], C.r, 2.5, [6, 5], kf);
      pill('Prix des écarts : 4 711 €/MWh', X(imb) + 20, ax.y - 200, C.r, { size: 36, align: 'right', alpha: kf });
      arrow(X(imb) - 40, ax.y + 120, X(imb) - 40, ax.y + 200, C.r, 6, 22, kf);
      ctx.save(); ctx.globalAlpha *= kf; rrect(X(imb) - 380, ax.y + 205, 520, 70, 12, '#121a23', C.r); ctx.restore();
      txt('payé par ceux en manque', X(imb) - 120, ax.y + 252, { size: 34, w: 700, col: C.r, align: 'center', alpha: kf });
    }
  }
  // g1 / g2: national solar profile brought to 1 MWc; shortfall bought at the imbalance price instead of the day-before price
  const PK = D.park, PSH = V15.priceShort;
  const COST = (() => { let c = 0; return PK.fc.map((f, q) => { const d = (f - PK.real[q]) / 10;
    if (d > 0 && PSH[q] != null) c += d * 0.25 * (PSH[q] - D.da[q]); else if (d < 0 && D.imbLong[q] != null) c += -d * 0.25 * (D.da[q] - D.imbLong[q]); return c; }); })();
  const GT = { x: 210, y: 240, w: 1080, h: 290 }, GP = { x: 210, y: 600, w: 1080, h: 130 };
  function drawG18(S, phase) {
    const tc = phase === 1 ? lerp(7, 19, PR(S, 0.4, S.at('600') + 0.2)) : 19;
    const top = chart(GT, 7, 19, 0, 40), bot = chart(GP, 7, 19, 0, 5000);
    grid2(top, [0, 20, 40], (v) => nf(v) + ' %', [7, 9, 11, 13, 15, 17, 19], null, { vlines: 1 });
    panelTitle(GT, [['Production solaire, en % de la puissance installée', C.sol], ['- - prévue la veille', rgba(C.sol, 0.85), 400], ['— réalisée', C.sol, 400]]);
    const fcK = PK.fc.map((v) => v * 10), rlK = PK.real.map((v) => v * 10); // 10 MWc park: MW × 10 = % of installed capacity
    lines(qpts(top, fcK, { upto: 19, from: 7, to: 19 }), C.sol, 2.5, [8, 7], 0.9);
    const rl = qpts(top, rlK, { upto: tc, from: 7, to: 19 }); areaS(top, rl, C.sol, 0.4); fillBetween(top, fcK, rlK, tc, C.r, 0.6, 7); lines(rl, C.sol, 3);
    grid2(bot, [0, 5000], (v) => nf(v), [7, 9, 11, 13, 15, 17, 19], hh, { vlines: 1 });
    panelTitle(GP, [['Prix des écarts (€/MWh)', C.r]]);
    const ps = qpts(bot, PSH, { step: true, upto: tc, from: 7, to: 19 }); areaS(bot, ps, C.r, 0.45); lines(ps, C.r, 2.5);
    if (phase === 1 && tc < 19) line([[top.X(tc), GT.y], [top.X(tc), GP.y + GP.h]], C.txt, 1.5, [5, 6], 0.5);
    // counter and bars (right column)
    const v = COST[Math.min(95, Math.floor(tc * 4))], done = tc >= 19 - 1e-6, cx = 1580;
    txt(done ? '≈ 600 €' : nf(Math.round(v / 10) * 10) + ' €', cx, 380, { size: 84, w: 700, col: C.r, align: 'center' });
    txt('par MWc', cx, 430, { size: 30, w: 600, col: C.sec, align: 'center' });
    const L = 400, x0 = cx - L / 2, wv = L * clamp(v / 600);
    ctx.save(); ctx.fillStyle = vgrad(480, 530, C.r, 0.95, 0.6); ctx.fillRect(x0, 480, wv, 46); ctx.restore();
    const ko = phase === 1 ? ON(S, S.at('environ 5') - 0.4) : 1;
    ctx.save(); ctx.globalAlpha *= ko; ctx.fillStyle = C.sec; ctx.fillRect(x0, 560, Math.max(5, L * 5 / 600), 46); ctx.restore();
    pill('Un jour ordinaire : 5 € par MWc', x0 - 20, 650, C.sec, { size: 30, align: 'left', alpha: ko, tc: C.txt });
    pill('Coût de l\'erreur le 7 décembre : 600 € par MWc', 1840, 172, C.r, { size: BIG, align: 'right', alpha: phase === 1 ? ON(S, S.at('600') - 0.4) : 1 });
  }
  // n1 / k2: Europe map; France and its neighbours
  const EUV = { lon0: -11, lon1: 21, lat0: 35.5, lat1: 59 }, FRC = [2.4, 46.7];
  const NB = [['GB', -1.4, 52.4], ['BE', 4.6, 50.6], ['DE', 9.8, 50.9], ['CH', 8.1, 46.9], ['IT', 10.6, 44.2], ['ES', -3.6, 40.6]];
  const MAPB = { x: 520, y: 120, w: 880, h: 690 };
  function euProj(box, u) { // u: 0 = zoomed on France, 1 = Europe
    const k = Math.cos(47 * Math.PI / 180), s0 = Math.min(box.w / ((EUV.lon1 - EUV.lon0) * k), box.h / (EUV.lat1 - EUV.lat0));
    const z = lerp(2.8, 1, u), s = s0 * z, mlon = lerp(FRC[0], (EUV.lon0 + EUV.lon1) / 2, u), mlat = lerp(FRC[1], (EUV.lat0 + EUV.lat1) / 2, u);
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2; return (lon, lat) => [cx + (lon - mlon) * k * s, cy - (lat - mlat) * s];
  }
  function drawEurope(pr, a = 1) {
    ctx.save(); ctx.globalAlpha *= a;
    for (const f of EU.features) {
      const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates, fr = f.properties.iso === 'FR';
      for (const pg of polys) { const ring = pg[0]; if (fr && ring[0][1] < 40) continue;
        ctx.beginPath(); ring.forEach(([lo, la], i) => { const [x, y] = pr(lo, la); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath();
        ctx.fillStyle = fr ? '#1d2a22' : '#131d28'; ctx.fill(); if (fr) { ctx.fillStyle = rgba(C.y, 0.14); ctx.fill(); }
        ctx.strokeStyle = fr ? rgba(C.y, 0.7) : '#2c4058'; ctx.lineWidth = fr ? 2.5 : 1.5; ctx.stroke(); }
    }
    ctx.restore();
  }
  function euLinks(pr, ks, col = C.y) {
    const [fx, fy] = pr(...FRC);
    NB.forEach(([, lo, la], i) => { const k = ks[i]; if (!k) return; const [x, y] = pr(lo, la); line([[fx, fy], [lerp(fx, x, k), lerp(fy, y, k)]], col, 4, null, 0.9); if (k > 0.98) dot(x, y, 9, col, 16); });
    dot(fx, fy, 11, col, 18);
  }
  function drawN18(S) {
    const u = ease(P(S.lt, 0, 2.0)), pr = euProj(MAPB, u);
    ctx.save(); ctx.beginPath(); ctx.rect(PANEL.x, PANEL.y, PANEL.w, PANEL.h - 44); ctx.clip(); drawEurope(pr); ctx.restore();
    const t0 = 1.8, per = Math.max(0.3, (S.dur * 0.8 - t0) / 6);
    euLinks(pr, NB.map((_, i) => ease(P(S.lt, t0 + i * per, t0 + (i + 1) * per))));
  }
  function drawK2v18(S) {
    const pr = euProj(MAPB, 1); drawEurope(pr); euLinks(pr, NB.map(() => 1), rgba(C.y, 0.35));
    txt('7 décembre', MAPB.x - 140, MAPB.y + 60, { size: 40, w: 700, col: C.txt, align: 'center' });
    const [fx, fy] = pr(...FRC), t0 = S.at('nos voisins') - 0.8;
    NB.forEach(([, lo, la], i) => { const [x, y] = pr(lo, la), v = ease(P(S.lt, t0 + i * 0.15, t0 + 0.8 + i * 0.15)); if (v) arrow(x, y, lerp(x, lerp(x, fx, 0.78), v), lerp(y, lerp(y, fy, 0.78), v), C.g, 9, 26); });
    pill('Renfort des voisins : jusqu\'à 3 GW', 1850, MAPB.y + 130, C.g, { size: 34, align: 'right', alpha: ON(S, S.at('nos voisins') + 0.3), tc: C.txt });
  }
  function drawK1v18(S) {
    const tr = lerp(0, 24, PR(S, 0.2, 3.0)), ch = chart(FW, 0, 24, 0, 1200);
    grid2(ch, [0, 300, 600, 900, 1200], (v) => nf(v), HRS, hh, { vlines: 1, unit: '€/MWh' });
    const fr = qpts(ch, DK.fr, { step: true, upto: tr }); areaS(ch, fr, C.y, 0.35);
    lines(qpts(ch, DK.de, { step: true, upto: tr }), C.wind, 2.5, [7, 5]); lines(fr, C.y, 3);
    panelTitle(FW, [['3 décembre, Dunkelflaute : prix spot', C.txt], ['France', C.y, 400], ['- - Allemagne', C.wind, 400]]);
    const k = tr >= DK.peakAt + 0.25 ? ON(S, S.at('865') - 0.6) : 0;
    if (k) { const x = ch.X(DK.peakAt + 0.125), y = ch.Y(DK.peak); dot(x, y, 8, C.r, 14); leader(x, y, x - 50, ch.Y(1110), C.r, k, 0); pill('Prix spot, 18 h 45 : la France paie le prix allemand, 865 €/MWh', x - 50, ch.Y(1110), C.r, { size: BIG, align: 'right', alpha: k }); }
  }
  function drawK3v18(S) {
    const u = ease(P(S.lt, 0, 0.8));
    drawCard(CARDS[0], '3 décembre · Dunkelflaute', u);
    if (u) { const b = cardBox(CARDS[0]); ctx.save(); ctx.globalAlpha *= u; const ch = chart(b, 0, 24, 0, 1200);
      grid2(ch, [0, 600, 1200], (v) => nf(v), [0, 12, 24], hh, { vlines: 1, unit: '€/MWh' });
      const fr = qpts(ch, DK.fr, { step: true, upto: 24 }); areaS(ch, fr, C.y, 0.35); lines(qpts(ch, DK.de, { step: true, upto: 24 }), C.wind, 2.5, [7, 5]); lines(fr, C.y, 3);
      ctx.restore(); }
    const v = ease(P(S.lt, 0.3, 1.1)); drawCard(CARDS[1], '7 décembre', v);
    if (v) { const box = { x: CARDS[1].x + 60, y: CARDS[1].y + 90, w: CARDS[1].w - 120, h: CARDS[1].h - 110 }, pr = euProj(box, 1);
      ctx.save(); ctx.globalAlpha *= v; ctx.beginPath(); ctx.rect(CARDS[1].x + 6, CARDS[1].y + 80, CARDS[1].w - 12, CARDS[1].h - 86); ctx.clip(); drawEurope(pr);
      const [fx, fy] = pr(...FRC); NB.forEach(([, lo, la]) => { const [x, y] = pr(lo, la); arrow(x, y, lerp(x, fx, 0.72), lerp(y, fy, 0.72), C.g, 6, 18); }); ctx.restore();
    }
  }

  // ================= v20 (texte/texte_v20.md): one whole sentence per caption (up to two lines);
  // bubbles joined to the exact point by a thin leader made of vertical / horizontal segments only (never diagonal), ≤ 3 per screen =================
  const B20 = 36;
  function callout(s, px, py, bx, by, col, o = {}) {
    const a = o.alpha ?? 1; if (a <= 0.002) return null;
    const size = o.size || B20, ls = Array.isArray(s) ? s : [s], pad = 16, lh = size * 1.25;
    const w = Math.max(...ls.map((l) => tw(l, size, 700))) + 2 * pad, h = ls.length === 1 ? size * 1.55 : ls.length * lh + size * 0.6;
    const x0 = o.align === 'right' ? bx - w : o.align === 'left' ? bx : bx - w / 2, x1 = x0 + w, y0 = by - h / 2, y1 = by + h / 2;
    if (px != null) {
      const pts = px >= x0 + 12 && px <= x1 - 12 ? [[px, py], [px, py > by ? y1 : y0]] : [[px, py], [px, by], [px < x0 ? x0 : x1, by]];
      line(pts, col, 2, null, a * 0.95); ctx.save(); ctx.globalAlpha *= a; dot(px, py, 7, col, 12); ctx.restore();
    }
    ctx.save(); ctx.globalAlpha *= a; ctx.beginPath(); ctx.roundRect(x0, y0, w, h, ls.length === 1 ? h / 2 : 14);
    ctx.fillStyle = rgba(C.bg, 0.94); ctx.fill(); ctx.fillStyle = rgba(col, 0.16); ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
    ls.forEach((l, i) => txt(l, o.center ? (x0 + x1) / 2 : x0 + pad, by - (ls.length - 1) * lh / 2 + i * lh + 1, { size, w: 700, col: o.tc || col, base: 'middle', align: o.center ? 'center' : 'left', alpha: a }));
    return { x0, x1, y0, y1 };
  }
  const lab = (s, x, y, col, o = {}) => txt(s, x, y, { size: o.size || 30, w: 700, col, align: o.align || 'left', base: 'middle', alpha: o.alpha ?? 1, knock: o.knock ?? true });
  const H6 = [0, 6, 12, 18, 24];
  // c1 / c2: imbalance price and day-before spot price, in steps
  const CB20 = { x: 230, y: 240, w: 1590, h: 440 };
  function drawC20(S, phase) {
    const ch = chart(CB20, 0, 24, 0, 6000);
    grid2(ch, [0, 2000, 4000, 6000], (v) => nf(v), H6, hh, { unit: '€/MWh' });
    const tr = phase === 1 ? lerp(0, 24, PR(S, 0.15, BEND(S))) : 24;
    const x0 = ch.X(V.qh1000From), x1 = ch.X(V.qh1000To), kz = phase === 1 ? (tr > 19 ? ON(S, BEND(S) + 0.2, 0.6) : 0) : 1;
    if (kz) { ctx.save(); ctx.fillStyle = rgba(C.r, 0.14 * kz); ctx.fillRect(x0, ch.box.y, x1 - x0, ch.box.h); ctx.restore();
      line([[x0, ch.box.y + 14], [x0, ch.box.y], [x1, ch.box.y], [x1, ch.box.y + 14]], C.r, 2.5, null, kz);
      txt('Plus de 7 h au-dessus de 1 000 €/MWh', x0, ch.box.y - 18, { size: 32, w: 700, col: C.r, alpha: kz }); }
    line([[ch.box.x, ch.Y(1000)], [ch.box.x + ch.box.w, ch.Y(1000)]], C.r, 1.5, [6, 6], 0.6);
    const da = qpts(ch, D.da, { step: true, upto: tr }), im = qpts(ch, V15.priceShort, { step: true, upto: tr });
    areaS(ch, da, C.sec, 0.16); areaS(ch, im, C.r, 0.5); lines(da, C.txt, 2.5); lines(im, C.r, 3);
    legend(ch.box.x + 30, ch.box.y + 50, [['prix des écarts', C.r], ['prix spot fixé la veille', C.txt, null, 1]], { size: 30 });
    const xp = ch.X(15.375), yp = ch.Y(D.chk.imb1515), yd = ch.Y(D.chk.da1515);
    const k1 = phase === 1 ? (tr > 15.5 ? ON(S, S.at('4 711') - 0.8) : 0) : 1;
    callout('Prix des écarts, 15 h 15 : 4 711 €/MWh', xp, yp, xp, ch.box.y + 32, C.r, { alpha: k1 });
    if (phase === 2) {
      const k2 = ON(S, S.at('333') - 0.6), k3 = ON(S, S.at('333') + 0.3);
      if (k3) { arrow(xp, yd - 12, xp, yp + 12, C.y, 3, 16, k3); lab('× 14', xp - 22, (yp + yd) / 2, C.y, { size: 44, align: 'right', alpha: k3 }); }
      callout('Prix spot fixé la veille : 333 €/MWh', xp, yd, xp, 788, C.txt, { alpha: k2 });
    }
  }
  // f1: frequency curve and dial together
  const DIAL20 = { x: 1560, y: 430, r: 225, v0: 49.0, v1: 50.2 };
  const dA20 = (v) => (150 + 240 * (v - DIAL20.v0) / (DIAL20.v1 - DIAL20.v0)) * Math.PI / 180;
  function drawF20(S) {
    const box = { x: 210, y: 200, w: 980, h: 500 }, ch = chart(box, 0, 18000, 49.8, 50.1);
    grid2(ch, [49.8, 49.9, 50, 50.1], (v) => nf(v, 1), [0, 7200, 14400], (s) => hh(12 + s / 3600), { vlines: 1, unit: 'Hz' });
    ctx.save(); ctx.fillStyle = rgba(C.g, 0.14); ctx.fillRect(box.x, ch.Y(50.05), box.w, ch.Y(49.95) - ch.Y(50.05)); ctx.restore();
    const cur = lerp(0, 18000, PR(S, 0.2, Math.min(S.dur * 0.6, 4.5)));
    const hs = (t) => { const [a, b, c] = t.split(':').map(Number); return (a - 12) * 3600 + b * 60 + c; };
    const s0 = hs(D.chk.freqLongestFrom), s1 = hs(D.chk.freqLongestTo);
    if (cur > s0) { ctx.save(); ctx.fillStyle = rgba(C.r, 0.22); ctx.fillRect(ch.X(s0), box.y, ch.X(Math.min(cur, s1)) - ch.X(s0), box.h); ctx.restore(); }
    const n = FBINS.length, top = [], bot = [];
    for (let i = 0; i < n; i++) { const s = (i + 0.5) / n * 18000; if (s > cur) break; const b = FBINS[i]; if (!b) continue; top.push([ch.X(s), ch.Y(50 + b[1] / 1000)]); bot.push([ch.X(s), ch.Y(50 + b[0] / 1000)]); }
    if (bot.length > 1) { poly([...top, ...bot.slice().reverse()], C.txt, 0.9); line(bot, C.txt, 1.5); }
    const vCur = 50 + (FM[Math.min(17999, Math.floor(cur))] ?? 0) / 1000;
    if (cur < 17990) line([[ch.X(cur), box.y], [ch.X(cur), box.y + box.h]], C.y, 1.5, [6, 6], 0.8);
    lab('Plage normale', box.x + box.w - 12, ch.Y(50.05) - 22, C.g, { align: 'right', alpha: ON(S, 0.4) });
    const ka = cur > s1 ? ON(S, Math.max(S.at('près d\'une') - 0.4, 0.2)) : 0;
    if (ka) { const yb = ch.Y(50.075), xa = ch.X(s0), xb = ch.X(s1);
      line([[xa, yb + 12], [xa, yb], [xb, yb], [xb, yb + 12]], C.r, 2.5, null, ka); lab('27 min sous la plage', (xa + xb) / 2, yb - 24, C.r, { align: 'center', alpha: ka }); }
    if (cur >= FMIN_S + 600) { const x = ch.X(FMIN_S), y = ch.Y(D.chk.freqMin); callout('Creux : 49,889 Hz à 14 h 52', x, y, x, ch.Y(49.835), C.y, { alpha: ON(S, Math.max(0.3, S.dur * 0.45)) }); }
    const D_ = DIAL20, ri = D_.r - 46;
    const band = (v0, v1, col, al) => { ctx.save(); ctx.beginPath(); ctx.arc(D_.x, D_.y, D_.r, dA20(v0), dA20(v1)); ctx.arc(D_.x, D_.y, ri, dA20(v1), dA20(v0), true); ctx.closePath(); ctx.fillStyle = rgba(col, al); ctx.fill(); ctx.restore(); };
    band(49.0, 50.2, '#16212c', 1); band(49.0, 49.8, C.r, 0.45); band(49.8, 49.95, C.orange, 0.4); band(49.95, 50.05, C.g, 0.6);
    for (const v of [49.4, 49.8, 50.2]) { const a = dA20(v), c = Math.cos(a), s = Math.sin(a); line([[D_.x + c * (D_.r + 4), D_.y + s * (D_.r + 4)], [D_.x + c * (D_.r + 16), D_.y + s * (D_.r + 16)]], C.dis, 2); txt(nf(v, 1), D_.x + c * (D_.r + 50), D_.y + s * (D_.r + 50), { size: 30, col: C.dis, align: 'center', base: 'middle', tick: true }); }
    const an = dA20(vCur);
    line([[D_.x, D_.y], [D_.x + Math.cos(an) * (D_.r - 20), D_.y + Math.sin(an) * (D_.r - 20)]], C.y, 6); dot(D_.x, D_.y, 14, C.y, 16);
    const kc = ON(S, 0.8), a49 = dA20(49.0), ex = D_.x + Math.cos(a49) * (D_.r + 16), ey = D_.y + Math.sin(a49) * (D_.r + 16);
    line([[D_.x + Math.cos(a49) * (ri - 4), D_.y + Math.sin(a49) * (ri - 4)], [ex, ey], [ex, D_.y + D_.r + 40]], C.r, 4, null, kc);
    lab('Coupures à 49,0 Hz', ex, D_.y + D_.r + 66, C.r, { align: 'center', alpha: kc });
  }
  // v1: two vignettes, consumption and solar; the day-before forecast first, then what happened
  function drawV20(S) {
    const k1 = ON(S, 0.1, 0.6), k2 = ON(S, 0.4, 0.6);
    const trF = lerp(0, 24, PR(S, 0.4, Math.max(1.6, S.at('prévisions') + 0.6))), trR = lerp(0, 24, PR(S, S.at('qui se') - 0.3, Math.max(S.at('qui se') + 1.0, S.dur - 0.8)));
    drawCard(CARDS[0], 'Consommation', k1); ctx.save(); ctx.globalAlpha *= k1; vigPanel('c', cardBox(CARDS[0]), trF, trR); ctx.restore();
    drawCard(CARDS[1], 'Solaire', k2); ctx.save(); ctx.globalAlpha *= k2; vigPanel('s', cardBox(CARDS[1]), trF, trR); ctx.restore();
    for (const c of CARDS) legend(c.x + 40, c.y + 112, [['prévu la veille', C.sec, [9, 7]], ...(trR > 0 ? [['réalisé', C.txt]] : [])], { size: 30, alpha: k1 });
  }
  // e1: consumption (grows out of the vignette)
  function consPanel20(box, tr, small) {
    const ch = chart(box, 0, 24, 40000, 92000);
    grid2(ch, small ? [50000, 70000] : [40000, 50000, 60000, 70000, 80000, 90000], (v) => nf(v / 1000) + ' GW', HRS, null, { vlines: 1 });
    if (!small) panelTitle(box, [['Consommation', C.txt], ['— réalisée', C.txt, 400], ['- - prévue la veille', C.sec, 400]]);
    const real = qpts(ch, D.cons, { upto: tr }); areaS(ch, real, C.txt, 0.08);
    fillBetween(ch, D.cons, D.consFc, tr, C.r, 0.55, 9); lines(qpts(ch, D.consFc, { upto: tr }), C.sec, 2.5, [9, 7]); lines(real, C.txt, 3);
    return ch;
  }
  function consAnn(ch, a) {
    if (a <= 0.002) return; const x = ch.X(14), yr = ch.Y(D.cons[56]), yf = ch.Y(D.consFc[56]);
    line([[x, yf], [x, yr]], C.r, 3, null, a); ctx.save(); ctx.globalAlpha *= a; dot(x, yf, 7, C.sec, 8); ctx.restore();
    callout('14 h : + 7,2 GW par rapport à la prévision', x, yr, x + 70, ch.box.y + 40, C.r, { align: 'right', alpha: a });
  }
  function drawE20(S) {
    const u = ease(P(S.lt, 0, 0.9)), box = lerpBox(cardBox(CARDS[0]), FW, u), sv = 1 - ease(P(S.lt, 0, 0.4));
    if (u < 1) { drawCard(CARDS[1], 'Solaire', sv); ctx.save(); ctx.globalAlpha *= sv; vigPanel('s', cardBox(CARDS[1]), 24, 24); ctx.restore(); drawCard(CARDS[0], 'Consommation', 1 - u); }
    const ch = consPanel20(box, 24, u < 0.6); if (u >= 0.6) hAxis(ch, HRS, undefined); else hAxis(ch, [0, 12, 24]);
    if (u >= 1) consAnn(ch, ON(S, S.at('7,2') - 0.6));
  }
  // t1 / t2 / t3: consumption on the left, temperature map on the right (day-before forecast, then same-day forecast)
  function drawT20(S, phase) {
    const u = phase === 1 ? ease(P(S.lt, 0, 0.9)) : 1, box = lerpBox(FW, TB, u);
    const ch = consPanel20(box, 24, false); hAxis(ch, u < 0.5 ? HRS : H6);
    if (phase === 1) consAnn(ch, 1 - ease(P(S.lt, 0, 0.3)));
    const a = phase === 1 ? ON(S, 0.5, 0.7) : 1, pr = drawFrance(TMAP, a, C.wind);
    const names = Object.keys(D.cities), ds = names.map(tempDelta), m = phase === 1 ? ease(P(S.lt, S.at('plus froid') - 0.6, S.at('plus froid') + 0.6)) : 1;
    names.forEach((c, i) => { const [x, y] = pr(...D.cities[c]), t = clamp(-ds[i] / 2.2) * m; ctx.save(); ctx.globalAlpha *= a;
      dot(x, y, 12 + 14 * t, `rgba(${Math.round(lerp(150, 60, t))},${Math.round(lerp(165, 140, t))},${Math.round(lerp(185, 246, t))},0.9)`); ctx.restore(); });
    const kc = phase === 3 ? ON(S, S.at('En moyenne') - 0.2) : 0;
    txt(m < 0.5 ? 'Températures, prévision de la veille' : 'Températures, prévision du jour même', TMAP.x + TMAP.w / 2, TMAP.y + TMAP.h + 40, { size: 30, w: 600, col: m < 0.5 ? C.sec : C.txt, align: 'center', alpha: a * (1 - kc) });
    const [px, py] = pr(...D.cities.Paris);
    callout('Paris : − 1,9 °C', px, py, px, py - 90, C.wind, { tc: C.txt, alpha: phase === 1 ? ON(S, S.at('plus froid') + 0.3) : 1 });
    callout('Moyenne France : − 0,8 °C ≈ + 2 GW', null, null, TMAP.x + TMAP.w / 2, TMAP.y + TMAP.h + 28, C.wind, { tc: C.txt, alpha: kc });
  }
  // s1: solar
  function solarPanel20(box, tr, small) {
    const ch = chart(box, 0, 24, 0, 12500);
    grid2(ch, [0, 3000, 6000, 9000, 12000], (v) => nf(v / 1000) + ' GW', HRS, null, { vlines: 1 });
    panelTitle(box, small ? [['Solaire', C.sol], ['— réalisé', C.sol, 400], ['- - prévu', rgba(C.sol, 0.75), 400]] : [['Solaire', C.sol], ['— réalisé', C.sol, 400], ['- - prévu la veille', rgba(C.sol, 0.75), 400]]);
    const real = qpts(ch, D.solar, { upto: tr }); areaS(ch, real, C.sol, 0.45);
    fillBetween(ch, D.solarFc, D.solar, tr, C.r, 0.55, 6); lines(qpts(ch, D.solarFc, { upto: tr }), C.sol, 2.5, [9, 7], 0.8); lines(real, C.sol, 3);
    return ch;
  }
  function drawS20(S) {
    const ch = solarPanel20(FW, lerp(0, 24, PR(S, 0.15, BEND(S) * 0.8)), false); hAxis(ch, HRS);
    const a = ON(S, S.at('5,8') - 0.6); if (!a) return;
    const x = ch.X(14), y = ch.Y(D.chk.solar14), yf = ch.Y(D.chk.solarFc14);
    line([[x, y], [x, yf]], C.r, 3, null, a); ctx.save(); ctx.globalAlpha *= a; dot(x, y, 7, C.r, 10); ctx.restore();
    callout('14 h : 5,8 GW produits, 9,3 GW prévus', x, yf, x, ch.box.y + 45, C.r, { alpha: a });
  }
  // n1 / n2: solar on the left (as for consumption), sky map on the right: suns (day before), then clouds (same day)
  const SKY = { x: 1130, y: 240, w: 700, h: 520 };
  function drawN20(S, phase) {
    const u = phase === 1 ? ease(P(S.lt, 0, 0.9)) : 1, box = lerpBox(FW, TB, u);
    const ch = solarPanel20(box, 24, u > 0.5); hAxis(ch, u < 0.5 ? HRS : H6);
    const a = phase === 1 ? ON(S, 0.5, 0.7) : 1, pr = drawFrance(SKY, a, '#c9d6e3');
    let m;
    if (phase === 1) m = ease(P(S.lt, S.at('des nuages') - 0.3, S.at('des nuages') + 0.9));
    else m = 1 - ease(P(S.lt, S.at('annonçaient') - 0.6, S.at('annonçaient') + 0.2)) * (1 - ease(P(S.lt, S.at('le jour') - 0.2, S.at('le jour') + 0.8)));
    for (const c of Object.keys(D.cities)) {
      const [x, y] = pr(...D.cities[c]);
      const mv = (key) => avg(['ecmwf_ifs025', 'meteofrance_seamless'].map((mm) => MET.models[mm][c][key][14]));
      const c0 = Math.min(mv('cloud_cover_previous_day1'), 39), c1 = Math.max(mv('cloud_cover'), 71), a0 = phase === 1 ? ON(S, 0.6) : 1;
      wIcon(x, y, c0, (1 - m) * a0, 1.1); wIcon(x, y, c1, m * a0, 1.1);
    }
    txt(m < 0.5 ? 'Ciel à 14 h, prévu la veille' : 'Ciel à 14 h, le jour même', SKY.x + SKY.w / 2, SKY.y + SKY.h + 40, { size: 30, w: 600, col: m < 0.5 ? C.sec : C.txt, align: 'center', alpha: a });
    if (phase === 2) callout(['Ciel couvert : 50 % prévu la veille,', '77 % le jour même'], null, null, SKY.x + SKY.w / 2, SKY.y - 62, C.txt, { size: 32, center: 1, alpha: ON(S, S.at('trois quarts') - 0.4) });
  }
  // a1 / a2 / a3: the two red areas stack; then the ordinary-day bar
  function drawA20(S, phase) {
    const u3 = phase === 3 ? ease(P(S.lt, 0.1, 0.9)) : 0, box = lerpBox(AB, AB3, u3);
    const trC = phase === 1 ? lerp(0, 24, PR(S, 0.1, 1.9)) : 24, trS = phase === 1 ? lerp(0, 24, PR(S, 1.6, Math.max(3.2, S.at('même sens') + 0.4))) : 24;
    const ch = gap18(box, trC, trS);
    const k1 = phase === 1 ? ON(S, 1.6) : 1, k2 = phase === 1 ? ON(S, Math.max(3.0, S.at('même sens') - 0.2)) : 1;
    lab('Consommation', ch.X(16.6), ch.Y(3900), C.txt, { size: 32, align: 'center', alpha: k1, knock: false }); lab('+ 7,2 GW', ch.X(16.6), ch.Y(2700), C.txt, { size: 32, align: 'center', alpha: k1, knock: false });
    lab('Solaire', ch.X(12.7), ch.Y(8000), C.txt, { size: 30, align: 'center', alpha: k2, knock: false }); lab('− 3,5 GW', ch.X(12.7), ch.Y(6900), C.txt, { size: 30, align: 'center', alpha: k2, knock: false });
    const k3 = phase === 1 ? 0 : phase === 2 ? ON(S, S.at('plus de 10') - 0.5) : 1;
    callout('Plus de 10 GW d\'écart à 14 h', ch.X(14), ch.Y(stackPos[56]), ch.X(14), ch.box.y + 40, C.txt, { alpha: k3 });
    if (phase === 3) {
      const kb = ease(P(S.lt, 0.8, 1.4)), base = AB.y + AB.h, hT = 400, hO = hT * D.chk.othersMedian / D.chk.gapMeanAbs8to18;
      ctx.save(); ctx.globalAlpha *= kb;
      ctx.fillStyle = vgrad(base - hT, base, C.r, 0.95, 0.45); ctx.fillRect(1450, base - hT * kb, 120, hT * kb);
      ctx.fillStyle = vgrad(base - hO, base, '#dfe8f1', 1, 0.7); ctx.fillRect(1680, base - hO, 120, hO);
      ctx.restore(); rrect(1680, base - hO, 120, hO, 2, null, rgba(C.txt, kb));
      line([[1420, base], [1830, base]], C.axis, 2, null, kb);
      txt('7 décembre', 1510, base + 40, { size: 30, w: 700, col: C.r, align: 'center', alpha: kb });
      txt('Un jour ordinaire', 1740, base + 40, { size: 30, w: 700, col: C.txt, align: 'center', alpha: kb });
      line([[1580, base - hT], [1740, base - hT], [1740, base - hO - 14]], C.y, 2.5, [7, 6], kb); arrow(1740, base - hT + 40, 1740, base - hO - 6, C.y, 3, 14, kb);
      lab('× 5', 1660, base - hT - 40, C.y, { size: 48, align: 'center', alpha: ON(S, S.at('cinq fois') - 0.3) });
    }
  }
  // r1 – r4: a bar of more than 10 GW; what is caught up the same day fades; 4,3 GW are left; fuel, coal on, gas on strike
  function pastille(ls, x, y, col, lit, a) {
    if (a <= 0.002) return 0; const size = 32, lh = 40, w = Math.max(...ls.map((l) => tw(l, size, 700))) + 92, h = ls.length * lh + 34;
    ctx.save(); ctx.globalAlpha *= a; ctx.beginPath(); ctx.roundRect(x, y - h / 2, w, h, 18); ctx.fillStyle = lit ? rgba(col, 0.16) : '#141c25'; ctx.fill();
    ctx.strokeStyle = lit ? col : '#3a4a5c'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
    ctx.save(); ctx.globalAlpha *= a; dot(x + 38, y, 14, lit ? col : '#4a5a6c', lit ? 22 : 0);
    if (!lit) { ctx.strokeStyle = C.r; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x + 24, y + 14); ctx.lineTo(x + 52, y - 14); ctx.stroke(); } ctx.restore();
    ls.forEach((l, i) => txt(l, x + 70, y - (ls.length - 1) * lh / 2 + i * lh + 1, { size, w: 700, col: lit ? C.txt : C.dis, base: 'middle', alpha: a }));
    return w;
  }
  function drawR20(S, phase) {
    const x0 = 230, y = 320, h = 150, L = 1400, tot = V.b3.total, px = L / tot, fc = V.b3.cons / tot;
    const wK = 4300 * px, wE = 3000 * px, xI = x0 + wK, xE = x0 + L - wE;
    const kE = phase === 1 ? ON(S, S.at('une partie') - 0.3, 0.8) : 1, kI = phase === 1 ? 0 : phase === 2 ? ON(S, S.at('comblée') - 0.4, 0.8) : 1;
    const bar = (xa, xb, k) => { // red (consumption) and orange (solar) parts of [xa, xb], faded by k
      const xs = x0 + L * fc; ctx.save(); ctx.globalAlpha *= 1 - k;
      if (xa < xs) { ctx.fillStyle = vgrad(y, y + h, C.r, 0.95, 0.6); ctx.fillRect(xa, y, Math.min(xb, xs) - xa, h); }
      if (xb > xs) { ctx.fillStyle = vgrad(y, y + h, C.orange, 0.95, 0.6); ctx.fillRect(Math.max(xa, xs), y, xb - Math.max(xa, xs), h); } ctx.restore();
      if (k > 0.01) { ctx.save(); ctx.globalAlpha *= k; ctx.fillStyle = rgba('#5b6f86', 0.22); ctx.fillRect(xa + 3, y, xb - xa - 6, h); ctx.setLineDash([10, 8]); ctx.strokeStyle = '#7A93AB'; ctx.lineWidth = 2.5; ctx.strokeRect(xa + 3, y, xb - xa - 6, h); ctx.restore(); }
    };
    const kR = phase >= 3 ? ON(S, 0.3) : 0;
    ctx.save(); if (kR) { ctx.shadowColor = C.r; ctx.shadowBlur = 30 * kR; } ctx.fillStyle = vgrad(y, y + h, C.r, 1, lerp(0.6, 0.85, kR)); ctx.fillRect(x0, y, wK, h); ctx.restore();
    bar(xI, xE, kI); bar(xE, x0 + L, kE);
    if (kE > 0.5) lab('exportations', (xE + x0 + L) / 2, y + h / 2, C.sec, { align: 'center', alpha: kE, knock: false });
    if (kI > 0.5) lab('infrajournalier', (xI + xE) / 2, y + h / 2, C.sec, { align: 'center', alpha: kI, knock: false });
    callout('Exportations prévues la veille → réalisées : − 3 GW à 14 h', (xE + x0 + L) / 2, y, 1830, y - 70, C.wind, { size: 32, align: 'right', tc: C.txt, alpha: kE });
    const kL = phase === 3 ? ON(S, Math.max(0.3, S.at('déficit') - 0.5)) : phase === 4 ? 1 : 0;
    lab('Écart aux prévisions de la veille, 14 h : plus de 10 GW', x0, y + h + 50, C.txt, { size: 32, alpha: 1 - kL, knock: false });
    if (kL) { line([[x0, y + h + 14], [x0, y + h + 30], [x0 + wK, y + h + 30], [x0 + wK, y + h + 14]], C.r, 3, null, kL);
      txt('Reste à combler à 15 h 15 : 4,3 GW', x0, y + h + 110, { size: 56, w: 700, col: C.r, alpha: kL }); }
    if (phase === 4) {
      const kp = ON(S, S.at('le fioul') - 0.3), kg = ON(S, S.at('853') - 0.4), yp = 700;
      let x = x0 + pastille(['Fioul'], x0, yp, C.orange, true, kp) + 30;
      x += pastille(['Charbon'], x, yp, C.orange, true, kp) + 30;
      pastille(['Gaz en grève : Combigolfe et Cycofos', '(Engie, Fos-sur-Mer), 853 MW'], x, yp, C.gas, false, kg);
    }
  }
  // m1: ladder of means as a staircase (illustrative), cheapest to most expensive; demand moves right until the reserves light up
  const STEPS = [
    { n: 'Nucléaire', c: C.nuc, w: 290, h: 70, ic: 'nuc' }, { n: 'Hydraulique', c: C.hyd, w: 230, h: 130, ic: 'hyd' },
    { n: 'Gaz', c: C.gas, w: 280, h: 200, ic: 'gas', off: 0.32 }, { n: 'Charbon', c: C.orange, w: 180, h: 275, ic: 'coal' },
    { n: 'Fioul', c: C.r, w: 180, h: 350, ic: 'oil' }, { n: 'Réserves', c: C.y, w: 250, h: 450, ic: 'res' },
  ];
  function picto(k, x, y, s, col) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s / 50, s / 50); ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.beginPath();
    if (k === 'nuc') { ctx.moveTo(-16, 22); ctx.quadraticCurveTo(-8, 0, -13, -18); ctx.lineTo(13, -18); ctx.quadraticCurveTo(8, 0, 16, 22); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.arc(-4, -25, 6, 0, 7); ctx.arc(8, -27, 5, 0, 7); ctx.fill(); }
    else if (k === 'hyd') { ctx.moveTo(0, -24); ctx.bezierCurveTo(14, -6, 18, 4, 18, 9); ctx.arc(0, 9, 18, 0, Math.PI); ctx.bezierCurveTo(-18, 4, -14, -6, 0, -24); ctx.fill(); }
    else if (k === 'gas') { ctx.moveTo(0, -24); ctx.bezierCurveTo(16, -6, 18, 8, 12, 18); ctx.quadraticCurveTo(0, 26, -12, 18); ctx.bezierCurveTo(-18, 8, -10, -2, -4, -8); ctx.quadraticCurveTo(0, 0, 4, -6); ctx.quadraticCurveTo(4, -14, 0, -24); ctx.fill(); }
    else if (k === 'coal') { ctx.moveTo(-22, 20); ctx.lineTo(-16, 2); ctx.lineTo(-4, -4); ctx.lineTo(4, -16); ctx.lineTo(16, -8); ctx.lineTo(22, 8); ctx.lineTo(16, 20); ctx.closePath(); ctx.fill(); }
    else if (k === 'oil') { ctx.roundRect(-15, -22, 30, 44, 5); ctx.fill(); ctx.fillStyle = C.bg; ctx.fillRect(-15, -9, 30, 4); ctx.fillRect(-15, 6, 30, 4); }
    else if (k === 'res') { ctx.moveTo(6, -26); ctx.lineTo(-14, 4); ctx.lineTo(-1, 4); ctx.lineTo(-6, 26); ctx.lineTo(14, -6); ctx.lineTo(1, -6); ctx.closePath(); ctx.fill(); }
    ctx.restore();
  }
  function drawM20(S) {
    const bx = 260, by = 700, k = ON(S, 0.1, 0.5);
    txt('Moyens de production, du moins cher au plus cher (schéma illustratif)', bx, 160, { size: 30, w: 700, col: C.txt, alpha: k });
    line([[bx - 10, by], [1640, by]], C.axis, 2, null, k); arrow(bx - 10, by, bx - 10, 270, C.dis, 2.5, 14, k);
    txt('coût', bx - 24, 300, { size: 28, col: C.sec, align: 'right', alpha: k });
    const xs = []; let x = bx; for (const s of STEPS) { xs.push(x); x += s.w; }
    const t0 = 0.6, t1 = Math.max(t0 + 1.5, S.at('réserves') + 0.3);
    const xd = lerp(xs[4] + 40, xs[5] + STEPS[5].w * 0.55, ease(P(S.lt, Math.max(t0, S.at('de plus') - 0.3), t1)));
    STEPS.forEach((s, i) => {
      const x0 = xs[i], sk = ON(S, 0.1 + i * 0.12, 0.4), res = i === 5, lit = res ? ease(clamp((xd - x0 - 20) / 40)) : 1;
      const col = res ? (lit > 0.01 ? C.y : '#3a4a5c') : s.c, wOn = s.off ? s.w * (1 - s.off) : s.w;
      ctx.save(); ctx.globalAlpha *= sk; if (res && lit) { ctx.shadowColor = C.y; ctx.shadowBlur = 40 * lit; }
      ctx.fillStyle = vgrad(by - s.h, by, res ? (lit > 0.5 ? C.y : '#3a4a5c') : col, res ? 0.35 + 0.6 * lit : 0.9, res ? 0.25 + 0.4 * lit : 0.45); ctx.fillRect(x0 + 4, by - s.h, wOn - 8, s.h); ctx.restore();
      if (s.off) { const xo = x0 + wOn; ctx.save(); ctx.globalAlpha *= sk; ctx.fillStyle = '#1f2a36'; ctx.fillRect(xo, by - s.h, s.w * s.off - 4, s.h); ctx.strokeStyle = '#4a5a6c'; ctx.lineWidth = 2; ctx.setLineDash([8, 6]); ctx.strokeRect(xo, by - s.h, s.w * s.off - 4, s.h);
        ctx.setLineDash([]); ctx.strokeStyle = rgba(C.r, 0.8); ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(xo + 6, by - 6); ctx.lineTo(xo + s.w * s.off - 10, by - s.h + 6); ctx.stroke(); ctx.restore();
        txt('en grève', xo + (s.w * s.off - 4) / 2, by - s.h - 20, { size: 26, w: 700, col: C.dis, align: 'center', alpha: sk }); }
      ctx.save(); ctx.globalAlpha *= sk; picto(s.ic, x0 + wOn / 2, by - s.h + Math.min(52, s.h / 2), Math.min(70, s.h - 12), res && lit < 0.5 ? '#6b7d90' : C.bg); ctx.restore();
      txt(s.n, x0 + s.w / 2, by + 42, { size: 30, w: 700, col: res && lit < 0.5 ? C.dis : res ? C.y : C.txt, align: 'center', alpha: sk });
    });
    const kd = ON(S, t0, 0.5);
    line([[xd, by + 10], [xd, 250]], xd > xs[5] + 20 ? C.bg : C.txt, 3, [10, 7], kd); lab('demande', xd, 226, C.txt, { align: 'center', alpha: kd });
  }
  // p1 – p3: real price of the secondary reserve (PICASSO), France
  const PB20 = { x: 230, y: 250, w: 1590, h: 450 };
  function drawP20(S, phase) {
    const ch = chart(PB20, 10, 17, 100, 40000, { log: true });
    grid2(ch, [100, 200, 1000, 5000, 15000], (v) => nf(v), [10, 11, 12, 13, 14, 15, 16, 17], hh, { unit: '€/MWh', vlines: 1 });
    txt('Prix de l\'énergie de la réserve secondaire, France (PICASSO)', PB20.x, 196, { size: 30, w: 700, col: C.y });
    const ko = phase === 1 ? ON(S, 0.6) : 1;
    line([[ch.box.x, ch.Y(200)], [ch.box.x + ch.box.w, ch.Y(200)]], C.g, 2.5, null, ko);
    lab('D\'ordinaire : environ 200 €/MWh', ch.box.x + ch.box.w - 8, ch.Y(200) - 24, C.g, { align: 'right', alpha: ko });
    const tr = phase === 1 ? lerp(10, 15.0, PR(S, 0.2, Math.min(S.dur * 0.7, 5))) : phase === 2 ? lerp(15.0, 17, PR(S, 0.2, Math.max(1.6, S.at('épuise') + 0.3))) : 17;
    const segs = qpts(ch, D.afrr, { step: true, upto: tr, from: 10, to: 17 }); areaS(ch, segs, C.y, 0.4); lines(segs, C.y, 3);
    const x = ch.X(15.375), y = ch.Y(D.chk.afrr1515);
    if (tr > 15.4) dot(x, y, 9, C.r, 16);
    const kc = phase === 3 ? ON(S, S.at('presque') - 0.4) : 0;
    line([[ch.box.x, ch.Y(15000)], [ch.box.x + ch.box.w, ch.Y(15000)]], C.r, 2.5, [10, 8], kc);
    lab('Plafond : 15 000 €/MWh', ch.box.x + 12, ch.Y(15000) + 30, C.r, { alpha: kc });
    callout('15 h 15 : 14 458 €/MWh, prix marginal', x, y, x, 262, C.r, { alpha: phase === 3 ? ON(S, S.at('Le prix marginal') - 0.3) : 0 });
  }
  // q1 – q3: one bar in three steps (4 476 → + 5 % → 4 711), paid by suppliers and producers who are short
  function drawQ20(S, phase) {
    const ax = { x: 260, w: 1000, y: 520 }, X = (v) => ax.x + v / 5000 * ax.w, pmp = 4476, imb = 4711, yb0 = ax.y - 90;
    const k = phase === 1 ? ON(S, 0.1, 0.5) : 1;
    txt('15 h 15, le 7 décembre', ax.x, 200, { size: 30, w: 700, col: C.sec, alpha: k });
    line([[ax.x, ax.y], [ax.x + ax.w, ax.y]], C.axis, 3, null, k);
    for (const v of [0, 1000, 2000, 3000, 4000, 5000]) txt(nf(v), X(v), ax.y + 44, { size: 30, col: C.dis, align: 'center', tick: true, alpha: k });
    txt('€/MWh', ax.x + ax.w + 60, ax.y + 44, { size: 30, col: C.dis, tick: true, alpha: k });
    const g = phase === 1 ? 0 : phase === 2 ? ease(P(S.lt, 0.2, 1.4)) : 1;
    const m = phase === 1 ? 0 : phase === 2 ? ease(P(S.lt, S.at('majorée') - 0.3, S.at('majorée') + 0.7)) : 1;
    if (g) { ctx.save(); ctx.fillStyle = vgrad(yb0, ax.y, C.sec, 0.95, 0.5); ctx.fillRect(ax.x, yb0, X(pmp * g) - ax.x, ax.y - yb0); ctx.restore(); }
    if (m) { ctx.save(); ctx.fillStyle = vgrad(yb0, ax.y, C.r, 0.95, 0.5); ctx.fillRect(X(pmp), yb0, (X(imb) - X(pmp)) * m, ax.y - yb0); ctx.restore(); }
    const kf = phase === 3 ? ON(S, S.at('4 711') - 0.5) : 0;
    callout('Ce que RTE a payé en moyenne : 4 476 €/MWh', X(pmp), ax.y, X(pmp) + 60, 650, C.sec, { align: 'right', tc: C.txt, alpha: phase === 1 ? 0 : phase === 2 ? ON(S, 0.9) : 1 });
    lab('+ 5 %', (X(pmp) + X(imb)) / 2, yb0 - 40, C.r, { size: 36, align: 'center', alpha: m * (1 - kf) });
    callout('Prix des écarts : 4 711 €/MWh', X(imb), yb0, X(imb) + 60, 300, C.r, { align: 'right', alpha: kf });
    const kb = phase === 1 ? ON(S, S.at('en manque') - 0.4) : 1, bxx = 1340, ym = (yb0 + ax.y) / 2;
    if (kf) arrow(X(imb) + 8, ym, bxx - 6, ym, C.r, 3, 16, kf);
    callout(['Payé par les fournisseurs', 'et producteurs en manque'], null, null, bxx, ym, C.r, { size: 34, align: 'left', tc: C.txt, alpha: kb });
  }
  // g1 – g4: national solar profile per MWc; shortfall bought at the imbalance price instead of the day-before price
  const GT20 = { x: 210, y: 250, w: 1080, h: 280 }, GP20 = { x: 210, y: 610, w: 1080, h: 120 };
  function drawG20(S, phase) {
    const tc = phase === 1 ? lerp(7, 19, PR(S, 0.4, Math.max(2.5, S.at('600') + 0.2))) : 19;
    const top = chart(GT20, 7, 19, 0, 40), bot = chart(GP20, 7, 19, 0, 5000);
    grid2(top, [0, 20, 40], (v) => nf(v) + ' %', [7, 9, 11, 13, 15, 17, 19], null, { vlines: 1 });
    panelTitle(GT20, [['Solaire, en % de la puissance installée', C.sol], ['- - prévu', rgba(C.sol, 0.85), 400], ['— réalisé', C.sol, 400]]);
    const fcK = PK.fc.map((v) => v * 10), rlK = PK.real.map((v) => v * 10);
    lines(qpts(top, fcK, { upto: 19, from: 7, to: 19 }), C.sol, 2.5, [8, 7], 0.9);
    const rl = qpts(top, rlK, { upto: tc, from: 7, to: 19 }); areaS(top, rl, C.sol, 0.4); fillBetween(top, fcK, rlK, tc, C.r, 0.6, 7); lines(rl, C.sol, 3);
    grid2(bot, [0, 5000], (v) => nf(v), [7, 10, 13, 16, 19], hh, { vlines: 1 });
    panelTitle(GP20, [['Prix des écarts (€/MWh)', C.r]]);
    const ps = qpts(bot, PSH, { step: true, upto: tc, from: 7, to: 19 }); areaS(bot, ps, C.r, 0.45); lines(ps, C.r, 2.5);
    if (tc < 19) line([[top.X(tc), GT20.y], [top.X(tc), GP20.y + GP20.h]], C.txt, 1.5, [5, 6], 0.5);
    const v = COST[Math.min(95, Math.floor(tc * 4))], done = tc >= 19 - 1e-6, cx = 1575;
    txt(done ? '≈ 600 €' : nf(Math.round(v / 10) * 10) + ' €', cx, 250, { size: 80, w: 700, col: C.r, align: 'center' });
    txt('par MWc', cx, 296, { size: 32, w: 600, col: C.sec, align: 'center' });
    const base = 730, H_ = 280, hr = H_ * clamp(v / 600), ho = 12;
    ctx.save(); ctx.fillStyle = vgrad(base - H_, base, C.r, 0.95, 0.55); ctx.fillRect(1360, base - hr, 120, hr); ctx.restore();
    line([[1330, base], [1830, base]], C.axis, 2);
    const ko = phase === 1 ? 0 : phase === 2 ? ON(S, S.at('environ 5') - 0.4) : 1;
    ctx.save(); ctx.globalAlpha *= ko; ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 14; ctx.fillStyle = '#f2f6fa'; ctx.fillRect(1650, base - ho, 120, ho); ctx.restore();
    callout(['Coût de l\'erreur le 7 décembre :', '600 € par MWc'], 1420, base - H_, 1830, 385, C.r, { size: 30, align: 'right', tc: C.txt, alpha: done ? (phase === 1 ? ON(S, S.at('600') - 0.2) : 1) : 0 });
    callout(['Un jour ordinaire :', '5 € par MWc'], 1710, base - ho, 1830, 600, C.txt, { size: 30, align: 'right', alpha: ko });
  }
  // k1: 3 December, spot prices France and Germany; France exports to its neighbours
  const KMAP = { x: 1250, y: 150, w: 590, h: 620 };
  function mapArrows(box, a, ks, out, col, lw) { // arrows from France to its neighbours (out) or from the neighbours to France
    const pr = euProj(box, 1); ctx.save(); ctx.globalAlpha *= a; ctx.beginPath(); ctx.rect(box.x, box.y, box.w, box.h); ctx.clip(); drawEurope(pr);
    const [fx, fy] = pr(...FRC);
    NB.forEach(([, lo, la], i) => { const k = ks[i]; if (k <= 0.01) return; const [x, y] = pr(lo, la);
      if (out) arrow(lerp(fx, x, 0.25), lerp(fy, y, 0.25), lerp(fx, x, lerp(0.25, 0.92, k)), lerp(fy, y, lerp(0.25, 0.92, k)), col, lw, 20 + lw);
      else arrow(lerp(x, fx, 0.0), lerp(y, fy, 0.0), lerp(x, fx, lerp(0.05, 0.72, k)), lerp(y, fy, lerp(0.05, 0.72, k)), col, lw, 20 + lw); });
    ctx.restore(); return pr;
  }
  function drawK1v20(S) {
    const box = { x: 210, y: 270, w: 1000, h: 430 }, tr = lerp(0, 24, PR(S, 0.2, 3.2)), ch = chart(box, 0, 24, 0, 1500);
    grid2(ch, [0, 500, 1000, 1500], (v) => nf(v), H6, hh, { vlines: 1 });
    panelTitle(box, [['3 décembre, prix spot (€/MWh) :', C.txt], ['France', C.y, 400], ['- - Allemagne', C.wind, 400]]);
    const fr = qpts(ch, DK.fr, { step: true, upto: tr }); areaS(ch, fr, C.y, 0.3);
    lines(qpts(ch, DK.de, { step: true, upto: tr }), C.wind, 2.5, [7, 5]); lines(fr, C.y, 3);
    const ke = ON(S, S.at('exportait') - 0.5, 1.2);
    mapArrows(KMAP, ON(S, 0.3, 0.6), NB.map((_, i) => ease(P(S.lt, S.at('exportait') - 0.5 + i * 0.12, S.at('exportait') + 0.6 + i * 0.12))), true, C.y, 7);
    txt('la France exporte', KMAP.x + KMAP.w / 2, KMAP.y + KMAP.h + 10, { size: 30, w: 700, col: C.y, align: 'center', alpha: ke });
    const x = ch.X(DK.peakAt + 0.125), y = ch.Y(DK.peak);
    callout(['18 h 45 : France = Allemagne = 865 €/MWh ;', 'la France exporte près de 6 GW'], x, y, x + 60, 340, C.y, { size: 32, align: 'right', tc: C.txt, alpha: tr >= 19 ? ON(S, S.at('865') - 0.6) : 0 });
  }
  // k2 / k3: 7 December, net imports through the day; arrows from the neighbours to France grow through the evening
  const ECH7 = V.ech['2026-12-07'];
  function drawK2v20(S, phase) {
    const box = { x: 210, y: 270, w: 1000, h: 430 }, ch = chart(box, 0, 24, -4000, 13000);
    grid2(ch, [-4000, 0, 4000, 8000], (v) => nf(v / 1000) + ' GW', H6, hh, { vlines: 1 });
    panelTitle(box, [['7 décembre, solde des échanges de la France', C.txt], ['importations +', C.g, 400]]);
    line([[box.x, ch.Y(0)], [box.x + box.w, ch.Y(0)]], C.sec, 2);
    const tr = phase === 1 ? lerp(0, 15.25, PR(S, 0.2, Math.min(S.dur * 0.6, 5))) : lerp(15.25, 24, PR(S, 0.2, Math.max(2, S.at('10 GW') - 0.2)));
    const segs = qpts(ch, ECH7, { upto: Math.min(tr, 23.75) }); areaS(ch, segs, C.g, 0.3, ch.Y(0)); lines(segs, C.g, 3);
    if (tr < 23.9) { const xc = ch.X(tr); line([[xc, box.y], [xc, box.y + box.h]], C.txt, 1.5, [5, 6], 0.6); }
    const imp = Math.max(0, valAt(ECH7, Math.min(tr, 23.74)) || 0) / 1000;
    mapArrows(KMAP, 1, NB.map(() => clamp((imp - 0.3) / 3)), false, C.g, 3 + imp * 1.1);
    txt(imp > 0.3 ? 'la France importe' : 'échanges proches de l\'équilibre', KMAP.x + KMAP.w / 2, KMAP.y + KMAP.h + 10, { size: 30, w: 700, col: imp > 0.3 ? C.g : C.sec, align: 'center' });
    if (phase === 2) { const x = ch.X(23.75), y = ch.Y(9416);
      callout('Importations le soir : jusqu\'à 10 GW', x, y, x + 40, 292, C.g, { align: 'right', tc: C.txt, alpha: tr >= 23.7 ? ON(S, S.at('10 GW') - 0.6) : 0 }); }
  }
  // k4: the two days side by side
  function drawK4v20(S) {
    const u = ON(S, 0, 0.8), v = ON(S, 0.4, 0.8);
    drawCard(CARDS[0], '3 décembre : la France exporte', u); drawCard(CARDS[1], '7 décembre : la France importe', v);
    const b = (c) => ({ x: c.x + 30, y: c.y + 90, w: c.w - 60, h: c.h - 110 });
    mapArrows(b(CARDS[0]), u, NB.map(() => 1), true, C.y, 7);
    mapArrows(b(CARDS[1]), v, NB.map(() => 1), false, C.g, 7);
  }

  // ---------- end (Dunkelflaute ending)
  function priceTrace(box, upto, col, alpha, lw = 3) { const ch = chart(box, 0, 24, 0, 5000); lines(qpts(ch, V15.priceShort, { step: true, upto }), col, lw, null, alpha); return ch; }
  // v18: as in the Dunkelflaute film: the price trace draws itself with the ball, the ball glows on the peak,
  // bounces down three times and lands as the dot of the Power.Klock wordmark
  function drawEnd(lt, dur) {
    const box = { x: 0, y: 330, w: W, h: 560 }, draw = ease(P(lt, 0, 2.4));
    const ch = priceTrace(box, lerp(0, 24, draw), C.y, 0.45, 2.5);
    const peakX = ch.X(15.375) + 6, peakY = ch.Y(D.chk.imb1515);
    const lw = 860, lh = lw * (logo.naturalHeight || 80) / (logo.naturalWidth || 481), ks = lw / (logo.naturalWidth || 481);
    const lx = W / 2 - lw / 2, ly = 470, dx = lx + 286.5 * ks, dy = ly + 69 * ks, dr = 5.5 * ks;
    let bx, by, glow = 26, r = 9;
    if (lt < 2.4) { const h = lerp(0, 24, draw); bx = ch.X(h); by = ch.Y(V15.priceShort[Math.min(95, Math.floor(h * 4))] ?? 0) - 9; if (h > 15.5) { bx = peakX; by = peakY - 9; } }
    else if (lt < 3.0) { bx = peakX; by = peakY - 9; glow = 26 + 50 * Math.sin(Math.PI * P(lt, 2.4, 3.0)); }
    else {
      const u0 = lt - 3.0, hops = [[0, 0.5, 70, 0.6], [0.5, 0.8, 50, 0.45], [0.8, 1, 22, 0.32]]; let t = u0; bx = dx; by = dy;
      for (let i = 0; i < 3; i++) {
        const [f0, f1, hg, d] = hops[i];
        if (t < d) { const v = t / d, y0 = i === 0 ? peakY - 9 : dy; bx = lerp(peakX, dx, lerp(f0, f1, v)); by = lerp(y0, dy, i === 0 ? v * v : v) - hg * 4 * v * (1 - v); break; }
        t -= d;
      }
      r = lerp(9, dr, clamp((u0 - 1.0) / 0.4)); glow = 26 * (1 - clamp((u0 - 1.2) / 0.6));
    }
    const a = ease(P(lt, 4.0, 4.9));
    if (a && logo.naturalWidth) {
      ctx.save(); ctx.globalAlpha = a * 0.85; ctx.fillStyle = C.bg; ctx.beginPath(); ctx.roundRect(lx - 40, ly - 30, lw + 80, lh + 130, 20); ctx.fill(); ctx.restore();
      ctx.save(); ctx.globalAlpha = a; ctx.drawImage(logo, lx, ly, lw, lh); ctx.fillStyle = C.bg; ctx.beginPath(); ctx.arc(dx, dy, dr + 3, 0, 7); ctx.fill(); ctx.restore();
      const t1 = 'Les marchés de l\'électricité, ', w1 = tw(t1, 44, 400), w2 = tw('en clair.', 44, 700), tx = W / 2 - (w1 + w2) / 2;
      txt(t1, tx, ly + lh + 70, { size: 44, col: C.txt, alpha: a }); txt('en clair.', tx + w1, ly + lh + 70, { size: 44, w: 700, col: C.y, alpha: a });
    }
    dot(bx, by, r, C.y, glow);
  }

  // ---------- header, caption band: continuous mask reveal (≈ 120 px feather, constant speed), act card
  function drawHeader(title) {
    if (logo.naturalWidth) ctx.drawImage(logo, 44, 30, 222, 222 * logo.naturalHeight / logo.naturalWidth);
    txt(title, 300, 54, { size: 32, w: 700, col: C.txt, tick: true });
    txt('7 décembre : quand la prévision décroche · décembre 2026', 300, 86, { size: 22, col: C.dis, tick: true, small: 1 });
  }
  const gapOf = (w, sp) => (!w.sp ? 0 : w.thin ? sp * 0.45 : sp);
  // v18 (Dunkelflaute style): one caption at a time, words fade in one after another (line complete in about 1 s),
  // keywords in colour, underlined once the line is complete; the line fades out before the next one
  // v20: one whole sentence per caption, on one or two lines; the break goes after a comma, colon or semicolon,
  // else before a clause word (qui, et, mais…), never inside a bold group; the font shrinks only when needed
  const CONN = new Set(['qui', 'que', 'et', 'mais', 'donc', 'alors', 'via', 'pour', 'puis', 'car', 'dont', 'sur', 'dans', 'avec', 'jusqu\'à', 'payés', 'ce', 'c\'est', 'cela', 'alors', 'tout', 'présents', 'presque', 'le', 'la', 'les']);
  const STRONG = new Set(['qui', 'que', 'reste', 'mais', 'donc', 'alors', 'via', 'pour', 'puis', 'car', 'dont', 'jusqu\'à', 'payés', 'cela', 'présents', 'presque']);
  const CAPMAX = BAND.w - 110;
  function layoutAt(wt) {
    const units = wt.units.map((u, ui) => wt.words.filter((w) => w.unit === ui)), n = units.length;
    let pick = null;
    const DANGLE = /^(alors|de|du|des|le|la|les|un|une|à|au|aux|en|sa|son|ses|leur|leurs|d'|l'|qu'|ce|cette|ces|nos|notre|plus|sur|par|pour|et|que|qui)$/i;
    const PREP = new Set(['sous', 'sur', 'dans', 'avec', 'à', 'au', 'en', 'depuis', 'pendant', 'vers']);
    for (const size of [52, 50, 48, 46, 44, 42, 40, 38]) {
      const sp = tw(' ', size, 600), wid = units.map((ws) => ws.reduce((a, w, i) => a + tw(w.w, size, 600) + (i ? gapOf(w, sp) : 0), 0));
      const span = (a, b) => wid.slice(a, b).reduce((x, y) => x + y, 0) + sp * (b - a - 1);
      const szPen = (52 - size) * 3 + (size < 42 ? 200 : 0);
      if (span(0, n) <= CAPMAX) { const c = { size, cut: n, score: 0, tot: szPen }; if (!pick || c.tot < pick.tot) pick = c; continue; }
      for (let k = 1; k < n; k++) {
        const w1 = span(0, k), w2 = span(k, n); if (w1 > CAPMAX || w2 > CAPMAX) continue;
        const lw = units[k - 1][units[k - 1].length - 1], fw = units[k][0], f = fw.w.toLowerCase();
        const nx = (units[k][1] || (units[k + 1] || [])[0] || { w: '' }).w.toLowerCase();
        let sc = /[,:;.?!]$/.test(lw.w) ? 0 : f === 'et' ? (/^(que|qu'|il|elle|ils|on)/.test(nx) ? 5 : 45) : STRONG.has(f) ? 12 : PREP.has(f) ? 30 : CONN.has(f) ? 40 : 70;
        if (DANGLE.test(lw.w)) sc += 300;
        if (lw.g >= 0 && lw.g === fw.g) sc += 500;
        sc += Math.abs(w1 - w2) / CAPMAX * 25;
        const c = { size, cut: k, score: sc, tot: sc + szPen };
        if (!pick || c.tot < pick.tot) pick = c;
      }
    }
    const size = pick.size, sp = tw(' ', size, 600), groups = [units.slice(0, pick.cut), units.slice(pick.cut)].filter((g) => g.length);
    const lh = size * 1.3, y0 = BAND.y + BAND.h / 2 - (groups.length - 1) * lh / 2 + size * 0.36, rows = [];
    groups.forEach((ln, li) => {
      let x = BAND.x + 54; const row = { y: y0 + li * lh, words: [], spans: {} };
      ln.forEach((ws, ui) => { if (ui) x += sp; ws.forEach((w, wi) => { if (wi) x += gapOf(w, sp); const ww = tw(w.w, size, 600); row.words.push({ ...w, x, ww });
        if (w.g >= 0) { const s_ = row.spans[w.g] || (row.spans[w.g] = { x0: x, x1: x + ww, c: w.c }); s_.x1 = x + ww; } x += ww; }); });
      rows.push(row);
    });
    return { size, rows, lh, n: groups.length, score: pick.score, revealEnd: wt.revealEnd };
  }
  const CAPWARN = [], CAPROWS = {};
  function layoutCaption(cap, dur) {
    const L = layoutAt(Rythme.wordTimes(cap, dur));
    CAPROWS[cap] = L.size + ' px | ' + L.rows.map((r) => r.words.map((w) => (w.sp && r.words.indexOf(w) ? ' ' : '') + w.w).join('')).join(' / ');
    if (L.score >= 70 || L.size < 42) CAPWARN.push(cap + ' [' + L.size + ' px, ' + Math.round(L.score) + ']');
    return L;
  }
  const capCache = {};
  const CAPCOL = { y: C.y, g: C.g, r: C.r };
  function drawCaptionText(L, lt, alpha) {
    ctx.save(); ctx.font = F(600, L.size); ctx.textBaseline = 'alphabetic';
    const ul = ease(P(lt, L.revealEnd + 0.15, L.revealEnd + 0.6));
    for (const row of L.rows) {
      for (const w of row.words) { const a = ease(P(lt, w.tv, w.tv + 0.32)) * alpha; if (a <= 0.002) continue; ctx.globalAlpha = a; ctx.fillStyle = w.c ? CAPCOL[w.c] : C.txt; ctx.fillText(w.w, w.x, row.y); }
      if (ul > 0) for (const sp of Object.values(row.spans)) { ctx.globalAlpha = alpha; ctx.fillStyle = CAPCOL[sp.c]; ctx.fillRect(sp.x0, row.y + 9, (sp.x1 - sp.x0) * ul, 3); }
    }
    ctx.restore();
  }
  function drawCaption(id, lt, dur) {
    rrect(BAND.x, BAND.y, BAND.w, BAND.h, 10, '#0e151c', '#162231');
    ctx.fillStyle = C.y; ctx.fillRect(BAND.x, BAND.y, 6, BAND.h);
    const pcs = capCache[id + dur] || (capCache[id + dur] = Rythme.pieces(D.captionLines[id], dur).map((p) => ({ ...p, L: layoutCaption(p.text, p.dur) })));
    const p = pcs.find((q) => lt < q.start + q.dur) || pcs[pcs.length - 1], u = lt - p.start;
    drawCaptionText(p.L, u, 1 - ease(P(u, p.dur - 0.35, p.dur - 0.03)));
  }

  // ---------- plan
  const SCENES = {
    c1: { draw: (S) => drawC20(S, 1), anim: 3 }, c2: { draw: (S) => drawC20(S, 2), anim: 2, morph: 1 },
    f1: { draw: drawF20, anim: 5 }, v1: { draw: drawV20, anim: 4 },
    e1: { draw: drawE20, anim: 2, morph: 1 },
    t1: { draw: (S) => drawT20(S, 1), anim: 3, morph: 1 }, t2: { draw: (S) => drawT20(S, 2), anim: 1, morph: 1 }, t3: { draw: (S) => drawT20(S, 3), anim: 1, morph: 1 },
    s1: { draw: drawS20, anim: 3 }, n1: { draw: (S) => drawN20(S, 1), anim: 3, morph: 1 }, n2: { draw: (S) => drawN20(S, 2), anim: 2, morph: 1 },
    a1: { draw: (S) => drawA20(S, 1), anim: 4 }, a2: { draw: (S) => drawA20(S, 2), anim: 2, morph: 1 }, a3: { draw: (S) => drawA20(S, 3), anim: 2, morph: 1 },
    r1: { draw: (S) => drawR20(S, 1), anim: 3 }, r2: { draw: (S) => drawR20(S, 2), anim: 2, morph: 1 }, r3: { draw: (S) => drawR20(S, 3), anim: 1, morph: 1 }, r4: { draw: (S) => drawR20(S, 4), anim: 2, morph: 1 },
    m1: { draw: drawM20, anim: 4 },
    p1: { draw: (S) => drawP20(S, 1), anim: 4 }, p2: { draw: (S) => drawP20(S, 2), anim: 2, morph: 1 }, p3: { draw: (S) => drawP20(S, 3), anim: 2, morph: 1 },
    q1: { draw: (S) => drawQ20(S, 1), anim: 2 }, q2: { draw: (S) => drawQ20(S, 2), anim: 2, morph: 1 }, q3: { draw: (S) => drawQ20(S, 3), anim: 2, morph: 1 },
    g1: { draw: (S) => drawG20(S, 1), anim: 5 }, g2: { draw: (S) => drawG20(S, 2), anim: 1, morph: 1 }, g3: { draw: (S) => drawG20(S, 3), anim: 0, morph: 1 }, g4: { draw: (S) => drawG20(S, 4), anim: 0, morph: 1 },
    u1: { draw: drawN18, anim: 5 }, k1: { draw: drawK1v20, anim: 4 }, k2: { draw: (S) => drawK2v20(S, 1), anim: 5 }, k3: { draw: (S) => drawK2v20(S, 2), anim: 3, morph: 1 }, k4: { draw: drawK4v20, anim: 2 },
  };
  const SRC = {
    c1: 'Sources : RTE (prix des écarts, provisoires) ; ENTSO-E (prix spot fixé la veille) · 7 déc. 2026',
    f1: 'Source : Energy-Charts / Fraunhofer ISE, fréquence du réseau d\'Europe continentale mesurée à Fribourg (Allemagne)',
    v1: 'Sources : RTE éCO2mix (consommation, solaire) ; Energy-Charts / ENTSO-E (solaire prévu la veille)',
    e1: 'Source : RTE éCO2mix (ODRÉ) · consommation réalisée et prévue la veille, au quart d\'heure',
    t1: 'Weather data by Open-Meteo.com (CEPMMT, prévisions de la veille et du jour même, 14–15 h) · RTE : environ 2 400 MW par °C en hiver',
    s1: 'Sources : RTE éCO2mix (réalisé) ; Energy-Charts / ENTSO-E (prévu la veille) · solaire France',
    n1: 'Weather data by Open-Meteo.com (CEPMMT et Météo-France, 9 villes, 14 h) · RTE éCO2mix ; Energy-Charts / ENTSO-E',
    a1: 'Calcul PowerKlock (RTE éCO2mix, Energy-Charts) · écarts aux prévisions de la veille ; jour ordinaire : médiane 1er–12 déc.',
    r1: 'Ordres de grandeur ; échanges programmés ENTSO-E ; déclarations REMIT d\'Engie',
    m1: 'Schéma illustratif',
    p1: 'Source : PICASSO (plateforme européenne de la réserve secondaire), via TransnetBW · France · échelle logarithmique',
    q1: 'Source : RTE, prix des écarts et prix moyen pondéré (provisoires), 15 h 15 ; historique depuis 2016',
    g1: 'Calcul PowerKlock : profil solaire national, manque racheté au prix des écarts au lieu du prix de la veille, sans correction le jour même',
    u1: 'Carte : frontières simplifiées · liaisons : schéma illustratif',
    k1: 'Sources : ENTSO-E (prix) ; RTE éCO2mix (échanges physiques) · flèches : schéma illustratif',
    k2: 'Source : RTE éCO2mix (échanges physiques, 7 déc. 2026) · flèches : schéma illustratif',
    k4: 'Sources : ENTSO-E ; RTE éCO2mix · flèches : schéma illustratif',
  };
  for (const [id, from] of [['c2', 'c1'], ['t2', 't1'], ['t3', 't1'], ['n2', 'n1'], ['a2', 'a1'], ['a3', 'a1'], ['r2', 'r1'], ['r3', 'r1'], ['r4', 'r1'], ['p2', 'p1'], ['p3', 'p1'], ['q2', 'q1'], ['q3', 'q1'], ['g2', 'g1'], ['g3', 'g1'], ['g4', 'g1'], ['k3', 'k2']]) SRC[id] = SRC[from];
  const ACTS = [
    ['Le constat', ['c1', 'c2', 'f1', 'v1']], ['Les deux erreurs', ['e1', 't1', 't2', 't3', 's1', 'n1', 'n2']], ['L\'effet', ['a1', 'a2', 'a3', 'r1', 'r2', 'r3', 'r4']],
    ['Le prix', ['m1', 'p1', 'p2', 'p3', 'q1', 'q2', 'q3']], ['Et concrètement ?', ['g1', 'g2', 'g3', 'g4']], ['Et nos voisins ?', ['u1', 'k1', 'k2', 'k3', 'k4']],
  ];
  const TITLE_HOLD = 2.5;
  const plan = [{ kind: 'title', id: 'titre', dur: TITLE_HOLD + Rythme.sceneDuration({ lines: D.captionLines.titre }).dur, act: '7 décembre 2026', caption: CAP.titre, lines: D.captionLines.titre }];
  function measure(id) {
    MEASURE = []; ctx.save(); SCENES[id].draw({ lt: 999, dur: 1000, at: () => 0, id }); ctx.restore();
    const s = MEASURE.slice(); MEASURE = null; ctx.clearRect(0, 0, cv.width, cv.height); return s;
  }
  let prevM = [];
  for (const [act, ids, card] of ACTS) {
    if (card) plan.push({ kind: 'act', id: 'acte', dur: 1.6, act });
    for (const id of ids) { const m = measure(id); const fresh = m.filter((x) => !prevM.includes(x)); prevM = m; plan.push({ kind: 'scene', id, act, caption: CAP[id], lines: D.captionLines[id], drawnText: fresh.join(' '), anim: SCENES[id].anim }); }
  }
  plan.push({ kind: 'end', id: 'fin', dur: Rythme.R.END, act: '' });
  const TL = Rythme.timeline(plan);

  function sceneCtx(it, lt) {
    const pcs = Rythme.pieces(it.lines, it.dur), ws = pcs.flatMap((p) => p.wt.words.map((w) => ({ ...w, t: w.t + p.start })));
    const at = (frag) => {
      const fw = frag.split(' ');
      for (let i = 0; i < ws.length; i++) if (fw.every((f, j) => ws[i + j] && ws[i + j].w.startsWith(f))) return ws[i].t;
      console.error('fragment not found in ' + it.id + ': ' + frag); return 0;
    };
    return { lt, dur: it.dur, at, id: it.id };
  }
  function drift(box, t) { // one slow continuous movement over the whole film (no reset between screens)
    const z = 1.012 + 0.01 * Math.sin(t / 9), cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    ctx.translate(cx + 5 * Math.sin(t / 7), cy + 4 * Math.cos(t / 11)); ctx.scale(z, z); ctx.translate(-cx, -cy);
  }
  const XF = 0.6;
  function render(t) {
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    const idx = TL.items.findIndex((x) => t >= x.start && t < x.start + x.dur), it = TL.items[idx < 0 ? TL.items.length - 1 : idx];
    const lt = t - it.start, pv = TL.items[TL.items.indexOf(it) - 1];
    if (it.kind === 'end') { drawEnd(lt, it.dur); return; }
    drawHeader(it.act);
    if (it.kind === 'title') {
      ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
      const z = 1 + 0.02 * P(lt, 0, it.dur); ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(z, z); ctx.globalAlpha = 1 - ease(P(lt, it.dur - 0.4, it.dur));
      if (vig.naturalWidth) ctx.drawImage(vig, -W / 2, -H / 2, W, H); ctx.restore();
      if (lt >= TITLE_HOLD) { ctx.save(); ctx.globalAlpha = ease(P(lt, TITLE_HOLD, TITLE_HOLD + 0.3)); drawCaption(it.id, lt - TITLE_HOLD, it.dur - TITLE_HOLD); ctx.restore(); }
      return;
    }
    if (it.kind === 'act') {
      const a = ease(P(lt, 0, 0.35)) * (1 - ease(P(lt, it.dur - 0.35, it.dur)));
      rrect(PANEL.x, PANEL.y, PANEL.w, PANEL.h, 12, C.panel, '#151f2a'); rrect(BAND.x, BAND.y, BAND.w, BAND.h, 10, '#0e151c', '#162231'); ctx.fillStyle = C.y; ctx.fillRect(BAND.x, BAND.y, 6, BAND.h);
      txt(it.act, W / 2, 470, { size: 64, w: 700, col: C.txt, align: 'center', base: 'middle', alpha: a });
      ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = C.y; ctx.fillRect(W / 2 - 50, 520, 100 * ease(P(lt, 0.2, 0.8)), 5); ctx.restore(); return;
    }
    rrect(PANEL.x, PANEL.y, PANEL.w, PANEL.h, 12, C.panel, '#151f2a');
    ctx.save(); ctx.beginPath(); ctx.rect(PANEL.x, PANEL.y, PANEL.w, PANEL.h - 44); ctx.clip(); drift(PANEL, t);
    const cross = pv && pv.kind === 'scene' && !SCENES[it.id].morph && lt < XF;
    const u = pv && pv.kind === 'scene' ? ease(P(lt, 0, XF)) : ease(P(lt, 0, 0.35));
    if (cross) { ctx.save(); ctx.globalAlpha = 1 - u; SCENES[pv.id].draw(sceneCtx(pv, pv.dur)); ctx.restore(); }
    ctx.globalAlpha = SCENES[it.id].morph ? 1 : u;
    SCENES[it.id].draw(sceneCtx(it, lt));
    ctx.restore();
    const sa = cross ? u : 1;
    const sameSrc = pv && SRC[pv.id] === SRC[it.id], s1 = ease(P(lt, 0, 0.3)), s2 = ease(P(lt, 0.3, 0.6));
    if (pv && pv.kind === 'scene' && !sameSrc) txt(SRC[pv.id] || '', PANEL.x + 30, PANEL.y + PANEL.h - 16, { size: 24, col: C.dis, tick: true, small: 1, alpha: 1 - s1 });
    txt(SRC[it.id] || '', PANEL.x + 30, PANEL.y + PANEL.h - 16, { size: 24, col: C.dis, tick: true, small: 1, alpha: sameSrc ? 1 : (pv && pv.kind === 'scene' ? s2 : ease(P(lt, 0, 0.35))) });
    drawCaption(it.id, lt, it.dur);
  }

  // ---------- capture API / playback
  window.__duration = TL.duration;
  for (const it of TL.items) if (it.lines) Rythme.pieces(it.lines, it.dur).forEach((p) => layoutCaption(p.text, p.dur));
  window.__capwarn = CAPWARN; window.__caprows = CAPROWS;
  window.__lines = TL.items.filter((it) => it.lines).flatMap((it) => Rythme.pieces(it.lines, it.kind === 'title' ? it.dur - TITLE_HOLD : it.dur).map((p, k) => [it.id, k + 1, it.start + p.start + (it.kind === 'title' ? TITLE_HOLD : 0), p.dur, Rythme.plain(p.text)]));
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

/* « 7 décembre : quand la prévision décroche », v21 : film dessiné sur un canevas 1920 × 1080, dans le style du film Dunkelflaute.
   Données : film_data.json (build_data.py). Légendes : captions_v21.json (build_v21.py lit texte/texte_v21.md) ; le code des écrans
   ne contient aucune légende. Rythme : rythme.js. ?capture=1 expose __ready, __seek, __info, __lines, __duration.
   Chaque section est une fonction draw(k) : k = n° d'écran + avancement (0 → 1). Les légendes d'une section sont réparties sur ses écrans. */
'use strict';
(async function () {
  const W = 1920, H = 1080;
  const Q = new URLSearchParams(location.search);
  const CAPTURE = Q.get('capture') === '1';
  const SCALE = parseFloat(Q.get('scale') || '1');
  const cv = document.getElementById('c');
  cv.width = Math.round(W * SCALE); cv.height = Math.round(H * SCALE);
  if (CAPTURE) document.documentElement.classList.add('capture');
  const mainCtx = cv.getContext('2d'); let ctx = mainCtx;
  const layerCv = document.createElement('canvas'); layerCv.width = cv.width; layerCv.height = cv.height; const layerCtx = layerCv.getContext('2d');

  // ---------- palette (DA § 1 + film Dunkelflaute) : rouge = prix des écarts et manque d'électricité, rien d'autre
  const C = {
    bg: '#0a0e13', panel: '#0d1319', edge: '#17212c', tile: '#1a232e', grid: '#1a2633', axis: '#2a3b4f', txt: '#FFFFFF', sec: '#B8C9D9',
    dis: '#7A93AB', tdis: '#4A6280', y: '#FFFD82', g: '#14D3A9', r: 'rgb(237,105,101)', gap: '#FFAA4C',
    nuc: 'rgb(167,139,250)', hyd: 'rgb(76,141,246)', gas: 'rgb(226,163,59)', wind: 'rgb(127,200,248)',
    sol: 'rgb(245,196,81)', cons: 'rgb(240,123,165)', blue: 'rgb(76,141,246)', coal: 'rgb(159,176,195)', oil: 'rgb(217,138,92)',
  };
  const CAPCOL = { y: C.y, r: C.r, p: C.cons, s: C.sol, b: C.blue, g: C.g };
  const rgba = (c, a) => c.startsWith('#')
    ? `rgba(${parseInt(c.slice(1, 3), 16)},${parseInt(c.slice(3, 5), 16)},${parseInt(c.slice(5, 7), 16)},${a})`
    : c.replace('rgb(', 'rgba(').replace(')', `,${a})`);

  // ---------- load
  const D = await (await fetch('film_data.json')).json();
  const CAPS = await (await fetch('captions_v21.json?' + Date.now())).json();
  const EU = await (await fetch('../../data/geo/europe_simple.json')).json();
  const logo = new Image(); logo.src = '../../assets/logo-header-beta.png';
  await new Promise((ok) => { logo.onload = ok; logo.onerror = ok; });
  await Promise.all(['400', '500', '600', '700'].map((w) => document.fonts.load(`${w} 40px Outfit`)));
  await document.fonts.ready;
  const V = D.v11, V15 = D.v15, MET = D.meteo, PK = D.park, DK = V.dunkel['2026-12-03'], ECH7 = V.ech['2026-12-07']; const EM7 = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 650, 950, 950, 950, 950, 1250, 600, 600, 300, 300, 482, 600, 1550, 1850, 1850, 1850, 1950, 1950, 1950, 1950, 3000, 3000, 2650, 2650, 3050, 3050, 3050, 2750, 1700, 1700, 1600, 1550, 250, 50, 50, 50, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]; // RTE, secours entre gestionnaires de réseau (tso_mutual_emergency), MW

  // ---------- helpers
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, u) => a + (b - a) * u;
  const E = (u) => { u = clamp(u); return u * u * (3 - 2 * u); };
  const P = (t, a, b) => clamp((t - a) / (b - a));
  const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const nf = (v, d = 0) => {
    const s = Math.abs(v).toFixed(d).replace('.', ','); const [i, f] = s.split(',');
    return (v < 0 ? '− ' : '') + i.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (f ? ',' + f : '');
  };
  const F = (w, s) => `${w} ${s}px Outfit, sans-serif`;
  const tw = (s, size, w = 400) => { ctx.save(); ctx.font = F(w, size); const v = ctx.measureText(s).width; ctx.restore(); return v; };
  function txt(s, x, y, o = {}) {
    const { size = 26, w = 400, col = C.txt, align = 'left', base = 'alphabetic', alpha = 1, ls = 0 } = o;
    if (alpha <= 0.003) return 0;
    ctx.save(); ctx.font = F(w, size); ctx.textAlign = align; ctx.textBaseline = base; ctx.letterSpacing = ls + 'px';
    ctx.globalAlpha *= alpha; ctx.fillStyle = col; ctx.fillText(s, x, y); const wd = ctx.measureText(s).width; ctx.restore(); return wd;
  }
  // « texte » en plusieurs couleurs sur une ligne : [[texte, couleur, graisse], …]
  function rich(items, x, y, o = {}) { let xx = x; for (const [s, col, w] of items) xx += txt(s, xx, y, { ...o, col, w: w || o.w || 600 }); return xx; }
  function line(pts, col, lw = 3, dash = null, alpha = 1) {
    if (pts.length < 2 || alpha <= 0.003) return;
    ctx.save(); ctx.globalAlpha *= alpha; ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.lineCap = dash ? 'butt' : 'round';
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); ctx.restore();
  }
  function poly(pts, fill, alpha = 1) {
    if (pts.length < 3 || alpha <= 0.003) return;
    ctx.save(); ctx.globalAlpha *= alpha; ctx.fillStyle = fill; ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill(); ctx.restore();
  }
  function dot(x, y, r, col, glow = 0, alpha = 1) {
    if (alpha <= 0.003) return;
    ctx.save(); ctx.globalAlpha *= alpha; if (glow) { ctx.shadowColor = col; ctx.shadowBlur = glow; }
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.restore();
  }
  // point posé sur une courbe : pastille de couleur cerclée de sombre
  function mark(x, y, col, a = 1) { dot(x, y, 9, C.bg, 0, a); dot(x, y, 6, col, 10, a); }
  function arrow(x0, y0, x1, y1, col, lw = 4, head = 16, alpha = 1) {
    if (alpha <= 0.003) return;
    const a = Math.atan2(y1 - y0, x1 - x0);
    ctx.save(); ctx.globalAlpha *= alpha; ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = lw; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1 - Math.cos(a) * head * 0.8, y1 - Math.sin(a) * head * 0.8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x1, y1);
    ctx.lineTo(x1 - head * Math.cos(a - 0.45), y1 - head * Math.sin(a - 0.45));
    ctx.lineTo(x1 - head * Math.cos(a + 0.45), y1 - head * Math.sin(a + 0.45)); ctx.closePath(); ctx.fill(); ctx.restore();
  }
  function rrect(x, y, w, h, r, fill, stroke, lw = 2) {
    ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
  }
  function vgrad(y0, y1, col, a0, a1) { const g = ctx.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, rgba(col, a0)); g.addColorStop(1, rgba(col, a1)); return g; }
  // ombre douce (les ombres du canevas ne suivent pas l'échelle : on les multiplie par SCALE)
  const shadow = (col, blur, dy = 0) => { ctx.shadowColor = col; ctx.shadowBlur = blur * SCALE; ctx.shadowOffsetY = dy * SCALE; };
  // carte : même style partout (ombre portée, léger dégradé, filet, barre de couleur à gauche prise dans l'arrondi)
  function card(x, y, w, h, o = {}) {
    const { r = 12, fill = '#111a23', stroke = C.edge, accent = null, aw = 5, lw = 1.5, dash = null, lift = 1 } = o;
    ctx.save(); if (lift) shadow('rgba(0,0,0,0.5)', 26 * lift, 10 * lift); ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fillStyle = fill; ctx.fill(); ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.clip();
    const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, 'rgba(255,255,255,0.045)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    if (accent) { ctx.fillStyle = accent; ctx.fillRect(x, y, aw, h); }
    ctx.restore();
    if (stroke) { ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.strokeStyle = stroke; ctx.lineWidth = lw; if (dash) ctx.setLineDash(dash); ctx.stroke(); ctx.restore(); }
  }
  const withA = (a, fn) => { if (a <= 0.003) return; ctx.save(); ctx.globalAlpha *= a; fn(); ctx.restore(); };
  const lerpBox = (a, b, u) => ({ x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), w: lerp(a.w, b.w, u), h: lerp(a.h, b.h, u) });

  // ---------- charts
  function chart(box, x0, x1, y0, y1, o = {}) {
    const X = (v) => box.x + (v - x0) / (x1 - x0) * box.w;
    const Y = o.log ? (v) => box.y + box.h - (Math.log10(v) - Math.log10(y0)) / (Math.log10(y1) - Math.log10(y0)) * box.h
      : (v) => box.y + box.h - (v - y0) / (y1 - y0) * box.h;
    return { box, X, Y, x0, x1, y0, y1 };
  }
  const TICK = 24;
  function axes(ch, yt, fy, xt, fx, a = 1) {
    const { box, X, Y } = ch;
    withA(a, () => {
      for (const v of yt) { const y = Y(v); line([[box.x, y], [box.x + box.w, y]], C.grid, 1.5); txt(fy(v), box.x - 16, y, { size: TICK, col: C.dis, align: 'right', base: 'middle' }); }
      line([[box.x, box.y + box.h], [box.x + box.w, box.y + box.h]], C.axis, 2);
      if (xt) for (const v of xt) { line([[X(v), box.y + box.h], [X(v), box.y + box.h + 7]], C.axis, 2); txt(fx(v), X(v), box.y + box.h + 38, { size: TICK, col: C.dis, align: 'center' }); }
    });
  }
  const hh = (v) => `${Math.floor(v)} h`;
  // 96 quarts d'heure -> points ; step = à plat sur le quart d'heure (prix) ; sinon lignes droites (grandeurs physiques)
  function qpts(ch, arr, { step = false, upto = 24, from = 0, to = 24 } = {}) {
    const segs = [[]];
    for (let q = Math.floor(from * 4); q < Math.min(96, Math.ceil(to * 4)); q++) {
      const v = arr[q], xa = q / 4; if (xa > upto) break;
      if (v == null) { if (segs[segs.length - 1].length) segs.push([]); continue; }
      const cur = segs[segs.length - 1];
      if (step) { cur.push([ch.X(xa), ch.Y(v)]); cur.push([ch.X(Math.min(xa + 0.25, upto)), ch.Y(v)]); } else cur.push([ch.X(xa), ch.Y(v)]);
    }
    if (!step) {
      const last = segs[segs.length - 1], qn = Math.floor(upto * 4);
      if (last.length && qn + 1 < 96 && arr[qn] != null && arr[qn + 1] != null && upto * 4 > qn && upto < to) last.push([ch.X(upto), ch.Y(lerp(arr[qn], arr[qn + 1], upto * 4 - qn))]);
    }
    return segs.filter((s) => s.length > 1);
  }
  const lines = (segs, col, lw, dash, alpha = 1) => segs.forEach((s) => { if (!dash && lw >= 3) line(s, col, lw + 7, null, alpha * 0.1); line(s, col, lw, dash, alpha); });
  const tip = (segs, col, live) => { const a = live === true ? 1 : +live || 0; if (a <= 0.003 || !segs.length) return; const s = segs[segs.length - 1], p = s[s.length - 1]; dot(p[0], p[1], 7, col, 20, a); }; // glowing head of a curve being drawn
  const valAt = (arr, h) => { const q = Math.min(95, Math.floor(h * 4)), u = h * 4 - q; return arr[q + 1] == null ? arr[q] : lerp(arr[q], arr[q + 1], u); };
  function area(ch, segs, col, a0 = 0.35, a1 = 0.02, baseY = null) {
    const yb = baseY ?? ch.box.y + ch.box.h;
    for (const s of segs) { ctx.save(); ctx.fillStyle = vgrad(ch.box.y, yb, col, a0, a1); ctx.beginPath(); ctx.moveTo(s[0][0], yb); s.forEach(([x, y]) => ctx.lineTo(x, y)); ctx.lineTo(s[s.length - 1][0], yb); ctx.closePath(); ctx.fill(); ctx.restore(); }
  }
  // bande entre deux séries (fonctions de l'heure), de from à upto
  function band(ch, lo, hi, from, upto, fill, alpha = 1) {
    if (upto <= from) return; const up = [], dn = [];
    for (let h = from; h < upto; h += 1 / 16) { up.push([ch.X(h), ch.Y(hi(h))]); dn.push([ch.X(h), ch.Y(lo(h))]); }
    up.push([ch.X(upto), ch.Y(hi(upto))]); dn.push([ch.X(upto), ch.Y(lo(upto))]);
    poly(up.concat(dn.reverse()), fill, alpha);
  }
  // bulle : un point sur le point exact + un trait fin vertical / horizontal (un seul angle droit au plus, jamais en biais)
  function bubble(s, px, py, bx, by, col, o = {}) {
    const a = o.alpha ?? 1; if (a <= 0.003) return null;
    const size = o.size || 26, ls = Array.isArray(s) ? s : [s], pad = 18, lh = size * 1.28;
    const w = Math.max(...ls.map((l) => tw(l, size, 600))) + 2 * pad, h = ls.length * lh + 18;
    const x0 = o.align === 'right' ? bx - w : o.align === 'left' ? bx : bx - w / 2, x1 = x0 + w, y0 = by - h / 2, y1 = by + h / 2;
    if (px != null) {
      const pts = px >= x0 + 10 && px <= x1 - 10 ? [[px, py], [px, py > by ? y1 : y0]]
        : py >= y0 + 6 && py <= y1 - 6 ? [[px, py], [px < x0 ? x0 : x1, py]] : [[px, py], [px, by], [px < x0 ? x0 : x1, by]];
      line(pts, col, 1.5, null, a * 0.85); mark(px, py, col, a);
    }
    withA(a, () => { card(x0, y0, w, h, { r: 10, fill: '#16202b', stroke: rgba(col, 0.6), lift: 0.6 });
      ls.forEach((l, i) => txt(l, x0 + pad, by - (ls.length - 1) * lh / 2 + i * lh + 1, { size, w: 600, col: o.tc || col, base: 'middle' })); });
    return { x0, x1, y0, y1 };
  }
  // ligne de repère, étiquetée à son extrémité droite
  function refLine(ch, v, col, label, a = 1, dash = [8, 7]) {
    const y = ch.Y(v), x1 = ch.box.x + ch.box.w; line([[ch.box.x, y], [x1, y]], col, 1.8, dash, a * 0.9);
    txt(label, x1, y - 10, { size: 24, w: 600, col, align: 'right', alpha: a });
  }
  function fit(s, size, w, maxw) { while (size > 16 && tw(s, size, w) > maxw) size -= 1; return size; }

  // ---------- pictogrammes : même trait, même taille, dans une pastille ronde
  function glyph(k, col, lw = 2.6) {
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.beginPath();
    if (k === 'wind') { ctx.moveTo(0, 2); ctx.lineTo(0, 15); for (let i = 0; i < 3; i++) { const t = -Math.PI / 2 + i * 2 * Math.PI / 3; ctx.moveTo(0, 0); ctx.lineTo(Math.cos(t) * 13, Math.sin(t) * 13); } ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, 2.6, 0, 7); ctx.fill(); }
    else if (k === 'nuc') { for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(0, 0, 15, 5.5, i * Math.PI / 3, 0, 7); ctx.stroke(); } ctx.beginPath(); ctx.arc(0, 0, 2.8, 0, 7); ctx.fill(); }
    else if (k === 'hyd') { ctx.moveTo(0, -15); ctx.bezierCurveTo(9, -4, 11, 2, 11, 5); ctx.arc(0, 5, 11, 0, Math.PI); ctx.bezierCurveTo(-11, 2, -9, -4, 0, -15); ctx.closePath(); ctx.stroke(); }
    else if (k === 'gas') { ctx.moveTo(0, -15); ctx.bezierCurveTo(10, -5, 12, 4, 8, 11); ctx.quadraticCurveTo(0, 17, -8, 11); ctx.bezierCurveTo(-12, 5, -7, -1, -3, -5); ctx.quadraticCurveTo(0, 0, 2, -4); ctx.quadraticCurveTo(3, -9, 0, -15); ctx.closePath(); ctx.stroke(); }
    else if (k === 'coal') { ctx.moveTo(-13, 10); ctx.lineTo(-10, -2); ctx.lineTo(-2, -11); ctx.lineTo(8, -8); ctx.lineTo(13, 2); ctx.lineTo(9, 11); ctx.closePath(); ctx.moveTo(-10, -2); ctx.lineTo(0, 1); ctx.lineTo(8, -8); ctx.moveTo(0, 1); ctx.lineTo(2, 11); ctx.stroke(); }
    else if (k === 'oil') { ctx.roundRect(-9, -13, 18, 26, 3); ctx.moveTo(-9, -5); ctx.lineTo(9, -5); ctx.moveTo(-9, 5); ctx.lineTo(9, 5); ctx.stroke(); }
    else if (k === 'xb') { ctx.moveTo(-15, -6); ctx.lineTo(9, -6); ctx.moveTo(4, -11); ctx.lineTo(9, -6); ctx.lineTo(4, -1); ctx.moveTo(15, 6); ctx.lineTo(-9, 6); ctx.moveTo(-4, 1); ctx.lineTo(-9, 6); ctx.lineTo(-4, 11); ctx.stroke(); }
    else if (k === 'adj') { for (const [xx, yy] of [[-8, -6], [4, 0], [-2, 7]]) { ctx.moveTo(-14, yy); ctx.lineTo(14, yy); } ctx.stroke(); for (const [xx, yy] of [[-6, -7], [6, 0], [-1, 7]]) { ctx.beginPath(); ctx.arc(xx, yy, 3.6, 0, 7); ctx.fill(); } }
    else if (k === 'res') { ctx.moveTo(4, -16); ctx.lineTo(-9, 3); ctx.lineTo(-1, 3); ctx.lineTo(-4, 16); ctx.lineTo(9, -4); ctx.lineTo(1, -4); ctx.closePath(); ctx.fill(); }
  }
  function badge(k, x, y, r, col, a = 1, lit = 1) {
    withA(a, () => { ctx.save(); ctx.translate(x, y);
      ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fillStyle = '#111a23'; ctx.fill(); ctx.fillStyle = rgba(col, 0.14 * lit); ctx.fill();
      ctx.strokeStyle = rgba(col, lerp(0.35, 1, lit)); ctx.lineWidth = 2.5; ctx.stroke();
      ctx.scale(r / 26, r / 26); ctx.globalAlpha *= lerp(0.5, 1, lit); glyph(k, col); ctx.restore(); });
  }
  function wIcon(x, y, v, a, s = 1) { // ciel : soleil, éclaircies ou nuages
    if (a <= 0.01) return;
    ctx.save(); ctx.globalAlpha *= a; ctx.translate(x, y); ctx.scale(s, s);
    const sun = (cx, cy, r) => { ctx.fillStyle = C.sol; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill(); ctx.strokeStyle = C.sol; ctx.lineWidth = 3; ctx.lineCap = 'round'; for (let i = 0; i < 8; i++) { const t = i * Math.PI / 4; ctx.beginPath(); ctx.moveTo(cx + Math.cos(t) * (r + 5), cy + Math.sin(t) * (r + 5)); ctx.lineTo(cx + Math.cos(t) * (r + 11), cy + Math.sin(t) * (r + 11)); ctx.stroke(); } };
    const cloud = (cx, cy, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(cx - 12, cy + 4, 11, 0, 7); ctx.arc(cx + 2, cy - 4, 15, 0, 7); ctx.arc(cx + 16, cy + 4, 11, 0, 7); ctx.fill(); ctx.beginPath(); ctx.roundRect(cx - 14, cy + 2, 32, 13, 5); ctx.fill(); };
    if (v < 40) sun(0, 0, 13); else if (v <= 70) { sun(-8, -8, 11); cloud(6, 6, '#dfe8f1'); } else cloud(0, 0, '#aebccb');
    ctx.restore();
  }

  // ---------- cartes
  const FRB = { lon0: -5.2, lon1: 9.8, lat0: 41.2, lat1: 51.3 };
  function frProj(box) {
    const k = Math.cos(46.5 * Math.PI / 180), s = Math.min(box.w / ((FRB.lon1 - FRB.lon0) * k), box.h / (FRB.lat1 - FRB.lat0));
    const ox = box.x + (box.w - (FRB.lon1 - FRB.lon0) * k * s) / 2, oy = box.y + (box.h - (FRB.lat1 - FRB.lat0) * s) / 2;
    return (lon, lat) => [ox + (lon - FRB.lon0) * k * s, oy + (FRB.lat1 - lat) * s];
  }
  function drawFrance(box, alpha = 1, tint = null) {
    const pr = frProj(box);
    withA(alpha, () => { for (const ring of D.franceOutline) {
      ctx.beginPath(); ring.forEach(([lo, la], i) => { const [x, y] = pr(lo, la); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath();
      ctx.save(); shadow('rgba(0,0,0,0.55)', 30, 12); ctx.fillStyle = '#141e29'; ctx.fill(); ctx.restore(); if (tint) { ctx.fillStyle = vgrad(box.y, box.y + box.h, tint, 0.24, 0.05); ctx.fill(); }
      ctx.strokeStyle = '#3d556e'; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.stroke(); } });
    return pr;
  }
  const EUV = { lon0: -11, lon1: 21, lat0: 35.5, lat1: 59 }, FRC = [2.4, 46.7];
  const NB = [['GB', -1.4, 52.4], ['BE', 4.6, 50.6], ['DE', 9.8, 50.9], ['CH', 8.1, 46.9], ['IT', 10.6, 44.2], ['ES', -3.6, 40.6]];
  function euProj(box, u) { // u : 0 = serré sur la France, 1 = Europe
    const k = Math.cos(47 * Math.PI / 180), s0 = Math.min(box.w / ((EUV.lon1 - EUV.lon0) * k), box.h / (EUV.lat1 - EUV.lat0));
    const s = s0 * lerp(2.8, 1, u), mlon = lerp(FRC[0], (EUV.lon0 + EUV.lon1) / 2, u), mlat = lerp(FRC[1], (EUV.lat0 + EUV.lat1) / 2, u);
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2; return (lon, lat) => [cx + (lon - mlon) * k * s, cy - (lat - mlat) * s];
  }
  function drawEurope(pr, a = 1) {
    withA(a, () => { for (const f of EU.features) {
      const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates, fr = f.properties.iso === 'FR';
      for (const pg of polys) { const ring = pg[0]; if (fr && ring[0][1] < 40) continue;
        ctx.beginPath(); ring.forEach(([lo, la], i) => { const [x, y] = pr(lo, la); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath();
        ctx.fillStyle = fr ? '#1b2836' : '#131c26'; ctx.fill(); if (fr) { ctx.fillStyle = rgba(C.blue, 0.16); ctx.fill(); }
        ctx.lineJoin = 'round'; ctx.strokeStyle = fr ? rgba(C.txt, 0.75) : '#2a3d52'; ctx.lineWidth = fr ? 2.2 : 1.3;
        if (fr) { ctx.save(); shadow(rgba(C.blue, 0.55), 26); ctx.stroke(); ctx.restore(); } else ctx.stroke(); } } });
  }
  // flèches de la France vers ses voisins (out) ou des voisins vers la France ; ks : avancement par voisin
  function mapArrows(pr, ks, out, col, lw = 6, a = 1) {
    const [fx, fy] = pr(...FRC);
    NB.forEach(([, lo, la], i) => { const k = ks[i]; if (k <= 0.01) return; const [x, y] = pr(lo, la);
      const os = 0.018 * E(P(k, 0.85, 1)) * Math.sin((NOW.abs || 0) * 2.2 - i * 0.9); // une fois tracée, la flèche garde un léger mouvement dans son sens
      if (out) arrow(lerp(fx, x, 0.22 + os), lerp(fy, y, 0.22 + os), lerp(fx, x, lerp(0.24, 0.92, k) + os), lerp(fy, y, lerp(0.24, 0.92, k) + os), col, lw, 16 + lw, a * Math.min(1, k * 3));
      else arrow(lerp(x, fx, os), lerp(y, fy, os), lerp(x, fx, lerp(0.05, 0.72, k) + os), lerp(y, fy, lerp(0.05, 0.72, k) + os), col, lw, 16 + lw, a * Math.min(1, k * 3)); });
  }

  // ---------- mise en page (cadre et bandeau du film Dunkelflaute)
  const PANEL = { x: 30, y: 120, w: 1860, h: 742 }, TALL = { x: 30, y: 120, w: 1860, h: 882 }, BAR = { x: 30, y: 873, w: 1860, h: 129 };
  const FWB = { x: 190, y: 235, w: 1540, h: 470 };
  let NOW = { j: 0, lt: 0, dur: 1, hiT: 1 };
  const cj = (j, d = 0.8, off = 0) => (NOW.j > j ? 1 : NOW.j < j ? 0 : clamp((NOW.lt - NOW.hiT - off) / d)); // after the highlighted word of caption j
  const fj = (j, a, b) => (NOW.j > j ? 1 : NOW.j < j ? 0 : clamp((NOW.lt / NOW.dur - a) / (b - a)));  // share a→b of caption j
  const breathe = (t0 = 0) => 0.5 + 0.5 * Math.sin((NOW.abs || 0) * 3 + t0);
   // graphique pleine largeur
  const LB = { x: 170, y: 235, w: 900, h: 470 };     // graphique à gauche
  const RMAP = { x: 1190, y: 215, w: 560, h: 470 };  // carte à droite
  const H6 = [0, 6, 12, 18, 24], H3 = [0, 3, 6, 9, 12, 15, 18, 21, 24];
  const gw = (v) => nf(v) + ' GW';
  // titre du graphique et sa légende : « — », « - - » et « ■ » en tête d'un libellé deviennent un trait, des tirets ou un carré dessinés
  function swatch(kind, x, y, col, a = 1) {
    if (kind === '■') { withA(a, () => rrect(x, y - 19, 20, 20, 4, col)); return 30; }
    line([[x, y - 9], [x + 36, y - 9]], col, 3.5, kind === '-' ? [8, 6] : null, a); return 46;
  }
  function head(items, y = 190, x = 150, a = 1) {
    let xx = x;
    for (const [s0, c, w, sc] of items) { let s = s0; const m = s0.match(/^(— |- - |■ )(.*)$/);
      if (m) { xx += swatch(m[1][0], xx, y, sc || c, a); s = m[2]; }
      xx += txt(s, xx, y, { size: 28, col: c, w: w || 600, alpha: a }) + 30; }
    return xx;
  }

  // ================= 1 · Le décryptage : carte du grand chiffre, tuiles, prix des écarts et prix spot, fréquence =================
  const FM = D.freqMilli;
  const FBINS = (() => { const n = 770, out = []; for (let i = 0; i < n; i++) { let mn = 1e9, mx = -1e9;
    for (let s = Math.floor(i * 18000 / n); s < Math.floor((i + 1) * 18000 / n); s++) { const v = FM[s]; if (v != null) { if (v < mn) mn = v; if (v > mx) mx = v; } } out.push(mn > 1e8 ? null : [mn, mx]); } return out; })();
  const minAt = D.chk.freqMinAt.split(':').map(Number), FMIN_S = (minAt[0] - 12) * 3600 + minAt[1] * 60 + minAt[2];
  function tile(x, y, w, h, label, value, sub, a) {
    withA(a, () => { ctx.save(); ctx.translate(0, (1 - a) * 14); card(x, y, w, h, { r: 10, fill: C.tile, stroke: null, accent: C.y, aw: 4 });
      txt(label, x + 32, y + 52, { size: 24, w: 600, col: C.sec, ls: 0.5 });
      txt(value, x + 32, y + 116, { size: fit(value, 50, 700, w - 60), w: 700 });
      if (sub) txt(sub, x + 32, y + 160, { size: 26, col: C.sec }); ctx.restore(); });
  }
  function drawCard(k) {
    const st = (i, a = 0, b = 1) => clamp((k - i - a) / (b - a));
    const n = E(st(0, 0.02, 0.22));
    txt('Lundi 7 décembre 2026 · 15 h 15 · France', W / 2, 222, { size: 36, col: C.dis, align: 'center', alpha: E(st(0, 0, 0.15)) });
    ctx.save(); shadow(rgba(C.r, 0.4), 30); txt('4 711 €/MWh', W / 2, 392 + (1 - n) * 16, { size: 170, w: 700, col: C.r, align: 'center', alpha: n }); ctx.restore();
    txt('prix des écarts payé par les responsables d\'équilibre en écart négatif, pour un quart d\'heure', W / 2, 474, { size: 30, col: C.dis, align: 'center', alpha: E(st(0, 0.2, 0.4)) });
    const tw_ = 540, g = 30, x0 = (W - 3 * tw_ - 2 * g) / 2, y = 556, h = 206;
    tile(x0, y, tw_, h, 'DEPUIS AU MOINS 2016', 'Inédit', 'en France', E(st(0, 0.5, 0.72)));
    tile(x0 + tw_ + g, y, tw_, h, 'LA VEILLE, SUR LE MARCHÉ SPOT', '333 €/MWh', 'même quart d\'heure', E(st(0, 0.62, 0.84)));
    tile(x0 + 2 * (tw_ + g), y, tw_, h, 'FRÉQUENCE DU RÉSEAU EUROPÉEN', '27 min', 'sous 49,95 Hz', E(st(0, 0.74, 0.96)));
  }
  function drawS1(k) {
    const st = (i, a = 0, b = 1) => clamp((k - i - a) / (b - a));
    const aCard = E(st(4, 0.05, 0.2)), aP = 1 - E(st(3, 0, 0.1)) /* price chart opens the film, card shown once at the end (Tom, 16 Dec.) */, aF = E(st(3, 0.1, 0.24)) * (1 - E(st(4, 0, 0.1)));
    withA(aCard, () => drawCard((k - 4) * 1.6));
    withA(aP, () => {
      const box = { x: 190, y: 235, w: 1540, h: 440 }, ch = chart(box, 0, 24, -250, 5000), tr = lerp(0, 24, Math.max(st(0, 0.08, 0.3) * 0.25, fj(0, 0.04, 0.75)));
      head([['Prix, en €/MWh', C.txt], ['— prix des écarts', C.r, 500], ['— prix spot fixé la veille', C.txt, 500]]);
      axes(ch, [0, 1000, 2000, 3000, 4000, 5000], (v) => nf(v), H6, hh);
      const im = qpts(ch, D.imbShort, { step: true, upto: tr }), da = qpts(ch, D.da, { step: true, upto: tr });
      // each element appears with the words that name it (Tom, 16 Dec.)
      const kd = E(st(1, 0.02, 0.3));
      area(ch, im, C.r, 0.4 - 0.15 * kd, 0.04); lines(im, C.r, 3, null, 1 - 0.35 * kd); tip(im, C.r, tr > 0 && tr < 24); lines(da, C.txt, 2.5 + 2 * kd, null, 0.5 + 0.5 * kd);
      const x = ch.X(15.375), yI = ch.Y(D.chk.imb1515), yS = ch.Y(D.chk.da1515);
      const kp = E(cj(0, 0.6)); if (kp > 0) dot(x, yI, 9, C.r, 18 + 22 * breathe() * kp, kp);
      bubble('15 h 15 : 4 711 €/MWh', x, yI, x - 70, yI, C.r, { align: 'right', alpha: kp });
      txt('le plus haut depuis au moins 2016', x - 70, yI + 54, { size: 24, w: 500, col: C.sec, align: 'right', alpha: E(fj(0, 0.72, 0.86)) });
            { const sw = fj(1, 0.05, 0.6); if (sw > 0 && sw < 1) { const h = lerp(0, 15.375, E(sw)); dot(ch.X(h), ch.Y(valAt(D.da, h)), 8, C.txt, 22); } } // a light runs along the spot price
      bubble('Prix spot fixé la veille : 333 €/MWh', x, yS, x, box.y + box.h + 84, C.txt, { alpha: E(cj(1, 0.6)) });
      const kx = E(cj(2, 1.0, -0.3)); // × 14 : the gap between the two prices, drawn from the spot up to the peak
      if (kx > 0) { const xb = x - 46, yt = lerp(yS, yI, kx); line([[x - 8, yS], [xb, yS], [xb, yt]], C.y, 3, null, 1); if (kx > 0.98) line([[xb, yI + 30], [xb, yI]], C.y, 3);
        txt('× 14', xb - 22, (yS + yI) / 2 - 66, { size: 64, w: 700, col: C.y, align: 'right', base: 'middle', alpha: E(cj(2, 0.6, 0.2)) });
        txt('payé par un responsable d\'équilibre en écart négatif', xb - 22, (yS + yI) / 2 - 14, { size: 24, col: C.sec, align: 'right', alpha: E(fj(2, 0.7, 0.85)) }); }
    });
    withA(aF, () => {
      const box = { x: 190, y: 235, w: 1540, h: 470 }, ch = chart(box, 0, 18000, -150, 100), tr = st(3, 0.12, 0.7) * 18000;
      head([['Fréquence du réseau d\'Europe continentale, en Hz', C.txt]]);
      band(ch, () => -50, () => 50, 0, 18000, rgba(C.g, 0.09));
      axes(ch, [-150, -100, -50, 0, 50, 100], (v) => nf(50 + v / 1000, 2), [0, 3600, 7200, 10800, 14400, 18000], (s) => hh(12 + s / 3600));
      txt('49,95 à 50,05 Hz', box.x + box.w - 12, ch.Y(50) + 30, { size: 24, w: 600, col: C.g, align: 'right' });
      const [s0, s1] = D.freqLongest, kb = E(st(3, 0.7, 0.8));
      withA(kb, () => { ctx.fillStyle = rgba(C.y, 0.13); ctx.fillRect(ch.X(s0), ch.Y(-50), ch.X(s1) - ch.X(s0), ch.Y(-150) - ch.Y(-50)); });
      ctx.save(); ctx.strokeStyle = C.sec; ctx.lineWidth = 2; ctx.beginPath();
      FBINS.forEach((b, i) => { const s = (i + 0.5) * 18000 / FBINS.length; if (!b || s > tr) return; const x = ch.X(s); ctx.moveTo(x, ch.Y(b[1]) - 1); ctx.lineTo(x, ch.Y(b[0]) + 1); }); ctx.stroke(); ctx.restore();
      const xm = ch.X((s0 + s1) / 2);
      bubble('27 min sous 49,95 Hz', xm, ch.Y(-50), xm, ch.Y(78), C.y, { alpha: kb });
      txt('épisode le plus long depuis au moins 2022', xm, ch.Y(78) - 44, { size: 24, w: 500, col: C.y, align: 'center', alpha: E(st(3, 0.6, 0.75)) });
      bubble('Creux : 49,889 Hz à 14 h 52', ch.X(FMIN_S), ch.Y(FM[FMIN_S]), ch.X(FMIN_S) + 150, ch.Y(FM[FMIN_S]), C.sec, { align: 'left', tc: C.txt, alpha: E(st(3, 0.82, 0.92)) });
    });
  }

  // ================= 2 · Erreur 1 · la consommation =================
  const cityTemp = (c) => { const p = MET.models.ecmwf_ifs025[c]; return avg(p.temperature_2m.slice(14, 16)) - avg(p.temperature_2m_previous_day1.slice(14, 16)); };
  function consChart(box, trF, trR, a = 1, ticks = H3) {
    const ch = chart(box, 0, 24, 50, 85);
    withA(a, () => {
      axes(ch, [50, 60, 70, 80], gw, ticks, hh);
      const GW = (arr) => arr.map((v) => (v == null ? null : v / 1000)), re = GW(D.cons), fc = GW(D.consFc);
      if (trR > 0) band(ch, (h) => Math.min(valAt(fc, h), valAt(re, h)), (h) => valAt(re, h), 0, Math.min(trR, 23.75), rgba(C.cons, 0.22));
      lines(qpts(ch, fc, { upto: trF }), C.cons, 2.5, [9, 7], 0.9);
      if (trR > 0) { const rr = qpts(ch, re, { upto: trR }); lines(rr, C.cons, 3.5); tip(rr, C.cons, trR < 23.7); } else tip(qpts(ch, fc, { upto: trF }), C.cons, trF > 0 && trF < 23.7);
    });
    return ch;
  }
  function drawS2(k) {
    const st = (i, a = 0, b = 1) => clamp((k - i - a) / (b - a));
    const m = E(st(3, 0, 0.3)), box = lerpBox(FWB, LB, m);
    head([['Consommation de la France', C.cons], ['- - prévue la veille', C.sec, 500, C.cons], ...(k > 1 ? [['— réalisée', C.txt, 500, C.cons]] : [])]);
    const ch = consChart(box, lerp(0, 24, st(0, 0.05, 0.8)), lerp(0, 24, st(1, 0.05, 0.85)), 1, m > 0.5 ? H6 : H3);
    const x = ch.X(14), yr = ch.Y(D.cons[56] / 1000), yf = ch.Y(D.consFc[56] / 1000), kb = E(cj(0, 0.6)), kl = E(cj(0, 0.9, -0.2));
    if (kl > 0) { line([[x, yf], [x, lerp(yf, yr, kl)]], C.txt, 3); dot(x, yf, 6, C.txt, 0, 1); }
    bubble('14 h : + 7,2 GW', x, yr, x, ch.Y(84.2), C.cons, { alpha: kb, size: 28 });
    // carte des températures
    const am = E(st(3, 0.2, 0.45));
    if (am > 0) {
      const kL = E(fj(2, 0.12, 0.3)), kA = E(fj(2, 0.62, 0.78)), aM = am * (1 - kL);
      const pr = drawFrance(RMAP, aM, C.wind), kd = E(st(3, 0.3, 0.6));
      txt('Température à 14 h : écart à la prévision de la veille', RMAP.x + RMAP.w / 2, 190, { size: 26, w: 600, col: C.sec, align: 'center', alpha: am });
      for (const c of Object.keys(D.cities)) { const [cx, cy] = pr(...D.cities[c]), d = cityTemp(c), t = clamp(Math.abs(d) / 2.2);
        dot(cx, cy, (9 + 13 * t) * kd + 7, d < 0 ? rgba(C.wind, 0.14) : rgba(C.sol, 0.14), 0, aM * kd); dot(cx, cy, (9 + 13 * t) * kd, d < 0 ? rgba(C.wind, 0.5 + 0.45 * t) : rgba(C.sol, 0.75), 0, aM); }
      if (kL > 0) withA(kL, () => { const bx = RMAP.x + RMAP.w * 0.27, by = RMAP.y + RMAP.h * 0.42;
        card(RMAP.x + 10, RMAP.y + 40, RMAP.w - 20, RMAP.h - 70, { r: 14, fill: 'rgba(15,22,30,0.92)' });
        // bulb: more lighting under a dark sky
        const kRay = E(fj(2, 0.1, 0.6)); for (let r = 0; r < 8; r++) { const a = r * Math.PI / 4, r0 = 42, r1 = 42 + 34 * kRay; line([[bx + r0 * Math.cos(a), by + r0 * Math.sin(a)], [bx + r1 * Math.cos(a), by + r1 * Math.sin(a)]], C.y, 4, null, kRay); }
        dot(bx, by, 34, rgba(C.y, 0.25 + 0.2 * breathe()), 40); dot(bx, by, 30, C.y, 0); ctx.fillStyle = '#9aa7b4'; ctx.beginPath(); ctx.roundRect(bx - 14, by + 28, 28, 22, [0, 0, 6, 6]); ctx.fill();
        txt('éclairage', bx, by + 96, { size: 28, w: 700, col: C.txt, align: 'center' }); txt('+', bx, by - 60, { size: 56, w: 700, col: C.cons, align: 'center' });
        withA(kA, () => { const hx = RMAP.x + RMAP.w * 0.71, hy = by + 20; // house with rooftop panels producing less
          ctx.fillStyle = '#313e4d'; ctx.beginPath(); ctx.roundRect(hx - 44, hy - 2, 88, 54, [0, 0, 6, 6]); ctx.fill();
          ctx.fillStyle = '#44546a'; ctx.beginPath(); ctx.moveTo(hx - 56, hy + 2); ctx.lineTo(hx, hy - 46); ctx.lineTo(hx + 56, hy + 2); ctx.closePath(); ctx.fill();
          line([[hx - 58, hy + 3], [hx, hy - 47], [hx + 58, hy + 3]], '#9fb0c3', 5);
          ctx.fillStyle = rgba(C.sol, lerp(0.95, 0.22, E(fj(2, 0.72, 0.97)))); ctx.beginPath(); ctx.moveTo(hx - 42, hy - 4); ctx.lineTo(hx - 4, hy - 38); ctx.lineTo(hx + 6, hy - 30); ctx.lineTo(hx - 30, hy + 2); ctx.closePath(); ctx.fill();
          txt('autoconsommation', hx, hy + 76, { size: 28, w: 700, col: C.txt, align: 'center' }); txt('−', hx, hy - 80, { size: 56, w: 700, col: C.sol, align: 'center' }); }); });
      const [px, py] = pr(...D.cities.Paris);
      bubble('Paris : − 1,9 °C', px, py, px - 36, py - 96, C.wind, { align: 'right', tc: C.txt, alpha: E(st(3, 0.5, 0.65)) * (1 - kL) });
      const ky = E(st(3, 0.68, 0.84)), yy = RMAP.y + RMAP.h + 84;
      withA(ky, () => { const cx = RMAP.x + RMAP.w / 2; rich([['Moyenne France : − 0,8 °C', C.wind, 600]], cx - tw('Moyenne France : − 0,8 °C', 30, 600) / 2, yy - 18, { size: 30 }); rich([['≈ + 2 GW de consommation', C.txt, 700]], cx - tw('≈ + 2 GW de consommation', 26, 700) / 2, yy + 20, { size: 26 }); });
      withA(am, () => { dot(RMAP.x + 60, RMAP.y + RMAP.h + 16, 8, C.wind); txt('plus froid que prévu', RMAP.x + 78, RMAP.y + RMAP.h + 24, { size: 22, col: C.dis });
        dot(RMAP.x + 330, RMAP.y + RMAP.h + 16, 8, C.sol); txt('plus doux', RMAP.x + 348, RMAP.y + RMAP.h + 24, { size: 22, col: C.dis }); });
    }
  }

  // ================= 3 · Erreur 2 · le solaire =================
  const cloudAt = (c, key) => avg(['ecmwf_ifs025', 'meteofrance_seamless'].map((mm) => MET.models[mm][c][key][14]));
  function drawS3(k) {
    const st = (i, a = 0, b = 1) => clamp((k - i - a) / (b - a));
    const ch = chart(LB, 6, 20, 0, 12), GW = (arr) => arr.map((v) => (v == null ? null : v / 1000)), fc = GW(D.solarFc), re = GW(D.solar);
    head([['Production solaire de la France', C.sol], ['- - prévue la veille', C.sec, 500, C.sol], ...(k > 1 ? [['— réalisée', C.txt, 500, C.sol]] : [])]);
    axes(ch, [0, 3, 6, 9, 12], gw, [6, 8, 10, 12, 14, 16, 18, 20], hh);
    const trF = lerp(6, 20, st(0, 0.05, 0.75)), trR = lerp(6, 20, st(1, 0.1, 0.85));
    if (trR > 6) { const rs = qpts(ch, re, { upto: trR, from: 6, to: 20 }); area(ch, rs, C.sol, 0.4, 0.04);
      band(ch, (h) => valAt(re, h), (h) => Math.max(valAt(fc, h), valAt(re, h)), 6, trR, rgba(C.sol, 0.13)); lines(rs, C.sol, 3.5); tip(rs, C.sol, trR < 19.9); }
    lines(qpts(ch, fc, { upto: trF, from: 6, to: 20 }), C.sol, 2.5, [9, 7], 0.95);
    const x = ch.X(14);
    const yF = ch.Y(fc[56]), yR = ch.Y(re[56]), kg = E(cj(0, 1.0, 0.2));
    bubble('Prévu : 9,3 GW', x, yF, x + 90, yF, C.sol, { align: 'left', alpha: E(fj(0, 0.4, 0.55)), tc: C.txt });
    if (kg > 0) { line([[x, yF], [x, lerp(yF, yR, kg)]], C.txt, 3); if (kg > 0.95) txt('− 3,5 GW', x - 16, (yF + yR) / 2, { size: 30, w: 700, col: C.txt, align: 'right', base: 'middle' }); }
    bubble('Produit : 5,8 GW', x, yR, x, ch.Y(2.2), C.sol, { alpha: E(cj(0, 0.6)), size: 28 });
    // carte du ciel : prévu la veille puis le jour même
    const am = E(st(0, 0.1, 0.35)), m = fj(1, 0.08, 0.85), pr = drawFrance(RMAP, am, '#c9d6e3'); let ci = 0;
    txt('Nuages de 11 h à 16 h, en % du ciel', RMAP.x + RMAP.w / 2, 190, { size: 26, w: 600, col: C.sec, align: 'center', alpha: am });
    for (const c of Object.keys(D.cities)) { const mc = E(P(m, ci * 0.06, 0.45 + ci++ * 0.06)), [cx, cy] = pr(...D.cities[c]), v = lerp(cloudAt(c, 'cloud_cover_previous_day1'), cloudAt(c, 'cloud_cover'), mc), t = clamp(v / 100);
      const r = 9 + 13 * t, lp = { Lille: 'r', Marseille: 'r', Toulouse: 'b' }[c], lb = nf(Math.round(v)) + ' %'; // étiquettes placées pour ne jamais se toucher ni toucher le titre
      dot(cx, cy, r + 7, rgba('#c9d6e3', 0.1), 0, am); dot(cx, cy, r, rgba('#c9d6e3', 0.25 + 0.6 * t), 0, am);
      if (lp === 'r') txt(lb, cx + r + 12, cy + 1, { size: 22, w: 600, col: C.txt, base: 'middle', alpha: am });
      else txt(lb, cx, lp === 'b' ? cy + r + 28 : cy - r - 11, { size: 22, w: 600, col: C.txt, align: 'center', alpha: am }); }
    const yy = RMAP.y + RMAP.h + 56, cx = RMAP.x + RMAP.w / 2;
    withA(am, () => {
      txt('prévu la veille', cx - 150, yy - 44, { size: 24, col: m < 0.5 ? C.txt : C.dis, align: 'center' });
      txt('50 %', cx - 150, yy + 6, { size: 50, w: 700, col: m < 0.5 ? C.txt : C.dis, align: 'center' });
      withA(E(P(m, 0, 0.2)), () => { arrow(cx - 60, yy - 12, cx + 40, yy - 12, C.dis, 2.5, 12);
        txt('le jour même', cx + 150, yy - 44, { size: 24, col: C.txt, align: 'center' });
        txt(nf(Math.round(lerp(50, 77, E(P(m, 0.1, 1))))) + ' %', cx + 150, yy + 6, { size: 50, w: 700, col: C.txt, align: 'center' }); });
      txt('de nuages en moyenne', cx, yy + 44, { size: 22, col: C.dis, align: 'center' });
    });
  }

  // ================= 4 · Les erreurs s'additionnent =================
  function drawS4(k) {
    const st = (i, a = 0, b = 1) => clamp((k - i - a) / (b - a));
    const ch = chart(FWB, 0, 24, 0, 12);
    const gc = (h) => Math.max(0, valAt(D.gapCons, h)) / 1000, gs = (h) => Math.max(0, valAt(D.gapSolar, h)) / 1000;
    head([['Écart aux prévisions de la veille', C.txt], ['■ consommation en plus', C.cons, 500], ['■ solaire en moins', C.sol, 500]]);
    axes(ch, [0, 3, 6, 9, 12], gw, H3, hh);
    const t1 = lerp(0, 23.75, st(0, 0.05, 0.55)), t2 = lerp(0, 23.75, st(0, 0.4, 0.9));
    band(ch, () => 0, gc, 0, t1, vgrad(FWB.y + 60, FWB.y + FWB.h, C.cons, 0.8, 0.4)); band(ch, gc, (h) => gc(h) + gs(h), 0, t2, vgrad(FWB.y, FWB.y + FWB.h, C.sol, 0.88, 0.5));
    lines(qpts(ch, D.gap.map((v) => (v == null ? null : v / 1000)), { upto: t2 }), C.txt, 3); // total gap, white line as in v18 (Tom, 16 Dec.)
    // « dans le même sens » : the two layers pulse together
    const pu = Math.sin(Math.PI * st(1, 0.05, 0.6));
    if (pu > 0.01) { band(ch, () => 0, (h) => gc(h) + gs(h), 8, 18, rgba(C.txt, 0.10 * pu)); txt('↑ consommation  +  ↑ manque de solaire', ch.X(13), ch.Y(11.2), { size: 28, w: 600, col: C.txt, align: 'center', alpha: pu }); }
    // caption 3: a line rises to the 14 h peak while the figure counts up
    const x = ch.X(14), y = ch.Y((gc(14) + gs(14))), kr = E(fj(2, 0.05, 0.6)), kb = E(cj(2, 0.5, -0.4));
    if (kr > 0) { line([[x, ch.Y(0)], [x, lerp(ch.Y(0), y, kr)]], C.y, 3); if (kr > 0.98) dot(x, y, 9, C.y, 16 + 20 * breathe()); }
    bubble('≈ ' + nf(lerp(0, D.chk.gap14 / 1000, kr), 1) + ' GW à 14 h', x, y, ch.X(17.6), y, C.y, { alpha: Math.max(kb, kr > 0.3 ? 1 : 0), align: 'left', size: 30 });
    const md = E(st(3, 0.05, 0.3)), tm = lerp(0, 23.75, st(3, 0.05, 0.6));
    lines(qpts(ch, D.gapOthersMedianAbs.map((v) => (v == null ? null : v / 1000)), { upto: tm }), C.txt, 2.5, [8, 7], md * 0.85);
    bubble('× ' + nf(Math.round(D.chk.times)) + ' l\'erreur habituelle', null, null, ch.X(4.5), ch.Y(5), C.sec, { alpha: E(st(3, 0.5, 0.7)), size: 30, tc: C.txt });
    { const lb = 'erreur habituelle (médiane des autres jours, 1er–12 déc.)', lx = FWB.x + FWB.w - tw(lb, 22); swatch('-', lx - 48, FWB.y + 3, C.txt, md * 0.85); txt(lb, FWB.x + FWB.w, FWB.y - 4, { size: 22, col: C.sec, align: 'right', alpha: md }); }
  }

  // ================= 5 · Le jour même =================
  function pastille(ic, l1, l2, x, y, w, col, lit, a) {
    withA(a, () => { ctx.save(); ctx.translate(0, (1 - a) * 12);
      card(x, y, w, 112, { r: 14, fill: lit ? '#16202b' : '#10171f', stroke: lit ? rgba(col, 0.75) : C.tdis, lw: 2, dash: lit ? null : [8, 7], lift: lit ? 0.7 : 0 });
      badge(ic, x + 60, y + 56, 34, lit ? col : C.dis, 1, lit ? 1 : 0.3);
      txt(l1, x + 112, y + 50, { size: 28, w: 700, col: lit ? C.txt : C.sec }); txt(l2, x + 112, y + 86, { size: 24, col: lit ? col : C.dis, w: 500 });
      if (lit) dot(x + w - 30, y + 30, 6, C.g, 12); ctx.restore(); });
  }
  function drawS5(k) {
    const st = (i, a = 0, b = 1) => clamp((k - i - a) / (b - a));
    const x0 = 200, L = 1520, y = lerp(392, 320, E(fj(3, 0, 0.22))) /* the bar sits mid-screen, then makes room for what comes under it */, h = 140, tot = V.b3.total, px = L / tot, wK = D.reprise.imbalanceSystemMW * px, wE = 3000 * px, xI = x0 + wK, xE = x0 + L - wE;
    const grow = E(fj(0, 0.02, 0.65)), kI = E(cj(0, 1.0)), kE = E(fj(1, 0.3, 0.85)), kB = E(fj(2, 0.2, 0.45)), kR = E(fj(3, 0.0, 0.2));
    head([['Électricité manquante par rapport aux prévisions de la veille', C.gap]]);
    txt('À 14 h : plus de 10 GW', x0, y - 30, { size: 30, w: 600, alpha: grow * (1 - kR * 0.6) });
    const seg = (xa, xb, kk, col, label) => { // part rattrapée : le rouge laisse place à un contour de la couleur de ce qui l'a comblée
      withA(1 - kk, () => { ctx.fillStyle = vgrad(y, y + h, C.gap, 0.95, 0.6); ctx.fillRect(xa, y, xb - xa, h); });
      withA(kk, () => { ctx.fillStyle = rgba(col, 0.13); ctx.beginPath(); ctx.roundRect(xa + 4, y, xb - xa - 8, h, 6); ctx.fill(); ctx.strokeStyle = rgba(col, 0.9); ctx.lineWidth = 2.5; ctx.setLineDash([9, 7]); ctx.lineDashOffset = -(NOW.abs || 0) * 24; ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset = 0;
        label.forEach((l, i) => txt(l, (xa + xb) / 2, y + h / 2 - (label.length - 1) * 17 + i * 34, { size: i ? 24 : 26, w: i ? 500 : 700, col: i ? C.sec : col, align: 'center', base: 'middle' })); });
    };
    ctx.save(); ctx.beginPath(); ctx.rect(x0, y - 40, L * grow, h + 80); ctx.clip();
    ctx.save(); if (kR) { ctx.shadowColor = C.r; ctx.shadowBlur = 34 * kR; } ctx.fillStyle = vgrad(y, y + h, kR > 0.02 ? C.r : C.gap, 0.95, lerp(0.6, 0.85, kR)); ctx.beginPath(); ctx.roundRect(x0, y, wK, h, [6, 0, 0, 6]); ctx.fill(); ctx.restore();
    seg(xI, xE, kI, C.txt, ['marché infrajournalier', 'achats le jour même']); seg(xE, x0 + L, kE, C.blue, ['exportations commerciales, 14 h', nf(lerp(4.3, 1.3, kE), 1) + ' GW au lieu de 4,3']);
    ctx.restore();
    if (kB > 0 && kR < 1) withA(kB * (1 - kR), () => { // caption 3: buyers outnumber sellers on what is left
      const cx = x0 + wK / 2, cy = y + h / 2; txt('demande d\'achat', cx - 20, cy - 16, { size: 26, w: 700, col: C.txt, align: 'right' });
      ctx.fillStyle = C.txt; ctx.fillRect(cx, cy - 32, 180 * E(P(kB, 0.2, 1)) * (0.8 + 0.2 * breathe()), 22); txt('offre', cx - 20, cy + 26, { size: 26, w: 700, col: C.txt, align: 'right' }); ctx.fillStyle = C.sec; ctx.fillRect(cx, cy + 8, 45, 22); });
    withA(kR, () => { line([[x0, y + h + 14], [x0, y + h + 28], [x0 + wK, y + h + 28], [x0 + wK, y + h + 14]], C.r, 2.5);
      rich([['Il manque encore ', C.txt, 600], ['4,3 GW', C.r, 700], [' à 15 h 15', C.txt, 600]], x0, y + h + 84, { size: 44 }); });
    const yp = 640, kp = E(fj(3, 0.42, 0.52)), kq = E(fj(3, 0.52, 0.62)), kg = E(fj(3, 0.66, 0.78));
    txt('Les centrales les plus chères', x0, yp - 22, { size: 24, col: C.sec, alpha: kp });
    pastille('oil', 'Fioul', 'tourne déjà', x0, yp, 380, C.oil, true, kp); pastille('coal', 'Charbon', 'tourne déjà', x0 + 410, yp, 380, C.coal, true, kq);
    pastille('gas', 'Gaz : Combigolfe et Cycofos', '853 MW en grève', x0 + 820, yp, 700, C.gas, false, kg);
  }

  // ================= 6 · Pourquoi 4 711 € ? : l'escalier des moyens, la réserve secondaire, puis la barre 4 476 → 4 711 =================
  const MO = [
    { n: 'Éolien et solaire', c: C.wind, w: 240, h: 34, ic: 'wind' }, { n: 'Nucléaire', c: C.nuc, w: 330, h: 72, ic: 'nuc' },
    { n: 'Hydraulique', c: C.hyd, w: 220, h: 120, ic: 'hyd' }, { n: 'Gaz', c: C.gas, w: 230, h: 178, ic: 'gas' },
    { n: 'Charbon', c: C.coal, w: 130, h: 240, ic: 'coal' }, { n: 'Fioul', c: C.oil, w: 130, h: 300, ic: 'oil' },
    { n: 'Réserves', c: C.y, w: 220, h: 376, ic: 'res' },
  ];
  function drawStairs(u) { // u : 0 → 1, la demande avance vers la droite jusqu'aux réserves
    const bx = 230, base = 664, xs = []; let x = bx; for (const s of MO) { xs.push(x); x += s.w; } const xEnd = x;
    const kd = E(P(u, 0.26, 0.36)), xd = lerp(xs[3] + 50, xs[6] + MO[6].w * 0.55, E(P(u, 0.36, 0.86)));
    txt('Les moyens de production, du moins cher au plus cher', 150, 190, { size: 28, w: 600 });
    arrow(bx - 18, base, bx - 18, 244, C.axis, 2, 12, E(P(u, 0, 0.1))); txt('coût', bx - 34, 262, { size: 22, col: C.dis, align: 'right', alpha: E(P(u, 0, 0.1)) });
    let yTop = base;
    MO.forEach((s, i) => {
      const a = E(P(u, 0.02 + i * 0.035, 0.14 + i * 0.035)), hh_ = s.h * a, x0 = xs[i], res = i === 6, called = clamp((xd - x0) / s.w) * kd, on = res ? E(clamp((xd - x0) / 60)) * kd : 1;
      if (xd >= x0 && xd < x0 + s.w + 0.01) yTop = base - s.h;
      const shape = () => { ctx.beginPath(); ctx.roundRect(x0 + 3, base - hh_, s.w - 6, hh_, [7, 7, 0, 0]); };
      withA(a, () => {
        const col = res && on < 0.02 ? '#5a6b7d' : s.c;
        shape(); ctx.fillStyle = vgrad(base - s.h, base, col, 0.3, 0.1); ctx.fill();                      // pas encore appelé : estompé
        if (called > 0) { ctx.save(); ctx.beginPath(); ctx.rect(x0, base - s.h - 60, s.w * called, s.h + 60); ctx.clip();     // appelé : plein
          if (res) { ctx.shadowColor = C.y; ctx.shadowBlur = 46 * on; }
          shape(); ctx.fillStyle = vgrad(base - s.h, base, s.c, 0.98, 0.5); ctx.fill(); ctx.restore(); }
        line([[x0 + 6, base - hh_], [x0 + s.w - 6, base - hh_]], col, 3, null, 0.95);
        const lit = res ? on : (kd < 0.5 ? 1 : (xd > x0 ? 1 : 0.35));
        badge(s.ic, x0 + s.w / 2, base + 52, 30, res && on < 0.02 ? C.dis : s.c, 1, lit);
        txt(s.n, x0 + s.w / 2, base + 118, { size: 24, w: 600, col: res ? (on > 0.5 ? C.y : C.dis) : (lit > 0.5 ? C.txt : C.dis), align: 'center' });
      });
    });
    line([[bx - 18, base], [xEnd + 10, base]], C.axis, 2);
    withA(kd, () => { // la demande et le coût du dernier moyen appelé
      line([[xd, base], [xd, 222]], C.txt, 2, [7, 6], 0.9);
      const pw = tw('demande', 26, 600) + 32; rrect(xd - pw / 2, 180, pw, 42, 8, '#16202b', rgba(C.txt, 0.6), 1.5); txt('demande', xd, 202, { size: 26, w: 600, align: 'center', base: 'middle' });
      line([[bx - 18, yTop], [xd, yTop]], C.txt, 2, [3, 7], 0.8); mark(xd, yTop, C.txt);
      txt('coût du dernier moyen appelé', bx - 4, yTop - 14, { size: 24, w: 600, col: C.txt });
    });
  }
  // reserve-price chart: from the moment it shows (caption 1) to 60 % of caption 2, at constant speed
  let R6 = null;
  const R6span = () => { if (!R6) { const i2 = items.find((x) => x.id === 's6.3'); R6 = { a: i2.start + 1.6, b: i2.start + 0.55 * i2.dur }; } return clamp(((NOW.abs || 0) - R6.a) / (R6.b - R6.a)); };
  const R6end = (() => { let q = 67; while (q > 40 && D.afrr[q] == null) q--; return Math.min(17, (q + 1) / 4); })(); // end of the published prices on the 10 h to 17 h window
  // alternative to the merit-order stairs: what RTE actually activated upwards at 15 h 15 (RTE, énergies d'équilibrage activées)
  const USE_ACT = true;
  // carte mise en avant : un halo de sa couleur, qui respire, derrière la carte (pas de second cadre)
  function halo(x, y, w, h, col, fo, r = 12) { if (fo <= 0.003) return; ctx.save(); shadow(col, (26 + 10 * breathe()) * fo); ctx.fillStyle = rgba(col, 0.5 * fo); ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); ctx.restore(); }
  function drawActivated(p, hideRes = 0) {
    // RTE, 7 déc. 15 h 15 : déséquilibre 1 071,72 MWh = 4 287 MW ; secours GRT 487,5 MWh = 1 950 MW ; réserve secondaire 363,11 MWh = 1 452 MW ; le reste, net (885 MW)
    head([['D\'où vient l\'énergie qui comble le manque, à 15 h 15', C.txt]]);
    const segs = [
      { n: 'Secours des réseaux voisins', mw: 1950, col: C.blue, ic: 'xb', pr: 'au prix fixé par les contrats de secours' },
      { n: 'Réserve secondaire', mw: 1452, col: C.y, ic: 'res', pr: '14 458 €/MWh, tout près du plafond' },
      { n: 'Autres moyens d\'ajustement', mw: 885, col: '#8fa3b8', ic: 'adj', pr: 'mécanisme d\'ajustement, réserve primaire, frontières' } ];
    const tot = 4287, cx = 560, cy = 470, R = 210, lw = 64;
    // focus follows the captions: the emergency help first, then the secondary reserve (Tom, 16 Dec.)
    const fOn = NOW.j >= 1 ? 1 : NOW.j === 0 ? E(P(NOW.lt / NOW.dur, 0.55, 0.75)) : 0, fSw = NOW.j > 1 ? 1 : NOW.j === 1 ? E(P(NOW.lt, 0.2, 1.0)) : 0; // the focus holds while the screen leaves (no flash back to full light)
    const focOf = (i) => (NOW.j >= 1 ? (i === 1 ? fSw : i === 0 ? 1 - fSw : 0) : NOW.j === 0 && i === 0 ? fOn : 0);
    const dimOf = (i) => 1 - 0.6 * fOn * (1 - focOf(i));
    // ring
    ctx.save(); ctx.lineCap = 'butt'; ctx.lineWidth = lw; ctx.strokeStyle = '#1a2531'; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
    let a0 = -Math.PI / 2; const gap = 0.025;
    segs.forEach((g, i) => { const f = g.mw / tot, k = E(P(p, 0.08 + i * 0.22, 0.34 + i * 0.22)); g.k = k; if (k > 0) {
        const fo = focOf(i); ctx.globalAlpha = dimOf(i); ctx.lineWidth = lw + 14 * fo; ctx.strokeStyle = g.col; ctx.shadowColor = g.col; ctx.shadowBlur = (18 * k + (26 + 8 * breathe()) * fo) * SCALE; ctx.beginPath(); ctx.arc(cx, cy, R, a0 + gap, a0 + gap + (f * 2 * Math.PI - 2 * gap) * k); ctx.stroke(); ctx.shadowBlur = 0; ctx.lineWidth = lw; ctx.globalAlpha = 1;
        const am = a0 + f * Math.PI, rl = R + lw / 2 + 36 + 6 * fo; withA(E(P(k, 0.6, 1)) * lerp(dimOf(i), 1, 0.35), () => txt(Math.round(100 * f) + ' %', cx + Math.cos(am) * rl, cy + Math.sin(am) * rl, { size: 30, w: 700, col: g.col, align: 'center', base: 'middle' })); }
      a0 += f * 2 * Math.PI; });
    ctx.restore();
    const kc = E(P(p, 0, 0.12));
    txt('À combler', cx, cy - 62, { size: 28, w: 600, col: C.sec, align: 'center', alpha: kc });
    txt('4,3 GW', cx, cy + 4, { size: 84, w: 700, col: C.r, align: 'center', base: 'middle', alpha: kc });
    txt('lundi 7 décembre, 15 h 15', cx, cy + 66, { size: 24, col: C.sec, align: 'center', alpha: kc });
    // cards
    segs.forEach((g, i) => { const x = 1000, y = 200 + i * 182, w = 720, h = 160, k = g.k;
      const fo = focOf(i); withA(k * dimOf(i) * (i === 1 ? 1 - hideRes : 1), () => { halo(x, y, w, h, g.col, fo); card(x + 30 * (1 - k), y, w, h, { stroke: rgba(g.col, lerp(0.55, 1, fo)), accent: g.col, lw: lerp(1.5, 2.5, fo), aw: lerp(5, 7, fo) });
        const xx = x + 30 * (1 - k); badge(g.ic, xx + 62, y + h / 2, 34, g.col, 1, 1);
        txt(g.n, xx + 124, y + 44, { size: 30, w: 700, col: C.txt });
        txt(nf(Math.round(g.mw * E(P(k, 0.2, 1)))) + ' MW', xx + 124, y + 92, { size: 40, w: 700, col: g.col });
        txt(g.pr, xx + 124, y + 134, { size: 23, col: C.sec }); }); });
  }

  function drawS6(k) {
    const st = (i, a = 0, b = 1) => clamp((k - i - a) / (b - a));
    // ring -> reserve price: the reserve card rises and becomes the chart's title, then the chart opens under it (Tom, 16 Dec.)
    const T6 = 'Prix de l\'énergie de la réserve secondaire en France, en €/MWh', out6 = 1 - E(st(3, 0, 0.1));
    const tr = st(1, 0, 0.26), aS = 1 - E(st(1, 0, 0.12)), aT = E(st(1, 0.17, 0.27)) * out6, aP = E(st(1, 0.14, 0.32)) * out6, aB = E(st(3, 0.1, 0.24));
    withA(aS, () => (USE_ACT ? drawActivated(clamp(k), tr > 0 ? 1 : 0) : drawStairs(clamp(k))));
    if (USE_ACT && tr > 0 && tr < 1) { const m = E(P(tr, 0, 0.6)), det = 1 - E(P(tr, 0, 0.2)), fa = 1 - E(P(tr, 0.8, 1)), wk = E(P(tr, 0.2, 0.5)), sz = lerp(30, 28, m);
      const x = lerp(1000, 128, m), y = lerp(382, 154, m), w = lerp(720, tw(T6, 28, 600) + 44, m), h = lerp(160, 54, m);
      const tx = lerp(1124, 150 + tw('Prix de l\'énergie de la r', 28, 600) - tw('R', 28, 600), m), ty = lerp(426, 190, m); // the two words land exactly on their place in the title: only the capital changes
      withA(fa, () => { halo(x, y, w, h, C.y, det); card(x, y, w, h, { stroke: rgba(C.y, lerp(1, 0.8, m)), accent: C.y, lw: lerp(2.5, 1.5, m), aw: lerp(7, 5, m), lift: 1 - m });
        withA(det, () => { badge('res', tx - 62, y + h / 2, 34, C.y, 1, 1); txt('1 452 MW', tx, ty + 48, { size: 40, w: 700, col: C.y }); txt('14 458 €/MWh, tout près du plafond', tx, ty + 90, { size: 23, col: C.sec }); }); });
      for (const [wt, a] of [[700, 1 - wk], [600, wk]]) { txt('R', tx, ty, { size: sz, w: wt, col: C.txt, alpha: a * (1 - E(st(1, 0.17, 0.2))) }); txt('éserve secondaire', tx + tw('R', sz, wt), ty, { size: sz, w: wt, col: C.txt, alpha: a * (1 - E(st(1, 0.17, 0.27))) }); } }
    withA(aT, () => head([[T6, C.txt]]));
    withA(aP, () => { // prix réel de l'énergie de la réserve secondaire (PICASSO), France, échelle logarithmique
      const box = { x: 190, y: 270, w: 1540, h: 420 }, ch = chart(box, 10, 17, 100, 40000, { log: true });
      axes(ch, [100, 200, 1000, 5000, 15000], (v) => nf(v), [10, 11, 12, 13, 14, 15, 16, 17], hh);
      refLine(ch, 200, C.sec, 'd\'ordinaire : environ 200 €/MWh', E(st(1, 0.3, 0.5)));
      const tr = lerp(10, 17, R6span()); // one steady climb, no stop (Tom, 16 Dec.)
      const segs = qpts(ch, D.afrr, { step: true, upto: tr, from: 10, to: 17 }); area(ch, segs, C.txt, 0.22, 0.02); lines(segs, C.txt, 3);
      refLine(ch, 15000, C.y, 'plafond : 15 000 €/MWh', E(clamp((R6span() - 0.68) / 0.15))); // appears as the curve reaches the cap and the caption says « plafond »
      const x = ch.X(15.375), y = ch.Y(D.chk.afrr1515);
      const kc = E(clamp((tr - 15.3) / 0.35)), xa = ch.X(15.25), xb = Math.min(ch.X(15.5), ch.X(tr));
      if (kc > 0 && xb > xa) { withA(kc, () => { ctx.fillStyle = vgrad(y, box.y + box.h, C.y, 0.3, 0.02); ctx.fillRect(xa, y, xb - xa, box.y + box.h - y); }); line([[xa, y], [xb, y]], C.y, 3.5, null, kc); } // le quart d'heure de 15 h 15
      tip(segs, C.y, P(tr, 10, 10.15) * (1 - P(tr, R6end - 0.3, R6end)));
      if (kc > 0) dot(x, y, 6 + 4 * breathe(), C.y, 18 + 10 * breathe());
      bubble('15 h 15 : 14 458 €/MWh', x, y, x, 228, C.y, { alpha: kc, size: 28 });
    });
    withA(aB, () => { // ce que RTE a payé en moyenne, majoré de 5 % = prix des écarts
      const ax = { x: 250, w: 1050, y: 606 }, X = (v) => ax.x + v / 5000 * ax.w, pmp = 4476, imb = 4711, yb0 = ax.y - 140;
      head([['7 décembre, 15 h 15', C.txt], ['en €/MWh', C.sec, 500]]);
      line([[ax.x, ax.y], [ax.x + ax.w, ax.y]], C.axis, 2);
      for (const v of [0, 1000, 2000, 3000, 4000, 5000]) txt(nf(v), X(v), ax.y + 38, { size: TICK, col: C.dis, align: 'center' });
      const g = E(st(3, 0.02, 0.5)), m = E(st(4, 0.1, 0.4)), kf = E(st(4, 0.45, 0.6));
      txt('Prix des écarts = prix moyen pondéré des activations × 1,05 environ', ax.x, yb0 - 176, { size: 30, w: 600, col: C.sec, alpha: E(st(3, 0, 0.2)) });
      ctx.fillStyle = vgrad(yb0, ax.y, C.sec, 0.95, 0.55); ctx.beginPath(); ctx.roundRect(ax.x, yb0, X(pmp * g) - ax.x, ax.y - yb0, [6, 0, 0, 6]); ctx.fill();
      withA(m, () => { ctx.fillStyle = vgrad(yb0, ax.y, C.r, 1, 0.7); ctx.fillRect(X(pmp), yb0, (X(imb) - X(pmp)) * m, ax.y - yb0); });
      bubble('Moyenne de ce que RTE a payé : 4 476 €/MWh', X(pmp), ax.y, X(pmp) + 40, ax.y + 110, C.sec, { align: 'right', tc: C.txt, alpha: E(st(3, 0.45, 0.6)) });
      txt('+ 5 %', X(imb) + 20, (yb0 + ax.y) / 2, { size: 38, w: 700, col: C.r, base: 'middle', alpha: m });
      bubble('Prix des écarts : 4 711 €/MWh', X(imb), yb0, X(imb) + 40, yb0 - 110, C.r, { align: 'right', alpha: kf, size: 30 });
      const kb = E(st(3, 0.45, 0.65)), bx = 1450, by = (yb0 + ax.y) / 2;
      withA(kb, () => { card(bx, by - 78, 330, 156, { r: 10, fill: C.tile, stroke: null, accent: C.y, aw: 4 });
        txt('PAYÉ PAR', bx + 28, by - 34, { size: 22, w: 600, col: C.sec, ls: 0.5 }); txt('les responsables', bx + 28, by + 4, { size: 28, w: 700 });
        txt('d\'équilibre', bx + 28, by + 38, { size: 28, w: 700 }); txt('en écart négatif', bx + 28, by + 72, { size: 28, w: 700 }); });
    });
  }

  // ================= 7 · Et concrètement ? : un parc solaire, par MWc =================
  const COST = (() => { let c = 0; return PK.fc.map((f, q) => { const d = (f - PK.real[q]) / 10, ps = D.imbShort[q];
    if (d > 0 && ps != null) c += d * 0.25 * (ps - D.da[q]); else if (d < 0 && D.imbLong[q] != null) c += -d * 0.25 * (D.da[q] - D.imbLong[q]); return c; }); })();
  function drawS7(k) {
    const st = (i, a = 0, b = 1) => clamp((k - i - a) / (b - a));
    const box = lerpBox({ x: 190, y: 245, w: 1540, h: 450 }, { x: 190, y: 245, w: 900, h: 450 }, E(st(1, 0, 0.14))), ch = chart(box, 7, 19, 0, 40), fc = PK.fc.map((v) => v * 10), re = PK.real.map((v) => v * 10);
    const fix = E(st(3, 0.15, 0.7)), fcc = (h) => lerp(valAt(fc, h), valAt(re, h), fix);
    head([['Production d\'un parc solaire, en % de sa puissance', C.sol], ['- - prévue', C.sec, 500, C.sol], ['— réalisée', C.txt, 500, C.sol], ['■ manque', C.gap, 500]]);
    axes(ch, [0, 10, 20, 30, 40], (v) => nf(v) + ' %', [7, 9, 11, 13, 15, 17, 19], hh);
    const trF = lerp(7, 19, st(0, 0.03, 0.4)), trR = lerp(7, 19, st(0, 0.35, 0.85));
    if (trR > 7) { const rs = qpts(ch, re, { upto: trR, from: 7, to: 19 }); area(ch, rs, C.sol, 0.4, 0.04);
      band(ch, (h) => valAt(re, h), (h) => Math.max(fcc(h), valAt(re, h)), 7, trR, rgba(C.gap, 0.55)); lines(rs, C.sol, 3.5); }
    { const pts = []; for (let h = 7; h <= trF + 1e-6; h += 1 / 8) pts.push([ch.X(h), ch.Y(fcc(h))]); line(pts, fix > 0.05 ? C.g : C.sol, 2.5, [9, 7], 0.95); }
    { const kq = E(cj(0, 0.7)); if (kq > 0) { const hx = 10.5; bubble('calé sur la prévision nationale', ch.X(hx), ch.Y(valAt(fc, hx)), Math.max(box.x + 14, ch.X(hx) - 250), ch.Y(38.2), C.sol, { align: 'left', tc: C.txt, alpha: kq * (1 - E(st(1, 0, 0.2))) }); } }
    withA(E(st(3, 0.5, 0.75)), () => { txt('position corrigée le jour même', box.x + 24, box.y + 34, { size: 26, w: 600, col: C.g }); txt('schéma illustratif', box.x + 24, box.y + 66, { size: 22, col: C.dis }); });
    // compteur et barres, par MWc
    const sw = st(1, 0.05, 0.72), hcur = lerp(7, 19, sw), v = COST[Math.min(95, Math.floor(hcur * 4))], done = sw >= 1, cx = 1485;
    if (k > 1 && sw < 1) line([[ch.X(hcur), box.y], [ch.X(hcur), box.y + box.h]], C.txt, 1.5, [5, 6], 0.55);
    const a1 = E(st(1, 0.07, 0.17)), big = E(st(2, 0.1, 0.4));
    withA(a1 * (1 - big), () => { txt(done ? '≈ 600 €' : nf(Math.round(v / 10) * 10) + ' €', cx, 270, { size: 84, w: 700, col: C.y, align: 'center' }); txt('par MWc, le 7 décembre', cx, 314, { size: 26, col: C.sec, align: 'center' }); });
    withA(big, () => { txt('≈ ' + nf(Math.round(lerp(600, 60000, E(st(2, 0.1, 0.55))) / 100) * 100) + ' €', cx, 270, { size: 84, w: 700, col: C.y, align: 'center' }); txt('pour 100 MWc, en une seule journée', cx, 314, { size: 26, col: C.sec, align: 'center' }); });
    const base = 668, hm = 290, ko = E(st(1, 0.76, 0.9)), kd = fj(2, 0.45, 0.95);
    if (kd > 0) withA(E(P(kd, 0, 0.1)), () => { // caption 3: 120 ordinary days of imbalances (5 € per MWc each) fill up = one day like this one
      const n = Math.round(120 * E(kd)), gx = 1205, gy = 372, cs = 18, gp = 5;
      txt('un jour ordinaire = 5 € par MWc', gx, gy - 18, { size: 22, col: C.sec });
      for (let i = 0; i < 120; i++) { const r = Math.floor(i / 30), c = i % 30; ctx.fillStyle = i < n ? '#f2f6fa' : 'rgba(255,255,255,0.08)'; ctx.beginPath(); ctx.roundRect(gx + c * (cs + gp) * 0.8, gy + r * (cs + gp + 14), cs * 0.8, cs, 3); ctx.fill(); }
      [0, 1, 2, 3].forEach((r) => txt('mois ' + (r + 1), gx + 30 * (cs + gp) * 0.8 + 14, gy + r * (cs + gp + 14) + 15, { size: 20, col: n > r * 30 ? C.txt : C.dis }));
      txt('≈ 4 mois d\'écarts ordinaires', gx, gy + 4 * (cs + gp + 14) + 30, { size: 30, w: 700, col: C.y, alpha: E(P(kd, 0.9, 1)) }); });
    withA(a1 * (1 - E(P(kd, 0, 0.1))), () => {
      line([[1200, base], [1780, base]], C.axis, 2);
      const hb = hm * clamp(v / 600); ctx.fillStyle = vgrad(base - hm, base, C.y, 0.95, 0.5); ctx.beginPath(); ctx.roundRect(1265, base - hb, 130, hb, [6, 6, 0, 0]); ctx.fill();
      txt('7 décembre', 1330, base + 34, { size: 24, w: 600, align: 'center' }); txt('≈ 600 € par MWc', 1330, base + 66, { size: 24, col: C.y, w: 600, align: 'center', alpha: done ? 1 : 0 });
      withA(ko, () => { ctx.save(); ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 18; ctx.fillStyle = '#f2f6fa'; ctx.beginPath(); ctx.roundRect(1575, base - 10, 130, 10, [4, 4, 0, 0]); ctx.fill(); ctx.restore();
        txt('jour ordinaire', 1640, base + 34, { size: 24, w: 600, col: C.sec, align: 'center' }); txt('≈ 5 € par MWc', 1640, base + 66, { size: 24, w: 600, align: 'center' }); });
    });
  }

  // ================= 8 · Et nos voisins ? =================
  const MAPB = { x: 60, y: 130, w: 1800, h: 700 }, KMAP = { x: 1200, y: 150, w: 620, h: 600 };
  function clipMap(box, fn) { ctx.save(); ctx.beginPath(); ctx.rect(box.x, box.y, box.w, box.h); ctx.clip(); fn(); ctx.restore(); }
  // dessine fn sur un calque dont les bords se fondent (d px) dans ce qui est déjà à l'écran : pas de coupe nette autour d'une carte
  function feather(b, d, fn) {
    if (ctx !== mainCtx || d < 1) { clipMap(b, fn); return; }
    const m = mainCtx.getTransform(), ga = mainCtx.globalAlpha;
    layerCtx.setTransform(1, 0, 0, 1, 0, 0); layerCtx.globalCompositeOperation = 'source-over'; layerCtx.globalAlpha = 1; layerCtx.clearRect(0, 0, layerCv.width, layerCv.height);
    layerCtx.setTransform(m); ctx = layerCtx; try { clipMap(b, fn); } finally { ctx = mainCtx; }
    layerCtx.globalCompositeOperation = 'destination-in'; layerCtx.globalAlpha = 1;
    const ramp = (x0, y0, x1, y1, len) => { const g = layerCtx.createLinearGradient(x0, y0, x1, y1), f = Math.min(0.49, d / len); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(f, 'rgba(0,0,0,1)'); g.addColorStop(1 - f, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)'); return g; };
    layerCtx.fillStyle = ramp(b.x, 0, b.x + b.w, 0, b.w); layerCtx.fillRect(b.x - 50, b.y - 50, b.w + 100, b.h + 100);
    layerCtx.fillStyle = ramp(0, b.y, 0, b.y + b.h, b.h); layerCtx.fillRect(b.x - 50, b.y - 50, b.w + 100, b.h + 100);
    layerCtx.globalCompositeOperation = 'source-over';
    mainCtx.save(); mainCtx.setTransform(1, 0, 0, 1, 0, 0); mainCtx.globalAlpha = ga; mainCtx.drawImage(layerCv, 0, 0); mainCtx.restore();
  }
  function fadeEdges(b, d, col = C.panel, sides = 'tblr') {
    const g = (x0, y0, x1, y1) => { const gr = ctx.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, rgba(col, 1)); gr.addColorStop(1, rgba(col, 0)); return gr; };
    if (sides.includes('t')) { ctx.fillStyle = g(0, b.y, 0, b.y + d); ctx.fillRect(b.x, b.y - 1, b.w, d + 1); }
    if (sides.includes('b')) { ctx.fillStyle = g(0, b.y + b.h, 0, b.y + b.h - d); ctx.fillRect(b.x, b.y + b.h - d, b.w, d + 1); }
    if (sides.includes('l')) { ctx.fillStyle = g(b.x, 0, b.x + d, 0); ctx.fillRect(b.x - 1, b.y, d + 1, b.h); }
    if (sides.includes('r')) { ctx.fillStyle = g(b.x + b.w, 0, b.x + b.w - d, 0); ctx.fillRect(b.x + b.w - d, b.y, d + 1, b.h); }
  }
  function drawS8(k) {
    const st = (i, a = 0, b = 1) => clamp((k - i - a) / (b - a));
    const mv = E(st(2, 0, 0.3)), a4 = E(st(4, 0.1, 0.3)), box = lerpBox(MAPB, KMAP, mv);
    const fx7 = E(st(2, 0.3, 0.8)) * (1 - E(st(3, 0, 0.15))), fx3 = E(st(3, 0.3, 0.75)); // écran 3 : 7 décembre ; écran 4 : 3 décembre
    withA(1 - E(st(4, 0, 0.1)), () => {
      const pr = euProj(box, E(st(0, 0.02, 0.9)));
      (mv > 0 ? (fn) => feather(box, 90 * mv, fn) : (fn) => clipMap({ x: PANEL.x, y: PANEL.y, w: PANEL.w, h: PANEL.h - 44 }, fn))(() => {
        drawEurope(pr);
        const lk = 1 - E(st(2, 0.1, 0.3)), [fx, fy] = pr(...FRC); // liaisons : le réseau et le marché
        NB.forEach(([, lo, la], i) => { const kk = E(st(1, 0.05 + i * 0.12, 0.3 + i * 0.12)); if (kk <= 0) return; const [x, y] = pr(lo, la);
          line([[fx, fy], [lerp(fx, x, kk), lerp(fy, y, kk)]], C.blue, 4, null, 0.9 * lk); if (kk > 0.98) dot(x, y, 8, C.blue, 14, lk); });
        dot(fx, fy, 10, C.blue, 16, E(st(1, 0, 0.1)) * lk);
        mapArrows(pr, NB.map((_, i) => E(P(fx7, i * 0.08, 0.6 + i * 0.08))), false, C.g, 6, fx7 > 0 ? 1 - E(st(3, 0, 0.15)) : 0);
        mapArrows(pr, NB.map((_, i) => E(P(fx3, i * 0.08, 0.6 + i * 0.08))), true, C.blue, 6);
      });
      const ly = KMAP.y + KMAP.h + 40, lx = KMAP.x + KMAP.w / 2;
      txt('3 décembre : la France exporte près de 6 GW', lx, ly, { size: 26, w: 600, col: C.blue, align: 'center', alpha: E(st(3, 0.3, 0.5)) });
      txt('7 décembre : jusqu\'à 3 GW de secours des réseaux voisins', lx, ly, { size: 26, w: 600, col: C.y, align: 'center', alpha: fx7 * (1 - E(st(3, 0, 0.12))) });
      // à gauche : prix spot du 3 décembre, puis solde des échanges du 7 décembre
      const cb = { x: 190, y: 250, w: 880, h: 440 }, c7 = E(st(2, 0.2, 0.35)) * (1 - E(st(3, 0, 0.1))), c3 = E(st(3, 0.1, 0.26));
      withA(c3, () => { const ch = chart(cb, 0, 24, 0, 1250), tr = lerp(0, 24, st(3, 0.25, 0.75));
        head([['3 décembre, prix spot en €/MWh', C.txt], ['— France', C.txt, 500], ['- - Allemagne', C.wind, 500]]);
        axes(ch, [0, 250, 500, 750, 1000], (v) => nf(v), H6, hh);
        const fr = qpts(ch, DK.fr, { step: true, upto: tr }); area(ch, fr, C.txt, 0.16, 0.01); lines(fr, C.txt, 3); lines(qpts(ch, DK.de, { step: true, upto: tr }), C.wind, 2.5, [7, 6]);
        const x = ch.X(DK.peakAt + 0.125), y = ch.Y(DK.peak);
        bubble('18 h 45 : 865 €/MWh, en France comme en Allemagne', x, y, x + 60, ch.Y(1150), C.txt, { align: 'right', alpha: E(st(3, 0.78, 0.9)) }); });
      withA(c7, () => { const ch = chart(cb, 0, 24, -4000, 10000), tr = lerp(0, 23.75, st(2, 0.15, 0.8));
        head([['7 décembre, échanges de la France avec ses voisins', C.txt]]); head([['■ importations +', C.g, 500], ['■ secours des réseaux voisins', C.y, 500]], 232);
        axes(ch, [-4000, 0, 4000, 8000], (v) => gw(v / 1000), H6, hh);
        line([[cb.x, ch.Y(0)], [cb.x + cb.w, ch.Y(0)]], C.sec, 1.8);
        const sg = qpts(ch, ECH7, { upto: tr }); area(ch, sg, C.g, 0.3, 0.3, ch.Y(0)); lines(sg, C.g, 3); tip(sg, C.g, P(tr, 0, 0.5) * (1 - P(tr, 23.2, 23.75)));
        const se = qpts(ch, EM7, { step: true, upto: tr }); area(ch, se, C.y, 0.35, 0.1, ch.Y(0)); lines(se, C.y, 3); tip(se, C.y, P(tr, 11, 11.5) * (1 - P(tr, 19.5, 20)));
        const xp = ch.X(17.125), yp = ch.Y(3050); bubble('17 h : 3 050 MW, inédit depuis au moins 2020', xp, yp, xp - 40, ch.Y(7600), C.y, { align: 'right', alpha: E(st(2, 0.75, 0.9)), size: 26 }); });
    });
    withA(a4, () => { // les deux journées côte à côte
      const bs = [{ x: 150, y: 215, w: 780, h: 520 }, { x: 990, y: 215, w: 780, h: 520 }], ks = [E(st(4, 0.15, 0.45)), E(st(4, 0.4, 0.7))];
      bs.forEach((b, i) => { card(b.x, b.y - 50, b.w, b.h + 80, { fill: '#0f161e' }); const pr = euProj({ x: b.x, y: b.y, w: b.w, h: b.h }, 0.72);
        clipMap({ x: b.x + 2, y: b.y, w: b.w - 4, h: b.h + 28 }, () => { drawEurope(pr); mapArrows(pr, NB.map(() => ks[i]), i === 0, i ? C.g : C.blue, 7); fadeEdges({ x: b.x + 2, y: b.y, w: b.w - 4, h: b.h + 28 }, 50, '#0f161e', 't'); });
        rich(i ? [['7 décembre', C.txt, 700], ['   ses voisins aident la France', C.g, 600]] : [['3 décembre', C.txt, 700], ['   la France exporte', C.blue, 600]], b.x + 28, b.y - 10, { size: 28 }); });
    });
  }

  // ================= 9 · Ce qu'il faut en retenir =================
  function drawS9(k) {
    const st = (i, a = 0, b = 1) => clamp((k - i - a) / (b - a));
    const cards = [
      { x: lerp(590, 190, E(fj(1, 0, 0.16))) /* alone, the first card sits in the middle ; it moves aside when the second one comes */, a: E(fj(0, 0.0, 0.15)), t: 'Agir sur tous les marchés', big: '≈ ' + nf(Math.round(lerp(0, 60000, E(cj(0, 1.2, -0.3))) / 100) * 100) + ' €', col: C.y, l1: 'coût des écarts en une journée, pour 100 MWc', l2: '' },
      { x: 990, a: E(fj(1, 0.1, 0.25)), t: 'Valoriser sa flexibilité', big: nf(Math.round(lerp(200, 14458, E(cj(1, 1.2, -0.3))))) + ' €/MWh', col: C.g, l1: 'prix de la réserve secondaire à 15 h 15', l2: '' },
    ];
    for (const c of cards) withA(c.a, () => { ctx.save(); ctx.translate(0, 18 * (1 - c.a));
      card(c.x, 250, 740, 440, { fill: '#0f161e', accent: c.col, aw: 6 });
      txt(c.t, c.x + 370, 330, { size: 36, w: 700, col: C.txt, align: 'center' });
      ctx.save(); ctx.shadowColor = c.col; ctx.shadowBlur = 10 + 14 * breathe(); txt(c.big, c.x + 370, 480, { size: 96, w: 700, col: c.col, align: 'center' }); ctx.restore();
      txt(c.l1, c.x + 370, 540, { size: 26, col: C.sec, align: 'center', alpha: c === cards[1] ? 1 - E(fj(2, 0, 0.1)) : 1 });
      ctx.restore(); });
    // card 1: the markets light up one after the other, from the day before to real time
    ['la veille', 'infrajournalier', 'temps réel'].forEach((m, i) => { const a = E(fj(0, 0.55 + i * 0.12, 0.65 + i * 0.12)), mx = cards[0].x + 120 + i * 250;
      withA(cards[0].a, () => { rrect(mx - 100, 612, 200, 48, 24, a > 0.5 ? rgba(C.y, 0.18) : '#131c25', a > 0.5 ? C.y : C.edge, 1.5); txt(m, mx, 644, { size: 24, w: 600, col: a > 0.5 ? C.txt : C.dis, align: 'center' });
        if (i) arrow(mx - 150, 636, mx - 104, 636, a > 0.5 ? C.y : C.edge, 2, 8); }); });
    // card 2: the reserve price of the day, drawn up to its 15 h 15 peak
    withA(cards[1].a, () => { const sb = { x: 1040, y: 575, w: 640, h: 100 }, kk = fj(2, 0.05, 0.75), up = lerp(0, 24, kk), mx = Math.max(...D.afrr.filter((v) => v != null));
      const pts = []; for (let q = 0; q < 96 && q / 4 <= up; q++) { const v = D.afrr[q]; if (v == null) continue; pts.push([sb.x + sb.w * q / 96, sb.y + sb.h - sb.h * clamp(v / mx)]); pts.push([sb.x + sb.w * (q + 1) / 96, sb.y + sb.h - sb.h * clamp(v / mx)]); }
      if (pts.length > 1 && kk > 0) { line(pts, C.g, 3.5); if (kk < 1) dot(pts[pts.length - 1][0], pts[pts.length - 1][1], 7, C.g, 16); } const kp = E(cj(2, 0.8, 1.5)); if (kp > 0) { const px = sb.x + sb.w * 61.5 / 96; dot(px, sb.y, 8, C.g, 14 + 18 * breathe(), kp); txt('la plus rare : 15 h 15', px + 16, sb.y - 8, { size: 22, w: 600, col: C.g, alpha: kp }); }
      if (kk === 0 && NOW.j < 2) txt('quand la flexibilité est la plus rare', 1360, 640, { size: 26, col: C.dis, align: 'center' }); });
  }

  // ---------- sections : écrans, durée d'animation de chaque écran (s), ligne de source par écran
  const S_RTE = 'Sources : RTE (prix des écarts, provisoire) ; ENTSO-E (prix spot fixé la veille)';
  const SECS = [
    { match: /décryptage/i, draw: drawS1, n: 5, anim: [4.5, 2.5, 2.5, 3.5, 3.5], src: [S_RTE, S_RTE, S_RTE, 'Source : Energy-Charts / Fraunhofer ISE, fréquence mesurée à Fribourg (Allemagne), 7 décembre 2026', S_RTE + ' ; fréquence mesurée à Fribourg (Energy-Charts)'] },
    { match: /consommation/i, draw: drawS2, n: 4, anim: [3, 3.5, 2.5, 4], src: ['Source : RTE éCO2mix, consommation prévue la veille et réalisée, 7 décembre 2026', null, null, 'Sources : RTE éCO2mix ; Weather data by Open-Meteo.com (modèle CEPMMT) ; RTE : environ 2 400 MW par °C en hiver'] },
    { match: /^Erreur.*solaire/i, draw: drawS3, n: 3, anim: [3, 4, 3], src: ['Sources : RTE éCO2mix (réalisé) ; Energy-Charts (prévu la veille) ; ciel : Weather data by Open-Meteo.com (CEPMMT, Météo-France)'] },
    { match: /additionnent/i, draw: drawS4, n: 4, anim: [4.5, 2, 2.5, 3.5], src: ['Calcul PowerKlock d\'après RTE éCO2mix et Energy-Charts : écarts aux prévisions de la veille', null, 'Calcul PowerKlock d\'après RTE éCO2mix et Energy-Charts ; jour ordinaire : médiane des autres jours de début décembre'] },
    { match: /réponse du marché|jour même/i, draw: drawS5, n: 3, anim: [4, 3, 4.5], src: ['Ordres de grandeur · Sources : RTE (déséquilibre du système, éCO2mix) ; ENTSO-E (échanges prévus, indisponibilités déclarées)'] },
    { match: /4 711/, draw: drawS6, n: 5, anim: [9.5, 4, 4, 3.5, 3.5], src: ['Source : RTE, énergies d\'équilibrage activées et déséquilibre du système, 7 décembre 2026, 15 h 15 (« autres » : solde net)', 'Source : plateforme européenne PICASSO (réserve secondaire), prix en France · échelle logarithmique', null, 'Source : RTE, prix moyen pondéré des énergies d\'équilibrage et prix des écarts (provisoires), 7 décembre 2026, 15 h 15', null] },
    { match: /coût|impact|concrètement/i, draw: drawS7, n: 4, anim: [4.5, 5, 3, 3.5], src: ['Calcul PowerKlock : profil solaire national ramené à 1 MWc ; manque payé au prix des écarts au lieu du prix spot ; sans correction le jour même'] },
    { match: /couplage|interconnexion|voisins|marché commun/i, draw: drawS8, n: 5, anim: [4, 4, 5, 5, 4], src: ['Carte : frontières simplifiées', 'Carte : frontières simplifiées · liaisons : schéma illustratif', 'Sources : RTE éCO2mix (échanges physiques, 7 décembre 2026) ; RTE (secours entre gestionnaires de réseau) · flèches : schéma illustratif', 'Sources : ENTSO-E (prix spot) ; RTE éCO2mix (échanges) · flèches : schéma illustratif', 'Sources : ENTSO-E ; RTE éCO2mix · flèches : schéma illustratif'] },
    { match: /retenir/i, draw: drawS9, n: 2, anim: [3.5, 3.5], src: ['Calcul PowerKlock (coût des écarts) ; plateforme européenne PICASSO (prix de la réserve secondaire en France)'] },
  ];
  SECS.forEach((s) => { s.src = Array.from({ length: s.n }, (_, i) => { let j = i; while (j > 0 && !s.src[j]) j--; return s.src[j] || s.src[0]; }); });

  // ---------- déroulé : chaque légende couvre un écran de sa section (ou plusieurs, ou partage un écran, si les nombres diffèrent)
  const INTRO = 4.0, ENDDUR = 8.0, XF = 0.7;
  const items = [{ kind: 'intro', id: 'titre', sec: 0, dur: INTRO }];
  CAPS.sections.forEach((sec, si) => {
    const di = SECS.findIndex((d) => d.match.test(sec.title)), def = SECS[di]; if (!def) { console.warn('section sans écrans', sec.title); return; } const M = sec.captions.length, N = def.n;
    let done = 0; // écrans déjà montrés dans la section
    sec.captions.forEach((cap, j) => {
      const text = typeof cap === 'string' ? cap : cap.text; let k0, k1;
      if (cap.screens) { k1 = clamp(cap.screens[1], 1, N); k0 = Math.min(clamp(cap.screens[0] - 1, 0, N - 1), done); if (k1 <= done) k0 = k1; }
      else if (M >= N) { const i = Math.floor(j * N / M), first = j === 0 || Math.floor((j - 1) * N / M) !== i; k0 = first ? i : i + 1; k1 = i + 1; }
      else { k0 = Math.floor(j * N / M); k1 = Math.floor((j + 1) * N / M); }
      if (!cap.screens) { k0 = Math.min(k0, done); if (j === M - 1) k1 = N; if (k1 < k0) k1 = k0; }
      done = Math.max(done, k1);
      const anim = 0.6 * def.anim.slice(k0, k1).reduce((a, b) => a + b, 0), p = Rythme.sceneDuration({ caption: text, anim }); // the text sets the pace, the screens fit inside it (Tom, 16 Dec.)
      const extra = (cap && cap.extra) || 0; items.push({ kind: 'scene', id: `s${si + 1}.${j + 1}`, sec: di, title: sec.title, text, k0, k1, dur: Math.round((p.dur + extra) * 100) / 100, pacing: p, extra });
    });
  });
  items.push({ kind: 'end', id: 'fin', dur: ENDDUR });
  let T = 0; for (const it of items) { it.start = Math.round(T * 1000) / 1000; T += it.dur; }
  const DURATION = T;
  const kAt = (it, lt) => { if (it.k1 === it.k0) return it.k0; const u = P(lt, 0.1, Math.max(1.3, it.dur - 1.2)); return it.k0 + (it.k1 - it.k0) * (0.75 * u + 0.25 * E(u)); };

  // ---------- en-tête, cadre, bandeau de légende
  function drawHeader(title, a = 1, prev = null) {
    if (logo.naturalWidth) ctx.drawImage(logo, 78, 50, 258, 258 * logo.naturalHeight / logo.naturalWidth);
    line([[354, 46], [354, 102]], C.edge, 2);
    const o = prev ? E(P(a, 0, 0.45)) : 1, i = prev ? E(P(a, 0.4, 1)) : a; // le titre de section roule : l'ancien monte, le nouveau arrive
    if (prev) txt(prev, 372, 72 - 12 * o, { size: 32, w: 600, alpha: 1 - o });
    txt(title, 372, 72 + (prev ? (1 - i) * 12 : 0), { size: 32, w: 600, alpha: i });
    txt('Décryptage · décembre 2026', 372, 102, { size: 21, col: C.dis });
  }
  const gapOf = (w, sp) => (!w.sp ? 0 : w.thin ? sp * 0.45 : sp);
  const CAPX = BAR.x + 57, CAPMAX = BAR.w - 57 - 48, CAPSIZE = 38;
  const CONN = new Set(['qui', 'que', 'et', 'mais', 'donc', 'alors', 'via', 'pour', 'puis', 'car', 'dont', 'sur', 'dans', 'avec', 'où', 'soit', 'contre', 'sous', 'comme', 'presque', 'cinq', 'quatorze', 'du', 'par']);
  const STRONG = new Set(['qui', 'que', 'mais', 'donc', 'alors', 'via', 'pour', 'puis', 'car', 'dont', 'où', 'soit', 'contre', 'presque', 'sous']);
  const DANGLE = /^(de|du|des|le|la|les|un|une|à|au|aux|en|sa|son|ses|leur|leurs|d'|l'|qu'|ce|cette|ces|nos|notre|plus|sur|par|pour|et|que|qui|il|elle|on|se|ne|a|est|sont|près|environ)$/i;
  // une ligne quand la phrase tient (42 px, comme le film Dunkelflaute, jusqu'à 36 px) ; sinon deux lignes, coupées à une pause naturelle
  function fitsOne(text) { const wt = Rythme.wordTimes(text, 10); return [CAPSIZE].some((size) => { const sp = tw(' ', size, 500); let x = 0; wt.words.forEach((w, i) => { if (i) x += gapOf(w, sp); x += tw(w.w, size, w.c ? 600 : 500); }); return x <= CAPMAX; }); }
  function layoutCaption(text0, dur) { // « | » in the text = line break chosen by hand (Tom, 15 Dec.: no odd breaks)
    const brk = text0.includes(' | ') ? Rythme.plain(text0.split(' | ')[0]).replace(/\s/g, '').length : null, text = text0.replace(' | ', ' ');
    const wt = Rythme.wordTimes(text, dur), units = wt.units.map((u, ui) => wt.words.filter((w) => w.unit === ui)), n = units.length;
    const wOf = (w) => (w.c ? 600 : 500);
    let pick = null;
    if (false) { let acc = 0, c = 0; while (c < n && acc < brk) { acc += units[c].reduce((a, w) => a + w.w.length, 0); c++; } for (const size of [CAPSIZE, 36, 34, 32]) { const sp = tw(' ', size, 500), wid = units.map((ws) => ws.reduce((a, w, i) => a + tw(w.w, size, wOf(w)) + (i ? gapOf(w, sp) : 0), 0)), span = (a, b) => wid.slice(a, b).reduce((x, y) => x + y, 0) + sp * (b - a - 1);
        pick = { size, cut: c, score: size === CAPSIZE ? 0 : 90 }; if (span(0, c) <= CAPMAX && span(c, n) <= CAPMAX) break; } }
    if (!pick) for (const size of [CAPSIZE]) {
      const sp = tw(' ', size, 500), wid = units.map((ws) => ws.reduce((a, w, i) => a + tw(w.w, size, wOf(w)) + (i ? gapOf(w, sp) : 0), 0));
      const span = (a, b) => wid.slice(a, b).reduce((x, y) => x + y, 0) + sp * (b - a - 1);
      if (span(0, n) <= CAPMAX) { pick = { size, cut: n, score: 0 }; break; }
    }
    if (!pick) for (const size of [CAPSIZE, 36, 34]) {
      const sp = tw(' ', size, 500), wid = units.map((ws) => ws.reduce((a, w, i) => a + tw(w.w, size, wOf(w)) + (i ? gapOf(w, sp) : 0), 0));
      const span = (a, b) => wid.slice(a, b).reduce((x, y) => x + y, 0) + sp * (b - a - 1);
      // like a book (Tom, 16 Dec.): fill the first line to the end, then go to the next line
      let c = n - 1; while (c > 1 && span(0, c) > CAPMAX) c--;
      if (span(0, c) <= CAPMAX && span(c, n) <= CAPMAX) pick = { size, cut: c, score: (40 - size) * 4 };
      if (pick) break;
    }
    if (!pick) pick = { size: 30, cut: Math.ceil(n / 2), score: 999 };
    const size = pick.size, sp = tw(' ', size, 500), groups = [units.slice(0, pick.cut), units.slice(pick.cut)].filter((g) => g.length);
    const lh = size * 1.3, y0 = BAR.y + BAR.h / 2 - (groups.length - 1) * lh / 2 + size * 0.34, rows = [];
    groups.forEach((ln, li) => {
      let x = CAPX; const row = { y: y0 + li * lh, words: [], spans: {} };
      ln.forEach((ws, ui) => { if (ui) x += sp; ws.forEach((w, wi) => { if (wi) x += gapOf(w, sp); const ww = tw(w.w, size, wOf(w)); row.words.push({ ...w, x, ww });
        if (w.g >= 0) { const s_ = row.spans[w.g] || (row.spans[w.g] = { x0: x, x1: x + ww, c: w.c }); s_.x1 = x + ww; } x += ww; }); });
      rows.push(row);
    });
    return { size, rows, score: pick.score, revealEnd: wt.revealEnd, plainRows: rows.map((r) => r.words.map((w, i) => (w.sp && i ? ' ' : '') + w.w).join('')) };
  }
  for (const it of items) if (it.kind === 'scene') it.L = layoutCaption(it.text, it.dur);
  function panel(b) { // cadre du visuel : un peu de lumière en haut, plus sombre vers le bas
    rrect(b.x, b.y, b.w, b.h, 6, C.panel, null); const g = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
    g.addColorStop(0, 'rgba(255,255,255,0.028)'); g.addColorStop(0.45, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,0.10)'); rrect(b.x, b.y, b.w, b.h, 6, g, C.edge, 1.5);
  }
  function drawBar(a = 1) { withA(a, () => { rrect(BAR.x, BAR.y, BAR.w, BAR.h, 6, '#0d1319', C.edge, 1.5); ctx.fillStyle = C.y; ctx.fillRect(BAR.x, BAR.y, 4, BAR.h); }); }
  function drawCaption(it, lt) {
    const L = it.L, alpha = 1 - E(P(lt, it.dur - 0.32, it.dur - 0.04)), ul = E(P(lt, L.revealEnd + 0.1, L.revealEnd + 0.6));
    ctx.save(); ctx.textBaseline = 'alphabetic';
    for (const row of L.rows) {
      const ro = row.out == null ? 1 : 1 - E(P(lt, row.out - 0.3, row.out)); if (ro <= 0) continue; const alpha0 = alpha; { const alpha = alpha0 * ro;
      for (const w of row.words) { // smooth, constant reveal: each character fades in at reading pace (Tom, 15 Dec.)
        if (lt < w.tv - 0.2) continue; ctx.font = F(w.c ? 600 : 500, L.size); ctx.fillStyle = w.c ? CAPCOL[w.c] || C.y : C.txt;
        const cps = Rythme.R.CAPTION_CPS, FADE = 0.6;
        if (lt >= w.tv + w.w.length / cps + FADE) { ctx.globalAlpha = alpha; ctx.fillText(w.w, w.x, row.y); continue; }
        for (let i = 0; i < w.w.length; i++) { const a = clamp((lt - (w.tv + i / cps) + 0.15) / FADE) * alpha; if (a <= 0.003) break;
          ctx.globalAlpha = a; ctx.fillText(w.w[i], w.x + ctx.measureText(w.w.slice(0, i)).width, row.y); } }
      { const cps = Rythme.R.CAPTION_CPS; // underline drawn as the highlighted words are written, not at the end (Tom, 15 Dec.)
        row.words.forEach((w, wi) => { if (!w.c || w.g < 0) return; const f = clamp((lt - w.tv + 0.15) / (w.w.length / cps + 0.3)); if (f <= 0) return;
          const nx = row.words[wi + 1], end = nx && nx.g === w.g && lt >= nx.tv - 0.15 ? nx.x : w.x + w.ww * f;
          ctx.globalAlpha = alpha; ctx.fillStyle = CAPCOL[w.c] || C.y; ctx.fillRect(w.x, row.y + 9, end - w.x, 3); }); }
    } }
    ctx.restore();
  }
  function drift(box, t) { // lent mouvement continu sur tout le film (jamais d'écran figé)
    const z = 1.008 + 0.008 * Math.sin(t / 8), cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    ctx.translate(cx + 4.5 * Math.sin(t / 7), cy + 3.5 * Math.cos(t / 10)); ctx.scale(z, z); ctx.translate(-cx, -cy);
  }

  // ---------- ouverture : le cadre « Le décryptage » et sa question (blanc, chiffre clé en jaune)
  function drawIntro(lt, dur) {
    const out = 1 - E(P(lt, dur - 0.45, dur)), ln = (s, y, col, t0) => { const a = E(P(lt, t0, t0 + 0.6)) * out; txt(s, W / 2, y + (1 - E(P(lt, t0, t0 + 0.6))) * 14, { size: 66, w: 600, col, align: 'center', alpha: a }); };
    ln('Pourquoi le prix des écarts a-t-il atteint', 458, C.txt, 0.35); ln('4 711 €/MWh', 572, C.y, 1.3); ln('le 7 décembre à 15 h 15 ?', 664, C.y, 1.75);
  }

  // ---------- fin : celle du film Dunkelflaute (courbe pleine largeur, bille qui rebondit trois fois et devient le point du logo)
  function drawEnd(lt) {
    const box = { x: 0, y: 420, w: W * 1.2, h: 400 }, draw = E(P(lt, 0.2, 2.7)), ch = chart(box, 0, 24, 0, 5000), up = lerp(0, 24, draw);
    lines(qpts(ch, V15.priceShort, { step: true, upto: up }), C.y, 2.5, null, 0.5);
    const peakX = ch.X(15.375), peakY = ch.Y(D.chk.imb1515);
    const lw = 800, nw = logo.naturalWidth || 481, lhh = lw * (logo.naturalHeight || 80) / nw, ks = lw / nw;
    const lx = 500, ly = 478, dx = lx + 286.5 * ks, dy = ly + 69 * ks, dr = 5.5 * ks;
    let bx, by, glow = 24, r = 8;
    if (lt < 2.7) { bx = ch.X(Math.min(up, 15.375)); by = (up >= 15.375 ? peakY : ch.Y(V15.priceShort[Math.min(95, Math.floor(up * 4))] ?? 0)) - 8; if (up > 15.375) { by = peakY - 8 - 60 * E(P(up, 15.375, 24)); bx = peakX; } }
    else if (lt < 3.3) { bx = peakX; by = peakY - 68; glow = 24 + 60 * Math.sin(Math.PI * P(lt, 2.7, 3.3)); }
    else {
      const hops = [[0, 0.5, 90, 0.62], [0.5, 0.8, 54, 0.46], [0.8, 1, 24, 0.34]]; let t = lt - 3.3; bx = dx; by = dy;
      for (let i = 0; i < 3; i++) { const [f0, f1, hg, d] = hops[i];
        if (t < d) { const v = t / d, y0 = i === 0 ? peakY - 68 : dy; bx = lerp(peakX, dx, lerp(f0, f1, v)); by = lerp(y0, dy, i === 0 ? v * v : v) - hg * 4 * v * (1 - v); break; } t -= d; }
      const u0 = lt - 3.3; r = lerp(8, dr, clamp((u0 - 1.1) / 0.35)); glow = 24 * (1 - clamp((u0 - 1.3) / 0.6));
    }
    const a = E(P(lt, 4.55, 5.4));
    if (a && logo.naturalWidth) {
      withA(a, () => { ctx.drawImage(logo, lx, ly, lw, lhh); ctx.fillStyle = C.bg; ctx.beginPath(); ctx.arc(dx, dy, dr + 3, 0, 7); ctx.fill(); });
      const x0 = lx + 141 * ks; rich([['Les marchés de l\'électricité, ', C.sec, 400], ['en clair.', C.y, 700]], x0, ly + lhh + 44, { size: 32, alpha: E(P(lt, 5.0, 5.8)) });
    }
    withA(lt < 0.2 ? 0 : 1, () => { if (glow > 26) dot(bx, by, 46, rgba(C.y, 0.10 * (glow - 24) / 60), 40); dot(bx, by, r, C.y, glow); });
  }

  // ---------- rendu
  function capClock(it, lt, t) {
    if (!it._hi) { const wt = Rythme.wordTimes(it.text.replace(' | ', ' '), it.dur), w = wt.words.find((x) => x.c); it._hi = w ? w.tv : it.dur * 0.5; it._j = +it.id.split('.')[1] - 1; }
    return { j: it._j, lt, dur: it.dur, hiT: it._hi, abs: t };
  }
  function drawScene(it, lt, t, first) {
    const pv = items[items.indexOf(it) - 1], k = kAt(it, lt), def = SECS[it.sec];
    const newSec = !pv || pv.kind !== 'scene' || pv.sec !== it.sec, u = newSec ? E(P(lt, 0, XF)) : 1, ul = P(lt, 0, XF);
    drawHeader(it.title, newSec && pv && pv.kind === 'scene' ? ul : 1, newSec && pv && pv.kind === 'scene' ? pv.title : null);
    const grow = pv && pv.kind === 'intro' ? E(P(lt, 0, 0.5)) : 1, pb = lerpBox(TALL, PANEL, grow);
    panel(pb);
    ctx.save(); ctx.beginPath(); ctx.rect(PANEL.x + 2, PANEL.y + 2, PANEL.w - 4, PANEL.h - 46); ctx.clip(); drift(PANEL, t);
    if (newSec && pv && pv.kind === 'scene' && u < 1) withA(1 - E(P(lt, 0, XF * 0.6)), () => { ctx.translate(0, -14 * E(P(lt, 0, XF * 0.6))); NOW = capClock(pv, pv.dur, t); SECS[pv.sec].draw(pv.k1); });
    NOW = capClock(it, lt, t);
    ctx.save(); if (newSec) { ctx.globalAlpha *= E(P(lt, XF * 0.25, XF)); ctx.translate(0, 14 * (1 - E(P(lt, XF * 0.25, XF)))); } def.draw(k); ctx.restore();
    ctx.restore();
    // ligne de source : une ligne, sous le visuel
    const sNow = def.src[clamp(Math.ceil(k - 1e-6) - 1, 0, def.n - 1)], sPrev = pv && pv.kind === 'scene' ? SECS[pv.sec].src[Math.min(SECS[pv.sec].n - 1, pv.k1 - 1)] : null;
    const sa = sPrev === sNow ? 1 : E(P(lt, 0.3, 0.7));
    if (sPrev && sPrev !== sNow) txt(sPrev, PANEL.x + 32, PANEL.y + PANEL.h - 16, { size: 21, col: C.dis, alpha: 1 - E(P(lt, 0, 0.3)) });
    txt(sNow, PANEL.x + 32, PANEL.y + PANEL.h - 16, { size: 21, col: C.dis, alpha: sa });
    drawBar(grow); drawCaption(it, lt);
  }
  function render(t) {
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0); ctx.globalAlpha = 1;
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    let it = items.find((x) => t >= x.start && t < x.start + x.dur) || items[items.length - 1]; const lt = t - it.start;
    if (it.kind === 'intro') { drawHeader(CAPS.sections[0].title, E(P(lt, 0, 0.5))); withA(E(P(lt, 0, 0.5)), () => panel(TALL)); drawIntro(lt, it.dur); return; }
    if (it.kind === 'end') {
      if (lt < 0.45) { const pv = items[items.length - 2]; drawScene(pv, pv.dur, t); ctx.globalAlpha = E(P(lt, 0, 0.45)); ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
      drawEnd(lt); return;
    }
    drawScene(it, lt, t);
  }

  // ---------- capture / lecture
  window.__duration = DURATION;
  window.__info = items.map((x) => [x.id, x.start, x.dur]);
  window.__pacing = items.filter((x) => x.pacing).map((x) => ({ id: x.id, why: x.pacing.why, caption: +x.pacing.c.toFixed(2), drawn: 0, anim: +x.pacing.a.toFixed(2) }));
  window.__lines = items.filter((x) => x.kind === 'scene').map((x) => [x.id, 1, x.start, x.dur, Rythme.plain(x.text.replace(' | ', ' ')), x.title, x.L.size, x.L.plainRows, `écran ${x.k0 === x.k1 ? x.k1 : x.k0 + 1}${x.k1 - x.k0 > 1 ? '–' + x.k1 : ''}${x.k0 === x.k1 ? ' (suite)' : ''}`]);
  window.__capwarn = items.filter((x) => x.kind === 'scene' && x.L.score >= 80).map((x) => `${x.id} [${x.L.size} px, ${Math.round(x.L.score)}] ${x.L.plainRows.join(' / ')}`);
  window.__seek = (t) => { render(clamp(t, 0, DURATION - 1e-3)); return true; };
  window.__ready = true;
  if (!CAPTURE) {
    let t0 = performance.now() - (parseFloat(Q.get('t') || '0') * 1000), paused = false, tp = 0;
    const loop = () => { const t = paused ? tp : (performance.now() - t0) / 1000; render(t % DURATION); requestAnimationFrame(loop); };
    addEventListener('keydown', (e) => {
      const now = paused ? tp : (performance.now() - t0) / 1000;
      if (e.key === ' ') { if (paused) t0 = performance.now() - tp * 1000; else tp = now; paused = !paused; }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const nt = clamp(now + (e.key === 'ArrowRight' ? 5 : -5), 0, DURATION); tp = nt; t0 = performance.now() - nt * 1000; }
      if (/^[0-9]$/.test(e.key)) { const nt = DURATION * (+e.key) / 10; tp = nt; t0 = performance.now() - nt * 1000; }
    });
    loop();
  }
})();

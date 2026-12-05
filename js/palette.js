// ════════════════════════════════════════════
// PALETTE EXTENSIONS — additions to globals.js
// ════════════════════════════════════════════
// This file contains ONLY the new palette-related functions added on top of
// the existing globals.js (which is bundled into libs.js). It must be loaded
// AFTER libs.js so the existing C_UP, C_TX2, etc. constants are already in
// scope, and BEFORE any consumer (prices.js, genmix.js, etc.).
//
// New exports:
//   SERIES_POOL              — 8 hand-picked colours for multi-zone charts
//   SERIES_NEUTRAL           — fallback grey
//   SERIES_MAX_DISTINCT      — soft limit (8)
//   getSeriesColor(i)        — returns colour for zone index i (farthest-point Lab)
//   nowLineAnnotation(opts)  — Chart.js annotation for today's current hour
// ════════════════════════════════════════════

// Register chartjs-plugin-annotation if it has been loaded via <script> tag.
// Without this, NOW line and zero-line annotations are silently ignored.
if (typeof Chart !== 'undefined' && typeof window !== 'undefined') {
  var __ann = window['chartjs-plugin-annotation'] || window.ChartAnnotation || (window.ChartjsPluginAnnotation && window.ChartjsPluginAnnotation.default);
  if (__ann && typeof Chart.register === 'function') {
    try { Chart.register(__ann); } catch (e) { /* already registered or auto-registered */ }
  }
}

// Multi-zone series pool — 8 hand-picked colours with max contrast
var SERIES_POOL = [
  '#14D3A9',  // 1. Mint (FR)
  '#F2A65A',  // 2. Orange (DE)
  '#4AA3E0',  // 3. Blue (BE)
  '#ED6965',  // 4. Coral (ES)
  '#E8C547',  // 5. Gold (NL)
  '#E879A6',  // 6. Pink (IT), not violet: violet is kept for nuclear
  '#7DD3FC',  // 7. Sky (GB)
  '#8BC34A',  // 8. Green (CH)
];  // order validated on #0f1419: worst adjacent CVD ΔE 10.6, normal 21.9 (sitepass/a3/out/palette_validation.txt)
// Beta palette: FR takes the logo's yellow, NL takes the mint (see js/pk-chart-system.js).
var PK_BETA_PAL = false;
try { PK_BETA_PAL = localStorage.getItem('pk-beta') === '1'; } catch (e) { /* storage blocked */ }
(function () { var q = /[?&]beta=([01])/.exec(location.search); if (q) PK_BETA_PAL = q[1] === '1'; })();
if (PK_BETA_PAL) { SERIES_POOL[0] = '#FFFD82'; SERIES_POOL[4] = '#14D3A9'; }
var SERIES_NEUTRAL = '#7A93AB';
var SERIES_MAX_DISTINCT = 8;

// ── Farthest-point colour generation for indices 9+
function _hexToRgb(hex) {
  var h = hex.replace('#','');
  return [parseInt(h.slice(0,2),16), parseInt(h.slice(2,4),16), parseInt(h.slice(4,6),16)];
}
function _rgbToLab(r, g, b) {
  var lin = function(c) { c /= 255; return c <= 0.04045 ? c/12.92 : Math.pow((c+0.055)/1.055, 2.4); };
  var R = lin(r), G = lin(g), B = lin(b);
  var X = R*0.4124 + G*0.3576 + B*0.1805;
  var Y = R*0.2126 + G*0.7152 + B*0.0722;
  var Z = R*0.0193 + G*0.1192 + B*0.9505;
  var f = function(t) { return t > 0.008856 ? Math.cbrt(t) : 7.787*t + 16/116; };
  var fx = f(X/0.95047), fy = f(Y), fz = f(Z/1.08883);
  return [116*fy - 16, 500*(fx-fy), 200*(fy-fz)];
}
function _hexToLab(hex) { var rgb = _hexToRgb(hex); return _rgbToLab(rgb[0], rgb[1], rgb[2]); }
function _labDist(a, b) {
  var d0 = a[0]-b[0], d1 = a[1]-b[1], d2 = a[2]-b[2];
  return Math.sqrt(d0*d0 + d1*d1 + d2*d2);
}
function _hslToHex(h, s, l) {
  s /= 100; l /= 100;
  var k = function(n) { return (n + h/30) % 12; };
  var a = s * Math.min(l, 1-l);
  var f = function(n) {
    var c = l - a * Math.max(-1, Math.min(k(n)-3, Math.min(9-k(n), 1)));
    return Math.round(c*255).toString(16).padStart(2,'0');
  };
  return '#' + f(0) + f(8) + f(4);
}

var _seriesCache = [];
var _seriesUsedLabs = null;
function _initLabCache() { _seriesUsedLabs = SERIES_POOL.map(_hexToLab); }

function getSeriesColor(index) {
  if (index < SERIES_POOL.length) return SERIES_POOL[index];
  if (_seriesCache[index]) return _seriesCache[index];
  if (!_seriesUsedLabs) _initLabCache();
  for (var i = SERIES_POOL.length; i <= index; i++) {
    if (_seriesCache[i]) continue;
    var bestHex = null, bestMinDist = -1;
    for (var h = 0; h < 360; h += 12) {
      if (h >= 250 && h <= 320) continue;   // violet hues are kept for nuclear
      var sats = [55, 70, 85];
      for (var si = 0; si < sats.length; si++) {
        var lights = [50, 62, 72];
        for (var li = 0; li < lights.length; li++) {
          var hex = _hslToHex(h, sats[si], lights[li]);
          var lab = _hexToLab(hex);
          var minD = Infinity;
          for (var u = 0; u < _seriesUsedLabs.length; u++) {
            var d = _labDist(lab, _seriesUsedLabs[u]);
            if (d < minD) minD = d;
          }
          if (minD > bestMinDist) { bestMinDist = minD; bestHex = hex; }
        }
      }
    }
    _seriesCache[i] = bestHex;
    _seriesUsedLabs.push(_hexToLab(bestHex));
  }
  return _seriesCache[index];
}

// ── NOW line helper for daily charts
// Returns a Chart.js annotation object for the current hour, or null if the
// chart is showing a date other than today.
//
// Important: Chart.js annotation plugin does NOT support fractional indices
// on category axes (string-labelled). For those charts we round to the
// nearest integer slot and use the actual label string. For numeric axes
// we keep the fractional value for sub-slot precision.
//
// Options:
//   opts.slots     — number of x-axis slots (24, 48, 96)
//   opts.labels    — array of label strings (the chart's data.labels). If
//                    provided, the annotation uses the exact label at the
//                    rounded index — required for category axes.
//   opts.label     — annotation label text (default 'NOW')
//   opts.chartDate — YYYY-MM-DD delivery day shown. If != today (Paris), returns null.
//   opts.mode      — kept for call-site compatibility; no longer changes visibility.
function nowLineAnnotation(opts) {
  opts = opts || {};
  // Delivery days and slot times are Europe/Paris wall-clock, so both the
  // "is this today?" test and the marker position use Paris time (the
  // browser's own zone / UTC put the line at the wrong slot).
  var parts = {};
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date()).forEach(function (p) { parts[p.type] = p.value; });
  var today = parts.year + '-' + parts.month + '-' + parts.day;
  var chartDate = opts.chartDate || (window.DP && window.DP.selectedDate) || today;
  // Only the delivery day that is currently running has a "now".
  if (chartDate !== today) return null;

  var slots = opts.slots || 24;
  var hh = +parts.hour, mm = +parts.minute;
  var xFrac;
  if (slots === 96) xFrac = hh * 4 + mm / 15;
  else if (slots === 48) xFrac = hh * 2 + mm / 30;
  else xFrac = hh + mm / 60;

  // Round to nearest integer index
  var xIdx = Math.round(xFrac);
  if (xIdx < 0) xIdx = 0;
  if (xIdx >= slots) xIdx = slots - 1;

  return {
    type: 'line',
    scaleID: 'x',
    xScaleID: 'x',
    value: xIdx,
    xMin: xIdx,
    xMax: xIdx,
    borderColor: PK_BETA_PAL ? 'rgba(184, 201, 217, 0.7)' : 'rgba(255, 253, 130, 0.7)',
    borderWidth: 1.2,
    borderDash: [3, 3],
    label: {
      display: true,
      // drawn on the canvas: translated here (the page translation does not reach it)
      content: (opts.label || 'NOW') === 'NOW' && window.PKI18n && PKI18n.lang === 'fr' ? 'MAINTENANT' : (opts.label || 'NOW'),
      position: 'start',
      yAdjust: 8,
      color: '#0A1218',
      backgroundColor: PK_BETA_PAL ? '#B8C9D9' : '#FFFD82',
      borderRadius: 2,
      font: { size: 9, weight: '700', family: "'IBM Plex Mono', monospace" },
      padding: { top: 1, bottom: 1, left: 5, right: 5 },
    },
  };
}

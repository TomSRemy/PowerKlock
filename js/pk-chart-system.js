// ════════════════════════════════════════════════════════════════════
// PowerKlock chart system: one semantic palette + one set of Chart.js
// defaults for every chart on the site. Loaded right after js/palette.js.
//
// Colour follows the ENTITY, never the rank: a fuel, a bidding zone or a
// product keeps the same colour on every chart. Values validated on the
// chart surface #0f1419 with the dataviz validator (OKLab ΔE, Machado CVD
// simulation): see STYLEGUIDE § 3 and sitepass/a3/out/palette_validation.txt.
//
//   PK_PAL.fuel.<key>      fixed fuel colours (violet = nuclear only)
//   PK_PAL.zone.<code>     fixed zone colours (8 zones; others: small multiples)
//   PK_PAL.series[i]       generic categorical order (≤ 8, never generated)
//   PK_PAL.price.up/down   rising price red, falling price green (Tom's rule)
//   PK_PAL.product / tenor Base · Peak · Off-peak; ordinal ramp M+1 → Y+3
//   pkFuelColor(labelOrKey), pkZoneColor(labelOrCode), pkAlpha(hex, a)
//
// A global Chart.js plugin (pkPalette) maps, before each update, any dataset
// whose label names a fuel or one of the 8 zones to its fixed colour (alpha of
// the original fill kept, neutral greys kept for emphasis charts). Opt out per
// chart with options.plugins.pkPalette = false, per dataset with pkKeepColor.
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  var PK_PAL = {
    surface: '#0f1419',
    ink: { text: '#FFFFFF', text2: '#B8C9D9', text3: '#7A93AB' },
    grid: 'rgba(26,45,63,.5)',
    price: { up: '#ED6965', down: '#14D3A9', flat: '#7A93AB' },
    now: '#FFFD82',
    neutral: '#7A93AB',
    reference: '#B8C9D9',            // averages, previous year, envelopes
    // stack order = array order (validated on adjacent pairs, worst CVD ΔE 7.8 coal/oil)
    fuelOrder: ['nuclear', 'hydro', 'pumped', 'wind', 'windOff', 'solar', 'biomass', 'gas', 'coal', 'oil', 'other', 'battery'],
    fuel: {
      nuclear: '#9B6BC4',   // violet reserved for nuclear; 4.7:1 on #0f1419 (was #7B4B9C, 2.9:1)
      hydro: '#5CB2F5',
      pumped: '#2F6FC0',
      wind: '#14D3A9',      // STYLEGUIDE: wind = mint, everywhere
      windOff: '#0B8F7E',
      solar: '#FBBF24',
      biomass: '#4E8A2C',
      gas: '#F79A3E',
      coal: '#83563A',      // lignite: same hue, hatched or dashed when split
      lignite: '#83563A',
      oil: '#E0525A',
      fossil: '#ED6965',    // aggregate "fossil" when gas/coal/oil are not split
      other: '#8D99AE',
      battery: '#C2457E',
      load: '#E6EDF3',      // consumption line drawn over stacks
      exchange: '#B8C9D9',
    },
    // 8 zones on the validated categorical order (worst adjacent CVD ΔE 10.6)
    zoneOrder: ['FR', 'DE', 'BE', 'ES', 'NL', 'IT', 'GB', 'CH'],
    zone: { FR: '#14D3A9', DE: '#F2A65A', BE: '#4AA3E0', ES: '#ED6965', NL: '#E8C547', IT: '#E879A6', GB: '#7DD3FC', CH: '#8BC34A' },
    series: ['#14D3A9', '#F2A65A', '#4AA3E0', '#ED6965', '#E8C547', '#E879A6', '#7DD3FC', '#8BC34A'],
    product: { base: '#E8EEF4', peak: '#F2A65A', offpeak: '#4AA3E0' },
    tenor: ['#C6E3FB', '#93C6F4', '#62A6E8', '#3F86D2', '#2D68B0'],   // M+1 … Y+3 (ordinal, validated)
  };

  // Beta palette: the logo's yellow is the accent and the first zone (FR); NL takes the mint FR leaves.
  // The "now" marker turns light grey, text is softened, solar moves to a deeper gold. Off beta: unchanged.
  // (the new layout, the site since 10 Dec. 2026: window.pkLayoutNew, decided in the index.html head)
  var _pkBeta = window.pkLayoutNew !== false;
  if (_pkBeta) {
    PK_PAL.ink.text = '#DCE4EE';
    PK_PAL.now = '#B8C9D9';
    PK_PAL.fuel.solar = '#F5A524';
    PK_PAL.zone.FR = '#FFFD82'; PK_PAL.zone.NL = '#14D3A9';
    PK_PAL.series[0] = '#FFFD82'; PK_PAL.series[4] = '#14D3A9';
  }

  // FR + EN labels → fuel key. Order matters (offshore before wind, pumped before hydro).
  var FUEL_RX = [
    ['windOff', /(é|e)olien (en )?mer|offshore|wind off/i],
    ['wind', /(é|e)olien|\bwind\b|onshore/i],
    ['solar', /solaire|\bsolar\b|photovolta|\bpv\b/i],
    ['pumped', /pompage|pumped|\bstep\b|turbinage|turbining/i],
    ['battery', /batter|\bbess\b/i],
    ['hydro', /hydrau|\bhydro/i],
    ['nuclear', /nucl/i],
    ['biomass', /biomass|bio(é|e)nerg|bioenerg/i],
    ['lignite', /lignite/i],
    // "coal-derived gas" (ENTSO-E B03) is a gas category, not coal: excluded here so it falls through to ['gas'] below
    ['coal', /charbon|\bcoal\b(?!-derived)|houille|hard coal/i],
    ['oil', /fioul|p(é|e)trole|\boil\b/i],
    ['gas', /^gaz\b|\bgaz\b|^gas\b|\bgas\b(?!oil)|ccgt|cycle combin/i],
    ['fossil', /fossil/i],
  ];
  // things that merely mention a fuel without being it (prices of gas, TTF, spreads…)
  var NOT_FUEL = /ttf|spark|dark|spread|€\/t|eua|co2|co₂|clean|ratio|prix du gaz|gas price|coût|cost/i;
  var ZONE_NAMES = { france: 'FR', allemagne: 'DE', germany: 'DE', belgique: 'BE', belgium: 'BE', espagne: 'ES', spain: 'ES',
    'pays-bas': 'NL', netherlands: 'NL', italie: 'IT', italy: 'IT', 'royaume-uni': 'GB', 'great britain': 'GB', 'united kingdom': 'GB', suisse: 'CH', switzerland: 'CH' };

  function fuelKey(label) {
    if (!label || typeof label !== 'string') return null;
    if (PK_PAL.fuel[label]) return label;
    if (NOT_FUEL.test(label)) return null;
    for (var i = 0; i < FUEL_RX.length; i++) if (FUEL_RX[i][1].test(label)) return FUEL_RX[i][0];
    return null;
  }
  function zoneKey(label) {
    if (!label || typeof label !== 'string') return null;
    var m = label.trim().match(/^([A-Z]{2})(?:_[A-Z]+)?\b/);
    if (m && PK_PAL.zone[m[1]] && !/^(IT_(?!NORD))/.test(label)) return m[1];
    var w = label.trim().toLowerCase().split(/\s*[·(,]\s*/)[0];
    return ZONE_NAMES[w] || null;
  }
  function hexToRgb(h) { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map(function (x) { return x + x; }).join(''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }
  function alphaOf(c) {
    if (typeof c !== 'string') return 1;
    var m = c.match(/^#[0-9a-f]{6}([0-9a-f]{2})$/i); if (m) return parseInt(m[1], 16) / 255;
    m = c.match(/^rgba\([^)]*,\s*([\d.]+)\s*\)$/i); if (m) return +m[1];
    return 1;
  }
  function isNeutral(c) {
    if (typeof c !== 'string') return false;
    var rgb;
    if (/^#[0-9a-f]{6}/i.test(c)) rgb = hexToRgb(c.slice(0, 7));
    else { var m = c.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i); if (!m) return false; rgb = [+m[1], +m[2], +m[3]]; }
    var mx = Math.max.apply(null, rgb), mn = Math.min.apply(null, rgb);
    return mx === 0 || (mx - mn) / mx < 0.18;   // greys / near-whites: emphasis or reference series
  }
  function pkAlpha(hex, a) { if (a >= 0.999) return hex; var r = hexToRgb(hex); return 'rgba(' + r[0] + ',' + r[1] + ',' + r[2] + ',' + (+a).toFixed(2) + ')'; }
  function mix(hex, to, t) { var a = hexToRgb(hex), b = hexToRgb(to); return '#' + a.map(function (v, i) { return Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0'); }).join(''); }
  // second and third member of the same family in one chart (Grand / Petit solaire…)
  function variant(hex, n) { return n === 0 ? hex : n === 1 ? mix(hex, '#ffffff', 0.38) : mix(hex, '#000000', 0.32); }

  function pkFuelColor(labelOrKey) { var k = fuelKey(labelOrKey); return k ? PK_PAL.fuel[k] : null; }
  function pkZoneColor(labelOrCode) { var k = zoneKey(labelOrCode); return k ? PK_PAL.zone[k] : null; }

  function recolour(ds, base) {
    var single = function (c) { return typeof c === 'string' || c == null; };
    if (!single(ds.borderColor) || !single(ds.backgroundColor)) return false;   // per-point colours: left as built
    var bA = alphaOf(ds.borderColor), fA = alphaOf(ds.backgroundColor);
    if (ds.borderColor && ds.borderColor !== 'transparent') ds.borderColor = pkAlpha(base, bA);
    if (ds.backgroundColor && ds.backgroundColor !== 'transparent') ds.backgroundColor = pkAlpha(base, fA);
    if (!ds.borderColor && !ds.backgroundColor) ds.borderColor = base;
    return true;
  }

  function applyPalette(chart) {
    var cfg = chart.config || chart;
    var opts = cfg.options || {};
    if (opts.plugins && opts.plugins.pkPalette === false) return;
    var dsets = (cfg.data && cfg.data.datasets) || [];
    var seen = {};
    var zset = {}; dsets.forEach(function (d) { var z = d && zoneKey(d.label); if (z) zset[z] = 1; });
    var zoneHits = Object.keys(zset).length;   // two different zones at least: a zone comparison
    dsets.forEach(function (d) {
      if (!d || d.pkKeepColor || d._pkPal === 1) return;
      var lab = typeof d.label === 'string' ? d.label : '';
      if (!lab || lab.charAt(0) === '_') return;
      var cur = d.borderColor || d.backgroundColor;
      if (isNeutral(cur)) return;                         // emphasis / reference greys stay grey
      var fk = fuelKey(lab), base = null;
      if (fk) {
        // same fuel twice in one chart: same colour when dash or type tells them apart, else a lighter/darker step
        var sig = fk + '|' + (d.type || '') + '|' + (Array.isArray(d.borderDash) && d.borderDash.length ? 'dash' : '') + '|' + (d.yAxisID || '');
        var n = seen[sig] = (seen[sig] === undefined ? 0 : seen[sig] + 1);
        base = variant(PK_PAL.fuel[fk], n);
      } else if (zoneHits >= 2) {
        var zk = zoneKey(lab);
        if (zk) base = PK_PAL.zone[zk];
      }
      if (base && recolour(d, base)) d._pkPal = 1;
    });
  }

  // ── Prices in steps (owner's rule, 5 Dec. 2026): a product delivered over a time step (day-ahead quarter-hour or
  // hour, intraday, imbalance) has one price over its whole step, so its line is drawn flat over the step instead of
  // joining the points (joining invents prices in between; the area under the line must equal volume × price).
  // Physical quantities (generation, load, flows) and series of one point per day or month keep straight lines.
  // A price dataset is a line whose axis (or label) is in €/MWh, £/MWh or $/MWh, on an x axis finer than a day.
  // The time shown is the start of the step: 'after' holds each value until the next point.
  // Opt out per dataset with pkSteps: false (or an explicit stepped), per chart with options.plugins.pkSteps = false.
  var PRICE_UNIT = /(€|£|\$|EUR|GBP)\s*\/\s*MWh/i;
  var TIME_OF_DAY = /^\s*\d{1,2}(:\d{2}|\s*h(\d{2})?)\s*$/i;
  var DATETIME = /\d{4}-\d{2}-\d{2}[T ]\d{1,2}:\d{2}/;
  // a label that ends on a time of day after a day name or date, e.g. « J · ven. 11 déc. · 00:00 » (Day-ahead, js/beta-da48.js)
  var ENDS_TIME = /(^|[\s·,|–-])\d{1,2}(:\d{2}|\s*h\d{2})\s*$/i;
  function axisTitle(o, id) {
    var sc = o.scales && o.scales[id];
    var t = sc && sc.title && sc.title.display !== false && sc.title.text;
    return Array.isArray(t) ? t.join(' ') : (t || '');
  }
  function subDaily(cfg, d) {
    // hours of the day numbered 0–23 under an x axis titled « hour » / « heure »
    var xt = axisTitle(cfg.options || {}, d.xAxisID || 'x'), lb = (cfg.data && cfg.data.labels) || [];
    if (/\b(hour|heure)/i.test(xt) && lb.length && lb.length <= 25) return true;
    var xs = [];
    var data = Array.isArray(d.data) ? d.data : [];
    if (data.length && data[0] && typeof data[0] === 'object' && !Array.isArray(data[0]) && 'x' in data[0]) xs = data.map(function (p) { return p && p.x; });
    else xs = (cfg.data && cfg.data.labels) || [];
    var str = xs.filter(function (v) { return typeof v === 'string' && v; });
    if (str.length >= 6) {
      var n = 0; for (var i = 0; i < str.length; i++) if (TIME_OF_DAY.test(str[i]) || DATETIME.test(str[i]) || ENDS_TIME.test(str[i])) n++;
      return n >= str.length * 0.8;
    }
    var num = xs.map(function (v) { return v instanceof Date ? v.getTime() : typeof v === 'number' ? v : NaN; }).filter(function (v) { return !isNaN(v); });
    if (num.length >= 6 && num[0] > 1e11) {   // epoch milliseconds: median step under 20 hours
      var st = []; for (var k = 1; k < num.length; k++) st.push(Math.abs(num[k] - num[k - 1]));
      st.sort(function (a, b) { return a - b; });
      return st[Math.floor(st.length / 2)] < 20 * 3600e3;
    }
    return false;
  }
  function applyPriceSteps(chart) {
    var cfg = chart.config || chart;
    var o = cfg.options || {};
    if (o.plugins && o.plugins.pkSteps === false) return;
    var n = 0;
    ((cfg.data && cfg.data.datasets) || []).forEach(function (d) {
      if (!d || d.pkSteps === false || ('stepped' in d && !d._pkStep)) return;
      if ((d.type || cfg.type) !== 'line' || o.indexAxis === 'y') return;
      var unit = axisTitle(o, d.yAxisID || 'y') + ' ' + (typeof d.label === 'string' ? d.label : '');
      if (d.pkSteps !== true && !(PRICE_UNIT.test(unit) && subDaily(cfg, d))) return;
      d.stepped = 'after'; d._pkStep = 1; n++;
    });
    chart._pkSteps = n;
  }

  // ── One look for every chart of the new version (owner, 6 Dec. 2026: « une unité de style ») ──
  // Each chart was built with its own grid colour, tick colour, legend box, line width and bar radius. Before each
  // update the beta brings the purely cosmetic ones back to the shared values below; colours that carry meaning are
  // left alone (an axis tinted like its series, a highlighted zero line given as a function, a red/green tick).
  // Opt out per chart with options.plugins.pkUnify = false.
  var UNIFY = {
    tick: PK_PAL.ink.text3,          // value ticks
    tickCat: PK_PAL.ink.text2,       // category names of horizontal bars (zones, fuels, units)
    axisTitle: PK_PAL.ink.text3,     // unit labels
    legend: PK_PAL.ink.text2,
    legendBox: 10,
    tickGap: 14,                     // px between two labels of a horizontal axis
    title: PK_PAL.ink.text2,         // a title drawn on the canvas (most charts have it in the card head)
    line: { thin: 1, normal: 1.5, main: 2, strong: 2.5 },
    barRadius: 3,                    // single bars; stacked segments 0 (a rounded segment reads as a gap)
    barMax: 44,                      // widest vertical bar: a few bars over a wide card stay bars, not slabs
    barMaxH: 26,                     // thickest horizontal bar
  };
  function sat(c) {   // 0 grey … 1 pure colour; -1 when unreadable
    if (typeof c !== 'string') return -1;
    var rgb;
    if (/^#[0-9a-f]{6}/i.test(c)) rgb = hexToRgb(c.slice(0, 7));
    else if (/^#[0-9a-f]{3}$/i.test(c)) rgb = hexToRgb(c);
    else { var m = c.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i); if (!m) return -1; rgb = [+m[1], +m[2], +m[3]]; }
    var mx = Math.max.apply(null, rgb), mn = Math.min.apply(null, rgb);
    return mx === 0 ? 0 : (mx - mn) / mx;
  }
  var textLike = function (c) { var s = sat(c); return s >= 0 && s < 0.4; };               // greys and blue-greys
  var lineLike = function (c) { if (typeof c !== 'string' || c === 'transparent') return false; var s = sat(c); return s >= 0 && (s < 0.62 || alphaOf(c) <= 0.2); };
  function unify(chart) {
    if (!_pkBeta) return;
    var cfg = chart.config || chart, o = cfg.options;
    if (!o || (o.plugins && o.plugins.pkUnify === false)) return;
    var round = /^(doughnut|pie|polarArea|radar)$/.test(cfg.type);
    var horiz = o.indexAxis === 'y';
    Object.keys(o.scales || {}).forEach(function (k) {
      var s = o.scales[k];
      if (!s || typeof s !== 'object') return;
      var catAxis = horiz ? (k === 'y' || s.axis === 'y') : false;
      if (s.grid && typeof s.grid === 'object' && s.grid.display !== false && lineLike(s.grid.color)) s.grid.color = PK_PAL.grid;
      if (s.ticks && typeof s.ticks === 'object' && textLike(s.ticks.color)) s.ticks.color = catAxis ? UNIFY.tickCat : UNIFY.tick;
      // labels of a horizontal axis keep a clear gap between them (Chart.js's auto-skip lets them touch on a half-width card)
      if ((k === 'x' || s.axis === 'x') && !horiz && !round && s.display !== false) {
        if (!s.ticks) s.ticks = {};
        if (typeof s.ticks === 'object' && s.ticks.autoSkip !== false && s.ticks.autoSkipPadding == null) s.ticks.autoSkipPadding = UNIFY.tickGap;
      }
      if (s.title && typeof s.title === 'object' && textLike(s.title.color)) s.title.color = UNIFY.axisTitle;
      if (s.pointLabels && typeof s.pointLabels === 'object' && textLike(s.pointLabels.color)) s.pointLabels.color = UNIFY.tickCat;
    });
    var pl = o.plugins = o.plugins || {};
    var lg = pl.legend;
    if (lg && typeof lg === 'object' && lg.display !== false) {
      lg.labels = lg.labels || {};
      if (typeof lg.labels.boxWidth === 'number') lg.labels.boxWidth = UNIFY.legendBox;
      if (typeof lg.labels.boxHeight === 'number') lg.labels.boxHeight = UNIFY.legendBox;
      if (lg.labels.color == null || textLike(lg.labels.color)) lg.labels.color = UNIFY.legend;
      // one place for the key: under the plot (a legend on top pushed the plot down by a different amount on each chart);
      // round charts keep a key at their side when they asked for one
      if (!round && lg.position && lg.position !== 'bottom' && typeof lg.position === 'string') lg.position = 'bottom';
      if (!round && typeof lg.align === 'string') lg.align = 'center';
    }
    var ti = pl.title;
    if (ti && typeof ti === 'object' && ti.display) {
      ti.align = 'start';
      if (ti.color == null || textLike(ti.color)) ti.color = UNIFY.title;
      if (typeof ti.font !== 'function') ti.font = Object.assign({}, ti.font || {}, { size: 12, weight: '600' });
      if (ti.padding == null) ti.padding = { top: 0, bottom: 8 };
    }
    var stackedX = !!(o.scales && o.scales.x && o.scales.x.stacked), stackedY = !!(o.scales && o.scales.y && o.scales.y.stacked);
    ((cfg.data && cfg.data.datasets) || []).forEach(function (d) {
      if (!d || d.pkKeepStyle) return;
      var t = d.type || cfg.type;
      if (t === 'line' && typeof d.borderWidth === 'number' && d.borderWidth > 0) {
        var w = d.borderWidth, L = UNIFY.line;
        d.borderWidth = w < 1.2 ? Math.max(w, L.thin) : w < 1.8 ? L.normal : w < 2.6 ? L.main : L.strong;
      } else if (t === 'bar') {
        var stacked = d.stack != null || (horiz ? stackedX : stackedY);
        if (typeof d.borderRadius === 'number' || d.borderRadius == null) d.borderRadius = stacked ? 0 : UNIFY.barRadius;
        if (d.barThickness == null && d.maxBarThickness == null) d.maxBarThickness = horiz ? UNIFY.barMaxH : UNIFY.barMax;
      }
    });
  }

  // ── When is this chart's data from? (owner, 11 Dec. 2026) ──
  // Every chart card says when its latest point is from, next to its source (« données au 11 déc. 14:00 », Paris time),
  // and turns to a warning tone when that is late on the usual rhythm of its data. Read once here for every chart:
  //   · the latest point: the last label (or x) where a shown dataset has a value: ISO dates and times, « 11 Dec »,
  //     « déc. 2026 », weeks and months of a year-against-year chart (the most recent year's dataset), epoch times;
  //     an axis of hours only takes its day from the card's title or subtitle (a date, « today », « aujourd’hui »),
  //     or from options.plugins.pkFresh.day;
  //   · the usual rhythm, by step (the expected delays of scripts/check_data_freshness.py and js/status.js):
  //       quarter-hours / hours: 20 h (a 14 h feed + the hours between two fetches); a day-ahead chart says
  //       rhythm: 'da' (tomorrow's prices due by 14:30 Paris: js/beta-da48.js, js/market-update.js);
  //       days: 2 days (trading days when the series has no weekend); weeks: 25 days after their Monday; months: 2 behind;
  //   · a chart that names its file (options.plugins.pkFresh.file) is late too when that file's own `updated` is
  //     older than its limit (FILE_MAX below, the same as scripts/check_data_freshness.py, a test keeps them equal).
  // A point beyond tomorrow (forecasts, forward products) is not a time of data: no line. A point older than the
  // window of its step (a week of hours, 45 days, …) is a period the reader chose, never « late ».
  // Opt out: options.plugins.pkFresh = false, or data-pk-fresh="off" on a container; tools and simulations are out.
  // Rhythm per chart: options.plugins.pkFresh = { rhythm: 'da' | 'sub' | 'day' | 'week' | 'month' | 'none', hours (for 'sub') }.
  var FILE_MAX = {   // hours; data/<file> → the watchdog's limit (scripts/check_data_freshness.py › WATCHED)
    'weather_outlook.json': 30, 'weather/forecast_FR.json': 6, 'news.json': 8, 'prices.json': 14, 'genmix.json': 14,
    'renewables.json': 14, 'load.json': 14, 'crossborder.json': 14, 'm0.json': 72, 'rte_pp.json': 30,
    'drivers/frames.json': 72, 'history/reserves_fr.json': 30, 'app.json': 3,
  };
  var FILES = {};   // data/<file> → { updated, error } as the page read it (every response.json() of a data file)
  try {
    var _json = Response.prototype.json;
    Response.prototype.json = function () {
      var url = this.url || '';
      return _json.call(this).then(function (j) {
        try {
          var m = url.match(/\/data\/([^?#]+\.json)(?:[?#]|$)/);
          if (m && j && typeof j === 'object' && !Array.isArray(j) && (j.updated || j.checked)) FILES[m[1]] = { updated: j.updated || j.checked, error: j.error || null };
        } catch (_) {}
        return j;
      });
    };
  } catch (_) {}

  var NO_FRESH_ROUTE = /^#?(tools\/|system\/replay|games|methodology|api|about)/;
  var MON_FR = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  var MON_EN = ['Jan.', 'Feb.', 'Mar.', 'Apr.', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.'];
  var MW = '(janvier|january|janv|jan|f[ée]vrier|february|f[ée]vr|f[ée]v|feb|mars|march|mar|avril|april|avr|apr|mai|may|juin|june|jun|juillet|july|juil|jul|ao[uû]t|august|aug|septembre|september|sept|sep|octobre|october|oct|novembre|november|nov|d[ée]cembre|december|d[ée]c)\\.?(?![a-zà-ÿ])';
  var RX_DMY = new RegExp('(?<![\\d])(\\d{1,2})(?:er)?\\s+' + MW + '(?:\\s+(\\d{4}))?', 'i');
  var RX_MY = new RegExp('^\\s*' + MW + "\\s*['’]?(\\d{2}|\\d{4})\\s*$", 'i');
  var RX_M = new RegExp('^\\s*' + MW + '\\s*$', 'i');
  var RX_ISO = /(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?/;
  var RX_TIME = /(?<![\d:.,])(\d{1,2})(?::(\d{2})|\s?h(\d{2})?)(?![\d])/i;
  var RX_WEEK = /^\s*(?:W|Wk|S|Sem\.?|Week|Semaine)\s?(\d{1,2})\s*$/i;
  function monIdx(tok) {
    var t = tok.toLowerCase().replace(/[ée]/g, 'e').replace(/[uû]/g, 'u');
    if (/^juil|^jul/.test(t)) return 6;
    if (/^juin|^jun/.test(t)) return 5;
    if (/^jan/.test(t)) return 0; if (/^fe/.test(t)) return 1; if (/^mar/.test(t)) return 2; if (/^(avr|apr)/.test(t)) return 3;
    if (/^(mai|may)/.test(t)) return 4; if (/^(aou|aug)/.test(t)) return 7; if (/^sep/.test(t)) return 8; if (/^oct/.test(t)) return 9;
    if (/^nov/.test(t)) return 10; if (/^dec/.test(t)) return 11;
    return -1;
  }
  function parisParts(d) {
    var o = {};
    try {
      new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
        .formatToParts(d).forEach(function (p) { o[p.type] = p.value; });
    } catch (_) { return null; }
    return { y: +o.year, m: +o.month - 1, d: +o.day, h: +o.hour % 24, mi: +o.minute };
  }
  // a point: Paris wall-clock parts, its step (g) and an order number (wall clock read as UTC)
  function pt(y, m, d, h, mi, g) { return { y: y, m: m, d: d, h: h || 0, mi: mi || 0, g: g, ord: Date.UTC(y, m, d, h || 0, mi || 0) }; }
  function fromDate(dt, g) { var p = parisParts(dt); return p ? pt(p.y, p.m, p.d, p.h, p.mi, g) : null; }
  var dayKey = function (p) { return p.y + '-' + String(p.m + 1).padStart(2, '0') + '-' + String(p.d).padStart(2, '0'); };
  function nearYear(m, d) {   // a day without its year: the one closest to today
    var n = parisParts(new Date()), best = null;
    [n.y - 1, n.y, n.y + 1].forEach(function (y) { var t = Math.abs(Date.UTC(y, m, d) - Date.UTC(n.y, n.m, n.d)); if (!best || t < best[1]) best = [y, t]; });
    return best[0];
  }
  // a date written in a title or subtitle (the day an axis of hours is about)
  function dayInText(s) {
    if (!s) return null;
    var m = s.match(RX_ISO); if (m) return pt(+m[1], +m[2] - 1, +m[3], 0, 0, 'day');
    m = s.match(RX_DMY); if (m) { var mo = monIdx(m[2]); if (mo >= 0) return pt(m[3] ? +m[3] : nearYear(mo, +m[1]), mo, +m[1], 0, 0, 'day'); }
    var n = parisParts(new Date()), off = /\b(today|aujourd.hui|du jour)\b/i.test(s) ? 0 : /\b(yesterday|hier)\b/i.test(s) ? -1 : /\b(tomorrow|demain)\b/i.test(s) ? 1 : null;
    if (off == null) return null;
    var t = new Date(Date.UTC(n.y, n.m, n.d + off));
    return pt(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate(), 0, 0, 'day');
  }
  // one label or x value → a point; ctx: { year } for a year-against-year axis, { day } for an axis of hours
  function parseX(v, ctx) {
    if (v == null) return null;
    if (v instanceof Date) return fromDate(v, 'sub');
    if (typeof v === 'number') return v > 1e11 ? fromDate(new Date(v), 'sub') : null;
    var s = Array.isArray(v) ? v.join(' ') : String(v), m;
    if ((m = s.match(RX_ISO))) {
      if (m[6]) return fromDate(new Date(s.match(RX_ISO)[0].replace(' ', 'T')), 'sub');
      return m[4] != null ? pt(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], 'sub') : pt(+m[1], +m[2] - 1, +m[3], 0, 0, 'day');
    }
    if ((m = s.match(/^\s*(\d{4})-(\d{2})\s*$/))) return pt(+m[1], +m[2] - 1, 1, 0, 0, 'month');
    if ((m = s.match(/^\s*(\d{1,2})\/(\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?\s*$/)) && +m[2] >= 1 && +m[2] <= 12) {   // 24/12, 24/12 23:00
      var yy = nearYear(+m[2] - 1, +m[1]);
      return m[3] != null ? pt(yy, +m[2] - 1, +m[1], +m[3], +m[4], 'sub') : pt(yy, +m[2] - 1, +m[1], 0, 0, 'day');
    }
    if ((m = s.match(/^\s*((?:19|20)\d{2})\s*$/))) return pt(+m[1], 0, 1, 0, 0, 'year');
    if ((m = s.match(RX_MY))) { var mo = monIdx(m[1]); if (mo >= 0) return pt(m[2].length === 2 ? 2000 + +m[2] : +m[2], mo, 1, 0, 0, 'month'); }
    if ((m = s.match(RX_M))) { var mo2 = monIdx(m[1]); return mo2 >= 0 && ctx && ctx.year ? pt(ctx.year, mo2, 1, 0, 0, 'month') : null; }
    if ((m = s.match(RX_WEEK))) {
      if (!ctx || !ctx.year) return null;
      var jan4 = Date.UTC(ctx.year, 0, 4), wd = (new Date(jan4).getUTCDay() + 6) % 7, mon = new Date(jan4 - wd * 864e5 + (+m[1] - 1) * 7 * 864e5);
      return pt(mon.getUTCFullYear(), mon.getUTCMonth(), mon.getUTCDate(), 0, 0, 'week');
    }
    var tm = s.match(RX_TIME), dm = s.match(RX_DMY);
    if (dm) {
      var mo3 = monIdx(dm[2]); if (mo3 < 0) return null;
      var y = dm[3] ? +dm[3] : nearYear(mo3, +dm[1]);
      return tm ? pt(y, mo3, +dm[1], +tm[1], +(tm[2] || tm[3] || 0), 'sub') : pt(y, mo3, +dm[1], 0, 0, 'day');
    }
    if (tm && /^\s*\d{1,2}(:\d{2}|\s?h(\d{2})?)\s*$/i.test(s) && ctx && ctx.day) { var D = ctx.day; return pt(D.y, D.m, D.d, +tm[1], +(tm[2] || tm[3] || 0), 'sub'); }
    return null;
  }
  var hasVal = function (v) { return v != null && !(typeof v === 'number' && isNaN(v)) && !(typeof v === 'object' && !Array.isArray(v) && (v.y == null || (typeof v.y === 'number' && isNaN(v.y)))); };
  // the chart's latest point
  function latestPoint(ch, opt, card) {
    var data = (ch.config && ch.config.data) || ch.data || {}, L = data.labels || [], DS = data.datasets || [];
    var shown = [];
    DS.forEach(function (d, i) {
      if (!d || d.pkFresh === false) return;
      var vis = typeof ch.isDatasetVisible === 'function' ? ch.isDatasetVisible(i) : !d.hidden;
      if (vis && !(typeof d.label === 'string' && d.label.charAt(0) === '_')) shown.push(d);
    });
    if (!shown.length) return null;
    // year against year: the dataset of the most recent year, its labels read in that year
    var yr = 0;
    shown.forEach(function (d) { var m = typeof d.label === 'string' && d.label.match(/(?:^|[^\d–-])((?:19|20)\d{2})(?![\d–-])/); if (m && +m[1] > yr) yr = +m[1]; });
    var ctx = {};
    if (yr) {
      var probe = L.length ? parseX(L[L.length - 1], {}) : null;
      if (!probe) { ctx.year = yr; shown = shown.filter(function (d) { var m = typeof d.label === 'string' && d.label.match(/(?:^|[^\d–-])((?:19|20)\d{2})(?![\d–-])/); return m && +m[1] === yr; }); }
    }
    if (opt && opt.day) { var od = dayInText(String(opt.day)); if (od) ctx.day = od; }
    if (!ctx.day && card) {
      var tt = card.querySelector('.table-title, .pkd-title, .chart-title'), sb = card.querySelector('.fuel-card-sub, .pkd-sub');
      ctx.day = dayInText(tt && tt.textContent) || dayInText(sb && sb.textContent) || null;
      // else the day chosen for the section (its date field) or written in its title
      var sec = !ctx.day && ch.canvas && ch.canvas.closest('.hist-section');
      if (sec) {
        var di = Array.prototype.find.call(sec.querySelectorAll('input[type="date"]'), function (i) { return i.value; }), st = sec.querySelector('.hist-section-title');
        ctx.day = (di && dayInText(di.value)) || dayInText(st && st.textContent) || null;
      }
    }
    var best = null;
    shown.forEach(function (d) {
      var arr = Array.isArray(d.data) ? d.data : [];
      var xy = arr.length && arr.some(function (p) { return p && typeof p === 'object' && !Array.isArray(p) && 'x' in p; });
      if (xy) {
        arr.forEach(function (p) { if (p && hasVal(p)) { var q = typeof p.x === 'number' && p.x < 1e11 ? parseX(L[p.x], ctx) : parseX(p.x, ctx); if (q && (!best || q.ord > best.ord)) best = q; } });
        return;
      }
      for (var i = Math.min(arr.length, L.length) - 1; i >= 0; i--) {
        if (!hasVal(arr[i])) continue;
        var q = parseX(L[i], ctx);
        // a day-of-year axis of a year-against-year chart (365 or 366 labels named by month)
        if (ctx.year && L.length >= 365 && L.length <= 366 && (!q || q.g === 'month')) { var t = new Date(Date.UTC(ctx.year, 0, 1 + i)); q = pt(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate(), 0, 0, 'day'); }
        if (q && (!best || q.ord > best.ord)) best = q;
        break;
      }
    });
    if (best && best.g === 'day') {   // trading days only: no Saturday or Sunday among the last labels
      var tail = L.slice(-15).map(function (l) { return parseX(l, ctx); }).filter(Boolean);
      best.weekdays = tail.length >= 5 && tail.every(function (p) { var w = new Date(p.ord).getUTCDay(); return w !== 0 && w !== 6; });
    }
    return best;
  }
  // late on the usual rhythm? → { late, why }
  function lateness(p, rh, now, hours) {
    var H = 3600e3, D = 24 * H, age = now.ord - p.ord;
    var tom = new Date(Date.UTC(now.y, now.m, now.d + 1)), tomKey = tom.toISOString().slice(0, 10), todayKey = dayKey(now);
    if (rh === 'none') return null;
    if (rh === 'da') {
      var after = now.h * 60 + now.mi >= 14 * 60 + 30, need = after ? tomKey : todayKey;
      return dayKey(p) < need && age < 7 * D ? (after ? 'da1' : 'da0') : null;
    }
    if (age < 0) return null;
    if (rh === 'sub') return age > (hours || 20) * H && age < 7 * D ? 'sub' : null;
    if (rh === 'day') {
      var n = 0;
      for (var t = p.ord + D; t <= now.ord && n < 60; t += D) { var w = new Date(t).getUTCDay(); if (!p.weekdays || (w !== 0 && w !== 6)) n++; }
      return n > 2 && age < 45 * D ? (p.weekdays ? 'tday' : 'day') : null;
    }
    // a week's figure comes out up to ten days after the week (ENTSO-E reservoirs): late past its Monday + 25 days
    if (rh === 'week') return age > 25 * D && age < 120 * D ? 'week' : null;
    if (rh === 'month') { var lag = (now.y * 12 + now.m) - (p.y * 12 + p.m); return lag > 2 && lag <= 14 ? 'month' : null; }
    return null;
  }
  var WHY = {
    da1: ['le day-ahead du lendemain sort vers 13 h et devrait être là à 14 h 30', 'tomorrow’s day-ahead comes out about 1 pm and should be here by 2:30 pm'],
    da0: ['les prix du jour devraient être là depuis la veille', 'today’s prices should be here since yesterday'],
    sub: ['ces données arrivent plusieurs fois par jour', 'this data arrives several times a day'],
    day: ['une valeur par jour, d’habitude à un ou deux jours', 'one value a day, usually one or two days behind'],
    tday: ['une valeur par jour de bourse, d’habitude à un ou deux jours', 'one value a trading day, usually one or two days behind'],
    week: ['une valeur par semaine', 'one value a week'],
    month: ['une valeur par mois, publiée le mois suivant', 'one value a month, published the following month'],
    file: ['le fichier n’a pas été mis à jour depuis ', 'the file has not been updated since '],
  };
  function fmtPoint(p, en, now) {
    var M = en ? MON_EN : MON_FR, yr = p.y !== now.y ? ' ' + p.y : '';
    if (p.g === 'year') return String(p.y);
    if (p.g === 'month') return M[p.m] + ' ' + p.y;
    var d = p.d + ' ' + M[p.m] + yr;
    if (p.g === 'week') return (en ? 'week of ' : 'sem. du ') + d;
    if (p.g === 'sub') return d + ' ' + String(p.h).padStart(2, '0') + ':' + String(p.mi).padStart(2, '0');
    return d;
  }
  // the reader chose this day in a date field of the page (a past day is then not « late »)
  function chosenDay(card, p) {
    var pg = (card && card.closest('.page')) || document;
    var k = dayKey(p), k1 = new Date(p.ord - 864e5).toISOString().slice(0, 10);
    return Array.prototype.some.call(pg.querySelectorAll('input[type="date"]'), function (i) { return i.value && (i.value === k || i.value === k1); });
  }
  // the card a chart belongs to; a chart drawn straight in a page section (no card) uses the box around its canvas, and its
  // line goes under that box. Not on Home (its tiles carry their dates), the full-size view or the reader's dashboards.
  function cardOf(c) {
    var card = c.closest('.chart-container, .fuel-card, .pkb-da-chart');
    if (card) return card;
    var box = c.parentElement;
    if (!box || box === document.body || !box.parentElement || !c.closest('.page') || c.closest('.pkh, .pkh-rub, #pk-tw, .pkd-item, .grid-stack-item')) return null;
    // a box laid out in a grid or a row: a line after it would take a cell of its own
    var ps = getComputedStyle(box.parentElement);
    if (/grid/.test(ps.display) || (/flex/.test(ps.display) && !/column/.test(ps.flexDirection))) return null;
    box._pkFreshWrap = 1;
    return box;
  }
  function freshCheck(ch, opt) {
    var c = ch.canvas;
    if (!c || !c.isConnected) return;
    var card = cardOf(c);
    if (!card) return;
    var off = opt === false || (opt && opt.off) || c.closest('[data-pk-fresh="off"]') || NO_FRESH_ROUTE.test(location.hash || '');
    var st = card._pkFresh || (card._pkFresh = {});
    var key = c.id || (c._pkFid || (c._pkFid = 'c' + Math.random().toString(36).slice(2)));
    if (off) { delete st[key]; return paintFresh(card); }
    var now = parisParts(new Date()); now = pt(now.y, now.m, now.d, now.h, now.mi, 'sub');
    var p = latestPoint(ch, opt, card), r = null;
    if (p) {
      var tomEnd = Date.UTC(now.y, now.m, now.d + 2);
      if (p.ord >= tomEnd || (p.ord > now.ord && p.g !== 'sub' && p.g !== 'day')) p = null;   // forecasts, products to deliver: no time of data
    }
    var file = opt && opt.file, F = file && FILES[file], fileLate = null;
    if (F && FILE_MAX[file]) {
      var us = String(F.updated), u = new Date(/Z$|[+-]\d{2}:?\d{2}$/.test(us) || us.length <= 10 ? us : us + 'Z');
      if (!isNaN(u)) { var up = fromDate(u, 'sub'); if (F.error || Date.now() - u.getTime() > FILE_MAX[file] * 3600e3) fileLate = up; if (!p) p = Object.assign(up, { upd: 1 }); }
    }
    if (p) {
      var rh = (opt && opt.rhythm) || (p.upd ? 'none' : p.g);
      var why = p.upd ? null : lateness(p, rh, now, opt && opt.hours);
      if (why && chosenDay(card, p)) why = null;
      if (fileLate) why = 'file';
      r = { p: p, why: why, future: p.ord > now.ord, fileAt: fileLate, now: now };
    }
    if (r) st[key] = r; else delete st[key];
    paintFresh(card);
  }
  function paintFresh(card) {
    var st = card._pkFresh || {}, best = null;
    Object.keys(st).forEach(function (k) { var r = st[k]; if (!best || r.p.ord > best.p.ord || (r.why && !best.why && r.p.ord === best.p.ord)) best = r; });
    if (best) Object.keys(st).forEach(function (k) { if (st[k].why === 'file') best = st[k]; });
    var el = card._pkFreshEl && card._pkFreshEl.isConnected ? card._pkFreshEl : card.querySelector('.pk-fresh');
    if (!best) { if (el) (el.parentElement && el.parentElement.className === 'pk-fresh-line' ? el.parentElement : el).remove(); return; }
    var en = !!(window.PKI18n && PKI18n.lang === 'en'), T = function (f, e) { return en ? e : f; };
    if (!el || !el.isConnected) {
      el = document.createElement('span'); el.className = 'pk-fresh'; el.setAttribute('translate', 'no');
      var badge = card._pkFreshWrap ? null : card.querySelector('.source-badge');
      if (badge) badge.appendChild(el);
      else {   // no source badge: one short line under the chart
        var line = document.createElement('div'); line.className = 'pk-fresh-line'; line.appendChild(el);
        var cv = card.querySelector('canvas'), wrap = card._pkFreshWrap ? card : cv && cv.parentElement !== card ? cv.parentElement : cv;
        if (wrap && wrap.parentElement) wrap.insertAdjacentElement('afterend', line); else card.appendChild(line);
      }
      card._pkFreshEl = el;
    }
    var p = best.p, when = fmtPoint(p, en, best.now);
    var txt = p.upd ? T('mis à jour le ', 'updated ') + when : p.g !== 'day' && p.g !== 'sub' ? T('dernières données : ', 'latest data: ') + when
      : (best.future ? T('données jusqu’au ', 'data up to ') : T('données au ', 'data as of ')) + when;
    el.textContent = (best.why ? '⚠ ' : '') + txt;
    el.classList.toggle('pk-fresh-late', !!best.why);
    var w = best.why && WHY[best.why];
    el.title = best.why === 'file' ? T(WHY.file[0], WHY.file[1]) + fmtPoint(best.fileAt, en, best.now) + T(' (heure de Paris), au-delà de son rythme habituel. Voir État des données.', ' (Paris time), beyond its usual rhythm. See Data status.')
      : w ? T('En retard sur son rythme habituel : ', 'Late on its usual rhythm: ') + T(w[0], w[1]) + T('. Voir État des données.', '. See Data status.')
      : p.upd ? T('Dernière mise à jour du fichier de données, heure de Paris', 'Latest update of the data file, Paris time')
      : T('Dernier point du graphique, heure de Paris', 'Latest point of the chart, Paris time');
    el.dataset.pkFresh = best.why ? 'late' : 'ok';
  }

  // ── Chart.js defaults (STYLEGUIDE § 3): Chart.defaults now reach every chart
  // (the duplicate bundle that used to override them is gone, see libs.js).
  if (window.Chart && Chart.defaults) {
    var D = Chart.defaults;
    D.font.family = "'JetBrains Mono', monospace";   // ticks and legends (Helvetica/Arial before)
    D.font.size = 10;
    D.color = PK_PAL.ink.text3;
    D.borderColor = PK_PAL.grid;
    D.elements.line.tension = 0;          // straight lines between points (owner's rule)
    D.elements.line.borderWidth = 1.5;
    D.elements.point.radius = 0;
    D.elements.point.hoverRadius = 3;
    D.plugins.legend.position = 'bottom';
    D.plugins.legend.labels.boxWidth = 10;
    D.plugins.legend.labels.boxHeight = 10;
    D.plugins.legend.labels.color = PK_PAL.ink.text2;
    try { D.scale.grid.color = PK_PAL.grid; D.scale.grid.drawTicks = false; D.scale.ticks.color = PK_PAL.ink.text3; } catch (_) {}
    // the floating tooltip that round charts and horizontal bars keep: dressed like the hover readout (js/libs.js)
    if (_pkBeta) try {
      var TT = D.plugins.tooltip, mono = "'JetBrains Mono', monospace";
      TT.backgroundColor = 'rgba(10,14,22,.96)'; TT.borderColor = 'rgba(184,201,217,.18)'; TT.borderWidth = 1;
      TT.cornerRadius = 4; TT.padding = 9; TT.caretSize = 0; TT.boxWidth = 8; TT.boxHeight = 8; TT.boxPadding = 7;
      TT.titleFont = { family: mono, size: 11, weight: '600' }; TT.titleColor = PK_PAL.ink.text2; TT.titleMarginBottom = 6;
      TT.bodyFont = { family: mono, size: 11 }; TT.bodyColor = '#FFFFFF';
    } catch (_) {}
    // the time of each chart's latest point, next to its source (see « When is this chart's data from? » above)
    Chart.register({
      id: 'pkFresh',
      defaults: {},
      afterUpdate: function (chart, args, opts) { try { freshCheck(chart, opts); } catch (_) {} },
      afterDestroy: function (chart) {
        try { var c = chart.canvas, card = c && c.closest && cardOf(c); if (card && card._pkFresh) { delete card._pkFresh[c.id || c._pkFid]; paintFresh(card); } } catch (_) {}
      },
    });
    Chart.register({
      id: 'pkPalette',
      beforeUpdate: function (chart) {
        applyPalette(chart);
        applyPriceSteps(chart);
        unify(chart);
        // guard for the "no smoothing" rule, whatever a chart asked for
        ((chart.config.data && chart.config.data.datasets) || []).forEach(function (d) { if (d && d.tension) d.tension = 0; if (d && d.cubicInterpolationMode === 'monotone') d.cubicInterpolationMode = 'default'; });
        // 10 px floor for text drawn on the canvas (STYLEGUIDE § 5: nothing under 10 px)
        var o = chart.config.options || {};
        var floor = function (f) { if (f && typeof f === 'object' && typeof f.size === 'number' && f.size < 10) f.size = 10; };
        Object.keys(o.scales || {}).forEach(function (k) { var s = o.scales[k] || {}; if (s.ticks) floor(s.ticks.font); if (s.title) floor(s.title.font); });
        if (o.plugins && o.plugins.legend && o.plugins.legend.labels) floor(o.plugins.legend.labels.font);
      },
    });
  }

  // CSS custom properties, so HTML legends and KPI chips use the same values
  try {
    var st = document.documentElement.style;
    Object.keys(PK_PAL.fuel).forEach(function (k) { st.setProperty('--fuel-' + k, PK_PAL.fuel[k]); });
    Object.keys(PK_PAL.zone).forEach(function (k) { st.setProperty('--zone-' + k, PK_PAL.zone[k]); });
    st.setProperty('--price-up', PK_PAL.price.up); st.setProperty('--price-down', PK_PAL.price.down);
  } catch (_) {}

  window.PK_PAL = PK_PAL;
  window.pkFuelColor = pkFuelColor;
  window.pkZoneColor = pkZoneColor;
  window.pkAlpha = pkAlpha;
  window.pkApplyPalette = applyPalette;
  window.pkApplyPriceSteps = applyPriceSteps;
  window.pkUnifyChart = unify;
  window.PK_CHART_STYLE = UNIFY;
  window.pkFuelKey = fuelKey;
  window.pkZoneKey = zoneKey;
  window.PK_FRESH = { files: FILES, fileMax: FILE_MAX, parse: parseX, latest: latestPoint, lateness: lateness, check: freshCheck };
})();

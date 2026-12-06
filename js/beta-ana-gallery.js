// ════════════════════════════════════════════════════════════════════
// BETA · MOCKUPS of the Analysis section (owner, 6 Dec. 2026: « Analyse est un ensemble d'outils et d'infographies,
// les cartes à chiffres ne lui vont pas »). Loaded by js/beta.js only with ?ana=a or ?ana=b, before js/beta-shell.js,
// whose menu it reshapes (PKBeta.iaHook). Without the parameter nothing changes.
//   ?ana=a « Fusion + galerie »: Analysis and Tools are one section, « Analyses & outils », in three groups
//          (Understand, Compare & explore, Calculate); its entry page is a gallery of the same groups.
//   ?ana=b « Galerie sans fusion »: the sections stay apart; the Analysis entry page and a new Tools entry page
//          are galleries.
// A tile: a light preview drawn from small data files the pages already read (no page is loaded), the page's name,
// the question it answers and « Open ». No figure, no change. Every address opens the same page as before.
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  if (!window.PKBeta || !PKBeta.on) return;
  const m = /[?&]ana=([ab])(?:&|$)/.exec(location.search); if (!m) return;
  const MODE = m[1];
  PKBeta.ana = MODE;
  const EN = !!(window.PKI18n && PKI18n.lang === 'en');
  const T = (fr, en) => (EN ? en : fr);
  const LOC = EN ? 'en-GB' : 'fr-FR';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ok = v => v != null && v !== '' && isFinite(v);

  // ── the tiles: route, name, the question the page answers, preview ──
  const TILE = {
    'markets/drivers': { fr: 'Ce qui fait le prix', en: 'What drives the price', qfr: 'Pourquoi le prix a-t-il bougé cette semaine ?', qen: 'Why did the price move this week?', pv: 'drivers' },
    'intel/analysis': { fr: 'Analyse de marché', en: 'Market analysis', qfr: 'Que s’est-il passé sur le marché, et quand ?', qen: 'What happened in the market, and when?', pv: 'analysis' },
    'system/replay': { fr: 'Rejouer une journée', en: 'Replay a day', qfr: 'Comment une journée s’est-elle déroulée, heure par heure ?', qen: 'How did a day unfold, hour by hour?', pv: 'replay' },
    'tools/compare': { fr: 'Comparateur', en: 'Comparator', qfr: 'Deux séries du site évoluent-elles ensemble ?', qen: 'Do two of the site’s series move together?', pv: 'compare' },
    'infographics': { fr: 'Spirale des prix', en: 'Price spiral', qfr: 'Comment les prix ont-ils changé depuis 2019 ?', qen: 'How have prices changed since 2019?', pv: 'spiral' },
    'tools/ppa': { fr: 'Pricer PPA', en: 'PPA pricer', qfr: 'Combien vaut un PPA solaire ou éolien aujourd’hui ?', qen: 'What is a solar or wind PPA worth today?', pv: 'ppa' },
    'tools/boa': { fr: 'Pricer BOA', en: 'BOA pricer', qfr: 'Combien vaut ma batterie sous contrat d’optimisation ?', qen: 'What is my battery worth under an optimisation agreement?', pv: 'boa' },
    'tools/forecast': { fr: 'Prévision de production', en: 'Production forecast', qfr: 'Combien mon site va-t-il produire, et à quel point s’y fier ?', qen: 'How much will my site produce, and how far can I trust it?', pv: 'forecast' },
    'tools/carbon': { fr: 'Empreinte carbone', en: 'Carbon footprint', qfr: 'Quelle est l’empreinte carbone de ma consommation ?', qen: 'What is the carbon footprint of my consumption?', pv: 'carbon' },
    'tools/converter': { fr: 'Convertisseur', en: 'Converter', qfr: 'Combien font 1 MWh en GJ, ou 1 €/MWh en c€/kWh ?', qen: 'How much is 1 MWh in GJ, or 1 €/MWh in c€/kWh?', pv: 'converter' },
  };
  const GRP = {
    understand: { fr: 'Comprendre', en: 'Understand', dfr: 'Ce qui s’est passé et pourquoi', den: 'What happened and why', r: ['markets/drivers', 'intel/analysis', 'system/replay'] },
    explore: { fr: 'Comparer et explorer', en: 'Compare & explore', dfr: 'Les séries du site, côte à côte ou dans le temps long', den: 'The site’s series, side by side or over the long run', r: ['tools/compare', 'infographics'] },
    calc: { fr: 'Calculer', en: 'Calculate', dfr: 'Pour son propre actif ou sa propre consommation', den: 'For your own asset or consumption', r: ['tools/ppa', 'tools/boa', 'tools/forecast', 'tools/carbon', 'tools/converter'] },
  };

  // ── the menu (js/beta-shell.js calls this before it draws the rail) ──
  PKBeta.iaHook = (IA, h) => {
    const ai = IA.findIndex(s => s.id === 'analysis'), ti = IA.findIndex(s => s.id === 'tools');
    if (ai < 0 || ti < 0) return;
    const A = IA[ai], O = IA[ti], all = A.items.concat(O.items), pg = r => all.find(p => p.r === r);
    const ov = pg('analysis/overview');
    if (MODE === 'a') {
      Object.assign(A, { fr: 'Analyses & outils', en: 'Analysis & tools', lfr: 'Analyses & outils', len: 'Analysis & tools',
        dfr: 'Comprendre ce qui s’est passé, comparer les séries, calculer pour son propre actif.', den: 'Understand what happened, compare series, compute for your own asset.' });
      if (ov) Object.assign(ov, { dfr: 'Les analyses et les outils du site, rangés par usage : chaque tuile dit la question à laquelle sa page répond.',
        den: 'The site’s analyses and tools, arranged by use: each tile says the question its page answers.' });
      A.items = [ov].concat(Object.values(GRP).map(g => h.G(g.fr, g.en, g.r.map(pg).filter(Boolean)))).filter(Boolean);
      IA.splice(ti, 1);
    } else {
      if (ov) Object.assign(ov, { dfr: 'Les pages d’analyse, rangées par usage : chaque tuile dit la question à laquelle sa page répond.',
        den: 'The analysis pages, arranged by use: each tile says the question its page answers.' });
      O.items.unshift(h.P('tools/overview', 'Vue d’ensemble', 'Overview', 'dash', 'Les outils de calcul du site : chaque tuile dit la question à laquelle l’outil répond.',
        'The site’s calculation tools: each tile says the question the tool answers.'));
      h.ROOT['tools/overview'] = 'pkb-tools';
    }
  };

  // ── data: small files the pages already read, fetched once, only when a gallery is opened ──
  const once = {};
  const get = u => once[u] || (once[u] = fetch(u, { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null));
  const day = (off = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() + off * 864e5));
  // yesterday's whole delivery day (France), or the day before when yesterday's file is missing
  let ydP = null;
  const yday = () => ydP || (ydP = (async () => { for (const o of [-1, -2]) { const d = day(o), f = await get('data/history/daily/' + d + '.json'), z = f && f.zones && f.zones.FR; if (z && z.hourly && z.hourly.length) return { d, z }; } return null; })());
  const month30 = async () => { const d0 = day(-1), k = [d0.slice(0, 7), new Date(Date.UTC(+d0.slice(0, 4), +d0.slice(5, 7) - 2, 15)).toISOString().slice(0, 7)];
    const fs = await Promise.all(k.map(x => get('data/history/monthly/' + x + '.json')));
    return [].concat(...fs.map(f => (f && f.zones && f.zones.FR) || [])).filter(x => x.d <= d0 && ok(x.avg)).sort((a, b) => (a.d < b.d ? -1 : 1)).slice(-30); };

  // ── drawing: one SVG 300 × 88, lines drawn at a constant width whatever the tile's width ──
  const W = 300, H = 88, PAD = 6;
  const scale = (vals, lo, hi) => { const v = vals.filter(ok); let a = lo != null ? lo : Math.min(...v), b = hi != null ? hi : Math.max(...v); if (!(b > a)) { a -= 1; b += 1; }
    return y => H - PAD - (y - a) / (b - a) * (H - 2 * PAD); };
  const X = (i, n) => PAD + i / Math.max(1, n - 1) * (W - 2 * PAD);
  const box = inner => '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' + inner + '</svg>';
  const st = (c, w, extra) => 'fill="none" vector-effect="non-scaling-stroke" style="stroke:' + c + ';stroke-width:' + (w || 1.6) + 'px' + (extra || '') + '"';
  // straight lines between points (one point per day, physical quantities)
  const lineD = (vals, sy) => vals.map((v, i) => (ok(v) ? (i && ok(vals[i - 1]) ? 'L' : 'M') + X(i, vals.length).toFixed(1) + ' ' + sy(v).toFixed(1) : '')).join('');
  // a price held over its whole step (CLAUDE.md, prices in steps)
  const stepD = (vals, sy) => { const n = vals.length, sx = i => PAD + i / n * (W - 2 * PAD); let d = '';
    vals.forEach((v, i) => { if (!ok(v)) return; d += (d && ok(vals[i - 1]) ? 'V' + sy(v).toFixed(1) : 'M' + sx(i).toFixed(1) + ' ' + sy(v).toFixed(1)) + 'H' + sx(i + 1).toFixed(1); }); return d; };
  const areaD = (vals, sy) => { const n = vals.length; return 'M' + X(0, n) + ' ' + (H - PAD) + vals.map((v, i) => 'L' + X(i, n).toFixed(1) + ' ' + sy(ok(v) ? v : 0).toFixed(1)).join('') + 'L' + X(n - 1, n) + ' ' + (H - PAD) + 'Z'; };
  const UP = 'var(--price-up, #ED6965)', DN = 'var(--price-down, #14D3A9)', ACC = 'var(--cat-power, #14D3A9)', MUTE = 'var(--text3, #7A93AB)', GRID = 'var(--border, #1e2d3d)';
  const base = '<line x1="' + PAD + '" x2="' + (W - PAD) + '" y1="' + (H - PAD) + '" y2="' + (H - PAD) + '" ' + st(GRID, 1) + '/>';
  const legend = items => '<div class="pkg-leg">' + items.map(([c, t, dash]) => '<span><i style="' + (dash ? 'border-top:2px dashed ' + c : 'background:' + c) + '"></i>' + esc(t) + '</span>').join('') + '</div>';

  const PV = {
    // the week's spot move, fundamental by fundamental: a waterfall from last week's price to this week's
    async drivers() {
      const fr = await get('data/drivers/frames.json'), w = fr && fr.spot && fr.spot.w, wl = w && w[w.length - 1];
      if (!wl || !ok(wl.p) || !ok(wl.r) || !wl.c) return '';
      const parts = ['ttf', 'eua', 'coal', 'wind', 'sol', 'load', 'nuc', 'de'].filter(k => ok(wl.c[k])).map(k => wl.c[k]);
      const rest = wl.p - wl.r - parts.reduce((s, x) => s + x, 0); if (Math.abs(rest) > 0.5) parts.push(rest);
      let run = wl.r; const bars = [[0, wl.r, 'tot']];
      parts.forEach(c => { bars.push([run, run + c, c > 0 ? 'up' : 'dn']); run += c; });
      bars.push([0, wl.p, 'tot']);
      const tops = bars.map(b => Math.max(b[0], b[1])), lows = bars.filter(b => b[2] !== 'tot').map(b => Math.min(b[0], b[1])).concat([wl.r, wl.p]);
      const lo = Math.min(...lows) - (Math.max(...tops) - Math.min(...lows)) * 0.35, sy = scale(tops, lo, Math.max(...tops));
      const n = bars.length, bw = (W - 2 * PAD) / n;
      return box(base + bars.map((b, i) => { const y0 = sy(Math.max(b[0] || lo, b[1])), y1 = sy(b[2] === 'tot' ? lo : Math.min(b[0], b[1]));
        return '<rect x="' + (PAD + i * bw + bw * 0.18).toFixed(1) + '" width="' + (bw * 0.64).toFixed(1) + '" y="' + y0.toFixed(1) + '" height="' + Math.max(1.5, y1 - y0).toFixed(1) + '" rx="1.5" style="fill:' + (b[2] === 'tot' ? MUTE : b[2] === 'up' ? UP : DN) + '"/>'; }).join(''));
    },
    // the last 30 days of the French spot, the dearest and cheapest days marked: the moments the page explains
    async analysis() {
      const days = await month30(); if (days.length < 2) return '';
      const v = days.map(x => x.avg), sy = scale(v), iMax = v.indexOf(Math.max(...v)), iMin = v.indexOf(Math.min(...v));
      // the dots are drawn over the stretched chart, so that they stay round
      const dot = (i, c) => '<i class="pkg-dot" style="left:' + (X(i, v.length) / W * 100).toFixed(2) + '%;top:' + (sy(v[i]) / H * 100).toFixed(2) + '%;background:' + c + '"></i>';
      return box(base + '<path d="' + lineD(v, sy) + '" ' + st(ACC, 1.8) + '/>') + dot(iMax, UP) + dot(iMin, DN);
    },
    // yesterday's French price, quarter-hour by quarter-hour, with the play head of the replay
    async replay() {
      const y = await yday(); if (!y) return '';
      const v = y.z.hourly, sy = scale(v), px = PAD + 0.62 * (W - 2 * PAD);
      return box(base + '<path d="' + stepD(v, sy) + '" ' + st(ACC, 1.6) + '/><line x1="' + px + '" x2="' + px + '" y1="' + PAD + '" y2="' + (H - PAD) + '" ' + st(MUTE, 1, ';stroke-dasharray:3 3') + '/>') +
        '<span class="pkg-play" aria-hidden="true"><svg viewBox="0 0 24 24" width="12" height="12"><polygon points="7 4 20 12 7 20" style="fill:currentColor"/></svg></span>';
    },
    // the French spot and TTF gas, week by week over 26 weeks, each on its own scale
    async compare() {
      const fr = await get('data/drivers/frames.json'), w = ((fr && fr.spot && fr.spot.w) || []).slice(-26);
      const a = w.map(x => x.p), b = w.map(x => x.x && x.x.ttf); if (a.filter(ok).length < 2 || b.filter(ok).length < 2) return '';
      return legend([[ACC, T('spot France', 'France spot')], ['var(--cat-gas, #C4A57B)', T('gaz TTF', 'TTF gas')]]) +
        box(base + '<path d="' + lineD(b, scale(b)) + '" ' + st('var(--cat-gas, #C4A57B)', 1.6) + '/><path d="' + lineD(a, scale(a)) + '" ' + st(ACC, 1.8) + '/>');
    },
    // every month since 2019 on a 12-month clock: the further from the centre, the dearer
    async spiral() {
      const b = await get('data/history/bilan.json'), M = b && b.months; if (!M) return '';
      const pts = [];
      Object.keys(M).filter(y => +y >= 2019).sort().forEach(y => Object.keys(M[y]).sort().forEach(mm => { const v = M[y][mm] && M[y][mm].spot; if (ok(v)) pts.push([+y, +String(mm).slice(-2), v]); }));
      if (pts.length < 12) return '';
      const S = 88, c = S / 2, mx = Math.max(...pts.map(p => p[2])), y0 = pts[0][0], ny = pts[pts.length - 1][0] - y0 + 1;
      const xy = p => { const a = (p[1] - 1) / 12 * 2 * Math.PI - Math.PI / 2, r = 5 + Math.max(0, p[2]) / mx * (c - 8); return [c + r * Math.cos(a), c + r * Math.sin(a)]; };
      let segs = '';
      for (let i = 1; i < pts.length; i++) { const [x0, y0p] = xy(pts[i - 1]), [x1, y1] = xy(pts[i]), age = (pts[i][0] - y0 + 1) / ny;
        segs += '<line x1="' + x0.toFixed(1) + '" y1="' + y0p.toFixed(1) + '" x2="' + x1.toFixed(1) + '" y2="' + y1.toFixed(1) + '" style="stroke:' + ACC + ';stroke-width:1.4px;opacity:' + (0.2 + 0.8 * age).toFixed(2) + '"/>'; }
      const [lx, ly] = xy(pts[pts.length - 1]);
      const ring = [0.33, 0.66, 1].map(f => '<circle cx="' + c + '" cy="' + c + '" r="' + (5 + f * (c - 8)).toFixed(1) + '" fill="none" style="stroke:' + GRID + ';stroke-width:1px"/>').join('');
      return '<svg class="pkg-sq" viewBox="0 0 ' + S + ' ' + S + '" aria-hidden="true">' + ring + segs + '<circle cx="' + lx.toFixed(1) + '" cy="' + ly.toFixed(1) + '" r="2.8" style="fill:' + UP + '"/></svg>';
    },
    // yesterday's price in steps and the French solar output under it: what a solar PPA is paid
    async ppa() {
      const y = await yday(); if (!y) return '';
      const p = y.z.hourly, s = y.z.solar || [], sMax = Math.max(0, ...s.filter(ok));
      return legend([[ACC, T('prix', 'price')], ['var(--gen-solar, #FBBF24)', T('solaire', 'solar')]]) +
        box(base + (sMax > 0 ? '<path d="' + areaD(s, scale(s, 0, sMax * 1.05)) + '" style="fill:var(--gen-solar, #FBBF24);opacity:.32"/>' : '') + '<path d="' + stepD(p, scale(p)) + '" ' + st(ACC, 1.6) + '/>');
    },
    // yesterday's price in steps: the cheapest two hours to charge, the dearest two to discharge
    async boa() {
      const y = await yday(); if (!y) return '';
      const p = y.z.hourly, n = p.length, k = Math.max(1, Math.round(n / 12)), sx = i => PAD + i / n * (W - 2 * PAD);
      let lo = -1, hi = -1, lv = Infinity, hv = -Infinity;
      for (let i = 0; i + k <= n; i++) { const a = p.slice(i, i + k); if (!a.every(ok)) continue; const m = a.reduce((s, x) => s + x, 0) / k; if (m < lv) { lv = m; lo = i; } if (m > hv) { hv = m; hi = i; } }
      const band = (i, c) => i < 0 ? '' : '<rect x="' + sx(i).toFixed(1) + '" width="' + (sx(i + k) - sx(i)).toFixed(1) + '" y="' + PAD + '" height="' + (H - 2 * PAD) + '" style="fill:' + c + ';opacity:.22"/>';
      return legend([[DN, T('charge', 'charge')], [UP, T('décharge', 'discharge')]]) +
        box(base + band(lo, DN) + band(hi, UP) + '<path d="' + stepD(p, scale(p)) + '" ' + st(ACC, 1.6) + '/>');
    },
    // yesterday's French solar: the grid operator's day-ahead forecast (dashed) against the actual output
    async forecast() {
      const [y, f] = await Promise.all([yday(), get('data/forecast.json')]); if (!y) return '';
      const a = y.z.solar || [], fd = f && f.zones && f.zones.FR && f.zones.FR.days && f.zones.FR.days[y.d], fc = (fd && fd.solar) || [];
      const mx = Math.max(0, ...a.filter(ok), ...fc.filter(ok)); if (!(mx > 0)) return '';
      const sy = scale([0, mx], 0, mx * 1.05);
      return legend([['var(--gen-solar, #FBBF24)', T('réalisé', 'actual')]].concat(fc.length ? [[MUTE, T('prévision', 'forecast'), 1]] : [])) +
        box(base + (fc.length ? '<path d="' + lineD(fc, sy) + '" ' + st(MUTE, 1.6, ';stroke-dasharray:4 3') + '/>' : '') + '<path d="' + lineD(a, sy) + '" ' + st('var(--gen-solar, #FBBF24)', 1.8) + '/>');
    },
    // yesterday's French demand, and the generation mix that served it (what a kWh emitted)
    async carbon() {
      const y = await yday(); if (!y) return '';
      const l = y.z.load || [], gm = y.z.genmix || {}; if (l.filter(ok).length < 2) return '';
      const F = ['nuclear', 'hydro', 'wind', 'solar', 'biomass', 'fossil'], tot = F.reduce((s, k) => s + (ok(gm[k]) ? gm[k] : 0), 0);
      const lv = l.filter(ok), sy = scale(l, Math.min(...lv) * 0.85, Math.max(...lv));
      const bar = tot > 0 ? '<div class="pkg-mix">' + F.filter(k => ok(gm[k]) && gm[k] > 0).map(k => '<s style="flex:' + (gm[k] / tot).toFixed(4) + ';background:var(--gen-' + k + ')"></s>').join('') + '</div>' : '';
      return '<div class="pkg-pv-col">' + box(base + '<path d="' + areaD(l, sy) + '" style="fill:' + MUTE + ';opacity:.28"/><path d="' + lineD(l, sy) + '" ' + st(MUTE, 1.4) + '/>') + bar + '</div>';
    },
    // the conversions themselves (constants, no data)
    async converter() {
      const nf = v => Number(v).toLocaleString(LOC);
      return '<div class="pkg-conv"><div><b>1 MWh</b><i>=</i><span>' + nf(3.6) + ' GJ</span></div><div><b>1 €/MWh</b><i>=</i><span>' + nf(0.1) + ' c€/kWh</span></div><div><b>1 MW × 1 h</b><i>=</i><span>1 MWh</span></div></div>';
    },
  };
  const SRC = [
    [['markets/drivers'], T('Ce qui fait le prix', 'What drives the price'), T('variation du spot France de la semaine, fondamental par fondamental (calcul PowerKlock, data/drivers/frames.json) : barre grise = semaine précédente puis semaine en cours, rouge = ce qui a fait monter, vert = ce qui a fait baisser.', 'the week’s France spot move, fundamental by fundamental (PowerKlock calculation, data/drivers/frames.json): grey = previous week then this week, red = what pushed it up, green = what pulled it down.')],
    [['intel/analysis'], T('Analyse de marché', 'Market analysis'), T('spot France, moyenne publiée de chaque jour de livraison, 30 jours (ENTSO-E) ; jour le plus cher en rouge, le moins cher en vert.', 'France spot, published average of each delivery day, 30 days (ENTSO-E); dearest day in red, cheapest in green.')],
    [['system/replay', 'tools/ppa', 'tools/boa'], null, T('prix day-ahead France d’hier au pas de quart d’heure (ENTSO-E), production solaire française (ENTSO-E) ; pour la BOA, les deux heures les moins chères (charge) et les plus chères (décharge).', 'yesterday’s France day-ahead price by quarter-hour (ENTSO-E), French solar output (ENTSO-E); for the BOA, the cheapest two hours (charge) and the dearest two (discharge).')],
    [['tools/compare'], T('Comparateur', 'Comparator'), T('spot France et gaz TTF, moyenne par semaine, 26 semaines, chacun sur sa propre échelle (data/drivers/frames.json).', 'France spot and TTF gas, weekly average, 26 weeks, each on its own scale (data/drivers/frames.json).')],
    [['infographics'], T('Spirale des prix', 'Price spiral'), T('spot France moyen de chaque mois depuis 2019 sur une horloge de 12 mois, plus loin du centre = plus cher ; point rouge = dernier mois (bilan PowerKlock, data/history/bilan.json).', 'average France spot of each month since 2019 on a 12-month clock, further from the centre = dearer; red dot = latest month (PowerKlock review, data/history/bilan.json).')],
    [['tools/forecast'], T('Prévision de production', 'Production forecast'), T('solaire France d’hier : prévision day-ahead du gestionnaire de réseau (ENTSO-E via Energy-Charts) en tirets, réalisé en trait plein.', 'yesterday’s French solar: the grid operator’s day-ahead forecast (ENTSO-E via Energy-Charts) dashed, actual solid.')],
    [['tools/carbon'], T('Empreinte carbone', 'Carbon footprint'), T('consommation française d’hier (ENTSO-E) et le mix de production du jour (couleurs de la page Mix de production).', 'yesterday’s French demand (ENTSO-E) and the day’s generation mix (colours of the Generation mix page).')],
  ];

  // ── the gallery ──
  const ICO = {
    'markets/drivers': '<path d="M3 6h5c4 0 4 12 8 12h5"/><path d="M3 18h5c4 0 4-12 8-12h5"/>', 'intel/analysis': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>',
    'system/replay': '<polygon points="6 4 20 12 6 20 6 4"/>', 'tools/compare': '<path d="M3 17 9 11l4 4 8-8"/><path d="M3 7h6M15 17h6"/>', 'infographics': '<path d="M12 12a2 2 0 1 1 2-2 4 4 0 1 1-4-4 6 6 0 1 1-6 6"/>',
    'tools/ppa': '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h2M12 11h2M8 15h2M12 15h2"/>', 'tools/boa': '<rect x="2.5" y="7" width="16.5" height="10" rx="2"/><path d="M22 10.5v3"/><path d="M11.5 9.2 9 12.3h3.6L10 15"/>',
    'tools/forecast': '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4"/>', 'tools/carbon': '<path d="M7 17.5h10a4 4 0 0 0 .6-8A6 6 0 0 0 6 10a3.8 3.8 0 0 0 1 7.5z"/>',
    'tools/converter': '<path d="M7 7h11l-3-3M17 17H6l3 3"/>',
  };
  const ico = r => '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="stroke:var(--cat-power)">' + (ICO[r] || '') + '</svg>';
  const tile = r => { const t = TILE[r];
    return '<a class="pkg-tile" href="#' + r + '" data-route="' + r + '"><div class="pkg-pv" data-pv="' + t.pv + '"></div>' +
      '<div class="pkg-t">' + ico(r) + '<span>' + esc(T(t.fr, t.en)) + '</span></div><p class="pkg-q">' + esc(T(t.qfr, t.qen)) + '</p>' +
      '<span class="pkg-go">' + T('Ouvrir', 'Open') + ' →</span></a>'; };
  const group = (k, head) => { const g = GRP[k];
    return '<section class="pkg-grp">' + (head ? '<div class="pr-home-section-label">' + esc(T(g.fr, g.en)) + '<span class="pkg-grp-d"> · ' + esc(T(g.dfr, g.den)) + '</span></div>' : '') +
      '<div class="pkg-grid">' + g.r.map(tile).join('') + '</div></section>'; };
  const meth = keys => '<details class="pkb-ov3-meth"><summary>' + T('Méthode et sources', 'Method and sources') + '</summary><p class="pkg-meth-p">' +
    T('Chaque aperçu est un croquis sans chiffre, tiré des fichiers de données que la page ouverte lit elle-même ; la page donne les valeurs et sa méthode.',
      'Each preview is a sketch without figures, drawn from the data files the page itself reads; the page gives the values and its method.') + '</p><ul>' +
    SRC.map(s => [s[0].filter(r => keys.includes(r)), s[2]]).filter(s => s[0].length).map(s => '<li><b>' + esc(s[0].map(r => T(TILE[r].fr, TILE[r].en)).join(', ')) + '</b>' + T(' : ', ': ') + esc(s[1]) + '</li>').join('') + '</ul></details>';

  const main = document.querySelector('main.main'); if (!main) return;
  function page(id, groups) {
    const pg = document.createElement('div');
    pg.className = 'page pkb-entry pkg-page'; pg.id = 'page-' + id;
    const keys = [].concat(...groups.map(k => GRP[k].r));
    pg.innerHTML = '<div class="pkg">' + groups.map(k => group(k, groups.length > 1)).join('') + meth(keys) + '</div>';
    main.appendChild(pg);
    let done = false;
    const run = async () => {
      if (done || !pg.classList.contains('active')) return; done = true;
      for (const el of pg.querySelectorAll('[data-pv]')) {
        try { const h = await PV[el.dataset.pv](); el.innerHTML = h || ''; el.classList.toggle('pkg-pv-empty', !h); } catch (e) { console.warn('gallery preview', el.dataset.pv, e); el.classList.add('pkg-pv-empty'); }
      }
    };
    new MutationObserver(run).observe(pg, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('load', () => setTimeout(run, 50));
    setTimeout(run, 300);
  }
  if (MODE === 'a') page('pkb-ana', ['understand', 'explore', 'calc']);
  else { page('pkb-ana', ['understand', 'explore']); page('pkb-tools', ['calc']); }
})();

// ════════════════════════════════════════════════════════════════════
// BETA · the entry page of each section (« Vue d'ensemble »), loaded by js/beta.js only when the beta is on.
// (owner, 5 Dec. 2026) « La vue d'ensemble est comme une page d'accueil qui donne quelques graphs, chiffres et tuiles
// qui amènent aux sections complètes » : a row of key figures (.kpi-card, each with its comparison, coloured by
// js/kpi-tone.js), one tile per page of the section (what it holds, one live figure, a click opens it), then one or two
// key charts of the site (the dashboard widgets of js/widgets.js) with their source line. The full charts stay on their
// pages, never repeated here. Every figure comes from the data files the pages already read.
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  if (!window.PKBeta || !PKBeta.on) return;
  const main = document.querySelector('main.main'); if (!main) return;
  const EN = !!(window.PKI18n && PKI18n.lang === 'en');
  const T = (fr, en) => (EN ? en : fr);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const nf = (v, d = 1) => (v == null || isNaN(v)) ? '–' : Number(v).toLocaleString(EN ? 'en-GB' : 'fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const sg = (v, d = 1) => v == null || isNaN(v) ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v), d);
  const get = u => fetch(u, { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
  const getText = u => fetch(u, { cache: 'no-cache' }).then(r => (r.ok ? r.text() : '')).catch(() => '');
  const dm = iso => iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '';
  const today = (off = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() + off * 864e5));
  const MON = EN ? ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
    : ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const MS = EN ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] : ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  // a price change: rising in red, falling in green (STYLEGUIDE); other changes stay neutral
  const chP = x => (x == null || isNaN(x) || Math.abs(x) < 0.005) ? '' : (x > 0 ? '<span class="pkb-up">▲ +' + nf(x, 2) + ' %</span>' : '<span class="pkb-dn">▼ −' + nf(-x, 2) + ' %</span>');
  const UI = () => PKBeta.ui || {};
  // days without a value are left out: straight lines between the points that exist
  const line = (vals, dates, avg, dec = 1, fmt) => { const k = vals.map((v, i) => [v, dates[i]]).filter(x => x[0] != null && !isNaN(x[0]));
    return UI().chart2 && k.length > 1 ? UI().chart2(k.map(x => x[0]), k.map(x => x[1]), fmt || dm, nf, avg, dec) : ''; };
  const bars = (vals, labels) => UI().bars2 ? UI().bars2(vals, labels, nf, true) : '';

  const ICO = {
    spot: '<path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/>', fwd: '<polyline points="3 17 9 11 13 15 21 7"/><polyline points="14 7 21 7 21 14"/>',
    spread: '<rect x="3" y="12" width="4" height="9"/><rect x="10" y="7" width="4" height="14"/><rect x="17" y="3" width="4" height="18"/>',
    ppa: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h2M12 11h2M8 15h2M12 15h2"/>', capture: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4"/>',
    go: '<path d="M12 3 4 7v5c0 5 3.5 8 8 9 4.5-1 8-4 8-9V7z"/><path d="m9 12 2 2 4-4"/>', cap: '<rect x="3" y="12" width="4" height="8"/><rect x="10" y="8" width="4" height="12"/><rect x="17" y="4" width="4" height="16"/>',
    bess: '<rect x="2.5" y="7" width="16.5" height="10" rx="2"/><path d="M22 10.5v3"/><path d="M11.5 9.2 9 12.3h3.6L10 15"/>', imb: '<path d="M12 3v18M5 8h14M7 8l-3 6h6zM17 8l-3 6h6z"/>',
    tool: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/>',
    prod: '<path d="M12 3v9l7 4"/><circle cx="12" cy="12" r="9"/>', nuc: '<circle cx="12" cy="12" r="2"/><path d="M12 10a7 7 0 0 1 6 3.5M12 14a7 7 0 0 1-6-3.5M10.3 12.9 6.5 19M13.7 12.9l3.8 6.1M13.7 11.1 17.5 5M10.3 11.1 6.5 5"/>',
    load: '<path d="M7 7h11l-3-3M17 17H6l3 3"/>', flows: '<path d="M4 12h16M14 6l6 6-6 6"/>', drivers: '<path d="M3 6h5c4 0 4 12 8 12h5"/><path d="M3 18h5c4 0 4-12 8-12h5"/>',
    note: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>', bilan: '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>',
    cmp: '<path d="M3 17 9 11l4 4 8-8"/><path d="M3 7h6M15 17h6"/>', out: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.5"/>',
    map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>', co2: '<path d="M7 17.5h10a4 4 0 0 0 .6-8A6 6 0 0 0 6 10a3.8 3.8 0 0 0 1 7.5z"/>',
    reg: '<path d="M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/>', replay: '<polygon points="6 4 20 12 6 20 6 4"/>', spiral: '<path d="M12 12a2 2 0 1 1 2-2 4 4 0 1 1-4-4 6 6 0 1 1-6 6"/>',
  };
  const svg = (k, size = 16) => '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="var(--cat-power)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICO[k] || '') + '</svg>';

  // ── pieces ──
  // a tile: title and icon, what the page holds, one live figure, the link
  const tileHTML = (t, d) => '<div class="pr-overview-card pkb-oc pkb-oc-s" id="' + t.id + '"' + ' role="button" tabindex="0" title="' + T('Ouvrir la page', 'Open the page') + '"' + '>' +
    '<div class="pr-overview-card-title">' + svg(t.ico) + esc(t.title) + '</div><div class="pr-overview-card-desc">' + t.desc + '</div>' +
    '<div class="pkb-oc-p">' + (d && d.pairs ? d.pairs.slice(t.fig || 0, (t.fig || 0) + 1).map(([i, v, u]) => '<span><i>' + i + '</i><b>' + v + '</b>' + (u ? '<u>' + u + '</u>' : '<u></u>') + '</span>').join('') : '') + '</div>' +
    '<a class="pr-overview-card-link" href="#' + t.route + '" data-route="' + t.route + '">' + esc(t.more) + ' →</a></div>';
  // a chart of the site, drawn by its dashboard widget
  const card = c => '<div class="chart-container fuel-card pkb-ec' + (c.wide ? ' pkb-wide' : '') + '"><div class="fuel-card-head"><div><div class="table-title">' + c.title + '</div>' + (c.sub ? '<div class="fuel-card-sub">' + c.sub + '</div>' : '') + '</div>' +
    (c.src ? '<span class="source-badge">' + c.src + '</span>' : '') + '</div>' + (c.box ? '<div class="pkb-ec-box" data-box="' + c.box + '"></div>'
      : '<div class="pkb-ec-c" data-pkb-own-height="1" style="min-height:' + (c.h || 300) + 'px"><canvas id="' + c.cid + '" data-wid="' + c.wid + '" data-p=\'' + JSON.stringify(c.p || {}) + '\'></canvas></div>') +
    (c.line ? '<div class="pkb-src">' + c.line + '</div>' : '') + '</div>';

  function page(def) {
    const pg = document.createElement('div');
    pg.className = 'page pkb-entry'; pg.id = 'page-' + def.page;
    pg.innerHTML = '<div class="kpi-strip pkb-ek" id="' + def.page + '-kpis"></div>' +
      '<div class="pr-home-section-label">' + T('Les pages de la rubrique', 'Pages in this section') + '</div>' +
      '<div class="pkb-et' + (def.tiles.length === 4 ? ' pkb-et-4' : def.tiles.length === 5 ? ' pkb-et-5' : '') + '" id="' + def.page + '-tiles">' + def.tiles.map(t => tileHTML(t, null)).join('') + '</div>' +
      (def.charts ? '<div class="pr-home-section-label">' + T('Les graphiques clés', 'Key charts') + '</div><div class="pkb-os-g pkb-key' + (def.charts.length > 1 ? ' two' : '') + '">' + def.charts.map(card).join('') + '</div>' : '');
    main.appendChild(pg);
    const tiles = pg.querySelector('.pkb-et');
    // (owner, note 216) a tile opens its page
    const goSec = e => { if (e.target.closest('a')) return; const t = e.target.closest('.pkb-oc'); if (!t || (e.type === 'keydown' && e.key !== 'Enter')) return;
      const a = t.querySelector('a[data-route]'); if (a) { if (window.pkGo) pkGo(a.dataset.route); else location.hash = '#' + a.dataset.route; } };
    tiles.addEventListener('click', goSec); tiles.addEventListener('keydown', goSec);
    let done = false;
    const run = async () => {
      if (done || !pg.classList.contains('active')) return; done = true;
      // the key figures, each with its comparison
      if (def.kpis) (async () => { const host = document.getElementById(def.page + '-kpis'); try { const k = await def.kpis(); if (host && UI().kpiCards) host.innerHTML = UI().kpiCards(k || []); } catch (e) { console.warn('entry kpis', def.page, e); } })();
      // the figures of the tiles, each on its own (one missing file never blanks the others)
      def.tiles.forEach(async t => { let d = null; try { d = t.get ? await t.get() : null; } catch (e) { console.warn('entry tile', t.id, e); }
        const el = document.getElementById(t.id); if (el) el.outerHTML = tileHTML(t, d || { text: t.text || '' }); });
      // the charts, one after the other
      await drawCharts();
      for (const b of pg.querySelectorAll('[data-box]')) { try { await def.boxes[b.dataset.box](b); } catch (e) { console.warn('entry box', e); } }
      setTimeout(() => pg.querySelectorAll('canvas[data-wid]').forEach(c => { const ch = window.Chart && Chart.getChart(c); if (ch) ch.resize(); }), 300);
    };
    // (owner, note 212) the zone chosen at the top: every chart that has a zone setting follows it (France when « Europe »)
    const zoneOf = () => { const sel = document.getElementById('pk-zone'), v = sel && sel.value; if (!v || v === 'all') return null;
      const c = v.toUpperCase(), BZ = { DE: 'DE_LU', LU: 'DE_LU', IT: 'IT_NORD', SE: 'SE_3', NO: 'NO_1', DK: 'DK_W' }; return BZ[c] || c; };
    async function drawCharts() {
      for (const cv of pg.querySelectorAll('canvas[data-wid]')) {
        const w = window.PKW && PKW.get(cv.dataset.wid); let p = {}; try { p = JSON.parse(cv.dataset.p || '{}'); } catch (_) {}
        const z = zoneOf(), zp = w && (w.params || []).find(x => x.key === 'zone' || x.key === 'cc' || x.key === 'country');
        if (z && zp) { const opts = (zp.options || []).map(o => Array.isArray(o) ? o[0] : o), want = zp.key === 'zone' ? z : z.slice(0, 2); if (!opts.length || opts.includes(want)) p[zp.key] = want; }
        if (!w) { cv.closest('.pkb-ec').remove(); continue; }
        try {
          if (w.kind === 'html') { const box = cv.parentElement; box.style.height = 'auto'; box.classList.add('pkb-ec-html'); cv.remove(); await w.html(box, PKW.params(cv.dataset.wid, p)); }
          else { await PKW.draw(cv.dataset.wid, cv.id, p);
            // the chart fills its box, whose height follows the row (owner, note 238)
            const ch = window.Chart && Chart.getChart(cv), box = cv.parentElement;
            box.style.height = ''; box.style.maxHeight = 'none'; cv.style.height = '100%';   // the site's chart helper fixes 220 px on the box
            if (ch) { ch.options.maintainAspectRatio = false; ch.resize(); } }
        } catch (e) { console.warn('entry chart', cv.dataset.wid, e); }
      }
    }
    document.addEventListener('change', e => { if (done && e.target && /^pk-zone/.test(e.target.id || '')) setTimeout(() => { if (pg.classList.contains('active')) drawCharts(); else done = false; }, 60); });
    new MutationObserver(run).observe(pg, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('load', () => setTimeout(run, 50));
  }

  // ── shared data ──
  const once = {}; const load = (k, f) => once[k] || (once[k] = f());
  const pkc = async () => { if (!window.PKC) return null; await PKC.ready; return PKC; };
  const ptsOf = async (k, n) => { const C = await pkc(); return C ? (C.pts(k) || []).filter(x => x[1] != null).slice(-n) : []; };
  const monthsFR = async n => { // the French daily averages of the last n days, from the month files the pages read
    const d0 = today(), ms = []; for (let i = 0; i < 3; i++) ms.unshift(new Date(Date.UTC(+d0.slice(0, 4), +d0.slice(5, 7) - 1 - i, 15)).toISOString().slice(0, 7));
    const fs = await Promise.all(ms.map(m => load('mon' + m, () => get('data/history/monthly/' + m + '.json'))));
    return [].concat(...fs.map(f => (f && f.zones && f.zones.FR) || [])).filter(x => x.d <= d0).slice(-n); };
  const fcCurve = async () => { const fm = await load('fm', () => get('data/fr_market.json')); const fc = {}; ((fm && fm.forwardCurve) || []).forEach(c => { fc[c.tenor] = c; }); return fc; };
  const Y = +today().slice(0, 4);
  // the key-figure cards and their comparisons (js/beta.js)
  const chg = (a, b, vs, o) => UI().kpiChg ? UI().kpiChg(a, b, vs, o) : '';
  const chgP = (x, vs) => UI().kpiPct ? UI().kpiPct(x, vs) : '';
  const PREV_S = T('vs séance précédente', 'vs previous session');
  // the value of a series about n days before its last point (the nearest earlier point)
  const before = (pts, n) => { if (!pts.length) return null; const l = pts[pts.length - 1][0], d = new Date(Date.parse(l) - n * 864e5).toISOString().slice(0, 10);
    const e = pts.filter(x => x[0] <= d); return e.length ? e[e.length - 1] : null; };
  const monName = k => MON[+k.slice(5, 7) - 1];

  // ═══ Gaz & CO₂ ═══
  page({ page: 'pkb-fuels', boxes: { fx: b => { b.classList.add('pkb-fx'); return UI().fuelDiagram ? UI().fuelDiagram(b) : null; } },
    kpis: async () => { const C = await pkc(), e = C.last('eua'), k = C.last('coal'), o = C.last('brent'), a = await ptsOf('agsi', 30), al = a[a.length - 1], a7 = before(a, 7);
      return [
        { l: 'CO₂ EUA ' + C.contractLabel('eua') + ' · ' + dm(e && e.d), v: nf(e && e.v, 2), u: '€/t', c: chgP(e && e.pct, PREV_S) },
        { l: T('Charbon API2 ', 'API2 coal ') + C.contractLabel('coal') + ' · ' + dm(k && k.d), v: nf(k && k.v, 2), u: '$/t', c: chgP(k && k.pct, PREV_S) },
        { l: 'Brent M+1 · ' + dm(o && o.d), v: nf(o && o.v, 2), u: '$/bbl', c: chgP(o && o.pct, PREV_S) },
        { l: T('Stockage de gaz UE · ', 'EU gas storage · ') + dm(al && al[0]), v: nf(al && al[1]), u: '%', c: a7 ? chg(al[1], a7[1], T('pts vs il y a 7 jours', 'pts vs 7 days earlier'), { dec: 1 }) : '' },
      ]; },
    charts: [{ title: T('Du combustible au prix', 'From fuel to price'), sub: T('Ce que coûte une centrale aujourd’hui, face au spot', 'What a plant costs to run today, against the spot'), box: 'fx', wide: true,
      line: T('Calcul PowerKlock : TTF, EUA, charbon API2 et spot day-ahead (ENTSO-E) du jour', 'PowerKlock calculation: today’s TTF, EUA, API2 coal and day-ahead spot (ENTSO-E)') },
    { title: T('EUA et TTF · 3 mois', 'EUA and TTF · 3 months'), src: 'Market data', wid: 'fuel-eua-ttf', cid: 'pkb-fu-c1', p: { period: '3M' }, wide: true,
      line: T('Source : données de marché · quota de CO₂ et gaz TTF, chaque jour de cotation', 'Source: market data · CO₂ allowance and TTF gas, every trading day') }],
    tiles: [
    { id: 'pkb-fu-spot', route: 'markets/fuels', ico: 'spot', title: T('Prix spot', 'Spot prices'), more: T('Ouvrir Prix spot', 'Open Spot prices'),
      desc: T('Gaz TTF day-ahead et quota de CO₂, chaque jour de cotation', 'TTF day-ahead gas and CO₂ allowance, every trading day'),
      get: async () => { const C = await pkc(), t = C.last('ttf'), e = C.last('eua'), p = C.last('peg'), a = C.last('agsi'), s = await ptsOf('ttf', 90);
        return { pairs: [['TTF ' + dm(t && t.d), nf(t && t.v, 2), chP(t && t.pct)], ['EUA ' + C.contractLabel('eua'), nf(e && e.v, 2), chP(e && e.pct)]],
          chart: line(s.map(x => x[1]), s.map(x => x[0]), s.reduce((a, x) => a + x[1], 0) / (s.length || 1), 1),
          sub: 'TTF · 90 ' + T('jours', 'days') + (p ? ' · PEG ' + nf(p.v, 2) : '') + (a ? ' · ' + T('stockage UE ', 'EU storage ') + nf(a.v) + ' %' : '') }; } },
    { id: 'pkb-fu-fwd', route: 'markets/fuels/forwards', ico: 'fwd', title: T('Prix à terme', 'Forwards'), more: T('Ouvrir Prix à terme', 'Open Forwards'),
      desc: T('Gaz TTF et CO₂ à terme, contrats calendaires', 'TTF gas and CO₂ forward, calendar contracts'),
      get: async () => { const c = await load('com', () => get('data/commodities.json')), y = c && c.calYears && c.calYears.ttf && c.calYears.ttf[String(Y + 1)];
        const e = c && c.curves && (c.curves.eua || []).find(x => x.tenor === 'Dec-' + String(Y + 1).slice(2));
        const v = y ? y.values : [], ds = y ? y.dates : [], n = v.length, ch = n > 1 ? (v[n - 1] / v[n - 2] - 1) * 100 : null;
        return { pairs: [['TTF Cal ' + String(Y + 1).slice(2), nf(v[n - 1], 2), chP(ch)], ['EUA ' + (e ? e.label : 'Dec-' + String(Y + 1).slice(2)), nf(e && e.value, 2), chP(e && e.varD1Pct)]],
          chart: line(v.slice(-60), ds.slice(-60), null, 2), sub: 'TTF Cal ' + String(Y + 1).slice(2) + ' · 60 ' + T('séances', 'sessions') + ' · ICE Endex · ' + dm(ds[n - 1]) }; } },
    { id: 'pkb-fu-spr', route: 'markets/fuels/spreads', ico: 'spread', title: 'Spark & dark spreads', more: T('Ouvrir Spark & dark spreads', 'Open Spark & dark spreads'),
      desc: T('Ce que gagne une centrale au gaz ou au charbon, combustible et CO₂ payés', 'What a gas or coal plant earns, fuel and CO₂ paid'),
      get: async () => { const C = await pkc(), days = await monthsFR(30), dT = await load('d0', () => get('data/history/daily/' + today() + '.json'));
        const r = C.refsFor(today()), fr = dT && dT.zones && dT.zones.FR && dT.zones.FR.avg, de = dT && dT.zones && dT.zones.DE_LU && dT.zones.DE_LU.avg;
        const ss = days.map(x => { const rr = C.refsFor(x.d); return C.cleanSpark(x.avg, rr.ttf, rr.eua); });
        return { pairs: [[T('clean spark FR', 'FR clean spark'), sg(C.cleanSpark(fr, r.ttf, r.eua)), '€/MWh'], [T('clean dark DE', 'DE clean dark'), sg(C.cleanDark(de, r.coal, r.eurusd, r.eua)), '€/MWh']],
          chart: line(ss, days.map(x => x.d), 0, 1), sub: T('Clean spark France · 30 jours · base, jour de livraison', 'France clean spark · 30 days · base, delivery day') }; } },
  ] });

  // ═══ ENR & PPA ═══
  page({ page: 'pkb-ren',
    kpis: async () => { const b = await load('ppa', () => get('data/history/ppa_benchmark.json')), ks = Object.keys((b && b.days) || {}).sort(), k = ks[ks.length - 1], k0 = ks[ks.length - 2];
      const v = k && b.days[k], v0 = k0 && b.days[k0], pp = (x, f) => x && x[f] && x[f].ppa;
      const m = await load('m0', () => get('data/m0.json')), ms = ((m && m.months) || []).filter(x => x.complete), l = ms[ms.length - 1];
      const ly = l && ms.find(x => x.month === (+l.month.slice(0, 4) - 1) + l.month.slice(4));
      const csv = await load('go', () => getText('data/go_prices.csv')), rows = csv.trim().split('\n').map(r => r.split(',')), H = rows.shift() || [], ix = n => H.indexOf(n);
      const yr = String(Y + 1), go = rows.filter(r => r[ix('product')] === 'GO AIB Renewable' && r[ix('year')] === yr).map(r => [r[ix('parsed_date')], (+r[ix('bid')] + +r[ix('ask')]) / 2]).filter(x => x[0] && !isNaN(x[1])).sort((a, c) => a[0] < c[0] ? -1 : 1);
      const g = go[go.length - 1], g0 = go[go.length - 2], vsLY = ly ? T('vs ', 'vs ') + monName(ly.month) + ' ' + ly.month.slice(0, 4) : '';
      return [
        { l: T('PPA éolien France · ', 'French wind PPA · ') + dm(k), v: nf(pp(v, 'wind'), 2), u: '€/MWh', c: chg(pp(v, 'wind'), pp(v0, 'wind'), PREV_S, { pct: true }) },
        { l: T('Capture éolien · ', 'Wind capture · ') + (l ? monName(l.month) : ''), v: nf(l && l.windRatio * 100, 0), u: '%', c: ly ? chg(l.windRatio * 100, ly.windRatio * 100, T('pts ', 'pts ') + vsLY, { dec: 0 }) : '' },
        { l: T('M0 solaire · ', 'Solar M0 · ') + (l ? monName(l.month) : ''), v: nf(l && l.solarM0), u: '€/MWh', c: ly ? chg(l.solarM0, ly.solarM0, vsLY, { pct: true }) : '' },
        { l: T('GO renouvelables Cal ', 'Renewable GOs Cal ') + yr.slice(2) + ' · ' + dm(g && g[0]), v: nf(g && g[1], 2), u: '€/MWh', c: g && g0 ? chg(g[1], g0[1], T('vs semaine précédente', 'vs previous week'), { pct: true }) : '' },
      ]; },
    charts: [{ title: T('Référence PPA France · 6 mois', 'French PPA benchmark · 6 months'), src: 'PowerKlock', wid: 'ppa-benchmark', cid: 'pkb-re-c1', p: { win: '6M' },
      line: T('Calcul PowerKlock à partir des forwards et de la capture · PPA pay-as-produced, chaque séance', 'PowerKlock calculation from forwards and capture · pay-as-produced PPA, every session') },
    { title: T('Taux de capture éolien et solaire · 12 mois', 'Wind and solar capture rates · 12 months'), src: 'RTE · ENTSO-E', wid: 'ren-cr', cid: 'pkb-re-c3', p: { zone: 'FR', window: '1Y', style: 'bar' },
      line: T('Source : RTE, ENTSO-E · prix capté face au prix moyen, mois par mois', 'Source: RTE, ENTSO-E · captured price against the average price, month by month') }],
    tiles: [
    { id: 'pkb-re-ppa', route: 'renewables/ppa-ref', ico: 'ppa', title: T('Référence PPA', 'PPA benchmark'), more: T('Ouvrir Référence PPA', 'Open PPA benchmark'),
      desc: T('Le prix d’un PPA France pay-as-produced, recalculé chaque jour', 'The price of a French pay-as-produced PPA, recomputed every day'),
      get: async () => { const b = await load('ppa', () => get('data/history/ppa_benchmark.json')), ks = Object.keys((b && b.days) || {}).sort(), k = ks[ks.length - 1], v = k && b.days[k];
        const last60 = ks.slice(-60);
        return { pairs: [[T('solaire', 'solar'), nf(v && v.solar && v.solar.ppa, 2), '€/MWh'], [T('éolien', 'wind'), nf(v && v.wind && v.wind.ppa, 2), '€/MWh']],
          chart: line(last60.map(d => b.days[d].solar && b.days[d].solar.ppa), last60, null, 2), sub: T('PPA solaire · 60 séances · ', 'Solar PPA · 60 sessions · ') + esc(String((v && v.tenor) || '').replace(/-/g, '–')) + ' · ' + dm(k) }; } },
    { id: 'pkb-re-cap', route: 'renewables/capture', ico: 'capture', title: T('Capture & cannibalisation', 'Capture & cannibalisation'), more: T('Ouvrir Capture & cannibalisation', 'Open Capture & cannibalisation'),
      desc: T('Ce que vaut le MWh solaire et éolien face au prix moyen', 'What a solar and wind MWh is worth against the average price'),
      get: async () => { const m = await load('m0', () => get('data/m0.json')), ms = ((m && m.months) || []).filter(x => x.complete), l = ms[ms.length - 1], last12 = ms.slice(-12);
        return { pairs: [[T('capture solaire', 'solar capture'), nf(l && l.solarRatio * 100, 0), '%'], [T('capture éolien', 'wind capture'), nf(l && l.windRatio * 100, 0), '%']],
          chart: bars(last12.map(x => Math.round(x.solarRatio * 100)), last12.map(x => MS[+x.month.slice(5, 7) - 1].slice(0, 1).toUpperCase())),
          sub: T('Capture solaire, 12 mois · M0 ', 'Solar capture, 12 months · M0 ') + (l ? MON[+l.month.slice(5, 7) - 1] + T(' : solaire ', ': solar ') + nf(l.solarM0) + T(', éolien ', ', wind ') + nf(l.windM0) + ' €/MWh' : '') }; } },
    { id: 'pkb-re-m0', route: 'renewables/m0', ico: 'note', title: T('M0 & appels d’offres CRE', 'M0 & CRE tenders'), more: T('Ouvrir M0 & appels d’offres', 'Open M0 & tenders'),
      desc: T('Le prix de marché de référence, estimé avant la CRE, et les appels d’offres', 'The reference market price, estimated before the CRE, and the tenders'),
      get: async () => { const m = await load('m0', () => get('data/m0.json')), ms = ((m && m.months) || []).filter(x => x.complete), l = ms[ms.length - 1];
        return { pairs: [[T('M0 éolien ', 'wind M0 ') + (l ? MON[+l.month.slice(5, 7) - 1] : ''), nf(l && l.windM0), '€/MWh']] }; } },
    { id: 'pkb-re-go', route: 'markets/go', ico: 'go', title: T('Garanties d’origine', 'Guarantees of origin'), more: T('Ouvrir Garanties d’origine', 'Open Guarantees of origin'),
      desc: T('Prix européens des GO renouvelables et enchères françaises', 'European renewable GO prices and French auctions'),
      get: async () => { const csv = await load('go', () => getText('data/go_prices.csv')), rows = csv.trim().split('\n').map(l => l.split(',')), H = rows.shift() || [], ix = n => H.indexOf(n);
        const yr = String(Y + 1), mine = rows.filter(r => r[ix('product')] === 'GO AIB Renewable' && r[ix('year')] === yr).map(r => [r[ix('parsed_date')], (+r[ix('bid')] + +r[ix('ask')]) / 2]).filter(x => x[0] && !isNaN(x[1])).sort((a, b) => a[0] < b[0] ? -1 : 1);
        const a = await load('goa', () => get('data/go_auctions.json')), au = a && a.auctions ? a.auctions[a.auctions.length - 1] : null, sol = au && au.by_technology.find(x => x.technology === 'Solar');
        const s = mine.slice(-26), l = mine[mine.length - 1];
        return { pairs: [['Cal ' + yr.slice(2), nf(l && l[1], 2), '€/MWh'], [T('enchère FR solaire', 'FR solar auction'), nf(sol && sol.price_eur_mwh, 2), au ? MON[+au.auction_month.slice(5, 7) - 1] : '']],
          chart: line(s.map(x => x[1]), s.map(x => x[0]), null, 2), sub: T('GO renouvelables Cal ', 'Renewable GOs Cal ') + yr.slice(2) + T(', 26 semaines · Commerg · EEX', ', 26 weeks · Commerg · EEX') }; } },
    { id: 'pkb-re-cpy', route: 'renewables/capacity', ico: 'cap', title: T('Capacité installée', 'Installed capacity'), more: T('Ouvrir Capacité installée', 'Open Installed capacity'),
      desc: T('Solaire et éolien installés en France, année par année', 'Solar and wind installed in France, year by year'),
      get: async () => { const c = await load('cpy', () => get('data/history/capacity.json')), f = c && c.countries && c.countries.FR; if (!f) return null;
        const ty = f.types, s = ty['Solar AC'] || ty['Solar'] || [], w = (ty['Wind onshore'] || []).map((v, i) => (v || 0) + ((ty['Wind offshore'] || [])[i] || 0)), n = f.years.length;
        return { pairs: [[T('solaire ', 'solar ') + f.years[n - 1], nf(s[n - 1]), 'GW'], [T('éolien ', 'wind ') + f.years[n - 1], nf(w[n - 1]), 'GW']],
          chart: bars(s.slice(-8).map(v => +(v || 0).toFixed(1)), f.years.slice(-8).map(y => String(y).slice(2))), sub: T('Solaire installé, 8 ans · ', 'Solar installed, 8 years · ') + (s[n - 2] ? sg(s[n - 1] - s[n - 2]) + T(' GW en un an', ' GW in a year') : '') + ' · Energy-Charts' }; } },
    { id: 'pkb-re-prod', route: 'renewables/production', ico: 'prod', title: T('Production ENR et prévision', 'RES output and forecast'), more: T('Ouvrir Production ENR', 'Open RES output'),
      desc: T('L’éolien et le solaire du jour face au prix, et la prévision de la veille face au réalisé', 'Today’s wind and solar against the price, and the day-ahead forecast against the actual') },
  ] });

  // ═══ Flexibilité ═══
  page({ page: 'pkb-flex',
    kpis: async () => { const b = await load('bess', () => get('data/history/bess_da.json')), ms = ((b && b.months) || []).filter(x => String(x.m) < today().slice(0, 7)), l = ms[ms.length - 1], l0 = ms[ms.length - 2];
      const pf = (x, h) => x && x[h] && x[h].pf, vsM = l0 ? T('vs ', 'vs ') + monName(String(l0.m)) : '';
      const days = await monthsFR(60), sp = days.map(x => x.max - x.min), av = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null, s30 = av(sp.slice(-30)), s60 = sp.length >= 45 ? av(sp.slice(0, -30)) : null;
      const c = await load('imb', () => get('data/history/fr_imbalance_cost.json')), ks = Object.keys((c && c.months) || {}).sort(), k = ks[ks.length - 1], k0 = ks[ks.length - 2], w = (m, f) => m && c.months[m][f] && c.months[m][f].eurMWh;
      return [
        { l: T('Batterie 2 h · ', '2 h battery · ') + (l ? monName(String(l.m)) : ''), v: nf(pf(l, '2h')), u: T('k€/MW/an', 'k€/MW/yr'), c: chg(pf(l, '2h'), pf(l0, '2h'), vsM, { pct: true }) },
        { l: T('Batterie 4 h · ', '4 h battery · ') + (l ? monName(String(l.m)) : ''), v: nf(pf(l, '4h')), u: T('k€/MW/an', 'k€/MW/yr'), c: chg(pf(l, '4h'), pf(l0, '4h'), vsM, { pct: true }) },
        { l: T('Écart max − min France · moyenne 30 j', 'France max − min gap · 30-day average'), v: nf(s30), u: '€/MWh', c: chg(s30, s60, T('vs 30 jours précédents', 'vs previous 30 days'), { pct: true }) },
        { l: T('Coût d’écart éolien · ', 'Wind imbalance cost · ') + (k ? monName(k) : ''), v: nf(w(k, 'wind'), 2), u: '€/MWh', c: k0 ? chg(w(k, 'wind'), w(k0, 'wind'), T('vs ', 'vs ') + monName(k0), { pct: true }) : '' },
      ]; },
    charts: [{ title: T('Indice BESS France · 1 an', 'French BESS index · 1 year'), src: 'PowerKlock', wid: 'bess-index', cid: 'pkb-fl-c1',
      line: T('Calcul PowerKlock sur les prix day-ahead ENTSO-E · valeur d’une batterie optimisée, mois par mois', 'PowerKlock calculation on ENTSO-E day-ahead prices · value of an optimised battery, month by month') },
    { title: T('Spreads batterie TB1 à TB4 · 30 jours', 'Battery spreads TB1 to TB4 · 30 days'), src: 'ENTSO-E', wid: 'bess-spreads', cid: 'pkb-fl-c2', p: { zone: 'FR', n: '30' },
      line: T('Source : ENTSO-E · écart entre les heures les plus chères et les moins chères du jour, France', 'Source: ENTSO-E · gap between the dearest and cheapest hours of the day, France') }],
    tiles: [
    { id: 'pkb-fl-bess', route: 'markets/bess', ico: 'bess', title: T('Batteries', 'Batteries'), more: T('Ouvrir Batteries', 'Open Batteries'),
      desc: T('Ce que gagne une batterie sur le day-ahead France, optimisée chaque jour', 'What a battery earns on the French day-ahead, optimised every day'),
      get: async () => { const b = await load('bess', () => get('data/history/bess_da.json')), s = b && b.summary_ltm, ms = ((b && b.months) || []).slice(-12);
        return { pairs: [['2 h', nf(s && s['2h'] && s['2h'].pf), T('k€/MW/an', 'k€/MW/yr')], ['4 h', nf(s && s['4h'] && s['4h'].pf), T('k€/MW/an', 'k€/MW/yr')]],
          chart: bars(ms.map(m => +((m['2h'] && m['2h'].pf) || 0).toFixed(0)), ms.map(m => MS[+String(m.m).slice(5, 7) - 1].slice(0, 1).toUpperCase())),
          sub: T('Batterie 2 h, mois par mois en rythme annuel · 12 derniers mois glissants', '2 h battery, month by month at an annual rate · last 12 months') }; } },
    { id: 'pkb-fl-spr', route: 'markets/spot/spread', ico: 'spread', title: T('Écarts horaires', 'Hourly spreads'), more: T('Ouvrir Écarts horaires', 'Open Hourly spreads'),
      desc: T('Écart entre heures chères et heures bon marché du jour, France', 'Gap between dear and cheap hours of the day, France'),
      get: async () => { const days = await monthsFR(30), l = days[days.length - 1], sp = days.map(x => x.max - x.min);
        return { pairs: [[T('max − min ', 'max − min ') + dm(l && l.d), nf(l && l.max - l.min), '€/MWh'], [T('moyenne 30 j', '30-day average'), nf(sp.reduce((a, v) => a + v, 0) / (sp.length || 1)), '€/MWh']],
          chart: line(sp, days.map(x => x.d), sp.reduce((a, v) => a + v, 0) / (sp.length || 1), 1), sub: T('Écart max − min du jour, France · 30 jours · ENTSO-E', 'Daily max − min gap, France · 30 days · ENTSO-E') }; } },
    { id: 'pkb-fl-imb', route: 'markets/spot/imbalance', ico: 'imb', title: T('Déséquilibre', 'Imbalance'), more: T('Ouvrir Déséquilibre', 'Open Imbalance'),
      desc: T('Ce que coûtent les écarts de prévision d’un parc solaire ou éolien', 'What forecast errors cost a solar or wind park'),
      get: async () => { const c = await load('imb', () => get('data/history/fr_imbalance_cost.json')), ks = Object.keys((c && c.months) || {}).sort(), k = ks[ks.length - 1], v = k && c.months[k], l12 = ks.slice(-12);
        return { pairs: [[T('solaire', 'solar'), nf(v && v.solar && v.solar.eurMWh, 2), '€/MWh'], [T('éolien', 'wind'), nf(v && v.wind && v.wind.eurMWh, 2), '€/MWh']],
          chart: bars(l12.map(m => +((c.months[m].wind && c.months[m].wind.eurMWh) || 0).toFixed(2)), l12.map(m => MS[+m.slice(5, 7) - 1].slice(0, 1).toUpperCase())),
          sub: T('Coût d’écart éolien, mois par mois · ', 'Wind imbalance cost, month by month · ') + (k ? MON[+k.slice(5, 7) - 1] + T(' en cours', ' so far') : '') + ' · ENTSO-E · RTE' }; } },
    { id: 'pkb-fl-idx', route: 'tools/bess-index', ico: 'bess', title: T('Indice BESS', 'BESS index'), more: T('Ouvrir Indice BESS', 'Open BESS index'),
      desc: T('L’indice PowerKlock de la valeur d’une batterie, mois par mois, réalisé et à terme', 'The PowerKlock index of a battery’s value, month by month, realised and forward') },
  ] });

  // ═══ Système ═══
  page({ page: 'pkb-sys',
    kpis: async () => { const C = await pkc(), s = await ptsOf('fr_nuc_avail', 30), n = s[s.length - 1], n7 = before(s, 7);
      const days = await monthsFR(30), r = days[days.length - 1], r0 = days[days.length - 2];
      const ld = await load('load', () => get('data/load.json')), f = ld && ld.countries && ld.countries.FR;
      return [
        C && n ? { l: T('Nucléaire disponible · ', 'Nuclear available · ') + dm(n && n[0]), v: nf(n && n[1] / 1000), u: 'GW', c: n7 ? chg(n[1] / 1000, n7[1] / 1000, T('vs il y a 7 jours', 'vs 7 days earlier'), { pct: true }) : '' } : null,
        { l: T('Part renouvelable · ', 'Renewable share · ') + dm(r && r.d), v: nf(r && r.renPct, 1), u: '%', c: r0 ? chg(r.renPct, r0.renPct, T('pts vs veille', 'pts vs day before'), { dec: 1 }) : '' },
        f ? { l: T('Consommation France · en ce moment', 'French demand · right now'), v: nf(f.current / 1000), u: 'GW', c: chg(f.current, f.peak, T('vs pointe prévue du jour', 'vs today’s forecast peak'), { pct: true }) } : null,
      ]; },
    charts: [{ title: T('Production par source et consommation · aujourd’hui', 'Generation by source and demand · today'), src: 'RTE', wid: 'fr-sys-prod', cid: 'pkb-sy-c1', h: 300,
      line: T('Source : RTE éCO2mix · production française par filière et consommation, au quart d’heure', 'Source: RTE éCO2mix · French generation by source and demand, by quarter-hour') }],
    tiles: [
    { id: 'pkb-sy-prod', route: 'system/generation', ico: 'prod', title: T('Production', 'Generation'), more: T('Ouvrir Mix de production', 'Open Generation mix'),
      desc: T('Ce que produit la France, source par source', 'What France generates, source by source'),
      get: async () => { const fm = await load('fm', () => get('data/fr_market.json')), g = fm && fm.generationMix, tot = g ? Object.values(g).reduce((a, v) => a + v, 0) : null, days = await monthsFR(30);
        return { pairs: [[T('production ', 'generation ') + dm(fm && fm.generationMixDate), nf(tot), 'GW'], [T('dont nucléaire', 'of which nuclear'), nf(g && g.nuclear), tot ? nf(g.nuclear / tot * 100, 0) + ' %' : '']],
          chart: line(days.map(x => x.renPct), days.map(x => x.d), null, 0), sub: T('Part renouvelable de la production, 30 jours · RTE · ENTSO-E', 'Renewable share of generation, 30 days · RTE · ENTSO-E') }; } },
    { id: 'pkb-sy-nuc', fig: 1, route: 'system/generation/nuclear', ico: 'nuc', title: T('Nucléaire', 'Nuclear'), more: T('Ouvrir Nucléaire', 'Open Nuclear'),
      desc: T('Puissance nucléaire disponible, après arrêts et indisponibilités', 'Nuclear power available, after outages'),
      get: async () => { const C = await pkc(), l = C.last('fr_nuc_avail'), s = await ptsOf('fr_nuc_avail', 90);
        return { pairs: [[T('disponible ', 'available ') + dm(l && l.d), nf(l && l.v / 1000), 'GW'], [T('sur 90 jours', 'over 90 days'), nf(Math.min(...s.map(x => x[1])) / 1000) + '–' + nf(Math.max(...s.map(x => x[1])) / 1000), 'GW']],
          chart: line(s.map(x => x[1] / 1000), s.map(x => x[0]), null, 1), sub: T('Disponibilité nucléaire, 90 jours · PowerKlock (RTE, EDF)', 'Nuclear availability, 90 days · PowerKlock (RTE, EDF)') }; } },
    { id: 'pkb-sy-out', route: 'system/generation/outages', ico: 'out', title: T('Indisponibilités & REMIT', 'Outages & REMIT'), more: T('Ouvrir Indisponibilités', 'Open Outages'),
      desc: T('Les arrêts déclarés des centrales, unité par unité', 'Declared plant outages, unit by unit') },
    { id: 'pkb-sy-map', route: 'system/map', ico: 'map', title: T('Carte d’Europe', 'Europe map'), more: T('Ouvrir la Carte', 'Open the Map'),
      desc: T('Prix, production et échanges de chaque zone, heure par heure', 'Price, generation and flows of every zone, hour by hour') },
    { id: 'pkb-sy-co2', route: 'system/carbon', ico: 'co2', title: T('Intensité carbone', 'Carbon intensity'), more: T('Ouvrir Intensité carbone', 'Open Carbon intensity'),
      desc: T('Le contenu carbone de l’électricité produite, zone par zone', 'The carbon content of the power generated, zone by zone') },
    { id: 'pkb-sy-load', route: 'system/demand', ico: 'load', title: T('Consommation', 'Demand'), more: T('Ouvrir Consommation', 'Open Demand'),
      desc: T('Consommation française, réalisée et prévue', 'French demand, actual and forecast'),
      get: async () => { const l = await load('load', () => get('data/load.json')), f = l && l.countries && l.countries.FR; if (!f) return null;
        const fc = (f.forecast || []).map((v, i) => [i, v]).filter(x => x[1] != null), lab = i => { const q = Math.round(i * 24 / ((f.forecast || []).length || 24)); return String(q).padStart(2, '0') + ' h'; };
        return { pairs: [[T('pointe prévue', 'forecast peak'), nf(f.peak / 1000), 'GW'], [T('en ce moment', 'right now'), nf(f.current / 1000), 'GW']],
          chart: line(fc.map(x => x[1] / 1000), fc.map(x => x[0]), null, 1, lab), sub: T('Prévision de consommation du jour, heure par heure · RTE', 'Today’s demand forecast, hour by hour · RTE') }; } },
    { id: 'pkb-sy-flow', route: 'system/demand/flows', ico: 'flows', title: T('Échanges', 'Exchanges'), more: T('Ouvrir Échanges transfrontaliers', 'Open Cross-border flows'),
      desc: T('Ce que la France importe et exporte, frontière par frontière', 'What France imports and exports, border by border'),
      get: async () => { const c = await load('cb', () => get('data/crossborder.json')), fr = (c && c.countries && c.countries.FR) || [];
        const imp = fr.reduce((a, x) => a + (x.imports || 0), 0), exp = fr.reduce((a, x) => a + (x.exports || 0), 0), net = exp - imp;
        const top = fr.slice().sort((a, b) => Math.abs(b.net) - Math.abs(a.net)).slice(0, 3);
        return { pairs: [[net >= 0 ? T('solde exportateur', 'net exports') : T('solde importateur', 'net imports'), nf(Math.abs(net) / 1000, 2), 'GW'], [T('frontières', 'borders'), String(fr.length), '']],
          text: top.map(x => '<span class="pkb-oc-row"><span>' + esc(String(x.partner).split(' · ')[1] || x.partner) + '</span><b>' + (x.net > 0 ? T('import ', 'import ') : T('export ', 'export ')) + nf(Math.abs(x.net) / 1000, 2) + ' GW</b></span>').join(''),
          sub: T('Dernière heure publiée · ENTSO-E', 'Latest hour published · ENTSO-E') }; } },
    { id: 'pkb-sy-reg', route: 'system/france/regions', ico: 'reg', title: T('Régions', 'Regions'), more: T('Ouvrir Régions', 'Open Regions'),
      desc: T('Production, capacités et consommation des régions françaises', 'Generation, capacity and demand of the French regions') },
    { id: 'pkb-sy-bil', route: 'system/bilan', ico: 'bilan', title: T('Bilan électrique', 'Power review'), more: T('Ouvrir Bilan électrique', 'Open Power review'),
      desc: T('L’année en cours face aux années précédentes', 'The current year against previous years'),
      text: T('Production, consommation, prix et émissions de l’année, comparés aux années passées, mois par mois.', 'Generation, demand, prices and emissions of the year, against past years, month by month.') },
  ] });

  // ═══ Analyse ═══
  page({ page: 'pkb-ana', boxes: { sk: async b => { b.classList.add('pkb-sk'); if (window.PKDrivers && PKDrivers.mini) await PKDrivers.mini(b); } },
    // the week's moves the pages explain: spot, Cal+1, gas, carbon, each against a week earlier
    kpis: async () => { const days = await monthsFR(14), w = days.slice(-7), w0 = days.slice(-14, -7), m = a => a.length ? a.reduce((x, y) => x + y.avg, 0) / a.length : null;
      const ch = await load('chain', () => get('data/history/fr_market_calchain.json')), cy = ch && ch.FR && ch.FR.years && ch.FR.years[String(Y + 1)];
      const cp = cy ? cy.dates.map((d, i) => [d, cy.values[i]]) : [], cl = cp[cp.length - 1], c7 = before(cp, 7);
      const tt = await ptsOf('ttf', 30), t = tt[tt.length - 1], t7 = before(tt, 7), ee = await ptsOf('eua', 30), e = ee[ee.length - 1], e7 = before(ee, 7);
      const VS7 = T('vs une semaine avant', 'vs a week earlier');
      return [
        { l: T('Spot France · moyenne 7 jours', 'France spot · 7-day average'), v: nf(m(w)), u: '€/MWh', c: chg(m(w), m(w0), T('vs 7 jours précédents', 'vs previous 7 days'), { pct: true }) },
        { l: 'Cal ' + String(Y + 1).slice(2) + ' France · ' + dm(cl && cl[0]), v: nf(cl && cl[1], 2), u: '€/MWh', c: c7 ? chg(cl[1], c7[1], VS7, { pct: true }) : '' },
        { l: T('Gaz TTF · ', 'TTF gas · ') + dm(t && t[0]), v: nf(t && t[1], 2), u: '€/MWh', c: t7 ? chg(t[1], t7[1], VS7, { pct: true }) : '' },
        { l: 'CO₂ EUA · ' + dm(e && e[0]), v: nf(e && e[1], 2), u: '€/t', c: e7 ? chg(e[1], e7[1], VS7, { pct: true }) : '' },
      ]; },
    charts: [{ title: T('Fondamentaux → échéances · dernière semaine', 'Fundamentals → maturities · latest week'), src: 'PowerKlock', box: 'sk',
      line: T('Calcul PowerKlock (RTE, ENTSO-E, données de marché) · part de chaque fondamental dans le mouvement de la semaine', 'PowerKlock calculation (RTE, ENTSO-E, market data) · each fundamental’s share in the week’s move') }],
    tiles: [
    { id: 'pkb-an-drv', route: 'markets/drivers', ico: 'drivers', title: T('Ce qui fait le prix', 'What drives the price'), more: T('Ouvrir Ce qui fait le prix', 'Open What drives the price'),
      desc: T('Les fondamentaux qui ont fait bouger le spot et les échéances, semaine par semaine', 'The fundamentals that moved the spot and the maturities, week by week'),
      text: T('Consommation, éolien, solaire, nucléaire, gaz, CO₂ et charbon : la part de chacun dans la variation de la semaine.', 'Demand, wind, solar, nuclear, gas, CO₂ and coal: each one’s share in the week’s move.') },
    { id: 'pkb-an-cmp', route: 'tools/compare', ico: 'cmp', title: T('Comparateur', 'Comparator'), more: T('Ouvrir le Comparateur', 'Open the Comparator'),
      desc: T('N’importe quelles séries du site sur un graphique, et ce qui bouge ensemble', 'Any series of the site on one chart, and what moves together'),
      text: T('Corrélations, avance et retard, corrélation glissante : le gaz, le CO₂ et les Cal en exemple ci-dessous.', 'Correlations, leads and lags, rolling correlation: gas, CO₂ and the Cal as an example below.') },
    { id: 'pkb-an-mkt', route: 'intel/analysis', ico: 'note', title: T('Analyse de marché', 'Market analysis'), more: T('Ouvrir Analyse de marché', 'Open Market analysis'),
      desc: T('Les notes d’analyse de la semaine et du mois', 'The analysis notes of the week and the month'), text: T('Les notes rédigées à partir des données du site.', 'Notes written from the site’s data.') },
    { id: 'pkb-an-rep', route: 'system/replay', ico: 'replay', title: T('Rejouer une journée', 'Replay a day'), more: T('Ouvrir Rejouer une journée', 'Open Replay a day'),
      desc: T('Une journée passée, heure par heure : prix, production, échanges', 'A past day, hour by hour: prices, generation, flows'), text: T('Choisissez un jour, le site le rejoue.', 'Pick a day, the site replays it.') },
    { id: 'pkb-an-spi', route: 'infographics', ico: 'spiral', title: T('Spirale des prix', 'Price spiral'), more: T('Ouvrir la Spirale', 'Open the Spiral'),
      desc: T('Des années de prix en une image', 'Years of prices in one picture'), text: T('Chaque tour, une année ; chaque point, un jour.', 'Each turn a year, each dot a day.') },
  ] });
})();

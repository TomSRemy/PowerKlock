// ════════════════════════════════════════════════════════════════════
// RESERVES — Power › Balancing › Reserves: the market prices of balancing capacity, as published (owner, 6 Dec. 2026).
//   · FCR France per 4-hour block, €/MW/h (block price ÷ 4 h), one price per block drawn flat (pkSteps);
//   · FCR by zone of the common auction: average of the period against the period before;
//   · aFRR Germany up and down per 4-hour block (average of the accepted bids, €/MW/h);
//   · aFRR France up and down per 4-hour block (hourly prices of RTE's daily auction, RTE Services Portal, €/MW/h).
// Data: data/history/reserves_fr.json (scripts/fetch_reserves.py). Prices only: what a battery earns from them is
// Flexibility › Batteries › Reserves (js/bess.js), linked both ways (pkGoView below).
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const EN = () => !!(window.PKI18n && PKI18n.lang === 'en');
  const T = (f, e) => (EN() ? e : f);
  const num = (v, d) => v == null || isNaN(v) ? '–' : Number(v).toLocaleString(EN() ? 'en-GB' : 'fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const sg = (v, d) => (v >= 0 ? '+' : '−') + num(Math.abs(v), d);
  const avg = a => { const v = a.filter(x => x != null && !isNaN(x)); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
  const fd = d => new Date(d + 'T12:00:00Z').toLocaleDateString(EN() ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const PER = [[7, '7 j', '7 d'], [30, '30 j', '30 d'], [90, '90 j', '90 d'], [365, '1 an', '1 yr']];
  const S = { n: 30, doc: null, p: null };
  try { const v = +sessionStorage.getItem('pk-res-n'); if (PER.some(p => p[0] === v)) S.n = v; } catch (_) {}
  const ZONES = { FR: ['France', 'France'], DE_LU: ['Allemagne-Lux.', 'Germany-Lux.'], BE: ['Belgique', 'Belgium'], NL: ['Pays-Bas', 'Netherlands'],
    AT: ['Autriche', 'Austria'], CH: ['Suisse', 'Switzerland'], DK_W: ['Danemark Ouest', 'Denmark West'], SI: ['Slovénie', 'Slovenia'], CZ: ['Tchéquie', 'Czechia'] };
  const pal = () => window.PK_PAL || { zone: { FR: '#14D3A9' }, price: { up: '#ED6965', down: '#14D3A9' }, reference: '#B8C9D9', neutral: '#7A93AB' };

  // each chart says when its data is from, and turns to a warning when the file is older than its limit (js/pk-chart-system.js)
  const FRESH = { file: 'history/reserves_fr.json' };
  const load = () => S.p || (S.p = fetch('data/history/reserves_fr.json').then(r => r.ok ? r.json() : null).catch(() => null).then(j => { S.doc = j; return j; }));

  // a day's 6 blocks of the common auction (EUR/MW per 4-hour block) → €/MW/h
  const perH = b => Array.isArray(b) && b.length === 6 ? b.map(x => x == null ? null : x / 4) : null;
  // series of blocks over the days: labels « YYYY-MM-DD HH:00 » (delivery day, Paris time; block i starts at 4·i h)
  // perHour: the blocks are already in €/MW/h (aFRR); else € per MW per block (FCR), divided by 4
  function blocks(days, get, perHour) {
    const lab = [], val = [];
    days.forEach(d => { const g = get(d), b = perHour ? (Array.isArray(g) && g.length === 6 ? g : null) : perH(g); for (let i = 0; i < 6; i++) { lab.push(d + ' ' + String(4 * i).padStart(2, '0') + ':00'); val.push(b ? b[i] : null); } });
    return { lab, val };
  }
  // a block axis read as dates (the hour shows in the tooltip)
  function blockAxis(lab) {
    const ax = _fuelXAxis();
    const f = l => new Date(l.slice(0, 10) + 'T12:00:00Z').toLocaleDateString(EN() ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    ax.ticks = Object.assign({}, ax.ticks, { autoSkip: true, autoSkipPadding: 28, maxRotation: 0, callback(v) { return f(String(this.getLabelForValue(v))); } });
    return ax;
  }
  const tip = unit => ({ callbacks: {
    title: it => { const l = it[0] && it[0].label || ''; if (!/\d{2}:00$/.test(l)) return l; const h = +l.slice(11, 13); return fd(l.slice(0, 10)) + ' · ' + h + '–' + (h + 4) + ' h'; },
    label: c => c.dataset.label + T(' : ', ': ') + num(c.parsed.y, 2) + ' ' + unit } });

  function periodButtons() {
    const g = $('res-per'); if (!g || g.dataset.on) return;
    g.dataset.on = '1';
    g.innerHTML = PER.map(([n, f, e]) => '<button type="button" class="pk-gf-btn' + (n === S.n ? ' active' : '') + '" data-n="' + n + '">' + T(f, e) + '</button>').join('');
    g.addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (!b) return; S.n = +b.dataset.n; try { sessionStorage.setItem('pk-res-n', String(S.n)); } catch (_) {}
      g.querySelectorAll('.pk-gf-btn').forEach(x => x.classList.toggle('active', x === b)); draw(); });
  }

  function draw() {
    const R = S.doc;
    if (!$('res-kpis')) return;
    if (!R || !R.fcr_blocks) { $('res-kpis').innerHTML = '<div class="fuel-note">' + T('Pas encore de données de réserve.', 'No reserve data yet.') + '</div>'; return; }
    const P = pal(), unit = T('€/MW/h', '€/MW/h');
    const all = Object.keys(R.fcr_blocks).sort(), last = all[all.length - 1];
    const days = all.slice(-S.n), prev = all.slice(-2 * S.n, -S.n);
    const frDay = d => avg(perH(R.fcr_blocks[d]) || []);
    const eu = R.eu || {}, deDays = Object.keys(eu).filter(d => eu[d] && eu[d].afrr_de).sort();
    const deDay = (d, s) => eu[d] && eu[d].afrr_de && eu[d].afrr_de[s] ? avg(eu[d].afrr_de[s]) : null;
    const frA = R.afrr || {}, faDays = Object.keys(frA).sort();
    const perLbl = T(`${S.n} jours`, `${S.n} days`);

    // ── key figures: each against the day or the period before (js/kpi-tone.js colours the change) ──
    const vsDay = (a, b) => a != null && b != null ? sg(a - b, 2) + ' ' + unit + T(' vs la veille · ', ' vs the day before · ') : '';
    const d0 = all[all.length - 2];
    const pA = avg(days.map(frDay)), pB = prev.length >= S.n / 2 ? avg(prev.map(frDay)) : null;
    const dd1 = deDays[deDays.length - 1], dd0 = deDays[deDays.length - 2];
    let k = _fuelKpi(T('FCR France, dernier jour', 'FCR France, last day'), num(frDay(last), 2), unit, vsDay(frDay(last), d0 ? frDay(d0) : null) + fd(last)) +
      _fuelKpi(T('FCR France, moyenne ', 'FCR France, average ') + perLbl, num(pA, 2), unit, pB != null ? sg(pA - pB, 2) + ' ' + unit + T(` vs les ${S.n} jours d’avant`, ` vs the ${S.n} days before`) : T('période trop courte pour comparer', 'period too short to compare'));
    if (dd1) {
      k += _fuelKpi(T('aFRR Allemagne, hausse', 'aFRR Germany, up'), num(deDay(dd1, 'up'), 2), unit, vsDay(deDay(dd1, 'up'), dd0 ? deDay(dd0, 'up') : null) + fd(dd1)) +
        _fuelKpi(T('aFRR Allemagne, baisse', 'aFRR Germany, down'), num(deDay(dd1, 'down'), 2), unit, vsDay(deDay(dd1, 'down'), dd0 ? deDay(dd0, 'down') : null) + fd(dd1));
    }
    if (faDays.length) {
      const f1 = faDays[faDays.length - 1], f0 = faDays[faDays.length - 2], g = (d, s) => d && frA[d] ? frA[d][s] : null;
      k += _fuelKpi(T('aFRR France, hausse', 'aFRR France, up'), num(g(f1, 'up'), 2), unit, vsDay(g(f1, 'up'), g(f0, 'up')) + fd(f1)) +
        _fuelKpi(T('aFRR France, baisse', 'aFRR France, down'), num(g(f1, 'down'), 2), unit, vsDay(g(f1, 'down'), g(f0, 'down')) + fd(f1));
    }
    $('res-kpis').innerHTML = k;

    // ── FCR France per block, and its daily average, both flat over their step ──
    const b = blocks(days, d => R.fcr_blocks[d]);
    const dayAvg = b.lab.map(l => frDay(l.slice(0, 10)));
    _fuelChart('res-fcr', { type: 'line', data: { labels: b.lab, datasets: [
      _fuelLineDs(T('FCR France, par bloc', 'FCR France, per block'), b.val, P.zone.FR, { pkSteps: true, borderWidth: 1.5 }),
      _fuelLineDs(T('Moyenne du jour', 'Day average'), dayAvg, P.reference, { pkSteps: true, borderWidth: 1.2, borderDash: [4, 3] }),
    ] }, options: _fuelOpts({ plugins: Object.assign(_fuelOpts().plugins, { tooltip: tip(unit), pkGuard: false, pkFresh: FRESH }), scales: { x: blockAxis(b.lab), y: _fuelAxis(unit, { beginAtZero: true }) } }) }, 'fcr-france-blocks');
    $('res-fcr-sub').textContent = T(`€/MW/h · prix de règlement français de l’enchère commune, un prix par bloc de 4 h · ${fd(days[0])} – ${fd(last)}`,
      `€/MW/h · French settlement price of the common auction, one price per 4-hour block · ${fd(days[0])} – ${fd(last)}`);

    // ── FCR by zone: the period against the period before ──
    const zs = Object.keys(ZONES).filter(z => days.some(d => eu[d] && eu[d].fcr && eu[d].fcr[z]));
    const zAvg = (ds, z) => avg(ds.flatMap(d => (eu[d] && eu[d].fcr && perH(eu[d].fcr[z])) || []));
    const cur = zs.map(z => zAvg(days, z)), bef = zs.map(z => prev.length ? zAvg(prev, z) : null);
    _fuelChart('res-zones', { type: 'bar', data: { labels: zs.map(z => T(ZONES[z][0], ZONES[z][1])), datasets: [
      { label: T(`${S.n} derniers jours`, `Last ${S.n} days`), data: cur.map(v => v == null ? null : +v.toFixed(2)), backgroundColor: zs.map(z => z === 'FR' ? P.zone.FR : 'rgba(141,153,174,.8)'), borderWidth: 0 },
      { label: T(`${S.n} jours d’avant`, `${S.n} days before`), data: bef.map(v => v == null ? null : +v.toFixed(2)), backgroundColor: 'rgba(141,153,174,.3)', borderWidth: 0 },
    ] }, options: _fuelOpts({ plugins: Object.assign(_fuelOpts().plugins, { tooltip: tip(unit), pkGuard: false, pkFresh: FRESH }), scales: { x: _fuelXAxis(), y: _fuelAxis(unit, { beginAtZero: true }) } }) }, 'fcr-by-zone');

    // ── aFRR Germany, up and down per block ──
    const dds = deDays.filter(d => d >= days[0]);
    // (11 Dec. 2026) these blocks are already in €/MW/h: the chart divided them by 4, the key figures did not
    const up = blocks(dds, d => eu[d].afrr_de.up, true), dn = blocks(dds, d => eu[d].afrr_de.down, true);
    _fuelChart('res-afrr-de', { type: 'line', data: { labels: up.lab, datasets: [
      _fuelLineDs(T('Hausse (aFRR+)', 'Up (aFRR+)'), up.val, P.price.up, { pkSteps: true }),
      _fuelLineDs(T('Baisse (aFRR−)', 'Down (aFRR−)'), dn.val, P.reference, { pkSteps: true }),
    ] }, options: _fuelOpts({ plugins: Object.assign(_fuelOpts().plugins, { tooltip: tip(unit), pkGuard: false, pkFresh: FRESH }), scales: { x: blockAxis(up.lab), y: _fuelAxis(unit, { beginAtZero: true }) } }) }, 'afrr-germany-blocks');

    // ── aFRR France, up and down per 4-hour block (mean of the hourly prices of RTE's daily auction), flat over the block ──
    const frB = R.afrr_blocks || {}, fds = Object.keys(frB).sort().filter(d => d >= days[0]), empty = $('res-afrr-fr-empty');
    const fu = blocks(fds, d => frB[d].up, true), fn = blocks(fds, d => frB[d].down, true);
    _fuelChart('res-afrr-fr', { type: 'line', data: { labels: fu.lab, datasets: [
      _fuelLineDs(T('Hausse (aFRR+)', 'Up (aFRR+)'), fu.val, P.price.up, { pkSteps: true }),
      _fuelLineDs(T('Baisse (aFRR−)', 'Down (aFRR−)'), fn.val, P.reference, { pkSteps: true }),
    ] }, options: _fuelOpts({ plugins: Object.assign(_fuelOpts().plugins, { tooltip: tip(unit), pkGuard: false, pkFresh: FRESH }), scales: { x: blockAxis(fu.lab), y: _fuelAxis(unit, { beginAtZero: true }) } }) }, 'afrr-france');
    const fsub = $('res-afrr-fr-sub');
    if (fsub) fsub.textContent = T('€/MW/h · prix de l’enchère journalière de RTE, par bloc de 4 heures', '€/MW/h · price of RTE’s daily auction, per 4-hour block') + (fds.length ? ' · ' + fd(fds[0]) + ' – ' + fd(fds[fds.length - 1]) : '');
    if (empty) {
      empty.hidden = !!fds.length;
      empty.textContent = faDays.length ? T('Pas de prix aFRR français sur cette période.', 'No French aFRR price over this period.')
        : T('Pas encore de prix aFRR français dans les données.', 'No French aFRR price in the data yet.');
    }

    const m = $('res-meth-body');
    if (m) m.innerHTML = T(
      '<p><b>FCR</b> (réserve primaire) : enchère commune européenne tenue la veille, 6 blocs de 4 heures par jour. Prix de règlement de chaque zone, en € par MW et par bloc, divisé par 4 pour l’avoir en €/MW/h. Source : regelleistung.net, export des résultats de chaque jour de livraison (depuis le 20 janv. 2026) ; pour la France avant ce jour, la publication de la même enchère par RTE.</p>' +
      '<p><b>FCR par zone</b> : moyenne des blocs de la période choisie, face à la même durée juste avant. Les zones couplées ont souvent le même prix ; un écart vient d’une limite d’échange entre elles.</p>' +
      '<p><b>aFRR Allemagne</b> : prix moyen des offres de capacité retenues, hausse et baisse séparées, par bloc de 4 heures (regelleistung.net).</p>' +
      '<p><b>aFRR France</b> : résultats de l’enchère journalière de capacité aFRR de RTE (Portail Services RTE, « Capacités d’équilibrage », données publiques), un prix par heure et par sens depuis le 1ᵉʳ janv. 2026. RTE le publie par MW et par pas de 15 minutes : × 4 = €/MW/h. Chiffre du jour = moyenne simple des heures ; bloc = moyenne de ses 4 heures. Hausse = le MW tenu prêt à produire plus, baisse = à produire moins.</p>' +
      '<p>Ce sont des prix de capacité (payés pour tenir le MW prêt), pas des prix d’énergie activée : ceux-ci sont dans la vue Activations. Ce qu’une batterie en tire : Flexibilité › Valeur d’une batterie, marché par marché.</p>',
      '<p><b>FCR</b> (primary reserve): common European auction held the day before, 6 blocks of 4 hours a day. Settlement price of each zone, in € per MW per block, divided by 4 to read it in €/MW/h. Source: regelleistung.net, results export of each delivery day (since 20 Jan. 2026); for France before that day, RTE’s publication of the same auction.</p>' +
      '<p><b>FCR by zone</b>: average of the blocks over the chosen period, against the same length just before. Coupled zones often share one price; a gap comes from an exchange limit between them.</p>' +
      '<p><b>aFRR Germany</b>: average price of the accepted capacity bids, up and down apart, per 4-hour block (regelleistung.net).</p>' +
      '<p><b>aFRR France</b>: results of RTE’s daily aFRR capacity auction (RTE Services Portal, “Capacités d’équilibrage”, public data), one price per hour and direction since 1 Jan. 2026. RTE publishes it per MW per 15-minute step: × 4 = €/MW/h. Day figure = plain mean of the hours; block = mean of its 4 hours. Up = the MW held ready to produce more, down = to produce less.</p>' +
      '<p>These are capacity prices (paid to hold the MW ready), not prices of activated energy: those are in the Activations view. What a battery earns from them: Flexibility › Battery value, market by market.</p>');
  }

  function render() { periodButtons(); return load().then(draw); }
  // on opening the page (js/news.js PAGE_LOADERS): drawn only when the Reserves view is the one shown
  function refresh() { const s = $('hs-imbalance-res'); if (s && s.style.display !== 'none') render(); }

  // the imbalance page's own filters (zone, day) belong to the Imbalance prices view; the period buttons to Reserves
  document.addEventListener('pk-view', e => {
    if (!e.detail || e.detail.key !== 'imbalance') return;
    const i = e.detail.index, c = $('imb-ctl'), p = $('res-per');
    if (c) c.style.display = i === 0 ? 'contents' : 'none';
    if (p) p.style.display = i === 1 ? '' : 'none';
    if (i === 1) render();
  });

  // open a page on one of its views, by the view's English name (a link between two pages' views, both ways)
  // a link opens the target view (named in English or on screen); `sec`: a section to bring into sight (6 Dec. 2026)
  window.pkGoView = function (route, view, sec) {
    route = String(route || '');
    if (route.includes('?')) location.hash = '#' + route; else if (window.pkGo) window.pkGo(route); else location.hash = '#' + route;
    const want = String(view || '').trim().toLowerCase(), en = t => String(window.pkEN ? pkEN(t.trim()) : t.trim()).toLowerCase();
    const root = () => { const pg = document.querySelector('main .page.active'); if (!pg) return null;
      return pg.id === 'page-prices' ? (pg.querySelector('.subdomain-panel.active') || pg) : pg; };
    let hit = null;
    const pick = () => { if (!want || hit) return; const r = root(); if (!r) return;
      const b = [...r.querySelectorAll('.pr-tabs-bar .tabs-nav .tab-btn, .pk-views .tab-btn, #go-tabs-nav .tab-btn')]
        .find(x => en(x.textContent) === want || x.textContent.trim().toLowerCase() === want);
      if (!b) return; hit = b; if (!b.classList.contains('active') || b.dataset.go) b.click(); };
    // after the page's code if it loads on first opening (js/pk-lazy.js)
    const after = (t, f) => (window.PKLazy ? PKLazy.idle() : Promise.resolve()).then(() => setTimeout(f, t));
    [150, 450, 1000, 1700].forEach(t => after(t, pick));
    const scroller = () => { const m = document.querySelector('main.main'); return m && m.scrollHeight > m.clientHeight + 4 ? m : null; };
    after(1800, () => {
      const s = document.getElementById(sec || (hit && hit.dataset.go) || '');
      const m = scroller();
      if (s && s.offsetParent !== null) {
        if (s.classList.contains('collapsed') && typeof window.toggleStrongSection === 'function') toggleStrongSection(s.id);
        const bar = document.querySelector('main .page.active .pr-tabs-sticky'), off = (bar ? bar.offsetHeight : 0) + 12;
        if (m) m.scrollTop += s.getBoundingClientRect().top - m.getBoundingClientRect().top - off;
        else window.scrollTo(0, Math.max(0, s.getBoundingClientRect().top + window.scrollY - off - 58));
        return;
      }
      if (m) m.scrollTop = 0;
      window.scrollTo(0, 0);
    });
  };
  document.addEventListener('click', e => {
    const a = e.target.closest('a[data-pk-go][data-pk-view]');
    if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault(); e.stopPropagation();
    window.pkGoView(a.dataset.pkGo, a.dataset.pkView, a.dataset.pkSec);
  });

  window.PKReserves = { render, refresh, load };
})();

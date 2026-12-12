// ════════════════════════════════════════════════════════════════════
// BETA · Électricité › Capacité (#markets/capacity), loaded by js/beta.js only when the beta is on.
// (owner, 6 Dec. 2026, plan « données de marché / valorisation », move 5) The price of capacity is market data: the OTC
// prices of French capacity guarantees get a page of their own in Électricité, after Prix à terme. The chart and the
// table are the ones the France page's Market tab drew (js/capacity-gc.js; that tab no longer draws them); what a
// battery earns from capacity stays in Flexibilité › Batteries › Mécanisme de capacité, linked both ways.
// The Day-ahead template: sticky bar (path, the registry's last trade), collapsible sections, key figures with their
// comparison (the last 90 days against the 90 days before, js/kpi-tone.js colours them), one source line per chart.
// Data: RTE's capacity guarantee registry on ODRÉ (open licence), read in the browser (_gcLoad, js/capacity-gc.js).
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  if (!window.PKBeta || !PKBeta.on) return;
  const main = document.querySelector('main.main'); if (!main) return;
  const EN = !!(window.PKI18n && PKI18n.lang === 'en');
  const T = (fr, en) => (EN ? en : fr);
  const LOC = EN ? 'en-GB' : 'fr-FR';
  const ok = v => v != null && isFinite(v);
  const nf = (v, d = 0) => !ok(v) ? '–' : Number(v).toLocaleString(LOC, { minimumFractionDigits: d, maximumFractionDigits: d });
  const sg = (v, d = 1) => !ok(v) ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v), d);
  // a change with its arrow, in % (js/kpi-tone.js: a rise red, a fall green, grey under 0.5 %)
  const chg = (a, b, vs) => ok(a) && ok(b) && b ? (Math.abs(a / b - 1) < 0.005 ? '= ' : a > b ? '▲ ' : '▼ ') + sg((a / b - 1) * 100, 1) + ' % ' + vs : '';
  const dmy = iso => iso ? new Date(iso + 'T12:00:00Z').toLocaleDateString(LOC, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';
  const PID = 'capgc';

  const chev = '<svg class="hist-section-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>';
  const ico = d => '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
  const sec = (id, icon, title, meta, body) => '<div class="hist-section hist-section-strong" id="' + id + '"><div class="hist-section-header open" onclick="toggleStrongSection(\'' + id + '\')">' +
    '<div class="hist-section-title">' + ico(icon) + title + '<span class="pk-hs-meta">' + meta + '</span></div>' + chev + '</div><div class="hist-section-body open" id="hs-body-' + id.slice(3) + '">' + body + '</div></div>';
  const kpi = (l, v, u, c, meta) => '<div class="kpi-card"><div class="kpi-label">' + l + '</div><div class="kpi-value">' + v + '<span class="kpi-unit">' + u + '</span></div><div class="kpi-chg">' + (c || '') + '</div>' + (meta ? '<div class="kpi-meta">' + meta + '</div>' : '') + '</div>';
  const xl = (route, view, label, s) => '<a href="#' + route + '" data-pk-go="' + route + '" data-pk-view="' + (view || '') + '"' + (s ? ' data-pk-sec="' + s + '"' : '') + '>' + label + ' ›</a>';

  const pg = document.createElement('div');
  pg.className = 'page'; pg.id = 'page-' + PID;
  pg.innerHTML = '<div class="pr-tabs-sticky"><div class="pr-tabs-bar">' +
    '<div class="pr-breadcrumb"><span class="pr-breadcrumb-parent pk-bc-static">' + T('Électricité', 'Power') + '</span><span class="pr-breadcrumb-sep">›</span><span class="pr-breadcrumb-current">' + T('Capacité', 'Capacity') + '</span></div>' +
    '<div class="pr-tabs-bar-filters"><span class="updated-badge" id="capgc-badge">' + T('Registre RTE', 'RTE registry') + '</span></div></div></div>' +
    sec('hs-capgc-prices', '<path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/>', T('Le prix de la capacité', 'The price of capacity'),
      T('garanties de capacité échangées de gré à gré, par année de livraison', 'capacity guarantees traded over the counter, by delivery year'),
      '<div class="kpi-strip fuel-kpis" id="capgc-kpis"></div>' +
      '<div class="chart-container fuel-card" style="margin-bottom:6px"><div class="fuel-card-head"><div><div class="table-title">' +
        T('Prix des garanties de capacité · par année de livraison', 'Capacity guarantee prices · by delivery year') + '</div><div class="fuel-card-sub" id="capgc-sub">' +
        T('Prix moyen du mois pondéré par les volumes, €/MW/an, échelle logarithmique · barres : volume échangé', 'Volume-weighted monthly price, €/MW/year, log scale · bars: volume traded') + '</div></div>' +
        '<span class="source-badge">' + T('Registre RTE (ODRÉ)', 'RTE registry (ODRÉ)') + '</span></div>' +
        '<div style="position:relative;height:320px"><canvas id="fr-chart-gc" style="width:100%;height:320px"></canvas></div>' +
        '<div class="fuel-note" style="margin-bottom:0">' + T('Source : registre des garanties de capacité de RTE (ODRÉ) · une courbe par année de livraison.', 'Source: RTE capacity guarantee registry (ODRÉ) · one line per delivery year.') + '</div></div>' +
      '<div class="pk-xlink pk-xlinks">' + xl('markets/bess', T('Mécanisme de capacité', 'Capacity mechanism'), T('Ce que la capacité rapporte à une batterie (Batteries › Mécanisme de capacité)', 'What capacity earns a battery (Batteries › Capacity mechanism)')) +
        xl('intel/regulation?m=capa-new', '', T('La réforme du 1er novembre 2026 (Évolutions)', 'The reform of 1 November 2026 (Events)')) + '</div>') +
    sec('hs-capgc-years', '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 10v10"/>', T('Par année de livraison', 'By delivery year'),
      T('transactions, volume et prix moyen', 'trades, volume and average price'),
      '<div id="fr-gc-table"></div>' +
      '<details class="pk-meth"><summary>' + T('Méthode et sources', 'Method and sources') + '</summary><div class="pk-meth-b">' +
      T('<p>Registre des garanties de capacité tenu par RTE, publié sur ODRÉ (licence ouverte) et lu à chaque visite : chaque transaction de gré à gré déclarée (contreparties anonymisées par RTE), avec sa date de saisie, son année de livraison, sa quantité de garanties et, si elle est à prix fixe, son prix par garantie. Une garantie vaut 0,1 MW de capacité certifiée : prix en €/MW/an = prix par garantie ÷ 0,1.</p>' +
        '<p>Prix du mois = moyenne des prix des transactions à prix fixe, pondérée par leurs volumes (MW). Les transactions indexées, sans prix fixe, comptent dans les volumes seulement. Chiffres clés : les 90 jours qui finissent à la dernière transaction du registre, face aux 90 jours d’avant.</p>' +
        '<p>Le registre suit le mécanisme décentralisé, celui des fournisseurs. Depuis le 1er novembre 2026, RTE achète seul la capacité par enchères centralisées (voir Évolutions) ; leurs résultats ne sont pas dans ce registre.</p>',
        '<p>Capacity guarantee registry kept by RTE, published on ODRÉ (open licence) and read at each visit: every declared over-the-counter trade (parties anonymised by RTE), with its entry date, delivery year, number of guarantees and, for a fixed-price trade, its price per guarantee. One guarantee is 0.1 MW of certified capacity: price in €/MW/year = price per guarantee ÷ 0.1.</p>' +
        '<p>Price of the month = mean of the fixed-price trades’ prices, weighted by their volumes (MW). Indexed trades without a fixed price count in the volumes only. Key figures: the 90 days ending at the registry’s last trade, against the 90 days before.</p>' +
        '<p>The registry follows the decentralised mechanism, the suppliers’ one. Since 1 November 2026 RTE alone buys capacity through central auctions (see Events); their results are not in this registry.</p>') +
      '</div></details>');
  main.appendChild(pg);

  // ── key figures: the last 90 days of the registry against the 90 days before ──
  async function kpis() {
    const rows = typeof _gcLoad === 'function' ? await _gcLoad() : null, host = document.getElementById('capgc-kpis'); if (!host) return;
    if (!rows || !rows.length) { host.innerHTML = '<div class="fuel-note" style="grid-column:1/-1">' + (typeof GC_STOPPED === 'function' ? GC_STOPPED() : T('Registre de capacité indisponible.', 'Capacity registry not available.')) + '</div>'; return; }
    const last = rows.reduce((m, r) => r.d > m ? r.d : m, ''), day = n => new Date(Date.parse(last) - n * 864e5).toISOString().slice(0, 10);
    const c1 = day(90), c0 = day(180);
    const cur = rows.filter(r => r.d > c1), pre = rows.filter(r => r.d > c0 && r.d <= c1);
    const vw = a => { const p = a.filter(r => r.price != null), w = p.reduce((s, r) => s + r.mw, 0); return w ? p.reduce((s, r) => s + r.mw * r.price, 0) / w : null; };
    const gw = a => a.reduce((s, r) => s + r.mw, 0) / 1000;
    const vs = T('vs 90 j avant', 'vs 90 d before');
    // the two latest delivery years traded at a fixed price in the last 90 days
    const ys = [...new Set(cur.filter(r => r.price != null).map(r => r.y))].sort().slice(-2);
    const yc = ys.map(y => { const a = cur.filter(r => r.y === y), b = pre.filter(r => r.y === y);
      return kpi(T('Livraison ', 'Delivery ') + y + T(' · prix moyen 90 j', ' · average price 90 d'), nf(vw(a)), T('€/MW/an', '€/MW/year'), chg(vw(a), vw(b), vs),
        nf(a.length) + T(' transactions · ', ' trades · ') + nf(gw(a), 1) + ' GW'); });
    host.innerHTML = yc.join('') +
      kpi(T('Volume échangé · 90 j', 'Volume traded · 90 d'), nf(gw(cur), 1), 'GW', chg(gw(cur), gw(pre), vs), T('toutes années de livraison', 'all delivery years')) +
      kpi(T('Transactions · 90 j', 'Trades · 90 d'), nf(cur.length), '', chg(cur.length, pre.length, vs), T('dernière le ', 'last on ') + dmy(last));
    const b = document.getElementById('capgc-badge'); if (b) b.textContent = T('Registre RTE · dernière transaction ', 'RTE registry · last trade ') + dmy(last);
    if (window.PKTone) setTimeout(() => PKTone.run(), 50);
  }

  // in the beta the chart lives on this page (outside it, on the former France dashboard)
  const own = () => { const w = window.PKW && PKW.get && PKW.get('fr-capacity-gc'); if (w) w.page = PID; };
  own(); window.addEventListener('load', own);
  let done = false;
  const run = () => {
    if (done || !pg.classList.contains('active')) return; done = true;
    if (!(window.PKW && PKW.get && PKW.get('fr-capacity-gc')) && typeof renderCapacityGcStopped === 'function') renderCapacityGcStopped('fr-chart-gc');
    if (window.PKW && PKW.get && PKW.get('fr-capacity-gc')) PKW.draw('fr-capacity-gc', 'fr-chart-gc', {}).then(r => { const s = document.getElementById('capgc-sub'); if (s && r && r.sub) s.textContent = T('Prix moyen du mois pondéré par les volumes, €/MW/an, échelle logarithmique · barres : volume échangé · ', 'Volume-weighted monthly price, €/MW/year, log scale · bars: volume traded · ') + r.sub; });
    if (typeof renderCapacityGcTable === 'function') renderCapacityGcTable('fr-gc-table', true);
    kpis();
  };
  // ── Methodology (owner, 6 Dec. 2026): the capacity page and the overview's Balancing card exist only in the beta, so their
  // paragraphs are added to Methodology by the beta (after Balancing › Reserves, in each language), not carried by every visit ──
  function meth() {
    const ps = [...document.querySelectorAll('#page-methodology p.meth-p, p.meth-p')];
    const at = (lead, html) => { const r = ps.find(p => { const s = p.querySelector('strong'); return s && s.textContent.trim() === lead; }); if (!r || document.getElementById(html[0][0])) return;
      r.insertAdjacentHTML('afterend', html.map(([id, h]) => '<p class="meth-p"' + (id ? ' id="' + id + '"' : '') + '>' + h + '</p>').join('')); };
    at('Balancing › Reserves', [["meth-capacity", "<strong>Power › Capacity</strong> (6 Dec. 2026): the prices of French capacity guarantees traded over the counter, from RTE’s capacity guarantee registry on ODRÉ (open licence), read at each visit. One guarantee is 0.1 MW of certified capacity, so the price in €/MW/year is the registry price per guarantee ÷ 0.1. The price of a month is the mean of the fixed-price trades of each delivery year, weighted by their volumes; indexed trades without a fixed price count in the volumes only. Key figures: the 90 days ending at the registry’s last trade against the 90 days before. The registry follows the decentralised mechanism; since 1 November 2026 RTE alone buys capacity through central auctions, whose results are not in it. What capacity earns a battery is in Batteries › Capacity mechanism."], [null, "<strong>Power overview › Balancing card</strong> (6 Dec. 2026): the daily average of the French imbalance price PRE− (deficit), against the day before, with PRE+ and the day-ahead of the same day (ENTSO-E A85, the page Balancing › Imbalance prices). The imbalance cost of a wind or solar park, which this card showed before, is in Renewables &amp; PPA › PPA benchmark › Imbalance cost."]]);
    at('Équilibrage › Réserves', [["meth-capacity-fr", "<strong>Électricité › Capacité</strong> (6 déc. 2026) : les prix des garanties de capacité françaises échangées de gré à gré, tirés du registre des garanties de capacité de RTE sur ODRÉ (licence ouverte), lu à chaque visite. Une garantie vaut 0,1 MW de capacité certifiée : le prix en €/MW/an est le prix d’une garantie au registre ÷ 0,1. Le prix d’un mois est la moyenne des prix des transactions à prix fixe de chaque année de livraison, pondérée par leurs volumes ; les transactions indexées, sans prix fixe, ne comptent que dans les volumes. Chiffres clés : les 90 jours qui finissent à la dernière transaction du registre face aux 90 jours d’avant. Le registre suit le mécanisme décentralisé ; depuis le 1er novembre 2026, RTE achète seul la capacité par enchères centralisées, dont les résultats n’y sont pas. Ce que la capacité rapporte à une batterie est dans Batteries › Mécanisme de capacité."], [null, "<strong>Électricité › Vue d’ensemble, carte Équilibrage</strong> (6 déc. 2026) : la moyenne du jour du prix des écarts France PRE− (déficit), face à la veille, avec PRE+ et le day-ahead du même jour (ENTSO-E A85, la page Équilibrage › Prix des écarts). Le coût des écarts d’un parc éolien ou solaire, que la carte montrait avant, est dans Renouvelables &amp; PPA › Référence PPA › Coût des écarts."]]);
  }
  window.addEventListener('load', () => setTimeout(meth, 0));
  new MutationObserver(run).observe(pg, { attributes: true, attributeFilter: ['class'] });
  window.addEventListener('load', () => setTimeout(run, 50));
})();

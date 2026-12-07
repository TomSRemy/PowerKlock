// ════════════════════════════════════════════════════════════════════
// BETA · links between the pages used together (owner, 6 Dec. 2026, plan « données de marché / valorisation »: every
// pair of the audit's section (b), both ways). Each link opens the target page ON the view that answers, through
// window.pkGoView (js/reserves.js); its text says where it leads (Page › View). A row of links sits at the top of the
// block it belongs to (.pk-xlink, right-aligned, small). Loaded by js/beta.js only when the beta is on.
// Links written elsewhere: Batteries › Reserves ↔ Équilibrage › Réserves and the Revenue streams table (index.html),
// Régions ↔ Capture › Par région (js/beta-regions.js), Capacité → Batteries and Évolutions (js/beta-capacity.js),
// Référence PPA › Coût des écarts → Équilibrage (js/beta-ppa-ref.js).
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  if (!window.PKBeta || !PKBeta.on) return;
  const EN = !!(window.PKI18n && PKI18n.lang === 'en');
  const T = (fr, en) => (EN ? en : fr);
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // one link: [route, view (French, English: the tab's text on screen), label (French, English), section to bring into sight]
  const L = (route, vfr, ven, lfr, len, sec) => ({ route, view: vfr == null ? '' : T(vfr, ven), label: T(lfr, len), sec });
  const a = l => '<a href="#' + l.route + '" data-pk-go="' + l.route + '" data-pk-view="' + esc(l.view) + '"' + (l.sec ? ' data-pk-sec="' + l.sec + '"' : '') + '>' + esc(l.label) + ' ›</a>';
  const row = (id, links) => '<div class="pk-xlink pk-xlinks" data-pkx="' + id + '">' + links.map(a).join('') + '</div>';
  // where: a function giving [element, position] ('afterbegin', 'beforeend', 'afterend', 'beforebegin')
  const body = id => () => [$(id), 'afterbegin'];
  const card = cid => () => { const c = $(cid); return [c && c.closest('.chart-container'), 'beforeend']; };   // inside the card: a grid keeps its cells

  const DA_DAILY = ['Quotidien', 'Daily'], DA_HIST = ['Historique', 'Historical'], CAPT = ['Taux de capture', 'Capture rates'], M0V = ['M0 et appels d’offres', 'M0 & tenders'];
  const PLACES = [
    // Capture ↔ Day-ahead › Historique ; Capture › Cannibalisation ↔ Prix négatifs
    ['cap-da', body('hs-body-renewables-1'), [L('markets/spot', ...DA_HIST, 'L’historique des prix day-ahead derrière ces taux (Day-ahead › Historique)', 'The day-ahead price history behind these rates (Day-ahead › Historical)')]],
    ['cap-neg', body('hs-body-renewables-cannib'), [L('markets/spot/negative', 'Prix', 'Prices', 'Les heures à prix négatif, qui creusent la capture (Prix négatifs)', 'The negative-price hours that dig into capture (Negative prices)')]],
    ['da-hist', () => [document.querySelector('[data-subdomain-panel="da"] [data-tab-panel="historical"]'), 'afterbegin'],
      [L('renewables/capture', ...CAPT, 'Ce que l’éolien et le solaire captent de ces prix (Capture › Taux de capture)', 'What wind and solar capture of these prices (Capture › Capture rates)')]],
    // Day-ahead › Quotidien ↔ M0 ; ↔ Batteries › Valeur day-ahead
    ['da-daily', () => [document.querySelector('[data-subdomain-panel="da"] [data-tab-panel="daily"]'), 'afterbegin'],
      [L('renewables/m0', ...M0V, 'Le M0 du mois, tiré de ces prix (M0 & appels d’offres)', 'The month’s M0, drawn from these prices (M0 & tenders)'),
        L('markets/bess', 'Valeur day-ahead', 'Day-ahead value', 'Ce que ces prix rapportent à une batterie (Batteries › Valeur day-ahead)', 'What these prices earn a battery (Batteries › Day-ahead value)')]],
    // Prix négatifs → Capture › Cannibalisation (view « Prix ») ; Production à prix négatif ↔ M0
    ['neg-cap', () => { const b = document.querySelector('[data-subdomain-panel="negative"] .pkb-ntabs'); return [b, 'afterend']; },
      [L('renewables/capture', ...CAPT, 'Comment ces heures cannibalisent la valeur du solaire (Capture › Cannibalisation)', 'How these hours cannibalise solar’s value (Capture › Cannibalisation)', 'hs-renewables-cannib')]],
    ['neg-m0', () => { const k = $('flex-kpis'), pn = document.querySelector('[data-subdomain-panel="negative"]'), p = k && pn && [...pn.children].find(c => c.contains(k)); return [p, 'afterbegin']; },
      [L('renewables/m0', ...M0V, 'Le M0 des contrats CRE, qui ne paie pas les heures sous 0 € (M0 & appels d’offres)', 'The M0 of CRE contracts, which pays no hour below 0 € (M0 & tenders)')]],
    // M0 → Day-ahead, Prix à terme, Production à prix négatif ; coût public ↔ GO › Enchères France
    ['m0', body('hs-body-renewables-2'),
      [L('markets/spot', ...DA_DAILY, 'Les prix day-ahead qui font le M0 (Day-ahead › Quotidien)', 'The day-ahead prices that make the M0 (Day-ahead › Daily)'),
        L('markets/forwards', '', '', 'Les forwards derrière le M0 estimé des mois à venir (Prix à terme)', 'The forwards behind the estimated M0 of the months ahead (Forwards)'),
        L('markets/spot/negative', 'Production à prix négatif', 'Output at negative prices', 'Qui produit encore sous 0 € (Prix négatifs › Production à prix négatif)', 'Who still produces below 0 € (Negative prices › Output at negative prices)')]],
    ['m0-cspe', card('ren-cspe'), [L('markets/go/auctions', 'Enchères France', 'France auctions', 'Les garanties d’origine des parcs soutenus, vendues aux enchères par l’État (GO › Enchères France)', 'Guarantees of origin of supported parks, auctioned by the State (GO › France auctions)')]],
    // Prix à terme → M0, capture forward, Référence PPA, indice BESS, capacité
    ['fwd', body('hs-body-prfwd-board'),
      [L('renewables/m0', ...M0V, 'Le M0 estimé des mois à venir (M0)', 'The estimated M0 of the months ahead (M0)'),
        L('renewables/capture', 'Capture forward', 'Forward capture', 'Les prix captés à terme (Capture › Capture forward)', 'Forward capture prices (Capture › Forward capture)'),
        L('renewables/ppa-ref', 'Prix de référence', 'Reference price', 'Le PPA de référence tiré de ces Cal (Référence PPA)', 'The PPA benchmark drawn from these Cal (PPA benchmark)'),
        L('tools/bess-index', 'Indice', 'Index', 'L’indice BESS à terme, rejoué sur ces Cal (Indice BESS)', 'The forward BESS index, replayed on these Cal (BESS index)')]],
    ['capfwd', body('hs-body-renewables-capfwd'), [L('markets/forwards', '', '', 'Les prix à terme utilisés (Prix à terme)', 'The forward prices used (Forwards)')]],
    // Référence PPA → Prix à terme, GO
    ['ppa-ref', () => [document.querySelector('#ppr-s-ref .hist-section-body'), 'afterbegin'],
      [L('markets/forwards', '', '', 'Les Cal du forward pondéré (Prix à terme)', 'The Cal of the weighted forward (Forwards)'),
        L('markets/go', 'Prix Europe', 'EU prices', 'Le prix des garanties d’origine compté dans le PPA (Garanties d’origine)', 'The guarantee of origin price counted in the PPA (Guarantees of origin)')]],
    // GO › Prix Europe → Référence PPA ; GO › Enchères France → Régions, coût public (M0)
    ['go-eu', body('hs-body-go-eu'), [L('renewables/ppa-ref', 'Prix de référence', 'Reference price', 'La valeur GO comptée dans le PPA de référence (Référence PPA)', 'The GO value counted in the PPA benchmark (PPA benchmark)')]],
    ['go-fr', body('hs-body-go-fr'),
      [L('system/france/regions', 'Vue d\'ensemble', 'Overview', 'La production et la consommation des régions (Système › Régions)', 'The regions’ generation and consumption (System › Regions)'),
        L('renewables/m0', ...M0V, 'Le coût public du soutien aux renouvelables (M0 › coût public)', 'The public cost of renewable support (M0 › public cost)', 'ren-cspe')]],
    // Empreinte carbone → GO
    ['cf-go', body('hs-body-cf-report'), [L('markets/go', 'Prix Europe', 'EU prices', 'Le prix des garanties d’origine, pour une déclaration market-based (Garanties d’origine)', 'The price of guarantees of origin, for a market-based report (Guarantees of origin)')]],
    // Batteries › Mécanisme de capacité ↔ Capacité, → Évolutions (réforme du 1er novembre 2026)
    ['bess-cm', body('hs-body-bess-cm'),
      [L('markets/capacity', '', '', 'Le prix des garanties de capacité échangées (Électricité › Capacité)', 'The price of traded capacity guarantees (Power › Capacity)'),
        L('intel/regulation?m=capa-new', '', '', 'La réforme du 1er novembre 2026 (Évolutions)', 'The reform of 1 November 2026 (Events)')]],
    // Spark & dark ↔ Gaz & CO₂ › Prix spot, → Day-ahead
    ['spark', body('hs-body-spark-0'),
      [L('markets/fuels', 'Gaz et carbone', 'Gas & carbon', 'Les prix du gaz et du CO₂ qui font le coût (Prix spot)', 'The gas and CO₂ prices behind the cost (Fuel spot prices)'),
        L('markets/spot', ...DA_DAILY, 'Le prix day-ahead face auquel la marge se calcule (Day-ahead › Quotidien)', 'The day-ahead price the margin is taken against (Day-ahead › Daily)')]],
    ['fuels', body('hs-body-eua-0'), [L('markets/fuels/spreads', ...DA_DAILY, 'La marge d’une centrale à gaz ou à charbon à ces prix (Spark & dark spreads)', 'A gas or coal plant’s margin at these prices (Spark & dark spreads)')]],
    // Équilibrage › Prix des écarts → Référence PPA › Coût des écarts ; Réserves → Pricer BOA
    ['imb', body('hs-body-imbalance-0'), [L('renewables/ppa-ref', 'Coût des écarts', 'Imbalance cost', 'Ce que ces écarts coûtent à un parc éolien ou solaire (Référence PPA › Coût des écarts)', 'What these imbalances cost a wind or solar park (PPA benchmark › Imbalance cost)')]],
    ['imb-res', body('hs-body-imbalance-res'), [L('tools/boa', 'Entrées et résultat', 'Inputs & result', 'Ces prix dans le contrat d’une batterie (Pricer BOA)', 'These prices in a battery’s contract (BOA pricer)')]],
    ['boa', body('hs-body-bess-boa-in'), [L('markets/spot/imbalance', 'Réserves', 'Reserves', 'Les prix des réserves FCR et aFRR (Équilibrage › Réserves)', 'FCR and aFRR reserve prices (Balancing › Reserves)')]],
    // Indice BESS → Prix à terme
    ['bess-idx', body('hs-body-bess-idx'), [L('markets/forwards', '', '', 'Les prix à terme sur lesquels l’indice est rejoué (Prix à terme)', 'The forward prices the index is replayed on (Forwards)')]],
    // Spreads batterie → Batteries › Valeur day-ahead (the TB1–TB4 chart is drawn here only)
    ['spread', body('hs-body-spread-bess'), [L('markets/bess', 'Valeur day-ahead', 'Day-ahead value', 'Ce que ces écarts rapportent à une batterie (Batteries › Valeur day-ahead)', 'What these spreads earn a battery (Batteries › Day-ahead value)')]],
    // Mix de production › STEP et batteries ↔ Batteries
    ['gm-flex', card('gm-fr-flex'), [L('markets/bess', 'Valeur day-ahead', 'Day-ahead value', 'Ce que vaut une batterie sur le day-ahead (Batteries › Valeur day-ahead)', 'What a battery is worth on the day-ahead (Batteries › Day-ahead value)')]],
    ['bess-gm', body('hs-body-bess-eu'), [L('system/generation', ...DA_DAILY, 'Les STEP et les batteries dans le mix français (Mix de production › France en détail)', 'Pumped storage and batteries in the French mix (Generation mix › France in detail)', 'hs-gm-frdetail')]],
  ];
  function place() {
    let left = 0;
    PLACES.forEach(([id, where, links]) => {
      if (document.querySelector('[data-pkx="' + id + '"]')) return;
      const [el, pos] = where(); if (!el) { left++; return; }
      el.insertAdjacentHTML(pos, row(id, links));
    });
    return left;
  }
  // the pages are built at different times (the beta's own pages, the views, the France detail of the mix): try again
  let n = 0;
  const run = () => { if (place() && n++ < 20) setTimeout(run, 500); };
  if (document.readyState === 'complete') setTimeout(run, 300); else window.addEventListener('load', () => setTimeout(run, 300));
  window.PKLinks = { place, PLACES: PLACES.map(p => p[0]) };
})();

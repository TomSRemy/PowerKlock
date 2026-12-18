// ════════════════════════════════════════════════════════════════════
// BETA SHELL — loaded by js/beta.js only when the beta is on.
// The same pages, charts and data as the current site, found another way:
//   · a menu by job: a rail of 8 sections (Home, Market, Renewables & PPA,
//     Flexibility & BESS, Power system, Analysis, Intelligence, Data & method;
//     brief of 25 Nov. 2026: Tools and Infographics are spread among them),
//     and the pages of the chosen section beside it, never folded;
//   · a search field in the top bar (the quick search, Ctrl+K);
//   · on every page: the path Section › Page in the sticky bar, then the
//     page's name, one sentence on what it answers and
//     "see also" links to the pages used with it;
//   · a site map page (#sitemap) listing every page and its views;
//   · the origination line on Today (PPA reference price, capture, M0,
//     battery value) and one chart grid.
// Nothing is removed: every address of the current site still opens the
// same page (scripts/inventory_site.py --beta proves it view by view).
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  if (!window.PKBeta || !PKBeta.on) return;
  const nav = document.getElementById('sidebar');
  const main = document.querySelector('main.main');
  if (!nav || !main) return;
  const EN = !!(window.PKI18n && PKI18n.lang === 'en');
  const T = (fr, en) => (EN ? en : fr);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const svg = d => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';

  // ── the site by job. P(route, fr, en, template, what the page answers fr, en); G(group fr, en, pages) ──
  // templates: dash = dashboard, ana = analysis, tool = tool or reference
  const P = (r, fr, en, tpl, dfr, den) => ({ r, fr, en, tpl, dfr, den });
  const G = (fr, en, pages) => ({ group: true, fr, en, pages });
  // (owner, note 49) the menu gives the PAGES, the tabs of the bar (.pr-tabs-bar) give the VIEWS of one page, and nothing
  // is in both places: no menu entry opens a tab, no row of tabs under a title leads to other pages.
  // Some pages of the menu are a part of one page of the site (the same HTML, other views): SPLIT names, for each of
  // these addresses, the views (English labels) it shows; the page's other views belong to the other addresses.
  const SPLIT = {
    'renewables/production': ['Daily'],
    'renewables/capture': ['Capture rates', 'Forward capture', 'Compare countries', 'By region'],
    'renewables/m0': ['M0 & tenders'],
    'markets/bess': ['Europe', 'Day-ahead value', 'Reserves', 'Revenue streams', 'Capacity mechanism', 'Method'],
    'tools/bess-index': ['Index'],
    'system/weather': ['Daily', '5-week outlook'],
    'system/weather/hydro': ['Hydro reservoirs'],
  };
  const IA = [
    { id: 'home', fr: 'Accueil', en: 'Home', icon: svg('<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v10h13V10"/><path d="M10 20v-5h4v5"/>'),
      dfr: 'Le marché du jour et vos propres tableaux.', den: 'Today’s market and your own boards.', items: [
        P('home', 'Accueil', 'Home', 'dash', 'Le point du matin, les repères de l’originateur et une carte par rubrique, avec son chiffre clé et un graphique du site.', 'The morning point, the originator’s benchmarks and one card per section, with its key figure and one of the site’s charts.'),
        P('today', 'Aujourd’hui', 'Today', 'dash', 'Le point du matin : spot France et Europe, forwards, gaz, carbone, fondamentaux, actualités, et les repères de l’originateur.', 'The morning brief: French and European spot, forwards, gas, carbon, fundamentals, news, and the originator’s benchmarks.'),
        P('dashboards', 'Mes tableaux de bord', 'My dashboards', 'dash', 'Vos tableaux composés avec les graphiques et les chiffres de tout le site, à partager par lien.', 'Your own boards built from any chart or figure of the site, shared by link.'),
      ] },
    { id: 'elec', fr: 'Électricité', en: 'Power', icon: svg('<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z"/>'),
      dfr: 'Le prix de l’électricité, au comptant et à terme, l’équilibrage et la capacité, en France et en Europe.', den: 'The price of power, spot and forward, balancing and capacity, in France and Europe.', items: [
        P('markets/spot/overview', 'Vue d’ensemble', 'Overview', 'dash', 'Ce qui a bougé, puis une carte par page : le chiffre clé, sa variation, une courbe et sa source ; les graphiques clés en dessous.', 'What moved, then one card per page: the key figure, its change, a curve and its source; the key charts below.'),
        P('markets/spot', 'Day-ahead', 'Day-ahead', 'ana', 'Les prix day-ahead de toutes les zones pour un jour de livraison, puis l’historique et la comparaison de zones.', 'Day-ahead prices of every zone for a delivery day, then history and zone comparison.'),
        P('markets/spot/imbalance', 'Équilibrage', 'Balancing', 'ana', 'Le prix des écarts face au day-ahead, le prix des réserves (FCR, aFRR) et les activations mFRR.', 'Imbalance prices against day-ahead, reserve prices (FCR, aFRR) and mFRR activations.'),
        P('markets/spot/negative', 'Prix négatifs', 'Negative prices', 'ana', 'Heures à prix négatif par zone : le jour, la période, les profils et la prévision.', 'Negative-price hours by zone: the day, the period, the profiles and the forecast.'),
        P('markets/forwards', 'Prix à terme', 'Forwards', 'ana', 'La courbe à terme de la France et de ses voisins : tableau des échéances, comparaison, contrats calendaires.', 'The forward curve of France and its neighbours: board of maturities, comparison, calendar contracts.'),
        // (owner, 6 Dec. 2026, plan « données de marché / valorisation », move 5) the price of capacity is market data: a page of its own
        P('markets/capacity', 'Capacité', 'Capacity', 'ana', 'Le prix des garanties de capacité françaises échangées de gré à gré, par année de livraison, et les volumes échangés (registre RTE).', 'The price of French capacity guarantees traded over the counter, by delivery year, and the traded volumes (RTE registry).'),
      ] },
    { id: 'fuels', fr: 'Gaz & CO₂', en: 'Gas & CO₂', lfr: 'Gaz, carbone, pétrole', len: 'Gas, carbon & oil', icon: svg('<path d="M12 3c3 4 6 6.5 6 10.5A6 6 0 0 1 6 13.5C6 10 8 8.5 9 6c1 2 2 3 3 3.5C12 7 12 5 12 3z"/>'),
      dfr: 'Gaz, quotas de CO₂, charbon et pétrole, au comptant et à terme, et la marge des centrales.', den: 'Gas, CO₂ allowances, coal and oil, spot and forward, and power plants’ margins.', items: [
        P('fuels/overview', 'Vue d’ensemble', 'Overview', 'dash', 'Ce qui a bougé, puis une carte par page : le chiffre clé, sa variation, une courbe et sa source ; les graphiques clés en dessous.', 'What moved, then one card per page: the key figure, its change, a curve and its source; the key charts below.'),
        P('markets/fuels', 'Prix spot', 'Fuel spot prices', 'ana', 'Gaz TTF, quotas EUA, charbon et pétrole : niveaux du jour et historique.', 'TTF gas, EUA allowances, coal and oil: today’s levels and history.'),
        P('markets/fuels/forwards', 'Prix à terme', 'Forwards', 'ana', 'Courbes à terme du gaz et du carbone, contrats et cotations TTF.', 'Gas and carbon forward curves, TTF contracts and settlements.'),
        P('markets/fuels/spreads', 'Spark & dark spreads', 'Spark & dark spreads', 'ana', 'Marge d’une centrale à gaz ou à charbon, par zone, au jour le jour et dans le temps.', 'Margin of a gas or coal plant, by zone, day by day and over time.'),
      ] },
    { id: 'ren', fr: 'ENR & PPA', en: 'RES & PPA', lfr: 'Renouvelables & PPA', len: 'Renewables & PPA', icon: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
      dfr: 'Ce que vaut la production renouvelable : capture, M0, garanties d’origine, parc installé.', den: 'What renewable output is worth: capture, M0, guarantees of origin, installed fleet.', items: [
        P('renewables/overview', 'Vue d’ensemble', 'Overview', 'dash', 'Ce qui a bougé, puis une carte par page : le chiffre clé, sa variation, une courbe et sa source ; les graphiques clés en dessous.', 'What moved, then one card per page: the key figure, its change, a curve and its source; the key charts below.'),
        P('renewables/ppa-ref', 'Référence PPA', 'PPA benchmark', 'ana', 'Le prix d’un PPA France pay-as-produced, solaire et éolien, recalculé chaque jour par le pricer du site : son niveau, ce qui le fait bouger, ce qui le rend incertain et le coût des écarts qu’il porte.', 'The price of a French pay-as-produced PPA, solar and wind, recomputed every day by the site’s pricer: its level, what moves it, what makes it uncertain and the imbalance cost it carries.'),
        P('renewables/capture', 'Capture & cannibalisation', 'Capture & cannibalisation', 'ana', 'Taux de capture du solaire et de l’éolien, cannibalisation, capture forward, comparaison des pays et des régions françaises.', 'Solar and wind capture rates, cannibalisation, forward capture, comparison of countries and of French regions.'),
        P('renewables/m0', 'M0 & appels d’offres CRE', 'M0 & CRE tenders', 'ana', 'Le prix de marché de référence M0, estimé avant la publication de la CRE, et les résultats des appels d’offres.', 'The M0 reference market price, estimated before the CRE publishes it, and tender results.'),
        // (note 49) one page, two views in the bar: Prix Europe, Enchères France (#markets/go/auctions opens the second)
        P('markets/go', 'Garanties d’origine', 'Guarantees of origin', 'ana', 'Prix européens des garanties d’origine par millésime et par technologie, et résultats mensuels des enchères françaises (EEX).', 'European guarantee of origin prices by vintage and technology, and monthly results of the French auctions (EEX).'),
        P('renewables/capacity', 'Capacité installée', 'Installed capacity', 'ana', 'Le parc installé par filière et par pays, année par année et en comparaison.', 'Installed fleet by technology and country, year by year and compared.'),
        // (note 49) a page of its own: the Daily view of the renewables page, no longer a tab of Capture
        P('renewables/production', 'Production ENR et prévision vs réalisé', 'RES output and forecast vs actual', 'ana', 'Production éolienne et solaire du jour face au prix, et la prévision de la veille face au réalisé.', 'Today’s wind and solar output against the price, and the day-ahead forecast against the actual.'),
      ] },
    { id: 'flex', fr: 'Flexibilité', en: 'Flexibility', lfr: 'Flexibilité & BESS', len: 'Flexibility & BESS', icon: svg('<rect x="2.5" y="7" width="16.5" height="10" rx="2"/><path d="M22 10.5v3"/><path d="M11.5 9.2 9 12.3h3.6L10 15"/>'),
      dfr: 'Ce que vaut la flexibilité : spreads batterie, indice BESS et revenus d’une batterie (day-ahead, réserves, capacité). Les prix des réserves et de la capacité sont dans Électricité.', den: 'What flexibility is worth: battery spreads, BESS index and a battery’s revenues (day-ahead, reserves, capacity). Reserve and capacity prices are under Power.', items: [
        P('flex/overview', 'Vue d’ensemble', 'Overview', 'dash', 'Ce qui a bougé, puis une carte par page : le chiffre clé, sa variation, une courbe et sa source ; les graphiques clés en dessous.', 'What moved, then one card per page: the key figure, its change, a curve and its source; the key charts below.'),
        P('markets/spot/spread', 'Spreads batterie (TB1–TB4)', 'Battery spreads (TB1–TB4)', 'ana', 'Écarts de prix dans la journée : spreads batterie TB1 à TB4 et spread intrajournalier.', 'Price spreads within the day: battery spreads TB1 to TB4 and the intraday spread.'),
        // (note 49) a page of its own: the Index view of the battery page, no longer a tab of Batteries
        P('tools/bess-index', 'Indice BESS', 'BESS index', 'ana', 'L’indice PowerKlock de la valeur d’une batterie, mois par mois.', 'The PowerKlock index of a battery’s value, month by month.'),
        P('markets/bess', 'Batteries (BESS)', 'Batteries (BESS)', 'ana', 'Les revenus d’une batterie : Europe, valeur day-ahead, réserves, sources de revenus et mécanisme de capacité. Les spreads TB1–TB4 et l’indice BESS ont leur page.', 'A battery’s revenues: Europe, day-ahead value, reserves, revenue streams and capacity mechanism. The TB1–TB4 spreads and the BESS index have their own pages.'),
        // (owner, 11 Dec. 2026) the mockup became a page once French aFRR prices were found (RTE's daily auction)
        P('tools/bess-stack', 'Valeur d’une batterie, marché par marché', 'Battery value, market by market', 'tool', 'Ce qu’une batterie de 1 MW (1 h, 2 h ou 4 h) gagne entre day-ahead, FCR et aFRR (capacité et énergie) : l’Indice BESS PowerKlock, revenue stack merchant co-optimisé selon la méthode publiée des benchmarks, net d’usure, d’auxiliaires et de commission, à côté du plafond en prévision parfaite, et le mécanisme de capacité en ligne annuelle.', 'What a 1 MW battery (1 h, 2 h or 4 h) earns across day-ahead, FCR and aFRR (capacity and energy): the PowerKlock BESS Index, a co-optimised merchant revenue stack by the benchmarks’ published method, net of wear, auxiliaries and fee, beside the perfect-foresight ceiling, and the capacity mechanism as a yearly line.'),
      ] },
    { id: 'system', fr: 'Système', en: 'System', lfr: 'Système électrique', len: 'Power system', icon: svg('<path d="M12 2.5 8 21.5M12 2.5l4 19M5 9h14M6.5 15h11M9.6 9l5.6 6M14.4 9l-5.6 6"/>'),
      dfr: 'Production, consommation, échanges, carbone : les fondamentaux physiques.', den: 'Generation, demand, flows, carbon: the physical fundamentals.', items: [
        P('system/overview', 'Vue d’ensemble', 'Overview', 'dash', 'Ce qui a bougé, puis une carte par page : le chiffre clé, sa variation, une courbe et sa source ; les graphiques clés en dessous.', 'What moved, then one card per page: the key figure, its change, a curve and its source; the key charts below.'),
        // (note 49) Nuclear is a page: an entry of the menu, not a tab under Generation mix
        P('system/generation', 'Mix de production', 'Generation mix', 'ana', 'La production par filière et par zone, le jour et dans le temps.', 'Generation by technology and zone, for a day and over time.'),
        P('system/generation/nuclear', 'Nucléaire', 'Nuclear', 'ana', 'Disponibilité et production du parc nucléaire français.', 'Availability and output of the French nuclear fleet.'),
        P('system/generation/outages', 'Indisponibilités & REMIT', 'Outages & REMIT', 'ana', 'Les arrêts déclarés des centrales, unité par unité, et les plateformes de transparence.', 'Declared plant outages, unit by unit, and the transparency platforms.'),
        P('system/map', 'Carte d’Europe', 'Europe map', 'ana', 'Prix, production et échanges de chaque zone sur la carte, heure par heure.', 'Price, generation and flows of every zone on the map, hour by hour.'),
        P('system/carbon', 'Intensité carbone', 'Carbon intensity', 'ana', 'Le contenu carbone de l’électricité produite, par zone.', 'The carbon content of the power generated, by zone.'),
        P('system/demand', 'Consommation', 'Demand', 'ana', 'La consommation par zone : le jour, la prévision des gestionnaires de réseau, l’historique.', 'Demand by zone: the day, the grid operators’ forecast, the history.'),
        P('system/demand/flows', 'Échanges transfrontaliers', 'Cross-border flows', 'ana', 'Les échanges entre zones et le détail de chaque frontière.', 'Flows between zones and the detail of each border.'),
        P('system/france/regions', 'Régions', 'Regions', 'ana', 'Production, consommation, capacités et facteurs de charge des régions françaises ; leur prix capté est dans ENR › Capture.', 'Generation, demand, capacity and load factors of the French regions; their capture price is under RES › Capture.'),
        P('system/bilan', 'Bilan électrique', 'Yearly review', 'ana', 'L’année électrique du pays choisi en haut : production par filière, prix, heures négatives ; pour la France, le bilan complet avec les chiffres de RTE.', 'The power year of the country chosen at the top: production by source, prices, negative hours; for France, the full review with RTE’s figures.'),
      ] },
    { id: 'weather', fr: 'Météo', en: 'Weather', icon: svg('<path d="M7 17.5h10a4 4 0 0 0 .6-8A6 6 0 0 0 6 10a3.8 3.8 0 0 0 1 7.5z"/><path d="M9 21l1-2M13 21l1-2"/>'),
      dfr: 'Le temps qui fait la production et la consommation : villes, prévision à 5 semaines, degrés-jours, réservoirs.', den: 'The weather behind generation and demand: cities, 5-week outlook, degree days, reservoirs.', items: [
        P('system/weather', 'Prévisions', 'Forecasts', 'ana', 'Météo des grandes villes et prévision à 5 semaines.', 'Weather of the main cities and 5-week outlook.'),
        P('system/weather/hdd', 'Degrés-jours', 'Degree days', 'ana', 'Degrés-jours de chauffage et de climatisation, au jour et à la semaine.', 'Heating and cooling degree days, daily and weekly.'),
        // (note 49) a page of its own: the reservoirs are not a forecast; no longer a tab of Forecasts
        P('system/weather/hydro', 'Réservoirs hydrauliques', 'Hydro reservoirs', 'ana', 'L’énergie stockée dans les barrages, cette année face aux précédentes, en France et en Europe.', 'Energy stored in hydro reservoirs, this year against earlier years, in France and Europe.'),
      ] },
    // (owner, 6 Dec. 2026, mockup A « Fusion + galerie ») Analysis and Tools are one section in three groups; its entry
    // page is a gallery of the same groups (js/beta-ana-gallery.js). The tools keep their addresses (tools/…).
    { id: 'analysis', fr: 'Analyses', en: 'Analysis', lfr: 'Analyses & outils', len: 'Analysis & tools', icon: svg('<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>'),
      dfr: 'Comprendre ce qui s’est passé, comparer les séries, calculer pour son propre actif.', den: 'Understand what happened, compare series, compute for your own asset.', items: [
        P('analysis/overview', 'Vue d’ensemble', 'Overview', 'dash', 'Les analyses et les outils du site, rangés par usage : chaque tuile dit la question à laquelle sa page répond.', 'The site’s analyses and tools, arranged by use: each tile says the question its page answers.'),
        G('Comprendre', 'Understand', [
          P('markets/drivers', 'Ce qui fait le prix', 'What drives the price', 'ana', 'Des fondamentaux aux échéances : ce qui a fait bouger le prix sur la période choisie.', 'From fundamentals to maturities: what moved the price over the chosen period.'),
          P('intel/analysis', 'Analyse de marché', 'Market analysis', 'ana', 'Prix, production, échanges et météo sur un même axe de temps, avec les moments clés de la période.', 'Prices, generation, flows and weather on one time axis, with the key moments of the period.'),
          P('system/replay', 'Rejouer une journée', 'Replay a day', 'tool', 'Revoir une journée heure par heure sur la carte : prix, production, échanges.', 'Watch a day again hour by hour on the map: prices, generation, flows.'),
        ]),
        G('Comparer et explorer', 'Compare & explore', [
          P('tools/compare', 'Comparateur', 'Comparator', 'tool', 'Superposer n’importe quelles séries du site sur une même période.', 'Overlay any series of the site over the same period.'),
          P('infographics', 'Spirale des prix', 'Price spiral', 'dash', 'Tous les prix horaires français depuis 2019 sur une horloge de 24 heures : le creux solaire, la crise de 2021-2022, les prix négatifs.', 'Every French hourly price since 2019 on a 24-hour clock: the solar hollow, the 2021-22 crisis, negative prices.'),
        ]),
        G('Calculer', 'Calculate', [
          P('tools/ppa', 'Pricer PPA', 'PPA pricer', 'tool', 'Le prix d’un PPA solaire ou éolien français, avec ses méthodes comparées et leur erreur mesurée.', 'The price of a French solar or wind PPA, with its methods compared and their measured error.'),
          P('tools/boa', 'Pricer BOA', 'BOA pricer', 'tool', 'Le prix d’un contrat d’optimisation de batterie pour votre batterie, et les structures de contrat.', 'The price of a battery optimisation agreement for your battery, and the contract structures.'),
          P('tools/forecast', 'Prévision de production', 'Production forecast', 'tool', 'La prévision solaire ou éolienne d’un site, ce qu’elle vaut et sa fiabilité mesurée.', 'The solar or wind forecast of a site, what it is worth and its measured reliability.'),
          P('tools/carbon', 'Empreinte carbone', 'Carbon footprint', 'tool', 'L’empreinte carbone, le coût et la couverture solaire d’une courbe de consommation.', 'The carbon footprint, cost and solar coverage of a consumption curve.'),
          // (owner, 11 Dec. 2026) the mockup « Ma courbe de charge » becomes a page: js/beta-load-cost.js, loaded by js/beta-mockups.js
          P('tools/load-cost', 'Ma courbe de charge', 'My load curve', 'tool', 'Le coût de votre consommation au spot, à prix fixe et avec un PPA solaire : réalisé sur votre période, puis projeté sur l’an prochain aux prix à terme. Le fichier reste dans votre navigateur.', 'The cost of your consumption on the spot, at a fixed price and with a solar PPA: actual over your period, then projected over next year at forward prices. The file stays in your browser.'),
          P('tools/converter', 'Convertisseur', 'Converter', 'tool', 'Convertir les unités d’énergie, de puissance et de prix.', 'Convert energy, power and price units.'),
        ]),
      ] },
    { id: 'intel', fr: 'Veille', en: 'Intel', lfr: 'Veille', len: 'Intelligence', icon: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 8.5h6M7 12h10M7 15.5h10"/>'),
      dfr: 'Ce qui se passe et ce qui change : actualités, régulation, événements datés.', den: 'What happens and what changes: news, regulation, dated events.', items: [
        P('intel/news', 'Actualités', 'News', 'ana', 'Les titres du jour sur l’énergie, par thème, avec le lien vers la source.', 'Today’s energy headlines, by theme, with the link to the source.'),
        P('intel/regulation', 'Évolutions et événements', 'Events and changes', 'ana', 'Les changements de règles et les événements de marché, datés et sourcés.', 'Rule changes and market events, dated and sourced.'),
      ] },
    // (owner, 8 Dec. 2026: GO on the mockup) Formation: explainer videos and written guides, filled over time (js/beta-learn.js)
    { id: 'learn', fr: 'Formation', en: 'Learn', lfr: 'Formation', len: 'Learn', icon: svg('<path d="M2 9.5 12 5l10 4.5-10 4.5z"/><path d="M6 11.3v4.4c0 1.3 2.7 2.8 6 2.8s6-1.5 6-2.8v-4.4"/><path d="M22 9.5v5"/>'),
      dfr: 'Des vidéos et des fiches pour comprendre le marché de l’électricité, à partir des données du site.', den: 'Videos and guides to understand the power market, built from the site’s data.', items: [
        P('learn/videos', 'Vidéos', 'Videos', 'list', 'Des films courts qui expliquent un jour de marché ou un mécanisme, avec leurs sources ; d’autres arrivent.', 'Short films explaining a market day or a mechanism, with their sources; more are coming.'),
        P('learn/guides', 'Fiches', 'Guides', 'list', 'Des fiches écrites qui expliquent un mécanisme du marché pas à pas, avec leurs sources.', 'Written guides explaining a market mechanism step by step, with their sources.'),
      ] },
    { id: 'data', fr: 'Données', en: 'Data', lfr: 'Données & méthode', len: 'Data & method', icon: svg('<ellipse cx="12" cy="5.5" rx="8" ry="3"/><path d="M4 5.5v6.5c0 1.7 3.6 3 8 3s8-1.3 8-3V5.5"/><path d="M4 12v6.5c0 1.7 3.6 3 8 3s8-1.3 8-3V12"/>'),
      dfr: 'D’où viennent les chiffres et comment ils sont calculés.', den: 'Where the figures come from and how they are computed.', items: [
        P('status', 'État des données', 'Data status', 'ana', 'La fraîcheur de chaque source et les problèmes de flux, suivis jusqu’à leur résolution.', 'The freshness of every source and the feed problems, tracked until solved.'),
        P('methodology', 'Méthodologie', 'Methodology', 'tool', 'Comment chaque chiffre du site est calculé.', 'How every figure of the site is computed.'),
        P('api', 'API', 'API', 'tool', 'Les fichiers de données du site, à lire directement.', 'The data files of the site, to read directly.'),
        P('about', 'À propos', 'About', 'tool', 'Ce qu’est PowerKlock, ses sources et comment signaler un problème.', 'What PowerKlock is, its sources and how to report a problem.'),
        P('sitemap', 'Plan du site', 'Site map', 'dash', 'Toutes les pages et leurs vues, rangées par métier.', 'Every page and its views, arranged by job.'),
      ] },
  ];
  // addresses kept outside the menu (shared links): where they sit in the tree
  const HIDDEN = [P('games', 'Jeux', 'Games', 'tool', 'Les jeux du site, hors menu.', 'The site’s games, outside the menu.')];
  const ALIAS = { 'system/france': 'system/overview', 'markets/go/auctions': 'markets/go', 'tools/bess': 'markets/bess', 'markets/fuels/ttf': 'markets/fuels/forwards' };
  // pages used together: links at the top of each page
  const SEE = {
    'learn/videos': ['learn/guides'], 'learn/guides': ['learn/videos'],
    'today': ['markets/spot/overview', 'tools/ppa', 'markets/bess'],
    'markets/drivers': ['markets/forwards', 'markets/fuels', 'system/replay'],
    'markets/spot/overview': ['markets/fuels', 'markets/drivers'],   // the pages of the section are its tiles
    'markets/spot': ['markets/spot/negative', 'markets/spot/spread', 'system/generation'],
    'markets/forwards': ['markets/fuels/forwards', 'markets/fuels/spreads', 'tools/ppa', 'markets/capacity'],
    'markets/capacity': ['markets/bess', 'markets/forwards', 'intel/regulation'],
    'markets/fuels': ['markets/forwards', 'markets/fuels/spreads', 'system/generation'],
    'markets/fuels/forwards': ['markets/forwards'],
    'markets/fuels/spreads': ['markets/fuels', 'markets/forwards', 'system/generation'],
    'intel/analysis': ['system/replay', 'tools/compare'],
    'tools/ppa': ['renewables/ppa-ref', 'renewables/capture', 'renewables/m0', 'markets/forwards', 'markets/go', 'tools/forecast'],
    'renewables/ppa-ref': ['tools/ppa', 'markets/forwards', 'renewables/capture', 'markets/go', 'markets/spot/imbalance'],
    'renewables/production': ['renewables/capture', 'tools/forecast', 'markets/spot/negative'],
    'renewables/capture': ['tools/ppa', 'markets/spot', 'markets/spot/negative', 'renewables/capacity', 'system/france/regions'],
    'renewables/m0': ['tools/ppa', 'markets/go', 'markets/spot', 'markets/forwards'],
    'tools/forecast': ['tools/ppa', 'renewables/production', 'system/weather', 'markets/spot/imbalance'],
    'markets/go': ['tools/ppa', 'renewables/ppa-ref', 'renewables/m0'],
    'renewables/capacity': ['renewables/capture', 'system/generation'],
    'markets/bess': ['tools/bess-stack', 'tools/bess-index', 'tools/boa', 'markets/spot/spread', 'markets/spot/imbalance', 'markets/capacity'],
    'tools/bess-index': ['tools/bess-stack', 'markets/bess', 'tools/boa'],
    'markets/bess-fleet': ['markets/bess', 'tools/bess-stack', 'tools/bess-index', 'markets/spot/spread'],
    'markets/intraday': ['markets/spot', 'markets/spot/spread', 'markets/spot/imbalance'],
    'tools/boa': ['markets/bess', 'markets/spot/spread'],
    'markets/spot/negative': ['renewables/capture', 'markets/bess', 'markets/spot'],
    'markets/spot/spread': ['markets/bess', 'tools/boa', 'markets/spot'],
    'markets/spot/imbalance': ['markets/bess', 'tools/boa', 'tools/forecast', 'renewables/ppa-ref'],
    'system/map': ['system/demand/flows', 'system/replay'],
    'system/generation': ['system/generation/nuclear', 'markets/spot', 'renewables/capacity'],
    'system/generation/nuclear': ['system/generation', 'system/generation/outages', 'markets/forwards'],
    'system/generation/outages': ['markets/forwards'],
    'system/carbon': ['tools/carbon'],
    'system/demand': ['system/weather'],
    'system/demand/flows': ['system/map'],
    'system/france/regions': ['renewables/capture', 'markets/go'],
    'system/bilan': ['renewables/capacity', 'markets/spot'],
    'system/weather': ['tools/forecast', 'system/demand'],
    'system/weather/hdd': ['system/demand', 'markets/fuels'],
    'system/weather/hydro': ['system/generation', 'system/weather'],
    'intel/news': ['intel/analysis'],
    'intel/regulation': ['renewables/m0'],
    'tools/compare': ['intel/analysis'],
    'tools/bess-stack': ['tools/bess-index', 'markets/bess', 'tools/boa', 'markets/spot/imbalance', 'markets/capacity'], 'tools/load-cost': ['tools/carbon', 'tools/ppa', 'renewables/ppa-ref', 'markets/forwards'],
    'system/replay': ['system/map', 'intel/analysis'],
    'tools/carbon': ['tools/load-cost', 'system/carbon', 'markets/go'],
    'status': ['methodology', 'api'], 'methodology': ['status', 'api'], 'api': ['status', 'methodology'], 'about': ['methodology', 'status'],
  };
  // route → where its blocks live in index.html (page id, or page:panel), to list a page's views in the site map
  const ROOT = { 'home': 'pkhome', 'fuels/overview': 'pkb-fuels', 'renewables/overview': 'pkb-ren', 'renewables/ppa-ref': 'pkb-ppaRef', 'flex/overview': 'pkb-flex', 'system/overview': 'pkb-sys', 'analysis/overview': 'pkb-ana', 'today': 'morning', 'dashboards': 'mydash', 'markets/drivers': 'drivers', 'markets/spot': 'prices:da', 'markets/spot/overview': 'prices:overview',
    'markets/spot/negative': 'prices:negative', 'markets/spot/spread': 'prices:spread', 'markets/spot/imbalance': 'imbalance', 'markets/forwards': 'prices:forward', 'markets/capacity': 'capgc',
    'markets/fuels': 'eua', 'markets/fuels/forwards': 'euafwd', 'markets/fuels/spreads': 'spark', 'markets/go': 'goprices', 'markets/bess': 'bess',
    'renewables/capture': 'renewables', 'renewables/capacity': 'capacity', 'system/map': 'map', 'system/generation': 'genmix', 'system/generation/nuclear': 'nuclear',
    'system/generation/outages': 'remit', 'system/demand': 'load', 'system/demand/flows': 'crossborder', 'system/france': 'frsystem', 'system/france/regions': 'regions',
    'system/weather': 'wxcities', 'system/weather/hdd': 'wxhdd', 'system/carbon': 'carbonintensity', 'system/replay': 'replay', 'tools/ppa': 'ppapricer', 'tools/boa': 'boa',
    'tools/forecast': 'fcst', 'tools/carbon': 'carbonfoot', 'tools/load-cost': 'pkmk-load', 'tools/compare': 'compare', 'tools/converter': 'converter', 'intel/news': 'news', 'intel/regulation': 'regulation',
    'system/bilan': 'bilan', 'intel/analysis': 'analysis', 'status': 'status', 'api': 'api', 'methodology': 'methodology', 'about': 'about',
    'renewables/production': 'renewables', 'renewables/m0': 'renewables', 'tools/bess-index': 'bess', 'system/weather/hydro': 'wxcities', 'learn/videos': 'learn', 'learn/guides': 'learnguides' };
  // five page types (owner, 23 Nov. 2026; docs/ETAT_DES_LIEUX_STRUCTURES.md § 3): S1 dashboard, S2 analysis, S3 list,
  // S4 tool, S5 reference
  const TPL = { dash: ['S1 · Tableau de bord', 'S1 · Dashboard'], ana: ['S2 · Analyse', 'S2 · Analysis'], list: ['S3 · Liste', 'S3 · List'], tool: ['S4 · Outil', 'S4 · Tool'], ref: ['S5 · Référence', 'S5 · Reference'] };
  const TPL_OF = { 'system/generation/outages': 'list', 'intel/news': 'list', 'intel/regulation': 'list', 'status': 'list', 'methodology': 'ref', 'api': 'ref', 'about': 'ref' };

  const L = o => T(o.fr, o.en), LL = s => T(s.lfr || s.fr, s.len || s.en), D = o => T(o.dfr, o.den);
  // a tab is one of these views (English labels): read in English, or the label put in French (two English labels can share a French one)
  const isView = (b, labels) => { const t = b.textContent.trim(), en = window.pkEN ? pkEN(t) : t;
    return labels.some(l => l === t || l === en || (window.PKI18n && PKI18n.tr && PKI18n.tr(l) === t)); };
  const byRoute = {}, secOf = {}, groupOf = {};
  IA.forEach(s => s.items.forEach(it => (it.group ? it.pages : [it]).forEach(p => { byRoute[p.r] = p; secOf[p.r] = s; if (it.group) groupOf[p.r] = it; })));
  HIDDEN.forEach(p => { byRoute[p.r] = p; secOf[p.r] = IA[IA.length - 1]; });
  // mockups shown to the owner before they become pages (js/beta-mockups.js, 11 Dec. 2026): an address, the path of
  // their future section and a header, but no menu entry, no search result and no row in the site map
  const MOCK = [
    [P('markets/bess-fleet', 'Flotte BESS : dispatch mesuré', 'BESS fleet: metered dispatch', 'ana', 'Maquette : injection et soutirage mesurés de la flotte BESS par zone (profil horaire, part dans les heures les plus chères, corrélation au day-ahead), d’après RTE, Elia, Energy-Charts et ENTSO-E.', 'Mockup: metered discharge and charge of the BESS fleet by zone (hourly profile, share in the dearest hours, correlation with day-ahead), from RTE, Elia, Energy-Charts and ENTSO-E.'), 'flex'],
    [P('markets/intraday', 'Intraday : enchères IDA', 'Intraday: IDA auctions', 'ana', 'Maquette : prix des enchères intraday IDA1, IDA2 et IDA3 en France et dans la région Core, reconstitués d’après JAO et OMIE, comparés au day-ahead des mêmes quarts d’heure.', 'Mockup: prices of the intraday auctions IDA1, IDA2 and IDA3 in France and the Core region, rebuilt from JAO and OMIE, compared with day-ahead over the same quarter-hours.'), 'elec'],
  ];
  MOCK.forEach(([p, sid]) => { byRoute[p.r] = p; secOf[p.r] = IA.find(s => s.id === sid); });
  Object.keys(TPL_OF).forEach(r => { if (byRoute[r]) byRoute[r].tpl = TPL_OF[r]; });
  const pagesOf = s => s.items.reduce((a, it) => a.concat(it.group ? it.pages : [it]), []);
  // a page whose name is used in another section too (« Forwards ») is named with its section in a link
  const twin = p => Object.values(byRoute).some(q => q !== p && L(q) === L(p) && secOf[q.r] !== secOf[p.r]);
  const link = (p, cls, label) => '<a class="' + cls + '" href="#' + p.r + '" data-route="' + p.r + '">' + esc(label || L(p)) + '</a>';

  // ── the search and the inventory read the menu from here ──
  // a group whose first page has its name is not repeated; a twin page names its section (the search keeps one result
  // per label: both Forwards pages must differ)
  const inGroup = p => groupOf[p.r] && L(groupOf[p.r]) !== L(p) ? L(groupOf[p.r]) + ' › ' : '';
  const entries = () => IA.reduce((a, s) => a.concat(pagesOf(s).map(p => ({ label: inGroup(p) + L(p) + (twin(p) ? ' · ' + L(s) : ''), sub: LL(s), route: p.r }))), [])
    .concat(HIDDEN.map(p => ({ label: L(p), sub: T('Hors menu', 'Outside the menu'), route: p.r })));
  if (window.PKNav) PKNav.entries = entries;
  // the search names a chart or a section by the page of the menu that shows it (a split page: by the section it sits in)
  const SEC_ROUTE = { 'hs-renewables-0': 'renewables/production', 'hs-renewables-2': 'renewables/m0', 'hs-bess-idx': 'tools/bess-index', 'hs-wxcities-hydro': 'system/weather/hydro' };
  const pageLabel0 = window.PKNav && PKNav.pageLabel;
  if (pageLabel0) PKNav.pageLabel = (id, el) => {
    const sec = el && el.closest && el.closest('.hist-section[id]'), r = (sec && SEC_ROUTE[sec.id]) || Object.keys(ROOT).find(x => ROOT[x] === id && byRoute[x]);
    return r && byRoute[r] ? L(byRoute[r]) : pageLabel0(id);
  };
  PKBeta.routes = entries;
  // a page by its names in both languages (the quick search finds « forward » or « replay » in the French beta)
  PKBeta.pageNames = r => { const p = byRoute[r]; return p ? [p.fr, p.en].concat(groupOf[r] ? [groupOf[r].fr, groupOf[r].en] : []) : []; };
  PKBeta.tree = () => IA.map(s => ({ id: s.id, name: LL(s), pages: pagesOf(s).map(p => ({ route: p.r, name: L(p), group: groupOf[p.r] ? L(groupOf[p.r]) : '', tpl: p.tpl })) }));

  // ── menu: the rail and the pages of a section ──
  const legacy = document.createElement('div');
  legacy.className = 'pkb-legacy';
  const zoneM = nav.querySelector('.pk-nv-zone');
  while (nav.firstChild) legacy.appendChild(nav.firstChild);   // the current menu stays in the document (its code keeps running), unseen
  const rail = document.createElement('div');
  rail.className = 'pkb-rail'; rail.setAttribute('role', 'tablist'); rail.setAttribute('aria-label', T('Sections du site', 'Site sections'));
  rail.innerHTML = IA.map((s, i) => (i === IA.length - 1 ? '<span class="pkb-rail-sp"></span>' : '') +
    '<button type="button" class="pkb-rail-b" role="tab" data-sec="' + s.id + '" title="' + esc(LL(s)) + '">' + s.icon + '<span>' + esc(L(s)) + '</span></button>').join('');
  const pane = document.createElement('div');
  pane.className = 'pkb-pane';
  pane.innerHTML = IA.map(s => '<section class="pkb-sec" data-sec="' + s.id + '" hidden><div class="pkb-sec-t">' + esc(LL(s)) + '</div><div class="pkb-sec-d">' + esc(D(s)) + '</div>' +
    s.items.map(it => it.group ? '<div class="pkb-group"><div class="pkb-group-t">' + esc(L(it)) + '</div>' + it.pages.map(p => link(p, 'pkb-item')).join('') + '</div>' : link(it, 'pkb-item')).join('') +
    '</section>').join('') +
    '<div class="pkb-pane-foot">' + '<button type="button" data-pkb-search>' + T('Rechercher', 'Search') + ' · Ctrl K</button>' +
    // the previous layout, for two weeks (owner, 10 Dec. 2026: until 24 Dec. 2026, index.html head PK_CLASSIC_UNTIL): one discreet link
    (window.pkClassicOffered ? '<a class="pkb-classic" href="?classic=1" data-pkb-classic title="' + T('Revenir à l’ancienne présentation du site (jusqu’au 24 décembre 2026)', 'Back to the previous layout of the site (until 24 December 2026)') + '">' + T('Ancienne version', 'Previous version') + '</a>' : '') +
    // the games stay out of the menu (owner, 5 Dec. 2026): one small muted button at its foot leads to them
    '<a class="pkb-games" href="#games" data-route="games" title="' + T('Jeux', 'Games') + '" aria-label="' + T('Jeux', 'Games') + '">' +
    svg('<rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 11v3M5.5 12.5h3"/><circle cx="16" cy="11.5" r="1"/><circle cx="18" cy="14" r="1"/>') + '</a></div>';
  nav.appendChild(rail); nav.appendChild(pane); nav.appendChild(legacy);
  if (zoneM) pane.insertBefore(zoneM, pane.firstChild);   // phones: the zone choice stays in the drawer
  nav.classList.add('pkb-nav');

  // ── per-account limits (js/gate.js, migration 026): an account sees only some sections of the CURRENT menu (markets,
  // renewables, power-system, tools, intelligence, games). Each page of this menu counts in the section of the current
  // menu that holds it: the pages only the beta has are placed here, the others are found in the current menu (kept,
  // unseen, in .pkb-legacy). '' = open to every account (home, site map). ──
  const LEGACY_SEC = { 'home': '', 'sitemap': '', 'learn/videos': '', 'learn/guides': '', 'infographics': 'tools', 'analysis/overview': 'tools',
    'fuels/overview': 'markets', 'flex/overview': 'markets', 'markets/capacity': 'markets',
    'renewables/overview': 'renewables', 'renewables/ppa-ref': 'renewables', 'renewables/production': 'renewables',
    'system/overview': 'power-system', 'system/weather/hydro': 'power-system', 'tools/bess-stack': 'markets', 'tools/load-cost': 'tools', 'markets/bess-fleet': 'markets', 'markets/intraday': 'markets' };
  PKBeta.legacySection = r => (Object.prototype.hasOwnProperty.call(LEGACY_SEC, r) ? LEGACY_SEC[r] : null);
  let routeAllowed = () => true;
  PKBeta.limitMenu = ok => {
    routeAllowed = ok || (() => true);
    pane.querySelectorAll('a.pkb-item').forEach(a => { a.hidden = !routeAllowed(a.dataset.route); });
    pane.querySelectorAll('.pkb-group').forEach(g => { g.hidden = ![...g.querySelectorAll('a.pkb-item')].some(a => !a.hidden); });
    rail.querySelectorAll('.pkb-rail-b').forEach(b => {
      const sec = pane.querySelector('.pkb-sec[data-sec="' + b.dataset.sec + '"]');
      b.hidden = !!sec && ![...sec.querySelectorAll('a.pkb-item')].some(a => !a.hidden);
    });
    if (typeof sync === 'function') try { sync(); } catch (_) { /* the page is not open yet */ }
  };

  let shownSec = null;
  function showSec(id, fly) {
    shownSec = id;
    pane.querySelectorAll('.pkb-sec').forEach(x => { x.hidden = x.dataset.sec !== id; });
    rail.querySelectorAll('.pkb-rail-b').forEach(b => { const on = b.dataset.sec === id; b.classList.toggle('sel', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
    if (fly != null) nav.classList.toggle('pkb-fly', !!fly);
  }
  rail.addEventListener('click', e => {
    const b = e.target.closest('.pkb-rail-b'); if (!b) return;
    const collapsed = nav.classList.contains('collapsed') && window.innerWidth > 768;
    const sec = IA.find(x => x.id === b.dataset.sec), cur = (location.hash.match(/^#([a-z0-9/-]+)/) || [])[1];
    const here = !!(sec && cur && secOf[cur] === sec);
    // collapsed: another section opens on its first page (its pages are then the buttons of the page bar, owner 7 Dec. 2026);
    // the section already open shows its full list beside the icons, and a second click closes it
    showSec(b.dataset.sec, collapsed ? (here && !(nav.classList.contains('pkb-fly') && shownSec === b.dataset.sec)) : false);
    // (owner, 30 Nov. 2026) a section opens on its entry page, its first page; a page of that section already open stays
    if (sec && !here) { const first = pagesOf(sec)[0]; if (first) { if (window.pkGo) pkGo(first.r); else location.hash = '#' + first.r; } }
  });
  document.addEventListener('click', e => { if (nav.classList.contains('pkb-fly') && (!nav.contains(e.target) || e.target.closest('a[data-route]'))) nav.classList.remove('pkb-fly'); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') nav.classList.remove('pkb-fly'); });
  // (owner, 23 Nov. 2026: a menu that folds away at every click is a pain) the menu never folds by itself after a click.
  // (owner, 7 Dec. 2026: on a small screen the menus take too much room) under 1280 px the menu is the icons only (80 px)
  // and the pages of the section are the buttons of the page bar; the fold button (Ctrl+B) still opens it in full.
  // The width is read again only when the window crosses 1280 px, so the reader's own choice stays.
  const NARROW = window.matchMedia('(min-width: 769px) and (max-width: 1279px)');
  const fitNav = () => nav.classList.toggle('collapsed', NARROW.matches);
  fitNav();
  if (NARROW.addEventListener) NARROW.addEventListener('change', fitNav);


  // ── Infographics: charts of their own (the price spiral first; the review keeps its own, filtered by year) ──
  const ig = document.createElement('div');
  ig.className = 'page'; ig.id = 'page-infographics';
  ig.innerHTML = '<div class="pr-tabs-sticky"><div class="pr-tabs-bar"></div></div><section class="bl-blk pkb-ig" id="pkb-ig-spiral"></section>';
  main.appendChild(ig);
  let igDone = false;
  const igMount = () => { if (igDone || !ig.classList.contains('active')) return; if (!window.PKSpiral) { if (window.PKLazy) PKLazy.load('spiral').then(() => { if (window.PKSpiral) igMount(); }); return; } igDone = true; PKSpiral.mount(document.getElementById('pkb-ig-spiral'), {}); };
  new MutationObserver(igMount).observe(ig, { attributes: true, attributeFilter: ['class'] });

  // ── top bar: the search field ──
  const openSearch = () => { if (window.PKSearch) PKSearch.open(); else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true })); };
  (function searchField() {
    const logo = document.querySelector('.topbar .logo'); if (!logo) return;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'pkb-search'; b.id = 'pkb-search';
    b.setAttribute('aria-label', T('Rechercher une page ou un graphique', 'Search a page or a chart'));
    b.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg><span>' +
      T('Rechercher une page, un graphique…', 'Search a page, a chart…') + '</span><kbd>Ctrl K</kbd>';
    b.addEventListener('click', openSearch);
    logo.after(b);
    // in the beta the logo leads home, and « My dashboards » sits in the top bar
    logo.onclick = () => { location.hash = '#home'; }; logo.onkeydown = e => { if (e.key === 'Enter') location.hash = '#home'; };
    const d = document.createElement('a');
    d.className = 'pkb-mydash'; d.href = '#dashboards'; d.dataset.route = 'dashboards';
    d.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg><span>' + T('Mes tableaux', 'My dashboards') + '</span>';
    b.after(d);
  })();
  document.addEventListener('click', e => { if (e.target.closest('[data-pkb-search]')) openSearch(); });
  document.addEventListener('click', e => { if (e.target.closest('[data-pkb-classic]') && window.pkSetLayout) { e.preventDefault(); pkSetLayout(true); } });

  // ── site map page ──
  const sm = document.createElement('div');
  sm.className = 'page'; sm.id = 'page-sitemap';
  sm.innerHTML = '<div class="pr-tabs-sticky"><div class="pr-tabs-bar"></div></div>' +
    '<div class="pkb-sm-top"><div class="pkb-head-main"><h1 class="pkb-head-t">' + T('Plan du site', 'Site map') + '</h1><p class="pkb-head-d">' +
    T('Toutes les pages de PowerKlock, rangées par métier. Chaque page suit l’une des cinq structures : tableau de bord, analyse, liste, outil, référence.',
      'Every page of PowerKlock, arranged by job. Each page follows one of five structures: dashboard, analysis, list, tool, reference.') + '</p></div>' +
    '<input type="search" class="pkb-sm-filter" id="pkb-sm-filter" autocomplete="off" placeholder="' + T('Filtrer les pages…', 'Filter the pages…') + '" aria-label="' + T('Filtrer les pages', 'Filter the pages') + '"></div>' +
    '<div class="pkb-sm-grid" id="pkb-sm-grid"></div>';
  main.appendChild(sm);
  const rootOf = r => { const k = ROOT[r]; if (!k) return null; const [pid, sub] = k.split(':'); return sub ? document.querySelector('#page-' + pid + ' [data-subdomain-panel="' + sub + '"]') : document.getElementById('page-' + pid); };
  const viewsOf = r => { const root = rootOf(r); if (!root) return [];
    const bar = root.querySelector('.pr-tabs-bar .pk-views:not(.pk-subviews), .pr-tabs-bar .tabs-nav:not(.pk-subviews)');
    return bar ? [...bar.querySelectorAll('.tab-btn')].filter(b => !SPLIT[r] || isView(b, SPLIT[r])).map(b => b.textContent.trim()).filter(Boolean) : []; };
  // a view by its English name in the address (js/nav-v2.js: ?v= is kept for the current site's old addresses)
  const vslug = t => String(t || '').toLowerCase().replace(/&/g, ' ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  function drawSitemap() {
    const row = p => { const v = viewsOf(p.r);
      return '<div class="pkb-sm-row" data-k="' + esc((L(p) + ' ' + D(p) + ' ' + v.join(' ')).toLowerCase()) + '">' + link(p, '') + '<span class="pkb-tpl">' + T(...TPL[p.tpl]) + '</span><p>' + esc(D(p)) + '</p>' +
        (v.length > 1 ? '<div class="pkb-sm-views">' + v.map((t, i) => '<a href="#' + p.r + (i && !SPLIT[p.r] ? '?view=' + vslug(window.pkEN ? pkEN(t) : t) : '') + '"' + (SPLIT[p.r] ? ' data-pkb-view="' + esc(t) + '"' : '') + '>' + esc(t) + '</a>').join('') + '</div>' : '') + '</div>'; };
    document.getElementById('pkb-sm-grid').innerHTML = IA.map(s => '<div class="pkb-sm-card"><div class="pkb-sm-h"><span class="pkb-sm-ic">' + s.icon + '</span><span class="pkb-sm-name">' + esc(LL(s)) +
      '</span><span class="pkb-sm-n">' + pagesOf(s).length + ' ' + T('pages', 'pages') + '</span></div><p class="pkb-sm-d">' + esc(D(s)) + '</p>' +
      s.items.map(it => it.group ? '<div class="pkb-sm-g">' + esc(L(it)) + '</div>' + it.pages.map(row).join('') : row(it)).join('') +
      (s.id === 'data' ? HIDDEN.map(row).join('') : '') + '</div>').join('');
  }
  drawSitemap();
  window.addEventListener('load', () => setTimeout(drawSitemap, 400));   // the view tabs of each page exist once the site has loaded
  sm.addEventListener('input', e => {
    if (e.target.id !== 'pkb-sm-filter') return;
    const q = e.target.value.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    sm.querySelectorAll('.pkb-sm-card').forEach(c => {
      let any = false;
      c.querySelectorAll('.pkb-sm-row').forEach(r => { const hit = !q || r.dataset.k.normalize('NFD').replace(/[̀-ͯ]/g, '').includes(q); r.hidden = !hit; if (hit) any = true; });
      c.querySelectorAll('.pkb-sm-g').forEach(g => { let n = g.nextElementSibling, vis = false; while (n && n.classList.contains('pkb-sm-row')) { if (!n.hidden) vis = true; n = n.nextElementSibling; } g.hidden = !vis; });
      c.hidden = !any;
    });
  });
  // a view link of the site map (#route?view=gas-carbon) opens that view
  sm.addEventListener('click', e => { const a = e.target.closest('.pkb-sm-views a'); if (!a || e.button !== 0 || e.metaKey || e.ctrlKey) return; e.preventDefault(); wantView = a.dataset.pkbView ? { v: a.dataset.pkbView, until: Date.now() + 1500 } : null; if (wantView) [400, 900, 1400].forEach(t => setTimeout(later, t)); location.hash = a.getAttribute('href'); window.dispatchEvent(new PopStateEvent('popstate')); });

  // ── every page: path, header, sister pages, see also ──
  // the page on screen: the address says it; where the address cannot follow (a frame without history), the document does
  const WHERE = Object.assign({ 'infographics': 'infographics', 'markets/go/auctions': 'goprices', 'tools/bess': 'bess',
    'markets/fuels/ttf': 'euafwd', 'games': 'games', 'sitemap': 'sitemap', 'tools/bess-stack': 'pkmk-bess', 'tools/load-cost': 'pkmk-load', 'markets/bess-fleet': 'pkmk-fleet', 'markets/intraday': 'pkmk-ida' }, ROOT);
  const activePage = () => document.querySelector('main #page-mydash.active') || document.querySelector('main .page.active');   // a dashboard is shown over the page left behind
  const domKey = () => { const pg = activePage(); if (!pg) return null;
    if (pg.id !== 'page-prices') return pg.id.slice(5);
    const sub = pg.querySelector('.subdomain-panel.active'), k = sub ? sub.getAttribute('data-subdomain-panel') : 'da';
    return 'prices:' + (k === 'negative-legacy' ? 'negative' : k); };
  const curRoute = () => {
    const m = location.hash.match(/^#([a-z0-9/-]+)/), r = m ? m[1] : 'today', k = domKey();
    if (!k || WHERE[r] === k) return r;
    if (k === 'goprices') { const t = document.querySelector('#go-tabs-nav .tab-btn.active'); return t && t.dataset.tab === 'auctions' ? 'markets/go/auctions' : 'markets/go'; }
    return Object.keys(ROOT).find(x => ROOT[x] === k) || (WHERE[k] ? k : r);
  };
  const activeRoot = () => { const pg = activePage(); if (!pg) return null;
    if (pg.id === 'page-prices') return pg.querySelector('.subdomain-panel.active') || [...pg.querySelectorAll('[data-subdomain-panel]')].find(x => x.offsetParent !== null) || pg;
    return pg; };
  const NO_HEAD = new Set(['home', 'today', 'sitemap']);   // these pages carry their own title
  // (note 49) a page of the menu that is a part of one page of the site shows only its own views (SPLIT): the other tabs
  // are hidden, and a page left with one view has no row of tabs. A view opened from elsewhere (the search, a link)
  // moves the address to the page that owns it (js/nav-v2.js asks PKBeta.routeOf).
  const splitOf = route => WHERE[route] && Object.keys(SPLIT).filter(r => WHERE[r] === WHERE[route]);
  PKBeta.routeOf = (pid, cur) => {
    cur = String(cur || '').split('?')[0];
    const own = Object.keys(SPLIT).filter(r => WHERE[r] === pid); if (!own.length) return null;
    const pg = document.getElementById('page-' + pid), nv = pg && pg.querySelector('.pk-views:not(.pk-subviews)');
    const act = nv && nv.querySelector('.tab-btn.active'); if (!act) return own.includes(cur) ? cur : null;
    return own.includes(cur) && isView(act, SPLIT[cur]) ? cur : (own.find(r => isView(act, SPLIT[r])) || null);
  };
  let wantView = null;   // a view asked by the site map, held while its page opens (the page opens its first view on the way)
  function scopeViews(root, route) {
    const nv = root.querySelector('.pk-views:not(.pk-subviews)'); if (!nv) return;
    if (!nv.pkbSep) { const sp = nv.previousElementSibling; nv.pkbSep = sp && sp.classList.contains('pr-tabs-separator') ? sp : null; }
    const allow = SPLIT[route];
    const btns = [...nv.querySelectorAll('.tab-btn')], ok = b => !allow || isView(b, allow);
    btns.forEach(b => { const d = ok(b) ? '' : 'none'; if (b.style.display !== d) b.style.display = d; });
    const mine = btns.filter(ok), one = mine.length < 2 ? 'none' : '';
    if (nv.style.display !== one) nv.style.display = one;
    if (nv.pkbSep && nv.pkbSep.style.display !== one) nv.pkbSep.style.display = one;
    if (!allow || !mine.length) return;
    if (wantView && Date.now() > wantView.until) wantView = null;
    const want = wantView && mine.find(b => b.textContent.trim() === wantView.v);
    const act = btns.find(b => b.classList.contains('active'));
    if (want && want !== act) want.click();
    else if (!act || !ok(act)) mine[0].click();
  }
  // the guarantees of origin: one page, its two views named as the menu used to name them (note 49)
  function goViews() {
    const n = document.getElementById('go-tabs-nav'); if (!n || n.dataset.pkb) return;
    n.dataset.pkb = '1';
    n.querySelectorAll('.tab-btn').forEach(b => { b.textContent = b.dataset.tab === 'auctions' ? T('Enchères France', 'France auctions') : T('Prix Europe', 'EU prices'); });
  }
  function sync() {
    let route = curRoute();
    const shownAs = byRoute[route] ? route : (ALIAS[route] || 'today');
    const p = byRoute[route] || byRoute[shownAs], s = secOf[p.r], g = groupOf[shownAs];
    // menu
    pane.querySelectorAll('.pkb-item').forEach(a => { const on = (a.dataset.routes || a.dataset.route || '').split(' ').includes(shownAs); a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    rail.querySelectorAll('.pkb-rail-b').forEach(b => b.classList.toggle('cur', b.dataset.sec === s.id));
    if (sync.last !== route) { showSec(s.id); sync.last = route; }
    document.title = 'PowerKlock · ' + (g && L(g) !== L(p) ? L(g) + ' · ' : '') + L(p);
    veille(s.id === 'intel', route);
    const root = activeRoot(); if (!root) return;
    if (splitOf(shownAs).length) scopeViews(root, shownAs);
    if (shownAs === 'markets/go') goViews();
    // path in the sticky bar (a page without a bar gets one)
    let bar = root.querySelector('.pr-tabs-bar');
    if (!bar) { const st = document.createElement('div'); st.className = 'pr-tabs-sticky pkb-bar'; st.innerHTML = '<div class="pr-tabs-bar"></div>'; root.insertBefore(st, root.firstChild); bar = st.firstChild; }
    let crumb = bar.querySelector(':scope > .pkb-crumb');
    if (!crumb) { crumb = document.createElement('nav'); crumb.className = 'pkb-crumb'; crumb.setAttribute('aria-label', T('Fil d’Ariane', 'Breadcrumb')); bar.insertBefore(crumb, bar.firstChild); }
    const first = pagesOf(s)[0];
    const html = '<a href="#' + first.r + '" data-route="' + first.r + '" data-pkb-sec="' + s.id + '">' + esc(LL(s)) + '</a><i>›</i>' +
      (g && !(g.pages[0] === p && L(g) === L(p)) ? '<a href="#' + g.pages[0].r + '" data-route="' + g.pages[0].r + '">' + esc(L(g)) + '</a><i>›</i>' : '') + '<b>' + esc(L(p)) + '</b>';
    if (crumb.dataset.k !== html) { crumb.innerHTML = html; crumb.dataset.k = html; }
    // (owner, note 211) the pages of the section as tabs in the bar: shown when the menu is folded to its icons (and on a
    // phone, where the menu is hidden), so the pages are never listed twice on screen
    let tabs = bar.querySelector(':scope > .pkb-ptabs');
    if (!tabs) { tabs = document.createElement('nav'); tabs.className = 'pkb-ptabs'; tabs.setAttribute('aria-label', T('Pages de la rubrique', 'Pages of the section')); crumb.after(tabs); }
    const th = '<span class="pkb-ptabs-s">' + esc(LL(s)) + '</span>' + pagesOf(s).filter(x => routeAllowed(x.r)).map(x => '<a href="#' + x.r + '" data-route="' + x.r + '" class="' + (x.r === p.r ? 'on' : '') + '">' + esc(L(x)) + '</a>').join('');
    if (tabs.dataset.k !== th) { tabs.innerHTML = th; tabs.dataset.k = th; fitTabs(tabs); }
    phoneBar(bar, s, p);
    // header under the bar
    let head = root.querySelector(':scope > .pkb-head, :scope > * > .pkb-head');
    if (NO_HEAD.has(p.r)) { if (head) head.remove(); return; }
    if (!head) { head = document.createElement('div'); head.className = 'pkb-head'; const st = bar.closest('.pr-tabs-sticky') || bar; st.after(head); }
    const see = (SEE[p.r] || []).map(r => byRoute[r]).filter(Boolean);
    // a page that shows its own title (Methodology, Yearly review, Events) keeps it: the header only adds the sentence and the links
    const own = [...root.querySelectorAll('h1:not(.pkb-head-t):not(.pk-sr)')].some(h => h.offsetParent !== null);
    const h1 = !root.querySelector('h1:not(.pkb-head-t)');
    const hh = '<div class="pkb-head-main">' + (own ? '' : '<' + (h1 ? 'h1' : 'div role="heading" aria-level="2"') + ' class="pkb-head-t">' + (g && g.pages.length > 1 && L(g) !== L(p) ? '<span class="pkb-head-g">' + esc(L(g)) + ' · </span>' : '') + esc(L(p)) + '</' + (h1 ? 'h1' : 'div') + '>') +
      '<p class="pkb-head-d">' + esc(D(p)) + '</p></div>' +
      (see.length ? '<div class="pkb-see"><span>' + T('Voir aussi', 'See also') + '</span>' + see.map(x => link(x, '', twin(x) ? LL(secOf[x.r]) + ' · ' + L(x) : '')).join('') + '</div>' : '');
    if (head.dataset.k !== hh) { const kept = [...head.querySelectorAll('[data-pkb-keep]')]; head.innerHTML = hh; head.dataset.k = hh; kept.forEach(k => head.firstChild.appendChild(k)); }
    // Power spot › Overview: its own header is hidden in the beta layout; the line it carried (market, delivery day) stays here
    if (p.r === 'markets/spot/overview') { const sub = document.getElementById('pr-home-subtitle'); if (sub && !head.contains(sub)) { sub.dataset.pkbKeep = '1'; sub.classList.add('pkb-head-meta'); head.firstChild.appendChild(sub); } }
  }
  // ── phones (up to 480 px): one compact bar (mockup validated by the owner, 4 Dec. 2026) ──
  // Line 1: the section in small capitals over the page name ▾ (the pages of the section), and « Filters » with the
  // active values. Line 2: the page's views as one row of chips that scrolls sideways. « Filters » opens a sheet at the
  // bottom of the screen holding the page's own controls: moved there, not copied, so they keep their listeners and
  // their state; they go back into the bar when the sheet closes or the screen grows past 480 px. Scrolling down folds
  // the chips (the active view joins the title); scrolling up brings them back. Desktop and tablet are untouched.
  const PH = window.matchMedia('(max-width: 480px)');
  const SVG = (w, body, sw) => '<svg width="' + w + '" height="' + w + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + sw + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
  const I_CHEV = SVG(14, '<polyline points="6 9 12 15 18 9"/>', 2.6);
  const I_FILT = SVG(16, '<line x1="4" y1="6" x2="20" y2="6"/><line x1="7" y1="12" x2="17" y2="12"/><line x1="10" y1="18" x2="14" y2="18"/>', 2.2);
  const I_TICK = SVG(16, '<polyline points="5 12 10 17 19 7"/>', 2.6), I_NEXT = SVG(16, '<polyline points="9 6 15 12 9 18"/>', 2.4);
  // what the compact bar replaces (path, page tabs, separators) or holds itself; anything else in the bar goes to the sheet
  const PH_KEEP = '.pkb-crumb, .pkb-ptabs, .pr-breadcrumb, .pr-tabs-separator, .tabs-nav, .pkm, .pkm-ph';
  let ph = null;   // the bar made compact: { bar, st, box, parts… }
  // move an element and leave a hidden marker where it was, to put it back in the same place
  const park = (el, into) => { if (!el.pkmPh) { const m = document.createElement('i'); m.className = 'pkm-ph'; m.hidden = true; el.before(m); el.pkmPh = m; } if (el.parentNode !== into) into.appendChild(el); };
  const unpark = el => { if (el.pkmPh) { el.pkmPh.replaceWith(el); el.pkmPh = null; } };
  const shown = (el, stop) => { for (let x = el; x && x !== stop; x = x.parentElement) if (x.hidden || getComputedStyle(x).display === 'none') return false; return true; };
  const setTx = (el, t) => { if (el.textContent !== t) el.textContent = t; };
  // the filters' short summary: « 7 zones · 04/12 », « FR · 04/12 »
  const MON = { jan: 1, janv: 1, feb: 2, fev: 2, 'fév': 2, 'févr': 2, mar: 3, mars: 3, apr: 4, avr: 4, may: 5, mai: 5, jun: 6, juin: 6, jul: 7, juil: 7,
    aug: 8, 'aoû': 8, 'août': 8, aou: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12, 'déc': 12 };
  const SHORT = { 'All zones': ['Toutes zones', 'All zones'], 'Latest data': ['Dernier jour', 'Latest day'] };
  const two = n => String(n).padStart(2, '0');
  const monthOf = w => { w = w.toLowerCase(); return MON[w] || MON[w.slice(0, 4)] || MON[w.slice(0, 3)]; };
  function shortDate(t) {
    let m = t.match(/(\d{4})-(\d{2})-(\d{2})/); if (m) return m[3] + '/' + m[2];
    m = t.match(/(?:^|\D)(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?(?:\D|$)/); if (m && +m[2] <= 12) return two(m[1]) + '/' + two(m[2]);
    m = t.match(/(?:^|\s)(\d{1,2})\s+([a-zéû]{3,5})\.?(?:\s|$)/i); if (m && monthOf(m[2])) return two(m[1]) + '/' + two(monthOf(m[2]));
    m = t.match(/(?:^|\s)([a-z]{3,4})\.?\s+(\d{1,2})(?:\D|$)/i); if (m && monthOf(m[1])) return two(m[2]) + '/' + two(monthOf(m[1]));
    return null;
  }
  const shortTx = t => { t = String(t || '').replace(/\s+/g, ' ').trim(); if (!t) return ''; const d = shortDate(t); return d || (t.length > 16 ? t.slice(0, 15).trim() + '…' : t); };
  function summary(items) {
    const out = [], add = t => {
      t = String(t || '').replace(/\s+/g, ' ').trim();
      const w = SHORT[window.pkEN ? pkEN(t) : t]; if (w) t = T(w[0], w[1]);
      t = shortTx(t); if (t && /[\p{L}\p{N}]/u.test(t) && !out.includes(t)) out.push(t);
    };
    items.forEach(root => root.querySelectorAll('select, input, button, .updated-badge, .pk-gf-group').forEach(el => {
      if (!shown(el, root) || el.closest('[id*="popup"], [class*="popup"], .pkm-hide')) return;
      const grp = el.closest('.pk-gf-group');
      if (grp && grp !== el) return;   // a group of period buttons: its active button says it
      if (grp) { const a = el.querySelector('.active'); if (a) add(a.textContent); return; }
      if (el.matches('select')) { const o = el.selectedOptions[0]; if (o) add(/^[A-Z]{2}(_[A-Z0-9]+)?$/.test(el.value) ? el.value.split('_')[0] : o.textContent); return; }
      if (el.matches('input')) { if (!/^(checkbox|radio|search|hidden|button)$/.test(el.type) && el.value) add(shortDate(el.value) || el.value); return; }
      if (el.matches('.updated-badge, .pk-gf-zone-btn, .date-picker-btn, .active, [aria-pressed="true"]')) add(el.textContent);
    }));
    return out;
  }
  function phBuild(bar, st) {
    let box = bar.querySelector(':scope > .pkm');
    if (!box) {
      box = document.createElement('div');
      box.className = 'pkm';
      box.innerHTML = '<div class="pkm-r1">' +
        '<button type="button" class="pkm-page" aria-haspopup="true" aria-expanded="false" title="' + T('Autres pages de la rubrique', 'Other pages of the section') + '"><span class="pkm-tx"><span class="pkm-k"></span>' +
        '<span class="pkm-v"><span class="pkm-vt"><span class="pkm-vn"></span><span class="pkm-vv"></span></span>' + I_CHEV + '</span></span></button>' +
        '<button type="button" class="pkm-filt" aria-haspopup="dialog" aria-expanded="false" hidden>' + I_FILT +
        '<span class="pkm-tx"><span class="pkm-k">' + T('Filtres', 'Filters') + '</span><span class="pkm-v pkm-sum"></span></span><span class="pkm-n"></span></button></div>' +
        '<div class="pkm-r2" role="group" aria-label="' + T('Vues de la page', 'Views of the page') + '"><nav class="pkm-pages" aria-label="' + T('Pages de la rubrique', 'Pages of the section') + '"></nav></div>' +
        '<div class="pkm-veil" hidden></div>' +
        '<div class="pkm-menu" role="menu" hidden></div>' +
        '<div class="pkm-sheet" role="dialog" aria-modal="true" aria-label="' + T('Filtres', 'Filters') + '" tabindex="-1" hidden><div class="pkm-grab"></div>' +
        '<div class="pkm-sh-t"><b>' + T('Filtres', 'Filters') + '</b><span></span></div><div class="pkm-sh-body"></div>' +
        '<p class="pkm-sh-note">' + T('Les filtres s’appliquent tout de suite à toute la page.', 'Filters apply at once to the whole page.') + '</p>' +
        '<div class="pkm-sh-b"><button type="button" class="pkm-reset" hidden>' + T('Réinitialiser', 'Reset') + '</button><button type="button" class="pkm-done">' + T('Terminé', 'Done') + '</button></div></div>';
      bar.appendChild(box);
      box.querySelector('.pkm-page').addEventListener('click', () => phMenu(!(ph && ph.menuOn)));
      box.querySelector('.pkm-filt').addEventListener('click', () => phSheet(true));
      box.querySelector('.pkm-veil').addEventListener('click', () => { phMenu(false); phSheet(false); });
      box.querySelector('.pkm-done').addEventListener('click', () => phSheet(false));
      box.querySelector('.pkm-reset').addEventListener('click', () => { if (ph && ph.resetEl) ph.resetEl.click(); phLater(); });
      box.querySelector('.pkm-menu').addEventListener('click', e => {
        if (e.target.closest('.pkm-all')) { phMenu(false); showSec(ph ? ph.s.id : shownSec); if (typeof window.toggleMobileSidebar === 'function') toggleMobileSidebar(); return; }
        if (e.target.closest('a')) phMenu(false);
      });
      // a filter changed in the sheet: the button's summary follows (now, and once the page has redrawn)
      const sh = box.querySelector('.pkm-sheet');
      ['change', 'click', 'input'].forEach(k => sh.addEventListener(k, phLater));
      sh.addEventListener('click', () => { setTimeout(phFit, 40); setTimeout(phFit, 350); });
    }
    const q = s => box.querySelector(s);
    return { bar, st, box, k: q('.pkm-page .pkm-k'), vn: q('.pkm-vn'), vv: q('.pkm-vv'), page: q('.pkm-page'), filt: q('.pkm-filt'), sum: q('.pkm-sum'), n: q('.pkm-n'),
      r2: q('.pkm-r2'), pages: q('.pkm-pages'), veil: q('.pkm-veil'), menu: q('.pkm-menu'), sheet: q('.pkm-sheet'), sub: q('.pkm-sh-t span'), body: q('.pkm-sh-body'),
      reset: q('.pkm-reset'), items: [] };
  }
  // the page tabs stay on one line (owner, 8 Dec. 2026): those that do not fit go, in order, into a « Plus ▾ » menu at
  // the end; the open page stays in view when it can, else the menu takes its name and its colour
  function fitTabs(tabs) {
    if (!tabs._pkbFit) {
      tabs._pkbFit = true;
      if (window.ResizeObserver) new ResizeObserver(() => fitTabs(tabs)).observe(tabs);
      tabs.addEventListener('click', e => { const m = tabs.querySelector('.pkb-ptabs-more'); if (m && e.target.closest('.pkb-ptabs-menu a')) m.open = false; });
      document.addEventListener('click', e => { const m = tabs.querySelector('.pkb-ptabs-more[open]'); if (m && !m.contains(e.target)) m.open = false; });
    }
    let more = tabs.querySelector(':scope > .pkb-ptabs-more');
    if (!more) {
      more = document.createElement('details'); more.className = 'pkb-ptabs-more';
      more.innerHTML = '<summary></summary><div class="pkb-ptabs-menu" role="menu"></div>';
      tabs.appendChild(more);
    }
    const menu = more.lastChild, sum = more.firstChild;
    [...menu.children].forEach(a => tabs.insertBefore(a, more));   // all back on the line, in order
    more.hidden = false; more.classList.remove('on'); sum.textContent = T('Plus ▾', 'More ▾');
    if (!tabs.clientWidth) { more.hidden = true; return; }        // hidden (menu unfolded): measured when shown
    const over = () => tabs.scrollWidth > tabs.clientWidth + 1;
    if (!over()) { more.hidden = true; more.open = false; return; }
    let links = [...tabs.querySelectorAll(':scope > a')];
    while (over() && links.length) {
      const i = links.length - 1 - [...links].reverse().findIndex(a => !a.classList.contains('on'));
      const a = i < links.length ? links[i] : links[links.length - 1];
      menu.insertBefore(a, menu.firstChild); links = links.filter(x => x !== a);
    }
    const on = menu.querySelector('a.on');
    if (on) { more.classList.add('on'); sum.textContent = on.textContent + ' ▾'; }
  }

  function phoneBar(bar, s, p) {
    if (!PH.matches) { phOff(); return; }
    const st = bar.closest('.pr-tabs-sticky'); if (!st) return;
    if (ph && ph.bar !== bar) phOff();
    if (!ph) { ph = phBuild(bar, st); phY = -1; }
    ph.s = s; ph.p = p;
    if (!st.classList.contains('pkm-on')) st.classList.add('pkm-on');
    setTx(ph.k, LL(s)); setTx(ph.vn, L(p));
    // the views: every row of view tabs of the bar goes into the chip row (the buttons themselves, still in the bar)
    bar.querySelectorAll(':scope > .tabs-nav').forEach(n => park(n, ph.r2));
    const btns = [...ph.r2.querySelectorAll('.tabs-nav .tab-btn')].filter(b => shown(b, ph.r2));
    // a page without views shows the pages of its section there, so the bar keeps one height on every page
    const pk = btns.length ? '' : pagesOf(s).filter(x => routeAllowed(x.r)).map(x => x.r + (x.r === p.r ? '*' : '')).join(' ');
    if (ph.pages.dataset.k !== pk) {
      ph.pages.innerHTML = btns.length ? '' : pagesOf(s).filter(x => routeAllowed(x.r)).map(x => '<a href="#' + x.r + '" data-route="' + x.r + '" class="pkm-chip' + (x.r === p.r ? ' active" aria-current="page' : '') + '">' + esc(L(x)) + '</a>').join('');
      ph.pages.dataset.k = pk;
    }
    const act = btns.length ? btns.filter(b => b.classList.contains('active')) : [];
    setTx(ph.vv, act.length ? ' · ' + act.map(b => b.textContent.trim()).join(' · ') : '');
    const on = act[0] || ph.pages.querySelector('.active'), ak = on ? on.textContent + pk : '';
    if (on && ph.ak !== ak) {   // the active chip is brought into view
      ph.ak = ak;
      requestAnimationFrame(() => { const r = ph && ph.r2; if (!r) return; const a = on.getBoundingClientRect(), b = r.getBoundingClientRect(); if (a.left < b.left || a.right > b.right - 28) r.scrollLeft += (a.left + a.width / 2) - (b.left + b.width / 2); });
    }
    // (layout audit, 10 Dec. 2026) the sub-views under the bar (the pricer's eight methods) are one row that scrolls
    // sideways too (css/beta.css): wrapped on four rows they made the bar 227 px tall on a phone; the active one is brought into view
    const sv = st.querySelector(':scope > .pk-subviews:not([hidden])'), svOn = sv && sv.querySelector('.tab-btn.active');
    if (svOn && ph.sk !== svOn.textContent) { ph.sk = svOn.textContent; requestAnimationFrame(() => { const a = svOn.getBoundingClientRect(), b = sv.getBoundingClientRect(); if (a.left < b.left || a.right > b.right - 28) sv.scrollLeft += (a.left + a.width / 2) - (b.left + b.width / 2); }); }
    // the filters (and anything else the bar held) wait for the sheet
    if (!ph.open) ph.items = [...bar.children].filter(x => !x.matches(PH_KEEP));
    const live = ph.items.filter(x => !x.hidden && x.style.display !== 'none' && x.querySelector('select, input, button, a, [role="button"]'));
    ph.filt.hidden = !live.length;
    const parts = summary(live);
    setTx(ph.sum, parts.slice(0, 2).join(' · ') || T('Réglages', 'Settings'));
    setTx(ph.n, parts.length ? String(parts.length) : '');
    ph.filt.setAttribute('aria-label', T('Filtres', 'Filters') + (parts.length ? ' : ' + parts.join(', ') : ''));
  }
  let phT = 0;
  const phLater = () => { clearTimeout(phT); phT = setTimeout(() => { if (ph) phoneBar(ph.bar, ph.s, ph.p); setTimeout(() => { if (ph) phoneBar(ph.bar, ph.s, ph.p); }, 700); }, 60); };
  function phLift() {   // the bar above the rest of the screen while its menu or sheet is open
    const up = !!(ph.menuOn || ph.open);
    ph.veil.hidden = !up; ph.st.style.zIndex = up ? '1000' : '';
    document.documentElement.classList.toggle('pkm-lock', up);
  }
  function phMenu(on) {
    if (!ph || !!ph.menuOn === on) return;
    if (on) phSheet(false);
    ph.menuOn = on;
    if (on) {
      const pg = pagesOf(ph.s), cur = ph.p.r;
      ph.menu.innerHTML = '<div class="pkm-menu-h"><span>' + esc(LL(ph.s)) + '</span><span>' + pg.length + ' ' + (pg.length > 1 ? 'pages' : 'page') + '</span></div>' +
        pg.map(x => '<a role="menuitem" href="#' + x.r + '" data-route="' + x.r + '"' + (x.r === cur ? ' class="on" aria-current="page"' : '') + '><span>' + esc(L(x)) + '</span>' + (x.r === cur ? I_TICK : '') + '</a>').join('') +
        '<button type="button" role="menuitem" class="pkm-all"><span>' + T('Toutes les rubriques', 'All sections') + '</span>' + I_NEXT + '</button>';
      const r = ph.st.getBoundingClientRect();
      Object.assign(ph.menu.style, { top: Math.round(r.bottom + 6) + 'px', left: Math.round(r.left) + 'px', width: Math.round(r.width) + 'px', maxHeight: 'calc(100dvh - ' + Math.round(r.bottom + 18) + 'px)' });
    }
    ph.menu.hidden = !on;
    ph.page.setAttribute('aria-expanded', on ? 'true' : 'false');
    phLift();
    if (on) { const a = ph.menu.querySelector('a.on') || ph.menu.querySelector('a'); if (a) a.focus({ preventScroll: true }); }
  }
  function phSheet(on) {
    if (!ph || !!ph.open === on) return;
    if (on) phMenu(false);
    ph.open = on;
    if (on) {
      ph.items.forEach(x => park(x, ph.body));
      setTx(ph.sub, L(ph.p) + ph.vv.textContent);
      // « Reset » only where the page has one (its own button then stays out of the sheet's list)
      ph.resetEl = [...ph.body.querySelectorAll('button')].find(b => /^(reset|clear|clear all)$/i.test((window.pkEN ? pkEN(b.textContent.trim()) : b.textContent.trim()))) || null;
      if (ph.resetEl) ph.resetEl.classList.add('pkm-hide');
      ph.reset.hidden = !ph.resetEl;
    } else {
      if (ph.resetEl) ph.resetEl.classList.remove('pkm-hide');
      phUnfit();
      ph.items.forEach(unpark);
    }
    ph.sheet.hidden = !on;
    // a short sheet lets the controls' own popups overflow it; a tall one scrolls
    ph.body.classList.toggle('pkm-scroll', on && ph.sheet.scrollHeight > innerHeight * 0.86);
    ph.filt.setAttribute('aria-expanded', on ? 'true' : 'false');
    phLift();
    (on ? ph.sheet : ph.filt).focus({ preventScroll: true });
    phLater();
  }
  // a control's own popup opened from the sheet (zone list, calendar) is kept on the screen: one fixed to the window
  // is lifted so its bottom stays visible, one hung under its button opens above it instead; both put back on close
  const phFitted = new Map();
  function phFit() {
    if (!ph || !ph.open) return;
    const cands = [...ph.body.querySelectorAll('[class*="popup"], [id*="popup"], [id*="panel"]'), ...document.querySelectorAll('[style*="position:fixed"], [style*="position: fixed"]')];
    cands.forEach(el => {
      if (el.contains(ph.box) || el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return;
      const r = el.getBoundingClientRect(); if (!r.height || r.bottom <= innerHeight - 8) return;
      if (!phFitted.has(el)) phFitted.set(el, { top: el.style.top, bottom: el.style.bottom, maxHeight: el.style.maxHeight });
      if (getComputedStyle(el).position === 'fixed') { const h = Math.min(r.height, innerHeight - 16); el.style.maxHeight = h + 'px'; el.style.top = Math.max(8, innerHeight - 8 - h) + 'px'; }
      else { el.style.top = 'auto'; el.style.bottom = 'calc(100% + 4px)'; }
    });
  }
  const phUnfit = () => { phFitted.forEach((v, el) => Object.assign(el.style, v)); phFitted.clear(); };
  function phOff() {
    if (!ph) return;
    phSheet(false); phMenu(false);
    [...ph.r2.querySelectorAll(':scope > .tabs-nav')].forEach(unpark);
    ph.st.classList.remove('pkm-on', 'pkm-min');
    ph = null;
  }
  PH.addEventListener('change', () => { if (!PH.matches) phOff(); else later(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && ph) { phMenu(false); phSheet(false); } });
  // scrolling down folds the chips, scrolling up brings them back (a few pixels of margin, and a pause after each
  // change so the page moving under the bar is not read as a scroll)
  let phY = -1, phAcc = 0, phQuiet = 0;
  document.addEventListener('scroll', e => {
    if (!ph) return;
    const t = e.target, el = t === document ? document.scrollingElement : t;
    if (!el || (t !== document && !(el.matches && el.matches('main.main')))) return;
    const y = el.scrollTop, d = phY < 0 ? 0 : y - phY; phY = y;
    if (ph.open || ph.menuOn || Date.now() < phQuiet) return;
    let min = ph.st.classList.contains('pkm-min');
    if (y < 60) min = false;
    else { phAcc = (d > 0) === (phAcc > 0) ? phAcc + d : d; if (phAcc > 24) min = true; else if (phAcc < -24) min = false; }
    if (min !== ph.st.classList.contains('pkm-min')) { ph.st.classList.toggle('pkm-min', min); phAcc = 0; phQuiet = Date.now() + 350; }
  }, { capture: true, passive: true });

  // ── Veille in its own layout, « Around the Klock » (owner, 29 Nov. 2026): a newspaper masthead, no market menu; the
  // same pages and views underneath. (note 49) Like every page, the views of News are the tabs of its bar (named as the
  // masthead named them), and the two pages of Veille, News and Events and changes (the agenda), sit in that bar too,
  // as on any page whose menu is out of sight ──
  const VEILLE_TABS = { home: ['La Une', 'Front page'], feed: ['Le fil', 'Live feed'], official: ['Textes officiels', 'Official texts'], posts: ['Posts LinkedIn', 'LinkedIn posts'], archive: ['Archives', 'Archives'], sources: ['Sources', 'Sources'] };
  let mast = null, veilleIn = false;
  // (owner, 5 Dec. 2026) entering News without a view in the address reopens the last view the reader chose (this
  // browser), else « La Une »; an address naming a view (#intel/news?v=2) opens that view
  const VKEY = 'pkb-veille-view';
  document.addEventListener('click', e => { const b = e.isTrusted && e.target.closest && e.target.closest('#news-tabs .tab-btn[data-nv]'); if (b) { try { localStorage.setItem(VKEY, b.dataset.nv); } catch (_) { /* ignore */ } } }, true);
  function veilleLast() {
    // the view asked: the one the address names, else the last one chosen here
    const m = location.hash.match(/[?&]v=(\d+)/), btns = [...document.querySelectorAll('#news-tabs .tab-btn[data-nv]')];
    let k = m ? (btns[+m[1]] || {}).dataset : null; k = k ? k.nv : null;
    if (!m) { try { k = localStorage.getItem(VKEY); } catch (_) { /* ignore */ } }
    if (!k || k === 'home') return;
    // once News has wired its tabs (it opens its own saved view then) and js/nav-v2.js has opened the address
    const pick = n => {
      if (!/^#intel\/news(\?|$)/.test(location.hash) || !document.getElementById('page-news').classList.contains('active')) return;
      const t = document.getElementById('news-tabs'), b = t && t.querySelector('.tab-btn[data-nv="' + k + '"]');
      if (b && t.dataset.wired) setTimeout(() => { if (!b.classList.contains('active')) b.click(); }, 300);
      else if (n > 0) setTimeout(() => pick(n - 1), 250);
    };
    setTimeout(() => pick(60), 200);
  }
  function veille(on, route) {
    document.documentElement.classList.toggle('pkb-veille', on);
    const enter = on && route === 'intel/news' && !veilleIn;
    veilleIn = on && route === 'intel/news';
    if (enter) veilleLast();
    if (!on) return;
    if (!mast) {
      mast = document.createElement('header');
      mast.className = 'pkb-mast';
      const day = new Date().toLocaleDateString(EN ? 'en-GB' : 'fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
      mast.innerHTML = '<div class="pkb-mast-top"><a href="#today" data-route="today">‹ ' + T('Tous les marchés', 'All markets') + '</a><span>' + esc(day) + '</span>' +
        '<button type="button" class="pkb-mast-letter">' + T('Newsletter', 'Newsletter') + '</button>' +
        '<button type="button" class="pkb-mast-ask">' + T('Demander à Ask', 'Ask a question') + '</button></div>' +
        '<div class="pkb-mast-name" translate="no">Around the <span>Klock</span></div>' +
        '<div class="pkb-mast-tag">' + T('Actualités, textes officiels et agenda de l’énergie · France et Europe', 'Energy news, official texts and agenda · France and Europe') + '</div>';
      mast.addEventListener('click', e => {
        if (e.target.closest('.pkb-mast-letter')) { if (window.PKSetup) PKSetup.settings('newsletter'); return; }
        if (e.target.closest('.pkb-mast-ask')) { if (typeof window.askOpen === 'function') askOpen(); else { const b = document.getElementById('ask-open'); if (b) b.click(); } }
      });
    }
    const pg = activePage();
    if (pg && mast.parentNode !== pg) pg.insertBefore(mast, pg.firstChild);
    // the time of the last update moves into the masthead, Ask is the masthead's button: the bar keeps the path and the views
    const upd = document.getElementById('news-updated'), top = mast.querySelector('.pkb-mast-top');
    if (upd && top && upd.parentNode !== top) { upd.classList.add('pkb-mast-upd'); top.insertBefore(upd, top.querySelector('.pkb-mast-letter')); }
    const f = upd && document.querySelector('#page-news .pr-tabs-bar-filters'); if (f && f.style.display !== 'none') f.style.display = 'none';
    document.querySelectorAll('#news-tabs .tab-btn[data-nv]').forEach(b => {
      const t = VEILLE_TABS[b.dataset.nv], tx = b.firstChild; if (!t || b.dataset.pkb) return;
      b.dataset.pkb = '1';
      if (tx && tx.nodeType === 3) tx.textContent = T(t[0], t[1]) + (b.children.length ? ' ' : ''); else b.insertBefore(document.createTextNode(T(t[0], t[1])), b.firstChild);
    });
  }

  let syncT = 0;
  const later = () => { clearTimeout(syncT); syncT = setTimeout(sync, 30); };
  ['pushState', 'replaceState'].forEach(k => { const f = history[k]; history[k] = function () { try { return f.apply(this, arguments); } finally { later(); if (PKBeta.afterNav) PKBeta.afterNav(); } }; });
  window.addEventListener('popstate', later); window.addEventListener('hashchange', later);
  window.addEventListener('load', () => { setTimeout(sync, 120); setTimeout(sync, 900); });
  document.addEventListener('click', e => { if (e.target.closest('a[data-route], .tab-btn, .pkd-tab')) setTimeout(sync, 150); });
  new MutationObserver(later).observe(main, { attributes: true, attributeFilter: ['class'], subtree: true, childList: false });
  // the section name in the path opens that section in the menu too
  document.addEventListener('click', e => { const a = e.target.closest('a[data-pkb-sec]'); if (a) showSec(a.dataset.pkbSec); });
  sync();

  // ── Today: the originator's benchmarks first, the stories after the figures ──
  (function home() {
    // (owner, 29 Nov. 2026: the classic Today stays the home until a new landing page is designed together) off for now
    if (!/[?&]pkbhome=1/.test(location.search)) return;
    const pg = document.getElementById('page-morning'); if (!pg) return;
    const hdr = pg.querySelector('.mrn2-hdr'), stories = document.getElementById('mrn-stories'), firstVisit = document.getElementById('mrn-first');
    const box = document.createElement('section');
    box.className = 'pkb-orig'; box.id = 'pkb-orig';
    if (hdr) hdr.after(box); else pg.appendChild(box);
    // the three story bubbles stood above the figures: they sit, smaller, in the title row; the first-visit banner
    // goes under the page (the beta notice does its job at the top)
    if (stories && hdr) { hdr.classList.add('pkb-hdr'); hdr.insertBefore(stories, hdr.children[1] || null); }
    if (firstVisit) pg.appendChild(firstVisit);
    const num = (v, d) => (v == null || isNaN(v)) ? '–' : Number(v).toLocaleString(EN ? 'en-GB' : 'fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
    const get = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
    const day = iso => { const d = new Date(iso + 'T12:00:00Z'); return isNaN(d) ? iso : d.toLocaleDateString(EN ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' }); };
    const month = ym => { const d = new Date(ym + '-15T12:00:00Z'); return isNaN(d) ? ym : d.toLocaleDateString(EN ? 'en-GB' : 'fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }); };
    const delta = (a, b, unit) => { if (a == null || b == null) return ''; const x = a - b; if (Math.abs(x) < 0.005) return ''; return '<span class="' + (x > 0 ? 'up' : 'down') + '">' + (x > 0 ? '▲ +' : '▼ −') + num(Math.abs(x), 2) + '</span> ' + unit; };
    const tile = (route, label, value, unit, sub) => '<a class="pkb-tile" href="#' + route + '" data-route="' + route + '"><span class="pkb-tile-l">' + label + '</span><span class="pkb-tile-v">' + value + (unit ? '<small>' + unit + '</small>' : '') + '</span>' +
      '<span class="pkb-tile-s">' + sub + '</span><span class="pkb-tile-go">' + esc(L(byRoute[route])) + ' →</span></a>';
    // two figures in one tile (solar and wind), each under its name
    const pair = (a, b) => '<span class="pkb-tile-2"><span><i>' + T('solaire', 'solar') + '</i>' + a + '</span><span><i>' + T('éolien', 'wind') + '</i>' + b + '</span></span>';
    Promise.all([get('data/history/ppa_benchmark.json'), get('data/m0.json'), get('data/history/bess_da.json')]).then(([ppa, m0, bess]) => {
      const out = [];
      let stamp = '';
      if (ppa && ppa.days) {
        const ks = Object.keys(ppa.days).sort(), d = ppa.days[ks[ks.length - 1]], prev = ppa.days[ks[ks.length - 2]] || {};
        stamp = day(ks[ks.length - 1]);
        const years = String(d.tenor || '').split('-'), ten = years.length > 1 ? years[0] + '–' + years[years.length - 1] : (d.tenor || '');
        [['solar', T('PPA de référence · solaire', 'Reference PPA · solar')], ['wind', T('PPA de référence · éolien', 'Reference PPA · wind')]].forEach(([k, lab]) => {
          if (!d[k]) return;
          out.push(tile('tools/ppa', lab, num(d[k].ppa, 2), '€/MWh', T('livraison ', 'delivery ') + ten + ' · ' + (delta(d[k].ppa, prev[k] && prev[k].ppa, T('vs veille', 'vs day before')) || T('inchangé vs veille', 'unchanged vs day before'))));
        });
      }
      if (m0 && m0.months && m0.months.length) {
        const done = m0.months.filter(x => x.complete), m = done[done.length - 1] || m0.months[m0.months.length - 1];
        out.push(tile('renewables/capture', T('Taux de capture · ', 'Capture rate · ') + month(m.month), pair(num(m.solarRatio * 100, 0) + ' %', num(m.windRatio * 100, 0) + ' %'), '', T('part du prix base du mois (', 'share of the month’s baseload (') + num(m.base, 1) + ' €/MWh)'));
        out.push(tile('renewables/m0', 'M0 · ' + month(m.month), pair(num(m.solarM0, 1), num(m.windM0, 1)), '', T('€/MWh, recalculé avant la publication de la CRE', '€/MWh, recomputed before the CRE publishes')));
      }
      if (bess && bess.summary_ltm && bess.summary_ltm['2h']) {
        const b2 = bess.summary_ltm['2h'], b4 = bess.summary_ltm['4h'] || {};
        // two tiles (2 h and 4 h): the row of benchmarks keeps an even count (owner, 23 Nov. 2026)
        out.push(tile('markets/bess', T('Batterie 2 h · valeur day-ahead', '2 h battery · day-ahead value'), num(b2.pf, 1), 'k€/MW/' + T('an', 'yr'), T('12 mois glissants, prévision parfaite', 'last 12 months, perfect foresight')));
        if (b4.pf != null) out.push(tile('markets/bess', T('Batterie 4 h · valeur day-ahead', '4 h battery · day-ahead value'), num(b4.pf, 1), 'k€/MW/' + T('an', 'yr'), T('12 mois glissants, prévision parfaite', 'last 12 months, perfect foresight')));
      }
      if (!out.length) { box.remove(); return; }
      box.innerHTML = '<div class="pkb-orig-h"><b>' + T('Repères d’origination · France', 'Origination benchmarks · France') + '</b><span>' + (stamp ? T('PPA calculé le ', 'PPA computed on ') + stamp + ' · ' : '') +
        T('sources : pricer PowerKlock, RTE (ODRÉ), ENTSO-E', 'sources: PowerKlock pricer, RTE (ODRÉ), ENTSO-E') + '</span></div>' + out.join('');
    });
  })();

  // ── one chart grid: four standard heights chosen by what the chart holds (owner, 6 Dec. 2026: « certains graphs
  // demandent plus d'espace, d'autres moins pour être lisibles ») ──
  // S 220 px: a few bars or one short series; M 300 px: the usual chart; L 400 px: many series, a long key, stacks
  // of many sources, two value axes with several series; XL 480 px: dense charts (heatmaps, a dozen series or more).
  // A horizontal bar chart grows with its number of rows (one row = 22 px), beyond XL if it must. Charts side by side
  // share the tallest height of their row. A chart may ask for its level with options.pkHeight ('S', 'M', 'L', 'XL').
  // Only charts drawn by Chart.js with a free height (maintainAspectRatio: false) whose box holds that one canvas are
  // touched; a chart that needs its own height (timeline of outages: one row per unit, maps, the spiral) keeps it.
  // ?pkbsize=0 turns this off.
  const SIZE_ON = !/[?&]pkbsize=0/.test(location.search);
  const KEEP = new Set(['ro-tl', 'rp-canvas']);   // timelines and maps: their height carries information
  const HEIGHTS = { S: 220, M: 300, L: 400, XL: 480 };
  PKBeta.chartHeights = HEIGHTS;
  function chartLevel(ch, width) {
    const cfg = ch.config, o = ch.options || {}, type = cfg.type;
    const ask = o.pkHeight || (cfg.options && cfg.options.pkHeight);
    if (ask && HEIGHTS[ask]) return HEIGHTS[ask];
    const ds = (ch.data.datasets || []).filter((d, i) => d && !(typeof d.label === 'string' && d.label.charAt(0) === '_') && ch.isDatasetVisible(i));
    const npts = ds.reduce((m, d) => Math.max(m, Array.isArray(d.data) ? d.data.length : 0), 0);
    const ncat = Math.max((ch.data.labels || []).length, npts);
    const lg = o.plugins && o.plugins.legend, keyOn = !!(lg && lg.display !== false);
    const nkey = keyOn && ch.legend && ch.legend.legendItems ? ch.legend.legendItems.length : 0;
    // series the reader tells apart: the key's entries when there is a key (bands and Monte Carlo paths have none)
    const series = keyOn && nkey ? Math.min(nkey, ds.length) : ds.length;
    // rows of the key as Chart.js laid it out (an estimate of ~120 px per entry before the first layout)
    const lw = keyOn && ch.legend && Array.isArray(ch.legend.lineWidths) ? ch.legend.lineWidths.length : 0;
    const keyRows = lw || (nkey ? Math.ceil(nkey * 120 / Math.max(width, 200)) : 0);
    const axes = Object.keys(ch.scales || {}).filter(k => ch.scales[k].axis === 'y' && ch.scales[k].options.display !== false).length;
    const stacked = Object.values(o.scales || {}).some(sc => sc && sc.stacked);
    const LV = ['S', 'M', 'L', 'XL'];
    const atLeast = (lv, m) => LV[Math.max(LV.indexOf(lv), LV.indexOf(m))];
    if (type === 'matrix') return HEIGHTS.XL;   // heatmaps
    // horizontal bars: one 22 px row per category, beyond XL when the list is long
    if (o.indexAxis === 'y') return Math.max(HEIGHTS.S, Math.min(Math.max(ncat, 1) * 22 + 60 + keyRows * 18, 1400));
    let lv;
    if (type === 'bar') {
      const barDs = ds.filter(d => (d.type || type) === 'bar').length || 1;
      const bars = stacked ? ncat : ncat * barDs;
      lv = bars <= 12 ? 'S' : 'M';
      if (stacked && series >= 5) lv = atLeast(lv, 'M');   // thin segments need height
      if (series >= 10 && ncat > 24) lv = atLeast(lv, 'L');
    } else {
      lv = series <= 1 && ncat <= 14 ? 'S' : 'M';
      if (series >= 6) lv = 'L';
      if (series >= 10) lv = 'XL';
    }
    if (axes >= 2 && series >= 4) lv = atLeast(lv, 'L');
    if (keyRows >= 3) lv = atLeast(lv, 'L');   // a key on three rows or more eats the plot
    if (keyRows >= 5) lv = atLeast(lv, 'XL');
    if (lv === 'S' && keyRows >= 1 && width < 480) lv = 'M';   // a narrow card loses its plot to the key
    return HEIGHTS[lv];
  }
  function sizeCharts() {
    if (!SIZE_ON || !window.Chart) return;
    // a dashboard tile is sized by its owner; the home's cards are previews laid out by their own grid
    const root = activeRoot(); if (!root || root.id === 'page-mydash' || root.id === 'page-pkhome') return;
    const todo = [];
    root.querySelectorAll('canvas').forEach(c => {
      if (c.offsetParent === null || c.closest('.pkd-item, .grid-stack-item')) return;
      const ch = Chart.getChart(c), box = c.parentElement; if (!box) return;
      const r = c.getBoundingClientRect();
      if (KEEP.has(c.id) || c.closest('[data-pkb-own-height]')) return;   // a box that sets its own height (paired charts of an entry page)
      if (!ch || ch.options.maintainAspectRatio !== false) return;
      if (r.width < 300 || r.height < 120) return;   // sparklines in tiles keep their size
      if (box.querySelectorAll('canvas').length !== 1) return;
      if (Math.abs(box.getBoundingClientRect().height - r.height) > 24) return;   // the box is not the chart's own
      const type = ch.config.type;
      if (type === 'doughnut' || type === 'pie' || type === 'radar' || type === 'polarArea') return;   // round charts keep their square
      // the level is worked out again for each new chart drawn on the canvas (other zone, other period, other data)
      const same = c.dataset.pkbChart === String(ch.id) && c.dataset.pkbSized;
      // a block may set the level of its charts (data-pkb-level="M": the key charts of an overview)
      const fixed = c.closest('[data-pkb-level]'), lvl = fixed && HEIGHTS[fixed.dataset.pkbLevel];
      todo.push({ c, ch, box, r, want: lvl || (same ? +c.dataset.pkbSized : chartLevel(ch, r.width)) });
    });
    // charts side by side: one height for the row (a long ranked list beside a chart lifts it to XL at most)
    todo.forEach(a => todo.forEach(b => {
      if (a === b || !(a.r.right <= b.r.left + 4 || b.r.right <= a.r.left + 4)) return;   // not beside each other
      const top = Math.max(a.r.top, b.r.top), bot = Math.min(a.r.bottom, b.r.bottom);
      if (bot - top > 0.5 * Math.min(a.r.height, b.r.height)) {
        const hi = Math.max(a.want, b.want), m = hi > HEIGHTS.XL ? Math.max(Math.min(a.want, b.want), HEIGHTS.XL) : hi;
        a.want = Math.max(a.want, m); b.want = Math.max(b.want, m); a.pair = b.pair = true;
      }
    }));
    // first every height, then the measures: a chart shrunk before its neighbour would read the neighbour's old height
    const set = todo.filter(({ c, ch, box, r, want, pair }) => {
      c.dataset.pkbSized = String(want); c.dataset.pkbChart = String(ch.id);
      // a chart beside a chart fills its card: a cut to L left by an earlier pass, when its neighbour was not drawn yet,
      // is undone (it kept 103 px of empty card under Morning › capture rates, smoke test, 11 Dec. 2026)
      const stale = pair && box.style.flex === '0 0 auto';
      if (stale) box.style.flex = '';
      if (Math.abs(r.height - want) < 6 && !stale) return false;
      box.classList.add('pkb-sized');
      box.style.height = want + 'px'; box.style.minHeight = '0'; box.style.maxHeight = 'none';
      if (c.style.height) c.style.height = want + 'px';
      return true;
    });
    set.forEach(({ c, ch, box, want, pair }) => {
      // a chart stretched by its card to the height of a tall neighbour (a table beside it): up to XL it keeps
      // filling its card; beyond, it takes the L height and stops growing. Not when the neighbour is a chart sized in
      // the same row: its taller header stretches the row for a moment, and cutting this chart to L left 80 to 190 px
      // of empty card under it (Morning › production, smoke test, 11 Dec. 2026)
      const h = box.getBoundingClientRect().height;
      if (h > want + 24 && !pair) {
        const L = HEIGHTS.L + 'px';
        if (h > HEIGHTS.XL) { box.style.flex = '0 0 auto'; box.style.height = L; c.dataset.pkbSized = String(HEIGHTS.L); if (c.style.height) c.style.height = L; }
        else c.dataset.pkbSized = String(Math.round(h));
      }
      try { ch.resize(); } catch (e) { /* the chart resizes by itself on the next frame */ }
    });
  }
  let sizeT = 0;
  const sizeLater = () => { clearTimeout(sizeT); sizeT = setTimeout(sizeCharts, 500); };
  window.addEventListener('load', () => setTimeout(sizeCharts, 1500));
  window.addEventListener('resize', () => { document.querySelectorAll('canvas[data-pkb-sized]').forEach(c => { delete c.dataset.pkbSized; }); sizeLater(); });
  document.addEventListener('click', () => { sizeLater(); setTimeout(sizeCharts, 2500); });
  window.addEventListener('popstate', sizeLater);
  // a chart drawn later (slow data, a section unfolded by code) is sized too: once after the last new chart
  try { if (window.Chart && Chart.register) Chart.register({ id: 'pkbSize', afterInit() { sizeLater(); } }); } catch (e) { /* the clicks and page changes above still size the charts */ }
  new MutationObserver(ms => { if (ms.some(m => m.target.classList && m.target.classList.contains('hist-section'))) sizeLater(); })
    .observe(main, { attributes: true, attributeFilter: ['class'], subtree: true });
  PKBeta.sizeCharts = sizeCharts;
  PKBeta.chartLevel = chartLevel;
  PKBeta.afterNav = () => { sizeLater(); setTimeout(sizeCharts, 2500); };
})();

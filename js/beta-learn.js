// ════════════════════════════════════════════════════════════════════
// BETA · Formation › Vidéos (#learn/videos) and Formation › Fiches (#learn/guides), loaded by js/beta.js when the beta is on.
// (owner, 8 Dec. 2026: GO on the mockup) a section the owner fills over time with explainer films and written guides.
// The Day-ahead template: sticky bar (the shell writes the path Formation › Page), collapsible sections, one source line
// under each item and its method in a folded « Méthode et sources » block. Never on a shared dashboard (#solo=): the
// beta shell, and so these pages, is not loaded there.
//
// ── Adding an item: one entry in VIDEOS or GUIDES below, nothing else ──
// Every text is { fr, en }. A film is in one language (lang); its page says when there is no version in the other.
//   VIDEOS: { id, src, poster, lang, date (the EVENT or subject date, ISO), dur (s, shown until the file's own is read),
//             title, by, keys: [ … ], sources, method: [ paragraphs ], links: [[route, label]], soon }
//   GUIDES: { id, date (ISO, last reviewed), read (minutes), title, lead, sections: [{ h, body: [ paragraphs ] }],
//             sources, soon }
// An entry with soon: true is drawn as a « Bientôt » card (title and one line only). Texts are HTML written here, never
// data from elsewhere. Films live in assets/formation/ (one copy; the office TV screen reads the same file).
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  if (!window.PKBeta || !PKBeta.on) return;
  const main = document.querySelector('main.main'); if (!main) return;
  const EN = !!(window.PKI18n && PKI18n.lang === 'en');
  const T = (fr, en) => (EN ? en : fr);
  const L = o => (o && typeof o === 'object' ? T(o.fr, o.en) : o || '');
  const BRAND = '<span translate="no">PowerKlock</span>';

  const VIDEOS = [
    { id: 'equilibrage-2026-12-07', src: 'assets/formation/equilibrage_2026-12-07.mp4?v=7', poster: 'assets/formation/equilibrage_2026-12-07_poster.jpg',
      lang: 'fr', date: '2026-12-07', dur: 265,
      title: { fr: 'Équilibrage : pourquoi le prix des écarts a atteint 4 711 €/MWh le 7 décembre 2026', en: 'Balancing: why the imbalance price reached €4,711/MWh on 7 December 2026' },
      by: { fr: 'Un film ' + BRAND + ' tiré des prévisions, des réserves et des prix de la journée, quart d’heure par quart d’heure.', en: 'A ' + BRAND + ' film drawn from the day’s forecasts, reserves and prices, quarter-hour by quarter-hour.' },
      keys: [
        { fr: '<b>4 711 €/MWh à 15h15</b> le lundi 7 décembre 2026 : le prix de règlement des écarts français le plus haut depuis au moins 2016, quatorze fois le prix spot du même quart d’heure (333 €/MWh).',
          en: '<b>€4,711/MWh at 15:15</b> on Monday 7 December 2026: the highest French imbalance settlement price since at least 2016, fourteen times the spot price of the same quarter-hour (€333/MWh).' },
        { fr: '<b>Une double erreur de prévision</b> : moins de solaire et plus de consommation qu’annoncé la veille ; l’écart cumulé dépasse 10 GW à 14h. La plupart des responsables d’équilibre s’appuient sur les mêmes grands modèles météo et se sont trompés dans le même sens.',
          en: '<b>A double forecast error</b>: less solar and more demand than announced the day before; the combined gap exceeds 10 GW at 14:00. Most balance responsible parties rely on the same large weather models and erred in the same direction.' },
        { fr: '<b>Les réserves au plus haut</b> : RTE reçoit jusqu’à 3 GW par les contrats de secours avec les gestionnaires de réseau voisins (plus d’un quart de tout le secours reçu depuis 2020) et sollicite massivement la réserve secondaire, dont le prix marginal atteint 14 458 €/MWh, tout près du plafond de 15 000.',
          en: '<b>Reserves at their highest</b>: RTE receives up to 3 GW through emergency assistance contracts with neighbouring grid operators (over a quarter of all such help received since 2020) and calls heavily on the secondary reserve, whose marginal price reaches €14,458/MWh, close to the €15,000 cap.' },
        { fr: '<b>Le coût d’une erreur</b> : pour un agrégateur solaire calé sur la prévision nationale de la veille, environ 600 €/MWc d’écarts ce jour-là, contre 5 €/MWc un jour ordinaire.',
          en: '<b>The cost of an error</b>: for a solar aggregator relying on the previous day’s national forecast, about €600/MWp of imbalance costs that day, against €5/MWp on an ordinary day.' },
        { fr: '<b>La mise en commun européenne dans les deux sens</b> : le 3 décembre, pendant la Dunkelflaute, la France exportait ; le 7, elle importait.',
          en: '<b>European pooling works both ways</b>: on 3 December, during the Dunkelflaute, France exported; on 7 December it imported.' },
      ],
      sources: { fr: 'Sources : RTE (prix des écarts, énergies d’équilibrage, éCO2mix), ENTSO-E, PICASSO, Energy-Charts, Weather data by Open-Meteo.com · jour de livraison 7 décembre 2026, heures de Paris.',
        en: 'Sources: RTE (imbalance prices, balancing energy, éCO2mix), ENTSO-E, PICASSO, Energy-Charts, Weather data by Open-Meteo.com · delivery day 7 December 2026, Paris time.' },
      method: [
        { fr: 'Prix de règlement des écarts : RTE via ENTSO-E, au quart d’heure, valeur provisoire du 15h15 (4 711 €/MWh). Il découle des énergies d’équilibrage activées : leur prix moyen pondéré, majoré d’environ 5 %. Prix spot : day-ahead français du même quart d’heure. Réserve secondaire : prix marginal de la plateforme européenne PICASSO, moyenne des cycles de 4 secondes du quart d’heure ; « d’ordinaire » est la médiane du 1er au 12 décembre.',
          en: 'Imbalance settlement price: RTE via ENTSO-E, by quarter-hour, provisional value at 15:15 (€4,711/MWh). It follows from the activated balancing energy: its weighted average price, plus about 5%. Spot price: French day-ahead of the same quarter-hour. Secondary reserve: marginal price of the European PICASSO platform, average of the quarter-hour’s 4-second cycles; « ordinary » is the median from 1 to 12 December.' },
        { fr: 'Erreurs de prévision : consommation réalisée face à la prévision de RTE de la veille (éCO2mix) ; solaire réalisé (éCO2mix) face à la prévision de la veille (Energy-Charts). Ciel et températures : modèles CEPMMT et Météo-France, prévision de la veille et réalisé (Open-Meteo). Fréquence : Energy-Charts, mesurée à Fribourg. Secours : énergie reçue par la France au titre des contrats de secours entre gestionnaires de réseau (RTE), du 1er janvier 2020 au 15 décembre 2026.',
          en: 'Forecast errors: actual demand against RTE’s day-ahead forecast (éCO2mix); actual solar (éCO2mix) against the day-ahead forecast (Energy-Charts). Sky and temperatures: ECMWF and Météo-France models, day-ahead forecast and actual (Open-Meteo). Frequency: Energy-Charts, measured in Freiburg. Emergency assistance: energy received by France under the emergency contracts between grid operators (RTE), 1 January 2020 to 15 December 2026.' },
        { fr: 'Coût pour un agrégateur : un portefeuille solaire fictif ramené au parc français installé, vendu la veille sur la prévision nationale, dont l’écart est réglé au prix des écarts au quart d’heure. C’est un ordre de grandeur, pas le résultat d’un acteur réel. Les chiffres du film sont ceux du site le jour de sa fabrication ; une donnée corrigée depuis par sa source peut différer de quelques unités.',
          en: 'Cost for an aggregator: a notional solar portfolio scaled to the French installed fleet, sold the day before on the national forecast, with its imbalance settled at the quarter-hourly imbalance price. It is an order of magnitude, not a real player’s result. The film’s figures are the site’s on the day it was made; a figure corrected since by its source may differ by a few units.' },
      ],
      links: [['markets/spot/imbalance', { fr: 'Le prix des écarts et des réserves (Équilibrage)', en: 'Imbalance and reserve prices (Balancing)' }], ['learn/guides', { fr: 'La fiche « L’équilibrage et le prix des écarts »', en: 'The guide « Balancing and the imbalance price »' }]] },
    { id: 'dunkelflaute-2026-12-03', src: 'assets/formation/dunkelflaute_2026-12-03.mp4?v=10', poster: 'assets/formation/dunkelflaute_2026-12-03_poster.jpg',
      lang: 'fr', date: '2026-12-03', dur: 198,
      title: { fr: 'Dunkelflaute : pourquoi le prix a atteint 865 €/MWh le 3 décembre 2026', en: 'Dunkelflaute: why the price reached €865/MWh on 3 December 2026' },
      by: { fr: 'Un film ' + BRAND + ' tiré des prix et de la production de la journée, quart d’heure par quart d’heure.', en: 'A ' + BRAND + ' film drawn from the day’s prices and generation, quarter-hour by quarter-hour.' },
      keys: [
        { fr: '<b>865 €/MWh à 18h45</b> le jeudi 3 décembre 2026 : le prix day-ahead français le plus haut depuis août 2022 ; 368 €/MWh en moyenne sur la journée.',
          en: '<b>€865/MWh at 18:45</b> on Thursday 3 December 2026: the highest French day-ahead price since August 2022; €368/MWh on average over the day.' },
        { fr: '<b>Une Dunkelflaute</b> : à 18h45, 8,9 GW d’éolien et de solaire en moins que le samedi 28 novembre à la même heure (244 €/MWh). Avec une forte consommation et l’export, on arrive au bout du merit order.',
          en: '<b>A Dunkelflaute</b>: at 18:45, 8.9 GW less wind and solar than on Saturday 28 November at the same time (€244/MWh). With high demand and exports, the merit order runs to its end.' },
        { fr: '<b>Pas le prix du gaz</b> : il a baissé ce jour-là (TTF à 81,6 €/MWh) ; le pic vient du manque de vent.',
          en: '<b>Not the gas price</b>: it fell that day (TTF at €81.6/MWh); the peak comes from the lack of wind.' },
        { fr: '<b>Le couplage européen</b> : nos voisins manquaient encore plus d’électricité et la France leur vendait la sienne. Le soir, 14 zones de marché ont le même prix ; seules l’Espagne et l’Italie, aux interconnexions saturées, restent plus bas.',
          en: '<b>European coupling</b>: the neighbours were even shorter and France sold them its output. In the evening 14 bidding zones share one price; only Spain and Italy, behind saturated interconnectors, stay lower.' },
      ],
      sources: { fr: 'Sources : RTE éCO2mix, ENTSO-E, ACER, Energy-Charts, Open-Meteo · jour de livraison 3 décembre 2026, heures de Paris.',
        en: 'Sources: RTE éCO2mix, ENTSO-E, ACER, Energy-Charts, Open-Meteo · delivery day 3 December 2026, Paris time.' },
      method: [
        { fr: 'Prix : day-ahead français au quart d’heure (ENTSO-E), jour de livraison 3 décembre 2026 en heure de Paris ; la moyenne du jour est la moyenne publiée, pas celle des 96 quarts d’heure recalculée. Production par filière : RTE éCO2mix. Vent et soleil sur l’Europe : Energy-Charts et Open-Meteo. Gaz : TTF du jour. Plafond du day-ahead européen (4 000 €/MWh) : ACER.',
          en: 'Prices: French day-ahead by quarter-hour (ENTSO-E), delivery day 3 December 2026 in Paris time; the day’s average is the published average, not the mean of the 96 quarter-hours. Generation by technology: RTE éCO2mix. Wind and sun over Europe: Energy-Charts and Open-Meteo. Gas: the day’s TTF. European day-ahead price cap (€4,000/MWh): ACER.' },
        { fr: 'La courbe d’offre du film est un schéma : seuls les deux prix qu’elle porte (244 et 865 €/MWh) sont réels. Les chiffres du film sont ceux du site le jour de sa fabrication ; une donnée corrigée depuis par sa source peut différer de quelques unités.',
          en: 'The film’s supply curve is a sketch: only the two prices it carries (€244 and €865/MWh) are real. The film’s figures are the site’s on the day it was made; a figure corrected since by its source may differ by a few units.' },
      ],
      links: [['markets/spot', { fr: 'Les prix day-ahead (Day-ahead)', en: 'Day-ahead prices (Day-ahead)' }], ['system/generation', { fr: 'La production (Mix de production)', en: 'Generation (Generation mix)' }]] },
    { id: 'price-formation', soon: true, title: { fr: 'Comment se forme le prix de l’électricité', en: 'How the power price is set' },
      lead: { fr: 'L’ordre de mérite, la courbe d’offre et la dernière centrale appelée.', en: 'The merit order, the supply curve and the last plant called.' } },
    { id: 'balancing', soon: true, title: { fr: 'L’équilibrage du réseau', en: 'Balancing the grid' },
      lead: { fr: 'Écarts, réserves FCR, aFRR et mFRR : qui corrige quoi, et à quel prix.', en: 'Imbalances, FCR, aFRR and mFRR reserves: who corrects what, at what price.' } },
    { id: 'negative-prices', soon: true, title: { fr: 'Les prix négatifs', en: 'Negative prices' },
      lead: { fr: 'Pourquoi le prix passe sous zéro les midis de printemps.', en: 'Why the price drops below zero at spring middays.' } },
  ];

  const GUIDES = [
    { id: 'day-ahead', soon: true, title: { fr: 'Comment se forme le prix day-ahead', en: 'How the day-ahead price is set' },
      lead: { fr: 'Les offres, l’enchère de midi, le couplage européen et le prix de chaque quart d’heure.', en: 'The bids, the noon auction, European coupling and the price of each quarter-hour.' } },
    { id: 'imbalance', date: '2026-12-11', read: 7, title: { fr: 'L’équilibrage et le prix des écarts', en: 'Balancing and the imbalance price' },
      lead: { fr: 'Ce que RTE corrige en temps réel et ce que paie un producteur qui se trompe, avec le 7 décembre 2026 pour exemple.', en: 'What RTE corrects in real time and what a producer who is off pays, with 7 December 2026 as the example.' },
      sections: [
        { h: { fr: 'Équilibrer, seconde après seconde', en: 'Balancing, second by second' },
          body: [
            { fr: 'L’électricité ne se stocke presque pas sur le réseau : à chaque instant, la production doit égaler la consommation et les échanges avec les voisins. Le signe visible de cet équilibre est la <b>fréquence</b>, 50 Hz sur tout le réseau européen interconnecté. Quand il manque de la production, la fréquence baisse ; quand il y en a trop, elle monte. En temps normal, elle reste à quelques centièmes de hertz de 50 Hz.',
              en: 'Electricity is hardly stored on the grid: at every moment generation must match consumption and exchanges with neighbours. The visible sign of this balance is the <b>frequency</b>, 50 Hz across the whole interconnected European grid. When generation is short, frequency falls; when there is too much, it rises. In normal times it stays within a few hundredths of a hertz of 50 Hz.' },
            { fr: 'Chaque fournisseur, producteur ou négociant est rattaché à un <b>responsable d’équilibre</b>, qui s’engage la veille à injecter autant qu’il soutire, quart d’heure par quart d’heure. Le marché du lendemain et le marché infrajournalier servent à préparer cet équilibre. Ce qui reste d’erreur en temps réel, c’est <b>RTE</b>, gestionnaire du réseau de transport, qui le corrige.',
              en: 'Every supplier, producer or trader belongs to a <b>balance responsible party</b>, which commits the day before to inject as much as it withdraws, quarter-hour by quarter-hour. The day-ahead and intraday markets are where this balance is prepared. Whatever error is left in real time is corrected by <b>RTE</b>, the transmission system operator.' },
          ] },
        { h: { fr: 'Les trois étages de réserves', en: 'The three layers of reserves' },
          body: [
            { fr: '<b>La réserve primaire (FCR)</b> réagit seule, en quelques secondes, à l’écart de fréquence. Elle est partagée par tout le réseau européen et ne fait que freiner la chute ou la hausse.',
              en: '<b>Frequency containment reserve (FCR)</b> reacts on its own, within seconds, to the frequency deviation. It is shared by the whole European grid and only slows the fall or the rise.' },
            { fr: '<b>La réserve secondaire automatique (aFRR)</b> prend le relais en quelques minutes : un signal envoyé en continu par RTE pousse à la hausse ou à la baisse les centrales et les batteries qui la fournissent, pour ramener la fréquence et les échanges aux frontières à leur valeur prévue.',
              en: '<b>Automatic frequency restoration reserve (aFRR)</b> takes over within minutes: a signal sent continuously by RTE moves the plants and batteries that provide it up or down, to bring frequency and cross-border exchanges back to their scheduled values.' },
            { fr: '<b>La réserve tertiaire manuelle (mFRR)</b> est appelée à la demande, en un quart d’heure environ, pour soulager la réserve secondaire quand l’écart dure. Elle passe par le mécanisme d’ajustement de RTE.',
              en: '<b>Manual frequency restoration reserve (mFRR)</b> is called on request, in about a quarter of an hour, to relieve the secondary reserve when the gap lasts. It goes through RTE’s balancing mechanism.' },
            { fr: 'RTE achète à l’avance la <b>capacité</b> de ces réserves (être disponible) ; il paie ensuite l’<b>énergie</b> réellement activée. Ce sont deux prix différents : la page Réserves du site montre le premier, pas le second.',
              en: 'RTE buys the <b>capacity</b> of these reserves in advance (being available); it then pays for the <b>energy</b> actually activated. These are two different prices: the site’s Reserves page shows the first, not the second.' },
          ] },
        { h: { fr: 'PICASSO, MARI et le plafond de 15 000 €/MWh', en: 'PICASSO, MARI and the €15,000/MWh cap' },
          body: [
            { fr: 'Depuis 2025 pour la réserve secondaire (plateforme européenne <b>PICASSO</b>) et avril 2026 pour la réserve tertiaire (plateforme <b>MARI</b>), RTE met ses offres en commun avec celles des autres gestionnaires de réseau européens. Les offres les moins chères sont activées d’abord, où qu’elles soient, tant que les interconnexions le permettent, et toutes celles d’une même zone reçoivent le même prix : celui de la dernière offre activée.',
              en: 'Since 2025 for the secondary reserve (European platform <b>PICASSO</b>) and April 2026 for the tertiary reserve (platform <b>MARI</b>), RTE pools its bids with those of the other European grid operators. The cheapest bids are activated first, wherever they are, as long as interconnectors allow, and all bids in one area receive the same price: that of the last bid activated.' },
            { fr: 'Ce prix est borné par un <b>plafond harmonisé de 15 000 €/MWh</b> (et un plancher de −15 000 €/MWh), fixé par l’ACER, le régulateur européen. Quand la demande de réserve dépasse les offres disponibles, le prix touche ce plafond : c’est un signal de pénurie, pas une erreur de données.',
              en: 'This price is bounded by a <b>harmonised cap of €15,000/MWh</b> (and a floor of −€15,000/MWh), set by ACER, the European regulator. When the demand for reserve exceeds the bids available, the price hits the cap: it is a scarcity signal, not a data error.' },
          ] },
        { h: { fr: 'Le prix des écarts en France : une moyenne, pas un maximum', en: 'The French imbalance price: an average, not a maximum' },
          body: [
            { fr: 'Après coup, RTE calcule l’écart de chaque responsable d’équilibre par quart d’heure et le lui facture. Quand le système manque d’énergie, un responsable lui aussi en déficit paie le <b>prix de règlement des écarts négatifs</b> : PRE− = PMP × (1 + k).',
              en: 'Afterwards, RTE works out each balance responsible party’s imbalance per quarter-hour and bills it. When the system is short, a party that is also short pays the <b>negative imbalance settlement price</b>: PRE− = PMP × (1 + k).' },
            { fr: '<b>PMP</b> est un prix moyen, pondéré par les volumes, de l’énergie que RTE a activée à la hausse pendant le quart d’heure ; ce qu’il contient et le prix de chaque composante sont définis par les règles de marché de RTE. <b>k</b> est un petit coefficient fixé par ces mêmes règles, qui rend l’écart un peu plus cher que l’énergie qui l’a corrigé.',
              en: '<b>PMP</b> is an average price, weighted by volumes, of the energy RTE activated upward during the quarter-hour; what it includes and the price of each part are set by RTE’s market rules. <b>k</b> is a small coefficient set by the same rules, which makes the imbalance slightly dearer than the energy that corrected it.' },
            { fr: 'D’où un point qui surprend souvent : le prix des écarts n’est <b>pas le prix le plus haut</b> atteint dans le quart d’heure. Quelques minutes au plafond de 15 000 €/MWh se mélangent à d’autres énergies, moins chères, et la moyenne pondérée reste en dessous. Chaque pays a sa propre règle, et deux pays voisins peuvent afficher des prix très différents au même moment.',
              en: 'Hence a point that often surprises: the imbalance price is <b>not the highest price</b> reached in the quarter-hour. A few minutes at the €15,000/MWh cap mix with other, cheaper energy, and the weighted average stays below. Each country has its own rule, and two neighbouring countries can show very different prices at the same moment.' },
          ] },
        { h: { fr: 'Exemple : le lundi 7 décembre 2026', en: 'Example: Monday 7 December 2026' },
          body: [
            { fr: '<b>L’erreur</b> : l’après-midi, la consommation française dépasse la prévision de la veille de RTE jusqu’à 7,2 GW (à 16h) et le solaire ne produit que 5,8 GW à 14h, contre 9,3 GW prévus. Au total, en ajoutant l’éolien, il manque près de 10 GW à 14h. RTE a attribué l’écart à une météo plus froide et plus brumeuse que prévu (propos rapportés par GreenUnivers).',
              en: '<b>The miss</b>: in the afternoon French demand runs up to 7.2 GW above RTE’s day-ahead forecast (at 16:00) and solar produces only 5.8 GW at 14:00, against 9.3 GW forecast. In all, adding wind, nearly 10 GW are missing at 14:00. RTE put the gap down to weather colder and foggier than forecast (as reported by GreenUnivers).' },
            { fr: '<b>Le réseau</b> : la fréquence passe sous 49,95 Hz de 14h33 à 15h00 et descend à 49,889 Hz à 14h52. C’est bas, mais pas inédit : elle était déjà descendue à 49,856 Hz le 14 juin 2022.',
              en: '<b>The grid</b>: frequency stays below 49.95 Hz from 14:33 to 15:00 and falls to 49.889 Hz at 14:52. That is low, but not unprecedented: it had already fallen to 49.856 Hz on 14 June 2022.' },
            { fr: '<b>Les réserves</b> : chez le gestionnaire belge Elia, le prix marginal de l’énergie d’équilibrage activée à la hausse reste au plafond de 15 000 €/MWh de 15h15 à 15h44 (28 minutes). Le prix commun de la réserve secondaire s’en approche sans s’y poser : 14 999,99 €/MWh au plus, entre 15h30 et 15h40.',
              en: '<b>The reserves</b>: at the Belgian operator Elia, the marginal price of the upward balancing energy activated stays at the €15,000/MWh cap from 15:15 to 15:44 (28 minutes). The common secondary reserve price nears it without settling on it: €14,999.99/MWh at most, between 15:30 and 15:40.' },
            { fr: '<b>Le prix des écarts</b> : en France, 4 711 €/MWh sur le quart d’heure 15h15-15h30, alors que le marché du lendemain avait fixé 333 €/MWh pour ce quart d’heure. Il dépasse 1 000 €/MWh sur 29 quarts d’heure et vaut 788 €/MWh en moyenne sur la journée. Ces prix sont ceux publiés au 11 décembre : RTE les révise encore les jours suivants (4 525 €/MWh la veille pour ce même quart d’heure). Au même moment, les prix d’activation allemands sont au plafond ou presque (14 546 €/MWh pour la réserve secondaire selon ENTSO-E), tandis que la Belgique, en excédent, règle ses écarts à 183 €/MWh : même plateforme, règles et situations différentes.',
              en: '<b>The imbalance price</b>: in France, €4,711/MWh on the 15:15-15:30 quarter-hour, while the day-ahead price for that quarter-hour was €333/MWh. It is above €1,000/MWh on 29 quarter-hours and averages €788/MWh over the day. These are the prices published on 11 December: RTE still revises them in the following days (€4,525/MWh the day before for the same quarter-hour). At the same moment German activation prices are at or near the cap (€14,546/MWh for the secondary reserve according to ENTSO-E), while Belgium, in surplus, settles at €183/MWh: same platform, different rules and situations.' },
            { fr: '<b>Un système déjà tendu</b> : le fioul (près de 1,3 GW de 10h à 21h) et le charbon (environ 550 MW) tournent déjà le matin, avant que l’erreur n’apparaisse en début d’après-midi. Deux cycles combinés au gaz de Fos-sur-Mer (853 MW à eux deux) sont indisponibles pour préavis de grève selon les déclarations de leur exploitant. Le signal Ecowatt, lui, est resté vert toute la journée : il annonce à l’avance les risques de manque d’électricité, pas une erreur de prévision de quelques heures.',
              en: '<b>A system already tight</b>: oil (nearly 1.3 GW from 10:00 to 21:00) and coal (about 550 MW) are already running in the morning, before the miss appears in the early afternoon. Two gas combined-cycle plants at Fos-sur-Mer (853 MW together) are unavailable on strike notice according to their operator’s declarations. The Ecowatt signal stayed green all day: it announces supply risks in advance, not a forecast error of a few hours.' },
            { fr: 'Les chiffres changent un peu selon le pas de temps. Au quart d’heure (valeurs d’éCO2mix, prévision solaire d’Energy-Charts) : +7,2 GW de consommation à 16h00, 3,5 GW de solaire manquant à 14h00 (9,3 GW prévus, 5,8 GW produits) et environ 10,4 GW de manque à 14h00. En moyenne horaire, sur une même source pour la prévision et le réalisé (Energy-Charts, données publiées sur ENTSO-E, comme sur la page Équilibrage du site) : +7,1 GW à 16h, 3,3 GW de solaire manquant et 9,7 GW de manque entre 14h et 15h, car le soleil baissait déjà dans l’heure.',
              en: 'The figures shift a little with the time step. By the quarter-hour (éCO2mix values, Energy-Charts solar forecast): +7.2 GW of demand at 16:00, 3.5 GW of solar missing at 14:00 (9.3 GW forecast, 5.8 GW produced) and about 10.4 GW short at 14:00. As hourly averages, with forecast and actual from one source (Energy-Charts, data published on ENTSO-E, as on the site’s Balancing page): +7.1 GW at 16:00, 3.3 GW of solar missing and 9.7 GW short between 14:00 and 15:00, as the sun was already setting within the hour.' },
          ] },
      ],
      sources: { fr: 'Sources : RTE (règles de marché), ACER, RTE éCO2mix et Ecowatt (ODRÉ), ENTSO-E, Elia, Energy-Charts / Fraunhofer ISE (CC BY 4.0), déclarations REMIT, GreenUnivers (propos de RTE) · heures de Paris.',
        en: 'Sources: RTE (market rules), ACER, RTE éCO2mix and Ecowatt (ODRÉ), ENTSO-E, Elia, Energy-Charts / Fraunhofer ISE (CC BY 4.0), REMIT declarations, GreenUnivers (RTE’s comments) · Paris time.' } },
    { id: 'forward-curve', soon: true, title: { fr: 'Lire une courbe à terme', en: 'Reading a forward curve' },
      lead: { fr: 'Mois, trimestres, Cal : ce que le marché attend pour les mois et les années à venir.', en: 'Months, quarters, Cal: what the market expects for the months and years ahead.' } },
    { id: 'negative-prices', soon: true, title: { fr: 'Les prix négatifs', en: 'Negative prices' },
      lead: { fr: 'Quand et pourquoi le prix passe sous zéro, et qui paie.', en: 'When and why the price drops below zero, and who pays.' } },
  ];

  const chev = '<svg class="hist-section-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>';
  const ico = d => '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
  const sec = (id, icon, title, meta, body) => '<div class="hist-section hist-section-strong" id="' + id + '"><div class="hist-section-header open" onclick="toggleStrongSection(\'' + id + '\')">' +
    '<div class="hist-section-title">' + ico(icon) + title + '<span class="pk-hs-meta">' + meta + '</span></div>' + chev + '</div><div class="hist-section-body open" id="hs-body-' + id.slice(3) + '">' + body + '</div></div>';
  const xl = (route, label) => '<a href="#' + route + '" data-pk-go="' + route + '" data-pk-view="">' + label + ' ›</a>';
  const mmss = s => Math.floor(s / 60) + ' min ' + String(Math.floor(s % 60)).padStart(2, '0');
  const day = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString(EN ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const meth = paras => '<details class="pk-meth"><summary>' + T('Méthode et sources', 'Method and sources') + '</summary><div class="pk-meth-b">' + paras.map(p => '<p>' + L(p) + '</p>').join('') + '</div></details>';
  const I_FILM = '<rect x="2.5" y="4.5" width="19" height="15" rx="2.5"/><polygon points="10 9 15.5 12 10 15 10 9"/>';
  const I_DOC = '<path d="M14 2.5H6.5a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8z"/><path d="M14 2.5V8h5.5M8.5 13h7M8.5 17h5"/>';
  const I_SOON = '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>';
  const big = d => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';

  // the section's own look (site tokens only, nothing under 10 px)
  const css = document.createElement('style');
  css.textContent = `
  .pkl-feat{display:grid;grid-template-columns:minmax(0,1.55fr) minmax(0,1fr);gap:18px;align-items:start}
  .pkl-feat + .pkl-feat{margin-top:22px;padding-top:18px;border-top:1px solid var(--border)}
  .pkl-vid{position:relative;aspect-ratio:16/9;background:#000;border:1px solid var(--border);border-radius:10px;overflow:hidden}
  .pkl-vid video{display:block;width:100%;height:100%;object-fit:contain;background:#000}
  .pkl-vid img{display:block;width:100%;height:100%;object-fit:cover}
  .pkl-meta{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;font-size:12px;color:var(--text3);margin-bottom:8px}
  .pkl-badge{display:inline-flex;align-items:center;font:700 10.5px 'Outfit',sans-serif;letter-spacing:.06em;padding:2px 7px;border-radius:4px;border:1px solid var(--border2);color:var(--text2)}
  .pkl-badge.lang{border-color:rgba(255,253,130,.45);color:var(--accent);background:rgba(255,253,130,.06)}
  .pkl-badge.soon{color:var(--text3);text-transform:uppercase}
  .pkl-t{font:700 19px/1.3 'Outfit',sans-serif;color:var(--text);margin:0 0 6px}
  .pkl-by{font-size:12.5px;color:var(--text2);margin:0 0 12px;line-height:1.45}
  .pkl-keys{margin:0 0 12px;padding:0;list-style:none;display:grid;gap:8px}
  .pkl-keys li{position:relative;padding-left:16px;font-size:13px;line-height:1.45;color:var(--text2)}
  .pkl-keys li::before{content:'';position:absolute;left:2px;top:.55em;width:6px;height:6px;border-radius:50%;background:var(--accent)}
  .pkl-keys b{color:var(--text);font-weight:600}
  .pkl-src{font-size:11.5px;color:var(--text3);margin:10px 0 2px}
  .pkl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:14px}
  .pkl-card{border:1px dashed var(--border2);border-radius:10px;overflow:hidden;background:var(--bg2);opacity:.78}
  .pkl-thumb{aspect-ratio:16/9;display:flex;align-items:center;justify-content:center;background:repeating-linear-gradient(135deg,var(--bg3) 0 10px,var(--bg2) 10px 20px);color:var(--text3)}
  .pkl-thumb svg{width:30px;height:30px;opacity:.6}
  .pkl-cb{padding:10px 12px 12px}
  .pkl-ct{font:600 14px/1.35 'Outfit',sans-serif;color:var(--text2);margin:6px 0 4px}
  .pkl-cd{font-size:12px;line-height:1.4;color:var(--text3);margin:0}
  .pkl-guide{max-width:780px}
  .pkl-guide h3{font:700 15px/1.35 'Outfit',sans-serif;color:var(--text);margin:16px 0 6px}
  .pkl-guide p{font-size:13.5px;line-height:1.6;color:var(--text2);margin:0 0 10px}
  @media (max-width:1100px){.pkl-feat{grid-template-columns:minmax(0,1fr)}}
  @media (max-width:600px){.pkl-grid{grid-template-columns:minmax(0,1fr);gap:10px}.pkl-card{display:grid;grid-template-columns:104px minmax(0,1fr)}.pkl-thumb{aspect-ratio:auto;min-height:100%}.pkl-thumb svg{width:22px;height:22px}.pkl-cb{padding:8px 10px}}
  `;
  document.head.appendChild(css);

  const soonCards = (items, kind, icon) => '<div class="pkl-grid">' + items.map(x => '<div class="pkl-card" aria-disabled="true"><div class="pkl-thumb">' + big(icon) + '</div><div class="pkl-cb">' +
    '<div class="pkl-meta" style="margin:0"><span class="pkl-badge soon">' + T('Bientôt', 'Coming soon') + '</span><span>' + kind + '</span></div>' +
    '<div class="pkl-ct">' + L(x.title) + '</div><p class="pkl-cd">' + L(x.lead) + '</p></div></div>').join('') + '</div>';

  // a film: the <video> itself is put in only when its page opens (see mount)
  const film = v => '<div class="pkl-feat" data-film="' + v.id + '"><div class="pkl-vid"><img src="' + v.poster + '" alt="" loading="lazy"></div>' +
    '<div><div class="pkl-meta"><span class="pkl-badge lang" title="' + (v.lang === 'fr' ? T('Film en français, sous-titres incrustés, sans son', 'Film in French, burnt-in French captions, no sound') : '') + '">' + v.lang.toUpperCase() + '</span>' +
      '<span>' + day(v.date) + '</span><span aria-hidden="true">·</span><span class="pkl-dur">' + mmss(v.dur) + '</span><span aria-hidden="true">·</span><span>' + T('sans son, sous-titré', 'silent, captioned') + '</span></div>' +
      '<h2 class="pkl-t">' + L(v.title) + '</h2>' +
      '<p class="pkl-by">' + L(v.by) + (EN && v.lang === 'fr' ? ' <i>In French; an English version is not made yet.</i>' : '') + (!EN && v.lang === 'en' ? ' <i>En anglais ; pas encore de version française.</i>' : '') + '</p>' +
      '<ul class="pkl-keys">' + v.keys.map(k => '<li>' + L(k) + '</li>').join('') + '</ul>' +
      (v.links && v.links.length ? '<div class="pk-xlink pk-xlinks">' + v.links.map(([r, l]) => xl(r, L(l))).join('') + '</div>' : '') + '</div></div>' +
    '<p class="pkl-src">' + L(v.sources) + '</p>' + meth(v.method || []);
  // a written guide: its sections one after the other, its sources in one line, nothing else
  const guide = g => '<article class="pkl-guide" id="pkl-g-' + g.id + '"><div class="pkl-meta"><span>' + day(g.date) + '</span><span aria-hidden="true">·</span><span>' +
      T(g.read + ' min de lecture', g.read + ' min read') + '</span></div>' +
    (g.lead ? '<p class="pkl-by">' + L(g.lead) + '</p>' : '') +
    g.sections.map(s => '<h3>' + L(s.h) + '</h3>' + s.body.map(p => '<p>' + L(p) + '</p>').join('')).join('') +
    '<p class="pkl-src">' + L(g.sources) + '</p></article>';

  const page = (pid, badge, body) => { const pg = document.createElement('div'); pg.className = 'page'; pg.id = 'page-' + pid;
    pg.innerHTML = '<div class="pr-tabs-sticky"><div class="pr-tabs-bar"><div class="pr-tabs-bar-filters"><span class="updated-badge">' + badge + '</span></div></div></div>' + body;
    main.appendChild(pg); return pg; };
  const n = (a, one, many) => a + ' ' + (a > 1 ? many : one);

  // ── Formation › Vidéos ──
  const vOut = VIDEOS.filter(v => !v.soon), vSoon = VIDEOS.filter(v => v.soon);
  const pv = page('learn', T(n(vOut.length, 'vidéo', 'vidéos'), n(vOut.length, 'video', 'videos')) + (vSoon.length ? T(' · d’autres à venir', ' · more to come') : ''),
    (vOut.length ? sec('hs-learn-feat', I_FILM, T('À la une', 'Featured'), T('le décryptage d’un jour de marché', 'a market day explained'), vOut.map(film).join('')) : '') +
    (vSoon.length ? sec('hs-learn-soon', I_SOON, T('Bientôt', 'Coming soon'), T('les prochaines vidéos, pas encore en ligne', 'the next videos, not online yet'), soonCards(vSoon, T('Vidéo', 'Video') + ' · FR', I_FILM)) : ''));

  // ── Formation › Fiches ──
  const gOut = GUIDES.filter(g => !g.soon), gSoon = GUIDES.filter(g => g.soon);
  page('learnguides', gOut.length ? T(n(gOut.length, 'fiche', 'fiches'), n(gOut.length, 'guide', 'guides')) : T('Fiches à venir', 'Guides to come'),
    gOut.map(g => sec('hs-learn-g-' + g.id, I_DOC, L(g.title), '', guide(g))).join('') +
    (gSoon.length ? sec('hs-learn-gsoon', I_SOON, T('Bientôt', 'Coming soon'), T('les prochaines fiches, pas encore en ligne', 'the next guides, not online yet'), soonCards(gSoon, T('Fiche', 'Guide') + ' · FR · EN', I_DOC)) : ''));

  // the films are put in the page only when it opens: nothing of them loads with the rest of the site; then
  // preload="metadata" reads the file's index only (about 60 KB, at the start of the file) for its duration
  let mounted = false;
  const mount = () => {
    if (mounted || !pv.classList.contains('active')) return;
    mounted = true;
    pv.querySelectorAll('[data-film]').forEach(box => {
      const v = vOut.find(x => x.id === box.dataset.film), holder = box.querySelector('.pkl-vid');
      holder.innerHTML = '<video controls muted playsinline preload="metadata" poster="' + v.poster + '" aria-label="' + L(v.title).replace(/"/g, '&quot;') + '">' +
        '<source src="' + v.src + '" type="video/mp4">' + T('Votre navigateur ne lit pas cette vidéo : ', 'Your browser cannot play this video: ') +
        '<a href="' + v.src + '">' + T('la télécharger', 'download it') + '</a>.</video>';
      const el = holder.firstChild, dur = box.querySelector('.pkl-dur');
      el.addEventListener('loadedmetadata', () => { if (isFinite(el.duration) && el.duration > 0) dur.textContent = mmss(el.duration); });
    });
  };
  // a film left playing stops when the reader opens another page
  new MutationObserver(() => { mount(); if (!pv.classList.contains('active')) pv.querySelectorAll('video').forEach(el => { if (!el.paused) el.pause(); }); })
    .observe(pv, { attributes: true, attributeFilter: ['class'] });
  mount();
})();

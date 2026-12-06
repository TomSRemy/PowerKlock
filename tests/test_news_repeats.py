"""The newsletter's « already in an earlier edition » test (scripts/news_digest.py › same_story), on titles of
data/newsletter_history.json and data/news.json labelled by hand (4 Dec. 2026).

- SAME: one event told twice, by two outlets or on two days, in other words (« PPE3 » and « Neutre », « Macron » and
  « réacteurs », the IPVF line in French and in English): the article is not given again;
- DIFFERENT: two stories that only share the sector's words, a place or a name (a Nobian solar PPA for a hydrogen site and
  a hydrogen pipeline contract, an Arkolia financing and a CRE cut to RTE's budget…): both are given;
- MISSED: one event in titles with no name in common (« Europe Power Prices Surge… » and « European power tops €900/MW… »):
  kept out of the strict test on purpose, as matching them would also pair every two oil-price or gas-stock headlines.
  They are listed so that a change catching them can be measured; they are not required.

similar() (looser, still used inside one edition) flags almost all DIFFERENT pairs: the reason same_story exists.
Runs without sklearn (the Site tests install none): same_story computes its own 4–5-gram cosine, checked here
against similar()'s when sklearn is there.
"""
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'scripts'))
from news_digest import chargram_cos, same_story  # noqa: E402

SAME = [
    ('AO PPE3 super neutre – Publication de l’avis de la CRE',
     'Appel d’offres PPE3 Neutre : la CRE approuve le cahier des charges et réclame un plancher de rémunération'),
    ("8 nouveaux réacteurs nucléaires : ce que l'annonce de Macron changerait vraiment sur votre facture",
     'Emmanuel Macron va annoncer "dans quelques jours" la construction de huit nouveaux réacteurs nucléaires en France'),
    ('Nucléaire : Macron s’apprête à officialiser la construction de 8 EPR2 supplémentaires',
     'Emmanuel Macron va annoncer "dans quelques jours" la construction de huit nouveaux réacteurs nucléaires en France'),
    ('Ils soutiennent le scénario négaWatt',
     'Négawatt présente un nouveau scénario énergétique qui « répare et protège »'),
    ('L’IPVF inaugure à Palaiseau sa ligne pilote de modules tandem pérovskite-silicium',
     'IPVF inaugurates Europe’s first 4T perovskite-silicon tandem module pilot line'),
    ('L’adaptation du système électrique au changement climatique',
     'Les recommandations de l’UFE pour l’adaptation du système électrique au changement climatique'),
    ('Il projette 80% de consommation d’électricité en plus entre 2025 et 2050 : RTE mise sur l’accélération de l’électrification, quelle que soit la part du nucléaire ou des renouvelables',
     'RTE devrait relever de 26 % ses prévisions de consommation électrique à l’horizon 2050'),
    ('Contrats photovoltaïques S06-S10 : quinze organisations demandent au Premier ministre de retirer l’amendement du gouvernement',
     'Le gouvernement compte supprimer les contrats d’achat photovoltaïques « S6 » et « S10 »'),
    ('Battery storage is plugging in at a third of Britain’s retired coal power sites',
     'From coal to batteries: Britain is utilising a third of its retired coal power sites for battery storage'),
    ('Vattenfall, CIP take FID for Phase 1 of Zeevonk offshore windfarm',
     'Vattenfall et Copenhagen Infrastructure Partners ont pris la décision finale d’investissement pour Zeevonk Phase I'),
    ('WindEurope disappointed with CBAM expansion agreement',
     'WindEurope regrets the outcome of negotiations on extending the EU’s Carbon Border Adjustment Mechanism (CBAM)'),
    ('Equinor réalise une découverte de gaz et de condensat à Rav Beta, dans le nord de la mer du Nord',
     'Equinor découvre du gaz et du condensat à Rav Beta, en mer du Nord - Actualités et statistiques'),
    ('Appel de Saint-Martin : 34 acteurs unis contre les reculs du Gouvernement',
     "Appel de Saint-Martin : le plus grand rassemblement d'acteurs de la transition énergétique jamais réuni sonne l’alarme"),
    ('PowerCell équipera deux cargos à hydrogène liquide de plus pour LH2 Shipping',
     'PowerCell signs SEK 73 million follow-on contract with LH2 Shipping for two additional hydrogen-powered vessels'),
    ('Avec ou sans nucléaire ? RTE actualise ses Futurs énergétiques 2050',
     'Futurs énergétiques : ce que cinq ans ont changé dans les scénarios de RTE'),
    ('Iran’s Revolutionary Guards Say Three Oil Tankers Hit Naval Mines in Strait of Hormuz',
     'Shafaq News..Three tankers hit mines in Hormuz overnight'),
    ('Le nouveau nucléaire qualifié de « trop lent, trop cher, inutile » par négaWatt : son scénario prévoit 56 réacteurs arrêtés avant 2060 et aucun EPR2',
     'Négawatt présente un nouveau scénario énergétique qui « répare et protège »'),
    ('Sarawak Shell sanctions Teja/Pepulut gas project offshore Malaysia',
     'TotalEnergies : approuve le développement gazier de Teja et Pepulut pour alimenter Malaysia LNG'),
    # 6 Dec. 2026: one name and the same capacity; one phrase and close wording; a story retold in French
    ("Romania hosts Nala Renewables' 99.2 MW wind farm supplying Apple", 'Nala inaugurates 99MW Romanian wind farm'),
    ('Tarification dynamique : la CRE précise les offres et prolonge le régime transitoire',
     'Prix de l’électricité : la CRE redéfinit les offres à tarification dynamique'),
    ("Plusieurs pétroliers ont explosé et pris feu dans le détroit d'Ormuz.", "Téhéran affirme que cinq pétroliers ont explosé autour du détroit d'Ormuz"),
    ('European Energy’s 1.1GW solar project backed under CIS initiative', 'European Energy wins CIS backing for 1.1 GW Australian solar farm'),
    ('National Wealth Fund commits £1.2bn to National Grid’s network upgrade',
     'Le National Wealth Fund s’engage à hauteur de 1,2 milliard de livres sterling pour soutenir le programme d’investissement du National Grid Electricity Transmission (NGET) – 2'),
]

DIFFERENT = [
    # 6 Dec. 2026: frequent actors alone are not one story; a site's menu words are not a phrase
    ('Flamanville 3 : l’ASNR donne une nouvelle autorisation à EDF, mais pas celle de redémarrer',
     'L’ASNR n’est toujours pas convaincue par la solution d’EDF pour renforcer les piscines'),
    ('Maritime Videos Maritime Reporter Middle East Port', 'Maritime Videos Maritime Accidents South-East Asia'),
    ('Nobian Signs 11-Year ENGIE Solar PPA for Green Hydrogen Site',
     'Wood wins FEED contract for Spain-France green hydrogen pipeline'),
    ("« Les énergies renouvelables vont revenir sur le devant de la scène » : Arkolia décroche un financement de 150 millions d'euros et se diversifie",
     'RTE : la CRE réduit de près de 4 millions d’euros le budget de résilience du réseau'),
    ("MaxSolar signe avec InCommodities un PPA solaire-batterie dans le nord de l'Allemagne",
     'La production solaire de l’Allemagne passe la barre des 100 TWh'),
    ('Solaire : l’autorité environnementale doit être saisie de nouveau en cas de compléments substantiels de l’étude d’impact après son premier avis (CAA Nancy, 30 novembre 2026, n° 26NC00238 et 26NC00247)',
     'Contribution de l’UFE relative à l’étude d’une solution pérenne alternative aux échelonnements de l’arrêté du 16 avril 2026'),
    ("Énergies fossiles : RTE alerte sur le retard d'électrification",
     "« C'est inquiétant » : les banques financent encore trop les énergies fossiles par rapport aux renouvelables"),
    ('Largest battery storage facility in Czechia launched at former mine in Karviná region',
     'Greenvolt Power breaks ground at its biggest US solar and battery storage project to date'),
    ('Transition énergétique: Jeux de simulation pour résoudre des problèmes complexes',
     'Présidentielle 2027 : réconcilier transition énergétique et pouvoir d’achat'),
    ('Solaire : l’autorité environnementale doit être saisie de nouveau en cas de compléments substantiels de l’étude d’impact après son premier avis (CAA Nancy, 30 novembre 2026, n° 26NC00238 et 26NC00247)',
     "Pourquoi le premier jour rouge Tempo d'EDF tombe si tôt cette année, dès le 26 novembre ?"),
    ('Solaire : l’autorité environnementale doit être saisie de nouveau en cas de compléments substantiels de l’étude d’impact après son premier avis (CAA Nancy, 30 novembre 2026, n° 26NC00238 et 26NC00247)',
     "Solaire : l'arrêté du 10 novembre 2026 redéfinit les critères d'application du taux réduit de TVA aux équipements photovoltaïques d'une puissance inférieure ou égale à 9 kWc installés dans les logements"),
    ('Électricité : la France risque-t-elle d’investir à perte ?',
     'Écoscore : la France risque-t-elle d’encourager les voitures électriques aux batteries plus gourmandes en ressources ?'),
    ('Prix du gaz sur les marchés ce 3 décembre : le PEG grimpe de 4,6 %, simple sursaut ou vrai tournant ?',
     'Prix du gaz : +5,8 % en décembre, les conseils de Guillaume Faure'),
    ('Data centers : France Datacenter et le GIMELEC publient un guide sur les atouts de la France',
     'Renouvelables, data centers : le Congrès américain prépare un choc de simplification'),
    ('Gaz : l’Europe épuise ses réserves à une vitesse inédite depuis dix ans',
     'Qair signe un contrat d’achat d’électricité de dix ans avec Holcim en Pologne'),
    ("Prix \u200b\u200bdes carburants aujourd'hui (3 décembre) : Les prix mondiaux du pétrole continuent d'augmenter.",
     "Un méthanier est touché par un projectile dans le détroit d'Ormuz"),
    ("Arrêté du 27 novembre 2026 portant agrément d'un organisme pour délivrer aux opérateurs les attestations de capacité mentionnées à l'article R. 543-99 du code de l'environnement",
     "Solaire : l'arrêté du 10 novembre 2026 redéfinit les critères d'application du taux réduit de TVA aux équipements photovoltaïques d'une puissance inférieure ou égale à 9 kWc installés dans les logements"),
    ("L'Inde déploie 20 navires de guerre en mer d'Arabie.",
     'Pellinge redoute une extension de la guerre en mer Baltique'),
    ('Renewable Properties signe avec PG&E de nouveaux contrats solaires en Californie',
     'Lettre au Premier ministre sur l’arrêt des contrats solaires'),
    ('PowerCell signs SEK 73 million follow-on contract with LH2 Shipping for two additional hydrogen-powered vessels',
     'Wood wins FEED contract for Spain-France green hydrogen pipeline'),
    ('ME BESS GB : les revenus chutent à 74 k£/MW/an en novembre 2026, tandis que NESO rachète les exportations des batteries',
     'Prix du gaz : le marché parie sur la détente, ce que les cours de 2027 et 2028 racontent ce 24 novembre'),
    ('Electrolysers after the hype: Key market trends and the changing economics of green hydrogen',
     'Wood wins FEED contract for Spain-France green hydrogen pipeline'),
    ("German onshore wind auction prices fall further amid 'strong competition'",
     'Europe Power Prices Surge to 2022 High as Wind Output Collapses'),
    ('Meridian approuve le parc éolien de Mt Munro, investissement de 367 millions NZD',
     'Les turbines Siemens Gamesa de 15 MW choisies pour un parc éolien flottant'),
    ("Réacteurs nucléaires au-delà de 60 ans : l'ASNR ne voit pas d'obstacle, RTE table sur des arrêts étalés jusqu'à 80 ans",
     'L’ASNR n’est toujours pas convaincue par la solution d’EDF pour renforcer le sol d’implantation des EPR2 à Gravelines'),
    ("Réacteurs nucléaires au-delà de 60 ans : l'ASNR ne voit pas d'obstacle, RTE table sur des arrêts étalés jusqu'à 80 ans",
     'Emmanuel Macron va annoncer "dans quelques jours" la construction de huit nouveaux réacteurs nucléaires en France'),
    ("Allemagne : TotalEnergies renforce son business Électricité avec l'acquisition des actifs solaires d'Enerparc",
     'TotalEnergies rachète à Continental Resources des participations dans des actifs amont de gaz naturel'),
    ('Sous son nouveau nom, Omterra (ex Siemens et Siemens Gamesa) annonce un accord avec Dogger Bank South',
     'Les turbines Siemens Gamesa de 15 MW choisies pour un parc éolien flottant'),
    ('Terres rares et métaux critiques : le stockage comme levier de résilience',
     "Prix négatifs de l'électricité : un levier pour le stockage"),
    ("Ampeak's 240MWh BESS will be at full capacity operations Q1 2027",
     'Capacity auctions: Germany buys gas, Belgium buys BESS'),
    ('Platts launches price assessments for European biomethane Guarantees of Origin',
     'European biomethane is growing, but trade is complicated by a fragmented guarantees of origin system'),
    ('EEX Customer Information - EEX Final Settlement Prices for Financial Power Futures November 2026',
     'EEX Customer Information - Adjustment of the EU EUA Auction Calendar'),
    ('Canada : le Premier ministre Mark Carney abandonne l’objectif climatique de 2030 pour adopter une autre stratégie',
     'Lettre au Premier ministre sur l’arrêt des contrats solaires'),
    ('Akuo inaugure sa première centrale de stockage par batteries en France continentale',
     'Bay Wa r.e. prépare sa première centrale solaire flottante en France'),
    ('Pacifico Energy breaks ground on 200-MWh battery storage project in Oita',
     'Greenvolt Power breaks ground at its biggest US solar and battery storage project to date'),
    ('Mini-réacteurs nucléaires (SMR) : cinq projets français financés en phase 2, mais toujours aucun chantier',
     'Emmanuel Macron va annoncer "dans quelques jours" la construction de huit nouveaux réacteurs nucléaires en France'),
    ('Fire at Russian nuclear research centre kills five, no wider risk reported',
     'UK-Seized Shadow Fleet Tanker Still Laden With Russian Oil Five Months After Boarding'),
    ('[Présidentielle 2027] Recréer le monopole hydroélectrique d’EDF, oui, mais sans « désobéissance unilatérale aux traités », soulignent Les Écologistes après leur accord avec LFI',
     'Après l’Arenh, EDF multiplie les contrats d’accès à son nucléaire'),
    ('New LNG supply contracts may outlast EU climate targets',
     "Second train at Texas' Golden Pass LNG misses completion target in latest project delay"),
    ('Pétrolier en feu à Ormuz : le Brent reste sous 93 dollars',
     'Perspectives matières de JPMorgan Chase : l’or visé à 4 500 dollars au T4 2027, le brut Brent sous pression à moyen et…'),
    ('DNV: BESS industry evolution makes technical due diligence ‘more important than ever’',
     'DNV addresses key CO2 pipeline challenges in major revision of industry guidance'),
    ('Avec ou sans nucléaire ? RTE actualise ses Futurs énergétiques 2050',
     'Portrait d’engagement – Mariceli Cros, RTE et bénévole chez Électriciens sans frontières'),
    ('Mapping 150 ship attacks in Strait of Hormuz and beyond amid Iran-US war',
     'US Disables Ship Trying To Leave Iran, As Tehran Vows To Confront Blockade'),
    ('Du résidentiel aux projets de grande envergure : Sungrow présente l’ensemble de son portefeuille de solutions à EnerGaïa 2026',
     'TSUN à EnerGaïa 2026 : micro-onduleurs et stockage résidentiel AC-couplé'),
]

MISSED = [
    ('Contrats photovoltaïques S06-S10 : quinze organisations demandent au Premier ministre de retirer l’amendement du gouvernement',
     'Lettre au Premier ministre sur l’arrêt des contrats solaires'),
    ('Gaz : l’Europe épuise ses réserves à une vitesse inédite depuis dix ans',
     "Les réserves de gaz naturel de l'Europe diminuent au rythme le plus rapide depuis dix ans."),
    ('Europe Power Prices Surge to 2022 High as Wind Output Collapses',
     'European power tops €900/MW as wind production plunges, drawing on gas stockpiles'),
    ('European electricity prices surpass EUR 500 per MWh on cold spell, lack of wind',
     'Europe Power Prices Surge to 2022 High as Wind Output Collapses'),
]


errors = []
for a, b in SAME:
    if not same_story(a, b):
        errors.append(f'same story not caught: « {a} » / « {b} »')
for a, b in DIFFERENT:
    if same_story(a, b):
        errors.append(f'two stories taken for one: « {a} » / « {b} »')
for a, b in SAME + DIFFERENT:
    if not same_story(a, a) or not same_story(b, b) or same_story(a, b) != same_story(b, a):
        errors.append(f'not symmetric or not reflexive: « {a} » / « {b} »')
missed = sum(same_story(a, b) for a, b in MISSED)

try:   # the cosine is sklearn's TfidfVectorizer(analyzer="char_wb", ngram_range=(4, 5)), as in similar()
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.metrics.pairwise import cosine_similarity
    for a, b in SAME + DIFFERENT + MISSED:
        c = cosine_similarity(TfidfVectorizer(analyzer="char_wb", ngram_range=(4, 5)).fit_transform([a.lower(), b.lower()]))[0, 1]
        if abs(c - chargram_cos(a, b)) > 1e-9:
            errors.append(f'4–5-gram cosine {chargram_cos(a, b):.4f} ≠ sklearn {c:.4f}: « {a} » / « {b} »')
except ImportError:
    pass

if errors:
    print('\n'.join('✗ ' + e for e in errors))
    sys.exit(1)
print(f'✓ news repeats: {len(SAME)} same stories caught, {len(DIFFERENT)} different stories kept apart '
      f'({missed}/{len(MISSED)} hard repeats caught)')

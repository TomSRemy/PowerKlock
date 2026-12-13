# Chiffres vérifiés (avant la perte de l'ancienne machine, 12–13 déc. 2026)

Chaque chiffre affiché doit être recalculé depuis la source indiquée ; s'il ne retombe pas sur la valeur ci-dessous, le signaler au lieu de l'afficher.

| Chiffre | Valeur | Source et calcul |
|---|---|---|
| Prix des écarts, acteurs en manque, 7 déc. 15 h 15 | 4 711 €/MWh (provisoire ; révisé 8 186 → 4 525 → 4 711) | RTE via ENTSO-E / dépôt `data/history/fr_imbalance_price/2026-12.json` (`short`) ; acteurs en excédent 4 241 |
| Prix du marché de la veille, quart d'heure 15 h 15 | 332,73 €/MWh | `data/history/daily/2026-12-07.json` (zone FR) ; 4 711 / 333 = 14,1 |
| Formule | prix des écarts en manque = PMP × (1 + k), k = 5,25 % | règles RTE ; PMP hors FCR et hors contre-échanges ; secours inclus à un prix convenu non publié |
| Consommation au-dessus de la prévision de la veille | + 7 200 MW à 16 h (7 170 à 15 h 15) | éCO2mix (ODRÉ, `eco2mix-national-tr`) : `consommation` − `prevision_j1` |
| Solaire | 5,8 GW réalisé à 14 h pour 9,3 GW prévus la veille | éCO2mix (réalisé) ; Energy-Charts (prévision de la veille) |
| Écart total aux prévisions | 10 356 MW à 14 h ; 8 786 MW à 15 h 15 ; ≈ 5 fois l'écart des autres jours de début décembre | consommation + solaire + éolien vs prévisions de la veille (même méthode) |
| Déséquilibre du système à 15 h 15 | ≈ 4 287 MW en manque (− 1 071,72 MWh sur le quart d'heure) | RTE, données de déséquilibre (services-rte.com) ; la différence avec 8,8 GW n'est qu'un ordre de grandeur (bases différentes) : pas de chiffre affiché pour la part rattrapée |
| Nuages, moyenne 9 villes, 11–16 h | CEPMMT 53,5 → 78,3 % ; Météo-France 47,5 → 75,3 % ; ICON 73,1 → 83,4 % ; GFS 38,5 → 37,4 % | Open-Meteo previous-runs (`cloud_cover` et `cloud_cover_previous_day1`, modèles `ecmwf_ifs025`, `meteofrance_seamless`, `icon_seamless`, `gfs_seamless`) ; villes : Paris, Lyon, Lille, Nantes, Bordeaux, Toulouse, Marseille, Strasbourg, Montpellier ; correction d'ordinaire 3 à 5 points (médiane sur 40 jours) |
| Nuages CEPMMT par ville | Paris 65 → 100, Lyon 87 → 100, Lille 24 → 80, Nantes 12 → 100, Bordeaux 78 → 100, Toulouse 95 → 100, Marseille 31 → 15, Strasbourg 87 → 100, Montpellier 3 → 10 (%) | idem |
| Température | moyenne − 0,7 °C (CEPMMT), − 0,8 (Météo-France) ; Paris 14–15 h CEPMMT 2,8 → 0,9 °C (− 1,9) ; Nantes et Bordeaux − 2,2 | Open-Meteo previous-runs (`temperature_2m`, `temperature_2m_previous_day1`) |
| Grève | 853 MW : Combigolfe 425 MW + Cycofos 428 MW (Engie, Fos-sur-Mer), indisponibles depuis le 6 déc. 19 h UTC | déclarations REMIT |
| Fioul et charbon | en service dès le matin du 7 déc. | éCO2mix (`fioul`, `charbon`) |
| aFRR activée à 15 h 15 | 1 452 MW, dont 666 MW importés ; le 6 déc. 1 636 MW (volume pas exceptionnel) | RTE / PICASSO |
| Secours des voisins | à partir de 11 h, ≈ 3 050 MW vers 17 h ; seul jour du mois à ce jour | RTE |
| Prix de l'énergie aFRR, France, 15 h 15 | 14 433 €/MWh (plafond 15 000) ; médiane de décembre ≈ 217 €/MWh (1–12 déc.) | `data/history/fr_afrr_energy/2026-12.json` (PICASSO, TransnetBW) |
| Volumes à 15 h 15 (blocs) | réserve secondaire 363 MWh à 14 433 €/MWh ; reconstitution des marges 273 MWh à 857 €/MWh ; offres manuelles (petit volume) | RTE, énergies d'équilibrage activées |
| Fréquence | minimum 49,889 Hz à 14 h 52 min 17 s ; 27 min sous 49,95 Hz (14 h 33–15 h 00), 4 fois le plus long épisode des 8 semaines précédentes ; 49,8 Hz = réserve primaire pleinement engagée (en théorie) ; 49,0 Hz = début des délestages | mesure à la seconde, Fribourg (Allemagne) ; voir `data/history/grid_stress.json` |
| Hors norme | 29 quarts d'heure ≥ 1 000 €/MWh le 7 déc. ; 7 au plus un autre jour depuis oct. 2024 ; moyenne du jour côté manque 788 €/MWh, double du précédent plus haut (393) | `data/history/fr_imbalance_price/*.json` |
| Parc solaire 10 MWc | vente de la veille 6 089 € pour 17,95 MWh ; écarts 6 122 € ; − 34 % de production ; jour ordinaire (médiane de 29 jours) ≈ 3 200 € de vente, ≈ 25 € d'écarts ; prix des écarts le plus haut pendant la production : 4 711 à 15 h 15 (puis 4 159 à 15 h 30, 3 547 à 17 h) | profil solaire national (prévision de la veille Energy-Charts, réalisé éCO2mix) ramené à 10 MWc sur 28,25 GW installés fin 2025 (Energy-Charts) ; vente au prix du marché de la veille ; écart × prix des écarts au quart d'heure (manque et excédent) |
| Ecowatt | vert toute la journée | RTE Ecowatt |

## Ajouts du 13 déc. 2026
| Chiffre | Valeur | Source |
|---|---|---|
| Sensibilité de la consommation à la température | « environ 2 400 MW par degré Celsius en moins en hiver » (en moyenne) | RTE, Bilan électrique 2020, p. 18-19, https://assets.rte-france.com/prod/public/2024-07/Bilan%20electrique-2020.pdf |
| Historique du prix des écarts (acteurs en manque), 2016-2026 | 7 déc. 2026 : 29 quarts d'heure ≥ 1 000 €/MWh (7 h 15), max 4 711 ; avant : 20 juil. 2022 6 h (max 1 553), 7 sept. 2022 5 h, 24 août 2022 4 h, 5 janv. 2026 1 h 45 (max 2 606) ; plus haut maximum avant le 7 déc. : 4 149 le 21 déc. 2024 | RTE services-rte.com « Tendance et Prix du Règlement des Ecarts » (demi-heures jusqu'en 2024, 1er janv. 2016 au 31 déc. 2024, déc. 2017 presque vide, ≈ 31 jours manquants) + dépôt `fr_imbalance_price` depuis oct. 2024 |
| 5 janv. 2026 | consommation jusqu'à 88 GW ; écart à la prévision de la veille ≈ + 4,9 GW à 13 h, + 5,3 GW à 14 h ; la France exporte 1,6 à 2,9 GW de 13 h à 15 h ; 7 quarts d'heure ≥ 1 000 €/MWh | éCO2mix (ODRÉ, eco2mix-national-cons-def ; ech_physiques négatif = export) |
| Contexte du 7 déc. | France importatrice dès 11 h (≈ 0,8 à 1,6 GW l'après-midi, 5,5 à 7,8 GW le soir) après des exportations de 2 à 8 GW du 1er au 6 déc. ; éolien ≈ 1 GW ; fioul ≈ 1,3 GW dès 8 h ; hydraulique 11,3 GW à 14 h → 15,1 GW à 18 h ; écart de consommation encore + 4,1 à + 4,5 GW de 18 h à 20 h ; prévision RTE du jour même : erreur ≈ 2 GW à 15 h, 3,3 GW au plus ; prix des écarts ≥ 1 000 €/MWh de 10 h 15 à 18 h 45 ; excédent payé 4 241 €/MWh à 15 h 15 | éCO2mix temps réel (relecture experte, à recalculer dans build_data) ; dépôt fr_imbalance_price |
| aFRR France 15 h 15 | 14 458,14 €/MWh (remplace 14 433, non retrouvé) | dépôt `fr_afrr_energy/2026-12.json` (PICASSO) |

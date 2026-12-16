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
| Parc solaire 10 MWc | vente de la veille 6 089 € pour 17,95 MWh ; écarts 7 949 € (net des quarts d'heure en excédent ; 6 122 € était un ancien calcul, prix des écarts moins prix de vente) ; bilan − 1 860 € ; − 34 % de production ; jour ordinaire (médiane de 29 jours) ≈ 3 200 € de vente, ≈ 25 € d'écarts ; prix des écarts le plus haut pendant la production : 4 711 à 15 h 15 (puis 4 159 à 15 h 30, 3 547 à 17 h) | profil solaire national (prévision de la veille Energy-Charts, réalisé éCO2mix) ramené à 10 MWc sur 28,25 GW installés fin 2025 (Energy-Charts) ; vente au prix du marché de la veille ; écart × prix des écarts au quart d'heure (manque et excédent) |
| Ecowatt | vert toute la journée | RTE Ecowatt |

## Ajouts du 13 déc. 2026
| Chiffre | Valeur | Source |
|---|---|---|
| Sensibilité de la consommation à la température | « environ 2 400 MW par degré Celsius en moins en hiver » (en moyenne) | RTE, Bilan électrique 2020, p. 18-19, https://assets.rte-france.com/prod/public/2024-07/Bilan%20electrique-2020.pdf |
| Historique du prix des écarts (acteurs en manque), 2016-2026 | 7 déc. 2026 : 29 quarts d'heure ≥ 1 000 €/MWh (7 h 15), max 4 711 ; avant : 20 juil. 2022 6 h (max 1 553), 7 sept. 2022 5 h, 24 août 2022 4 h, 5 janv. 2026 1 h 45 (max 2 606) ; plus haut maximum avant le 7 déc. : 4 149 le 21 déc. 2024 | RTE services-rte.com « Tendance et Prix du Règlement des Ecarts » (demi-heures jusqu'en 2024, 1er janv. 2016 au 31 déc. 2024, déc. 2017 presque vide, ≈ 31 jours manquants) + dépôt `fr_imbalance_price` depuis oct. 2024 |
| 5 janv. 2026 | consommation jusqu'à 88 GW ; écart à la prévision de la veille ≈ + 4,9 GW à 13 h, + 5,3 GW à 14 h ; la France exporte 1,6 à 2,9 GW de 13 h à 15 h ; 7 quarts d'heure ≥ 1 000 €/MWh | éCO2mix (ODRÉ, eco2mix-national-cons-def ; ech_physiques négatif = export) |
| Contexte du 7 déc. | France importatrice dès 11 h (≈ 0,8 à 1,6 GW l'après-midi, 5,5 à 7,8 GW le soir) après des exportations de 2 à 8 GW du 1er au 6 déc. ; éolien ≈ 1 GW ; fioul ≈ 1,3 GW dès 8 h ; hydraulique 11,3 GW à 14 h → 15,1 GW à 18 h ; écart de consommation encore + 4,1 à + 4,5 GW de 18 h à 20 h ; prévision RTE du jour même : erreur ≈ 2 GW à 15 h, 3,3 GW au plus ; prix des écarts ≥ 1 000 €/MWh de 10 h 15 à 18 h 45 ; excédent payé 4 241 €/MWh à 15 h 15 | éCO2mix temps réel (relecture experte, à recalculer dans build_data) ; dépôt fr_imbalance_price |
| aFRR France 15 h 15 | 14 458,14 €/MWh (remplace 14 433, non retrouvé) | dépôt `fr_afrr_energy/2026-12.json` (PICASSO) |

## Vérifications du 13-14 déc. 2026
Extraits bruts dans `verif/` (téléchargés le 13 déc. vers 23 h 45 UTC).

| Chiffre | Verdict | Source et valeur |
|---|---|---|
| Déséquilibre du système à 15 h 15 : ≈ 4,3 GW (− 1 071,72 MWh) | **vérifié** | RTE, API publique `services-rte.com/cms/open_data/v1/imbalances?startDate=07/12/2026` : − 1 071,72 MWh, tendance « HAUSSE », mis à jour le 10 déc. → 4 287 MW (`verif/rte_imbalances_2026-12-07.json`). Le manque n'est pas le plus fort à 15 h 15 : − 1 185 MWh (≈ 4,7 GW) à 14 h 15 ; > 1 000 MWh de 12 h 30 à 15 h 15 par intermittence |
| Secours des voisins ≈ 2 GW à 15 h 15 | **vérifié** | RTE, `.../balancing_volumes_prices/volumes/table?startDate=07/12/2026`, `tso_mutual_emergency` : 487,5 MWh à 15 h 15 = 1 950 MW ; dès 11 h (650 MW), 3 050 MW de 17 h à 17 h 30 (`verif/rte_volumes_table_2026-12-07.json`) |
| aFRR activée 1 452 MW à 15 h 15 | **vérifié** | même source, `afrr.rise` 363,11 MWh = 1 452 MW |
| « Reconstitution des marges » 273 MWh | volume **vérifié**, libellé à confirmer | même source, `activation_non_pc` 273,17 MWh (libellé RTE « activations non PC », pas « reconstitution des marges ») ; prix 857 €/MWh non retrouvé |
| Autres volumes à la hausse, 15 h 15 | pour info | mFRR 13,25 ; RR 28,25 ; FCR 28,99 ; contre-échanges 25 (hausse) / 200 (baisse) MWh |
| Prix des écarts 4 711 / 4 241 €/MWh ; k = 5,25 % | **vérifié** | RTE, `.../open_data/v1/price?startDate=07/12/2026` : PRE 4 710,97 (manque) / 4 240,99 (excédent) ; PMP hausse 4 475,98 ; 4 475,98 × 1,0525 = 4 711,0 et × 0,9475 = 4 241,0 (`verif/rte_price_2026-12-07.json`) |
| 14 433 €/MWh | **origine retrouvée** | RTE, même fichier, PME (prix marginal) hausse 15 h 15 = 14 433 ; PICASSO (moyenne des cycles de 4 s) = 14 458,14 : deux définitions, toutes deux justes |
| Prix aFRR identique en Allemagne | **vérifié** | dépôt `fr_afrr_bids` / `de_afrr_energy` : 14 458 FR = 14 458 DE à 15 h 15, 14 298 = 14 298 à 15 h 30 ; différents avant et après (`verif/picasso_prix_fr_de_2026-12-07.json`) |
| PICASSO : 666 MW importés | **non vérifiable ici** | ENTSO-E (transparency.entsoe.eu) et TransnetBW (api.transnetbw.de) refusés par le réseau de cette session ; le champ RTE `xb_balancing` est vide ; l'archive RTE « standard_afrr_data » exige un compte |
| Grève 853 MW (Combigolfe 425 + Cycofos 428) depuis le 6 déc. 19 h UTC | **vérifié** | ENTSO-E A80 dans le dépôt (`data/history/fr_outages.json`) : COMBIGOLFE CCG 425 MW et CYCOFOS PL1 428 MW indisponibles du 2026-12-06T19:00Z au 12 déc., motif « Strike notice » (`verif/entsoe_A80_greve_fos_2026-12-06.json`). Première déclaration Combigolfe publiée le 6 déc. 16 h 26 UTC, après la fermeture du marché de la veille |
| Open-Meteo : − 0,7 / − 0,8 °C ; Paris ≈ − 2 °C ; nuages ≈ 50 → ≈ 77 % | **non vérifiable ici** | previous-runs-api.open-meteo.com et api.open-meteo.com répondent HTTP 429 (quota journalier épuisé) le 13 déc. à 23 h 45 UTC (`verif/open-meteo_previous-runs_429.txt`) ; valeurs reprises du tableau ci-dessus. Note : 50 → 77 % = moyenne CEPMMT et Météo-France ; ICON annonçait déjà 73 % la veille |

## Coût de l'erreur solaire par MWc (14 déc. 2026)
| Chiffre | Valeur | Calcul et source |
|---|---|---|
| 7 déc. | ≈ 600 €/MWc (598 avec les données au quart d'heure du film ; 622 avec la production horaire) | Σ manque × (prix des écarts en manque − prix de la veille) + excédent × (prix de la veille − prix des écarts en excédent) ; profil solaire national ramené à 1 MWc (puissance installée Energy-Charts) |
| Jour ordinaire | ≈ 5 €/MWc (médiane de 31 jours, 10 nov. – 12 déc. hors 7 déc. ; moyenne 8 ; maximum 68 le 8 déc.) | prévision solaire de la veille : Energy-Charts public_power_forecast (day-ahead) ; production : data/history/daily ; prix des écarts : data/history/fr_imbalance_price |
| Assistance d'urgence entre gestionnaires de réseau, historique (1er janv. 2020 – 15 déc. 2026) | **vérifié** | RTE, `services-rte.com/cms/open_data/v1/balancing_volumes_prices/volumes/table`, `tso_mutual_emergency` (hausse), balayé jour par jour (pas demi-horaire avant 2024, quart d'heure ensuite). Pas inédit : environ 40 jours d'appel depuis 2020, souvent 1 à 2 h. Le 7 déc. 2026 : 9 h (11 h → 19 h 45), jusqu'à 3 050 MW : la plus forte puissance de la période. Avant : 20 juil. 2022 (≈ 1 150 MW, 8 h), 5 janv. 2026 (≈ 1 350 MW, 1 h), 25 nov. 2024 (≈ 1 050 MW, 1 h) ; 28-29 avril 2025 (panne ibérique) : longue mais ≤ 1 000 MW |
| Définition RTE de `tso_mutual_emergency` | **vérifié** | services-rte.com › Visualisez les données publiées par RTE › Équilibrage : « Solde secours GRT (ou MEAS – Mutual Emergency Assistance Service) : solde des énergies échangées entre GRT dans le cadre de contrats de secours. Les volumes et les prix associés sont comptabilisés dans le prix de règlement des écarts uniquement lorsque c'est à la demande de RTE. » |
| Secours reçu par la France, 1er janv. 2020 – 15 déc. 2026 | **vérifié** | RTE, même table, `tso_mutual_emergency` (hausse), 2 541 jours sans manque : 39 jours, ≈ 80 h, 50 254 MWh. Le 7 déc. 2026 : 9 h, 13 408 MWh, soit 27 % de l'énergie (« plus d'un quart ») ; hors 7 déc. ≈ 71 h en presque sept ans (≈ 0,1 % du temps) |

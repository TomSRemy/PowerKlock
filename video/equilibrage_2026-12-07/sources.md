# Sources des chiffres affichés : « 7 décembre : quand la prévision décroche » (aperçu v9)

Recalculés par `build_data.py` (contrôles dans `film_data.json` › `chk`), sauf mention « valeur reprise, non recalculée ».
Heures de Paris, jour de livraison 7 déc. 2026.

| Séquence | Chiffre affiché | Valeur recalculée | Source | Calcul |
|---|---|---|---|---|
| a1, f1, gp2, k3 | 4 711 €/MWh | 4 710,97 | `data/history/fr_imbalance_price/2026-12.json` (RTE via ENTSO-E A85), `short`, quart d'heure 61 (15 h 15) | valeur du quart d'heure ; provisoire (révisée 8 186 → 4 525 → 4 711) |
| a1 | 333 €/MWh | 332,73 | `data/history/daily/2026-12-07.json`, zone FR, `hourly[61]` | valeur du quart d'heure |
| a1 | quatorze fois moins | 14,16 | idem | 4 710,97 / 332,73 |
| b1 | + 7 200 MW à 16 h | 7 198 | éCO2mix temps réel (ODRÉ, `eco2mix-national-tr`) | `consommation` − `prevision_j1` à 16 h 00 (7 170 à 15 h 15) |
| t1 | 2,8 → 0,9 °C à Paris (− 1,9 °C) ; Nantes et Bordeaux − 2,2 °C ; moyenne 9 villes − 0,7 °C | valeur reprise, non recalculée | Open-Meteo previous-runs, CEPMMT (`temperature_2m`, `temperature_2m_previous_day1`), 14–15 h | quota journalier Open-Meteo épuisé le 13 déc. (HTTP 429) : valeurs de `chiffres_verifies.md` |
| b2 | 5,8 GW à 14 h | 5 836 MW | éCO2mix temps réel, `solaire` | valeur à 14 h 00 |
| b2 | 9,3 GW attendus | 9 305 MW | Energy-Charts `public_power_forecast` (solar, day-ahead, ENTSO-E) | valeur à 14 h 00 |
| w1 | nuages par ville (Paris 65 → 100 %, etc.) ; ≈ 54 % → ≈ 78 % (CEPMMT) ; Météo-France ≈ 48 % → ≈ 75 % | valeur reprise, non recalculée | Open-Meteo previous-runs (`cloud_cover`, `cloud_cover_previous_day1`), 11–16 h, 9 villes | même raison (quota Open-Meteo épuisé) |
| b3 | ≈ 10 GW à 14 h | 10 356 MW | éCO2mix + Energy-Charts | (conso − prévision J-1) + (solaire prévu − réalisé) + (éolien prévu − réalisé) ; 8 786 MW à 15 h 15 |
| b3 | × 5 | 4,87 | idem, 1er–12 déc. sauf le 7 | moyenne de l'écart absolu 8 h–18 h le 7 déc. (6 137 MW) / médiane de la même moyenne les autres jours (1 260 MW) ; courbe pointillée = médiane par quart d'heure de l'écart absolu des autres jours |
| c1 | ≈ 8,8 GW | 8 786 MW | idem | écart total à 15 h 15 |
| c1 | ≈ 4,3 GW | valeur reprise, non recalculée | RTE, données de déséquilibre (services-rte.com) | aucun point d'accès public trouvé ; ≈ 4 287 MW en manque. Pas de chiffre pour la part rattrapée (bases différentes) |
| c2 | fioul et charbon en service dès le matin | fioul 1 066 MW à 8 h, charbon 549 MW dès 6 h | éCO2mix temps réel (`fioul`, `charbon`) | lecture de la série |
| c3 | 853 MW, grève | valeur reprise, non recalculée | déclarations REMIT (Combigolfe 425 MW + Cycofos 428 MW) | pas de flux REMIT accessible ici |
| c3 | + 4,3 GW | valeur reprise | voir c1 | |
| e1 | 1 452 MW à 15 h 15, dont 666 MW de l'étranger | valeur reprise, non recalculée | RTE / PICASSO | pas de série publique accessible sans clé ENTSO-E ; dessiné en carrés de 50 MW, pas en aires dans le temps |
| e2 | jusqu'à 3 050 MW à 17 h, dès 11 h | valeur reprise, non recalculée | RTE | idem |
| p2 | ≈ 200 €/MWh d'ordinaire | 222 €/MWh | `data/history/fr_afrr_energy/2026-12.json` (PICASSO, TransnetBW), `up` | médiane des quarts d'heure du 1er au 12 déc. (chiffres_verifies : 217) |
| p2 | plafond 15 000 €/MWh | 15 000 | règles PICASSO | |
| p2, k3 (légendes) | 14 433 €/MWh | NE RETOMBE PAS : 14 458,14 | `fr_afrr_energy/2026-12.json`, `up[61]` (moyenne des cycles de 4 s) ; `fr_afrr_bids` donne aussi 14 458 | le visuel ne porte que « 15 h 15 », sans valeur ; la légende (texte imposé) garde 14 433 : à trancher |
| f1 | 363 MWh, 273 MWh, offres manuelles (petit volume) | valeur reprise, non recalculée | RTE, énergies d'équilibrage activées | largeur des blocs proportionnelle au volume |
| q1 | 49,889 Hz à 14 h 52 min 17 s | 49,889 à 14:52:17 | Energy-Charts `frequency?region=DE-Freiburg`, une valeur par seconde (Fraunhofer ISE, CC BY 4.0) | minimum 12 h–17 h |
| q1 | 27 min sous 49,95 Hz (14 h 33 – 15 h 00) | 26,8 min, 14:33:40 → 15:00:24 | idem | plus longue suite de secondes sous 49,95 Hz ; 4 fois le plus long épisode des 8 semaines précédentes (6,4 min, `grid_stress.json`) |
| q3 | 49,0 Hz ; près de 0,9 Hz de marge | 49,889 − 49,0 = 0,889 | seuil des délestages (code de réseau européen) | |
| x1 | 29 quarts d'heure ; 7 au plus un autre jour | 29 ; 7 (5 janv. 2026) | `fr_imbalance_price/*.json`, oct. 2024 – 12 déc. 2026 | nombre de quarts d'heure `short` ≥ 1 000 €/MWh par jour |
| gp1 | ≈ 18 MWh prévus, vente ≈ 6 100 € | 17,95 MWh ; 6 089 € | prévision J-1 Energy-Charts ramenée à 10 MWc sur 28,25 GW installés fin 2025 (Energy-Charts `installed_power`) ; prix `daily/2026-12-07.json` | Σ prévision × prix du marché de la veille, au quart d'heure |
| gp2 | − 34 % | − 34,0 % (11,84 MWh réalisés) | éCO2mix `solaire` ramené à 10 MWc | 1 − réalisé / prévu |
| gp3 (légende) | ≈ 6 100 € d'écarts | NE RETOMBE PAS : 7 949 € | même calcul, écart × prix des écarts au quart d'heure (manque `short`, excédent `long`) | variantes testées : réalisé Energy-Charts 8 118 € ; net du prix de la veille 5 903 €. Le visuel montre une jauge sans chiffre (le cumul dépasse la vente de la veille) |
| gp3 (légende) | jour ordinaire ≈ 25 € | NE RETOMBE PAS : médiane − 9 € (13 jours complets, 8 nov.–6 déc.) | idem | non affiché dans le visuel |

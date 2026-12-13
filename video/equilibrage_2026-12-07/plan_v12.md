# 7 décembre : quand la prévision décroche (plan v12, modifications validées par Tom le 13 déc. 2026)

Histoire : un système déjà tendu (froid, peu de vent, la France importatrice) prend une erreur de prévision partagée par tous ; la prévision du jour même la voyait, mais trop peu l'ont corrigée à temps ; il en sort plus de 7 heures de pénurie, les réserves les plus chères, une facture lourde pour les acteurs en manque, une forte rémunération pour ceux en excédent et pour la flexibilité.

Règles : `video/_charte/DA_videos.md`, avec ces réglages pour ce film (Tom trouvait la v9 trop lente) : texte mot à mot à 15 caractères/s, légende complète à environ 60 % de sa durée puis l'animation continue ; animations rapides ; titre de séquence en balayage d'environ 1 s au centre, puis dans le bandeau ; un seul texte dessiné à la fois en plus de la légende ; première image = le pic de prix déjà visible. Durée visée ≈ 3 min 30.
Chaque chiffre est recalculé dans `build_data.py` ; s'il ne retombe pas, le signaler, ne pas l'afficher. Chiffres et sources : `chiffres_verifies.md`.

## Séquences (légende, puis écran)

**1. Le constat** (accroche : la première image montre déjà le pic)
- a1 : « Lundi 7 décembre, 15 h 15 : les acteurs en manque d'électricité paient leurs écarts {r:4 711 €/MWh} (prix provisoire), 14 fois le prix fixé la veille. »
- Écran : courbes en escalier, prix de la veille et prix des écarts ; « 4 711 €/MWh » et « × 14 » d'emblée, puis « 333 €/MWh, fixé la veille » ; étiquette « acteur en manque : a produit moins, ou consommé plus, qu'il ne l'avait annoncé ».
- x1 : « Plus de {r:7 heures} au-dessus de 1 000 €/MWh : du jamais vu dans les données publiques de RTE, qui remontent à 2016. »
- Écran : frise 2016-2026, un point par jour, taille selon la durée au-dessus de 1 000 €/MWh ; le 7 décembre (7 h 15) ressort ; repères « 20 juil. 2022 : 6 h » et « 5 janv. 2026 : 1 h 45 ».

**2. Un système déjà tendu**
- s1 : « Ce jour-là, il fait froid et le vent est faible : la France importe à partir de midi, alors qu'elle exportait les jours précédents. »
- Écran : échanges de la France du 1er au 7 décembre (export en dessous, import au-dessus), qui passent du côté import le 7 ; « éolien ≈ 1 GW », « fioul en service dès 8 h ».

**3. L'erreur** (consommation, puis solaire, puis la somme ; un panneau à la fois)
- b1 : « Puis la consommation dépasse sa prévision de la veille, jusqu'à {r:7 200 MW}. »
- b2 : « Et le solaire produit {r:5,8 GW} à 14 h, au lieu des 9,3 GW prévus. »
- b3 : « À 14 h, l'écart total aux prévisions atteint {r:environ 10 GW}, environ cinq fois l'écart moyen des autres jours de début décembre. »
- Écran b3 : la somme à 14 h, écrite (consommation + 7,2 ; solaire − 3,5 ; éolien ; total ≈ 10,4 GW), avec les valeurs exactes recalculées ; « × 5 » comparé au maximum des autres jours.

**4. Pourquoi**
- w1 : « En grande partie la météo : le jour même, les modèles du CEPMMT et de Météo-France voient un ciel bien plus couvert et un après-midi plus froid que la veille. »
- Écran : carte des nuages par ville (prévu la veille → le jour même), puis carte des températures (Paris − 1,9 °C l'après-midi), l'une après l'autre ; repère « RTE : en hiver, environ 2 400 MW de consommation en plus par degré en moins » (source : RTE, Bilan électrique 2020) ; « après la nuit tombée, l'écart reste de 4 GW : la météo n'explique pas tout ».
- w2 : « Les prévisions des acteurs reposent sur les mêmes modèles météo : leurs erreurs, d'habitude en partie compensées, {r:s'additionnent}. »
- Écran : flèches bout à bout (schéma illustratif) : un jour ordinaire, elles se compensent ; le 7 décembre, elles s'additionnent.
- w3 : « Pourtant, la prévision de RTE du jour même ne se trompait que d'environ 2 GW à 15 h : l'information existait dès le matin. »
- Écran : consommation réalisée, prévision de la veille et prévision du jour même (RTE).

**5. Même erreur, deux issues**
- m1 : « Le 5 janvier 2026, une erreur comparable, d'environ 5 GW, n'avait tenu les prix au-dessus de 1 000 €/MWh que 1 h 45 : la France exportait encore et a réduit ses exportations. »
- m2 : « Le 7 décembre, elle importait déjà : plus de marge pour absorber l'erreur. »
- Écran : deux journées côte à côte, même échelle : écart à la prévision et échanges ; 5 janvier (export, 1 h 45) contre 7 décembre (import, 7 h 15).

**6. RTE en temps réel**
- c1 : « À 15 h 15, il manque encore environ {r:4,3 GW} à RTE, garant de l'équilibre en temps réel. »
- c2 : « Fioul et charbon tournent depuis le matin et {r:853 MW} de gaz sont en grève : RTE puise dans ses réserves et les offres d'ajustement, et appelle ses voisins. »
- e1 : « Plus de la moitié du manque vient de l'étranger : réserve secondaire importée par la plateforme européenne PICASSO et secours des voisins. »
- Écran : le manque de 4,3 GW découpé en ce qui vient de France et ce qui vient de l'étranger (aFRR importée ≈ 0,67 GW, secours ≈ 2 GW : à recalculer ; si la part ne dépasse pas la moitié, changer la légende en conséquence et me le dire) ; grève en mention discrète ; pas d'ordre de mérite ni de ruban 8,8 → 4,3.

**7. Le prix**
- p2 : « Sur PICASSO, l'énergie de réserve secondaire, d'ordinaire autour de 200 €/MWh, monte à {r:14 458 €/MWh}, près du maximum autorisé de 15 000 €/MWh. »
- f1 : « Le prix des écarts est une moyenne des énergies activées par RTE, d'où {r:4 711 €/MWh}. Les acteurs en excédent, eux, reçoivent {y:4 241 €/MWh}. »
- Écran : prix aFRR en escalier, bande « d'ordinaire ≈ 200 », ligne « 15 000 : prix maximal des offres d'équilibrage » ; puis 14 458 qui se « moyenne » avec les autres énergies activées (dont secours, prix non publié) en 4 711 ; pas de formule.

**8. Le réseau a tenu**
- q1 : « La fréquence européenne descend à {y:49,889 Hz} et reste 27 minutes sous sa plage normale, loin du premier seuil de délestage (49,0 Hz). »
- Écran : courbe à la seconde et jauge synchronisées ; « 50 Hz : production = consommation ».

**9. Ce que ça coûte**
- gp1 : « Prenons un parc solaire de 10 MWc en complément de rémunération, sans correction le jour même. La veille, il vend 18 MWh pour {y:6 100 €}. »
- gp2 : « Il produit 34 % de moins : son manque lui est facturé au prix des écarts, environ {r:7 900 €}. »
- gp3 : « Sa journée finit dans le rouge, environ {r:− 1 900 €}, soit environ 0,25 % de son revenu annuel. Cas défavorable : la plupart des parcs sont en obligation d'achat. »
- Écran : production prévue et réelle, prix des écarts en escalier, compteur ; « calcul illustratif ». Le « 1 % » se recalcule (production annuelle d'un parc de 10 MWc au profil national × prix moyen capté sur 12 mois) ; s'il ne tombe pas près de 1 %, écrire la vraie valeur et me le dire.

**10. À retenir**
- k1 : « Un système déjà tendu, une erreur de prévision partagée : plus de 7 heures de pénurie. »
- k2 : « Le 3 décembre, pendant la Dunkelflaute, les prix spot français étaient élevés, tirés vers le haut par le couplage avec nos voisins européens : jusqu'à {r:865 €/MWh}. Le 7 décembre, les réserves partagées en Europe et le secours des voisins ont couvert plus de la moitié du manque français, et aidé le réseau à tenir. »
- k4 : « Deux faces de l'interconnexion européenne en moins d'une semaine. »
- k3 : « Ont perdu : les acteurs en manque. Ont gagné : ceux en excédent et les moyens flexibles. »
- Écran : trois énoncés typographiques ; pour k2, deux vignettes « 3 décembre : aux heures de pointe, prix français = prix allemand (865 €/MWh) » et « 7 décembre : une bonne part du manque couverte par nos voisins » (légende k2 corrigée le 13 déc. : pas de formulation causale ; vérifié sur les prix de la veille FR et DE_LU au quart d'heure, `data/history/daily`). Puis la fin de marque.


## Corrections du 13 déc. (reconstruction v11)
- s1 : « dès 11 h » → « à partir de midi » : éCO2mix temps réel, les échanges physiques sont encore exportateurs à 11 h (− 798 MW) et restent importateurs à partir de 12 h 00.
- gp3 : « environ 1 % » → « environ 0,25 % » : − 1 860 € pour un revenu annuel recalculé de ≈ 746 000 € (10 MWc au profil solaire national, déc. 2025 – nov. 2026, prix de la veille).

## Changements v12 (13 déc.)
- k2 remplacée ; nouvelle phrase de clôture k4, typographique, sous les deux vignettes « 3 décembre » / « 7 décembre », juste avant la fin de marque. Ordre de la séquence 10 : k1, k3, k2, k4.
- b3 : « environ cinq fois l'écart moyen des autres jours » (définition × 4,87).

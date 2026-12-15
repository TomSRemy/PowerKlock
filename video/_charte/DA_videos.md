# PowerKlock : direction artistique des vidéos

Référence de style : le film Dunkelflaute (`assets/formation/dunkelflaute_2026-12-03.mp4`). Toute nouvelle vidéo part de ces règles ; une exception se décide avec Tom avant d'être construite.

## 1. Identité visuelle
- Fond sombre `#0a0e13`, grilles `#1a2633`, axes `#243447`, texte blanc `#FFFFFF`, texte secondaire `#B8C9D9`, discret `#7A93AB`, très discret `#4A6280`.
- Jaune de marque `#FFFD82` pour la mise en avant ; vert `#14D3A9` ; rouge `rgb(237,105,101)` pour la hausse de prix et ce qui va mal.
- Couleurs des filières constantes : nucléaire `rgb(167,139,250)`, hydraulique `rgb(76,141,246)`, gaz `rgb(226,163,59)`, éolien `rgb(127,200,248)`, solaire `rgb(245,196,81)`.
- Police Outfit (400, 600, 700, Google Fonts). Chiffres alignés (tabulaires).
- En-tête : logo horloge PowerKlock (`assets/logo-header-beta.png`, jamais traduit) et titre de la séquence en cours dans le bandeau, pour savoir où on en est.
- Un titre de séquence au centre de l'écran entre chaque séquence (choix de Tom, 13 déc. 2026).
- Bandeau de légende en bas, ligne de source sous chaque visuel (une ligne : source et ce qui est montré).
- Fin : l'animation de fin du film Dunkelflaute (le pic, la bille qui rebondit trois fois, le logo à gauche du pic).

## 2. Rythme (pas de temps mort)
- Texte progressif : la légende s'écrit lettre par lettre en fondu continu, à vitesse constante (rythme de lecture), sans à-coups (Tom, 15 déc. 2026) ; le surlignage d'un groupe passe une fois ses mots arrivés. Pas de petit mot seul en dernière ligne ; ? ! : ; collés au mot précédent par une espace fine.
- La légende est complète environ 1,2 s avant le changement : pas de texte figé longtemps (Tom, 15 déc. 2026).
- Durée d'une légende = la plus longue de : lecture de la légende à 19 caractères/s pour un public du métier (Tom, 15 déc. 2026 ; 12,5 avant) ; lecture du texte dessiné dans le visuel à 13,5 caractères/s ; animation / 1,1 + 1,15 s. Plus 0,6 s de marge, 2,8 s au minimum.
- L'animation se déroule à vitesse régulière sur toute la fenêtre de lecture et finit juste avant le changement : un graphique se construit pendant qu'on lit, il n'apparaît pas d'un coup pour rester figé. Ce qui resterait figé passe en douceur.
- Jamais d'écran figé : lent zoom continu et légère dérive sur toute la durée du film.
- Titre d'ouverture : environ 5 s. Le chiffre clé d'ouverture reste au moins 6 s à l'écran.
- Le temps de chaque scène est mesuré sur la scène réelle (script de rythme relancé après chaque changement de scène).

## 3. Graphiques
- Varier les formes : jamais le même type de graphique deux séquences de suite ; barres et cartes encadrées en dernier recours.
- Graphique et tuiles équilibrés ; les grands chiffres posés sur le graphique plutôt que dans une tuile.
- Prix au pas de temps (quart d'heure, heure) en escalier ; grandeurs physiques en lignes droites ; pas de lissage.
- Hausse de prix en rouge, baisse en vert.
- Chaque chiffre à l'écran porte son unité (€/MWh, MW, GW, Hz, MWh, €).
- Deux visuels liés (jauge et courbe, par exemple) bougent en même temps, synchronisés.
- Un schéma qui n'est pas une donnée mesurée porte la mention « schéma illustratif ».
- Aucun texte ne chevauche un autre texte, un point ou une courbe.

## 4. Texte
- Français sans anglicisme ; compréhensible pour un néophyte et exact pour un expert.
- Chaque fait dit pourquoi il compte ; pas de détail sans effet sur le message.
- Termes exacts : réserve primaire (FCR), réserve secondaire (aFRR), plateforme PICASSO, prix des écarts, etc.
- « Prévisions météorologiques » en entier dans les légendes ; « météo » accepté dans les étiquettes et les sources.
- Pas de formule racoleuse ; pas de « record » sans comparaison vérifiée (« jamais vu depuis le début de notre historique »).
- Vidéo publique : « plutôt rester vague que dire une bêtise ». Chiffre provisoire ou estimé : le dire.
- Presse payante : titre et lien seulement, jamais ses chiffres ni son texte.
- Données Open-Meteo : mention « Weather data by Open-Meteo.com » (CC BY 4.0).
- Chaque chiffre est tracé dans le fichier de sources de la vidéo.

## 5. Méthode
- Trame écrite d'abord, puis planche par légende, puis aperçu vidéo léger (basse qualité), puis version finale. Pas de musique, ni dans l'aperçu ni dans la version finale (Tom, 14 déc. 2026).
- Les versions intermédiaires restent légères : pas de finition avant que la trame soit validée.
- Les remarques sont regroupées pour un seul rendu.
- Tout le travail vidéo est enregistré et poussé sur la branche `video/equilibrage` (ou une branche vidéo dédiée), jamais seulement sur la machine.
- Chaque vidéo a son carrousel : une slide par séquence (PDF pour LinkedIn, images 1080 × 1350).

## Bulles et graphiques (demandes de Tom, 14 déc. 2026)
- Chaque bulle est reliée par un trait fin au point exact de la courbe qu'elle commente, avec un petit point sur la courbe.
- Traits faits de segments horizontaux et verticaux : jamais en biais ni en diagonale (ça fait du bruit). Un angle droit est permis quand il aide la lisibilité (Tom, 14 déc. 2026) ; sinon, placer la bulle à l'aplomb ou à la hauteur du point.
- Textes des bulles, axes et bandeau lisibles sur téléphone ; trois bulles au plus par écran.
- Une infographie soignée plutôt qu'un tableau de bord : chaque visuel doit être beau et utile.
- Fin : identique au film Dunkelflaute (courbe pleine largeur, bille avec halo au sommet du pic, logo grand et centré dont la bille devient le point).
- Jamais de sujets flous (« ceux qui », « tout le monde ») : nommer qui (« les fournisseurs et producteurs en manque »). Demandé cinq fois par Tom.
- Légendes : jusqu'à deux lignes à l'écran ; une phrase entière par légende quand elle tient en deux lignes ; ne jamais couper une phrase au milieu d'un groupe de mots (Tom, 14 déc. 2026). Remplace la règle « une seule ligne courte à la fois ».

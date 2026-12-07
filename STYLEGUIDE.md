# PowerKlock : guide de style (normes figées)

Ce guide fixe les valeurs que toute page, tuile, graphique ou tableau doit suivre. Il est tiré des mesures de
l'audit du 1er novembre 2026 (`scripts/audit_site.py`, voir `AUDIT_POWERKLOCK.md`) et du code existant
(`css/site.css`, `js/libs.js`, `js/palette.js`). Une valeur qui n'est pas ici se prend dans les variables CSS
(`:root` de `css/site.css`) ; une couleur ou une taille écrite en dur dans une nouvelle page est un écart.

Mis à jour le 1er décembre 2026 (règle des couleurs C et règles de la nouvelle version).

Règles du propriétaire, rappelées car elles priment sur tout le reste : rouge = hausse, vert = baisse, gris = stable,
pour tout chiffre (§ 6 bis) ; lignes droites entre les points (pas de lissage) ; vert d'accent avec parcimonie ; chaque texte visible en
français et en anglais ; la source est nommée sous chaque graphique.

## 1. Gabarit de page

Toutes les pages suivent Marchés › Day-ahead :

1. **Barre collante** `.pr-tabs-sticky > .pr-tabs-bar` : fil d'Ariane `Section › Page` à gauche, onglets de vue
   (`.tabs-nav .tab-btn`), puis filtres (zone, période, date) à droite. Les filtres ne sont jamais ailleurs.
2. **Sections repliables** `.hist-section.hist-section-strong` : en-tête 13 px gras capitales, corps 18 px de marge.
   La première section est ouverte ; une section fermée par défaut doit se justifier (détail rarement lu).
3. Dans une section, toujours dans cet ordre : bandeau de KPI (`.kpi-strip`), graphiques (`.fuel-grid-2` pour deux
   côte à côte, même hauteur), tableau, note de méthode et source (`.fuel-note`).

Trois gabarits suffisent :

| Gabarit | Usage | Contenu |
|---|---|---|
| **Tableau de bord** | Aujourd'hui, Mes tableaux de bord | Barre, grille de tuiles (KPI et graphiques) sans sections |
| **Analyse** | toutes les pages de données | Barre, sections (KPI, graphiques, tableau, note) |
| **Outil / référence** | Pricers, Prévision, Empreinte carbone, Convertisseur, Méthodologie, API, À propos | Barre, sections d'entrées puis résultats ; texte long en colonne de 760 px au plus |

## 2. Tuiles

| Rôle | Classe | Fond | Bordure | Rayon | Marge interne |
|---|---|---|---|---|---|
| Carte de graphique ou de tableau | `.chart-container`, `.table-wrap` | `var(--bg2)` | 1 px `var(--border)` | 8 px | 16 px |
| Carte KPI | `.kpi-card` | `#1c242e` (un cran au-dessus de la carte) | 1 px `var(--border)`, gauche 3 px couleur de tendance | 8 px | 14 px 16 px |
| Section | `.hist-section-strong` | `var(--bg2)`, en-tête `var(--bg3)` | 1 px `var(--border2)` | 10 px | 18 px |

- Une seule ombre : celle des sections. Pas d'ombre sur les cartes.
- Espacement entre tuiles : 14 px (grilles) ; 20 px sous une carte isolée.
- Carte KPI : libellé 10 px Outfit 600 capitales, interlettrage 0,1 em, `var(--text3)` (ou couleur de tendance) ;
  valeur 22 px JetBrains Mono 600 (17 px sous 600 px de large) ; unité 12 px `var(--text3)` ; ligne de détail 11 px.
- Bordure gauche de tendance : couleur du sens de la variation (§ 6 bis) : `--down` (rouge) si le chiffre monte,
  `--up` (vert) s'il baisse, `--kpi-flat` (gris) s'il est stable ou s'il n'a pas de variation. La valeur reste en
  `var(--text)` et le libellé en `var(--text3)` : seules la bordure et la ligne de variation prennent la couleur.
  Appliqué par `js/kpi-tone.js`, à ne pas recoder dans une page.

## 3. Graphiques (Chart.js)

| Propriété | Norme |
|---|---|
| En-tête de carte | `.fuel-card-head` : titre `.table-title` (11 px, 600, capitales, 0,08 em, `var(--text2)`), sous-titre `.fuel-card-sub` (11 px mono, `var(--text3)`) avec unité et période, badge source `.source-badge` à droite |
| Hauteur | Version actuelle : 280 px (paire côte à côte) ou 320 px (pleine largeur) ; 360 px pour les profils horaires ; rien sous 180 px. Bêta (6 déc. 2026) : quatre hauteurs choisies selon le contenu (`js/beta-shell.js`, `chartLevel`) : S 220 px (12 barres au plus, une courte série), M 300 px (cas courant, empilement de 5 sources ou plus), L 400 px (6 courbes ou plus, légende sur trois lignes, deux axes avec 4 séries), XL 480 px (carte de chaleur, 10 courbes ou plus, légende sur cinq lignes) ; `options.pkHeight` force un niveau ; barres horizontales : 22 px par ligne ; graphiques côte à côte à la même hauteur ; un graphique de 4 barres va en demi-largeur |
| Graduations | 10 px, `#7A93AB` (`var(--text3)`), police JetBrains Mono |
| Grille | `rgba(26,45,63,.5)`, sans traits de graduation (`GRID` de `js/libs.js`) |
| Légende | en bas, 10 px de texte ; aucune légende pour une seule série. Le repère reprend la forme de la série : trait pour une courbe (pointillé si la courbe l'est), case pour des barres ou une aire, rond pour des points (règle commune dans `js/libs.js`) |
| Trait | 1,5 px (2 px pour la série principale), `tension: 0`, `pointRadius: 0` sauf marqueurs voulus |
| Unité de style (bêta) | `js/pk-chart-system.js` (`pkUnifyChart`, valeurs dans `PK_CHART_STYLE`) ramène avant chaque dessin : grille `rgba(26,45,63,.5)`, graduations `#7A93AB` (noms des barres horizontales `#B8C9D9`), titres d'axe `#7A93AB`, légende en bas avec repère 10 px, traits 1 / 1,5 / 2 / 2,5 px, barres arrondies 3 px (0 empilées) et 44 px de large au plus (26 px à l'horizontale), 14 px au moins entre deux étiquettes de l'axe horizontal, titre dessiné dans le graphique en 12 px gras à gauche, infobulle sombre des graphiques ronds comme le relevé au survol. Les couleurs qui portent un sens (axe teinté comme sa série, fonction) restent ; `plugins.pkUnify = false` pour s'en exclure |
| Zoom | rectangle à la souris (`ZOOM_CFG`), bouton « ↺ Annuler le zoom » et double-clic pour revenir (`js/zoom-reset.js`) |
| Survol | lecture `pkHoverReadout` (ligne verticale et encadré), valeurs avec leur unité, au format de la langue |
| Axes | titre d'axe = unité (`€/MWh`, `GW`, `%`) quand le titre de la carte ne la donne pas |
| Vide | jamais d'axes seuls : `noDataMsg(canvas, titre, détail)` dit pourquoi (source muette, période vide) |
| Repère « maintenant » | trait pointillé jaune `#FFFD82`, étiquette « MAINTENANT » / « NOW » |

Palette des séries (`js/palette.js`, `SERIES_POOL`) : `#14D3A9`, `#ED6965`, `#FFFD82`, `#1A7B8C`, `#CA6702`, `#BB3E03`,
`#7DD3FC`, `#C4A57B`, neutre `#7A93AB`. Au-delà de 8 séries : petits multiples ou sélection, pas de nouvelles teintes.
Couleurs fixes par filière (variables `--gen-*`) : nucléaire `#7B4B9C`, éolien `#14D3A9`, solaire `#FBBF24`,
hydraulique `#3FA6B4`, fossile `#ED6965`, biomasse `#94D2BD`. Une filière garde sa couleur sur tous les graphiques.
**Violet et pourpre réservés au nucléaire** (règle de Tom, 1er novembre 2026) : aucune autre série, tuile ou
bordure en violet. Appliqué le 1er novembre sur tout le site (pricer compris) : les anciens violets (`#8B7FB5`, `#A87DC4`,
`#B48CF2`, `#E879F9`, `#A21CAF`, `#A78BFA`, `#B794F6`…) sont devenus bleu `#5FA8D3`, sable `#C4A57B`, gris `#8D99AE` ou orange
`#F2A65A` ; `getSeriesColor` ne génère plus de teinte entre 250° et 320°.
Une série ne se distingue jamais par la seule couleur rouge contre vert : ajouter un tiret, une épaisseur ou une étiquette.

## 4. Tableaux

- En-tête `th` : 10 px, 600, capitales, 0,06 em, `var(--text3)`, marge 10 px 12 px, aligné à droite sauf la 1re colonne.
- Cellules `td` : 13 px JetBrains Mono, marge 9 px 12 px, nombres alignés à droite, chiffres tabulaires ;
  tableaux denses (plus de 8 colonnes ou toutes les zones) : 11 px, marge 9 px 12 px.
- Tableau par zone : colonne 1 = drapeau + code (`🇫🇷 FR`), colonne 2 = nom du pays dans la langue de la page.
- Ligne au survol `var(--bg3)` ; tri au clic sur l'en-tête (curseur main) ; tableau large : défilement dans sa boîte,
  jamais de la page.

## 5. Texte

Polices : Outfit (interface), JetBrains Mono (nombres, codes, notes), Inter seulement en repli. Échelle à 7 paliers :

| Palier | Taille | Usage |
|---|---|---|
| Libellé | 10 px capitales | en-têtes de tableau, libellés KPI, badges |
| Note | 11 px | sous-titres de carte, notes, métadonnées |
| Petit | 12 px | onglets secondaires, boutons de période |
| Corps | 13 px | texte, cellules, onglets |
| Titre de section | 15 px | titres H3, en-têtes de bloc |
| Titre de page | 22 px | H1 (un seul par page) |
| Chiffre clé | 22 px mono | valeurs KPI |

Rien sous 10 px. Couleurs : `--text` titres et valeurs, `--text2` texte courant, `--text3` secondaire ; `--text4`
réservé aux textes non essentiels (contraste 4,6:1 au plus juste). Contraste minimal 4,5:1 (3:1 pour les traits et
séries de graphiques).

## 6. Couleurs et variables

Toujours `var(--…)` :
fonds `--bg` `#0a0e13`, `--bg2` `#0f1419`, `--bg3` `#151c24`, `--bg4` `#1a2332` ; bordures `--border` `#1e2d3d`,
`--border2` `#243447` ; accent `--accent` `#14D3A9` ; sémantique `--up` (baisse, vert) `#14D3A9`, `--down` (hausse, rouge) `#ED6965` ; les noms viennent de l'ancienne règle et ne disent plus « favorable »,
`--warn` `#EE9B00` ; texte `--text` `#FFF`, `--text2` `#B8C9D9`, `--text3` `#7A93AB`, `--text4` `#7088A4`.
Les alias courts (`--tx`, `--tx2`, `--tx3`, `--tx4`, `--bd`, `--dn`) gardent exactement les mêmes valeurs.

## 6 bis. Couleur d'une variation (règle C, 1er décembre 2026)

- **Rouge = hausse, vert = baisse, gris = stable** (variation de moins de 0,5 %), pour tout chiffre : prix,
  production, taux de capture, CO₂, température, part renouvelable.
- La couleur dit le sens, pas si c'est une bonne nouvelle : une hausse de prix est une bonne nouvelle pour un
  producteur et une mauvaise pour un acheteur. Aucune page ne colore selon un « sens favorable ».
- Toute variation écrite avec une flèche (▲ ▼) prend la couleur de son sens, dans une carte, un tableau ou une
  phrase (`js/kpi-tone.js`). Une carte sans variation (un niveau, une part) reste grise.
- Le violet est réservé au nucléaire.

## 7. Boutons, onglets, filtres

| Rôle | Classe | Style |
|---|---|---|
| Onglet de vue | `.tabs-nav .tab-btn` | 13 px, 5 px 12 px, rayon 4 px, actif = fond accent atténué |
| Bouton de période | `.pk-gf-btn` | 10 px mono capitales, 3 px 8 px, rayon 3 px |
| Bouton secondaire | `.pk-btn-ghost` | 26 px de haut dans la barre, 10 px |
| Sélecteur de zone | `.country-select` | 26 px de haut, 11 px |

Cible cliquable de 24 px au moins ; focus clavier visible partout (contour 2 px `var(--accent)`) ; boutons et
champs dans la police de la page (pas l'Arial du navigateur).

## 8. Langue et formats

- Français par défaut, anglais au choix ; le texte est écrit en anglais dans le code et traduit par
  `assets/i18n_fr.json` (texte exact) et `assets/i18n_fr_tpl.json` (texte avec nombres).
- Tout texte dessiné sur un canvas (légende, axe, lecture au survol, étiquettes d'annotation) passe par
  `PKI18n.tr` : la traduction de la page ne l'atteint pas sinon.
- Nombres : `1 234,5` en français, `1,234.5` en anglais. Unités : `€/MWh`, `£/MWh`, `MW`, `GW`, `TWh`, `€/t`, `%`
  (espace avant l'unité et avant `%`). Jamais `EUR/MWh` à l'écran.
- Dates : jours de livraison, heure de Paris ; `1 nov. 2026` dans le texte, `2026-11-01` seulement dans les
  identifiants et les exports.

## 9. Pages de la nouvelle version (bêta)

- **Page d'entrée de section** : chaque section du menu s'ouvre sur un sommaire. En haut, des tuiles vertes à
  icône : un clic sur une tuile ouvre sa page. Dessous, un bloc par page avec son graphique principal.
- **Graphiques** : valeur écrite sur chaque barre ; dernière valeur écrite au bout de chaque courbe ; échelle
  affichée ; graphiques côte à côte alignés, de même hauteur, sans espace vide sous le plus court (un tableau long
  défile dans sa carte).
- **Ligne de lecture** : une phrase sous les cartes clés dit ce qu'il faut retenir, en français et en anglais.
- **Vues** : quand une page a plusieurs vues, des boutons de vue en haut ; une seule vue = pas de boutons.
- **Menu replié ou téléphone** : les pages de la section apparaissent en onglets en haut de la page.
- **Filtre de zone** : la zone choisie en haut s'applique à tous les graphiques qui ont un paramètre de pays et
  aux sélecteurs de pays propres à la page ; la ligne de cette zone s'ouvre dans les tableaux par pays.
- **Contrôle automatique** : `tests/test_style_rules.py` vérifie ces règles à chaque test du site.

## 10. Lettres e-mail : PowerBrunch et « Le dossier du mois » (DA, 7 décembre 2026)

Les e-mails ne suivent pas les polices du site (Outfit et JetBrains Mono n'existent pas dans les messageries) :
`scripts/morning_mail.py` › `brunch_v2` et `brunch_dossier` en sont la référence ; l'aperçu
`python3 scripts/morning_mail.py --dossier data/dossiers/<date>.json --out <fichier.html>` montre le dossier exactement
comme il partira.

- **Typographie** : une seule famille, Inter (repli Arial), pour le texte et les chiffres, chiffres tabulaires
  (`font-variant-numeric:tabular-nums`) ; pas de monospace. Le serif (Georgia) seulement pour le mot-symbole
  PowerBrunch. Corps 15 px, interligne 1,55 à 1,6 ; titre de la lettre 22 px ; titres de section 19 px ; surtitres
  11 px capitales espacées ; notes et sources 11,5 px gris `#8A8A8A`. Listes : 10 px entre les puces.
- **Couleurs** : texte `#2A2A2A`, titres `#121212`, secondaire `#6B6B6B` ; hausse `#B8322D`, baisse `#0B7A62`, stable
  gris (sous 0,5 %) ; accent du dossier bleu `#1F5C99` sur fond `#F8FAFC`.
- **Cartes chiffrées** : fond `#F7F7F5`, barre de 3 px à gauche dans la couleur de la variation, libellé 12 px gris,
  valeur 20 px grasse et unité à côté, variation dans une pastille avec ce qu'elle compare. Deux par ligne (trois pour
  le coût, le spot et la prime), l'une sous l'autre sur téléphone. Arrondis : 0 décimale pour un prix de 100 €/MWh et
  plus, 1 sinon ; les écarts arrondis comme les chiffres qu'ils comparent.
- **Le dossier du mois** : une carte claire à barre bleue de 4 px, après « Ce qui a fait le prix ». Dans l'ordre :
  surtitre « Le dossier du mois », titre factuel (22 px), chapeau de 2 ou 3 phrases (la question et la réponse, 16 px),
  3 à 5 cartes chiffrées (chaque chiffre avec sa comparaison : « le plus cher depuis … »), 4 à 7 paragraphes (600 à
  900 mots) avec 1 à 3 graphiques pleine largeur placés après le paragraphe qu'ils illustrent, « À lire » (4 liens au
  plus), une ligne « Sources : » qui nomme les données et documents. Ton « naturel pro », aucun conseil.
- **Graphiques** (`scripts/news_charts.py` › `draw2`, `day_prices`, `day_balance`) : dessinés au double de leur taille
  d'affichage (636 px de large dans la lettre), JPG qualité 90 ; Inter (DejaVu Sans en repli), grille horizontale
  légère, axe du bas seul, couleurs du site (bleu `#1F5C99`, orange `#E08A2E`, vert `#0B7A62`), dates en français
  (« 3 déc. », « 18 h »), unité au-dessus de l'axe, dernière valeur écrite au bout de chaque série, pas de titre dans
  l'image (la légende sous l'image le donne, avec la source et le lien vers la page). Prix en marches (un prix par
  quart d'heure ou par heure), grandeurs physiques en lignes droites ; les quarts d'heure où la France a le prix de
  son voisin sont grisés de rose (`#FBE3E1`).
- **E-mail** : tout en tableaux et styles en ligne, `bgcolor` repris pour Outlook, largeurs en %, rien de fixe en px
  qui puisse déborder ; vérifier à 700 et 390 px sans défilement horizontal.

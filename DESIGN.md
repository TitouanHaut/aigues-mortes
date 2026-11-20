# DESIGN.md — Direction artistique « Aigues-Mortes »

Référence : la page de règles en HTML gardée en local dans `origine/` (non publiée), première page faite dans cette direction. Le jeu et toute nouvelle page du projet reprennent ces choix.

## Intention

Un livret de règles qu'on lit en jouant. L'univers vient du jeu lui-même : **la pierre des remparts**, **le vert des prés**, **le bleu et blanc des blasons**, et les inscriptions romaines de la cité. Sobre, lisible, sans effet décoratif gratuit : un seul ornement (la frise de créneaux sous le titre) et une seule icône récurrente (le meeple).

À éviter : fond crème + terracotta, parchemin « vieilli », polices gothiques, emoji, cartes arrondies avec ombre partout.

## Couleurs

Toutes les couleurs passent par des tokens CSS. Le thème sombre redéfinit les mêmes tokens.

| Token | Rôle | Clair | Sombre |
|---|---|---|---|
| `--bg` | Fond de page (pierre légèrement verte) | `#eceee7` | `#141915` |
| `--surface` | Blocs posés sur le fond (étapes, tableau) | `#f7f8f3` | `#1c231e` |
| `--fg` | Texte | `#1f2a22` | `#e5eae2` |
| `--muted` | Texte secondaire, labels | `#586459` | `#9ba89d` |
| `--line` | Filets, bordures | `#d2d7cb` | `#2f3a32` |
| `--meadow` | Accent principal (pré) : chiffres, puces, liens, icônes | `#3d7537` | `#82bd72` |
| `--meadow-soft` | Fond d'accent (badge « obligatoire », survol) | `#dfe9d6` | `#23331f` |
| `--wall` | Pierre des remparts (frise de créneaux) | `#7d7869` | `#a9a392` |
| `--blason` | Accent secondaire (blason) : focus, notes | `#2b5797` | `#86a9e2` |
| `--blason-soft` | Fond des encadrés « note » et badge « facultatif » | `#dce5f2` | `#1d2a40` |

**Couleurs des meeple** (hors thème, ce sont des couleurs de pièces de jeu) :

| Noir | Rouge | Vert | Rose | Bleu | Jaune |
|---|---|---|---|---|---|
| `#23262a` | `#c4302b` | `#2f8a3c` | `#c77fc4` | `#2f5fb8` | `#e8c22e` |

Règles :
- Le vert est l'accent dominant ; le bleu reste secondaire (≤ 1 élément sur 5).
- Le thème sombre n'est pas une inversion : les accents sont éclaircis pour rester lisibles sur fond foncé.
- Structure CSS : tokens clairs sur `:root`, puis `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) {…} }` et `:root[data-theme="dark"] {…}` avec les mêmes valeurs sombres et `color-scheme: dark`.

## Typographie

Google Fonts :

```html
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500;700&family=Alegreya:ital,wght@0,400;0,500;0,700;1,400&family=Alegreya+Sans+SC:wght@500;700&display=swap">
```

| Token | Police | Usage | Repli |
|---|---|---|---|
| `--display` | **Cinzel** 500/700 | Titre principal, titres de section, grands chiffres d'étape | `"Trajan Pro", Georgia, serif` |
| `--body` | **Alegreya** 400/500/700 + italique | Texte courant, exemples (en italique) | `Georgia, "Times New Roman", serif` |
| `--label` | **Alegreya Sans SC** 500/700 | Petites capitales : sommaire, labels, en-têtes de tableau, badges | `"Alegreya", system-ui, sans-serif` |

Échelle :
- `h1` : `clamp(2.6rem, 8vw, 4.4rem)`, interligne 1, Cinzel 700
- `h2` : `clamp(1.5rem, 4vw, 1.9rem)`, Cinzel 700, précédé d'un meeple vert
- `h3` : 1.2rem, Cinzel 500
- `h4` : 1rem, Alegreya Sans SC, couleur `--muted`, `letter-spacing: .08em`
- Corps : 1.125rem (1.06rem sur mobile), interligne 1.6
- Labels : .8–.95rem, `letter-spacing` .04–.14em

Titres avec `text-wrap: balance`. Chiffres alignés en `font-variant-numeric: tabular-nums`. Largeur de lecture ≈ 46rem max.

## Mise en page

- Conteneur max **1120px**, grille `220px | 1fr`, gouttière 56px.
- **Sommaire collant** à gauche sur desktop ; sous 860px il passe en bloc au-dessus du contenu (2 colonnes, puis 1 sous 560px), sous-entrées masquées.
- Marges latérales : `padding-left/right: max(16px, env(safe-area-inset-*))` sur `body`.
- Espacement vertical entre sections : 56px. Groupes en `grid`/`flex` + `gap`.
- Rayon : **6px** partout (4px pour les liens du sommaire, pilule pour les badges). Pas d'ombre.

## Composants

**Frise de créneaux** — SVG 168×14 sous le `h1`, couleur `--wall`. Seul ornement de la page.

**Meeple** — `<symbol id="meeple">` SVG réutilisé : devant chaque `h2` (22px, `--meadow`), dans les labels de rôle (16px), dans la liste des couleurs (22px). Couché (`rotate(-90deg)`) pour le paysan.

**Blason** — `<symbol id="shield">` bouclier mi-blanc mi-bleu, en ligne dans le texte quand on parle des blasons.

**Étapes du tour** — 3 blocs `--surface` + bordure `--line`, grand chiffre Cinzel vert, titre en petites capitales, badge pilule : `obligatoire` (vert doux) ou `facultatif` (bleu doux). Une colonne sur mobile. La numérotation n'est utilisée que quand l'ordre compte vraiment.

**Label de rôle** — petite ligne « meeple + Voyageur / Chevalier / Moine / Paysan » en petites capitales `--muted`, au début de chaque type de zone.

**Exemple** — bordure **en pointillés** 1.5px `--line` (le bord d'une tuile à poser), texte en italique, surtitre « EXEMPLE » en petites capitales. Réservé aux exemples tirés du livret.

**Note** — fond `--blason-soft`, sans bordure, surtitre en gras `--blason`. Pour les précisions de règle (ex. tuiles de score).

**Tableau** — dans un conteneur `overflow-x: auto` (`min-width: 520px`), fond `--surface`, filets `--line`, en-têtes en petites capitales `--muted`, points en gras `--meadow`.

**Chiffres clés** — rangée de faits sous l'intro : chiffre en Alegreya vert, libellé en petites capitales.

## Style des tuiles : « Pierre et pré »

Les tuiles sont dessinées en SVG par le code, à partir de la description de chaque tuile (zones et bords). Le style repose sur la pierre calcaire des murs, le sable des chemins, les prés verts et les toits orangés. Il est original et ne reprend pas les illustrations d'un jeu existant.

### Principes
- **Aplats uniquement** : pas de dégradés, pas de flou, pas de textures photo.
- **Volume par aplats** : chaque bâtiment a une face ou un pan plus foncé, et une ombre portée en ellipse aplatie sur le pré.
- **Couleurs vives** : prés vert franc, toits orangés, fleurs franches. Jamais de teinte grisée ou délavée.
- **Détails assez gros** : ils doivent rester lisibles quand la tuile fait ~64px à l'écran. Pas de trait plus fin que 1.4 unité sur une tuile de 200×200.
- **Lisibilité des règles d'abord** : routes, villes, prés et abbayes se reconnaissent au premier coup d'œil. Les décors (arbres, touffes d'herbe, fleurs, graviers) ne coupent jamais une zone et ne ressemblent pas à un élément de jeu.
- **Variations** : les décors sont placés à partir d'une graine propre à chaque tuile posée, pour que deux tuiles du même type ne soient pas identiques.
- Repère de dessin : tuile de **200×200** unités, 3 segments par côté (gauche, centre, droite).
- **Niveau de détail validé** : la version détaillée (voir [design/tiles/](design/tiles/)). Les éléments les plus fins (joints de pierre, fleurs, graviers) peuvent être masqués quand la tuile est affichée petite ; à décider pendant le développement.
- **Pas de décor régional** : pas de salins, de tas de sel, de flamants ni d'autres références à la Camargue, malgré le nom du jeu.

### Ordre de dessin
1. Fond de pré, puis zones de variation.
2. Décors du pré : touffes, fleurs, rochers, arbres (avec leur ombre).
3. Routes (bordure, puis chemin, puis ornières).
4. Ombres portées des bâtiments.
5. Bâtiments et villes, du plus loin (haut) au plus proche (bas).

### Catalogue des décors
| Décor | Dessin |
|---|---|
| Touffe d'herbe | petit « V » de 6 unités, trait 2, `#5C9430` |
| Fleurs | points de rayon 2 par petits groupes de 2–3 : rouge, violet, parfois jaune |
| Rochers | polygones de 2 tons gris pierre, avec ombre portée |
| Pin parasol | tronc brun, couronne en ellipse large en 2 tons de vert, ombre portée |
| Cyprès | silhouette haute en fuseau, 2 tons de vert, ombre portée |
| Muret | bloc pierre bas (8 unités) au pied d'un bâtiment |
| Potager | 3 tiges vertes alignées derrière un muret |

### Palette des tuiles

Les tuiles gardent les mêmes couleurs en thème clair et sombre (ce sont des pièces de jeu). Seule l'interface autour change de thème.

| Élément | Couleur principale | Ombre / variante | Détail |
|---|---|---|---|
| Pré | `#8CC152` | `#82B849`, `#7DB244` (zones de variation) | touffes `#5C9430` |
| Ombre portée sur le pré | `#679E39` | | |
| Chemin | `#FFF5DC` | bordure `#DDBE7C` | ornières `#F0E0B6`, graviers `#E6CF98` |
| Murs, pierre calcaire | `#FFF0CF` | face à l'ombre `#F0D9A6` | joints `#EAD3A0`, muret `#E8D6AE` |
| Rochers | `#C9C0AE` | face à l'ombre `#B0A691` | |
| Sol de ville | `#F1DDB0` | trottoirs, place `#E6CC97` | |
| Remparts | pierre `#E8CB8A` | contour et créneaux `#B08F52` | chemin de ronde `#F6E3B4` |
| Toits de ville | `#E05A36` | alterné `#D9532F` | rang `#B03F23` |
| Or (cloche, croix de rosace, poignée) | `#F2C14E` | | |
| Toits | `#E05A36` | pan à l'ombre `#C44A2B` | rangs de tuiles `#B03F23` |
| Arbres | `#3F9A48` | feuillage à l'ombre `#2F7D3A` | tronc `#8A5528` |
| Fleurs | `#E8404A` | `#9C7BD6` | jaune `#F2C14E` |
| Portes, bois | `#8A5528` | croix, ferrures `#7A4E22` | rainure de porte `#6E431E` |
| Fenêtres | `#3F4B63` | | |
| Blason | `#2B5797` + blanc `#FFFFFF` | | |

### Par type de zone
- **Pré** : fond vert, 2–3 zones de variation aux formes souples, touffes d'herbe en petits « V », parfois un arbre ou un massif de fleurs.
- **Route** : bande crème avec bordure sable, courbe naturelle, quelques graviers.
  - **Raccord au bord, obligatoire** : une route sort de la tuile exactement au milieu du côté (x = 100 ou y = 100), **perpendiculaire au bord**, avec une dernière portion droite d'au moins 15 unités. Le tracé est prolongé au-delà du bord puis coupé par le cadre de la tuile, pour que la route touche le bord sur toute sa largeur, sans trou ni coin biseauté.
  - Même largeur partout pour que deux tuiles voisines se raccordent sans décalage. Le même tracé est empilé 5 fois : bordure `#DDBE7C` 22, ornière `#F0E0B6` 17, chemin `#FFF5DC` 11, ornière `#F0E0B6` 7, chemin `#FFF5DC` 5.
  - Les ornières suivent donc exactement le tracé : jamais une copie décalée à la main.
  - Même règle pour les prés et les villes : une zone qui touche un segment de bord le touche sur toute la longueur de ce segment.
- **Ville** (validée, voir [design/tiles/essai-ville/](design/tiles/essai-ville/)) :
  - **Sol** de la ville `#F1DDB0`, pavé clair.
  - **Maisons alignées** en rangées horizontales mitoyennes, espacées de 27 unités. Toutes les maisons suivent le même modèle : mur 15 de haut, toit à 4 pans de 11 de haut avec un rang de tuiles, une porte en bois, une fenêtre ardoise. Largeur 22, 24 ou 26. Les toits alternent `#E05A36` et `#D9532F`. Petit trottoir `#E6CC97` au pied de chaque rangée.
  - **Densité maximale** : la ville est remplie de maisons. Une ruelle de 5 unités toutes les 5–6 maisons, les rangées se décalent d'une ligne à l'autre. Les maisons s'arrêtent à 8 unités des remparts et se prolongent au-delà des bords de la tuile (la ville continue sur la tuile voisine).
  - **Remparts** : un seul tracé empilé, fin. Ombre sur le pré `#679E39` 19, créneaux en pointillés (`#B08F52` 16 en `6 4`, `#E8CB8A` 14 en `4 6`), mur `#B08F52` 11 puis `#E8CB8A` 9, chemin de ronde `#F6E3B4` 3. **Pas de tours sur les remparts.** Les remparts arrivent exactement dans les coins ou aux points de segment prévus.
  - **Porte** : quand une route sort d'une ville, une porte crénelée en pierre avec un portail en bois est posée sur le rempart, au milieu du bord concerné.
  - **Ville sur 4 côtés** : une place dégagée au centre, avec une tour ronde.
  - **Blason** : bouclier mi-blanc mi-bleu, toujours en haut à gauche, **dessiné en dernier, par-dessus les maisons**, avec un contour blanc épais pour ressortir sur les toits.
- **Abbaye** : nef + clocher séparé avec croix, toits orangés à deux pans avec rangs de tuiles, murs avec joints de pierre et contreforts, rosace sur la façade, cloche dorée dans le clocher, porte en bois à deux battants, fenêtres ardoise en arc, ombre portée, muret et potager au pied. Toujours au centre de la tuile.

## Ton et contenu

- Français, vouvoiement, phrases courtes, fidèle au livret.
- Les règles en texte normal, les exemples à part dans les encadrés pointillés.
- Les termes du jeu en gras à leur première apparition : **voyageur**, **chevalier**, **moine**, **paysan**, **blason**, **pré**.
- On ne rajoute pas de règle absente du livret.

## Accessibilité

- Focus visible : contour 2px `--blason`.
- `prefers-reduced-motion` désactive le défilement doux.
- Viser un contraste lisible dans les deux thèmes (pas encore mesuré) ; les couleurs des meeple sont toujours accompagnées de leur nom.

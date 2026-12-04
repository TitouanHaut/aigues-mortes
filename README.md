<div align="center">

# Aigues-Mortes

**Français** · [English](README.en.md)

**Jeu de pose de tuiles médiéval pour le navigateur : 3D, IA, multijoueur en ligne et cinq extensions.**

Posez les tuiles, tracez les routes, élevez les remparts des villes et placez vos pions là où ils rapporteront le plus.

### [▶ Essayer le jeu](https://aigues-mortes.vercel.app)

![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178c6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-18-61dafb?logo=react&logoColor=black)
![Three.js](https://img.shields.io/badge/Three.js-r172-000000?logo=threedotjs&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-5-646cff?logo=vite&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20Auth-3ecf8e?logo=supabase&logoColor=white)
[![CI](https://github.com/TitouanHaut/aigues-mortes/actions/workflows/ci.yml/badge.svg)](https://github.com/TitouanHaut/aigues-mortes/actions/workflows/ci.yml)
![Vitest](https://img.shields.io/badge/tested%20with-Vitest-6e9f18?logo=vitest&logoColor=white)

<img src="docs/captures/plateau-zoom.jpg" alt="Une partie en cours sur la table 3D : rivière, villes fortifiées, pions des trois joueurs et piste de score" width="900">

</div>

---

## Sommaire

- [En bref](#en-bref)
- [Fonctionnalités](#fonctionnalités)
- [Captures](#captures)
- [Architecture](#architecture)
- [Points techniques](#points-techniques)
- [Lancer le projet](#lancer-le-projet)
- [Structure du dépôt](#structure-du-dépôt)
- [Licence](#licence)

## En bref

Aigues-Mortes est un jeu de société de pose de tuiles jouable dans le navigateur, de 2 à 6 joueurs, humains ou ordinateur, sur le même écran ou en ligne. Les mécaniques suivent celles d'un classique du genre. Le nom, l'univers, les illustrations et l'interface sont entièrement originaux.

Le projet est écrit seul, de la spécification au rendu 3D :

| | |
|---|---|
| **~10 000 lignes** de TypeScript | **66 tests** sur le moteur, l'IA et le réseau |
| **5 extensions** jouables, combinables entre elles | **95 types de tuiles** décrits en données (12 segments de bord par tuile) |
| **3 niveaux d'IA**, dont une recherche Monte-Carlo dans un Web Worker | **Multijoueur en ligne** sans serveur de jeu dédié |

## Fonctionnalités

**Partie**
- Règles complètes : routes, villes et blasons, abbayes, prés et paysans, avec le décompte en cours de partie et le décompte final.
- Aide au placement : cases valides surlignées, aperçu de la tuile, rotation au clavier (`R`) ou au clic droit, reprise de la tuile tant que le tour n'est pas validé.
- Sauvegarde automatique à chaque coup : on ferme l'onglet, on revient, la partie reprend.
- Écran de fin avec le détail des points par type de zone et une courte animation de fin.

**Extensions** (chacune avec ses tuiles, ses règles et ses tests)
- **Le Rhône** : 12 tuiles posées en début de partie.
- **Le prieur** : un pion spécial pour les abbayes et les jardins, qu'on peut rappeler pour marquer tout de suite.
- **Tavernes et collégiales** : 18 tuiles et un grand pion qui compte double.
- **Sel et négoce** : marchandises à collecter, bâtisseur, cochon.
- **Les ornithoptères** : une machine volante et un dé en 3D pour poser un pion à distance.

**Joueurs**
- IA facile, moyenne et difficile, au choix pour chaque place, avec une vitesse d'animation réglable.
- Plusieurs humains sur le même écran.
- En ligne entre amis : un salon avec un code ou un lien, une présence en direct, la reconnexion, une IA qui prend la place d'un ami absent, et la revanche en un clic.
- Comptes facultatifs : historique des parties, XP, niveaux et 16 succès.

**Présentation**
- Table en 3D par défaut (plateau, pioche, piste de score sur un rempart, pions extrudés), avec une vue 2D au choix et en repli sans WebGL.
- Jouable à la souris, au clavier et au doigt (glisser, pincer, tourner).
- Sons de table synthétisés en direct avec Web Audio, sans aucun fichier audio.
- Thème clair et sombre, règle intégrée en onglets avec des exemples chiffrés.

## Captures

<table>
  <tr>
    <td width="50%"><img src="docs/captures/accueil.jpg" alt="Écran d'accueil avec la partie en cours, la nouvelle partie et le jeu en ligne"></td>
    <td width="50%"><img src="docs/captures/partie-2d.jpg" alt="La même partie en vue 2D, avec la piste de score en 3D en incrustation"></td>
  </tr>
  <tr>
    <td align="center"><sub>Accueil : partie en cours, nouvelle partie, salon en ligne</sub></td>
    <td align="center"><sub>Vue 2D, avec la piste de score en incrustation</sub></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/captures/regle.jpg" alt="La règle intégrée, avec un onglet par extension"></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><sub>Règle intégrée, un onglet par extension, avec des exemples tirés du moteur</sub></td>
  </tr>
</table>

<p align="center">
  <img src="docs/captures/tuiles.jpg" alt="Huit tuiles illustrées : ville, abbaye, lac, collégiale, ville à blason, ornithoptère, jardin, rivière" width="900"><br>
  <sub>Quelques tuiles illustrées du jeu de base et des extensions</sub>
</p>

## Architecture

Le code est découpé en couches qui ne dépendent que de celles du dessous. Le moteur ne connaît ni React ni le DOM, si bien que l'interface, l'IA, les tests, le script de tournoi et le jeu en ligne partagent exactement le même code de règles.

```mermaid
flowchart TD
    UI["ui/ — React, plateau 2D (SVG) et 3D (react-three-fiber)"]
    AI["ai/ — IA facile, moyenne, difficile (Web Worker)"]
    NET["online/ — salons et coups via Supabase"]
    ACC["account/ — comptes, XP, succès"]
    ENG["engine/ — moteur de règles pur et déterministe"]
    DATA[("design/tiles/*/tuiles.json<br>description des tuiles")]

    UI --> AI
    UI --> NET
    UI --> ACC
    UI --> ENG
    AI --> ENG
    NET --> ENG
    ENG --> DATA
```

**Le moteur** (`src/engine/`) est une fonction pure : `apply(état, action) → nouvel état`.
- **Déterministe** : la pioche est mélangée à partir d'une graine. La même graine et la même suite d'actions donnent toujours la même partie. C'est ce qui rend possibles la sauvegarde, les tests, le rejeu et le jeu en ligne.
- **Coups légaux** : le moteur fournit les placements et les zones possibles ; l'interface et l'IA s'en servent toutes les deux, sans dupliquer de règle.
- **Zones** : chaque bord de tuile est découpé en 3 segments (12 par tuile), ce qui sépare les prés de part et d'autre d'une route. Les zones sont fusionnées d'une tuile à l'autre avec un **union-find**, qui suit les tuiles, les blasons, les bords ouverts et les pions de chaque zone.
- **Données** : les tuiles ne sont pas codées en dur. Chaque extension est un fichier `tuiles.json` (bords, zones, nombre d'exemplaires) que le moteur charge tel quel.

## Points techniques

<details>
<summary><b>IA difficile : Monte-Carlo avec élimination successive</b></summary>

- L'IA moyenne note chaque coup avec une heuristique : points immédiats, valeur probable des zones ouvertes, pions restants.
- L'IA difficile garde les 10 meilleurs coups selon cette heuristique, puis simule la suite de la partie pour chacun, sur quelques tours, avec des pioches remélangées.
- Tous les coups sont évalués sur **les mêmes tirages** (*common random numbers*). La comparaison devient bien plus fiable à budget égal, et les moins bons coups sont éliminés au fil des tours.
- Elle réfléchit environ 0,9 s, dans un **Web Worker** pour ne pas figer l'interface.
- Elle ne triche pas : elle connaît le contenu restant de la pioche, jamais son ordre.
- Les niveaux se règlent avec un tournoi IA contre IA en ligne de commande :
  ```bash
  npm run tournoi -- medium hard 16 400
  ```
</details>

<details>
<summary><b>Multijoueur en ligne sans serveur de jeu</b></summary>

- Supabase (Postgres) ne stocke que la **suite des coups** d'un salon. Chaque navigateur rejoue cette suite avec le moteur déterministe et obtient le même état.
- Un coup hors tour ou illégal est écarté de la même façon par tous les navigateurs : pas besoin d'arbitre.
- Toutes les écritures passent par des fonctions Postgres (`create_room`, `join_room`, `play_moves`…) qui vérifient un secret propre à chaque joueur. Les secrets sont dans une table illisible depuis le navigateur.
- Reconnexion : à la moindre coupure ou au moindre trou dans la numérotation, le client relit tous les coups.
- Le client Supabase n'est chargé qu'à la première partie en ligne, pour garder le jeu solo léger.
</details>

<details>
<summary><b>Rendu 3D</b></summary>

- `three` et `@react-three/fiber`, chargés à la demande : la vue 2D ne paie pas le poids de la 3D.
- Plateau, pioche et piste de score en 3D. Les pions sont extrudés à partir de leur silhouette. Les textures (tuiles, marchandises) sont générées sur un canvas.
- Caméra en orbite (souris, clavier, deux doigts) et boussole.
- Les sons sont synchronisés avec la fin de chaque animation.
</details>

<details>
<summary><b>Chaîne de production des illustrations</b></summary>

- **Tuiles en SVG** : un générateur Python (`design/tiles/generateur.py`) dessine chaque tuile à partir de sa description et écrit le `tuiles.json` du moteur. Une seule source fait le dessin et les règles.
- **Tuiles illustrées** : `scripts/tuiles-png.py` prépare les illustrations en WebP. Il mesure où chaque route et chaque rivière sort de la tuile, puis **déforme localement l'image** (maillage, `Image.MESH`) pour que la sortie tombe exactement au milieu du bord. Les routes se raccordent donc d'une tuile à l'autre, à 0,5 % près.
- **Emplacements des pions** : ils sont calculés automatiquement dans chaque pré, à partir des pixels d'herbe de l'illustration. Un éditeur intégré (`?ancres`) permet de les corriger à la main, et un plugin Vite enregistre les corrections dans le dépôt.
</details>

<details>
<summary><b>Tests</b></summary>

Vitest couvre :
- le moteur : placements, fusions de zones, chaque règle de score, égalités, prés ;
- chaque extension ;
- les exemples chiffrés de la règle ;
- des parties complètes IA contre IA, pour vérifier qu'aucune ne plante et que la somme des points par catégorie égale le score total ;
- la synchronisation réseau ;
- le calcul de l'XP.

```bash
npm test
```
</details>

## Lancer le projet

Prérequis : Node.js 18 ou plus.

```bash
npm install
```

```bash
npm run dev
```

Le site vitrine s'ouvre sur <http://127.0.0.1:5173> et le jeu sur <http://127.0.0.1:5173/jouer/>. Tout le jeu solo et sur le même écran fonctionne sans configuration.

**Jeu en ligne et comptes (facultatif)** : ils ont besoin d'un projet Supabase. Copiez `.env.example` en `.env` et remplissez-le :

```bash
cp .env.example .env
```

**Déploiement** : un seul projet Vercel sert les deux domaines. [`vercel.json`](vercel.json) sert le jeu à la racine de `app.aiguesmortes.fr` et redirige `aiguesmortes.fr/jouer/` vers ce sous-domaine. Les boutons « Jouer » du site vitrine suivent la variable `VITE_APP_URL` (`/jouer/` par défaut, `https://app.aiguesmortes.fr/` en production). Sur les autres adresses (aperçus Vercel, local), le jeu reste sous `/jouer/`.

**Autres commandes**

| Commande | Rôle |
|---|---|
| `npm test` | Lance tous les tests |
| `npm run typecheck` | Vérifie les types TypeScript |
| `npm run build` | Vérifie les types et construit la version de production dans `dist/` |
| `npm run tournoi -- medium hard 16 400` | Fait s'affronter deux niveaux d'IA (niveaux, nombre de parties, temps de réflexion en ms) |
| `python3 scripts/tuiles-png.py` | Prépare les tuiles illustrées pour le jeu (Python 3 et Pillow) |
| `npx vite-node scripts/plateau-vitrine.ts -- 5 34` | Rejoue une partie IA et réécrit le plateau du site vitrine (graine, nombre de tours) |

## Structure du dépôt

```
src/
  engine/     Moteur de règles pur : tuiles, plateau, zones (union-find), partie, hasard à graine
  ai/         IA (heuristique, Monte-Carlo) et Web Worker
  online/     Salons, synchronisation des coups, présence (Supabase)
  account/    Comptes, historique, XP et succès
  vitrine/    Site vitrine (page d'accueil) : plateau qui se construit au défilement, GSAP
  ui/         Interface React : plateau 2D, menus, règle, sons
    three/    Table 3D : plateau, pioche, piste de score, pions
design/
  tiles/      Une extension par dossier : tuiles.json, SVG, illustrations
scripts/      Préparation des illustrations, tournoi d'IA
SPEC.md       Spécification fonctionnelle et technique
DESIGN.md     Direction artistique : couleurs, typographie, style des tuiles
```

## Licence

Le code est sous [licence MIT](LICENSE). Les illustrations du jeu (images des tuiles et des marchandises) restent sous tous droits réservés : voir [design/LICENSE.md](design/LICENSE.md).

---

<sub>Aigues-Mortes est un projet personnel. Son nom, son univers et ses illustrations sont originaux ; seules les mécaniques de jeu s'inspirent des jeux de pose de tuiles classiques. Il n'est affilié à aucun éditeur.<br>Développé avec l'aide de <a href="https://claude.com/claude-code">Claude Code</a> comme assistant de programmation.</sub>

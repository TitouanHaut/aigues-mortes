# SPEC.md — Aigues-Mortes, jeu web de pose de tuiles

> Spécification écrite avant la première ligne de code, puis tenue à jour à chaque étape (voir la section 10). Les points marqués ❓ sont encore ouverts.

## 1. Vision

Un jeu web original de pose de tuiles dans un univers médiéval, avec les mêmes mécaniques qu'un classique du genre : on pose des tuiles pour construire routes, cités, abbayes et prés, puis on y place des pions pour marquer des points.

Le jeu a **son propre nom, ses propres illustrations et sa propre identité visuelle**. Les mécaniques suivent le livret du jeu d'origine (jeu de base + paysans), qui sert de référence de règles, pas de modèle visuel.

## 2. Décisions prises

| Sujet | Décision |
|---|---|
| Premier mode | Solo contre IA, tout dans le navigateur, sans serveur |
| Joueurs | 1 humain + 1 à 5 IA (2 à 6 joueurs), niveau choisi pour chaque IA |
| Règles v1 | Jeu de base complet : routes, villes, abbayes, prés (paysans) |
| Univers | Médiéval, original |
| Stack | TypeScript + React + Vite |
| Rendu du plateau | SVG en 2D, Three.js en 3D (vue par défaut) |
| Illustrations | Tuiles dessinées en code à partir de leur description, style « Pierre et pré » (voir DESIGN.md) |
| IA | 3 niveaux : facile, moyen, difficile |
| Écrans | Ordinateur d'abord (souris + clavier) |
| Sauvegarde | Reprise de la partie en cours (navigateur, sans compte) |
| En ligne | Entre amis, via Supabase : chaque navigateur rejoue les coups avec le même moteur (voir 7 bis) |

## 3. Nom du jeu

**Aigues-Mortes**, une cité fortifiée médiévale : enceinte intacte, tours, portes.

À vérifier avant de s'engager : aucun jeu existant ne porte déjà ce nom (BoardGameGeek, stores), et le nom de domaine est libre.

L'univers reste centré sur les remparts, les tours et la campagne autour, sans décor régional particulier.

La transcription du livret d'origine, son scan et les scans des tuiles d'origine sont gardés en local dans `origine/`, ignoré par git : ils ne doivent jamais être publiés. La règle en bref du jeu (`src/ui/Rules.tsx`) est rédigée avec nos propres mots.

## 4. Périmètre

### Dans la v1
- Nouvelle partie : choix du nombre d'IA (1 à 5), du niveau de chacune et des couleurs.
- Partie complète selon les règles, avec évaluation pendant la partie et évaluation finale.
- Aide au placement : emplacements valides surlignés, aperçu de la tuile, rotation.
- Score en direct, tuiles restantes, pions restants pour chaque joueur.
- Écran de fin avec le détail des points (routes, villes, abbayes, prés).
- Reprise automatique de la partie en cours.

### Plus tard
- Parties en ligne publiques (contre des inconnus) : il faudra un serveur qui garde la pioche secrète et valide les coups.
- Mobile et tactile.
- Historique, statistiques, revoir une partie coup par coup.
- Extensions de règles.
- Plusieurs humains sur le même écran.

## 5. Architecture

Trois couches séparées, pour que le moteur serve aussi au serveur en ligne et à l'IA :

```
src/
  engine/      Moteur de règles en TypeScript pur, sans React ni DOM
    tiles.ts     Définition des types de tuiles et de la pioche
    board.ts     Plateau, voisinage, validation du placement
    features.ts  Zones (routes, villes, prés, abbayes) et leurs fusions
    scoring.ts   Évaluation en cours de partie et finale
    game.ts      État de la partie, actions, déroulement du tour
    rng.ts       Hasard déterministe avec graine
  ai/          Joueurs IA (facile, moyen, difficile), utilisent seulement l'API du moteur
  ui/          React + SVG : plateau, tuile en main, panneau des joueurs, menus
  tiles-art/   Dessin SVG d'une tuile à partir de sa description (style « Pierre et pré »)
```

### Principes du moteur
- **Fonctions pures** : `appliquer(état, action) → nouvel état`. Aucun effet de bord.
- **Déterministe** : la pioche est mélangée à partir d'une graine. Même graine + même suite d'actions = même partie. Cela sert à la sauvegarde, aux tests, au rejeu et plus tard à la synchronisation en ligne.
- **Actions** : `poserTuile(x, y, rotation)`, `poserPion(zone)` ou `passer`. L'évaluation est automatique. Côté interface, quand un joueur humain pose une tuile sans aucun pion possible (réserve vide ou aucune zone libre), le tour passe tout seul : pas besoin de cliquer « Sans pion ».
- **Coups légaux** : le moteur fournit la liste des placements valides pour la tuile en main, et des zones où un pion peut être posé. L'interface et l'IA s'en servent toutes les deux.
- **Événements** : chaque action produit des événements (zone complétée, points marqués, pion rendu) que l'interface peut animer.

### Modèle d'une tuile
Chaque côté de la tuile est découpé en 3 segments (gauche, centre, droite), soit 12 segments au total. On a besoin de ce découpage pour séparer les prés de part et d'autre d'une route.

Une tuile est décrite par :
- ses **zones** : type (route, ville, pré, abbaye), les segments de bord qu'elle touche, et pour une ville la présence d'un blason ;
- pour chaque pré, les **villes de la tuile qui le touchent** (pour compter les paysans) ;
- le **point où l'on pose un pion** dans chaque zone (pour l'affichage) ;
- le **nombre d'exemplaires** dans la pioche, et la tuile de départ.

La composition de la pioche (72 tuiles, 24 types) est décrite dans [design/tiles/base/tuiles.json](design/tiles/base/tuiles.json) : nom, fichier SVG, nombre d'exemplaires, bords et zones de chaque type, avec les 12 segments numérotés en sens horaire (N 0–2, E 3–5, S 6–8, O 9–11). Les SVG sont produits par [design/tiles/generateur.py](design/tiles/generateur.py). `tiles.ts` reprendra ce fichier.

Nom des fichiers : une description en français, puis le code des bords dans l'ordre N, E, S, O (V = ville, R = route, P = pré). Exemple : `ville-angle-route-blason_VRRV.svg`.

État au 2026-11-19 : les 24 types sont générés, 72 exemplaires au total. La tuile de départ est l'un des 4 exemplaires de `ville-route-droite_VRPR` (champ `tuile_de_depart` dans le JSON). L'abbaye est une zone de type `abbaye` sans segment de bord. Les nombres d'exemplaires ont été vérifiés le 2026-11-19 sur le tableau de composition de référence.

### Zones et score
- Les zones sont fusionnées entre tuiles voisines avec une structure **union-find**.
- Pour chaque zone, on suit : les tuiles qu'elle contient, ses blasons, ses bords encore ouverts et les pions posés.
- Une zone est complète quand elle n'a plus aucun bord ouvert. Une abbaye est complète quand ses 8 voisines sont posées.
- Majorité : les joueurs ayant le plus de pions dans la zone marquent tous la totalité des points.

## 6. IA

| Niveau | Comportement |
|---|---|
| Facile | Choisit un coup valide au hasard, avec une légère préférence pour poser un pion. |
| Moyen | Évalue chaque coup : points immédiats, valeur potentielle des zones en cours, pions encore disponibles. Prend le meilleur. |
| Difficile | Recherche Monte-Carlo (MCTS) sur les prochains coups, en simulant les tuiles encore dans la pioche. Temps de réflexion limité (≈ 1 s). |

L'IA tourne dans un **Web Worker** pour ne pas bloquer l'interface. Elle ne voit que ce qu'un joueur voit : elle connaît le contenu restant de la pioche, mais pas son ordre.

## 7. Interface (ordinateur)

- **Plateau** : déplacement en glissant, zoom à la molette, bouton pour recentrer.
- **Tuile en main** : affichée dans un coin. Rotation avec `R` ou clic droit. Les emplacements où elle peut être posée sont surlignés, et un aperçu suit la souris.
- **Pose du pion** : après la pose de la tuile, les zones où l'on peut placer un pion s'affichent sur la tuile. Clic pour poser, ou bouton « Passer ».
- **Panneau des joueurs** : couleur, score, pions restants. Le joueur actif est mis en avant.
- **Tour des IA** : leurs coups sont joués avec une courte animation, à une vitesse réglable.
- **Fin de partie** : classement et détail des points par type de zone.
- **Son** : bruits de table synthétisés dans le navigateur (Web Audio, aucun fichier) : « clac » de la tuile posée, frottement quand elle quitte la main, cliquetis à la rotation, « toc » du pion sur sa tuile et dans la réserve, cloche quand une zone rapporte (plus de notes pour plus de points), souffle et éclat doré quand la tuile 50 devient 100, fanfare à la fin. En 3D, chaque bruit sonne à l'arrivée de l'animation. Bouton haut-parleur dans le panneau et la barre réduite, touche `M` ; le choix est retenu.

Direction artistique : on part de [DESIGN.md](DESIGN.md) (pierre, prés, blasons, Cinzel/Alegreya), adaptée à un écran de jeu. Les tuiles suivent le style **« Pierre et pré »** décrit dans DESIGN.md : aplats aux couleurs vives, volumes et ombres en aplat, arbres et fleurs en décor, détails assez gros pour rester lisibles à petite taille.

## 7 bis. En ligne, entre amis

- **Supabase** (projet « aigues-mortes », Irlande, offre gratuite). Adresse et clé publique dans `.env` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_KEY`). Le client n'est chargé qu'à la première partie en ligne.
- **Tables** : `rooms` (code à 6 caractères, graine, extensions, statut), `room_seats` (places : hôte, ami, IA ; nom, couleur, prise ou non), `moves` (suite des coups numérotés), `room_secrets` (illisible depuis le navigateur). Lecture libre pour qui connaît le code ; toute écriture passe par des fonctions (`create_room`, `join_room`, `start_room`, `play_moves`) qui vérifient le secret du joueur.
- **Secret** : chaque navigateur tire un identifiant au hasard (localStorage) qui prouve ses places. Pas de compte.
- **Déroulé** : l'hôte crée le salon (places « Un ami » ou IA), envoie le lien `?salon=CODE` ou le code ; chaque ami choisit son nom ; l'hôte lance quand toutes les places sont prises.
- **Partie** : chacun rejoue la suite des coups avec le moteur. Un coup hors de son tour, ou illégal, est écarté par tous les navigateurs de la même façon. Nos coups partent ensemble à la fin du tour (tuile + pion), donc « Reprendre la tuile » marche comme hors ligne. L'hôte fait jouer les IA ; s'il quitte la partie, elles attendent son retour. Les coups des autres arrivent un par un, avec les mêmes animations que ceux des IA.
- **Coupures** : à la reconnexion, ou en cas de trou dans la numérotation, on relit tous les coups. Présence de chaque joueur (point vert, « absent »). On revient à un salon par son lien, ou depuis l'accueil.
- **C'est à vous** : quand notre tour arrive, une clochette sonne, et le titre de l'onglet clignote (« À vous ! ») tant qu'il est caché.
- **Relève par une IA** : l'hôte peut confier la place d'un ami absent à une IA moyenne (bouton pendant son tour, ou « relever » dans la liste des joueurs) ; `set_stand_in` l'inscrit dans `room_seats.stand_in` et `play_moves` laisse alors l'hôte jouer cette place, et elle seule. L'ami, à son retour, clique « Reprendre la main » (ou l'hôte la lui rend). Si l'hôte est absent, personne ne peut faire jouer les IA.
- **Revanche** : en fin de partie, « Revanche » appelle `rematch_room`, qui crée un salon avec les mêmes joueurs, places déjà prises (mêmes secrets), et le note dans `rooms.rematch` ; les autres voient « Rejoindre la revanche » et arrivent dans le même salon. L'hôte la lance.
- **Limite connue** : la graine est lisible, un joueur bricoleur pourrait deviner les prochaines tuiles. Acceptable entre amis.

## 7 quater. Au doigt (téléphone, tablette)

- Un doigt glisse le plateau, deux doigts zooment (et en 3D tournent le plateau et le déplacent) ; un toucher pose la tuile sur une case. Pas de survol au doigt.
- Petits écrans : panneau en bas (42 % de la hauteur), sans le journal des points ; piste de score fermée au départ ; boutons d'au moins 40 px sur écran tactile.

## 7 ter. Comptes, XP et succès

- **Facultatifs** : on joue sans compte ; se connecter (e-mail + mot de passe, Supabase Auth) ajoute l'historique, l'XP et les succès. Bouton en haut à droite de l'accueil ; « Mot de passe oublié » par lien e-mail.
- **Tables** : `profiles` (nom, créé avec le compte), `game_results` (une ligne par partie terminée : joueurs, scores, rang, statistiques, XP, succès débloqués ; une même partie ne compte qu'une fois), `achievements` (succès obtenus). Chacun ne lit et n'écrit que ses lignes. L'XP totale est la somme de l'historique.
- **Toutes les parties comptent** pour le joueur connecté : contre l'IA, sur le même écran (pour la première place humaine), en ligne (pour sa place).
- **XP d'une partie** : 25 + score (au plus 200) ; victoire +40, +20 par adversaire au-delà du premier ; 2e sur 3 joueurs ou plus +15 ; IA battue moyenne +20, difficile +50 ; en ligne +15 ; chaque succès débloqué +50.
- **Niveaux** : 100 XP pour passer au niveau 2, puis 50 de plus à chaque niveau (150, 200…).
- **Succès** : Première pierre, Première victoire, Habitué (10 parties), Pilier de la cité (50), Conquérant (10 victoires), Centenaire (100 points), Bâtisseur (ville de 8 tuiles), Grand chemin (route de 6 tuiles), Recueillement (3 abbayes), Seigneur des prés (20 points de prés), Sans appel (30 points d'avance), Stratège (IA difficile battue), Entre amis (partie en ligne), Au fil de l'eau (rivière), Jardinier (terminer un jardin), Grande tablée (5 joueurs ou plus).
- **Écran de fin** : XP gagnée, barre de niveau, succès débloqués ; sans compte, une invitation à se connecter.
- **Profil** : nom (modifiable), niveau, totaux, succès obtenus ou à obtenir, dernières parties.
- **Limite connue** : les résultats sont calculés par le navigateur, un bricoleur pourrait les truquer. Sans enjeu entre amis.

## 8. Sauvegarde

La graine et la liste des actions de la partie en cours sont enregistrées dans `localStorage` après chaque coup. À la réouverture, on rejoue les actions pour retrouver l'état. Si la sauvegarde est absente ou illisible, on propose une nouvelle partie.

## 9. Tests

- Tests unitaires du moteur (Vitest) : placements valides et invalides, fusions de zones, chaque règle de score, égalités, évaluation finale, prés.
- Les exemples chiffrés du livret deviennent des cas de test (route de 3 tuiles = 3 points, ville de 8 points, abbaye de 9 points, pré de 9/12/6 points…).
- Parties complètes IA contre IA : vérifier qu'aucune ne plante et que les scores restent cohérents.

## 10. Étapes

1. **Moteur** : tuiles, plateau, placement, zones, score, avec ses tests. Pas d'interface. ✅ Fait le 2026-11-19 dans `src/engine/` (18 tests Vitest : `npm test`).
2. **Plateau jouable** : rendu SVG, pose de tuiles et de pions, partie à plusieurs humains sur le même écran pour tester. ✅ Fait le 2026-11-20 dans `src/ui/` (`npm run dev`). Sauvegarde locale incluse ; page de contrôle des emplacements de pions : `?ancres`.
3. **IA** : facile et moyen, puis difficile dans un Web Worker. ✅ Fait le 2026-11-20 dans `src/ai/`. Chaque place se choisit dans « Nouvelle partie » (humain ou IA facile / moyenne / difficile), vitesse des IA réglable. Le niveau difficile compare les 10 meilleurs tours de l'heuristique en simulant environ un tour de table (mêmes tirages pour tous les candidats), ≈ 0,9 s par coup. Réglage : `npm run tournoi -- medium hard 16 400` (le 2026-11-20 : moyenne 6 victoires, difficile 10, +10 points par partie ; moyenne contre facile : 6–0).
4. **Habillage** : écran d'accueil, nouvelle partie, fin de partie, sauvegarde, illustrations des tuiles. ✅ Fait le 2026-11-20 : accueil (reprise de la partie avec miniature du plateau, petite cité en illustration), « Comment jouer » (règle en bref), choix des couleurs, zoom et recentrage (bouton ou `C`), écran de fin avec rangs et « Rejouer », icône d'onglet. Vérifié en clair, en sombre et sur mobile.
- **Extension « le Rhône »** ✅ ajoutée le 2026-11-20 (case à cocher dans « Nouvelle partie »). 12 tuiles, 10 types, même composition que la rivière d'origine (bords, routes, villes, abbayes, vérifiée sur les images de référence le 2026-11-20) mais redessinées dans notre style par `design/tiles/generateur.py`, dans `design/tiles/riviere/` : source avec route courbe (départ), lac avec abbaye (fin), 2 droites, 2 courbes, pont, ville et pont, deux villes, ville en angle, abbaye et pont, route courbe et rivière courbe. Nouveau bord `A` (eau) et zone `riviere`, qui sépare les prés, ne rapporte rien et ne reçoit pas de pion. La source remplace la tuile de départ ; les tuiles de rivière sont posées d'abord, chacune dans le prolongement de la précédente, le lac en dernier, puis le jeu de base (tuile de départ comprise) ; la rivière ne tourne jamais deux fois de suite du même côté.
- **Extension « le prieur et ses jardins »** ✅ ajoutée le 2026-11-23 (case à cocher dans « Nouvelle partie », aussi en ligne). Chaque joueur reçoit un prieur en plus de ses 7 pions. 8 tuiles du jeu de base sont remplacées par la même tuile avec un jardin, comme dans la boîte d'origine récente (vérifié sur les images de référence le 2026-11-23) : un exemplaire de ville sur un côté, deux villes opposées, deux villes voisines, ville en angle avec blason, ville en angle, ville sur 3 côtés, route droite, route courbe (`design/tiles/abbe/`, produites par `python3 design/tiles/generateur.py abbe` ; 72 tuiles en tout). Avec la rivière, une des deux rivières courbes a aussi un jardin (image de référence le 2026-11-23), posée avec les autres tuiles de rivière. Nouvelle zone `jardin`, sans bord : seul le prieur y va. Le prieur va dans une abbaye ou un jardin de la tuile posée (au lieu d'un pion). Un jardin se compte comme une abbaye (9 entouré, sinon 1 + 1 par tuile autour). Action `recall` : au lieu d'un pion, le joueur reprend son prieur, qui rapporte aussitôt 1 + 1 par tuile autour (`ScoreEvent.recall`). Interface : cercles en pointillés pour le prieur (choix au clic, voir plus bas), bouton « Rappeler le prieur (+N points) » dans le panneau, et la même étiquette au-dessus du prieur sur le plateau (2D et 3D, visible panneau replié), prieur dans la réserve (2D : icône, 3D : debout à gauche du plateau de bois), colonne Jardins dans le classement. Les IA savent le poser et le rappeler. Succès « Jardinier » (terminer un jardin).
- **Extension « tavernes et collégiales »** ✅ ajoutée le 2026-11-23 (case à cocher, aussi en ligne), d'après la notice et les images de tuiles de référence. 18 tuiles en 16 types (`design/tiles/auberges/`, `python3 design/tiles/generateur.py tavernes`), mélangées au jeu de base : 6 routes avec taverne au bord d'un lac (route courbe, route droite, carrefour sans village où la taverne compte pour les routes ouest et est seulement, ville sur un côté et route courbe, ville en angle avec blason et route courbe, ville en angle et route de la porte au sud), 2 collégiales, abbaye coupant une route en deux, deux routes courbes, ville en angle et route de la porte vers l'est, ville à l'ouest en pointe jusqu'au coin (deux prés), quatre villes autour d'un pré (×2 ; pré sans bord), deux villes opposées avec village (les petites routes vers les portes ne servent qu'à séparer le pré), ville sur un côté et route de la porte, ville en angle avec blason et ville au sud, ville traversante avec blason et routes jusqu'aux portes. Zones : `auberge` sur une route, `cathedrale` sur une ville. Score : route avec taverne 2 par tuile terminée, 0 inachevée ; ville avec collégiale 3 par tuile et par blason terminée, 0 inachevée. Grand pion : un par joueur, se pose comme un pion (pas dans un jardin), compte pour deux dans les majorités (`big`). Avec le prieur, la route droite avec taverne et une des deux tuiles à quatre villes ont un jardin (10 jardins avec le jeu de base). Interface : quand plusieurs figures peuvent aller sur un emplacement, un clic sur son cercle ouvre un petit menu avec leurs noms (Pion, Grand pion, Prieur) ; sinon la figure se pose directement. Grand pion plus grand d'un tiers, à gauche de la réserve en 3D.
- **Extension « sel et négoce »** ✅ ajoutée le 2026-11-26 (case à cocher, aussi en ligne : `create_room` accepte `marchands`), d'après la notice et les images de tuiles de référence (gardées dans `origine/tuiles-reference/marchands/`). 24 tuiles en 23 types (`design/tiles/marchands/`, `python3 design/tiles/generateur.py marchands`) : 9 vins, 6 blés, 5 tissus et 4 tuiles sans marchandise. Sans marchandise : ville et route vers l'est, pont (deux routes qui se croisent sans se couper, 4 prés), ville, pont et chemin de la chaumière (3 prés), abbaye au bout de trois routes. Les villes à marchandise portent un médaillon (grappe, gerbe, rouleau d'étoffe), zone `marchandise` : `vin` | `ble` | `tissu`. Règles : qui termine une ville prend un jeton par symbole, même sans chevalier (`Player.goods`, `state.trades`) ; en fin de partie, 10 points par sorte à qui en a le plus, égalités comprises (`breakdown.marchandise`, événement `good`). Bâtisseur (`builder`) : sur une route ou une ville de la tuile posée où le joueur a déjà un meeple ; une tuile qui prolonge sa zone donne un tour en plus (`state.bonus`, jamais deux d'affilée) ; ne compte pas pour la majorité, rentre quand sa zone est comptée. Cochon (`pig`) : dans un pré où le joueur a un paysan, y reste ; 4 points par ville terminée au lieu de 3 pour son propriétaire s'il contrôle le pré. Interface : figures dessinées (bâtisseur à chapeau, cochon de profil, toujours debout) en 2D, en 3D et dans les curseurs ; à gauche de la réserve en 3D, les figures à part se rangent côte à côte ; jetons sous le nom de chaque joueur et, en 3D, en petites cartes devant sa réserve (une rangée en éventail par sorte, la carte gagnée tombe sur sa rangée) ; panneau masqué en 2D, la barre réduite donne sous chaque score les meeples, les figures à part et les jetons, et en 2D comme en 3D « +1 » pour le tour en plus ; « Tour en plus grâce au bâtisseur » ; colonne Marchandises au classement ; onglet de règle avec 3 exemples. L'IA sait poser bâtisseur et cochon et estime la valeur des jetons.
- **Extension « les ornithoptères »** ✅ ajoutée le 2026-11-26 (case à cocher, aussi en ligne : `create_room` accepte `ornithopteres`), d'après la notice et les images de référence. 8 tuiles en 8 types (`design/tiles/ornithopteres/`, `python3 design/tiles/generateur.py ornithopteres`), chacune avec une machine volante dessinée à notre façon (poutre de bois, ailes de toile, grande flèche orange) : 5 vers l'ouest, 3 en diagonale nord-ouest ; données `ornithoptere: { centre, direction }` dans `tuiles.json`, la direction tourne avec la tuile (`flightDirection`). Règles : au lieu d'un pion, action `fly` (seulement un meeple ordinaire) ; le dé (faces 1, 1, 2, 2, 3, 3, `FLIGHT_DIE`) est tiré de la graine et du tour (`flightRoll`, le même pour tous en ligne) ; phase `vol` puis action `land` dans une route, une ville ou une abbaye non terminée de la tuile visée, même occupée (`landingZones`), jamais un pré ni un jardin ; sans tuile ou sans zone possible, le meeple reste en réserve et le tour s'arrête (`landed: null`). Une tuile peut porter plusieurs meeples : `PlacedTile.flyers` (et `meeplesOn`), `FeatureMeeple.flyer` = zone ; historique `state.flights`. Rappeler le prieur laisse un meeple arrivé en vol dans l'abbaye. IA : valeur moyenne sur les trois résultats du dé, puis meilleur atterrissage (`chooseLanding`) ; `determinize` change la graine pour ne pas connaître le dé. Interface : rond sur la machine (ou bouton « Faire voler un meeple »), dé qui roule (3D : vrai dé lancé depuis la place du joueur, avec son bruit ; 2D : dé vu du dessus), meeple debout sur la machine, case visée entourée, emplacements d'atterrissage à côté des meeples déjà là, vol plané en 3D, « Raté ! » quand il n'y a rien où se poser ; meeples arrivés en vol côte à côte dans une même zone ; onglet de règle avec 2 exemples ; les paysans évitent la machine (`nonFieldAnchors`).
- **Règle en onglets, avec exemples** ✅ le 2026-11-23 : « Comment jouer » a un onglet par règle (jeu de base, Rhône, prieur, tavernes et collégiales), ouvert aussi par « Règle et exemples » à côté de chaque extension dans « Nouvelle partie ». Les exemples (`src/ui/examples.ts`) sont de petites parties jouées par le moteur avec des tuiles imposées, dessinées en mini-plateau ; les points annoncés sont calculés, et `examples.test.ts` les fige.
- **Intermède de fin de partie** ✅ le 2026-11-23 : quand la dernière tuile est jouée, un bandeau « Fin de la partie » (créneaux, meeples des joueurs qui sautillent, appel de cor `playEndHorn`) s'affiche 3 s avant le décompte (`src/ui/EndBanner.tsx`, `ENDING_MS`). Pendant ce temps, les scores, la piste et la liste des points n'incluent pas encore le décompte ; ensuite, décompte pas à pas en 3D, ou points de fin puis classement en 2D.
- **3D, étape 1 : la pioche** ✅ le 2026-11-20. Three.js + React Three Fiber (`src/ui/three/`), chargés à part (≈ 220 Ko compressés) seulement pendant une partie. Pile de tuiles face cachée (dos vert avec frise de créneaux) dont la hauteur suit la pioche ; la tuile piochée se soulève, se retourne et se pose à côté ; clic ou `R` pour la tourner. Sans WebGL, ou si la 3D plante, retour à l'image 2D ; « réduire les animations » coupe l'animation. 
- **3D, étape 2 : la piste de score** ✅ le 2026-11-20 (`src/ui/three/ScoreTrack3D.tsx`). Notre propre piste : un chemin de 50 parcelles de terre (0 à 49) qui serpente en 5 rangées de 10 sur un socle de pré, séparées par des remparts crénelés avec une tour à toit rouge à chaque bout (le chemin passe par le bout laissé libre). L'idée du chemin en serpentin vient du plateau de score d'origine, mais pas son illustration. Chaque joueur a un pion en volume (le dessin du meeple extrudé, `meeple.ts`) qui avance case par case en sautillant quand il marque ; au-delà de 49 il saute jusqu'au 0 et pose un jeton doré sous lui par tour de piste. Posée en bas à droite du plateau, repliable (« Masquer la piste », choix retenu).
- **Poser un meeple sur une tuile chargée** ✅ le 2026-11-23 (2D et 3D). Chaque emplacement est un rond plus grand avec la silhouette du rôle (debout, paysan couché, prieur) et, si plusieurs figures peuvent y aller, leur nombre en pastille. Au survol, la zone s'éclaire : teinte légère sur ses tuiles et un anneau de la couleur du joueur sur chacun de ses morceaux (`FeatureInfo.nodes`). Au doigt, un premier toucher choisit l'emplacement (zone éclairée et bulle), un second pose (ou ouvre le menu des figures). La bulle d'information se met dans un coin du plateau, à l'opposé de la tuile, pour ne jamais la couvrir (`besideTile`) ; sur un meeple déjà posé elle n'apparaît qu'après 350 ms de survol (`useDelayed`). Curseurs dessinés (`src/ui/cursors.ts`, `--cur-*` dans styles.css) : flèche brun et crème, flèche dorée sur ce qui se clique, croix pour déplacer le plateau, meeple de la couleur du joueur sur un emplacement.
- **3D, étape 3 : le plateau** ✅ le 2026-11-20 (`src/ui/three/Board3D.tsx`). Bouton « 3D » / « 2D » en bas à gauche du plateau (choix retenu ; 3D par défaut depuis le 2026-11-23, 2D sans WebGL). Mêmes gestes et mêmes props que le plateau 2D : tuiles en relief, pions extrudés (paysans couchés), emplacements en pointillés, tuile fantôme au survol, boutons ↻ ✓ ✕, bulle d'information au survol, points marqués, contour de la dernière tuile. Caméra inclinée : glisser, molette, + / −, Recentrer et `C` ; rotation autour du plateau avec Maj + glisser, clic molette + glisser, `Q` / `E` (45°) ou les boutons ⟲ ⟳, et une boussole « N » pour remettre le nord en haut.
- **3D, étape 4 : la table** ✅ le 2026-11-20. En 3D, une seule scène comme une vraie partie : une table en bois avec le plateau au centre, la piste de score à gauche (demi-échelle, mêmes pions) et la pioche à droite, la tuile piochée posée devant elle (cliquer dessus pour la tourner). La tuile quitte la main quand on la place sur le plateau. Quand le plateau grandit, la pioche et la piste glissent vers l'extérieur, et la vue se recadre toute seule tant qu'on ne l'a ni déplacée ni zoomée (« Recentrer » ou `C` remettent ce suivi). Les joueurs sont assis autour de la table, chacun avec sa réserve devant lui : un plateau de bois liseré à sa couleur, ses pions restants debout en rang (liseré plus épais pour le joueur dont c'est le tour). Le premier joueur humain est devant, face à la caméra ; les suivants dans l'ordre du tour en tournant vers sa gauche : à 2 l'adversaire est en face, à 4 un joueur de chaque côté. Un pion posé quitte la réserve de son joueur et vole jusqu'à sa tuile en décrivant un arc (il se couche en arrivant dans un pré). Quand sa zone est évaluée, il revient de la même façon à sa place dans la réserve, après un court instant ; s'il est rendu aussitôt posé (la tuile termine la zone), on le voit aller sur la tuile puis revenir. Une pastille au-dessus de la pioche donne le nombre de tuiles restantes (« vide » à la fin). Tours de piste : à côté de sa réserve, chaque joueur reçoit une tuile « 50 » à son premier tour de piste ; au deuxième on la soulève, elle se retourne en l'air et retombe sur « 100 » (face dorée, avec un éclat), et une nouvelle tuile tombe sur la table avec un petit rebond, au troisième une nouvelle « 50 » arrive, etc. Sur la table, elles remplacent les jetons dorés sous le pion (gardés sur la piste du plateau 2D). La tuile aussi : quand on choisit une case, elle quitte la main et vole en arc jusqu'à elle (puis d'une case à l'autre si l'on change d'avis, en pivotant toujours dans le sens horaire) ; les tuiles des IA volent de la main au plateau. Pas d'animation avec « réduire les animations ».
- **3D, décompte final** ✅ le 2026-11-20 (`src/ui/finale.ts`). En 3D, la fin de partie se joue pas à pas sur la table avant le classement : les routes, puis les villes, les abbayes et enfin les prés. À chaque étape la zone comptée s'éclaire à la couleur du gagnant, « +N » s'affiche, le pion avance sur la piste (tuiles 50 / 100 comprises) et les pions de la zone rentrent en vol dans leur réserve. Le panneau suit (« Décompte final 3 / 10 », la zone et les points, scores et réserves au fil des étapes) ; « Voir le classement » passe directement à la fin. Le moteur évalue tout d'un coup : `buildFinale` retrouve l'ordre et, pour chaque pion, l'étape où il rentre (testé sur des parties jouées au hasard). Pas de décompte animé en 2D ni avec « réduire les animations ». Le cadrage recule désormais assez loin (distance max. 90) pour qu'une grande table tienne entière, en vérifiant que chaque coin entre dans l'image. Dans le panneau, la tuile en main reste visible en image ; la piste du plateau 2D n'est affichée qu'en 2D.
- **Panneau masquable** ✅ le 2026-11-20. Bouton « » » en haut du panneau, ou touche `P` (choix retenu dans `aigues-mortes:panneau`). Masqué, le plateau prend toute la largeur et une barre compacte en haut à droite garde l'essentiel : à qui le tour (avec les points de suspension quand une IA réfléchit), la tuile en main (cliquer pour la tourner), les scores, le nombre de tuiles dans la pioche, et « « » pour rouvrir. En 3D, la vue se recadre sur la place gagnée tant qu'on ne l'a ni déplacée ni zoomée.
5. **En ligne entre amis** ✅ via Supabase (voir 7 bis). Plus tard : des parties publiques, avec un serveur qui fait autorité.

## 11. Questions ouvertes ❓

- Vérifier que le nom « Aigues-Mortes » est libre (jeux existants, nom de domaine).
- Niveau de détail final des tuiles (masquer les plus petits détails à faible zoom ?).
- Faut-il des règles optionnelles (par ex. ne pas révéler la tuile suivante, ou une variante d'évaluation) ?
- Hébergement de la v1 : site statique (Vercel, Netlify, GitHub Pages…) ?
- Plus tard, pour le jeu en ligne : quel serveur (Node + WebSocket, ou un service géré) ?

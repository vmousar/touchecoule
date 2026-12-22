# Architecture

Application web progressive (PWA) en JavaScript natif, sans étape de build : les fichiers sont servis tels quels par GitHub Pages.

```
index.html               page unique (écrans accueil / partie / menu)
manifest.webmanifest     installation sur l'écran d'accueil
sw.js                    service worker : hors ligne + mises à jour (à la racine pour couvrir tout le site)
firestore.rules          règles de sécurité Firestore (à copier dans la console Firebase)
assets/icons/            icônes de l'application
styles/                  feuilles de style, chargées dans cet ordre :
  base.css               variables, cartes, boutons, bandeau, grilles, calque flotte
  effects.css            missile, explosion, gerbe d'eau
  layout.css             menu, navires, accueil, distinction des grilles
  special-mode.css       armes spéciales
  end-screen.css         écran de fin
  theme-light.css        thème clair
  themes.css             thème sombre + fonctionnalités récentes
  graphics.css           eau animée, relief des navires, bannière, transitions
  placement.css          mise en place de la flotte
  responsive.css         rotation / paysage
src/
  main.js                contrôleur : connexion, accueil, parties à deux, partie contre l'IA, mise en place, armes
  game/                  logique pure, sans DOM ni réseau (testée avec Node)
    rules.js             grille, flotte, placement, résolution d'un tir
    weapons.js           mode spécial : armes, rechargement, tirs groupés, passage de la main
    ai.js                choix du tir de l'IA selon le niveau
    marks.js             marques des tirs sur une grille
    voice.js             lecture de coordonnées dictées (non utilisée)
    index.js             point d'entrée (réexporte tout)
  render/                dessin, sans règles de jeu
    board.js             cases, navires, zones sonar/torpille, miniatures
    effects.js           animations de tir et bulle de résultat
    ships.js             silhouettes SVG des navires
    medal.js             médaille de victoire
  ui/                    interface partagée
    dom.js               $(), écrans, toast
    settings.js          son, volume, thème
    pwa.js               service worker, bouton Installer
    icons.js             icônes SVG
  audio/sounds.js        bruitages synthétisés (Web Audio)
  data/nations.js        nations, couleurs et noms des navires
  firebase/
    config.js            configuration du projet Firebase
    client.js            initialisation + seul point d'import du SDK Firebase
tests/game.test.mjs      tests de la logique (node tests/game.test.mjs)
tests/rules.test.mjs     tests des règles Firestore (émulateur, commande en tête du fichier)
```

## Règles de dépendance
- `game/` n'importe rien d'autre que `game/`.
- `render/` et `audio/` ne connaissent pas Firebase ni l'état de la partie : on leur passe ce qu'il faut dessiner ou jouer.
- Seul `firebase/client.js` charge le SDK Firebase ; `main.js` passe par `firebase/load.js`, qui renvoie un remplaçant hors ligne si le SDK est introuvable (le solo marche alors sans réseau).
- `main.js` relie le tout.

## Règles Firestore
- Chaque champ écrit par l'app est listé dans `firestore.rules` avec son type et sa taille maximum : un champ inconnu est refusé. Ajouter un champ dans l'app demande donc de l'ajouter aux règles, puis de republier celles-ci avant la mise en ligne.
- `appCheckSiteKey` (`firebase/config.js`) : clé de site reCAPTCHA Enterprise pour App Check ; vide, App Check n'est pas chargé.

## Publier une nouvelle version
1. Remplacer `?v=N` par `?v=N+1` dans `index.html` et dans tous les `import` de `src/`.
2. Incrémenter `VERSION` dans `sw.js`.
3. `git push origin main main:gh-pages`.

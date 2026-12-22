# Architecture

Application web progressive (PWA) en JavaScript natif, sans étape de build : les fichiers sont servis tels quels par GitHub Pages.

```
index.html               page unique (écrans accueil / partie / menu)
manifest.webmanifest     installation sur l'écran d'accueil
sw.js                    service worker : hors ligne + mises à jour (à la racine pour couvrir tout le site)
firestore.rules          règles de sécurité Firestore (envoyées sur Firebase avec le serveur)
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
    elo.js               calcul des points et délais des parties classées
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
  online/                en ligne : partie classée, classement, amis (passe par context.js, rempli par main.js)
    context.js           Firebase + actions de partie prêtées par main.js, heure du serveur estimée
    profile.js           profil public (pseudo choisi, points, code ami), présence « en ligne »
    server.js            appels au serveur de jeu : play("fire", …)
    rating.js            points gagnés ou perdus, pour l'affichage
    matchmaking.js       recherche d'un adversaire, proposition de jouer contre l'IA
    clock.js             affichage du chrono, signes de vie, signalement d'un délai dépassé
    friends.js           demandes d'ami, défis, présence
    league.js            écran Classement et amis
  audio/sounds.js        bruitages synthétisés (Web Audio)
  data/nations.js        nations, couleurs et noms des navires
  firebase/
    config.js            configuration du projet Firebase
    client.js            initialisation + seul point d'import du SDK Firebase
functions/               serveur de jeu (Cloud Functions Firebase)
  index.js               fonctions `jeu` et `menage`, contrôle de ce que l'app envoie
  engine.js              arbitre : logique pure, sans Firebase
  store.js               lecture et enregistrement dans Firestore, appariement, points
  config.js              région, limites, version du protocole, App Check
  game/                  copie de src/game/ faite au déploiement (pas dans git)
scripts/                 mise en route du déploiement
.github/workflows/       tests et déploiement automatiques
tests/game.test.mjs      tests de la logique (npm test)
tests/rules.test.mjs     tests des règles Firestore (npm run test:rules)
tests/server.test.mjs    parties entières sur un Firebase local (npm run test:server)
```

## Qui décide quoi
Une partie à deux est arbitrée par le serveur. L'app demande (`play("fire", { id, x, y })`), le serveur vérifie et écrit le résultat, les deux apps le reçoivent par leurs écoutes Firestore. Aucun joueur ne peut modifier une partie, lire la flotte adverse, choisir le résultat d'un tir ou changer ses points.

- **Par le serveur** : créer, rejoindre, placer sa flotte, tirer, armes, abandon, délais, vainqueur, revanche, suppression, appariement, points.
- **Directement par l'app** (contrôlé par `firestore.rules`) : sauvegarde solo, pseudo, amis et défis, signes de vie, réactions.
- La partie contre l'IA reste entièrement sur l'appareil et marche hors ligne.

## Données Firestore des parties en ligne
- `games/{code}` partie, lisible par qui a le code : joueurs, étape, tour, armes, vainqueur. `srv: true` : arbitrée par le serveur. Classée : `ranked`, `elo` (points de chacun au début), `turnAt` (début du tour), `deadline` (passage du ménage), `reason` (`temps` ou `deconnexion`).
  - `priv/state` les deux flottes et les cases visées, lisible par le serveur seul ; `boards/{uid}` copie de sa propre flotte, lisible par l'adversaire à la fin ; `shots/{id}` tirs avec leur résultat ; `alive/{uid}` dernier signe de vie.
- `players/{uid}` profil public (pseudo, points, bilan, code ami) ; `players/{uid}/results/{partie}` parties déjà comptées ; `players/{uid}/friends/{ami}` liste d'amis (`sent`, `received`, `friends`, défi en cours).
- `codes/{code}` code ami vers joueur ; `presence/{uid}` dernier signe de vie (lisible par les amis) ; `queue/{uid}` recherche d'adversaire en cours.

## Anciennes versions de l'app
Jusqu'à la v48, les téléphones écrivaient eux-mêmes les parties (pas de champ `srv`).
- Deux anciennes apps peuvent encore jouer ensemble jusqu'à la date de `oldAppsAllowed()` dans `firestore.rules`. Les parties classées, elles, passent toujours par le serveur.
- Dès qu'une app à jour ouvre une ancienne partie, le serveur la reprend (`adopt`) avec ses positions et ses tirs. L'adversaire resté sur l'ancienne app voit une bulle lui demandant de la rouvrir : elle se met alors à jour.

## Règles de dépendance
- `game/` n'importe rien d'autre que `game/`.
- `render/` et `audio/` ne connaissent pas Firebase ni l'état de la partie : on leur passe ce qu'il faut dessiner ou jouer.
- Seul `firebase/client.js` charge le SDK Firebase ; `main.js` passe par `firebase/load.js`, qui renvoie un remplaçant hors ligne si le SDK est introuvable (le solo marche alors sans réseau).
- `main.js` relie le tout.

## Règles Firestore
- Chaque champ écrit par l'app est listé dans `firestore.rules` avec son type et sa taille maximum : un champ inconnu est refusé. Ajouter un champ écrit directement par l'app demande donc de l'ajouter aux règles. Les champs écrits par le serveur n'en ont pas besoin.
- `appCheckSiteKey` (`firebase/config.js`) : clé de site reCAPTCHA Enterprise pour App Check ; vide, App Check n'est pas chargé. Côté serveur : `ENFORCE_APP_CHECK` (`functions/config.js`).

## Publier une nouvelle version
1. Remplacer `?v=N` par `?v=N+1` dans `index.html` et dans tous les `import` de `src/`.
2. Incrémenter `VERSION` dans `sw.js`.
3. Pousser sur `main`. Si `functions/` ou les règles ont changé, attendre la fin du déploiement Firebase (voir [DEPLOIEMENT.md](DEPLOIEMENT.md)).
4. Publier le site : `git push origin main:gh-pages`.

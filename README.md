# ⚓ Touché coulé

Bataille navale **à deux joueurs en ligne**, chacun avec **son propre compte Gmail**, installable sur le téléphone (PWA), avec **bruitages** et **tir à la voix** (« B 7 », « J dix »…).

## Comment on joue

À l'ouverture, une partie rapide **contre l'ordi** démarre : ta flotte est placée au hasard (🎲 pour relancer, ou déplace tes navires à la main), tu valides et tu arrives sur la grille ennemie. Le bouton flottant ⚓ affiche ta flotte en calque, 🎤 sert à tirer à la voix, et le menu ☰ contient tes parties, le lien d'invitation et la connexion Google. Le niveau de l'ordi (facile, normal, difficile) se choisit dans 🏠 Accueil. Ça marche sans compte et hors ligne.

**À deux :**

1. Le joueur 1 se connecte avec Google et touche **Nouvelle partie**.
2. Il envoie le lien d'invitation (bouton **Partager**) au joueur 2, qui se connecte avec **son** compte Gmail.
3. Chacun place ses 5 navires (ou **Aléatoire**) puis touche **Je suis prêt**.
4. À ton tour, touche une case de la grille ennemie… ou appuie sur **🎤 Annoncer ma cible** et dis la case.
   Coche **Écoute automatique** pour que le micro s'ouvre tout seul à chaque tour.
5. Le premier qui coule toute la flotte adverse gagne. À la fin, les navires restants de l'adversaire sont révélés.

**Nations** : France, Russie, États-Unis, Royaume-Uni, Allemagne, Japon, Chine, Italie et Inde, chacune avec ses vrais navires (dessinés en SVG dans `ships.js`, noms dans `nations.js`). En solo, la France affronte la Russie par défaut ; à deux, chacun choisit sa nation au moment de placer sa flotte.

Flotte : porte-avions (5), croiseur (4), contre-torpilleur (3), sous-marin (3), torpilleur (2). Les navires ne peuvent pas se toucher. Quand tu touches, tu rejoues.

**Voix** : la dictée marche sur Chrome (Android, ordinateur) et Safari (iPhone). Pas sur Firefox. L'app annonce aussi à voix haute « touché », « coulé », « à l'eau » (désactivable).

## Mise en ligne (une seule fois, ~10 minutes)

### 1. Créer le projet Firebase (gratuit)
1. Va sur <https://console.firebase.google.com> → **Ajouter un projet** (Google Analytics inutile).
2. **Build → Authentication → Commencer → Google** → Activer → Enregistrer.
3. **Build → Firestore Database → Créer une base de données** → mode production → région `europe-west`.
4. Onglet **Règles** de Firestore : colle le contenu de [`firestore.rules`](firestore.rules) → **Publier**.
5. ⚙️ **Paramètres du projet → Vos applications → `</>` (Web)** → donne un nom → copie l'objet `firebaseConfig`
   dans [`firebase-config.js`](firebase-config.js) puis commit (ou envoie-la à Claude, qui la mettra en place).

### 2. GitHub Pages
Déjà actif : le site est publié depuis la branche `gh-pages` à l'adresse <https://vmousar.github.io/touchecoule/>.
Pour publier une modification, pousse-la sur `main` **et** sur `gh-pages` (`git push origin main main:gh-pages`),
ou choisis `main` comme source dans **Settings → Pages**.

### 3. Autoriser le domaine dans Firebase
**Authentication → Paramètres → Domaines autorisés → Ajouter** : `vmousar.github.io`.

C'est fini : ouvre l'adresse sur ton téléphone, puis **Ajouter à l'écran d'accueil** (Chrome : menu ⋮ → *Installer l'application* ; iPhone : Partager → *Sur l'écran d'accueil*).

## Comment ça marche

| Fichier | Rôle |
|---|---|
| `index.html`, `styles.css` | Interface |
| `app.js` | Connexion Google, parties en temps réel (Firestore), placement, tirs, voix |
| `game.js` | Règles du jeu et compréhension des cases dictées (sans dépendance, testé) |
| `sounds.js` | Bruitages générés avec Web Audio (tir, plouf, explosion, coulé, victoire…) |
| `manifest.webmanifest`, `sw.js`, `icons/` | Ce qui rend l'app installable et utilisable hors ligne |
| `firestore.rules` | Sécurité : chaque flotte n'est lisible que par son propriétaire |

Pour que personne ne puisse voir les navires de l'autre, chaque joueur garde sa flotte dans un document que lui seul peut lire. Quand tu tires, c'est l'appareil de ton adversaire qui vérifie la case et écrit « touché » ou « à l'eau ». Les deux joueurs doivent donc avoir l'app ouverte pendant la partie.

Tests de la logique : `node tests/game.test.mjs`

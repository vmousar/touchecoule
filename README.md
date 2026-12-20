# ⚓ Touché Coulé

Bataille navale **à deux joueurs en ligne**, chacun avec **son propre compte Gmail**, installable sur le téléphone (PWA), avec **bruitages** et **animations**.

## Comment on joue

À l'ouverture, une partie rapide **contre l'IA** démarre : ta flotte est placée au hasard (🎲 pour relancer, ou déplace tes navires à la main), tu valides et tu arrives sur la grille ennemie. Le bouton flottant ⚓ affiche ta flotte en calque, et le menu ☰ contient tes parties, le lien d'invitation et la connexion Google. Le niveau de l'IA (facile, normal, difficile) se choisit dans 🏠 Accueil. Ça marche sans compte et hors ligne. La partie contre l'IA est sauvegardée sur l'appareil (et dans ton compte si tu es connecté) : tu la reprends depuis ☰ → Mes parties.

**À deux :**

1. Le joueur 1 se connecte avec Google et touche **Nouvelle partie**.
2. Il envoie le lien d'invitation (bouton **Partager**) au joueur 2, qui se connecte avec **son** compte Gmail.
3. Chacun place ses 5 navires (ou **Aléatoire**) puis touche **Je suis prêt**.
4. À ton tour, touche une case de la grille ennemie. Pendant le tour adverse, ta flotte s'affiche toute seule (désactivable dans ⚙️).
5. Le premier qui coule toute la flotte adverse gagne. À la fin, les navires restants de l'adversaire sont révélés.

**Nations** : France, Russie, États-Unis, Royaume-Uni, Allemagne, Japon, Chine, Italie et Inde, chacune avec ses vrais navires (dessinés en SVG dans `ships.js`, noms dans `nations.js`). En solo, la France affronte la Russie par défaut ; à deux, chacun choisit sa nation au moment de placer sa flotte.

Flotte : porte-avions (5), croiseur (4), contre-torpilleur (3), sous-marin (3), torpilleur (2). Les navires ne peuvent pas se toucher. Quand tu touches, tu rejoues.

## Mise en ligne (une seule fois, ~10 minutes)

### 1. Créer le projet Firebase (gratuit)
1. Va sur <https://console.firebase.google.com> → **Ajouter un projet** (Google Analytics inutile).
2. **Build → Authentication → Commencer → Google** → Activer → Enregistrer.
3. **Build → Firestore Database → Créer une base de données** → mode production → région `europe-west`.
4. Onglet **Règles** de Firestore : colle le contenu de [`firestore.rules`](firestore.rules) → **Publier**.
5. ⚙️ **Paramètres du projet → Vos applications → `</>` (Web)** → donne un nom → copie l'objet `firebaseConfig`
   dans [`src/firebase/config.js`](src/firebase/config.js) puis commit (ou envoie-la à Claude, qui la mettra en place).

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
| `index.html`, `styles/` | Interface et feuilles de style |
| `src/main.js` | Contrôleur : connexion, parties en temps réel, partie contre l'IA, placement, armes |
| `src/game/` | Règles du jeu, armes spéciales et IA (sans dépendance, testé) |
| `src/render/` | Dessin des grilles, navires et animations |
| `src/ui/` | Outils d'interface, réglages, installation |
| `src/audio/` | Bruitages générés avec Web Audio |
| `src/firebase/` | Configuration et connexion Firebase |
| `manifest.webmanifest`, `sw.js`, `assets/icons/` | Ce qui rend l'app installable et utilisable hors ligne |
| `firestore.rules` | Sécurité : chaque flotte n'est lisible que par son propriétaire |

Pour que personne ne puisse voir les navires de l'autre, chaque joueur garde sa flotte dans un document que lui seul peut lire. Quand tu tires, c'est l'appareil de ton adversaire qui vérifie la case et écrit « touché » ou « à l'eau ». Ton adversaire doit donc avoir l'app ouverte (même sur l'accueil) pour que tes tirs soient traités.

Tests de la logique : `node tests/game.test.mjs`


## Organisation du code
Voir [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

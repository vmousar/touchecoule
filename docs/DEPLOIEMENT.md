# Déployer le serveur de jeu

Tout ce qui tourne sur Firebase est dans ce dépôt, avec son historique. **On modifie ici, jamais dans la console Firebase** : le prochain envoi écraserait la modification.

| Dans le dépôt | Sur Firebase |
|---|---|
| `functions/` | Cloud Functions `jeu` (toutes les actions d'une partie) et `menage` (toutes les 5 min) |
| `src/game/` | règles du jeu, copiées dans `functions/game/` au moment de l'envoi |
| `firestore.rules` | règles de la base Firestore |
| `.github/workflows/` | tests et envoi automatiques |
| `scripts/firebase-setup.sh` | autorisation donnée à GitHub, à lancer une fois |

## Au quotidien
1. Modifier `functions/` ou `firestore.rules` dans une pull request : les tests se lancent tout seuls.
2. Fusionner dans `main` : GitHub relance les tests, puis envoie sur Firebase. Suivi dans l'onglet **Actions**.

Pour relancer un envoi : **Actions → Déploiement Firebase → Run workflow**. Pour revenir en arrière : annuler le commit sur `main` (*Revert*).

**Ordre quand l'app et le serveur changent ensemble** : fusionner dans `main`, attendre que l'envoi soit vert, puis seulement publier le site (`gh-pages`). Si une ancienne app ne peut plus fonctionner avec le nouveau serveur, augmenter `API` dans `src/online/server.js` et `API`/`MIN_API` dans `functions/config.js` : elle affichera « Nouvelle version disponible ».

## Mise en route (une seule fois)
1. Passer le projet Firebase au forfait **Blaze** (obligatoire pour les Cloud Functions).
2. Dans **Paramètres → Utilisation et facturation → Détails et paramètres** : créer une **alerte de budget** et un **plafond de dépenses** (*spend cap*) pour Cloud Functions. L'alerte prévient seulement ; le plafond coupe le serveur de jeu. Firestore n'a pas de plafond.
3. Dans [Google Cloud Shell](https://shell.cloud.google.com), avec le compte propriétaire du projet :
   ```
   git clone https://github.com/vmousar/touchecoule && cd touchecoule && bash scripts/firebase-setup.sh
   ```
4. Sur GitHub, **Settings → Secrets and variables → Actions → Variables** : créer `FIREBASE_DEPLOY` = `oui`. C'est l'interrupteur : l'effacer arrête les envois automatiques.
5. **Actions → Déploiement Firebase → Run workflow**.

Aucun secret n'est à enregistrer dans GitHub : Google reconnaît directement les Actions de la branche `main` de ce dépôt (*Workload Identity Federation*). Si un jour il faut un vrai secret, le mettre dans **Secrets**, jamais dans un fichier.

## Sans GitHub Actions
Dans Cloud Shell, dans le dossier du dépôt : `npm run setup`, `npx firebase login --no-localhost`, puis `npm run deploy`.

## Tester sur un ordinateur
Node 24 et Java 21 : `npm run setup`, puis `npm test`, `npm run test:rules` et `npm run test:server`. Les deux derniers utilisent un Firebase local, sans toucher au vrai.

## À faire après le 1er mars 2027
Les règles refusent alors toute écriture des anciennes apps (jusqu'à la v48). On pourra supprimer de `firestore.rules` ce qui dépend de `oldAppsAllowed()`, et la fonction `adopt` de `functions/engine.js`.

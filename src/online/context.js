// Ce que le contrôleur (main.js) prête aux modules « en ligne » : Firebase, le joueur connecté
// et quelques actions de partie. Rempli une fois au démarrage par main.js (setContext).
export const ctx = {
  FB: null,            // fonctions et base Firebase (ou remplaçant hors ligne)
  me: () => null,      // joueur connecté (null ou invité si pas de compte)
  openGame: () => {},  // ouvre une partie à deux par son code
  joinGame: async () => false, // rejoint une partie en attente (transaction) ; true si réussi
  createGame: async () => null, // crée une partie à deux en attente ; renvoie son code
  quickSolo: () => {}, // lance une partie contre l'IA
  askPseudo: () => {}, // propose de se connecter
  needsNetwork: () => false,
};
export const setContext = (c) => Object.assign(ctx, c);

// Heure du serveur estimée (les délais des parties classées se comptent en heure serveur)
let offset = 0;
export const serverNow = () => Date.now() + offset;
/** Recale l'horloge à partir d'un horodatage serveur écrit entre t0 et t1 (heure locale). */
export function syncClock(ts, t0, t1 = Date.now()) {
  const ms = ts?.toMillis?.(); if (!ms) return;
  offset = ms - (t0 + t1) / 2;
}

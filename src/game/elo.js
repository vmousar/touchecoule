// Points de classement (Elo, K = 32) et délais des parties classées. Mêmes calculs que firestore.rules.
export const K = 32;
export const START_ELO = 1000;
/** Délais des parties classées, en secondes (les règles Firestore ajoutent 5 s de marge). */
export const LIMITS = { turn: 40, place: 90, gone: 60 };

/** Chance de gagner estimée contre l'adversaire. */
export const expectedScore = (mine, theirs) => 1 / (1 + 10 ** ((theirs - mine) / 400));
/** Points retirés au début d'une partie classée (défaite provisoire). */
export const lossPoints = (mine, theirs) => Math.round(K * expectedScore(mine, theirs));
/** Points rendus en cas de victoire (la défaite provisoire est annulée et on gagne le reste). */
export const winBack = () => K;
/** Points gagnés en cas de victoire, défaite comptée : ce qu'on affiche au joueur. */
export const gainPoints = (mine, theirs) => K - lossPoints(mine, theirs);

/** Écart de points accepté pour un adversaire, qui s'élargit avec l'attente (en secondes). */
export const matchWindow = (waited) => Math.min(1000, 150 + Math.floor(waited / 5) * 25);

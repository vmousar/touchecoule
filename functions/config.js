// Réglages du serveur de jeu. Rien de secret ici : le dépôt est public.

/** Paris, comme la base Firestore. Le client utilise la même région (src/firebase/config.js). */
export const REGION = "europe-west9";

/** Version du protocole entre l'app et le serveur. L'app envoie la sienne à chaque appel. */
export const API = 1;
/** Plus ancienne version encore acceptée. L'augmenter oblige les vieilles apps à se mettre à jour. */
export const MIN_API = 1;

/** Nombre maximum de machines : limite la facture si quelqu'un inonde le serveur de requêtes. */
export const MAX_INSTANCES = 5;

/** Mettre true après avoir activé App Check dans l'app (appCheckSiteKey) et vérifié les statistiques. */
export const ENFORCE_APP_CHECK = false;

/** Invitations en attente qu'un même joueur peut avoir en même temps. */
export const MAX_WAITING = 10;

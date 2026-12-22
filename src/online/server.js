// Serveur de jeu (Cloud Functions, dossier functions/) : seul moyen de modifier une partie à deux.
// L'app demande une action, le serveur vérifie les règles du jeu et écrit le résultat ; l'app le voit
// arriver par ses écoutes Firestore.
import { ctx } from "./context.js?v=49";

/** Version du protocole. À augmenter avec API (functions/config.js) quand les échanges changent. */
const API = 1;
const TEXT = {
  "functions/not-found": "serveur de jeu introuvable",
  "functions/unavailable": "serveur de jeu injoignable, réessaie",
  "functions/deadline-exceeded": "le serveur de jeu ne répond pas, réessaie",
  "functions/unauthenticated": "reconnecte-toi",
};

/**
 * Demande une action au serveur : create, join, place, fire, abandon, remove, claim, adopt, rematch, search, cancelSearch.
 * En cas de refus, l'erreur porte dans `message` un texte à montrer au joueur.
 */
export async function play(op, data = {}) {
  try { return await ctx.FB.callGame({ ...data, op, api: API }); }
  catch (e) {
    // les refus du serveur ont un message en français ; les pannes, un message technique
    const own = e.message && !/^(internal|not[-_ ]found|unavailable|deadline[-_ ]exceeded|unauthenticated)$/i.test(e.message);
    const message = own && e.code !== "functions/internal" ? e.message : TEXT[e.code] || "serveur de jeu injoignable, réessaie";
    throw Object.assign(new Error(message), { code: e.code });
  }
}

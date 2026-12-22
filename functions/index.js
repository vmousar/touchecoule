// Serveur de jeu de Touché Coulé : point d'entrée des Cloud Functions.
//   jeu     fonction appelée par l'app pour tout ce qui compte dans une partie à deux ({ op, ... })
//   menage  toutes les 5 minutes : termine les parties classées abandonnées, vide la file d'attente
// Une seule fonction pour toutes les actions : elle reste « chaude » plus longtemps, donc répond plus vite.
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/https";
import { onSchedule } from "firebase-functions/scheduler";
import { setGlobalOptions } from "firebase-functions";
import { ENFORCE_APP_CHECK, MAX_INSTANCES, MIN_API, REGION } from "./config.js";
import { GameError } from "./engine.js";
import { makeStore } from "./store.js";

setGlobalOptions({ region: REGION, maxInstances: MAX_INSTANCES, memory: "256MiB", timeoutSeconds: 30 });
initializeApp();
const store = makeStore(getFirestore());

// ---------- Contrôle de ce que l'app envoie ----------
const bad = (m) => { throw new HttpsError("invalid-argument", m); };
const code = (v) => (typeof v === "string" && /^[A-Za-z0-9]{5,20}$/.test(v) ? v : bad("Code de partie invalide.")); // les toutes premières parties avaient un code de 20 caractères
const nation = (v) => (typeof v === "string" && /^[a-z]{2,3}$/.test(v) ? v : "fr");
const text = (v, max) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max) : "");

/**
 * Joueur tel que l'adversaire le verra. pub : parties entre inconnus ou amis du classement, pseudo public seulement.
 * Le nom et la photo Google viennent du jeton de connexion, pas de l'app.
 */
async function seat(auth, d, pub) {
  const profile = pub ? await store.profile(auth.uid) : null;
  const photo = typeof auth.token.picture === "string" ? auth.token.picture.slice(0, 1000) : "";
  return { uid: auth.uid, nation: nation(d.nation), name: profile?.name || text(auth.token.name, 40) || text(d.name, 20) || "Joueur", photo: pub ? "" : photo };
}

const OPS = {
  create: async (a, d) => {
    if (d.friendly && !(await store.profile(a.uid))) throw new HttpsError("failed-precondition", "Choisis d'abord un pseudo public.");
    return store.create(await seat(a, d, !!d.friendly), { special: d.special === true, pub: !!d.friendly });
  },
  join: async (a, d) => store.join(code(d.id), await seat(a, d, await store.isPub(code(d.id)))),
  place: (a, d) => store.place(code(d.id), a.uid, { ships: d.ships, nation: nation(d.nation) }),
  fire: (a, d) => store.fire(code(d.id), a.uid, { weapon: d.weapon ?? null, dir: d.dir === "col" ? "col" : "row", x: d.x, y: d.y }),
  abandon: (a, d) => store.abandon(code(d.id), a.uid),
  remove: (a, d) => store.remove(code(d.id), a.uid),
  claim: (a, d) => store.claim(code(d.id), a.uid),
  adopt: (a, d) => store.adopt(code(d.id), a.uid),
  rematch: async (a, d) => store.rematch(code(d.id), await seat(a, d, await store.isPub(code(d.id)))),
  search: (a, d) => store.search(a.uid, nation(d.nation)),
  cancelSearch: (a) => store.cancelSearch(a.uid),
};

export const jeu = onCall({ enforceAppCheck: ENFORCE_APP_CHECK }, async ({ auth, data }) => {
  if (!auth) throw new HttpsError("unauthenticated", "Connecte-toi pour jouer à deux.");
  const d = data && typeof data === "object" ? data : {};
  if (!(d.api >= MIN_API)) throw new HttpsError("failed-precondition", "Nouvelle version disponible : ferme puis rouvre l'app.");
  const op = Object.hasOwn(OPS, d.op) ? OPS[d.op] : bad("Action inconnue.");
  try { return await op(auth, d); }
  catch (err) {
    if (err instanceof HttpsError) throw err;
    if (err instanceof GameError) throw new HttpsError(err.code, err.message);
    console.error(d.op, err);
    throw new HttpsError("internal", "Erreur du serveur de jeu, réessaie.");
  }
});

export const menage = onSchedule({ schedule: "every 5 minutes", timeZone: "Europe/Paris", retryCount: 0, maxInstances: 1 }, async () => {
  console.log("ménage", await store.sweep());
});

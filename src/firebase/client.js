// Connexion à Firebase : application, authentification (Google ou pseudo anonyme) et base Firestore.
// C'est le seul module qui charge le SDK ; le reste de l'app importe d'ici.
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth, GoogleAuthProvider } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import * as config from "./config.js?v=49";

const { firebaseConfig, appCheckSiteKey, functionsRegion } = config; // appCheckSiteKey absent d'un ancien fichier en cache : simplement undefined
export const firebaseReady = !firebaseConfig.apiKey.startsWith("A_REMPLACER");
const fb = firebaseReady ? initializeApp(firebaseConfig) : null;
// App Check doit démarrer avant l'authentification et Firestore ; s'il est bloqué, l'app continue sans lui.
if (fb && appCheckSiteKey) {
  try {
    const { initializeAppCheck, ReCaptchaEnterpriseProvider } = await import("https://www.gstatic.com/firebasejs/13.5.1/firebase-app-check.js");
    initializeAppCheck(fb, { provider: new ReCaptchaEnterpriseProvider(appCheckSiteKey), isTokenAutoRefreshEnabled: true });
  } catch (e) { console.warn("App Check indisponible", e); }
}
export const auth = fb && getAuth(fb);
export const db = fb && getFirestore(fb);
export const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: "select_account" });

// Serveur de jeu. Chargé à part : s'il manque dans le cache hors ligne, le reste de l'app démarre quand même.
let caller = null;
const loadCaller = () => import("https://www.gstatic.com/firebasejs/13.5.1/firebase-functions.js")
  .then(({ getFunctions, httpsCallable }) => httpsCallable(getFunctions(fb, functionsRegion), "jeu", { timeout: 20e3 }));
if (fb) { caller = loadCaller(); caller.catch(() => {}); }
/** Appelle le serveur de jeu et renvoie sa réponse. */
export async function callGame(data) {
  const call = await caller.catch(() => (caller = loadCaller()));
  return (await call(data)).data;
}

export {
  signInAnonymously, updateProfile, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
export {
  doc, collection, addDoc, setDoc, getDoc, getDocs, onSnapshot, query, where, orderBy,
  runTransaction, serverTimestamp, deleteDoc, updateDoc, writeBatch, limit, getCountFromServer,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

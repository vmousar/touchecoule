// Chargement de Firebase sans bloquer l'app : hors ligne, si le SDK n'a jamais été mis en cache,
// on renvoie un remplaçant « hors ligne » pour que la partie contre l'ordinateur reste jouable.
const OFFLINE = Object.assign(new Error("Pas de réseau"), { code: "hors-ligne" });
const fail = () => Promise.reject(OFFLINE);
const none = () => null;
const noop = () => () => {};

const offline = {
  loaded: false, firebaseReady: true, auth: null, db: null, provider: null,
  // pas de compte disponible : on démarre en invité (la partie solo se reprend depuis l'appareil)
  onAuthStateChanged: (_a, cb) => { setTimeout(() => cb(null), 0); return () => {}; },
  getRedirectResult: () => Promise.resolve(null),
  signInAnonymously: fail, updateProfile: fail, signInWithPopup: fail, signInWithRedirect: fail, signOut: fail,
  doc: none, collection: none, query: none, where: none, orderBy: none, limit: none, serverTimestamp: none, getCountFromServer: fail,
  callGame: fail, addDoc: fail, setDoc: fail, getDoc: fail, getDocs: fail, runTransaction: fail, deleteDoc: fail, updateDoc: fail,
  onSnapshot: noop, writeBatch: () => ({ set() {}, update() {}, delete() {}, commit: fail }),
};

export async function loadFirebase() {
  try { return { ...(await import("./client.js?v=49")), loaded: true }; }
  catch { return offline; }
}

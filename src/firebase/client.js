// Connexion à Firebase : application, authentification (Google ou pseudo anonyme) et base Firestore.
// C'est le seul module qui charge le SDK ; le reste de l'app importe d'ici.
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth, GoogleAuthProvider } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { firebaseConfig } from "./config.js?v=47";

export const firebaseReady = !firebaseConfig.apiKey.startsWith("A_REMPLACER");
const fb = firebaseReady ? initializeApp(firebaseConfig) : null;
export const auth = fb && getAuth(fb);
export const db = fb && getFirestore(fb);
export const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: "select_account" });

export {
  signInAnonymously, updateProfile, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
export {
  doc, collection, addDoc, setDoc, getDoc, getDocs, onSnapshot, query, where, orderBy,
  runTransaction, serverTimestamp, deleteDoc, updateDoc, writeBatch, limit, getCountFromServer,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

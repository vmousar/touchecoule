// Configuration du projet Firebase « touchecoule-cd7bb ».
// Ces valeurs ne sont pas secrètes : la sécurité vient des règles Firestore (firestore.rules).
export const firebaseConfig = {
  apiKey: "AIzaSyC5ws5sLAcqnNsj0nODlrcXrLVVo3S193c",
  authDomain: "touchecoule-cd7bb.firebaseapp.com",
  projectId: "touchecoule-cd7bb",
  storageBucket: "touchecoule-cd7bb.firebasestorage.app",
  messagingSenderId: "720619004946",
  appId: "1:720619004946:web:70d5c9ec4232398edca4cb",
};

// Région du serveur de jeu (Cloud Functions), la même que dans functions/config.js.
export const functionsRegion = "europe-west9";

// Clé de site reCAPTCHA Enterprise pour App Check (publique elle aussi) : prouve à Firebase que les requêtes
// viennent bien de ce site. Vide = App Check désactivé.
export const appCheckSiteKey = "";

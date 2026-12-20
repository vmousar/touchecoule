import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInAnonymously, updateProfile, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  getFirestore, doc, collection, addDoc, setDoc, getDoc, getDocs, onSnapshot, query, where, orderBy,
  runTransaction, serverTimestamp, deleteDoc, updateDoc, writeBatch,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js?v=39";
import * as G from "./game.js?v=39";
import { sounds, isMuted, setMuted, getVolume, setVolume, unlock } from "./sounds.js?v=39";
import { NATIONS, nation, shipInfo } from "./nations.js?v=39";
import { shipSVG } from "./ships.js?v=39";
import { icon, hydrateIcons } from "./icons.js?v=39";
hydrateIcons();
// Bannière d'accueil : deux navires qui traversent la mer
document.querySelectorAll(".hero-ship").forEach((el, i) => { el.innerHTML = shipSVG(i ? "frigate" : "carrier", i ? 3 : 5, false, i ? "#8a97a6" : "#6f7f90"); });

const $ = (id) => document.getElementById(id);
const show = (screen) => document.querySelectorAll(".screen").forEach((s) => (s.hidden = s.id !== screen));

// ---------- Service worker + installation ----------
// Les erreurs inattendues s'affichent au lieu de « rien ne se passe »
addEventListener("error", (e) => toast("Oups : " + (e.message || "erreur"), 5000));
addEventListener("unhandledrejection", (e) => toast("Oups : " + (e.reason?.code || e.reason?.message || "erreur"), 5000));

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((r) => r.update()).catch(() => {});
  // Quand une nouvelle version de l'app est installée, on recharge une fois pour l'utiliser
  let reloaded = false;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadController && !reloaded) { reloaded = true; location.reload(); }
  });
}
let installPrompt = null;
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e; $("btn-install").hidden = false; });
$("btn-install").onclick = async () => { if (!installPrompt) return; installPrompt.prompt(); installPrompt = null; $("btn-install").hidden = true; };

// ---------- Son ----------
// Réglages du son (dans ☰ et ⚙️) : activer/couper et volume
function refreshSound() {
  document.querySelectorAll(".chk-sound").forEach((c) => (c.checked = !isMuted()));
  document.querySelectorAll(".vol").forEach((v) => { v.value = getVolume(); v.disabled = isMuted(); });
}
document.querySelectorAll(".chk-sound").forEach((c) => (c.onchange = () => { setMuted(!c.checked); refreshSound(); if (c.checked) { unlock(); sounds.place(); } }));
document.querySelectorAll(".vol").forEach((v) => (v.oninput = () => { setVolume(Number(v.value)); refreshSound(); }));
document.querySelectorAll(".vol").forEach((v) => (v.onchange = () => { unlock(); sounds.hit(); }));
refreshSound();
document.addEventListener("pointerdown", unlock, { once: true });

let toastTimer;
function toast(msg, ms = 2500, onTap = null) {
  const t = $("toast"); t.textContent = msg; t.hidden = false;
  t.onclick = onTap ? () => { t.hidden = true; onTap(); } : null;
  t.classList.toggle("tap", !!onTap);
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), ms);
}

// ---------- Firebase ----------
if (firebaseConfig.apiKey.startsWith("A_REMPLACER")) { show("screen-setup"); throw new Error("firebase-config.js à remplir"); }
const fb = initializeApp(firebaseConfig);
const auth = getAuth(fb);
const db = getFirestore(fb);
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: "select_account" });

getRedirectResult(auth).catch((e) => toast("Connexion impossible : " + e.code));
// Sur GitHub Pages, la fenêtre pop-up est la méthode la plus fiable ; la redirection sert de secours.
async function login() {
  try {
    await signInWithPopup(auth, provider);
  } catch (e) {
    if (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment") await signInWithRedirect(auth, provider);
    else if (e.code === "auth/unauthorized-domain") toast("Ajoute ce domaine dans Firebase > Authentication > Paramètres > Domaines autorisés.", 6000);
    else if (e.code !== "auth/popup-closed-by-user" && e.code !== "auth/cancelled-popup-request") toast("Connexion impossible : " + e.code);
  }
}
$("btn-login").onclick = login;

// ---------- Connexion avec un pseudo (compte anonyme Firebase, lié à cet appareil) ----------
function askPseudo(msg) {
  const keep = location.search; // garder la partie à rejoindre après la connexion
  setMenu(false); goHome();
  if (keep.includes("partie=")) history.replaceState({}, "", location.pathname + keep);
  $("pseudo-form").hidden = false;
  if (msg) toast(msg, 4500);
  $("pseudo-input").value = localStorage.getItem("tc-pseudo") || "";
  $("account-guest").scrollIntoView({ block: "center", behavior: "smooth" });
  setTimeout(() => $("pseudo-input").focus(), 300);
}
$("btn-pseudo").onclick = () => { $("pseudo-form").hidden = !$("pseudo-form").hidden; if (!$("pseudo-form").hidden) $("pseudo-input").focus(); };
$("pseudo-form").onsubmit = async (e) => {
  e.preventDefault();
  const name = $("pseudo-input").value.trim().replace(/\s+/g, " ").slice(0, 20);
  if (name.length < 2) { toast("Choisis un pseudo d'au moins 2 lettres"); return; }
  localStorage.setItem("tc-pseudo", name);
  $("btn-pseudo-ok").disabled = true;
  try { await signInAnonymously(auth); }
  catch (err) {
    toast(err.code === "auth/operation-not-allowed" || err.code === "auth/admin-restricted-operation"
      ? "Connexion par pseudo pas encore activée : il faut activer « Anonyme » dans Firebase > Authentication." : "Connexion impossible : " + err.code, 6000);
  } finally { $("btn-pseudo-ok").disabled = false; }
};
$("menu-login").onclick = () => { setMenu(false); login(); };
$("btn-logout2").onclick = () => $("btn-logout").onclick();
$("btn-logout").onclick = () => { setMenu(false); leaveGame(); history.pushState({}, "", location.pathname); signOut(auth); };

let me = null;
let unsubList = null;
const GUEST = { uid: "moi", displayName: "Toi", photoURL: "", guest: true };
let autoOpen = true; // à l'ouverture : on file directement sur la grille ennemie
onAuthStateChanged(auth, async (user) => {
  // compte pseudo : on lui donne le nom choisi
  if (user?.isAnonymous && !user.displayName && localStorage.getItem("tc-pseudo")) {
    try { await updateProfile(user, { displayName: localStorage.getItem("tc-pseudo") }); } catch {}
  }
  const wasGuestInSolo = me?.guest && solo && user;
  if (wasGuestInSolo) saveSolo(); // sauvegarde sous l'identité invitée avant de changer de compte
  me = user || GUEST;
  const guest = !user;
  $("btn-logout").hidden = guest;
  $("menu-new").hidden = guest;
  $("menu-login").hidden = !guest;
  $("games-sec").hidden = false;
  $("account-guest").hidden = !guest;
  $("account-user").hidden = guest;
  $("account-photo").hidden = !user?.photoURL;
  if (user?.photoURL) $("account-photo").src = user.photoURL;
  // « À deux » : visible mais verrouillé tant qu'on n'est pas connecté
  $("duo-locked").hidden = true;
  $("btn-new").classList.toggle("locked-btn", guest);
  $("pseudo-form").hidden = true;
  $("account-sub").textContent = user?.isAnonymous ? "Connecté avec un pseudo : tes parties restent sur cet appareil (elles ne se retrouvent pas sur un autre téléphone)." : "Connecté avec Google : tes parties sont sauvegardées dans ton compte.";
  $("me-photo").hidden = $("menu-photo").hidden = !user?.photoURL;
  if (user?.photoURL) $("me-photo").src = $("menu-photo").src = user.photoURL;
  $("menu-name").textContent = guest ? "Invité" : me.displayName || "Joueur";
  $("hello").textContent = `Bonjour ${firstName(me.displayName)} !`;
  if (guest) {
    unsubList?.(); unsubList = null;
    const pending = new URLSearchParams(location.search).get("partie");
    if (pending) { show("screen-lobby"); renderGameList(); askPseudo(`Pour rejoindre la partie ${pending.length <= 6 ? pending : ""}, choisis un pseudo (ou connecte-toi avec Google).`); return; }
    if (!gameId) { loadSolo() ? goHome() : quickSolo(); }
    renderGameList();
    return;
  }
  if (wasGuestInSolo) leaveGame();
  watchMyGames();
  if (new URLSearchParams(location.search).get("partie")) { autoOpen = false; route(); }
  else if (!gameId) autoOpen = true;
});
const firstName = (n) => (n || "Joueur").split(" ")[0];

// ---------- Nations ----------
let myNation = localStorage.getItem("tc-nation") || "fr";
let cpuNation = localStorage.getItem("tc-cpu-nation") || "ru";
function fillNationSelect(el, value) {
  el.innerHTML = NATIONS.map((n) => `<option value="${n.id}">${n.flag} ${n.name}</option>`).join("");
  el.value = value;
}
fillNationSelect($("nation-select"), myNation);
fillNationSelect($("cpu-nation"), cpuNation);
$("nation-select").onchange = (e) => {
  myNation = e.target.value; localStorage.setItem("tc-nation", myNation);
  if (solo && myNation === cpuNation) { solo.cpuNation = NATIONS.find((n) => n.id !== myNation && n.id === "ru")?.id || (myNation === "us" ? "ru" : "us"); }
  sounds.place(); if (game) { onGame({ ...game }); if (solo) saveSolo(); }
};
$("cpu-nation").onchange = (e) => { cpuNation = e.target.value; localStorage.setItem("tc-cpu-nation", cpuNation); };
/** Nation d'un joueur de la partie en cours. */
function nationOf(uid) {
  if (solo) return uid === "cpu" ? solo.cpuNation : myNation;
  if (uid === me?.uid && !game?.ready?.[uid]) return myNation;
  return game?.nations?.[uid] || "fr";
}

// ---------- Accueil ----------
let onlineGames = [];
function watchMyGames() {
  unsubList?.();
  unsubList = onSnapshot(query(collection(db, "games"), where("players", "array-contains", me.uid)), async (snap) => {
    onlineGames = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0));
    if (autoOpen) {
      autoOpen = false;
      await syncSoloFromCloud();
      const myTurn = onlineGames.find((g) => g.status === "playing" && g.turn === me.uid);
      const saved = loadSolo();
      const other = onlineGames.find((g) => g.status !== "finished");
      // Une partie en cours ? On montre l'accueil avec « Reprendre » en haut. Sinon on lance direct une partie.
      if (!gameId) { if (myTurn || saved || other) goHome(); else quickSolo(); }
    }
    notifyTurns();
    renderGameList();
  });
}

// ---------- Notifications : c'est à moi de jouer dans une autre partie ----------
const needsMe = (g) => (g.status === "playing" && g.turn === me.uid) || (g.status === "placing" && !g.ready?.[me.uid]);
let knownTurns = null;
// Parties à deux non ouvertes : on continue à répondre aux tirs de l'adversaire en arrière-plan,
// sinon il resterait bloqué tant que je n'ouvre pas la partie.
const bg = new Map();
function syncBackground() {
  const want = new Set(onlineGames.filter((g) => g.status === "playing" && g.id !== gameId).map((g) => g.id));
  for (const [id, b] of bg) if (!want.has(id) || me?.guest) { b.unsub?.(); bg.delete(id); }
  if (me?.guest) return;
  for (const id of want) {
    if (bg.has(id)) continue;
    const b = { fleet: null, shots: [], resolving: new Set(), unsub: null };
    bg.set(id, b);
    getDoc(doc(db, "games", id, "boards", me.uid)).then((snap) => {
      if (bg.get(id) !== b || !snap.exists()) return;
      b.fleet = G.decodeFleet(snap.data().ships);
      b.unsub = onSnapshot(query(collection(db, "games", id, "shots"), orderBy("createdAt")), (qs) => {
        b.shots = qs.docs.map((d) => ({ id: d.id, ...d.data() }));
        if (bg.get(id) === b && id !== gameId) resolveIncoming(id, b.fleet, b.shots, b.resolving);
      });
    }).catch(() => {});
  }
}
function notifyTurns() {
  syncBackground();
  const waiting = onlineGames.filter((g) => g.id !== gameId && needsMe(g));
  const n = waiting.length;
  for (const id of ["menu-dot", "home-dot"]) { $(id).hidden = !n; $(id).textContent = n; }
  const inGame = game?.status === "playing" && game.turn === me.uid;
  document.title = n && !inGame ? `(${n}) À toi ! · Touché Coulé` : document.title;
  const ids = new Set(waiting.map((g) => g.id));
  if (knownTurns) {
    const fresh = waiting.filter((g) => !knownTurns.has(g.id));
    if (fresh.length) {
      const g = fresh[0], opp = g.players.find((p) => p !== me.uid);
      sounds.yourTurn(); navigator.vibrate?.([60, 40, 60]);
      toast(`🎯 À toi de jouer contre ${firstName(g.names?.[opp])} ! Touche ici pour y aller`, 5000, () => openGame(g.id));
      systemNotify(`À toi de jouer contre ${firstName(g.names?.[opp])} !`, g.id);
    }
  }
  knownTurns = ids;
}
/** Notification du système quand l'appli est en arrière-plan (si autorisée). */
async function systemNotify(body, id) {
  if (!document.hidden || !("Notification" in window) || Notification.permission !== "granted" || localStorage.getItem("tc-notif") === "0") return;
  try { const reg = await navigator.serviceWorker?.ready; await reg?.showNotification("Touché Coulé", { body, tag: "tour-" + id, data: { url: `${location.pathname}?partie=${id}` }, icon: "icons/icon-192.png" }); } catch {}
}

// ---------- Abandon ----------
let abandonArmed = null;
async function abandonGame(g, id) {
  const opp = g.players.find((p) => p !== me.uid);
  if (id === "solo") { clearTimeout(cpuTimer); soloUpdate({ status: "finished", winner: "cpu", turn: null, abandoned: me.uid }); return; }
  try {
    if (!opp) await deleteDoc(doc(db, "games", id)); // personne n'a encore rejoint : on supprime l'invitation
    else await updateDoc(doc(db, "games", id), { status: "finished", winner: opp, turn: null, abandoned: me.uid, updatedAt: serverTimestamp() });
    if (!opp && gameId === id) goHome();
  } catch (e) { toast("Abandon impossible : " + e.code); }
}
/** Deux appuis pour confirmer (évite un abandon par erreur). */
function confirmAbandon(btn, run) {
  if (abandonArmed === btn) { abandonArmed = null; btn.classList.remove("armed"); run(); return; }
  abandonArmed = btn; const old = btn.textContent;
  btn.textContent = "Touche encore pour confirmer l'abandon"; btn.classList.add("armed");
  setTimeout(() => { if (abandonArmed === btn) { abandonArmed = null; btn.textContent = old; btn.classList.remove("armed"); } }, 3500);
}
// Notifications du système (quand l'appli est ouverte en arrière-plan)
function refreshNotif() { document.querySelectorAll(".chk-notif").forEach((c) => (c.checked = "Notification" in window && Notification.permission === "granted" && localStorage.getItem("tc-notif") !== "0")); }
document.querySelectorAll(".chk-notif").forEach((c) => (c.onchange = async (e) => {
  if (!("Notification" in window)) { toast("Sur iPhone, ajoute d'abord l'appli à l'écran d'accueil pour les notifications.", 5000); refreshNotif(); return; }
  if (e.target.checked) { const r = await Notification.requestPermission(); localStorage.setItem("tc-notif", "1"); if (r !== "granted") toast("Notifications refusées : à réactiver dans les réglages du téléphone.", 5000); }
  else localStorage.setItem("tc-notif", "0");
  refreshNotif();
}));
refreshNotif();

// Drapeau blanc : un appui arme, un second appui (dans les 3,5 s) confirme
let flagTimer = null;
$("btn-flag").onclick = (e) => {
  e.stopPropagation();
  const f = $("btn-flag");
  if (f.classList.contains("armed")) { clearTimeout(flagTimer); f.classList.remove("armed"); $("toast").hidden = true; abandonGame(game, gameId); return; }
  f.classList.add("armed"); navigator.vibrate?.(20);
  toast(game?.status === "waiting" ? "Touche encore le drapeau pour annuler l'invitation" : "🏳️ Touche encore le drapeau blanc pour abandonner", 3500);
  clearTimeout(flagTimer); flagTimer = setTimeout(() => f.classList.remove("armed"), 3500);
};
$("btn-abandon").onclick = (e) => { e.stopPropagation(); confirmAbandon($("btn-abandon"), () => { $("settings").hidden = true; abandonGame(game, gameId); }); };

function goHome() {
  leaveGame(); history.pushState({}, "", location.pathname); show("screen-lobby"); renderGameList();
}
// Miniature d'une partie : mes tirs sur la grille adverse (eau, touché, coulé)
function miniGrid(myShots) {
  const c = 8, g = 1, size = 10 * c + 9 * g;
  const color = { miss: "#1e3a55", hit: "#ff6a2a", sunk: "#c0301a" };
  const marks = cellMarks(myShots.filter((s) => s.result != null));
  const map = new Map([...marks].map(([k, s]) => [k, s.result]));
  const sunk = new Set(myShots.filter((s) => s.sunk).flatMap((s) => G.decodeFleet([s.sunk])[0].cells.map(([x, y]) => G.key(x, y))));
  let r = "";
  for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) {
    const k = G.key(x, y), res = sunk.has(k) ? "sunk" : map.get(k);
    const fill = res ? color[res] : (x + y) % 2 ? "#e3a493" : "#eab0a1";
    r += res === "miss"
      ? `<rect x="${x * (c + g)}" y="${y * (c + g)}" width="${c}" height="${c}" fill="#eab0a1"/><circle cx="${x * (c + g) + c / 2}" cy="${y * (c + g) + c / 2}" r="2" fill="${fill}"/>`
      : `<rect x="${x * (c + g)}" y="${y * (c + g)}" width="${c}" height="${c}" rx="1" fill="${fill}"/>`;
  }
  return `<svg class="mini" viewBox="0 0 ${size} ${size}" aria-hidden="true">${r}</svg>`;
}
// Tirs des parties à deux (chargés à la demande pour les miniatures)
const miniCache = new Map();
async function onlineShots(g) {
  const stamp = g.updatedAt?.toMillis?.() ?? 0;
  const c = miniCache.get(g.id);
  if (c && c.stamp === stamp) return c.shots;
  const snap = await getDocs(collection(db, "games", g.id, "shots")).catch(() => null);
  const list = snap ? snap.docs.map((d) => d.data()) : [];
  miniCache.set(g.id, { stamp, shots: list });
  return list;
}

// Gros boutons « Reprendre » : ma partie contre l'IA et mes parties à deux non terminées (celles où c'est à moi d'abord)
function renderResume(saved) {
  const list = $("resume-list"); list.innerHTML = "";
  const items = [];
  if (saved) {
    const n = saved.shots.filter((s) => s.by !== "cpu").length;
    const flag = nation(saved.cpuNation).flag;
    items.push({ mini: miniGrid(saved.shots.filter((s) => s.by === saved.uid)), ico: icon("bot") + " " + flag, title: `Contre ${(saved.game.names?.cpu || "L'IA").replace(/^L'/, "l'")}`, sub: saved.game.status === "placing" ? "placement de la flotte" : `${n} tirs · ${saved.game.turn === saved.uid ? "à toi de tirer" : "l'IA vise"}`, hot: saved.game.turn === saved.uid, go: () => resumeSolo(loadSolo()) });
  }
  if (!me?.guest) for (const g of onlineGames.filter((g) => g.status !== "finished")) {
    const opp = g.players.find((p) => p !== me.uid);
    items.push({ game: g, mini: miniGrid([]), ico: icon("users") + " " + (opp && g.nations?.[opp] ? nation(g.nations[opp]).flag : ""), title: opp ? `Contre ${firstName(g.names?.[opp])}` : "Partie à deux", sub: statusLabel(g), hot: g.status === "playing" && g.turn === me.uid, go: () => openGame(g.id) });
  }
  items.sort((a, b) => b.hot - a.hot);
  for (const it of items) {
    const b = document.createElement("button");
    b.className = "resume-btn" + (it.hot ? " hot" : "");
    b.innerHTML = `${it.mini}<span class="txt"><span class="ico"></span><b></b><small></small></span><span class="go">${icon("play")}</span>`;
    if (it.game && it.game.status === "playing") onlineShots(it.game).then((sh) => {
      const m = b.querySelector(".mini"); if (m) m.outerHTML = miniGrid(sh.filter((s) => s.by === me.uid && s.result));
    });
    b.querySelector(".ico").innerHTML = it.ico;
    b.querySelector("b").textContent = it.title;
    b.querySelector("small").textContent = it.sub;
    b.onclick = () => { setMenu(false); it.go(); };
    list.append(b);
  }
  $("resume-card").hidden = !items.length;
}

function renderGameList() {
  const ul = $("game-list"); ul.innerHTML = "";
  const saved = loadSolo();
  renderResume(saved);
  if (saved) {
    const li = document.createElement("li");
    const info = document.createElement("span");
    const n = saved.shots.filter((s) => s.by !== "cpu").length;
    info.textContent = `vs ${saved.game.names?.cpu || "L'IA"} — ${saved.game.status === "placing" ? "placement" : `en cours (${n} tirs)`}`;
    const open = document.createElement("button");
    open.className = "btn"; open.textContent = gameId === "solo" ? "En cours" : "Reprendre";
    open.disabled = gameId === "solo";
    open.onclick = () => { setMenu(false); resumeSolo(loadSolo()); };
    li.append(info, open);
    ul.append(li);
  }
  if (me?.guest) { if (!saved) ul.innerHTML = '<li class="muted">Aucune partie en cours.</li>'; return; }
  if (!onlineGames.length && !saved) { ul.innerHTML = '<li class="muted">Aucune partie pour l\'instant.</li>'; return; }
  for (const g of [...onlineGames].sort((a, b) => needsMe(b) - needsMe(a))) {
    const opp = g.players.find((p) => p !== me.uid);
    const li = document.createElement("li");
    const info = document.createElement("span");
    info.textContent = `${opp ? "vs " + firstName(g.names?.[opp]) : "En attente d'adversaire"} — ${statusLabel(g)}`;
    const open = document.createElement("button");
    open.className = "btn"; open.textContent = "Ouvrir";
    open.onclick = () => { setMenu(false); openGame(g.id); };
    if (needsMe(g)) { li.classList.add("hot"); open.classList.add("primary"); }
    li.append(info, open);
    if (g.status === "playing" || (g.status === "placing")) {
      const ab = document.createElement("button");
      ab.className = "link-btn"; ab.textContent = "Abandonner";
      ab.onclick = (e) => { e.stopPropagation(); confirmAbandon(ab, () => abandonGame(g, g.id)); };
      li.append(ab);
    }
    if (g.players[0] === me.uid && g.status !== "playing" && g.status !== "placing") {
      const del = document.createElement("button");
      del.className = "link-btn"; del.textContent = "Supprimer";
      del.onclick = () => deleteDoc(doc(db, "games", g.id));
      li.append(del);
    }
    ul.append(li);
  }
}
function statusLabel(g) {
  if (g.status === "waiting") return "invitation envoyée";
  if (g.status === "placing") return g.ready?.[me.uid] ? "l'adversaire place ses navires" : "à toi de placer tes navires !";
  if (g.status === "finished" && g.abandoned) return g.abandoned === me.uid ? "abandonnée" : "gagnée (abandon) 🏆";
  if (g.status === "playing") return g.turn === me.uid ? "à toi de jouer !" : "au tour de l'adversaire";
  return g.winner === me.uid ? "gagnée 🏆" : "perdue";
}

$("btn-new").onclick = async () => {
  if (me?.guest) { askPseudo("Pour jouer à deux, choisis un pseudo ou connecte-toi avec Google."); return; }
  // L'identifiant de la partie est un code court facile à dicter (sans 0/O, 1/I/L)
  const data = {
    players: [me.uid],
    names: { [me.uid]: me.displayName || "Joueur" },
    nations: { [me.uid]: myNation },
    photos: { [me.uid]: me.photoURL || "" },
    status: "waiting", ready: {}, turn: null, winner: null,
    special: specialOn(), weapons: specialOn() ? { [me.uid]: G.initialWeapons() } : {}, jam: null, bonus: null,
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  };
  for (let i = 0; i < 6; i++) {
    const code = newCode(), ref = doc(db, "games", code);
    try {
      const ok = await runTransaction(db, async (tx) => { if ((await tx.get(ref)).exists()) return false; tx.set(ref, data); return true; });
      if (ok !== false) return openGame(code);
    } catch (e) { if (i === 5) toast("Création impossible : " + e.code); }
  }
};
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
/** Code tapé à la main : majuscules, sans espaces, lettres ambiguës corrigées. */
const normCode = (v) => v.toUpperCase().replace(/[\s-]/g, "");
$("form-join").onsubmit = (e) => {
  e.preventDefault();
  const v = $("join-code").value.trim();
  let id = v.match(/[?&]partie=([\w-]+)/)?.[1] || v;
  if (/^[\w\s-]{4,7}$/.test(id) && id.replace(/[\s-]/g, "").length === 5) id = normCode(id);
  if (!id) return;
  if (me?.guest) { history.pushState({}, "", `${location.pathname}?partie=${id}`); askPseudo("Choisis un pseudo (ou connecte-toi avec Google) pour rejoindre la partie."); return; }
  openGame(id);
};
$("btn-back").onclick = () => goHome();
// 🏠 toujours visible : la partie en cours reste sauvegardée et se reprend depuis l'accueil
$("btn-home").onclick = () => { setMenu(false); setLayer(false); goHome(); };
addEventListener("popstate", route);

function route() {
  if (!me || me.guest) return;
  setMenu(false);
  const id = new URLSearchParams(location.search).get("partie");
  if (id) openGame(id, false); else { leaveGame(); show("screen-lobby"); }
}

// ---------- Partie ----------
let gameId = null, game = null, shots = [], myFleet = null, oppFleet = null;
let unsubGame = null, unsubShots = null;
let seenResults = new Set(), resolving = new Set(), firstShotsLoad = true;
let placing = [], selected = G.FLEET[0].id, horizontal = true, hoverCell = null, selShip = null;
let lastStatus = null, lastTurn = null, prevJam = null;

function leaveGame() {
  hideEnd?.();
  unsubGame?.(); unsubShots?.(); unsubGame = unsubShots = null;
  document.body.classList.remove("placing");
  setTimeout(() => { if (me && !me.guest) notifyTurns(); });
  clearTimeout(cpuTimer); solo = null;
  clearTimeout(layerTimer); autoLayerOpen = false;
  gameId = game = myFleet = oppFleet = null; shots = [];
}

async function openGame(id, push = true) {
  if (gameId === id) return;
  leaveGame();
  gameId = id;
  if (push) history.pushState({}, "", `?partie=${encodeURIComponent(id)}`);
  show("screen-game");
  $("status").textContent = "Chargement…";
  $("log").innerHTML = "";
  seenResults = new Set(); resolving = new Set(); firstShotsLoad = true;
  placing = []; lastStatus = lastTurn = null;

  const ref = doc(db, "games", id);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) { toast("Partie introuvable"); $("btn-back").onclick(); return; }
    const g = snap.data();
    if (!g.players.includes(me.uid)) {
      if (g.players.length >= 2) { toast("Cette partie est déjà complète"); $("btn-back").onclick(); return; }
      await joinGame(ref);
    }
  } catch (e) { toast("Erreur : " + e.code); return; }

  const b = await getDoc(doc(db, "games", id, "boards", me.uid)).catch(() => null);
  if (b?.exists()) myFleet = G.decodeFleet(b.data().ships);
  if (gameId !== id) return;

  unsubGame = onSnapshot(ref, (s) => { if (!s.exists()) { toast("Partie supprimée"); $("btn-back").onclick(); return; } onGame(s.data()); });
  unsubShots = onSnapshot(query(collection(db, "games", id, "shots"), orderBy("createdAt")), onShots);
}

async function joinGame(ref) {
  await runTransaction(db, async (tx) => {
    const g = (await tx.get(ref)).data();
    if (g.players.includes(me.uid)) return;
    if (g.players.length !== 1 || g.status !== "waiting") throw Object.assign(new Error(), { code: "partie-complete" });
    tx.update(ref, {
      players: [g.players[0], me.uid],
      [`names.${me.uid}`]: me.displayName || "Joueur",
      [`nations.${me.uid}`]: myNation,
      [`photos.${me.uid}`]: me.photoURL || "",
      ...(g.special ? { [`weapons.${me.uid}`]: G.initialWeapons() } : {}),
      status: "placing", updatedAt: serverTimestamp(),
    });
  });
}

const opponent = () => game?.players.find((p) => p !== me.uid);

function onGame(g) {
  const prevStatus = lastStatus, prevTurn = lastTurn;
  game = g; lastStatus = g.status; lastTurn = g.turn;
  const opp = opponent();
  $("vs-me").textContent = `${nation(nationOf(me.uid)).flag} ${firstName(me.displayName)}`;
  $("vs-opp").textContent = opp ? `${firstName(g.names?.[opp])} ${g.ready?.[opp] || solo ? nation(nationOf(opp)).flag : ""}` : "…";
  $("flag-me").textContent = nation(nationOf(me.uid)).flag;
  $("flag-enemy").textContent = opp && (g.ready?.[opp] || solo) ? nation(nationOf(opp)).flag : "";

  if (prevStatus === "waiting" && g.status !== "waiting") { sounds.join(); toast(`${firstName(g.names[opp])} a rejoint la partie !`); }

  // Invitation
  $("invite").hidden = g.status !== "waiting";
  if (g.status !== "waiting") $("wait-code-box").hidden = true;
  $("btn-invite").hidden = g.status !== "waiting";
  $("btn-replay").hidden = g.status !== "finished";
  $("btn-replay").innerHTML = icon(solo ? "replay" : "home") + (solo ? " Rejouer" : " Nouvelle partie");
  if (g.status === "waiting") {
    const link = `${location.origin}${location.pathname}?partie=${gameId}`;
    $("invite-link").value = link; $("invite-code").textContent = gameId;
    $("wait-code").textContent = gameId.length <= 6 ? gameId : "";
    $("wait-code-box").hidden = gameId.length > 6;
  }
  // Placement
  const needPlace = (g.status === "waiting" || g.status === "placing") && !g.ready?.[me.uid];
  $("placement").hidden = !needPlace;
  $("place-bar").hidden = !needPlace;
  document.body.classList.toggle("placing", needPlace);
  if (!needPlace) selShip = null;
  if (needPlace && !placing.length) { placing = myFleet ? myFleet.map((s) => ({ ...s })) : G.randomFleet(); selected = null; }

  const screen = $("screen-game");
  screen.classList.remove("phase-waiting", "phase-placing", "phase-playing", "phase-finished");
  screen.classList.add("phase-" + g.status);
  const inBattle = g.status === "playing" || g.status === "finished";
  $("fab-fleet").hidden = !inBattle;
  if (!inBattle) setLayer(false);

  // Statut
  const st = $("status"); st.classList.remove("myturn");
  if (g.status === "waiting") st.textContent = needPlace ? "En attente de l'adversaire… place tes navires en attendant." : "En attente de l'adversaire…";
  else if (g.status === "placing") st.textContent = needPlace ? "Place tes navires !" : "Prêt ! L'adversaire place ses navires…";
  else if (g.status === "playing") {
    if (g.turn === me.uid) { st.textContent = "🎯 À toi de tirer !"; st.classList.add("myturn"); }
    else st.textContent = solo ? "L'IA vise…" : "L'adversaire vise…";
  } else if (g.status === "finished") {
    st.textContent = g.winner === me.uid ? "Victoire ! Tu as coulé toute sa flotte." : "Défaite… ta flotte est au fond de l'eau.";
    if (prevStatus && prevStatus !== "finished") {
      (g.winner === me.uid ? sounds.win : sounds.lose)();
      clearTimeout(endTimer); endTimer = setTimeout(() => showEnd(g), 2600);
    }
    loadOpponentFleet();
  }

  if (g.status === "playing" && g.turn === me.uid && (prevTurn !== me.uid || prevStatus !== "playing") && prevStatus) {
    if (prevStatus !== "playing" || prevTurn) setTimeout(sounds.yourTurn, 900);
  }
  if (g.turn !== me.uid || prevTurn !== me.uid) { usedSpecial = false; }
  if (prevStatus && g.jam === me.uid && prevJam !== me.uid && solo == null) toast("📡 Tu es brouillé : tu passeras ton prochain tour", 3500);
  prevJam = g.jam;
  $("hud-special").hidden = !g.special;
  autoFleetLayer(g, prevStatus, prevTurn);
  updateTitle(g);
  keepAwake(g.status === "playing");

  renderAll();
  resolvePending();
}

async function loadOpponentFleet() {
  if (oppFleet) return;
  const opp = opponent(); if (!opp) return;
  const s = await getDoc(doc(db, "games", gameId, "boards", opp)).catch(() => null);
  if (s?.exists()) { oppFleet = G.decodeFleet(s.data().ships); renderAll(); }
}

function onShots(snap) {
  const known = new Set(shots.map((s) => s.id));
  shots = snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }));
  if (!firstShotsLoad) {
    const fresh = shots.filter((s) => !known.has(s.id) && s.target === me.uid && s.result == null);
    const byGroup = new Map(); for (const s of fresh) { const g = s.group || s.id; if (!byGroup.has(g)) byGroup.set(g, []); byGroup.get(g).push(s); }
    for (const list of byGroup.values()) setTimeout(() => launchFx("me", list));
  }
  for (const s of shots) {
    if (s.result == null || seenResults.has(s.id)) continue;
    seenResults.add(s.id);
    if (!firstShotsLoad) announce(s);
  }
  if (firstShotsLoad) shots.filter((s) => s.result).forEach(addLog);
  firstShotsLoad = false;
  renderAll();
  resolvePending();
}

const RESULT_TEXT = { miss: "à l'eau", hit: "touché !", sunk: "touché, coulé !" };
/** Cases marquées par une liste de tirs : la torpille ligne révèle l'eau qu'elle a traversée, le sonar ne marque rien. */
function cellMarks(list) {
  const m = new Map();
  for (const s of list) {
    if (s.kind === "sonar") continue;
    if (s.kind === "line" && s.result != null) for (let i = 0; i < s.x; i++) { const k = G.key(i, s.y); if (!m.has(k)) m.set(k, { ...s, x: i, result: "miss", trail: true }); }
    if (s.kind === "col" && s.result != null) for (let i = 0; i < s.y; i++) { const k = G.key(s.x, i); if (!m.has(k)) m.set(k, { ...s, y: i, result: "miss", trail: true }); }
    m.set(G.key(s.x, s.y), s);
  }
  return m;
}
function shipName(id, owner) { return id ? shipInfo(nationOf(owner), id).label : "navire"; }

function announce(s) {
  const mine = s.by === me.uid;
  if (s.kind === "sonar") {
    sounds.sonar();
    sonarPing(mine ? "enemy" : "me", s.x, s.y);
    const t = `🔍 Sonar autour de ${G.label(s.x, s.y)} : ${s.count ? `${s.count} case${s.count > 1 ? "s" : ""} de navire` : "rien"}`;
    $("ticker").textContent = (mine ? "Toi · " : firstName(game?.names?.[s.by]) + " · ") + t;
    shotPopup(mine ? "enemy" : "me", { ...s, result: "sonar" }, t.slice(3));
    addLog(s);
    return;
  }
  ({ miss: sounds.miss, hit: sounds.hit, sunk: sounds.sunk })[s.result]();
  if (s.result === "sunk" && s.sunk) sinkingAt.set(`${s.target}:${s.sunk.id}`, performance.now() + 350);
  impact(mine ? "enemy" : "me", s.x, s.y, s.result);
  if (!mine && s.result !== "miss") { const f = $("fab-fleet"); f.classList.remove("hurt"); void f.offsetWidth; f.classList.add("hurt"); }
  $("ticker").textContent = `${mine ? "Toi" : firstName(game?.names?.[s.by])} → ${G.label(s.x, s.y)} : ${RESULT_TEXT[s.result]}`;
  let text = `${G.label(s.x, s.y)} : ${RESULT_TEXT[s.result]}`;
  if (s.kind === "line") text = `Torpille ligne ${s.y + 1} → ${text}`;
  if (s.kind === "col") text = `Torpille colonne ${G.LETTERS[s.x]} → ${text}`;
  if (s.result === "sunk") text += ` ${mine ? "Tu as coulé le" : "Il a coulé ton"} ${shipName(s.sunk?.id, s.target)}.`;
  shotPopup(mine ? "enemy" : "me", s, text);
  addLog(s);
  // En mode spécial, un navire coulé emporte son arme
  if (s.result === "sunk" && s.sunk && game?.special) {
    const w = G.WEAPONS.find((w) => w.slot === s.sunk.id);
    if (w && (game.weapons?.[s.target]?.[w.id] ?? 0) > 0) {
      setTimeout(() => toast(s.target === me.uid
        ? `⚠️ Arme perdue : ${w.icon} ${w.name} (ton ${shipName(s.sunk.id, s.target)} a coulé)`
        : `💪 L'ennemi perd son arme ${w.icon} ${w.name}`, 3500), 1300);
    }
  }
}

function addLog(s) {
  const li = document.createElement("li");
  const who = s.by === me.uid ? "Toi" : firstName(game?.names?.[s.by]);
  li.innerHTML = `<b></b> → ${G.label(s.x, s.y)} : `;
  li.querySelector("b").textContent = who;
  if (s.kind === "sonar") li.append(`🔍 sonar, ${s.count} case(s) de navire`);
  else li.append((s.kind === "line" ? "➡️ " : s.kind === "col" ? "⬇️ " : "") + RESULT_TEXT[s.result] + (s.result === "sunk" ? ` (${shipName(s.sunk?.id, s.target)})` : ""));
  $("log").prepend(li);
}

// Bulle de résultat sur la grille, dans la moitié opposée à la case visée pour ne jamais la cacher
const popTimers = {};
function shotPopup(which, s, text) {
  const stage = $("fx-" + which).parentElement;
  let el = stage.querySelector(".shot-pop");
  if (!el) { el = document.createElement("div"); el.className = "shot-pop"; stage.append(el); }
  const icon = { miss: "💧", hit: "💥", sunk: "🔥", sonar: "🔍" }[s.result];
  el.className = `shot-pop ${s.result} ${s.y < 5 ? "low" : "high"}`;
  el.textContent = `${icon} ${text}`;
  void el.offsetWidth; el.classList.add("show");
  clearTimeout(popTimers[which]);
  popTimers[which] = setTimeout(() => el.classList.remove("show"), s.result === "sunk" ? 2600 : 1600);
}

// ---------- Effets visuels ----------
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
function cellCenter(which, x, y) {
  const board = $("board-" + which), fx = $("fx-" + which);
  const c = board.querySelector(`.cell[data-x="${x}"][data-y="${y}"]`);
  if (!c) return null;
  const a = c.getBoundingClientRect(), b = fx.getBoundingClientRect();
  return { x: a.left - b.left + a.width / 2, y: a.top - b.top + a.height / 2, w: b.width, h: b.height, size: a.width };
}
function spawn(which, cls, px, py, html = "") {
  const el = document.createElement("div");
  el.className = cls; el.style.left = px + "px"; el.style.top = py + "px"; el.innerHTML = html;
  $("fx-" + which).append(el);
  return el;
}
/** Torpille qui file vers la case visée (depuis le bas pour mes tirs, depuis le haut pour ceux de l'adversaire). */
function torpedo(which, x, y) {
  const t = cellCenter(which, x, y);
  if (!t || reduceMotion) return;
  const fromBottom = which === "enemy";
  const sx = t.w / 2, sy = fromBottom ? t.h + 30 : -30;
  const angle = Math.atan2(t.y - sy, t.x - sx) * 180 / Math.PI + 90;
  const el = spawn(which, "torpedo missile", 0, 0, '<i class="flame"></i>');
  const anim = el.animate([
    { transform: `translate(${sx}px, ${sy}px) rotate(${angle}deg) scale(.7)`, opacity: .4 },
    { transform: `translate(${t.x}px, ${t.y}px) rotate(${angle}deg) scale(1)`, opacity: 1 },
  ], { duration: 600, easing: "cubic-bezier(.5,0,.9,.6)" });
  // traînée de fumée : une bouffée toutes les ~30 ms là où se trouve le missile
  const trail = setInterval(() => {
    const m = new DOMMatrix(getComputedStyle(el).transform);
    const puff = spawn(which, "puff", m.e, m.f);
    puff.style.setProperty("--r", `${Math.random() * 360}deg`);
    setTimeout(() => puff.remove(), 900);
  }, 30);
  anim.onfinish = () => { clearInterval(trail); el.remove(); };
}
function chunks(n, dist) {
  let h = "";
  for (let i = 0; i < n; i++) { const a = -Math.PI * Math.random(), d = dist * (.5 + Math.random() * .7); h += `<span class="chunk" style="--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d}px"></span>`; }
  return h;
}
function particles(n, dist) {
  let h = "";
  for (let i = 0; i < n; i++) {
    const a = (Math.PI * 2 * i) / n + Math.random() * .5, d = dist * (.5 + Math.random() * .6);
    h += `<span class="p" style="--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d}px"></span>`;
  }
  return h;
}
function impact(which, x, y, result) {
  const t = cellCenter(which, x, y);
  if (!t || reduceMotion) return;
  if (result === "miss") {
    let drops = "";
    for (let i = 0; i < 9; i++) { const a = Math.PI + (Math.PI * i) / 8, d = t.size * (.8 + Math.random() * .7); drops += `<span class="drop" style="--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d * .6}px"></span>`; }
    const el = spawn(which, "splash", t.x, t.y, `<span class="mist"></span><span class="wave"></span><span class="wave"></span><span class="wave"></span><span class="column"></span>${drops}`);
    setTimeout(() => el.remove(), 1400);
  } else {
    const big = result === "sunk";
    const el = spawn(which, "boom" + (big ? " big" : ""), t.x, t.y,
      `<span class="flash"></span><span class="core"></span><span class="shock"></span><span class="ring"></span><span class="plume"></span><span class="plume"></span><span class="plume"></span>${particles(big ? 18 : 10, t.size * (big ? 2.6 : 1.6))}${chunks(big ? 10 : 6, t.size * (big ? 2.2 : 1.4))}`);
    setTimeout(() => el.remove(), 2600);
    // Secousse sur la grille et les navires seulement : le calque et la bulle restent immobiles
    for (const el of [$("board-" + which), $("ships-" + which)]) { el.classList.remove("shake"); void el.offsetWidth; el.classList.add("shake"); }
    // léger zoom vers l'explosion
    for (const el of [$("board-" + which), $("ships-" + which), $("fx-" + which)]) {
      el.animate([{ transform: "scale(1)" }, { transform: `scale(${big ? 1.07 : 1.035})`, offset: .25 }, { transform: "scale(1)" }],
        { duration: big ? 900 : 550, easing: "ease-out", composite: "add" }).ready.catch(() => {});
      el.style.transformOrigin = `${t.x}px ${t.y}px`;
    }
    if (big && navigator.vibrate) navigator.vibrate([60, 40, 120]);
    else if (navigator.vibrate) navigator.vibrate(40);
  }
}

/** Torpille ligne : file de la colonne A jusqu'au bord, le long de la ligne choisie. */
function lineTorpedo(which, n, col = false) {
  const a = col ? cellCenter(which, n, 0) : cellCenter(which, 0, n), b = col ? cellCenter(which, n, 9) : cellCenter(which, 9, n);
  if (!a || reduceMotion) return;
  const el = spawn(which, "torpedo line", 0, 0);
  const rot = col ? 180 : 90;
  el.animate([
    { transform: `translate(${a.x - (col ? 0 : a.size)}px, ${a.y - (col ? a.size : 0)}px) rotate(${rot}deg)`, opacity: .3 },
    { transform: `translate(${b.x}px, ${b.y}px) rotate(${rot}deg)`, opacity: 1 },
  ], { duration: 850, easing: "linear" }).onfinish = () => el.remove();
}
/** Onde sonar sur la zone 3×3. */
function sonarPing(which, x, y) {
  const t = cellCenter(which, x, y);
  if (!t || reduceMotion) return;
  const el = spawn(which, "sonar-ping", t.x, t.y, "<span></span><span></span><span></span>");
  el.style.setProperty("--r", `${t.size * 3.4}px`);
  setTimeout(() => el.remove(), 1800);
}

// ---------- Écran de fin ----------
let endTimer = null;
// Médaille de victoire (SVG)
const MEDAL = `<svg class="medal" viewBox="0 0 120 150" aria-hidden="true">
  <path d="M38 0h18l14 52H52z" fill="#1f6fd1"/><path d="M64 0h18L68 52H50z" fill="#e0322f"/>
  <path d="M47 0h9l14 52h-9z" fill="#fff" opacity=".9"/>
  <circle cx="60" cy="96" r="44" fill="url(#mg)" stroke="#b07a10" stroke-width="4"/>
  <circle cx="60" cy="96" r="33" fill="none" stroke="#fff3c4" stroke-width="2" stroke-dasharray="4 5" opacity=".8"/>
  <path d="M60 72l7.6 15.4 17 2.5-12.3 12 2.9 16.9L60 110.8l-15.2 8 2.9-16.9-12.3-12 17-2.5z" fill="#fff8dc" stroke="#b07a10" stroke-width="2"/>
  <ellipse cx="44" cy="74" rx="14" ry="6" fill="#fff" opacity=".35" transform="rotate(-30 44 74)"/>
  <defs><radialGradient id="mg" cx=".4" cy=".35"><stop offset="0" stop-color="#fff2a8"/><stop offset=".55" stop-color="#f5c13a"/><stop offset="1" stop-color="#c98a12"/></radialGradient></defs>
</svg>`;
function showEnd(g) {
  if (!game || game.status !== "finished") return;
  const win = g.winner === me.uid, opp = opponent();
  setLayer(false); $("weapons-panel").hidden = true;
  $("end-emoji").innerHTML = win ? MEDAL : icon("waves");
  $("end-title").textContent = win ? "Victoire !" : "Défaite…";
  $("end-sub").textContent = g.abandoned
    ? (g.abandoned === me.uid ? "Tu as abandonné la partie." : `${firstName(g.names?.[opp])} a abandonné. La victoire est pour toi !`)
    : win
    ? `Tu as coulé toute la flotte ${nation(nationOf(opp)).flag} de ${firstName(g.names?.[opp])}.`
    : `${firstName(g.names?.[opp])} a envoyé ta flotte ${nation(nationOf(me.uid)).flag} par le fond.`;
  const mineShots = [...cellMarks(shots.filter((s) => s.by === me.uid)).values()].filter((s) => !s.trail);
  const hits = mineShots.filter((s) => s.result !== "miss").length;
  const lost = sunkOf(me.uid).size;
  const sunkThem = sunkOf(opp).size;
  const stats = [[mineShots.length, "", "tirs"], [mineShots.length ? Math.round((hits / mineShots.length) * 100) : 0, " %", "précision"], [sunkThem, `/${G.FLEET.length}`, "navires coulés"], [G.FLEET.length - lost, `/${G.FLEET.length}`, "navires sauvés"]];
  $("end-stats").innerHTML = stats.map(([, suf, l], i) => `<div style="--i:${i}"><b data-suf="${suf}">0${suf}</b><small>${l}</small></div>`).join("");
  // compteurs qui défilent
  const t0 = performance.now() + 500;
  const els = [...$("end-stats").querySelectorAll("b")];
  const tick = (now) => {
    const k = Math.min(1, Math.max(0, (now - t0) / 1200)), e = 1 - (1 - k) ** 3;
    els.forEach((b, i) => (b.textContent = Math.round(stats[i][0] * e) + b.dataset.suf));
    if (k < 1 && !$("end-overlay").hidden) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  $("end-replay").innerHTML = icon("replay") + (solo ? " Rejouer" : " Nouvelle partie à deux");
  // pluie de confettis ou de bulles
  const fx = $("end-fx"); fx.innerHTML = "";
  const items = win ? ["🎉", "⭐", "🎊", "✨", "⚓"] : ["🫧", "💧", "🫧"];
  for (let i = 0; i < 28; i++) {
    const e = document.createElement("span");
    e.textContent = items[i % items.length];
    e.style.left = Math.random() * 100 + "%";
    e.style.animationDelay = Math.random() * 1.5 + "s";
    e.style.animationDuration = 2.5 + Math.random() * 2 + "s";
    fx.append(e);
  }
  $("end-overlay").className = "end-overlay " + (win ? "win" : "lose");
  $("end-overlay").hidden = false;
}
function hideEnd() { clearTimeout(endTimer); $("end-overlay").hidden = true; }
$("end-quit").onclick = () => { hideEnd(); goHome(); };
$("end-replay").onclick = () => {
  hideEnd();
  const special = !!game?.special;
  if (solo) return startSolo(solo.level, special);
  $("chk-special").checked = special;
  $("btn-new").onclick();
};

// ---------- Calque « Ma flotte » ----------
// Pendant le tour adverse, ma flotte s'affiche toute seule ; elle se referme quand c'est à moi.
let layerTimer = null, autoLayerOpen = false;
// Thème : sombre par défaut, clair au choix (mémorisé)
function applyTheme(light) {
  document.documentElement.classList.toggle("light", light);
  document.querySelector('meta[name="theme-color"]').content = light ? "#e6ebf1" : "#030d18";
  document.querySelectorAll(".chk-light").forEach((c) => (c.checked = light));
}
applyTheme(localStorage.getItem("tc-theme") === "light");
document.querySelectorAll(".chk-light").forEach((c) => (c.onchange = (e) => { localStorage.setItem("tc-theme", e.target.checked ? "light" : "dark"); applyTheme(e.target.checked); }));
const autoFleetOn = () => $("chk-autofleet").checked;
$("chk-autofleet").checked = localStorage.getItem("tc-autofleet") !== "0";
$("chk-autofleet").onchange = (e) => localStorage.setItem("tc-autofleet", e.target.checked ? "1" : "0");
const layerIsOpen = () => $("screen-game").classList.contains("layer-open");
function autoFleetLayer(g, prevStatus, prevTurn) {
  if (!autoFleetOn() || !prevStatus) return;
  const myTurn = g.turn === me.uid;
  if (g.status === "playing" && g.turn !== prevTurn) {
    clearTimeout(layerTimer);
    if (!myTurn && !layerIsOpen()) {
      // on laisse le temps de voir le résultat de mon tir, puis on bascule sur ma flotte
      layerTimer = setTimeout(() => { if (game?.turn !== me.uid && game?.status === "playing") { setLayer(true, true); } }, 1100);
    } else if (myTurn && autoLayerOpen) {
      // on laisse voir le tir adverse retomber, puis retour sur la grille ennemie
      layerTimer = setTimeout(() => { if (autoLayerOpen) setLayer(false); }, 1500);
    }
  } else if (g.status === "finished" && prevStatus === "playing" && autoLayerOpen) {
    clearTimeout(layerTimer);
    layerTimer = setTimeout(() => { if (autoLayerOpen) setLayer(false); }, 2500);
  }
}
function setLayer(open, auto = false) {
  autoLayerOpen = open && auto;
  $("screen-game").classList.toggle("layer-open", open);
  $("backdrop").hidden = !open;
}
$("fab-fleet").onclick = () => { unlock(); clearTimeout(layerTimer); setLayer(!layerIsOpen()); sounds.place(); };
$("btn-close-fleet").onclick = () => { clearTimeout(layerTimer); setLayer(false); };
$("backdrop").onclick = () => { clearTimeout(layerTimer); setLayer(false); };

// ---------- Petits plus ----------
// L'écran reste allumé pendant une partie
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && "wakeLock" in navigator && document.visibilityState === "visible") {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => (wakeLock = null));
    } else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch {}
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && game?.status === "playing") keepAwake(true); });
// Le titre de l'onglet signale quand c'est à moi de jouer
function updateTitle(g) {
  document.title = g?.status === "playing" && g.turn === me?.uid ? "🎯 À toi ! · Touché Coulé" : "Touché Coulé";
  $("btn-abandon").hidden = true; // l'abandon se fait avec le drapeau blanc du bandeau
  $("btn-flag").hidden = !(g && (g.status === "playing" || g.status === "placing" || (g.status === "waiting" && !solo)));
  $("btn-abandon").textContent = g?.status === "waiting" ? "🗑️ Annuler l'invitation" : "🏳️ Abandonner la partie";
  if (onlineGames?.length && me && !me.guest) notifyTurns();
}
$("btn-settings").onclick = (e) => { e.stopPropagation(); $("settings").hidden = !$("settings").hidden; };
document.addEventListener("click", (e) => { if (!$("settings").contains(e.target) && e.target !== $("btn-settings")) $("settings").hidden = true; });

function fleetStatus(el, sunkIds, owner) {
  el.innerHTML = "";
  const enemy = owner && owner !== me.uid && game?.special;
  el.classList.toggle("tappable", !!enemy);
  for (const f of G.FLEET) {
    const d = document.createElement("span");
    if (enemy) d.onclick = (e) => { e.stopPropagation(); openEnemyPanel(f.id); };
    d.className = "ship-ico" + (sunkIds.has(f.id) ? " sunk" : "");
    d.title = (owner ? shipName(f.id, owner) : f.name) + (sunkIds.has(f.id) ? " (coulé)" : "");
    d.innerHTML = "<i></i>".repeat(f.size);
    el.append(d);
  }
}

// Le défenseur calcule lui-même le résultat des tirs reçus (sa flotte reste secrète).
function resolvePending() {
  if (solo) return;
  if (!game || game.status !== "playing" || !myFleet) return;
  resolveIncoming(gameId, myFleet, shots, resolving);
}
/** Résout les tirs reçus dans une partie (ouverte ou en arrière-plan). */
function resolveIncoming(gameId, myFleet, shots, resolving) {
  const incoming = shots.filter((s) => s.target === me.uid);
  const groups = new Map();
  for (const s of incoming) if (s.result == null) { const g = s.group || s.id; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(s); }
  for (const [gid, list] of groups) {
    if (resolving.has(gid)) continue;
    resolving.add(gid);
    const prior = new Set([...cellMarks(incoming.filter((o) => o.result != null)).keys()]);
    const r = G.resolveGroup(myFleet, prior, list);
    const gRef = doc(db, "games", gameId);
    runTransaction(db, async (tx) => {
      const gsnap = await tx.get(gRef);
      const refs = list.map((s) => doc(db, "games", gameId, "shots", s.id));
      const curs = [];
      for (const ref of refs) curs.push(await tx.get(ref));
      if (curs.some((c) => c.data().result != null)) return;
      list.forEach((s, i) => {
        const res = r.results[i];
        const upd = { result: res.result, sunk: res.ship ? { id: res.ship.id, cells: G.encodeFleet([res.ship])[0].cells } : null };
        if (s.kind === "line") upd.x = res.x;
        if (s.kind === "col") upd.y = res.y;
        if (s.kind === "sonar") upd.count = res.count;
        tx.update(refs[i], upd);
      });
      const sonarOnly = list.every((s) => s.kind === "sonar");
      tx.update(gRef, { ...G.turnAfter(gsnap.data(), list[0].by, me.uid, { ...r, sonarOnly }), updatedAt: serverTimestamp() });
    }).catch((e) => { resolving.delete(gid); console.error(e); });
  }
}

const myPendingShot = () => shots.some((s) => s.by === me.uid && s.result == null);
const canFire = () => game?.status === "playing" && game.turn === me.uid && !myPendingShot();

async function fire(x, y) {
  if (!canFire()) { if (game?.status === "playing") toast("Ce n'est pas ton tour"); return; }
  const done = cellMarks(shots.filter((s) => s.by === me.uid));
  let group, wid = armed;
  if (armed === "salvo") {
    group = G.salvoCells(x, y).filter(([a, b]) => !done.has(G.key(a, b))).map(([a, b]) => ({ kind: "shot", x: a, y: b }));
    if (!group.length) { sounds.invalid(); toast("Toutes ces cases sont déjà visées"); return; }
  } else if (armed === "line") group = lineDir === "col" ? [{ kind: "col", x, y: 0 }] : [{ kind: "line", x: 0, y }];
  else if (armed === "sonar") group = [{ kind: "sonar", x, y }];
  else {
    if (done.has(G.key(x, y))) { sounds.invalid(); toast(`Tu as déjà tiré en ${G.label(x, y)}`); return; }
    group = [{ kind: "shot", x, y }];
  }
  setArmed(null);
  const patch = wid ? useWeaponPatch(me.uid, wid) : null;
  launchFx("enemy", group);
  if (solo) { if (patch) game = { ...game, ...patch }; return soloAction(me.uid, group); }
  try {
    const batch = writeBatch(db);
    const gid = Math.random().toString(36).slice(2, 10);
    for (const g of group) batch.set(doc(collection(db, "games", gameId, "shots")), {
      by: me.uid, target: opponent(), kind: g.kind, x: g.x, y: g.y, group: gid, result: null, sunk: null, createdAt: serverTimestamp(),
    });
    if (patch) batch.update(doc(db, "games", gameId), { ...dotted(patch), updatedAt: serverTimestamp() });
    await batch.commit();
  } catch (e) { toast("Tir refusé : " + e.code); }
}

/** Animations de départ : torpilles, torpille qui file le long d'une ligne, ou onde sonar. */
function launchFx(which, group) {
  if (group[0].kind === "sonar") { sounds.place(); return; }
  if (group[0].kind === "line" || group[0].kind === "col") sounds.torpedo(); else sounds.fire();
  if (group[0].kind === "line") return lineTorpedo(which, group[0].y);
  if (group[0].kind === "col") return lineTorpedo(which, group[0].x, true);
  group.forEach((g, i) => setTimeout(() => torpedo(which, g.x, g.y), i * 70));
}

// ---------- Armes spéciales ----------
let armed = null, usedSpecial = false;
const specialOn = () => $("chk-special").checked;
$("chk-special").checked = localStorage.getItem("tc-special") === "1";
$("chk-special").onchange = (e) => localStorage.setItem("tc-special", e.target.checked ? "1" : "0");
const sunkOf = (uid) => new Set(shots.filter((s) => s.target === uid && s.sunk).map((s) => s.sunk.id));
const turnNo = (uid) => game?.turns?.[uid] ?? 0;
const cooldownOf = (uid) => G.cooldownLeft(game?.weapons?.[uid], turnNo(uid));
const weaponReadyFor = (uid, wid) => G.weaponReady(wid, game?.weapons?.[uid], sunkOf(uid), turnNo(uid));
/** Champs de partie à modifier quand un joueur utilise une arme. */
function useWeaponPatch(uid, wid) {
  usedSpecial = uid === me.uid ? true : usedSpecial;
  const w = { ...(game.weapons?.[uid] || {}) }; w[wid] = (w[wid] || 0) - 1; w.cd = turnNo(uid);
  const patch = { weapons: { ...game.weapons, [uid]: w } };
  if (wid === "jam") patch.jam = game.players.find((p) => p !== uid);
  if (wid === "precision") patch.bonus = uid;
  return patch;
}
// Firestore : on ne modifie que les champs utiles (weapons.uid, jam, bonus)
function dotted(patch) {
  const o = {};
  for (const [k, v] of Object.entries(patch)) {
    if (k === "weapons") for (const [u, w] of Object.entries(v)) { if (u === me.uid) o[`weapons.${u}`] = w; }
    else o[k] = v;
  }
  return o;
}
// ---------- Visée des armes : aperçu de la zone, puis « Tirer » pour valider ----------
let aim = null, lineDir = "row";
function aimCells(wid, x, y) {
  if (wid === "salvo") return G.salvoCells(x, y);
  if (wid === "sonar") return G.zone3(x, y);
  if (wid === "line") return [...Array(G.SIZE).keys()].map((i) => (lineDir === "col" ? [x, i] : [i, y]));
  return [[x, y]];
}
function renderAim() {
  const el = $("board-enemy");
  el.querySelectorAll(".aim, .aim-center").forEach((c) => c.classList.remove("aim", "aim-center"));
  const bar = $("aim-bar");
  bar.hidden = !armed;
  if (!armed) return;
  $("aim-dir").hidden = armed !== "line";
  $("aim-dir").innerHTML = lineDir === "col" ? "⬇️ Colonne" : "➡️ Ligne";
  const w = G.weapon(armed);
  if (!aim) {
    $("aim-label").textContent = `${w.icon} ${w.name} : touche ou glisse sur la grille pour viser`;
    $("aim-fire").disabled = true; return;
  }
  const done = cellMarks(shots.filter((s) => s.by === me.uid));
  const cells = aimCells(armed, aim.x, aim.y);
  for (const [a, b] of cells) el.querySelector(`.cell[data-x="${a}"][data-y="${b}"]`)?.classList.add("aim");
  if (armed !== "line") el.querySelector(`.cell[data-x="${aim.x}"][data-y="${aim.y}"]`)?.classList.add("aim-center");
  const where = armed === "line" ? (lineDir === "col" ? `colonne ${G.LETTERS[aim.x]}` : `ligne ${aim.y + 1}`) : G.label(aim.x, aim.y);
  $("aim-label").textContent = `${w.icon} ${w.name} → ${where}`;
  $("aim-fire").disabled = armed === "salvo" && cells.every(([a, b]) => done.has(G.key(a, b)));
}
function setAim(x, y) {
  if (!armed || x == null) return;
  if (aim?.x === x && aim?.y === y) return;
  aim = { x, y }; renderAim();
}
// Glisser le doigt sur la grille déplace la visée sans faire défiler la page
const cellAt = (e) => { const c = document.elementFromPoint(e.clientX, e.clientY)?.closest?.("#board-enemy .cell"); return c ? [+c.dataset.x, +c.dataset.y] : [null, null]; };
let aiming = false;
$("board-enemy").addEventListener("pointerdown", (e) => { if (!armed) return; aiming = true; e.preventDefault(); setAim(...cellAt(e)); });
$("board-enemy").addEventListener("pointermove", (e) => { if (armed && aiming) { e.preventDefault(); setAim(...cellAt(e)); } });
addEventListener("pointerup", () => { aiming = false; });
addEventListener("pointercancel", () => { aiming = false; });
$("aim-fire").onclick = () => { if (armed && aim) fire(aim.x, aim.y); };
$("aim-cancel").onclick = () => setArmed(null);
$("aim-dir").onclick = () => { lineDir = lineDir === "col" ? "row" : "col"; renderAim(); };

function setArmed(wid) {
  armed = wid; aim = null; lineDir = "row";
  renderAim();
  const fab = $("fab-weapons");
  fab.classList.toggle("armed", !!wid);
  fab.querySelector(".fab-ico").innerHTML = icon(wid || "zap");
  $("board-enemy").dataset.armed = wid || "";
  if (wid) $("ticker").textContent = "";
}
async function useInstant(wid) {
  const patch = useWeaponPatch(me.uid, wid);
  sounds.yourTurn();
  toast(wid === "jam" ? "📡 Brouillage lancé : l'adversaire passera son prochain tour" : "🎯 Tir bonus prêt : ton prochain tir raté ne te fera pas perdre la main", 3500);
  if (solo) return soloUpdate(patch);
  try { await updateDoc(doc(db, "games", gameId), { ...dotted(patch), updatedAt: serverTimestamp() }); } catch (e) { toast("Refusé : " + e.code); }
}

function renderWeapons() {
  const on = game?.special && game.status === "playing";
  $("fab-weapons").hidden = !on;
  if (!on) { $("weapons-panel").hidden = true; return; }
  const myTurn = canFire();
  const cd = armed ? 0 : cooldownOf(me.uid);
  let ready = 0;
  const list = $("weapons-list"); list.innerHTML = "";
  for (const w of G.WEAPONS) {
    const uses = game.weapons?.[me.uid]?.[w.id] ?? 0;
    const sunk = sunkOf(me.uid).has(w.slot);
    const ok = uses > 0 && !sunk;
    if (ok) ready++;
    const cooling = ok && cd > 0;
    const b = document.createElement("button");
    b.className = "weapon" + (ok && !cooling ? "" : " off") + (armed === w.id ? " sel" : "");
    const state = sunk ? "navire coulé" : uses <= 0 ? "épuisée" : cooling ? `×${uses} · ⏳${cd}` : `×${uses}`;
    b.innerHTML = `<span class="w-ico"></span><span class="w-txt"><b></b><small></small><small class="w-ship"></small></span><span class="w-uses"></span>`;
    b.querySelector(".w-ico").innerHTML = icon(w.id);
    b.querySelector("b").textContent = w.name;
    b.querySelector("small").textContent = w.desc;
    b.querySelector(".w-ship").textContent = shipName(w.slot, me.uid);
    b.querySelector(".w-uses").textContent = state;
    b.disabled = !ok || cooling || !myTurn || (usedSpecial && armed !== w.id);
    b.onclick = () => {
      $("weapons-panel").hidden = true;
      if (armed === w.id) return setArmed(null);
      if (w.target) setArmed(w.id); else useInstant(w.id);
    };
    list.append(b);
  }
  const tours = (n) => `${n} tour${n > 1 ? "s" : ""}`;
  $("weapons-cd").hidden = !(cd > 0 && ready > 0);
  $("weapons-cd").textContent = `⏳ Rechargement : ${usedSpecial && myTurn ? `armes bloquées pendant tes ${tours(cd)} suivants` : `encore ${tours(cd)} ${myTurn ? "(celui-ci compris)" : ""}`}`;
  $("weapons-hint").textContent = !myTurn ? "Attends ton tour pour utiliser une arme." : cd > 0 && ready > 0 ? "Armes en rechargement : tire normalement." : usedSpecial ? "Une seule arme spéciale par tour." : "Choisis une arme, puis touche la grille ennemie.";
  const cooling = cd > 0 && ready > 0;
  $("weapons-badge").textContent = cooling ? `⏳${cd}` : ready;
  $("weapons-badge").classList.toggle("low", ready === 0);
  $("weapons-badge").classList.toggle("cd", cooling);
  $("fab-weapons").classList.toggle("cooling", cooling);
  if (armed && (!myTurn || !weaponReadyFor(me.uid, armed))) setArmed(null);
}
// ---------- Armes de l'ennemi (infos publiques : usages, navire coulé, rechargement) ----------
function enemyWeapons() {
  const opp = opponent(), sunk = sunkOf(opp), cd = cooldownOf(opp);
  return G.WEAPONS.map((w) => {
    const uses = game?.weapons?.[opp]?.[w.id] ?? 0;
    const state = sunk.has(w.slot) ? "off" : uses <= 0 ? "used" : cd > 0 ? "cd" : "ok";
    const text = { off: "hors service (navire coulé)", used: "épuisée", cd: `en rechargement (${cd} tour${cd > 1 ? "s" : ""})`, ok: `disponible ×${uses}` }[state];
    return { w, uses, state, text };
  });
}
let enemyFocus = null;
function renderEnemyWeapons() {
  const on = game?.special && game.status === "playing" && !!opponent();
  $("fab-enemy").hidden = !on;
  if (!on) { $("enemy-panel").hidden = true; return; }
  const list = enemyWeapons();
  const alive = list.filter((i) => i.state === "ok" || i.state === "cd").length;
  $("enemy-badge").textContent = alive;
  $("enemy-badge").classList.toggle("low", alive === 0);
  $("enemy-summary").textContent = alive ? `Il lui reste ${alive} arme${alive > 1 ? "s" : ""} sur ${list.length}` + (list.some((i) => i.state === "cd") ? ", en rechargement pour l'instant." : ".") : "Il n'a plus aucune arme spéciale.";
  const el = $("enemy-list"); el.innerHTML = "";
  for (const { w, state, text } of list) {
    const d = document.createElement("div");
    d.className = "weapon e-" + state + (state === "ok" ? "" : " off") + (enemyFocus === w.slot ? " sel" : "");
    d.innerHTML = `<span class="w-ico"></span><span class="w-txt"><b></b><small></small><small class="w-ship"></small></span><span class="w-uses"></span>`;
    d.querySelector(".w-ico").innerHTML = icon(w.id);
    d.querySelector("b").textContent = w.name;
    d.querySelector("small").textContent = w.desc;
    d.querySelector(".w-ship").textContent = shipName(w.slot, opponent());
    d.querySelector(".w-uses").textContent = text;
    el.append(d);
  }
}
function openEnemyPanel(slot = null) {
  enemyFocus = slot; renderEnemyWeapons();
  $("weapons-panel").hidden = true; $("enemy-panel").hidden = false;
  if (slot) $("enemy-list").querySelector(".sel")?.scrollIntoView({ block: "nearest" });
}
$("fab-enemy").onclick = (e) => { e.stopPropagation(); if ($("enemy-panel").hidden) openEnemyPanel(); else $("enemy-panel").hidden = true; };
document.addEventListener("click", (e) => { if (!$("enemy-panel").contains(e.target) && !$("fab-enemy").contains(e.target)) $("enemy-panel").hidden = true; });

$("fab-weapons").onclick = (e) => {
  e.stopPropagation(); unlock();
  if (armed) { setArmed(null); return; }
  renderWeapons(); $("enemy-panel").hidden = true;
  $("weapons-panel").hidden = !$("weapons-panel").hidden;
};
document.addEventListener("click", (e) => { if (!$("weapons-panel").contains(e.target) && !$("fab-weapons").contains(e.target)) $("weapons-panel").hidden = true; });

// ---------- Sauvegarde de la partie contre l'IA ----------
// Sur l'appareil (localStorage) et, si je suis connecté, dans mon compte (Firestore) pour la reprendre ailleurs.
const SOLO_KEY = "tc-solo";
function soloState() {
  return {
    v: 1, savedAt: Date.now(), uid: me.uid,
    level: solo.level, cpuNation: solo.cpuNation, myNation,
    game: { players: game.players, names: game.names, status: game.status, ready: game.ready, turn: game.turn, winner: game.winner,
      special: !!game.special, weapons: game.weapons || {}, turns: game.turns || {}, jam: game.jam || null, bonus: game.bonus || null },
    shots: shots.filter((s) => s.result != null),
    myFleet: myFleet ? G.encodeFleet(myFleet) : null,
    oppFleet: G.encodeFleet(oppFleet),
  };
}
let cloudTimer = null;
function saveSolo() {
  if (!solo || !game) return;
  if (game.status === "finished") { clearSolo(); return; }
  const st = soloState();
  try { localStorage.setItem(SOLO_KEY, JSON.stringify(st)); } catch {}
  if (!me.guest) {
    clearTimeout(cloudTimer);
    cloudTimer = setTimeout(() => setDoc(doc(db, "users", me.uid, "solo", "current"), { data: JSON.stringify(st), savedAt: st.savedAt }).catch(() => {}), 800);
  }
  renderGameList();
}
function clearSolo() {
  localStorage.removeItem(SOLO_KEY);
  if (me && !me.guest) deleteDoc(doc(db, "users", me.uid, "solo", "current")).catch(() => {});
  renderGameList();
}
function loadSolo() {
  try {
    const st = JSON.parse(localStorage.getItem(SOLO_KEY) || "null");
    if (st?.game?.names?.cpu) st.game.names.cpu = st.game.names.cpu.replace("L'ordi", "L'IA"); // anciennes sauvegardes
    return st && st.v === 1 && st.game.status !== "finished" ? st : null;
  } catch { return null; }
}
/** Récupère la sauvegarde du compte si elle est plus récente que celle de l'appareil. */
async function syncSoloFromCloud() {
  try {
    const d = await getDoc(doc(db, "users", me.uid, "solo", "current"));
    if (!d.exists()) return;
    const local = loadSolo();
    if (!local || d.data().savedAt > local.savedAt) localStorage.setItem(SOLO_KEY, d.data().data);
  } catch {}
}
function resumeSolo(st) {
  if (!st) return quickSolo();
  // la partie a pu être commencée en invité ou sur un autre compte : on remplace l'ancien identifiant
  const old = st.uid, id = (u) => (u === old ? me.uid : u);
  leaveGame();
  solo = { level: st.level, cpuNation: st.cpuNation };
  myNation = st.myNation || myNation;
  gameId = "solo";
  history.pushState({}, "", location.pathname);
  show("screen-game");
  $("log").innerHTML = "";
  shots = st.shots.map((s) => ({ ...s, by: id(s.by), target: id(s.target) }));
  usedSpecial = false; armed = null;
  seenResults = new Set(shots.map((s) => s.id)); resolving = new Set(); firstShotsLoad = false;
  myFleet = st.myFleet ? G.decodeFleet(st.myFleet) : null;
  oppFleet = G.decodeFleet(st.oppFleet);
  placing = []; selected = null; lastStatus = lastTurn = null;
  game = null;
  const g = st.game;
  const ready = {}; for (const [k, v] of Object.entries(g.ready || {})) ready[id(k)] = v;
  const names = {}; for (const [k, v] of Object.entries(g.names || {})) names[id(k)] = k === old ? me.displayName || "Toi" : v;
  shots.forEach(addLog);
  const weapons = {}; for (const [k, v] of Object.entries(g.weapons || {})) weapons[id(k)] = v;
  const turns = {}; for (const [k, v] of Object.entries(g.turns || {})) turns[id(k)] = v;
  soloUpdate({ ...g, players: g.players.map(id), names, ready, turn: id(g.turn), winner: id(g.winner), weapons, turns, jam: id(g.jam) ?? null, bonus: id(g.bonus) ?? null });
  toast("Partie reprise ⚓");
}

// ---------- Mode solo contre l'IA (tout se passe sur l'appareil, sans réseau) ----------
let solo = null, cpuTimer = null;
const CPU_NAMES = { facile: "L'IA (facile)", normal: "L'IA", difficile: "L'IA (difficile)" };

function startSolo(level, special = specialOn()) {
  unlock();
  leaveGame();
  solo = { level, cpuNation: cpuNation === myNation ? (myNation === "ru" ? "us" : "ru") : cpuNation };
  gameId = "solo";
  history.pushState({}, "", location.pathname);
  show("screen-game");
  $("log").innerHTML = "";
  seenResults = new Set(); resolving = new Set(); firstShotsLoad = false;
  placing = []; selected = G.FLEET[0].id; lastStatus = lastTurn = null;
  oppFleet = G.randomFleet();
  game = null;
  soloUpdate({
    players: [me.uid, "cpu"],
    names: { [me.uid]: me.displayName || "Toi", cpu: CPU_NAMES[level] },
    status: "placing", ready: { cpu: true }, turn: null, winner: null,
    special, weapons: special ? { [me.uid]: G.initialWeapons(), cpu: G.initialWeapons() } : {}, jam: null, bonus: null,
  });
}

function soloUpdate(patch) {
  const g = { ...(game || {}), ...patch };
  onGame(g);
  saveSolo();
  if (g.turn !== "cpu" && solo) solo.cpuUsed = false;
  if (g.status === "playing" && g.turn === "cpu") {
    clearTimeout(cpuTimer);
    cpuTimer = setTimeout(cpuPlay, (autoFleetOn() && !layerIsOpen() ? 1900 : 1100) + Math.random() * 600);
  }
}

function cpuPlay() {
  if (!solo || game?.status !== "playing" || game.turn !== "cpu") return;
  const mine = shots.filter((s) => s.by === "cpu");
  const marks = cellMarks(mine);
  const known = [...marks.values()].map((s) => ({ x: s.x, y: s.y, result: s.result, sunkCells: s.sunk ? G.decodeFleet([s.sunk])[0].cells : null }));
  const hitKeys = new Set(marks.keys());
  const remaining = myFleet.filter((f) => !f.cells.every(([x, y]) => hitKeys.has(G.key(x, y)))).map((f) => f.cells.length);
  const { x, y } = G.cpuPickShot(known, solo.level, remaining);
  let group = [{ kind: "shot", x, y }];
  // L'IA se sert aussi de ses armes (une par tour)
  if (game.special && !solo.cpuUsed) {
    const ready = (w) => weaponReadyFor("cpu", w);
    const hunting = known.some((k) => k.result === "hit" && !k.sunkCells);
    const r = Math.random();
    let wid = null;
    if (ready("salvo") && hunting && r < 0.5) { wid = "salvo"; group = G.salvoCells(x, y).filter(([a, b]) => !hitKeys.has(G.key(a, b))).map(([a, b]) => ({ kind: "shot", x: a, y: b })); }
    else if (ready("jam") && r < 0.15) wid = "jam";
    else if (ready("precision") && r < 0.3) wid = "precision";
    else if (ready("line") && !hunting && r < 0.4) { wid = "line"; group = [{ kind: "line", x: 0, y }]; }
    if (wid) {
      solo.cpuUsed = true;
      game = { ...game, ...useWeaponPatch("cpu", wid) };
      const w = G.weapon(wid);
      toast(`🤖 L'IA utilise ${w.icon} ${w.name}${wid === "jam" ? " : tu passeras ton prochain tour" : ""}`, 3000);
    }
  }
  launchFx("me", group);
  soloAction("cpu", group);
}

/** Tir (ou groupe de tirs) en solo : on montre les obus en vol, puis on résout. */
function soloAction(by, group) {
  const target = by === "cpu" ? me.uid : "cpu";
  const fleet = by === "cpu" ? myFleet : oppFleet;
  const gid = Math.random().toString(36).slice(2, 10);
  const pend = group.map((g, i) => ({ id: `s${shots.length + i}-${gid}`, by, target, kind: g.kind, x: g.x, y: g.y, group: gid, result: null, sunk: null }));
  const prior = new Set([...cellMarks(shots.filter((s) => s.by === by)).keys()]);
  shots = [...shots, ...pend];
  renderAll();
  setTimeout(() => {
    if (!solo) return;
    const r = G.resolveGroup(fleet, prior, pend);
    const done = pend.map((p, i) => ({ ...p, x: r.results[i].x, y: r.results[i].y, result: r.results[i].result, count: r.results[i].count ?? null,
      sunk: r.results[i].ship ? G.encodeFleet([r.results[i].ship])[0] : null }));
    const ids = new Set(pend.map((p) => p.id));
    shots = shots.filter((s) => !ids.has(s.id)).concat(done);
    done.forEach((d, i) => { seenResults.add(d.id); setTimeout(() => announce(d), i * 120); });
    const sonarOnly = pend.every((p) => p.kind === "sonar");
    soloUpdate(G.turnAfter(game, by, target, { ...r, sonarOnly }));
  }, pend[0].kind === "line" || pend[0].kind === "col" ? 900 : 650);
}

$("btn-solo").onclick = () => {
  if (loadSolo() && !confirmReplace()) return;
  localStorage.setItem("tc-level", $("cpu-level").value);
  startSolo($("cpu-level").value);
};
// Une seule partie contre l'IA à la fois : on prévient avant d'écraser celle en cours
function confirmReplace() {
  const b = $("btn-solo"), small = b.querySelector("small");
  if (b.dataset.confirm) { delete b.dataset.confirm; small.textContent = "avec ou sans compte"; b.classList.remove("warn"); return true; }
  b.dataset.confirm = "1"; b.classList.add("warn"); small.textContent = "⚠️ remplace ta partie en cours : touche encore";
  return false;
}
$("cpu-level").value = localStorage.getItem("tc-level") || "normal";
$("cpu-level").onchange = (e) => localStorage.setItem("tc-level", e.target.value);

/** Partie rapide contre l'IA : flotte placée au hasard, il suffit de valider. */
function quickSolo() {
  startSolo(localStorage.getItem("tc-level") || "normal");
}
$("menu-quick").onclick = () => { setMenu(false); quickSolo(); };
$("btn-replay").onclick = () => (solo ? quickSolo() : $("btn-back").onclick());

// ---------- Menu ☰ ----------
function setMenu(open) {
  $("menu").classList.toggle("open", open);
  $("menu").setAttribute("aria-hidden", open ? "false" : "true");
  $("menu-backdrop").hidden = !open;
}
$("btn-menu").onclick = () => { unlock(); setMenu(!$("menu").classList.contains("open")); };
$("btn-close-menu").onclick = () => setMenu(false);
$("menu-backdrop").onclick = () => setMenu(false);
$("menu-home").onclick = () => { setMenu(false); $("btn-back").onclick(); };
$("menu-new").onclick = () => { setMenu(false); $("btn-new").onclick(); };
$("btn-invite").onclick = () => setMenu(true);

// ---------- Placement ----------
// Réserve : navires pas encore posés (on en choisit un, puis on touche une case)
function buildPicker() {
  const p = $("fleet-picker"); p.innerHTML = "";
  const left = G.FLEET.filter((f) => !placing.some((s) => s.id === f.id));
  if (left.length && !left.some((f) => f.id === selected)) selected = left[0].id;
  for (const f of left) {
    const b = document.createElement("button");
    b.innerHTML = `<span class="pips">${"<i></i>".repeat(f.size)}</span>`;
    b.append(shipInfo(myNation, f.id).name);
    b.title = shipInfo(myNation, f.id).label;
    b.className = f.id === selected ? "sel" : "";
    b.onclick = () => { selected = f.id; selShip = null; sounds.place(); renderAll(); };
    p.append(b);
  }
  p.hidden = !left.length;
  $("place-hint").textContent = left.length
    ? `Choisis un bateau ci-dessous puis touche une case (${horizontal ? "horizontal" : "vertical"})`
    : selShip ? "Bateau sélectionné : pivote-le ou retire-le" : "Touche un bateau pour le pivoter ou le retirer · appui long pour le déplacer";
  $("btn-ready").disabled = !G.validateFleet(placing);
  $("btn-remove").hidden = !selShip;
  $("orient").textContent = selShip || !left.length ? "Pivoter" : horizontal ? "Horizontal" : "Vertical";
}
/** Pivote un navire posé autour de sa première case ; on le décale si besoin pour qu'il rentre. */
function rotateShip(id) {
  const ship = placing.find((s) => s.id === id); if (!ship) return false;
  const horiz = ship.cells.length < 2 || ship.cells[0][1] === ship.cells[1][1];
  const [x0, y0] = ship.cells[0], n = ship.cells.length, others = placing.filter((s) => s !== ship);
  for (let k = 0; k < n; k++) {
    const x = horiz ? x0 : x0 - k, y = horiz ? y0 - k : y0;
    if (x < 0 || y < 0) continue;
    const cells = G.shipCells(x, y, n, !horiz);
    if (G.canPlace(others, cells, id)) { placing = others.concat({ id, cells }); return true; }
  }
  return false;
}
$("btn-rotate").onclick = () => {
  if (selShip) { if (rotateShip(selShip)) sounds.place(); else { sounds.invalid(); toast("Pas la place pour le pivoter ici"); } }
  else { horizontal = !horizontal; sounds.place(); }
  renderAll();
};
$("btn-remove").onclick = () => { placing = placing.filter((s) => s.id !== selShip); selected = selShip; selShip = null; sounds.place(); renderAll(); };
$("btn-random").onclick = () => { placing = G.randomFleet(); selected = null; selShip = null; sounds.place(); renderAll(); };
$("btn-ready").onclick = async () => {
  if (!G.validateFleet(placing)) return;
  if (solo) {
    myFleet = placing.map((s) => ({ ...s }));
    soloUpdate({ ready: { [me.uid]: true, cpu: true }, status: "playing", turn: Math.random() < 0.5 ? me.uid : "cpu" });
    sounds.place();
    return;
  }
  $("btn-ready").disabled = true;
  try {
    await setDoc(doc(db, "games", gameId, "boards", me.uid), { ships: G.encodeFleet(placing) });
    myFleet = placing.map((s) => ({ ...s }));
    const ref = doc(db, "games", gameId);
    await runTransaction(db, async (tx) => {
      const g = (await tx.get(ref)).data();
      const ready = { ...g.ready, [me.uid]: true };
      const upd = { [`ready.${me.uid}`]: true, [`nations.${me.uid}`]: myNation, updatedAt: serverTimestamp() };
      if (g.players.length === 2 && g.players.every((p) => ready[p])) {
        upd.status = "playing";
        upd.turn = g.players[Math.random() < 0.5 ? 0 : 1];
      }
      tx.update(ref, upd);
    });
    sounds.place();
  } catch (e) { toast("Erreur : " + e.code); $("btn-ready").disabled = false; }
};

function placeAt(x, y) {
  const existing = placing.find((s) => s.cells.some(([cx, cy]) => cx === x && cy === y));
  // toucher un bateau le sélectionne (ou le désélectionne)
  if (existing) { selShip = selShip === existing.id ? null : existing.id; sounds.place(); renderAll(); return; }
  if (selShip) { selShip = null; renderAll(); return; }
  const f = G.FLEET.find((f) => f.id === selected && !placing.some((s) => s.id === f.id));
  if (!f) return;
  const cells = G.shipCells(x, y, f.size, horizontal);
  if (!G.canPlace(placing, cells, f.id)) { sounds.invalid(); return; }
  placing = placing.filter((s) => s.id !== f.id).concat({ id: f.id, cells });
  sounds.place();
  selected = G.FLEET.find((ff) => !placing.some((s) => s.id === ff.id))?.id ?? null;
  renderAll();
}

// ---------- Rendu ----------
function renderAll() {
  if (!game) return;
  const isPlacing = !$("placement").hidden;
  if (isPlacing) buildPicker();
  renderMine(isPlacing);
  renderEnemy();
}

function grid(el, cellFn) {
  el.innerHTML = "";
  el.append(Object.assign(document.createElement("div"), { className: "lbl" }));
  for (let x = 0; x < G.SIZE; x++) el.append(Object.assign(document.createElement("div"), { className: "lbl", textContent: G.LETTERS[x] }));
  for (let y = 0; y < G.SIZE; y++) {
    el.append(Object.assign(document.createElement("div"), { className: "lbl", textContent: y + 1 }));
    for (let x = 0; x < G.SIZE; x++) {
      const c = document.createElement("div");
      c.className = "cell"; c.dataset.x = x; c.dataset.y = y;
      cellFn(c, x, y); el.append(c);
    }
  }
}

function renderMine(isPlacing) {
  const fleet = isPlacing ? placing : myFleet || [];
  const shipSet = new Set(fleet.flatMap((s) => s.cells.map(([x, y]) => G.key(x, y))));
  const incoming = cellMarks(shots.filter((s) => s.target === me.uid));
  const last = shots.filter((s) => s.target === me.uid && s.kind !== "sonar").at(-1);
  const el = $("board-me");
  grid(el, (c, x, y) => {
    const k = G.key(x, y), s = incoming.get(k);
    if (shipSet.has(k)) c.classList.add("ship");
    if (s && s.result !== "miss" && shipSet.has(k)) c.classList.add("onship");
    if (s?.result === "miss") c.classList.add("miss");
    if (s?.result === "hit" || s?.result === "sunk") c.classList.add("hit");
    if (s && s.result == null) c.classList.add("pending");
    if (last && last.x === x && last.y === y) c.classList.add("last");
    if (isPlacing) {
      c.onclick = () => { if (suppressClick) { suppressClick = false; return; } placeAt(x, y); };
      c.onpointerenter = (e) => { if (e.pointerType === "mouse") { hoverCell = [x, y]; updatePreview(); } };
    }
  });
  el.onpointerleave = isPlacing ? () => { hoverCell = null; updatePreview(); } : null;
  if (isPlacing) updatePreview();
  const sunkMine = shots.filter((s) => s.target === me.uid && s.result === "sunk").length;
  const alive = G.FLEET.length - sunkMine;
  $("fab-badge").textContent = `${alive}/${G.FLEET.length}`;
  $("fab-badge").classList.toggle("low", alive <= 2);
  const mySunk = new Set(shots.filter((s) => s.target === me.uid && s.sunk).map((s) => s.sunk.id));
  fleetStatus($("my-fleet"), mySunk, me.uid);
  drawShips("ships-me", fleet.map((ship) => ({ ship, nationId: nationOf(me.uid), cls: mySunk.has(ship.id) ? "sunk" : "" })), me.uid);
  drawSonar("ships-me", shots.filter((s) => s.target === me.uid));
}

// Aperçu du navire sous la souris (sans reconstruire la grille)
function updatePreview() {
  const el = $("board-me");
  el.querySelectorAll(".preview").forEach((c) => c.classList.remove("preview", "bad"));
  if (drag) { const { cells, bad } = dragCells(); for (const [x, y] of cells) el.querySelector(`[data-x="${x}"][data-y="${y}"]`)?.classList.add("preview", ...(bad ? ["bad"] : [])); return; }
  if (!hoverCell || !selected || $("placement").hidden) return;
  const f = G.FLEET.find((f) => f.id === selected);
  const cells = G.shipCells(hoverCell[0], hoverCell[1], f.size, horizontal);
  const bad = !G.canPlace(placing, cells, f.id);
  for (const [x, y] of cells) el.querySelector(`[data-x="${x}"][data-y="${y}"]`)?.classList.add("preview", ...(bad ? ["bad"] : []));
}

// ---------- Appui long : soulever un navire et le faire glisser (aperçu vert / rouge) ----------
let drag = null, pressTimer = null, pressStart = null, suppressClick = false;
const LONG_PRESS = 350;
function dragCells() {
  const ox = drag.horiz ? drag.grab : 0, oy = drag.horiz ? 0 : drag.grab;
  let x = drag.at[0] - ox, y = drag.at[1] - oy;
  // on garde le navire dans la grille
  x = Math.max(0, Math.min(x, G.SIZE - (drag.horiz ? drag.size : 1)));
  y = Math.max(0, Math.min(y, G.SIZE - (drag.horiz ? 1 : drag.size)));
  const cells = G.shipCells(x, y, drag.size, drag.horiz);
  return { cells, bad: !G.canPlace(placing, cells, drag.id) };
}
const meCellAt = (e) => { const c = document.elementFromPoint(e.clientX, e.clientY)?.closest?.("#board-me .cell"); return c ? [+c.dataset.x, +c.dataset.y] : null; };
$("board-me").addEventListener("pointerdown", (e) => {
  if ($("placement").hidden || !game) return;
  const at = meCellAt(e); if (!at) return;
  pressStart = { x: e.clientX, y: e.clientY };
  clearTimeout(pressTimer);
  pressTimer = setTimeout(() => {
    const ship = placing.find((s) => s.cells.some(([a, b]) => a === at[0] && b === at[1]));
    if (ship) {
      const horiz = ship.cells.length < 2 || ship.cells[0][1] === ship.cells[1][1];
      const grab = ship.cells.findIndex(([a, b]) => a === at[0] && b === at[1]);
      drag = { id: ship.id, size: ship.cells.length, horiz, grab, at, orig: ship };
      placing = placing.filter((s) => s !== ship);
    } else {
      const f = G.FLEET.find((f) => f.id === selected); if (!f) return;
      drag = { id: f.id, size: f.size, horiz: horizontal, grab: 0, at, orig: null };
    }
    navigator.vibrate?.(15); sounds.place();
    $("board-me").classList.add("dragging");
    renderAll();
  }, LONG_PRESS);
});
addEventListener("pointermove", (e) => {
  if (drag) { e.preventDefault(); const at = meCellAt(e); if (at && (at[0] !== drag.at[0] || at[1] !== drag.at[1])) { drag.at = at; updatePreview(); } return; }
  if (pressTimer && pressStart && Math.hypot(e.clientX - pressStart.x, e.clientY - pressStart.y) > 10) { clearTimeout(pressTimer); pressTimer = null; }
}, { passive: false });
function endDrag(cancel) {
  clearTimeout(pressTimer); pressTimer = null;
  if (!drag) return;
  const { cells, bad } = dragCells();
  if (!cancel && !bad) { placing = placing.filter((s) => s.id !== drag.id).concat({ id: drag.id, cells }); sounds.place(); selected = G.FLEET.find((ff) => !placing.some((s) => s.id === ff.id))?.id ?? null; }
  else { if (drag.orig) placing = placing.concat(drag.orig); sounds.invalid(); }
  drag = null; suppressClick = true; setTimeout(() => (suppressClick = false), 400);
  $("board-me").classList.remove("dragging");
  renderAll();
}
addEventListener("pointerup", () => endDrag(false));
addEventListener("pointercancel", () => endDrag(true));
$("board-me").addEventListener("contextmenu", (e) => { if (!$("placement").hidden) e.preventDefault(); });

// Navires en train de couler : clé "cible:navire" → instant de départ de l'animation
const sinkingAt = new Map();
const SINK_MS = 2600;
/** Dessine les navires (silhouettes SVG) par-dessus une grille. */
function drawShips(layerId, list, owner) {
  const el = $(layerId); el.innerHTML = "";
  for (const { ship, nationId, cls } of list) {
    const xs = ship.cells.map((c) => c[0]), ys = ship.cells.map((c) => c[1]);
    const vertical = ship.cells.length > 1 && xs.every((v) => v === xs[0]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys), n = ship.cells.length;
    const info = shipInfo(nationId, ship.id);
    const d = document.createElement("div");
    d.className = "ship-svg " + (cls || "") + (layerId === "ships-me" && !$("placement").hidden && ship.id === selShip ? " picked" : "");
    d.title = info.label;
    d.style.gridColumn = `${x0 + 2} / span ${vertical ? 1 : n}`;
    d.style.gridRow = `${y0 + 2} / span ${vertical ? n : 1}`;
    d.innerHTML = shipSVG(info.kind, n, vertical, nation(nationId).hull);
    const t0 = sinkingAt.get(`${owner}:${ship.id}`);
    if (cls === "sunk" && t0 !== undefined && performance.now() - t0 < SINK_MS + 1500) {
      // l'animation reprend là où elle en était si la grille est redessinée
      d.classList.add("sinking");
      d.style.setProperty("--t", `${t0 - performance.now()}ms`);
      let b = "";
      for (let i = 0; i < 10; i++) b += `<span class="bubble" style="left:${10 + Math.random() * 80}%;top:${20 + Math.random() * 60}%;--d:${Math.random() * 1600}ms;--s:${4 + Math.random() * 6}px"></span>`;
      d.insertAdjacentHTML("beforeend", `<span class="swirl"></span>${b}`);
    }
    el.append(d);
  }
}

function renderEnemy() {
  const mine = shots.filter((s) => s.by === me.uid);
  const byCell = cellMarks(mine);
  const sunkCells = new Set(mine.filter((s) => s.sunk).flatMap((s) => G.decodeFleet([s.sunk])[0].cells.map(([x, y]) => G.key(x, y))));
  const reveal = new Set((game?.status === "finished" ? oppFleet || [] : []).flatMap((s) => s.cells.map(([x, y]) => G.key(x, y))));
  const last = [...byCell.values()].filter((s) => !s.trail).at(-1);
  const el = $("board-enemy");
  el.classList.toggle("can-fire", canFire());
  grid(el, (c, x, y) => {
    const k = G.key(x, y), s = byCell.get(k);
    if (!s) { c.classList.add("free"); if (reveal.has(k)) c.classList.add("reveal"); c.onclick = () => { if (!armed) fire(x, y); }; return; }
    if (s.result == null) c.classList.add("pending");
    else if (s.result === "miss") c.classList.add("miss");
    else c.classList.add(sunkCells.has(k) ? "sunk" : "hit", "hit");
    if (last === s) c.classList.add("last");
  });
  renderAim();
  const opp = opponent();
  const sunkShips = mine.filter((s) => s.sunk).map((s) => G.decodeFleet([s.sunk])[0]);
  const sunkIds = new Set(sunkShips.map((s) => s.id));
  const ghosts = game?.status === "finished" ? (oppFleet || []).filter((s) => !sunkIds.has(s.id)) : [];
  drawShips("ships-enemy", [
    ...sunkShips.map((ship) => ({ ship, nationId: nationOf(opp), cls: "sunk" })),
    ...ghosts.map((ship) => ({ ship, nationId: nationOf(opp), cls: "ghost" })),
  ], opp);
  fleetStatus($("enemy-fleet"), sunkIds, opp);
  drawSonar("ships-enemy", mine);
  renderWeapons();
  renderEnemyWeapons();
}

/** Zones scannées au sonar : cadre 3×3 avec le nombre de cases de navire trouvées. */
function drawSonar(layerId, list) {
  // Torpilles ligne / colonne : on garde affiché le trajet balayé (jusqu'au navire touché)
  for (const s of list) {
    if ((s.kind !== "line" && s.kind !== "col") || s.result == null) continue;
    const d = document.createElement("div");
    const col = s.kind === "col", end = col ? s.y : s.x;
    d.className = "torp-zone " + (col ? "v " : "h ") + (s.result === "miss" ? "miss" : "hit");
    if (col) { d.style.gridColumn = `${s.x + 2}`; d.style.gridRow = `2 / ${end + 3}`; }
    else { d.style.gridRow = `${s.y + 2}`; d.style.gridColumn = `2 / ${end + 3}`; }
    d.innerHTML = `<span>${col ? "⬇" : "➡"}</span>`;
    $(layerId).append(d);
    // les cases balayées restent surlignées sur la grille
    const board = $(layerId.replace("ships-", "board-"));
    for (let i = 0; i <= end; i++) board.querySelector(col ? `.cell[data-x="${s.x}"][data-y="${i}"]` : `.cell[data-x="${i}"][data-y="${s.y}"]`)?.classList.add("swept", col ? "sv" : "sh");
  }
  for (const s of list) {
    if (s.kind !== "sonar" || s.result == null) continue;
    const z = G.zone3(s.x, s.y), xs = z.map((c) => c[0]), ys = z.map((c) => c[1]);
    const d = document.createElement("div");
    d.className = "sonar-zone" + (s.count ? " found" : "");
    d.style.gridColumn = `${Math.min(...xs) + 2} / ${Math.max(...xs) + 3}`;
    d.style.gridRow = `${Math.min(...ys) + 2} / ${Math.max(...ys) + 3}`;
    d.innerHTML = `<span>${s.count}</span>`;
    $(layerId).append(d);
  }
}

$("btn-share-code").onclick = () => $("btn-share").onclick();
$("btn-share").onclick = async () => {
  const url = $("invite-link").value;
  const code = gameId?.length <= 6 ? ` Code de la partie : ${gameId}` : "";
  if (navigator.share) { try { await navigator.share({ title: "Touché Coulé", text: "Viens jouer à la bataille navale contre moi !" + code, url }); } catch {} }
  else { await navigator.clipboard.writeText(url); toast("Lien copié !"); }
};

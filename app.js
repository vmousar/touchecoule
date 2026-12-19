import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  getFirestore, doc, collection, addDoc, setDoc, getDoc, onSnapshot, query, where, orderBy,
  runTransaction, serverTimestamp, deleteDoc,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js?v=6";
import * as G from "./game.js?v=6";
import { sounds, toggleMute, isMuted, unlock } from "./sounds.js?v=6";
import { NATIONS, nation, shipInfo } from "./nations.js?v=6";
import { shipSVG } from "./ships.js?v=6";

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
const refreshMute = () => ($("btn-mute").textContent = isMuted() ? "🔇" : "🔊");
refreshMute();
$("btn-mute").onclick = () => { toggleMute(); refreshMute(); };
document.addEventListener("pointerdown", unlock, { once: true });

let toastTimer;
function toast(msg, ms = 2500) {
  const t = $("toast"); t.textContent = msg; t.hidden = false;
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
$("menu-login").onclick = () => { setMenu(false); login(); };
$("btn-logout").onclick = () => { setMenu(false); leaveGame(); history.pushState({}, "", location.pathname); signOut(auth); };

let me = null;
let unsubList = null;
const GUEST = { uid: "moi", displayName: "Toi", photoURL: "", guest: true };
let autoOpen = true; // à l'ouverture : on file directement sur la grille ennemie
onAuthStateChanged(auth, (user) => {
  const wasGuestInSolo = me?.guest && solo;
  me = user || GUEST;
  const guest = !user;
  $("btn-logout").hidden = guest;
  $("menu-new").hidden = guest;
  $("menu-login").hidden = !guest;
  $("games-sec").hidden = guest;
  $("login-card").hidden = !guest;
  $("online-card").hidden = guest;
  $("me-photo").hidden = $("menu-photo").hidden = !user?.photoURL;
  if (user?.photoURL) $("me-photo").src = $("menu-photo").src = user.photoURL;
  $("menu-name").textContent = guest ? "Invité" : user.displayName || "Joueur";
  $("hello").textContent = `Bonjour ${firstName(me.displayName)} !`;
  if (guest) {
    unsubList?.(); unsubList = null;
    if (new URLSearchParams(location.search).get("partie")) { toast("Connecte-toi avec Google pour rejoindre cette partie.", 5000); show("screen-lobby"); return; }
    if (!gameId) quickSolo();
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
  sounds.place(); if (game) onGame({ ...game });
};
$("cpu-nation").onchange = (e) => { cpuNation = e.target.value; localStorage.setItem("tc-cpu-nation", cpuNation); };
/** Nation d'un joueur de la partie en cours. */
function nationOf(uid) {
  if (solo) return uid === "cpu" ? solo.cpuNation : myNation;
  if (uid === me?.uid && !game?.ready?.[uid]) return myNation;
  return game?.nations?.[uid] || "fr";
}

// ---------- Accueil ----------
function watchMyGames() {
  unsubList?.();
  unsubList = onSnapshot(query(collection(db, "games"), where("players", "array-contains", me.uid)), (snap) => {
    const games = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0));
    if (autoOpen) {
      autoOpen = false;
      const active = games.find((g) => g.status === "playing" && g.turn === me.uid) || games.find((g) => g.status !== "finished");
      if (active) openGame(active.id); else if (!gameId) quickSolo();
    }
    $("menu-dot").hidden = !games.some((g) => g.id !== gameId && g.status === "playing" && g.turn === me.uid);
    const ul = $("game-list"); ul.innerHTML = "";
    if (!games.length) { ul.innerHTML = '<li class="muted">Aucune partie pour l\'instant.</li>'; return; }
    for (const g of games) {
      const opp = g.players.find((p) => p !== me.uid);
      const li = document.createElement("li");
      const info = document.createElement("span");
      info.textContent = `${opp ? "vs " + firstName(g.names?.[opp]) : "En attente d'adversaire"} — ${statusLabel(g)}`;
      const open = document.createElement("button");
      open.className = "btn"; open.textContent = "Ouvrir";
      open.onclick = () => { setMenu(false); openGame(g.id); };
      li.append(info, open);
      if (g.players[0] === me.uid && g.status !== "playing") {
        const del = document.createElement("button");
        del.className = "link-btn"; del.textContent = "Supprimer";
        del.onclick = () => deleteDoc(doc(db, "games", g.id));
        li.append(del);
      }
      ul.append(li);
    }
  });
}
function statusLabel(g) {
  if (g.status === "waiting") return "invitation envoyée";
  if (g.status === "placing") return "placement des navires";
  if (g.status === "playing") return g.turn === me.uid ? "à toi de jouer !" : "au tour de l'adversaire";
  return g.winner === me.uid ? "gagnée 🏆" : "perdue";
}

$("btn-new").onclick = async () => {
  const ref = await addDoc(collection(db, "games"), {
    players: [me.uid],
    names: { [me.uid]: me.displayName || "Joueur" },
    nations: { [me.uid]: myNation },
    photos: { [me.uid]: me.photoURL || "" },
    status: "waiting", ready: {}, turn: null, winner: null,
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  openGame(ref.id);
};
$("form-join").onsubmit = (e) => {
  e.preventDefault();
  const v = $("join-code").value.trim();
  const id = v.match(/[?&]partie=([\w-]+)/)?.[1] || v;
  if (id) openGame(id);
};
$("btn-back").onclick = () => { leaveGame(); history.pushState({}, "", location.pathname); show("screen-lobby"); };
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
let placing = [], selected = G.FLEET[0].id, horizontal = true, hoverCell = null;
let lastStatus = null, lastTurn = null;

function leaveGame() {
  unsubGame?.(); unsubShots?.(); unsubGame = unsubShots = null;
  clearTimeout(cpuTimer); solo = null;
  stopListening();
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
  $("btn-invite").hidden = g.status !== "waiting";
  $("btn-replay").hidden = g.status !== "finished";
  $("btn-replay").textContent = solo ? "🔁 Rejouer" : "🏠 Nouvelle partie";
  if (g.status === "waiting") {
    const link = `${location.origin}${location.pathname}?partie=${gameId}`;
    $("invite-link").value = link; $("invite-code").textContent = gameId;
  }
  // Placement
  const needPlace = (g.status === "waiting" || g.status === "placing") && !g.ready?.[me.uid];
  $("placement").hidden = !needPlace;
  if (needPlace && !placing.length) { placing = myFleet ? myFleet.map((s) => ({ ...s })) : G.randomFleet(); selected = null; }

  const screen = $("screen-game");
  screen.classList.remove("phase-waiting", "phase-placing", "phase-playing", "phase-finished");
  screen.classList.add("phase-" + g.status);
  const inBattle = g.status === "playing" || g.status === "finished";
  $("fab-fleet").hidden = !inBattle;
  if (!inBattle) setLayer(false);
  $("btn-mic").hidden = !(g.status === "playing" && voiceSupported);

  // Statut
  const st = $("status"); st.classList.remove("myturn");
  if (g.status === "waiting") st.textContent = needPlace ? "En attente de l'adversaire… place tes navires en attendant." : "En attente de l'adversaire…";
  else if (g.status === "placing") st.textContent = needPlace ? "Place tes navires !" : "Prêt ! L'adversaire place ses navires…";
  else if (g.status === "playing") {
    if (g.turn === me.uid) { st.textContent = "🎯 À toi de tirer !"; st.classList.add("myturn"); }
    else st.textContent = solo ? "🤖 L'ordi vise…" : "⏳ L'adversaire vise…";
  } else if (g.status === "finished") {
    st.textContent = g.winner === me.uid ? "🏆 Victoire ! Tu as coulé toute sa flotte." : "💥 Défaite… ta flotte est au fond de l'eau.";
    if (prevStatus && prevStatus !== "finished") {
      (g.winner === me.uid ? sounds.win : sounds.lose)();
      say(g.winner === me.uid ? "Victoire !" : "Défaite.");
    }
    loadOpponentFleet();
  }

  if (g.status === "playing" && g.turn === me.uid && (prevTurn !== me.uid || prevStatus !== "playing") && prevStatus) {
    if (prevStatus !== "playing" || prevTurn) setTimeout(sounds.yourTurn, 900);
    if ($("chk-auto").checked) setTimeout(startListening, 1800);
  }
  if (g.turn !== me.uid) stopListening();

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
  if (!firstShotsLoad) for (const s of shots) if (!known.has(s.id) && s.target === me.uid && s.result == null) { sounds.fire(); setTimeout(() => torpedo("me", s.x, s.y)); }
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
function shipName(id, owner) { return id ? shipInfo(nationOf(owner), id).label : "navire"; }

function announce(s) {
  const mine = s.by === me.uid;
  ({ miss: sounds.miss, hit: sounds.hit, sunk: sounds.sunk })[s.result]();
  if (s.result === "sunk" && s.sunk) sinkingAt.set(`${s.target}:${s.sunk.id}`, performance.now() + 350);
  impact(mine ? "enemy" : "me", s.x, s.y, s.result);
  if (!mine && s.result !== "miss") { const f = $("fab-fleet"); f.classList.remove("hurt"); void f.offsetWidth; f.classList.add("hurt"); }
  $("ticker").textContent = `${mine ? "🎯 Toi" : (solo ? "🤖 " : "💣 ") + firstName(game?.names?.[s.by])} → ${G.label(s.x, s.y)} : ${RESULT_TEXT[s.result]}`;
  let text = `${G.label(s.x, s.y)} : ${RESULT_TEXT[s.result]}`;
  if (s.result === "sunk") text += ` ${mine ? "Tu as coulé le" : "Il a coulé ton"} ${shipName(s.sunk?.id, s.target)}.`;
  toast((mine ? "Ton tir " : "Son tir ") + text);
  setTimeout(() => say(`${spokenLabel(s.x, s.y)}, ${RESULT_TEXT[s.result].replace("!", "")}`), 700);
  addLog(s);
}
const spokenLabel = (x, y) => `${G.LETTERS[x]} ${y + 1}`;

function addLog(s) {
  const li = document.createElement("li");
  const who = s.by === me.uid ? "Toi" : firstName(game?.names?.[s.by]);
  li.innerHTML = `<b></b> → ${G.label(s.x, s.y)} : `;
  li.querySelector("b").textContent = who;
  li.append(RESULT_TEXT[s.result] + (s.result === "sunk" ? ` (${shipName(s.sunk?.id, s.target)})` : ""));
  $("log").prepend(li);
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
  const el = spawn(which, "torpedo", 0, 0);
  el.animate([
    { transform: `translate(${sx}px, ${sy}px) rotate(${angle}deg) scale(.7)`, opacity: .4 },
    { transform: `translate(${t.x}px, ${t.y}px) rotate(${angle}deg) scale(1)`, opacity: 1 },
  ], { duration: 600, easing: "cubic-bezier(.5,0,.9,.6)" }).onfinish = () => el.remove();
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
    const el = spawn(which, "splash", t.x, t.y, `<span class="wave"></span><span class="wave"></span><span class="wave"></span><span class="column"></span>${drops}`);
    setTimeout(() => el.remove(), 1400);
  } else {
    const big = result === "sunk";
    const el = spawn(which, "boom" + (big ? " big" : ""), t.x, t.y,
      `<span class="flash"></span><span class="ring"></span><span class="smoke"></span>${particles(big ? 18 : 10, t.size * (big ? 2.6 : 1.6))}`);
    setTimeout(() => el.remove(), 1800);
    const wrap = $(which === "enemy" ? "enemy-wrap" : "me-wrap");
    wrap.classList.remove("shake"); void wrap.offsetWidth; wrap.classList.add("shake");
    if (big && navigator.vibrate) navigator.vibrate([60, 40, 120]);
    else if (navigator.vibrate) navigator.vibrate(40);
  }
}

// ---------- Calque « Ma flotte » ----------
function setLayer(open) {
  $("screen-game").classList.toggle("layer-open", open);
  $("backdrop").hidden = !open;
}
$("fab-fleet").onclick = () => { unlock(); setLayer(!$("screen-game").classList.contains("layer-open")); sounds.place(); };
$("btn-close-fleet").onclick = () => setLayer(false);
$("backdrop").onclick = () => setLayer(false);
$("btn-settings").onclick = (e) => { e.stopPropagation(); $("settings").hidden = !$("settings").hidden; };
document.addEventListener("click", (e) => { if (!$("settings").contains(e.target) && e.target !== $("btn-settings")) $("settings").hidden = true; });

function fleetStatus(el, sunkIds, owner) {
  el.innerHTML = "";
  for (const f of G.FLEET) {
    const d = document.createElement("span");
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
  const incoming = shots.filter((s) => s.target === me.uid);
  for (const s of incoming) {
    if (s.result != null || resolving.has(s.id)) continue;
    resolving.add(s.id);
    const prior = new Set(incoming.filter((o) => o.result != null).map((o) => G.key(o.x, o.y)));
    const r = G.resolveShot(myFleet, prior, s.x, s.y);
    const gRef = doc(db, "games", gameId), sRef = doc(db, "games", gameId, "shots", s.id);
    runTransaction(db, async (tx) => {
      const cur = await tx.get(sRef);
      if (cur.data().result != null) return;
      tx.update(sRef, { result: r.result, sunk: r.ship ? { id: r.ship.id, cells: G.encodeFleet([r.ship])[0].cells } : null });
      const upd = { updatedAt: serverTimestamp() };
      if (r.allSunk) { upd.status = "finished"; upd.winner = s.by; upd.turn = null; }
      else if (r.result === "miss") upd.turn = me.uid;
      tx.update(gRef, upd);
    }).catch((e) => { resolving.delete(s.id); console.error(e); });
  }
}

const myPendingShot = () => shots.some((s) => s.by === me.uid && s.result == null);
const canFire = () => game?.status === "playing" && game.turn === me.uid && !myPendingShot();

async function fire(x, y) {
  if (!canFire()) { if (game?.status === "playing") toast("Ce n'est pas ton tour"); return; }
  if (shots.some((s) => s.by === me.uid && s.x === x && s.y === y)) { sounds.invalid(); toast(`Tu as déjà tiré en ${G.label(x, y)}`); return; }
  sounds.fire();
  stopListening();
  torpedo("enemy", x, y);
  if (solo) return soloShot(me.uid, x, y);
  try {
    await addDoc(collection(db, "games", gameId, "shots"), {
      by: me.uid, target: opponent(), x, y, result: null, sunk: null, createdAt: serverTimestamp(),
    });
  } catch (e) { toast("Tir refusé : " + e.code); }
}

// ---------- Mode solo contre l'ordi (tout se passe sur l'appareil, sans réseau) ----------
let solo = null, cpuTimer = null;
const CPU_NAMES = { facile: "L'ordi (facile)", normal: "L'ordi", difficile: "L'ordi (difficile)" };

function startSolo(level) {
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
  });
}

function soloUpdate(patch) {
  const g = { ...(game || {}), ...patch };
  onGame(g);
  if (g.status === "playing" && g.turn === "cpu") {
    clearTimeout(cpuTimer);
    cpuTimer = setTimeout(cpuPlay, 1300 + Math.random() * 900);
  }
}

function cpuPlay() {
  if (!solo || game?.status !== "playing" || game.turn !== "cpu") return;
  const mine = shots.filter((s) => s.by === "cpu");
  const known = mine.map((s) => ({ x: s.x, y: s.y, result: s.result, sunkCells: s.sunk ? G.decodeFleet([s.sunk])[0].cells : null }));
  const hitKeys = new Set(mine.map((s) => G.key(s.x, s.y)));
  const remaining = myFleet.filter((f) => !f.cells.every(([x, y]) => hitKeys.has(G.key(x, y)))).map((f) => f.cells.length);
  const { x, y } = G.cpuPickShot(known, solo.level, remaining);
  sounds.fire();
  torpedo("me", x, y);
  soloShot("cpu", x, y);
}

function soloShot(by, x, y) {
  const target = by === "cpu" ? me.uid : "cpu";
  const fleet = by === "cpu" ? myFleet : oppFleet;
  const id = "s" + shots.length;
  const prior = new Set(shots.filter((s) => s.by === by).map((s) => G.key(s.x, s.y)));
  shots = [...shots, { id, by, target, x, y, result: null, sunk: null }];
  renderAll();
  // petit suspense pendant que l'obus vole
  setTimeout(() => {
    if (!solo) return;
    const r = G.resolveShot(fleet, prior, x, y);
    const done = { id, by, target, x, y, result: r.result, sunk: r.ship ? G.encodeFleet([r.ship])[0] : null };
    shots = shots.map((s) => (s.id === id ? done : s));
    seenResults.add(id);
    announce(done);
    if (r.allSunk) soloUpdate({ status: "finished", winner: by, turn: null });
    else if (r.result === "miss") soloUpdate({ turn: target });
    else soloUpdate({});
  }, 650);
}

$("btn-solo").onclick = () => startSolo($("cpu-level").value);
$("cpu-level").value = localStorage.getItem("tc-level") || "normal";
$("cpu-level").onchange = (e) => localStorage.setItem("tc-level", e.target.value);

/** Partie rapide contre l'ordi : flotte placée au hasard, il suffit de valider. */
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
function buildPicker() {
  const p = $("fleet-picker"); p.innerHTML = "";
  for (const f of G.FLEET) {
    const b = document.createElement("button");
    b.textContent = `${shipInfo(myNation, f.id).name} (${f.size})`;
    b.title = shipInfo(myNation, f.id).label;
    b.className = (f.id === selected ? "sel " : "") + (placing.some((s) => s.id === f.id) ? "done" : "");
    b.onclick = () => { selected = f.id; placing = placing.filter((s) => s.id !== f.id); sounds.place(); renderAll(); };
    p.append(b);
  }
  $("btn-ready").disabled = !G.validateFleet(placing);
  $("orient").textContent = horizontal ? "horizontal" : "vertical";
}
$("btn-rotate").onclick = () => { horizontal = !horizontal; sounds.place(); renderAll(); };
$("btn-random").onclick = () => { placing = G.randomFleet(); selected = null; sounds.place(); renderAll(); };
$("btn-clear").onclick = () => { placing = []; selected = G.FLEET[0].id; renderAll(); };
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
  if (existing) { placing = placing.filter((s) => s !== existing); selected = existing.id; sounds.place(); renderAll(); return; }
  const f = G.FLEET.find((f) => f.id === selected);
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
  const incoming = new Map(shots.filter((s) => s.target === me.uid).map((s) => [G.key(s.x, s.y), s]));
  const last = shots.filter((s) => s.target === me.uid).at(-1);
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
      c.onclick = () => placeAt(x, y);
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
}

// Aperçu du navire sous la souris (sans reconstruire la grille)
function updatePreview() {
  const el = $("board-me");
  el.querySelectorAll(".preview").forEach((c) => c.classList.remove("preview", "bad"));
  if (!hoverCell || !selected || $("placement").hidden) return;
  const f = G.FLEET.find((f) => f.id === selected);
  const cells = G.shipCells(hoverCell[0], hoverCell[1], f.size, horizontal);
  const bad = !G.canPlace(placing, cells, f.id);
  for (const [x, y] of cells) el.querySelector(`[data-x="${x}"][data-y="${y}"]`)?.classList.add("preview", ...(bad ? ["bad"] : []));
}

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
    d.className = "ship-svg " + (cls || "");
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
  const byCell = new Map(mine.map((s) => [G.key(s.x, s.y), s]));
  const sunkCells = new Set(mine.filter((s) => s.sunk).flatMap((s) => G.decodeFleet([s.sunk])[0].cells.map(([x, y]) => G.key(x, y))));
  const reveal = new Set((game?.status === "finished" ? oppFleet || [] : []).flatMap((s) => s.cells.map(([x, y]) => G.key(x, y))));
  const last = mine.at(-1);
  const el = $("board-enemy");
  el.classList.toggle("can-fire", canFire());
  grid(el, (c, x, y) => {
    const k = G.key(x, y), s = byCell.get(k);
    if (!s) { c.classList.add("free"); if (reveal.has(k)) c.classList.add("reveal"); c.onclick = () => fire(x, y); return; }
    if (s.result == null) c.classList.add("pending");
    else if (s.result === "miss") c.classList.add("miss");
    else c.classList.add(sunkCells.has(k) ? "sunk" : "hit", "hit");
    if (last === s) c.classList.add("last");
  });
  const opp = opponent();
  const sunkShips = mine.filter((s) => s.sunk).map((s) => G.decodeFleet([s.sunk])[0]);
  const sunkIds = new Set(sunkShips.map((s) => s.id));
  const ghosts = game?.status === "finished" ? (oppFleet || []).filter((s) => !sunkIds.has(s.id)) : [];
  drawShips("ships-enemy", [
    ...sunkShips.map((ship) => ({ ship, nationId: nationOf(opp), cls: "sunk" })),
    ...ghosts.map((ship) => ({ ship, nationId: nationOf(opp), cls: "ghost" })),
  ], opp);
  fleetStatus($("enemy-fleet"), sunkIds, opp);
}

$("btn-share").onclick = async () => {
  const url = $("invite-link").value;
  if (navigator.share) { try { await navigator.share({ title: "Touché coulé", text: "Viens jouer à la bataille navale contre moi !", url }); } catch {} }
  else { await navigator.clipboard.writeText(url); toast("Lien copié !"); }
};

// ---------- Voix : dicter sa cible + annonces ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const voiceSupported = !!SR;
let rec = null, listening = false;
const speakOn = () => $("chk-speak").checked;
$("chk-auto").checked = localStorage.getItem("tc-auto") === "1";
$("chk-speak").checked = localStorage.getItem("tc-speak") !== "0";
$("chk-auto").onchange = (e) => { localStorage.setItem("tc-auto", e.target.checked ? "1" : "0"); if (e.target.checked && canFire()) startListening(); };
$("chk-speak").onchange = (e) => localStorage.setItem("tc-speak", e.target.checked ? "1" : "0");

function say(text) {
  if (!speakOn() || isMuted() || !("speechSynthesis" in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "fr-FR"; u.rate = 1.05;
  const v = speechSynthesis.getVoices().find((v) => v.lang?.startsWith("fr"));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}

function startListening() {
  if (!voiceSupported || listening || !canFire()) return;
  rec = new SR();
  rec.lang = "fr-FR"; rec.interimResults = false; rec.maxAlternatives = 5; rec.continuous = false;
  rec.onresult = (e) => {
    const alts = Array.from(e.results[0]).map((a) => a.transcript);
    heard(`« ${alts[0]} »`);
    for (const t of alts) {
      const c = G.parseCoordinate(t);
      if (c) { heard(`« ${t} » → ${G.label(c.x, c.y)}`); fire(c.x, c.y); return; }
    }
    sounds.invalid();
    toast("Je n'ai pas compris la case. Dis par exemple « B 7 ».");
  };
  rec.onerror = (e) => { if (e.error === "not-allowed") toast("Autorise le micro pour jouer à la voix."); };
  rec.onend = () => {
    listening = false; $("btn-mic").classList.remove("listening"); $("btn-mic").textContent = "🎤";
    if ($("chk-auto").checked && canFire()) setTimeout(startListening, 400);
  };
  try {
    rec.start(); listening = true;
    $("btn-mic").classList.add("listening"); $("btn-mic").textContent = "🎙️";
    heard("J'écoute… dis une case, par exemple « B 7 »");
  } catch {}
}
let heardTimer;
function heard(text) {
  const el = $("voice-heard"); el.textContent = "🎤 " + text; el.hidden = false;
  clearTimeout(heardTimer); heardTimer = setTimeout(() => (el.hidden = true), 3500);
}
function stopListening() { if (rec && listening) { try { rec.abort(); } catch {} } listening = false; }
$("btn-mic").onclick = () => { unlock(); listening ? stopListening() : canFire() ? startListening() : toast("Attends ton tour !"); };

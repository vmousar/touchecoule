// Parties classées : affichage du chrono par tour et signes de vie des joueurs (comme sur Chess.com).
// Quand un délai semble dépassé, l'app le signale ; c'est le serveur de jeu qui vérifie et qui décide.
import { ctx, serverNow, syncClock } from "./context.js?v=49";
import { play } from "./server.js?v=49";
import { $, toast } from "../ui/dom.js?v=49";
import { LIMITS } from "../game/index.js?v=49";

const GONE_AFTER = 12e3;   // pas de signe de vie depuis 12 s : on affiche le compte à rebours
const BEAT_EVERY = 8e3;    // signe de vie toutes les 8 s
const MARGIN = 6e3;        // le serveur laisse 5 s de marge

let cur = null;            // { id, g, me, hooks }
let seen = {}, unsubSeen = null; // derniers signes de vie de la partie ouverte { uid: horodatage }
let tickTimer = null, claimAt = 0, wasGone = false, lastSeenMe = null, beatT0 = 0;
let active = new Set();    // parties classées en cours (signe de vie même si elles ne sont pas ouvertes)

const ms = (ts) => ts?.toMillis?.() ?? null;
const first = (n) => (n || "L'adversaire").split(" ")[0];
const fmt = (s) => s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : `${s} s`;

/** Signe de vie dans une partie (heure du serveur). */
async function beat(id) {
  const me = ctx.me(); if (!me || me.guest || !navigator.onLine) return;
  const { setDoc, doc, db, serverTimestamp } = ctx.FB;
  if (id === cur?.id) beatT0 = Date.now();
  try { await setDoc(doc(db, "games", id, "alive", me.uid), { at: serverTimestamp() }); } catch {}
}
setInterval(() => { for (const id of active) beat(id); }, BEAT_EVERY);
document.addEventListener("visibilitychange", () => { if (!document.hidden) for (const id of active) beat(id); });

/** Liste des parties classées en cours (placement ou jeu), à garder vivantes. */
export function setActiveGames(ids) {
  const fresh = [...ids].filter((id) => !active.has(id));
  active = new Set(ids);
  fresh.forEach(beat);
}

/** Partie ouverte : hooks = { autoReady() } */
export function updateClock(id, g, hooks) {
  const me = ctx.me();
  if (!g?.ranked || !me || g.players.length < 2) { stopClock(); return; }
  if (cur?.id !== id) { wasGone = false; claimAt = 0; lastSeenMe = null; watchSeen(id, me.uid); }
  cur = { id, g, me: me.uid, hooks };
  if (["placing", "playing"].includes(g.status) && !active.has(id)) { active.add(id); beat(id); }
  clearInterval(tickTimer); tickTimer = setInterval(tick, 500); tick();
}
function watchSeen(id, uid) {
  const { onSnapshot, collection, db } = ctx.FB;
  unsubSeen?.(); seen = {};
  unsubSeen = onSnapshot(collection(db, "games", id, "alive"), (snap) => {
    snap.docs.forEach((d) => { if (d.data().at) seen[d.id] = d.data().at; });
    // recalage de l'horloge sur mon propre signe de vie
    const mine = ms(seen[uid]);
    if (mine && mine !== lastSeenMe) { if (lastSeenMe !== null && beatT0) syncClock(seen[uid], beatT0); lastSeenMe = mine; }
  }, () => {});
}
export function stopClock() {
  unsubSeen?.(); unsubSeen = null; seen = {};
  clearInterval(tickTimer); tickTimer = null; cur = null;
  $("rk-clock").hidden = true; $("rk-gone").hidden = true; wasGone = false;
}

function tick() {
  if (!cur) return;
  const { g, me, hooks } = cur, opp = g.players.find((p) => p !== me);
  const clock = $("rk-clock"), gone = $("rk-gone");
  if (!["placing", "playing"].includes(g.status)) { clock.hidden = true; gone.hidden = true; return; }
  const now = serverNow();
  // 1. Adversaire sans signe de vie
  const oppSeen = ms(seen[opp]) ?? ms(g.createdAt);
  const silent = oppSeen && now - oppSeen > GONE_AFTER;
  if (silent) {
    const left = Math.max(0, Math.ceil((oppSeen + LIMITS.gone * 1000 - now) / 1000));
    gone.hidden = false;
    gone.textContent = left > 0 ? `📡 ${first(g.names?.[opp])} ne répond plus · victoire dans ${left} s s'il ne revient pas` : `📡 ${first(g.names?.[opp])} est parti : victoire !`;
    if (now > oppSeen + LIMITS.gone * 1000 + MARGIN) claim();
  } else {
    if (wasGone && !gone.hidden) toast(`${first(g.names?.[opp])} est de retour, la partie continue`);
    gone.hidden = true;
  }
  wasGone = !!silent;
  // 2. Chrono du tour (ou de la mise en place)
  const start = ms(g.turnAt);
  if (!start) { clock.hidden = true; return; }
  let who, limit;
  if (g.status === "placing") {
    const meReady = g.ready?.[me], oppReady = g.ready?.[opp];
    who = !meReady ? me : !oppReady ? opp : null; limit = LIMITS.place;
  } else {
    who = g.turn; limit = LIMITS.turn;
  }
  if (!who) { clock.hidden = true; return; }
  const deadline = start + limit * 1000, left = Math.max(0, Math.ceil((deadline - now) / 1000));
  clock.hidden = false;
  clock.classList.toggle("mine", who === me);
  clock.classList.toggle("low", left <= 10);
  clock.textContent = `⏱ ${who === me ? (g.status === "placing" ? "Place ta flotte" : "Ton temps") : (g.status === "placing" ? "Il place sa flotte" : "Son temps")} : ${fmt(left)}`;
  if (who === me && left === 0) {
    if (g.status === "placing") hooks.autoReady?.(); // temps écoulé : on valide la flotte telle qu'elle est
    else if (now > deadline + MARGIN) claim();
  }
  if (who === opp && now > deadline + MARGIN) claim();
}

/** Un délai est dépassé (le sien ou le mien) : le serveur vérifie et termine la partie s'il y a lieu. */
async function claim() {
  if (!cur || Date.now() < claimAt) return;
  claimAt = Date.now() + 4000;
  try { await play("claim", { id: cur.id }); } catch (e) { console.warn("délai non vérifié", e.message); }
}

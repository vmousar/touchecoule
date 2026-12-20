// Parties classées : chrono par tour, signe de vie des joueurs et victoire si l'adversaire
// dépasse son temps ou ne donne plus signe de vie pendant 60 s (comme sur Chess.com).
import { ctx, serverNow, syncClock } from "./context.js?v=47";
import { $, toast } from "../ui/dom.js?v=47";
import { LIMITS } from "../game/index.js?v=47";

const GONE_AFTER = 12e3;   // pas de signe de vie depuis 12 s : on affiche le compte à rebours
const BEAT_EVERY = 8e3;    // signe de vie toutes les 8 s
const MARGIN = 6e3;        // les règles Firestore laissent 5 s de marge

let cur = null;            // { id, g, me, hooks }
let tickTimer = null, claimAt = 0, wasGone = false, lastSeenMe = null, beatT0 = 0;
let active = new Set();    // parties classées en cours (signe de vie même si elles ne sont pas ouvertes)

const ms = (ts) => ts?.toMillis?.() ?? null;
const first = (n) => (n || "L'adversaire").split(" ")[0];
const fmt = (s) => s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : `${s} s`;

/** Signe de vie dans une partie (heure du serveur). */
async function beat(id) {
  const me = ctx.me(); if (!me || me.guest || !navigator.onLine) return;
  const { updateDoc, doc, db, serverTimestamp } = ctx.FB;
  if (id === cur?.id) beatT0 = Date.now();
  try { await updateDoc(doc(db, "games", id), { [`seen.${me.uid}`]: serverTimestamp() }); } catch {}
}
setInterval(() => { for (const id of active) beat(id); }, BEAT_EVERY);
document.addEventListener("visibilitychange", () => { if (!document.hidden) for (const id of active) beat(id); });

/** Liste des parties classées en cours (placement ou jeu), à garder vivantes. */
export function setActiveGames(ids) {
  const fresh = [...ids].filter((id) => !active.has(id));
  active = new Set(ids);
  fresh.forEach(beat);
}

/** Partie ouverte : hooks = { autoReady(), pendingBy(uid) } */
export function updateClock(id, g, hooks) {
  const me = ctx.me();
  if (!g?.ranked || !me || g.players.length < 2) { stopClock(); return; }
  if (cur?.id !== id) { wasGone = false; claimAt = 0; lastSeenMe = null; }
  cur = { id, g, me: me.uid, hooks };
  // recalage de l'horloge sur mon propre signe de vie
  const seenMe = ms(g.seen?.[me.uid]);
  if (seenMe && seenMe !== lastSeenMe) { if (lastSeenMe !== null && beatT0) syncClock(g.seen[me.uid], beatT0); lastSeenMe = seenMe; }
  if (["placing", "playing"].includes(g.status) && !active.has(id)) { active.add(id); beat(id); }
  clearInterval(tickTimer); tickTimer = setInterval(tick, 500); tick();
}
export function stopClock() {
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
  const oppSeen = ms(g.seen?.[opp]);
  const silent = oppSeen && now - oppSeen > GONE_AFTER;
  if (silent) {
    const left = Math.max(0, Math.ceil((oppSeen + LIMITS.gone * 1000 - now) / 1000));
    gone.hidden = false;
    gone.textContent = left > 0 ? `📡 ${first(g.names?.[opp])} ne répond plus · victoire dans ${left} s s'il ne revient pas` : `📡 ${first(g.names?.[opp])} est parti : victoire !`;
    if (now > oppSeen + LIMITS.gone * 1000 + MARGIN) claim("deconnexion");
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
    if (hooks.pendingBy?.(who)) who = null; // tir en cours de traitement : le chrono attend
  }
  if (!who) { clock.hidden = true; return; }
  const deadline = start + limit * 1000, left = Math.max(0, Math.ceil((deadline - now) / 1000));
  clock.hidden = false;
  clock.classList.toggle("mine", who === me);
  clock.classList.toggle("low", left <= 10);
  clock.textContent = `⏱ ${who === me ? (g.status === "placing" ? "Place ta flotte" : "Ton temps") : (g.status === "placing" ? "Il place sa flotte" : "Son temps")} : ${fmt(left)}`;
  if (who === me && left === 0) {
    if (g.status === "placing") hooks.autoReady?.(); // temps écoulé : on valide la flotte telle qu'elle est
    else if (now > deadline + MARGIN) forfeit();
  }
  if (who === opp && now > deadline + MARGIN) claim("temps");
}

/** L'adversaire a dépassé un délai : je réclame la victoire (vérifié par les règles Firestore). */
async function claim(reason) {
  if (!cur || Date.now() < claimAt) return;
  claimAt = Date.now() + 4000;
  const { runTransaction, doc, db, serverTimestamp } = ctx.FB, id = cur.id, me = cur.me;
  try {
    await runTransaction(db, async (tx) => {
      const g = (await tx.get(doc(db, "games", id))).data();
      if (!g || g.status === "finished") return;
      tx.update(doc(db, "games", id), { status: "finished", winner: me, turn: null, reason, updatedAt: serverTimestamp() });
    });
  } catch (e) { console.warn("réclamation refusée (horloge ?)", e.code); }
}
/** Mon temps est écoulé : je perds. */
async function forfeit() {
  if (!cur || Date.now() < claimAt) return;
  claimAt = Date.now() + 4000;
  const { runTransaction, doc, db, serverTimestamp } = ctx.FB, id = cur.id, me = cur.me;
  try {
    await runTransaction(db, async (tx) => {
      const g = (await tx.get(doc(db, "games", id))).data();
      if (!g || g.status === "finished") return;
      tx.update(doc(db, "games", id), { status: "finished", winner: g.players.find((p) => p !== me), turn: null, reason: "temps", updatedAt: serverTimestamp() });
    });
  } catch {}
}

// Points des parties classées (Elo). Au début de la partie, chaque joueur s'inscrit une défaite
// provisoire ; s'il gagne, elle devient une victoire. Abandon, déconnexion ou appli fermée : la défaite reste.
// Les règles Firestore vérifient chaque calcul (voir firestore.rules).
import { ctx } from "./context.js?v=47";
import { getProfile } from "./profile.js?v=47";
import { lossPoints, gainPoints, K } from "../game/index.js?v=47";

const busy = new Set();
const doneKey = (uid) => "tc-rated-" + uid;
const readDone = (uid) => { try { return JSON.parse(localStorage.getItem(doneKey(uid))) || {}; } catch { return {}; } };
function markDone(uid, gid, state) {
  const d = readDone(uid); d[gid] = state;
  const ids = Object.keys(d); if (ids.length > 300) delete d[ids[0]];
  localStorage.setItem(doneKey(uid), JSON.stringify(d));
}

export const isRanked = (g) => !!g?.ranked && g.players?.length === 2 && !!g.elo;
const oppOf = (g, uid) => g.players.find((p) => p !== uid);

/** Points gagnés ou perdus par uid dans une partie classée finie (pour l'affichage). */
export function pointsFor(g, uid) {
  if (!isRanked(g) || g.status !== "finished") return null;
  const opp = oppOf(g, uid), mine = g.elo[uid], theirs = g.elo[opp];
  if (mine == null || theirs == null) return null;
  return g.winner === uid ? gainPoints(mine, theirs) : -lossPoints(mine, theirs);
}

/** Compte les points des parties classées qui ne le sont pas encore. */
export async function syncRatings(games) {
  const me = ctx.me(), p = getProfile();
  if (!me || me.guest || !p) return;
  const done = readDone(me.uid);
  for (const g of games) {
    if (!isRanked(g) || !g.players.includes(me.uid) || !["playing", "finished"].includes(g.status)) continue;
    const state = done[g.id];
    if (state === "final" || (state === "pending" && g.status !== "finished") || busy.has(g.id)) continue;
    busy.add(g.id);
    try { await settle(g, me.uid); } catch (e) { console.warn("classement", g.id, e); }
    finally { busy.delete(g.id); }
  }
}

async function settle(g, uid) {
  const { runTransaction, doc, db } = ctx.FB;
  const pref = doc(db, "players", uid), rref = doc(db, "players", uid, "results", g.id);
  // 1. défaite provisoire
  let state = await runTransaction(db, async (tx) => {
    const p = (await tx.get(pref)).data(), r = await tx.get(rref);
    if (r.exists()) return r.data().state;
    const loss = lossPoints(g.elo[uid], g.elo[oppOf(g, uid)]);
    tx.update(pref, { elo: p.elo - loss, games: p.games + 1, losses: p.losses + 1, lastGame: g.id });
    tx.set(rref, { state: "pending" });
    return "pending";
  });
  if (g.status !== "finished") { markDone(uid, g.id, "pending"); return; }
  // 2. victoire : on annule la défaite provisoire
  if (state === "pending" && g.winner === uid) {
    state = await runTransaction(db, async (tx) => {
      const p = (await tx.get(pref)).data(), r = await tx.get(rref);
      if (r.data()?.state !== "pending") return r.data()?.state;
      tx.update(pref, { elo: p.elo + K, wins: p.wins + 1, losses: p.losses - 1, lastGame: g.id });
      tx.update(rref, { state: "won" });
      return "won";
    });
  }
  markDone(uid, g.id, "final");
}

// Points des parties classées (Elo), pour l'affichage seulement : c'est le serveur de jeu qui les compte.
import { lossPoints, gainPoints } from "../game/index.js?v=49";

export const isRanked = (g) => !!g?.ranked && g.players?.length === 2 && !!g.elo;

/** Points gagnés ou perdus par uid dans une partie classée finie. */
export function pointsFor(g, uid) {
  if (!isRanked(g) || g.status !== "finished") return null;
  const opp = g.players.find((p) => p !== uid), mine = g.elo[uid], theirs = g.elo[opp];
  if (mine == null || theirs == null) return null;
  return g.winner === uid ? gainPoints(mine, theirs) : -lossPoints(mine, theirs);
}

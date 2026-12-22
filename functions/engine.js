// Arbitre des parties à deux : logique pure, sans Firebase, testée avec Node (test/engine.test.js).
//
// Chaque fonction reçoit l'état d'une partie et le modifie sur place ; store.js le lit et l'enregistre.
//   s.g      document public games/{id} (jamais la position des navires)
//   s.priv   document secret games/{id}/priv/state, illisible par les joueurs :
//            fleets (flottes), marks (cases déjà visées), sunk (navires coulés), acted (dernière action)
//   s.shots  tirs à enregistrer dans games/{id}/shots
//   env      { now: heure en ms, ts: ms -> horodatage Firestore, rand: n -> entier de 0 à n-1, id: () -> identifiant }
import { FLEET, SIZE, decodeFleet, encodeFleet, key, validateFleet } from "./game/rules.js";
import { WEAPONS, cooldownLeft, initialWeapons, resolveGroup, salvoCells, turnAfter, weapon } from "./game/weapons.js";
import { cellMarks } from "./game/marks.js";
import { K, LIMITS, START_ELO, gainPoints, lossPoints } from "./game/elo.js";

/** Refus montré au joueur. `code` est un code d'erreur des fonctions Firebase. */
export class GameError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refuse = (message, code = "failed-precondition") => { throw new GameError(code, message); };

/** Marge laissée au réseau avant de déclarer un délai dépassé. */
export const GRACE = 5e3;
const other = (g, uid) => g.players.find((p) => p !== uid);
const cellNo = (k) => { const [x, y] = k.split(",").map(Number); return x * SIZE + y; };
const cellKey = (n) => key(Math.floor(n / SIZE), n % SIZE);
const isCell = (n) => Number.isInteger(n) && n >= 0 && n < SIZE;

function mustPlay(g, uid) { if (!g.players.includes(uid)) refuse("Tu ne joues pas dans cette partie.", "permission-denied"); }

/** Date de dernière modification et, en partie classée, heure à laquelle le ménage automatique doit la vérifier. */
function touch(s, env) {
  const { g } = s;
  g.updatedAt = env.ts(env.now);
  if (g.ranked && ["placing", "playing"].includes(g.status)) {
    const limit = g.status === "placing" ? LIMITS.place : LIMITS.turn;
    g.deadline = env.ts(g.turnAt.toMillis() + limit * 1000 + 3 * GRACE);
  } else delete g.deadline;
}

// ---------- Création, arrivée du 2e joueur ----------
/** who = { uid, name, photo, nation } */
export function newGame(who, { special = false, pub = false, rematchOf = null } = {}, env) {
  const s = { g: {
    srv: true, players: [who.uid], names: { [who.uid]: who.name }, nations: { [who.uid]: who.nation }, photos: { [who.uid]: pub ? "" : who.photo },
    status: "waiting", waitingBy: who.uid, ready: {}, turn: null, winner: null,
    special, weapons: special ? { [who.uid]: initialWeapons() } : {}, jam: null, bonus: null, createdAt: env.ts(env.now),
  }, priv: { fleets: {}, marks: {}, sunk: {}, acted: {} }, shots: [] };
  if (pub) s.g.pub = true;
  if (rematchOf) s.g.rematchOf = rematchOf;
  touch(s, env);
  return s;
}
/** Partie classée entre deux joueurs que le serveur vient d'apparier. who.elo = points au départ. */
export function newRanked(a, b, env) {
  const s = newGame(a, { pub: true }, env);
  s.g.ranked = true;
  s.g.elo = { [a.uid]: a.elo, [b.uid]: b.elo };
  join(s, b, env);
  s.priv.acted = { [a.uid]: env.now, [b.uid]: env.now };
  return s;
}
export function join(s, who, env) {
  const { g } = s;
  if (g.players.includes(who.uid)) return;
  if (g.status !== "waiting" || g.players.length !== 1) refuse("Cette partie est déjà complète.");
  g.players = [g.players[0], who.uid];
  g.names[who.uid] = who.name;
  g.nations[who.uid] = who.nation;
  g.photos = { ...g.photos, [who.uid]: g.pub ? "" : who.photo };
  if (g.special) g.weapons[who.uid] = initialWeapons();
  g.status = "placing";
  g.turnAt = env.ts(env.now);
  delete g.waitingBy;
  touch(s, env);
}

// ---------- Mise en place ----------
/** Vérifie la flotte envoyée par un joueur ([{ id, cells: [n° de case] }]) et la remet au propre. */
export function readFleet(ships) {
  const shape = Array.isArray(ships) && ships.length === FLEET.length && ships.every((sh) => sh && typeof sh.id === "string"
    && Array.isArray(sh.cells) && sh.cells.length <= SIZE && sh.cells.every((n) => Number.isInteger(n) && n >= 0 && n < SIZE * SIZE));
  if (!shape || !validateFleet(decodeFleet(ships))) return null;
  return ships.map((sh) => ({ id: sh.id, cells: [...sh.cells] }));
}
function startIfReady(s, env) {
  const { g } = s;
  if (g.status !== "placing" || !g.players.every((p) => g.ready[p])) return;
  g.status = "playing";
  g.turn = g.players[env.rand(2)];
  g.turnAt = env.ts(env.now);
}
export function place(s, uid, { ships, nation }, env) {
  const { g, priv } = s;
  mustPlay(g, uid);
  if (!["waiting", "placing"].includes(g.status)) refuse("La partie a déjà commencé.");
  if (g.ready[uid]) refuse("Ta flotte est déjà validée.");
  const fleet = readFleet(ships);
  if (!fleet) refuse("Flotte invalide.", "invalid-argument");
  priv.fleets[uid] = fleet;
  priv.acted[uid] = env.now;
  g.ready[uid] = true;
  g.nations[uid] = nation;
  s.board = { uid, ships: fleet }; // copie que son propriétaire peut relire
  startIfReady(s, env);
  touch(s, env);
}

// ---------- Tirs ----------
/** Applique un groupe de tirs et passe la main. `ids` : tirs existants à compléter (anciennes parties). */
function strike(s, uid, group, env, ids = null, gid = env.id()) {
  const { g, priv } = s, opp = other(g, uid);
  const marks = new Set((priv.marks[opp] ?? []).map(cellKey));
  const r = resolveGroup(decodeFleet(priv.fleets[opp]), marks, group);
  const shots = group.map((c, i) => {
    const res = r.results[i];
    return { id: ids?.[i] ?? env.id(), by: uid, target: opp, kind: c.kind, x: res.x, y: res.y, group: gid, result: res.result,
      sunk: res.ship ? encodeFleet([res.ship])[0] : null, ...(c.kind === "sonar" ? { count: res.count } : {}), createdAt: env.ts(env.now + i) };
  });
  s.shots.push(...shots);
  for (const k of cellMarks(shots).keys()) marks.add(k);
  priv.marks[opp] = [...marks].map(cellNo);
  priv.sunk[opp] = [...new Set([...(priv.sunk[opp] ?? []), ...shots.filter((x) => x.sunk).map((x) => x.sunk.id)])];
  Object.assign(g, turnAfter(g, uid, opp, { ...r, sonarOnly: group.every((c) => c.kind === "sonar") }));
  g.turnAt = env.ts(env.now);
  if (g.status === "finished") s.over = true;
}
/** Un tir simple (weapon absent) ou une arme spéciale : jam, salvo, line (dir "row" ou "col"), sonar, precision. */
export function fire(s, uid, { weapon: wid = null, dir = "row", x, y }, env) {
  const { g, priv } = s;
  mustPlay(g, uid);
  if (g.status !== "playing") refuse("La partie n'est pas en cours.");
  if (g.turn !== uid) refuse("Ce n'est pas ton tour.");
  const w = wid == null ? null : WEAPONS.find((a) => a.id === wid);
  if (wid != null && !w) refuse("Arme inconnue.", "invalid-argument");
  if ((!w || w.target) && !(isCell(x) && isCell(y))) refuse("Case invalide.", "invalid-argument");
  const opp = other(g, uid);
  const done = new Set((priv.marks[opp] ?? []).map(cellKey));

  let group = null;
  if (!w) {
    if (done.has(key(x, y))) refuse("Tu as déjà tiré sur cette case.");
    group = [{ kind: "shot", x, y }];
  } else {
    if (!g.special) refuse("Pas d'armes spéciales dans cette partie.");
    if ((priv.sunk[uid] ?? []).includes(weapon(wid).slot)) refuse("Le navire qui porte cette arme est coulé.");
    if (!(g.weapons[uid]?.[wid] > 0)) refuse("Arme épuisée.");
    if (cooldownLeft(g.weapons[uid], g.turns?.[uid] ?? 0) > 0) refuse("Armes en rechargement.");
    if (wid === "salvo") {
      group = salvoCells(x, y).filter(([a, b]) => !done.has(key(a, b))).map(([a, b]) => ({ kind: "shot", x: a, y: b }));
      if (!group.length) refuse("Toutes ces cases sont déjà visées.");
    } else if (wid === "line") group = dir === "col" ? [{ kind: "col", x, y: 0 }] : [{ kind: "line", x: 0, y }];
    else if (wid === "sonar") group = [{ kind: "sonar", x, y }];
    g.weapons[uid] = { ...g.weapons[uid], [wid]: g.weapons[uid][wid] - 1, cd: g.turns?.[uid] ?? 0 };
    if (wid === "jam") g.jam = opp;
    if (wid === "precision") g.bonus = uid;
  }
  priv.acted[uid] = env.now;
  if (group) strike(s, uid, group, env);
  touch(s, env);
}

// ---------- Fin de partie ----------
function finish(s, winner, extra, env) {
  Object.assign(s.g, { status: "finished", winner, turn: null, ...extra });
  s.over = true;
  touch(s, env);
}
export function abandon(s, uid, env) {
  const { g } = s;
  mustPlay(g, uid);
  if (g.status === "finished") return;
  if (g.players.length === 1) { s.cancel = true; return; } // personne n'a rejoint : on annule l'invitation
  finish(s, other(g, uid), { abandoned: uid }, env);
}
/**
 * Parties classées : fait perdre le joueur qui a dépassé son temps ou qui ne donne plus signe de vie.
 * alive = { uid: ms du dernier signe de vie }, ou null pour ne regarder que le chrono.
 */
export function applyTimeouts(s, alive, env) {
  const { g, priv } = s;
  if (!g.ranked || !["placing", "playing"].includes(g.status)) return false;
  const late = (from, seconds) => env.now > from + seconds * 1000 + GRACE;
  const blocking = g.status === "playing" ? [g.turn] : g.players.filter((p) => !g.ready[p]); // ceux qu'on attend
  const end = (losers, reason) => {
    // les deux ont disparu : perd celui qu'on attendait ; si personne n'a placé sa flotte, la partie est annulée
    const lost = losers.length === 2 ? blocking : losers;
    if (lost.length === 2) s.cancel = true; else finish(s, other(g, lost[0]), { reason }, env);
    return true;
  };
  if (late(g.turnAt.toMillis(), g.status === "playing" ? LIMITS.turn : LIMITS.place)) return end(blocking, "temps");
  if (alive) {
    const gone = g.players.filter((p) => late(Math.max(alive[p] ?? 0, priv.acted[p] ?? 0), LIMITS.gone));
    if (gone.length) return end(gone, "deconnexion");
  }
  return false;
}
/**
 * Points d'une partie classée finie. Renvoie le nouveau profil de `uid`.
 * `pending` : une app v48 avait déjà inscrit elle-même une défaite provisoire, qu'on corrige au lieu de compter deux fois.
 */
export function rate(g, uid, p, pending = false) {
  const won = g.winner === uid, mine = g.elo[uid], theirs = g.elo[other(g, uid)];
  const n = { elo: p.elo ?? START_ELO, wins: p.wins ?? 0, losses: p.losses ?? 0, games: p.games ?? 0 };
  if (pending) return won ? { ...n, elo: n.elo + K, wins: n.wins + 1, losses: n.losses - 1 } : n;
  return { elo: n.elo + (won ? gainPoints(mine, theirs) : -lossPoints(mine, theirs)), wins: n.wins + won, losses: n.losses + !won, games: n.games + 1 };
}

// ---------- Parties commencées avec une ancienne version de l'app ----------
/**
 * Transforme une partie écrite par les téléphones (jusqu'à la v48) en partie arbitrée par le serveur.
 * boards = { uid: { ships } } ; shots = tirs déjà enregistrés, dans l'ordre. Les tirs sans réponse sont résolus.
 */
export function adopt(s, uid, boards, shots, env) {
  const { g } = s;
  const ranked = !!g.ranked && g.players.length === 2 && g.players.every((p) => Number.isInteger(g.elo?.[p]));
  for (const k of ["seen", "deadline", ...(ranked ? [] : ["ranked", "elo"])]) delete g[k];
  Object.assign(g, { srv: true, names: g.names ?? {}, nations: g.nations ?? {}, photos: g.photos ?? {}, ready: { ...g.ready }, weapons: { ...g.weapons }, turnAt: env.ts(env.now) });
  if (g.players.length === 1) g.waitingBy = g.players[0];
  s.priv = { fleets: {}, marks: {}, sunk: {}, acted: Object.fromEntries(g.players.map((p) => [p, env.now])) };
  s.shots = [];
  s.adopted = true;
  for (const p of g.players) {
    const fleet = readFleet(boards[p]?.ships);
    if (fleet) s.priv.fleets[p] = fleet;
    g.ready[p] = !!(g.ready[p] && fleet);
    // jamais plus de munitions qu'au départ
    if (g.special) g.weapons[p] = Object.fromEntries(Object.entries(initialWeapons()).map(([w, n]) => [w, Math.min(n, Math.max(0, g.weapons[p]?.[w] ?? n))])
      .concat(Number.isInteger(g.weapons[p]?.cd) ? [["cd", g.weapons[p].cd]] : []));
  }
  if (g.status === "playing" && g.players.some((p) => !s.priv.fleets[p])) {
    const broken = g.players.filter((p) => !s.priv.fleets[p]);
    if (broken.length === 2) s.cancel = true; else finish(s, other(g, broken[0]), {}, env); // flotte truquée
    return;
  }
  for (const p of g.players) {
    const got = shots.filter((x) => x.target === p && x.result != null);
    s.priv.marks[p] = [...cellMarks(got).keys()].map(cellNo);
    s.priv.sunk[p] = got.filter((x) => x.sunk).map((x) => x.sunk.id);
  }
  const waiting = new Map();
  for (const x of shots) if (x.result == null) waiting.set(x.group ?? x.id, [...(waiting.get(x.group ?? x.id) ?? []), x]);
  for (const [gid, list] of waiting) if (g.status === "playing" && g.turn === list[0].by) strike(s, list[0].by, list, env, list.map((x) => x.id), gid);
  startIfReady(s, env);
  // L'ancienne app de l'adversaire affiche ce message dans une bulle ; les nouvelles l'ignorent (auto).
  if (g.status !== "finished") g.reaction = { by: uid, t: "🔄 Nouvelle version : ferme puis rouvre l'app pour continuer", at: env.now, auto: true };
  touch(s, env);
}

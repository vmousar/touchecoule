// Mode spécial : une arme par navire, rechargement, résolution des tirs groupés et passage de la main.
import { SIZE, LETTERS, FLEET, key, label, shipCells, canPlace, resolveShot } from "./rules.js?v=49";
export const WEAPONS = [
  { id: "jam", slot: "porte-avions", icon: "📡", name: "Brouillage", uses: 1, target: false, desc: "L'adversaire passe son prochain tour" },
  { id: "salvo", slot: "croiseur", icon: "✳️", name: "Salve en croix", uses: 1, target: true, desc: "Frappe la case visée et ses 4 voisines" },
  { id: "line", slot: "contre-torpilleur", icon: "➡️", name: "Torpille ligne", uses: 1, target: true, desc: "File le long de la ligne choisie et frappe le premier navire" },
  { id: "sonar", slot: "sous-marin", icon: "🔍", name: "Sonar", uses: 2, target: true, desc: "Compte les cases de navire dans une zone 3×3, sans tirer (le sous-marin y échappe)" },
  { id: "precision", slot: "torpilleur", icon: "🎯", name: "Tir bonus", uses: 1, target: false, desc: "Ton prochain tir raté ne te fait pas perdre la main" },
];
export const weapon = (id) => WEAPONS.find((w) => w.id === id);
export const initialWeapons = () => Object.fromEntries(WEAPONS.map((w) => [w.id, w.uses]));
/** Rechargement : après une arme spéciale, plus aucune pendant 3 tours du joueur. */
export const COOLDOWN = 3;
/** Tours de rechargement restants (0 = prêt). uses.cd = n° du tour où la dernière arme a servi. */
export function cooldownLeft(uses, turnNo) {
  if (uses?.cd == null) return 0;
  const d = (turnNo ?? 0) - uses.cd;
  if (d <= 0) return COOLDOWN;
  return Math.max(0, COOLDOWN + 1 - d);
}
/** Arme utilisable : il reste des usages, son navire n'est pas coulé et le rechargement est fini. */
export const weaponReady = (id, uses, sunkIds, turnNo) => (uses?.[id] ?? 0) > 0 && !sunkIds.has(weapon(id).slot) && cooldownLeft(uses, turnNo) === 0;

export const salvoCells = (x, y) => [[x, y], [x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].filter(([a, b]) => a >= 0 && b >= 0 && a < SIZE && b < SIZE);
export const zone3 = (x, y) => { const r = []; for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const a = x + dx, b = y + dy; if (a >= 0 && b >= 0 && a < SIZE && b < SIZE) r.push([a, b]); } return r; };
/** Le sous-marin est indétectable au sonar. */
export const sonarCount = (ships, x, y) => { const z = new Set(zone3(x, y).map(([a, b]) => key(a, b))); return ships.filter((s) => s.id !== "sous-marin").reduce((n, s) => n + s.cells.filter(([a, b]) => z.has(key(a, b))).length, 0); };

/**
 * Résout un groupe de tirs (un tir simple, une salve, une torpille ligne ou un sonar) sur une flotte.
 * @param prior Set des cases déjà touchées/visées avant ce groupe
 * @param group [{ kind, x, y }]
 * @returns { results: [{ x, y, result, ship, count }], anyHit, allSunk }
 */
export function resolveGroup(ships, prior, group) {
  const hits = new Set(prior);
  const results = [];
  let anyHit = false, allSunk = false;
  for (const s of group) {
    if (s.kind === "sonar") { results.push({ x: s.x, y: s.y, result: "sonar", count: sonarCount(ships, s.x, s.y) }); continue; }
    let x = s.x, y = s.y;
    if (s.kind === "line") {
      // la torpille part de la colonne A et frappe le premier morceau de navire intact
      x = SIZE - 1;
      for (let i = 0; i < SIZE; i++) if (ships.some((sh) => sh.cells.some(([a, b]) => a === i && b === y)) && !hits.has(key(i, y))) { x = i; break; }
    } else if (s.kind === "col") {
      // variante verticale : part de la ligne 1 et descend la colonne
      y = SIZE - 1;
      for (let i = 0; i < SIZE; i++) if (ships.some((sh) => sh.cells.some(([a, b]) => a === x && b === i)) && !hits.has(key(x, i))) { y = i; break; }
    }
    const r = resolveShot(ships, hits, x, y);
    hits.add(key(x, y));
    if (r.result !== "miss") anyHit = true;
    if (r.allSunk) allSunk = true;
    results.push({ x, y, result: r.result, ship: r.ship });
  }
  return { results, anyHit, allSunk };
}

/** À qui la main après un groupe de tirs, en tenant compte du brouillage et du tir bonus. */
export function turnAfter(game, attacker, defender, { anyHit, allSunk, sonarOnly }) {
  if (allSunk) return { status: "finished", winner: attacker, turn: null };
  if (sonarOnly || anyHit) return { turn: attacker };
  if (game.bonus === attacker) return { turn: attacker, bonus: null };
  // Nouveau tour : on compte les tours de chaque joueur (pour le rechargement des armes)
  const next = (uid) => ({ ...(game.turns || {}), [uid]: (game.turns?.[uid] ?? 0) + 1 });
  if (game.jam === defender) return { turn: attacker, jam: null, turns: next(attacker) };
  return { turn: defender, turns: next(defender) };
}

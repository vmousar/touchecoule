// Règles de base : grille, flotte, placement, tirs. Logique pure, testable avec Node.
export const SIZE = 10;
export const LETTERS = "ABCDEFGHIJ";

export const FLEET = [
  { id: "porte-avions", name: "Porte-avions", size: 5 },
  { id: "croiseur", name: "Croiseur", size: 4 },
  { id: "contre-torpilleur", name: "Contre-torpilleur", size: 3 },
  { id: "sous-marin", name: "Sous-marin", size: 3 },
  { id: "torpilleur", name: "Torpilleur", size: 2 },
];

export const key = (x, y) => `${x},${y}`;
export const label = (x, y) => `${LETTERS[x]}${y + 1}`;

/** Cases occupées par un navire posé en (x,y), horizontal ou vertical. */
export function shipCells(x, y, size, horizontal) {
  const cells = [];
  for (let i = 0; i < size; i++) cells.push(horizontal ? [x + i, y] : [x, y + i]);
  return cells;
}

/** Vérifie qu'un navire tient dans la grille et ne touche aucun autre (même en diagonale). */
export function canPlace(ships, cells, ignoreId = null) {
  const inside = cells.every(([x, y]) => x >= 0 && y >= 0 && x < SIZE && y < SIZE);
  if (!inside) return false;
  const blocked = new Set();
  for (const s of ships) {
    if (s.id === ignoreId) continue;
    for (const [sx, sy] of s.cells)
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++) blocked.add(key(sx + dx, sy + dy));
  }
  return cells.every(([x, y]) => !blocked.has(key(x, y)));
}

/** Flotte complète placée au hasard. */
export function randomFleet(rand = Math.random) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const ships = [];
    let ok = true;
    for (const f of FLEET) {
      let placed = false;
      for (let t = 0; t < 300 && !placed; t++) {
        const h = rand() < 0.5;
        const x = Math.floor(rand() * SIZE);
        const y = Math.floor(rand() * SIZE);
        const cells = shipCells(x, y, f.size, h);
        if (canPlace(ships, cells)) {
          ships.push({ id: f.id, cells });
          placed = true;
        }
      }
      if (!placed) { ok = false; break; }
    }
    if (ok) return ships;
  }
  throw new Error("Placement aléatoire impossible");
}

/** La flotte est-elle complète et valide ? */
export function validateFleet(ships) {
  if (!Array.isArray(ships) || ships.length !== FLEET.length) return false;
  const placed = [];
  for (const f of FLEET) {
    const s = ships.find((s) => s.id === f.id);
    if (!s || s.cells.length !== f.size) return false;
    // les cases doivent se suivre, en ligne ou en colonne (ni trou, ni doublon)
    const [x, y] = s.cells.reduce((a, c) => [Math.min(a[0], c[0]), Math.min(a[1], c[1])]);
    const mine = new Set(s.cells.map((c) => key(...c)));
    const whole = [true, false].some((h) => shipCells(x, y, f.size, h).every((c) => mine.has(key(...c))));
    if (!whole || !canPlace(placed, s.cells)) return false;
    placed.push(s);
  }
  return true;
}

/**
 * Résout un tir sur ma flotte.
 * @param ships   ma flotte
 * @param prior   Set des clés "x,y" déjà visées avant ce tir
 * @returns { result: "miss"|"hit"|"sunk", ship, allSunk }
 */
export function resolveShot(ships, prior, x, y) {
  const hits = new Set(prior);
  hits.add(key(x, y));
  const ship = ships.find((s) => s.cells.some(([cx, cy]) => cx === x && cy === y));
  if (!ship) return { result: "miss", ship: null, allSunk: false };
  const sunk = ship.cells.every(([cx, cy]) => hits.has(key(cx, cy)));
  const allSunk = ships.every((s) => s.cells.every(([cx, cy]) => hits.has(key(cx, cy))));
  return { result: sunk ? "sunk" : "hit", ship: sunk ? ship : null, allSunk };
}

/** Firestore n'accepte pas les tableaux imbriqués : on convertit. */
export const encodeFleet = (ships) => ships.map((s) => ({ id: s.id, cells: s.cells.map(([x, y]) => x * SIZE + y) }));
export const decodeFleet = (data) => data.map((s) => ({ id: s.id, cells: s.cells.map((n) => [Math.floor(n / SIZE), n % SIZE]) }));

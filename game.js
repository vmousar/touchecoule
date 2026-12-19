// Logique pure du jeu (aucune dépendance) : testable avec Node.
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
    const xs = s.cells.map((c) => c[0]), ys = s.cells.map((c) => c[1]);
    const straight = xs.every((v) => v === xs[0]) || ys.every((v) => v === ys[0]);
    if (!straight || !canPlace(placed, s.cells)) return false;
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

// ---------- Reconnaissance vocale : « B7 », « bé sept », « J dix »… ----------
const LETTER_WORDS = {
  a: 0, ah: 0, ha: 0,
  b: 1, be: 1, bee: 1, bey: 1,
  c: 2, ce: 2, ces: 2, ses: 2, sais: 2, sait: 2, cest: 2, se: 2,
  d: 3, de: 3, des: 3, dey: 3,
  e: 4, eu: 4, euh: 4, heu: 4, oeufs: 4,
  f: 5, effe: 5, ef: 5, eff: 5,
  g: 6, ge: 6, jai: 6, gee: 6,
  h: 7, ache: 7, hache: 7, ash: 7,
  i: 8, y: 8, il: 8, hi: 8,
  j: 9, ji: 9, gi: 9, jie: 9,
};
const NUMBER_WORDS = {
  un: 1, une: 1, hein: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, cette: 7, set: 7,
  huit: 8, neuf: 9, dix: 10, dis: 10, dit: 10,
};

/** Transforme une phrase dictée en coordonnées { x, y } ou null. */
export function parseCoordinate(text) {
  if (!text) return null;
  const norm = text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[’']/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  // Forme compacte : "b7", "b 7", "j10"
  const m = norm.match(/(?:^|\s)([a-j])\s?(10|[1-9])(?:\s|$)/);
  if (m) return { x: LETTERS.toLowerCase().indexOf(m[1]), y: Number(m[2]) - 1 };
  // Forme en mots : on cherche une lettre suivie d'un nombre
  const words = norm.split(" ");
  for (let i = 0; i < words.length; i++) {
    let w = words[i];
    let x = LETTER_WORDS[w];
    let rest = null;
    // mot collé : "be7", "c10"
    if (x === undefined) {
      const g = w.match(/^([a-z]+)(10|[1-9])$/);
      if (g && LETTER_WORDS[g[1]] !== undefined) { x = LETTER_WORDS[g[1]]; rest = g[2]; }
    }
    if (x === undefined) continue;
    const next = rest ?? words[i + 1];
    if (next === undefined) continue;
    const n = /^(10|[1-9])$/.test(next) ? Number(next) : NUMBER_WORDS[next];
    if (n) return { x, y: n - 1 };
  }
  return null;
}

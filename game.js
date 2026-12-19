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

// ---------- IA de l'ordinateur ----------
/**
 * Choisit la prochaine case à viser.
 * @param shots   tirs déjà faits par l'ordi : [{ x, y, result: "miss"|"hit"|"sunk", sunkCells?: [[x,y],...] }]
 * @param level   "facile" | "normal" | "difficile"
 * @param remaining tailles des navires adverses encore à flot (pour "difficile")
 */
export function cpuPickShot(shots, level = "normal", remaining = FLEET.map((f) => f.size), rand = Math.random) {
  const shot = new Set(shots.map((s) => key(s.x, s.y)));
  const sunk = new Set(shots.flatMap((s) => (s.sunkCells || []).map(([x, y]) => key(x, y))));
  // Les navires ne se touchent pas : autour d'un navire coulé, il n'y a que de l'eau.
  const blocked = new Set();
  for (const k of sunk) {
    const [x, y] = k.split(",").map(Number);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) blocked.add(key(x + dx, y + dy));
  }
  const inside = (x, y) => x >= 0 && y >= 0 && x < SIZE && y < SIZE;
  const open = (x, y) => inside(x, y) && !shot.has(key(x, y)) && !blocked.has(key(x, y));
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const all = [];
  for (let x = 0; x < SIZE; x++) for (let y = 0; y < SIZE; y++) if (!shot.has(key(x, y))) all.push({ x, y });

  if (level === "facile") {
    // Au hasard, mais finit parfois un navire touché
    const hits = shots.filter((s) => s.result === "hit" && !sunk.has(key(s.x, s.y)));
    if (hits.length && rand() < 0.5) {
      const n = hits.flatMap(({ x, y }) => [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]).filter(([x, y]) => inside(x, y) && !shot.has(key(x, y)));
      if (n.length) { const [x, y] = pick(n); return { x, y }; }
    }
    return pick(all);
  }

  // Mode « cible » : un navire est touché mais pas encore coulé
  const hits = shots.filter((s) => s.result === "hit" && !sunk.has(key(s.x, s.y)));
  if (hits.length) {
    let cands = [];
    if (hits.length >= 2) {
      const sameRow = hits.every((h) => h.y === hits[0].y), sameCol = hits.every((h) => h.x === hits[0].x);
      if (sameRow || sameCol) {
        const xs = hits.map((h) => h.x), ys = hits.map((h) => h.y);
        if (sameRow) cands = [[Math.min(...xs) - 1, hits[0].y], [Math.max(...xs) + 1, hits[0].y]];
        else cands = [[hits[0].x, Math.min(...ys) - 1], [hits[0].x, Math.max(...ys) + 1]];
        cands = cands.filter(([x, y]) => open(x, y));
      }
    }
    if (!cands.length) cands = hits.flatMap(({ x, y }) => [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]).filter(([x, y]) => open(x, y));
    if (cands.length) {
      if (level === "difficile") {
        const scores = density(cands, remaining, shot, blocked, hits);
        const best = Math.max(...scores);
        const [x, y] = pick(cands.filter((_, i) => scores[i] === best));
        return { x, y };
      }
      const [x, y] = pick(cands);
      return { x, y };
    }
  }

  const free = all.filter(({ x, y }) => !blocked.has(key(x, y)));
  const pool = free.length ? free : all;
  if (level === "difficile") {
    const scores = density(pool.map(({ x, y }) => [x, y]), remaining, shot, blocked, []);
    const best = Math.max(...scores);
    return pick(pool.filter((_, i) => scores[i] === best));
  }
  // Normal : quadrillage en damier (le plus petit navire fait 2 cases)
  const parity = pool.filter(({ x, y }) => (x + y) % 2 === 0);
  return pick(parity.length ? parity : pool);
}

// Nombre de façons dont les navires restants peuvent recouvrir chaque case candidate.
function density(cands, remaining, shot, blocked, hits) {
  const hitSet = new Set(hits.map((h) => key(h.x, h.y)));
  const count = new Map();
  for (const size of remaining) {
    for (let x = 0; x < SIZE; x++) for (let y = 0; y < SIZE; y++) for (const h of [true, false]) {
      const cells = shipCells(x, y, size, h);
      if (!cells.every(([cx, cy]) => cx < SIZE && cy < SIZE)) continue;
      let ok = true, covers = 0;
      for (const [cx, cy] of cells) {
        const k = key(cx, cy);
        if (hitSet.has(k)) covers++;
        else if (shot.has(k) || blocked.has(k)) { ok = false; break; }
      }
      if (!ok || (hits.length && !covers)) continue;
      const w = 1 + covers * 10;
      for (const [cx, cy] of cells) count.set(key(cx, cy), (count.get(key(cx, cy)) || 0) + w);
    }
  }
  return cands.map(([x, y]) => count.get(key(x, y)) || 0);
}

// ---------- Mode spécial : une arme par navire, perdue quand il coule ----------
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

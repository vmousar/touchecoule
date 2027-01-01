// IA de l'adversaire ordinateur : choix du prochain tir selon le niveau.
import { SIZE, LETTERS, FLEET, key, label, shipCells, canPlace, resolveShot } from "./rules.js?v=48";
/**
 * Choisit la prochaine case à viser.
 * @param shots   tirs déjà faits par l'IA : [{ x, y, result: "miss"|"hit"|"sunk", sunkCells?: [[x,y],...] }]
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

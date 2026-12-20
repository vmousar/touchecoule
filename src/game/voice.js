// Reconnaissance de coordonnées dictées (« B7 », « bé sept »). Non utilisée pour l'instant.
import { SIZE, LETTERS, FLEET, key, label, shipCells, canPlace, resolveShot } from "./rules.js?v=47";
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

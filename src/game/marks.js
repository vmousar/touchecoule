// Marques des tirs sur une grille (y compris le trajet des torpilles ligne/colonne).
import { key } from "./rules.js?v=45";

/** Carte « x,y » → tir, avec les cases traversées par les torpilles marquées « à l'eau ». */
export function cellMarks(list) {
  const m = new Map();
  for (const s of list) {
    if (s.kind === "sonar") continue;
    if (s.kind === "line" && s.result != null) for (let i = 0; i < s.x; i++) { const k = key(i, s.y); if (!m.has(k)) m.set(k, { ...s, x: i, result: "miss", trail: true }); }
    if (s.kind === "col" && s.result != null) for (let i = 0; i < s.y; i++) { const k = key(s.x, i); if (!m.has(k)) m.set(k, { ...s, y: i, result: "miss", trail: true }); }
    m.set(key(s.x, s.y), s);
  }
  return m;
}

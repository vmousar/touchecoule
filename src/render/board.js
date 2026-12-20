// Dessin des grilles : cases, navires (SVG), zones sonar et trajets de torpille, miniatures.
import * as G from "../game/index.js?v=46";
import { $ } from "../ui/dom.js?v=46";
import { shipSVG } from "./ships.js?v=46";
import { nation, shipInfo } from "../data/nations.js?v=46";

export function grid(el, cellFn) {
  el.innerHTML = "";
  el.append(Object.assign(document.createElement("div"), { className: "lbl" }));
  for (let x = 0; x < G.SIZE; x++) el.append(Object.assign(document.createElement("div"), { className: "lbl", textContent: G.LETTERS[x] }));
  for (let y = 0; y < G.SIZE; y++) {
    el.append(Object.assign(document.createElement("div"), { className: "lbl", textContent: y + 1 }));
    for (let x = 0; x < G.SIZE; x++) {
      const c = document.createElement("div");
      c.className = "cell"; c.dataset.x = x; c.dataset.y = y;
      cellFn(c, x, y); el.append(c);
    }
  }
}


// Navires en train de couler : clé "cible:navire" → instant de départ de l'animation
export const sinkingAt = new Map();
export const SINK_MS = 2600;
/** Dessine les navires (silhouettes SVG) par-dessus une grille. */
export function drawShips(layerId, list, owner, pickedId = null) {
  const el = $(layerId); el.innerHTML = "";
  for (const { ship, nationId, cls } of list) {
    const xs = ship.cells.map((c) => c[0]), ys = ship.cells.map((c) => c[1]);
    const vertical = ship.cells.length > 1 && xs.every((v) => v === xs[0]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys), n = ship.cells.length;
    const info = shipInfo(nationId, ship.id);
    const d = document.createElement("div");
    d.className = "ship-svg " + (cls || "") + (pickedId && ship.id === pickedId ? " picked" : "");
    d.title = info.label;
    d.style.gridColumn = `${x0 + 2} / span ${vertical ? 1 : n}`;
    d.style.gridRow = `${y0 + 2} / span ${vertical ? n : 1}`;
    d.innerHTML = shipSVG(info.kind, n, vertical, nation(nationId).hull, nationId);
    const t0 = sinkingAt.get(`${owner}:${ship.id}`);
    if (cls === "sunk" && t0 !== undefined && performance.now() - t0 < SINK_MS + 1500) {
      // l'animation reprend là où elle en était si la grille est redessinée
      d.classList.add("sinking");
      d.style.setProperty("--t", `${t0 - performance.now()}ms`);
      let b = "";
      for (let i = 0; i < 10; i++) b += `<span class="bubble" style="left:${10 + Math.random() * 80}%;top:${20 + Math.random() * 60}%;--d:${Math.random() * 1600}ms;--s:${4 + Math.random() * 6}px"></span>`;
      d.insertAdjacentHTML("beforeend", `<span class="swirl"></span>${b}`);
    }
    el.append(d);
  }
}


/** Zones scannées au sonar et trajets de torpille gardés affichés. */
export function drawSonar(layerId, list) {
  // Torpilles ligne / colonne : on garde affiché le trajet balayé (jusqu'au navire touché)
  for (const s of list) {
    if ((s.kind !== "line" && s.kind !== "col") || s.result == null) continue;
    const d = document.createElement("div");
    const col = s.kind === "col", end = col ? s.y : s.x;
    d.className = "torp-zone " + (col ? "v " : "h ") + (s.result === "miss" ? "miss" : "hit");
    if (col) { d.style.gridColumn = `${s.x + 2}`; d.style.gridRow = `2 / ${end + 3}`; }
    else { d.style.gridRow = `${s.y + 2}`; d.style.gridColumn = `2 / ${end + 3}`; }
    d.innerHTML = `<span>${col ? "⬇" : "➡"}</span>`;
    $(layerId).append(d);
    // les cases balayées restent surlignées sur la grille
    const board = $(layerId.replace("ships-", "board-"));
    for (let i = 0; i <= end; i++) board.querySelector(col ? `.cell[data-x="${s.x}"][data-y="${i}"]` : `.cell[data-x="${i}"][data-y="${s.y}"]`)?.classList.add("swept", col ? "sv" : "sh");
  }
  for (const s of list) {
    if (s.kind !== "sonar" || s.result == null) continue;
    const z = G.zone3(s.x, s.y), xs = z.map((c) => c[0]), ys = z.map((c) => c[1]);
    const d = document.createElement("div");
    d.className = "sonar-zone" + (s.count ? " found" : "");
    d.style.gridColumn = `${Math.min(...xs) + 2} / ${Math.max(...xs) + 3}`;
    d.style.gridRow = `${Math.min(...ys) + 2} / ${Math.max(...ys) + 3}`;
    d.innerHTML = `<span>${s.count}</span>`;
    $(layerId).append(d);
  }
}


export function miniGrid(myShots) {
  const c = 8, g = 1, size = 10 * c + 9 * g;
  const color = { miss: "#1e3a55", hit: "#ff6a2a", sunk: "#c0301a" };
  const marks = G.cellMarks(myShots.filter((s) => s.result != null));
  const map = new Map([...marks].map(([k, s]) => [k, s.result]));
  const sunk = new Set(myShots.filter((s) => s.sunk).flatMap((s) => G.decodeFleet([s.sunk])[0].cells.map(([x, y]) => G.key(x, y))));
  let r = "";
  for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) {
    const k = G.key(x, y), res = sunk.has(k) ? "sunk" : map.get(k);
    const fill = res ? color[res] : (x + y) % 2 ? "#e3a493" : "#eab0a1";
    r += res === "miss"
      ? `<rect x="${x * (c + g)}" y="${y * (c + g)}" width="${c}" height="${c}" fill="#eab0a1"/><circle cx="${x * (c + g) + c / 2}" cy="${y * (c + g) + c / 2}" r="2" fill="${fill}"/>`
      : `<rect x="${x * (c + g)}" y="${y * (c + g)}" width="${c}" height="${c}" rx="1" fill="${fill}"/>`;
  }
  return `<svg class="mini" viewBox="0 0 ${size} ${size}" aria-hidden="true">${r}</svg>`;
}

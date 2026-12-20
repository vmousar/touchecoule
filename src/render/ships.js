// Silhouettes de navires vues du dessus, dessinées en SVG (aucune image externe).
// Le navire pointe vers la droite ; il est tourné de 90° quand il est vertical.

import { flagSVG } from "./flags.js?v=45";

const U = 100; // une case = 100 unités
// Camouflage par nation : motif posé sur la coque (rien pour les marines à coque unie)
const CAMO = { ru: "splinter", de: "splinter", gb: "dazzle", it: "dazzle", cn: "digital" };
function camo(kind, L, seed) {
  let r = seed; const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  if (kind === "dazzle") { let g = ""; for (let x = -40; x < L + 40; x += 46) g += `<path d="M${x} 0 L${x + 26} 0 L${x - 14} 100 L${x - 40} 100 Z" fill="#1b2430" opacity=".32"/><path d="M${x + 26} 0 L${x + 34} 0 L${x - 6} 100 L${x - 14} 100 Z" fill="#fff" opacity=".22"/>`; return g; }
  if (kind === "splinter") { let g = ""; for (let i = 0; i < L / 22; i++) { const x = rnd() * L, y = 20 + rnd() * 60, a = 14 + rnd() * 26; g += `<path d="M${x} ${y} l${a} ${-a * .4} l${-a * .3} ${a * .9} Z" fill="${i % 2 ? "#2b332e" : "#c9d1c4"}" opacity=".35"/>`; } return g; }
  if (kind === "digital") { let g = ""; for (let i = 0; i < L / 9; i++) g += `<rect x="${Math.floor(rnd() * L / 8) * 8}" y="${20 + Math.floor(rnd() * 8) * 8}" width="8" height="8" fill="${i % 3 ? "#3d4a57" : "#c4cdd6"}" opacity=".35"/>`; return g; }
  return "";
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v) => Math.max(0, Math.min(255, Math.round(v * f)));
  return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
}

function hull(L, w, bow = 70) {
  const t = 50 - w / 2, b = 50 + w / 2;
  return `M 8 ${t + 4} L ${L - bow} ${t} Q ${L - 14} ${t + 3} ${L - 3} 50 Q ${L - 14} ${b - 3} ${L - bow} ${b} L 8 ${b - 4} Q 3 50 8 ${t + 4} Z`;
}
const turret = (x, c, dark) => `<g><rect x="${x}" y="47" width="30" height="6" rx="2" fill="${dark}"/><circle cx="${x}" cy="50" r="10" fill="${c}" stroke="${dark}" stroke-width="2"/></g>`;
const vls = (x, cols, dark) => { let h = ""; for (let i = 0; i < cols; i++) for (let j = 0; j < 2; j++) h += `<rect x="${x + i * 9}" y="${41 + j * 10}" width="7" height="7" rx="1" fill="${dark}"/>`; return h; };
const heli = (x) => `<circle cx="${x}" cy="50" r="16" fill="none" stroke="#e9eef3" stroke-width="2.5" opacity=".8"/><text x="${x}" y="57" text-anchor="middle" font-size="20" font-weight="700" fill="#e9eef3" opacity=".85" font-family="sans-serif">H</text>`;

const DRAW = {
  carrier(L, c) {
    const deck = shade(c, .78), dark = shade(c, .5), light = shade(c, 1.15);
    let planes = "";
    for (let x = 70; x < L - 120; x += 70) planes += `<path d="M ${x} 36 l 18 6 l -18 6 l 3 -6 z M ${x + 4} 58 l 18 6 l -18 6 l 3 -6 z" fill="${light}" opacity=".9"/>`;
    return `<path d="${hull(L, 84, 110)}" fill="${deck}" stroke="${dark}" stroke-width="3"/>
      <path d="M 14 40 L ${L - 40} 24" stroke="#f4f7fa" stroke-width="2" stroke-dasharray="14 10" opacity=".8"/>
      <path d="M 14 50 L ${L - 30} 50" stroke="#f4f7fa" stroke-width="2" stroke-dasharray="10 12" opacity=".55"/>
      <rect x="${L * .55}" y="68" width="${Math.max(60, L * .12)}" height="16" rx="3" fill="${light}" stroke="${dark}" stroke-width="2"/>
      <rect x="${L * .55 + 10}" y="72" width="12" height="8" fill="${dark}"/>
      ${planes}`;
  },
  cruiser(L, c) {
    const deck = shade(c, .85), dark = shade(c, .5), light = shade(c, 1.18);
    return `<path d="${hull(L, 62, 95)}" fill="${deck}" stroke="${dark}" stroke-width="3"/>
      ${turret(L - 70, light, dark)} ${vls(L - 140, 4, dark)}
      <rect x="${L * .36}" y="36" width="${L * .24}" height="28" rx="5" fill="${light}" stroke="${dark}" stroke-width="2"/>
      <rect x="${L * .43}" y="42" width="${L * .08}" height="16" rx="3" fill="${dark}"/>
      <circle cx="${L * .33}" cy="50" r="7" fill="${dark}"/>
      ${vls(L * .2, 3, dark)} ${heli(40)}`;
  },
  frigate(L, c) {
    const deck = shade(c, .85), dark = shade(c, .5), light = shade(c, 1.18);
    return `<path d="${hull(L, 56, 80)}" fill="${deck}" stroke="${dark}" stroke-width="3"/>
      ${turret(L - 62, light, dark)} ${vls(L - 120, 3, dark)}
      <rect x="${L * .34}" y="37" width="${L * .26}" height="26" rx="6" fill="${light}" stroke="${dark}" stroke-width="2"/>
      <circle cx="${L * .47}" cy="50" r="7" fill="${dark}"/>
      ${heli(38)}`;
  },
  sub(L, c) {
    const body = shade(c, .55), dark = shade(c, .32), light = shade(c, .8);
    return `<path d="M 14 50 Q 18 29 60 28 L ${L - 50} 28 Q ${L - 4} 32 ${L - 4} 50 Q ${L - 4} 68 ${L - 50} 72 L 60 72 Q 18 71 14 50 Z" fill="${body}" stroke="${dark}" stroke-width="3"/>
      <path d="M 6 50 L 22 50 M 14 38 L 14 62" stroke="${dark}" stroke-width="5" stroke-linecap="round"/>
      <rect x="${L * .58}" y="42" width="${L * .14}" height="16" rx="8" fill="${light}" stroke="${dark}" stroke-width="2"/>
      <path d="M ${L * .64} 36 L ${L * .64} 64" stroke="${dark}" stroke-width="3"/>
      <path d="M 40 50 L ${L * .55} 50" stroke="${light}" stroke-width="2" opacity=".4"/>`;
  },
  patrol(L, c) {
    const deck = shade(c, .88), dark = shade(c, .5), light = shade(c, 1.2);
    return `<path d="${hull(L, 54, 60)}" fill="${deck}" stroke="${dark}" stroke-width="3"/>
      ${turret(L - 48, light, dark)}
      <rect x="${L * .3}" y="38" width="${L * .3}" height="24" rx="6" fill="${light}" stroke="${dark}" stroke-width="2"/>
      <rect x="${L * .36}" y="43" width="${L * .12}" height="14" rx="3" fill="${dark}"/>`;
  },
};

let uid = 0;
/** SVG d'un navire de `size` cases : coque ombrée (relief), vague d'étrave et sillage d'écume. */
export function shipSVG(kind, size, vertical, color, nationId = null) {
  const L = size * U, id = "s" + (++uid);
  const body = (DRAW[kind] || DRAW.frigate)(L, color);
  const sub = kind === "sub";
  // relief : lumière en haut, ombre en bas (dégradé sur la largeur du navire)
  const defs = `<defs>
    <linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity=".38"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/>
      <stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".42"/>
    </linearGradient>
    <linearGradient id="${id}w" x1="1" y1="0" x2="0" y2="0">
      <stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
  </defs>`;
  const w = sub ? 44 : 60;
  // sillage d'écume derrière la poupe + moustaches d'étrave
  const wake = `<g class="wake"><path d="M 10 ${50 - w / 2 + 6} L -60 ${50 - w / 2 - 10} L -60 ${50 + w / 2 + 10} L 10 ${50 + w / 2 - 6} Z" fill="url(#${id}w)" opacity=".55"/>
    <path d="M -50 44 Q -25 50 -50 56 M -30 40 Q -8 50 -30 60" stroke="#fff" stroke-width="2.5" fill="none" opacity=".5"/>
    <path d="M ${L - 16} ${50 - w / 2 + 2} Q ${L - 40} ${50 - w / 2 - 10} ${L - 80} ${50 - w / 2 - 12} M ${L - 16} ${50 + w / 2 - 2} Q ${L - 40} ${50 + w / 2 + 10} ${L - 80} ${50 + w / 2 + 12}" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".7"/></g>`;
  const shine = `<path d="${sub ? `M 14 50 Q 18 29 60 28 L ${L - 50} 28 Q ${L - 4} 32 ${L - 4} 50 Q ${L - 4} 68 ${L - 50} 72 L 60 72 Q 18 71 14 50 Z` : hullPath(kind, L)}" fill="url(#${id}g)"/>`;
  const outline = sub ? `M 14 50 Q 18 29 60 28 L ${L - 50} 28 Q ${L - 4} 32 ${L - 4} 50 Q ${L - 4} 68 ${L - 50} 72 L 60 72 Q 18 71 14 50 Z` : hullPath(kind, L);
  const pattern = nationId && CAMO[nationId] && !sub ? `<clipPath id="${id}c"><path d="${outline}"/></clipPath><g clip-path="url(#${id}c)">${camo(CAMO[nationId], L, size * 7 + kind.length)}</g>` : "";
  // pavillon national à la poupe (orienté dans le sens du navire)
  const flag = nationId ? flagSVG(nationId, sub ? L * .3 : 18, sub ? 40 : 38, sub ? 26 : 30) : "";
  const inner = `${wake}${body}${pattern}${shine}${flag}`;
  if (!vertical) return `<svg viewBox="0 0 ${L} ${U}" preserveAspectRatio="none" overflow="visible" aria-hidden="true">${defs}${inner}</svg>`;
  return `<svg viewBox="0 0 ${U} ${L}" preserveAspectRatio="none" overflow="visible" aria-hidden="true">${defs}<g transform="translate(${U} 0) rotate(90)">${inner}</g></svg>`;
}
const HULL = { carrier: [84, 110], cruiser: [62, 95], frigate: [56, 80], patrol: [54, 60] };
function hullPath(kind, L) { const [w, bow] = HULL[kind] || HULL.frigate; return hull(L, w, bow); }

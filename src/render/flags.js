// Petits drapeaux SVG (viewBox 30×20) dessinés à la poupe des navires, par nation.
const H3 = (a, b, c) => `<rect width="30" height="20" fill="${b}"/><rect width="30" height="6.67" fill="${a}"/><rect y="13.33" width="30" height="6.67" fill="${c}"/>`;
const V3 = (a, b, c) => `<rect width="30" height="20" fill="${b}"/><rect width="10" height="20" fill="${a}"/><rect x="20" width="10" height="20" fill="${c}"/>`;
const star = (cx, cy, r, fill) => {
  let d = "";
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * .45 : r; d += `${i ? "L" : "M"}${(cx + rr * Math.cos(a)).toFixed(2)} ${(cy + rr * Math.sin(a)).toFixed(2)}`; }
  return `<path d="${d}Z" fill="${fill}"/>`;
};
const FLAGS = {
  fr: V3("#1f4fa8", "#fff", "#e1313b"),
  it: V3("#1d9a4b", "#fff", "#d9303a"),
  ru: H3("#fff", "#1f4fa8", "#d52b1e"),
  de: H3("#111", "#d52b1e", "#f5c518"),
  in: H3("#ff9933", "#fff", "#138808") + `<circle cx="15" cy="10" r="2.6" fill="none" stroke="#1f3a93" stroke-width="1"/>`,
  jp: `<rect width="30" height="20" fill="#fff"/><circle cx="15" cy="10" r="5.5" fill="#bc002d"/>`,
  cn: `<rect width="30" height="20" fill="#de2910"/>${star(6, 6, 3.6, "#ffde00")}`,
  gb: `<rect width="30" height="20" fill="#1f3a93"/><path d="M0 0L30 20M30 0L0 20" stroke="#fff" stroke-width="4"/><path d="M0 0L30 20M30 0L0 20" stroke="#c8102e" stroke-width="1.5"/><path d="M15 0V20M0 10H30" stroke="#fff" stroke-width="6"/><path d="M15 0V20M0 10H30" stroke="#c8102e" stroke-width="3.4"/>`,
  us: `<rect width="30" height="20" fill="#fff"/>${[0, 2, 4, 6, 8, 10, 12].map((i) => `<rect y="${i * 1.54}" width="30" height="1.54" fill="#b22234"/>`).join("")}<rect width="13" height="10.8" fill="#3c3b6e"/>`,
};
/** Drapeau de la nation placé en (x, y) dans le repère du navire, de largeur w. */
export function flagSVG(nationId, x, y, w = 30) {
  const art = FLAGS[nationId]; if (!art) return "";
  const k = w / 30;
  return `<g transform="translate(${x} ${y}) scale(${k})"><rect x="-1" y="-1" width="32" height="22" rx="2" fill="#0006"/>${art}</g>`;
}

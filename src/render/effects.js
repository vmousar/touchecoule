// Effets visuels sur les grilles : bulle de résultat, missile, explosion, gerbe d'eau, torpille, sonar.
// Aucune règle de jeu ici : on reçoit seulement quelle grille ("enemy" | "me") et quelle case.
import { $ } from "../ui/dom.js?v=40";

// Bulle de résultat sur la grille, dans la moitié opposée à la case visée pour ne jamais la cacher
const popTimers = {};
export function shotPopup(which, s, text) {
  const stage = $("fx-" + which).parentElement;
  let el = stage.querySelector(".shot-pop");
  if (!el) { el = document.createElement("div"); el.className = "shot-pop"; stage.append(el); }
  const icon = { miss: "💧", hit: "💥", sunk: "🔥", sonar: "🔍" }[s.result];
  el.className = `shot-pop ${s.result} ${s.y < 5 ? "low" : "high"}`;
  el.textContent = `${icon} ${text}`;
  void el.offsetWidth; el.classList.add("show");
  clearTimeout(popTimers[which]);
  popTimers[which] = setTimeout(() => el.classList.remove("show"), s.result === "sunk" ? 2600 : 1600);
}

// ---------- Effets visuels ----------
export const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
export function cellCenter(which, x, y) {
  const board = $("board-" + which), fx = $("fx-" + which);
  const c = board.querySelector(`.cell[data-x="${x}"][data-y="${y}"]`);
  if (!c) return null;
  const a = c.getBoundingClientRect(), b = fx.getBoundingClientRect();
  return { x: a.left - b.left + a.width / 2, y: a.top - b.top + a.height / 2, w: b.width, h: b.height, size: a.width };
}
export function spawn(which, cls, px, py, html = "") {
  const el = document.createElement("div");
  el.className = cls; el.style.left = px + "px"; el.style.top = py + "px"; el.innerHTML = html;
  $("fx-" + which).append(el);
  return el;
}
/** Torpille qui file vers la case visée (depuis le bas pour mes tirs, depuis le haut pour ceux de l'adversaire). */
export function torpedo(which, x, y) {
  const t = cellCenter(which, x, y);
  if (!t || reduceMotion) return;
  const fromBottom = which === "enemy";
  const sx = t.w / 2, sy = fromBottom ? t.h + 30 : -30;
  const angle = Math.atan2(t.y - sy, t.x - sx) * 180 / Math.PI + 90;
  const el = spawn(which, "torpedo missile", 0, 0, '<i class="flame"></i>');
  const anim = el.animate([
    { transform: `translate(${sx}px, ${sy}px) rotate(${angle}deg) scale(.7)`, opacity: .4 },
    { transform: `translate(${t.x}px, ${t.y}px) rotate(${angle}deg) scale(1)`, opacity: 1 },
  ], { duration: 600, easing: "cubic-bezier(.5,0,.9,.6)" });
  // traînée de fumée : une bouffée toutes les ~30 ms là où se trouve le missile
  const trail = setInterval(() => {
    const m = new DOMMatrix(getComputedStyle(el).transform);
    const puff = spawn(which, "puff", m.e, m.f);
    puff.style.setProperty("--r", `${Math.random() * 360}deg`);
    setTimeout(() => puff.remove(), 900);
  }, 30);
  anim.onfinish = () => { clearInterval(trail); el.remove(); };
}
export function chunks(n, dist) {
  let h = "";
  for (let i = 0; i < n; i++) { const a = -Math.PI * Math.random(), d = dist * (.5 + Math.random() * .7); h += `<span class="chunk" style="--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d}px"></span>`; }
  return h;
}
export function particles(n, dist) {
  let h = "";
  for (let i = 0; i < n; i++) {
    const a = (Math.PI * 2 * i) / n + Math.random() * .5, d = dist * (.5 + Math.random() * .6);
    h += `<span class="p" style="--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d}px"></span>`;
  }
  return h;
}
export function impact(which, x, y, result) {
  const t = cellCenter(which, x, y);
  if (!t || reduceMotion) return;
  if (result === "miss") {
    let drops = "";
    for (let i = 0; i < 9; i++) { const a = Math.PI + (Math.PI * i) / 8, d = t.size * (.8 + Math.random() * .7); drops += `<span class="drop" style="--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d * .6}px"></span>`; }
    const el = spawn(which, "splash", t.x, t.y, `<span class="mist"></span><span class="wave"></span><span class="wave"></span><span class="wave"></span><span class="column"></span>${drops}`);
    setTimeout(() => el.remove(), 1400);
  } else {
    const big = result === "sunk";
    const el = spawn(which, "boom" + (big ? " big" : ""), t.x, t.y,
      `<span class="flash"></span><span class="core"></span><span class="shock"></span><span class="ring"></span><span class="plume"></span><span class="plume"></span><span class="plume"></span>${particles(big ? 18 : 10, t.size * (big ? 2.6 : 1.6))}${chunks(big ? 10 : 6, t.size * (big ? 2.2 : 1.4))}`);
    setTimeout(() => el.remove(), 2600);
    // Secousse sur la grille et les navires seulement : le calque et la bulle restent immobiles
    for (const el of [$("board-" + which), $("ships-" + which)]) { el.classList.remove("shake"); void el.offsetWidth; el.classList.add("shake"); }
    // léger zoom vers l'explosion
    for (const el of [$("board-" + which), $("ships-" + which), $("fx-" + which)]) {
      el.animate([{ transform: "scale(1)" }, { transform: `scale(${big ? 1.07 : 1.035})`, offset: .25 }, { transform: "scale(1)" }],
        { duration: big ? 900 : 550, easing: "ease-out", composite: "add" }).ready.catch(() => {});
      el.style.transformOrigin = `${t.x}px ${t.y}px`;
    }
    if (big && navigator.vibrate) navigator.vibrate([60, 40, 120]);
    else if (navigator.vibrate) navigator.vibrate(40);
  }
}

/** Torpille ligne : file de la colonne A jusqu'au bord, le long de la ligne choisie. */
export function lineTorpedo(which, n, col = false) {
  const a = col ? cellCenter(which, n, 0) : cellCenter(which, 0, n), b = col ? cellCenter(which, n, 9) : cellCenter(which, 9, n);
  if (!a || reduceMotion) return;
  const el = spawn(which, "torpedo line", 0, 0);
  const rot = col ? 180 : 90;
  el.animate([
    { transform: `translate(${a.x - (col ? 0 : a.size)}px, ${a.y - (col ? a.size : 0)}px) rotate(${rot}deg)`, opacity: .3 },
    { transform: `translate(${b.x}px, ${b.y}px) rotate(${rot}deg)`, opacity: 1 },
  ], { duration: 850, easing: "linear" }).onfinish = () => el.remove();
}
/** Onde sonar sur la zone 3×3. */
export function sonarPing(which, x, y) {
  const t = cellCenter(which, x, y);
  if (!t || reduceMotion) return;
  const el = spawn(which, "sonar-ping", t.x, t.y, "<span></span><span></span><span></span>");
  el.style.setProperty("--r", `${t.size * 3.4}px`);
  setTimeout(() => el.remove(), 1800);
}


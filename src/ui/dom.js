// Petits outils d'interface partagés : accès aux éléments, écrans, bandeau d'info (toast).
export const $ = (id) => document.getElementById(id);
export const show = (screen) => document.querySelectorAll(".screen").forEach((s) => (s.hidden = s.id !== screen));
let toastTimer;
export function toast(msg, ms = 2500, onTap = null) {
  const t = $("toast"); t.textContent = msg; t.hidden = false;
  t.onclick = onTap ? () => { t.hidden = true; onTap(); } : null;
  t.classList.toggle("tap", !!onTap);
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), ms);
}


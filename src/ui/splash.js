// Écran de démarrage : on le garde au moins un court instant pour éviter un flash.
const shownAt = performance.now();
let done = false;
export function hideSplash(minMs = 700) {
  if (done) return; done = true;
  const el = document.getElementById("splash"); if (!el) return;
  setTimeout(() => { el.classList.add("gone"); setTimeout(() => el.remove(), 600); }, Math.max(0, minMs - (performance.now() - shownAt)));
}

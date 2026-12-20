// Indicateur de connexion : point dans la barre du haut + bandeau quand le réseau coupe.
// Ne connaît pas Firebase : main.js lui transmet les métadonnées des écoutes Firestore (report).
import { $, toast } from "./dom.js?v=44";

const LABELS = {
  online: "Connecté",
  sync: "Reconnexion…",
  offline: "Hors ligne",
};
let state = "online", visible = false, inDuo = false, meta = { fromCache: false, hasPendingWrites: false };
let pendingSince = 0, lostAt = 0, timer = null, onBack = () => {};

function compute() {
  if (!navigator.onLine) return "offline";
  const now = Date.now();
  if (meta.fromCache || (meta.hasPendingWrites && now - pendingSince > 4000)) return "sync";
  return "online";
}

function render() {
  const next = visible ? compute() : "online";
  if (next !== state) {
    if (next !== "online" && state === "online") lostAt = Date.now();
    if (next === "online" && state !== "online") {
      if (Date.now() - lostAt > 2500) toast("Connexion rétablie, la partie reprend");
      onBack();
    }
    state = next;
  }
  const dot = $("conn-dot");
  dot.hidden = !visible;
  dot.dataset.state = state;
  dot.title = dot.ariaLabel = `Connexion : ${LABELS[state]}`;
  const bar = $("conn-banner");
  // petit délai pour l'orange : évite le clignotement au démarrage
  const show = visible && (state === "offline" || (state === "sync" && Date.now() - lostAt > 2500));
  bar.hidden = !show;
  bar.dataset.state = state;
  if (show) bar.textContent = state === "offline"
    ? (inDuo ? "Hors ligne : la partie reprendra toute seule dès que le réseau revient." : "Hors ligne : tu peux quand même jouer contre l'ordinateur.")
    : "Connexion perdue, reconnexion en cours…";
  document.body.classList.toggle("conn-lost", show);
}

/** Démarre la surveillance. back() est appelé quand la connexion revient. */
export function initConnection(back) {
  onBack = back || onBack;
  addEventListener("online", render);
  addEventListener("offline", render);
  document.addEventListener("visibilitychange", render);
  $("conn-dot").onclick = () => toast({
    online: "Connecté : les coups partent en direct.",
    sync: "Connexion instable : reconnexion en cours…",
    offline: "Pas de réseau : la partie à deux reprendra quand il revient.",
  }[state]);
  clearInterval(timer);
  timer = setInterval(render, 1000);
  render();
}
/** Métadonnées d'une écoute Firestore (fromCache = données pas confirmées par le serveur). */
export function report(m) {
  if (m.hasPendingWrites && !meta.hasPendingWrites) pendingSince = Date.now();
  meta = { fromCache: !!m.fromCache, hasPendingWrites: !!m.hasPendingWrites };
  render();
}
/** Point visible seulement pour un joueur connecté (le jeu solo invité n'a pas besoin du réseau). */
export function setConnVisible(v) { visible = v; if (!v) meta = { fromCache: false, hasPendingWrites: false }; render(); }
export function setDuo(v) { inDuo = v; render(); }
export const isOffline = () => visible && state === "offline";

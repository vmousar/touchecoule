// Réactions rapides en partie à deux : un plateau d'emojis et de petites phrases,
// et une bulle qui s'affiche brièvement sans bloquer les appuis sur la grille.
// Ce module ne connaît pas Firebase : main.js lui passe la fonction d'envoi.
import { $ } from "./dom.js?v=44";

export const REACTIONS = [
  "👍", "😂", "😮", "😱", "😡", "🔥", "💥", "🎯",
  "Bien joué !", "Raté 😜", "Aïe !", "À toi !", "Pas mal…", "Je t'aurai !",
];

let sendFn = null, busy = false, bubbleTimer;

export function initReactions(send) {
  sendFn = send;
  const tray = $("react-tray");
  tray.innerHTML = REACTIONS.map((r, i) =>
    `<button class="react-item${[...r].length <= 2 ? " emoji" : ""}" data-i="${i}">${r}</button>`).join("");
  tray.onclick = async (e) => {
    const b = e.target.closest(".react-item");
    if (!b || busy) return;
    e.stopPropagation();
    busy = true; tray.hidden = true;
    try { await sendFn?.(REACTIONS[+b.dataset.i]); } finally { busy = false; }
  };
  $("btn-react").onclick = (e) => { e.stopPropagation(); tray.hidden = !tray.hidden; };
  document.addEventListener("click", (e) => { if (!tray.contains(e.target) && !$("btn-react").contains(e.target)) tray.hidden = true; });
}

// Affiche ou masque le bouton (parties à deux uniquement)
export function setReactionsAvailable(on) {
  $("btn-react").hidden = !on;
  if (!on) $("react-tray").hidden = true;
}

// Bulle : « mine » pour ma propre réaction (à droite), sinon celle de l'adversaire (à gauche)
export function showReaction(text, from, mine = false) {
  const el = $("react-bubble");
  el.className = "react-bubble" + (mine ? " mine" : "") + ([...text].length <= 2 ? " big" : "");
  el.innerHTML = `<small></small><span></span>`;
  el.querySelector("small").textContent = from;
  el.querySelector("span").textContent = text;
  el.hidden = false;
  void el.offsetWidth; el.classList.add("show");
  clearTimeout(bubbleTimer);
  bubbleTimer = setTimeout(() => { el.classList.remove("show"); bubbleTimer = setTimeout(() => (el.hidden = true), 300); }, 3200);
}

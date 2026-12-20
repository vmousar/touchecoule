// Réglages de l'appareil : son, volume, thème (mémorisés sur le téléphone).
import { sounds, isMuted, setMuted, getVolume, setVolume, unlock } from "../audio/sounds.js?v=43";

// Réglages du son (dans ☰ et ⚙️) : activer/couper et volume
function refreshSound() {
  document.querySelectorAll(".chk-sound").forEach((c) => (c.checked = !isMuted()));
  document.querySelectorAll(".vol").forEach((v) => { v.value = getVolume(); v.disabled = isMuted(); });
}
document.querySelectorAll(".chk-sound").forEach((c) => (c.onchange = () => { setMuted(!c.checked); refreshSound(); if (c.checked) { unlock(); sounds.place(); } }));
document.querySelectorAll(".vol").forEach((v) => (v.oninput = () => { setVolume(Number(v.value)); refreshSound(); }));
document.querySelectorAll(".vol").forEach((v) => (v.onchange = () => { unlock(); sounds.hit(); }));
refreshSound();
document.addEventListener("pointerdown", unlock, { once: true });


// Thème : sombre par défaut ; clair, tropical et glacial sont des variantes claires, radar une variante sombre.
// Les couleurs des cases de grille ne changent jamais.
const THEMES = { dark: ["#030d18", false], light: ["#e6ebf1", true], tropical: ["#e9f7f2", true], glacial: ["#eaf3fb", true], radar: ["#020d06", false] };
export function applyTheme(name) {
  if (!THEMES[name]) name = "dark";
  const [color, light] = THEMES[name], c = document.documentElement.classList;
  c.toggle("light", light);
  for (const t of Object.keys(THEMES)) c.toggle("theme-" + t, t === name);
  document.querySelector('meta[name="theme-color"]').content = color;
  document.querySelectorAll(".sel-theme").forEach((s) => (s.value = name));
}
applyTheme(localStorage.getItem("tc-theme") || "dark");
document.querySelectorAll(".sel-theme").forEach((s) => (s.onchange = () => { localStorage.setItem("tc-theme", s.value); applyTheme(s.value); }));

// Ambiance : mouettes, brume ou pluie par-dessus le jeu (décor seulement, ne bloque aucun appui)
export function applyAmbience(name) {
  const el = document.getElementById("ambience");
  el.className = "ambience amb-" + name; el.innerHTML = "";
  if (name === "gulls") for (let i = 0; i < 4; i++) el.insertAdjacentHTML("beforeend",
    `<svg class="gull" style="--y:${8 + Math.random() * 40}vh;--d:${14 + Math.random() * 10}s;--delay:${-Math.random() * 20}s;--s:${.6 + Math.random() * .6}" viewBox="0 0 40 16"><path d="M2 10 Q10 0 20 9 Q30 0 38 10" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>`);
  if (name === "fog") el.innerHTML = '<i class="fog f1"></i><i class="fog f2"></i>';
  if (name === "rain") el.innerHTML = '<i class="rain r1"></i><i class="rain r2"></i>';
  document.querySelectorAll(".sel-ambience").forEach((s) => (s.value = name));
}
applyAmbience(localStorage.getItem("tc-ambience") || "calm");
document.querySelectorAll(".sel-ambience").forEach((s) => (s.onchange = () => { localStorage.setItem("tc-ambience", s.value); applyAmbience(s.value); }));

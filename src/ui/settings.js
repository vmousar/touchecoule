// Réglages de l'appareil : son, volume, thème (mémorisés sur le téléphone).
import { sounds, isMuted, setMuted, getVolume, setVolume, unlock } from "../audio/sounds.js?v=40";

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


// Thème : sombre par défaut, clair au choix (mémorisé)
function applyTheme(light) {
  document.documentElement.classList.toggle("light", light);
  document.querySelector('meta[name="theme-color"]').content = light ? "#e6ebf1" : "#030d18";
  document.querySelectorAll(".chk-light").forEach((c) => (c.checked = light));
}
applyTheme(localStorage.getItem("tc-theme") === "light");
document.querySelectorAll(".chk-light").forEach((c) => (c.onchange = (e) => { localStorage.setItem("tc-theme", e.target.checked ? "light" : "dark"); applyTheme(e.target.checked); }));

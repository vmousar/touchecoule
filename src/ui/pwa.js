// Application installable : service worker (hors ligne, mises à jour) et bouton « Installer ».
import { $ } from "./dom.js?v=46";

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((r) => r.update()).catch(() => {});
  // Quand une nouvelle version de l'app est installée, on recharge une fois pour l'utiliser
  let reloaded = false;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadController && !reloaded) { reloaded = true; location.reload(); }
  });
}
let installPrompt = null;
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e; $("btn-install").hidden = false; });
$("btn-install").onclick = async () => { if (!installPrompt) return; installPrompt.prompt(); installPrompt = null; $("btn-install").hidden = true; };


// Service worker : l'app s'ouvre même sans réseau, et la partie contre l'ordinateur se joue hors ligne
// (les parties à deux, elles, ont besoin d'Internet).
const VERSION = "tc-v49";
const SHELL = [
  "./", "index.html", "manifest.webmanifest",
  "styles/base.css", "styles/effects.css", "styles/layout.css", "styles/special-mode.css", "styles/end-screen.css",
  "styles/theme-light.css", "styles/themes.css", "styles/graphics.css", "styles/placement.css", "styles/reactions.css", "styles/responsive.css", "styles/ambience-themes.css",
  "src/main.js", "src/ui/dom.js", "src/ui/pwa.js", "src/ui/settings.js", "src/ui/icons.js", "src/ui/splash.js", "src/ui/reactions.js", "src/ui/connection.js", "styles/connection.css", "styles/splash.css", "assets/icons/icon.svg", "assets/icons/apple-touch-icon.png",
  "src/game/index.js", "src/game/rules.js", "src/game/ai.js", "src/game/weapons.js", "src/game/marks.js", "src/game/voice.js",
  "src/render/board.js", "src/render/effects.js", "src/render/ships.js", "src/render/medal.js", "src/render/flags.js",
  "src/audio/sounds.js", "src/data/nations.js", "src/firebase/load.js", "src/game/elo.js", "styles/online.css",
  "src/online/context.js", "src/online/server.js", "src/online/profile.js", "src/online/rating.js", "src/online/matchmaking.js", "src/online/clock.js", "src/online/friends.js", "src/online/league.js", "src/firebase/client.js", "src/firebase/config.js",
  "assets/icons/icon-192.png", "assets/icons/icon-512.png", "assets/icons/icon-maskable-512.png",
];
// Hors du site : SDK Firebase et police. Mis en cache dès l'installation, sans bloquer si l'un échoue.
const SDK = "https://www.gstatic.com/firebasejs/13.5.1/";
const EXTRA = [SDK + "firebase-app.js", SDK + "firebase-auth.js", SDK + "firebase-firestore.js", SDK + "firebase-functions.js",
  "https://fonts.googleapis.com/css2?family=Russo+One&display=swap"];
const isExternalStatic = (u) => (u.hostname === "www.gstatic.com" && u.pathname.startsWith("/firebasejs/"))
  || u.hostname === "fonts.googleapis.com" || u.hostname === "fonts.gstatic.com";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)
    .then(() => Promise.all(EXTRA.map((u) => c.add(new Request(u, { mode: "cors" })).catch(() => {})))))
    .then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  // SDK Firebase (versionné, ne change jamais) et police : cache d'abord
  if (isExternalStatic(url)) {
    e.respondWith(caches.match(e.request, { ignoreVary: true }).then((r) => r || fetch(e.request).then((res) => {
      if (res.ok || res.type === "opaque") { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
      return res;
    })));
    return;
  }
  // Fichiers de l'app : réseau d'abord (pour recevoir les mises à jour), cache si hors ligne
  if (url.origin === location.origin && !url.pathname.startsWith("/__/")) {
    // "no-cache" : toujours redemander au serveur si le fichier a changé (évite un mélange ancienne/nouvelle version)
    // Réseau qui rame (ou mode avion mal détecté) : au-delà de 4 s on sert la copie locale.
    const cached = () => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match("index.html"));
    const net = fetch(e.request, { cache: "no-cache" }).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
      return res;
    });
    e.respondWith(new Promise((resolve) => {
      let done = false;
      const fallback = () => cached().then((r) => { if (!done && r) { done = true; resolve(r); } else if (!done) net.then(resolve, () => resolve(Response.error())); });
      const t = setTimeout(fallback, 4000);
      net.then((res) => { if (!done) { done = true; clearTimeout(t); resolve(res); } }, () => { clearTimeout(t); fallback(); });
    }));
  }
});

// Toucher une notification « à toi de jouer » ouvre la partie
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || "./", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    const c = list[0];
    if (c) { c.navigate(url); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});

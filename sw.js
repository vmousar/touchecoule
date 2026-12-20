// Service worker : l'app s'ouvre même sans réseau (le jeu en ligne, lui, a besoin d'Internet).
const VERSION = "tc-v44";
const SHELL = [
  "./", "index.html", "manifest.webmanifest",
  "styles/base.css", "styles/effects.css", "styles/layout.css", "styles/special-mode.css", "styles/end-screen.css",
  "styles/theme-light.css", "styles/themes.css", "styles/graphics.css", "styles/placement.css", "styles/reactions.css", "styles/responsive.css", "styles/ambience-themes.css",
  "src/main.js", "src/ui/dom.js", "src/ui/pwa.js", "src/ui/settings.js", "src/ui/icons.js", "src/ui/splash.js", "src/ui/reactions.js", "src/ui/connection.js", "styles/connection.css", "styles/splash.css", "assets/icons/icon.svg", "assets/icons/apple-touch-icon.png",
  "src/game/index.js", "src/game/rules.js", "src/game/ai.js", "src/game/weapons.js", "src/game/marks.js", "src/game/voice.js",
  "src/render/board.js", "src/render/effects.js", "src/render/ships.js", "src/render/medal.js", "src/render/flags.js",
  "src/audio/sounds.js", "src/data/nations.js", "src/firebase/client.js", "src/firebase/config.js",
  "assets/icons/icon-192.png", "assets/icons/icon-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  // SDK Firebase (versionné, ne change jamais) : cache d'abord
  if (url.hostname === "www.gstatic.com" && url.pathname.startsWith("/firebasejs/")) {
    e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request).then((res) => {
      const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); return res;
    })));
    return;
  }
  // Fichiers de l'app : réseau d'abord (pour recevoir les mises à jour), cache si hors ligne
  if (url.origin === location.origin && !url.pathname.startsWith("/__/")) {
    // "no-cache" : toujours redemander au serveur si le fichier a changé (évite un mélange ancienne/nouvelle version)
    e.respondWith(fetch(e.request, { cache: "no-cache" }).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match("index.html"))));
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

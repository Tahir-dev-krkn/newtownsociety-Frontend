const CACHE_NAME = "new-town-society-v7";
const APP_SHELL = [
  "/",
  "/manifest.json",
  "/manifest.webmanifest",
  "/logo.png",
  "/icon-192.png",
  "/icon-512.png",
  "/icons/new-town-icon-192.png",
  "/icons/new-town-icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .catch(() => undefined),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      ),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== "GET" || url.origin !== self.location.origin) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put("/", copy));
          return response;
        })
        .catch(() => caches.match("/")),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => cached || fetch(request)),
  );
});

/* ======================================================================== GATE
 * Someone is at the barrier and the flat has to answer. This runs with the app
 * closed and the phone locked, which is the whole reason the gate works at all.
 */

self.addEventListener("push", (event) => {
  /* Never let a malformed payload swallow the notification: a resident seeing
     "Someone is at the gate" with no detail still beats seeing nothing. */
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {};
  }

  const title = payload.title || "New Town Society";
  const body = payload.body || "Someone is at the gate.";
  const data = payload.data || {};

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/icons/new-town-icon-192.png",
      badge: "/icons/new-town-icon-192.png",
      data,
      /* One tag per visit, so a re-send replaces the old buzz instead of
         stacking three notifications about the same person at the gate. */
      tag: data.visitId ? `gate-${data.visitId}` : "gate",
      renotify: Boolean(data.visitId),
      requireInteraction: data.type === "gate_visit",
      vibrate: [200, 100, 200],
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = event.notification.data && event.notification.data.type === "gate_visit" ? "/?screen=visitors" : "/";

  /* Focus the tab they already have open rather than piling up new ones. */
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes(self.location.origin) && "focus" in client) {
          if ("navigate" in client) client.navigate(target).catch(() => undefined);
          return client.focus();
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});

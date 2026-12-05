/* Pure Palette Admin — service worker. Scope: /admin/ only (the public website is NOT touched).
   Network-first for the app files so updates always arrive; cache is only an offline fallback.
   Supabase / API requests (other domains) are never intercepted or cached. */
var CACHE = "pp-admin-v2";
var SHELL = [
  "./", "./index.html", "./admin.css", "./admin.js", "./pwa.js", "./manifest.webmanifest",
  "../config.js", "../supabase.js", "../defaults.js",
  "./icons/icon-192.png", "./icons/icon-512.png", "./icons/apple-touch-icon.png"
];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(SHELL.map(function (u) { return c.add(u).catch(function () {}); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;     /* never touch Supabase etc. */
  var inAdmin = url.pathname.indexOf(new URL("./", self.location).pathname) === 0;
  var shared = /\/(config|supabase|defaults)\.js$/.test(url.pathname);
  if (!inAdmin && !shared) return;                                              /* leave the public site alone */
  e.respondWith(
    fetch(req).then(function (res) {
      if (res && res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); }
      return res;
    }).catch(function () {
      return caches.match(req).then(function (hit) {
        return hit || (req.mode === "navigate" ? caches.match("./index.html") : Response.error());
      });
    })
  );
});

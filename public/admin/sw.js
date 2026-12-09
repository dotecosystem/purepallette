/* Pure Palette Admin — service worker. Scope: /admin/ only (the public website is NOT touched).
   SECURITY RULES
   - Only the fixed list of static app files below is ever cached (an allow-list, never "everything").
   - Nothing with user data is cached: Supabase/API calls are on another origin and are never intercepted.
   - Responses marked Cache-Control: no-store are never stored.
   - Sign-out wipes every cache (done by the page, see supabase.js signOut) and old caches are deleted on update.
   Network-first so a new version always arrives immediately; the cache is only an offline fallback. */
var CACHE = "pp-admin-v3";
var SHELL = [
  "./", "./index.html", "./admin.css", "./admin.js", "./pwa.js", "./manifest.webmanifest",
  "../config.js", "../ts.js", "../supabase.js", "../defaults.js",
  "./icons/icon-192.png", "./icons/icon-512.png", "./icons/apple-touch-icon.png"
];
var ALLOWED = SHELL.map(function (u) { return new URL(u, self.location).pathname; });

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

self.addEventListener("message", function (e) {
  if (e.data && e.data.type === "clear") e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return caches.delete(k); })); }));
});

self.addEventListener("fetch", function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;     /* never touch Supabase etc. */
  if (ALLOWED.indexOf(url.pathname) === -1) return;                             /* not an app-shell file: browser handles it, nothing cached */
  e.respondWith(
    fetch(req).then(function (res) {
      var cc = (res.headers.get("Cache-Control") || "").toLowerCase();
      if (res && res.ok && res.type === "basic" && cc.indexOf("no-store") === -1) {
        var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(url.pathname, copy); });
      }
      return res;
    }).catch(function () {
      return caches.match(url.pathname).then(function (hit) { return hit || (req.mode === "navigate" ? caches.match(new URL("./index.html", self.location).pathname) : Response.error()); });
    })
  );
});

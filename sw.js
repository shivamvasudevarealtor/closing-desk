/* Service worker: keeps the app opening when the connection is poor.
   - Same-site files: saved copy first, so pages open at once; each one is refreshed in the background.
     A release changes CACHE: the new files are fetched in full, then health.js reloads the page or offers a Refresh button.
   - Google Fonts: saved copy first, refreshed in the background.
   - Supabase (your contacts) is never touched here, so no contact data is ever stored by this file. */
var CACHE = "realtor-os-v47";
var SHELL = ["./", "index.html", "builders.html", "builders.css", "builders-core.js", "builders-data.js", "builders-ui.js", "builders-views.js", "builders.js", "builders-pdf.js", "vendor/jspdf.umd.min.js", "home.html", "home.css", "home.js", "affirm.js", "map.html", "map.css", "map.js", "map-data.js", "wishes.html", "wishes.css", "wishes-core.js", "wishes.js", "ros.css", "glass.css", "crm-core.js", "day-core.js", "tasks-info.js", "theme.js", "slide.js", "launch.js", "app.css", "board.js", "nav.css", "wide.css", "tasks.html", "tasks.css", "tasks-plan.js", "tasks-steps.js", "tasks.js", "tasks-today.js", "pillars-data.js", "tasks-all.js", "flow.js", "flow.css", "tasks-all.css", "dashboard.html", "osstats.js", "app.js", "email.js", "tell.js", "gmail.js", "unsub.html", "unsub.js", "health.js", "supa.js", "config.js", "vendor/supabase.js", "manifest.webmanifest",
  "icons/app-192-v3.png", "icons/app-512-v3.png", "icons/app-maskable-512-v3.png", "icons/app-180-v3.png"];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL.map(function (f) { return new Request(f, { cache: "reload" }); })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin === self.location.origin) {
    var nav = req.mode === "navigate";
    e.respondWith(caches.open(CACHE).then(function (c) {
      return c.match(req, { ignoreSearch: nav }).then(function (hit) {
        /* A page address can carry ?login or a sign-in reply, so pages are stored under their plain name. */
        var key = nav ? url.origin + url.pathname : req;
        var net = fetch(req, { cache: "no-cache" }).then(function (res) {
          if (res.ok && !res.redirected && (nav || !url.search)) return c.put(key, res.clone()).then(function () { return res; }, function () { return res; });
          return res;
        });
        if (hit) { e.waitUntil(net.catch(function () {})); return hit; }
        return net.catch(function () { return nav ? c.match("home.html").then(function (h) { return h || Response.error(); }) : Response.error(); });
      });
    }));
  } else if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    e.respondWith(caches.open(CACHE).then(function (c) {
      return c.match(req).then(function (hit) {
        var net = fetch(req).then(function (res) { if (res.ok || res.type === "opaque") c.put(req, res.clone()); return res; }).catch(function () { return hit; });
        return hit || net;
      });
    }));
  }
});

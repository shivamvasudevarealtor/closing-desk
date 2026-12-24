/* Keeps every page quick and steady. Loaded before supa.js.
   - HEALTH.fetch: every database call gives up after a set time instead of hanging, and is tried again when that is safe.
   - A short problem list and speed figures, kept on this device only. No names, numbers, notes or record ids go in it.
   - Registers the offline helper (sw.js) and says when a new version is ready. */
(function () {
  "use strict";
  var KEY = "cd.health", MAX = 40, touched = false, t0 = Date.now();
  function read() { try { var j = JSON.parse(localStorage.getItem(KEY) || "null"); if (j && Array.isArray(j.log) && Array.isArray(j.ms)) return j; } catch (e) {} return { log: [], ms: [] }; }
  function write(j) { try { localStorage.setItem(KEY, JSON.stringify(j)); } catch (e) {} }
  /* Anything that could point at a person is masked before it is kept. */
  function clean(s) { return String(s || "").replace(/https?:\/\/\S+/g, function (u) { return u.split(/[?#]/)[0].split("/").pop() || "address"; }).replace(/[^\s@]+@[^\s@]+/g, "[email]").replace(/"[^"]*"|'[^']*'/g, "[text]").replace(/\+?\d[\d\s().-]{5,}\d/g, "[number]").slice(0, 160); }
  function note(kind, text) {
    var j = read(), last = j.log[j.log.length - 1], x = clean(text), page = location.pathname.split("/").pop() || "index.html";
    if (last && last.k === kind && last.x === x && last.p === page) { last.n = (last.n || 1) + 1; last.t = new Date().toISOString(); }
    else j.log.push({ t: new Date().toISOString(), k: kind, p: page, x: x });
    j.log = j.log.slice(-MAX); write(j);
  }
  function took(ms) { var j = read(); j.ms.push(Math.round(ms)); j.ms = j.ms.slice(-200); write(j); }
  function speed() {
    var a = read().ms.slice().sort(function (x, y) { return x - y; }); if (a.length < 5) return null;
    return { usual: a[Math.floor(a.length / 2)], slow: a[Math.min(a.length - 1, Math.floor(a.length * 0.95))], n: a.length };
  }
  function report(version) {
    var j = read(), s = speed();
    return ["Realtor OS problem report", "Version " + version + ", " + new Date().toISOString(), navigator.userAgent, s ? "Speed: usual " + s.usual + " ms, slowest 5% " + s.slow + " ms (" + s.n + " calls)" : "Speed: not enough calls yet"]
      .concat(j.log.length ? j.log.map(function (l) { return [l.t, l.k, l.p, l.x].join(" | ") + (l.n ? " x" + l.n : ""); }) : ["No problems recorded."]).join("\n");
  }

  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  /* Reads can always be repeated. So can patch_contact(s): it sets fields to given values, and each contact's saves wait in line.
     Other saves, sign-in and the paid Claude calls are never repeated. */
  function plan(url, method) {
    var u = String(url);
    if (/\/functions\/v1\//.test(u)) return { ms: 120000, tries: 1 };
    if (/\/auth\/v1\//.test(u)) return { ms: 20000, tries: 1 };
    var again = method === "GET" || method === "HEAD" || /\/rpc\/patch_contacts?(\?|$)/.test(u);
    return { ms: 15000, tries: again ? 3 : 1, rest: true };
  }
  function hfetch(input, init) {
    var url = typeof input === "string" ? input : (input && input.url) || String(input), method = String((init && init.method) || (input && input.method) || "GET").toUpperCase(), p = plan(url, method), outer = init && init.signal;
    function once(n) {
      var c = new AbortController(), late = false, start = Date.now(), stop = function () { c.abort(); };
      var timer = setTimeout(function () { late = true; c.abort(); }, p.ms);
      if (outer) { if (outer.aborted) c.abort(); else outer.addEventListener("abort", stop); }
      function end() { clearTimeout(timer); if (outer) outer.removeEventListener("abort", stop); }
      return fetch(input, Object.assign({}, init, { signal: c.signal })).then(function (r) {
        if (!p.rest) return r;
        /* The clock covers the whole answer, not just its first line. */
        return r.arrayBuffer().then(function (b) { return new Response(r.status === 204 || r.status === 205 || r.status === 304 ? null : b, { status: r.status, statusText: r.statusText, headers: r.headers }); });
      }).then(function (r) {
        end(); if (p.rest) took(Date.now() - start);
        if (r.status >= 502 && r.status <= 504 && n < p.tries) return wait(600 * n).then(function () { return once(n + 1); });
        if (r.status >= 500) note("server", method + " " + r.status);
        return r;
      }, function (e) {
        end();
        if (outer && outer.aborted) throw e;
        if (n < p.tries && navigator.onLine !== false && (!late || n < 2)) return wait(600 * n).then(function () { return once(n + 1); });
        if (navigator.onLine !== false) note(late ? "timeout" : "network", method + " " + (late ? "no answer in " + p.ms / 1000 + " s" : (e && e.message)));
        throw late ? new Error("The server took too long to answer") : e;
      });
    }
    return once(1);
  }

  window.addEventListener("error", function (e) { if (e && e.message) note("error", e.message + " (" + String(e.filename || "").split("/").pop() + ":" + (e.lineno || 0) + ")"); });
  window.addEventListener("unhandledrejection", function (e) { var r = e && e.reason; note("error", (r && (r.message || r.code)) || r || "unknown"); });

  /* ---------- new version ---------- */
  ["pointerdown", "keydown", "input"].forEach(function (n) { window.addEventListener(n, function () { touched = true; }, { capture: true, passive: true }); });
  function fresh() {
    var last = 0; try { last = Number(sessionStorage.getItem("cd.upd")) || 0; } catch (e) {}
    if (!touched && Date.now() - t0 < 8000 && Date.now() - last > 60000) { try { sessionStorage.setItem("cd.upd", String(Date.now())); } catch (e) {} location.reload(); return; }
    if (document.getElementById("newVer")) return;
    var b = document.createElement("button"); b.id = "newVer"; b.type = "button"; b.className = "newver"; b.textContent = "New version ready. Refresh"; b.onclick = function () { location.reload(); };
    document.body.appendChild(b);
  }
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    var had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", function () { if (had) fresh(); had = true; });
    window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () {}); });
  }
  window.HEALTH = { fetch: hfetch, note: note, speed: speed, report: report, clean: clean };
})();

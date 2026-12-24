/* Changing tabs on a phone slides the page: to the left when the new tab is further right in the bottom bar, to the right when it is before.
   Works between pages (home, tasks, builders) and between the tabs inside index.html. The look is in glass.css.
   Phones that can't do it simply switch, as before. */
(function () {
  "use strict";
  var root = document.documentElement, TAB = { today: 2, lists: 2, pipeline: 3, email: 4, more: 6 }, PAGE = { "": 0, "home.html": 0, "map.html": 0.5, "wishes.html": 0.5, "tasks.html": 1, "index.html": 2, "builders.html": 5 };
  function place(page, hash) { return page === "index.html" && TAB[hash] ? TAB[hash] : PAGE[page]; }
  function here() { return place(location.pathname.split("/").pop(), location.hash.slice(1)); }
  function phone() { return window.matchMedia("(max-width: 1023px)").matches && !window.matchMedia("(prefers-reduced-motion: reduce)").matches; }
  function dress(vt, from, to) {
    var d = to > from ? "next" : "prev"; root.setAttribute("data-slide", d);
    function off() { if (root._slide === vt) root.removeAttribute("data-slide"); }
    root._slide = vt; vt.finished.then(off, off); vt.ready.catch(function () {});
  }
  window.addEventListener("pageswap", function () { try { sessionStorage.setItem("cd.from", String(here())); } catch (e) {} });
  window.addEventListener("pagereveal", function (e) {
    var from = null, to = here(); try { from = sessionStorage.getItem("cd.from"); sessionStorage.removeItem("cd.from"); } catch (x) {}
    if (!e.viewTransition) return;
    if (from === null || from === "undefined" || to === undefined) return;
    if (Number(from) === to) { e.viewTransition.ready.catch(function () {}); e.viewTransition.skipTransition(); return; }
    if (phone()) dress(e.viewTransition, Number(from), to);
  });
  /* Inside index.html: draw() changes the page. */
  window.SLIDE = function (fromTab, toTab, draw) {
    var a = TAB[fromTab], b = TAB[toTab];
    if (!document.startViewTransition || a === b || !phone() || document.visibilityState !== "visible") { draw(); return; }
    root.setAttribute("data-slide", b > a ? "next" : "prev");
    dress(document.startViewTransition(draw), a, b);
  };
})();

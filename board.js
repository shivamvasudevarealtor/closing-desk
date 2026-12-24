/* Pipeline drag and drop. Works the same with a mouse (press and move) and a finger (hold, then move).
   The card lifts, a slot opens where it will land, the other cards slide out of the way, and it settles into place.
   app.js draws the board and saves the move; this file only handles the movement. */
window.BOARD = (function () {
  "use strict";
  var HOLD = 230, SLOP = 9, EDGE = 56;
  var api = { slot: function () { return 0; }, move: function () {}, asks: function () { return false; }, done: function () {} };
  var P = null, D = null, quiet = 0;
  var still = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  var EASE = "cubic-bezier(.22,1.1,.36,1)";

  function board() { return document.querySelector("#view .board"); }
  function anim(el, frames, ms) { if (still.matches || !el.animate) return null; return el.animate(frames, { duration: ms, easing: EASE }); }

  /* Remember where every card is, change something, then slide each card from its old place to its new one. */
  function rects() { var o = {}; document.querySelectorAll("#view .board .pc[data-id]").forEach(function (e) { o[e.dataset.id] = e.getBoundingClientRect(); }); return o; }
  function slide(was, skip) {
    if (still.matches) return;
    document.querySelectorAll("#view .board .pc[data-id]").forEach(function (e) {
      var a = was[e.dataset.id]; if (!a || e.dataset.id === skip) return;
      e.getAnimations && e.getAnimations().forEach(function (x) { x.cancel(); });
      var b = e.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      anim(e, [{ transform: "translate(" + dx + "px," + dy + "px)" }, { transform: "none" }], 260);
    });
  }

  /* ---------- pick up ---------- */
  function lift() {
    var c = P.card, r = c.getBoundingClientRect(), g = c.cloneNode(true);
    clearTimeout(P.timer);
    g.classList.add("bd-ghost"); g.removeAttribute("data-id"); g.setAttribute("aria-hidden", "true");
    g.style.width = r.width + "px"; g.style.height = r.height + "px";
    document.body.appendChild(g);
    D = { id: c.dataset.id, card: c, ghost: g, home: c.closest(".col"), next: c.nextElementSibling, over: c.closest(".col"), ox: P.x0 - r.left, oy: P.y0 - r.top, x: P.x, y: P.y, tilt: 0, px: P.x, big: 1, left: false, bin: null, raf: 0 };
    c.classList.add("bd-slot"); D.home.classList.add("over");
    document.body.classList.add("bd-on");
    if (D.home.dataset.stage === "Closed") {
      D.bin = document.createElement("div"); D.bin.className = "bd-bin"; D.bin.textContent = "Drop here to move to Past client"; document.body.appendChild(D.bin);
    }
    if (P.touch && navigator.vibrate) try { navigator.vibrate(12); } catch (e) {}
    frame();
  }
  function frame() {
    if (!D || D.settling) return;
    var b = board(), v = D.x - D.px; D.px = D.x;
    D.tilt += ((still.matches ? 0 : Math.max(-5, Math.min(5, v * 0.55))) - D.tilt) * 0.18; D.big += (1.04 - D.big) * 0.25;
    D.ghost.style.transform = "translate3d(" + (D.x - D.ox) + "px," + (D.y - D.oy) + "px,0) rotate(" + D.tilt.toFixed(2) + "deg) scale(" + (still.matches ? 1 : D.big).toFixed(3) + ")";
    if (b) {
      var r = b.getBoundingClientRect(), L = Math.max(0, r.left), R = Math.min(window.innerWidth, r.right), s = 0;
      if (D.x < L + EDGE) s = -(L + EDGE - D.x); else if (D.x > R - EDGE) s = D.x - (R - EDGE);
      if (s) b.scrollLeft += Math.max(-13, Math.min(13, s * 0.24));
      hover();
    }
    D.raf = requestAnimationFrame(frame);
  }
  function put(col, before) {
    var was = rects();
    if (before) col.insertBefore(D.card, before); else col.appendChild(D.card);
    slide(was, D.id);
  }
  function hover() {
    if (D.bin) {
      var q = D.bin.getBoundingClientRect(), on = D.y >= q.top - 12;
      D.bin.classList.toggle("on", on); D.ghost.classList.toggle("fade", on); D.onBin = on; if (on) return;
    }
    var hit = null;
    document.querySelectorAll("#view .board .col").forEach(function (c) { var r = c.getBoundingClientRect(); if (D.x >= r.left - 6 && D.x <= r.right + 6) hit = c; });
    if (!hit || hit === D.over) return;
    D.over.classList.remove("over"); hit.classList.add("over"); D.over = hit;
    if (hit === D.home) { put(hit, D.next); return; }
    var others = Array.prototype.filter.call(hit.querySelectorAll(".pc"), function (x) { return x !== D.card; }), i = api.slot(D.id, hit.dataset.stage);
    put(hit, others[i] || (others.length ? others[others.length - 1].nextElementSibling : hit.querySelector(".bd-empty")));
  }

  /* ---------- let go ---------- */
  function settle(ok) {
    if (!D || D.settling) return;
    var d = D, to = d.over.dataset.stage, stage = !ok ? "" : d.onBin ? "Past client" : d.over !== d.home ? to : "";
    d.settling = true; cancelAnimationFrame(d.raf);
    /* Some moves ask a question first (what they want, the deal, how it closed), so the card waits at home until that is answered. */
    if (!ok || (stage && api.asks(d.id, stage))) { if (d.over !== d.home) { d.over.classList.remove("over"); d.over = d.home; put(d.home, d.next); } }
    var from = d.ghost.style.transform, r = d.card.getBoundingClientRect(), end = "translate3d(" + r.left + "px," + r.top + "px,0) rotate(0deg) scale(1)", a;
    if (stage === "Past client") a = anim(d.ghost, [{ transform: from, opacity: 1 }, { transform: from.replace(/scale\([^)]*\)/, "scale(.7)"), opacity: 0 }], 200);
    else a = anim(d.ghost, [{ transform: from }, { transform: end }], 280);
    var over = false;
    function fin() {
      if (over) return; over = true;
      d.ghost.remove(); if (d.bin) d.bin.remove(); d.card.classList.remove("bd-slot");
      document.querySelectorAll(".col.over").forEach(function (x) { x.classList.remove("over"); });
      document.body.classList.remove("bd-on"); D = null;
      if (stage) api.move(d.id, stage);
      api.done();
    }
    if (a) { a.onfinish = fin; setTimeout(fin, 420); } else fin();
  }

  document.addEventListener("pointerdown", function (e) {
    if (P || D || e.button || !e.isPrimary) return;
    var c = e.target.closest && e.target.closest("#view .board .pc[data-id]"); if (!c) return;
    P = { id: e.pointerId, card: c, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, touch: e.pointerType !== "mouse", timer: 0 };
    if (P.touch) P.timer = setTimeout(function () { if (P && !D && P.card.isConnected) lift(); }, HOLD);
  });
  document.addEventListener("pointermove", function (e) {
    if (!P || e.pointerId !== P.id) return;
    P.x = e.clientX; P.y = e.clientY;
    if (D) { D.x = P.x; D.y = P.y; return; }
    var far = Math.abs(P.x - P.x0) + Math.abs(P.y - P.y0);
    if (P.touch) { if (far > SLOP) { clearTimeout(P.timer); P = null; } } /* a quick swipe is scrolling */
    else if (far > 5) { if (P.card.isConnected) lift(); else P = null; }
  });
  function up(ok) { return function (e) { if (!P || e.pointerId !== P.id) return; clearTimeout(P.timer); P = null; if (D) { quiet = Date.now(); settle(ok); } }; }
  document.addEventListener("pointerup", up(true));
  document.addEventListener("pointercancel", up(false));
  window.addEventListener("blur", function () { if (P) clearTimeout(P.timer); P = null; if (D) settle(false); });
  document.addEventListener("touchmove", function (e) { if (D && e.cancelable) e.preventDefault(); }, { passive: false });
  document.addEventListener("contextmenu", function (e) { if ((D || (P && P.touch)) && e.target.closest && e.target.closest(".pc")) e.preventDefault(); });
  /* Letting go is not a tap: do not open the person. */
  window.addEventListener("click", function (e) { if (Date.now() - quiet < 350 && e.target.closest && e.target.closest("#view .board")) { quiet = 0; e.preventDefault(); e.stopPropagation(); } }, true);
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && D) { e.preventDefault(); e.stopPropagation(); P = null; settle(false); } }, true);

  return { api: api, busy: function () { return !!D; }, rects: rects, slide: slide };
})();

/* Sets the saved theme (dark by default) before the page paints, so there is no flash. */
(function () {
  /* Never run inside another website's frame (clickjacking). */
  if (window.top !== window.self) { document.documentElement.style.display = "none"; try { window.top.location = window.location.href; } catch (e) {} }
  var t = "dark";
  try { var v = localStorage.getItem("cd.theme"); if (v === "light" || v === "dark") t = v; } catch (e) {}
  document.documentElement.setAttribute("data-theme", t);
  var m = document.querySelector('meta[name="theme-color"]');
  if (m) m.setAttribute("content", t === "light" ? "#F3EEE4" : "#06120D");
})();

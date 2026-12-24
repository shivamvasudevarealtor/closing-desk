/* Sets the saved theme (dark by default) before the page paints, so there is no flash. */
(function () {
  /* Never run inside another website's frame (clickjacking). */
  if (window.top !== window.self) { document.documentElement.style.display = "none"; try { window.top.location = window.location.href; } catch (e) {} }
  var t = "dark";
  try { var v = localStorage.getItem("cd.theme"); if (v === "light" || v === "dark") t = v; } catch (e) {}
  document.documentElement.setAttribute("data-theme", t);
  var m = document.querySelector('meta[name="theme-color"]');
  if (m) m.setAttribute("content", t === "light" ? "#F3EEE4" : "#06120D");
  /* The light and dark switch at the top of every page. Any button with data-theme-btn flips it. */
  window.THEME = {
    icon: '<svg class="ic-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/></svg><svg class="ic-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>',
    label: function () { return document.documentElement.getAttribute("data-theme") === "light" ? "Switch to dark mode" : "Switch to light mode"; },
    set: function (t) {
      document.documentElement.setAttribute("data-theme", t); try { localStorage.setItem("cd.theme", t); } catch (e) {}
      var c = document.querySelector('meta[name="theme-color"]'); if (c) c.setAttribute("content", t === "light" ? "#F3EEE4" : "#06120D");
      document.querySelectorAll("[data-theme-btn]").forEach(function (b) { b.setAttribute("aria-label", window.THEME.label()); });
    }
  };
  document.addEventListener("click", function (e) {
    if (e.target && e.target.closest && e.target.closest("[data-theme-btn]")) window.THEME.set(document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light");
  });
  document.addEventListener("DOMContentLoaded", function () { document.querySelectorAll("[data-theme-btn]").forEach(function (b) { b.setAttribute("aria-label", window.THEME.label()); }); });
})();

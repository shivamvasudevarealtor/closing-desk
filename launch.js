/* Home is the first page of the app. Opening the main address (Home Screen icon, bookmark, link or refresh) always goes to Home.
   Links to Clients name their tab (index.html#today), and the other pages ask for the sign-in form with index.html?login,
   so both stay where they were told. The time mark stops a loop if Home sends you straight back here. */
(function () {
  if (!/\/(index\.html)?$/.test(location.pathname) || location.hash || location.search) return;
  var last = 0;
  try { last = Number(sessionStorage.getItem("cd.jump")) || 0; sessionStorage.setItem("cd.jump", String(Date.now())); } catch (e) {}
  if (Date.now() - last > 4000) location.replace("home.html");
})();

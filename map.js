/* 2027 MAP: the yearly plan (map-data.js) next to the deals you record when you mark a contact closed.
   It reads your settings. The only thing it can save is the goals switch, and only when you tap it. */
(function () {
  "use strict";
  var Store = window.CDStore, P = window.MAP27, app = document.getElementById("app");
  var NS = "http://www.w3.org/2000/svg", TZ = "America/Edmonton", S = { settings: null, status: "load", busy: false, closed: {} };

  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === false || v == null) return;
      if (k === "class") el.className = v; else if (k === "text") el.textContent = v; else if (k === "html") el.innerHTML = v; else el.setAttribute(k, v === true ? "" : v);
    });
    (kids || []).forEach(function (c) { if (c == null || c === false) return; el.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return el;
  }
  function money(x) { return "$" + Math.round(x).toLocaleString("en-CA"); }
  function k(x) { return "$" + (Math.round(x / 100) / 10).toLocaleString("en-CA") + "K"; }
  function pct(x, t) { return t > 0 ? Math.min(100, Math.round(x * 100 / t)) : 0; }
  function today() {
    try { return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }
    catch (e) { return new Date().toISOString().slice(0, 10); }
  }
  function card(title, right, kids, cls) {
    return h("section", { class: "mp-card" + (cls ? " " + cls : "") }, [h("div", { class: "mp-h" }, [h("h2", { text: title }), right ? h("span", { class: "mp-r", text: right }) : null])].concat(kids));
  }
  function bar(label, got, goal, due) {
    var tip = due != null ? (got >= due ? "on pace" : (due - got) + " behind pace") : "";
    return h("div", { class: "mp-bar" }, [
      h("p", {}, [h("span", { text: label }), h("b", { class: "tn", text: got + " of " + goal })]),
      h("span", { class: "mp-track", "aria-hidden": "true" }, [h("i", { style: "width:" + pct(got, goal) + "%" }), due != null && due > 0 ? h("u", { style: "left:" + pct(due, goal) + "%" }) : null]),
      tip ? h("small", { class: got >= due ? "ok" : "late", text: tip + (due != null ? " · should be " + due + " by the end of this month" : "") }) : null
    ]);
  }

  /* ---------- the brain map ---------- */
  /* Six branches around the goal: the first three sit on the left on a laptop, the rest on the right. On a phone they run down one line. */
  function branches(g) {
    var paidNow = P.PRECON - P.PRECON_LATER;
    return [
      { id: "listings", big: String(P.LISTINGS), title: "Listings", sub: g.listings + " of " + P.LISTINGS + " done", kids: [
        ["Worth about", money(P.LISTINGS * P.AVG)], ["One every 2 months", ""], ["Feb · Apr · Jun", ""], ["Aug · Oct · Dec", ""]] },
      { id: "rhythm", big: "2", title: "Firm sales a month", sub: g.deals + " of " + P.DEALS + " done", kids: [
        ["Listing months", "1 listing + 1 buyer"], ["Other months", "2 buyers"], ["Every quarter", "6 sales"]] },
      { id: "commercial", big: k(P.COMMERCIAL), title: "Commercial", sub: "on top of residential", kids: [
        ["Every quarter", money(P.COMMERCIAL / 4)], ["A month, about", money(P.COMMERCIAL / 12)]] },
      { id: "buyers", big: String(P.BUYERS), title: "Buyers", sub: g.buyers + " of " + P.BUYERS + " done", kids: [
        [P.RESALE + " resale", money(P.RESALE * P.AVG)], [paidNow + " pre-con, paid " + P.YEAR, money(paidNow * P.AVG)], [P.PRECON_LATER + " pre-con, paid " + (P.YEAR + 1), money(P.LATER), "later"]] },
      { id: "residential", big: k(P.RESIDENTIAL), title: "Residential", sub: "paid in " + P.YEAR, kids: [
        [P.DEALS + " deals × " + money(P.AVG), money(P.WRITTEN)], ["Paid in " + (P.YEAR + 1), "− " + money(P.LATER)], ["Left for " + P.YEAR + ", rounded", "≈ " + money(P.RESIDENTIAL)]] },
      { id: "next", big: k(P.LATER), title: (P.YEAR + 1) + " head start", sub: "sold in " + P.YEAR + ", paid later", kids: [
        [P.PRECON_LATER + " pre-con deals", "× " + money(P.AVG)], ["Not in the " + k(P.GROSS), ""]] }
    ];
  }
  function brainMap(g) {
    function side(list, cls) {
      return h("ul", { class: "bm-side " + cls }, list.map(function (b) {
        var open = !S.closed[b.id];
        return h("li", { class: "bm-branch b-" + b.id + (open ? "" : " shut") }, [
          h("button", { class: "bm-node", type: "button", "data-act": "fold", "data-id": b.id, "aria-expanded": String(open), "aria-controls": "bm-" + b.id }, [
            h("b", { class: "tn", text: b.big }), h("span", {}, [h("strong", { text: b.title }), h("small", { text: b.sub })]), h("i", { class: "bm-sign", "aria-hidden": "true" })]),
          h("ul", { class: "bm-kids", id: "bm-" + b.id }, b.kids.map(function (x) {
            return h("li", { class: "bm-leaf" + (x[2] ? " " + x[2] : "") }, [h("span", { text: x[0] }), x[1] ? h("b", { class: "tn", text: x[1] }) : null]);
          }))
        ]);
      }));
    }
    var all = branches(g), svg = document.createElementNS(NS, "svg");
    svg.setAttribute("class", "bm-lines"); svg.setAttribute("aria-hidden", "true");
    return h("section", { class: "bm", "aria-label": P.YEAR + " brain map" }, [svg, side(all.slice(0, 3), "left"),
      h("div", { class: "bm-core" }, [h("span", { text: P.YEAR + " gross goal" }), h("b", { class: "tn", text: k(P.GROSS) })]), side(all.slice(3), "right")]);
  }
  /* Draws the curves from where the bubbles really are, so they follow any screen size and any folded branch. */
  function drawLines() {
    var bm = app.querySelector(".bm"); if (!bm) return;
    var wide = bm.clientWidth >= 1040, mid = !wide && bm.clientWidth >= 620; bm.classList.toggle("wide", wide); bm.classList.toggle("mid", mid);
    var svg = bm.querySelector(".bm-lines"); svg.textContent = ""; svg.setAttribute("width", 0);
    var o = bm.getBoundingClientRect();
    function box(el) { var r = el.getBoundingClientRect(); return { l: r.left - o.left, r: r.right - o.left, t: r.top - o.top, b: r.bottom - o.top, x: (r.left + r.right) / 2 - o.left, y: (r.top + r.bottom) / 2 - o.top }; }
    function line(d, cls) { var p = document.createElementNS(NS, "path"); p.setAttribute("d", d); p.setAttribute("class", cls); svg.appendChild(p); }
    function across(x1, y1, x2, y2) { var m = (x1 + x2) / 2; return "M" + x1 + " " + y1 + "C" + m + " " + y1 + " " + m + " " + y2 + " " + x2 + " " + y2; }
    function down(x1, y1, x2, y2) { return "M" + x1 + " " + y1 + "V" + (y2 - 14) + "Q" + x1 + " " + y2 + " " + (x1 + 14) + " " + y2 + "H" + x2; }
    svg.setAttribute("width", o.width); svg.setAttribute("height", o.height);
    var core = box(bm.querySelector(".bm-core"));
    Array.prototype.slice.call(bm.querySelectorAll(".bm-branch")).reverse().forEach(function (br) {
      var left = wide && br.parentNode.classList.contains("left"), n = box(br.querySelector(".bm-node")), c = br.className.match(/b-\w+/)[0];
      line(!wide ? down(12, core.b - 16, n.l, n.y) : left ? across(core.x, core.y, n.r, n.y) : across(core.x, core.y, n.l, n.y), "trunk " + c);
      if (br.classList.contains("shut")) return;
      br.querySelectorAll(".bm-leaf").forEach(function (lf) {
        var f = box(lf);
        line(!wide && !mid ? down(n.l + 20, n.b, f.l, f.y) : left ? across(n.l, n.y, f.r, f.y) : across(n.r, n.y, f.l, f.y), "twig " + c);
      });
    });
  }
  function fold(id) {
    S.closed[id] = !S.closed[id];
    var b = app.querySelector('.bm-node[data-id="' + id + '"]'); if (!b) return;
    b.setAttribute("aria-expanded", String(!S.closed[id])); b.parentNode.classList.toggle("shut", S.closed[id]); drawLines();
  }

  function render() {
    var td = today(), st = S.settings || {}, g = P.progress(st.deals, td);
    var kids = [];

    kids.push(h("header", { class: "mp-top" }, [
      h("div", { class: "mp-nav" }, [h("a", { class: "mp-back", href: "tasks.html#pillars", text: "‹ Pillars" }), h("button", { class: "ib", type: "button", "data-theme-btn": "", "aria-label": THEME.label(), html: THEME.icon })]),
      h("p", { class: "mp-eye", text: "Real estate MAP · entered by Shivam" }),
      h("h1", {}, [String(P.YEAR) + " plan: ", h("span", { text: k(P.GROSS) + " gross." })]),
      h("p", { class: "mp-lede", text: "Two firm sales every month and a new listing every two months. " + k(P.RESIDENTIAL) + " residential plus " + k(P.COMMERCIAL) + " commercial. Tap a branch to fold or open it." })
    ]));

    kids.push(brainMap(g));

    /* Where you are */
    var prog = [];
    if (!g.started) prog.push(h("p", { class: "mp-fine", text: "The plan starts Jan 1, " + P.YEAR + ". Deals you mark closed with a " + P.YEAR + " date count here." }));
    prog.push(bar("Firm sales", g.deals, P.DEALS, g.started ? g.due : null));
    prog.push(bar("Listings (sellers)", g.listings, P.LISTINGS, g.started ? g.dueListings : null));
    prog.push(bar("Buyers", g.buyers, P.BUYERS, g.started ? g.dueBuyers : null));
    prog.push(h("p", { class: "mp-fine", text: "Recorded so far is worth about " + money(g.gross) + " at " + money(P.AVG) + " a deal. Record a deal on the contact: Mark closed, then Sold a listing or Helped a buyer." }));
    kids.push(card("Where you are", S.status === "load" ? "Loading…" : S.status === "off" ? "Offline" : g.started ? "Live" : "Starts Jan 1", prog));

    /* Month by month */
    var list = h("ol", { class: "mp-months" });
    g.months.forEach(function (m) {
      var hit = m.got >= m.firm, cls = (m.now ? "now " : "") + (m.past ? (hit ? "hit" : "miss") : "");
      var plan = m.listings ? "1 listing + 1 buyer" : "2 buyers";
      list.appendChild(h("li", { class: cls.trim() }, [
        h("b", { text: m.name }),
        h("span", { class: "mp-plan", text: plan }),
        h("span", { class: "mp-dots", "aria-hidden": "true" }, [0, 1].map(function (i) { return h("i", { class: i < m.got ? "on" : "" }); })),
        h("span", { class: "tn mp-got", text: m.got + "/" + m.firm + (m.got > m.firm ? " ✓" : "") })
      ]));
    });
    kids.push(card("Month by month", "24 firm sales", [list, h("p", { class: "mp-fine", text: "Listings land in Feb, Apr, Jun, Aug, Oct and Dec. Counts come from the closing date you enter, so a firm date and a closing date in different months will show in the closing month." })]));

    /* Goals switch */
    var same = Number(st.goalYear) === P.YEAR && Number(st.listingsGoal) === P.LISTINGS && Number(st.buyersGoal) === P.BUYERS;
    if (S.settings && !same) {
      kids.push(card("Use these goals", "", [
        h("p", { class: "mp-fine", text: "Your goals in Realtor OS are " + (st.listingsGoal == null ? 20 : st.listingsGoal) + " listings and " + (st.buyersGoal == null ? 30 : st.buyersGoal) + " buyers for " + (st.goalYear || P.YEAR) + ". Switch them to the MAP so Home and Settings match: " + P.LISTINGS + " listings and " + P.BUYERS + " buyers for " + P.YEAR + "." }),
        h("button", { class: "mp-btn", type: "button", "data-act": "use", disabled: S.busy || S.status === "off" ? true : null, text: S.busy ? "Saving…" : "Use the MAP goals" })
      ], "mp-cta"));
    } else if (S.settings) {
      kids.push(h("p", { class: "mp-fine mp-done", text: "Home and Settings use these goals: " + P.LISTINGS + " listings and " + P.BUYERS + " buyers for " + P.YEAR + "." }));
    }

    app.textContent = "";
    app.appendChild(h("div", { class: "mp" }, kids));
    drawLines();
  }

  function useGoals() {
    if (S.busy) return;
    S.busy = true; render();
    Store.getSettings().then(function (cur) {
      var next = Object.assign({}, cur || {}, { goalYear: P.YEAR, listingsGoal: P.LISTINGS, buyersGoal: P.BUYERS });
      return Store.putSettings(next).then(function () { S.settings = next; });
    }).then(function () { S.busy = false; render(); }, function () { S.busy = false; render(); alert("Could not save. Check your connection and try again."); });
  }
  app.addEventListener("click", function (e) { var b = e.target.closest("[data-act='use']"); if (b) useGoals(); var f = e.target.closest("[data-act='fold']"); if (f) fold(f.getAttribute("data-id")); });
  window.addEventListener("resize", drawLines);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(drawLines);

  function load() {
    Store.getSettings().then(function (s) { S.settings = s || {}; S.status = "ok"; render(); }, function () { S.status = "off"; render(); });
  }
  function toLogin() { try { window.location.replace("index.html?login"); } catch (e) {} }

  render();
  if (!Store || !Store.configured()) { toLogin(); return; }
  Store.getSession().then(function (sess) { if (!sess) { toLogin(); return; } load(); });
  Store.onAuth(function (ev, sess) { if (ev === "SIGNED_OUT" || (!sess && ev !== "INITIAL_SESSION")) setTimeout(toLogin, 0); });
})();

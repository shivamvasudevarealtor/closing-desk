/* 2027 MAP: the yearly plan (map-data.js) next to the deals you record when you mark a contact closed.
   It reads your settings. The only thing it can save is the goals switch, and only when you tap it. */
(function () {
  "use strict";
  var Store = window.CDStore, P = window.MAP27, app = document.getElementById("app");
  var TZ = "America/Edmonton", S = { settings: null, status: "load", busy: false };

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
  function stat(big, label, sub) { return h("div", { class: "mp-stat" }, [h("b", { class: "tn", text: big }), h("span", { text: label }), sub ? h("small", { text: sub }) : null]); }
  function bar(label, got, goal, due) {
    var tip = due != null ? (got >= due ? "on pace" : (due - got) + " behind pace") : "";
    return h("div", { class: "mp-bar" }, [
      h("p", {}, [h("span", { text: label }), h("b", { class: "tn", text: got + " of " + goal })]),
      h("span", { class: "mp-track", "aria-hidden": "true" }, [h("i", { style: "width:" + pct(got, goal) + "%" }), due != null && due > 0 ? h("u", { style: "left:" + pct(due, goal) + "%" }) : null]),
      tip ? h("small", { class: got >= due ? "ok" : "late", text: tip + (due != null ? " · should be " + due + " by the end of this month" : "") }) : null
    ]);
  }
  function row(label, value, cls) { return h("li", { class: cls || "" }, [h("span", { text: label }), h("b", { class: "tn", text: value })]); }

  function render() {
    var td = today(), st = S.settings || {}, g = P.progress(st.deals, td);
    var kids = [];

    kids.push(h("header", { class: "mp-top" }, [
      h("div", { class: "mp-bar" }, [h("a", { class: "mp-back", href: "tasks.html#pillars", text: "‹ Pillars" }), h("button", { class: "ib", type: "button", "data-theme-btn": "", "aria-label": THEME.label(), html: THEME.icon })]),
      h("p", { class: "mp-eye", text: "Real estate MAP · entered by Shivam" }),
      h("h1", {}, [String(P.YEAR) + " plan: ", h("span", { text: k(P.GROSS) + " gross." })]),
      h("p", { class: "mp-lede", text: "Two firm sales every month and a new listing every two months. " + k(P.RESIDENTIAL) + " residential plus " + k(P.COMMERCIAL) + " commercial. First goal was " + k(P.FIRST_GOAL) + "." })
    ]));

    kids.push(h("div", { class: "mp-stats" }, [
      stat(k(P.GROSS), "Gross goal", k(P.RESIDENTIAL) + " residential + " + k(P.COMMERCIAL) + " commercial"),
      stat(String(P.DEALS), "Residential deals", P.LISTINGS + " listings · " + P.BUYERS + " buyers"),
      stat(money(P.AVG), "Average per deal", "gross commission"),
      stat("2 / mo", "Firm sales", "1 listing every 2 months")
    ]));

    /* Where you are */
    var prog = [];
    if (!g.started) prog.push(h("p", { class: "mp-fine", text: "The plan starts Jan 1, " + P.YEAR + ". Deals you mark closed with a " + P.YEAR + " date count here." }));
    prog.push(bar("Firm sales", g.deals, P.DEALS, g.started ? g.due : null));
    prog.push(bar("Listings (sellers)", g.listings, P.LISTINGS, g.started ? g.dueListings : null));
    prog.push(bar("Buyers", g.buyers, P.BUYERS, g.started ? g.dueBuyers : null));
    prog.push(h("p", { class: "mp-fine", text: "Recorded so far is worth about " + money(g.gross) + " at " + money(P.AVG) + " a deal. Record a deal on the contact: Mark closed, then Sold a listing or Helped a buyer." }));
    kids.push(card("Where you are", S.status === "load" ? "Loading…" : S.status === "off" ? "Offline" : g.started ? "Live" : "Starts Jan 1", prog));

    /* The math */
    kids.push(card("The math", "", [h("ul", { class: "mp-lines" }, [
      row(P.DEALS + " deals × " + money(P.AVG), money(P.WRITTEN)),
      row("Pre-con paid in 2028 (" + P.PRECON_LATER + " × " + money(P.AVG) + ")", "− " + money(P.LATER), "minus"),
      row("Residential cash in " + P.YEAR, "≈ " + money(P.RESIDENTIAL), "sum"),
      row("Commercial deals", "+ " + money(P.COMMERCIAL)),
      row("Gross " + P.YEAR, money(P.GROSS), "sum big")
    ]), h("p", { class: "mp-fine", text: "216K − 45K is 171K; the plan uses 170K. Commercial is about " + money(P.COMMERCIAL / 12) + " a month. The " + money(P.LATER) + " of pre-con lands in 2028 and gives that year a head start." })]));

    /* Deal mix */
    var mix = h("div", { class: "mp-mix", role: "img", "aria-label": P.LISTINGS + " listings, " + P.RESALE + " resale buyers, " + (P.PRECON - P.PRECON_LATER) + " pre-con buyers paid in " + P.YEAR + ", " + P.PRECON_LATER + " pre-con buyers paid in 2028" });
    [["l", P.LISTINGS], ["r", P.RESALE], ["p", P.PRECON - P.PRECON_LATER], ["q", P.PRECON_LATER]].forEach(function (x) { for (var i = 0; i < x[1]; i++) mix.appendChild(h("i", { class: x[0] })); });
    kids.push(card("Deal mix", P.DEALS + " deals", [mix, h("ul", { class: "mp-key" }, [
      h("li", {}, [h("i", { class: "l" }), h("span", { text: P.LISTINGS + " listings (sellers)" })]),
      h("li", {}, [h("i", { class: "r" }), h("span", { text: P.RESALE + " resale buyers" })]),
      h("li", {}, [h("i", { class: "p" }), h("span", { text: (P.PRECON - P.PRECON_LATER) + " pre-con buyers, paid " + P.YEAR })]),
      h("li", {}, [h("i", { class: "q" }), h("span", { text: P.PRECON_LATER + " pre-con buyers, paid 2028" })])
    ])]));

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
  }

  function useGoals() {
    if (S.busy) return;
    S.busy = true; render();
    Store.getSettings().then(function (cur) {
      var next = Object.assign({}, cur || {}, { goalYear: P.YEAR, listingsGoal: P.LISTINGS, buyersGoal: P.BUYERS });
      return Store.putSettings(next).then(function () { S.settings = next; });
    }).then(function () { S.busy = false; render(); }, function () { S.busy = false; render(); alert("Could not save. Check your connection and try again."); });
  }
  app.addEventListener("click", function (e) { var b = e.target.closest("[data-act='use']"); if (b) useGoals(); });

  function load() {
    Store.getSettings().then(function (s) { S.settings = s || {}; S.status = "ok"; render(); }, function () { S.status = "off"; render(); });
  }
  function toLogin() { try { window.location.replace("index.html?login"); } catch (e) {} }

  render();
  if (!Store || !Store.configured()) { toLogin(); return; }
  Store.getSession().then(function (sess) { if (!sess) { toLogin(); return; } load(); });
  Store.onAuth(function (ev, sess) { if (ev === "SIGNED_OUT" || (!sess && ev !== "INITIAL_SESSION")) setTimeout(toLogin, 0); });
})();

/* Home: your five pillars, the day's calendar and tasks, today's five people, and where the business stands.
   Reads your contacts, your calendar, your tasks and Claude's tasks. The only things it saves are the ones you tap:
   a call outcome (Talked / Messaged / No answer / Later), a note, a contact type, a task tick, or a task you add. */
(function () {
  "use strict";
  var Store = window.CDStore, CRM = window.CRM, TD = window.TDAY, Stats = window.CDStats, DAY = window.CDDay, AFF = window.AFFIRM, FLOW = window.FLOW;
  var TZ = "America/Edmonton", CACHE = "cd.home2", FIVE = 5;
  /* Log entries that mean you actually reached out to someone today. A note or a bulk email does not count. */
  var TOUCH = /^(Talked|Sent a message|No answer|Call:|Text:|WhatsApp:|Meeting:|Email:)/;
  var app = document.getElementById("app");

  /* ---------- helpers ---------- */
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
  var IC = {
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    phone: '<path d="M6.6 3.5h3l1.4 4-2 1.4a11 11 0 0 0 5.1 5.1l1.4-2 4 1.4v3a2 2 0 0 1-2.2 2A15.5 15.5 0 0 1 4.6 5.7 2 2 0 0 1 6.6 3.5z"/>',
    wa: '<path d="M4 20l1.2-4.2A8 8 0 1 1 8.4 19z"/><path d="M9.2 9.2c.3 2.4 2.6 4.6 5 5l1.2-1.2-1.8-.9-.9.7a4 4 0 0 1-1.7-1.7l.7-.9-.9-1.8z"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 7.5 12 13l8.5-5.5"/>',
    go: '<path d="M9 6l6 6-6 6"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/>',
    sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'
  };
  function svg(name) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + IC[name] + "</svg>"; }
  function ico(name, cls) { return h("span", { class: "hm-i" + (cls ? " " + cls : ""), "aria-hidden": "true", html: svg(name) }); }
  var SUN = '<svg class="ic-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/></svg><svg class="ic-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/></svg>';
  function n(x) { return Number(x).toLocaleString("en-CA"); }
  function pad(x) { return ("0" + x).slice(-2); }
  function cap(s) { s = String(s || ""); return s ? s.charAt(0).toUpperCase() + s.slice(1) : ""; }
  function edmToday() { return TD.todayStr(); }
  function clock(ms) { try { return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(ms)).replace(/\./g, "").toUpperCase(); } catch (e) { return ""; } }
  function fdate(s) { var p = s.split("-").map(Number); return new Date(p[0], p[1] - 1, p[2]).toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric" }); }
  function pct(x, total) { return total > 0 ? Math.min(100, Math.round(x * 100 / total)) : 0; }
  function who(c) { return CRM.nm(c); }

  /* ---------- state ---------- */
  var S = { contacts: null, rows: [], done: [], dueN: 0, temps: null, deals: null, stats: null, goals: null, posts: [], main: null, plan: [], settings: {},
    live: false, status: "load", at: null, saved: false, loadedAt: 0, busy: false,
    sheetId: null, order: [], notes: {}, add: {} };
  var els = {}, toastTimer = null, raf = 0, lastFocus = null;

  /* Who you already reached today, in the order you did it (order is kept for this visit). */
  function doneToday(contacts, td) {
    var out = [];
    (contacts || []).forEach(function (c) {
      if (c.stage === "Dead" || c.lastTouch !== td || (c.next && c.next <= td)) return;
      var hit = (c.log || []).filter(function (l) { return l && l.d === td && TOUCH.test(l.t || ""); })[0];
      if (hit) out.push(Object.assign({}, c, { did: hit.t.split(":")[0] === "Sent a message" ? "Messaged" : hit.t.split(":")[0] }));
    });
    function at(c) { var i = S.order.indexOf(c.id); return i < 0 ? -1 : i; }
    return out.sort(function (a, b) { return at(a) - at(b) || who(a).localeCompare(who(b)); });
  }
  function tempOf(c) { return c.temp === "hot" || c.temp === "warm" || c.temp === "cold" ? c.temp : "stale"; }

  function derive() {
    var td = CRM.today();
    S.done = doneToday(S.contacts, td);
    var did = {}; S.done.forEach(function (c) { did[c.id] = 1; });
    S.rows = CRM.dueList(S.contacts, td).filter(function (c) { return !did[c.id]; });
    S.dueN = S.rows.length;
    S.temps = { hot: 0, warm: 0, cold: 0, stale: 0 }; S.rows.forEach(function (c) { S.temps[tempOf(c)]++; });
    S.stats = Stats.compute(S.contacts, td);
    S.deals = CRM.deals(S.contacts);
    var st = S.settings || {}, year = Number(st.goalYear) || 2027;
    function deals(type) { return (st.deals || []).filter(function (d) { return d && d.type === type && String(d.date || "").slice(0, 4) === String(year); }).length; }
    S.goals = { year: year, lg: st.listingsGoal == null ? 6 : Math.max(0, Number(st.listingsGoal) || 0), bg: st.buyersGoal == null ? 18 : Math.max(0, Number(st.buyersGoal) || 0), l: deals("listing"), b: deals("buyer") };
  }
  /* People due with a phone, in the same order as Clients: the Board uses them to name the steps of a reach task. */
  function duePeople() { return (S.rows || []).filter(function (c) { return c.phone; }).slice(0, 25).map(function (c) { return { id: c.id, name: who(c), phone: CRM.fphone(c.phone) }; }); }
  function derivePlan() {
    S.plan = DAY.plan(S.main, edmToday(), duePeople());
    var list = S.main && Array.isArray(S.main.content) ? S.main.content : [];
    var td = edmToday();
    S.posts = list.filter(function (p) { return p && p.date && p.date >= td; }).sort(function (a, b) { return (a.date + (a.time || "99")) < (b.date + (b.time || "99")) ? -1 : 1; }).slice(0, 3)
      .map(function (p) { return { date: p.date, time: p.time || "", kind: p.kind || "", title: p.title || p.kind || "Post" }; });
  }

  /* ---------- saved copy, so Home opens instantly and still reads offline ---------- */
  function light(c) { return { id: c.id, first: c.first, last: c.last, phone: c.phone, email: c.email, temp: c.temp, stage: c.stage, next: c.next, kind: c.kind, did: c.did }; }
  function saveCache() {
    try {
      localStorage.setItem(CACHE, JSON.stringify({ td: CRM.today(), at: S.at, rows: S.rows.slice(0, 12).map(light), done: S.done.slice(0, 20).map(light), dueN: S.dueN, temps: S.temps, deals: S.deals, stats: S.stats, goals: S.goals, posts: S.posts, plan: S.plan, planTd: edmToday() }));
    } catch (e) {}
  }
  function readBldCache() { try { var b = JSON.parse(localStorage.getItem("cd.bld.sum") || "null"); if (b && b.v === 1) S.bld = b; } catch (e) {} }
  function readCache() {
    readBldCache();
    try {
      localStorage.removeItem("cd.home1");
      var c = JSON.parse(localStorage.getItem(CACHE) || "null");
      if (!c || c.td !== CRM.today()) return;
      S.rows = c.rows || []; S.done = c.done || []; S.dueN = c.dueN || 0; S.temps = c.temps; S.deals = c.deals; S.stats = c.stats; S.goals = c.goals; S.posts = c.posts || []; S.at = c.at; S.saved = true;
      if (c.planTd === edmToday()) S.plan = c.plan || [];
    } catch (e) {}
  }

  /* ---------- today's five ---------- */
  /* The people in today's slots: the ones already reached, then the next ones due. */
  function slots() {
    var open = S.rows.slice(0, Math.max(0, FIVE - S.done.length));
    return { open: open, all: S.done.concat(open) };
  }
  function statusLine(c) {
    var td = CRM.today(), late = c.next && c.next < td ? CRM.diff(c.next, td) : 0;
    return late ? late + (late === 1 ? " day late" : " days late") : c.next === td ? "Due today" : c.next ? "Next " + fdate(c.next) : "No date";
  }
  function whatIs(c) { return c.stage === "New" ? "New lead" : c.kind ? cap(c.kind) : (c.stage || ""); }
  function line(c) { return [cap(c.temp), whatIs(c)].filter(Boolean).join(" · "); }
  function doneLine(c) { return c.did + (c.next ? " · next " + fdate(c.next) : ""); }
  function findSlot(id) { return S.done.concat(S.rows).filter(function (c) { return c.id === id; })[0] || null; }

  /* ---------- top of the page ---------- */
  function renderTop() {
    var el = els.top; el.textContent = "";
    /* Only said when what you see may be old. */
    var upd = S.status === "err" ? (S.at ? "Saved copy from " + clock(S.at) : "Not connected") : "";
    el.appendChild(h("div", { class: "hm-when" }, [
      h("h1", { class: "hm-app", text: "Realtor OS" }),
      h("p", { class: "hm-date", text: TD.dateLabel(edmToday(), { weekday: "short", month: "short", day: "numeric" }) + (upd ? " · " + upd : "") })
    ]));
    var tools = h("div", { class: "hm-tools" });
    tools.appendChild(h("button", { class: "hm-ib" + (S.busy ? " spin" : ""), id: "hmRefresh", type: "button", "aria-label": "Refresh", html: svg("refresh") }));
    tools.appendChild(h("button", { class: "hm-ib", id: "hmTheme", type: "button", "aria-label": document.documentElement.getAttribute("data-theme") === "light" ? "Switch to dark mode" : "Switch to light mode", html: SUN }));
    tools.appendChild(h("a", { class: "hm-ib more-gear", href: "index.html#more", "aria-label": "Settings", html: svg("sliders") }));
    tools.appendChild(h("button", { class: "hm-btn hm-new", type: "button", "data-newlead": "1" }, [ico("plus"), "New lead"]));
    el.appendChild(tools);
  }
  function meter(value, label, done, total) {
    return h("div", { class: "hm-meter" }, [h("p", {}, [h("b", { class: "tn", text: value }), h("span", { text: label })]), h("span", { class: "hm-track", "aria-hidden": "true" }, [h("i", { style: "width:" + pct(done, total) + "%" })])]);
  }
  function renderHero(M) {
    var el = els.hero; el.textContent = "";
    var got = S.done.length, goal = Math.min(FIVE, got + S.dueN), loading = S.status === "load" && !S.contacts && !S.saved;
    var none = S.status === "err" && !S.at;
    var a = AFF.line(edmToday(), S.goals);
    el.appendChild(h("div", { class: "hm-say" }, [h("p", { class: "hm-saylbl", text: "Today’s affirmation" }), h("p", { class: "hm-affirm" }, [a[0], h("span", { text: a[1] }), a[2]])]));
    if (none || loading) return;
        var meters = h("div", { class: "hm-meters" });
    meters.appendChild(meter(got > goal ? String(got) : got + "/" + goal, "reached", got, goal));
    meters.appendChild(meter(M.done + "/" + M.total, "tasks", M.done, M.total));
    if (M.pil) meters.appendChild(meter(M.pil.done + "/" + M.pil.total, "habits", M.pil.done, M.pil.total));
    el.appendChild(meters);
  }
  function renderWarn() {
    els.alert.textContent = "";
    if (S.status === "err") els.alert.appendChild(h("div", { class: "hm-warn", role: "alert" }, [h("span", { text: S.at ? "Offline. You are looking at your last saved copy." : "Can't reach your data right now." }), h("button", { type: "button", id: "hmRetry", text: "Try again" })]));
  }

  /* ---------- happening now ---------- */
  function renderNow(M) {
    var el = els.now, x = M.now; el.textContent = ""; el.hidden = !x; if (!x) return;
    el.appendChild(h("div", { class: "hm-plan-t" }, [h("p", { class: "hm-eye", text: "Happening now" }), h("p", { class: "hm-pt", text: x.title }), h("p", { class: "hm-pm", text: [x.text, x.loc].filter(Boolean).join(" · ") })]));
  }

  /* ---------- the queue of people ---------- */
  function doneCard(got) {
    return h("section", { class: "hm-lead done", "aria-label": "Everyone on today’s list is done" }, [
      h("span", { class: "hm-tick", "aria-hidden": "true", html: svg("check") }),
      h("h2", { text: got === 5 ? "Five done." : n(got) + " done." }),
      h("p", { class: "hm-sub", text: S.dueN ? "That’s your list for now. " + n(S.dueN) + (S.dueN === 1 ? " person is" : " people are") + " still waiting." : "Nobody else is due today." }),
      S.dueN ? h("div", { class: "hm-acts" }, [h("a", { class: "hm-btn", href: "index.html#today" }, ["See the " + n(S.dueN), ico("arrow")])]) : null
    ]);
  }
  function renderQueue() {
    var el = els.queue; el.textContent = "";
    var sl = slots(), loading = S.status === "load" && !S.contacts && !S.saved;
    if (loading) { el.appendChild(h("div", { class: "hm-lead hm-sk", "aria-label": "Loading" }, [h("i"), h("i"), h("i")])); return; }
    el.appendChild(h("div", { class: "hm-sech" }, [h("h2", { text: "People to reach" }), h("span", { class: "tn", text: S.done.length + " of " + Math.max(sl.all.length, S.done.length) + " done" })]));
    if (!sl.open.length && S.done.length) el.appendChild(doneCard(S.done.length));
    else if (!sl.open.length) el.appendChild(h("section", { class: "hm-lead done" }, [h("h2", { text: S.status === "err" && !S.at ? "No data yet." : "Everyone is up to date." }), h("p", { class: "hm-sub", text: S.status === "err" && !S.at ? "Your list shows up as soon as the connection is back." : "No follow-ups are due today." }), h("div", { class: "hm-acts" }, [h("a", { class: "hm-btn", href: "index.html#today" }, ["Open Clients"])])]));
    var ul = h("ol", { class: "hm-rows", "aria-label": "Today’s people" });
    sl.all.forEach(function (c, i) {
      var did = !!c.did, sub = did ? doneLine(c) : [statusLine(c), line(c)].filter(Boolean).join(" · ");
      ul.appendChild(h("li", { class: "hm-row" + (did ? " did" : "") }, [h("button", { type: "button", "data-open": c.id, "aria-haspopup": "dialog", "aria-label": who(c) + ". " + sub }, [
        h("span", { class: "hm-no tn", "aria-hidden": "true", text: pad(i + 1) }),
        h("span", { class: "hm-who" }, [h("b", { text: who(c) }), h("span", { text: sub })]),
        did ? ico("check", "ok") : c.phone ? null : ico("go")
      ]), !did && c.phone ? h("a", { class: "hm-callb", href: CRM.telUrl(c), "data-act": "call", "data-id": c.id, "aria-label": "Call " + who(c) }, [ico("phone")]) : null]));
    });
    el.appendChild(ul);
    var more = S.dueN - sl.open.length;
    if (more > 0) el.appendChild(h("a", { class: "hm-more", href: "index.html#today" }, [h("span", { text: n(more) + " more waiting" }), ico("arrow")]));
  }

  /* ---------- the contact box: the same one as on the Clients page ---------- */
  function logPanel(c) {
    var full = S.live && S.contacts ? findContact(c.id) : null, now = full || c, id = c.id, late = now.next && now.next < CRM.today();
    function b(attrs, text) { return h("button", Object.assign({ type: "button", class: "hm-btn sm" }, attrs), [text]); }
    function a(href, act, text, gold) { return h("a", { class: "hm-btn sm" + (gold ? " soft" : ""), href: href, "data-act": act, "data-id": id, target: act === "wa" ? "_blank" : null, rel: act === "wa" ? "noopener" : null }, [text]); }
    function lbl(x) { return h("p", { class: "hm-lbl", text: x }); }
    var kids = [
      h("div", { class: "hm-ph" }, [h("span", { class: "hm-av", "aria-hidden": "true", text: CRM.initials(now) }),
        h("div", {}, [h("h2", { id: "hmSheetName", text: who(now) }), h("p", { class: "hm-sub" }, [(now.kind ? cap(now.kind) : "No type") + " · " + CRM.stageLabel(now) + " · ", h("span", { class: late && !c.did ? "late" : "", text: c.did ? doneLine(c) : statusLine(now) })])]),
        b({ "data-close": "1" }, "Close")])
    ];
    if (now.phone) kids.push(h("div", { class: "hm-reachr" }, [h("span", { class: "tn", text: CRM.fphone(now.phone) }), b({ "data-copy": now.phone }, "Copy"), a(CRM.telUrl(now), "call", "Call", true), a(CRM.waUrl(now), "wa", "WhatsApp", true)]));
    if (now.email) kids.push(h("div", { class: "hm-reachr" }, [h("span", { text: now.email }), b({ "data-copy": now.email }, "Copy"), a("mailto:" + now.email, "mail", "Email")]));
    if (full && (!full.phone || !full.email)) {
      var d = S.add.id === id ? S.add : {};
      function inp(k, mode, name) { var x = h("input", { id: "hmAdd-" + k, class: "hm-in", type: "text", inputmode: mode, autocomplete: "off", "data-add": k, "data-id": id, placeholder: name, "aria-label": name }); x.value = d[k] || ""; return x; }
      kids.push(lbl(!full.phone && !full.email ? "No phone or email yet" : "Add the missing one"));
      kids.push(h("form", { class: "hm-noteform", "data-addform": id, novalidate: true }, [full.phone ? null : inp("phone", "tel", "Phone"), full.email ? null : inp("email", "email", "Email"), h("button", { type: "submit", class: "hm-btn" }, ["Save"])]));
    }
    kids.push(lbl("How did it go?"));
    kids.push(h("div", { class: "hm-outs", role: "group", "aria-label": "What happened with " + who(now) }, [["talked", "Talked"], ["messaged", "Messaged"], ["noanswer", "No answer"], ["later", "Later"]].map(function (o) {
      return h("button", { type: "button", "data-out": o[0], "data-id": id, disabled: !full, text: o[1] });
    })));
    if (!full) kids.push(h("p", { class: "hm-fine", text: "Updating your list. Buttons turn on in a moment." }));
    if (full && !full.kind) {
      kids.push(lbl("Type"));
      kids.push(h("div", { class: "hm-types", role: "group", "aria-label": "Type of contact" }, [["buyer", "Buyer"], ["seller", "Seller"], ["investor", "Investor"]].map(function (k) { return b({ "data-kind": k[0], "data-id": id }, k[1]); })));
      kids.push(h("p", { class: "hm-fine", text: "Pick one to put them on the pipeline." }));
    }
    kids.push(lbl("Add a note"));
    var note = h("input", { id: "hmNote", class: "hm-in", type: "text", maxlength: "500", autocomplete: "off", enterkeyhint: "done", placeholder: "What was said?", "aria-label": "Note about " + who(now), "data-note": id });
    note.value = S.notes[id] || "";
    kids.push(h("form", { class: "hm-noteform", "data-noteform": id, novalidate: true }, [note, h("button", { type: "submit", class: "hm-btn", disabled: !full }, ["Add"])]));
    kids.push(h("button", { type: "button", class: "hm-btn hm-prof2", "data-profile": id }, ["Open full profile"]));
    return kids;
  }
  /* Redraw the box without losing what you are typing or where you are. */
  function paintPanel(el, c) {
    var a = document.activeElement, id = a && el.contains(a) && a.id ? a.id : null, ss = null, se = null;
    if (id) { try { ss = a.selectionStart; se = a.selectionEnd; } catch (e) {} }
    var full = S.live && S.contacts ? findContact(c.id) : null;
    var sig = JSON.stringify([c.id, c.did || "", full || light(c), S.live, CRM.today()]);
    if (el.getAttribute("data-sig") === sig) return;
    el.setAttribute("data-sig", sig);
    el.textContent = "";
    logPanel(c).forEach(function (k) { if (k) el.appendChild(k); });
    if (id) { var x = document.getElementById(id); if (x) { x.focus(); try { x.setSelectionRange(ss, se); } catch (e) {} } }
  }
  function renderSheet() {
    var c = S.sheetId ? findSlot(S.sheetId) || findContact(S.sheetId) : null;
    if (!c) { if (S.sheetId) closeSheet(); return; }
    paintPanel(els.sheetBody, c);
  }
  function openSheet(id) {
    lastFocus = document.activeElement; S.sheetId = id; els.sheetBody.removeAttribute("data-sig");
    els.sheetWrap.hidden = false; document.body.classList.add("hm-locked"); renderSheet();
    els.sheet.scrollTop = 0; els.sheet.focus();
  }
  function closeSheet() {
    if (!S.sheetId && els.sheetWrap.hidden) return;
    S.sheetId = null; els.sheetWrap.hidden = true; document.body.classList.remove("hm-locked");
    if (lastFocus && lastFocus.isConnected && lastFocus.focus) { try { lastFocus.focus({ preventScroll: true }); } catch (e) {} }
  }
  /* ---------- tasks ---------- */
  function ctx() { return { plan: S.plan }; }
  /* Calendar events and tasks in one list, in time order, two lines a row. Pillar habits have their own card above it. */
  function renderWork(M) {
    var el = els.workHead; el.textContent = "";
    var ev = M.connected ? M.events + (M.events === 1 ? " event" : " events") + " · " : "";
    el.appendChild(h("div", { class: "hm-sech" }, [h("h2", { text: "Calendar and tasks" }), h("span", { class: "tn", text: ev + M.done + "/" + M.total + " done" }), h("a", { class: "hm-link", href: "tasks.html#today" }, ["Open"])]));
    if (!M.connected) el.appendChild(h("a", { class: "hm-more", href: "tasks.html#calendar" }, [h("span", { text: "Connect Apple Calendar to see your events here" }), ico("arrow")]));
    TALL.draw(els.today, "today", ctx, { bare: true, compact: true, max: 8, skip: "pl", noAdd: true, noLater: true, calHref: "tasks.html#calendar" });
  }

  /* ---------- the side column ---------- */
  function card(el, title, right, kids, href) {
    el.textContent = "";
    var r = href ? h("a", { class: "hm-link", href: href }, [right]) : typeof right === "string" || right == null ? h("span", { text: right || "" }) : right;
    el.appendChild(h("div", { class: "hm-sech" }, [h("h2", { text: title }), r]));
    kids.forEach(function (k) { if (k) el.appendChild(k); });
  }
  var TEMPS = [["hot", "hot"], ["warm", "warm"], ["cold", "cold"], ["stale", "stale"]];
  function dots(temps, total) {
    var per = Math.max(1, Math.ceil(total / 500)), list = [];
    TEMPS.forEach(function (t) { var k = Math.ceil((temps[t[0]] || 0) / per); for (var i = 0; i < k; i++) list.push(t[0]); });
    var cols = 25, step = 11, w = cols * step - 4, ht = Math.max(1, Math.ceil(list.length / cols)) * step - 4;
    var out = '<svg viewBox="0 0 ' + w + " " + ht + '" role="img" aria-label="Due today or late, by temperature: ' + TEMPS.map(function (t) { return (temps[t[0]] || 0) + " " + t[1]; }).join(", ") + '">';
    list.forEach(function (t, i) { out += '<circle class="d-' + t + '" cx="' + ((i % cols) * step + 3.5) + '" cy="' + (Math.floor(i / cols) * step + 3.5) + '" r="3.5"/>'; });
    return { svg: out + "</svg>", per: per };
  }
  function renderWaiting() {
    var el = els.waiting; if (!S.temps) { el.hidden = true; return; }
    el.hidden = false;
    var d = dots(S.temps, S.dueN);
    card(el, "Waiting", "due or late", [
      h("p", { class: "hm-big tn", text: n(S.dueN) }),
      S.dueN ? h("div", { class: "hm-dots", html: d.svg }) : null,
      h("ul", { class: "hm-legend" }, TEMPS.map(function (t) { return h("li", {}, [h("i", { class: "d-" + t[0], "aria-hidden": "true" }), n(S.temps[t[0]] || 0) + " " + t[1]]); })),
      d.per > 1 ? h("p", { class: "hm-fine", text: "Each dot is up to " + d.per + " people." }) : null
    ]);
  }
  function goal(done, total, label) {
    var kids = [h("p", {}, [h("b", { class: "tn", text: String(done) }), h("span", { text: "of " + total + " " + label })])];
    if (total > 0 && total <= 60) { var g = h("div", { class: "hm-rings", "aria-hidden": "true" }); for (var i = 0; i < total; i++) g.appendChild(h("i", { class: i < done ? "on" : "" })); kids.push(g); }
    else kids.push(h("span", { class: "hm-track", "aria-hidden": "true" }, [h("i", { style: "width:" + pct(done, total) + "%" })]));
    return h("div", { class: "hm-goal" }, kids);
  }
  function renderGoals() {
    var el = els.goals, g = S.goals, s = S.stats; if (!g || !s) { el.hidden = true; return; }
    el.hidden = false;
    card(el, String(g.year), h("span", {}, [h("span", { class: "hm-short", text: "goals" }), h("span", { class: "hm-full", text: n(s.reached) + " of " + n(s.contacts) + " reached" })]), [h("div", { class: "hm-goals" }, [goal(g.l, g.lg, "listings"), goal(g.b, g.bg, "buyers")]), h("a", { class: "hm-link", href: "map.html", text: "Open the " + g.year + " MAP ›" })]);
  }
  function renderMotion() {
    var el = els.motion, d = S.deals; if (!d) { el.hidden = true; return; }
    el.hidden = false;
    card(el, "In motion", "Open Pipeline", [h("div", { class: "hm-motion" }, [["under", "Under contract"], ["listed", "Listed"], ["consult", "Consults"], ["searching", "searching"]].map(function (x) {
      return h("a", { href: "index.html#pipeline", "aria-label": d[x[0]] + " " + x[1] }, [h("b", { class: "tn", text: String(d[x[0]]) }), h("span", { text: x[1] })]);
    }))], "index.html#pipeline");
  }
  /* Builders: one small summary row written by the Builders page. Home never downloads the directory. */
  function bldView() {
    var b = S.bld; if (!b || typeof b !== "object" || b.v !== 1) return null;
    var td = edmToday(), same = b.month === td.slice(0, 7), due = +td.slice(8, 10) >= (+b.sendDay || 1), a;
    if (same && b.queued > 0) a = { n: b.queued, l: "Monthly ask still to send", hot: true };
    else if (same && b.sent > 0) a = { n: b.sent, l: "Monthly ask sent", hot: false };
    else if (b.ready > 0 && due) a = { n: b.ready, l: "Ready for the monthly ask", hot: true };
    else a = { n: 0, l: "Nothing to send", hot: false };
    return { ask: a, deals: +b.newDeals || 0, replies: +b.newReplies || 0 };
  }
  function lineLink(href, label, value, hot) { return h("li", {}, [h("a", { href: href }, [h("span", { text: label }), h("b", { class: "tn" + (hot ? " hot" : ""), text: value })])]); }
  function renderDesk(M) {
    var rows = [], v = bldView();
    if (v) {
      rows.push(lineLink("builders.html#overview", "Builders: " + v.ask.l.toLowerCase(), String(v.ask.n), v.ask.hot));
      rows.push(lineLink("builders.html#deals", "New builder deals", String(v.deals), v.deals > 0));
      rows.push(lineLink("builders.html#replies", "Replies to review", String(v.replies), v.replies > 0));
    }
    if (S.stats && typeof S.stats.readyEmail === "number") rows.push(lineLink("index.html#email", "Ready to email", n(S.stats.readyEmail) + (S.stats.readyEmail === 1 ? " person" : " people")));
    rows.push(lineLink("tasks.html#calendar", "Apple Calendar", !M.connected ? "Connect" : M.events ? M.events + (M.events === 1 ? " event" : " events") + " today" : "On", !M.connected));
    card(els.desk, "Around the desk", "", [h("ul", { class: "hm-lines" }, rows)]);
  }
  function bar(label, text, x, total) { return h("div", { class: "hm-bar" }, [h("p", {}, [h("span", { text: label }), h("b", { class: "tn", text: text })]), h("span", { class: "hm-track", "aria-hidden": "true" }, [h("i", { style: "width:" + pct(x, total) + "%" })])]); }
  function renderProg() {
    var el = els.prog; if (!S.stats || !S.goals) { el.hidden = true; return; }
    el.hidden = false;
    var s = S.stats, g = S.goals, body = h("div", { class: "hm-pbody" });
    body.appendChild(bar("Contacts reached at least once", n(s.reached) + " of " + n(s.contacts), s.reached, s.contacts));
    body.appendChild(bar(g.year + " listings goal", g.l + " of " + g.lg, g.l, g.lg));
    body.appendChild(bar(g.year + " buyers goal", g.b + " of " + g.bg, g.b, g.bg));
    if (S.posts.length) body.appendChild(h("p", { class: "hm-fine" }, [h("b", { text: "Posts scheduled: " }), S.posts.map(function (p) { return fdate(p.date) + (p.time ? " " + TD.fmt12(p.time) : "") + " " + p.title; }).join(" · ")]));
    var sum = h("summary", {}, [h("span", { text: "Progress details" }), ico("go")]);
    var wasOpen = el.open; el.textContent = ""; el.appendChild(sum); el.appendChild(body); if (wasOpen) el.open = true;
  }

  function renderAll() {
    raf = 0;
    var M = TALL.model(ctx());
    renderTop(); renderHero(M); renderWarn(); renderNow(M); renderQueue(); renderWork(M);
    renderWaiting(); renderGoals(); renderMotion(); TALL.draw(els.pillars, "pillars", ctx, { compact: true }); renderDesk(M); renderProg();
    if (S.sheetId) renderSheet();
  }
  function schedule() { if (!raf) raf = requestAnimationFrame(renderAll); }

  /* ---------- toast with undo ---------- */
  function toast(msg, undo) {
    clearTimeout(toastTimer);
    els.toast.textContent = ""; els.toast.hidden = false;
    els.toast.appendChild(h("span", { text: msg }));
    if (undo) { var b = h("button", { type: "button", text: "Undo" }); b.addEventListener("click", function () { hideToast(); undo(); }); els.toast.appendChild(b); }
    toastTimer = setTimeout(hideToast, undo ? 7000 : 3500);
  }
  function hideToast() { els.toast.hidden = true; els.toast.textContent = ""; }

  /* ---------- actions ---------- */
  function findContact(id) { return (S.contacts || []).filter(function (c) { return c.id === id; })[0] || null; }
  function replaceContact(id, fields) {
    var i = (S.contacts || []).findIndex(function (c) { return c.id === id; });
    if (i >= 0) S.contacts[i] = Object.assign({}, S.contacts[i], fields);
    derive(); saveCache(); schedule();
  }
  /* Show the change at once, save it, and put it back if the database refuses. Undo restores the old values. */
  function change(c, fields, message) {
    var prev = CRM.undoFields(c, fields), id = c.id;
    function revert() {
      S.order = S.order.filter(function (x) { return x !== id; });
      replaceContact(id, prev); Store.patch(id, prev).then(function () {}, function () { toast("Could not undo. Check your connection.", null); });
    }
    replaceContact(id, fields); toast(message, revert);
    Store.patch(id, fields).then(function () {}, function () { replaceContact(id, prev); toast("Could not save that. Nothing was changed.", null); });
  }
  function logOutcome(id, kind) {
    var c = findContact(id); if (!c || !S.live) return;
    var td = CRM.today(), f = kind === "later" ? CRM.laterFields(td) : CRM.touchFields(c, kind, td); if (!f) return;
    var label = { talked: "Talked", messaged: "Messaged", noanswer: "No answer", later: "Moved to next week" }[kind];
    if (kind !== "later" && S.order.indexOf(id) < 0) S.order.push(id);
    delete S.notes[id]; closeSheet();
    change(c, f, who(c) + ": " + label + ". Next " + fdate(f.next) + ".");
  }
  function addNote(id) {
    var c = findContact(id), text = String(S.notes[id] || "").trim(); if (!c || !S.live) return;
    if (!text) { var i = document.querySelector('[data-note="' + id + '"]'); if (i) i.focus(); return; }
    var td = CRM.today();
    delete S.notes[id];
    els.sheetBody.removeAttribute("data-sig"); var f = document.getElementById("hmNote"); if (f) f.value = "";
    change(c, { lastTouch: td, log: [{ d: td, t: "Note: " + text }].concat(c.log || []).slice(0, 60) }, "Note added for " + who(c) + ".");
  }
  function addContact(id) {
    var c = findContact(id), d = S.add.id === id ? S.add : {}, f = {}, tags = (c && c.tags || []).slice(); if (!c || !S.live) return;
    function bad(k, msg) { toast(msg); var x = document.getElementById("hmAdd-" + k); if (x) x.focus(); }
    var ph = String(d.phone || "").trim(), em = String(d.email || "").trim().toLowerCase(), dg = ph.replace(/\D/g, "");
    if (ph) { if (dg.length < 10) return bad("phone", "Check the phone number"); f.phone = dg.length === 10 ? "+1" + dg : dg.length === 11 && dg[0] === "1" ? "+" + dg : ph; if (tags.indexOf("ch:phone") < 0) tags.push("ch:phone"); }
    if (em) { if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return bad("email", "Check the email"); f.email = em; if (tags.indexOf("ch:email") < 0) tags.push("ch:email"); }
    if (!f.phone && !f.email) return bad(c.phone ? "email" : "phone", "Type a phone or an email");
    f.tags = tags; S.add = {}; change(c, f, "Saved for " + who(c) + ".");
  }
  function setKind(id, kind) {
    var c = findContact(id); if (!c || !S.live) return;
    change(c, CRM.kindFields(c, kind), who(c) + " is now marked " + cap(kind) + ".");
  }
  /* "Open full profile" and "New lead" live on the Clients page: leave it a short note and go there. */
  function toClients(key, value) {
    try { sessionStorage.setItem(key, value); } catch (e) {}
    window.location.href = "index.html#today";
  }

  /* ---------- Claude's tasks and ideas, from Home ---------- */
  /* They live in the "main" row that the Tasks page keeps. Read it fresh, change one thing, save it, and put the screen back if that fails. */
  function changeMain(fn, bad) {
    var before = S.main; if (S.main) { S.main = JSON.parse(JSON.stringify(S.main)); fn(S.main); derivePlan(); schedule(); }
    return Store.getOsDoc("main").then(function (d) { d = d || { outcomes: {} }; fn(d); d.updated = new Date().toISOString(); return Store.putOsDoc("main", d).then(function () { S.main = d; derivePlan(); saveCache(); schedule(); }); })
      .catch(function () { S.main = before; derivePlan(); schedule(); toast(bad || "Could not save that. Nothing was changed."); });
  }
  function setClaude(i, v) { var td = edmToday(); return changeMain(function (d) { d.outcomes = d.outcomes || {}; var a = (d.outcomes[td] || [null, null, null]).slice(); a[i] = v; if (a.some(Boolean)) d.outcomes[td] = a; else delete d.outcomes[td]; }); }
  Object.assign(FLOW.api, {
    tick: function (i, v) { setClaude(i, v ? "done" : null); }, push: function (i) { setClaude(i, "missed"); }, start: function (i) { window.location.href = "tasks.html?start=" + i + "#today"; },
    addIdea: function (o) { var x = { id: "l" + Date.now().toString(36), title: o.title, note: "", pil: o.pil || "", ts: new Date().toISOString(), done: false }; changeMain(function (d) { d.later = [x].concat(Array.isArray(d.later) ? d.later : []); }); }
  });

  /* ---------- data ---------- */
  function spin(on) { S.busy = on; var b = document.getElementById("hmRefresh"); if (b) b.classList.toggle("spin", on); }
  function load() {
    if (S.busy || !Store) return;
    spin(true);
    Promise.all([
      Store.loadAll(),
      Store.getOsDoc("main").then(function (d) { return { ok: true, d: d }; }, function () { return { ok: false }; }),
      Store.getOsDoc("bld-sum").then(function (d) { return { ok: true, d: d }; }, function () { return { ok: false }; })
    ]).then(function (r) {
      var res = r[0]; S.contacts = res.contacts || []; S.settings = res.settings || {};
      if (r[1].ok) S.main = r[1].d || null;
      if (r[2] && r[2].ok && r[2].d && r[2].d.v === 1) { S.bld = r[2].d; try { localStorage.setItem("cd.bld.sum", JSON.stringify(r[2].d)); } catch (e) {} }
      S.live = true; S.status = "ok"; S.saved = false; S.at = Date.now(); S.loadedAt = Date.now();
      derive(); derivePlan(); saveCache(); spin(false); renderAll(); wishCount();
    }, function () { S.status = "err"; spin(false); renderAll(); });
  }

  /* The wishes button: how many messages are chosen and waiting. If this can't load, the button still works. */
  function wishCount() {
    Promise.all([Store.getOsDoc("wishes"), Store.getOsDoc("wishes-sent")]).then(function (r) {
      var p = (r[0] && r[0].picks) || {}, s = (r[1] && r[1].results) || {}, test = r[0] && r[0].test, sent = 0, wait = 0;
      Object.keys(p).forEach(function (id) { if (p[id].lang === "skip") return; if (s[id] && s[id].pick === p[id].at) { if (s[id].s === "sent") sent++; } else if (!test || test === id) wait++; });
      var el = document.getElementById("hmWishSub"); if (el && (wait || sent)) el.textContent = [wait ? n(wait) + " ready to send" : "", sent ? n(sent) + " sent" : ""].filter(Boolean).join(" · ");
    }).catch(function () {});
  }

  /* ---------- page ---------- */
  function build() {
    function make(name, tag, attrs) { els[name] = h(tag, attrs); return els[name]; }
    make("top", "header", { class: "hm-top" });
    make("hero", "div", { class: "hm-hero" });
    make("alert", "div", { class: "hm-alert" });
    make("now", "section", { class: "hm-plan hm-now", "aria-label": "Happening now", hidden: true });
    els.wish = h("a", { class: "hm-wish", href: "wishes.html" }, [
      h("span", { class: "hm-wi", "aria-hidden": "true", html: '<svg viewBox="0 0 24 24"><path d="M4 20l1.3-4A8.2 8.2 0 1 1 8.2 18.8z"/><path d="M8.5 10.5h7M8.5 13.5h4.5"/></svg>' }),
      h("span", { class: "hm-wt" }, [h("b", { text: "New Year wishes" }), h("span", { id: "hmWishSub", text: "English, Punjabi or Hindi, on WhatsApp" })]),
      h("span", { class: "hm-wgo", text: "Open" })]);
    make("queue", "section", { class: "hm-queue", id: "hmReach", "aria-label": "Reach out" });
    make("workHead", "div", { class: "hm-workhead" });
    make("today", "section", { class: "tl-card", id: "hmToday", "aria-label": "Today" });
    make("waiting", "section", { class: "hm-card", "aria-label": "Waiting", hidden: true });
    make("goals", "section", { class: "hm-card", "aria-label": "Goals", hidden: true });
    make("motion", "section", { class: "hm-card", "aria-label": "Deals in motion", hidden: true });
    make("pillars", "section", { class: "tl-card", id: "hmPillars", "aria-label": "Five pillars" });
    make("desk", "section", { class: "hm-card", "aria-label": "Around the desk" });
    make("prog", "details", { class: "hm-card hm-prog", hidden: true });

    var people = h("div", { class: "hm-people" }, [els.queue]);
    var mid = h("div", { class: "hm-mid" }, [els.pillars, h("div", { class: "hm-work" }, [els.workHead, els.today, h("button", { type: "button", class: "fl-add", "data-fl-new": "" }, [ico("plus"), "Add a task or idea"])])]);
    var side = h("aside", { class: "hm-side" }, [els.waiting, els.goals, els.motion, els.desk, els.prog]);
    els.grid = h("div", { class: "hm-grid" }, [mid, people, side]);
    [els.top, els.hero, els.alert, els.wish, els.now, els.grid].forEach(function (e) { app.appendChild(e); });

    make("sheet", "div", { class: "hm-sheet", role: "dialog", "aria-modal": "true", "aria-labelledby": "hmSheetName", tabindex: "-1" });
    els.sheetBody = h("div", { class: "hm-sheetbody" });
    els.sheet.appendChild(h("span", { class: "hm-grab", "aria-hidden": "true" })); els.sheet.appendChild(els.sheetBody);
    els.sheetWrap = h("div", { class: "hm-sheetwrap", hidden: true }, [h("div", { class: "hm-scrim", "data-close": "1" }), els.sheet]);
    make("toast", "div", { class: "hm-toast", role: "status", hidden: true });
    document.body.appendChild(els.sheetWrap); document.body.appendChild(els.toast);
  }
  function setTheme(t) {
    document.documentElement.setAttribute("data-theme", t);
    try { localStorage.setItem("cd.theme", t); } catch (e) {}
    var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute("content", t === "light" ? "#F3EEE4" : "#06120D");
    var b = document.getElementById("hmTheme"); if (b) b.setAttribute("aria-label", t === "light" ? "Switch to dark mode" : "Switch to light mode");
  }

  document.addEventListener("click", function (e) {
    var t = e.target; if (!t || !t.closest) return;
    var b;
    if ((b = t.closest("#hmRefresh"))) { load(); TD.refresh(true); return; }
    if ((b = t.closest("#hmRetry"))) { load(); return; }
    if ((b = t.closest("#hmTheme"))) { setTheme(document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light"); return; }
    if ((b = t.closest("[data-out]"))) { logOutcome(b.getAttribute("data-id"), b.getAttribute("data-out")); return; }
    if ((b = t.closest("[data-kind]"))) { setKind(b.getAttribute("data-id"), b.getAttribute("data-kind")); return; }
    if ((b = t.closest("[data-done]"))) { TD.toggle(b.getAttribute("data-done"), true); return; }
    if ((b = t.closest("[data-close]"))) { closeSheet(); return; }
    if ((b = t.closest("[data-profile]"))) { toClients("cd.open", b.getAttribute("data-profile")); return; }
    if ((b = t.closest("[data-newlead]"))) { toClients("cd.new", "1"); return; }
    if ((b = t.closest("[data-copy]"))) { var cp = b.getAttribute("data-copy"); (navigator.clipboard ? navigator.clipboard.writeText(cp) : Promise.reject()).then(function () { toast("Copied"); }, function () { toast("Could not copy"); }); return; }
    if ((b = t.closest("[data-open]"))) { openSheet(b.getAttribute("data-open")); return; }
    /* Call, WhatsApp and Email: the link opens as usual, and the log is ready when you come back. */
    if ((b = t.closest("[data-act]"))) { var id = b.getAttribute("data-id"); if (!S.sheetId) setTimeout(function () { openSheet(id); }, 300); return; }
    if ((b = t.closest("a[href^=\"#hm\"]"))) {
      var tgt = document.getElementById(b.getAttribute("href").slice(1));
      if (tgt) { e.preventDefault(); if (tgt.scrollIntoView) tgt.scrollIntoView({ behavior: "smooth", block: "start" }); }
    }
  });
  document.addEventListener("input", function (e) { var t = e.target; if (t && t.getAttribute && t.getAttribute("data-note")) S.notes[t.getAttribute("data-note")] = t.value; else if (t && t.getAttribute && t.getAttribute("data-add")) { var id = t.getAttribute("data-id"); if (S.add.id !== id) S.add = { id: id }; S.add[t.getAttribute("data-add")] = t.value; } });
  document.addEventListener("submit", function (e) {
    var f = e.target; if (!f || !f.hasAttribute) return;
    if (f.hasAttribute("data-addform")) { e.preventDefault(); addContact(f.getAttribute("data-addform")); return; }
    if (!f.hasAttribute("data-noteform")) return;
    e.preventDefault(); addNote(f.getAttribute("data-noteform"));
  });
  document.addEventListener("keydown", function (e) {
    if (!S.sheetId) return;
    if (e.key === "Escape") { closeSheet(); return; }
    if (e.key !== "Tab") return;
    var all = Array.prototype.filter.call(els.sheet.querySelectorAll("a[href], button, input"), function (x) { return !x.disabled; });
    if (!all.length) return;
    var first = all[0], last = all[all.length - 1], a = document.activeElement;
    if (e.shiftKey && (a === first || a === els.sheet)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
  });
  /* Task ticks, adding a task and opening rows are handled by tasks-today.js and tasks-all.js for the whole document, so Home does not listen for them. */

  /* ---------- start ---------- */
  function toLogin() { try { window.location.replace("index.html?login"); } catch (e) {} }
  build();
  readCache();
  setTheme(document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark");
  renderAll();
  if (!Store || !Store.configured()) { toLogin(); return; }
  Store.getSession().then(function (sess) {
    if (!sess) { toLogin(); return; }
    TD.on(schedule); TD.start(); TALL.start({ live: true });
    load();
    setInterval(function () { if (document.visibilityState === "visible") { if (Date.now() - S.loadedAt > 60000) load(); else schedule(); } }, 60000);
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") { if (Date.now() - S.loadedAt > 30000) load(); schedule(); } });
    window.addEventListener("online", load);
  }, function () {});
  Store.onAuth(function (ev, sess) { if (ev === "SIGNED_OUT" || (!sess && ev !== "INITIAL_SESSION")) setTimeout(toLogin, 0); });
})();

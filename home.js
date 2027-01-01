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
    users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 19c0-3.2 2.6-5.2 6-5.2s6 2 6 5.2"/><path d="M15.5 5.2a3.2 3.2 0 0 1 0 5.8M17.5 14.2c2.1.7 3.5 2.4 3.5 4.8"/>',
    columns: '<rect x="4" y="4" width="4.5" height="16" rx="1.5"/><rect x="10" y="4" width="4.5" height="11" rx="1.5"/><rect x="16" y="4" width="4.5" height="7" rx="1.5"/>',
    bulb: '<path d="M9 17h6M10 20.5h4"/><path d="M8.6 14.2A6 6 0 1 1 15.4 14.2c-.5.5-.7 1.1-.7 1.8H9.3c0-.7-.2-1.3-.7-1.8z"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.5"/>',
    building: '<path d="M4 20V5.5A1.5 1.5 0 0 1 5.5 4h7A1.5 1.5 0 0 1 14 5.5V20M14 10h4.5A1.5 1.5 0 0 1 20 11.5V20M3 20h18M7.5 8h3M7.5 12h3M7.5 16h3"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/>',
    sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'
  };
  function svg(name) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + IC[name] + "</svg>"; }
  function ico(name, cls) { return h("span", { class: "hm-i" + (cls ? " " + cls : ""), "aria-hidden": "true", html: svg(name) }); }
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
  var els = {}, raf = 0, lastFocus = null;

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
    S.posts = list.filter(function (p) { return p && p.date && p.date > td; }).sort(function (a, b) { return (a.date + (a.time || "99")) < (b.date + (b.time || "99")) ? -1 : 1; }).slice(0, 3)
      .map(function (p) { return { date: p.date, time: p.time || "", kind: p.kind || "", title: p.title || p.kind || "Post" }; });
  }

  /* ---------- saved copy, so Home opens instantly and still reads offline ---------- */
  function light(c) { return { id: c.id, first: c.first, last: c.last, phone: c.phone, email: c.email, temp: c.temp, stage: c.stage, next: c.next, kind: c.kind, more: c.more, did: c.did }; }
  function saveCache() {
    try {
      localStorage.setItem(CACHE, JSON.stringify({ td: CRM.today(), at: S.at, rows: S.rows.slice(0, 12).map(light), done: S.done.slice(0, 20).map(light), dueN: S.dueN, temps: S.temps, deals: S.deals, stats: S.stats, goals: S.goals, posts: S.posts, look: S.look, plan: S.plan, planTd: edmToday() }));
    } catch (e) {}
  }
  function readBldCache() { try { var b = JSON.parse(localStorage.getItem("cd.bld.sum") || "null"); if (b && b.v === 1) S.bld = b; } catch (e) {} }
  function readCache() {
    readBldCache();
    try {
      localStorage.removeItem("cd.home1");
      var c = JSON.parse(localStorage.getItem(CACHE) || "null");
      if (!c || c.td !== CRM.today()) return;
      S.rows = c.rows || []; S.done = c.done || []; S.dueN = c.dueN || 0; S.temps = c.temps; S.deals = c.deals; S.stats = c.stats; S.goals = c.goals; S.posts = c.posts || []; S.look = c.look || null; S.at = c.at; S.saved = true;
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
  function whatIs(c) { return c.stage === "New" ? "New lead" : CRM.kindLabel(c) !== "No type" ? CRM.kindLabel(c) : (c.stage || ""); }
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
    tools.appendChild(h("button", { class: "hm-ib", type: "button", "data-theme-btn": "", "aria-label": THEME.label(), html: THEME.icon }));
    tools.appendChild(h("a", { class: "hm-ib more-gear", href: "index.html#more", "aria-label": "Settings", html: svg("sliders") }));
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
    el.appendChild(h("div", { class: "hm-sech" }, [h("h2", { text: "People to reach" })]));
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
        h("div", {}, [h("h2", { id: "hmSheetName", text: who(now) }), h("p", { class: "hm-sub" }, [CRM.kindLabel(now) + " · " + CRM.stageLabel(now) + " · ", h("span", { class: late && !c.did ? "late" : "", text: c.did ? doneLine(c) : statusLine(now) })])]),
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
    el.appendChild(h("div", { class: "hm-sech" }, [h("h2", { text: "Calendar and tasks" }), h("a", { class: "hm-link", href: "tasks.html#calendar" }, ["Calendar"])]));
    if (!M.connected) el.appendChild(h("a", { class: "hm-more", href: "tasks.html#calendar" }, [h("span", { text: "Connect Apple Calendar to see your events here" }), ico("arrow")]));
    TALL.draw(els.today, "today", ctx, { bare: true, compact: true, max: 8, skip: "pl", noAdd: true, noLater: true, calHref: "tasks.html#calendar" });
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
  /* ---------- everything at a glance: one tile for each other page, each opens that page ---------- */
  function look() {
    var td = CRM.today(), etd = edmToday(), d = S.main || {}, all = S.contacts || [], L = { pipe: 0, under: S.deals ? S.deals.under : 0, late: 0, mail: 0, ideas: 0, planned: 0 }, seen = {};
    all.forEach(function (c) {
      if (c.stage === "Dead") return;
      CRM.sides(c).forEach(function (x) { var col = CRM.colOf(x); if (col && col !== "Closed") L.pipe++; });
      var e = String(c.email || "").trim().toLowerCase(); if (Stats.mailable(c, td) && !seen[e]) { seen[e] = 1; L.mail++; }
    });
    L.late = S.rows.filter(function (c) { return c.next && c.next < td; }).length;
    var linked = {}; TD.own().forEach(function (t) { if (t.idea) linked[t.idea] = 1; });
    (Array.isArray(d.later) ? d.later : []).map(function (x) { return { id: x.id, done: x.done }; }).concat((Array.isArray(d.ideas) ? d.ideas : []).map(function (x) { return { id: x.id, done: x.rec && x.edit && x.post }; }))
      .forEach(function (x) { if (x.done) return; if (linked[x.id]) L.planned++; else L.ideas++; });
    L.next = [];
    for (var i = 1; i <= 7; i++) { var day = CRM.addDays(etd, i); FLOW.dayItems(day).concat(S.posts.filter(function (p) { return p.date === day; }).map(function (p) { return { k: "post", title: p.title, time: p.time, label: [p.time ? TD.fmt12(p.time) : "", (p.kind || "Post") + " to post"].filter(Boolean).join(" · ") }; }))
      .filter(function (x) { return !x.done; }).sort(function (a, b) { return (a.time || "99") < (b.time || "99") ? -1 : 1; }).forEach(function (x) { L.next.push({ d: day, k: x.k, id: x.id || "", title: x.title, label: x.label || "" }); }); }
    L.next = L.next.slice(0, 4);
    return L;
  }
  function tile(name, icon, value, sub, href, hot, bar) {
    return h("a", { class: "hm-tile", href: href, "aria-label": name + ": " + value + " " + sub }, [h("span", { class: "hm-tn" }, [ico(icon), name]), h("b", { class: "tn", text: value }), h("span", { class: "hm-ts" + (hot ? " hot" : ""), text: sub }),
      bar == null ? null : h("span", { class: "hm-track", "aria-hidden": "true" }, [h("i", { style: "width:" + bar + "%" })])]);
  }
  function renderGlance() {
    if (S.live) { var fresh = look(), was = JSON.stringify(S.look); S.look = fresh; if (was !== JSON.stringify(fresh)) saveCache(); }
    var el = els.glance, L = S.look, g = S.goals, v = bldView(), sig = JSON.stringify([L, g, v, S.dueN]);
    el.hidden = !L; els.next.hidden = !L; if (!L || el.getAttribute("data-sig") === sig) return;
    el.setAttribute("data-sig", sig); el.textContent = "";
    el.appendChild(tile("Clients", "users", n(S.dueN), L.late ? n(L.late) + " late" : "to reach", "index.html#today", L.late > 0));
    el.appendChild(tile("Pipeline", "columns", n(L.pipe), L.under ? n(L.under) + " in contract" : "active", "index.html#pipeline"));
    el.appendChild(tile("Ideas", "bulb", n(L.ideas), "to plan", "tasks.html#ideas"));
    if (g) el.appendChild(tile(g.year + " goal", "target", (g.l + g.b) + "/" + (g.lg + g.bg), "deals closed", "map.html"));
    el.appendChild(tile("Email", "mail", n(L.mail), "with consent", "index.html#email"));
    var t = !v ? ["0", "new replies", "overview", false] : v.replies ? [n(v.replies), v.replies === 1 ? "new reply" : "new replies", "replies", true] : v.deals ? [n(v.deals), v.deals === 1 ? "new deal" : "new deals", "deals", true] : v.ask.hot ? [n(v.ask.n), "to email", "overview", true] : ["0", "new replies", "overview", false];
    el.appendChild(tile("Builders", "building", t[0], t[1], "builders.html#" + t[2], t[3]));
    var nx = els.next; nx.textContent = "";
    nx.appendChild(h("div", { class: "hm-sech" }, [h("h2", { text: "Coming up" })]));
    if (!L.next.length) { nx.appendChild(h("p", { class: "hm-none", text: "Nothing planned for the next 7 days." })); return; }
    nx.appendChild(h("ul", {}, L.next.map(function (x) {
      var kids = [h("span", { class: "hm-nd " + x.k, "aria-hidden": "true" }), h("span", { class: "hm-nt" }, [h("b", { text: x.title }), h("span", { text: [FLOW.dayName(x.d), x.label].filter(Boolean).join(" · ") })])];
      return h("li", {}, [x.k === "me" ? h("button", { class: "hm-nrow", type: "button", "data-fl-edit": x.id }, kids) : h("a", { class: "hm-nrow", href: "tasks.html#calendar" }, kids)]);
    })));
  }

  function renderAll() {
    raf = 0;
    var M = TALL.model(ctx());
    renderTop(); renderHero(M); renderWarn(); renderQueue(); renderWork(M);
    TALL.draw(els.pillars, "pillars", ctx, { compact: true }); renderGlance();
    if (S.sheetId) renderSheet();
  }
  function schedule() { if (!raf) raf = requestAnimationFrame(renderAll); }

  /* One message at a time: every message on this page uses the same box (flow.js). */
  function toast(msg, undo) { FLOW.toast(msg, undo); }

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
  /* "Open full profile" and "Add lead" live on the Clients page: leave it a short note and go there. */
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
    tick: function (i, v) { setClaude(i, v ? "done" : null); }, push: function (i) { setClaude(i, "missed"); }, start: function (i) { window.location.href = "tasks.html?start=" + i + "#calendar"; },
    addIdea: function (o) { var x = { id: "l" + Date.now().toString(36), title: o.title, note: "", pil: o.pil || "", ts: new Date().toISOString(), done: false }; changeMain(function (d) { d.later = [x].concat(Array.isArray(d.later) ? d.later : []); }); }
  });

  /* ---------- data ---------- */
  function spin(on) { S.busy = on; }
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
      derive(); derivePlan(); saveCache(); spin(false); renderAll(); if (els.wish) wishCount();
    }, function () { S.status = "err"; spin(false); renderAll(); });
  }

  /* The Broadcast button: how many messages are chosen and waiting. If this can't load, the button still works. */
  function wishCount() {
    Promise.all([Store.getOsDoc("wishes"), Store.getOsDoc("wishes-sent")]).then(function (r) {
      if (!r[0] || !r[0].cast) return;
      var p = r[0].picks || {}, s = (r[1] && r[1].results) || {}, test = r[0] && r[0].test, sent = 0, wait = 0;
      Object.keys(p).forEach(function (id) { if (p[id].lang === "skip") return; if (s[id] && s[id].pick === p[id].at) { if (s[id].s === "sent") sent++; } else if (!test || test === id) wait++; });
      var el = document.getElementById("hmWishSub"); if (el && (wait || sent)) el.textContent = [r[0].cast.title, wait ? n(wait) + " ready to send" : "", sent ? n(sent) + " sent" : ""].filter(Boolean).join(" · ");
    }).catch(function () {});
  }

  /* ---------- page ---------- */
  function build() {
    function make(name, tag, attrs) { els[name] = h(tag, attrs); return els[name]; }
    make("top", "header", { class: "hm-top" });
    make("hero", "div", { class: "hm-hero" });
    els.acts = h("div", { class: "hm-acts" }, [
      h("button", { class: "hm-btn pri", type: "button", "data-fl-new": "" }, [ico("plus"), "Add task"]),
      h("button", { class: "hm-btn", type: "button", "data-newlead": "1" }, [ico("plus"), "Add lead"])]);
    make("alert", "div", { class: "hm-alert" });
    els.wish = ((window.CD_CONFIG || {}).features || {}).broadcastButton !== true ? null : h("a", { class: "hm-wish", href: "wishes.html" }, [
      h("span", { class: "hm-wi", "aria-hidden": "true", html: '<svg viewBox="0 0 24 24"><path d="M4 20l1.3-4A8.2 8.2 0 1 1 8.2 18.8z"/><path d="M8.5 10.5h7M8.5 13.5h4.5"/></svg>' }),
      h("span", { class: "hm-wt" }, [h("b", { text: "Broadcast" }), h("span", { id: "hmWishSub", text: "WhatsApp message in each person\u2019s language" })]),
      h("span", { class: "hm-wgo", text: "Open" })]);
    make("queue", "section", { class: "hm-queue", id: "hmReach", "aria-label": "Reach out" });
    make("workHead", "div", { class: "hm-workhead" });
    make("today", "section", { class: "tl-card", id: "hmToday", "aria-label": "Today" });
    make("pillars", "section", { class: "tl-card", id: "hmPillars", "aria-label": "Five pillars" });
    make("glance", "nav", { class: "hm-glance", "aria-label": "At a glance", hidden: true });
    make("next", "section", { class: "hm-next", "aria-label": "Coming up", hidden: true });

    var people = h("div", { class: "hm-side" }, [h("div", { class: "hm-people" }, [els.queue]), els.next]);
    var mid = h("div", { class: "hm-mid" }, [els.pillars, h("div", { class: "hm-work" }, [els.workHead, els.today])]);
    els.grid = h("div", { class: "hm-grid" }, [mid, people]);
    /* One column (phone, small tablet): Coming up opens the list, above the pillars. Two columns: it sits beside them, under the people. */
    var wide = window.matchMedia("(min-width: 1180px)"), placeNext = function () { if (wide.matches) people.appendChild(els.next); else els.grid.insertBefore(els.next, mid); };
    placeNext(); if (wide.addEventListener) wide.addEventListener("change", placeNext); else wide.addListener(placeNext);
    [els.top, els.hero, els.acts, els.alert, els.wish, els.glance, els.grid].filter(Boolean).forEach(function (e) { app.appendChild(e); });

    make("sheet", "div", { class: "hm-sheet", role: "dialog", "aria-modal": "true", "aria-labelledby": "hmSheetName", tabindex: "-1" });
    els.sheetBody = h("div", { class: "hm-sheetbody" });
    els.sheet.appendChild(h("span", { class: "hm-grab", "aria-hidden": "true" })); els.sheet.appendChild(els.sheetBody);
    els.sheetWrap = h("div", { class: "hm-sheetwrap", hidden: true }, [h("div", { class: "hm-scrim", "data-close": "1" }), els.sheet]);
    document.body.appendChild(els.sheetWrap);
  }
  document.addEventListener("click", function (e) {
    var t = e.target; if (!t || !t.closest) return;
    var b;
    if ((b = t.closest("#hmRetry"))) { load(); return; }
    if ((b = t.closest("[data-out]"))) { logOutcome(b.getAttribute("data-id"), b.getAttribute("data-out")); return; }
    if ((b = t.closest("[data-kind]"))) { setKind(b.getAttribute("data-id"), b.getAttribute("data-kind")); return; }
    if ((b = t.closest("[data-done]"))) { TD.toggle(b.getAttribute("data-done"), true); return; }
    if ((b = t.closest("[data-close]"))) { closeSheet(); return; }
    if (t.closest("[data-newlead]")) { toClients("cd.new", "1"); return; }
    if ((b = t.closest("[data-profile]"))) { toClients("cd.open", b.getAttribute("data-profile")); return; }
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
  renderAll();
  if (!Store || !Store.configured()) { toLogin(); return; }
  Store.getSession().then(function (sess) {
    if (!sess) { toLogin(); return; }
    TD.on(schedule); TD.start(); TALL.start({ live: true }); TD.loadDays(CRM.addDays(edmToday(), 1), 7);
    load();
    setInterval(function () { if (document.visibilityState === "visible") { if (Date.now() - S.loadedAt > 60000) load(); else schedule(); } }, 60000);
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") { if (Date.now() - S.loadedAt > 30000) load(); schedule(); } });
    window.addEventListener("online", load);
  }, function () {});
  Store.onAuth(function (ev, sess) { if (ev === "SIGNED_OUT" || (!sess && ev !== "INITIAL_SESSION")) setTimeout(toLogin, 0); });
})();

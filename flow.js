/* Flow: one path for everything you write down. Idea -> plan (when, where, first small step) -> Today -> done.
   Draws the four Tasks tabs (Today, Calendar, Ideas, Pillars) and the one box used to add, plan, move and change anything.
   Why a plan has a time and a place: "When it is 9:00 at my desk, I will..." is an if-then plan (implementation intention),
   the best-supported way to turn a written goal into something done. An idea with a plan also stops nagging you.
   Saves only through TDAY (your tasks) and the page's own FLOW.api (ideas, notes and Claude's tasks). */
window.FLOW = (function () {
  "use strict";
  var TD = window.TDAY, TL = window.TALL, PD = window.PIL_DATA, api = {}, S = { day: "", month: "", idea: null, kind: "all", all: false, done: false, planned: false, doneI: false, goals: null }, cap = "";
  try { cap = localStorage.getItem("ros3:draft") || ""; } catch (e) {}
  function setCap(v) { cap = v; try { if (v) localStorage.setItem("ros3:draft", v); else localStorage.removeItem("ros3:draft"); } catch (e) {} }
  var WHERE = ["At my desk", "On the phone", "In the car", "At home"], TIMES = [["", "Any time"], ["09:00", "9 AM"], ["12:00", "Noon"], ["15:00", "3 PM"], ["18:00", "6 PM"]];

  /* ---------- helpers ---------- */
  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { var v = attrs[k]; if (v === false || v == null) return; if (k === "class") el.className = v; else if (k === "text") el.textContent = v; else if (k === "html") el.innerHTML = v; else el.setAttribute(k, v === true ? "" : v); });
    (kids || []).forEach(function (c) { if (c == null || c === false) return; el.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return el;
  }
  var P = { go: "M9 6l6 6-6 6", back: "M15 6l-6 6 6 6", plus: "M12 5v14M5 12h14", x: "M6 6l12 12M18 6L6 18", check: "M5 12.5l4.5 4.5L19 7.5" };
  function ic(n) { return h("span", { class: "fl-ic", "aria-hidden": "true", html: '<svg viewBox="0 0 24 24"><path d="' + P[n] + '"/></svg>' }); }
  function btn(cls, attrs, kids) { return h("button", Object.assign({ type: "button", class: cls }, attrs), kids); }
  function addDays(d, n) { var p = d.split("-").map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2] + n, 12)).toISOString().slice(0, 10); }
  function dow(d) { return (new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7; } /* Monday first */
  function many(n, one, more) { return n + " " + (n === 1 ? one : more || one + "s"); }
  function dayName(d) { return TL.dlabel(d, TD.todayStr()); }
  function longDay(d) { var td = TD.todayStr(); return (d === td ? "Today, " : d === addDays(td, 1) ? "Tomorrow, " : "") + TD.dateLabel(d, { weekday: "long", month: "long", day: "numeric" }); }
  function whenText(t) { return [dayName(t.date), t.time ? TD.fmt12(t.time) : "", t.where || ""].filter(Boolean).join(" · "); }
  function lower(s) { s = String(s || ""); return /^(I |I'|[A-Z]{2})/.test(s) || /^[A-Z][a-z]+ (Homes|Gill)/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1); }
  function head(title, count, right) { return h("div", { class: "fl-h" }, [h("h2", {}, [title, count == null ? null : h("span", { class: "fl-n tn", text: String(count) })]), right || null]); }
  function card(cls, kids) { return h("section", { class: "tl-card fl-card " + (cls || "") }, kids); }
  function byTime(a, b) { return (a.time || "99") < (b.time || "99") ? -1 : 1; }

  /* ---------- what is on a day: calendar events, your tasks, Claude's tasks and posts, in one shape ---------- */
  function dayItems(d) {
    var td = TD.todayStr(), out = [];
    TD.eventsOn(d).forEach(function (e) { out.push({ k: "ev", title: e.title, time: e.allDay ? "00:00" : e.start || "", label: e.allDay ? "All day" : TD.range(e.start, e.end), loc: e.location || "" }); });
    TD.own().filter(function (t) { return t.date === d || (d === td && t.date < td && !t.done); }).forEach(function (t) { out.push({ k: "me", id: t.id, title: t.title, time: t.time || "", label: t.time ? TD.fmt12(t.time) : "", loc: t.where || "", pil: TL.pilOf(t), done: !!t.done, late: t.date < d ? t.date : "" }); });
    (api.plan ? api.plan(d) : []).forEach(function (t) { out.push({ k: "cl", i: d === td ? t.i : null, title: t.title, time: "", label: t.mins ? t.mins + " min" : "", loc: "", pil: TL.claudePil(t.tag), done: t.state === "done" }); });
    (api.posts ? api.posts() : []).filter(function (p) { return p.date === d; }).forEach(function (p) { out.push({ k: "post", title: p.title, time: p.time || "", label: [p.time ? TD.fmt12(p.time) : "", (p.kind || "Post") + " to post"].filter(Boolean).join(" · "), loc: "", pil: "pro" }); });
    return out.sort(function (a, b) { return !!a.done !== !!b.done ? (a.done ? 1 : -1) : byTime(a, b); });
  }
  function dayRow(x) {
    var lead;
    if (x.k === "me") lead = tick("data-tk", x.id, x.done, x.title); else if (x.k === "cl" && x.i != null) lead = tick("data-fl-claude", x.i, x.done, x.title);
    else lead = h("span", { class: "fl-mark " + x.k, "aria-hidden": "true" });
    var body = [h("span", { class: "tl-t", text: x.title }), h("span", { class: "tl-m" }, [x.pil ? TL.pilTag(x.pil) : null, x.k === "cl" ? h("span", { class: "tl-tag cl", text: "Claude" }) : null, x.label ? h("span", { class: "tl-mt", text: x.label }) : null, x.loc ? h("span", { class: "tl-mt", text: x.loc }) : null, x.late ? h("span", { class: "tl-mt late", text: "Since " + dayName(x.late) }) : null])];
    return h("li", { class: "tl-i " + x.k + (x.done ? " done" : "") }, [h("div", { class: "tl-r" }, [lead, x.k === "me" ? btn("tl-main", { "data-fl-edit": x.id, "aria-label": x.title + ". Change or move" }, body.concat([h("span", { class: "tl-chev", "aria-hidden": "true", html: '<svg viewBox="0 0 24 24"><path d="' + P.go + '"/></svg>' })])) : h("div", { class: "tl-main static" }, body)])]);
  }
  function tick(attr, id, on, label) {
    var a = { type: "checkbox", "aria-label": label }; a[attr] = String(id); var i = h("input", a); i.checked = !!on;
    return h("span", { class: "tl-ck" }, [i, h("span", { class: "tl-box", "aria-hidden": "true", html: '<svg viewBox="0 0 24 24"><path d="' + P.check + '"/></svg>' })]);
  }
  function list(items, make, cls) { var ul = h("ul", { class: "tl-list" + (cls ? " " + cls : "") }); items.forEach(function (x) { ul.appendChild(make(x)); }); return ul; }

  /* ---------- Today ---------- */
  /* One thing to look at first. Now, then a time that has come, then the next hour, then the oldest open task. */
  function nextUp(M) {
    var open = M.list.filter(function (x) { return !x.done && x.src !== "pl"; }), f;
    if ((f = open.filter(function (x) { return x.src === "cal" && x.now; })[0])) return { it: f, eye: "Happening now" };
    if ((f = open.filter(function (x) { return x.src === "me" && x.min != null && x.min <= M.nm; })[0])) return { it: f, eye: "It is time for this" };
    if ((f = open.filter(function (x) { return x.min != null && x.min > M.nm && x.min - M.nm <= 60; })[0])) return { it: f, eye: "Next, in " + (f.min - M.nm) + " min" };
    if ((f = open.filter(function (x) { return x.src !== "cal" && x.min == null; })[0])) return { it: f, eye: f.late ? "Waiting longest" : "Do this next" };
    if ((f = open.filter(function (x) { return x.min != null && x.min > M.nm; })[0])) return { it: f, eye: "Next" };
    return null;
  }
  function drawToday(root, M) {
    root.textContent = "";
    var L = M.list.filter(function (x) { return x.src !== "pl"; }), open = L.filter(function (x) { return !x.done; }), clock = open.filter(function (x) { return x.min != null; }), any = open.filter(function (x) { return x.min == null; }), done = L.filter(function (x) { return x.done; });
    root.appendChild(h("header", { class: "fl-top" }, [h("div", {}, [h("h1", { text: "Today" }), h("p", { text: TD.dateLabel(M.td, { weekday: "long", month: "long", day: "numeric" }) })]),
      h("div", { class: "fl-prog", role: "img", "aria-label": M.done + " of " + M.total + " tasks done" }, [h("b", { class: "tn", text: M.done + "/" + M.total }), h("span", { text: "tasks done" }), h("span", { class: "fl-bar" }, [h("i", { style: "width:" + (M.total ? Math.round(M.done * 100 / M.total) : 0) + "%" })])])]));
    var N = nextUp(M), main = h("div", { class: "fl-main" }), side = h("div", { class: "fl-side" });
    if (N) {
      var it = N.it, isMine = it.src === "me", hero = function (x) { return x !== it; };
      if (it.src !== "cal") { clock = clock.filter(hero); any = any.filter(hero); } /* it is already at the top */
      var step = it.subs && it.subs.filter(function (s) { return !s.done; })[0], acts = h("div", { class: "fl-acts" });
      if (it.src === "me") { acts.appendChild(btn("fl-btn gold", { "data-fl-done": it.id }, [ic("check"), "Done"])); acts.appendChild(btn("fl-btn", { "data-fl-edit": it.id }, ["Move"])); }
      if (it.src === "cl") { acts.appendChild(btn("fl-btn gold", { "data-fl-start": String(it.i) }, ["Start"])); acts.appendChild(btn("fl-btn", { "data-fl-cdone": String(it.i) }, ["Done"])); acts.appendChild(btn("fl-btn", { "data-fl-push": String(it.i) }, ["Not today"])); }
      main.appendChild(card("fl-next", [h("p", { class: "fl-eye", text: N.eye }), h("h2", { text: it.title }), h("p", { class: "fl-cue", text: [it.text, it.where || it.loc, it.late ? "Since " + dayName(it.carried) : ""].filter(Boolean).join(" · ") }),
        isMine && it.subs.length ? list(it.subs, function (s) { return TL.subRow(s, it, "n"); }, "fl-hl") : step ? h("p", { class: "fl-step" }, [h("b", { text: "First small step: " }), step.title]) : null, it.src === "cal" ? null : acts]));
    }
    if (clock.length) main.appendChild(card("", [head("On the clock", clock.length), list(clock, function (x) { return TL.row(x, {}); })]));
    if (any.length) main.appendChild(card("", [head("Any time today", any.length), list(any, function (x) { return TL.row(x, {}); })]));
    if (!open.length) main.appendChild(card("fl-empty", [h("h2", { text: M.total ? "That is the day done." : "Nothing planned for today." }), h("p", { text: M.total ? many(M.done, "task") + " finished. Rest, or bring one idea forward." : "Pick one idea and give it a time." }), h("div", { class: "fl-acts" }, [h("a", { class: "fl-btn", href: "#ideas" }, ["Look at ideas"])])]));
    main.appendChild(btn("fl-add", { "data-fl-new": M.td }, [ic("plus"), "Add a task or idea"]));
    if (done.length) main.appendChild(card("fl-fold", [fold("done", "Done", done.length), S.done ? list(done, function (x) { return TL.row(x, {}); }) : null]));
    if (M.pil) side.appendChild(habitCard(M));
    side.appendChild(weekCard(M.td));
    root.appendChild(h("div", { class: "fl-grid" }, [main, side]));
  }
  function fold(key, label, n) { return btn("fl-foldb", { "data-fl-fold": key, "aria-expanded": S[key] ? "true" : "false" }, [h("span", { text: label }), h("span", { class: "fl-n tn", text: String(n) }), ic("go")]); }
  /* Habits by pillar: the next one in each is ready to tick. */
  function habitCard(M) {
    return card("fl-habits", [head("Small habits", M.pil.done + "/" + M.pil.total, h("a", { class: "fl-link", href: "#pillars", text: "Five pillars" })), TL.habitRows(M, "f")]);
  }
  function weekCard(td) {
    var ul = h("ul", { class: "fl-week" });
    for (var i = 1; i <= 7; i++) (function (d) {
      var a = dayItems(d), first = a[0];
      ul.appendChild(h("li", {}, [btn("", { "data-fl-day": d, "aria-label": longDay(d) + ", " + many(a.length, "thing") }, [h("b", { text: TD.dateLabel(d, { weekday: "short" }) }), h("span", { class: "tn", text: TD.dateLabel(d, { day: "numeric" }) }), h("span", { class: "fl-wt" + (first ? "" : " none"), text: first ? first.title : "Free" }), a.length > 1 ? h("span", { class: "fl-n tn", text: "+" + (a.length - 1) }) : null])]));
    })(addDays(td, i));
    return card("", [head("Next 7 days", null, h("a", { class: "fl-link", href: "#calendar", text: "Calendar" })), ul]);
  }

  /* ---------- Calendar ---------- */
  function drawCal(root) {
    root.textContent = "";
    var td = TD.todayStr(), sel = S.day || td, mon = S.month || sel.slice(0, 7), first = mon + "-01", start = addDays(first, -dow(first)), last = new Date(Date.UTC(+mon.slice(0, 4), +mon.slice(5), 0, 12)).toISOString().slice(0, 10), weeks = Math.ceil((dow(first) + +last.slice(8)) / 7);
    TD.loadDays(start, weeks * 7); if (sel !== td) TD.loadDays(sel, 1);
    var grid = h("div", { class: "fl-month", role: "grid", "aria-label": TD.dateLabel(first, { month: "long", year: "numeric" }) });
    ["M", "T", "W", "T", "F", "S", "S"].forEach(function (x) { grid.appendChild(h("span", { class: "fl-dh", "aria-hidden": "true", text: x })); });
    for (var i = 0; i < weeks * 7; i++) {
      var d = addDays(start, i), a = dayItems(d), kinds = {}, own = a.filter(function (x) { return x.k !== "cl"; }); own.forEach(function (x) { kinds[x.k] = 1; }); /* Claude plans something every day, so it gets no dot: a dot means you put it there */
      grid.appendChild(btn("fl-cell" + (d.slice(0, 7) !== mon ? " out" : "") + (d === td ? " today" : "") + (d === sel ? " sel" : "") + (d < td ? " past" : ""), { "data-fl-day": d, "aria-label": longDay(d) + ", " + (a.length ? many(a.length, "thing") : "free"), "aria-pressed": d === sel ? "true" : "false" }, [
        h("span", { class: "fl-dn tn", text: String(+d.slice(8)) }), h("span", { class: "fl-dots", "aria-hidden": "true" }, ["ev", "me", "post"].map(function (k) { return kinds[k] ? h("i", { class: k }) : null; })),
        h("span", { class: "fl-lab", "aria-hidden": "true" }, own.slice(0, 2).map(function (x) { return h("span", { class: x.k + (x.done ? " done" : ""), text: x.title }); }).concat(own.length > 2 ? [h("small", { text: "+" + (own.length - 2) + " more" })] : []))]));
    }
    var items = dayItems(sel);
    root.appendChild(h("header", { class: "fl-top" }, [h("div", {}, [h("h1", { text: "Calendar" }), h("p", { text: "Events, tasks and posts in one place" })])]));
    var CM = TD.model([]);
    root.appendChild(h("div", { class: "fl-grid mon" }, [
      h("div", { class: "fl-main" }, [card("", [h("div", { class: "fl-mh" }, [btn("fl-ib", { "data-fl-mon": "-1", "aria-label": "Previous month" }, [ic("back")]), h("h2", { text: TD.dateLabel(first, { month: "long", year: "numeric" }) }), btn("fl-ib", { "data-fl-mon": "1", "aria-label": "Next month" }, [ic("go")]), sel !== td || mon !== td.slice(0, 7) ? btn("fl-link", { "data-fl-day": td }, ["Today"]) : null]), grid,
        h("p", { class: "fl-key" }, [h("i", { class: "ev" }), "Event", h("i", { class: "me" }), "Task", h("i", { class: "post" }), "Post"])])]),
      h("div", { class: "fl-side" }, [card("", [head(longDay(sel), items.length), items.length ? list(items, dayRow) : h("p", { class: "fl-note", text: sel < td ? "Nothing was saved for this day." : "Nothing yet. A free day is a good place for one idea." }), sel < td ? null : btn("fl-add in", { "data-fl-new": sel }, [ic("plus"), "Add to " + (sel === td ? "today" : dayName(sel))])]),
        CM.connected ? h("details", { class: "fl-conn", "data-tday": "1" }, [h("summary", { text: CM.calState === "err" ? "Apple Calendar needs a look" : "Apple Calendar is connected" }), TD.calCard(CM)]) : h("div", { "data-tday": "1" }, [TD.calCard(CM)])])]));
  }

  /* ---------- Ideas ---------- */
  /* An idea is planned when a task of yours points at it, and done when that task is ticked. Nothing is copied. */
  function ideas() {
    var by = {}; TD.own().forEach(function (t) { if (t.idea && (!by[t.idea] || by[t.idea].u < t.u)) by[t.idea] = t; });
    return (api.ideas ? api.ideas() : []).map(function (i) { var t = by[i.id]; return Object.assign({}, i, { task: t || null, state: i.done || (t && t.done) ? "done" : t ? "planned" : "open" }); });
  }
  function ideaRow(i) {
    var on = S.idea === i.id, li = h("li", { class: "fl-idea" + (on ? " open" : "") + (i.state === "done" ? " done" : "") });
    li.appendChild(h("div", { class: "fl-ir" }, [btn("fl-im", { "data-fl-idea": i.id, "aria-expanded": on ? "true" : "false" }, [h("span", { class: "tl-t", text: i.title }), h("span", { class: "tl-m" }, [i.pil ? TL.pilTag(i.pil) : null, i.label ? h("span", { class: "tl-mt", text: i.label }) : null, i.task ? h("span", { class: "tl-mt gold", text: i.state === "done" ? "Done" : whenText(i.task) }) : null])]),
      i.state === "open" ? btn("fl-btn sm gold", { "data-fl-plan": i.id }, ["Plan it"]) : i.state === "planned" ? btn("fl-btn sm", { "data-fl-edit": i.task.id }, ["Move"]) : h("span", { class: "fl-okc", "aria-hidden": "true" }, [ic("check")])]));
    if (on) { var b = api.body && api.body(i.id); li.appendChild(h("div", { class: "fl-ix" }, [b || null])); }
    return li;
  }
  function drawIdeas(root) {
    root.textContent = "";
    var all = ideas(), open = all.filter(function (i) { return i.state === "open"; }), plan = all.filter(function (i) { return i.state === "planned"; }).sort(function (a, b) { return (a.task.date + (a.task.time || "99")) < (b.task.date + (b.task.time || "99")) ? -1 : 1; }), done = all.filter(function (i) { return i.state === "done"; });
    var groups = [["all", "All"], ["mine", "My ideas"], ["content", "Content"], ["way", "Prospecting"]].map(function (g) { return g.concat(g[0] === "all" ? open.length : open.filter(function (i) { return i.group === g[0]; }).length); });
    if (S.kind !== "all" && !groups.some(function (g) { return g[0] === S.kind && g[2]; })) S.kind = "all";
    var shown = open.filter(function (i) { return S.kind === "all" || i.group === S.kind; }), cut = S.all ? shown : shown.slice(0, 8);
    var inp = h("textarea", { id: "flCap", class: "tl-in", rows: "1", maxlength: "600", placeholder: "What is on your mind?", "aria-label": "New idea" }); inp.value = cap;
    root.appendChild(h("header", { class: "fl-top" }, [h("div", {}, [h("h1", { text: "Ideas" }), h("p", { text: "Every idea is a task waiting for a time" })])]));
    var note = api.notes && api.notes();
    root.appendChild(h("div", { class: "fl-grid ideas" }, [h("div", { class: "fl-main" }, [
      h("form", { class: "fl-cap", "data-fl-cap": "1", novalidate: true }, [inp, h("div", { class: "fl-acts" }, [h("button", { type: "submit", class: "fl-btn gold" }, ["Save idea"]), btn("fl-btn", { "data-fl-capplan": "1" }, ["Plan it now"]), btn("fl-link", { "data-fl-ask": "1" }, ["Send to Claude"])])]),
      card("", [head("To plan", open.length), h("div", { class: "fl-chips" }, groups.filter(function (g) { return g[0] === "all" || g[2]; }).map(function (g) { return btn("fl-chip" + (S.kind === g[0] ? " on" : ""), { "data-fl-kind": g[0], "aria-pressed": S.kind === g[0] ? "true" : "false" }, [g[1] + " ", h("b", { class: "tn", text: String(g[2]) })]); })),
        cut.length ? list(cut, ideaRow, "fl-ideas") : h("p", { class: "fl-note", text: "Nothing waiting. Every idea has a time." }), shown.length > 8 ? btn("fl-foldb", { "data-fl-fold": "all", "aria-expanded": S.all ? "true" : "false" }, [h("span", { text: S.all ? "Show fewer" : "Show all " + shown.length }), ic("go")]) : null])]),
      h("div", { class: "fl-side" }, [card("", [head("Planned", plan.length), plan.length ? list(plan, ideaRow, "fl-ideas") : h("p", { class: "fl-note", text: "Tap Plan it on an idea. It moves here, and onto your calendar." })]),
        done.length ? card("fl-fold", [fold("doneI", "Done", done.length), S.doneI ? list(done.slice(0, 30), ideaRow, "fl-ideas") : null]) : null, note ? h("details", { class: "fl-conn", open: S.notes || null, "data-fl-notes": "1" }, [h("summary", {}, ["Sent to Claude ", h("span", { class: "fl-n tn", text: String(note.waiting) })]), note.el]) : null])]));
    grow(inp);
  }
  function grow(t) { if (!t) return; t.style.height = "auto"; if (t.scrollHeight) t.style.height = Math.min(180, t.scrollHeight + 2) + "px"; }

  /* ---------- Pillars ---------- */
  /* The next task in a pillar: the circle finishes it, the words open it. */
  var nextUps = {};
  function nextRow(p, x, on) {
    nextUps[p.id] = x; var words = [h("span", { class: "fl-nt", text: x.title }), h("small", { text: "Next · " + x.small })];
    return h("div", { class: "fl-nx tick" + (on ? " just" : "") }, [TL.tickBox({ id: "tk-nx-" + p.id, "data-fl-nx": p.id, "aria-label": x.title }, on, on), x.k === "me" && !on ? btn("fl-nb", { "data-fl-edit": x.id, "aria-label": x.title + ". Change or move" }, words) : h("div", { class: "fl-nb" }, words)]);
  }
  function finishNext(pid) {
    var x = nextUps[pid], key = "n:" + pid; if (!x || TL.heldOn(key)) return;
    function set(v) { if (x.k === "me") TD.toggle(x.id, v); else api.tick(+x.id, v); TL.repaint(); }
    TL.hold(key, x); set(true); toast("Done. Nice work.", function () { TL.letGo(key); set(false); });
  }
  function drawPillars(root, M) {
    root.textContent = "";
    if (!PD || !M.pil) return;
    var td = M.td, own = TD.own(), id = ideas(), flags = TD.flags(), mp = window.MAP27;
    root.appendChild(h("header", { class: "fl-top" }, [h("div", {}, [h("h1", { text: "Five pillars" }), h("p", { text: "Your goal, and the next step in each part of it" })]), h("div", { class: "fl-prog" }, [h("b", { class: "tn", text: M.pil.done + "/" + M.pil.total }), h("span", { text: "habits" }), h("span", { class: "fl-bar" }, [h("i", { style: "width:" + Math.round(M.pil.done * 100 / M.pil.total) + "%" })])])]));
    if (mp && S.goals) root.appendChild(h("a", { class: "tl-card fl-card fl-goal", href: "map.html" }, [h("b", { text: mp.YEAR + " goal" }), h("span", {}, [h("b", { class: "tn", text: S.goals.l + " of " + S.goals.lg }), " listings"]), h("span", {}, [h("b", { class: "tn", text: S.goals.b + " of " + S.goals.bg }), " buyers"]), ic("go")]));
    root.appendChild(h("div", { class: "fl-pils" }, PD.pillars.map(function (p) {
      var g = M.pil.groups.filter(function (x) { return x.id === p.id; })[0], key = "pil:" + p.id, on = TL.isOpen(key), wait = p.id === "lic" && !M.licOk;
      var tasks = own.filter(function (t) { return !t.done && TL.pilOf(t) === p.id; }).sort(function (a, b) { return (a.date + (a.time || "99")) < (b.date + (b.time || "99")) ? -1 : 1; }), wants = id.filter(function (i) { return i.state === "open" && i.pil === p.id; }), nx = tasks[0], kept = TL.heldOn("n:" + p.id), cl = M.list.filter(function (x) { return x.src === "cl" && !x.done && x.pil === p.id; });
      var c = card("fl-pil p-" + p.id + (on ? " open" : ""), [btn("fl-ph", { "data-tl-pil": p.id, "aria-expanded": on ? "true" : "false" }, [h("span", { class: "fl-no tn", "aria-hidden": "true", text: String(p.n) }), h("span", { class: "fl-pt" }, [h("b", { text: p.name }), h("span", { text: wait ? "Waiting for course approval" : many(tasks.length + cl.length, "task") + " · " + many(wants.length, "idea") })]), TL.ring(g), h("span", { class: "tl-chev", "aria-hidden": "true", html: '<svg viewBox="0 0 24 24"><path d="' + P.go + '"/></svg>' })]),
        kept || nx || cl.length ? nextRow(p, kept || (nx ? { k: "me", id: nx.id, title: nx.title, small: whenText({ date: nx.date < td ? td : nx.date, time: nx.time, where: nx.where }) } : { k: "cl", id: String(cl[0].i), title: cl[0].title, small: "Today · from Claude" }), !!kept) :
          btn("fl-nx none", { "data-fl-new": "", "data-pil": p.id }, [h("b", { text: "Next" }), h("span", { text: "No next step yet. Give it one." }), ic("plus")])]);
      if (on) {
        var x = h("div", { class: "fl-px" });
        x.appendChild(h("h3", { text: "Today's habits" })); x.appendChild(list(g.habits, function (y) { return TL.subRow(y, null, "q"); }, "fl-hl"));
        var row = h("div", { class: "fl-7", role: "img", "aria-label": "Habits, last 7 days" }); TL.daysBack(td, 7).forEach(function (d) { var n = 0; Object.keys(flags).forEach(function (k) { if (flags[k] && k.indexOf("pl-" + d + "-" + p.id + "-") === 0) n++; }); row.appendChild(h("span", { class: n ? (n >= g.total ? "full" : "some") : "" }, [h("i"), TD.dateLabel(d, { weekday: "narrow" })])); }); x.appendChild(row);
        if (tasks.length) { x.appendChild(h("h3", { text: "Tasks" })); x.appendChild(list(tasks, function (t) { return dayRow({ k: "me", id: t.id, title: t.title, label: whenText({ date: t.date < td ? td : t.date, time: t.time, where: t.where }), done: false }); })); }
        if (wants.length) { x.appendChild(h("h3", { text: "Ideas to plan" })); x.appendChild(list(wants.slice(0, 5), function (i) { return h("li", { class: "fl-idea" }, [h("div", { class: "fl-ir" }, [h("span", { class: "fl-im tl-t", text: i.title }), btn("fl-btn sm gold", { "data-fl-plan": i.id }, ["Plan it"])])]); }, "fl-ideas")); if (wants.length > 5) x.appendChild(h("a", { class: "fl-link", href: "#ideas", text: "All " + wants.length + " ideas" })); }
        x.appendChild(btn("fl-add in", { "data-fl-new": "", "data-pil": p.id }, [ic("plus"), "Add to " + p.short]));
        var more = TL.pillarPanel(p, M, flags);
        x.appendChild(h("details", { class: "fl-conn", open: S["more" + p.id] || null, "data-fl-more": p.id }, [h("summary", { text: "Why, this week" + (p.id === "com" ? ", rules and word check" : "") }), more]));
        c.appendChild(x);
      }
      return c;
    })));
  }

  /* ---------- the one box: add, plan, move, change ---------- */
  var B = null, wrap = null, back = null;
  function open(o) {
    o = o || {}; var td = TD.todayStr(), t = o.id ? TD.own().filter(function (x) { return x.id === o.id; })[0] : null;
    if (o.id && !t) return;
    B = t ? { id: t.id, title: t.title, date: t.date < td ? td : t.date, time: t.time || "", where: t.where || "", pil: TL.pilOf(t), idea: t.idea || "", first: "", set: true } : { id: "", title: o.title || "", date: o.date || td, time: o.time || "", where: o.where || "", pil: o.pil || "", idea: o.idea || "", steps: o.steps || null, first: "", set: !!o.pil };
    back = document.activeElement; if (!wrap) { wrap = h("div", { class: "fl-wrap" }); document.body.appendChild(wrap); }
    wrap.hidden = false; document.body.classList.add("fl-lock"); build(!!t); if (!t && !o.idea) { var i = document.getElementById("flT"); if (i) i.focus(); }
  }
  function close() { if (!B) return; B = null; wrap.hidden = true; wrap.textContent = ""; document.body.classList.remove("fl-lock"); if (back && back.isConnected) try { back.focus({ preventScroll: true }); } catch (e) {} }
  function build(edit) {
    var td = TD.todayStr(), later = !edit && !B.idea;
    var title = h("input", { id: "flT", class: "tl-in", type: "text", maxlength: "200", autocomplete: "off", enterkeyhint: "done", placeholder: "What will you do?", "aria-label": "What will you do?" }); title.value = B.title;
    var first = h("input", { id: "flF", class: "tl-in", type: "text", maxlength: "200", autocomplete: "off", enterkeyhint: "done", placeholder: "Something that takes two minutes", "aria-label": "First small step" }); first.value = B.first;
    var date = h("input", { id: "flD", class: "tl-native", type: "date", min: td, "aria-label": "Pick a day" }), time = h("input", { id: "flM", class: "tl-native", type: "time", "aria-label": "Pick a time" });
    function chips(name, arr, extra) { return h("div", { class: "fl-chips", role: "group" }, arr.map(function (c) { return btn("fl-chip" + (c[2] || ""), { "data-b": name, "data-v": c[0] }, [c[1]]); }).concat(extra ? [extra] : [])); }
    var days = [[td, "Today"], [addDays(td, 1), "Tomorrow"], [addDays(td, 7 - dow(td)), "Next Monday"]]; if (days[2][0] === days[1][0]) days.pop(); if (later) days.push(["", "No date, keep as idea"]);
    var kids = [h("div", { class: "fl-bh" }, [h("h2", { id: "flH", text: edit ? "Change or move" : B.idea ? "Plan this idea" : "New" }), btn("fl-ib", { "data-b": "close", "aria-label": "Close" }, [ic("x")])]), title,
      h("h3", { text: "When" }), chips("date", days, h("label", { class: "fl-chip pick", id: "flDl" }, [h("span", { text: "Pick a day" }), date])),
      h("div", { id: "flPlan" }, [h("div", { class: "fl-gap" }, [chips("time", TIMES, h("label", { class: "fl-chip pick", id: "flMl" }, [h("span", { text: "Pick a time" }), time]))]), h("h3", { text: "Where" }), chips("where", WHERE.map(function (w) { return [w, w]; })), h("h3", { text: edit ? "Add a small step (optional)" : "First small step (optional)" }), first]),
      h("h3", { text: "Pillar" }), chips("pil", PD ? PD.pillars.map(function (p) { return [p.id, p.short, " p-" + p.id]; }).concat([["", "General"]]) : []),
      h("div", { class: "fl-foot" }, [h("p", { class: "fl-say", id: "flSay", "aria-live": "polite" }), h("div", { class: "fl-acts" }, [btn("fl-btn gold big", { "data-b": "save", id: "flSave" }, ["Save"]), edit ? btn("fl-btn", { "data-b": "idea" }, ["Back to ideas"]) : null, edit ? btn("fl-btn warn", { "data-b": "remove" }, ["Remove"]) : null])])];
    wrap.textContent = ""; wrap.appendChild(h("div", { class: "fl-scrim", "data-b": "close" })); wrap.appendChild(h("form", { class: "fl-box", role: "dialog", "aria-modal": "true", "aria-labelledby": "flH", novalidate: true }, kids)); paint(edit);
  }
  /* The plan, read back as one sentence. */
  function sentence() {
    var what = B.title.trim(); if (!what) return "Write it as something you can do, like \u201ccall three past clients\u201d.";
    if (!B.date) return "Saved with your ideas. Give it a day when you are ready.";
    var d = dayName(B.date), day = d === "Today" || d === "Tomorrow" ? d.toLowerCase() : TD.dateLabel(B.date, { weekday: "long", month: "long", day: "numeric" });
    return (B.time ? "When it is " + TD.fmt12(B.time) + " " + day : d === "Today" || d === "Tomorrow" ? d : "On " + day) + (B.where ? (B.time ? " and I am " : ", when I am ") + lower(B.where) : "") + ", I will " + lower(what).replace(/[.\s]+$/, "") + "." + (B.time ? "" : " A time makes it much more likely.");
  }
  function paint() {
    if (!B) return; if (!B.set) B.pil = TL.guess(B.title);
    wrap.querySelectorAll("[data-b][data-v]").forEach(function (c) { var on = B[c.getAttribute("data-b")] === c.getAttribute("data-v"); c.classList.toggle("on", on); c.setAttribute("aria-pressed", on ? "true" : "false"); });
    function own(lbl, val, name, txt) { var known = !!wrap.querySelector('[data-b="' + name + '"][data-v="' + val + '"]'), l = document.getElementById(lbl); l.classList.toggle("on", !!val && !known); l.firstChild.textContent = val && !known ? txt : name === "date" ? "Pick a day" : "Pick a time"; }
    own("flDl", B.date, "date", B.date ? dayName(B.date) : ""); own("flMl", B.time, "time", B.time ? TD.fmt12(B.time) : "");
    document.getElementById("flPlan").hidden = !B.date; document.getElementById("flSay").textContent = sentence();
    document.getElementById("flSave").textContent = B.id ? "Save" : !B.date ? "Keep as idea" : B.date === TD.todayStr() ? "Add to today" : "Plan it"; document.getElementById("flSave").disabled = !B.title.trim();
  }
  function save() {
    var t = B.title.trim(); if (!t) { document.getElementById("flT").focus(); return; }
    var x = { title: t, date: B.date, time: B.time, where: B.where, pil: B.pil }, day = B.date ? dayName(B.date) : "";
    if (B.id) { TD.update(B.id, x); if (B.first.trim()) TD.addSub(B.id, B.first); close(); toast("Saved: " + day + (x.time ? ", " + TD.fmt12(x.time) : "") + "."); return; }
    if (!B.date) { if (api.addIdea) api.addIdea({ title: t, pil: B.pil }); close(); toast("Kept with your ideas."); return; }
    x.idea = B.idea; x.steps = [B.first.trim()].concat(B.steps || []); var id = TD.add(t, x.time, x.date, x); close();
    toast((day === "Today" || day === "Tomorrow" ? day : "Planned for " + day) + (x.time ? ", " + TD.fmt12(x.time) : "") + ".", function () { TD.remove(id); });
  }
  function backToIdeas() { var b = B; TD.remove(b.id); if (!b.idea && api.addIdea) api.addIdea({ title: b.title.trim() || "Idea", pil: b.pil }); close(); toast("Back with your ideas."); }
  function drop(id) { var t = TD.own().filter(function (x) { return x.id === id; })[0]; TD.remove(id); close(); toast("Removed" + (t ? ": " + t.title.slice(0, 40) : ""), function () { TD.restore(id); }); }

  var tEl = null, tT = 0;
  function toast(msg, undo) {
    if (!tEl) { tEl = h("div", { class: "fl-toast", role: "status" }); document.body.appendChild(tEl); }
    clearTimeout(tT); tEl.textContent = ""; tEl.hidden = false; tEl.appendChild(h("span", { text: msg }));
    if (undo) { var b = btn("", {}, ["Undo"]); b.addEventListener("click", function () { tEl.hidden = true; undo(); }); tEl.appendChild(b); }
    tT = setTimeout(function () { tEl.hidden = true; }, undo ? 7000 : 3000);
  }

  /* A save that did not get through is said out loud, on both pages, until it does. */
  var netEl = null;
  function net() { var on = TD.unsaved(); if (on && !netEl) { netEl = h("div", { class: "fl-net", role: "status", text: "No connection. Your change is kept on this device and will save by itself." }); document.body.appendChild(netEl); } if (netEl) netEl.hidden = !on; }
  TD.on(net);

  /* ---------- taps ---------- */
  function planIdea(id) { var i = ideas().filter(function (x) { return x.id === id; })[0] || (api.find && api.find(id)); if (i) open({ title: i.title, idea: i.id, pil: i.pil, steps: i.steps, date: addDays(TD.todayStr(), 1) }); }
  function take() { var v = cap.trim(); setCap(""); var i = document.getElementById("flCap"); if (i) { i.value = ""; grow(i); } return v; }
  document.addEventListener("click", function (e) {
    var t = e.target; if (!t || !t.closest) return; var b, a;
    if (B && (b = t.closest(".fl-wrap [data-b]"))) {
      a = b.getAttribute("data-b");
      if (a === "close") close(); else if (a === "save") save(); else if (a === "idea") backToIdeas(); else if (a === "remove") drop(B.id);
      else { var v = b.getAttribute("data-v"); B[a] = a === "where" && B[a] === v ? "" : v; if (a === "pil") B.set = true; paint(); }
      return;
    }
    if (!(b = t.closest("[data-fl-new],[data-fl-edit],[data-fl-done],[data-fl-start],[data-fl-cdone],[data-fl-push],[data-fl-fold],[data-fl-day],[data-fl-mon],[data-fl-idea],[data-fl-plan],[data-fl-kind],[data-fl-ask],[data-fl-capplan]"))) return;
    var g = function (k) { return b.getAttribute("data-fl-" + k); };
    if (b.hasAttribute("data-fl-new")) open({ date: g("new") || "", pil: b.getAttribute("data-pil") || "" });
    else if (g("edit")) open({ id: g("edit") });
    else if (g("done")) { var id = g("done"); TD.toggle(id, true); toast("Done. Nice work.", function () { TD.toggle(id, false); }); }
    else if (g("start")) { if (api.start) api.start(+g("start")); }
    else if (g("cdone")) { var n = +g("cdone"); api.tick(n, true); toast("Done. Nice work.", function () { api.tick(n, false); }); }
    else if (g("push")) { if (api.push) { var pn = +g("push"); api.push(pn); toast("Moved to another day.", function () { api.tick(pn, false); }); } }
    else if (g("fold")) { S[g("fold")] = !S[g("fold")]; TL.repaint(); }
    else if (g("day")) { S.day = g("day"); S.month = ""; if (location.hash !== "#calendar") location.hash = "#calendar"; else { TL.repaint(); if (b.closest(".fl-month") && window.innerWidth < 1024) setTimeout(function () { var s = document.querySelector(".fl-grid.mon .fl-side"); if (s && s.getBoundingClientRect().top > window.innerHeight - 220) s.scrollIntoView({ behavior: "smooth", block: "center" }); }, 60); } }
    else if (g("mon")) { var m = S.month || (S.day || TD.todayStr()).slice(0, 7), y = +m.slice(0, 4), k = +m.slice(5) - 1 + +g("mon"); S.month = new Date(Date.UTC(y, k, 1, 12)).toISOString().slice(0, 7); TL.repaint(); }
    else if (g("idea")) { S.idea = S.idea === g("idea") ? null : g("idea"); TL.repaint(); }
    else if (g("plan")) planIdea(g("plan"));
    else if (g("kind")) { S.kind = g("kind"); S.all = false; TL.repaint(); }
    else if (b.hasAttribute("data-fl-ask") || b.hasAttribute("data-fl-capplan")) {
      if (!cap.trim()) { document.getElementById("flCap").focus(); return; }
      if (b.hasAttribute("data-fl-ask")) { api.askClaude(take()); toast("Sent to Claude."); } else open({ title: take().slice(0, 200), date: addDays(TD.todayStr(), 1) });
    }
  });
  document.addEventListener("input", function (e) { var t = e.target; if (!t) return; if (t.id === "flCap") { setCap(t.value); grow(t); } else if (B && t.id === "flT") { B.title = t.value; paint(); } else if (B && t.id === "flF") B.first = t.value; });
  document.addEventListener("change", function (e) {
    var t = e.target; if (!t || !t.matches) return;
    if (B && t.id === "flD") { if (t.value) { B.date = t.value < TD.todayStr() ? TD.todayStr() : t.value; paint(); } } else if (B && t.id === "flM") { B.time = t.value || ""; paint(); }
    else if (t.matches("[data-fl-nx]")) finishNext(t.getAttribute("data-fl-nx"));
    else if (t.matches("[data-fl-claude]") && api.tick) api.tick(+t.getAttribute("data-fl-claude"), t.checked);
  });
  document.addEventListener("submit", function (e) {
    var f = e.target; if (!f || !f.matches) return;
    if (f.matches(".fl-box")) { e.preventDefault(); if (B) save(); return; }
    if (f.hasAttribute("data-fl-cap")) { e.preventDefault(); var v = take(); if (!v) { document.getElementById("flCap").focus(); return; } var n = api.addIdea({ title: v, pil: TL.guess(v) }); toast(typeof n === "string" ? n : "Idea saved."); TL.repaint(); }
  });
  document.addEventListener("toggle", function (e) { var t = e.target; if (!t || !t.hasAttribute) return; if (t.hasAttribute("data-fl-notes")) S.notes = t.open; else if (t.hasAttribute("data-fl-more")) S["more" + t.getAttribute("data-fl-more")] = t.open; }, true);
  document.addEventListener("keydown", function (e) {
    if (!B) return; if (e.key === "Escape") { e.stopPropagation(); close(); return; } if (e.key !== "Tab") return;
    var all = Array.prototype.filter.call(wrap.querySelectorAll("button,input"), function (x) { return !x.disabled && x.offsetParent; }), f = all[0], l = all[all.length - 1], c = document.activeElement;
    if (e.shiftKey && c === f) { e.preventDefault(); l.focus(); } else if (!e.shiftKey && c === l) { e.preventDefault(); f.focus(); }
  });

  TL.kinds.fday = drawToday; TL.kinds.fcal = drawCal; TL.kinds.fideas = drawIdeas; TL.kinds.fpil = drawPillars;
  TL.addSig(function () { var c = TD.calState(); return [S, c.state, c.msg, c.at, TD.confirmOff(), api.sig ? api.sig() : 0, S.day ? TD.eventsOn(S.day) : 0, TD._events()]; });
  return { api: api, open: open, toast: toast, state: S, setGoals: function (g) { S.goals = g; TL.repaint(); }, typing: function () { return !!(B || (document.activeElement && document.activeElement.id === "flCap")); } };
})();

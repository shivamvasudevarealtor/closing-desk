/* WhatsApp wishes: choose a language for each person, then press Send. The Mac sender does the sending.
   Reads contacts. Saves only to the rows wishes, wishes-ask and wishes-need in os_docs (see wishes-core.js). */
(function () {
  "use strict";
  var Store = window.CDStore, W = window.WISH, CRM = window.CRM, app = document.getElementById("app");
  var S = { status: "load", all: [], list: "ca", people: [], by: {}, doc: {}, mac: null, sent: {}, shared: {}, ask: null, view: "choose", forced: null, hist: [], again: "", confirm: false, limit: null, err: "", q: "", busy: false };
  var ops = [], saving = false, saveT = 0, saveErr = false, trT = 0, trBusy = "", trFail = "", card = null;
  var FRESH = 90000;                      // the Mac checks in every 20 seconds

  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === false || v == null) return;
      if (k === "class") el.className = v; else if (k === "text") el.textContent = v; else if (k === "value") el.value = v;
      else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? "" : v);
    });
    (kids || []).forEach(function (c) { if (c == null || c === false) return; el.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return el;
  }
  function clone(o) { return JSON.parse(JSON.stringify(o || {})); }
  function n(x) { return Number(x).toLocaleString("en-CA"); }
  function plural(x, one, many) { return n(x) + " " + (x === 1 ? one : many); }
  function name(c) { return W.full(c) || CRM.fphone(c.phone); }
  function st(id) { return W.status(S.doc, S.sent, id, S.by[id]); }

  /* ---------- saving: small changes are replayed on the latest saved copy, so another device's changes are kept ---------- */
  function shapeDoc(d) { d = d || {}; d.v = 1; d.picks = d.picks || {}; d.words = d.words || {}; d.messages = d.messages || {}; d.style = d.style || {}; d.never = d.never || {}; d.nowa = d.nowa || {}; return d; }
  function change(op, soon) { op(S.doc); ops.push(op); clearTimeout(saveT); saveT = setTimeout(flush, soon ? 0 : 1500); }
  function flush() {
    clearTimeout(saveT);
    if (saving) return saving;
    if (!ops.length) return Promise.resolve(true);
    var mine = ops.slice();
    saving = Store.getOsDoc("wishes").then(function (d) {
      d = shapeDoc(d); mine.forEach(function (f) { f(d); });
      return Store.putOsDoc("wishes", d).then(function () { ops = ops.slice(mine.length); take(d); });
    }).then(function () { saving = false; saveErr = false; if (ops.length) return flush(); meter(); return true; },
      function () { saving = false; saveErr = true; meter(); saveT = setTimeout(flush, 5000); return false; });
    return saving;
  }
  /* Remember how each person was written to, once their message really went out. */
  function remember() {
    var f = W.found(S.doc, S.sent), off = f.off.filter(function (id) { return S.by[id]; }).map(function (id) { return [id, { at: S.doc.picks[id].at, num: W.digits(S.by[id].phone) }]; });
    if (off.length || f.on.length) change(function (d) { off.forEach(function (x) { d.nowa[x[0]] = x[1]; }); f.on.forEach(function (id) { delete d.nowa[id]; }); }, true);
    var ids = W.unlogged(S.doc, S.sent); if (!ids.length) return;
    var got = ids.map(function (id) { return [id, clone(S.doc.picks[id])]; });
    change(function (d) { got.forEach(function (x) { W.log(d, x[0], x[1]); }); }, true);
  }
  function take(d) { S.doc = shapeDoc(clone(d)); ops.forEach(function (f) { f(S.doc); }); S.doc.shared = S.shared; }

  /* ---------- the Mac ---------- */
  function macState() {
    var m = S.mac; if (!m || !m.seen || Date.now() - m.seen > FRESH) return "off";
    return m.state === "locked" || m.state === "nopermission" ? m.state : "ready";
  }
  function running() { return !!(S.mac && S.mac.run && S.mac.run.on && macState() !== "off"); }
  function waitingForMac() { var a = S.ask; return !!(a && a.items && a.items.length && !a.stop && Date.now() - a.at < 120000 && !(S.mac && S.mac.run && S.mac.run.id === a.id)); }
  var rev = null;
  function poll() {
    if (document.hidden) { setTimeout(poll, 4000); return; }
    Store.getOsDoc("wishes-mac").then(function (m) {
      var was = JSON.stringify([macState(), S.mac && S.mac.run, waitingForMac()]);
      S.mac = m;
      var p = m && m.rev !== rev ? Store.getOsDoc("wishes-sent").then(function (s) { S.sent = s || {}; rev = m.rev; remember(); return true; }) : Promise.resolve(false);
      return p.then(function (fresh) {
        if (fresh || was !== JSON.stringify([macState(), S.mac && S.mac.run, waitingForMac()])) { meter(); if (S.view === "send") view(); }
      });
    }).catch(function () {}).then(function () { setTimeout(poll, running() || waitingForMac() ? 1200 : 8000); });
  }

  /* ---------- the link with the Mac: a code made on the Mac and typed here once. It signs every send request.
     It stays on this device and never goes to the database, so a login alone is not enough to send. ---------- */
  var LINK = "cd.maclink";
  function linkCode() { try { return localStorage.getItem(LINK) || ""; } catch (e) { return ""; } }
  function hex(buf) { return Array.from(new Uint8Array(buf)).map(function (b) { return ("0" + b.toString(16)).slice(-2); }).join(""); }
  function codeId(code) { return crypto.subtle.digest("SHA-256", new TextEncoder().encode("id:" + code)).then(function (b) { return hex(b).slice(0, 8); }); }
  function sign(text) {
    var enc = new TextEncoder();
    return crypto.subtle.importKey("raw", enc.encode(linkCode()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
      .then(function (k) { return crypto.subtle.sign("HMAC", k, enc.encode(text)); }).then(hex);
  }
  function checkLink() { var c = linkCode(); return (c ? codeId(c) : Promise.resolve("")).then(function (id) { S.link = id; }, function () { S.link = ""; }); }
  function linked() { return !!(S.link && S.mac && S.mac.link === S.link); }
  function linkForm() {
    var inp = h("input", { class: "ws-in", maxlength: "40", autocomplete: "off", autocapitalize: "characters", spellcheck: "false", placeholder: "XXXX-XXXX-XXXX-XXXX-XXXX", "aria-label": "Phone code from your Mac" });
    return h("form", { class: "ws-link", onsubmit: function (e) {
      e.preventDefault(); var c = inp.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
      codeId(c).then(function (id) {
        if (!S.mac || id !== S.mac.link) { S.err = "That code does not match your Mac. Check it and try again."; view(); return; }
        try { localStorage.setItem(LINK, c); } catch (x) {}
        S.link = id; S.err = linkCode() === c ? "" : "This browser would not save the code."; view();
      });
    } }, [h("p", { class: "ws-fine", text: "Link this device once, so only your own devices can make your Mac send. On your Mac, open the WhatsApp sender page and press Show my phone code." }), inp, h("button", { class: "ws-btn go", type: "submit", text: "Link this device" })]);
  }

  /* ---------- two lists: Canada (from Clients) and other countries. Each has its own people to choose, its own send list and its own Send ---------- */
  function useList(l) {
    S.list = l; S.people = S.doc.test ? S.all : S.all.filter(function (c) { return !!c.abroad === (l === "abroad"); });
    S.hist = Object.keys(S.doc.picks).filter(function (i) { return S.people.indexOf(S.by[i]) >= 0; }).sort(function (a, b) { return S.doc.picks[a].at - S.doc.picks[b].at; });
  }
  function lists() {
    if (S.doc.test || !S.all.some(function (c) { return c.abroad; })) return null;
    return h("div", { class: "ws-glass ws-seg two", role: "group", "aria-label": "Which list" }, [["ca", "Canada"], ["abroad", "Other countries"]].map(function (x) {
      return h("button", { type: "button", "aria-pressed": String(S.list === x[0]), disabled: S.busy, onclick: function () { if (S.list === x[0]) return; useList(x[0]); S.forced = null; S.again = ""; S.q = ""; S.limit = null; S.confirm = false; S.err = ""; draw(); } },
        [x[1], h("em", { class: "tn", text: n(S.all.filter(function (c) { return !!c.abroad === (x[0] === "abroad"); }).length) })]);
    }));
  }

  /* ---------- counts ---------- */
  function group() {
    var g = { "": [], skip: [], wait: [], hold: [], sent: [], notsent: [], unsure: [], never: [], nowa: [] };
    S.people.forEach(function (c) { g[st(c.id)].push(c); });
    ["wait", "hold"].forEach(function (k) { g[k].sort(function (a, b) { return S.doc.picks[a.id].at - S.doc.picks[b.id].at; }); });
    if (S.doc.test) ["wait", "hold"].forEach(function (k) { g[k] = g[k].filter(function (c) { return testers().indexOf(c.id) >= 0; }); });
    return g;
  }

  /* ---------- page ---------- */
  var els = {};
  function shell() {
    app.textContent = "";
    els.mac = h("span", { class: "ws-glass ws-mac", role: "status" });
    els.count = h("p", { class: "ws-key tn" }); els.bar = h("div", { class: "ws-meter", "aria-hidden": "true" });
    els.seg = h("div", { class: "ws-glass ws-seg", role: "group", "aria-label": "Wishes" });
    els.lists = h("div"); els.test = h("div"); els.view = h("div");
    [h("div", { class: "ws-bar" }, [h("a", { href: "home.html", text: "‹ Home" }), els.mac]),
      h("header", { class: "ws-head" }, [els.h1 = h("h1"), els.bar, els.count]), els.lists, els.test, els.seg, els.view].forEach(function (x) { app.appendChild(x); });
  }
  function meter() {
    if (!els.mac) return;
    var g = group(), total = S.people.length - g.never.length - g.nowa.length || 1, ms = macState(), w = g.wait.length + g.hold.length, no = g.notsent.length + g.unsure.length;
    els.mac.className = "ws-glass ws-mac " + (ms === "ready" ? "on" : ms === "off" ? "" : "bad");
    els.mac.textContent = ""; els.mac.appendChild(h("i"));
    els.mac.appendChild(document.createTextNode(running() ? "Mac is sending" : { ready: "Mac ready", off: "Mac sender off", locked: "Mac is locked", nopermission: "Mac needs permission" }[ms]));
    els.bar.textContent = "";
    [["", g.sent.length], ["w", w], ["s", g.skip.length + no]].forEach(function (x) { if (x[1]) els.bar.appendChild(h("i", { class: x[0], style: "width:" + x[1] * 100 / total + "%" })); });
    els.count.textContent = "";
    [[g[""].length, S.doc.cast ? "not chosen" : "to choose"], [w, "on the list"], [g.sent.length, "sent"], [g.skip.length, "skipped"]].concat(no ? [[no, "not sent"]] : []).forEach(function (x) { els.count.appendChild(h("span", {}, [h("b", { text: n(x[0]) }), " " + x[1]])); });
    if (saveErr) els.count.appendChild(h("span", { class: "ws-note", text: "Not saved yet. Trying again." }));
    els.h1.textContent = ""; els.h1.appendChild(h("b", { text: S.doc.cast ? S.doc.cast.title : starting() || S.status !== "ok" ? "Broadcast" : "New Year wishes" }));
    var fresh = starting(); [els.bar, els.count, els.lists, els.seg].forEach(function (x) { x.hidden = fresh; x.style.display = fresh ? "none" : ""; });
    els.lists.textContent = ""; var ls = lists(); if (ls) els.lists.appendChild(ls);
    els.seg.textContent = "";
    [["choose", "Choose"], ["send", "Send", w], ["words", "Messages"]].forEach(function (x) {
      els.seg.appendChild(h("button", { type: "button", "aria-pressed": String(S.view === x[0]), onclick: function () { S.view = x[0]; S.confirm = false; S.err = ""; draw(); } }, [x[1], x[2] ? h("em", { class: "tn", text: n(x[2]) }) : null]));
    });
    els.test.textContent = "";
    var t = testers();
    if (t.length) els.test.appendChild(h("div", { class: "ws-glass ws-test" }, [h("span", { text: "Test mode: only " + t.map(function (i) { return name(S.by[i]); }).join(" and ") }), h("button", { class: "ws-btn sm", type: "button", text: "End test mode", onclick: function () { change(function (d) { d.test = null; delete d.guests; Object.keys(d.picks).forEach(function (i) { if (d.picks[i].test) delete d.picks[i]; }); }, true); S.all = S.all.filter(function (c) { if (c.guest) delete S.by[c.id]; return !c.guest; }); useList(S.list); S.forced = null; draw(); } })]));
  }
  function draw() { meter(); view(); }
  function view() {
    var y = els.view; card = null; y.textContent = "";
    if (S.status === "load") { y.appendChild(h("section", { class: "ws-glass ws-card" }, [h("p", { class: "ws-fine", text: "Loading your contacts…" })])); return; }
    if (S.status === "off") { y.appendChild(h("section", { class: "ws-glass ws-card" }, [h("p", { class: "ws-fine", text: "Could not load your contacts. Check your connection." }), h("button", { class: "ws-btn", type: "button", text: "Try again", onclick: load })])); return; }
    if (starting()) { y.appendChild(startView()); return; }
    y.appendChild(S.view === "send" ? sendView() : S.view === "words" ? wordsView() : chooseView());
  }

  /* ---------- a new broadcast: one message, sent to each person in their saved language ---------- */
  function busy() { return running() || waitingForMac(); }
  function starting() { return S.status === "ok" && !S.doc.cast && !S.doc.test && !S.old && !busy(); }
  var STOP = "Reply STOP and I won't message you about this again.";
  function words(t) { return t.value.replace(W.SIGN.trim(), "").trim() ? t.value.trim() : ""; }
  /* Checks the three texts. Gives { bad: why } or { m: messages }. English is needed, the others are optional. */
  function checked(t, promo) {
    var m = {}; W.LANGS.forEach(function (l) { m[l] = words(t[l]); });
    if (!m.en) return { bad: "Write the English message first. Anyone whose language you leave empty gets the English one." };
    if (promo) W.LANGS.forEach(function (l) { if (m[l] && !/\bstop\b/i.test(m[l])) m[l] += "\n\n" + STOP; });
    var long = W.LANGS.filter(function (l) { return m[l].length > 1500; })[0];
    return long ? { bad: W.LABEL[long] + " is too long. Keep it under 1,500 characters." } : { m: m };
  }
  function boxes(from) {
    var t = {}; return { t: t, el: h("div", { class: "ws-msgs cast" }, W.LANGS.map(function (l) { t[l] = h("textarea", { class: "ws-in", value: from[l] || W.SIGN }); return h("label", { class: "ws-f" }, [W.LABEL[l] + (l === "en" ? "" : " (optional)"), t[l]]); })) };
  }
  function startView() {
    var f = S.form = S.form || { title: "", promo: true, m: {} }, b = boxes(f.m), note = h("p", { class: "ws-note", role: "alert" });
    var title = h("input", { class: "ws-in", maxlength: "60", autocomplete: "off", placeholder: "For example: Airdrie quick possessions", value: f.title, oninput: function () { f.title = title.value; } });
    W.LANGS.forEach(function (l) { b.t[l].addEventListener("input", function () { f.m[l] = b.t[l].value; }); });
    var promo = h("input", { type: "checkbox", onchange: function () { f.promo = promo.checked; } }); promo.checked = f.promo;
    var langs = { en: 0, pa: 0, hi: 0 }; S.all.forEach(function (c) { var s = S.doc.style[c.id]; if (s && langs[s.lang] !== undefined && !W.blocked(S.doc, c) && !W.offWa(S.doc, c)) langs[s.lang]++; });
    var left = Object.keys(S.doc.picks).length, past = (S.doc.past || []).slice(-5).reverse();
    return h("div", { class: "ws-send", style: "grid-template-columns:minmax(0,1fr)" }, [h("section", { class: "ws-glass ws-card" }, [h("h3", { text: "New broadcast" }),
      h("p", { class: "ws-fine", text: "Write it once. Each person gets it in their saved language, with their name in front: " + W.LANGS.map(function (l) { return n(langs[l]) + " " + W.LABEL[l]; }).join(", ") + ". Nothing is sent until you choose people and press Send." }),
      h("label", { class: "ws-f" }, ["Name of this broadcast (only you see it)", title]), b.el,
      h("label", { class: "ws-check" }, [promo, h("span", { text: "This promotes a listing, deal or service. Adds \u201c" + STOP + "\u201d" })]), note,
      h("button", { class: "ws-btn go", type: "button", text: "Next: choose people", onclick: function () {
        var r = checked(b.t, f.promo), name = W.tidy(f.title, 60);
        if (!name) { note.textContent = "Give this broadcast a name."; return; } if (r.bad) { note.textContent = r.bad; return; } if (busy()) { note.textContent = "The Mac is still sending. Wait until it is done."; return; }
        var cast = { title: name, at: Date.now(), promo: f.promo, messages: r.m }, sent = clone(S.sent);
        remember(); change(function (d) { W.begin(d, sent, clone(cast)); }, true);
        S.form = null; S.hist = []; S.forced = null; S.limit = null; S.confirm = false; S.view = "choose"; draw(); window.scrollTo(0, 0);
      } })]),
      left || past.length ? h("section", { class: "ws-glass ws-card" }, [h("h3", { text: "Earlier" }), left ? h("div", { class: "ws-h" }, [h("span", { text: "New Year 2027" }), h("button", { class: "ws-btn sm", type: "button", text: "Open", onclick: function () { S.old = true; draw(); } })]) : null,
        h("ul", { class: "ws-list" }, past.map(function (p) { return h("li", {}, [h("div", {}, [h("b", { text: p.title }), h("p", { text: n(p.sent) + " sent, finished " + new Date(p.end).toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric" }) })])]); }))]) : null]);
  }
  /* Add everyone whose language is known in one go. Each can still be changed or taken off. */
  function bulkCard() {
    var pick = function (label, all, rows) { return h("select", { class: "ws-in", "aria-label": label }, [h("option", { value: "", text: all })].concat(rows.map(function (r) { return h("option", { value: r[0], text: r[1] }); }))); };
    var lang = pick("Language", "All languages", W.LANGS.map(function (l) { return [l, W.LABEL[l]]; })), provs = {};
    S.people.forEach(function (c) { if (c.province) provs[c.province] = 1; });
    var prov = pick("Province", "All provinces", Object.keys(provs).sort().map(function (p) { return [p, p]; })), b = h("button", { class: "ws-btn go", type: "button" });
    var ids = function () { return W.known(S.doc, S.sent, S.people, lang.value, prov.value); };
    var tell = function () { var k = ids().length; b.disabled = !k; b.textContent = k ? "Add " + plural(k, "person", "people") : "No one to add"; };
    lang.onchange = prov.onchange = tell; tell();
    b.onclick = function () { var a = ids(), at = Date.now(); change(function (d) { W.addAll(d, a, at); }, true); S.forced = null; S.limit = null; useList(S.list); S.view = "send"; draw(); };
    return h("section", { class: "ws-glass ws-card" }, [h("h3", { text: "Add people by saved language" }), h("div", { class: "ws-two ws-pair" }, Object.keys(provs).length > 1 ? [lang, prov] : [lang]), b,
      h("p", { class: "ws-fine", text: "Leaves out everyone skipped permanently or not on WhatsApp. You can check the list before sending." })]);
  }

  /* ---------- choose ---------- */
  /* Test mode: one contact id, or a list of them. Nobody else can be chosen or sent to. */
  function testers() { return [].concat(S.doc.test || []).filter(function (i) { return S.by[i]; }); }
  function current() {
    var t = testers(), pool = t.length ? t.map(function (i) { return S.by[i]; }) : S.people;
    if (S.forced && pool.indexOf(S.by[S.forced]) >= 0) return S.by[S.forced];
    var next = pool.filter(function (c) { return !st(c.id); })[0];
    /* In a test, people who already got a message come round again, so the test can be repeated. */
    return next || (t.length ? pool.filter(function (c) { return !/^(wait|hold|skip|never)$/.test(st(c.id)); })[0] : null) || null;
  }
  function label(id) {
    var s = st(id), p = S.doc.picks[id], l = p && W.LABEL[p.lang];
    if (W.blocked(S.doc, S.by[id])) return "Skipped permanently" + (s === "sent" ? ", already sent this time" : "");
    if (noWa(id)) return "Not on WhatsApp";
    return { "": "Not chosen", skip: "Skipped", wait: l + ", on the list", hold: l + ", needs translating", sent: l + ", sent", notsent: l + ", not sent", unsure: "Check in WhatsApp" }[s];
  }
  /* WhatsApp said this number has no account: found in this send, or remembered from an earlier one. */
  function noWa(id) { var s = st(id), r = ((S.sent || {}).results || {})[id]; return s === "nowa" || (s === "notsent" && !!r && r.why === "nowa"); }
  var PLUS_RETRY = true;                                     // temporary: one more try for Canadian numbers, written as +1...
  function again(ids, plus) {
    change(function (d) { ids.forEach(function (id) { W.retry(d, id, plus); }); }, true);
    if (ids.length === 1 && !st(ids[0])) open(ids[0]); else draw();
  }
  function againLine(c, sub) { return h("li", {}, [h("div", {}, [h("b", { text: name(c) }), h("p", { text: sub })]), h("button", { type: "button", text: "Try again", "aria-label": "Try again: " + name(c), onclick: function () { again([c.id]); } })]); }
  function chooseView() {
    var c = current(), box = h("div", { class: "ws-send", style: "grid-template-columns:minmax(0,1fr)" }), done = lastDone();
    if (S.doc.cast && !S.forced) box.appendChild(bulkCard());
    if (done) box.appendChild(done);
    if (!c) box.appendChild(h("section", { class: "ws-glass ws-card" }, [h("h2", { class: "ws-big", style: "font-size:34px", text: S.people.length ? "Everyone is chosen" : "No one on this list" }), S.people.length ? h("button", { class: "ws-btn go", type: "button", text: "Review and send", onclick: function () { S.view = "send"; draw(); } }) : null]));
    else box.appendChild(W.blocked(S.doc, c) ? blockedCard(c) : personCard(c));
    if (!S.doc.test) { box.appendChild(finder()); var gone = neverList(); if (gone) box.appendChild(gone); }
    return box;
  }
  /* The green tick for the last person, with a way back to them. */
  function lastDone() {
    S.hist = S.hist.filter(function (i) { return S.by[i] && (/^(wait|hold|skip)$/.test(st(i)) || W.blocked(S.doc, S.by[i])); });
    var id = S.hist[S.hist.length - 1]; if (!id || id === S.forced) return null;
    var p = S.doc.picks[id], never = W.blocked(S.doc, S.by[id]), skip = never || p.lang === "skip";
    return h("div", { class: "ws-glass ws-done" + (S.fresh ? " new" : ""), role: "status" }, [
      h("i", { class: skip ? "skip" : "", "aria-hidden": "true", text: skip ? "–" : "✓" }),
      h("p", {}, [h("b", { text: name(S.by[id]) }), never ? "Skipped permanently" : skip ? "Skipped" : W.LABEL[p.lang] + " added to send list"]),
      h("button", { class: "ws-btn sm", type: "button", text: never ? "Undo" : "Go back", "aria-label": (never ? "Undo: allow messages to " : "Go back to ") + name(S.by[id]), onclick: back })]);
  }
  function select(l) {
    card.lang = l; card.err.textContent = ""; S.again = "";
    W.LANGS.forEach(function (k) { card.tile[k].classList.toggle("on", k === l); card.tile[k].setAttribute("aria-pressed", String(k === l)); });
    card.add.disabled = !l;
    card.add.textContent = !l ? "Pick a message" : /^(wait|hold)$/.test(st(card.c.id)) ? "Update send list" : "Add to send list";
  }
  function who(c) {
    var sub = [c.city || c.province, c.rel === "Lead" ? "Lead" : "", CRM.fphone(c.phone)].filter(Boolean).join(" · ");
    return h("div", { class: "ws-who" }, [h("span", { class: "ws-av", "aria-hidden": "true", text: W.full(c) ? CRM.initials({ first: W.greet(c) || c.first, last: (c.last || "").replace(/[^\p{L}]/gu, "") }) : "#" }), h("div", {}, [h("h2", { text: name(c) }), h("p", { text: sub }),
      c.guess ? h("p", { class: "ws-note", text: "Saved without a country code. +91 (India) is a guess." }) : null,
      c.also ? h("p", { class: "ws-note", text: "Someone with this name is also on your Canada list." }) : null])]);
  }
  /* Someone skipped permanently, opened from the search or the list. */
  function blockedCard(c) {
    return h("section", { class: "ws-glass ws-card" }, [who(c),
      h("p", { class: "ws-fine", text: "Skipped permanently. This person is not asked about and gets no WhatsApp messages from here, now or later." + (c.abroad ? "" : " They are still in Clients.") }),
      h("div", { class: "ws-row" }, [h("button", { class: "ws-btn go", type: "button", text: "Allow messages again", onclick: function () { change(function (d) { W.allow(d, c); }, true); S.forced = c.id; draw(); } }),
        h("button", { class: "ws-btn", type: "button", text: "Next person", onclick: function () { S.forced = null; draw(); } })])]);
  }
  function neverList() {
    var all = S.people.filter(function (c) { return W.blocked(S.doc, c); }); if (!all.length) return null;
    return h("details", { class: "ws-glass ws-card ws-never", open: !!S.neverOpen, ontoggle: function (e) { S.neverOpen = e.target.open; } }, [h("summary", {}, ["Skipped permanently ", h("span", { class: "tn", text: n(all.length) })]),
      h("ul", { class: "ws-list" }, all.slice(0, 100).map(function (c) { return line(c, CRM.fphone(c.phone), "Open"); })),
      all.length > 100 ? h("p", { class: "ws-fine", text: "And " + n(all.length - 100) + " more. Use the search above to find someone." }) : null]);
  }
  function personCard(c) {
    var p = S.doc.picks[c.id], old = p && p.lang !== "skip" ? p : null, s = st(c.id), last = p ? null : S.doc.style[c.id];
    /* No choice yet: suggest what was used last time. Bro, Bhai and Bhaji carry over, one-off words are only shown. */
    var keep = last && !S.doc.cast && /^(bro|bhai|bhaji)$/i.test(last.extra) ? last.extra : "";
    var f = card = { c: c };
    f.name = h("input", { class: "ws-in", maxlength: "60", autocomplete: "off", value: old ? old.name || "" : last ? last.name : W.greet(c), oninput: preview });
    f.extra = h("input", { class: "ws-in", maxlength: "120", autocomplete: "off", placeholder: "Add in English", "aria-label": "Words to add, in English", value: old ? old.extra || "" : keep, oninput: fill });
    f.pa = h("input", { class: "ws-in", maxlength: "120", autocomplete: "off", oninput: preview }); f.hi = h("input", { class: "ws-in", maxlength: "120", autocomplete: "off", oninput: preview });
    f.tr = h("div", { class: "ws-two wide" }, [h("label", { class: "ws-f" }, ["In Punjabi", f.pa]), h("label", { class: "ws-f" }, ["In Hindi", f.hi])]);
    f.trNote = h("p", { class: "ws-fine wide", role: "status" }); f.err = h("p", { class: "ws-note", role: "alert" });
    f.chips = ["Bro", "Bhai", "Bhaji"].map(function (x) { return h("button", { class: "ws-chip", type: "button", text: x, onclick: function () { f.extra.value = W.tidy(f.extra.value) === x ? "" : x; fill(); } }); });
    f.txt = {}; f.tile = {};
    var langs = h("div", { class: "ws-langs" }, W.LANGS.map(function (l) {
      f.txt[l] = h("span");
      return f.tile[l] = h("button", { class: "ws-lang", type: "button", "data-l": l, onclick: function () { select(l); } }, [h("strong", {}, [W.LABEL[l], old && old.lang === l && s === "sent" ? h("small", { text: "Sent" }) : null, h("i", { "aria-hidden": "true", text: "✓" })]), f.txt[l]]);
    }));
    var el = h("section", { class: "ws-glass ws-card" }, [
      who(c),
      last ? h("p", { class: "ws-last" }, [h("b", { text: "Last time" }), W.LABEL[last.lang] + (last.name ? ", to \u201c" + last.name + "\u201d" : ", no name") + (last.extra ? ", with \u201c" + last.extra + "\u201d" : "") + " (" + last["for"] + ")"]) : null,
      h("div", { class: "ws-form" }, [h("label", { class: "ws-f" }, ["Name in the message", f.name]), h("div", { class: "ws-f", style: S.doc.cast ? "display:none" : "" }, ["Add after New Year", h("div", { class: "ws-chips" }, f.chips.concat([f.extra]))]), f.tr, f.trNote]),
      langs, f.err,
      h("div", { class: "ws-acts" + (S.doc.test ? "" : " three") }, [h("button", { class: "ws-btn", type: "button", text: "Skip", onclick: function () { choose("skip"); } }),
        S.doc.test ? null : h("button", { class: "ws-btn never", type: "button", text: "Skip permanently", onclick: never }),
        f.add = h("button", { class: "ws-btn go", type: "button", onclick: function () { choose(card.lang); } })])
    ]);
    select(old && s !== "sent" ? old.lang : last ? last.lang : null); fill(); return el;
  }
  function parts() { return { name: W.tidy(card.name.value, 60), extra: W.tidy(card.extra.value), pa: W.tidy(card.pa.value), hi: W.tidy(card.hi.value) }; }
  function preview() {
    if (!card) return;
    var x = parts(), plain = !x.extra || /^(bro|bhai|bhaji)$/i.test(x.extra);
    W.LANGS.forEach(function (l) { card.txt[l].textContent = W.render(W.message(S.doc, l), x.name, x.extra && (l === "en" ? x.extra : x[l] || "…")); });
    card.chips.forEach(function (b) { b.setAttribute("aria-pressed", String(b.textContent === x.extra)); });
    card.tr.hidden = plain;
    var miss = !plain && !(x.pa && x.hi);
    card.trNote.hidden = !miss;
    card.trNote.textContent = trFail && trFail === x.extra.toLowerCase() ? "No translation right now. Type it in the boxes above, or choose the language anyway. It is held until it is translated." : "Translating…";
  }
  /* Known words fill in at once. New ones go to Claude after a short pause in typing. */
  function fill() {
    if (!card) return;
    clearTimeout(trT);
    var x = W.tidy(card.extra.value);
    card.pa.value = (x && W.word(S.doc, x, "pa")) || ""; card.hi.value = (x && W.word(S.doc, x, "hi")) || "";
    preview();
    if (x && !(card.pa.value && card.hi.value)) trT = setTimeout(function () { translate(x); }, 700);
  }
  function translate(x) {
    var k = x.toLowerCase(); if (trBusy === k) return;
    trBusy = k; trFail = "";
    return lookup(x).then(function (r) {
      if (!r || !r.pa || !r.hi) throw new Error("empty");
      if (card && W.tidy(card.extra.value).toLowerCase() === k) { if (!card.pa.value) card.pa.value = r.pa; if (!card.hi.value) card.hi.value = r.hi; }
    }).catch(function () { trFail = k; }).then(function () { trBusy = ""; if (S.view === "send") draw(); else { preview(); meter(); } });
  }
  /* Claude inside Realtor OS when it is switched on (config.js), otherwise Claude through the Mac sender. */
  function lookup(x) {
    var f = (window.CD_CONFIG || {}).features || {};
    if (f.wishTranslate) return Store.invoke("translate-wish", { text: x }).then(function (r) { if (r && r.pa && r.hi) learn(x, r.pa, r.hi, true); return r; });
    if (macState() === "off" || !S.mac.live) return Promise.reject(new Error("off"));
    var texts = held().filter(function (t) { return t.toLowerCase() !== x.toLowerCase(); }); texts.unshift(x);
    return Store.putOsDoc("wishes-need", { v: 1, at: Date.now(), texts: texts.slice(0, 20) }).then(function () {
      var until = Date.now() + 45000;
      function look() {
        return Store.getOsDoc("wishes-words").then(function (w) {
          S.shared = S.doc.shared = (w && w.words) || {};
          var r = S.shared[x.toLowerCase()]; if (r) return r;
          if (Date.now() > until) throw new Error("slow");
          return new Promise(function (ok) { setTimeout(ok, 1500); }).then(look);
        });
      }
      return look();
    });
  }
  function held() { var seen = {}; return group().hold.map(function (c) { return S.doc.picks[c.id].extra; }).filter(function (x) { var k = x.toLowerCase(); if (seen[k]) return false; seen[k] = 1; return true; }); }
  function learn(x, pa, hi, onlyNew) {
    var k = x.toLowerCase();
    if (!x || (!pa && !hi) || (W.word(S.doc, x, "pa") === pa && W.word(S.doc, x, "hi") === hi)) return;
    change(function (d) { var w = Object.assign({}, d.words[k]); if (pa && !(onlyNew && w.pa)) w.pa = pa; if (hi && !(onlyNew && w.hi)) w.hi = hi; d.words[k] = w; });
  }
  function inRun(id) { return (running() || waitingForMac()) && S.ask && !!(S.ask.items || []).filter(function (i) { return i.id === id && st(id) === "wait"; }).length; }
  function choose(l) {
    if (!card || !l) return;
    var c = card.c, id = c.id, x = parts(), s = st(id);
    if (inRun(id)) { card.err.textContent = "This message is being sent now. Press Stop first to change it."; return; }
    if (l !== "skip" && (s === "sent" || s === "unsure") && !S.doc.test && S.again !== id) { S.again = id; card.err.textContent = s === "sent" ? name(c) + " already got a message. Press the button again to send another." : "This one may have been sent. Check WhatsApp, then press the button again to send it."; return; }
    S.again = "";
    if (l !== "skip") learn(x.extra, x.pa, x.hi);
    var pick = l === "skip" ? { lang: "skip", at: Date.now() } : { lang: l, at: Date.now() };
    if (l !== "skip" && x.name) pick.name = x.name;
    if (l !== "skip" && x.extra) pick.extra = x.extra;
    if (S.doc.test) pick.test = true;
    change(function (d) { d.picks[id] = pick; });
    done(id);
  }
  function done(id) {
    S.hist = S.hist.filter(function (i) { return i !== id; }).concat([id]); S.forced = null; S.q = "";
    S.fresh = true; draw(); S.fresh = false;
    if (window.scrollY > 260 && app.scrollIntoView) els.seg.scrollIntoView({ block: "start" });
  }
  /* Realtors and people he does not want to reach: out of this send and every later one. */
  function never() {
    if (!card || S.doc.test) return;
    var c = card.c, sent = st(c.id) === "sent";
    if (inRun(c.id)) { card.err.textContent = "This message is being sent now. Press Stop first to change it."; return; }
    S.again = ""; change(function (d) { W.block(d, c, sent); }, true); done(c.id);
  }
  function back() { var id = S.hist.pop(), c = S.by[id]; if (id) { if (W.blocked(S.doc, c)) change(function (d) { W.allow(d, c); }, true); S.forced = id; S.q = ""; draw(); } }
  function open(id) { S.forced = id; S.view = "choose"; S.q = ""; S.again = ""; draw(); window.scrollTo(0, 0); }
  function finder() {
    var list = h("ul", { class: "ws-list" });
    function show() {
      var q = S.q.trim().toLowerCase(), d = q.replace(/\D/g, ""); list.textContent = "";
      if (q) S.people.filter(function (c) { return name(c).toLowerCase().indexOf(q) >= 0 || (d.length > 2 && W.digits(c.phone).indexOf(d) >= 0); }).slice(0, 25).forEach(function (c) { list.appendChild(line(c, label(c.id), "Open")); });
      if (q && !list.children.length) list.appendChild(h("li", {}, [h("p", { text: "No one found." })]));
    }
    var i = h("input", { class: "ws-in", type: "search", placeholder: "Find someone", "aria-label": "Find someone by name or number", value: S.q, oninput: function () { S.q = i.value; show(); } });
    show(); return h("section", { class: "ws-glass ws-card" }, [i, list]);
  }
  function line(c, sub, act) { return h("li", {}, [h("div", {}, [h("b", { text: name(c) }), h("p", { text: sub })]), h("button", { type: "button", text: act, "aria-label": act + " " + name(c), onclick: function () { open(c.id); } })]); }

  /* ---------- the timer: seconds from one contact to the next, measured on the Mac ---------- */
  function secs(ms) { var s = Math.max(0, ms) / 1000; return s < 60 ? s.toFixed(1) + " s" : Math.floor(s / 60) + " min " + Math.floor(s % 60) + " s"; }
  function ticker(since) {
    var t = h("span", { class: "ws-tick tn", "aria-hidden": "true" });
    (function go() { t.textContent = secs(Date.now() - since); setTimeout(function () { if (t.isConnected) go(); }, 100); })();
    return t;
  }
  function gone(run) { return ((run && run.times) || []).filter(function (x) { return x.why === "nowa"; }).length; }
  function timesCard(run, live) {
    var list = (run && run.times) || []; if (!list.length) return null;
    var sum = list.reduce(function (a, x) { return a + x.ms; }, 0);
    return h("section", { class: "ws-glass ws-card" }, [h("div", { class: "ws-h" }, [h("h3", { text: "Time per contact" }), h("span", { class: "tn", text: (live ? "So far " : "Total ") + secs(sum) })]),
      h("ul", { class: "ws-list ws-times" }, list.slice(-60).reverse().map(function (x) { return h("li", {}, [h("b", { text: S.by[x.id] ? name(S.by[x.id]) : "Contact" }), h("span", { class: "tn", text: (x.s === "sent" ? "" : x.why === "nowa" ? "Not on WhatsApp · " : "Not sent · ") + secs(x.ms) })]); }))]);
  }

  /* ---------- send ---------- */
  function sendView() {
    var g = group(), ready = g.wait.length, count = Math.min(Math.max(+(S.limit == null ? ready : S.limit) || 1, 1), W.MAX_RUN, ready), ms = macState(), run = S.mac && S.mac.run, kids = [];
    if (run && S.doc.cast && !running() && (run.end || 0) < S.doc.cast.at) run = null;      // the last run was for an earlier message
    if (running()) {
      kids = [h("p", { class: "ws-big tn" }, [n(run.sent), h("small", { text: "of " + n(run.goal) + " sent" })]), h("div", { class: "ws-meter" }, [h("i", { style: "width:" + run.sent * 100 / Math.max(run.goal, 1) + "%" })]),
        h("div", { class: "ws-nowrow" }, [h("p", { role: "status", text: S.ask && S.ask.stop ? "Stopping." : run.now ? "Sending to " + run.now + "…" : run.note || "" }), run.now && run.since ? ticker(run.since) : null]),
        gone(run) ? h("p", { class: "ws-fine", text: plural(gone(run), "person is", "people are") + " not on WhatsApp. They are on a list below and the Mac moved on." }) : null,
        h("p", { class: "ws-fine", text: "You can put your phone away. The Mac keeps going, as long as it stays unlocked and nobody uses it." }),
        h("button", { class: "ws-btn stop", type: "button", text: "Stop", disabled: !!(S.ask && S.ask.stop), onclick: stop })];
    } else if (waitingForMac()) {
      kids = [h("p", { class: "ws-big", style: "font-size:34px", text: "Handing it to your Mac…" }), h("p", { class: "ws-fine", text: "This usually takes a few seconds." }), h("button", { class: "ws-btn stop", type: "button", text: "Cancel", onclick: stop })];
    } else {
      kids.push(h("p", { class: "ws-big tn" }, [n(ready), h("small", { text: ready === 1 ? "message ready" : "messages ready" })]));
      if (run && run.note && Date.now() - (run.end || 0) < 86400000) kids.push(h("p", { class: "ws-fine", role: "status", text: "Last time: " + run.sent + " sent. " + run.note }));
      if (ms !== "ready") kids.push(h("p", { class: "ws-note", text: { off: "The Mac sender is off. On your Mac, open Start WhatsApp Sender, then come back here.", locked: "Your Mac is locked. Unlock it to send.", nopermission: "Your Mac needs permission first: System Settings › Privacy & Security › Accessibility." }[ms] }));
      if (ms !== "off" && !linked()) kids.push(linkForm());
      else if (ready && S.confirm) {
        kids.push(h("p", { class: "ws-fine", text: "Send " + plural(count, "real WhatsApp message", "real WhatsApp messages") + " from your number now? The first is to " + name(g.wait[0]) + "." }));
        if (S.doc.cast && S.doc.cast.promo) kids.push(h("p", { class: "ws-fine", text: "This is a promotion. Canadian law (CASL) needs each person to have agreed to get these from you, or a recent business relationship. Take off anyone who does not fit." }));
        kids.push(h("div", { class: "ws-row" }, [h("button", { class: "ws-btn go", type: "button", text: S.busy ? "Starting…" : "Yes, send now", disabled: S.busy || ms !== "ready", onclick: function () { start(count); } }), h("button", { class: "ws-btn", type: "button", text: "Not yet", onclick: function () { S.confirm = false; view(); } })]));
      } else if (ready) {
        var btn = h("button", { class: "ws-btn go", type: "button", text: "Send " + plural(count, "message", "messages"), disabled: ms !== "ready", onclick: function () { S.confirm = true; S.err = ""; view(); } });
        var time = h("p", { class: "ws-fine" }), num = h("input", { class: "ws-in ws-num tn", type: "number", inputmode: "numeric", min: "1", max: String(W.MAX_RUN), value: String(S.limit == null ? ready : S.limit), "aria-label": "How many to send this time", oninput: function () { S.limit = num.value; tell(); } });
        var tell = function () { var k = Math.min(Math.max(+(S.limit == null ? ready : S.limit) || 1, 1), W.MAX_RUN, ready), m = W.minutes(k); btn.textContent = "Send " + plural(k, "message", "messages"); time.textContent = "Takes " + (m < 1 ? "under a minute" : m < 90 ? "about " + m + " minutes" : "about " + (m / 60).toFixed(1) + " hours") + ". They go out one after another."; };
        tell(); kids.push(h("div", { class: "ws-row" }, [num, btn]), time);
        if (S.doc.cast) kids.push(h("button", { class: "ws-btn sm", type: "button", text: "Take everyone off this list", onclick: function () { var ids = g.wait.map(function (c) { return c.id; }); change(function (d) { ids.forEach(function (id) { delete d.picks[id]; }); }, true); S.limit = null; useList(S.list); draw(); } }));
      } else kids.push(h("button", { class: "ws-btn", type: "button", text: "Choose people", onclick: function () { S.view = "choose"; draw(); } }));
      if (g.hold.length) kids.push(h("p", { class: "ws-fine", text: plural(g.hold.length, "message is", "messages are") + " held until the added words are translated." }), h("button", { class: "ws-btn sm", type: "button", text: "Translate now", onclick: function (e) { e.target.disabled = true; e.target.textContent = "Translating…"; var x = S.doc.picks[g.hold[0].id].extra; trFail = ""; Promise.resolve(translate(x)).then(function () { S.err = trFail ? "No translation yet for \"" + x + "\". Open the person and type it, or try again later." : ""; draw(); }); } }));
    }
    if (S.err) kids.push(h("p", { class: "ws-note", role: "alert", text: S.err }));
    var box = h("div", { class: "ws-send" }, [h("section", { class: "ws-glass ws-card" }, kids)]), side = h("div", { class: "ws-send", style: "grid-template-columns:minmax(0,1fr)" });
    var times = run && (running() || Date.now() - (run.end || 0) < 86400000) && !waitingForMac() ? timesCard(run, running()) : null;
    if (times) side.appendChild(times);
    var off = S.people.filter(function (c) { return noWa(c.id); }), miss = g.notsent.filter(function (c) { return !noWa(c.id); });
    if (g.unsure.length || miss.length) side.appendChild(h("section", { class: "ws-glass ws-card" }, [h("div", { class: "ws-h" }, [h("h3", { text: "Not sent" }), h("span", { class: "tn", text: n(g.unsure.length + miss.length) })]),
      h("ul", { class: "ws-list" }, g.unsure.map(function (c) { return line(c, "May have been sent. Check in WhatsApp.", "Open"); }).concat(miss.map(function (c) { return againLine(c, "The chat did not open. " + CRM.fphone(c.phone)); }))),
      miss.length > 1 ? h("button", { class: "ws-btn sm", type: "button", text: "Put all " + n(miss.length) + " back on the list", onclick: function () { again(miss.map(function (c) { return c.id; })); } }) : null]));
    var tried = off.filter(function (c) { var p = S.doc.picks[c.id]; return p && p.plus; }), fresh = PLUS_RETRY && S.list === "ca" && !S.doc.test && !running() ? off.filter(function (c) { var p = S.doc.picks[c.id]; return p && p.lang !== "skip" && !p.plus && W.canadian(c.phone); }) : [];
    if (off.length) side.appendChild(h("details", { class: "ws-glass ws-card ws-never", open: S.offOpen !== false, ontoggle: function (e) { S.offOpen = e.target.open; } }, [h("summary", {}, ["Not on WhatsApp ", h("span", { class: "tn", text: n(off.length) })]),
      h("p", { class: "ws-fine", text: "Left out of later sends too." + (S.list === "abroad" ? "" : " They are still in Clients, so you can call, text or email them.") }),
      tried.length ? h("p", { class: "ws-fine", text: n(tried.length) + " tried again with +1 and still not found." }) : null,
      fresh.length ? h("button", { class: "ws-btn sm", type: "button", text: "Try " + (fresh.length === 1 ? "1 person" : "all " + n(fresh.length)) + " again with +1", onclick: function () { again(fresh.map(function (c) { return c.id; }), true); } }) : null,
      h("ul", { class: "ws-list" }, off.map(function (c) { return againLine(c, CRM.fphone(c.phone)); }))]));
    var up = g.wait.concat(g.hold);
    if (up.length) side.appendChild(h("section", { class: "ws-glass ws-card" }, [h("div", { class: "ws-h" }, [h("h3", { text: "Up next" }), h("span", { class: "tn", text: n(up.length) })]), h("ul", { class: "ws-list" }, up.slice(0, 100).map(function (c) {
      var p = S.doc.picks[c.id], w = W.word(S.doc, p.extra, p.lang); return line(c, W.LABEL[p.lang] + " · " + (w === null ? "needs translating: " + p.extra : W.render(W.message(S.doc, p.lang), p.name || "", w).split("\n")[0]), "Change");
    })), up.length > 100 ? h("p", { class: "ws-fine", text: "And " + n(up.length - 100) + " more." }) : null]));
    if (side.children.length) box.appendChild(side); else box.style.gridTemplateColumns = "minmax(0,1fr)";
    return box;
  }
  function start(count) {
    if (S.busy) return; S.busy = true; S.err = ""; view();
    flush().then(function (ok) {
      if (!ok) throw new Error("save");
      return Promise.all([Store.getOsDoc("wishes-mac"), Store.getOsDoc("wishes-sent"), Store.getOsDoc("wishes")]);
    }).then(function (r) {
      if (r[2]) take(r[2]);                                  // someone may have been skipped on another device a moment ago
      S.mac = r[0]; S.sent = r[1] || {}; rev = S.mac && S.mac.rev;
      if (macState() !== "ready") throw new Error("mac");
      if (running()) throw new Error("run");
      if (!linked()) throw new Error("link");
      var items = group().wait.slice(0, count).map(function (c) { return W.item(S.doc, c); });
      if (!items.length) throw new Error("none");
      var ask = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), at: Date.now(), test: S.doc.test || null, stop: false, items: items };
      ask.pack = JSON.stringify({ id: ask.id, at: ask.at, test: ask.test, items: items });
      return sign(ask.pack).then(function (sig) { ask.sig = sig; return Store.putOsDoc("wishes-ask", ask); }).then(function () { S.ask = ask; });
    }).catch(function (e) { S.err = { mac: "The Mac is not ready, so nothing was sent.", link: "This device is not linked to your Mac, so nothing was sent.", run: "The Mac is already sending.", none: "Nothing is ready to send." }[e.message] || "Could not reach the server, so nothing was sent. Try again."; })
      .then(function () { S.busy = false; S.confirm = false; draw(); setTimeout(function () { if (waitingForMac()) return; if (S.view === "send") draw(); }, 121000); });
  }
  function stop() {
    Store.getOsDoc("wishes-ask").then(function (a) { if (!a) return; a.stop = true; return Store.putOsDoc("wishes-ask", a).then(function () { S.ask = a; }); })
      .catch(function () { S.err = "Could not reach the server. You can also stop it on the Mac."; }).then(function () { if (S.view === "send") draw(); });
  }

  /* ---------- messages ---------- */
  function castWords() {
    var b = boxes(S.doc.cast.messages), note = h("p", { class: "ws-fine", role: "status", text: "The name goes in front. Changes count for messages not sent yet." }), sure = false;
    var end = h("button", { class: "ws-btn", type: "button", text: "Finish this broadcast", onclick: function () {
      if (busy()) { note.textContent = "The Mac is still sending. Wait until it is done."; return; }
      if (!sure) { sure = true; var w = S.all.filter(function (c) { return /^(wait|hold)$/.test(st(c.id)); }).length; end.textContent = "Yes, finish it"; note.textContent = (w ? plural(w, "message is", "messages are") + " still waiting and will not be sent. " : "") + "Languages and both do-not-send lists are kept."; return; }
      var at = Date.now(), sent = clone(S.sent); remember(); change(function (d) { W.close(d, sent, at); }, true); S.hist = []; S.view = "choose"; draw(); window.scrollTo(0, 0);
    } });
    return h("section", { class: "ws-glass ws-card" }, [b.el, h("div", { class: "ws-row" }, [h("button", { class: "ws-btn go", type: "button", text: "Save messages", onclick: function () {
      var r = checked(b.t, S.doc.cast.promo); if (r.bad) { note.textContent = r.bad; return; }
      change(function (d) { if (d.cast) d.cast.messages = r.m; }, true); flush().then(function (ok) { note.textContent = ok ? "Saved." : "Not saved yet. Trying again."; });
    } }), end]), note]);
  }
  function wordsView() {
    if (S.doc.cast) return castWords();
    var t = {}, note = h("p", { class: "ws-fine", role: "status", text: "The name goes in front, and added words go before the first exclamation mark." });
    return h("section", { class: "ws-glass ws-card" }, [h("div", { class: "ws-msgs" }, W.LANGS.map(function (l) { t[l] = h("textarea", { class: "ws-in", value: W.message(S.doc, l) }); return h("label", { class: "ws-f" }, [W.LABEL[l], t[l]]); })),
      h("div", { class: "ws-row" }, [h("button", { class: "ws-btn", type: "button", text: "Save messages", onclick: function () {
        var m = {}, bad = W.LANGS.filter(function (l) { m[l] = t[l].value.trim(); return !m[l]; });
        if (bad.length) { note.textContent = W.LABEL[bad[0]] + " is empty."; return; }
        change(function (d) { d.messages = m; }, true); flush().then(function (ok) { note.textContent = ok ? "Saved." : "Not saved yet. Trying again."; });
      } })]), note]);
  }

  /* ---------- start ---------- */
  function load() {
    S.status = "load"; draw();
    Promise.all([Store.loadAll(), Store.getOsDoc("wishes"), Store.getOsDoc("wishes-mac"), Store.getOsDoc("wishes-sent"), Store.getOsDoc("wishes-ask"), Store.getOsDoc("wishes-words"), Store.getOsDoc("wishes-abroad")]).then(function (r) {
      S.all = W.people(r[0].contacts); S.all = S.all.concat(W.abroad(r[6] && r[6].people, r[0].contacts)); S.by = {}; S.all.forEach(function (c) { S.by[c.id] = c; });
      S.shared = (r[5] && r[5].words) || {}; take(r[1]); S.mac = r[2]; S.sent = r[3] || {}; S.ask = r[4]; rev = S.mac && S.mac.rev; S.status = "ok";
      /* Test-only people (not in the CRM) live in the wishes row and go away when test mode ends. */
      if (S.doc.test) (S.doc.guests || []).forEach(function (g) { if (!S.by[g.id] && W.canadian(g.phone)) { g.guest = true; S.all.push(g); S.by[g.id] = g; } });
      useList(S.list); remember();
      if (running()) S.view = "send";
      draw(); setTimeout(poll, 3000);
      Store.subscribeOsDoc("wishes", function (d) { if (saving) return; take(d); meter(); if (S.view === "send") view(); });
      return checkLink().then(function () { if (S.view === "send") view(); });
    }).catch(function () { S.status = "off"; draw(); });
  }
  function toLogin() { try { window.location.replace("index.html?login"); } catch (e) {} }
  document.addEventListener("visibilitychange", function () { if (document.hidden) flush(); });
  window.addEventListener("pagehide", function () { flush(); });
  document.addEventListener("keydown", function (e) {
    if (S.view !== "choose" || !card || e.metaKey || e.ctrlKey || e.altKey || e.repeat || /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(e.target.tagName)) return;
    var l = { 1: "en", 2: "pa", 3: "hi", s: "skip", enter: "add" }[e.key.toLowerCase()]; if (l === "add") choose(card.lang); else if (l === "skip") choose(l); else if (l) select(l);
  });

  shell(); draw();
  if (!Store || !Store.configured()) { toLogin(); return; }
  Store.getSession().then(function (sess) { if (!sess) { toLogin(); return; } load(); });
  Store.onAuth(function (ev, sess) { if (ev === "SIGNED_OUT" || (!sess && ev !== "INITIAL_SESSION")) setTimeout(toLogin, 0); });
})();

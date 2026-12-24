/* Contact rules shared by Home. These are the same rules the Clients page uses (app.js): who is due, in what order,
   what a "Talked / Messaged / No answer" tap saves, and which pipeline column a person sits in.
   Pure functions: no page access, nothing is saved here. */
window.CRM = (function () {
  "use strict";
  var TEMPS = ["hot", "warm", "cold", "stale"];
  var RHYTHM = { hot: 2, warm: 7, cold: 30, stale: 90 };
  var OFFBOARD = ["Past client", "Dead"];
  var STAGES = {
    buyer: ["Cold", "Engaged", "Searching", "Under contract", "Closed"],
    seller: ["Cold", "Engaged", "CMA", "Listed", "Under contract", "Closed"]
  };
  var LEGACY = { buyer: { "Contacted": "Engaged", "Meeting set": "Engaged", "Active": "Searching" }, seller: { "Contacted": "Cold", "Meeting set": "Engaged", "Consult set": "Engaged", "Searching": "Engaged", "Active": "Listed" } };

  function pad(n) { return String(n).padStart(2, "0"); }
  function iso(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function today() { return iso(new Date()); }
  function addDays(s, n) { var p = s.split("-").map(Number); return iso(new Date(p[0], p[1] - 1, p[2] + n)); }
  function diff(a, b) { var x = a.split("-").map(Number), y = b.split("-").map(Number); return Math.round((Date.UTC(y[0], y[1] - 1, y[2]) - Date.UTC(x[0], x[1] - 1, x[2])) / 86400000); }

  function fphone(p) { var m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(p || ""); return m ? "(" + m[1] + ") " + m[2] + "-" + m[3] : (p || ""); }
  function nm(c) { return ((c.first || "") + " " + (c.last || "")).trim() || c.email || fphone(c.phone) || "No name"; }
  function initials(c) { var a = ((c.first || "").trim().charAt(0) + (c.last || "").trim().charAt(0)).toUpperCase(); return a || String(c.email || "?").charAt(0).toUpperCase(); }
  function tone(c) { var k = String(c.id || nm(c)), h = 0, i; for (i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) >>> 0; return h % 4; }

  function pipeOf(c) { return c.kind === "seller" ? "seller" : (c.kind === "buyer" || c.kind === "investor") ? "buyer" : ""; }
  /* The pipeline column a person sits in, or "" when they are not on a board. */
  function colOf(c) {
    var p = pipeOf(c); if (!p) return "";
    var st = c.stage || "New";
    if (st === "Nurture" || OFFBOARD.indexOf(st) >= 0) return "";
    if (st === "New") return "Cold";
    if (STAGES[p].indexOf(st) >= 0) return st;
    return LEGACY[p][st] || "Cold";
  }
  /* Sellers read Pending and Sold; what is saved stays Under contract and Closed, so counts and goals keep working. */
  /* One client can hold several deals, buying and selling, at the same time. The first lives on the contact itself (kind, stage,
     buy, deal, listing, offers). Any others are in c.more, each with those same fields. sides() lists them all as contact-like
     records; an extra one has the id "contact~deal". */
  function sideOf(c, m) { return Object.assign({}, c, { kind: m.kind || "", stage: m.stage || "Cold", buy: m.buy || null, deal: m.deal || null, listing: m.listing || null, offers: m.offers || null, id: c.id + "~" + m.id, cid: c.id, did: m.id }); }
  function sides(c) { return c.cid || c.stage === "Dead" ? [c] : [c].concat((c.more || []).map(function (m) { return sideOf(c, m); })); }
  function live(c) { var col = colOf(c); return !!col && col !== "Closed"; }
  function kindLabel(c) { var ks = []; sides(c).forEach(function (s) { var k = s.kind && s.kind[0].toUpperCase() + s.kind.slice(1); if (k && ks.indexOf(k) < 0) ks.push(k); }); return ks.join(" + ") || "No type"; }
  function stageLabel(c) { c = colOf(c) ? c : sides(c).filter(live)[0] || c; var s = (c.stage === "New" || !c.stage) ? "New" : (colOf(c) || c.stage); return pipeOf(c) === "seller" && { "Under contract": "Pending", "Closed": "Sold" }[s] || s; }
  /* Fields to save when a contact's Type changes, so the board and the stage stay in step. Mirrors kindFields() in app.js. */
  function kindFields(c, k) {
    var f = { kind: k }, p = k === "seller" ? "seller" : (k ? "buyer" : ""), st = c.stage || "New";
    if (p) { if (STAGES[p].indexOf(st) < 0 && st !== "New" && OFFBOARD.indexOf(st) < 0) f.stage = LEGACY[p][st] || "Cold"; }
    else if (["Cold", "Engaged", "Searching", "Consult set", "CMA", "Listed", "Contacted", "Meeting set", "Active"].indexOf(st) >= 0) f.stage = "Nurture";
    return f;
  }

  function rhythm(c) { if (sides(c).some(live)) return RHYTHM[c.temp] || 30; if (c.stage === "Past client") return 90; if (c.stage === "Closed") return 14; return RHYTHM[c.temp] || 30; }
  function rank(c) { return (c.stage === "New" ? 0 : 1) * 10 + Math.max(TEMPS.indexOf(c.temp), 0); }
  function byPriority(a, b) { return rank(a) - rank(b) || (a.next || "").localeCompare(b.next || ""); }

  /* Everyone whose follow-up date is today or earlier, most important first. Same list and order as Clients > Due today. */
  function dueList(contacts, td) {
    return (contacts || []).filter(function (c) { return c.stage !== "Dead" && c.next && c.next <= td; }).sort(byPriority);
  }
  function dueText(c, td) {
    if (!c.next) return "No date";
    var d = diff(c.next, td);
    return d > 0 ? d + (d === 1 ? " day overdue" : " days overdue") : "Due today";
  }
  /* What a tap on Talked / Messaged / No answer saves. Mirrors touch() in app.js. */
  function touchFields(c, kind, td) {
    var label = { talked: "Talked", messaged: "Sent a message", noanswer: "No answer" }[kind];
    if (!label) return null;
    var days = kind === "noanswer" ? 3 : rhythm(c), nx = addDays(td, days);
    var f = { lastTouch: td, next: nx, log: [{ d: td, t: label }].concat(c.log || []).slice(0, 60) };
    if (c.stage === "New" && kind !== "noanswer") f.stage = pipeOf(c) ? "Cold" : "Nurture";
    return f;
  }
  /* The same fields as they were, so a tap can be undone. */
  function undoFields(c, f) { var p = {}; Object.keys(f).forEach(function (k) { p[k] = c[k] === undefined ? null : c[k]; }); return p; }
  function laterFields(td) { return { next: addDays(td, 7) }; }

  /* How many people sit in each pipeline column (buyers and sellers together). */
  function deals(contacts) {
    var out = { under: 0, listed: 0, consult: 0, searching: 0 };
    (contacts || []).forEach(function (c) {
      if (c.stage === "Dead") return;
      sides(c).forEach(function (x) { var col = colOf(x);
      if (col === "Under contract") out.under++;
      else if (col === "Listed") out.listed++;
      else if (col === "CMA") out.consult++;
      else if (col === "Searching") out.searching++; });
    });
    return out;
  }
  function telUrl(c) { return c.phone ? "tel:" + c.phone : ""; }
  function smsUrl(c) { return c.phone ? "sms:" + c.phone : ""; }
  function waUrl(c) { var d = String(c.phone || "").replace(/\D/g, ""); return d ? "https://wa.me/" + d : ""; }

  return {
    iso: iso, today: today, addDays: addDays, diff: diff, nm: nm, fphone: fphone, initials: initials, tone: tone,
    pipeOf: pipeOf, colOf: colOf, sides: sides, kindLabel: kindLabel, stageLabel: stageLabel, kindFields: kindFields, byPriority: byPriority, rhythm: rhythm,
    dueList: dueList, dueText: dueText, touchFields: touchFields, undoFields: undoFields, laterFields: laterFields,
    deals: deals, telUrl: telUrl, smsUrl: smsUrl, waUrl: waUrl
  };
})();

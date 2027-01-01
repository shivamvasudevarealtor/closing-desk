(function () {
  "use strict";
  /* Two boards. Which board a contact is on comes from its Type: buyer or investor = Buyers, seller = Sellers.
     Stages that are not on a board: New (fresh lead), Nurture (long-term), Past client, Dead. */
  var PIPES = {
    buyer: { label: "Buyers", noun: "buyers", stages: ["Cold", "Engaged", "Searching", "Under contract", "Closed"], hints: ["Not talking yet", "Talking, needs known", "Pre-approved, touring", "Offer accepted", "Deal done"] },
    seller: { label: "Sellers", noun: "sellers", stages: ["Cold", "Engaged", "CMA", "Listed", "Under contract", "Closed"], hints: ["Might sell one day", "Talking about selling", "Pricing the home", "On the market", "Offer accepted", "Deal done"], names: { "Under contract": "Pending", "Closed": "Sold" } }
  };
  /* Sellers read Pending and Sold; what is saved stays Under contract and Closed, so counts, goals and old contacts keep working. */
  var STORED = { "Pending": "Under contract", "Sold": "Closed" };
  function stName(p, s) { return (PIPES[p] && PIPES[p].names || {})[s] || s; }
  var OFFBOARD = ["Past client", "Dead"];
  var LEGACY = { buyer: { "Contacted": "Engaged", "Meeting set": "Engaged", "Active": "Searching" }, seller: { "Contacted": "Cold", "Meeting set": "Engaged", "Consult set": "Engaged", "Searching": "Engaged", "Active": "Listed" } };
  var ALL_STAGES = ["New", "Cold", "Engaged", "Searching", "CMA", "Listed", "Under contract", "Pending", "Closed", "Sold", "Past client", "Nurture", "Dead"];
  var TEMPS = ["hot", "warm", "cold", "stale"];
  var RHYTHM = { hot: 2, warm: 7, cold: 14, stale: 90 };
  var RHYTHM_LABEL = { hot: "every 2 days", warm: "every week", cold: "every 2 weeks", stale: "every 3 months" };
  var KINDS = ["buyer", "seller", "investor"];
  var PROVS = ["Alberta", "British Columbia", "Saskatchewan", "Manitoba", "Ontario", "Quebec", "New Brunswick", "Nova Scotia / PEI", "Newfoundland and Labrador", "Yukon / NWT / Nunavut", "Unknown"];
  var PROV_TAG = { "Alberta": "ab", "British Columbia": "bc", "Saskatchewan": "sk", "Manitoba": "mb", "Ontario": "on", "Quebec": "qc", "New Brunswick": "nb", "Nova Scotia / PEI": "ns-pe", "Newfoundland and Labrador": "nl", "Yukon / NWT / Nunavut": "north", "Unknown": "unknown" };
  var SOURCES = ["Meta Ads", "Facebook Marketplace", "Open house", "Instagram", "Referral", "Friend or family", "SOI", "Phone contacts", "Door knock", "Flyer", "Other"];
  var BTYPES = ["Detached", "Townhome", "Duplex", "Condo", "Acreage", "Pre-con", "Investment"];
  var BTIMES = ["Now", "1-3 months", "3-6 months", "6-12 months", "12+ months"];
  var BPRE = ["Not started", "In progress", "Approved"];
  var FAMRELS = ["Spouse", "Partner", "Son", "Daughter", "Parent", "Sibling", "Uncle", "Aunt", "Grandparent", "Friend", "Family", "Other"];
  var TABS = ["today", "pipeline", "lists", "email", "more"];
  var TITLES = { today: "Clients", pipeline: "Pipeline", lists: "Clients", email: "Email", more: "Settings" };

  var APP_VERSION = "2.25.0";
  var DEFAULT_SETTINGS = { listingsGoal: 6, buyersGoal: 18, dailyCap: 15, goalYear: 2027, deals: [], spend: [] };
  var Store = window.CDStore;
  var S = {
    contacts: new Map(),
    settings: Object.assign({}, DEFAULT_SETTINGS),
    user: null, offline: false, live: false, lastLoad: 0, pend: {}, setup: false,
    pendingRestore: null, restoring: null, restoreError: "",
    tab: "today", sheetId: null, loaded: false, connectNote: false,
    f: { q: "", prov: "", temp: "", stage: "", kind: "", source: "", tag: "", email: false, phone: false, consent: "", group: "", limit: 60 },
    selecting: false, selected: new Set(), showAllDue: false, showF: false,
    pipeMore: {}, pipe: "buyer"
  };
  try { if (localStorage.getItem("cd.pipe") === "seller") S.pipe = "seller"; } catch (e) {}
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };

  /* ---------- dates ---------- */
  function iso(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function today() { return iso(new Date()); }
  function addDays(s, n) { var p = s.split("-").map(Number); return iso(new Date(p[0], p[1] - 1, p[2] + n)); }
  function diff(a, b) { var x = a.split("-").map(Number), y = b.split("-").map(Number); return Math.round((Date.UTC(y[0], y[1] - 1, y[2]) - Date.UTC(x[0], x[1] - 1, x[2])) / 86400000); }
  function fdate(s) { if (!s) return "none"; var p = s.split("-").map(Number); var d = new Date(p[0], p[1] - 1, p[2]); var o = { month: "short", day: "numeric" }; if (p[0] !== new Date().getFullYear()) o.year = "numeric"; return d.toLocaleDateString("en-CA", o); }

  /* ---------- contact helpers ---------- */
  function initials(c) { var a = ((c.first || "").trim().charAt(0) + (c.last || "").trim().charAt(0)).toUpperCase(); return a || String(c.email || "?").charAt(0).toUpperCase(); }
  function avatar(c) { var k = String(c.id || nm(c)), h = 0, i; for (i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) >>> 0; return '<span class="av av' + (h % 4) + '" aria-hidden="true">' + esc(initials(c)) + "</span>"; }
  function nm(c) { return ((c.first || "") + " " + (c.last || "")).trim() || c.email || fphone(c.phone) || "No name"; }
  function fphone(p) { var m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(p || ""); return m ? "(" + m[1] + ") " + m[2] + "-" + m[3] : (p || ""); }
  function normPhone(v) { var d = String(v || "").replace(/\D/g, ""); if (d.length === 10) return "+1" + d; if (d.length === 11 && d[0] === "1") return "+" + d; return String(v || "").trim(); }
  var WA_TEMPLATES = [
    { id: "flyer-warm", name: "Flyer follow-up (warm)", body: "Hi {name}, it's Shivam Vasudeva with The Modern Real Estate Group at Real Broker. You may remember my flyer about buyers looking in {community}. I'm sorry I'm only following up now. I'm working with new buyers looking in the area, and I'd love to hear whether you've ever thought about what's next for your home. No pressure at all. If you'd rather I didn't message, just tell me and I won't." },
    { id: "flyer-short", name: "Flyer follow-up (short)", body: "Hi {name}, Shivam Vasudeva here (Real Broker, Calgary). Following up on my flyer: I'm now working with buyers looking in {community}. If selling is ever on your mind, I'd be glad to walk you through what that could look like. Just tell me if you'd rather not hear from me." },
    { id: "anniversary", name: "Home anniversary", body: "Hi {name}, it's Shivam. I was thinking of you today. It's been {yearsWord} since we closed your home deal. I hope the home has been good to you. If you're ever curious what's happening in your neighbourhood, I'm happy to share, no strings attached." },
    { id: "birthday", name: "Birthday", body: "Hi {name}, it's Shivam. Wishing you a very happy birthday! I hope today is full of good people and good food." },
    { id: "listing-match", name: "A home that fits", body: "Hi {name}, it's Shivam. A home just came up in {community} that fits some of what you told me you're looking for. Want me to send you the details?" },
    { id: "checkin", name: "Friendly check-in", body: "Hi {name}, it's Shivam Vasudeva with Real Broker in Calgary. Just checking in to see how you're doing. If real estate is ever on your mind, I'm always happy to chat." }
  ];
  function greetName(c) { var f = String(c.first || "").trim(); if (!f || /\d/.test(f)) return "there"; var w = f.split(/\s+/); if (/^(dr|mr|mrs|ms|miss|prof)\.?$/i.test(w[0]) && w[1]) return w[1]; return w[0]; }
  function yrsOf(c) { var cd = closeDateOf(c); return cd ? Math.max(0, Number(today().slice(0, 4)) - Number(cd.slice(0, 4))) : 0; }
  function fillMsg(body, c, extra) {
    extra = extra || {};
    var yrs = extra.years != null ? extra.years : yrsOf(c), yw = yrs === 1 ? "1 year" : (yrs > 1 ? yrs + " years" : "a while");
    return body.replace(/\{name\}/g, greetName(c)).replace(/\{community\}/g, extra.community || String(c.city || "").trim() || "your area").replace(/\{yearsWord\}/g, yw);
  }
  function tplById(id) { for (var i = 0; i < WA_TEMPLATES.length; i++) if (WA_TEMPLATES[i].id === id) return WA_TEMPLATES[i]; return null; }
  function defaultTpl(c) { return (c.source === "Flyer" || (c.tags || []).indexOf("src:flyer") >= 0) ? "flyer-warm" : ""; }
  function defaultMsg(c) { var t = tplById(defaultTpl(c)); return t ? fillMsg(t.body, c) : ""; }
  function waUrl(c, text) { return "https://wa.me/" + String(c.phone || "").replace(/\D/g, "") + (text ? "?text=" + encodeURIComponent(text) : ""); }
  function updateWa() { var c = person(S.sheetId), a = $("#shWaOpen"), m = $("#shMsg"); if (!c || !a || !m) return; a.hidden = !c.phone; a.href = waUrl(c, m.value.trim()); }
  function pipeOf(c) { return c.kind === "seller" ? "seller" : (c.kind === "buyer" || c.kind === "investor") ? "buyer" : ""; }
  /* The board column a contact sits in, or "" when it is not on a board (no type, parked, past client, dead). */
  function colOf(c) {
    var p = pipeOf(c); if (!p) return "";
    var st = c.stage || "New";
    if (st === "Nurture" || OFFBOARD.indexOf(st) >= 0) return "";
    if (st === "New") return "Cold";
    if (PIPES[p].stages.indexOf(st) >= 0) return st;
    return LEGACY[p][st] || "Cold";
  }
  /* One client can hold several deals, buying and selling, at the same time. The first lives on the contact itself (kind, stage,
     buy, deal, listing, offers). Any others are in c.more, each with those same fields. sides() lists them all as contact-like
     records; an extra one has the id "contact~deal". */
  function sideOf(c, m) { return Object.assign({}, c, { kind: m.kind || "", stage: m.stage || "Cold", buy: m.buy || null, deal: m.deal || null, listing: m.listing || null, offers: m.offers || null, id: c.id + "~" + m.id, cid: c.id, did: m.id }); }
  function sides(c) { return c.cid || c.stage === "Dead" ? [c] : [c].concat((c.more || []).map(function (m) { return sideOf(c, m); })); }
  function live(c) { var col = colOf(c); return !!col && col !== "Closed"; }
  /* The contact, or one of its extra deals when the id is "contact~deal". */
  function person(id) {
    id = String(id == null ? "" : id); var i = id.indexOf("~"); if (i < 0) return S.contacts.get(id);
    var c = S.contacts.get(id.slice(0, i)), m = c && (c.more || []).filter(function (x) { return x.id === id.slice(i + 1); })[0]; return m ? sideOf(c, m) : undefined;
  }
  /* Splits a save on an extra deal: deal fields go into that deal, the rest (notes, dates, history) onto the client. */
  var DEAL_KEYS = ["kind", "stage", "buy", "deal", "listing", "offers"];
  function route(id, fields) {
    if (STORED[fields.stage]) fields.stage = STORED[fields.stage];
    var i = String(id).indexOf("~"); if (i < 0) return { id: id, fields: fields };
    var cid = id.slice(0, i), did = id.slice(i + 1), c = S.contacts.get(cid), out = {}, d = {}; if (!c) return { id: cid, fields: {} };
    Object.keys(fields).forEach(function (k) { (DEAL_KEYS.indexOf(k) >= 0 ? d : out)[k] = fields[k]; });
    if (Object.keys(d).length) out.more = (c.more || []).map(function (m) { return m.id === did ? Object.assign({}, m, d) : m; });
    return { id: cid, fields: out };
  }
  function cidOf(c) { return c.cid || c.id; }
  function otherLive(c) { var con = S.contacts.get(cidOf(c)); return !!con && sides(con).some(function (s) { return s.id !== c.id && live(s); }); }
  function buySide(c) { return sides(c).filter(function (s) { return pipeOf(s) === "buyer"; }).sort(function (a, b) { return live(b) - live(a); })[0] || c; }
  function hasStage(c, st) { return sides(c).some(function (s) { return stageLabel(s) === st; }); }
  function hasKind(c, k) { return sides(c).some(function (s) { return s.kind === k; }); }
  function stageLabel(c) { c = colOf(c) ? c : sides(c).filter(live)[0] || c; return (c.stage === "New" || !c.stage) ? "New" : stName(pipeOf(c), colOf(c) || c.stage); }
  /* Fields to save when a contact's Type changes, so the board and the stage stay in step. */
  function kindFields(c, k) {
    var f = { kind: k }, p = k === "seller" ? "seller" : (k ? "buyer" : ""), st = c.stage || "New";
    if (p) { if (PIPES[p].stages.indexOf(st) < 0 && st !== "New" && OFFBOARD.indexOf(st) < 0) f.stage = LEGACY[p][st] || "Cold"; }
    else if (["Cold", "Engaged", "Searching", "Consult set", "CMA", "Listed", "Contacted", "Meeting set", "Active"].indexOf(st) >= 0) f.stage = "Nurture";
    return f;
  }
  function rhythm(c) { if (sides(c).some(live)) return RHYTHM[c.temp] || 30; if (c.stage === "Past client") return 90; if (c.stage === "Closed") return 14; return RHYTHM[c.temp] || 30; }
  function cleanTag(v) { v = String(v || "").toLowerCase().trim(); var i = v.indexOf(":"); return i > 0 ? slug(v.slice(0, i)) + ":" + slug(v.slice(i + 1)) : slug(v); }
  function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }
  function rank(c) { return (c.stage === "New" ? 0 : 1) * 10 + Math.max(TEMPS.indexOf(c.temp), 0); }
  function byPriority(a, b) { return rank(a) - rank(b) || (a.next || "").localeCompare(b.next || ""); }
  function all() { return Array.from(S.contacts.values()); }
  function dueList() { var t = today(); return all().filter(function (c) { return c.stage !== "Dead" && c.next && c.next <= t; }).sort(byPriority); }
  /* Leads: people added as a lead who are still open (not parked, closed or dead). New ones first, then the newest. */
  var LEAD_OUT = ["Nurture", "Past client", "Dead", "Closed", "Under contract"];
  function isLead(c) { return c.rel === "Lead" && LEAD_OUT.indexOf(c.stage || "New") < 0; }
  function leadList() { return all().filter(isLead).sort(function (a, b) { return (b.stage === "New" || !b.stage ? 1 : 0) - (a.stage === "New" || !a.stage ? 1 : 0) || (b.added || "").localeCompare(a.added || "") || byPriority(a, b); }); }
  function capw(s) { s = String(s || ""); return s ? s.charAt(0).toUpperCase() + s.slice(1) : ""; }
  function kindLabel(c) { var ks = []; sides(c).forEach(function (s) { var k = s.kind && s.kind[0].toUpperCase() + s.kind.slice(1); if (k && ks.indexOf(k) < 0) ks.push(k); }); return ks.join(" + ") || "No type"; }
  function pill(t) { return t ? '<span class="pill ' + esc(t) + '">' + esc(t[0].toUpperCase() + t.slice(1)) + "</span>" : ""; }
  /* The short form for slim rows: 4d late, Today, or the date. */
  function dueShort(c) { if (!c.next) return "No date"; var d = diff(c.next, today()); if (d > 0) return '<span class="late">' + d + "d late</span>"; if (d === 0) return "Today"; return esc(fdate(c.next)); }
  function dueText(c) { if (!c.next) return "No date"; var d = diff(c.next, today()); if (d > 0) return '<span class="late">' + d + (d === 1 ? " day" : " days") + " overdue</span>"; if (d === 0) return "Due today"; return "Due " + fdate(c.next); }

  /* ---------- feedback ---------- */
  var toastTimer;
  function toast(msg, undo) {
    var h = $("#toastHost"); h.innerHTML = '<div class="toast" role="status">' + esc(msg) + (undo ? '<button type="button">Undo</button>' : "") + "</div>"; clearTimeout(toastTimer);
    if (undo) h.querySelector("button").addEventListener("click", function () { h.innerHTML = ""; undo(); });
    toastTimer = setTimeout(function () { h.innerHTML = ""; }, undo ? 6000 : 3200);
  }

  /* ---------- storage ---------- */
  var queue = {};
  /* One write at a time per contact. While a write is in flight, live updates for that contact are ignored (see applyRemote),
     so a slow echo can never flicker an older value back. If a write fails, onFail puts the screen back the way it was. */
  function chain(key, fn, onFail) {
    S.pend[key] = (S.pend[key] || 0) + 1;
    var p = (queue[key] || Promise.resolve()).then(fn).catch(function (e) {
      if (onFail) onFail();
      toast("Not saved: " + ((e && (e.message || e.code)) || "unknown error") + ". Check your connection."); scheduleRender();
    }).then(function (r) { S.pend[key]--; if (!S.pend[key]) delete S.pend[key]; return r; });
    queue[key] = p; return p;
  }
  function save(id, fields) {
    var rt = route(id, fields); id = rt.id; fields = rt.fields;
    var c = S.contacts.get(id); if (!c || !S.user) return Promise.resolve();
    var prev = {}; Object.keys(fields).forEach(function (k) { prev[k] = c[k]; });
    S.contacts.set(id, Object.assign({}, c, fields)); scheduleRender();
    return chain("c:" + id, function () { return Store.patch(id, fields); }, function () {
      var cur = person(id); if (cur) S.contacts.set(id, Object.assign({}, cur, prev));
    }).then(function (data) {
      if (data && !S.pend["c:" + id] && S.contacts.has(id)) { S.contacts.set(id, data); scheduleRender(); }
    });
  }
  /* Like save(), but resolves true only when the database confirmed the change. Email sending uses this so it never
     sends a message unless the "about to send" note was safely stored first. */
  function patchNow(id, fields) {
    var rt = route(id, fields); id = rt.id; fields = rt.fields;
    var c = S.contacts.get(id); if (!c || !S.user) return Promise.resolve(false);
    var prev = {}; Object.keys(fields).forEach(function (k) { prev[k] = c[k]; });
    S.contacts.set(id, Object.assign({}, c, fields)); scheduleRender();
    return chain("c:" + id, function () { return Store.patch(id, fields); }, function () {
      var cur = person(id); if (cur) S.contacts.set(id, Object.assign({}, cur, prev));
    }).then(function (data) {
      if (!data) return false;
      if (!S.pend["c:" + id] && S.contacts.has(id)) { S.contacts.set(id, data); scheduleRender(); }
      return true;
    });
  }
  function saveSettings(fields) {
    var prev = S.settings;
    /* rev goes up with every save, so a slow echo of an older save can never replace newer settings on this screen. */
    S.settings = Object.assign({}, S.settings, fields, { rev: Math.max(Date.now(), (S.settings.rev || 0) + 1) }); scheduleRender();
    if (!S.user) return Promise.resolve();
    var snap = S.settings;
    return chain("settings", function () { return Store.putSettings(snap); }, function () { S.settings = prev; });
  }

  /* ---------- What's new (the bell) ----------
     Add one entry at the TOP of RELEASES for every release, and bump APP_VERSION to the same number.
     The bell shows how many releases are newer than the last one opened on this device. */
  var NEWS_BASELINE = "1.1.1";
  var RELEASES = [
    { v: "2.25.0", date: "2027-01-01", title: "Your 2027 MAP is a brain map", items: [
      "The 2027 MAP now opens as a brain map: $220K in the middle, with six branches around it.",
      "Branches: Listings, Firm sales a month, Commercial, Buyers, Residential and the 2028 head start. Tap one to fold or open it.",
      "Your progress and the month by month plan are still below the map. The progress bars line up properly again."
    ] },
    { v: "2.24.0", date: "2027-01-01", title: "Reaches and a two-week rhythm", items: [
      "A WhatsApp broadcast now counts as a reach. It does not count as one of your own calls or messages for the day.",
      "Cold leads come back every 2 weeks instead of every month."
    ] },
    { v: "2.23.0", date: "2027-01-01", title: "Broadcast on WhatsApp", items: [
      "The New Year button on Home is now Broadcast: write any message once, and each person gets it in the language you used for them last time.",
      "Add people by saved language or province in one tap, check the list, then send. Everyone skipped permanently or not on WhatsApp is left out.",
      "For a listing, deal or service, a line to reply STOP is added. Finish a broadcast to start the next one. Languages are always kept."
    ] },
    { v: "2.22.1", date: "2027-01-01", title: "New Year button off Home", items: [
      "The New Year wishes button is gone from Home. The WhatsApp sending behind it is kept for builder deals."
    ] },
    { v: "2.22.0", date: "2027-01-01", title: "Archived contacts", items: [
      "More has an Archived contacts section: people taken out of your contact list but not deleted.",
      "Search by name or number, filter by reason, and press Restore to bring someone back with their notes and history."
    ] },
    { v: "2.21.1", date: "2027-01-01", title: "Try again with +1 (temporary)", items: [
      "Wishes: on the Canada list, Not on WhatsApp has a button to try everyone once more with the number written as +1."
    ] },
    { v: "2.21.0", date: "2026-12-31", title: "Wishes to people outside Canada", items: [
      "New Year wishes has two lists: Canada and Other countries. Switch at the top of the page.",
      "Each list is chosen and sent on its own, so sending one never sends the other.",
      "People on the Other countries list stay out of Clients. The card says so when a country code was missing and had to be guessed."
    ] },
    { v: "2.20.1", date: "2026-12-31", title: "Send wishes to everyone at once", items: [
      "One press of Send now covers everyone on the list, up to 1,000 people. Type a smaller number to send fewer.",
      "The Mac keeps its screen awake during a send, so a long one is not cut off by the lock screen."
    ] },
    { v: "2.20.0", date: "2026-12-31", title: "Wishes keep going when someone is not on WhatsApp", items: [
      "When a number is not on WhatsApp, the Mac puts the person on a Not on WhatsApp list and moves straight to the next one. The run no longer stops after three.",
      "That list is remembered, so they are left out of later sends too. Try again puts someone back with the same language, name and words.",
      "If the internet drops or WhatsApp is signed out, the Mac stops and everyone left stays on the send list."
    ] },
    { v: "2.19.0", date: "2026-12-31", title: "Skip permanently in wishes", items: [
      "New Year wishes has a Skip permanently button, for realtors and anyone you do not want to reach. They are not asked about again and get no WhatsApp messages from there, now or for the next occasion.",
      "Undo is right there after a tap. Skipped permanently, at the bottom of Choose, lists them so you can allow someone again.",
      "They stay in Clients. Plain Skip still means only this time."
    ] },
    { v: "2.18.0", date: "2026-12-24", title: "Tabs slide on the phone", items: [
      "Tapping a tab slides the page left or right, and the bottom bar stays still. Needs iOS 18.2 or newer."
    ] },
    { v: "2.17.1", date: "2026-12-24", title: "Coming up is higher on the phone", items: [
      "On a phone, Home shows Coming up above the five pillars."
    ] },
    { v: "2.17.0", date: "2026-12-24", title: "Faster, safer, backed up every night", items: [
      "Your data is copied every night. Settings > Backup shows the last copy, and you can download any night.",
      "Pages open from the saved copy first, so moving around is quicker, with a soft fade between pages.",
      "A stuck request stops after 15 seconds. Loading and saving contacts tries again by itself if the connection drops.",
      "The app refreshes itself after an update, or shows a New version ready button if you are busy.",
      "Settings > Account has Copy problem report, to paste to Claude when something goes wrong."
    ] },
    { v: "2.16.0", date: "2026-12-24", title: "New Pipeline, simpler Tasks", items: [
      "Pipeline: drag a card to move it. On a phone, hold it first.",
      "Moving a buyer asks what they want, then the contract details, then commission and your costs.",
      "Sellers have their own steps: CMA, Listed with a checklist, Pending with waiver dates, Sold. Every offer is kept.",
      "One client can hold several deals, buying and selling at once.",
      "Prices: type 500 or 500k for $500,000. The card shows the range you typed.",
      "Tasks has Calendar, Ideas and Pillars. Today's list is on Home. An idea becomes a task when you plan it.",
      "Home shows a glimpse of every page, with Add task and Add lead buttons."
    ] },
    { v: "2.15.3", date: "2026-12-24", title: "A calmer Home header", items: [
      "The greeting is gone. The top of Home shows today's affirmation starting with your name, in a smaller font.",
      "Fewer words around it. The date is short, and the last update time shows only when you are offline."
    ] },
    { v: "2.15.0", date: "2026-12-24", title: "A greeting and a daily affirmation", items: [
      "Home opens with Realtor OS, a greeting for the time of day, and your name.",
      "A new affirmation each day, written from your five pillars and your yearly goals.",
      "The Today's five headline is gone. People to reach is still in its list."
    ] },
    { v: "2.14.0", date: "2026-12-24", title: "Spotlight Card on Clients", items: [
      "On a computer, Clients > Due today shows one person in a big card beside your list. Tap a name to put them in it.",
      "Log how it went and the card moves on to the next person.",
      "On a phone, the next person to reach is on top with Call, WhatsApp and Log.",
      "New Year wishes: your Instagram in the signature is now a link people can tap."
    ] },
    { v: "2.13.0", date: "2026-12-24", title: "Home: pillars and calendar first", items: [
      "Home now leads with your five pillars and your calendar. Events and tasks share one list, two lines each.",
      "The big contact card is gone. People to reach is a short list with a call button on each row.",
      "Tap a person on Home to get the same box as on Clients: call, WhatsApp, how it went, type and a note.",
      "Fixed: calendar events on Tasks > Today were squeezed into a thin column on phones."
    ] },
    { v: "2.12.2", date: "2026-12-24", title: "Home opens first", items: [
      "The app always opens on Home, also right after you sign in.",
      "The unsubscribe link in mass emails works."
    ] },
    { v: "2.12.1", date: "2026-12-24", title: "Security check", items: [
      "New Year wishes: link each phone or computer to your Mac once with a code shown on the Mac. Without it, nobody can make your Mac send, even with your login.",
      "Signing out now clears saved client details from that device.",
      "The app can only talk to your own database, and can't be opened inside another website."
    ] },
    { v: "2.12.0", date: "2026-12-24", title: "New Year wishes, and a new look", items: [
      "New: New Year wishes, a button near the top of Home. Pick English, Punjabi or Hindi for each person, add them to the send list, then press Send. Your Mac sends the WhatsApp messages.",
      "It remembers the language, name and words you used for each person, and suggests them next time.",
      "Every page now has the glass look: soft glow, frosted cards and the floating bar. Light and dark both work.",
      "Vacation week is gone from Home, Tasks and the Board. Your saved ticks and notes were not deleted."
    ] },
    { v: "2.10.0", date: "2026-12-16", title: "Your 2027 MAP", items: [
      "New 2027 MAP page (from the 2027 goals card on Home): $220K gross, $170K residential plus $50K commercial.",
      "24 deals at about $9,000 each: 6 listings and 18 buyers, 10 of them pre-con (5 paid in 2027, 5 in 2028).",
      "Month by month: 2 firm sales every month and a listing every two months, with your recorded deals beside the plan.",
      "One tap sets your goals to the MAP: 6 listings and 18 buyers for 2027."
    ] },
    { v: "2.9.0", date: "2026-12-15", title: "A new Home", items: [
      "Home has a new look: dark green with champagne gold, or warm ivory in light mode, laid out for phone, tablet and laptop.",
      "Today's five: the next person is on top with Call, WhatsApp and Log. After five you see Five done, with a link to the rest.",
      "Log a call without leaving Home: Talked, Messaged, No answer or Later, plus a note, with Undo.",
      "On a laptop, pick a person and work on them beside the list. New lead is at the top on tablet and laptop.",
      "The other pages look the same as before."
    ] },
    { v: "2.8.1", date: "2026-12-11", title: "Catch up without a Dec 31 deadline", items: [
      "Catch up no longer shows a Dec 31 goal or pace. Spread these out just uses the number a day you pick (17 to start)."
    ] },
    { v: "2.8.0", date: "2026-12-11", title: "Catch up on overdue follow-ups", items: [
      "Clients has a new Catch up view: everyone due or late in one list, hottest and most recently due first.",
      "Each person has Call, WhatsApp and Email buttons, then Talked, Messaged, No answer or Later to set the next date.",
      "Tap Buyer, Seller or Investor on a person to set their type while you work.",
      "Spread these out moves everyone due now onto the next working days at a number a day you pick. You see the day by day plan before saving. Mon to Sat only, Dec 25 and 26 off. Only the follow-up date changes.",
      "A Dec 31 card shows how many you have reached and how many a day you need."
    ] },
    { v: "2.7.0", date: "2026-12-10", title: "Email: ready count, setup steps, quick groups", items: [
      "Email tab: a Ready to email card shows how many people can get your next email, and the setup steps still left.",
      "Home: a Ready to email line under the three tiles. Tap it to open Email.",
      "Clients, Everyone: quick buttons for Past clients, SOI and Contacted me (Meta Ads, open house, Marketplace, referral). Tap again to clear.",
      "Every contact with an email now has email consent recorded, as you confirmed. Unsubscribes and the brokerage sign-off work as before."
    ] },
    { v: "2.6.0", date: "2026-11-24", title: "Ideas: ways to prospect for investors and estate buyers", items: [
      "Tasks, Ideas tab: a new Prospecting ideas card at the top, with 20 ways to find investors and estate buyers.",
      "Pick Investors, Estate buyers or Both. Tap an idea to see how to do it.",
      "Add to Today puts the idea on your Today list. Ask Claude writes the plan and the opening message.",
      "Tick Planned, Tried, Reviewed as you go. Tried ideas move to the bottom. Your content ideas are unchanged."
    ] },
    { v: "2.5.1", date: "2026-11-24", title: "Vacation week: one study hour a day", items: [
      "From Wed Nov 25, study is one hour (8:30 to 9:30 AM) on Wed, Thu, Sat and Sun. Fri Nov 27 stays your family day.",
      "A To-dos block (9:30 to 10:30 AM) follows the study hour, for the tasks on your Today list.",
      "The library trip and the afternoon study block are gone. The afternoon is an open block for to-dos and catch-up.",
      "Days that have already passed are unchanged."
    ] },
    { v: "2.5.0", date: "2026-11-23", title: "Home: Pillars first, a smaller Today", items: [
      "Five pillars is now the first card on Home, right under the greeting, and slimmer.",
      "Today is much shorter. It shows 5 rows with a Show more button, one-line titles, and the add-a-task box is one line until you tap it.",
      "Reach out sits directly under Today. The day tiles, Next up, Deals and the rest come after.",
      "On a laptop, Pillars runs across the top, Today and Reach are on the left, and the rest is on the right.",
      "The Tasks page is unchanged and still shows the full list."
    ] },
    { v: "2.4.0", date: "2026-11-22", title: "Clients: Leads on top, a slimmer Due list", items: [
      "New Leads section at the top of Clients. It shows people who are leads and still being worked: the newest and untouched ones first, with a New tag. It shows 5 and has Show all.",
      "Due today is now a slim list under Leads. Each row is the name, the type of lead (Buyer, Seller, Investor or No type), the status, and how late it is (4d late). Many more fit on the screen.",
      "Tap any row and a small window opens. Call, WhatsApp or Email, log Talked / Messaged / No answer / Later, add a note, add a missing phone or email, pick Buyer / Seller / Investor if it has no type, or open the full profile.",
      "The birthdays and moments card moved below the Due list.",
      "Nothing about who is due changed. Home and the number on the Clients button count the same people as before."
    ] },
    { v: "2.3.0", date: "2026-11-22", title: "Your five pillars, on the dashboard", items: [
      "New Five pillars card on Home: Commercial licence, Prospecting set-up, Communication, Improve this app, Body and mind. Tap one to see its plan for the week and today's habits.",
      "Today has one new row, Pillar habits, with a few small habits under each pillar. Tick them there or on the card. They are saved with your day and never count as your own tasks.",
      "Commercial licence shows Waiting for course approval. Until you tap I'm approved, the study day and Claude's study tasks are paused (not deleted) and the vacation card says On hold.",
      "Communication practice: three rules (answer first, one reason then stop, end on a next step), five ways to end a conversation, a Stop test you score each day (Short, Close or Over) with a 7-day strip, and a Word check that counts a message against a budget.",
      "Your own tasks can now have steps. Open a task, type a step, press Enter. Steps tick off on their own and the row shows how many are done.",
      "Prospecting shows your yearly target (20 deals at $15,000 = $300,000). The weekly counts wait for your two conversion numbers. They are not guessed."
    ] },
    { v: "2.2.0", date: "2026-11-22", title: "One Today list: every task in one place", items: [
      "Home and Tasks > Today now show ONE list. Your tasks, Claude's tasks, today's study day, today's vacation day and your calendar events are all in it, so the count at the top always matches what you see. The old \"My day\", \"Must work on\" and vacation strip are gone.",
      "Tap any row to open it. A study or vacation day opens to its subtasks with times and tick boxes. A Claude task opens to its description and steps. Your own tasks open to the full text and a Remove button. Long notes show two lines until you open them.",
      "The split by source (Mine, Claude, Study, Vacation week, Calendar) is a Task lists card near the bottom of Home and on the Tasks tab. Tap a source to filter the list, tap it again to clear.",
      "Add box: it now has an outline, a date (today by default) and a time you step up or down 15 minutes at a time. A task for a later date shows under Coming up and joins that day's list. An old task you tick today stays in the list as done.",
      "Next up now says what comes after it, and a long carried-over note is cut to three lines there."
    ] },
    { v: "2.1.3", date: "2026-11-22", title: "Home: Vacation week card", items: [
      "Home has a Vacation week card for the commercial licence study plan: the days left, the three-step daily loop, the 8 study days with today marked, and the exam facts. The exam date shows [BOOK THE DATE] until you give it to me. The card goes away after Nov 29."
    ] },
    { v: "2.1.2", date: "2026-11-19", title: "Builders: reads a price written without a $ sign", items: [
      "Found in the live test: a builder replied \"...possession jan 2027 70k in upgrades ... for 899,000\" and no deal was created. Now a price after words like for, at or priced at is read even without a $ sign (never a size, a phone number or a percentage), \"70k in upgrades\" becomes its own item ($70,000 in upgrades), and a plain \"we do have one\" is no longer counted as an unread line. Things the reply did not say (community, size, bedrooms) stay blank for you to fill in."
    ] },
    { v: "2.1.1", date: "2026-11-19", title: "Builders: reads \"detached\" as a home type", items: [
      "When a builder replies with a plain \"detached\" or \"single family\" home, the Home type field now says Detached instead of staying blank. Found in the first live test with a reply to a NW Calgary detached 2,400+ sq ft question. Laned, front garage, duplex and the other types are read first, so nothing that worked before changes."
    ] },
    { v: "2.1.0", date: "2026-11-19", title: "Builders: a monthly check-in with every builder", items: [
      "New Builders button, the 6th in the bottom bar. Five tabs: Overview, Directory, Deals, Replies, Settings. Home has a Builders card that shows when the monthly ask is ready, new deals and replies to review.",
      "Directory: 31 builders sorted by community and city. Calgary communities also carry a quadrant (NW, NE, SW, SE). Airdrie, Chestermere and Cochrane have no quadrant. Cochrane was added by me, remove it if you do not want it.",
      "Emails: 11 builders have a public address, each saved with the page it came from. 4 of those need you to confirm the source before they can be emailed. 20 builders publish a web form only, so they show Add an email. Nothing was guessed.",
      "Checking an email tests its format and that the domain accepts mail. It cannot prove a mailbox exists. A bounce or a reply is the real proof, and the app records both.",
      "Monthly ask: on your chosen day the app prepares the batch. You review it and tap Send once. It sends from your Gmail one at a time with short pauses, inside your sending hours, with a daily limit. Reply STOP is honoured automatically. The app must be open while it sends.",
      "Replies: Check Gmail for replies reads what came back and splits it into separate fields (builder, community, city, quadrant, address or lot, type, home type, beds, baths, size, price, possession, offer end date). You can also paste a reply. Anything the rules cannot read is kept for you to read, never guessed.",
      "Deals: a table you can filter by city, quadrant, community, builder, price, bedrooms, quick possession and offers ending soon. Edit any field. Your edits are kept when a reply is read again. Export to CSV.",
      "Client PDF: one home or a shortlist, ready to send. It shows only what the builder said, the date, and a note to confirm in writing. Commission and your notes never appear in it.",
      "Before the first send you need: your mailing address in Email settings (the law requires it in every email), and Google set to allow reading Gmail (README, Builders).",
    ] },
    { v: "2.0.0", date: "2026-11-19", title: "Realtor OS: a new Home and a new look", items: [
      "New Home page. It is the first screen when you open the app. One screen, top to bottom: Do this next, People to reach, My day, Must work on, Deals in motion. Your numbers are folded at the bottom.",
      "People to reach shows your 5 most important follow-ups, the same people in the same order as Clients > Due today. Call, WhatsApp or Email in one tap. Tap a name to log Talked, Messaged, No answer or Later. Undo is on the message for 7 seconds.",
      "Tasks has Today as its first tab (Today, Board, Plan, Ideas, Notes). Filter it by All, Calendar, Mine or Claude. Calendar events, tasks you add and tasks I suggest are in one list, each with its own label and color.",
      "The bottom bar is now 5 buttons: Home, Tasks, Clients, Pipeline, Email. Settings is the sliders button at the top right (on a laptop, at the bottom of the left menu). Vacation week opens from the card on Home and from Tasks.",
      "New look on every page: dark by default with a gold accent, bigger text and clearer contrast. The sun and moon button switches to light.",
      "The app is now called Realtor OS (it was Closing Desk). If your phone still shows the old name or icon label, close the app and open it again once. To change the Home Screen name, remove the icon and add it again.",
      "The old Dashboard address now opens Home.",
    ] },
    { v: "1.13.0", date: "2026-11-19", title: "A Today tab with your calendar", items: [
      "New Today tab on the Board page (Board, Today, Plan, Ideas, Notes). It is one list for today: your Apple Calendar events, tasks you add, and today's tasks from me.",
      "Add a task at the top, with an optional time. Tick it when done. Tasks with a time sit in Scheduled between your calendar events. Tasks you did not finish yesterday carry over and say which day they are from.",
      "Apple Calendar: on your iPhone open Calendar, tap Calendars, tap the (i) next to a calendar, turn on Public Calendar, copy the Share Link and paste it on the Today tab. Anyone with that link can read that calendar, so pick one you are fine sharing.",
      "Calendar events are read each time you open the tab and every 5 minutes. They are not copied into your database, only the link is saved (private to your account).",
      "Today's plan tasks from the Board show as From Claude. Tap Open to work on them in the Board.",
    ] },
    { v: "1.12.0", date: "2026-11-19", title: "Vacation week, and a simpler Dashboard", items: [
      "New: Vacation week, Nov 18 to 29. It is in the menu as Vacation. Board view: one column per day, sideways scroll. Today view: just today, with the next thing to do marked Next up. List view: everything in a table.",
      "Tick a task and it is saved. Open Details on any task to read more or add a note. The time you finished it is kept.",
      "Fri Nov 27 is a family day. It says so, looks different, and is left out of your progress.",
      "The Board has a small Today's plan card: how far along you are and what is next. Tap it to open Today.",
      "Dashboard is simpler: four buttons at the top (Vacation week, Board, Clients, Pipeline), your two headline cards, today's plan, and everything else under More detail.",
      "Nothing in Clients, Pipeline or Email changed. The bottom bar now has 6 items.",
    ] },
    { v: "1.11.1", date: "2026-11-18", title: "Made for laptops and tablets", items: [
      "On a laptop the app now uses the whole screen. The bottom bar becomes a menu down the left side, with the Realtor OS name when there is room.",
      "Board: all four columns sit side by side on a laptop or a tablet on its side. Each column scrolls on its own, and your numbers sit under them.",
      "Clients: your due list on the left, your numbers in a panel on the right. Everyone shows two contacts across. More and Email use two columns. Plan puts the calendar beside your lists.",
      "Galaxy Tab S7 FE: on its side you get the slim left menu and four Board columns. Held upright you keep the bottom bar, with the Board as a 2 by 2 grid and due cards two across.",
      "Phones look exactly the same as before. Two small fixes: the Dashboard's bottom bar now stays on screen, and the four Board chips no longer push the page sideways on a 360 px phone.",
    ] },
    { v: "1.11.0", date: "2026-11-18", title: "The Board, and one bar to get around", items: [
      "New home screen: the Board. Your tasks are cards in four columns: Backlog, Today, Doing, Done. Swipe sideways or tap the column names.",
      "Every card has small steps, about 2 minutes each. Tap Start and you see one step at a time, with an optional timer. The progress bar starts partly filled because opening the card counts.",
      "Only one card can be Doing. If you tap Not today on the same task twice, it shrinks to its first step, so it stops being a big thing you keep dodging.",
      "Reach tasks now name the people: the first people due in Clients, with the phone number you saved.",
      "Backlog holds everything not for today: pushed tasks, how many follow-ups are due, the next days of the plan, and your Later list. You can add to Later there.",
      "One bottom bar on every page: Board, Clients, Pipeline, Email, More. The Win | Clients | Dash switch at the top is gone. Clients has a Due today | Everyone switch (Everyone is the old Lists).",
      "Plan, Ideas and Notes are chips at the top of the Board. Your full numbers page is under Board (All numbers) and More. Nothing was deleted.",
      "Open the app twice to get the update."] },
    { v: "1.10.4", date: "2026-11-15", title: "Later list and icon fix", items: [
      "New Later list on the Plan tab (inside Win the Day) for things you want to do in the future. Your first one is added: a 6-digit code for your login.",
      "The logo at the top of the app now matches the new gold-and-green icon.",
      "Home Screen icon files have new names so iOS picks up the new one. Delete the old icon, then Add to Home Screen again."] },
    { v: "1.10.3", date: "2026-11-15", title: "Luxury icon in deep midnight green", items: [
      "New app icon: deep midnight green with a champagne-gold house and check.",
      "To see it on your iPhone: delete the Realtor OS icon, open the link in Safari, then Share > Add to Home Screen. Sign in once more.",
      "Opening splash colour now matches the Midnight look."] },
    { v: "1.10.1", date: "2026-11-15", title: "Opens on Win the Day", items: [
      "When you open the app fresh, from the Home Screen icon or the main link, it now starts on Win the Day.",
      "Tap Clients or Dash at the top any time. The app stays where you put it until you close it and open it again.",
      "Open the app twice to get the update."] },
    { v: "1.10.0", date: "2026-11-15", title: "New: Dashboard", items: [
      "Tap Dash at the top to see all your numbers on one page: how many people you have reached, today's calls and messages, who you can reach, your 2027 goals, scheduled posts and your commercial licence dates.",
      "Everything is live from your contacts and uses the same counting as Today and Win the Day, so the numbers always agree.",
      "The Replies card says Not tracked yet. Realtor OS has no one-tap Replied button, so it does not guess.",
      "Open the app twice to get the update."] },
    { v: "1.9.1", date: "2026-11-15", title: "Tasks is now Win the Day", items: [
      "Your daily 3 now has a new name: Win the Day. The switch at the top says Win | Clients, and your three tasks sit under Today's 3 wins.",
      "Nothing else changed. Your plan, notes, ideas and posts are exactly as they were. Open the app twice to get the update."] },
    { v: "1.9.0", date: "2026-11-15", title: "Tasks now lives inside Realtor OS", items: [
      "Your Daily 3 Tasks page is now part of this app. Tap Tasks at the top and you stay in the same app: no new window, no second login.",
      "Tasks has the same four tabs as before (Today, Plan, Ideas, Notes), and the Reached numbers on it are always live from your contacts.",
      "One dark and light switch for both. Your notes, ideas and posts moved over untouched.",
      "Claude still reads your notes about once an hour, 7am to 10pm. The instant-read button is gone because it only worked inside the Claude app.",
      "Open the app twice to get the update."] },
    { v: "1.8.0", date: "2026-11-15", title: "New look: Midnight, with a dark and light switch", items: [
      "A new design shared with Daily 3 Tasks: same colors, type, cards and buttons in both apps.",
      "Use the sun or moon button at the top to switch between dark and light. The app remembers your choice.",
      "The top strip has a Tasks / Clients switch to jump between the two apps.",
      "Reached now shows as a dial with today's numbers underneath. Every contact has a round badge with their initials.",
      "Nothing else changed. Your contacts and settings are untouched. Open the app twice to get the update."] },
    { v: "1.7.1", date: "2026-11-15", title: "Links between your apps", items: [
      "More now opens with a Real Estate OS card: one tap to your Daily 3 Tasks page and one to the page that explains how the pieces connect.",
      "The Reached card on Today also links to how it connects.",
      "Nothing else changed. Your contacts and settings are untouched."] },
    { v: "1.7.0", date: "2026-11-15", title: "Reached counter and Daily 3 link", items: [
      "New card on Today: how many of your contacts you have reached at least once, plus today's touches, emails sent and who is due.",
      "Reached means you logged Talked, Sent a message, a call, text, WhatsApp, email, meeting or a mass email to that person. No answer does not count.",
      "Copy for Daily 3 copies these numbers so you can paste them as a note in your Daily 3 Tasks page. Open Daily 3 jumps there.",
      "Nothing else changed. Your contacts and settings are untouched."] },
    { v: "1.6.1", date: "2026-11-03", title: "Tell Claude switched off for now", items: [
      "Tell Claude is built and its database and function are set up, but it is switched off so nothing is charged.",
      "To turn it on later: add your Anthropic key in Supabase, then set tellClaude to true in config.js (README, Tell Claude setup)."] },
    { v: "1.6.0", date: "2026-11-03", title: "Tell Claude", items: [
      "New box at the top of Today: type a quick note about a call, a showing or a new lead, and Claude suggests what to save.",
      "It can add a new contact, add a note to a client's history, set a follow-up date, fill in a buyer profile, change a detail, add a to-do, or save an idea for your workspace.",
      "Nothing is saved until you tap Apply. Changes to details you already saved, and possible duplicates, start unticked.",
      "Your note is saved first, so it is never lost, even if Claude is busy.",
      "To-dos show on Today. Each note shows roughly what it cost.",
      "Needs a one-time setup: see the README (Supabase SQL, one function, and your Anthropic API key)."] },
    { v: "1.5.0", date: "2026-10-31", title: "Email from Gmail", items: [
      "New Email tab: write one email, pick who gets it, and it goes out through your own Gmail, one person at a time.",
      "Built so Gmail does not block you: a daily cap well under Gmail's limit, a warm-up that starts small, random pauses, sending hours, and an automatic stop if Gmail says slow down.",
      "Only people with consent recorded are emailed. Set it on a contact, or on many at once from Lists, Select, Email consent.",
      "Every email ends with your name, brokerage, mailing address and an unsubscribe link. Unsubscribes are saved to the contact and skipped from then on.",
      "Nobody is emailed twice by accident, and anyone emailed in the last 30 days is skipped.",
      "Needs a one-time setup: see the README (Supabase SQL and a Google Client ID)."] },
    { v: "1.4.0", date: "2026-10-31", title: "What's new bell", items: ["The bell at the top shows a number when there is a release you have not read.", "Tap it to see what changed in every release."] },
    { v: "1.3.0", date: "2026-10-31", title: "Buyers and Sellers boards", items: [
      "Pipeline now has two boards. Buyers: Cold, Engaged, Searching, Under contract, Closed. Sellers: Cold, Consult set, Listed, Under contract, Closed.",
      "Move a card with its arrows, or drag it on a computer.",
      "Needs a type: tap Buyer or Seller on a lead to put it on a board.",
      "+ Add: search your contacts and add them to the board you are on.",
      "Moving a card to Closed records the deal toward your yearly goal.",
      "New lead form has Looking to: buy, sell or invest.",
      "Old stages (Contacted, Meeting set, Active) show up in the matching new column."] },
    { v: "1.2.0", date: "2026-10-31", title: "Family", items: [
      "New Family section on every contact: name, relationship and birthday.",
      "Family birthdays show in Moments with a WhatsApp message ready to send to that contact.",
      "Search finds a contact by a family member's name."] },
    { v: "1.1.1", date: "2026-10-31", title: "Update files", items: [
      "More, Restore a backup also takes an update file that changes only some fields (birthdays, closing dates, family) and leaves everything else alone."] },
    { v: "1.1.0", date: "2026-10-31", title: "Quick wins", items: [
      "Moments this week: birthdays and home anniversaries.",
      "Last 7 days strip on Today.",
      "Buyer profile on each contact, and Lists, Match buyers to find who fits a home.",
      "Scorecard in More: leads, meetings, deals and ad spend by source.",
      "New WhatsApp templates: flyer, anniversary, birthday, listing match and check-in."] },
    { v: "1.0.0", title: "Realtor OS", items: ["Your private, synced CRM: Today list, Pipeline, Lists, WhatsApp click-to-chat, backups."] }
  ];
  function seenVer() { try { return localStorage.getItem("cd.seen") || NEWS_BASELINE; } catch (e) { return NEWS_BASELINE; } }
  function unseenCount() { for (var i = 0; i < RELEASES.length; i++) if (RELEASES[i].v === seenVer()) return i; return 0; }
  function openNews() {
    var n = unseenCount();
    $("#sheetHost").innerHTML = '<div class="veil" id="veil"><div class="sheet" role="dialog" aria-modal="true" aria-label="What\'s new"><div class="sheet-top"><h2>What\'s new</h2><button class="btn" type="button" data-act="closesheet">Close</button></div><div class="stack">' +
      '<p class="note" style="margin:0">App version <span class="num">' + APP_VERSION + "</span></p>" +
      RELEASES.map(function (r, i) {
        return '<div class="card news"><div class="sec" style="margin:0 0 6px"><h2>' + esc(r.title) + (i < n ? ' <span class="pill new">New</span>' : "") + '</h2><span class="meta num">v' + esc(r.v) + (r.date ? " · " + esc(fdate(r.date)) : "") + "</span></div><ul>" + r.items.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + "</ul></div>";
      }).join("") + "</div></div></div>";
    $("#veil").addEventListener("click", function (e) { if (e.target.id === "veil") closeSheet(); });
    S.sheetId = "__news";
    try { localStorage.setItem("cd.seen", RELEASES[0].v); } catch (e) {}
    if (S.tab === "more") renderMore();
  }

  /* ---------- render scheduling ---------- */
  var raf = 0;
  function scheduleRender() { if (raf) return; raf = requestAnimationFrame(function () { raf = 0; render(); }); }

  function render() {
    document.body.dataset.view = S.tab;
    $("#title").textContent = TITLES[S.tab];
    var due = dueList().length;
    $("#subtitle").textContent = new Date().toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric" }) + "";
    var badge = $("#dueBadge"); badge.hidden = !due; badge.textContent = due > 99 ? "99+" : due;
    var navTab = S.tab === "lists" ? "today" : S.tab;
    $("#addBtn").hidden = navTab !== "today"; /* a new person starts on Clients, nowhere else */
    document.querySelectorAll(".tabs button").forEach(function (b) { if (b.dataset.tab === navTab) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
    $("#warnBar").innerHTML = S.offline ? '<div class="warn">Can\'t reach the server right now. ' + (S.contacts.size ? 'You are looking at your last saved copy, and changes will not save until the connection is back.' : 'Your contacts will show up here as soon as it is back.') + (S.loadError ? ' <span class="muted">(' + esc(S.loadError) + ')</span>' : '') + ' <button class="lnk" type="button" data-act="refresh">Try again</button></div>' : (S.connectNote && !S.loaded ? '<div class="warn">Still connecting to your database...</div>' : "");
    renderBulk();
    if (window.CDTellUI) window.CDTellUI.render();
    if (!S.user) return;
    if (!S.loaded) { $("#view").innerHTML = '<div class="sk" role="status" aria-label="Opening your contacts">' + new Array(7).join("<div><i></i><i></i></div>") + "</div>"; return; }
    if (S.tab === "lists") { renderLists(); }
    else if (S.contacts.size === 0 && S.offline) $("#view").innerHTML = '<div class="card empty"><h2>Can\'t load your contacts</h2><p>Check your connection, then tap Try again above.</p></div>';
    else if (S.contacts.size === 0) renderEmpty();
    else if (S.tab === "today") renderToday();
    else if (S.tab === "pipeline") renderPipeline();
    else if (S.tab === "email") { if (window.CDMailUI) window.CDMailUI.render(); }
    else renderMore();
    if (S.sheetId === "__act") refreshAct(); else if (S.sheetId === "__match") renderMatchResults(); else if (S.sheetId === "__pick") renderPickResults(); else if (S.sheetId && S.sheetId.slice(0, 2) !== "__") refreshSheetParts();
  }

  /* ---------- empty / restore ---------- */
  function renderEmpty() {
    $("#view").innerHTML = '<div class="card empty"><h2>No contacts yet</h2><p>Restore your backup file to bring your contacts in, or add your first lead with the button above.</p></div><div class="card stack" style="margin-top:12px"><h2>Restore a backup</h2>' + restoreCard() + "</div>";
  }
  function restoreCard() {
    var r = S.restoring, p = S.pendingRestore;
    if (r) return '<p class="note" style="margin:0">Restoring. Keep this page open until it finishes.</p><div class="prog"><i style="width:' + Math.round(r.done / Math.max(r.total, 1) * 100) + '%"></i></div><div class="note num">' + r.done + " of " + r.total + "</div>";
    var err = S.restoreError ? '<p class="late" style="margin:0">' + esc(S.restoreError) + "</p>" : "";
    if (p && p.patch) return '<p style="margin:0"><b class="num">' + p.items.length + "</b> updates in <b>" + esc(p.name) + '</b>. Nothing is replaced. Only the fields listed below change.</p>' + p.items.map(function (it) { return '<div class="logrow"><span>' + esc(it.label || it.id) + "</span></div>"; }).join("") + (p.missing ? '<p class="note" style="margin:0">' + p.missing + " not found in your contacts, so skipped.</p>" : "") + '<div class="row"><button class="btn primary" type="button" data-act="restorego">Apply ' + p.items.length + ' updates</button><button class="btn" type="button" data-act="restorecancel">Cancel</button></div>' + err;
    if (p) return '<p style="margin:0"><b class="num">' + p.rows.length + "</b> contacts in <b>" + esc(p.name) + '</b>.' + (p.settings ? " Goals and closed deals come back too." : "") + ' Contacts with the same ID are replaced by the backup.</p><div class="row"><button class="btn primary" type="button" data-act="restorego">Restore ' + p.rows.length + ' contacts</button><button class="btn" type="button" data-act="restorecancel">Cancel</button></div>' + err;
    return '<label class="btn" style="text-align:center;cursor:pointer">Choose a backup file<input id="restoreFile" type="file" accept=".json,application/json" hidden></label><p class="note" style="margin:0">Use a .json backup from Download backup, or an update file from Claude.</p>' + err;
  }
  function readRestore(file) {
    S.restoreError = "";
    if (!file) return;
    var fr = new FileReader();
    fr.onerror = function () { S.restoreError = "Could not read that file."; render(); };
    fr.onload = function () {
      try {
        var j = JSON.parse(String(fr.result || ""));
        if (j && j.format === "closing-desk-patch" && Array.isArray(j.patches)) {
          var items = j.patches.filter(function (x) { return x && typeof x.id === "string" && x.fields && typeof x.fields === "object" && !Array.isArray(x.fields) && S.contacts.has(x.id); }).map(function (x) { var f = Object.assign({}, x.fields); delete f.id; return { id: x.id, fields: f, label: x.label || "" }; });
          if (!items.length) throw new Error("None of these updates match your contacts.");
          S.pendingRestore = { patch: true, name: file.name, items: items, missing: j.patches.length - items.length, rows: items, settings: null };
          render(); return;
        }
        var rows = Array.isArray(j) ? j : (j && Array.isArray(j.contacts) ? j.contacts : null);
        if (!rows) throw new Error("This does not look like a Realtor OS backup.");
        rows = rows.filter(function (r) { return r && typeof r === "object" && typeof r.id === "string" && r.id; });
        if (!rows.length) throw new Error("No contacts found in that file.");
        var ids = {}; rows = rows.filter(function (r) { if (ids[r.id]) return false; ids[r.id] = 1; return true; });
        S.pendingRestore = { name: file.name, rows: rows, settings: (j && !Array.isArray(j) && j.settings && typeof j.settings === "object") ? j.settings : null };
      } catch (e) { S.restoreError = (e && e.message) || "Could not read that file."; S.pendingRestore = null; }
      render();
    };
    fr.readAsText(file);
  }
  function runRestore() {
    var p = S.pendingRestore; if (!p || S.restoring || !S.user) return;
    if (p.patch) {
      S.pendingRestore = null; S.restoreError = "";
      saveMany(p.items.map(function (it) { return [it.id, it.fields]; })).then(function () { toast("Applied " + p.items.length + " updates"); }, function () { S.pendingRestore = p; scheduleRender(); });
      return;
    }
    S.restoreError = ""; S.restoring = { done: 0, total: p.rows.length }; render();
    Store.bulkPut(p.rows, function (d, t) { S.restoring = { done: d, total: t }; scheduleRender(); }).then(function () {
      return p.settings ? Store.putSettings(Object.assign({}, DEFAULT_SETTINGS, p.settings)) : null;
    }).then(function () {
      S.restoring = null; S.pendingRestore = null; toast("Restored " + p.rows.length + " contacts"); return reload();
    }).catch(function (e) {
      S.restoring = null; S.restoreError = "Restore stopped: " + ((e && e.message) || "unknown error") + ". Nothing was lost. Tap Restore to try again."; scheduleRender();
    });
  }

  /* ---------- Moments: birthdays and home anniversaries ---------- */
  function mmdd(v) { var m = /(\d\d)-(\d\d)$/.exec(v || ""); return m ? m[1] + "-" + m[2] : ""; }
  function isLeap(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }
  function occ(md, y) { if (md === "02-29" && !isLeap(y)) md = "02-28"; return y + "-" + md; }
  function closeDateOf(c) {
    var best = c.closeDate || "";
    (S.settings.deals || []).forEach(function (d) { if (d.contact === c.id && d.date && d.date > best) best = d.date; });
    return best;
  }
  function moments() {
    var t = today(), y = Number(t.slice(0, 4)), lo = addDays(t, -3), hi = addDays(t, 7), out = [];
    all().forEach(function (c) {
      if (c.stage === "Dead") return;
      var done = c.moments || [], b = mmdd(c.birthday), cd = closeDateOf(c), cm = mmdd(cd), cy = Number(String(cd).slice(0, 4));
      [y - 1, y, y + 1].forEach(function (yy) {
        if (b) { var d = occ(b, yy); if (d >= lo && d <= hi && done.indexOf("b" + yy) < 0) out.push({ c: c, kind: "birthday", date: d, key: "b" + yy, years: 0 }); }
        (c.family || []).forEach(function (f) {
          var fb = mmdd(f.birthday); if (!fb) return;
          var d3 = occ(fb, yy); if (d3 >= lo && d3 <= hi && done.indexOf("f" + f.id + yy) < 0) out.push({ c: c, kind: "familybday", date: d3, key: "f" + f.id + yy, years: 0, fam: f });
        });
        if (cm && yy - cy >= 1) { var d2 = occ(cm, yy); if (d2 >= lo && d2 <= hi && done.indexOf("a" + yy) < 0) out.push({ c: c, kind: "anniversary", date: d2, key: "a" + yy, years: yy - cy }); }
      });
    });
    return out.sort(function (a, b) { return a.date.localeCompare(b.date) || byPriority(a.c, b.c); });
  }
  function momentLabel(m) {
    var when = m.date === today() ? "today" : (m.date < today() ? "missed " + fdate(m.date) : fdate(m.date));
    if (m.kind === "familybday") return m.fam.name + "'s birthday" + (m.fam.rel ? " (" + m.fam.rel.toLowerCase() + ")" : "") + ", " + when;
    return m.kind === "birthday" ? "Birthday, " + when : m.years + "-year home anniversary, " + when;
  }
  function momentRow(m) {
    var c = m.c, msg = m.kind === "familybday"
      ? "Hi " + greetName(c) + ", it's Shivam. I remembered " + m.fam.name + "'s birthday " + (m.date === today() ? "is today" : (m.date < today() ? "was on " : "is on ") + fdate(m.date)) + ". Please pass along my warmest wishes!"
      : fillMsg(tplById(m.kind).body, c, { years: m.years });
    return '<div class="mrow"><button class="main" type="button" data-open="' + esc(c.id) + '"><span class="nm">' + esc(nm(c)) + '</span><span class="ln"><span>' + esc(momentLabel(m)) + "</span></span></button>" +
      (c.phone ? '<a class="lnk" href="' + esc(waUrl(c, msg)) + '" target="_blank" rel="noopener">WhatsApp</a>' : "") +
      '<button class="lnk ghost" type="button" data-act="momentdone" data-id="' + esc(c.id) + '" data-key="' + esc(m.key) + '" data-kind="' + esc(m.kind) + '" data-name="' + esc(m.fam ? m.fam.name : "") + '">Done</button></div>';
  }
  function momentsCard() {
    var ms = moments(); if (!ms.length) return "";
    var shown = ms.slice(0, 8);
    return '<div class="card" style="margin-bottom:12px"><div class="sec" style="margin:0 0 4px"><h2>Moments this week</h2><span class="meta num">' + ms.length + '</span></div>' + shown.map(momentRow).join("") + (ms.length > shown.length ? '<p class="note" style="margin:8px 0 0">' + (ms.length - shown.length) + " more coming up</p>" : "") + '<p class="note" style="margin:8px 0 0">Tap Done after you send. Add birthdays and closing dates inside a contact.</p></div>';
  }
  /* ---------- Real Estate OS: reached counter, shared with the Tasks page (tasks.html) ----------
     The counting rules live in osstats.js so Today here and Tasks always agree. */
  function osStats() {
    var s = window.CDStats.compute(all(), today());
    s.goalYear = S.settings.goalYear; s.dealsListings = dealCount("listing"); s.dealsBuyers = dealCount("buyer");
    s.goalListings = S.settings.listingsGoal; s.goalBuyers = S.settings.buyersGoal;
    return s;
  }
  function osText(s) {
    var n = function (x) { return Number(x).toLocaleString("en-CA"); };
    return "Realtor OS numbers (" + fdate(today()) + "): " + n(s.reached) + " of " + n(s.contacts) + " contacts reached (" + s.pct + "%), " + n(s.left) + " left. Today: " + s.touchesToday + " calls or messages, " + s.emailsToday + " mass emails sent, " + s.dueToday + " due. Consent recorded: " + n(s.consented) + ". " + s.goalYear + ": listings " + s.dealsListings + " of " + s.goalListings + ", buyers " + s.dealsBuyers + " of " + s.goalBuyers + ".";
  }
  /* ---------- Buyer profile + match ---------- */
  /* Home prices the way they are said: 500 means $500,000 and 1.2 means $1,200,000. */
  function homePrice(n) { n = Number(n) || 0; return n <= 0 ? "" : Math.round(n < 20 ? n * 1000000 : n < 10000 ? n * 1000 : n); }
  function money(v) {
    var t = String(v == null ? "" : v).toLowerCase().replace(/[$,\s]/g, ""), m = /^(\d*\.?\d+|\d+\.)(k|m)?/.exec(t); if (!m) return "";
    return m[2] ? Math.round(parseFloat(m[1]) * (m[2] === "k" ? 1000 : 1000000)) || "" : homePrice(parseFloat(m[1]));
  }
  /* Both price boxes together. "500-650k" typed into one box fills both. */
  function priceRange(a, b) {
    var r = /^\s*\$?([\d.,]+)\s*([km]?)\s*(?:-|\u2013|to)\s*\$?([\d.,]+)\s*([km]?)\s*$/i.exec(String(a || "").trim() || String(b || ""));
    return r && !(String(a || "").trim() && String(b || "").trim()) ? { min: money(r[1] + (r[2] || r[4])), max: money(r[3] + r[4]) } : { min: money(a), max: money(b) };
  }
  /* Short only when nothing is lost: $500k, $1.25M, but $549,900 in full. */
  function fmtMoney(n) { n = homePrice(n); if (!n) return ""; return n >= 1000000 && n % 10000 === 0 ? "$" + n / 1000000 + "M" : n % 1000 === 0 && n < 1000000 ? "$" + n / 1000 + "k" : "$" + n.toLocaleString("en-CA"); }
  function budgetText(b) { b = b || {}; return b.min && b.max ? fmtMoney(b.min) + " to " + fmtMoney(b.max) : (b.max ? "up to " + fmtMoney(b.max) : (b.min ? "from " + fmtMoney(b.min) : "no budget yet")); }
  function areaHit(areas, area) {
    var a = String(area || "").toLowerCase().trim(); if (!a) return false;
    return String(areas || "").toLowerCase().split(/[,;\/]+/).some(function (tk) { tk = tk.trim(); return tk.length >= 3 && (tk.indexOf(a) >= 0 || a.indexOf(tk) >= 0); });
  }
  function hasProfile(c) { var b = c.buy || {}; return !!(b.min || b.max || b.areas || (b.types || []).length) || c.kind === "buyer" || c.kind === "investor"; }
  function matchBuyers(q) {
    var out = [], skipped = 0;
    all().forEach(function (c) {
      if (c.stage === "Dead") return;
      var ps = sides(c).filter(hasProfile), n0 = out.length; if (!ps.length) return;
      ps.forEach(function (c) { var b = c.buy || {}, score = 0, why = [], bad = false;
      if (q.price) {
        if (b.max && q.price > homePrice(b.max) * 1.05) bad = true;
        else if (b.min && q.price < homePrice(b.min) * 0.8) bad = true;
        else if (b.max || b.min) { score += 3; why.push("budget fits"); } else why.push("no budget on file");
      }
      if (q.type) {
        if ((b.types || []).length) { if (b.types.indexOf(q.type) >= 0) { score += 2; why.push(q.type.toLowerCase()); } else bad = true; } else why.push("no type on file");
      }
      if (q.beds && b.beds && Number(b.beds) > q.beds) bad = true;
      if (bad) return;
      if (q.area) { if (b.areas) { if (areaHit(b.areas, q.area)) { score += 3; why.push("area match"); } else why.push("different area"); } else why.push("no area on file"); }
      if (b.pre === "Approved") { score += 1; why.push("pre-approved"); }
      if (b.time === "Now") { score += 1; why.push("ready now"); }
      if (c.temp === "hot") score += 1;
      out.push({ c: c, score: score, why: why }); });
      if (out.length === n0) skipped++; else if (out.length > n0 + 1) out = out.slice(0, n0).concat(out.slice(n0).sort(function (a, b) { return b.score - a.score; })[0]); /* one row per person */
    });
    out.sort(function (a, b) { return b.score - a.score || byPriority(a.c, b.c); });
    return { rows: out, skipped: skipped };
  }
  function openMatch() {
    $("#sheetHost").innerHTML = '<div class="veil" id="veil"><div class="sheet" role="dialog" aria-modal="true" aria-label="Match buyers"><div class="sheet-top"><h2>Match buyers</h2><button class="btn" type="button" data-act="closesheet">Close</button></div><div class="stack">' +
      '<p class="note" style="margin:0">Enter the home. You get the buyers whose profile fits it. Only buyers with a profile show up, so fill profiles in as you talk to people.</p>' +
      '<div class="two"><label>Price ($)<input class="field num" id="mPrice" inputmode="numeric" placeholder="650000"></label><label>Community<input class="field" id="mArea" placeholder="Cranston"></label></div>' +
      '<div class="two"><label>Home type<select class="field" id="mType"><option value="">Any</option>' + BTYPES.map(function (t) { return "<option>" + esc(t) + "</option>"; }).join("") + '</select></label><label>Bedrooms<select class="field" id="mBeds"><option value="">Any</option>' + [1, 2, 3, 4, 5].map(function (n) { return "<option>" + n + "</option>"; }).join("") + '</select></label></div>' +
      '<div id="mResults"></div></div></div></div>';
    $("#veil").addEventListener("click", function (e) { if (e.target.id === "veil") closeSheet(); });
    S.sheetId = "__match"; renderMatchResults();
  }
  function renderMatchResults() {
    var host = $("#mResults"); if (!host) return;
    var q = { price: money($("#mPrice").value) || 0, area: $("#mArea").value.trim(), type: $("#mType").value, beds: Number($("#mBeds").value) || 0 };
    var r = matchBuyers(q), h = "";
    var anyProfile = all().some(function (c) { return sides(c).some(hasProfile); });
    if (!anyProfile) { host.innerHTML = '<div class="card empty"><p style="margin:0">No buyer profiles yet. Open a contact, tap Add buyer profile, and fill in budget, areas and home type.</p></div>'; return; }
    h += '<div class="sec" style="margin:4px 0"><h2 class="num">' + r.rows.length + (r.rows.length === 1 ? " buyer fits" : " buyers fit") + '</h2><span class="meta num">' + r.skipped + " ruled out</span></div>";
    h += r.rows.slice(0, 40).map(function (m) {
      var c = m.c, b = c.buy || {}, msg = fillMsg(tplById("listing-match").body, c, { community: q.area || c.city });
      return '<div class="mrow"><button class="main" type="button" data-open="' + esc(c.id) + '"><span class="nm">' + esc(nm(c)) + '</span><span class="ln">' + pill(c.temp) + "<span>" + esc(budgetText(b)) + "</span>" + (b.areas ? "<span>" + esc(b.areas) + "</span>" : "") + '</span><span class="why">' + esc(m.why.join(", ")) + "</span></button>" + (c.phone ? '<a class="lnk" href="' + esc(waUrl(c, msg)) + '" target="_blank" rel="noopener">WhatsApp</a>' : "") + "</div>";
    }).join("");
    if (r.rows.length > 40) h += '<p class="note">Showing the best 40.</p>';
    if (r.rows.length) h += '<p class="note">Check the home against each profile before you send. Say only what is true about the listing.</p>';
    host.innerHTML = h;
  }
  function buyFormHtml() {
    return '<div class="card stack"><div class="two"><label>Budget from ($)<input class="field num" id="buyMin" inputmode="numeric" placeholder="500000"></label><label>Budget up to ($)<input class="field num" id="buyMax" inputmode="numeric" placeholder="750000"></label></div>' +
      '<label>Areas<input class="field" id="buyAreas" placeholder="Cranston, Mahogany, Airdrie"></label>' +
      '<div><div class="lbl">Home type</div><div id="buyTypes"></div></div>' +
      '<div class="two"><label>Bedrooms (at least)<select class="field" id="buyBeds"><option value="">Any</option>' + [1, 2, 3, 4, 5].map(function (n) { return "<option>" + n + "</option>"; }).join("") + '</select></label><label>Timeline<select class="field" id="buyTime"><option value="">Not sure</option>' + BTIMES.map(function (t) { return "<option>" + esc(t) + "</option>"; }).join("") + "</select></label></div>" +
      '<div><div class="lbl">Pre-approval</div><div id="buyPre"></div></div>' +
      '<label>Note<textarea class="field" id="buyMust" rows="2" placeholder="Basement suite, 2-car garage, near a school"></textarea></label></div>';
  }
  function refreshBuy(c) {
    var host = $("#shBuy"); if (!host) return;
    var want = (c.buy || c.kind === "buyer" || c.kind === "investor") ? "form" : "button";
    if (host.dataset.mode !== want) { host.innerHTML = want === "form" ? buyFormHtml() : '<button class="btn" type="button" data-act="addbuy">Add buyer profile</button>'; host.dataset.mode = want; }
    if (want !== "form") return;
    var b = c.buy || {}, setv = function (id, v) { var el = $(id); if (el && el !== document.activeElement) el.value = v; };
    setv("#buyMin", homePrice(b.min)); setv("#buyMax", homePrice(b.max)); setv("#buyAreas", b.areas || ""); setv("#buyBeds", b.beds || ""); setv("#buyTime", b.time || ""); setv("#buyMust", b.must || "");
    $("#buyTypes").innerHTML = '<div class="chips" role="group" aria-label="Home type">' + BTYPES.map(function (v) { return '<button class="chip" type="button" data-set="btype" data-v="' + esc(v) + '" aria-pressed="' + ((b.types || []).indexOf(v) >= 0 ? "true" : "false") + '">' + esc(v) + "</button>"; }).join("") + "</div>";
    $("#buyPre").innerHTML = chips("bpre", BPRE, b.pre || "");
  }
  function refreshFamily(c) {
    var host = $("#shFamily"); if (!host) return;
    var fam = c.family || [], sig = JSON.stringify(fam);
    if (host.dataset.sig === sig && host.firstChild !== null) return;
    host.dataset.sig = sig;
    host.innerHTML = fam.length ? fam.map(function (f) {
      return '<div class="famrow" data-fid="' + esc(f.id) + '"><input class="field" data-fam="name" aria-label="Name" value="' + esc(f.name) + '"><select class="field" data-fam="rel" aria-label="Relationship">' + FAMRELS.map(function (r) { return "<option" + (r === f.rel ? " selected" : "") + ">" + esc(r) + "</option>"; }).join("") + '</select><input class="field" data-fam="bday" type="date" aria-label="Birthday" value="' + (mmdd(f.birthday) ? "2000-" + mmdd(f.birthday) : "") + '"><button class="btn small danger" type="button" data-act="delfam" data-fid="' + esc(f.id) + '">Remove</button></div>';
    }).join("") : '<span class="note">No family added yet.</span>';
  }
  function readBuy(c) {
    var b = Object.assign({}, c.buy || {}); b.types = (b.types || []).slice();
    var pr = priceRange($("#buyMin").value, $("#buyMax").value); b.min = pr.min; b.max = pr.max; b.areas = $("#buyAreas").value.trim(); b.beds = $("#buyBeds").value; b.time = $("#buyTime").value; b.must = $("#buyMust").value.trim();
    if (b.pre == null) b.pre = "";
    return b;
  }

  /* ---------- Scorecard ---------- */
  var FUNNEL_MTG = ["Consult set", "CMA", "Searching", "Listed", "Under contract", "Closed", "Past client", "Meeting set", "Active"];
  function periodStart() { var p = S.period || "90"; return p === "all" ? "0000-00-00" : addDays(today(), -Number(p)); }
  function scoreRows() {
    var start = periodStart(), rows = {}, byId = {};
    function row(s) { s = s || "Unknown"; return rows[s] || (rows[s] = { source: s, leads: 0, mtg: 0, deals: 0, spend: 0 }); }
    all().forEach(function (c) {
      byId[c.id] = c;
      if (c.added && c.added >= start) { var r = row(c.source); r.leads++; if (sides(c).some(function (s) { return FUNNEL_MTG.indexOf(s.stage) >= 0; })) r.mtg++; }
    });
    (S.settings.deals || []).forEach(function (d) { if (d.date >= start) row(byId[d.contact] && byId[d.contact].source).deals++; });
    (S.settings.spend || []).forEach(function (x) { if (x.date >= start) row(x.source).spend += Number(x.amount) || 0; });
    return Object.keys(rows).map(function (k) { return rows[k]; }).sort(function (a, b) { return b.leads - a.leads || b.spend - a.spend; });
  }
  function dollars(n) { return "$" + Math.round(n).toLocaleString("en-CA"); }
  function reachedLine() { var s = osStats(), n = function (x) { return Number(x).toLocaleString("en-CA"); }; return s.contacts ? '<div class="row" style="justify-content:space-between"><span class="muted">Contacts reached at least once</span><b class="num">' + n(s.reached) + " of " + n(s.contacts) + "</b></div>" : ""; }
  function scorecardCard() {
    var rows = scoreRows(), p = S.period || "90", sp = (S.settings.spend || []).slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); }).slice(0, 5);
    var h = '<div class="card stack" style="margin-bottom:12px"><h2>Scorecard</h2>' + reachedLine() + '<div class="chips" role="group" aria-label="Period">' + [["30", "30 days"], ["90", "90 days"], ["all", "All time"]].map(function (x) { return '<button class="chip" type="button" data-act="period" data-v="' + x[0] + '" aria-pressed="' + (p === x[0] ? "true" : "false") + '">' + x[1] + "</button>"; }).join("") + "</div>";
    if (rows.length) {
      h += '<div class="tbl"><table class="rh"><tr><th>Source</th><th>Leads</th><th>Mtgs</th><th>Deals</th><th>Spend</th><th>Per lead</th></tr>' + rows.map(function (r) {
        return "<tr><td>" + esc(r.source) + '</td><td class="num">' + r.leads + '</td><td class="num">' + r.mtg + '</td><td class="num">' + r.deals + '</td><td class="num">' + (r.spend ? dollars(r.spend) : "") + '</td><td class="num">' + (r.spend && r.leads ? dollars(r.spend / r.leads) : "") + "</td></tr>";
      }).join("") + "</table></div>";
    } else h += '<p class="note" style="margin:0">No leads, deals or spend in this period yet. Leads count from the date they were added.</p>';
    h += '<div class="lbl">Log ad spend</div><div class="two"><label>Source<select class="field" id="spSource">' + SOURCES.map(function (x) { return "<option" + (x === "Meta Ads" ? " selected" : "") + ">" + esc(x) + "</option>"; }).join("") + '</select></label><label>Amount ($)<input class="field num" id="spAmount" inputmode="decimal" placeholder="150"></label></div><div class="row"><input class="field" style="width:auto" id="spDate" type="date" value="' + today() + '"><button class="btn small" type="button" data-act="addspend">Add spend</button></div>';
    if (sp.length) h += sp.map(function (x) { return '<div class="row" style="justify-content:space-between"><span>' + esc(x.source) + ' <span class="muted num">' + esc(fdate(x.date)) + '</span></span><span class="row"><b class="num">' + dollars(x.amount) + '</b><button class="btn small danger" type="button" data-act="delspend" data-id="' + esc(x.id) + '">Remove</button></span></div>'; }).join("");
    return h + "</div>";
  }

  /* ---------- Today ---------- */
  function dealCount(type) { var y = String(S.settings.goalYear); return (S.settings.deals || []).filter(function (d) { return d.type === type && String(d.date || "").slice(0, 4) === y; }).length; }
  function reachRow(c) {
    var out = "";
    if (c.phone) {
      var d = c.phone.replace(/\D/g, "");
      out += '<span class="phone">' + esc(fphone(c.phone)) + '</span><button class="lnk ghost" type="button" data-act="copy" data-v="' + esc(c.phone) + '">Copy</button><a class="lnk" href="tel:' + esc(c.phone) + '">Call</a><a class="lnk" href="' + esc(waUrl(c, defaultMsg(c))) + '" target="_blank" rel="noopener">WhatsApp</a>';
    }
    if (c.email) out += '<span class="phone">' + esc(c.email) + '</span><button class="lnk ghost" type="button" data-act="copy" data-v="' + esc(c.email) + '">Copy</button><a class="lnk ghost" href="mailto:' + esc(c.email) + '">Email</a>';
    if (!out) out = '<span class="note">No phone or email yet</span>';
    return out;
  }
  /* One slim row: the name, then the type and the status. Tap it and the action modal opens. */
  var CHEV = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
  function crow(c, kind) {
    var isDue = kind === "due", t = today();
    var right = isDue ? dueShort(c) : (!c.stage || c.stage === "New" ? '<span class="newtag">New</span>' : (c.next && c.next <= t ? dueShort(c) : ""));
    return (isDue ? '<article class="due crow">' : '<div class="lead crow">') +
      '<button class="crow-b" type="button" data-act="act" data-id="' + esc(c.id) + '" aria-haspopup="dialog">' + avatar(c) +
      '<span class="ct"><span class="nm">' + esc(nm(c)) + '</span><span class="ln"><span>' + esc(kindLabel(c)) + '</span><span class="sep" aria-hidden="true">&middot;</span><span>' + esc(stageLabel(c)) + "</span></span></span>" +
      '<span class="cr">' + right + '</span><span class="cv">' + CHEV + "</span></button>" + (isDue ? "</article>" : "</div>");
  }
  /* Clients has two views: who is due today, and everyone. */
  function clientsSeg(cur) {
    return '<div class="clseg" role="group" aria-label="Clients view"><button type="button" data-act="gotab" data-v="today" aria-pressed="' + (cur === "today") + '">Due</button><button type="button" data-act="gotab" data-v="lists" aria-pressed="' + (cur === "lists") + '">Everyone</button></div>';
  }
  /* ---------- Spread a backlog of follow-ups over the next working days ---------- */
  var CU_PER = 17;
  function isWorkday(ymd) { var p = ymd.split("-").map(Number), wd = new Date(p[0], p[1] - 1, p[2]).getDay(), md = ymd.slice(5); return wd !== 0 && md !== "12-25" && md !== "12-26"; }
  function nextWorkdays(from, n) { var out = [], d = from; while (out.length < n) { if (isWorkday(d)) out.push(d); d = addDays(d, 1); } return out; }
  /* Hottest first, then the most recently due. */
  function catchupList() {
    var t = today();
    return all().filter(function (c) { return c.stage !== "Dead" && c.next && c.next <= t; }).sort(function (a, b) {
      var x = TEMPS.indexOf(a.temp), y = TEMPS.indexOf(b.temp); x = x < 0 ? 9 : x; y = y < 0 ? 9 : y;
      return x - y || (b.next || "").localeCompare(a.next || "") || nm(a).localeCompare(nm(b));
    });
  }
  /* Spread these out: everyone due now gets a new follow-up date, N a day over the next working days, hottest first.
     Only the next date changes. Nothing is logged as a touch. */
  function spreadPlan(n) {
    var l = catchupList(), days = nextWorkdays(today(), Math.ceil(l.length / n) || 1), out = [];
    l.forEach(function (c, i) { out.push([c.id, days[Math.floor(i / n)]]); });
    return out;
  }
  function openSpread() {
    var l = catchupList(); if (!l.length) return;
    var def = S.cuPer || S.settings.dailyCap || CU_PER;
    S.sheetId = "__spread";
    $("#sheetHost").innerHTML = '<div class="veil" id="veil"><div class="sheet" role="dialog" aria-modal="true" aria-label="Spread these out"><div class="sheet-top"><h2>Spread ' + l.length + ' follow-ups</h2><button class="btn" type="button" data-act="closesheet">Close</button></div>' +
      '<div class="stack"><label>How many a day<input class="field num" id="cuPer" type="number" min="1" max="200" value="' + def + '"></label>' +
      '<div class="note">Hottest people get the earliest days. Mon to Sat only, Dec 25 and 26 off. Only the follow-up date changes.</div><div id="cuPrev"></div>' +
      '<button class="btn primary" type="button" data-act="cuspreadgo">Save these dates</button></div></div></div>';
    $("#veil").addEventListener("click", function (e) { if (e.target.id === "veil") closeSheet(); });
    $("#cuPer").addEventListener("input", spreadPreview);
    spreadPreview();
  }
  function spreadPreview() {
    var box = $("#cuPrev"); if (!box) return;
    var n = Math.max(1, Math.min(200, Math.round(Number(($("#cuPer") || {}).value)) || 1)), plan = spreadPlan(n), by = {};
    plan.forEach(function (x) { by[x[1]] = (by[x[1]] || 0) + 1; });
    var keys = Object.keys(by).sort(), last = keys[keys.length - 1];
    box.innerHTML = '<table class="rh"><tr><th>Day</th><th>People</th></tr>' + keys.map(function (d) { return "<tr><td>" + esc(fdate(d)) + '</td><td class="num">' + by[d] + "</td></tr>"; }).join("") + "</table>" +
      '<div class="note num">' + keys.length + (keys.length === 1 ? " day" : " days") + ", done by " + esc(fdate(last)) + ".</div>";
  }
  function spreadGo() {
    var n = Math.max(1, Math.min(200, Math.round(Number(($("#cuPer") || {}).value)) || 1)), plan = spreadPlan(n), jobs = [];
    plan.forEach(function (x) { var c = person(x[0]); if (c && c.next !== x[1]) jobs.push([x[0], { next: x[1] }]); });
    S.cuPer = n; closeSheet(); toast("Saving " + jobs.length + " dates...");
    saveMany(jobs).then(function () { toast("Spread out: " + n + " a day"); }, function () {});
  }

  function renderToday() {
    var due = dueList(), cap = S.settings.dailyCap || 15, shown = S.showAllDue ? due : due.slice(0, cap), h = clientsSeg("today");
    /* tdgrid: one column on a phone; the list and the Spotlight Card side by side on a laptop */
    var wideSpot = spotOn(), spot = wideSpot ? spotWho() : spotNext(), lead = !wideSpot && spot;
    h += '<div class="tdgrid' + (wideSpot && spot ? " spot" : "") + '"><div class="tdmain">';
    if (lead) h += spotCard(lead);
    if (due.length) {
      h += '<section class="csec" id="dueSec" aria-label="Due"><div class="sec"><h2>Due today</h2><span class="row"><span class="meta num">' + due.length + (due.length === 1 ? " person" : " people") + "</span>" + (due.length > cap ? '<button class="btn small" type="button" data-act="cuspread">Spread out</button>' : "") + "</span></div><div class=\"clist\">" + shown.filter(function (c) { return !lead || c.id !== lead.id || shown.length === 1; }).map(function (c) { return crow(c, "due"); }).join("") + "</div></section>";
      if (due.length > shown.length) h += '<p class="more"><button type="button" data-act="showall">Show all ' + due.length + " due</button> (your daily list is capped at " + cap + ")</p>";
    } else {
      var up = all().filter(function (c) { return c.stage !== "Dead" && c.next; }).sort(function (a, b) { return a.next.localeCompare(b.next) || byPriority(a, b); }).slice(0, 8);
      h += '<div class="card empty"><h2>Nothing due today</h2><p>Your next follow-ups are below. They appear here on their date.</p></div>';
      if (up.length) h += '<div class="sec"><h2>Coming up</h2><span class="meta">next ' + up.length + "</span></div><div>" + up.map(function (c) { return listRow(c, false); }).join("") + "</div>";
    }
    h += momentsCard();
    h += "</div>" + (wideSpot && spot ? '<div class="spotcol" id="spotHere"></div>' : "") + "</div>";
    /* The card itself is kept across redraws, so a note you are typing is never lost. */
    var ae = document.activeElement, keep = ae && spotEl && spotEl.contains(ae) ? ae : null, rowId = ae && ae.classList && ae.classList.contains("crow-b") ? ae.dataset.id : "";
    var at = keep && keep.tagName === "INPUT" ? [keep.selectionStart, keep.selectionEnd] : null;
    $("#view").innerHTML = h;
    if (wideSpot && spot) {
      paintSpot();
      if (keep && spotEl.contains(keep)) { keep.focus({ preventScroll: true }); if (at) try { keep.setSelectionRange(at[0], at[1]); } catch (e) {} }
      else if (rowId) document.querySelectorAll("#view .crow-b").forEach(function (b) { if (b.dataset.id === rowId) b.focus({ preventScroll: true }); });
    }
  }

  /* ---------- Pipeline ---------- */
  function allSides() { return all().reduce(function (a, c) { return a.concat(sides(c)); }, []); }
  function alsoText(c) {
    var con = person(cidOf(c)), o = con ? sides(con).filter(function (s) { return s.id !== c.id && live(s); }) : [], same = o.filter(function (s) { return pipeOf(s) === pipeOf(c); }).length;
    return o.length ? (same ? same + 1 + " deals" : "also " + (pipeOf(c) === "seller" ? "buying" : "selling")) : "";
  }
  function pipeCard(c) {
    var p = pipeOf(c);
    var b = c.buy || {}, extra = p === "seller" ? sellerLine(c) : colOf(c) === "Under contract" && c.deal ? c.deal.address + (waived(c) ? "" : " · conditions pending") : (p === "buyer" && (b.min || b.max) ? budgetText(b) : (c.kind === "investor" ? "investor" : ""));
    return '<div class="pc" data-id="' + esc(c.id) + '">' +
      '<button class="main" type="button" aria-describedby="pipeHow" data-open="' + esc(c.id) + '"><span class="nm">' + esc(nm(c)) + '</span><span class="ln">' + pill(c.temp) + "<span>" + esc(c.next ? fdate(c.next) : "no date") + "</span>" + (extra ? "<span>" + esc(extra) + "</span>" : "") + (alsoText(c) ? '<span class="also">' + esc(alsoText(c)) + "</span>" : "") + "</span></button></div>";
  }
  document.addEventListener("toggle", function (e) { if (e.target && e.target.id === "unsBox") S.unsOpen = e.target.open; }, true);
  function unsortedList() {
    return all().filter(function (c) { return !pipeOf(c) && ["New", "Contacted", "Meeting set", "Active", "Under contract", "Closed"].indexOf(c.stage || "New") >= 0; }).sort(byPriority);
  }
  function unsortedCard() {
    var l = unsortedList(); if (!l.length) return "";
    var lim = S.pipeMore.__uns || 3, shown = l.slice(0, lim);
    /* Folded by default so the board is the first thing you see. */
    return '<details class="card uns" id="unsBox"' + (S.unsOpen ? " open" : "") + '><summary><b>Needs a type</b><span class="meta num">' + l.length + '</span></summary><p class="note" style="margin:0 0 4px">Tap Buyer or Seller to put them on a board.</p>' +
      shown.map(function (c) {
        return '<div class="mrow"><button class="main" type="button" data-open="' + esc(c.id) + '"><span class="nm">' + esc(nm(c)) + '</span><span class="ln">' + pill(c.temp) + "<span>" + esc(stageLabel(c)) + "</span>" + (c.source ? "<span>" + esc(c.source) + "</span>" : "") + '</span></button><button class="lnk" type="button" data-act="settype" data-id="' + esc(c.id) + '" data-v="buyer">Buyer</button><button class="lnk ghost" type="button" data-act="settype" data-id="' + esc(c.id) + '" data-v="seller">Seller</button></div>';
      }).join("") +
      (l.length > shown.length ? '<div class="more"><button type="button" data-act="pipemore" data-stage="__uns">Show more</button> <span class="num">(' + (l.length - shown.length) + " hidden)</span></div>" : "") + "</details>";
  }
  function renderPipeline() {
    if (window.BOARD && window.BOARD.busy()) return; /* never redraw under a card being dragged; it redraws when you let go */
    var p = S.pipe === "seller" ? "seller" : "buyer", def = PIPES[p], by = {}, counts = { buyer: 0, seller: 0 };
    def.stages.forEach(function (s) { by[s] = []; });
    allSides().forEach(function (c) { var q = pipeOf(c), col = colOf(c); if (col) { counts[q]++; if (q === p) by[col].push(c); } });
    var h = '<div class="seg" role="group" aria-label="Pipeline">' + ["buyer", "seller"].map(function (k) {
      return '<button type="button" class="segb" data-act="pipe" data-v="' + k + '" aria-pressed="' + (k === p) + '">' + PIPES[k].label + ' <span class="num">' + counts[k] + "</span></button>";
    }).join("") + '<button class="btn small primary" type="button" data-act="pickopen">Add people</button></div>';
    h += unsortedCard();
    h += counts[p] ? '<p class="note" id="pipeHow"><span class="mo">Drag a card to move it.</span><span class="to">Hold a card, then drag it.</span> Tap to open.</p>' : '<p class="note"><strong>No ' + def.noun + ' on this board yet.</strong> Tap Add people and pick them from your contacts. They start in Cold.</p>';
    h += '<div class="board" data-pipe="' + p + '">';
    def.stages.forEach(function (s, i) {
      var lst = by[s].sort(byPriority), lim = S.pipeMore[p + s] || 25, shown = lst.slice(0, lim);
      h += '<section class="col" data-stage="' + esc(s) + '" aria-label="' + esc(stName(p, s)) + '"><h3>' + esc(stName(p, s)) + "<span class=\"num\">" + lst.length + '</span></h3><div class="hint">' + esc(def.hints[i]) + "</div>";
      h += shown.length ? shown.map(pipeCard).join("") : '<div class="note bd-empty" style="padding:6px 4px">Empty</div>';
      if (lst.length > shown.length) h += '<div class="more"><button type="button" data-act="pipemore" data-stage="' + esc(p + s) + '">Show 25 more</button> <span class="num">(' + (lst.length - shown.length) + " hidden)</span></div>";
      h += "</section>";
    });
    startTasks();
    var old = document.querySelector("#view .board"), same = old && old.dataset.pipe === p && window.BOARD, was = same ? window.BOARD.rects() : null, left = same ? old.scrollLeft : 0, foc = same && document.activeElement && document.activeElement.closest(".board .pc[data-id]"), focId = foc ? foc.dataset.id : "";
    $("#view").innerHTML = h + "</div>";
    if (same) { var nb = document.querySelector("#view .board"); nb.style.scrollSnapType = "none"; nb.scrollLeft = left; if (focId) { var fx = nb.querySelector('.pc[data-id="' + CSS.escape(focId) + '"] .main'); if (fx) fx.focus({ preventScroll: true }); } window.BOARD.slide(was); requestAnimationFrame(function () { nb.style.scrollSnapType = ""; }); }
  }
  function moveCard(id, stage) {
    var c = person(id), p = c && pipeOf(c); if (!p || !colOf(c)) return;
    if (stage === colOf(c)) return;
    if (stage !== "Past client" && PIPES[p].stages.indexOf(stage) < 0) return;
    if (askFor(c, stage)) { openAsk(id, stage); return; }
    commitMove(id, stage);
  }
  /* Saves the new stage together with whatever the pop-up collected, in one go. Undo puts all of it back. */
  function commitMove(id, stage, more, undoMore) {
    var c = person(id), f = Object.assign({ stage: stage }, more || {}), was = {}; if (!c) return;
    if (stage === "Closed" && !otherLive(c)) f.next = addDays(today(), 14);
    if (stage === "Under contract" && c.stage === "Closed" && c.deal && c.deal.closed && !more) { /* reopened: stop counting it until it closes again */
      var old = (S.settings.deals || []).filter(function (d) { return d.id === c.deal.rec; })[0];
      f.deal = Object.assign({}, c.deal, { closed: "", rec: "" });
      if (old) { dropDeal(old.id); undoMore = function () { saveSettings({ deals: (S.settings.deals || []).concat([old]) }); }; }
    }
    if (stage === "Under contract" && c.stage === "Closed" && !more && c.offers) f.offers = c.offers.map(function (o) { return o.lst === lstId(c) && o.st === "sold" ? Object.assign({}, o, { st: "pending", end: "" }) : o; });
    Object.keys(f).forEach(function (k) { was[k] = c[k] === undefined ? null : c[k]; });
    save(id, f);
    toast(nm(c) + " moved to " + stName(pipeOf(c), stage) + ".", function () { save(id, was); if (undoMore) undoMore(); });
  }

  /* ---------- the questions a move asks ----------
     Cold to Engaged (buyers): price range, type of home, a note. Saved in the Buyer profile (c.buy).
     Into Under contract: address, resale or pre-con, conditions, closing date (c.deal), and sub-tasks.
     The sub-tasks are one real task in Tasks and on Home, so a tick there or in the profile is the same tick. */
  var TD = window.TDAY, COND = "Get conditions waived", AGREE = "Send Buyer's Agreement", A = null, tdOn = false;
  function askFor(c, stage) {
    if (!c) return ""; var p = pipeOf(c), col = colOf(c);
    if (p === "seller") {
      if (stage === col || (col === "Closed" && (stage === "Past client" || stage === "Under contract"))) return "";
      if (stage === "Closed") return c.deal && c.deal.closed && col !== "Listed" && col !== "Under contract" ? "" : "close";
      if (col === "Closed" || (col === "Under contract" && liveOffer(c))) return "fell";
      return stage === "Listed" ? "list" : stage === "Under contract" ? "offer" : "";
    }
    if (stage === "Closed") return c.deal && c.deal.closed ? "" : "close";
    if (stage === "Under contract") return col === "Closed" && c.deal ? "" : "deal";
    return p === "buyer" && (stage === "Engaged" || stage === "Searching") && (col === "Cold" || !col) ? "want" : "";
  }
  function startTasks() {
    if (tdOn || !TD || !S.user) return; tdOn = true;
    TD.on(function (kind) { if (kind !== "cal" && (S.tab === "pipeline" || S.sheetId)) scheduleRender(); }); TD.start();
  }
  function dealTask(c) { var id = c && c.deal && c.deal.task; return id && TD ? TD.own().filter(function (t) { return t.id === id; })[0] || null : null; }
  function waived(c) { var t = dealTask(c), s = t && (t.subs || []).filter(function (x) { return x.title === COND; })[0]; return s ? !!s.done : (c.deal || {}).cond === "waived"; }
  function pick(name, list, cur) { return '<div class="chips" role="group" aria-label="' + esc(name) + '">' + list.map(function (x) { return '<button class="chip" type="button" data-ask="' + esc(name) + '" data-v="' + esc(x[0]) + '" aria-pressed="' + ([].concat(cur).indexOf(x[0]) >= 0) + '">' + esc(x[1]) + "</button>"; }).join("") + "</div>"; }
  function dropDeal(rec) { saveSettings({ deals: (S.settings.deals || []).filter(function (d) { return d.id !== rec; }) }); }
  /* Dollars with cents: "12,500", "12.5k" and "$6.75" all work. NaN when it is not an amount, "" when empty. */
  function amount(v) { var t = String(v || "").toLowerCase().replace(/[$,\s]/g, ""), m; if (!t) return ""; m = /^(\d*\.?\d+|\d+\.)(k?)$/.exec(t); return m ? Math.round(parseFloat(m[1]) * (m[2] ? 1000 : 1) * 100) / 100 : NaN; }
  function cash(n) { n = Number(n) || 0; return (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-CA", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); }
  function spentTotal(list) { return Math.round((list || []).reduce(function (a, x) { return a + (Number(x.amt) || 0); }, 0) * 100) / 100; }
  var COSTS = ["Dinners", "Coffee", "Closing gift"];
  function costRow(x) { return '<div class="cost"><input class="field" data-cost="what" autocomplete="off" maxlength="60" aria-label="What it was for" placeholder="What for" value="' + esc(x.what || "") + '"><input class="field num" data-cost="amt" inputmode="decimal" autocomplete="off" aria-label="Amount in dollars" placeholder="$0" value="' + esc(x.amt || "") + '"></div>'; }
  function readCosts() { return [].map.call(document.querySelectorAll("#akCosts .cost"), function (el) { return { what: el.children[0].value.trim(), amt: amount(el.children[1].value), el: el.children[1] }; }); }
  function sumCosts() { $("#akTotal").textContent = "Total spent " + cash(spentTotal(readCosts())); }
  /* stage "" means: only edit the details, from the profile. */
  function openAsk(id, stage, back, only) {
    var c = person(id); if (!c) return; startTasks();
    var sell = pipeOf(c) === "seller", kind = only || (stage ? askFor(c, stage) : c.deal && c.deal.closed ? "close" : "deal"), who = c.first || nm(c), body, title;
    if (kind === "want") {
      var b = c.buy || {}; A = { kind: kind, types: (b.types || []).slice() };
      title = "What is " + who + " looking for?";
      body = '<div class="two"><label>Price from ($)<input class="field num" id="akMin" inputmode="decimal" autocomplete="off" placeholder="500k" value="' + esc(homePrice(b.min)) + '"></label><label>Price up to ($)<input class="field num" id="akMax" inputmode="decimal" autocomplete="off" placeholder="650k" value="' + esc(homePrice(b.max)) + '"></label></div><p class="note" id="akRange" style="margin:-8px 0 0" aria-live="polite"></p>' +
        '<div><div class="lbl">Type of home</div>' + pick("types", BTYPES.map(function (t) { return [t, t]; }), A.types) + "</div>" +
        '<label>Note<textarea class="field" id="akNote" rows="3" placeholder="Area, bedrooms, garage, basement suite, timing">' + esc(b.must || "") + "</textarea></label>";
    } else if (sellerAsk[kind]) { var sa = sellerAsk[kind](c, stage, who); title = sa.title; body = sa.body; }
    else if (kind === "close") {
      var x = c.deal || {}, rec = x.rec && (S.settings.deals || []).filter(function (r) { return r.id === x.rec; })[0], sp = (x.spent || []).slice();
      COSTS.forEach(function (n) { if (!sp.some(function (y) { return y.what === n; })) sp.push({ what: n }); });
      A = { kind: kind, type: rec ? rec.type : pipeOf(c) === "seller" ? "listing" : "buyer" };
      title = stage ? (sell ? who + "’s home is sold" : "Closing " + who + "’s deal") : "Closed deal";
      var home = x.address || (sell && c.listing && c.listing.address) || "", lo = sell && stage ? liveOffer(c) : null, lc = lo ? condsOf(lo) : [];
      A.needWaive = !!(sell && stage && (!lo || lc.length)); if (A.needWaive && lo && lc.every(function (q) { return q.done; })) A.waive = "yes";
      body = (home ? '<p class="note" style="margin:0">' + esc(home) + "</p>" : "") +
        '<label>' + (x.close && stage ? "Closing date: still right?" : "Closing date") + '<input class="field" id="akClose" type="date" value="' + esc(x.closed || x.close || today()) + '"></label>' +
        (A.needWaive ? '<div><div class="lbl">Conditions waived?</div>' + pick("waive", [["yes", "Yes"], ["no", "No"]], A.waive || "") + (lc.length ? '<p class="note" style="margin:6px 0 0">' + esc(lc.map(condText).join(" · ")) + "</p>" : "") + "</div>" : "") +
        '<label>Gross commission ($)<input class="field num" id="akGross" inputmode="decimal" autocomplete="off" placeholder="12,500" value="' + esc(x.gross || "") + '"></label>' +
        '<div><div class="lbl">What you spent on this deal</div><div id="akCosts">' + sp.map(costRow).join("") + '</div><div class="row costfoot"><button class="btn" type="button" data-ask="addcost">Add another</button><b id="akTotal" aria-live="polite"></b></div></div>' +
        (sell ? "" : '<div><div class="lbl">Counts as</div>' + pick("type", [["buyer", "Helped a buyer"], ["listing", "Sold a listing"]], A.type) + "</div>");
    } else {
      var d = c.deal && !c.deal.closed ? c.deal : {}, t = d.task ? dealTask(c) : null;
      A = { kind: kind, keep: d, build: d.build || "", cond: d.address || d.cond ? (waived(c) ? "waived" : "pending") : "pending", task: t ? t.id : "", gone: [],
        subs: t ? (t.subs || []).map(function (s) { return { id: s.id, title: s.title, done: !!s.done }; }) : (pipeOf(c) === "buyer" ? [{ title: AGREE }] : []).concat([{ title: COND }]) };
      title = stage ? who + " is under contract" : "Deal details";
      body = '<label>Address<input class="field" id="akAddr" autocomplete="off" placeholder="123 Maple Street SW, Airdrie" value="' + esc(d.address || "") + '"></label>' +
        '<div><div class="lbl">Home</div>' + pick("build", [["resale", "Resale"], ["precon", "Pre-con"]], A.build) + "</div>" +
        '<div><div class="lbl">Conditions waived?</div>' + pick("cond", [["waived", "Yes"], ["pending", "Pending"]], A.cond) + "</div>" +
        '<label>Closing date<input class="field" style="width:auto" id="akClose" type="date" value="' + esc(d.close || "") + '"></label>' +
        '<div><div class="lbl">Sub-tasks</div><div id="akSubs"></div><div class="row" style="margin-top:8px"><input class="field" style="flex:1;min-width:0" id="akSub" autocomplete="off" placeholder="Add a sub-task" aria-label="Add a sub-task"><button class="btn" type="button" data-ask="addsub">Add</button></div></div>';
    }
    Object.assign(A, { id: id, stage: stage, back: !!back });
    $("#sheetHost").innerHTML = '<div class="veil" id="veil"><div class="sheet act ask" role="dialog" aria-modal="true" aria-label="' + esc(title) + '"><div class="sheet-top"><h2>' + esc(title) + '</h2><button class="btn" type="button" data-ask="cancel">Cancel</button></div><div class="stack">' + body +
      '</div><div class="ask-foot"><button class="btn primary" id="akSave" type="button" data-ask="save">' + (stage ? "Save and move to " + esc(stName(pipeOf(c), stage)) : "Save") + "</button>" + (stage && (kind === "want" || kind === "deal" || kind === "list") ? '<button class="btn" type="button" data-ask="skip">Skip for now</button>' : "") + "</div></div></div>";
    S.sheetId = "__ask"; drawAskSubs(); $("#toastHost").innerHTML = "";
    if (kind === "offer") drawConds();
    if (kind === "want") { var showR = function () { var q = priceRange($("#akMin").value, $("#akMax").value); $("#akRange").textContent = q.min || q.max ? "Card will show: " + budgetText(q) : ""; }; showR(); $("#veil").addEventListener("input", showR); }
    $("#veil").addEventListener("change", function (e) {
      var t = e.target; if (!A) return;
      if (t.dataset.asub) { A.subs[+t.dataset.asub].done = t.checked; drawAskSubs(); }
      else if (t.dataset.cdate) { A.dates[t.dataset.cdate] = t.value; A.conds.forEach(function (k) { if (!A.dates[k]) A.dates[k] = t.value; }); drawConds(); }
    });
    if (kind === "close") { sumCosts(); $("#akCosts").addEventListener("input", sumCosts); }
    $("#veil").addEventListener("click", askClick);
    $("#veil").addEventListener("keydown", function (e) { if (e.key === "Enter" && e.target.id === "akSub") { e.preventDefault(); addAskSub(); } });
  }
  function drawAskSubs() {
    var host = $("#akSubs"); if (!host) return;
    host.innerHTML = A.subs.map(function (s, i) { return '<div class="asub' + (s.done ? " done" : "") + '">' + (A.kind === "list" ? '<label class="dsub"><input type="checkbox" data-asub="' + i + '"' + (s.done ? " checked" : "") + "><span>" + esc(s.title) + "</span></label>" : "<span>" + esc(s.title) + "</span>") + '<button type="button" data-ask="rmsub" data-v="' + i + '" aria-label="Remove ' + esc(s.title) + '">&times;</button></div>'; }).join("") || '<span class="note">None yet.</span>';
  }
  function addAskSub() { var el = $("#akSub"), v = el.value.trim(); if (!v) return; A.subs.push({ title: v.slice(0, 200) }); el.value = ""; drawAskSubs(); el.focus(); }
  function askClick(e) {
    if (e.target.id === "veil") { endAsk(); return; }
    var b = e.target.closest("[data-ask]"); if (!b || !A) return; var k = b.dataset.ask, v = b.dataset.v;
    if (k === "cancel") endAsk();
    else if (k === "skip") { var id = A.id, st = A.stage; var sk = A.kind === "list" ? blankListing(person(id)) : undefined; endAsk(function () { commitMove(id, st, sk); }); }
    else if (k === "save") saveAsk();
    else if (k === "addsub") addAskSub();
    else if (k === "addcost") { $("#akCosts").insertAdjacentHTML("beforeend", costRow({})); $("#akCosts").lastElementChild.firstElementChild.focus(); }
    else if (k === "rmsub") { var gone = A.subs.splice(+v, 1)[0]; if (gone && gone.id) A.gone.push(gone.id); drawAskSubs(); }
    else {
      if (k === "types") { var i = A.types.indexOf(v); if (i < 0) A.types.push(v); else A.types.splice(i, 1); }
      else if (k === "type") A.type = v;
      else if (k === "why") A.why = v;
      else if (k === "waive") { A.waive = v; $("#akSave").textContent = v === "no" ? "This offer fell through" : "Save and move to Sold"; }
      else if (k === "conds") {
        if (v === "none") A.conds = ["none"]; else { A.conds = A.conds.filter(function (x) { return x !== "none"; }); var ci = A.conds.indexOf(v); if (ci < 0) A.conds.push(v); else A.conds.splice(ci, 1); }
        drawConds();
      }
      else if (k === "build") A.build = A.build === v ? "" : v;
      else if (k === "cond") {
        A.cond = v; var row = A.subs.filter(function (s) { return s.title === COND; })[0];
        if (v === "pending") { if (row) row.done = false; else A.subs.push({ title: COND }); } else if (row) { if (row.id) row.done = true; else A.subs.splice(A.subs.indexOf(row), 1); }
        drawAskSubs();
      }
      b.parentNode.querySelectorAll("[data-ask]").forEach(function (x) { x.setAttribute("aria-pressed", String([].concat(A[k]).indexOf(x.dataset.v) >= 0)); });
    }
  }
  function endAsk(then) { var a = A; A = null; closeSheet(); if (then) then(); if (a && a.back) openSheet(a.id); }
  function saveAsk() {
    var a = A, c = person(a.id), f = {}, undoTask = null; if (!c) { endAsk(); return; }
    if (a.kind === "want") {
      var pr = priceRange($("#akMin").value, $("#akMax").value), lo = pr.min, hi = pr.max, note = $("#akNote").value.trim();
      if (!lo && !hi && !a.types.length && !note) { toast("Add at least one detail, or tap Skip for now."); return; }
      if (lo && hi && lo > hi) { toast("The first price is higher than the second."); $("#akMin").focus(); return; }
      f.buy = Object.assign({ areas: "", beds: "", time: "", pre: "" }, c.buy || {}, { min: lo, max: hi, types: a.types, must: note });
    } else if (sellerSave[a.kind]) {
      var sr = sellerSave[a.kind](a, c); if (!sr) return; f = sr.f; undoTask = sr.undo;
    } else if (a.kind === "close") {
      if (a.needWaive && !a.waive) { toast("Were the conditions waived? Pick Yes or No."); return; }
      if (a.waive === "no") { openAsk(a.id, "Listed", a.back, "fell"); return; }
      var on = $("#akClose").value, gross = amount($("#akGross").value), costs = readCosts(), bad = costs.filter(function (x) { return x.amt !== x.amt; })[0], d0 = c.deal || {}, list = S.settings.deals || [];
      if (!on) { toast("Add the closing date."); $("#akClose").focus(); return; }
      if (gross !== gross || bad) { toast("Type amounts as numbers, like 12500."); (gross !== gross ? $("#akGross") : bad.el).focus(); return; }
      costs = costs.filter(function (x) { return x.amt; }).map(function (x) { return { what: x.what || "Other", amt: x.amt }; });
      var facts = { type: a.type, date: on, address: d0.address || (pipeOf(c) === "seller" && c.listing && c.listing.address) || "", gross: gross, spent: costs }, rid = d0.rec || "d" + Date.now().toString(36);
      if (a.stage) {
        saveSettings({ deals: list.concat([Object.assign({ id: rid, contact: cidOf(c), name: nm(c) }, facts)]) }); undoTask = function () { dropDeal(rid); };
        if (pipeOf(c) === "seller") { var so = soldOffer(c, on), back0 = undoTask; Object.assign(f, so.f); undoTask = function () { back0(); so.undo(); }; }
        f.log = [{ d: today(), t: "Closed: " + (a.type === "listing" ? "sold a listing" : "helped a buyer") + (d0.address ? ", " + d0.address : "") }].concat(c.log || []).slice(0, 60);
        if (!c.kind) f.kind = a.type === "listing" ? "seller" : "buyer";
      } else saveSettings({ deals: list.map(function (r) { return r.id === rid ? Object.assign({}, r, facts) : r; }) });
      f.deal = Object.assign({ address: "", build: "", cond: "", task: "" }, d0, { address: facts.address, close: on, closed: on, rec: rid, gross: gross, spent: costs });
    } else {
      var addr = $("#akAddr").value.trim(); if (!addr) { toast(a.stage ? "Add the address, or tap Skip for now." : "Add the address."); $("#akAddr").focus(); return; }
      if ($("#akSub").value.trim()) addAskSub(); /* typed but not added yet: keep it */
      var tid = a.task, name = nm(c) + ": under contract, " + addr;
      if (TD) {
        if (tid) {
          a.gone.forEach(function (x) { TD.removeSub(tid, x); });
          a.subs.forEach(function (s) { if (s.id) TD.toggleSub(tid, s.id, !!s.done); else TD.addSub(tid, s.title); });
        } else if (a.subs.length) { tid = TD.add(name, "", TD.todayStr(), { pil: "pro", steps: a.subs.map(function (s) { return s.title; }) }) || ""; undoTask = function () { TD.remove(tid); }; }
      }
      f.deal = { gross: a.keep.gross || "", spent: a.keep.spent || [], address: addr, build: a.build, cond: a.cond, close: $("#akClose").value, task: tid || "" };
    }
    endAsk(function () { if (a.stage) commitMove(a.id, a.stage, f, undoTask); else { save(a.id, f); toast("Saved."); } });
  }
  function moneyRows(d) {
    var tot = spentTotal(d.spent), row = function (a, b, cls) { return '<div class="mline ' + (cls || "") + '"><span>' + esc(a) + "</span><span>" + esc(b) + "</span></div>"; };
    return row("Gross commission", d.gross ? cash(d.gross) : "Not added yet") + (d.spent || []).map(function (x) { return row(x.what, "-" + cash(x.amt), "sub"); }).join("") + (d.gross && tot ? row("After what you spent", cash(d.gross - tot), "tot") : "");
  }
  function dealInfo(c) {
    if (pipeOf(c) === "seller") return sellerInfo(c);
    var d = c.deal, t = dealTask(c), h = "";
    if (!d) h = c.stage === "Under contract" ? '<button class="btn primary" type="button" data-act="dealedit" style="margin:0 8px 10px 0">Add the deal details</button>' : "";
    else {
      var facts = [{ resale: "Resale", precon: "Pre-con" }[d.build], d.closed ? "" : waived(c) ? "Conditions waived" : "Conditions pending", d.closed ? (d.closed > today() ? "Closing " : "Closed ") + fdate(d.closed) : d.close ? "Closing " + fdate(d.close) : "No closing date"].filter(Boolean);
      h = '<div class="card deal"><b>' + esc(d.address || "Address not added") + '</b><div class="note">' + esc(facts.join(" · ")) + "</div>" + (d.closed ? moneyRows(d) : "") +
        (t ? (t.subs || []).filter(function (s) { return !d.closed || !s.done; }).map(function (s) { return '<label class="dsub"><input type="checkbox" data-dsub="' + esc(s.id) + '"' + (s.done ? " checked" : "") + "><span>" + esc(s.title) + "</span></label>"; }).join("") : "") +
        '<div class="row" style="margin-top:8px"><button class="btn small" type="button" data-act="dealedit">Edit details</button></div></div>';
    }
    return h;
  }
  /* deals closed before this one stay listed */
  function pastDeals(c) {
    var shown = sides(c).map(function (s) { return s.deal && s.deal.rec; });
    return (S.settings.deals || []).filter(function (r) { return r.contact === c.id && !(r.id && shown.indexOf(r.id) >= 0); }).map(function (r) { return '<p class="note" style="margin:0 0 8px">' + esc(["Earlier: " + fdate(r.date), r.address, r.gross ? cash(r.gross) + " gross" : ""].filter(Boolean).join(" · ")) + "</p>"; }).join("");
  }

  /* ---------- sellers ----------
     c.listing = { id, address, on, task, items: [{ title, done }] }   the marketing checklist, one task with sub-tasks
     c.offers  = [{ id, lst, n, on, price, conds: [{ what, date, done, task }], st: pending | fell | sold, end, why, note }]
     Every accepted offer is its own entry, so the count is the number of offers this listing has had.
     Each condition is a task on its waiver date, so it shows on Home and Tasks that day. */
  var LIST_ITEMS = ["Seller Contract", "Photo", "Video", "MLS post", "Instagram post", "Instagram reel", "Facebook Marketplace", "TikTok"];
  function nid(k) { return k + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36); }
  function ownTask(id) { return id && TD ? TD.own().filter(function (t) { return t.id === id; })[0] || null : null; }
  function synced() { return !!TD && TD._state().status === "saved"; }
  function lstId(c) { return (c.listing || {}).id || ""; }
  function offersOf(c) { var l = lstId(c); return (c.offers || []).filter(function (o) { return o.lst === l; }); }
  function liveOffer(c) { return offersOf(c).filter(function (o) { return o.st === "pending"; }).pop() || null; }
  function condsOf(o) { return (o.conds || []).map(function (q) { var t = o.st === "pending" && ownTask(q.task); return t ? Object.assign({}, q, { done: !!t.done }) : q; }); }
  function condText(q) { return q.what + (q.done ? " waived" : ", waive by " + fdate(q.date)); }
  function itemsOf(c) { var L = c.listing || {}, t = ownTask(L.task); return t ? (t.subs || []).map(function (s) { return { id: s.id, title: s.title, done: !!s.done }; }) : (L.items || []); }
  function plain(items) { return items.map(function (s) { return { title: s.title, done: !!s.done }; }); }
  function blankListing(c) { var f = c.listing && !(c.deal && c.deal.closed) ? {} : { listing: { id: nid("l"), address: "", on: today(), task: "", items: plain(LIST_ITEMS.map(function (t) { return { title: t }; })) } }; if (c.deal && c.deal.closed) f.deal = null; return f; }
  function patchOffer(c, id, more) { return (c.offers || []).map(function (o) { return o.id === id ? Object.assign({}, o, more) : o; }); }
  /* Ticks made on Home or Tasks are copied back here, so they last after the finished task is cleared away. */
  function reconcile(c) {
    if (!synced()) return; var f = {}, L = c.listing, o = liveOffer(c), t = L && ownTask(L.task), now;
    if (t) { now = plain(itemsOf(c)); if (JSON.stringify(now) !== JSON.stringify(L.items || [])) f.listing = Object.assign({}, L, { items: now }); }
    if (o) { now = condsOf(o); if (JSON.stringify(now) !== JSON.stringify(o.conds || [])) f.offers = patchOffer(c, o.id, { conds: now }); }
    if (c.deal && !c.deal.closed && dealTask(c) && (c.deal.cond === "waived") !== waived(c)) f.deal = Object.assign({}, c.deal, { cond: waived(c) ? "waived" : "pending" });
    if (Object.keys(f).length) save(c.id, f);
  }
  function tickListing(c, i, on) {
    var L = c.listing, it = itemsOf(c)[i]; if (!it) return;
    if (it.id) TD.toggleSub(L.task, it.id, on);
    var items = plain(itemsOf(c)); items[i].done = on; save(c.id, { listing: Object.assign({}, L, { items: items }) });
  }
  function tickCond(c, i, on) {
    var o = liveOffer(c); if (!o) return; var qs = condsOf(o).map(function (q) { return Object.assign({}, q); }); if (!qs[i]) return;
    if (ownTask(qs[i].task)) TD.toggle(qs[i].task, on); qs[i].done = on; save(c.id, { offers: patchOffer(c, o.id, { conds: qs }) });
  }
  function sellerLine(c) {
    var col = colOf(c), n = offersOf(c).length, o = liveOffer(c), it;
    if (col === "Under contract" && o) { var open = condsOf(o).filter(function (q) { return !q.done; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; }); return "Offer " + o.n + " · " + (open.length ? open[0].what.toLowerCase() + " by " + fdate(open[0].date) : (o.conds || []).length ? "conditions waived" : "no conditions"); }
    if (col === "Listed" && c.listing) { it = itemsOf(c); return it.filter(function (x) { return x.done; }).length + " of " + it.length + " done" + (n ? " · " + n + (n === 1 ? " offer" : " offers") + " so far" : ""); }
    if (col === "Closed" && n) return n + (n === 1 ? " offer" : " offers");
    return c.city || "";
  }
  /* what each pop-up shows */
  var sellerAsk = {
    list: function (c, stage, who) {
      var L = c.listing && !(c.deal && c.deal.closed) ? c.listing : null, has = L && (L.items || []).length;
      A = { kind: "list", old: L, task: L && ownTask(L.task) ? L.task : "", gone: [], subs: has ? itemsOf(c).map(function (s) { return Object.assign({}, s); }) : LIST_ITEMS.map(function (t) { return { title: t, done: false }; }) };
      return { title: stage ? "Listing " + who + "’s home" : "Listing details", body: '<label>Address<input class="field" id="akAddr" autocomplete="off" placeholder="123 Maple Street SW, Airdrie" value="' + esc(L ? L.address : "") + '"></label>' +
        '<div><div class="lbl">Tick what is already done</div><div id="akSubs"></div><div class="row" style="margin-top:8px"><input class="field" style="flex:1;min-width:0" id="akSub" autocomplete="off" placeholder="Add something else" aria-label="Add something else"><button class="btn" type="button" data-ask="addsub">Add</button></div><p class="note" style="margin:8px 0 0">What is left goes on your Tasks.</p></div>' };
    },
    offer: function (c, stage, who) {
      var o = liveOffer(c), qs = o ? condsOf(o) : [], n = o ? o.n : offersOf(c).length + 1;
      A = { kind: "offer", offer: o, n: n, conds: o ? (qs.length ? qs.map(function (q) { return q.what; }) : ["none"]) : [], dates: {} };
      qs.forEach(function (q) { A.dates[q.what] = q.date; });
      return { title: "Offer " + n + " for " + who, body: (c.listing && c.listing.address ? '<p class="note" style="margin:0">' + esc(c.listing.address) + "</p>" : "") +
        '<label>Offer price ($)<input class="field num" id="akPrice" inputmode="decimal" autocomplete="off" placeholder="Optional" value="' + esc(o && o.price || "") + '"></label>' +
        '<div><div class="lbl">Conditions</div>' + pick("conds", [["Financing", "Financing"], ["Inspection", "Inspection"], ["none", "No conditions"]], A.conds) + '</div><div id="akDates" class="stack"></div>' };
    },
    fell: function (c, stage, who) {
      var o = liveOffer(c) || offersOf(c).slice(-1)[0] || null, open = o ? condsOf(o).filter(function (q) { return !q.done; }) : [];
      A = { kind: "fell", offer: o, why: open.length === 1 ? open[0].what + " not waived" : "" };
      var opts = (o && o.conds && o.conds.length ? o.conds.map(function (q) { return q.what; }) : o ? [] : ["Financing", "Inspection"]).map(function (w) { return [w + " not waived", w + " not waived"]; });
      return { title: "Why did offer " + (o ? o.n : offersOf(c).length + 1) + " fall through?", body: pick("why", opts.concat([["Buyer backed out", "Buyer backed out"], ["Other", "Other"]]), A.why) +
        '<label>Note<textarea class="field" id="akNote" rows="2" placeholder="Optional"></textarea></label><p class="note" style="margin:0">It stays in ' + esc(who) + "’s profile. The next offer gets its own entry.</p>" };
    }
  };
  function drawConds() {
    var host = $("#akDates"); if (!host) return;
    host.innerHTML = A.conds.filter(function (k) { return k !== "none"; }).map(function (k) { return "<label>" + esc(k) + ' waiver date<input class="field" type="date" data-cdate="' + esc(k) + '" value="' + esc(A.dates[k] || "") + '"></label>'; }).join("");
  }
  /* what each pop-up saves: { f: fields for the contact, undo: puts the tasks back } or nothing when an answer is missing */
  var sellerSave = {
    list: function (a, c) {
      var addr = $("#akAddr").value.trim(); if (!addr) { toast(a.stage ? "Add the address, or tap Skip for now." : "Add the address."); $("#akAddr").focus(); return null; }
      if ($("#akSub").value.trim()) addAskSub();
      var tid = a.task, undo = null, before;
      if (TD && tid) {
        before = itemsOf(c); a.gone.forEach(function (x) { TD.removeSub(tid, x); });
        a.subs.forEach(function (s) { var id = s.id || TD.addSub(tid, s.title); TD.toggleSub(tid, id, !!s.done); });
      } else if (TD && a.subs.some(function (s) { return !s.done; })) {
        tid = TD.add(nm(c) + ": listing " + addr, "", TD.todayStr(), { pil: "pro", steps: a.subs.map(function (s) { return s.title; }) }) || "";
        var made = ownTask(tid); if (made) (made.subs || []).slice().forEach(function (s, i) { if (a.subs[i] && a.subs[i].done) TD.toggleSub(tid, s.id, true); });
        undo = function () { TD.remove(tid); };
      }
      var f = { listing: { id: a.old ? a.old.id : nid("l"), address: addr, on: a.old ? a.old.on : today(), task: tid || "", items: plain(a.subs) } };
      if (a.stage && c.deal && c.deal.closed) f.deal = null; /* a new home: the sold one stays under Earlier */
      return { f: f, undo: undo };
    },
    offer: function (a, c) {
      var price = amount($("#akPrice").value), picked = a.conds.filter(function (k) { return k !== "none"; });
      if (price !== price) { toast("Type the price as a number, like 640000."); $("#akPrice").focus(); return null; }
      price = homePrice(price);
      if (!a.conds.length) { toast("Pick the conditions, or No conditions."); return null; }
      var miss = picked.filter(function (k) { return !a.dates[k]; })[0]; if (miss) { toast("Add the " + miss.toLowerCase() + " waiver date."); document.querySelector('[data-cdate="' + miss + '"]').focus(); return null; }
      var f = {}, old = a.offer ? condsOf(a.offer) : [], made = [];
      if (!c.listing) Object.assign(f, blankListing(c));
      var conds = picked.map(function (k) {
        var q = old.filter(function (x) { return x.what === k; })[0], tid = q && ownTask(q.task) ? q.task : "";
        if (tid) { if (q.date !== a.dates[k]) TD.update(tid, { date: a.dates[k] }); }
        else if (TD && !(q && q.done)) { tid = TD.add(nm(c) + ": " + k.toLowerCase() + " waiver due", "", a.dates[k], { pil: "pro" }) || ""; made.push(tid); }
        return { what: k, date: a.dates[k], done: !!(q && q.done), task: tid };
      });
      old.forEach(function (q) { if (picked.indexOf(q.what) < 0 && ownTask(q.task)) TD.remove(q.task); });
      if (a.offer) f.offers = patchOffer(c, a.offer.id, { price: price, conds: conds });
      else {
        f.offers = (c.offers || []).concat([{ id: nid("o"), lst: (f.listing || c.listing).id, n: a.n, on: today(), price: price, conds: conds, st: "pending", end: "", why: "", note: "" }]);
        f.log = [{ d: today(), t: "Offer " + a.n + " accepted" + (price ? ", " + cash(price) : "") }].concat(c.log || []).slice(0, 60);
      }
      return { f: f, undo: function () { made.forEach(function (t) { TD.remove(t); }); } };
    },
    fell: function (a, c) {
      if (!a.why) { toast("Pick what happened."); return null; }
      var f = {}, o = a.offer, end = { st: "fell", end: today(), why: a.why, note: $("#akNote").value.trim() }, gone = [], oldDeal = null, n = o ? o.n : offersOf(c).length + 1;
      if (!c.listing) Object.assign(f, blankListing(c));
      if (o) {
        end.conds = condsOf(o); end.conds.forEach(function (q) { var t = ownTask(q.task); if (t && !t.done) { TD.remove(q.task); gone.push(q.task); } });
        f.offers = patchOffer(c, o.id, end);
      } else f.offers = (c.offers || []).concat([Object.assign({ id: nid("o"), lst: (f.listing || c.listing).id, n: n, on: today(), price: "", conds: [] }, end)]);
      if (c.deal && c.deal.closed) { oldDeal = (S.settings.deals || []).filter(function (d) { return d.id === c.deal.rec; })[0]; f.deal = null; if (oldDeal) dropDeal(oldDeal.id); } /* it was marked sold: stop counting it */
      f.log = [{ d: today(), t: "Offer " + n + " fell through: " + a.why.toLowerCase() }].concat(c.log || []).slice(0, 60);
      return { f: f, undo: function () { gone.forEach(function (t) { TD.restore(t); }); if (oldDeal) saveSettings({ deals: (S.settings.deals || []).concat([oldDeal]) }); } };
    }
  };
  /* Sold: the live offer becomes the one that closed, its conditions are waived and their tasks ticked. */
  function soldOffer(c, on) {
    var o = liveOffer(c), f = {}, ticked = [];
    if (!c.listing) Object.assign(f, blankListing(c));
    if (o) {
      var qs = condsOf(o).map(function (q) { var t = ownTask(q.task); if (t && !t.done) { TD.toggle(q.task, true); ticked.push(q.task); } return Object.assign({}, q, { done: true }); });
      f.offers = patchOffer(c, o.id, { st: "sold", end: on, conds: qs });
    } else f.offers = (c.offers || []).concat([{ id: nid("o"), lst: (f.listing || c.listing).id, n: offersOf(c).length + 1, on: today(), price: "", conds: [], st: "sold", end: on, why: "", note: "" }]);
    var L = c.listing, open = L && ownTask(L.task) && !ownTask(L.task).done ? L.task : ""; /* sold: what is left to post comes off your Tasks, the ticks stay in the profile */
    if (open) { f.listing = Object.assign({}, L, { items: plain(itemsOf(c)), task: "" }); TD.remove(open); }
    delete f.deal; return { f: f, undo: function () { if (open) TD.restore(open); ticked.forEach(function (t) { TD.toggle(t, false); }); } };
  }
  function sellerInfo(c) {
    var L = c.listing, col = colOf(c), os = offersOf(c), d = c.deal && c.deal.closed ? c.deal : null, h = "";
    var tick = function (attr, i, on, text) { return '<label class="dsub"><input type="checkbox" data-' + attr + '="' + i + '"' + (on ? " checked" : "") + "><span>" + esc(text) + "</span></label>"; };
    var edit = function (v, text) { return '<div class="row" style="margin-top:8px"><button class="btn small" type="button" data-act="dealedit" data-v="' + v + '">' + text + "</button></div>"; };
    if (d) h += '<div class="card deal"><b>' + (d.closed > today() ? "Sold, closing " : "Sold, closed ") + esc(fdate(d.closed)) + "</b>" + moneyRows(d) + edit("close", "Edit sale") + "</div>";
    if (os.length || col === "Under contract") h += '<div class="card deal"><b>' + (os.length ? os.length + (os.length === 1 ? " offer" : " offers") : "No offer added yet") + "</b>" + os.slice().reverse().map(function (o) {
      var live = o.st === "pending", line = { pending: "Accepted " + fdate(o.on), fell: "Fell through " + fdate(o.end) + ": " + String(o.why || "").toLowerCase(), sold: "This one sold" }[o.st];
      return '<div class="offer ' + o.st + '"><div class="mline"><span>Offer ' + esc(o.n) + "</span><span>" + esc(o.price ? cash(o.price) : "") + '</span></div><div class="note">' + esc(line) + (o.note ? "<br>" + esc(o.note) : "") + "</div>" +
        (live ? ((o.conds || []).length ? condsOf(o).map(function (q, i) { return tick("ocond", i, q.done, q.done ? q.what + " waived" : q.what + ", waive by " + fdate(q.date)); }).join("") : '<div class="note">No conditions</div>') + edit("offer", "Edit offer") : "") + "</div>";
    }).join("") + (col === "Under contract" && !liveOffer(c) ? edit("offer", "Add the offer") : "") + "</div>";
    if (L) { var it = itemsOf(c), left = it.filter(function (x) { return !x.done; }).length; h += '<div class="card deal"><b>' + esc(L.address || "Address not added") + '</b><div class="note">' + esc("Listed " + fdate(L.on) + " · " + (left ? it.length - left + " of " + it.length + " done" : "all done")) + "</div>" + it.map(function (s, i) { return tick("litem", i, s.done, s.title); }).join("") + edit("list", "Edit listing") + "</div>"; }
    else if (["Listed", "Under contract", "Closed"].indexOf(col) >= 0) h += '<button class="btn primary" type="button" data-act="dealedit" data-v="list" style="margin:0 8px 10px 0">Add the listing details</button>';
    return h;
  }
  /* ---------- several deals for one client ---------- */
  function hasDealData(c) { return !!(c.deal || c.listing || (c.offers || []).length); }
  function addDeal(cid, kind, quiet) {
    var c = S.contacts.get(cid); if (!c) return "";
    if (!pipeOf(c) && !hasDealData(c)) { var k = kindFields(c, kind); if (OFFBOARD.indexOf(k.stage || c.stage) >= 0 || c.stage === "Nurture") k.stage = "Cold"; save(cid, k); return cid; }
    var was = c.more || [], id = nid("x"); save(cid, { more: was.concat([{ id: id, kind: kind, stage: "Cold", on: today() }]) });
    if (!quiet) toast((kind === "seller" ? "Selling" : "Buying") + " added for " + nm(c) + ".", function () { S.did = ""; save(cid, { more: (S.contacts.get(cid).more || []).filter(function (m) { return m.id !== id; }) }); });
    return cid + "~" + id;
  }
  /* Taking away the first deal moves the next one into its place. A sale already counted toward the goal stays counted. */
  function removeDeal(vid) {
    var v = person(vid), cid = v && cidOf(v), c = cid && S.contacts.get(cid), gone = [], f = {}, was = {}; if (!c || !(c.more || []).length) return;
    [v.deal && v.deal.task, v.listing && v.listing.task].concat((v.offers || []).reduce(function (a, o) { return a.concat((o.conds || []).map(function (q) { return q.task; })); }, [])).forEach(function (t) { var x = ownTask(t); if (x && !x.done) { TD.remove(t); gone.push(t); } });
    if (v.did) f.more = c.more.filter(function (m) { return m.id !== v.did; });
    else { DEAL_KEYS.forEach(function (k) { f[k] = c.more[0][k] == null ? (k === "kind" ? "" : null) : c.more[0][k]; }); f.more = c.more.slice(1); }
    Object.keys(f).forEach(function (k) { was[k] = c[k] === undefined ? null : c[k]; });
    S.did = ""; save(cid, f); toast("Deal removed.", function () { save(cid, was); gone.forEach(function (t) { TD.restore(t); }); });
  }
  /* Type buttons in the profile. Once a deal is under way, the other side is a new deal, never a replacement. */
  function setKind(id, k) {
    var v = person(id), on = v && pipeOf(v), to = k === "seller" ? "seller" : "buyer"; if (!v) return;
    if (k === v.kind) { if (!v.did && !(v.more || []).length) save(id, kindFields(v, "")); return; }
    if (on && on !== to && (hasDealData(v) || (colOf(v) || v.stage) !== "Cold")) { S.did = String(addDeal(cidOf(v), k)).split("~")[1] || ""; return; }
    save(id, kindFields(v, k));
  }
  function vid() { return S.sheetId + (S.did ? "~" + S.did : ""); }
  function dealName(s) {
    var where = s.listing && s.listing.address || s.deal && s.deal.address || "";
    return [pipeOf(s) === "seller" ? "Selling" : pipeOf(s) ? "Buying" : "No type", stName(pipeOf(s), colOf(s) || s.stage || "New"), where.split(",")[0]].filter(Boolean).join(" · ");
  }
  function dealsBar(c) {
    var l = sides(c), many = l.length > 1;
    return (many ? '<div class="chips" role="group" aria-label="Deals">' + l.map(function (s) { return '<button class="chip" type="button" data-act="pickdeal" data-v="' + esc(s.did || "") + '" aria-pressed="' + ((s.did || "") === (S.did || "")) + '">' + esc(dealName(s)) + "</button>"; }).join("") + "</div>" : "") +
      '<div class="row" style="margin-top:8px">' + (S.addDeal ? '<span class="note">What is it?</span><button class="btn small" type="button" data-act="adddeal" data-v="buyer">Buying</button><button class="btn small" type="button" data-act="adddeal" data-v="seller">Selling</button><button class="btn small" type="button" data-act="adddealask" data-v="">Cancel</button>'
        : '<button class="btn small" type="button" data-act="adddealask" data-v="1">' + (pipeOf(c) || many ? "Add another deal" : "Add a deal") + "</button>" + (many ? '<button class="btn small" type="button" data-act="rmdeal">Remove this deal</button>' : "")) + "</div>";
  }
  function addToPipe(id, p) {
    var c = person(id); if (!c) return;
    if (colOf(c) || hasDealData(c) || (c.more || []).length) { addDeal(id, p, true); return; }
    var f = kindFields(c, p === "seller" ? "seller" : (c.kind === "investor" ? "investor" : "buyer")), st = f.stage || c.stage || "New";
    if (OFFBOARD.indexOf(st) >= 0) f.stage = "Cold";
    save(id, f);
  }
  function openPick() {
    var p = S.pipe === "seller" ? "seller" : "buyer";
    $("#sheetHost").innerHTML = '<div class="veil" id="veil"><div class="sheet" role="dialog" aria-modal="true" aria-label="Add to ' + esc(PIPES[p].label) + '"><div class="sheet-top"><h2>Add to ' + esc(PIPES[p].label) + '</h2><button class="btn" type="button" data-act="closesheet">Done</button></div><div class="stack">' +
      '<input class="field" id="pkQ" type="search" placeholder="Search name, phone or email" autocomplete="off"><div id="pkRes"></div></div></div></div>';
    $("#veil").addEventListener("click", function (e) { if (e.target.id === "veil") closeSheet(); });
    S.sheetId = "__pick"; renderPickResults();
  }
  function renderPickResults() {
    var host = $("#pkRes"); if (!host) return;
    var p = S.pipe === "seller" ? "seller" : "buyer", q = ($("#pkQ").value || "").trim().toLowerCase(), digits = q.replace(/\D/g, "");
    var l = all().filter(function (c) {
      if (c.stage === "Dead" || sides(c).some(function (s) { return pipeOf(s) === p && colOf(s); })) return false;
      if (!q) return true;
      var hay = (nm(c) + " " + (c.email || "")).toLowerCase();
      return hay.indexOf(q) >= 0 || (digits.length >= 3 && String(c.phone || "").replace(/\D/g, "").indexOf(digits) >= 0);
    }).sort(byPriority);
    var shown = l.slice(0, 30);
    host.innerHTML = '<div class="sec" style="margin:4px 0"><span class="meta num">' + l.length + (l.length === 1 ? " contact" : " contacts") + "</span></div>" + (shown.map(function (c) {
      var other = colOf(c) ? " (on " + PIPES[pipeOf(c)].label + ")" : "";
      return '<div class="mrow"><button class="main" type="button" data-open="' + esc(c.id) + '"><span class="nm">' + esc(nm(c)) + '</span><span class="ln">' + pill(c.temp) + "<span>" + esc(stageLabel(c)) + esc(other) + "</span>" + (c.city ? "<span>" + esc(c.city) + "</span>" : "") + '</span></button><button class="lnk" type="button" data-act="pkadd" data-id="' + esc(c.id) + '">Add</button></div>';
    }).join("") || '<div class="note">No match.</div>') + (l.length > shown.length ? '<p class="note">Showing the first 30. Search to narrow it down.</p>' : "");
  }

  /* ---------- Lists ---------- */
  /* Quick groups (v2.7): one tap to find past clients, your SOI, or people who contacted you first. */
  var INBOUND = ["Meta Ads", "Open house", "Facebook Marketplace", "Referral"];
  var GROUPS = [
    ["client", "Past clients", function (c) { return c.rel === "Client" || c.stage === "Closed" || c.stage === "Past client" || c.consent === "client"; }],
    ["soi", "SOI", function (c) { return c.rel === "SOI"; }],
    ["lead", "Open leads", isLead],
    ["inbound", "Contacted me", function (c) { return INBOUND.indexOf(c.source) >= 0; }]
  ];
  function inGroup(c, g) { var x = GROUPS.filter(function (y) { return y[0] === g; })[0]; return !x || x[2](c); }
  function filtered() {
    var f = S.f, q = f.q.trim().toLowerCase(), qd = q.replace(/\D/g, "");
    return all().filter(function (c) {
      if (f.group && !inGroup(c, f.group)) return false;
      if (f.prov && c.province !== f.prov) return false;
      if (f.temp && c.temp !== f.temp) return false;
      if (f.stage && !hasStage(c, f.stage)) return false;
      if (f.kind && !hasKind(c, f.kind)) return false;
      if (f.source && c.source !== f.source) return false;
      if (f.email && !c.email) return false;
      if (f.phone && !c.phone) return false;
      if (f.consent === "none" && c.consent) return false;
      if (f.consent === "yes" && !c.consent) return false;
      if (f.tag && !(c.tags || []).some(function (t) { return t.indexOf(f.tag.toLowerCase().trim()) >= 0; })) return false;
      if (q) {
        var hay = (nm(c) + " " + (c.email || "") + " " + (c.city || "") + " " + (c.tags || []).join(" ") + " " + (c.family || []).map(function (f) { return f.name; }).join(" ")).toLowerCase();
        if (hay.indexOf(q) < 0 && !(qd.length >= 3 && (c.phone || "").replace(/\D/g, "").indexOf(qd) >= 0)) return false;
      }
      return true;
    }).sort(function (a, b) { return (a.last || a.first || "").toLowerCase().localeCompare((b.last || b.first || "").toLowerCase()) || (a.first || "").localeCompare(b.first || ""); });
  }
  function opt(list, v, label) { return '<option value="">' + esc(label) + "</option>" + list.map(function (x) { return '<option' + (x === v ? " selected" : "") + ">" + esc(x) + "</option>"; }).join(""); }
  function listRow(c, withCheck) {
    return '<div class="li">' + (withCheck ? '<input type="checkbox" data-sel="' + esc(c.id) + '"' + (S.selected.has(c.id) ? " checked" : "") + ' aria-label="Select ' + esc(nm(c)) + '">' : "") + avatar(c) + '<button class="main" type="button" data-open="' + esc(c.id) + '"><span class="nm">' + esc(nm(c)) + '</span><span class="ln">' + pill(c.temp) + "<span>" + esc(stageLabel(c)) + "</span><span>" + esc(c.province) + "</span>" + (c.phone ? '<span class="num">' + esc(fphone(c.phone)) + "</span>" : "") + (c.next ? "<span>next " + esc(fdate(c.next)) + "</span>" : "") + "</span></button></div>";
  }
  var listsShellFor = "";
  function renderLists() {
    if (S.contacts.size === 0) { renderEmpty(); listsShellFor = ""; return; }
    if (listsShellFor !== "on" || !$("#listResults")) {
      var provs = PROVS.filter(function (p) { return all().some(function (c) { return c.province === p; }); });
      var srcs = Array.from(new Set(all().map(function (c) { return c.source; }).filter(Boolean))).sort();
      $("#view").innerHTML = clientsSeg("lists") + '<div class="chips" role="group" aria-label="Quick groups" style="margin:4px 0 8px">' + GROUPS.map(function (g) { return '<button class="chip" type="button" data-act="fgroup" data-v="' + g[0] + '" aria-pressed="' + (S.f.group === g[0] ? "true" : "false") + '">' + esc(g[1]) + ' <span class="num">' + all().filter(g[2]).length + "</span></button>"; }).join("") + "</div>" + '<div class="fbar"><input class="field" id="fq" type="search" placeholder="Search name, phone, email, tag" value="' + esc(S.f.q) + '" aria-label="Search"><button class="btn" id="fBtn" type="button" data-act="filters" aria-controls="fPanel"></button></div><div class="filters" id="fPanel">' +
        '<select class="field" id="fprov" aria-label="Province">' + opt(provs, S.f.prov, "All provinces") + '</select><select class="field" id="ftemp" aria-label="Temperature">' + opt(TEMPS, S.f.temp, "Any temperature") + "</select>" +
        '<select class="field" id="fstage" aria-label="Stage">' + opt(ALL_STAGES, S.f.stage, "Any stage") + '</select><select class="field" id="fkind" aria-label="Type">' + opt(KINDS, S.f.kind, "Any type") + "</select>" +
        '<select class="field" id="fsource" aria-label="Source">' + opt(srcs, S.f.source, "Any source") + '</select><select class="field" id="fconsent" aria-label="Email consent"><option value="">Any email consent</option><option value="none"' + (S.f.consent === "none" ? " selected" : "") + '>No consent recorded</option><option value="yes"' + (S.f.consent === "yes" ? " selected" : "") + '>Has consent</option></select>' +
        '<div class="row wide"><label class="chip" style="display:inline-flex;gap:6px;align-items:center"><input type="checkbox" id="femail"' + (S.f.email ? " checked" : "") + '> Has email</label><label class="chip" style="display:inline-flex;gap:6px;align-items:center"><input type="checkbox" id="fphone"' + (S.f.phone ? " checked" : "") + '> Has phone</label><button class="btn small" type="button" data-act="clearf">Clear filters</button></div></div><div id="listResults"></div>';
      listsShellFor = "on";
    }
    var nf = ["prov", "temp", "stage", "kind", "source", "consent", "tag", "email", "phone"].filter(function (k) { return S.f[k]; }).length, fb = $("#fBtn");
    fb.innerHTML = "Filters" + (nf ? ' <span class="num">' + nf + "</span>" : ""); fb.setAttribute("aria-expanded", S.showF ? "true" : "false"); $("#fPanel").hidden = !S.showF;
    var res = filtered(), lim = S.f.limit, shown = res.slice(0, lim), h = "";
    h += '<div class="sec" style="margin-top:6px"><h2 class="num">' + res.length + (res.length === 1 ? " contact" : " contacts") + '</h2><span class="row"><button class="btn small" type="button" data-act="match">Match buyers</button><button class="btn small" type="button" data-act="selmode">' + (S.selecting ? "Done" : "Select") + '</button></span></div>';
    if (S.selecting) h += '<div class="row" style="margin-bottom:8px"><button class="btn small" type="button" data-act="selall" data-n="' + res.length + '">Select all ' + res.length + '</button><button class="btn small" type="button" data-act="selnone">Clear selection</button><button class="btn small" type="button" data-act="export">Export CSV</button></div><p class="note" style="margin:0 0 8px">The export has name, email, phone, province, tags and stage. Never your notes.</p>';
    h += shown.map(function (c) { return listRow(c, S.selecting); }).join("");
    if (!res.length) h += '<div class="card empty"><p style="margin:0">No contacts match these filters.</p></div>';
    if (res.length > shown.length) h += '<p class="more"><button type="button" data-act="listmore">Show 60 more</button> <span class="num">(' + (res.length - shown.length) + " hidden)</span></p>";
    $("#listResults").innerHTML = h;
  }
  function renderBulk() {
    var host = $("#bulkHost");
    if (S.tab !== "lists" || !S.selecting) { host.innerHTML = ""; return; }
    var n = S.selected.size;
    if (host.firstChild && host.dataset.n === String(n)) return;
    host.dataset.n = String(n);
    host.innerHTML = '<div class="bulk"><div class="in"><strong class="num">' + n + ' selected</strong><select id="bTemp" aria-label="Set temperature"><option value="">Set temp</option>' + TEMPS.map(function (t) { return "<option>" + t + "</option>"; }).join("") + '</select><select id="bStage" aria-label="Set stage"><option value="">Set stage</option>' + ALL_STAGES.map(function (t) { return "<option>" + esc(t) + "</option>"; }).join("") + '</select><select id="bKind" aria-label="Set type"><option value="">Set type</option>' + KINDS.map(function (t) { return "<option>" + t + "</option>"; }).join("") + '</select><input id="bTag" type="text" placeholder="Add tag" size="10" aria-label="Add tag"><button class="btn small primary" type="button" data-act="bulkgo"' + (n ? "" : " disabled") + ">Apply</button>" + '<button class="btn small" type="button" data-act="mail-consent"' + (n ? "" : " disabled") + ">Email consent</button></div></div>";
  }
  function bulkApply() {
    var ids = Array.from(S.selected); if (!ids.length) return;
    var t = $("#bTemp").value, st = $("#bStage").value, k = $("#bKind").value, tag = cleanTag($("#bTag").value);
    if (!t && !st && !k && !tag) { toast("Pick something to apply"); return; }
    var td = today();
    toast("Updating " + ids.length + " contacts...");
    var jobs = [];
    ids.forEach(function (id) {
      var c = person(id); if (!c) return; var f = {};
      if (t) { f.temp = t; var cap = addDays(td, RHYTHM[t]); if (!c.next || c.next > cap) f.next = cap; }
      if (k) Object.assign(f, kindFields(c, k === c.kind ? "" : k));
      if (st) f.stage = STORED[st] || st;
      if (tag && (c.tags || []).indexOf(tag) < 0) f.tags = (c.tags || []).concat([tag]);
      if (Object.keys(f).length) jobs.push([id, f]);
    });
    saveMany(jobs).then(function () { toast("Updated " + jobs.length + " contacts"); S.selected.clear(); S.selecting = false; $("#bulkHost").dataset.n = ""; scheduleRender(); }, function () {});
  }
  /* Saves many contacts in a few requests. Screen updates first; if the server refuses, everything is put back. */
  function saveMany(list) {
    if (!S.user || !list.length) return Promise.resolve();
    var prevs = [], items = [];
    list.forEach(function (j) {
      var id = j[0], c = S.contacts.get(id); if (!c) return;
      var p = {}; Object.keys(j[1]).forEach(function (k) { p[k] = c[k]; });
      prevs.push([id, p]); items.push({ id: id, fields: j[1] });
      S.contacts.set(id, Object.assign({}, c, j[1])); S.pend["c:" + id] = (S.pend["c:" + id] || 0) + 1;
    });
    scheduleRender();
    function release() { prevs.forEach(function (p) { var k = "c:" + p[0]; S.pend[k]--; if (!S.pend[k]) delete S.pend[k]; }); }
    return Store.patchMany(items).then(release, function (e) {
      release();
      prevs.forEach(function (p) { var cur = person(p[0]); if (cur) S.contacts.set(p[0], Object.assign({}, cur, p[1])); });
      toast("Not saved: " + ((e && (e.message || e.code)) || "unknown error") + ". Check your connection."); scheduleRender();
      throw e;
    });
  }
  function csvOf(rows) {
    var head = ["First name", "Last name", "Email", "Phone", "Province", "City", "Source", "Temperature", "Stage", "Tags"];
    /* A leading =, +, - or @ would run as a formula in Excel or Sheets, so it is made plain text. Phone numbers are left alone. */
    var q = function (v) { v = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(v) && !/^[+-]?[\d\s().-]+$/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    return [head.join(",")].concat(rows.map(function (c) { return [c.first, c.last, c.email, c.phone, c.province, c.city, c.source, c.temp, c.stage, (c.tags || []).join(" ")].map(q).join(","); })).join("\n");
  }
  /* Hands the file to the iPhone share sheet (Save to Files) when it can, otherwise a normal download. Resolves true if a file was handed over. */
  function saveFile(name, text, mime) {
    var blob = new Blob([text], { type: mime }), file = null;
    try { file = new File([blob], name, { type: mime }); } catch (e) {}
    var ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    function anchor() {
      var url = URL.createObjectURL(blob), a = document.createElement("a");
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 5000); return true;
    }
    if (ios && file && navigator.canShare && navigator.canShare({ files: [file] })) {
      return navigator.share({ files: [file], title: name }).then(function () { return true; }, function (e) { return e && e.name === "AbortError" ? false : anchor(); });
    }
    return Promise.resolve(anchor());
  }
  function exportCsv(rows, name) {
    if (!rows.length) { toast("Tick the people to export first"); return; }
    saveFile(name, csvOf(rows), "text/csv").then(function (ok) { if (ok) toast("Saved " + rows.length + " contacts"); });
  }
  function exportBackup() {
    var rows = all(); if (!rows.length) { toast("Nothing to back up yet"); return; }
    var data = { format: "closing-desk-backup", version: 1, exported: new Date().toISOString(), settings: S.settings, contacts: rows.slice().sort(function (a, b) { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; }) };
    saveFile("closing-desk-backup-" + today() + ".json", JSON.stringify(data), "application/json").then(function (ok) { if (ok) toast("Backup saved: " + rows.length + " contacts"); });
  }

  /* The nightly copies the database makes by itself. A chosen night is saved as a normal backup file, for Restore below. */
  function autoBackup() {
    if (!S.bk && Store.listBackups) {
      S.bk = { rows: null };
      Store.listBackups().then(function (r) { S.bk = { rows: r }; }, function () { S.bk = { rows: [], err: true }; }).then(function () { var el = $("#autoBk"); if (el) el.innerHTML = autoBackup(); });
    }
    var b = S.bk || {}; if (!b.rows) return '<p class="note" style="margin:0">Checking the automatic backup...</p>';
    if (!b.rows.length) return '<p class="note" style="margin:0">' + (b.err ? "Can't check the automatic backup right now." : "The first automatic backup runs tonight.") + "</p>";
    var l = b.rows[0], old = diff(l.day, today());
    return (old > 2 ? '<div class="warn">The automatic backup has not run since ' + esc(fdate(l.day)) + ". Download one now.</div>" : '<p style="margin:0"><b>Backed up every night.</b> <span class="muted">Last: ' + esc(fdate(l.day)) + ", " + l.contacts + " contacts</span></p>") +
      '<div class="row" style="margin-top:10px"><select class="field" id="bkDay" aria-label="Choose a night" style="flex:1">' + b.rows.map(function (x) { return '<option value="' + esc(x.day) + '">' + esc(fdate(x.day)) + ", " + x.contacts + " contacts</option>"; }).join("") + '</select><button class="btn small" type="button" data-act="bkget">Download</button></div>';
  }
  function downloadNight() {
    var d = $("#bkDay") && $("#bkDay").value; if (!d) return;
    Store.getBackup(d).then(function (j) {
      if (!j) throw new Error("That copy is no longer there");
      return saveFile("closing-desk-backup-" + d + ".json", JSON.stringify({ format: j.format, version: j.version, exported: j.exported, settings: j.settings, contacts: j.contacts }), "application/json").then(function (ok) { if (ok) toast("Backup saved: " + j.contacts.length + " contacts"); });
    }).catch(function (e) { toast("Could not get that copy: " + ((e && e.message) || "unknown error")); });
  }
  /* ---------- Archive: people moved out of the contact list, kept whole ----------
     os_docs row "contacts-archive" = { people: [{ at, why: ["never", "nowa"], c: the full contact record }] }. They are in no list, count,
     email or wishes. Restore puts the record back first and only then takes it off the archive, so a failure can't lose anyone. */
  var WHY = { never: "Skipped permanently", nowa: "Not on WhatsApp" };
  function loadArchive() {
    return Store.getOsDoc("contacts-archive").then(function (d) { S.arc = { rows: (d && d.people) || [], q: (S.arc && S.arc.q) || "", why: (S.arc && S.arc.why) || "" }; }, function () { S.arc = { rows: [], err: true, q: "", why: "" }; })
      .then(function () { var el = $("#arcCard"); if (el) el.innerHTML = archiveCard(); });
  }
  function archiveRows() {
    var a = S.arc, q = a.q.trim().toLowerCase(), d = q.replace(/\D/g, "");
    var hit = a.rows.filter(function (x) { return (!a.why || (x.why || []).indexOf(a.why) >= 0) && (!q || (nm(x.c) + " " + (x.c.email || "")).toLowerCase().indexOf(q) >= 0 || (d.length > 2 && String(x.c.phone || "").replace(/\D/g, "").indexOf(d) >= 0)); })
      .sort(function (x, y) { return nm(x.c).localeCompare(nm(y.c)); });
    if (!hit.length) return '<p class="note" style="margin:0">No one found.</p>';
    return hit.slice(0, 50).map(function (x) {
      return '<div class="row" style="justify-content:space-between;flex-wrap:nowrap"><span style="min-width:0;overflow-wrap:anywhere">' + esc(nm(x.c)) + '<br><span class="muted">' + esc([fphone(x.c.phone), (x.why || []).map(function (w) { return WHY[w] || w; }).join(", ")].filter(Boolean).join(" \u00b7 ")) + '</span></span><button class="btn small" type="button" data-act="unarchive" data-id="' + esc(x.c.id) + '" aria-label="Restore ' + esc(nm(x.c)) + '">Restore</button></div>';
    }).join("") + (hit.length > 50 ? '<p class="note" style="margin:0">Showing 50 of ' + hit.length + ". Search to find someone.</p>" : "");
  }
  function archiveCard() {
    var a = S.arc; if (!a) { loadArchive(); return '<p class="note" style="margin:0">Checking the archive...</p>'; }
    if (a.err) return '<p class="note" style="margin:0">Can\'t open the archive right now.</p><button class="btn small" type="button" data-act="arcload">Try again</button>';
    if (!a.rows.length) return '<p class="note" style="margin:0">No one is archived.</p>';
    return '<p style="margin:0"><b class="num">' + a.rows.length + '</b> people, out of your contacts but not deleted.</p>' + (a.open ?
      '<div class="two"><input class="field" id="arcQ" type="search" placeholder="Name or number" aria-label="Search the archive" value="' + esc(a.q) + '"><select class="field" id="arcWhy" aria-label="Reason"><option value="">All reasons</option>' + Object.keys(WHY).map(function (w) { return '<option value="' + w + '"' + (a.why === w ? " selected" : "") + ">" + WHY[w] + "</option>"; }).join("") + '</select></div><div class="stack" id="arcRows">' + archiveRows() + "</div>"
      : '<button class="btn" type="button" data-act="arcopen">Show archived people</button>');
  }
  function unarchive(id) {
    if (S.arcBusy) return; S.arcBusy = true;
    Store.getOsDoc("contacts-archive").then(function (d) {
      var x = ((d && d.people) || []).filter(function (p) { return p.c.id === id; })[0]; if (!x) throw new Error("They are not in the archive any more");
      if (S.contacts.has(id)) return d;                        // already back: never write over a live contact
      var rec = Object.assign({}, x.c, { log: [{ d: today(), t: "Restored from the archive" }].concat(x.c.log || []).slice(0, 60) });
      return addContact(rec).then(function () { toast(nm(rec) + " is back in your contacts"); return d; });
    }).then(function (d) {
      d.people = d.people.filter(function (p) { return p.c.id !== id; });
      return Store.putOsDoc("contacts-archive", d).then(function () { S.arc.rows = d.people; });
    }).catch(function (e) { toast("Not restored: " + ((e && e.message) || "unknown error")); }).then(function () { S.arcBusy = false; var el = $("#arcCard"); if (el) el.innerHTML = archiveCard(); });
  }

  function copyReport() {
    var t = window.HEALTH.report(APP_VERSION);
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast("Copied. Paste it to Claude"); }, function () { saveFile("realtor-os-report.txt", t, "text/plain"); });
  }

  /* ---------- More ---------- */
  function renderMore() {
    var st = S.settings, deals = (st.deals || []).slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
    var h = scorecardCard() + '<div class="card stack"><h2>Goals</h2><div class="two"><label>Listings<input class="field num" id="gList" type="number" min="0" value="' + st.listingsGoal + '"></label><label>Buyers<input class="field num" id="gBuy" type="number" min="0" value="' + st.buyersGoal + '"></label></div><div class="two"><label>Goal year<input class="field num" id="gYear" type="number" min="2026" value="' + st.goalYear + '"></label><label>Daily list size<input class="field num" id="gCap" type="number" min="1" max="100" value="' + st.dailyCap + '"></label></div><p class="note" style="margin:0">Deals count toward a goal when you mark a contact closed with a date in the goal year.</p></div>';
    h += '<div class="card stack" style="margin-top:12px"><h2>Follow-up rhythm</h2><table class="rh"><tr><th>Temperature</th><th>Next follow-up</th></tr>' + TEMPS.map(function (t) { return "<tr><td>" + pill(t) + "</td><td>" + RHYTHM_LABEL[t] + "</td></tr>"; }).join("") + '<tr><td>Closed</td><td>after 2 weeks</td></tr><tr><td>Past client</td><td>every 3 months</td></tr></table><p class="note" style="margin:0">Logging a touch sets the next date from this rhythm. No answer retries in 3 days.</p></div>';
    h += '<div class="card stack" style="margin-top:12px"><h2>Closed deals</h2>' + (deals.length ? deals.map(function (d) { return '<div class="row" style="justify-content:space-between"><span>' + esc(d.name) + ' <span class="muted">' + (d.type === "listing" ? "listing" : "buyer") + ", " + esc(fdate(d.date)) + (d.gross ? ", " + esc(cash(d.gross)) + " gross" : "") + '</span></span><button class="btn small danger" type="button" data-act="deldeal" data-id="' + esc(d.id) + '">Remove</button></div>'; }).join("") : '<p class="note" style="margin:0">No deals yet. Open a contact and tap Mark closed.</p>') + "</div>";
    h += '<div class="card stack" style="margin-top:12px"><h2>Backup</h2><div id="autoBk">' + autoBackup() + '</div><button class="btn" type="button" data-act="backup">Download backup now</button><p class="note" style="margin:0">The file has your private notes, so keep it somewhere safe.</p><div class="sec-lbl">Restore a backup</div>' + restoreCard() + "</div>";
    h += '<div class="card stack" style="margin-top:12px"><h2>Archived contacts</h2><div class="stack" id="arcCard">' + archiveCard() + "</div></div>";
    var unseen = unseenCount();
    h += '<div class="card stack" style="margin-top:12px"><h2>Account</h2><div class="row" style="justify-content:space-between"><span class="muted">Signed in as</span><span style="overflow-wrap:anywhere">' + esc((S.user && S.user.email) || "") + '</span></div><div class="row" style="justify-content:space-between"><span class="muted">Connection</span><span>' + (S.offline ? "Offline, showing saved copy" : (S.live ? "Live sync on" : "Connected, sync starting")) + '</span></div><div class="row" style="justify-content:space-between"><span class="muted">Version</span><span class="num">' + APP_VERSION + '</span></div><button class="btn" type="button" data-act="bell">What\'s new' + (unseen ? " (" + (unseen > 9 ? "9+" : unseen) + ")" : "") + '</button><button class="btn" type="button" data-act="refresh">Refresh from server</button><button class="btn" type="button" data-act="report">Copy problem report</button><button class="btn danger" type="button" data-act="signout">Sign out</button></div>';
    $("#view").innerHTML = h;
  }
  /* ---------- actions ---------- */
  function touch(id, kind) {
    var c = person(id); if (!c) return; var t = today();
    var label = { talked: "Talked", messaged: "Sent a message", noanswer: "No answer" }[kind];
    var days = kind === "noanswer" ? 3 : rhythm(c), nx = addDays(t, days);
    var f = { lastTouch: t, next: nx, log: [{ d: t, t: label }].concat(c.log || []).slice(0, 60) };
    if (c.stage === "New" && kind !== "noanswer") f.stage = pipeOf(c) ? "Cold" : "Nurture";
    save(id, f); toast(nm(c) + ": next " + fdate(nx));
  }
  function setStage(id, stage) { var c = person(id); if (!c) return; var f = { stage: stage }; if (stage === "Closed" && !otherLive(c)) f.next = addDays(today(), 14); save(id, f); }
  function logNote(id, text, type) { var c = person(id); if (!c || !text.trim()) return; var t = today(); save(id, { lastTouch: t, log: [{ d: t, t: (type ? type + ": " : "") + text.trim() }].concat(c.log || []).slice(0, 60) }); }

  /* ---------- sheet ---------- */
  function chips(name, list, cur, labelFn) { return '<div class="chips" role="group" aria-label="' + esc(name) + '">' + list.map(function (v) { return '<button class="chip" type="button" data-set="' + esc(name) + '" data-v="' + esc(v) + '" aria-pressed="' + (v === cur ? "true" : "false") + '">' + esc(labelFn ? labelFn(v) : v) + "</button>"; }).join("") + "</div>"; }
  function openSheet(id) {
    var v = person(id), c = v && person(cidOf(v)); if (!c) return; S.sheetId = c.id; S.did = v.did || ""; S.addDeal = false;
    if (!v.did && !colOf(c)) S.did = (sides(c).filter(live)[0] || {}).did || "";
    var cap = function (s) { return s[0].toUpperCase() + s.slice(1); };
    $("#sheetHost").innerHTML = '<div class="veil" id="veil"><div class="sheet" role="dialog" aria-modal="true" aria-label="' + esc(nm(c)) + '">' +
      '<div class="sheet-top"><h2 id="shName"></h2><button class="btn" type="button" data-act="closesheet">Close</button></div>' +
      '<div id="shReach" class="reach" style="padding:0"></div>' +
      '<div class="sec-lbl">WhatsApp message</div><select class="field" id="shTpl" aria-label="Message template"><option value="">Blank chat</option>' + WA_TEMPLATES.map(function (t) { return '<option value="' + esc(t.id) + '"' + (t.id === defaultTpl(c) ? " selected" : "") + ">" + esc(t.name) + "</option>"; }).join("") + '</select><textarea class="field" id="shMsg" rows="8" style="margin-top:8px" placeholder="Pick a template or type your own message">' + esc(defaultMsg(c)) + '</textarea><div class="row" style="margin-top:8px"><a class="btn primary" id="shWaOpen" style="display:inline-flex;align-items:center;text-decoration:none" target="_blank" rel="noopener" href="' + esc(waUrl(c, defaultMsg(c))) + '">Open in WhatsApp</a><button class="btn" type="button" data-act="copymsg">Copy message</button></div><div class="note">Opens WhatsApp with this text ready. Send it there, then tap Messaged on Today.</div>' +
      '<div class="two" style="margin-top:12px"><label>First name<input class="field" id="shFirst" value="' + esc(c.first) + '"></label><label>Last name<input class="field" id="shLast" value="' + esc(c.last) + '"></label></div>' +
      '<div class="two" style="margin-top:8px"><label>Phone<input class="field" id="shPhone" inputmode="tel" value="' + esc(c.phone) + '"></label><label>Email<input class="field" id="shEmail" inputmode="email" value="' + esc(c.email) + '"></label></div>' +
      '<div class="two" style="margin-top:8px"><label>City<input class="field" id="shCity" value="' + esc(c.city) + '"></label><label>Province<select class="field" id="shProv">' + PROVS.map(function (p) { return "<option" + (p === c.province ? " selected" : "") + ">" + esc(p) + "</option>"; }).join("") + "</select></label></div>" +
      '<div class="sec-lbl">Deals</div><div id="shDeals"></div><div class="sec-lbl">Stage</div><div id="shStage"></div><div class="sec-lbl">Temperature</div><div id="shTemp"></div><div class="sec-lbl">Type</div><div id="shKind"></div><div class="note" id="shPipe" style="margin-top:6px"></div>' +
      '<div class="sec-lbl">Next follow-up</div><div class="row"><input class="field" style="width:auto" id="shNext" type="date" value="' + esc(c.next) + '"><div id="shQuick" class="row"></div></div><div class="note" id="shLast2"></div>' +
      '<div class="sec-lbl" id="shDealLbl">Deal</div><div id="shDealInfo"></div><div id="shDeal"></div><div id="shPast"></div>' +
      '<div class="sec-lbl" id="shBuyLbl">Buyer profile</div><div id="shBuy"></div>' +
      '<div class="sec-lbl">Moments</div><div class="two"><label>Birthday<input class="field" id="shBday" type="date"></label><label>Closed with me<input class="field" id="shClose" type="date"></label></div><div class="note">Birthday year does not matter. These show on Clients the week they happen.</div>' +
      '<div class="sec-lbl">Family</div><div id="shFamily"></div><div class="card stack" style="margin-top:8px"><div class="two"><label>Name<input class="field" id="famName" placeholder="Shveta"></label><label>Relationship<select class="field" id="famRel">' + FAMRELS.map(function (r) { return "<option>" + esc(r) + "</option>"; }).join("") + '</select></label></div><div class="row" style="align-items:flex-end"><label style="flex:1;min-width:0">Birthday<input class="field" id="famBday" type="date"></label><button class="btn" type="button" data-act="addfam">Add</button></div><div class="note">Year does not matter. Their birthdays show on Today the week they happen, with a message to this contact.</div></div>' +
      '<div class="sec-lbl">Email</div><div id="shMail"></div>' +
      '<div class="sec-lbl">Tags</div><div id="shTags" class="chips"></div><div class="row" style="margin-top:8px"><input class="field" style="flex:1" id="shTagIn" placeholder="Add a tag, like type:buyer"><button class="btn small" type="button" data-act="addtag">Add</button></div>' +
      '<div class="sec-lbl">Notes (private)</div><textarea class="field" id="shNotes">' + esc(c.notes) + "</textarea>" +
      '<div class="sec-lbl">History</div><div class="row"><select class="field" style="width:auto" id="shLogType" aria-label="Type of touch"><option>Call</option><option>Text</option><option>WhatsApp</option><option>Email</option><option>Meeting</option><option>Note</option></select><input class="field" style="flex:1" id="shLogIn" placeholder="What happened?"><button class="btn small" type="button" data-act="addlog">Log</button></div><div id="shLog" style="margin-top:6px"></div>' +
      '<div class="sec-lbl">Other</div><div id="shOther" class="note"></div><div class="row" style="margin-top:14px" id="shDanger"></div>' +
      "</div></div>";
    $("#shName").textContent = nm(c);
    refreshSheetParts(); $("#veil").addEventListener("click", function (e) { if (e.target.id === "veil") closeSheet(); });
    $(".sheet").scrollTop = 0;
  }
  /* What the box and the Spotlight Card share: contact buttons, outcome, type, note, profile. */
  function actBody(id) {
    return '<div id="actReach" class="reach act-reach"></div><div id="actAdd"></div>' +
      '<div class="sec-lbl">How did it go?</div><div class="outcomes act-out"><button type="button" data-act="talked" data-id="' + esc(id) + '">Talked</button><button type="button" data-act="messaged" data-id="' + esc(id) + '">Messaged</button><button type="button" data-act="noanswer" data-id="' + esc(id) + '">No answer</button><button type="button" data-act="later" data-id="' + esc(id) + '">Later</button></div>' +
      '<div id="actType"></div>' +
      '<div class="sec-lbl">Add a note</div><div class="act-add n"><input class="field" id="actNote" placeholder="What was said?" aria-label="Note"><button class="btn small" type="button" data-act="actnote">Add</button></div>' +
      '<button class="btn act-prof" type="button" data-act="actprofile">Open full profile</button>';
  }
  /* ---------- the Spotlight Card (v2.14) ----------
     Wide screen: one person in a big card beside the list; tapping a name puts them in it.
     Phone and tablet: the next person sits on top as a card, and a tap on a row opens the box. */
  var spotMq = window.matchMedia("(min-width: 1180px)"), spotEl = null, spotId = null, spotNotes = {}, spotLogAt = 0;
  function spotOn() { return S.tab === "today" && spotMq.matches; }
  function spotNext() { var l = leadList(); return dueList()[0] || l.filter(function (c) { return !c.stage || c.stage === "New"; })[0] || l[0] || null; }
  function spotWho() { var c = spotId && person(spotId); if (!c || c.stage === "Dead") { spotId = null; c = spotNext(); } return c; }
  function spotCard(c) {
    var how = '<button class="btn" type="button" data-act="act" data-id="' + esc(c.id) + '" aria-haspopup="dialog">';
    return '<section class="card spotn" aria-label="Next person to reach"><div class="spot-top"><span class="spot-eye">Next up</span><span class="cr">' + dueText(c) + "</span></div><h2>" + esc(nm(c)) + '</h2><p class="act-sub">' + esc(kindLabel(c)) + " &middot; " + esc(stageLabel(c)) + '</p><div class="spot-go">' +
      (c.phone ? '<a class="btn primary" href="tel:' + esc(c.phone) + '">Call</a><a class="btn" href="' + esc(waUrl(c, defaultMsg(c))) + '" target="_blank" rel="noopener">WhatsApp</a>' + how + "Log</button>" : how + "Add a phone or log</button>") + "</div></section>";
  }
  function paintSpot() {
    var c = spotWho(); if (!c) return;
    if (!spotEl) { spotEl = document.createElement("section"); spotEl.className = "card spotc"; }
    var here = $("#spotHere"); if (!here) return; if (spotEl.parentNode !== here) here.appendChild(spotEl);
    if (spotEl.dataset.id !== c.id) {
      var old = spotEl.querySelector("#actNote"); if (old && spotEl.dataset.id) spotNotes[spotEl.dataset.id] = old.value;
      spotEl.dataset.id = c.id;
      spotEl.setAttribute("aria-label", "Spotlight: " + nm(c));
      spotEl.innerHTML = '<p class="spot-eye" id="spotEye"></p><div class="act-top"><span id="actAv"></span><div class="dh"><h2 id="actName"></h2><p class="act-sub" id="actSub"></p></div></div>' + actBody(c.id);
      spotEl.querySelector("#actNote").value = spotNotes[c.id] || "";
    }
    S.actId = c.id; refreshAct();
    $("#spotEye").textContent = spotId ? "Selected" : "Next up";
    document.querySelectorAll("#view .crow-b").forEach(function (b) { var on = b.dataset.id === c.id; b.removeAttribute("aria-haspopup"); b.setAttribute("aria-pressed", on ? "true" : "false"); b.parentNode.classList.toggle("on", on); });
  }
  function pickSpot(id) { if (!S.contacts.has(id)) return; spotId = id; paintSpot(); if (spotEl) spotEl.scrollTop = 0; }
  /* After an outcome the card moves to the next person. A double tap must not log that person too. */
  function spotLogged() { spotLogAt = Date.now(); if (spotEl) { delete spotNotes[spotEl.dataset.id]; var n = spotEl.querySelector("#actNote"); if (n) n.value = ""; } spotId = null; }
  function spotBusy(el) { return !!(spotEl && spotEl.contains(el) && Date.now() - spotLogAt < 800); }
  function onSpotMq() { if (S.tab !== "today") return; if (S.sheetId === "__act") { spotId = S.actId; closeSheet(); } else scheduleRender(); }
  if (spotMq.addEventListener) spotMq.addEventListener("change", onSpotMq); else if (spotMq.addListener) spotMq.addListener(onSpotMq);
  /* ---------- the action modal: tap a lead or a due row, then do the thing ---------- */
  function openAct(id) {
    var c = person(id); if (!c) return; S.sheetId = "__act"; S.actId = id;
    $("#sheetHost").innerHTML = '<div class="veil" id="veil"><div class="sheet act" role="dialog" aria-modal="true" aria-labelledby="actName" tabindex="-1">' +
      '<div class="act-top"><span id="actAv"></span><div class="dh"><h2 id="actName"></h2><p class="act-sub" id="actSub"></p></div><button class="btn" type="button" data-act="closesheet">Close</button></div>' +
      actBody(id) + "</div></div>";
    refreshAct();
    $("#veil").addEventListener("click", function (e) { if (e.target.id === "veil") closeSheet(); });
    var sh = $(".sheet.act"); if (sh) sh.focus();
  }
  /* Updates only what can change (name, status, contact buttons); never the boxes you are typing in. */
  function refreshAct() {
    var c = person(S.actId); if (!c) { closeSheet(); return; }
    if (!$("#actName")) return;
    $("#actAv").innerHTML = avatar(c);
    $("#actName").textContent = nm(c);
    $("#actSub").innerHTML = esc(kindLabel(c)) + " &middot; " + esc(stageLabel(c)) + " &middot; " + dueText(c);
    $("#actReach").innerHTML = (c.phone || c.email) ? reachRow(c) : "";
    var need = (c.phone ? "" : "p") + (c.email ? "" : "e"), add = $("#actAdd");
    if (add.dataset.need !== need) {
      add.dataset.need = need;
      add.innerHTML = need ? '<div class="sec-lbl">' + (need === "pe" ? "No phone or email yet" : "Add the missing one") + '</div><div class="act-add">' + (c.phone ? "" : '<input class="field" id="actPhone" inputmode="tel" placeholder="Phone" aria-label="Phone">') + (c.email ? "" : '<input class="field" id="actEmail" inputmode="email" placeholder="Email" aria-label="Email">') + '<button class="btn small" type="button" data-act="actcontact">Save</button></div>' : "";
    }
    var ty = $("#actType"), tn = c.kind ? "" : "1";
    if (ty.dataset.need !== tn) {
      ty.dataset.need = tn;
      ty.innerHTML = tn ? '<div class="sec-lbl">Type</div><div class="chips" role="group" aria-label="Type of lead">' + KINDS.map(function (k) { return '<button class="chip" type="button" data-act="acttype" data-v="' + k + '" aria-pressed="false">' + capw(k) + "</button>"; }).join("") + '</div><p class="note" style="margin:6px 0 0">Pick one to put them on the pipeline.</p>' : "";
    }
  }
  function saveActContact() {
    var c = person(S.actId); if (!c) return;
    var pi = $("#actPhone"), ei = $("#actEmail"), f = {}, tags = (c.tags || []).slice();
    if (pi && pi.value.trim()) { var ph = normPhone(pi.value); if (ph.replace(/\D/g, "").length < 10) { toast("Check the phone number"); pi.focus(); return; } f.phone = ph; if (tags.indexOf("ch:phone") < 0) tags.push("ch:phone"); }
    if (ei && ei.value.trim()) { var em = ei.value.trim().toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { toast("Check the email"); ei.focus(); return; } f.email = em; if (tags.indexOf("ch:email") < 0) tags.push("ch:email"); }
    if (!f.phone && !f.email) { toast("Type a phone or an email"); var fx = pi || ei; if (fx) fx.focus(); return; }
    f.tags = tags; save(c.id, f); toast("Saved");
  }
  function closeSheet() { S.sheetId = null; S.did = ""; S.addDeal = false; S.actId = null; S.confirmDelete = false; $("#sheetHost").innerHTML = ""; scheduleRender(); }
  function refreshSheetParts() {
    var c = person(S.sheetId); if (!c || !$("#shStage")) return;
    var cap = function (s) { return s[0].toUpperCase() + s.slice(1); };
    $("#shName").textContent = nm(c);
    $("#shReach").innerHTML = reachRow(c);
    var v = person(vid()); if (!v) { S.did = ""; v = c; }
    var pp = pipeOf(v), cl = colOf(v), db = dealsBar(c), dbh = $("#shDeals"); if (dbh.dataset.sig !== db) { dbh.dataset.sig = db; dbh.innerHTML = db; }
    $("#shStage").innerHTML = chips("stage", pp ? PIPES[pp].stages.concat(v.did ? ["Past client"] : ["Nurture", "Past client", "Dead"]) : ["New", "Nurture", "Past client", "Dead"], cl || v.stage, function (v) { return stName(pp, v); });
    $("#shPipe").textContent = pp ? (cl ? "On the " + PIPES[pp].label + " board, " + stName(pp, cl) + "." : "Not on the board right now (" + (v.stage || "New") + ").") : "Pick Buyer, Seller or Investor to put this contact on a board.";
    $("#shTemp").innerHTML = chips("temp", TEMPS, c.temp, cap);
    $("#shKind").innerHTML = chips("kind", KINDS, v.kind, cap);
    var nx = $("#shNext"); if (nx && nx !== document.activeElement) nx.value = c.next || "";
    refreshBuy(v); $("#shBuyLbl").hidden = $("#shBuy").hidden = pp === "seller" && !v.buy; refreshFamily(c);
    var bd = $("#shBday"); if (bd && bd !== document.activeElement) bd.value = mmdd(c.birthday) ? "2000-" + mmdd(c.birthday) : "";
    var cl = $("#shClose"); if (cl && cl !== document.activeElement) cl.value = c.closeDate || "";
    $("#shQuick").innerHTML = [["+2d", 2], ["+1w", 7], ["+1m", 30], ["+3m", 90]].map(function (q) { return '<button class="btn small" type="button" data-act="quick" data-n="' + q[1] + '">' + q[0] + "</button>"; }).join("");
    $("#shLast2").textContent = c.lastTouch ? "Last touch " + fdate(c.lastTouch) + ". " + (c.next ? diff(today(), c.next) + " days until next." : "") : "No touches logged yet.";
    $("#shTags").innerHTML = (c.tags || []).map(function (t) { return '<span class="tag">' + esc(t) + '<button type="button" data-act="rmtag" data-t="' + esc(t) + '" aria-label="Remove tag ' + esc(t) + '">&times;</button></span>'; }).join("") || '<span class="note">No tags</span>';
    $("#shLog").innerHTML = (c.log || []).map(function (l) { return '<div class="logrow"><span class="d">' + esc(fdate(l.d)) + "</span><span>" + esc(l.t) + "</span></div>"; }).join("") || '<span class="note">Nothing logged yet.</span>';
    startTasks(); $("#shPast").innerHTML = pastDeals(c); var di = dealInfo(v), dh = $("#shDealInfo"); if (dh.dataset.sig !== di) { dh.dataset.sig = di; dh.innerHTML = di; }
    $("#shDeal").innerHTML = v.deal && v.deal.closed ? "" : '<button class="btn" type="button" data-act="dealmode">Mark ' + (pp === "seller" ? "sold" : "closed") + "</button>"; $("#shDealLbl").textContent = pp === "seller" ? "Listing and offers" : "Deal"; reconcile(v);
    $("#shOther").innerHTML = "Source: " + esc(c.source || "none") + (c.added ? " | Added " + esc(fdate(c.added)) : "") + (c.other ? "<br>Other numbers and emails: " + esc(c.other) : "") + (c.flags ? "<br>Flags: " + esc(c.flags) : "");
    updateWa();
    if (window.CDMailUI && $("#shMail")) window.CDMailUI.contactPart(c);
    $("#shDanger").innerHTML = S.confirmDelete ? '<button class="btn danger" type="button" data-act="delnow">Delete forever</button><button class="btn" type="button" data-act="delcancel">Keep</button>' : '<button class="btn" type="button" data-act="dead">Move to Dead</button><button class="btn danger" type="button" data-act="delask">Delete</button>';
  }
  function sheetChange(e) {
    var id = vid(), c = person(id); if (!c) return; var t = e.target, f = {};
    if (t.dataset && t.dataset.fam) {
      var row = t.closest(".famrow"), fid = row && row.dataset.fid, k = t.dataset.fam;
      f.family = (c.family || []).map(function (m) { if (m.id !== fid) return m; var n = Object.assign({}, m); if (k === "name") n.name = t.value.trim() || m.name; else if (k === "rel") n.rel = t.value; else n.birthday = t.value ? t.value.slice(5) : ""; return n; });
      save(id, f); return;
    }
    if (t.id === "shFirst") f.first = t.value.trim();
    else if (t.id === "shLast") f.last = t.value.trim();
    else if (t.id === "shPhone") { f.phone = normPhone(t.value); t.value = f.phone; if (f.phone && !/^\+1\d{10}$/.test(f.phone)) toast("Saved, but this is not a Canadian +1 number"); }
    else if (t.id === "shEmail") f.email = t.value.trim().toLowerCase();
    else if (t.id === "shCity") f.city = t.value.trim();
    else if (t.id === "shNotes") f.notes = t.value;
    else if (t.id === "shNext") f.next = t.value;
    else if (t.id === "shBday") f.birthday = t.value ? t.value.slice(5) : "";
    else if (t.id === "shClose") f.closeDate = t.value;
    else if (/^buy(Min|Max|Areas|Beds|Time|Must)$/.test(t.id)) f.buy = readBuy(c);
    else if (t.id === "shTpl") { var tp = tplById(t.value); $("#shMsg").value = tp ? fillMsg(tp.body, c) : ""; updateWa(); }
    else if (t.id === "shProv") { f.province = t.value; var tg = (c.tags || []).filter(function (x) { return x.indexOf("prov:") !== 0; }); tg.push("prov:" + PROV_TAG[t.value]); f.tags = tg; }
    if (Object.keys(f).length) save(id, f);
  }
  function openAdd() {
    $("#sheetHost").innerHTML = '<div class="veil" id="veil"><div class="sheet" role="dialog" aria-modal="true" aria-label="Add lead"><div class="sheet-top"><h2>Add lead</h2><button class="btn" type="button" data-act="closesheet">Cancel</button></div><div class="stack">' +
      '<div class="two"><label>First name<input class="field" id="nFirst"></label><label>Last name<input class="field" id="nLast"></label></div><div class="two"><label>Phone<input class="field" id="nPhone" inputmode="tel" placeholder="403 555 0123"></label><label>Email<input class="field" id="nEmail" inputmode="email"></label></div>' +
      '<div class="two"><label>Source<select class="field" id="nSource">' + SOURCES.map(function (s) { return "<option>" + esc(s) + "</option>"; }).join("") + '</select></label><label>Province<select class="field" id="nProv">' + PROVS.map(function (p) { return "<option" + (p === "Alberta" ? " selected" : "") + ">" + esc(p) + "</option>"; }).join("") + '</select></label></div>' +
      '<label>Looking to<select class="field" id="nKind"><option value="">Not sure yet</option><option value="buyer">Buy</option><option value="seller">Sell</option><option value="investor">Invest</option></select></label><label>Note<textarea class="field" id="nNote" placeholder="What are they looking for?"></textarea></label><p class="note" style="margin:0">New leads are hot and due right away.</p><button class="btn primary" type="button" data-act="createlead">Add lead</button></div></div></div>';
    $("#veil").addEventListener("click", function (e) { if (e.target.id === "veil") closeSheet(); });
    S.sheetId = "__new";
  }
  /* Adds a whole new contact (Tell Claude uses this). Resolves once the database has it; on failure the contact is taken back off the screen. */
  function addContact(rec) {
    if (!S.user) return Promise.reject(new Error("Not signed in"));
    S.contacts.set(rec.id, rec); scheduleRender();
    var ok = false;
    return chain("c:" + rec.id, function () { return Store.put(rec).then(function () { ok = true; }); }, function () { S.contacts.delete(rec.id); }).then(function () {
      if (!ok) throw new Error("Contact not saved");
    });
  }
  function createLead() {
    var first = $("#nFirst").value.trim(), last = $("#nLast").value.trim(), phone = normPhone($("#nPhone").value), email = $("#nEmail").value.trim().toLowerCase();
    if (!first && !last && !phone && !email) { toast("Add a name, phone or email"); return; }
    var src = $("#nSource").value, prov = $("#nProv").value, t = today(), id = "n" + Date.now().toString(36);
    var rec = { id: id, first: first, last: last, email: email, phone: phone, province: prov, city: "", source: src, rel: "Lead", tags: ["src:" + slug(src), "prov:" + PROV_TAG[prov]].concat(phone ? ["ch:phone"] : [], email ? ["ch:email"] : []), lang: "", added: t, other: "", flags: "", notes: $("#nNote").value.trim(), stage: "New", temp: "hot", kind: $("#nKind").value, next: t, lastTouch: "", log: [{ d: t, t: "Added" }] };
    if (!S.user) return; S.contacts.set(id, rec);
    chain("c:" + id, function () { return Store.put(rec).then(function () { toast("Lead added. They are due now."); }); }, function () { S.contacts.delete(id); });
    closeSheet(); S.tab = "today"; location.hash = "today"; scheduleRender();
  }

  /* What email.js (the Gmail sending part) is allowed to use. */
  window.CDApp = { osStats: osStats, osText: osText, S: S, $: $, esc: esc, toast: toast, today: today, addDays: addDays, fdate: fdate, nm: nm, greetName: greetName, all: all, opt: opt, chips: chips,
    TEMPS: TEMPS, KINDS: KINDS, PROVS: PROVS, ALL_STAGES: ALL_STAGES, stageLabel: stageLabel, sides: sides, buySide: buySide, save: save, saveMany: saveMany, saveSettings: saveSettings, patchNow: patchNow,
    render: scheduleRender, closeSheet: closeSheet, openSheet: function (id) { openSheet(id); }, addContact: addContact,
    normPhone: normPhone, fphone: fphone, slug: slug, PROV_TAG: PROV_TAG, SOURCES: SOURCES, BTYPES: BTYPES, BTIMES: BTIMES, BPRE: BPRE, money: money, budgetText: budgetText, openLists: function (f) { S.f = Object.assign({ q: "", prov: "", temp: "", stage: "", kind: "", source: "", tag: "", email: false, phone: false, consent: "", group: "", limit: 60 }, f || {}); setTab("lists"); } };

  /* ---------- events ---------- */
  document.addEventListener("click", function (e) {
    var el = e.target.closest("[data-open],[data-act],[data-set],[data-tab]"); if (!el) return;
    if (el.dataset.tab) { setTab(el.dataset.tab); return; }
    if (el.dataset.open) { openSheet(el.dataset.open); return; }
    if (el.dataset.set) { var id = vid(), k = el.dataset.set, v = el.dataset.v; if (k === "stage") { var sc = person(id), sl = colOf(sc); if (v === sl) return; if (askFor(sc, v)) openAsk(id, v, true); else if (sl === "Closed" && v === "Under contract") commitMove(id, v); else setStage(id, v); } else if (k === "temp") { var c = person(id), cap = addDays(today(), RHYTHM[v]), f = { temp: v }; if (!c.next || c.next > cap) f.next = cap; save(id, f); } else if (k === "kind") { setKind(id, v); } else if (k === "btype") { var bb = readBuy(person(id)), ti = bb.types.indexOf(v); if (ti >= 0) bb.types.splice(ti, 1); else bb.types.push(v); save(id, { buy: bb }); } else if (k === "bpre") { var bp = readBuy(person(id)); bp.pre = bp.pre === v ? "" : v; save(id, { buy: bp }); } return; }
    var a = el.dataset.act, id2 = el.dataset.id;
    if (a === "backup") exportBackup();
    else if (a === "bkget") downloadNight();
    else if (a === "arcopen") { S.arc.open = true; $("#arcCard").innerHTML = archiveCard(); }
    else if (a === "arcload") { S.arc = null; $("#arcCard").innerHTML = archiveCard(); }
    else if (a === "unarchive") unarchive(id2);
    else if (a === "report") copyReport();
    else if (a === "match") openMatch();
    else if (a === "addfam") {
      var fc = person(S.sheetId), fnm = $("#famName").value.trim(); if (!fc) return;
      if (!fnm) { toast("Add a name"); return; }
      save(fc.id, { family: (fc.family || []).concat([{ id: "f" + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36), name: fnm, rel: $("#famRel").value, birthday: $("#famBday").value ? $("#famBday").value.slice(5) : "" }]) });
      $("#famName").value = ""; $("#famBday").value = ""; toast("Family member added");
    }
    else if (a === "delfam") { var dc = person(S.sheetId); if (dc) save(dc.id, { family: (dc.family || []).filter(function (m) { return m.id !== el.dataset.fid; }) }); }
    else if (a === "addbuy") { var abc = person(vid()); if (abc) save(abc.id, { buy: { min: "", max: "", areas: "", types: [], beds: "", time: "", pre: "", must: "" } }); }
    else if (a === "momentdone") { var mc = person(id2); if (mc) { var mt = today(); save(id2, { moments: (mc.moments || []).concat([el.dataset.key]), lastTouch: mt, log: [{ d: mt, t: el.dataset.kind === "birthday" ? "Birthday wishes sent" : (el.dataset.kind === "familybday" ? "Family birthday wishes sent (" + el.dataset.name + ")" : "Home anniversary message sent") }].concat(mc.log || []).slice(0, 60) }); toast("Logged for " + nm(mc)); } }
    else if (a === "period") { S.period = el.dataset.v; render(); }
    else if (a === "addspend") {
      var amt = Number(String($("#spAmount").value).replace(/[$,\s]/g, ""));
      if (!(amt > 0)) { toast("Enter an amount"); return; }
      saveSettings({ spend: (S.settings.spend || []).concat([{ id: "s" + Date.now().toString(36), source: $("#spSource").value, amount: Math.round(amt * 100) / 100, date: $("#spDate").value || today() }]) }); toast("Spend logged");
    }
    else if (a === "delspend") saveSettings({ spend: (S.settings.spend || []).filter(function (x) { return x.id !== id2; }) });
    else if (a === "restorego") runRestore();
    else if (a === "restorecancel") { S.pendingRestore = null; S.restoreError = ""; render(); }
    else if (a === "refresh") { toast("Refreshing..."); reload().then(function () { if (!S.offline) toast("Up to date"); }); }
    else if (a === "signout") signOutNow();
    else if (a === "gotab") setTab(el.dataset.v);
    else if (a === "copy") { var v2 = el.dataset.v; var done = function () { toast("Copied " + v2); }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(v2).then(done, function () { toast(v2); }); else toast(v2); }
    else if (a === "copymsg") { var mv = ($("#shMsg") || {}).value || ""; if (!mv.trim()) { toast("Nothing to copy"); return; } if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(mv).then(function () { toast("Message copied"); }, function () { toast("Select the text and copy it"); }); else toast("Select the text and copy it"); }
    else if (a === "talked" || a === "messaged" || a === "noanswer") { if (spotBusy(el)) return; var inSpot = spotEl && spotEl.contains(el); touch(id2, a); if (inSpot) spotLogged(); if (S.sheetId === "__act") closeSheet(); }
    else if (a === "later") { if (spotBusy(el)) return; var inSp = spotEl && spotEl.contains(el); save(id2, { next: addDays(today(), 7) }); toast("Moved to next week"); if (inSp) spotLogged(); if (S.sheetId === "__act") closeSheet(); }
    else if (a === "act") { if (spotOn()) pickSpot(id2); else openAct(id2); }
    else if (a === "acttype") { var ac = person(S.actId); if (ac) save(ac.id, kindFields(ac, el.dataset.v)); }
    else if (a === "actnote") { var ni = $("#actNote"); if (S.actId && ni && ni.value.trim()) { logNote(S.actId, ni.value, "Note"); ni.value = ""; toast("Note added"); } else if (ni) ni.focus(); }
    else if (a === "actprofile") { var pid = S.actId; closeSheet(); if (pid) openSheet(pid); }
    else if (a === "actcontact") saveActContact();
    else if (a === "showall") { S.showAllDue = true; render(); }
    else if (a === "pipemore") { S.pipeMore[el.dataset.stage] = (S.pipeMore[el.dataset.stage] || 25) + 25; render(); }
    else if (a === "clearf") { S.f = { q: "", prov: "", temp: "", stage: "", kind: "", source: "", tag: "", email: false, phone: false, consent: "", group: "", limit: 60 }; listsShellFor = ""; render(); }
    else if (a === "cuspread") openSpread();
    else if (a === "cuspreadgo") spreadGo();
    else if (a === "fgroup") { S.f.group = S.f.group === el.dataset.v ? "" : el.dataset.v; S.f.limit = 60; listsShellFor = ""; render(); }
    else if (a === "selmode") { S.selecting = !S.selecting; if (!S.selecting) S.selected.clear(); $("#bulkHost").dataset.n = ""; render(); }
    else if (a === "selall") { filtered().forEach(function (c) { S.selected.add(c.id); }); $("#bulkHost").dataset.n = ""; render(); }
    else if (a === "selnone") { S.selected.clear(); $("#bulkHost").dataset.n = ""; render(); }
    else if (a === "listmore") { S.f.limit += 60; render(); }
    else if (a === "bulkgo") bulkApply();
    else if (a === "filters") { S.showF = !S.showF; renderLists(); }
    else if (a === "export") exportCsv(filtered().filter(function (c) { return S.selected.has(c.id); }), "contacts-" + today() + ".csv");
    else if (a === "deldeal") { saveSettings({ deals: (S.settings.deals || []).filter(function (d) { return d.id !== id2; }) }); }
    else if (a === "closesheet") closeSheet();
    else if (a === "quick") { save(S.sheetId, { next: addDays(today(), Number(el.dataset.n)) }); }
    else if (a === "addtag") { var inp = $("#shTagIn"), tg = cleanTag(inp.value); var c3 = person(S.sheetId); if (tg && (c3.tags || []).indexOf(tg) < 0) save(S.sheetId, { tags: (c3.tags || []).concat([tg]) }); inp.value = ""; }
    else if (a === "rmtag") { var c4 = person(S.sheetId); save(S.sheetId, { tags: (c4.tags || []).filter(function (x) { return x !== el.dataset.t; }) }); }
    else if (a === "addlog") { var li = $("#shLogIn"); logNote(S.sheetId, li.value, $("#shLogType").value); li.value = ""; }
    else if (a === "dealedit") openAsk(vid(), "", true, el.dataset.v);
    else if (a === "dealmode") openAsk(vid(), "Closed", true);
    else if (a === "pickdeal") { S.did = el.dataset.v; refreshSheetParts(); }
    else if (a === "adddealask") { S.addDeal = !!el.dataset.v; refreshSheetParts(); }
    else if (a === "adddeal") { S.addDeal = false; S.did = String(addDeal(S.sheetId, el.dataset.v)).split("~")[1] || ""; refreshSheetParts(); }
    else if (a === "rmdeal") { removeDeal(vid()); refreshSheetParts(); }
    else if (a === "pipe") { S.pipe = el.dataset.v === "seller" ? "seller" : "buyer"; try { localStorage.setItem("cd.pipe", S.pipe); } catch (e) {} render(); }
    else if (a === "pickopen") openPick();
    else if (a === "bell") openNews();
    else if (a === "pkadd") { var pc0 = person(id2); addToPipe(id2, S.pipe); toast("Added to " + PIPES[S.pipe].label + (pc0 ? ": " + nm(pc0) : "")); }
    else if (a === "settype") { var sc = person(id2); if (sc) save(id2, kindFields(sc, el.dataset.v)); }
    else if (a === "dead") { save(S.sheetId, { stage: "Dead" }); toast("Moved to Dead"); closeSheet(); }
    else if (a === "delask") { S.confirmDelete = true; refreshSheetParts(); }
    else if (a === "delcancel") { S.confirmDelete = false; refreshSheetParts(); }
    else if (a === "delnow") { var did = S.sheetId, old = person(did); S.contacts.delete(did); chain("c:" + did, function () { return Store.remove(did).then(function () { toast("Deleted"); }); }, function () { if (old) S.contacts.set(did, old); }); closeSheet(); }
    else if (a === "createlead") createLead();
  });
  document.addEventListener("change", function (e) {
    var t = e.target;
    if (t.id === "mType" || t.id === "mBeds") { renderMatchResults(); return; }
    if (t.id === "arcWhy") { S.arc.why = t.value; $("#arcRows").innerHTML = archiveRows(); return; }
    if (t.id === "restoreFile") { var rf = t.files && t.files[0]; t.value = ""; readRestore(rf); return; }
    if (t.closest && t.closest(".sheet")) { sheetChange(e); return; }
    if (t.dataset && t.dataset.sel) { if (t.checked) S.selected.add(t.dataset.sel); else S.selected.delete(t.dataset.sel); $("#bulkHost").dataset.n = ""; renderBulk(); return; }
    var map = { fprov: "prov", ftemp: "temp", fstage: "stage", fkind: "kind", fsource: "source", fconsent: "consent" };
    if (map[t.id]) { S.f[map[t.id]] = t.value; S.f.limit = 60; renderLists(); }
    else if (t.id === "femail") { S.f.email = t.checked; S.f.limit = 60; renderLists(); }
    else if (t.id === "fphone") { S.f.phone = t.checked; S.f.limit = 60; renderLists(); }
    else if (t.id === "gList") saveSettings({ listingsGoal: Math.max(0, Number(t.value) || 0) });
    else if (t.id === "gBuy") saveSettings({ buyersGoal: Math.max(0, Number(t.value) || 0) });
    else if (t.id === "gYear") saveSettings({ goalYear: Number(t.value) || 2027 });
    else if (t.id === "gCap") saveSettings({ dailyCap: Math.min(100, Math.max(1, Number(t.value) || 15)) });
  });
  var qTimer;
  document.addEventListener("input", function (e) {
    var t = e.target;
    if (t.id === "fq") { S.f.q = t.value; S.f.limit = 60; clearTimeout(qTimer); qTimer = setTimeout(renderLists, 150); }
    else if (t.id === "ftag") { S.f.tag = t.value; S.f.limit = 60; clearTimeout(qTimer); qTimer = setTimeout(renderLists, 150); }
    else if (t.id === "arcQ") { S.arc.q = t.value; $("#arcRows").innerHTML = archiveRows(); }
    else if (t.id === "shMsg") updateWa();
    else if (t.id === "pkQ") { clearTimeout(qTimer); qTimer = setTimeout(renderPickResults, 120); }
    else if (t.id === "mPrice" || t.id === "mArea") { clearTimeout(qTimer); qTimer = setTimeout(renderMatchResults, 150); }
  });
  document.addEventListener("change", function (e) {
    var t = e.target, c = t.dataset && t.dataset.dsub && person(vid()); if (c && c.deal) TD.toggleSub(c.deal.task, t.dataset.dsub, t.checked);
    c = t.dataset && person(vid()); if (c && t.dataset.litem) tickListing(c, +t.dataset.litem, t.checked); else if (c && t.dataset.ocond) tickCond(c, +t.dataset.ocond, t.checked);
  });
  /* Pipeline: board.js moves the card on screen, this saves it. */
  if (window.BOARD) Object.assign(window.BOARD.api, {
    slot: function (id, stage) { /* where the card will sort to in that column */
      var c = person(id), p = c && pipeOf(c); if (!c) return 0; var me = Object.assign({}, c, { stage: stage });
      return allSides().filter(function (x) { return x.id !== id && pipeOf(x) === p && colOf(x) === stage; }).concat([me]).sort(byPriority).indexOf(me);
    },
    move: moveCard, asks: function (id, stage) { return !!askFor(person(id), stage); }, done: scheduleRender
  });
  /* Without a mouse or finger: Shift and an arrow key moves the card you are on. */
  document.addEventListener("keydown", function (e) {
    if (!e.shiftKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight") || !e.target.closest) return;
    var pc = e.target.closest(".board .pc[data-id]"), c = pc && person(pc.dataset.id); if (!c) return;
    var st = PIPES[pipeOf(c)].stages.concat(["Past client"]), to = st[st.indexOf(colOf(c)) + (e.key === "ArrowRight" ? 1 : -1)]; if (!to) return;
    e.preventDefault(); moveCard(c.id, to);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && S.sheetId) closeSheet();
    if (e.key === "Enter" && e.target.id === "actNote") { e.preventDefault(); $('[data-act="actnote"]').click(); }
    if (e.key === "Enter" && (e.target.id === "actPhone" || e.target.id === "actEmail")) { e.preventDefault(); $('[data-act="actcontact"]').click(); }
    if (e.key === "Enter" && e.target.id === "shTagIn") { e.preventDefault(); $('[data-act="addtag"]').click(); }
    if (e.key === "Enter" && e.target.id === "shLogIn") { e.preventDefault(); $('[data-act="addlog"]').click(); }
  });
  $("#addBtn").addEventListener("click", openAdd);

  function setTab(t) {
    if (TABS.indexOf(t) < 0) t = "today"; var was = S.tab; S.tab = t;
    window.SLIDE(was, t, function () { if (location.hash !== "#" + S.tab) location.hash = S.tab; listsShellFor = ""; S.showAllDue = false; window.scrollTo(0, 0); render(); });
  }
  window.addEventListener("hashchange", function () { var t = location.hash.slice(1); if (TABS.indexOf(t) >= 0 && t !== S.tab) { S.tab = t; listsShellFor = ""; render(); } });

  /* ---------- sign-in ---------- */
  function showAuth(msg, setup) {
    document.body.classList.add("locked");
    var h = $("#authHost");
    if (setup) { h.innerHTML = '<div class="auth"><div class="card stack"><h1>Realtor OS</h1><p style="margin:0">This copy is not connected to a database yet.</p><p class="note" style="margin:0">Open <b>config.js</b> and fill in your Supabase project URL and anon key, then reload. The README lists the steps.</p></div></div>'; return; }
    if (!$("#loginForm")) h.innerHTML = '<div class="auth"><form class="card stack" id="loginForm" autocomplete="on"><h1>Realtor OS</h1><p class="note" style="margin:0">Private. Sign in to open your contacts.</p><label>Email<input class="field" id="lEmail" name="email" type="email" autocomplete="username" inputmode="email" autocapitalize="off" autocorrect="off" spellcheck="false" required></label><label>Password<input class="field" id="lPass" name="password" type="password" autocomplete="current-password" required></label><div class="late" id="lErr" role="alert"></div><button class="btn primary" type="submit" id="lBtn">Sign in</button></form></div>';
    var err = $("#lErr"); if (err) err.textContent = msg || "";
  }
  function hideAuth() { document.body.classList.remove("locked"); $("#authHost").innerHTML = ""; }
  document.addEventListener("submit", function (e) {
    if (e.target.id !== "loginForm") return;
    e.preventDefault();
    var em = $("#lEmail").value.trim(), pw = $("#lPass").value, btn = $("#lBtn"), er = $("#lErr");
    if (!em || !pw) { er.textContent = "Enter your email and password."; return; }
    btn.disabled = true; btn.textContent = "Signing in..."; er.textContent = ""; S.typed = true;
    Store.signIn(em, pw).then(function (session) { handleSession(session); }, function (err) {
      S.typed = false; var b = $("#lBtn"); if (b) { b.disabled = false; b.textContent = "Sign in"; }
      var e2 = $("#lErr"); if (e2) e2.textContent = (err && err.message) || "Could not sign in.";
    });
  });
  function handleSession(session) {
    if (!session || !session.user) {
      if (S.user || !$("#loginForm")) { stopData(); S.user = null; S.contacts = new Map(); S.loaded = false; S.pend = {}; S.sheetId = null; $("#sheetHost").innerHTML = ""; clearCache(); showAuth(); }
      return;
    }
    if (S.typed) { location.replace("home.html"); return; }   // signing in opens Home first
    if (S.user && S.user.id === session.user.id) { S.user = session.user; return; }
    S.user = session.user; hideAuth(); startData();
  }
  function signOutNow() { Store.signOut().then(function () { handleSession(null); }); }

  /* ---------- local copy + live data ---------- */
  var CACHE_KEY = "cd.cache.v1", cacheTimer;
  function readCache() { try { var j = JSON.parse(localStorage.getItem(CACHE_KEY) || "null"); if (j && S.user && j.uid === S.user.id && Array.isArray(j.contacts)) return j; } catch (e) {} return null; }
  function writeCache() { clearTimeout(cacheTimer); cacheTimer = setTimeout(function () { if (!S.user) return; try { localStorage.setItem(CACHE_KEY, JSON.stringify({ uid: S.user.id, t: Date.now(), settings: S.settings, contacts: all() })); } catch (e) {} }, 500); }
  function clearCache() { clearTimeout(cacheTimer); try { localStorage.removeItem(CACHE_KEY); } catch (e) {} }

  /* Home hands over "open this person" or "new lead"; this page does it once the contacts are here. */
  function fromHome(fresh) {
    if (!S.user || !S.loaded) return;
    try {
      var id = sessionStorage.getItem("cd.open");
      if (sessionStorage.getItem("cd.new")) { sessionStorage.removeItem("cd.new"); openAdd(); return; }
      if (id && S.contacts.has(id)) { sessionStorage.removeItem("cd.open"); openSheet(id); }
      else if (id && fresh) sessionStorage.removeItem("cd.open");
    } catch (e) {}
  }

  function startData() {
    S.offline = false; S.live = false; S.wasDown = false; S.loadError = "";
    var c = readCache();
    if (c) { S.contacts = new Map(c.contacts.map(function (r) { return [r.id, r]; })); S.settings = Object.assign({}, DEFAULT_SETTINGS, c.settings || {}); S.loaded = true; }
    else { S.contacts = new Map(); S.settings = Object.assign({}, DEFAULT_SETTINGS); S.loaded = false; }
    clearTimeout(S.noteTimer); S.noteTimer = setTimeout(function () { S.connectNote = true; scheduleRender(); }, 10000);
    render();
    fromHome(false);
    Store.subscribe({
      contact: applyRemote,
      settings: function (d) { if (!S.pend.settings && (d.rev || 0) >= (S.settings.rev || 0)) { S.settings = Object.assign({}, DEFAULT_SETTINGS, d); writeCache(); scheduleRender(); } },
      status: function (st) {
        if (st === "SUBSCRIBED") { var again = S.wasDown; S.live = true; S.wasDown = false; if (again) reload(); }
        else if (st === "CLOSED" || st === "CHANNEL_ERROR" || st === "TIMED_OUT") { S.live = false; S.wasDown = true; }
        if (S.tab === "more") scheduleRender();
      }
    });
    return reload();
  }
  function stopData() { Store.unsubscribe(); clearTimeout(S.noteTimer); }
  function reload() {
    if (!S.user) return Promise.resolve();
    var uid = S.user.id;
    return Store.loadAll().then(function (res) {
      if (!S.user || S.user.id !== uid) return;
      var m = new Map(); res.contacts.forEach(function (r) { m.set(r.id, r); });
      Object.keys(S.pend).forEach(function (k) {
        if (k.indexOf("c:") !== 0) return; var id = k.slice(2);
        if (S.contacts.has(id)) m.set(id, person(id)); else m.delete(id);
      });
      S.contacts = m;
      if (res.settings && !S.pend.settings && (res.settings.rev || 0) >= (S.settings.rev || 0)) S.settings = Object.assign({}, DEFAULT_SETTINGS, res.settings);
      S.loaded = true; S.offline = false; S.loadError = ""; S.lastLoad = Date.now(); clearTimeout(S.noteTimer); S.connectNote = false;
      writeCache(); scheduleRender(); fromHome(true);
    }, function (e) {
      S.offline = true; S.loaded = true; S.loadError = (e && e.message) || ""; clearTimeout(S.noteTimer); scheduleRender();
    });
  }
  function applyRemote(type, id, data) {
    if (S.pend["c:" + id]) return;
    if (type === "refetch") {
      Store.fetchOne(id).then(function (r) { if (S.pend["c:" + id]) return; if (r) S.contacts.set(id, r); else S.contacts.delete(id); writeCache(); scheduleRender(); }, function () {});
      return;
    }
    if (type === "delete") S.contacts.delete(id); else S.contacts.set(id, data);
    writeCache(); scheduleRender();
  }
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible" && S.user) { scheduleRender(); if (Date.now() - S.lastLoad > 30000) reload(); }
  });
  window.addEventListener("online", function () { if (S.user) reload(); });
  window.addEventListener("offline", function () { if (S.user) { S.offline = true; scheduleRender(); } });

  /* ---------- boot ---------- */
  function boot() {
    var t0 = location.hash.slice(1); if (TABS.indexOf(t0) >= 0) S.tab = t0;
    if (!Store || !Store.configured()) { showAuth(null, true); return; }
    Store.onAuth(function (event, session) { setTimeout(function () { handleSession(session); }, 0); });
    Store.getSession().then(handleSession);
  }
  boot();
})();

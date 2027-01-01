/* WhatsApp wishes: the rules. Who can get a message, what each message says, and where each person stands.
   Pure functions: no page access, nothing is saved here. Used by wishes.js.
   Rows in os_docs (each has one writer, so the phone and the Mac never overwrite each other):
     wishes       this app      messages, words, picks, style, never, nowa, test, cast (the broadcast in progress), past
     wishes-abroad  imported    people outside Canada, who are not in Clients: { people: [{ id, first, phone, guess }] }
     wishes-ask   this app      the list to send now, or a stop
     wishes-mac   the Mac       when it was last seen, and the run in progress
     wishes-sent  the Mac       what happened to each pick
     wishes-need  this app      added words waiting for a translation
     wishes-words the Mac       translations that came back */
window.WISH = (function () {
  "use strict";
  var LANGS = ["en", "pa", "hi"], LABEL = { en: "English", pa: "Punjabi", hi: "Hindi" };
  var IG = "instagram.com/realtor.shivamvasudeva";   // WhatsApp makes a web address tappable, but not an @name
  var SIGN = "\n\nRegards,\nShivam Vasudeva | Realtor\nReal Broker\n" + IG;
  var MESSAGES = {
    en: "Happy New Year! 🎉\n\nWishing you and your family good health, happiness and success in 2027." + SIGN,
    pa: "Nava Saal Mubarak! 🎉\n\nRabb kare 2027 tuhade ate tuhade parivaar layi changi sehat, khushiyan ate tarakki lai ke aave." + SIGN,
    hi: "Naya Saal Mubarak Ho! 🎉\n\n2027 aapke aur aapke parivaar ke liye achhi sehat, khushiyan aur tarakki lekar aaye." + SIGN
  };
  var OCCASION = "New Year 2027";       // saved with each contact's style, change it for the next occasion
  var MAX_RUN = 1000, EACH = 4;   // seconds the Mac needs for one message, with no pause in between
  /* Canadian area codes. +1 is shared with the US, so the area code decides. */
  var CA = "204 226 236 249 250 257 263 289 306 343 354 365 367 368 382 403 416 418 428 431 437 438 450 468 474 506 514 519 548 579 581 584 587 604 613 639 647 672 683 705 709 742 753 778 780 782 807 819 825 867 873 879 902 905 942".split(" ");
  var WORDS = {};
  "bro bhai ji sir boss yaar veere paaji bhaji bhabhi didi uncle aunty".split(" ").forEach(function (w) { var c = w.charAt(0).toUpperCase() + w.slice(1); WORDS[w] = { pa: c, hi: c }; });
  [["brother", "Veer ji", "Bhai"], ["my brother", "Mere Veer", "Mere Bhai"], ["sister", "Bhain ji", "Behen ji"], ["friend", "Dost", "Dost"], ["my friend", "Mere Dost", "Mere Dost"],
    ["dear friend", "Pyare Dost", "Pyare Dost"], ["my love", "Meri Jaan", "Meri Jaan"], ["mom", "Mummy ji", "Mummy ji"], ["dad", "Daddy ji", "Papa ji"], ["uncle ji", "Uncle ji", "Uncle ji"], ["aunty ji", "Aunty ji", "Aunty ji"],
    ["to you and your family", "Tuhanu ate Tuhade Parivaar nu", "Aapko aur Aapke Parivaar ko"], ["to all of you", "Tuhanu Saareyan nu", "Aap Sabko"], ["in advance", "Advance vich", "Advance mein"]
  ].forEach(function (x) { WORDS[x[0]] = { pa: x[1], hi: x[2] }; });

  function tidy(v, max) { return String(v || "").trim().split(/\s+/).join(" ").slice(0, max || 120); }
  function digits(phone) { var d = String(phone || "").replace(/\D/g, ""); return d.length === 10 ? "1" + d : d; }
  function canadian(phone) { var d = digits(phone); return d.length === 11 && d.charAt(0) === "1" && CA.indexOf(d.slice(1, 4)) >= 0; }
  function full(c) { return ((c.first || "") + " " + (c.last || "")).trim(); }
  /* People with a Canadian number: friends and contacts first, leads next, anyone without a name last. One card per number. */
  function people(contacts) {
    var seen = {};
    return (contacts || []).filter(function (c) {
      var d = digits(c.phone); if (c.stage === "Dead" || !canadian(c.phone) || seen[d]) return false; seen[d] = 1; return true;
    }).map(function (c) { return { c: c, r: (full(c) ? 0 : 2) + (c.rel === "Lead" ? 1 : 0), n: full(c).toLowerCase() }; })
      .sort(function (a, b) { return a.r - b.r || a.n.localeCompare(b.n); }).map(function (x) { return x.c; });
  }
  /* The second list: people outside Canada. A Canadian number, or a number that is also in Clients, is left out. */
  function abroad(rows, contacts) {
    var seen = {}, names = {};
    (contacts || []).forEach(function (c) { seen[digits(c.phone)] = 1; if (full(c)) names[full(c).toLowerCase()] = 1; });
    return (rows || []).filter(function (c) {
      var ok = c && c.id && /^\+[1-9]\d{9,12}$/.test(c.phone || "") && !canadian(c.phone), d = ok && digits(c.phone);
      if (!ok || seen[d]) return false; seen[d] = 1; return true;
    }).map(function (c) { return Object.assign({}, c, { abroad: true, also: !!names[full(c).toLowerCase()] }); })
      .sort(function (a, b) { return (full(a) ? 0 : 1) - (full(b) ? 0 : 1) || full(a).toLowerCase().localeCompare(full(b).toLowerCase()); });
  }
  /* The name to greet with: the first word, without emoji. Blank when it is not a name ("365 Mortgages"). */
  function greet(c) {
    var w = full(c).split(/\s+/)[0] || ""; if (/\d/.test(w)) return "";
    w = w.replace(/[^\p{L}\p{M}'.-]/gu, ""); return /\p{L}/u.test(w) ? w.charAt(0).toUpperCase() + w.slice(1) : "";
  }
  function word(doc, extra, lang) {
    if (!extra || lang === "en") return extra || "";
    var k = extra.toLowerCase(), t = Object.assign({}, WORDS[k], ((doc && doc.shared) || {})[k], ((doc && doc.words) || {})[k]);
    return t[lang] || null;                                  // null: not translated yet
  }
  /* "Name, Happy New Year Bro! ...": the added words go before the first ! of the first line. */
  function render(text, name, extra) {
    var i = text.indexOf("\n"), a = i < 0 ? text : text.slice(0, i), b = i < 0 ? "" : text.slice(i);
    if (extra) { var j = a.indexOf("!"); a = j < 0 ? a.trimEnd() + " " + extra : a.slice(0, j).trimEnd() + " " + extra + a.slice(j); }
    return (name ? name + ", " : "") + a + b;
  }
  /* A broadcast has its own words in doc.cast.messages. Only English is a must: a language left empty gets the English words, and never an old greeting. */
  function message(doc, lang) { if (doc && doc.cast) return doc.cast.messages[lang] || doc.cast.messages.en; return (((doc && doc.messages) || {})[lang] || MESSAGES[lang]).replace("IG: @realtor.shivamvasudeva", IG); }
  /* Skipped permanently: people who never get a WhatsApp message from this app, for this occasion or any later send.
     Lives in the row wishes as never[contact id] = { at, num } and is never cleared with the picks.
     The number counts too, so a second card for the same person stays out. Any new kind of send must check this. */
  function blocked(doc, c) {
    var v = (doc && doc.never) || {}; if (!c) return false; if (v[c.id]) return true;
    var d = digits(c.phone); if (d) for (var k in v) if (v[k].num === d) return true;
    return false;
  }
  function block(doc, c, keepPick) {
    doc.never = doc.never || {}; doc.never[c.id] = { at: Date.now(), num: digits(c.phone) };
    if (!keepPick && doc.picks) delete doc.picks[c.id];       // off the send list; a message already sent stays on record
  }
  function allow(doc, c) {
    var v = doc.never || {}, d = digits(c.phone);
    Object.keys(v).forEach(function (k) { if (k === c.id || (d && v[k].num === d)) delete v[k]; });
  }
  /* Not on WhatsApp, as WhatsApp itself said when the Mac tried. Lives in the row wishes as nowa[contact id] = { at, num } and is
     kept for later sends, like never. A person who changes number is asked about again. */
  function offWa(doc, c) {
    var x = c && ((doc && doc.nowa) || {})[c.id]; return !!(x && x.num === digits(c.phone));
  }
  /* What the Mac found out that is not written down yet: { off: ids to add, on: ids that got a message after all }. */
  function found(doc, sent) {
    var out = { off: [], on: [] }, res = (sent && sent.results) || {}, w = (doc && doc.nowa) || {};
    Object.keys((doc && doc.picks) || {}).forEach(function (id) {
      var p = doc.picks[id], r = res[id]; if (!r || p.test || r.pick !== p.at) return;
      if (r.why === "nowa" && !(w[id] && w[id].at === p.at)) out.off.push(id);
      if (r.s === "sent" && w[id]) out.on.push(id);
    });
    return out;
  }
  /* Put someone back on the send list exactly as they were chosen: same language, name and words. */
  function retry(doc, id, plus) {
    if (doc.nowa) delete doc.nowa[id];
    var p = (doc.picks || {})[id]; if (p && p.lang !== "skip") { p.at = Math.max(Date.now(), p.at + 1); if (plus) p.plus = 1; else delete p.plus; }
  }
  /* Where a person stands: "" not chosen, skip, wait, hold (needs translating), sent, notsent, unsure, never,
     nowa (not chosen, and known not to be on WhatsApp). Pass the contact (c) to include never and nowa. */
  function status(doc, sent, id, c) {
    var p = ((doc && doc.picks) || {})[id], r = ((sent && sent.results) || {})[id];
    if (blocked(doc, c) && !(p && r && r.pick === p.at && r.s === "sent")) return "never";
    if (!p) return offWa(doc, c) ? "nowa" : "";
    if (p.lang === "skip") return "skip";
    if (r && r.pick === p.at) return r.s;
    return word(doc, p.extra, p.lang) === null ? "hold" : "wait";
  }
  function item(doc, c) {
    var p = doc.picks[c.id];
    var it = { id: c.id, num: digits(c.phone), lang: p.lang, pick: p.at, label: full(c) || c.phone, text: render(message(doc, p.lang), p.name || "", word(doc, p.extra, p.lang)) };
    if (p.plus && canadian(c.phone)) it.plus = 1;             // temporary: the Mac opens the chat as +1..., not 1...
    return it;
  }
  /* How each contact was written to (language, name in front, added words), kept for the next occasion.
     Lives in the row wishes as style[contact id] and is never cleared with the picks. Tests are left out. */
  function unlogged(doc, sent) {
    return Object.keys(doc.picks || {}).filter(function (id) {
      var p = doc.picks[id], s = (doc.style || {})[id];
      return p.lang !== "skip" && !p.test && status(doc, sent, id) === "sent" && !(s && s.at === p.at);
    });
  }
  function log(doc, id, p) {
    doc.style = doc.style || {};
    var s = doc.style[id] || { past: [] }; if (s.at === p.at) return;
    var now = { lang: p.lang, name: p.name || "", extra: p.extra || "", "for": doc.cast ? doc.cast.title : OCCASION, at: p.at };
    doc.style[id] = Object.assign({}, now, { past: (s.past || []).concat([now]).slice(-10) });
  }
  /* Put away what was sent before and clear the list for the next message. Every chosen language is kept in style first, also when the
     message did not arrive. never and nowa are never cleared. */
  function close(doc, sent, now) {
    var ids = Object.keys(doc.picks || {}), e = { title: doc.cast ? doc.cast.title : OCCASION, at: doc.cast ? doc.cast.at : 0, end: now, sent: 0, messages: {} };
    LANGS.forEach(function (l) { e.messages[l] = message(doc, l); });
    ids.forEach(function (id) { var p = doc.picks[id]; if (p.lang === "skip" || p.test) return; var ok = status(doc, sent, id) === "sent"; if (ok) e.sent++; if (ok || !(doc.style || {})[id]) log(doc, id, p); });
    if (ids.length || doc.cast) doc.past = (doc.past || []).concat([e]).slice(-20);
    doc.picks = {}; doc.cast = null;
  }
  function begin(doc, sent, cast) { close(doc, sent, cast.at); doc.cast = cast; }
  /* Who can be added in one go: people whose language is known, not chosen yet, and not on either "do not send" list. */
  function known(doc, sent, people, lang, prov) {
    return (people || []).filter(function (c) { var s = (doc.style || {})[c.id]; return s && LABEL[s.lang] && (!lang || s.lang === lang) && (!prov || c.province === prov) && !status(doc, sent, c.id, c) && !offWa(doc, c); }).map(function (c) { return c.id; });
  }
  function addAll(doc, ids, at) {
    ids.forEach(function (id, i) { var s = (doc.style || {})[id]; if (!s || (doc.picks || {})[id]) return; doc.picks[id] = { lang: s.lang, at: at + i }; if (s.name) doc.picks[id].name = s.name; });
  }
  function minutes(n) { return n * EACH < 60 ? 0 : Math.round(n * EACH / 60); }
  return { SIGN: SIGN, close: close, begin: begin, known: known, addAll: addAll, LANGS: LANGS, LABEL: LABEL, MESSAGES: MESSAGES, MAX_RUN: MAX_RUN, tidy: tidy, digits: digits, canadian: canadian, full: full, people: people, abroad: abroad, greet: greet, word: word, render: render, message: message, status: status, item: item, minutes: minutes, unlogged: unlogged, log: log, blocked: blocked, block: block, allow: allow, offWa: offWa, found: found, retry: retry };
})();

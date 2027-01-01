/* The "reached" numbers, worked out in one place so Today (Clients) and the Tasks page always agree.
   "Reached" = the contact has at least one logged touch that means a real conversation or message went out.
   No answer, Note and Added do not count. "Mass WhatsApp: " (a broadcast) counts as reached, but not as one of today's own calls or messages. The same definition is written as SQL in supabase/os-snapshot.sql; keep the two in step. */
(function () {
  "use strict";
  var REACH_RE = /^(Talked|Sent a message|Call:|Text:|WhatsApp:|Email:|Meeting:|Mass email: |Mass WhatsApp: |Birthday wishes|Family birthday|Home anniversary)/;
  var ATTEMPT_RE = /^(Talked|Sent a message|No answer|Call:|Text:|WhatsApp:|Meeting:)/;
  var MASS_RE = /^Mass email: /;

  /* Email consent (CASL), the one definition the Email tab and Home both use.
     Said yes (express) does not expire; Client lasts about 2 years and Asked me about 6 months from the saved date. */
  var EMAIL_RE = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]{2,}$/;
  function addDays(ymd, n) { var p = String(ymd).split("-").map(Number), d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n)); return d.toISOString().slice(0, 10); }
  function consentOk(c, td) {
    if (c.consent === "express") return "ok";
    if ((c.consent === "client" || c.consent === "inquiry") && /^\d{4}-\d\d-\d\d$/.test(c.consentAt || "")) return addDays(c.consentAt, c.consent === "client" ? 730 : 182) >= td ? "ok" : "expired";
    return "none";
  }
  /* Can get a mass email at all: a real address, consent still valid, not unsubscribed, not bounced, not Dead.
     (The Email tab also skips your own address, duplicates and anyone emailed recently.) */
  function mailable(c, td) {
    var e = String(c.email || "").trim().toLowerCase();
    return !!e && EMAIL_RE.test(e) && !c.emailBad && !c.unsub && c.stage !== "Dead" && consentOk(c, td) === "ok";
  }

  /* contacts: array of contact records. td: today as YYYY-MM-DD. */
  function compute(contacts, td) {
    var s = { contacts: 0, reached: 0, withEmail: 0, withPhone: 0, consented: 0, readyEmail: 0, touchesToday: 0, emailsToday: 0, dueToday: 0 };
    (contacts || []).forEach(function (c) {
      if (c.stage === "Dead") return;
      s.contacts++;
      if (c.email) s.withEmail++;
      if (c.phone) s.withPhone++;
      if (c.consent) s.consented++;
      if (mailable(c, td)) s.readyEmail++;
      if (c.next && c.next <= td) s.dueToday++;
      var got = false;
      (c.log || []).forEach(function (l) {
        var t = (l && l.t) || "", d = (l && l.d) || "";
        if (REACH_RE.test(t)) got = true;
        if (ATTEMPT_RE.test(t) && d === td) s.touchesToday++;
        if (MASS_RE.test(t) && d === td) s.emailsToday++;
      });
      if (got) s.reached++;
    });
    s.left = s.contacts - s.reached;
    s.pct = s.contacts ? Math.round(s.reached * 100 / s.contacts) : 0;
    return s;
  }

  window.CDStats = { compute: compute, consentOk: consentOk, mailable: mailable };
})();

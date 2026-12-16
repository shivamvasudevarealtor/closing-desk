/* The 2027 MAP (yearly business plan), entered by Shivam on 2026-12-16.
   Plain data plus one pure function that compares the plan with the deals you record. No page access, nothing saved. */
window.MAP27 = (function () {
  "use strict";
  var YEAR = 2027;
  var AVG = 9000;                 /* average gross commission per residential deal */
  var LISTINGS = 6, BUYERS = 18;  /* 24 residential deals */
  var PRECON = 10, PRECON_LATER = 5; /* 10 of the 18 buyers are pre-construction; half of those pay in 2028 */
  var COMMERCIAL = 50000;
  var FIRST_GOAL = 200000;        /* the first gross goal, before commercial was added */

  var DEALS = LISTINGS + BUYERS;                       /* 24 */
  var WRITTEN = DEALS * AVG;                           /* $216,000 written in 2027 */
  var LATER = PRECON_LATER * AVG;                      /* $45,000 paid in 2028 */
  var RESIDENTIAL = 170000;                            /* Shivam's residential gross for 2027 (216K - 45K = 171K, rounded down) */
  var GROSS = RESIDENTIAL + COMMERCIAL;                /* $220,000 */

  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  /* Two firm sales every month. One listing every two months (Feb, Apr, Jun, Aug, Oct, Dec); the rest are buyers. */
  var MONTHS = MON.map(function (m, i) {
    var listing = i % 2 === 1 ? 1 : 0;
    return { key: YEAR + "-" + ("0" + (i + 1)).slice(-2), name: m, listings: listing, buyers: 2 - listing, firm: 2 };
  });

  /* deals: the settings.deals list ({ type: "listing" | "buyer", date: "YYYY-MM-DD" }). today: "YYYY-MM-DD". */
  function progress(deals, today) {
    var mine = (deals || []).filter(function (d) { return d && String(d.date || "").slice(0, 4) === String(YEAR) && (d.type === "listing" || d.type === "buyer"); });
    var td = String(today || ""), started = td.slice(0, 4) >= String(YEAR), ended = td.slice(0, 4) > String(YEAR);
    var thisKey = td.slice(0, 7), dueL = 0, dueB = 0;
    var months = MONTHS.map(function (m) {
      var inM = mine.filter(function (d) { return String(d.date).slice(0, 7) === m.key; });
      var l = inM.filter(function (d) { return d.type === "listing"; }).length, b = inM.length - l;
      var past = ended || (started && m.key < thisKey), now = started && !ended && m.key === thisKey;
      if (past || now) { dueL += m.listings; dueB += m.buyers; }
      return Object.assign({}, m, { gotL: l, gotB: b, got: l + b, past: past, now: now });
    });
    var l = mine.filter(function (d) { return d.type === "listing"; }).length, b = mine.length - l;
    return { started: started, ended: ended, listings: l, buyers: b, deals: l + b,
      dueListings: dueL, dueBuyers: dueB, due: dueL + dueB, gross: (l + b) * AVG, months: months };
  }

  return { YEAR: YEAR, AVG: AVG, LISTINGS: LISTINGS, BUYERS: BUYERS, PRECON: PRECON, PRECON_LATER: PRECON_LATER, RESALE: BUYERS - PRECON,
    COMMERCIAL: COMMERCIAL, FIRST_GOAL: FIRST_GOAL, DEALS: DEALS, WRITTEN: WRITTEN, LATER: LATER, RESIDENTIAL: RESIDENTIAL, GROSS: GROSS,
    MONTHS: MONTHS, progress: progress };
})();

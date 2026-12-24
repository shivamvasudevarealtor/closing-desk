/* One affirmation a day for Home, said to you by name: "Shivam, you ...".
   The lines come from the five pillars (pillars-data.js) and the yearly deal goals. {l} {b} {d} {y} are filled from the goals saved in
   Settings: listings, buyers, both together, and the year. Seven groups of 12, one group after the other: 84 days before a line repeats.
   Pure functions, no page access, nothing saved. */
window.AFFIRM = (function () {
  "use strict";
  var NAME = "Shivam";
  var SETS = [
    /* the yearly goal */
    ["you help {d} families move in {y}, one honest conversation at a time.",
     "{b} buyers are looking for someone they can trust, and that is you.",
     "{l} owners will hand you their biggest sale in {y}, because they feel safe with you.",
     "two firm deals a month is your normal, and today you do the work that makes it true.",
     "you do not chase {d} deals. You build the days that lead to them.",
     "your {y} goal is already in motion, because you are.",
     "every buyer you guide well this year brings you the next one.",
     "ask for the listing with confidence. You know the work you put behind it.",
     "you are worthy of {d} closings, and prepared for every one of them.",
     "stay steady in slow weeks and trust the seeds you plant today.",
     "finish {y} proud, because you kept your promises to yourself on days like this one.",
     "{d} deals start with one call, and you can always make one call."],
    /* prospecting */
    ["you start conversations easily, and people are glad you called.",
     "your five calls today matter more than any plan for tomorrow.",
     "you follow up because you care, and your clients feel the difference.",
     "one new conversation today can become a home, a family and a friend.",
     "a no takes nothing from you. It moves you closer to the right yes.",
     "you are consistent when it is quiet, and that is why the busy days come.",
     "people remember you because you keep showing up for them.",
     "builders pick up your call because you are prepared, clear and reliable.",
     "reach out first. You never have to wait to be chosen.",
     "your contact list is full of people you can truly help. Help one today.",
     "make the call before you feel ready, and courage will meet you there.",
     "every name on your list today is a relationship you are growing."],
    /* communication */
    ["speak with calm certainty. Give the answer, one reason, and then stop.",
     "your words are few, clear and strong.",
     "be comfortable with silence. It works for you.",
     "you can be firm and kind in the same sentence.",
     "end every conversation well, with a next step and a date.",
     "you listen fully first, and that is why your advice lands.",
     "you say what you mean, and people trust you for it.",
     "no need to over-explain. Your preparation speaks for you.",
     "hold your value in every negotiation, with a steady voice and a steady heart.",
     "know your message before you dial, and every call has purpose.",
     "you can disagree with respect and still keep the relationship.",
     "your presence settles people. When you speak, they feel looked after."],
    /* commercial licence */
    ["you are becoming a commercial realtor, one study block at a time.",
     "you learn quickly, and what you learn stays with you.",
     "commercial real estate has room for you, and you are walking in prepared.",
     "be patient with approvals and serious about preparation.",
     "every page you study opens a door you could not open last year.",
     "you are not starting over. You are adding to everything you already know.",
     "big deals do not intimidate you. You understand them piece by piece.",
     "your curiosity today becomes your expertise tomorrow.",
     "you belong in rooms where bigger decisions are made.",
     "give your study time the same respect you give a client.",
     "you pass the exams you prepare for, and you prepare for every one.",
     "your next level is built quietly, in hours nobody sees."],
    /* body and mind */
    ["your energy is your greatest business asset. Protect it today.",
     "move your body today, and your mind will thank you for it.",
     "ten quiet minutes will give you back your whole day.",
     "rest without guilt. Rest is part of how you win.",
     "you are more than your last deal. You are whole today, as you are.",
     "breathe first and answer second.",
     "leave your phone outside the bedroom and wake up clear.",
     "small habits, kept daily, are making you strong.",
     "you handle pressure well, because you look after yourself well.",
     "be present with your family. They get your best, not what is left.",
     "your mind is calm, your body is strong, and your day is yours.",
     "treat your health like your most important appointment."],
    /* systems: this app and the way the day runs */
    ["your system carries the details, so you can carry the relationship.",
     "you run your day. Your day does not run you.",
     "improve one small thing today, and it will pay you back all year.",
     "finish what you start, and start with what matters.",
     "your tools are ready, your list is clear, and you know your next move.",
     "do the important thing before the urgent thing.",
     "nothing falls through the cracks, because you built it that way.",
     "notice what slows you down, and fix it.",
     "done today beats perfect someday.",
     "you are organized, and your clients can feel it.",
     "plan with care and act without delay.",
     "the business you imagined is the one you are building now."],
    /* who you are for clients */
    ["you help families find home. That is work worth waking up for.",
     "your clients are safe with you, because you tell them the truth.",
     "you give more than people expect, and it comes back to you.",
     "you are trusted with big decisions. Honour that trust today.",
     "someone in this city needs exactly the realtor you are.",
     "be grateful today for every family that has said yes to you.",
     "your reputation grows every time you do the right thing quietly.",
     "you bring calm to the most stressful move of someone's life.",
     "celebrate your clients' wins as if they were your own.",
     "success finds you serving, not worrying.",
     "be proud of how far you have come, and ready for what comes next.",
     "today, be the person your clients tell their friends about."]
  ];
  function dayNo(ymd) { var p = String(ymd).split("-").map(Number); return Math.round(Date.UTC(p[0], p[1] - 1, p[2]) / 86400000); }
  /* ymd: "YYYY-MM-DD". g: { l, b, year } from Settings. The same day always gives the same line.
     Returns [before the name, name, after the name] so the page can colour the name. */
  function line(ymd, g) {
    var l = g && g.lg > 0 ? g.lg : 6, b = g && g.bg > 0 ? g.bg : 18, y = (g && g.year) || 2027;
    var k = dayNo(ymd) % 84, t = SETS[k % 7][Math.floor(k / 7)];
    t = t.replace(/\{(\w)\}/g, function (m, x) { return { l: l, b: b, d: l + b, y: y }[x]; });
    return ["", NAME, ", " + t];
  }
  return { NAME: NAME, SETS: SETS, line: line };
})();

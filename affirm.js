/* One affirmation a day for Home, with the name in it: "I, Shivam, am ...".
   The lines come from the five pillars (pillars-data.js) and the yearly deal goals. {l} {b} {d} {y} are filled from the goals saved in
   Settings: listings, buyers, both together, and the year. Seven groups of 12, one group after the other: 84 days before a line repeats.
   Pure functions, no page access, nothing saved. */
window.AFFIRM = (function () {
  "use strict";
  var NAME = "Shivam";
  var SETS = [
    /* the yearly goal */
    ["I am the realtor who helps {d} families move in {y}, one honest conversation at a time.",
     "I am the person {b} buyers are looking for: honest, steady and easy to trust.",
     "I list {l} homes in {y} because owners feel safe putting their biggest sale in my hands.",
     "I close two firm deals a month, and today I do the work that makes it true.",
     "I do not chase {d} deals. I build the days that lead to them.",
     "I am already moving toward my {y} goal, one good day at a time.",
     "I guide every buyer so well that they bring me the next one.",
     "I ask for the listing with confidence, because I know the work I put behind it.",
     "I am worthy of {d} closings, and I am prepared for every one of them.",
     "I stay steady in slow weeks, because I trust the seeds I plant today.",
     "I finish {y} proud, because I kept my promises to myself on ordinary days like this one.",
     "I can always make one more call, and {d} deals are built one call at a time."],
    /* prospecting */
    ["I start conversations easily, and people are glad I called.",
     "I make my five calls today, and they matter more than any plan for tomorrow.",
     "I follow up because I care, and my clients feel the difference.",
     "I start one new conversation today that can become a home, a family and a friend.",
     "I lose nothing when I hear no. It moves me closer to the right yes.",
     "I am consistent when it is quiet, and that is why the busy days come.",
     "I am remembered because I keep showing up for people.",
     "I am the realtor builders pick up for, because I am prepared, clear and reliable.",
     "I reach out first. I never wait to be chosen.",
     "I know people I can truly help, and today I help one of them.",
     "I make the call before I feel ready, and courage meets me there.",
     "I am growing a real relationship behind every name on my list today."],
    /* communication */
    ["I speak with calm certainty. I give the answer, one reason, and then I stop.",
     "I use few words, and they are clear and strong.",
     "I am comfortable with silence. It works for me.",
     "I can be firm and kind in the same sentence.",
     "I end conversations well, with a next step and a date.",
     "I listen fully first, and that is why my advice lands.",
     "I say what I mean, and people trust me for it.",
     "I do not over-explain. My preparation speaks for me.",
     "I hold my value in every negotiation, with a steady voice and a steady heart.",
     "I know my message before I dial, so every call has purpose.",
     "I can disagree with respect and still keep the relationship.",
     "I settle people when I speak, and they feel looked after."],
    /* commercial licence */
    ["I am becoming a commercial realtor, one study block at a time.",
     "I learn quickly, and what I learn stays with me.",
     "I have a place in commercial real estate, and I am walking in prepared.",
     "I am patient with approvals and serious about preparation.",
     "I open a new door with every page I study.",
     "I am not starting over. I am adding to everything I already know.",
     "I am not intimidated by big deals. I understand them piece by piece.",
     "I turn today's curiosity into tomorrow's expertise.",
     "I belong in rooms where bigger decisions are made.",
     "I give my study time the same respect I give a client.",
     "I pass the exams I prepare for, and I prepare for every one.",
     "I build my next level quietly, in hours nobody sees."],
    /* body and mind */
    ["I protect my energy today, because it is my greatest business asset.",
     "I move my body today, and my mind thanks me for it.",
     "I take ten quiet minutes, and they give me back my whole day.",
     "I rest without guilt. Rest is part of how I win.",
     "I am more than my last deal. I am whole today, as I am.",
     "I breathe first and answer second.",
     "I leave my phone outside the bedroom and wake up clear.",
     "I am getting stronger through small habits, kept daily.",
     "I handle pressure well, because I look after myself well.",
     "I am present with my family. They get my best, not what is left.",
     "I have a calm mind, a strong body and a day that is mine.",
     "I treat my health like my most important appointment."],
    /* systems: this app and the way the day runs */
    ["I let my system carry the details, so I can carry the relationship.",
     "I run my day. My day does not run me.",
     "I improve one small thing today, and it pays me back all year.",
     "I finish what I start, and I start with what matters.",
     "I have my tools ready and my list clear, and I know my next move.",
     "I do the important thing before the urgent thing.",
     "I let nothing fall through the cracks, because I built it that way.",
     "I notice what slows me down, and I fix it.",
     "I choose done today over perfect someday.",
     "I am organized, and my clients can feel it.",
     "I plan with care and act without delay.",
     "I am building the business I once imagined."],
    /* who I am for clients */
    ["I help families find home. That is work worth waking up for.",
     "I keep my clients safe by telling them the truth.",
     "I give more than people expect, and it comes back to me.",
     "I am trusted with big decisions, and I honour that trust today.",
     "I am exactly the realtor someone in this city needs today.",
     "I am grateful for every family that has said yes to me.",
     "I grow my reputation every time I do the right thing quietly.",
     "I bring calm to the most stressful move of someone's life.",
     "I celebrate my clients' wins as if they were my own.",
     "I put serving before worrying, and success finds me.",
     "I am proud of how far I have come, and ready for what comes next.",
     "I am the person my clients tell their friends about."]
  ];
  function dayNo(ymd) { var p = String(ymd).split("-").map(Number); return Math.round(Date.UTC(p[0], p[1] - 1, p[2]) / 86400000); }
  /* ymd: "YYYY-MM-DD". g: { l, b, year } from Settings. The same day always gives the same line.
     Returns [before the name, name, after the name] so the page can colour the name. */
  function line(ymd, g) {
    var l = g && g.lg > 0 ? g.lg : 6, b = g && g.bg > 0 ? g.bg : 18, y = (g && g.year) || 2027;
    var k = dayNo(ymd) % 84, t = SETS[k % 7][Math.floor(k / 7)];
    t = t.replace(/\{(\w)\}/g, function (m, x) { return { l: l, b: b, d: l + b, y: y }[x]; });
    return ["I, ", NAME, ", " + t.slice(2)];   // every line starts with "I "
  }
  return { NAME: NAME, SETS: SETS, line: line };
})();

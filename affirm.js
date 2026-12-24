/* Home greeting: "Good morning" by the clock, and one affirmation a day.
   The lines come from the five pillars (pillars-data.js) and the yearly deal goals. {l} {b} {d} {y} are filled from the goals saved in
   Settings: listings, buyers, both together, and the year. Seven groups of 12, one group after the other: 84 days before a line repeats.
   Pure functions, no page access, nothing saved. */
window.AFFIRM = (function () {
  "use strict";
  var NAME = "Shivam Vasudeva";
  var SETS = [
    /* the yearly goal */
    ["I am the realtor who helps {d} families move in {y}, one honest conversation at a time.",
     "{b} buyers are looking for someone they can trust. I am that person.",
     "I list {l} homes in {y} because owners feel safe putting their biggest sale in my hands.",
     "Two firm deals a month is my normal, and today I do the work that makes it true.",
     "I do not chase {d} deals. I build the days that lead to them.",
     "My {y} goal is already in motion, because I am.",
     "Every buyer I guide well this year brings the next one to me.",
     "I ask for the listing with confidence, because I know the work I put behind it.",
     "I am worthy of {d} closings, and I am prepared for every one of them.",
     "Slow weeks do not shake me. I trust the seeds I plant today.",
     "I finish {y} proud, because I kept my promises to myself on ordinary days like this one.",
     "The number is {d}. The next step is one call. I can always make one call."],
    /* prospecting */
    ["I start conversations easily, and people are glad I called.",
     "My five calls today matter more than any plan for tomorrow.",
     "I follow up because I care, and my clients feel the difference.",
     "One new conversation today can become a home, a family and a friend.",
     "A no takes nothing from me. It moves me closer to the right yes.",
     "I am consistent when it is quiet, and that is why the busy days come.",
     "People remember me because I keep showing up for them.",
     "Builders pick up my call because I am prepared, clear and reliable.",
     "I reach out first. I never wait to be chosen.",
     "My contact list is full of people I can truly help, and today I help one.",
     "I make the call before I feel ready, and courage meets me there.",
     "Every name on my list today is a relationship I am growing."],
    /* communication */
    ["I speak with calm certainty. I give the answer, one reason, and then I stop.",
     "My words are few, clear and strong.",
     "I am comfortable with silence. It works for me.",
     "I can be firm and kind in the same sentence.",
     "I end conversations well, with a next step and a date.",
     "I listen fully first, and that is why my advice lands.",
     "I say what I mean, and people trust me for it.",
     "I do not over-explain. My preparation speaks for me.",
     "I hold my value in every negotiation, with a steady voice and a steady heart.",
     "I know my message before I dial, so every call has purpose.",
     "I can disagree with respect and still keep the relationship.",
     "My presence settles people. When I speak, they feel looked after."],
    /* commercial licence */
    ["I am becoming a commercial realtor, one study block at a time.",
     "I learn quickly, and what I learn stays with me.",
     "Commercial real estate has room for me, and I am walking in prepared.",
     "I am patient with approvals and serious about preparation.",
     "Every page I study opens a door I could not open last year.",
     "I am not starting over. I am adding to everything I already know.",
     "Big deals do not intimidate me. I understand them piece by piece.",
     "My curiosity today becomes my expertise tomorrow.",
     "I belong in rooms where bigger decisions are made.",
     "I give my study time the same respect I give a client.",
     "I pass the exams I prepare for, and I prepare for every one.",
     "My next level is built quietly, in hours nobody sees."],
    /* body and mind */
    ["My energy is my greatest business asset, and today I protect it.",
     "I move my body today, and my mind thanks me for it.",
     "Ten quiet minutes give me back my whole day.",
     "I rest without guilt. Rest is part of how I win.",
     "I am more than my last deal. I am whole today, as I am.",
     "I breathe first and answer second.",
     "I leave my phone outside the bedroom and wake up clear.",
     "Small habits, kept daily, are making me strong.",
     "I handle pressure well, because I look after myself well.",
     "I am present with my family. They get my best, not what is left.",
     "My mind is calm, my body is strong, and my day is mine.",
     "I treat my health like my most important appointment."],
    /* systems: this app and the way the day runs */
    ["My system carries the details, so I can carry the relationship.",
     "I run my day. My day does not run me.",
     "I improve one small thing today, and it pays me back all year.",
     "I finish what I start, and I start with what matters.",
     "My tools are ready, my list is clear, and I know my next move.",
     "I do the important thing before the urgent thing.",
     "Nothing falls through the cracks, because I built it that way.",
     "I notice what slows me down, and I fix it.",
     "Done today beats perfect someday.",
     "I am organized, and my clients can feel it.",
     "I plan with care and act without delay.",
     "The business I imagined is the one I am building now."],
    /* who I am for clients */
    ["I help families find home. That is work worth waking up for.",
     "My clients are safe with me, because I tell them the truth.",
     "I give more than people expect, and it comes back to me.",
     "I am trusted with big decisions, and I honour that trust today.",
     "Someone in this city needs exactly the realtor I am.",
     "I am grateful for every family that has said yes to me.",
     "My reputation grows every time I do the right thing quietly.",
     "I bring calm to the most stressful move of someone's life.",
     "I celebrate my clients' wins as if they were my own.",
     "Success finds me serving, not worrying.",
     "I am proud of how far I have come, and ready for what comes next.",
     "Today I will be the person my clients tell their friends about."]
  ];
  function dayNo(ymd) { var p = String(ymd).split("-").map(Number); return Math.round(Date.UTC(p[0], p[1] - 1, p[2]) / 86400000); }
  /* ymd: "YYYY-MM-DD". g: { l, b, year } from Settings. The same day always gives the same line. */
  function line(ymd, g) {
    var l = g && g.lg > 0 ? g.lg : 6, b = g && g.bg > 0 ? g.bg : 18, y = (g && g.year) || 2027;
    var k = dayNo(ymd) % 84, t = SETS[k % 7][Math.floor(k / 7)];
    return t.replace(/\{(\w)\}/g, function (m, x) { return { l: l, b: b, d: l + b, y: y }[x]; });
  }
  /* hour: 0 to 23 in Calgary */
  function greeting(hour) { return hour >= 4 && hour < 12 ? "Good morning" : hour >= 12 && hour < 17 ? "Good afternoon" : "Good evening"; }
  return { NAME: NAME, SETS: SETS, line: line, greeting: greeting };
})();

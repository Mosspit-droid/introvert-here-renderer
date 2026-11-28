// The Escape Plan: builds the planner as one HTML document of 1600x1200 pages with internal links, then a PDF.
// Usage: node build.mjs <dark|light> [dated year, e.g. 2027] -> escape-plan-<theme>.pdf
import fs from "node:fs"; import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const theme = process.argv[2] || "dark", YEAR = +process.argv[3] || 0;
const LOGO = theme === "dark" ? "logo-wide.png" : "logo-black.png";
const ARROW = theme === "dark" ? "#f2ead8" : "#2a2622";
const fix = (t) => t.toLowerCase().replace(/^./, (c) => c.toUpperCase()).replace(/\bi\b/g, "I").replace(/\bi’(m|ve|d|ll)\b/g, "I’$1").replace(/colombia/g, "Colombia").replace(/wolverhampton/g, "Wolverhampton");
const EXC = JSON.parse(fs.readFileSync("excuses.json", "utf8")).map(fix);
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const NW = 53;
const monthWeeks = (m) => { const a = Math.floor((m - 1) * NW / 12) + 1, b = Math.floor(m * NW / 12); return Array.from({ length: b - a + 1 }, (_, i) => a + i); };

// Hoodini hides on twelve pages (always the same ones), listed on the checklist page at the back.
const HIDE = { "week-3": "Week 3", "day-9-4": "Week 9, Thursday", "month-5": "May’s page", "week-17": "Week 17", "x-bingo": "Party bingo", "day-22-1": "Week 22, Monday", "note-dot-3": "Dotted notes, page 3", "week-31": "Week 31", "x-reply-2": "People I owe a reply, page 2", "day-40-6": "Week 40, Saturday", "x-weather": "Reasons not to leave the house", "day-51-3": "Week 51, Wednesday" };
// Hoodini's hiding pictures (Barry's, 28 Nov): over the bottom edge (easy), round the left edge (medium), and a
// silhouette standing by the tabs (hard: black on the dark version, white on the light one).
const HTYPE = ["ledge", "side", "shadow", "ledge", "side", "shadow", "ledge", "side", "shadow", "ledge", "side", "shadow"];
const HSPOT = { ledge: (k) => `left:${560 + (k * 97) % 360}px;bottom:0;width:130px`, side: (k) => `left:0;top:${260 + (k * 131) % 560}px;height:130px`,
  shadow: (k) => `left:1520px;top:${520 + (k * 61) % 300}px;height:118px` };
let hideN = 0;

const tabs = (on) => `<nav class="tabs">${[["cover", "COVER"], ["year", "YEAR"], ["months", "MONTHS"], ["weeks", "WEEKS"], ["days", "DAYS"], ["extras", "EXTRAS"], ["notes", "NOTES"]].map(([id, t]) => `<a href="#${id}"${on === id ? ' class="on"' : ""}>${t}</a>`).join("")}<a class="exit" href="#exit">EXIT</a></nav>`;
const foot = (t) => `<img class="logo" src="${LOGO}"><div class="foot">${t}</div>`;
const pages = [];
const page = (id, tab, inner, opt = {}) => {
  let hide = "";
  if (HIDE[id]) { const t = HTYPE[hideN % HTYPE.length], img = t === "shadow" ? (theme === "dark" ? "hid-shadow.png" : "hid-glow.png") : `hid-${t}.png`; hide = `<img class="hid" src="${img}" style="${HSPOT[t](hideN)}">`; hideN++; }
  pages.push(`<section class="pg${opt.cls ? " " + opt.cls : ""}" id="${id}">${inner}${hide}${opt.notabs ? "" : tabs(tab)}</section>`);
};
const head = (kick, h, sub) => `<p class="kick">${kick}</p><h1>${h}</h1>${sub ? `<p class="sub">${sub}</p>` : ""}`;
const bat = `<span class="bat"><i></i><i></i><i></i><i></i></span>`;
const lines = (n) => '<div class="ln"></div>'.repeat(n);
const checks = (n) => '<div class="chk"><i></i></div>'.repeat(n);

// ---------- cover, how to use ----------
page("cover", "cover", `<div class="cvl"><img src="${LOGO}" class="cvlogo"><div class="t">The<br>Escape<br>Plan<span>.</span></div><div class="s">A planner for people<br>who’d rather not.</div>${YEAR ? `<div class="yr-badge">${YEAR} + undated</div>` : ""}<a class="start" href="#how">How to use it →</a></div><div class="art" style="right:150px;top:60px;bottom:60px;width:760px"><img src="art-moto.jpg" style="object-position:50% 72%"></div>`);
page("how", "cover", `${head("BEFORE YOU START", "How to use this.", "Five minutes now saves small talk later.")}<div class="two"><div class="howtx">
<p><b>On a tablet:</b> open this file in GoodNotes, Notability, Samsung Notes, Noteshelf or any app that lets you write on a PDF. Write with a stylus or a finger.</p>
<p><b>The tabs on the right work on every page.</b> Tap one to jump there. Tap a day on a week to open that day. Tap a week number to open that week.</p>
<p><b>Undated:</b> write your own dates in. Week 1 starts whenever you do.${YEAR ? ` The ${YEAR} calendar at the back has the dates done for you.` : ""}</p>
<p><b>The social battery</b> appears on every day. Colour in what’s left. A month of them tells you a lot.</p>
<p><b>The Extras</b> are for the bits of life a normal planner ignores: getting out of things, getting through things, and recovering from things.</p>
<p><b>EXIT</b> is always at the bottom of the tabs. You know what to do.</p>
<p class="small">Hoodini is hiding on twelve pages. There’s a checklist at the back of the Extras. There is no prize. You’ll know.</p></div>
<div class="art" style="position:relative;width:520px;height:760px"><img src="art-desk.jpg"></div></div>${foot("Read it once. Then never speak of it again.")}`);

// ---------- year ----------
page("year", "year", `${head("THE YEAR", "The year, at a safe distance.", "Twelve months. Write in the dates you can’t get out of.")}<div class="yr">${MONTHS.map((m, i) => `<a class="mini" href="#month-${i + 1}"><b>${YEAR ? m : "Month " + (i + 1)}</b><table><tr>${"MTWTFSS".split("").map((x) => `<th>${x}</th>`).join("")}</tr>${("<tr>" + "<td></td>".repeat(7) + "</tr>").repeat(6)}</table></a>`).join("")}</div>${foot("Please do not plan anything for me.")}`);

// ---------- months ----------
page("months", "months", `<div class="two"><div>${head("THE MONTHS", "Months.", "Pick one. They’re all much the same.")}<div class="mbtns">${MONTHS.map((m, i) => `<a href="#month-${i + 1}">${YEAR ? m : "Month " + (i + 1)}</a>`).join("")}</div></div><div class="art" style="position:relative;width:560px;height:900px"><img src="art-calendar.jpg"></div></div>${foot("Every month is a choice. Mostly no.")}`);
for (let m = 1; m <= 12; m++) {
  page(`month-${m}`, "months", `${head(`MONTH ${m}`, "This month, unfortunately.", "Write the dates in the corners. Write the plans in pencil.")}<div class="mo"><div class="mg">${["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"].map((d) => `<b>${d}</b>`).join("")}${"<div></div>".repeat(42)}</div>
<div class="panel"><h3>Plans I cancelled</h3><small>One box per escape.</small><div class="tally">${"<i></i>".repeat(10)}</div><h3>Battery, this month</h3><small>A cell a day: full, half, flat.</small><div class="strip">${"<i></i>".repeat(32)}</div>
<h3 style="margin-top:20px">This month’s weeks</h3><small>Write the week numbers in. Tap below to find them.</small><div class="wkl"><a href="#weeks">All weeks →</a></div><img src="mascot-sit.png" class="psit"></div></div>${foot("Please do not turn up unannounced.")}`);
}

// ---------- weeks ----------
page("weeks", "weeks", `${head("THE WEEKS", "All 53 weeks.", "Tap a week. Plan it. Regret it later.")}<div class="wbtns">${Array.from({ length: NW }, (_, i) => `<a href="#week-${i + 1}">${i + 1}</a>`).join("")}</div>${foot("Fifty-three chances to stay in.")}`);
for (let w = 1; w <= NW; w++) {
  const cell = (d) => `<a class="card day" href="#day-${w}-${d + 1}"><h3>${DAYS[d]}</h3><small>Battery</small>${bat}${lines(6)}<span class="rec">☐ RECOVERY BOOKED</span></a>`;
  page(`week-${w}`, "weeks", `<div class="wkhead"><div>${head(`WEEK ${w} · OF ______________`, "This week, regrettably.", "Plans go in the boxes. Recovery goes in the day after. Tap a day to open it.")}</div><div class="wknav">${w > 1 ? `<a href="#week-${w - 1}">← Week ${w - 1}</a>` : ""}${w < NW ? `<a href="#week-${w + 1}">Week ${w + 1} →</a>` : ""}</div></div>
<div class="wk">${cell(0)}${cell(1)}${cell(2)}<div class="panel"><h3>To do</h3><small>Or not. Your call.</small>${checks(9)}</div>${cell(3)}${cell(4)}<a class="card day" href="#day-${w}-6"><h3>Weekend</h3><small>Plans cancelled this week</small>${lines(6)}<span class="rec">☐ NOBODY NEEDS TO KNOW</span></a><div class="panel"><h3>Do not disturb</h3><small>Hours already taken.</small>${lines(4)}<img src="mascot-sit.png" class="psit"></div></div>${foot("Tap a day to open it. Or don’t.")}`);
}

// ---------- days ----------
page("days", "days", `${head("THE DAYS", "Every day, if we must.", "Find the week, tap the day.")}<table class="dix"><tr><th></th>${"MTWTFSS".split("").map((x) => `<th>${x}</th>`).join("")}</tr>${Array.from({ length: 27 }, (_, r) => `<tr>${[0, 27].map((o) => { const w = r + 1 + o; return w > NW ? "" : `<td class="wn"><a href="#week-${w}">${w}</a></td>${DAYS.map((_, d) => `<td><a href="#day-${w}-${d + 1}"></a></td>`).join("")}`; }).join('<td class="gap"></td>')}</tr>`).join("")}</table>${foot("Each square is a day. Tap one.")}`);
let ex = 0;
for (let w = 1; w <= NW; w++) for (let d = 0; d < 7; d++) {
  const id = `day-${w}-${d + 1}`, prev = d ? `day-${w}-${d}` : w > 1 ? `day-${w - 1}-7` : "", next = d < 6 ? `day-${w}-${d + 2}` : w < NW ? `day-${w + 1}-1` : "";
  page(id, "days", `<div class="wkhead"><div>${head(`WEEK ${w} · ${DAYS[d].toUpperCase()} · DATE __________`, d >= 5 ? "Today, thankfully." : "Today, if we must.", d >= 5 ? "No one expects anything of you. Keep it that way." : "One day at a time. Preferably indoors.")}</div><div class="wknav">${prev ? `<a href="#${prev}">←</a>` : ""}<a href="#week-${w}">Week ${w}</a>${next ? `<a href="#${next}">→</a>` : ""}</div></div>
<div class="dy"><div class="card"><h3>Schedule</h3>${Array.from({ length: 16 }, (_, i) => { const n = 7 + i; return `<div class="hr"><span>${n > 12 ? n - 12 : n}${n < 12 ? "am" : "pm"}</span></div>`; }).join("")}</div>
<div class="col"><div class="card"><h3>Top three</h3><small>Realistically, one.</small>${lines(3)}<a class="ring" href="#ring">PHONE RINGING?</a></div><div class="panel" style="flex:1"><h3>To do</h3>${checks(7)}</div>
<div class="card row"><div><h3>Social battery</h3>${bat}</div><div><h3>Conversations survived</h3><span class="tal">${"<i></i>".repeat(6)}</span></div></div>
<div class="exc"><small>TODAY’S EXCUSE</small>${EXC[ex++ % EXC.length]}</div></div></div>${foot(d >= 5 ? "The weekend. Guard it." : "Nobody needs to know what you did today.")}`);
}

// ---------- extras ----------
const X = [["x-rsvp", "Do I have to go?"], ["x-event-1", "Event survival plans"], ["x-excuses-1", "The excuse bank"], ["x-reply-1", "People I owe a reply"], ["x-streak", "Days without small talk"], ["x-weather", "Reasons not to leave the house"], ["x-call-1", "Phone call prep"], ["x-recharge", "The recharge menu"], ["x-ooo", "Out-of-office lines"], ["x-bingo", "Party bingo"], ["x-hoodini", "Where was Hoodini?"]];
page("extras", "extras", `<div class="two"><div>${head("THE EXTRAS", "The Extras.", "Getting out of things. Getting through things. Recovering from things.")}<div class="xbtns">${X.map(([id, t]) => `<a href="#${id}">${t}</a>`).join("")}</div></div><div class="art" style="position:relative;width:560px;height:900px"><img src="art-tunnel.jpg"></div></div>${foot("For everything a normal planner pretends doesn’t happen.")}`);
page("x-rsvp", "extras", `${head("THE EXTRAS", "Do I have to go?", "The RSVP flowchart. Start at the top. Be honest.")}<div class="fc"><svg class="ar" viewBox="0 0 1360 880"><defs><marker id="a" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="${ARROW}"/></marker></defs><g stroke="${ARROW}" stroke-width="3" fill="none" marker-end="url(#a)"><path d="M560 95V170"/><path d="M380 230H200V340"/><path d="M740 230H930V340"/><path d="M200 430V530"/><path d="M930 430V530"/><path d="M200 625V715"/><path d="M930 625V700H700"/></g></svg>
<div class="nd" style="left:380px;top:20px;width:360px">Someone has invited you to something.</div><div class="nd" style="left:380px;top:180px;width:360px">Is it your own wedding?</div><div class="lab" style="left:240px;top:200px">NO</div><div class="lab" style="left:850px;top:200px">YES</div>
<div class="nd" style="left:40px;top:350px;width:320px">Will there be other people?</div><div class="nd" style="left:770px;top:350px;width:320px">Could you elope instead?</div><div class="lab" style="left:215px;top:470px">YES</div><div class="lab" style="left:945px;top:470px">ALWAYS</div>
<div class="nd" style="left:40px;top:540px;width:340px">Will someone suggest icebreakers?</div><div class="nd" style="left:770px;top:540px;width:320px">Then you have your answer.</div><div class="lab" style="left:215px;top:655px">PROBABLY</div>
<div class="nd no" style="left:60px;top:725px;width:280px;font-size:26px">Also no.</div><div class="nd no" style="left:420px;top:665px;width:280px">No.</div></div><img src="mascot-walk.png" class="peek">`);
for (let i = 1; i <= 10; i++) page(`x-event-${i}`, "extras", `${head(`EVENT SURVIVAL PLAN ${i} OF 10`, "Event survival plan.", "For the ones you couldn’t get out of. Fill it in before you go.")}<div class="form">${[["The event", "What, where, and whose fault it is"], ["Date and time", "Arrival time (late)"], ["Exit route", "Nearest door, back door, window"], ["Leaving time", "Earliest acceptable. Then earlier."], ["Cover story", `See the <a href="#x-excuses-1">excuse bank</a>`], ["Safe person", "Someone to stand near who won’t make you talk"], ["Fake phone call", "When you’ll take it, and from whom"], ["Topics to avoid", "All of them"], ["Social battery on arrival", bat], ["Recovery booked for", "The day after. And the day after that."]].map(([a, b]) => `<div class="fld">${a}<small>${b}</small></div>`).join("")}</div>${i < 10 ? `<a class="nextp" href="#x-event-${i + 1}">Next plan →</a>` : ""}${foot("Ten of these. You’ll need them.")}`);
for (let p = 0; p < 4; p++) page(`x-excuses-${p + 1}`, "extras", `${head(`THE EXCUSE BANK · ${p + 1} OF 5`, "The excuse bank.", "Tried, tested, and entirely unverifiable.")}<ol class="exl" start="${p * 25 + 1}">${EXC.slice(p * 25, p * 25 + 25).map((e) => `<li>${e}</li>`).join("")}</ol><a class="nextp" href="#x-excuses-${p + 2}">Next →</a>${foot("Use each one only once per person.")}`);
page("x-excuses-5", "extras", `${head("THE EXCUSE BANK · 5 OF 5", "Your own.", "The best excuses are the ones nobody would question. Or understand.")}<div class="two" style="gap:40px"><div style="flex:1">${lines(18)}</div><div style="flex:1">${lines(18)}</div></div>${foot("Write them down before you need them.")}`);
for (let p = 1; p <= 2; p++) page(`x-reply-${p}`, "extras", `${head(`PEOPLE I OWE A REPLY · ${p} OF 2`, "People I owe a reply.", "Sorted by how long you’ve been ignoring them.")}<table class="tbl"><tr><th>Who</th><th>What they asked</th><th>Days ignored</th><th>Will I ever</th></tr>${"<tr><td></td><td></td><td></td><td>☐ Yes ☐ No ☐ Ha</td></tr>".repeat(14)}</table>${p < 2 ? `<a class="nextp" href="#x-reply-2">Next →</a>` : ""}${foot("They’ll assume you’re busy. Let them.")}`);
page("x-streak", "extras", `${head("THE EXTRAS", "Days without small talk.", "Colour in every day you got through without discussing the weather.")}<table class="streak"><tr><th></th>${Array.from({ length: 31 }, (_, i) => `<th>${i + 1}</th>`).join("")}</tr>${MONTHS.map((m, i) => `<tr><th>${YEAR ? m.slice(0, 3) : "M" + (i + 1)}</th>${"<td></td>".repeat(31)}</tr>`).join("")}</table><div class="two" style="margin-top:30px;gap:40px"><div class="card" style="flex:1"><h3>Longest streak</h3>${lines(1)}</div><div class="card" style="flex:1"><h3>What broke it</h3>${lines(1)}</div></div>${foot("“Cold out, isn’t it?” does count.")}`);
page("x-weather", "extras", `${head("THE EXTRAS", "Reasons not to leave the house.", "The forecast, as it applies to you. Tick what applies today.")}<div class="wx">${[["☔", "Raining", "Or might."], ["☀", "Sunny", "Everyone will be out."], ["❄", "Cold", "Obviously."], ["🌡", "Warm", "People in shorts."], ["👥", "People", "Out there. Waiting."], ["📅", "It’s a weekday", "Commuters."], ["🛋", "It’s the weekend", "Families."], ["☕", "The kettle’s just boiled", "Unforgivable to waste it."], ["📦", "A parcel might come", "Can’t risk it."], ["🌙", "It’s getting dark", "At 4pm."], ["🐌", "Someone might say hello", "And then what?"], ["✓", "You just don’t want to", "Valid."]].map(([i, a, b]) => `<div class="card wxc"><span>${i}</span><div><h3>☐ ${a}</h3><small>${b}</small></div></div>`).join("")}</div>${foot("Forecast: indoors, with a chance of tea.")}`);
for (let p = 1; p <= 2; p++) page(`x-call-${p}`, "extras", `${head(`PHONE CALL PREP · ${p} OF 2`, "Phone call prep.", "For the calls you genuinely can’t get out of. Write it down. Read it out. Hang up.")}<div class="form">${[["Who I’m calling", "And why it can’t be an email"], ["What I want", "In one sentence"], ["What I’ll say first", "Hello, it’s… I’m calling about…"], ["If they ask…", "…then I’ll say…"], ["Numbers I’ll need", "Account, order, reference"], ["How I’ll end it", "“That’s everything, thanks. Bye.”"], ["What they said", "Write it down before you forget"], ["Recovery", "Time needed afterwards"]].map(([a, b]) => `<div class="fld">${a}<small>${b}</small></div>`).join("")}</div>${p < 2 ? `<a class="nextp" href="#x-call-2">Next →</a>` : ""}${foot("If it rings out, that’s their problem.")}`);
page("x-recharge", "extras", `${head("THE EXTRAS", "The recharge menu.", "What actually refills your battery. Fill it in on a good day. Use it on a bad one.")}<div class="menu">${[["Five minutes", "When you can’t leave yet"], ["An hour", "When you finally get home"], ["A whole day", "After the big ones"], ["Worth every penny", "Small treats that always work"]].map(([a, b]) => `<div class="card"><h3>${a}</h3><small>${b}</small>${lines(7)}</div>`).join("")}</div>${foot("Not on the menu: “getting out more”.")}`);
page("x-ooo", "extras", `${head("THE EXTRAS", "Out-of-office lines.", "Copy, paste, disappear. For email, texts and anyone who asks.")}<div class="ooo">${["I’m currently out of the office, and the house, and reach. I’ll reply when I’m ready, which may be never.", "Thanks for your message. I’ve seen it. That’s as far as I’ve got.", "I’m away until further notice. Further notice will not be given.", "I’m in a meeting. With myself. It’s going well.", "Sorry, I’ve only just seen this. (I saw it immediately.)", "I’ll be offline for the foreseeable. If it’s urgent, it can probably wait.", "Can’t make it, sadly. Something’s come up. The something is my unwillingness.", "Lovely to hear from you. I’ll be in touch at some point between now and the heat death of the universe."].map((t) => `<div class="card oo">${t}</div>`).join("")}</div>${foot("Nobody reads the second line anyway.")}`);
page("x-bingo", "extras", `${head("THE EXTRAS", "Party bingo.", "For when you’re dragged along anyway. Cross them off. Leave when you get a line.")}<div class="bingo">${["Someone asks what you do", "“You’re quiet, aren’t you?”", "A stranger hugs you", "Forced group photo", "You hide in the loo", "Someone says “speech!”", "Small talk about traffic", "A board game appears", "Free space: you’re here (sadly)", "“Have you met…?”", "You hold the same drink for 2 hours", "Someone over-shares", "Dancing is suggested", "Your phone becomes very interesting", "Someone you don’t know knows your name", "You pat a dog. Best part.", "Talk of house prices", "Someone you’ve met says “Have we met?”", "The kitchen is safe. Until it isn’t.", "A child asks why you’re sitting there", "Karaoke threat level: high", "Someone asks when you’re leaving (bless them)", "“We should do this more often!”", "You leave without saying goodbye", "You get home. Bingo."].map((t, i) => `<div class="card bc${i === 8 ? " free" : ""}">${t}</div>`).join("")}</div>${foot("Full house: you went home early.")}`);
page("x-hoodini", "extras", `${head("THE EXTRAS", "Where was Hoodini?", "He’s hiding on twelve pages of this planner. Tick him off as you find him. (Don’t read the list until you’ve looked.)")}<div class="hlist">${Object.entries(HIDE).map(([id, t]) => `<a href="#${id}" class="card">☐ ${t}</a>`).join("")}</div><img src="hid-ledge.png" class="peek" style="width:230px">${foot("There is no prize. You know what you did.")}`);

// ---------- notes ----------
page("notes", "notes", `${head("NOTES", "Notes.", "Lined, dotted and squared. For lists, thoughts, and things you’ll never say out loud.")}<div class="xbtns" style="max-width:900px">${[1, 2, 3, 4, 5].map((i) => `<a href="#note-line-${i}">Lined ${i}</a>`).join("")}${[1, 2, 3, 4, 5].map((i) => `<a href="#note-dot-${i}">Dotted ${i}</a>`).join("")}${[1, 2, 3, 4, 5].map((i) => `<a href="#note-grid-${i}">Squared ${i}</a>`).join("")}</div>${foot("Write it down. Then you don’t have to say it.")}`);
for (const [k, t, cls] of [["line", "Things I thought of saying but didn’t.", "nlined"], ["dot", "Notes.", "ndots"], ["grid", "Notes.", "ngrid"]]) for (let i = 1; i <= 5; i++) page(`note-${k}-${i}`, "notes", `${head(`NOTES · ${k === "line" ? "LINED" : k === "dot" ? "DOTTED" : "SQUARED"} ${i}`, t, "")}<div class="${cls}"></div>${foot("Nobody else will read this.")}`);

// ---------- ring, exit ----------
page("ring", "days", `<div class="big"><p class="kick">PHONE RINGING?</p><div class="huge">Let it ring.</div><p class="sub">If it matters, they’ll leave a message. They won’t.</p><a class="start" href="#days">Back to your day →</a></div>`);
page("exit", "", `<div class="big" style="left:110px;right:auto;width:700px"><div class="huge" style="font-size:150px">Do Not<br>Disturb<span style="color:var(--acc)">.</span></div><p class="sub" style="font-size:30px">Hold this up to anyone who tries.</p><a class="start" href="#cover">Come back in, if you must →</a></div><div class="art" style="right:150px;top:60px;bottom:60px;width:680px"><img src="art-door.jpg"></div>`);

const css = fs.readFileSync("planner.css", "utf8");
const html = `<!doctype html><html><head><meta charset="utf-8"><title>The Escape Plan</title><style>${css}</style></head><body class="${theme}">${pages.join("\n")}</body></html>`;
fs.writeFileSync(`escape-plan-${theme}.html`, html);
const b = await chromium.launch(); const pg = await b.newPage();
await pg.goto("file://" + process.cwd() + `/escape-plan-${theme}.html`, { waitUntil: "load" }); await pg.evaluate(() => document.fonts.ready);
await pg.pdf({ path: `escape-plan-${theme}.pdf`, width: "1600px", height: "1200px", printBackground: true, preferCSSPageSize: true });
if (process.argv.includes("--shots")) { await pg.setViewportSize({ width: 1600, height: 1200 }); for (const id of process.argv.slice(process.argv.indexOf("--shots") + 1)) { const el = await pg.$("#" + id); if (el) await el.screenshot({ path: `shot-${theme}-${id}.png` }); } }
await b.close();
console.log(pages.length, "pages");

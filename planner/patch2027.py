s=open("build.mjs").read()
def R(a,b):
    global s
    assert a in s, a[:80]; s=s.replace(a,b)
R("""// Usage: node build.mjs <dark|light> [dated year, e.g. 2027] -> escape-plan-<theme>.pdf""","""// Usage: node build.mjs <dark|light> [year, e.g. 2027] [--sun] -> escape-plan-<theme>.pdf, or escape-plan-<theme>-<year>-<mon|sun>.pdf when dated""")
R("""const NW = 53;
const monthWeeks = (m) => { const a = Math.floor((m - 1) * NW / 12) + 1, b = Math.floor(m * NW / 12); return Array.from({ length: b - a + 1 }, (_, i) => a + i); };""",
"""// Dated edition: week 1 starts on the Monday (or Sunday) on or before 1 January; the first and last weeks spill into the years either side.
const SUN = YEAR && process.argv.includes("--sun");
const DN = SUN ? ["Sunday", ...DAYS.slice(0, 6)] : DAYS;
const LET = DN.map((d) => d[0]), DSH = DN.map((d) => d.slice(0, 3).toUpperCase()), MSH = MONTHS.map((m) => m.slice(0, 3));
const DAY = 864e5;
const D0 = YEAR ? (() => { const j = new Date(Date.UTC(YEAR, 0, 1)), w = j.getUTCDay(); return new Date(j.getTime() - (SUN ? w : (w + 6) % 7) * DAY); })() : null;
const NW = YEAR ? Math.ceil(((Date.UTC(YEAR, 11, 31) - D0) / DAY + 1) / 7) : 53;
const dt = (w, d) => new Date(D0.getTime() + ((w - 1) * 7 + d) * DAY);
const fmt = (x, y) => `${x.getUTCDate()} ${MSH[x.getUTCMonth()]}${y ? " " + x.getUTCFullYear() : ""}`;
const dayId = (x) => { const n = Math.round((x - D0) / DAY); return `day-${Math.floor(n / 7) + 1}-${n % 7 + 1}`; };
const mDays = (m) => new Date(Date.UTC(YEAR, m, 0)).getUTCDate();
const mOff = (m) => { const w = new Date(Date.UTC(YEAR, m - 1, 1)).getUTCDay(); return SUN ? w : (w + 6) % 7; };
const MN = (m) => (YEAR ? MONTHS[m - 1] : `Month ${m}`);
const monthWeeks = (m) => YEAR ? Array.from({ length: NW }, (_, i) => i + 1).filter((w) => [0, 6].some((d) => { const x = dt(w, d); return x.getUTCFullYear() === YEAR && x.getUTCMonth() === m - 1; }) || (dt(w, 0).getUTCMonth() < m - 1 && dt(w, 6).getUTCMonth() > m - 1)) : (() => { const a = Math.floor((m - 1) * NW / 12) + 1, b = Math.floor(m * NW / 12); return Array.from({ length: b - a + 1 }, (_, i) => a + i); })();
const OUT = YEAR ? `escape-plan-${theme}-${YEAR}-${SUN ? "sun" : "mon"}` : `escape-plan-${theme}`;""")
# hide labels by date when dated
R("""let hideN = 0;""","""let hideN = 0;
const HIDEL = Object.fromEntries(Object.entries(HIDE).map(([id, t]) => { const m = YEAR && /^day-(\\d+)-(\\d+)$/.exec(id); return [id, m ? `${DN[m[2] - 1]} ${fmt(dt(+m[1], m[2] - 1))}` : t]; }));""")
R("""${Object.entries(HIDE).map(""","""${Object.entries(HIDEL).map(""")
R("""<div class="yr-badge">${YEAR} + undated</div>""","""<div class="yr-badge">${YEAR} · WEEKS START ${SUN ? "SUNDAY" : "MONDAY"}</div>""")
R("""<p><b>Undated:</b> write your own dates in. Week 1 starts whenever you do.${YEAR ? ` The ${YEAR} calendar at the back has the dates done for you.` : ""}</p>""",
"""${YEAR ? `<p><b>Dated for ${YEAR}:</b> the dates are done for you, and weeks start on ${SUN ? "Sunday" : "Monday"}. Week 1 begins ${fmt(D0, true)} and the last week finishes ${fmt(dt(NW, 6), true)}, so no days are cut off. Tap any date to open its page.</p>` : `<p><b>Undated:</b> write your own dates in. Week 1 starts whenever you do.</p>`}""")
# year page
R("""<a class="mini" href="#month-${i + 1}"><b>${YEAR ? m : "Month " + (i + 1)}</b><table><tr>${"MTWTFSS".split("").map((x) => `<th>${x}</th>`).join("")}</tr>${("<tr>" + "<td></td>".repeat(7) + "</tr>").repeat(6)}</table></a>""",
"""${YEAR ? `<div class="mini"><a href="#month-${i + 1}"><b>${m} ${YEAR}</b></a><table><tr>${LET.map((x) => `<th>${x}</th>`).join("")}</tr>${Array.from({ length: 6 }, (_, r) => `<tr>${Array.from({ length: 7 }, (_, c) => { const n = r * 7 + c - mOff(i + 1) + 1; return n >= 1 && n <= mDays(i + 1) ? `<td><a href="#${dayId(new Date(Date.UTC(YEAR, i, n)))}">${n}</a></td>` : "<td></td>"; }).join("")}</tr>`).join("")}</table></div>` : `<a class="mini" href="#month-${i + 1}"><b>Month ${i + 1}</b><table><tr>${"MTWTFSS".split("").map((x) => `<th>${x}</th>`).join("")}</tr>${("<tr>" + "<td></td>".repeat(7) + "</tr>").repeat(6)}</table></a>`}""")
R("""head("THE YEAR", "The year, at a safe distance.", "Twelve months. Write in the dates you can’t get out of.")""","""head(YEAR ? `THE YEAR · ${YEAR}` : "THE YEAR", "The year, at a safe distance.", YEAR ? "Twelve months. Tap a month, or tap a date to open that day." : "Twelve months. Write in the dates you can’t get out of.")""")
# month pages
R("""head(`MONTH ${m}`, "This month, unfortunately.", "Write the dates in the corners. Write the plans in pencil.")}<div class="mo"><div class="mg">${["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"].map((d) => `<b>${d}</b>`).join("")}${"<div></div>".repeat(42)}</div>""",
"""head(YEAR ? `${MONTHS[m - 1].toUpperCase()} ${YEAR}` : `MONTH ${m}`, "This month, unfortunately.", YEAR ? "The dates are done. Write the plans in pencil. Tap a date to open it." : "Write the dates in the corners. Write the plans in pencil.")}<div class="mo"><div class="mg">${(YEAR ? DSH : ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]).map((d) => `<b>${d}</b>`).join("")}${YEAR ? Array.from({ length: 42 }, (_, k) => { const n = k - mOff(m) + 1; return n >= 1 && n <= mDays(m) ? `<a class="dc" href="#${dayId(new Date(Date.UTC(YEAR, m - 1, n)))}"><span>${n}</span></a>` : `<i class="bl"></i>`; }).join("") : "<div></div>".repeat(42)}</div>""")
R("""<h3 style="margin-top:20px">This month’s weeks</h3><small>Write the week numbers in. Tap below to find them.</small><div class="wkl"><a href="#weeks">All weeks →</a></div>""",
"""<h3 style="margin-top:20px">This month’s weeks</h3>${YEAR ? `<small>Tap one to open it.</small><div class="wkl">${monthWeeks(m).map((w) => `<a href="#week-${w}">Week ${w}</a>`).join("")}</div>` : `<small>Write the week numbers in. Tap below to find them.</small><div class="wkl"><a href="#weeks">All weeks →</a></div>`}""")
R("""head(`MONTH ${m} · IN REVIEW`""","""head(`${YEAR ? MONTHS[m - 1].toUpperCase() : "MONTH " + m} · IN REVIEW`""")
R("""<a href="#month-${m}">← Month ${m}</a>${m < 12 ? `<a href="#month-${m + 1}">Month ${m + 1} →</a>`""","""<a href="#month-${m}">← ${MN(m)}</a>${m < 12 ? `<a href="#month-${m + 1}">${MN(m + 1)} →</a>`""")
# weeks index
R("""head("THE WEEKS", "All 53 weeks.", "Tap a week. Plan it. Regret it later.")""","""head(YEAR ? `THE WEEKS · ${YEAR}` : "THE WEEKS", `All ${NW} weeks.`, YEAR ? `Tap a week. Week 1 starts ${DN[0]} ${fmt(D0, true)}.` : "Tap a week. Plan it. Regret it later.")""")
# week pages
R("""  page(`week-${w}`, "weeks", `<div class="wkhead"><div>${head(`WEEK ${w} · OF ______________`""","""  if (YEAR) {
    const dcell = (d) => { const x = dt(w, d), we = [0, 6].includes(x.getUTCDay()); return `<a class="card day" href="#day-${w}-${d + 1}"><h3>${DN[d]} <span class="dd">${fmt(x)}</span></h3><small>Battery</small>${bat}${lines(5)}<span class="rec">☐ ${we ? "NOBODY NEEDS TO KNOW" : "RECOVERY BOOKED"}</span></a>`; };
    page(`week-${w}`, "weeks", `<div class="wkhead"><div>${head(`WEEK ${w} · ${fmt(dt(w, 0)).toUpperCase()} – ${fmt(dt(w, 6), true).toUpperCase()}`, "This week, regrettably.", "Plans go in the boxes. Recovery goes in the day after. Tap a day to open it.")}</div><div class="wknav">${w > 1 ? `<a href="#week-${w - 1}">← Week ${w - 1}</a>` : ""}${w < NW ? `<a href="#week-${w + 1}">Week ${w + 1} →</a>` : ""}</div></div>
<div class="wk">${[0, 1, 2, 3, 4, 5, 6].map(dcell).join("")}<div class="panel"><h3>To do</h3><small>Or not. Your call.</small>${checks(5)}<h3 style="margin-top:14px">Do not disturb</h3>${lines(2)}</div></div>${foot("Tap a day to open it. Or don’t.")}`);
    continue;
  }
  page(`week-${w}`, "weeks", `<div class="wkhead"><div>${head(`WEEK ${w} · OF ______________`""")
# days index
R("""head("THE DAYS", "Every day, if we must.", "Find the week, tap the day.")}<table class="dix"><tr><th></th>${"MTWTFSS".split("").map((x) => `<th>${x}</th>`).join("")}</tr>${Array.from({ length: 27 }, (_, r) => `<tr>${[0, 27].map((o) => { const w = r + 1 + o; return w > NW ? "" : `<td class="wn"><a href="#week-${w}">${w}</a></td>${DAYS.map((_, d) => `<td><a href="#day-${w}-${d + 1}"></a></td>`).join("")}`; }).join('<td class="gap"></td>')}</tr>`).join("")}</table>""",
"""head(YEAR ? `THE DAYS · ${YEAR}` : "THE DAYS", "Every day, if we must.", YEAR ? "Find the week, tap the date." : "Find the week, tap the day.")}<table class="dix"><tr><th></th>${LET.map((x) => `<th>${x}</th>`).join("")}<th></th>${YEAR ? LET.map((x) => `<th>${x}</th>`).join("") : ""}</tr>${Array.from({ length: 27 }, (_, r) => `<tr>${[0, 27].map((o) => { const w = r + 1 + o; return w > NW ? "" : `<td class="wn"><a href="#week-${w}">${w}</a></td>${DAYS.map((_, d) => `<td><a href="#day-${w}-${d + 1}">${YEAR ? dt(w, d).getUTCDate() : ""}</a></td>`).join("")}`; }).join('<td class="gap"></td>')}</tr>`).join("")}</table>""")
# day pages
R("""  page(id, "days", `<div class="wkhead"><div>${head(`WEEK ${w} · ${DAYS[d].toUpperCase()} · DATE __________`, d >= 5 ?""","""  const X0 = YEAR ? dt(w, d) : null, wkend = YEAR ? [0, 6].includes(X0.getUTCDay()) : d >= 5;
  page(id, "days", `<div class="wkhead"><div>${head(YEAR ? `WEEK ${w} · ${DN[d].toUpperCase()} ${fmt(X0, true).toUpperCase()}` : `WEEK ${w} · ${DAYS[d].toUpperCase()} · DATE __________`, wkend ?""")
R(""""Today, thankfully." : "Today, if we must.", d >= 5 ?""",""""Today, thankfully." : "Today, if we must.", wkend ?""")
R("""${foot(d >= 5 ? "The weekend. Guard it." """,
"""${foot(wkend ? "The weekend. Guard it." """)
# streak, outline, output
R("""["Months", "months", Array.from({ length: 12 }, (_, i) => [`Month ${i + 1}`, `month-${i + 1}`])]""","""["Months", "months", Array.from({ length: 12 }, (_, i) => [MN(i + 1), `month-${i + 1}`])]""")
R("""fs.writeFileSync(`outline-${theme}.json`""","""fs.writeFileSync(`outline-${OUT}.json`""")
R("""<body class="${theme}">""","""<body class="${theme}${YEAR ? " dated" : ""}">""")
s=s.replace("`escape-plan-${theme}.html`","`${OUT}.html`").replace("`/escape-plan-${theme}.html`","`/${OUT}.html`").replace("`escape-plan-${theme}.pdf`","`${OUT}.pdf`").replace("`outline-${theme}.json`","`outline-${OUT}.json`")
s=s.replace("path: `shot-${theme}-${id}.png`","path: `shot-${YEAR ? OUT.replace(\"escape-plan-\", \"\") : theme}-${id}.png`")
open("build.mjs","w").write(s)

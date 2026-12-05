// Etsy listing graphics for The Escape Plan, 2000x2000, in the Aunt Doris listing style.
import fs from "node:fs"; import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const css = `@font-face{font-family:M;src:url(m5.ttf);font-weight:500}@font-face{font-family:M;src:url(m7.ttf);font-weight:700}@font-face{font-family:M;src:url(m8.ttf);font-weight:800}
*{box-sizing:border-box}body{margin:0}.g{width:1000px;height:1000px;background:#2e2d30;color:#f2ead8;font-family:M;padding:52px 50px;position:relative;overflow:hidden}
.k{font-weight:800;font-size:17px;letter-spacing:.04em;margin:0}.h{font-weight:800;font-size:54px;margin:6px 0 4px;letter-spacing:.01em}.s{font-size:20px;color:#b9b2a5;margin:0 0 30px}
.pg{border-radius:10px;box-shadow:0 14px 40px rgba(0,0,0,.5);border:1px solid #4a474b;display:block}
.lab{font-weight:800;color:#fad00c;font-size:15px;letter-spacing:.1em;margin:10px 0 0}
.card{border:3px solid #fad00c;border-radius:14px;padding:24px 24px;background:#252427}.card b{display:block;color:#fad00c;font-size:13px;letter-spacing:.06em}.card h3{margin:6px 0 8px;font-size:28px}.card p{margin:0;color:#b9b2a5;font-size:17px;line-height:1.45}
.n{font-weight:800;color:#fad00c;font-size:48px;line-height:1;float:left;margin-right:16px}
.foot{position:absolute;left:50px;bottom:44px;font-weight:800;font-size:19px;line-height:1.5}.foot small{display:block;font-weight:500;color:#b9b2a5;font-size:16px}
.exc{border:2px dashed #fad00c;border-radius:12px;padding:14px 18px;margin-bottom:16px}.exc small{color:#fad00c;font-weight:800;font-size:12px;letter-spacing:.1em}.exc div{font-weight:800;font-size:22px;margin-top:4px}`;
const G = {
  "02-whats-inside": `<p class="k">INTROVERT HERE… THE ESCAPE PLAN</p><p class="h">WHAT YOU GET.</p><p class="s">One download. Five files. No small talk.</p>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:18px">${[["1", "504 PAGES · UNDATED", "Digital planner, dark", "Tappable tabs and links. Start any day of the year."], ["2", "504 PAGES · UNDATED", "Digital planner, light", "The same planner, on warm cream."], ["3", "2027 · DATED", "Weeks start Monday", "Every date filled in and tappable."], ["4", "2027 · DATED", "Weeks start Sunday", "The same, for Sunday people."], ["5", "A4 · A5 · US LETTER", "Printables", "49 ink-light pages in each size, plus door hangers."], ["+", "IN THE SAME ZIP", "25 stickers", "Stamps, batteries and Hoodini, ready to drop on a page."]].map(([n, b, h, p]) => `<div class="card"><span class="n">${n}</span><b>${b}</b><h3>${h}</h3><p>${p}</p></div>`).join("")}</div>
<div class="foot">GOODNOTES · NOTABILITY · SAMSUNG NOTES · ANY PDF APP<small>Instant download. Nothing is posted. Obviously.</small></div><img src="hi-wave.png" style="position:absolute;right:60px;bottom:28px;width:118px">`,
  "05-pages": `<p class="k">INTROVERT HERE… THE ESCAPE PLAN</p><p class="h">A PROPER PLANNER.</p><p class="s">It works every day. The jokes stay out of the way.</p>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:26px 30px">${[["shot-dark-year.png", "THE YEAR"], ["shot-dark-month-1.png", "12 MONTHS + MONTHLY REVIEWS"], ["shot-dark-week-2.png", "53 WEEKS"], ["shot-dark-day-3-2.png", "371 DAYS"]].map(([f, l]) => `<div><img class="pg" src="${f}" style="width:100%"><p class="lab">${l}</p></div>`).join("")}</div>`,
  "07-dark-light": `<p class="k">INTROVERT HERE… THE ESCAPE PLAN</p><p class="h">DARK OR LIGHT.</p><p class="s">Both included. Pick whichever suits your mood. Or the time of night.</p>
<img class="pg" src="shot-dark-week-2.png" style="position:absolute;left:50px;top:230px;width:640px"><img class="pg" src="shot-light-week-2.png" style="position:absolute;right:50px;top:500px;width:640px"><p class="lab" style="position:absolute;left:52px;top:718px;margin:0">↑ DARK</p><p class="lab" style="position:absolute;right:52px;top:466px;margin:0">LIGHT ↓</p>`,
  "08-2027": `<p class="k">INTROVERT HERE… THE ESCAPE PLAN</p><p class="h">2027, DATED.</p><p class="s">Weeks starting Monday or Sunday. Tap any date to open its page.</p>
<img class="pg" src="shot-dark-2027-mon-month-3.png" style="width:100%;max-width:640px"><p class="lab">WEEKS START MONDAY</p>
<img class="pg" src="shot-dark-2027-sun-month-3.png" style="position:absolute;right:50px;bottom:90px;width:640px"><p class="lab" style="position:absolute;right:50px;bottom:52px">WEEKS START SUNDAY</p>`,
  "09-extras": `<p class="k">INTROVERT HERE… THE ESCAPE PLAN</p><p class="h">THE EXTRAS.</p><p class="s">Getting out of things. Getting through things. Recovering from things.</p>
<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:34px 22px;margin-top:40px">${[["shot-dark-x-rsvp.png", "THE RSVP FLOWCHART"], ["shot-dark-x-event-1.png", "EVENT SURVIVAL PLANS"], ["shot-dark-x-bingo.png", "PARTY BINGO"], ["shot-dark-x-ooo.png", "OUT-OF-OFFICE LINES"], ["shot-dark-x-weather.png", "REASONS NOT TO LEAVE THE HOUSE"], ["shot-dark-x-agm.png", "THE ANNUAL GENERAL MEETING (OF ONE)"]].map(([f, l]) => `<div><img class="pg" src="${f}" style="width:100%"><p class="lab" style="font-size:13px;margin-top:7px">${l}</p></div>`).join("")}</div>
<div class="foot">ALSO INSIDE<small>Excuses of your own · People I owe a reply · Days without small talk · Phone call prep · The recharge menu · Where was Hoodini?</small></div>`,
  "10-stickers": `<p class="k">INTROVERT HERE… THE ESCAPE PLAN</p><p class="h">25 STICKERS.</p><p class="s">Stamp CANCELLED on anything you like. Nobody needs to know.</p>
<img src="sticker-sheet-dark.png" style="width:100%;border-radius:14px;border:3px solid #fad00c">
<div class="foot">PNG, SEE-THROUGH BACKGROUNDS<small>Drag them onto any page in your planner app.</small></div>`,
  "11-hoodini": `<p class="k">INTROVERT HERE… THE ESCAPE PLAN</p><p class="h">HE’S HIDING.</p><p class="s">Hoodini is hidden on twelve pages. There’s a checklist at the back.<br>There is no prize. You’ll know.</p>
<div style="position:relative;width:760px"><img class="pg" src="shot-dark-week-3.png" style="width:760px"><div style="position:absolute;left:-30px;top:160px;width:76px;height:112px;border:4px solid #fad00c;border-radius:50%"></div></div><p class="lab">FOUND ONE. ELEVEN TO GO.</p>
<img src="hid-ledge.png" style="position:absolute;right:70px;bottom:0;width:250px">`,
  "12-excuses": `<p class="k">INTROVERT HERE… THE ESCAPE PLAN</p><p class="h">371 EXCUSES.</p><p class="s">A different one on every daily page. Use them. Nobody will check.</p>
${["The homing pigeon’s put me down as next of kin.", "My scarecrow needs a lift to work.", "The llama’s bridesmaids have pulled out.", "I’m waiting for the ferryman to find change for a twenty.", "The salt circle’s been reclassified as a roundabout.", "My diving bell’s been clamped."].map((t) => `<div class="exc"><small>TODAY’S EXCUSE</small><div>${t}</div></div>`).join("")}
<img src="hi-shrug.png" style="position:absolute;right:40px;bottom:30px;width:200px">`,
};
fs.copyFileSync("hoodini-hi/hoodini-shrug.png", "hi-shrug.png");
const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1000, height: 1000 }, deviceScaleFactor: 2 });
for (const [n, h] of Object.entries(G)) {
  fs.writeFileSync("lg.html", `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body><div class="g">${h}</div></body></html>`);
  await pg.goto("file://" + process.cwd() + "/lg.html"); await pg.evaluate(() => document.fonts.ready); await pg.waitForTimeout(150);
  await pg.screenshot({ path: `listing/${n}.png` });
}
await b.close(); console.log("done");

// Silent Night listing cards, 1600x1600, in the Aunt Doris listing style.
const { chromium } = require('playwright'); const fs = require('fs');
const css = `@font-face{font-family:M;src:url(m5.ttf);font-weight:500}@font-face{font-family:M;src:url(m7.ttf);font-weight:700}@font-face{font-family:M;src:url(m8.ttf);font-weight:800}@font-face{font-family:C;src:url(cr/package/files/creepster-latin-400-normal.woff)}
*{box-sizing:border-box}body{margin:0}.g{width:800px;height:800px;background:#343539;color:#f2ead8;font-family:M;padding:42px 44px;position:relative;overflow:hidden}
.k{font-weight:800;font-size:13px;letter-spacing:.04em;margin:0}.h{font-weight:800;font-size:40px;margin:4px 0 2px}.s{font-size:16px;color:#c4bdb0;margin:0 0 22px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}.card{border:3px solid #ebcd47;border-radius:12px;padding:16px 18px;background:#2a2a2d;min-height:156px}.card .n{font-weight:800;color:#ebcd47;font-size:42px;line-height:1}
.card b{display:block;color:#ebcd47;font-size:11px;letter-spacing:.06em;margin-top:8px}.card h3{margin:4px 0 6px;font-size:22px;font-weight:800;letter-spacing:.01em}.card p{margin:0;color:#c4bdb0;font-size:13.5px;line-height:1.45}
.foot{margin-top:26px;font-weight:800;font-size:16px;line-height:1.5}.foot small{display:block;font-weight:500;color:#c4bdb0;font-size:13px;margin-top:8px}`;
const C = {
  'how-it-works': `<p class="k">INTROVERT HERE… PRESENTS</p><p class="h">HOW IT WORKS.</p><p class="s">One booklet. One pen. Forty colleagues who want a quick word.</p>
<div class="grid">${[["1", "60 A4 PAGES", "PRINT IT", "Prints fine in black and white.<br>The party scenes are nicer in colour."], ["2", "25 PUZZLES + 5 SIDE PUZZLES", "SOLVE IT", "Name badges, a cracker, the fridge thief,<br>buzzword bingo and five floors of doors."],
  ["3", "THE ANSWER INDEX", "LOOK IT UP", "Your answer tells you where to turn.<br>Shuffled like a gamebook. No peeking."], ["4", "FIVE WRONG = CORNERED", "DON’T GET CORNERED", "Tick the horde meter for every miss.<br>Five on one puzzle and they want a chat."]].map(([n, b, h, p]) => `<div class="card"><div class="n">${n}</div><b>${b}</b><h3>${h}</h3><p>${p}</p></div>`).join("")}</div>
<div class="foot">NO WEBSITE &nbsp;•&nbsp; NO APP &nbsp;•&nbsp; NO PHONE<br>1 TO 6 PLAYERS. IDEALLY 1. &nbsp;•&nbsp; ABOUT 75 MINUTES<small>For people who would rather be at home. Obviously.</small></div>
<img src="horde-stage-5.png" style="position:absolute;right:30px;bottom:26px;width:190px">`,
  'title': `<div style="text-align:center;padding-top:26px"><img src="presents-white.png" style="width:440px">
<img src="sn-title.png" style="width:600px;margin-top:18px"><p style="font-weight:800;font-size:26px;margin:16px 0 4px">The office Christmas party.</p><p style="color:#c4bdb0;font-size:17px;margin:0">Now it’s a printable escape room.</p>
<img src="sn-cornered.png" style="width:230px;margin-top:18px"></div>`,
};
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 800, height: 800 }, deviceScaleFactor: 2 });
  for (const [n, h] of Object.entries(C)) { fs.writeFileSync('c.html', `<!doctype html><meta charset="utf-8"><style>${css}</style><div class="g">${h}</div>`);
    await p.goto('file://' + process.cwd() + '/c.html'); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300); await p.screenshot({ path: `silent-night-${n}.jpg`, type: 'jpeg', quality: 92 }); }
  await b.close(); console.log('done'); })();

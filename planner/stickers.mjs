// The Escape Plan sticker pack: transparent PNGs to drag onto planner pages, plus a sticker sheet.
import fs from "node:fs"; import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
fs.mkdirSync("stickers", { recursive: true });
const stamp = (t, c, rot = -8, sz = 64) => `<div class="st" style="--c:${c};transform:rotate(${rot}deg);font-size:${sz}px">${t}</div>`;
const S = [
  ["cancelled", stamp("CANCELLED", "#c3161c")], ["nope", stamp("NOPE", "#c3161c", 6, 90)], ["not-today", stamp("NOT TODAY", "#c3161c", -5)],
  ["survived", stamp("SURVIVED", "#2f7d4a", 5)], ["stayed-in", stamp("STAYED IN", "#2f7d4a", -6)], ["recovery-day", stamp("RECOVERY DAY", "#c99a2e", 4, 54)],
  ["let-it-ring", stamp("LET IT RING", "#c99a2e", -4, 56)], ["rsvp-no", stamp("RSVP: NO", "#c3161c", 7)], ["left-early", stamp("LEFT EARLY", "#2f7d4a", -7, 58)],
  ["dnd", `<div class="hang"><i></i><b>DO NOT<br>DISTURB</b></div>`],
  ...[["full", 4, "#5aa05a"], ["half", 2, "#fad00c"], ["low", 1, "#e07a2e"], ["flat", 0, "#c3161c"]].map(([n, k, c]) => [`battery-${n}`, `<div class="bat"><div class="body">${Array.from({ length: 4 }, (_, i) => `<i style="background:${i < k ? c : "transparent"}"></i>`).join("")}</div><div class="nub"></div></div>`]),
  ["tea", `<div class="tea"><div class="steam">~ ~</div><div class="cup"></div><div class="handle"></div></div>`],
  ["hoodini-ledge", `<img src="hid-ledge.png" style="height:240px">`], ["hoodini-side", `<img src="hid-side.png" style="height:300px">`],
];
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:M;src:url(m8.ttf);font-weight:800}*{box-sizing:border-box}body{margin:0;background:transparent;font-family:M,sans-serif}
.w{display:inline-flex;align-items:center;justify-content:center;padding:44px;margin:0}
.st{color:var(--c);border:7px solid var(--c);border-radius:14px;padding:10px 24px;font-weight:800;letter-spacing:.06em;line-height:1;background:rgba(255,255,255,.0);box-shadow:inset 0 0 0 3px transparent;text-shadow:none;
  -webkit-mask-image:radial-gradient(circle at 30% 40%,#000 60%,rgba(0,0,0,.82) 61%)}
.hang{width:220px;height:420px;background:#fad00c;border:6px solid #14130f;border-radius:20px;position:relative;display:flex;align-items:flex-end;justify-content:center;padding-bottom:70px}
.hang i{position:absolute;top:34px;left:50%;width:96px;height:96px;margin-left:-48px;border-radius:50%;background:transparent;border:6px solid #14130f;box-shadow:0 0 0 999px transparent}
.hang b{font-size:36px;line-height:1.05;text-align:center;color:#14130f}
.bat{display:flex;align-items:center}.bat .body{display:flex;gap:8px;padding:10px;border:8px solid #14130f;border-radius:16px;background:#f6efe0}.bat i{width:44px;height:90px;border-radius:6px;display:block}
.bat .nub{width:18px;height:44px;background:#14130f;border-radius:0 8px 8px 0}
.tea{position:relative;width:240px;height:240px}.tea .cup{position:absolute;left:30px;top:80px;width:150px;height:140px;background:#f6efe0;border:8px solid #14130f;border-radius:0 0 50px 50px}
.tea .handle{position:absolute;left:168px;top:110px;width:60px;height:70px;border:8px solid #14130f;border-radius:0 40px 40px 0;border-left:0}.tea .steam{position:absolute;left:58px;top:0;font-size:60px;color:#9a9184;font-weight:800;letter-spacing:10px}
</style></head><body>${S.map(([n, h]) => `<div class="w" id="${n}">${h}</div>`).join("")}</body></html>`;
fs.writeFileSync("stickers.html", html);
const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1400, height: 1000 } });
await pg.goto("file://" + process.cwd() + "/stickers.html"); await pg.evaluate(() => document.fonts.ready); await pg.waitForTimeout(400);
for (const [n] of S) await (await pg.$("#" + n)).screenshot({ path: `stickers/${n}.png`, omitBackground: true });
// hi-res Hoodini stickers (Barry's art, edges cleaned by clean.py) go in as they are
const HI = ["stand", "walk", "tea", "dnd", "write", "duvet", "shrug", "headphones", "beanbag", "wave"];
for (const n of HI) fs.copyFileSync(`hoodini-hi/hoodini-${n}.png`, `stickers/hoodini-${n}.png`);
S.push(...HI.map((n) => [`hoodini-${n}`]));
// a sheet showing them all, on dark and on cream
for (const [bg, nm] of [["#23211e", "dark"], ["#f6efe0", "light"]]) {
  const sheet = `<!doctype html><html><body style="margin:0;background:${bg};width:1600px;padding:40px;display:flex;flex-wrap:wrap;gap:30px;align-items:center;justify-content:center">${S.map(([n]) => `<img src="stickers/${n}.png" style="max-height:200px;max-width:340px">`).join("")}</body></html>`;
  fs.writeFileSync(`sheet-${nm}.html`, sheet); await pg.goto("file://" + process.cwd() + `/sheet-${nm}.html`); await pg.waitForTimeout(300);
  await pg.screenshot({ path: `sticker-sheet-${nm}.png`, fullPage: true });
}
await b.close(); console.log(S.length, "stickers");

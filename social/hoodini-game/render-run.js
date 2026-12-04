// Replays a planned run (from plan-run.js) frame by frame and saves each frame as a JPEG.
// usage: node render-run.js <level> <plan.json> <outdir> [startFrame] [endFrame]
const { chromium } = require('playwright'); const fs = require('fs');
const lv = +process.argv[2], plan = JSON.parse(fs.readFileSync(process.argv[3])), dir = process.argv[4];
const f0 = +(process.argv[5] || 0), f1 = +(process.argv[6] || plan.inputs.length);
(async () => {
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage(); p.on('pageerror', e => console.log('ERR', e.message));
  await p.addInitScript(l => {
    window.__NOPAD = 1; window.__rs = 12345;
    Math.random = function () { let t = (window.__rs = (window.__rs + 0x6D2B79F5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    localStorage.setItem('ih_hoodini_level', '5'); localStorage.setItem('ih_hoodini_last', String(l)); localStorage.setItem('ih_hoodini_mute', '1');
  }, lv);
  await p.goto('http://localhost:8787/uk/escape-room/stealth'); await p.waitForTimeout(800);
  await p.evaluate(() => { const d = document.getElementById('dzis'); d && d.click(); document.getElementById('pgplay').click() }); await p.waitForTimeout(700);
  await p.evaluate(() => { window.__MANUAL = 1; window.__rs = 12345; document.getElementById('pggo').click();
    window.__pj = 0; window.__fr = (inp) => { const H = __H, k = H.keys(); k.ArrowRight = inp.R ? 1 : 0; k.ArrowLeft = inp.L ? 1 : 0; k[' '] = inp.J ? 1 : 0; k.x = inp.H ? 1 : 0;
      if (inp.J && !__pj) H.jq(.12); __pj = inp.J ? 1 : 0; H.step(1 / 30); H.get().S.info = null; }; });
  await p.waitForTimeout(200);
  await p.evaluate(inp => { window.__IN = inp; const L = __G().L; if (L.signs) L.signs = L.signs.filter(q => !/hold a|press |tap /i.test(q.t)); }, plan.inputs);
  if (f0) await p.evaluate(n => { for (let i = 0; i < n; i++) __fr(__IN[i]); }, f0);
  const states = [];
  for (let i = f0; i < f1; i++) {
    const st = await p.evaluate(i => { __fr(__IN[i]); __H.draw(); const g = __H.get(), v = __H.view(); return { x: g.P.x, y: g.P.y, hood: !!g.P.hood, ride: !!g.P.ride, hits: g.S.hits, keys: g.S.keys, says: g.says.map(q => q.t), v }; }, i); states.push(st);
    fs.writeFileSync(`${dir}/${String(i - f0).padStart(5, '0')}.jpg`, await p.screenshot({ type: 'jpeg', quality: 92 }));
  }
  fs.writeFileSync(`${dir}/states.json`, JSON.stringify(states));
  const end = await p.evaluate(() => { const g = __H.get(); return { x: g.P.x, hits: g.S.hits, keys: g.S.keys, mode: g.S.mode } });
  console.log('replay end', JSON.stringify(end), 'plan end', JSON.stringify(plan.end));
  await b.close();
})();

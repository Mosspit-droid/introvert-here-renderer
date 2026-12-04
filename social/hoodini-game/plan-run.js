// Plans a clean, deliberate run through a Hoodini level on a local copy of the game.
// Fixed time steps + seeded randomness make the game repeatable; a short look-ahead search
// picks each move (no hits, no head bumps, no aimless jumps, keys collected on purpose).
// usage: node plan-run.js <level> <seconds> <out.json>
const { chromium } = require('playwright'); const fs = require('fs');
const lv = +process.argv[2], secs = +process.argv[3], out = process.argv[4];
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage(); p.on('pageerror', e => console.log('ERR', e.message)); p.on('console', m => console.log('page:', m.text()));
  await p.addInitScript(l => {
    window.__NOPAD = 1; window.__rs = 12345;
    Math.random = function () { let t = (window.__rs = (window.__rs + 0x6D2B79F5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    localStorage.setItem('ih_hoodini_level', '5'); localStorage.setItem('ih_hoodini_last', String(l)); localStorage.setItem('ih_hoodini_mute', '1');
  }, lv);
  await p.goto('http://localhost:8787/uk/escape-room/stealth'); await p.waitForTimeout(800);
  await p.evaluate(() => { const d = document.getElementById('dzis'); d && d.click(); document.getElementById('pgplay').click() }); await p.waitForTimeout(700);
  await p.evaluate(() => { window.__MANUAL = 1; window.__rs = 12345; document.getElementById('pggo').click() }); await p.waitForTimeout(200);
  const res = await p.evaluate(async (secs) => {
    const H = __H, DT = 1 / 30, DEPTH = 7, BEAM = 20, COMMIT = 2, ALT = 9.5, KW = 25, JW = 30;
    const clone = (o, m = new Map()) => { if (o === null || typeof o !== 'object') return o; if (m.has(o)) return m.get(o);
      const pr = Object.getPrototypeOf(o); let c;
      if (Array.isArray(o)) { c = []; m.set(o, c); for (let i = 0; i < o.length; i++) c[i] = clone(o[i], m); return c; }
      if (pr !== Object.prototype && pr !== null) return o; c = {}; m.set(o, c); for (const k in o) c[k] = clone(o[k], m); return c; };
    const snap = () => ({ g: clone(H.get()), rs: window.__rs }); const restore = s => { H.set(clone(s.g)); window.__rs = s.rs; };
    let prevJ = 0;
    const frame = (inp) => { const k = H.keys(); k.ArrowRight = inp.R ? 1 : 0; k.ArrowLeft = inp.L ? 1 : 0; k[' '] = inp.J ? 1 : 0; k.x = inp.H ? 1 : 0;
      if (inp.J && !prevJ) H.jq(.12); prevJ = inp.J ? 1 : 0; H.step(DT); H.get().S.info = null; };
    // macro moves: list of per-frame inputs
    const rep = (n, i) => Array.from({ length: n }, () => i);
    const M = {
      run: rep(6, { R: 1 }),
      jump: [...rep(12, { R: 1, J: 1 }), ...rep(2, { R: 1 })],
      hop: [...rep(4, { R: 1, J: 1 }), ...rep(4, { R: 1 })],
      upjump: [...rep(12, { J: 1 }), ...rep(2, {})],
      wait: rep(6, {}),
      hood: rep(6, { H: 1 }),
      sneak: rep(6, { H: 1, R: 1 }),
      back: rep(6, { L: 1 }),
    };
    const NAMES = Object.keys(M);
    // simulate frames, returning penalties gathered on the way
    const sim = (fr) => { let bump = 0, jumps = 0, alt = 0; const st = H.get();
      for (const f of fr) { const P = H.get().P, vy0 = P.vy, g0 = P.ground; frame(f); const P2 = H.get().P;
        if (!g0 && vy0 < -1 && P2.vy === 0 && !P2.ground) bump++; if (g0 && !P2.ground && P2.vy < -10) jumps++; if (P2.y < ALT) alt++; if (H.get().S.mode !== 'play') break; }
      return { bump, jumps, alt }; };
    const score = (s0, acc) => { const g = H.get(), S = g.S, P = g.P;
      let v = P.x * 10 - (S.hits - s0.hits) * 1000 + (S.keys - s0.keys) * KW + (S.notes - s0.notes) * 200 - acc.bump * 300 - acc.jumps * JW - acc.alt * 12 - acc.hood * 3 - acc.back * 25 - acc.wait * 4;
      if (S.mode === 'won' || S.mode === 'reveal' || S.mode === 'win') v += 5000; if (S.mode === 'lost') v -= 5000; return v; };
    const log = []; const inputs = []; let t = 0, n = 0; const t0 = performance.now();
    while (t < secs && H.get().S.mode === 'play' || (t === 0)) {
      const root = snap(), s0 = { hits: H.get().S.hits, keys: H.get().S.keys, notes: H.get().S.notes }; const pj = prevJ;
      // beam search: keep the most promising lines of play, a few seconds deep
      const ACTS = ['run', 'jump', 'hop', 'wait', 'hood', 'sneak', 'upjump', 'back'];
      let beam = [{ st: root, pj, acc: { alt: 0, bump: 0, jumps: 0, hood: 0, back: 0, wait: 0 }, seq: [], v: 0 }];
      for (let d = 0; d < DEPTH; d++) { const next = [];
        for (const nd of beam) for (const a of ACTS) { restore(nd.st); prevJ = nd.pj; const r = sim(M[a]);
          const acc = { alt: nd.acc.alt + r.alt, bump: nd.acc.bump + r.bump, jumps: nd.acc.jumps + r.jumps, hood: nd.acc.hood + (a === 'hood' || a === 'sneak'), back: nd.acc.back + (a === 'back'), wait: nd.acc.wait + (a === 'wait' || a === 'upjump') };
          const g = H.get(); const v = score(s0, acc) - (a === 'run' ? 0 : .5);
          next.push({ st: snap(), pj: prevJ, acc, seq: [...nd.seq, a], v, key: Math.round(g.P.x * 3) + ',' + Math.round(g.P.y * 2) + ',' + g.S.hits + ',' + (g.P.ride ? 1 : 0) + ',' + g.S.keys }); }
        next.sort((p, q) => q.v - p.v); const seen = new Set(); beam = [];
        for (const nd of next) { if (seen.has(nd.key)) continue; seen.add(nd.key); beam.push(nd); if (beam.length >= BEAM) break; } }
      const bestSeq = beam[0].seq.slice(0, COMMIT);
      restore(root); prevJ = pj;
      for (const bestFirst of bestSeq) { sim(M[bestFirst]); for (const f of M[bestFirst]) inputs.push(f); t += M[bestFirst].length * DT;
      const g = H.get(); log.push([bestFirst, +g.P.x.toFixed(2), +g.P.y.toFixed(2), g.S.hits, g.S.keys, g.S.mode]);
      if (++n % 20 === 0) console.log(t.toFixed(1), bestFirst, g.P.x.toFixed(1), 'hits', g.S.hits, 'keys', g.S.keys, ((performance.now() - t0) / 1000).toFixed(0) + 's');
      } if (n > 4000) break; }
    const g = H.get(); return { inputs, log, end: { x: g.P.x, hits: g.S.hits, keys: g.S.keys, keyT: g.S.keyT, mode: g.S.mode, batt: g.S.batt } };
  }, secs);
  fs.writeFileSync(out, JSON.stringify(res)); console.log('END', JSON.stringify(res.end), 'frames', res.inputs.length);
  await b.close();
})();

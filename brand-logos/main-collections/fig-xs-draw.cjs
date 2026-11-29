// Barry's phone figure, redrawn as clean shapes on his own measurements (his drawing, 29 Nov).
const { chromium } = require('playwright'); const fs = require('fs');
const M = (d) => d.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (_, x, y) => `${(213 - x).toFixed(1)} ${y}`);
const K = 5;
const hand = 'M24 215 C40 206 52 198 60 192 C68 186 82 185 90 191 C95 196 96 202 96 208 C96 221 87 231 70 239 C62 243 54 248 47 253';
const handFill = hand + ' L24 253 Z';
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="214" height="640" viewBox="0 0 214 640"><rect width="214" height="640" fill="#000"/>
<path fill="#fff" d="M106 126 L62 128 C30 132 5 166 1.5 205 C0 229 8 244 22 249 C32 252 41 253 47 253 L38 257 L38 612 C38 630 52 637 68 637 C84 637 98 630 98 612 L98 330 C98 324 102 321 106.5 321 C111 321 115 324 115 330 L115 612 C115 630 129 637 145 637 C161 637 175 630 175 612 L175 257 L166 253 C172 253 181 252 191 249 C205 244 213 229 211.5 205 C208 166 183 132 151 128 Z"/>
<circle cx="106.5" cy="68" r="61.5" fill="#fff" stroke="#000" stroke-width="${K}"/>
<rect x="76" y="129.5" width="61" height="86" rx="7" fill="#fff" stroke="#000" stroke-width="${K}"/>
<path fill="#fff" d="${handFill}"/><path fill="#fff" d="${M(handFill)}"/>
<g fill="none" stroke="#000" stroke-width="${K}" stroke-linecap="round" stroke-linejoin="round">
 <path d="${hand}"/><path d="${M(hand)}"/><path d="M43 186 L43.5 199"/><path d="${M('M43 186 L43.5 199')}"/>
</g></svg>`;
fs.writeFileSync(__dirname + '/fig-phone.svg', svg);
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 214, height: 640 }, deviceScaleFactor: 8 });
 await p.setContent(`<html><body style="margin:0">${svg}</body></html>`); await p.screenshot({ path: __dirname + '/vec-raw.png' }); await b.close(); })();

'use strict';
// Video maker inside a Cloudflare Container (29 Nov, replaces GitHub Actions).
// POST /render with JSON { spec } -> runs render-once.js exactly as before and replies with the mp4.
// render-once.js posts its finished file to CALLBACK_URL; here that is this same server (/cb/<id>), which
// holds the bytes until the render process exits, then the /render request answers with them.
const http = require('http');
const { spawn } = require('child_process');
const crypto = require('crypto');
const PORT = Number(process.env.PORT) || 8080;
const done = new Map();
let busy = false;

function readBody(req) { return new Promise((res, rej) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => res(Buffer.concat(c))); req.on('error', rej); }); }
function fileFromMultipart(buf, ct) {
  const b = Buffer.from('--' + String(ct).split('boundary=')[1]);
  const start = buf.indexOf(b) + b.length, head = buf.indexOf('\r\n\r\n', start) + 4, end = buf.indexOf(b, head) - 2;
  return buf.subarray(head, end);
}

http.createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && req.url === '/health') { res.writeHead(200); return res.end(busy ? 'busy' : 'ok'); }
    if (req.method === 'POST' && req.url.startsWith('/cb/')) {
      done.set(req.url.slice(4), fileFromMultipart(await readBody(req), req.headers['content-type']));
      res.writeHead(200); return res.end('ok');
    }
    if (req.method === 'POST' && req.url === '/render') {
      if (busy) { res.writeHead(429); return res.end('busy'); }
      busy = true;
      const id = crypto.randomBytes(8).toString('hex');
      try {
        const { spec } = JSON.parse((await readBody(req)).toString('utf8'));
        const specFile = require('path').join(require('os').tmpdir(), 'spec-' + id + '.json');
        require('fs').writeFileSync(specFile, JSON.stringify(spec));
        const env = { ...process.env, RENDER_SPEC_FILE: specFile, CALLBACK_URL: `http://127.0.0.1:${PORT}/cb/${id}` };
        const log = [];
        const code = await new Promise((resolve) => {
          const p = spawn('node', ['render-once.js'], { cwd: __dirname, env });
          p.stdout.on('data', (d) => log.push(String(d))); p.stderr.on('data', (d) => log.push(String(d)));
          p.on('close', resolve);
        });
        const mp4 = done.get(id); done.delete(id); try { require('fs').unlinkSync(specFile); } catch (e) {}
        if (code !== 0 || !mp4) { res.writeHead(500, { 'Content-Type': 'text/plain' }); return res.end('render failed\n' + log.join('').slice(-3000)); }
        res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': mp4.length }); return res.end(mp4);
      } finally { busy = false; }
    }
    res.writeHead(404); res.end('not found');
  } catch (e) { res.writeHead(500); res.end(String(e && e.stack || e)); }
}).listen(PORT, () => console.log('video maker listening on ' + PORT));

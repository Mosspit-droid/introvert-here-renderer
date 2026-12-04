#!/usr/bin/env python3
"""Make the listing videos waiting in the app's video queue, on this machine.

The app keeps a queue (KV "render-queue"). Make adds a job when a new listing
needs a video, and the app copies its pictures into R2 (renders/<id>/bg, p0, p1).
This script:
  1. reads the queue through the Cloudflare API,
  2. downloads each waiting job's pictures from R2,
  3. runs render-once.js with those pictures served from this machine,
  4. puts the finished mp4 in R2 (renders/<id>.mp4) and marks the job "rendered".
The app then hands the video to Make (every 5 minutes), which puts it on Etsy
and in Approvals, just as before.

Usage: python3 tools/render_from_queue.py [--dry] [--id JOB_ID]
  --dry  render only; don't upload or change the queue (the mp4 is kept in ./out)
"""
import http.server, json, os, ssl, subprocess, sys, tempfile, threading, time, urllib.request, urllib.parse

ACCOUNT = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "82725ced954062d2cb0d30912fbd923c")
TOKEN = os.environ.get("CLOUDFLARE_API_TOKEN", "proxy-injected")
KV_NS = "1c5342ad32504af1abd1da52c342f3ce"
BUCKET = "introvert-here-shop-photos"
API = f"https://api.cloudflare.com/client/v4/accounts/{ACCOUNT}"
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CA = "/root/.ccr/ca-bundle.crt"
CTX = ssl.create_default_context(cafile=CA) if os.path.exists(CA) else ssl.create_default_context()


def cf(method, path, body=None, ctype=None, raw=False):
    req = urllib.request.Request(API + path, data=body, method=method, headers={"Authorization": "Bearer " + TOKEN})
    if ctype:
        req.add_header("Content-Type", ctype)
    with urllib.request.urlopen(req, context=CTX, timeout=120) as r:
        data = r.read()
    return data if raw else json.loads(data or b"null")


def kv_get(key):
    try:
        return json.loads(cf("GET", f"/storage/kv/namespaces/{KV_NS}/values/{urllib.parse.quote(key, safe='')}", raw=True))
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return None
        raise


def kv_put(key, value):
    cf("PUT", f"/storage/kv/namespaces/{KV_NS}/values/{urllib.parse.quote(key, safe='')}", json.dumps(value).encode(), "text/plain")


def r2_get(key):
    try:
        return cf("GET", f"/r2/buckets/{BUCKET}/objects/{urllib.parse.quote(key)}", raw=True)
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return None
        raise


def r2_put(key, data, ctype):
    cf("PUT", f"/r2/buckets/{BUCKET}/objects/{urllib.parse.quote(key)}", data, ctype)


def serve(folder):
    """Serve the job's pictures, and catch the finished video, on a local port."""
    got = {}

    class H(http.server.BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_GET(self):
            p = os.path.join(folder, os.path.basename(self.path.split("?")[0]))
            if not os.path.isfile(p):
                self.send_response(404); self.end_headers(); return
            b = open(p, "rb").read()
            self.send_response(200); self.send_header("Content-Type", "image/jpeg"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)

        def do_POST(self):
            n = int(self.headers.get("Content-Length") or 0)
            body = self.rfile.read(n)
            ct = self.headers.get("Content-Type", "")
            boundary = ct.split("boundary=")[-1].encode()
            part = body.split(b"--" + boundary)[1]
            got["mp4"] = part.split(b"\r\n\r\n", 1)[1].rsplit(b"\r\n", 1)[0]
            self.send_response(200); self.end_headers(); self.wfile.write(b"ok")

    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, got


def render(job, dry=False):
    jid = job["id"]
    spec = json.loads(json.dumps(job["spec"]))
    with tempfile.TemporaryDirectory() as d:
        srv, got = serve(d)
        base = f"http://127.0.0.1:{srv.server_port}/"
        keys = [("bg", None)] + [("p%d" % i, i) for i in range(len(spec.get("productImages") or []))]
        for key, i in keys:
            b = r2_get(f"renders/{jid}/{key}")
            if b is None:
                print(f"  {key}: not in R2, using the original address")
                continue
            open(os.path.join(d, key), "wb").write(b)
            if i is None:
                spec["backgroundImageUrl"] = base + key
            else:
                spec["productImages"][i]["url"] = base + key
        env = dict(os.environ, RENDER_SPEC_JSON=json.dumps(spec), CALLBACK_URL=base + "done")
        r = subprocess.run(["node", "render-once.js"], cwd=HERE, env=env, capture_output=True, text=True, timeout=600)
        srv.shutdown()
        if r.returncode != 0 or "mp4" not in got:
            print(r.stdout[-1500:], r.stderr[-1500:])
            raise RuntimeError("render failed for " + jid)
        mp4 = got["mp4"]
    print(f"  made {len(mp4) // 1024} KB")
    if dry:
        os.makedirs(os.path.join(HERE, "out"), exist_ok=True)
        p = os.path.join(HERE, "out", (job.get("code") or jid) + ".mp4")
        open(p, "wb").write(mp4)
        print("  dry run, saved", p)
        return
    r2_put(f"renders/{jid}.mp4", mp4, "video/mp4")
    # Re-read the queue just before writing so a job added meanwhile isn't lost.
    q = kv_get("render-queue") or {"jobs": []}
    for j in q["jobs"]:
        if j["id"] == jid:
            j["status"] = "rendered"; j["renderedAt"] = int(time.time() * 1000); j["renderedBy"] = "local"
    kv_put("render-queue", q)
    print("  uploaded; the app will pass it to Make within 5 minutes")


def main():
    dry = "--dry" in sys.argv
    only = sys.argv[sys.argv.index("--id") + 1] if "--id" in sys.argv else None
    q = kv_get("render-queue") or {"jobs": []}
    jobs = [j for j in q["jobs"] if (j["id"] == only if only else j.get("status") == "waiting")]
    if not jobs:
        print("No videos waiting.")
        return
    for j in jobs:
        print(f"Job {j['id']} ({j.get('code') or '?'})")
        render(j, dry)


if __name__ == "__main__":
    main()

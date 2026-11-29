#!/usr/bin/env python3
"""Put a zip of the current code in the app's storage (R2 backups/code/latest.zip).
Make's nightly backup then copies it to OneDrive (only when it has changed).
Run after saving (committing) changes:  python3 tools/backup_code.py"""
import json, os, subprocess, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import render_from_queue as r

here = r.HERE
sha = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=here, text=True).strip()
old = r.kv_get("appbackup:code") or {}
if old.get("sha") == sha and "--force" not in sys.argv:
    print("Code backup already up to date", sha[:7]); sys.exit(0)
zipdata = subprocess.check_output(["git", "archive", "--format=zip", "HEAD"], cwd=here)
r.r2_put("backups/code/latest.zip", zipdata, "application/zip")
old.update(sha=sha, at=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), size=len(zipdata))
r.kv_put("appbackup:code", old)
print(f"Code backup stored: {sha[:7]}, {len(zipdata)//1024//1024} MB")

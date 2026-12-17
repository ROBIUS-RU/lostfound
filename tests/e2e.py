#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
E2E test for "Campus Lost & Found" — checks key API scenarios on a live backend.

Run:
  python3 tests/e2e.py                        # http://127.0.0.1:8100
  LF_BASE=http://127.0.0.1:8100 python3 tests/e2e.py
  LF_UPLOADS=/srv/lostfound/uploads python3 tests/e2e.py   # + orphan photo check

The test creates and removes its own records; test records do not remain on prod.
"""
import json
import os
import subprocess
import sys
import time

BASE = os.environ.get("LF_BASE", "http://127.0.0.1:8100")
UPLOADS = os.environ.get("LF_UPLOADS", "")

ok = fail = 0


def curl(args, data=None):
    cmd = ["curl", "-s", "-m", "10"] + args
    if data is not None:
        cmd += ["--data-binary", data]
    p = subprocess.run(cmd, capture_output=True, timeout=30)
    return p.stdout.decode("utf-8", "replace")


def code_of(args, data=None):
    cmd = ["curl", "-s", "-o", "/dev/null", "-w", "%{http_code}", "-m", "10"] + args
    if data is not None:
        cmd += ["--data-binary", data]
    p = subprocess.run(cmd, capture_output=True, timeout=30)
    return p.stdout.decode()


def check(name, cond, detail=""):
    global ok, fail
    if cond:
        ok += 1
        print("  OK   %s" % name)
    else:
        fail += 1
        print("  FAIL %s %s" % (name, detail))


# 1x1 JPEG (valid signature) for uploads
TINY_JPEG_B64 = (
    "/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0a"
    "HBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAA"
    "AAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q=="
)


def write_tiny_jpeg(path):
    import base64
    with open(path, "wb") as f:
        f.write(base64.b64decode(TINY_JPEG_B64))


print("== basic checks ==")
check("GET /api/meta", json.loads(curl([BASE + "/api/meta"])).get("categories"))
check("page=abc -> 400", code_of([BASE + "/api/items?page=abc"]) == "400")
check("HEAD /api/meta", code_of(["-I", BASE + "/api/meta"]) == "200")

print("== photo uploads ==")
tiny = "/tmp/e2e_tiny.jpg"
write_tiny_jpeg(tiny)
fake = "/tmp/e2e_fake.jpg"
with open(fake, "wb") as f:
    f.write(b"<html>not an image</html>" * 10)
r = curl(["-X", "POST", BASE + "/api/upload", "-H", "Content-Type: image/jpeg",
          "--data-binary", "@" + fake])
check("fake jpeg -> 415", "415" in r)
os.remove(fake)

up = json.loads(curl(["-X", "POST", BASE + "/api/upload", "-H", "Content-Type: image/jpeg",
                      "--data-binary", "@" + tiny]))
photo = up.get("file", "")
check("valid jpeg uploaded", bool(photo))

print("== card: create, claim, chat ==")
item = json.loads(curl(["-X", "POST", BASE + "/api/items", "-H", "Content-Type: application/json",
                        "-d", json.dumps({"type": "found", "category": "Keys",
                                          "name": "e2e-test", "location": "Building A",
                                          "storage_type": "holder"}, ensure_ascii=False)]))
iid, ftok = item["id"], item["finder_token"]
check("item created", bool(iid))
check("photo attached", curl(["-X", "PUT", BASE + "/api/items/%d" % iid,
                              "-H", "Content-Type: application/json", "-H", "X-Finder-Token: " + ftok,
                              "-d", json.dumps({"category": "Keys", "photo": photo},
                                                ensure_ascii=False)]).find("ok") >= 0)

r = curl(["-X", "POST", BASE + "/api/items/%d/claim" % iid, "-H", "Content-Type: application/json",
          "-H", "X-Finder-Token: " + ftok, "-d", '{"nickname":"me"}'])
check("self-claim -> 403", "403" in r, r[:60])

claim = json.loads(curl(["-X", "POST", BASE + "/api/items/%d/claim" % iid,
                         "-H", "Content-Type: application/json", "-d", '{"nickname":"other"}']))
tid, ttok = claim.get("thread_id"), claim.get("thread_token")
check("claim ok", bool(tid))
check("second claim -> 409", "409" in curl(["-X", "POST", BASE + "/api/items/%d/claim" % iid,
                                            "-H", "Content-Type: application/json",
                                            "-d", '{"nickname":"third"}']))

r = curl(["-X", "POST", BASE + "/api/threads/%d/messages" % tid, "-H", "Content-Type: application/json",
          "-H", "X-Thread-Token: " + ttok, "-d", '{"body":"e2e"}'])
check("send message", '"ok": true' in r)
check("claim threads visible",
      tid in [t["thread_id"] for t in
              json.loads(curl([BASE + "/api/my-claim-threads?t=" + ttok])).get("threads", [])])

print("== photo and card deletion ==")
check("remove_photo", '"ok": true' in curl(["-X", "PUT", BASE + "/api/items/%d" % iid,
                                            "-H", "Content-Type: application/json",
                                            "-H", "X-Finder-Token: " + ftok,
                                            "-d", json.dumps({"category": "Keys",
                                                               "remove_photo": True},
                                                              ensure_ascii=False)]))
check("item.photo empty", json.loads(curl([BASE + "/api/items/%d" % iid])).get("photo") == "")

if UPLOADS and os.path.isdir(UPLOADS):
    check("photo file deleted", not os.path.exists(os.path.join(UPLOADS, photo)))
    try:
        refs = {r for r in subprocess.run(
            ["sqlite3", os.path.join(os.path.dirname(UPLOADS), "lostfound.db"),
             "SELECT photo FROM items WHERE photo != ''"],
            capture_output=True, timeout=10).stdout.decode().splitlines() if r.strip()}
        files = set(os.listdir(UPLOADS))
        orphans = files - refs - {f for f in files if f.endswith(".part")}
        check("no orphans in uploads", not orphans, str(orphans)[:80])
    except FileNotFoundError:
        print("  SKIP no orphans check (sqlite3 CLI not found)")

check("delete item", code_of(["-X", "DELETE", BASE + "/api/items/%d" % iid,
                              "-H", "X-Finder-Token: " + ftok]) == "200")
check("item gone", code_of([BASE + "/api/items/%d" % iid]) == "404")

os.remove(tiny)
print()
print("TOTAL: OK=%d FAIL=%d" % (ok, fail))
sys.exit(1 if fail else 0)
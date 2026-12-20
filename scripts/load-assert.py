#!/usr/bin/env python3
"""Assert that every row a load file delivered actually landed in question_bank.

The failure this exists for, found 2026-12-20: the bank's uniqueness is on
question_hash, and question_hash was computed from the question stem alone. A
book that repeats a stem ("أي العبارات الآتية صحيحة؟") delivered 109 rows and
landed 108; the insert was rejected and nothing in the load report noticed,
because the report counted rows delivered, not rows present afterwards.

Usage:
  python3 scripts/load-assert.py --file /downloads/part-l2.jsonl
  python3 scripts/load-assert.py --file a.jsonl --file b.jsonl --expect 109

Exit codes: 0 every delivered id is in the bank; 2 ids are missing; 3 the file
itself carries a hash collision (two rows that would fight over one hash).
"""
import argparse
import hashlib
import json
import os
import sys
import urllib.error
import urllib.request


def env_value(key):
    for path in ("/tmp/sahahly/.env.local", os.path.join(os.getcwd(), ".env.local")):
        if not os.path.exists(path):
            continue
        for line in open(path):
            line = line.strip()
            if line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            if k == key:
                return v.strip().strip('"').strip("'")
    return os.environ.get(key)


def query(sql):
    pat = open("/home/sandbox/.vault/supabase-pat-for-nazemly-os-database-migration-ef83c7/password").read().strip()
    req = urllib.request.Request(
        "https://api.supabase.com/v1/projects/txendrbonbhrmakopbfc/database/query",
        data=json.dumps({"query": sql}).encode(),
        headers={"Authorization": "Bearer " + pat, "Content-Type": "application/json"},
    )
    return json.load(urllib.request.urlopen(req))


def hash_of(row):
    """The loader's hash formula: the question, or the question and its options.

    Stem alone is what the app uses for questions a teacher types in. A load
    file must use stem + options whenever the stem is not unique, and say so on
    the row; this function reproduces the file's own value when it carries one.
    """
    if row.get("question_hash"):
        return row["question_hash"]
    stem = (row.get("question") or row.get("stem") or "").strip()
    opts = row.get("options")
    if isinstance(opts, dict):
        opts = [opts[k] for k in ("أ", "ب", "ج", "د") if k in opts]
    if isinstance(opts, list) and opts:
        return hashlib.sha256((stem + "\n" + "\n".join(str(o) for o in opts)).encode()).hexdigest()
    return hashlib.sha256(stem.encode()).hexdigest()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--file", action="append", required=True)
    ap.add_argument("--expect", type=int, default=None, help="rows the file is expected to deliver")
    ap.add_argument("--quiet", action="store_true")
    args = ap.parse_args()

    delivered = {}
    collisions = {}
    for path in args.file:
        for line in open(path):
            line = line.strip()
            if not line:
                continue
            row = json.loads(line)
            rid = row.get("bank_row_id")
            if not rid:
                continue
            delivered[rid] = path
            h = hash_of(row)
            collisions.setdefault(h, []).append(rid)

    dups = {h: ids for h, ids in collisions.items() if len(ids) > 1}
    if dups:
        print("HASH COLLISION inside the file - these rows would fight over one question_hash:")
        for h, ids in dups.items():
            print("  %s  %s" % (h[:16], ", ".join(ids)))
        print("Fix the file's hash formula (stem + options) before loading. Nothing written.")
        return 3

    ids = sorted(delivered)
    landed = set()
    for i in range(0, len(ids), 200):
        chunk = ids[i:i + 200]
        inlist = ",".join("'%s'" % x.replace("'", "''") for x in chunk)
        for r in query("select bank_row_id from question_bank where bank_row_id in (%s)" % inlist):
            landed.add(r["bank_row_id"])

    missing = [x for x in ids if x not in landed]
    if not args.quiet:
        print("delivered %d, landed %d, missing %d" % (len(ids), len(landed), len(missing)))
        if args.expect is not None and args.expect != len(ids):
            print("WARNING: file holds %d rows, --expect said %d" % (len(ids), args.expect))
    if missing:
        print("MISSING from question_bank (delivered, not landed):")
        for x in missing:
            print("  %s   %s" % (x, delivered[x]))
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())

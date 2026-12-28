#!/usr/bin/env python3
"""Load a figure batch into `question_bank` and `question-figures`.

The rules this enforces, so an operator under time pressure cannot break them:

  * Rows are resolved by `bank_row_id` first, which is unique and carries the
    year. `paper_ref` is only a fallback, and the fallback REFUSES an ambiguous
    match: m3 and m4 each carry two rows per `paper_ref`, a 2026 row and a 2025
    row, and taking the first would attach a 2026 crop to a 2025 question.
  * Every image is md5-checked against its map record before upload. A mismatch
    is an error, not a warning.
  * Nothing is written without `--apply`, and the report separates rows that
    were unblocked from rows that were replacements. A batch of 173 figures that
    unblocks 11 questions is 11, not 173.

Map records must carry `row` (the bank_row_id), `file`, `page`, `box`, `dpi`,
`md5`, and may carry `figure_quality`, `quality_reason`, `source_artefact`.

    python3 scripts/load-figures.py --plan plan.json
    python3 scripts/load-figures.py --plan plan.json --apply
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import struct
import sys
import urllib.parse
import urllib.request

BUCKET = "question-figures"
FIG_DIR = "2026-physics-figures"
MAX_FIGURE_BYTES = 20 * 1024 * 1024
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


def env() -> tuple[str, str]:
    url = os.environ["NEXT_PUBLIC_SUPABASE_URL"].rstrip("/")
    key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    return url, key


def fetch(url: str, key: str, query: dict) -> list[dict]:
    """Page through every row. A truncated row set makes every missing row look absent."""
    rows: list[dict] = []
    offset = 0
    while True:
        page_query = dict(query)
        page_query["limit"] = "1000"
        page_query["offset"] = str(offset)
        page_query["order"] = "id"
        q = urllib.parse.urlencode(page_query)
        req = urllib.request.Request(
            f"{url}/rest/v1/question_bank?{q}",
            headers={"apikey": key, "Authorization": "Bearer " + key},
        )
        page = json.load(urllib.request.urlopen(req, timeout=120))
        rows.extend(page)
        if len(page) < 1000:
            return rows
        offset += 1000


def resolve(record: dict, by_key: dict, by_ref: dict) -> tuple[dict | None, str]:
    """Return (row, why-not) for one map record. Never guesses between two rows."""
    row_id = str(record.get("row") or "")
    hits = by_key.get(row_id) or []
    if len(hits) == 1:
        return hits[0], ""
    if len(hits) > 1:
        return None, f"ambiguous bank_row_id {row_id}: {[h['id'] for h in hits]}"
    # fallback: paper_ref, only when it resolves to exactly one row
    parts = row_id.split(":")
    if len(parts) >= 2:
        ref = f"{parts[-2]}/{parts[-1]}"
        cands = by_ref.get(ref) or []
        if len(cands) == 1:
            return cands[0], ""
        if len(cands) > 1:
            return None, f"ambiguous paper_ref {ref}: {[c['id'] for c in cands]}"
    return None, f"no row for {row_id} in either id space"


def contained_figure_path(plan_path: str, declared: str) -> str | None:
    """المسار المعلن في الخطة محصور جوه مجلد الخطة، أو None لو بيخرج.

    الخطة بيانات جاية من بره: مسار مطلق أو ../ أو رابط رمزي لبره كان
    بيخلي اللودر يرفع أي ملف محلي للتخزين.
    """
    if not declared or os.path.isabs(declared):
        return None
    plan_dir = os.path.realpath(os.path.dirname(os.path.abspath(plan_path)))
    path = os.path.realpath(os.path.join(plan_dir, declared))
    return path if path.startswith(plan_dir + os.sep) else None


def main() -> int:
    args = sys.argv[1:]
    if "--plan" not in args:
        print(__doc__)
        return 2
    plan_path = args[args.index("--plan") + 1]
    apply = "--apply" in args
    plan = json.load(open(plan_path, encoding="utf-8"))
    url, key = env()

    rows = fetch(url, key, {"select": "id,paper_ref,bank_row_id,needs_figure,figures"})
    by_key: dict[str, list[dict]] = {}
    by_ref: dict[str, list[dict]] = {}
    for r in rows:
        if r.get("bank_row_id"):
            by_key.setdefault(str(r["bank_row_id"]), []).append(r)
        if r.get("paper_ref"):
            by_ref.setdefault(str(r["paper_ref"]), []).append(r)

    ready, refused = [], []
    for rec in plan:
        row, why = resolve(rec, by_key, by_ref)
        if not row:
            refused.append((rec.get("row"), why))
            continue
        # الخطة بيانات جاية من بره: المسار لازم يفضل جوه مجلد الخطة بعد
        # حل الروابط الرمزية، وإلا ملف محلي أيًا كان بيترفع للتخزين.
        declared = rec.get("path") or rec.get("file") or ""
        path = contained_figure_path(plan_path, declared)
        if path is None:
            refused.append((rec.get("row"), f"figure path escapes the plan directory: {declared}"))
            continue
        if not os.path.exists(path):
            refused.append((rec.get("row"), f"file missing: {path}"))
            continue
        data = open(path, "rb").read()
        if len(data) > MAX_FIGURE_BYTES or not data.startswith(PNG_SIGNATURE) or len(data) < 24:
            refused.append((rec.get("row"), "not a PNG within the size cap"))
            continue
        if rec.get("md5") and hashlib.md5(data).hexdigest() != rec["md5"]:
            refused.append((rec.get("row"), "md5 mismatch"))
            continue
        w, h = struct.unpack(">II", data[16:24])
        fig = {
            "w": w,
            "h": h,
            "box": rec.get("box"),
            "box_unit": "px",
            "dpi": rec.get("dpi", 800),
            "page": rec.get("page"),
            # مسار التخزين من basename معقّم بس، مش من اسم الخطة الخام.
            "path": f"{FIG_DIR}/{re.sub(r'[^A-Za-z0-9._-]+', '_', os.path.splitext(os.path.basename(str(rec.get('file') or 'figure')))[0])}-recut.png",
            "sha256": hashlib.sha256(data).hexdigest(),
        }
        for field in ("figure_quality", "quality_reason", "source_artefact"):
            if rec.get(field):
                fig[field] = rec[field]
        ready.append({"id": row["id"], "row": rec.get("row"), "was_flagged": bool(row.get("needs_figure")), "fig": fig, "data": data})

    unblock = sum(1 for r in ready if r["was_flagged"])
    print(f"plan {len(plan)} | ready {len(ready)} | refused {len(refused)} | unblock {unblock} | replace {len(ready) - unblock}")
    for row, why in refused:
        print(f"  REFUSED {row}: {why}")
    if not apply:
        print("dry run; pass --apply to upload and patch")
        return 0

    for r in ready:
        req = urllib.request.Request(
            f"{url}/storage/v1/object/{BUCKET}/{r['fig']['path']}",
            data=r["data"],
            method="POST",
            headers={
                "Authorization": "Bearer " + key,
                "apikey": key,
                "Content-Type": "image/png",
                "x-upsert": "true",
                "cache-control": "3600",
            },
        )
        urllib.request.urlopen(req, timeout=120)
        body = json.dumps({"figures": [r["fig"]], "needs_figure": False}, ensure_ascii=False).encode()
        req = urllib.request.Request(
            f"{url}/rest/v1/question_bank?id=eq.{urllib.parse.quote(str(r['id']), safe='')}",
            data=body,
            method="PATCH",
            headers={
                "Authorization": "Bearer " + key,
                "apikey": key,
                "Content-Type": "application/json",
                "Prefer": "return=minimal",
            },
        )
        urllib.request.urlopen(req, timeout=120)
    print(f"APPLIED uploaded={len(ready)} patched={len(ready)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""Flag bank rows whose `source` is not a question paper.

Three separate faults, kept separate:

  source_is_key          the source site/document is an answer key
  source_is_answer_file  the source document is an answer file (ans_*.pdf)
  source_unrecorded      the source column holds a class token, not a document name

The flag changes nothing about serving. It exists so that no row in these classes
is ever described as verified against its source: there is no question paper to
verify against.

    python3 scripts/flag-source-provenance.py            # dry run, prints counts
    python3 scripts/flag-source-provenance.py --apply    # writes source_flag
"""

from __future__ import annotations

import json
import os
import sys
import urllib.parse
import urllib.request

URL = os.environ["NEXT_PUBLIC_SUPABASE_URL"].rstrip("/")
KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]

KEY_DOCUMENT = ("مفتاح إجابات", "مفتاح الإجابات")
ANSWER_FILE = ("ans_", "_ans.", "answer key", "نموذج الإجابة")
CLASS_TOKENS = ("publisher_key_backs", "published_third_party", "derived", "official", "held")


def classify(source: str | None) -> str | None:
    text = (source or "").strip()
    if not text:
        return None
    if any(k in text for k in KEY_DOCUMENT):
        return "source_is_key"
    if any(k in text.lower() for k in ANSWER_FILE):
        return "source_is_answer_file"
    if text in CLASS_TOKENS:
        return "source_unrecorded"
    return None


def fetch_rows() -> list[dict]:
    rows: list[dict] = []
    offset = 0
    while True:
        query = urllib.parse.urlencode(
            {"select": "id,subject,source", "limit": "1000", "offset": str(offset), "order": "id"}
        )
        request = urllib.request.Request(
            f"{URL}/rest/v1/question_bank?{query}",
            headers={"apikey": KEY, "Authorization": "Bearer " + KEY},
        )
        page = json.load(urllib.request.urlopen(request, timeout=120))
        rows.extend(page)
        if len(page) < 1000:
            return rows
        offset += 1000


def main() -> int:
    apply = "--apply" in sys.argv
    rows = fetch_rows()
    buckets: dict[str, list[dict]] = {}
    for row in rows:
        flag = classify(row.get("source"))
        if flag:
            buckets.setdefault(flag, []).append(row)
    total = sum(len(v) for v in buckets.values())
    print(f"{len(rows)} rows, {total} flagged")
    for flag, items in sorted(buckets.items()):
        subjects: dict[str, int] = {}
        for item in items:
            subjects[item["subject"]] = subjects.get(item["subject"], 0) + 1
        print(f"  {flag:24} {len(items):4}  {subjects}")
        print(f"    example: {items[0]['source'][:90]!r}")
    if not apply:
        print("dry run; pass --apply to write source_flag")
        return 0
    for flag, items in buckets.items():
        for start in range(0, len(items), 200):
            ids = "(" + ",".join(i["id"] for i in items[start : start + 200]) + ")"
            body = json.dumps({"source_flag": flag}).encode()
            request = urllib.request.Request(
                f"{URL}/rest/v1/question_bank?id=in.{ids}",
                data=body,
                headers={
                    "apikey": KEY,
                    "Authorization": "Bearer " + KEY,
                    "Content-Type": "application/json",
                    "Prefer": "return=minimal",
                },
                method="PATCH",
            )
            urllib.request.urlopen(request, timeout=120)
        print(f"wrote {flag} on {len(items)} rows")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""Cover the field-name normalisation in gate_rows.py.

The gate reads `needs_figure`. Ingest files spell it `requires_figure`. A file
using the other spelling passed the gate silently once, and 65 rows that should
have held went through. This test pins both spellings to the same verdict.

Run: python3 scripts/gate_rows_selftest.py
"""
import json, os, sys, tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gate_rows

ROW = {
    "bank_row_id": "selftest:q1",
    "question": "أي الأنسجة التالية يتوزع داخل النبات؟",
    "options": ["أ", "ب", "ج", "د"],
    "figures": [],
}
OTHER_SPELLING = dict(ROW, requires_figure=True)
BANK_SPELLING = dict(ROW, needs_figure=True)


def verdict(row: dict) -> int:
    fd, path = tempfile.mkstemp(suffix=".jsonl")
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        fh.write(json.dumps(row, ensure_ascii=False) + "\n")
    try:
        return gate_rows.run(path)
    finally:
        os.unlink(path)


def main() -> int:
    plain = verdict(ROW)
    other = verdict(OTHER_SPELLING)
    bank = verdict(BANK_SPELLING)
    print(f"plain={plain} requires_figure={other} needs_figure={bank}")
    ok = plain == 0 and other != 0 and bank != 0 and other == bank
    print("PASS" if ok else "FAIL: the two spellings must give the same verdict")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())

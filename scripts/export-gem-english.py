#!/usr/bin/env python3
"""Gem English export generator.

Takes the raw export (one JSON object per line, fields as produced by the
ingest) and writes the audit export with the answer fields separated and
labelled:

    answer_index  0-based index of OUR answer            <- unchanged
    answer_label  letter of OUR answer                   <- DERIVED from answer_index
    answer_text_en OUR answer as the printed option text <- unchanged
    key_letter    the letter THE BOOK PRINTS             <- unchanged, never derived

The bug this exists to prevent: an earlier version wrote answer_label as a
copy of key_letter. That made "key_letter equals answer_label on every row"
true by construction, so a live audit field looked dead and a whole round of
auditing read the export wrong.

Run:  python3 export_gem.py RAW.jsonl OUT.jsonl
"""
import json
import sys

LETTERS = "abcd"


def correct(row: dict) -> dict:
    out = dict(row)
    idx = out.get("answer_index")
    if isinstance(idx, int) and 0 <= idx <= 3:
        out["answer_label"] = LETTERS[idx]
        out["answer_label_source"] = "derived from answer_index"
    else:
        # No answer index means there is no answer letter. Do not fall back to
        # key_letter: that is the value this generator exists to keep separate.
        out["answer_label"] = None
        out["answer_label_source"] = "absent: no answer_index"
    out["key_letter_source"] = "the printed key letter, independent of our answer"
    return out


def main(raw_path: str, out_path: str) -> None:
    n = 0
    with open(raw_path, encoding="utf-8") as src, open(out_path, "w", encoding="utf-8") as dst:
        for line in src:
            if not line.strip():
                continue
            dst.write(json.dumps(correct(json.loads(line)), ensure_ascii=False) + "\n")
            n += 1
    print("wrote %d rows to %s" % (n, out_path))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])

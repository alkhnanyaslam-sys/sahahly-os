#!/usr/bin/env python3
"""Map an incoming `answer_status` vocabulary onto the bank's five values.

The bank's column is a closed set, enforced by the CHECK constraint
`question_bank_answer_status_allowed`. A value outside it cannot be stored at
all, and a value inside it that the serving layer does not recognise would load,
count, and never print. So an ingest file's own vocabulary is mapped here, at the
boundary, and the source's word is kept verbatim in `provenance_class`.

This module fails loudly. There is no default branch: an unknown value raises
`UnknownStatus` with the value and the known set, so a batch stops instead of a
row going quiet.

Usage as a check (prints the distinct statuses of a JSONL file and their mapping,
exits 1 on any unknown value):

    python3 scripts/answer-status-map.py --check rows.jsonl

Usage from a loader:

    from answer_status_map import map_status
    bank_status, hold_reason, note_suffix = map_status(row["answer_status"], row.get("key_status"))
"""

from __future__ import annotations

import json
import sys

# The exact set the CHECK constraint allows.
BANK_STATUSES = ("official", "derived", "published_third_party", "held", "missing")

# Values the serving layer will print. Anything else is stored but never served.
SERVED_STATUSES = ("official", "derived", "published_third_party")

# Held reasons an ingest may bring. The reason survives in `hold_reason`, which is
# the field a query can find - a hold without one is a load error.
HELD_CLASSES = (
    "unread_figure",
    "item_defect",
    "ambiguous_options",
    "ambiguous_two_true",
    "needs_figure",
    "unverified_source",
    "no_key_answer",
    "key_conflict",
    "needs_passage",
    "answer_not_reproducible_from_figure",
    "unclassified",
)

# status -> (bank_status, hold_reason, note_suffix). `None` for a status that
# needs a second field to decide, which is handled in map_status.
MAP = {
    "official": ("official", None, None),
    "published_third_party": ("published_third_party", None, None),
    "derived": ("derived", None, None),
    "unverified_source": ("derived", None, "key_status: no_key"),
    "held": ("held", "unclassified", None),
    "missing": ("missing", None, None),
    "unread_figure": ("held", "unread_figure", None),
    "item_defect": ("held", "item_defect", None),
    "ambiguous_options": ("held", "ambiguous_options", None),
    "ambiguous_two_true": ("held", "ambiguous_two_true", None),
    "needs_figure": ("held", "needs_figure", None),
    "no_key_answer": ("held", "no_key_answer", None),
    "key_conflict": ("held", "key_conflict", None),
    "needs_passage": ("held", "needs_passage", None),
    "answer_not_reproducible_from_figure": ("held", "answer_not_reproducible_from_figure", None),
    "unclassified": ("held", "unclassified", None),
}


class UnknownStatus(ValueError):
    """Raised when an ingest brings a status this module has no mapping for."""

    def __init__(self, value: object) -> None:
        self.value = value
        known = ", ".join(sorted(MAP))
        super().__init__(
            f"answer_status {value!r} has no mapping; add one to scripts/answer-status-map.py. "
            f"Known values: {known}"
        )


def map_status(raw: object, key_status: object = None, printed_letter: object = None) -> tuple[str, str | None, str | None]:
    """Return (bank_status, hold_reason, note_suffix) for one incoming row.

    `key_audited` is the one status that needs a second field: it becomes `official`
    only where the audit found the printed key correct, and `derived` (carrying our
    own answer, with the key's letter recorded) where the key was wrong.
    """
    if isinstance(raw, str):
        raw = raw.strip()
    if raw == "key_audited":
        agree = isinstance(key_status, str) and key_status.strip().lower() in ("agree", "agrees", "correct")
        if agree:
            return ("official", None, None)
        suffix = "printed key disagrees; our answer is carried as derived"
        if printed_letter:
            suffix += f" (printed key: {printed_letter})"
        return ("derived", None, suffix)
    if raw not in MAP:
        raise UnknownStatus(raw)
    return MAP[raw]


def _check(path: str) -> int:
    seen: dict[object, tuple[str, str | None, str | None]] = {}
    unknown: dict[object, int] = {}
    for line in open(path, encoding="utf-8"):
        if not line.strip():
            continue
        row = json.loads(line)
        raw = row.get("answer_status")
        try:
            seen[raw] = map_status(raw, row.get("key_status"), row.get("key_letter") or row.get("printed_letter"))
        except UnknownStatus:
            unknown[raw] = unknown.get(raw, 0) + 1
    for raw, mapped in seen.items():
        print(f"{raw!r:24} -> {mapped[0]:22} hold_reason={mapped[1]}")
    if unknown:
        for raw, count in unknown.items():
            print(f"UNKNOWN {raw!r} on {count} row(s)", file=sys.stderr)
        return 1
    print(f"ok: every status in {path} has a mapping")
    return 0


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--check":
        raise SystemExit(_check(sys.argv[2]))
    print(__doc__)
    raise SystemExit(2)

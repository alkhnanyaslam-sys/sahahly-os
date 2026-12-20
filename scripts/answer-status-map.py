#!/usr/bin/env python3
"""Map an incoming `answer_status` vocabulary onto the bank's five values.

The bank's column is a closed set, enforced by the CHECK constraint
`question_bank_answer_status_allowed`. A value outside it cannot be stored at
all, and a value inside it that the serving layer does not recognise would load,
count, and never print. So an ingest file's own vocabulary is mapped here, at the
boundary, and the source's word is kept verbatim in `provenance_class`.

`official` means one thing and only one thing: the ministry printed the key on the
page. `published_third_party` means the key came from a commercial answer volume.
So `key_audited` needs a second fact besides "the audit agreed" - who printed the
page the letter came from - and a row that does not say stops the batch instead of
being filed as the ministry's.

This module fails loudly. There is no default branch: an unknown status raises
`UnknownStatus` with the value and the known set, so a batch stops instead of a
row going quiet.

Usage as a check (prints the distinct statuses of a JSONL file and their mapping,
exits 1 on any unknown value):

    python3 scripts/answer-status-map.py --check rows.jsonl --key-origin commercial

Usage as a self-test (asserts every branch, including the ones that must fail):

    python3 scripts/answer-status-map.py --selftest

Usage from a loader:

    from answer_status_map import map_status
    bank_status, hold_reason, note_suffix = map_status(
        row["answer_status"], row.get("key_status"), row.get("key_letter"), row.get("key_origin")
    )
"""

from __future__ import annotations

import json
import sys

# The exact set the CHECK constraint allows.
BANK_STATUSES = ("official", "derived", "published_third_party", "held", "missing")

# Values the serving layer will print. Anything else is stored but never served.
SERVED_STATUSES = ("official", "derived", "published_third_party")

# Who printed the page a printed key's letter came from. The ministry's own key
# page is the only origin that may be filed as `official`.
KEY_ORIGINS = {
    "ministry": "official",
    "commercial": "published_third_party",
    "third_party": "published_third_party",
    "published": "published_third_party",
    "teacher": "published_third_party",
    "school": "published_third_party",
}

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


class MissingKeyOrigin(ValueError):
    """Raised when a `key_audited` row does not say who printed the key page."""

    def __init__(self, value: object) -> None:
        self.value = value
        known = ", ".join(sorted(KEY_ORIGINS))
        super().__init__(
            f"key_audited needs key_origin, got {value!r}: `official` means the ministry printed the key, "
            f"so a commercial key filed as official is a provenance claim a teacher acts on. "
            f"Known origins: {known}"
        )


def map_status(
    raw: object,
    key_status: object = None,
    printed_letter: object = None,
    key_origin: object = None,
) -> tuple[str, str | None, str | None]:
    """Return (bank_status, hold_reason, note_suffix) for one incoming row.

    `key_audited` is the one status that needs two more fields: it becomes
    `official` only where the key is the ministry's own, `published_third_party`
    where a commercial volume printed it, and `derived` (carrying our own answer,
    with the printed letter recorded) where the key was wrong.
    """
    if isinstance(raw, str):
        raw = raw.strip()
    if raw == "key_audited":
        agree = isinstance(key_status, str) and key_status.strip().lower() in ("agree", "agrees", "correct")
        if agree:
            origin = key_origin.strip().lower() if isinstance(key_origin, str) else None
            if origin not in KEY_ORIGINS:
                raise MissingKeyOrigin(key_origin)
            return (KEY_ORIGINS[origin], None, None)
        suffix = "printed key disagrees; our answer is carried as derived"
        if printed_letter:
            suffix += f" (printed key: {printed_letter})"
        return ("derived", None, suffix)
    if raw not in MAP:
        raise UnknownStatus(raw)
    return MAP[raw]


def _check(path: str, key_origin: str | None) -> int:
    seen: dict[object, tuple[str, str | None, str | None]] = {}
    unknown: dict[object, int] = {}
    missing_origin: dict[object, int] = {}
    for line in open(path, encoding="utf-8"):
        if not line.strip():
            continue
        row = json.loads(line)
        raw = row.get("answer_status")
        origin = row.get("key_origin") or key_origin
        try:
            seen[raw] = map_status(
                raw, row.get("key_status"), row.get("key_letter") or row.get("printed_letter"), origin
            )
        except MissingKeyOrigin:
            missing_origin[raw] = missing_origin.get(raw, 0) + 1
        except UnknownStatus:
            unknown[raw] = unknown.get(raw, 0) + 1
    for raw, mapped in seen.items():
        print(f"{raw!r:24} -> {mapped[0]:22} hold_reason={mapped[1]}")
    failed = False
    for raw, count in unknown.items():
        print(f"UNKNOWN {raw!r} on {count} row(s)", file=sys.stderr)
        failed = True
    for raw, count in missing_origin.items():
        print(f"NO KEY ORIGIN for {raw!r} on {count} row(s): pass --key-origin", file=sys.stderr)
        failed = True
    if failed:
        return 1
    print(f"ok: every status in {path} has a mapping")
    return 0


def _selftest() -> int:
    cases = [
        # (args, expected first element)
        (("official", None, None, None), "official"),
        (("published_third_party", None, None, None), "published_third_party"),
        (("derived", None, None, None), "derived"),
        (("missing", None, None, None), "missing"),
        (("unverified_source", None, None, None), "derived"),
        (("key_audited", "agree", None, "ministry"), "official"),
        (("key_audited", "agree", None, "commercial"), "published_third_party"),
        (("key_audited", "disagree", "ب", "commercial"), "derived"),
        (("key_audited", "disagree", "ب", "ministry"), "derived"),
        (("unread_figure", None, None, None), "held"),
        (("item_defect", None, None, None), "held"),
        (("ambiguous_options", None, None, None), "held"),
        (("ambiguous_two_true", None, None, None), "held"),
    ]
    bad = 0
    for args, want in cases:
        got = map_status(*args)[0]
        if got != want:
            print(f"FAIL {args} -> {got}, want {want}", file=sys.stderr)
            bad += 1
    # These two must raise, not fall back to a default.
    for args in (("totally_new_state",), ("key_audited", "agree", None, None), ("key_audited", "agree", None, "unknown_press")):
        try:
            got = map_status(*args)[0]
            print(f"FAIL {args} returned {got!r} instead of raising", file=sys.stderr)
            bad += 1
        except (UnknownStatus, MissingKeyOrigin):
            pass
    if bad:
        return 1
    print(f"selftest ok: {len(cases)} mappings, 3 values fail closed")
    return 0


if __name__ == "__main__":
    argv = sys.argv[1:]
    if argv and argv[0] == "--selftest":
        raise SystemExit(_selftest())
    if len(argv) >= 2 and argv[0] == "--check":
        origin = None
        if "--key-origin" in argv:
            origin = argv[argv.index("--key-origin") + 1]
        raise SystemExit(_check(argv[1], origin))
    print(__doc__)
    raise SystemExit(2)

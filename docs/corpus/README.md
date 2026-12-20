# Corpus records

## physics-2026-model-holds.jsonl

The 13 questions from the 2026 physics model papers that were deliberately **not** built as rows, one JSON object per line, keyed by `model` and `question` (or `bank_row_id` where one was reserved).

Each line carries `hold_class` and a `reason` that holds the derivation:

- `essay` (10) — the paper's essay section (المقالية); no four options and no entry in the printed key booklet, which covers Q1-44 only.
- `item_defect` (2) — m6 q34 and m8 q42. The printed option set contains no correct answer; the `reason` carries the derivation that proves it. **These must never be "fixed" into existence**: the defect is in the item, not in our answer.
- `physics_disagreement` (1) — m7 q18.

**m7 q18 carries two fields on purpose and they must not be collapsed.** Its original `reason` argues the key is wrong and claims 360/n; its `review_note` records that the 360/n argument was the builder's error, that 180/n is correct for a DC dynamo, and that the row will be built with the key's letter ب once the ministry book confirms it. If the row is built, the hold closes with the note explaining why it was held and why the hold turned out to be wrong — that is the audit trail.

Why this file exists at all: a question that was deliberately not built and a question nobody got to look identical in a row count. This is the difference.

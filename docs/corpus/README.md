# Corpus records

## physics-2026-model-holds.jsonl

The 12 questions from the 2026 physics model papers that are **not built** as rows, one JSON object per line, keyed by `model` and `question` (or `bank_row_id` where one was reserved).

Each line carries `hold_class` and a `reason` that holds the derivation:

- `essay` (10) — the paper's essay section (المقالية); no four options and no entry in the printed key booklet, which covers Q1-44 only.
- `item_defect` (2) — m6 q34 and m8 q42. The printed option set contains no correct answer; the `reason` carries the derivation that proves it. **These must never be "fixed" into existence**: the defect is in the item, not in our answer.

## physics-2026-model-holds-resolved.jsonl

Holds that closed because **the hold itself was wrong**. One line, `m7 q18`: held as a key error on a 360/n derivation, resolved when the ministry textbook's printed p.72 (2n commutator segments, twice the coils) showed the half-revolution period, so the key's 30° = 180/6 is right and our 60° was the error. The line keeps the original `reason`, the `review_note`, and the resolution together on purpose — a reader who meets q18 in the paper should be able to see why it was ever held.

**Why these files exist:** a question deliberately not built and a question nobody got to look identical in a row count. This is the difference.

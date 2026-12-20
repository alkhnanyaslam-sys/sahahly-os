# Every figure reference must name an object that exists

**The flag is a claim. The object is the fact.** A row that names a figure file and points at nothing passes every flag-based check and shows a student a question with no drawing - or a broken image.

Measured 20 Dec 17:31 against the live bucket and the live bank.

## What the bank actually stores

`question_bank` has **no `figure_file` column**. It has `figures`, a jsonb array of objects with `path`, `page`, `w`, `h`, `sha256`, plus the `has_figure` and `needs_figure` booleans. The existence check therefore runs on `figures[].path`, and `has_figure` is the flag that is allowed to lie.

## The four numbers

| check | count |
| --- | --- |
| rows with `has_figure` true or `figures` non-null | 794 |
| figure references (paths) across those rows | 679 |
| references whose path is **not in the bucket** | **27**, across 27 rows |
| rows with `has_figure` true and **zero** figure objects | **80** |

**The 27 absent paths are all `physics-aloostaz` crops pointing into `aloostaz/aloostaz_crops/`, a folder that exists in the bucket and holds 0 files.** All 27 rows are already `held`, so no student reaches them - but the path is a false citation and the ledger must say so.

**The 80 empty ones: 73 held, 6 `missing`, 1 servable.** That one servable row was `biology-emtehan-rev:ch01:q140`, a purely textual question whose `figure_note` records that the flag was meant to be removed. `has_figure` was left true with `figures` null. **Flag set to false.** No student-visible change - the renderer draws `figures`, which was already empty - but the row no longer claims a drawing it does not have.

**One reference per row is not guaranteed** and neither is the reverse: **323 rows carry figure objects with `has_figure` false.** The renderer reads the array, so those rows do print their figures. The flag and the data disagree in both directions, which is why the existence check is written against the array.

## The rule

**Servable = every path in `figures` resolves to an object in `question-figures`.** A row whose path does not resolve is held, not served. A row with `has_figure` true and no objects is a false claim to be corrected, not a row to trust.

**What this check cannot see:** whether the object is the *right* drawing for the question. That is the 2025 audit's job, and it is the reason 2 of the first 12 crops there failed while every existence check passed.

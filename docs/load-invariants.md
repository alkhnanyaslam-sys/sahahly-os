# Load invariants

Rules a loader must satisfy before it writes a row. Each one was learned by breaking it.

## 1. `answer_status` is a closed vocabulary, enforced by the database

Allowed: `official` · `derived` · `published_third_party` · `held` · `missing`.
Enforced by `question_bank_answer_status_allowed` (CHECK constraint). An insert or update with any other value fails with `23514` and names the failing row.

**Why:** the serving layer filters on `in ('official','derived','published_third_party')`. A row carrying a status outside that set **loads, counts, and never prints** - the row looks preserved and is silently dead. A stopped batch is cheaper than a silent death.

**When a source brings its own vocabulary** (e.g. `key_audited`, `unverified_source`), map it at the boundary and store the source's word verbatim in `provenance_class`. Mapping used for the biology `المرجع` load: `key_audited` -> `published_third_party`, `derived` -> `derived`, `unverified_source` -> `held` + `hold_reason`.

## 2. `needs_figure` is derived, never copied

`needs_figure` in this bank means **"blocked because the figure is missing"**. It is set from `figures.length = 0`, never copied from a source field that means "this question has a figure". Copying it blocks complete rows: it happened three times in one night and once blocked 94 rows that had their crops attached.

If a source field carries the other meaning, map it at the boundary and still compute the bank's field.

## 3. A hold carries its reason in a field a query can find

`answer_status = 'held'` with `hold_reason` from: `needs_figure` · `unverified_source` · `no_key_answer` · `key_conflict` · `needs_passage` · `answer_not_reproducible_from_figure` · `unclassified`.
A held row with no reason is a load error. Held is not missing: the question exists, the authority does not.

## 4. `printed_answer` is the book's letter, not ours

Take it from whichever field states the booklet's letter (`key_source`, `key_note`, or the reasoning text). A native re-read of the key page supersedes an earlier letter. Our letter lives in `correct_index` / `model_answer`; the two are allowed to disagree and both are recorded.

## 5. Reconcile before and after

A load reports written / refused / total, and if those three do not equal the file's row count the load failed. Load from a copy taken at load time and report its hash. Abort before any write rather than half-succeed.

## 6. An answer that will not reproduce is a figure suspect first

Four false alarms in one night (m4 q18, m9 q39, m2 q3, and an expected m9 unblock) were all crops, not answers. Re-render from the page before touching a letter; hold with `answer_not_reproducible_from_figure` rather than rewriting an answer.

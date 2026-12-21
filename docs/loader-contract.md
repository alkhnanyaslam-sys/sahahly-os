# Loader contract

What a bundle must carry, what the loader derives for itself, and what it refuses.
This is the contract a producer works to and the loader enforces. When the two
disagree, the loader wins and the row is held, not guessed.

The loader is `scripts/load-bundle.py`. It takes one shape: a JSONL where each
line is one row, plus optionally a directory or zip of crops named
`<bank_row_id>.png`.

## What the loader trusts, and what it checks

A field is trusted only when the loader cannot compute it. Everything it can
compute, it computes, and a declared value that disagrees with the computed one
is an error, not a preference.

| Field | Trusted or derived | Rule |
| --- | --- | --- |
| `bank_row_id` | trusted | The row's identity. Never invented from file order. A bundle that carries `q_no`/`page`/`branch` instead gets an id built from those values, so the same row reloaded lands on the same id. |
| `options` | trusted | Dict keyed by Arabic letter, or a list. A dict's key order is the option order; a letter outside the dict means no index. |
| `answer_letter` | trusted | Looked up in the option keys. A letter that is not a key means the row has no index, and it loads without one rather than guessing. |
| `correct_index` | derived | Position of `answer_letter` in the option order. A bundle may not declare an index that disagrees with its own letter. |
| `accepted_indices` | derived, then checked | Every option whose text equals the correct option's text after `norm_option` (same normalisation as `src/lib/answer-index.ts`). A declared set is checked against the options and the index; any violation is an error. |
| `format` | derived | `essay` when `qtype` is `essay`, `mcq` otherwise. There is no `qtype` column; the existing `format` column is used rather than a new one. |
| `source_page` | trusted | **A block-local PDF index, not a printed page.** It resets every 44 printed pages. See "The page trap" below. |
| `book_page` | trusted | The printed page number. This is the one a reader can open. |
| `key_page` | trusted | A page in whichever document `key_file` names. Not comparable with the other two. |
| `q_printed` | trusted | The item number as the book prints it. `null` means unknown, not "same as the row number". |
| `needs_figure` | trusted | True only when the item cannot be answered without a figure. |
| `figure_file` | trusted | Basename matched against the crops directory. A row that names a crop the bundle does not carry is held and named. |
| `row_state` | trusted | `held` / `rejected` / null. |

## The page trap

Three page columns sit on the same row and do not mean the same thing. Reading a
number off one and using it against another points at a real page in the wrong
place, and nothing about the result looks wrong.

- `source_page` is a **block-local PDF index** that resets every 44 printed
  pages. On جيم the offset `book_page - source_page` clusters at 132, 176, 220
  and 264, exactly 44 apart, one step per unit. Bank-wide, 7,145 rows carry a
  `source_page` and only 2,561 carry a `book_page`, and the two differ on 2,074
  of those.
- `book_page` is the printed page.
- `key_page` is a page in the answer document, which is a different file.

So a `source_page` used without its block file is not a citation. It is a number
that happens to be in range.

`q_printed` is a separate question from all three: it is the item number on the
page. The claim "a null `q_printed` means the printed number equals the row
number" held on المرجع (23 of 23 checked against the answer book's own "البند N"
wording) and on المعاصر الدرس الثالث (verified by content on 20 rows), and it
failed on other المعاصر lessons. A rule that holds for two books and fails for a
third is not a rule. `q_printed` is written from the book, per book, and until it
is written the value is unknown.

## Guards

Every write is guarded on the value the loader expects, not on the row id alone.
That is what turns a wrong bundle into a refusal instead of a silent shift.

- A row that exists with an answer already is **held and named**, never
  overwritten.
- A row that exists with a null answer is updated, and only the columns the
  bundle actually carries.
- A row that cannot be placed is held, with the reason written to `hold_reason`.
- Nothing is deleted.

## What the loader prints

- rows loaded
- rows held, each with its reason
- the bank's row count before and after
- the count of declared figures that had no crop in the bundle

A run that holds rows is a normal run. The count is the finding, not an error.

## Rules that came from getting them wrong

- **`col = 'null'::jsonb` returns NULL and silently skips the row.** Use
  `is not distinct from` when a null is a value you mean to match.
- **A guard whose condition is true of correct data holds good rows.** Narrow it
  to the shape of the defect, not to the shape of the table.
- **A substring test on short tokens finds letters inside words.** Gate on
  structured fields, never on prose. A keyword search for "figure" released
  three rows whose real defect was a wrong answer, because the word appeared in
  a sentence about something else. A release rule is a whitelist on the whole
  reason, not a search for a word in it.
- **Shared numeric option sets are coincidence far more often than they are
  twins.** Match on normalised text, not on shape.
- **A defect that lands perfectly on one folder is a defect in the reader until
  proven otherwise.** A heuristic that cannot separate good from bad must be
  refused, not tuned.

## Producing a bundle

A producer that wants its rows to land in one pass supplies:

1. `bank_row_id` stable across reloads, built from the book's own numbering.
2. `options` in printed order, and `answer_letter` as printed.
3. `book_page` (printed) **and** `q_printed` (the item number) when the source
   has them. A `source_page` alone is not a citation.
4. `format` via `qtype`, and `needs_figure` true only where the item cannot be
   answered without a figure.
5. The crops its rows name, under `<bank_row_id>.png`.
6. A manifest check when the bundle has one; the loader runs it first and
   refuses on a non-zero exit.

A row whose answer is unknown is still worth loading: it lands with a null index
and a reason, and it does not reach a graded quiz, because the serving path
draws only rows whose key is present or derived and agreed.

## Known defects (recorded 2026-12-21)

- **The derived-answer route has never run.** `drawQuestions` in
  `src/lib/question-bank.ts` accepts a key from either `correct_index` or
  `derived_agrees is true`, and its comment describes two independent ways to
  verify an answer. `derived_agrees` is **NULL on all 8,762 rows**, so the second
  route has never admitted a single row: every servable question rests on the
  printed key alone. Either the derivation pass is meant to run and is not
  wired, or the condition should be removed so the code stops promising a
  safety net that does not exist.
- **Scope: المعاصر carries chapter 1 only.** 442 rows across 14 series; chapters
  2, 3 and 4 are not in the bank at all. This is scope, not a defect, but any
  "finished" claim has to say which chapters it covers.
- **Seven rows are `format='mcq'` with an empty option array** (refbio-2027
  L1:Q142, L1:Q143, L2:Q105-Q109). They are held. A row cannot be shown as a
  multiple-choice item with no choices, and the defect is in the load, not in
  the classification.

- **An empty column is not a missing value.** Three columns on this table carry a
  meaning in their null, and it is a different meaning each time: `q_printed`
  null means "not known" (not "same as the row number"), `row_state` null means
  "allowed" (the same way `isPrintable` reads it), and `derived_agrees` null
  means "the derivation pass never ran". Reading any of them as the obvious
  default is how a filter removes 7,829 good rows or serves 99 held ones.
- **`drawQuestions` ignored `row_state` until 21 Dec.** The print path
  (`isPrintable`) refused any row whose `row_state` was not `ready`; the graded
  round drew on `answer_status` and `correct_index` alone, so 99 `held` and 8
  `superseded` rows could be drawn. Fixed by allowing null-or-ready, not by
  excluding null.

## Provenance has no default

`provenance_class` may not carry a default value. Two load bundles
(`physics-2026-12-20`, `chem-2026-12-20`) wrote
`provenance_class = 'publisher_printed_key'` as a default on every row, so 411
rows in the bank claimed a printed key that was never there. They were corrected
to `reasoned_only` on 21 Dec. A default turns "the bundle did not say" into a
claim, and nothing downstream can tell the difference.

It is derived from evidence that is on the row:

| Evidence on the row | Value |
| --- | --- |
| `printed_answer`, `paper_ref` or `derivation` | `publisher_key_backs` |
| a stored answer and nothing else | `reasoned_only` |
| nothing at all | `missing`, stated explicitly |
| the loader cannot tell | `null` plus a `needs_provenance` flag, and it writes no value |

**`null` means the loader did not ask. `missing` means it asked and found
nothing.** Collapsing the two is what produced the 411.

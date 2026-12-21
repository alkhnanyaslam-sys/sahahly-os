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

### What an empty cell means, column by column

**Read this as a warning, not a description. A column whose empty means
"unknown" buries rows the moment someone reads it as "none".**

Each empty cell is classified as one of:

- **allowed** — empty is a legitimate state, nothing to ask.
- **unknown** — the row should carry a value here and does not; this has to be asked.
- **path not run** — the column is filled by a check that never executed for this row, so empty says nothing about the row.

| column | empty | empty means | why |
|---|---|---|---|
| source | 0 | always set | never empty in the bank |
| source_url | 5,916 | allowed | only web-sourced rows have a URL |
| source_page | 1,617 | unknown | a page should exist for a printed book row |
| source_paper_url | 7,529 | allowed | paper-sourced rows only |
| source_paper_pdf_index | 7,528 | allowed | paper-sourced rows only |
| paper_ref | 3,572 | unknown | paper rows should name their item |
| book_page | 6,201 | unknown | book rows should name their page |
| render_page | 8,288 | allowed | only rows in the render track carry one |
| key_page | 2,640 | unknown | the printed key's page should be nameable |
| key_file | 2,897 | unknown | same |
| key_letter | 2,412 | mixed | empty is normal where the key is text, unknown where the book prints a letter |
| key_cell_text | 8,754 | path not run | the key-cell capture ran on 8 rows |
| printed_answer | 5,922 | unknown | the printed answer text should be captured where a key exists |
| printed_witness | 8,553 | path not run | witness capture barely ran |
| printed_key_conflict | 6,737 | path not run | boolean; null means the conflict check was never evaluated, not "no conflict" |
| explanation | 7,419 | allowed | most books print no explanation |
| explanation_source | 7,818 | allowed | follows explanation |
| explanation_page | 8,555 | allowed | follows explanation |
| answer_page_pdf | 8,734 | path not run | 28 rows only |
| answer_page_printed | 8,734 | path not run | 28 rows only |
| q_printed | 8,707 | unknown | 55 rows only; the question's printed number was never captured for the rest |
| derivation | 7,836 | unknown | an answer with no stated derivation |
| evidence_span | 8,757 | path not run | 5 rows |
| cross_confirmed_by | 8,586 | path not run | the cross-confirmation pass did not run |
| cross_confirm_basis | 8,628 | path not run | same pass |
| supplement_source | 8,742 | allowed | supplements are rare |
| supplement_page | 8,742 | allowed | supplements are rare |
| figure_description | 8,431 | unknown | figure rows should describe their figure |
| model_answer_source | 8,748 | unknown | 14 rows only |
| solution_raw | 8,438 | unknown | 324 rows only |
| solution_status | 8,314 | unknown | 448 rows only |
| check_status | 1,117 | unknown | 7,645 rows carry a status; the rest were never checked |
| check_note | 1,276 | allowed | free text on a check |
| provenance_class | 2,576 | unknown, loader did not ask | the loader wrote no class; distinct from `missing`, which would mean it asked and found none |
| row_state | 7,832 | allowed | empty means permitted; filtering on it lost 7,829 rows once |
| derived_agrees | 8,762 | path not run | the column is empty on every row: the derived-vs-stored comparison never ran |
| derived_index | 8,758 | path not run | same |
| derived_reason | 8,754 | path not run | same |
| moe_match | 8,761 | path not run | the ministry match never ran |
| answer_origin | 59 | unknown | 8,703 rows carry one |
| answer_confirmed | 7,808 | path not run | boolean; null means never confirmed, not "not confirmed" |
| figure_checked | 8,385 | path not run | the figure check ran on 377 rows |
| key_note | 8,271 | allowed | free text on a key |
| load_batch | 35 | unknown | 35 rows cannot be traced to the batch that loaded them |

## The three that cost the most
- `row_state` empty means **permitted**. Reading it as "missing" would have removed 7,829 rows.
- `provenance_class` empty means **the loader did not ask**, which is why 411 rows claimed a printed key with no evidence behind it.
- `derived_agrees` is empty on **every row**. The comparison it names has never run in this bank, so no row has ever been checked against its own stored answer.
**Empty here may mean "not recorded", not "not checked".** Manual lanes record
in `check_note` and `key_note`; these columns are not the only evidence, and a
blank one is not proof that nobody looked.

Source: the arbitration lane's table for `question_bank`, 8,762 rows, 113
columns, covering the 44 columns that carry source or evidence or that a
decision is taken on. The three that cost the most on 21 Dec: `row_state` empty
is **allowed** (reading it as missing would have removed 7,829 rows),
`provenance_class` empty is **not asked** rather than `missing` (that is what
produced the 411), and `derived_agrees` is empty on 8,762 of 8,762 — a
verification path that was never built, not a column left blank.

## The three answer columns, and why they move together

`key_letter` is the letter the book printed. `correct_index` is the answer we
serve. `answer_index` is the position of the answer inside the options array
in the source the row was derived from. They are three different claims, and a
row can carry all three.

**`question_bank` has no `answer_index` column.** Checked on 21 Dec against
`information_schema.columns` across every schema: zero tables carry it. It
lives in the derivation exports, not in the served table. So a query that asks
"how many rows have `correct_index` <> `answer_index`" cannot be answered in
the bank; the answerable question is `correct_index` against the printed
letter in `key_letter`.

What the code reads, checked file by file on 21 Dec:

- **Loader** (`scripts/load-bundle.py`, line 247) writes `correct_index` from
  the derivation's index. It never writes `answer_index`.
- **Display** (`src/lib/question-bank.ts` lines 89-98 and 118-120,
  `ministry-practice` line 77, `quiz/generate` lines 192-229) reads
  `correct_index` only, and `quiz/generate` drops any row whose
  `correct_index` is not a number.
- **Grading** copies `correct_index` into the quiz item's stored key and
  compares the chosen index against it (`resolveCorrectIndex`). One column,
  one path.

**The rule that follows.** Any pass that rewrites the options array must move
all three at once: the printed letter, our served index, and the position in
the array. Tranche 37 moved only the array position, and the two rows it hurt
(`ch3:L2:py:12`, `ch3:L2:py:23`) kept a `correct_index` pointing at the old
array. A pass that rewrites an array and leaves `correct_index` behind is a
grading bug, not a data tidy-up.

**A guard on the old value is what makes a key change safe.** The 21 Dec
tranche changed `correct_index` 1 -> 2 and `key_letter` -> ج only on rows that
still held the old value. Anything that had already moved refused the write.

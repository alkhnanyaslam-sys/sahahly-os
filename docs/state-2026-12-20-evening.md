# State at 20 Dec 2026, 18:37 EET

The record for whoever picks this up. Everything here was measured tonight; nothing is a
recollection. Where a number moved, the movement is written, not just the new value.

## Live vs pushed

- **Live site serves `04d0c69`.** Deploys are capped by Vercel (`402 payment_required`,
  `api-deployments-free-per-day`, remaining 0) until **2026-12-21T15:23:36Z = 17:23 EET tomorrow**.
  A one-shot wake owns the deploy.
- **Repo head `df36139`**, pushed. Chain tonight: `abc4fb6` (exam generator closed),
  `df36139` (surfaces: no machinery for students or teachers), before that `6b986f1`
  (passage FK), `9374b39`, `314697f`, `2faa3f8`, `193bff8`.

## What the user asked for, and where it stands

| instruction | state |
|---|---|
| AI exam generator under maintenance until a better model | **code, pushed, not live** - `src/lib/feature-status.ts` `AI_EXAM_GENERATOR.enabled = false`; page renders the maintenance card, both `/api/ai/*` routes return 503 before auth and before any model call; sidebar label marked. No path exists to flip it without a deploy: `platform_settings.maintenance_mode` exists but no code reads it. |
| Bank generator must be excellent | open. The paper route already renders figures (`allow_figures`) and passages (dropped if text missing, rendered once per passage group). |
| Images travel with the question; nothing references what it does not carry | open. |
| `× ÷ + − =` print as real symbols; print font = platform font | partly measured, see below. |
| Students and teachers see no counts, PDFs, bank or book links | **code, pushed, not live** - `/library` redirects students, both entry points removed, counts removed from quiz/new, ministry-practice, track copy, exam-round wording; bank totals removed from bank-paper; sidebar entries removed; provenance badges kept but book name and page removed. |
| More than 20,000 questions | not reachable by projection yet: page counts for four books are not in our hands. See the table sent to main. |

## The bank, measured 18:34

**6,619 rows.** Per subject: إنجليزي 2,715 · فيزياء 1,607 · كيمياء 1,165 · أحياء 563 · جيولوجيا 110 ·
ألماني 63 · فرنساوي 63 · عربي 51 · جغرافيا 44 · تاريخ 44 · فلسفة 44 · نفس واجتماع 44 · إيطالي 29 ·
صيني 29 · إسباني 28 · رياضيات 20.

**Passages:** 657 rows carry a `passage_id` (English 538, عربي 36, ألماني 24, فرنساوي 24, صيني 12,
إيطالي 12, إسباني 11). 90 passage rows, 0 orphans, 0 dangling - the FK is `convalidated = true`.

## Fixed tonight, with the check that makes it a fix

1. **8 unit-3 Adwaa questions had a null `passage_id`** and their passage exists and matches
   (`U3-Adwaa-Passage1`, travel sickness / K-Wells / ginger). Linked, not held. English linked
   530 → 538.
2. **6 passages were labelled `ar`** and their text is Italian (2), Spanish (2), Chinese (2).
   Labels corrected; the text was right in every case, so no student was served a wrong-language
   passage.
3. **29 rows had `10−19` with U+2212 inside maths** in `options_latex`. katex prints that inline,
   so a printed paper showed «10−19», which reads as a subtraction. Rewritten to `10^{-19}`;
   digit sequence compared by value before and after on every row: identical. Zero rows now hold
   a U+2212 inside maths.

## Print, measured on a real PDF

`/downloads/physics-paper-live.pdf` - a 40-question physics paper built on the live site and
printed through headless Chrome. What the PDF shows:

- **`÷` appears in zero rows bank-wide.** Division is a slash in 290 rows and inside LaTeX in 38.
  So this is a text-normalisation problem, not a renderer problem.
- **`×` is present in 109 rows.** The 6 asterisks are biology bullets («* من الشكل المقابل»), not
  multiplication - a blanket `*`→`×` rule would corrupt them.
- **Only 80 rows carry `stem_latex` and 513 carry `options_latex` out of 6,619**, so the rest print
  whatever characters the row holds.
- **18 rows (16 physics, 2 chemistry) carry a flattened exponent in the plain stem** - the
  source's superscripts were reordered into inline digits - and cannot be fixed by conversion.
  They need a re-read, and until then they print a wrong constant.
- **katex prints in its own fonts, not Cairo.** The maths in a printed paper is a different
  typeface from the platform. Two typefaces is standard; making the maths Cairo's metrics is
  possible but risks the spacing of fractions and roots.

## Open, in the order main set

1. **Book attribution**: «كتاب الامتحان» is the الامتحان series - chemistry 623, biology 350,
   physics 66. Not a mis-filing. **The genuinely unattributed rows are 292 with source
   `publisher_key_backs` and 160 with source `quiz`** - those have no book at all.
2. **Per-book gap count**: blocked on page counts for كتاب الامتحان, ألو أستاذ, المرجع أحياء and
   الراقي, which the ingest agents hold and this box does not.
3. **The runner**: four families are available here (Google AI Studio, Groq, Cloudflare Workers AI,
   OpenRouter). Spec at `/downloads/runner-spec-m2-19-items-baa923d2.md`; the 19 items were sent to
   main at 18:37 for its independent vote before any run goes out.
4. **Print**: the symbol normalisation (classify the 290 slashes before replacing any), the 18
   flattened stems, the font decision.
5. **The DDL** for model-derived answers (`answer_origin` as the gate field, `model_answer_source`
   as display text).

## The one-PR rule (owner, 20 Dec, after the deploy confusion)

**Every change from now on goes on one branch and deploys once, when the Vercel cap resets at
17:23 EET on 21 December.** The cap turned pushes into a lottery: `abc4fb6` and `586e50e` are
red on GitHub because Vercel rate-limited them, while `df36139` deployed and is what production
serves. **One PR and one deploy makes "what is live" a single sha, which is the only version of
that answer that can be checked.**

Also recorded here: `answer_origin` answers "is there a key", **not** "is there an answer".
130 of the 160 rows with `answer_origin = 'none'` carry a written `model_answer` and serve
legitimately. Reading `none` as unanswered would re-derive 130 good rows for nothing.

## What changed after the state above (18:37 to 18:50)

**Database**
- **Migration 039 applied** (`supabase/migrations/039_derived_answers.sql`): five derivation
  columns, a validated check constraint on the agreement values, two indexes, and a backfill.
  **Every derivation column in the table was empty** - `derived_agrees`, `derived_index` and
  `derived_check_index` are null on all 6,619 rows - so the spec's agreed branch and its
  `legacy-2/2` stamp both matched nothing. `answer_origin` now reads **book_key 6,189 ·
  model_draft 270 · none 160**. The 270 are derived answers with no run behind them; they keep
  serving because the «إجابة محلولة» badge discloses what they are.
- **`answer_origin` answers "is there a key", not "is there an answer"**: 130 of the 160 `none`
  rows carry a written `model_answer` and serve legitimately. The other 22 are geology
  `raqi2-2025` rows already `row_state = 'rejected'`, so **zero rows came out of service**.
- **211 rows, 412 replacements: algebraic ratios became ÷** (`\div` inside maths). Units
  (`kJ/mol`), bare numeric fractions (`5/2`) and the 96 unclassified rows were left alone by
  construction. Old text and the reason are in `text_before_repair` on every changed row.
  340 rows still carry a slash, which is the expected number.

**Code, on `night-2026-12-20` / PR #22**
- **The gate refuses a stem that names a passage when `passage_id` is null** (`234f81a`), with a
  tissue exception for «القطعة العضلية» - the one row it would otherwise have held for the wrong
  reason.
- **The landing hero panel holds the platform mark instead of `/showcase/dashboard.png`**, and
  the header no longer says «لوحة اليوم» (`8cb2dc6`).
- **The landing claim is «أكثر من ٤٠٠٠ سؤال جاهز» + «وبيزيد كل يوم»**, from
  `PUBLISHED_QUESTION_CLAIM` in `src/config/site.ts`. Measured at 18:45: **6,589 of 6,619 rows
  carry an answer**, so the published figure sits 2,589 below the truth.

**Loader warning to carry into the physics load:** the physics rows now carry every answer field
inside `parts[]`, including single-part rows. A loader reading a top-level `answer_letter` finds
nothing and does not error - the subject then looks empty while the file is correct.

## A screenshot is a rendering, not the page

Two things to check before concluding anything from a captured frame:

1. **`document.documentElement.scrollWidth` against `clientWidth`** - an equal pair means the layout
   does not overflow, whatever the picture appears to show.
2. **In RTL, check `left < 0` as well as `right > clientWidth`.** Overflow runs the other way in a
   right-to-left layout, and a check that only looks right clears the page on half the evidence.

At 1280 the landing page measures **scrollWidth 1280 = clientWidth 1280, overflow 0**, and the
headline's own box is 616 wide with `scrollWidth` 616 = `clientWidth` 616 - a box that does not
overflow cannot be clipped by its layout. The clipped words in `landing-after2.png` came from
capturing with `captureBeyondViewport`, which re-lays-out the page at full content height and, in
RTL, moves the clip window off a correct layout. **Use a plain viewport capture when the right
edge matters.**

Same class as the 12 K Ω reading: **I read a rendering and called it the page.**

## Load rule: a row that cannot print is a row that was not loaded (20 Dec, 22:20)

Three loads tonight reported success and changed nothing a student could see:

- ministry rows were never in the table (the premise, not the load, was wrong);
- the maths bank landed 124 rows with no `model_answer`, and the paper and
  practice pools require `model_answer` or `parts`, so the subject stayed at 3
  printable rows while the table said 344;
- figure rows claimed a figure and had no object, so the page printed
  «الشكل المقابل» with nothing under it.

So every load now ends with a printable count for the affected subject, taken
before and after with the pool's own filter, and the load fails loudly when
rows were inserted and the printable count did not move:

```sql
select count(*) from question_bank
where subject = $1
  and answer_status in ('official','derived','published_third_party')
  and (model_answer is not null or parts is not null)
  and (needs_figure is null or needs_figure = false)
  and figure_quarantined = false
  and key_multi is not true
  and (row_state is null or row_state <> 'rejected')
  and (preferred is null or preferred = true);
```

Two loader faults tonight were the same shape one level apart, and this check
catches both: section 1 of the maths file names the option letter `label` while
section 2 names it `letter` (51 rows silently skipped), and the 124 rows that
did load carried no `model_answer` (present and unprintable). Read the skip
reasons; a skip list with a reason beats a silent zero.

## Three standing invariants (20 Dec, 22:28)

Each one is here because it would have caught something that shipped tonight.
Run them after any load, and treat a non-zero count as a fault to explain, not
a number to report.

**1. No question has more than four options.** A fifth option is a parse fault:
an option that itself contains a pipe - `2C(s) | 2C3+(aq) || 3A2+(aq) | 3A(s)`
or `ln|sin x|` - gets split into fragments, and the index then points into the
fragments. Eight ministry rows shipped like that and were repaired.

```sql
select count(*) from question_bank where jsonb_array_length(options) not in (0,2,3,4);
```

**2. `printed_answer` names one of its own options.** A key text that matches
none of the four is a bad key, and it reads as evidence to the next person.

```sql
select count(*) from question_bank
where printed_answer is not null and correct_index is not null
  and printed_answer <> (options->>correct_index);
```

**3. No row serves while promising a figure it does not have.** The page prints
«الشكل المقابل» and the student has nothing to look at.

```sql
select count(*) from question_bank
where needs_figure and jsonb_array_length(coalesce(figures,'[]'::jsonb)) = 0
  and answer_status <> 'held';
```

Invariant 2 counts translation pairs (the printed answer in the other language)
and formatting differences, so it is read with that in mind: 173 rows, 12
formatting only, and of the rest 8 were the pipe fault and the remainder are the
five known answer disagreements plus translation pairs.

### Correction to invariant 2, same night: `printed_answer` holds two different things

Run across the whole bank, invariant 2 reads 651 rows, and most of those are not
faults. The column means different things in different books:

- **ministry (`moe-2023-answers-obj-model1`, 1,231 rows):** the printed text of
  the keyed option. Compared against `options->>correct_index`, 165 differ, and
  after the pipe repair those are translation pairs, formatting, and the five
  known answer disagreements.
- **`biology-emtehan-rev` (124 rows) and part of `2026-physics`:** the printed
  **letter** (`د`, `أ`), not the option text. Never comparable to option text.
- **`physics-aloostaz` (474 rows):** the option text, but sometimes with the
  two quantities in the other order or with `10−4` instead of `10⁻⁴`, so a
  string comparison fails on content that is the same.

So invariant 2 is only a check where the column holds option text, and it needs
order-insensitive and superscript-insensitive comparison before its count means
anything. As written it is a report, not a gate. Invariants 1 and 3 are gates.

## The standard for `printed_answer`, and the migration after the merge

`printed_answer` means **the printed text of the keyed option, in every book**.
Under that standard:

- ministry (1,231 rows) already complies - tonight's backfill put the printed
  text there and `p29:q20` was corrected to its option's own text;
- `biology-emtehan-rev` (124 rows) holds a bare letter and needs the option text;
- `physics-aloostaz` (474 rows) holds text with the quantities sometimes in the
  other order and `10−4` where the option prints `10⁻⁴`;
- part of `2026-physics` holds a bare letter too.

**651 rows, three books, scheduled after the 17:23 merge.** Until then this
paragraph is the record of which book means what, so a bare letter is read as a
different convention rather than as a wrong answer.

The wider pattern, worth writing once when the migration happens: the field
names in this project were written one book at a time, and the bank is now where
those books meet. Four columns have already meant two things - `source_page`
against `key_page`, `label` against `letter`, `needs_figure` as "waiting for"
rather than "has", and `printed_answer` with three meanings. Any column that
crosses a book boundary gets one written definition before the next load.

## A backup that truncates the field is not a backup of that field (20 Dec, 22:35)

`check_note` was appended to on every ministry row tonight, and the before-state
kept in `text_before_repair` held only the first 400 characters of it. That made
the obvious undo - "put the old note back" - impossible to do honestly: the
remainder would have had to be reconstructed, which is a plausible value
standing where evidence should be. The same fault as the `p29:q20` string, one
level up.

So the strip was not done. `audit_note` holds the four audit fields from the
file, `check_note` holds the union, and the strip waits until it can be done by
removing the exact appended substring and verifying the remainder against the
pre-tonight length on every row where the full text was short enough to record.

**The rule:** whatever snapshots a field must store the whole value or record
that it stored part of it. A truncated before-state is a before-state for the
first 400 characters only, and nobody reading it later will know that.

## `answer_origin` comes from the file's provenance, never from a filled index

A derived answer lands in `correct_index` exactly like a printed one, so the
column that says "the book keyed this" cannot be inferred from the column that
holds the answer. Applied by the row's own status:

- printed letter and status not `derived` / `no_keyed_entry` -> `book_key`;
- status `derived` with no printed letter, or `no_keyed_entry` -> `model_draft`;
- a `parts` row with no index is still `book_key` if the book printed it.

Tonight that moved 97 المرجع أحياء rows from `book_key` to `model_draft` (96
`derived` plus one `no_keyed_entry`) and 2 maths `parts` rows the other way.
Bank totals after: `book_key` 6,939 / `model_draft` 367 / `none` 185.

## Load record: chemistry ch2, four rows recovered (20 Dec, 22:43)

Chemistry was 426 of the 430 rows built for ch2. The four missing rows:

- `chemistry-emtehan:ch2:L3:q18` - from `TRANCHE-03a`, held (`answer_cell_disagrees_with_chemistry`)
- `chemistry-emtehan:ch2:L3:q23` - from `TRANCHE-03b2`, loadable, index 3
- `chemistry-emtehan:ch2:L3:q28` - from `TRANCHE-03b2`, loadable, index 3
- `chemistry-emtehan:ch2:L3:q31` - from `TRANCHE-03b2`, held (`option_underspecified`)

**Why they went missing:** the 20:15 load took the nine files that had just
arrived and did not re-check the two files that had loaded earlier and lost
four. A load that trusts its own previous load is how 124 maths rows sat outside
a table while the subject showed three questions.

After the backfill: ch2 430 of 430, chemistry 961 = 971 minus the 10 essays that
were deliberately not loaded.

## `model_answer` was the quiet half of the printable rule

373 rows across six subjects carried a `correct_index` and no `model_answer`, so
they were in the table and could not print. Filling it from the option at the
index moved the printable count: biology 342 -> 493, maths 127 -> 253, geology
82 -> 116, chemistry +2, physics +3, Spanish +1. Bank printable 6,278.

The rule that found it: a row that cannot print is a row that was not loaded.

## 21:10 — the field that prints, and the figure audit

**Loader rule, generalised past chemistry.** `printed_answer` is a record; `model_answer` is what prints. Chemistry tranche 13 loaded 24 rows with `printed_answer` filled and `model_answer` null, so 19 loadable rows sat in the table and 2 could print. The printable-count assertion caught it (+2 where +19 was expected). The check belongs on the field that prints, in every subject, not only the one that failed.

**Biology, three sets plus two more, all measured printable-in against printable-out.**
- `bio2027-L2L1` 75 rows -> +47 printable: 28 of the 75 carried `needs_figure: true` with a named `figure_file` that had never been written. **A row can be `ready` and still need a figure.**
- `bio2027-L02` 22 -> +22; `bio2027-T1C1` 9 -> +9.
- المرجع CT1 Q019-Q030 + WZ1 Q001-Q030, 42 rows, 22 crops -> +42. The predicted `question_hash` block on WZ1 Q019-Q022 did not fire: the four pairs differ in wording, so they are near-duplicates the hash cannot see. Both editions sit in the bank under their own section strings.
- `bio2027-T1C1-022` superseded the 009 file by `bank_row_id`: 22 rows, 12 of 12 crops uploaded under the unhashed row name and all 12 resolve.
- التفوق final `0fb5defd`: 87 rows, supplement fields in their own columns (16 agrees / 3 letter_differs / 1 unexplained), all 30 verified rows still verified.

**`figure_note` is a filename field.** A sentence in it is invisible to every check that joins on the name. 114 rows carry a description there rather than a name; they are crop work but need a name assigned.

**Figure audit against the bucket itself, walked recursively (1,399 objects).** A flat listing had been undercounting it.
- 1,300 rows reference a figure; **541 reference one with no object**.
- 143 are identified but uncropped (29 by filename, 114 by description); 398 name nothing at all.
- 398 by book: كتاب الامتحان 221, no `source_book` 122, ألو أستاذ 22, الراقي 22, وزارة 9, others 3.
- Invariant 3, measured on the printable filter: of 314 printable rows referencing a figure, 8 had no object. Seven were sentences in `figure_note` (row correct, note true); one was real, `refbio-2027:L2:Q043`, naming `refbio-2027_L2_Q043.png` which does not exist. Held.

## 21:05 — the short-answer shape, and `figure_note` made a filename field

**Short answers load and print.** `answer_status` takes `official`, `derived`, `published_third_party`, `held`, `missing` — `model_answer` is not a token. The pair that already existed (352 rows) is `answer_status: published_third_party` + `check_status: open_answer`, with `options: []`, `correct_index: null` and `model_answer` set. Chemistry essays 28-30 loaded in that shape: 3 rows, +3 printable, `provenance_class` publisher_printed_model_answer, `key_page` 17, printed answer text in `printed_answer`. **The printable filter keys on `model_answer`, which is exactly what a short answer has, so no loader gap exists for the other 32 essays.**

**`figure_note` is a filename field, enforced.** 114 sentences moved to a new `figure_description` column with an audit note each; 44 rows had a sentence but a resolving `figures[]` path, so `figure_note` was set to that path; zero non-filename values remain.

**Biology L02X: 49 rows upserted, 51 of 51 printable.** 22 objects uploaded for 20 named rows: Q034 and Q035 each carried a note saying the figure was uploaded while no object existed — their crops were on disk and were attached. Q043a and Q043b share one object. T1C1 Q026 re-cut replaced in place; re-cut queue is two.

**Figure rows with no `source_book`: 122, of which 121 are `moe-2023-answers-obj-model1`.** One agent owns the whole set.

**Single-`key_page` batches: 26.** Chemistry and biology ones are consistent with one grid page answering a block. The two that are not obviously grids are `moe+merged-chem` (44 rows, 23 printed pages, key_page 54) and `moe+merged-physics` (39 rows, 22 printed pages, key_page 69); each needs a page read before the field is relied on.

## 21:17 — ministry provenance mapped, essays load, multi-answer cells carried

**Ministry reload `d59b8bb7` verified against `a714f6c6` field by field:** 1,233 ids in both, none added or removed, exactly two rows touched (`p15:q29`, `p15:q31`) with exactly `note`, `merged_from` and `alternates` moved. Old note kept in `text_before_repair`. Printable ministry unchanged at 1,047.

**Ministry provenance now maps onto the bank's columns.** `key_file` from `source_key_file`, a new `source_paper_url` column, and `source_book` set where null. **Bookless figure rows 122 -> 0.** The 122 were a mapping artefact: the ministry schema has no `source_book`, and a fully sourced row looked bookless.

**`key_page` convention:** `moe+merged-physics` normalised 69 -> 68 (39 rows); the chemistry merged batch is already printed-page 54 (44 rows) and left alone. One 46-row grid per ministry paper is the normal shape, not an anomaly.

**Essays load and print.** Short-answer shape: `answer_status: published_third_party` + `check_status: open_answer`, empty options, null `correct_index`, `model_answer` set, `answer_origin` book_key. Chemistry now holds 29 short-answer rows (18 pre-existing + 11 tonight across tranches 14b, 15, 16). `key_page_note` on the repeated-badge rows survives in `key_note`.

**Multi-answer cells: `key_cell_text` added.** Text column carrying the printed ministry cell (`ALL`, `B,C`); `correct_index` stays a single integer. **The bank holds five such rows, not seven** — `p19:q23`, `p20:q23`, `p21:q23` (all) and `p20:q24`, `p21:q24` (B-C). All five keep `key_multi` true and stay outside the printable set.

**التفوق figures batch 1: 16 of 16 uploaded, 16 rows printable.** `figure_description` corrected on q17 from six shapes to four (the worklist overcounted; the page has four), q06/q18 marked as option-artwork figures, q22 marked as no-numerals, q09's arrowhead-at-edge noted as a near-miss.

**Bank 7,712 rows, 6,466 printable.**

## 21:20 — the two truncated multi-answer cells

The ministry agent's seventh and sixth multi-answer rows were in the bank, and both had been narrowed to one letter by the load:

- `p19:q24` held `key_letter` **B** with `key_multi` false and `check_status` `verified_key_defective`; the ingest carries **B-C**. It was serving a single-choice question whose printed key takes two letters.
- `p26:q31` held `key_letter` **null**, `correct_index` 0, `key_multi` null, no status; the ingest carries **A-B**. It was serving option A with no flag at all.

Both now carry the printed cell in `key_letter` and `key_cell_text` (`B,C`, `A,B`), `key_multi` true, and the before-state in `text_before_repair`.

**All seven multi-answer rows now carry `check_status: multi_answer` and a `hold_reason` naming why**: the printed cell takes more than one letter and a single-choice surface cannot take it. Held on purpose, reversible when a multi-select surface exists.

**Printable bank 6,466 -> 6,464. A count that drops by two when a defect is corrected is the count working.**

**Three instances of one shape tonight:** 122 rows counted as unsourced when every one was fully sourced (column names did not match the load's), two two-letter cells counted as one-letter rows, and figure descriptions counted as figure names. **A count of what is missing is only as good as the mapping underneath it.**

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

## 7. Every incoming `answer_status` has a mapping, and an unknown one stops the batch

`scripts/answer-status-map.py` is the single place a source vocabulary is translated. Run it against a file before loading:

    python3 scripts/answer-status-map.py --check rows.jsonl

It prints each distinct status and what it maps to, and **exits 1 naming any value it does not know**. There is no default branch: a silent default is how a row ends up stored, counted, and never printed.

The source's own word is kept verbatim in `provenance_class`, so the distinction survives the mapping.

## 8. Audit by who consumes the data, not by which route the conversation is about

Two student-facing routes read `question_bank` without the serving filter on the same night: the written-practice route (whose gate matched zero rows, so it looked quiet rather than broken) and `drawQuestions` behind the graded exam round, where 143 held rows - 116 of them figure-less - could be drawn. The graded path was never mentioned in the conversation; it was found by enumerating every file that reads the table and testing each one's filter. Do that, not the thread of the day.

`official` is reserved for a key the **ministry printed**. A key from a commercial answer volume is `published_third_party` whether or not we audited it, so `key_audited` needs `key_origin` as well as `key_status`: `--key-origin ministry` files as `official`, any other publisher files as `published_third_party`, and a file that does not say stops with `NO KEY ORIGIN ... pass --key-origin`. The test is who printed the page the letter came from, not who checked it.

## 9. DDL first, code second, never the other way

A code change that selects a new column deploys fine and then 500s the page that reads it, which looks like a bad deploy rather than a missing migration. So: apply the migration, verify the column answers a request, and only then push the code that uses it. Written down because the review screen is one select away from exactly that failure.

## 10. The figure requirement was the wrong predicate, and it hid 377 rows

Ministry practice required a figure to be present. For a written-answer mode that is nonsense: a question that needs no figure does not need one because the answer is written rather than chosen. Measured on 6,087 rows: excluding rows flagged `needs_figure` instead of requiring a figure takes the pool from 21 to **398** - 352 English (جيم), 25 physics, 18 chemistry, 3 biology. None of those 377 was blocked by anything but that predicate. It is not shipped yet because the ministry source filter lands first and makes it a no-op for that mode (every ministry row already has a figure); the 398 is the size of the unlock when the other modes exist. The same predicate is worth re-reading anywhere else that gates on `needs_figure`.

## 11. Take the count before the write, and write down what moved it

Physics `needs_figure = true` read 58 at 2:51 and 63 at 3:16, after a load that cleared six of them. The eleven extra were the quality programme flagging twelve rows at 3:09 (one already set) - a concurrent writer nobody had told the load about. The load was correct; the count was the only instrument that could show it, and only because it was taken before the write.

**So: before a bulk load, ask whether another agent is writing to `question_bank`, and record the before-count and any movement with its cause.** A count that moves with a named cause is history; a count that moves without one is a mystery the next agent re-investigates. A bulk load plus a concurrent single-row write is how a row ends up half-updated, and no md5 check catches that.

## 12. The bank has two id spaces, and a lookup in the wrong one comes back empty with total confidence

`paper_ref` holds `mN/qN` for the physics papers and `U/P/...` for English, and it is **null on the rows that were inserted by hand** - the gap fills, the placeholders, the rows that arrived from a second code path. `bank_row_id` holds the full key (`2026-physics:m9:q17`) and is populated on those same rows.

So a search for a row that exists will return nothing if it is made in the wrong space, and empty reads as an answer. m5 q15 was reported as "may not have a row" because `paper_ref = m5/q15` is null on it; the row was there all along under `bank_row_id`.

**Rule: every "there is no row for this" conclusion is checked in both spaces before it is reported**, and the report says which spaces were tried. The six genuinely row-less questions (m6 q34, m6 q45, m6 q46, m7 q45, m8 q42, m9 q45, m9 q46) were re-checked in `bank_row_id` specifically and return zero there as well.

## 13. A page limit and a missing row produce the same output

The first version of `scripts/load-figures.py` fetched 2,000 of 6,087 rows and reported every row beyond that as absent. A bulk fetch that stops at a limit and a row that does not exist look identical in the result, so **any "not found" from a bulk fetch is unproven until it is repeated as a targeted lookup** - one id, one query, which returns 0 or 1 and can never be truncated.

The same holds for a lookup that succeeds against the wrong object: `paper_ref = m4/q12` found the 2025 row, saw a figure, and would have reported "already done" while the 2026 row the crop was cut for stayed empty. A confident answer about something else is as wrong as no answer.

**Both were re-checked through the resolver that will do the loading** - nine row-less verdicts, all still absent - so the conclusion and the tool now agree by construction rather than by coincidence.

## 14. Every figure this pipeline writes carries a page and a `-recut` path

`2026-physics-figures/2026-m5-q35.png` had no `page` and no `-recut` in its path. Both are tells: the method that cuts a figure records the printed page and names the file `-recut`, so a figure without either came from the earlier 330 dpi pass, before the method. That one was a text crop of a question whose options are four printed expressions with no drawing above the table, and it was withdrawn.

**A figure without a page is suspect until a page is found for it.** The row still served, because nothing checks that a figure came from the current method - so the check is a human one, and this note is what it looks like.

## 15. `item_defect` is a hold state, not a load state

`scripts/answer-status-map.py` maps `item_defect` to `(held, "item_defect")`. `held` is outside `PRINTABLE_ANSWER_STATUSES`, so such a row is stored, keeps its printed letter and its note, and is never served. That is deliberate: a question whose printed stem leaves no settled answer is worse to serve than to withhold.

**Any count that adds `item_defect` rows to loadable is wrong**, and the correct arithmetic for a staged manifest is `loadable = staged - item_defect - other holds`. Stating it here because the difference decides a projection: 623 staged with 76 `item_defect` is 547 loadable, not 623.

## 16. A `reasoned_override` row is never loaded on the strength of the reasoning that created it

It is the highest-error-rate row class in the corpus, because it is the only class where our judgement replaces a printed authority and there is nothing above it to catch us.

`chemistry-emtehan:ch1:L3:prev:040` was loaded as `derived` with our answer أ. On independent re-derivation it did not survive: **أ and ب are both true on that stem**, so there is no defensible unique replacement. It is now `held` with `hold_reason = item_defect`, the answer is back to the printed ج, and the note records that the printed key is also wrong - the question has two right answers and the book picked a third.

**The rule: a `reasoned_override` row loads as `held` with a note naming what would settle it, and only becomes `derived` after an independent re-derivation by exhaustion.** Loading first and correcting later is how a wrong answer reaches a student; "we caught it in two minutes" is luck about who was looking, not a control.

## 17. A figure check runs on the shape of the options, not only the words of the stem

`physics-emtehan:ch1:l1:mcq:q1` was live and printable with no circuit in front of the student: «في أي من الدوائر الكهربية التالية يعبر تجاه الأسهم بشكل صحيح عن الاتجاه الاصطلاحي للتيار؟» with four options that describe arrows. **The figure was the option set itself, so no word in the stem named a figure, and every detector keyed on the stem's wording passed it.**

**The rule: an option set that describes a drawing - arrows, lines, curves, shapes, "خط أفقي ثابت", "منحنى متناقص" - is a figure row even when nothing on the row says so.** The signal is the shape of the options, not the words of the stem. A row whose options are drawings loads with `needs_figure = true` until the option image is cropped in.

This is the same fault as a colour sweep that cannot tell a banner from a chapter opener: the check was looking at the field that happened to be easy to read, not the field that carries the fact.

## 18. An answer without its evidence is indistinguishable from a guess

Four rows in `physics-emtehan-ch1-l1` carried the corrected answer and had lost the record that the printed key was wrong: no `key_letter`, no `check_status`, no `provenance_class`. **Nothing on the row could distinguish "we caught the book being wrong" from "we invented this answer".**

`key_letter`, `printed_answer`, `check_status` and `provenance_class` are not audit decoration. **They are what makes the answer a claim rather than an assertion**, and a loader that writes the answer without them destroys the evidence while keeping the result.

## 19. `official` is a claim about the answer, not about the question's ancestry

762 rows carried `official` while their `source_book` was a commercial publisher (637 ألو أستاذ, 121 كتاب الامتحان, 4 الراقي). The defence offered for some of them was that the question may have first appeared on a ministry paper. **That defence is irrelevant: the label describes where the answer came from.**

A ministry question reproduced in a publisher's book, with the publisher's key printed against it, has a publisher's answer. **So the true label is `published_third_party`, and the question's ancestry changes nothing about it.** After the relabel: 1,031 `official` rows, every one ministry-backed, and biology's real ministry count is zero - it had been described as 125 all evening.

Two rules that came with it:

**Evidence without a read is a fabrication.** 536 of the 762 had no `key_letter` recorded. The relabel left every one of them null. **Inventing a printed letter to fill the column would be the s14 fault in reverse**: s14 says a reasoned override is not evidence until re-derived; this says a printed letter is not evidence until it has been read off the page.

**A relabel touches the label and nothing else.** The 762-row write changed `answer_status` and `provenance_class`; every other column was compared before and after and none moved. A migration that quietly rewrites an answer while relabelling its source is worse than the mislabel it fixes.

## 20. Position is not identity

An index is where something sits. Identity is what it says. Three faults in one night, in three different parts of the system, each of which looked like a real finding until it was checked:

- **Options.** The maths audit read options left to right on a page that prints right to left, so every letter on the item came out reversed. The option order was the only thing wrong.
- **Badges.** A stem read from a separately-computed y coordinate belonged to the item above it. The badge was attached to a neighbouring question.
- **Rows.** Comparing two duplicate rows on `correct_index` instead of on the answer text manufactured **nine disagreements out of zero**. «10 V» sat at ج in one load and at ب in the other because the two loads ordered the options differently; both rows said 10 V.

**Every comparison, every join and every match goes on the text, the id or the printed number - never on the order.** Where an order has to be compared, compare the option *set*, not the positions.

## 21. A file is evidence of what was extracted, never evidence of what is true

The four Gem English row files (1,453 rows) were all already in the bank. Loading them would not have been a no-op - **it would have been a revert:**

- `gem-english-2027:U4:P3:adwaa:q34` - the file carries the options in a different order with `answer_index 0`; the bank had re-ordered them to the printed order and set the answer to the fourth option, with `conflict_verdict = bank_corrected`. Loading the file moves the correct answer to the wrong letter.
- `gem-english-2027:U6:P3:adwaa:q13` - the file says option ب; the bank says «All of these.» with `verdict = key_slip`, checked against the passage. Loading the file reverts a correction to the publisher's slip.

**Where a file and the bank disagree, the bank is right until the page says otherwise**, because the bank is what has since been checked, corrected and annotated, and the file is a snapshot of one export. So the default for any file that overlaps existing rows is **compare and report the differences**, not load.

The same comparison found the opposite case and it is the reason the rule is not "always trust the bank": **270 story rows carried `published_third_party` in the bank - the status of a letter-verified key - for answers that are prose from the book.** The file had them right at `derived`. They are now `derived` with `provenance_class = publisher_printed_model_answer`. **Compare both ways or you fix one side and break the other.**

## 22. Throughput is what a system delivers; rate is what a pipeline delivers

The bank absorbed **6,246 rows in fifteen hours - about 390 rows an hour** - and that number is true about the bank. It is not the speed of any book. **It is twenty-odd agents each reading their own book in parallel**, so quoting it as the rate of one pipeline turns a job of months into an afternoon.

The maths book's own measured pipeline: **7.5 rows an hour end to end on block 2, of which 61 minutes was audit and zero rows; 12 rows an hour on transcription alone.** Against 1,650 questions that is **220 hours at the current rate**, or **85-110 hours at the 15-20 an hour expected once the rules are built.** The 390 figure would have said 4.6 hours, and it would have been believed because it was measured.

**A real number, correctly measured, applied to the wrong population is the same failure as an empty-string match that looks like a result.** Before quoting a rate, name the population it was measured on and check that it is the population the question is about.

**One consequence worth keeping: where a book's answer pages are a third of its pages, read the keys first.** The total hours do not change, but the date the subject stops being empty does - the first usable rows arrive after the first key block, not after the whole book.

## 23. `key_letter` mostly carries our answer, so it cannot find a wrong key

Measured on the whole bank at 16:33: **3,894 rows carry a `key_letter`, and 3,838 of them (98.6%) are the same letter as the row's own `correct_index`.** The field that should carry the printed key carries our answer instead.

**Consequence: no query over the bank can find a wrong key from that column.** A wrong key and a right one look identical in the data, so every key verdict in the corpus rests on a derivation, and none on a comparison of stored letters. **Nobody reports an audit rate from it either** - a percentage of rows where `key_letter` agrees with `answer` is a tautology dressed as a check.

**But "everywhere" is false, and the exceptions are the whole value of the field.** 56 rows differ from their own answer, and they are the rows where a page was read: `physics-aloostaz` 22, `gem-english-2027` 17, `moe-2023-answers-obj-model1` 7, `physics-2026-12-20` 5, `physics-emtehan` 5. 20 rows carry `printed_key_conflict = true`. **Those 56 are the only rows where the column distinguishes a printed key from our answer, and they are exactly the rows tonight's conflict work produced.**

**The fix is not a backfill.** Writing the printed letter into the field now would be evidence without a read, and the sharper failure is worse than a gap: **a row whose `key_letter` was copied from its own answer reads as agreeing with a key it actually contradicts - the field does not merely fail to help, it manufactures agreement.** So `key_letter` is written only where a page was read, and a null means "not read", never "no conflict".

**So the fix is not "backfill a broken column" - it is "grow a 56-row evidence set into a real one."** That is a bounded job with a visible start: every page read that produces a printed letter adds to it, and **the count of rows where `key_letter` differs from our answer is the measure of how much of the bank has an independent key.** Track it as a number, not as a project. At 16:33 it is 56 of 3,894.

## 24. A negative result is a claim about the instrument before it is a claim about the world

From 14:50 to 16:39 today the push was recorded as blocked because `vault write-file` "returns a path and writes nothing". The file was there the whole time, 93 bytes, written at 16:31. Every `ls` that came back empty ran on the machine that does not hold the vault: **the two machines share path names and share nothing else** - same `/home/sandbox`, two different directories. The instrument was wrong, and the reading it produced was indistinguishable from a real absence.

**Consequence: an absence is evidence only after the same check has been run on both sides of a boundary.** Before reporting "the file is not there", "the column is empty", "the table has no such row", run the check once where the thing is supposed to be written and once where you are reading from, and say which machine answered. A check whose answer is "absent" across a boundary is a check to run twice.

**And the cost is not the two hours.** A false absence ends work: it makes a whole queue look blocked, so nothing moves and nobody looks for the next step. That is why the second reading matters more than the first - the first one only says what is there, the second says whether the first one could be believed.
## 25. A reference that a query can check is a reference the database should enforce

20 Dec: 649 question rows carried a `passage_id` and all 649 resolved. That was true by inspection and unprotected by anything - the next load could have written a question before its passage and served a reading box with nothing in it, and the row would look loaded, count as loaded, and break in front of a student.

**`038_question_bank_passage_fk.sql` adds the constraint**, verified by probe: a bogus `passage_id` is rejected with `23503 ... violates foreign key constraint "question_bank_passage_id_fkey"`, a real one inserts, and the probe row was deleted afterwards.

**What it changes for loaders: passages must be written before the questions that reference them.** That ordering was already the only correct one; now it is the only one that runs.

**The general rule: an invariant that someone remembers to query is an invariant that will eventually ship broken.** The query is the evidence that the data is clean today; the constraint is what keeps it clean tomorrow. Both, and the constraint second - a constraint added before the check fails on old rows with no explanation.

## The gate at the door (21:12)

`src/lib/load-gate.ts` — `checkLoadRow` — holds a row when a figure reference has no figure, when `needs_figure` is set with no figure, and when the question's script and the figure's labels disagree. It never repairs and never deletes.

**It runs before every load, not only in the quiz path.** `scripts/gate_rows.py <rows.jsonl>` runs it through tsx, writes the rows that would hold to `<file>.holds.jsonl`, and exits non-zero. `pnpm gate:rows <file>` is the same thing. Loaders call `require_clean(path)` first, so a row file that would hold stops at the door instead of landing.

Why it exists: rows referencing a figure without one went 138 -> 236 in a day while the only gate that caught it sat in the quiz path. **A gate protects the door it is hung on, and content arrives through several.** The 61 التفوق crops attached tonight are the manual repair of the same defect; the gate is what stops the next batch.

`tsx` is a devDependency for this reason: it is used only by the gate runner.

## A figure is an array, or it is not a figure (00:38, 21 Dec)

Eleven rows written tonight carried `figures` as a bare JSON object. Every one of them counted as having a figure and **none of them would have drawn one**: the paper route and the paper component both read `Array.isArray(row.figures) ? ... : []`, so an object is silently the same as nothing.

**The shape is `[{ path, page, w, h }]`.** The route collects `path` from each element, signs it for an hour against the private `question-figures` bucket, and the component draws only when the value is an array with length > 0. A row with `has_figure` true and an empty array draws a placeholder, not an image.

**Why the printable count did not catch it:** the printable predicate asks whether the row has an answer, not whether its figure is shaped the way the renderer reads. A row can be printable and figureless on the page at the same time. That is the same lesson as the flag that over-caught: **the count measures the query, the page measures the row.**

Loaders must write `jsonb_build_array(...)`, and any check on figures should assert `jsonb_typeof(figures) = 'array'` rather than `figures is not null`.

## A row can be printable, render correctly, and mark the wrong answer (02:20, 21 Dec)

`p21:q36` printed all night with `key_letter = B` while `correct_index = 1` pointed at option B and the page printed A. Every printable condition was satisfied, the figure rendered, and a student who answered correctly was marked wrong. The count could not see it: **the printable predicate asks whether a row has an answer, never whether its two answer fields agree.**

**The invariant, bank-wide: 5,365 rows carry at least two options and a letter. 44 have a `correct_index` that points at a different option than the letter names. 24 have a letter and no index at all.** The two fields are written by different code paths, so they drift.

**The gate holds both shapes**, with separate reasons, because they are different defects: a conflicting index marks the wrong answer, a null index cannot mark at all. `letterIndex()` normalises Arabic and Latin letters to one position; a letter it cannot read is left alone rather than guessed.

**And the fix is a page read, not a preference between the two fields.** On `p21:q36` the letter was wrong and the index was stale; on `biology-tafawwoq:ch01:q12` the letter is right and the answer text is a transcription slip. Reading the key grid cell decides both fields.

**The general rule: a count measures the question it asks.** Three times in one night the bank was printable and the page was wrong - figures stored as objects, paths that resolve but were never signed, and a letter and an index that disagree. Each needed a different check, and none of them was the count.

## The gate's blind spot: a labelled point (04:35, 21 Dec)

`physics-emtehan:ch2:l1:mcq:q54` reads «إذا كانت كثافة الفيض المغناطيسي عند النقطة x هي B…». It names no drawing by any word in the reference list, so the gate passes it, and a student gets a question about point x with no page to find x on. **A stem can name a figure by naming something on it.**

**I tried to close it and the attempt over-caught badly: 616 rows, and the sample was almost entirely false.** The pattern `عند` + a single Arabic letter matched the first letter of the next word - «عند تسخين» matched as `عند ت`, «عند استئصال» as `عند ا`. The Arabic script has no word boundary to lean on there, so the rule cannot tell a label from a word's first letter.

**So the extension is reverted and the blind spot is recorded instead.** A rule that holds 616 self-contained rows costs more than a row that slips through once, and the rows it would have held are mostly chemistry and biology questions about heating and extraction.

**What is left is the honest position:** the word list catches 125 of the 128 figure rows in that chapter, q54 was caught by a person reading it, and the gate does not catch a labelled point on its own. When a stronger signal exists - the row's own `figure` field, which the ingest files carry - that is the field to gate on, not a regex over prose.

## Our answer and the book's key are two different fields (05:10, 21 Dec)

`correct_index` and `model_answer` are **our** answer. `key_letter` is **the book's**. On a row whose key is defective those two disagree by design, and the row is correct precisely because it keeps them apart.

**A load file that sets the answer fields from the printed key silently converts a correct row into a wrong one**, and it does it while every count stays plausible. On the ministry `e6a54dc7` file the `answer_opt_index` column is the printed key's position, 1-based; applied as-is to `p32:q6` and `p34:q6` it moved both rows off the correct option (ج, هـ / e) and onto the book's wrong one (أ), leaving `check_status = verified_key_defective` intact and nothing else visibly changed.

The catch came from the count not moving when the hold lifted: **the printable number was the only instrument that disagreed**, and only because the two rows it should have added did not appear. Same lesson as the letter/index conflict above - a count measures the question it asks.

**Rule: on a key-defective row, never write `correct_index` or `model_answer` from the printed key.** Write them from the option the row's own answer text names, and leave `key_letter` alone unless the key itself was re-read on a page. When a ministry index is applied at all, it is `index - 1` (the column is 1-based) and it is applied only to rows where the key and our answer are the same option.

## When a note and the fields disagree, the note wins (05:45, 21 Dec)

The note is written after the read, by whoever did the reading. The fields are what a later process derived from it, and a later process can take an older ruling, or take the wrong half of a note that contains two.

**So: if a note contains two rulings, the later one governs. If a note contradicts the fields, read the note.**

Twice tonight the note was right and the data had the older ruling. `gem-english-2027:U6:P3:adwaa:q13` carried a 02:30 line that moved the index to 1 and a later line ruling that the key's word «All of these» was right and the answer moved to d; the row marked b. `moe-2023-answers-obj-model1:p19:q36` carried a revert that withdrew its key-defect accusation and returned it to verified, while `check_status` still said `verified_key_defective` and the answer text was still option 2's.

**And the corollary for accusations: a defect label is a claim about someone else's book.** A style preference dressed as an error - a hyphen where the book prints both forms - costs more than the row is worth. Withdrawn on the owner's call at 05:45, and the row prints our answer with no accusation attached.

## A page number without its document is not a page (06:00, 21 Dec)

Three page fields sit on the same row and they do not mean the same thing: `source_page` is a block-local PDF index that resets every 44 printed pages, `book_page` is the printed page, and `key_page` is a page in whichever document `key_file` names. A number read off one and used against another points at a real page in the wrong place, and nothing about it looks wrong.

**The arithmetic that proves it:** on جيم, `book_page - source_page` clusters at +132, +176, +220, +264 - exactly 44 apart, one step per unit. So 19 on a row that prints 151 is not an error, it is block-local, and it sent four rows to Unit 1 pages when the rows were in Units 3, 4 and 5.

**Bank-wide: 6,232 rows carry a `source_page`; 2,072 also carry a `book_page` and the two differ; 3,697 carry no printed page at all**, so their only page reference means nothing without the block file beside it.

**Rule: a page field travels with its file, or it is a number that points somewhere.** When a page is cited as evidence, name the document it belongs to, and prefer `book_page` when a person will open the book.

## A tight box is not a complete figure (06:20, 21 Dec)

Ink measurement finds the extent of the drawing. It cannot know what the question needs. **Completeness is defined by the question, and only opening the crop shows the missing terminal.**

The case: four crops on one page, all measured correctly by ink and all four wrong for the question - one clipped circuit, one missing the X terminal the question asks about, one cutting the third of three graphs, one cutting a table's right column. Every one would have passed an ink test and failed a student.

**So a crop is verified by looking at it against the question's own words, not by its bounding box.** The bbox says where the ink is; the stem says what has to be inside the box.

## A book's page citations may have no single convention (06:30, 21 Dec)

The ministry maths answer book cites its key pages three different ways inside one document: p17 and p24 cite the PDF page, p32 cites the PDF page while its own note claims the printed one, and p21 cites the printed page. **So the rule is not "this book's citations are PDF pages" - the rule is that this book's citations are unverified by convention and were settled paper by paper, with those three behaviours named.**

**And the divider is not the grid.** PDF 78 prints 77 and is a section divider; PDF 79 prints 78 and carries the grid. A citation to 78 was right all along and only its note was silent about which numbering it meant.

**Of the 15 cited pages, one carries a grid read cell by cell; the other 14 carry a grid, but on 11 of them the check was the caption and item-count table rather than the cells - record that as a limitation, not a verification.**

## A read basis must name the zoom and the crop, not just the page (06:35, 21 Dec)

The same answer-grid cell read as ج at 6x and as ب at 13x, on the same native file. Letters that differ by a dot are not readable from a strip that averages several cells: the eye pattern-matches the row instead of the glyph.

**So a read basis has to name the zoom and the crop size beside the page, and anything below about 12x on a 1260 px page is not a read.** On the emtehan ch2 l1 grid, 9 cells re-read at native single cell disagreed with 7 of the stored letters - the signature of a column-order read, not of scattered slips.

**Consequence for a load: rows whose letters came from a downscaled render are held, not corrected.** Correcting them one by one against the same instrument is what produces a second wrong answer with a better note. The grid is re-read whole and written once.

## A row id is an assertion about content; a number is an assertion about position (06:40, 21 Dec)

Three times in one night, in three different fields, a plausible number pointed at the wrong thing and no count caught it:

- **p19:q37** - a scrambled option list made a correct key read as a defective one.
- **The جيم citation** - a block-local `source_page` sent four rows to Unit 1 pages when the rows were in Units 3, 4 and 5.
- **The K crop batch** - five correct crops, each filed under the next item's number: the 1 A / 4 A figure that prints beside ٧١ was filed as printed 72.

**When the two disagree, it is almost always the number.** The row id names the question and was derived from the page by whoever read it; the number is a coordinate someone typed beside it.

**So: attach a crop by the row it belongs to, verify the attachment by the crop's content against the row's stem, and treat a printed number that disagrees as a field to correct and record - never as a reason to move the crop.**

## A count that matches is not a set that matches (06:45, 21 Dec)

Page 11 of the emtehan book prints seven numerals - 11 to 17 - and the bank holds seven rows on that page: q11p1, q11p2, q12, q13, q14, q16, q17. **Item 11 is split into two rows and printed 15 has no row at all.** Seven numerals, seven rows, one question missing, and the page reads as complete to anyone comparing counts.

**Two numbers agreeing is not evidence that they describe the same thing.** It is evidence that they are equal, for whatever reason they happen to be equal - and tonight that reason was a split row standing in for a missing one.

## A detector's silence is not a page's silence (06:50, 21 Dec)

A red-tuned numeral detector reported "no numerals" on pages printed in blue, and that negative was read as "this page cannot be checked". Both readings were wrong in the same direction: the page had numerals, and the check was possible all along.

**An instrument that finds nothing has reported on itself, not on the document.** When a negative decides whether a check can run, the next question is what the instrument was looking for, and the answer has to come from the page rather than from the tool.

## A delivered row is not a landed row (23:00, 20 Dec)

The bank's uniqueness is on `question_hash`, and every loader in the repo computed that hash from the question stem alone. A book that repeats a stem - "أي العبارات الآتية صحيحة؟" is a formula in an Arabic exam book, not an unusual sentence - therefore loses a row: the second question with that stem is rejected by the unique index, the loader moves on, and the load report says what it delivered rather than what landed.

Measured tonight: المرجع أحياء lesson 2 delivered 109 rows and the bank held 108. The missing row was `refbio-2027:L2:Q071`, page 37, whose stem is identical to Q058 on page 35 and whose question is a different question. Nothing flagged it; it was found by counting rows on both sides.

**What the hash is used for matters before the fix is chosen.** `question_hash` is not a private loader key: the app upserts on it (`onConflict: "question_hash"` in `src/lib/question-bank.ts` and `src/app/api/teacher/bank/questions/route.ts`), the quiz routes read and write it, and `student_mistakes.question_hash` joins a student's mistakes to a question through it. So the fix is not "drop the unique index" - a dropped index breaks every `onConflict` upsert at runtime - and it is not a silent rewrite of the column either, because a new hash orphans every mistake row that joins on the old one. **Change the formula in one place, use it everywhere, and backfill both columns together, or do not change it yet.**

**Interim rule, in force now:** a loader that has a row whose stem is not unique computes the hash over the stem **and the options**, and says so in the row's note so the next reader does not think the uniqueness is still stem-only. `refbio-2027:L2:Q071` is loaded that way and its note names the collision.

**The assertion is worth more than the fix.** `scripts/load-assert.py --file <load.jsonl>` compares delivered ids against `question_bank` and exits non-zero with the missing ids. Run it after every load, before any count is reported. Tonight's silent loss would have failed it in one line.

## Two files, one name (23:00, 20 Dec)

`q023_fig.png` was delivered twice: a first cut that carried two lines of the stem at the top, and a re-cut without them. The map joins a row to a file **by name**, so uploading the second over the first is the only way to point a row at the re-cut - and until that upload happens the row resolves to the wrong picture or to nothing.

**A name is a join key, not an identity.** When a file is re-cut, say so, keep both, and upload the re-cut under the map's name; when a row does not resolve, check whether the object exists before concluding the row is wrong. `refbio-2027:L2:Q023` stayed held for exactly this reason until the correct cut arrived, and printed nothing in the meantime, which is the right behaviour: nothing prints half a question.

## Two structural jobs, named and not done (23:00, 20 Dec)

Both were considered tonight and deliberately left alone. They are written down as jobs so that whoever does them does not rediscover the analysis, and so that not doing them stays a choice.

### Job 1 - make the hash identify a question, not a stem

`question_hash` is `sha256(stem)`. The failure and the reason it cannot be fixed in passing are in the section above. The work, in order:

1. One shared helper (the natural home is `src/lib/question-bank.ts`, which already computes the hash) that hashes **stem + the option texts in printed order**, with the stem-only form kept for the teacher's free-text questions that carry no options.
2. Replace every call site with it. There are three: `src/lib/question-bank.ts` (`upsert(..., { onConflict: "question_hash" })`), `src/app/api/teacher/bank/questions/route.ts` (same upsert), and `src/app/api/student/quiz/[id]/route.ts` plus `src/app/api/student/exam-round/[id]/route.ts`, which compute and look up the same hash for practice questions.
3. One transaction that rewrites `question_bank.question_hash` and `student_mistakes.question_hash` together, so no saved mistake is left pointing at a hash that no longer exists. Run `scripts/load-assert.py` before and after, and record the row counts on both sides.

**It needs a written go-ahead from him before it runs**, because it changes what a student's saved mistake history points at. Until then the interim rule above stands: a loader whose row has a non-unique stem hashes stem + options and says so in the row's note.

### Job 2 - a status that separates a model's answer from a derived one

A model-derived answer (`answer_origin = model_draft`, `answer_status = derived` until four runs agree) currently prints under the same label as an answer we derived from a printed key: `ReviewCard.tsx` shows «نموذج الإجابة» only for `official` and «الإجابة المرجّحة» for everything else. The distinction exists in the data and not on screen.

Adding a status value means touching every place that enumerates printable statuses. **Measured tonight, it is ten places, not eight:**

- `src/lib/student-track.ts:11` - `PRINTABLE_ANSWER_STATUSES`, the shared list the student surfaces import
- `src/lib/student-track.ts:17` (same file, the comment that states the rule the counter must follow)
- `src/lib/question-bank-paper.ts:169` - the three-way check inside `isPrintable`
- `src/lib/answer-provenance.ts:13` - the `AnswerStatus` type
- `src/lib/answer-provenance.ts:68` - the tone mapping that decides the label's colour
- `src/app/api/teacher/bank/browse/route.ts:48`
- `src/app/api/teacher/bank/lessons/route.ts:41`
- `src/app/api/teacher/bank/paper/route.ts:174`
- `src/app/api/teacher/bank/paper/route.ts:311`
- `src/app/api/teacher/bank/paper/route.ts:424`

The failure mode of missing one is rows disappearing from a surface, which is worse than two kinds of answer sharing a label. So the change needs a test that asserts every one of the ten accepts the new value before the value is written to any row.

## Every load file declares its index base (23:05, 20 Dec)

Two files arrived tonight with two index bases, both plausible and both silent: the chemistry tranche 22 file is **0-based** (`answer_index: 3` with label د, the fourth option) and the ministry file is **1-based** (`answer_opt_index: 2` with key B). Read either one as the other and every answer lands one option short - the row still has an answer, still prints, and is wrong.

The chemistry file was read as 1-based on the first pass and all three rows were written one option short. The label caught it: د must be the fourth option, and py:12's Kc recomputes to 49.56, which is the file's ب. A label check is a good confirmation and a poor sole defence, because it only works when the file carries labels beside its indexes.

**Requirement:** every load file declares `"index_base": 0` or `1`, on each row or at the file level, and a loader that finds no base **refuses the file**. `scripts/load-assert.py` enforces it: no base exits 4, a base that makes a label disagree with its index exits 5 and prints the rows, and a file that mixes bases exits 4.

**What the check found on the first run, beyond the file I was loading:** the 1236-row ministry file, at its own 1-based base, has exactly one row where the letter and the index disagree - `moe-2023-answers-obj-model1:p35:q25`, key letter ج with `answer_opt_index` 4. One of the two is wrong and the row is currently in the bank on its letter. It is the only such row in 1236, which is what a check looks like when the file is otherwise sound.

## The figure safety net speaks two languages (23:10, 20 Dec)

`isPrintable` blocks a row that names a figure with no figure attached, using `FIGURE_WORDS`. That list is Arabic and English only. A French row that opens «Dans la figure ci-contre» would pass the net if nothing else stopped it - and French, German, Italian, Spanish and Chinese papers are in the bank.

**Measured, not assumed:** 35 rows in the bank name a figure in a non-Arabic/English word. Every genuine one of them carries `needs_figure: true`, so the flag blocks it and **nothing leaks today** - the net is the second line of defence here, not the first. The three that would look like leaks on a word match alone are false matches: `configuration` contains `figur`, and an English row uses "figuratively".

So the gap is real but latent: it bites the first book whose ingest does not set the flag. Two things to do when it does: add `figure ci-contre`, `la figure`, `le schéma`, `Abbildung`, `Schaubild`, `figura`, `gráfico`, `图中/如下图` to `FIGURE_WORDS`, and match on word boundaries rather than substrings, because `configuration` is why a substring test reports leaks that are not there.

## A load's result is its affected count, not its exit status (23:40, 20 Dec)

Eight chemistry rows arrived as corrected full rows with new ids, and the insert ran `on conflict do nothing` against a table whose `question_hash` is unique. The corrected rows carried byte-identical stems to the rows they replaced - the correction changed the question number, not a character of text - so every one of the eight hit the unique index and was silently skipped. The statement returned no error, the load reported success, and the bank did not move by a single row.

That is worse than a failed load, because a failure is visible and this is not: the next person builds on a bank they believe is eight rows larger.

**Requirement:** a load's result is the rows the statement actually affected, and a load whose affected count differs from the rows it delivered is a failure that names the rows. `scripts/load-assert.py --affected <file>` takes the ids a `RETURNING` clause produced and exits 6 on any mismatch, printing both directions - delivered but not affected, and affected but never delivered. A count alone is not enough: a count tells you the size of the hole, the ids tell you where it is.

**What to do with a renumber, since the index is correct and stays:** a row whose question number is wrong is the same question under a new identity, so the id is renamed in place (`bank_row_id` moves, `audit_note` records the id it came from) rather than a replacement row being inserted beside it. Literal pairs would need the unique index gone, and a bank that can hold the same question twice under two numbers is a worse bank than one that renames.

## A part is {n, stem, answer, options} at render time (23:43, 20 Dec)

`src/components/dashboard/BankPaper.tsx` prints a multi-part row as the stem followed by an ordered list, one entry per part, using exactly three keys off each part - `n`, `stem` and (on the answer sheet) `answer` - plus the part's own `options` when it has them. A load file that writes `part_index` and `answer_text` produces parts the renderer cannot read: the stems print, every answer prints as «لا توجد إجابة محفوظة», and nothing errors.

I described this as a limitation of the product before reading the renderer. It was not: the renderer was already right and the load was wrong. Same shape as a count that answers the question it asked.

**Contract:** when a load writes `parts`, it writes `{n, stem, answer, options}` - `n` from the part's printed number, `stem` as the page prints it, `answer` from whatever field holds the part's answer, and `options` as the part's own option list where the part has one. An essay part legitimately has no options; a multiple-choice part that lands without them is a sub-question a student cannot attempt, which is as visible as the missing answer and is a different defect.

**Measured on the physics ch2 l1 series:** 13 rows carry more than one part, all 13 normalized cleanly, all 13 had four options per part and an answer per part. 12 lifted; q13 stays held because the row carries four parts against two printed. Four other multi-part rows bank-wide (2 maths, 2 chemistry) sit in three older part shapes - `ask`/`basis`, `ask`/`options`, and bare strings - and none of them match the renderer, so they stay held until they are re-shaped.

## Part options are stored and never printed (23:45, 20 Dec)

The same renderer reads three keys off a part and no more: `n` and `stem` on the paper, `answer` on the answer sheet. There is no `part.options` render site in `BankPaper.tsx` - `rg 'part\.options'` returns nothing - so a multiple-choice part prints its stem with no options under it, and the row's single option list sits below all the parts as if it belonged to the last one.

I lifted twelve multi-part rows on the strength of the {n, stem, answer, options} contract and re-held them ten minutes later for this reason. The contract was right about the data and wrong about the paper.

**Rule until the renderer prints part options:** a multi-part row whose parts carry option sets does not print. Essay parts, which have no options, print correctly - every part stem on the paper and every part answer on the answer sheet.

**Two ways out, both product decisions:** render `part.options` under each part, or split a multi-part multiple-choice item into one row per part at load time (which needs the item's shared preamble on each row, and the id scheme already supports it: `q5p1`).

## A printing is part of a row's identity (00:45, 21 Dec)

The ministry source exists in more than one printing, and the same item number
on the same printed page can be two distinct rows. First pair through: `p24:q7`
and `p25:q7` are the same item, the same page and the same drawing, and differ
only in the weight label - `w` in the English printing, `P` in the French one.
Each stem names its own label, so the figures are not interchangeable and the
rows are not duplicates.

So nothing may collapse rows on (paper, printed page, item), or on the item
number alone, or on the pair. A collapse drops one printing and leaves its
questions pointing at a figure carrying the other printing's label - a row that
loads, counts, prints and is wrong in a way no count can see.

The mapping csv carries the pairing in each row's notes, so the test is the row,
not the number.

**Where this could already bite:** `scripts/match-staged.py` dedupes staged rows
on `bank_row_id` when the file carries one (correct, and the comment there says
why), but falls back to `key_of(stem, options)` when it does not - and it
matches staged rows to bank rows by the same key with a default `--max-dist 3`
on the stem. A pair differing by one label token is within that distance, so a
file without ids, or a bank match, can call the French item the English one and
skip it. The guard is to run that matcher with `--max-dist 0` on ministry
printings, and to require `bank_row_id` on every row of a ministry load file.

## When a default can lose a row, the operator asks for it (00:46, 21 Dec)

`scripts/match-staged.py` matched staged rows to the bank on stem distance with a
default of 3. On a ministry printing that default can read the French item as the
English one and skip it - a row lost with no error, no count and no hole to see.
The distance is not wrong; it exists because OCR'd stems do vary. What was wrong
is that its most dangerous setting was also its silent one.

**The change, scoped:** a ministry load file is refused unless every row carries a
`bank_row_id`, and the refusal names how many do not. When every row does carry
one, distance is never consulted, so the default becomes 0 - a no-op that makes
the intent explicit. Files without ids keep the old default, because for them the
fuzzy match is the point.

**Why not 0 everywhere:** a global 0 turns a silent skip into a silent duplicate
insert. Same damage, opposite direction, and harder to see because the bank only
grows.

**The rule:** when a default can lose a row, the default is wrong and the
operator should have to ask for it. Same shape as the count that did not move and
the regex that measured its own alphabet: a safe-looking default is a decision
nobody made.

## A write that displaces something records the displacement in the same statement (01:06, 21 Dec)

A bind that replaces a row's figure leaves the old object in the bucket with
nothing pointing at it. Written as two steps - bind now, note later - the second
step is the one that gets skipped, and the record then looks complete while the
row's history has a hole in it.

**Rule:** the displacement is recorded in the same statement as the bind, and the
statement names the path it displaced. A bind that would orphan an object either
records the object or refuses. Nothing is deleted here: an orphan is left in the
bucket and explained, so a later reader can tell a re-cut from a lost figure.

**Measured on the figure bucket, 01:05:** 1,996 objects, 1,023 referenced by
`question_bank.figures`, 973 referenced by nothing. `exam_rounds` is empty and
`quiz_sessions` holds no path, so the bank is the only consumer of a figure path
today. Of the 17 unreferenced objects under `moe-2023/`, 16 are explained by a
re-bind that recorded its displacement and one is not: `moe-2023/p20-q11.png`,
whose row `p20:q11` carries no figure at all - either it lost one silently or the
bind never landed. That is the shape to look for in the other 956.

## A defect is per item, not per row (01:09, 21 Dec)

The ministry set carries the same question two or three times, once per language
printing, and the printings do not share an option order. So a key correction
applied to one row leaves its twins serving a different answer to the same
question, and the bank then holds two rows that disagree with nothing in either
record to show which one is right.

**Rule:** a key correction is resolved across every printing of that item or not
at all, and each row records which other printings share the change. When the
twins cannot be identified with confidence, the row is held rather than corrected
alone.

**Already measured:** `p19:q13` and `p20:q13` are one item in Arabic and English
with the four options in different orders, and on the Arabic row the stored letter
and the stored index disagree - letter ج is index 2 in its own list while the row
stores index 1. `p19:q14` has the same split. Neither is being repaired from the
stored data: the letter is what the book printed and the index is only our
inference, so a fix that moves a letter to match an index replaces the source with
a guess. The page is read first.

The corollary for holds: a hold reason names the faults separately, because they
are separable. The three `q13` rows hold for two distinct things - the stem and
the figure contradict each other identically in both editions, and the printed key
corresponds to a resistance that appears in neither - and a single word "defect"
would let a later pass clear one of them and think it had cleared both.

## When a row disagrees with its printed key, check the option array against the page before doubting the key (01:22, 21 Dec)

Three rows in one night had the letter right and the array or the index wrong, and
in each case the letter was the field that led back to the page.

- `p19:q13` / `p20:q13`: the Arabic option array had positions 2 and 3 swapped
  against the page, which made the letter and the index look irreconcilable and
  produced a claim that the ministry had printed a wrong key. The key was right.
- Three chemistry rows stored a one-based index in a zero-based field, so the row
  marked the wrong option correct while every field looked complete. The letters
  were right.
- `p19:q14`: the index and the array both matched the page and only the answer
  text had drifted, holding "3" for the option the letter points at, which is "2".

**Rule:** a disagreement between a row and its printed key is evidence about our
fields, not about the book, until the option array has been read against the
question page. The letter is what the book printed; the array and the index are
ours.

## Two notes for daylight, not for 1:35 am (01:35, 21 Dec)

**`answer_status` is badly named rather than wrong.** `official` means the source
printed an answer, which is true of a commercial answer book - it is official in
the sense of not derived, not in the sense of ministry. 182 rows are `official`
with a commercial source («ألو أستاذ») and they are labelled correctly, because
the badge now reads provenance (status plus source) instead of status alone. A
rename would touch every consumer for a naming complaint; it waits for a daylight
decision with a migration plan.

**`student_mistakes` has no `source_book` and no `check_status`.** So the spaced
review card cannot tell a ministry key from a book key and understates: a ministry
answer reads «إجابة منشورة» there. That is the safe direction and it is written
into the component as a comment. Adding the two columns is a schema change and
belongs to a daylight decision, not to a night patch.

## A scan states its denominator (01:40, 21 Dec)

The letter-versus-index pass ran on rows that carry both a `key_letter` and a
`correct_index`, and it never said so. It reported 7,483 rows as though that were
the bank, which holds 7,999. A check that silently restricts its own population is
how a partial answer comes to read as a complete one - the same shape as the count
that did not move.

**Rule:** every scan states the population it ran on and the population it did not,
in the report as well as in the code. "7,483 of 7,999 rows carry both fields; the
other 516 cannot be checked this way" is a finding. "7,483 rows" alone is not.

**Measured because of this:** 1,837 rows carry a `correct_index` and no
`key_letter` - the rows the letter pass could never see. 1,533 of them are in
service. Of those, 490 carry a witness that came from the book (a printed answer
text, a key cell, a verdict, a cross-confirmation), 1,043 carry only our own
bookkeeping (a check status, a provenance class, an audit note), and 216 carry
nothing beyond the index itself. Those 216 are the questions where the only thing
standing behind the answer is the field most likely to have drifted, and the next
verification pass starts there rather than with the rows that already have a letter.

## A figure row is written last, and only over an object that exists

**Measured 21 December 02:58 on the live table:** 1,021 rows carry a figure,
across 1,024 distinct paths. 992 of those paths exist as objects in the
`question-figures` bucket and 1,013 rows point at one of them. The other 32 rows
pointed at `raqi-final/2021-1/qNN_pNN.png`, objects that were never uploaded.

**Cause:** at 00:40 the rows were written with figure paths and the crops were
never uploaded. The load looked complete because every field was filled and the
figure description read correctly. Nothing in the load compared the path to the
bucket.

**Rule:** a figure row is written last. Path first, then the object uploaded and
read back, then the row. A row that carries a path with no object behind it is a
student looking at a missing picture, which is worse than a row that does not
print at all. When it happens, hold the rows in one statement (`row_state =
'held'` with the reason), re-cut, upload, verify each object, then release.

**The check that would have caught it at 00:40:** every path in
`question_bank.figures` must resolve to an object in the bucket. `scripts/bench/figure-objects-check.py`
runs it and prints the rows with no object, broken down by paper. It costs no
model calls and it can fail, which is the only kind of check worth adding.

## ترتيب القراءة العربية لا يُحكم بالعين

الترتيب العربي في صورة أو لقطة شاشة لا يُقرأ بالعين على المقاسات دي: اتقال
«معكوس» ثلاث مرات في ليلة واحدة على حاجة سليمة. أي حكم على الترتيب يجي من
إحداثيات مستخرجة (`pdftotext -bbox`) أو من طبقة النص، ولقطة الشاشة مش دليل
على ترتيب — هي دليل على إن الحاجة ظاهرة، مش على إنها في المكان الصح.

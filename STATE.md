## A missing verdict is not a verdict (21 Dec, 18:10)

**The exam checker could be down and the paper still printed.** When the independent checker failed (503, 429, timeout, unreadable reply) the question kept `check_status: conceptual`, and the print view filters only `needs_review` - so a busy day printed questions nobody had checked. The same defect ran the other way yesterday, where a 503 dropped questions that had already passed.

**Three states now, not two.** `verified` prints. `disagree` is held. A new `no_verdict` - the checker never answered - is held too, with the note "الفحص المستقل ما اشتغلش دلوقتي، فالسؤال مش متطبع". A policy verdict still prints: a صح/خطأ question the checker declines to judge stays `conceptual` on purpose, because that is its answer, not its silence. `scripts/bench/no-verdict-cases.ts` proves it: with the checker stubbed to 503, two conceptual questions come back `needs_review`, `filtered: 2`, `conceptual: 0`.

**The count now exists, from the moment the migration is applied.** `exam_check_log` (`db/migrations/2026-12-21-exam-check-log.sql`) takes one row per generated question - model, label, question number, verdict, note. The insert is best-effort: if the table is not there yet the generation still returns, so nothing breaks before the migration runs. Until it is applied, no count exists - `conceptual` was never stored anywhere before.

**Two things in today's work are proven at the wrong level, recorded so nobody quotes them as verified:**
- The truncated-response repair was exercised on a synthetic slice (72% of a valid payload, cut at a friendly boundary), **not** on a real model reply cut inside a string or a key.
- The upload type sniffer was checked against real JPEG, PNG and PDF bytes, but **PNG and WebP never went through the model**, and the HEIC refusal was checked with a synthetic header, not an iPhone photo.

## The arithmetic gate drops a labelled line, and that is why two questions were held (21 Dec, 18:25)

**The parser reads `-50 - (-30)` correctly.** The earlier note that blamed the parenthesised negative was wrong; measured offline with `checkQuestion` on the exact text from input 01.

**Two real causes, both in `src/lib/exam-check.ts`:**
1. A solution line written the way Arabic textbooks write it - «المسافة المقطوعة = 50 + 30» - has Arabic prose on the left. The left side does not tokenize, the whole pair is skipped, and a result with no variable (`80`) is never recorded as a value the steps reached. `values` stays empty, the gate returns `conceptual` with "الفحص الحسابي مقدرش يقرأ أرقام السؤال", and the question goes to the independent verifier. Measured: the same question with the label stripped is computed immediately.
2. Strip the label and the question still does not pass: the answer says «20 مترًا في اتجاه الغرب» while the steps reach `-20`, so the gate reports a contradiction. Fixing the reading alone would move the question from "held because the model was silent" to "held for an arithmetic contradiction" - still not printed.

**Decided by the owner and implemented in `fix/direction-words` (`5a5d762`).** The direction word becomes a sign (شمال/يمين/فوق/شرق positive, جنوب/غرب/يسار/تحت negative) and the magnitude is accepted only when that sign matches what the steps reached. A direction word whose sign disagrees is held as a contradiction; a number with no direction word nearby still needs an exact match, so a flipped sign is never waved through. Two fixes, not one: a line whose left side is prose now records its constant result, and the sign is read from the word.

**Measured on the 45 questions saved from the six photo runs:** 9 go from "handed to the model" to computed by the gate, 0 change to held, 0 previously verified question changes. Of the 9, three are input 01's displacement questions - the ones held when the model went silent; the other six already agreed in sign and moved because of the constant fix. End to end offline on the input-01 payload: 3 of 3 printable, the independent verifier is not called at all. `scripts/bench/direction-cases.ts` covers the seven direction cases, four of which must not pass; `direction-end-to-end.ts` covers the whole path. `rounding-cases`, `no-verdict-cases`, `tsc` and `next build` all pass.

**Every question that prints this way carries a trail (`640b5cc`).** `verification_note` says which route it took - «اتطبع بقاعدة كلمة الاتجاه (20) · سطر عربي في خطوات الحل · مفيش فاحص مستقل» - stored on the question (not shown to the teacher) and written into `exam_check_log.note`. A complaint about a printed question points at its route instead of being guessed at.

**What a reader of this should know:** `ok` from the gate means the numbers agree, and such a question prints without the independent verifier looking at it. That is the gate's existing design, but nine more questions now take that path, so a question with consistent arithmetic and a wrong stem can print. All of it is offline - no real-model run after the change, because the free-tier quota is spent until about 10:05 on 22 Dec. The remaining 36 questions behave exactly as before.

## Phone-photo input: six real photos, five defects, and what is still open (21 Dec, 15:50)

**Every question generator was run on phone photos of real book pages, not clean PDF renders.** Six inputs built from the Ministry of Education physics book (Secondary 1, 200 dpi render, then perspective tilt, cast shadow, uneven light, sensor grain, blur, downscale and JPEG 40-62): a content page, an exercise page, a hard-condition page, the same page with blue handwriting across the print, a ministry paper typeset in Amiri, and a 900px q30 worst case. Inputs and per-run JSON are under `/downloads/testcorpus/`.

**Reading a photo works everywhere, including the cases that were expected to break it.** `readMaterialPdf` returned `readable=true` on all six (777-1332 characters), the handwriting page included. The exam generator extracted all 9 questions of the Amiri paper, in all three models, and the handwriting did not bleed into the generated questions.

**Five defects were found and fixed:** the student path refused every photo (`415`, the magic-byte check demanded `%PDF-`) - now PDF, JPEG, PNG and WebP are sniffed, an image counts as one page, and HEIC is refused with a message that says what to change; one malformed question discarded all three exam models - now the envelope is checked once and each question on its own, a bad one is kept `needs_review` with the field named, and a truncated response is repaired to the last complete item; one failed answer-check call lost the whole quiz - the solver now runs in batches of 8 and a failed batch costs its batch; the arithmetic gate refused textbook rounding (`tan 53 = 1.33` against `8/6`) and had no square root at all, which held **every** resultant-force question - both fixed, and input 03's three questions went from 0 of 3 printable to 3 of 3 verified. Commits `6796c76`, `0e3eb0c`, `e19038c`, `06c5549`, `61b95f3`, `3e4e9d3`, `7cf003f`, `8dc882a`.

**`maxDuration` was the route lowering its own ceiling.** The project is Hobby with Fluid compute on and `functionDefaultTimeout` 300, so `maxDuration = 120` on `/api/ai/generate-exam` was ours, not Vercel's: a 9-question paper measures 105s end to end (generation ~100s, answer-check ~5s) and anything longer returned a 504. Raised to 300 in `8dc882a`.

**Still open, after launch:**
- `student/quiz/generate` and `student/material/upload` sit at 60s (20-40s of work). Not broken, not free to change before launch.
- Generation is synchronous: the teacher waits ~100s on a 9-question paper. The real fix is background processing with a "جاري التحضير" state, not a longer ceiling.
- The teacher generator is switched off (503) by decision, so none of the above is visible to a user yet.

**The ministry-practice figure fix was walked on a local build, not on the live site** - see `docs/ministry-practice-figure-walk.md`. The drawing renders under the stem with a session the app itself issued, the fixture was deleted and the empty state re-verified. **The walk does not cover option rendering** (the fixture's options were placeholders), the live site, or the answer/reveal path.

**A row can pass the gate and print the wrong drawing.** The gate reads a flag; whether the drawing belongs to the question is not something any check answers yet - it is a known limit of the protection, not a bug in it. **Measured 20 Dec on all 45 crops of the 2025 m3/m4 set: 6 wrong, 13.3%** (q5, q9, q17, q26, q34, q38). **Four of the six are a crop box too tight for the numbers or parts the question turns on** (q17 loses the y-axis value, q34 both voltmeters, q38 the lamp itself, q9 the option labels); two are a crop of the neighbouring question on the same page (q5, q26). All six are detached and their rows held; the files still exist in the bucket and in the map. Details in `docs/2025-crop-audit.md`.

**Existence is checked against the object, not the flag** - see `docs/figure-existence-check.md`: 27 rows name a path that is not in the bucket (all `held`), and 80 rows carry `has_figure` true with no figure object at all (one was servable; corrected).

## The 2025 m3/m4 figure set is attached: 45 crops, 20 rows are text-only (20 Dec, 17:29)

**45 crops uploaded to `question-figures/2025-physics-figures/` and attached** to their rows by `bank_row_id`, every one md5-checked against the map before upload, `has_figure = true`, `needs_figure = false`, and the `figure_missing` holds cleared. **20 rows recorded `not_needed`** - no drawing anywhere on their page, each page read as a render before the decision - had `needs_figure` set false and their holds cleared. **65 rows covered, 0 errors, 0 rows missing from the bank.**

**Pages were taken from the map's `printed_page`, not the list's `source_page`.** The list's page numbers point into the 307-page compilation; the extracted papers start at compilation 87 and 130 with measured offsets m3 −86 and m4 −129. **A page number is only meaningful with the document it indexes.**

**`needs_figure` is now known to be wrong in both directions in one corpus:** 14 set where 131 stems named a figure, and 20 set on rows with no drawing at all. **A hand-set flag is a guess in whichever direction the last person looked** - which is why the gate reads the flag and the flag is now derived.

**Servable rows anywhere in the bank that need a figure and have none: 0.** Bank 6,529 rows, `needs_figure` true on 592.

**m4's rows are not contiguous and a page can carry the figure of the question above the row being cut** (m4 page 11 has a circuit for printed q20 while the batch row there is q21). Every crop in this set was verified against its page render; do not re-crop from a page without that check.

## Deploys are capped: 100 API deployments per account per day (20 Dec, 17:24)

**The limit, read from Vercel's own refusal:** `402 payment_required, api-deployments-free-per-day, limit {total 100, remaining 0, reset 1797866616927}` - reset **2026-12-21T15:23:36Z, 17:23 EET tomorrow**. Until then nothing can be deployed; the live site stays on `04d0c69`.

**My "the cap is not supported" was wrong, and the way it was wrong matters:** I counted **66 deployments created today for this project** and compared it with 100. **The cap is account-wide and counts API deployments; the query was per-project.** The scope of the query was narrower than the scope of the claim - the same fault as the 1,000-row page cap and the 331 batch label.

**Two rules from it:**

1. **Batch the deploys.** Push freely, deploy once. A hundred a day sounds ample until eight commits go up in ninety minutes. The queue does not need a deployment to be reviewable; it needs one to be live.
2. **"No deployment and no error" is not evidence the pipeline works.** No deployment was created for `ea1d948`, `bdda08c`, `5d6e82b` or `7bdd63b`, and no ERROR either. **From this side a spent cap and a broken webhook look identical.** So the daily check is not "did a deployment appear" but **"is the deployed commit the one I pushed"** - because tomorrow's first deployment will be the reset, not the push.

**Consequence tonight: the printable gate is not live and cannot be until tomorrow evening.** Nothing student-visible is queued behind it - everything after `04d0c69` is the gate and bookkeeping - and the protection is the holds.

## The five Emtehan stem crops arrived and the rows are printable (20 Dec, 17:21)

**q8, q45, q34p1, q34p2, q34p3 returned from `stem_figure_missing` to `published_third_party`**, each carrying two crops (option set and stem) uploaded to `question-figures/emtehan-figures/` with sha256 and dimensions. **Five rows moving, not a general refresh.**

**q34's stem crop is the one worth recording:** the voltmeter sits on a branch below the resistor, so a frame cut to the resistor loses it entirely - the first frame had no V in it. **The part of a figure that carries the answer is often the part at the edge.**

**q62 gets no stem crop and should not** - its four conductors are its options. **q59, q60, q62 still have no row in the bank**; their letters and row_state are settled, so three rows is all that stands between the Emtehan set and complete.

**Emtehan figure set: 11 printable rows, 3 with no row.**

## A builder's `loadable` is a statement about the row; the gate is a statement about the render (20 Dec, 17:21)

**`loadable` says the row's content is sound: the letters match, the options parse, the stem is complete. It does not say a student can see it.** The gap between those two sentences produced every serving defect tonight - the 28 physics rows, the 113 across biology and chemistry, the 96 biology rows whose flag missed, and q52.

**q52 is the worked example.** The chemistry agent called it loadable and was right about the row. Its stem asks for a graph («ما الشكل البياني الذي يُعبّر عن كل كتل الرواسب...») and no crop is attached, so it is held. **Both statements are true; neither is allowed to speak for the other.**

**And a number measured before a change keeps being quoted after it.** Four places tonight: the 39 for the 2025 crop set (65 when measured), the 331 read as the Emtehan population (623), the 65 explanation scope (376, then 394), and the 1,000-row physics table (1,602). **Recount against the live table before scoping a pass, not after.**

## Emtehan crops: 11 attached, 5 held again for the stem drawing; q53 corrected (20 Dec, 17:20)

**Attached and printable:** `physics-emtehan:ch1:l1:mcq:q21, q22, q23, q37, q43, q44` - option crops uploaded to `question-figures/emtehan-figures/`, `has_figure = true`, `needs_figure = false`, returned to `published_third_party`.

**Attached but held again** with `hold_reason = stem_figure_missing`: **q8, q45, q34p1, q34p2, q34p3** - the option crop is on the row, but the question also carries a drawing in its stem that is not cut. A row with drawn options and a missing stem drawing is the same defect one layer in.

**q59, q60, q62 have no row in the bank.** Their letters are settled and their state is `needs_figure`, but there is nothing to attach to until the rows are loaded.

**Chemistry q53 corrected:** printed letter ج (was د), key ج, `correct_index` 2 unchanged, status `published_third_party`, hold cleared. ch2:L2 stands at 70 rows: 67 published, 3 held - q35 and q38 `item_defect`, and **q52 held for a missing figure** (its stem asks for a graph and carries no crop). Emtehan chemistry 693 rows, 166 held.

## Emtehan figure crops attached, and the 2025 list is 65 not 39 (20 Dec, 17:19)

**11 of the 14 Emtehan crops attached** to `physics-emtehan:ch1:l1:mcq:q8, q21, q22, q23, q34p1, q34p2, q34p3, q37, q43, q44, q45`, uploaded to `question-figures/emtehan-figures/` with sha256 and dimensions, `has_figure = true`, `needs_figure = false`, and each row returned to `published_third_party` from the `figure_missing` hold. **The other three - q59, q60, q62 - have no row in the bank**, so there is nothing to attach to.

**Join method:** the map carries question and printed page but no `bank_row_id`. Joined on **question plus part** against the `bank_row_id` suffix, which is exact for this prefix; page numbers agreed on all 11 where the row had one. The three q34 parts needed the map's `part 1 of 3` normalised to the bank's `q34p1` - a join that had silently failed for them until it was fixed, which is the near-miss the substring warning was about.

**Visually checked q43:** four Pw-t graphs, letters أ ب ج د inside circles, axes labelled, no stem text, no page chrome; the faint channel watermark crosses it and is a source artefact, as the map says.

**The 2025 m3/m4 list is 65 rows, not 39** - m3 43, m4 22 - measured now against the bank rather than quoted from the doc. Written to `/downloads/figures-needed-2025-m3-m4-20261220.jsonl` with `bank_row_id`, `row_id`, model, question and source page for the figures agent.

## Explanations written, chemistry lesson 2 complete, and a check I got wrong (20 Dec, 17:19)

**1. 294 physics-2026 explanations written** from the backfill agent's file, guarded on `explanation IS NULL OR ''`, matched on `id` with `bank_row_id` as a cross-check. Guards before the write: 294 of 294 ids present, 0 cross-check mismatches, 0 collisions. After: **358 of 394 physics-2026 rows carry a student explanation** (the agent's 376 became 394 because m6 q34 and m8 q42 were added tonight). **The explanation field is a cross-check on `correct_index`, not only a student aid** - forcing the answer to be stated in words made ten rows show a letter the stored key does not carry. Those ten are a candidate-key-error list, not a correction, and they need their own pass.

**2. Chemistry chapter 2 lesson 2 is complete: 70 rows** (52 loaded first, then the 18-row delta q53-q70 - never both, and the delta's ids were checked absent before writing). Chemistry Emtehan 623 -> **693**; ch2:L2 = 70 rows, 66 published, 4 held. Chemistry total 1,061 -> **1,079**.

**3. A check I got wrong, recorded because it is the same fault I spent the evening naming.** I tested whether every row's `figures[].path` resolved to a real file by listing **ten** bucket folders. The bucket has **thirteen** - I had missed `physics-m1-m9` (163 files), `refbio-2027` (94), `bio27` (12) and `physics` (2). On that incomplete listing I held **89 rows** as figureless. **83 of them had their file all along and were restored to their previous status (80 published_third_party, 3 derived); 6 were genuinely missing.** Re-run against all 1,204 files: **27 rows in the bank point at a crop that is not on disk, all physics, 0 servable.** The lesson is s24 again: **a listing that stops is a boundary, and an absence measured against it is a claim about my scan, not about the world.**

## The figure flag now means what it says (20 Dec, 17:16)

The gate change made `needs_figure` load-bearing, so the flag itself had to become a measurement. The biology agent's own numbers showed why: **131 stems reference a figure, 39 have a crop, 14 carry the flag** - a flag under-reporting nine to one.

**Derivation run bank-wide over 6,508 rows: a stem that names a figure and has no crop attached needs one, whatever the flag says.**

- **Strict phrase test** (الشكل المقابل، في الشكل، يوضح الشكل، يمثل الشكل، من الشكل، الرسم البياني، الجدول المقابل and 14 more): **214 rows name a figure and have none. 185 were already held; the other 27 (physics 20, chemistry 7) are now held** with `hold_reason = figure_missing`.
- **314 rows name a figure and DO have a crop but carried the flag as false**: the flag is now true on them. They still print, because the gate only blocks a missing figure.
- **7 rows carry the flag true and DO have a figure**: those are correct and were not touched.
- **Loose test** (any occurrence of شكل / رسم / جدول / مخطط): 745 rows, 509 of them unflagged. **That number is an upper bound, not a count** - the loose words catch "ارسم" and passing mentions. It is recorded here as the size of the remaining uncertainty, not as work done.

**`needs_figure` true: 301 -> 642. Servable rows that need a figure and have none: 0, for the third time tonight, and this time the flag and the text agree on every row the strict test can see.**

**Current servable totals, which supersede every earlier number in this file:** physics 1,454 of 1,604 (129 held), chemistry 894 of 1,061 (166 held), biology 424 of 563 (139 held). Bank total 6,508 rows: published_third_party 4,660, official 1,030, held 436, derived 333, missing 49.

## 113 biology and chemistry rows held for a missing figure (20 Dec, 17:14)

The same correction as the physics 40, for the same reason: a row whose status says servable and whose question needs a figure it does not have is making a false statement. **Biology 67 and chemistry 46, all `needs_figure = true`, no figure attached, status servable.** All 113 moved to `held` with `hold_reason = figure_missing`. Snapshot: `/downloads/snapshot-113-figure-missing-hold-20261220.json`.

| subject | rows | servable | held |
|---|---|---|---|
| biology | 563 | 424 (was 491) | 139 |
| chemistry | 1,009 | 851 (was 897) | 157 |
| physics | 1,604 | 1,474 | 109 |

**Servable rows anywhere in the bank that need a figure and have none: 113 -> 0.** They return one at a time as crops arrive.

## Three numbers and a vocabulary that get misread, written down so they stop being misread

**1. `row_state` has exactly four values in this bank: `null` (6,326), `ready` (104), `rejected` (22), `waiting_confirmation` (4).** There is no `printed` and no `needs_figure` value. An agent reasoning about "rows still in `row_state printed`" is reasoning about a state in its own files, not in the database - the two vocabularies are not shared, and a state name that exists on one side only will be mistaken for a fact about the other.

**2. A batch label is not a population.** Chemistry's Emtehan rows are 623 in the bank; 331 is one batch label (`chem-emtehan-tranche01-2026-12-20`), not the total. Reading the label as the total made a 42-row gap look like 292. Same fault as the 1,000-row page cap, in a different column: **count the population, not the slice.**

**3. Chemistry holds 1,009 rows, 897 servable by status, and 549 printable.** The site shows the printable count. `isPrintable` is stricter than `answer_status`: it also wants a model answer or parts, a key inside the option range, no missing figure, no blocking row state, and no unconfirmed answer. **Two true numbers meaning different things; 897 beside 549 is not a contradiction.**
## 40 servable rows held because the figure was never attached, and m8 q42 loaded (20 Dec, 17:11)

Two writes, both status corrections rather than content changes.

**1. m8 q42 loaded as a held `item_defect` row** (`8d67e6ce-f5c3-4f34-83ff-0fcea31bb67b`), printed key ج, the cut figure attached. Re-derived from page 23 and checked against the crop: 2C in the top wire, left rectangle two 3C in parallel (6C), right rectangle two 2C in parallel (4C), 3C in the bottom wire. The 2C is in parallel with the series string 6C + 3C + 4C = 4/3 C, so **the total is 10/3 = 3.33 C**, and **no printed option carries it** (1C, 4C, 8C, 5C). The key's 8C matches no reading, and the nearest alternative node pairings give 5C and 3.92C. That was the last hold in m3-m9 without a row.

**2. 40 physics rows moved from servable to `held` with `hold_reason = figure_missing`** - they are `needs_figure = true`, carry no figure, and their status claimed they were servable. **28 of them were actually reaching students**: their text does not name a figure, so `isPrintable`'s text gate did not catch them, and `has_figure` was false so its flag gate did not either. A student would have seen a question about a figure that was not there. Snapshot: `/downloads/snapshot-figure-missing-hold-20261220.json`.

Physics by status: published_third_party 1,174 -> **1,137**, derived 32 -> **29**, held 68 -> **109**, official 308, missing 21. **Rows: 1,603 -> 1,604. Servable physics rows that need a figure and have none: 40 -> 0.** They come back one at a time as crops arrive; `docs/figures-awaiting-rows.md` lists which papers each needs.

## m6 q34 loaded as a hold, not built (20 Dec, 17:09)

m6 q34 looked like the one missing physics number in m3-m9. It is not missing: it is an `item_defect` hold that was never loaded. Row `0f6e8110-7afa-41ac-b0f2-216a9cc149c1`, `answer_status = held`, `bank_row_id 2026-physics:m6:q34`, printed key ج, the cut figure attached.

**Re-derived from the page, independently of the builder.** Left branch: V_B with r=0 in series with an ideal ammeter. Middle: R. Right: 5 Ω + a 20 V source with r=2 + 3 Ω, ideal voltmeter across the source terminals. The voltmeter's 19 V fixes the right-branch current at (20-19)/2 = 0.5 A - a charging source would read 21 V, so it is discharging. The left branch has r=0 and an ideal ammeter, so **V_B equals the voltage across the parallel section: 0.5x5 + 19 + 0.5x3 = 23 V.** R is 23 Ω or 11.5 Ω depending on which way the 1.5 A flows through the left branch; the drawing does not fix the direction. **No printed option carries V_B = 23 V**, so the item is defective whatever R is, and the printed key ج (7.5/15) comes from subtracting the 5 Ω and 3 Ω drops from 19 instead of adding them, then dividing by a mis-signed KCL current.

**A reading that puts the 1.5 A through the 5 Ω and 3 Ω gives V_B = 31 V, and it is wrong: the ammeter is in the V_B branch, not in the outer loop.** The row's `hold_reason` says so, so a later agent re-deriving it will not have to guess which reading was used.

**Physics: 1,603 rows, held 68. m3-m9 now have zero unbuilt numbers. The one remaining hold without a row is m8 q42** (its reason is in `holds-1187f09a.jsonl`; it needs the m8 paper to be loaded as a row).

## 25 physics rows corrected from published_third_party to held (20 Dec, 17:07)

A sweep of all 474 `physics-aloostaz` rows found 22 whose `correct_index` is null while `answer_status` said `published_third_party`. The key was never captured - 21 of them already carry a figure, so they are figure questions whose key was lost. The quiz generator filters on a numeric key so no student could meet one, but the status itself was a false claim: any consumer trusting the status alone would serve a question with no answer.

All 22 moved to `held` with `hold_reason = key_not_captured`. **Not because the answer was wrong - because there was no answer.** A follow-up query for the same defect outside that prefix found **3 more** under `physics-2026-12-20`, also source ألو أستاذ; those were corrected the same way, so the count is **25**.

Physics by status: published_third_party 1,199 -> **1,174**, held 42 -> **67**. **Servable physics rows with a null key: 3 -> 0.** Snapshots: `/downloads/snapshot-22-nullkey-published-20261220.json` and `/downloads/snapshot-3-more-nullkey-published-20261220.json`.

The same sweep, honestly: my first fragment rules flagged 79 rows and every one I opened was physics notation (`E/c`, `h/νc²`, `10₂`, a single digit). The rule that survived is narrow - an option ending in an opening bracket, a stray space-dot, or unbalanced parentheses - and against it **0 of 474 match**. The 28 broken-option rows are all in `seed-pre-id` (27 `missing`, 1 `held`), already withheld. A rule that flags 79 and finds 0 real defects is measuring notation, not damage.

## The vault was never broken (20 Dec, 16:39)

`vault write-file` writes into the workspace machine's home; every "file does not exist" check from 14:50 to 16:39 ran `ls` on the tools machine, which has its own `/home/sandbox`. The GitHub token had been sitting at `/home/sandbox/.vault/github-token-alkhnanyaslam-sys-de8dbf/password` since 16:31. The push went through at 16:39 with `http.extraheader`, and main is `af64744`, deployed and serving.

**Rule, now in `docs/load-invariants.md` s24: an absence is evidence only after the same check has been run on both sides of a boundary.**

# STATE — نظملي / NAZEMLY OS

آخر تحديث: 20 ديسمبر 2026، 12:20 ظهرًا (Africa/Cairo).

الملف ده بيقول الحقيقة الحالية للمشروع: إيه اللي شغال، إيه اللي على main ومش متسطّب،
وإيه المشاكل المعروفة اللي لسه متصلحتش. الهدف إن أي حد يفتحه يعرف الوضع من غير
ما يسأل حد.

## أرقام النهارده (مقيسة 12:28، على commit `e6adc5a`)

- البنك: **4,084 صف**، كلهم ليهم `bank_row_id` (572 صف اتصلحوا بمفتاح مشتق).
- **قابل للطبع: 3,494** بنفس الحكم في شاشة الطالب والورقة وكويز الطالب.
- مستني شكل: 112 · مستني رموز: 1 · محتاج مراجعة: 11. (3,494 + 112 + 1 + 11 = 3,618)
- **307 صف عندهم صورة** بعد تحميل أربع دفعات (m3-m9 فيزياء 178 صف، bio27 16 صف).
- 105 صف عندهم صورة بس لسه `held` من إيقاف الصور المؤقت — الإفراج محتاج قرار.
- لكل مادة: الإنجليزية 1,182 · الفيزياء 1,169 · الكيمياء 557 · الأحياء 182 ·
  العربية 51 · التاريخ/الجغرافيا/علم النفس/الفلسفة 44 · الجيولوجيا 33 ·
  الفرنسية/الألمانية/الإيطالية/الصينية 29 · الإسبانية 28 · الرياضيات 0 · الدين 0.
- المسارات: علمي علوم 15 مادة · علمي رياضة 11 مادة · أدبي 17 مادة ·
  **أزهر علمي 17 مادة · أزهر أدبي 16 مادة** (اتضافوا النهارده؛ 12 مادة جديدة).

## أزهر — المصدر

قطاع المعاهد الأزهرية، بوكليت الشهادة الثانوية الأزهرية 1447–2026:
https://azhar.eg/exams/index.htm (اتقرأ 20 ديسمبر 2026، 12:20 ظهرًا).
القسم العلمي: عربي (أدب/نحو/بلاغة/صرف) + شرعية (قرآن/تفسير/توحيد/حديث/فقه) +
إنجليزي + فرنساوي + علوم (أحياء/فيزياء/كيمياء) + رياضيات (بحتة/تطبيقية).
القسم الأدبي: نفسه ناقص العلوم والرياضيات، وزايد إحصاء وتاريخ وجغرافيا وإنشاء.

## قواعد التحميل (اتعلمناها بالغلط، متتكررش)

1. **كل ملف بيتحمّل بيتسجل الـ sha256 بتاعه ويتقال مع النتيجة.** عدد الصفوف وقايمة
   الأوراق مش تعريف: ملفين مختلفين أدّوا إجابتين مختلفتين النهارده وكل واحدة فيهم
   كانت معقولة. آخر ملف بنك وزارة اتحمّل: `moe_bank_load-cc0f38aa.jsonl`،
   sha256 = `05be6329efd040175d00033ef7ade1d64c598503c930bda6de4070e1d6e3279a`،
   685 صف / 18 ورقة (p08–p22, p29, p35, p45) — وده كان **نسخة قديمة** قبل 11:44،
   والملف الحيّ 675 صف / 18 ورقة بأوراق مختلفة. الاتنين طلعوا شكلهم معقول.
2. **التحميل من نسخة بتتاخد وقت التحميل، مش من مسار ممكن يتغير تحت إيدينا.** ملف
   وكيل تاني بيعيد بناءه = هدف متحرك، والتحميل اللي بيسابق إعادة بناء بيعمل بنك
   محدش يقدر يحاسبه.
3. **اللورد بيتحقق إن التحديث طابق صف واحد بالظبط** (صفر أو أكتر = فشل مسجّل).
4. **قوايم الصفوف بتتجمّع على قطاع `bank_row_id`، مش على `load_batch`** — اللابل ده
   بيغطي أكتر من موديل (باتش واحد فيه تسع موديلات).
5. **المحلّل اللي بينجح في أغلب الملف مش ناجح في الملف.** ملف الوزارة فيه اختيارات
   بشكلين: «1) … | 2) …» للورق العربي و«a) … | b) …» للإنجليزي. أول تمرير قرا
   الشكل التاني كاختيار واحد ورفض 528 صف — وده كان صح: الرفض الصريح أحسن من
   قراية غلط. المحلّل بيتعامل مع الشكلين من الأول، والصف اللي مش مفهوم بيترفض
   بصوت عالي مش بيتقري غلط.
6. **الحقل اللي بييجي بنوع مش متوقع عيب في اللودر لحد ما يثبت العكس.** ملف
   الوزارة بيجي فيه `answer_opt_index` رقم في 715 صف ونص («3») في 125 صف،
   والاتنين نفس الإجابة. لودر كان بيسقط النص لـ null وبعدين يرفض الصف — يعني
   اللودر رفض صح على null هو اللي عمله، والسجل بيّهم البيانات. التحويل الصريح
   (رقم أو نص رقمي) هو الحل، والرفض الصامت بالتحويل لـ null هو أسوأ شكل للعيب.
7. **قبل ما نقول على صف «ناقص»، نقرا حالته في الملف اللي جاي منه.** صف
   الإنسبت وقفه بقرار (`check: held`) وصف ضاع من تحميل بايظ بيبانوا نفس الشكل
   من ناحية البنك. النهارده اتنين «صفوف ناقصة» طلعوا مش ناقصين: صفوف كيمياء
   `aw` كانت متحمّلة بأيديهات مختلفة، و6 صفوف أحياء كانت موقوفة بقرار ومعلهاش
   سبب إنها تتكتب. الإنذار الكاذب في المطابقة أغلى من الإنذار الغايب، لأنه
   بيعوّد الناس إنهم يتجاهلوا اللي بعده.
8. **الصف اللي بيترفض بيروح لحد يصلحه، مش لسلة مهملات.** `p16:q6` عنده أربع
   اختيارات ومفيش فهرس إجابة — الإجابة موجودة في صفحة الإجابات ومحدش نقلها.

## عيوب معروفة في المحتوى (مسجّلة، مش متصلحة)

- **فيزياء 2026 موديل 6**: البنك فيه 40 صف، والأرقام الموجودة 1، 2، 4–33، 35،
  36، 38–41، 43، 44. **الناقص: q3، q34، q37، q42.** q3 وq37 اتبنوا في دفعة
  مستنية التحميل، q34 عيب في السؤال نفسه عند الإنسبت، q42 ناقص ومحدش بناه.
  الصور بتاعة q34 وq42 مش هتترفق بحاجة لحد ما الصفوف تتحمّل.
- **32 صف إنجليزي مكتوب** في `english-written-rows-not-loaded.jsonl` — مش
  متحمّلين بقرار، والسؤال بتاعهم (هل البنك يحمل إنجليزي مكتوب أصلًا) قرار المالك.
- **6 صفوف أحياء 2027** (q001a/b، q051c، q057، q063، q074) اتحمّلوا `held`
  بسبب ملاحظات الإنسبت، ومش بيطبعوا.

## قرارات مفتوحة

1. **أزهر**: محتاج مواد (12 مادة مالهاش صف في `subjects`) وقسمة علمي/أدبي.
   المصدر الرسمي: https://azhar.eg/exams/index.htm (قطاع المعاهد الأزهرية 1447–2026).
2. **رياضيات**: 5 صفوف كلها من غير إجابة — مفيش محتوى لمادة علمي رياضة.
3. **الـ figure map**: اللودر جاهز (`scripts/load-figure-map.mjs`)، مستني الأرشيف.

## اللي شغال في الإنتاج

- الإنتاج بيخدم commit `4724bbb` على `sahahly-os.vercel.app`.
- فيه: صفحة «ورقة من بنك الأسئلة» مع وسم مصدر كل إجابة (رسمية / غير رسمية)،
  وأدوات الجودة اللي قبلها.

## على main ومش متسطّب (الترتيب إلزامي)

1. `4edc669` — صفحة المدفوعات مبقتش تبعت أسماء وأرقام طلبة مدرسين تانيين للعميل.
2. `3e46410` — شيل `/api/students/portal-accounts` اللي كان بيرجّع كل بروفايلات
   الطلبة لأي مدرس.
3. `306011d` — صفحة «أضف سؤال للبنك» + لينك من الحالة الفاضية.
4. `9d21e02` — إصلاح حد رمز الفحص من وكيل الجودة.

السبب إن دول مش متسطّبين: خطة Vercel المجانية بتسمح بـ100 عملية نشر في اليوم،
وخلّصت. النشر بقى دفعة واحدة يوميًا الساعة 9 مساءً بدل كل commit، والدفعة الأولى
لازم تبدأ بـ1 و2 قبل أي حاجة تانية.

## مشاكل أمنية اتصلحت

- **تسريب بيانات عبر المدفوعات**: كانت الصفحة بتقرا `student_profiles` بمفتاح
  الخدمة (بيتجاوز RLS) من غير فلتر، وتبعتها للعميل كاملة، فكل مدرس بيفتح الصفحة
  كان بياخد أسماء وأرقام واتساب كل الطلبة في المنصة. اتصلحت في `4edc669`.
- **endpoint ميت بيسرّب**: `/api/students/portal-accounts` مكانش بيتنادى من أي
  حتة، وبيرجّع 500 بروفايل. اتشال في `3e46410`.

## فجوة هيكلية معروفة (مش هتتبني الليلة)

**صلاحيات المدرس مستوى واحد.** أي حساب ليه صف في `teachers` بياخد الدور `owner`
في `src/lib/auth.ts`، يعني كل الصلاحيات بما فيها `students.manage` و`payments`.
مفيش مستوى تاني ننزل له لما حساب يتعارض أو يتخترق، والمساعدين بس هما اللي ليهم
دور مخزّن في `assistants.role`.

الخطر دلوقتي محدود (3 حسابات مدرسين، اتنين منهم بتوعنا)، لكنه بيبقى مشكلة حقيقية
أول ما مدرس يوظّف مساعد، أو أول ما حساب مدرس يتخترق.

اتجاه الحل: الأدوار تبقى حقيقية ومخزّنة لكل حساب بدل ما تتشتق من وجود صف، وصلاحية
زي `payments` تبقى منفصلة عن `students.manage` عشان نقدر نسحب واحدة من غير ما
نوقف الحساب كله.

## قراءة الأشكال من أوراق الوزارة

- الطريقة الحالية: المستطيلات اللي الملف نفسه بيقولها للصور المدمجة، وبعدها تجميع
  للحبر المتجهي اللي مش نص ومش خط. الإحداثيات من الملف، والموديل بيسأل بس عن
  السؤال اللي الشكل بتاعه.
- متحقَّق منه: `earth_sciences_18` صفحة 4 و8 بيرجعوا نفس مستطيل الملف 454×244،
  `geography_3sec` صفحة 1 بيرجع 179×170، و`physics2017` (ورقة نص بس) بيرجع صفر
  وده صح.
- القيد المعروف: القص ميقدرش يكون أكمل من المنطقة اللي الملف نفسه بيعلنها. لو
  الملف قطع لافتة عند الحافة، مفيش قص يصلّحها.
- ممنوع: أرقام من قراية موديل. الرقم بيتاخد من القص، والقص بيتشاف بعين مرة كل دفعة.

## قاعدة التوجيه الواحدة

**ملف من غير طبقة نص = مفيش محرّك استخراج ومفيش أشكال هندسية.** الملفات دي بتروح
للرؤية في كل حاجة: النص والشكل. دي نفس المجموعة في الحالتين، عشان كده هي قاعدة
واحدة مش اتنين. الملفات اللي ليها طبقة نص بتتقرا بالمحرّك، والأشكال فيها بتتاخد من
مستطيلات الملف نفسه.

## اللي اتخزن من الاستخراج

- التعداد بعد إعادة التحليل مع NFKC: **1,465** ملف، **386** ملف للرؤية (من غير
  تغيير)، **36,473** صف، منهم **30,076** واثق.
- في الملفات اللي بتتقرا كنص: **29,700** صف واثق. بعد استبعاد التربية الدينية
  الإسلامية والفلسفة: **29,277**، منهم **23,758** سؤال مرقّم و**5,519** سطر تعليمات.
- `question_staging`: **23,758** سؤال مرقّم (`note = census2:confident:numbered`،
  `status = needs_answer`) و**2,770** مهمة مستقلة (`note = standalone_task`،
  `status = needs_review`). المهام المستقلة موجودة للمراجعة ومش بتتطبع.
- سطور التعليمات اللي بتفتح بلوك مرقّم بتتشال (2,333 بحدود الأقسام). اللي واقفة
  لوحدها بتتحفظ في الباكِت المنفصل، لأن بعضها واجب صف حقيقي زي بحث الإنترنت في
  الحاسب الآلي، ومش كلها عناوين.
- اللي اتشال: 5,101 غير مؤكد، 1,296 عنوان قسم، 386 ملف رؤية، و423 صف في ملفات
  إسلامي/فلسفي.
- **قاعدة التوجيه:** من صف الملف مش من صف السؤال.

## دقة الطباعة

- صور الأشكال في أوراق الوزارة مدمجة بدقة **96 DPI** أصلاً: خريطة الجغرافيا
  238×225 بكسل في إطار 2.49 بوصة، ومقطع علوم الأرض 606×326 بكسل في إطار 6.31 بوصة.
- الحكم على المقروئية بيتاخد من **صفحة مركّبة** على ورق A4 بدقة الطباعة (300 DPI)
  والشكل فيها بحجمه الأصلي، مش من البكسلات الأصلية على الشاشة. الحكم على الشاشة
  كان أقسى من الحقيقة وكان هيرمي أسئلة سليمة.
- النتيجة المقاسة: مقطع علوم الأرض (6.31 بوصة) مقروء بالكامل. خريطة الجغرافيا
  (2.49 بوصة) الساحل واتجاه الأسهم مقروءين، والرموز جوه الدواير الصغيرة مش مقروءة.
- القاعدة: الشكل يتطبع بحجمه الأصلي وممنوع تكبيره، ومفيش تكبير صناعي خالص. سؤال
  بيتشال بس لما الصفحة المركّبة تفشل، وتحديدًا لما الإجابة تكون متوقفة على تفصيلة
  ناعمة زي رمز جوه دايرة صغيرة. الشكل الضبابي اللي «بيبان مقروء» أخطر من اللي
  بيبان صغير، لأنه بيطلّع إجابة غلط محدش يشك فيها.

## الحالة اللي مش متحقَّقة

- صفحة «أضف سؤال للبنك» مبنية ومختبرة محليًا، لكن مش متسطّبة ومش متحقَّقة في
  المتصفح.
- المحرّك الاستخراجي (parse.py) اتظبط على ملفين، ولسه مش مقاس على الإسباني
  والثقافة المالية.

## 2026-12-20 04:25 — بنك الأسئلة، الورقة المطبوعة، ومرحلة قبل المادة

- اتحمّل بنك الفيزياء (634 صف، batch `physics-2026-12-20`) والكيمياء (110، `chem-2026-12-20`). القابل للطبع: 435 فيزياء، 109 كيمياء. الصفوف اللي من غير إجابة قاعدة في البنك ومش بتتطبع.
- 8 صفوف اتخفت بسبب `duplicate_options` و15 بسبب `incomplete_options` (OCR ضيّع اختيارات). مخفية مش محذوفة، وتتحل لو الصفحة المصدر اتقرت تاني.
- اتحذف 221 صف ابتدائي وإعدادي بقرار المالك. نسخة احتياطية `/downloads/removed_primary_prep.json` وundo `/downloads/undo_primary_prep.sql`.
- ورقة الإجابة بقت بتقول مصدر كل إجابة: «إجابة منشورة» + اسم المصدر وصفحته، و«إجابة رسمية من الوزارة» محجوزة لمصدر وزارة فعلي.
- الورقة بتطلع صفحة واحدة لعشر أسئلة، والسؤال مايتقسمش عن اختياراته، وحروف الاختيارات أ ب ج د.
- guard في الطباعة: سؤال اختيار من متعدد بأقل من 4 اختيارات مايوصلش ورقة، مهما حمّل الـloader.
- صفحة ورقة البنك بقى فيها خطوة مرحلة: ابتدائي وإعدادي بيقولوا «جاري الإضافة في المنصة».
- درس النشر: حد 100/day على deployments اللي بتتعمل من الـAPI، مش على الـgit push. الـpush بينشر عادي.

- 2026-12-20 04:30: نشر Vercel: المشروع كان `gitProviderOptions.createDeployments = "disabled"` و`disableRepositoryDispatchEvents = true`. أنا غيّرت `createDeployments` لـ`enabled` الساعة 04:26 (ده التغيير الوحيد، ومارجّعتوش تاني). الـpush بعده مانشرش، فالمشكلة مش الإعداد ده لوحده: الـwebhook نفسه مش بيوصل. حد الـAPI: remaining 0، reset 2026-12-21 04:29 القاهرة.
- اترجّع `disableRepositoryDispatchEvents` لـ`true` (قيمته الأصلية) الساعة 04:31 بعد تجربة: خليته `false` وعملت push فاضي، ومافيش deployment اتعمل. يعني العلمين مش سبب التوقف.
- الأسباب الحقيقية المقيسة: كل deployments الليلة لحد 04:16 كانت `source=git` (يعني الـpush كان بينشر فعلاً)، وبعدها اتحوّل `createDeployments` لـ`disabled` والـAPI بقى `remaining 0`. ده نمط حد الاستخدام اليومي (100 deployment) على الخطة المجانية: Vercel بيوقف نشر الـgit لحد ما الحد يرجع.
- الحالة النهائية للإعدادات: `createDeployments = enabled` (سيبتها مفعّلة عشان النشر يرجع لوحده)، `disableRepositoryDispatchEvents = true` (زي ما كانت).
- لو لسه مافيش نشر بعد 04:29 بكرة: Project → Settings → Git → Connected Git Repository → Disconnect ثم Connect Git Repository واختار alkhnanyaslam-sys/sahahly-os.

## 2026-12-20 05:30 — مواصفات الأرقام (النماذج)
- المقياس الحقيقي: من 544 صف بإجابة رسمية، 337 إجابتهم مالهاش رقم أصلًا، 93 رقم + وحدة، 17 رقم عريان. يعني تبديل الأرقام ينفع على ~1 من كل 6 صفوف بس.
- البوابة: الموديل يقترح علاقة، والكود يتحقق إنها بتعيد إنتاج الإجابة المخزّنة؛ علاقة مش بتعيدها = مرفوضة مش متظبطة. تخزين 12 مواصفة متحققة (`numeric_spec`)، و6 مواصفات اتشالت لأنها فشلت في: الرقم لازم يبقى مكتوب حرفيًا في السؤال، والقيمة لازم تساوي الرقم، وتسلسل أرقام السؤال لازم يطابق الـgivens بالترتيب.
- 3 عيوب اتصلحت في الكود بعد قراءة الورقة بالعين: (1) كانت بتضرب الثوابت كمان — α=0.99 بقى 1.48 والإجابة طلعت −7.2؛ القاعدة الجديدة: بس الرقم اللي جنبه وحدة بيتغيّر، والرقم العريان (نسبة/عدد) بيفضل. (2) الإجابة كانت بتفقد الوحدة؛ بقت تتحفظ. (3) لو الإجابة الجديدة مش بين الاختيارات، المفتاح كان هيعلّم اختيار غلط؛ السؤال بيفضل زي ما هو والسبب بيتقال.
- نتيجة عملية: من 12 مواصفة، 2 بس بيطلّعوا ورقة مختلفة فعلًا النهارده؛ الباقي واقف عند «الإجابة الجديدة مش بين الاختيارات».
- القرار المفتوح عند المالك: الشكل اللي يظهر بيه اختيار «عدد النماذج» (سؤال مكتوب في التقرير 05:31). لحد الرد، السلوك الحالي (a) شغال ومش بيوعد بحاجة غلط.
- اتبعت `4a5d0e0` (build أخضر)، مش منشور: حد Vercel بيرجع 2026-12-21 05:13 القاهرة.

## 2026-12-20 06:20 — تحميل دفعة الوزارة 2023
- الملف النهائي `moe_bank_load-f1ab1fbc.jsonl`: 154 صف، حمّلت **151** ورفضت 3 (p16 q18-20: نص السؤال والاختيارات فاضيين في الملف نفسه).
- الصفوف الجديدة في قاعدة البيانات 151 كلها `bank_row_id` مشترك، والتحميل idempotent (`on conflict (bank_row_id) do update`). إجمالي البنك بقى 1126.
- أعمدة جديدة: `bank_row_id` (فريد)، `check_status` (verified / verified_magnitude / verified_key_defective)، `check_note`، `language`، `paper_ref`، `key_page`، `cross_confirmed_by`، `cross_confirm_basis`.
- `answer_status`: 'official' للصفوف اللي المفتاح الرسمي سليم (146)، و'derived' للـ4 صفوف اللي خلية المفتاح فيها معطوبة والإجابة اتحققت من المادة — عشان مفيش ادّعاء إنها مفتاح وزارة.
- الإجابة المخزّنة هي **الاختيار المطبوع** نفسه مش نص `answer_text` المختصر، بعد ما اتأكد إن حرف المفتاح بيشاور على نفس الموضع. 6 صفوف اتسجلت بملاحظة إن نص الإجابة في الملف مختصر/مختلف عن الاختيار المطبوع.
- الورقة بقت عربي بس: البنك فيه الطبعات الإنجليزية لنفس الامتحانات (79 صف إنجليزي)، وسؤال إنجليزي في ورقة عربية غلط. الفلتر `language is null or language = 'ar'` في مسار الورقة. الصفوف القديمة (language null) زي ما هي.
- المتصفح بيعرض اللغة، والتأكيد من نسختين، وخلية المفتاح المعطوبة.

## 2026-12-20 06:35 — دفعتان جديدتان + إصلاح عرض المعادلات
- وزارة 2023: الملف النهائي 195 صف (p15 35، p16 40، p17 40 فرنساوي، p19 38، p20 42). التحميل idempotent، مفيش صفوف مرفوضة في الملف ده. p15 q27 رجع verified.
- 2026 فيزياء: m2 38 صف + m3 40 صف، `answer_status='published_third_party'`، المصدر مكتوب باسم الموقع، والصفوف الست/الأربعة اللي `verified=false` اترفضت.
- إجمالي البنك 1248، والجاهز للطبع 817.
- عيب عرض حقيقي اتصلح: في فقرة عربية، المتصفح كان بيعكس ترتيب مقاطع المعادلة (4NH3 + 3O2 = 2N2 + 6H2O كانت تتعرض 6H2O + 3O2 = 2N2 + 6NH3). الحل: `src/lib/bidi.tsx` بيعزل كل مقطع لاتيني في `<bdi dir="ltr">`. البيانات نفسها مكنتش غلط.
- كمان الحرف O والرقم 0 كانوا بيتعرضوا متطابقين، فـ«3O2» كانت بتتقري «302»؛ المقاطع المعزولة بقت بخط أحادي المسافة مع slashed-zero.
- 147 صف عربي فيه معادلة (منهم 23 من دفعة الوزارة) — دول اللي كانوا معرّضين لعكس الترتيب.
- لسه: تعداد أضرار الحروف (ألن بدل لأن موجودة في 21 صف قديم، وصف فريدل-كرافت فيه 3 كلمات مكسورة)، ومحتاج معجم عربي للفحص، وصورة قبل/بعد لعشرين صف.

## 2026-12-20 07:00 — دفعات الليل وحصيلة الأرقام
- البنك: **1474 صف**، **1043 جاهز للطبع**. الفيزياء 712، الكيمياء **331** (ألو أستاذ 212، وزارة 2023 120، صفوف ministry_paper قديمة 58). باقي المواد 0 جاهز.
- دفعات محمّلة الليلة بـ`bank_row_id` (التحميل idempotent، `on conflict do update`): وزارة 2023 = 198؛ 2026 فيزياء m1 39 + m2 38 + m3 40 + m4 40 + m5 42 = 199؛ ألو أستاذ 58 + 44 = 102.
- حذف صفّين بأمر المالك: `moe-2023-answers-obj-model1:p19:q34` و`p20:q34` (طبعات عربي/إنجليزي بتختلف في قراءة الشكل). نسخة احتياطية في `/downloads/deleted_q34_rows.json`.
- تصنيف الإجابة بقى تلات حالات منفصلة: `official` (مفتاح الوزارة)، `published_third_party` + `check_status='verified'` (مفتاح طرف تالت مفحوص → «إجابة منشورة مفحوصة»)، `published_third_party` + `check_status='published'` (إجابة الناشر → «إجابة منشورة»).
- عيب عرض خطير اتصلح: ترتيب المعادلات كان بيتعكس في الفقرة العربية (bidi). `src/lib/bidi.tsx` بيعزل كل مقطع لاتيني في `<bdi dir="ltr">` في السؤال والاختيارات والإجابة والورقة المطبوعة، وO و0 بقوا متمايزين.
- إصلاح الحروف: 24 صف بقواعد اتقرأت في سياقها. الأصل في `text_before_repair`. «ألنبوبة» و«الطولوين» اتسابوا زي ما هما.
- الدرس المقيس: قائمة المرشّحين الميكانيكية (تكرار + مسافة تحرير) طلّعت 149 كلمة، منها 5 إصلاحات بس قابلة للدفاع. أضرار الحروف بتتلقى بالقراءة مش بقائمة كلمات.

## 2026-12-20 11:00 — حذف 403 صف من غير إجابة (بأمر المالك)
- **قبل: 4,318 صف. بعد: 3,915 صف.** الجاهز للطبع: 3,879.
- المحذوف: كل صفوف `load_batch='seed-pre-id'` اللي `answer_status='missing'` ومفيش لها `correct_index` ولا `model_answer` — 403 صف (ministry_paper 226، Nezakr 176، وواحد زيادة اتطابق مع الشرط).
- **السبب:** سؤال من غير إجابة مش بيتصحح منه؛ الطالب بيجاوب ومفيش حاجة ترجعله. وصف الإجابة في القاعدة كان بيقول `missing` بصراحة.
- قايمة الصفوف المحذوفة كاملة (id, bank_row_id, source, source_page, نص السؤال) في `/downloads/seed-rows-without-answer.jsonl`. **ملفات المصدر ما اتلمستش** — ده حذف من البنك، مش من السجل.
- فضل من نفس الدفعة 28 صف عندهم إجابة، واتسابوا زي ما هم.
- أثر جانبي لازم يبان: **الاقتصاد والتربية الدينية بقوا صفر صف**، لأن كل صفوفهم كانت من الدفعة دي ومن غير إجابة.
- الدرس: عدد البنك الخام بيعدّ صفوف مش أسئلة قابلة للاستخدام. الرقم اللي يتحط في أي وعد هو الجاهز للطبع (4 خيارات + فهرس إجابة + إجابة نموذجية)، مش الإجمالي.

## 2026-12-20 13:05 — النشر مش موقوف، والدفعة 851، وقاعدة الأشكال المتعددة
- **تصحيح مهم:** الإنتاج **مش** متثبّت على `a6d52ca`. ڤرسل بينشر مع كل push. آخر نشر إنتاجي `877b23a` (12:44، READY، مربوط بـ sahahly-os.vercel.app). اللي بعده 3 كوميتات (c58b69d / 262d0cd / bbb56e0) فرقها `STATE.md` بس — **صفر سطر كود** بين الإنتاج و HEAD. يعني الدفعة منشورة، والكاب مش مستهلك في حاجة موقفة.
- خمس مسارات متأكدة من الدومين الحقيقي: أدبي 16 مادة (11 فيها محتوى) · أزهر أدبي 16 (5) · أزهر علمي 17 (6) · علمي رياضة 11 (9، والرياضيات أول مادة) · علمي علوم 15 (11).
- **دفعة الوزارة 851** (`moe_bank_load-a2a72bc4.jsonl`, sha256 `7bdd6006…d0778`): مكتوب 840، مرفوض 11، إجمالي 851. الرفض كله سبب واحد: مادة `statics` مش في خريطة مواد اللودر. اتصلحت (`statics → الرياضيات`) وتحمّلت 11/0/11. **البنك 4,259 صف.**
- **`statics → الرياضيات` قرار مؤقت مش نهائي.** في علمي رياضة الرياضيات بتتقسم بحتة/تطبيقية والاستاتيكا تحت التطبيقية. الأرقام صح، والاسم ممكن يتغير لما المالك يقرر. الصفوف متسابة مكانها.
- أرقام الورقة (من البيلد المنشور، 13:01): **جاهز للطبع 3,658** · **مستني شكل 177** · مستني رموز 4 · متوقف بقواعد الورقة 15 → **3,854** إجمالي الورقة. الباقي من 4,259 = **405**: 168 محجوز، 27 من غير حالة إجابة، 5 بمفتاح مزدوج، 205 مستني شكل وحالته مش قابلة للطبع. فيه كمان 122 صف بيعدّي شروط البركة وبيتسقط قبل العدّ (غالبًا فلتر اللغة لكل مادة) — **لسه مش متأكد من السبب.**
- **اتفاقية الأشكال المتعددة في اللودر** (`scripts/load-figure-map.mjs`): الخريطة بتقبل string أو list أو `{file, order}`؛ الصف الواحد ممكن ياخد أكتر من شكل وبيترتبوا بـ`order`؛ تكرار `bank_row_id` مش تكرار يتم رفضه؛ صورة ناقصة في زوج **بتوقف اللود كله قبل أي كتابة** وبتسمّي الملف الناقص؛ مفتاح في الخريطة مش موجود في الدفعة بيوقف اللود؛ واسم ملف الخريطة لازم `FIGURE-MAP-<book>.json` (اترفض `FIGURE-MAP.json`، exit 2). متأكد بأربع تجارب dry-run، مفيش كتابة.
- **شكل معرّفات الأحياء:** `bio27-L01-Q001` (حرف L، رقم الدرس، `Q` + 3 أرقام). الدرس التاني بينتهي عند `bio27-L02-Q018` (22 صف، انقسامات 013a/b و017a-d) — **مش Q057**. والسابق `bio27-L01X-Q001..Q022` (28 صف) بيأكد إن `L01X`/`L02X` أكواد دروس مقبولة في البنك.
- **L02X لسه مش محمّل:** 52 رقم مطبوع، فراغ عند 037 و039، و043 منقسم a/b. الحساب بيطلّع **51 صف** (52 − 2 + 1)، والماب بيتبني من الأول. مستني الدفعة والخريطة مع بعض.

## 2026-12-20 13:10 — تحميل L02X: 51 صف + 39 شكل
- **الصفوف: مكتوب 51، مرفوض 0، إجمالي 51.** `bio27-L02X-Q001..Q052`، ناقص 037 و039، و`Q043a`/`Q043b` الاتنين موجودين. المعادلة: 52 رقم − 2 فراغ + 1 انقسام = 51. البنك **4,310 صف**.
- **الأشكال: مرفق 39، غير محلول 0** — 23 على صفوف جديدة و16 على صفوف كانت في البنك.
- **md5: الـ34 ملف اتطابقوا كلهم مع بيان md5 اللي وصل مع الدفعة، وصفر اختلاف.** البيان ده هو اللي بيفصل النسخة الصح من النسخة القديمة لما الاتنين على القرص.
- **حاجزين اتحطوا في اللودر بعد حادثة الرفع الأولى (نسخة غلط تحت اسم صح):**
  1. الاسم في الخريطة بيتحوّل لملفه الوحيد اللي عليه لاحقة hash؛ صفر مطابقات أو أكتر من واحدة = وقوف، مفيش اختيار بالترتيب الأبجدي. ده شال خطوة إعادة التسمية اللي كانت سبب الغلطة أصلًا.
  2. **اسمين مختلفين في الخريطة بيوصلوا لملفين بنفس البايتات = وقوف وبيسمّي الاتنين.** المجموعة الصح كل صورها مختلفة؛ نفس البايتات تحت اسمين يعني اختيار غلط، مش شكل مشترك. الحالات الخمسة المشروعة (شكل واحد لصفّين) لسه مسموحة لأنها نفس الاسم.
- **الورقة ما اتحركتش: الأحياء جاهز للطبع 166 قبل وبعد.** السبب مش اللودر: الأسئلة دي أسئلة شكل، واللودر بيسيب `needs_figure=true` لحد ما تمرير حدود القص يتسجل. المتاح للطبع بيزيد لما الحدود تتسجل، مش لما الصورة تترفع. مستني شكل بقى 118، وده اللي الشغل الجاي بيحركه.
- الـ23 صف اللي كانوا `held` اتفرج عنهم بعد ما أشكالهم اتأكدت (md5) → `published_third_party`.

## 2026-12-20 13:15 — تمرير الحدود بقى جزء من التحميل، مش تمريرة تانية
- الخريطة بقت بتحمل قياس الوكيل نفسه لكل قص: `edges` (أربع أرقام) و`loss_pct`.
- اللودر: لو الأربعة أصفار والفقد صفر → الصورة بتترفق و`needs_figure=false` و`border_clean` بيتسجل **في نفس التحميل** والصف بيبقى قابل للطبع فورًا. لو القياس مش موجود أو فيه حافة مش صفر → الصورة بتترفق والصف بيفضل مستني (الاحتياطي الأمين، مش تخمين).
- متأكد بأربع صفوف: اتنين قياسهم نظيف طلعوا `printable=true`، وواحد حافة عنده 1 والتاني فقده 0.4 فضلوا مستنيين.
- **مفيش خريطة على القرص بتحمل `edges`/`loss_pct` لحد الآن** — يعني التحويل لصفوف قابلة للطبع مستني إعادة إصدار الخرائط من وكلاء الأشكال، مش شغل لودر.
- سقف العائد: **158 صف** في البنك مستني شكل وعنده صورة مرفوعة بالفعل (فيزياء 71، أحياء 39، كيمياء 17، جيولوجيا 16، جغرافيا 10، تاريخ 5) من إجمالي 332 مستني.
- أحياء من غير قص خالص: **79 صف** (28 من L02X الجديدة + 51 من دفعة أقدم).

## 2026-12-20 13:20 — تمرير الحدود قرار قارئ الصفحة، مش رقم
- العقد النهائي: الخريطة بتحمل `border_clean` (boolean) + `edge_note`، و`edges`/`loss_pct` دليل جانبه.
- اللودر بيعتمد `border_clean === true` بس عشان الصف يبقى قابل للطبع في نفس التحميل. `border_clean=true` وحافة غير صفر من غير `edge_note` = رفض ووقف قبل أي كتابة.
- **قاعدة «الحافة = صفر» كانت غلط:** وكيل الأحياء قرا الـ34: 15 حافتهم صفر و24 لأ، والحبر في الـ24 من قاعدة الكتاب أو نص جنبه مش قص مقطوع. القاعدة كانت هتحبس 24 قص سليم.
- متأكد بأربع حالات: نظيف → قابل للطبع؛ حافة 3 مع note → قابل للطبع؛ حافة 1 من غير note → وقوف؛ border_clean=false → الصورة تترفع والصف يستنى.
- **28 صف L02X مش محتاجين شكل أصلًا** (مفيش كلمة شكل في السؤال ولا في الاختيارات) — العلامة في الدفعة غلط، والدفعة المصححة جاية.
- عيب ورقة حقيقي اتصلح: `physics-2026-12-20:38d7f25649` كان نصه مكسور («طلق نبض»، «بني»، «8» في مكانها، معادلة مقطوعة) والنص الصح موجود في `physics-aloostaz:u2c7-laser:q30`. النص اتصلح والأصل في `text_before_repair`. السؤال نفسه مكرر في البنك مرتين.

## 2026-12-20 13:25 — L02X v2: أول زيادة حقيقية في المتاح للطبع
- الدفعة المصححة (sha256 `5d707575…f2fb`): 51 صف، 23 محتاج شكل و28 نصي. اتكتبوا 51/0/51.
- الخريطة القانونية: 39 مدخل، كلهم `border_clean: true`، 24 منهم بـ`edge_note`، وصفر مدخل بحافة غير صفر من غير تفسير. الأشكال 39 مرفق / 0 غير محلول.
- **الأحياء: المتاح للطبع 166 → 233 (+67).** 39 من القص اللي قياسه نظيف + 28 صف نصي كان العلم الغلط بيحبسهم. مستني شكل 118 → 51.
- **إصلاح في اللودر:** صف الدفعة اللي `needs_figure=false` ومفيش له قص كان اللودر بيعلّمه «مستني شكل» ويحبسه — بقى يحترم كلام الدفعة، وبوّابة الطبع هي اللي بتقرا نص السؤال لو الدفعة غلط.
- المكرر بالبنك (نص متطابق بعد تطبيع المسافات والتشكيل): **24 مجموعة، 57 صف، أكبر مجموعة 5** — كيمياء 15، إنجليزي 5، فيزياء 2، إسباني 1، أحياء 1. ده المتطابق بس؛ شبه المتطابق (زي صف الليزر المكسور وتوأمه السليم) مش داخل العد.
- النص المكسور: دفعة `physics-2026-12-20` فيها 435 صف، **79 منهم** فيهم علامة تلف (بني/علم ا بأن/( )/8 منفصلة/:درجات). 429 منهم في حالة قابلة للطبع.

## 2026-12-20 13:35 — ثلاث بوابات طبع + تجميد النص التالف + التكرار
- **حكم الطبع بقى تلات شروط:** السؤال بيطبع لما (1) شكله كامل، (2) إجابته مؤكدة `answer_confirmed !== false`، (3) مش مرفوض `row_state` غايب أو `ready` (و`rejected` بره خالص، مش في الطابور).
- **81 صف فيزياء نصهم تالف اتجمّدوا** (`answer_status='held'`, `hold_reason='نص تالف: مستني إصلاح'`). 88 في المجموع، 7 منهم كانوا بره الطبع أصلًا. الدفعة كلها 435، فـ347 صف سليم بيطبع النهارده.
- **التكرار: مش بنحذف.** 24 مجموعة / 57 صف، `duplicate_group='dup-<hash>'` و`preferred=true` لنسخة واحدة في كل مجموعة، والاختيار بالأدلة: نص سليم قبل المكسور، شكل مرفق قبل من غيره، مفتاح رسمي قبل منشور. الورقة والكويز بياخدوا `preferred` بس.
- **حارس القياس البايظ:** خريطة كل حوافها أصفار بترفض نفسها — «كل N مدخل قاس صفر على كل حافة — قياس بايظ مش خريطة نظيفة». ده اللي كان هيمسك خريطة الفيزياء 2025 المبطّنة (25 من 51 اتغيروا لما اتشال الهامش الأبيض).
- خريطة الفيزياء 2025 ملغية ومش هتتحمّل.

## 2026-12-20 13:45 — إصلاح نص الفيزياء من التوأم: 54 صف
- **54 من 55 صف اتصلحوا من توأمهم**، وكل واحد اتقرا قبل النسخ، والنص القديم محفوظ في `text_before_repair`. الصف رقم 55 (`physics-2026-12-20:461ef4e298`) توأمه نفسه تالف («إلكرتون») فراح لقايمة الصفحة.
- **درس مهم:** التوأم مرشّح مش مصدر. توائم كتير كانت هي كمان فيها تلف الحروف الملتصقة (ألن، العالقة، متصالن، برشط، رسعة) — فالنص المنسوخ اتصحح بقاموس محدود بعد النسخ، مش اتنسخ زي ما هو.
- **30 صف لسه محتجزين** بسبب «نص تالف» — دول اللي مفيش لهم توأم نظيف.
- **الفيزياء: المتاح للطبع 1,248 (قبل التجميد) → 1,219 النهارده.** الحساب: 81 اتجمّدوا، 54 رجعوا، والفرق 27… (54 اتصلحوا و52 منهم رجعوا للورقة، 2 لسه متوقفين بقاعدة تانية).

## 2026-12-20 13:50 — مسح تلف الحروف في البنك كله
- **قاعدة اتسجلت:** قايمة الأنماط فرضية عن التلف، مش دليل عليه. أول مسح طلّع 241 صف، وبعد ما اتشالت أنماط مش تلف أصلًا (`الذى` كتابة صحيحة، `جهد ا` بتتقري جوه `الجهد الكهربي`) بقى **127**. أي عدّ ميكانيكي بيزوّد الضعف تقريبًا.
- **127 صف فيهم شكل تلف مؤكد** (الهيدروجني/املوجى/إلكرت/العالقة/ألن/متصالن/برشط/رسعة/علم ا بأن/( )/:درجات/بني): فيزياء 99، كيمياء 28، **وصفر في أي مادة تانية**.
- بالتوزيع على الدفعات: `physics-2026-12-20` 50، `aloostaz-physics-2026-12-20` 42، `chem-2026-12-20` 26، `seed-pre-id` 8، وواحد في `chemistry-emtehan-ch1-L4`. يعني تلات ingests بتشترك في نفس مسار طبقة النص، مش البنك كله.
- **الإصلاح بالقايمة مش بالتوأم:** 127 صف اتصلحوا باستبدال الكلمة المقلوبة (`الهيدروجني→الهيدروجين` …)، والنص القديم في `text_before_repair`. **90 رجعوا للطبع، 26 لسه محتجزين** لأن التلف فيهم معادلة ضايعة `( )` أو `:درجات` مقطوعة، ودول محتاجين الصفحة.
- **36 بس من ال127 لهم توأم نظيف** — لو استنيت التوأم كان 91 صف محتاج قراءة صفحة. السؤال الصح للتوأم هو التلف في المعادلة، مش في الكلمة.
- الأرقام بعد الإصلاح: الفيزياء 1,248 → 1,219 → **1,241**، الكيمياء 549 → **530**. الفرق 26 هو المحتجز.

## 2026-12-20 14:00 — border_clean بقى «حد بصّ»، والحواف شكلين
- **`border_clean` معناه اتغير:** حد بص على القص جنب صفحته وقال إن الرسم كامل وإنه رسم السؤال ده. القياس بالبكسل اتثبت تلات مرات النهارده إنه بيقيس سياسة الصندوق مش القص (0% مع الهامش، 98% مع الشد، ما بيتغيرش لما يتوسع) فمش هو اللي بيقرر.
- اتشال رفض «حافة غير صفر من غير `edge_note`» — الحافة غير الصفر بقت طبيعية لأن الشكل وجيرانه في نفس الخلية. اللي فضل: الحافة اللي فيها حبر تتسجل بملاحظة (تتطبع في اللوج، مش بتمنع)، والحافة كلها أصفار في كل الخريطة لسه بترفض نفسها.
- `border_clean === true` لسه شرط الطبع.
- **عيب شكل تاني اتصلح:** `edges` بيوصل كائن `{top,bottom,left,right}` مش قايمة، فالفحص كان أعمى عنه. `normalizeEdges` بقى يقبل الشكلين.
- `border_clean: true` اللي وصل قبل النهارده مايتعاملش كدليل زي اللي جاي بعد كده؛ الخرايط المعاد فحصها بتحل محل المحمّل مش بتتدمج معاه.

## 2026-12-20 14:10 — مسح بالتوكن مش بقايمة تلف
- **الطريقة اتقلبت:** بدل قايمة أشكال معروفة، كل توكن نادر (1-2 استخدام) بيتولّد له بديل بتعديل ميكانيكي (تبديل حرفين، ن↔ي، تقسيم لكلمتين)، ولو البديل كلمة شائعة (20+ استخدام) يبقى التوكن مرشّح تلف.
- **النتيجة:** 8,018 توكن مختلف، 411 شائع، 5,500 نادر، **34 مرشّح**. منهم **6 تلف حقيقي مش في القايمة القديمة**: الرتتيب، الرتكيب، يعترب، عنرص، عنارص، الفولتميرت. والباقي 28 إيجابية كاذبة كلها كلمات عربية سليمة (الجمال، هيكل، بعضهما، أنتم، عاد).
- **الدرس:** نموذج التكرار مايفرقش بين «نادر لأنه مكسور» و«نادر لأنه عادي». الآلة بتضيّق، والعين هي اللي بتحكم. 6 من 34 معدل مقبول للمراجعة، مش للقرار الآلي.
- اتصلح كمان: الجربى→الجبرى، أحادى→أحادي، الموجى→الموجي، تياركهربي→تيار كهربي. 24 صف، النص القديم محفوظ، وصفر صف لسه فيه الشكل.
- **الطريقة بتشتغل لكل دفعة جديدة قبل ما تتعدّ**، لأن قيمتها إنها بتلاقي اللي محدش شافه.

## 2026-12-20 14:25 — خريطة الأحياء v3 بتحل محل v2، والحارس التاني
- v3: 39 مدخل، **14 `border_clean: true` وكلهم معاهم `page_box`**، و25 false. اتحمّلت كـ**بديل** مش دمج: 25 صف رجعوا «مستني شكل».
- **حارس جديد:** خريطة كل مدخلاتها `border_clean: true` ومفيش `page_box` ولا مرة = مرفوضة. متأكد: خريطة v2 (39 true بدون page_box) بترفض نفسها دلوقتي.
- **الأحياء: 233 → 207.** 25 صف رجعوا للانتظار (51 → 76). الرقم نزل عن قصد ومش بيتصلح.
- المثال اللي بيحسم الجدل: قص حافته صفر على الأربع جهات وكان قاطع علامتي (١) و(٢) تحت الرسم. **حافة نضيفة مبتقولش حاجة عن اللي بره المستطيل.**
- فيه -1 في إجمالي الورقة (285 → 284) لسه مش مفسّره — مسجل ومش متبرع بيه.

## 2026-12-20 14:35 — carries_question وحارس الشرائح
- **عمود جديد `carries_question`:** true لما صورة الشكل بتحمل نص السؤال أو اختياراته (بيتقص كخلية كاملة). القاعدة: true → الصورة تتطبع ونص الصف يتخفّى؛ غايب أو false → الاتنين يتطبعوا. الغياب = false، فمفيش صف قديم اتغير.
- اتطبق في مكانين في `BankPaper.tsx` (ورقة الأشكال والورقة العادية): السؤال والاختيارات والأجزاء كلهم بيتخفّوا لما `carries_question === true`.
- **حارس الشريط في اللودر:** قص 2000x180 (تذييل صفحة) بيعدّي أي فحص حواف بامتياز. الحد اللي بيفرّق هو **البعد الأصغر < 250 بكسل** أو المساحة < 20000. النسبة لوحدها (أقل من ربع البعد التاني) كانت بترفض 3 قصص أحياء سليمة (4476x771 و2919x465 و2388x471) — المخطط العريض شرعي، والتذييل لأ.
- متأكد: شريط 2000x180 مرفوض بالاسم، وخريطة الأحياء الحقيقية بتعدّي.

## 2026-12-20 14:45 — حق النشر: `source_book` + مفتاح `serving`
- **`source_books`** (name, kind: commercial|ministry|internal, serving boolean). و**`question_bank.source_book`** اتعمّر على كل ال4,310 صف من `source`.
- **المفتاح بيمشي في كل مخرج:** الورقة، الكويز، وعدّاد الطبع (`printableCountsBySubject`) كلهم بيستثنوا صفوف الكتب اللي `serving=false` — من غير حذف ومن غير لمس الصفوف. الكتاب لما يرجع، صفوفه ترجع.
- **الأرقام لكل كتاب (صفوف / قابل للطبع):** وزارة التربية والتعليم 1156/1093 · جيم 1153/1153 · ألو أستاذ 1028/980 · موقع د. محمد رزق 326/309 · مفاتيح ناشرين (غير محدد) 292/254 · كتاب الامتحان 226/164 · داخلي 129/70.
- **ملاحظة لازم تتقال:** فيه كتب مدرسية تجارية (الامتحان، ألو أستاذ، جيم) وامتحانات وزارة في مجموعتين منفصلتين (`kind`). الوزارة حالة أسهل بكتير لأنها مطبوعات عامة.
- **مفيش حاجة اتقفلت.** كل `serving` = true لحد قرار المالك.

## 2026-12-20 14:50 — تسمية ال292 وحساب الأوضاع
- **الـ292 اتسمّوا:** دفعات `chemistry-emtehan-ch1-L1..L4` — «emtehan» = كتاب الامتحان. اتحوّلوا لـ`كتاب الامتحان` (بقى 518 صف)، والكتاب الوهمي «مفاتيح ناشرين (غير محدد)» اتشال. مفيش تخمين من المادة: الاسم جه من اسم الدفعة نفسها.
- الكتب دلوقتي: وزارة 1156 · جيم 1153 · ألو أستاذ 1028 · كتاب الامتحان 518 · موقع د. محمد رزق 326 · داخلي 129 = 4,310.
- **تناقض مسجل مش محلول:** 124 صف أحياء في دفعة `biology-emtehan-rev-ch01` مسجّلين `source='quiz'` فطلعوا «داخلي»، واسم الدفعة بيقول امتحان. السجلين مختلفين، والصيف متساب على اللي في `source` لحد ما حد يعرف الحقيقة.
- **أرقام الأوضاع (الورقة بشرطها الحالي، ومع الأشكال):**
  - كله شغال: 4,310 صف · **3,802** قابل للطبع في الورقة · 4,023 لو الأشكال كاملة.
  - الكتب التجارية مقفولة (جيم + ألو أستاذ + الامتحان): 1,611 صف · **1,281** · 1,472.
  - وكمان رزق مقفول: 1,285 صف · **989** · 1,163.

## 2026-12-20 14:55 — ال124 ودفعة أشكال الفيزياء
- **ال124 اتحلّوا كواقعة مش تخمين:** `biology-emtehan-rev-ch01` عندها أرقام صفحات (5، 6، 23، 24) وعناوين دروس، واسم دفعة بيقول «امتحان»، بينما صفوف «quiz» الحقيقية (`seed-pre-id`) صفحاتها `null` ومواضيعها رياضيات عامة. فالـ124 صفوف كتاب بـ`source` غلط → اتحوّلوا `كتاب الامتحان` (بقى 642 صف)، و«داخلي» فضل 5 صفوف بس.
- **دفعة أشكال الفيزياء m1–m9 مستحيل تتحمّل زي ما وصلت:** 154 مدخل، 146 صف، كلهم `checked: "page"` و`border_clean: true`. بس **91 صورة مش موجودة على القرص** و**9 أسماء ليها أكتر من ملف** (m1-q4، m1-q12 …) و**54 بس بتنحل لملف واحد**. اللودر وقف قبل أي كتابة: «95 rows with a missing figure».
- الصور اللي على القرص هي صور m1 القديمة (من نسخة سابقة)، ودفعة m2..m9 مش موصولة خالص.
- اللودر بقى يقبل `checked: "page"` كدليل بديل عن `page_box`، وحارس «كله true ومفيش دليل» لسه بيمسك الخرايط اللي مفيهاش ولا واحد.

## 2026-12-20 15:00 — أشكال الفيزياء m1–m9: 143 صف من 146
- ال154 ملف وصلوا في 3 zip + `crops.md5`، **كل ال154 بصمة md5 بتاعتهم صح**.
- **اتحمّل 143 صف** (كل اللي ليهم صفوف في البنك): كلهم بقى عندهم شكل و`needs_figure=false`، **صفر مستني**. التحميل اتقسّم 4 دفعات لأن كل صف = رفع + تحديث والـ115 ثانية مش كفاية لـ146.
- **3 مدخلات في الخريطة مفيش لها صف في البنك:** `2026-physics:m6:q3`، `2026-physics:m6:q37`، `2026-physics:m7:q14`. التلاتة أسئلة **متبنتش** أصلًا (الفجوات في m6: 3/34/37/42، وفي m7: 14/38). يعني 3 أشكال مقصوصة ومستنية أسئلة، مش 3 أسئلة ضايعة.
- اللودر بقى يقبل بيان md5 بصيغة `md5sum` (hash قبل الاسم) زي الصيغة التانية.
- **ملاحظة:** الدفعة الأولى (قبل التقسيم) اتقتلت بالنص وسبت 142 صف متحدثين — مفيش صف نص-مكتوب، لأن التحديث بيتم صف كامل.

## 2026-12-20 15:10 — aloostaz + تصدير جيم إنجليزي + worklist الفجوات
- **aloostaz:** 32 صف attempted، 32 مكتوب، 0 فشل، **27 صورة محلولة، 0 غير محلولة، 0 مدخل بلا صف**. ال27 بصمات md5 اتأكدت قبل الرفع. الخمسة `not_needed` اتسابوا واتشال عنهم علم الانتظار. المتاح للطبع 3,823 → **3,824**.
- **ال27 صف اللي أخدوا شكل لسه `held` ومفيش `hold_reason`** (28 من 32 محجوزين بسبب فاضي) — متسابين زي ما هم لحد ما السبب يبان. تحريرهم بالحزر كان هيضيف 27 لرقم الطبع بلا دليل.
- **حارس القياس اتوسّع:** خريطة كل حوافها أصفار بترفض نفسها إلا لو كل صف فيها فيه دليل قراءة (`page_box` أو `checked:"page"` أو ملاحظة مكتوبة). نفس الشيء لحارس «كله true».
- **تصدير جيم إنجليزي:** 1,153 صف (مش 2,712)، كلهم `published_third_party`، 1,153 عندهم `key_letter` و`correct_index`، 112 بـ`passage_id`، صفر conflict. `section`/`slug`/`conflict` مفيهمش أعمدة. الملف `/downloads/gem-english-rows.jsonl`.
- **worklist الفجوات:** `/downloads/physics-gaps-worklist.json` — 17 فجوة، 14 بلا صف وبلا شكل، 3 (m6 q3، m6 q37، m7 q14) عندهم شكل مستني صف، ومتسجلين `waiting_for_row` في الخريطة.

## 2026-12-20 15:20 — سبب الحيازة كان في `key_note` مش في `hold_reason`
- ال28 صف المحجوزين في aloostaz كان فيهم `key_note='موقوف: needs_figure'` — السبب كان مكتوب، بس في عمود المفتاح مش في عمود الحيازة، وده اللي خلّى استعلامي يرجّع فاضي.
- اتفرج عنهم بعد ما الأشكال اتعلقت. **البنك: 141 محجوز، منهم 115 `needs_figure` ومفيش ملاحظة، 25 مش محتاجين شكل ومفيش ملاحظة، وواحد بس بالملاحظة.**
- **عيب تاني اتكشف:** ال29 صف في aloostaz كان `model_answer` فاضي والإجابة في `printed_answer` — فالورقة بترفضهم بـ«مفيش إجابة مكتوبة». اتعمّر `model_answer` من `printed_answer` (نفس الصف، نفس القيمة، مش تخمين).
- الأرقام بعد كله: متاح للطبع 3,824 · متوقف 51 · مستني شكل 262 · محجوز 141 · من غير حالة 27 · مفتاح مزدوج 5 = 4,310.

## 2026-12-20 15:25 — تصنيف ال141 محجوز
- **`model_answer` فاضي و`printed_answer` مليان: 29 صف في البنك كله، كلهم في `aloostaz-physics-2026-12-20`، واتصلحوا → العدد دلوقتي صفر.** (460 صف فيهم العمودين متساويين، منهم ال29، والباقي كانوا متساويين أصلًا.)
- **ال141 محجوز اتصنفوا من الصف نفسه:** 116 `needs_figure` (محتاج شكل ومفيش شكل) · 25 `unclassified` (مفيش أي حاجة في الصف بتمنعه: عنده إجابة، مفيش تعارض مفتاح، مش مكرر، ومش محتاج شكل) · **صفر اتفرج عنهم**.
- ال25 دول متسابين زي ما هم. تحريرهم بيضيف 25 للطبع، ومش قرار يتاخد من غير حد. الملف `/downloads/held-triage.json`.

## 2026-12-20 14:08 — loads and audit state (not yet pushed)

BANK: 5,931 rows. Printable by gate 5,590. Paper-ready 5,503 (87 held by 14 missing ministry passages).
Per book: جيم 2,652/2,646 · وزارة 1,156/1,093 · ألو أستاذ 1,028/980 · الامتحان 672/504 · رزق 326/313 · الراقي 92/54 · داخلي 5/0.

Loaded today (all with dry-run + closing counts):
- English u4-u6 + story: 1,453 questions + 41 passages (398/394/391/270).
- English backfill u1-u3: 46 rows (40 short_answer, 4 true_false, 2 held as needs_passage) + 5 U2 passages.
- Biology papers 1+2 (الراقي): 92 rows (88 mcq + 4 essay), 0 refused; 13 published rows had answer_confirmed cleared to null on the owner's word; 22 geology rows loaded rejected.
- Physics emtehan ch1/l1: 30 rows, row_state 'printed' -> 'ready'; 28 print, q2/q4 wait on figures never sent.
- source_book='جيم' set on 1,499 rows; needs_figure cleared on 144 rows that have figures; الراقي added to source_books serving=true.

New formats in the bank: format='true_false' (10 rows, options ['T','F']) and format='essay' (4 rows, official, prints).
Gate facts: row_state must be null or 'ready' — 'printed' blocks. answer_confirmed=false blocks. format='mcq' needs 4 options.

Blocked, with the owner:
- 14 ministry passages (p11-p14 arts pp.1/3, p26-p28 sci pp.2/4/6/7) -> 87 rows cannot print a paper.
- ministry figure manifest (132+7) arrived without images; not loaded on purpose.
- 3 m1/m2 gap rows: figures uploaded to question-figures bucket, rows have no content in six-questions.jsonl.
- raqi2-2025R2-Q46 essay needs a crop of the figure on printed page 105 (arrow X).

Security: /dashboard/payments cross-tenant leak verified dead in production (bfd413c) by negative AND positive control from outside; QA fixtures created and deleted. Service-role audit: 295 reads on user-reachable files, 239 touching student data, zero unfiltered. 26 unfiltered writes, all owner-from-caller. 15 writes classified from payload only, not read.

## 2026-12-20 14:12 — ministry figures + audit (not pushed)

Ministry figures p15-22 LOADED: 135 PNGs uploaded to question-figures bucket under moe-2023/, 128 rows now carry figures (7 with both pos 1 and pos 2), 4 clears applied with reasons in figure_note (p19:q16, p19:q31, p20:q31, p21:q31).

Totals now (gate with figures allowed): bank 5,931 · printable 5,617 · can print a paper 5,530 (87 held by 14 missing ministry passages) · blocked on a figure 218.
Per book: جيم 2,652/2,646 · وزارة 1,156/1,110/1,023 · ألو أستاذ 1,028/990 · الامتحان 672/504 · رزق 326/313 · الراقي 92/54 · داخلي 5/0.

Book-error audit (read-only, nothing changed):
- printed_key_conflict=true on 17 rows: الامتحان 7, جيم 8, ألو أستاذ 2.
- free-text probe matches 28 rows but over-counts: "المفتاح المطبوع" is used to CONFIRM as well as to refute (raqi2-2025R1-Q010). Use the flag as the claim field.
- printed_answer vs own answer: 769 rows carry printed_answer; 280 are a single letter (5 disagree), 489 are text (4 disagree) = 9 rows total, الامتحان 7 + الراقي 2.

Grading field: correct_index only; no app code reads key_letter/answer_label/printed_answer. The 4 answer fixes were applied (q19 q22 q27 adwaa q11) with guards and dated notes. The 2 "grading bugs" (q1, q39) are documented departures, not bugs; printed_key_conflict set true on both.

Writes audit: 26 unfiltered admin writes, all owner-from-caller. 21 now read in full; the other 5 (assessments insert, groups insert, student/exam-dates, student/exam-round, notifications/dispatch) are owner-in-payload or cron-secret gated.

Still blocked on the owner: 14 ministry passages (p11-p14 arts pp.1/3; p26-p28 sci pp.2/4/6/7) = 87 rows; 3 m1/m2 gap rows need content (figures already uploaded); raqi2-2025R2-Q46 needs a crop of the figure on printed page 105 (arrow X).

## 2026-12-20 14:13 — FINAL for this run (not pushed)

BANK 5,935 rows · 90 passages · printable 5,621 · can print a paper 5,621 (passage blocked 0) · figure blocked 218.
The paper number now equals the printable number because every passage reference resolves.

Late additions this run:
- 14 ministry passages loaded (moe-2023-obj-p11..p14, p26..p28) from moe_passages-35480830.jsonl (sha256 e1981a62…398), source_page taken from the FILE not the rows, text verbatim including the two p28 page-break notes. Paper 27 was already اللغة الفرنسية in the bank (34 rows) — no label fix needed.
- 4 m1/m2 rows loaded (2026-physics:m1:q35, m1:q36, m2:q3, m2:q18). answer_status established_from_physics -> 'derived' with the original in check_status + quality_flags.origin_status. All four figures uploaded to question-figures/2026-physics/.
- Aloostaz notes: printed_answer_label -> key_letter on both flagged rows; 0 notes name it now.

GATE VOCABULARY (tell every builder): answer_status must be one of official | derived | published_third_party. Anything else loads and never prints. row_state must be null or 'ready' ('printed' blocks). format='mcq' needs 4 options; other formats skip that rule.

KNOWN GAPS: moe-2023-obj-p13-p2 has questions q7,q8,q10,q11,q12 — q9 has no row anywhere. raqi2-2025R2-Q46 needs the figure on printed page 105. 218 rows blocked on a figure.

TODO NEXT RUN, in order:
1. Regenerate the gem export so answer_label = letter(answer_index) and key_letter stays the printed letter; document both columns.
2. Re-run the printable/paper numbers and the per-book table.
3. Push (re-create the GitHub token first).

## 2026-12-20 14:14 — m3 figures + per-model gaps

m3 figures: 2026-m3-q30.png (md5 cf0cd4b438984657145a07e7b552000e, 3757x2323) uploaded to question-figures/2026-physics/, row 2026-physics:m3:q30 now has it, needs_figure false. The 18-row no-figure file: 16 exist and were already clean; q45 and q46 do not exist in the bank. m3 now has 0 rows with needs_figure true, 28 with figures.

PER-MODEL 2026 PHYSICS (all papers max q44):
m1 42 gaps 18,34 | m2 44 none | m3 44 none | m4 43 gap 12 | m5 44 none | m6 40 gaps 3,34,37,42 | m7 42 gaps 14,38 | m8 43 gap 42 | m9 41 gaps 17,33,34
Total 383 rows, 20 missing question numbers. Earlier 17-gap worklist missed m4 q12, m9 q17, m9 q33.

NEXT RUN ORDER (from the owner): 1) export fix — answer_label from answer_index, key_letter stays printed letter, document both columns; 2) add conflict_verdict (book_wrong | bank_corrected | option_order | unresolved) and backfill; 3) the gem verdict writes; 4) push (re-create GitHub token first).
Gem verdict writes still to do: q1 clear flag + key_letter c + printed_answer + rewritten note; q19 q22 q27 U3:P3:adwaa:q11 clear flag + printed_answer, keep history; U3:P1:lang-practice:q29 and U3:P3:adwaa:q29 keep flag, verdict book_wrong; U3:P2:lang-practice:q21 do NOT change until the book's printed option order arrives.

## 2026-12-20 14:18 — export v2, conflict_verdict, model fix, Drive wall

CODE (committed a644956, typecheck + build green):
- src/lib/quiz-verify.ts now uses getModel() from src/lib/gemini.ts instead of `process.env.GEMINI_MODEL || "gemini-2.5-flash"`. The old default was a retired model and bypassed the RETIRED_MODELS guard. GEMINI_MODEL is set in Vercel for production only, so preview builds hit the retired default.
- scripts/export-gem-english.py: the export generator. answer_label = abcd[answer_index]; key_letter stays the printed letter; both get *_source fields. Regenerating from the raw export reproduces gem-english-rows-v2.jsonl byte-for-byte (sha256 45e361c7…4b01).

SCHEMA: conflict_verdict added, check constraint over (book_wrong, bank_corrected, option_order, key_slip, unresolved). One row carries one: gem-english-2027:U2:P3:adwaa:q39 = key_slip, printed_answer 'a', printed_key_conflict true, correct_index 1 untouched.

EXPORTS SENT: gem-english-rows-v2.jsonl (1,153, sha256 45e361c7…) + gem-english-rows-COLUMNS.md; gem-english-u4-u6-story.jsonl (1,453, sha256 23ddd81b…) + the same COLUMNS.md. u4-u6+story: options[answer_index]==answer_text 1,141/1,141.

FIGURES: m3 crop q30 + 16 no-figure rows; m4 q10 REPLACED (old file was a whole-row crop), m4 q30, m4 q38, 14 m4 no-figure rows cleared; m9/m4 crops for q12, m9 q17/q33/q34 uploaded to storage but those rows DO NOT EXIST (they are the per-model gaps).

DRIVE WALL (for the page-120 request): file 1LE252swNrdxzhJAjJIAI4DwIN2hjN2hr = «جيم انجليزي 3ث.pdf», 228,757,089 bytes, owned by eslam.sheerif10@gmail.com. google-drive download fails: "download exceeds 26214400 byte limit" (25 MiB). The default Drive account does not see the file (notFound) — that is why the ingest agent's browser got "You need access". read-file is useless (no text layer).
NEXT: render PDF page 32 / printed 120 through the cloud browser signed into eslam.sheerif10@gmail.com; screenshot at a zoom where four option lines are legible; crop items 19-23; send as PNG.

## 2026-12-20 14:19 — browser route blocked on the wrong Google account

Opened the Gem book Drive file in the cloud browser (config-h, the one whose guidance says it holds a Drive login). Drive answered "You need access" and the page footer says "You're signed in as reomohamed93@gmail.com". The file is owned by eslam.sheerif10@gmail.com. Stopped there per the owner's condition: do not sign in or hunt credentials.
Lease released, site outcome recorded (drive.google.com, config-h, failed).
UNBLOCK: the cloud browser's saved profile must be signed into eslam.sheerif10@gmail.com. Then: open the PDF, page 32, zoom until four option lines are legible, screenshot, crop items 19-23, send as PNG.
Drive accounts on this Instinct: eslam.sheerif10@gmail.com (sees the file), nazmleyy.os@gmail.com, nazmley.os1@gmail.com (API default, returns notFound for the file).

## 2026-12-20 14:20 — PUSHED fb05add

main = fb05add5f5880486575afcbf52822340509af45c, rebased onto 2c798ce, no force, typecheck clean at the pushed commit.
Carries: 7a159fa (quiz-verify uses getModel(); scripts/export-gem-english.py), caf91e0 + fb05add (state).

CONFLICT VERDICTS SET: q39 key_slip | lang-practice q29, adwaa q29, U4 test-yourself q23, U6 test-yourself q25 = book_wrong | U1 glimpse-e3 q5/q6 = unresolved + HELD (needs_passage: T/F item whose passage is not in the book) | U5:P3:glimpse-e3:q2 HELD (foreign_row).
STILL WAITING on the English agent: U4:P3:adwaa:q34, U5:P3:adwaa:q17.

ALOOSTAZ: u1c3-induction:q34 -> correct_index 3 (100 لفة, school book folds efficiency into the turns relation, كتاب المدرسة ص76); u2c7-laser:q27 -> answer UNCHANGED at index 2 (option «I/9، I» = the book's own working); printed_answer/key_letter recorded as د because the book's option order differs from ours.

RULE (owner): where a printed key disagrees with strict physics but agrees with the school book the exam is set from, the school book wins and the physics goes in the note. Where the key disagrees with both, it is a book error and gets the flag.

COLUMN NOTE: printed_key_conflict catches a printed letter differing from our answer letter; it cannot catch a row where the letter agrees and the substance differs. Those need a page read.

## 2026-12-20 14:20 (b) — q27 reordered to the book's option order

physics-aloostaz:u2c7-laser:q27 options swapped [2]<->[3] so the row prints in the book's order:
  [0] I/3، I   [1] I/9، I/9   [2] I، I/9   [3] I/9، I
correct_index 3, model_answer «I/9، I», key_letter د, printed_answer د, flag null. options[correct_index]==model_answer.
Old order kept in check_note. Guarded on the old option values.
ألو أستاذ now has 0 flagged rows. Bank 5,935.

## 2026-12-20 14:21 — gem verdict corrections + transform guard wired

WRITES (all guarded):
- U3:P2:lang-practice:q21 options -> [would have, can, could have, could] (printed order), answer 3 'could', key d, verdict bank_corrected.
- U4:P3:adwaa:q34 options -> full printed sentences a) up to-date b) up-to date c) up to date d) up-to-date, answer 3, key d, verdict bank_corrected. (First write put bare phrases; corrected to full sentences the same minute.)
- U5:P3:glimpse-e3:q2 UNHELD (answer_status published_third_party, hold_reason null), verdict key_slip.
- U5:P3:adwaa:q17 verdict book_wrong.
- U6:P3:adwaa:q13 flag true, verdict unresolved (key prints «b) All of these» — letter b, word of option d).

CODE: transform guard wired into src/app/api/student/quiz/generate/route.ts. After generation, every item goes through gateTransformedStatement(item, sourceText, null); pass keeps it, review and reject are withheld and logged with the guard's note. Typecheck clean. NOT yet committed/pushed at the time of writing.

PATTERN for the column doc: of the flagged key conflicts in this bank, the largest class is OUR OWN TRANSCRIPTION, the second is the key mislabelling its own answer, and genuine book errors are the smallest class — the opposite of what the field name suggests.

## 2026-12-20 14:23 — q13 settled, English book-error picture

U6:P3:adwaa:q13: answer moved to d «All of these.» (index 3), model_answer «All of these.», key_letter b, printed_answer «All of these.», verdict key_slip, flag true. The key prints its WORD right and its LETTER wrong.

ENGLISH BOOK-ERROR PICTURE (owner's words): two genuine book errors (the hyphenation item and the backshift item), one key slip (q39), one key word-under-wrong-letter (q13), one passage-supported override (U5 q17), and two that we thought were key problems and were our own transcription. THE LARGEST CLASS WAS US.
Bank-wide: of 2,235 rows with a comparable key item, exactly 2 have the key's word at a different letter than it prints. The other 50 of a 52-row sweep were the sweep's own artifact - two passages sharing one number range.

COMMUTATOR CHECK: searched every physics row's stem, check_note, solution and explanation for commutator / segments / المبدل / المبادل / مقطع / coil. ZERO rows reason from "segments equal coils"; the only two hits are wire cross-section (مقطع السلك) questions. Nothing to fix.
## 2026-12-20 14:26 — four parent row labels do not resolve; corpus map facts recorded

LABEL CHECK (no row writes made). The four rows named in the 14:23 physics note instruction are not in question_bank under those labels:
- 2026-physics:m4:q12 absent (m4 has q11 then q13); m4:q12 named in the 13:55 gaps worklist with row_exists false.
- 2026-physics:m9:q17 absent (m9 has q16 then q18); also row_exists false in the worklist.
- 2026-physics:m6:q34 absent (m6 has 40 rows); row_exists false in the worklist.
- 2026-physics:m8:q42 absent; row_exists false in the worklist.
Content searches over the whole bank: '3750' zero rows; كيرشوف zero rows anywhere; ألومنيوم+فيزياء = only m6:q44 (doping); أنبوبة+مغناطيس = 2026-physics:m4:q17 (copper solid vs slotted) and 2025-physics:m3:q11 (same pair, held); مكثف+توالي/توازي rows are all unheld published/official rows. physics-emtehan has 30 rows (q1-q26 with parts) and no q38, so 'physics-emtehan q38' has no row either.
Nearest existing content: eddy tube question = 2026-physics:m4:q17 (published answer, unheld); two-cell three-branch network = 2025-physics:m4:q4 (held); capacitor+resistor series = 2025-physics:m4:q42 (held); ohmmeter rows = 2026-physics:m2:q12, m6:q12, m9:q12 (all unheld, all answers checked and correct).

CORPUS MAP (per book and per subject file, never one global constant):
- physics PDF -> printed page: printed = PDF - 6. chemistry PDF -> printed page: printed = PDF - 4.
- Ministry textbook p.99: P = I^2 R appears inside a worked AC series-circuit example (4 x 20 = 80 W), never as a stated rule. CATEGORY: "present as a step in a worked example, not as a rule" - the authority is there but a search will not find it.
- Ministry textbook: «لا تستهلك في كل من الملف والمكثف قدرة كهربية» - inductors and capacitors consume no power. Any row computing power across a reactive component works against the syllabus.
- Ministry textbook p.44: ohmmeter full-scale method - «ينبغي أن تكون مقاومة الدائرة 3750 Ω» then «وتضبط المقاومة المتغيرة = 500 Ω». Full-scale fixes the internal resistance; half deflection makes the external resistance equal to it.
- Ministry textbook p.20: Kirchhoff's two laws stated; p.18: worked on a three-branch two-cell network.
- Ministry textbook pp.95-96: capacitors in series and parallel stated; worked example and review question on p.104.
- Ministry textbook: eddy currents appear once, as a loss in a transformer core («يتحول جزء من الطاقة الكهربية في القلب الحديدي إلى طاقة حرارية بسبب التيارات الدوامية», laminated core as the remedy). No magnet-through-a-tube scenario, no statement that conductivity governs the braking: a tube-braking row rests on physics, not on the syllabus.
- Chemistry: every anion has TWO reagents - group reagent (كاشف المجموعة) and confirmatory test (تجربة تأكيدية). Nitrite: dilute HCl / acidified KMnO4. Nitrate: conc H2SO4 / FeSO4 with conc H2SO4 (brown ring). The syllabus never says "the principal reagent", so an item asking for "the reagent" without naming the step, whose distractors mix one ion's group reagent with another's confirmatory reagent, is an ITEM DEFECT: fix the wording, not our answer.
- A textbook that answers the same question twice in two registers is not ambiguous; it is two questions. Record both readings against the row and flag the item.

PENDING NOTES (to apply when the rows exist): m9 q17-style eddy-tube row -> syllabus silent, answer rests on physics. m4 q12-style ohmmeter overrule -> the syllabus method on p.44 confirms the reasoning (values differ, so not our numbers). m6 q34-style Kirchhoff hold -> laws confirmed on p.20/p.18, the reading of the drawn network is not. m8 q42-style capacitor hold -> series/parallel confirmed on pp.95-96/p.104, the reading of the drawing is not. physics-emtehan q38 -> P = I^2 R per p.99, both branches resistive so P2/P1 = 8, and the printed key's 4 is what you get if the resistance had stayed R.

## 2026-12-20 14:28 — 9 gap rows loaded, 51-row dry run prepared, holds recorded

LOADED: 9 written / 0 refused (the source files hold 60 rows; the other 51 collide with existing bank_row_ids and were NOT written). m4:q12; m6:q3, q37, q42; m7:q14, q38; m9:q17, q33, q34.
Mapping used: subject الفيزياء, answer_status published_third_party, correct_index = answer_position-1 with options[correct_index]==answer_text verified per row, printed_answer taken from the letter the file states the booklet prints (m4:q12 -> د, m7:q14 -> أ, m9:q17 -> د; the rest equal our letter), check_note = physics_check + key_source verbatim so "[page not yet re-read natively]" survives on the 5 rows that carry it.
8 of the 9 have needs_figure=true (only m7:q38 is printable): the papers' own figures are not cropped, so this load adds 1 printable row, not 9.
Bank 5,944 · printable 5,641 · figure-blocked 233. Disagreements recorded: m4:q12 ours أ / key د; m7:q14 ours ج / key أ; m9:q17 ours ج / key د.

DRY RUN for the 51 (nothing written): every one of the 51 existing rows is a stub («إجابة منشورة»), zero answer-letter changes (two independent sources agree on 51 of 51), 34 rows gain a printed_answer the bank did not have, 3 rows would flip needs_figure false->true.
MAPPING RULE FOUND: in the source files needs_figure means "the question references a figure"; in the bank it means "blocked because no figure". The 3 flips (m4:q10, m4:q30, m4:q38) already have their PNGs uploaded in `figures`, so copying needs_figure blindly would block 3 complete rows. Set needs_figure from figures.length, never copy it from a source file.
SNAPSHOT before any 51-row write: /downloads/physics-51-snapshot-c5fb5224.json (51 full rows as they stand).
HOLDS: 13 recorded at docs/corpus/physics-2026-model-holds.jsonl with docs/corpus/README.md; m7 q18 keeps reason and review_note both.

## 2026-12-20 14:29 — 51 replacements + m7 q18 done; the 61 split is 52 + 9, not 51 + 10

REPLACEMENTS (guarded on the row being a stub): 51 written / 0 skipped / 0 refused, then m7 q18 as the 52nd. Every one of the 52 now carries the model set's note (201-1571 chars, min 201), a printed_answer, and needs_figure untouched: m4 q10, q30, q38 keep printing because they already have PNGs in `figures`. Zero stubs left among them. Snapshot untouched at /downloads/physics-51-snapshot-c5fb5224.json.

**m7 q18 WAS ALREADY A STUB ROW IN THE BANK** (check_note «إجابة منشورة», correct_index 1 = ب = 30°, no printed letter). So the batch of 61 is **52 replacements + 9 inserts**, not 51 + 10 as main expected. It was replaced under the same stub guard; its note is 1,253 chars and printed_answer ب. Its question text differs from the file's by punctuation only; the answer index was identical, which is why the guard passed.

Per model now: m4 44 rows (33 real notes, 1 fig-blocked) · m6 43 (26, 3) · m7 44 (38, 1) · m9 44 (21, 3). Bank 5,944 · printable 5,641 · figure-blocked 233.
The 8 new rows blocked on uncropped figures are still the only thing between this set and 5,649 printable.

HOLDS: docs/corpus/physics-2026-model-holds.jsonl is now 12 (q18 removed) and docs/corpus/physics-2026-model-holds-resolved.jsonl carries q18's reason + review_note + resolution. README explains both.

## 2026-12-20 14:30 — printable corrected: 5,621 was never the platform's rule

MEASURED FRESH at 5,944 rows, replicating `isPrintable` in code rather than trusting a two-field count:
- trusted answer status: 5,752
- less needs_figure=true: 5,641
- less what isPrintable rejects: **5,603 a teacher can print**
- less student-pool extras (figure_quarantined, key_multi, preferred, no model_answer): **5,565 a student can be served**

The 38 between 5,641 and 5,603: 22 questions whose text names a figure with none uploaded, 2 has_figure with no figure, 10 options with scientific notation and no LaTeX (option 1 on eight), 4 row_state=waiting_confirmation. The other 38 are the student-pool extras.
**The 5,621 in earlier wake prompts was `answer_status` + `needs_figure` only. That is not printable. Never quote it again.** The row count in those prompts was right; the printable figure was not.
What moves printable without any load: figures. 238 of the 392 2026-physics rows already carry uploaded PNGs, and each one flips a row in.
CLASS TO REMEMBER: the 22 rows that name a figure in text with none uploaded are figure-blocked but no flag says so. "How many wait on figures" needs needs_figure + the text net, not just the flag.

STUDENT-FACING FACTS: the student quiz route selects question, options, correct_index, explanation, model_answer, figures, parts - it does NOT select check_note, printed_answer, key_letter or conflict_verdict. `conflict_verdict` is used nowhere in src. The only free text a student sees is `explanation`, rendered on the quiz page, the result page and the review card. All 392 2026-physics rows have explanation null, so a disagreement row currently shows our letter with no explanation. A student-facing line would go in `explanation`; no code change needed. NOT WRITTEN - wording to a student is main's call.

## 2026-12-20 14:32 — three student-facing explanations written; the "141" was wrong

WRITTEN into `explanation` (guarded on the field being empty, one row each, read back byte-identical to the approved drafts):
- `2026-physics:m4:q12` (226 chars), `2026-physics:m7:q14` (181), `2026-physics:m9:q17` (213). MSA, booklet letter first, derivation in one clause, our letter last. The only three written; the rest wait for the owner's answer.

COUNT CORRECTED: of the 392 2026-physics rows, 178 have a note over 40 chars but **only 65 carry reasoning**; 113 are the stub plus a hold suffix (held rows, no working). Of the 65: 47 are in ready shape (short, answer plus reason, no audit trail), 1 is clean but long (m9 q34, 590), 17 carry the audit trail inside the reasoning (m1 q35/q36 and m2 q3 are provenance stamps with no working at all; m6 q37 is 1,191 chars of derivation plus two layers of key history). **The earlier "141 rows carry a derivation" was my estimate and is withdrawn.**

## 2026-12-20 14:34 — student explanations written for 62 of the 65 rows

The owner authorised the whole set without drafts. Written into `explanation`, MSA, two lines each, guarded on the field being empty, letter at the end of every line equal to the row's stored `correct_index`:
- 62 rows written, 0 reverted, **0 mismatches** in the verification pass (last parenthesised Arabic letter parsed out of every explanation and compared with correct_index).
- The three live rows from earlier (m4 q12, m7 q14, m9 q17) are inside the 62.
- **3 held, not written: `m1 q35`, `m1 q36`, `m2 q3`.** Their check_note is only the provenance stamp ("answer established from physics, not from a printed key") - no working to convert - and each answer comes from reading a drawing that is not uploaded. Writing a line would mean inventing the graph. They stay null until the figure or the working exists.

NOTE DEFECT FOUND while converting: `m6 q28` (laser spot on a screen) has a check_note that reasons "doubling the distance doubles the radius, 0.3 -> 0.6 cm" and claims "agrees", but the stored answer is 0.3 cm. **The stored answer is right** - a laser beam is collimated, so the spot does not grow with distance - and the note was wrong. The explanation was written to the stored answer and the physics. The check_note itself still carries the wrong sentence and was not edited.

## 2026-12-20 14:35 — explanations finished: 63 of 65 written, 2 held

FINAL: 63 written, 0 reverted, **0 letter mismatches** (verification pass parses the last (أ/ب/ج/د) in every explanation and compares with correct_index). 2 still null:
- `m1 q36` (ohmmeter, switches K1/K2/K3): I downloaded the uploaded figure. It shows the scale marks x, y, z but **no numbers on them**, so R1/R2 cannot be derived from what we hold. The stored 1/3 is unreproduced, not contradicted.
- `m2 q3` (equivalent external resistance): I downloaded the figure and read it four ways. The right-hand frame edge joins the top-right corner, the mid-height wire and the bottom-right corner, which shorts both 8Ω diagonals; every reading I can construct gives **7.2, 7.7, 8 or 15.2Ω**, never the stored **4Ω**, which is not even among those values. **This is a disagreement, not an inability** - either the crop is missing a wire or the answer is wrong. NOT written.
Both rows are live (needs_figure false, figures present), so a student can meet them today.

`m1 q35` was the third provenance stamp and DID derive from its figure: V = I_g(R_g + R_m) with the line through (200, 5V_g) and (300, 7V_g) gives I_g = V_g/50 and R_g = 50Ω, matching the stored answer. Written.

## 2026-12-20 14:36 — m6 q28 note corrected; m2 q3 handed to the figures agent

`m6 q28` check_note replaced (guarded on the old wrong sentence): collimated-beam reasoning + an explicit CORRECTION line naming what the old note said and that it contradicted the row's own answer. The old sentence is NOT kept - unlike the q18 hold, where the wrong reason is the record of a decision, here it was a wrong derivation and leaving it beside the right one is worse than either alone.

`m2 q3` reported to main with the re-render target: bucket `question-figures`, path `2026-physics/2026-m2-q3-8c77b8a7.png`, source_page 3 of «النموذج الاسترشادي الثاني». Stem asks for the whole circuit's external equivalent resistance, no named terminals, so the terminals are the battery's own. Four readings give 7.2 / 7.69 / 8 / 15.2 Ω against a stored 4 Ω; all four imply the two 8 Ω diagonals are bypassed or one is misconnected, i.e. a missing break in the right-hand frame edge is the likelier defect. **Answer untouched, explanation null, still live.** Hold it (`answer_status='held'`, `hold_reason='answer_not_reproducible_from_figure'`) only on main's word.

## 2026-12-20 14:38 — per-subject counts delivered; m2 q3 fixed and released; m9 recut loaded

COUNTS (5,944 rows): PAPER 5,603 · SERV 5,565 after m2 q3's release. Per subject at measurement: English 2,715 (2,709/2,699) · Physics 1,566 (1,440/1,433) · Chemistry 678 (636/617) · Biology 420 (287/286) · Geology 110 (88/88) · the rest small and fully printable except Maths 16 rows (3/3). Figure-blocked: 233 by flag + 181 caught by text only.

m2 q3 FIXED: new 800 dpi crop at the same storage path (old bytes backed up to `...-old.png`, sha verified after upload), answer_status back to `derived`, hold cleared, answer untouched at 4Ω, explanation written. **The 4Ω needs the left frame edge to be one node with the battery in the middle branch - all four of my readings assumed the battery interrupts the left edge, which is what the low-res crop looked like.** No other row shared the old crop path.

m9 RECUT: the zip does NOT contain q17/q33/q34; its 19 rows all already had figures, so it unblocked nothing. 21 files md5-verified, uploaded to new `-recut` paths (nothing overwritten), 19 rows repointed, old arrays snapshotted at /downloads/m9-figures-before-9dab7352.json. **q39 was NOT pointing at q40's graph** - its crop is the 3R / X_C=2R / X_L=R circuit matching its own stem.

STANDING RULE (four crop-caused false alarms tonight: m4 q18, m9 q39, m2 q3, and the m9 recut expectation): when an answer will not reproduce, suspect the figure before the answer, and re-render from the page before touching a letter.

## 2026-12-20 14:42 — biology المرجع lesson 1 loaded (143 rows), and the needs_figure trap caught in my own load

LOADED 143 written / 0 refused = 136 MCQ + 7 essay. Bank now 6,087 rows · PAPER 5,739 · SERV 5,701 · biology 563 (423/422). New book added to source_books: 'المرجع'.

STATUS MAPPING (the batch's three new states cannot go in verbatim - the serving filter only accepts official|derived|published_third_party, so anything else would load and never print):
- key_audited (104) -> published_third_party
- derived (32) -> derived
- unverified_source (7) -> held + hold_reason 'unverified_source' (5 with an answer) or 'no_key_answer' (Q142, Q143 - the answer volume ends at entry 141)
The original status survives verbatim in `provenance_class` on every row, so the provenance is queryable and nothing was coerced silently.

TWO FIELD-SHAPE FIXES, recorded in check_note rather than applied silently:
- Q004: `answer_text` held a description ("نسيج بشرة ساق نبات البقدونس...") instead of the option string; letter ب is right, model_answer set to options[ب] = «الشكل (ب)», the description moved into check_note.
- Q008: `answer` and `answer_text` were null; the letter (أ) came from `key_letter`, and the basis concludes the same. Recorded in check_note.

THE TRAP, AGAIN: I first set needs_figure=true on the 94 rows that carry a figure, copying the source's meaning ("this question has a figure"). In the bank that flag means "blocked because the figure is missing", so it would have blocked 94 complete rows. Flipped to false where figures.length > 0: 94 rows corrected, batch printable went 48 -> 136. **Third time this semantic has bitten; the rule is now: needs_figure is set from figures.length, never from the source.**

FIGURES: 94 crops uploaded to `refbio-2027/<filename>.png`, attached by crops_map.csv (94 map rows, 94 zip entries, exact filename match both ways, zero extras).

## 2026-12-20 14:43 — the 137 figure holds broken down; a fourth student path that ignores answer_status

THE 137 needs_figure HOLDS: biology 62 (كتاب الامتحان) · physics 41 (وزارة 26, رزق 8, ألو أستاذ 7) · chemistry 34 (كتاب الامتحان). **96 of the 137 are biology+chemistry, which nobody is cropping tonight** - that is where the printable number is stuck. Only the 41 physics ones are in the figures agent's current queue.

THE 49 MISSING ANSWERS (own line, not holds): geology 22 · physics 21 · maths 5 · chemistry 1. A hold is a question we cannot print; a missing answer is a question nobody has answered.

SERVING FILTER CHECK: quiz generate and the paper builder both use PRINTABLE_ANSWER_STATUSES = exactly the three; student-track uses the same constant. **But src/app/api/student/ministry-practice/route.ts had NO answer_status filter** - its gate was correct_index is null AND derived_index is not null. Measured today: **zero rows match that pair**, so the route serves nothing and the constraint has not moved a silent death there. But it was one load away from serving held/missing rows unfiltered, so I added .in(answer_status, PRINTABLE_ANSWER_STATUSES) to it. Typecheck and build green.

## 2026-12-20 14:47 — a second unfiltered student door (graded exam round) closed; ministry-practice dark by a dead field

derived_index is NULL on all 6,087 rows, so student/ministry-practice's gate (correct_index is null AND derived_index is not null) can never match - the mode has been dark since it was written, and its page shows the empty message. Under the nearest workable gate (no correct_index + trusted status) 15 rows would qualify: chemistry 10, biology 4, physics 1.

SECOND UNFILTERED DOOR: drawQuestions in src/lib/question-bank.ts (used by the graded student/exam-round) filtered only on correct_index not null OR derived_agrees, with no answer_status and no needs_figure filter. 143 held rows passed it (137 needs_figure, 3 key_conflict, 2 needs_passage, 1 unclassified), 116 of them figure-less. Fixed: added PRINTABLE_ANSWER_STATUSES, needs_figure false, figure_quarantined false to drawQuestions and bankSubjects. Typecheck + build green.

Deliberately NOT changed: src/app/student/ministry-practice/page.tsx uses the same dead gate for its subject counts; fixing it turns a dark feature on, which is a product decision.

FIGURES MANIFEST for the reassigned agent: /downloads/figures-manifest-bio-chem.jsonl, 96 rows (biology 62 first, chemistry 34 second). Biology carries source_page 7-32 with order_on_page; chemistry has NO source_page on any of the 34 rows - the agent must locate by lesson block + question number.

## 2026-12-20 16:36 — the language filter: three subject values corrected, the ministry editions held rather than retired

THE FAULT: `subjects.language` was `ar` for every Arabic-named subject, including the foreign-language ones, while their rows are `en`/`fr`/`de`. The quiz route and the paper route filter rows on the subject's language, so «اللغة الإنجليزية» (2,713 servable rows) could draw **zero** rows. Not a fallback bug and not misfiled content: the column held a wrong value, read as "the language the subject is named in" instead of "the language its rows are in".

CORRECTED, one value each, no code change: «اللغة الإنجليزية» → `en`, «اللغة الفرنسية» → `fr`, «اللغة الألمانية» → `de`. Reachable after the change: English 2,713 of 2,713, French 63, German 63. Sciences unchanged (`ar`), and their non-Arabic rows stay unreachable, which is correct for an Arabic-stream student.

STILL BLOCKED BY A CONSTRAINT, not by a decision: `subjects_language_check` from migration 006 allows `language in ('ar','en','fr','de')`. «اللغة الصينية» (zh), «اللغة الإيطالية» (it) and «اللغة الإسبانية» (es) cannot be corrected until a migration widens that check. 86 servable rows sit behind it.

THE MINISTRY EDITIONS ARE NOT DUPLICATES AND WERE NOT RETIRED. Chemistry prints the same paper at p15 (Arabic), p16 (English), p17 (French); physics at p19/p20/p21; geology at p29/p30. Exact-content dedupe finds zero duplicate rows inside that batch because the editions are in different languages, and a duplicate is a row that serves the same student the same way - these serve different students. **209 rows** (physics 85, chemistry 80, geology 44) carry `check_note` prefixed `edition:ministry_2023_<lang>_of_arabic` and are **held pending a subject that can carry them, not dropped**. 275 rows that were briefly marked and are their own papers (the six language subjects) had the marker removed.

THE HONEST SERVING NUMBER: 5,545 printable, **2,779 could reach a student before this change**, and the reachable figure is re-measured below rather than assumed.

### QUEUE ENTRY — migration 037, widen `subjects_language_check`

Behind 035 and 036, and not to be forced tonight: `subjects_language_check` (migration 006) allows `language in ('ar','en','fr','de')`, so three foreign-language subjects cannot carry their own language. **85 printable rows behind it: اللغة الصينية 29 (zh), اللغة الإيطالية 29 (it), اللغة الإسبانية 27 (es).** One line of DDL. Until it runs, those three subjects serve nothing and their rows stay `language = 'es'|'it'|'zh'` under a subject whose value is `ar`.

### THE DEPLOY LIST, in order

1. Rebase, push `30ded78`, then the Supabase PAT, migrations **035, 036, then 037**, verify `student_mistakes?answer_status=is.null` returns 200, then the rest. DDL before code.
2. `scripts/flag-source-provenance.py --apply` after 036.
3. **THE CLICK-THROUGH, before anything cosmetic: open English as a student, take one question with its passage, answer it, and confirm the review shows the right provenance label.** The English bank now depends on that path and nobody has walked it end to end. It is owed because it could not be done while the vault was down: the filter check proved the join and the passage resolution, not the click-through.

### THE OUTAGE IS NOT ROUTINE ANY MORE

`tools vault write-file` has returned a path and written nothing since 14:50, across attempts at 16:12, 16:18, 16:31 and 16:39, while the vault lists the entry with `sandbox_access: true`. **It has cost: 22 unpushed commits, one migration queued behind it, and the one verification that matters.** It is not an inconvenience on the edge of the work any more - it is the thing standing between the bank and proof that it works. There is no route around it: the GitHub integration exposes issues, search, repo info and issue creation, and no commit, branch or push.

### CORRECTION, 16:41 — the vault was never broken; the check was in the wrong box

`tools vault write-file` writes into the **workspace box** home (`/home/sandbox/.vault/...`). Every verification between 14:50 and 16:39 ran `ls` on the returned path **in the tools box**, which has its own `/home/sandbox`, and reported "no such file". **The credential was there the whole time - the GitHub token file was written and 93 bytes long.** The outage paragraph above is wrong and is left here as the record of the mistake: a real check, run in the wrong place, reported as a finding.

Consequence: **the deploy went through at 16:41, not "when the vault returns".** 23 commits pushed to main, migrations 035, 036 and 037 applied through the Management API, the provenance flag script applied, and all six foreign-language subjects corrected. See the sections below.

## 2026-12-20 16:41 — deployed

PUSHED: `30ded78` first (the label commit, on the parent's order), then `HEAD` to main. Remote main = local head. Working tree clean.

MIGRATIONS, in order, through the Management API with the project PAT:
- **035** `student_mistakes.answer_status` - text, nullable, present.
- **036** `question_bank.source_flag` - present, with `question_bank_source_flag_allowed` enforcing the three values.
- The parent's check: `student_mistakes?answer_status=is.null` returns **HTTP 206** (200-class), 16 rows.
- **037** `subjects_language_check` widened to ar/en/fr/de/it/es/zh/ja, then «اللغة الصينية» → zh, «اللغة الإيطالية» → it, «اللغة الإسبانية» → es. Reachable now 29, 29, 28 - each was 0.

PROVENANCE FLAGS APPLIED (`scripts/flag-source-provenance.py --apply`): **1,482 rows** - `source_is_key` 339 (physics, a key site), `source_is_answer_file` 851 (the ministry `ans_*.pdf` and others), `source_unrecorded` 292 (chemistry, the column held a class token). 4,972 rows carry no flag. The flag changes nothing about serving; it stops a row being described as verified against a source that is not a question paper.

THE LANGUAGE FIX IS COMPLETE: all six foreign-language subjects now carry the language of their own rows, and **5,340 printable rows can reach a student** (5,545 printable, 205 unreachable - the ministry editions in Arabic subjects, which is correct).

## الطالب: التنقل، بنك الأسئلة، الخلط، والحماية البصرية (22 Dec, 02:30)

**بنك الأسئلة بقى أربع خطوات:** مادة ← فصول ← إعدادات ← «ابدأ الامتحان». الخطوات محفوظة في الـURL (`?subject=…&lessons=…`)، فالرجوع في المتصفح بيرجّع خطوة لورا بالاختيارات. **مفيش أي طلب أسئلة قبل البدء**: الصفحة بتحمّل المواد وأعدادها بس، والفصول من `GET /api/student/bank/lessons` (أسماء وأعداد، مش أسئلة). الأسئلة بتتولد جوّه جلسة الكويز زي ما كانت.

**الخلط:** `lib/shuffle.ts` — Fisher–Yates بمصدر crypto مع رفض التحيّز. الخلط بيحصل وقت توليد الجلسة، والترتيب بيتخزّن في `quiz_sessions.questions` — فالتحديث في نص الامتحان مابيغيّرش الترتيب، والمحاولة الجديدة (جلسة جديدة) بترتيب جديد. **الاختيارات نفسها مابتتخلطش** (سؤال بيقول «الترتيب الصحيح» بيتكسر لو اتخلطت).

**سقف ٤٠٠ اتشال:** كان بياخد أول ٤٠٠ صف من كل مادة بنفس الترتيب كل مرة (٨٤٪ من الإنجليزي عمره ما وصل كويز). بقى عدّ ثم نافذة ٤٠٠ في مكان عشوائي.

**`row_state`:** البوابة بقت تقبل `ready` · `published` · `published_verified` · الفاضي (`SERVABLE_ROW_STATES` في `question-bank-paper.ts`). `published_with_book_error` و`held` و`rejected` و`superseded` و`printed` لسه محجوبين.

**الشكل العريض:** كان في حاوية `overflow-x-auto` بارتفاع ٤٥vh — في RTL السحب بيبدأ من اليمين، فالطالب كان يشوف مستطيل أبيض فاضي والرسوم بره الشاشة (شكل ٢٤٠٠×٤٨٢). بقى الشكل كله بعرض الكارت + زرار «عرض الشكل كامل». اتشاف بعينه على صفحة اختبار ٣٦٠px.

**التنقل:** «أخطائي» بقت صفحة (`/student/mistakes`) بدل مرساة جوه «النهاردة». `StudentBack` بيرجّع خطوة واحدة بالتاريخ لو الطالب جاي من جوه المنصة، وإلا للمستوى الأعلى. اتضاف لصفحات: كويز جديد، دروسي، جدول المراجعة، خطط المذاكرة، جولة امتحان، تدريب الوزارة، المسار، المادة، الملخص. و«خروج» في هيدر الامتحان.

**الحماية البصرية:** `ScreenShield` — علامة مائية مربوطة بالمحاولة/الجلسة، تغطية المحتوى لما الصفحة تخرج من التركيز، ومنع Ctrl+P/S، ومسح الحافظة عند PrintScreen، وورقة طباعة بتقول إن المحتوى محمي. **مش منع تصوير** — تطبيق ويب مايقدرش، والحد ده مكتوب في التقرير.

**ما اتجرّبش:** `npm install` في صندوق العمل ضرب timeout أربع مرات، فـ`tsc` و`next build` و`next dev` ما اشتغلوش. الكود اتقرا يدويًا، والشكل العريض بس هو اللي اتشاف بالبكسل. **لازم build قبل النشر.**

# Questions the bank has no row for, with the crop already cut

Worklist for whoever ingests these papers. **No row exists for any of these in either id space** - `paper_ref` (`mN/qN`) and `bank_row_id` (`2026-physics:mN:qN`) both return zero - measured, not inferred.

Do not create these rows as a side effect of a figure load. A row invented to receive a crop is a question nobody wrote.

| paper | question | printed page | crop in bucket `question-figures` | note |
| --- | --- | --- | --- | --- |
| ~~m6~~ | ~~q34~~ | 16 | `2026-physics-figures/2026-m6-q34.png` | **closed 17:09, 20 Dec: loaded as a held row `0f6e8110`, `answer_status = held`, `item_defect` with the derivation in `hold_reason`. It was never a missing row - it is a hold whose hold was never loaded.** |
| m6 | q45 | — | none cut | no crop yet |
| m7 | q45 | — | none cut | no crop yet |
| m8 | q42 | 23 | `2026-physics-figures/2026-m8-q42.png` | crop ready; wrongly marked `not_needed` on the first read |
| m9 | q45 | 26 | `2026-physics-figures/2026-m9-q45.png` | crop ready |
| m9 | q46 | 26 | `2026-physics-figures/2026-m9-q46.png` | crop ready |

**Six printed questions.** m8 q45 and q46 are essays with no figure, so no crop is owed for them.

`2026-m6-q46.png` also exists in the m6 map and on disk, but **m6's paper stops at 45** - that entry is a map artefact, not a printed question, and no row should be built for it.

## Not a coverage question: duplicate rows in m3 and m4

m3 holds 86 rows across 44 distinct `paper_ref` values and m4 holds 84 across 44 - about forty references each carry two rows. That is why a figure load keyed on `paper_ref` must refuse an ambiguous match instead of taking the first row it finds: a figure attached to the wrong one of a duplicate pair makes a wrong row look finished, and nothing downstream can see it.


## The 2025 ministry paper: 39 rows, no figures cut, not in any batch

This is the biggest unblocked piece in the bank and it has never been started. Every one of these rows is `needs_figure = true` with zero figures, and no crop set exists for any of them.

The `m4-2025-ledger` holds 20 crops keyed on `2025-physics:m4:qN`, but **not one of them is one of the four flagged m4 rows below** - they cover rows that already had figures. There is no m3 2025 crop set at all.

| paper | question | row id |
| --- | --- | --- |
| m3 | q2 | `beab287a-47e1-470a-8ae4-6f30c62cfc8d` |
| m3 | q3 | `327f59fc-cbb4-4bf0-ab78-6774c5ac75d9` |
| m3 | q4 | `43bbdd7c-ad48-494e-80ed-b4ba28bf3f4a` |
| m3 | q5 | `de307f10-e191-4c2e-baff-000ac63422b5` |
| m3 | q6 | `9fbdc69e-ad4e-45f0-940f-83093c38f2cb` |
| m3 | q7 | `c54e1c28-a9e5-4fbb-95f6-78eb6f8baf63` |
| m3 | q8 | `a4c63aac-6d99-420d-aec6-9fdf2222812a` |
| m3 | q10 | `a270e081-f4c0-4d93-8801-6686565e7fa8` |
| m3 | q11 | `3bc6e94e-90ef-4ef2-8d2c-e26e51c26b34` |
| m3 | q12 | `19109137-59b6-4e47-98f9-f054f3ee1ce8` |
| m3 | q13 | `04ffc0d4-d8d2-451e-9364-0efcaf1499f9` |
| m3 | q14 | `fcfdd288-d624-4099-81c7-b6605b66e7e7` |
| m3 | q16 | `daceb414-890c-4b40-8e3d-e6262a697d11` |
| m3 | q17 | `fb79be5a-9554-4f06-8ba2-4580cfc71620` |
| m3 | q18 | `10621c5b-7cb9-4d57-9078-9c2bd718b375` |
| m3 | q19 | `0ab6619f-2624-4e14-a000-386871ed3363` |
| m3 | q20 | `632bfc10-71dd-4bc4-b1a9-a89e665f7129` |
| m3 | q21 | `8569a84c-d1da-4353-ac36-7ffe903fab0f` |
| m3 | q23 | `69ee485f-7c83-475d-b1ec-a2d43de0d055` |
| m3 | q24 | `8c65be80-969d-4e09-9e79-b8fb13827772` |
| m3 | q25 | `78b972b9-8d87-4cbd-89de-3771d8d2ba67` |
| m3 | q27 | `0506d789-c215-49bb-b035-98e517fcaec4` |
| m3 | q29 | `b123f945-7643-47f6-982a-ac5f0e1cd074` |
| m3 | q30 | `4b681f20-a696-4722-9b00-3b7cf5d2e74f` |
| m3 | q31 | `b07ddca9-37cb-4537-a184-a8aa14d4c89b` |
| m3 | q33 | `da2e6c93-99e2-421a-8ee7-6a289df8b2c3` |
| m3 | q34 | `f8f00f83-6f3a-4c2a-bf3b-a5a4abed5b30` |
| m3 | q35 | `fd6b75bf-b456-4590-9cd9-6a2f29d8c9a2` |
| m3 | q36 | `a2272aab-ea10-436c-9cb9-f3b20810efd2` |
| m3 | q37 | `fcf8d207-747c-46b4-8866-5e6f092f3ab8` |
| m3 | q38 | `b7ac55ae-fb03-42a6-b0a9-ef80886aad12` |
| m3 | q40 | `b6bec0fd-d43a-40a9-974a-0c534faae498` |
| m3 | q41 | `be61fafa-bf1c-4478-9ae8-a5721736883e` |
| m3 | q43 | `ff694970-9f98-46e8-a225-d9c44182284d` |
| m3 | q44 | `09afdd21-b8f9-48d7-9fb4-3ad8845201b8` |
| m4 | q3 | `596613f3-3a9a-4157-b248-31ee8a2a57a0` |
| m4 | q5 | `ee1dc519-131f-41bc-8630-e892d36f924c` |
| m4 | q6 | `51af1573-68b8-4e8e-86d2-4f49b82c6346` |
| m4 | q7 | `77d1d164-4f0e-4717-90d1-9edde1b80cb3` |

Thirty-five in m3, four in m4. They are a cutting job, not a load: the figures do not exist yet.

## m1 is 42 of 44, and the two are not the same kind of gap

Measured 20 Dec 17:09 against the bank: **`2026-physics:m1` holds 42 numbers, and q18 and q34 have no row under any id.** They are outside the m3-m9 batch that was closed tonight and are recorded here so the next agent finds them in the record rather than rediscovering them.

- **m1 q18** - no row, no hold, no crop. Unexplained: nothing in the batch's files mentions it.
- **m1 q34** - no row, no hold, no crop. Same.

Two numbers in one paper is the kind of gap that gets found three times. Neither is built, and neither should be built from a guess: the m1 paper has to be read the way m6 q34 was.

## Held for a missing figure, 20 Dec 17:11

40 physics rows that were `needs_figure = true`, carried no figure, and whose status said servable are now `held` with `hold_reason = figure_missing`. 28 of them were reaching students because their text does not name a figure and `has_figure` was false, so neither of `isPrintable`'s figure gates caught them.

They return to servable one row at a time, each with a crop verified against its page. What they need:

- **2025 m3 (35 rows) and m4 (4 rows)** - no crop set exists for any of them. Needs the 2025 m3 and m4 papers.
- **Emtehan ch1:l1 (13 rows)** - no crops cut. Needs the Emtehan pages.
- m8 q42 is now a held row with its figure attached; it is a defective item, not a missing crop.

## The ledger for held-for-figure rows (updated 20 Dec 17:16)

Every row held for a missing figure is in the bank as `answer_status = held` with `hold_reason` starting `figure_missing`. A row comes back by having a crop attached and being returned to its previous status, and that return gets recorded here.

| group | held for a missing figure | needs |
|---|---|---|
| physics 2026 m3-m9 + Emtehan | 129 held in subject | 2025 m3/m4 papers (39), Emtehan pages |
| chemistry | 166 held in subject | Emtehan pages, and the 7 derived tonight |
| biology | 139 held in subject | its own crop set |

Counts are per subject, not per reason: `hold_reason` distinguishes `figure_missing` from `item_defect`, `key_not_captured` and the rest. **The number that must return to zero is "servable rows that need a figure and have none", which is 0 as of 17:16.**

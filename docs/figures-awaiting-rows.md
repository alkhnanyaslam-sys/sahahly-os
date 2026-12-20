# Questions the bank has no row for, with the crop already cut

Worklist for whoever ingests these papers. **No row exists for any of these in either id space** - `paper_ref` (`mN/qN`) and `bank_row_id` (`2026-physics:mN:qN`) both return zero - measured, not inferred.

Do not create these rows as a side effect of a figure load. A row invented to receive a crop is a question nobody wrote.

| paper | question | printed page | crop in bucket `question-figures` | note |
| --- | --- | --- | --- | --- |
| m6 | q34 | 16 | `2026-physics-figures/2026-m6-q34.png` | crop ready |
| m6 | q45 | — | none cut | no crop yet |
| m7 | q45 | — | none cut | no crop yet |
| m8 | q42 | 23 | `2026-physics-figures/2026-m8-q42.png` | crop ready; wrongly marked `not_needed` on the first read |
| m9 | q45 | 26 | `2026-physics-figures/2026-m9-q45.png` | crop ready |
| m9 | q46 | 26 | `2026-physics-figures/2026-m9-q46.png` | crop ready |

**Six printed questions.** m8 q45 and q46 are essays with no figure, so no crop is owed for them.

`2026-m6-q46.png` also exists in the m6 map and on disk, but **m6's paper stops at 45** - that entry is a map artefact, not a printed question, and no row should be built for it.

## Not a coverage question: duplicate rows in m3 and m4

m3 holds 86 rows across 44 distinct `paper_ref` values and m4 holds 84 across 44 - about forty references each carry two rows. That is why a figure load keyed on `paper_ref` must refuse an ambiguous match instead of taking the first row it finds: a figure attached to the wrong one of a duplicate pair makes a wrong row look finished, and nothing downstream can see it.

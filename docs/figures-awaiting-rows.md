# Figures cut for questions the bank has no row for

Every paper below has 46 questions (m6 and m7 have 45). The bank holds fewer rows than the paper holds questions, and the missing ones are the items that were never built — not rows that went wrong. Where a crop already exists it is listed here so that whoever builds the row does not cut the figure again.

| paper | question | printed page | crop in bucket (`question-figures`) | row exists |
| m6 | q34 | 16 | `2026-physics-figures/2026-m6-q34.png` | no |
| m6 | q45 | — | none cut | no |
| m7 | q45 | — | none cut | no |
| m8 | q42 | 23 | `2026-physics-figures/2026-m8-q42.png` | no |
| m9 | q45 | 26 | `2026-physics-figures/2026-m9-q45.png` | no |
| m9 | q46 | 26 | `2026-physics-figures/2026-m9-q46.png` | no |

m8 q45 and q46 are essays with no figure, so no crop is owed for them. `2026-m6-q46.png` exists in the m6 map and on disk, but **m6's paper stops at 45** — that entry is a map artefact, not a missing question, and no row should be built for it.

**Do not create these rows as a side effect of a figure load.** A row invented to receive a crop is a question nobody wrote. They are an ingestion job, and the figures are already waiting for it.

## Not the same thing: duplicate rows

m3 holds 86 rows across 44 distinct `paper_ref` values and m4 holds 84 across 44 — about forty references each carrying two rows. That is a duplicate-row question, not a coverage question, and it is why a figure load keyed on `paper_ref` must refuse an ambiguous match rather than pick the first row it finds: attaching a figure to the wrong one of a duplicate pair makes a wrong row look finished.

# Figures in the student quiz: the surface is built, the gate is still shut

**State at 20 Dec, 23:55.** The quiz surface can carry a figure and draw it. It still never
receives one, because the two `isPrintable(row, false)` calls that select quiz questions are
untouched on purpose. **Nothing a student sees changed tonight.**

## The four sites that make it possible

1. **`src/app/api/student/quiz/generate/route.ts`** — the bank select already read `figures`
   off the row and dropped them. `publicQuestions` now stores the paths
   (`figures: [{ path }]`), not URLs, next to the question.
2. **`src/app/api/student/quiz/[id]/route.ts`** — `servedQuestions()` signs those paths on
   every open (`start`, and a resume of an in-progress session). **Signing at open time, not
   at session creation:** a signed URL lives one hour, so a quiz created at night and opened
   in the morning would carry dead links, and the student who sees that is the slow one, not
   the fast one.
3. **`src/app/student/quiz/[id]/page.tsx`** — a `FigureBlock` under the stem, and the same
   block in the in-page review, re-signed at submit so a long session does not review against
   expired URLs.
4. **`src/app/student/quiz/[id]/result/page.tsx`** — the server-rendered result page is the
   second review screen; it signs for itself and draws the same block.

Shared code: `src/lib/quiz-figures.ts` (`figurePathsOf`, `figurePathsInQuestions`,
`signFigurePaths`, `figuresFor`).

**A figure that cannot be signed is not drawn as nothing.** If a row declares a figure and
none of its paths sign (the object was deleted from `question-figures`), the question says
«شكل السؤال مش متاح دلوقتي» instead of printing a question about a drawing the student
cannot see.

**Measured 20 Dec, 23:53: every referenced crop exists.** 979 distinct paths are named by
bank rows and all 979 resolve to an object in the bucket (1,934 objects there), so no row in
the bank is currently pointing at a missing crop. The message is a guard for the next crop
that goes missing, not a fix for a live defect - and the number that used to be quoted here,
27, was measured before the re-check that restored those rows and is stale.

## The flip, and its condition

Two lines, and they are the whole of the risk:

- `src/app/api/student/quiz/generate/route.ts` — `.filter((row) => isPrintable(row, false).ok)`
- `src/lib/student-track.ts` — `isPrintable(row, false)`

They stay as they are until **a real quiz, on the live build, containing a figure row, has
been screenshotted with the drawing under the stem at full size.** Then they flip, in their
own commit, whose message states that condition — so whoever finds that commit knows the
delay was a gate and not an oversight.

What the flip is worth, measured 20 Dec: the student pool goes from **6,291** servable rows
to **7,048** — 757 rows that carry a figure object and print only when figures are allowed.
The student-facing subject counts move with it, because `student-track` is where they are
counted.

## The 154 rows the paper pool keeps out — a per-row job, not a filter

The paper route's pool excludes every `needs_figure = true` row in SQL
(`src/app/api/teacher/bank/paper/route.ts`, `.or("needs_figure.is.null,needs_figure.eq.false")`)
under a comment that says the paper does not draw a figure — which stopped being true when
the paper started drawing them.

Measured against the live bank, 20 Dec 23:52:

| | rows |
|---|---|
| bank | 7,938 |
| `needs_figure = true` | 621 |
| of those, carrying a crop | 160 |
| of those, otherwise pool-eligible | **154** |

By subject: physics 102, chemistry 20, geology 16, geography 10, maths 7, history 5.

**These stay out on purpose.** On a row that already carries a crop, `needs_figure = true`
most likely means the drawing the question turns on is not the one that was cut — the
`stem_figure_missing` class, where an option crop is attached and the stem's own drawing is
not. Admitting them without looking is how a paper prints half a figure. If they come in, it
is 154 page looks, not a deleted condition.

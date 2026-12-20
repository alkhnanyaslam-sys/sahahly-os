# The option LaTeX backlog, and the converter that closes it

**The rule.** `src/lib/question-bank-paper.ts` (`isPrintable`) refuses any MCQ option that matches NOTATION (`^ × ÷ √`, superscripts, subscripts, `10-`) unless `options_latex[i]` holds a non-empty LaTeX copy. A row without it loads, counts, and can never print.

**Why it was empty across whole batches.** Every emtehan loader so far wrote `options`, `correct_index` and `printed_answer` and never `options_latex`. The publisher's convention is consistent across lessons; the gap was one field the loader never filled. Measured 20 Dec: **84 rows had at least one blocked option, and 45 of them were otherwise finished** - notation was the only thing stopping them printing.

**Closed 20 Dec.** 37 converted mechanically, 8 by hand, then 30 more bank-wide through `scripts/latex-options.py`. **No otherwise-servable row in the bank is blocked by notation any more.** The 39 rows that still carry a blocked option are blocked by a second thing anyway (17 answer status, 16 no model answer, 6 needs_figure).

## The converter: `scripts/latex-options.py`

    ENV_FILE=.env.local python3 scripts/latex-options.py --batch batch.jsonl          # dry run
    ENV_FILE=.env.local python3 scripts/latex-options.py --batch batch.jsonl --apply
    ENV_FILE=.env.local python3 scripts/latex-options.py --bank --apply               # whole bank

It converts the shapes it recognises and **refuses the rest rather than guessing**, listing the option that stopped it. Three checks run before anything is written:

1. **Faithfulness** - every Arabic token in the plain option must appear in the LaTeX (the gate's own rule).
2. **Digit sequence by value** - digits in the plain option and in the LaTeX must match in order, after normalising superscripts, subscripts and Arabic-Indic digits. **Comparing code points reports false mismatches:** `H₂O` carries U+2082 while the LaTeX writes `2`, and `10⁻³` carries U+207B U+00B3 while the LaTeX writes `10^{-3}`.
3. **A rendered katex inspected by eye** - the only check that sees what a student sees. It caught two defects the first two could not: `\ce{}` printing as red literal commands where mhchem is not registered, and a unit outside the math span landing on the wrong side of the number in RTL.

## What it will not do

- **It will not convert a decimal comma to a point silently.** Where it did (`2,5` to `2.5`, three moe rows), the conversion is recorded in `check_note` and `quality_flags.options_latex_note` on the row: value preserved, glyph changed deliberately.
- **It will not touch the gate.** The gate is the rule about what may print; weakening it to make rows print would solve the problem by deleting the check.
- **It will not invent notation.** `NO2⁻` becomes `$NO2^{-}$`, not `$NO_2^{-}$`: the source wrote the 2 full-size and the copy keeps it that way.

## Nine rows still need a human

All nine carry OCR-damaged option text (`× × × × )B (into page`, `c = 3 × 10 m/s` with the exponent lost). Converting them would put a well-formed formula around a damaged value, which is worse than leaving them blocked.

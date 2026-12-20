# Comparing an answer to its option: three rules, three answers

Written 2026-12-21 after three defects of the same shape were found by hand in
one night, each needing a different comparison. Applying the wrong rule to the
right field produces either a pile of false defects or a real one that never
fires. The rule follows the field, not the bank.

## 1. English options: exact string, nothing normalised

The hyphen **is** the item. جيم's vocabulary and punctuation questions ask a
student to choose between «top of the range», «top-of-the-range» and
«top of-the-range». Collapsing punctuation or case finds 57 duplicate-option
"defects" across the English bank; comparing exact strings finds 2, and both
are real: U4:P2:test-yourself:q34 and U6:P1:vocab-cp3:q4.

So: exact string equality, no trimming beyond whitespace at the edges, no case
folding, no punctuation stripping.

## 2. Answer text against the page: normalise before comparing

Word order, diacritics, Arabic letter variants (أ إ آ → ا, ة → ه, ى → ي),
superscript versus plain digits and spacing are not the answer. Comparing the
option a key letter points at against the row's own answer text, normalised
this way, turns 81 candidates into 18 real ones.

So: normalise both sides (diacritics, tatweel, letter variants, superscript
digits, minus signs, word order, internal spaces) and compare; only what
survives is a candidate.

## 3. Answer text against its own option: substring or superset

The same answer is often written in two registers - «لوحة (د): منظر أمامى» in
one field and a full anatomical description in the other. Neither is wrong and
neither equals the other. A guard that demands equality flags every one of
them; a guard that demands only that one contain the other, or that they share
their substance, flags the real drift.

So: pass when either string is a substring of the other after case folding;
flag otherwise. On this bank that guard fires 37 times, of which 19 are the
wording class above and 18 are real drift.

## Why answer text drifts at all

`model_answer` is the only field on a row that is written by hand while the
options are corrected from the page. Every time an option is fixed against the
page, the answer text beside it can be left describing the old option. That is
how biology-tafawwoq ch01:q12 came to hold a stale copy of a corrected option.

The guard belongs in the loader: a row whose answer text and whose answered
option do not contain one another is refused or held, never written silently.

## A net that does not move is not a statement about a single row

Two counts were read as claims about one row tonight and both readings were
wrong in the same way.

The first: a row was bound a figure, printable stayed 6,974 and servable stayed
6,310, and the unchanged pair was read as "the row was serving and still is".
It was not serving before or after - it sat in the figure bucket, and the pair
was equally consistent with that. A total that holds still says the pool is the
same size, nothing about any member of it.

The second: a predicate for "options that are bare identifiers" used `[0-9]`
to mean "contains a digit". Arabic-Indic digits are not `[0-9]`, so «٢٤»
counted as an identifier and the query returned 937 rows. The 937 measured the
predicate's alphabet, not the bank. It was reported as such, which is the only
reason it did no harm.

So: to learn something about a row, measure that row. To learn something about
a class, state the predicate's alphabet and check it against the data's, not
against the character class that was convenient. And when a total does not
move, the finding is "this test cannot see the difference", never "there is no
difference".

The corollary for reporting: a count and its breakdown are one statement. When
they disagree, the breakdown is the finding.

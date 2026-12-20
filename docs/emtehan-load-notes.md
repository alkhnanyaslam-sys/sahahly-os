# Emtehan physics: notes the loader must carry

Facts established by reading the printed page. Each one belongs to a row that does not exist yet, so it lives here until the row is created.

## printed 14 of ch2 l2 belongs on page 141

Page 140 prints numerals 10, 11, 12, 13 - four items. Page 141 prints 14, 15, 16. The ingest file lists five rows for page 140 (10-14), which is one more than the page prints. **When the block loads, the row for printed 14 is created with `source_page = 141`, not 140**, and its note says so. Source: cropper's printed-numeral offset table (37 pages, read at 2.6x).

## printed 15 of ch1 l1 was never built

Page 11 prints numerals 11 to 17 - seven items - and the bank holds seven rows on that page: q11p1, q11p2, q12, q13, q14, q16, q17. Item 11 is split into two rows and **printed 15 has no row at all**. The page's count matches the row count for the wrong reason.

**A count that matches is not a set that matches.** Somebody should build printed 15; nobody should read page 11 as complete because seven equals seven.

## qno is a lesson sequence, not the printed numeral

On pages 10, 139, 152 and 157 the bank's numbering runs +1 ahead of the printed numerals; on 21 and 22 it runs +10 (bank 64-68 against printed 74-78, bank 69-77 against printed 79-87). The rows are not wrong - `qno` is a reading-order sequence - but nothing in the bank records which numbering a number belongs to, so any cross-reference by numeral must use the cropper's offset table, which lives as a file with a hash.

A `printed_numeral` column would be the clean fix. It is additive and nullable, and it is deliberately **not** added tonight: a column one agent can fill for one book is a column that sits empty and invites trust. Add it when there is a plan to fill it for every book.

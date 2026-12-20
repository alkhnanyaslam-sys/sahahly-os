-- 041: the PDF page a ministry row's source page was read from.
--
-- The ministry papers are cited by printed page; the PDF carries a +2 offset on
-- papers 16, 17, 20 and 21. Storing both keeps the printed page (what a teacher
-- sees) and the PDF page (what anyone re-reading the file needs) without one
-- overwriting the other. Additive and nullable: no backfill, no default, and no
-- existing row changes meaning until a row is written with a value.
alter table question_bank add column if not exists source_paper_pdf_index int;
comment on column question_bank.source_paper_pdf_index is
  'The PDF page the row''s source was read from, where it differs from the printed page.';

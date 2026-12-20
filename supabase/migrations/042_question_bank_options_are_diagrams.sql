-- 042: a row whose options are pictures, described in words.
--
-- Some questions print four drawings as their options. The bank stores the
-- description of each drawing in `options`, because that is all a text column
-- can hold, and nothing in the row says the descriptions stand for images.
-- A reader then treats the text as the option itself. Additive and nullable:
-- null means the row predates the column, true means the options are diagrams.
alter table question_bank add column if not exists options_are_diagrams boolean;
comment on column question_bank.options_are_diagrams is
  'True when the printed options are drawings and `options` holds their descriptions.';

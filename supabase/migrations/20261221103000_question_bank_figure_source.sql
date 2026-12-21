-- مصدر وصف الشكل على صف السؤال.
-- printed_page = اتقرا من صفحة الكتاب نفسها · transcribed_description = وصف
-- مكتوب قراه موديل · none = مفيش شكل. وnull = محدش يعرف، وده الحالة الصادقة
-- للصفوف الموجودة قبل العمود (مفيش backfill بقرار 21 ديسمبر).
alter table if exists public.question_bank
  add column if not exists figure_source text;

alter table if exists public.question_bank
  drop constraint if exists question_bank_figure_source_check;

alter table if exists public.question_bank
  add constraint question_bank_figure_source_check
  check (figure_source is null or figure_source in ('printed_page','transcribed_description','none'));

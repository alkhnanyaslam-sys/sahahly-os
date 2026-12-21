-- تراجع عن 045.
begin;
drop table if exists public.contest_generated;
alter table public.contest_uploads
  drop column if exists extracted_at,
  drop column if exists extracted_chars,
  drop column if exists text_state,
  drop column if exists extracted_pages,
  drop column if exists extracted_text;
commit;

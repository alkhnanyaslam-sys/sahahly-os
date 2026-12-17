-- المصدر القصير: صفحة واحدة أو نص من كام سطر مش هتطلع ملخصًا طويلًا،
-- والصفحة تقول للطالب كده بدل ما الملخص يبان ناقص أو يتضخّم بالحشو.
begin;

alter table public.student_summaries
  add column if not exists source_short boolean not null default false;

alter table public.teacher_summaries
  add column if not exists source_short boolean not null default false;

commit;

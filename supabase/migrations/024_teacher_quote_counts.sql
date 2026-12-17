-- عدّ الاقتباسات للمدرس كمان: الطالب شايف كام اقتباس اتأكد منه،
-- والمدرس اللي بيقرر يدرّس من الملخص محتاج السطر ده أكتر منه.
begin;

alter table public.teacher_summaries
  add column if not exists verified_quotes integer not null default 0;

alter table public.teacher_summaries
  add column if not exists dropped_quotes integer not null default 0;

commit;

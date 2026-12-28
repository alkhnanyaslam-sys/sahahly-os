-- مصدر الملخص الصريح: موضوع فقط / نص / ملف / بنك.
--
-- اسم الموضوع وحده بقى كافيًا لتوليد فوري للمدرس والطالب، ورفع ملف أو
-- لصق نص اختياري لا إلزامي. بلا مصدر من المستخدم، التوليد بيتأرّض
-- بمادة موثّقة من بنك الأسئلة قدر الإمكان. الوسم لازم يتحفظ بصدق:
--   topic: موضوع فقط، بلا مصدر مرفق وبلا مادة بنك كافية.
--   text:  نص لصقه صاحبه (المدرس من زمان، والطالب من الهجرة دي).
--   file/material: ملف رفعه صاحبه.
--   bank:  مادة موثّقة من بنك أسئلة نظملي عن الموضوع.
-- القيود القديمة (021) كانت بترفض topic/bank للمدرس وtext/bank
-- للطالب، فالتوليد الجديد كان هيقع عند الحفظ.

begin;

do $$
declare
  c record;
begin
  for c in
    select conname, conrelid::regclass as tbl
    from pg_constraint
    where conrelid in ('public.student_summaries'::regclass, 'public.teacher_summaries'::regclass)
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%source_kind%'
  loop
    execute format('alter table %s drop constraint %I', c.tbl, c.conname);
  end loop;
end $$;

alter table public.student_summaries
  add constraint student_summaries_source_kind_check
  check (source_kind in ('material', 'topic', 'text', 'bank'));

alter table public.teacher_summaries
  add constraint teacher_summaries_source_kind_check
  check (source_kind in ('file', 'text', 'topic', 'bank'));

commit;

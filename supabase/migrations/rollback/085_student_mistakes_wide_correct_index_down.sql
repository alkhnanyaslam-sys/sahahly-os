-- تراجع 085: يرجّع قيد correct_index إلى 0..3.
-- بيرفض لو فيه أخطاء محفوظة باختيار صح أكبر من 3، حتى لا تضيع بيانات.

begin;

do $$
begin
  if exists (select 1 from public.student_mistakes where correct_index > 3) then
    raise exception 'student_mistakes has correct_index > 3 rows; refusing rollback';
  end if;
end $$;

alter table public.student_mistakes
  drop constraint if exists student_mistakes_correct_index_check;

alter table public.student_mistakes
  add constraint student_mistakes_correct_index_check
  check (correct_index >= 0 and correct_index <= 3);

commit;

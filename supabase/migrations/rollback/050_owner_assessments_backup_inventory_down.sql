-- تراجع 050 — يرفض لو فيه تقييمات مالك محفوظة (حذفها ممنوع).
-- لو ظهر الرفض: أرشف/انقل تقييمات المالك يدويًا بقرار مالك صريح أولًا.

begin;

do $$
begin
  if exists (select 1 from public.assessments where owner_id is not null) then
    raise exception 'rollback refused: owner assessments exist; resolve them explicitly first';
  end if;
end $$;

drop function if exists public.backup_table_inventory();

drop index if exists public.assessment_questions_bank_idx;
alter table public.assessment_questions
  drop column if exists bank_question_id;

drop index if exists public.assessments_owner_idx;
alter table public.assessments
  drop constraint if exists assessments_owner_no_group_check,
  drop constraint if exists assessments_teacher_xor_owner_check,
  drop column if exists published_at,
  drop column if exists owner_status,
  drop column if exists owner_id;

alter table public.assessments
  alter column teacher_id set not null;

commit;

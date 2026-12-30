-- تراجع 086: حذف عمود شرح سؤال التقييم — بيرفض لو فيه شروح
-- محفوظة فعلًا حتى لا تضيع بصمت.

begin;

do $$
begin
  if exists (
    select 1 from public.assessment_questions
    where explanation is not null and btrim(explanation) <> ''
  ) then
    raise exception '086 rollback refused: assessment_questions.explanation has saved explanations';
  end if;
end $$;

alter table public.assessment_questions
  drop column if exists explanation;

commit;

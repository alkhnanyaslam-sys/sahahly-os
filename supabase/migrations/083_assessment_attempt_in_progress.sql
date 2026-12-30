-- Timed electronic assessments create an in_progress attempt when the
-- student enters their code and starts, before final submission.
begin;

alter table public.assessment_attempts
  drop constraint if exists assessment_attempts_status_check;

alter table public.assessment_attempts
  add constraint assessment_attempts_status_check
  check (status in ('in_progress', 'submitted', 'approved'));

commit;

-- تراجع عن 046.
begin;
drop function if exists public.contest_prize_progress(uuid);
drop function if exists public.contest_register_new_questions(uuid, uuid, text[]);
drop table if exists public.contest_question_fingerprints;
alter table public.contest_participants drop column if exists new_questions_count;
alter table public.contests drop column if exists prize_threshold;
drop function if exists public.contest_normalize_question(text);
commit;

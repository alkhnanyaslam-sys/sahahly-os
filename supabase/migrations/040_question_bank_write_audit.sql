-- 040: make a write to question_bank attributable.
--
-- Three agents write this table and one measures it. A printable count that
-- moved between two readings with no write of mine in between could not be
-- attributed to anything, and the honest answer was "I don't know". Additive
-- and nullable only: nothing is backfilled, and a row written before this
-- migration reads null for both columns, which is true information.

alter table public.question_bank add column if not exists updated_at timestamptz;
alter table public.question_bank add column if not exists updated_by text;

create or replace function public.question_bank_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists question_bank_touch_updated_at on public.question_bank;
create trigger question_bank_touch_updated_at
  before update on public.question_bank
  for each row
  execute function public.question_bank_touch_updated_at();

-- مراجعة أخطاء الطالب + حدّ معدّل دائم.

begin;

-- إعادة الأسئلة التي أخطأ فيها الطالب: كم مرة أصاب بعدها، ومتى رآها آخر مرة.
alter table public.student_mistakes
  add column if not exists times_right integer not null default 0,
  add column if not exists last_seen_at timestamptz not null default now();

create index if not exists student_mistakes_due_idx
  on public.student_mistakes (user_id, last_seen_at);

-- عدّاد حدّ معدّل دائم (لا يعتمد على ذاكرة العملية، فيصمد على Vercel).
-- ملاحظة: usage_counters غير مناسب هنا لأنه مفتاحه (teacher_id, month, metric).
create table if not exists public.rate_limit_hits (
  bucket text not null,
  subject_key text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (bucket, subject_key, window_start)
);

create index if not exists rate_limit_hits_window_idx
  on public.rate_limit_hits (window_start);

alter table public.rate_limit_hits enable row level security;

create or replace function public.bump_rate_limit(
  p_bucket text,
  p_key text,
  p_window_seconds integer,
  p_max integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits integer;
begin
  insert into public.rate_limit_hits (bucket, subject_key, window_start, hits)
  values (p_bucket, p_key, v_window, 1)
  on conflict (bucket, subject_key, window_start)
  do update set hits = public.rate_limit_hits.hits + 1
  returning hits into v_hits;

  return v_hits <= p_max;
end;
$$;

revoke all on function public.bump_rate_limit(text, text, integer, integer) from public;
grant execute on function public.bump_rate_limit(text, text, integer, integer) to anon, authenticated;

commit;

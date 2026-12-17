-- ردّ محاولة من العدّاد لما التوليد نفسه يفشل.
-- نفس معادلة النافذة اللي في bump_rate_limit بالحرف، والتحديث جملة واحدة:
-- مفيش مهمة تعويض بتشتغل بعدين وتخمّن، ومفيش صف ممكن يفضل ناقص أو زايد.

begin;

create or replace function public.refund_rate_limit(
  p_bucket text,
  p_key text,
  p_window_seconds integer
)
returns integer
language plpgsql
security definer
as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits integer;
begin
  update public.rate_limit_hits
     set hits = greatest(hits - 1, 0)
   where bucket = p_bucket
     and subject_key = p_key
     and window_start = v_window
   returning hits into v_hits;

  return coalesce(v_hits, 0);
end;
$$;

commit;

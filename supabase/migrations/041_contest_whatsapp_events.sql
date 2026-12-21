-- 041_contest_whatsapp_events.sql
-- تسليم رسائل واتساب: الحالة اللي بتيجي من Meta، منفصلة عن طلب الإرسال.
--
-- السبب: «اتقبل عند Meta» مش «اتسلّم». الرسالة بتتحسب ناجحة لما الـ webhook
-- يقول delivered. الجدول ده بيخزن الأحداث كما وصلت، بمفتاح فريد على
-- (wamid, event_type) عشان إعادة إرسال نفس الحدث ما تكررش الأثر.

begin;

-- القيد الحالي على provider_status بيتطبع قبل ما يتشال، ولو تعريفه مختلف عن
-- اللي 040 كتبه، الترحيل بيقف بدل ما يمسح قيمة مش متوقعة بصمت.
do $$
declare
  v_def text;
begin
  select pg_get_constraintdef(c.oid) into v_def
  from pg_constraint c
  join pg_class t on t.oid = c.conrelid
  join pg_namespace n on n.oid = t.relnamespace
  where n.nspname = 'public'
    and t.relname = 'contest_otp_challenges'
    and c.conname = 'contest_otp_challenges_provider_status_check';

  if v_def is null then
    raise notice 'no existing provider_status check: nothing to drop';
    return;
  end if;

  raise notice 'existing provider_status check: %', v_def;

  if v_def not ilike '%pending%' or v_def not ilike '%sent%' or v_def not ilike '%failed%' then
    raise exception 'unexpected provider_status check definition: %', v_def;
  end if;
end $$;

alter table public.contest_otp_challenges
  drop constraint if exists contest_otp_challenges_provider_status_check;

alter table public.contest_otp_challenges
  add constraint contest_otp_challenges_provider_status_check
  check (provider_status in ('pending', 'sent', 'failed', 'delivered'));

create table if not exists public.contest_whatsapp_events (
  id uuid primary key default gen_random_uuid(),
  wamid text not null check (char_length(wamid) between 5 and 200),
  event_type text not null check (char_length(event_type) between 2 and 40),
  recipient text,
  error_code text,
  occurred_at timestamptz,
  payload jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default now(),
  unique (wamid, event_type)
);

create index if not exists contest_whatsapp_events_wamid_idx
  on public.contest_whatsapp_events (wamid, received_at desc);

alter table public.contest_whatsapp_events enable row level security;
-- من غير سياسات: السيرفر فقط.


-- بصمة الملف بتتحسب على السيرفر بعد وصول الجسم، مش من المتصفح.
-- فالصف بيتكتب قبل الرفع بلا بصمة، والبصمة بتتحط بعد الفحص. القيد بيمنع
-- أي حالة تانية غير «اترفع» من غير بصمة.
alter table public.contest_uploads
  alter column sha256_hash drop not null;

-- processing_status مكتوب NOT NULL في 040؛ السطر ده بيأكده بدل ما يفترضه،
-- لأن CHECK بيمرّ على NULL، فصف بقيمتين null كان هيمرّ من غير ما حد ياخد باله.
alter table public.contest_uploads
  alter column processing_status set not null;

alter table public.contest_uploads
  drop constraint if exists contest_uploads_hash_required;
alter table public.contest_uploads
  add constraint contest_uploads_hash_required
  check (
    sha256_hash is not null
    or (processing_status is not null and processing_status = 'uploaded')
  );

commit;

-- ============================================================
-- 042) التحقق بالبريد + الموافقة اليدوية على المشاركين
--
-- القاعدة اللي بيحققها الترحيل ده:
--   * التحقق (بريد أو واتساب) بيثبت ملكية وسيلة التواصل بس.
--   * الموافقة اليدوية من فريق المسابقة هي الباب الوحيد لحالة 'active'.
--   * اللي مش 'active' ما بيرفعش، حتى لو متأكد.
--
-- من غير الترحيل ده، أي حد يعمل حساب ويأكد وسيلة تواصل بيتفعّل لوحده.
-- ============================================================

-- ------------------------------------------------------------
-- 1) قناة التحقق: البريد بجانب واتساب
--    القيد القديم كان بيسمح بـ whatsapp بس، فإدخال صف بقناة email كان
--    هيفشل. بنشيل أي قيد على العمود channel ونحط القيد الجديد بالاسم.
-- ------------------------------------------------------------
do $$
declare
  existing record;
begin
  for existing in
    select conname
    from pg_constraint
    where conrelid = 'public.contest_otp_challenges'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%channel%'
  loop
    execute format(
      'alter table public.contest_otp_challenges drop constraint %I',
      existing.conname
    );
  end loop;
end $$;

alter table public.contest_otp_challenges
  add constraint contest_otp_challenges_channel_check
  check (channel in ('whatsapp', 'email'));

-- ------------------------------------------------------------
-- 2) أعمدة التحقق بالبريد وقرار الموافقة
-- ------------------------------------------------------------
alter table public.contest_participants
  add column if not exists email_verified_at timestamptz,
  add column if not exists approved_at timestamptz,
  add column if not exists approved_by uuid references auth.users (id) on delete set null,
  add column if not exists decision_note text,
  add column if not exists status_changed_at timestamptz;

alter table public.contest_participants
  drop constraint if exists contest_participants_decision_note_check;
alter table public.contest_participants
  add constraint contest_participants_decision_note_check
  check (decision_note is null or char_length(decision_note) <= 500);

-- طابور المراجعة: الأقدم الأول، وكل استعلام بياخد صفوفه من الفهرس ده.
create index if not exists contest_participants_review_idx
  on public.contest_participants (contest_id, participant_status, created_at);

-- ------------------------------------------------------------
-- 3) الحارس: الأعمدة الجديدة محمية زي القديمة
--    مفتاح الخدمة هو اللي بيكتب القرارات. أي دور تاني (الطالب نفسه) ممنوع
--    يغيّر حالة، أو يأكد بريده، أو يكتب قرارًا. النص هو نص 040 بالحرف مع
--    الأعمدة الجديدة، عشان ما يبقاش فيه حارسين مختلفين.
-- ------------------------------------------------------------
create or replace function public.contest_participants_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.contest_request_role() <> 'service_role' then
    if new.user_id <> old.user_id or new.contest_id <> old.contest_id then
      raise exception 'contest_participant_identity_is_immutable';
    end if;
    if new.participant_status <> old.participant_status
       or new.whatsapp_verified_at is distinct from old.whatsapp_verified_at
       or new.email_verified_at is distinct from old.email_verified_at
       or new.approved_at is distinct from old.approved_at
       or new.approved_by is distinct from old.approved_by
       or new.decision_note is distinct from old.decision_note
       or new.status_changed_at is distinct from old.status_changed_at
       or new.center_id is distinct from old.center_id
       or new.whatsapp_number <> old.whatsapp_number then
      raise exception 'contest_participant_protected_columns';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

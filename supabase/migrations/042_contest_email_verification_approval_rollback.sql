-- ============================================================
-- 042) تراجع: إرجاع قناة التحقق لواتساب بس، وشيل أعمدة البريد والموافقة
--
-- تحذير: شيل الأعمدة بيمسح قرارات الموافقة المسجّلة. لو فيه مشاركين
-- اتعملهم approve، خد نسخة من (id, participant_status, approved_at,
-- approved_by) قبل التنفيذ.
-- ============================================================

drop index if exists public.contest_participants_review_idx;

alter table public.contest_participants
  drop constraint if exists contest_participants_decision_note_check;

alter table public.contest_participants
  drop column if exists status_changed_at,
  drop column if exists decision_note,
  drop column if exists approved_by,
  drop column if exists approved_at,
  drop column if exists email_verified_at;

-- الصفوف اللي اتأكدت بالبريد ما كانش لها وجود قبل الترحيل: بنرجعها 'registered'
-- بدل ما تفضل حالة مش مفهومة للنسخة القديمة من الكود.
update public.contest_participants
set participant_status = 'registered'
where participant_status = 'active'
  and whatsapp_verified_at is null;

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
  check (channel in ('whatsapp'));

-- الحارس بيرجع لنص 040 بالحرف.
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
       or new.center_id is distinct from old.center_id
       or new.whatsapp_number <> old.whatsapp_number then
      raise exception 'contest_participant_protected_columns';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

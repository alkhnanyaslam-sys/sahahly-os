-- تراجع عن 041.
begin;
alter table public.contest_uploads drop constraint if exists contest_uploads_hash_required;
-- ملاحظة: لو فيه صفوف بلا بصمة، رجّعها لـ not null هيفشل. امسح صفوف الرفع
-- غير المكتملة قبل التراجع.
alter table public.contest_uploads alter column sha256_hash set not null;
drop table if exists public.contest_whatsapp_events;
alter table public.contest_otp_challenges
  drop constraint if exists contest_otp_challenges_provider_status_check;
-- تحذير: السطر ده بيفشل لو فيه صف بـ provider_status = 'delivered'.
-- امسح أو رجّع الصفوف دي الأول، لأن القيد الأصلي ما كانش بيعرف القيمة دي.
alter table public.contest_otp_challenges
  add constraint contest_otp_challenges_provider_status_check
  check (provider_status in ('pending', 'sent', 'failed'));
commit;

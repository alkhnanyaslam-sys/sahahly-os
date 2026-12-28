-- أمن (2026-12-28): إغلاق تزوير موافقات المسابقة (F-a5edf51a37).
--
-- سياسات 040 كانت تسمح للمشارك المسجّل insert/update موافقاته مباشرة
-- عبر PostgREST بلا حارس أعمدة: يقدر يزوّر granted_at/ip_hash/
-- consent_version/user_agent ويعيد كتابة تاريخ موافقته (أو يمنح نفسه
-- موافقة لم يمنحها أصلًا بتاريخ قديم).
--
-- تدفق التسجيل الشرعي لا يحتاج كتابة المشارك المباشرة إطلاقًا:
-- POST /api/contest/register يكتب الموافقات من الخادم بعميل
-- service_role (contestDb -> createAdminClient)، وهو المسار الوحيد
-- في الكود الذي يكتب contest_consents. لذلك:
--   1) حذف سياستي insert/update للمشارك (القراءة الذاتية تبقى).
--   2) سحب منح insert/update/delete/references/trigger من authenticated
--      وكل منح anon (يبقى select فقط للقراءة الذاتية).
--   3) حارس trigger دفاعي بنفس نمط 065: أي كتابة insert/update
--      بدور authenticated/anon تُرفض حتى لو رجعت سياسة بالغلط.
--      الدالة ليست security definer عمدًا حتى يبقى current_user هو
--      دور الطلب الحقيقي؛ service_role وpostgres غير متأثرين.
-- لا حذف بيانات ولا تغيير أعمدة.

begin;

drop policy if exists contest_consents_own_insert on public.contest_consents;
drop policy if exists contest_consents_own_update on public.contest_consents;

revoke insert, update, delete, references, trigger on public.contest_consents from authenticated;
revoke all on public.contest_consents from anon;

create or replace function public.contest_consents_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') then
    raise exception 'contest consents are written by the platform server only'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists contest_consents_guard_trg on public.contest_consents;
create trigger contest_consents_guard_trg
  before insert or update on public.contest_consents
  for each row execute function public.contest_consents_guard();

commit;

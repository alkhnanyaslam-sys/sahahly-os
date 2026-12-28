-- أمن فوترة (2026-12-28): توثيق حماية أعمدة الاستحقاق في تسلسل الهجرات.
--
-- سياستا teachers_update_own (001) وstudent_profiles_own_update (006)
-- بتسمحا لصاحب الصف يعدّل صفه مباشرة عبر PostgREST. من غير حارس أعمدة،
-- طالب يقدر يحط student_profiles.plan='camp' ومدرس يحط
-- teachers.plan='center' ويفك إيقافه بنفسه — تفعيل مدفوع بلا دفع.
--
-- الحارس ده مطبّق حيًا أصلًا من db/migrations/proposed-2026-12-22-rls-source-books.sql
-- (اتأكد قراءة فقط من pg_policies/triggers بتاريخ 2026-12-28)، لكنه ما
-- دخلش تسلسل supabase/migrations، فأي إعادة بناء من الهجرات كانت هتفقده
-- بصمت. الهجرة دي بتثبّته بنفس الجسم الحي حرفيًا، وتطبيقها على القاعدة
-- الحالية بلا أثر (create or replace + إعادة إنشاء نفس الـtrigger).
-- مسار الخادم (service_role) مش متأثر: الاعتماد والمنح بيكتبوا منه.

begin;

create or replace function public.guard_teacher_sensitive_columns()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if new.id is distinct from old.id
       or new.subscription_status is distinct from old.subscription_status
       or new.is_suspended is distinct from old.is_suspended
       or new.trial_ends_at is distinct from old.trial_ends_at
       or new.plan is distinct from old.plan
       or new.created_at is distinct from old.created_at then
      raise exception 'teacher sensitive columns are managed by the platform'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists teachers_guard_sensitive on public.teachers;
create trigger teachers_guard_sensitive
  before update on public.teachers
  for each row execute function public.guard_teacher_sensitive_columns();

create or replace function public.guard_student_profile_sensitive_columns()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if new.user_id is distinct from old.user_id
       or new.created_at is distinct from old.created_at
       or new.plan is distinct from old.plan then
      raise exception 'student profile sensitive columns are managed by the platform'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists student_profiles_guard_sensitive on public.student_profiles;
create trigger student_profiles_guard_sensitive
  before update on public.student_profiles
  for each row execute function public.guard_student_profile_sensitive_columns();

commit;

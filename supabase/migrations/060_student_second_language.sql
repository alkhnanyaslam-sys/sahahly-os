-- 060: اللغة الثانية للطالب (فرنساوي/ألماني/إيطالي/إسباني/صيني).
--
-- الطالب بيحدد لغته الثانية وهو بيسجل في التأهيل، وبتتحفظ هنا
-- وبتتقفل كالصف/النظام/الشعبة/الترم (058): تغييرها للمالك فقط عبر
-- مسار الخادم الإداري (service_role). additive فقط: عمود جديد قابل
-- للفراغ، لا حذف ولا تعديل أي بيانات قائمة — الطالب الحالي بلا لغة
-- ثانية بيُطلب منه الاختيار عند أول دخول من غير كسر جلسته أو حسابه.
--
-- الترتيب: بعد 058 و059 (تعتمد على دالة/تريجر قفل التأهيل وتوسّعها).

begin;

alter table public.student_profiles
  add column if not exists second_language text
    check (second_language in ('fr', 'de', 'it', 'es', 'zh'));

comment on column public.student_profiles.second_language is
  'اللغة الثانية المختارة عند التسجيل (fr/de/it/es/zh) — مقفولة كالصف بعد التأكيد، تغييرها للمالك فقط (060).';

-- توسيع قفل التأهيل (058) ليشمل اللغة الثانية: بعد ختم القفل، أي
-- كتابة غير service_role ما تقدرش تغيّرها ولا تمسحها. أول اختيار
-- لطالب حالي مقفول الصف وبلا لغة مسموح (من null لقيمة) عشان
-- الترحيل الآمن، وبعده بتتقفل.
create or replace function public.enforce_student_onboarding_lock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') = 'service_role' then
    return new;
  end if;

  if old.onboarding_locked_at is not null then
    if new.onboarding_locked_at is distinct from old.onboarding_locked_at
       or new.system_id is distinct from old.system_id
       or new.stage_id is distinct from old.stage_id
       or new.grade_id is distinct from old.grade_id
       or new.track_id is distinct from old.track_id
       or new.current_term is distinct from old.current_term
       or (old.second_language is not null
           and new.second_language is distinct from old.second_language) then
      raise exception 'student onboarding is locked'
        using errcode = '42501',
              hint = 'بيانات الصف متسجلة ومش بتتغيّر من حساب الطالب.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists student_profiles_onboarding_lock
  on public.student_profiles;
create trigger student_profiles_onboarding_lock
  before update on public.student_profiles
  for each row
  execute function public.enforce_student_onboarding_lock();

commit;

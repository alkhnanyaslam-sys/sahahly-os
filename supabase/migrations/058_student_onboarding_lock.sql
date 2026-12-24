-- 058: قفل بيانات تأهيل الطالب (الصف/النظام/الشعبة/الترم) بعد التأكيد.
--
-- الترتيب: تُطبَّق بعد 049-057 كلها، وبالتحديد بعد 055 لأنها تعتمد على
-- عمود current_term في student_profiles الذي تضيفه 055. لا تُطبَّق قبلها.
-- ملف فقط في هذا الفرع — التطبيق قرار المنسق/المالك بعد مراجعة الهجرات
-- المعلقة، ولا تحذف ولا تعدّل أي بيانات قائمة عدا ختم القفل للملفات
-- المكتملة أصلًا (grade_id موجود، والشعبة موجودة إن كان الصف له شعب).
--
-- لماذا تريجر وليس RLS فقط: سياسة student_profiles_own_update (006)
-- تسمح للطالب بتحديث صفه مباشرة عبر PostgREST، فإخفاء الزر أو فرض
-- الـAPI وحده لا يكفي. التريجر يرفض أي تغيير في حقول التأهيل بعد
-- onboarding_locked_at لأي دور غير service_role (مسار الإدارة/المالك
-- عبر الخادم)، ويرفض أيضًا مسح ختم القفل نفسه من حساب الطالب.
-- الفرض الخادمي في /api/student/profile و/api/student/track شغال
-- قبل تطبيق هذه الهجرة؛ هي طبقة قاعدة البيانات المكملة.

alter table public.student_profiles
  add column if not exists onboarding_acknowledged_at timestamptz,
  add column if not exists onboarding_locked_at timestamptz;

-- ختم القفل للملفات المكتملة القائمة: تأهيلها تم فعلًا قبل هذه الهجرة.
update public.student_profiles sp
set onboarding_locked_at = coalesce(sp.onboarding_locked_at, now())
from public.education_grades g
where g.id = sp.grade_id
  and sp.onboarding_locked_at is null
  and (
    sp.track_id is not null
    or (
      not g.has_tracks
      and not exists (
        select 1 from public.education_tracks t where t.grade_id = g.id
      )
    )
  );

create or replace function public.enforce_student_onboarding_lock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- مسار الخادم الإداري (service_role) هو وحده المستثنى؛ أي جلسة طالب
  -- (authenticated/anon) أو كتابة مباشرة تخضع للقفل.
  if coalesce(auth.role(), '') = 'service_role' then
    return new;
  end if;

  if old.onboarding_locked_at is not null then
    if new.onboarding_locked_at is distinct from old.onboarding_locked_at
       or new.system_id is distinct from old.system_id
       or new.stage_id is distinct from old.stage_id
       or new.grade_id is distinct from old.grade_id
       or new.track_id is distinct from old.track_id
       or new.current_term is distinct from old.current_term then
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

comment on column public.student_profiles.onboarding_locked_at is
  'ختم قفل التأهيل: بعده لا تتغير بيانات الصف/النظام/الشعبة/الترم من حساب الطالب (058).';
comment on column public.student_profiles.onboarding_acknowledged_at is
  'وقت إقرار الطالب بصحة بيانات صفه قبل «ابدأ التعلم» (058).';

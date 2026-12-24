-- 057: استهداف إعلانات المالك (طلاب/مدرسون/نظام/صف/شعبة) + تأكيد أعمدة
-- الملف الدراسي للطالب القابلة للتعديل من لوحة المالك فقط.
--
-- ترتيب التطبيق: بعد 049 (الأدوار/الإعدادات) و050 (اختبارات المالك/النسخ)
-- و052 (الفوترة) و053 (النمو) و054 (الأسعار) و055 (المناهج متعددة الصفوف)
-- و056. لا تُطبَّق قبلها. additive فقط: لا حذف بيانات، لا تغيير BOOKS_GATE،
-- ولا أي بانر ترحيب إعلاني افتراضي (لا صفوف تُزرع هنا إطلاقًا).
-- الواجهة والـAPI يتعاملان بصدق قبل تطبيقها: الاستهداف الجديد يظهر
-- معطّلًا/يرجع 503 برسالة واضحة بدل نجاح وهمي.

begin;

-- ------------------------------------------------------------------
-- 1) broadcasts: توسيع الجمهور من (all|plan) إلى استهداف كامل.
-- ------------------------------------------------------------------
alter table public.broadcasts
  add column if not exists audience_system_id uuid
    references public.education_systems (id) on delete restrict,
  add column if not exists audience_grade_id uuid
    references public.education_grades (id) on delete restrict,
  add column if not exists audience_track_id uuid
    references public.education_tracks (id) on delete restrict;

-- القيود القديمة (003): فحص audience_scope الضمني وفحص الخطة.
alter table public.broadcasts
  drop constraint if exists broadcasts_audience_scope_check,
  drop constraint if exists broadcasts_plan_scope_check,
  drop constraint if exists broadcasts_audience_target_check;

alter table public.broadcasts
  add constraint broadcasts_audience_scope_check check (
    audience_scope in ('all', 'students', 'teachers', 'plan', 'system', 'grade', 'track')
  ),
  -- كل نطاق يحمل هدفه فقط، ولا أهداف زائدة تختلط ببعضها.
  add constraint broadcasts_audience_target_check check (
    (audience_scope in ('all', 'students', 'teachers')
      and plan_id is null
      and audience_system_id is null
      and audience_grade_id is null
      and audience_track_id is null)
    or (audience_scope = 'plan'
      and plan_id is not null
      and audience_system_id is null
      and audience_grade_id is null
      and audience_track_id is null)
    or (audience_scope = 'system'
      and plan_id is null
      and audience_system_id is not null
      and audience_grade_id is null
      and audience_track_id is null)
    or (audience_scope = 'grade'
      and plan_id is null
      and audience_system_id is null
      and audience_grade_id is not null
      and audience_track_id is null)
    or (audience_scope = 'track'
      and plan_id is null
      and audience_system_id is null
      and audience_grade_id is null
      and audience_track_id is not null)
  );

create index if not exists broadcasts_audience_live_idx
  on public.broadcasts (audience_scope, status, starts_at, ends_at);
create index if not exists broadcasts_audience_grade_idx
  on public.broadcasts (audience_grade_id, status, starts_at desc)
  where audience_grade_id is not null;
create index if not exists broadcasts_audience_system_idx
  on public.broadcasts (audience_system_id, status, starts_at desc)
  where audience_system_id is not null;
create index if not exists broadcasts_audience_track_idx
  on public.broadcasts (audience_track_id, status, starts_at desc)
  where audience_track_id is not null;

-- RLS خادمية صارمة: لا وصول مباشر من anon/authenticated إطلاقًا؛
-- القراءة والكتابة عبر خدمة الخادم (service_role) بعد فرض صلاحية المالك.
alter table public.broadcasts enable row level security;
revoke all on table public.broadcasts from anon, authenticated;
grant all on table public.broadcasts to service_role;

-- ------------------------------------------------------------------
-- 2) student_profiles: أعمدة النظام/المرحلة/الصف/الشعبة (007) والسنة/
--    الترم/المنهج (055) — تأكيد idempotent عشان تعديل المالك للملف
--    الدراسي يشتغل حتى لو بيئة ناقصها جزء من 007/055، من غير لمس بيانات.
-- ------------------------------------------------------------------
alter table public.student_profiles
  add column if not exists system_id uuid
    references public.education_systems (id) on delete set null,
  add column if not exists stage_id uuid
    references public.education_stages (id) on delete set null,
  add column if not exists grade_id uuid
    references public.education_grades (id) on delete set null,
  add column if not exists track_id uuid
    references public.education_tracks (id) on delete set null;

-- أعمدة 055 تعتمد على جداولها؛ تُضاف فقط لو الجداول موجودة فعلًا.
do $$
begin
  if to_regclass('public.academic_years') is not null then
    alter table public.student_profiles
      add column if not exists academic_year_id uuid
        references public.academic_years (id) on delete set null;
  end if;
  if to_regclass('public.curricula') is not null then
    alter table public.student_profiles
      add column if not exists curriculum_id uuid
        references public.curricula (id) on delete set null;
  end if;
end $$;

alter table public.student_profiles
  add column if not exists current_term text
    check (current_term in ('term1', 'term2', 'full_year'));

create index if not exists student_profiles_grade_idx
  on public.student_profiles (grade_id)
  where grade_id is not null;
create index if not exists student_profiles_system_grade_idx
  on public.student_profiles (system_id, grade_id)
  where system_id is not null;

-- ------------------------------------------------------------------
-- 3) سجل النشاط: فهرس كيان لتعديلات الملف الدراسي والإعلانات
--    (admin_audit_log موجود من 002؛ الكتابة خادمية فقط).
-- ------------------------------------------------------------------
create index if not exists admin_audit_log_entity_action_idx
  on public.admin_audit_log (entity_type, entity_id, action, created_at desc);

alter table public.admin_audit_log enable row level security;
revoke all on table public.admin_audit_log from anon, authenticated;
grant all on table public.admin_audit_log to service_role;

commit;

-- Sahahly OS — تقييمات باسم مالك المنصة + جرد جداول النسخ الاحتياطي (050)
--
-- تغيير إضافي متوافق خلفيًا:
--   * صفوف المدرسين الحالية لا تتغير إطلاقًا (teacher_id كما هو، owner_id فارغ).
--   * تقييم المالك: teacher_id فارغ + owner_id = platform_admins.user_id.
--   * قيد XOR يمنع صفًا بلا مالك أو بمالكين، وقيد يمنع مجموعة مدرس
--     على تقييم مالك (حتى لا يظهر لطلاب مجموعة عبر استعلام group_id).
--   * RLS الحالية (assessments_tenant: teacher_id = current_teacher_id())
--     لا تطابق صف المالك أبدًا (NULL)، فلا يراه مدرس ولا طالب؛
--     الوصول الوحيد عبر service_role بعد requireApiSuperAdmin في الـAPI.
--   * assessment_questions.bank_question_id: provenance اختياري لسؤال البنك.
--   * backup_table_inventory(): جرد جداول public + أعمدة المفتاح الأساسي
--     + تقدير صفوف، لـservice_role فقط، حتى تشمل النسخة كل جدول حي
--     بدل قائمة ثابتة تنسى جداول جديدة.
--
-- التراجع: supabase/migrations/rollback/050_owner_assessments_backup_inventory_down.sql
-- (يرفض التراجع لو فيه تقييمات مالك محفوظة، حتى لا تضيع بيانات.)

begin;

alter table public.assessments
  add column if not exists owner_id uuid
    references public.platform_admins (user_id) on delete set null,
  add column if not exists owner_status text
    check (owner_status in ('draft', 'published')),
  add column if not exists published_at timestamptz;

-- تقييم المالك بلا مدرس. الصفوف الحالية كلها بمدرس، فلا كسر لأي عقد قائم:
-- كل استعلامات المدرس/الطالب مقيدة بـteacher_id أو group_id، وصف المالك
-- فارغ في الاثنين فلا يظهر فيها.
alter table public.assessments
  alter column teacher_id drop not null;

alter table public.assessments
  drop constraint if exists assessments_teacher_xor_owner_check;
alter table public.assessments
  add constraint assessments_teacher_xor_owner_check check (
    (teacher_id is not null and owner_id is null and owner_status is null)
    or (teacher_id is null and owner_id is not null and owner_status is not null)
  );

alter table public.assessments
  drop constraint if exists assessments_owner_no_group_check;
alter table public.assessments
  add constraint assessments_owner_no_group_check check (
    owner_id is null or group_id is null
  );

create index if not exists assessments_owner_idx
  on public.assessments (owner_id, owner_status, archived_at, created_at desc)
  where owner_id is not null;

-- provenance: سؤال التقييم جاي من أي سؤال في البنك (اختياري، للتدقيق
-- ولإعادة فحص حالة الإجابة قبل النشر). حذف سؤال البنك لا يحذف التقييم.
alter table public.assessment_questions
  add column if not exists bank_question_id uuid
    references public.question_bank (id) on delete set null;

create index if not exists assessment_questions_bank_idx
  on public.assessment_questions (bank_question_id)
  where bank_question_id is not null;

-- جرد حي لجداول public للنسخ الاحتياطي: الاسم + أعمدة PK بالترتيب +
-- تقدير عدد الصفوف من إحصائيات Postgres (reltuples، تقدير لا عدّ كامل،
-- حتى لا نمسح جدولًا ضخمًا لمجرد الجرد). لا يرجّع أي بيانات صفوف.
create or replace function public.backup_table_inventory()
returns table (
  table_name text,
  pk_columns text[],
  estimated_rows bigint
)
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select
    c.relname::text,
    coalesce(
      (
        select array_agg(a.attname::text order by k.ord)
        from pg_index i
        cross join lateral unnest(i.indkey) with ordinality as k(attnum, ord)
        join pg_attribute a
          on a.attrelid = i.indrelid and a.attnum = k.attnum
        where i.indrelid = c.oid and i.indisprimary
      ),
      '{}'::text[]
    ),
    greatest(c.reltuples, 0)::bigint
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind = 'r'
  order by c.relname;
$$;

revoke all on function public.backup_table_inventory() from public, anon, authenticated;
grant execute on function public.backup_table_inventory() to service_role;

-- النسخ الاحتياطي يقرأ بـservice_role فقط؛ جداول كاش قديمة ممنوحة جزئيًا.
-- منح قراءة لـservice_role (الذي يتجاوز RLS أصلًا) لا يفتح شيئًا لأي مستخدم.
grant select on all tables in schema public to service_role;
alter default privileges in schema public
  grant select on tables to service_role;

commit;

-- NAZEMLY OS — أدوار إدارية متدرجة + توصيل إعدادات المنصة (049)
-- ترحيل إضافي متوافق فقط: أعمدة جديدة على platform_admins، ومواءمة
-- قيم platform_settings اللي عمرها ما كانت مقروءة في الكود مع سلوك
-- المنصة الحالي، عشان نشر الكود ما يغيّرش الاسم/التجربة ولا يقفل
-- المنصة أو التسجيل فجأة. المالك يقدر يغيّر أي قيمة بعدها من الإعدادات.
-- لا حذف بيانات، لا تغيير صلاحيات حاليين، لا مالك جديد، BOOKS_GATE لا تُمس.
-- قبل التطبيق: نسخ منطقي للجدولين داخل نفس الترحيل (جداول *_backup_049).

begin;

-- نسخ منطقي قبل أي تغيير (مرة واحدة؛ لو موجود ما بيتكتبش فوقه).
create table if not exists public.platform_admins_backup_049 as
  select * from public.platform_admins;
create table if not exists public.platform_settings_backup_049 as
  select id, platform_name, currency, maintenance_mode, maintenance_message,
         registration_enabled, default_trial_days, require_owner_mfa,
         owner_idle_timeout_seconds, updated_at, updated_by
  from public.platform_settings;

alter table public.platform_admins_backup_049 enable row level security;
alter table public.platform_settings_backup_049 enable row level security;
revoke all on table public.platform_admins_backup_049 from anon, authenticated;
revoke all on table public.platform_settings_backup_049 from anon, authenticated;
grant all on table public.platform_admins_backup_049 to service_role;
grant all on table public.platform_settings_backup_049 to service_role;

-- أعمدة الأدوار: الصفوف الحالية بتفضل من غير دور ومعطّلة (نفس وصولها
-- الحالي: لا شيء، لأن البوابة كانت للمالك بس)، والمالك بياخد دوره صراحة.
alter table public.platform_admins
  add column if not exists role text
    check (role is null or role in
      ('owner', 'admin', 'content_manager', 'reviewer', 'support', 'analyst')),
  add column if not exists is_active boolean not null default false,
  add column if not exists granted_by uuid
    references public.platform_admins (user_id) on delete set null,
  add column if not exists updated_at timestamptz not null default now();

update public.platform_admins as pa
set role = 'owner', is_active = true, updated_at = now()
from auth.users as u
where u.id = pa.user_id
  and lower(u.email) = lower('alkhnanyaslam@gmail.com');

create index if not exists platform_admins_active_role_idx
  on public.platform_admins (role)
  where is_active;

-- مواءمة إعدادات لم تكن مقروءة أبدًا مع السلوك الحالي قبل التوصيل:
-- الاسم الحالي NAZEMLY OS (افتراضي القاعدة القديم Sahahly OS)،
-- التجربة الحالية 7 أيام (افتراضي القاعدة 14)، الصيانة مقفولة
-- والتسجيل مفتوح فعليًا اليوم. أي قيمة مختلفة مقصودة يقدر المالك
-- يرجعها من واجهة الإعدادات بعد النشر، والمواءمة متسجلة في التدقيق.
update public.platform_settings
set platform_name = 'NAZEMLY OS'
where id = 1 and platform_name = 'Sahahly OS';

update public.platform_settings
set default_trial_days = 7
where id = 1 and default_trial_days = 14;

update public.platform_settings
set maintenance_mode = false
where id = 1 and maintenance_mode = true;

update public.platform_settings
set registration_enabled = true
where id = 1 and registration_enabled = false;

insert into public.admin_audit_log (action, entity_type, entity_id, outcome, details)
values (
  'platform.settings.wiring_alignment',
  'platform_settings',
  '1',
  'success',
  jsonb_build_object(
    'migration', '049_admin_roles_platform_settings',
    'note', 'قيم لم تكن مقروءة في الكود وُئمت مع سلوك المنصة الحالي قبل توصيل الإعدادات؛ النسخ المنطقي في platform_settings_backup_049'
  )
);

alter table public.platform_admins enable row level security;
revoke all on table public.platform_admins from anon, authenticated;
grant all on table public.platform_admins to service_role;

commit;

-- تراجع 049: حذف الأعمدة المضافة بس. جداول النسخ المنطقي بتفضل
-- موجودة للمراجعة، وقيم الإعدادات المواءمة ما بتترجعش تلقائيًا
-- (المالك يضبطها من واجهة الإعدادات؛ الأصل في *_backup_049).
begin;

drop index if exists public.platform_admins_active_role_idx;

alter table public.platform_admins
  drop column if exists granted_by,
  drop column if exists updated_at,
  drop column if exists is_active,
  drop column if exists role;

commit;

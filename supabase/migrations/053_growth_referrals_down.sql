-- Rollback 053: إزالة جداول النمو وأعمدة البرومو وباقة الترم غير المفعّلة.
-- تحذير: بيمسح سجلات الإسناد والعمولات — يتنفذ بس بقرار مالك صريح.
begin;
drop table if exists public.growth_commissions;
drop table if exists public.growth_attributions;
drop table if exists public.growth_referral_codes;
alter table public.billing_invoices
  drop column if exists list_amount,
  drop column if exists discount_amount,
  drop column if exists promo_code,
  drop column if exists referral_teacher_id;
delete from public.billing_plans
  where audience = 'student' and code = 'smart' and duration_days = 180
    and is_active = false and is_public = false;
commit;

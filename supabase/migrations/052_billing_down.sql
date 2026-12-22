-- تراجع 052_billing: حذف جداول الفوترة الجديدة بس وعمود إعدادات الدفع.
-- تنبيه: ده بيمسح سجل الفواتير والاشتراكات اللي اتسجلت بعد الترحيل،
-- فما يتنفذش إلا بقرار صريح وبعد نسخة احتياطية. الاستحقاقات والباقات
-- الحالية (account_entitlements / student_profiles.plan / teachers.plan)
-- مش بتتلمس هنا.
begin;
drop table if exists public.billing_events;
drop table if exists public.billing_invoices;
drop table if exists public.billing_subscriptions;
drop table if exists public.billing_plans;
drop sequence if exists public.billing_invoice_seq;
alter table public.platform_settings drop column if exists billing_payment_details;
commit;

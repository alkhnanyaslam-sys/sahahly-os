-- كود إعادة تفعيل الفيديو: المالك وحده يصدره، وفلوسه للمالك،
-- ونسبة مدرس اختيارية مفتوحة يحددها المالك من الإعدادات.
-- Additive فقط: أعمدة جديدة بقيم افتراضية آمنة، بلا حذف أو تعديل بيانات قائمة.

begin;

alter table public.video_settings
  add column if not exists teacher_reactivation_share_pct numeric(5,2) not null default 0
    check (teacher_reactivation_share_pct between 0 and 100);

alter table public.video_reactivation_codes
  add column if not exists teacher_share_pct numeric(5,2) not null default 0
    check (teacher_share_pct between 0 and 100),
  add column if not exists teacher_commission_amount numeric(10,2) not null default 0
    check (teacher_commission_amount >= 0),
  add column if not exists owner_amount numeric(10,2) not null default 0
    check (owner_amount >= 0);

alter table public.video_orders
  add column if not exists teacher_share_pct numeric(5,2) not null default 0
    check (teacher_share_pct between 0 and 100),
  add column if not exists teacher_commission_amount numeric(10,2) not null default 0
    check (teacher_commission_amount >= 0),
  add column if not exists owner_amount numeric(10,2) not null default 0
    check (owner_amount >= 0);

commit;

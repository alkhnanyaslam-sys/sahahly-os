-- نمو المبيعات (22 ديسمبر 2026) — additive فقط: جداول وأعمدة جديدة،
-- بلا حذف ولا تعديل بيانات قائمة. برومو/QR لكل مدرس، إسناد مصدر الطالب،
-- وعمولة تتسجل عند اعتماد دفع فعلي بس (مش عند الطلب).
-- باقة الترم فرضية سعر من استراتيجية المبيعات: بتتبذر غير مفعّلة وغير
-- معروضة، والمالك يفعّلها من لوحته بعد قرار السعر. باقة المادة الواحدة
-- مش بتتبذر لأن الفرض الحالي ما بيقيدش باقة بمادة — قرار منتج منفصل.

begin;

create table if not exists public.growth_referral_codes (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null unique,
  code text not null unique check (code ~ '^[A-Z0-9][A-Z0-9-]{2,23}$'),
  student_discount_percent numeric(5, 2) not null default 20
    check (student_discount_percent between 0 and 90),
  teacher_commission_percent numeric(5, 2) not null default 25
    check (teacher_commission_percent between 0 and 90),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.growth_attributions (
  id uuid primary key default gen_random_uuid(),
  student_user_id uuid not null unique,
  referral_code text,
  teacher_id uuid,
  source text not null default 'direct' check (char_length(source) <= 40),
  utm_campaign text check (utm_campaign is null or char_length(utm_campaign) <= 80),
  created_at timestamptz not null default now()
);
create index if not exists growth_attributions_teacher_idx
  on public.growth_attributions (teacher_id, created_at desc);
create index if not exists growth_attributions_source_idx
  on public.growth_attributions (source, created_at desc);

create table if not exists public.growth_commissions (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null unique,
  teacher_id uuid not null,
  student_user_id uuid not null,
  referral_code text,
  paid_amount numeric(10, 2) not null check (paid_amount >= 0),
  commission_percent numeric(5, 2) not null check (commission_percent between 0 and 90),
  commission_amount numeric(10, 2) not null check (commission_amount >= 0),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'paid', 'cancelled')),
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists growth_commissions_teacher_idx
  on public.growth_commissions (teacher_id, status, created_at desc);

alter table public.billing_invoices
  add column if not exists list_amount numeric(10, 2),
  add column if not exists discount_amount numeric(10, 2) not null default 0,
  add column if not exists promo_code text,
  add column if not exists referral_teacher_id uuid;
create index if not exists billing_invoices_promo_idx
  on public.billing_invoices (promo_code, status, created_at desc)
  where promo_code is not null;

alter table public.growth_referral_codes enable row level security;
alter table public.growth_attributions enable row level security;
alter table public.growth_commissions enable row level security;
revoke all on table public.growth_referral_codes from anon, authenticated;
revoke all on table public.growth_attributions from anon, authenticated;
revoke all on table public.growth_commissions from anon, authenticated;
grant all on table public.growth_referral_codes to service_role;
grant all on table public.growth_attributions to service_role;
grant all on table public.growth_commissions to service_role;

-- فرضية باقة ترم الطالب (399 جنيه / 180 يوم) — غير مفعّلة وغير معروضة
-- لحد قرار إسلام؛ التفعيل من لوحة المالك إدارة الخطط.
insert into public.billing_plans
  (audience, code, name, description, price_amount, duration_days,
   price_on_request, features, is_active, is_public, sort_order)
values
  ('student', 'smart', 'المذاكرة الذكية — ترم', 'فرضية اختبار: ترم كامل بسعر مقدم', 399, 180,
   false, '["كل مزايا المذاكرة الذكية", "مدة ترم كامل (180 يوم)"]'::jsonb, false, false, 25)
on conflict (audience, code, duration_days) do nothing;

commit;

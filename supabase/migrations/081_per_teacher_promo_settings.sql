-- إعدادات برومو لكل مدرس (29 ديسمبر 2026) — additive فقط.
-- الافتراضي العالمي يفضل في billing_plans كما هو (برومو 99/449/199
-- وعمولة 20/60/40)؛ غياب صف إعداد لباقة مدرس = الافتراضي العالمي.
-- المالك وحده يخصص لكل مدرس ولكل باقة (smart شهري/term ترم/camp)
-- خصمًا وعمولة نسبة أو مبلغًا، ويفعّل/يوقف الكود ويحدد تواريخه
-- وحد استخدامه. لقطة الشروط على الفاتورة وقت إنشائها لا تتغير
-- بتغيير الإعدادات بعدها، وصفر العمولة الصريح مقصود ومحترم.
-- كل الجداول/الأعمدة الجديدة خادمية فقط: RLS بلا سياسات عامة.

begin;

create table if not exists public.growth_referral_plan_settings (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers (id) on delete cascade,
  plan_key text not null check (plan_key in ('smart', 'term', 'camp')),
  discount_kind text not null check (discount_kind in ('percent', 'amount')),
  discount_value numeric(12, 2) not null check (
    discount_value >= 0
    and (discount_kind <> 'percent' or discount_value <= 100)
  ),
  commission_kind text not null check (commission_kind in ('percent', 'amount')),
  commission_value numeric(12, 2) not null check (
    commission_value >= 0
    and (commission_kind <> 'percent' or commission_value <= 100)
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (teacher_id, plan_key)
);
create index if not exists growth_referral_plan_settings_teacher_idx
  on public.growth_referral_plan_settings (teacher_id);

alter table public.growth_referral_codes
  add column if not exists valid_from timestamptz,
  add column if not exists valid_until timestamptz,
  add column if not exists usage_limit integer
    check (usage_limit is null or usage_limit > 0);

-- نافذة صلاحية سليمة إن اتحدد الطرفان.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'growth_referral_codes_valid_window_check'
      and conrelid = 'public.growth_referral_codes'::regclass
  ) then
    alter table public.growth_referral_codes
      add constraint growth_referral_codes_valid_window_check
      check (valid_from is null or valid_until is null or valid_until > valid_from);
  end if;
end $$;

-- عدّ استخدام كود مدرس (فواتير برومو مدفوعة + معلّقة) مفهرس بالمدرس.
create index if not exists billing_invoices_referral_teacher_status_idx
  on public.billing_invoices (referral_teacher_id, status)
  where referral_teacher_id is not null and promo_code is not null;

-- لقطة شروط البرومو الموسعة على الفاتورة (commission_amount من 076).
alter table public.billing_invoices
  add column if not exists promo_discount_kind text
    check (promo_discount_kind is null or promo_discount_kind in ('percent', 'amount')),
  add column if not exists promo_discount_value numeric(12, 2)
    check (promo_discount_value is null or promo_discount_value >= 0),
  add column if not exists commission_kind text
    check (commission_kind is null or commission_kind in ('percent', 'amount')),
  add column if not exists commission_value numeric(12, 2)
    check (commission_value is null or commission_value >= 0);

-- عمولة نسبة حتى 100% من المدفوع: وسّع قيد نسبة العمولة المسجلة
-- (كان 0–90 من 053) عشان إدخال عمولة 91–100% ما يفشلش صامتًا.
alter table public.growth_commissions
  drop constraint if exists growth_commissions_commission_percent_check;
alter table public.growth_commissions
  add constraint growth_commissions_commission_percent_check
  check (commission_percent between 0 and 100);

alter table public.growth_referral_plan_settings enable row level security;
revoke all on table public.growth_referral_plan_settings from anon, authenticated;
grant all on table public.growth_referral_plan_settings to service_role;

commit;

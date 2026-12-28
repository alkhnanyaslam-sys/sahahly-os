-- الخطة الهجينة المعتمدة من إسلام 2026-12-28.
-- سعر قائمة حقيقي في billing_plans.price_amount، وسعر إطلاق تأسيسي
-- وسعر برومو أول دفعة وعمولة ثابتة في أعمدة صريحة يديرها المالك.
-- عرض التأسيس له تاريخ وعدد قابلان للإدارة، وبعده سعر القائمة فعلًا.

begin;

alter table public.billing_plans
  add column if not exists launch_price_amount numeric(12,2),
  add column if not exists promo_price_amount numeric(12,2),
  add column if not exists commission_amount numeric(12,2);

alter table public.platform_settings
  add column if not exists founding_offer_enabled boolean not null default true,
  add column if not exists founding_offer_ends_at timestamptz,
  add column if not exists founding_offer_student_cap integer;

alter table public.billing_invoices
  add column if not exists price_kind text,
  add column if not exists founding_lock_until timestamptz;

alter table public.growth_commissions
  add column if not exists eligible_at timestamptz,
  add column if not exists subscription_id uuid,
  add column if not exists cancel_reason text,
  add column if not exists paid_at timestamptz;

update public.growth_commissions
set eligible_at = created_at
where eligible_at is null;

create index if not exists growth_commissions_status_eligible_idx
  on public.growth_commissions (status, eligible_at);
create index if not exists growth_commissions_subscription_idx
  on public.growth_commissions (subscription_id)
  where subscription_id is not null;
create index if not exists billing_invoices_founding_idx
  on public.billing_invoices (audience, status, price_kind)
  where price_kind is not null;

-- ذكية شهري: قائمة 129، إطلاق 109، برومو 99، عمولة 20.
update public.billing_plans
set price_amount = 129, launch_price_amount = 109,
    promo_price_amount = 99, commission_amount = 20, updated_at = now()
where audience = 'student' and code = 'smart' and duration_days <= 31;

-- ترم: قائمة 599، إطلاق 499، برومو 449، عمولة 60.
update public.billing_plans
set price_amount = 599, launch_price_amount = 499,
    promo_price_amount = 449, commission_amount = 60, updated_at = now()
where audience = 'student' and code = 'smart' and duration_days > 31;

-- معسكر: قائمة 249، إطلاق 219، برومو 199، عمولة 40.
update public.billing_plans
set price_amount = 249, launch_price_amount = 219,
    promo_price_amount = 199, commission_amount = 40, updated_at = now()
where audience = 'student' and code = 'camp';

-- عرض تأسيس معلن: أول 500 طالب مدفوع أو حتى نهاية 31 يناير 2027
-- بتوقيت القاهرة، أيهما أول. المالك يقدر يغيّر التاريخ والعدد والتشغيل.
update public.platform_settings
set founding_offer_enabled = true,
    founding_offer_ends_at = timestamptz '2027-01-31 23:59:59+02',
    founding_offer_student_cap = 500,
    updated_at = now()
where id = 1;

commit;

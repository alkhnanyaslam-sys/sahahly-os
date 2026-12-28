-- قرار إسلام 2026-12-28: البرومو دائم لأول دفعة حتى بعد انتهاء
-- عرض التأسيس. المؤقت فقط: سعر الإطلاق بلا كود وتجديد فوج التأسيس
-- المقفل. عدّ 500 بطلاب مميزين وحجز ذري، وعمولة snapshot على الفاتورة.

begin;

alter table public.billing_invoices
  add column if not exists commission_amount numeric(12,2),
  add column if not exists founding_claim boolean not null default false;

-- لقطة عمولة للفواتير القائمة من خطة وقتها الحالي (أقرب متاح تاريخيًا).
update public.billing_invoices i
set commission_amount = p.commission_amount
from public.billing_plans p
where i.plan_id = p.id
  and i.price_kind = 'promo'
  and i.commission_amount is null;

-- الفواتير القائمة بسعر إطلاق/برومو نشأت أثناء العرض فهي حاجزة تأسيس.
update public.billing_invoices
set founding_claim = true
where audience = 'student'
  and status in ('paid', 'pending')
  and price_kind in ('launch', 'promo')
  and amount > 0;

create table if not exists public.founding_offer_claims (
  subject_id uuid primary key,
  invoice_id uuid references public.billing_invoices (id) on delete set null,
  claimed_at timestamptz not null default now()
);

alter table public.founding_offer_claims enable row level security;

insert into public.founding_offer_claims (subject_id, invoice_id, claimed_at)
select distinct on (subject_id) subject_id, id, created_at
from public.billing_invoices
where founding_claim
order by subject_id, created_at
on conflict (subject_id) do nothing;

-- حجز ذري: قفل استشاري داخل المعاملة يمنع تجاوز العدد عند التزامن،
-- والمفتاح الأساسي يمنع عدّ الطالب نفسه أكثر من مرة مهما تعددت طلباته.
create or replace function public.claim_founding_offer(p_subject_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_enabled boolean;
  v_ends timestamptz;
  v_cap integer;
  v_count integer;
begin
  perform pg_advisory_xact_lock(hashtext('nazemly-founding-offer'));
  select founding_offer_enabled, founding_offer_ends_at, founding_offer_student_cap
    into v_enabled, v_ends, v_cap
  from public.platform_settings where id = 1;
  if coalesce(v_enabled, true) = false then return false; end if;
  if v_ends is not null and v_ends <= now() then return false; end if;
  if exists (select 1 from public.founding_offer_claims where subject_id = p_subject_id) then
    return true;
  end if;
  if v_cap is not null then
    select count(*) into v_count from public.founding_offer_claims;
    if v_count >= v_cap then return false; end if;
  end if;
  insert into public.founding_offer_claims (subject_id) values (p_subject_id)
  on conflict (subject_id) do nothing;
  return true;
end;
$$;

revoke all on function public.claim_founding_offer(uuid) from public, anon, authenticated;
grant execute on function public.claim_founding_offer(uuid) to service_role;

commit;

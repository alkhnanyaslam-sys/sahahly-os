-- فوترة المنصة (٢٢ ديسمبر ٢٠٢٦) — additive فقط: جداول وعمود جديد، بلا حذف
-- ولا تعديل على أي جدول قائم. الجداول القديمة plans/subscriptions (002) فاضية
-- ومش موصولة بالكود وبتفضل زي ما هي؛ الفوترة الجديدة في جداول billing_*.
--
-- النموذج: خطط قابلة للإدارة من لوحة المالك (billing_plans) مربوطة بأكواد
-- الباقات اللي الفرض الحالي بيقراها (starter/pro/center للمدرس،
-- free/smart/camp للطالب في plan-limits.ts) — حدود الفرض ما بتتغيرش من هنا.
-- التفعيل كله عن طريق واتساب المنصة بقرار المالك النهائي (لا بوابة دفع):
-- طلب تفعيل pending، المستخدم يكمل على واتساب، والمالك يعتمد أو يرفض،
-- والاعتماد هو اللي بيخلق/يمدّد الاشتراك ويفعّل الاستحقاق الحالي.
-- مفيش بيانات بطاقة بتتخزن إطلاقًا، ومفيش إيراد وهمي: منح المالك فاتورته
-- بمبلغ صفر وطريقة owner_grant ومستبعدة من مجاميع الإيراد.

begin;

create table if not exists public.billing_plans (
  id uuid primary key default gen_random_uuid(),
  audience text not null check (audience in ('teacher', 'student')),
  -- كود الباقة اللي الفرض الحالي يعرفه؛ أكتر من صف لنفس الكود = مدد مختلفة.
  code text not null check (code ~ '^[a-z][a-z0-9_]{1,30}$'),
  name text not null check (char_length(name) between 1 and 80),
  description text check (description is null or char_length(description) <= 500),
  price_amount numeric(10, 2) not null default 0 check (price_amount >= 0),
  currency text not null default 'EGP' check (currency ~ '^[A-Z]{3}$'),
  duration_days integer not null default 30 check (duration_days between 1 and 1095),
  -- السعر بالاتفاق (باقة السنتر): بتتعرض ومش بتتشري من الموقع.
  price_on_request boolean not null default false,
  features jsonb not null default '[]'::jsonb check (jsonb_typeof(features) = 'array'),
  is_active boolean not null default true,
  is_public boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (audience, code, duration_days)
);

create table if not exists public.billing_subscriptions (
  id uuid primary key default gen_random_uuid(),
  audience text not null check (audience in ('teacher', 'student')),
  -- teacher: teachers.id — student: student_profiles.user_id (طالب المنصة).
  subject_id uuid not null,
  plan_id uuid references public.billing_plans (id) on delete set null,
  plan_code text not null,
  status text not null check (status in ('active', 'expired', 'cancelled', 'suspended')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  source text not null default 'manual_payment'
    check (source in ('manual_payment', 'owner_grant')),
  note text check (note is null or char_length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- اشتراك نشط واحد بس لكل حساب: الاعتماد المكرر ما يقدرش يخلق اتنين.
create unique index if not exists billing_subscriptions_one_active_idx
  on public.billing_subscriptions (audience, subject_id)
  where status = 'active';
create index if not exists billing_subscriptions_subject_idx
  on public.billing_subscriptions (audience, subject_id, created_at desc);
create index if not exists billing_subscriptions_status_end_idx
  on public.billing_subscriptions (status, ends_at);

create sequence if not exists public.billing_invoice_seq;

create table if not exists public.billing_invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_number text not null unique
    default ('INV-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.billing_invoice_seq')::text, 6, '0')),
  subscription_id uuid references public.billing_subscriptions (id) on delete set null,
  audience text not null check (audience in ('teacher', 'student')),
  subject_id uuid not null,
  plan_id uuid references public.billing_plans (id) on delete set null,
  plan_code text not null,
  plan_name text not null,
  duration_days integer not null check (duration_days between 1 and 1095),
  amount numeric(10, 2) not null check (amount >= 0),
  currency text not null default 'EGP' check (currency ~ '^[A-Z]{3}$'),
  status text not null default 'pending'
    check (status in ('pending', 'paid', 'rejected', 'cancelled')),
  method text not null default 'whatsapp'
    check (method in ('whatsapp', 'instapay', 'vodafone_cash', 'orange_cash', 'etisalat_cash', 'bank_transfer', 'cash', 'owner_grant', 'other')),
  -- مرجع الدافع كما كتبه (رقم المحفظة/اسم المرسل) ورقم عملية التحويل.
  -- مش بيانات بطاقة ومش أسرار؛ بتساعد المالك يطابق التحويل.
  payer_reference text check (payer_reference is null or char_length(payer_reference) <= 120),
  transfer_reference text check (transfer_reference is null or char_length(transfer_reference) <= 120),
  note text check (note is null or char_length(note) <= 500),
  proof_path text,
  proof_mime text,
  proof_size integer check (proof_size is null or proof_size >= 0),
  proof_uploaded_at timestamptz,
  period_starts_at timestamptz,
  period_ends_at timestamptz,
  reviewed_by text,
  reviewed_at timestamptz,
  review_note text check (review_note is null or char_length(review_note) <= 500),
  -- منع إنشاء نفس الطلب مرتين من إعادة إرسال الشبكة.
  idempotency_key text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists billing_invoices_subject_idx
  on public.billing_invoices (audience, subject_id, created_at desc);
create index if not exists billing_invoices_status_idx
  on public.billing_invoices (status, created_at desc);

create table if not exists public.billing_events (
  id uuid primary key default gen_random_uuid(),
  actor text not null,
  action text not null,
  audience text check (audience is null or audience in ('teacher', 'student')),
  subject_id uuid,
  invoice_id uuid references public.billing_invoices (id) on delete set null,
  subscription_id uuid references public.billing_subscriptions (id) on delete set null,
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists billing_events_created_idx
  on public.billing_events (created_at desc);
create index if not exists billing_events_subject_idx
  on public.billing_events (audience, subject_id, created_at desc);

-- بيانات استلام التحويل اليدوي اللي المالك بيكتبها (InstaPay/محافظ) وبتتعرض
-- للمستخدم المسجل بس وقت طلب الدفع. عمود جديد، وباقي الأعمدة ما بتتلمسش.
alter table public.platform_settings
  add column if not exists billing_payment_details jsonb not null default '{}'::jsonb;

alter table public.billing_plans enable row level security;
alter table public.billing_subscriptions enable row level security;
alter table public.billing_invoices enable row level security;
alter table public.billing_events enable row level security;

revoke all on table public.billing_plans from anon, authenticated;
revoke all on table public.billing_subscriptions from anon, authenticated;
revoke all on table public.billing_invoices from anon, authenticated;
revoke all on table public.billing_events from anon, authenticated;

grant select on table public.billing_plans to anon, authenticated;
grant all on table public.billing_plans to service_role;
grant all on table public.billing_subscriptions to service_role;
grant all on table public.billing_invoices to service_role;
grant all on table public.billing_events to service_role;
grant usage, select on sequence public.billing_invoice_seq to service_role;

drop policy if exists billing_plans_public_active_select on public.billing_plans;
create policy billing_plans_public_active_select on public.billing_plans
  for select to anon, authenticated
  using (is_active and is_public);

-- بذر الخطط الحالية بنفس أسعار pricing.ts المعروضة فعليًا على الموقع.
-- دي إعدادات أسعار مش معاملات: مفيش فاتورة ولا إيراد بيتنشأ هنا.
insert into public.billing_plans
  (audience, code, name, description, price_amount, duration_days, price_on_request, features, sort_order)
values
  ('teacher', 'starter', 'البداية', 'للمدرس الفردي والمجموعات الصغيرة', 350, 30, false,
   '["حتى 150 طالب نشط", "تسجيل الحضور والغياب بالكود", "تصحيح حتى 300 ورقة شهريًا بالنظام"]'::jsonb, 10),
  ('teacher', 'starter', 'البداية — سنوي', 'للمدرس الفردي والمجموعات الصغيرة، سنة كاملة', 3500, 365, false,
   '["حتى 150 طالب نشط", "تسجيل الحضور والغياب بالكود", "تصحيح حتى 300 ورقة شهريًا بالنظام", "شهرين مجانًا مقارنة بالشهري"]'::jsonb, 11),
  ('teacher', 'pro', 'الاحتراف', 'للمدرس المشهور', 1000, 30, false,
   '["حتى 600 طالب نشط", "تصحيح حتى 1,500 ورقة شهريًا بالنظام", "تحليل نقاط الضعف وتقارير شهرية", "أولوية في الدعم الفني عبر واتساب"]'::jsonb, 20),
  ('teacher', 'pro', 'الاحتراف — سنوي', 'للمدرس المشهور، سنة كاملة', 10000, 365, false,
   '["حتى 600 طالب نشط", "تصحيح حتى 1,500 ورقة شهريًا بالنظام", "تحليل نقاط الضعف وتقارير شهرية", "شهرين مجانًا مقارنة بالشهري"]'::jsonb, 21),
  ('teacher', 'center', 'السنتر والمؤسسات', 'للسناتر الكبيرة — السعر بالاتفاق', 0, 30, true,
   '["عدد غير محدود من الطلاب", "سعة تصحيح مفتوحة حسب الاتفاق", "دعم فني مباشر"]'::jsonb, 30),
  ('student', 'free', 'الباقة المجانية', 'للتجربة', 0, 30, false,
   '["تلخيص ملفين PDF مرة واحدة عند التسجيل", "3 كويزات من مذكراتك شهريًا", "كويزات بنك الأسئلة بحد أقصى 2 يوميًا"]'::jsonb, 10),
  ('student', 'smart', 'المذاكرة الذكية', 'لمذاكرة منتظمة على مدار الشهر', 70, 30, false,
   '["تلخيص حتى 8 ملفات PDF شهريًا", "حتى 15 كويز شهريًا من مذكراتك", "كويزات بنك الأسئلة مفتوحة بلا حدود"]'::jsonb, 20),
  ('student', 'camp', 'معسكر التفوق', 'للمراجعة النهائية قبل الامتحان', 120, 30, false,
   '["تلخيص حتى 20 ملف PDF شهريًا", "حتى 40 كويز شهريًا من مذكراتك", "كويزات بنك الأسئلة مفتوحة بلا حدود", "تقارير مستوى أسبوعية"]'::jsonb, 30)
on conflict (audience, code, duration_days) do nothing;

commit;

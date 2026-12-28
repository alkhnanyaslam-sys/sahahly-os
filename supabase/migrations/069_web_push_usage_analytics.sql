-- 069: إشعارات ويب (Web Push) بموافقة المستخدم + تحليلات استخدام مجمّعة
-- تحترم الخصوصية. هجرة إضافية آمنة فقط: لا حذف ولا تغيير أعمدة قائمة.
--
-- - push_subscriptions موجود أصلًا في الإنتاج (فارغ، RLS بلا سياسات =
--   خادمي فقط)؛ هنا ننشئه إن غاب ونضيف تفضيلات الفئات والدور.
-- - مفاتيح VAPID موجودة أصلًا في platform_settings (vapid_public/
--   vapid_private/vapid_subject) وتُقرأ خادميًا فقط؛ لا أسرار في الكود.
--   بديل اختياري: VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY/VAPID_SUBJECT في بيئة
--   الإنتاج تتقدّم على قيم الجدول إن ضُبطت.
-- - usage_daily: عدّادات يومية مجمّعة فقط (يوم × حدث × دور). لا معرّف
--   مستخدم، لا IP، لا User-Agent، لا كوكيز تتبع، لا تتبع عبر المواقع.
-- - push_deliveries: مفتاح منع تكرار الإرسال لنفس الحدث.

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);

alter table public.push_subscriptions
  add column if not exists role text not null default 'student',
  add column if not exists notify_result boolean not null default true,
  add column if not exists notify_homework boolean not null default true,
  add column if not exists notify_announcement boolean not null default true,
  add column if not exists last_seen_at timestamptz not null default now();

create index if not exists push_subscriptions_user_idx
  on public.push_subscriptions (user_id);
create index if not exists push_subscriptions_role_idx
  on public.push_subscriptions (role);

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;

create table if not exists public.push_deliveries (
  dedupe_key text primary key,
  sent_at timestamptz not null default now()
);
alter table public.push_deliveries enable row level security;
revoke all on public.push_deliveries from anon, authenticated;

create table if not exists public.usage_daily (
  day date not null,
  event text not null,
  role text not null,
  cnt bigint not null default 0,
  primary key (day, event, role)
);
alter table public.usage_daily enable row level security;
revoke all on public.usage_daily from anon, authenticated;

-- زيادة عدّاد اليوم (بتوقيت القاهرة) ذرّيًا؛ الخادم فقط يستدعيها.
create or replace function public.increment_usage_daily(p_event text, p_role text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.usage_daily (day, event, role, cnt)
  values ((now() at time zone 'Africa/Cairo')::date, p_event, p_role, 1)
  on conflict (day, event, role) do update set cnt = public.usage_daily.cnt + 1;
$$;

revoke all on function public.increment_usage_daily(text, text) from public, anon, authenticated;
grant execute on function public.increment_usage_daily(text, text) to service_role;

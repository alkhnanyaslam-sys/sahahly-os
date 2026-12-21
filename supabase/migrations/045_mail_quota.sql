-- 045_mail_quota.sql
-- عدّاد رسايل البريد اليومي لكل حساب Gmail، عشان التبديل بين حسابين يبقى أوتوماتيك.
--
-- السبب: جوجل بترفض الإرسال بعد ٥٠٠ مستلم في اليوم على الحساب الشخصي، والرفض
-- بييجي برسالة 550 5.4.5 «Daily user sending limit exceeded». العدّاد هنا بيمنعنا
-- نوصل للرفض أصلًا؛ والرفض نفسه لو حصل (عدّاد بايت أو حساب مستخدم من برّه)
-- بيتصاد ويتعامل معاه في src/lib/mailer.ts.
--
-- الدلالة، مكتوبة هنا عشان محدش يخمّنها بعد كده:
--   day: يوم بتوقيت المحيط الهادي (America/Los_Angeles) مش القاهرة، لأن جوجل
--        بتعدّ بتوقيت المحيط الهادي. يوم جديد = صف جديد = عدّاد من الصفر.
--   account: بريد الحساب اللي بيسجل الدخول على SMTP (مش «الأول» و«التاني»)،
--        عشان لو اتبدلوا الأماكن العدّاد يفضل صح.
--   sent: عدد المستلمين اللي اتبعتوا في اليوم ده (Cc و Bcc بيتحسبوا، زي جوجل).
--
-- fail-open: لو الجدول أو الدوال دي مش موجودة، الإرسال بيكمل عادي (mailer.ts
-- بيتعامل مع الخطأ كـ «مش عارف» ويكمّل). fail-closed على الحد نفسه بس.

create table if not exists public.mail_quota (
  day date not null,
  account text not null,
  sent integer not null default 0 check (sent >= 0),
  updated_at timestamptz not null default now(),
  primary key (day, account)
);

comment on table public.mail_quota is
  'عدّاد المستلمين المرسلين لكل حساب بريد في يوم بتوقيت المحيط الهادي.';
comment on column public.mail_quota.day is
  'اليوم بتوقيت America/Los_Angeles، مش القاهرة.';
comment on column public.mail_quota.account is
  'بريد حساب SMTP اللي بيسجل الدخول، مش ترتيبه.';

-- مفيش وصول مباشر من المتصفح؛ الدوال بس، وبصلاحيات الخدمة.
alter table public.mail_quota enable row level security;
revoke all on table public.mail_quota from anon, authenticated;

-- حجز مكان لرسالة واحدة (أو p_count مستلم) قبل الإرسال.
-- atomic: الحجز والتزويد في نفس البيان، فطلبات متزامنة مش بتعدّي الحد.
create or replace function public.mail_quota_claim(
  p_day date,
  p_account text,
  p_limit integer,
  p_count integer default 1
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sent integer;
begin
  if p_limit is null or p_limit <= 0 then
    return false;
  end if;
  if p_count is null or p_count <= 0 then
    p_count := 1;
  end if;
  if p_count > p_limit then
    return false;
  end if;

  insert into public.mail_quota (day, account, sent, updated_at)
  values (p_day, p_account, p_count, now())
  on conflict (day, account) do update
    set sent = public.mail_quota.sent + p_count,
        updated_at = now()
    where public.mail_quota.sent + p_count <= p_limit
  returning sent into v_sent;

  return v_sent is not null;
end;
$$;

-- رجوع الحجز لما الإرسال فشل لسبب مش حد يومي (شبكة، مصادقة) —
-- عشان ما ناكلش من عدّاد اليوم على رسالة ماوصلتش.
create or replace function public.mail_quota_release(
  p_day date,
  p_account text,
  p_count integer default 1
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.mail_quota
     set sent = greatest(sent - coalesce(nullif(p_count, 0), 1), 0),
         updated_at = now()
   where day = p_day and account = p_account;
end;
$$;

-- جوجل رفضت لأن الحد خلص فعلًا (عدّادنا كان أقل من الحقيقة): نقفل عدّاد
-- الحساب النهاردة، عشان ما نضيّعش وقت في محاولات تانية عليه.
create or replace function public.mail_quota_saturate(
  p_day date,
  p_account text,
  p_limit integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.mail_quota (day, account, sent, updated_at)
  values (p_day, p_account, greatest(coalesce(p_limit, 0), 0), now())
  on conflict (day, account) do update
    set sent = greatest(public.mail_quota.sent, coalesce(p_limit, 0)),
        updated_at = now();
end;
$$;

-- قراءة الحالة (للتشخيص من لوحة المالك أو من السكربتات).
create or replace function public.mail_quota_status(p_day date)
returns table (account text, sent integer, updated_at timestamptz)
language sql
security definer
set search_path = public
as $$
  select q.account, q.sent, q.updated_at
    from public.mail_quota q
   where q.day = p_day
   order by q.account;
$$;

-- الدوال دي بتتخطى RLS، فلازم تتنادى من service role بس.
revoke execute on function public.mail_quota_claim(date, text, integer, integer) from public;
revoke execute on function public.mail_quota_release(date, text, integer) from public;
revoke execute on function public.mail_quota_saturate(date, text, integer) from public;
revoke execute on function public.mail_quota_status(date) from public;

grant execute on function public.mail_quota_claim(date, text, integer, integer) to service_role;
grant execute on function public.mail_quota_release(date, text, integer) to service_role;
grant execute on function public.mail_quota_saturate(date, text, integer) to service_role;
grant execute on function public.mail_quota_status(date) to service_role;

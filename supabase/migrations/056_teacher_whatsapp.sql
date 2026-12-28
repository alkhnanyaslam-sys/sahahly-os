-- واتساب المدرس — رقمه الخاص (معتمد 2026-12-24، الطريقة 1 فقط).
-- الترتيب: تُطبَّق بعد الهجرات المعلقة 049 ثم 050 ثم 052 ثم 053 ثم 054 ثم 055،
-- وهي آخر هجرة في السلسلة الحالية. Additive فقط: جدول جديد، بلا حذف
-- ولا تعديل أي بيانات قائمة، وبلا لمس BOOKS_GATE أو أي إعداد منصة.
--
-- الفكرة: كل مدرس يكتب رقم الواتساب الخاص به بنفسه ويربطه بحسابه هو فقط.
-- المنصة لا ترسل من هذا الرقم أبدًا: لا إرسال تلقائي، ولا جلسة QR غير رسمية.
-- الإرسال كله روابط wa.me تفتح واتساب المدرس نفسه على محادثة ولي الأمر،
-- وهو من يضغط إرسال. رقم دعم/تفعيل المنصة منفصل تمامًا ولا يُخزَّن هنا.
--
-- العزل: صف واحد لكل مدرس (teacher_id مفتاح أساسي ومرجع لجدول teachers)،
-- وRLS مفعّلة مع سحب كل الصلاحيات من anon وauthenticated، فلا يقرأ الرقم
-- ولا يستخدمه مدرس آخر ولا أي عميل مباشر؛ الوصول الوحيد عبر API خادمي
-- يتحقق من هوية المدرس (service_role) ويقيّد كل استعلام بـ teacher_id
-- الخاص بصاحب الجلسة.

begin;

create table if not exists public.teacher_whatsapp_settings (
  teacher_id uuid primary key
    references public.teachers (id) on delete cascade,
  -- الرقم الدولي بصيغة wa.me (أرقام فقط، بدون + وبدون صفر محلي)،
  -- مثل 2010xxxxxxxx. يُكتب من المدرس نفسه في إعداداته.
  whatsapp_number text
    check (whatsapp_number is null or whatsapp_number ~ '^[1-9][0-9]{7,14}$'),
  -- وقت ربط الرقم الحالي؛ يتصفّر عند فك الربط ويتحدث عند تغيير الرقم.
  linked_at timestamptz,
  -- رسالة الترحيب المخصصة اللي المدرس بيكتبها لطلابه/أولياء الأمور.
  -- فاضية افتراضيًا: مفيش بانر ترحيب إعلاني افتراضي من المنصة.
  welcome_message text
    check (welcome_message is null or char_length(welcome_message) <= 1000),
  -- قوالب رسائل الواتساب الخاصة بالمدرس (غياب/نتيجة/تقرير/اشتراك...)
  -- على شكل {"absence": "...", "result": "..."} بنصوص فيها متغيرات
  -- مثل {student} و{score} تستبدلها الواجهة قبل فتح wa.me.
  message_templates jsonb not null default '{}'::jsonb
    check (jsonb_typeof(message_templates) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- الاتساق: مفيش تاريخ ربط من غير رقم مربوط.
  check (whatsapp_number is not null or linked_at is null)
);

-- إصلاح تعارض الإنتاج (2026-12-28): الجدول موجود أصلًا بالتصميم القديم
-- (provider/ultramsg/green-api) وفارغ تمامًا، فـcreate table if not exists
-- أعلاه لا يضيف شيئًا. نضيف أعمدة التصميم الجديد additive فقط، من غير
-- حذف الجدول القديم أو أعمدته أو أي بيانات، فيطابق الجدول كود الواتساب
-- الحالي (whatsapp_number/linked_at/welcome_message/message_templates).
alter table public.teacher_whatsapp_settings
  add column if not exists whatsapp_number text,
  add column if not exists linked_at timestamptz,
  add column if not exists welcome_message text,
  add column if not exists message_templates jsonb not null default '{}'::jsonb,
  add column if not exists created_at timestamptz not null default now();

-- قيود التصميم الجديد (تُضاف مرة واحدة؛ على جدول قديم فارغ أو جديد سواء).
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.teacher_whatsapp_settings'::regclass
      and conname = 'teacher_whatsapp_settings_number_format'
  ) then
    alter table public.teacher_whatsapp_settings
      add constraint teacher_whatsapp_settings_number_format
      check (whatsapp_number is null or whatsapp_number ~ '^[1-9][0-9]{7,14}$');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.teacher_whatsapp_settings'::regclass
      and conname = 'teacher_whatsapp_settings_welcome_length'
  ) then
    alter table public.teacher_whatsapp_settings
      add constraint teacher_whatsapp_settings_welcome_length
      check (welcome_message is null or char_length(welcome_message) <= 1000);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.teacher_whatsapp_settings'::regclass
      and conname = 'teacher_whatsapp_settings_templates_object'
  ) then
    alter table public.teacher_whatsapp_settings
      add constraint teacher_whatsapp_settings_templates_object
      check (jsonb_typeof(message_templates) = 'object');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.teacher_whatsapp_settings'::regclass
      and conname = 'teacher_whatsapp_settings_link_consistency'
  ) then
    alter table public.teacher_whatsapp_settings
      add constraint teacher_whatsapp_settings_link_consistency
      check (whatsapp_number is not null or linked_at is null);
  end if;
end $$;

alter table public.teacher_whatsapp_settings enable row level security;
revoke all on table public.teacher_whatsapp_settings from anon, authenticated;
grant all on table public.teacher_whatsapp_settings to service_role;

comment on table public.teacher_whatsapp_settings is
  'رقم واتساب المدرس الخاص ورسالة ترحيبه وقوالبه. المنصة لا ترسل منه أبدًا؛ الإرسال روابط wa.me من جهاز المدرس فقط.';

commit;

-- قسم فيديو نظملي (٢٩ ديسمبر ٢٠٢٦) — additive فقط: جداول جديدة وعمود
-- صورة اختياري لأسئلة التقييم، بلا حذف أو تعديل أي بيانات قائمة.
-- القسم منفصل وللمدرسين على باقة الاحترافية (pro/center) فقط، بسعر
-- إطلاق 1499 بدل 1799، والتفعيل بالاتفاق: عدد فيديوهات شهريًا وعدد
-- مقاعد يشتريها المدرس أولًا ويزوّدها (30 جنيهًا للطالب الزيادة)،
-- مش مفتوح. مرتا مشاهدة لكل محاضرة والخروج يستهلك مرة، إعادة
-- التفعيل 20 جنيهًا أو بكود محاضرة مرة واحدة. المحاضرة لمجموعة
-- واحدة وتظهر لطلابها فقط، وبعد شهر تتحذف (cron الاحتفاظ).
-- الفيديو نفسه على Cloudflare R2/Workers عبر provider abstraction؛
-- من غير مفاتيح القسم في حالة غير مفعّلة آمنة وما بيكسرش المنصة.
-- كل الجداول خادمية فقط: RLS مفعلة بلا سياسات عامة، والوصول كله
-- عبر API بحراس ملكية (نفس نمط student_materials).

begin;

create table if not exists public.video_settings (
  id integer primary key check (id = 1),
  base_price numeric(10, 2) not null default 1499 check (base_price >= 0),
  list_price numeric(10, 2) not null default 1799 check (list_price >= 0),
  launch_offer boolean not null default true,
  extra_seat_price numeric(10, 2) not null default 30 check (extra_seat_price >= 0),
  reactivation_price numeric(10, 2) not null default 20 check (reactivation_price >= 0),
  views_per_lecture integer not null default 2 check (views_per_lecture between 1 and 10),
  retention_days integer not null default 30 check (retention_days between 1 and 365),
  max_devices integer not null default 2 check (max_devices between 1 and 5),
  max_height integer not null default 720 check (max_height in (360, 480, 720, 1080)),
  max_duration_minutes integer not null default 120 check (max_duration_minutes between 5 and 600),
  target_video_kbps integer not null default 1600 check (target_video_kbps between 400 and 8000),
  target_audio_kbps integer not null default 96 check (target_audio_kbps between 32 and 320),
  updated_at timestamptz not null default now()
);
insert into public.video_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.video_addon_subscriptions (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers (id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'active', 'suspended', 'expired', 'cancelled')),
  -- الاتفاق: عدد فيديوهات في الشهر وعدد مقاعد، لا شيء مفتوح.
  agreed_videos_per_month integer not null default 4 check (agreed_videos_per_month between 1 and 200),
  agreed_seats integer not null default 0 check (agreed_seats between 0 and 100000),
  base_price numeric(10, 2) not null default 1499 check (base_price >= 0),
  starts_at timestamptz,
  ends_at timestamptz,
  note text check (note is null or char_length(note) <= 1000),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists video_addon_one_open_idx
  on public.video_addon_subscriptions (teacher_id)
  where status in ('pending', 'active', 'suspended');
create index if not exists video_addon_teacher_idx
  on public.video_addon_subscriptions (teacher_id, created_at desc);

create table if not exists public.video_seat_assignments (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.video_addon_subscriptions (id) on delete cascade,
  teacher_id uuid not null references public.teachers (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  assigned_at timestamptz not null default now(),
  released_at timestamptz
);
create unique index if not exists video_seat_one_active_idx
  on public.video_seat_assignments (teacher_id, student_id)
  where released_at is null;
create index if not exists video_seat_teacher_idx
  on public.video_seat_assignments (teacher_id) where released_at is null;

create table if not exists public.video_lectures (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  title text not null check (char_length(title) between 2 and 200),
  description text check (description is null or char_length(description) <= 2000),
  status text not null default 'draft'
    check (status in ('draft', 'uploading', 'processing', 'pending_provider', 'ready', 'published', 'archived', 'expired', 'deleted')),
  provider text not null default 'cloudflare_r2',
  provider_key text,
  original_size_bytes bigint check (original_size_bytes is null or original_size_bytes >= 0),
  compressed_size_bytes bigint check (compressed_size_bytes is null or compressed_size_bytes >= 0),
  duration_seconds numeric(10, 2) check (duration_seconds is null or duration_seconds >= 0),
  width integer check (width is null or width > 0),
  height integer check (height is null or height > 0),
  mime_type text,
  gate jsonb not null default '{}'::jsonb,
  homework_assessment_id uuid references public.assessments (id) on delete set null,
  exam_assessment_id uuid references public.assessments (id) on delete set null,
  published_at timestamptz,
  expires_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists video_lectures_teacher_idx
  on public.video_lectures (teacher_id, created_at desc);
create index if not exists video_lectures_group_idx
  on public.video_lectures (group_id, status, published_at desc);
create index if not exists video_lectures_expiry_idx
  on public.video_lectures (expires_at) where status = 'published';

create table if not exists public.video_lecture_assets (
  id uuid primary key default gen_random_uuid(),
  lecture_id uuid not null references public.video_lectures (id) on delete cascade,
  teacher_id uuid not null references public.teachers (id) on delete cascade,
  kind text not null default 'explanation'
    check (kind in ('explanation', 'training', 'other')),
  title text not null check (char_length(title) between 1 and 200),
  storage_path text not null,
  mime_type text,
  size_bytes bigint check (size_bytes is null or size_bytes >= 0),
  gate jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists video_assets_lecture_idx
  on public.video_lecture_assets (lecture_id, created_at);

create table if not exists public.video_view_entitlements (
  id uuid primary key default gen_random_uuid(),
  lecture_id uuid not null references public.video_lectures (id) on delete cascade,
  teacher_id uuid not null references public.teachers (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  portal_user_id uuid,
  views_total integer not null default 2 check (views_total >= 0),
  views_used integer not null default 0 check (views_used >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (lecture_id, student_id)
);

create table if not exists public.video_playback_sessions (
  id uuid primary key default gen_random_uuid(),
  entitlement_id uuid not null references public.video_view_entitlements (id) on delete cascade,
  lecture_id uuid not null references public.video_lectures (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  portal_user_id uuid not null,
  device_hash text not null,
  ip_hash text,
  user_agent text check (user_agent is null or char_length(user_agent) <= 300),
  started_at timestamptz not null default now(),
  last_heartbeat_at timestamptz not null default now(),
  ended_at timestamptz,
  end_reason text check (end_reason is null or end_reason in ('exit', 'completed', 'stale', 'owner', 'concurrent')),
  watched_seconds numeric(10, 2) not null default 0,
  max_position_seconds numeric(10, 2) not null default 0,
  segments jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists video_sessions_lecture_idx
  on public.video_playback_sessions (lecture_id, started_at desc);
create index if not exists video_sessions_open_idx
  on public.video_playback_sessions (entitlement_id) where ended_at is null;

create table if not exists public.video_devices (
  id uuid primary key default gen_random_uuid(),
  portal_user_id uuid not null,
  device_hash text not null,
  label text check (label is null or char_length(label) <= 120),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  reset_at timestamptz,
  unique (portal_user_id, device_hash)
);

create table if not exists public.video_reactivation_codes (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique,
  lecture_id uuid not null references public.video_lectures (id) on delete cascade,
  teacher_id uuid not null references public.teachers (id) on delete cascade,
  grant_views integer not null default 2 check (grant_views between 1 and 10),
  price numeric(10, 2) not null default 20 check (price >= 0),
  status text not null default 'unused' check (status in ('unused', 'used', 'void')),
  created_by uuid,
  used_by_student_id uuid references public.students (id) on delete set null,
  used_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists video_codes_lecture_idx
  on public.video_reactivation_codes (lecture_id, status);

create table if not exists public.video_orders (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('addon_activation', 'seat_increase', 'video_increase', 'reactivation')),
  teacher_id uuid not null references public.teachers (id) on delete cascade,
  student_id uuid references public.students (id) on delete set null,
  lecture_id uuid references public.video_lectures (id) on delete set null,
  quantity integer not null default 1 check (quantity between 1 and 100000),
  amount numeric(10, 2) not null default 0 check (amount >= 0),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  note text check (note is null or char_length(note) <= 1000),
  created_by uuid,
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists video_orders_status_idx
  on public.video_orders (status, created_at desc);
create index if not exists video_orders_teacher_idx
  on public.video_orders (teacher_id, created_at desc);

create table if not exists public.video_audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_type text not null check (actor_type in ('owner', 'teacher', 'student', 'system')),
  actor_id uuid,
  action text not null,
  entity text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists video_audit_entity_idx
  on public.video_audit_events (entity, entity_id, created_at desc);

-- صورة اختيارية لسؤال كويز إلكتروني (واجب/امتحان محاضرة): مسار داخل
-- bucket خاص، والرابط الموقّع بيتولد خادميًا وقت العرض.
alter table public.assessment_questions
  add column if not exists image_path text;

-- ملفات شرح/تدريب المحاضرة في bucket خاص، روابط موقعة قصيرة بس.
insert into storage.buckets (id, name, public)
values ('video-assets', 'video-assets', false)
on conflict (id) do nothing;

-- خطة فوترة معروضة بسعر الإطلاق (التفعيل يدوي بالاتفاق، لا بوابة دفع).
insert into public.billing_plans
  (audience, code, name, description, price_amount, duration_days, features, is_active, is_public, sort_order)
values (
  'teacher', 'video_addon', 'قسم الفيديو والمتابعة',
  'إضافة منفصلة لباقة الاحترافية: محاضرات فيديو لمجموعة واحدة، مرتا مشاهدة لكل طالب، واجب وامتحان إلكتروني وتحليل مشاهدة. التفعيل بالاتفاق على عدد الفيديوهات والمقاعد.',
  1499, 30,
  '["عرض إطلاق: 1499 بدل 1799","عدد فيديوهات ومقاعد بالاتفاق","الطالب الزيادة 30 جنيهًا","مرتا مشاهدة وإعادة تفعيل 20 جنيهًا"]'::jsonb,
  true, true, 90
)
on conflict (audience, code, duration_days) do update
  set price_amount = excluded.price_amount,
      name = excluded.name,
      description = excluded.description,
      features = excluded.features,
      is_active = true;

do $$
declare t text;
begin
  foreach t in array array[
    'video_settings','video_addon_subscriptions','video_seat_assignments',
    'video_lectures','video_lecture_assets','video_view_entitlements',
    'video_playback_sessions','video_devices','video_reactivation_codes',
    'video_orders','video_audit_events'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

commit;

-- 040_contest_module.sql
-- وحدة NAZEMLY SMART CONTEST: جداول المسابقة على نفس قاعدة البيانات والهوية.
--
-- القواعد اللي بُني عليها:
-- 1) مفيش مستخدمين جداد: contest_participants.user_id بيشاور على auth.users(id).
-- 2) مفيش سناتر جديدة: السنتر هو حساب المدرس (teachers.id) لأن ده المستأجر الحقيقي.
-- 3) النقاط دفتر إلحاقي: مفيش تعديل ولا حذف على صف قديم، والتصحيح قيد جديد.
-- 4) كل قرار حساس (اعتماد، نقاط، مراجعة) بيتكتب من السيرفر بمفتاح الخدمة،
--    والسياسات هنا بتمنع الطالب من أي حاجة تخص حد تاني أو تخص قرار.
-- 5) الدفتر ما بينمسحش بالتبعية: مفاتيحه RESTRICT، والحذف بيحصل بدالة صريحة
--    (contest_purge_participant) بتسجّل في admin_audit_log قبل ما تمسح.
--
-- الترحيل ده بينشئ جداول جديدة بس. مش بيلمس أي جدول أو سياسة موجودة.
-- التراجع: 040_contest_module_rollback.sql
--
-- سلوك الحذف بالتبعية، مكتوب هنا عشان يتلاقى في الملف مش في حادثة:
-- - contest_participants.user_id -> auth.users(id) ON DELETE CASCADE: حذف حساب
--   من Supabase Auth بيحاول يمسح صف المشاركة.
-- - contest_uploads -> contest_participants ON DELETE CASCADE: ملفات المشارك
--   بتمشي معاه، وكذلك مهام المعالجة والمراجعات والبصمات.
-- - contest_points_ledger -> contests وcontest_participants ON DELETE RESTRICT:
--   الدفتر ما بيمشيش مع حد. فحذف مستخدم عنده قيود نقاط بيفشل بصوت عالي
--   (foreign_key_violation) بدل ما يمسح نقاطه في صمت.
-- - المسار الوحيد اللي بيحل ده هو contest_purge_participant(id, reason, actor):
--   بيسجّل في admin_audit_log بفاعل مسمّى، بيفتح علم الحذف محليًا، بيمسح قيود
--   الدفتر، وبعدها المشارك (وملفاته بالتبعية). الفشل الصاخب مقصود: ضياع
--   بيانات في صمت أسوأ من خطأ بيتقرأ.

begin;

-- ============================================================
-- 1) المسابقات
-- ============================================================

create table if not exists public.contests (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,59}$'),
  title text not null check (char_length(title) between 3 and 160),
  description text,
  status text not null default 'draft'
    check (status in ('draft', 'scheduled', 'active', 'judging', 'closed', 'archived')),
  starts_at timestamptz,
  ends_at timestamptz,
  -- القواعد المعروضة للطالب، وإعدادات التشغيل (حدود الرفع، حدود النقاط).
  rules jsonb not null default '{}'::jsonb,
  settings jsonb not null default '{}'::jsonb,
  -- سقوف النقاط: تُقرأ من دالة المنح، وتُعدَّل من لوحة المالك.
  points_per_file_max integer not null default 60 check (points_per_file_max between 0 and 1000),
  points_per_day_max integer not null default 200 check (points_per_day_max between 0 and 100000),
  uploads_per_day_max integer not null default 10 check (uploads_per_day_max between 0 and 1000),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint contests_window_check check (
    ends_at is null or starts_at is null or ends_at > starts_at
  )
);

create index if not exists contests_status_idx on public.contests (status, starts_at desc);

-- ============================================================
-- 2) المشاركون
-- ============================================================

create table if not exists public.contest_participants (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null references public.contests (id) on delete cascade,
  -- الهوية الوحيدة: نفس حساب المنصة. مفيش حساب تاني للطالب.
  user_id uuid not null references auth.users (id) on delete cascade,
  full_name text not null check (char_length(full_name) between 2 and 100),
  -- الاسم المعروض على المتصدرين: مش الاسم الكامل بالضرورة، ومفيش رقم ولا بريد.
  display_name text not null check (char_length(display_name) between 2 and 40),
  whatsapp_number text not null check (whatsapp_number ~ '^[0-9]{8,15}$'),
  whatsapp_verified_at timestamptz,
  academic_track text not null
    check (academic_track in ('science', 'math', 'literature')),
  educational_system text not null
    check (educational_system in ('national_ar', 'national_lang')),
  governorate text check (governorate is null or char_length(governorate) between 2 and 60),
  -- السنتر = حساب المدرس. فاضي يعني مشارك بدون سنتر.
  center_id uuid references public.teachers (id) on delete set null,
  grade_id uuid references public.education_grades (id) on delete set null,
  participant_status text not null default 'registered'
    check (participant_status in ('registered', 'active', 'disqualified', 'withdrawn')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (contest_id, user_id)
);

create index if not exists contest_participants_contest_idx
  on public.contest_participants (contest_id, participant_status);
create index if not exists contest_participants_user_idx
  on public.contest_participants (user_id);
create index if not exists contest_participants_center_idx
  on public.contest_participants (contest_id, center_id);

-- ============================================================
-- 3) الملفات المرفوعة
-- ============================================================

create table if not exists public.contest_uploads (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null references public.contests (id) on delete cascade,
  participant_id uuid not null references public.contest_participants (id) on delete cascade,
  original_filename text not null check (char_length(original_filename) between 1 and 200),
  storage_path text not null,
  mime_type text not null check (char_length(mime_type) between 3 and 120),
  file_size bigint not null check (file_size > 0 and file_size <= 26214400),
  -- بصمة البايتات: السيرفر بيحسبها من الجسم المخزَّن، مش من كلام المتصفح.
  sha256_hash text not null check (sha256_hash ~ '^[a-f0-9]{64}$'),
  perceptual_hash text,
  processing_status text not null default 'uploaded'
    check (processing_status in ('uploaded', 'validating', 'processing', 'processed', 'failed')),
  review_status text not null default 'pending'
    check (review_status in ('pending', 'approved', 'rejected', 'needs_review', 'duplicate')),
  quality_score integer check (quality_score is null or quality_score between 0 and 100),
  detected_subject text,
  detected_chapter text,
  detected_lesson text,
  -- مخرجات التصنيف الكاملة بمخططها، وسجل الثقة، وأسباب المراجعة.
  classification jsonb,
  rejection_reason text,
  duplicate_of uuid references public.contest_uploads (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- نفس الطالب مايرفعش نفس البايتات مرتين في نفس المسابقة.
  unique (participant_id, sha256_hash)
);

create index if not exists contest_uploads_contest_status_idx
  on public.contest_uploads (contest_id, review_status, created_at desc);
create index if not exists contest_uploads_processing_idx
  on public.contest_uploads (processing_status);
create index if not exists contest_uploads_hash_idx
  on public.contest_uploads (sha256_hash);
create index if not exists contest_uploads_participant_idx
  on public.contest_uploads (participant_id, created_at desc);

-- ============================================================
-- 4) بصمات المحتوى (ثلاث طبقات كشف التكرار)
-- ============================================================

create table if not exists public.content_fingerprints (
  id uuid primary key default gen_random_uuid(),
  fingerprint_type text not null
    check (fingerprint_type in ('sha256', 'perceptual', 'text_similarity')),
  fingerprint_value text not null check (char_length(fingerprint_value) between 1 and 200),
  upload_id uuid not null references public.contest_uploads (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (fingerprint_type, fingerprint_value, upload_id)
);

create index if not exists content_fingerprints_lookup_idx
  on public.content_fingerprints (fingerprint_type, fingerprint_value);

-- ============================================================
-- 5) دفتر النقاط (إلحاقي فقط)
-- ============================================================

create table if not exists public.contest_points_ledger (
  id uuid primary key default gen_random_uuid(),
  -- RESTRICT مقصود: الدفتر ما ينمسحش بالتبعية. مسابقة أو مشارك بيتشال
  -- بحذف صريح عبر contest_purge_participant، أو بيتأرشف بالحالة.
  contest_id uuid not null references public.contests (id) on delete restrict,
  participant_id uuid not null references public.contest_participants (id) on delete restrict,
  upload_id uuid references public.contest_uploads (id) on delete set null,
  event_type text not null check (event_type in (
    'unique_content', 'quality', 'clarity', 'completeness', 'classification',
    'adjustment', 'reversal', 'cap_adjustment'
  )),
  points integer not null check (points between -1000 and 1000),
  reason text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

-- قيد واحد لكل (ملف، نوع قيد): إعادة تشغيل المهمة ما بتكررش النقاط.
create unique index if not exists contest_ledger_unique_event
  on public.contest_points_ledger (upload_id, event_type)
  where upload_id is not null;
create index if not exists contest_ledger_participant_idx
  on public.contest_points_ledger (participant_id, created_at desc);
create index if not exists contest_ledger_contest_idx
  on public.contest_points_ledger (contest_id, created_at desc);

-- ============================================================
-- 6) الموافقات
-- ============================================================

create table if not exists public.contest_consents (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.contest_participants (id) on delete cascade,
  consent_type text not null check (consent_type in (
    'participation', 'library_use', 'ai_derivation', 'marketing', 'guardian'
  )),
  consent_version text not null check (char_length(consent_version) between 1 and 20),
  granted boolean not null,
  granted_at timestamptz,
  revoked_at timestamptz,
  -- إثبات الموافقة بلا تخزين عنوان IP صريح.
  ip_hash text,
  user_agent text,
  created_at timestamptz not null default now(),
  unique (participant_id, consent_type, consent_version)
);

create index if not exists contest_consents_participant_idx
  on public.contest_consents (participant_id, consent_type);

-- ============================================================
-- 7) المراجعة البشرية
-- ============================================================

create table if not exists public.content_review (
  id uuid primary key default gen_random_uuid(),
  upload_id uuid not null references public.contest_uploads (id) on delete cascade,
  reviewer_id uuid references auth.users (id) on delete set null,
  review_status text not null
    check (review_status in ('approved', 'rejected', 'needs_more_review', 'reclassified')),
  review_notes text,
  previous_classification jsonb,
  new_classification jsonb,
  reviewed_at timestamptz not null default now()
);

create index if not exists content_review_upload_idx
  on public.content_review (upload_id, reviewed_at desc);

-- ============================================================
-- 8) مهام المعالجة الخلفية
-- ============================================================

create table if not exists public.content_processing_jobs (
  id uuid primary key default gen_random_uuid(),
  upload_id uuid not null references public.contest_uploads (id) on delete cascade,
  job_type text not null check (job_type in (
    'validate', 'fingerprint', 'extract', 'classify', 'quality',
    'summary', 'quiz', 'library_ingest'
  )),
  job_status text not null default 'queued'
    check (job_status in ('queued', 'running', 'done', 'failed', 'dead')),
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 5 check (max_attempts between 1 and 20),
  error_message text,
  -- التباعد المتزايد: العامل بيسحب اللي run_after بتاعه فات.
  run_after timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  -- مهمة واحدة لكل نوع لكل ملف: إعادة الطلب ما بتعملش مهمة تانية.
  unique (upload_id, job_type)
);

create index if not exists content_processing_jobs_queue_idx
  on public.content_processing_jobs (job_status, run_after);
create index if not exists content_processing_jobs_upload_idx
  on public.content_processing_jobs (upload_id);

-- ============================================================
-- 9) أوزان النقاط (قابلة للتعديل من لوحة المالك)
-- ============================================================

create table if not exists public.contest_point_rules (
  id uuid primary key default gen_random_uuid(),
  -- null = قاعدة عامة لكل المسابقات.
  contest_id uuid references public.contests (id) on delete cascade,
  rule_key text not null check (rule_key in (
    'unique_content', 'quality', 'clarity', 'completeness', 'classification'
  )),
  points integer not null check (points between 0 and 200),
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

create unique index if not exists contest_point_rules_unique
  on public.contest_point_rules (
    coalesce(contest_id, '00000000-0000-0000-0000-000000000000'::uuid),
    rule_key
  );

-- القيم الافتراضية من الموجز: 20 + 10 + 5 + 5 + 5 = 45. قابلة للتعديل.
insert into public.contest_point_rules (contest_id, rule_key, points)
values
  (null, 'unique_content', 20),
  (null, 'quality', 10),
  (null, 'clarity', 5),
  (null, 'completeness', 5),
  (null, 'classification', 5)
on conflict do nothing;

-- ============================================================
-- 9.5) تحديات كود التحقق على واتساب
-- ============================================================
--
-- الكود ما بيتخزنش صريحًا: بنخزن HMAC على (معرّف المشاركة + الكود + سرّ داخلي).
-- الصف نفسه بيحمل حالة المزوّد، لأن «اتبعت» ادعاء لازم يتسجّل جنبه مين قاله.
create table if not exists public.contest_otp_challenges (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.contest_participants (id) on delete cascade,
  channel text not null default 'whatsapp' check (channel in ('whatsapp')),
  code_hash text not null check (char_length(code_hash) = 64),
  expires_at timestamptz not null,
  attempts integer not null default 0 check (attempts between 0 and 20),
  max_attempts integer not null default 5 check (max_attempts between 1 and 20),
  sent_at timestamptz not null default now(),
  resend_available_at timestamptz not null default now(),
  consumed_at timestamptz,
  -- pending = اتحفظ الطلب ومفيش مزوّد متصل. مش «اتبعت».
  provider text,
  provider_status text not null default 'pending'
    check (provider_status in ('pending', 'sent', 'failed')),
  provider_message_id text,
  created_at timestamptz not null default now()
);

create index if not exists contest_otp_participant_idx
  on public.contest_otp_challenges (participant_id, created_at desc);
create index if not exists contest_otp_open_idx
  on public.contest_otp_challenges (participant_id)
  where consumed_at is null;

alter table public.contest_otp_challenges enable row level security;
-- من غير سياسات: السيرفر بس بيقرا ويكتب. الطالب بيشوف حالته من مسار محمي.

-- ============================================================
-- 10) صلاحيات المسابقة (منفصلة عن صلاحيات المالك)
-- ============================================================

create table if not exists public.contest_staff (
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in (
    'contest_admin', 'reviewer', 'participant_manager', 'rewards', 'export'
  )),
  granted_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);


-- ============================================================
-- 11) دوال مساعدة للسياسات
-- ============================================================

-- هل المستخدم الحالي من فريق المسابقة (أو مالك المنصة)؟
create or replace function public.contest_is_staff(p_role text default null)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.contest_staff s
    where s.user_id = auth.uid() and (p_role is null or s.role = p_role)
  ) or exists (
    select 1 from public.platform_admins a where a.user_id = auth.uid()
  );
$$;

-- صفوف المشاركة التي يملكها المستخدم الحالي.
-- security definer عشان السياسات على الجداول التانية ما تحتاجش subquery متكرر.
create or replace function public.contest_my_participant_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select p.id from public.contest_participants p where p.user_id = auth.uid();
$$;

revoke all on function public.contest_is_staff(text) from public;
revoke all on function public.contest_my_participant_ids() from public;
grant execute on function public.contest_is_staff(text) to authenticated;
grant execute on function public.contest_my_participant_ids() to authenticated;

-- ============================================================
-- 12) حراسة الأعمدة: الطالب ما يغيّرش حالة مشاركته ولا تأكيد رقمه
-- ============================================================

-- الدور الحقيقي للطلب، من الـ JWT الموقّع من Supabase.
-- auth.role() بقت قديمة، فبنقرا الـ claim مباشرة: مفتاح الخدمة بيحمل
-- role=service_role، والطالب المسجّل بيحمل role=authenticated، والـ JWT
-- موقّع من Supabase فمفيش طريقة لطالب يزوّر القيمة دي.
create or replace function public.contest_request_role()
returns text
language sql
stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
    nullif(current_setting('request.jwt.claim.role', true), ''),
    ''
  );
$$;

revoke all on function public.contest_request_role() from public;
grant execute on function public.contest_request_role() to authenticated;

create or replace function public.contest_participants_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- مفتاح الخدمة هو اللي بيكتب القرارات. أي دور تاني محروس.
  if public.contest_request_role() <> 'service_role' then
    if new.user_id <> old.user_id or new.contest_id <> old.contest_id then
      raise exception 'contest_participant_identity_is_immutable';
    end if;
    if new.participant_status <> old.participant_status
       or new.whatsapp_verified_at is distinct from old.whatsapp_verified_at
       or new.center_id is distinct from old.center_id
       or new.whatsapp_number <> old.whatsapp_number then
      raise exception 'contest_participant_protected_columns';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists contest_participants_guard_trg on public.contest_participants;
create trigger contest_participants_guard_trg
  before update on public.contest_participants
  for each row execute function public.contest_participants_guard();

-- دفتر النقاط إلحاقي: مفيش تعديل أبدًا، ومفيش حذف إلا من دالة الحذف الصريحة
-- اللي بتفتح العلم محليًا داخل نفس المعاملة. العلم ده ما ينفعش يتفتح من
-- برّه، لأن set_config(..., true) محلي للجلسة والصفقة، والدالة اللي بتفتحه
-- محجوزة لمفتاح الخدمة وبتسجّل الحذف في admin_audit_log.
create or replace function public.contest_ledger_immutable()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE'
     and coalesce(current_setting('contest.ledger_purge', true), 'off') = 'on' then
    return old;
  end if;
  raise exception 'contest_points_ledger_is_append_only';
end;
$$;

drop trigger if exists contest_ledger_immutable_trg on public.contest_points_ledger;
create trigger contest_ledger_immutable_trg
  before update or delete on public.contest_points_ledger
  for each row execute function public.contest_ledger_immutable();

-- ============================================================
-- 13) سياسات RLS
-- ============================================================

alter table public.contests enable row level security;
alter table public.contest_participants enable row level security;
alter table public.contest_uploads enable row level security;
alter table public.content_fingerprints enable row level security;
alter table public.contest_points_ledger enable row level security;
alter table public.contest_consents enable row level security;
alter table public.content_review enable row level security;
alter table public.content_processing_jobs enable row level security;
alter table public.contest_point_rules enable row level security;
alter table public.contest_staff enable row level security;

-- المسابقة: قراءة عامة للإطار فقط، والكتابة من السيرفر.
drop policy if exists contests_public_read on public.contests;
create policy contests_public_read on public.contests
  for select to anon, authenticated
  using (status in ('active', 'judging', 'closed'));

-- المشاركة: الطالب يشوف صفه هو فقط.
drop policy if exists contest_participants_own_read on public.contest_participants;
create policy contest_participants_own_read on public.contest_participants
  for select to authenticated
  using (user_id = auth.uid());

-- ويعدّل بياناته المسموحة فقط (الحارس فوق بيمنع الباقي).
drop policy if exists contest_participants_own_update on public.contest_participants;
create policy contest_participants_own_update on public.contest_participants
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- الملفات: يشوف ملفاته هو، ما يعملش ملفًا بحالته الخاصة.
drop policy if exists contest_uploads_own_read on public.contest_uploads;
create policy contest_uploads_own_read on public.contest_uploads
  for select to authenticated
  using (participant_id in (select public.contest_my_participant_ids()));

-- النقاط: يشوف قيوده هو، ما يكتبش فيها.
drop policy if exists contest_ledger_own_read on public.contest_points_ledger;
create policy contest_ledger_own_read on public.contest_points_ledger
  for select to authenticated
  using (participant_id in (select public.contest_my_participant_ids()));

-- الموافقات: يشوف موافقاته، يمنح ويعدّل موافقته هو.
drop policy if exists contest_consents_own_read on public.contest_consents;
create policy contest_consents_own_read on public.contest_consents
  for select to authenticated
  using (participant_id in (select public.contest_my_participant_ids()));

drop policy if exists contest_consents_own_insert on public.contest_consents;
create policy contest_consents_own_insert on public.contest_consents
  for insert to authenticated
  with check (participant_id in (select public.contest_my_participant_ids()));

drop policy if exists contest_consents_own_update on public.contest_consents;
create policy contest_consents_own_update on public.contest_consents
  for update to authenticated
  using (participant_id in (select public.contest_my_participant_ids()))
  with check (participant_id in (select public.contest_my_participant_ids()));

-- حالة المعالجة: يشوف مهام ملفاته هو، عشان الشاشة تقول الحقيقة.
drop policy if exists content_jobs_own_read on public.content_processing_jobs;
create policy content_jobs_own_read on public.content_processing_jobs
  for select to authenticated
  using (
    upload_id in (
      select u.id from public.contest_uploads u
      where u.participant_id in (select public.contest_my_participant_ids())
    )
  );

-- البصمات والمراجعة والأوزان وفريق العمل: مفيش سياسات = مفتاح الخدمة فقط.

-- ============================================================
-- 14) منح النقاط: دالة واحدة، إلحاقية، بحدود على السيرفر
-- ============================================================

-- كل منح نقاط بيمر من هنا. الدالة بتتأكد إن الملف معتمد، وبتتجاهل التكرار،
-- وبتفرض سقف الملف وسقف اليوم. مفيش مسار تاني بيكتب في الدفتر.
create or replace function public.contest_award_points(
  p_upload_id uuid,
  p_event_type text,
  p_points integer,
  p_reason text default null,
  p_actor uuid default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_upload public.contest_uploads;
  v_contest public.contests;
  v_award integer;
  v_file_total integer;
  v_today_total integer;
begin
  select * into v_upload from public.contest_uploads where id = p_upload_id;
  if not found then
    raise exception 'contest_upload_not_found';
  end if;
  if v_upload.review_status <> 'approved' then
    raise exception 'contest_upload_not_approved';
  end if;

  select * into v_contest from public.contests where id = v_upload.contest_id;
  if not found then
    raise exception 'contest_not_found';
  end if;

  -- إعادة التشغيل ما بتكررش القيد.
  if exists (
    select 1 from public.contest_points_ledger
    where upload_id = p_upload_id and event_type = p_event_type
  ) then
    return 0;
  end if;

  v_award := greatest(0, least(coalesce(p_points, 0), v_contest.points_per_file_max));

  select coalesce(sum(points), 0) into v_file_total
  from public.contest_points_ledger
  where upload_id = p_upload_id and points > 0;

  if v_file_total + v_award > v_contest.points_per_file_max then
    v_award := greatest(0, v_contest.points_per_file_max - v_file_total);
  end if;

  -- سقف اليوم بتوقيت القاهرة، مش UTC: الطالب اللي بيرفع 1 صباحًا لازم
  -- يبقى في يومه هو، مش في يوم أمس.
  select coalesce(sum(points), 0) into v_today_total
  from public.contest_points_ledger
  where participant_id = v_upload.participant_id
    and points > 0
    and (created_at at time zone 'Africa/Cairo')::date
        = (now() at time zone 'Africa/Cairo')::date;

  if v_today_total + v_award > v_contest.points_per_day_max then
    v_award := greatest(0, v_contest.points_per_day_max - v_today_total);
  end if;

  if v_award = 0 then
    return 0;
  end if;

  insert into public.contest_points_ledger
    (contest_id, participant_id, upload_id, event_type, points, reason, created_by)
  values
    (v_upload.contest_id, v_upload.participant_id, p_upload_id, p_event_type, v_award, p_reason, p_actor)
  on conflict do nothing;

  return v_award;
end;
$$;

revoke all on function public.contest_award_points(uuid, text, integer, text, uuid) from public;
revoke all on function public.contest_award_points(uuid, text, integer, text, uuid) from anon, authenticated;

-- ============================================================
-- 15) المتصدرون: دالة واحدة بترتيب ثابت وبلا بيانات خاصة
-- ============================================================

-- الترتيب: النقاط المعتمدة، ثم عدد الملفات المعتمدة، ثم أقدم اعتماد، ثم المعرّف.
-- الدالة بترجّع الاسم المعروض واسم السنتر فقط: مفيش هاتف ولا بريد ولا ملف.
create or replace function public.contest_leaderboard(
  p_contest_id uuid,
  p_limit integer default 10,
  p_center_id uuid default null
)
returns table (
  "position" bigint,
  display_name text,
  center_name text,
  points bigint,
  approved_uploads bigint
)
language sql
stable
security definer
set search_path = public
as $$
  with pts as (
    select l.participant_id, coalesce(sum(l.points), 0)::bigint as points
    from public.contest_points_ledger l
    where l.contest_id = p_contest_id
    group by l.participant_id
  ),
  ups as (
    select u.participant_id,
      count(*) filter (where u.review_status = 'approved')::bigint as approved_uploads,
      min(u.updated_at) filter (where u.review_status = 'approved') as first_approved_at
    from public.contest_uploads u
    where u.contest_id = p_contest_id
    group by u.participant_id
  ),
  totals as (
    select p.id,
      p.display_name,
      t.name as center_name,
      coalesce(pts.points, 0) as points,
      coalesce(ups.approved_uploads, 0) as approved_uploads,
      ups.first_approved_at
    from public.contest_participants p
    left join public.teachers t on t.id = p.center_id
    left join pts on pts.participant_id = p.id
    left join ups on ups.participant_id = p.id
    where p.contest_id = p_contest_id
      and p.participant_status in ('registered', 'active')
      and (p_center_id is null or p.center_id = p_center_id)
      -- مسابقة مسودة ما بتتقراش من برّه، ولو حد خمّن المعرّف.
      and exists (
        select 1 from public.contests c
        where c.id = p_contest_id and c.status in ('active', 'judging', 'closed')
      )
  )
  select
    row_number() over (
      order by points desc, approved_uploads desc, first_approved_at asc nulls last, id asc
    ) as "position",
    display_name,
    center_name,
    points,
    approved_uploads
  from totals
  where points > 0 or approved_uploads > 0
  order by "position"
  limit greatest(1, least(coalesce(p_limit, 10), 100));
$$;

revoke all on function public.contest_leaderboard(uuid, integer, uuid) from public;
grant execute on function public.contest_leaderboard(uuid, integer, uuid) to anon, authenticated;

-- مرتبتي: نفس ترتيب contest_leaderboard بالحرف، بس للطالب الحالي.
-- بترجّع صفر صف لو الطالب مش مشارك أو المسابقة مش مفتوحة، مش خطأ.
create or replace function public.contest_my_rank(p_contest_id uuid)
returns table (
  "position" bigint,
  points bigint,
  approved_uploads bigint
)
language sql
stable
security definer
set search_path = public
as $$
  with me as (
    select p.id
    from public.contest_participants p
    where p.contest_id = p_contest_id
      and p.user_id = auth.uid()
      and p.participant_status in ('registered', 'active')
  ),
  pts as (
    select l.participant_id, coalesce(sum(l.points), 0)::bigint as points
    from public.contest_points_ledger l
    where l.contest_id = p_contest_id
    group by l.participant_id
  ),
  ups as (
    select u.participant_id,
      count(*) filter (where u.review_status = 'approved')::bigint as approved_uploads,
      min(u.updated_at) filter (where u.review_status = 'approved') as first_approved_at
    from public.contest_uploads u
    where u.contest_id = p_contest_id
    group by u.participant_id
  ),
  totals as (
    select p.id,
      coalesce(pts.points, 0) as points,
      coalesce(ups.approved_uploads, 0) as approved_uploads,
      ups.first_approved_at
    from public.contest_participants p
    left join pts on pts.participant_id = p.id
    left join ups on ups.participant_id = p.id
    where p.contest_id = p_contest_id
      and p.participant_status in ('registered', 'active')
      and exists (
        select 1 from public.contests c
        where c.id = p_contest_id and c.status in ('active', 'judging', 'closed')
      )
  ),
  ranked as (
    select row_number() over (
        order by points desc, approved_uploads desc, first_approved_at asc nulls last, id asc
      ) as "position",
      id, points, approved_uploads
    from totals
    where points > 0 or approved_uploads > 0
  )
  select r."position", r.points, r.approved_uploads
  from ranked r
  join me on me.id = r.id;
$$;

revoke all on function public.contest_my_rank(uuid) from public;
grant execute on function public.contest_my_rank(uuid) to authenticated;

-- ============================================================
-- 16) الحذف: صريح ومسجّل، مش بالتبعية
-- ============================================================
--
-- سياسة الحذف مكتوبة هنا عشان تبقى مقروءة، مش مستنتجة من سلوك مفاتيح أجنبية:
-- - المسابقة ما بتتحذفش وهي فيها مشاركون لهم قيود نقاط: بتتأرشف بحالة archived.
-- - المشارك ما بيتحذفش وهو عليه قيود: بيخرج بحالة withdrawn (بيوقف عن الترتيب).
-- - الحذف النهائي (حق النسيان أو تصحيح خطأ إدخال) بيمر من الدالة دي، بيسجّل
--   في admin_audit_log الأول، وبعدها بيمسح قيود الدفتر والملفات والمشارك.
create or replace function public.contest_purge_participant(
  p_participant_id uuid,
  p_reason text,
  p_actor uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_participant public.contest_participants;
begin
  if public.contest_request_role() <> 'service_role' then
    raise exception 'contest_purge_requires_service_role';
  end if;

  -- الحذف بلا فاعل مسمّى ممنوع: سطر تدقيق ما بيعرفش مين عمل الحاجة
  -- هو نص سطر تدقيق.
  if p_actor is null then
    raise exception 'contest_purge_requires_actor';
  end if;

  select * into v_participant
  from public.contest_participants
  where id = p_participant_id;

  if not found then
    raise exception 'contest_participant_not_found';
  end if;

  insert into public.admin_audit_log
    (actor_id, action, entity_type, entity_id, before_data, outcome, details)
  values (
    p_actor,
    'contest.participant.purge',
    'contest_participant',
    p_participant_id::text,
    to_jsonb(v_participant),
    'success',
    jsonb_build_object('reason', coalesce(p_reason, ''))
  );

  -- العلم محلي للصفقة: بيفتح الحذف على الدفتر جوّه الدالة دي بس.
  perform set_config('contest.ledger_purge', 'on', true);
  delete from public.contest_points_ledger where participant_id = p_participant_id;
  delete from public.contest_participants where id = p_participant_id;
  perform set_config('contest.ledger_purge', 'off', true);
end;
$$;

revoke all on function public.contest_purge_participant(uuid, text, uuid) from public;
revoke all on function public.contest_purge_participant(uuid, text, uuid) from anon, authenticated;

-- ============================================================
-- 17) حاوية الملفات
-- ============================================================

-- خاصة. الرفع برابط موقّع من السيرفر (بيتجاوز RLS بالتوكن)، والقراءة بروابط
-- موقّعة قصيرة. مفيش سياسة كتابة للطالب على الحاوية، ومفيش وصول عام.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'contest-files', 'contest-files', false, 26214400,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

commit;

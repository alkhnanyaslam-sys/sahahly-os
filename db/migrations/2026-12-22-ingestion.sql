-- نظام AI Question Ingestion — جداول البنية التحتية (22 ديسمبر 2026)
--
-- ⚠️ ملف مقترح فقط: لم يُطبَّق على الإنتاج، ولا يُطبَّق إلا بموافقة صاحب
-- المشروع بعد مراجعته. إضافي بالكامل: جداول جديدة فقط، من غير أي
-- DROP / TRUNCATE / DELETE ولا تعديل على جداول حالية
-- (question_bank / question_staging / source_books كما هي).
--
-- الفكرة: مسح دوري لـGoogle Drive، كل ملف له صف حالة وحقوق، وكل مرحلة
-- معالجة لها job، وكل سؤال مستخرج له بصمة (fingerprint) تمنع التكرار
-- وتربطه بمصدره (ملف + صفحة) وبصفه في البنك أو الـstaging.
--
-- الحقوق: commercial_unverified / unknown = محجوز عن الخدمة وNEEDS_REVIEW،
-- متسق مع src/lib/books-gate.ts وsource_books.serving: مطابقة الإجابة
-- لا تمنح حق إعادة النشر.

-- ---------------------------------------------------------------------------
-- إعدادات النظام: صف واحد (singleton id=1) فيه حالة التشغيل والقفل ومواعيد المسح
-- ---------------------------------------------------------------------------
create table if not exists public.ingestion_settings (
  id integer primary key default 1 check (id = 1),
  enabled boolean not null default false,
  paused boolean not null default false,
  interval_minutes integer not null default 60 check (interval_minutes between 5 and 10080),
  drive_changes_token text,
  last_scan_at timestamptz,
  next_scan_at timestamptz,
  -- قفل منع التزامن: يُؤخذ بتحديث شرطي ذري (انظر store.ts tryAcquireLock)
  lock_owner text,
  locked_at timestamptz,
  lock_expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.ingestion_settings (id) values (1)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- ملفات Drive المكتشفة وحالتها
-- ---------------------------------------------------------------------------
create table if not exists public.ingestion_files (
  id uuid primary key default gen_random_uuid(),
  drive_file_id text not null unique,
  name text not null,
  mime_type text,
  size_bytes bigint,
  md5_checksum text,
  drive_version text,
  modified_time timestamptz,
  parents text[] not null default '{}',
  web_view_link text,
  status text not null default 'DISCOVERED' check (status in (
    'DISCOVERED', 'QUEUED', 'PROCESSING', 'EXTRACTING', 'SOLVING',
    'VALIDATING', 'COMPLETED', 'PARTIALLY_COMPLETED', 'FAILED', 'NEEDS_REVIEW'
  )),
  rights_status text not null default 'unknown' check (rights_status in (
    'official', 'internal', 'licensed', 'commercial_unverified', 'unknown'
  )),
  rights_note text,
  page_count integer,
  questions_extracted integer not null default 0,
  questions_published integer not null default 0,
  questions_held integer not null default 0,
  questions_duplicates integer not null default 0,
  questions_source_answers integer not null default 0,
  questions_ai_answers integer not null default 0,
  attempts integer not null default 0,
  last_error text,
  -- false لما الملف يختفي من Drive: الأسئلة المنشورة لا تُحذف، بس المصدر غاب
  source_available boolean not null default true,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  last_processed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ingestion_files_status_idx
  on public.ingestion_files (status, updated_at desc);
create index if not exists ingestion_files_rights_idx
  on public.ingestion_files (rights_status, status);

-- ---------------------------------------------------------------------------
-- مهام المعالجة: صف لكل مرحلة لكل ملف
-- ---------------------------------------------------------------------------
create table if not exists public.ingestion_jobs (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null references public.ingestion_files (id) on delete cascade,
  stage text not null check (stage in ('scan', 'extract', 'solve', 'validate', 'publish')),
  status text not null default 'QUEUED' check (status in (
    'QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED', 'NEEDS_REVIEW'
  )),
  attempts integer not null default 0,
  next_retry_at timestamptz,
  progress jsonb not null default '{}'::jsonb,
  error text,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ingestion_jobs_queue_idx
  on public.ingestion_jobs (status, next_retry_at, created_at);
-- مهمة نشطة واحدة لكل (ملف، مرحلة): يمنع ازدواج الطابور عند إعادة المسح
create unique index if not exists ingestion_jobs_active_unique
  on public.ingestion_jobs (file_id, stage)
  where status in ('QUEUED', 'PROCESSING');

-- ---------------------------------------------------------------------------
-- سجل أحداث النظام
-- ---------------------------------------------------------------------------
create table if not exists public.ingestion_logs (
  id bigint generated always as identity primary key,
  file_id uuid references public.ingestion_files (id) on delete set null,
  job_id uuid references public.ingestion_jobs (id) on delete set null,
  level text not null default 'info' check (level in ('debug', 'info', 'warn', 'error')),
  message text not null,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists ingestion_logs_created_idx
  on public.ingestion_logs (created_at desc);
create index if not exists ingestion_logs_file_idx
  on public.ingestion_logs (file_id, created_at desc);

-- ---------------------------------------------------------------------------
-- ربط الأسئلة المستخرجة بمصدرها ومنع التكرار بالبصمة
-- question_bank_id / staging_id نصيان وبدون FK عن قصد: جداول البنك اتعملت
-- خارج الـmigrations (schema drift معروف) ونوع معرّفها (bank_row_id) نصي في
-- أدوات التحميل؛ إضافة FK تُراجع بعد تأكيد النوع على القاعدة الحية.
-- ---------------------------------------------------------------------------
create table if not exists public.ingestion_question_links (
  id uuid primary key default gen_random_uuid(),
  fingerprint text not null unique,
  question_bank_id text,
  staging_id text,
  source_file_id uuid references public.ingestion_files (id) on delete set null,
  source_page integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ingestion_question_links_file_idx
  on public.ingestion_question_links (source_file_id, source_page);

-- ---------------------------------------------------------------------------
-- RLS: owner/admin فقط، بنفس نمط المشروع (platform_admins + OWNER_EMAIL،
-- انظر src/lib/auth.ts getPlatformAdmin). الـservice role يتجاوز RLS وهو
-- طريق الكتابة الفعلي من السيرفر (store.ts). لا وصول لأي مستخدم آخر.
-- ---------------------------------------------------------------------------
alter table public.ingestion_settings enable row level security;
alter table public.ingestion_files enable row level security;
alter table public.ingestion_jobs enable row level security;
alter table public.ingestion_logs enable row level security;
alter table public.ingestion_question_links enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array[
    'ingestion_settings', 'ingestion_files', 'ingestion_jobs',
    'ingestion_logs', 'ingestion_question_links'
  ]
  loop
    execute format('drop policy if exists %I on public.%I', t || '_owner_all', t);
    execute format(
      'create policy %I on public.%I for all to authenticated '
      || 'using (exists (select 1 from public.platform_admins pa where pa.user_id = auth.uid()) '
      || 'and lower(coalesce(auth.jwt() ->> ''email'', '''')) = ''alkhnanyaslam@gmail.com'') '
      || 'with check (exists (select 1 from public.platform_admins pa where pa.user_id = auth.uid()) '
      || 'and lower(coalesce(auth.jwt() ->> ''email'', '''')) = ''alkhnanyaslam@gmail.com'')',
      t || '_owner_all', t
    );
  end loop;
end $$;

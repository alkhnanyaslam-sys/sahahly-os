-- 052_contest_extracted_text.sql
-- نص الملف المستخرج، ومخرجات التوليد (ملخص/أسئلة) في جدول واحد.
--
-- السبب: التصنيف والجودة والملخص والأسئلة كلهم بيقروا من نص واحد استُخرج مرة
-- واحدة. تخزينه على الصف يمنع إعادة قراءة الملف في كل مرحلة، ويمنع اختلاف
-- النص بين مرحلة ومرحلة.

begin;

alter table public.contest_uploads
  add column if not exists extracted_text text,
  add column if not exists extracted_pages jsonb,
  add column if not exists text_state text not null default 'pending'
    check (text_state in ('pending', 'ok', 'scanned', 'failed')),
  add column if not exists extracted_chars integer,
  add column if not exists extracted_at timestamptz;

create index if not exists contest_uploads_text_state_idx
  on public.contest_uploads (text_state);

-- مخرجات التوليد: صف واحد لكل (ملف، نوع). إعادة التشغيل بتحدّث نفس الصف.
create table if not exists public.contest_generated (
  id uuid primary key default gen_random_uuid(),
  upload_id uuid not null references public.contest_uploads (id) on delete cascade,
  kind text not null check (kind in ('summary', 'quiz')),
  content jsonb not null,
  -- تحقق حتمي: كم اقتباسًا وُجد في النص، وكم أُسقط، وكم سؤالًا رُفض.
  verified_count integer not null default 0,
  dropped_count integer not null default 0,
  model text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (upload_id, kind)
);

create index if not exists contest_generated_upload_idx
  on public.contest_generated (upload_id, kind);

alter table public.contest_generated enable row level security;
-- من غير سياسات: السيرفر فقط، والطالب بيشوف مخرجات ملفه من مسار محمي.

commit;

-- رفع فيديو مستمر وقابل للاستئناف (١ يناير ٢٠٢٧)
-- additive فقط: حالة رفع متعدد الأجزاء على نفس المحاضرة، بلا حذف بيانات.
-- client_upload_id ثابت من متصفح المدرس قبل إنشاء المحاضرة، فإعادة
-- المحاولة بعد انقطاع/تحديث ترجع لنفس المحاضرة بدل تكرارها.

begin;

alter table public.video_lectures
  add column if not exists client_upload_id uuid,
  add column if not exists upload_id text,
  add column if not exists upload_part_size_bytes bigint,
  add column if not exists upload_total_parts integer,
  add column if not exists upload_completed_parts jsonb not null default '[]'::jsonb,
  add column if not exists upload_uploaded_bytes bigint not null default 0,
  add column if not exists upload_error text,
  add column if not exists upload_updated_at timestamptz;

create unique index if not exists video_lectures_teacher_client_upload_idx
  on public.video_lectures (teacher_id, client_upload_id)
  where client_upload_id is not null;

create index if not exists video_lectures_teacher_upload_state_idx
  on public.video_lectures (teacher_id, status, upload_updated_at desc)
  where status in ('uploading', 'upload_failed');

alter table public.video_lectures
  drop constraint if exists video_lectures_status_check;

alter table public.video_lectures
  add constraint video_lectures_status_check
  check (status in (
    'draft', 'uploading', 'upload_failed', 'processing',
    'pending_provider', 'ready', 'published', 'archived',
    'expired', 'deleted'
  ));

commit;

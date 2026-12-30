-- بارت 1: طالب واحد مع أكثر من مدرس/مجموعة، تقييم إلكتروني مؤقت،
-- إشعارات قابلة للفتح من الشاشة، وربط طلب الانضمام بحساب الطالب.
begin;

drop index if exists public.students_portal_user_id_key;
create unique index if not exists students_portal_teacher_group_key
  on public.students (portal_user_id, teacher_id, coalesce(group_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where portal_user_id is not null;
create index if not exists students_portal_teacher_group_idx
  on public.students (portal_user_id, teacher_id, group_id)
  where portal_user_id is not null;

alter table public.enrollment_requests
  add column if not exists portal_user_id uuid references auth.users(id) on delete set null;
create index if not exists enrollment_requests_portal_idx
  on public.enrollment_requests (portal_user_id, created_at desc)
  where portal_user_id is not null;

alter table public.assessments
  add column if not exists duration_minutes integer,
  add column if not exists expected_question_count integer,
  add column if not exists published_at timestamptz;
alter table public.assessments drop constraint if exists assessments_duration_minutes_check;
alter table public.assessments add constraint assessments_duration_minutes_check
  check (duration_minutes is null or duration_minutes between 1 and 600);
alter table public.assessments drop constraint if exists assessments_expected_question_count_check;
alter table public.assessments add constraint assessments_expected_question_count_check
  check (expected_question_count is null or expected_question_count between 1 and 500);

alter table public.assessment_questions
  add column if not exists model_answer text;

alter table public.assessment_attempts
  add column if not exists roster_student_id uuid references public.students(id) on delete set null,
  add column if not exists student_code_snapshot text,
  add column if not exists started_at timestamptz;
create index if not exists assessment_attempts_roster_idx
  on public.assessment_attempts (roster_student_id, assessment_id)
  where roster_student_id is not null;

alter table public.notifications
  add column if not exists action_url text;
alter table public.notifications drop constraint if exists notifications_action_url_check;
alter table public.notifications add constraint notifications_action_url_check
  check (action_url is null or action_url like '/student/%');

-- أحداث حماية المحتوى: كشف وتوثيق فقط، لا ادعاء منع تصوير خارجي.
create table if not exists public.content_protection_events (
  id uuid primary key default gen_random_uuid(),
  portal_user_id uuid not null references auth.users(id) on delete cascade,
  surface text not null check (surface in ('assessment','video','bank_quiz','exam_round')),
  resource_id text,
  event_type text not null check (event_type in ('hidden','blur','print_screen','copy','context_menu','shortcut','fullscreen_exit')),
  created_at timestamptz not null default now()
);
create index if not exists content_protection_events_user_idx
  on public.content_protection_events (portal_user_id, created_at desc);
alter table public.content_protection_events enable row level security;

commit;

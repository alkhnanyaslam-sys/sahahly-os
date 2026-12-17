-- تواريخ امتحانات الطالب: المعسكر بيقرأ أقرب امتحان قادم لكل مادة.
-- المفتاح فيه exam_on لأن الطالب له امتحان نصف العام وآخر العام في نفس المادة.

begin;

create table if not exists public.student_exam_dates (
  user_id    uuid not null references auth.users (id) on delete cascade,
  subject    text not null,
  exam_on    date not null,
  created_at timestamptz not null default now(),
  primary key (user_id, subject, exam_on)
);

create index if not exists student_exam_dates_due_idx
  on public.student_exam_dates (user_id, exam_on);

-- الوصول من السيرفر فقط، مثل student_mistakes: لا سياسات.
alter table public.student_exam_dates enable row level security;

commit;

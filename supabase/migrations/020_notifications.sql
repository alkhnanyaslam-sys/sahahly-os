-- إشعارات داخلية من المدرس لطلبته.
--
-- القاعدة: المدرس يكتب إشعارًا لطالب واحد أو مجموعة أو كل طلبته، والطالب يشوفه
-- أول ما يفتح المنصة. لا شيء يُرسل تلقائيًا على واتساب: زر واتساب في شاشة
-- المدرس يفتح محادثة برسالة جاهزة، والإرسال بيد المدرس.
--
-- لا يوجد إرسال خارجي هنا، ولا جدول سجلات إرسال، لأن الإرسال ليس من وظيفة السيرفر.

begin;

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 120),
  body text not null check (char_length(body) between 2 and 2000),
  -- الجمهور: كل طلبة المدرس، أو مجموعة واحدة بعينها.
  audience text not null default 'all' check (audience in ('all', 'group')),
  group_id uuid references public.groups(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint notifications_group_required check (
    (audience = 'all' and group_id is null) or (audience = 'group' and group_id is not null)
  )
);

create index if not exists notifications_teacher_created_idx
  on public.notifications (teacher_id, created_at desc);

alter table public.notifications enable row level security;

-- القراءة لكل طالب على حدة: صف واحد لكل (إشعار، طالب) عند أول فتح.
create table if not exists public.notification_reads (
  notification_id uuid not null references public.notifications(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (notification_id, user_id)
);

create index if not exists notification_reads_user_idx
  on public.notification_reads (user_id);

alter table public.notification_reads enable row level security;

commit;

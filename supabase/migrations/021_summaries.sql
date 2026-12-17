-- مولد الملخصات: كل توليد يُحفظ بصف مستقل، بنوعه ومصدره.
-- الطالب: سريع / بسيط / مفصل. المدرس: متقدم.
-- المصدر إما ملف رفعه صاحبه (فالملخص يقتبس منه ويتحقق من الاقتباس)
-- أو الموضوع من المنهج (فالصفحة تقول بصراحة إن مفيش ملف).

begin;

create table if not exists public.student_summaries (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references auth.users (id) on delete cascade,
  subject            text not null,
  topic              text,
  kind               text not null check (kind in ('quick', 'simple', 'detailed')),
  -- material: مبني على ملف في student_materials. topic: مبني على المنهج بلا ملف.
  source_kind        text not null check (source_kind in ('material', 'topic')),
  source_material_id uuid references public.student_materials (id) on delete set null,
  source_label       text not null,
  content            jsonb not null,
  -- تحقق حتمي: كم اقتباسًا وُجد فعلًا في نص الملف، وكم اقتباسًا أُسقط لأنه غير موجود.
  verified_quotes    integer not null default 0,
  dropped_quotes     integer not null default 0,
  created_at         timestamptz not null default now()
);

create index if not exists student_summaries_user_idx
  on public.student_summaries (user_id, created_at desc);

-- الوصول من السيرفر فقط، زي بقية جداول الطالب.
alter table public.student_summaries enable row level security;

create table if not exists public.teacher_summaries (
  id           uuid primary key default gen_random_uuid(),
  teacher_id   uuid not null references public.teachers (id) on delete cascade,
  subject      text not null,
  topic        text not null,
  kind         text not null default 'advanced' check (kind in ('advanced')),
  -- file: ملف رفعه المدرس. text: نص لصقه. الملخص المتقدم لا يُبنى بلا مصدر.
  source_kind  text not null check (source_kind in ('file', 'text')),
  source_label text not null,
  content      jsonb not null,
  created_at   timestamptz not null default now()
);

create index if not exists teacher_summaries_teacher_idx
  on public.teacher_summaries (teacher_id, created_at desc);

alter table public.teacher_summaries enable row level security;

commit;

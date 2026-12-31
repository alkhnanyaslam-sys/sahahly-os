-- تنظيم فيديو نظملي في كورسات/باكيدجات مرتبة (١ يناير ٢٠٢٧)
-- additive فقط: جدول كورسات وأعمدة ترتيب/ربط، بلا حذف أي بيانات.
-- المحاضرات القديمة تُنقل تلقائيًا إلى كورس «محاضرات سابقة» لكل
-- مدرس ومجموعة، بنفس ترتيب إنشائها، وتفضل ظاهرة وشغالة.

begin;

create table if not exists public.video_courses (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  title text not null check (char_length(title) between 2 and 200),
  description text check (description is null or char_length(description) <= 2000),
  cover_path text check (cover_path is null or char_length(cover_path) <= 512),
  sort_order integer not null default 0,
  status text not null default 'active' check (status in ('active', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists video_courses_teacher_group_idx
  on public.video_courses (teacher_id, group_id, status, sort_order, created_at);

alter table public.video_lectures
  add column if not exists course_id uuid references public.video_courses (id) on delete set null,
  add column if not exists sort_order integer not null default 0;
create index if not exists video_lectures_course_order_idx
  on public.video_lectures (course_id, status, sort_order, created_at);

-- نقل آمن للمحاضرات القديمة: كورس سابق واحد لكل مدرس/مجموعة عند الحاجة.
do $$
declare
  pair record;
  legacy_course_id uuid;
  next_order integer;
begin
  for pair in
    select distinct teacher_id, group_id
    from public.video_lectures
    where course_id is null and status <> 'deleted'
  loop
    select id into legacy_course_id
    from public.video_courses
    where teacher_id = pair.teacher_id
      and group_id = pair.group_id
      and title = 'محاضرات سابقة'
    order by created_at
    limit 1;

    if legacy_course_id is null then
      select coalesce(max(sort_order), -1) + 1 into next_order
      from public.video_courses
      where teacher_id = pair.teacher_id and group_id = pair.group_id;
      insert into public.video_courses (teacher_id, group_id, title, description, sort_order)
      values (pair.teacher_id, pair.group_id, 'محاضرات سابقة', 'محاضرات كانت موجودة قبل تنظيم الكورسات.', next_order)
      returning id into legacy_course_id;
    end if;

    with ordered as (
      select id, row_number() over (order by coalesce(published_at, created_at), created_at, id) - 1 as rn
      from public.video_lectures
      where teacher_id = pair.teacher_id
        and group_id = pair.group_id
        and course_id is null
        and status <> 'deleted'
    )
    update public.video_lectures lecture
    set course_id = legacy_course_id,
        sort_order = ordered.rn,
        updated_at = now()
    from ordered
    where lecture.id = ordered.id;
  end loop;
end $$;

alter table public.video_courses enable row level security;
revoke all on public.video_courses from anon, authenticated;

commit;

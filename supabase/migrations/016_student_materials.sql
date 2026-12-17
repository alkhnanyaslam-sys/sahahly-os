-- مواد الطالب: ملف PDF مرفوع، وحالة قراءته، وملخصه.
-- النص المستخرج محدود الطول في الصف؛ النص الكامل يُحفظ كملف نصي بجوار الملف الأصلي.

begin;

create table if not exists public.student_materials (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  storage_path   text not null,
  text_path      text,
  file_name      text not null,
  byte_size      integer not null,
  page_count     integer,
  -- النص المستخرج (محدود) أو null لو الملف صور ممسوحة ومفيش نص
  extracted_text text,
  text_truncated boolean not null default false,
  -- pending / ok / scanned / failed: الممسوح يُرفض بصراحة بدل ملخص ملفّق
  text_state     text not null default 'pending'
                 check (text_state in ('pending', 'ok', 'scanned', 'failed')),
  summary        text,
  created_at     timestamptz not null default now()
);

create index if not exists student_materials_user_idx
  on public.student_materials (user_id, created_at desc);

-- الوصول من السيرفر فقط، زي بقية جداول الطالب.
alter table public.student_materials enable row level security;

commit;

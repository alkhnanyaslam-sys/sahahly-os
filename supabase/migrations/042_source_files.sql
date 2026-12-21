-- 042_source_files.sql
-- خريطة الملفات: أي كتاب/درس على الدرايف، وأول وآخر صفحة بالـPDF وبالمطبوعة.
--
-- السبب: 486 صف محجوز محتاج أصل ناقص، ولين الأشكال عنده 38 ورقة وزارة بس ومفيش
-- أي PDF من الكتب. الجدول ده هو المفتاح الوحيد اللي بيربط الصف بالملف.
--
-- التحويل بين الصفحتين **جوه الدرس** مش على الكتاب كله: الإزاحة في كيان +7 بس
-- بتتكسر عند أول صفحة إعلانية جوه الكتاب، وفي ورقة 32 الإزاحة +2. فمفيش إزاحة
-- ثابتة، واللي بيفتح بيه الأداة هو المدى المسجّل لكل درس.
--
-- confidence: 'confirmed' اتقرأ وتأكد، 'probable' مرشّح وممنوع يستخدم في أي
-- إصلاح تلقائي. الصف اللي مداه مش متأكد بيتساب فاضي بدل ما يتحسب.

create table if not exists public.source_files (
  id uuid primary key default gen_random_uuid(),
  source_book text not null,
  lesson_key text,
  drive_id text not null,
  file_name text not null,
  first_page int,
  last_page int,
  first_page_printed int,
  last_page_printed int,
  key_drive_id text,
  level text,
  confidence text not null check (confidence in ('confirmed', 'probable')),
  imported_at timestamptz not null default now()
);

-- المفتاح الطبيعي: نفس الملف لنفس الكتاب مش بيتكرر، والدرس الفاضي بيتعامل كقيمة واحدة.
create unique index if not exists source_files_book_file_lesson_idx
  on public.source_files (source_book, drive_id, coalesce(lesson_key, ''));

alter table public.source_files enable row level security;
-- من غير سياسات: السيرفر فقط، زي contest_whatsapp_events.

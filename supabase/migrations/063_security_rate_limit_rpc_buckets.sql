-- أمن 3 (2026-12-28): أقل صلاحيات لدوال حد المعدل والبحث، RLS دفاعي،
-- وقيود MIME للحاويات. لا حذف بيانات ولا تغيير مخطط جداول التطبيق.
--
-- الثغرة: bump_rate_limit كانت ممنوحة anon/authenticated،
-- وrefund_rate_limit بلا revoke أصلًا (تنفيذ public افتراضيًا).
-- أي زائر بالمفتاح العام كان يقدر:
--   * يردّ محاولاته من العدّاد فيتجاوز كل حدود المنصة (أكواد، برومو،
--     توليد، رفع إثباتات...)،
--   * أو يزوّد عدّاد غيره فيقفله.
-- النداء الشرعي الوحيد من السيرفر بعميل service_role (rate-limit.ts).

begin;

revoke all on function public.bump_rate_limit(text, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.bump_rate_limit(text, text, integer, integer)
  to service_role;

revoke all on function public.refund_rate_limit(text, text, integer)
  from public, anon, authenticated;
grant execute on function public.refund_rate_limit(text, text, integer)
  to service_role;

-- دوال خادمية فقط كانت مكشوفة بتنفيذ public/anon: بحث الكتب الخارجية
-- وعدّادات البنك وتحديث كاشاتها. نداؤها الشرعي من السيرفر بس.
revoke all on function public.match_external_chunks(uuid, uuid, uuid, text, text, integer)
  from public, anon, authenticated;
grant execute on function public.match_external_chunks(uuid, uuid, uuid, text, text, integer)
  to service_role;

revoke all on function public.bank_chapters(text[], text[], boolean)
  from public, anon, authenticated;
grant execute on function public.bank_chapters(text[], text[], boolean)
  to service_role;

revoke all on function public.printable_counts(text[], text[], boolean)
  from public, anon, authenticated;
grant execute on function public.printable_counts(text[], text[], boolean)
  to service_role;

revoke all on function public.refresh_bank_chapters_cache()
  from public, anon, authenticated;
grant execute on function public.refresh_bank_chapters_cache() to service_role;

revoke all on function public.refresh_bank_chapters_cache(boolean)
  from public, anon, authenticated;
grant execute on function public.refresh_bank_chapters_cache(boolean) to service_role;

revoke all on function public.refresh_bank_summaries()
  from public, anon, authenticated;
grant execute on function public.refresh_bank_summaries() to service_role;

revoke all on function public.refresh_printable_counts_cache()
  from public, anon, authenticated;
grant execute on function public.refresh_printable_counts_cache() to service_role;

-- جداول بلا RLS (نسخ احتياطية قديمة _bak_/_qb_ وكاشات عدّادات):
-- مفيش منح anon/authenticated عليها أصلًا، وتفعيل RLS بلا سياسات
-- بيقفلها دفاعيًا حتى لو اتمنحت بالغلط بعدين. service_role بيعدي.
do $$
declare
  t record;
begin
  for t in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
  loop
    execute format('alter table public.%I enable row level security', t.relname);
  end loop;
end $$;

-- حاويات التخزين (كلها خاصة ما عدا site-assets العامة قصدًا):
-- student-material: الكود بيقبل صورة صفحة (JPEG/PNG/WebP) وPDF،
-- لكن الحاوية كانت pdf/text بس فرفع الصور كان بيترفض من التخزين.
update storage.buckets
set allowed_mime_types = array['application/pdf', 'text/plain', 'image/jpeg', 'image/png', 'image/webp']
where id = 'student-material';

-- external-books: PDF بس، زي ما مسار الرفع بيفرض بالتوقيع.
update storage.buckets
set allowed_mime_types = array['application/pdf']
where id = 'external-books';

-- question-figures: أشكال أسئلة مولّدة خادميًا (صور فقط) بسقف حجم.
update storage.buckets
set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'],
    file_size_limit = coalesce(file_size_limit, 10485760)
where id = 'question-figures';

-- paper-transcripts: نصوص فقط بسقف حجم.
update storage.buckets
set file_size_limit = coalesce(file_size_limit, 5242880)
where id = 'paper-transcripts';

commit;

-- تراجع 063 (لا يُنصح به: بيرجّع ثغرة تجاوز حد المعدل).
begin;
grant execute on function public.bump_rate_limit(text, text, integer, integer) to anon, authenticated;
grant execute on function public.refund_rate_limit(text, text, integer) to public, anon, authenticated;
update storage.buckets set allowed_mime_types = array['application/pdf', 'text/plain'] where id = 'student-material';
update storage.buckets set allowed_mime_types = null where id = 'external-books';
update storage.buckets set allowed_mime_types = null, file_size_limit = null where id = 'question-figures';
update storage.buckets set file_size_limit = null where id = 'paper-transcripts';
commit;
-- ملحوظة: RLS المفعّل على جداول النسخ/الكاش لا يُعطّل في التراجع قصدًا.

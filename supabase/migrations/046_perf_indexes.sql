-- فهارس أداء (٢٢ ديسمبر ٢٠٢٦) — additive فقط، من غير حذف أو تعديل بيانات.
--
-- السبب المقيس: بنك ~١٢٠ ألف سؤال من غير أي فهرس على subject/answer_status،
-- فكل عدّاد وتصفح بنك وكويز كان مسحًا كاملًا لجدول عريض، ومع تكراره من
-- instances كتير قاعدة البيانات اتشبعت وصفحة تسجيل الطالب وقعت 503.
--
-- CONCURRENTLY عشان الإنشاء مايقفلش الكتابة على البنك أثناء التحميلات.
-- ملحوظة: CREATE INDEX CONCURRENTLY ماينفعش جوه transaction، فالملف ده
-- بيتنفذ عبارة عبارة بره أي transaction (Management API / psql مباشر).

create index concurrently if not exists question_bank_subject_status_id_idx
  on public.question_bank (subject, answer_status, id);

create index concurrently if not exists question_bank_status_id_idx
  on public.question_bank (answer_status, id);

create index concurrently if not exists question_bank_source_book_idx
  on public.question_bank (source_book text_pattern_ops);

create index concurrently if not exists subject_grades_track_idx
  on public.subject_grades (track_id, subject_id);

create index concurrently if not exists subject_grades_grade_idx
  on public.subject_grades (grade_id, subject_id);

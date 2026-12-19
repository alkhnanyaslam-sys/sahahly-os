-- مصدر الأسلوب: أي ناتج اتولد بمرجع من كتاب خارجي بيتسجل معاه الناشر ونوع الكتاب.
-- ده سجل داخلي (مش بيتعرض للطالب)، ووجوده هو اللي يخلي «الكتاب بيحدد المستوى»
-- قابل للتحقق بعدين بدل ما يبقى كلام.

alter table question_bank add column if not exists style_sources jsonb;
alter table student_materials add column if not exists style_sources jsonb;
alter table student_summaries add column if not exists style_sources jsonb;
alter table teacher_summaries add column if not exists style_sources jsonb;

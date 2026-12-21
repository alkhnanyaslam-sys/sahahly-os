-- 043_answer_page_columns.sql
-- صفحة الإجابة في الكتاب، منفصلة عن صفحة السؤال.
--
-- السبب: ترانش الكيمياء 18e بيشهد على صفحة الإجابة لكل صف (٢٨ صف essays)،
-- والقاعدة مكانش فيها عمود ليها. الفوليو اللي بيتقرا من الصفحة نفسها مش محسوب،
-- فالصفين لازم يتخزنوا كقراءة مش كاشتقاق.
--
-- nullable عن قصد: الصفوف القديمة ملهاش قراءة، وغياب القراءة مش صفر.

alter table public.question_bank add column if not exists answer_page_pdf int;
alter table public.question_bank add column if not exists answer_page_printed int;

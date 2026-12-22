-- View خفيفة لعدّادات البنك وتصفح الطالب (٢٢ ديسمبر ٢٠٢٦) — additive فقط.
--
-- العدّاد كان بيجلب model_answer وparts وfigures كاملة لكل صف من ~١٢١ ألف
-- صف عشان يحكم isPrintable، فالمسح بيخنق قاعدة البيانات وبيفشل تحت
-- الضغط. الـview دي بترجع الحكم جاهز (فيه إجابة؟ أجزاء ناقصة؟ أول شكل)
-- من غير النصوص الثقيلة. الحكم نفسه لسه isPrintable في الكود.

create or replace view public.question_bank_light as
select
  id, subject, topic, language, format, question, options, options_latex,
  (figures -> 0) as first_figure,
  has_figure, needs_figure, answer_status,
  (model_answer is not null and btrim(model_answer) <> '') as has_model_answer,
  case when jsonb_typeof(parts) = 'array' then jsonb_array_length(parts) else 0 end as parts_count,
  case when jsonb_typeof(parts) = 'array' then exists (
    select 1 from jsonb_array_elements(parts) as part
    where coalesce(btrim(part ->> 'answer'), '') = ''
  ) else false end as parts_missing_answer,
  answer_confirmed, row_state, correct_index, preferred, passage_id,
  source_book, figure_quarantined, key_multi
from public.question_bank;

grant select on public.question_bank_light to service_role;

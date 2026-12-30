-- 086: شرح مستقل على سؤال التقييم.
--
-- ليه ضرورية: شرح سؤال المدرس (من البنك وقت الاختيار، أو AI، أو
-- يده، أو الاستيراد) مالوش مكان يتحفظ فيه غير model_answer، فكان
-- بيضيع لو النموذج موجود أو بيتلخبط معاه. العمود ده بيحفظ الشرح
-- لقطةً على السؤال، وbank_question_id بيضل رابط المصدر للمعاينة.
-- إضافة عمود nullable بس: مفيش صف قائم بيتغير ومفيش بيانات بنك
-- بتتلمس. الكود بيشتغل قبلها وبعدها (بديل model_answer).
-- التراجع: supabase/migrations/rollback/086_assessment_question_explanation_down.sql
-- (بيرفض لو فيه شروح محفوظة، حتى لا تضيع.)

begin;

alter table public.assessment_questions
  add column if not exists explanation text;

commit;

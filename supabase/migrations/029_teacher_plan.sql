-- 029_teacher_plan.sql
-- الباقة المدفوعة للمدرس، عشان حدود الباقات تبقى قابلة للفرض في التطبيق.
--
-- قبل كده مكنش في مكان بيتخزن فيه نوع الباقة، فالموقع كان بيعرض على الصفحة
-- الرئيسية «حتى 150 طالب» و«تصحيح حتى 300 ورقة شهريًا» ومفيش أي حاجة بتفرضهم.
-- القيمة الافتراضية starter لأن ده أقل باقة مدفوعة، والتجربة المجانية بتاخد نفس حدودها.

ALTER TABLE teachers
  ADD COLUMN IF NOT EXISTS plan text NOT NULL DEFAULT 'starter';

ALTER TABLE teachers
  DROP CONSTRAINT IF EXISTS teachers_plan_check;

ALTER TABLE teachers
  ADD CONSTRAINT teachers_plan_check
  CHECK (plan = ANY (ARRAY['starter'::text, 'pro'::text, 'center'::text]));

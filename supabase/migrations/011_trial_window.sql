-- نافذة تجربة مجانية محددة لتسجيل المدرس الجديد
-- يُطبَّق يدويًا مثل بقية الترحيلات.

begin;

alter table public.teachers
  add column if not exists trial_ends_at timestamptz;

comment on column public.teachers.trial_ends_at is
  'نهاية فترة التجربة المجانية (سبعة أيام من التسجيل). تُفرض فقط عندما subscription_status = ''trial''.';

-- المدرسون الحاليون: لا أحد يُقفل بأثر رجعي.
-- من كان حالته trial ولم يكن له تاريخ نهاية، تُمنح له سبعة أيام من الآن.
update public.teachers
   set trial_ends_at = now() + interval '7 days'
 where trial_ends_at is null
   and subscription_status = 'trial';

-- من كان مشتركًا فعليًا لا يحتاج تاريخ نهاية تجربة.
-- (تبقى القيمة null بلا أثر لأن الفرض مشروط بالحالة trial.)

commit;

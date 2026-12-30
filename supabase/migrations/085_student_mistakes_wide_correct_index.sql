-- 085: توسيع قيد correct_index في student_mistakes من 0..3 إلى 0..9.
--
-- أسئلة تقييم المدرس بتوصل 8 اختيارات، وأسئلة الكويز/الجولة لحد 10،
-- فغلطة على سؤال صحه الاختيار الخامس كانت هتفشل إدخالها في
-- «أخطائي» بالقيد القديم. توسيع فقط: مفيش صف قائم بيتغير، ومفيش
-- بيانات بنك بتتلمس.
-- التراجع: supabase/migrations/rollback/085_student_mistakes_wide_correct_index_down.sql
-- (بيرفض لو فيه صفوف correct_index أكبر من 3، حتى لا تضيع أخطاء.)

begin;

alter table public.student_mistakes
  drop constraint if exists student_mistakes_correct_index_check;

alter table public.student_mistakes
  add constraint student_mistakes_correct_index_check
  check (correct_index is null or (correct_index >= 0 and correct_index <= 9));

commit;

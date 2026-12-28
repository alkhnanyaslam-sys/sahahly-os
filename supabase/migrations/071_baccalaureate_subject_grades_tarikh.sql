-- 071: ربط مواد البكالوريا بالحساب + تصنيف «التاريخ الوطني»
-- (قبول أولى/تانية، 28 ديسمبر 2026).
--
-- العطل: طالب أولى/تانية بكالوريا كان يرى صفر مواد والكويز يرجع
-- 400، رغم تحميل أسئلة البكالوريا وزرع 17 منهجًا في 061. السبب:
-- طبقة التخصيص تقرأ الخريطة التشغيلية subject_grades، وبذرة 061
-- زرعت مواد البكالوريا في curriculum_subjects فقط دون نسخها
-- للخريطة التشغيلية. الأسئلة موجودة لكن لا مادة تفتحها.
--
-- النطاق: أولى بكالوريا المنشورة (11 مادة) + تانية بكالوريا المواد
-- المؤكدة المزروعة في 061 لكل مسار (أساسي + تخصصي مؤكد جزئيًا) —
-- مناهج تانية تظل draft كما هي، ولا مادة غير مؤكدة تُخترع، ولا
-- خلط بين المسارات: كل مسار يأخذ مواد منهجه هو فقط. تالتة
-- بكالوريا بلا مواد أصلًا فلا يمسها شيء. (طُبق الزرع حيًا
-- 28 ديسمبر فصارت subject_grades ‏171؛ إعادة التشغيل no-op.)
--
-- التصنيف المثبت: 740 سؤال تانية بكالوريا محمّلة باسم مادة
-- «التاريخ الوطني» (bac2 + bac-launch)، وهو اسم لا صف له في
-- subjects فلا يظهر لأي طالب ولا يدخل أي كويز. المادة الأساسية
-- المؤكدة في مناهج تانية بكالوريا الأربعة هي «التاريخ»، فتُعاد
-- تسمية المادة على تلك الصفوف فقط (الصف/النظام/المسار كما هي،
-- والفصول تحتفظ بعناوينها). لا حذف ولا مساس بنص سؤال أو إجابة.
--
-- أخيرًا تحديث ملخصي العدّادات والفصول عشان الرقم المعروض يطابق
-- التصنيف الجديد فورًا بدل انتظار كرون الغد.

begin;

insert into public.subject_grades (subject_id, grade_id, track_id)
select cs.subject_id, c.grade_id, c.track_id
from public.curricula c
join public.education_systems sy
  on sy.id = c.system_id and sy.name = 'البكالوريا المصرية'
join public.education_grades gr
  on gr.id = c.grade_id and gr.sort_order in (1, 2)
join public.academic_years ay
  on ay.id = c.academic_year_id and ay.code = '2026/2027'
join public.curriculum_subjects cs
  on cs.curriculum_id = c.id
where not exists (
  select 1 from public.subject_grades sg
  where sg.subject_id = cs.subject_id
    and sg.grade_id = c.grade_id
    and sg.track_id is not distinct from c.track_id
);

update public.question_bank
set subject = 'التاريخ'
where subject = 'التاريخ الوطني'
  and grade = 2
  and system = 'baccalaureate';

commit;

select public.refresh_printable_counts_cache();
select public.refresh_bank_chapters_cache(false);
select public.refresh_bank_chapters_cache(true);

-- 061: بذرة المناهج من البنية القائمة فعلًا — idempotent، additive فقط.
-- السبب: 055 أنشأت الجداول والأنظمة/الصفوف/المسارات لكن بلا أي صف curricula،
-- فظل قسم «المناهج والأنظمة» فارغًا وأساس تصنيف أولى/تانية/بكالوريا بلا بذرة.
-- المصادر: خريطة المواد التشغيلية الحالية (subject_grades) للثانوية العامة،
-- وdocs/curriculum-official-research.md للبكالوريا (قرار 234 + صفحات مناهج
-- 2026-2027 الرسمية). غير المؤكد = draft ولا يُخترع.
-- لا لمس لبنك الأسئلة ولا الحسابات ولا subject_grades نفسها.

begin;

-- 1) الثانوية العامة 2026/2027: منهج لكل صف/شعبة قائمة، ومواده كما هي في
--    subject_grades بالضبط. صفوف legacy بـtrack_id=null في صفوف لها شعب
--    لا تُزرع (لا تُعامل كمشتركة، مطابقة لطبقة التخصيص).
insert into public.curricula
  (system_id, grade_id, track_id, academic_year_id, name, version, status, source_note, source_url, published_at)
select sy.id, gr.id, tr.id, ay.id,
       sy.name || ' — ' || gr.name || coalesce(' — ' || tr.name, '') || ' — ' || ay.code,
       1, 'published',
       'بذرة 061 من خريطة المواد التشغيلية الحالية subject_grades؛ قرار 234 لسنة 2025',
       'https://moe.gov.eg/what-s-on/news/17-9-25-1/', now()
from public.education_systems sy
join public.education_stages st on st.system_id = sy.id and st.name = 'الثانوية'
join public.education_grades gr on gr.stage_id = st.id
left join public.education_tracks tr on tr.grade_id = gr.id
join public.academic_years ay on ay.code = '2026/2027'
where sy.name = 'التعليم العام'
  and (gr.has_tracks = (tr.id is not null))
  and not exists (
    select 1 from public.curricula c
    where c.system_id = sy.id and c.grade_id = gr.id
      and c.track_id is not distinct from tr.id
      and c.academic_year_id = ay.id and c.version = 1
  );

insert into public.curriculum_subjects
  (curriculum_id, subject_id, term_id, requirement, sort_order, status)
select c.id, sg.subject_id, t.id,
       case when s.name in ('التربية الدينية الإسلامية','التربية الدينية المسيحية',
                            'التربية الوطنية','التربية الرياضية',
                            'اللغة الأجنبية الثانية','البرمجة والذكاء الاصطناعي')
            then 'pass_fail' else 'core' end,
       s.sort_order, 'published'
from public.curricula c
join public.education_systems sy on sy.id = c.system_id and sy.name = 'التعليم العام'
join public.academic_years ay on ay.id = c.academic_year_id and ay.code = '2026/2027'
join public.subject_grades sg
  on sg.grade_id = c.grade_id
 and sg.track_id is not distinct from c.track_id
join public.subjects s on s.id = sg.subject_id
join public.academic_terms t on t.code = 'full_year'
on conflict (curriculum_id, subject_id, term_id) do nothing;

-- 2) البكالوريا المصرية — الصف الأول 2026/2027: مواد موحّدة مع العام
--    (قرار 234، واستمرارها مؤكد وزاريًا 01/09/2026) فتُنسخ خريطة أولى عام.
insert into public.curricula
  (system_id, grade_id, track_id, academic_year_id, name, version, status, source_note, source_url, published_at)
select sy.id, gr.id, null, ay.id,
       sy.name || ' — ' || gr.name || ' — ' || ay.code,
       1, 'published',
       'مواد الصف الأول موحّدة عام/بكالوريا بقرار 234؛ استمرارها مؤكد 2026',
       'https://moe.gov.eg/what-s-on/news/sep-1-2026/', now()
from public.education_systems sy
join public.education_stages st on st.system_id = sy.id and st.name = 'الثانوية'
join public.education_grades gr on gr.stage_id = st.id and gr.sort_order = 1
join public.academic_years ay on ay.code = '2026/2027'
where sy.name = 'البكالوريا المصرية'
  and not exists (
    select 1 from public.curricula c
    where c.system_id = sy.id and c.grade_id = gr.id and c.track_id is null
      and c.academic_year_id = ay.id and c.version = 1
  );

insert into public.curriculum_subjects
  (curriculum_id, subject_id, term_id, requirement, sort_order, status)
select c.id, cs.subject_id, cs.term_id, cs.requirement, cs.sort_order, 'published'
from public.curricula c
join public.education_systems sy on sy.id = c.system_id and sy.name = 'البكالوريا المصرية'
join public.education_grades gr on gr.id = c.grade_id and gr.sort_order = 1
join public.academic_years ay on ay.id = c.academic_year_id and ay.code = '2026/2027'
join public.curricula gc
  on gc.academic_year_id = ay.id and gc.track_id is null
join public.education_systems gsy on gsy.id = gc.system_id and gsy.name = 'التعليم العام'
join public.education_grades ggr on ggr.id = gc.grade_id and ggr.sort_order = 1
join public.curriculum_subjects cs on cs.curriculum_id = gc.id
on conflict (curriculum_id, subject_id, term_id) do nothing;

-- 3) البكالوريا — الصف الثاني 2026/2027 (بدأ فعليًا): منهج مسودة لكل مسار،
--    لأن القائمة الكاملة لمواد كل مسار غير مؤكدة نصيًا بعد. المواد المزروعة
--    مؤكدة فقط: أساسية جميع المسارات (عربي/لغة أجنبية أولى/تاريخ وطني من
--    صفحات المناهج الرسمية) + أمثلة تخصصية مؤكدة جزئيًا بعناوين صفحات رسمية.
--    إدارة الأعمال والثقافة المالية لا صف لهما في subjects فلا تُخترعان هنا.
insert into public.curricula
  (system_id, grade_id, track_id, academic_year_id, name, version, status, source_note, source_url)
select sy.id, gr.id, tr.id, ay.id,
       sy.name || ' — ' || gr.name || ' — ' || tr.name || ' — ' || ay.code,
       1, 'draft',
       'مسودة: قائمة مواد المسار الكاملة غير مؤكدة نصيًا؛ المزروع مؤكد فقط من صفحات مناهج 2026-2027',
       'https://studentbooks.moe.gov.eg/EgyptianBaccalaureate/CoreSubjects/'
from public.education_systems sy
join public.education_stages st on st.system_id = sy.id and st.name = 'الثانوية'
join public.education_grades gr on gr.stage_id = st.id and gr.sort_order = 2
join public.education_tracks tr on tr.grade_id = gr.id
join public.academic_years ay on ay.code = '2026/2027'
where sy.name = 'البكالوريا المصرية'
  and not exists (
    select 1 from public.curricula c
    where c.system_id = sy.id and c.grade_id = gr.id and c.track_id = tr.id
      and c.academic_year_id = ay.id and c.version = 1
  );

-- أساسية مؤكدة لجميع مسارات الصف الثاني بكالوريا (مسودة داخل منهج مسودة)
insert into public.curriculum_subjects
  (curriculum_id, subject_id, term_id, requirement, sort_order, status)
select c.id, s.id, t.id, 'core', s.sort_order, 'draft'
from public.curricula c
join public.education_systems sy on sy.id = c.system_id and sy.name = 'البكالوريا المصرية'
join public.education_grades gr on gr.id = c.grade_id and gr.sort_order = 2
join public.academic_years ay on ay.id = c.academic_year_id and ay.code = '2026/2027'
join public.subjects s on s.name in ('اللغة العربية','اللغة الإنجليزية','التاريخ')
join public.academic_terms t on t.code = 'full_year'
on conflict (curriculum_id, subject_id, term_id) do nothing;

-- تخصصية مؤكدة جزئيًا بعناوين صفحات رسمية (ليست قوائم كاملة)
insert into public.curriculum_subjects
  (curriculum_id, subject_id, term_id, requirement, sort_order, status)
select c.id, s.id, t.id, 'core', s.sort_order, 'draft'
from public.curricula c
join public.education_systems sy on sy.id = c.system_id and sy.name = 'البكالوريا المصرية'
join public.education_grades gr on gr.id = c.grade_id and gr.sort_order = 2
join public.education_tracks tr on tr.id = c.track_id
join public.academic_years ay on ay.id = c.academic_year_id and ay.code = '2026/2027'
join (values
  ('الطب وعلوم الحياة','الفيزياء'),
  ('الطب وعلوم الحياة','الرياضيات'),
  ('الهندسة وعلوم الحاسب','الكيمياء'),
  ('الآداب والفنون','اللغة الأجنبية الثانية')
) v(track_name, subject_name) on v.track_name = tr.name
join public.subjects s on s.name = v.subject_name
join public.academic_terms t on t.code = 'full_year'
on conflict (curriculum_id, subject_id, term_id) do nothing;

-- 4) البكالوريا — الصف الثالث: الدفعة لم تصل إليه (2027/2028) ولا قائمة
--    مواد رسمية مقروءة؛ مناهج مسودة بلا مواد حتى لا يُخترع شيء.
insert into public.curricula
  (system_id, grade_id, track_id, academic_year_id, name, version, status, source_note, source_url)
select sy.id, gr.id, tr.id, ay.id,
       sy.name || ' — ' || gr.name || ' — ' || tr.name || ' — ' || ay.code,
       1, 'draft',
       'مسودة: الصف الثالث بكالوريا لم يبدأ بعد ولا قائمة مواد رسمية منشورة نصيًا',
       'https://moe.gov.eg/what-s-on/news/thu-20-8/'
from public.education_systems sy
join public.education_stages st on st.system_id = sy.id and st.name = 'الثانوية'
join public.education_grades gr on gr.stage_id = st.id and gr.sort_order = 3
join public.education_tracks tr on tr.grade_id = gr.id
join public.academic_years ay on ay.code = '2027/2028'
where sy.name = 'البكالوريا المصرية'
  and not exists (
    select 1 from public.curricula c
    where c.system_id = sy.id and c.grade_id = gr.id and c.track_id = tr.id
      and c.academic_year_id = ay.id and c.version = 1
  );

commit;

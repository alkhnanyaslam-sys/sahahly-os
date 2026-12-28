-- 074: تقييم صعوبة حقيقي لأسئلة البنك + مستوى «متفوق» (قرار إسلام،
-- 28 ديسمبر 2026): الأسئلة عشوائية نص وصور (25 صورة من كل 100)،
-- متدرجة المستوى، والصعوبة بتتحدد باختيار الطالب أو المدرس.
--
-- ليه عمود جديد: عمود `level` القائم بيحمل الصف الدراسي («الثالث
-- الثانوي») من إدخال المدرس والتحميلات، ومسار حصاد الكويزات بس كتب
-- فيه easy/medium/hard — فهو مش حقل صعوبة يعتمد عليه. `difficulty`
-- هو حقل الصعوبة الوحيد من هنا ورايح، بمعايير مكتوبة في
-- src/lib/quiz-mix-core.ts (BAND_CRITERIA) بتتختم وقت توليد/إدخال
-- السؤال.
--
-- additive فقط: لا حذف ولا تعديل بيانات قائمة، ولا تعبئة رجعية مخترعة
-- — الصف اللي مالوش تقييم بيضل null وبيتحسب «غير مقيّم» في تقرير
-- الخلط لحد ما يتقيّم بجد. الكود بيتحمل غياب العمود قبل التطبيق
-- (بيقرا level القديم لو حرفيًا اسم مستوى) فالنشر قبل الهجرة ما
-- يكسرش كويز ولا ورقة، لكن ختم الصعوبة الجديد ومستوى «متفوق» في
-- جلسة الكويز بيشتغلوا كاملين بعد التطبيق.

begin;

alter table public.question_bank
  add column if not exists difficulty text
  check (difficulty in ('easy', 'medium', 'hard', 'expert'));

comment on column public.question_bank.difficulty is
  'تقييم صعوبة السؤال بمعايير BAND_CRITERIA في src/lib/quiz-mix-core.ts. null = لسه من غير تقييم، ومش بيتلبس مستوى مش بتاعه.';

-- اختيار الخلط بيصفّي بالمادة وبعدين النطاق؛ الفهرس الجزئي على
-- المقيّم بس عشان ما يكبرش على صفوف null.
create index if not exists question_bank_subject_difficulty_idx
  on public.question_bank (subject, difficulty)
  where difficulty is not null;

-- مستوى «متفوق» في جلسة الكويز: توسيع قيد قائم، بلا مساس بأي صف.
-- اسم القيد الأصلي مولّد من إنشاء الجدول؛ بنشيل أي قيد فحص على
-- عمود difficulty مهما كان اسمه، وبعدين نضيف القيد الموسّع باسمه.
do $$
declare
  constraint_name text;
begin
  for constraint_name in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'quiz_sessions'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%difficulty%'
  loop
    execute format('alter table public.quiz_sessions drop constraint %I', constraint_name);
  end loop;
end $$;
alter table public.quiz_sessions
  add constraint quiz_sessions_difficulty_check
  check (difficulty in ('easy', 'medium', 'hard', 'expert'));

commit;

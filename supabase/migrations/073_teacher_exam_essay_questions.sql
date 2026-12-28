-- امتحان المدرس الإلكتروني: أسئلة مقالية لكل سؤال بدرجتها،
-- يصححها المدرس بنفسه، والاختياري يتصحح آليًا.
-- إضافية وآمنة قبل نشر الكود: الكود القديم يتجاهل الأعمدة الجديدة،
-- وكل الأسئلة الحالية تبقى mcq كما هي.

alter table public.assessment_questions
  add column if not exists question_type text not null default 'mcq';

alter table public.assessment_questions
  drop constraint if exists assessment_questions_question_type_check;
alter table public.assessment_questions
  add constraint assessment_questions_question_type_check
  check (question_type in ('mcq', 'essay'));

-- المقالي ملوش خيار صح.
alter table public.assessment_questions
  alter column correct_index drop not null;

alter table public.assessment_attempts
  add column if not exists essay_answers jsonb not null default '{}'::jsonb;
alter table public.assessment_attempts
  add column if not exists essay_scores jsonb not null default '{}'::jsonb;
-- درجة الاختياري وحدها، عشان درجة المقالي تتجمع عليها من غير ما تضيع.
alter table public.assessment_attempts
  add column if not exists mcq_score numeric;

-- سؤال مكتوب في نفس قائمة المراجعة: الصيغة ونموذج الإجابة ونقاط التصحيح.
-- كل صف موجود يصبح mcq بنموذج إجابة فارغ، فلا يتغير سلوك شيء يعمل اليوم.

begin;

alter table public.student_mistakes
  add column if not exists format text not null default 'mcq'
    check (format in ('mcq', 'short_answer', 'long_answer', 'essay')),
  add column if not exists model_answer text not null default '',
  add column if not exists scoring_points jsonb not null default '[]'::jsonb;

alter table public.student_mistakes
  alter column correct_index drop not null;

commit;

-- 036: هل الصف عنده ورقة سؤال يتأكد عليها، ولا مصدره مستند إجابات؟
--
-- الرقم مش صغير: 339 صف مصدره موقع مفتاح إجابات، و137 مصدره ملف إجابة
-- (ans_math_obj.pdf)، و292 صف عمود المصدر فيه القيمة "publisher_key_backs"
-- بدل اسم مستند. تلات أعطال مختلفة، فالتلات قيم مختلفة.
--
-- العمود ده مش بيغيّر التقديم ولا الحالة: الصف اللي مصدره مش ورقة سؤال ممكن
-- يكون سؤال سليم تمامًا. اللي بيتغير إننا ممنوعين نقول عنه "اتأكد من مصدره"،
-- لأن مفيش مصدر يتأكد عليه.
alter table public.question_bank
  add column if not exists source_flag text;

alter table public.question_bank
  drop constraint if exists question_bank_source_flag_allowed;

alter table public.question_bank
  add constraint question_bank_source_flag_allowed
  check (source_flag is null or source_flag = any (array[
    'source_is_key'::text,
    'source_is_answer_file'::text,
    'source_unrecorded'::text
  ]));

comment on column public.question_bank.source_flag is
  'source_is_key: المصدر موقع مفتاح إجابات. source_is_answer_file: المصدر ملف إجابة. source_unrecorded: عمود المصدر فيه تصنيف مش اسم مستند. null: مصدره ورقة سؤال أو مش متصنف.';

-- الخيارات المقبولة (21 ديسمبر 2026)
-- صف اختياراته متطابقة نصًا: أكتر من حرف بيتحسب صح. الصف من غير مجموعة
-- بيفضل زي ما هو: حرف واحد. المجموعة بتتكتب من خط الإدخال بعد قراءة الصفحة،
-- مش بتتستنتج.

alter table question_bank add column if not exists accepted_indices jsonb;

alter table question_bank drop constraint if exists question_bank_accepted_indices_check;
alter table question_bank add constraint question_bank_accepted_indices_check check (
  accepted_indices is null or (
    jsonb_typeof(accepted_indices) = 'array'
    and jsonb_array_length(accepted_indices) >= 2
    and correct_index is not null
    and accepted_indices @> to_jsonb(correct_index)
  )
);

-- تعداد الصفوف اللي فيها اختيارين بنفس النص، بمعيارين: خام ومطبَّع.
create or replace view v_duplicate_option_rows as
select q.bank_row_id, q.subject, q.source_book, q.row_state, q.accepted_indices,
       count(*) as duplicate_groups, sum(cnt) as options_in_duplicate_groups
from question_bank q
cross join lateral (
  select lower(btrim(t)) as txt, count(*) as cnt
  from jsonb_array_elements_text(q.options) as t
  group by 1 having count(*) > 1
) d
where q.options is not null and jsonb_typeof(q.options) = 'array'
group by 1,2,3,4,5;

create or replace view v_duplicate_option_rows_strict as
select q.bank_row_id, q.subject, q.source_book, q.row_state, q.accepted_indices, d.txt, d.cnt
from question_bank q
cross join lateral (
  select regexp_replace(
           regexp_replace(lower(btrim(t)), '\s', '', 'g'),
           '[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]', '', 'g'
         ) as txt,
         count(*) as cnt
  from jsonb_array_elements_text(q.options) as t
  group by 1 having count(*) > 1
) d
where q.options is not null and jsonb_typeof(q.options) = 'array';

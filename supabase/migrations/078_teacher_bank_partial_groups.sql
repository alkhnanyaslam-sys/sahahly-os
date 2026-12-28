-- 078: جزئيات بنك المدرس مجمّعة في قاعدة البيانات (29 ديسمبر 2026).
--
-- المشكلة المقيسة حيًا بعد PR166: GET /api/teacher/bank/lessons
-- رجّع partials=[] لمدرس رياضيات رغم browse بيعدّ 22,090 سؤال
-- بعناوين نظيفة. السبب: تصنيف الرياضيات في topic وlesson_key
-- فاضي/مفتاح مصدر، والاستعلام القديم استبعد lesson_key الفاضي
-- ورتّب بالمفتاح وطلب limit(20000) — وPostgREST بيقطع أي رد
-- عند 1000 صف، فأول 1000 كانوا مفاتيح مصادر بتتنضف لاسم فاضي.
-- وحتى بعد ترقيم PR167، سقف 20000 كان بيقطع 2,090 سؤال من
-- العدّادات وجزئيات الذيل، وكل اختيار جزئية بيعيد مسح البركة.
--
-- الدالة دي بتجمّع (lesson_key, topic, count) بنفس بوابات ورقة
-- المدرس في src/lib/teacher-subject-lock.ts بالحرف: مادة واحدة،
-- نطاق صف/نظام/شعبة واحد (grade الفاضي القديم = تالتة بس)، لغة
-- المادة، كتاب serving=false بره، وفي وضع المولّد بوابة المصدر
-- الموثّق. المستدعي بيرقّم على المجموعات (ممكن تعدّي 1000
-- مجموعة بذيل topic) وينضّف الأسماء ويطوي الذيل في الكود.
-- additive بس: مفيش تعديل بيانات ولا حذف، وتنفيذها للخدمة بس.

create or replace function public.teacher_bank_partial_groups(
  p_subject text,
  p_grade int,
  p_system text,
  p_track text,
  p_language text,
  p_strict_language boolean,
  p_generator_mode boolean,
  p_teacher_user_id text,
  p_hidden text[],
  p_regular_allowed text[]
)
returns table(lesson_key text, topic text, n bigint)
language sql
stable
set search_path = public
as $$
  select q.lesson_key, q.topic, count(*) as n
  from public.question_bank q
  where q.subject = p_subject
    and (
      q.answer_status in ('official', 'derived', 'published_third_party')
      or (
        not coalesce(p_generator_mode, false)
        and q.answer_status = 'held'
        and q.source = 'teacher_entry'
        and q.updated_by = 'teacher:' || coalesce(p_teacher_user_id, '')
      )
    )
    and (q.model_answer is not null or q.parts is not null)
    and (q.needs_figure is null or q.needs_figure = false or q.figures is not null)
    and q.figure_quarantined = false
    and q.key_multi is not true
    and (q.row_state is null or q.row_state <> 'rejected')
    and (q.preferred is null or q.preferred = true)
    and (
      q.source_book is null
      or not (q.source_book = any(coalesce(p_hidden, '{}'::text[])))
    )
    and (
      case
        when coalesce(p_strict_language, false)
          then q.language = p_language
        else q.language is null or q.language = p_language
      end
    )
    -- نطاق الصف: الفاضي القديم تالتة فقط، وصف مش معروف يقفل.
    and (
      case
        when p_grade = 3 then q.grade = 3 or q.grade is null
        when p_grade in (1, 2) then q.grade = p_grade
        else false
      end
    )
    and (q.system is null or (p_system is not null and q.system = p_system))
    and (q.track is null or (p_track is not null and q.track = p_track))
    -- وضع المولّد: مصدر موثّق بس (نفس regularStudentSourceFilter).
    and (
      not coalesce(p_generator_mode, false)
      or q.source_book = any(coalesce(p_regular_allowed, '{}'::text[]))
      or q.source_book like 'وزارة التربية والتعليم%'
    )
  group by q.lesson_key, q.topic
  order by q.lesson_key nulls first, q.topic nulls first;
$$;

revoke all on function public.teacher_bank_partial_groups(
  text, int, text, text, text, boolean, boolean, text, text[], text[]
) from public, anon, authenticated;
grant execute on function public.teacher_bank_partial_groups(
  text, int, text, text, text, boolean, boolean, text, text[], text[]
) to service_role;

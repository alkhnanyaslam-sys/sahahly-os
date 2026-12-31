-- إصلاح واجب/امتحان محاضرات الفيديو المنشأة قبل فرض المدة والموعد:
-- لا حذف ولا تغيير أسئلة/درجات؛ فقط استكمال بيانات النشر الناقصة
-- للمحاضرات المنشورة، وبموعد لا يتجاوز انتهاء المحاضرة.
update public.assessments a
set
  duration_minutes = coalesce(a.duration_minutes, case when a.type = 'mock_exam' then 60 else 30 end),
  deadline = coalesce(
    a.deadline,
    least(
      coalesce(v.expires_at, now() + interval '7 days'),
      now() + interval '7 days'
    )
  ),
  expected_question_count = coalesce(
    a.expected_question_count,
    (select count(*)::integer from public.assessment_questions q where q.assessment_id = a.id)
  ),
  published_at = coalesce(a.published_at, v.published_at, now())
from public.video_lectures v
where a.id in (v.homework_assessment_id, v.exam_assessment_id)
  and v.status = 'published'
  and (v.expires_at is null or v.expires_at > now())
  and exists (select 1 from public.assessment_questions q where q.assessment_id = a.id)
  and (
    a.duration_minutes is null
    or a.deadline is null
    or a.expected_question_count is null
    or a.published_at is null
  );

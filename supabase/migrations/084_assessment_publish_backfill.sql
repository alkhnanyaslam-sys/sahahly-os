-- التقييمات القديمة التي وصلت للطالب فعلًا لأن فيها أسئلة إلكترونية
-- تُعد منشورة. المسودة بلا أسئلة تظل published_at = null ولا تظهر للطالب.
begin;

update public.assessments a
set published_at = coalesce(a.published_at, a.created_at, now())
where a.published_at is null
  and a.group_id is not null
  and exists (
    select 1
    from public.assessment_questions q
    where q.assessment_id = a.id
  );

commit;

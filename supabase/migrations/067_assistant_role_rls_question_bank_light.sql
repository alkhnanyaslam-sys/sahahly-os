-- أمن (2026-12-28): تعميم RLS حسب دور المساعد على جداول tenant،
-- بنفس نمط هجرة 066 للمدفوعات، + تحصين view question_bank_light.
-- استبدال سياسات وسحب منح فقط: بلا حذف بيانات ولا تغيير أعمدة.
--
-- الخلفية: سياسات 001 كانت FOR ALL بشرط teacher_id=current_teacher_id()
-- بس، فأي مساعد (grader/receptionist) يقدر يقرأ مباشرة عبر PostgREST
-- جداول مالوش صلاحيتها في src/lib/auth.ts ROLE_PERMISSIONS، متجاوزًا الـAPI.
-- المنح الحي authenticated على الجداول دي SELECT بس (اتأكد 2026-12-28)،
-- فالخطر قراءة، لكن السياسات الجديدة بتقيّد كل العمليات احتياطيًا.
-- التطبيق نفسه بيشتغل بعميل service_role في كل الشاشات والـAPI،
-- فمفيش شاشة بتتكسر.
--
-- خريطة الأدوار (من ROLE_PERMISSIONS):
--   students/groups/attendance/whatsapp_logs: admin + receptionist
--     (students.manage / attendance.scan) — grader ممنوع.
--   assessments/submissions/question_grades: admin + grader
--     (assessments.manage / grading.review) — receptionist ممنوع.
--   payments: اتقيّدت في 066 (admin + receptionist).
--   assistants: صاحب الحساب أو صف المساعد نفسه بس (لا قائمة الفريق كلها).
--   storage mark-schemes: قراءة/رفع/تعديل admin + grader، والحذف
--     المباشر لصاحب الحساب بس — لا حذف لأي مساعد.
--   storage graded-pdfs: admin + grader (receptionist مالوش درجات).
--
-- question_bank_light: الفحص الحي 2026-12-28 أثبت لا منح anon/authenticated
-- حاليًا (ACL: postgres + service_role بس)، لكن مفيش revoke صريح في أي
-- هجرة والـview من غير security_invoker. بنضيف الاتنين دفاعيًا؛ كل
-- مستخدمي الـview في الكود بعميل service_role فلا كسر.

begin;

-- 1) جداول الطلاب/المجموعات/الحضور/واتساب: admin + receptionist -------

drop policy if exists groups_tenant on public.groups;
create policy groups_tenant_manage on public.groups
  for all to authenticated
  using (
    teacher_id = (select public.current_teacher_id())
    and (
      teacher_id = auth.uid()
      or exists (
        select 1 from public.assistants a
        where a.teacher_id = groups.teacher_id
          and a.role in ('admin', 'receptionist')
          and (
            a.id = auth.uid()
            or lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
          )
      )
    )
  )
  with check (
    teacher_id = (select public.current_teacher_id())
    and (
      teacher_id = auth.uid()
      or exists (
        select 1 from public.assistants a
        where a.teacher_id = groups.teacher_id
          and a.role in ('admin', 'receptionist')
          and (
            a.id = auth.uid()
            or lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
          )
      )
    )
  );

drop policy if exists students_tenant on public.students;
create policy students_tenant_manage on public.students
  for all to authenticated
  using (
    teacher_id = (select public.current_teacher_id())
    and (
      teacher_id = auth.uid()
      or exists (
        select 1 from public.assistants a
        where a.teacher_id = students.teacher_id
          and a.role in ('admin', 'receptionist')
          and (
            a.id = auth.uid()
            or lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
          )
      )
    )
  )
  with check (
    teacher_id = (select public.current_teacher_id())
    and (
      teacher_id = auth.uid()
      or exists (
        select 1 from public.assistants a
        where a.teacher_id = students.teacher_id
          and a.role in ('admin', 'receptionist')
          and (
            a.id = auth.uid()
            or lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
          )
      )
    )
  );

drop policy if exists attendance_tenant on public.attendance;
create policy attendance_tenant_manage on public.attendance
  for all to authenticated
  using (
    teacher_id = (select public.current_teacher_id())
    and (
      teacher_id = auth.uid()
      or exists (
        select 1 from public.assistants a
        where a.teacher_id = attendance.teacher_id
          and a.role in ('admin', 'receptionist')
          and (
            a.id = auth.uid()
            or lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
          )
      )
    )
  )
  with check (
    teacher_id = (select public.current_teacher_id())
    and (
      teacher_id = auth.uid()
      or exists (
        select 1 from public.assistants a
        where a.teacher_id = attendance.teacher_id
          and a.role in ('admin', 'receptionist')
          and (
            a.id = auth.uid()
            or lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
          )
      )
    )
  );

drop policy if exists whatsapp_logs_tenant on public.whatsapp_logs;
create policy whatsapp_logs_tenant_manage on public.whatsapp_logs
  for all to authenticated
  using (
    teacher_id = (select public.current_teacher_id())
    and (
      teacher_id = auth.uid()
      or exists (
        select 1 from public.assistants a
        where a.teacher_id = whatsapp_logs.teacher_id
          and a.role in ('admin', 'receptionist')
          and (
            a.id = auth.uid()
            or lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
          )
      )
    )
  )
  with check (
    teacher_id = (select public.current_teacher_id())
    and (
      teacher_id = auth.uid()
      or exists (
        select 1 from public.assistants a
        where a.teacher_id = whatsapp_logs.teacher_id
          and a.role in ('admin', 'receptionist')
          and (
            a.id = auth.uid()
            or lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
          )
      )
    )
  );

-- 2) التقييمات والتسليمات والدرجات: admin + grader ---------------------

drop policy if exists assessments_tenant on public.assessments;
create policy assessments_tenant_manage on public.assessments
  for all to authenticated
  using (
    teacher_id = (select public.current_teacher_id())
    and (
      teacher_id = auth.uid()
      or exists (
        select 1 from public.assistants a
        where a.teacher_id = assessments.teacher_id
          and a.role in ('admin', 'grader')
          and (
            a.id = auth.uid()
            or lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
          )
      )
    )
  )
  with check (
    teacher_id = (select public.current_teacher_id())
    and (
      teacher_id = auth.uid()
      or exists (
        select 1 from public.assistants a
        where a.teacher_id = assessments.teacher_id
          and a.role in ('admin', 'grader')
          and (
            a.id = auth.uid()
            or lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
          )
      )
    )
  );

drop policy if exists submissions_tenant on public.submissions;
create policy submissions_tenant_manage on public.submissions
  for all to authenticated
  using (
    exists (
      select 1 from public.assessments asm
      where asm.id = submissions.assessment_id
        and asm.teacher_id = (select public.current_teacher_id())
        and (
          asm.teacher_id = auth.uid()
          or exists (
            select 1 from public.assistants a
            where a.teacher_id = asm.teacher_id
              and a.role in ('admin', 'grader')
              and (
                a.id = auth.uid()
                or lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
              )
          )
        )
    )
  )
  with check (
    exists (
      select 1 from public.assessments asm
      where asm.id = submissions.assessment_id
        and asm.teacher_id = (select public.current_teacher_id())
        and (
          asm.teacher_id = auth.uid()
          or exists (
            select 1 from public.assistants a
            where a.teacher_id = asm.teacher_id
              and a.role in ('admin', 'grader')
              and (
                a.id = auth.uid()
                or lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
              )
          )
        )
    )
  );

drop policy if exists question_grades_tenant on public.question_grades;
create policy question_grades_tenant_manage on public.question_grades
  for all to authenticated
  using (
    exists (
      select 1
      from public.submissions s
      join public.assessments asm on asm.id = s.assessment_id
      where s.id = question_grades.submission_id
        and asm.teacher_id = (select public.current_teacher_id())
        and (
          asm.teacher_id = auth.uid()
          or exists (
            select 1 from public.assistants a
            where a.teacher_id = asm.teacher_id
              and a.role in ('admin', 'grader')
              and (
                a.id = auth.uid()
                or lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
              )
          )
        )
    )
  )
  with check (
    exists (
      select 1
      from public.submissions s
      join public.assessments asm on asm.id = s.assessment_id
      where s.id = question_grades.submission_id
        and asm.teacher_id = (select public.current_teacher_id())
        and (
          asm.teacher_id = auth.uid()
          or exists (
            select 1 from public.assistants a
            where a.teacher_id = asm.teacher_id
              and a.role in ('admin', 'grader')
              and (
                a.id = auth.uid()
                or lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
              )
          )
        )
    )
  );

-- 3) المساعدون: صاحب الحساب أو صف المساعد نفسه بس -----------------------
-- (الـEXISTS في السياسات اللي فوق بيقرأ صف المساعد نفسه، فبيفضل شغال.)

drop policy if exists assistants_select on public.assistants;
create policy assistants_select on public.assistants
  for select to authenticated
  using (
    teacher_id = auth.uid()
    or id = auth.uid()
    or lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );

-- 4) storage: mark-schemes لأدوار التصحيح، والحذف لصاحب الحساب بس -------

drop policy if exists mark_schemes_select on storage.objects;
create policy mark_schemes_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'mark-schemes'
    and (storage.foldername(name))[1] = (select public.current_teacher_id())::text
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1 from public.assistants a
        where a.teacher_id::text = (storage.foldername(objects.name))[1]
          and a.role in ('admin', 'grader')
          and (
            a.id = auth.uid()
            or lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
          )
      )
    )
  );

drop policy if exists mark_schemes_insert on storage.objects;
create policy mark_schemes_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'mark-schemes'
    and (storage.foldername(name))[1] = (select public.current_teacher_id())::text
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1 from public.assistants a
        where a.teacher_id::text = (storage.foldername(objects.name))[1]
          and a.role in ('admin', 'grader')
          and (
            a.id = auth.uid()
            or lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
          )
      )
    )
  );

drop policy if exists mark_schemes_update on storage.objects;
create policy mark_schemes_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'mark-schemes'
    and (storage.foldername(name))[1] = (select public.current_teacher_id())::text
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1 from public.assistants a
        where a.teacher_id::text = (storage.foldername(objects.name))[1]
          and a.role in ('admin', 'grader')
          and (
            a.id = auth.uid()
            or lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
          )
      )
    )
  )
  with check (
    bucket_id = 'mark-schemes'
    and (storage.foldername(name))[1] = (select public.current_teacher_id())::text
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1 from public.assistants a
        where a.teacher_id::text = (storage.foldername(objects.name))[1]
          and a.role in ('admin', 'grader')
          and (
            a.id = auth.uid()
            or lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
          )
      )
    )
  );

-- لا حذف storage مباشر لأي مساعد: صاحب الحساب (مجلده هو) بس.
drop policy if exists mark_schemes_delete on storage.objects;
create policy mark_schemes_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'mark-schemes'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists graded_pdfs_select on storage.objects;
create policy graded_pdfs_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'graded-pdfs'
    and (storage.foldername(name))[1] = (select public.current_teacher_id())::text
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1 from public.assistants a
        where a.teacher_id::text = (storage.foldername(objects.name))[1]
          and a.role in ('admin', 'grader')
          and (
            a.id = auth.uid()
            or lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
          )
      )
    )
  );

-- 5) question_bank_light: revoke صريح + security_invoker دفاعيًا -------

revoke all on public.question_bank_light from public, anon, authenticated;
grant select on public.question_bank_light to service_role;
alter view public.question_bank_light set (security_invoker = true);

commit;

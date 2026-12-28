-- أمن (2026-12-28): منع سباق البرومو على مستوى القاعدة + RLS مدفوعات
-- المساعد حسب الدور. إضافي فقط: فهارس فريدة جزئية واستبدال سياسات،
-- بلا حذف بيانات ولا تغيير أعمدة.
--
-- اتأكد قبل الكتابة بقراءة خفيفة على الإنتاج (2026-12-28):
--   فواتير برومو = 0، عمولات = 0، مكررات مدفوع/معلّق/عمولة = 0،
--   فالفهارس دي لا تتعارض مع أي بيانات حالية.
--
-- 1) البرومو: الفحص في الكود (checkStudentPromoEligibility وrecordCommission
--    وحارس الاعتماد في reviewInvoice) بيمنع التكرار في المسار العادي، لكن
--    طلبين/اعتمادين متزامنين ممكن يعدّوا الفحص الاتنين قبل ما أي واحد يكتب.
--    الفهارس الجزئية دي بتخلي القاعدة هي الحكم الأخير:
--    خصم مدفوع واحد، طلب معلّق مخصوم واحد، وعمولة حية واحدة لكل طالب.
--
-- 2) المدفوعات: سياسة payments_tenant (001) كانت بتسمح لأي مساعد في الفريق
--    — بما فيه grader اللي مالوش payments.manage في src/lib/auth.ts —
--    يقرأ مدفوعات المدرس مباشرة عبر PostgREST متجاوزًا صلاحيات الـAPI
--    (المنح الحي authenticated على payments هو SELECT بس، فالخطر قراءة
--    لا كتابة). السياسة الجديدة: صاحب الحساب أو مساعد admin/receptionist
--    (الأدوار اللي عندها payments.manage) بس. نفس التقييد على ملفات
--    إثبات الدفع في storage. وصول التطبيق نفسه بعميل service_role،
--    فمفيش شاشة بتتكسر.
--
-- 3) raw_submissions_select (001): الـqual الحي بيقارن
--    storage.foldername(st.name) — اسم الطالب لا مسار الملف — لأن name
--    اتحلت لعمود students.name جوه الـEXISTS. السياسة مغلقة عمليًا
--    (fail-closed) ومكسورة وظيفيًا. بنصلحها للمسار المقصود
--    {student_id}/... مع تقييدها بأدوار التصحيح (owner/admin/grader).

begin;

-- 1) فهارس البرومو الفريدة الجزئية ------------------------------------

create unique index if not exists billing_invoices_one_paid_promo_idx
  on public.billing_invoices (subject_id)
  where audience = 'student' and status = 'paid' and promo_code is not null;

create unique index if not exists billing_invoices_one_pending_promo_idx
  on public.billing_invoices (subject_id)
  where audience = 'student' and status = 'pending' and promo_code is not null;

create unique index if not exists growth_commissions_one_live_per_student_idx
  on public.growth_commissions (student_user_id)
  where status <> 'cancelled';

-- 2) مدفوعات المساعد حسب الدور ----------------------------------------

drop policy if exists payments_tenant on public.payments;
create policy payments_tenant_manage on public.payments
  for all to authenticated
  using (
    teacher_id = (select public.current_teacher_id())
    and (
      teacher_id = auth.uid()
      or exists (
        select 1 from public.assistants a
        where a.teacher_id = payments.teacher_id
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
        where a.teacher_id = payments.teacher_id
          and a.role in ('admin', 'receptionist')
          and (
            a.id = auth.uid()
            or lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
          )
      )
    )
  );

drop policy if exists payment_proofs_select on storage.objects;
create policy payment_proofs_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'payment-proofs'
    and (storage.foldername(name))[1] = (select public.current_teacher_id())::text
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1 from public.assistants a
        where a.teacher_id::text = (storage.foldername(objects.name))[1]
          and a.role in ('admin', 'receptionist')
          and (
            a.id = auth.uid()
            or lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
          )
      )
    )
  );

-- 3) إصلاح مسار raw-submissions وتقييده بأدوار التصحيح ------------------

drop policy if exists raw_submissions_select on storage.objects;
create policy raw_submissions_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'raw-submissions'
    and exists (
      select 1
      from public.students st
      where st.id::text = (storage.foldername(objects.name))[1]
        and st.teacher_id = (select public.current_teacher_id())
        and (
          st.teacher_id = auth.uid()
          or exists (
            select 1 from public.assistants a
            where a.teacher_id = st.teacher_id
              and a.role in ('admin', 'grader')
              and (
                a.id = auth.uid()
                or lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
              )
          )
        )
    )
  );

-- 4) دوال مسابقة كانت مقصودة authenticated بس (040 revoke من public)
--    لكن منح Supabase الافتراضي أعطى anon تنفيذًا حيًا. بنسحبه من anon
--    بس؛ authenticated محتاجها لسياسات RLS. contest_leaderboard مقصودة
--    عامة (أسماء عرض ونقاط) فبتفضل زي ما هي.

revoke execute on function public.contest_is_staff(text) from anon;
revoke execute on function public.contest_my_participant_ids() from anon;
revoke execute on function public.contest_request_role() from anon;

commit;

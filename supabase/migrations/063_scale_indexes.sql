-- فحص توسع 2026-12-28: فهارس أعمدة بحث متكرر ثبت غيابها بفحص pg_indexes الحي.
-- جداول صغيرة/فارغة حاليًا فالإنشاء فوري؛ فهرس بركة البنك المركّب مؤجل لما بعد
-- انتهاء تحميل الأسئلة ويُنشأ CONCURRENTLY بقياس قبل/بعد (لا قفل كتابة على البنك).
create index if not exists notifications_audience_user_idx
  on public.notifications (audience_user_id);
create index if not exists student_lessons_weekday_active_idx
  on public.student_lessons (weekday, is_active);
create index if not exists submissions_status_submitted_idx
  on public.submissions (status, submitted_at);
create index if not exists payments_status_requested_idx
  on public.payments (status, requested_at);

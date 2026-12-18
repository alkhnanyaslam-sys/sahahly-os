-- مزامنة مخطط جدول الإشعارات مع مُرسِل التنبيهات التلقائي.
--
-- الأعمدة audience_user_id وkind وdue_at وdedupe_key وpushed_at اتضافت على قاعدة
-- البيانات وقت بناء المُرسِل من غير ملف migration، وقيود الجمهور فضلت على
-- ('all','group')، فكان المُرسِل بيحاول يكتب audience='direct' وكل إدراج بيفشل
-- بصمت (queued: 0). الملف ده بيوثّق الأعمدة ويسمح بالجمهور 'direct'.

begin;

alter table public.notifications
  add column if not exists audience_user_id uuid references auth.users(id) on delete cascade,
  add column if not exists kind text,
  add column if not exists due_at timestamptz,
  add column if not exists dedupe_key text,
  add column if not exists pushed_at timestamptz;

create unique index if not exists notifications_dedupe_key_idx
  on public.notifications (dedupe_key) where dedupe_key is not null;

alter table public.notifications drop constraint if exists notifications_audience_check;
alter table public.notifications add constraint notifications_audience_check
  check (audience in ('all', 'group', 'direct'));

alter table public.notifications drop constraint if exists notifications_group_required;
alter table public.notifications add constraint notifications_group_required check (
  (audience = 'all' and group_id is null)
  or (audience = 'group' and group_id is not null)
  or (audience = 'direct' and group_id is null)
);

commit;

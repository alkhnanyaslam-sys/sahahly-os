-- 072: قراءات إعلانات المالك (broadcasts) لكل مستلم.
--
-- إعلانات المالك كانت بتتحفظ وتتنشر بلا أي قارئ عند الطالب/المدرس؛
-- القارئ بقى في src/lib/notifications.ts (استهداف fail-closed في
-- broadcast-targeting.ts). الجدول ده بس بيتتبع «اتقرأ» لكل مستلم،
-- زي notification_reads لإشعارات المدرس، لكن بمفتاح على broadcasts
-- لأن notification_reads مربوط بـnotifications حصرًا.
--
-- additive فقط: لا حذف ولا تعديل بيانات قائمة. الكود بيتحمل غياب
-- الجدول قبل التطبيق (الإعلان يظهر غير مقروء) فالنشر قبل الهجرة
-- ما يكسرش صفحة الإشعارات، لكن شارة «جديد» مش هتتصفر غير بعدها.

begin;

create table if not exists public.broadcast_reads (
  broadcast_id uuid not null references public.broadcasts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (broadcast_id, user_id)
);

create index if not exists broadcast_reads_user_idx
  on public.broadcast_reads (user_id);

alter table public.broadcast_reads enable row level security;
revoke all on table public.broadcast_reads from anon, authenticated;
grant all on table public.broadcast_reads to service_role;

commit;

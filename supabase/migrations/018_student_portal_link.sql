-- ربط صريح بين طالب المدرس وحساب البوابة: المدرس هو من يملك الربط.
-- المطابقة بالرقم تفضل محاولة أولى تلقائية، والربط اليدوي هو الطريق الواضح لو الرقم مش مطابق.

begin;

alter table public.students
  add column if not exists portal_user_id uuid references auth.users (id) on delete set null;

create index if not exists students_portal_user_idx
  on public.students (portal_user_id);

commit;

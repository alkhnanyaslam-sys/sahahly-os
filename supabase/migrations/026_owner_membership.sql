-- 026_owner_membership.sql
-- عضوية صاحب المنصة في platform_admins كانت بتتزرع مرة واحدة في 002 لو الحساب
-- موجود وقتها. أي بيئة جديدة بيتعمل فيها حساب المالك بعد الترحيل كانت بتفضل من
-- غير الصف، ولوحة المالك بترفض الدخول بعد ما الباسورد يتحقق — وده اللي حصل فعلًا.
--
-- الترحيل ده بيضمن الصف بشكل idempotent: بيضيفه لو الحساب موجود ومفيهوش صف،
-- وبيقتصر على بريد المالك المكتوب في الكود. مفيش أي حساب تاني بياخد عضوية.

insert into public.platform_admins (user_id)
select u.id
from auth.users as u
where lower(u.email) = lower('alkhnanyaslam@gmail.com')
  and not exists (
    select 1 from public.platform_admins as a where a.user_id = u.id
  )
on conflict (user_id) do nothing;

commit;

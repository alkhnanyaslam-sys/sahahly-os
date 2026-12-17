-- طلب دفع وإثبات تحويل: المدرس يطلب مبلغًا، الطالب يحوّل له مباشرة ويرفع صورة/PDF للإثبات،
-- والمدرس يؤكد الاستلام. لا بوابة دفع ولا بيانات كارت: الحالة نفسها (paid/partial/unpaid)
-- تفضل كما هي، والطلب والإثبات حقول إضافية على نفس الصف الشهري.

begin;

alter table public.payments
  -- متى طلب المدرس المبلغ، وبأي ملاحظة (لو فيه)
  add column if not exists requested_at      timestamptz,
  add column if not exists requested_note    text,
  -- حساب الطالب في بوابة الطالب اللي المفروض يشوف الطلب (يُربط بالرقم وقت الطلب)
  add column if not exists portal_user_id    uuid references auth.users (id) on delete set null,
  -- إثبات التحويل اللي رفعه الطالب
  add column if not exists proof_path        text,
  add column if not exists proof_mime        text,
  add column if not exists proof_size        integer,
  add column if not exists proof_uploaded_at timestamptz,
  -- متى أكّد المدرس إنه استلم
  add column if not exists settled_at        timestamptz;

create index if not exists payments_teacher_request_idx
  on public.payments (teacher_id, requested_at desc nulls last);

create index if not exists payments_portal_user_idx
  on public.payments (portal_user_id, requested_at desc nulls last);

-- قراءة السيرفر فقط (service role) زي بقية جداول المدرس؛ RLS مفعّل بالفعل على الجدول.
commit;

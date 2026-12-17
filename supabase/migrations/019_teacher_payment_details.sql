-- بيانات التحويل الخاصة بكل مدرس: الرقم والمحفظة اللي الطالب يحوّل عليها.
-- بتظهر للطالب في صفحة مدفوعاته فقط، ومش جزء من أي صفحة عامة.

begin;

alter table public.teachers
  add column if not exists payment_number text,
  add column if not exists payment_wallet text;

comment on column public.teachers.payment_number is 'رقم التحويل اللي الطالب يحوّل عليه (فودافون كاش/إنستاباي). يظهر للطالب في صفحة مدفوعاته فقط.';
comment on column public.teachers.payment_wallet is 'اسم المحفظة أو الخدمة المرتبطة بالرقم.';

commit;

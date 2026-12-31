-- قرار إسلام 2026-12-31: باقة الفيديو الاحترافية 1499 لوحدها،
-- صفر مقعد مشمول، وكل طالب فيديو بـ30 جنيهًا فوق سعر الباقة.
-- video_settings هو مصدر تسعير الفيديو الواحد، وbilling_plans
-- نسخة عرض متزامنة لبطاقة الفوترة فقط.

begin;

alter table public.video_settings
  add column if not exists included_seats integer not null default 0
    check (included_seats between 0 and 100000);

comment on column public.video_settings.included_seats is
  'عدد مقاعد الفيديو المشمولة في سعر الباقة؛ قرار 2026-12-31: صفر.';
comment on column public.video_settings.extra_seat_price is
  'سعر كل طالب فيديو فوق المقاعد المشمولة؛ مع صفر مشمول يدفع كل طالب هذا السعر فوق الباقة.';

update public.video_settings
set base_price = 1499,
    list_price = 1799,
    launch_offer = true,
    included_seats = 0,
    extra_seat_price = 30,
    updated_at = now()
where id = 1;

update public.billing_plans
set price_amount = 1499,
    description = 'إضافة منفصلة لباقة الاحتراف: محاضرات فيديو لمجموعة واحدة، مرتا مشاهدة لكل طالب، واجب وامتحان إلكتروني وتحليل مشاهدة. قسم الفيديو إضافة لباقة الاحتراف بـ1,499 جنيه شهريًا بدل 1,799 جنيه في عرض الإطلاق، من غير أي مقعد مشمول؛ كل طالب فيديو بـ30 جنيه فوق سعر الباقة.',
    features = '["قسم الفيديو إضافة لباقة الاحتراف بـ1,499 جنيه شهريًا بدل 1,799 جنيه في عرض الإطلاق، من غير أي مقعد مشمول؛ كل طالب فيديو بـ30 جنيه فوق سعر الباقة.","عدد فيديوهات الشهر بالاتفاق قبل التفعيل","مرتا مشاهدة وإعادة تفعيل 20 جنيهًا"]'::jsonb,
    updated_at = now()
where audience = 'teacher'
  and code = 'video_addon';

commit;

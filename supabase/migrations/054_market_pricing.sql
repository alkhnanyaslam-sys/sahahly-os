-- تسعير السوق المتوازن (22 ديسمبر 2026) — تحديث أسعار خطط الفوترة فقط.
-- حماية المشتركين الحاليين: لا لمس billing_subscriptions ولا
-- billing_invoices إطلاقًا؛ الاشتراك المدفوع والفاتورة الصادرة (حتى
-- المعلّقة) يفضلوا بسعرهم لحد نهاية مدتهم، والسعر الجديد يسري على
-- الطلبات والتجديدات الجديدة بس. التحديث مشروط بالسعر القديم المبذور،
-- فأي سعر عدّله المالك يدويًا من لوحته ما بيتكتبش فوقه.
-- آمن لو 052/053 لسه ما اتطبقوش: لو الجدول غايب ما بيعملش حاجة.

begin;

do $$
begin
  if to_regclass('public.billing_plans') is null then
    return;
  end if;

  -- بذر أي خطة ناقصة بالأسعار الجديدة (لو الجدول موجود وفاضي جزئيًا).
  insert into public.billing_plans
    (audience, code, name, description, price_amount, duration_days,
     price_on_request, features, is_active, is_public, sort_order)
  values
    ('teacher', 'starter', 'البداية', 'للمدرس الفردي والمجموعات الصغيرة', 499, 30,
     false, '["حتى 150 طالب نشط", "تسجيل الحضور والغياب بالكود", "تصحيح حتى 300 ورقة شهريًا بالنظام"]'::jsonb, true, true, 10),
    ('teacher', 'starter', 'البداية — سنوي', 'للمدرس الفردي والمجموعات الصغيرة، سنة كاملة', 4990, 365,
     false, '["حتى 150 طالب نشط", "تصحيح حتى 300 ورقة شهريًا بالنظام", "شهرين مجانًا مقارنة بالشهري"]'::jsonb, true, true, 11),
    ('teacher', 'pro', 'الاحتراف', 'للمدرس المشهور', 1299, 30,
     false, '["حتى 600 طالب نشط", "تصحيح حتى 1,500 ورقة شهريًا بالنظام", "تحليل نقاط الضعف وتقارير شهرية", "أولوية في الدعم الفني عبر واتساب"]'::jsonb, true, true, 20),
    ('teacher', 'pro', 'الاحتراف — سنوي', 'للمدرس المشهور، سنة كاملة', 12990, 365,
     false, '["حتى 600 طالب نشط", "تصحيح حتى 1,500 ورقة شهريًا بالنظام", "شهرين مجانًا مقارنة بالشهري"]'::jsonb, true, true, 21),
    ('student', 'smart', 'المذاكرة الذكية', 'لمذاكرة منتظمة على مدار الشهر', 99, 30,
     false, '["تلخيص حتى 8 ملفات PDF شهريًا", "حتى 15 كويز شهريًا من مذكراتك", "كويزات بنك الأسئلة مفتوحة بلا حدود"]'::jsonb, true, true, 20),
    ('student', 'smart', 'المذاكرة الذكية — ترم', 'ترم كامل (180 يوم) بسعر مقدم', 449, 180,
     false, '["كل مزايا المذاكرة الذكية", "مدة ترم كامل (180 يوم)"]'::jsonb, true, true, 25),
    ('student', 'camp', 'معسكر التفوق', 'للمراجعة النهائية قبل الامتحان', 149, 30,
     false, '["تلخيص حتى 20 ملف PDF شهريًا", "حتى 40 كويز شهريًا من مذكراتك", "كويزات بنك الأسئلة مفتوحة بلا حدود", "تقارير مستوى أسبوعية"]'::jsonb, true, true, 30)
  on conflict (audience, code, duration_days) do nothing;

  -- تحديث الأسعار القديمة المبذورة فقط (350/3500/1000/10000/70/120/399).
  update public.billing_plans set price_amount = 499,  updated_at = now()
   where audience = 'teacher' and code = 'starter' and duration_days = 30  and price_amount = 350;
  update public.billing_plans set price_amount = 4990, updated_at = now()
   where audience = 'teacher' and code = 'starter' and duration_days = 365 and price_amount = 3500;
  update public.billing_plans set price_amount = 1299, updated_at = now()
   where audience = 'teacher' and code = 'pro' and duration_days = 30  and price_amount = 1000;
  update public.billing_plans set price_amount = 12990, updated_at = now()
   where audience = 'teacher' and code = 'pro' and duration_days = 365 and price_amount = 10000;
  update public.billing_plans set price_amount = 99, updated_at = now()
   where audience = 'student' and code = 'smart' and duration_days = 30 and price_amount = 70;
  update public.billing_plans set price_amount = 149, updated_at = now()
   where audience = 'student' and code = 'camp' and duration_days = 30 and price_amount = 120;

  -- باقة الترم: من فرضية مقفولة 399 إلى منتج مفعّل معروض 449.
  update public.billing_plans
     set price_amount = 449, is_active = true, is_public = true,
         description = 'ترم كامل (180 يوم) بسعر مقدم', updated_at = now()
   where audience = 'student' and code = 'smart' and duration_days = 180
     and price_amount = 399;
end $$;

commit;

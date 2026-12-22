-- ============================================================================
-- مقترح فقط — لا يُطبَّق على الإنتاج إلا بموافقة إسلام الصريحة (22 ديسمبر 2026)
-- ============================================================================
-- المصدر: تدقيق NAZEMLY OS 2026-12-22 + ملحق الحصر الحي (نفس اليوم).
-- حقائق حية مؤكدة وقت الكتابة: exam_check_log مطبق وRLS مفعّلة عليه (مش في
-- الملف ده)، source_books فيها 9 كتب كلها serving=true بينما قيم
-- question_bank.source_book نحو 50 قيمة مختلفة.
--
-- الملف فيه 3 أجزاء مستقلة، ممكن تتطبق منفصلة:
--   أ) تحصين أعمدة teachers الحساسة ضد التعديل المباشر من حساب المدرس.
--   ب) تحصين student_profiles.created_at وplan (أساس التجربة والباقة).
--   ج) إكمال source_books بقيم source_book اليتيمة + license_status.
--
-- قبل التطبيق (إلزامي):
--   1. نسخة احتياطية / نقطة استرجاع من Supabase.
--   2. تشغيل استعلامات التحقق في آخر الملف وتسجيل النتائج قبل.
--   3. التأكد إن مفيش مسار شرعي بيعدّل الأعمدة الحساسة بعميل مستخدم
--      (authenticated) — الفحص في المستودع 22 ديسمبر: كل التعديلات الشرعية
--      عبر createAdminClient (service_role) أو دوال security definer
--      (sync_teacher_subscription_status وRPCs المالك)، ودول بيعدّوا الحارس.
--   4. تطبيق على بيئة تجريبية أو في وقت هادي، ثم إعادة استعلامات التحقق.
--
-- المخاطر العامة: trigger بيمنع تعديل كان بيعدي قبل كده هيظهر كخطأ 42501
-- لأي مسار غير متوقع بيكتب بعميل مستخدم. ده مقصود (fail-closed) لكنه ممكن
-- يكشف مسارات مش موثقة — عشان كده التحقق قبل/بعد مش اختياري.
-- ============================================================================

begin;

-- ============================================================================
-- أ) teachers: منع المدرس من تعديل حالة اشتراكه/إيقافه/تجربته/باقته بنفسه
-- ============================================================================
-- المشكلة: سياسة teachers_update_own (001_init.sql) بتسمح للمدرس بتحديث صفه
-- كله عبر PostgREST مباشرة، بما فيه is_suspended وsubscription_status و
-- trial_ends_at وplan — يعني يقدر يفك إيقافه أو يمد تجربته بنفسه.
--
-- الحل: trigger قبل التحديث. التمييز بـcurrent_user:
--   - authenticated/anon (PostgREST بمفتاح مستخدم): ممنوع لمس الأعمدة الحساسة.
--   - service_role (createAdminClient في السيرفر): مسموح.
--   - postgres (SQL Editor ودوال security definer زي مزامنة الاشتراك وRPCs
--     المالك): مسموح — الدالة بتشتغل بصلاحية مالكها فـcurrent_user بيبقى
--     postgres جواها حتى لو المنادي مستخدم.
-- الأعمدة العادية (name/subject/phone/payment_number/payment_wallet) بتفضل
-- قابلة للتعديل من صاحب الصف زي ما هي.

create or replace function public.guard_teacher_sensitive_columns()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if new.id is distinct from old.id
       or new.subscription_status is distinct from old.subscription_status
       or new.is_suspended is distinct from old.is_suspended
       or new.trial_ends_at is distinct from old.trial_ends_at
       or new.plan is distinct from old.plan
       or new.created_at is distinct from old.created_at then
      raise exception 'teacher sensitive columns are managed by the platform'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists teachers_guard_sensitive on public.teachers;
create trigger teachers_guard_sensitive
  before update on public.teachers
  for each row execute function public.guard_teacher_sensitive_columns();

-- ملحوظة: مفيش سياسة insert لـauthenticated على teachers في الـmigrations،
-- فالإدخال المباشر مقفول أصلًا بـRLS. اتأكد حيًا قبل التطبيق (استعلام 1 تحت)؛
-- لو ظهرت سياسة insert، لازم حارس insert مماثل يفرض قيم البداية.

-- ============================================================================
-- ب) student_profiles: منع الطالب من تصفير تجربته أو ترقية باقته بنفسه
-- ============================================================================
-- المشكلة: سياسة student_profiles_own_update (006_student_platform.sql)
-- بتسمح للطالب بتحديث صفه كله، وcreated_at هو أساس حساب التجربة المجانية
-- (trialState) وplan هي الباقة — تعديل أيٍّ منهما عبر PostgREST بيفتح
-- التجربة أو الباقة بلا دفع.
-- track_id/grade_id مش محميين هنا عمدًا: اختيار المسار فعل شرعي للطالب
-- (بيتم حاليًا عبر السيرفر)، وحمايته قرار منتج منفصل.

create or replace function public.guard_student_profile_sensitive_columns()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if new.user_id is distinct from old.user_id
       or new.created_at is distinct from old.created_at
       or new.plan is distinct from old.plan then
      raise exception 'student profile sensitive columns are managed by the platform'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists student_profiles_guard_sensitive on public.student_profiles;
create trigger student_profiles_guard_sensitive
  before update on public.student_profiles
  for each row execute function public.guard_student_profile_sensitive_columns();

-- ============================================================================
-- ج) source_books: إكمال الكتب اليتيمة + حالة ترخيص صريحة
-- ============================================================================
-- المشكلة الحية: source_books فيها 9 كتب، وquestion_bank.source_book فيه نحو
-- 50 قيمة. أي قيمة مش مسجلة بتفلت من بوابة serving تمامًا: لا ينفع تتقفل
-- ولا تتعدّ صح. وlicense_status مش موجود أصلًا، فقرار «الكتاب ده مرخّص؟»
-- مش متسجل في أي مكان.
--
-- قرار السلوك عند الإكمال (مهم): الصفوف اليتيمة بتتخدم حاليًا فعلًا لأنها
-- مش في قائمة المقفول. إدخالها بـserving=false هيخفي فورًا صفوف نحو 41
-- مصدرًا من الطالب والمدرس — تغيير سلوك ضخم لازم يكون قرار مالك صريح، مش
-- أثر جانبي لـmigration. فالافتراضي هنا serving=true (حفاظ على السلوك
-- الحالي) مع license_status='unknown'، وبعد مراجعة المالك لكل كتاب يتقلب
-- serving أو يتوثق الترخيص. البديل المتشدد موجود معلّقًا في آخر الجزء ده.

alter table public.source_books
  add column if not exists license_status text not null default 'unknown'
    check (license_status in ('unknown', 'ministry_official', 'licensed', 'internal', 'unlicensed')),
  add column if not exists license_note text,
  add column if not exists updated_at timestamptz not null default now();

comment on column public.source_books.license_status is
  'حالة حق خدمة الكتاب: unknown لسه ما اتراجعتش، ministry_official مصدر وزاري رسمي، licensed ترخيص موثق، internal محتوى داخلي، unlicensed معروف إنه بلا حق خدمة.';
comment on column public.source_books.license_note is
  'مرجع الترخيص أو قرار المالك (رقم/تاريخ/رابط داخلي) — مش نص قانوني كامل.';

-- تصنيف الموجود: الوزاري الرسمي بس هو اللي يتوثق تلقائيًا؛ التجاري يفضل
-- unknown لحد ما المالك يوثق ترخيصه أو يقفله.
update public.source_books
   set license_status = 'ministry_official', updated_at = now()
 where kind = 'ministry' and license_status = 'unknown';

update public.source_books
   set license_status = 'internal', updated_at = now()
 where kind = 'internal' and license_status = 'unknown';

-- إدخال اليتائم: كل قيمة source_book غير مسجلة، بتصنيف مبدئي من الاسم.
-- kind: اللي بيبدأ بـ«وزارة» وزاري، وغيره تجاري (الافتراضي المتحفظ حقوقيًا).
insert into public.source_books (name, kind, serving, license_status, note)
select distinct
       qb.source_book,
       case when qb.source_book like 'وزارة%' then 'ministry' else 'commercial' end,
       true,
       case when qb.source_book like 'وزارة%' then 'ministry_official' else 'unknown' end,
       'أُكمل تلقائيًا 2026-12-22 من قيم question_bank.source_book اليتيمة — يحتاج مراجعة ترخيص.'
  from public.question_bank qb
  left join public.source_books sb on sb.name = qb.source_book
 where qb.source_book is not null
   and btrim(qb.source_book) <> ''
   and sb.name is null
on conflict (name) do nothing;

-- الجدول ده بوابة حقوق، والقراءة الشرعية الوحيدة في الكود عبر admin client
-- (src/lib/source-books.ts). مفيش أي سياسة RLS له في المستودع (انحراف مخطط)
-- — نقفل الوصول المباشر من المتصفح صراحة. اتأكد قبل التطبيق إن مفيش شاشة
-- مالك بتقراه بعميل مستخدم (الفحص في المستودع: لا يوجد).
alter table public.source_books enable row level security;
revoke all on table public.source_books from anon, authenticated;
grant all on table public.source_books to service_role;

-- مفيش FK من question_bank.source_book لـsource_books عمدًا في الخطوة دي:
-- الـloaders بيكتبوا قيم جديدة قبل تسجيل الكتاب، وFK فوري هيكسر التحميل.
-- بعد ما كل القيم تتسجل والـloader يبقى بيسجل الكتاب الأول، FK يبقى خطوة
-- تالية آمنة. لحد وقتها، استعلام اليتائم (3 تحت) هو الحارس الدوري.

-- البديل المتشدد (قرار مالك، مش افتراضي): إغلاق كل تجاري غير موثق الترخيص.
-- ده هيخفي صفوفه من الطالب والمدرس فورًا — شغّله بس بعد ما تشوف عدّ الصفوف
-- لكل كتاب (استعلام 4) وتوافق على الأثر:
--
-- update public.source_books
--    set serving = false, updated_at = now()
--  where kind = 'commercial' and license_status = 'unknown';

commit;

-- ============================================================================
-- استعلامات تحقق (SELECT فقط — شغّلها قبل التطبيق وبعده وسجّل النتائج)
-- ============================================================================
-- 1) سياسات الجداول الثلاثة الحية (دور على أي insert/update غير متوقع):
--    select tablename, policyname, cmd, roles, qual, with_check
--      from pg_policies
--     where schemaname = 'public'
--       and tablename in ('teachers', 'student_profiles', 'source_books')
--     order by tablename, policyname;
--
-- 2) الـtriggers الجديدة موجودة:
--    select tgname, tgrelid::regclass
--      from pg_trigger
--     where tgname in ('teachers_guard_sensitive', 'student_profiles_guard_sensitive')
--       and not tgisinternal;
--
-- 3) يتائم متبقية بعد الإكمال (المفروض صفر):
--    select qb.source_book, count(*) as rows
--      from public.question_bank qb
--      left join public.source_books sb on sb.name = qb.source_book
--     where qb.source_book is not null and sb.name is null
--     group by qb.source_book order by rows desc;
--
-- 4) كل كتاب: حالته وعدد صفوفه (أساس قرار قلب serving):
--    select sb.name, sb.kind, sb.serving, sb.license_status, count(qb.id) as rows
--      from public.source_books sb
--      left join public.question_bank qb on qb.source_book = sb.name
--     group by sb.name, sb.kind, sb.serving, sb.license_status
--     order by rows desc;
--
-- 5) اختبار الحارس يدويًا بحساب مدرس تجريبي (من PostgREST أو SQL بـset role):
--    set role authenticated;
--    -- set request.jwt.claims ... حسب بيئة الاختبار
--    update public.teachers set is_suspended = false where id = '<teacher-uuid>';
--    -- المتوقع: ERROR 42501. ونفس الاختبار لـstudent_profiles.created_at.
--    reset role;
--
-- التراجع (rollback) لو لزم:
--    drop trigger if exists teachers_guard_sensitive on public.teachers;
--    drop trigger if exists student_profiles_guard_sensitive on public.student_profiles;
--    -- أعمدة license_* وصفوف source_books المُكملة بيانات وصفية آمنة تفضل؛
--    -- حذفها قرار منفصل مش جزء من التراجع العاجل.

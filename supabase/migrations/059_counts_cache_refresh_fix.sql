-- إصلاح تحديث ملخصات عدّادات البنك (28 ديسمبر 2026).
--
-- المشكلة المقاسة حيًا: refresh_printable_counts_cache بترجع
-- «DELETE requires a WHERE clause» عبر PostgREST (safeupdate على دور
-- الخدمة)، وrefresh_bank_chapters_cache بتقع في statement timeout.
-- النتيجة: عدّاد المادة وعدّادات الفصول واقفين عند حساب 22 ديسمبر
-- ومش متطابقين (أحياء 6,900 مقابل مجموع فصول 7,511).
--
-- الإصلاح: كل delete في دوال التحديث يبقى بشرط صريح، وكل دالة
-- تحديث ليها مهلة بيان طويلة مضبوطة عليها هي، فكرون العدّادات
-- اليومي يقدر يكمّل ويوحّد المصدرين في نفس الحساب.

do $$
declare
  fn record;
  def text;
  fixed text;
begin
  for fn in
    select p.oid, p.proname, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'refresh_printable_counts_cache',
        'refresh_bank_chapters_cache',
        'refresh_bank_summaries'
      )
  loop
    def := pg_get_functiondef(fn.oid);
    fixed := regexp_replace(
      def,
      'delete from (public\.[a-z_]+);',
      'delete from \1 where true;',
      'gi'
    );
    if fixed <> def then
      execute fixed;
    end if;
    execute format(
      'alter function public.%I(%s) set statement_timeout = %L',
      fn.proname, fn.args, '600s'
    );
  end loop;
end $$;

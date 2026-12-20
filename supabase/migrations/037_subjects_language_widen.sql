-- 037: لغة المادة لازم تسع لغات المنهج، مش أربعة.
--
-- subjects_language_check (من migration 006) بتسمح بـ ar/en/fr/de بس، وفي مواد
-- لغتها zh/it/es ومستحيل تتصلح من غير القيد ده. النتيجة كانت إن 85 صف جاهز
-- للطبع (الصينية 29، الإيطالية 29، الإسبانية 27) مش قادر يوصل لطالب أبدًا،
-- لأن مسار الكويز بيفلتر صفوف المادة على لغتها.
--
-- القيد القديم كان بيعبّر عن اللغات اللي المنصة كانت بتدعمها وقتها، مش عن
-- اللغات اللي المنهج فيها. بنوسّعه، ومش بنشيله: القيد نفسه مفيد، عشان يمنع
-- قيمة غلط تدخل العمود.
alter table public.subjects
  drop constraint if exists subjects_language_check;

alter table public.subjects
  add constraint subjects_language_check
  check (language = any (array[
    'ar'::text, 'en'::text, 'fr'::text, 'de'::text,
    'it'::text, 'es'::text, 'zh'::text, 'ja'::text
  ]));

comment on constraint subjects_language_check on public.subjects is
  'لغة صفوف المادة، مش لغة اسمها. اتوسّع في 037 عشان الصينية/الإيطالية/الإسبانية/اليابانية.';

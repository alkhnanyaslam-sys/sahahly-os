-- 062: بُعد الصف/النظام/الشعبة لبنك الأسئلة (28 ديسمبر 2026) — additive.
--
-- المشكلة: question_bank بلا عمود صف، وبركة الاختبار وعدّادات المواد
-- وفصول البنك كلها بمفتاح اسم المادة فقط. تحميل أسئلة أولى/تانية
-- ثانوي كان هيخلطها في بركة تالتة لنفس المواد.
--
-- القرار: الصفوف الحالية كلها تالتة تاريخيًا، فبتفضل grade=null
-- وبتُعامل كتالتة فقط في الكود (src/lib/question-grade-core.ts) —
-- لا backfill جماعي على ~144 ألف صف، والفهرس (subject, grade)
-- بيشتغل على null عادي. أي تحميل جديد لأولى/تانية لازم يختم:
--   grade  = 1 أو 2 (رقم الصف الثانوي؛ 3 لتالتة الجديدة)
--   system = 'general' أو 'baccalaureate'، وnull = مشترك
--   track  = اسم الشعبة كما في education_tracks، وnull = مشترك
-- صف أولى/تانية بلا ختم grade هيظهر لتالتة بس (فشل آمن ضد الخلط).
--
-- الكاشات (printable_counts_cache / bank_chapters_cache /
-- bank_subjects_cache / ministry_counts_cache) بتتوسع بنفس الأبعاد
-- ودوال refresh_* بتحسب بيها، مع بقاء التوافق: صفوف الكاش القديمة
-- grade=null = تالتة، والكود القديم بيقرا نفس الأعمدة اللي يعرفها.
-- بوابة المصدر وBOOKS_GATE=owner زي ما هما بالحرف.

alter table public.question_bank
  add column if not exists grade int,
  add column if not exists system text,
  add column if not exists track text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'question_bank_grade_range_check'
      and conrelid = 'public.question_bank'::regclass
  ) then
    alter table public.question_bank
      add constraint question_bank_grade_range_check
      check (grade is null or grade between 1 and 12);
  end if;
end $$;

comment on column public.question_bank.grade is
  'رقم الصف الثانوي 1/2/3 (هجرة 062). null القديم = تالتة فقط.';
comment on column public.question_bank.system is
  'general أو baccalaureate (هجرة 062). null = مشترك بين النظامين.';
comment on column public.question_bank.track is
  'اسم الشعبة كما في education_tracks (هجرة 062). null = مشترك.';

create index if not exists question_bank_subject_grade_idx
  on public.question_bank (subject, grade);

-- الـview الخفيفة بتضم الأبعاد الجديدة في آخرها (توافق create or replace).
create or replace view public.question_bank_light as
select
  id, subject, topic, language, format, question, options, options_latex,
  (figures -> 0) as first_figure,
  has_figure, needs_figure, answer_status,
  (model_answer is not null and btrim(model_answer) <> '') as has_model_answer,
  case when jsonb_typeof(parts) = 'array' then jsonb_array_length(parts) else 0 end as parts_count,
  case when jsonb_typeof(parts) = 'array' then exists (
    select 1 from jsonb_array_elements(parts) as part
    where coalesce(btrim(part ->> 'answer'), '') = ''
  ) else false end as parts_missing_answer,
  answer_confirmed, row_state, correct_index, preferred, passage_id,
  source_book, figure_quarantined, key_multi,
  grade, system, track
from public.question_bank;

grant select on public.question_bank_light to service_role;

-- توسيع جداول الكاش بنفس الأبعاد.
alter table public.printable_counts_cache
  add column if not exists grade int,
  add column if not exists system text,
  add column if not exists track text;
alter table public.bank_chapters_cache
  add column if not exists grade int,
  add column if not exists system text,
  add column if not exists track text;
alter table public.bank_subjects_cache
  add column if not exists grade int,
  add column if not exists system text,
  add column if not exists track text;
alter table public.ministry_counts_cache
  add column if not exists grade int,
  add column if not exists system text,
  add column if not exists track text;

create index if not exists printable_counts_cache_gate_grade_idx
  on public.printable_counts_cache (gate_open, grade, subject);
create index if not exists bank_chapters_cache_gate_grade_subject_idx
  on public.bank_chapters_cache (gate_open, grade, subject);

-- عدّادات المواد ببُعد الصف: نفس حكم printable_counts بتاع 048 بالحرف،
-- والتجميع بقى (مادة، لغة، صف، نظام، شعبة). نوع الرجوع اتغيّر فالدالة
-- بتتسقط وتتعمل من جديد؛ refresh_printable_counts_cache تحت بيتحدث معاها.
drop function if exists public.printable_counts(text[], text[], boolean);

create function public.printable_counts(
  p_hidden text[],
  p_regular_allowed text[],
  p_gate_open boolean
)
returns table(subject text, language text, grade int, system text, track text, printable bigint, waiting bigint, waiting_symbols bigint)
language sql
stable
as $$
  with base as (
    select *
    from public.question_bank_light q
    where q.answer_status in ('official','derived','published_third_party')
      and (q.needs_figure is null or q.needs_figure = false or q.first_figure is not null)
      and (q.has_model_answer or q.parts_count > 0)
      and q.figure_quarantined = false
      and q.key_multi is not true
      and (q.preferred is null or q.preferred = true)
      and (q.source_book is null or not (q.source_book = any(coalesce(p_hidden, '{}'))))
      and (
        p_gate_open
        or q.source_book = any(coalesce(p_regular_allowed, '{}'))
        or q.source_book like 'وزارة التربية والتعليم%'
      )
      and q.subject is not null
  ),
  judged as (
    select
      b.subject,
      b.language,
      b.grade,
      b.system,
      b.track,
      case
        when not (
          jsonb_typeof(b.options) = 'array'
          and jsonb_array_length(b.options) >= 2
          and b.correct_index is not null
          and b.parts_count = 0
        ) then 'waiting'
        when b.passage_id is not null
          and not exists (select 1 from public.passages p where p.id = b.passage_id and coalesce(btrim(p.text), '') <> '')
          then 'waiting'
        when b.needs_figure = true and b.first_figure is null then 'waiting'
        when b.first_figure is null and (
          b.question like any (array[
            '%الشكل المقابل%','%في الشكل%','%كما بالشكل%','%كما في الشكل%','%بالشكل%',
            '%الشكل التالي%','%الشكل المجاور%','%الشكل البياني%','%الرسم البياني%','%بالرسم%',
            '%الرسم المقابل%','%الشكل الموضح%','%الشكل المرفق%','%الشكل الذي أمامك%',
            '%ادرس الخريطة%','%ادرس الجدول%','%الجدول المقابل%','%الجدول التالي%',
            '%figure ci-contre%','%figure ci-dessous%','%figure suivante%','%la figure%',
            '%le schéma%','%schéma ci%','%sur le schéma%','%d''après la figure%',
            '%abbildung%','%schaubild%','%siehe bild%',
            '%in figura%','%figura seguente%','%la figura%',
            '%en la figura%','%figura adjunta%','%siguiente figura%',
            '%na figura%','%figura a seguir%',
            '%如下图%','%图中%','%下图%','%如图%',
            '%الشكلين%','%الأشكال%','%الشكلان%',
            '%figure (%','%fig.%','%fig (%','%the graph%','%graph below%','%graph above%',
            '%diagram below%','%diagram above%','%shown below%','%shown above%','%figure below%',
            '%figure above%'
          ])
          or b.question ~* 'الشكل\s*\(?\s*[0-9١-٩]|fig(ure)?\s*\(?\s*[0-9]'
        ) then 'waiting'
        when b.has_figure = true and b.first_figure is null then 'waiting'
        when b.passage_id is null
          and lower(b.question) like any (array[
            '%من القطعة%','%القطعة السابقة%','%القطعة التالية%','%القطعة أعلاه%','%القطعة أدناه%',
            '%من النص%','%النص السابق%','%النص التالي%','%حسب القطعة%','%وفقًا للقطعة%',
            '%استخرج من القطعة%','%من خلال القطعة%','%من خلال النص%',
            '%according to the passage%','%from the passage%','%the passage above%','%the text above%',
            '%according to the text%','%from the text%'
          ])
          and not (b.question like '%القطعة العضلية%' or b.question like '%القطعة العظمية%' or b.question like '%قطع عضلية%')
          then 'waiting'
        when b.answer_confirmed = false then 'waiting'
        when b.row_state is not null and b.row_state <> 'ready' then 'waiting'
        when b.question is null or btrim(b.question) = '' then 'waiting'
        when b.parts_count = 0 and not b.has_model_answer then 'waiting'
        when b.parts_count > 0 and b.parts_missing_answer then 'waiting'
        when b.parts_count > 0 and b.has_model_answer then 'waiting'
        when b.format = 'mcq' and (
          jsonb_typeof(b.options) <> 'array' or jsonb_array_length(b.options) < 4
        ) then 'waiting'
        when b.format = 'mcq' and exists (
          select 1
          from jsonb_array_elements_text(b.options) with ordinality as opt(txt, idx)
          left join lateral (
            select case when jsonb_typeof(b.options_latex) = 'array'
              then b.options_latex ->> ((opt.idx - 1)::int) end as latex
          ) lat on true
          where opt.txt ~ '[\^×÷√]|[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]|10\s*-'
            and coalesce(btrim(lat.latex), '') = ''
        ) then 'waiting_symbols'
        when b.format = 'mcq' and exists (
          select 1
          from jsonb_array_elements_text(b.options) with ordinality as opt(txt, idx)
          join lateral (
            select case when jsonb_typeof(b.options_latex) = 'array'
              then b.options_latex ->> ((opt.idx - 1)::int) end as latex
          ) lat on coalesce(btrim(lat.latex), '') <> ''
          where exists (
            select 1 from regexp_matches(opt.txt, '[؀-ۿ]+', 'g') as m(word)
            where position(m.word[1] in lat.latex) = 0
          )
        ) then 'waiting_symbols'
        else 'printable'
      end as verdict
    from base b
  )
  select
    subject,
    language,
    grade,
    system,
    track,
    count(*) filter (where verdict = 'printable') as printable,
    count(*) filter (where verdict <> 'printable') as waiting,
    count(*) filter (where verdict = 'waiting_symbols') as waiting_symbols
  from judged
  group by subject, language, grade, system, track;
$$;
grant execute on function public.printable_counts(text[], text[], boolean) to service_role;

create or replace function public.refresh_printable_counts_cache()
returns integer
language plpgsql
as $fn$
declare
  v_hidden text[];
  v_allowed text[];
  v_rows integer;
begin
  select coalesce(array_agg(name), '{}') into v_hidden
  from public.source_books where serving = false and coalesce(btrim(name), '') <> '';

  select coalesce(array_agg(name), '{}') into v_allowed
  from public.source_books
  where coalesce(btrim(name), '') <> ''
    and serving is distinct from false
    and lower(coalesce(license_status, '')) <> 'unlicensed'
    and (
      btrim(name) like 'وزارة التربية والتعليم%'
      or (
        serving = true
        and (
          lower(coalesce(kind, '')) in ('internal', 'ministry', 'official')
          or lower(coalesce(license_status, '')) in
            ('licensed', 'ministry_official', 'internal', 'open_licensed', 'public_domain')
          or btrim(name) = 'داخلي'
        )
      )
    );

  delete from public.printable_counts_cache where true;
  insert into public.printable_counts_cache
    (gate_open, subject, language, grade, system, track, printable, waiting, waiting_symbols, computed_at)
  select false, subject, language, grade, system, track, printable, waiting, waiting_symbols, now()
  from public.printable_counts(v_hidden, v_allowed, false);
  insert into public.printable_counts_cache
    (gate_open, subject, language, grade, system, track, printable, waiting, waiting_symbols, computed_at)
  select true, subject, language, grade, system, track, printable, waiting, waiting_symbols, now()
  from public.printable_counts(v_hidden, v_allowed, true);
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$fn$;
grant execute on function public.refresh_printable_counts_cache() to service_role;

create or replace function public.refresh_bank_summaries()
returns integer
language plpgsql
as $fn$
declare v_rows integer;
begin
  delete from public.bank_subjects_cache where true;
  insert into public.bank_subjects_cache (subject, grade, system, track, count, computed_at)
  select subject, grade, system, track, count(*), now()
  from public.question_bank
  where (correct_index is not null or derived_agrees is true)
    and answer_status in ('official','derived','published_third_party')
    and (needs_figure is null or needs_figure = false or figures is not null)
    and figure_quarantined = false
    and (row_state is null or row_state = 'ready')
    and format = 'mcq'
    and subject is not null
  group by subject, grade, system, track;

  delete from public.ministry_counts_cache where true;
  insert into public.ministry_counts_cache (subject, grade, system, track, count, computed_at)
  select subject, grade, system, track, count(*), now()
  from public.question_bank
  where answer_status in ('official','derived','published_third_party')
    and (needs_figure is null or needs_figure = false or figures is not null)
    and figure_quarantined = false
    and source_book like 'وزارة التربية والتعليم%'
    and not (needs_figure = true and (figures is null or jsonb_array_length(figures) = 0))
    and subject is not null
  group by subject, grade, system, track;
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$fn$;
grant execute on function public.refresh_bank_summaries() to service_role;

-- فصول البنك ببُعد الصف: نفس حكم bank_chapters بتاع 048 بالحرف.
drop function if exists public.bank_chapters(text[], text[], boolean);

create function public.bank_chapters(
  p_hidden text[],
  p_regular_allowed text[],
  p_gate_open boolean
)
returns table(subject text, topic text, grade int, system text, track text, count bigint)
language sql
stable
as $$
  with base as (
    select *
    from public.question_bank_light q
    where q.answer_status in ('official','derived','published_third_party')
      and (q.needs_figure is null or q.needs_figure = false or q.first_figure is not null)
      and (q.has_model_answer or q.parts_count > 0)
      and q.figure_quarantined = false
      and q.key_multi is not true
      and (q.preferred is null or q.preferred = true)
      and (q.source_book is null or not (q.source_book = any(coalesce(p_hidden, '{}'))))
      and (
        p_gate_open
        or q.source_book = any(coalesce(p_regular_allowed, '{}'))
        or q.source_book like 'وزارة التربية والتعليم%'
      )
      and q.subject is not null
  ),
  judged as (
    select
      b.subject,
      b.topic,
      b.language,
      b.grade,
      b.system,
      b.track,
      case
        when not (
          jsonb_typeof(b.options) = 'array'
          and jsonb_array_length(b.options) >= 2
          and b.correct_index is not null
          and b.parts_count = 0
        ) then 'waiting'
        when b.passage_id is not null
          and not exists (select 1 from public.passages p where p.id = b.passage_id and coalesce(btrim(p.text), '') <> '')
          then 'waiting'
        when b.needs_figure = true and b.first_figure is null then 'waiting'
        when b.first_figure is null and (
          b.question like any (array[
            '%الشكل المقابل%','%في الشكل%','%كما بالشكل%','%كما في الشكل%','%بالشكل%',
            '%الشكل التالي%','%الشكل المجاور%','%الشكل البياني%','%الرسم البياني%','%بالرسم%',
            '%الرسم المقابل%','%الشكل الموضح%','%الشكل المرفق%','%الشكل الذي أمامك%',
            '%ادرس الخريطة%','%ادرس الجدول%','%الجدول المقابل%','%الجدول التالي%',
            '%figure ci-contre%','%figure ci-dessous%','%figure suivante%','%la figure%',
            '%le schéma%','%schéma ci%','%sur le schéma%','%d''après la figure%',
            '%abbildung%','%schaubild%','%siehe bild%',
            '%in figura%','%figura seguente%','%la figura%',
            '%en la figura%','%figura adjunta%','%siguiente figura%',
            '%na figura%','%figura a seguir%',
            '%如下图%','%图中%','%下图%','%如图%',
            '%الشكلين%','%الأشكال%','%الشكلان%',
            '%figure (%','%fig.%','%fig (%','%the graph%','%graph below%','%graph above%',
            '%diagram below%','%diagram above%','%shown below%','%shown above%','%figure below%',
            '%figure above%'
          ])
          or b.question ~* 'الشكل\s*\(?\s*[0-9١-٩]|fig(ure)?\s*\(?\s*[0-9]'
        ) then 'waiting'
        when b.has_figure = true and b.first_figure is null then 'waiting'
        when b.passage_id is null
          and lower(b.question) like any (array[
            '%من القطعة%','%القطعة السابقة%','%القطعة التالية%','%القطعة أعلاه%','%القطعة أدناه%',
            '%من النص%','%النص السابق%','%النص التالي%','%حسب القطعة%','%وفقًا للقطعة%',
            '%استخرج من القطعة%','%من خلال القطعة%','%من خلال النص%',
            '%according to the passage%','%from the passage%','%the passage above%','%the text above%',
            '%according to the text%','%from the text%'
          ])
          and not (b.question like '%القطعة العضلية%' or b.question like '%القطعة العظمية%' or b.question like '%قطع عضلية%')
          then 'waiting'
        when b.answer_confirmed = false then 'waiting'
        when b.row_state is not null and b.row_state <> 'ready' then 'waiting'
        when b.question is null or btrim(b.question) = '' then 'waiting'
        when b.parts_count = 0 and not b.has_model_answer then 'waiting'
        when b.parts_count > 0 and b.parts_missing_answer then 'waiting'
        when b.parts_count > 0 and b.has_model_answer then 'waiting'
        when b.format = 'mcq' and (
          jsonb_typeof(b.options) <> 'array' or jsonb_array_length(b.options) < 4
        ) then 'waiting'
        when b.format = 'mcq' and exists (
          select 1
          from jsonb_array_elements_text(b.options) with ordinality as opt(txt, idx)
          left join lateral (
            select case when jsonb_typeof(b.options_latex) = 'array'
              then b.options_latex ->> ((opt.idx - 1)::int) end as latex
          ) lat on true
          where opt.txt ~ '[\^×÷√]|[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]|10\s*-'
            and coalesce(btrim(lat.latex), '') = ''
        ) then 'waiting_symbols'
        when b.format = 'mcq' and exists (
          select 1
          from jsonb_array_elements_text(b.options) with ordinality as opt(txt, idx)
          join lateral (
            select case when jsonb_typeof(b.options_latex) = 'array'
              then b.options_latex ->> ((opt.idx - 1)::int) end as latex
          ) lat on coalesce(btrim(lat.latex), '') <> ''
          where exists (
            select 1 from regexp_matches(opt.txt, '[؀-ۿ]+', 'g') as m(word)
            where position(m.word[1] in lat.latex) = 0
          )
        ) then 'waiting_symbols'
        else 'printable'
      end as verdict
    from base b
  )
  select subject, topic, grade, system, track, count(*) as count
  from judged
  where verdict = 'printable'
    and (
      language is null
      or language = case
        when subject like '%الإنجليزية%' then 'en'
        when subject like '%الفرنسية%' then 'fr'
        when subject like '%الألمانية%' then 'de'
        when subject like '%الإيطالية%' then 'it'
        when subject like '%الإسبانية%' then 'es'
        when subject like '%الصينية%' then 'zh'
        when subject like '%اليابانية%' then 'ja'
        else 'ar'
      end
    )
  group by subject, topic, grade, system, track;
$$;
grant execute on function public.bank_chapters(text[], text[], boolean) to service_role;

create or replace function public.refresh_bank_chapters_cache()
returns integer
language plpgsql
as $fn$
declare
  v_hidden text[];
  v_allowed text[];
  v_rows integer;
begin
  select coalesce(array_agg(name), '{}') into v_hidden
  from public.source_books where serving = false and coalesce(btrim(name), '') <> '';

  select coalesce(array_agg(name), '{}') into v_allowed
  from public.source_books
  where coalesce(btrim(name), '') <> ''
    and serving is distinct from false
    and lower(coalesce(license_status, '')) <> 'unlicensed'
    and (
      btrim(name) like 'وزارة التربية والتعليم%'
      or (
        serving = true
        and (
          lower(coalesce(kind, '')) in ('internal', 'ministry', 'official')
          or lower(coalesce(license_status, '')) in
            ('licensed', 'ministry_official', 'internal', 'open_licensed', 'public_domain')
          or btrim(name) = 'داخلي'
        )
      )
    );

  delete from public.bank_chapters_cache where true;
  insert into public.bank_chapters_cache (gate_open, subject, topic, grade, system, track, count, computed_at)
  select false, subject, topic, grade, system, track, count, now()
  from public.bank_chapters(v_hidden, v_allowed, false);
  insert into public.bank_chapters_cache (gate_open, subject, topic, grade, system, track, count, computed_at)
  select true, subject, topic, grade, system, track, count, now()
  from public.bank_chapters(v_hidden, v_allowed, true);
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$fn$;
grant execute on function public.refresh_bank_chapters_cache() to service_role;

create or replace function public.refresh_bank_chapters_cache(p_gate_open boolean default null)
returns integer
language plpgsql
as $fn$
declare
  v_hidden text[];
  v_allowed text[];
  v_rows integer := 0;
  v_n integer;
  g boolean;
begin
  select coalesce(array_agg(name), '{}') into v_hidden
  from public.source_books where serving = false and coalesce(btrim(name), '') <> '';

  select coalesce(array_agg(name), '{}') into v_allowed
  from public.source_books
  where coalesce(btrim(name), '') <> ''
    and serving is distinct from false
    and lower(coalesce(license_status, '')) <> 'unlicensed'
    and (
      btrim(name) like 'وزارة التربية والتعليم%'
      or (
        serving = true
        and (
          lower(coalesce(kind, '')) in ('internal', 'ministry', 'official')
          or lower(coalesce(license_status, '')) in
            ('licensed', 'ministry_official', 'internal', 'open_licensed', 'public_domain')
          or btrim(name) = 'داخلي'
        )
      )
    );

  foreach g in array case when p_gate_open is null then array[false, true] else array[p_gate_open] end
  loop
    delete from public.bank_chapters_cache where gate_open = g;
    insert into public.bank_chapters_cache (gate_open, subject, topic, grade, system, track, count, computed_at)
    select g, subject, topic, grade, system, track, count, now()
    from public.bank_chapters(v_hidden, v_allowed, g);
    get diagnostics v_n = row_count;
    v_rows := v_rows + v_n;
  end loop;
  return v_rows;
end;
$fn$;
grant execute on function public.refresh_bank_chapters_cache(boolean) to service_role;

-- إعادة إنشاء الدوال بتشيل إعداد مهلة 059، فبيرجع هنا صراحة.
alter function public.refresh_printable_counts_cache() set statement_timeout = '600s';
alter function public.refresh_bank_chapters_cache() set statement_timeout = '600s';
alter function public.refresh_bank_chapters_cache(boolean) set statement_timeout = '600s';
alter function public.refresh_bank_summaries() set statement_timeout = '600s';

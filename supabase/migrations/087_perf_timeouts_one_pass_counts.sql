-- 087: أداء timeouts (30 ديسمبر 2026) — additive، بلا حذف بيانات.
--
-- المشكلة المقاسة: refresh_printable_counts_cache متوسطها ~74 ثانية
-- ووصلت فوق مهلة العميل 240 ثانية وقت أعمال بنك متزامنة، لأنها كانت
-- بتحسب نفس الحكم على ~195 ألف سؤال مرتين (بوابة عادية + بوابة مالك)،
-- ونفس الشيء في فصول البنك. دلوقتي الحكم بيتحسب مرة واحدة في مسح
-- واحد، والتجميع بيطلع البوابتين معًا (العادية مجموعة جزئية من الكل).
-- p_gate_open = null يعني البوابتين؛ false/true بيصفّي التجميع بس.
-- فهارس صغيرة لاستعلامات بوت الطالب حسب المجموعة/الطالب.

create index if not exists assessments_group_published_idx
  on public.assessments (group_id, published_at, deadline)
  where archived_at is null and published_at is not null;
create index if not exists assessment_attempts_student_idx
  on public.assessment_attempts (student_id, assessment_id);
create index if not exists video_seat_student_active_idx
  on public.video_seat_assignments (student_id, teacher_id)
  where released_at is null;

drop function if exists public.printable_counts(text[], text[], boolean);
create function public.printable_counts(
  p_hidden text[],
  p_regular_allowed text[],
  p_gate_open boolean
)
returns table(gate_open boolean, subject text, language text, grade int, system text, track text, printable bigint, waiting bigint, waiting_symbols bigint)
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
        p_gate_open is not false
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
      (
        b.source_book = any(coalesce(p_regular_allowed, '{}'))
        or b.source_book like 'وزارة التربية والتعليم%'
      ) as regular_allowed,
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
    gate.gate_open,
    j.subject,
    j.language,
    j.grade,
    j.system,
    j.track,
    count(*) filter (where j.verdict = 'printable') as printable,
    count(*) filter (where j.verdict <> 'printable') as waiting,
    count(*) filter (where j.verdict = 'waiting_symbols') as waiting_symbols
  from judged j
  cross join (values (false), (true)) as gate(gate_open)
  where (p_gate_open is null or gate.gate_open = p_gate_open)
    and (gate.gate_open or j.regular_allowed)
  group by gate.gate_open, j.subject, j.language, j.grade, j.system, j.track;
$$;

grant execute on function public.printable_counts(text[], text[], boolean) to service_role;
revoke all on function public.printable_counts(text[], text[], boolean) from public, anon, authenticated;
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
  select gate_open, subject, language, grade, system, track, printable, waiting, waiting_symbols, now()
  from public.printable_counts(v_hidden, v_allowed, null);
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$fn$;
grant execute on function public.refresh_printable_counts_cache() to service_role;

drop function if exists public.bank_chapters(text[], text[], boolean);
create function public.bank_chapters(
  p_hidden text[],
  p_regular_allowed text[],
  p_gate_open boolean
)
returns table(gate_open boolean, subject text, topic text, grade int, system text, track text, count bigint)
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
        p_gate_open is not false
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
      (
        b.source_book = any(coalesce(p_regular_allowed, '{}'))
        or b.source_book like 'وزارة التربية والتعليم%'
      ) as regular_allowed,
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
  select gate.gate_open, j.subject, j.topic, j.grade, j.system, j.track, count(*) as count
  from judged j
  cross join (values (false), (true)) as gate(gate_open)
  where j.verdict = 'printable'
    and (p_gate_open is null or gate.gate_open = p_gate_open)
    and (gate.gate_open or j.regular_allowed)
    and (
      j.language is null
      or j.language = case
        when j.subject like '%الإنجليزية%' then 'en'
        when j.subject like '%الفرنسية%' then 'fr'
        when j.subject like '%الألمانية%' then 'de'
        when j.subject like '%الإيطالية%' then 'it'
        when j.subject like '%الإسبانية%' then 'es'
        when j.subject like '%الصينية%' then 'zh'
        when j.subject like '%اليابانية%' then 'ja'
        else 'ar'
      end
    )
  group by gate.gate_open, j.subject, j.topic, j.grade, j.system, j.track;
$$;

grant execute on function public.bank_chapters(text[], text[], boolean) to service_role;
revoke all on function public.bank_chapters(text[], text[], boolean) from public, anon, authenticated;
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
  select gate_open, subject, topic, grade, system, track, count, now()
  from public.bank_chapters(v_hidden, v_allowed, null);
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

  delete from public.bank_chapters_cache
  where p_gate_open is null or gate_open = p_gate_open;
  insert into public.bank_chapters_cache (gate_open, subject, topic, grade, system, track, count, computed_at)
  select gate_open, subject, topic, grade, system, track, count, now()
  from public.bank_chapters(v_hidden, v_allowed, p_gate_open);
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$fn$;
grant execute on function public.refresh_bank_chapters_cache(boolean) to service_role;

-- ملخصات المواد والوزارة من مسح واحد بدل مسحين.
create or replace function public.refresh_bank_summaries()
returns integer
language plpgsql
as $fn$
declare v_rows integer;
begin
  drop table if exists pg_temp.bank_summaries_agg;
  create temp table bank_summaries_agg on commit drop as
  select
    subject, grade, system, track,
    count(*) filter (where
      (correct_index is not null or derived_agrees is true)
      and format = 'mcq'
      and (row_state is null or row_state = 'ready')
    ) as subject_count,
    count(*) filter (where
      source_book like 'وزارة التربية والتعليم%'
      and not (needs_figure = true and (figures is null or jsonb_array_length(figures) = 0))
    ) as ministry_count
  from public.question_bank
  where answer_status in ('official','derived','published_third_party')
    and (needs_figure is null or needs_figure = false or figures is not null)
    and figure_quarantined = false
    and subject is not null
  group by subject, grade, system, track;

  delete from public.bank_subjects_cache where true;
  insert into public.bank_subjects_cache (subject, grade, system, track, count, computed_at)
  select subject, grade, system, track, subject_count, now()
  from bank_summaries_agg where subject_count > 0;

  delete from public.ministry_counts_cache where true;
  insert into public.ministry_counts_cache (subject, grade, system, track, count, computed_at)
  select subject, grade, system, track, ministry_count, now()
  from bank_summaries_agg where ministry_count > 0;
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$fn$;
grant execute on function public.refresh_bank_summaries() to service_role;

alter function public.refresh_printable_counts_cache() set statement_timeout = '600s';
alter function public.refresh_bank_chapters_cache() set statement_timeout = '600s';
alter function public.refresh_bank_chapters_cache(boolean) set statement_timeout = '600s';
alter function public.refresh_bank_summaries() set statement_timeout = '600s';

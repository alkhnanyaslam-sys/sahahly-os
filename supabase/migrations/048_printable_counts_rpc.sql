create or replace function public.printable_counts(
  p_hidden text[],
  p_regular_allowed text[],
  p_gate_open boolean
)
returns table(subject text, language text, printable bigint, waiting bigint, waiting_symbols bigint)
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
    count(*) filter (where verdict = 'printable') as printable,
    count(*) filter (where verdict <> 'printable') as waiting,
    count(*) filter (where verdict = 'waiting_symbols') as waiting_symbols
  from judged
  group by subject, language;
$$;
grant execute on function public.printable_counts(text[], text[], boolean) to service_role;

create table if not exists public.printable_counts_cache (
  gate_open boolean not null,
  subject text not null,
  language text,
  printable bigint not null,
  waiting bigint not null,
  waiting_symbols bigint not null,
  computed_at timestamptz not null default now()
);
create index if not exists printable_counts_cache_gate_idx
  on public.printable_counts_cache (gate_open);
grant select on public.printable_counts_cache to service_role;

create or replace function public.refresh_printable_counts_cache()
returns integer
language plpgsql
as $$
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

  delete from public.printable_counts_cache;
  insert into public.printable_counts_cache
    (gate_open, subject, language, printable, waiting, waiting_symbols, computed_at)
  select false, subject, language, printable, waiting, waiting_symbols, now()
  from public.printable_counts(v_hidden, v_allowed, false);
  insert into public.printable_counts_cache
    (gate_open, subject, language, printable, waiting, waiting_symbols, computed_at)
  select true, subject, language, printable, waiting, waiting_symbols, now()
  from public.printable_counts(v_hidden, v_allowed, true);
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;
grant execute on function public.refresh_printable_counts_cache() to service_role;

create table if not exists public.bank_subjects_cache (
  subject text not null,
  count bigint not null,
  computed_at timestamptz not null default now()
);
create table if not exists public.ministry_counts_cache (
  subject text not null,
  count bigint not null,
  computed_at timestamptz not null default now()
);
grant select on public.bank_subjects_cache to service_role;
grant select on public.ministry_counts_cache to service_role;

create or replace function public.refresh_bank_summaries()
returns integer
language plpgsql
as $$
declare v_rows integer;
begin
  delete from public.bank_subjects_cache;
  insert into public.bank_subjects_cache (subject, count, computed_at)
  select subject, count(*), now()
  from public.question_bank
  where (correct_index is not null or derived_agrees is true)
    and answer_status in ('official','derived','published_third_party')
    and (needs_figure is null or needs_figure = false or figures is not null)
    and figure_quarantined = false
    and (row_state is null or row_state = 'ready')
    and format = 'mcq'
    and subject is not null
  group by subject;

  delete from public.ministry_counts_cache;
  insert into public.ministry_counts_cache (subject, count, computed_at)
  select subject, count(*), now()
  from public.question_bank
  where answer_status in ('official','derived','published_third_party')
    and (needs_figure is null or needs_figure = false or figures is not null)
    and figure_quarantined = false
    and source_book like 'وزارة التربية والتعليم%'
    and not (needs_figure = true and (figures is null or jsonb_array_length(figures) = 0))
    and subject is not null
  group by subject;
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;
grant execute on function public.refresh_bank_summaries() to service_role;

create or replace function public.bank_chapters(
  p_hidden text[],
  p_regular_allowed text[],
  p_gate_open boolean
)
returns table(subject text, topic text, count bigint)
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
  select subject, topic, count(*) as count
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
  group by subject, topic;
$$;
grant execute on function public.bank_chapters(text[], text[], boolean) to service_role;

create table if not exists public.bank_chapters_cache (
  gate_open boolean not null,
  subject text not null,
  topic text,
  count bigint not null,
  computed_at timestamptz not null default now()
);
create index if not exists bank_chapters_cache_gate_subject_idx
  on public.bank_chapters_cache (gate_open, subject);
grant select on public.bank_chapters_cache to service_role;

create or replace function public.refresh_bank_chapters_cache()
returns integer
language plpgsql
as $$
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
  delete from public.bank_chapters_cache;
  insert into public.bank_chapters_cache (gate_open, subject, topic, count, computed_at)
  select false, subject, topic, count, now()
  from public.bank_chapters(v_hidden, v_allowed, false);
  insert into public.bank_chapters_cache (gate_open, subject, topic, count, computed_at)
  select true, subject, topic, count, now()
  from public.bank_chapters(v_hidden, v_allowed, true);
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;
grant execute on function public.refresh_bank_chapters_cache() to service_role;

create or replace function public.refresh_bank_chapters_cache(p_gate_open boolean default null)
returns integer
language plpgsql
as $$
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
    insert into public.bank_chapters_cache (gate_open, subject, topic, count, computed_at)
    select g, subject, topic, count, now()
    from public.bank_chapters(v_hidden, v_allowed, g);
    get diagnostics v_n = row_count;
    v_rows := v_rows + v_n;
  end loop;
  return v_rows;
end;
$$;
grant execute on function public.refresh_bank_chapters_cache(boolean) to service_role;

with cfg as (select array[$w$الشكل المقابل$w$,$w$في الشكل$w$,$w$كما بالشكل$w$,$w$كما في الشكل$w$,$w$بالشكل$w$,$w$الشكل التالي$w$,$w$الشكل المجاور$w$,$w$الشكل البياني$w$,$w$الرسم البياني$w$,$w$بالرسم$w$,$w$الرسم المقابل$w$,$w$الشكل الموضح$w$,$w$الشكل المرفق$w$,$w$الشكل الذي أمامك$w$,$w$ادرس الخريطة$w$,$w$ادرس الجدول$w$,$w$الجدول المقابل$w$,$w$الجدول التالي$w$,$w$figure ci-contre$w$,$w$figure ci-dessous$w$,$w$figure suivante$w$,$w$la figure$w$,$w$le schéma$w$,$w$schéma ci$w$,$w$sur le schéma$w$,$w$d'après la figure$w$,$w$abbildung$w$,$w$schaubild$w$,$w$siehe bild$w$,$w$in figura$w$,$w$figura seguente$w$,$w$la figura$w$,$w$en la figura$w$,$w$figura adjunta$w$,$w$siguiente figura$w$,$w$na figura$w$,$w$figura a seguir$w$,$w$如下图$w$,$w$图中$w$,$w$下图$w$,$w$如图$w$,$w$الشكلين$w$,$w$الأشكال$w$,$w$الشكلان$w$,$w$figure ($w$,$w$fig.$w$,$w$fig ($w$,$w$the graph$w$,$w$graph below$w$,$w$graph above$w$,$w$diagram below$w$,$w$diagram above$w$,$w$shown below$w$,$w$shown above$w$,$w$figure below$w$,$w$figure above$w$] figw, array[$w$من القطعة$w$,$w$القطعة السابقة$w$,$w$القطعة التالية$w$,$w$القطعة أعلاه$w$,$w$القطعة أدناه$w$,$w$من النص$w$,$w$النص السابق$w$,$w$النص التالي$w$,$w$حسب القطعة$w$,$w$وفقًا للقطعة$w$,$w$استخرج من القطعة$w$,$w$من خلال القطعة$w$,$w$من خلال النص$w$,$w$according to the passage$w$,$w$from the passage$w$,$w$the passage above$w$,$w$the text above$w$,$w$according to the text$w$,$w$from the text$w$] passw),
base as (
  select q.id, q.subject, q.language, q.question, q.options, q.options_latex, q.format, q.correct_index, q.parts,
         q.has_figure, q.needs_figure, q.model_answer, q.answer_confirmed, q.row_state, q.preferred,
         q.figure_quarantined, q.key_multi, q.passage_id,
         coalesce(jsonb_array_length(case when jsonb_typeof(q.figures)='array' then q.figures else '[]'::jsonb end),0) nfig,
         s.language subj_lang
    from question_bank q left join subjects s on s.name = q.subject
   where q.answer_status in ('official','derived','published_third_party')
)
select count(*) visible from base b, cfg c where b.subject is not null
  and not (b.subj_lang is not null and b.language is not null and b.language <> b.subj_lang)
  and (b.needs_figure is null or b.needs_figure = false or b.nfig > 0)
  and b.figure_quarantined = false and b.key_multi is not true
  and (b.preferred is null or b.preferred = true)
  and b.correct_index is not null
  and b.answer_confirmed is not false
  and (b.row_state is null or b.row_state = 'ready')
  and btrim(coalesce(b.question,'')) <> ''
  and not (b.nfig = 0 and (b.needs_figure is true or b.has_figure is true))
  and not (b.nfig = 0 and exists (select 1 from unnest(c.figw) w where b.question like '%'||w||'%'))
  and not (b.nfig = 0 and b.question ~* 'الشكل\s*\(?\s*[0-9٠-٩]')
  and not (b.nfig = 0 and b.question ~* 'fig(ure)?\s*\(?\s*[0-9]')
  and not (b.passage_id is null
           and b.question not like '%القطعة العضلية%' and b.question not like '%القطعة العظمية%' and b.question not like '%قطع عضلية%'
           and exists (select 1 from unnest(c.passw) w where lower(b.question) like '%'||lower(w)||'%'))
  and (case when coalesce(jsonb_typeof(b.parts),'null')='array' and jsonb_array_length(b.parts)>0
            then (not exists (select 1 from jsonb_array_elements(b.parts) p where btrim(coalesce(p->>'answer',''))='')
                  and btrim(coalesce(b.model_answer,''))='')
            else btrim(coalesce(b.model_answer,'')) <> '' end)
  and (b.format <> 'mcq' or (jsonb_typeof(b.options)='array' and jsonb_array_length(b.options) >= 4))
  and (b.format <> 'mcq' or not exists (
        select 1 from jsonb_array_elements(b.options) with ordinality e(opt, idx)
        where (e.opt #>> '{}') ~ '[\^×÷√]|[⁰¹²³⁴-⁹⁻⁺]|10\s*-'
          and not (jsonb_typeof(b.options_latex)='array'
                   and btrim(coalesce(b.options_latex->>((e.idx-1)::int),'')) <> '')))
  and (b.format <> 'mcq' or not exists (
        select 1 from jsonb_array_elements(b.options) with ordinality e(opt, idx)
        where jsonb_typeof(b.options_latex)='array'
          and btrim(coalesce(b.options_latex->>((e.idx-1)::int),'')) <> ''
          and exists (select 1 from regexp_matches(coalesce(e.opt #>> '{}',''), '[؀-ۿ]+', 'g') m(w)
                      where strpos(b.options_latex->>((e.idx-1)::int), m.w[1]) = 0)));
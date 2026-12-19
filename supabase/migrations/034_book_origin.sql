-- مصدر الكتاب الخارجي: بيتسجل مع الكتاب نفسه، ومفيش كتاب بيفيد الموديل
-- من غير ما مصدره يبقى مكتوب. الافتراضي «مش مفعّل» مش «مفعّل».

alter table external_books add column if not exists origin_type text;
alter table external_books add column if not exists origin_note text;
alter table external_books add column if not exists active boolean not null default false;

-- الاسترجاع بيرجّع الكتب المفعّلة بس، فالفهرسة لوحدها مش كفاية.
create or replace function match_external_chunks(
  p_stage_id uuid, p_grade_id uuid, p_subject_id uuid, p_book_type text,
  p_query text, p_limit integer default 6
)
returns table (book_id uuid, title text, publisher text, book_type text, page_from integer, page_to integer, content text, rank real)
language sql stable as $$
  with lex as (
    select to_tsquery('simple', coalesce((select string_agg(quote_literal(word), ' | ') from (select distinct unnest(tsvector_to_array(to_tsvector('simple', p_query))) as word) w), '')) as tsq
  )
  select b.id, b.title, b.publisher, b.book_type, c.page_from, c.page_to, c.content, ts_rank_cd(c.fts, lex.tsq) as rank
  from external_book_chunks c join external_books b on b.id = c.book_id cross join lex
  where b.status = 'indexed' and b.active = true
    and (p_stage_id is null or b.stage_id = p_stage_id)
    and (p_grade_id is null or b.grade_id = p_grade_id)
    and (p_subject_id is null or b.subject_id = p_subject_id)
    and (p_book_type is null or b.book_type = p_book_type)
    and c.fts @@ lex.tsq
    and ts_rank_cd(c.fts, lex.tsq) > 0.02
  order by rank desc limit greatest(1, least(coalesce(p_limit, 6), 20));
$$;

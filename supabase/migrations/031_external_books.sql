-- الكتب الخارجية: رفع المالك فقط، وتفهرسة بالتقاطيع لاسترجاع وقت التوليد.
--
-- القاعدة اللي بنبني عليها: الكتاب الخارجي بيحدد المستوى والأسلوب والتغطية
-- والصعوبة، والأسئلة بتتولد من المنهج على أساسه. مفيش نقل حرفي لأسئلته.
-- عشان كده الجداول دي مخزن مرجعي للنموذج، مش بنك أسئلة.

create table if not exists external_books (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  publisher text not null,
  book_type text not null check (book_type in ('شرح', 'أسئلة')),
  stage_id uuid references education_stages(id) on delete set null,
  grade_id uuid references education_grades(id) on delete set null,
  subject_id uuid references subjects(id) on delete set null,
  stage_label text not null,
  grade_label text not null,
  subject_label text not null,
  storage_path text not null,
  file_name text not null,
  byte_size bigint,
  page_count integer,
  chunk_count integer not null default 0,
  status text not null default 'uploaded' check (status in ('uploaded', 'indexed', 'failed')),
  index_note text,
  uploaded_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists external_books_tags_idx
  on external_books (stage_id, grade_id, subject_id, book_type);

create table if not exists external_book_chunks (
  id bigserial primary key,
  book_id uuid not null references external_books(id) on delete cascade,
  chunk_index integer not null,
  page_from integer,
  page_to integer,
  content text not null,
  content_norm text not null,
  fts tsvector generated always as (to_tsvector('simple', content_norm)) stored,
  unique (book_id, chunk_index)
);

create index if not exists external_book_chunks_fts_idx
  on external_book_chunks using gin (fts);
create index if not exists external_book_chunks_book_idx
  on external_book_chunks (book_id);

-- مخزن الملفات: خاص، والمالك بس بيوصل له من السيرفر.
insert into storage.buckets (id, name, public, file_size_limit)
values ('external-books', 'external-books', false, 104857600)
on conflict (id) do nothing;

alter table external_books enable row level security;
alter table external_book_chunks enable row level security;
-- من غير سياسات: الخدمة بس (service role) بتقرا وتكتب.

-- استرجاع وقت التوليد: تقاطيع مطابقة لنفس المرحلة والصف والمادة بس،
-- بترتيب الصلة، وبيتقال معاها الناشر ونوع الكتاب.
create or replace function match_external_chunks(
  p_stage_id uuid,
  p_grade_id uuid,
  p_subject_id uuid,
  p_book_type text,
  p_query text,
  p_limit integer default 6
)
returns table (
  book_id uuid,
  title text,
  publisher text,
  book_type text,
  page_from integer,
  page_to integer,
  content text,
  rank real
)
language sql
stable
as $$
  with lex as (
    -- كلمات الاستعلام من غير تكرار، بأو (|) مش و (&): الاسترجاع بيلقط
    -- التقطيع اللي فيه أكتر كلمات مشترك، ومش بيرفضه لو كلمة واحدة غايبة.
    select to_tsquery(
      'simple',
      coalesce(
        (select string_agg(quote_literal(word), ' | ')
           from (select distinct unnest(tsvector_to_array(to_tsvector('simple', p_query))) as word) w),
        ''
      )
    ) as tsq
  )
  select
    b.id as book_id,
    b.title,
    b.publisher,
    b.book_type,
    c.page_from,
    c.page_to,
    c.content,
    ts_rank_cd(c.fts, lex.tsq) as rank
  from external_book_chunks c
  join external_books b on b.id = c.book_id
  cross join lex
  where b.status = 'indexed'
    and (p_stage_id is null or b.stage_id = p_stage_id)
    and (p_grade_id is null or b.grade_id = p_grade_id)
    and (p_subject_id is null or b.subject_id = p_subject_id)
    and (p_book_type is null or b.book_type = p_book_type)
    and c.fts @@ lex.tsq
    and ts_rank_cd(c.fts, lex.tsq) > 0.02
  order by rank desc
  limit greatest(1, least(coalesce(p_limit, 6), 20));
$$;

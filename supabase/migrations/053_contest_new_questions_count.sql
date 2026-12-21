-- 053_contest_new_questions_count.sql
-- عدّ الأسئلة الجديدة: الجايزة مش على رفع ملف، على أسئلة مش موجودة عندنا.
--
-- ثلاث قواعد مبنية هنا:
-- 1) المقارنة على نص السؤال بعد التطبيع، مش على اسم الملف ولا رقم الصف.
-- 2) السؤال الموجود في question_bank ما بيتحسبش جديدًا، حتى لو الطالب رفعه.
-- 3) السؤال ما بيتحسبش مرتين في نفس المسابقة، ولو اترفع في ملفين.

begin;

-- تطبيع نص السؤال: تشكيل وتطويل، همزات وألف مقصورة وتاء مربوطة،
-- أرقام عربية-هندية، علامات ترقيم، ومسافات. نفس قواعد normalizeForMatch
-- في src/lib/summary-ground.ts، مكتوبة في SQL عشان المقارنة تحصل جوه القاعدة.
create or replace function public.contest_normalize_question(p_text text)
returns text
language sql
immutable
as $$
  select btrim(
    regexp_replace(
      lower(
        translate(
          regexp_replace(
            regexp_replace(
              translate(
                coalesce(p_text, ''),
                '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹',
                '01234567890123456789'
              ),
              '[\u064B-\u0652\u0670\u0640]', '', 'g'
            ),
            '[\u0623\u0625\u0622]', 'ا', 'g'
          ),
          'ىة', 'يه'
        )
      ),
      '[^[:alnum:]\u0600-\u06FF]+', ' ', 'g'
    )
  );
$$;

-- بصمات الأسئلة الجديدة في كل مسابقة.
create table if not exists public.contest_question_fingerprints (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null references public.contests (id) on delete cascade,
  participant_id uuid not null references public.contest_participants (id) on delete cascade,
  upload_id uuid references public.contest_uploads (id) on delete set null,
  fingerprint text not null check (char_length(fingerprint) = 32),
  question_preview text,
  created_at timestamptz not null default now(),
  unique (contest_id, fingerprint)
);

create index if not exists contest_question_fp_participant_idx
  on public.contest_question_fingerprints (participant_id, created_at desc);

alter table public.contest_question_fingerprints enable row level security;
-- من غير سياسات: السيرفر فقط.

-- عدّاد على المشارك، وحد الجايزة على المسابقة كمتغير مش رقم في الكود.
alter table public.contest_participants
  add column if not exists new_questions_count integer not null default 0
    check (new_questions_count >= 0);

alter table public.contests
  add column if not exists prize_threshold integer not null default 500
    check (prize_threshold between 1 and 100000);

/**
 * تسجيل أسئلة ملف معتمد وحساب الجديد منها.
 * بيرجّع عدد الأسئلة الجديدة اللي اتضافت فعلًا.
 */
create or replace function public.contest_register_new_questions(
  p_participant_id uuid,
  p_upload_id uuid,
  p_questions text[]
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_contest_id uuid;
  v_text text;
  v_norm text;
  v_fp text;
  v_inserted integer := 0;
  v_added integer;
begin
  select contest_id into v_contest_id
  from public.contest_participants
  where id = p_participant_id;

  if v_contest_id is null then
    raise exception 'contest_participant_not_found';
  end if;

  foreach v_text in array coalesce(p_questions, array[]::text[]) loop
    v_norm := public.contest_normalize_question(v_text);

    -- سؤال فاضي أو قصير جدًا ما بيتحسبش: مش سؤال.
    if char_length(v_norm) < 12 then
      continue;
    end if;

    v_fp := md5(v_norm);

    -- موجود عندنا في البنك؟ ما بيتحسبش جديدًا.
    if exists (
      select 1 from public.question_bank qb
      where public.contest_normalize_question(qb.question) = v_norm
      limit 1
    ) then
      continue;
    end if;

    insert into public.contest_question_fingerprints
      (contest_id, participant_id, upload_id, fingerprint, question_preview)
    values
      (v_contest_id, p_participant_id, p_upload_id, v_fp, left(v_text, 160))
    on conflict (contest_id, fingerprint) do nothing;

    get diagnostics v_added = row_count;
    v_inserted := v_inserted + v_added;
  end loop;

  if v_inserted > 0 then
    update public.contest_participants
    set new_questions_count = new_questions_count + v_inserted
    where id = p_participant_id;
  end if;

  return v_inserted;
end;
$$;

revoke all on function public.contest_register_new_questions(uuid, uuid, text[]) from public;
revoke all on function public.contest_register_new_questions(uuid, uuid, text[]) from anon, authenticated;

-- تقدّم الطالب نحو حد الجايزة، لصفه هو فقط.
create or replace function public.contest_prize_progress(p_contest_id uuid)
returns table (
  new_questions integer,
  prize_threshold integer,
  eligible boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.new_questions_count,
    c.prize_threshold,
    p.new_questions_count >= c.prize_threshold
  from public.contest_participants p
  join public.contests c on c.id = p.contest_id
  where p.contest_id = p_contest_id
    and p.user_id = auth.uid();
$$;

revoke all on function public.contest_prize_progress(uuid) from public;
grant execute on function public.contest_prize_progress(uuid) to authenticated;

commit;

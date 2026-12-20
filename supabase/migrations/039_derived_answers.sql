-- Model-derived answers, and questions built from a passage.
--
-- The bar changed from "derive once, cross-check once" to four runs across
-- distinct model families, and the existing columns cannot say that: the pair
-- derived_index + derived_check_index holds two runs, and derived_agrees is a
-- boolean where 4/4 and 3/3 look identical and are not the same evidence.
--
-- answer_origin is the gate field. model_answer_source stays the human label
-- («جيم»، «الوزارة»); one is a predicate and the other is display text, and a
-- gate written against display text breaks the first time a label is reworded.
--
-- derived_confidence is deliberately not backfilled and no longer read: it said
-- «high» on all 156 legacy rows, and a confidence that is high on everything is
-- not a measurement. The column stays for the record.

alter table public.question_bank
  add column if not exists derived_runs       jsonb,
  add column if not exists derived_agreement  text,
  add column if not exists derived_abstained  integer not null default 0,
  add column if not exists evidence_span      text,
  add column if not exists answer_origin      text;

alter table public.question_bank
  drop constraint if exists question_bank_derived_agreement_chk;
alter table public.question_bank
  add constraint question_bank_derived_agreement_chk
  check (derived_agreement is null or derived_agreement in
         ('4/4', '3/3', '3/4', '2/4', '1/4', '0/4', '2/2', 'legacy-2/2'));

create index if not exists question_bank_origin_idx
  on public.question_bank (answer_origin);

-- The derivation queue: unanswered and not yet run. Partial, because the rows
-- it selects are a small tail of the bank.
create index if not exists question_bank_derive_pending_idx
  on public.question_bank (subject, id)
  where correct_index is null and derived_agreement is null;

-- Backfill, deterministic, one pass. A row with a printed key is book_key
-- whatever else it carries; a row with no key but an agreed derivation is
-- derived_agreed; everything else is none.
update public.question_bank set answer_origin =
  case
    when correct_index is not null then 'book_key'
    when derived_agrees is true    then 'derived_agreed'
    else 'none'
  end
where answer_origin is null;

-- The 156 legacy rows were checked twice, not four times. Stamping them
-- legacy-2/2 means an old row never looks like it cleared the new bar.
update public.question_bank set derived_agreement = 'legacy-2/2'
where derived_agrees is not null and derived_agreement is null;

-- Measured after the backfill above: every derivation column in the table is
-- empty. derived_agrees, derived_index and derived_check_index are null on all
-- 6,619 rows, so the spec's 'derived_agrees is true' branch matched nothing and
-- the legacy-2/2 stamp matched nothing either. What the table does carry is
-- answer_status = 'derived' on 334 rows: 64 have a printed key and are book_key
-- above, 270 have no key at all.
--
-- Those 270 are derived answers with no agreement record. They cannot claim
-- derived_agreed, because that word now means four runs agreed, and they are not
-- 'none', because they are answered. model_draft is the honest label.
update public.question_bank set answer_origin = 'model_draft'
where answer_status = 'derived' and correct_index is null and answer_origin = 'none';

-- A question that references a passage must reference one that exists.
--
-- Measured 20 Dec, before this constraint: 649 rows carried a passage_id and
-- every one of them resolved to a row in `passages`. The risk is the next
-- load, not the last one: a question that lands before its passage loads
-- quietly and serves a reading box with nothing in it, and the failure shows
-- up in front of a student rather than in the loader.
--
-- With this constraint that load fails at insert time. Loaders must write
-- their passages first, then the questions that reference them.
--
-- `on delete restrict` on purpose: deleting a passage that questions depend on
-- should be an explicit decision, not a silent strip of the link.

alter table public.question_bank
  add constraint question_bank_passage_id_fkey
  foreign key (passage_id) references public.passages (id)
  on update cascade
  on delete restrict;

create index if not exists question_bank_passage_id_idx
  on public.question_bank (passage_id);

-- sec_051_portal_user_unique.sql
--
-- SEC-27: one portal account belongs to one student, enforced by the database.
--
-- The API now checks this before writing, but a check in one route is a check
-- that a second route can forget. The index is what actually holds.
--
-- BEFORE RUNNING, check for rows that already violate it. If this returns any
-- rows, the index creation will fail and the deploy stops - which is correct:
-- two students sharing one portal account is the bug this migration closes, and
-- the existing rows have to be resolved by hand first.
--
--   select portal_user_id, count(*) as students
--   from public.students
--   where portal_user_id is not null
--   group by portal_user_id
--   having count(*) > 1;
--
-- Rollback: rollback/sec_051_portal_user_unique_down.sql

begin;

create unique index if not exists students_portal_user_id_key
  on public.students (portal_user_id)
  where portal_user_id is not null;

commit;

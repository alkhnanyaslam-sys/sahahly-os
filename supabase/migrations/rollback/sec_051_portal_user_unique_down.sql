-- rollback/sec_051_portal_user_unique_down.sql
--
-- Drops the uniqueness of the portal binding, which lets one account belong to
-- several students again. That is the hole SEC-27 closes. Use it only to undo a
-- deploy that broke something.

begin;
drop index if exists public.students_portal_user_id_key;
commit;

-- 040_contest_module_rollback.sql
-- تراجع كامل عن 040. لا يمسّ أي جدول أو سياسة موجودة قبل الترحيل.
--
-- ملاحظة: نفّذه فقط إذا كان 040 قد طُبّق ولم تُكتب فيه بيانات تحتاج حفظًا.
-- لو فيه بيانات، صدّرها أولًا (contest_participants وcontest_uploads
-- وcontest_points_ledger وcontest_consents).

begin;

drop function if exists public.contest_my_rank(uuid);
drop function if exists public.contest_leaderboard(uuid, integer, uuid);
drop function if exists public.contest_purge_participant(uuid, text, uuid);
drop function if exists public.contest_request_role();
drop function if exists public.contest_award_points(uuid, text, integer, text, uuid);
drop function if exists public.contest_my_participant_ids();
drop function if exists public.contest_is_staff(text);
drop function if exists public.contest_ledger_immutable();
drop function if exists public.contest_participants_guard();

drop table if exists public.contest_otp_challenges;
drop table if exists public.contest_staff;
drop table if exists public.contest_point_rules;
drop table if exists public.content_processing_jobs;
drop table if exists public.content_review;
drop table if exists public.contest_consents;
drop table if exists public.contest_points_ledger;
drop table if exists public.content_fingerprints;
drop table if exists public.contest_uploads;
drop table if exists public.contest_participants;
drop table if exists public.contests;

-- الحاوية: امسح محتواها الأول لو فيه ملفات، وإلا الحذف هيفشل.
delete from storage.objects where bucket_id = 'contest-files';
delete from storage.buckets where id = 'contest-files';

commit;

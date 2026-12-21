# Live schema snapshot - 21 December 2026

Read directly from the production database (`information_schema`, `pg_policies`, `pg_indexes`, `pg_extension`, `storage.buckets`) on 21 December 2026 at 05:42 EET, after migration 040.
It exists because the migrations in `supabase/migrations/` stopped describing the database: columns were added by loaders and by hand during the question-bank build, and anyone reading only the migrations would build the wrong picture.

**Read-only. This file describes the database; it does not change it.** If it disagrees with `information_schema`, the database is right and this file is stale - regenerate it rather than editing it by hand.

## Scope, stated because a count without its scope is a wrong number waiting to be quoted

- **Tables and indexes** below are `public` only.
- **Policies** are counted and listed per schema, because `pg_policies` spans `public`, `storage` and `cron`. An unfiltered `select count(*) from pg_policies` gives a different number than the public-only count, and both were quoted on 21 December: the unfiltered total was 30 before migration 040 while `public` held 22. Neither number was wrong; the label was.

## Totals

- tables in `public`: **73**
- columns in `public`: **938**
- policies: cron 2, public 31, storage 6 - **39 in total**
- indexes in `public`: **180**
- extensions: pg_cron 1.6.4, pg_net 0.20.4, pg_stat_statements 1.11, pgcrypto 1.3, plpgsql 1.0, supabase_vault 0.3.2, uuid-ossp 1.1
- storage buckets: contest-files (private, 26214400 B), db-backups (private), external-books (private, 104857600 B), graded-pdfs (private, 20971520 B), mark-schemes (private, 10485760 B), paper-transcripts (private), payment-proofs (private, 15728640 B), question-figures (private), raw-submissions (private, 10485760 B), student-material (private, 15728640 B)

## Tables

### `account_entitlements`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `kind` | text | no | - |
| `subject_id` | uuid | no | - |
| `status` | text | no | 'active'::text |
| `ends_at` | timestamp with time zone | yes | - |
| `granted_by` | text | yes | - |
| `note` | text | yes | - |
| `created_at` | timestamp with time zone | no | now() |
| `updated_at` | timestamp with time zone | no | now() |
| `full_access` | boolean | no | false |

### `admin_audit_log`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `actor_id` | uuid | yes | - |
| `action` | text | no | - |
| `entity_type` | text | no | - |
| `entity_id` | text | yes | - |
| `before_data` | jsonb | yes | - |
| `after_data` | jsonb | yes | - |
| `created_at` | timestamp with time zone | no | now() |
| `ip_address` | inet | yes | - |
| `user_agent` | text | yes | - |
| `outcome` | text | yes | - |
| `details` | jsonb | no | '{}'::jsonb |

### `ai_provider_log`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | bigint | no | nextval('ai_provider_log_id_seq'::regclass) |
| `created_at` | timestamp with time zone | no | now() |
| `feature` | text | no | - |
| `provider` | text | yes | - |
| `model` | text | yes | - |
| `attempts` | jsonb | no | '[]'::jsonb |
| `outcome` | text | no | - |

### `assessment_attempts`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `assessment_id` | uuid | no | - |
| `student_id` | uuid | no | - |
| `answers` | jsonb | no | '{}'::jsonb |
| `justify_text` | text | yes | - |
| `score` | numeric | no | 0 |
| `max_score` | numeric | no | 0 |
| `status` | text | no | 'submitted'::text |
| `teacher_note` | text | yes | - |
| `submitted_at` | timestamp with time zone | no | now() |
| `approved_at` | timestamp with time zone | yes | - |

### `assessment_questions`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `assessment_id` | uuid | no | - |
| `position` | integer | no | - |
| `prompt` | text | no | - |
| `options` | jsonb | no | '[]'::jsonb |
| `correct_index` | integer | no | - |
| `points` | numeric | no | 1 |
| `created_at` | timestamp with time zone | no | now() |

### `assessments`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `teacher_id` | uuid | no | - |
| `group_id` | uuid | yes | - |
| `title` | text | no | - |
| `type` | text | no | - |
| `total_marks` | numeric | no | - |
| `mark_scheme_url` | text | yes | - |
| `ai_rubric` | jsonb | yes | - |
| `deadline` | timestamp with time zone | yes | - |
| `created_at` | timestamp with time zone | no | now() |
| `archived_at` | timestamp with time zone | yes | - |
| `answer_mode` | text | no | 'mcq'::text |

### `assistants`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `teacher_id` | uuid | no | - |
| `name` | text | no | - |
| `email` | text | no | - |
| `role` | text | no | - |
| `created_at` | timestamp with time zone | no | now() |

### `attendance`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `teacher_id` | uuid | no | - |
| `student_id` | uuid | no | - |
| `group_id` | uuid | yes | - |
| `session_date` | date | no | - |
| `status` | text | no | - |
| `scanned_at` | timestamp with time zone | no | now() |

### `book_defects`

| column | type | null | default |
| --- | --- | --- | --- |
| `defect_id` | text | no | - |
| `answer_affected_by_duplicate` | text | yes | - |
| `branch` | text | yes | - |
| `claim` | text | yes | - |
| `defect_class` | text | yes | - |
| `drill` | text | yes | - |
| `duplicate_letters` | text | yes | - |
| `duplicate_text` | text | yes | - |
| `key_answer` | text | yes | - |
| `key_file` | text | yes | - |
| `key_prints` | text | yes | - |
| `lesson` | text | yes | - |
| `q_no` | text | yes | - |
| `question_file` | text | yes | - |
| `question_pdf_page` | text | yes | - |
| `question_printed_page` | text | yes | - |
| `read_at` | text | yes | - |
| `rule_gives` | text | yes | - |
| `rule_page_printed` | text | yes | - |
| `rule_pdf_page` | text | yes | - |
| `rule_quote_hayaa` | text | yes | - |
| `rule_quote_marra` | text | yes | - |
| `rule_table_row` | text | yes | - |
| `shipped_answer` | text | yes | - |
| `source_edition` | text | yes | - |
| `source_kind` | text | yes | - |
| `source_org` | text | yes | - |
| `subject` | text | yes | - |
| `unit` | text | yes | - |
| `word` | text | yes | - |
| `recorded_at` | timestamp with time zone | yes | now() |
| `options_read` | text | yes | - |
| `our_side_reread` | jsonb | yes | - |
| `status` | text | yes | - |
| `withdrawn_note` | text | yes | - |

### `broadcasts`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `title` | text | no | - |
| `body` | text | no | - |
| `audience_scope` | text | no | 'all'::text |
| `plan_id` | uuid | yes | - |
| `delivery_channel` | text | no | 'dashboard'::text |
| `status` | text | no | 'draft'::text |
| `starts_at` | timestamp with time zone | no | now() |
| `ends_at` | timestamp with time zone | yes | - |
| `created_by` | uuid | yes | - |
| `updated_by` | uuid | yes | - |
| `created_at` | timestamp with time zone | no | now() |
| `updated_at` | timestamp with time zone | no | now() |

### `content_fingerprints`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `fingerprint_type` | text | no | - |
| `fingerprint_value` | text | no | - |
| `upload_id` | uuid | no | - |
| `created_at` | timestamp with time zone | no | now() |

### `content_processing_jobs`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `upload_id` | uuid | no | - |
| `job_type` | text | no | - |
| `job_status` | text | no | 'queued'::text |
| `attempts` | integer | no | 0 |
| `max_attempts` | integer | no | 5 |
| `error_message` | text | yes | - |
| `run_after` | timestamp with time zone | no | now() |
| `started_at` | timestamp with time zone | yes | - |
| `completed_at` | timestamp with time zone | yes | - |
| `created_at` | timestamp with time zone | no | now() |

### `content_review`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `upload_id` | uuid | no | - |
| `reviewer_id` | uuid | yes | - |
| `review_status` | text | no | - |
| `review_notes` | text | yes | - |
| `previous_classification` | jsonb | yes | - |
| `new_classification` | jsonb | yes | - |
| `reviewed_at` | timestamp with time zone | no | now() |

### `contest_consents`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `participant_id` | uuid | no | - |
| `consent_type` | text | no | - |
| `consent_version` | text | no | - |
| `granted` | boolean | no | - |
| `granted_at` | timestamp with time zone | yes | - |
| `revoked_at` | timestamp with time zone | yes | - |
| `ip_hash` | text | yes | - |
| `user_agent` | text | yes | - |
| `created_at` | timestamp with time zone | no | now() |

### `contest_otp_challenges`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `participant_id` | uuid | no | - |
| `channel` | text | no | 'whatsapp'::text |
| `code_hash` | text | no | - |
| `expires_at` | timestamp with time zone | no | - |
| `attempts` | integer | no | 0 |
| `max_attempts` | integer | no | 5 |
| `sent_at` | timestamp with time zone | no | now() |
| `resend_available_at` | timestamp with time zone | no | now() |
| `consumed_at` | timestamp with time zone | yes | - |
| `provider` | text | yes | - |
| `provider_status` | text | no | 'pending'::text |
| `provider_message_id` | text | yes | - |
| `created_at` | timestamp with time zone | no | now() |

### `contest_participants`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `contest_id` | uuid | no | - |
| `user_id` | uuid | no | - |
| `full_name` | text | no | - |
| `display_name` | text | no | - |
| `whatsapp_number` | text | no | - |
| `whatsapp_verified_at` | timestamp with time zone | yes | - |
| `academic_track` | text | no | - |
| `educational_system` | text | no | - |
| `governorate` | text | yes | - |
| `center_id` | uuid | yes | - |
| `grade_id` | uuid | yes | - |
| `participant_status` | text | no | 'registered'::text |
| `created_at` | timestamp with time zone | no | now() |
| `updated_at` | timestamp with time zone | no | now() |

### `contest_point_rules`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `contest_id` | uuid | yes | - |
| `rule_key` | text | no | - |
| `points` | integer | no | - |
| `is_active` | boolean | no | true |
| `updated_at` | timestamp with time zone | no | now() |

### `contest_points_ledger`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `contest_id` | uuid | no | - |
| `participant_id` | uuid | no | - |
| `upload_id` | uuid | yes | - |
| `event_type` | text | no | - |
| `points` | integer | no | - |
| `reason` | text | yes | - |
| `created_by` | uuid | yes | - |
| `created_at` | timestamp with time zone | no | now() |

### `contest_staff`

| column | type | null | default |
| --- | --- | --- | --- |
| `user_id` | uuid | no | - |
| `role` | text | no | - |
| `granted_by` | uuid | yes | - |
| `created_at` | timestamp with time zone | no | now() |

### `contest_uploads`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `contest_id` | uuid | no | - |
| `participant_id` | uuid | no | - |
| `original_filename` | text | no | - |
| `storage_path` | text | no | - |
| `mime_type` | text | no | - |
| `file_size` | bigint | no | - |
| `sha256_hash` | text | no | - |
| `perceptual_hash` | text | yes | - |
| `processing_status` | text | no | 'uploaded'::text |
| `review_status` | text | no | 'pending'::text |
| `quality_score` | integer | yes | - |
| `detected_subject` | text | yes | - |
| `detected_chapter` | text | yes | - |
| `detected_lesson` | text | yes | - |
| `classification` | jsonb | yes | - |
| `rejection_reason` | text | yes | - |
| `duplicate_of` | uuid | yes | - |
| `created_at` | timestamp with time zone | no | now() |
| `updated_at` | timestamp with time zone | no | now() |

### `contests`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `slug` | text | no | - |
| `title` | text | no | - |
| `description` | text | yes | - |
| `status` | text | no | 'draft'::text |
| `starts_at` | timestamp with time zone | yes | - |
| `ends_at` | timestamp with time zone | yes | - |
| `rules` | jsonb | no | '{}'::jsonb |
| `settings` | jsonb | no | '{}'::jsonb |
| `points_per_file_max` | integer | no | 60 |
| `points_per_day_max` | integer | no | 200 |
| `uploads_per_day_max` | integer | no | 10 |
| `created_by` | uuid | yes | - |
| `created_at` | timestamp with time zone | no | now() |
| `updated_at` | timestamp with time zone | no | now() |

### `education_grades`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `stage_id` | uuid | no | - |
| `name` | text | no | - |
| `sort_order` | integer | no | 0 |
| `has_tracks` | boolean | no | false |

### `education_stages`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `system_id` | uuid | no | - |
| `name` | text | no | - |
| `sort_order` | integer | no | 0 |

### `education_systems`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `country` | text | no | - |
| `name` | text | no | - |
| `is_active` | boolean | no | true |
| `sort_order` | integer | no | 0 |

### `education_tracks`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `grade_id` | uuid | no | - |
| `name` | text | no | - |
| `sort_order` | integer | no | 0 |

### `enrollment_requests`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `invite_id` | uuid | no | - |
| `teacher_id` | uuid | no | - |
| `group_id` | uuid | yes | - |
| `full_name` | text | no | - |
| `student_phone` | text | yes | - |
| `parent_phone` | text | yes | - |
| `grade` | text | yes | - |
| `note` | text | yes | - |
| `status` | text | no | 'pending'::text |
| `decision_note` | text | yes | - |
| `decided_at` | timestamp with time zone | yes | - |
| `created_at` | timestamp with time zone | no | now() |

### `exam_rounds`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `user_id` | uuid | no | - |
| `subject` | text | no | - |
| `questions` | jsonb | no | '[]'::jsonb |
| `answers` | jsonb | no | '{}'::jsonb |
| `score` | numeric | yes | - |
| `total` | integer | no | 0 |
| `status` | text | no | 'in_progress'::text |
| `created_at` | timestamp with time zone | no | now() |
| `finished_at` | timestamp with time zone | yes | - |

### `external_book_chunks`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | bigint | no | nextval('external_book_chunks_id_seq'::regclass) |
| `book_id` | uuid | no | - |
| `chunk_index` | integer | no | - |
| `page_from` | integer | yes | - |
| `page_to` | integer | yes | - |
| `content` | text | no | - |
| `content_norm` | text | no | - |
| `fts` | tsvector | yes | - |

### `external_books`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `title` | text | no | - |
| `publisher` | text | no | - |
| `book_type` | text | no | - |
| `stage_id` | uuid | yes | - |
| `grade_id` | uuid | yes | - |
| `subject_id` | uuid | yes | - |
| `stage_label` | text | no | - |
| `grade_label` | text | no | - |
| `subject_label` | text | no | - |
| `storage_path` | text | no | - |
| `file_name` | text | no | - |
| `byte_size` | bigint | yes | - |
| `page_count` | integer | yes | - |
| `chunk_count` | integer | no | 0 |
| `status` | text | no | 'uploaded'::text |
| `index_note` | text | yes | - |
| `uploaded_by` | uuid | yes | - |
| `created_at` | timestamp with time zone | no | now() |
| `updated_at` | timestamp with time zone | no | now() |
| `detection` | jsonb | yes | - |
| `origin_type` | text | yes | - |
| `origin_note` | text | yes | - |
| `active` | boolean | no | false |

### `group_invites`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `teacher_id` | uuid | no | - |
| `group_id` | uuid | yes | - |
| `token` | text | no | - |
| `is_open` | boolean | no | true |
| `created_at` | timestamp with time zone | no | now() |
| `expires_at` | timestamp with time zone | yes | - |

### `groups`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `teacher_id` | uuid | no | - |
| `name` | text | no | - |
| `grade_level` | text | no | - |
| `schedule_info` | text | yes | - |
| `created_at` | timestamp with time zone | no | now() |
| `weekday` | smallint | yes | - |
| `starts_at` | time without time zone | yes | - |

### `library_books`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `url` | text | no | - |
| `file_name` | text | no | - |
| `title` | text | no | - |
| `subject` | text | no | - |
| `subject_variant` | text | yes | - |
| `grade_label` | text | no | - |
| `grade_id` | uuid | yes | - |
| `stage_label` | text | no | - |
| `stage_id` | uuid | yes | - |
| `term` | text | no | 'Term1'::text |
| `source_page` | text | yes | - |
| `http_status` | integer | yes | - |
| `verified_at` | timestamp with time zone | yes | - |
| `created_at` | timestamp with time zone | no | now() |

### `library_indexes`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `section` | text | no | - |
| `index_url` | text | no | - |
| `fields` | jsonb | no | '[]'::jsonb |
| `row_count` | integer | yes | - |
| `status` | text | no | 'seeded'::text |
| `last_checked_at` | timestamp with time zone | yes | - |
| `http_status` | integer | yes | - |
| `note` | text | yes | - |
| `created_at` | timestamp with time zone | no | now() |

### `login_attempts`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `email_fingerprint` | bytea | no | - |
| `ip_address` | inet | no | - |
| `user_agent` | text | yes | - |
| `attempt_type` | text | no | - |
| `attempted_at` | timestamp with time zone | no | now() |
| `locked_until` | timestamp with time zone | yes | - |
| `request_id` | uuid | yes | - |
| `completed_at` | timestamp with time zone | yes | - |

### `ministry_practice_answers`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | bigint | no | nextval('ministry_practice_answers_id_seq'::regclass) |
| `user_id` | uuid | no | - |
| `question_id` | uuid | no | - |
| `subject` | text | no | - |
| `answer_text` | text | no | - |
| `created_at` | timestamp with time zone | no | now() |

### `notification_reads`

| column | type | null | default |
| --- | --- | --- | --- |
| `notification_id` | uuid | no | - |
| `user_id` | uuid | no | - |
| `read_at` | timestamp with time zone | no | now() |

### `notifications`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `teacher_id` | uuid | no | - |
| `title` | text | no | - |
| `body` | text | no | - |
| `audience` | text | no | 'all'::text |
| `group_id` | uuid | yes | - |
| `created_at` | timestamp with time zone | no | now() |
| `kind` | text | yes | - |
| `audience_user_id` | uuid | yes | - |
| `due_at` | timestamp with time zone | yes | - |
| `dedupe_key` | text | yes | - |
| `pushed_at` | timestamp with time zone | yes | - |

### `passages`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | text | no | - |
| `subject` | text | yes | - |
| `paper_ref` | text | yes | - |
| `page` | integer | yes | - |
| `language` | text | yes | - |
| `text` | text | no | - |
| `created_at` | timestamp with time zone | no | now() |

### `payments`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `teacher_id` | uuid | no | - |
| `student_id` | uuid | no | - |
| `month` | text | no | - |
| `amount` | numeric | no | 0 |
| `status` | text | no | - |
| `paid_at` | timestamp with time zone | yes | - |
| `requested_at` | timestamp with time zone | yes | - |
| `requested_note` | text | yes | - |
| `portal_user_id` | uuid | yes | - |
| `proof_path` | text | yes | - |
| `proof_mime` | text | yes | - |
| `proof_size` | integer | yes | - |
| `proof_uploaded_at` | timestamp with time zone | yes | - |
| `settled_at` | timestamp with time zone | yes | - |
| `decision_note` | text | yes | - |

### `plans`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `name` | text | no | - |
| `description` | text | yes | - |
| `price_monthly` | numeric | no | 0 |
| `price_yearly` | numeric | no | 0 |
| `currency` | text | no | 'EGP'::text |
| `is_active` | boolean | no | true |
| `is_public` | boolean | no | true |
| `sort_order` | integer | no | 0 |
| `trial_days` | integer | no | 0 |
| `features` | jsonb | no | '{"analytics": false, "ai_grading": false, "import_excel"... |
| `limits` | jsonb | no | '{"max_groups": 0, "storage_mb": 0, "max_students": 0, "m... |
| `created_at` | timestamp with time zone | no | now() |

### `platform_admins`

| column | type | null | default |
| --- | --- | --- | --- |
| `user_id` | uuid | no | - |
| `created_at` | timestamp with time zone | no | now() |

### `platform_settings`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | smallint | no | 1 |
| `owner_whatsapp` | text | yes | - |
| `platform_name` | text | no | 'Sahahly OS'::text |
| `currency` | text | no | 'EGP'::text |
| `currency_rates` | jsonb | no | '{}'::jsonb |
| `updated_at` | timestamp with time zone | no | now() |
| `updated_by` | uuid | yes | - |
| `terms_of_service` | text | yes | - |
| `maintenance_mode` | boolean | no | false |
| `maintenance_message` | text | no | 'المنصة تحت الصيانة مؤقتًا. يرجى المحاولة لاحقًا.'::text |
| `registration_enabled` | boolean | no | true |
| `default_trial_days` | integer | no | 14 |
| `require_owner_mfa` | boolean | no | false |
| `owner_idle_timeout_seconds` | integer | no | 43200 |
| `cron_secret` | text | yes | - |
| `vapid_public` | text | yes | - |
| `vapid_private` | text | yes | - |
| `vapid_subject` | text | yes | - |
| `packages` | jsonb | no | '{}'::jsonb |

### `push_subscriptions`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `user_id` | uuid | no | - |
| `endpoint` | text | no | - |
| `p256dh` | text | no | - |
| `auth` | text | no | - |
| `user_agent` | text | yes | - |
| `created_at` | timestamp with time zone | no | now() |

### `question_bank`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `subject` | text | no | - |
| `topic` | text | yes | - |
| `level` | text | no | 'medium'::text |
| `format` | text | no | 'mcq'::text |
| `question` | text | no | - |
| `options` | jsonb | no | '[]'::jsonb |
| `correct_index` | integer | yes | - |
| `model_answer` | text | yes | - |
| `scoring_points` | jsonb | no | '[]'::jsonb |
| `explanation` | text | yes | - |
| `question_hash` | text | no | - |
| `source` | text | no | 'quiz'::text |
| `created_at` | timestamp with time zone | no | now() |
| `stage` | text | yes | - |
| `year` | integer | yes | - |
| `source_url` | text | yes | - |
| `source_page` | integer | yes | - |
| `official_answer_missing` | boolean | no | false |
| `style_sources` | jsonb | yes | - |
| `derived_index` | integer | yes | - |
| `derived_confidence` | text | yes | - |
| `derived_reason` | text | yes | - |
| `derived_at` | timestamp with time zone | yes | - |
| `derived_disputed` | boolean | no | false |
| `derived_dispute_note` | text | yes | - |
| `derived_check_index` | integer | yes | - |
| `derived_agrees` | boolean | yes | - |
| `derived_check_model` | text | yes | - |
| `marks` | numeric | yes | - |
| `has_figure` | boolean | no | false |
| `numeric_spec` | jsonb | yes | - |
| `answer_status` | text | no | 'missing'::text |
| `lesson_key` | text | yes | - |
| `load_batch` | text | yes | - |
| `quality_flags` | jsonb | yes | - |
| `figures` | jsonb | yes | - |
| `text_before_repair` | jsonb | yes | - |
| `bank_row_id` | text | yes | - |
| `check_status` | text | yes | - |
| `check_note` | text | yes | - |
| `language` | text | yes | - |
| `paper_ref` | text | yes | - |
| `key_page` | integer | yes | - |
| `cross_confirmed_by` | text | yes | - |
| `cross_confirm_basis` | text | yes | - |
| `derivation` | text | yes | - |
| `key_file` | text | yes | - |
| `passage_id` | text | yes | - |
| `needs_figure` | boolean | no | false |
| `printed_witness` | text | yes | - |
| `figure_flag_basis` | text | yes | - |
| `key_letter` | text | yes | - |
| `key_multi` | boolean | yes | - |
| `provenance_class` | text | yes | - |
| `moe_match` | text | yes | - |
| `figure_checked` | text | yes | - |
| `figure_provisional` | boolean | no | false |
| `solution` | text | yes | - |
| `figure_note` | text | yes | - |
| `stem_latex` | text | yes | - |
| `options_latex` | jsonb | yes | - |
| `parts` | jsonb | yes | - |
| `printed_answer` | text | yes | - |
| `printed_key_conflict` | boolean | yes | - |
| `key_note` | text | yes | - |
| `figure_quarantined` | boolean | no | false |
| `figure_quarantine_reason` | text | yes | - |
| `solution_status` | text | yes | - |
| `solution_raw` | text | yes | - |
| `book_page` | text | yes | - |
| `render_page` | integer | yes | - |
| `model_answer_source` | text | yes | - |
| `answer_confirmed` | boolean | yes | - |
| `row_state` | text | yes | - |
| `duplicate_group` | text | yes | - |
| `preferred` | boolean | yes | - |
| `hold_reason` | text | yes | - |
| `carries_question` | boolean | yes | - |
| `source_book` | text | yes | - |
| `conflict_verdict` | text | yes | - |
| `source_flag` | text | yes | - |
| `derived_runs` | jsonb | yes | - |
| `derived_agreement` | text | yes | - |
| `derived_abstained` | integer | no | 0 |
| `evidence_span` | text | yes | - |
| `answer_origin` | text | yes | - |
| `audit_note` | text | yes | - |
| `supplement_source` | text | yes | - |
| `supplement_page` | text | yes | - |
| `supplement_item` | text | yes | - |
| `supplement_letter` | text | yes | - |
| `supplement_relation` | text | yes | - |
| `supplement_relation_note` | text | yes | - |
| `supplement_explanation_ar` | text | yes | - |
| `figure_description` | text | yes | - |
| `source_paper_url` | text | yes | - |
| `merged_from` | jsonb | yes | - |
| `alternates` | jsonb | yes | - |
| `key_cell_text` | text | yes | - |
| `updated_at` | timestamp with time zone | yes | - |
| `updated_by` | text | yes | - |
| `source_paper_pdf_index` | integer | yes | - |
| `options_are_diagrams` | boolean | yes | - |
| `explanation_source` | text | yes | - |
| `explanation_page` | text | yes | - |
| `answer_note` | text | yes | - |
| `answer_bullets_ar` | text | yes | - |
| `accepted_indices` | jsonb | yes | - |

### `question_bank_bak_20261221`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | yes | - |
| `subject` | text | yes | - |
| `topic` | text | yes | - |
| `level` | text | yes | - |
| `format` | text | yes | - |
| `question` | text | yes | - |
| `options` | jsonb | yes | - |
| `correct_index` | integer | yes | - |
| `model_answer` | text | yes | - |
| `scoring_points` | jsonb | yes | - |
| `explanation` | text | yes | - |
| `question_hash` | text | yes | - |
| `source` | text | yes | - |
| `created_at` | timestamp with time zone | yes | - |
| `stage` | text | yes | - |
| `year` | integer | yes | - |
| `source_url` | text | yes | - |
| `source_page` | integer | yes | - |
| `official_answer_missing` | boolean | yes | - |
| `style_sources` | jsonb | yes | - |
| `derived_index` | integer | yes | - |
| `derived_confidence` | text | yes | - |
| `derived_reason` | text | yes | - |
| `derived_at` | timestamp with time zone | yes | - |
| `derived_disputed` | boolean | yes | - |
| `derived_dispute_note` | text | yes | - |
| `derived_check_index` | integer | yes | - |
| `derived_agrees` | boolean | yes | - |
| `derived_check_model` | text | yes | - |
| `marks` | numeric | yes | - |
| `has_figure` | boolean | yes | - |
| `numeric_spec` | jsonb | yes | - |
| `answer_status` | text | yes | - |
| `lesson_key` | text | yes | - |
| `load_batch` | text | yes | - |
| `quality_flags` | jsonb | yes | - |
| `figures` | jsonb | yes | - |
| `text_before_repair` | jsonb | yes | - |
| `bank_row_id` | text | yes | - |
| `check_status` | text | yes | - |
| `check_note` | text | yes | - |
| `language` | text | yes | - |
| `paper_ref` | text | yes | - |
| `key_page` | integer | yes | - |
| `cross_confirmed_by` | text | yes | - |
| `cross_confirm_basis` | text | yes | - |
| `derivation` | text | yes | - |
| `key_file` | text | yes | - |
| `passage_id` | text | yes | - |
| `needs_figure` | boolean | yes | - |
| `printed_witness` | text | yes | - |
| `figure_flag_basis` | text | yes | - |
| `key_letter` | text | yes | - |
| `key_multi` | boolean | yes | - |
| `provenance_class` | text | yes | - |
| `moe_match` | text | yes | - |
| `figure_checked` | text | yes | - |
| `figure_provisional` | boolean | yes | - |
| `solution` | text | yes | - |
| `figure_note` | text | yes | - |
| `stem_latex` | text | yes | - |
| `options_latex` | jsonb | yes | - |
| `parts` | jsonb | yes | - |
| `printed_answer` | text | yes | - |
| `printed_key_conflict` | boolean | yes | - |
| `key_note` | text | yes | - |
| `figure_quarantined` | boolean | yes | - |
| `figure_quarantine_reason` | text | yes | - |
| `solution_status` | text | yes | - |
| `solution_raw` | text | yes | - |
| `book_page` | text | yes | - |
| `render_page` | integer | yes | - |
| `model_answer_source` | text | yes | - |
| `answer_confirmed` | boolean | yes | - |
| `row_state` | text | yes | - |
| `duplicate_group` | text | yes | - |
| `preferred` | boolean | yes | - |
| `hold_reason` | text | yes | - |
| `carries_question` | boolean | yes | - |
| `source_book` | text | yes | - |
| `conflict_verdict` | text | yes | - |
| `source_flag` | text | yes | - |
| `derived_runs` | jsonb | yes | - |
| `derived_agreement` | text | yes | - |
| `derived_abstained` | integer | yes | - |
| `evidence_span` | text | yes | - |
| `answer_origin` | text | yes | - |
| `audit_note` | text | yes | - |
| `supplement_source` | text | yes | - |
| `supplement_page` | text | yes | - |
| `supplement_item` | text | yes | - |
| `supplement_letter` | text | yes | - |
| `supplement_relation` | text | yes | - |
| `supplement_relation_note` | text | yes | - |
| `supplement_explanation_ar` | text | yes | - |
| `figure_description` | text | yes | - |
| `source_paper_url` | text | yes | - |
| `merged_from` | jsonb | yes | - |
| `alternates` | jsonb | yes | - |
| `key_cell_text` | text | yes | - |
| `updated_at` | timestamp with time zone | yes | - |
| `updated_by` | text | yes | - |
| `source_paper_pdf_index` | integer | yes | - |
| `options_are_diagrams` | boolean | yes | - |

### `question_grades`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `submission_id` | uuid | no | - |
| `question_number` | integer | no | - |
| `topic_tag` | text | yes | - |
| `max_mark` | numeric | no | - |
| `awarded_mark` | numeric | no | - |
| `is_correct` | boolean | no | - |
| `ai_comment` | text | yes | - |
| `bounding_box` | jsonb | yes | - |
| `page_index` | integer | no | 0 |

### `question_staging`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `subject` | text | no | - |
| `level` | text | yes | - |
| `stage` | text | yes | - |
| `lesson_key` | text | yes | - |
| `question` | text | no | - |
| `options` | jsonb | yes | '[]'::jsonb |
| `answer` | text | yes | - |
| `marks` | numeric | yes | - |
| `has_figure` | boolean | no | false |
| `source_file` | text | yes | - |
| `source_page` | integer | yes | - |
| `reader_a` | text | yes | - |
| `reader_b` | text | yes | - |
| `readers_agree` | boolean | yes | - |
| `status` | text | no | 'pending'::text |
| `note` | text | yes | - |
| `created_at` | timestamp with time zone | no | now() |
| `printed_number` | text | yes | - |
| `marks_source` | text | no | 'default'::text |
| `number_source` | text | no | 'read'::text |
| `raw_text` | text | yes | - |
| `repaired_text` | text | yes | - |
| `repair_counts` | jsonb | yes | - |
| `text_verdict` | text | yes | - |

### `quiz_answer_keys`

| column | type | null | default |
| --- | --- | --- | --- |
| `session_id` | uuid | no | - |
| `answer_key` | jsonb | no | - |

### `quiz_sessions`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `user_id` | uuid | no | - |
| `subject` | text | no | - |
| `topic` | text | yes | - |
| `language` | text | no | 'ar'::text |
| `difficulty` | text | no | 'medium'::text |
| `num_questions` | integer | no | - |
| `time_limit_minutes` | integer | yes | - |
| `status` | text | no | 'generating'::text |
| `questions` | jsonb | no | '[]'::jsonb |
| `answers` | jsonb | no | '{}'::jsonb |
| `score` | integer | yes | - |
| `started_at` | timestamp with time zone | yes | - |
| `finished_at` | timestamp with time zone | yes | - |
| `created_at` | timestamp with time zone | no | now() |
| `source` | text | no | 'ai'::text |

### `rate_limit_hits`

| column | type | null | default |
| --- | --- | --- | --- |
| `bucket` | text | no | - |
| `subject_key` | text | no | - |
| `window_start` | timestamp with time zone | no | - |
| `hits` | integer | no | 0 |

### `review_week_marks`

| column | type | null | default |
| --- | --- | --- | --- |
| `user_id` | uuid | no | - |
| `week_start` | date | no | - |
| `section_key` | text | no | - |
| `done_at` | timestamp with time zone | no | now() |

### `source_books`

| column | type | null | default |
| --- | --- | --- | --- |
| `name` | text | no | - |
| `kind` | text | no | 'commercial'::text |
| `serving` | boolean | no | true |
| `note` | text | yes | - |

### `student_exam_dates`

| column | type | null | default |
| --- | --- | --- | --- |
| `user_id` | uuid | no | - |
| `subject` | text | no | - |
| `exam_on` | date | no | - |
| `created_at` | timestamp with time zone | no | now() |

### `student_lessons`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `student_id` | uuid | no | - |
| `teacher_id` | uuid | no | - |
| `subject` | text | no | - |
| `teacher_name` | text | yes | - |
| `place` | text | yes | - |
| `weekday` | smallint | no | - |
| `starts_at` | time without time zone | no | - |
| `duration_minutes` | smallint | no | 60 |
| `is_active` | boolean | no | true |
| `created_at` | timestamp with time zone | no | now() |

### `student_materials`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `user_id` | uuid | no | - |
| `storage_path` | text | no | - |
| `text_path` | text | yes | - |
| `file_name` | text | no | - |
| `byte_size` | integer | no | - |
| `page_count` | integer | yes | - |
| `extracted_text` | text | yes | - |
| `text_truncated` | boolean | no | false |
| `text_state` | text | no | 'pending'::text |
| `summary` | text | yes | - |
| `created_at` | timestamp with time zone | no | now() |
| `content_hash` | text | yes | - |
| `style_sources` | jsonb | yes | - |

### `student_mistakes`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `user_id` | uuid | no | - |
| `subject` | text | no | - |
| `topic` | text | yes | - |
| `question` | text | no | - |
| `options` | jsonb | no | - |
| `correct_index` | integer | yes | - |
| `explanation` | text | no | ''::text |
| `times_wrong` | integer | no | 1 |
| `last_wrong_at` | timestamp with time zone | no | now() |
| `created_at` | timestamp with time zone | no | now() |
| `question_hash` | text | no | - |
| `times_right` | integer | no | 0 |
| `last_seen_at` | timestamp with time zone | no | now() |
| `format` | text | no | 'mcq'::text |
| `model_answer` | text | no | ''::text |
| `scoring_points` | jsonb | no | '[]'::jsonb |
| `answer_status` | text | yes | - |

### `student_profiles`

| column | type | null | default |
| --- | --- | --- | --- |
| `user_id` | uuid | no | - |
| `full_name` | text | no | - |
| `age` | integer | no | - |
| `study_language` | text | no | - |
| `subject_id` | uuid | yes | - |
| `whatsapp` | text | no | - |
| `country` | text | no | - |
| `created_at` | timestamp with time zone | no | now() |
| `system_id` | uuid | yes | - |
| `stage_id` | uuid | yes | - |
| `grade_id` | uuid | yes | - |
| `track_id` | uuid | yes | - |
| `plan` | text | no | 'free'::text |

### `student_summaries`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `user_id` | uuid | no | - |
| `subject` | text | no | - |
| `topic` | text | yes | - |
| `kind` | text | no | - |
| `source_kind` | text | no | - |
| `source_material_id` | uuid | yes | - |
| `source_label` | text | no | - |
| `content` | jsonb | no | - |
| `verified_quotes` | integer | no | 0 |
| `dropped_quotes` | integer | no | 0 |
| `created_at` | timestamp with time zone | no | now() |
| `source_short` | boolean | no | false |
| `style_sources` | jsonb | yes | - |

### `students`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `teacher_id` | uuid | no | - |
| `group_id` | uuid | yes | - |
| `student_code` | text | no | - |
| `name` | text | no | - |
| `student_phone` | text | yes | - |
| `parent_phone` | text | no | - |
| `is_active` | boolean | no | true |
| `created_at` | timestamp with time zone | no | now() |
| `portal_user_id` | uuid | yes | - |

### `study_plans`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `user_id` | uuid | no | - |
| `subject` | text | no | - |
| `exam_on` | date | no | - |
| `material_id` | uuid | yes | - |
| `days` | jsonb | no | '[]'::jsonb |
| `created_at` | timestamp with time zone | no | now() |

### `subject_grades`

| column | type | null | default |
| --- | --- | --- | --- |
| `subject_id` | uuid | no | - |
| `grade_id` | uuid | no | - |
| `track_id` | uuid | yes | - |

### `subjects`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `name` | text | no | - |
| `language` | text | no | 'ar'::text |
| `is_active` | boolean | no | true |
| `sort_order` | integer | no | 0 |
| `created_at` | timestamp with time zone | no | now() |
| `legacy` | boolean | no | false |

### `submissions`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `assessment_id` | uuid | no | - |
| `student_id` | uuid | no | - |
| `raw_files_urls` | jsonb | no | '[]'::jsonb |
| `graded_pdf_url` | text | yes | - |
| `status` | text | no | 'pending_ai'::text |
| `ai_score` | numeric | yes | - |
| `final_score` | numeric | yes | - |
| `ai_feedback_summary` | text | yes | - |
| `reviewed_by` | uuid | yes | - |
| `submitted_at` | timestamp with time zone | no | now() |
| `approved_at` | timestamp with time zone | yes | - |
| `essay_answer` | text | yes | - |

### `subscription_events`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `subscription_id` | uuid | yes | - |
| `teacher_id` | uuid | no | - |
| `actor_id` | uuid | yes | - |
| `event_type` | text | no | - |
| `from_status` | text | yes | - |
| `to_status` | text | yes | - |
| `note` | text | yes | - |
| `details` | jsonb | no | '{}'::jsonb |
| `created_at` | timestamp with time zone | no | now() |

### `subscriptions`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `teacher_id` | uuid | no | - |
| `plan_id` | uuid | no | - |
| `status` | text | no | - |
| `billing_cycle` | text | no | - |
| `starts_at` | timestamp with time zone | no | now() |
| `ends_at` | timestamp with time zone | yes | - |
| `trial_ends_at` | timestamp with time zone | yes | - |
| `price_paid` | numeric | no | 0 |
| `payment_method` | text | yes | - |
| `notes` | text | yes | - |
| `overrides` | jsonb | no | '{}'::jsonb |
| `granted_by` | uuid | yes | - |
| `created_at` | timestamp with time zone | no | now() |

### `support_tickets`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `teacher_id` | uuid | no | - |
| `subject` | text | no | - |
| `teacher_message` | text | no | - |
| `admin_reply` | text | yes | - |
| `status` | text | no | 'open'::text |
| `priority` | text | no | 'normal'::text |
| `assigned_to` | uuid | yes | - |
| `last_replied_at` | timestamp with time zone | yes | - |
| `resolved_at` | timestamp with time zone | yes | - |
| `created_at` | timestamp with time zone | no | now() |
| `updated_at` | timestamp with time zone | no | now() |

### `teacher_summaries`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `teacher_id` | uuid | no | - |
| `subject` | text | no | - |
| `topic` | text | no | - |
| `kind` | text | no | 'advanced'::text |
| `source_kind` | text | no | - |
| `source_label` | text | no | - |
| `content` | jsonb | no | - |
| `created_at` | timestamp with time zone | no | now() |
| `source_short` | boolean | no | false |
| `verified_quotes` | integer | no | 0 |
| `dropped_quotes` | integer | no | 0 |
| `style_sources` | jsonb | yes | - |

### `teacher_whatsapp_settings`

| column | type | null | default |
| --- | --- | --- | --- |
| `teacher_id` | uuid | no | - |
| `provider` | text | no | 'green_api'::text |
| `sender_phone` | text | yes | - |
| `ultramsg_instance_id` | text | yes | - |
| `ultramsg_token` | text | yes | - |
| `cloud_phone_number_id` | text | yes | - |
| `cloud_access_token` | text | yes | - |
| `is_enabled` | boolean | no | false |
| `updated_at` | timestamp with time zone | no | now() |
| `green_id_instance` | text | yes | - |
| `green_api_token` | text | yes | - |
| `green_api_url` | text | no | 'https://api.green-api.com'::text |
| `daily_limit` | integer | no | 300 |
| `min_delay_seconds` | integer | no | 4 |

### `teachers`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | - |
| `name` | text | no | - |
| `subject` | text | no | - |
| `phone` | text | no | - |
| `subscription_status` | text | no | 'trial'::text |
| `created_at` | timestamp with time zone | no | now() |
| `is_suspended` | boolean | no | false |
| `trial_ends_at` | timestamp with time zone | yes | - |
| `payment_number` | text | yes | - |
| `payment_wallet` | text | yes | - |
| `plan` | text | no | 'starter'::text |

### `usage_counters`

| column | type | null | default |
| --- | --- | --- | --- |
| `teacher_id` | uuid | no | - |
| `month` | date | no | - |
| `metric` | text | no | - |
| `value` | bigint | no | 0 |
| `updated_at` | timestamp with time zone | no | now() |

### `v_duplicate_option_rows`

| column | type | null | default |
| --- | --- | --- | --- |
| `bank_row_id` | text | yes | - |
| `subject` | text | yes | - |
| `source_book` | text | yes | - |
| `row_state` | text | yes | - |
| `accepted_indices` | jsonb | yes | - |
| `duplicate_groups` | bigint | yes | - |
| `options_in_duplicate_groups` | numeric | yes | - |

### `v_duplicate_option_rows_strict`

| column | type | null | default |
| --- | --- | --- | --- |
| `bank_row_id` | text | yes | - |
| `subject` | text | yes | - |
| `source_book` | text | yes | - |
| `row_state` | text | yes | - |
| `accepted_indices` | jsonb | yes | - |
| `txt` | text | yes | - |
| `cnt` | bigint | yes | - |

### `whatsapp_logs`

| column | type | null | default |
| --- | --- | --- | --- |
| `id` | uuid | no | gen_random_uuid() |
| `teacher_id` | uuid | no | - |
| `student_id` | uuid | yes | - |
| `recipient_phone` | text | no | - |
| `message_type` | text | no | - |
| `payload` | jsonb | no | '{}'::jsonb |
| `status` | text | no | 'queued'::text |
| `sent_at` | timestamp with time zone | yes | - |

## Row-level security policies

### schema `cron` (2)

| table | policy | command | roles |
| --- | --- | --- | --- |
| `job` | cron_job_policy | ALL | public |
| `job_run_details` | cron_job_run_details_policy | ALL | public |

### schema `public` (31)

| table | policy | command | roles |
| --- | --- | --- | --- |
| `assessments` | assessments_tenant | ALL | authenticated |
| `assistants` | assistants_owner_write | ALL | authenticated |
| `assistants` | assistants_select | SELECT | authenticated |
| `attendance` | attendance_tenant | ALL | authenticated |
| `content_processing_jobs` | content_jobs_own_read | SELECT | authenticated |
| `contest_consents` | contest_consents_own_insert | INSERT | authenticated |
| `contest_consents` | contest_consents_own_read | SELECT | authenticated |
| `contest_consents` | contest_consents_own_update | UPDATE | authenticated |
| `contest_participants` | contest_participants_own_read | SELECT | authenticated |
| `contest_participants` | contest_participants_own_update | UPDATE | authenticated |
| `contest_points_ledger` | contest_ledger_own_read | SELECT | authenticated |
| `contest_uploads` | contest_uploads_own_read | SELECT | authenticated |
| `contests` | contests_public_read | SELECT | anon,authenticated |
| `education_grades` | edu_grades_read | SELECT | anon,authenticated |
| `education_stages` | edu_stages_read | SELECT | anon,authenticated |
| `education_systems` | edu_systems_read | SELECT | anon,authenticated |
| `education_tracks` | edu_tracks_read | SELECT | anon,authenticated |
| `groups` | groups_tenant | ALL | authenticated |
| `payments` | payments_tenant | ALL | authenticated |
| `plans` | plans_public_active_select | SELECT | anon,authenticated |
| `question_grades` | question_grades_tenant | ALL | authenticated |
| `quiz_sessions` | quiz_sessions_own_select | SELECT | authenticated |
| `student_profiles` | student_profiles_own_select | SELECT | authenticated |
| `student_profiles` | student_profiles_own_update | UPDATE | authenticated |
| `students` | students_tenant | ALL | authenticated |
| `subject_grades` | subject_grades_read | SELECT | anon,authenticated |
| `subjects` | subjects_read_active | SELECT | anon,authenticated |
| `submissions` | submissions_tenant | ALL | authenticated |
| `teachers` | teachers_select | SELECT | authenticated |
| `teachers` | teachers_update_own | UPDATE | authenticated |
| `whatsapp_logs` | whatsapp_logs_tenant | ALL | authenticated |

### schema `storage` (6)

| table | policy | command | roles |
| --- | --- | --- | --- |
| `objects` | graded_pdfs_select | SELECT | authenticated |
| `objects` | mark_schemes_delete | DELETE | authenticated |
| `objects` | mark_schemes_insert | INSERT | authenticated |
| `objects` | mark_schemes_select | SELECT | authenticated |
| `objects` | mark_schemes_update | UPDATE | authenticated |
| `objects` | raw_submissions_select | SELECT | authenticated |

## Indexes (public)

| table | index | definition |
| --- | --- | --- |
| `account_entitlements` | `account_entitlements_kind_subject_id_key` | CREATE UNIQUE INDEX account_entitlements_kind_subject_id_key ON public.account_entitlements USING btree (kind, subject_id) |
| `account_entitlements` | `account_entitlements_pkey` | CREATE UNIQUE INDEX account_entitlements_pkey ON public.account_entitlements USING btree (id) |
| `admin_audit_log` | `admin_audit_log_action_created_idx` | CREATE INDEX admin_audit_log_action_created_idx ON public.admin_audit_log USING btree (action, created_at DESC) |
| `admin_audit_log` | `admin_audit_log_actor_created_idx` | CREATE INDEX admin_audit_log_actor_created_idx ON public.admin_audit_log USING btree (actor_id, created_at DESC) |
| `admin_audit_log` | `admin_audit_log_created_idx` | CREATE INDEX admin_audit_log_created_idx ON public.admin_audit_log USING btree (created_at DESC) |
| `admin_audit_log` | `admin_audit_log_entity_idx` | CREATE INDEX admin_audit_log_entity_idx ON public.admin_audit_log USING btree (entity_type, entity_id, created_at DESC) |
| `admin_audit_log` | `admin_audit_log_outcome_created_idx` | CREATE INDEX admin_audit_log_outcome_created_idx ON public.admin_audit_log USING btree (outcome, created_at DESC) |
| `admin_audit_log` | `admin_audit_log_pkey` | CREATE UNIQUE INDEX admin_audit_log_pkey ON public.admin_audit_log USING btree (id) |
| `ai_provider_log` | `ai_provider_log_pkey` | CREATE UNIQUE INDEX ai_provider_log_pkey ON public.ai_provider_log USING btree (id) |
| `assessment_attempts` | `assessment_attempts_assessment_idx` | CREATE INDEX assessment_attempts_assessment_idx ON public.assessment_attempts USING btree (assessment_id, submitted_at DESC) |
| `assessment_attempts` | `assessment_attempts_pkey` | CREATE UNIQUE INDEX assessment_attempts_pkey ON public.assessment_attempts USING btree (id) |
| `assessment_attempts` | `assessment_attempts_unique` | CREATE UNIQUE INDEX assessment_attempts_unique ON public.assessment_attempts USING btree (assessment_id, student_id) |
| `assessment_questions` | `assessment_questions_assessment_idx` | CREATE INDEX assessment_questions_assessment_idx ON public.assessment_questions USING btree (assessment_id, "position") |
| `assessment_questions` | `assessment_questions_pkey` | CREATE UNIQUE INDEX assessment_questions_pkey ON public.assessment_questions USING btree (id) |
| `assessment_questions` | `assessment_questions_unique` | CREATE UNIQUE INDEX assessment_questions_unique ON public.assessment_questions USING btree (assessment_id, "position") |
| `assessments` | `assessments_pkey` | CREATE UNIQUE INDEX assessments_pkey ON public.assessments USING btree (id) |
| `assessments` | `assessments_teacher_archived_created_idx` | CREATE INDEX assessments_teacher_archived_created_idx ON public.assessments USING btree (teacher_id, archived_at, created_at DESC) |
| `assessments` | `assessments_teacher_idx` | CREATE INDEX assessments_teacher_idx ON public.assessments USING btree (teacher_id, created_at DESC) |
| `assistants` | `assistants_email_key` | CREATE UNIQUE INDEX assistants_email_key ON public.assistants USING btree (email) |
| `assistants` | `assistants_pkey` | CREATE UNIQUE INDEX assistants_pkey ON public.assistants USING btree (id) |
| `assistants` | `assistants_teacher_idx` | CREATE INDEX assistants_teacher_idx ON public.assistants USING btree (teacher_id) |
| `attendance` | `attendance_pkey` | CREATE UNIQUE INDEX attendance_pkey ON public.attendance USING btree (id) |
| `attendance` | `attendance_teacher_date_idx` | CREATE INDEX attendance_teacher_date_idx ON public.attendance USING btree (teacher_id, session_date) |
| `attendance` | `attendance_unique_session` | CREATE UNIQUE INDEX attendance_unique_session ON public.attendance USING btree (student_id, session_date, COALESCE(group_id, '00000000-0000-0000-0000-000000000000'::uuid)) |
| `book_defects` | `book_defects_pkey` | CREATE UNIQUE INDEX book_defects_pkey ON public.book_defects USING btree (defect_id) |
| `broadcasts` | `broadcasts_live_window_idx` | CREATE INDEX broadcasts_live_window_idx ON public.broadcasts USING btree (status, starts_at, ends_at) |
| `broadcasts` | `broadcasts_pkey` | CREATE UNIQUE INDEX broadcasts_pkey ON public.broadcasts USING btree (id) |
| `broadcasts` | `broadcasts_plan_status_idx` | CREATE INDEX broadcasts_plan_status_idx ON public.broadcasts USING btree (plan_id, status, starts_at DESC) WHERE (plan_id IS NOT NULL) |
| `content_fingerprints` | `content_fingerprints_fingerprint_type_fingerprint_value_upl_key` | CREATE UNIQUE INDEX content_fingerprints_fingerprint_type_fingerprint_value_upl_key ON public.content_fingerprints USING btree (fingerprint_type, fingerprint_value, upload_id) |
| `content_fingerprints` | `content_fingerprints_lookup_idx` | CREATE INDEX content_fingerprints_lookup_idx ON public.content_fingerprints USING btree (fingerprint_type, fingerprint_value) |
| `content_fingerprints` | `content_fingerprints_pkey` | CREATE UNIQUE INDEX content_fingerprints_pkey ON public.content_fingerprints USING btree (id) |
| `content_processing_jobs` | `content_processing_jobs_pkey` | CREATE UNIQUE INDEX content_processing_jobs_pkey ON public.content_processing_jobs USING btree (id) |
| `content_processing_jobs` | `content_processing_jobs_queue_idx` | CREATE INDEX content_processing_jobs_queue_idx ON public.content_processing_jobs USING btree (job_status, run_after) |
| `content_processing_jobs` | `content_processing_jobs_upload_id_job_type_key` | CREATE UNIQUE INDEX content_processing_jobs_upload_id_job_type_key ON public.content_processing_jobs USING btree (upload_id, job_type) |
| `content_processing_jobs` | `content_processing_jobs_upload_idx` | CREATE INDEX content_processing_jobs_upload_idx ON public.content_processing_jobs USING btree (upload_id) |
| `content_review` | `content_review_pkey` | CREATE UNIQUE INDEX content_review_pkey ON public.content_review USING btree (id) |
| `content_review` | `content_review_upload_idx` | CREATE INDEX content_review_upload_idx ON public.content_review USING btree (upload_id, reviewed_at DESC) |
| `contest_consents` | `contest_consents_participant_id_consent_type_consent_versio_key` | CREATE UNIQUE INDEX contest_consents_participant_id_consent_type_consent_versio_key ON public.contest_consents USING btree (participant_id, consent_type, consent_version) |
| `contest_consents` | `contest_consents_participant_idx` | CREATE INDEX contest_consents_participant_idx ON public.contest_consents USING btree (participant_id, consent_type) |
| `contest_consents` | `contest_consents_pkey` | CREATE UNIQUE INDEX contest_consents_pkey ON public.contest_consents USING btree (id) |
| `contest_otp_challenges` | `contest_otp_challenges_pkey` | CREATE UNIQUE INDEX contest_otp_challenges_pkey ON public.contest_otp_challenges USING btree (id) |
| `contest_otp_challenges` | `contest_otp_open_idx` | CREATE INDEX contest_otp_open_idx ON public.contest_otp_challenges USING btree (participant_id) WHERE (consumed_at IS NULL) |
| `contest_otp_challenges` | `contest_otp_participant_idx` | CREATE INDEX contest_otp_participant_idx ON public.contest_otp_challenges USING btree (participant_id, created_at DESC) |
| `contest_participants` | `contest_participants_center_idx` | CREATE INDEX contest_participants_center_idx ON public.contest_participants USING btree (contest_id, center_id) |
| `contest_participants` | `contest_participants_contest_id_user_id_key` | CREATE UNIQUE INDEX contest_participants_contest_id_user_id_key ON public.contest_participants USING btree (contest_id, user_id) |
| `contest_participants` | `contest_participants_contest_idx` | CREATE INDEX contest_participants_contest_idx ON public.contest_participants USING btree (contest_id, participant_status) |
| `contest_participants` | `contest_participants_pkey` | CREATE UNIQUE INDEX contest_participants_pkey ON public.contest_participants USING btree (id) |
| `contest_participants` | `contest_participants_user_idx` | CREATE INDEX contest_participants_user_idx ON public.contest_participants USING btree (user_id) |
| `contest_point_rules` | `contest_point_rules_pkey` | CREATE UNIQUE INDEX contest_point_rules_pkey ON public.contest_point_rules USING btree (id) |
| `contest_point_rules` | `contest_point_rules_unique` | CREATE UNIQUE INDEX contest_point_rules_unique ON public.contest_point_rules USING btree (COALESCE(contest_id, '00000000-0000-0000-0000-000000000000'::uuid), rule_key) |
| `contest_points_ledger` | `contest_ledger_contest_idx` | CREATE INDEX contest_ledger_contest_idx ON public.contest_points_ledger USING btree (contest_id, created_at DESC) |
| `contest_points_ledger` | `contest_ledger_participant_idx` | CREATE INDEX contest_ledger_participant_idx ON public.contest_points_ledger USING btree (participant_id, created_at DESC) |
| `contest_points_ledger` | `contest_ledger_unique_event` | CREATE UNIQUE INDEX contest_ledger_unique_event ON public.contest_points_ledger USING btree (upload_id, event_type) WHERE (upload_id IS NOT NULL) |
| `contest_points_ledger` | `contest_points_ledger_pkey` | CREATE UNIQUE INDEX contest_points_ledger_pkey ON public.contest_points_ledger USING btree (id) |
| `contest_staff` | `contest_staff_pkey` | CREATE UNIQUE INDEX contest_staff_pkey ON public.contest_staff USING btree (user_id, role) |
| `contest_uploads` | `contest_uploads_contest_status_idx` | CREATE INDEX contest_uploads_contest_status_idx ON public.contest_uploads USING btree (contest_id, review_status, created_at DESC) |
| `contest_uploads` | `contest_uploads_hash_idx` | CREATE INDEX contest_uploads_hash_idx ON public.contest_uploads USING btree (sha256_hash) |
| `contest_uploads` | `contest_uploads_participant_id_sha256_hash_key` | CREATE UNIQUE INDEX contest_uploads_participant_id_sha256_hash_key ON public.contest_uploads USING btree (participant_id, sha256_hash) |
| `contest_uploads` | `contest_uploads_participant_idx` | CREATE INDEX contest_uploads_participant_idx ON public.contest_uploads USING btree (participant_id, created_at DESC) |
| `contest_uploads` | `contest_uploads_pkey` | CREATE UNIQUE INDEX contest_uploads_pkey ON public.contest_uploads USING btree (id) |
| `contest_uploads` | `contest_uploads_processing_idx` | CREATE INDEX contest_uploads_processing_idx ON public.contest_uploads USING btree (processing_status) |
| `contests` | `contests_pkey` | CREATE UNIQUE INDEX contests_pkey ON public.contests USING btree (id) |
| `contests` | `contests_slug_key` | CREATE UNIQUE INDEX contests_slug_key ON public.contests USING btree (slug) |
| `contests` | `contests_status_idx` | CREATE INDEX contests_status_idx ON public.contests USING btree (status, starts_at DESC) |
| `education_grades` | `education_grades_pkey` | CREATE UNIQUE INDEX education_grades_pkey ON public.education_grades USING btree (id) |
| `education_grades` | `education_grades_stage_id_name_key` | CREATE UNIQUE INDEX education_grades_stage_id_name_key ON public.education_grades USING btree (stage_id, name) |
| `education_stages` | `education_stages_pkey` | CREATE UNIQUE INDEX education_stages_pkey ON public.education_stages USING btree (id) |
| `education_stages` | `education_stages_system_id_name_key` | CREATE UNIQUE INDEX education_stages_system_id_name_key ON public.education_stages USING btree (system_id, name) |
| `education_systems` | `education_systems_country_name_key` | CREATE UNIQUE INDEX education_systems_country_name_key ON public.education_systems USING btree (country, name) |
| `education_systems` | `education_systems_pkey` | CREATE UNIQUE INDEX education_systems_pkey ON public.education_systems USING btree (id) |
| `education_tracks` | `education_tracks_grade_id_name_key` | CREATE UNIQUE INDEX education_tracks_grade_id_name_key ON public.education_tracks USING btree (grade_id, name) |
| `education_tracks` | `education_tracks_pkey` | CREATE UNIQUE INDEX education_tracks_pkey ON public.education_tracks USING btree (id) |
| `enrollment_requests` | `enrollment_requests_pkey` | CREATE UNIQUE INDEX enrollment_requests_pkey ON public.enrollment_requests USING btree (id) |
| `enrollment_requests` | `enrollment_requests_teacher_idx` | CREATE INDEX enrollment_requests_teacher_idx ON public.enrollment_requests USING btree (teacher_id, status) |
| `exam_rounds` | `exam_rounds_pkey` | CREATE UNIQUE INDEX exam_rounds_pkey ON public.exam_rounds USING btree (id) |
| `exam_rounds` | `exam_rounds_user_idx` | CREATE INDEX exam_rounds_user_idx ON public.exam_rounds USING btree (user_id, created_at DESC) |
| `external_book_chunks` | `external_book_chunks_book_id_chunk_index_key` | CREATE UNIQUE INDEX external_book_chunks_book_id_chunk_index_key ON public.external_book_chunks USING btree (book_id, chunk_index) |
| `external_book_chunks` | `external_book_chunks_book_idx` | CREATE INDEX external_book_chunks_book_idx ON public.external_book_chunks USING btree (book_id) |
| `external_book_chunks` | `external_book_chunks_fts_idx` | CREATE INDEX external_book_chunks_fts_idx ON public.external_book_chunks USING gin (fts) |
| `external_book_chunks` | `external_book_chunks_pkey` | CREATE UNIQUE INDEX external_book_chunks_pkey ON public.external_book_chunks USING btree (id) |
| `external_books` | `external_books_pkey` | CREATE UNIQUE INDEX external_books_pkey ON public.external_books USING btree (id) |
| `external_books` | `external_books_tags_idx` | CREATE INDEX external_books_tags_idx ON public.external_books USING btree (stage_id, grade_id, subject_id, book_type) |
| `group_invites` | `group_invites_pkey` | CREATE UNIQUE INDEX group_invites_pkey ON public.group_invites USING btree (id) |
| `group_invites` | `group_invites_token_key` | CREATE UNIQUE INDEX group_invites_token_key ON public.group_invites USING btree (token) |
| `groups` | `groups_pkey` | CREATE UNIQUE INDEX groups_pkey ON public.groups USING btree (id) |
| `groups` | `groups_teacher_idx` | CREATE INDEX groups_teacher_idx ON public.groups USING btree (teacher_id) |
| `library_books` | `library_books_pkey` | CREATE UNIQUE INDEX library_books_pkey ON public.library_books USING btree (id) |
| `library_books` | `library_books_stage_grade_idx` | CREATE INDEX library_books_stage_grade_idx ON public.library_books USING btree (stage_id, grade_id, subject) |
| `library_books` | `library_books_url_key` | CREATE UNIQUE INDEX library_books_url_key ON public.library_books USING btree (url) |
| `library_indexes` | `library_indexes_pkey` | CREATE UNIQUE INDEX library_indexes_pkey ON public.library_indexes USING btree (id) |
| `library_indexes` | `library_indexes_section_key` | CREATE UNIQUE INDEX library_indexes_section_key ON public.library_indexes USING btree (section) |
| `login_attempts` | `login_attempts_pair_recent_idx` | CREATE INDEX login_attempts_pair_recent_idx ON public.login_attempts USING btree (ip_address, email_fingerprint, attempted_at DESC) WHERE (attempt_type = 'failure'::text) |
| `login_attempts` | `login_attempts_pending_pair_idx` | CREATE INDEX login_attempts_pending_pair_idx ON public.login_attempts USING btree (ip_address, email_fingerprint, attempted_at DESC) WHERE (attempt_type = ANY (ARRAY['pending'::text, 'failure'::text])) |
| `login_attempts` | `login_attempts_pkey` | CREATE UNIQUE INDEX login_attempts_pkey ON public.login_attempts USING btree (id) |
| `login_attempts` | `login_attempts_recent_idx` | CREATE INDEX login_attempts_recent_idx ON public.login_attempts USING btree (attempted_at DESC) |
| `ministry_practice_answers` | `ministry_practice_answers_pkey` | CREATE UNIQUE INDEX ministry_practice_answers_pkey ON public.ministry_practice_answers USING btree (id) |
| `ministry_practice_answers` | `ministry_practice_answers_user_idx` | CREATE INDEX ministry_practice_answers_user_idx ON public.ministry_practice_answers USING btree (user_id, created_at DESC) |
| `notification_reads` | `notification_reads_pkey` | CREATE UNIQUE INDEX notification_reads_pkey ON public.notification_reads USING btree (notification_id, user_id) |
| `notification_reads` | `notification_reads_user_idx` | CREATE INDEX notification_reads_user_idx ON public.notification_reads USING btree (user_id) |
| `notifications` | `notifications_dedupe_key` | CREATE UNIQUE INDEX notifications_dedupe_key ON public.notifications USING btree (dedupe_key) WHERE (dedupe_key IS NOT NULL) |
| `notifications` | `notifications_pkey` | CREATE UNIQUE INDEX notifications_pkey ON public.notifications USING btree (id) |
| `notifications` | `notifications_teacher_created_idx` | CREATE INDEX notifications_teacher_created_idx ON public.notifications USING btree (teacher_id, created_at DESC) |
| `passages` | `passages_pkey` | CREATE UNIQUE INDEX passages_pkey ON public.passages USING btree (id) |
| `payments` | `payments_pkey` | CREATE UNIQUE INDEX payments_pkey ON public.payments USING btree (id) |
| `payments` | `payments_portal_user_idx` | CREATE INDEX payments_portal_user_idx ON public.payments USING btree (portal_user_id, requested_at DESC NULLS LAST) |
| `payments` | `payments_student_id_month_key` | CREATE UNIQUE INDEX payments_student_id_month_key ON public.payments USING btree (student_id, month) |
| `payments` | `payments_teacher_month_idx` | CREATE INDEX payments_teacher_month_idx ON public.payments USING btree (teacher_id, month) |
| `payments` | `payments_teacher_request_idx` | CREATE INDEX payments_teacher_request_idx ON public.payments USING btree (teacher_id, requested_at DESC NULLS LAST) |
| `plans` | `plans_active_public_order_idx` | CREATE INDEX plans_active_public_order_idx ON public.plans USING btree (is_active, is_public, sort_order) |
| `plans` | `plans_pkey` | CREATE UNIQUE INDEX plans_pkey ON public.plans USING btree (id) |
| `platform_admins` | `platform_admins_pkey` | CREATE UNIQUE INDEX platform_admins_pkey ON public.platform_admins USING btree (user_id) |
| `platform_settings` | `platform_settings_pkey` | CREATE UNIQUE INDEX platform_settings_pkey ON public.platform_settings USING btree (id) |
| `push_subscriptions` | `push_subscriptions_endpoint_key` | CREATE UNIQUE INDEX push_subscriptions_endpoint_key ON public.push_subscriptions USING btree (endpoint) |
| `push_subscriptions` | `push_subscriptions_pkey` | CREATE UNIQUE INDEX push_subscriptions_pkey ON public.push_subscriptions USING btree (id) |
| `question_bank` | `question_bank_bank_row_id_key` | CREATE UNIQUE INDEX question_bank_bank_row_id_key ON public.question_bank USING btree (bank_row_id) |
| `question_bank` | `question_bank_derive_pending_idx` | CREATE INDEX question_bank_derive_pending_idx ON public.question_bank USING btree (subject, id) WHERE ((correct_index IS NULL) AND (derived_agreement IS NULL)) |
| `question_bank` | `question_bank_origin_idx` | CREATE INDEX question_bank_origin_idx ON public.question_bank USING btree (answer_origin) |
| `question_bank` | `question_bank_passage_id_idx` | CREATE INDEX question_bank_passage_id_idx ON public.question_bank USING btree (passage_id) |
| `question_bank` | `question_bank_pkey` | CREATE UNIQUE INDEX question_bank_pkey ON public.question_bank USING btree (id) |
| `question_bank` | `question_bank_question_hash_key` | CREATE UNIQUE INDEX question_bank_question_hash_key ON public.question_bank USING btree (question_hash) |
| `question_bank` | `question_bank_stage_idx` | CREATE INDEX question_bank_stage_idx ON public.question_bank USING btree (stage, subject, year) |
| `question_bank` | `question_bank_subject_idx` | CREATE INDEX question_bank_subject_idx ON public.question_bank USING btree (subject, level) |
| `question_grades` | `question_grades_pkey` | CREATE UNIQUE INDEX question_grades_pkey ON public.question_grades USING btree (id) |
| `question_grades` | `question_grades_submission_id_question_number_key` | CREATE UNIQUE INDEX question_grades_submission_id_question_number_key ON public.question_grades USING btree (submission_id, question_number) |
| `question_grades` | `question_grades_submission_idx` | CREATE INDEX question_grades_submission_idx ON public.question_grades USING btree (submission_id) |
| `question_staging` | `question_staging_pkey` | CREATE UNIQUE INDEX question_staging_pkey ON public.question_staging USING btree (id) |
| `quiz_answer_keys` | `quiz_answer_keys_pkey` | CREATE UNIQUE INDEX quiz_answer_keys_pkey ON public.quiz_answer_keys USING btree (session_id) |
| `quiz_sessions` | `quiz_sessions_pkey` | CREATE UNIQUE INDEX quiz_sessions_pkey ON public.quiz_sessions USING btree (id) |
| `quiz_sessions` | `quiz_sessions_user_idx` | CREATE INDEX quiz_sessions_user_idx ON public.quiz_sessions USING btree (user_id, created_at DESC) |
| `rate_limit_hits` | `rate_limit_hits_pkey` | CREATE UNIQUE INDEX rate_limit_hits_pkey ON public.rate_limit_hits USING btree (bucket, subject_key, window_start) |
| `rate_limit_hits` | `rate_limit_hits_window_idx` | CREATE INDEX rate_limit_hits_window_idx ON public.rate_limit_hits USING btree (window_start) |
| `review_week_marks` | `review_week_marks_pkey` | CREATE UNIQUE INDEX review_week_marks_pkey ON public.review_week_marks USING btree (user_id, week_start, section_key) |
| `source_books` | `source_books_pkey` | CREATE UNIQUE INDEX source_books_pkey ON public.source_books USING btree (name) |
| `student_exam_dates` | `student_exam_dates_due_idx` | CREATE INDEX student_exam_dates_due_idx ON public.student_exam_dates USING btree (user_id, exam_on) |
| `student_exam_dates` | `student_exam_dates_pkey` | CREATE UNIQUE INDEX student_exam_dates_pkey ON public.student_exam_dates USING btree (user_id, subject, exam_on) |
| `student_lessons` | `student_lessons_pkey` | CREATE UNIQUE INDEX student_lessons_pkey ON public.student_lessons USING btree (id) |
| `student_lessons` | `student_lessons_student_idx` | CREATE INDEX student_lessons_student_idx ON public.student_lessons USING btree (student_id, weekday) |
| `student_materials` | `student_materials_pkey` | CREATE UNIQUE INDEX student_materials_pkey ON public.student_materials USING btree (id) |
| `student_materials` | `student_materials_user_hash_key` | CREATE UNIQUE INDEX student_materials_user_hash_key ON public.student_materials USING btree (user_id, content_hash) WHERE (content_hash IS NOT NULL) |
| `student_materials` | `student_materials_user_idx` | CREATE INDEX student_materials_user_idx ON public.student_materials USING btree (user_id, created_at DESC) |
| `student_mistakes` | `student_mistakes_due_idx` | CREATE INDEX student_mistakes_due_idx ON public.student_mistakes USING btree (user_id, last_seen_at) |
| `student_mistakes` | `student_mistakes_pkey` | CREATE UNIQUE INDEX student_mistakes_pkey ON public.student_mistakes USING btree (id) |
| `student_mistakes` | `student_mistakes_user_id_question_hash_key` | CREATE UNIQUE INDEX student_mistakes_user_id_question_hash_key ON public.student_mistakes USING btree (user_id, question_hash) |
| `student_mistakes` | `student_mistakes_user_idx` | CREATE INDEX student_mistakes_user_idx ON public.student_mistakes USING btree (user_id, subject, last_wrong_at DESC) |
| `student_profiles` | `student_profiles_pkey` | CREATE UNIQUE INDEX student_profiles_pkey ON public.student_profiles USING btree (user_id) |
| `student_summaries` | `student_summaries_pkey` | CREATE UNIQUE INDEX student_summaries_pkey ON public.student_summaries USING btree (id) |
| `student_summaries` | `student_summaries_user_idx` | CREATE INDEX student_summaries_user_idx ON public.student_summaries USING btree (user_id, created_at DESC) |
| `students` | `students_group_idx` | CREATE INDEX students_group_idx ON public.students USING btree (group_id) |
| `students` | `students_pkey` | CREATE UNIQUE INDEX students_pkey ON public.students USING btree (id) |
| `students` | `students_portal_user_idx` | CREATE INDEX students_portal_user_idx ON public.students USING btree (portal_user_id) |
| `students` | `students_student_code_key` | CREATE UNIQUE INDEX students_student_code_key ON public.students USING btree (student_code) |
| `students` | `students_teacher_idx` | CREATE INDEX students_teacher_idx ON public.students USING btree (teacher_id) |
| `study_plans` | `study_plans_pkey` | CREATE UNIQUE INDEX study_plans_pkey ON public.study_plans USING btree (id) |
| `study_plans` | `study_plans_user_idx` | CREATE INDEX study_plans_user_idx ON public.study_plans USING btree (user_id, created_at DESC) |
| `subject_grades` | `subject_grades_unique` | CREATE UNIQUE INDEX subject_grades_unique ON public.subject_grades USING btree (subject_id, grade_id, COALESCE(track_id, '00000000-0000-0000-0000-000000000000'::uuid)) |
| `subjects` | `subjects_name_language_key` | CREATE UNIQUE INDEX subjects_name_language_key ON public.subjects USING btree (name, language) |
| `subjects` | `subjects_pkey` | CREATE UNIQUE INDEX subjects_pkey ON public.subjects USING btree (id) |
| `submissions` | `submissions_assessment_id_student_id_key` | CREATE UNIQUE INDEX submissions_assessment_id_student_id_key ON public.submissions USING btree (assessment_id, student_id) |
| `submissions` | `submissions_assessment_idx` | CREATE INDEX submissions_assessment_idx ON public.submissions USING btree (assessment_id, status) |
| `submissions` | `submissions_pkey` | CREATE UNIQUE INDEX submissions_pkey ON public.submissions USING btree (id) |
| `submissions` | `submissions_student_idx` | CREATE INDEX submissions_student_idx ON public.submissions USING btree (student_id) |
| `subscription_events` | `subscription_events_created_idx` | CREATE INDEX subscription_events_created_idx ON public.subscription_events USING btree (created_at DESC) |
| `subscription_events` | `subscription_events_pkey` | CREATE UNIQUE INDEX subscription_events_pkey ON public.subscription_events USING btree (id) |
| `subscription_events` | `subscription_events_teacher_created_idx` | CREATE INDEX subscription_events_teacher_created_idx ON public.subscription_events USING btree (teacher_id, created_at DESC) |
| `subscriptions` | `subscriptions_pkey` | CREATE UNIQUE INDEX subscriptions_pkey ON public.subscriptions USING btree (id) |
| `subscriptions` | `subscriptions_status_end_idx` | CREATE INDEX subscriptions_status_end_idx ON public.subscriptions USING btree (status, ends_at) |
| `subscriptions` | `subscriptions_teacher_started_idx` | CREATE INDEX subscriptions_teacher_started_idx ON public.subscriptions USING btree (teacher_id, starts_at DESC, created_at DESC) |
| `support_tickets` | `support_tickets_assignee_status_idx` | CREATE INDEX support_tickets_assignee_status_idx ON public.support_tickets USING btree (assigned_to, status, updated_at DESC) |
| `support_tickets` | `support_tickets_pkey` | CREATE UNIQUE INDEX support_tickets_pkey ON public.support_tickets USING btree (id) |
| `support_tickets` | `support_tickets_status_created_idx` | CREATE INDEX support_tickets_status_created_idx ON public.support_tickets USING btree (status, created_at DESC) |
| `support_tickets` | `support_tickets_teacher_created_idx` | CREATE INDEX support_tickets_teacher_created_idx ON public.support_tickets USING btree (teacher_id, created_at DESC) |
| `teacher_summaries` | `teacher_summaries_pkey` | CREATE UNIQUE INDEX teacher_summaries_pkey ON public.teacher_summaries USING btree (id) |
| `teacher_summaries` | `teacher_summaries_teacher_idx` | CREATE INDEX teacher_summaries_teacher_idx ON public.teacher_summaries USING btree (teacher_id, created_at DESC) |
| `teacher_whatsapp_settings` | `teacher_whatsapp_settings_pkey` | CREATE UNIQUE INDEX teacher_whatsapp_settings_pkey ON public.teacher_whatsapp_settings USING btree (teacher_id) |
| `teachers` | `teachers_phone_key` | CREATE UNIQUE INDEX teachers_phone_key ON public.teachers USING btree (phone) |
| `teachers` | `teachers_pkey` | CREATE UNIQUE INDEX teachers_pkey ON public.teachers USING btree (id) |
| `usage_counters` | `usage_counters_month_metric_idx` | CREATE INDEX usage_counters_month_metric_idx ON public.usage_counters USING btree (month DESC, metric) |
| `usage_counters` | `usage_counters_pkey` | CREATE UNIQUE INDEX usage_counters_pkey ON public.usage_counters USING btree (teacher_id, month, metric) |
| `whatsapp_logs` | `whatsapp_logs_pkey` | CREATE UNIQUE INDEX whatsapp_logs_pkey ON public.whatsapp_logs USING btree (id) |
| `whatsapp_logs` | `whatsapp_logs_teacher_idx` | CREATE INDEX whatsapp_logs_teacher_idx ON public.whatsapp_logs USING btree (teacher_id, sent_at DESC) |

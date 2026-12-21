-- سجل حكم الفحص لكل سؤال اتولّد (21 ديسمبر 2026)
--
-- السبب: «مفيش حكم» بقى يعني «مش بيتطبع»، لكن مفيش أي سجل يقول كام سؤال طلع
-- من غير حكم. من غير الجدول ده الإصلاح مش قابل للقياس: مش عارفين لو شغال،
-- ومش هنعرف بعد أسبوع.
--
-- صف لكل سؤال، مش تجميعة: التجميعة بتقول «١٢ من ٢٧ مش متحققين» ومش بتقول
-- أنهي ١٢ - وده اللي بيتصلّح.

create table if not exists exam_check_log (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  feature text not null default 'exam_generation',
  model_used text,
  model_label text,
  question_number integer,
  -- verified | unverifiable | no_verdict | needs_review | ok | unchecked
  verdict text not null,
  note text
);

create index if not exists exam_check_log_created_idx on exam_check_log (created_at desc);
create index if not exists exam_check_log_verdict_idx on exam_check_log (verdict, created_at desc);

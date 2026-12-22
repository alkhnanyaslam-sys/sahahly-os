-- 055: مناهج متعددة الصفوف والأنظمة (عام + بكالوريا) — additive فقط.
-- لا حذف ولا إعادة تصنيف للبيانات القديمة. غير المؤكد رسميًا = draft.
-- المصدر الرسمي: docs/curriculum-official-research.md (moe.gov.eg).

create table if not exists public.academic_years (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  starts_at date, ends_at date,
  is_current boolean not null default false,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  created_at timestamptz not null default now()
);
create table if not exists public.academic_terms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null, sort_order int not null default 0
);
insert into public.academic_terms(code,name,sort_order) values
 ('term1','الفصل الدراسي الأول',1),('term2','الفصل الدراسي الثاني',2),('full_year','العام كاملًا',3)
on conflict (code) do nothing;
insert into public.academic_years(code,is_current,status) values
 ('2025/2026',false,'published'),('2026/2027',true,'published'),('2027/2028',false,'draft')
on conflict (code) do nothing;

create table if not exists public.curricula (
  id uuid primary key default gen_random_uuid(),
  system_id uuid not null references public.education_systems(id) on delete restrict,
  grade_id uuid not null references public.education_grades(id) on delete restrict,
  track_id uuid references public.education_tracks(id) on delete restrict,
  academic_year_id uuid not null references public.academic_years(id) on delete restrict,
  name text not null, version int not null default 1,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  source_note text, source_url text,
  published_at timestamptz, published_by uuid,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index if not exists curricula_unique_idx on public.curricula
 (system_id,grade_id,coalesce(track_id,'00000000-0000-0000-0000-000000000000'::uuid),academic_year_id,version);

create table if not exists public.curriculum_subjects (
  id uuid primary key default gen_random_uuid(),
  curriculum_id uuid not null references public.curricula(id) on delete restrict,
  subject_id uuid not null references public.subjects(id) on delete restrict,
  term_id uuid references public.academic_terms(id) on delete restrict,
  requirement text not null default 'core' check (requirement in ('core','elective','outside_total','pass_fail')),
  choice_group text, total_marks numeric, sort_order int not null default 0,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  unique(curriculum_id,subject_id,term_id)
);
create table if not exists public.curriculum_nodes (
  id uuid primary key default gen_random_uuid(),
  curriculum_subject_id uuid not null references public.curriculum_subjects(id) on delete restrict,
  parent_id uuid references public.curriculum_nodes(id) on delete restrict,
  node_type text not null check (node_type in ('unit','chapter','lesson')),
  title text not null, code text, sort_order int not null default 0,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  created_at timestamptz not null default now()
);
create table if not exists public.curriculum_skills (
  id uuid primary key default gen_random_uuid(),
  curriculum_subject_id uuid not null references public.curriculum_subjects(id) on delete restrict,
  node_id uuid references public.curriculum_nodes(id) on delete restrict,
  code text, title text not null, bloom_level text,
  status text not null default 'draft' check (status in ('draft','published','archived'))
);
create table if not exists public.learning_outcomes (
  id uuid primary key default gen_random_uuid(),
  node_id uuid not null references public.curriculum_nodes(id) on delete restrict,
  skill_id uuid references public.curriculum_skills(id) on delete restrict,
  statement text not null,
  status text not null default 'draft' check (status in ('draft','published','archived'))
);
create table if not exists public.curriculum_node_aliases (
  id uuid primary key default gen_random_uuid(),
  node_id uuid not null references public.curriculum_nodes(id) on delete restrict,
  alias_normalized text not null, source text,
  unique(node_id,alias_normalized)
);
-- ربط الأسئلة بالمنهج طبقة إضافية؛ question_bank نفسه لا يُمس.
create table if not exists public.question_curriculum_links (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null,
  curriculum_subject_id uuid not null references public.curriculum_subjects(id) on delete restrict,
  node_id uuid references public.curriculum_nodes(id) on delete restrict,
  skill_id uuid references public.curriculum_skills(id) on delete restrict,
  outcome_id uuid references public.learning_outcomes(id) on delete restrict,
  difficulty_override text, cognitive_level text,
  link_status text not null default 'suggested' check (link_status in ('suggested','confirmed','rejected')),
  evidence jsonb not null default '{}'::jsonb, confidence numeric,
  created_by uuid, reviewed_by uuid, reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists qcl_confirmed_unique on public.question_curriculum_links(question_id,curriculum_subject_id) where link_status='confirmed';
create index if not exists qcl_node_idx on public.question_curriculum_links(node_id,link_status,question_id);
create index if not exists qcl_question_idx on public.question_curriculum_links(question_id);
create index if not exists cnodes_tree_idx on public.curriculum_nodes(curriculum_subject_id,parent_id,sort_order,id);

alter table public.student_profiles
  add column if not exists curriculum_id uuid references public.curricula(id) on delete set null,
  add column if not exists academic_year_id uuid references public.academic_years(id) on delete set null,
  add column if not exists current_term text check (current_term in ('term1','term2','full_year'));
alter table public.groups
  add column if not exists curriculum_id uuid references public.curricula(id) on delete set null,
  add column if not exists grade_id uuid references public.education_grades(id) on delete set null,
  add column if not exists track_id uuid references public.education_tracks(id) on delete set null,
  add column if not exists subject_id uuid references public.subjects(id) on delete set null;

-- نظام البكالوريا كبيانات منفصلة، مسودة حتى اعتماد المواد التخصصية كاملة.
insert into public.education_systems(country,name,sort_order,is_active)
values ('مصر','البكالوريا المصرية',2,true)
on conflict (country,name) do nothing;
insert into public.education_stages(system_id,name,sort_order)
select id,'الثانوية',3 from public.education_systems where country='مصر' and name='البكالوريا المصرية'
on conflict (system_id,name) do nothing;
insert into public.education_grades(stage_id,name,sort_order,has_tracks)
select st.id,g.name,g.ord,g.tracks from public.education_stages st
join public.education_systems sy on sy.id=st.system_id and sy.name='البكالوريا المصرية'
join (values ('الصف الأول الثانوي',1,false),('الصف الثاني الثانوي',2,true),('الصف الثالث الثانوي',3,true)) g(name,ord,tracks) on true
where st.name='الثانوية'
on conflict (stage_id,name) do nothing;
insert into public.education_tracks(grade_id,name,sort_order)
select gr.id,t.name,t.ord from public.education_grades gr
join public.education_stages st on st.id=gr.stage_id
join public.education_systems sy on sy.id=st.system_id and sy.name='البكالوريا المصرية'
join (values ('الطب وعلوم الحياة',1),('الهندسة وعلوم الحاسب',2),('الأعمال',3),('الآداب والفنون',4)) t(name,ord) on true
where gr.has_tracks
on conflict (grade_id,name) do nothing;

alter table public.academic_years enable row level security;
alter table public.academic_terms enable row level security;
alter table public.curricula enable row level security;
alter table public.curriculum_subjects enable row level security;
alter table public.curriculum_nodes enable row level security;
alter table public.curriculum_skills enable row level security;
alter table public.learning_outcomes enable row level security;
alter table public.curriculum_node_aliases enable row level security;
alter table public.question_curriculum_links enable row level security;
-- الطالب يقرأ المنشور فقط؛ الكتابة والمسودات عبر service role/لوحة المالك.
drop policy if exists curricula_read_published on public.curricula;
create policy curricula_read_published on public.curricula for select to anon,authenticated using (status='published');
drop policy if exists curriculum_subjects_read_published on public.curriculum_subjects;
create policy curriculum_subjects_read_published on public.curriculum_subjects for select to anon,authenticated using (status='published');
drop policy if exists curriculum_nodes_read_published on public.curriculum_nodes;
create policy curriculum_nodes_read_published on public.curriculum_nodes for select to anon,authenticated using (status='published');
drop policy if exists academic_years_read on public.academic_years;
create policy academic_years_read on public.academic_years for select to anon,authenticated using (status='published');
drop policy if exists academic_terms_read on public.academic_terms;
create policy academic_terms_read on public.academic_terms for select to anon,authenticated using (true);

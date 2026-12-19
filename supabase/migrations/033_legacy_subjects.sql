-- مواد النظام السابق: الاقتصاد والجيولوجيا موجودة في أوراق وزارية حقيقية،
-- فبتفضل مواد في البنك بس مش معروضة على طالب جديد في التسجيل.
-- العرض في التسجيل بيتفلتر بـ is_active، والربط بالصفوف بيتحفظ في subject_grades.

alter table subjects add column if not exists legacy boolean not null default false;

insert into subjects (name, language, is_active, sort_order, legacy)
values ('الاقتصاد', 'ar', false, 900, true), ('الجيولوجيا', 'ar', false, 901, true)
on conflict do nothing;

-- الربط: الاقتصاد مع تالتة ثانوي أدبي، والجيولوجيا مع تالتة ثانوي علمي.
insert into subject_grades (subject_id, grade_id, track_id)
select s.id, g.id, t.id
from subjects s, education_grades g, education_tracks t
where s.name = 'الاقتصاد' and g.name = 'الصف الثالث الثانوي' and t.name = 'أدبي'
  and t.id in (select track_id from subject_grades where grade_id = g.id and track_id is not null)
on conflict do nothing;

insert into subject_grades (subject_id, grade_id, track_id)
select s.id, g.id, t.id
from subjects s, education_grades g, education_tracks t
where s.name = 'الجيولوجيا' and g.name = 'الصف الثالث الثانوي' and t.name = 'علمي'
  and t.id in (select track_id from subject_grades where grade_id = g.id and track_id is not null)
on conflict do nothing;

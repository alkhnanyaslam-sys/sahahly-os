-- الادّعاءات اللي البنك بيطبعها عن مصدره، والدليل اللي ورا كل واحد.
-- التشغيل على مشروع Supabase مباشرة.

-- 1) الصفوف اللي شارة الإجابة بتاعتها هتقول «وزارة» النهاردة.
--    الوسم الحالي (answer-provenance.ts) بيقرأ نص source الحر، فالشرط هنا
--    هو نفس الشرط: answer_status='official' AND source ~* 'وزار|ministry|moe\.gov'.
select coalesce(source, '(null)') as source_text,
       case when source_url ilike '%moe.gov.eg%'      then 'moe.gov.eg'
            when source_url is null                   then '(no url)'
            else 'mirror: ' || split_part(split_part(source_url, '//', 2), '/', 1) end as host,
       count(*) as rows
from question_bank
where answer_status = 'official'
  and source ~* 'وزار|ministry|moe\.gov'
group by 1, 2
order by rows desc;

-- 2) الصفوف اللي عندها ادّعاء وزارة من غير ملف وزارة مربوط — دي اللي
--    القاعدة الجديدة بتنزّل ادّعاءها لمصدر باسمه.
select coalesce(source, '(null)') as source_text, count(*) as rows
from question_bank
where source ~* 'وزار|ministry|moe\.gov'
  and (source_url is null or source_url !~* '^https?://([^/]*\.)?moe\.gov\.eg/')
group by 1
order by rows desc;

-- 3) الصفوف اللي مش مسجّلة مصدرها خالص.
select coalesce(subject, '(null)') as subject, count(*) as rows
from question_bank
where coalesce(btrim(source), '') = ''
group by 1
order by rows desc;

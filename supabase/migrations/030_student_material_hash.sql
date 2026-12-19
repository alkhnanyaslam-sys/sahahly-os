-- 030_student_material_hash.sql
-- منع تكرار نفس ملف الملاحظات: بصمة SHA-256 لكل ملف، وفهرس فريد لكل طالب.
--
-- الفكرة: لو الطالب رفع نفس الـPDF مرتين (نفس البايتات)، مش بنقراه تاني ولا
-- بنطلع ملخص تاني ولا بنحرق استدعاء موديل. بنرجّع النسخة الموجودة.

ALTER TABLE student_materials
  ADD COLUMN IF NOT EXISTS content_hash text;

CREATE UNIQUE INDEX IF NOT EXISTS student_materials_user_hash_key
  ON student_materials (user_id, content_hash)
  WHERE content_hash IS NOT NULL;

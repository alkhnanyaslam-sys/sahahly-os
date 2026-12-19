-- 028_whatsapp_handoff_status.sql
-- سجل واتساب بيحتاج حالة رابعة: handoff.
--
-- الفكرة: الموقع ما بيبعتش أي رسالة واتساب لوحده. المدرس بيدوس زر بيفتح واتساب
-- على رسالة جاهزة (wa.me) وهو اللي بيبعتها من تليفونه. فالحالة اللي بتتسجل مش
-- "sent" (الموقع مابيعرفش إنها وصلت) ومش "queued" (مفيش طابور إرسال) — هي
-- "handoff": الرسالة اتسلّمت لإيد المدرس.
--
-- القيد القديم كان بيسمح بـ queued/sent/failed بس، وده كان بيرمي خطأ
-- whatsapp_logs_status_check مع كل ضغطة.

ALTER TABLE whatsapp_logs
  DROP CONSTRAINT IF EXISTS whatsapp_logs_status_check;

ALTER TABLE whatsapp_logs
  ADD CONSTRAINT whatsapp_logs_status_check
  CHECK (status = ANY (ARRAY['queued'::text, 'sent'::text, 'failed'::text, 'handoff'::text]));

-- 027: السماح بتخزين نص نموذج الإجابة (كاش) جانب ملف النموذج في حاوية mark-schemes.
--
-- السبب: حاوية mark-schemes في 001_init مسموح لها صور وPDF بس، فكتابة كاش نصي
-- (text/plain) جواها بترجع خطأ نوع الملف، والتصحيح بيرجع لصورة النموذج مع كل ورقة.
-- السطر ده بيوسّع الأنواع المسموحة للنص العادي بس، ومش بيلمس أي ملف موجود.

update storage.buckets
set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'text/plain']
where id = 'mark-schemes';

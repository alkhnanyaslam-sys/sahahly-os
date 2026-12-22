# ضبط Google Drive لاستيراد الأسئلة — خطوات إسلام بالظبط

النظام جاهز في الكود ومقفول (`enabled=false`) لحد ما تضبط المفاتيح وتختبر
ملف رسمي صغير. إنت بس اللي هتعمل الخطوات دي بإيدك، لأن المفاتيح أسرارك.

> **قاعدة ذهبية:** ممنوع تلصق أي مفتاح أو توكن في الشات أو واتساب أو git.
> الأسرار بتتحط في Vercel → Environment Variables بس، وإحنا بنشوف من اللوحة
> «مضبوط/ناقص» بالاسم من غير القيمة.

فيه طريقتين، اختار **واحدة**:

- **الطريقة (أ) Service Account — الموصى بها:** أسهل وآمنة، مفيش توكن بينتهي
  ولا شاشة موافقة. حساب روبوت بيقرا المجلد اللي تشاركه معاه بس.
- **الطريقة (ب) OAuth Refresh Token:** بحسابك الشخصي، بس خطواتها أطول ولو
  التطبيق فضل في وضع Testing التوكن بينتهي كل ٧ أيام.

---

## الطريقة (أ): Service Account — ١٠ دقايق

### ١) مشروع Google Cloud وتفعيل Drive API
1. افتح https://console.cloud.google.com وسجّل بحسابك.
2. من فوق، اختار مشروع موجود أو **New Project** وسمّيه `nazemly-drive`.
3. من القائمة: **APIs & Services → Library**، دوّر على **Google Drive API**
   واضغط **Enable**. (من غير الخطوة دي كل حاجة هترجع 403.)

### ٢) إنشاء الـService Account والمفتاح
1. **APIs & Services → Credentials → Create Credentials → Service account**.
2. الاسم: `nazemly-ingestion`، واضغط **Create and continue**،
   **تخطّى** خطوة الصلاحيات (مش محتاج أي Role)، وبعدين **Done**.
3. افتح الـservice account اللي اتعمل، وانسخ بريده اللي شكله:
   `nazemly-ingestion@nazemly-drive.iam.gserviceaccount.com`
4. تبويب **Keys → Add key → Create new key → JSON → Create**.
   هينزّل ملف JSON على جهازك — ده المفتاح السري، احفظه عندك وماتبعتوش لحد.

### ٣) مشاركة مجلد الأسئلة (قراءة بس)
1. في Google Drive، افتح مجلد الأسئلة اللي عايز النظام يراقبه.
   **نصيحة أمان:** اعمل مجلد مخصوص للاستيراد وحط فيه اللي عايز تستورده بس،
   بدل ما تشارك درايفك كله.
2. كليك يمين على المجلد → **Share** → الصق بريد الـservice account →
   الصلاحية **Viewer** (مش Editor!) → **Send/Share**.
3. انسخ معرّف المجلد من الرابط: الرابط شكله
   `https://drive.google.com/drive/folders/1AbC...XYZ`
   الجزء اللي بعد `folders/` هو الـFolder ID.

### ٤) متغيرات Vercel
افتح https://vercel.com → مشروع **sahahly-os** → **Settings →
Environment Variables**، وضيف دول على **Production** (وPreview لو عايز):

| الاسم | القيمة منين |
|---|---|
| `GOOGLE_SERVICE_ACCOUNT_JSON` | افتح ملف الـJSON اللي نزّلته، انسخ محتواه **كله** والصقه كما هو |
| `GOOGLE_DRIVE_FOLDER_ID` | معرّف المجلد من خطوة ٣ |
| `GOOGLE_DRIVE_SHARED_DRIVE_ID` | بس لو المجلد داخل Shared Drive (معرّفه من رابطه)، غير كده سيبه مش موجود |

`CRON_SECRET` و`GEMINI_API_KEY` مضبوطين أصلًا في المشروع — ماتلمسهمش.
بعد الحفظ لازم **Redeploy**: Deployments → آخر نشر → ⋯ → Redeploy
(من غيرها المتغيرات مش هتسري).

---

## الطريقة (ب): OAuth Refresh Token — بديل

1. نفس خطوة ١ فوق (مشروع + تفعيل Drive API).
2. **APIs & Services → OAuth consent screen**: اختار **External**، املأ اسم
   التطبيق وبريدك، وفي **Scopes** ضيف بس:
   `https://www.googleapis.com/auth/drive.readonly`
   وبعد الحفظ اضغط **Publish app** — مهم جدًا، لأن وضع Testing بيخلي
   الـrefresh token ينتهي بعد ٧ أيام.
3. **Credentials → Create Credentials → OAuth client ID → Web application**،
   وفي **Authorized redirect URIs** ضيف بالظبط:
   `https://developers.google.com/oauthplayground`
   واحفظ، وانسخ **Client ID** و**Client Secret**.
4. افتح https://developers.google.com/oauthplayground → أيقونة الترس ⚙ فوق
   يمين → فعّل **Use your own OAuth credentials** والصق الـClient ID/Secret.
5. في خانة الـscope اكتب `https://www.googleapis.com/auth/drive.readonly`
   → **Authorize APIs** → سجّل بحساب صاحب المجلد ووافق →
   **Exchange authorization code for tokens** → انسخ **Refresh token**.
6. في Vercel ضيف على Production:
   `GOOGLE_OAUTH_CLIENT_ID` و`GOOGLE_OAUTH_CLIENT_SECRET` و
   `GOOGLE_OAUTH_REFRESH_TOKEN` و`GOOGLE_DRIVE_FOLDER_ID`، وبعدين Redeploy.
   (المجلد هنا لازم يكون بتاع نفس الحساب اللي وافقت بيه أو متشارك معاه Viewer.)

---

## بعد ضبط المفاتيح — ترتيب الاختبار (من لوحة المالك)

افتح `/owner/ingestion` على الموقع وامشِ بالترتيب، **ماتفعّلش قبل ما تخلص**:

1. **كارت «إعداد Google Drive»** لازم يقول «مهيأ» وكل المطلوب ✓.
   لو فيه ✗ ناقص، الاسم مكتوب — ارجع لخطوة Vercel.
2. **«اختبار الاتصال (آمن)»**: بيقرا اسم المجلد وأسماء أول ٥ ملفات بس
   (ميتاداتا، من غير تنزيل ولا كتابة). لو رجّع خطأ، الرسالة بتقول السبب
   غالبًا: 403 = Drive API مش مفعّلة أو المجلد مش متشارك Viewer،
   404 = Folder ID غلط أو مش متشارك مع نفس الحساب.
3. حط في المجلد **ملف رسمي صغير واحد** (امتحان وزارة مثلًا، واسمه يوضح إنه
   رسمي/وزاري عشان بوابة الحقوق تصنّفه official) واضغط **Scan Now**.
   الملفات التجارية/المجهولة هتظهر `NEEDS_REVIEW` ومش هتتنزّل ولا تتنشر —
   ده مقصود لحد ما توثّق ترخيصها.
4. **«اختبار ملف رسمي صغير · dry-run»**: بينزّل الملف الرسمي الأصغر في
   الطابور ويستخرج ويتحقق ويكشف المكرر، **من غير ما يكتب أي حاجة**،
   وبيعرض: كان هيدخل كام سؤال، مكرر كام، وعدّ staging قبل/بعد (لازم يتساووا).
5. لو النتيجة سليمة: **«إدخال الملف التجريبي staging»** — بيدخل الأسئلة في
   `question_staging` بس (مش بنك الأسئلة مباشرة) مع منع تكرار بالبصمة
   وعدّ قبل/بعد. إعادة الضغط ما بتكررش.
6. أخيرًا **«تفعيل النظام»**: الـcron اليومي (04:00 UTC على خطة Hobby)
   هيمسح ويعالج دفعات صغيرة. **Pause** للإيقاف المؤقت و**Resume** للاستئناف
   و**قفل النظام** للإيقاف الكامل — مفيش حاجة بتتمسح في أي حالة.

## أخطاء شائعة
- **«غير مهيأ» بعد ضبط المتغيرات:** نسيت Redeploy، أو حطيت المتغير على
  Preview بس مش Production.
- **403 في اختبار الاتصال:** Drive API مش مفعّلة، أو شاركت المجلد مع بريد
  غلط (لازم بريد الـservice account نفسه في الطريقة أ).
- **المجلد فاضي في الاختبار:** شاركت مجلد غير اللي حطيت الـID بتاعه، أو
  الملفات في مجلد فرعي مش متشارك (شارك المجلد الأب نفسه).
- **ملف رسمي ظهر NEEDS_REVIEW:** اسمه مش موضّح إنه رسمي — سمّيه بما يفيد
  (وزارة/امتحان رسمي/أسئلة السنوات السابقة) أو بلّغنا نصنّفه يدويًا.

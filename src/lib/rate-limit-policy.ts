import { createHash } from "node:crypto";
import { isIP } from "node:net";

/**
 * سياسة حدّ المعدّل النقية (بلا قاعدة بيانات): مفتاح العميل، وسلوك
 * العدّاد عند فشله. منفصلة عن rate-limit.ts عشان تتختبر لوحدها
 * (scripts/rate-limit-selftest.ts).
 *
 * مفتاح العميل: آخر قيمة في X-Forwarded-For، مش أولها. أول قيمة يقدر
 * العميل يزوّرها بنفسه (يبعت الهيدر جاهز)، وVercel بيضيف IP الحقيقي
 * آخر السلسلة، فالأخيرة هي الموثقة. القيمة لازم تكون IP صالح، وإلا
 * بنرجع لـ x-real-ip (Vercel بيضبطه بنفسه) أو "unknown" — مفتاح
 * مشترك واحد بدل مفاتيح مزوّرة لا نهائية.
 */
export function clientKeyFromHeaders(headers: {
  get(name: string): string | null;
}): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const entries = forwarded
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
    const last = entries[entries.length - 1];
    const candidate = last?.replace(/^\[(.*)\]$/, "$1").toLowerCase();
    if (candidate && isIP(candidate)) return candidate;
  }
  const real = headers.get("x-real-ip")?.trim().toLowerCase();
  if (real && isIP(real)) return real;
  return "unknown";
}

/**
 * Buckets حساسة: دخول، أكواد تحقق/OTP، إثبات كلمة سر، تسجيل حساب،
 * وبوابات عامة بكود (تسليم طالب، طلب انضمام، برومو). لو العدّاد فشل
 * (خطأ RPC أو مهلة أو قيمة غير متوقعة) الطلب بيترفض (fail-closed):
 * عطل العدّاد ما يفتحش باب تخمين بلا سقف.
 */
export const FAIL_CLOSED_BUCKETS: ReadonlySet<string> = new Set([
  // إثبات كلمة السر ودخول الحساب غير المؤكد
  "prove-password-email",
  "resend-verify-login-account",
  "student-confirm-email",
  "student-resend-verify",
  "teacher-confirm-email",
  "teacher-resend-verify",
  // أكواد تحقق البريد وإعادة إرسالها وتصحيح البريد
  "correct-email",
  "correct-email-account",
  "resend-code",
  "resend-code-account",
  "student-google-verify",
  "student-google-verify-account",
  "student-google-verify-start",
  "teacher-google-verify",
  "verify-email",
  "verify-email-account",
  // إنشاء حسابات
  "student-signup",
  "teacher-signup",
  "teacher-signup-email",
  // تحقق إضافي للمالك وOTP المسابقة
  // تنبيه أمني للمالك: عطل العدّاد = مفيش بريد (ضد الإغراق)
  "owner-security-alert",
  // تسجيل إرسال واتساب: كان غير مسجل (fail-closed ضمنيًا)، التسجيل
  // الصريح بيحفظ نفس السلوك وبيعدي اختبار اكتمال التسجيل
  "grading-whatsapp-log",
  // buckets كانت مستخدمة وغير مسجلة (fail-closed ضمنيًا): التسجيل
  // الصريح هنا بيحفظ نفس السلوك الحالي حرفيًا من غير أي تغيير،
  // وبيخلي اختبار اكتمال التسجيل يعدي. نقل أي واحدة لقائمة
  // fail-open قرار منفصل محتاج تقييم حساسية كل مسار.
  "internal-ai-check",
  "owner-chat",
  "push-prefs",
  "push-subscribe",
  "push-unsubscribe",
  "student-assessment-submit",
  "student-bank-browse",
  "student-bank-reveal",
  "student-material-upload-url",
  "submission-create-student",
  "submission-create-student-assessment",
  "submission-upload-student",
  "submission-upload-student-assessment",
  "usage-beacon",
  "contest-otp",
  "contest-otp-link",
  "contest-otp-verify",
  "owner-mfa-manage",
  // بوابات عامة محمية بكود/توكن فقط
  "billing-promo-validate",
  "join-request",
  "submission-available",
  "submission-create",
  "submission-upload",
]);

/**
 * Buckets غير حساسة مقصودًا تبقى fail-open: مذاكرة وشات وتوليد
 * ورفع ملفات لمستخدم مسجل أصلًا. عطل العدّاد ما يقفلش المنصة على
 * الطلاب والمدرسين، والإساءة هنا محكومة بالحساب وحدود الخطة، مش
 * بتخمين سر. أي bucket جديد مش مسجل في أي قائمة بيبقى fail-closed
 * لحد ما يتسجل صراحة في واحدة من القائمتين.
 */
export const FAIL_OPEN_BUCKETS: ReadonlySet<string> = new Set([
  "ai-global-day",
  "ai-grade",
  "ai-grade-daily",
  "assessments-write",
  "billing-proof",
  "billing-request",
  "contest-register",
  "contest-upload-intent",
  "exam-generate",
  "exam-generate-month",
  "exam-repair",
  "exam-repair-month",
  "student-assistant-day",
  "student-assistant-month",
  "student-chat-day",
  "student-chat-minute",
  "student-coach-day",
  "student-coach-minute",
  "student-material-summary",
  "student-material-upload",
  "student-ministry-practice",
  "student-payment-proof",
  "student-quiz-generate",
  "student-review",
  "student-summary",
  "student-summary-day",
  "student-summary-month",
  "teacher-chat-day",
  "teacher-chat-minute",
  "teacher-chat-month",
  "teacher-complete-profile",
  "teacher-summary",
  "teacher-summary-day",
  "teacher-summary-month",
]);

/** هل فشل العدّاد يسمح بالطلب؟ بس للـ buckets غير الحساسة المسجلة. */
export function rateLimitFailureAllows(bucket: string): boolean {
  return FAIL_OPEN_BUCKETS.has(bucket);
}

/**
 * مفتاح سقف محاولات إثبات كلمة السر لكل بريد: بصمة SHA-256 للبريد
 * المطبّع، عشان البريد نفسه ما يتخزنش في جدول العدّاد.
 */
export function passwordProofKey(email: string): string {
  return createHash("sha256")
    .update(email.trim().toLowerCase())
    .digest("hex");
}

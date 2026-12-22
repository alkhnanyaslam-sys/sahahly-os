/**
 * توليد كود الطالب — مكان واحد لكل المسارات (تدقيق 22 ديسمبر 2026).
 *
 * قبل كده كان فيه 3 مولّدات: إضافة طالب والاستيراد بيطلّعوا `ST-` + 6 حروف
 * بعشوائية آمنة، وقبول طلب الانضمام بيطلّع 6 حروف بـ`Math.random` — وكود
 * 6 حروف بيرفضه `studentCodeSchema` اللي بيشترط 8 على الأقل، فطالب الانضمام
 * كان بياخد كود مش هيعرف يسلّم بيه ولا يسجّل حضور. المولّد الموحّد هنا:
 *
 * - الشكل `ST-` + 8 حروف (11 حرف إجمالًا): فوق حد التحقق الأدنى (8) وتحت
 *   الأقصى (32)، وبيعدّي regex الكود `[A-Za-z0-9_-]+`.
 * - الأبجدية من غير حروف بتتلخبط في القراءة/الكتابة (I/O/0/1).
 * - عشوائية آمنة (`crypto.getRandomValues`) مع رفض القيم اللي تعمل انحياز
 *   modulo، لأن الكود هو بوابة التسليم الوحيدة — تخمينه لازم يبقى صعب.
 *
 * المقايضة الموثقة: الأكواد القائمة لا تتغير. أي كود 6 حروف اتولّد قبل كده
 * من مسار الانضمام هيفضل مرفوض من التحقق لحد ما المدرس يعيد إصداره (تعديل
 * الكود من إدارة الطلاب) — تخفيض حد التحقق لـ6 كان هيضعّف كل الأكواد، فمش
 * هو الحل. يلزم حصر حي لعدد الأكواد الأقصر من 8 قبل النشر (استعلام في
 * docs/fixes-2026-12-22.md) وإعادة إصدارها.
 */

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 8;

export function generateStudentCode(): string {
  // أكبر مضاعف لطول الأبجدية داخل مدى البايت: أي بايت فوقه بيترفض عشان
  // كل حرف يبقى احتماله متساوي بالظبط.
  const limit = Math.floor(256 / CODE_ALPHABET.length) * CODE_ALPHABET.length;
  let code = "ST-";
  while (code.length < 3 + CODE_LENGTH) {
    const bytes = new Uint8Array(CODE_LENGTH * 2);
    crypto.getRandomValues(bytes);
    for (const byte of bytes) {
      if (byte >= limit) continue;
      code += CODE_ALPHABET[byte % CODE_ALPHABET.length];
      if (code.length === 3 + CODE_LENGTH) break;
    }
  }
  return code;
}

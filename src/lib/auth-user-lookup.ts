import type { User } from "@supabase/supabase-js";
import type { createAdminClient } from "@/lib/supabase/server";

type AdminClient = ReturnType<typeof createAdminClient>;

/** الإيميل بيتخزن وبيتقارن دايمًا بحروف صغيرة ومن غير مسافات حوالينه. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** هل رفض الدخول سببه الوحيد إن البريد لسه مش متأكد؟ */
export function isEmailNotConfirmedError(message: string | null | undefined): boolean {
  return (message ?? "").toLowerCase().includes("not confirmed");
}

export interface AuthUserLookup {
  user: User | null;
  /**
   * true لما البحث نفسه فشل (مهلة/تشبع/٥xx). دي مش «الحساب مش موجود»:
   * الخلط بينهم كان بيقول لصاحب كلمة السر الصح «الإيميل أو كلمة السر
   * مش صح» وبيقفله بره حسابه.
   */
  lookupFailed: boolean;
}

const PAGE_SIZE = 200;
const MAX_PAGES = 100;

/**
 * يدور على مستخدم Auth بالإيميل عبر كل الصفحات، مش أول ٢٠٠ بس.
 *
 * قبل كده مسارات إعادة إرسال كود التأكيد كانت بتقرا الصفحة الأولى بس
 * (perPage: 200): أي حساب غير مؤكد ترتيبه بعد أول ٢٠٠ مستخدم كان
 * بيترفض كأنه مش موجود، ومفيش طريق يكمل بيه تأكيد بريده. وكمان خطأ
 * البحث (قائمة المستخدمين بترد ٥٠٤ تحت التشبع) كان بيتحول لرسالة
 * «كلمة السر غلط». دلوقتي: ترقيم كامل، والفشل بيتقال إنه فشل بحث
 * فيترد ٥٠٣ «جرّب تاني» بدل اتهام كلمة السر.
 */
export async function findAuthUserByEmail(
  admin: AdminClient,
  email: string
): Promise<AuthUserLookup> {
  const wanted = normalizeEmail(email);

  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: PAGE_SIZE,
    });

    if (error || !data) {
      return { user: null, lookupFailed: true };
    }

    const match = data.users.find(
      (candidate) => normalizeEmail(candidate.email ?? "") === wanted
    );
    if (match) return { user: match, lookupFailed: false };

    if (data.users.length < PAGE_SIZE) {
      return { user: null, lookupFailed: false };
    }
  }

  // وصلنا لآخر صفحة مسموحة من غير ما نلاقيه: ده فشل بحث مش نفي وجود.
  return { user: null, lookupFailed: true };
}

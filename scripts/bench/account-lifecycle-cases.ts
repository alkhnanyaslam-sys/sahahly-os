/**
 * حالات دورة الحساب: بحث مستخدم Auth بالإيميل (تأكيد البريد من شاشة
 * الدخول). التشغيل: npx tsx scripts/bench/account-lifecycle-cases.ts
 *
 * الحالات دي من المشكلة المبلغة «طالب سجل وخرج ورُفض دخوله بنفس
 * الإيميل وكلمة المرور»: البحث كان بيقرا أول ٢٠٠ مستخدم بس، وخطأ
 * البحث (٥٠٤ تحت التشبع) كان بيتحول لرسالة «كلمة السر غلط».
 */
import {
  findAuthUserByEmail,
  isEmailNotConfirmedError,
  normalizeEmail,
} from "@/lib/auth-user-lookup";

let failed = 0;
function check(name: string, ok: boolean) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) failed += 1;
}

function fakeAdmin(pages: Array<{ users?: Array<{ email: string }>; error?: boolean }>) {
  return {
    auth: {
      admin: {
        listUsers: async ({ page }: { page: number; perPage: number }) => {
          const entry = pages[page - 1] ?? { users: [] };
          if (entry.error) {
            return { data: null, error: { message: "504 Gateway Timeout" } };
          }
          return { data: { users: entry.users ?? [] }, error: null };
        },
      },
    },
  } as never;
}

async function main() {
  check("normalizeEmail بيشيل مسافات وبيصغّر الحروف",
    normalizeEmail("  Ahmed@Example.COM ") === "ahmed@example.com");
  check("isEmailNotConfirmedError بيميز رفض عدم التأكيد",
    isEmailNotConfirmedError("Email not confirmed") &&
      !isEmailNotConfirmedError("Invalid login credentials"));

  // حساب ترتيبه بعد أول ٢٠٠: لازم يتلاقى في الصفحة التانية.
  const firstPage = Array.from({ length: 200 }, (_, i) => ({
    email: `user${i}@example.com`,
  }));
  const found = await findAuthUserByEmail(
    fakeAdmin([ { users: firstPage }, { users: [{ email: "Late@Example.com" }] } ]),
    "late@example.com"
  );
  check("حساب بعد أول ٢٠٠ مستخدم بيتلاقى بالترقيم",
    found.user?.email === "Late@Example.com" && !found.lookupFailed);

  // فشل البحث (٥٠٤) مش «الحساب مش موجود».
  const failedLookup = await findAuthUserByEmail(
    fakeAdmin([{ error: true }]),
    "someone@example.com"
  );
  check("خطأ البحث بيتقال فشل بحث مش نفي وجود",
    failedLookup.user === null && failedLookup.lookupFailed);

  // غياب حقيقي بعد صفحة ناقصة: مش موجود من غير فشل.
  const missing = await findAuthUserByEmail(
    fakeAdmin([{ users: [{ email: "a@example.com" }] }]),
    "b@example.com"
  );
  check("غياب حقيقي بيرجع مش موجود من غير فشل بحث",
    missing.user === null && !missing.lookupFailed);

  if (failed > 0) process.exit(1);
  console.log("كل حالات دورة الحساب عدّت.");
}

void main();

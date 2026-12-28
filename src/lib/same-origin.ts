/**
 * فحص same-origin المركزي للمسارات المغيّرة (CSRF) — بند أمن ١٦.
 *
 * بيشتغل في الـ middleware على كل /api/* بطريقة مغيّرة
 * (POST/PUT/PATCH/DELETE)، فالمسار الجديد بيبقى محمي افتراضيًا من
 * غير ما كل راوت يكرر الفحص بنفسه. الفحوص المحلية القائمة في بعض
 * الراوتات (billing/owner/contest) بتفضل زي ما هي طبقة تانية.
 *
 * القبول:
 * - Origin موجود وأصله = أصل الطلب نفسه، أو مضيفه = Host الطلب
 *   (nextUrl.origin ممكن يختلف عن المضيف اللي المتصفح خاطبه فعلًا
 *   في التشغيل المحلي/خلف بروكسي، وHost هو اللي المتصفح قصده).
 * - Origin غايب لكن Sec-Fetch-Site: same-origin (المتصفح بيضبطه
 *   ومحتوى الويب ما يقدرش يزوّره) — بيغطي عملاء بيحذفوا Origin.
 * غير كده رفض: Origin غريب، أو غياب الاتنين (طلب متصفح مغيّر من
 * موقع تاني بيبعت Origin دايمًا في المتصفحات الحديثة).
 *
 * الاستثناءات الموثقة (مش CSRF أصلًا لأنها مش معتمدة على كوكيز
 * المتصفح، وكل واحدة محمية بسرّها/توقيعها):
 * - /api/webhooks/* و/api/whatsapp/webhook: وارد Meta، محمي
 *   بتوكن تحقق وتوقيع X-Hub-Signature.
 * - /api/cron/*: Vercel Cron بـ Authorization: Bearer CRON_SECRET.
 * - /api/contest/process: نداء خادم-لخادم من upload/complete
 *   بـ Bearer INTERNAL_API_SECRET/CRON_SECRET.
 * - /api/notifications/dispatch: Bearer PUSH_CRON_SECRET/CRON_SECRET.
 * - /api/internal/*: مسارات داخلية بسرّها (AI_CHECK_SECRET).
 * أي استثناء جديد لازم يتوثق هنا مع آلية حمايته البديلة، ويتغطى
 * في scripts/same-origin-selftest.ts.
 */

const MUTATING_METHODS: ReadonlySet<string> = new Set([
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
]);

/** بادئات مستثناة من فحص same-origin — السبب موثق في رأس الملف. */
export const SAME_ORIGIN_EXEMPT_PREFIXES: readonly string[] = [
  "/api/webhooks/",
  "/api/whatsapp/webhook",
  "/api/cron/",
  "/api/contest/process",
  "/api/notifications/dispatch",
  "/api/internal/",
];

export type SameOriginDecision =
  | { allowed: true; reason: "non-mutating" | "exempt" | "origin" | "sec-fetch" }
  | { allowed: false; reason: "cross-origin" | "missing-origin" };

export function sameOriginDecision(input: {
  method: string;
  pathname: string;
  /** أصل الطلب كما وصل للخادم (request.nextUrl.origin). */
  requestOrigin: string;
  /** ترويسة Host كما خاطبها المتصفح. */
  host: string | null;
  origin: string | null;
  secFetchSite: string | null;
}): SameOriginDecision {
  if (!MUTATING_METHODS.has(input.method.toUpperCase())) {
    return { allowed: true, reason: "non-mutating" };
  }
  if (!input.pathname.startsWith("/api/")) {
    return { allowed: true, reason: "non-mutating" };
  }
  if (
    SAME_ORIGIN_EXEMPT_PREFIXES.some((prefix) =>
      prefix.endsWith("/")
        ? input.pathname.startsWith(prefix)
        : input.pathname === prefix ||
          input.pathname.startsWith(`${prefix}/`)
    )
  ) {
    return { allowed: true, reason: "exempt" };
  }
  if (input.origin) {
    try {
      const originUrl = new URL(input.origin);
      return originUrl.origin === input.requestOrigin ||
        (input.host !== null &&
          originUrl.host === input.host &&
          originUrl.protocol === new URL(input.requestOrigin).protocol)
        ? { allowed: true, reason: "origin" }
        : { allowed: false, reason: "cross-origin" };
    } catch {
      return { allowed: false, reason: "cross-origin" };
    }
  }
  if (input.secFetchSite === "same-origin") {
    return { allowed: true, reason: "sec-fetch" };
  }
  return { allowed: false, reason: "missing-origin" };
}
